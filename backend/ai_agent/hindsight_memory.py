
import json
import os
from datetime import date, datetime
from pathlib import Path

from dotenv import load_dotenv
from hindsight_client import Hindsight


BACKEND_ENV = Path(__file__).resolve().parents[1] / ".env"
OLD_ENV = Path(__file__).resolve().parents[2] / "ai-agent" / ".env"

load_dotenv(BACKEND_ENV)

if not os.getenv("HINDSIGHT_API_KEY"):
    load_dotenv(OLD_ENV)

HINDSIGHT_API_URL = os.getenv("HINDSIGHT_API_URL")
HINDSIGHT_API_KEY = os.getenv("HINDSIGHT_API_KEY")


def _valid_timestamp(value):
    """Return an ISO timestamp only when the supplied date is valid."""

    if not value:
        return None

    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        try:
            return datetime.combine(
                date.fromisoformat(str(value)),
                datetime.min.time()
            )
        except ValueError:
            return None


def retain_patient_memory(
    patient_id: str,
    consultation_date: str,
    record_type: str,
    structured_record: dict,
    summary: str
) -> dict | bool:
    """
    Retain patient-confirmed medical information in a
    patient-specific Hindsight memory bank.

    The backend must verify patient confirmation before calling.
    """

    if not patient_id:
        raise ValueError("patient_id is required.")

    if not HINDSIGHT_API_URL or not HINDSIGHT_API_KEY:
        raise ValueError("Hindsight configuration is missing.")

    bank_id = f"patient_{patient_id}"

    client = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    try:
        # Create the patient's bank if it does not exist.
        try:
            client.create_bank(
                bank_id=bank_id,
                name=f"CallDoc patient memory {patient_id}",
                mission=(
                    "Remember patient-confirmed medical history "
                    "with dates and source references. "
                    "Never invent medical facts."
                )
            )
        except Exception as error:
            message = str(error).lower()
            status_code = getattr(error, "status_code", None)

            if status_code != 409 and "already exists" not in message:
                raise

        memory_content = {
            "patient_id": str(patient_id),
            "consultation_date": consultation_date,
            "record_type": record_type,
            "structured_record": structured_record,
            "summary": summary,
            "source_record_id": structured_record.get("source_record_id"),
            "source_document_id": structured_record.get("source_document_id")
        }

        result = client.retain(
            bank_id=bank_id,
            content=json.dumps(memory_content, ensure_ascii=False),
            timestamp=_valid_timestamp(consultation_date),
            context=(
                "Patient-confirmed medical record. "
                "Use as historical context, not as a replacement "
                "for the authoritative medical record."
            ),
            metadata={
                "patient_id": str(patient_id),
                "record_type": str(record_type or "unknown"),
                "verification_status": "patient_confirmed",
                "source_record_id": str(
                    structured_record.get("source_record_id") or ""
                ),
                "source_document_id": str(
                    structured_record.get("source_document_id") or ""
                )
            },
            tags=["medical_record", "patient_confirmed"]
        )

        return {
            "success": True,
            "bank_id": bank_id,
            "result": (
                result.model_dump()
                if hasattr(result, "model_dump")
                else str(result)
            )
        }

    finally:
        client.close()
