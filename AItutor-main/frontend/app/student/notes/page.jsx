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
