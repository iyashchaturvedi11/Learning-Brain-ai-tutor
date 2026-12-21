"use client";

import { FileText, BadgeCheck, Loader2, Trash2 } from "lucide-react";

const FILE_LABELS = { pdf: "PDF", docx: "Word", txt: "Text" };

export default function NoteCard({ note, href, onDelete, showDelete }) {
  const content = (
    <div className="bg-white rounded-xl border border-ink-200/40 shadow-card p-5 hover:border-gold-500/50 transition-colors group">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 w-9 h-9 rounded-lg bg-ink-950/5 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-ink-800" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base text-ink-950 truncate group-hover:text-gold-600 transition-colors">
              {note.title}
            </h3>
            <p className="text-xs text-ink-500 mt-0.5">
              {note.subject}
              {note.chapter ? ` · ${note.chapter}` : ""}
            </p>
          </div>
        </div>

        {showDelete && (
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete?.(note.id);
            }}
            className="text-ink-400 hover:text-red-600 transition-colors shrink-0"
            aria-label="Delete note"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 mt-4 text-xs font-mono">
        <span className="uppercase tracking-wide text-ink-500 bg-ink-100 rounded px-1.5 py-0.5">
          {FILE_LABELS[note.file_type] || note.file_type}
        </span>
        {note.is_indexed ? (
          <span className="flex items-center gap-1 text-sage-500">
            <BadgeCheck className="w-3.5 h-3.5" />
            AI-ready · {note.chunk_count} chunks
          </span>
        ) : (
          <span className="flex items-center gap-1 text-gold-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Indexing...
          </span>
        )}
      </div>
    </div>
  );

  if (!href) return content;

  return (
    <a href={href} className="block">
      {content}
    </a>
  );
}
