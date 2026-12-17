const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

// Synthetic mock state (used ONLY when VITE_USE_MOCK=true)
let mockDoctors = [
  { id: "DOC-201", name: "Dr. Ananya Rao", specialty: "Internal Medicine", is_senior: false },
  { id: "DOC-202", name: "Dr. Vikram Mehta", specialty: "Endocrinology (Senior)", is_senior: true },
];

let mockTimeline = [
  {
    document_id: "doc-101",
    patient_id: "PAT-1001",
    consultation_date: "2025-11-12",
    record_type: "prescription",
    storage_url: "#mock-rx-nov",
    verification_status: "verified",
    extracted_fields: {
      consultation_date: "2025-11-12",
      doctor_or_hospital: "Dr. Ananya Rao / Apollo Care Clinic",
      medicines: "Metformin 500mg twice daily (30 days)",
      observations: "Mild fatigue; elevated fasting glucose.",
      lab_results: "",
    },
    summary: "Prescribed Metformin 500mg twice daily for 30 days due to elevated glucose.",
  },
  {
    document_id: "doc-102",
    patient_id: "PAT-1001",
    consultation_date: "2026-01-05",
    record_type: "lab_report",
    storage_url: "#mock-lab-jan",
    verification_status: "verified",
    extracted_fields: {
      consultation_date: "2026-01-05",
      doctor_or_hospital: "Dr. Ananya Rao / City Diagnostics",
      medicines: "",
      observations: "Improving glycemic trend over 8 weeks.",
      lab_results: "HbA1c: 6.4%, Fasting Glucose: 118 mg/dL",
    },
    summary: "HbA1c improved to 6.4% and fasting glucose is 118 mg/dL.",
  },
];

let mockAccess = ["DOC-201"];
let mockOpinions = [];

async function request(path, options = {}) {
  const token = localStorage.getItem("cr_token");
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  isMockMode: USE_MOCK,

  // --- Auth & Doctors ---
  async register(payload) {
    if (USE_MOCK) {
      const id = payload.role === "patient" ? "PAT-1001" : "DOC-201";
      return { id, name: payload.name, email: payload.email, role: payload.role, token: "mock-token" };
    }
    return request("/auth/register", { method: "POST", body: JSON.stringify(payload) });
  },

  async login(payload) {
    if (USE_MOCK) {
      const isDoc = payload.role === "doctor";
      return {
        id: isDoc ? "DOC-201" : "PAT-1001",
        name: isDoc ? "Dr. Ananya Rao" : "Ravi Kumar",
        email: payload.email,
        role: payload.role,
        token: "mock-token",
      };
    }
    return request("/auth/login", { method: "POST", body: JSON.stringify(payload) });
  },

  async getDoctors() {
    if (USE_MOCK) return mockDoctors;
    return request("/doctors");
  },

  // --- Unified Records Pipeline ---
  async extractRecord({ file, raw_text, record_type, doctor_id, patient_id }) {
    if (USE_MOCK) {
      await new Promise((r) => setTimeout(r, 600));
      return {
        document_id: `doc-${Date.now()}`,
        storage_url: file ? URL.createObjectURL(file) : null,
        verification_status: "pending",
        extracted_fields: {
          consultation_date: new Date().toISOString().slice(0, 10),
          doctor_or_hospital: doctor_id ? `${doctor_id}` : "Self-reported",
          medicines: "",
          observations: raw_text || "Extracted from uploaded file (mock preview).",
          lab_results: "",
        },
        summary: `MOCK PREVIEW: Extracted ${record_type.replace("_", " ")} pending patient review.`,
      };
    }
    const formData = new FormData();
    if (file) formData.append("file", file);
    if (raw_text) formData.append("raw_text", raw_text);
    formData.append("record_type", record_type);
    if (doctor_id) formData.append("doctor_id", doctor_id);
    if (patient_id) formData.append("patient_id", patient_id);
    return request("/records/extract", { method: "POST", body: formData });
  },

  async confirmRecord({ document_id, patient_id, consultation_date, extracted_fields, summary }) {
    if (USE_MOCK) {
      const saved = {
        document_id,
        patient_id,
        consultation_date,
        extracted_fields,
        summary,
        verification_status: "verified",
      };
      mockTimeline = [saved, ...mockTimeline];
      return saved;
    }
    return request("/records/confirm", {
      method: "POST",
      body: JSON.stringify({ document_id, patient_id, consultation_date, extracted_fields, summary }),
    });
  },

  async getPatientTimeline(patient_id) {
    if (USE_MOCK) {
      return [...mockTimeline].sort((a, b) =>
        (b.consultation_date || "").localeCompare(a.consultation_date || "")
      );
    }
    return request(`/patients/${patient_id}/timeline`);
  },

  // --- Access Control ---
  async grantAccess(patient_id, doctor_id) {
    if (USE_MOCK) {
      if (!mockAccess.includes(doctor_id)) mockAccess.push(doctor_id);
      return { status: "granted", doctor_id };
    }
    return request("/access/grant", {
      method: "POST",
      body: JSON.stringify({ patient_id, doctor_id }),
    });
  },

  async revokeAccess(patient_id, doctor_id) {
    if (USE_MOCK) {
      mockAccess = mockAccess.filter((id) => id !== doctor_id);
      return { status: "revoked", doctor_id };
    }
    return request("/access/revoke", {
      method: "POST",
      body: JSON.stringify({ patient_id, doctor_id }),
    });
  },

  async getAuthorizedDoctors(patient_id) {
    if (USE_MOCK) return mockDoctors.filter((d) => mockAccess.includes(d.id));
    return request(`/patients/${patient_id}/access`);
  },

  async getAuthorizedPatients(doctor_id) {
    if (USE_MOCK) {
      if (!mockAccess.includes(doctor_id)) return [];
      return [{ id: "PAT-1001", name: "Ravi Kumar", age: 42, gender: "Male" }];
    }
    return request(`/doctors/${doctor_id}/patients`);
  },

  // --- Doctor AI Assistant ---
  async askDoctorAI({ doctor_id, patient_id, question }) {
    if (USE_MOCK) {
      if (!mockAccess.includes(doctor_id)) {
        throw new Error("403 Forbidden: Access revoked by patient.");
      }
      await new Promise((r) => setTimeout(r, 500));
      return {
        answer:
          "MOCK RESPONSE (not live Hindsight): Ravi Kumar was prescribed Metformin 500mg twice daily on 2025-11-12. Lab report on 2026-01-05 shows HbA1c at 6.4% and fasting glucose at 118 mg/dL.",
        sources: mockTimeline.map((r) => ({
          document_id: r.document_id,
          date: r.consultation_date,
          record_type: r.record_type,
        })),
        memory_used: false, // Honest flag: false in mock mode
      };
    }
    return request("/doctor/ask", {
      method: "POST",
      body: JSON.stringify({ doctor_id, patient_id, question }),
    });
  },

  // --- Senior Doctor Opinions ---
  async requestOpinion({ patient_id, requesting_doctor_id, senior_doctor_id, question, context_snapshot }) {
    if (USE_MOCK) {
      const op = {
        id: `op-${Date.now()}`,
        patient_id,
        requesting_doctor_id,
        senior_doctor_id,
        question,
        context_snapshot,
        status: "pending",
        response_note: null,
        created_at: new Date().toISOString().slice(0, 10),
      };
      mockOpinions = [op, ...mockOpinions];
      return op;
    }
    return request("/opinions/request", {
      method: "POST",
      body: JSON.stringify({ patient_id, requesting_doctor_id, senior_doctor_id, question, context_snapshot }),
    });
  },

  async respondOpinion(opinion_id, { senior_doctor_id, response_note }) {
    if (USE_MOCK) {
      mockOpinions = mockOpinions.map((o) =>
        o.id === opinion_id ? { ...o, status: "answered", response_note } : o
      );
      return mockOpinions.find((o) => o.id === opinion_id);
    }
    return request(`/opinions/${opinion_id}/respond`, {
      method: "POST",
      body: JSON.stringify({ senior_doctor_id, response_note }),
    });
  },

  async getPatientOpinions(patient_id) {
    if (USE_MOCK) return mockOpinions.filter((o) => o.patient_id === patient_id);
    return request(`/patients/${patient_id}/opinions`);
  },
};