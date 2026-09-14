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

  // Quotes（只绿色不加斜体：避免与引用内 **加粗** 等标记的斜体视觉混淆）
  { tag: t.quote, color: "#5cb85c" },

  // HTML（lang-markdown 默认嵌套 htmlTagLanguage 解析）：沿用既有配色——
  // 标签名用链接蓝，属性名用语法标记的静默灰，属性值用引用绿
  { tag: t.tagName, color: "#1A6FB5" },
  { tag: t.attributeName, color: "#9E9E9E" },
  { tag: t.attributeValue, color: "#5cb85c" },

  // Pandoc extensions
  {
    tag: pandocSuperscript,
    // 显式偏移替代 super 关键字：上标顶部与正文文本边缘齐平（同 editor.css）
    verticalAlign: "0.3em",
    fontSize: "0.8em",
  },
  {
    tag: pandocSubscript,
    // 显式偏移替代 sub 关键字：下标底部与正文文本边缘齐平（同 editor.css）
    verticalAlign: "-0.15em",
    fontSize: "0.8em",
  },
  {
    tag: pandocCitation,
    color: "#1A6FB5",
    textDecoration: "underline",
    textDecorationStyle: "dashed",
  },

  // Markdown syntax markers (muted)
  { tag: t.processingInstruction, color: "#9E9E9E" },
]);

export const pandownHighlightStyle = syntaxHighlighting(highlightStyle);
export { highlightStyle };
