from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import Base, engine
from app.routers import auth_routes, notes, assignments, chat, students

# Create tables on startup (fine for SQLite/dev; use Alembic migrations in prod)
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="TutorAI API",
    description="Backend for an online tutoring platform with a Llama-powered RAG teaching assistant.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # Next.js dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_routes.router)
app.include_router(notes.router)
app.include_router(assignments.router)
app.include_router(chat.router)
app.include_router(students.router)


@app.get("/health")
def health_check():
    llm_configured = (
        bool(settings.GROQ_API_KEY) if settings.LLM_PROVIDER == "groq" else True
    )
    return {
        "status": "ok",
        "llm_provider": settings.LLM_PROVIDER,
        "llm_configured": llm_configured,
    }
