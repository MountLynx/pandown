import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { closeSearchPanel, openSearchPanel } from "@codemirror/search";
import { pandownEditor } from "./editor.ts";

function createView(doc = "hello world") {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({ doc, extensions: [pandownEditor()] }),
  });
  return view;
}

function panelEl(view: EditorView): HTMLElement {
  const panel = view.dom.querySelector(".cm-panel.cm-search");
  if (!panel) throw new Error("search panel not open");
  return panel as HTMLElement;
}

describe("pandownEditor replace toggle", () => {
  it("injects a chevron toggle into the search panel, collapsed by default", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    expect(panel.querySelector(".cm-pandown-replace-toggle")).not.toBeNull();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(false);
    view.destroy();
  });

  it("clicking the toggle expands the replace row and focuses the replace field", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    const toggle = panel.querySelector<HTMLButtonElement>(
      ".cm-pandown-replace-toggle",
    )!;
    toggle.click();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(true);
    expect(document.activeElement).toBe(
      panel.querySelector('input[name="replace"]'),
    );
    view.destroy();
  });

  it("clicking again collapses and refocuses the search field", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    const toggle = panel.querySelector<HTMLButtonElement>(
      ".cm-pandown-replace-toggle",
    )!;
    toggle.click();
    toggle.click();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(false);
    expect(document.activeElement).toBe(
      panel.querySelector('input[name="search"]'),
    );
    view.destroy();
  });

  it("reopening the panel starts collapsed with a fresh toggle", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    const toggle = panel.querySelector<HTMLButtonElement>(
      ".cm-pandown-replace-toggle",
    )!;
    toggle.click();
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(true);
    closeSearchPanel(view);
    openSearchPanel(view);
    const fresh = panelEl(view);
    expect(fresh.classList.contains("cm-pandown-replace-open")).toBe(false);
    expect(fresh.querySelector(".cm-pandown-replace-toggle")).not.toBeNull();
    view.destroy();
  });

  it("Alt+R toggles the replace row from the editor", () => {
    const view = createView();
    openSearchPanel(view);
    const panel = panelEl(view);
    view.contentDOM.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "r",
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(panel.classList.contains("cm-pandown-replace-open")).toBe(true);
    view.destroy();
  });
});
