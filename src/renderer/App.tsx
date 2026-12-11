import React from "react";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { ThemeProvider } from "./components/ThemeProvider";
import { Styleguide } from "./pages/Styleguide";

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <div className="h-screen w-screen flex flex-col bg-iris-bg-deep text-iris-text">
          <nav className="flex items-center gap-4 px-6 py-3 border-b border-iris-border bg-iris-bg-raised">
            <span className="text-lg font-light tracking-widest">IRIS</span>
            <Link to="/styleguide" className="text-sm text-iris-text-dim hover:text-iris-text transition-colors">
              Styleguide
            </Link>
          </nav>
          <main className="flex-1 overflow-auto">
            <Routes>
              <Route path="/" element={<div className="flex items-center justify-center h-full text-iris-text-dim">
                <div className="text-center">
                  <h1 className="text-3xl font-light tracking-widest mb-2">IRIS Browser</h1>
                  <p className="text-sm opacity-70 font-mono">— booting</p>
                </div>
              </div>} />
              <Route path="/styleguide" element={<Styleguide />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </ThemeProvider>
  );
};

export default App;
