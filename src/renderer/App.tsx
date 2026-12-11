import React, { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { ThemeProvider } from "./components/ThemeProvider";
import { ToastProvider } from "./components/ToastHost";
import { ModalProvider } from "./components/ModalHost";
import { Layout } from "./components/layout/Layout";
import { Button } from "./components/ui";
import { Profiles } from "./pages/Profiles";
import { Proxies } from "./pages/Proxies";
import { Templates } from "./pages/Templates";
import { Trash } from "./pages/Trash";
import { Log } from "./pages/Log";
import { Settings } from "./pages/Settings";
import { Styleguide } from "./pages/Styleguide";
import { Onboarding } from "./components/Onboarding";
import { ErrorBoundary } from "./components/ErrorBoundary";

function AppContent() {
  const location = useLocation();
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const checkOnboarding = async () => {
      const completed = await window.iris.settings.isOnboardingCompleted();
      setShowOnboarding(!completed);
      setIsLoading(false);
    };
    checkOnboarding();
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf("MAC") >= 0;
      const modifier = isMac ? e.metaKey : e.ctrlKey;

      if (modifier) {
        switch (e.key.toLowerCase()) {
          case "n":
            e.preventDefault();
            window.location.hash = "#/profiles";
            window.dispatchEvent(new CustomEvent("iris:create-profile"));
            break;
          case "f":
            e.preventDefault();
            const searchInput = document.querySelector("input[placeholder*='Search']") as HTMLInputElement;
            if (searchInput) searchInput.focus();
            break;
          case "enter":
            e.preventDefault();
            window.dispatchEvent(new CustomEvent("iris:launch-selected"));
            break;
        }
      }

      if (e.key === "Escape") {
        window.dispatchEvent(new CustomEvent("iris:close-drawer"));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-iris-bg-base">
        <div className="w-8 h-8 border-2 border-iris-gold border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const breadcrumb = location.pathname === "/styleguide" ? "Styleguide" : undefined;
  const primaryAction = location.pathname === "/profiles" ? (
    <Button size="sm">Create Profile</Button>
  ) : location.pathname === "/proxies" ? (
    <Button size="sm">Add Proxy</Button>
  ) : location.pathname === "/templates" ? (
    <Button size="sm">Create Template</Button>
  ) : undefined;

  return (
    <>
      {showOnboarding && <Onboarding onComplete={() => setShowOnboarding(false)} />}
      <Layout
        breadcrumb={breadcrumb}
        primaryAction={primaryAction}
        showToolbar={location.pathname !== "/styleguide"}
      >
        <Routes>
          <Route path="/" element={<Profiles />} />
          <Route path="/profiles" element={<Profiles />} />
          <Route path="/proxies" element={<Proxies />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="/trash" element={<Trash />} />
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
        <ToastProvider>
          <ModalProvider>
            <BrowserRouter>
              <AppContent />
            </BrowserRouter>
          </ModalProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;
