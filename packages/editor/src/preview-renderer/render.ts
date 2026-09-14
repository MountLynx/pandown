import MarkdownIt from "markdown-it";
import Token from "markdown-it/lib/token.mjs";
import type { EditorState } from "@codemirror/state";
import { htmlShell } from "./template.ts";
import { pandocPlugin, setCitationRenderer } from "./plugins.ts";
import { isWhitelistedHtml } from "./whitelist.ts";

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

/** Options for {@link renderPreview}. */
export interface RenderPreviewOptions {
  /**
   * Annotate block-level elements with `data-line` (1-based start line) and
   * `data-lines` (source line count) so the preview can be scroll-synced with
   * the editor. Defaults to false — the output stays byte-identical to pandoc.
   */
  includeLineData?: boolean;
}

/**
 * Markdown-it instance configured for pandoc-compatible HTML output.
 *
 * - GFM tables, strikethrough, and linkify enabled
 * - Custom pandoc extension plugin: superscript ^text^, subscript ~text~, citation [@key]
 * - Math ($...$, $$...$$) is passed through as raw LaTeX tokens
 * - Raw HTML passes through a whitelist (whitelist.ts): whitelisted tags render
 *   raw like pandoc does; everything else is escaped to literal text. 行注解的
 *   合成 token 走独立的 pandown_line_span 规则，不经白名单。
 */
const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
  breaks: false,
} as any)
  // GFM: ~~strikethrough~~
  .enable("strikethrough")
  .use(pandocPlugin);

// 白名单内的行内 HTML 原样输出（与 pandoc raw_html 透传一致），白名单外转义。
md.renderer.rules.html_inline = (tokens, idx) => {
  const content = tokens[idx].content;
  return isWhitelistedHtml(content) ? content : md.utils.escapeHtml(content);
};

// 块级 HTML 首批无白名单条目：一律转义显示原文。
md.renderer.rules.html_block = (tokens, idx) =>
  md.utils.escapeHtml(tokens[idx].content);

// 行注解（includeLineData）注入的合成行 span，结构性质，原样输出。
md.renderer.rules.pandown_line_span = (tokens, idx) => tokens[idx].content;

/**
 * Render the full editor state to an HTML preview string.
 * Uses markdown-it — fast, standard-compliant, close to pandoc output.
 * Optionally injects a citation renderer (citeproc-js) to format [@key] / @key.
 */
export function renderPreview(
  state: EditorState,
  css?: string,
  citationRenderer?: CitationRenderer | null,
  opts: RenderPreviewOptions = {},
): string {
  setCitationRenderer(citationRenderer ?? null);
  try {
    const source = state.doc.toString();
    if (!source.trim()) {
      return htmlShell("<p style='color:#999'>Empty document</p>", css);
    }
    // md.parse + renderer.render is the same public path as md.render, with a
    // chance to annotate block tokens with their source line range first.
    const env: Record<string, unknown> = {};
    const tokens = md.parse(source, env);
    if (opts.includeLineData) annotateLineData(tokens);
    const body = md.renderer.render(tokens, md.options, env);
    return htmlShell(body, css);
  } finally {
    setCitationRenderer(null);
  }
}

/** Block token types that produce elements with an opening tag. */
const LINE_DATA_TOKEN_TYPES = new Set([
  "paragraph_open",
  "heading_open",
  "bullet_list_open",
  "ordered_list_open",
  "list_item_open",
  "blockquote_open",
  "fence",
  "code_block",
  "table_open",
  "hr",
]);

/**
 * Attach source-line info to block tokens: `data-line` (1-based first line) and
 * `data-lines` (line count), used by the app to scroll-sync editor and preview.
 * Markdown-it sets `token.map = [startLine, endLine)` (0-based) on block tokens.
 * 段落/标题的 inline 内容（type === "inline" 的 token，map 与所属块相同）
 * 再按源行包成 `<span data-line="N">`，让专注模式高亮精确到"光标所在行
 * 对应的文字"，而不是整个块。
 */
function annotateLineData(tokens: Token[]): void {
  for (const token of tokens) {
    if (token.type === "inline") {
      if (token.map && token.children && token.children.length > 0) {
        token.children = wrapInlineLines(token.children, token.map[0] + 1);
      }
      continue;
    }
    if (!token.map || !LINE_DATA_TOKEN_TYPES.has(token.type)) continue;
    const [startLine, endLine] = token.map;
    token.attrSet("data-line", String(startLine + 1));
    token.attrSet("data-lines", String(endLine - startLine));
  }
}

/**
 * 把 inline token 流按源行包成 `<span data-line="N">…</span>`：从块起始行
 * 开始，每遇到 softbreak/hardbreak 行号 +1。换行符本身放在 span 外（行内
 * span 的背景只覆盖文字，不延伸到折叠出的空格）。行 span 只在嵌套深度为 0
 * 的换行处开合——换行发生在强调/链接等嵌套内部时保持同一 span（宁可不精确
 * 也不破坏标签结构）。
 */
function wrapInlineLines(children: Token[], startLine: number): Token[] {
  const result: Token[] = [];
  let line = startLine;
  let depth = 0;
  let spanOpen = false;
  for (const child of children) {
    if (!spanOpen) {
      result.push(htmlInlineToken(`<span data-line="${line}">`));
      spanOpen = true;
    }
    if (child.type === "softbreak" || child.type === "hardbreak") {
      if (depth === 0) {
        result.push(htmlInlineToken("</span>"));
        spanOpen = false;
      }
      result.push(child);
      line++;
    } else {
      result.push(child);
      if (child.type.endsWith("_open")) {
        depth++;
      } else if (child.type.endsWith("_close")) {
        depth = Math.max(0, depth - 1);
      }
    }
  }
  if (spanOpen) result.push(htmlInlineToken("</span>"));
  return result;
}

function htmlInlineToken(content: string): Token {
  // 自定义类型：不能复用 html_inline——开启 html 后那类 token 会经白名单
  // 校验，结构性的行 span 会被当成未白名单 HTML 转义掉。
  const token = new Token("pandown_line_span", "", 0);
  token.content = content;
  return token;
}

/**
 * 单行源文本 → 渲染后的纯文本（去掉标签与实体解码），用于选区联动强调的
 * 列映射：与预览中行 span 的 textContent 对齐，前缀渲染长度即渲染偏移。
 * 与 renderPreview 共用同一个 md 实例，保证解析配置一致；引用渲染也走
 * 同一 citationRenderer（缺省时与无渲染器的预览一致，原样输出 `[@key]`）。
 */
export function renderLineText(
  lineText: string,
  citationRenderer?: CitationRenderer | null,
): string {
  if (!lineText) return "";
  setCitationRenderer(citationRenderer ?? null);
  try {
    return htmlToText(md.render(lineText));
  } finally {
    setCitationRenderer(null);
  }
}

/**
 * HTML → 纯文本：剥标签 + 解码行内实体（与 markdown-it 的 escapeHtml 对应）。
 * 只去掉块结构产生的换行（ul/li/p 等），**保留空格**——选区列映射依赖渲染
 * 文本与源文本逐字对齐，trim 会吃掉尾随空格导致偏移错位。
 */
function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n/g, "");
}
