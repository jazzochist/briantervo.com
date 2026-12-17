/**
 * Main interactive controller for briantervo.com
 * Dual-theme switch, native HTML5 studio audio deck, shows calendar & .ics export,
 * AI capabilities, Music & Tech Research blog (search/category/tags/reader/draft studio),
 * photo gallery + keyboard lightbox, and dual Booking / Contact forms.
 */

(function () {
  const DATA = window.BT_SITE_DATA;
  const MD = window.BT_MARKDOWN;

  const STORAGE_KEYS = {
    theme: "bt_theme_mode_v2",
  };

  const state = {
    themeMode: "auto",
    theme: "light",
    currentTrackIdx: 0,
    isPlaying: false,
    showsTab: "upcoming",
    galleryCategory: "All",
    lightboxIdx: 0,
    visiblePhotos: DATA.photos.slice(),
    blogDomain: "Music",
    blogNotebook: "All",
    blogFormat: "all",
    blogView: "grid",
    blogPageLimit: 9,
    blogQuery: "",
    posts: [],
    articleBodyCache: new Map(),
    activeArticleSlug: null,
    activeDeckNav: null,
    contactMode: "booking",
  };

  const audio = new Audio();
  audio.preload = "metadata";
  let waveTimer = null;

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function formatTime(secs) {
    if (!Number.isFinite(secs) || secs < 0) return "0:00";
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function formatDate(iso) {
    if (!iso) return "";
    const parts = iso.split("-").map(Number);
    if (parts.length !== 3) return iso;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  /* ------------------------------------------------------------------------
     Theme Controller (Auto + Editorial Daylight + Studio Dark)
     ------------------------------------------------------------------------ */
  const systemDarkQuery =
    window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function resolveTheme(mode) {
    if (mode === "light" || mode === "dark") return mode;
    return systemDarkQuery && systemDarkQuery.matches ? "dark" : "light";
  }

  function applyThemeMode(mode, persist = true) {
    const normalized = mode === "light" || mode === "dark" ? mode : "auto";
    const resolved = resolveTheme(normalized);
    state.themeMode = normalized;
    state.theme = resolved;

    document.documentElement.setAttribute("data-theme-mode", normalized);
    document.documentElement.setAttribute("data-theme", resolved);

    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEYS.theme, normalized);
      } catch (_) {}
    }

    $$("[data-theme-opt]").forEach((btn) => {
      const active = btn.dataset.themeOpt === normalized;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
      if (btn.dataset.themeOpt === "auto") {
        btn.title = `Auto (currently ${resolved === "dark" ? "Studio Dark" : "Editorial Daylight"})`;
      }
    });
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEYS.theme);
    } catch (_) {}

    const initialMode = saved === "light" || saved === "dark" || saved === "auto" ? saved : "auto";
    applyThemeMode(initialMode, false);

    $$("[data-theme-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        applyThemeMode(btn.dataset.themeOpt, true);
      });
    });

    if (systemDarkQuery) {
      const handleSystemChange = () => {
        if (state.themeMode === "auto") {
          applyThemeMode("auto", false);
        }
      };
      if (typeof systemDarkQuery.addEventListener === "function") {
        systemDarkQuery.addEventListener("change", handleSystemChange);
      } else if (typeof systemDarkQuery.addListener === "function") {
        systemDarkQuery.addListener(handleSystemChange);
      }
    }
  }

  /* ------------------------------------------------------------------------
     Navigation & Mobile Drawer
     ------------------------------------------------------------------------ */
  function initNavigation() {
    const mobileBtn = $("#mobile-menu-btn");
    const mobileNav = $("#mobile-nav");
    if (mobileBtn && mobileNav) {
      mobileBtn.addEventListener("click", () => {
        const open = mobileNav.classList.toggle("is-open");
        mobileBtn.setAttribute("aria-expanded", String(open));
      });
      $$("a", mobileNav).forEach((link) => {
        link.addEventListener("click", () => {
          mobileNav.classList.remove("is-open");
          mobileBtn.setAttribute("aria-expanded", "false");
        });
      });
    }

    // Highlight active section on scroll
    const sections = ["music", "tervotunes", "research", "photos", "about"]
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            $$(".nav-link").forEach((el) => {
              el.classList.toggle("is-active", el.getAttribute("href") === `#${id}`);
            });
          }
        });
      },
      { rootMargin: "-30% 0px -55% 0px" }
    );
    sections.forEach((sec) => observer.observe(sec));

    window.addEventListener(
      "scroll",
      () => {
        if (window.scrollY < 160) {
          $$(".nav-link").forEach((el) => el.classList.remove("is-active"));
        }
      },
      { passive: true }
    );
  }

  /* ------------------------------------------------------------------------
     Studio Audio Player (Real MP3 Playback + Waveform Bars)
     ------------------------------------------------------------------------ */
  function renderWaveformBars() {
    const container = $("#waveform-bars");
    if (!container) return;
    container.innerHTML = Array.from({ length: 14 }, (_, i) => {
      const base = 18 + ((i * 19) % 38);
      return `<span class="waveform-bar" style="height:${base}%"></span>`;
    }).join("");
  }

  function startWaveAnimation() {
    stopWaveAnimation();
    const bars = $$(".waveform-bar");
    waveTimer = window.setInterval(() => {
      bars.forEach((bar) => {
        const h = 18 + Math.floor(Math.random() * 78);
        bar.style.height = `${h}%`;
      });
    }, 150);
  }

  function stopWaveAnimation() {
    if (waveTimer) {
      clearInterval(waveTimer);
      waveTimer = null;
    }
    $$(".waveform-bar").forEach((bar, i) => {
      bar.style.height = `${20 + ((i * 17) % 30)}%`;
    });
  }

  function loadTrack(idx, autoPlay = false) {
    state.currentTrackIdx = (idx + DATA.recordings.length) % DATA.recordings.length;
    const track = DATA.recordings[state.currentTrackIdx];

    audio.src = track.src;
    $("#deck-track-title").textContent = track.title;
    $("#deck-track-meta").textContent = `${track.composer} · ${track.context}`;
    $("#deck-time-current").textContent = "0:00";
    $("#deck-time-total").textContent = track.duration;
    $("#deck-scrubber-fill").style.width = "0%";

    renderTracklist();

    if (autoPlay) {
      audio
        .play()
        .then(() => setPlayingUI(true))
        .catch(() => setPlayingUI(false));
    } else {
      setPlayingUI(false);
    }
  }

  function setPlayingUI(playing) {
    state.isPlaying = playing;
    const deck = $("#studio-deck");
    const playIcon = $("#icon-play");
    const pauseIcon = $("#icon-pause");
    const playBtn = $("#deck-play-btn");
    if (deck) deck.classList.toggle("is-playing", playing);
    if (playIcon) playIcon.style.display = playing ? "none" : "block";
    if (pauseIcon) pauseIcon.style.display = playing ? "block" : "none";
    if (playBtn) playBtn.setAttribute("aria-label", playing ? "Pause recording" : "Play recording");
    if (playing) startWaveAnimation();
    else stopWaveAnimation();
  }

  function renderTracklist() {
    const list = $("#tracklist");
    if (!list) return;
    list.innerHTML = DATA.recordings
      .map((t, i) => {
        const active = i === state.currentTrackIdx;
        return `
          <li class="track-row ${active ? "is-active" : ""}" data-track-idx="${i}" role="button" tabindex="0" aria-label="Play ${MD.escapeHtml(t.title)}">
            <span class="track-num">${active && state.isPlaying ? "▶" : String(i + 1).padStart(2, "0")}</span>
            <div class="track-info">
              <div class="track-name">${MD.escapeHtml(t.title)}</div>
              <div class="track-sub">${MD.escapeHtml(t.composer)} · ${MD.escapeHtml(t.category)}</div>
            </div>
            <span class="track-dur">${MD.escapeHtml(t.duration)}</span>
          </li>
        `;
      })
      .join("");

    $$(".track-row", list).forEach((row) => {
      const activate = () => {
        const idx = Number(row.dataset.trackIdx);
        if (idx === state.currentTrackIdx) {
          togglePlay();
        } else {
          loadTrack(idx, true);
        }
      };
      row.addEventListener("click", activate);
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });
    });
  }

  function togglePlay() {
    if (!audio.src) {
      loadTrack(state.currentTrackIdx, true);
      return;
    }
    if (audio.paused) {
      audio
        .play()
        .then(() => {
          setPlayingUI(true);
          renderTracklist();
        })
        .catch(() => setPlayingUI(false));
    } else {
      audio.pause();
      setPlayingUI(false);
      renderTracklist();
    }
  }

  function initAudioPlayer() {
    renderWaveformBars();
    loadTrack(0, false);

    $("#deck-play-btn").addEventListener("click", togglePlay);
    $("#deck-prev-btn").addEventListener("click", () => loadTrack(state.currentTrackIdx - 1, state.isPlaying));
    $("#deck-next-btn").addEventListener("click", () => loadTrack(state.currentTrackIdx + 1, state.isPlaying));

    const scrubber = $("#deck-scrubber");
    scrubber.addEventListener("click", (e) => {
      if (!audio.duration) return;
      const rect = scrubber.getBoundingClientRect();
      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      audio.currentTime = pct * audio.duration;
    });

    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration)) {
        $("#deck-time-total").textContent = formatTime(audio.duration);
      }
    });

    audio.addEventListener("timeupdate", () => {
      if (!audio.duration) return;
      const pct = (audio.currentTime / audio.duration) * 100;
      $("#deck-scrubber-fill").style.width = `${pct}%`;
      $("#deck-time-current").textContent = formatTime(audio.currentTime);
    });

    audio.addEventListener("ended", () => {
      loadTrack(state.currentTrackIdx + 1, true);
    });
  }

  /* ------------------------------------------------------------------------
     Upcoming Shows & Live Google Calendar Toggle
     ------------------------------------------------------------------------ */
  function downloadShowIcs(show) {
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//briantervo.com//Live Shows//EN",
      "BEGIN:VEVENT",
      `DTSTART;TZID=America/New_York:${show.isoStart}`,
      `DTEND;TZID=America/New_York:${show.isoEnd}`,
      `SUMMARY:${show.act} (feat. Brian Tervo)`,
      `LOCATION:${show.venue}, ${show.city}`,
      "DESCRIPTION:Live performance listed on briantervo.com",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `brian-tervo-${show.month.toLowerCase()}-${show.day}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function renderShows() {
    const list = $("#shows-list");
    if (!list) return;
    const items = state.showsTab === "upcoming" ? DATA.shows.upcoming : DATA.shows.recent;

    list.innerHTML = items
      .map(
        (s, idx) => `
      <div class="show-item">
        <div class="show-date" aria-label="${s.month} ${s.day}, ${s.year}">
          <span class="show-month">${MD.escapeHtml(s.month)}</span>
          <span class="show-day">${MD.escapeHtml(s.day)}</span>
          <span class="show-year">${MD.escapeHtml(s.year)}</span>
        </div>
        <div>
          <div class="show-act">${MD.escapeHtml(s.act)}</div>
          <div class="show-venue">${MD.escapeHtml(s.venue)} · ${MD.escapeHtml(s.city)}</div>
          <div class="show-time">${MD.escapeHtml(s.time)}</div>
        </div>
        ${
          s.isoStart
            ? `<button type="button" class="btn btn-secondary btn-sm show-cal-btn" data-ics-idx="${idx}">+ .ics</button>`
            : `<span class="mono" style="font-size:0.72rem;color:var(--ink-muted);">Played</span>`
        }
      </div>
    `
      )
      .join("");

    $$("[data-ics-idx]", list).forEach((btn) => {
      btn.addEventListener("click", () => {
        downloadShowIcs(DATA.shows.upcoming[Number(btn.dataset.icsIdx)]);
      });
    });
  }

  function initShows() {
    renderShows();
    $$("[data-shows-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.showsTab = btn.dataset.showsTab;
        $$("[data-shows-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
        renderShows();
      });
    });

    const toggleCal = $("#toggle-gcal-btn");
    const embedWrap = $("#calendar-embed-wrap");
    const iframe = $("#gcal-iframe");
    if (toggleCal && embedWrap && iframe) {
      toggleCal.addEventListener("click", () => {
        const isOpen = embedWrap.classList.toggle("is-open");
        if (isOpen && !iframe.src) {
          iframe.src = DATA.contact.calendarEmbedUrl;
        }
        toggleCal.textContent = isOpen ? "Hide Live Calendar" : "View Full Google Calendar";
      });
    }
  }

  /* ------------------------------------------------------------------------
     AI Engineering Capabilities
     ------------------------------------------------------------------------ */
  function renderAiCapabilities() {
    const grid = $("#capabilities-grid");
    if (!grid) return;
    grid.innerHTML = DATA.aiCapabilities
      .map(
        (cap) => `
      <article class="capability-cell">
        <span class="capability-index">${MD.escapeHtml(cap.index)}</span>
        <h3 class="capability-title">${MD.escapeHtml(cap.title)}</h3>
        <p class="capability-desc">${MD.escapeHtml(cap.description)}</p>
        <div class="capability-tags">
          ${cap.tags.map((t) => `<span class="tech-tag">${MD.escapeHtml(t)}</span>`).join("")}
        </div>
      </article>
    `
      )
      .join("");
  }

  /* ------------------------------------------------------------------------
     Versatile Knowledge & Media Library
     (Domain Tabs · Notebook Selector · Format Filter · Pagination · Media Modal)
     ------------------------------------------------------------------------ */
  const DOMAIN_PILLARS = ["Music", "Tech & AI", "More Ideas"];
  const NOTEBOOK_ORDER = [
    "Buffalo Saxophone Legends",
    "Jazz History",
    "Miles Davis",
    "Led Zeppelin",
    "Vibe Coding in Audio",
    "Performance Psychology",
    "Hardware & Live Rigs",
  ];
  const FORMAT_META = {
    article: { label: "Article", plural: "Articles", cta: "Read →", badgeClass: "" },
    slides: { label: "Slide Deck", plural: "Slide Decks", cta: "View Deck →", badgeClass: "post-format-badge--slides" },
    video: { label: "Video", plural: "Video", cta: "Watch →", badgeClass: "post-format-badge--video" },
    audio: { label: "Audio", plural: "Audio", cta: "Listen →", badgeClass: "post-format-badge--audio" },
  };

  function getPostDomain(post) {
    return (post.domain || "").trim() || "Music";
  }

  function getPostFormat(post) {
    const f = String(post.format || "article").toLowerCase();
    return FORMAT_META[f] ? f : "article";
  }

  function getPostNotebook(post) {
    return (post.notebook || "").trim();
  }

  function loadAllPosts() {
    const basePosts = Array.isArray(window.BT_INITIAL_POSTS) ? window.BT_INITIAL_POSTS : [];
    state.posts = basePosts.slice().sort((a, b) => {
      const dateCmp = (b.date || "").localeCompare(a.date || "");
      if (dateCmp !== 0) return dateCmp;
      return (a.order ?? 999) - (b.order ?? 999);
    });
  }

  function getDomains() {
    const counts = new Map(DOMAIN_PILLARS.map((d) => [d, 0]));
    state.posts.forEach((p) => {
      const d = getPostDomain(p);
      counts.set(d, (counts.get(d) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([key, count]) => ({ key, count }));
  }

  function getDomainPosts() {
    if (state.blogDomain === "All") return state.posts;
    return state.posts.filter((p) => getPostDomain(p) === state.blogDomain);
  }

  function getNotebooksInScope(posts) {
    const map = new Map();
    posts.forEach((p) => {
      const nb = getPostNotebook(p);
      if (!nb) return;
      if (!map.has(nb)) map.set(nb, { key: nb, count: 0, sources: 0 });
      const entry = map.get(nb);
      entry.count++;
      entry.sources += Number(p.sourceCount || 0);
    });
    return Array.from(map.values()).sort((a, b) => {
      const ia = NOTEBOOK_ORDER.indexOf(a.key);
      const ib = NOTEBOOK_ORDER.indexOf(b.key);
      if (ia !== -1 || ib !== -1) {
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      }
      return a.key.localeCompare(b.key);
    });
  }

  function matchesQuery(post, q) {
    if (!q) return true;
    const hay = `${post.title} ${post.summary} ${getPostDomain(post)} ${getPostNotebook(post)} ${getPostFormat(post)} ${(post.tags || []).join(" ")}`.toLowerCase();
    return hay.includes(q);
  }

  function hasSlides(post) {
    return Boolean((Array.isArray(post.slides) && post.slides.length > 0) || (getPostFormat(post) === "slides" && post.embedUrl));
  }

  function hasCompanionAudio(post) {
    const f = getPostFormat(post);
    return Boolean(post.mediaUrl && (f === "slides" || f === "article"));
  }

  function matchesFormatFilter(post, filterKey) {
    if (filterKey === "all") return true;
    const f = getPostFormat(post);
    if (filterKey === "slides") return f === "slides" || hasSlides(post);
    if (filterKey === "audio") return f === "audio" || hasCompanionAudio(post);
    return f === filterKey;
  }

  function getFormatBadgeInfo(post) {
    const f = getPostFormat(post);
    if (f === "article" && hasSlides(post) && hasCompanionAudio(post)) {
      return { label: "Article · Deck · Audio", cta: "Open Bundle →", badgeClass: "post-format-badge--bundle" };
    }
    if (f === "article" && hasSlides(post)) {
      return { label: "Article + Deck", cta: "Read & View →", badgeClass: "post-format-badge--slides" };
    }
    if (f === "slides" && hasCompanionAudio(post)) {
      return { label: "Deck + Audio", cta: "Open Deck →", badgeClass: "post-format-badge--slides" };
    }
    if (f === "article" && hasCompanionAudio(post)) {
      return { label: "Article + Audio", cta: "Read & Listen →", badgeClass: "post-format-badge--audio" };
    }
    return FORMAT_META[f];
  }

  function getFilteredPosts() {
    const q = state.blogQuery.trim().toLowerCase();
    return getDomainPosts().filter((post) => {
      if (state.blogNotebook !== "All" && getPostNotebook(post) !== state.blogNotebook) return false;
      if (!matchesFormatFilter(post, state.blogFormat)) return false;
      if (!matchesQuery(post, q)) return false;
      return true;
    });
  }

  function renderBlogControls() {
    const domains = getDomains();
    const domainPosts = getDomainPosts();
    const notebooks = getNotebooksInScope(domainPosts);

    // 1. Top-level Category Tabs (clean labels, no noisy count badges)
    const tabsWrap = $("#domain-tabs");
    if (tabsWrap) {
      const tabs = [
        ...domains.map((d) => ({ key: d.key, label: d.key })),
        { key: "All", label: "All Library" },
      ];
      tabsWrap.innerHTML = tabs
        .map(
          (t) =>
            `<button type="button" class="nb-tab ${state.blogDomain === t.key ? "is-active" : ""}" data-blog-domain="${MD.escapeHtml(t.key)}" role="tab" aria-selected="${state.blogDomain === t.key}">${MD.escapeHtml(t.label)}</button>`
        )
        .join("");

      $$("[data-blog-domain]", tabsWrap).forEach((btn) => {
        btn.addEventListener("click", () => {
          state.blogDomain = btn.dataset.blogDomain;
          state.blogNotebook = "All";
          state.blogFormat = "all";
          state.blogPageLimit = 9;
          renderBlogControls();
          renderBlogPosts();
        });
      });
    }

    // 2. Panel Header
    const activeTitleEl = $("#nb-active-title");
    const activeStatsEl = $("#nb-active-stats");
    if (activeTitleEl) {
      activeTitleEl.textContent = state.blogDomain === "All" ? "All Library" : state.blogDomain;
    }
    if (activeStatsEl) {
      activeStatsEl.textContent = domainPosts.length ? "" : "Ready for articles, slide decks & media";
    }

    // 3. Scalable Notebook Dropdown (auto-shown only when a domain grows past 8 notebooks)
    const selectEl = $("#nb-select");
    if (selectEl) {
      if (notebooks.length > 8) {
        selectEl.style.display = "";
        selectEl.innerHTML =
          `<option value="All">All Notebooks</option>` +
          notebooks
            .map(
              (nb) =>
                `<option value="${MD.escapeHtml(nb.key)}" ${state.blogNotebook === nb.key ? "selected" : ""}>${MD.escapeHtml(nb.key)}</option>`
            )
            .join("");
      } else {
        selectEl.style.display = "none";
      }
    }

    // 4. Labeled Notebook Filter Row (shown whenever a domain has multiple notebooks)
    const chipsWrap = $("#notebook-chips");
    if (chipsWrap) {
      if (notebooks.length > 1) {
        const chips = [
          { key: "All", label: "All" },
          ...notebooks.map((nb) => ({ key: nb.key, label: nb.key })),
        ];
        chipsWrap.hidden = false;
        chipsWrap.innerHTML =
          `<span class="nb-filter-label">Notebooks</span>` +
          chips
            .map(
              (c) =>
                `<button type="button" class="nb-chip ${state.blogNotebook === c.key ? "is-active" : ""}" data-nb-chip="${MD.escapeHtml(c.key)}">${MD.escapeHtml(c.label)}</button>`
            )
            .join("");
        $$("[data-nb-chip]", chipsWrap).forEach((btn) => {
          btn.addEventListener("click", () => {
            state.blogNotebook = btn.dataset.nbChip;
            state.blogFormat = "all";
            state.blogPageLimit = 9;
            renderBlogControls();
            renderBlogPosts();
          });
        });
      } else {
        chipsWrap.innerHTML = "";
        chipsWrap.hidden = true;
      }
    }

    // 5. Labeled Format Filter Pills (only render formats that exist; hide row if <= 1 format)
    const formatCounts = { article: 0, slides: 0, audio: 0, video: 0 };
    const nbScoped =
      state.blogNotebook === "All"
        ? domainPosts
        : domainPosts.filter((p) => getPostNotebook(p) === state.blogNotebook);
    nbScoped.forEach((p) => {
      const f = getPostFormat(p);
      formatCounts[f] = (formatCounts[f] || 0) + 1;
      if (f !== "slides" && hasSlides(p)) formatCounts.slides += 1;
      if (f !== "audio" && hasCompanionAudio(p)) formatCounts.audio += 1;
    });

    const availableFormats = [
      { key: "article", label: "Articles", count: formatCounts.article },
      { key: "slides", label: "Slide Decks", count: formatCounts.slides },
      { key: "audio", label: "Audio", count: formatCounts.audio },
      { key: "video", label: "Video", count: formatCounts.video },
    ].filter((f) => f.count > 0);

    if (state.blogFormat !== "all" && !availableFormats.some((f) => f.key === state.blogFormat)) {
      state.blogFormat = "all";
    }

    const formatBar = $("#nb-format-bar");
    const formatWrap = $("#format-pills");
    if (formatWrap) {
      if (availableFormats.length > 1) {
        if (formatBar) formatBar.hidden = false;
        const formats = [{ key: "all", label: "All" }, ...availableFormats];
        formatWrap.innerHTML =
          `<span class="nb-filter-label">Format</span>` +
          formats
            .map(
              (f) =>
                `<button type="button" class="nb-format-pill ${state.blogFormat === f.key ? "is-active" : ""}" data-blog-format="${f.key}">${f.label}</button>`
            )
            .join("");

        $$("[data-blog-format]", formatWrap).forEach((btn) => {
          btn.addEventListener("click", () => {
            state.blogFormat = btn.dataset.blogFormat;
            state.blogPageLimit = 9;
            renderBlogControls();
            renderBlogPosts();
          });
        });
      } else {
        formatWrap.innerHTML = "";
        if (formatBar) formatBar.hidden = true;
      }
    }
  }

  function getItemMetaLine(post, includeSources = false) {
    const fmt = getPostFormat(post);
    const parts = [];
    if (fmt === "slides" && post.slideCount) {
      parts.push(`${post.slideCount} slides`);
      if (post.duration) parts.push(post.duration);
    } else if ((fmt === "video" || fmt === "audio") && post.duration) {
      parts.push(post.duration);
    } else {
      parts.push((post.readTime || "10 min read").replace(" read", ""));
      if (hasSlides(post) && post.slideCount) parts.push(`${post.slideCount} slides`);
      if (hasCompanionAudio(post) && post.duration) parts.push(post.duration);
    }
    if (includeSources && post.sourceCount) {
      parts.push(`${post.sourceCount} linked sources`);
    }
    return parts.join(" · ");
  }

  function renderBlogPosts() {
    const grid = $("#posts-grid");
    const hintEl = $("#nb-cross-hint");
    const pagEl = $("#nb-pagination");
    if (!grid) return;

    const domainPosts = getDomainPosts();
    const filtered = getFilteredPosts();
    const q = state.blogQuery.trim().toLowerCase();

    if (hintEl) {
      if (q && state.blogDomain !== "All") {
        const otherMatches = state.posts.filter(
          (p) => getPostDomain(p) !== state.blogDomain && matchesQuery(p, q)
        ).length;
        if (otherMatches > 0) {
          hintEl.hidden = false;
          hintEl.innerHTML = `<span>Found more matches in other categories.</span><button type="button" class="btn btn-secondary btn-sm" id="nb-show-all-matches">Search All Library</button>`;
          const btn = $("#nb-show-all-matches", hintEl);
          if (btn) {
            btn.addEventListener("click", () => {
              state.blogDomain = "All";
              state.blogNotebook = "All";
              state.blogPageLimit = 9;
              renderBlogControls();
              renderBlogPosts();
            });
          }
        } else {
          hintEl.hidden = true;
        }
      } else {
        hintEl.hidden = true;
      }
    }

    if (!domainPosts.length) {
      grid.className = "posts-grid posts-grid--compact";
      if (pagEl) pagEl.hidden = true;
      const comingCopy =
        state.blogDomain === "Tech & AI"
          ? "Deep-research notebooks, LLM engineering guides, slide decks, and workflow walkthroughs will be published here."
          : state.blogDomain === "More Ideas"
          ? "Hardware and live rigs, performance psychology, mindset, and cross-disciplinary notes will be published here."
          : "Research notebooks, guides, slide decks, and multimedia will appear here soon.";
      grid.innerHTML = `
        <div class="empty-state">
          <p class="mono" style="font-size:0.72rem;letter-spacing:0.12em;text-transform:uppercase;color:var(--accent);margin:0 0 8px;">Coming Soon · ${MD.escapeHtml(state.blogDomain)}</p>
          <p style="font-family:var(--font-serif);font-size:1.35rem;margin:0 0 8px;color:var(--ink);">${MD.escapeHtml(state.blogDomain)} Articles, Decks &amp; Media</p>
          <p style="color:var(--ink-secondary);font-size:0.88rem;max-width:48ch;margin:0 auto;">${comingCopy}</p>
        </div>
      `;
      return;
    }

    if (!filtered.length) {
      grid.className = "posts-grid posts-grid--compact";
      if (pagEl) pagEl.hidden = true;
      grid.innerHTML = `
        <div class="empty-state">
          <p style="font-family:var(--font-serif);font-size:1.2rem;margin:0 0 8px;">No matching items found.</p>
          <p style="color:var(--ink-secondary);font-size:0.86rem;margin:0 0 14px;">Try clearing the format, notebook, or search filter.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="reset-blog-filters">Reset Filters</button>
        </div>
      `;
      const resetBtn = $("#reset-blog-filters");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          state.blogNotebook = "All";
          state.blogFormat = "all";
          state.blogQuery = "";
          state.blogPageLimit = 9;
          $("#blog-search").value = "";
          $("#blog-search-clear").classList.remove("is-visible");
          renderBlogControls();
          renderBlogPosts();
        });
      }
      return;
    }

    const visible = filtered.slice(0, state.blogPageLimit);
    grid.className = state.blogView === "list" ? "posts-grid--list" : "posts-grid posts-grid--compact";

    if (state.blogView === "list") {
      grid.innerHTML = visible
        .map((post) => {
          const fmt = getFormatBadgeInfo(post);
          const nb = getPostNotebook(post);
          return `
            <article class="post-row" data-post-slug="${MD.escapeHtml(post.slug)}" tabindex="0" role="button" aria-label="Open ${MD.escapeHtml(post.title)}">
              <span class="post-format-badge ${fmt.badgeClass}">${fmt.label}</span>
              <div style="min-width:0;">
                <div class="post-row-title">${MD.escapeHtml(post.title)}</div>
                ${nb ? `<div class="post-notebook-pill">${MD.escapeHtml(nb)}</div>` : ""}
              </div>
              <span class="post-row-meta">${MD.escapeHtml(getItemMetaLine(post))}</span>
              <span class="post-read-cta" style="font-size:0.78rem;">${fmt.cta}</span>
            </article>
          `;
        })
        .join("");
    } else {
      grid.innerHTML = visible
        .map((post) => {
          const fmt = getFormatBadgeInfo(post);
          const nb = getPostNotebook(post) || getPostDomain(post);
          return `
            <article class="post-card--compact" data-post-slug="${MD.escapeHtml(post.slug)}" tabindex="0" role="button" aria-label="Open ${MD.escapeHtml(post.title)}">
              <div class="post-card-top">
                <span class="post-format-badge ${fmt.badgeClass}">${fmt.label}</span>
                <span class="post-meta-right">${MD.escapeHtml(getItemMetaLine(post))}</span>
              </div>
              <h4 class="post-card-title">${MD.escapeHtml(post.title)}</h4>
              <p class="post-card-summary">${MD.escapeHtml(post.summary)}</p>
              <div class="post-card-footer">
                <span class="post-notebook-pill" title="${MD.escapeHtml(nb)}">${MD.escapeHtml(nb)}</span>
                <span class="post-read-cta">${fmt.cta}</span>
              </div>
            </article>
          `;
        })
        .join("");
    }

    // Pagination footer (keeps section height strictly bounded)
    if (pagEl) {
      if (filtered.length > visible.length) {
        pagEl.hidden = false;
        pagEl.innerHTML = `
          <span class="blog-count">Showing ${visible.length} of ${filtered.length}</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="nb-load-more">Show More</button>
            <button type="button" class="btn btn-ghost btn-sm" id="nb-show-all">Show All</button>
          </div>
        `;
        $("#nb-load-more", pagEl).addEventListener("click", () => {
          state.blogPageLimit += 9;
          renderBlogPosts();
        });
        $("#nb-show-all", pagEl).addEventListener("click", () => {
          state.blogPageLimit = filtered.length;
          renderBlogPosts();
        });
      } else if (filtered.length > 9 && state.blogPageLimit > 9) {
        pagEl.hidden = false;
        pagEl.innerHTML = `
          <span class="blog-count">Showing all</span>
          <button type="button" class="btn btn-ghost btn-sm" id="nb-collapse">Show Less</button>
        `;
        $("#nb-collapse", pagEl).addEventListener("click", () => {
          state.blogPageLimit = 9;
          renderBlogPosts();
        });
      } else {
        pagEl.hidden = true;
      }
    }

    $$("[data-post-slug]", grid).forEach((card) => {
      const open = () => openArticleModal(card.dataset.postSlug);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function stripFrontmatter(raw) {
    const match = String(raw || "").match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?([\s\S]*)$/);
    return match ? match[1].trim() : String(raw || "").trim();
  }

  async function loadPostBody(post) {
    if (post.body) return post.body;
    if (state.articleBodyCache.has(post.slug)) {
      return state.articleBodyCache.get(post.slug);
    }
    if (!post.file) return "";
    const res = await fetch(post.file);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = stripFrontmatter(await res.text());
    state.articleBodyCache.set(post.slug, body);
    return body;
  }

  function buildAudioPlayerHtml(post, wrapperClass) {
    const title = post.audioTitle || post.title;
    const dur = post.duration ? ` (${post.duration})` : "";
    return `
      <div class="${wrapperClass}">
        <div class="audio-bar-head">
          <span class="audio-bar-label">
            <span class="audio-bar-kicker">Audio Overview</span>
            <span>· ${MD.escapeHtml(title)}${MD.escapeHtml(dur)}</span>
          </span>
          <div class="audio-speed-group" role="group" aria-label="Playback speed">
            <button type="button" class="audio-speed-btn is-active" data-audio-rate="1">1×</button>
            <button type="button" class="audio-speed-btn" data-audio-rate="1.25">1.25×</button>
            <button type="button" class="audio-speed-btn" data-audio-rate="1.5">1.5×</button>
            <button type="button" class="audio-speed-btn" data-audio-rate="2">2×</button>
          </div>
        </div>
        <audio controls preload="metadata" src="${MD.escapeHtml(post.mediaUrl)}"></audio>
      </div>
    `;
  }

  function wireAudioSpeedButtons(container) {
    const audioEl = $("audio", container);
    if (!audioEl) return;
    const btns = $$("[data-audio-rate]", container);
    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const rate = Number(btn.dataset.audioRate) || 1;
        audioEl.playbackRate = rate;
        btns.forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });
  }

  function renderMediaStage(post) {
    const stage = $("#article-media-stage");
    const layout = $(".article-layout");
    state.activeDeckNav = null;
    if (layout) layout.classList.remove("article-layout--wide");
    if (!stage) return;
    const fmt = getPostFormat(post);

    // 1. Self-hosted image slide deck (supports standalone Deck, Deck + Audio, Article + Deck, and Triple-Media Article + Deck + Audio!)
    if ((fmt === "slides" || fmt === "article") && Array.isArray(post.slides) && post.slides.length > 0) {
      const isArticleBundle = fmt === "article";
      if (!isArticleBundle && layout) layout.classList.add("article-layout--wide");
      const slides = post.slides;
      let idx = 0;
      const companionAudioHtml = post.mediaUrl ? buildAudioPlayerHtml(post, "slide-deck-audio") : "";
      const bundleHeaderHtml = isArticleBundle
        ? `
          <div class="slide-deck-bundle-head">
            <span class="slide-deck-bundle-kicker">
              <span>Slide Deck · ${slides.length} slides</span>
              ${post.mediaUrl ? "<span>· Audio &amp; Full Article Below</span>" : "<span>· Full Article Below</span>"}
            </span>
            <button type="button" class="btn btn-ghost btn-sm" id="slide-btn-collapse" aria-expanded="true">Hide Slides</button>
          </div>
        `
        : "";

      stage.hidden = false;
      stage.innerHTML = `
        <div class="slide-deck-player" id="slide-deck-player">
          ${bundleHeaderHtml}
          <div class="slide-deck-viewport">
            <img id="slide-deck-img" src="${MD.escapeHtml(slides[0])}" alt="${MD.escapeHtml(post.title)} - Slide 1 of ${slides.length}" />
            <button type="button" class="slide-deck-arrow slide-deck-arrow--prev" id="slide-ov-prev" aria-label="Previous slide">‹</button>
            <button type="button" class="slide-deck-arrow slide-deck-arrow--next" id="slide-ov-next" aria-label="Next slide">›</button>
          </div>
          <div class="slide-deck-toolbar">
            <div class="slide-deck-nav-group">
              <button type="button" class="btn btn-secondary btn-sm" id="slide-btn-prev">← Prev</button>
              <span class="slide-deck-counter" id="slide-counter">Slide 1 / ${slides.length}</span>
              <button type="button" class="btn btn-secondary btn-sm" id="slide-btn-next">Next →</button>
            </div>
            <div class="slide-deck-dots" id="slide-dots" aria-label="Jump to slide">
              ${slides
                .map(
                  (_, i) =>
                    `<button type="button" class="slide-dot ${i === 0 ? "is-active" : ""}" data-slide-idx="${i}" aria-label="Slide ${i + 1}">${i + 1}</button>`
                )
                .join("")}
            </div>
            <button type="button" class="btn btn-ghost btn-sm" id="slide-btn-fs" title="Toggle fullscreen">Fullscreen ⛶</button>
          </div>
          ${companionAudioHtml}
        </div>
      `;

      wireAudioSpeedButtons(stage);

      const imgEl = $("#slide-deck-img", stage);
      const counterEl = $("#slide-counter", stage);
      const prevBtns = [$("#slide-ov-prev", stage), $("#slide-btn-prev", stage)];
      const nextBtns = [$("#slide-ov-next", stage), $("#slide-btn-next", stage)];
      const dotBtns = $$("[data-slide-idx]", stage);
      const playerEl = $("#slide-deck-player", stage);
      const collapseBtn = $("#slide-btn-collapse", stage);
      if (collapseBtn && playerEl) {
        collapseBtn.addEventListener("click", () => {
          const collapsed = playerEl.classList.toggle("is-slides-collapsed");
          collapseBtn.textContent = collapsed ? "Show Slides" : "Hide Slides";
          collapseBtn.setAttribute("aria-expanded", String(!collapsed));
        });
      }

      const preload = (n) => {
        if (n >= 0 && n < slides.length) {
          const pre = new Image();
          pre.src = slides[n];
        }
      };

      const goTo = (nextIdx) => {
        idx = Math.max(0, Math.min(slides.length - 1, nextIdx));
        imgEl.src = slides[idx];
        imgEl.alt = `${post.title} - Slide ${idx + 1} of ${slides.length}`;
        counterEl.textContent = `Slide ${idx + 1} / ${slides.length}`;
        prevBtns.forEach((b) => { if (b) b.disabled = idx === 0; });
        nextBtns.forEach((b) => { if (b) b.disabled = idx === slides.length - 1; });
        dotBtns.forEach((b, i) => b.classList.toggle("is-active", i === idx));
        preload(idx + 1);
        preload(idx - 1);
      };

      prevBtns.forEach((b) => b && b.addEventListener("click", () => goTo(idx - 1)));
      nextBtns.forEach((b) => b && b.addEventListener("click", () => goTo(idx + 1)));
      dotBtns.forEach((b) => b.addEventListener("click", () => goTo(Number(b.dataset.slideIdx))));

      const fsBtn = $("#slide-btn-fs", stage);
      let isExpanded = false;

      const setFullscreenUI = (on) => {
        isExpanded = Boolean(on);
        playerEl.classList.toggle("is-fullscreen", isExpanded);
        if (fsBtn) {
          fsBtn.textContent = isExpanded ? "Exit Fullscreen ✕" : "Fullscreen ⛶";
          fsBtn.setAttribute("aria-pressed", String(isExpanded));
        }
      };

      const enterFullscreen = () => {
        setFullscreenUI(true);
        try {
          const fn = playerEl.requestFullscreen || playerEl.webkitRequestFullscreen;
          if (typeof fn === "function") {
            const p = fn.call(playerEl);
            if (p && typeof p.catch === "function") p.catch(() => {});
          }
        } catch (_) {}
      };

      const exitFullscreen = () => {
        setFullscreenUI(false);
        try {
          if (document.fullscreenElement || document.webkitFullscreenElement) {
            const fn = document.exitFullscreen || document.webkitExitFullscreen;
            if (typeof fn === "function") {
              const p = fn.call(document);
              if (p && typeof p.catch === "function") p.catch(() => {});
            }
          }
        } catch (_) {}
      };

      const onFsChange = () => {
        if (!document.fullscreenElement && !document.webkitFullscreenElement && isExpanded) {
          setFullscreenUI(false);
        }
      };
      document.addEventListener("fullscreenchange", onFsChange);
      document.addEventListener("webkitfullscreenchange", onFsChange);

      if (fsBtn && playerEl) {
        fsBtn.addEventListener("click", () => {
          if (isExpanded) exitFullscreen();
          else enterFullscreen();
        });
      }

      state.activeDeckNav = (dir) => {
        if (dir === "prev") goTo(idx - 1);
        else if (dir === "next") goTo(idx + 1);
        else if (dir === "first") goTo(0);
        else if (dir === "last") goTo(slides.length - 1);
        else if (dir === "exitFs") {
          if (isExpanded) {
            exitFullscreen();
            return true;
          }
          return false;
        } else if (dir === "cleanup") {
          document.removeEventListener("fullscreenchange", onFsChange);
          document.removeEventListener("webkitfullscreenchange", onFsChange);
          if (isExpanded) exitFullscreen();
        }
      };

      goTo(0);
      return;
    }

    // 2. Embedded iframe slide deck fallback (Google Slides / PDF)
    if (fmt === "slides" && post.embedUrl) {
      if (layout) layout.classList.add("article-layout--wide");
      stage.hidden = false;
      stage.innerHTML = `
        <div class="media-embed-box">
          <iframe src="${MD.escapeHtml(post.embedUrl)}" title="${MD.escapeHtml(post.title)}" allowfullscreen loading="lazy"></iframe>
        </div>
        <div class="media-stage-bar">
          <span>Slide Deck${post.slideCount ? ` · ${post.slideCount} slides` : ""}</span>
          <a href="${MD.escapeHtml(post.embedUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline;">Open Fullscreen ↗</a>
        </div>
        ${post.mediaUrl ? buildAudioPlayerHtml(post, "media-audio-box") : ""}
      `;
      wireAudioSpeedButtons(stage);
      return;
    }

    if (fmt === "video" && (post.embedUrl || post.mediaUrl)) {
      if (layout) layout.classList.add("article-layout--wide");
      stage.hidden = false;
      const inner = post.embedUrl
        ? `<iframe src="${MD.escapeHtml(post.embedUrl)}" title="${MD.escapeHtml(post.title)}" allowfullscreen loading="lazy"></iframe>`
        : `<video controls preload="metadata" src="${MD.escapeHtml(post.mediaUrl)}"></video>`;
      stage.innerHTML = `
        <div class="media-embed-box">${inner}</div>
        <div class="media-stage-bar">
          <span>Video${post.duration ? ` · ${MD.escapeHtml(post.duration)}` : ""}</span>
        </div>
      `;
      return;
    }

    if (fmt === "audio" && post.mediaUrl) {
      if (layout) layout.classList.add("article-layout--wide");
      stage.hidden = false;
      stage.innerHTML = buildAudioPlayerHtml(post, "media-audio-box");
      wireAudioSpeedButtons(stage);
      return;
    }

    if (fmt === "article" && post.mediaUrl) {
      stage.hidden = false;
      stage.innerHTML = buildAudioPlayerHtml(post, "media-audio-box");
      wireAudioSpeedButtons(stage);
      return;
    }

    stage.hidden = true;
    stage.innerHTML = "";
  }

  function renderArticleBodyIntoModal(post, bodyMd) {
    const { html, toc } = MD.renderMarkdown(bodyMd || "");
    const bodyEl = $("#article-prose");
    bodyEl.innerHTML = html;

    $$("[data-copy-code]", bodyEl).forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.closest(".code-block-wrap").querySelector("code").textContent;
        navigator.clipboard?.writeText(code);
        btn.textContent = "Copied";
        setTimeout(() => (btn.textContent = "Copy"), 1600);
      });
    });

    const tocList = $("#article-toc-list");
    const hideToc = getPostFormat(post) === "slides" || getPostFormat(post) === "audio";
    if (tocList) {
      if (toc.length && !hideToc) {
        tocList.innerHTML = toc
          .map(
            (item) =>
              `<li style="padding-left:${item.level === 3 ? "12px" : "0"}"><a href="#${item.id}" data-toc-target="${item.id}">${MD.escapeHtml(item.text)}</a></li>`
          )
          .join("");
        $$("[data-toc-target]", tocList).forEach((a) => {
          a.addEventListener("click", (e) => {
            e.preventDefault();
            const target = document.getElementById(a.dataset.tocTarget);
            if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
          });
        });
        $("#article-toc").style.display = "";
      } else {
        $("#article-toc").style.display = "none";
      }
    }
  }

  async function openArticleModal(slug, pushHash = true) {
    const post = state.posts.find((p) => p.slug === slug);
    if (!post) return;
    state.activeArticleSlug = slug;

    const modal = $("#article-modal");
    const fmt = getFormatBadgeInfo(post);
    const nb = getPostNotebook(post);

    $("#article-cat").textContent = [getPostDomain(post), fmt.label, nb].filter(Boolean).join(" · ");
    $("#article-title").textContent = post.title;
    $("#article-byline").innerHTML = `
      <span>By ${MD.escapeHtml(post.author || "Brian Tervo")}</span>
      <span>·</span>
      <span>${formatDate(post.date)}</span>
      <span>·</span>
      <span>${MD.escapeHtml(getItemMetaLine(post, true))}</span>
    `;
    $("#article-tags").innerHTML = (post.tags || [])
      .map((t) => `<span class="tech-tag">#${MD.escapeHtml(t)}</span>`)
      .join("");

    renderMediaStage(post);

    modal.classList.add("is-open");
    modal.scrollTop = 0;
    document.body.style.overflow = "hidden";
    if (pushHash) {
      history.replaceState(null, "", `#research/${encodeURIComponent(slug)}`);
    }

    if (post.body || state.articleBodyCache.has(post.slug)) {
      renderArticleBodyIntoModal(post, post.body || state.articleBodyCache.get(post.slug));
      return;
    }

    $("#article-prose").innerHTML = `<p class="mono" style="font-size:0.82rem;color:var(--ink-muted);">Loading content…</p>`;
    $("#article-toc").style.display = "none";

    try {
      const bodyMd = await loadPostBody(post);
      if (state.activeArticleSlug === slug) {
        renderArticleBodyIntoModal(post, bodyMd);
      }
    } catch (_) {
      if (state.activeArticleSlug === slug) {
        $("#article-prose").innerHTML = `<p style="color:var(--ink-secondary);">Unable to load content. Please refresh and try again.</p>`;
      }
    }
  }

  function closeArticleModal() {
    if (state.activeDeckNav) state.activeDeckNav("cleanup");
    const modal = $("#article-modal");
    $$("audio, video", modal).forEach((el) => {
      try { el.pause(); } catch (_) {}
    });
    modal.classList.remove("is-open");
    const stage = $("#article-media-stage");
    if (stage) {
      stage.innerHTML = "";
      stage.hidden = true;
    }
    state.activeDeckNav = null;
    document.body.style.overflow = "";
    state.activeArticleSlug = null;
    if (location.hash.startsWith("#research/")) {
      history.replaceState(null, "", "#research");
    }
  }

  function pickTickerPosts(maxItems = 12) {
    const chosen = [];
    const seen = new Set();
    const byNbCount = new Map();

    // Pass 1: newest multimedia & diverse notebook leads (max 2 per notebook first)
    const prioritized = state.posts.slice().sort((a, b) => {
      const dateCmp = (b.date || "").localeCompare(a.date || "");
      if (dateCmp !== 0) return dateCmp;
      const mediaA = a.mediaUrl || getPostFormat(a) !== "article" ? 0 : 1;
      const mediaB = b.mediaUrl || getPostFormat(b) !== "article" ? 0 : 1;
      if (mediaA !== mediaB) return mediaA - mediaB;
      return (a.order ?? 999) - (b.order ?? 999);
    });

    for (const p of prioritized) {
      if (chosen.length >= maxItems) break;
      const nb = getPostNotebook(p) || getPostDomain(p);
      const count = byNbCount.get(nb) || 0;
      if (count >= 2) continue;
      chosen.push(p);
      seen.add(p.slug);
      byNbCount.set(nb, count + 1);
    }

    for (const p of prioritized) {
      if (chosen.length >= maxItems) break;
      if (seen.has(p.slug)) continue;
      chosen.push(p);
      seen.add(p.slug);
    }

    return chosen;
  }

  function renderResearchTicker() {
    const track = $("#research-ticker-track");
    if (!track || !state.posts.length) return;

    const items = pickTickerPosts(12);
    const buildChunk = (isDup) =>
      items
        .map((post) => {
          const fmt = getFormatBadgeInfo(post);
          const nb = getPostNotebook(post) || getPostDomain(post);
          const shortTitle = post.title.length > 56 ? `${post.title.slice(0, 53).trim()}…` : post.title;
          return `
            <button type="button" class="research-ticker-item" data-ticker-slug="${MD.escapeHtml(post.slug)}" ${isDup ? 'tabindex="-1" aria-hidden="true"' : ""}>
              <span class="research-ticker-tag">${MD.escapeHtml(fmt.label)}</span>
              <span class="research-ticker-title">${MD.escapeHtml(shortTitle)}</span>
              <span class="research-ticker-nb">${MD.escapeHtml(nb)}</span>
            </button>
            <span class="research-ticker-sep" aria-hidden="true">·</span>
          `;
        })
        .join("");

    track.innerHTML = `<div class="research-ticker-group">${buildChunk(false)}</div><div class="research-ticker-group" aria-hidden="true">${buildChunk(true)}</div>`;

    $$("[data-ticker-slug]", track).forEach((btn) => {
      btn.addEventListener("click", () => openArticleModal(btn.dataset.tickerSlug));
    });
  }

  function initBlog() {
    loadAllPosts();
    renderResearchTicker();
    renderBlogControls();
    renderBlogPosts();

    const selectEl = $("#nb-select");
    if (selectEl) {
      selectEl.addEventListener("change", () => {
        state.blogNotebook = selectEl.value;
        state.blogPageLimit = 9;
        renderBlogControls();
        renderBlogPosts();
      });
    }

    $$("[data-blog-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.blogView = btn.dataset.blogView === "list" ? "list" : "grid";
        $$("[data-blog-view]").forEach((b) => b.classList.toggle("is-active", b === btn));
        renderBlogPosts();
      });
    });

    const searchInput = $("#blog-search");
    const clearBtn = $("#blog-search-clear");
    if (searchInput && clearBtn) {
      searchInput.addEventListener("input", () => {
        state.blogQuery = searchInput.value;
        state.blogPageLimit = 9;
        clearBtn.classList.toggle("is-visible", Boolean(state.blogQuery));
        renderBlogPosts();
      });
      clearBtn.addEventListener("click", () => {
        searchInput.value = "";
        state.blogQuery = "";
        state.blogPageLimit = 9;
        clearBtn.classList.remove("is-visible");
        renderBlogPosts();
        searchInput.focus();
      });
    }

    const articleModal = $("#article-modal");
    $("#article-close-btn").addEventListener("click", closeArticleModal);
    articleModal.addEventListener("click", (e) => {
      if (e.target === articleModal) closeArticleModal();
    });

    document.addEventListener("keydown", (e) => {
      if (!articleModal.classList.contains("is-open") || !state.activeDeckNav) return;
      if (e.key === "Escape") {
        if (state.activeDeckNav("exitFs")) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        state.activeDeckNav("next");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        state.activeDeckNav("prev");
      } else if (e.key === "Home") {
        e.preventDefault();
        state.activeDeckNav("first");
      } else if (e.key === "End") {
        e.preventDefault();
        state.activeDeckNav("last");
      }
    });

    if (location.hash.startsWith("#research/")) {
      const slug = decodeURIComponent(location.hash.slice("#research/".length));
      openArticleModal(slug, false);
    }
  }

  /* ------------------------------------------------------------------------
     Photos Gallery & Keyboard Lightbox
     ------------------------------------------------------------------------ */
  function renderGallery() {
    const grid = $("#gallery-grid");
    if (!grid) return;

    state.visiblePhotos =
      state.galleryCategory === "All"
        ? DATA.photos.slice()
        : DATA.photos.filter((p) => p.category === state.galleryCategory);

    grid.innerHTML = state.visiblePhotos
      .map((photo, idx) => {
        return `
          <figure class="gallery-card" data-photo-idx="${idx}" tabindex="0" role="button" aria-label="View ${MD.escapeHtml(photo.title)}">
            <div class="gallery-img-wrap">
              <img src="${photo.src}" alt="${MD.escapeHtml(photo.alt)}" loading="lazy" style="object-position:${photo.focal || "center center"}" />
            </div>
            <figcaption class="gallery-caption">
              <span class="gallery-caption-title">${MD.escapeHtml(photo.title)}</span>
              <span class="gallery-caption-cat">${MD.escapeHtml(photo.category)}</span>
            </figcaption>
          </figure>
        `;
      })
      .join("");

    $$(".gallery-card", grid).forEach((card) => {
      const open = () => openLightbox(Number(card.dataset.photoIdx));
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  function updateLightbox() {
    const photo = state.visiblePhotos[state.lightboxIdx];
    if (!photo) return;
    $("#lightbox-img").src = photo.src;
    $("#lightbox-img").alt = photo.alt;
    $("#lightbox-title").textContent = photo.title;
    $("#lightbox-sub").textContent = `${photo.subtitle} · ${state.lightboxIdx + 1} / ${state.visiblePhotos.length}`;
  }

  function openLightbox(idx) {
    state.lightboxIdx = idx;
    updateLightbox();
    $("#lightbox-modal").classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    $("#lightbox-modal").classList.remove("is-open");
    document.body.style.overflow = "";
  }

  function initGallery() {
    renderGallery();
    $$("[data-gallery-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.galleryCategory = btn.dataset.galleryCat;
        $$("[data-gallery-cat]").forEach((b) => b.classList.toggle("is-active", b === btn));
        renderGallery();
      });
    });

    const lb = $("#lightbox-modal");
    $("#lightbox-close").addEventListener("click", closeLightbox);
    $("#lightbox-prev").addEventListener("click", () => {
      state.lightboxIdx = (state.lightboxIdx - 1 + state.visiblePhotos.length) % state.visiblePhotos.length;
      updateLightbox();
    });
    $("#lightbox-next").addEventListener("click", () => {
      state.lightboxIdx = (state.lightboxIdx + 1) % state.visiblePhotos.length;
      updateLightbox();
    });
    lb.addEventListener("click", (e) => {
      if (e.target === lb) closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      if (lb.classList.contains("is-open")) {
        if (e.key === "Escape") closeLightbox();
        if (e.key === "ArrowLeft") {
          state.lightboxIdx = (state.lightboxIdx - 1 + state.visiblePhotos.length) % state.visiblePhotos.length;
          updateLightbox();
        }
        if (e.key === "ArrowRight") {
          state.lightboxIdx = (state.lightboxIdx + 1) % state.visiblePhotos.length;
          updateLightbox();
        }
      } else if ($("#article-modal").classList.contains("is-open") && e.key === "Escape") {
        closeArticleModal();
      }
    });
  }

  /* ------------------------------------------------------------------------
     Dual Booking & Contact Hub (Google Forms, Zero Plaintext Email)
     ------------------------------------------------------------------------ */
  function setContactMode(mode) {
    state.contactMode = mode === "contact" ? "contact" : "booking";
    $$("[data-contact-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.contactTab === state.contactMode);
    });
    const bookingPane = $("#booking-pane");
    const contactPane = $("#contact-pane");
    if (bookingPane) bookingPane.style.display = state.contactMode === "booking" ? "block" : "none";
    if (contactPane) contactPane.style.display = state.contactMode === "contact" ? "block" : "none";
  }

  function initContactForms() {
    $$("[data-contact-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setContactMode(btn.dataset.contactTab));
    });

    $$("[data-open-contact]").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const mode = trigger.dataset.openContact;
        setContactMode(mode === "ai" ? "contact" : mode);
      });
    });

    const wireEmbed = (btnId, wrapId, iframeId, url, openLabel, closeLabel) => {
      const btn = $(btnId);
      const wrap = $(wrapId);
      const iframe = $(iframeId);
      if (!btn || !wrap || !iframe) return;
      btn.addEventListener("click", () => {
        const opening = !wrap.classList.contains("is-open");
        if (opening && !iframe.src) {
          iframe.src = url;
        }
        wrap.classList.toggle("is-open", opening);
        btn.textContent = opening ? closeLabel : openLabel;
      });
    };

    wireEmbed(
      "#toggle-booking-embed",
      "#booking-embed-wrap",
      "#booking-embed-iframe",
      DATA.contact.bookingFormEmbedUrl,
      "Fill Out Form Here",
      "Hide Embedded Form"
    );
    wireEmbed(
      "#toggle-contact-embed",
      "#contact-embed-wrap",
      "#contact-embed-iframe",
      DATA.contact.commentsFormEmbedUrl,
      "Fill Out Form Here",
      "Hide Embedded Form"
    );

    setContactMode("booking");
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initNavigation();
    initAudioPlayer();
    initShows();
    renderAiCapabilities();
    initBlog();
    initGallery();
    initContactForms();
  });
})();
