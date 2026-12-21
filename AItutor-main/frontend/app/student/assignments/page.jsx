"use client";

import { useEffect, useState } from "react";
import { Clock, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";

function isOverdue(dateStr) {
  return new Date(dateStr).getTime() < Date.now();
}

export default function StudentAssignmentsPage() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listAssignments().then(setAssignments).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <h1 className="font-display text-3xl text-ink-950 mb-1">Assignments</h1>
      <p className="text-ink-600 mb-8">Homework posted by your teacher, sorted by deadline.</p>

      {loading ? (
        <p className="text-sm text-ink-500">Loading...</p>
      ) : assignments.length === 0 ? (
        <p className="text-sm text-ink-500">No assignments posted yet.</p>
      ) : (
        <div className="space-y-3 max-w-2xl">
          {assignments.map((a) => {
            const overdue = isOverdue(a.due_date);
            return (
              <div key={a.id} className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base text-ink-950">{a.title}</h3>
                    <p className="text-xs text-ink-500 mt-0.5">{a.subject}</p>
                  </div>
                  {overdue && (
                    <span className="flex items-center gap-1 text-xs text-red-600 bg-red-50 rounded px-2 py-1 shrink-0">
                      <AlertCircle className="w-3 h-3" />
                      Past due
                    </span>
                  )}
                </div>
                {a.description && <p className="text-sm text-ink-700 mt-3">{a.description}</p>}
                <p
                  className={`flex items-center gap-1.5 text-xs font-mono mt-3 ${
                    overdue ? "text-red-600" : "text-gold-600"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Due {new Date(a.due_date).toLocaleString()}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
