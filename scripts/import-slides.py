#!/usr/bin/env python3
"""
Self-hosted Slide Deck Importer for briantervo.com

Extracts image-based PowerPoint (.pptx) slides (such as Gemini NotebookLM slide
exports) into optimized WebP images under assets/slides/<slug>/, writes a
frontmatter-equipped Markdown entry in content/posts/<slug>.md, and rebuilds
content/posts/index.json & js/posts-bundle.js.

Usage:
  python3 scripts/import-slides.py \
    --input /path/to/My_Deck.pptx \
    --title "My Slide Deck Title" \
    --domain "Tech & AI" \
    --notebook "Vibe Coding in Audio" \
    --tags "vibe-coding,audio-software,slides" \
    --summary "Short description shown on the deck card."
"""

import argparse
import io
import os
import re
import shutil
import struct
import subprocess
import sys
import zipfile
from datetime import date
from PIL import Image

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def slugify(text: str) -> str:
    s = re.sub(r"['\"’“”]", "", text.lower())
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:72].rstrip("-") or "slide-deck"


def yaml_quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def detect_m4a_duration(path: str) -> str:
    try:
        data = open(path, "rb").read()
        idx = data.find(b"mvhd")
        if idx == -1:
            return ""
        ver = data[idx + 4]
        if ver == 1:
            timescale, dur = struct.unpack(">IQ", data[idx + 20 : idx + 32])
        else:
            timescale, dur = struct.unpack(">II", data[idx + 16 : idx + 24])
        if timescale <= 0:
            return ""
        m, s = divmod(int(round(dur / timescale)), 60)
        return f"{m}:{s:02d}"
    except Exception:
        return ""


def main() -> None:
    parser = argparse.ArgumentParser(description="Import a PPTX slide deck (and optional companion audio) into briantervo.com")
    parser.add_argument("--input", required=True, help="Path to .pptx file")
    parser.add_argument("--title", required=True, help="Deck title")
    parser.add_argument("--slug", default="", help="Optional custom slug")
    parser.add_argument("--domain", default="Tech & AI", help="Music | Tech & AI | Music Gear")
    parser.add_argument("--notebook", default="", help="Notebook or series name")
    parser.add_argument("--tags", default="slides", help="Comma-separated tags")
    parser.add_argument("--summary", default="", help="Short card summary")
    parser.add_argument("--audio", default="", help="Optional path to companion .m4a or .mp3 audio file")
    parser.add_argument("--audio-title", default="", help="Optional label for companion audio track")
    parser.add_argument("--duration", default="", help="Optional audio duration override (e.g. 20:02)")
    parser.add_argument("--order", type=int, default=1, help="Sort order within same date")
    parser.add_argument("--date", default=date.today().isoformat(), help="YYYY-MM-DD")
    parser.add_argument("--max-width", type=int, default=1600, help="Max slide width in px")
    parser.add_argument("--quality", type=int, default=86, help="WebP quality (1-100)")
    parser.add_argument("--no-build", action="store_true", help="Skip running build-posts.mjs")
    args = parser.parse_args()

    slug = args.slug or slugify(args.title)
    rel_slides_dir = f"assets/slides/{slug}"
    out_slides_dir = os.path.join(ROOT_DIR, rel_slides_dir)
    os.makedirs(out_slides_dir, exist_ok=True)

    with zipfile.ZipFile(args.input) as z:
        names = set(z.namelist())
        slide_xmls = sorted(
            [n for n in names if re.match(r"ppt/slides/slide\d+\.xml$", n)],
            key=lambda x: int(re.search(r"(\d+)", x).group(1)),
        )
        if not slide_xmls:
            sys.exit("Error: No slides found in PPTX.")

        count = 0
        for sxml in slide_xmls:
            rels_path = sxml.replace("ppt/slides/", "ppt/slides/_rels/") + ".rels"
            if rels_path not in names:
                continue
            rels = z.read(rels_path).decode("utf-8", errors="replace")
            m = re.search(r'Target="\.\./media/([^"]+)"', rels)
            if not m:
                continue
            media_path = "ppt/media/" + m.group(1)
            im = Image.open(io.BytesIO(z.read(media_path))).convert("RGB")
            if im.width > args.max_width:
                im = im.resize(
                    (args.max_width, round(im.height * args.max_width / im.width)),
                    Image.Resampling.LANCZOS,
                )
            count += 1
            out_file = os.path.join(out_slides_dir, f"slide-{count:02d}.webp")
            im.save(out_file, "WEBP", quality=args.quality, method=4)

    if count == 0:
        sys.exit("Error: No rasterized slide images found inside PPTX.")

    rel_audio_url = ""
    duration = args.duration
    if args.audio:
        ext = os.path.splitext(args.audio)[1].lower() or ".m4a"
        audio_dir = os.path.join(ROOT_DIR, "assets", "audio", "research")
        os.makedirs(audio_dir, exist_ok=True)
        rel_audio_url = f"assets/audio/research/{slug}{ext}"
        shutil.copy2(args.audio, os.path.join(ROOT_DIR, rel_audio_url))
        if not duration and ext == ".m4a":
            duration = detect_m4a_duration(args.audio)

    tags = [t.strip().lower() for t in args.tags.split(",") if t.strip()]
    summary = args.summary or f"{count}-slide visual presentation: {args.title}."
    post_path = os.path.join(ROOT_DIR, "content", "posts", f"{slug}.md")

    fm_lines = [
        "---",
        f"title: {yaml_quote(args.title)}",
        f"slug: {yaml_quote(slug)}",
        f"date: {yaml_quote(args.date)}",
        f"domain: {yaml_quote(args.domain)}",
        'format: "slides"',
        f"notebook: {yaml_quote(args.notebook)}",
        f"category: {yaml_quote(args.domain)}",
        f"tags: [{', '.join(yaml_quote(t) for t in tags)}]",
        f"summary: {yaml_quote(summary)}",
        f"slidesDir: {yaml_quote(rel_slides_dir)}",
        f"slideCount: {count}",
        'slideExt: "webp"',
    ]
    if rel_audio_url:
        fm_lines.append(f"mediaUrl: {yaml_quote(rel_audio_url)}")
        if args.audio_title:
            fm_lines.append(f"audioTitle: {yaml_quote(args.audio_title)}")
        if duration:
            fm_lines.append(f"duration: {yaml_quote(duration)}")
    fm_lines.extend([
        f"order: {args.order}",
        'author: "Brian Tervo"',
        "---",
        "",
        "## About This Deck",
        "",
        "Use the **Prev / Next** controls, slide number strip, or your keyboard arrow keys to step through the slides, or click **Fullscreen** to present."
        + (" Press play on the companion audio bar to listen while browsing the slides." if rel_audio_url else ""),
        "",
    ])

    with open(post_path, "w", encoding="utf-8") as f:
        f.write("\n".join(fm_lines))

    print(f"Imported {count} slides -> {rel_slides_dir}/ & content/posts/{slug}.md" + (f" (+ audio {rel_audio_url}, {duration})" if rel_audio_url else ""))
    if not args.no_build:
        subprocess.run(["node", os.path.join(ROOT_DIR, "scripts", "build-posts.mjs")], check=True)


if __name__ == "__main__":
    main()
