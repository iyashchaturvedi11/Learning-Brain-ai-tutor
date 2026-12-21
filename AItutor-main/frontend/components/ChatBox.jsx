"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, Loader2, BookOpenCheck, HelpCircle } from "lucide-react";
import { api } from "@/lib/api";

/**
 * Chat widget bound to a single note (noteId) or a whole subject (subject).
 * Pass exactly one of the two.
 */
export default function ChatBox({ noteId, subject, noteTitle }) {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content: `Ask me anything about "${noteTitle || subject}". I'll answer strictly from the uploaded notes.`,
      sources: [],
      used_context: true,
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function handleSend(e) {
    e.preventDefault();
    const question = input.trim();
    if (!question || loading) return;

    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setInput("");
    setLoading(true);

    try {
      const res = await api.askTutor({ question, note_id: noteId, subject: noteId ? undefined : subject });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.answer, sources: res.sources, used_context: res.used_context },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Something went wrong: ${err.message}`, sources: [], used_context: false },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-ink-200/40 shadow-card flex flex-col h-[560px]">
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-ink-100">
        <div className="w-8 h-8 rounded-full bg-gold-500/15 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-gold-600" />
        </div>
        <div>
          <p className="text-sm font-medium text-ink-950">AI Teaching Assistant</p>
          <p className="text-xs text-ink-500">Answers only from your teacher's notes</p>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {messages.map((m, i) => (
          <ChatBubble key={i} message={m} />
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-ink-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Reading through the notes...
          </div>
        )}
      </div>

      <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-ink-100 p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about this note..."
          className="flex-1 rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-ink-950 hover:bg-ink-900 text-white disabled:opacity-40 transition-colors shrink-0"
          aria-label="Send"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

function ChatBubble({ message }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] ${isUser ? "order-2" : ""}`}>
        <div
          className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
            isUser
              ? "bg-ink-950 text-white rounded-br-sm"
              : "bg-parchment-200 text-ink-900 rounded-bl-sm"
          }`}
        >
          {message.content}
        </div>

        {!isUser && message.sources?.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {message.sources.map((s, i) => (
              <span
                key={i}
                title={s.snippet}
                className="flex items-center gap-1 text-[11px] font-mono text-sage-500 bg-sage-500/10 rounded px-1.5 py-0.5"
              >
                <BookOpenCheck className="w-3 h-3" />
                {s.note_title}
              </span>
            ))}
          </div>
        )}

        {!isUser && !message.used_context && message.sources?.length === 0 && (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-400">
            <HelpCircle className="w-3 h-3" />
            Not found in uploaded notes
          </div>
        )}
      </div>
    </div>
  );
}
