import MarkdownIt from "markdown-it";
import type { EditorState } from "@codemirror/state";
import { htmlShell } from "./template.ts";
import { pandocPlugin } from "./plugins.ts";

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
 */
export function renderPreview(state: EditorState, css?: string): string {
  const source = state.doc.toString();
  if (!source.trim()) {
    return htmlShell("<p style='color:#999'>Empty document</p>", css);
  }
  const body = md.render(source);
  return htmlShell(body, css);
}
