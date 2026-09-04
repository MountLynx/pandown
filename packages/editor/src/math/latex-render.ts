import katex from "katex";
import "katex/dist/katex.min.css";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Render a LaTeX string to HTML via KaTeX. Catalog input is static and
 * trusted; `throwOnError: false` turns bad commands into red error markup
 * instead of exceptions. If KaTeX still throws, fall back to the escaped
 * source so callers always get safe display HTML.
 */
export function renderMathToHtml(latex: string, display: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode: display,
      throwOnError: false,
    });
  } catch {
    return escapeHtml(String(latex));
  }
}
