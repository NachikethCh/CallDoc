from fastapi import HTTPException
from supabase import Client, create_client
from config import settings

_supabase_client: Client | None = None


def get_supabase() -> Client:
    global _supabase_client
    if _supabase_client is None:
        if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
            raise HTTPException(
                status_code=500,
                detail="Supabase credentials are not configured in backend/.env",
            )
        _supabase_client = create_client(
            settings.SUPABASE_URL,
            settings.SUPABASE_SERVICE_ROLE_KEY,
        )
    return _supabase_client


def upload_medical_file(file_bytes: bytes, file_name: str, content_type: str | None) -> tuple[str, str]:
    supabase = get_supabase()
    storage_path = f"uploads/{file_name}"
    supabase.storage.from_(settings.STORAGE_BUCKET).upload(
        path=storage_path,
        file=file_bytes,
        file_options={"content-type": content_type or "application/octet-stream", "upsert": "true"},
    )
    public_url = supabase.storage.from_(settings.STORAGE_BUCKET).get_public_url(storage_path)
    return storage_path, public_url
