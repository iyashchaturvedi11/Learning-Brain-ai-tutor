"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, FileText, Trash2, BadgeCheck, Loader2, Lock, Globe } from "lucide-react";
import ChatBox from "@/components/ChatBox";
import NoteAccessPanel from "@/components/NoteAccessPanel";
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
              {note.visibility === "restricted" ? (
                <span className="flex items-center gap-1 text-ink-500 text-xs font-mono">
                  <Lock className="w-3.5 h-3.5" />
                  Restricted
                </span>
              ) : (
                <span className="flex items-center gap-1 text-ink-500 text-xs font-mono">
                  <Globe className="w-3.5 h-3.5" />
                  All students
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

      <div className="mt-8">
        <h2 className="font-display text-xl text-ink-950 mb-4">Access &amp; Activity</h2>
        <NoteAccessPanel noteId={note.id} />
      </div>
    </div>
  );
}
