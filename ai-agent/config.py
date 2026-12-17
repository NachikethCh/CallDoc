
import os
from pathlib import Path

from dotenv import load_dotenv

# Load the .env file from the ai-agent directory
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

# Groq configuration
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

# Hindsight configuration
HINDSIGHT_API_URL = os.getenv(
    "HINDSIGHT_API_URL",
    "https://api.hindsight.ai"
)
HINDSIGHT_API_KEY = os.getenv("HINDSIGHT_API_KEY")


def validate_config():
    """Check that required API credentials are configured."""

    missing = []

    if not GROQ_API_KEY:
        missing.append("GROQ_API_KEY")

    if not HINDSIGHT_API_KEY:
        missing.append("HINDSIGHT_API_KEY")

    if missing:
        raise ValueError(
            "Missing environment variables: " + ", ".join(missing)
        )

    print("Configuration loaded successfully.")
    print(f"Groq model: {GROQ_MODEL}")
    print("Groq API key: configured")
    print("Hindsight API key: configured")
    print(f"Hindsight URL: {HINDSIGHT_API_URL}")
