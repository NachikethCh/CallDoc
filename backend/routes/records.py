from datetime import date, datetime, timezone
from typing import Any, Literal
from uuid import uuid4
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from db import get_supabase, upload_medical_file
from permissions import get_profile, require_active_doctor_access, write_audit_log

router = APIRouter()

RecordType = Literal["prescription", "lab_report", "visit_report", "text_note"]


class ConfirmRecordRequest(BaseModel):
    document_id: str
    patient_id: str
    consultation_date: date | None = None
    extracted_json: dict[str, Any] = {}
    summary: str | None = None


def _call_extractor(raw_text: str | None, pdf_bytes: bytes | None, record_type: str) -> dict[str, Any]:
    try:
        from ai_agent.extraction import extract_medical_document  # type: ignore

        result = extract_medical_document(raw_text=raw_text, pdf_bytes=pdf_bytes, record_type=record_type)
        if isinstance(result, dict):
            return result
    except ImportError:
        pass

    return {
        "consultation_date": None,
        "doctor_or_hospital": None,
        "medicines": [],
        "observations": [raw_text] if raw_text else [],
        "lab_results": [],
        "summary": (raw_text[:240] + "...") if raw_text and len(raw_text) > 240 else (raw_text or "Pending AI extraction"),
        "extraction_status": "fallback_draft_pending_ai_agent",
    }


def _call_hindsight_retain(
    patient_id: str,
    consultation_date: str | None,
    record_type: str,
    structured_record: dict[str, Any],
    summary: str | None,
) -> bool:
    try:
        from ai_agent.hindsight_memory import retain_patient_memory  # type: ignore

        res = retain_patient_memory(
            patient_id=patient_id,
            consultation_date=consultation_date,
            record_type=record_type,
            structured_record=structured_record,
            summary=summary,
        )
        if isinstance(res, dict):
            return bool(res.get("retained", True))
        return bool(res)
    except ImportError:
        return False


@router.post("/records/extract")
async def extract_record(
    patient_id: str = Form(...),
    uploaded_by: str = Form(...),
    record_type: RecordType = Form(...),
    doctor_id: str | None = Form(default=None),
    raw_text: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
):
    get_profile(patient_id)
    get_profile(uploaded_by)
    if doctor_id:
        get_profile(doctor_id)

    if not raw_text and not file:
        raise HTTPException(status_code=400, detail="Provide either a file or raw_text")

    supabase = get_supabase()
    storage_path: str | None = None
    storage_url: str | None = None
    pdf_bytes: bytes | None = None

    if file is not None:
        file_bytes = await file.read()
        safe_name = f"{patient_id}/{uuid4()}_{file.filename or 'upload.bin'}"
        storage_path, storage_url = upload_medical_file(
            file_bytes=file_bytes,
            file_name=safe_name,
            content_type=file.content_type,
        )
        if (file.content_type == "application/pdf") or ((file.filename or "").lower().endswith(".pdf")):
            pdf_bytes = file_bytes

    doc_res = (
        supabase.table("medical_documents")
        .insert(
            {
                "patient_id": patient_id,
                "uploaded_by": uploaded_by,
                "doctor_id": doctor_id,
                "record_type": record_type,
                "storage_path": storage_path,
                "storage_url": storage_url,
                "raw_text": raw_text,
            }
        )
        .execute()
    )
    document = doc_res.data[0]

    extracted = _call_extractor(raw_text=raw_text, pdf_bytes=pdf_bytes, record_type=record_type)
    summary = extracted.get("summary")

    rec_res = (
        supabase.table("medical_records")
        .insert(
            {
                "patient_id": patient_id,
                "document_id": document["id"],
                "consultation_date": extracted.get("consultation_date"),
                "record_type": record_type,
                "extracted_json": extracted,
                "summary": summary,
                "verification_status": "pending",
                "hindsight_retained": False,
            }
        )
        .execute()
    )
    record = rec_res.data[0]

    write_audit_log(
        actor_id=uploaded_by,
        action="medical_record_extracted",
        patient_id=patient_id,
        target_id=record["id"],
        details={"record_type": record_type, "document_id": document["id"]},
    )

    return {
        "document_id": document["id"],
        "record_id": record["id"],
        "storage_url": storage_url,
        "record_type": record_type,
        "extracted_fields": extracted,
        "summary": summary,
        "verification_status": "pending",
    }


@router.post("/records/confirm")
def confirm_record(payload: ConfirmRecordRequest):
    get_profile(payload.patient_id)
    supabase = get_supabase()

    existing_res = (
        supabase.table("medical_records")
        .select("*")
        .eq("document_id", payload.document_id)
        .eq("patient_id", payload.patient_id)
        .limit(1)
        .execute()
    )
    if not existing_res.data:
        raise HTTPException(status_code=404, detail="Draft medical record not found for confirmation")

    rec_row = existing_res.data[0]
    now_iso = datetime.now(timezone.utc).isoformat()
    date_str = payload.consultation_date.isoformat() if payload.consultation_date else rec_row.get("consultation_date")
    final_summary = payload.summary if payload.summary is not None else rec_row.get("summary")

    retained = _call_hindsight_retain(
        patient_id=payload.patient_id,
        consultation_date=date_str,
        record_type=rec_row["record_type"],
        structured_record=payload.extracted_json,
        summary=final_summary,
    )

    updated_res = (
        supabase.table("medical_records")
        .update(
            {
                "consultation_date": date_str,
                "extracted_json": payload.extracted_json,
                "summary": final_summary,
                "verification_status": "verified",
                "verified_at": now_iso,
                "hindsight_retained": retained,
            }
        )
        .eq("id", rec_row["id"])
        .execute()
    )
    verified_record = updated_res.data[0]

    write_audit_log(
        actor_id=payload.patient_id,
        action="medical_record_verified",
        patient_id=payload.patient_id,
        target_id=verified_record["id"],
        details={"hindsight_retained": retained},
    )

    return {"record": verified_record}


@router.get("/patients/{patient_id}/timeline")
def get_patient_timeline(patient_id: str, doctor_id: str | None = None):
    get_profile(patient_id)
    if doctor_id:
        require_active_doctor_access(doctor_id=doctor_id, patient_id=patient_id)

    supabase = get_supabase()
    records_res = (
        supabase.table("medical_records")
        .select("*")
        .eq("patient_id", patient_id)
        .eq("verification_status", "verified")
        .order("consultation_date", desc=True)
        .order("created_at", desc=True)
        .execute()
    )
    docs_res = (
        supabase.table("medical_documents")
        .select("id, record_type, storage_url, storage_path, doctor_id, created_at")
        .eq("patient_id", patient_id)
        .execute()
    )
    docs_by_id = {d["id"]: d for d in docs_res.data}

    timeline = []
    for rec in records_res.data:
        doc = docs_by_id.get(rec.get("document_id") or "")
        if doctor_id and rec.get("record_type") == "visit_report" and doc:
            doc_doctor = doc.get("doctor_id")
            if doc_doctor and doc_doctor != doctor_id:
                continue

        timeline.append(
            {
                **rec,
                "document": doc,
            }
        )

    return {"patient_id": patient_id, "timeline": timeline}
