/**
 * TervoTunes Repertoire Web for briantervo.com
 *
 * An Obsidian-style knowledge graph of the repertoire snapshot: every tune links
 * to its category hub (Know, Recent, Shedding, Rehearsal), and tunes that share
 * an artist, an album, or a distinctive word in the title link to each other.
 * A sixth category, Backlog, sits behind the web as a faint cloud: it has no
 * pill, can't be hovered or dragged, and only comes forward through search.
 * Zero dependencies: a small force simulation drawn on a <canvas>.
 *
 * Snapshot rows may be [title, status] or [title, status, artist, album]
 * (objects with the same keys also work). Search matches all three text fields.
 */

(function () {
  const SNAPSHOT = window.BT_TERVOTUNES_SNAPSHOT || { tunes: [] };

  const CATEGORIES = [
    // spot: where the hub is anchored, as a fraction of the frame (x east, y south).
    { key: "Know", colorVar: "--tt-know", spot: [0.05, -0.2] },
    { key: "Recent", colorVar: "--tt-recent", spot: [0.4, 0.28] },
    { key: "Shedding", colorVar: "--tt-shedding", spot: [-0.22, 0.42] },
    { key: "Rehearsal", colorVar: "--tt-rehearsal", spot: [-0.46, -0.12] },
    { key: "New", colorVar: "--tt-new", spot: [-0.5, 0.24], alwaysLabel: true },
    { key: "Backlog", colorVar: "--tt-backlog", background: true },
  ];
  const CATEGORY_CYCLE_MS = 14000;
  const SPOT_SWAP_MS = 1700;
  const MAX_MATCH_LABELS = 24;
  const STOPWORDS = new Set(
    "that this with your from have what when will into them they been dont cant just like more than then there their where about over were wont youre aint gonna wanna also some only very".split(" ")
  );

  const $ = (sel, root = document) => root.querySelector(sel);
  const field = (item, idx, key) => String((Array.isArray(item) ? item[idx] : item && item[key]) || "").trim();

  function loadTunes(raw) {
    const out = [];
    const seen = new Set();
    for (const item of raw || []) {
      const title = field(item, 0, "title");
      const status = field(item, 1, "status").toLowerCase();
      const cat = CATEGORIES.findIndex((c) => c.key.toLowerCase() === status);
      if (!title || cat < 0) continue;
      const key = `${title.toLowerCase()}|${cat}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const artist = field(item, 2, "artist");
      const album = field(item, 3, "album");
      out.push({ title, cat, artist, album, hay: [title, artist, album].join(" \n ").toLowerCase() });
    }
    return out;
  }

  function titleWords(title) {
    return (title.toLowerCase().replace(/[’']/g, "").match(/[a-z]+/g) || []).filter(
      (w) => w.length >= 4 && !STOPWORDS.has(w)
    );
  }

  const tunes = loadTunes(SNAPSHOT.tunes);
  const counts = CATEGORIES.map((_, c) => tunes.filter((t) => t.cat === c).length);
  const hasArtists = tunes.some((t) => t.artist || t.album);
  const HUBS = CATEGORIES.length;
  const BACKLOG = CATEGORIES.findIndex((c) => c.background);
  const MAIN_CATS = CATEGORIES.length - (BACKLOG >= 0 ? 1 : 0);
  const isBg = (cat) => cat === BACKLOG;
  const mainCount = tunes.filter((t) => !isBg(t.cat)).length;

  const state = {
    focus: -1,
    paused: false,
    matches: null,
    hover: -1,
    pinned: false,
    pointerInside: false,
    visible: true,
    spot: [],
    lastSpot: 0,
    lastCycle: 0,
    clock: 0,
    raf: 0,
    last: 0,
  };

  let canvas, ctx, W = 0, H = 0, dpr = 1;
  const colors = { cat: [] };
  const fonts = { sans: "sans-serif", serif: "serif" };

  /* ---------- Graph ---------- */

  const graph = { nodes: [], links: [], adj: [], alpha: 1, drag: -1, dragX: 0, dragY: 0, view: { s: 1, x: 0, y: 0, ready: false } };

  // Connect each group as a chain so a big group adds a path, not a hairball.
  function chainLinks(groups, opts) {
    for (const list of groups.values()) {
      if (list.length < 2 || list.length > opts.max) continue;
      for (let k = 1; k < list.length; k++) {
        graph.links.push({ a: list[k - 1] + HUBS, b: list[k] + HUBS, len: opts.len, k: opts.k, kind: opts.kind });
      }
    }
  }

  // World-space anchor for a hub: a wide frame spreads hubs sideways, a tall one stacks them.
  function hubTarget(c) {
    const [fx, fy] = CATEGORIES[c].spot || [0, 0];
    const aspect = W && H ? W / H : 2;
    const span = 560;
    const sxw = aspect >= 1 ? span * Math.min(aspect, 2.2) * 0.5 : span * 0.5;
    const syw = aspect >= 1 ? span * 0.5 : (span * 0.5) / Math.max(aspect, 0.45);
    return [fx * sxw, fy * syw];
  }

  function buildGraph() {
    const N = (graph.nodes = []);
    CATEGORIES.forEach((_, c) => {
      if (isBg(c)) {
        N.push({ hub: true, bg: true, cat: c, x: 0, y: 0, vx: 0, vy: 0, r: 4, m: 40 });
        return;
      }
      const [tx, ty] = hubTarget(c);
      N.push({ hub: true, cat: c, x: tx, y: ty, vx: 0, vy: 0, r: 9 + Math.sqrt(counts[c]) * 1.35, m: 10 });
    });
    tunes.forEach((t, i) => {
      const hub = N[t.cat];
      const bg = isBg(t.cat);
      const a = Math.random() * Math.PI * 2;
      const d = bg ? 120 + Math.random() * 260 : 40 + Math.random() * 90;
      N.push({ i, cat: t.cat, bg, x: hub.x + Math.cos(a) * d, y: hub.y + Math.sin(a) * d, vx: 0, vy: 0, r: 3, m: 1, deg: 0 });
    });

    graph.links = tunes.map((t, i) =>
      isBg(t.cat)
        ? { a: t.cat, b: i + HUBS, len: 140 + Math.random() * 260, k: 0.15, kind: "hub" }
        : { a: t.cat, b: i + HUBS, len: 50 + Math.random() * 55, k: 0.5, kind: "hub" }
    );

    const byArtist = new Map();
    const byAlbum = new Map();
    const byWord = new Map();
    const add = (map, key, i) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(i);
    };
    tunes.forEach((t, i) => {
      add(byArtist, t.artist.toLowerCase(), i);
      add(byAlbum, t.album && t.artist ? `${t.album.toLowerCase()}|${t.artist.toLowerCase()}` : "", i);
      for (const w of new Set(titleWords(t.title))) add(byWord, w, i);
    });
    chainLinks(byArtist, { max: 40, len: 46, k: 0.18, kind: "artist" });
    chainLinks(byAlbum, { max: 40, len: 30, k: 0.1, kind: "album" });
    chainLinks(byWord, { max: 7, len: 40, k: 0.12, kind: "word" });

    graph.adj = N.map(() => new Set());
    for (const l of graph.links) {
      graph.adj[l.a].add(l.b);
      graph.adj[l.b].add(l.a);
      if (l.kind !== "hub") {
        N[l.a].deg++;
        N[l.b].deg++;
      }
    }
    for (const n of N) if (!n.hub) n.r = n.bg ? 2 : 2.6 + Math.min(n.deg, 6) * 0.6;
    // Draw the faint backlog layer first so the main web always sits on top.
    for (const l of graph.links) l.bg = !!(N[l.a].bg || N[l.b].bg);
    graph.links.sort((x, y) => Number(y.bg) - Number(x.bg));

    for (let k = 0; k < 300; k++) simulate(0);
    graph.alpha = 0.1;
  }

  function simulate(clock) {
    const N = graph.nodes;
    const a = graph.alpha;
    const n = N.length;
    const aspect = Math.max(0.45, Math.min(2.6, W / (H || 1)));

    for (let i = 0; i < n; i++) {
      const p = N[i];
      for (let j = i + 1; j < n; j++) {
        const q = N[j];
        if (p.bg !== q.bg) continue; // the backlog cloud passes behind the web without pushing it
        let dx = q.x - p.x;
        let dy = q.y - p.y;
        let d2 = dx * dx + dy * dy;
        const hubs = p.hub && q.hub;
        if (d2 > 45000 && !hubs) continue;
        if (d2 < 0.01) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d2 = 0.5;
        }
        const k = ((p.bg ? 30 : hubs ? 3000 : p.hub || q.hub ? 200 : 75) * a) / d2;
        p.vx -= (dx * k) / p.m;
        p.vy -= (dy * k) / p.m;
        q.vx += (dx * k) / q.m;
        q.vy += (dy * k) / q.m;
        const d = Math.sqrt(d2);
        const min = p.r + q.r + 2;
        if (d < min) {
          const c = ((min - d) / d) * 0.25;
          p.x -= dx * c;
          p.y -= dy * c;
          q.x += dx * c;
          q.y += dy * c;
        }
      }
    }

    for (const l of graph.links) {
      const A = N[l.a];
      const B = N[l.b];
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const k = ((d - l.len) / d) * a * l.k;
      const wa = B.m / (A.m + B.m);
      B.vx -= dx * k * (1 - wa);
      B.vy -= dy * k * (1 - wa);
      A.vx += dx * k * wa;
      A.vy += dy * k * wa;
    }

    for (const p of N) {
      p.vx -= ((p.x * 0.006) / aspect) * a;
      p.vy -= p.y * 0.006 * aspect * 0.7 * a;
      // Hubs spring toward their fixed spots so each category keeps its place.
      if (p.hub && !p.bg) {
        const [tx, ty] = hubTarget(p.cat);
        p.vx += (tx - p.x) * 0.06;
        p.vy += (ty - p.y) * 0.06;
      }
      if (clock && !p.hub) {
        p.vx += Math.sin(clock * 0.0006 + p.i * 1.7) * 0.012;
        p.vy += Math.cos(clock * 0.0005 + p.i * 2.3) * 0.012;
      }
      p.vx *= 0.6;
      p.vy *= 0.6;
      p.x += p.vx;
      p.y += p.vy;
    }

    if (BACKLOG >= 0) {
      const b = N[BACKLOG];
      b.x = b.y = b.vx = b.vy = 0;
    }

    if (graph.drag >= 0) {
      const d = N[graph.drag];
      d.x = graph.dragX;
      d.y = graph.dragY;
      d.vx = d.vy = 0;
    }
    graph.alpha = Math.max(0.035, graph.alpha * 0.985);
  }

  function fitView() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of graph.nodes) {
      if (p.bg) continue;
      x0 = Math.min(x0, p.x - p.r);
      y0 = Math.min(y0, p.y - p.r);
      x1 = Math.max(x1, p.x + p.r);
      y1 = Math.max(y1, p.y + p.r);
    }
    const pad = W < 600 ? 40 : 80;
    const s = Math.min((W - pad) / (x1 - x0), (H - pad) / (y1 - y0), 2.4);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const v = graph.view;
    if (!v.ready) {
      Object.assign(v, { s, x: cx, y: cy, ready: true });
    } else if (graph.drag < 0) {
      v.s += (s - v.s) * 0.04;
      v.x += (cx - v.x) * 0.04;
      v.y += (cy - v.y) * 0.04;
    }
  }

  const sx = (p) => (p.x - graph.view.x) * graph.view.s + W / 2;
  const sy = (p) => (p.y - graph.view.y) * graph.view.s + H / 2;

  function pick(mx, my) {
    let best = -1;
    let bestD = Infinity;
    graph.nodes.forEach((p, k) => {
      if (p.bg) return; // Backlog stays in the background: no hover, no drag
      const d = Math.hypot(sx(p) - mx, sy(p) - my);
      const lim = Math.max(W < 600 ? 14 : 9, p.r * graph.view.s + 5);
      if (d < lim && d < bestD) {
        bestD = d;
        best = k;
      }
    });
    return best;
  }

  /* ---------- Labels ---------- */

  const isDimmed = (i) => (state.focus >= 0 && tunes[i].cat !== state.focus) || (state.matches && !state.matches.has(i));

  function tickSpotlight(now) {
    const max = W < 600 ? 4 : 9;
    for (const s of state.spot) {
      if (state.focus >= 0 && tunes[s.i].cat !== state.focus) s.on = false;
      s.a += ((s.on ? 1 : 0) - s.a) * 0.06;
    }
    state.spot = state.spot.filter((s) => s.on || s.a > 0.02);
    if (state.paused) return;
    const live = state.spot.filter((s) => s.on);
    if (now - state.lastSpot < (live.length < max ? 260 : SPOT_SWAP_MS)) return;
    state.lastSpot = now;
    if (live.length >= max) live[0].on = false;
    const pool = [];
    for (let i = 0; i < tunes.length; i++) {
      if (isBg(tunes[i].cat) || CATEGORIES[tunes[i].cat].alwaysLabel) continue;
      if ((state.focus < 0 || tunes[i].cat === state.focus) && !state.spot.some((s) => s.i === i)) pool.push(i);
    }
    if (pool.length) state.spot.push({ i: pool[(Math.random() * pool.length) | 0], a: 0, on: true });
  }

  function drawLabel(x, y, r, text, sub, alpha, strong) {
    ctx.globalAlpha = alpha;
    ctx.font = `${strong ? 600 : 500} ${strong ? 14.5 : 12.5}px ${fonts.sans}`;
    let w = ctx.measureText(text).width;
    let subW = 0;
    if (sub) {
      ctx.font = `400 12px ${fonts.sans}`;
      subW = ctx.measureText(sub).width;
      w = Math.max(w, subW);
    }
    let tx = x + r + 6;
    if (tx + w > W - 8) tx = x - r - 6 - w;
    tx = Math.max(6, tx);
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = colors.bg;
    ctx.font = `${strong ? 600 : 500} ${strong ? 14.5 : 12.5}px ${fonts.sans}`;
    ctx.strokeText(text, tx, y + 4);
    ctx.fillStyle = colors.ink;
    ctx.fillText(text, tx, y + 4);
    if (sub) {
      ctx.font = `400 12px ${fonts.sans}`;
      ctx.strokeText(sub, tx, y + 20);
      ctx.fillStyle = colors.muted;
      ctx.fillText(sub, tx, y + 20);
    }
    ctx.globalAlpha = 1;
  }

  const subtitle = (t) => [t.artist, t.album].filter(Boolean).join(" · ");

  /* ---------- Drawing ---------- */

  function draw() {
    const N = graph.nodes;
    const s = graph.view.s;
    const rScale = Math.min(s, 1.5);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const hv = state.hover;
    const near = hv >= 0 ? graph.adj[hv] : null;
    const dimNode = (k) => {
      if (near) return !(k === hv || near.has(k));
      const p = N[k];
      return p.hub ? state.focus >= 0 && p.cat !== state.focus : isDimmed(p.i);
    };

    for (const l of graph.links) {
      const A = N[l.a];
      const B = N[l.b];
      const lit = near && (l.a === hv || l.b === hv);
      if (l.bg && !lit) {
        if (l.kind === "hub" && state.matches) continue;
        ctx.globalAlpha = state.matches || near ? 0.02 : 0.045;
      } else {
        const dim = near ? !lit : dimNode(l.a) || dimNode(l.b);
        ctx.globalAlpha = lit ? 0.9 : dim ? 0.06 : l.kind === "hub" ? 0.28 : 0.5;
      }
      ctx.strokeStyle = l.kind === "hub" ? colors.cat[B.cat] : colors.muted;
      ctx.lineWidth = lit ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(sx(A), sy(A));
      ctx.lineTo(sx(B), sy(B));
      ctx.stroke();
    }

    // Backlog cloud first and faint; a search match brings a backlog tune forward.
    for (let k = HUBS; k < N.length; k++) {
      const p = N[k];
      if (!p.bg) continue;
      const hit = state.matches && state.matches.has(p.i);
      const linked = near && near.has(k);
      ctx.globalAlpha = hit ? 1 : linked ? 0.75 : state.matches || near ? 0.1 : 0.28;
      ctx.fillStyle = colors.cat[p.cat];
      ctx.beginPath();
      ctx.arc(sx(p), sy(p), hit ? 3.6 : Math.max(1.4, p.r * Math.min(s, 1.2)), 0, Math.PI * 2);
      ctx.fill();
    }

    for (let k = N.length - 1; k >= 0; k--) {
      const p = N[k];
      if (p.bg) continue;
      const x = sx(p);
      const y = sy(p);
      const r = Math.max(1.6, p.r * rScale);
      ctx.globalAlpha = dimNode(k) ? 0.16 : 1;
      ctx.fillStyle = colors.cat[p.cat];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (p.hub) {
        ctx.strokeStyle = colors.bg;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (k === hv) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Labels: rotating spotlight, search matches, and the hovered node's neighbors.
    const labels = new Map();
    if (state.matches) {
      let n = 0;
      for (const i of state.matches) {
        if (n++ >= MAX_MATCH_LABELS) break;
        labels.set(i, 1);
      }
    } else {
      for (const sp of state.spot) labels.set(sp.i, sp.a);
    }
    // Small categories (New) keep every title on screen.
    tunes.forEach((t, i) => {
      if (CATEGORIES[t.cat].alwaysLabel) labels.set(i, isDimmed(i) ? 0.25 : 1);
    });
    if (hv >= HUBS) {
      labels.set(hv - HUBS, 1);
      for (const k of near) if (k >= HUBS) labels.set(k - HUBS, Math.max(labels.get(k - HUBS) || 0, 0.95));
    }
    for (const [i, a] of labels) {
      const p = N[i + HUBS];
      const isHover = i + HUBS === hv;
      const faded = hv >= 0 && !(isHover || near.has(i + HUBS));
      const sub = isHover ? subtitle(tunes[i]) : isBg(tunes[i].cat) ? "Backlog" : "";
      drawLabel(sx(p), sy(p), p.r * rScale, tunes[i].title, sub, a * (faded ? 0.15 : 1), isHover);
    }

    ctx.textAlign = "center";
    for (let c = 0; c < CATEGORIES.length; c++) {
      if (isBg(c)) continue;
      const p = N[c];
      const x = sx(p);
      const y = sy(p) - p.r * rScale - 9;
      const text = `${CATEGORIES[c].key} · ${counts[c]}`;
      ctx.globalAlpha = dimNode(c) ? 0.3 : 1;
      ctx.font = `600 19px ${fonts.serif}`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = colors.bg;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = colors.ink;
      ctx.fillText(text, x, y);
    }
    ctx.textAlign = "start";
    ctx.globalAlpha = 1;
  }

  function frame(now) {
    state.raf = 0;
    if (!state.visible) return;
    const dt = Math.min(50, now - (state.last || now));
    state.last = now;
    if (!state.paused) state.clock += dt;
    if (!state.paused && !state.pointerInside && now - state.lastCycle > CATEGORY_CYCLE_MS) {
      setFocus(state.focus >= MAIN_CATS - 1 ? -1 : state.focus + 1);
    }
    tickSpotlight(now);
    if (W > 0) {
      simulate(state.paused ? 0 : state.clock);
      fitView();
      draw();
    }
    state.raf = requestAnimationFrame(frame);
  }

  function start() {
    if (!state.raf && state.visible) {
      state.last = 0;
      state.raf = requestAnimationFrame(frame);
    }
  }

  /* ---------- Theme ---------- */

  function readColors() {
    const probe = document.createElement("span");
    probe.style.display = "none";
    canvas.parentNode.appendChild(probe);
    const read = (v) => {
      probe.style.color = `var(${v})`;
      return getComputedStyle(probe).color;
    };
    colors.cat = CATEGORIES.map((c) => read(c.colorVar));
    colors.ink = read("--ink");
    colors.muted = read("--ink-muted");
    colors.bg = read("--bg-elevated");
    probe.remove();
    const rootStyle = getComputedStyle(document.documentElement);
    fonts.sans = rootStyle.getPropertyValue("--font-sans").trim() || "sans-serif";
    fonts.serif = rootStyle.getPropertyValue("--font-serif").trim() || "serif";
  }

  /* ---------- Controls ---------- */

  function renderPills() {
    const wrap = $("#tt-cat-pills");
    if (!wrap) return;
    const items = [{ idx: -1, label: "All", count: mainCount }].concat(
      CATEGORIES.map((c, idx) => ({ idx, label: c.key, count: counts[idx], colorVar: c.colorVar })).filter((it) => !isBg(it.idx))
    );
    wrap.innerHTML = items
      .map((it) => {
        const active = it.idx === state.focus;
        const color = it.colorVar ? `var(${it.colorVar})` : "var(--ink-muted)";
        return `<button type="button" class="tt-cat-pill ${active ? "is-active" : ""}" data-tt-focus="${it.idx}" aria-pressed="${active}" style="--tt-pill-color: ${color};">
          <span class="tt-dot" style="background: ${color};"></span><span>${it.label}</span><span class="tt-pill-count">${it.count}</span>
        </button>`;
      })
      .join("");
  }

  function setFocus(idx) {
    state.focus = idx;
    state.lastCycle = performance.now();
    renderPills();
  }

  function updatePauseBtn() {
    const btn = $("#tt-pause-btn");
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(state.paused));
    const icon = $("#tt-pause-icon");
    const label = $("#tt-pause-label");
    if (icon) icon.textContent = state.paused ? "▶" : "❚❚";
    if (label) label.textContent = state.paused ? "Play" : "Pause";
  }

  function runSearch(value) {
    const q = value.trim().toLowerCase();
    const out = $("#tt-search-count");
    if (q.length < 2) {
      state.matches = null;
      if (out) out.textContent = "";
      return;
    }
    const m = new Set();
    tunes.forEach((t, i) => {
      if (t.hay.includes(q)) m.add(i);
    });
    state.matches = m;
    if (out) out.textContent = m.size ? `${m.size} ${m.size === 1 ? "match" : "matches"}` : "No matches";
  }

  function localPoint(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  function toWorld(mx, my) {
    graph.dragX = (mx - W / 2) / graph.view.s + graph.view.x;
    graph.dragY = (my - H / 2) / graph.view.s + graph.view.y;
  }

  function bindPointer() {
    canvas.addEventListener("pointermove", (e) => {
      const [x, y] = localPoint(e);
      state.pointerInside = true;
      toWorld(x, y);
      if (graph.drag >= 0) {
        graph.alpha = Math.max(graph.alpha, 0.2);
      } else if (!state.pinned) {
        state.hover = pick(x, y);
      }
      canvas.style.cursor = graph.drag >= 0 ? "grabbing" : state.hover >= 0 ? "pointer" : "grab";
    });
    canvas.addEventListener("pointerdown", (e) => {
      const [x, y] = localPoint(e);
      const k = pick(x, y);
      state.hover = k;
      state.pinned = e.pointerType !== "mouse" && k >= 0;
      if (k >= 0) {
        canvas.setPointerCapture(e.pointerId);
        graph.drag = k;
        graph.alpha = Math.max(graph.alpha, 0.35);
        toWorld(x, y);
      }
    });
    const release = () => {
      graph.drag = -1;
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") {
        state.pointerInside = false;
        state.hover = -1;
      }
    });
  }

  function init() {
    canvas = $("#tt-canvas");
    if (!canvas || !tunes.length) return;
    ctx = canvas.getContext("2d");

    const hint = $("#tt-hint");
    if (hint && window.matchMedia?.("(pointer: coarse)").matches) hint.textContent = "Tap or drag a dot to trace its links. Faint dots are the backlog: search to find them.";

    const search = $("#tt-search");
    if (search && hasArtists) search.placeholder = "Find a tune, artist or album";
    if (search) search.addEventListener("input", () => runSearch(search.value));

    canvas.setAttribute(
      "aria-label",
      `Repertoire web of ${mainCount} tunes: ${CATEGORIES.map((c, i) => `${counts[i]} ${c.key}`).join(", ")}.`
    );

    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) state.paused = true;

    renderPills();
    updatePauseBtn();
    readColors();

    $("#tt-cat-pills")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tt-focus]");
      if (btn) setFocus(Number(btn.dataset.ttFocus));
    });
    $("#tt-pause-btn")?.addEventListener("click", () => {
      state.paused = !state.paused;
      updatePauseBtn();
    });

    new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", readColors);

    const resize = new ResizeObserver(() => {
      const r = canvas.getBoundingClientRect();
      W = r.width;
      H = r.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    });
    resize.observe(canvas);

    // Only simulate while the section is on screen.
    const io = new IntersectionObserver((entries) => {
      state.visible = entries.some((en) => en.isIntersecting);
      if (state.visible) start();
    });
    io.observe(canvas);

    bindPointer();
    buildGraph();
    state.lastCycle = performance.now();
    start();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
