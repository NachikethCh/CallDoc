from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from config import settings
from routes import auth, access, records, doctor_ai, opinions

app = FastAPI(title="CareRecall API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS if settings.CORS_ORIGINS else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "CareRecall Backend"}


app.include_router(auth.router, tags=["Auth & Profiles"])
app.include_router(access.router, tags=["Doctor Access"])
app.include_router(records.router, tags=["Medical Records & Timeline"])
app.include_router(doctor_ai.router, tags=["Doctor AI Assistant"])
app.include_router(opinions.router, tags=["Senior Doctor Opinions"])
