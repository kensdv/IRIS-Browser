/** @type {import('tailwindcss').Config} */
export default {
  content: ["./src/renderer/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        iris: {
          base: "#4A0E1A",
          mid: "#8B2E3E",
          gold: "#D4AF37",
          light: "#F5F5F5"
        }
      }
    }
  },
  plugins: []
};
