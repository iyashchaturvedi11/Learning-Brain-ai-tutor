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
