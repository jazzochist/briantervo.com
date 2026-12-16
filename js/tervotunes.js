/**
 * TervoTunes Repertoire Cloud for briantervo.com
 *
 * Four smaller category bubbles (Know, Recent, Shedding, Rehearsal) + a Pause
 * button sit above one larger wordcloud bubble that gently cycles across
 * categories and rotates tune titles inside the active cloud.
 */

(function () {
  const SNAPSHOT = window.BT_TERVOTUNES_SNAPSHOT || { tunes: [] };

  const CATEGORIES = [
    { key: "Know", label: "Know", colorVar: "--tt-know", slots: 11 },
    { key: "Recent", label: "Recent", colorVar: "--tt-recent", slots: 11 },
    { key: "Shedding", label: "Shedding", colorVar: "--tt-shedding", slots: 11 },
    { key: "Rehearsal", label: "Rehearsal", colorVar: "--tt-rehearsal", slots: 6 },
  ];

  const SLOT_STYLES = [
    "tt-word--xl tt-word--serif",
    "tt-word--sm",
    "tt-word--lg tt-word--italic",
    "tt-word--md",
    "tt-word--xl tt-word--serif",
    "tt-word--sm tt-word--muted",
    "tt-word--lg",
    "tt-word--md tt-word--italic",
    "tt-word--sm",
    "tt-word--lg tt-word--serif",
    "tt-word--md tt-word--muted",
  ];

  const CATEGORY_CYCLE_MS = 7500;
  const WORD_ROTATE_MS = 2300;
  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key.toLowerCase(), c.key]));

  const state = {
    groups: { Know: [], Recent: [], Shedding: [], Rehearsal: [] },
    queues: { Know: [], Recent: [], Shedding: [], Rehearsal: [] },
    activeIdx: 0,
    visible: [],
    slotEls: [],
    nextSlotIdx: 0,
    paused: false,
    hovered: false,
    catTimer: null,
    wordTimer: null,
    swapTimer: null,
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

  function pullTitles(key, count, excludeSet = new Set()) {
    const pool = state.groups[key] || [];
    if (!pool.length) return [];
    const target = Math.min(count, pool.length);
    const chosen = [];
    let guard = 0;

    while (chosen.length < target && guard < pool.length * 4) {
      guard++;
      if (!state.queues[key].length) {
        state.queues[key] = shuffle(pool);
      }
      const next = state.queues[key].pop();
      if (!excludeSet.has(next) && !chosen.includes(next)) {
        chosen.push(next);
      }
    }
    return chosen;
  }

  function renderPills() {
    const wrap = $("#tt-cat-pills");
    if (!wrap) return;
    wrap.innerHTML = CATEGORIES.map((cat, idx) => {
      const active = idx === state.activeIdx;
      return `
        <button
          type="button"
          class="tt-cat-pill ${active ? "is-active" : ""}"
          data-tt-cat-idx="${idx}"
          role="tab"
          aria-selected="${active}"
          style="--tt-pill-color: var(${cat.colorVar});"
        >
          <span class="tt-dot" style="background: var(${cat.colorVar});"></span>
          <span>${escapeHtml(cat.label)}</span>
        </button>
      `;
    }).join("");

    wrap.querySelectorAll("[data-tt-cat-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.ttCatIdx);
        if (idx !== state.activeIdx) {
          switchCategory(idx);
        }
        restartCategoryTimer();
      });
    });
  }

  function paintCloud(cat) {
    const bubble = $("#tt-stage-bubble");
    const cloud = $("#tt-stage-cloud");
    if (!bubble || !cloud) return;

    bubble.style.setProperty("--tt-bubble-color", `var(${cat.colorVar})`);
    bubble.setAttribute("aria-label", `${cat.label} repertoire cloud`);

    const titles = pullTitles(cat.key, cat.slots);
    state.visible = titles.slice();
    state.nextSlotIdx = 0;

    cloud.innerHTML = titles.length
      ? titles
          .map((title, idx) => {
            const cls = SLOT_STYLES[idx % SLOT_STYLES.length];
            return `<span class="tt-word ${cls}" data-tt-slot="${idx}">${escapeHtml(title)}</span>`;
          })
          .join("")
      : `<span class="tt-word tt-word--sm tt-word--muted">No tunes listed yet</span>`;

    state.slotEls = Array.from(cloud.querySelectorAll("[data-tt-slot]"));
  }

  function switchCategory(idx, animate = true) {
    const cloud = $("#tt-stage-cloud");
    state.activeIdx = (idx + CATEGORIES.length) % CATEGORIES.length;
    const cat = CATEGORIES[state.activeIdx];
    renderPills();

    if (state.swapTimer) {
      clearTimeout(state.swapTimer);
      state.swapTimer = null;
    }

    if (!animate || !cloud) {
      paintCloud(cat);
      return;
    }

    cloud.classList.add("is-swapping");
    state.swapTimer = setTimeout(() => {
      paintCloud(cat);
      cloud.classList.remove("is-swapping");
      state.swapTimer = null;
    }, 360);
  }

  function rotateOneWord() {
    if (state.paused || state.hovered || !state.slotEls.length) return;
    const cat = CATEGORIES[state.activeIdx];
    const pool = state.groups[cat.key] || [];
    if (pool.length <= state.visible.length) return;

    const slotIdx = state.nextSlotIdx % state.slotEls.length;
    state.nextSlotIdx = (state.nextSlotIdx + 1) % state.slotEls.length;
    const el = state.slotEls[slotIdx];
    const [nextTitle] = pullTitles(cat.key, 1, new Set(state.visible));
    if (!el || !nextTitle) return;

    el.classList.add("is-fading");
    setTimeout(() => {
      if (state.slotEls[slotIdx] !== el) return;
      state.visible[slotIdx] = nextTitle;
      el.textContent = nextTitle;
      el.classList.remove("is-fading");
    }, 480);
  }

  function restartCategoryTimer() {
    if (state.catTimer) clearInterval(state.catTimer);
    state.catTimer = setInterval(() => {
      if (!state.paused && !state.hovered) {
        switchCategory(state.activeIdx + 1, true);
      }
    }, CATEGORY_CYCLE_MS);
  }

  function updatePauseBtn() {
    const btn = $("#tt-pause-btn");
    const icon = $("#tt-pause-icon");
    const label = $("#tt-pause-label");
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(state.paused));
    if (icon) icon.textContent = state.paused ? "▶" : "❚❚";
    if (label) label.textContent = state.paused ? "Play" : "Pause";
  }

  function init() {
    if (!$("#tervotunes")) return;

    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      state.paused = true;
    }

    state.groups = bucketTunes(SNAPSHOT.tunes);
    switchCategory(0, false);
    updatePauseBtn();

    const bubble = $("#tt-stage-bubble");
    if (bubble) {
      bubble.addEventListener("mouseenter", () => {
        state.hovered = true;
      });
      bubble.addEventListener("mouseleave", () => {
        state.hovered = false;
      });
    }

    const pauseBtn = $("#tt-pause-btn");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        state.paused = !state.paused;
        updatePauseBtn();
      });
    }

    restartCategoryTimer();
    state.wordTimer = setInterval(rotateOneWord, WORD_ROTATE_MS);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
