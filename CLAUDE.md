# CLAUDE.md

Guidance for Claude Code and other AI coding agents working on `briantervo.com` (`jazzochist/briantervo.com`).

## Overview

Static, zero-dependency personal website for **Brian Tervo** (saxophonist, keyboardist, composer, educator, and AI Engineer in Rochester, NY), hosted on GitHub Pages from the `main` branch (`/`) with custom domain `www.briantervo.com` (`CNAME`, `.nojekyll`).

There is no bundler, framework, or `npm install` step. Everything runs directly in the browser using vanilla HTML, CSS, and JavaScript, plus one zero-dependency Node.js content script.

## Repository Map

- `index.html`: Single-page layout with sticky header, Auto/Light/Dark FOUC-prevention `<head>` script, and sections: `#top` (Hero), `#music` (Audio Deck + Shows), `#tervotunes` (Repertoire Knowledge Web), `#photos` (Gallery + Lightbox), `#about` (Bio + `#contact` Google Forms hub), plus a Photo Lightbox modal.
- `jazzhistory/index.html`: Forwards `/jazzhistory` to Jazz History, Brian's jazz history site at `https://jazzhistory.briantervo.com/`, which has its own repository (`jazzochist/jazzhistory`). The header, phone menu and footer link straight to it. `storyville/index.html` does the same for links to the site's first name, which Brian dropped on 2027-01-01: do not use that name for the site.
- `css/styles.css`: Design tokens (`--bg`, `--ink`, `--accent`, `--slate`) for Editorial Daylight (`[data-theme="light"]`) and Studio Dark (`[data-theme="dark"]`), plus component styles.
- `js/app.js`: Main UI controller (Auto/Light/Dark theme switcher, scrollspy, HTML5 audio player, Live Shows panel (featured next show, recently played, past shows grouped by year) + `.ics` export, gallery + keyboard lightbox, Google Forms tabs/embeds).
- `js/data.js`: Static site data (recordings, shows: `upcoming` plus `recent`, which holds every past show newest first, one line each, public performances only, photo gallery metadata, Google Forms & Google Calendar URLs).
- `js/tervotunes.js` & `js/tervotunes-data.js`: Obsidian-style knowledge web on `<canvas>` (zero-dependency force layout). Tunes link to their category hub (`Know`, `Recent`, `Shedding`, `Rehearsal`) and to tunes sharing an artist or album (no title-word links). `Backlog` tunes form a faint background cloud with no pill, no hover or drag, reachable only through search. Each category (Backlog excluded) fades up and down on its own slow, random rhythm, so several can glow at once and the web never goes fully dark; clicking a hub holds the light on that category for about 9 seconds. No category or Pause buttons: just a search over title, artist and album, floating over the canvas. Reduced-motion visitors get a still web. Hovering or dragging a tune reaches out to every tune by the same artist (any album): dashed lines on hover, and while dragging they spring into a ring around it (the resting web keeps artist links as a chain to avoid a hairball). Clicking a tune (dot or label) opens a song card with Artist, Album, Year and Facts; Artist and Album list related tunes. Below the web, a "Song of the moment" strip shows a random tune with facts (title, artist, album, year, a lore snippet, Read the full story), changing at most every 90 seconds; facts load when the strip scrolls into view. Backed by a static `[title, status, artist, album, year]` snapshot plus `content/tervotunes-facts.json`, which is fetched only when a card opens.
- `scripts/import-tervotunes.mjs`: Regenerates `js/tervotunes-data.js`, `content/tervotunes.json` and `content/tervotunes-facts.json` from a TervoTunes CSV export, keeping only Title, Status, Artist, Album, Year and Facts for Know, Recent, Shedding, Rehearsal and Backlog, filing New under Backlog (lyrics, chords, notes and links are dropped).
- `favicon.ico` & `assets/icons/`: Piano-keys favicon: `favicon.svg` swaps dark and light keys with the browser's color scheme, `favicon.ico` is the fallback, plus an Apple touch icon.
- `assets/images/ink-piano-mask.webp`: Licensed ink piano artwork, used only as a CSS mask filled with `var(--ink)` (faint hero background and the strip above the footer), so one file serves both themes. `assets/images/share-card.jpg` is the 1200x630 `og:image`. Never commit the source vector.
- `assets/audio/` & `assets/images/`: Self-hosted MP3 recordings and real photographs of Brian (zero Google Drive file links).

## Standing Rules & Guardrails

1. **Zero em dashes**: Never use em dashes (U+2014 or HTML entity `&mdash;`) anywhere in HTML, CSS, JS, content, or docs. Use commas, colons, parentheses, or hyphens with spaces instead.
2. **Public privacy**: This is a public repository. Never add personal email addresses, `mailto:` links, Google Drive file URLs, Google Sheet IDs, live Google Sheets sync/Apps Script code, admin/draft editor modals, stock photos, or references to private repositories.
3. **Contact & Tip Jar**: Keep the `#contact` section as the unified 3-mode form (`Book Me`, `Contact`, `Request a Song`) posting silently to one Google Form, and keep the Venmo Tip Jar link in the audio deck and footer.
4. **Adaptive theme default**: Keep the 3-way theme switcher (`Auto`, `Light`, `Dark`) defaulting to `auto` (`localStorage` key `bt_theme_mode_v2`), synced with the inline `<head>` script in `index.html`.
5. **No research library for now**: Brian took the `#research` section (articles, slide decks, audio overviews, reader modal and its import scripts) off the site on 2026-12-28, with Substack as the likely new home. Do not re-add it unless Brian asks. The last version with it is commit `070c3aa`.
6. **Generated files**: Never edit `js/tervotunes-data.js`, `content/tervotunes.json` or `content/tervotunes-facts.json` manually. Run `scripts/import-tervotunes.mjs`.

## Common Workflows

### Refresh the TervoTunes Repertoire Snapshot
```bash
node scripts/import-tervotunes.mjs --input "/path/to/TervoTunes - Tunes.csv"
```

### Verify Before Pushing
```bash
for f in js/*.js scripts/*.mjs; do node --check "$f"; done
rg -n $'\u2014|&mdash;|mailto:|drive\\.google\\.com' index.html css/ js/ content/ README.md CLAUDE.md
```
