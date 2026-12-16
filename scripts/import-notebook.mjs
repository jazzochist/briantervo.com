#!/usr/bin/env node
/**
 * Gemini NotebookLM Markdown / ZIP Importer for briantervo.com
 *
 * Converts NotebookLM exported Markdown articles (with inline `[cite: N]` markers
 * and a trailing `----` reference list) into frontmatter-equipped blog posts in
 * `content/posts/` with every inline citation and source entry linked.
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
    category: "Music & Jazz",
    tags: [],
    date: new Date().toISOString().slice(0, 10),
    author: "Brian Tervo",
    build: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--input" && argv[i + 1]) args.input = argv[++i];
    else if (a === "--notebook" && argv[i + 1]) args.notebook = argv[++i];
    else if (a === "--category" && argv[i + 1]) args.category = argv[++i];
    else if (a === "--tags" && argv[i + 1]) {
      args.tags = argv[++i]
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
    } else if (a === "--date" && argv[i + 1]) args.date = argv[++i];
    else if (a === "--author" && argv[i + 1]) args.author = argv[++i];
    else if (a === "--no-build") args.build = false;
  }
  return args;
}

function cleanEmDashes(str, isTitle = false) {
  let out = String(str || "").replace(/&mdash;/gi, "—");
  if (isTitle) {
    out = out.replace(/\s*—\s*/g, " - ");
  } else {
    out = out.replace(/\s+—\s+/g, " - ");
    out = out.replace(/—/g, ", ");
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

function isLikelyHeading(line) {
  const t = line.trim();
  if (!t) return false;
  if (t.length > 125) return false;
  if (/^[-*_]{5,}$/.test(t)) return false;
  if (/^[|>#*+-]/.test(t)) return false;
  if (/^\d+\.\s/.test(t)) return false;
  if (/\[cite:/i.test(t)) return false;
  if (/[.?!;,]$/.test(t)) return false;
  // Must start with a letter, quote, or digit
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
    ["pedagog", "pedagogy"],
    ["archival", "archival-research"],
    ["improv", "improvisation"],
    ["swing and soul", "jazz-history"],
    ["evolution and cultural impact", "jazz-history"],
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

  const replaceCitations = (str) => {
    return str.replace(/\s*\[cite:\s*([\d,\s]+)\]/g, (_, numsStr) => {
      const nums = numsStr
        .split(",")
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isFinite(n) && n >= 1);
      if (!nums.length) return "";
      return nums
        .map((n) => {
          const ref = refs[n - 1];
          if (ref && ref.url) {
            return `[^${n}](${ref.url})`;
          }
          return `[${n}]`;
        })
        .join("");
    });
  };

  const rawLines = bodyRaw.split("\n");
  // First non-empty line is title
  let startIdx = 0;
  while (startIdx < rawLines.length && !rawLines[startIdx].trim()) startIdx++;
  const title = cleanEmDashes(rawLines[startIdx] || "Untitled Research Note", true).trim();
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
            .filter((n) => Number.isFinite(n) && n >= 1)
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

    // Markdown table block
    if (trimmed.startsWith("|")) {
      const tableLines = [];
      while (i < contentLines.length && contentLines[i].trim().startsWith("|")) {
        const cleanedRow = replaceCitations(cleanEmDashes(contentLines[i].trim()));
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
      if (cleanHeading.toLowerCase() === "executive summary") {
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

    // Regular paragraph or list item
    const cleaned = replaceCitations(cleanEmDashes(trimmed));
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
    `notebook: ${yamlQuote(options.notebook)}`,
    `category: ${yamlQuote(options.category)}`,
    `tags: [${tags.map((t) => yamlQuote(t)).join(", ")}]`,
    `summary: ${yamlQuote(summary)}`,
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

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.notebook) {
    console.error(
      'Usage: node scripts/import-notebook.mjs --input <zip-or-dir> --notebook "Notebook Name" [--category "Music & Jazz"] [--tags "tag1,tag2"] [--date YYYY-MM-DD]'
    );
    process.exit(1);
  }

  let sourceDir = path.resolve(args.input);
  let tempDir = null;

  if (fs.statSync(sourceDir).isFile() && sourceDir.toLowerCase().endsWith(".zip")) {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "bt-notebook-"));
    execFileSync("unzip", ["-o", "-q", sourceDir, "-d", tempDir]);
    sourceDir = tempDir;
  }

  const mdFiles = fs
    .readdirSync(sourceDir)
    .filter((f) => f.toLowerCase().endsWith(".md"))
    .sort();

  if (!mdFiles.length) {
    console.error(`No .md files found in ${sourceDir}`);
    process.exit(1);
  }

  fs.mkdirSync(postsDir, { recursive: true });

  let totalSources = 0;
  mdFiles.forEach((file, idx) => {
    const raw = fs.readFileSync(path.join(sourceDir, file), "utf8");
    const result = convertArticle(raw, {
      notebook: args.notebook,
      category: args.category,
      tags: args.tags,
      date: args.date,
      author: args.author,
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
    `\nImported ${mdFiles.length} articles from notebook "${args.notebook}" (${totalSources} total linked sources).`
  );

  if (args.build) {
    execFileSync("node", [path.join(__dirname, "build-posts.mjs")], { stdio: "inherit" });
  }
}

main();
