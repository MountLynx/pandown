import { Decoration } from "@codemirror/view";
import type { Renderer } from "../renderers.ts";

/** Faded marker class for syntax delimiters (GhostWrite style) */
const M = "cm-pandown-marker";

function mrk(from: number, to: number, cls?: string) {
  return Decoration.mark({ class: [M, cls].filter(Boolean).join(" ") }).range(from, to);
}

export const emphasisRenderer: Renderer = {
  nodeType: "Emphasis",
  scope: "inline",
  decorate(node) {
    return [
      mrk(node.from, node.from + 1),            // opening *
      Decoration.mark({ class: "cm-pandown-emphasis" }).range(node.from + 1, node.to - 1),
      mrk(node.to - 1, node.to),                // closing *
    ];
  },
};

export const strongRenderer: Renderer = {
  nodeType: "StrongEmphasis",
  scope: "inline",
  decorate(node) {
    return [
      mrk(node.from, node.from + 2),            // opening **
      Decoration.mark({ class: "cm-pandown-strong" }).range(node.from + 2, node.to - 2),
      mrk(node.to - 2, node.to),                // closing **
    ];
  },
};

export const strikethroughRenderer: Renderer = {
  nodeType: "Strikethrough",
  scope: "inline",
  decorate(node) {
    return [
      mrk(node.from, node.from + 2),            // opening ~~
      Decoration.mark({ class: "cm-pandown-strikethrough" }).range(node.from + 2, node.to - 2),
      mrk(node.to - 2, node.to),                // closing ~~
    ];
  },
};

export const inlineCodeRenderer: Renderer = {
  nodeType: "InlineCode",
  scope: "inline",
  decorate(node) {
    return [
      mrk(node.from, node.from + 1),            // opening `
      Decoration.mark({ class: "cm-pandown-inline-code" }).range(node.from + 1, node.to - 1),
      mrk(node.to - 1, node.to),                // closing `
    ];
  },
};

export const superscriptRenderer: Renderer = {
  nodeType: "Superscript",
  scope: "inline",
  decorate(node) {
    return [
      mrk(node.from, node.from + 1, "cm-pandown-superscript"),   // opening ^ with size
      Decoration.mark({ class: "cm-pandown-superscript" }).range(node.from + 1, node.to - 1),
      mrk(node.to - 1, node.to, "cm-pandown-superscript"),       // closing ^ with size
    ];
  },
};

export const subscriptRenderer: Renderer = {
  nodeType: "Subscript",
  scope: "inline",
  decorate(node) {
    return [
      mrk(node.from, node.from + 1, "cm-pandown-subscript"),     // opening ~ with size
      Decoration.mark({ class: "cm-pandown-subscript" }).range(node.from + 1, node.to - 1),
      mrk(node.to - 1, node.to, "cm-pandown-subscript"),         // closing ~ with size
    ];
  },
};

export const linkRenderer: Renderer = {
  nodeType: "Link",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-link" }).range(node.from, node.to),
    ];
  },
};
