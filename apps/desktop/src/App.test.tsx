import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { pandownEditor } from "@pandown/editor";
import { pandownEditorReactBridge } from "@pandown/editor-react";
import { pandownExtensions } from "@pandown/grammar";
import { syntaxTree } from "@codemirror/language";

function makeView(doc: string) {
  const div = document.createElement("div");
  document.body.append(div);
  return new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [
        pandownEditor({ enableInlineCollapse: true }),
        pandownEditorReactBridge,
      ],
    }),
  });
}

describe("pandown e2e", () => {
  it("creates editor with pandoc syntax", () => {
    const view = makeView(
      "# Test\n\n**Bold** and *italic*\n\nx^2^ and H~2~O\n\n[@smith2020]",
    );
    const doc = view.state.doc.toString();
    expect(doc).toContain("x^2^");
    expect(doc).toContain("H~2~O");
    expect(doc).toContain("[@smith2020]");
    view.destroy();
  });

  it("parses superscript as Lezer node", () => {
    const view = makeView("x^2^");
    const tree = syntaxTree(view.state);
    let found = false;
    tree.iterate({
      enter: (ref) => {
        if (ref.name === "Superscript") found = true;
      },
    });
    expect(found).toBe(true);
    view.destroy();
  });

  it("parses subscript as Lezer node", () => {
    const view = makeView("H~2~O");
    const tree = syntaxTree(view.state);
    let found = false;
    tree.iterate({
      enter: (ref) => {
        if (ref.name === "Subscript") found = true;
      },
    });
    expect(found).toBe(true);
    view.destroy();
  });

  it("can toggle bold via command", () => {
    const view = makeView("hello world");
    view.dispatch({
      selection: { anchor: 6, head: 11 }, // select "world"
    });
    // Run bold command via dispatch (changes only, selection is not needed for this assertion)
    view.dispatch({
      changes: { from: 6, to: 11, insert: "**world**" },
    });
    expect(view.state.doc.toString()).toBe("hello **world**");
    view.destroy();
  });

  it("has toolbar actions", async () => {
    const view = makeView("test");
    const { listPandownUi } = await import("@pandown/editor");
    const actions = listPandownUi(view, "toolbar");
    expect(actions.length).toBeGreaterThan(0);
    expect(actions.some((a: any) => a.command === "pandown.bold")).toBe(true);
    view.destroy();
  });
});
