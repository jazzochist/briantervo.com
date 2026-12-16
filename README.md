# briantervo.com

A zero-bloat, adaptive-theme static website representing **Brian Tervo** as both a professional **Musician** (saxophonist, keyboardist, composer, educator) and **AI Engineer**, hosted on GitHub Pages.

## Highlights

- **Adaptive Theme (Auto / Light / Dark)**: Defaults to **Auto** (follows your device's light or dark preference automatically in real time) with one-click switching to Editorial Daylight or Studio Dark persisted in `localStorage`.
- **Recordings & Live Dates**:
  - Native HTML5 Studio Audio Player with all 6 self-hosted MP3 recordings (*Second Life*, *Esprit*, *Remembering Cindy*, *Teen Town*, *I Want It That Way*, *Tale of the Taut Torus*) and Venmo tip jar link.
  - Tour-bill view backed by the public **Brian Tervo Live** Google Calendar, one-click `.ics` calendar export per show, and an expandable live Google Calendar embed.
- **TervoTunes Repertoire Cloud**: Four smaller category bubbles (`Know`, `Recent`, `Shedding`, `Rehearsal`) and a Pause/Play button above one larger wordcloud bubble that gently cycles through each category from the bundled `Title` + `Status` snapshot (`js/tervotunes-data.js`).
- **AI Engineering & Research Notebooks**: Unified section combining practical AI engineering capabilities and consulting with source-grounded research notebooks built with tools like Gemini NotebookLM (`content/posts/` + `scripts/import-notebook.mjs` + `scripts/build-posts.mjs`), featuring dynamic notebook filter tabs, topic tags, instant search, superscript linked citations, and a long-form reader with Table of Contents.
- **Photos & Google Forms Booking/Contact**: Editorial gallery with keyboard-navigable lightbox, verbatim biography, and direct/embedded Google Booking & Contact Forms (no exposed plaintext email address).

## Importing a Gemini NotebookLM Export

To publish a new notebook (from a `.zip` export or folder of `.md` files) with all inline `[cite: N]` markers and source lists automatically linked:

```bash
node scripts/import-notebook.mjs \
  --input "/path/to/My_Notebook_Export.zip" \
  --notebook "My Notebook Name" \
  --category "Music & Jazz" \
  --tags "tag-one,tag-two" \
  --date "2026-12-16"
```

The importer writes frontmatter-equipped Markdown posts into `content/posts/`, links every inline citation and bottom reference, and automatically runs `node scripts/build-posts.mjs` so the new notebook tab appears on the site.

## Publishing Individual Research Notes

1. Save your Markdown article inside `content/posts/` (e.g., `content/posts/my-new-study.md`) with frontmatter at the top:
   ```markdown
   ---
   title: "Your Article Title"
   slug: "my-new-study"
   date: "2026-12-16"
   notebook: "Buffalo Saxophone Legends"
   category: "Music & Jazz"
   tags: ["buffalo-jazz", "saxophone"]
   summary: "One-to-two sentence summary shown on the article card."
   author: "Brian Tervo"
   ---

   ## Section Heading

   Write or paste your Markdown report here...
   ```
2. Run the zero-dependency index builder:
   ```bash
   node scripts/build-posts.mjs
   ```
3. Commit and push to `main` to publish live on GitHub Pages.

## Updating Content

- **Photos**: Place photos in `assets/images/` and update `photos` in `js/data.js`.
- **Shows**: Update `shows.upcoming` in `js/data.js` for the featured tour-bill cards (the embedded Google Calendar stays synced with **Brian Tervo Live**).
- **Recordings**: Add MP3 files to `assets/audio/` and append an entry to `recordings` in `js/data.js`.
- **TervoTunes Bubbles**: Update `js/tervotunes-data.js` (strictly `[Title, Status]` pairs for `Know`, `Recent`, `Shedding`, `Rehearsal`).
