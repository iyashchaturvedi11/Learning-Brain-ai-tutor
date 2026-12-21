"use client";

import { useEffect, useState } from "react";
import { Trash2, Clock } from "lucide-react";
import AssignmentForm from "@/components/AssignmentForm";
import { api } from "@/lib/api";

export default function TeacherAssignmentsPage() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listAssignments().then(setAssignments).finally(() => setLoading(false));
  }, []);

  async function handleDelete(id) {
    if (!confirm("Delete this assignment?")) return;
    await api.deleteAssignment(id);
    setAssignments((prev) => prev.filter((a) => a.id !== id));
  }

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Assignments</h1>
      <p className="text-ink-600 mb-8">Post homework with deadlines for your students.</p>

      <div className="grid lg:grid-cols-[380px,1fr] gap-8 items-start">
        <AssignmentForm onCreated={(a) => setAssignments((prev) => [a, ...prev])} />

        <div>
          <h2 className="font-display text-lg text-ink-950 mb-4">
            All assignments {!loading && <span className="text-ink-500 text-sm font-body">({assignments.length})</span>}
          </h2>

          {loading ? (
            <p className="text-sm text-ink-500">Loading...</p>
          ) : assignments.length === 0 ? (
            <p className="text-sm text-ink-500">Nothing posted yet.</p>
          ) : (
            <div className="space-y-3">
              {assignments.map((a) => (
                <div
                  key={a.id}
                  className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <h3 className="font-display text-base text-ink-950">{a.title}</h3>
                    <p className="text-xs text-ink-500 mt-0.5">{a.subject}</p>
                    {a.description && <p className="text-sm text-ink-700 mt-2">{a.description}</p>}
                    <p className="flex items-center gap-1.5 text-xs font-mono text-gold-600 mt-3">
                      <Clock className="w-3.5 h-3.5" />
                      Due {new Date(a.due_date).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDelete(a.id)}
                    className="text-ink-400 hover:text-red-600 transition-colors shrink-0"
                    aria-label="Delete assignment"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
