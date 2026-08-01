import MarkdownIt from "markdown-it";
import type { EditorState } from "@codemirror/state";
import { htmlShell } from "./template.ts";
import { pandocPlugin, setCitationRenderer } from "./plugins.ts";

/** A single citation to render: pandoc key plus optional locator (e.g. "p. 12"). */
export interface CitationRequest {
  id: string;
  locator?: string;
  /** True for a bare in-text citation (`@key`) — renders as `Author (year)`. */
  inText?: boolean;
  /** True for a suppress-author citation (`-@key` / `[-@key]`) — renders without the author. */
  suppressAuthor?: boolean;
}

/**
 * Injected by the app to render citations with citeproc-js.
 * Returns the inner HTML for the citation span, or null to fall back to raw text.
 */
export interface CitationRenderer {
  renderCitation(items: CitationRequest[]): string | null;
}

/**
 * Markdown-it instance configured for pandoc-compatible HTML output.
 *
 * - GFM tables, strikethrough, and linkify enabled
 * - Custom pandoc extension plugin: superscript ^text^, subscript ~text~, citation [@key]
 * - Math ($...$, $$...$$) is passed through as raw LaTeX tokens
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: false,
  breaks: false,
} as any)
  // GFM: ~~strikethrough~~
  .enable("strikethrough")
  .use(pandocPlugin);

/**
 * Render the full editor state to an HTML preview string.
 * Uses markdown-it — fast, standard-compliant, close to pandoc output.
 * Optionally injects a citation renderer (citeproc-js) to format [@key] / @key.
 */
export function renderPreview(
  state: EditorState,
  css?: string,
  citationRenderer?: CitationRenderer | null,
): string {
  setCitationRenderer(citationRenderer ?? null);
  try {
    const source = state.doc.toString();
    if (!source.trim()) {
      return htmlShell("<p style='color:#999'>Empty document</p>", css);
    }
    const body = md.render(source);
    return htmlShell(body, css);
  } finally {
    setCitationRenderer(null);
  }
}
