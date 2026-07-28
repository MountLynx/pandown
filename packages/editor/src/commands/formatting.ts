import type { PandownPlugin } from "../plugin.ts";

function toggleInline(
  view: { state: { selection: { main: { from: number; to: number } }; doc: { sliceString: (from: number, to: number) => string } }; dispatch: (changes: { changes: { from: number; to: number; insert: string }[]; selection: { anchor: number } }) => void },
  marker: string,
): boolean {
  const { from, to } = view.state.selection.main;
  const text = view.state.doc.sliceString(from, to);
  const marked = marker + text + marker;
  view.dispatch({
    changes: [{ from, to, insert: marked }],
    selection: { anchor: from + marked.length },
  });
  return true;
}

export const formattingPlugin: PandownPlugin = {
  id: "pandown.formatting",
  commands: [
    {
      id: "pandown.bold",
      label: "Bold",
      keybindings: [{ key: "Mod-b" }],
      isActive: (view) => {
        const sel = view.state.selection.main;
        if (sel.empty) return false;
        const text = view.state.doc.sliceString(sel.from, sel.to);
        return text.startsWith("**") && text.endsWith("**");
      },
      run: (view) => toggleInline(view, "**"),
    },
    {
      id: "pandown.italic",
      label: "Italic",
      keybindings: [{ key: "Mod-i" }],
      run: (view) => toggleInline(view, "*"),
    },
    {
      id: "pandown.strikethrough",
      label: "Strikethrough",
      keybindings: [{ key: "Mod-Shift-s" }],
      run: (view) => toggleInline(view, "~~"),
    },
    {
      id: "pandown.inline-code",
      label: "Inline Code",
      keybindings: [{ key: "Mod-`" }],
      run: (view) => toggleInline(view, "`"),
    },
    {
      id: "pandown.heading-1",
      label: "Heading 1",
      keybindings: [{ key: "Mod-Shift-1" }],
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        view.dispatch({
          changes: [{ from: line.from, insert: "# " }],
        });
        return true;
      },
    },
    {
      id: "pandown.heading-2",
      label: "Heading 2",
      keybindings: [{ key: "Mod-Shift-2" }],
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        view.dispatch({
          changes: [{ from: line.from, insert: "## " }],
        });
        return true;
      },
    },
    {
      id: "pandown.heading-3",
      label: "Heading 3",
      keybindings: [{ key: "Mod-Shift-3" }],
      run: (view) => {
        const line = view.state.doc.lineAt(view.state.selection.main.from);
        view.dispatch({
          changes: [{ from: line.from, insert: "### " }],
        });
        return true;
      },
    },
  ],
  ui: [
    { command: "pandown.bold", placement: "toolbar", icon: "bold", group: "formatting", order: 10 },
    { command: "pandown.italic", placement: "toolbar", icon: "italic", group: "formatting", order: 20 },
    { command: "pandown.strikethrough", placement: "toolbar", icon: "strikethrough", group: "formatting", order: 30 },
    { command: "pandown.inline-code", placement: "toolbar", icon: "code", group: "formatting", order: 40 },
    { command: "pandown.heading-1", placement: "toolbar", icon: "heading-1", group: "headings", order: 100 },
    { command: "pandown.heading-2", placement: "toolbar", icon: "heading-2", group: "headings", order: 110 },
    { command: "pandown.heading-3", placement: "toolbar", icon: "heading-3", group: "headings", order: 120 },
  ],
};
