/* IRIS Browser landing — navigation, docs, gallery, film, pricing and motion. */
(function () {
  "use strict";

  document.documentElement.classList.add("js");

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ------------------------------------------------------------------ */
  /* Toast                                                              */
  /* ------------------------------------------------------------------ */
  const toastEl = $("#toast");
  let toastTimer = 0;
  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove("is-visible"), 2200);
  }

  /* ------------------------------------------------------------------ */
  /* Mobile menu                                                        */
  /* ------------------------------------------------------------------ */
  const menuToggle = $("#menuToggle");
  const mobileMenu = $("#mobileMenu");

  function setMenu(open) {
    if (!menuToggle || !mobileMenu) return;
    mobileMenu.hidden = !open;
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.body.classList.toggle("no-scroll", open);
  }
  function closeMenu() {
    if (mobileMenu && !mobileMenu.hidden) setMenu(false);
  }

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener("click", () => setMenu(mobileMenu.hidden));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenu();
    });
    document.addEventListener("click", (e) => {
      if (mobileMenu.hidden) return;
      if (mobileMenu.contains(e.target) || menuToggle.contains(e.target)) return;
      closeMenu();
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1040) closeMenu();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Header scroll state                                                */
  /* ------------------------------------------------------------------ */
  const header = $("#siteHeader");
  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ------------------------------------------------------------------ */
  /* Primary tabs indicator                                             */
  /* ------------------------------------------------------------------ */
  const primaryNav = $("#primaryNav");
  const indicator = primaryNav ? $(".tab-indicator", primaryNav) : null;

  function positionIndicator() {
    if (!primaryNav || !indicator) return;
    const active = $(".tab.is-active", primaryNav);
    if (!active || primaryNav.offsetParent === null) {
      indicator.style.opacity = "0";
      return;
    }
    indicator.style.opacity = "1";
    indicator.style.width = active.offsetWidth + "px";
    indicator.style.transform = "translateX(" + active.offsetLeft + "px)";
  }

  /* ------------------------------------------------------------------ */
  /* Reveal on scroll                                                  */
  /* ------------------------------------------------------------------ */
  let revealObserver = null;
  function initReveal() {
    const items = $$(".reveal");
    if (reduceMotion.matches || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    items.forEach((el) => revealObserver.observe(el));
  }
  function recheckReveal(view) {
    if (!view) return;
    if (reduceMotion.matches || !revealObserver) {
      $$(".reveal", view).forEach((el) => el.classList.add("is-visible"));
      return;
    }
    // Anything already in (or above) the viewport reveals immediately.
    const vh = window.innerHeight || 800;
    $$(".reveal", view).forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < vh * 0.96) el.classList.add("is-visible");
      else revealObserver.observe(el);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Bento spotlight                                                    */
  /* ------------------------------------------------------------------ */
  $$(".spotlight").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
      card.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
    });
  });

  /* ------------------------------------------------------------------ */
  /* Screenshot gallery                                                 */
  /* ------------------------------------------------------------------ */
  const galleryCaptions = {
    profiles:
      "<b>Profiles.</b> Eight identities, four folders, one searchable table. Tags, health, proxy and actions stay visible without opening a single panel.",
    proxies:
      "<b>Proxies &amp; VPN.</b> Five exits across five countries, with protocol, geo and usage counts in one view — ready to check or assign.",
    templates:
      "<b>Templates.</b> Reusable setups bundle fingerprint, proxy, folder, tags and start URLs so a new identity is one click away.",
    create:
      "<b>New profile.</b> Identity, fingerprint, network, cookies, wallets and extensions in one panel — no scattered settings."
  };
  const shotTabs = $$(".shot-tab");
  const shotFigures = $$(".shot");
  const shotDots = $$(".showcase-dots i");
  const captionEl = $("#showcaseCaption");
  let activeShot = "profiles";
  let shotTimer = 0;

  function showShot(name, focusTab) {
    if (!galleryCaptions[name] || name === activeShot) {
      if (focusTab) focusTab.focus();
      return;
    }
    activeShot = name;
    window.clearTimeout(shotTimer);
    shotTabs.forEach((tab) => {
      const on = tab.dataset.shot === name;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focusTab) tab.focus();
    });
    shotDots.forEach((dot) => dot.classList.toggle("is-active", dot.dataset.shot === name));
    if (captionEl) captionEl.innerHTML = galleryCaptions[name];

    const next = shotFigures.find((f) => f.dataset.shot === name);
    const prev = shotFigures.filter((f) => f.dataset.shot !== name);
    prev.forEach((fig) => {
      fig.classList.remove("is-active");
      fig.hidden = true;
    });
    if (next) {
      next.hidden = false;
      // Force a style flush so the fade-in transition runs.
      void next.offsetWidth;
      next.classList.add("is-active");
    }
  }

  if (shotTabs.length) {
    shotTabs.forEach((tab, i) => {
      tab.addEventListener("click", () => showShot(tab.dataset.shot));
      tab.addEventListener("keydown", (e) => {
        let next = -1;
        if (e.key === "ArrowRight") next = (i + 1) % shotTabs.length;
        else if (e.key === "ArrowLeft") next = (i - 1 + shotTabs.length) % shotTabs.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = shotTabs.length - 1;
        if (next >= 0) {
          e.preventDefault();
          showShot(shotTabs[next].dataset.shot, true);
        }
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Film controls                                                      */
  /* ------------------------------------------------------------------ */
  const video = $("#promoVideo");
  const filmToggle = $("#filmToggle");
  const filmProgress = $("#filmProgress");
  const filmTime = $("#filmTime");
  const filmFrame = $("#filmFrame");
  let filmAvailable = Boolean(video);

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    const s = Math.floor(sec % 60);
    const m = Math.floor(sec / 60);
    return m + ":" + String(s).padStart(2, "0");
  }
  function syncFilmUi() {
    if (!filmToggle || !video) return;
    const playing = !video.paused && !video.ended;
    filmToggle.classList.toggle("is-paused", !playing);
    filmToggle.setAttribute("aria-pressed", String(playing));
    filmToggle.setAttribute("aria-label", playing ? "Pause film" : "Play film");
    const label = $("span", filmToggle);
    if (label) label.textContent = playing ? "Pause" : "Play";
  }
  function syncFilmProgress() {
    if (!video) return;
    const dur = video.duration;
    if (filmProgress) {
      const pct = dur && isFinite(dur) ? Math.min(100, (video.currentTime / dur) * 100) : 0;
      filmProgress.style.width = pct + "%";
    }
    if (filmTime) filmTime.textContent = formatTime(video.currentTime || 0);
  }
  function toggleFilm() {
    if (!video || !filmAvailable) return;
    if (video.paused || video.ended) {
      const p = video.play();
      if (p && p.catch) p.catch(() => syncFilmUi());
    } else {
      video.pause();
    }
  }

  if (video && filmToggle) {
    filmToggle.addEventListener("click", toggleFilm);
    if (filmFrame) {
      filmFrame.addEventListener("click", (e) => {
        if (e.target === video) toggleFilm();
      });
    }
    video.addEventListener("play", syncFilmUi);
    video.addEventListener("pause", syncFilmUi);
    video.addEventListener("timeupdate", syncFilmProgress);
    video.addEventListener("loadedmetadata", syncFilmProgress);
    video.addEventListener("ended", syncFilmUi);
    video.addEventListener("error", () => {
      filmAvailable = false;
      if (filmFrame) filmFrame.classList.add("is-missing");
      syncFilmUi();
    });
    const source = $("source", video);
    if (source) source.addEventListener("error", () => {
      filmAvailable = false;
      if (filmFrame) filmFrame.classList.add("is-missing");
    });

    if (reduceMotion.matches) {
      video.removeAttribute("autoplay");
      try { video.pause(); } catch {}
    } else {
      const p = video.play();
      if (p && p.catch) p.catch(() => syncFilmUi());
    }
    syncFilmUi();
    syncFilmProgress();
  }

  /* ------------------------------------------------------------------ */
  /* Copy to clipboard                                                  */
  /* ------------------------------------------------------------------ */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
  function flashCopyButton(btn) {
    if (!btn) return;
    const span = $("span", btn);
    if (span) {
      const old = span.textContent;
      span.textContent = "Copied";
      window.setTimeout(() => { span.textContent = old; }, 1600);
    }
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".copy-btn");
    if (!btn) return;
    let text = "";
    const targetSel = btn.dataset.copyTarget;
    if (targetSel) {
      const target = $(targetSel);
      if (target) text = target.textContent || "";
    } else {
      const pre = btn.closest("pre");
      if (pre) {
        const code = $("code", pre) || pre;
        // Exclude the button's own label from copied text.
        const clone = code.cloneNode(true);
        $$(".copy-btn", clone).forEach((b) => b.remove());
        text = clone.textContent || "";
      }
    }
    if (!text) return;
    copyText(text.trim()).then(() => {
      toast("Copied to clipboard");
      flashCopyButton(btn);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Docs                                                               */
  /* ------------------------------------------------------------------ */
  const DOCS = Array.isArray(window.IRIS_DOCS) ? window.IRIS_DOCS : [];
  const docsNav = $("#docsNav");
  const docArticle = $("#docArticle");
  const docsCount = $("#docsCount");
  const docsSearch = $("#docsSearch");
  const docsResults = $("#docsResults");
  const docsSearchWrap = $("#docsSearchWrap");
  const helpfulNote = $("#helpfulNote");
  const helpfulBtns = $$(".helpful-btn");
  const docHelpful = $("#docHelpful");
  const docById = new Map(DOCS.map((d) => [d.id, d]));
  const docOrder = DOCS.map((d) => d.id);
  const htmlCache = new Map();
  const helpfulState = new Map();
  let currentDocId = null;
  let searchIndex = null;
  let searchActive = -1;
  let searchMatches = [];

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function stripHtml(html) {
    if (htmlCache.has(html)) return htmlCache.get(html);
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const text = (tmp.textContent || "").replace(/\s+/g, " ").trim();
    htmlCache.set(html, text);
    return text;
  }
  function buildSearchIndex() {
    searchIndex = DOCS.map((doc) => ({
      doc,
      title: doc.title.toLowerCase(),
      group: doc.group.toLowerCase(),
      lede: doc.lede.toLowerCase(),
      keywords: (doc.keywords || "").toLowerCase(),
      text: stripHtml(doc.html).toLowerCase()
    }));
  }

  function renderDocsNav() {
    if (!docsNav) return;
    let html = "";
    let lastGroup = "";
    DOCS.forEach((doc) => {
      if (doc.group !== lastGroup) {
        if (lastGroup) html += "</div>";
        html += '<div class="docs-group" role="group" aria-label="' + escapeHtml(doc.group) + '">';
        html += '<div class="docs-group-label">' + escapeHtml(doc.group) + "</div>";
        lastGroup = doc.group;
      }
      html +=
        '<a class="docs-link" href="#/docs/' + encodeURIComponent(doc.id) + '" data-doc="' + escapeHtml(doc.id) + '">' +
        "<span>" + escapeHtml(doc.title) + "</span>" +
        '<svg class="icon" aria-hidden="true"><use href="#i-arrow"/></svg></a>';
    });
    if (lastGroup) html += "</div>";
    docsNav.innerHTML = html;
    if (docsCount) docsCount.textContent = DOCS.length + " guides";
  }

  function setActiveNav(id) {
    if (!docsNav) return;
    $$(".docs-link", docsNav).forEach((link) => {
      const on = link.dataset.doc === id;
      link.classList.toggle("is-active", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function attachDocCopyButtons(root) {
    $$("pre", root).forEach((pre) => {
      if ($(".copy-btn", pre)) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "copy-btn";
      btn.setAttribute("aria-label", "Copy code");
      btn.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-copy"/></svg><span>Copy</span>';
      pre.appendChild(btn);
    });
  }

  function renderDoc(id, opts) {
    if (!docArticle) return;
    let doc = docById.get(id);
    if (!doc) {
      doc = DOCS[0];
      id = doc ? doc.id : null;
    }
    if (!doc) {
      docArticle.innerHTML = "<h1>Documentation</h1><p>No guides are available.</p>";
      return;
    }
    currentDocId = id;
    const index = docOrder.indexOf(id);
    const prev = index > 0 ? docById.get(docOrder[index - 1]) : null;
    const next = index < docOrder.length - 1 ? docById.get(docOrder[index + 1]) : null;

    let pager = '<nav class="doc-pager" aria-label="Guide navigation">';
    if (prev) {
      pager +=
        '<a class="prev" href="#/docs/' + encodeURIComponent(prev.id) + '"><span>← Previous</span><b>' +
        escapeHtml(prev.title) + "</b></a>";
    } else {
      pager += '<span class="pager-spacer" aria-hidden="true"></span>';
    }
    if (next) {
      pager +=
        '<a class="next" href="#/docs/' + encodeURIComponent(next.id) + '"><span>Next →</span><b>' +
        escapeHtml(next.title) + "</b></a>";
    }
    pager += "</nav>";

    docArticle.innerHTML =
      '<div class="doc-breadcrumb"><span>Docs</span><span aria-hidden="true">/</span><span>' +
      escapeHtml(doc.group) + '</span><span aria-hidden="true">/</span><b>' + escapeHtml(doc.title) + "</b></div>" +
      "<h1>" + escapeHtml(doc.title) + "</h1>" +
      '<p class="doc-lede">' + escapeHtml(doc.lede) + "</p>" +
      doc.html +
      pager;

    attachDocCopyButtons(docArticle);
    setActiveNav(id);

    if (docHelpful) docHelpful.hidden = false;
    const picked = helpfulState.get(id);
    helpfulBtns.forEach((b) => b.classList.toggle("is-picked", picked === b.dataset.helpful));
    if (helpfulNote) {
      helpfulNote.textContent = picked
        ? picked === "yes"
          ? "Thanks — glad it helped."
          : "Thanks — we'll keep improving this guide."
        : "";
    }
    if (opts && opts.updateTitle) document.title = doc.title + " — IRIS Browser Docs";
  }

  helpfulBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!currentDocId) return;
      const val = btn.dataset.helpful;
      const already = helpfulState.get(currentDocId) === val;
      helpfulState.set(currentDocId, already ? null : val);
      const picked = helpfulState.get(currentDocId);
      helpfulBtns.forEach((b) => b.classList.toggle("is-picked", picked === b.dataset.helpful));
      if (helpfulNote) {
        helpfulNote.textContent = picked
          ? picked === "yes"
            ? "Thanks — glad it helped."
            : "Thanks — we'll keep improving this guide."
          : "";
      }
    });
  });

  function openDoc(id) {
    if (!docById.has(id)) id = DOCS[0] ? DOCS[0].id : "";
    if (!id) return;
    const target = "#/docs/" + id;
    if (location.hash === target) {
      renderDoc(id, { updateTitle: true });
      jumpToTop();
    } else {
      location.hash = target;
    }
  }

  function scoreDoc(entry, tokens, query) {
    let score = 0;
    if (entry.title === query) score += 120;
    else if (entry.title.startsWith(query)) score += 70;
    else if (entry.title.includes(query)) score += 50;
    if (entry.keywords.includes(query)) score += 26;
    if (entry.group.includes(query)) score += 14;
    if (entry.lede.includes(query)) score += 18;
    if (entry.text.includes(query)) score += 8;
    for (const token of tokens) {
      let hit = 0;
      if (entry.title.includes(token)) hit += 18;
      if (entry.keywords.includes(token)) hit += 12;
      if (entry.group.includes(token)) hit += 6;
      if (entry.lede.includes(token)) hit += 6;
      if (entry.text.includes(token)) hit += 2;
      if (hit === 0) return 0;
      score += hit;
    }
    return score;
  }

  function renderSearchResults(query) {
    if (!docsResults) return;
    const q = query.trim().toLowerCase();
    if (!q) {
      docsResults.hidden = true;
      docsResults.innerHTML = "";
      searchMatches = [];
      searchActive = -1;
      if (docsSearch) docsSearch.setAttribute("aria-expanded", "false");
      return;
    }
    if (!searchIndex) buildSearchIndex();
    const tokens = q.split(/\s+/).filter(Boolean);
    searchMatches = searchIndex
      .map((entry) => ({ entry, score: scoreDoc(entry, tokens, q) }))
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 7);

    if (!searchMatches.length) {
      docsResults.innerHTML =
        '<div class="docs-empty">No guides match “' + escapeHtml(query.trim()) + '”. Try “proxy”, “cookies” or “API”.</div>';
      searchActive = -1;
    } else {
      docsResults.innerHTML = searchMatches
        .map((m, i) => {
          const d = m.entry.doc;
          return (
            '<button type="button" class="docs-result" role="option" id="doc-result-' + i + '" data-doc="' +
            escapeHtml(d.id) + '" aria-selected="false">' +
            '<span class="res-ic"><svg class="icon" aria-hidden="true"><use href="#i-' +
            (d.id === "api" ? "terminal" : d.id === "fingerprints" ? "fingerprint" : d.id === "shortcuts" ? "zap" : "code") +
            '"/></svg></span>' +
            '<span class="res-txt"><b>' + escapeHtml(d.title) + "</b><small>" + escapeHtml(d.lede) + "</small></span>" +
            '<span class="res-group">' + escapeHtml(d.group) + "</span></button>"
          );
        })
        .join("");
      searchActive = 0;
      highlightSearchResult();
    }
    docsResults.hidden = false;
    if (docsSearch) docsSearch.setAttribute("aria-expanded", "true");
  }

  function highlightSearchResult() {
    if (!docsResults) return;
    const buttons = $$(".docs-result", docsResults);
    buttons.forEach((b, i) => {
      const on = i === searchActive;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
      if (on) {
        b.scrollIntoView({ block: "nearest" });
        if (docsSearch) docsSearch.setAttribute("aria-activedescendant", b.id);
      }
    });
  }

  function closeSearch() {
    if (!docsResults) return;
    docsResults.hidden = true;
    if (docsSearch) {
      docsSearch.setAttribute("aria-expanded", "false");
      docsSearch.removeAttribute("aria-activedescendant");
    }
    searchActive = -1;
  }

  function chooseSearchResult(i) {
    const match = searchMatches[i];
    if (!match) return;
    const id = match.entry.doc.id;
    closeSearch();
    if (docsSearch) docsSearch.value = "";
    openDoc(id);
  }

  if (docsSearch && docsResults) {
    docsSearch.addEventListener("input", () => renderSearchResults(docsSearch.value));
    docsSearch.addEventListener("focus", () => {
      if (docsSearch.value.trim()) renderSearchResults(docsSearch.value);
    });
    docsSearch.addEventListener("keydown", (e) => {
      const count = searchMatches.length;
      if (e.key === "ArrowDown") {
        if (docsResults.hidden) {
          renderSearchResults(docsSearch.value);
          return;
        }
        e.preventDefault();
        if (count) {
          searchActive = (searchActive + 1) % count;
          highlightSearchResult();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (count) {
          searchActive = (searchActive - 1 + count) % count;
          highlightSearchResult();
        }
      } else if (e.key === "Enter") {
        if (!docsResults.hidden && count) {
          e.preventDefault();
          chooseSearchResult(searchActive >= 0 ? searchActive : 0);
        }
      } else if (e.key === "Escape") {
        closeSearch();
      }
    });
    docsResults.addEventListener("click", (e) => {
      const btn = e.target.closest(".docs-result");
      if (!btn) return;
      const i = searchMatches.findIndex((m) => m.entry.doc.id === btn.dataset.doc);
      if (i >= 0) chooseSearchResult(i);
    });
    docsResults.addEventListener("mousemove", (e) => {
      const btn = e.target.closest(".docs-result");
      if (!btn) return;
      const buttons = $$(".docs-result", docsResults);
      const i = buttons.indexOf(btn);
      if (i >= 0 && i !== searchActive) {
        searchActive = i;
        highlightSearchResult();
      }
    });
    document.addEventListener("click", (e) => {
      if (docsSearchWrap && !docsSearchWrap.contains(e.target)) closeSearch();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement;
      const tag = active ? active.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (active && active.isContentEditable)) return;
      const docsView = $('.view[data-view="docs"]');
      if (!docsView || docsView.hidden) return;
      e.preventDefault();
      docsSearch.focus();
      docsSearch.select();
    });
  }

  $$("[data-doc-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeSearch();
      if (docsSearch) docsSearch.value = "";
      openDoc(btn.dataset.docJump);
    });
  });

  /* ------------------------------------------------------------------ */
  /* Router                                                             */
  /* ------------------------------------------------------------------ */
  const views = $$(".view[data-view]");
  const navLinks = $$("[data-route]");
  const routeTitles = {
    home: "IRIS Browser — The browser that becomes the machine",
    features: "Features — IRIS Browser",
    pricing: "Pricing — IRIS Browser",
    docs: "Documentation — IRIS Browser",
    faq: "FAQ — IRIS Browser",
    download: "Download — IRIS Browser"
  };
  const knownRoutes = new Set(["home", "features", "pricing", "docs", "faq", "download"]);
  let currentRoute = null;

  // CSS smooth scrolling is nice for in-page anchors, but route switches
  // should land at the top instantly (otherwise long pages animate for a second).
  function jumpToTop() {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    // Keep smooth scrolling off for a couple of frames so any in-flight
    // smooth scroll (e.g. from an in-page anchor) is cancelled cleanly.
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        root.style.scrollBehavior = previous;
      });
    });
  }

  function parseHash() {
    let raw = location.hash || "";
    if (raw === "#main" || raw === "#") return { route: "home", docId: null };
    if (raw.startsWith("#/")) raw = raw.slice(2);
    else if (raw.startsWith("#")) raw = raw.slice(1);
    const parts = raw.split("/").filter(Boolean).map((p) => {
      try { return decodeURIComponent(p); } catch { return p; }
    });
    const route = knownRoutes.has(parts[0]) ? parts[0] : "home";
    const docId = route === "docs" ? parts[1] || null : null;
    return { route, docId };
  }

  function applyRoute(isInitial) {
    const { route, docId } = parseHash();
    const changed = route !== currentRoute;
    currentRoute = route;

    closeMenu();
    if (docsSearchWrap) closeSearch();

    views.forEach((view) => {
      const on = view.dataset.view === route;
      view.hidden = !on;
    });

    navLinks.forEach((link) => {
      const on = link.dataset.route === route;
      link.classList.toggle("is-active", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (route === "docs") {
      const id = docId && docById.has(docId) ? docId : DOCS[0] ? DOCS[0].id : null;
      if (id) {
        renderDoc(id, { updateTitle: false });
        if (docId !== id) {
          // Canonicalise unknown doc ids without adding a history entry.
          try { history.replaceState(null, "", "#/docs/" + id); } catch {}
        }
      }
      document.title = docById.get(id) ? docById.get(id).title + " — IRIS Browser Docs" : routeTitles.docs;
    } else {
      document.title = routeTitles[route] || routeTitles.home;
    }

    positionIndicator();
    const activeView = $('.view[data-view="' + route + '"]');
    recheckReveal(activeView);

    if (!isInitial) {
      const main = $("#main");
      if (main) {
        try { main.focus({ preventScroll: true }); } catch { main.focus(); }
      }
      jumpToTop();
    }
    if (changed) {
      // Layout can settle after a view switch (fonts/images); re-measure tabs.
      requestAnimationFrame(positionIndicator);
    }
  }

  window.addEventListener("hashchange", () => applyRoute(false));

  // Skip link: focus main without confusing the hash router.
  const skipLink = $(".skip-link");
  if (skipLink) {
    skipLink.addEventListener("click", (e) => {
      e.preventDefault();
      const main = $("#main");
      if (main) {
        main.focus({ preventScroll: true });
        jumpToTop();
      }
    });
  }

  // Re-measure the tab indicator on resize and once webfonts settle.
  let resizeRaf = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(positionIndicator);
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(positionIndicator).catch(() => {});
  }
  window.addEventListener("load", positionIndicator);

  // If reduced motion preference changes, reveal everything.
  if (reduceMotion && reduceMotion.addEventListener) {
    reduceMotion.addEventListener("change", () => {
      if (reduceMotion.matches) $$(".reveal").forEach((el) => el.classList.add("is-visible"));
    });
  }

  /* ------------------------------------------------------------------ */
  /* Boot                                                               */
  /* ------------------------------------------------------------------ */
  renderDocsNav();
  initReveal();
  applyRoute(true);
  // If there is no hash, keep the URL clean but still render home.
  if (!location.hash) {
    try { history.replaceState(null, "", "#/home"); } catch {}
  }
})();
