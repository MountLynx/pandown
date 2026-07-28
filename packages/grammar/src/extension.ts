import type { MarkdownExtension } from "@lezer/markdown";
import { pandocSuperscript, pandocSubscript } from "./tokens.ts";

/**
 * Pandoc Markdown grammar extension.
 *
 * Adds inline parsers for:
 * - Superscript: ^text^
 * - Subscript: ~text~ (single tilde; ~~ is GFM strikethrough)
 *
 * Citation [@key] is handled in the editor decorations layer
 * (regex-based from md-cite), not as a Lezer grammar node in Phase 1.
 */
export const pandownExtensions: MarkdownExtension = {
  defineNodes: [
    {
      name: "Superscript",
      style: { "Superscript/...": pandocSuperscript },
    },
    {
      name: "Subscript",
      style: { "Subscript/...": pandocSubscript },
    },
  ],
  parseInline: [
    {
      name: "Superscript",
      parse(cx, next, pos) {
        if (next !== 94) return -1; // '^'
        if (cx.char(pos + 1) === 94) return -1; // ^^ skip
        for (let i = pos + 1; i < cx.end; i++) {
          const ch = cx.char(i);
          if (ch === -1) return -1; // EOF without close
          if (ch === 94 && cx.char(i - 1) !== 92 /* backslash */) {
            return cx.addElement(cx.elt("Superscript", pos, i + 1));
          }
        }
        return -1;
      },
      after: "Emphasis",
    },
    {
      name: "Subscript",
      parse(cx, next, pos) {
        if (next !== 126) return -1; // '~'
        if (cx.char(pos + 1) === 126) return -1; // ~~ is strikethrough
        for (let i = pos + 1; i < cx.end; i++) {
          const ch = cx.char(i);
          if (ch === -1) return -1;
          if (ch === 126 && cx.char(i - 1) !== 92) {
            return cx.addElement(cx.elt("Subscript", pos, i + 1));
          }
        }
        return -1;
      },
      after: "Emphasis",
    },
  ],
};
