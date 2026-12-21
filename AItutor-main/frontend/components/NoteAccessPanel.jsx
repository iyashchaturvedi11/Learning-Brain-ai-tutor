"use client";

import { useEffect, useState } from "react";
import { Users, Eye, MessageSquare, Loader2, Check } from "lucide-react";
import { api } from "@/lib/api";

export default function NoteAccessPanel({ noteId }) {
  const [students, setStudents] = useState([]);
  const [visibility, setVisibility] = useState("all");
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    Promise.all([api.listStudents(), api.getNoteAccess(noteId), api.getNoteActivity(noteId)])
      .then(([allStudents, access, activityRes]) => {
        setStudents(allStudents);
        setVisibility(access.visibility);
        setSelectedIds(new Set(access.allowed_students.map((s) => s.id)));
        setActivity(activityRes.entries);
      })
      .finally(() => setLoading(false));
  }, [noteId]);

  function toggleStudent(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    try {
      await api.updateNoteAccess(noteId, {
        visibility,
        student_ids: visibility === "restricted" ? Array.from(selectedIds) : [],
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6 flex items-center gap-2 text-sm text-ink-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading access settings...
      </div>
    );
  }

  return (
    <div className="grid md:grid-cols-2 gap-6">
      {/* Who CAN access */}
      <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6">
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-4 h-4 text-ink-800" />
          <h2 className="font-display text-lg text-ink-950">Who can access this note</h2>
        </div>

        <div className="flex rounded-lg bg-parchment-200 p-1 mb-4">
          <button
            onClick={() => setVisibility("all")}
            className={`flex-1 py-2 text-sm rounded-md transition-colors font-medium ${
              visibility === "all" ? "bg-white shadow-card text-ink-900" : "text-ink-600"
            }`}
          >
            All students
          </button>
          <button
            onClick={() => setVisibility("restricted")}
            className={`flex-1 py-2 text-sm rounded-md transition-colors font-medium ${
              visibility === "restricted" ? "bg-white shadow-card text-ink-900" : "text-ink-600"
            }`}
          >
            Restricted
          </button>
        </div>

        {visibility === "restricted" && (
          <div className="max-h-56 overflow-y-auto border border-ink-100 rounded-lg divide-y divide-ink-100 mb-4">
            {students.length === 0 ? (
              <p className="text-sm text-ink-500 p-4">No student accounts yet.</p>
            ) : (
              students.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-parchment-100"
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.has(s.id)}
                    onChange={() => toggleStudent(s.id)}
                    className="accent-gold-600 w-4 h-4"
                  />
                  <div className="min-w-0">
                    <p className="text-ink-900 truncate">{s.name}</p>
                    <p className="text-xs text-ink-500 truncate">{s.email}</p>
                  </div>
                </label>
              ))
            )}
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {saved && <Check className="w-4 h-4 text-sage-500" />}
          {saving ? "Saving..." : saved ? "Saved" : "Save access settings"}
        </button>
      </div>

      {/* Who HAS accessed */}
      <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6">
        <div className="flex items-center gap-2 mb-4">
          <Eye className="w-4 h-4 text-ink-800" />
          <h2 className="font-display text-lg text-ink-950">Activity</h2>
        </div>

        {activity.length === 0 ? (
          <p className="text-sm text-ink-500">No student has opened this note yet.</p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {activity.map((entry) => (
              <div
                key={entry.student.id}
                className="flex items-center justify-between gap-3 border border-ink-100 rounded-lg px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm text-ink-900 truncate">{entry.student.name}</p>
                  <p className="text-xs text-ink-500">
                    Last viewed {entry.last_viewed_at ? new Date(entry.last_viewed_at).toLocaleString() : "—"}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono text-ink-600 shrink-0">
                  <span className="flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    {entry.view_count}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageSquare className="w-3.5 h-3.5" />
                    {entry.chat_count}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
