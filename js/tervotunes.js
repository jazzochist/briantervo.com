/**
 * TervoTunes Repertoire Web for briantervo.com
 *
 * An Obsidian-style knowledge graph of the repertoire snapshot: every tune links
 * to its category hub (Know, Recent, Shedding, Rehearsal), and tunes that share
 * an artist or an album link to each other.
 * Each category fades up and down on its own slow, out-of-step rhythm, so several
 * can glow at once; clicking a hub holds the light on that category for a while.
 * A fifth category, Backlog, sits behind the web as a faint cloud: it is left out
 * of the cycle, can't be hovered or dragged, and only comes forward through search.
 * Zero dependencies: a small force simulation drawn on a <canvas>.
 *
 * Snapshot rows may be [title, status] or [title, status, artist, album, year]
 * (objects with the same keys also work). Search matches title, artist and album.
 * Clicking a tune (dot or label) opens a song card with its facts, fetched on
 * demand from content/tervotunes-facts.json; Artist and Album list related tunes.
 */

(function () {
  const SNAPSHOT = window.BT_TERVOTUNES_SNAPSHOT || { tunes: [] };

  const CATEGORIES = [
    // spot: where the hub is anchored, as a fraction of the frame (x east, y south).
    { key: "Know", colorVar: "--tt-know", spot: [0.05, -0.2] },
    { key: "Recent", colorVar: "--tt-recent", spot: [0.4, 0.28] },
    { key: "Shedding", colorVar: "--tt-shedding", spot: [-0.22, 0.42] },
    { key: "Rehearsal", colorVar: "--tt-rehearsal", spot: [-0.46, -0.12] },
    { key: "Backlog", colorVar: "--tt-backlog", background: true },
  ];
  // Each category breathes on its own period; easing smooths every change.
  const BREATH_MIN_MS = 14000;
  const BREATH_MAX_MS = 24000;
  const CATEGORY_EASE_MS = 1400;
  const FOCUS_HOLD_MS = 9000;
  // How hard a held tune pulls the rest of its artist's tunes, and the smallest ring radius.
  const MATE_PULL = 0.04;
  const MATE_LEN = 90;
  // The "song of the moment" strip under the web changes at most every 90 seconds.
  const TICKER_MS = 90000;
  const TICKER_SNIPPET = 230;
  const SPOT_SWAP_MS = 1000;
  const DRIFT_SPEED = 2.2;
  const DRIFT_FORCE = 0.05;
  const MAX_MATCH_LABELS = 24;
  const FACTS_URL = "content/tervotunes-facts.json";
  const CLICK_SLOP = 5;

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
      const year = field(item, 4, "year");
      out.push({ title, cat, artist, album, year, hay: [title, artist, album].join(" \n ").toLowerCase() });
    }
    return out;
  }

  const tunes = loadTunes(SNAPSHOT.tunes);
  const counts = CATEGORIES.map((_, c) => tunes.filter((t) => t.cat === c).length);
  const hasArtists = tunes.some((t) => t.artist || t.album);
  const HUBS = CATEGORIES.length;
  const BACKLOG = CATEGORIES.findIndex((c) => c.background);
  const isBg = (cat) => cat === BACKLOG;
  // A category with no tunes right now (say, nothing on the rehearsal stand) stays off the web.
  const isEmpty = (cat) => !isBg(cat) && counts[cat] === 0;
  const mainCount = tunes.filter((t) => !isBg(t.cat)).length;

  const state = {
    focus: -1,
    catW: [],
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
    labelBoxes: [],
    selected: -1,
    ticker: -1,
    cardOpen: false,
    group: null,
    downAt: null,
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
      if (isBg(c) || isEmpty(c)) {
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
    const add = (map, key, i) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(i);
    };
    tunes.forEach((t, i) => {
      add(byArtist, t.artist.toLowerCase(), i);
      add(byAlbum, t.album && t.artist ? `${t.album.toLowerCase()}|${t.artist.toLowerCase()}` : "", i);
    });
    chainLinks(byArtist, { max: 40, len: 46, k: 0.18, kind: "artist" });
    chainLinks(byAlbum, { max: 40, len: 30, k: 0.1, kind: "album" });

    // Every tune by the same artist, whatever the album. The resting web chains them
    // (so a big catalog doesn't become a hairball); grabbing or hovering a tune
    // reaches out to all of them at once.
    graph.mates = N.map(() => null);
    for (const list of byArtist.values()) {
      if (list.length < 2) continue;
      const set = new Set(list.map((i) => i + HUBS));
      for (const k of set) graph.mates[k] = set;
    }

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

    // While a tune is held, every tune by that artist springs out into a ring around it,
    // keeping their current order around the circle so the fan opens smoothly.
    const held = graph.drag >= 0 ? graph.mates[graph.drag] : null;
    if (held) {
      const D = N[graph.drag];
      const ring = [...held]
        .filter((k) => k !== graph.drag)
        .map((k) => ({ k, ang: Math.atan2(N[k].y - D.y, N[k].x - D.x) }))
        .sort((p, q) => p.ang - q.ang);
      const R = Math.max(MATE_LEN, ring.length * 11);
      const step = (Math.PI * 2) / ring.length;
      const start = ring.length ? ring[0].ang : 0;
      ring.forEach(({ k }, n) => {
        const M = N[k];
        const tx = D.x + Math.cos(start + n * step) * R;
        const ty = D.y + Math.sin(start + n * step) * R;
        M.vx += (tx - M.x) * MATE_PULL;
        M.vy += (ty - M.y) * MATE_PULL;
      });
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
        p.vx += Math.sin(clock * 0.0006 * DRIFT_SPEED + p.i * 1.7) * DRIFT_FORCE;
        p.vy += Math.cos(clock * 0.0005 * DRIFT_SPEED + p.i * 2.3) * DRIFT_FORCE;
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
      // Backlog stays in the background: no hover or drag unless a search surfaced it.
      if (p.bg && !(state.matches && state.matches.has(p.i))) return;
      const d = Math.hypot(sx(p) - mx, sy(p) - my);
      const lim = Math.max(W < 600 ? 14 : 9, p.r * graph.view.s + 5);
      if (d < lim && d < bestD) {
        bestD = d;
        best = k;
      }
    });
    if (best < 0) {
      // Labels are clickable too: last drawn sits on top.
      for (let n = state.labelBoxes.length - 1; n >= 0; n--) {
        const b = state.labelBoxes[n];
        if (mx >= b.x - 2 && mx <= b.x + b.w + 2 && my >= b.y - 2 && my <= b.y + b.h + 2) return b.i + HUBS;
      }
    }
    return best;
  }

  /* ---------- Labels ---------- */

  // How lit a category is (0 dim to 1 full).
  const catLit = (c) => (state.catW[c] == null ? 1 : state.catW[c]);
  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

  // Random, out-of-step rhythms so the categories never fade in lockstep.
  const breath = CATEGORIES.map(() => ({
    period: BREATH_MIN_MS + Math.random() * (BREATH_MAX_MS - BREATH_MIN_MS),
    phase: Math.random() * Math.PI * 2,
  }));

  function breathTarget(c) {
    const b = breath[c];
    const wave = 0.5 + 0.5 * Math.sin((state.clock / b.period) * Math.PI * 2 + b.phase);
    // Linger near full and near dim, gliding slowly in between; never fully gone.
    return 0.12 + 0.88 * smooth((wave - 0.2) / 0.6);
  }

  function tickCategoryFade(dt, now) {
    if (state.focus >= 0 && now - state.lastCycle > FOCUS_HOLD_MS) state.focus = -1;
    const k = 1 - Math.exp(-dt / (CATEGORY_EASE_MS / 3));
    const targets = CATEGORIES.map((_, c) => {
      if (state.focus >= 0) return c === state.focus ? 1 : 0;
      return state.paused ? 1 : breathTarget(c);
    });
    // Never let the whole web go dark at once: lift everyone until the brightest glows.
    let top = 0;
    targets.forEach((t, c) => {
      if (!isBg(c) && !isEmpty(c)) top = Math.max(top, t);
    });
    const lift = top < 0.85 ? 0.85 - top : 0;
    for (let c = 0; c < CATEGORIES.length; c++) {
      const target = Math.min(1, targets[c] + lift);
      state.catW[c] = catLit(c) + (target - catLit(c)) * k;
    }
  }

  const lerp = (a, b, t) => a + (b - a) * t;

  function tickSpotlight(now) {
    const max = W < 600 ? 4 : 9;
    for (const s of state.spot) {
      if (catLit(tunes[s.i].cat) < 0.45) s.on = false;
      s.a += ((s.on ? 1 : 0) - s.a) * 0.08;
    }
    state.spot = state.spot.filter((s) => s.on || s.a > 0.02);
    if (state.paused) return;
    const live = state.spot.filter((s) => s.on);
    if (now - state.lastSpot < (live.length < max ? 260 : SPOT_SWAP_MS)) return;
    state.lastSpot = now;
    if (live.length >= max) live[0].on = false;
    const pool = [];
    for (let i = 0; i < tunes.length; i++) {
      if (isBg(tunes[i].cat)) continue;
      if (catLit(tunes[i].cat) > 0.7 && !state.spot.some((s) => s.i === i)) pool.push(i);
    }
    if (pool.length) state.spot.push({ i: pool[(Math.random() * pool.length) | 0], a: 0, on: true });
  }

  function drawLabel(x, y, r, text, sub, alpha, strong, tuneIndex) {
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
    if (tuneIndex >= 0 && alpha > 0.3) state.labelBoxes.push({ i: tuneIndex, x: tx, y: y - 8, w, h: sub ? 30 : 16 });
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
    const mates = hv >= 0 ? graph.mates[hv] : null;
    let near = hv >= 0 ? graph.adj[hv] : null;
    if (near && mates) near = new Set([...near, ...mates]);
    // 1 = fully lit, 0 = dimmed. Hover is instant; category focus cross-fades.
    const litNode = (k) => {
      if (near) return k === hv || near.has(k) ? 1 : 0;
      const p = N[k];
      if (!p.hub && state.matches && !state.matches.has(p.i)) return 0;
      return catLit(p.cat);
    };

    for (const l of graph.links) {
      const A = N[l.a];
      const B = N[l.b];
      const lit = near && (l.a === hv || l.b === hv);
      if (l.bg && !lit) {
        if (l.kind === "hub" && state.matches) continue;
        ctx.globalAlpha = state.matches || near ? 0.02 : 0.045;
      } else {
        const w = near ? 0 : Math.min(litNode(l.a), litNode(l.b));
        ctx.globalAlpha = lit ? 0.9 : lerp(0.06, l.kind === "hub" ? 0.28 : 0.5, w);
      }
      ctx.strokeStyle = l.kind === "hub" ? colors.cat[B.cat] : colors.muted;
      ctx.lineWidth = lit ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(sx(A), sy(A));
      ctx.lineTo(sx(B), sy(B));
      ctx.stroke();
    }

    // The hovered or held tune reaches out to every tune by the same artist.
    if (mates) {
      const H = N[hv];
      ctx.strokeStyle = colors.cat[H.cat];
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.7;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (const k of mates) {
        if (k === hv || graph.adj[hv].has(k)) continue;
        ctx.moveTo(sx(H), sy(H));
        ctx.lineTo(sx(N[k]), sy(N[k]));
      }
      ctx.stroke();
      ctx.setLineDash([]);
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
      const w = litNode(k);
      ctx.globalAlpha = lerp(0.16, 1, w);
      // A glowing hub wears a soft halo that swells as its category lights up.
      const glow = p.hub && !near ? smooth((w - 0.55) / 0.45) : 0;
      if (glow > 0.02) {
        const pulse = 0.5 + 0.5 * Math.sin(state.clock * 0.002 + p.cat * 1.9);
        ctx.fillStyle = colors.cat[p.cat];
        ctx.globalAlpha = glow * (0.1 + 0.08 * pulse);
        ctx.beginPath();
        ctx.arc(x, y, r * (1.7 + 0.25 * pulse) + 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = lerp(0.16, 1, w);
      }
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

    // Ring the tune whose card is open.
    if (state.selected >= 0) {
      const p = N[state.selected + HUBS];
      ctx.globalAlpha = 1;
      ctx.strokeStyle = colors.cat[p.cat];
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sx(p), sy(p), Math.max(p.r * rScale, 3) + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    state.labelBoxes = [];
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
    if (state.selected >= 0) labels.set(state.selected, 1);
    // Name the song of the moment on the web too (backlog tunes stay in the background).
    if (state.ticker >= 0 && !state.matches && hv < 0 && !isBg(tunes[state.ticker].cat)) labels.set(state.ticker, 1);
    if (hv >= HUBS) {
      labels.set(hv - HUBS, 1);
      for (const k of near) if (k >= HUBS) labels.set(k - HUBS, Math.max(labels.get(k - HUBS) || 0, 0.95));
    }
    for (const [i, a] of labels) {
      const p = N[i + HUBS];
      const isHover = i + HUBS === hv;
      const faded = hv >= 0 && !(isHover || near.has(i + HUBS));
      const sub = isHover ? subtitle(tunes[i]) : isBg(tunes[i].cat) && state.matches ? "Backlog" : "";
      drawLabel(sx(p), sy(p), p.r * rScale, tunes[i].title, sub, a * (faded ? 0.15 : 1), isHover || i === state.selected, i);
    }

    ctx.textAlign = "center";
    for (let c = 0; c < CATEGORIES.length; c++) {
      if (isBg(c) || isEmpty(c)) continue;
      const p = N[c];
      const x = sx(p);
      const y = sy(p) - p.r * rScale - 9;
      const text = `${CATEGORIES[c].key} · ${counts[c]}`;
      ctx.globalAlpha = lerp(0.3, 1, litNode(c));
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
    tickCategoryFade(dt, now);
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

  function setFocus(idx) {
    state.focus = idx;
    state.lastCycle = performance.now();
  }

  function runSearch(value) {
    state.group = null;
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
      state.downAt = { x, y, k };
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
    canvas.addEventListener("pointerup", (e) => {
      const [x, y] = localPoint(e);
      const d = state.downAt;
      state.downAt = null;
      release();
      // A press that barely moved is a click: open that tune's card.
      if (!d || Math.hypot(x - d.x, y - d.y) >= CLICK_SLOP) return;
      if (d.k >= HUBS) openSong(d.k - HUBS);
      // Clicking a hub spotlights its category; clicking it again returns to All.
      else if (d.k >= 0) setFocus(state.focus === d.k ? -1 : d.k);
    });
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") {
        state.pointerInside = false;
        state.hover = -1;
      }
    });
  }

  /* ---------- Song card ---------- */

  let factsPromise = null;
  function loadFacts() {
    if (!factsPromise) {
      factsPromise = fetch(FACTS_URL)
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}));
    }
    return factsPromise;
  }

  const esc = (str) =>
    String(str || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function factsHtml(t, text) {
    const paras = String(text || "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
    // The sheet opens each entry with a "Title - Artist" heading line; the card already shows that.
    if (paras.length > 1 && paras[0].length < t.title.length + t.artist.length + 12 && paras[0].toLowerCase().startsWith(t.title.slice(0, 6).toLowerCase())) {
      paras.shift();
    }
    return paras
      .map((para) => {
        let html = esc(para).replace(/\*([^*\n]+)\*/g, "<em>$1</em>").replace(/\n/g, "<br>");
        const milestone = html.match(/^Billboard Milestone:\s*/i);
        if (milestone) return `<p class="tt-card-milestone"><strong>Billboard milestone</strong> ${html.slice(milestone[0].length)}</p>`;
        return `<p>${html}</p>`;
      })
      .join("");
  }

  const sameArtist = (a, b) => a.artist && a.artist.toLowerCase() === b.artist.toLowerCase();
  const sameAlbum = (a, b) => sameArtist(a, b) && a.album && a.album.toLowerCase() === b.album.toLowerCase();

  function relatedSet(i, kind) {
    const t = tunes[i];
    const m = new Set();
    tunes.forEach((u, j) => {
      if (kind === "artist" ? sameArtist(t, u) : sameAlbum(t, u)) m.add(j);
    });
    return m;
  }

  function catTag(cat) {
    return `<span class="tt-card-cat" style="--tt-pill-color: var(${CATEGORIES[cat].colorVar});"><span class="tt-dot" style="background: var(${CATEGORIES[cat].colorVar});"></span>${CATEGORIES[cat].key}</span>`;
  }

  function showCard(html) {
    const card = $("#tt-card");
    const body = $("#tt-card-body");
    if (!card || !body) return;
    body.innerHTML = html;
    body.scrollTop = 0;
    card.hidden = false;
    state.cardOpen = true;
  }

  function openSong(i) {
    const t = tunes[i];
    if (!t) return;
    state.selected = i;
    const artistCount = t.artist ? relatedSet(i, "artist").size : 0;
    const albumCount = t.album ? relatedSet(i, "album").size : 0;
    const link = (kind, label, count) =>
      `<button type="button" class="tt-card-link" data-tt-related="${kind}" data-tt-index="${i}">${esc(label)}</button>` +
      (count > 1 ? ` <span class="tt-card-count">${count} tunes</span>` : "");
    const rows = [
      t.artist ? `<dt>Artist</dt><dd>${link("artist", t.artist, artistCount)}</dd>` : "",
      t.album ? `<dt>Album</dt><dd>${link("album", t.album, albumCount)}</dd>` : "",
      t.year ? `<dt>Year</dt><dd>${esc(t.year)}</dd>` : "",
    ].join("");
    showCard(`
      ${catTag(t.cat)}
      <h3 class="tt-card-title" id="tt-card-title">${esc(t.title)}</h3>
      ${rows ? `<dl class="tt-card-meta">${rows}</dl>` : ""}
      <div class="tt-card-facts" id="tt-card-facts"><p class="tt-card-muted">Loading notes…</p></div>
    `);
    loadFacts().then((facts) => {
      if (state.selected !== i) return;
      const box = $("#tt-card-facts");
      const text = facts[`${t.title}|${t.artist}`.toLowerCase()];
      if (box) box.innerHTML = text ? factsHtml(t, text) : `<p class="tt-card-muted">No notes on this one yet.</p>`;
    });
  }

  function openGroup(i, kind) {
    const t = tunes[i];
    const set = relatedSet(i, kind);
    state.group = { set, from: i };
    state.matches = set;
    const out = $("#tt-search-count");
    if (out) out.textContent = `${set.size} ${set.size === 1 ? "tune" : "tunes"}`;
    const list = [...set]
      .sort((a, b) => (tunes[a].year || "").localeCompare(tunes[b].year || "") || tunes[a].title.localeCompare(tunes[b].title))
      .map(
        (j) => `<li><button type="button" class="tt-card-song" data-tt-song="${j}"><span class="tt-dot" style="background: var(${CATEGORIES[tunes[j].cat].colorVar});"></span><span>${esc(tunes[j].title)}</span>${tunes[j].year ? `<small>${esc(tunes[j].year)}</small>` : ""}</button></li>`
      )
      .join("");
    const heading = kind === "artist" ? esc(t.artist) : `<em>${esc(t.album)}</em>`;
    const sub = kind === "artist" ? "Every tune by this artist in the book" : `${esc(t.artist)}${t.year ? ` · ${esc(t.year)}` : ""}`;
    showCard(`
      <button type="button" class="tt-card-back" data-tt-song="${i}">← ${esc(t.title)}</button>
      <h3 class="tt-card-title" id="tt-card-title">${heading}</h3>
      <p class="tt-card-sub">${sub}</p>
      <ul class="tt-card-list">${list}</ul>
    `);
  }

  function closeCard() {
    const card = $("#tt-card");
    if (card) card.hidden = true;
    state.cardOpen = false;
    state.selected = -1;
    if (state.group) {
      state.group = null;
      runSearch($("#tt-search")?.value || "");
    }
    canvas.focus?.();
  }

  function bindCard() {
    const card = $("#tt-card");
    if (!card) return;
    $("#tt-card-close")?.addEventListener("click", closeCard);
    card.addEventListener("click", (e) => {
      const rel = e.target.closest("[data-tt-related]");
      if (rel) return openGroup(Number(rel.dataset.ttIndex), rel.dataset.ttRelated);
      const song = e.target.closest("[data-tt-song]");
      if (song) {
        if (state.group) {
          state.group = null;
          runSearch($("#tt-search")?.value || "");
        }
        openSong(Number(song.dataset.ttSong));
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.cardOpen) closeCard();
    });
  }

  /* ---------- Song of the moment ---------- */

  const factKey = (t) => `${t.title}|${t.artist}`.toLowerCase();

  // First paragraph of a tune's facts, trimmed to a teaser.
  function snippet(t, text) {
    const paras = String(text || "").split(/\n\s*\n/).map((x) => x.replace(/\*/g, "").trim()).filter(Boolean);
    if (paras.length > 1 && paras[0].length < t.title.length + t.artist.length + 12 && paras[0].toLowerCase().startsWith(t.title.slice(0, 6).toLowerCase())) {
      paras.shift();
    }
    const first = (paras[0] || "").replace(/^Billboard Milestone:\s*/i, "").replace(/\s+/g, " ");
    if (first.length <= TICKER_SNIPPET) return first;
    return first.slice(0, first.lastIndexOf(" ", TICKER_SNIPPET)).replace(/[,;:.\s]+$/, "") + "…";
  }

  function initTicker() {
    const box = $("#tt-ticker");
    const body = $("#tt-ticker-body");
    if (!box || !body) return;
    let facts = null;
    let hovering = false;
    const recent = [];

    function pick() {
      // Prefer tunes with a story to tell; any category (status is never shown).
      const withFacts = facts ? tunes.map((t, i) => i).filter((i) => facts[factKey(tunes[i])]) : [];
      const pool = (withFacts.length ? withFacts : tunes.map((_, i) => i)).filter((i) => !recent.includes(i));
      const i = pool[(Math.random() * pool.length) | 0];
      recent.push(i);
      if (recent.length > 30) recent.shift();
      return i;
    }

    function render(i) {
      const t = tunes[i];
      state.ticker = i;
      const meta = [t.artist, t.album, t.year].filter(Boolean).map(esc).join(" · ");
      const lore = facts ? snippet(t, facts[factKey(t)]) : "";
      body.innerHTML = `
        <button type="button" class="tt-ticker-title" data-tt-ticker-open>${esc(t.title)}</button>
        ${meta ? `<span class="tt-ticker-meta">${meta}</span>` : ""}
        ${lore ? `<p class="tt-ticker-lore">${esc(lore)} <button type="button" class="tt-ticker-more" data-tt-ticker-open>Read the full story →</button></p>` : ""}`;
    }

    function next() {
      if (hovering || !state.visible) return;
      const i = pick();
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return render(i);
      box.classList.add("is-fading");
      setTimeout(() => {
        render(i);
        box.classList.remove("is-fading");
      }, 450);
    }

    box.addEventListener("click", (e) => {
      if (!e.target.closest("[data-tt-ticker-open]") || state.ticker < 0) return;
      openSong(state.ticker);
      $("#tt-graph")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    box.addEventListener("pointerenter", () => (hovering = true));
    box.addEventListener("pointerleave", () => (hovering = false));
    box.addEventListener("focusin", () => (hovering = true));
    box.addEventListener("focusout", () => (hovering = false));

    render(pick());
    box.hidden = false;
    // Fetch the stories only once the strip scrolls into view.
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      io.disconnect();
      loadFacts().then((f) => {
        facts = f || {};
        render(pick());
        setInterval(next, TICKER_MS);
      });
    });
    io.observe(box);
  }

  function init() {
    canvas = $("#tt-canvas");
    if (!canvas || !tunes.length) return;
    ctx = canvas.getContext("2d");

    const hint = $("#tt-hint");
    if (hint && window.matchMedia?.("(pointer: coarse)").matches) hint.textContent = "Tap a song for its story, or drag a dot. Faint dots are the backlog: search to find them.";

    const search = $("#tt-search");
    if (search && hasArtists) search.placeholder = "Find a tune, artist or album";
    if (search) search.addEventListener("input", () => runSearch(search.value));

    canvas.setAttribute(
      "aria-label",
      `Repertoire web of ${mainCount} tunes: ${CATEGORIES.map((c, i) => `${counts[i]} ${c.key}`).join(", ")}.`
    );

    // Visitors who ask for reduced motion get a still web.
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) state.paused = true;

    readColors();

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
    bindCard();
    initTicker();
    buildGraph();
    state.lastCycle = performance.now();
    start();

    // Lets other parts of the page (the song request form) open a song card.
    window.BT_TERVOTUNES = {
      openSong(title, status) {
        const want = String(title || "").toLowerCase();
        const wantStatus = String(status || "").toLowerCase();
        let i = tunes.findIndex((t) => t.title.toLowerCase() === want && CATEGORIES[t.cat].key.toLowerCase() === wantStatus);
        if (i < 0) i = tunes.findIndex((t) => t.title.toLowerCase() === want);
        if (i < 0) return false;
        $("#tt-stage")?.scrollIntoView({ behavior: "smooth", block: "center" });
        openSong(i);
        return true;
      },
    };
  }

  document.addEventListener("DOMContentLoaded", init);
})();
