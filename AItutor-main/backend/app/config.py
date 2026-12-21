from pydantic_settings import BaseSettings, SettingsConfigDict
from pathlib import Path

# backend/app/config.py -> backend/.env
# Resolving this way (instead of a bare ".env") means the file loads
# correctly regardless of the working directory `uvicorn` was launched
# from — a bare ".env" only loads if you happen to be cd'd into backend/.
BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE_PATH = BACKEND_DIR / ".env"


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "sqlite:///./tutorai.db"

    # Auth
    JWT_SECRET_KEY: str = "2557b14563143dba841b17cb52253fe860271da5d2aa8c3f5dd3cd13d9012c30"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # Email verification (OTP sent at signup)
    SMTP_HOST: str = ""          # leave empty in dev: codes print to the terminal instead of emailing
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""          # defaults to SMTP_USER if blank
    SMTP_USE_TLS: bool = True
    OTP_LENGTH: int = 6
    OTP_EXPIRE_MINUTES: int = 10
    OTP_RESEND_COOLDOWN_SECONDS: int = 45

    # LLM
    LLM_PROVIDER: str = "groq"  # "groq" or "ollama"
    GROQ_API_KEY: str = "groq_api_key"
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.1"

    # Storage
    UPLOAD_DIR: str = "./uploads"

    # RAG
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    RERANK_MODEL: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    CHUNK_SIZE: int = 800
    CHUNK_OVERLAP: int = 120
    TOP_K: int = 4                # final chunks sent to the LLM, after reranking
    HYBRID_CANDIDATE_K: int = 20  # candidates kept after RRF fusion, before reranking

    model_config = SettingsConfigDict(env_file=ENV_FILE_PATH, env_file_encoding="utf-8", extra="ignore")


settings = Settings()

# Ensure storage directory exists at import time
Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)

if settings.LLM_PROVIDER == "groq" and not settings.GROQ_API_KEY:
    print(
        f"[tutorai] WARNING: GROQ_API_KEY is empty. Looked for it in: {ENV_FILE_PATH} "
        f"(exists: {ENV_FILE_PATH.exists()}). If that file has the key but this "
        f"warning still shows, fully stop and restart uvicorn — editing .env does "
        f"NOT trigger --reload."
    )

if not settings.SMTP_HOST:
    print(
        "[tutorai] NOTE: SMTP_HOST is empty, so signup verification codes will be "
        "printed to this terminal instead of emailed. Fine for local dev; set "
        "SMTP_HOST/SMTP_USER/SMTP_PASSWORD in .env before deploying so codes "
        "actually reach real inboxes."
    )
