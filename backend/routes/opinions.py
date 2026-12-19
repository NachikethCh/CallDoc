from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from db import get_supabase
from permissions import require_active_doctor_access, require_role, write_audit_log

router = APIRouter()

ALLOWED_RECORD_STATUSES = ("clinician_verified", "verified", "patient_confirmed")


class OpinionRequest(BaseModel):
    patient_id: str
    requesting_doctor_id: str
    senior_doctor_id: str
    question: str
    context_snapshot: dict | None = None


class OpinionResponsePayload(BaseModel):
    senior_doctor_id: str
    response_note: str


@router.post("/opinions/request")
def request_senior_opinion(payload: OpinionRequest):
    require_active_doctor_access(
        doctor_id=payload.requesting_doctor_id,
        patient_id=payload.patient_id,
    )
    require_role(payload.senior_doctor_id, "doctor")

    supabase = get_supabase()
    snapshot = payload.context_snapshot
    if snapshot is None:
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
        try:
            from ai_agent.agent import build_senior_opinion_context  # type: ignore

            snapshot = build_senior_opinion_context(
                patient_id=payload.patient_id,
                verified_postgres_records=records,
                question=payload.question,
            )
        except ImportError:
            snapshot = {"records": records}

    ins_res = (
        supabase.table("senior_opinions")
        .insert(
            {
                "patient_id": payload.patient_id,
                "requesting_doctor_id": payload.requesting_doctor_id,
                "senior_doctor_id": payload.senior_doctor_id,
                "question": payload.question,
                "context_snapshot": snapshot,
                "status": "open",
            }
        )
        .execute()
    )
    opinion = ins_res.data[0]
    write_audit_log(
        actor_id=payload.requesting_doctor_id,
        action="senior_opinion_requested",
        patient_id=payload.patient_id,
        target_id=opinion["id"],
        details={"senior_doctor_id": payload.senior_doctor_id},
    )
    return {"opinion": opinion}


@router.post("/opinions/{opinion_id}/respond")
def respond_senior_opinion(opinion_id: str, payload: OpinionResponsePayload):
    require_role(payload.senior_doctor_id, "doctor")
    supabase = get_supabase()

    existing = (
        supabase.table("senior_opinions")
        .select("*")
        .eq("id", opinion_id)
        .limit(1)
        .execute()
    )
    if not existing.data:
        raise HTTPException(status_code=404, detail="Senior opinion request not found")

    opinion_row = existing.data[0]
    now_iso = datetime.now(timezone.utc).isoformat()
    upd_res = (
        supabase.table("senior_opinions")
        .update(
            {
                "response_note": payload.response_note,
                "status": "answered",
                "responded_at": now_iso,
            }
        )
        .eq("id", opinion_id)
        .execute()
    )
    updated = upd_res.data[0]
    write_audit_log(
        actor_id=payload.senior_doctor_id,
        action="senior_opinion_responded",
        patient_id=opinion_row["patient_id"],
        target_id=opinion_id,
    )
    return {"opinion": updated}


@router.get("/patients/{patient_id}/opinions")
def list_patient_opinions(patient_id: str):
    supabase = get_supabase()
    res = (
        supabase.table("senior_opinions")
        .select("*")
        .eq("patient_id", patient_id)
        .order("created_at", desc=True)
        .execute()
    )
    return {"opinions": res.data}