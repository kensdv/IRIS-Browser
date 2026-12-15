# IRIS Browser — marketing landing site

A standalone, zero-build static site for IRIS Browser at **irisbrowser.vip**. Pure HTML, CSS and vanilla JS with self-hosted fonts and real product screenshots captured from the installed Windows app.

## Run it

From the repository root:

```bash
npm run landing
# or
node landing/serve.mjs
```

Open <http://127.0.0.1:4180>. Set `PORT` to use another port (`PORT=5000 node landing/serve.mjs`).

The server is zero-dependency and does two things:

- serves everything in `landing/` at `/`
- maps `/download/*` to `../release/*` for local testing of the installer route

The installer buttons point directly at the GitHub release asset (`https://github.com/kensdv/IRIS-Browser/releases/download/v0.1.20/IRIS-Browser-Setup-0.1.20.exe`), so the site works on GitHub Pages, Cloudflare Pages or any static host. `_redirects` keeps the legacy `/download/*` path working on Cloudflare Pages.

## Deployment

- **GitHub Pages** — `.github/workflows/pages.yml` publishes `landing/` on pushes to `master` that touch the site. The custom domain is `irisbrowser.vip`.
- **Cloudflare** — the domain's DNS lives in Cloudflare; point the apex at GitHub Pages' A records (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`) and `www` CNAME to `kensdv.github.io`.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | All views and markup: Home, Features, Pricing, Docs shell, FAQ, Download, footer, icon sprite. |
| `styles.css` | The “Observatory” theme — tokens, components, responsive rules, reduced-motion handling. |
| `app.js` | Hash router, mobile menu, tab indicator, reveal-on-scroll, screenshot gallery, film controls, docs search + rendering, copy buttons, toast. |
| `docs-data.js` | Documentation content (`window.IRIS_DOCS`). Sidebar, search index and prev/next pager are generated from it. |
| `capture-app.js` | Playwright script that launches the installed IRIS Browser against a throwaway user-data folder and captures fresh app screenshots. |
| `serve.mjs` | Zero-dependency static server with `/download/` mapping. |
| `assets/img/` | Fresh app screenshots (`app-*.png`), Aura logo, favicon and promo poster/cover. |
| `assets/fonts/` | Self-hosted Manrope, JetBrains Mono and Instrument Serif (woff2). |
| `assets/iris-promo.mp4` | Promo film embedded on Home. |

## Views and routes

The site uses hash routing so it works on any static host without rewrite rules:

- `#/home`
- `#/features`
- `#/pricing`
- `#/docs` and `#/docs/<doc-id>` (for example `#/docs/api`)
- `#/faq`
- `#/download`

Unknown doc ids fall back to `getting-started`.

## Editing content

### Pricing

Pricing is a **one-time $100 payment for the IRIS Browser licence** — no subscription and no tiers. Edit the copy in the Pricing view of `index.html` and the matching licence answers in the FAQ view (`#/faq`), plus the `Licence` section of `docs-data.js` (`limits` guide) if anything changes.

The download card lists `One-time · $100`; keep that in sync with the Pricing view.

### Docs

Add or edit a guide in `docs-data.js`:

```js
{
  id: "my-guide",          // used in #/docs/my-guide
  group: "Start here",     // groups the sidebar
  title: "My guide",
  lede: "One-sentence summary shown under the title and in search.",
  keywords: "extra search terms",
  html: `<h2>Section</h2><p>...</p>`
}
```

The sidebar, result count, search index and previous/next links update automatically. Search covers title, group, lede, keywords and body text. Code blocks (`<pre>`) get a copy button automatically.

### Screenshots

To regenerate the real app screenshots from the installed build (`%LOCALAPPDATA%\Programs\IRIS Browser\IRIS Browser.exe`):

```bash
node landing/capture-app.js
```

The script:

- launches the installed app with `--user-data-dir` pointing at a temporary folder (`%TEMP%\iris-landing-capture`), so real user data is untouched
- seeds a small set of fictional demo profiles, proxies, folders, tags and templates (`Atelier Nord`, `Maison Lumen`, etc.)
- forces the dark Aura theme and a 1440×900 content window
- walks the main tabs and saves `app-profiles.png`, `app-proxies.png`, `app-templates.png`, `app-team.png`, `app-log.png`, `app-settings.png` and `app-create-profile.png` into `assets/img/`

Set `IRIS_CAPTURE_KEEP=1` to reuse the temporary user-data folder between runs.

## Notes

- The site is self-contained; no build step, bundler or runtime dependencies.
- Testimonials and seeded demo data in screenshots are illustrative fiction, not real customers.
- Download buttons link straight to the GitHub release asset, so they work on any host without a server-side `/download/` mapping.
- Animations and the promo film respect `prefers-reduced-motion`.
- Installer details (version 0.1.20, 148.7 MB, SHA-256) are shown on the Download view; update them in `index.html` when a new release ships.
