# TutorAI — Full Step-by-Step Build Guide

Build order: backend first (it has no dependency on the frontend), then frontend. Create each file at the path shown, in order — later files depend on earlier ones (e.g. routers import from `models.py` and `schemas.py`).

## File hierarchy

```
tutorai/
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── .env.example
│   ├── uploads/                      ← uploaded PDFs/DOCX/TXT land here
│   └── app/
│       ├── __init__.py
│       ├── config.py                 ← env settings
│       ├── database.py               ← SQLAlchemy engine/session
│       ├── models.py                 ← ORM tables
│       ├── schemas.py                ← Pydantic request/response models
│       ├── auth.py                   ← JWT + password hashing
│       ├── main.py                   ← FastAPI app entrypoint
│       ├── routers/
│       │   ├── __init__.py
│       │   ├── auth_routes.py        ← /auth/register, /auth/login
│       │   ├── notes.py              ← /notes upload, list, get, delete
│       │   ├── assignments.py        ← /assignments CRUD
│       │   └── chat.py               ← /chat — the RAG endpoint
│       └── services/
│           ├── __init__.py
│           ├── extraction.py         ← PDF/DOCX/TXT → text
│           └── rag.py                ← chunk, embed, hybrid search, rerank, LLM call
│
└── frontend/
    ├── package.json
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── next.config.js
    ├── jsconfig.json
    ├── .env.local.example
    ├── lib/
    │   └── api.js                    ← fetch wrapper + session helpers
    ├── components/
    │   ├── Navbar.jsx
    │   ├── UploadForm.jsx
    │   ├── NoteCard.jsx
    │   ├── AssignmentForm.jsx
    │   └── ChatBox.jsx               ← the AI tutor chat widget
    └── app/
        ├── globals.css
        ├── layout.jsx                ← root layout
        ├── page.jsx                  ← login / register
        ├── teacher/
        │   ├── layout.jsx
        │   ├── dashboard/page.jsx
        │   ├── notes/page.jsx
        │   ├── notes/[id]/page.jsx
        │   └── assignments/page.jsx
        └── student/
            ├── layout.jsx
            ├── notes/page.jsx
            ├── notes/[id]/page.jsx
            └── assignments/page.jsx
```

## Part 0 — Prerequisites

- Python 3.11+ and Node.js 18+
- A free [Groq API key](https://console.groq.com/keys) (or a local [Ollama](https://ollama.com) install)

## Part 1 — Backend (FastAPI)

```bash
mkdir -p tutorai/backend/app/routers tutorai/backend/app/services tutorai/backend/uploads
cd tutorai/backend
python3 -m venv venv && source venv/bin/activate
```

### Step 1. `backend/requirements.txt`
Python dependencies.

```text
fastapi==0.115.0
uvicorn[standard]==0.30.6
sqlalchemy==2.0.35
pydantic==2.9.2
pydantic-settings==2.5.2
python-multipart==0.0.9
python-jose[cryptography]==3.3.0
passlib[bcrypt]==1.7.4
pdfplumber==0.11.4
python-docx==1.1.2
sentence-transformers==3.1.1
rank_bm25==0.2.2
numpy==1.26.4
groq==0.11.0
python-dotenv==1.0.1
```

### Step 2. `backend/.env.example`
Environment variables — copy to .env and fill in.

```bash
# --- Database ---
DATABASE_URL=sqlite:///./tutorai.db
# For Postgres instead, use e.g.:
# DATABASE_URL=postgresql+psycopg2://user:password@localhost:5432/tutorai

# --- Auth ---
JWT_SECRET_KEY=change-this-to-a-long-random-string
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440

# --- LLM Provider ---
# "groq" (cloud, fast Llama models) or "ollama" (local Llama server)
LLM_PROVIDER=groq

# Groq settings (https://console.groq.com)
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=llama-3.3-70b-versatile

# Ollama settings (if LLM_PROVIDER=ollama)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1

# --- Storage ---
UPLOAD_DIR=./uploads

# --- RAG ---
EMBEDDING_MODEL=all-MiniLM-L6-v2
RERANK_MODEL=cross-encoder/ms-marco-MiniLM-L-6-v2
CHUNK_SIZE=800
CHUNK_OVERLAP=120
TOP_K=4
HYBRID_CANDIDATE_K=20
```

### Step 3. `backend/app/config.py`
Loads .env into a typed Settings object (env-file path anchored to backend/, works regardless of cwd).

```python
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
    JWT_SECRET_KEY: str = "dev-secret-change-me"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    # LLM
    LLM_PROVIDER: str = "groq"  # "groq" or "ollama"
    GROQ_API_KEY: str = ""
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
```

### Step 4. `backend/app/database.py`
SQLAlchemy engine + session factory.

```python
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
from app.config import settings

connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(settings.DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

### Step 5. `backend/app/models.py`
ORM tables: users, notes, note_chunks (RAG index), assignments, chat_messages.

```python
import enum
from datetime import datetime

from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Enum, Boolean, Float
)
from sqlalchemy.orm import relationship

from app.database import Base


class Role(str, enum.Enum):
    teacher = "teacher"
    student = "student"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(Enum(Role), default=Role.student, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    notes = relationship("Note", back_populates="uploader")
    assignments = relationship("Assignment", back_populates="creator")


class Note(Base):
    __tablename__ = "notes"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    subject = Column(String(120), nullable=False, index=True)
    chapter = Column(String(120), nullable=True)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), nullable=False)
    file_type = Column(String(20), nullable=False)  # pdf, docx, txt
    extracted_text = Column(Text, nullable=True)
    is_indexed = Column(Boolean, default=False)  # chunks + embeddings built?
    chunk_count = Column(Integer, default=0)
    uploaded_by = Column(Integer, ForeignKey("users.id"))
    created_at = Column(DateTime, default=datetime.utcnow)

    uploader = relationship("User", back_populates="notes")
    chat_messages = relationship("ChatMessage", back_populates="note")
    chunks = relationship("NoteChunk", back_populates="note", cascade="all, delete-orphan")


class NoteChunk(Base):
    """One retrieval unit: a slice of a note's text plus its dense embedding.

    Storing this in the database (rather than sidecar .npy/.json files)
    means the whole RAG index lives alongside everything else and is
    covered by normal DB backups, and by cascading delete when a Note is
    removed.
    """
    __tablename__ = "note_chunks"

    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(Integer, ForeignKey("notes.id", ondelete="CASCADE"), index=True, nullable=False)
    chunk_index = Column(Integer, nullable=False)
    content = Column(Text, nullable=False)
    # JSON-encoded list[float]. Portable across SQLite (dev) and Postgres
    # (prod) without requiring the pgvector extension; see README for the
    # pgvector upgrade path once corpus size warrants it.
    embedding = Column(Text, nullable=False)

    note = relationship("Note", back_populates="chunks")


class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    subject = Column(String(120), nullable=False, index=True)
    due_date = Column(DateTime, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"))
    created_at = Column(DateTime, default=datetime.utcnow)

    creator = relationship("User", back_populates="assignments")


class ChatMessage(Base):
    """Stores the Q&A history for the AI tutor, scoped to a note/course."""
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(Integer, ForeignKey("notes.id"), nullable=True)
    student_id = Column(Integer, ForeignKey("users.id"))
    question = Column(Text, nullable=False)
    answer = Column(Text, nullable=False)
    used_context = Column(Boolean, default=True)  # False if answer was "not in notes"
    # Retrieval diagnostics, useful for tuning thresholds later without
    # having to reproduce the exact question.
    top_rerank_score = Column(Float, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    note = relationship("Note", back_populates="chat_messages")
```

### Step 6. `backend/app/schemas.py`
Pydantic request/response models.

```python
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, ConfigDict

from app.models import Role


# ---------- Auth / Users ----------

class UserCreate(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: Role = Role.student


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr
    role: Role


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# ---------- Notes ----------

class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    subject: str
    chapter: Optional[str] = None
    original_filename: str
    file_type: str
    is_indexed: bool
    chunk_count: int
    created_at: datetime


class NoteDetailOut(NoteOut):
    extracted_text: Optional[str] = None


# ---------- Assignments ----------

class AssignmentCreate(BaseModel):
    title: str
    description: Optional[str] = None
    subject: str
    due_date: datetime


class AssignmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    description: Optional[str] = None
    subject: str
    due_date: datetime
    created_at: datetime


# ---------- Chat / RAG ----------

class ChatRequest(BaseModel):
    question: str
    note_id: Optional[int] = None     # ask about one specific note
    subject: Optional[str] = None     # or search across a whole subject


class SourceChunk(BaseModel):
    note_id: int
    note_title: str
    snippet: str
    score: float


class ChatResponse(BaseModel):
    answer: str
    used_context: bool
    sources: List[SourceChunk]
```

### Step 7. `backend/app/auth.py`
Password hashing, JWT issue/verify, role guards.

```python
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import User, Role

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        user_id = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None:
        raise credentials_exception
    return user


def require_teacher(user: User = Depends(get_current_user)) -> User:
    if user.role != Role.teacher:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Teacher access required")
    return user
```

### Step 8. `backend/app/services/extraction.py`
PDF / DOCX / TXT -> plain text.

```python
"""
Text extraction utilities.

Given a path to an uploaded file, pull out plain text so it can be
chunked + embedded for the RAG pipeline.
"""
import pdfplumber
import docx


def extract_text_from_pdf(path: str) -> str:
    text_parts = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text() or ""
            text_parts.append(page_text)
    return "\n\n".join(text_parts).strip()


def extract_text_from_docx(path: str) -> str:
    document = docx.Document(path)
    paragraphs = [p.text for p in document.paragraphs if p.text.strip()]

    # Also pull text out of tables, since lecture notes often use them
    for table in document.tables:
        for row in table.rows:
            row_text = " | ".join(cell.text.strip() for cell in row.cells)
            if row_text.strip(" |"):
                paragraphs.append(row_text)

    return "\n".join(paragraphs).strip()


def extract_text_from_txt(path: str) -> str:
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        return f.read().strip()


def extract_text(path: str, file_type: str) -> str:
    """Dispatch to the right extractor based on file_type ('pdf' | 'docx' | 'txt')."""
    file_type = file_type.lower()
    if file_type == "pdf":
        return extract_text_from_pdf(path)
    if file_type in ("docx", "doc"):
        return extract_text_from_docx(path)
    if file_type == "txt":
        return extract_text_from_txt(path)
    raise ValueError(f"Unsupported file type for extraction: {file_type}")
```

### Step 9. `backend/app/services/rag.py`
Chunking, embeddings, hybrid (dense+BM25) retrieval, cross-encoder rerank, LLM call.

```python
"""
RAG pipeline: chunk -> embed -> store in DB -> hybrid retrieve -> rerank -> prompt a Llama model.

Retrieval strategy (why hybrid + rerank, not just cosine similarity):
    - Dense embeddings (sentence-transformers) are great at *semantic*
      similarity but can miss exact keyword/number matches — e.g. a
      question containing "24 months" may not out-rank a paraphrased
      chunk that never uses those digits.
    - Sparse keyword search (BM25) is the inverse: great at exact terms,
      bad at paraphrase/synonyms.
    - Fusing both (Reciprocal Rank Fusion) gives a wider, more reliable
      candidate set than either alone.
    - A cross-encoder reranker then re-scores that candidate set by
      actually reading (question, chunk) together — which is far more
      accurate than comparing two independently-computed vectors — and
      produces the final top_k with a genuinely comparable relevance score.

Storage: chunk text + dense embeddings live in the `note_chunks` table
(see app/models.py) rather than sidecar files, so the whole index is part
of the normal database and covered by cascading delete + backups.
"""
import json
import math
import re
from collections import defaultdict
from functools import lru_cache
from typing import List

import numpy as np
from sentence_transformers import SentenceTransformer, CrossEncoder
from sqlalchemy.orm import Session

from app.config import settings
from app.models import NoteChunk

SYSTEM_DIRECTIVE = (
    "You are a helpful AI teaching assistant for a tutoring platform. "
    "Answer the student's question ONLY using the provided context from the "
    "teacher's lecture notes below. Do not use outside knowledge, and do not "
    "guess. If the answer is not contained in the context, politely say that "
    "you can only answer based on the uploaded notes, and suggest the student "
    "ask their teacher or check another chapter. Keep answers clear, concise, "
    "and pitched at the student's level. When helpful, structure your answer "
    "with short paragraphs or bullet points."
)

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> List[str]:
    return _TOKEN_RE.findall(text.lower())


@lru_cache(maxsize=1)
def get_embedder() -> SentenceTransformer:
    """Dense embedding model, loaded once and reused across requests."""
    return SentenceTransformer(settings.EMBEDDING_MODEL)


@lru_cache(maxsize=1)
def get_reranker() -> CrossEncoder:
    """Cross-encoder reranker, loaded once and reused across requests."""
    return CrossEncoder(settings.RERANK_MODEL)


def chunk_text(text: str, chunk_size: int = None, overlap: int = None) -> List[str]:
    """Split text into overlapping character-based chunks.

    Character-based chunking (rather than naive line/paragraph splitting)
    keeps chunk sizes predictable regardless of how the source PDF/DOCX
    was formatted.
    """
    chunk_size = chunk_size or settings.CHUNK_SIZE
    overlap = overlap or settings.CHUNK_OVERLAP

    text = " ".join(text.split())  # normalize whitespace
    if not text:
        return []

    chunks = []
    start = 0
    while start < len(text):
        end = min(start + chunk_size, len(text))
        chunks.append(text[start:end])
        if end == len(text):
            break
        start = end - overlap
    return chunks


def build_index_for_note(db: Session, note_id: int, text: str) -> int:
    """Chunk + embed a note's text and persist the chunks to the DB.

    Replaces any existing chunks for this note (safe to call again if a
    note is re-uploaded/re-processed). Returns the chunk count.
    """
    db.query(NoteChunk).filter(NoteChunk.note_id == note_id).delete()

    chunks = chunk_text(text)
    if not chunks:
        db.commit()
        return 0

    embedder = get_embedder()
    vectors = embedder.encode(chunks, normalize_embeddings=True, show_progress_bar=False)

    for i, (chunk, vector) in enumerate(zip(chunks, vectors)):
        db.add(NoteChunk(
            note_id=note_id,
            chunk_index=i,
            content=chunk,
            embedding=json.dumps(vector.tolist()),
        ))
    db.commit()

    return len(chunks)


def _reciprocal_rank_fusion(rankings: List[List[int]], k: int = 60) -> List[tuple]:
    """Combine multiple ranked index lists into one fused ranking.

    Standard RRF: score(i) = sum over rankings of 1 / (k + rank_of(i)).
    Robust to the very different score scales of BM25 vs. cosine
    similarity, since it only uses rank position, not raw scores.
    """
    scores = defaultdict(float)
    for ranking in rankings:
        for rank, idx in enumerate(ranking):
            scores[idx] += 1.0 / (k + rank + 1)
    return sorted(scores.items(), key=lambda pair: pair[1], reverse=True)


def retrieve(db: Session, question: str, note_ids: List[int], top_k: int = None):
    """Hybrid retrieval (dense + BM25, fused) followed by cross-encoder reranking.

    Returns a list of (rerank_score, note_id, chunk_text) tuples, length
    <= top_k, sorted best-first. rerank_score is a 0..1 sigmoid-squashed
    cross-encoder score, comparable across calls (unlike raw cosine sim
    combined with raw BM25 scores, which live on unrelated scales).
    """
    top_k = top_k or settings.TOP_K
    candidate_k = settings.HYBRID_CANDIDATE_K

    rows = db.query(NoteChunk).filter(NoteChunk.note_id.in_(note_ids)).all()
    if not rows:
        return []

    texts = [r.content for r in rows]
    embeddings = np.array([json.loads(r.embedding) for r in rows], dtype=np.float32)

    # --- Dense leg: cosine similarity (vectors are pre-normalized, so this
    # is just a dot product) ---
    embedder = get_embedder()
    q_vec = embedder.encode([question], normalize_embeddings=True, show_progress_bar=False)[0]
    dense_scores = embeddings @ q_vec
    dense_ranking = list(np.argsort(-dense_scores))

    # --- Sparse leg: BM25 keyword matching ---
    tokenized_corpus = [_tokenize(t) for t in texts]
    from rank_bm25 import BM25Okapi
    bm25 = BM25Okapi(tokenized_corpus)
    sparse_scores = np.array(bm25.get_scores(_tokenize(question)))
    sparse_ranking = list(np.argsort(-sparse_scores))

    # --- Fuse the two rankings, take a wider candidate pool ---
    fused = _reciprocal_rank_fusion([dense_ranking, sparse_ranking])
    candidate_indices = [idx for idx, _ in fused[:candidate_k]]

    # --- Rerank the candidate pool with a cross-encoder for the final order ---
    reranker = get_reranker()
    pairs = [[question, texts[idx]] for idx in candidate_indices]
    raw_scores = reranker.predict(pairs)
    rerank_scores = [1.0 / (1.0 + math.exp(-float(s))) for s in raw_scores]  # sigmoid -> 0..1

    reranked = sorted(zip(candidate_indices, rerank_scores), key=lambda pair: pair[1], reverse=True)

    results = []
    for idx, score in reranked[:top_k]:
        results.append((score, rows[idx].note_id, texts[idx]))
    return results


def build_prompt(question: str, retrieved: list) -> str:
    if not retrieved:
        context_block = "(No matching notes were found for this question.)"
    else:
        context_block = "\n\n".join(
            f"[Excerpt {i+1}]\n{chunk_text}" for i, (_, _, chunk_text) in enumerate(retrieved)
        )

    return (
        f"CONTEXT FROM TEACHER'S NOTES:\n{context_block}\n\n"
        f"STUDENT QUESTION:\n{question}\n\n"
        "Answer using only the context above."
    )


def call_llm(question: str, retrieved: list) -> str:
    """Send the constructed RAG prompt to whichever Llama backend is configured."""
    user_prompt = build_prompt(question, retrieved)

    if settings.LLM_PROVIDER == "ollama":
        return _call_ollama(user_prompt)
    return _call_groq(user_prompt)


def _call_groq(user_prompt: str) -> str:
    from groq import Groq

    client = Groq(api_key=settings.GROQ_API_KEY)
    completion = client.chat.completions.create(
        model=settings.GROQ_MODEL,
        messages=[
            {"role": "system", "content": SYSTEM_DIRECTIVE},
            {"role": "user", "content": user_prompt},
        ],
        temperature=0.2,
        max_tokens=800,
    )
    return completion.choices[0].message.content


def _call_ollama(user_prompt: str) -> str:
    import requests

    response = requests.post(
        f"{settings.OLLAMA_BASE_URL}/api/chat",
        json={
            "model": settings.OLLAMA_MODEL,
            "messages": [
                {"role": "system", "content": SYSTEM_DIRECTIVE},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "options": {"temperature": 0.2},
        },
        timeout=120,
    )
    response.raise_for_status()
    return response.json()["message"]["content"]
```

### Step 10. `backend/app/routers/auth_routes.py`
POST /auth/register, POST /auth/login.

```python
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import UserCreate, UserOut, Token, LoginRequest
from app.auth import hash_password, verify_password, create_access_token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    user = User(
        name=payload.name,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/login", response_model=Token)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect email or password")

    token = create_access_token({"sub": str(user.id), "role": user.role.value})
    return Token(access_token=token, user=user)
```

### Step 11. `backend/app/routers/notes.py`
Upload/list/get/delete notes; kicks off background indexing.

```python
import os
import uuid

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Note, User
from app.schemas import NoteOut, NoteDetailOut
from app.auth import get_current_user, require_teacher
from app.config import settings
from app.services.extraction import extract_text
from app.services.rag import build_index_for_note

router = APIRouter(prefix="/notes", tags=["notes"])

ALLOWED_EXTENSIONS = {"pdf", "docx", "doc", "txt"}


def _index_note_background(note_id: int):
    """Runs after the upload response is sent: extract + embed the file.

    Uses its own DB session since it executes outside the request's
    dependency-injected session lifecycle.
    """
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        note = db.query(Note).filter(Note.id == note_id).first()
        if not note:
            return
        file_path = os.path.join(settings.UPLOAD_DIR, note.stored_filename)
        text = extract_text(file_path, note.file_type)
        note.extracted_text = text
        chunk_count = build_index_for_note(db, note.id, text)
        note.chunk_count = chunk_count
        note.is_indexed = True
        db.commit()
    finally:
        db.close()


@router.post("", response_model=NoteOut, status_code=201)
async def upload_note(
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    subject: str = Form(...),
    chapter: str = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: .{ext}")

    stored_filename = f"{uuid.uuid4().hex}.{ext}"
    file_path = os.path.join(settings.UPLOAD_DIR, stored_filename)

    contents = await file.read()
    with open(file_path, "wb") as f:
        f.write(contents)

    note = Note(
        title=title,
        subject=subject,
        chapter=chapter,
        original_filename=file.filename,
        stored_filename=stored_filename,
        file_type="doc" if ext == "docx" else ext,
        uploaded_by=teacher.id,
    )
    # normalize docx -> stored as "docx" for extraction dispatch
    note.file_type = "docx" if ext in ("docx", "doc") else ext

    db.add(note)
    db.commit()
    db.refresh(note)

    # Extraction + embedding happen after the response so the upload feels instant.
    background_tasks.add_task(_index_note_background, note.id)

    return note


@router.get("", response_model=list[NoteOut])
def list_notes(
    subject: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Note)
    if subject:
        query = query.filter(Note.subject == subject)
    return query.order_by(Note.created_at.desc()).all()


@router.get("/{note_id}", response_model=NoteDetailOut)
def get_note(note_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return note


@router.delete("/{note_id}", status_code=204)
def delete_note(note_id: int, db: Session = Depends(get_db), teacher: User = Depends(require_teacher)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    file_path = os.path.join(settings.UPLOAD_DIR, note.stored_filename)
    if os.path.exists(file_path):
        os.remove(file_path)

    # note.chunks cascade-deletes automatically (see Note.chunks relationship,
    # cascade="all, delete-orphan" in app/models.py)
    db.delete(note)
    db.commit()
    return None
```

### Step 12. `backend/app/routers/assignments.py`
CRUD for homework assignments.

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Assignment, User
from app.schemas import AssignmentCreate, AssignmentOut
from app.auth import get_current_user, require_teacher

router = APIRouter(prefix="/assignments", tags=["assignments"])


@router.post("", response_model=AssignmentOut, status_code=201)
def create_assignment(
    payload: AssignmentCreate,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    assignment = Assignment(**payload.model_dump(), created_by=teacher.id)
    db.add(assignment)
    db.commit()
    db.refresh(assignment)
    return assignment


@router.get("", response_model=list[AssignmentOut])
def list_assignments(
    subject: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Assignment)
    if subject:
        query = query.filter(Assignment.subject == subject)
    return query.order_by(Assignment.due_date.asc()).all()


@router.delete("/{assignment_id}", status_code=204)
def delete_assignment(
    assignment_id: int,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    assignment = db.query(Assignment).filter(Assignment.id == assignment_id).first()
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    db.delete(assignment)
    db.commit()
    return None
```

### Step 13. `backend/app/routers/chat.py`
POST /chat — the RAG Q&A endpoint.

```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Note, ChatMessage, User
from app.schemas import ChatRequest, ChatResponse, SourceChunk
from app.auth import get_current_user
from app.config import settings
from app.services.rag import retrieve, call_llm

router = APIRouter(prefix="/chat", tags=["chat"])

# Cross-encoder rerank scores are sigmoid-squashed to 0..1. Below this,
# the best candidate chunk still isn't a good match for the question, so
# we treat it as "no relevant context found" rather than force an answer.
RELEVANCE_THRESHOLD = 0.45


@router.post("", response_model=ChatResponse)
def ask_tutor(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not payload.note_id and not payload.subject:
        raise HTTPException(status_code=400, detail="Provide either note_id or subject to scope the search")

    # Work out which notes are in scope for retrieval
    if payload.note_id:
        note = db.query(Note).filter(Note.id == payload.note_id).first()
        if not note:
            raise HTTPException(status_code=404, detail="Note not found")
        candidate_notes = [note]
    else:
        candidate_notes = db.query(Note).filter(Note.subject == payload.subject).all()

    indexed_note_ids = [n.id for n in candidate_notes if n.is_indexed]
    notes_by_id = {n.id: n for n in candidate_notes}

    if not indexed_note_ids:
        answer = (
            "I don't have any processed notes to search yet for this "
            "course/chapter. Please check back once the teacher's notes "
            "have finished uploading, or ask about a different chapter."
        )
        _log_message(db, payload, user, answer, used_context=False)
        return ChatResponse(answer=answer, used_context=False, sources=[])

    retrieved = retrieve(db, payload.question, indexed_note_ids, top_k=settings.TOP_K)

    # If nothing retrieved clears the relevance bar, don't even call the LLM with junk context
    strong_matches = [r for r in retrieved if r[0] >= RELEVANCE_THRESHOLD]

    if not strong_matches:
        answer = (
            "I can only answer based on the uploaded notes, and I couldn't "
            "find anything relevant to that question in them. Try "
            "rephrasing, or ask your teacher if this topic is covered "
            "elsewhere."
        )
        best_score = retrieved[0][0] if retrieved else None
        _log_message(db, payload, user, answer, used_context=False, top_score=best_score)
        return ChatResponse(answer=answer, used_context=False, sources=[])

    # Fail loudly and clearly if the LLM provider isn't configured, instead
    # of letting a confusing/generic error surface in the chat UI.
    if settings.LLM_PROVIDER == "groq" and not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="GROQ_API_KEY is not set in backend/.env. Get a free key at "
                   "https://console.groq.com/keys, add it to .env, then restart the backend.",
        )

    try:
        answer = call_llm(payload.question, strong_matches)
    except Exception as exc:
        # Surface the real cause (bad API key, model name typo, Ollama not
        # running, network error, etc.) instead of a bare 500.
        raise HTTPException(status_code=502, detail=f"The AI model failed to respond: {exc}")

    sources = [
        SourceChunk(
            note_id=note_id,
            note_title=notes_by_id[note_id].title,
            snippet=chunk[:220] + ("..." if len(chunk) > 220 else ""),
            score=round(score, 3),
        )
        for score, note_id, chunk in strong_matches
    ]

    _log_message(db, payload, user, answer, used_context=True, top_score=strong_matches[0][0])

    return ChatResponse(answer=answer, used_context=True, sources=sources)


def _log_message(db: Session, payload: ChatRequest, user: User, answer: str, used_context: bool, top_score: float = None):
    entry = ChatMessage(
        note_id=payload.note_id,
        student_id=user.id,
        question=payload.question,
        answer=answer,
        used_context=used_context,
        top_rerank_score=top_score,
    )
    db.add(entry)
    db.commit()
```

### Step 14. `backend/app/main.py`
FastAPI app: CORS, router wiring, /health.

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import Base, engine
from app.routers import auth_routes, notes, assignments, chat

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
```

Also create two empty files so Python treats these as packages:

```bash
touch app/__init__.py app/routers/__init__.py app/services/__init__.py
```

### Install & run the backend

```bash
pip install -r requirements.txt
cp .env.example .env   # then edit .env: set GROQ_API_KEY, JWT_SECRET_KEY
uvicorn app.main:app --reload --port 8000
# check: http://localhost:8000/health  ->  {"status":"ok", "llm_configured": true}
```

## Part 2 — Frontend (Next.js + Tailwind)

```bash
mkdir -p tutorai/frontend/app tutorai/frontend/components tutorai/frontend/lib
cd ../frontend
```

### Step 15. `frontend/package.json`
Dependencies.

```json
{
  "name": "tutorai-frontend",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint"
  },
  "dependencies": {
    "next": "14.2.5",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "lucide-react": "^0.400.0"
  },
  "devDependencies": {
    "autoprefixer": "^10.4.19",
    "postcss": "^8.4.39",
    "tailwindcss": "^3.4.4"
  }
}
```

### Step 16. `frontend/tailwind.config.js`
Design tokens (colors, fonts).

```javascript
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx}",
    "./components/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0F1A2B",
          900: "#16233A",
          800: "#22334F",
          700: "#324566",
          600: "#4A5F82",
        },
        parchment: {
          50: "#FFFFFF",
          100: "#F7F8FA",
          200: "#ECEEF2",
        },
        gold: {
          500: "#C99A3E",
          600: "#B0812B",
        },
        sage: {
          500: "#5C8A72",
        },
      },
      fontFamily: {
        display: ["'Fraunces'", "serif"],
        body: ["'Inter'", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 26, 43, 0.06), 0 4px 16px rgba(15, 26, 43, 0.06)",
      },
    },
  },
  plugins: [],
};
```

### Step 17. `frontend/postcss.config.js`
Tailwind/Autoprefixer plugin wiring.

```javascript
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

### Step 18. `frontend/next.config.js`
Next.js config.

```javascript
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};

module.exports = nextConfig;
```

### Step 19. `frontend/jsconfig.json`
Enables the @/ import alias.

```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["./*"]
    }
  }
}
```

### Step 20. `frontend/.env.local.example`
Points the frontend at the backend — copy to .env.local.

```bash
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### Step 21. `frontend/app/globals.css`
Fonts, base styles, ruled-paper texture.

```css
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');

@tailwind base;
@tailwind components;
@tailwind utilities;

html, body {
  background-color: #F7F8FA;
  color: #16233A;
}

::selection {
  background-color: #C99A3E;
  color: #0F1A2B;
}

/* subtle ruled-paper texture used on the notes viewer */
.ruled-paper {
  background-image: repeating-linear-gradient(
    to bottom,
    transparent,
    transparent 31px,
    rgba(50, 69, 102, 0.08) 32px
  );
}

.focus-ring:focus-visible {
  outline: 2px solid #C99A3E;
  outline-offset: 2px;
}
```

### Step 22. `frontend/lib/api.js`
Fetch wrapper + JWT session helpers used by every page.

```javascript
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("tutorai_token");
}

async function request(path, { method = "GET", body, isForm = false, auth = true } = {}) {
  const headers = {};
  if (!isForm) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let detail = "Request failed";
    try {
      const errJson = await res.json();
      detail = errJson.detail || detail;
    } catch (_) {}
    throw new Error(detail);
  }

  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  // --- auth ---
  login: (email, password) =>
    request("/auth/login", { method: "POST", body: { email, password }, auth: false }),
  register: (name, email, password, role) =>
    request("/auth/register", { method: "POST", body: { name, email, password, role }, auth: false }),

  // --- notes ---
  listNotes: (subject) => request(`/notes${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`),
  getNote: (id) => request(`/notes/${id}`),
  uploadNote: (formData) => request("/notes", { method: "POST", body: formData, isForm: true }),
  deleteNote: (id) => request(`/notes/${id}`, { method: "DELETE" }),

  // --- assignments ---
  listAssignments: (subject) =>
    request(`/assignments${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`),
  createAssignment: (payload) => request("/assignments", { method: "POST", body: payload }),
  deleteAssignment: (id) => request(`/assignments/${id}`, { method: "DELETE" }),

  // --- chat (RAG) ---
  askTutor: (payload) => request("/chat", { method: "POST", body: payload }),
};

export function saveSession(token, user) {
  window.localStorage.setItem("tutorai_token", token);
  window.localStorage.setItem("tutorai_user", JSON.stringify(user));
}

export function getSession() {
  if (typeof window === "undefined") return null;
  const token = window.localStorage.getItem("tutorai_token");
  const userRaw = window.localStorage.getItem("tutorai_user");
  if (!token || !userRaw) return null;
  return { token, user: JSON.parse(userRaw) };
}

export function clearSession() {
  window.localStorage.removeItem("tutorai_token");
  window.localStorage.removeItem("tutorai_user");
}
```

### Step 23. `frontend/components/Navbar.jsx`
Shared top nav for both roles.

```jsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, LogOut } from "lucide-react";
import { clearSession } from "@/lib/api";

export default function Navbar({ role, userName, links }) {
  const router = useRouter();

  function handleLogout() {
    clearSession();
    router.push("/");
  }

  return (
    <header className="bg-ink-950 text-parchment-100">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <GraduationCap className="w-6 h-6 text-gold-500" strokeWidth={2} />
          <span className="font-display text-lg tracking-tight">TutorAI</span>
          <span className="hidden sm:inline text-xs font-mono uppercase tracking-widest text-ink-600 border border-ink-700 rounded px-2 py-0.5 ml-2">
            {role}
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 font-body text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-parchment-200/80 hover:text-gold-500 transition-colors focus-ring rounded"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <span className="hidden sm:inline text-sm text-parchment-200/70 font-body">{userName}</span>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-sm text-parchment-200/80 hover:text-gold-500 transition-colors focus-ring rounded px-2 py-1"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
```

### Step 24. `frontend/app/layout.jsx`
Root layout.

```jsx
import "./globals.css";

export const metadata = {
  title: "TutorAI — Notes, Assignments & an AI Teaching Assistant",
  description: "A tutoring platform where students study from a teacher's own notes, backed by a Llama RAG assistant.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="font-body min-h-screen antialiased">{children}</body>
    </html>
  );
}
```

### Step 25. `frontend/app/page.jsx`
Login / register landing page.

```jsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, BookOpen, MessageCircleQuestion } from "lucide-react";
import { api, saveSession, getSession } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "student" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      let data;
      if (mode === "register") {
        await api.register(form.name, form.email, form.password, form.role);
        data = await api.login(form.email, form.password);
      } else {
        data = await api.login(form.email, form.password);
      }
      saveSession(data.access_token, data.user);
      router.push(data.user.role === "teacher" ? "/teacher/dashboard" : "/student/notes");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-2">
      {/* Left: brand / signature panel */}
      <section className="hidden lg:flex flex-col justify-between bg-ink-950 text-parchment-100 p-12 relative overflow-hidden">
        <div className="absolute inset-0 ruled-paper opacity-[0.15] pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-16">
            <GraduationCap className="w-8 h-8 text-gold-500" />
            <span className="font-display text-2xl">TutorAI</span>
          </div>

          <h1 className="font-display text-4xl leading-tight max-w-md">
            Every answer, traced back to the notes your teacher actually wrote.
          </h1>
          <p className="mt-6 text-parchment-200/70 max-w-md leading-relaxed">
            Upload lecture notes once. Students get a searchable study hub and an
            AI tutor that only speaks from what's on the page — never guessing,
            always citing the chapter it pulled from.
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          <div className="flex items-center gap-3 text-sm text-parchment-200/80">
            <BookOpen className="w-4 h-4 text-gold-500" />
            Notes organized by subject &amp; chapter
          </div>
          <div className="flex items-center gap-3 text-sm text-parchment-200/80">
            <MessageCircleQuestion className="w-4 h-4 text-gold-500" />
            Llama-powered Q&amp;A, grounded in your curriculum
          </div>
        </div>
      </section>

      {/* Right: auth form */}
      <section className="flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2 mb-8 justify-center">
            <GraduationCap className="w-6 h-6 text-ink-900" />
            <span className="font-display text-xl text-ink-900">TutorAI</span>
          </div>

          <div className="flex rounded-lg bg-parchment-200 p-1 mb-8">
            <button
              className={`flex-1 py-2 text-sm rounded-md transition-colors font-medium ${
                mode === "login" ? "bg-white shadow-card text-ink-900" : "text-ink-600"
              }`}
              onClick={() => setMode("login")}
            >
              Sign in
            </button>
            <button
              className={`flex-1 py-2 text-sm rounded-md transition-colors font-medium ${
                mode === "register" ? "bg-white shadow-card text-ink-900" : "text-ink-600"
              }`}
              onClick={() => setMode("register")}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-sm font-medium text-ink-800 mb-1.5">Full name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                  className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
                  placeholder="Ada Lovelace"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-ink-800 mb-1.5">Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
                placeholder="you@school.edu"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink-800 mb-1.5">Password</label>
              <input
                required
                type="password"
                minLength={6}
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
                className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
                placeholder="••••••••"
              />
            </div>

            {mode === "register" && (
              <div>
                <label className="block text-sm font-medium text-ink-800 mb-1.5">I am a...</label>
                <div className="grid grid-cols-2 gap-2">
                  {["student", "teacher"].map((r) => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => update("role", r)}
                      className={`py-2 rounded-lg border text-sm capitalize transition-colors ${
                        form.role === r
                          ? "border-gold-600 bg-gold-500/10 text-ink-900 font-medium"
                          : "border-ink-200 text-ink-600"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
            >
              {loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
```

### Step 26. `frontend/app/teacher/layout.jsx`
Teacher auth guard + nav.

```jsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import { getSession } from "@/lib/api";

const LINKS = [
  { href: "/teacher/dashboard", label: "Dashboard" },
  { href: "/teacher/notes", label: "Notes" },
  { href: "/teacher/assignments", label: "Assignments" },
];

export default function TeacherLayout({ children }) {
  const router = useRouter();
  const [session, setSession] = useState(undefined); // undefined = checking

  useEffect(() => {
    const s = getSession();
    if (!s || s.user.role !== "teacher") {
      router.push("/");
      return;
    }
    setSession(s);
  }, [router]);

  if (!session) return null;

  return (
    <div className="min-h-screen bg-parchment-100">
      <Navbar role="teacher" userName={session.user.name} links={LINKS} />
      <main className="max-w-6xl mx-auto px-6 py-10">{children}</main>
    </div>
  );
}
```

### Step 27. `frontend/components/UploadForm.jsx`
Drag-and-drop note upload widget.

```jsx
"use client";

import { useState, useRef } from "react";
import { UploadCloud, FileText, Loader2, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";

const ACCEPTED = ".pdf,.docx,.doc,.txt";

export default function UploadForm({ onUploaded }) {
  const [form, setForm] = useState({ title: "", subject: "", chapter: "" });
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | uploading | done | error
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleFile(f) {
    if (!f) return;
    setFile(f);
    if (!form.title) update("title", f.name.replace(/\.[^/.]+$/, ""));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!file) {
      setError("Choose a PDF, Word, or text file to upload.");
      return;
    }
    setError("");
    setStatus("uploading");

    const body = new FormData();
    body.append("title", form.title);
    body.append("subject", form.subject);
    body.append("chapter", form.chapter);
    body.append("file", file);

    try {
      const note = await api.uploadNote(body);
      setStatus("done");
      setForm({ title: "", subject: form.subject, chapter: "" });
      setFile(null);
      onUploaded?.(note);
      setTimeout(() => setStatus("idle"), 2500);
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-card border border-ink-200/40 p-6">
      <h2 className="font-display text-xl text-ink-950 mb-1">Upload lecture notes</h2>
      <p className="text-sm text-ink-600 mb-6">
        Accepted formats: PDF, Word (.docx), or plain text. Notes are indexed
        automatically so the AI tutor can answer questions from them.
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors mb-6 ${
          dragOver ? "border-gold-500 bg-gold-500/5" : "border-ink-200 hover:border-ink-300"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        {file ? (
          <div className="flex flex-col items-center gap-2 text-ink-800">
            <FileText className="w-8 h-8 text-gold-600" />
            <span className="text-sm font-medium">{file.name}</span>
            <span className="text-xs text-ink-500">{(file.size / 1024).toFixed(0)} KB — click to change</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-ink-500">
            <UploadCloud className="w-8 h-8" />
            <span className="text-sm">Drag a file here, or click to browse</span>
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Note title</label>
          <input
            required
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Newton's Laws of Motion"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Subject</label>
          <input
            required
            value={form.subject}
            onChange={(e) => update("subject", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Physics"
          />
        </div>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-ink-800 mb-1.5">Chapter (optional)</label>
        <input
          value={form.chapter}
          onChange={(e) => update("chapter", e.target.value)}
          className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
          placeholder="Chapter 3 — Forces & Motion"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-4">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "uploading"}
        className="w-full flex items-center justify-center gap-2 bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
      >
        {status === "uploading" && <Loader2 className="w-4 h-4 animate-spin" />}
        {status === "done" && <CheckCircle2 className="w-4 h-4 text-sage-500" />}
        {status === "uploading"
          ? "Uploading..."
          : status === "done"
          ? "Uploaded — indexing in the background"
          : "Upload note"}
      </button>
    </form>
  );
}
```

### Step 28. `frontend/components/NoteCard.jsx`
Reusable note list item.

```jsx
"use client";

import { FileText, BadgeCheck, Loader2, Trash2 } from "lucide-react";

const FILE_LABELS = { pdf: "PDF", docx: "Word", txt: "Text" };

export default function NoteCard({ note, href, onDelete, showDelete }) {
  const content = (
    <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5 hover:border-gold-500/50 transition-colors group">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 w-9 h-9 rounded-lg bg-ink-950/5 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-ink-800" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base text-ink-950 truncate group-hover:text-gold-600 transition-colors">
              {note.title}
            </h3>
            <p className="text-xs text-ink-500 mt-0.5">
              {note.subject}
              {note.chapter ? ` · ${note.chapter}` : ""}
            </p>
          </div>
        </div>

        {showDelete && (
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete?.(note.id);
            }}
            className="text-ink-400 hover:text-red-600 transition-colors shrink-0"
            aria-label="Delete note"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 mt-4 text-xs font-mono">
        <span className="uppercase tracking-wide text-ink-500 bg-ink-100 rounded px-1.5 py-0.5">
          {FILE_LABELS[note.file_type] || note.file_type}
        </span>
        {note.is_indexed ? (
          <span className="flex items-center gap-1 text-sage-500">
            <BadgeCheck className="w-3.5 h-3.5" />
            AI-ready · {note.chunk_count} chunks
          </span>
        ) : (
          <span className="flex items-center gap-1 text-gold-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Indexing...
          </span>
        )}
      </div>
    </div>
  );

  if (!href) return content;

  return (
    <a href={href} className="block">
      {content}
    </a>
  );
}
```

### Step 29. `frontend/app/teacher/dashboard/page.jsx`
Teacher overview stats.

```jsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, ClipboardList, BadgeCheck, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";

export default function TeacherDashboard() {
  const [notes, setNotes] = useState([]);
  const [assignments, setAssignments] = useState([]);

  useEffect(() => {
    api.listNotes().then(setNotes).catch(() => {});
    api.listAssignments().then(setAssignments).catch(() => {});
  }, []);

  const indexedCount = notes.filter((n) => n.is_indexed).length;
  const subjects = new Set(notes.map((n) => n.subject)).size;

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Welcome back</h1>
      <p className="text-ink-600 mb-8">Here's how your study hub is looking today.</p>

      <div className="grid sm:grid-cols-3 gap-4 mb-10">
        <StatCard icon={FileText} label="Notes uploaded" value={notes.length} />
        <StatCard icon={BadgeCheck} label="Ready for the AI tutor" value={indexedCount} accent="sage" />
        <StatCard icon={ClipboardList} label="Open assignments" value={assignments.length} />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg text-ink-950">Recent notes</h2>
            <Link href="/teacher/notes" className="text-sm text-gold-600 flex items-center gap-1 hover:underline">
              Manage <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {notes.length === 0 ? (
            <p className="text-sm text-ink-500">No notes yet — upload your first one to get started.</p>
          ) : (
            <ul className="space-y-3">
              {notes.slice(0, 5).map((n) => (
                <li key={n.id} className="flex items-center justify-between text-sm">
                  <span className="text-ink-800 truncate">{n.title}</span>
                  <span className="text-ink-500 font-mono text-xs">{n.subject}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg text-ink-950">Upcoming deadlines</h2>
            <Link href="/teacher/assignments" className="text-sm text-gold-600 flex items-center gap-1 hover:underline">
              Manage <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {assignments.length === 0 ? (
            <p className="text-sm text-ink-500">No assignments posted yet.</p>
          ) : (
            <ul className="space-y-3">
              {assignments.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center justify-between text-sm">
                  <span className="text-ink-800 truncate">{a.title}</span>
                  <span className="text-ink-500 font-mono text-xs">
                    {new Date(a.due_date).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5 flex items-center gap-4">
      <div
        className={`w-11 h-11 rounded-lg flex items-center justify-center ${
          accent === "sage" ? "bg-sage-500/10 text-sage-500" : "bg-gold-500/10 text-gold-600"
        }`}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="font-display text-2xl text-ink-950 leading-none">{value}</p>
        <p className="text-xs text-ink-500 mt-1">{label}</p>
      </div>
    </div>
  );
}
```

### Step 30. `frontend/app/teacher/notes/page.jsx`
Upload panel + note list.

```jsx
"use client";

import { useEffect, useState } from "react";
import UploadForm from "@/components/UploadForm";
import NoteCard from "@/components/NoteCard";
import { api } from "@/lib/api";

export default function TeacherNotesPage() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);

  function refresh() {
    api.listNotes().then(setNotes).finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
    // Poll briefly so "Indexing..." flips to "AI-ready" without a manual refresh
    const interval = setInterval(refresh, 4000);
    return () => clearInterval(interval);
  }, []);

  async function handleDelete(id) {
    if (!confirm("Delete this note? This can't be undone.")) return;
    await api.deleteNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Notes</h1>
      <p className="text-ink-600 mb-8">Upload lecture notes for students to study from and ask the AI tutor about.</p>

      <div className="grid lg:grid-cols-[380px,1fr] gap-8 items-start">
        <UploadForm onUploaded={(note) => setNotes((prev) => [note, ...prev])} />

        <div>
          <h2 className="font-display text-lg text-ink-950 mb-4">
            All notes {!loading && <span className="text-ink-500 text-sm font-body">({notes.length})</span>}
          </h2>
          {loading ? (
            <p className="text-sm text-ink-500">Loading...</p>
          ) : notes.length === 0 ? (
            <p className="text-sm text-ink-500">Nothing uploaded yet.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {notes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  href={`/teacher/notes/${note.id}`}
                  showDelete
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

### Step 31. `frontend/app/teacher/notes/[id]/page.jsx`
Teacher note viewer + AI chat + delete.

```jsx
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, FileText, Trash2, BadgeCheck, Loader2 } from "lucide-react";
import ChatBox from "@/components/ChatBox";
import { api } from "@/lib/api";

export default function TeacherNoteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getNote(id)
      .then(setNote)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleDelete() {
    if (!confirm("Delete this note? This can't be undone.")) return;
    await api.deleteNote(id);
    router.push("/teacher/notes");
  }

  if (loading) return <p className="text-sm text-ink-500">Loading note...</p>;
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!note) return null;

  return (
    <div>
      <button
        onClick={() => router.push("/teacher/notes")}
        className="flex items-center gap-1 text-sm text-ink-600 hover:text-gold-600 mb-6 transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to Notes
      </button>

      <div className="flex items-start justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-ink-950/5 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-ink-800" />
          </div>
          <div>
            <h1 className="font-display text-2xl text-ink-950">{note.title}</h1>
            <p className="text-sm text-ink-500 flex items-center gap-2">
              {note.subject}
              {note.chapter ? ` · ${note.chapter}` : ""}
              {note.is_indexed ? (
                <span className="flex items-center gap-1 text-sage-500 text-xs font-mono">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  AI-ready
                </span>
              ) : (
                <span className="flex items-center gap-1 text-gold-600 text-xs font-mono">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Indexing...
                </span>
              )}
            </p>
          </div>
        </div>

        <button
          onClick={handleDelete}
          className="flex items-center gap-1.5 text-sm text-ink-500 hover:text-red-600 transition-colors shrink-0"
        >
          <Trash2 className="w-4 h-4" />
          Delete
        </button>
      </div>

      <div className="grid lg:grid-cols-[1fr,420px] gap-6 items-start">
        {/* Notes viewer */}
        <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-8 ruled-paper max-h-[70vh] overflow-y-auto">
          {note.is_indexed ? (
            <p className="whitespace-pre-wrap text-sm leading-8 text-ink-800 font-body">
              {note.extracted_text}
            </p>
          ) : (
            <p className="text-sm text-ink-500">
              Still processing this file — the preview and AI tutor will be
              ready in a moment.
            </p>
          )}
        </div>

        {/* AI tutor chat — same RAG assistant students use, so a teacher can
            sanity-check what the AI will say before students start asking */}
        <ChatBox noteId={note.id} noteTitle={note.title} />
      </div>
    </div>
  );
}
```

### Step 32. `frontend/components/AssignmentForm.jsx`
Post-a-homework form.

```jsx
"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";

export default function AssignmentForm({ onCreated }) {
  const [form, setForm] = useState({ title: "", subject: "", description: "", due_date: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const assignment = await api.createAssignment({
        ...form,
        due_date: new Date(form.due_date).toISOString(),
      });
      onCreated?.(assignment);
      setForm({ title: "", subject: "", description: "", due_date: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-card border border-ink-200/40 p-6">
      <h2 className="font-display text-xl text-ink-950 mb-6">Post an assignment</h2>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Title</label>
          <input
            required
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Problem Set 4: Kinematics"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Subject</label>
          <input
            required
            value={form.subject}
            onChange={(e) => update("subject", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Physics"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Instructions</label>
          <textarea
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none resize-none"
            placeholder="Solve questions 1–12 at the end of Chapter 3."
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Due date</label>
          <input
            required
            type="datetime-local"
            value={form.due_date}
            onChange={(e) => update("due_date", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
          />
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitting ? "Posting..." : "Post assignment"}
        </button>
      </div>
    </form>
  );
}
```

### Step 33. `frontend/app/teacher/assignments/page.jsx`
Assignment manager.

```jsx
"use client";

import { useEffect, useState } from "react";
import { Trash2, Clock } from "lucide-react";
import AssignmentForm from "@/components/AssignmentForm";
import { api } from "@/lib/api";

export default function TeacherAssignmentsPage() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listAssignments().then(setAssignments).finally(() => setLoading(false));
  }, []);

  async function handleDelete(id) {
    if (!confirm("Delete this assignment?")) return;
    await api.deleteAssignment(id);
    setAssignments((prev) => prev.filter((a) => a.id !== id));
  }

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Assignments</h1>
      <p className="text-ink-600 mb-8">Post homework with deadlines for your students.</p>

      <div className="grid lg:grid-cols-[380px,1fr] gap-8 items-start">
        <AssignmentForm onCreated={(a) => setAssignments((prev) => [a, ...prev])} />

        <div>
          <h2 className="font-display text-lg text-ink-950 mb-4">
            All assignments {!loading && <span className="text-ink-500 text-sm font-body">({assignments.length})</span>}
          </h2>

          {loading ? (
            <p className="text-sm text-ink-500">Loading...</p>
          ) : assignments.length === 0 ? (
            <p className="text-sm text-ink-500">Nothing posted yet.</p>
          ) : (
            <div className="space-y-3">
              {assignments.map((a) => (
                <div
                  key={a.id}
                  className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <h3 className="font-display text-base text-ink-950">{a.title}</h3>
                    <p className="text-xs text-ink-500 mt-0.5">{a.subject}</p>
                    {a.description && <p className="text-sm text-ink-700 mt-2">{a.description}</p>}
                    <p className="flex items-center gap-1.5 text-xs font-mono text-gold-600 mt-3">
                      <Clock className="w-3.5 h-3.5" />
                      Due {new Date(a.due_date).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDelete(a.id)}
                    className="text-ink-400 hover:text-red-600 transition-colors shrink-0"
                    aria-label="Delete assignment"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

### Step 34. `frontend/app/student/layout.jsx`
Student auth guard + nav.

```jsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import { getSession } from "@/lib/api";

const LINKS = [
  { href: "/student/notes", label: "Study Hub" },
  { href: "/student/assignments", label: "Assignments" },
];

export default function StudentLayout({ children }) {
  const router = useRouter();
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    const s = getSession();
    if (!s || s.user.role !== "student") {
      router.push("/");
      return;
    }
    setSession(s);
  }, [router]);

  if (!session) return null;

  return (
    <div className="min-h-screen bg-parchment-100">
      <Navbar role="student" userName={session.user.name} links={LINKS} />
      <main className="max-w-6xl mx-auto px-6 py-10">{children}</main>
    </div>
  );
}
```

### Step 35. `frontend/app/student/notes/page.jsx`
Study Hub: search/filter notes.

```jsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import NoteCard from "@/components/NoteCard";
import { api } from "@/lib/api";

export default function StudentNotesPage() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");

  useEffect(() => {
    api.listNotes().then(setNotes).finally(() => setLoading(false));
  }, []);

  const subjects = useMemo(() => ["all", ...new Set(notes.map((n) => n.subject))], [notes]);

  const filtered = notes.filter((n) => {
    const matchesSubject = subjectFilter === "all" || n.subject === subjectFilter;
    const matchesQuery =
      !query ||
      n.title.toLowerCase().includes(query.toLowerCase()) ||
      n.chapter?.toLowerCase().includes(query.toLowerCase());
    return matchesSubject && matchesQuery;
  });

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Study Hub</h1>
      <p className="text-ink-600 mb-8">Browse your teacher's notes, or open one to ask the AI tutor about it.</p>

      <div className="flex flex-col sm:flex-row gap-3 mb-8">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes by title or chapter..."
            className="w-full rounded-lg border border-ink-200 bg-white pl-10 pr-3.5 py-2.5 text-sm focus-ring outline-none"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="rounded-lg border border-ink-200 bg-white px-3.5 py-2.5 text-sm focus-ring outline-none"
        >
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s === "all" ? "All subjects" : s}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-ink-500">Loading notes...</p>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-ink-500">No notes match yet — try a different search or subject.</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((note) => (
            <NoteCard key={note.id} note={note} href={`/student/notes/${note.id}`} />
          ))}
        </div>
      )}
    </div>
  );
}
```

### Step 36. `frontend/components/ChatBox.jsx`
The AI tutor chat widget (RAG-backed).

```jsx
"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, Loader2, BookOpenCheck, HelpCircle } from "lucide-react";
import { api } from "@/lib/api";

/**
 * Chat widget bound to a single note (noteId) or a whole subject (subject).
 * Pass exactly one of the two.
 */
export default function ChatBox({ noteId, subject, noteTitle }) {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content: `Ask me anything about "${noteTitle || subject}". I'll answer strictly from the uploaded notes.`,
      sources: [],
      used_context: true,
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function handleSend(e) {
    e.preventDefault();
    const question = input.trim();
    if (!question || loading) return;

    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setInput("");
    setLoading(true);

    try {
      const res = await api.askTutor({ question, note_id: noteId, subject: noteId ? undefined : subject });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.answer, sources: res.sources, used_context: res.used_context },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Something went wrong: ${err.message}`, sources: [], used_context: false },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-ink-200/40 shadow-card flex flex-col h-[560px]">
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-ink-100">
        <div className="w-8 h-8 rounded-full bg-gold-500/15 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-gold-600" />
        </div>
        <div>
          <p className="text-sm font-medium text-ink-950">AI Teaching Assistant</p>
          <p className="text-xs text-ink-500">Answers only from your teacher's notes</p>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.map((m, i) => (
          <ChatBubble key={i} message={m} />
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-ink-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Reading through the notes...
          </div>
        )}
      </div>

      <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-ink-100 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about this note..."
          className="flex-1 rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-ink-950 hover:bg-ink-900 text-white disabled:opacity-40 transition-colors shrink-0"
          aria-label="Send"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

function ChatBubble({ message }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] ${isUser ? "order-2" : ""}`}>
        <div
          className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
            isUser
              ? "bg-ink-950 text-white rounded-br-sm"
              : "bg-parchment-200 text-ink-900 rounded-bl-sm"
          }`}
        >
          {message.content}
        </div>

        {!isUser && message.sources?.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {message.sources.map((s, i) => (
              <span
                key={i}
                title={s.snippet}
                className="flex items-center gap-1 text-[11px] font-mono text-sage-500 bg-sage-500/10 rounded px-1.5 py-0.5"
              >
                <BookOpenCheck className="w-3 h-3" />
                {s.note_title}
              </span>
            ))}
          </div>
        )}

        {!isUser && !message.used_context && message.sources?.length === 0 && (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-400">
            <HelpCircle className="w-3 h-3" />
            Not found in uploaded notes
          </div>
        )}
      </div>
    </div>
  );
}
```

### Step 37. `frontend/app/student/notes/[id]/page.jsx`
Student note viewer + AI chat.

```jsx
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, FileText } from "lucide-react";
import ChatBox from "@/components/ChatBox";
import { api } from "@/lib/api";

export default function NoteDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [note, setNote] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getNote(id)
      .then(setNote)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <p className="text-sm text-ink-500">Loading note...</p>;
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!note) return null;

  return (
    <div>
      <button
        onClick={() => router.push("/student/notes")}
        className="flex items-center gap-1 text-sm text-ink-600 hover:text-gold-600 mb-6 transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to Study Hub
      </button>

      <div className="flex items-center gap-3 mb-8">
        <div className="w-11 h-11 rounded-lg bg-ink-950/5 flex items-center justify-center">
          <FileText className="w-5 h-5 text-ink-800" />
        </div>
        <div>
          <h1 className="font-display text-2xl text-ink-950">{note.title}</h1>
          <p className="text-sm text-ink-500">
            {note.subject}
            {note.chapter ? ` · ${note.chapter}` : ""}
          </p>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr,420px] gap-6 items-start">
        {/* Notes viewer */}
        <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-8 ruled-paper max-h-[70vh] overflow-y-auto">
          {note.is_indexed ? (
            <p className="whitespace-pre-wrap text-sm leading-8 text-ink-800 font-body">
              {note.extracted_text}
            </p>
          ) : (
            <p className="text-sm text-ink-500">
              This note is still being processed. Check back in a moment — the AI
              tutor will be ready once indexing finishes.
            </p>
          )}
        </div>

        {/* AI tutor chat, scoped to this specific note */}
        <ChatBox noteId={note.id} noteTitle={note.title} />
      </div>
    </div>
  );
}
```

### Step 38. `frontend/app/student/assignments/page.jsx`
Student assignment list.

```jsx
"use client";

import { useEffect, useState } from "react";
import { Clock, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";

function isOverdue(dateStr) {
  return new Date(dateStr).getTime() < Date.now();
}

export default function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listAssignments().then(setAssignments).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Assignments</h1>
      <p className="text-ink-600 mb-8">Homework posted by your teacher, sorted by deadline.</p>

      {loading ? (
        <p className="text-sm text-ink-500">Loading...</p>
      ) : assignments.length === 0 ? (
        <p className="text-sm text-ink-500">No assignments posted yet.</p>
      ) : (
        <div className="space-y-3 max-w-2xl">
          {assignments.map((a) => {
            const overdue = isOverdue(a.due_date);
            return (
              <div key={a.id} className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base text-ink-950">{a.title}</h3>
                    <p className="text-xs text-ink-500 mt-0.5">{a.subject}</p>
                  </div>
                  {overdue && (
                    <span className="flex items-center gap-1 text-xs text-red-600 bg-red-50 rounded px-2 py-1 shrink-0">
                      <AlertCircle className="w-3 h-3" />
                      Past due
                    </span>
                  )}
                </div>
                {a.description && <p className="text-sm text-ink-700 mt-3">{a.description}</p>}
                <p
                  className={`flex items-center gap-1.5 text-xs font-mono mt-3 ${
                    overdue ? "text-red-600" : "text-gold-600"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Due {new Date(a.due_date).toLocaleString()}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
```

### Install & run the frontend

```bash
npm install
cp .env.local.example .env.local
npm run dev
# visit http://localhost:3000
```

## Part 3 — Try it end to end

1. Register a **teacher** account.
2. Go to **Notes** → upload a PDF/DOCX/TXT. Wait for the badge to flip from "Indexing..." to "AI-ready".
3. Open the note → ask the AI tutor a question in the chat panel (teachers can do this too, to preview answers).
4. Post an **assignment** with a deadline.
5. Register a **student** account (or use an incognito window) → open **Study Hub** → open the same note → ask questions. Answers cite the source note as a chip under the reply, and the assistant explicitly refuses to answer anything not covered in the uploaded notes.

## Architecture notes ("other required things")

- **Everything lives in the database** — `users`, `notes`, `note_chunks` (the RAG index: chunk text + embeddings), `assignments`, and `chat_messages` all sit in one SQLAlchemy-managed DB (SQLite by default, swap `DATABASE_URL` for Postgres with zero code changes). Only the raw uploaded file stays on disk in `uploads/`.
- **Retrieval is hybrid + reranked**: dense embeddings (`sentence-transformers`) catch paraphrases, BM25 (`rank_bm25`) catches exact keywords/numbers, Reciprocal Rank Fusion merges the two rankings, and a cross-encoder (`cross-encoder/ms-marco-MiniLM-L-6-v2`) does the final re-scoring — see `services/rag.py` for the full walkthrough in comments.
- **Auth**: JWT bearer tokens, bcrypt-hashed passwords, `require_teacher` dependency gates upload/assignment/delete endpoints.
- **LLM provider is swappable**: `LLM_PROVIDER=groq` (cloud, fast) or `LLM_PROVIDER=ollama` (local, offline) in `.env` — `rag.py` branches on it, nothing else changes.
- **CORS**: `main.py` only allows `http://localhost:3000` by default — update `allow_origins` if you deploy the frontend elsewhere.
