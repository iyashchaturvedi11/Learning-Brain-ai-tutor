import "./globals.css";

export const metadata = {
  title: "TutorAI — Notes, Assignments & an AI Teaching Assistant",
  description: "A tutoring platform where students study from a teacher's own notes, backed by a Llama RAG assistant.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="font-body min-h-screen antialiased">{children}</body>
    </html>
  );
}
