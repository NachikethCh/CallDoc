import { useEffect, useMemo, useState } from "react";
import {
  Users,
  Send,
  Brain,
  FileText,
  MessageSquarePlus,
  X,
  AlertCircle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  ArrowRight,
  Search,
  CheckCircle2,
} from "lucide-react";
import Layout from "../components/Layout";
import ShortIdCopy from "../components/ShortIdCopy";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";

const STARTER_PROMPTS = [
  "Summarize HbA1c and lipid trends",
  "List active prescriptions and dosages",
  "Highlight flagged kidney & urine findings",
  "Show record verification tier breakdown",
];

function AssistantMessage({ message }) {
  const [showSources, setShowSources] = useState(false);

  const memoryItems = Array.isArray(message.memory_used)
    ? message.memory_used
    : message.memory_used
    ? [String(message.memory_used)]
    : [];
  const hasMemory = memoryItems.length > 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
      <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
        {message.content}
      </p>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span
          className={`text-xs font-semibold px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 ${
            hasMemory
              ? "bg-teal-50 text-teal-800 border border-teal-200"
              : "bg-slate-100 text-slate-600"
          }`}
        >
          <Brain className="w-3.5 h-3.5" />
          {hasMemory
            ? `Hindsight Memory Used (${memoryItems.length})`
            : "No Hindsight Memory Returned"}
        </span>

        {message.sources?.length > 0 && (
          <button
            type="button"
            onClick={() => setShowSources((prev) => !prev)}
            className="text-xs font-medium text-teal-700 hover:bg-teal-50 px-2.5 py-1 rounded-full inline-flex items-center gap-1"
          >
            {showSources ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            Recalled Sources ({message.sources.length})
          </button>
        )}
      </div>

      {showSources && message.sources?.length > 0 && (
        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 space-y-1.5 max-h-48 overflow-y-auto">
          {message.sources.map((s, idx) =>
            typeof s === "string" ? (
              <div key={idx} className="text-xs text-slate-600 font-mono break-all">
                {s}
              </div>
            ) : (
              <div
                key={s.document_id || idx}
                className="flex items-center justify-between text-xs text-slate-600"
              >
                <span className="capitalize font-medium text-slate-800">
                  {(s.record_type || "record").replace("_", " ")}
                </span>
                <span className="font-mono text-slate-500">
                  {s.date} · {s.document_id}
                </span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

export default function DoctorDashboard() {
  const { user } = useAuth();

  const [tab, setTab] = useState("patients"); // "patients" | "workspace" | "opinions"
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientSearch, setPatientSearch] = useState("");

  const [timeline, setTimeline] = useState([]);
  const [opinions, setOpinions] = useState([]);
  const [allDoctors, setAllDoctors] = useState([]);
  const [rightTab, setRightTab] = useState("timeline"); // "timeline" | "opinions"

  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [asking, setAsking] = useState(false);

  const [showOpinionModal, setShowOpinionModal] = useState(false);
  const [seniorDoctorId, setSeniorDoctorId] = useState("");
  const [opinionQuestion, setOpinionQuestion] = useState("");
  const [submittingOpinion, setSubmittingOpinion] = useState(false);

  const [responseDraft, setResponseDraft] = useState("");
  const [selectedOpinionId, setSelectedOpinionId] = useState("");

  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    async function init() {
      try {
        const [pts, docs] = await Promise.all([
          api.getAuthorizedPatients(user.id),
          api.getDoctors(),
        ]);
        setPatients(pts || []);
        setAllDoctors(docs || []);
      } catch (err) {
        setErrorMsg(err.message || "Failed to load doctor directory.");
      }
    }
    init();
  }, [user.id]);

  const loadPatientCase = async (patient) => {
    setSelectedPatient(patient);
    setTab("workspace");
    setMessages([]);
    setErrorMsg("");
    try {
      const [tl, ops] = await Promise.all([
        api.getPatientTimeline(patient.id, user.id),
        api.getPatientOpinions(patient.id),
      ]);
      setTimeline(tl || []);
      setOpinions(ops || []);
      if (ops?.length) setSelectedOpinionId(ops[0].id);
    } catch (err) {
      setErrorMsg(
        err.status === 403
          ? "Access revoked or unauthorized (403): This patient has not granted you active access."
          : err.message || "Failed to load patient records."
      );
      setTimeline([]);
    }
  };

  const sendQuestion = async (rawText) => {
    const q = String(rawText || "").trim();
    if (!selectedPatient || !q) return;
    setQuestion("");
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setAsking(true);
    setErrorMsg("");

    try {
      const res = await api.askDoctorAI({
        doctor_id: user.id,
        patient_id: selectedPatient.id,
        question: q,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          sources: res.sources || [],
          memory_used: res.memory_used || [],
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err.status === 403
          ? "Access revoked (403): AI queries are blocked for this patient."
          : err.message || "AI query failed."
      );
    } finally {
      setAsking(false);
    }
  };

  const handleRequestOpinion = async (e) => {
    e.preventDefault();
    if (!selectedPatient || !seniorDoctorId || !opinionQuestion.trim()) return;
    setSubmittingOpinion(true);
    setErrorMsg("");
    try {
      const snapshot = {
        verified_record_count: timeline.length,
        records: timeline.map((r) => ({
          id: r.id || r.document_id,
          date: r.consultation_date,
          record_type: r.record_type,
          summary: r.summary,
        })),
      };
      await api.requestOpinion({
        patient_id: selectedPatient.id,
        requesting_doctor_id: user.id,
        senior_doctor_id: seniorDoctorId,
        question: opinionQuestion.trim(),
        context_snapshot: snapshot,
      });
      const updated = await api.getPatientOpinions(selectedPatient.id);
      setOpinions(updated || []);
      setOpinionQuestion("");
      setSeniorDoctorId("");
      setShowOpinionModal(false);
      setRightTab("opinions");
      setStatusMsg("Senior opinion request sent.");
    } catch (err) {
      setErrorMsg(
        err.status === 403
          ? "Access revoked (403): Opinion requests are blocked for this patient."
          : err.message || "Failed to send opinion request."
      );
    } finally {
      setSubmittingOpinion(false);
    }
  };

  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        String(p.name || "").toLowerCase().includes(q) ||
        String(p.id || "").toLowerCase().includes(q)
    );
  }, [patients, patientSearch]);

  const seniorDoctors = allDoctors.filter((d) => d.id !== user.id);
  const openOpinionCount = opinions.filter((o) => o.status === "open").length;
  const activeOpinion =
    opinions.find((o) => o.id === selectedOpinionId) || opinions[0] || null;

  return (
    <Layout
      activeTab={tab === "workspace" ? "patients" : tab}
      onNavigate={(next) => setTab(next)}
      openOpinionCount={openOpinionCount}
    >
      <div className="space-y-6">
        {statusMsg && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/80 px-4 py-3 text-sm text-teal-900">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700" />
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

        {tab === "patients" && (
          <div className="space-y-6">
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200/80 pb-6">
              <div className="space-y-1">
                <p className="text-xs font-medium text-teal-700">Doctor workspace</p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  Authorized Patients
                </h1>
                <p className="text-sm text-slate-600">
                  {user.name} · Select a patient to open their AI assistant and timeline.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Search authorized patients..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm"
                />
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white/95 overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-6 py-3.5 text-xs font-medium text-slate-500">
                <Users className="w-4 h-4 text-teal-700" />
                <span>{filteredPatients.length} authorized patient(s)</span>
              </div>

              {filteredPatients.length === 0 ? (
                <p className="px-6 py-14 text-center text-sm text-slate-500">
                  No patients have granted you active access.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {filteredPatients.map((p) => (
                    <li
                      key={p.id}
                      onClick={() => loadPatientCase(p)}
                      className="group flex cursor-pointer flex-col gap-3 px-6 py-5 transition-colors hover:bg-teal-50/35 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="font-display text-base font-bold text-slate-900 group-hover:text-teal-800">
                          {p.name}
                        </p>
                        <ShortIdCopy id={p.id} className="text-xs" />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          loadPatientCase(p);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 group-hover:border-teal-600 group-hover:bg-teal-700 group-hover:text-white"
                      >
                        <span>Open workspace</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {tab === "workspace" && selectedPatient && (
          <div className="space-y-6">
            <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200/80 pb-5">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setTab("patients")}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-teal-700"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Authorized Patients</span>
                </button>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  {selectedPatient.name}
                </h1>
                <ShortIdCopy id={selectedPatient.id} className="text-xs" />
              </div>
              <button
                type="button"
                onClick={() => setShowOpinionModal(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <MessageSquarePlus className="w-4 h-4" />
                <span>Request Senior Opinion</span>
              </button>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section className="lg:col-span-6 flex flex-col rounded-2xl border border-slate-200 bg-white/95 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <Brain className="w-4 h-4 text-teal-700" />
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Doctor AI Assistant
                    </h2>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    PostgreSQL + Hindsight
                  </span>
                </div>

                <div className="min-h-[360px] max-h-[520px] overflow-y-auto space-y-3 bg-slate-50/50 p-4">
                  {messages.length === 0 ? (
                    <div className="space-y-2 py-2">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => sendQuestion(prompt)}
                          className="block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:border-teal-500"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    messages.map((m, idx) =>
                      m.role === "user" ? (
                        <div
                          key={idx}
                          className="ml-8 rounded-xl bg-teal-700 px-4 py-2.5 text-sm text-white"
                        >
                          {m.content}
                        </div>
                      ) : (
                        <AssistantMessage key={idx} message={m} />
                      )
                    )
                  )}
                  {asking && (
                    <p className="text-xs text-slate-500">Reviewing patient records...</p>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendQuestion(question);
                  }}
                  className="flex items-center gap-2 border-t border-slate-100 bg-white p-3.5"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g., Summarize HbA1c and medication changes over time"
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{asking ? "Thinking..." : "Ask"}</span>
                  </button>
                </form>
              </section>

              <section className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white/95 p-5 space-y-4">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100/90 p-1 w-fit">
                  <button
                    type="button"
                    onClick={() => setRightTab("timeline")}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                      rightTab === "timeline"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600"
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Timeline ({timeline.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab("opinions")}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      rightTab === "opinions"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600"
                    }`}
                  >
                    Opinions ({opinions.length})
                  </button>
                </div>

                {rightTab === "timeline" ? (
                  timeline.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                      No verified records found.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/80 max-h-[520px] overflow-y-auto pr-1">
                      {timeline.map((item) => (
                        <div
                          key={item.id || item.document_id}
                          className="py-4 first:pt-1 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-900 capitalize">
                              {(item.record_type || "record").replace("_", " ")} ·{" "}
                              <span className="font-mono text-slate-500 font-normal">
                                {item.consultation_date}
                              </span>
                            </span>
                            <span className="font-semibold text-teal-700 capitalize">
                              {item.verification_status}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700">{item.summary}</p>
                          {item.storage_url && (
                            <a
                              href={item.storage_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                            >
                              Original Document <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                ) : opinions.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No specialist opinions requested yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {opinions.map((op) => (
                      <div
                        key={op.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 text-sm"
                      >
                        <div className="flex justify-between text-xs text-slate-500">
                          <span className="font-mono">To: {op.senior_doctor_id}</span>
                          <span className="capitalize font-semibold">{op.status}</span>
                        </div>
                        <p className="font-medium text-slate-900">Q: {op.question}</p>
                        {op.response_note ? (
                          <p className="rounded-lg border border-slate-200 bg-white p-3 text-slate-700">
                            <strong>Advisory Note:</strong> {op.response_note}
                          </p>
                        ) : (
                          <p className="text-xs font-medium text-amber-700">
                            Awaiting senior doctor response.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {tab === "opinions" && (
          <div className="space-y-5">
            <div className="border-b border-slate-200/80 pb-5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                Specialist Opinions
              </h1>
              <p className="text-sm text-slate-600">
                Review senior opinion requests for the active patient case.
              </p>
            </div>

            {opinions.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white/95 p-10 text-center text-sm text-slate-500">
                Open an authorized patient workspace to view or request specialist opinions.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <aside className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white/95 divide-y divide-slate-100">
                  {opinions.map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setSelectedOpinionId(op.id)}
                      className={`w-full px-5 py-4 text-left ${
                        activeOpinion?.id === op.id ? "bg-teal-50/50" : "hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-xs font-mono text-slate-500">{op.senior_doctor_id}</p>
                      <p className="text-sm font-medium text-slate-900 line-clamp-2">
                        {op.question}
                      </p>
                    </button>
                  ))}
                </aside>
                {activeOpinion && (
                  <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white/95 p-6 space-y-4">
                    <p className="text-sm font-semibold text-slate-900">
                      {activeOpinion.question}
                    </p>
                    {activeOpinion.response_note ? (
                      <p className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-sm text-slate-800">
                        {activeOpinion.response_note}
                      </p>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setResponseDraft("");
                          setStatusMsg("Advisory draft cleared locally.");
                        }}
                        className="space-y-3"
                      >
                        <textarea
                          rows={3}
                          value={responseDraft}
                          onChange={(e) => setResponseDraft(e.target.value)}
                          placeholder="Advisory note..."
                          className="w-full rounded-xl border border-slate-200 p-3 text-sm"
                        />
                      </form>
                    )}
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {showOpinionModal && selectedPatient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Request Senior Opinion
              </h3>
              <button
                type="button"
                onClick={() => setShowOpinionModal(false)}
                className="rounded-lg p-1 hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleRequestOpinion} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Senior / Specialist Doctor
                </label>
                <select
                  required
                  value={seniorDoctorId}
                  onChange={(e) => setSeniorDoctorId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                >
                  <option value="">Select specialist...</option>
                  {seniorDoctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.specialty})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Specific Clinical Question
                </label>
                <textarea
                  required
                  rows={3}
                  value={opinionQuestion}
                  onChange={(e) => setOpinionQuestion(e.target.value)}
                  placeholder="Describe the question for the senior specialist..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submittingOpinion}
                className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {submittingOpinion ? "Sending..." : "Send Consultation Request"}
              </button>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
