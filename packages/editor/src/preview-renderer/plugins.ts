import type MarkdownIt from "markdown-it";
import type { CitationRenderer, CitationRequest } from "./render.ts";

/** Injected per-render by renderPreview; consumed by the citation rule. */
let citationRenderer: CitationRenderer | null = null;

export function setCitationRenderer(renderer: CitationRenderer | null): void {
  citationRenderer = renderer;
}

/**
 * Custom markdown-it plugin for pandoc extensions:
 * - Superscript  ^text^  →  <sup>text</sup>
 * - Subscript    ~text~  →  <sub>text</sub>
 * - Citation [@key]      →  <span class="citation">[@key]</span>
 * - Math $...$ / $$...$$  →  pass through as raw LaTeX (rendered by KaTeX in preview CSS)
 */
export function pandocPlugin(md: MarkdownIt): void {
  // ── Math: $$...$$ (display) and $...$ (inline) ──────────
  // Render as <span class="math inline">\(...\)</span> /
  // <div class="math display">\[...\]</div>
  md.inline.ruler.after("escape", "math_inline", (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x24 /* $ */) return false;
    // Display math $$
    if (state.src.charCodeAt(start + 1) === 0x24) {
      const end = state.src.indexOf("$$", start + 2);
      if (end === -1) return false;
      if (silent) { state.pos = end + 2; return true; }
      const content = state.src.slice(start + 2, end);
      const token = state.push("math_display", "div", 0);
      token.block = true;
      token.markup = "$$";
      token.content = content;
      token.attrSet("class", "math display");
      state.pos = end + 2;
      return true;
    }
    // Inline math $
    const end = state.src.indexOf("$", start + 1);
    if (end === -1) return false;
    // Skip escaped \$
    if (end > 0 && state.src.charCodeAt(end - 1) === 0x5c) return false;
    // Must not contain newlines
    if (state.src.slice(start + 1, end).includes("\n")) return false;
    if (silent) { state.pos = end + 1; return true; }
    const content = state.src.slice(start + 1, end);
    const token = state.push("math_inline", "span", 0);
    token.markup = "$";
    token.content = content;
    token.attrSet("class", "math inline");
    state.pos = end + 1;
    return true;
  });

  // Render math tokens
  md.renderer.rules.math_inline = (tokens, idx) => {
    const content = tokens[idx].content;
    return `<span class="math inline">\\(${escapeHtml(content)}\\)</span>`;
  };
  md.renderer.rules.math_display = (tokens, idx) => {
    const content = tokens[idx].content;
    return `<div class="math display">\\[${escapeHtml(content)}\\]</div>`;
  };

  // ── Superscript: ^text^ ─────────────────────────────────
  md.inline.ruler.after("math_inline", "superscript", (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x5e /* ^ */) return false;
    // ^^ is not superscript
    if (state.src.charCodeAt(start + 1) === 0x5e) return false;
    // Must have content
    const end = state.src.indexOf("^", start + 1);
    if (end === -1) return false;
    const content = state.src.slice(start + 1, end);
    if (!content) return false;
    // No whitespace around content (pandoc behavior: ^text^ not ^ text ^)
    if (content !== content.trim()) return false;
    if (silent) { state.pos = end + 1; return true; }
    const token = state.push("superscript", "sup", 0);
    token.content = content;
    state.pos = end + 1;
    return true;
  });
  md.renderer.rules.superscript = (tokens, idx) =>
    `<sup>${escapeHtml(tokens[idx].content)}</sup>`;

  // ── Subscript: ~text~ ───────────────────────────────────
  md.inline.ruler.after("superscript", "subscript", (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x7e /* ~ */) return false;
    // ~~ is strikethrough (handled by markdown-it built-in)
    if (state.src.charCodeAt(start + 1) === 0x7e) return false;
    const end = state.src.indexOf("~", start + 1);
    if (end === -1) return false;
    const content = state.src.slice(start + 1, end);
    if (!content) return false;
    if (content !== content.trim()) return false;
    if (silent) { state.pos = end + 1; return true; }
    const token = state.push("subscript", "sub", 0);
    token.content = content;
    state.pos = end + 1;
    return true;
  });
  md.renderer.rules.subscript = (tokens, idx) =>
    `<sub>${escapeHtml(tokens[idx].content)}</sub>`;

  // ── Citation: [@key] / [-@key] ───────────────────────────
  md.inline.ruler.after("subscript", "citation", (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x5b /* [ */) return false;
    // `[@key]` or `[-@key]` (suppress-author)
    const second = state.src.charCodeAt(start + 1);
    const third = state.src.charCodeAt(start + 2);
    if (second !== 0x40 /* @ */ && !(second === 0x2d /* - */ && third === 0x40)) {
      return false;
    }
    // Find closing ]
    let depth = 1;
    let end = start + 1;
    while (++end < state.src.length) {
      if (state.src.charCodeAt(end) === 0x5b) depth++;
      if (state.src.charCodeAt(end) === 0x5d) { depth--; if (depth === 0) break; }
    }
    if (depth !== 0) return false;
    if (silent) { state.pos = end + 1; return true; }
    const content = state.src.slice(start, end + 1);
    const token = state.push("citation", "span", 0);
    token.content = content;
    token.attrSet("class", "citation");
    state.pos = end + 1;
    return true;
  });
  md.renderer.rules.citation = (tokens, idx) =>
    renderCitationToken(tokens[idx].content);

  // ── Bare citation: @key (pandoc in-text citation) ─────────
  // Pandoc requires the @ to not be part of a word, so we reject
  // a preceding word character (e.g. user@example.com is not a citation).
  md.inline.ruler.after("citation", "citation_bare", (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x40 /* @ */) return false;
    if (start > 0) {
      const prev = state.src.charCodeAt(start - 1);
      const isWord =
        (prev >= 0x30 && prev <= 0x39) || // 0-9
        (prev >= 0x41 && prev <= 0x5a) || // A-Z
        (prev >= 0x61 && prev <= 0x7a) || // a-z
        prev === 0x5f; // _
      if (isWord) return false;
    }
    const match = state.src.slice(start).match(/^@[A-Za-z][\w:.\-+]*/);
    if (!match) return false;
    if (silent) {
      state.pos = start + match[0].length;
      return true;
    }
    const token = state.push("citation", "span", 0);
    token.content = match[0];
    token.attrSet("class", "citation");
    state.pos = start + match[0].length;
    return true;
  });
}

function parseCitationRequests(content: string): CitationRequest[] {
  const bare = !content.startsWith("[");
  const inner = bare ? content : content.slice(1, -1);
  const requests: CitationRequest[] = [];
  for (const part of inner.split(";")) {
    const keyMatch = part.match(/@([A-Za-z][\w:.\-+]*)/);
    if (!keyMatch) continue;
    const request: CitationRequest = { id: keyMatch[1] };
    // Bare `@key` is an in-text citation in pandoc — renders as `Author (year)`.
    if (bare) request.inText = true;
    // `-@key` / `[-@key]` suppress the author entirely.
    if (part.trim().startsWith("-")) request.suppressAuthor = true;
    const comma = part.indexOf(",");
    if (comma !== -1) {
      const locator = part.slice(comma + 1).trim();
      if (locator) request.locator = locator;
    }
    requests.push(request);
  }
  return requests;
}

function renderCitationToken(content: string): string {
  const requests = parseCitationRequests(content);
  const rendered = citationRenderer?.renderCitation(requests);
  if (rendered) {
    const ids = requests
      .map((r) => r.id)
      .join(";");
    return `<span class="citation" data-cites="${escapeHtml(ids)}">${rendered}</span>`;
  }
  return `<span class="citation">${escapeHtml(content)}</span>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
