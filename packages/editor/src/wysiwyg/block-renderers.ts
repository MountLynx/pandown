import { Decoration } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";
import type { Renderer } from "../renderers.ts";

export const headingRenderer: Renderer = {
  nodeType: "ATXHeading1",
  scope: "block",
  decorate(node, state) {
    const line = state.doc.lineAt(node.from);
    const hashEnd = line.text.match(/^#+\s*/)?.[0].length ?? 0;
    return [
      Decoration.line({ class: "cm-pandown-heading" }).range(line.from),
      Decoration.replace({}).range(line.from, line.from + hashEnd),
    ];
  },
};

export const blockquoteRenderer: Renderer = {
  nodeType: "Blockquote",
  scope: "block",
  decorate(node, state) {
    const line = state.doc.lineAt(node.from);
    const gtEnd = line.text.match(/^>\s?/)?.[0].length ?? 0;
    return [
      Decoration.line({ class: "cm-pandown-blockquote" }).range(line.from),
      Decoration.replace({}).range(line.from, line.from + gtEnd),
    ];
  },
};
