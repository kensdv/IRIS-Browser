import React, { useEffect, useState } from "react";
import { HashRouter, Route, Routes, useNavigate } from "react-router-dom";
import { ThemeProvider } from "./components/ThemeProvider";
import { AuthProvider, useAuth } from "./components/AuthProvider";
import { SignIn } from "./pages/SignIn";
import { Dashboard } from "./pages/Dashboard";
import { Automation } from "./pages/Automation";
import { Security } from "./pages/Security";
import { ToastProvider } from "./components/ToastHost";
import { ModalProvider } from "./components/ModalHost";
import { Layout } from "./components/layout/Layout";
import { Profiles } from "./pages/Profiles";
import { Proxies } from "./pages/Proxies";
import { Templates } from "./pages/Templates";
import { Extensions } from "./pages/Extensions";
import { WalletHub } from "./pages/WalletHub";
import { Trash } from "./pages/Trash";
import { Tasks } from "./pages/Tasks";
import { Team } from "./pages/Team";
import { Log } from "./pages/Log";
import { Settings } from "./pages/Settings";
import { Styleguide } from "./pages/Styleguide";
import { Onboarding } from "./components/Onboarding";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Logo } from "./components/brand";

function dispatchIris(name: string) {
  window.dispatchEvent(new CustomEvent(name));
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

function focusSearch() {
  dispatchIris("iris:focus-search");
  const searchInput = document.querySelector(
    "input[placeholder*='Search' i], input[type='search']"
  ) as HTMLInputElement | null;
  searchInput?.focus();
  searchInput?.select?.();
}

function AppContent() {
  const { session, loading: authLoading } = useAuth();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const checkOnboarding = async () => {
      try {
        const completed = await window.iris.settings.isOnboardingCompleted();
        setShowOnboarding(!completed);
      } catch {
        setShowOnboarding(false);
      } finally {
        setIsLoading(false);
      }
    };
    checkOnboarding();
  }, [session]);

  // Global hotkeys (Octo-compatible)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
      const modifier = isMac ? e.metaKey : e.ctrlKey;

      if (e.key === "Escape") {
        dispatchIris("iris:close-drawer");
        return;
      }

      const typing = isEditableTarget(e.target);
      const shiftDigit = e.shiftKey && !modifier && !e.altKey && /^Digit[1-6]$/.test(e.code);
      const altCombo = e.altKey && !modifier && !e.shiftKey;

      // While typing, only Alt combos and Shift+digit combos are allowed through.
      if (typing && !shiftDigit && !altCombo) return;

      // Ctrl/Cmd combinations
      if (modifier && !e.shiftKey && !e.altKey) {
        switch (e.key.toLowerCase()) {
          case "n":
            e.preventDefault();
            navigate("/profiles");
            dispatchIris("iris:create-profile");
            return;
          case "f":
            e.preventDefault();
            focusSearch();
            return;
          case "enter":
            e.preventDefault();
            dispatchIris("iris:launch-selected");
            return;
        }
      }

      // Alt combinations
      if (altCombo) {
        switch (e.code) {
          case "KeyQ":
            e.preventDefault();
            dispatchIris("iris:quick-profile");
            return;
          case "KeyA":
            e.preventDefault();
            dispatchIris("iris:toggle-tags");
            return;
          case "KeyW":
            e.preventDefault();
            dispatchIris("iris:launch-selected");
            return;
          case "KeyE":
            e.preventDefault();
            dispatchIris("iris:stop-selected");
            return;
          case "KeyD":
            e.preventDefault();
            dispatchIris("iris:delete-selected");
            return;
          case "KeyR":
            e.preventDefault();
            dispatchIris("iris:set-proxy");
            return;
          case "KeyC":
            e.preventDefault();
            dispatchIris("iris:set-tags");
            return;
          case "KeyX":
            e.preventDefault();
            dispatchIris("iris:export-selected");
            return;
        }
      }

      // Shift combinations
      if (e.shiftKey && !modifier && !e.altKey) {
        switch (e.code) {
          case "Digit1":
            e.preventDefault();
            navigate("/profiles");
            return;
          case "Digit2":
            e.preventDefault();
            navigate("/profiles");
            dispatchIris("iris:create-profile");
            return;
          case "Digit3":
            e.preventDefault();
            navigate("/settings");
            return;
          case "Digit4":
            e.preventDefault();
            navigate("/proxies");
            return;
          case "Digit5":
            e.preventDefault();
            navigate("/templates");
            return;
          case "Digit6":
            e.preventDefault();
            navigate("/templates");
            dispatchIris("iris:create-template");
            return;
          case "KeyR":
            e.preventDefault();
            dispatchIris("iris:refresh");
            return;
          case "KeyA":
            e.preventDefault();
            dispatchIris("iris:select-all");
            return;
          case "KeyL":
            e.preventDefault();
            dispatchIris("iris:language");
            return;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate]);

  if (authLoading || (session && isLoading)) {
    return (
      <div className="flex h-full items-center justify-center bg-iris-bg-deep">
        <div className="flex flex-col items-center gap-4">
          <div className="grid h-16 w-16 place-items-center rounded-[var(--iris-radius-2xl)] border border-iris-border bg-iris-bg-raised shadow-[var(--iris-rim),var(--iris-shadow-pop)]">
            <Logo size={44} className="animate-pulse" />
          </div>
          <div className="iris-shimmer h-1 w-28 overflow-hidden rounded-full bg-iris-bg-hover">
            <div className="h-full w-1/2 rounded-full bg-[linear-gradient(90deg,var(--iris-accent),var(--iris-accent-2))]" />
          </div>
        </div>
      </div>
    );
  }

  if (!session) {
    return <SignIn />;
  }

  return (
    <>
      {showOnboarding && <Onboarding onComplete={() => setShowOnboarding(false)} />}
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profiles" element={<Profiles />} />
          <Route path="/automation" element={<Automation />} />
          <Route path="/security" element={<Security />} />
          <Route path="/proxies" element={<Proxies />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="/extensions" element={<Extensions />} />
          <Route path="/wallet-hub" element={<WalletHub />} />
          <Route path="/trash" element={<Trash />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/team" element={<Team />} />
          <Route path="/log" element={<Log />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/styleguide" element={<Styleguide />} />
        </Routes>
      </Layout>
    </>
  );
}

const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <ModalProvider>
              <HashRouter>
                <AppContent />
              </HashRouter>
            </ModalProvider>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;
