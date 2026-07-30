import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import {
  pandocSuperscript,
  pandocSubscript,
  pandocCitation,
} from "@pandown/grammar";

const highlightStyle = HighlightStyle.define([
  // Headings
  { tag: t.heading1, fontSize: "2em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading2, fontSize: "1.5em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading3, fontSize: "1.25em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading4, fontSize: "1.1em", fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading5, fontWeight: "700", color: "#1A1C1E" },
  { tag: t.heading6, fontWeight: "700", color: "#555555" },

  // Inline formatting
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.monospace, fontFamily: '"JetBrains Mono", monospace', fontSize: "0.9em" },

  // Links
  { tag: t.link, color: "#1A6FB5", textDecoration: "underline" },

  // Lists
  { tag: t.list, color: "#333333" },

  // Quotes
  { tag: t.quote, color: "#5cb85c", fontStyle: "italic" },

  // Pandoc extensions
  {
    tag: pandocSuperscript,
    verticalAlign: "super",
    fontSize: "0.8em",
  },
  {
    tag: pandocSubscript,
    verticalAlign: "sub",
    fontSize: "0.8em",
  },
  {
    tag: pandocCitation,
    color: "#1A6FB5",
    textDecoration: "underline",
    textDecorationStyle: "dashed",
  },

  // Markdown syntax markers (faded)
  { tag: t.processingInstruction, color: "#D7D5D5" },
]);

export const pandownHighlightStyle = syntaxHighlighting(highlightStyle);
export { highlightStyle };
