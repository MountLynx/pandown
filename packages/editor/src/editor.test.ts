import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { redo, undo } from "@codemirror/commands";
import { searchPanelOpen } from "@codemirror/search";
import { pandownEditor } from "./editor.ts";

function createView(doc = "hello world") {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [pandownEditor()],
    }),
  });
  return view;
}

describe("pandownEditor history", () => {
  // Regression: Ctrl+Z used to fall through to the WebView's native undo
  // (no history() extension, no Mod-z binding), which mutated the DOM at
  // stale positions and undid unrelated native edits (e.g. sidebar inputs).
  it("undo/redo round-trip a typed edit through CodeMirror history", () => {
    const view = createView();
    // Same userEvent annotation CM's input handler produces for typing.
    view.dispatch({
      changes: { from: 5, insert: " cruel" },
      userEvent: "input",
    });
    expect(view.state.doc.toString()).toBe("hello cruel world");

    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe("hello world");

    expect(redo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe("hello cruel world");
    view.destroy();
  });

  it("binds Mod-z with preventDefault so Ctrl+Z never reaches the browser", () => {
    const view = createView();
    const bindings = view.state.facet(keymap).flat();
    expect(
      bindings.some((b) => b.key === "Mod-z" && b.preventDefault),
    ).toBe(true);
    view.destroy();
  });
});

describe("pandownEditor search", () => {
  // Regression: Ctrl+F used to fall through to the WebView's native
  // find-in-page, which searches only the rendered DOM — so it matched
  // sidebar UI and could not find text outside the editor viewport
  // (CodeMirror only renders visible lines).
  it("binds Mod-f so Ctrl+F opens the CodeMirror search panel and never reaches the browser", () => {
    const view = createView();
    const bindings = view.state.facet(keymap).flat();
    const binding = bindings.find((b) => b.key === "Mod-f");
    expect(binding).toBeDefined();

    // A handled binding (run → true) makes CM preventDefault on the keydown,
    // which is what stops the WebView's native find from firing.
    const evt = new KeyboardEvent("keydown", {
      key: "f",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    view.contentDOM.dispatchEvent(evt);

    expect(evt.defaultPrevented).toBe(true);
    expect(searchPanelOpen(view.state)).toBe(true);
    view.destroy();
  });
});
