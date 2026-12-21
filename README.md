# Learnings Brain TutorAI — Notes, Assignments & a Llama RAG Teaching Assistant

A full-stack tutoring platform: a teacher uploads lecture notes and posts
assignments; students browse those notes and ask an AI tutor questions that
are answered *only* from the uploaded material, via Retrieval-Augmented
Generation over a Llama model (Groq API or local Ollama).

## Project structure

```
tutorai/
├── backend/                     FastAPI service
│   ├── app/
│   │   ├── main.py               App entrypoint, CORS, router wiring
│   │   ├── config.py             Env-driven settings (pydantic-settings)
│   │   ├── database.py           SQLAlchemy engine/session
│   │   ├── models.py              User, Note, Assignment, ChatMessage
│   │   ├── schemas.py             Pydantic request/response models
│   │   ├── auth.py                JWT auth, password hashing, role guards
│   │   ├── routers/
│   │   │   ├── auth_routes.py     /auth/register, /auth/login
│   │   │   ├── notes.py           /notes upload, list, get, delete
│   │   │   ├── assignments.py     /assignments CRUD
│   │   │   └── chat.py            /chat — the RAG Q&A endpoint
│   │   └── services/
│   │       ├── extraction.py      PDF/DOCX/TXT -> plain text
│   │       └── rag.py             Hybrid retrieval (dense+BM25), rerank, LLM call
│   ├── uploads/                   Uploaded source files land here
│   ├── requirements.txt
│   └── .env.example
│
└── frontend/                     Next.js 14 (App Router) + Tailwind
    ├── app/
    │   ├── page.jsx               Login / register
    │   ├── teacher/
    │   │   ├── layout.jsx          Auth guard + navbar (teacher)
    │   │   ├── dashboard/page.jsx  Overview stats
    │   │   ├── notes/page.jsx      Upload portal + note list
    │   │   └── assignments/page.jsx Assignment manager
    │   └── student/
    │       ├── layout.jsx          Auth guard + navbar (student)
    │       ├── notes/page.jsx      Study Hub (search/filter notes)
    │       ├── notes/[id]/page.jsx Note viewer + AI tutor chat
    │       └── assignments/page.jsx Assignment list
    ├── components/
    │   ├── UploadForm.jsx          Drag-and-drop note upload
    │   ├── NoteCard.jsx
    │   ├── AssignmentForm.jsx
    │   ├── ChatBox.jsx             The RAG chat widget
    │   └── Navbar.jsx
    └── lib/api.js                 Fetch wrapper + JWT session helpers
```

## How the RAG pipeline works (`backend/app/services/rag.py`)

1. **Upload** — teacher POSTs a file to `/notes`. It's saved to `uploads/`
   and a `Note` row is created immediately (so the UI responds instantly).
2. **Extraction** — a FastAPI background task pulls text out of the PDF
   (`pdfplumber`), DOCX (`python-docx`), or plain text file.
3. **Chunking** — the text is split into ~800-character overlapping chunks
   (`chunk_text`), so retrieval can return focused excerpts instead of whole
   documents.
4. **Embedding & storage** — each chunk is embedded with a local
   `sentence-transformers` model (`all-MiniLM-L6-v2`, CPU, no external API)
   and written straight into the **`note_chunks` database table** — content
   + embedding live alongside notes, users, assignments, and chat history
   in the same database. No sidecar files, and deleting a note cascades to
   its chunks automatically.
5. **Hybrid retrieval** — when a student asks a question, two independent
   searches run over the note's chunks:
   - **Dense**: cosine similarity between the question's embedding and
     every chunk's embedding — good at semantic/paraphrased matches.
   - **Sparse (BM25)**: classic keyword search via `rank_bm25` — good at
     exact terms and numbers a paraphrase might miss (e.g. "24 months").

   The two ranked lists are combined with **Reciprocal Rank Fusion (RRF)**,
   which is robust to the fact that cosine similarity and BM25 scores live
   on completely different scales — it only uses rank position, not raw
   scores. This produces a wider candidate pool (`HYBRID_CANDIDATE_K`,
   default 20) than either method alone would confidently return.
6. **Reranking** — a cross-encoder (`cross-encoder/ms-marco-MiniLM-L-6-v2`)
   reads the question *together with* each candidate chunk — rather than
   comparing two independently-computed vectors — and re-scores them. This
   is the single biggest accuracy lever in the pipeline: it catches cases
   where a dense/sparse match is topically close but not actually the best
   answer. The final top-k (`TOP_K`, default 4) come from this rerank step,
   and their scores are what `RELEVANCE_THRESHOLD` in `chat.py` checks
   before deciding whether to even call the LLM.
7. **Prompt construction** — the top-k reranked chunks are assembled into a
   system directive that pins the model to teacher-provided context only:
   > "Answer the student's question ONLY using the provided context... If
   > the answer is not contained in the context, politely say that you can
   > only answer based on the uploaded notes..."
8. **Generation** — the prompt is sent to whichever backend `LLM_PROVIDER`
   is configured to in `.env`:
   - `groq` — cloud-hosted Llama (fast, e.g. `llama-3.3-70b-versatile`)
   - `ollama` — a local Llama server (`ollama run llama3.1`), no API key
     needed, fully offline
9. **Response & logging** — the answer, its source chunks, and the top
   rerank score are returned to the frontend (rendered as citation chips)
   and also written to `chat_messages` (including `top_rerank_score`, kept
   even on "not found" answers) so you can tune `RELEVANCE_THRESHOLD` later
   using real question data instead of guessing.

### Everything that's now in the database

| Table           | Holds                                              |
|------------------|-----------------------------------------------------|
| `users`          | Teacher/student accounts, hashed passwords, roles   |
| `notes`          | Note metadata + full extracted text                 |
| `note_chunks`    | Chunked text + dense embeddings (the retrieval index) |
| `assignments`    | Homework, deadlines                                  |
| `chat_messages`  | Full Q&A history, `used_context`, `top_rerank_score` |

Only the original uploaded file (PDF/DOCX/TXT) stays on disk in `uploads/`
— everything the app reasons over lives in the database, so a normal
Postgres backup captures the whole system.

## Running it locally

### Backend

```bash
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# edit .env: set GROQ_API_KEY (or switch LLM_PROVIDER=ollama), JWT_SECRET_KEY
uvicorn app.main:app --reload --port 8000
```

The first request that embeds text will download the `all-MiniLM-L6-v2`
model (~90MB) from Hugging Face — this happens once and is cached locally.

API docs: http://localhost:8000/docs (interactive Swagger UI, generated
automatically by FastAPI).

### Frontend

```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

Visit http://localhost:3000. Register a **teacher** account, upload a note
(wait a few seconds for "AI-ready"), then register a **student** account
(or open an incognito window) and open the note to chat with the tutor.

### Using a local Llama model instead of Groq

Install [Ollama](https://ollama.com), pull a model, and point the backend
at it:

```bash
ollama pull llama3.1
```

```
# backend/.env
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1
```

No other code changes needed — `rag.py` already branches on `LLM_PROVIDER`.

## Email verification at signup

Registering no longer creates an immediately-usable account. Instead:

1. `POST /auth/register` creates the account as unverified and emails a
   6-digit code (`app/services/email.py`).
2. The person enters that code (`POST /auth/verify-email`); on success
   they're verified and logged in immediately.
3. `POST /auth/login` is blocked with a 403 until the account is verified.
4. `POST /auth/resend-otp` issues a new code if the first one expired or
   didn't arrive, rate-limited to one per `OTP_RESEND_COOLDOWN_SECONDS`.

**Why this actually catches fake addresses, not just malformed ones:**
`EmailStr` (via the `email-validator` package) only checks that an address
is well-*formed* — `abc123@gmail.com` passes that check fine, since it's
syntactically valid. Catching that it doesn't *exist* requires actually
attempting delivery. When SMTP is configured, `register`/`resend-otp` send
the code synchronously and, for providers that reject unknown recipients
at the protocol level (Gmail does, in many configurations), the resulting
`SMTPRecipientsRefused` is caught and turned into a "this email looks
invalid or unreachable" error — and if it was a brand-new signup, the
unusable account row is rolled back rather than left behind. This isn't
airtight (some mail servers accept-then-bounce asynchronously, which this
can't see), but it catches a large share of typos and made-up addresses
without needing a paid verification API.

**Local dev**: leave `SMTP_HOST` empty in `.env` and codes print straight
to the backend terminal instead of being emailed — the whole flow (including
the invalid-email rejection path) still works, since dev mode just skips
the "send," not the underlying account-state logic. For real emails, see
the Gmail App Password instructions in `.env.example`.

## Troubleshooting: "the AI tutor isn't answering"

The chat endpoint now fails loudly instead of silently, but here's what to
check, in order:

1. **Hit `GET /health`** (e.g. http://localhost:8000/health). It reports
   `llm_configured`. If that's `false`, your `GROQ_API_KEY` isn't set —
   add it to `backend/.env` and restart `uvicorn`.
2. **Read the actual chat bubble text.** A failed request now returns a
   specific message ("GROQ_API_KEY is not set...", "The AI model failed
   to respond: ...") instead of a generic error — the exact cause is
   printed right there in the UI.
3. **Check the note says "AI-ready", not "Indexing...".** Until a note
   finishes background extraction + embedding, there's nothing to
   retrieve from and the assistant will say so rather than answer.
4. **Groq-specific:** confirm the model name in `.env` (`GROQ_MODEL`) is
   still valid — Groq periodically retires older model names. Check
   https://console.groq.com/docs/models for current options.
5. **Ollama-specific:** confirm `ollama serve` is actually running and
   `ollama pull <model>` has finished, then re-check `OLLAMA_BASE_URL`.

## Teacher-side AI chat

Teachers can open any of their own notes (`/teacher/notes/[id]`) and use
the exact same RAG chat widget students see — handy for previewing what
the AI will tell students before they start asking, or for quickly
querying your own material. It's the same `/chat` endpoint and same
`ChatBox` component; only the page around it differs (it also shows a
Delete button).

## Notes on productionizing further

- **Database**: swap `DATABASE_URL` to a Postgres connection string; the
  SQLAlchemy models need no changes. Add Alembic migrations instead of
  `Base.metadata.create_all` for schema changes over time.
- **File storage**: swap the local `uploads/` directory for S3/GCS by
  changing the save/read calls in `routers/notes.py` — the rest of the
  pipeline (extraction, chunking, embeddings) is storage-agnostic.
- **Auth**: passwords are hashed with bcrypt and sessions use signed JWTs;
  for a real deployment, add refresh tokens, email verification, and
  rate-limit `/auth/login`.
- **Note access control**: each note has a `visibility` of `all` (every
  student account can see it — the default) or `restricted` (only students
  on that note's allow-list, managed via `note_access`). A teacher sets
  this from the note's detail page (**Access & Activity** panel) — pick
  "Restricted" and check off specific students, or leave it "All students".
  Enforcement happens server-side in `GET /notes` (filters the list) and
  `GET /notes/{id}` (403s a direct request from a student who isn't
  allow-listed), not just hidden in the UI.
- **Note activity log**: separately from *who can* see a note, `GET
  /notes/{id}/activity` (teacher-only) reports who actually *has* —
  first/last viewed timestamps and a view count from `note_access_logs`
  (logged automatically whenever a student opens the note), plus how many
  questions they've asked the AI tutor about it (from `chat_messages`).
  Same panel on the teacher note page shows both side by side.
- **Class-level enrollment**: this is still note-by-note, not organized
  into classes/sections. If you outgrow that, add a `Class` table and a
  `ClassEnrollment` join table, then have `note_access`/`assignments` key
  off `class_id` instead of individual `student_id`s — the access-check
  logic in `routers/notes.py` generalizes the same way (swap the `IN
  (allow-listed student ids)` subquery for one that goes through class
  membership).
- **Vector search at scale**: `note_chunks.embedding` is stored as JSON
  text so it works identically on SQLite (dev) and Postgres (prod) with
  zero setup. Once a deployment has tens of thousands of chunks, swap the
  column for Postgres's `pgvector` extension (`VECTOR(384)` for
  `all-MiniLM-L6-v2`) and replace the in-Python cosine similarity in
  `retrieve()` with an `ORDER BY embedding <=> query_vector` SQL query —
  the rest of the hybrid-search + rerank pipeline is unaffected.
- **BM25 at scale**: `rank_bm25` rebuilds its index in-memory per request,
  which is fine up to tens of thousands of chunks per note/subject scope.
  Beyond that, move sparse search to Postgres full-text search
  (`tsvector`/`ts_rank`) or a dedicated search engine (OpenSearch,
  Typesense) behind the same `retrieve()` signature.
