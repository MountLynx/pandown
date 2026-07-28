import { Decoration } from "@codemirror/view";
import type { Renderer } from "../renderers.ts";

export const emphasisRenderer: Renderer = {
  nodeType: "Emphasis",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-emphasis" }).range(
        node.from,
        node.to,
      ),
      Decoration.replace({}).range(node.from, node.from + 1), // opening *
      Decoration.replace({}).range(node.to - 1, node.to), // closing *
    ];
  },
};

export const strongRenderer: Renderer = {
  nodeType: "StrongEmphasis",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-strong" }).range(
        node.from,
        node.to,
      ),
      Decoration.replace({}).range(node.from, node.from + 2), // opening **
      Decoration.replace({}).range(node.to - 2, node.to), // closing **
    ];
  },
};

export const strikethroughRenderer: Renderer = {
  nodeType: "Strikethrough",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-strikethrough" }).range(
        node.from,
        node.to,
      ),
      Decoration.replace({}).range(node.from, node.from + 2), // opening ~~
      Decoration.replace({}).range(node.to - 2, node.to), // closing ~~
    ];
  },
};

export const inlineCodeRenderer: Renderer = {
  nodeType: "InlineCode",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-inline-code" }).range(
        node.from,
        node.to,
      ),
      Decoration.replace({}).range(node.from, node.from + 1), // opening `
      Decoration.replace({}).range(node.to - 1, node.to), // closing `
    ];
  },
};

export const superscriptRenderer: Renderer = {
  nodeType: "Superscript",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-superscript" }).range(
        node.from,
        node.to,
      ),
      Decoration.replace({}).range(node.from, node.from + 1), // opening ^
      Decoration.replace({}).range(node.to - 1, node.to), // closing ^
    ];
  },
};

export const linkRenderer: Renderer = {
  nodeType: "Link",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-link" }).range(
        node.from,
        node.to,
      ),
    ];
  },
};

export const subscriptRenderer: Renderer = {
  nodeType: "Subscript",
  scope: "inline",
  decorate(node) {
    return [
      Decoration.mark({ class: "cm-pandown-subscript" }).range(
        node.from,
        node.to,
      ),
      Decoration.replace({}).range(node.from, node.from + 1), // opening ~
      Decoration.replace({}).range(node.to - 1, node.to), // closing ~
    ];
  },
};
