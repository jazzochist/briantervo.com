# briantervo.com

A zero-bloat, adaptive-theme static website representing **Brian Tervo** as both a professional **Musician** (saxophonist, keyboardist, composer, educator) and **AI Engineer**, hosted on GitHub Pages.

## Highlights

- **Adaptive Theme (Auto / Light / Dark)**: Defaults to **Auto** (follows your device's light or dark preference automatically in real time) with one-click switching to Editorial Daylight or Studio Dark persisted in `localStorage`.
- **Recordings & Live Dates**:
  - Native HTML5 Studio Audio Player with all 6 self-hosted MP3 recordings (*Second Life*, *Esprit*, *Remembering Cindy*, *Teen Town*, *I Want It That Way*, *Tale of the Taut Torus*) and Venmo tip jar link.
  - Tour-bill view backed by the public **Brian Tervo Live** Google Calendar, one-click `.ics` calendar export per show, and an expandable live Google Calendar embed.
- **TervoTunes Repertoire Web**: An Obsidian-style knowledge graph of the whole book. Every tune links to its category hub (`Know`, `Recent`, `Shedding`, `Rehearsal`), the `Backlog` sits behind the web as a faint search-only cloud, and tunes by the same artist, from the same album, or sharing a title word link to each other. Visitors can drag dots, hover to trace links, filter by category, pause, search by title, artist or album, and click a song to open a card with its artist, album, year and facts (artist and album link to related tunes). Data comes from the bundled snapshot (`js/tervotunes-data.js`).
- **Deep Research, Guides & Media Library**: Scalable multi-domain library (**Music**, **Tech & AI**, **Music Gear**, **All Library**) supporting articles, self-hosted slide decks, audio overviews, and video embeds (`content/posts/` + `scripts/import-notebook.mjs` + `scripts/import-slides.py` + `scripts/build-posts.mjs`), featuring search, compact paginated 3×3 cards, a sortable List table (Title, Notebook, Format, Genre, Subject, Length), clickable superscript citations, and a native slide deck viewer with keyboard and fullscreen navigation.
- **Photos & Google Forms Booking/Contact**: Editorial gallery with keyboard-navigable lightbox, verbatim biography, and one direct/embedded Google Form for bookings, song requests and messages (no exposed plaintext email address).

## Importing a Gemini NotebookLM Export (Articles)

To publish a new notebook (from a `.zip` export, folder of `.md` files, or a single `.md` file) with all inline citations and source lists automatically linked:

```bash
node scripts/import-notebook.mjs \
  --input "/path/to/My_Notebook_Export.zip" \
  --domain "Music" \
  --notebook "My Notebook Name" \
  --tags "tag-one,tag-two" \
  --date "2026-12-16"
```

Supported domains: `"Music"`, `"Tech & AI"`, `"More Ideas"`.

## Importing a PowerPoint Slide Deck (Self-Hosted)

To extract a `.pptx` deck (such as a NotebookLM slide export) into optimized self-hosted WebP slides under `assets/slides/<slug>/` with native Prev/Next, slide jump pills, keyboard arrows, and Fullscreen:

```bash
python3 scripts/import-slides.py \
  --input "/path/to/My_Deck.pptx" \
  --title "My Slide Deck Title" \
  --domain "Tech & AI" \
  --notebook "Vibe Coding in Audio" \
  --tags "vibe-coding,audio-software,slides"
```

## Publishing Individual Entries

1. Save your Markdown file inside `content/posts/` with frontmatter (`domain`, `format`: `article` | `slides` | `audio` | `video`, `notebook`, `tags`, `summary`, plus optional `slidesDir`/`slideCount`, `embedUrl`, `mediaUrl`, `duration`).
2. Run the zero-dependency manifest builder:
   ```bash
   node scripts/build-posts.mjs
   ```
3. Commit and push to `main` to publish live on GitHub Pages.

## Updating Content

- **Photos**: Place photos in `assets/images/` and update `photos` in `js/data.js`.
- **Shows**: Update `shows.upcoming` in `js/data.js` for the featured tour-bill cards (the embedded Google Calendar stays synced with **Brian Tervo Live**).
- **Recordings**: Add MP3 files to `assets/audio/` and append an entry to `recordings` in `js/data.js`.
- **TervoTunes Web**: Export the TervoTunes "Tunes" sheet as CSV and run `node scripts/import-tervotunes.mjs --input "/path/to/TervoTunes - Tunes.csv"`. It keeps only Title, Status, Artist, Album, Year and Facts for `Know`, `Recent`, `Shedding`, `Rehearsal` and `Backlog` tunes (`New` tunes go into `Backlog`).
