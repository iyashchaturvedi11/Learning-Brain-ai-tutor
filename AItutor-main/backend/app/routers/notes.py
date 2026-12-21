import os
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks
from sqlalchemy import or_, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Note, User, Role, Visibility, NoteAccess, NoteAccessLog, ChatMessage
from app.schemas import (
    NoteOut, NoteDetailOut, NoteAccessUpdate, NoteAccessOut,
    NoteActivityOut, NoteActivityEntry, StudentOut,
)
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

    if user.role == Role.student:
        allowed_note_ids = db.query(NoteAccess.note_id).filter(NoteAccess.student_id == user.id)
        # Students see notes that are open to everyone, OR notes they're
        # explicitly allow-listed for.
        query = query.filter(or_(Note.visibility == Visibility.all_students, Note.id.in_(allowed_note_ids)))

    return query.order_by(Note.created_at.desc()).all()


def _log_note_view(db: Session, note_id: int, student_id: int):
    """Upsert an activity-log row: first view creates it, later views bump the counter."""
    log = (
        db.query(NoteAccessLog)
        .filter(NoteAccessLog.note_id == note_id, NoteAccessLog.student_id == student_id)
        .first()
    )
    now = datetime.utcnow()
    if log:
        log.last_viewed_at = now
        log.view_count += 1
    else:
        db.add(NoteAccessLog(note_id=note_id, student_id=student_id, first_viewed_at=now, last_viewed_at=now, view_count=1))
    db.commit()


@router.get("/{note_id}", response_model=NoteDetailOut)
def get_note(note_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    if user.role == Role.student:
        if note.visibility == Visibility.restricted:
            has_access = (
                db.query(NoteAccess)
                .filter(NoteAccess.note_id == note_id, NoteAccess.student_id == user.id)
                .first()
            )
            if not has_access:
                raise HTTPException(
                    status_code=403,
                    detail="You don't have access to this note. Ask your teacher to add you.",
                )
        _log_note_view(db, note_id, user.id)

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


@router.get("/{note_id}/access", response_model=NoteAccessOut)
def get_note_access(note_id: int, db: Session = Depends(get_db), teacher: User = Depends(require_teacher)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    allowed = (
        db.query(User)
        .join(NoteAccess, NoteAccess.student_id == User.id)
        .filter(NoteAccess.note_id == note_id)
        .order_by(User.name)
        .all()
    )
    return NoteAccessOut(visibility=note.visibility, allowed_students=allowed)


@router.put("/{note_id}/access", response_model=NoteAccessOut)
def update_note_access(
    note_id: int,
    payload: NoteAccessUpdate,
    db: Session = Depends(get_db),
    teacher: User = Depends(require_teacher),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    note.visibility = payload.visibility

    # Replace the allow-list wholesale — simplest correct behavior for a
    # "set who can see this" form; avoids diffing add/remove sets client-side.
    db.query(NoteAccess).filter(NoteAccess.note_id == note_id).delete()
    if payload.visibility == Visibility.restricted:
        for student_id in set(payload.student_ids):
            db.add(NoteAccess(note_id=note_id, student_id=student_id))

    db.commit()

    allowed = (
        db.query(User)
        .join(NoteAccess, NoteAccess.student_id == User.id)
        .filter(NoteAccess.note_id == note_id)
        .order_by(User.name)
        .all()
        if payload.visibility == Visibility.restricted
        else []
    )
    return NoteAccessOut(visibility=note.visibility, allowed_students=allowed)


@router.get("/{note_id}/activity", response_model=NoteActivityOut)
def get_note_activity(note_id: int, db: Session = Depends(get_db), teacher: User = Depends(require_teacher)):
    """Who has actually opened this note and/or asked the AI tutor about it —
    as opposed to /access, which is who's merely *allowed* to."""
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    logs = db.query(NoteAccessLog).filter(NoteAccessLog.note_id == note_id).all()
    chat_counts = dict(
        db.query(ChatMessage.student_id, func.count(ChatMessage.id))
        .filter(ChatMessage.note_id == note_id)
        .group_by(ChatMessage.student_id)
        .all()
    )

    student_ids = {log.student_id for log in logs} | set(chat_counts.keys())
    if not student_ids:
        return NoteActivityOut(entries=[])

    students_by_id = {s.id: s for s in db.query(User).filter(User.id.in_(student_ids)).all()}
    logs_by_student = {log.student_id: log for log in logs}

    entries = [
        NoteActivityEntry(
            student=students_by_id[sid],
            first_viewed_at=logs_by_student[sid].first_viewed_at if sid in logs_by_student else None,
            last_viewed_at=logs_by_student[sid].last_viewed_at if sid in logs_by_student else None,
            view_count=logs_by_student[sid].view_count if sid in logs_by_student else 0,
            chat_count=chat_counts.get(sid, 0),
        )
        for sid in student_ids
        if sid in students_by_id
    ]
    entries.sort(key=lambda e: e.last_viewed_at or datetime.min, reverse=True)
    return NoteActivityOut(entries=entries)
