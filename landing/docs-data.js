/*
 * IRIS Browser documentation content.
 * Each entry renders inside the Docs tab. Add or edit guides here — the sidebar,
 * search index, and previous/next navigation are generated automatically.
 */
window.IRIS_DOCS = [
  {
    id: "getting-started",
    group: "Start here",
    title: "Getting started",
    lede: "IRIS is a local-first anti-detect browser for operators who need to work from anywhere, as anyone. This guide takes you from download to your first isolated session.",
    keywords: "install setup first launch windows requirements onboarding data folder download",
    html: `
      <div class="doc-callout">
        <strong>Local-first by design.</strong> Profiles, cookies, proxy credentials and API tokens live on your machine. Nothing is uploaded to an IRIS account, and the app works without one.
      </div>

      <h2>What you need</h2>
      <ul>
        <li><strong>OS:</strong> Windows 10 or Windows 11 (x64).</li>
        <li><strong>Disk:</strong> about 600 MB for the app plus room for each profile's Chromium data.</li>
        <li><strong>Network:</strong> a direct connection, a proxy, or a system VPN — IRIS can use any of the three.</li>
        <li><strong>Optional:</strong> a local API client (curl, Python, Node) if you want to automate.</li>
      </ul>

      <h2>Install in three steps</h2>
      <ol class="doc-steps">
        <li><strong>Download the installer.</strong> Grab <code>IRIS-Browser-Setup-0.1.20.exe</code> from the Download tab.</li>
        <li><strong>Run it.</strong> Choose an install folder, finish setup, and let IRIS launch.</li>
        <li><strong>Create a profile.</strong> Give it a name, pick a fingerprint mode, attach a proxy if you have one, and press Launch.</li>
      </ol>

      <h2>Your first launch</h2>
      <p>The first time IRIS opens you'll see a short onboarding tour. After that, the workspace opens on <strong>Profiles</strong> with the main areas in the top bar:</p>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Area</th><th>What it's for</th></tr></thead>
        <tbody>
          <tr><td><strong>Profiles</strong></td><td>Create, import, organise and launch isolated browser identities.</td></tr>
          <tr><td><strong>Proxies &amp; VPN</strong></td><td>Store exit routes, check their health, and see which profiles use them.</td></tr>
          <tr><td><strong>Templates</strong></td><td>Bundle a fingerprint, folder, tags and proxy into a one-click setup.</td></tr>
          <tr><td><strong>Extensions</strong></td><td>Install extensions into profiles rather than your everyday browser.</td></tr>
          <tr><td><strong>Trash bin</strong></td><td>Recover deleted profiles for 30 days before they're purged.</td></tr>
          <tr><td><strong>Team</strong></td><td>Invite teammates, scope folder access and switch saved workspaces.</td></tr>
          <tr><td><strong>Action Log</strong></td><td>See what changed, when, and on which profile.</td></tr>
          <tr><td><strong>Settings</strong></td><td>Theme, API port and token, data directory, updates.</td></tr>
        </tbody>
      </table></div>

      <h2>Where your data lives</h2>
      <p>IRIS keeps a local SQLite database for profiles, folders, tags, proxies, templates, tasks, extensions and logs. Each launched profile gets its own Chromium user-data directory, so cookies, storage, cache and extensions never leak between identities.</p>

      <h2>Next steps</h2>
      <p>Ready to go deeper? <a href="#/docs/first-profile">Create your first profile</a>, then read <a href="#/docs/fingerprints">Fingerprints &amp; consistency</a> and <a href="#/docs/egress">Proxies &amp; egress</a>.</p>
    `
  },
  {
    id: "first-profile",
    group: "Start here",
    title: "Your first profile",
    lede: "A profile is a complete browser identity: its own cookies, storage, fingerprint, egress route, extensions and wallet vault. Here's how to build one properly.",
    keywords: "create new profile quick profile folder tags icon template launch import",
    html: `
      <h2>Create a profile</h2>
      <p>From <strong>Profiles</strong>, press <kbd>Ctrl</kbd> + <kbd>N</kbd> or click <strong>Create Profile</strong>. The panel on the right walks through four groups of settings.</p>

      <h3>Identity</h3>
      <ul>
        <li><strong>Profile icon &amp; name</strong> — a recognisable label, up to 20 characters.</li>
        <li><strong>Folder</strong> — for example E-commerce, Social or Crypto. Folders are colour-coded.</li>
        <li><strong>Description</strong> — an optional note that appears under the profile name.</li>
        <li><strong>Template</strong> — optionally start from a saved template so every field is pre-filled.</li>
      </ul>

      <h3>Fingerprint</h3>
      <p>Choose one of four modes: <strong>Preset</strong> (for example Windows 11 + Chrome 131), <strong>Random</strong> (plausible values generated for you), <strong>Manual</strong> (exact control over every field), or <strong>Remote</strong> (reconstructed from an imported <code>.irisport</code> bundle).</p>

      <h3>Network</h3>
      <p>Attach a saved proxy or VPN, or leave the profile on your direct connection. When you attach a proxy, set the expected country, city and timezone. IRIS checks the real exit before every launch.</p>

      <h3>Startup</h3>
      <p>Optionally add start URLs and bookmarks. When a profile is closed, its open tabs are remembered and restored the next time it launches.</p>

      <h2>Quick Profile</h2>
      <p>In a hurry? Use the <strong>Quick Profile</strong> split button (or <kbd>Alt</kbd> + <kbd>Q</kbd>). Pick a country and timezone, and IRIS creates a ready-to-run profile without opening the full panel.</p>

      <h2>Launch and stop</h2>
      <p>Press the play button on a row, double-click the profile, or select it and press <kbd>Ctrl</kbd> + <kbd>Enter</kbd>. IRIS runs a pre-flight egress check, applies cookies and fingerprint signals, then opens Chromium with the profile's own window and taskbar entry.</p>
      <p>To stop a session, press the stop button or <kbd>Alt</kbd> + <kbd>E</kbd>. Cookies rotated during the session are written back to the profile.</p>

      <div class="doc-callout">
        <strong>Deleted by accident?</strong> Profiles move to <strong>Trash bin</strong> first and stay recoverable for 30 days before auto-purge.
      </div>

      <h2>Organise at scale</h2>
      <p>Use folders, tags, search and filters to keep large lists manageable. Select multiple rows to move, tag, launch, stop or delete them in one action. The <strong>Columns</strong> menu lets you choose which fields are visible.</p>
    `
  },
  {
    id: "fingerprints",
    group: "Start here",
    title: "Fingerprints & consistency",
    lede: "A fingerprint is only useful if every signal agrees with every other signal. IRIS generates, injects and validates the whole stack before the first page loads.",
    keywords: "canvas webgl audio fonts webrtc user agent platform timezone locale consistency health score verifier preset random manual remote",
    html: `
      <h2>The four modes</h2>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Mode</th><th>Best for</th><th>How it works</th></tr></thead>
        <tbody>
          <tr><td><strong>Preset</strong></td><td>Fast, realistic identities</td><td>Pick from 20+ coherent combinations such as Windows 11 + Chrome 131, macOS Sonoma + Chrome 131, Ubuntu 22.04 + Chrome 130, or Android 14 + Chrome 131.</td></tr>
          <tr><td><strong>Random</strong></td><td>Scale and variety</td><td>Generates plausible values for UA, platform, screen, CPU cores, memory, WebGL, fonts and more — then validates them for consistency.</td></tr>
          <tr><td><strong>Manual</strong></td><td>Exact control</td><td>Set the user agent, platform, screen dimensions, hardware, WebGL details, font set and WebRTC mode yourself.</td></tr>
          <tr><td><strong>Remote</strong></td><td>Client sessions</td><td>Rebuilds the fingerprint from a client's <code>.irisport</code> bundle. Your own hardware does not leak into the profile; incomplete fields fall back to a consistent preset.</td></tr>
        </tbody>
      </table></div>

      <h2>Signals IRIS aligns</h2>
      <ul>
        <li>User-Agent, Client Hints, platform and vendor</li>
        <li>Canvas, WebGL vendor/renderer, audio and font metrics</li>
        <li>Screen size, pixel ratio, colour depth, CPU cores and device memory</li>
        <li>Timezone, locale, languages and <code>Intl</code> formatting</li>
        <li>WebRTC leak protection and media device enumeration</li>
        <li>Hardware concurrency, battery, touch points and other secondary signals</li>
      </ul>

      <h2>What the consistency engine checks</h2>
      <p>Before launch, the validator compares signals against each other. Examples of mismatches it catches:</p>
      <ul>
        <li>A macOS user agent reporting a <code>Win32</code> platform.</li>
        <li>Chrome without the expected <code>Google Inc.</code> vendor.</li>
        <li><code>availHeight</code> larger than <code>height</code>, or an implausible pixel ratio.</li>
        <li>CPU cores or memory outside a believable range.</li>
        <li>A GPU vendor that doesn't match the operating system.</li>
        <li>Platform-specific fonts missing, or a locale absent from the language list.</li>
      </ul>

      <h2>Injection before the first byte</h2>
      <p>Fingerprint patches are applied to every frame, including out-of-process iframes, restored tabs and new tabs. HTTP headers, Client Hints, locale and timezone are aligned with the spoofed fingerprint, so the JavaScript surface and the network surface tell the same story.</p>

      <h2>Verify a profile</h2>
      <p>Open the profile's Fingerprint tab and choose <strong>Verify</strong> to run the built-in verifier page. It checks the live browser against the stored fingerprint and reports any drift. Pair it with the health score to see how the fingerprint, egress and cookies work together.</p>

      <div class="doc-callout">
        <strong>Rule of thumb:</strong> change one thing at a time. If a site rejects a profile, check timezone, language and exit country first — those three account for most mismatches.
      </div>
    `
  },
  {
    id: "egress",
    group: "Network & sessions",
    title: "Proxies & egress",
    lede: "Every identity needs an exit that matches its story. IRIS stores proxies, checks their health, and blocks launches when the real route disagrees with the expected geography.",
    keywords: "proxy socks5 http https ssh vpn direct egress geoip timezone preflight check health mismatch scheduler",
    html: `
      <h2>Proxy types</h2>
      <p>IRIS supports <strong>HTTP</strong>, <strong>HTTPS</strong>, <strong>SOCKS5</strong> and <strong>SSH</strong> proxies, with optional username/password authentication. Credentials are encrypted at rest with the operating system's secure storage.</p>

      <h2>Add a proxy</h2>
      <ol class="doc-steps">
        <li>Open <strong>Proxies &amp; VPN</strong> and click <strong>Add proxy</strong>.</li>
        <li>Enter a label, protocol, host, port and credentials (if required).</li>
        <li>Click <strong>Check proxy</strong> to test connectivity and detect the exit country, city, ISP and connection type.</li>
        <li>Save it. The proxy is now available in every profile's Network selector.</li>
      </ol>
      <p>You can also paste a list with <strong>Bulk Add</strong> or import from a URL or CSV.</p>

      <h2>Reading proxy health</h2>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Signal</th><th>Meaning</th></tr></thead>
        <tbody>
          <tr><td><span class="doc-dot ok"></span> Healthy</td><td>The proxy responds and the exit IP type looks clean.</td></tr>
          <tr><td><span class="doc-dot warn"></span> Caution</td><td>Commercial VPN range or datacenter IP — usable, but easier to flag.</td></tr>
          <tr><td><span class="doc-dot bad"></span> Failed</td><td>No response, bad credentials, or a mismatch with the saved geo.</td></tr>
          <tr><td><span class="doc-dot idle"></span> Unchecked</td><td>Saved but not tested yet, or stale after 13+ hours.</td></tr>
        </tbody>
      </table></div>

      <h2>Egress modes</h2>
      <ul>
        <li><strong>Proxy</strong> — all profile traffic leaves through the assigned proxy. Expected geography is compared with the real exit.</li>
        <li><strong>VPN</strong> — uses your system VPN. IRIS polls the OS egress every 60 seconds and only lets matching profiles launch.</li>
        <li><strong>Direct</strong> — uses your real connection. Useful for local work, shown with an amber badge because your real IP is exposed.</li>
      </ul>

      <h2>Pre-flight guard</h2>
      <p>When you press Launch, IRIS checks the actual egress against the profile's expected country, region, city and timezone. It also looks at IP type and timezone alignment. If something disagrees, the launch is paused with a clear explanation and a choice: fix the route, or launch anyway when the warning is non-blocking.</p>

      <h2>VPN session scheduler</h2>
      <p>For VPN-mode profiles, IRIS shows which profiles are launchable under the current VPN location and greys out the rest. If the VPN exit changes while a session is running, a red banner appears — IRIS never kills your session behind your back. You decide.</p>

      <div class="doc-callout">
        <strong>Auth proxies on loopback?</strong> IRIS uses a local relay so authenticated HTTP/SOCKS proxies work even with Chromium's loopback restrictions.
      </div>
    `
  },
  {
    id: "import",
    group: "Network & sessions",
    title: "Cookies & browser import",
    lede: "Re-injecting cookies is no longer enough. IRIS can bring a real browser profile across whole — session, storage, extensions, wallet vaults and all.",
    keywords: "cookies netscape json editthiscookie playwright import browser chrome edge brave firefox vivaldi opera session passwords history autofill wallets localstorage indexeddb service worker",
    html: `
      <h2>Import a real browser profile</h2>
      <p>Open <strong>Profiles → Import</strong> and choose <strong>Import from This Machine</strong>. IRIS scans installed browsers — Chrome, Edge, Brave, Vivaldi, Opera, Firefox and Chromium forks — and lists every profile it finds with cookie count, estimated logged-in sites and last-modified time.</p>
      <p>Select the profiles you want and import. IRIS reads the source read-only; your everyday browser is not modified.</p>

      <h2>What arrives with the session</h2>
      <div class="doc-grid-2">
        <ul>
          <li>Cookies and local storage</li>
          <li>Passwords and autofill entries</li>
          <li>Cards and saved addresses</li>
          <li>Browsing history</li>
        </ul>
        <ul>
          <li>Extensions and extension state</li>
          <li>Wallet vaults and encrypted keys</li>
          <li>IndexedDB and Service Workers</li>
          <li>Fingerprint, timezone and language</li>
        </ul>
      </div>
      <p>The result is a profile that looks to the site like the same browser that was already signed in — not a fresh container with a handful of pasted cookies.</p>

      <h2>Cookie formats</h2>
      <p>When you need to move cookies by hand, IRIS accepts five common formats in the profile's Cookies tab:</p>
      <ul>
        <li>Netscape <code>cookies.txt</code></li>
        <li>EditThisCookie JSON export</li>
        <li>Playwright storage state JSON</li>
        <li>Generic JSON cookie arrays</li>
        <li><code>document.cookie</code> header strings</li>
      </ul>
      <p>Cookies are stored per profile in SQLite and applied over CDP before the first navigation. Rotated session cookies are synced back when the profile stops.</p>

      <h2>Exporting cookies</h2>
      <p>Open a profile's Cookies tab and export as JSON or Netscape format. This is useful for backups, debugging, or moving a single site's session into another tool.</p>

      <h2>Wallet vaults</h2>
      <p>When a source browser has an extension wallet, IRIS carries its vault into the imported profile and can recover the vault so the wallet opens already configured. Treat imported profiles as sensitive: they contain live sessions.</p>

      <div class="doc-callout">
        <strong>Client machines:</strong> for remote sessions, use an <a href="#/docs/bundles"><code>.irisport</code> bundle</a> instead. It packages cookies, storage, fingerprint seed and client egress into one encrypted file.
      </div>
    `
  },
  {
    id: "bundles",
    group: "Network & sessions",
    title: "Bundles & wallet vaults",
    lede: "Two portable formats: .irisport brings a client's live session to your desk, and .iris lets you back up or move an IRIS profile between machines.",
    keywords: "irisport iris bundle export import remote encrypted passphrase aes manifest wallet vault recovery",
    html: `
      <h2><code>.irisport</code> — remote ingestion</h2>
      <p>An <code>.irisport</code> file is a ZIP bundle created on a client's machine and imported by an operator. It transfers a real browser session without asking the client to share passwords.</p>
      <ol class="doc-steps">
        <li>In <strong>Profiles</strong>, click <strong>Import Remote</strong> and choose the <code>.irisport</code> file.</li>
        <li>If it is passphrase-protected, enter the passphrase.</li>
        <li>Review the import screen: source browser and OS, cookie count, localStorage origins, fingerprint completeness, client egress (city, country, IP type) and any proxy hint.</li>
        <li>Choose an egress mode: use a proxy matching the client's geography, use your VPN, or use a direct connection.</li>
        <li>Click <strong>Create Profile</strong>. The profile is rebuilt with remote fingerprint mode.</li>
      </ol>

      <h3>What's inside</h3>
      <pre><code>.irisport
├─ manifest.json       format version, source, timestamps
├─ cookies.json        cookies (AES-256-GCM when encrypted)
├─ localstorage.json   origin → key/value pairs
├─ fingerprint.json    seed captured from the client machine
├─ egress.json         client city, country, IP type
├─ meta.json           SHA-256 checksums
└─ README.txt          instructions for the client</code></pre>

      <h3>Security</h3>
      <ul>
        <li>Optional passphrase encryption with AES-256-GCM.</li>
        <li>Keys derived from the passphrase with SHA-256.</li>
        <li>Client-side keys are read through the OS keychain (DPAPI, Keychain, libsecret).</li>
        <li>Master keys are never written to disk; they are only held in memory during extraction.</li>
      </ul>

      <h2><code>.iris</code> — profile export</h2>
      <p>Use the download icon on any profile row to export an <code>.iris</code> bundle. Choose whether to include cookies, proxy credentials and a passphrase.</p>
      <pre><code>.iris
├─ manifest.json         profile metadata
├─ cookies.json          profile cookies
├─ fingerprint.json      fingerprint data
├─ fingerprint_seed.json reproducible seed
├─ localstorage.json     localStorage data
├─ proxy.json            proxy config (encrypted if enabled)
└─ meta.json             checksums</code></pre>
      <p>Import an <code>.iris</code> file on another IRIS installation to restore a profile, keep a backup, or hand a session to a teammate.</p>

      <h2>Wallet vault recovery</h2>
      <p>Imported profiles can carry extension wallet vaults. IRIS detects the vault, stores it with the profile, and restores it into the profile's browser data so the wallet extension finds its accounts on first open. Vault material stays local and encrypted.</p>

      <div class="doc-callout">
        <strong>Handle with care.</strong> Both formats can contain live sessions. Share them over a trusted channel and prefer passphrase encryption whenever a bundle leaves your machine.
      </div>
    `
  },
  {
    id: "api",
    group: "Automate",
    title: "Local API",
    lede: "A local JSON API for automation clients. It binds to 127.0.0.1 only, uses Bearer tokens, and exposes profiles, cookies, proxies, templates, tasks and extensions.",
    keywords: "api rest curl localhost 50325 bearer token automation cdp websocket batch one-time rate limit endpoints",
    html: `
      <h2>Base URL &amp; auth</h2>
      <p>The API is enabled by default and listens on <code>127.0.0.1</code> only. The default base URL is:</p>
      <pre><code>http://127.0.0.1:50325/api/v1</code></pre>
      <p>Change the port or disable the API in <strong>Settings → API</strong>. Every request except CORS preflight must send the token shown there (or a token created in the <code>api_tokens</code> table):</p>
      <pre><code>Authorization: Bearer &lt;token&gt;</code></pre>
      <p>Missing or invalid tokens receive <code>401 { "error": "Unauthorized" }</code>.</p>

      <h2>Quick start</h2>
      <pre><code># Check the server
curl http://127.0.0.1:50325/api/v1/status \\
  -H "Authorization: Bearer $IRIS_TOKEN"

# Create a profile
curl -X POST http://127.0.0.1:50325/api/v1/profiles \\
  -H "Authorization: Bearer $IRIS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Atelier Nord","fingerprint_mode":"preset","fingerprint_preset_id":"win11-chrome131"}'

# Launch it
curl -X POST http://127.0.0.1:50325/api/v1/profiles/&lt;id&gt;/start \\
  -H "Authorization: Bearer $IRIS_TOKEN"

# Get its CDP WebSocket
curl http://127.0.0.1:50325/api/v1/profiles/&lt;id&gt;/ws \\
  -H "Authorization: Bearer $IRIS_TOKEN"</code></pre>

      <h2>Endpoint overview</h2>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Method</th><th>Path</th><th>Description</th></tr></thead>
        <tbody>
          <tr><td><code>GET</code></td><td><code>/status</code></td><td>Server status, counts, API version, uptime, running instances.</td></tr>
          <tr><td><code>GET</code></td><td><code>/health</code></td><td>Lightweight health check.</td></tr>
          <tr><td><code>GET</code></td><td><code>/profiles</code></td><td>List profiles. Filters: <code>search</code>, <code>folder_id</code>, <code>tag_id</code>, <code>archived</code>, <code>limit</code>, <code>offset</code>, <code>sort</code>, <code>order</code>.</td></tr>
          <tr><td><code>POST</code></td><td><code>/profiles</code></td><td>Create a profile. Accepts all profile fields plus <code>tags</code>.</td></tr>
          <tr><td><code>GET</code> <code>PATCH</code> <code>DELETE</code></td><td><code>/profiles/:id</code></td><td>Read, update or soft-delete (<code>?permanent=true</code> to purge).</td></tr>
          <tr><td><code>POST</code></td><td><code>/profiles/:id/start</code> · <code>/stop</code></td><td>Launch or stop a profile.</td></tr>
          <tr><td><code>GET</code></td><td><code>/profiles/:id/ws</code></td><td>CDP WebSocket endpoint for a running profile.</td></tr>
          <tr><td><code>POST</code></td><td><code>/profiles/:id/clone</code></td><td>Clone a profile. Body: <code>{ "count": 1 }</code>.</td></tr>
          <tr><td><code>POST</code></td><td><code>/profiles/batch</code></td><td>Batch <code>start</code>, <code>stop</code>, <code>delete</code>, <code>tag</code> or <code>folder</code>.</td></tr>
          <tr><td><code>POST</code></td><td><code>/profiles/one-time</code></td><td>Create, launch and auto-delete an ephemeral profile.</td></tr>
          <tr><td><code>GET</code> <code>PUT</code></td><td><code>/profiles/:id/cookies</code></td><td>List cookies or replace/import a cookie array.</td></tr>
          <tr><td><code>GET</code></td><td><code>/profiles/:id/cookies/export</code></td><td>Export as <code>?format=json</code> or <code>?format=netscape</code>.</td></tr>
          <tr><td><code>GET</code> <code>POST</code> <code>PATCH</code> <code>DELETE</code></td><td><code>/folders</code> · <code>/tags</code> · <code>/proxies</code> · <code>/templates</code> · <code>/tasks</code> · <code>/extensions</code></td><td>Manage workspace resources. Proxies also support <code>POST /proxies/:id/check</code>; templates support <code>POST /templates/:id/activate</code>; tasks support <code>POST /tasks/:id/resolve</code>.</td></tr>
        </tbody>
      </table></div>

      <h2>Conventions &amp; limits</h2>
      <ul>
        <li>JSON in, JSON out; field names use <code>snake_case</code>.</li>
        <li>Errors return <code>{ "error": "..." }</code> with <code>400</code>, <code>401</code>, <code>404</code>, <code>409</code>, <code>413</code>, <code>429</code> or <code>500</code>.</li>
        <li>Rate limit: <strong>120 requests per minute per token</strong>. A <code>429</code> response includes <code>Retry-After</code>.</li>
        <li>Request bodies are capped at 5 MB.</li>
        <li>CORS preflight is supported; <code>OPTIONS</code> returns <code>204</code>.</li>
      </ul>

      <div class="doc-callout">
        <strong>Full reference:</strong> the complete request and response examples live in <code>docs/API.md</code> in the repository. The local API is included with the one-time IRIS licence; see <a href="#/pricing">Pricing</a>.
      </div>
    `
  },
  {
    id: "templates-tasks",
    group: "Automate",
    title: "Templates & tasks",
    lede: "Templates turn a proven setup into one click. Tasks keep follow-ups attached to the profile they belong to.",
    keywords: "template tasks reusable setup folder tags proxy start urls active task resolve upcoming triggered",
    html: `
      <h2>Templates</h2>
      <p>A template bundles everything needed to create a consistent profile: fingerprint mode and preset, OS, screen, proxy or proxy pool, folder, tags, start URLs, bookmarks, extensions and optional password protection.</p>

      <h3>Create a template</h3>
      <ol class="doc-steps">
        <li>Open <strong>Templates</strong> and click <strong>Create Template</strong>.</li>
        <li>Name it and choose what should be fixed and what should be randomised per profile.</li>
        <li>Optionally attach one proxy or a pool of proxies, a folder, tags and start URLs.</li>
        <li>Save. The template appears in every profile's Template selector and on the Templates page.</li>
      </ol>

      <h3>Starter setups</h3>
      <p>New workspaces include starter ideas you can save as templates: <strong>Clean Windows</strong> for neutral browsing, <strong>US E-commerce</strong> for marketplace and checkout flows, <strong>Social Media</strong> for creator channels, and <strong>Crypto &amp; Airdrops</strong> for launchpad research.</p>

      <h3>Use a template</h3>
      <p>Click <strong>+ Profile</strong> on a template row to create a profile with every field pre-filled, or pick the template inside the New Profile panel. The template's active switch marks which setup is used for one-click creations.</p>

      <h2>Tasks</h2>
      <p>Tasks are lightweight reminders attached to a profile — a warm-up step, a cookie refresh, a follow-up to resolve. Open the Tasks view or a profile's Tasks tab to see what's upcoming and what has triggered.</p>
      <ul>
        <li><strong>Create</strong> a task with a due time and note.</li>
        <li><strong>Resolve</strong> it when done; resolved tasks stay in the profile's history.</li>
        <li>Task counts appear on each profile row and in the Tasks navigation badge.</li>
      </ul>

      <h2>Automating templates and tasks</h2>
      <p>Both are exposed through the local API: <code>/templates</code> supports list, create, update, delete and <code>POST /templates/:id/activate</code>; <code>/tasks</code> supports list, create, update, delete and <code>POST /tasks/:id/resolve</code>. See the <a href="#/docs/api">Local API</a> guide.</p>
    `
  },
  {
    id: "shortcuts",
    group: "Automate",
    title: "Keyboard shortcuts",
    lede: "Keep your hands on the keyboard. These are the shortcuts IRIS listens for across the workspace.",
    keywords: "keyboard hotkeys shortcuts ctrl alt shift quick profile launch stop delete proxy tags export navigation",
    html: `
      <h2>Profiles &amp; launching</h2>
      <div class="doc-table-wrap"><table class="doc-table shortcut-table">
        <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
        <tbody>
          <tr><td><kbd>Ctrl</kbd> + <kbd>N</kbd></td><td>New profile</td></tr>
          <tr><td><kbd>Ctrl</kbd> + <kbd>F</kbd></td><td>Focus the profile search</td></tr>
          <tr><td><kbd>Ctrl</kbd> + <kbd>Enter</kbd></td><td>Launch the selected profile</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>Q</kbd></td><td>Quick Profile</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>W</kbd></td><td>Launch selected</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>E</kbd></td><td>Stop selected</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>D</kbd></td><td>Delete selected (moves to Trash bin)</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>R</kbd></td><td>Set proxy for selected</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>C</kbd></td><td>Set tags for selected</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>A</kbd></td><td>Toggle tags panel</td></tr>
          <tr><td><kbd>Alt</kbd> + <kbd>X</kbd></td><td>Export selected profiles</td></tr>
        </tbody>
      </table></div>

      <h2>Navigate</h2>
      <div class="doc-table-wrap"><table class="doc-table shortcut-table">
        <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
        <tbody>
          <tr><td><kbd>Shift</kbd> + <kbd>1</kbd></td><td>Profiles</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>2</kbd></td><td>New profile</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>3</kbd></td><td>Settings</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>4</kbd></td><td>Proxies &amp; VPN</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>5</kbd></td><td>Templates</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>6</kbd></td><td>New template</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>R</kbd></td><td>Refresh current view</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>A</kbd></td><td>Select all rows</td></tr>
          <tr><td><kbd>Shift</kbd> + <kbd>L</kbd></td><td>Cycle language</td></tr>
          <tr><td><kbd>Esc</kbd></td><td>Close drawer, modal or panel</td></tr>
        </tbody>
      </table></div>

      <div class="doc-callout">
        <strong>On macOS</strong> the same bindings use <kbd>Cmd</kbd> in place of <kbd>Ctrl</kbd>. Single-key shortcuts pause while you are typing in an input, while <kbd>Alt</kbd> and <kbd>Shift</kbd> combinations still work.
      </div>
    `
  },
  {
    id: "limits",
    group: "Reference",
    title: "Health score & limits",
    lede: "How IRIS scores a profile's stealth, and the practical limits you'll meet across the licence and the local API.",
    keywords: "health score ip stability timezone fingerprint completeness cookie freshness webrtc leak licence limits trash purge api rate",
    html: `
      <h2>How the health score works</h2>
      <p>Every profile can be scored from 0 to 100. The score is context-aware: the same fingerprint can score differently depending on the egress it actually uses.</p>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Signal</th><th>Points</th><th>How it's earned</th></tr></thead>
        <tbody>
          <tr><td>IP stability</td><td>25</td><td>Residential IP earns full points; VPN earns partial; datacenter earns none.</td></tr>
          <tr><td>Timezone / IP alignment</td><td>25</td><td>The profile's timezone matches the geography of its exit IP.</td></tr>
          <tr><td>Fingerprint completeness</td><td>20</td><td>All required fingerprint fields are present and internally consistent.</td></tr>
          <tr><td>Cookie freshness</td><td>15</td><td>Recent, valid cookies for the profile's sites.</td></tr>
          <tr><td>WebRTC leak status</td><td>15</td><td>No local or public IP leaks through WebRTC.</td></tr>
        </tbody>
      </table></div>
      <p>A typical readout looks like: <em>“Score 82 — PROXY mode, Frankfurt residential IP, aligned.”</em></p>

      <h2>Workspace limits</h2>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Limit</th><th>Value</th><th>Notes</th></tr></thead>
        <tbody>
          <tr><td>Trash retention</td><td>30 days</td><td>Deleted profiles are auto-purged after 30 days. Purge manually at any time.</td></tr>
          <tr><td>API rate limit</td><td>120 requests / minute / token</td><td>Exceeding it returns <code>429</code> with <code>Retry-After</code>.</td></tr>
          <tr><td>API request body</td><td>5 MB</td><td>Larger bodies return <code>413</code>.</td></tr>
          <tr><td>API binding</td><td><code>127.0.0.1</code> only</td><td>Not reachable from other machines unless you put your own tunnel in front.</td></tr>
          <tr><td>Default API port</td><td><code>50325</code></td><td>Configurable in Settings → API.</td></tr>
          <tr><td>VPN egress poll</td><td>every 60 seconds</td><td>Used for the VPN session scheduler.</td></tr>
        </tbody>
      </table></div>

      <h2>Licence</h2>
      <p>IRIS is licensed with a single one-time payment — no subscription and no tiers:</p>
      <div class="doc-table-wrap"><table class="doc-table">
        <thead><tr><th>Licence</th><th>Price</th><th>What it covers</th></tr></thead>
        <tbody>
          <tr><td><strong>IRIS Browser Licence</strong></td><td><strong>$100</strong> one-time</td><td>The full Windows app and every feature: identity, egress, import, bundles, templates, tasks, local API and team workspace. No monthly or yearly billing.</td></tr>
        </tbody>
      </table></div>
      <p>See <a href="#/pricing">Pricing</a> for everything included in the licence.</p>
    `
  },
  {
    id: "troubleshooting",
    group: "Reference",
    title: "Troubleshooting",
    lede: "The fixes operators reach for most: launch guards, sign-in loops, proxy failures and API errors.",
    keywords: "fix problem error egress mismatch blocked launch vpn changed api 401 429 proxy failed slow import wallet sign in google",
    html: `
      <h2>Launch is blocked with an egress mismatch</h2>
      <p><strong>What you'll see:</strong> the launch dialog reports that the real exit doesn't match the expected country, city or timezone.</p>
      <ul>
        <li>Open <strong>Proxies &amp; VPN</strong> and check the assigned proxy. If it failed, fix or replace it.</li>
        <li>Compare the profile's expected geography with the proxy's detected country and timezone.</li>
        <li>If you're in VPN mode, confirm the system VPN is connected to the expected location.</li>
        <li>If you accept the risk, use the launch-anyway action on non-blocking warnings.</li>
      </ul>

      <h2>A site still asks to verify the login</h2>
      <ul>
        <li>Check that the timezone, language and exit country all agree.</li>
        <li>Use <strong>Fingerprint → Verify</strong> to confirm the live browser matches the stored fingerprint.</li>
        <li>For imported profiles, prefer <strong>Import from This Machine</strong> or an <code>.irisport</code> bundle over pasting cookies — the full session matters.</li>
        <li>Check the health score: low cookie freshness or WebRTC leaks can explain extra challenges.</li>
      </ul>

      <h2>A proxy fails its check</h2>
      <ul>
        <li>Re-enter the password — special characters in credentials are a common cause.</li>
        <li>Try the matching protocol (HTTP vs HTTPS vs SOCKS5). Not every provider supports every mode on every port.</li>
        <li>Authenticated proxies are routed through a local relay automatically; no extra setup is needed.</li>
      </ul>

      <h2>The API returns 401 or 429</h2>
      <ul>
        <li><code>401 Unauthorized</code> — send <code>Authorization: Bearer &lt;token&gt;</code> with the token from Settings → API, and check the API is enabled.</li>
        <li><code>429 Too Many Requests</code> — you've hit 120 requests per minute for that token. Wait for the seconds in <code>Retry-After</code>.</li>
        <li>Connection refused — confirm the port in Settings → API and that IRIS is running. The server binds to <code>127.0.0.1</code> only.</li>
      </ul>

      <h2>An encrypted bundle won't import</h2>
      <ul>
        <li>Confirm the passphrase is exact; bundles use AES-256-GCM with a SHA-256-derived key and no recovery.</li>
        <li>Re-download or re-copy the file if <code>meta.json</code> checksum validation fails.</li>
      </ul>

      <h2>A profile won't start</h2>
      <ul>
        <li>Stop any orphaned process for that profile from the row menu, then try again.</li>
        <li>Check free disk space — each Chromium user-data directory grows with use.</li>
        <li>Open <strong>Action Log</strong> for the most recent error recorded against the profile.</li>
      </ul>

      <div class="doc-callout">
        <strong>Still stuck?</strong> The <a href="#/faq">FAQ</a> covers licensing and product questions, and the Action Log is the fastest place to see what IRIS actually did.
      </div>
    `
  }
];
