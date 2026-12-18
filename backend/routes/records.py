from datetime import date, datetime, timezone
from typing import Any, Literal
from uuid import uuid4
import json
import os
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
def _parse_consultation_attachments(raw_attachments: str) -> list[dict[str, Any]]:
    try:
        attachments = json.loads(raw_attachments)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=400,
            detail="Invalid consultation attachment metadata.",
        ) from exc

    if not isinstance(attachments, list):
        raise HTTPException(
            status_code=400,
            detail="Attachment metadata must be a list.",
        )

    if len(attachments) > 10:
        raise HTTPException(
            status_code=400,
            detail="A consultation can contain at most 10 attachments.",
        )

    seen_ids = set()

    for item in attachments:
        if not isinstance(item, dict):
            raise HTTPException(status_code=400, detail="Invalid attachment entry.")

        document_id = item.get("document_id")
        filename = item.get("filename")
        record_type = item.get("record_type")

        if not all(isinstance(value, str) and value.strip() for value in (
            document_id, filename, record_type
        )):
            raise HTTPException(
                status_code=400,
                detail="Each attachment needs a document ID, filename and record type.",
            )

        if document_id in seen_ids:
            raise HTTPException(
                status_code=400,
                detail="Duplicate attachment IDs are not allowed.",
            )

        if record_type not in ("lab_report", "prescription"):
            raise HTTPException(
                status_code=400,
                detail="Unsupported consultation attachment type.",
            )

        seen_ids.add(document_id)

    return attachments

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

def _call_attachment_extractor(
    file_bytes: bytes,
    filename: str,
    content_type: str | None,
    record_type: str,
) -> dict[str, Any]:
    """
    Extract structured medical information from one PDF or image.
    """

    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    filename_lower = (filename or "").lower()

    is_pdf = filename_lower.endswith(".pdf")
    is_jpeg = filename_lower.endswith((".jpg", ".jpeg"))
    is_png = filename_lower.endswith(".png")

    if not (is_pdf or is_jpeg or is_png):
        raise HTTPException(
            status_code=400,
            detail="Only PDF, JPG, JPEG and PNG files are supported.",
        )

    allowed_types = {
        ".pdf": ["application/pdf", "application/x-pdf"],
        ".jpg": ["image/jpeg"],
        ".jpeg": ["image/jpeg"],
        ".png": ["image/png"],
    }

    extension = (
        ".jpeg" if filename_lower.endswith(".jpeg")
        else ".jpg" if filename_lower.endswith(".jpg")
        else ".png" if filename_lower.endswith(".png")
        else ".pdf"
    )

    actual_content_type = (content_type or "").lower()

    if (
        actual_content_type
        and actual_content_type != "application/octet-stream"
        and actual_content_type not in allowed_types[extension]
    ):
        raise HTTPException(
            status_code=400,
            detail="File extension and content type do not match.",
        )

    try:
        from ai_agent.extraction import (
            extract_medical_document,
            extract_medical_image,
        )

        if is_pdf:
            return extract_medical_document(
                pdf_bytes=file_bytes,
                record_type=record_type,
            )

        return extract_medical_image(
            image_bytes=file_bytes,
            record_type=record_type,
        )

    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    except ImportError as exc:
        raise HTTPException(
            status_code=500,
            detail="Medical extraction module is unavailable.",
        ) from exc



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


@router.post("/consultations/extract-preview")
async def extract_consultation_preview(
    patient_id: str = Form(...),
    uploaded_by: str = Form(...),
    lab_files: list[UploadFile] | None = File(default=None),
    prescription_files: list[UploadFile] | None = File(default=None),
    patient_reported_notes: str = Form(default=""),
):
    """
    Preview one consultation containing multiple lab reports,
    prescriptions and patient-reported notes.

    This endpoint does not upload files or save database records.
    """

    get_profile(patient_id)
    get_profile(uploaded_by)

    lab_files = lab_files or []
    prescription_files = prescription_files or []

    if not lab_files and not prescription_files and not patient_reported_notes.strip():
        raise HTTPException(
            status_code=400,
            detail="Provide at least one attachment or consultation note.",
        )

    extracted_documents = []
    attachment_results = []

    attachments = (
        [(file, "lab_report") for file in lab_files]
        + [(file, "prescription") for file in prescription_files]
    )

    if len(attachments) > 10:
        raise HTTPException(
            status_code=400,
            detail="A consultation can contain at most 10 attachments.",
        )

    for uploaded_file, record_type in attachments:
        file_bytes = await uploaded_file.read()

        if len(file_bytes) > 10 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail=f"{uploaded_file.filename} exceeds the 10 MB limit.",
            )

        document_id = str(uuid4())

        extracted_fields = _call_attachment_extractor(
            file_bytes=file_bytes,
            filename=uploaded_file.filename or "",
            content_type=uploaded_file.content_type,
            record_type=record_type,
        )

        extracted_document = {
            "document_id": document_id,
            "record_type": record_type,
            "extracted_fields": extracted_fields,
        }

        extracted_documents.append(extracted_document)

        attachment_results.append({
            "document_id": document_id,
            "filename": uploaded_file.filename,
            "record_type": record_type,
            "extracted_fields": extracted_fields,
        })

    try:
        from ai_agent.extraction import combine_consultation_extractions

        combined = combine_consultation_extractions(
            extracted_documents=extracted_documents,
            patient_reported_notes=patient_reported_notes,
        )

    except ImportError as exc:
        raise HTTPException(
            status_code=500,
            detail="Consultation aggregation module is unavailable.",
        ) from exc

    return {
        "consultation_id": str(uuid4()),
        "patient_id": patient_id,
        "attachments": attachment_results,
        "extracted_fields": combined,
        "verification_status": "pending_review",
        "persistence_status": "preview_only",
    }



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
