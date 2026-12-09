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
    drafts: "bt_research_drafts_v1",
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
    blogCategory: "All",
    blogTag: null,
    blogQuery: "",
    posts: [],
    activeArticleSlug: null,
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
    const sections = ["music", "tervotunes", "ai-engineering", "research", "photos", "about"]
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
    $("#deck-drive-link").href = track.driveUrl;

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
            <a class="track-ext" href="${t.driveUrl}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" title="Open in Google Drive">Drive ↗</a>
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
     Research & Field Notes (Blog: Search, Categories, Tags, Reader, Studio)
     ------------------------------------------------------------------------ */
  function loadLocalDrafts() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.drafts);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function saveLocalDrafts(drafts) {
    try {
      localStorage.setItem(STORAGE_KEYS.drafts, JSON.stringify(drafts));
    } catch (_) {}
  }

  function loadAllPosts() {
    const basePosts = Array.isArray(window.BT_INITIAL_POSTS) ? window.BT_INITIAL_POSTS : [];
    const drafts = loadLocalDrafts().map((d) => ({ ...d, isLocalDraft: true }));
    state.posts = [...drafts, ...basePosts].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }

  function getFilteredPosts() {
    const q = state.blogQuery.trim().toLowerCase();
    return state.posts.filter((post) => {
      if (state.blogCategory !== "All" && post.category !== state.blogCategory) return false;
      if (state.blogTag && !(post.tags || []).includes(state.blogTag)) return false;
      if (q) {
        const hay = `${post.title} ${post.summary} ${(post.tags || []).join(" ")} ${post.category} ${post.body || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderBlogControls() {
    // Tags collected across all posts
    const tagCounts = new Map();
    state.posts.forEach((p) => {
      (p.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1));
    });
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([tag]) => tag);

    const pillsWrap = $("#tag-pills");
    if (pillsWrap) {
      pillsWrap.innerHTML =
        `<span class="mono" style="font-size:0.7rem;color:var(--ink-muted);margin-right:4px;">TAGS:</span>` +
        topTags
          .map(
            (tag) =>
              `<button type="button" class="tag-pill ${state.blogTag === tag ? "is-active" : ""}" data-tag="${MD.escapeHtml(tag)}">#${MD.escapeHtml(tag)}</button>`
          )
          .join("");

      $$(".tag-pill", pillsWrap).forEach((btn) => {
        btn.addEventListener("click", () => {
          const clicked = btn.dataset.tag;
          state.blogTag = state.blogTag === clicked ? null : clicked;
          renderBlogControls();
          renderBlogPosts();
        });
      });
    }
  }

  function renderBlogPosts() {
    const grid = $("#posts-grid");
    const countEl = $("#blog-count");
    if (!grid) return;

    const filtered = getFilteredPosts();
    if (countEl) {
      countEl.textContent = `${filtered.length} of ${state.posts.length} ${state.posts.length === 1 ? "note" : "notes"}`;
    }

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <p style="font-family:var(--font-serif);font-size:1.3rem;margin:0 0 8px;">No matching research notes found.</p>
          <p style="color:var(--ink-secondary);margin:0 0 18px;">Try clearing a filter or searching another music or AI topic.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="reset-blog-filters">Reset Filters</button>
        </div>
      `;
      const resetBtn = $("#reset-blog-filters");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          state.blogCategory = "All";
          state.blogTag = null;
          state.blogQuery = "";
          $("#blog-search").value = "";
          $("#blog-search-clear").classList.remove("is-visible");
          $$("[data-blog-cat]").forEach((b) => b.classList.toggle("is-active", b.dataset.blogCat === "All"));
          renderBlogControls();
          renderBlogPosts();
        });
      }
      return;
    }

    grid.innerHTML = filtered
      .map((post) => {
        const isAi = post.category === "AI Engineering" || post.category === "Tutorials";
        return `
          <article class="post-card" data-post-slug="${MD.escapeHtml(post.slug)}" tabindex="0" role="button" aria-label="Read ${MD.escapeHtml(post.title)}">
            <div class="post-card-top">
              <span class="post-category ${isAi ? "post-category--ai" : ""}">
                ${MD.escapeHtml(post.category)}
                ${post.isLocalDraft ? `<span class="post-draft-badge">Local Draft</span>` : ""}
              </span>
              <span class="post-meta-right">${formatDate(post.date)} · ${MD.escapeHtml(post.readTime || "5 min read")}</span>
            </div>
            <h3 class="post-card-title">${MD.escapeHtml(post.title)}</h3>
            <p class="post-card-summary">${MD.escapeHtml(post.summary)}</p>
            <div class="post-card-footer">
              <div class="post-card-tags">
                ${(post.tags || [])
                  .slice(0, 4)
                  .map((t) => `<span class="post-card-tag">#${MD.escapeHtml(t)}</span>`)
                  .join("")}
              </div>
              <span class="post-read-cta">Read note →</span>
            </div>
          </article>
        `;
      })
      .join("");

    $$(".post-card", grid).forEach((card) => {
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

  function openArticleModal(slug, pushHash = true) {
    const post = state.posts.find((p) => p.slug === slug);
    if (!post) return;
    state.activeArticleSlug = slug;

    const { html, toc } = MD.renderMarkdown(post.body || "");
    const modal = $("#article-modal");

    $("#article-cat").textContent = post.category;
    $("#article-title").textContent = post.title;
    $("#article-byline").innerHTML = `
      <span>By ${MD.escapeHtml(post.author || "Brian Tervo")}</span>
      <span>·</span>
      <span>${formatDate(post.date)}</span>
      <span>·</span>
      <span>${MD.escapeHtml(post.readTime || MD.estimateReadTime(post.body))}</span>
    `;
    $("#article-tags").innerHTML = (post.tags || [])
      .map((t) => `<span class="tech-tag">#${MD.escapeHtml(t)}</span>`)
      .join("");

    const bodyEl = $("#article-prose");
    bodyEl.innerHTML = html;

    // Bind code copy buttons
    $$("[data-copy-code]", bodyEl).forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.closest(".code-block-wrap").querySelector("code").textContent;
        navigator.clipboard?.writeText(code);
        btn.textContent = "Copied";
        setTimeout(() => (btn.textContent = "Copy"), 1600);
      });
    });

    // Build Table of Contents
    const tocList = $("#article-toc-list");
    if (tocList) {
      if (toc.length) {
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

    // Delete draft button only for local browser drafts
    const deleteDraftBtn = $("#article-delete-draft");
    if (deleteDraftBtn) {
      deleteDraftBtn.style.display = post.isLocalDraft ? "inline-flex" : "none";
      deleteDraftBtn.onclick = () => {
        const remaining = loadLocalDrafts().filter((d) => d.slug !== post.slug);
        saveLocalDrafts(remaining);
        loadAllPosts();
        renderBlogControls();
        renderBlogPosts();
        closeArticleModal();
      };
    }

    modal.classList.add("is-open");
    modal.scrollTop = 0;
    document.body.style.overflow = "hidden";
    if (pushHash) {
      history.replaceState(null, "", `#research/${encodeURIComponent(slug)}`);
    }
  }

  function closeArticleModal() {
    $("#article-modal").classList.remove("is-open");
    document.body.style.overflow = "";
    state.activeArticleSlug = null;
    if (location.hash.startsWith("#research/")) {
      history.replaceState(null, "", "#research");
    }
  }

  /* ------------------------------------------------------------------------
     Deep Research Draft Publisher / Markdown Export Studio
     ------------------------------------------------------------------------ */
  function buildMarkdownFile(draft) {
    const tagsStr = draft.tags.map((t) => `"${t}"`).join(", ");
    return [
      "---",
      `title: "${draft.title.replace(/"/g, '\\"')}"`,
      `slug: "${draft.slug}"`,
      `date: "${draft.date}"`,
      `category: "${draft.category}"`,
      `tags: [${tagsStr}]`,
      `summary: "${draft.summary.replace(/"/g, '\\"')}"`,
      `featured: false`,
      `readTime: "${draft.readTime}"`,
      `author: "Brian Tervo"`,
      "---",
      "",
      draft.body.trim(),
      "",
    ].join("\n");
  }

  function initResearchStudio() {
    const openBtn = $("#open-studio-btn");
    const modal = $("#studio-modal");
    const closeBtn = $("#studio-close-btn");
    const form = $("#studio-form");
    const exportBtn = $("#studio-export-md");
    if (!openBtn || !modal || !form) return;

    const close = () => {
      modal.classList.remove("is-open");
      document.body.style.overflow = "";
    };

    openBtn.addEventListener("click", () => {
      modal.classList.add("is-open");
      document.body.style.overflow = "hidden";
    });
    closeBtn.addEventListener("click", close);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) close();
    });

    function collectDraft() {
      const title = $("#draft-title").value.trim() || "Untitled Research Note";
      const category = $("#draft-category").value;
      const tags = $("#draft-tags")
        .value.split(",")
        .map((t) => t.trim().toLowerCase().replace(/^#/, ""))
        .filter(Boolean);
      const summary =
        $("#draft-summary").value.trim() ||
        "Deep research note exploring music, technology, and applied AI.";
      const body = $("#draft-body").value.trim();
      const slug = MD.slugify(title) || `note-${Date.now()}`;
      return {
        title,
        slug,
        date: new Date().toISOString().slice(0, 10),
        category,
        tags: tags.length ? tags : ["deep-research"],
        summary,
        readTime: MD.estimateReadTime(body),
        author: "Brian Tervo",
        body,
      };
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const draft = collectDraft();
      if (!draft.body) return;
      const existing = loadLocalDrafts().filter((d) => d.slug !== draft.slug);
      existing.unshift(draft);
      saveLocalDrafts(existing);
      loadAllPosts();
      renderBlogControls();
      renderBlogPosts();
      form.reset();
      close();
      openArticleModal(draft.slug);
    });

    exportBtn.addEventListener("click", () => {
      const draft = collectDraft();
      if (!draft.body) {
        alert("Paste or write your Markdown research content first.");
        return;
      }
      const mdFile = buildMarkdownFile(draft);
      const blob = new Blob([mdFile], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${draft.slug}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
  }

  function initBlog() {
    loadAllPosts();
    renderBlogControls();
    renderBlogPosts();
    initResearchStudio();

    $$("[data-blog-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.blogCategory = btn.dataset.blogCat;
        $$("[data-blog-cat]").forEach((b) => b.classList.toggle("is-active", b === btn));
        renderBlogPosts();
      });
    });

    const searchInput = $("#blog-search");
    const clearBtn = $("#blog-search-clear");
    if (searchInput && clearBtn) {
      searchInput.addEventListener("input", () => {
        state.blogQuery = searchInput.value;
        clearBtn.classList.toggle("is-visible", Boolean(state.blogQuery));
        renderBlogPosts();
      });
      clearBtn.addEventListener("click", () => {
        searchInput.value = "";
        state.blogQuery = "";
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

    // Open deep-linked post if hash matches #research/<slug>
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
        const spanClass =
          state.galleryCategory === "All"
            ? photo.layout === "wide"
              ? "gallery-card--wide"
              : photo.layout === "half"
              ? "gallery-card--half"
              : ""
            : "gallery-card--half";
        return `
          <figure class="gallery-card ${spanClass}" data-photo-idx="${idx}" tabindex="0" role="button" aria-label="View ${MD.escapeHtml(photo.title)}">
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
      } else if ($("#studio-modal").classList.contains("is-open") && e.key === "Escape") {
        $("#studio-modal").classList.remove("is-open");
        document.body.style.overflow = "";
      }
    });
  }

  /* ------------------------------------------------------------------------
     Dual Booking & Contact Forms
     ------------------------------------------------------------------------ */
  function setContactMode(mode) {
    state.contactMode = mode;
    $$("[data-contact-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.contactTab === mode);
    });
    $("#booking-form").style.display = mode === "booking" ? "block" : "none";
    $("#contact-form").style.display = mode === "contact" ? "block" : "none";
    $("#contact-status").classList.remove("is-visible");
  }

  function initContactForms() {
    $$("[data-contact-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setContactMode(btn.dataset.contactTab));
    });

    // External CTAs that jump directly to Booking or AI Consulting mode
    $$("[data-open-contact]").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const mode = trigger.dataset.openContact;
        setContactMode(mode === "ai" ? "contact" : mode);
        if (mode === "ai") {
          const topic = $("#contact-topic");
          if (topic) topic.value = "AI Engineering & Consulting";
        }
      });
    });

    const statusEl = $("#contact-status");

    $("#booking-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const subject = encodeURIComponent(`Booking Inquiry: ${fd.get("service")} (${fd.get("date") || "TBD"})`);
      const body = encodeURIComponent(
        [
          `Name: ${fd.get("name")}`,
          `Email: ${fd.get("email")}`,
          `Phone: ${fd.get("phone") || "Not provided"}`,
          `Venue: ${fd.get("venue")}`,
          `Preferred Date: ${fd.get("date")}`,
          `Duration: ${fd.get("duration")}`,
          `Service Type: ${fd.get("service")}`,
          "",
          `Details:\n${fd.get("description")}`,
        ].join("\n")
      );
      statusEl.innerHTML = `
        <strong>Booking request prepared.</strong>
        <a href="mailto:${DATA.contact.email}?subject=${subject}&body=${body}" style="color:var(--accent);text-decoration:underline;margin-left:6px;">Open in your email app →</a>
        or submit directly via the
        <a href="${DATA.contact.bookingFormUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline;">Google Booking Form ↗</a>.
      `;
      statusEl.classList.add("is-visible");
    });

    $("#contact-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const subject = encodeURIComponent(`[briantervo.com] ${fd.get("topic")} | ${fd.get("name")}`);
      const body = encodeURIComponent(
        `Name: ${fd.get("name")}\nEmail: ${fd.get("email")}\nTopic: ${fd.get("topic")}\n\n${fd.get("comments")}`
      );
      statusEl.innerHTML = `
        <strong>Message prepared for Brian Tervo.</strong>
        <a href="mailto:${DATA.contact.email}?subject=${subject}&body=${body}" style="color:var(--accent);text-decoration:underline;margin-left:6px;">Send via email app →</a>
        or use the
        <a href="${DATA.contact.commentsFormUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline;">Google Contact Form ↗</a>.
      `;
      statusEl.classList.add("is-visible");
    });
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
