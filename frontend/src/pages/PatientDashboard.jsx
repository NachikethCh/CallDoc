import { useEffect, useState } from "react";
import {
  Upload,
  FileText,
  CheckCircle2,
  ShieldCheck,
  UserPlus,
  UserX,
  Clock,
  ExternalLink,
  AlertCircle,
  FlaskConical,
  Pill,
  Stethoscope,
} from "lucide-react";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

const RECORD_TYPES = [
  { value: "prescription", label: "Prescription" },
  { value: "lab_report", label: "Lab Report" },
  { value: "visit_report", label: "Doctor's Visit Report" },
  { value: "text_note", label: "Text Note" },
];

function formatEntry(item) {
  if (typeof item === "string") return item.trim();
  if (!item || typeof item !== "object") return "";
  return [
    item.name || item.medicine || item.test || item.label || item.metric,
    item.dosage || item.dose || item.value,
    item.unit,
    item.frequency || item.schedule,
    item.duration,
    item.notes || item.instructions,
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatListField(val, separator = " | ") {
  if (!val) return "";
  const items = Array.isArray(val) ? val : [val];
  return items
    .map((item) => formatEntry(item))
    .filter(Boolean)
    .join(separator);
}

function normalizeDateInput(rawDate) {
  if (!rawDate) return "";
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

function RecordIcon({ type }) {
  if (type === "lab_report") return <FlaskConical className="w-4 h-4 text-indigo-600" />;
  if (type === "prescription") return <Pill className="w-4 h-4 text-blue-600" />;
  if (type === "visit_report") return <Stethoscope className="w-4 h-4 text-emerald-600" />;
  return <FileText className="w-4 h-4 text-slate-600" />;
}

export default function PatientDashboard() {
  const { user } = useAuth();
  const [timeline, setTimeline] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [authorizedDoctors, setAuthorizedDoctors] = useState([]);
  const [selectedDoctorToGrant, setSelectedDoctorToGrant] = useState("");

  const [recordType, setRecordType] = useState("prescription");
  const [rawText, setRawText] = useState("");
  const [file, setFile] = useState(null);
  const [taggedDoctorId, setTaggedDoctorId] = useState("");
  const [extracting, setExtracting] = useState(false);

  const [pendingRecord, setPendingRecord] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const loadData = async () => {
    try {
      const [tl, allDocs, authDocs] = await Promise.all([
        api.getPatientTimeline(user.id),
        api.getDoctors(),
        api.getAuthorizedDoctors(user.id),
      ]);
      setTimeline(tl || []);
      setDoctors(allDocs || []);
      setAuthorizedDoctors(authDocs || []);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [user.id]);

  const handleExtract = async (e) => {
    e.preventDefault();
    if (!file && !rawText.trim()) {
      setErrorMsg("Please attach a document or enter medical text.");
      return;
    }
    setErrorMsg("");
    setStatusMsg("");
    setExtracting(true);
    try {
      const res = await api.extractRecord({
        file,
        raw_text: rawText.trim() || undefined,
        record_type: recordType,
        doctor_id: taggedDoctorId || undefined,
        patient_id: user.id,
        uploaded_by: user.id,
      });

      const ef = res.extracted_fields || res || {};
      const formattedMedicines = formatListField(ef.medicines, " | ");
      const formattedObservations = formatListField(ef.observations, ", ");
      const formattedLabs = formatListField(ef.lab_results, ", ");
      const normalizedDate =
        normalizeDateInput(ef.consultation_date || res.consultation_date) || "";
      const doctorOrHospital =
        typeof ef.doctor_or_hospital === "string"
          ? ef.doctor_or_hospital.trim()
          : formatEntry(ef.doctor_or_hospital);
      const fallbackSummary = [
        normalizedDate || doctorOrHospital
          ? `${normalizedDate || ""} ${doctorOrHospital ? `at ${doctorOrHospital}` : ""}`.trim()
          : "",
        formattedObservations ? `Observations: ${formattedObservations}.` : "",
        formattedLabs ? `Labs: ${formattedLabs}.` : "",
        formattedMedicines ? `Rx: ${formattedMedicines}.` : "",
      ]
        .filter(Boolean)
        .join(" ");

      setPendingRecord({
        ...res,
        record_type: recordType,
        file_name: file?.name || null,
        is_image: file?.type?.startsWith("image/") || false,
        consultation_date: normalizedDate,
        extracted_fields: {
          doctor_or_hospital: doctorOrHospital,
          medicines: formattedMedicines,
          observations: formattedObservations,
          lab_results: formattedLabs,
        },
        summary: (res.summary || ef.summary || fallbackSummary).trim(),
      });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirm = async () => {
    if (!pendingRecord) return;
    setConfirming(true);
    setErrorMsg("");
    try {
      await api.confirmRecord({
        document_id: pendingRecord.document_id,
        patient_id: user.id,
        consultation_date: pendingRecord.consultation_date,
        extracted_json: pendingRecord.extracted_fields,
        summary: pendingRecord.summary,
      });
      setPendingRecord(null);
      setRawText("");
      setFile(null);
      setTaggedDoctorId("");
      setStatusMsg("Record verified and saved to your medical history.");
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setConfirming(false);
    }
  };

  const handleGrantAccess = async () => {
    if (!selectedDoctorToGrant) return;
    setErrorMsg("");
    try {
      await api.grantAccess(user.id, selectedDoctorToGrant);
      setSelectedDoctorToGrant("");
      setStatusMsg(`Access granted to ${selectedDoctorToGrant}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleRevokeAccess = async (doctorId) => {
    setErrorMsg("");
    try {
      await api.revokeAccess(user.id, doctorId);
      setStatusMsg(`Access revoked for ${doctorId}. Backend and AI reads are now blocked.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const updatePendingField = (key, value) => {
    setPendingRecord((prev) => ({
      ...prev,
      extracted_fields: { ...prev.extracted_fields, [key]: value },
    }));
  };

  return (
    <Layout>
      <div className="space-y-6 pt-2">
        {/* Apple Health-style Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="health-card p-4 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Patient ID</p>
              <p className="font-mono text-sm sm:text-base font-semibold text-slate-900 mt-0.5 break-all">
                {user.id}
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
              Private Space
            </span>
          </div>
          <div className="health-card p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Verified Records</p>
              <p className="font-mono text-lg font-semibold text-slate-900 mt-0.5">
                {timeline.length}
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
              Timeline Ready
            </span>
          </div>
          <div className="health-card p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Authorized Doctors</p>
              <p className="font-mono text-lg font-semibold text-slate-900 mt-0.5">
                {authorizedDoctors.length}
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              You Control
            </span>
          </div>
        </div>

        {statusMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-2.5 rounded-2xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-2xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column */}
          <div className="space-y-6 min-w-0">
            <section className="health-card p-5 space-y-4">
              <h2 className="font-semibold text-base flex items-center gap-2">
                <Upload className="w-4 h-4 text-blue-600" /> Add Medical Record
              </h2>

              <form onSubmit={handleExtract} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Record Type
                  </label>
                  <select
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-500/30 outline-none"
                  >
                    {RECORD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Attach PDF / Image (optional)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,image/*"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-full file:border-0 file:bg-blue-50 file:text-blue-700 file:font-semibold hover:file:bg-blue-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Or Paste Text / Notes
                  </label>
                  <textarea
                    rows={3}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="e.g., Prescribed Metformin 500mg twice daily..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-500/30 outline-none"
                  />
                </div>

                {recordType === "visit_report" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Tag Doctor ID (Visit Report)
                    </label>
                    <select
                      value={taggedDoctorId}
                      onChange={(e) => setTaggedDoctorId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm truncate"
                    >
                      <option value="">Select doctor (optional)</option>
                      {doctors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.id})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={extracting}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-sm transition disabled:opacity-60"
                >
                  {extracting ? "Extracting fields..." : "Extract & Review"}
                </button>
              </form>
            </section>

            {/* Doctor Access Control */}
            <section className="health-card p-5 space-y-4 overflow-hidden">
              <h2 className="font-semibold text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> Doctor Access Control
              </h2>

              <div className="flex items-center gap-2 min-w-0">
                <select
                  value={selectedDoctorToGrant}
                  onChange={(e) => setSelectedDoctorToGrant(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm truncate"
                >
                  <option value="">Select Doctor ID...</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.id})
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleGrantAccess}
                  className="shrink-0 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold flex items-center gap-1"
                >
                  <UserPlus className="w-4 h-4" /> Grant
                </button>
              </div>

              <div className="space-y-2">
                {authorizedDoctors.length === 0 ? (
                  <p className="text-xs text-slate-500">No doctors currently have access.</p>
                ) : (
                  authorizedDoctors.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200/80 min-w-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{doc.name}</p>
                        <p className="text-xs text-slate-500 break-all">
                          <span className="font-mono">{doc.id}</span> • {doc.specialty}
                        </p>
                      </div>
                      <button
                        onClick={() => handleRevokeAccess(doc.id)}
                        className="shrink-0 text-xs text-red-600 hover:bg-red-50 px-2.5 py-1 rounded-full font-semibold flex items-center gap-1 transition"
                      >
                        <UserX className="w-3.5 h-3.5" /> Revoke
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right Column: Side-by-Side Review + Apple Health Timeline */}
          <div className="lg:col-span-2 space-y-6 min-w-0">
            {pendingRecord && (
              <section className="bg-blue-50/60 border border-blue-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-base text-blue-950">
                    Review & Confirm Extracted Record
                  </h2>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                    Pending Verification
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                  {/* Document Preview Left */}
                  <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-center items-center text-center min-h-[160px]">
                    {pendingRecord.is_image && pendingRecord.storage_url ? (
                      <img
                        src={pendingRecord.storage_url}
                        alt="Uploaded document preview"
                        className="max-h-56 rounded-lg object-contain"
                      />
                    ) : (
                      <div className="space-y-1.5 text-slate-500">
                        <FileText className="w-8 h-8 mx-auto text-blue-500" />
                        <p className="text-xs font-medium text-slate-700">
                          {pendingRecord.file_name || "Text Input Source"}
                        </p>
                        <p className="text-[11px] capitalize">
                          {pendingRecord.record_type.replace("_", " ")}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Editable Fields Right */}
                  <div className="md:col-span-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Date
                        </label>
                        <input
                          type="date"
                          value={pendingRecord.consultation_date}
                          onChange={(e) =>
                            setPendingRecord({ ...pendingRecord, consultation_date: e.target.value })
                          }
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Doctor / Hospital
                        </label>
                        <input
                          type="text"
                          value={pendingRecord.extracted_fields.doctor_or_hospital}
                          onChange={(e) => updatePendingField("doctor_or_hospital", e.target.value)}
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Medicines / Dosage / Duration
                      </label>
                      <input
                        type="text"
                        value={pendingRecord.extracted_fields.medicines}
                        onChange={(e) => updatePendingField("medicines", e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Lab Results / Units
                      </label>
                      <input
                        type="text"
                        value={pendingRecord.extracted_fields.lab_results}
                        onChange={(e) => updatePendingField("lab_results", e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Observations
                      </label>
                      <textarea
                        rows={2}
                        value={pendingRecord.extracted_fields.observations}
                        onChange={(e) => updatePendingField("observations", e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Summary (saved to timeline & retained in Hindsight memory)
                  </label>
                  <textarea
                    rows={2}
                    value={pendingRecord.summary}
                    onChange={(e) => setPendingRecord({ ...pendingRecord, summary: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    onClick={() => setPendingRecord(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-white rounded-xl transition"
                  >
                    Discard
                  </button>
                  <button
                    onClick={handleConfirm}
                    disabled={confirming}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-sm disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {confirming ? "Saving..." : "Confirm & Verify"}
                  </button>
                </div>
              </section>
            )}

            {/* Medical History Timeline */}
            <section className="health-card p-5 space-y-4">
              <h2 className="font-semibold text-base flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" /> Medical History Timeline
              </h2>

              {timeline.length === 0 ? (
                <p className="text-sm text-slate-500">No verified records yet.</p>
              ) : (
                <div className="space-y-3">
                  {timeline.map((item) => (
                    <div
                      key={item.document_id}
                      className="p-4 border border-slate-200/90 rounded-2xl hover:border-blue-300/80 transition space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center">
                            <RecordIcon type={item.record_type} />
                          </div>
                          <div>
                            <p className="font-semibold text-sm capitalize text-slate-900">
                              {(item.record_type || "record").replace("_", " ")}
                            </p>
                            <p className="font-mono text-xs text-slate-500">
                              {item.consultation_date}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 capitalize">
                          {item.verification_status}
                        </span>
                      </div>

                      <p className="text-sm text-slate-700 leading-relaxed">{item.summary}</p>

                      <div className="flex flex-wrap gap-2 pt-1 text-xs">
                        {item.extracted_fields?.doctor_or_hospital && (
                          <span className="bg-slate-100 text-slate-600 px-2.5 py-1 rounded-lg">
                            {item.extracted_fields.doctor_or_hospital}
                          </span>
                        )}
                        {item.extracted_fields?.medicines && (
                          <span className="bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg font-medium">
                            Rx: {item.extracted_fields.medicines}
                          </span>
                        )}
                        {item.extracted_fields?.lab_results && (
                          <span className="bg-indigo-50 text-indigo-700 px-2.5 py-1 rounded-lg font-mono">
                            {item.extracted_fields.lab_results}
                          </span>
                        )}
                        {item.storage_url && (
                          <a
                            href={item.storage_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 hover:underline inline-flex items-center gap-1 px-2 py-1 font-medium"
                          >
                            Original Doc <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </Layout>
  );
}
