import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

/**
 * Render inline content (text + inline markup) within [from, to).
 * Walks the Lezer tree, producing HTML for inline nodes.
 */
export function renderInline(state: EditorState, from: number, to: number): string {
  const tree = syntaxTree(state);
  const parts: string[] = [];
  let last = from;

  tree.iterate({
    from, to,
    enter: (node) => {
      // Skip if this node's range is outside our range
      if (node.from < from) return;
      if (node.from > to) return;

      // Emit text before this node
      if (node.from > last) {
        parts.push(escapeHtml(state.doc.sliceString(last, node.from)));
        last = node.from;
      }

      const tag = inlineTag(node.name);
      if (tag) {
        const inner = renderInline(state, node.from + tag.skipStart, node.to - tag.skipEnd);
        parts.push(tag.open + inner + tag.close);
        last = node.to;
        return false; // don't recurse into children (we handled them)
      }
    },
  });

  // Emit remaining text after last node
  if (last < to) {
    parts.push(escapeHtml(state.doc.sliceString(last, to)));
  }

  return parts.join("");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

interface InlineTag {
  open: string;
  close: string;
  /** Characters to skip at start/end (marker delimiters like **, *, `) */
  skipStart: number;
  skipEnd: number;
}

const INLINE_TAGS: Record<string, InlineTag> = {
  StrongEmphasis: { open: "<strong>", close: "</strong>", skipStart: 2, skipEnd: 2 },
  Emphasis: { open: "<em>", close: "</em>", skipStart: 1, skipEnd: 1 },
  Strikethrough: { open: "<del>", close: "</del>", skipStart: 2, skipEnd: 2 },
  InlineCode: { open: "<code>", close: "</code>", skipStart: 1, skipEnd: 1 },
  Superscript: { open: "<sup>", close: "</sup>", skipStart: 1, skipEnd: 1 },
  Subscript: { open: "<sub>", close: "</sub>", skipStart: 1, skipEnd: 1 },
  Link: { open: "<a href=\"\">", close: "</a>", skipStart: 0, skipEnd: 0 },
  Autolink: { open: "<a href=\"\">", close: "</a>", skipStart: 0, skipEnd: 0 },
  Image: { open: "<img src=\"\" alt=\"\">", close: "", skipStart: 0, skipEnd: 0 },
  HardBreak: { open: "<br>\n", close: "", skipStart: 0, skipEnd: 0 },
  SoftBreak: { open: " ", close: "", skipStart: 0, skipEnd: 0 },
};

function inlineTag(name: string): InlineTag | undefined {
  // Handle Citation: [@key] — wrap in span
  if (name === "Citation" || name.startsWith("Citation")) {
    return { open: '<span class="citation">', close: "</span>", skipStart: 0, skipEnd: 0 };
  }
  // Handle inline Math: $...$
  if (name === "MathInline" || name.startsWith("InlineMath")) {
    return { open: '<span class="math inline">\\(', close: "\\)</span>", skipStart: 1, skipEnd: 1 };
  }
  // Handle display Math: $$...$$ (will be caught as a block-level node, but just in case)
  if (name === "MathDisplay" || name.startsWith("DisplayMath")) {
    return { open: '<div class="math display">\\[', close: "\\]</div>", skipStart: 2, skipEnd: 2 };
  }
  return INLINE_TAGS[name];
}
