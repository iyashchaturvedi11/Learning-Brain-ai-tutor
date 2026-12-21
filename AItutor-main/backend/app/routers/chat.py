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
