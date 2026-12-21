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
