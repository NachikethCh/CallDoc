import { useEffect, useState } from "react";
import {
  Users,
  Send,
  Brain,
  FileText,
  MessageSquarePlus,
  X,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api";

export default function DoctorDashboard() {
  const { user } = useAuth();
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [opinions, setOpinions] = useState([]);
  const [allDoctors, setAllDoctors] = useState([]);

  // AI Assistant state
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [asking, setAsking] = useState(false);

  // Senior Opinion Modal state
  const [showOpinionModal, setShowOpinionModal] = useState(false);
  const [seniorDoctorId, setSeniorDoctorId] = useState("");
  const [opinionQuestion, setOpinionQuestion] = useState("");
  const [submittingOpinion, setSubmittingOpinion] = useState(false);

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
        if (pts?.length) setSelectedPatient(pts[0]);
      } catch (err) {
        setErrorMsg(err.message);
      }
    }
    init();
  }, [user.id]);

  useEffect(() => {
    if (!selectedPatient) return;
    setMessages([]);
    setErrorMsg("");
    Promise.all([
      api.getPatientTimeline(selectedPatient.id),
      api.getPatientOpinions(selectedPatient.id),
    ])
      .then(([tl, ops]) => {
        setTimeline(tl || []);
        setOpinions(ops || []);
      })
      .catch((err) => setErrorMsg(err.message));
  }, [selectedPatient]);

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!selectedPatient || !question.trim()) return;
    const q = question.trim();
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
          memory_used: Boolean(res.memory_used),
        },
      ]);
    } catch (err) {
      setErrorMsg(err.message);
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
      const snapshot = timeline
        .map((r) => `${r.consultation_date} [${r.record_type}]: ${r.summary}`)
        .join("\n");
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
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmittingOpinion(false);
    }
  };

  const seniorDoctors = allDoctors.filter((d) => d.id !== user.id);

  return (
    <Layout>
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Authorized Patients Sidebar */}
        <aside className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 h-fit">
          <h2 className="font-semibold text-sm flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" /> Authorized Patients
          </h2>
          {patients.length === 0 ? (
            <p className="text-xs text-slate-500">
              No patients have granted you active access.
            </p>
          ) : (
            <div className="space-y-2">
              {patients.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPatient(p)}
                  className={`w-full text-left p-3 rounded-xl border transition ${
                    selectedPatient?.id === p.id
                      ? "bg-blue-50 border-blue-300 text-blue-900"
                      : "bg-white border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <p className="text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.id}</p>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <div className="lg:col-span-3 space-y-6">
          {!selectedPatient ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-slate-500 text-sm">
              Select an authorized patient to view their medical history and ask the AI assistant.
            </div>
          ) : (
            <>
              {/* Header + Senior Opinion Trigger */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-lg">{selectedPatient.name}</h2>
                  <p className="text-xs text-slate-500">Patient ID: {selectedPatient.id}</p>
                </div>
                <button
                  onClick={() => setShowOpinionModal(true)}
                  className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg flex items-center gap-1.5"
                >
                  <MessageSquarePlus className="w-4 h-4" /> Request Senior Opinion
                </button>
              </div>

              {/* AI Assistant Chat */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-base flex items-center gap-2">
                    <Brain className="w-4 h-4 text-blue-600" /> Doctor AI Assistant
                  </h3>
                  <span className="text-xs text-slate-500">
                    Grounded in verified records & longitudinal memory
                  </span>
                </div>

                <div className="h-64 overflow-y-auto space-y-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Ask about previous readings, medications, lab trends, or visit history...
                    </p>
                  ) : (
                    messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl text-sm space-y-2 ${
                          m.role === "user"
                            ? "bg-blue-600 text-white ml-12"
                            : "bg-white border border-slate-200 mr-8"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.content}</p>
                        {m.role === "assistant" && (
                          <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`px-2 py-0.5 rounded-full font-medium ${
                                m.memory_used
                                  ? "bg-indigo-50 text-indigo-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {m.memory_used ? "Hindsight Memory Used" : "No Hindsight Memory Returned"}
                            </span>
                            {m.sources?.map((s) => (
                              <span
                                key={s.document_id}
                                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600"
                              >
                                {s.date} • {s.record_type}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAsk} className="flex gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g., Summarize HbA1c and medication changes over time"
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <button
                    type="submit"
                    disabled={asking}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" /> {asking ? "Thinking..." : "Ask"}
                  </button>
                </form>
              </section>

              {/* Verified Case Timeline */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                <h3 className="font-semibold text-base flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" /> Verified Patient Timeline
                </h3>
                {timeline.length === 0 ? (
                  <p className="text-xs text-slate-500">No verified records found.</p>
                ) : (
                  timeline.map((item) => (
                    <div
                      key={item.document_id}
                      className="p-3.5 border border-slate-200 rounded-xl space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold text-slate-800 capitalize">
                          {(item.record_type || "record").replace("_", " ")} • {item.consultation_date}
                        </span>
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full capitalize">
                          {item.verification_status}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700">{item.summary}</p>
                      {item.storage_url && (
                        <a
                          href={item.storage_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1"
                        >
                          Original Document <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))
                )}
              </section>

              {/* Senior Doctor Opinions Thread */}
              {opinions.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
                  <h3 className="font-semibold text-base">Senior Doctor Opinions</h3>
                  {opinions.map((op) => (
                    <div key={op.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-sm">
                      <div className="flex justify-between text-xs text-slate-500">
                        <span>To: {op.senior_doctor_id}</span>
                        <span className="capitalize font-medium">{op.status}</span>
                      </div>
                      <p className="font-medium text-slate-800">Q: {op.question}</p>
                      {op.response_note ? (
                        <p className="text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200">
                          <strong>Advisory Note:</strong> {op.response_note}
                        </p>
                      ) : (
                        <p className="text-xs text-amber-700">Awaiting senior doctor response.</p>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </div>

      {/* Request Senior Opinion Modal */}
      {showOpinionModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base">Request Senior Opinion</h3>
              <button onClick={() => setShowOpinionModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleRequestOpinion} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Senior / Specialist Doctor
                </label>
                <select
                  required
                  value={seniorDoctorId}
                  onChange={(e) => setSeniorDoctorId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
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
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Specific Clinical Question
                </label>
                <textarea
                  required
                  rows={3}
                  value={opinionQuestion}
                  onChange={(e) => setOpinionQuestion(e.target.value)}
                  placeholder="Describe the question for the senior specialist..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <p className="text-xs text-slate-500">
                Patient timeline summary ({timeline.length} verified records) will be auto-attached.
              </p>
              <button
                type="submit"
                disabled={submittingOpinion}
                className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg"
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