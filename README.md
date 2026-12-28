# briantervo.com

A zero-bloat, adaptive-theme static website representing **Brian Tervo** as both a professional **Musician** (saxophonist, keyboardist, composer, educator) and **AI Engineer**, hosted on GitHub Pages.

## Highlights

- **Adaptive Theme (Auto / Light / Dark)**: Defaults to **Auto** (follows your device's light or dark preference automatically in real time) with one-click switching to Editorial Daylight or Studio Dark persisted in `localStorage`.
- **Recordings & Live Dates**:
  - Native HTML5 Studio Audio Player with all 6 self-hosted MP3 recordings (*Second Life*, *Esprit*, *Remembering Cindy*, *Teen Town*, *I Want It That Way*, *Tale of the Taut Torus*) and Venmo tip jar link.
  - Tour-bill view backed by the public **Brian Tervo Live** Google Calendar, one-click `.ics` calendar export per show, and an expandable live Google Calendar embed.
- **TervoTunes Repertoire Web**: An Obsidian-style knowledge graph of the whole book. Every tune links to its category hub (`Know`, `Recent`, `Shedding`, `Rehearsal`), the `Backlog` sits behind the web as a faint search-only cloud, and tunes by the same artist or from the same album link to each other. Visitors can drag dots, hover to trace links, filter by category, pause, search by title, artist or album, and click a song to open a card with its artist, album, year and facts (artist and album link to related tunes). Data comes from the bundled snapshot (`js/tervotunes-data.js`).
- **Photos & Google Forms Booking/Contact**: Editorial gallery with keyboard-navigable lightbox, verbatim biography, and direct/embedded Google Booking & Contact Forms (no exposed plaintext email address).

## Updating Content

- **Photos**: Place photos in `assets/images/` and update `photos` in `js/data.js`.
- **Shows**: Update `shows.upcoming` in `js/data.js` for the featured tour-bill cards (the embedded Google Calendar stays synced with **Brian Tervo Live**).
- **Recordings**: Add MP3 files to `assets/audio/` and append an entry to `recordings` in `js/data.js`.
- **TervoTunes Web**: Export the TervoTunes "Tunes" sheet as CSV and run `node scripts/import-tervotunes.mjs --input "/path/to/TervoTunes - Tunes.csv"`. It keeps only Title, Status, Artist, Album, Year and Facts for `Know`, `Recent`, `Shedding`, `Rehearsal` and `Backlog` tunes (`New` tunes go into `Backlog`).
