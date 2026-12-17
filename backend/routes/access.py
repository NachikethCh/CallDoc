from datetime import datetime, timezone
from fastapi import APIRouter
from pydantic import BaseModel
from db import get_supabase
from permissions import require_role, write_audit_log

router = APIRouter()


class AccessToggleRequest(BaseModel):
    patient_id: str
    doctor_id: str


@router.post("/access/grant")
def grant_doctor_access(payload: AccessToggleRequest):
    require_role(payload.patient_id, "patient")
    doctor = require_role(payload.doctor_id, "doctor")
    supabase = get_supabase()

    now_iso = datetime.now(timezone.utc).isoformat()
    res = (
        supabase.table("doctor_access")
        .upsert(
            {
                "patient_id": payload.patient_id,
                "doctor_id": payload.doctor_id,
                "status": "active",
                "granted_at": now_iso,
                "revoked_at": None,
            },
            on_conflict="patient_id,doctor_id",
        )
        .execute()
    )
    write_audit_log(
        actor_id=payload.patient_id,
        action="doctor_access_granted",
        patient_id=payload.patient_id,
        target_id=payload.doctor_id,
        details={"doctor_name": doctor.get("full_name")},
    )
    return {"access": res.data[0]}


@router.post("/access/revoke")
def revoke_doctor_access(payload: AccessToggleRequest):
    require_role(payload.patient_id, "patient")
    require_role(payload.doctor_id, "doctor")
    supabase = get_supabase()

    now_iso = datetime.now(timezone.utc).isoformat()
    res = (
        supabase.table("doctor_access")
        .upsert(
            {
                "patient_id": payload.patient_id,
                "doctor_id": payload.doctor_id,
                "status": "revoked",
                "revoked_at": now_iso,
            },
            on_conflict="patient_id,doctor_id",
        )
        .execute()
    )
    write_audit_log(
        actor_id=payload.patient_id,
        action="doctor_access_revoked",
        patient_id=payload.patient_id,
        target_id=payload.doctor_id,
    )
    return {"access": res.data[0]}


@router.get("/patients/{patient_id}/access")
def get_patient_access_list(patient_id: str):
    require_role(patient_id, "patient")
    supabase = get_supabase()

    access_res = (
        supabase.table("doctor_access")
        .select("*")
        .eq("patient_id", patient_id)
        .eq("status", "active")
        .execute()
    )
    doctor_ids = [row["doctor_id"] for row in access_res.data]
    doctors_by_id: dict[str, dict] = {}
    if doctor_ids:
        docs_res = (
            supabase.table("profiles")
            .select("id, full_name, email, specialization")
            .in_("id", doctor_ids)
            .execute()
        )
        doctors_by_id = {d["id"]: d for d in docs_res.data}

    enriched = [
        {
            **row,
            "doctor": doctors_by_id.get(row["doctor_id"]),
        }
        for row in access_res.data
    ]
    return {"authorized_doctors": enriched}


@router.get("/doctors/{doctor_id}/patients")
def get_doctor_authorized_patients(doctor_id: str):
    require_role(doctor_id, "doctor")
    supabase = get_supabase()

    access_res = (
        supabase.table("doctor_access")
        .select("*")
        .eq("doctor_id", doctor_id)
        .eq("status", "active")
        .execute()
    )
    patient_ids = [row["patient_id"] for row in access_res.data]
    patients_by_id: dict[str, dict] = {}
    if patient_ids:
        pts_res = (
            supabase.table("profiles")
            .select("id, full_name, email, age_or_dob")
            .in_("id", patient_ids)
            .execute()
        )
        patients_by_id = {p["id"]: p for p in pts_res.data}

    authorized_patients = [
        patients_by_id[pid] for pid in patient_ids if pid in patients_by_id
    ]
    return {"patients": authorized_patients}
