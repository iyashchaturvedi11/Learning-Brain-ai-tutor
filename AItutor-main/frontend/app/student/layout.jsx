"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import { getSession } from "@/lib/api";

const LINKS = [
  { href: "/student/notes", label: "Study Hub" },
  { href: "/student/assignments", label: "Assignments" },
];

export default function StudentLayout({ children }) {
  const router = useRouter();
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    const s = getSession();
    if (!s || s.user.role !== "student") {
      router.push("/");
      return;
    }
    setSession(s);
  }, [router]);

  if (!session) return null;

  return (
    <div className="min-h-screen bg-parchment-100">
      <Navbar role="student" userName={session.user.name} links={LINKS} />
      <main className="max-w-6xl mx-auto px-6 py-10">{children}</main>
    </div>
  );
}
