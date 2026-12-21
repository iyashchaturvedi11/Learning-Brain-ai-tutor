from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, ConfigDict

from app.models import Role, Visibility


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
    is_verified: bool


class StudentOut(BaseModel):
    """Slim user shape used in student pickers / activity lists (no role/created_at noise)."""
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# ---------- Email verification (OTP) ----------

class RegisterResponse(BaseModel):
    message: str
    email: EmailStr


class VerifyEmailRequest(BaseModel):
    email: EmailStr
    code: str


class ResendOtpRequest(BaseModel):
    email: EmailStr


class MessageResponse(BaseModel):
    message: str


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
    visibility: Visibility
    created_at: datetime


class NoteDetailOut(NoteOut):
    extracted_text: Optional[str] = None


# ---------- Note access control ----------

class NoteAccessUpdate(BaseModel):
    visibility: Visibility
    student_ids: List[int] = []  # only used when visibility == "restricted"


class NoteAccessOut(BaseModel):
    visibility: Visibility
    allowed_students: List[StudentOut]


# ---------- Note activity (who has actually viewed/asked) ----------

class NoteActivityEntry(BaseModel):
    student: StudentOut
    first_viewed_at: Optional[datetime] = None
    last_viewed_at: Optional[datetime] = None
    view_count: int = 0
    chat_count: int = 0


class NoteActivityOut(BaseModel):
    entries: List[NoteActivityEntry]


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
