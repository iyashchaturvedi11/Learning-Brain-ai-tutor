"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import { getSession } from "@/lib/api";

const LINKS = [
  { href: "/teacher/dashboard", label: "Dashboard" },
  { href: "/teacher/notes", label: "Notes" },
  { href: "/teacher/assignments", label: "Assignments" },
];

export default function TeacherLayout({ children }) {
  const router = useRouter();
  const [session, setSession] = useState(undefined); // undefined = checking

  useEffect(() => {
    const s = getSession();
    if (!s || s.user.role !== "teacher") {
      router.push("/");
      return;
    }
    setSession(s);
  }, [router]);

  if (!session) return null;

  return (
    <div className="min-h-screen bg-parchment-100">
      <Navbar role="teacher" userName={session.user.name} links={LINKS} />
      <main className="max-w-6xl mx-auto px-6 py-10">{children}</main>
    </div>
  );
}
