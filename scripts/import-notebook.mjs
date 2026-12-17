#!/usr/bin/env node
/**
 * Gemini NotebookLM Markdown / ZIP Importer for briantervo.com
 *
 * Converts NotebookLM exported Markdown articles (supporting both `[cite: N]`
 * and bare numeric `[N]` / `[N, M]` inline citations plus trailing `----`
 * reference lists and `$$ ... $$` notation blocks) into frontmatter-equipped
 * blog posts in `content/posts/` with every citation and source entry linked.
 *
 * Usage:
 *   node scripts/import-notebook.mjs \
 *     --input /path/to/export.zip \
 *     --notebook "Buffalo Saxophone Legends" \
 *     --category "Music & Jazz" \
 *     --tags "buffalo-jazz,saxophone" \
 *     --date "2026-12-16"
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const postsDir = path.join(rootDir, "content", "posts");

function parseArgs(argv) {
  const args = {
    input: "",
    notebook: "",
    domain: "Music",
    format: "article",
    category: "Music & Jazz",
    tags: [],
    date: new Date().toISOString().slice(0, 10),
    author: "Brian Tervo",
    audio: "",
    audioTitle: "",
    duration: "",
    build: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--input" && argv[i + 1]) args.input = argv[++i];
    else if (a === "--notebook" && argv[i + 1]) args.notebook = argv[++i];
    else if (a === "--domain" && argv[i + 1]) args.domain = argv[++i];
    else if (a === "--format" && argv[i + 1]) args.format = argv[++i];
    else if (a === "--category" && argv[i + 1]) args.category = argv[++i];
    else if (a === "--tags" && argv[i + 1]) {
      args.tags = argv[++i]
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
    } else if (a === "--date" && argv[i + 1]) args.date = argv[++i];
    else if (a === "--author" && argv[i + 1]) args.author = argv[++i];
    else if (a === "--audio" && argv[i + 1]) args.audio = argv[++i];
    else if (a === "--audio-title" && argv[i + 1]) args.audioTitle = argv[++i];
    else if (a === "--duration" && argv[i + 1]) args.duration = argv[++i];
    else if (a === "--no-build") args.build = false;
  }
  return args;
}

function cleanEmDashes(str, isTitle = false) {
  let out = String(str || "").replace(/&mdash;/gi, "\u2014");
  if (isTitle) {
    out = out.replace(/\s*\u2014\s*/g, " - ");
  } else {
    out = out.replace(/\s+\u2014\s+/g, " - ");
    out = out.replace(/\u2014/g, ", ");
  }
  return out;
}

function encodeMarkdownUrl(rawUrl) {
  return rawUrl
    .trim()
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\[/g, "%5B")
    .replace(/\]/g, "%5D")
    .replace(/\s+/g, "%20");
}

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['"’“”]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/, "");
}

function yamlQuote(str) {
  return `"${String(str || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function parseReferences(refsBlock) {
  const refs = [];
  const lines = refsBlock
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const match = line.match(/^(.*?),\s*(https?:\/\/\S+)\s*$/);
    if (match) {
      let title = cleanEmDashes(match[1].trim(), true)
        .replace(/\[/g, "(")
        .replace(/\]/g, ")")
        .replace(/\|/g, "-");
      const url = encodeMarkdownUrl(match[2]);
      if (!title) title = url;
      refs.push({ title, url });
    } else {
      refs.push({ title: cleanEmDashes(line, true), url: "" });
    }
  }
  return refs;
}

function formatLatexToUnicode(latex) {
  let s = String(latex || "").trim();
  // Unwrap \text{...} repeatedly
  for (let pass = 0; pass < 4; pass++) {
    s = s.replace(/\\text\{([^{}]*)\}/g, "$1");
    s = s.replace(/\\mathrm\{([^{}]*)\}/g, "$1");
    s = s.replace(/\\mathbf\{([^{}]*)\}/g, "$1");
  }
  s = s
    .replace(/\\xrightarrow\{([^{}]*)\}/g, " --($1)--> ")
    .replace(/\\rightarrow|\\to\b/g, " -> ")
    .replace(/\\leftarrow/g, " <- ")
    .replace(/\\leftrightarrow/g, " <-> ")
    .replace(/\\propto/g, " ∝ ")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1) / ($2)")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\flat/g, "♭")
    .replace(/\\sharp/g, "♯")
    .replace(/\\natural/g, "♮")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\pm/g, "±")
    .replace(/\\approx/g, "≈")
    .replace(/\\neq/g, "≠")
    .replace(/\\leq/g, "≤")
    .replace(/\\geq/g, "≥")
    .replace(/\\\{/g, "{")
    .replace(/\\\}/g, "}")
    .replace(/``/g, '"')
    .replace(/''/g, '"')
    .replace(/\^\{([^{}]*)\}/g, "$1")
    .replace(/\^([A-Za-z0-9]+)/g, "$1")
    .replace(/_\{([^{}]*)\}/g, "$1")
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\\\\/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  return s;
}

function isLikelyHeading(line) {
  const t = line.trim();
  if (!t) return false;
  if (t.length > 130) return false;
  if (/^[-*_]{5,}$/.test(t)) return false;
  if (/^[|>#*+-]/.test(t)) return false;
  if (/^\$\$/.test(t)) return false;
  if (/\[cite:/i.test(t)) return false;
  if (/(?<!\^)\[\d+(?:\s*,\s*\d+)*\](?!\()/.test(t)) return false;
  if (/[.?!;,]$/.test(t)) return false;
  // Numbered section headings like "1. Executive Summary" or "2. Theoretical Innovations..."
  if (/^\d+\.\s+[A-Z]/.test(t) && t.length <= 95) return true;
  if (/^\d+\.\s/.test(t)) return false;
  if (!/^[A-Za-z0-9"“'(]/.test(t)) return false;
  return true;
}

function deriveTags(title, baseTags) {
  const set = new Set(baseTags);
  const lower = title.toLowerCase();

  const knownTopics = [
    ["jack lis", "jack-lis"],
    ["sam falzone", "sam-falzone"],
    ["elvin", "shep-shepherd"],
    ["mike migliore", "mike-migliore"],
    ["john sedola", "john-sedola"],
    ["grover washington", "grover-washington-jr"],
    ["bobby militello", "bobby-militello"],
    ["gary keller", "gary-keller"],
    ["dave schiavone", "dave-schiavone"],
    ["don menza", "don-menza"],
    ["wayne shorter", "wayne-shorter"],
    ["joshua redman", "joshua-redman"],
    ["weather report", "weather-report"],
    ["john coltrane", "john-coltrane"],
    ["miles davis", "miles-davis"],
    ["charlie parker", "charlie-parker"],
    ["jaco pastorius", "jaco-pastorius"],
    ["louis armstrong", "louis-armstrong"],
    ["quincy", "quincy-jones"],
    ["prestige", "prestige-sessions"],
    ["montreux", "live-recording"],
    ["bebop", "bebop"],
    ["modal", "modal-jazz"],
    ["no quarter", "page-and-plant"],
    ["encomium", "tribute-album"],
    ["song remains the same", "live-film"],
    ["coda", "archival"],
    ["in through the out door", "studio-production"],
    ["presence", "studio-production"],
    ["physical graffiti", "studio-production"],
    ["houses of the holy", "studio-production"],
    ["led zeppelin iv", "studio-production"],
    ["led zeppelin iii", "acoustic-folk"],
    ["led zeppelin ii", "heavy-rock"],
    ["led zeppelin i", "debut-album"],
    ["pedagog", "pedagogy"],
    ["archival", "archival-research"],
    ["improv", "improvisation"],
    ["swing and soul", "jazz-history"],
    ["evolution and cultural impact", "jazz-history"],
    ["vibe coding", "vibe-coding"],
    ["audio software", "audio-software"],
    ["intuitive systems", "ai-engineering"],
    ["launchpad", "novation-launchpad"],
    ["ableton", "ableton-live"],
    ["modx7", "yamaha-modx7"],
    ["tascam", "tascam-us-16x08"],
    ["synthesis", "synthesizers"],
    ["audio interface", "audio-interface"],
  ];

  for (const [needle, tag] of knownTopics) {
    if (lower.includes(needle)) set.add(tag);
  }
  return Array.from(set).slice(0, 5);
}

function convertArticle(rawText, options) {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();

  // Split on the LAST horizontal rule divider (at least 20 dashes)
  const dividerMatches = [...normalized.matchAll(/\n-{20,}\n/g)];
  let bodyRaw = normalized;
  let refsRaw = "";
  if (dividerMatches.length > 0) {
    const last = dividerMatches[dividerMatches.length - 1];
    bodyRaw = normalized.slice(0, last.index).trim();
    refsRaw = normalized.slice(last.index + last[0].length).trim();
  }

  const refs = parseReferences(refsRaw);

  const linkNums = (numsStr) => {
    const nums = numsStr
      .split(",")
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= refs.length);
    if (!nums.length) return null;
    return nums
      .map((n) => {
        const ref = refs[n - 1];
        if (ref && ref.url) {
          return `[^${n}](${ref.url})`;
        }
        return `[${n}]`;
      })
      .join("");
  };

  const replaceCitations = (str) => {
    // 1. Explicit [cite: 1, 2] markers
    let out = str.replace(/\s*\[cite:\s*([\d,\s]+)\]/g, (full, numsStr) => {
      return linkNums(numsStr) ?? full;
    });

    // 2. Bare numeric [1] or [1, 6, 7] markers where every number maps to a valid ref (1..refs.length)
    if (refs.length > 0) {
      out = out.replace(/(?<!\^)\s*\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g, (full, numsStr) => {
        const parts = numsStr.split(",").map((s) => Number(s.trim()));
        if (!parts.length || parts.some((n) => !Number.isFinite(n) || n < 1 || n > refs.length)) {
          return full;
        }
        return linkNums(numsStr) ?? full;
      });
    }
    return out;
  };

  const rawLines = bodyRaw.split("\n");
  let startIdx = 0;
  while (startIdx < rawLines.length && !rawLines[startIdx].trim()) startIdx++;
  let title = cleanEmDashes(rawLines[startIdx] || "Untitled Research Note", true).trim();
  title = title.replace(/^Deep Research Directive:\s*/i, "");
  const contentLines = rawLines.slice(startIdx + 1);

  const hasInternalDividers = contentLines.some((l) => /^-{20,}$/.test(l.trim()));
  const outBlocks = [];
  let seenH2SinceDivider = false;
  let prevWasH2 = false;
  let firstProsePara = "";

  let i = 0;
  while (i < contentLines.length) {
    const rawLine = contentLines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^-{10,}$/.test(trimmed)) {
      seenH2SinceDivider = false;
      prevWasH2 = false;
      i++;
      continue;
    }

    // Display math block: $$ ... $$ (single-line or multi-line)
    if (trimmed.startsWith("$$")) {
      let mathRaw = "";
      if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        mathRaw = trimmed.slice(2, -2).trim();
        i++;
      } else {
        const mLines = [];
        const rest = trimmed.slice(2).trim();
        if (rest) mLines.push(rest);
        i++;
        while (i < contentLines.length && !contentLines[i].trim().endsWith("$$")) {
          mLines.push(contentLines[i].trim());
          i++;
        }
        if (i < contentLines.length) {
          const endPart = contentLines[i].trim().slice(0, -2).trim();
          if (endPart) mLines.push(endPart);
          i++;
        }
        mathRaw = mLines.join("\n");
      }
      const pretty = cleanEmDashes(formatLatexToUnicode(mathRaw));
      if (pretty) {
        outBlocks.push("```notation\n" + pretty + "\n```");
      }
      prevWasH2 = false;
      continue;
    }

    // Fenced code block (preserve ASCII diagrams verbatim; lift citations to caption below)
    if (trimmed.startsWith("```")) {
      const codeLines = [trimmed];
      const liftedCiteNums = [];
      i++;
      while (i < contentLines.length && !contentLines[i].trim().startsWith("```")) {
        const line = cleanEmDashes(contentLines[i]);
        const stripped = line.replace(/\s*\[cite:\s*([\d,\s]+)\]/g, (_, numsStr) => {
          numsStr
            .split(",")
            .map((n) => Number(n.trim()))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= refs.length)
            .forEach((n) => {
              if (!liftedCiteNums.includes(n)) liftedCiteNums.push(n);
            });
          return "";
        });
        if (stripped.trim() || !/\[cite:/i.test(line)) {
          codeLines.push(stripped);
        }
        i++;
      }
      if (i < contentLines.length && contentLines[i].trim().startsWith("```")) {
        codeLines.push("```");
        i++;
      }
      outBlocks.push(codeLines.join("\n"));
      if (liftedCiteNums.length) {
        const citeLinks = liftedCiteNums
          .map((n) => (refs[n - 1] && refs[n - 1].url ? `[^${n}](${refs[n - 1].url})` : `[${n}]`))
          .join("");
        outBlocks.push(`*Diagram sources:* ${citeLinks}`);
      }
      prevWasH2 = false;
      continue;
    }

    const cleanInlineLatex = (str) =>
      str.replace(/\$([^$\n]{1,260})\$/g, (full, inner) => {
        if (!/[\\^_]/.test(inner)) return full;
        return formatLatexToUnicode(inner);
      });

    // Markdown table block
    if (trimmed.startsWith("|")) {
      const tableLines = [];
      while (i < contentLines.length && contentLines[i].trim().startsWith("|")) {
        const cleanedRow = cleanInlineLatex(replaceCitations(cleanEmDashes(contentLines[i].trim())));
        tableLines.push(cleanedRow);
        i++;
      }
      outBlocks.push(tableLines.join("\n"));
      prevWasH2 = false;
      continue;
    }

    // Heading detection
    if (isLikelyHeading(trimmed)) {
      const cleanHeading = cleanEmDashes(trimmed, true);
      let level = 2;
      if (/^(1\.\s+)?executive summary$/i.test(cleanHeading)) {
        level = 2;
        seenH2SinceDivider = true;
      } else if (prevWasH2) {
        level = 3;
      } else if (hasInternalDividers && seenH2SinceDivider) {
        level = 3;
      } else {
        level = 2;
        seenH2SinceDivider = true;
      }
      outBlocks.push(`${"#".repeat(level)} ${cleanHeading}`);
      prevWasH2 = level === 2;
      i++;
      continue;
    }

    // Regular paragraph or list item (also clean inline $...$ LaTeX if present)
    let cleaned = cleanInlineLatex(replaceCitations(cleanEmDashes(trimmed)));
    if (!firstProsePara && cleaned.length > 40) {
      firstProsePara = cleaned
        .replace(/\[\^\d+\]\([^)]+\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[*_`]/g, "")
        .replace(/\s+/g, " ")
        .trim();
    }
    outBlocks.push(cleaned);
    prevWasH2 = false;
    i++;
  }

  // Append Sources & Citations section
  if (refs.length > 0) {
    const sourceLines = refs.map((ref, idx) => {
      const num = idx + 1;
      if (ref.url) {
        return `${num}. [${ref.title}](${ref.url})`;
      }
      return `${num}. ${ref.title}`;
    });
    outBlocks.push(`## Sources & Citations\n\n${sourceLines.join("\n")}`);
  }

  const summary =
    firstProsePara.length > 210
      ? `${firstProsePara.slice(0, 207).replace(/\s+\S*$/, "").trim()}...`
      : firstProsePara;

  const slug = slugify(title);
  const tags = deriveTags(title, options.tags);
  const bodyMd = outBlocks.join("\n\n").trim();

  const frontmatter = [
    "---",
    `title: ${yamlQuote(title)}`,
    `slug: ${yamlQuote(slug)}`,
    `date: ${yamlQuote(options.date)}`,
    `domain: ${yamlQuote(options.domain)}`,
    `format: ${yamlQuote(options.format)}`,
    `notebook: ${yamlQuote(options.notebook)}`,
    `category: ${yamlQuote(options.category)}`,
    `tags: [${tags.map((t) => yamlQuote(t)).join(", ")}]`,
    `summary: ${yamlQuote(summary)}`,
    ...(options.mediaUrl ? [`mediaUrl: ${yamlQuote(options.mediaUrl)}`] : []),
    ...(options.audioTitle ? [`audioTitle: ${yamlQuote(options.audioTitle)}`] : []),
    ...(options.duration ? [`duration: ${yamlQuote(options.duration)}`] : []),
    `sourceCount: ${refs.length}`,
    `order: ${options.order}`,
    `author: ${yamlQuote(options.author)}`,
    "---",
    "",
  ].join("\n");

  return {
    slug,
    title,
    sourceCount: refs.length,
    markdown: `${frontmatter}${bodyMd}\n`,
  };
}

function readM4aDuration(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    const idx = buf.indexOf(Buffer.from("mvhd"));
    if (idx === -1) return "";
    const version = buf[idx + 4];
    let timescale = 0;
    let duration = 0;
    if (version === 0) {
      timescale = buf.readUInt32BE(idx + 16);
      duration = buf.readUInt32BE(idx + 20);
    } else {
      timescale = buf.readUInt32BE(idx + 24);
      duration = Number(buf.readBigUInt64BE(idx + 28));
    }
    if (!timescale || !duration) return "";
    const secs = Math.round(duration / timescale);
    return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  } catch (_) {
    return "";
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.notebook) {
    console.error(
      'Usage: node scripts/import-notebook.mjs --input <zip-or-dir-or-md> --notebook "Notebook Name" [--domain "Music"] [--format "article"] [--audio /path/to/clip.m4a] [--audio-title "Title"] [--category "Music & Jazz"] [--tags "tag1,tag2"] [--date YYYY-MM-DD]'
    );
    process.exit(1);
  }

  let sourcePath = path.resolve(args.input);
  let tempDir = null;
  let mdFullPaths = [];

  const stat = fs.statSync(sourcePath);
  if (stat.isFile() && sourcePath.toLowerCase().endsWith(".zip")) {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "bt-notebook-"));
    execFileSync("unzip", ["-o", "-q", sourcePath, "-d", tempDir]);
    mdFullPaths = fs
      .readdirSync(tempDir)
      .filter((f) => f.toLowerCase().endsWith(".md"))
      .sort()
      .map((f) => path.join(tempDir, f));
  } else if (stat.isFile() && sourcePath.toLowerCase().endsWith(".md")) {
    mdFullPaths = [sourcePath];
  } else if (stat.isDirectory()) {
    mdFullPaths = fs
      .readdirSync(sourcePath)
      .filter((f) => f.toLowerCase().endsWith(".md"))
      .sort()
      .map((f) => path.join(sourcePath, f));
  }

  if (!mdFullPaths.length) {
    console.error(`No .md files found in ${sourcePath}`);
    process.exit(1);
  }

  let mediaUrl = "";
  let audioTitle = args.audioTitle || "";
  let duration = args.duration || "";
  if (args.audio) {
    const audioSrc = path.resolve(args.audio);
    const ext = path.extname(audioSrc).toLowerCase() || ".m4a";
    const baseName = path.basename(audioSrc, ext);
    const audioSlug = slugify(baseName) || "audio-overview";
    const audioDir = path.join(rootDir, "assets", "audio", "research");
    fs.mkdirSync(audioDir, { recursive: true });
    const audioDest = path.join(audioDir, `${audioSlug}${ext}`);
    fs.copyFileSync(audioSrc, audioDest);
    mediaUrl = `assets/audio/research/${audioSlug}${ext}`;
    if (!audioTitle) audioTitle = baseName.replace(/[_-]+/g, " ").trim();
    if (!duration && ext === ".m4a") duration = readM4aDuration(audioDest);
  }

  fs.mkdirSync(postsDir, { recursive: true });

  let totalSources = 0;
  mdFullPaths.forEach((fullPath, idx) => {
    const raw = fs.readFileSync(fullPath, "utf8");
    const attachAudio = Boolean(mediaUrl && mdFullPaths.length === 1);
    const result = convertArticle(raw, {
      notebook: args.notebook,
      domain: args.domain,
      format: args.format,
      category: args.category,
      tags: args.tags,
      date: args.date,
      author: args.author,
      mediaUrl: attachAudio ? mediaUrl : "",
      audioTitle: attachAudio ? audioTitle : "",
      duration: attachAudio ? duration : "",
      order: idx + 1,
    });
    const outPath = path.join(postsDir, `${result.slug}.md`);
    fs.writeFileSync(outPath, result.markdown, "utf8");
    totalSources += result.sourceCount;
    console.log(
      `Imported [${String(idx + 1).padStart(2, "0")}] ${result.slug}.md (${result.sourceCount} linked sources)`
    );
  });

  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  console.log(
    `\nImported ${mdFullPaths.length} articles from notebook "${args.notebook}" (${totalSources} total linked sources).`
  );

  if (args.build) {
    execFileSync("node", [path.join(__dirname, "build-posts.mjs")], { stdio: "inherit" });
  }
}

main();
