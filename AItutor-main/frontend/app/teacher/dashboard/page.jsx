"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, ClipboardList, BadgeCheck, ArrowRight } from "lucide-react";
import { api } from "@/lib/api";

export default function TeacherDashboard() {
  const [notes, setNotes] = useState([]);
  const [assignments, setAssignments] = useState([]);

  useEffect(() => {
    api.listNotes().then(setNotes).catch(() => {});
    api.listAssignments().then(setAssignments).catch(() => {});
  }, []);

  const indexedCount = notes.filter((n) => n.is_indexed).length;
  const subjects = new Set(notes.map((n) => n.subject)).size;

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Welcome back</h1>
      <p className="text-ink-600 mb-8">Here's how your study hub is looking today.</p>

      <div className="grid sm:grid-cols-3 gap-4 mb-10">
        <StatCard icon={FileText} label="Notes uploaded" value={notes.length} />
        <StatCard icon={BadgeCheck} label="Ready for the AI tutor" value={indexedCount} accent="sage" />
        <StatCard icon={ClipboardList} label="Open assignments" value={assignments.length} />
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg text-ink-950">Recent notes</h2>
            <Link href="/teacher/notes" className="text-sm text-gold-600 flex items-center gap-1 hover:underline">
              Manage <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {notes.length === 0 ? (
            <p className="text-sm text-ink-500">No notes yet — upload your first one to get started.</p>
          ) : (
            <ul className="space-y-3">
              {notes.slice(0, 5).map((n) => (
                <li key={n.id} className="flex items-center justify-between text-sm">
                  <span className="text-ink-800 truncate">{n.title}</span>
                  <span className="text-ink-500 font-mono text-xs">{n.subject}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg text-ink-950">Upcoming deadlines</h2>
            <Link href="/teacher/assignments" className="text-sm text-gold-600 flex items-center gap-1 hover:underline">
              Manage <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {assignments.length === 0 ? (
            <p className="text-sm text-ink-500">No assignments posted yet.</p>
          ) : (
            <ul className="space-y-3">
              {assignments.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center justify-between text-sm">
                  <span className="text-ink-800 truncate">{a.title}</span>
                  <span className="text-ink-500 font-mono text-xs">
                    {new Date(a.due_date).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5 flex items-center gap-4">
      <div
        className={`w-11 h-11 rounded-lg flex items-center justify-center ${
          accent === "sage" ? "bg-sage-500/10 text-sage-500" : "bg-gold-500/10 text-gold-600"
        }`}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="font-display text-2xl text-ink-950 leading-none">{value}</p>
        <p className="text-xs text-ink-500 mt-1">{label}</p>
      </div>
    </div>
  );
}
