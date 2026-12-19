from fastapi import APIRouter
from pydantic import BaseModel
from db import get_supabase
from permissions import require_active_doctor_access, write_audit_log

router = APIRouter()

ALLOWED_RECORD_STATUSES = ("clinician_verified", "verified", "patient_confirmed")


class DoctorAskRequest(BaseModel):
    doctor_id: str
    patient_id: str
    question: str


@router.post("/doctor/ask")
def ask_doctor_ai(payload: DoctorAskRequest):
    require_active_doctor_access(doctor_id=payload.doctor_id, patient_id=payload.patient_id)

    supabase = get_supabase()
    recs_res = (
        supabase.table("medical_records")
        .select(
            "id, patient_id, consultation_id, consultation_date, record_type, "
            "extracted_json, summary, verification_status, verified_at"
        )
        .eq("patient_id", payload.patient_id)
        .in_("verification_status", list(ALLOWED_RECORD_STATUSES))
        .order("consultation_date", desc=False)
        .execute()
    )
    records = recs_res.data or []

    answer = ""
    sources: list[str] = []
    memory_used: list[str] = []

    try:
        from ai_agent.agent import answer_doctor_question  # type: ignore

        agent_out = answer_doctor_question(
            patient_id=payload.patient_id,
            question=payload.question,
            verified_postgres_records=records,
        )
        answer = agent_out.get("answer", "")
        sources = agent_out.get("sources", [])
        memory_used = agent_out.get("memory_used", [])
    except ImportError:
        sources = [
            (
                f"{r.get('record_type')} ({r.get('consultation_date') or 'undated'}) "
                f"[status={r.get('verification_status') or 'unknown'}, id={r.get('id')}]"
            )
            for r in records
        ]
        answer = (
            f"Found {len(records)} record(s) in PostgreSQL for this patient across "
            "clinician-verified, legacy verified, and patient-confirmed statuses. "
            "Teammate 3's ai_agent.agent.answer_doctor_question module is not merged yet, "
            "so Hindsight recall/reflection has not run on this query. "
            "Disclaimer: CareRecall supports record retrieval and memory synthesis only; it does not diagnose or prescribe."
        )

    write_audit_log(
        actor_id=payload.doctor_id,
        action="doctor_ai_query",
        patient_id=payload.patient_id,
        target_id=payload.patient_id,
        details={
            "question": payload.question,
            "record_count": len(records),
            "memory_count": len(memory_used),
        },
    )

    return {
        "answer": answer,
        "sources": sources,
        "memory_used": memory_used,
    }