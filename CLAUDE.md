# CLAUDE.md

Guidance for Claude Code and other AI coding agents working on `briantervo.com` (`jazzochist/briantervo.com`).

## Overview

Static, zero-dependency personal website for **Brian Tervo** (saxophonist, keyboardist, composer, educator, and AI Engineer in Rochester, NY), hosted on GitHub Pages from the `main` branch (`/`) with custom domain `www.briantervo.com` (`CNAME`, `.nojekyll`).

There is no bundler, framework, or `npm install` step. Everything runs directly in the browser using vanilla HTML, CSS, and JavaScript, plus two zero-dependency Node.js content scripts.

## Repository Map

- `index.html`: Single-page layout with sticky header, Auto/Light/Dark FOUC-prevention `<head>` script, and sections: `#top` (Hero), `#music` (Audio Deck + Shows), `#tervotunes` (Cycling Repertoire Cloud), `#ai-research` (Unified AI Engineering + `#research` Notebooks sub-block), `#photos` (Gallery + Lightbox), `#about` (Bio + `#contact` Google Forms hub), plus Article Reader and Photo Lightbox modals.
- `css/styles.css`: Design tokens (`--bg`, `--ink`, `--accent`, `--slate`) for Editorial Daylight (`[data-theme="light"]`) and Studio Dark (`[data-theme="dark"]`), plus component and prose styles.
- `js/app.js`: Main UI controller (Auto/Light/Dark theme switcher, scrollspy, HTML5 audio player, shows tabs + `.ics` export, AI capabilities, dynamic notebook/tag/search filtering, article reader modal with TOC, gallery + keyboard lightbox, Google Forms tabs/embeds).
- `js/data.js`: Static site data (recordings, upcoming/recent shows, AI capabilities, photo gallery metadata, Google Forms & Google Calendar URLs).
- `js/markdown.js`: Zero-dependency Markdown renderer (`window.BT_MARKDOWN`). Supports headings with TOC extraction, fenced code blocks with copy button, tables, lists, blockquotes, regular links, and inline superscript citation links (`[^N](https://...)`).
- `js/tervotunes.js` & `js/tervotunes-data.js`: Cycling wordcloud bubble with 4 category pills (`Know`, `Recent`, `Shedding`, `Rehearsal`) and Pause/Play control backed by a static `[title, status]` snapshot.
- `content/posts/*.md`: Source Markdown articles with YAML frontmatter (`title`, `slug`, `date`, `notebook`, `category`, `tags`, `summary`, `sourceCount`, `order`, `author`).
- `content/posts/index.json` & `js/posts-bundle.js`: **Auto-generated** by `scripts/build-posts.mjs`. Do not hand-edit.
- `scripts/import-notebook.mjs`: Imports a Gemini NotebookLM `.zip` export or folder of `.md` files into `content/posts/`, links all inline citations and bottom source lists, strips em dashes, and runs `build-posts.mjs`.
- `scripts/build-posts.mjs`: Scans `content/posts/*.md` and regenerates `content/posts/index.json` and `js/posts-bundle.js`.
- `assets/audio/` & `assets/images/`: Self-hosted MP3 recordings and real photographs of Brian.

## Standing Rules & Guardrails

1. **Zero em dashes**: Never use em dashes (U+2014 or HTML entity `&mdash;`) anywhere in HTML, CSS, JS, Markdown articles, or docs. Use commas, colons, parentheses, or hyphens with spaces instead.
2. **Public privacy**: This is a public repository. Never add personal email addresses, `mailto:` links, Google Drive file URLs, Google Sheet IDs, live Google Sheets sync/Apps Script code, admin/draft editor modals, stock photos, or references to private repositories.
3. **Contact & Tip Jar**: Keep the `#contact` section as the dual-tab Google Forms hub (Booking Form + Contact Form) and keep the Venmo Tip Jar link in the audio deck and footer.
4. **Adaptive theme default**: Keep the 3-way theme switcher (`Auto`, `Light`, `Dark`) defaulting to `auto` (`localStorage` key `bt_theme_mode_v2`), synced with the inline `<head>` script in `index.html`.
5. **Unified AI & Research section**: Keep AI Engineering capabilities and Research Notebooks together inside `#ai-research` (preserving `#research` and `#research/<slug>` sub-anchors for deep links). Do not split them back into separate top-level sections or separate nav items.
6. **Generated files**: Never edit `js/posts-bundle.js` or `content/posts/index.json` manually. Edit Markdown files in `content/posts/` and run `node scripts/build-posts.mjs`.

## Common Workflows

### Import a Gemini NotebookLM Export
```bash
node scripts/import-notebook.mjs \
  --input "/path/to/Notebook_Export.zip" \
  --notebook "Notebook Display Name" \
  --category "Music & Jazz" \
  --tags "tag-one,tag-two" \
  --date "YYYY-MM-DD"
```
This writes frontmatter-equipped `.md` posts into `content/posts/`, converts every `[cite: N]` marker into clickable `[^N](url)` superscripts, appends a numbered `## Sources & Citations` list, and rebuilds `content/posts/index.json` and `js/posts-bundle.js`. New notebooks automatically appear as filter tabs on the site.

### Rebuild Posts After Editing Markdown
```bash
node scripts/build-posts.mjs
```

### Verify Before Pushing
```bash
node --check js/app.js js/data.js js/markdown.js js/posts-bundle.js js/tervotunes.js js/tervotunes-data.js scripts/build-posts.mjs scripts/import-notebook.mjs
rg -n $'\u2014|&mdash;|mailto:|drive\\.google\\.com' index.html css/ js/ content/ README.md CLAUDE.md
```
Note: `js/markdown.js` allows `mailto:` inside its generic URL regex; no actual `mailto:` links should appear in HTML or content.
