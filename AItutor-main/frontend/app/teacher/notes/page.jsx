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
