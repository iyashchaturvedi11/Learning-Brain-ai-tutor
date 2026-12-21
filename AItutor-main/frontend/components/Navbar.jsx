"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, LogOut } from "lucide-react";
import { clearSession } from "@/lib/api";

export default function Navbar({ role, userName, links }) {
  const router = useRouter();

  function handleLogout() {
    clearSession();
    router.push("/");
  }

  return (
    <header className="bg-ink-950 text-parchment-100">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <GraduationCap className="w-6 h-6 text-gold-500" strokeWidth={2} />
          <span className="font-display text-lg tracking-tight">TutorAI</span>
          <span className="hidden sm:inline text-xs font-mono uppercase tracking-widest text-ink-600 border border-ink-700 rounded px-2 py-0.5 ml-2">
            {role}
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 font-body text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-parchment-200/80 hover:text-gold-500 transition-colors focus-ring rounded"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <span className="hidden sm:inline text-sm text-parchment-200/70 font-body">{userName}</span>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-sm text-parchment-200/80 hover:text-gold-500 transition-colors focus-ring rounded px-2 py-1"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
