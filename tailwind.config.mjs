/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/renderer/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        iris: {
          bg: {
            deep: "var(--iris-bg-deep)",
            base: "var(--iris-bg-base)",
            raised: "var(--iris-bg-raised)",
            hover: "var(--iris-bg-hover)"
          },
          border: "var(--iris-border)",
          accent: {
            DEFAULT: "var(--iris-accent)",
            hi: "var(--iris-accent-hi)"
          },
          gold: "var(--iris-gold)",
          text: {
            DEFAULT: "var(--iris-text)",
            dim: "var(--iris-text-dim)"
          },
          success: "var(--iris-success)",
          warn: "var(--iris-warn)",
          danger: "var(--iris-danger)"
        }
      },
      fontSize: {
        xs: "var(--iris-text-xs)",
        sm: "var(--iris-text-sm)",
        base: "var(--iris-text-base)",
        lg: "var(--iris-text-lg)",
        xl: "var(--iris-text-xl)",
        "2xl": "var(--iris-text-2xl)"
      },
      borderRadius: {
        sm: "var(--iris-radius-sm)",
        md: "var(--iris-radius-md)",
        lg: "var(--iris-radius-lg)",
        pill: "var(--iris-radius-pill)"
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"]
      }
    }
  },
  plugins: []
};
