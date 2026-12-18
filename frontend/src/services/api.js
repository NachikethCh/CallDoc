const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    let message = `HTTP ${res.status} (${res.statusText})`;
    if (errBody?.detail) {
      message = Array.isArray(errBody.detail)
        ? errBody.detail.map((d) => `${d.loc?.join(".")}: ${d.msg}`).join(" | ")
        : errBody.detail;
    }
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  return res.json();
}

export const api = {
  isMockMode: USE_MOCK,
  baseUrl: BASE_URL,

  // --- Auth & Profiles (auth.py) ---
  async register({ full_name, name, email, role, specialization, age_or_dob }) {
    const data = await request("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        full_name: full_name || name,
        email,
        role,
        ...(specialization ? { specialization } : {}),
        ...(age_or_dob ? { age_or_dob } : {}),
      }),
    });
    return data.profile;
  },

  async login({ email, role }) {
    const data = await request("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, ...(role ? { role } : {}) }),
    });
    return data.profile;
  },

  async getDoctors() {
    const data = await request("/doctors");
    return (data.doctors || []).map((d) => ({
      ...d,
      name: d.full_name,
      specialty: d.specialization || "General",
    }));
  },

  // --- Unified Records Pipeline (records.py) ---
  async extractRecord({ file, raw_text, record_type, doctor_id, patient_id, uploaded_by }) {
    const formData = new FormData();
    formData.append("patient_id", patient_id);
    formData.append("uploaded_by", uploaded_by || patient_id);
    formData.append("record_type", record_type);
    if (file) formData.append("file", file);
    if (raw_text) formData.append("raw_text", raw_text);
    if (doctor_id && doctor_id.trim()) formData.append("doctor_id", doctor_id.trim());
    return request("/records/extract", { method: "POST", body: formData });
  },

  async extractConsultationPreview({
    labFiles = [],
    prescriptionFiles = [],
    patient_reported_notes = "",
    patient_id,
    uploaded_by,
  }) {
    const formData = new FormData();

    formData.append("patient_id", patient_id);
    formData.append("uploaded_by", uploaded_by || patient_id);

    labFiles.forEach((file) => {
      formData.append("lab_files", file);
    });

    prescriptionFiles.forEach((file) => {
      formData.append("prescription_files", file);
    });

    if (patient_reported_notes.trim()) {
      formData.append("patient_reported_notes", patient_reported_notes.trim());
    }

    return request("/consultations/extract-preview", {
      method: "POST",
      body: formData,
    });
  },

  async confirmConsultation({
    consultation_id,
    patient_id,
    consultation_date,
    labFiles = [],
    prescriptionFiles = [],
    attachments = [],
    extracted_fields,
    summary,
  }) {
    const formData = new FormData();

    formData.append("consultation_id", consultation_id);
    formData.append("patient_id", patient_id);
    formData.append("attachments", JSON.stringify(attachments));

    if (consultation_date) {
      formData.append("consultation_date", consultation_date);
    }

    formData.append("extracted_fields", JSON.stringify(extracted_fields));
    formData.append("summary", summary || "");

    labFiles.forEach((file) => {
      formData.append("lab_files", file);
    });

    prescriptionFiles.forEach((file) => {
      formData.append("prescription_files", file);
    });

    return request("/consultations/confirm", {
      method: "POST",
      body: formData,
    });
  },
  async confirmRecord({ document_id, patient_id, consultation_date, extracted_json, summary }) {
    const data = await request("/records/confirm", {
      method: "POST",
      body: JSON.stringify({
        document_id,
        patient_id,
        ...(consultation_date ? { consultation_date } : {}),
        extracted_json,
        summary,
      }),
    });
    return data.record;
  },

  async getPatientTimeline(patient_id, doctor_id = null) {
    const qs = doctor_id ? `?doctor_id=${encodeURIComponent(doctor_id)}` : "";
    const data = await request(`/patients/${patient_id}/timeline${qs}`);
    return (data.timeline || []).map((item) => ({
      ...item,
      extracted_fields: item.extracted_json || item.extracted_fields || {},
      storage_url: item.document?.storage_url || item.storage_url || null,
    }));
  },

  // --- Access Control (access.py) ---
  async grantAccess(patient_id, doctor_id) {
    const data = await request("/access/grant", {
      method: "POST",
      body: JSON.stringify({ patient_id, doctor_id }),
    });
    return data.access;
  },

  async revokeAccess(patient_id, doctor_id) {
    const data = await request("/access/revoke", {
      method: "POST",
      body: JSON.stringify({ patient_id, doctor_id }),
    });
    return data.access;
  },

  async getAuthorizedDoctors(patient_id) {
    const data = await request(`/patients/${patient_id}/access`);
    return (data.authorized_doctors || []).map((row) => ({
      id: row.doctor_id,
      name: row.doctor?.full_name || row.doctor_id,
      email: row.doctor?.email || "",
      specialty: row.doctor?.specialization || "General",
      status: row.status,
    }));
  },

  async getAuthorizedPatients(doctor_id) {
    const data = await request(`/doctors/${doctor_id}/patients`);
    return (data.patients || []).map((p) => ({
      ...p,
      name: p.full_name,
    }));
  },

  // --- Doctor AI Assistant (doctor_ai.py) ---
  async askDoctorAI({ doctor_id, patient_id, question }) {
    return request("/doctor/ask", {
      method: "POST",
      body: JSON.stringify({ doctor_id, patient_id, question }),
    });
  },

  // --- Senior Doctor Opinions (opinions.py) ---
  async requestOpinion({ patient_id, requesting_doctor_id, senior_doctor_id, question, context_snapshot }) {
    const data = await request("/opinions/request", {
      method: "POST",
      body: JSON.stringify({
        patient_id,
        requesting_doctor_id,
        senior_doctor_id,
        question,
        // Backend expects dict | None
        context_snapshot:
          context_snapshot && typeof context_snapshot === "object" ? context_snapshot : null,
      }),
    });
    return data.opinion;
  },

  async respondOpinion(opinion_id, { senior_doctor_id, response_note }) {
    const data = await request(`/opinions/${opinion_id}/respond`, {
      method: "POST",
      body: JSON.stringify({ senior_doctor_id, response_note }),
    });
    return data.opinion;
  },

  async getPatientOpinions(patient_id) {
    const data = await request(`/patients/${patient_id}/opinions`);
    return data.opinions || [];
  },
};