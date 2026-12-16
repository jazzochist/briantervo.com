/**
 * TervoTunes Repertoire Cloud for briantervo.com
 *
 * Four smaller category bubbles (Know, Recent, Shedding, Rehearsal) + a Pause
 * button sit above one larger wordcloud bubble that smoothly cycles across
 * categories and dissolves tune titles across the cloud with exhaust-before-repeat variety.
 */

(function () {
  const SNAPSHOT = window.BT_TERVOTUNES_SNAPSHOT || { tunes: [] };

  const CATEGORIES = [
    { key: "Know", label: "Know", colorVar: "--tt-know", slots: 20 },
    { key: "Recent", label: "Recent", colorVar: "--tt-recent", slots: 18 },
    { key: "Shedding", label: "Shedding", colorVar: "--tt-shedding", slots: 16 },
    { key: "Rehearsal", label: "Rehearsal", colorVar: "--tt-rehearsal", slots: 6 },
  ];

  const SLOT_STYLES = [
    "tt-word--xl tt-word--serif",
    "tt-word--sm",
    "tt-word--lg tt-word--italic",
    "tt-word--md",
    "tt-word--sm tt-word--muted",
    "tt-word--xl tt-word--serif",
    "tt-word--md tt-word--italic",
    "tt-word--lg",
    "tt-word--sm",
    "tt-word--lg tt-word--serif",
    "tt-word--md tt-word--muted",
    "tt-word--sm tt-word--italic",
    "tt-word--xl",
    "tt-word--md",
    "tt-word--sm tt-word--muted",
    "tt-word--lg tt-word--italic",
  ];

  const CATEGORY_CYCLE_MS = 15000;
  const WORD_ROTATE_MS = 1850;
  const CLOUD_SWAP_MS = 680;
  const WORD_FADE_MS = 750;
  const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.key.toLowerCase(), c.key]));

  const state = {
    groups: { Know: [], Recent: [], Shedding: [], Rehearsal: [] },
    queues: { Know: [], Recent: [], Shedding: [], Rehearsal: [] },
    lastBatch: { Know: new Set(), Recent: new Set(), Shedding: new Set(), Rehearsal: new Set() },
    activeIdx: 0,
    visible: [],
    slotEls: [],
    slotOrder: [],
    fadingSlots: new Set(),
    isSwapping: false,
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

  function nextFramePair(fn) {
    requestAnimationFrame(() => requestAnimationFrame(fn));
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
    const chosenSet = new Set();

    // First pass: respect excludeSet (never repeat currently visible or immediately previous batch)
    let guard = 0;
    while (chosen.length < target && guard < pool.length * 4) {
      guard++;
      if (!state.queues[key].length) {
        state.queues[key] = shuffle(pool);
      }
      const next = state.queues[key].pop();
      if (!excludeSet.has(next) && !chosenSet.has(next)) {
        chosen.push(next);
        chosenSet.add(next);
      }
    }

    // Fallback pass if pool is smaller than count + excludeSet (e.g. Shedding 34 vs 16*2)
    if (chosen.length < target) {
      for (const candidate of shuffle(pool)) {
        if (chosen.length >= target) break;
        if (!chosenSet.has(candidate)) {
          chosen.push(candidate);
          chosenSet.add(candidate);
        }
      }
    }

    return chosen;
  }

  function nextRandomSlot() {
    if (!state.slotEls.length) return -1;
    if (!state.slotOrder.length) {
      state.slotOrder = shuffle(state.slotEls.map((_, i) => i));
    }
    for (let tries = 0; tries < state.slotOrder.length; tries++) {
      const idx = state.slotOrder.pop();
      if (!state.fadingSlots.has(idx)) return idx;
    }
    return -1;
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
          switchCategory(idx, true);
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

    const titles = pullTitles(cat.key, cat.slots, state.lastBatch[cat.key]);
    state.lastBatch[cat.key] = new Set(titles);
    state.visible = titles.slice();
    state.fadingSlots.clear();

    const styleOffset = Math.floor(Math.random() * SLOT_STYLES.length);
    cloud.innerHTML = titles.length
      ? titles
          .map((title, idx) => {
            const cls = SLOT_STYLES[(idx + styleOffset) % SLOT_STYLES.length];
            return `<span class="tt-word ${cls}" data-tt-slot="${idx}">${escapeHtml(title)}</span>`;
          })
          .join("")
      : `<span class="tt-word tt-word--sm tt-word--muted">No tunes listed yet</span>`;

    state.slotEls = Array.from(cloud.querySelectorAll("[data-tt-slot]"));
    state.slotOrder = shuffle(state.slotEls.map((_, i) => i));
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
      state.isSwapping = false;
      paintCloud(cat);
      return;
    }

    state.isSwapping = true;
    cloud.classList.add("is-swapping");
    state.swapTimer = setTimeout(() => {
      paintCloud(cat);
      nextFramePair(() => {
        cloud.classList.remove("is-swapping");
        state.isSwapping = false;
      });
      state.swapTimer = null;
    }, CLOUD_SWAP_MS);
  }

  function rotateOneWord() {
    if (state.paused || state.hovered || state.isSwapping || !state.slotEls.length) return;
    const cat = CATEGORIES[state.activeIdx];
    const pool = state.groups[cat.key] || [];
    if (pool.length <= state.visible.length) return;

    const slotIdx = nextRandomSlot();
    if (slotIdx === -1) return;
    const el = state.slotEls[slotIdx];
    const [nextTitle] = pullTitles(cat.key, 1, new Set(state.visible));
    if (!el || !nextTitle) return;

    state.fadingSlots.add(slotIdx);
    el.classList.add("is-fading");

    setTimeout(() => {
      if (state.slotEls[slotIdx] !== el) {
        state.fadingSlots.delete(slotIdx);
        return;
      }
      state.visible[slotIdx] = nextTitle;
      state.lastBatch[cat.key].add(nextTitle);
      el.textContent = nextTitle;
      nextFramePair(() => {
        el.classList.remove("is-fading");
        state.fadingSlots.delete(slotIdx);
      });
    }, WORD_FADE_MS);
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
