import { describe, it, expect } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  definePandownPlugin,
  pandownPlugins,
  runPandownCommand,
  listPandownUi,
  searchPandownUi,
  type PandownPlugin,
} from "./plugin.ts";

function createView(plugins: PandownPlugin[], doc = "hello") {
  const div = document.createElement("div");
  document.body.append(div);
  const view = new EditorView({
    parent: div,
    state: EditorState.create({
      doc,
      extensions: [pandownPlugins(plugins)],
    }),
  });
  return view;
}

describe("plugin system", () => {
  it("registers and runs a command", () => {
    let ran = false;
    const plugin = definePandownPlugin({
      id: "test",
      commands: [
        {
          id: "test.hello",
          label: "Hello",
          run: () => {
            ran = true;
            return true;
          },
        },
      ],
    });

    const view = createView([plugin]);
    runPandownCommand(view, "test.hello");
    expect(ran).toBe(true);
    view.destroy();
  });

  it("lists toolbar UI actions", () => {
    const plugin = definePandownPlugin({
      id: "test",
      commands: [
        {
          id: "test.bold",
          label: "Bold",
          run: () => true,
        },
      ],
      ui: [
        {
          command: "test.bold",
          placement: "toolbar",
          icon: "bold",
          order: 10,
        },
      ],
    });

    const view = createView([plugin]);
    const actions = listPandownUi(view, "toolbar");
    expect(actions).toHaveLength(1);
    expect(actions[0].label).toBe("Bold");
    expect(actions[0].icon).toBe("bold");
    expect(actions[0].enabled).toBe(true);
    view.destroy();
  });

  it("respects isEnabled flag", () => {
    const plugin = definePandownPlugin({
      id: "test",
      commands: [
        {
          id: "test.disabled",
          label: "Disabled",
          isEnabled: () => false,
          run: () => true,
        },
      ],
      ui: [
        { command: "test.disabled", placement: "toolbar" },
      ],
    });

    const view = createView([plugin]);
    const actions = listPandownUi(view, "toolbar");
    expect(actions[0].enabled).toBe(false);
    view.destroy();
  });

  it("throws on duplicate plugin id", () => {
    const p = definePandownPlugin({ id: "dup" });
    const view = () => createView([p, p]);
    expect(view).toThrow();
  });

  it("throws on duplicate command id", () => {
    const p1 = definePandownPlugin({
      id: "a",
      commands: [{ id: "shared", label: "X", run: () => true }],
    });
    const p2 = definePandownPlugin({
      id: "b",
      commands: [{ id: "shared", label: "X", run: () => true }],
    });
    const view = () => createView([p1, p2]);
    expect(view).toThrow();
  });

  describe("searchPandownUi", () => {
    it("filters actions by label", () => {
      const plugin = definePandownPlugin({
        id: "test",
        commands: [
          { id: "test.bold", label: "Bold", run: () => true },
          { id: "test.italic", label: "Italic", run: () => true },
        ],
        ui: [
          { command: "test.bold", placement: "toolbar" },
          { command: "test.italic", placement: "toolbar" },
        ],
      });

      const view = createView([plugin]);
      expect(searchPandownUi(view, "toolbar", "bold")).toHaveLength(1);
      expect(searchPandownUi(view, "toolbar", "bold")[0].label).toBe("Bold");
      view.destroy();
    });

    it("filters actions by keywords", () => {
      const plugin = definePandownPlugin({
        id: "test",
        commands: [
          { id: "test.image", label: "Image", run: () => true },
        ],
        ui: [
          { command: "test.image", placement: "toolbar", keywords: ["img", "picture"] },
        ],
      });

      const view = createView([plugin]);
      expect(searchPandownUi(view, "toolbar", "img")).toHaveLength(1);
      expect(searchPandownUi(view, "toolbar", "picture")).toHaveLength(1);
      view.destroy();
    });

    it("returns all actions when query is empty", () => {
      const plugin = definePandownPlugin({
        id: "test",
        commands: [
          { id: "test.a", label: "A", run: () => true },
          { id: "test.b", label: "B", run: () => true },
        ],
        ui: [
          { command: "test.a", placement: "toolbar" },
          { command: "test.b", placement: "toolbar" },
        ],
      });

      const view = createView([plugin]);
      expect(searchPandownUi(view, "toolbar", "")).toHaveLength(2);
      expect(searchPandownUi(view, "toolbar", "   ")).toHaveLength(2);
      view.destroy();
    });

    it("returns empty array when no actions match", () => {
      const plugin = definePandownPlugin({
        id: "test",
        commands: [
          { id: "test.foo", label: "Foo", run: () => true },
        ],
        ui: [
          { command: "test.foo", placement: "toolbar" },
        ],
      });

      const view = createView([plugin]);
      expect(searchPandownUi(view, "toolbar", "nonexistent")).toHaveLength(0);
      view.destroy();
    });
  });
});
