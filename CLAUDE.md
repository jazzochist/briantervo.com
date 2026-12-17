# CLAUDE.md

Guidance for Claude Code and other AI coding agents working on `briantervo.com` (`jazzochist/briantervo.com`).

## Overview

Static, zero-dependency personal website for **Brian Tervo** (saxophonist, keyboardist, composer, educator, and AI Engineer in Rochester, NY), hosted on GitHub Pages from the `main` branch (`/`) with custom domain `www.briantervo.com` (`CNAME`, `.nojekyll`).

There is no bundler, framework, or `npm install` step. Everything runs directly in the browser using vanilla HTML, CSS, and JavaScript, plus two zero-dependency Node.js content scripts.

## Repository Map

- `index.html`: Single-page layout with sticky header, Auto/Light/Dark FOUC-prevention `<head>` script, and sections: `#top` (Hero), `#music` (Audio Deck + Shows), `#tervotunes` (Repertoire Knowledge Web), `#research` (Deep Research Notebooks), `#photos` (Gallery + Lightbox), `#about` (Bio + `#contact` single Google Form inquiry hub), plus Article Reader and Photo Lightbox modals.
- `css/styles.css`: Design tokens (`--bg`, `--ink`, `--accent`, `--slate`) for Editorial Daylight (`[data-theme="light"]`) and Studio Dark (`[data-theme="dark"]`), plus component and prose styles.
- `js/app.js`: Main UI controller (Auto/Light/Dark theme switcher, scrollspy, HTML5 audio player, shows tabs + `.ics` export, domain tabs, search, sortable List table, article reader modal with TOC, gallery + keyboard lightbox, single inquiry form with Book / Request a Song / Say Hello tabs that preselect the form's first answer via a prefill link).
- `js/data.js`: Static site data (recordings, upcoming/recent shows, photo gallery metadata, `contact.inquiryForm` (public form URL, the `entry.<id>` of "How can I help?", and the three choice labels) and Google Calendar URLs).
- `js/markdown.js`: Zero-dependency Markdown renderer (`window.BT_MARKDOWN`). Supports headings with TOC extraction, fenced code blocks with copy button, tables, lists, blockquotes, regular links, and inline superscript citation links (`[^N](https://...)`).
- `js/tervotunes.js` & `js/tervotunes-data.js`: Obsidian-style knowledge web on `<canvas>` (zero-dependency force layout). Tunes link to their category hub (`Know`, `Recent`, `Shedding`, `Rehearsal`) and to tunes sharing an artist, album, or title word. `Backlog` tunes form a faint background cloud with no pill, no hover or drag, reachable only through search. Category pills, Pause/Play, and a search over title, artist and album. Clicking a tune (dot or label) opens a song card with Artist, Album, Year and Facts; Artist and Album list related tunes. Backed by a static `[title, status, artist, album, year]` snapshot plus `content/tervotunes-facts.json`, which is fetched only when a card opens.
- `scripts/import-tervotunes.mjs`: Regenerates `js/tervotunes-data.js`, `content/tervotunes.json` and `content/tervotunes-facts.json` from a TervoTunes CSV export, keeping only Title, Status, Artist, Album, Year and Facts for Know, Recent, Shedding, Rehearsal and Backlog, filing New under Backlog (lyrics, chords, notes and links are dropped).
- `content/posts/*.md`: Source Markdown entries with YAML frontmatter (`title`, `slug`, `date`, `domain`: `Music` | `Tech & AI` | `More Ideas`, `format`: `article` | `slides` | `audio` | `video`, `notebook`, `tags`, `summary`, `sourceCount`, `slidesDir`, `slideCount`, `slideExt`, `embedUrl`, `mediaUrl`, `duration`, `order`, `author`).
- `content/posts/index.json` & `js/posts-bundle.js`: **Auto-generated** lightweight metadata manifest (`scripts/build-posts.mjs`). Do not hand-edit. Full Markdown bodies are fetched on demand when opening an item.
- `scripts/import-notebook.mjs`: Imports a Gemini NotebookLM `.zip`, folder, or single `.md` file into `content/posts/`, links `[cite: N]` and `[N]` citations, converts LaTeX chord/math blocks to Unicode, strips em dashes, and runs `build-posts.mjs`.
- `scripts/import-slides.py`: Extracts image-based `.pptx` decks into optimized WebP images under `assets/slides/<slug>/`, writes a `format: "slides"` post, and runs `build-posts.mjs`.
- `scripts/build-posts.mjs`: Scans `content/posts/*.md` and regenerates `content/posts/index.json` and `js/posts-bundle.js`.
- `assets/audio/`, `assets/images/`, & `assets/slides/`: Self-hosted MP3 recordings, real photographs of Brian, and self-hosted WebP slide decks (zero Google Drive file links).

## Standing Rules & Guardrails

1. **Zero em dashes**: Never use em dashes (U+2014 or HTML entity `&mdash;`) anywhere in HTML, CSS, JS, Markdown articles, or docs. Use commas, colons, parentheses, or hyphens with spaces instead.
2. **Public privacy**: This is a public repository. Never add personal email addresses, `mailto:` links, Google Drive file URLs, Google Sheet IDs, live Google Sheets sync/Apps Script code, admin/draft editor modals, stock photos, or references to private repositories.
3. **Contact & Tip Jar**: Keep `#contact` as one Google Form (one response Sheet) with three tabs: `Book Me`, `Request a Song`, `Say Hello`. Each tab prefills the form's "How can I help?" answer, which must match `contact.inquiryForm.intents[*].choice` exactly. Links with `data-open-contact="booking|song|hello"` jump to a tab. The Apps Script that builds the form lives outside this repo (rule 2). Keep the Venmo Tip Jar link in the audio deck and footer.
4. **Adaptive theme default**: Keep the 3-way theme switcher (`Auto`, `Light`, `Dark`) defaulting to `auto` (`localStorage` key `bt_theme_mode_v2`), synced with the inline `<head>` script in `index.html`.
5. **Knowledge & Media Library (`#research`)**: Keep broad top-level domain tabs (`Music`, `Tech & AI`, `More Ideas`, `All Library`) with search, paginated compact cards / List toggle (List is a sortable table with Title, Notebook, Format, Genre, Subject and Length columns), and the unified modal viewer (preserving `#research/<slug>` deep links). Do not re-add the removed "Practical AI Systems Built for Real Constraints" block or the removed Notebook and Format filter buttons unless explicitly requested.
6. **Generated files**: Never edit `js/posts-bundle.js` or `content/posts/index.json` manually. Edit Markdown files in `content/posts/` and run `node scripts/build-posts.mjs`.

## Common Workflows

### Import a Gemini NotebookLM Export (Articles)
```bash
node scripts/import-notebook.mjs \
  --input "/path/to/Notebook_Export.zip" \
  --domain "Music" \
  --notebook "Notebook Display Name" \
  --tags "tag-one,tag-two" \
  --date "YYYY-MM-DD"
```

### Import a PowerPoint Slide Deck (Self-Hosted WebP)
```bash
python3 scripts/import-slides.py \
  --input "/path/to/Deck.pptx" \
  --title "Slide Deck Title" \
  --domain "Tech & AI" \
  --notebook "Vibe Coding in Audio" \
  --tags "vibe-coding,slides"
```

### Refresh the TervoTunes Repertoire Snapshot
```bash
node scripts/import-tervotunes.mjs --input "/path/to/TervoTunes - Tunes.csv"
```

### Rebuild Posts After Editing Markdown
```bash
node scripts/build-posts.mjs
```

### Verify Before Pushing
```bash
node --check js/app.js js/data.js js/markdown.js js/posts-bundle.js js/tervotunes.js js/tervotunes-data.js scripts/build-posts.mjs scripts/import-notebook.mjs scripts/import-tervotunes.mjs
rg -n $'\u2014|&mdash;|mailto:|drive\\.google\\.com' index.html css/ js/ content/ README.md CLAUDE.md
```
Note: `js/markdown.js` allows `mailto:` inside its generic URL regex; no actual `mailto:` links should appear in HTML or content.
