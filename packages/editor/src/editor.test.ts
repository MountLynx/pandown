import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { redo, undo } from "@codemirror/commands";
import { searchPanelOpen } from "@codemirror/search";
import { ensureSyntaxTree } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import { pandownEditor } from "./editor.ts";
import { highlightStyle } from "./highlight.ts";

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

describe("pandownEditor HTML syntax", () => {
  // 白名单 HTML 支持：编辑器内 HTML 标签走 lang-markdown 默认的嵌套
  // htmlTagLanguage 解析，并获得标签名/属性高亮。
  // 注意：嵌套树以 overlay mount 挂在 HTMLTag 上，tree.iterate() 不进入，
  // 断言用 resolveInner 定位具体位置。
  const DOC = '<span style="color:red">字</span>';

  function fullTree(view: ReturnType<typeof createView>) {
    const tree = ensureSyntaxTree(view.state, view.state.doc.length);
    if (!tree) throw new Error("syntax tree unavailable");
    return tree;
  }

  it("parses inline HTML tags with the nested HTML language", () => {
    const view = createView(DOC);
    const tree = fullTree(view);
    // DOC: `<` 0, `span` 1-5 —— 嵌套 HTML 解析产出 Element/OpenTag/TagName
    const node = tree.resolveInner(3, -1);
    expect(node.name).toBe("TagName");
    expect(node.parent?.name).toBe("OpenTag");
    expect(node.parent?.parent?.name).toBe("Element");
    view.destroy();
  });

  it("parses HTML attribute names and values", () => {
    const view = createView(DOC);
    const tree = fullTree(view);
    // DOC: `style` 6-11, `"color:red"` 12-23（含引号）
    expect(tree.resolveInner(8, -1).name).toBe("AttributeName");
    const attribute = tree.resolveInner(8, -1).parent;
    expect(attribute?.getChild("AttributeValue")?.from).toBe(12);
    expect(attribute?.getChild("AttributeValue")?.to).toBe(23);
    view.destroy();
  });

  it("highlights tag names, attribute names and attribute values", () => {
    const view = createView(DOC);
    const tree = fullTree(view);
    const spans: { from: number; to: number; cls: string }[] = [];
    highlightTree(tree, [highlightStyle], (from, to, cls) => {
      spans.push({ from, to, cls });
    });
    // DOC: `span` 1-5, `style` 6-11, `"color:red"` 12-23（含引号；值内部
    // 被子解析接管无样式，attributeValue 落在两侧引号上）
    const tagName = spans.find((s) => s.from === 1 && s.to === 5);
    const attrName = spans.find((s) => s.from === 6 && s.to === 11);
    const attrValue = spans.find((s) => s.from === 12 && s.to === 13);
    expect(tagName?.cls).toBeTruthy();
    expect(attrName?.cls).toBeTruthy();
    expect(attrValue?.cls).toBeTruthy();
    // 闭标签 `</span>` 的 span 在 27-31，同样获得标签名样式
    expect(spans.find((s) => s.from === 27 && s.to === 31)?.cls).toBeTruthy();
    view.destroy();
  });
});

describe("pandownEditor body font", () => {
  // CodeMirror 基础主题在 .cm-scroller 上写死了 font-family: monospace，
  // 直接规则胜过根元素继承——正文字体必须落在 .cm-scroller 上才能生效。
  it("sets the body font variable on .cm-scroller", () => {
    const view = createView("hello");
    const styles = Array.from(document.querySelectorAll("style"))
      .map((s) => s.textContent ?? "")
      .join("\n");
    const scrollerRule = styles
      .split("}")
      .find((r) => r.includes(".cm-scroller") && r.includes("var(--font-body"));
    expect(scrollerRule).toBeDefined();
    expect(scrollerRule).toContain("font-family");
    view.destroy();
  });
});
