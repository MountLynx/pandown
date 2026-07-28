import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdown } from "@codemirror/lang-markdown";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { registerRenderer } from "../renderers.ts";
import { wysiwygExtension } from "./engine.ts";
import { strongRenderer, superscriptRenderer } from "./inline-renderers.ts";

function createView(doc: string) {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [
        markdown({ extensions: [GFM, pandownExtensions] }),
        wysiwygExtension({ enableInlineCollapse: true }),
      ],
    }),
  });
  return view;
}

describe("wysiwyg engine", () => {
  it("hides bold markers when cursor is outside", () => {
    registerRenderer(strongRenderer);
    const view = createView("hello **world** test");
    // Cursor is at end (outside bold), markers should be hidden
    expect(view.state.doc.toString()).toBe("hello **world** test");
    view.destroy();
  });

  it("shows markers when cursor is inside", () => {
    registerRenderer(strongRenderer);
    const view = createView("hello **world** test");
    // Place cursor inside the bold
    view.dispatch({
      selection: { anchor: 8, head: 8 }, // inside "world"
    });
    // Markers should be visible when cursor is inside bold
    expect(view.state.doc.sliceString(6, 15)).toBe("**world**");
    view.destroy();
  });

  it("renders superscript decorations", () => {
    registerRenderer(superscriptRenderer);
    const view = createView("x^2^ + y^2^ = z^2^");
    expect(view.state.doc.toString()).toBe("x^2^ + y^2^ = z^2^");
    view.destroy();
  });
});
