package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"

	"github.com/webview/webview"
)

type AppState struct {
	Mode        string  `json:"mode"` // "export" or "discovery"
	Browser     string  `json:"browser"`
	Progress    float64 `json:"progress"`
	Status      string  `json:"status"`
	OutputPath  string  `json:"outputPath"`
	Passphrase  string  `json:"passphrase"`
	IsEncrypted bool    `json:"isEncrypted"`
	CookieCount int     `json:"cookieCount"`
	Profiles    []DiscoveredProfile `json:"profiles"`
	SelectedProfiles []string `json:"selectedProfiles"`
}

func main() {
	// Create temp directory for output
	outputDir, err := os.MkdirTemp("", "iris-export-*")
	if err != nil {
		fmt.Printf("Failed to create output directory: %v\n", err)
		os.Exit(1)
	}
	defer os.RemoveAll(outputDir)

	state := AppState{
		Mode:       "export",
		Browser:    "chrome",
		Progress:   0,
		Status:     "Ready",
		OutputPath: "",
		Passphrase: "",
		Profiles:   []DiscoveredProfile{},
		SelectedProfiles: []string{},
	}

	w := webview.NewWithOptions(webview.WebViewOptions{
		Title:  "IRIS Browser Export Agent",
		Width:  800,
		Height: 600,
		Resizable: true,
	})

	w.Bind("getState", func() string {
		data, _ := json.Marshal(state)
		return string(data)
	})

	w.Bind("setMode", func(mode string) {
		state.Mode = mode
	})

	w.Bind("setBrowser", func(browser string) {
		state.Browser = browser
	})

	w.Bind("setPassphrase", func(passphrase string) {
		state.Passphrase = passphrase
		state.IsEncrypted = passphrase != ""
	})

	w.Bind("startExport", func() string {
		go runExport(&state, outputDir)
		return "started"
	})

	w.Bind("discoverProfiles", func() string {
		go runDiscovery(&state)
		return "started"
	})

	w.Bind("selectProfile", func(profilePath string, selected bool) {
		if selected {
			state.SelectedProfiles = append(state.SelectedProfiles, profilePath)
		} else {
			for i, p := range state.SelectedProfiles {
				if p == profilePath {
					state.SelectedProfiles = append(state.SelectedProfiles[:i], state.SelectedProfiles[i+1:]...)
					break
				}
			}
		}
	})

	w.Bind("selectAllBrowser", func(browser string) string {
		for _, p := range state.Profiles {
			if p.Browser == browser {
				found := false
				for _, sp := range state.SelectedProfiles {
					if sp == p.ProfilePath {
						found = true
						break
					}
				}
				if !found {
					state.SelectedProfiles = append(state.SelectedProfiles, p.ProfilePath)
				}
			}
		}
		return "done"
	})

	w.Bind("exportSelected", func() string {
		go runBulkExport(&state, outputDir)
		return "started"
	})

	w.Bind("validateProfile", func(profilePath string) string {
		go runValidation(&state, profilePath)
		return "started"
	})

	w.Bind("openFolder", func() {
		if state.OutputPath != "" {
			openFileExplorer(state.OutputPath)
		}
	})

	w.Bind("openInBrowser", func() {
		if state.OutputPath != "" {
			openURL(state.OutputPath)
		}
	})

	// Initialize with HTML
	w.Init(getHTML())

	w.Run()
}

func runExport(state *AppState, outputDir string) {
	state.Status = "Initializing..."
	state.Progress = 10
	time.Sleep(500)

	var extractor Extractor
	var err error

	switch state.Browser {
	case "chrome":
		extractor, err = NewChromiumExtractor("Chrome")
	case "edge":
		extractor, err = NewChromiumExtractor("Microsoft Edge")
	case "brave":
		extractor, err = NewChromiumExtractor("Brave-Browser")
	case "vivaldi":
		extractor, err = NewChromiumExtractor("Vivaldi")
	case "opera":
		extractor, err = NewChromiumExtractor("Opera")
	case "firefox":
		extractor, err = NewFirefoxExtractor()
	default:
		err = fmt.Errorf("unknown browser: %s", state.Browser)
	}

	if err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	state.Status = "Extracting cookies..."
	state.Progress = 30
	time.Sleep(500)

	bundle, err := extractor.Extract()
	if err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	state.CookieCount = len(bundle.Cookies)
	state.Status = fmt.Sprintf("Extracted %d cookies", state.CookieCount)
	state.Progress = 60
	time.Sleep(500)

	state.Status = "Creating bundle..."
	state.Progress = 80
	time.Sleep(500)

	hostname, _ := os.Hostname()
	bundleData, err := CreateBundle(
		bundle.Cookies,
		bundle.LocalStorage,
		bundle.Fingerprint,
		extractor.GetSourceBrowser(),
		extractor.GetSourceProfile(),
		hostname,
		state.Passphrase,
	)
	if err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	// Save bundle
	timestamp := time.Now().Format("20060102-150405")
	filename := fmt.Sprintf("iris-export-%s-%s.irisport", state.Browser, timestamp)
	outputPath := filepath.Join(outputDir, filename)

	if err := os.WriteFile(outputPath, bundleData); err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	state.OutputPath = outputPath
	state.Status = "Export complete!"
	state.Progress = 100
}

func runDiscovery(state *AppState) {
	state.Status = "Discovering browsers..."
	state.Progress = 10
	time.Sleep(500)

	profiles, err := DiscoverProfiles()
	if err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	state.Profiles = profiles
	state.Status = fmt.Sprintf("Found %d profiles", len(profiles))
	state.Progress = 100
}

func runBulkExport(state *AppState, outputDir string) {
	if len(state.SelectedProfiles) == 0 {
		state.Status = "No profiles selected"
		return
	}

	state.Status = "Exporting profiles..."
	state.Progress = 10

	for i, profilePath := range state.SelectedProfiles {
		// Find the profile in the discovered list
		var profile *DiscoveredProfile
		for _, p := range state.Profiles {
			if p.ProfilePath == profilePath {
				profile = &p
				break
			}
		}

		if profile == nil {
			continue
		}

		state.Status = fmt.Sprintf("Exporting %s (%d/%d)", profile.DisplayName, i+1, len(state.SelectedProfiles))
		state.Progress = 10 + (i * 80 / len(state.SelectedProfiles))

		var extractor Extractor
		var err error

		switch profile.Browser {
		case "Chrome", "Edge", "Brave", "Vivaldi", "Opera", "Chromium":
			extractor, err = NewChromiumExtractor(profile.Browser, profile.ProfilePath, profile.DisplayName)
		case "Firefox":
			extractor, err = NewFirefoxExtractor(profile.ProfilePath, profile.DisplayName)
		}

		if err != nil {
			fmt.Printf("Failed to create extractor for %s: %v\n", profile.DisplayName, err)
			continue
		}

		bundle, err := extractor.Extract()
		if err != nil {
			fmt.Printf("Failed to extract %s: %v\n", profile.DisplayName, err)
			continue
		}

		hostname, _ := os.Hostname()
		bundleData, err := CreateBundle(
			bundle.Cookies,
			bundle.LocalStorage,
			bundle.Fingerprint,
			extractor.GetSourceBrowser(),
			extractor.GetSourceProfile(),
			hostname,
			state.Passphrase,
		)
		if err != nil {
			fmt.Printf("Failed to create bundle for %s: %v\n", profile.DisplayName, err)
			continue
		}

		// Save bundle
		timestamp := time.Now().Format("20060102-150405")
		safeName := strings.ReplaceAll(profile.DisplayName, " ", "_")
		filename := fmt.Sprintf("iris-export-%s-%s-%s.irisport", profile.Browser, safeName, timestamp)
		outputPath := filepath.Join(outputDir, filename)

		if err := os.WriteFile(outputPath, bundleData); err != nil {
			fmt.Printf("Failed to write bundle for %s: %v\n", profile.DisplayName, err)
			continue
		}
	}

	state.Status = fmt.Sprintf("Exported %d profiles", len(state.SelectedProfiles))
	state.Progress = 100
	state.OutputPath = outputDir
}

func runValidation(state *AppState, profilePath string) {
	state.Status = "Validating profile..."
	state.Progress = 50

	// Find the profile
	var profile *DiscoveredProfile
	for _, p := range state.Profiles {
		if p.ProfilePath == profilePath {
			profile = &p
			break
		}
	}

	if profile == nil {
		state.Status = "Profile not found"
		state.Progress = 0
		return
	}

	var extractor Extractor
	var err error

	switch profile.Browser {
	case "Chrome", "Edge", "Brave", "Vivaldi", "Opera", "Chromium":
		extractor, err = NewChromiumExtractor(profile.Browser, profile.ProfilePath, profile.DisplayName)
	case "Firefox":
		extractor, err = NewFirefoxExtractor(profile.ProfilePath, profile.DisplayName)
	}

	if err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	cookies, err := extractor.extractCookies()
	if err != nil {
		state.Status = fmt.Sprintf("Error: %v", err)
		state.Progress = 0
		return
	}

	// Count distinct domains
	domains := make(map[string]bool)
	for _, c := range cookies {
		domains[c.Domain] = true
	}

	state.Status = fmt.Sprintf("Validated: %d cookies, %d domains", len(cookies), len(domains))
	state.Progress = 100
}

func openFileExplorer(path string) {
	var cmd *exec.Cmd
	dir := filepath.Dir(path)

	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("explorer", "/select,", path)
	case "darwin":
		cmd = exec.Command("open", dir)
	case "linux":
		cmd = exec.Command("xdg-open", dir)
	default:
		return
	}
	cmd.Run()
}

func openURL(path string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("cmd", "/c", "start", "", path)
	case "darwin":
		cmd = exec.Command("open", path)
	case "linux":
		cmd = exec.Command("xdg-open", path)
	default:
		return
	}
	cmd.Run()
}

func getHTML() string {
	return `
<!DOCTYPE html>
<html>
<head>
	<meta charset="UTF-8">
	<style>
		* { margin: 0; padding: 0; box-sizing: border-box; }
		body {
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
			background: #1a0e1a;
			color: #e0e0e0;
			padding: 20px;
		}
		.container { max-width: 900px; margin: 0 auto; }
		h1 { 
			font-size: 24px; 
			margin-bottom: 8px; 
			color: #ffd700;
		}
		.subtitle { 
			font-size: 14px; 
			color: #888; 
			margin-bottom: 24px;
		}
		.tabs {
			display: flex;
			gap: 8px;
			margin-bottom: 24px;
		}
		.tab {
			padding: 8px 16px;
			background: #2a1a2a;
			border: 1px solid #444;
			border-radius: 6px;
			cursor: pointer;
			transition: all 0.2s;
		}
		.tab.active {
			background: #ffd700;
			color: #1a0e1a;
			border-color: #ffd700;
		}
		.tab:hover:not(.active) {
			background: #3a2a3a;
		}
		.warning {
			background: rgba(255, 100, 100, 0.1);
			border: 1px solid rgba(255, 100, 100, 0.3);
			border-radius: 8px;
			padding: 12px;
			margin-bottom: 24px;
			font-size: 13px;
			color: #ff6b6b;
		}
		.section {
			background: #2a1a2a;
			border-radius: 8px;
			padding: 16px;
			margin-bottom: 16px;
		}
		.section-title {
			font-size: 14px;
			font-weight: 600;
			margin-bottom: 12px;
			color: #ffd700;
		}
		label {
			display: block;
			font-size: 13px;
			margin-bottom: 6px;
			color: #aaa;
		}
		select, input {
			width: 100%;
			padding: 10px;
			border-radius: 6px;
			border: 1px solid #444;
			background: #1a1a1a;
			color: #e0e0e0;
			font-size: 14px;
			margin-bottom: 12px;
		}
		select:focus, input:focus {
			outline: none;
			border-color: #ffd700;
		}
		button {
			padding: 10px 16px;
			border-radius: 6px;
			border: none;
			background: #ffd700;
			color: #1a0e1a;
			font-size: 14px;
			font-weight: 600;
			cursor: pointer;
			transition: background 0.2s;
		}
		button:hover {
			background: #e6c200;
		}
		button:disabled {
			background: #444;
			color: #888;
			cursor: not-allowed;
		}
		button.secondary {
			background: #444;
			color: #e0e0e0;
		}
		button.secondary:hover {
			background: #555;
		}
		.progress-bar {
			height: 6px;
			background: #1a1a1a;
			border-radius: 3px;
			overflow: hidden;
			margin-top: 12px;
		}
		.progress-fill {
			height: 100%;
			background: #ffd700;
			transition: width 0.3s;
		}
		.status {
			font-size: 13px;
			color: #aaa;
			margin-top: 8px;
			text-align: center;
		}
		.success-box {
			background: rgba(100, 255, 100, 0.1);
			border: 1px solid rgba(100, 255, 100, 0.3);
			border-radius: 8px;
			padding: 16px;
			margin-top: 16px;
			text-align: center;
		}
		.success-box h3 {
			color: #6bff6b;
			margin-bottom: 8px;
		}
		.success-box p {
			font-size: 13px;
			color: #aaa;
			margin-bottom: 12px;
		}
		.success-box .path {
			font-family: monospace;
			font-size: 11px;
			background: #1a1a1a;
			padding: 8px;
			border-radius: 4px;
			word-break: break-all;
			margin-bottom: 12px;
		}
		.button-row {
			display: flex;
			gap: 8px;
		}
		.button-row button {
			background: #444;
			color: #e0e0e0;
		}
		.button-row button:hover {
			background: #555;
		}
		/* Discovery table */
		.table-container {
			max-height: 400px;
			overflow-y: auto;
		}
		table {
			width: 100%;
			border-collapse: collapse;
			font-size: 13px;
		}
		th, td {
			padding: 10px;
			text-align: left;
			border-bottom: 1px solid #444;
		}
		th {
			background: #1a1a1a;
			position: sticky;
			top: 0;
		}
		tr:hover {
			background: #3a2a3a;
		}
		.badge {
			padding: 2px 8px;
			border-radius: 4px;
			font-size: 11px;
		}
		.badge.locked {
			background: rgba(255, 100, 100, 0.2);
			color: #ff6b6b;
		}
		.badge.running {
			background: rgba(255, 200, 100, 0.2);
			color: #ffcc64;
		}
		.filter-bar {
			display: flex;
			gap: 8px;
			margin-bottom: 12px;
		}
		.filter-bar input {
			flex: 1;
			margin-bottom: 0;
		}
		.filter-bar select {
			width: 150px;
			margin-bottom: 0;
		}
	</style>
</head>
<body>
	<div class="container">
		<h1>IRIS Browser Export Agent</h1>
		<p class="subtitle">Extract your browser session data for secure transfer</p>
		
		<div class="warning">
			⚠️ This file contains your active login sessions. Send it only to your trusted operator via a secure channel.
		</div>

		<div class="tabs">
			<div class="tab active" id="tabExport" onclick="switchTab('export')">Quick Export</div>
			<div class="tab" id="tabDiscovery" onclick="switchTab('discovery')">Discovery Dashboard</div>
		</div>

		<!-- Quick Export Tab -->
		<div id="exportTab" class="section">
			<div class="section-title">Source Browser</div>
			<label>Select the browser to extract from:</label>
			<select id="browser" onchange="setBrowser(this.value)">
				<option value="chrome">Google Chrome</option>
				<option value="edge">Microsoft Edge</option>
				<option value="brave">Brave</option>
				<option value="vivaldi">Vivaldi</option>
				<option value="opera">Opera</option>
				<option value="firefox">Mozilla Firefox</option>
			</select>
		</div>

		<div class="section">
			<div class="section-title">Encryption (Optional)</div>
			<label>Passphrase for bundle encryption:</label>
			<input type="password" id="passphrase" placeholder="Leave empty for no encryption" oninput="setPassphrase(this.value)">
		</div>

		<div class="section">
			<button id="exportBtn" onclick="startExport()">Export Session</button>
			<div class="progress-bar">
				<div class="progress-fill" id="progressFill" style="width: 0%"></div>
			</div>
			<div class="status" id="status">Ready to export</div>
		</div>

		<!-- Discovery Tab -->
		<div id="discoveryTab" style="display: none;">
			<div class="section">
				<div class="section-title">Browser Discovery</div>
				<div class="filter-bar">
					<input type="text" id="searchInput" placeholder="Search profiles..." oninput="filterProfiles()">
					<select id="browserFilter" onchange="filterProfiles()">
						<option value="all">All Browsers</option>
						<option value="Chrome">Chrome</option>
						<option value="Edge">Edge</option>
						<option value="Brave">Brave</option>
						<option value="Vivaldi">Vivaldi</option>
						<option value="Opera">Opera</option>
						<option value="Firefox">Firefox</option>
					</select>
				</div>
				<button class="secondary" onclick="discoverProfiles()">Discover Profiles</button>
			</div>

			<div class="section">
				<div class="section-title">
					Discovered Profiles
					<button class="secondary" style="float: right; padding: 4px 8px; font-size: 12px;" onclick="selectAllVisible()">Select All Visible</button>
				</div>
				<div class="table-container">
					<table id="profilesTable">
						<thead>
							<tr>
								<th><input type="checkbox" id="selectAll" onchange="toggleAll()"></th>
								<th>Browser</th>
								<th>Profile Name</th>
								th>Cookies</th>
								<th>Logins</th>
								<th>Last Modified</th>
								<th>Status</th>
								th>Actions</th>
							</tr>
						</thead>
						<tbody id="profilesBody">
							<tr><td colspan="8" style="text-align: center; color: #888;">Click "Discover Profiles" to scan</td></tr>
						</tbody>
					</table>
				</div>
			</div>

			<div class="section">
				<div class="section-title">Export Selected</div>
				<div class="button-row">
					<button onclick="exportSelected()">Export Selected</button>
					<button class="secondary" onclick="exportAllAsZip()">Export All as ZIP</button>
				</div>
				<div class="progress-bar">
					<div class="progress-fill" id="discoveryProgressFill" style="width: 0%"></div>
				</div>
				<div class="status" id="discoveryStatus"></div>
			</div>
		</div>

		<div id="successBox" style="display: none;" class="success-box">
			<h3>✓ Export Complete</h3>
			<p id="cookieCount"></p>
			<div class="path" id="outputPath"></div>
			<div class="button-row">
				<button onclick="openFolder()">Open Folder</button>
				<button onclick="openInBrowser()">Open in Browser</button>
			</div>
		</div>
	</div>

	<script>
		let state = { mode: 'export', browser: 'chrome', passphrase: '', isEncrypted: false, profiles: [], selectedProfiles: [] };
		let currentTab = 'export';

		async function updateState() {
			const data = await window.getState();
			state = JSON.parse(data);
			
			document.getElementById('progressFill').style.width = state.progress + '%';
			document.getElementById('status').textContent = state.status;
			document.getElementById('discoveryProgressFill').style.width = state.progress + '%';
			document.getElementById('discoveryStatus').textContent = state.status;
			
			if (state.progress === 100 && state.mode === 'export') {
				document.getElementById('exportBtn').disabled = true;
				document.getElementById('successBox').style.display = 'block';
				document.getElementById('cookieCount').textContent = 'Extracted ' + state.cookieCount + ' cookies';
				document.getElementById('outputPath').textContent = state.outputPath;
			}

			if (state.profiles.length > 0) {
				renderProfilesTable();
			}
		}

		function switchTab(tab) {
			currentTab = tab;
			window.setMode(tab);
			document.getElementById('tabExport').classList.toggle('active', tab === 'export');
			document.getElementById('tabDiscovery').classList.toggle('active', tab === 'discovery');
			document.getElementById('exportTab').style.display = tab === 'export' ? 'block' : 'none';
			document.getElementById('discoveryTab').style.display = tab === 'discovery' ? 'block' : 'none';
		}

		function setBrowser(browser) {
			state.browser = browser;
		}

		function setPassphrase(passphrase) {
			state.passphrase = passphrase;
			state.isEncrypted = passphrase !== '';
		}

		async function startExport() {
			document.getElementById('exportBtn').disabled = true;
			await window.startExport();
			setInterval(updateState, 200);
		}

		async function discoverProfiles() {
			await window.discoverProfiles();
			setInterval(updateState, 200);
		}

		function renderProfilesTable() {
			const tbody = document.getElementById('profilesBody');
			const browserFilter = document.getElementById('browserFilter').value;
			const search = document.getElementById('searchInput').value.toLowerCase();

			tbody.innerHTML = '';

			state.profiles.forEach(p => {
				if (browserFilter !== 'all' && p.browser !== browserFilter) return;
				if (search && !p.displayName.toLowerCase().includes(search)) return;

				const tr = document.createElement('tr');
				const isSelected = state.selectedProfiles.includes(p.profilePath);
				const statusBadge = p.isLocked 
					? '<span class="badge locked">Locked</span>' 
					: '<span class="badge">Available</span>';

				tr.innerHTML = 
					'<td><input type="checkbox" ' + (isSelected ? 'checked' : '') + ' onchange="toggleProfile(\\'' + p.profilePath + '\\', this.checked)"></td>' +
					'<td>' + p.browser + '</td>' +
					'<td>' + p.displayName + '</td>' +
					'<td>' + p.cookieCount + '</td>' +
					'<td>' + p.estimatedLogins + '</td>' +
					'<td>' + new Date(p.lastModified).toLocaleDateString() + '</td>' +
					'<td>' + statusBadge + '</td>' +
					'<td>' +
						'<button class="secondary" style="padding: 4px 8px; font-size: 11px;" onclick="validateProfile(\\'' + p.profilePath + '\\')" ' + (p.isLocked ? 'disabled' : '') + '>Validate</button>' +
					'</td>';
				tbody.appendChild(tr);
			});
		}

		function toggleProfile(profilePath, checked) {
			window.selectProfile(profilePath, checked);
		}

		function toggleAll() {
			const checked = document.getElementById('selectAll').checked;
			state.profiles.forEach(p => {
				if (!p.isLocked) {
					window.selectProfile(p.profilePath, checked);
				}
			});
		}

		function selectAllVisible() {
			const browserFilter = document.getElementById('browserFilter').value;
			const search = document.getElementById('searchInput').value.toLowerCase();
			state.profiles.forEach(p => {
				if (p.isLocked) return;
				if (browserFilter !== 'all' && p.browser !== browserFilter) return;
				if (search && !p.displayName.toLowerCase().includes(search)) return;
				if (!state.selectedProfiles.includes(p.profilePath)) {
					window.selectProfile(p.profilePath, true);
				}
			});
		}

		function filterProfiles() {
			renderProfilesTable();
		}

		async function exportSelected() {
			if (state.selectedProfiles.length === 0) {
				alert('No profiles selected');
				return;
			}
			await window.exportSelected();
			setInterval(updateState, 200);
		}

		async function exportAllAsZip() {
			alert('ZIP export not yet implemented - use Export Selected');
		}

		async function validateProfile(profilePath) {
			await window.validateProfile(profilePath);
			setInterval(updateState, 200);
		}

		function openFolder() {
			window.openFolder();
		}

		function openInBrowser() {
			window.openInBrowser();
		}

		// Initial state
		updateState();
	</script>
</body>
</html>
`
}
