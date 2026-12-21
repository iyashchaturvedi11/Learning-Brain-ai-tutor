/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx}",
    "./components/**/*.{js,jsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0F1A2B",
          900: "#16233A",
          800: "#22334F",
          700: "#324566",
          600: "#4A5F82",
        },
        parchment: {
          50: "#FFFFFF",
          100: "#F7F8FA",
          200: "#ECEEF2",
        },
        gold: {
          500: "#C99A3E",
          600: "#B0812B",
        },
        sage: {
          500: "#5C8A72",
        },
      },
      fontFamily: {
        display: ["'Fraunces'", "serif"],
        body: ["'Inter'", "sans-serif"],
        mono: ["'JetBrains Mono'", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 26, 43, 0.06), 0 4px 16px rgba(15, 26, 43, 0.06)",
      },
    },
  },
  plugins: [],
};
