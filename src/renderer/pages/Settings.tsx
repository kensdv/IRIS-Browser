import React, { useState, useEffect } from "react";
import { Button, Input, Badge, EmptyState, Table, Toggle, Select } from "../components/ui";
import { Plus, Trash2, Folder as FolderIcon, Tag as TagIcon, Copy, RefreshCw, Key, Globe, Code, Settings as SettingsIcon, Trash, Info, CheckCircle, AlertCircle, Cpu, Shield } from "lucide-react";
import type { Folder, Tag } from "../../../shared/ipc";

export function Settings() {
  const [activeTab, setActiveTab] = useState<"general" | "browser" | "storage" | "automation" | "about" | "folders" | "tags">("general");
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tagUsage, setTagUsage] = useState<Map<string, number>>(new Map());
  
  const [apiToken, setApiToken] = useState("");
  const [apiPort, setApiPort] = useState(50325);
  const [newPort, setNewPort] = useState(50325);
  const [apiEnabled, setApiEnabled] = useState(true);
  
  const [settings, setSettings] = useState<any>({});
  const [dataDirectory, setDataDirectory] = useState("");
  const [healthCheck, setHealthCheck] = useState<{ passed: boolean; message: string; capabilities: any } | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [foldersData, tagsData, token, port, enabled, settingsData, dataDir, healthCheckData] = await Promise.all([
      window.iris.folders.list(),
      window.iris.tags.list(),
      window.iris.api.getToken(),
      window.iris.api.getPort(),
      window.iris.api.isEnabled(),
      window.iris.settings.get(),
      window.iris.settings.getDataDirectory(),
      window.iris.settings.getHealthCheck()
    ]);
    setFolders(foldersData);
    setTags(tagsData);
    setApiToken(token);
    setApiPort(port);
    setNewPort(port);
    setApiEnabled(enabled);
    setSettings(settingsData);
    setDataDirectory(dataDir);
    setHealthCheck(healthCheckData);
    
    const usageMap = new Map<string, number>();
    for (const tag of tagsData) {
      usageMap.set(tag.id, await window.iris.tags.getUsage(tag.id));
    }
    setTagUsage(usageMap);
  };

  const handleRegenerateToken = async () => {
    if (confirm("Regenerate API token? Existing connections will fail.")) {
      const newToken = await window.iris.api.regenerateToken();
      setApiToken(newToken);
    }
  };

  const handleUpdatePort = async () => {
    await window.iris.api.setPort(newPort);
    setApiPort(newPort);
    alert("Port updated. Restart IRIS for changes to take effect.");
  };

  const handleToggleApi = async () => {
    const newEnabled = !apiEnabled;
    await window.iris.api.setEnabled(newEnabled);
    setApiEnabled(newEnabled);
    alert("API setting updated. Restart IRIS for changes to take effect.");
  };

  const handleClearChromeData = async () => {
    if (confirm("Clear all Chrome data caches? This will close all running profiles.")) {
      await window.iris.settings.clearChromeData();
      alert("Chrome data cleared.");
    }
  };

  const handleUpdateSetting = async (key: string, value: any) => {
    await window.iris.settings.set({ [key]: value });
    setSettings({ ...settings, [key]: value });
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  const colors = [
    "#6366f1", "#8b5cf6", "#d946ef", "#ec4899", "#f43f5e",
    "#f97316", "#eab308", "#84cc16", "#22c55e", "#14b8a6",
    "#06b6d4", "#3b82f6", "#64748b"
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="flex border-b border-iris-border overflow-x-auto">
        <button
          onClick={() => setActiveTab("general")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "general"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          General
        </button>
        <button
          onClick={() => setActiveTab("browser")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "browser"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Browser
        </button>
        <button
          onClick={() => setActiveTab("storage")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "storage"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Storage
        </button>
        <button
          onClick={() => setActiveTab("automation")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "automation"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Automation
        </button>
        <button
          onClick={() => setActiveTab("folders")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "folders"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Folders
        </button>
        <button
          onClick={() => setActiveTab("tags")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "tags"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Tags
        </button>
        <button
          onClick={() => setActiveTab("about")}
          className={`px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
            activeTab === "about"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          About
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4">
        {activeTab === "general" && (
          <div className="space-y-6 max-w-2xl">
            <h2 className="text-lg font-medium text-iris-text">General Settings</h2>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-sm text-iris-text">Start Minimized</label>
                  <p className="text-xs text-iris-text-dim">Launch IRIS minimized to system tray</p>
                </div>
                <Toggle checked={settings.startMinimized} onChange={(checked) => handleUpdateSetting("startMinimized", checked)} />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <label className="text-sm text-iris-text">Launch at Login</label>
                  <p className="text-xs text-iris-text-dim">Start IRIS when you log in to your computer</p>
                </div>
                <Toggle checked={settings.launchAtLogin} onChange={(checked) => handleUpdateSetting("launchAtLogin", checked)} />
              </div>

              <div>
                <label className="text-sm text-iris-text mb-2 block">Language</label>
                <Select
                  value={settings.language || "en"}
                  onChange={(e) => handleUpdateSetting("language", e.target.value)}
                  options={[
                    { value: "en", label: "English" },
                    { value: "es", label: "Español" },
                    { value: "fr", label: "Français" },
                    { value: "de", label: "Deutsch" },
                    { value: "zh", label: "" }
                  ]}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "browser" && (
          <div className="space-y-6 max-w-2xl">
            <h2 className="text-lg font-medium text-iris-text">Browser Settings</h2>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-iris-bg-base border border-iris-border rounded">
                <div>
                  <label className="text-sm text-iris-text flex items-center gap-2">
                    <Cpu className="w-4 h-4" />
                    Use Patched Engine (Advanced)
                  </label>
                  <p className="text-xs text-iris-text-dim mt-1">
                    Use kernel-level spoofing from patched Chromium binary. Overrides JS-level fingerprint injection for signals handled natively.
                  </p>
                </div>
                <Toggle checked={settings.usePatchedEngine} onChange={(checked) => handleUpdateSetting("usePatchedEngine", checked)} />
              </div>

              <div>
                <label className="text-sm text-iris-text mb-2 block">Preferred Binary</label>
                <Select
                  value={settings.preferredBinary || "system"}
                  onChange={(e) => handleUpdateSetting("preferredBinary", e.target.value)}
                  options={[
                    { value: "system", label: "System Chromium" },
                    { value: "bundled", label: "Bundled Chromium" }
                  ]}
                />
              </div>

              <div>
                <label className="text-sm text-iris-text mb-2 block">Custom Chromium Path</label>
                <Input
                  value={settings.customChromiumPath || ""}
                  onChange={(e) => handleUpdateSetting("customChromiumPath", e.target.value)}
                  placeholder="/path/to/chromium"
                />
              </div>

              <div>
                <label className="text-sm text-iris-text mb-2 block">Default Start URL</label>
                <Input
                  value={settings.defaultStartUrl || ""}
                  onChange={(e) => handleUpdateSetting("defaultStartUrl", e.target.value)}
                  placeholder="https://example.com"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "storage" && (
          <div className="space-y-6 max-w-2xl">
            <h2 className="text-lg font-medium text-iris-text">Storage Settings</h2>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm text-iris-text mb-2 block">Data Directory</label>
                <div className="flex gap-2">
                  <Input value={dataDirectory} readOnly className="flex-1" />
                  <Button variant="secondary" onClick={() => copyToClipboard(dataDirectory)}>
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-iris-bg-base border border-iris-border rounded">
                <div>
                  <label className="text-sm text-iris-text">Clear Chrome Data Caches</label>
                  <p className="text-xs text-iris-text-dim">Delete all browser data directories (profiles remain)</p>
                </div>
                <Button variant="danger" onClick={handleClearChromeData}>
                  <Trash className="w-4 h-4 mr-2" />
                  Clear
                </Button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "automation" && (
          <div className="space-y-6 max-w-2xl">
            <h2 className="text-lg font-medium text-iris-text">Automation API</h2>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <label className="text-sm text-iris-text">Enable API</label>
                  <p className="text-xs text-iris-text-dim">Allow external tools to control IRIS</p>
                </div>
                <Toggle checked={apiEnabled} onChange={handleToggleApi} />
              </div>

              <div>
                <label className="text-xs text-iris-text-dim mb-1 block">API Port</label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    value={newPort}
                    onChange={(e) => setNewPort(parseInt(e.target.value) || 50325)}
                    className="w-32"
                  />
                  <Button onClick={handleUpdatePort}>Update Port</Button>
                </div>
                <p className="text-xs text-iris-text-dim mt-1">Requires restart to take effect</p>
              </div>

              <div>
                <label className="text-xs text-iris-text-dim mb-1 block">Bearer Token</label>
                <div className="flex gap-2">
                  <Input
                    value={apiToken}
                    readOnly
                    className="flex-1 font-mono text-xs"
                  />
                  <Button variant="secondary" onClick={() => copyToClipboard(apiToken)}>
                    <Copy className="w-4 h-4" />
                  </Button>
                  <Button variant="secondary" onClick={handleRegenerateToken}>
                    <RefreshCw className="w-4 h-4" />
                  </Button>
                </div>
                <p className="text-xs text-iris-text-dim mt-1">Use this token in the Authorization header: Bearer {apiToken.substring(0, 8)}...</p>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-md font-medium text-iris-text">API Endpoints</h3>
              
              <div className="bg-iris-bg-base border border-iris-border rounded p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Badge variant="gold">GET</Badge>
                  <code className="text-sm text-iris-text">/api/v1/status</code>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="gold">GET</Badge>
                  <code className="text-sm text-iris-text">/api/v1/profiles</code>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="success">POST</Badge>
                  <code className="text-sm text-iris-text">/api/v1/profiles/:id/start</code>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="success">POST</Badge>
                  <code className="text-sm text-iris-text">/api/v1/profiles/:id/stop</code>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="gold">GET</Badge>
                  <code className="text-sm text-iris-text">/api/v1/profiles/:id/ws</code>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-md font-medium text-iris-text">Code Examples</h3>
              
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-iris-text">Playwright (connectOverCDP)</label>
                    <Button variant="secondary" size="sm" onClick={() => copyToClipboard(`import { chromium } from 'playwright';

async function connectToIris() {
  const profileId = 'your-profile-id';
  const response = await fetch(\`http://127.0.0.1:${apiPort}/api/v1/profiles/\${profileId}/start\`, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ${apiToken}' }
  });
  const { wsEndpoint } = await response.json();
  
  const browser = await chromium.connectOverCDP(wsEndpoint);
  const page = await browser.newPage();
  await page.goto('https://example.com');
  // ... your automation
  await browser.close();
}

connectToIris();`)}>
                      <Copy className="w-4 h-4 mr-2" />
                      Copy
                    </Button>
                  </div>
                  <pre className="bg-iris-bg-base border border-iris-border rounded p-3 text-xs text-iris-text overflow-x-auto">
{`import { chromium } from 'playwright';

async function connectToIris() {
  const profileId = 'your-profile-id';
  const response = await fetch(\`http://127.0.0.1:${apiPort}/api/v1/profiles/\${profileId}/start\`, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ${apiToken}' }
  });
  const { wsEndpoint } = await response.json();
  
  const browser = await chromium.connectOverCDP(wsEndpoint);
  const page = await browser.newPage();
  await page.goto('https://example.com');
  // ... your automation
  await browser.close();
}

connectToIris();`}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "about" && (
          <div className="space-y-6 max-w-2xl">
            <div className="text-center space-y-4">
              <div className="w-24 h-24 mx-auto rounded-full bg-iris-accent flex items-center justify-center">
                <FolderIcon className="w-12 h-12 text-iris-gold" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-iris-text">IRIS Browser</h2>
                <p className="text-iris-text-dim">Version 1.0.0</p>
              </div>
            </div>

            <div className="bg-iris-bg-base border border-iris-border rounded p-4 space-y-2">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-iris-success" />
                <span className="text-sm text-iris-text">Anti-detect browser with fingerprint management</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-iris-success" />
                <span className="text-sm text-iris-text">Proxy support with authentication</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-iris-success" />
                <span className="text-sm text-iris-text">Portable profile bundles (.iris)</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-iris-success" />
                <span className="text-sm text-iris-text">Local automation API</span>
              </div>
            </div>

            <div className="bg-iris-bg-base border border-iris-border rounded p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-iris-gold" />
                <span className="text-sm font-medium text-iris-text">Engine Health Check</span>
              </div>
              <div className={`flex items-center gap-2 ${healthCheck?.passed ? "text-iris-success" : "text-iris-danger"}`}>
                {healthCheck?.passed ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span className="text-sm">{healthCheck?.message || "Running health check..."}</span>
              </div>
              {healthCheck?.capabilities && (
                <div className="space-y-1 mt-2">
                  <div className="text-xs text-iris-text-dim">Capabilities:</div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="flex items-center gap-1">
                      {healthCheck.capabilities.kernelLevelSpoofing ? <CheckCircle className="w-3 h-3 text-iris-success" /> : <AlertCircle className="w-3 h-3 text-iris-danger" />}
                      <span>Kernel-level spoofing</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {healthCheck.capabilities.webglSpoofing ? <CheckCircle className="w-3 h-3 text-iris-success" /> : <AlertCircle className="w-3 h-3 text-iris-danger" />}
                      <span>WebGL spoofing</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {healthCheck.capabilities.canvasSpoofing ? <CheckCircle className="w-3 h-3 text-iris-success" /> : <AlertCircle className="w-3 h-3 text-iris-danger" />}
                      <span>Canvas spoofing</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {healthCheck.capabilities.audioSpoofing ? <CheckCircle className="w-3 h-3 text-iris-success" /> : <AlertCircle className="w-3 h-3 text-iris-danger" />}
                      <span>Audio spoofing</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {healthCheck.capabilities.fontSpoofing ? <CheckCircle className="w-3 h-3 text-iris-success" /> : <AlertCircle className="w-3 h-3 text-iris-danger" />}
                      <span>Font spoofing</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {healthCheck.capabilities.webrtcControl ? <CheckCircle className="w-3 h-3 text-iris-success" /> : <AlertCircle className="w-3 h-3 text-iris-danger" />}
                      <span>WebRTC control</span>
                    </div>
                  </div>
                  {healthCheck.capabilities.userAgentSuffix && (
                    <div className="text-xs text-iris-text-dim mt-2">
                      UA suffix: {healthCheck.capabilities.userAgentSuffix}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="text-center">
              <Button variant="secondary" onClick={() => window.open("https://github.com/your-repo/iris-browser/blob/main/CHANGELOG.md", "_blank")}>
                <Info className="w-4 h-4 mr-2" />
                View Changelog
              </Button>
            </div>
          </div>
        )}

        {activeTab === "folders" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-medium text-iris-text">Folders</h2>
              <Button size="sm" onClick={() => { /* TODO: Add folder modal */ }}>
                <Plus className="w-4 h-4 mr-2" />
                New Folder
              </Button>
            </div>

            {folders.length === 0 ? (
              <EmptyState
                title="No folders yet"
                description="Create folders to organize your profiles."
              />
            ) : (
              <Table
                columns={[
                  { key: "name", label: "Name" },
                  { key: "color", label: "Color" },
                  { key: "actions", label: "" }
                ]}
                data={folders.map((folder) => ({
                  name: (
                    <div className="flex items-center gap-2">
                      <FolderIcon className="w-4 h-4" style={{ color: folder.color }} />
                      <span className="text-sm text-iris-text">{folder.name}</span>
                    </div>
                  ),
                  color: (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded" style={{ backgroundColor: folder.color }} />
                      <span className="text-xs text-iris-text-dim font-mono">{folder.color}</span>
                    </div>
                  ),
                  actions: (
                    <div className="flex items-center gap-1">
                      <button className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                }))}
              />
            )}
          </div>
        )}

        {activeTab === "tags" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-medium text-iris-text">Tags</h2>
              <Button size="sm" onClick={() => { /* TODO: Add tag modal */ }}>
                <Plus className="w-4 h-4 mr-2" />
                New Tag
              </Button>
            </div>

            {tags.length === 0 ? (
              <EmptyState
                title="No tags yet"
                description="Create tags to categorize your profiles."
              />
            ) : (
              <Table
                columns={[
                  { key: "name", label: "Name" },
                  { key: "color", label: "Color" },
                  { key: "usage", label: "Usage" },
                  { key: "actions", label: "" }
                ]}
                data={tags.map((tag) => ({
                  name: (
                    <div className="flex items-center gap-2">
                      <TagIcon className="w-4 h-4" style={{ color: tag.color }} />
                      <span className="text-sm text-iris-text">{tag.name}</span>
                    </div>
                  ),
                  color: (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded" style={{ backgroundColor: tag.color }} />
                      <span className="text-xs text-iris-text-dim font-mono">{tag.color}</span>
                    </div>
                  ),
                  usage: <span className="text-sm text-iris-text-dim">{(tagUsage.get(tag.id) || 0) + " profiles"}</span>,
                  actions: (
                    <div className="flex items-center gap-1">
                      <button className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                }))}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
