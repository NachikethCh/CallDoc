from typing import Literal
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
from db import get_supabase
from permissions import write_audit_log

router = APIRouter()


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str
    role: Literal["patient", "doctor"]
    specialization: str | None = None
    age_or_dob: str | None = None
    auth_user_id: str | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    role: Literal["patient", "doctor"] | None = None


@router.post("/auth/register")
def register_profile(payload: RegisterRequest):
    supabase = get_supabase()
    existing = (
        supabase.table("profiles")
        .select("*")
        .eq("email", payload.email.lower())
        .limit(1)
        .execute()
    )
    if existing.data:
        raise HTTPException(status_code=409, detail="Profile with this email already exists")

    insert_res = (
        supabase.table("profiles")
        .insert(
            {
                "auth_user_id": payload.auth_user_id,
                "email": payload.email.lower(),
                "full_name": payload.full_name,
                "role": payload.role,
                "specialization": payload.specialization,
                "age_or_dob": payload.age_or_dob,
            }
        )
        .execute()
    )
    profile = insert_res.data[0]
    write_audit_log(
        actor_id=profile["id"],
        action="profile_registered",
        patient_id=profile["id"] if profile["role"] == "patient" else None,
        target_id=profile["id"],
        details={"role": profile["role"]},
    )
    return {"profile": profile}


@router.post("/auth/login")
def login_profile(payload: LoginRequest):
    supabase = get_supabase()
    query = supabase.table("profiles").select("*").eq("email", payload.email.lower())
    if payload.role:
        query = query.eq("role", payload.role)
    res = query.limit(1).execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="No matching profile found")

    profile = res.data[0]
    write_audit_log(
        actor_id=profile["id"],
        action="profile_login",
        patient_id=profile["id"] if profile["role"] == "patient" else None,
        target_id=profile["id"],
    )
    return {"profile": profile}


@router.get("/doctors")
def list_doctors():
    supabase = get_supabase()
    res = (
        supabase.table("profiles")
        .select("id, full_name, email, specialization, role")
        .eq("role", "doctor")
        .order("full_name")
        .execute()
    )
    return {"doctors": res.data}
