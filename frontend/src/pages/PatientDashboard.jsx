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
} from "lucide-react";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api";

const RECORD_TYPES = [
  { value: "prescription", label: "Prescription" },
  { value: "lab_report", label: "Lab Report" },
  { value: "visit_report", label: "Doctor's Visit Report" },
  { value: "text_note", label: "Text Note" },
];

export default function PatientDashboard() {
  const { user } = useAuth();
  const [timeline, setTimeline] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [authorizedDoctors, setAuthorizedDoctors] = useState([]);
  const [selectedDoctorToGrant, setSelectedDoctorToGrant] = useState("");

  // Unified input state
  const [recordType, setRecordType] = useState("prescription");
  const [rawText, setRawText] = useState("");
  const [file, setFile] = useState(null);
  const [taggedDoctorId, setTaggedDoctorId] = useState("");
  const [extracting, setExtracting] = useState(false);

  // Mandatory review/edit state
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
      });
      setPendingRecord({
        ...res,
        record_type: recordType,
        consultation_date:
          res.extracted_fields?.consultation_date || new Date().toISOString().slice(0, 10),
        extracted_fields: {
          doctor_or_hospital: res.extracted_fields?.doctor_or_hospital || "",
          medicines: res.extracted_fields?.medicines || "",
          observations: res.extracted_fields?.observations || "",
          lab_results: res.extracted_fields?.lab_results || "",
        },
        summary: res.summary || "",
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
        extracted_fields: pendingRecord.extracted_fields,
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
      {api.isMockMode && (
        <div className="bg-slate-100 border border-slate-300 text-slate-700 text-xs px-4 py-2 rounded-lg">
          <strong>Mock Mode Active:</strong> Using synthetic data for {user.name} ({user.id}). Set{" "}
          <code>VITE_USE_MOCK=false</code> in <code>.env</code> once the FastAPI backend is live.
        </div>
      )}

      {statusMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-2.5 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Unified Input + Access Control */}
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-base flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-600" /> Add Medical Record
            </h2>

            <form onSubmit={handleExtract} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Record Type</label>
                <select
                  value={recordType}
                  onChange={(e) => setRecordType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  {RECORD_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Attach PDF / Image (optional)
                </label>
                <input
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Or Paste Text / Notes
                </label>
                <textarea
                  rows={3}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="e.g., Prescribed Metformin 500mg twice daily..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              {recordType === "visit_report" && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tag Doctor ID (for Visit Report)
                  </label>
                  <select
                    value={taggedDoctorId}
                    onChange={(e) => setTaggedDoctorId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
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
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-60"
              >
                {extracting ? "Extracting..." : "Extract & Review"}
              </button>
            </form>
          </section>

          {/* Doctor Access Control */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="font-semibold text-base flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" /> Doctor Access Control
            </h2>

            <div className="flex gap-2">
              <select
                value={selectedDoctorToGrant}
                onChange={(e) => setSelectedDoctorToGrant(e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm"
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
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium flex items-center gap-1"
              >
                <UserPlus className="w-4 h-4" /> Grant
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                Authorized Doctors ({authorizedDoctors.length})
              </p>
              {authorizedDoctors.length === 0 ? (
                <p className="text-xs text-slate-500">No doctors currently have access.</p>
              ) : (
                authorizedDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between p-2.5 bg-slate-50 rounded-lg border border-slate-200"
                  >
                    <div>
                      <p className="text-sm font-medium">{doc.name}</p>
                      <p className="text-xs text-slate-500">
                        {doc.id} • {doc.specialty}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRevokeAccess(doc.id)}
                      className="text-xs text-red-600 hover:text-red-700 font-medium flex items-center gap-1"
                    >
                      <UserX className="w-3.5 h-3.5" /> Revoke
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Review Screen + Timeline */}
        <div className="lg:col-span-2 space-y-6">
          {/* Mandatory Review / Edit / Confirm Screen */}
          {pendingRecord && (
            <section className="bg-blue-50 border border-blue-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-base text-blue-900">
                  Mandatory Review & Confirm ({pendingRecord.record_type.replace("_", " ")})
                </h2>
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  Status: Pending Verification
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Consultation Date
                  </label>
                  <input
                    type="date"
                    value={pendingRecord.consultation_date}
                    onChange={(e) =>
                      setPendingRecord({ ...pendingRecord, consultation_date: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Doctor / Hospital
                  </label>
                  <input
                    type="text"
                    value={pendingRecord.extracted_fields.doctor_or_hospital}
                    onChange={(e) => updatePendingField("doctor_or_hospital", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Medicines / Dosage / Duration
                  </label>
                  <input
                    type="text"
                    value={pendingRecord.extracted_fields.medicines}
                    onChange={(e) => updatePendingField("medicines", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lab Results / Units
                  </label>
                  <input
                    type="text"
                    value={pendingRecord.extracted_fields.lab_results}
                    onChange={(e) => updatePendingField("lab_results", e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Observations</label>
                <textarea
                  rows={2}
                  value={pendingRecord.extracted_fields.observations}
                  onChange={(e) => updatePendingField("observations", e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Summary (saved to timeline & retained in memory)
                </label>
                <textarea
                  rows={2}
                  value={pendingRecord.summary}
                  onChange={(e) => setPendingRecord({ ...pendingRecord, summary: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  onClick={() => setPendingRecord(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 rounded-lg"
                >
                  Discard
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={confirming}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {confirming ? "Saving..." : "Confirm & Verify Record"}
                </button>
              </div>
            </section>
          )}

          {/* Medical History Timeline */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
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
                    className="p-4 border border-slate-200 rounded-xl hover:border-blue-200 transition space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-blue-600" />
                        <span className="font-semibold text-sm capitalize">
                          {(item.record_type || "record").replace("_", " ")}
                        </span>
                        <span className="text-xs text-slate-500">{item.consultation_date}</span>
                      </div>
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 capitalize">
                        {item.verification_status}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700">{item.summary}</p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      {item.extracted_fields?.doctor_or_hospital && (
                        <span>Provider: {item.extracted_fields.doctor_or_hospital}</span>
                      )}
                      {item.extracted_fields?.medicines && (
                        <span>Meds: {item.extracted_fields.medicines}</span>
                      )}
                      {item.extracted_fields?.lab_results && (
                        <span>Labs: {item.extracted_fields.lab_results}</span>
                      )}
                      {item.storage_url && (
                        <a
                          href={item.storage_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline inline-flex items-center gap-1"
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
    </Layout>
  );
}