/**
 * TervoTunes Repertoire Wordcloud Bubbles for briantervo.com
 *
 * Displays four clean, airy wordcloud bubbles (Know, Recent, Shedding, Rehearsal)
 * powered by the bundled Title + Status snapshot (js/tervotunes-data.js).
 */

(function () {
  const SNAPSHOT = window.BT_TERVOTUNES_SNAPSHOT || { tunes: [] };

  const CATEGORIES = [
    { key: "Know", label: "Know", colorVar: "--tt-know", slots: 6, intervalMs: 2200 },
    { key: "Recent", label: "Recent", colorVar: "--tt-recent", slots: 6, intervalMs: 2500 },
    { key: "Shedding", label: "Shedding", colorVar: "--tt-shedding", slots: 6, intervalMs: 2800 },
    { key: "Rehearsal", label: "Rehearsal", colorVar: "--tt-rehearsal", slots: 4, intervalMs: 3100 },
  ];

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
    timers: [],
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

  function bucketTunes(rawList) {
    const seen = { Know: new Set(), Recent: new Set(), Shedding: new Set(), Rehearsal: new Set() };
    const buckets = { Know: [], Recent: [], Shedding: [], Rehearsal: [] };

    for (const item of rawList || []) {
      const title = Array.isArray(item) ? String(item[0] || "").trim() : String(item?.title || "").trim();
      const status = Array.isArray(item) ? String(item[1] || "").trim() : String(item?.status || "").trim();
      const canonical = CATEGORY_MAP[status.toLowerCase()];
      if (!title || !canonical) continue;
      if (!seen[canonical].has(title.toLowerCase())) {
        seen[canonical].add(title.toLowerCase());
        buckets[canonical].push(title);
      }
    }
    return buckets;
  }

  function nextUnseenTitle(bs) {
    if (!bs.pool.length) return "";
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

    state.timers.forEach((id) => {
      clearInterval(id);
      clearTimeout(id);
    });
    state.timers = [];

    grid.innerHTML = CATEGORIES.map((cat) => {
      const titles = state.groups[cat.key] || [];
      const initial = shuffle(titles).slice(0, Math.min(cat.slots, titles.length));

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

    CATEGORIES.forEach((cat, bubbleIdx) => {
      const card = grid.querySelector(`[data-tt-bubble="${cat.key}"]`);
      if (!card) return;
      const slotEls = Array.from(card.querySelectorAll("[data-tt-slot]"));
      const pool = state.groups[cat.key] || [];
      const visible = slotEls.map((el) => el.textContent || "");

      const bs = {
        pool,
        queue: shuffle(pool),
        queueIdx: 0,
        visible,
        slotEls,
        nextSlotIdx: bubbleIdx % Math.max(1, slotEls.length),
        hovered: false,
      };

      card.addEventListener("mouseenter", () => {
        bs.hovered = true;
      });
      card.addEventListener("mouseleave", () => {
        bs.hovered = false;
      });

      if (pool.length > visible.length) {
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

  function init() {
    if (!$("#tervotunes")) return;

    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.paused = true;
    }

    state.groups = bucketTunes(SNAPSHOT.tunes);
    renderBubbles();

    const pauseBtn = $("#tt-pause-btn");
    if (pauseBtn) {
      pauseBtn.textContent = state.paused ? "Play" : "Pause";
      pauseBtn.addEventListener("click", () => {
        state.paused = !state.paused;
        pauseBtn.textContent = state.paused ? "Play" : "Pause";
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
