from datetime import date, datetime, timezone
import inspect
import json
import os
from typing import Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from db import get_supabase, upload_medical_file
from permissions import get_profile, require_active_doctor_access, write_audit_log

router = APIRouter()

RecordType = Literal["prescription", "lab_report", "visit_report", "text_note"]
MAX_ATTACHMENTS = 10
MAX_FILE_BYTES = 10 * 1024 * 1024
ALLOWED_MIME_TYPES = {
    ".pdf": {"application/pdf", "application/x-pdf"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".png": {"image/png"},
}


class ConfirmRecordRequest(BaseModel):
    document_id: str
    patient_id: str
    consultation_date: date | None = None
    extracted_json: dict[str, Any] = {}
    summary: str | None = None


def _detect_extension(filename: str) -> str | None:
    lower = (filename or "").lower()
    if lower.endswith(".pdf"):
        return ".pdf"
    if lower.endswith(".jpeg"):
        return ".jpeg"
    if lower.endswith(".jpg"):
        return ".jpg"
    if lower.endswith(".png"):
        return ".png"
    return None


def _validate_upload_metadata(filename: str | None, content_type: str | None) -> str:
    ext = _detect_extension(filename or "")
    if not ext:
        raise HTTPException(
            status_code=400,
            detail="Only PDF, JPG, JPEG and PNG files are supported.",
        )
    actual_ct = (content_type or "").lower()
    if actual_ct and actual_ct != "application/octet-stream" and actual_ct not in ALLOWED_MIME_TYPES[ext]:
        raise HTTPException(
            status_code=400,
            detail="File extension and content type do not match.",
        )
    return ext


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

    if len(attachments) > MAX_ATTACHMENTS:
        raise HTTPException(
            status_code=400,
            detail=f"A consultation can contain at most {MAX_ATTACHMENTS} attachments.",
        )

    seen_ids: set[str] = set()
    for item in attachments:
        if not isinstance(item, dict):
            raise HTTPException(status_code=400, detail="Invalid attachment entry.")

        document_id = item.get("document_id")
        filename = item.get("filename")
        record_type = item.get("record_type")

        if not all(
            isinstance(value, str) and value.strip()
            for value in (document_id, filename, record_type)
        ):
            raise HTTPException(
                status_code=400,
                detail="Each attachment needs a document ID, filename and record type.",
            )

        try:
            UUID(document_id)
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid attachment document_id UUID: {document_id}",
            ) from exc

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
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    ext = _validate_upload_metadata(filename, content_type)

    try:
        from ai_agent.extraction import extract_medical_document, extract_medical_image  # type: ignore

        if ext == ".pdf":
            return extract_medical_document(pdf_bytes=file_bytes, record_type=record_type)
        return extract_medical_image(image_bytes=file_bytes, record_type=record_type)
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
    consultation_id: str | None = None,
    record_id: str | None = None,
    document_ids: list[str] | None = None,
    provenance: list[dict[str, Any]] | None = None,
) -> bool:
    try:
        from ai_agent.hindsight_memory import retain_patient_memory  # type: ignore

        enriched_record = dict(structured_record or {})
        if consultation_id is not None:
            enriched_record.setdefault("source_consultation_id", consultation_id)
        if record_id is not None:
            enriched_record.setdefault("source_record_id", record_id)
        if document_ids is not None:
            enriched_record.setdefault("source_document_ids", document_ids)
        if provenance is not None:
            enriched_record.setdefault("provenance", provenance)

        sig = inspect.signature(retain_patient_memory)
        kwargs: dict[str, Any] = {}
        if "consultation_id" in sig.parameters:
            kwargs["consultation_id"] = consultation_id
        if "record_id" in sig.parameters:
            kwargs["record_id"] = record_id
        if "document_ids" in sig.parameters:
            kwargs["document_ids"] = document_ids
        if "provenance" in sig.parameters:
            kwargs["provenance"] = provenance

        res = retain_patient_memory(
            patient_id=patient_id,
            consultation_date=consultation_date,
            record_type=record_type,
            structured_record=enriched_record,
            summary=summary,
            **kwargs,
        )
        if isinstance(res, dict):
            return bool(res.get("retained", res.get("success", True)))
        return bool(res)
    except ImportError:
        return False


def _extract_rpc_payload(rpc_data: Any) -> dict[str, Any]:
    if isinstance(rpc_data, list) and rpc_data:
        first = rpc_data[0]
        if isinstance(first, dict):
            # Handle either direct dict or single-column jsonb wrapper
            if "record_id" in first or "consultation_id" in first:
                return first
            if len(first) == 1:
                only_val = next(iter(first.values()))
                if isinstance(only_val, dict):
                    return only_val
    if isinstance(rpc_data, dict):
        return rpc_data
    return {}


@router.post("/consultations/extract-preview")
async def extract_consultation_preview(
    patient_id: str = Form(...),
    uploaded_by: str = Form(...),
    lab_files: list[UploadFile] | None = File(default=None),
    prescription_files: list[UploadFile] | None = File(default=None),
    patient_reported_notes: str = Form(default=""),
):
    get_profile(patient_id)
    get_profile(uploaded_by)

    lab_files = [f for f in (lab_files or []) if f and f.filename]
    prescription_files = [f for f in (prescription_files or []) if f and f.filename]

    if not lab_files and not prescription_files and not patient_reported_notes.strip():
        raise HTTPException(
            status_code=400,
            detail="Provide at least one attachment or consultation note.",
        )

    attachments = [(file, "lab_report") for file in lab_files] + [
        (file, "prescription") for file in prescription_files
    ]
    if len(attachments) > MAX_ATTACHMENTS:
        raise HTTPException(
            status_code=400,
            detail=f"A consultation can contain at most {MAX_ATTACHMENTS} attachments.",
        )

    extracted_documents = []
    attachment_results = []

    for uploaded_file, record_type in attachments:
        file_bytes = await uploaded_file.read()
        if len(file_bytes) > MAX_FILE_BYTES:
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

        extracted_documents.append({
            "document_id": document_id,
            "record_type": record_type,
            "extracted_fields": extracted_fields,
        })
        attachment_results.append({
            "document_id": document_id,
            "filename": uploaded_file.filename,
            "record_type": record_type,
            "extracted_fields": extracted_fields,
        })

    try:
        from ai_agent.extraction import combine_consultation_extractions  # type: ignore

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


@router.post("/consultations/confirm")
async def confirm_consultation_endpoint(
    consultation_id: str = Form(...),
    patient_id: str = Form(...),
    uploaded_by: str | None = Form(default=None),
    doctor_id: str | None = Form(default=None),
    consultation_date: str | None = Form(default=None),
    attachments: str = Form(default="[]"),
    extracted_fields: str = Form(default="{}"),
    summary: str = Form(default=""),
    lab_files: list[UploadFile] | None = File(default=None),
    prescription_files: list[UploadFile] | None = File(default=None),
):
    # 1. Validate UUIDs & profiles
    actor_id = uploaded_by or patient_id
    try:
        UUID(consultation_id)
        UUID(patient_id)
        UUID(actor_id)
        if doctor_id:
            UUID(doctor_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid UUID in request.") from exc

    get_profile(patient_id)
    get_profile(actor_id)
    if doctor_id:
        get_profile(doctor_id)

    supabase = get_supabase()

    # Reject replay BEFORE uploading any objects to Storage
    existing = (
        supabase.table("consultations")
        .select("id")
        .eq("id", consultation_id)
        .limit(1)
        .execute()
    )
    if existing.data:
        raise HTTPException(status_code=409, detail="Consultation already confirmed.")

    # 2. Validate metadata, files, and extracted JSON
    parsed_attachments = _parse_consultation_attachments(attachments or "[]")
    meta_by_id = {item["document_id"]: item for item in parsed_attachments}
    meta_by_name = {
        os.path.basename(item["filename"]).lower(): item for item in parsed_attachments
    }

    all_files = [("lab_report", f) for f in (lab_files or []) if f and f.filename] + [
        ("prescription", f) for f in (prescription_files or []) if f and f.filename
    ]
    if len(all_files) > MAX_ATTACHMENTS:
        raise HTTPException(
            status_code=400,
            detail=f"A consultation can contain at most {MAX_ATTACHMENTS} attachments.",
        )

    try:
        fields_obj = json.loads(extracted_fields) if extracted_fields else {}
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid extracted_fields JSON.") from exc
    if not isinstance(fields_obj, dict):
        raise HTTPException(status_code=400, detail="extracted_fields must be a JSON object.")

    patient_notes = (
        fields_obj.get("patient_reported_notes")
        or fields_obj.get("patient_notes")
        or ""
    )
    provenance = fields_obj.get("provenance") if isinstance(fields_obj.get("provenance"), list) else []

    if not all_files and not str(patient_notes).strip() and not (summary or "").strip():
        raise HTTPException(
            status_code=400,
            detail="Provide at least one attachment, patient notes, or summary.",
        )

    # Read & validate all files before uploading any object
    prepared_uploads: list[tuple[str, str, str, bytes, str | None]] = []
    used_meta_ids: set[str] = set()
    for idx, (rec_type, upload) in enumerate(all_files):
        raw_bytes = await upload.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail=f"{upload.filename} is empty.")
        if len(raw_bytes) > MAX_FILE_BYTES:
            raise HTTPException(status_code=413, detail=f"{upload.filename} exceeds the 10 MB limit.")
        _validate_upload_metadata(upload.filename, upload.content_type)

        safe_name = os.path.basename(upload.filename or f"doc_{idx}")
        matched_meta = meta_by_name.get(safe_name.lower())
        if matched_meta and matched_meta["document_id"] not in used_meta_ids:
            doc_id = matched_meta["document_id"]
            final_type = matched_meta["record_type"]
        else:
            fallback = next(
                (m for m in parsed_attachments if m["document_id"] not in used_meta_ids),
                None,
            )
            doc_id = fallback["document_id"] if fallback else str(uuid4())
            final_type = fallback["record_type"] if fallback else rec_type

        used_meta_ids.add(doc_id)
        prepared_uploads.append((doc_id, final_type, safe_name, raw_bytes, upload.content_type))

    # 3. Upload files with rollback cleanup on failure, then commit atomically via RPC
    uploaded_objects: list[tuple[str, str]] = []
    doc_payload: list[dict[str, Any]] = []
    bucket_name = os.getenv("SUPABASE_STORAGE_BUCKET", "medical-docs")

    try:
        for doc_id, final_type, safe_name, raw_bytes, content_type in prepared_uploads:
            object_key = f"{patient_id}/{consultation_id}/{doc_id}_{safe_name}"
            storage_path, storage_url = upload_medical_file(
                file_bytes=raw_bytes,
                file_name=object_key,
                content_type=content_type,
            )
            uploaded_objects.append((bucket_name, storage_path))
            doc_payload.append({
                "document_id": doc_id,
                "record_type": final_type,
                "storage_bucket": bucket_name,
                "storage_path": storage_path,
                "storage_url": storage_url,
                "raw_text": None,
            })

        rpc_res = supabase.rpc(
            "confirm_consultation",
            {
                "p_consultation_id": consultation_id,
                "p_patient_id": patient_id,
                "p_uploaded_by": actor_id,
                "p_doctor_id": doctor_id,
                "p_consultation_date": consultation_date or None,
                "p_doctor_or_hospital": fields_obj.get("doctor_or_hospital"),
                "p_patient_notes": patient_notes or None,
                "p_combined_extracted_json": fields_obj,
                "p_provenance": provenance,
                "p_summary": summary or None,
                "p_documents": doc_payload,
            },
        ).execute()
    except Exception as exc:
        for bkt, path in uploaded_objects:
            try:
                supabase.storage.from_(bkt).remove([path])
            except Exception:
                pass
        if isinstance(exc, HTTPException):
            raise
        err_text = str(exc)
        if "23505" in err_text or "already confirmed" in err_text.lower():
            raise HTTPException(status_code=409, detail="Consultation already confirmed.") from exc
        raise HTTPException(status_code=500, detail="Failed to confirm consultation.") from exc

    rpc_payload = _extract_rpc_payload(rpc_res.data)
    record_id = rpc_payload.get("record_id")
    doc_ids = rpc_payload.get("document_ids") or [d["document_id"] for d in doc_payload]

    # 4. Retain in Hindsight ONLY after DB commit; never roll back DB on failure
    hindsight_retained = False
    hindsight_warning: str | None = None
    try:
        retain_ok = _call_hindsight_retain(
            patient_id=patient_id,
            consultation_date=consultation_date,
            record_type="consultation",
            structured_record=fields_obj,
            summary=summary or patient_notes or None,
            consultation_id=consultation_id,
            record_id=str(record_id) if record_id else None,
            document_ids=[str(d) for d in doc_ids],
            provenance=provenance,
        )
        if retain_ok:
            now_iso = datetime.now(timezone.utc).isoformat()
            supabase.table("consultations").update(
                {"hindsight_retained": True, "hindsight_retained_at": now_iso}
            ).eq("id", consultation_id).execute()
            if record_id:
                supabase.table("medical_records").update(
                    {"hindsight_retained": True, "hindsight_retained_at": now_iso}
                ).eq("id", record_id).execute()
            hindsight_retained = True
    except Exception:
        hindsight_warning = "Consultation saved, but Hindsight memory retention needs retry."

    return {
        "consultation_id": consultation_id,
        "record_id": record_id,
        "document_ids": doc_ids,
        "verification_status": "patient_confirmed",
        "hindsight_retained": hindsight_retained,
        "hindsight_warning": hindsight_warning,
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
        .insert({
            "patient_id": patient_id,
            "uploaded_by": uploaded_by,
            "doctor_id": doctor_id,
            "record_type": record_type,
            "storage_path": storage_path,
            "storage_url": storage_url,
            "raw_text": raw_text,
        })
        .execute()
    )
    document = doc_res.data[0]

    extracted = _call_extractor(raw_text=raw_text, pdf_bytes=pdf_bytes, record_type=record_type)
    summary = extracted.get("summary")

    rec_res = (
        supabase.table("medical_records")
        .insert({
            "patient_id": patient_id,
            "document_id": document["id"],
            "consultation_date": extracted.get("consultation_date"),
            "record_type": record_type,
            "extracted_json": extracted,
            "summary": summary,
            "verification_status": "pending",
            "hindsight_retained": False,
        })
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
        record_id=rec_row["id"],
        document_ids=[payload.document_id],
    )

    updated_res = (
        supabase.table("medical_records")
        .update({
            "consultation_date": date_str,
            "extracted_json": payload.extracted_json,
            "summary": final_summary,
            "verification_status": "verified",
            "verified_at": now_iso,
            "hindsight_retained": retained,
        })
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
        .in_("verification_status", ["verified", "patient_confirmed", "clinician_verified"])
        .order("consultation_date", desc=True)
        .order("created_at", desc=True)
        .execute()
    )
    docs_res = (
        supabase.table("medical_documents")
        .select("id, consultation_id, record_type, storage_url, storage_path, doctor_id, created_at")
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

        timeline.append({
            **rec,
            "document": doc,
        })

    return {"patient_id": patient_id, "timeline": timeline}
