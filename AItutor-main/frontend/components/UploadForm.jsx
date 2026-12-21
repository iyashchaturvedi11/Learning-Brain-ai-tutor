"use client";

import { useState, useRef } from "react";
import { UploadCloud, FileText, Loader2, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";

const ACCEPTED = ".pdf,.docx,.doc,.txt";

export default function UploadForm({ onUploaded }) {
  const [form, setForm] = useState({ title: "", subject: "", chapter: "" });
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | uploading | done | error
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleFile(f) {
    if (!f) return;
    setFile(f);
    if (!form.title) update("title", f.name.replace(/\.[^/.]+$/, ""));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!file) {
      setError("Choose a PDF, Word, or text file to upload.");
      return;
    }
    setError("");
    setStatus("uploading");

    const body = new FormData();
    body.append("title", form.title);
    body.append("subject", form.subject);
    body.append("chapter", form.chapter);
    body.append("file", file);

    try {
      const note = await api.uploadNote(body);
      setStatus("done");
      setForm({ title: "", subject: form.subject, chapter: "" });
      setFile(null);
      onUploaded?.(note);
      setTimeout(() => setStatus("idle"), 2500);
    } catch (err) {
      setStatus("error");
      setError(err.message);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-xl shadow-card border border-ink-200/40 p-6">
      <h2 className="font-display text-xl text-ink-950 mb-1">Upload lecture notes</h2>
      <p className="text-sm text-ink-600 mb-6">
        Accepted formats: PDF, Word (.docx), or plain text. Notes are indexed
        automatically so the AI tutor can answer questions from them.
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors mb-6 ${
          dragOver ? "border-gold-500 bg-gold-500/5" : "border-ink-200 hover:border-ink-300"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        {file ? (
          <div className="flex flex-col items-center gap-2 text-ink-800">
            <FileText className="w-8 h-8 text-gold-600" />
            <span className="text-sm font-medium">{file.name}</span>
            <span className="text-xs text-ink-500">{(file.size / 1024).toFixed(0)} KB — click to change</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-ink-500">
            <UploadCloud className="w-8 h-8" />
            <span className="text-sm">Drag a file here, or click to browse</span>
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4 mb-4">
        <div>
          <label className="block text-sm font-medium text-ink-800 mb-1.5">Note title</label>
          <input
            required
            value={form.title}
            onChange={(e) => update("title", e.target.value)}
            className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
            placeholder="Newton's Laws of Motion"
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
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-ink-800 mb-1.5">Chapter (optional)</label>
        <input
          value={form.chapter}
          onChange={(e) => update("chapter", e.target.value)}
          className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
          placeholder="Chapter 3 — Forces & Motion"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-4">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "uploading"}
        className="w-full flex items-center justify-center gap-2 bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
      >
        {status === "uploading" && <Loader2 className="w-4 h-4 animate-spin" />}
        {status === "done" && <CheckCircle2 className="w-4 h-4 text-sage-500" />}
        {status === "uploading"
          ? "Uploading..."
          : status === "done"
          ? "Uploaded — indexing in the background"
          : "Upload note"}
      </button>
    </form>
  );
}
