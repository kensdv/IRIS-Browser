import React from "react";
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

function AppContent() {
  const location = useLocation();

  const breadcrumb = location.pathname === "/styleguide" ? "Styleguide" : undefined;
  const primaryAction = location.pathname === "/profiles" ? (
    <Button size="sm">Create Profile</Button>
  ) : location.pathname === "/proxies" ? (
    <Button size="sm">Add Proxy</Button>
  ) : location.pathname === "/templates" ? (
    <Button size="sm">Create Template</Button>
  ) : undefined;

  return (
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
  );
}

const App: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ModalProvider>
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </ModalProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};

export default App;
