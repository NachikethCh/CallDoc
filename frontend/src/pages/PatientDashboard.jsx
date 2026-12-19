import { useEffect, useMemo, useRef, useState } from "react";
import {
  UploadCloud,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Clock,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  FlaskConical,
  Pill,
  Stethoscope,
  ExternalLink,
  UserPlus,
  UserX,
  X,
  Plus,
  Trash2,
} from "lucide-react";
import Layout from "../components/Layout";
import ShortIdCopy from "../components/ShortIdCopy";
import VerificationBadge from "../components/VerificationBadge";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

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

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "clinician_verified") return "clinician_verified";
  if (s === "patient_confirmed") return "patient_confirmed";
  if (s === "pending_review") return "pending_review";
  return "legacy_verified";
}

function RecordTypeIcon({ type }) {
  if (type === "lab_report") return <FlaskConical className="w-4 h-4 text-teal-700" />;
  if (type === "prescription") return <Pill className="w-4 h-4 text-sky-700" />;
  if (type === "visit_report") return <Stethoscope className="w-4 h-4 text-slate-700" />;
  return <FileText className="w-4 h-4 text-slate-600" />;
}

export default function PatientDashboard() {
  const { user } = useAuth();

  const [tab, setTab] = useState("overview"); // "overview" | "upload" | "access"
  const [uploadStep, setUploadStep] = useState("upload"); // "upload" | "review"

  const [timeline, setTimeline] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [authorizedDoctors, setAuthorizedDoctors] = useState([]);
  const [selectedDoctorToGrant, setSelectedDoctorToGrant] = useState("");
  const [doctorSearch, setDoctorSearch] = useState("");

  const [tierFilter, setTierFilter] = useState("all");
  const [timelineSearch, setTimelineSearch] = useState("");

  const [labFiles, setLabFiles] = useState([]);
  const [prescriptionFiles, setPrescriptionFiles] = useState([]);
  const [patientNotes, setPatientNotes] = useState("");
  const [extracting, setExtracting] = useState(false);

  const [pendingRecord, setPendingRecord] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const labInputRef = useRef(null);
  const rxInputRef = useRef(null);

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
      setErrorMsg(err.message || "Failed to load patient workspace.");
    }
  };

  useEffect(() => {
    loadData();
  }, [user.id]);

  const addFiles = (files, target) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    if (target === "lab") {
      setLabFiles((prev) => [...prev, ...list]);
    } else {
      setPrescriptionFiles((prev) => [...prev, ...list]);
    }
    setErrorMsg("");
  };

  const handleExtract = async (e) => {
    e.preventDefault();
    if (
      labFiles.length === 0 &&
      prescriptionFiles.length === 0 &&
      !patientNotes.trim()
    ) {
      setErrorMsg("Please attach at least one document or enter consultation notes.");
      return;
    }

    setErrorMsg("");
    setStatusMsg("");
    setExtracting(true);

    try {
      const res = await api.extractConsultationPreview({
        labFiles,
        prescriptionFiles,
        patient_reported_notes: patientNotes,
        patient_id: user.id,
        uploaded_by: user.id,
      });

      const ef = res.extracted_fields || {};
      const medicinesArr = Array.isArray(ef.medicines)
        ? ef.medicines.map((m) =>
            typeof m === "string"
              ? { name: m, dosage: "", frequency: "" }
              : {
                  name: m?.name || m?.medicine || "",
                  dosage: m?.dosage || m?.dose || "",
                  frequency: m?.frequency || m?.schedule || "",
                }
          )
        : [];

      const labsArr = Array.isArray(ef.lab_results)
        ? ef.lab_results.map((l) =>
            typeof l === "string"
              ? { name: l, value: "", unit: "", flag: "normal" }
              : {
                  name: l?.name || l?.test || l?.metric || "",
                  value: String(l?.value ?? ""),
                  unit: l?.unit || "",
                  flag: "normal",
                }
          )
        : [];

      const doctorOrHospital =
        typeof ef.doctor_or_hospital === "string"
          ? ef.doctor_or_hospital.trim()
          : formatEntry(ef.doctor_or_hospital);

      const fallbackSummary = [
        ef.summary || "",
        ef.patient_reported_notes
          ? `Patient-reported notes: ${ef.patient_reported_notes}`
          : "",
      ]
        .filter(Boolean)
        .join(" ");

      setPendingRecord({
        ...res,
        consultation_date: normalizeDateInput(ef.consultation_date),
        combined_extracted_fields: ef,
        extracted_fields: {
          doctor_or_hospital: doctorOrHospital,
          medicines: formatListField(ef.medicines, " | "),
          observations: formatListField(ef.observations, ", "),
          lab_results: formatListField(ef.lab_results, ", "),
          patient_reported_notes: ef.patient_reported_notes || patientNotes || "",
        },
        editable_medicines: medicinesArr,
        editable_labs: labsArr,
        summary: fallbackSummary,
      });
      setUploadStep("review");
    } catch (err) {
      setErrorMsg(err.message || "Extraction failed.");
    } finally {
      setExtracting(false);
    }
  };

  const handleConfirm = async () => {
    if (!pendingRecord) return;
    setConfirming(true);
    setErrorMsg("");
    setStatusMsg("");

    try {
      const medsPayload =
        pendingRecord.editable_medicines?.length
          ? pendingRecord.editable_medicines.filter((m) => m.name?.trim())
          : pendingRecord.extracted_fields?.medicines;

      const labsPayload =
        pendingRecord.editable_labs?.length
          ? pendingRecord.editable_labs.filter((l) => l.name?.trim())
          : pendingRecord.extracted_fields?.lab_results;

      const structuredFields = {
        ...(pendingRecord.combined_extracted_fields || {}),
        doctor_or_hospital:
          pendingRecord.extracted_fields?.doctor_or_hospital ??
          pendingRecord.combined_extracted_fields?.doctor_or_hospital ??
          "",
        medicines: medsPayload,
        lab_results: labsPayload,
        observations: pendingRecord.extracted_fields?.observations || "",
        patient_reported_notes:
          pendingRecord.extracted_fields?.patient_reported_notes || "",
        patient_edits: pendingRecord.patient_edits || {},
      };

      await api.confirmConsultation({
        consultation_id: pendingRecord.consultation_id,
        patient_id: user.id,
        consultation_date: pendingRecord.consultation_date || null,
        labFiles,
        prescriptionFiles,
        attachments: pendingRecord.attachments || [],
        extracted_fields: structuredFields,
        summary: pendingRecord.summary || "",
      });

      setPendingRecord(null);
      setUploadStep("upload");
      setLabFiles([]);
      setPrescriptionFiles([]);
      setPatientNotes("");
      setTab("overview");
      setStatusMsg("Consultation confirmed and saved to your medical history.");
      await loadData();
    } catch (err) {
      setErrorMsg(
        err.status === 409
          ? "This consultation was already confirmed (409 replay guard)."
          : err.message || "Failed to confirm consultation."
      );
    } finally {
      setConfirming(false);
    }
  };

  const handleDiscard = () => {
    setPendingRecord(null);
    setUploadStep("upload");
  };

  const handleGrantAccess = async (doctorId) => {
    const targetId = doctorId || selectedDoctorToGrant;
    if (!targetId) return;
    setErrorMsg("");
    try {
      await api.grantAccess(user.id, targetId);
      setSelectedDoctorToGrant("");
      setStatusMsg(`Access granted to ${targetId}.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || "Failed to grant access.");
    }
  };

  const handleRevokeAccess = async (doctorId) => {
    setErrorMsg("");
    try {
      await api.revokeAccess(user.id, doctorId);
      setStatusMsg(
        `Access revoked for ${doctorId}. Backend and AI reads are now blocked.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || "Failed to revoke access.");
    }
  };

  const updatePendingField = (key, value) => {
    setPendingRecord((prev) => ({
      ...prev,
      extracted_fields: {
        ...prev.extracted_fields,
        [key]: value,
      },
      patient_edits: {
        ...(prev.patient_edits || {}),
        [key]: value,
      },
    }));
  };

  const authorizedIds = useMemo(
    () => new Set(authorizedDoctors.map((d) => d.id)),
    [authorizedDoctors]
  );

  const availableDoctors = useMemo(() => {
    const q = doctorSearch.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (authorizedIds.has(doc.id)) return false;
      if (!q) return true;
      return (
        String(doc.name || "").toLowerCase().includes(q) ||
        String(doc.specialty || "").toLowerCase().includes(q) ||
        String(doc.id || "").toLowerCase().includes(q)
      );
    });
  }, [doctors, authorizedIds, doctorSearch]);

  const filteredTimeline = useMemo(() => {
    return timeline.filter((item) => {
      const normalized = normalizeStatus(item.verification_status);
      if (tierFilter !== "all" && normalized !== tierFilter) return false;
      if (!timelineSearch.trim()) return true;
      const q = timelineSearch.toLowerCase();
      const summaryText =
        typeof item.summary === "string" ? item.summary : formatEntry(item.summary);
      const rxText = formatListField(item.extracted_fields?.medicines, " ");
      const docText = formatEntry(item.extracted_fields?.doctor_or_hospital);
      return (
        summaryText.toLowerCase().includes(q) ||
        rxText.toLowerCase().includes(q) ||
        docText.toLowerCase().includes(q) ||
        String(item.record_type || "").toLowerCase().includes(q)
      );
    });
  }, [timeline, tierFilter, timelineSearch]);

  const combinedAttachments = [
    ...labFiles.map((f, i) => ({
      id: `lab-${f.name}-${i}`,
      filename: f.name,
      record_type: "lab_report",
      sizeLabel: formatBytes(f.size),
    })),
    ...prescriptionFiles.map((f, i) => ({
      id: `rx-${f.name}-${i}`,
      filename: f.name,
      record_type: "prescription",
      sizeLabel: formatBytes(f.size),
    })),
  ];

  return (
    <Layout activeTab={tab} onNavigate={setTab}>
      <div className="space-y-7">
        {statusMsg && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3 text-sm text-teal-900">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
              {statusMsg}
            </span>
            <button
              type="button"
              onClick={() => setStatusMsg("")}
              className="text-xs font-medium text-teal-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => setErrorMsg("")}
              className="text-xs font-medium text-rose-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {tab === "overview" && (
          <>
            <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200/80 pb-6">
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-medium text-teal-700">Patient space</p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Welcome back, {user.name || "Patient"}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span>Patient ID:</span>
                  <ShortIdCopy id={user.id} className="text-xs" />
                </div>
              </div>

              <div className="flex items-center gap-8 shrink-0">
                <div>
                  <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
                    {timeline.length}
                  </p>
                  <p className="text-xs text-slate-500">Saved records</p>
                </div>
                <div className="h-9 w-px bg-slate-200" aria-hidden="true" />
                <div>
                  <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
                    {authorizedDoctors.length}
                  </p>
                  <p className="text-xs text-slate-500">Authorized doctors</p>
                </div>
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <button
                type="button"
                onClick={() => {
                  setTab("upload");
                  setUploadStep(pendingRecord ? "review" : "upload");
                }}
                className="group flex flex-col justify-between gap-6 rounded-2xl border border-teal-200/80 bg-white/95 p-7 text-left transition-all hover:border-teal-500 hover:bg-teal-50/35"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-700 text-white">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-400 group-hover:translate-x-1 group-hover:text-teal-700 transition-transform" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Upload Medical Records
                  </h2>
                  <p className="text-sm text-slate-600">
                    Extract lab reports, prescriptions, and notes, then confirm &amp; save to your
                    timeline.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTab("access")}
                className="group flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-white/95 p-7 text-left transition-all hover:border-teal-500 hover:bg-slate-50/60"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-400 group-hover:translate-x-1 group-hover:text-teal-700 transition-transform" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Doctor Access Control
                  </h2>
                  <p className="text-sm text-slate-600">
                    Grant or revoke clinician access. Revoking immediately blocks AI and timeline
                    reads.
                  </p>
                </div>
              </button>
            </section>

            <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 sm:p-7 space-y-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <Clock className="w-5 h-5 text-teal-700" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Medical History Timeline
                    </h2>
                    <p className="text-xs text-slate-500">
                      Chronological view of confirmed consultations and reports
                    </p>
                  </div>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={timelineSearch}
                    onChange={(e) => setTimelineSearch(e.target.value)}
                    placeholder="Search records or medicines..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5" role="tablist">
                {[
                  { id: "all", label: "All records" },
                  { id: "clinician_verified", label: "Clinician verified" },
                  { id: "patient_confirmed", label: "Patient confirmed" },
                  { id: "legacy_verified", label: "Legacy verified" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={tierFilter === f.id}
                    onClick={() => setTierFilter(f.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      tierFilter === f.id
                        ? "bg-teal-700 text-white"
                        : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredTimeline.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No matching medical records found.
                </p>
              ) : (
                <div className="divide-y divide-slate-200/80">
                  {filteredTimeline.map((item, idx) => {
                    const doctorLabel =
                      typeof item.extracted_fields?.doctor_or_hospital === "string"
                        ? item.extracted_fields.doctor_or_hospital.trim()
                        : formatEntry(item.extracted_fields?.doctor_or_hospital);
                    const medicinesLabel = formatListField(
                      item.extracted_fields?.medicines,
                      ", "
                    );
                    const labResultsLabel = formatListField(
                      item.extracted_fields?.lab_results,
                      ", "
                    );
                    const summaryText =
                      typeof item.summary === "string"
                        ? item.summary
                        : formatEntry(item.summary);
                    const notesText = item.extracted_fields?.patient_reported_notes;

                    return (
                      <article
                        key={
                          item.document_id ||
                          item.consultation_id ||
                          item.id ||
                          `${item.record_type || "record"}-${idx}`
                        }
                        className="py-5 first:pt-1 last:pb-1 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-50 border border-slate-200/80">
                              <RecordTypeIcon type={item.record_type} />
                            </div>
                            <div>
                              <h3 className="font-display text-sm font-semibold text-slate-900 capitalize">
                                {(item.record_type || "record").replace("_", " ")}
                              </h3>
                              <p className="font-mono text-xs text-slate-500">
                                {item.consultation_date || "Undated"}
                              </p>
                            </div>
                          </div>
                          <VerificationBadge status={normalizeStatus(item.verification_status)} />
                        </div>

                        <p className="text-sm text-slate-700 leading-relaxed pl-11">
                          {summaryText || "No written summary recorded."}
                        </p>

                        {notesText && (
                          <p className="ml-11 rounded-lg border border-amber-200/70 bg-amber-50/60 px-3 py-2 text-xs text-amber-900">
                            <span className="font-semibold">Patient-reported note:</span>{" "}
                            {formatEntry(notesText)}
                          </p>
                        )}

                        <div className="flex flex-wrap gap-2 pl-11 text-xs">
                          {doctorLabel && (
                            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                              {doctorLabel}
                            </span>
                          )}
                          {medicinesLabel && (
                            <span className="rounded-lg bg-sky-50 px-2.5 py-1 font-medium text-sky-800">
                              Rx: {medicinesLabel}
                            </span>
                          )}
                          {labResultsLabel && (
                            <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-mono text-teal-800">
                              {labResultsLabel}
                            </span>
                          )}
                          {item.storage_url && (
                            <a
                              href={item.storage_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 font-medium text-teal-700 hover:underline"
                            >
                              Original Doc <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {tab === "upload" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setTab("overview")}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-teal-700"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Overview</span>
                </button>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  {uploadStep === "review"
                    ? "Review Consultation Preview"
                    : "Upload Medical Records"}
                </h1>
              </div>

              {uploadStep === "review" && pendingRecord && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleDiscard}
                    disabled={confirming}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={confirming || !pendingRecord.consultation_id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{confirming ? "Saving..." : "Confirm & Save"}</span>
                  </button>
                </div>
              )}
            </div>

            {uploadStep === "upload" ? (
              <form onSubmit={handleExtract} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <FlaskConical className="w-5 h-5 text-teal-700" />
                      <div>
                        <h2 className="font-display text-base font-semibold text-slate-900">
                          Lab Reports
                        </h2>
                        <p className="text-xs text-slate-500">PDF, JPG, PNG</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => labInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-8 hover:border-teal-500"
                    >
                      <UploadCloud className="w-6 h-6 text-teal-700" />
                      <span className="text-sm font-medium text-slate-800">
                        Select lab report files
                      </span>
                    </button>
                    <input
                      ref={labInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      multiple
                      className="hidden"
                      onChange={(e) => addFiles(e.target.files, "lab")}
                    />
                    {labFiles.length > 0 && (
                      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {labFiles.map((f, idx) => (
                          <li
                            key={`${f.name}-${idx}`}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <span className="truncate font-medium">{f.name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setLabFiles((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <Pill className="w-5 h-5 text-sky-700" />
                      <div>
                        <h2 className="font-display text-base font-semibold text-slate-900">
                          Prescriptions
                        </h2>
                        <p className="text-xs text-slate-500">PDF, JPG, PNG</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => rxInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-8 hover:border-teal-500"
                    >
                      <UploadCloud className="w-6 h-6 text-sky-700" />
                      <span className="text-sm font-medium text-slate-800">
                        Select prescription files
                      </span>
                    </button>
                    <input
                      ref={rxInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      multiple
                      className="hidden"
                      onChange={(e) => addFiles(e.target.files, "rx")}
                    />
                    {prescriptionFiles.length > 0 && (
                      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {prescriptionFiles.map((f, idx) => (
                          <li
                            key={`${f.name}-${idx}`}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <span className="truncate font-medium">{f.name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setPrescriptionFiles((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-2">
                  <label
                    htmlFor="patient-notes"
                    className="block font-display text-sm font-semibold text-slate-900"
                  >
                    Patient-Reported Consultation Notes
                  </label>
                  <textarea
                    id="patient-notes"
                    rows={4}
                    value={patientNotes}
                    onChange={(e) => setPatientNotes(e.target.value)}
                    placeholder="Symptoms discussed, doctor advice, or follow-up instructions..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm focus:border-teal-600 focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={extracting}
                    className="rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    {extracting ? "Extracting consultation..." : "Extract & Review"}
                  </button>
                </div>
              </form>
            ) : (
              pendingRecord && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white/95 p-5 space-y-3">
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Consultation Attachments
                    </h2>
                    {(pendingRecord.attachments?.length || combinedAttachments.length) > 0 ? (
                      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                        {(pendingRecord.attachments?.length
                          ? pendingRecord.attachments
                          : combinedAttachments
                        ).map((att, i) => (
                          <li
                            key={att.document_id || att.id || `${att.filename}-${i}`}
                            className="px-3 py-2 text-xs"
                          >
                            <p className="font-medium text-slate-800 break-all">
                              {att.filename}
                            </p>
                            <p className="text-slate-500 capitalize">
                              {(att.record_type || "attachment").replace("_", " ")}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">Notes-only consultation.</p>
                    )}
                  </aside>

                  <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Date
                        </label>
                        <input
                          type="date"
                          value={pendingRecord.consultation_date || ""}
                          onChange={(e) =>
                            setPendingRecord({
                              ...pendingRecord,
                              consultation_date: e.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Doctor / Hospital
                        </label>
                        <input
                          type="text"
                          value={pendingRecord.extracted_fields?.doctor_or_hospital || ""}
                          onChange={(e) =>
                            updatePendingField("doctor_or_hospital", e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700">
                          Medicines
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingRecord((prev) => ({
                              ...prev,
                              editable_medicines: [
                                ...(prev.editable_medicines || []),
                                { name: "", dosage: "", frequency: "" },
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add medicine
                        </button>
                      </div>
                      {(pendingRecord.editable_medicines || []).map((m, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            value={m.name}
                            placeholder="Medicine"
                            onChange={(e) =>
                              setPendingRecord((prev) => ({
                                ...prev,
                                editable_medicines: prev.editable_medicines.map((row, i) =>
                                  i === idx ? { ...row, name: e.target.value } : row
                                ),
                              }))
                            }
                            className="col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                          />
                          <input
                            value={m.dosage}
                            placeholder="Dosage"
                            onChange={(e) =>
                              setPendingRecord((prev) => ({
                                ...prev,
                                editable_medicines: prev.editable_medicines.map((row, i) =>
                                  i === idx ? { ...row, dosage: e.target.value } : row
                                ),
                              }))
                            }
                            className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono"
                          />
                          <input
                            value={m.frequency}
                            placeholder="Schedule"
                            onChange={(e) =>
                              setPendingRecord((prev) => ({
                                ...prev,
                                editable_medicines: prev.editable_medicines.map((row, i) =>
                                  i === idx ? { ...row, frequency: e.target.value } : row
                                ),
                              }))
                            }
                            className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setPendingRecord((prev) => ({
                                ...prev,
                                editable_medicines: prev.editable_medicines.filter(
                                  (_, i) => i !== idx
                                ),
                              }))
                            }
                            className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Lab Results / Units
                      </label>
                      <input
                        type="text"
                        value={pendingRecord.extracted_fields?.lab_results || ""}
                        onChange={(e) => updatePendingField("lab_results", e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-amber-800 mb-1">
                        Patient-Reported Consultation Notes
                      </label>
                      <textarea
                        rows={3}
                        value={pendingRecord.extracted_fields?.patient_reported_notes || ""}
                        onChange={(e) =>
                          updatePendingField("patient_reported_notes", e.target.value)
                        }
                        className="w-full rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Consultation Summary
                      </label>
                      <textarea
                        rows={2}
                        value={pendingRecord.summary || ""}
                        onChange={(e) =>
                          setPendingRecord({ ...pendingRecord, summary: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="flex justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={handleDiscard}
                        disabled={confirming}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Discard
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={confirming || !pendingRecord.consultation_id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{confirming ? "Saving..." : "Confirm & Save"}</span>
                      </button>
                    </div>
                  </section>
                </div>
              )
            )}
          </div>
        )}

        {tab === "access" && (
          <div className="space-y-6">
            <div className="border-b border-slate-200/80 pb-5">
              <button
                type="button"
                onClick={() => setTab("overview")}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-teal-700"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Overview</span>
              </button>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                Doctor Access Control
              </h1>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <section className="rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Authorized Doctors ({authorizedDoctors.length})
                </h2>
                {authorizedDoctors.length === 0 ? (
                  <p className="text-xs text-slate-500">No doctors currently have access.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {authorizedDoctors.map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {doc.name}
                          </p>
                          <p className="text-xs text-slate-500 break-all">
                            <span className="font-mono">{doc.id}</span> · {doc.specialty}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRevokeAccess(doc.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 shrink-0"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>Revoke</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-4">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Grant New Access
                </h2>

                <div className="flex items-center gap-2">
                  <select
                    value={selectedDoctorToGrant}
                    onChange={(e) => setSelectedDoctorToGrant(e.target.value)}
                    className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    <option value="">Select Doctor ID...</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.id})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleGrantAccess()}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Grant</span>
                  </button>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={doctorSearch}
                    onChange={(e) => setDoctorSearch(e.target.value)}
                    placeholder="Filter doctors by name or specialty..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs"
                  />
                </div>

                <ul className="divide-y divide-slate-100">
                  {availableDoctors.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">{doc.name}</p>
                        <p className="text-xs text-slate-500">
                          {doc.specialty} · {doc.hospital || doc.id}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleGrantAccess(doc.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Grant Access</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
