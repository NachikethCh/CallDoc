from typing import Any
from fastapi import HTTPException
from db import get_supabase


def get_profile(user_id: str) -> dict[str, Any]:
    supabase = get_supabase()
    res = supabase.table("profiles").select("*").eq("id", user_id).limit(1).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Profile not found")
    return res.data[0]


def require_role(user_id: str, expected_role: str) -> dict[str, Any]:
    profile = get_profile(user_id)
    if profile.get("role") != expected_role:
        raise HTTPException(
            status_code=403,
            detail=f"Action requires role '{expected_role}'",
        )
    return profile


def require_active_doctor_access(doctor_id: str, patient_id: str) -> dict[str, Any]:
    require_role(doctor_id, "doctor")
    get_profile(patient_id)

    supabase = get_supabase()
    res = (
        supabase.table("doctor_access")
        .select("*")
        .eq("doctor_id", doctor_id)
        .eq("patient_id", patient_id)
        .eq("status", "active")
        .limit(1)
        .execute()
    )
    if not res.data:
        raise HTTPException(
            status_code=403,
            detail="Doctor does not have active access to this patient's medical records",
        )
    return res.data[0]


def write_audit_log(
    actor_id: str | None,
    action: str,
    patient_id: str | None = None,
    target_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    try:
        supabase = get_supabase()
        supabase.table("audit_logs").insert(
            {
                "actor_id": actor_id,
                "action": action,
                "patient_id": patient_id,
                "target_id": target_id,
                "details": details or {},
            }
        ).execute()
    except Exception:
        # Never block primary API flow if audit insert fails in hackathon testing
        pass
