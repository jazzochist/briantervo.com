#!/usr/bin/env node
/**
 * Zero-dependency blog index builder for briantervo.com.
 *
 * Scans content/posts/*.md, parses YAML-style frontmatter, auto-calculates
 * reading time if omitted, and writes:
 *   1. content/posts/index.json   (canonical JSON manifest)
 *   2. js/posts-bundle.js         (inline fallback so local file:// & instant boot work)
 *
 * Usage:
 *   node scripts/build-posts.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const postsDir = path.join(rootDir, "content", "posts");
const indexOut = path.join(postsDir, "index.json");
const bundleOut = path.join(rootDir, "js", "posts-bundle.js");

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: raw.trim() };
  }
  const metaBlock = match[1];
  const body = match[2].trim();
  const meta = {};

  for (const line of metaBlock.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let value = trimmed.slice(colonIdx + 1).trim();

    if (value.startsWith("[") && value.endsWith("]")) {
      value = value
        .slice(1, -1)
        .split(",")
        .map((item) => item.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else if (value === "true") {
      value = true;
    } else if (value === "false") {
      value = false;
    } else if (/^\d+$/.test(value)) {
      value = Number(value);
    } else {
      const quoted = (value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"));
      if (quoted) value = value.slice(1, -1);
      value = value.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    meta[key] = value;
  }

  return { meta, body };
}

function estimateReadTime(markdown) {
  const words = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\[\^\d+\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_`|\-\[\]()]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const mins = Math.max(1, Math.round(words / 210));
  return `${mins} min read`;
}

function extractExcerpt(markdown) {
  const paragraphs = markdown
    .split(/\r?\n\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith("#") && !p.startsWith(">") && !p.startsWith("```") && !p.startsWith("|"));
  const first = (paragraphs[0] || "")
    .replace(/\[\^\d+\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return first.length > 200 ? `${first.slice(0, 197).trim()}...` : first;
}

const files = fs
  .readdirSync(postsDir)
  .filter((f) => f.endsWith(".md"))
  .sort();

const posts = files.map((file) => {
  const raw = fs.readFileSync(path.join(postsDir, file), "utf8");
  const { meta, body } = parseFrontmatter(raw);
  const defaultSlug = file.replace(/\.md$/, "");
  const slug = meta.slug || defaultSlug;
  const inferDomain = () => {
    if (meta.domain) return meta.domain;
    const cat = String(meta.category || "").toLowerCase();
    if (cat.includes("gear") || cat.includes("equipment")) return "More Ideas";
    if (cat.includes("ai") || cat.includes("tech") || cat.includes("tutorial")) return "Tech & AI";
    return "Music";
  };

  const slideCount = Number.isFinite(Number(meta.slideCount)) ? Number(meta.slideCount) : 0;
  const slidesDir = meta.slidesDir || "";
  const slideExt = meta.slideExt || "webp";
  const slides =
    slidesDir && slideCount > 0
      ? Array.from(
          { length: slideCount },
          (_, i) => `${slidesDir.replace(/\/$/, "")}/slide-${String(i + 1).padStart(2, "0")}.${slideExt}`
        )
      : [];

  return {
    slug,
    title: meta.title || defaultSlug.replace(/-/g, " "),
    date: meta.date || new Date().toISOString().slice(0, 10),
    domain: inferDomain(),
    format: String(meta.format || "article").toLowerCase(),
    notebook: meta.notebook || "",
    category: meta.category || "Music & Jazz",
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    summary: meta.summary || extractExcerpt(body),
    readTime: meta.readTime || estimateReadTime(body),
    duration: meta.duration || "",
    slideCount,
    slides,
    embedUrl: meta.embedUrl || "",
    mediaUrl: meta.mediaUrl || "",
    audioTitle: meta.audioTitle || "",
    sourceCount: Number.isFinite(Number(meta.sourceCount)) ? Number(meta.sourceCount) : 0,
    order: Number.isFinite(Number(meta.order)) ? Number(meta.order) : 999,
    featured: Boolean(meta.featured),
    author: meta.author || "Brian Tervo",
    file: `content/posts/${file}`,
    body,
  };
});

posts.sort((a, b) => {
  const dateCmp = (b.date || "").localeCompare(a.date || "");
  if (dateCmp !== 0) return dateCmp;
  return (a.order ?? 999) - (b.order ?? 999);
});

// index.json contains metadata + file reference (lightweight)
const manifest = posts.map(({ body, ...meta }) => meta);
fs.writeFileSync(indexOut, JSON.stringify(manifest, null, 2) + "\n", "utf8");

// js/posts-bundle.js provides lightweight metadata synchronously for instant boot;
// individual article markdown files are fetched on demand and cached in memory.
const bundleSrc = `// Auto-generated by scripts/build-posts.mjs. Do not edit manually.\nwindow.BT_INITIAL_POSTS = ${JSON.stringify(manifest, null, 2)};\n`;
fs.writeFileSync(bundleOut, bundleSrc, "utf8");

console.log(`Built ${posts.length} posts -> content/posts/index.json & js/posts-bundle.js (${Math.round(Buffer.byteLength(bundleSrc) / 1024)} KB)`);
