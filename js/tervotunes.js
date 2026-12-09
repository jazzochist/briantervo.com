/**
 * TervoTunes Live Wordcloud Bubbles for briantervo.com
 *
 * Displays ONLY Title and Status for four categories from the "Tunes" tab:
 *   Know · Recent · Shedding · Rehearsal
 *
 * Four clean, airy bubbles gently fade song titles in and out like living
 * wordclouds, with automatic live sync from Google Sheets (Apps Script JSON,
 * Published CSV, or Public GViz) and instant fallback to the bundled snapshot.
 */

(function () {
  const CFG = window.BT_TERVOTUNES_CONFIG || {};
  const SNAPSHOT = window.BT_TERVOTUNES_SNAPSHOT || { updatedAt: "2026-12-06", tunes: [] };

  const STORAGE = {
    liveUrl: "bt_tervotunes_live_url_v1",
    cache: "bt_tervotunes_cache_v2",
  };

  const CATEGORIES = [
    { key: "Know", label: "Know", colorVar: "--tt-know", slots: 6, intervalMs: 2200 },
    { key: "Recent", label: "Recent", colorVar: "--tt-recent", slots: 6, intervalMs: 2500 },
    { key: "Shedding", label: "Shedding", colorVar: "--tt-shedding", slots: 6, intervalMs: 2800 },
    { key: "Rehearsal", label: "Rehearsal", colorVar: "--tt-rehearsal", slots: 4, intervalMs: 3100 },
  ];

  // Subtle typographic variation per slot inside each wordcloud bubble
  const SLOT_STYLES = [
    "tt-word--lg tt-word--serif",
    "tt-word--sm",
    "tt-word--md tt-word--italic",
    "tt-word--xl tt-word--serif",
    "tt-word--sm tt-word--muted",
    "tt-word--md",
  ];

  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key.toLowerCase(), c.key]));

  const state = {
    groups: { Know: [], Recent: [], Shedding: [], Rehearsal: [] },
    paused: false,
    syncMode: "snapshot", // "live" | "snapshot" | "syncing" | "error"
    syncDetail: "",
    timers: [],
    bubbleStates: [],
  };

  const $ = (sel, root = document) => root.querySelector(sel);

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     Normalization & Parsing (Strictly Title + Status for the 4 categories)
     ------------------------------------------------------------------------ */
  function bucketTunes(rawList) {
    const seen = { Know: new Set(), Recent: new Set(), Shedding: new Set(), Rehearsal: new Set() };
    const buckets = { Know: [], Recent: [], Shedding: [], Rehearsal: [] };

    for (const item of rawList || []) {
      let title = "";
      let status = "";
      if (Array.isArray(item)) {
        title = String(item[0] || "").trim();
        status = String(item[1] || "").trim();
      } else if (item && typeof item === "object") {
        title = String(item.title || item.Title || "").trim();
        status = String(item.status || item.Status || "").trim();
      }
      if (!title || !status) continue;
      const canonical = CATEGORY_MAP[status.toLowerCase()];
      if (!canonical) continue;
      if (!seen[canonical].has(title.toLowerCase())) {
        seen[canonical].add(title.toLowerCase());
        buckets[canonical].push(title);
      }
    }
    return buckets;
  }

  function totalTracked(buckets) {
    return CATEGORIES.reduce((sum, c) => sum + (buckets[c.key]?.length || 0), 0);
  }

  function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        if (row.some((cell) => cell.trim() !== "")) rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
    }
    return rows;
  }

  function parseCsvTunes(csvText) {
    const rows = parseCsvRows(csvText);
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
    let titleIdx = headers.indexOf("title");
    let statusIdx = headers.indexOf("status");
    if (titleIdx === -1) titleIdx = 0;
    if (statusIdx === -1) statusIdx = 2;

    const pairs = [];
    for (let i = 1; i < rows.length; i++) {
      const title = (rows[i][titleIdx] || "").trim();
      const status = (rows[i][statusIdx] || "").trim();
      if (title && status) pairs.push([title, status]);
    }
    return pairs;
  }

  function parseGvizTunes(text) {
    const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?\s*$/);
    if (!match) return [];
    const json = JSON.parse(match[1]);
    const cols = (json.table?.cols || []).map((c) => String(c.label || "").trim().toLowerCase());
    let titleIdx = cols.indexOf("title");
    let statusIdx = cols.indexOf("status");
    if (titleIdx === -1) titleIdx = 0;
    if (statusIdx === -1) statusIdx = cols.length === 2 ? 1 : 2;
    const pairs = [];
    for (const row of json.table?.rows || []) {
      const cells = row.c || [];
      const title = String(cells[titleIdx]?.v ?? "").trim();
      const status = String(cells[statusIdx]?.v ?? "").trim();
      if (title && status) pairs.push([title, status]);
    }
    return pairs;
  }

  /* ------------------------------------------------------------------------
     Live Fetching (Apps Script JSON / Published CSV / Public GViz)
     ------------------------------------------------------------------------ */
  function getConfiguredEndpoint() {
    let custom = "";
    try {
      custom = (localStorage.getItem(STORAGE.liveUrl) || "").trim();
    } catch (_) {}

    if (custom) {
      return { url: custom, kind: custom.includes("output=csv") || custom.endsWith(".csv") ? "csv" : "auto" };
    }
    if (CFG.appsScriptUrl) return { url: CFG.appsScriptUrl, kind: "json" };
    if (CFG.publishedCsvUrl) return { url: CFG.publishedCsvUrl, kind: "csv" };
    if (CFG.usePublicGviz && CFG.spreadsheetId) {
      const tq = encodeURIComponent("select A, C");
      const sheet = encodeURIComponent(CFG.sheetName || "Tunes");
      return {
        url: `https://docs.google.com/spreadsheets/d/${CFG.spreadsheetId}/gviz/tq?tqx=out:json&sheet=${sheet}&tq=${tq}`,
        kind: "gviz",
      };
    }
    return null;
  }

  function updateSyncBadge() {
    const badge = $("#tt-sync-badge");
    if (!badge) return;
    badge.classList.remove("is-live", "is-syncing", "is-error");
    if (state.syncMode === "live") {
      badge.classList.add("is-live");
      badge.innerHTML = `<span class="tt-sync-dot"></span> ${escapeHtml(state.syncDetail || "Live from Tunes sheet")}`;
    } else if (state.syncMode === "syncing") {
      badge.classList.add("is-syncing");
      badge.innerHTML = `<span class="tt-sync-dot"></span> Syncing...`;
    } else if (state.syncMode === "error") {
      badge.classList.add("is-error");
      badge.innerHTML = `<span class="tt-sync-dot"></span> Snapshot fallback`;
    } else {
      badge.innerHTML = `<span class="tt-sync-dot"></span> TervoTunes Sheet`;
    }
  }

  async function syncFromLiveSheet(force = false) {
    const ep = getConfiguredEndpoint();
    if (!ep) {
      state.syncMode = "snapshot";
      state.syncDetail = "";
      updateSyncBadge();
      return false;
    }

    const ttlMs = (CFG.cacheMinutes || 5) * 60 * 1000;
    if (!force) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(STORAGE.cache) || "null");
        if (cached && cached.url === ep.url && Date.now() - cached.ts < ttlMs && Array.isArray(cached.tunes)) {
          state.groups = bucketTunes(cached.tunes);
          state.syncMode = "live";
          state.syncDetail = "Live · Tunes sheet";
          updateSyncBadge();
          renderBubbles();
          return true;
        }
      } catch (_) {}
    }

    state.syncMode = "syncing";
    updateSyncBadge();

    try {
      const fetchUrl = ep.url + (ep.url.includes("?") ? "&" : "?") + "_t=" + Date.now();
      const res = await fetch(fetchUrl, { method: "GET", mode: "cors", cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();

      let pairs = [];
      if (ep.kind === "gviz" || text.includes("google.visualization.Query.setResponse")) {
        pairs = parseGvizTunes(text);
      } else if (ep.kind === "json" || text.trim().startsWith("{") || text.trim().startsWith("[")) {
        const data = JSON.parse(text);
        pairs = Array.isArray(data) ? data : data.tunes || [];
      } else {
        pairs = parseCsvTunes(text);
      }

      const buckets = bucketTunes(pairs);
      if (!totalTracked(buckets)) throw new Error("No matching Know/Recent/Shedding/Rehearsal rows");

      state.groups = buckets;
      state.syncMode = "live";
      const timeStr = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      state.syncDetail = `Live · synced ${timeStr}`;

      try {
        const flat = [];
        CATEGORIES.forEach((c) => buckets[c.key].forEach((t) => flat.push([t, c.key])));
        sessionStorage.setItem(STORAGE.cache, JSON.stringify({ url: ep.url, ts: Date.now(), tunes: flat }));
      } catch (_) {}

      updateSyncBadge();
      renderBubbles();
      return true;
    } catch (err) {
      state.syncMode = "error";
      state.syncDetail = err.message;
      updateSyncBadge();
      return false;
    }
  }

  /* ------------------------------------------------------------------------
     4 Wordcloud Bubbles (Gentle Staggered Fade-In / Fade-Out)
     ------------------------------------------------------------------------ */
  function clearTimers() {
    state.timers.forEach((id) => {
      clearInterval(id);
      clearTimeout(id);
    });
    state.timers = [];
  }

  function nextUnseenTitle(bs) {
    if (!bs.pool.length) return "";
    if (bs.pool.length <= bs.visible.length) {
      return bs.pool[bs.cursor++ % bs.pool.length];
    }
    const activeSet = new Set(bs.visible);
    for (let tries = 0; tries < bs.pool.length * 2; tries++) {
      if (bs.queueIdx >= bs.queue.length) {
        bs.queue = shuffle(bs.pool);
        bs.queueIdx = 0;
      }
      const candidate = bs.queue[bs.queueIdx++];
      if (!activeSet.has(candidate)) return candidate;
    }
    return bs.pool[0];
  }

  function cycleOneWord(bs) {
    if (state.paused || bs.hovered || bs.pool.length <= bs.visible.length || !bs.slotEls.length) {
      return;
    }
    // Rotate through slots smoothly without repeating the exact same slot back-to-back
    const slotIdx = bs.nextSlotIdx % bs.slotEls.length;
    bs.nextSlotIdx = (bs.nextSlotIdx + 1) % bs.slotEls.length;

    const el = bs.slotEls[slotIdx];
    const nextTitle = nextUnseenTitle(bs);
    if (!el || !nextTitle) return;

    el.classList.add("is-fading");
    const swapTimer = setTimeout(() => {
      bs.visible[slotIdx] = nextTitle;
      el.textContent = nextTitle;
      el.classList.remove("is-fading");
    }, 520);
    state.timers.push(swapTimer);
  }

  function renderBubbles() {
    const grid = $("#tt-bubbles-grid");
    if (!grid) return;

    clearTimers();
    state.bubbleStates = [];

    grid.innerHTML = CATEGORIES.map((cat) => {
      const titles = state.groups[cat.key] || [];
      const slotCount = Math.min(cat.slots, titles.length);
      const initial = shuffle(titles).slice(0, slotCount);

      const wordsHtml = initial.length
        ? initial
            .map((title, idx) => {
              const styleCls = SLOT_STYLES[idx % SLOT_STYLES.length];
              return `<span class="tt-word ${styleCls}" data-tt-slot="${idx}">${escapeHtml(title)}</span>`;
            })
            .join("")
        : `<span class="tt-word tt-word--sm tt-word--muted">No tunes listed yet</span>`;

      return `
        <article
          class="tt-bubble"
          data-tt-bubble="${escapeHtml(cat.key)}"
          style="--tt-bubble-color: var(${cat.colorVar});"
          aria-label="${escapeHtml(cat.label)} repertoire cloud"
        >
          <header class="tt-bubble-head">
            <span class="tt-dot" style="background: var(${cat.colorVar});"></span>
            <h3 class="tt-bubble-title">${escapeHtml(cat.label)}</h3>
          </header>
          <div class="tt-cloud" aria-live="off">${wordsHtml}</div>
        </article>
      `;
    }).join("");

    // Wire per-bubble rotation & hover pause
    CATEGORIES.forEach((cat, bubbleIdx) => {
      const card = grid.querySelector(`[data-tt-bubble="${cat.key}"]`);
      if (!card) return;
      const slotEls = Array.from(card.querySelectorAll("[data-tt-slot]"));
      const pool = state.groups[cat.key] || [];
      const visible = slotEls.map((el) => el.textContent || "");

      const bs = {
        key: cat.key,
        pool,
        queue: shuffle(pool),
        queueIdx: 0,
        visible,
        slotEls,
        nextSlotIdx: bubbleIdx % Math.max(1, slotEls.length),
        hovered: false,
        cursor: 0,
      };
      state.bubbleStates.push(bs);

      card.addEventListener("mouseenter", () => {
        bs.hovered = true;
      });
      card.addEventListener("mouseleave", () => {
        bs.hovered = false;
      });

      if (pool.length > visible.length) {
        // Stagger initial start so the 4 clouds breathe organically out of phase
        const startDelay = 700 + bubbleIdx * 650;
        const startId = setTimeout(() => {
          cycleOneWord(bs);
          const intervalId = setInterval(() => cycleOneWord(bs), cat.intervalMs);
          state.timers.push(intervalId);
        }, startDelay);
        state.timers.push(startId);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Live Sync Setup Modal
     ------------------------------------------------------------------------ */
  function initSetupModal() {
    const openBtn = $("#tt-connect-btn");
    const modal = $("#tt-sync-modal");
    const closeBtn = $("#tt-sync-close");
    const form = $("#tt-sync-form");
    const input = $("#tt-live-url-input");
    const clearBtn = $("#tt-clear-live-url");
    const msgEl = $("#tt-sync-test-msg");
    if (!openBtn || !modal || !form) return;

    const close = () => {
      modal.classList.remove("is-open");
      document.body.style.overflow = "";
    };

    openBtn.addEventListener("click", () => {
      try {
        input.value = localStorage.getItem(STORAGE.liveUrl) || CFG.appsScriptUrl || CFG.publishedCsvUrl || "";
      } catch (_) {}
      if (msgEl) msgEl.style.display = "none";
      modal.classList.add("is-open");
      document.body.style.overflow = "hidden";
    });

    closeBtn?.addEventListener("click", close);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal.classList.contains("is-open")) close();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const url = input.value.trim();
      if (!url) return;
      try {
        localStorage.setItem(STORAGE.liveUrl, url);
        sessionStorage.removeItem(STORAGE.cache);
      } catch (_) {}

      const ok = await syncFromLiveSheet(true);
      if (msgEl) {
        msgEl.style.display = "block";
        msgEl.textContent = ok
          ? "Connected! Your four bubbles are now streaming live from your Tunes sheet. Paste this URL into js/data.js (BT_TERVOTUNES_CONFIG) to make it permanent for all visitors."
          : `Could not load tunes from that URL (${state.syncDetail}). Double-check that the Web App or Published CSV is set to Anyone access.`;
      }
    });

    clearBtn?.addEventListener("click", () => {
      try {
        localStorage.removeItem(STORAGE.liveUrl);
        sessionStorage.removeItem(STORAGE.cache);
      } catch (_) {}
      input.value = "";
      state.groups = bucketTunes(SNAPSHOT.tunes);
      state.syncMode = "snapshot";
      state.syncDetail = "";
      updateSyncBadge();
      renderBubbles();
      if (msgEl) {
        msgEl.style.display = "block";
        msgEl.textContent = "Reverted to the built-in TervoTunes snapshot.";
      }
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  function init() {
    if (!$("#tervotunes")) return;

    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.paused = true;
    }

    state.groups = bucketTunes(SNAPSHOT.tunes);
    updateSyncBadge();
    renderBubbles();

    const pauseBtn = $("#tt-pause-btn");
    if (pauseBtn) {
      pauseBtn.textContent = state.paused ? "Play" : "Pause";
      pauseBtn.addEventListener("click", () => {
        state.paused = !state.paused;
        pauseBtn.textContent = state.paused ? "Play" : "Pause";
      });
    }

    initSetupModal();
    syncFromLiveSheet(false);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
