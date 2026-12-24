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
    pastGroupIdx: 0,
    pastExpanded: false,
    galleryCategory: "All",
    lightboxIdx: 0,
    visiblePhotos: DATA.photos.slice(),
    blogDomain: "Music",
    blogView: "grid",
    blogSort: { key: "", dir: 1 },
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
     Scroll Reveal (sections fade up once; skipped for reduced motion)
     ------------------------------------------------------------------------ */
  function initReveal() {
    const reduce =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) return;

    const targets = $$(".section .container > *");
    if (!targets.length) return;

    const viewH = window.innerHeight || document.documentElement.clientHeight;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 }
    );

    targets.forEach((el, i) => {
      // Leave anything already on screen (or above it, e.g. after a deep link) alone.
      if (el.getBoundingClientRect().top < viewH) return;
      el.classList.add("reveal");
      el.style.setProperty("--reveal-delay", `${(i % 2) * 90}ms`);
      observer.observe(el);
    });
  }

  /* ------------------------------------------------------------------------
     Theme Controller (Auto + Editorial Daylight + Studio Dark)
     ------------------------------------------------------------------------ */
  const systemDarkQuery =
    window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  const THEME_LABELS = { auto: "Auto", light: "Light", dark: "Dark" };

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

    const label = THEME_LABELS[normalized];
    const toggleLabel =
      normalized === "auto"
        ? `Color theme: Auto (currently ${resolved === "dark" ? "Dark" : "Light"})`
        : `Color theme: ${label}`;
    const toggle = $("#theme-toggle");
    if (toggle) {
      toggle.setAttribute("aria-label", toggleLabel);
      toggle.title = toggleLabel;
    }

    $$("[data-theme-opt]").forEach((btn) => {
      const active = btn.dataset.themeOpt === normalized;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }

  function initThemeMenu() {
    const toggle = $("#theme-toggle");
    const menu = $("#theme-menu-list");
    if (!toggle || !menu) return;
    const items = () => $$("[data-theme-opt]", menu);

    const isOpen = () => !menu.hidden;

    function open(focusActive = true) {
      menu.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      if (focusActive) {
        const active = items().find((b) => b.classList.contains("is-active")) || items()[0];
        active.focus();
      }
    }

    function close(returnFocus = true) {
      if (!isOpen()) return;
      menu.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      if (returnFocus) toggle.focus();
    }

    toggle.addEventListener("click", () => (isOpen() ? close() : open()));

    toggle.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        open();
      }
    });

    menu.addEventListener("keydown", (e) => {
      const list = items();
      const idx = list.indexOf(document.activeElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        list[(idx + 1) % list.length].focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        list[(idx - 1 + list.length) % list.length].focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        list[0].focus();
      } else if (e.key === "End") {
        e.preventDefault();
        list[list.length - 1].focus();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      } else if (e.key === "Tab") {
        close(false);
      }
    });

    items().forEach((btn) => {
      btn.addEventListener("click", () => {
        applyThemeMode(btn.dataset.themeOpt, true);
        close();
      });
    });

    document.addEventListener("pointerdown", (e) => {
      if (isOpen() && !e.target.closest("#theme-switcher")) close(false);
    });
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(STORAGE_KEYS.theme);
    } catch (_) {}

    const initialMode = saved === "light" || saved === "dark" || saved === "auto" ? saved : "auto";
    applyThemeMode(initialMode, false);

    initThemeMenu();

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

  const PAST_SHOWS_PAGE = 6;
  const PAST_GROUP_MIN = 8;

  function showPlace(s) {
    return [s.venue, s.city].filter(Boolean).map(MD.escapeHtml).join(" · ");
  }

  function countLabel(n, word) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
  }

  // Groups past shows by year, newest first. Years with few listed shows are
  // folded together so no group ever looks sparse (for example "2020-23").
  function pastShowGroups() {
    const byYear = new Map();
    DATA.shows.recent.forEach((s) => {
      if (!byYear.has(s.year)) byYear.set(s.year, []);
      byYear.get(s.year).push(s);
    });
    const groups = [];
    let open = null;
    [...byYear.keys()]
      .sort((a, b) => b - a)
      .forEach((year) => {
        if (!open) {
          open = { years: [], shows: [] };
          groups.push(open);
        }
        open.years.push(year);
        open.shows.push(...byYear.get(year));
        if (open.shows.length >= PAST_GROUP_MIN) open = null;
      });
    if (open && groups.length > 1) {
      groups.pop();
      const last = groups[groups.length - 1];
      last.years.push(...open.years);
      last.shows.push(...open.shows);
    }
    groups.forEach((g) => {
      const newest = g.years[0];
      const oldest = g.years[g.years.length - 1];
      g.label = newest === oldest ? newest : `${oldest}-${newest.slice(2)}`;
    });
    return groups;
  }

  function pastRowHtml(s) {
    return `
      <li class="past-show">
        <span class="past-show-date">${MD.escapeHtml(s.month)} ${MD.escapeHtml(s.day)}</span>
        <span class="past-show-body">
          <span class="past-show-act">${MD.escapeHtml(s.act)}</span>
          <span class="past-show-venue">${showPlace({ ...s, city: s.city.replace(/, NY$/, "") })}</span>
        </span>
      </li>`;
  }

  function nextShowHtml(s) {
    return `
      <div class="next-show">
        <div class="show-date" aria-label="${s.month} ${s.day}, ${s.year}">
          <span class="show-month">${MD.escapeHtml(s.month)}</span>
          <span class="show-day">${MD.escapeHtml(s.day)}</span>
          <span class="show-year">${MD.escapeHtml(s.year)}</span>
        </div>
        <div>
          <p class="next-show-label">Next Show</p>
          <div class="next-show-act">${MD.escapeHtml(s.act)}</div>
          <div class="show-venue">${showPlace(s)}</div>
          <div class="show-time">${MD.escapeHtml(s.time)}</div>
          <button type="button" class="btn btn-secondary btn-sm next-show-btn" data-ics-idx="0">Add to Calendar</button>
        </div>
      </div>`;
  }

  function upcomingRowHtml(s, idx) {
    return `
      <div class="show-item">
        <div class="show-date" aria-label="${s.month} ${s.day}, ${s.year}">
          <span class="show-month">${MD.escapeHtml(s.month)}</span>
          <span class="show-day">${MD.escapeHtml(s.day)}</span>
          <span class="show-year">${MD.escapeHtml(s.year)}</span>
        </div>
        <div>
          <div class="show-act">${MD.escapeHtml(s.act)}</div>
          <div class="show-venue">${showPlace(s)}</div>
          <div class="show-time">${MD.escapeHtml(s.time)}</div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm show-cal-btn" data-ics-idx="${idx}">+ .ics</button>
      </div>`;
  }

  function renderUpcoming(list) {
    const { upcoming, recent } = DATA.shows;
    const lead = upcoming.length
      ? nextShowHtml(upcoming[0]) + upcoming.slice(1).map((s, i) => upcomingRowHtml(s, i + 1)).join("")
      : `<p class="shows-empty">New dates are being booked now. <a href="#contact" data-book-show>Book Brian for an event</a>.</p>`;

    // The fewer dates ahead, the more recent shows fill the space.
    const fill = Math.max(0, 5 - upcoming.length);
    const recentHtml = fill
      ? `<h4 class="shows-subhead">Recently Played</h4>
         <ul class="past-shows">${recent.slice(0, fill).map(pastRowHtml).join("")}</ul>`
      : "";

    list.innerHTML = `${lead}${recentHtml}
      <button type="button" class="btn btn-ghost btn-sm shows-more" data-see-past>See all ${recent.length} past shows →</button>`;

    $$("[data-ics-idx]", list).forEach((btn) => {
      btn.addEventListener("click", () => downloadShowIcs(upcoming[Number(btn.dataset.icsIdx)]));
    });
    const bookLink = $("[data-book-show]", list);
    if (bookLink) bookLink.addEventListener("click", () => setContactMode("booking", { focus: true }));
    $("[data-see-past]", list).addEventListener("click", () => {
      setShowsTab("recent");
      $('[data-shows-tab="recent"]').focus();
    });
  }

  function renderPast(list) {
    const groups = pastShowGroups();
    const group = groups[state.pastGroupIdx] || groups[0];
    if (!group) return;
    const visible = state.pastExpanded ? group.shows : group.shows.slice(0, PAST_SHOWS_PAGE);
    const venues = new Set(group.shows.map((s) => s.venue)).size;

    let year = "";
    const rows = visible
      .map((s) => {
        const divider =
          group.years.length > 1 && s.year !== year ? `<li class="past-year">${MD.escapeHtml(s.year)}</li>` : "";
        year = s.year;
        return divider + pastRowHtml(s);
      })
      .join("");

    const canToggle = group.shows.length > PAST_SHOWS_PAGE;
    list.innerHTML = `
      <div class="past-years" role="group" aria-label="Choose years">
        ${groups
          .map(
            (g, i) =>
              `<button type="button" class="past-year-btn" data-past-group="${i}" aria-pressed="${g === group}">${g.label}</button>`
          )
          .join("")}
      </div>
      <p class="past-summary">${countLabel(group.shows.length, "show")} at ${countLabel(venues, "venue")}</p>
      <ul class="past-shows">${rows}</ul>
      ${
        canToggle
          ? `<button type="button" class="btn btn-ghost btn-sm shows-more" data-past-toggle aria-expanded="${!!state.pastExpanded}">${
              state.pastExpanded ? "Show fewer" : `Show all ${group.shows.length} from ${group.label}`
            }</button>`
          : ""
      }`;

    $$("[data-past-group]", list).forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pastGroupIdx = Number(btn.dataset.pastGroup);
        state.pastExpanded = false;
        renderPast(list);
        $(`[data-past-group="${state.pastGroupIdx}"]`, list).focus();
      });
    });
    const toggle = $("[data-past-toggle]", list);
    if (toggle) {
      toggle.addEventListener("click", () => {
        state.pastExpanded = !state.pastExpanded;
        renderPast(list);
        $("[data-past-toggle]", list).focus();
      });
    }
  }

  function renderShows() {
    const list = $("#shows-list");
    if (!list) return;
    if (state.showsTab === "upcoming") renderUpcoming(list);
    else renderPast(list);
  }

  function setShowsTab(tab) {
    state.showsTab = tab;
    $$("[data-shows-tab]").forEach((b) => b.classList.toggle("is-active", b.dataset.showsTab === tab));
    renderShows();
  }

  function initShows() {
    renderShows();
    $$("[data-shows-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setShowsTab(btn.dataset.showsTab));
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

  function renderFormatBadges(post) {
    return getPostFormatParts(post)
      .map((f) => {
        const label = f === "slides" ? "Deck" : FORMAT_META[f].label;
        return `<span class="post-format-badge post-format-badge--${f}">${label}</span>`;
      })
      .join("");
  }

  // List-view columns: genre and subject are derived from each item's tags.
  const GENRES = [
    { label: "Jazz", tags: ["jazz-history", "buffalo-jazz", "bebop", "jazz-fusion", "modal-jazz", "miles-davis", "weather-report"] },
    { label: "Rock", tags: ["rock-history", "led-zeppelin", "heavy-rock", "acoustic-folk"] },
    { label: "Gear & Live Rigs", tags: ["music-gear", "live-rig", "synthesizers", "audio-interface"] },
    { label: "AI & Audio Software", tags: ["vibe-coding", "audio-software", "ai-engineering", "dsp"] },
    { label: "Performance Psychology", tags: ["performance-psychology", "stage-fright", "mindset"] },
  ];
  const NON_SUBJECT_TAGS = new Set([
    ...GENRES.flatMap((g) => g.tags),
    "slides", "audio", "audio-overview", "saxophone", "musicology", "archival", "archival-research", "pedagogy",
    "studio-production", "debut-album", "tribute-album", "improvisation", "public-speaking", "live-recording", "live-film",
  ]);
  const TAG_LABELS = {
    "yamaha-modx7": "Yamaha MODX7",
    "tascam-us-16x08": "Tascam US-16x08",
    "grover-washington-jr": "Grover Washington Jr.",
    "houses-of-the-holy": "Houses of the Holy",
    "page-and-plant": "Page and Plant",
    "dave-schiavone": "Dave Schiavone",
  };
  const SMALL_WORDS = new Set(["and", "of", "the", "at", "in", "a"]);

  function tagLabel(tag) {
    if (TAG_LABELS[tag]) return TAG_LABELS[tag];
    return tag
      .split("-")
      .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ");
  }

  function getPostGenre(post) {
    const tags = post.tags || [];
    const hit = GENRES.find((g) => g.tags.some((t) => tags.includes(t)));
    return hit ? hit.label : post.category || getPostDomain(post);
  }

  function getPostSubject(post) {
    const tag = (post.tags || []).find((t) => !NON_SUBJECT_TAGS.has(t));
    return tag ? tagLabel(tag) : "";
  }

  function getPostFormatParts(post) {
    const f = getPostFormat(post);
    const parts = [];
    if (f === "article") parts.push("article");
    if (f === "slides" || hasSlides(post)) parts.push("slides");
    if (f === "audio" || hasCompanionAudio(post)) parts.push("audio");
    if (f === "video") parts.push("video");
    return parts;
  }

  function getPostMinutes(post) {
    const f = getPostFormat(post);
    const clock = String(post.duration || "").match(/^(\d+):(\d+)/);
    if ((f === "audio" || f === "video" || f === "slides") && clock) return Number(clock[1]) + Number(clock[2]) / 60;
    const read = String(post.readTime || "").match(/\d+/);
    return read ? Number(read[0]) : 0;
  }

  const LIST_COLUMNS = [
    { key: "title", label: "Title", value: (p) => p.title.toLowerCase() },
    { key: "notebook", label: "Notebook", value: (p) => getPostNotebook(p).toLowerCase() },
    { key: "format", label: "Format", value: (p) => getPostFormatParts(p).join(" ") },
    { key: "genre", label: "Genre", value: (p) => getPostGenre(p).toLowerCase() },
    { key: "subject", label: "Subject", value: (p) => getPostSubject(p).toLowerCase() || "~" },
    { key: "length", label: "Length", value: (p) => getPostMinutes(p) },
  ];

  function sortForList(posts) {
    const col = LIST_COLUMNS.find((c) => c.key === state.blogSort.key);
    if (!col) return posts;
    const dir = state.blogSort.dir;
    return posts.slice().sort((a, b) => {
      const va = col.value(a);
      const vb = col.value(b);
      const cmp = typeof va === "number" ? va - vb : String(va).localeCompare(String(vb));
      return cmp * dir || a.title.localeCompare(b.title);
    });
  }

  function renderListTable(posts) {
    const sortKey = state.blogSort.key;
    const head = LIST_COLUMNS.map((c) => {
      const active = c.key === sortKey;
      const aria = active ? (state.blogSort.dir === 1 ? "ascending" : "descending") : "none";
      const arrow = active ? (state.blogSort.dir === 1 ? "↑" : "↓") : "";
      return `<th scope="col" class="lib-col-${c.key}" aria-sort="${aria}"><button type="button" class="lib-sort" data-lib-sort="${c.key}">${c.label}<span class="lib-sort-arrow" aria-hidden="true">${arrow}</span></button></th>`;
    }).join("");

    const rows = posts
      .map((post) => {
        const fmt = getFormatBadgeInfo(post);
        const chips = getPostFormatParts(post)
          .map((f) => `<span class="lib-format lib-format--${f}">${f === "slides" ? "Deck" : FORMAT_META[f].label}</span>`)
          .join("");
        return `
          <tr data-post-slug="${MD.escapeHtml(post.slug)}" tabindex="0" aria-label="Open ${MD.escapeHtml(post.title)}">
            <td class="lib-col-title"><span class="lib-title">${MD.escapeHtml(post.title)}</span><span class="lib-cta">${fmt.cta}</span></td>
            <td class="lib-col-notebook">${MD.escapeHtml(getPostNotebook(post))}</td>
            <td class="lib-col-format"><span class="lib-formats">${chips}</span></td>
            <td class="lib-col-genre">${MD.escapeHtml(getPostGenre(post))}</td>
            <td class="lib-col-subject">${MD.escapeHtml(getPostSubject(post))}</td>
            <td class="lib-col-length">${MD.escapeHtml(getItemMetaLine(post))}</td>
          </tr>`;
      })
      .join("");

    return `<div class="lib-table-wrap"><table class="lib-table"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function getFilteredPosts() {
    const q = state.blogQuery.trim().toLowerCase();
    return getDomainPosts().filter((post) => {
      if (!matchesQuery(post, q)) return false;
      return true;
    });
  }

  function renderBlogControls() {
    const domains = getDomains();
    const domainPosts = getDomainPosts();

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
          <p style="color:var(--ink-secondary);font-size:0.86rem;margin:0 0 14px;">Try a different search.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="reset-blog-filters">Clear Search</button>
        </div>
      `;
      const resetBtn = $("#reset-blog-filters");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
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

    const ordered = state.blogView === "list" ? sortForList(filtered) : filtered;
    const visible = ordered.slice(0, state.blogPageLimit);
    grid.className = state.blogView === "list" ? "lib-list" : "posts-grid posts-grid--compact";

    if (state.blogView === "list") {
      grid.innerHTML = renderListTable(visible);
      $$("[data-lib-sort]", grid).forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.dataset.libSort;
          state.blogSort = { key, dir: state.blogSort.key === key ? -state.blogSort.dir : 1 };
          renderBlogPosts();
        });
      });
    } else {
      grid.innerHTML = visible
        .map((post) => {
          const fmt = getFormatBadgeInfo(post);
          const nb = getPostNotebook(post) || getPostDomain(post);
          return `
            <article class="post-card--compact" data-post-slug="${MD.escapeHtml(post.slug)}" tabindex="0" role="button" aria-label="Open ${MD.escapeHtml(post.title)}">
              <div class="post-card-top">
                <span class="post-format-badges">${renderFormatBadges(post)}</span>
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

  function initBlog() {
    loadAllPosts();
    renderBlogControls();
    renderBlogPosts();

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
          <figure class="gallery-card" data-photo-idx="${idx}" tabindex="0" role="button" aria-label="View ${MD.escapeHtml(photo.title)}" title="${MD.escapeHtml(photo.caption || photo.subtitle)}">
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
    $("#lightbox-img").title = photo.caption || photo.subtitle;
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
     Unified Book / Contact / Song Request Form (Posts to One Google Form)
     ------------------------------------------------------------------------ */
  const CONTACT_MODE_CONFIG = {
    booking: {
      inquiryType: "Booking",
      desc: "Available for live saxophone and keyboard performances, jazz ensembles (duo through quartet), weddings, corporate and private events, studio sessions, arranging, and private lessons across Rochester, Western New York, and beyond.",
      detailsLabel: "Event Details",
      detailsOptional: true,
      detailsPlaceholder: "Ensemble size, hours, vibe, or a phone number if you prefer a call.",
      submitLabel: "Send Booking Inquiry",
      successTitle: "Thanks, your inquiry is in.",
      successMsg: "I'll look over the details and get back to you soon about availability.",
      nameRequired: true,
      emailRequired: true,
      focusId: "#cf-name",
    },
    contact: {
      inquiryType: "Contact",
      desc: "Have a question about AI engineering consulting, workflow automation, research collaborations, speaking, or music education? Send a note directly below.",
      detailsLabel: "Message",
      detailsOptional: false,
      detailsPlaceholder: "Tell me what you're working on or how I can help.",
      submitLabel: "Send Message",
      successTitle: "Thanks for reaching out.",
      successMsg: "Your message came straight to me, and I'll reply as soon as I can.",
      nameRequired: true,
      emailRequired: true,
      focusId: "#cf-name",
    },
    song: {
      inquiryType: "Song Request",
      desc: "Got a tune you'd love to hear at a future show or see added to TervoTunes? Drop it below. Name and email are optional.",
      detailsLabel: "Note or Occasion",
      detailsOptional: true,
      detailsPlaceholder: "Optional: an upcoming show, wedding first dance, or why you love this tune.",
      submitLabel: "Submit Song Request",
      successTitle: "Thanks for the request.",
      successMsg: "I've got it. Requests help me decide what to learn and play next.",
      nameRequired: false,
      emailRequired: false,
      focusId: "#cf-song-title",
    },
  };

  function normalizeSongText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Matches only a whole title, or a title that starts with what has been typed
  // so far. Never matches a shorter title hiding inside a longer request
  // ("Moon River" must not match "River").
  function findTervoTunesMatch(query) {
    const q = normalizeSongText(query);
    if (q.length < 3) return null;
    const snap = window.BT_TERVOTUNES_SNAPSHOT;
    if (!snap || !Array.isArray(snap.tunes)) return null;

    const stripThe = (t) => t.replace(/^the /, "");
    const qCore = stripThe(q);
    let partial = null;
    for (let i = 0; i < snap.tunes.length; i++) {
      const [title, status, artist] = snap.tunes[i];
      const normTitle = normalizeSongText(title);
      const titleCore = stripThe(normTitle);
      if (normTitle === q || titleCore === qCore) {
        return { title, status, artist, exact: true };
      }
      if (!partial && qCore.length >= 4 && titleCore.startsWith(qCore)) {
        partial = { title, status, artist, exact: false };
      }
    }
    return partial;
  }

  const SONG_SUGGEST_LIMIT = 6;
  const TT_STATUS_VARS = {
    Know: "--tt-know",
    Recent: "--tt-recent",
    Shedding: "--tt-shedding",
    Rehearsal: "--tt-rehearsal",
    Backlog: "--tt-backlog",
  };

  // Titles that start with what was typed come first, then titles with a
  // later word that starts with it. Each title appears once.
  function findTervoTunesSuggestions(query) {
    const q = normalizeSongText(query).replace(/^the /, "");
    const snap = window.BT_TERVOTUNES_SNAPSHOT;
    if (q.length < 2 || !snap || !Array.isArray(snap.tunes)) return [];
    if (["the", "and", "you", "for"].includes(q)) return [];
    const starts = [];
    const words = [];
    const seen = new Set();
    for (const [title, status, artist] of snap.tunes) {
      const norm = normalizeSongText(title);
      const core = norm.replace(/^the /, "");
      if (seen.has(norm)) continue;
      if (core.startsWith(q)) starts.push({ title, status, artist });
      else if (q.length >= 3 && (" " + core).includes(" " + q)) words.push({ title, status, artist });
      else continue;
      seen.add(norm);
    }
    const byTitle = (a, b) => a.title.localeCompare(b.title);
    return [...starts.sort(byTitle), ...words.sort(byTitle)].slice(0, SONG_SUGGEST_LIMIT);
  }

  function songStatusTag(status) {
    const colorVar = TT_STATUS_VARS[status] || "--tt-backlog";
    return `<span class="song-status" style="--song-status-color: var(${colorVar});"><span class="song-status-dot"></span>${MD.escapeHtml(status)}</span>`;
  }

  function closeSongSuggestions() {
    const list = $("#cf-song-suggest");
    const input = $("#cf-song-title");
    if (list) {
      list.hidden = true;
      list.innerHTML = "";
    }
    if (input) {
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }
  }

  /* Inline validation messages in the site's own style */
  const CONTACT_ERROR_MESSAGES = {
    "cf-name": { valueMissing: "Please add your name." },
    "cf-email": {
      valueMissing: "Please add your email so I can reply.",
      typeMismatch: "That email address doesn't look quite right.",
    },
    "cf-song-title": { valueMissing: "Which song would you like to hear?" },
    "cf-details": { valueMissing: "Please add a short message." },
    "cf-preferred-date": { rangeUnderflow: "Please pick today or a later date." },
  };

  function contactErrorText(input) {
    const v = input.validity;
    const custom = CONTACT_ERROR_MESSAGES[input.id] || {};
    for (const key of ["valueMissing", "typeMismatch", "rangeUnderflow", "badInput"]) {
      if (v[key]) return custom[key] || (key === "valueMissing" ? "This one is required." : "Please check this field.");
    }
    return "Please check this field.";
  }

  function setFieldError(input, message) {
    const fieldEl = input.closest(".field");
    if (!fieldEl) return;
    const errId = `${input.id}-error`;
    let errEl = document.getElementById(errId);
    const described = (input.getAttribute("aria-describedby") || "").split(/\s+/).filter((id) => id && id !== errId);
    if (message) {
      if (!errEl) {
        errEl = document.createElement("p");
        errEl.className = "field-error";
        errEl.id = errId;
        fieldEl.appendChild(errEl);
      }
      errEl.textContent = message;
      described.push(errId);
      input.setAttribute("aria-invalid", "true");
      fieldEl.classList.add("is-invalid");
    } else {
      if (errEl) errEl.remove();
      input.removeAttribute("aria-invalid");
      fieldEl.classList.remove("is-invalid");
    }
    if (described.length) input.setAttribute("aria-describedby", described.join(" "));
    else input.removeAttribute("aria-describedby");
  }

  function clearContactErrors() {
    $$("#unified-contact-form input, #unified-contact-form select, #unified-contact-form textarea").forEach((input) => {
      if (input.id && input.hasAttribute("aria-invalid")) setFieldError(input, "");
    });
  }

  // Returns true when every enabled field is valid; otherwise shows inline
  // messages and moves focus to the first problem.
  function validateContactForm(form) {
    let first = null;
    $$("input, select, textarea", form).forEach((input) => {
      if (input.disabled || !input.id || input.id === "cf-website") return;
      if (input.checkValidity()) {
        setFieldError(input, "");
      } else {
        setFieldError(input, contactErrorText(input));
        if (!first) first = input;
      }
    });
    if (first) first.focus();
    return !first;
  }

  function todayIso() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function showContactForm() {
    const form = $("#unified-contact-form");
    const success = $("#cf-success");
    const desc = $("#contact-form-desc");
    if (form) form.hidden = false;
    if (desc) desc.hidden = false;
    if (success) success.hidden = true;
  }

  function showContactSuccess(cfg) {
    const form = $("#unified-contact-form");
    const success = $("#cf-success");
    const desc = $("#contact-form-desc");
    if (!form || !success) return;
    $("#cf-success-title").textContent = cfg.successTitle;
    $("#cf-success-msg").textContent = cfg.successMsg;
    form.hidden = true;
    if (desc) desc.hidden = true;
    success.hidden = false;
    const panel = $("#contact");
    if (panel && panel.getBoundingClientRect().top < 0) {
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    success.focus({ preventScroll: true });
  }

  function setContactMode(mode, options = {}) {
    const normalized = mode === "contact" || mode === "ai" ? "contact" : mode === "song" ? "song" : "booking";
    state.contactMode = normalized;
    const cfg = CONTACT_MODE_CONFIG[normalized];

    $$("[data-contact-tab]").forEach((btn) => {
      const active = btn.dataset.contactTab === normalized;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.tabIndex = active ? 0 : -1;
      if (active) $("#contact-tabpanel")?.setAttribute("aria-labelledby", btn.id);
    });

    const descEl = $("#contact-form-desc");
    if (descEl) descEl.textContent = cfg.desc;

    $$("[data-mode-field]").forEach((fieldEl) => {
      const modes = (fieldEl.dataset.modeField || "").split(/\s+/);
      const visible = modes.includes(normalized);
      fieldEl.hidden = !visible;
      fieldEl.querySelectorAll("input, select, textarea").forEach((input) => {
        input.disabled = !visible;
      });
    });

    // Name and Email lead the form, except for song requests, where they are
    // optional and the song itself comes first.
    const grid = $("#unified-contact-form .form-grid");
    const detailsField = $("#cf-details")?.closest(".field");
    const songFields = $$('[data-mode-field="song"]');
    if (grid && detailsField && songFields.length) {
      if (normalized === "song") grid.prepend(...songFields);
      else songFields.forEach((f) => grid.insertBefore(f, detailsField));
    }

    const songTitleInput = $("#cf-song-title");
    if (songTitleInput) songTitleInput.required = normalized === "song";

    const detailsLabel = $("#cf-details-label");
    const detailsInput = $("#cf-details");
    if (detailsLabel) {
      detailsLabel.innerHTML = cfg.detailsOptional
        ? `${cfg.detailsLabel} <span class="field-optional">(optional)</span>`
        : cfg.detailsLabel;
    }
    if (detailsInput) {
      detailsInput.placeholder = cfg.detailsPlaceholder;
      detailsInput.required = !cfg.detailsOptional;
    }

    const nameInput = $("#cf-name");
    const emailInput = $("#cf-email");
    const nameOpt = $("#cf-name-optional");
    const emailOpt = $("#cf-email-optional");
    if (nameInput) nameInput.required = cfg.nameRequired;
    if (emailInput) emailInput.required = cfg.emailRequired;
    if (nameOpt) nameOpt.hidden = cfg.nameRequired;
    if (emailOpt) emailOpt.hidden = cfg.emailRequired;

    $$("#unified-contact-form .field").forEach((fieldEl) => {
      const input = fieldEl.querySelector("input, select, textarea");
      fieldEl.classList.toggle("is-required", Boolean(input && input.required && !input.disabled));
    });
    clearContactErrors();
    closeSongSuggestions();

    const submitBtn = $("#cf-submit-btn");
    if (submitBtn) submitBtn.textContent = cfg.submitLabel;

    const statusEl = $("#cf-status");
    if (statusEl) {
      statusEl.className = "form-status";
      statusEl.textContent = "";
    }
    showContactForm();

    if (options.focus && cfg.focusId) {
      setTimeout(() => {
        const target = $(cfg.focusId);
        if (target && !target.disabled) target.focus({ preventScroll: true });
      }, 220);
    }
  }

  function initContactForms() {
    $$("[data-contact-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setContactMode(btn.dataset.contactTab));
    });

    $$("[data-open-contact]").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const mode = trigger.dataset.openContact;
        setContactMode(mode, { focus: true });
      });
    });

    const songTitleInput = $("#cf-song-title");
    const songArtistInput = $("#cf-song-artist");
    const songMatchHint = $("#cf-song-match");
    const songSuggest = $("#cf-song-suggest");

    const renderSongHint = () => {
      if (!songTitleInput || !songMatchHint) return;
      const match = findTervoTunesMatch(songTitleInput.value);
      if (!match) {
        songMatchHint.hidden = true;
        songMatchHint.innerHTML = "";
        return;
      }
      const artistPart = match.artist ? ` by ${match.artist}` : "";
      const tune = `"${match.title}"${artistPart}`;
      const lead = match.exact ? "" : `Do you mean ${tune}? `;
      const subject = match.exact ? tune : "It";
      let note = "";
      if (match.status === "Know" || match.status === "Recent") {
        note = `${lead}${subject} is already in my repertoire. Request it anyway and I'll try to work it into a show.`;
      } else if (match.status === "Shedding" || match.status === "Rehearsal") {
        note = `${lead}${subject} is one I'm working on right now. Your request counts as a vote.`;
      } else {
        note = `${lead}${subject} is already on my list to learn. Your request helps bump it up.`;
      }
      const cardBtn = window.BT_TERVOTUNES
        ? `<button type="button" class="song-card-link" data-song-card="${MD.escapeHtml(match.title)}" data-song-status="${MD.escapeHtml(match.status)}">See its song card →</button>`
        : "";
      songMatchHint.innerHTML = `${songStatusTag(match.status)} <span class="song-match-text">${MD.escapeHtml(note)}</span> ${cardBtn}`;
      songMatchHint.hidden = false;
    };

    if (songTitleInput && songSuggest) {
      let suggestions = [];
      let activeIdx = -1;

      const setActive = (idx) => {
        activeIdx = idx;
        $$(".song-suggest-option", songSuggest).forEach((li, i) => {
          const on = i === idx;
          li.classList.toggle("is-active", on);
          li.setAttribute("aria-selected", on ? "true" : "false");
          if (on) li.scrollIntoView({ block: "nearest" });
        });
        if (idx >= 0) songTitleInput.setAttribute("aria-activedescendant", `cf-song-opt-${idx}`);
        else songTitleInput.removeAttribute("aria-activedescendant");
      };

      const renderSuggestions = () => {
        suggestions = findTervoTunesSuggestions(songTitleInput.value);
        const exactOnly =
          suggestions.length === 1 && normalizeSongText(suggestions[0].title) === normalizeSongText(songTitleInput.value);
        if (!suggestions.length || exactOnly) {
          closeSongSuggestions();
          activeIdx = -1;
          return;
        }
        songSuggest.innerHTML = suggestions
          .map(
            (sug, i) => `<li class="song-suggest-option" id="cf-song-opt-${i}" role="option" aria-selected="false" data-song-idx="${i}">
              <span class="song-suggest-main"><span class="song-suggest-title">${MD.escapeHtml(sug.title)}</span>${
                sug.artist ? `<span class="song-suggest-artist">${MD.escapeHtml(sug.artist)}</span>` : ""
              }</span>
              ${songStatusTag(sug.status)}
            </li>`
          )
          .join("");
        songSuggest.hidden = false;
        songTitleInput.setAttribute("aria-expanded", "true");
        activeIdx = -1;
        songTitleInput.removeAttribute("aria-activedescendant");
      };

      const choose = (idx) => {
        const sug = suggestions[idx];
        if (!sug) return;
        songTitleInput.value = sug.title;
        if (songArtistInput && !songArtistInput.value.trim() && sug.artist) songArtistInput.value = sug.artist;
        closeSongSuggestions();
        activeIdx = -1;
        setFieldError(songTitleInput, "");
        renderSongHint();
      };

      songTitleInput.addEventListener("input", () => {
        renderSuggestions();
        renderSongHint();
        if (songTitleInput.hasAttribute("aria-invalid") && songTitleInput.value.trim()) setFieldError(songTitleInput, "");
      });

      songTitleInput.addEventListener("keydown", (e) => {
        const open = !songSuggest.hidden && suggestions.length;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (!open) renderSuggestions();
          if (suggestions.length && !songSuggest.hidden) setActive((activeIdx + 1) % suggestions.length);
        } else if (e.key === "ArrowUp" && open) {
          e.preventDefault();
          setActive(activeIdx <= 0 ? suggestions.length - 1 : activeIdx - 1);
        } else if (e.key === "Enter" && open && activeIdx >= 0) {
          e.preventDefault();
          choose(activeIdx);
        } else if (e.key === "Escape" && open) {
          e.preventDefault();
          closeSongSuggestions();
          activeIdx = -1;
        }
      });

      // mousedown keeps focus in the input so blur doesn't close the list first
      songSuggest.addEventListener("mousedown", (e) => {
        const li = e.target.closest("[data-song-idx]");
        if (!li) return;
        e.preventDefault();
        choose(Number(li.dataset.songIdx));
      });

      songTitleInput.addEventListener("blur", () => {
        setTimeout(closeSongSuggestions, 120);
      });
    }

    if (songMatchHint) {
      songMatchHint.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-song-card]");
        if (btn && window.BT_TERVOTUNES) window.BT_TERVOTUNES.openSong(btn.dataset.songCard, btn.dataset.songStatus);
      });
    }

    // Tabs: arrow keys, Home and End move between them (WAI-ARIA tabs pattern)
    const tabs = $$("[data-contact-tab]");
    tabs.forEach((btn, i) => {
      btn.addEventListener("keydown", (e) => {
        let next = -1;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % tabs.length;
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = tabs.length - 1;
        if (next < 0) return;
        e.preventDefault();
        setContactMode(tabs[next].dataset.contactTab);
        tabs[next].focus();
      });
    });

    // Preferred Date: no past dates
    const dateInput = $("#cf-preferred-date");
    if (dateInput) {
      dateInput.min = todayIso();
      dateInput.addEventListener("focus", () => {
        dateInput.min = todayIso();
      });
    }

    // Clear a field's message as soon as it is fixed
    $$("#unified-contact-form input, #unified-contact-form select, #unified-contact-form textarea").forEach((input) => {
      if (input.id === "cf-song-title") return;
      const recheck = () => {
        if (input.hasAttribute("aria-invalid") && input.checkValidity()) setFieldError(input, "");
      };
      input.addEventListener("input", recheck);
      input.addEventListener("change", recheck);
    });

    const form = $("#unified-contact-form");
    const statusEl = $("#cf-status");
    const submitBtn = $("#cf-submit-btn");

    const sendAnother = $("#cf-send-another");
    if (sendAnother) {
      sendAnother.addEventListener("click", () => {
        setContactMode(state.contactMode || "booking", { focus: true });
      });
    }

    if (form && statusEl && submitBtn) {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const honeypot = $("#cf-website");
        if (honeypot && honeypot.value.trim()) {
          return;
        }

        if (dateInput) dateInput.min = todayIso();
        if (!validateContactForm(form)) {
          return;
        }

        const mode = state.contactMode || "booking";
        const cfg = CONTACT_MODE_CONFIG[mode];
        const actionUrl = DATA.contact.unifiedFormActionUrl;
        const entries = DATA.contact.unifiedFormEntries || {};

        const showStatus = (message, variant) => {
          statusEl.textContent = message;
          statusEl.className = `form-status is-visible${variant ? ` is-${variant}` : ""}`;
        };

        if (!actionUrl || !entries.inquiryType) {
          showStatus(
            "Preview mode: the unified form UI is ready. Paste your Google Form endpoint and entry IDs into js/data.js to activate live submissions.",
            "info"
          );
          return;
        }

        const payload = new URLSearchParams();
        const addField = (entryId, value) => {
          if (entryId && value) payload.append(entryId, value);
        };

        addField(entries.inquiryType, cfg.inquiryType);
        addField(entries.name, ($("#cf-name")?.value || "").trim());
        addField(entries.email, ($("#cf-email")?.value || "").trim());
        addField(entries.details, ($("#cf-details")?.value || "").trim());

        if (mode === "booking") {
          addField(entries.serviceType, ($("#cf-service-type")?.value || "").trim());
          addField(entries.preferredDate, ($("#cf-preferred-date")?.value || "").trim());
          addField(entries.venue, ($("#cf-venue")?.value || "").trim());
        } else if (mode === "contact") {
          addField(entries.contactTopic, ($("#cf-contact-topic")?.value || "").trim());
        } else if (mode === "song") {
          addField(entries.songTitle, ($("#cf-song-title")?.value || "").trim());
          addField(entries.artist, ($("#cf-song-artist")?.value || "").trim());
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Sending...";

        try {
          await fetch(actionUrl, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
            body: payload.toString(),
          });
          form.reset();
          if (songMatchHint) {
            songMatchHint.hidden = true;
            songMatchHint.textContent = "";
          }
          setContactMode(mode);
          showContactSuccess(cfg);
        } catch (err) {
          showStatus(
            "Something went wrong while sending your submission. Please try again in a moment.",
            "error"
          );
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = cfg.submitLabel;
        }
      });
    }

    setContactMode("booking");
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initNavigation();
    initReveal();
    initAudioPlayer();
    initShows();
    renderAiCapabilities();
    initBlog();
    initGallery();
    initContactForms();
  });
})();
