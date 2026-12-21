import enum
from datetime import datetime

from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Enum, Boolean, Float,
    UniqueConstraint
)
from sqlalchemy.orm import relationship

from app.database import Base


class Role(str, enum.Enum):
    teacher = "teacher"
    student = "student"


class Visibility(str, enum.Enum):
    all_students = "all"          # every student account can view this note
    restricted = "restricted"     # only students in NoteAccess can view it


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(Enum(Role), default=Role.student, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    notes = relationship("Note", back_populates="uploader")
    assignments = relationship("Assignment", back_populates="creator")


class EmailOTP(Base):
    """A verification code sent to a user's email during signup.

    Stores a hash of the code (not the code itself) — same rationale as
    password hashing: no reason to keep a readable copy around, even
    short-lived. `attempts` caps brute-force guessing of the 6-digit code.
    """
    __tablename__ = "email_otps"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    code_hash = Column(String(64), nullable=False)
    expires_at = Column(DateTime, nullable=False)
    attempts = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)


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
    visibility = Column(Enum(Visibility), default=Visibility.all_students, nullable=False)
    uploaded_by = Column(Integer, ForeignKey("users.id"))
    created_at = Column(DateTime, default=datetime.utcnow)

    uploader = relationship("User", back_populates="notes")
    chat_messages = relationship("ChatMessage", back_populates="note")
    chunks = relationship("NoteChunk", back_populates="note", cascade="all, delete-orphan")
    allowed_students = relationship("NoteAccess", back_populates="note", cascade="all, delete-orphan")
    access_logs = relationship("NoteAccessLog", back_populates="note", cascade="all, delete-orphan")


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


class NoteAccess(Base):
    """Allow-list entry: this student may view this note when the note's
    visibility is 'restricted'. Irrelevant (and unused) when visibility is
    'all' — every student can already see it in that case."""
    __tablename__ = "note_access"
    __table_args__ = (UniqueConstraint("note_id", "student_id", name="uq_note_student_access"),)

    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(Integer, ForeignKey("notes.id", ondelete="CASCADE"), index=True, nullable=False)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    granted_at = Column(DateTime, default=datetime.utcnow)

    note = relationship("Note", back_populates="allowed_students")


class NoteAccessLog(Base):
    """Tracks that a student actually opened a note — distinct from being
    *allowed* to (NoteAccess). This is what powers the teacher-facing
    'who has actually viewed/used this note' activity view."""
    __tablename__ = "note_access_logs"
    __table_args__ = (UniqueConstraint("note_id", "student_id", name="uq_note_student_log"),)

    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(Integer, ForeignKey("notes.id", ondelete="CASCADE"), index=True, nullable=False)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    first_viewed_at = Column(DateTime, default=datetime.utcnow)
    last_viewed_at = Column(DateTime, default=datetime.utcnow)
    view_count = Column(Integer, default=1)

    note = relationship("Note", back_populates="access_logs")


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
