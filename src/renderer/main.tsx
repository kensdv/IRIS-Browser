import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { applyStoredAppearance } from "./components/ThemeProvider";
import "./index.css";

// Set the saved theme, density and accent before the first paint.
applyStoredAppearance();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
