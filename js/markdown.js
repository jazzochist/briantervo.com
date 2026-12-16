/**
 * Lightweight, safe, zero-dependency Markdown renderer for Research & Field Notes.
 * Supports: headings (with slug IDs + TOC extraction), fenced code blocks with
 * copy buttons, tables, blockquotes, ordered/unordered lists, inline formatting,
 * links, and horizontal rules.
 */

(function () {
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function slugify(text) {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 64);
  }

  function formatInline(raw) {
    // Protect inline code spans first
    const codeTokens = [];
    let text = raw.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${escapeHtml(code)}</code>`);
      return `@@CODE_${idx}@@`;
    });

    text = escapeHtml(text);

    // Superscript inline citations: [^11](https://...)
    text = text.replace(/\[\^(\d+)\]\((https?:\/\/[^\s)]+)\)/g, (_, num, url) => {
      return `<sup class="cite-sup"><a href="${url}" class="cite-link" target="_blank" rel="noopener noreferrer" title="Open cited source [${num}]">[${num}]</a></sup>`;
    });

    // Links: [label](url)
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_, label, url) => {
      return `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline;text-underline-offset:3px;">${label}</a>`;
    });

    // Bold & Italic
    text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\*([^*]+)\*/g, "<em>$1</em>");

    // Restore code spans
    text = text.replace(/@@CODE_(\d+)@@/g, (_, idx) => codeTokens[Number(idx)]);
    return text;
  }

  function renderTable(lines) {
    const parseRow = (line) =>
      line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => formatInline(cell.trim()));

    const headers = parseRow(lines[0]);
    const bodyRows = lines.slice(2).map(parseRow);

    const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>`;
    const tbody = `<tbody>${bodyRows
      .map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join("")}</tr>`)
      .join("")}</tbody>`;
    return `<div class="table-wrap"><table>${thead}${tbody}</table></div>`;
  }

  function renderMarkdown(md) {
    const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    const html = [];
    const toc = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (/^```/.test(line.trim())) {
        const lang = line.trim().slice(3).trim() || "text";
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // skip closing fence
        const codeText = codeLines.join("\n");
        html.push(
          `<div class="code-block-wrap">
            <div class="code-block-head">
              <span>${escapeHtml(lang)}</span>
              <button type="button" class="code-copy-btn" data-copy-code>Copy</button>
            </div>
            <pre><code>${escapeHtml(codeText)}</code></pre>
          </div>`
        );
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^([-*_])\1{2,}$/.test(line.trim())) {
        html.push(`<hr style="border:none;border-top:1px solid var(--border);margin:2em 0;">`);
        i++;
        continue;
      }

      // Headings
      const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.min(4, Math.max(2, headingMatch[1].length));
        const rawText = headingMatch[2].trim();
        const id = `sec-${slugify(rawText)}`;
        if (level === 2 || level === 3) {
          toc.push({ level, id, text: rawText.replace(/[*_`]/g, "") });
        }
        html.push(`<h${level} id="${id}">${formatInline(rawText)}</h${level}>`);
        i++;
        continue;
      }

      // Markdown table
      if (
        line.trim().startsWith("|") &&
        i + 1 < lines.length &&
        /^\|?[\s:-]+\|/.test(lines[i + 1].trim())
      ) {
        const tableLines = [line, lines[i + 1]];
        i += 2;
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          tableLines.push(lines[i]);
          i++;
        }
        html.push(renderTable(tableLines));
        continue;
      }

      // Blockquote
      if (line.trim().startsWith(">")) {
        const quoteLines = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        html.push(`<blockquote><p>${formatInline(quoteLines.join(" "))}</p></blockquote>`);
        continue;
      }

      // Unordered list
      if (/^[-*+]\s+/.test(line.trim())) {
        const items = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          items.push(`<li>${formatInline(lines[i].trim().replace(/^[-*+]\s+/, ""))}</li>`);
          i++;
        }
        html.push(`<ul>${items.join("")}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(line.trim())) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(`<li>${formatInline(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`);
          i++;
        }
        html.push(`<ol>${items.join("")}</ol>`);
        continue;
      }

      // Paragraph
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4}\s|```|>|[-*+]\s|\d+\.\s|\|)/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      html.push(`<p>${formatInline(paraLines.join(" "))}</p>`);
    }

    return { html: html.join("\n"), toc };
  }

  function estimateReadTime(md) {
    const words = String(md || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/\[\^\d+\]\([^)]+\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return `${Math.max(1, Math.round(words / 210))} min read`;
  }

  window.BT_MARKDOWN = { renderMarkdown, estimateReadTime, slugify, escapeHtml };
})();
