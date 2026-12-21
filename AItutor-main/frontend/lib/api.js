const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("tutorai_token");
}

async function request(path, { method = "GET", body, isForm = false, auth = true } = {}) {
  const headers = {};
  if (!isForm) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let detail = "Request failed";
    try {
      const errJson = await res.json();
      detail = errJson.detail || detail;
    } catch (_) {}
    throw new Error(detail);
  }

  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  // --- auth ---
  login: (email, password) =>
    request("/auth/login", { method: "POST", body: { email, password }, auth: false }),
  register: (name, email, password, role) =>
    request("/auth/register", { method: "POST", body: { name, email, password, role }, auth: false }),
  verifyEmail: (email, code) =>
    request("/auth/verify-email", { method: "POST", body: { email, code }, auth: false }),
  resendOtp: (email) =>
    request("/auth/resend-otp", { method: "POST", body: { email }, auth: false }),

  // --- notes ---
  listNotes: (subject) => request(`/notes${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`),
  getNote: (id) => request(`/notes/${id}`),
  uploadNote: (formData) => request("/notes", { method: "POST", body: formData, isForm: true }),
  deleteNote: (id) => request(`/notes/${id}`, { method: "DELETE" }),

  // --- note access control (who CAN see a note) ---
  getNoteAccess: (id) => request(`/notes/${id}/access`),
  updateNoteAccess: (id, payload) => request(`/notes/${id}/access`, { method: "PUT", body: payload }),

  // --- note activity (who HAS viewed/asked about a note) ---
  getNoteActivity: (id) => request(`/notes/${id}/activity`),

  // --- students (for the access picker) ---
  listStudents: () => request("/students"),

  // --- assignments ---
  listAssignments: (subject) =>
    request(`/assignments${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`),
  createAssignment: (payload) => request("/assignments", { method: "POST", body: payload }),
  deleteAssignment: (id) => request(`/assignments/${id}`, { method: "DELETE" }),

  // --- chat (RAG) ---
  askTutor: (payload) => request("/chat", { method: "POST", body: payload }),
};

export function saveSession(token, user) {
  window.localStorage.setItem("tutorai_token", token);
  window.localStorage.setItem("tutorai_user", JSON.stringify(user));
}

export function getSession() {
  if (typeof window === "undefined") return null;
  const token = window.localStorage.getItem("tutorai_token");
  const userRaw = window.localStorage.getItem("tutorai_user");
  if (!token || !userRaw) return null;
  return { token, user: JSON.parse(userRaw) };
}

export function clearSession() {
  window.localStorage.removeItem("tutorai_token");
  window.localStorage.removeItem("tutorai_user");
}
