"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/api";

export default function AssignmentForm({ onCreated }) {
  const [form, setForm] = useState({ title: "", subject: "", description: "", due_date: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const assignment = await api.createAssignment({
        ...form,
        due_date: new Date(form.due_date).toISOString(),
      });
      onCreated?.(assignment);
      setForm({ title: "", subject: "", description: "", due_date: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-card border border-ink-200/40 p-6">
      <h2 className="font-display text-xl text-ink-950 mb-6">Post an assignment</h2>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Title</label>
          <input
            required
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Problem Set 4: Kinematics"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Subject</label>
          <input
            required
            value={form.subject}
            onChange={(e) => update("subject", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Physics"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Instructions</label>
          <textarea
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none resize-none"
            placeholder="Solve questions 1–12 at the end of Chapter 3."
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Due date</label>
          <input
            required
            type="datetime-local"
            value={form.due_date}
            onChange={(e) => update("due_date", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
          />
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitting ? "Posting..." : "Post assignment"}
        </button>
      </div>
    </form>
  );
}
