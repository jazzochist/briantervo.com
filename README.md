# briantervo.com: Redesigned Website

A zero-bloat, dual-theme static website representing **Brian Tervo** as both a professional **Musician** (saxophonist, keyboardist, composer, educator) and **AI Engineer**, complete with an educational **Research & Field Notes** blog built for publishing Deep Research Markdown reports.

## Highlights

- **Adaptive Theme (Auto / Light / Dark)**: Defaults to **Auto** (follows your device's light or dark preference automatically in real time) with one-click switching to Editorial Daylight or Studio Dark persisted in `localStorage`.
- **All Original Content Preserved**:
  - **Recordings**: Native HTML5 Studio Audio Player with all 6 MP3 tracks from `briantervo.com/Recordings/` (*Second Life*, *Esprit*, *Remembering Cindy*, *Teen Town*, *I Want It That Way*, *Tale of the Taut Torus*), plus direct Google Drive links, *"Thanks for listening!"*, and your Venmo tip jar link.
  - **Upcoming Shows**: Tour-bill view backed by your public **Brian Tervo Live** Google Calendar, one-click `.ics` calendar export per show, and an expandable live Google Calendar embed.
  - **Photos**: Responsive editorial gallery with category filter and keyboard-navigable lightbox.
  - **About & Booking/Contact**: Complete verbatim bio, performance credits, Booking form matching your Google Form fields (plus direct link to your Google Booking Form), and General Contact / AI Consulting inquiry form.
- **TervoTunes Repertoire Bubbles**: Four clean, airy wordcloud bubbles (`Know`, `Recent`, `Shedding`, `Rehearsal`) that gently fade tune titles in and out from your TervoTunes Google Sheet (strictly `Title` and `Status` only), with automatic live sync and instant snapshot fallback.
- **AI Engineering Practice**: Dedicated section focused on capabilities, enterprise data/automation depth, document intelligence, and advisory/consulting, while keeping private GitHub repositories off the public site.
- **Music & Tech Research Blog**: Category filters (`Music × Tech`, `AI Engineering`, `Music & Jazz`, `Tutorials`), clickable tag pills, instant full-text search, long-form reader with sticky Table of Contents and code copy buttons, deep-link URLs (`#research/<slug>`), and a built-in **Deep Research Publisher / Markdown Studio**.

## Connecting Live TervoTunes Sync

Out of the box, the four TervoTunes wordcloud bubbles render immediately from the bundled `Title` + `Status` snapshot (`js/tervotunes-data.js` / `content/tervotunes.json`) so there is zero loading flash. To have the bubbles update automatically whenever you edit the `Tunes` tab in Google Sheets:

### Option 1: Apps Script Web App (Recommended, keeps your sheet completely private)
This endpoint reads only the `Title` and `Status` columns from the `Tunes` tab (filtered to `Know`, `Recent`, `Shedding`, and `Rehearsal`) and never exposes your other tabs or private columns (`Lyrics`, `Chords`, `Notes`, `Doc Link`, etc.):
1. Open your **TervoTunes** spreadsheet in Google Sheets and choose **Extensions -> Apps Script**.
2. Copy the code from `scripts/tervotunes-apps-script.gs`, paste it into the editor, and click **Save**.
3. Click **Deploy -> New deployment -> Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Copy the generated Web App URL (`https://script.google.com/macros/s/.../exec`) and paste it into `js/data.js` under `window.BT_TERVOTUNES_CONFIG.appsScriptUrl`.
   - You can also test the URL live right on the site using the **Sync Sheet** button before committing it to `js/data.js`.

### Option 2: Published CSV (Zero-script alternative)
If you prefer not to deploy an Apps Script, in Google Sheets choose **File -> Share -> Publish to web**, select only the **Tunes** tab and **Comma-separated values (.csv)**, and paste that CSV link into `window.BT_TERVOTUNES_CONFIG.publishedCsvUrl` in `js/data.js`. *(Note: publishing the tab as CSV exposes all columns on that tab, whereas Option 1 exposes strictly `Title` and `Status`.)*

## Publishing New Deep Research Blog Posts

You have two frictionless options:

### Option A: Drop a Markdown File (Recommended for GitHub Pages / Vercel / Netlify)
1. Save your generated Deep Research article as a `.md` file inside `content/posts/` (e.g., `content/posts/my-new-study.md`) with frontmatter at the top:
   ```markdown
   ---
   title: "Your Article Title"
   slug: "my-new-study"
   date: "2026-12-10"
   category: "Music × Tech"
   tags: ["deep-research", "harmony", "ai-engineering"]
   summary: "One-to-two sentence summary shown on the blog card."
   author: "Brian Tervo"
   ---

   ## Section Heading

   Write or paste your Markdown report here...
   ```
2. Run the zero-dependency index builder:
   ```bash
   node scripts/build-posts.mjs
   ```
3. Commit and push, and your post is live!

### Option B: Use the Built-in Markdown Studio
Click **`+ Add / Preview Research Note`** in the Research section of the site, paste your generated Markdown, preview it live immediately, and click **`Download .md File ↓`** to save a frontmatter-ready file straight into `content/posts/`.

## Updating Photos, Shows, or Recordings

- **Photos**: Place your preferred live performance photos in `assets/images/` and update the `photos` array in `js/data.js`.
- **Shows**: Update `shows.upcoming` in `js/data.js` for the featured tour-bill cards (the embedded Google Calendar automatically stays synced with **Brian Tervo Live**).
- **Recordings**: Add MP3 files to `assets/audio/` and append an entry to `recordings` in `js/data.js`.

## Deploying

This project requires **no build step or server runtime** to host:
- **GitHub Pages**: Push this folder to a repo, enable Pages on `main` root, and point `www.briantervo.com` via a `CNAME` file + DNS records.
- **Vercel / Netlify / Cloudflare Pages**: Connect the repository and deploy the root folder directly.
