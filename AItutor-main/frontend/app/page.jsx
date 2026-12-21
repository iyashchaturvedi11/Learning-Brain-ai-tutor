"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, BookOpen, MessageCircleQuestion, ShieldCheck } from "lucide-react";
import { api, saveSession } from "@/lib/api";

const RESEND_COOLDOWN_SECONDS = 45;

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState("login"); // "login" | "register" | "verify"
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "student" });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function goToVerify(message) {
    setInfo(message);
    setError("");
    setCode("");
    setCooldown(RESEND_COOLDOWN_SECONDS);
    setMode("verify");
  }

  async function completeLogin(data) {
    saveSession(data.access_token, data.user);
    router.push(data.user.role === "teacher" ? "/teacher/dashboard" : "/student/notes");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "register") {
        const res = await api.register(form.name, form.email, form.password, form.role);
        goToVerify(res.message);
      } else {
        const data = await api.login(form.email, form.password);
        await completeLogin(data);
      }
    } catch (err) {
      // A 403 here specifically means "credentials are correct, but the
      // email was never verified" — send them straight to the code entry
      // step instead of just showing a dead-end error.
      if (mode === "login" && err.message?.toLowerCase().includes("verify your email")) {
        goToVerify("Enter the verification code sent to your email to finish signing in.");
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api.verifyEmail(form.email, code);
      await completeLogin(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError("");
    setInfo("");
    try {
      const res = await api.resendOtp(form.email);
      setInfo(res.message);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-2">
      {/* Left: brand / signature panel */}
      <section className="hidden lg:flex flex-col justify-between bg-ink-950 text-parchment-100 p-12 relative overflow-hidden">
        <div className="absolute inset-0 ruled-paper opacity-[0.15] pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-16">
            <GraduationCap className="w-8 h-8 text-gold-500" />
            <span className="font-display text-2xl">TutorAI</span>
          </div>

          <h1 className="font-display text-4xl leading-tight max-w-md">
            Every answer, traced back to the notes your teacher actually wrote.
          </h1>
          <p className="mt-6 text-parchment-200/70 max-w-md leading-relaxed">
            Upload lecture notes once. Students get a searchable study hub and an
            AI tutor that only speaks from what's on the page — never guessing,
            always citing the chapter it pulled from.
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          <div className="flex items-center gap-3 text-sm text-parchment-200/80">
            <BookOpen className="w-4 h-4 text-gold-500" />
            Notes organized by subject &amp; chapter
          </div>
          <div className="flex items-center gap-3 text-sm text-parchment-200/80">
            <MessageCircleQuestion className="w-4 h-4 text-gold-500" />
            Llama-powered Q&amp;A, grounded in your curriculum
          </div>
        </div>
      </section>

      {/* Right: auth form */}
      <section className="flex items-center justify-center p-8">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2 mb-8 justify-center">
            <GraduationCap className="w-6 h-6 text-ink-900" />
            <span className="font-display text-xl text-ink-900">TutorAI</span>
          </div>

          {mode !== "verify" && (
            <div className="flex rounded-lg bg-parchment-200 p-1 mb-8">
              <button
                className={`flex-1 py-2 text-sm rounded-md transition-colors font-medium ${
                  mode === "login" ? "bg-white shadow-card text-ink-900" : "text-ink-600"
                }`}
                onClick={() => setMode("login")}
              >
                Sign in
              </button>
              <button
                className={`flex-1 py-2 text-sm rounded-md transition-colors font-medium ${
                  mode === "register" ? "bg-white shadow-card text-ink-900" : "text-ink-600"
                }`}
                onClick={() => setMode("register")}
              >
                Create account
              </button>
            </div>
          )}

          {mode === "verify" ? (
            <form onSubmit={handleVerify} className="space-y-4">
              <div className="flex items-start gap-3 bg-gold-500/10 border border-gold-500/20 rounded-lg px-3.5 py-3">
                <ShieldCheck className="w-4 h-4 text-gold-600 mt-0.5 shrink-0" />
                <p className="text-sm text-ink-800">
                  {info || `We've sent a 6-digit code to ${form.email}.`}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-ink-800 mb-1.5">Verification code</label>
                <input
                  required
                  autoFocus
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-lg tracking-[0.5em] text-center focus-ring outline-none"
                  placeholder="000000"
                />
              </div>

              {error && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="w-full bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
              >
                {loading ? "Verifying..." : "Verify & continue"}
              </button>

              <button
                type="button"
                onClick={handleResend}
                disabled={cooldown > 0}
                className="w-full text-sm text-ink-600 hover:text-gold-600 transition-colors disabled:opacity-50 disabled:hover:text-ink-600"
              >
                {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setInfo("");
                }}
                className="w-full text-xs text-ink-400 hover:text-ink-600 transition-colors"
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div>
                  <label className="block text-sm font-medium text-ink-800 mb-1.5">Full name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => update("name", e.target.value)}
                    className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
                    placeholder="Ada Lovelace"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-ink-800 mb-1.5">Email</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
                  placeholder="you@school.edu"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-ink-800 mb-1.5">Password</label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={form.password}
                  onChange={(e) => update("password", e.target.value)}
                  className="w-full rounded-lg border border-ink-200 px-3.5 py-2.5 text-sm focus-ring outline-none"
                  placeholder="••••••••"
                />
              </div>

              {mode === "register" && (
                <div>
                  <label className="block text-sm font-medium text-ink-800 mb-1.5">I am a...</label>
                  <div className="grid grid-cols-2 gap-2">
                    {["student", "teacher"].map((r) => (
                      <button
                        type="button"
                        key={r}
                        onClick={() => update("role", r)}
                        className={`py-2 rounded-lg border text-sm capitalize transition-colors ${
                          form.role === r
                            ? "border-gold-600 bg-gold-500/10 text-ink-900 font-medium"
                            : "border-ink-200 text-ink-600"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-ink-950 hover:bg-ink-900 text-white rounded-lg py-2.5 text-sm font-medium transition-colors disabled:opacity-60"
              >
                {loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
