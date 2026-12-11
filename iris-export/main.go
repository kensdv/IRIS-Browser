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
	Browser     string  `json:"browser"`
	Progress    float64 `json:"progress"`
	Status      string  `json:"status"`
	OutputPath  string  `json:"outputPath"`
	Passphrase  string  `json:"passphrase"`
	IsEncrypted bool    `json:"isEncrypted"`
	CookieCount int     `json:"cookieCount"`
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
		Browser:    "chrome",
		Progress:   0,
		Status:     "Ready",
		OutputPath: "",
		Passphrase: "",
	}

	w := webview.NewWithOptions(webview.WebViewOptions{
		Title:  "IRIS Browser Export Agent",
		Width:  600,
		Height: 500,
		Resizable: true,
	})

	w.Bind("getState", func() string {
		data, _ := json.Marshal(state)
		return string(data)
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
		.container { max-width: 560px; margin: 0 auto; }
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
			width: 100%;
			padding: 12px;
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
	</style>
</head>
<body>
	<div class="container">
		<h1>IRIS Browser Export Agent</h1>
		<p class="subtitle">Extract your browser session data for secure transfer</p>
		
		<div class="warning">
			⚠️ This file contains your active login sessions. Send it only to your trusted operator via a secure channel.
		</div>

		<div class="section">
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
		let state = { browser: 'chrome', passphrase: '', isEncrypted: false };

		async function updateState() {
			const data = await window.getState();
			state = JSON.parse(data);
			
			document.getElementById('progressFill').style.width = state.progress + '%';
			document.getElementById('status').textContent = state.status;
			
			if (state.progress === 100) {
				document.getElementById('exportBtn').disabled = true;
				document.getElementById('successBox').style.display = 'block';
				document.getElementById('cookieCount').textContent = 'Extracted ' + state.cookieCount + ' cookies';
				document.getElementById('outputPath').textContent = state.outputPath;
			}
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
