import { markdown } from "@codemirror/lang-markdown";
import { codeFolding } from "@codemirror/language";
import { type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { history, historyKeymap } from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import { syntaxTree } from "@codemirror/language";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { type PandownPlugin, pandownPlugins } from "./plugin.ts";
import { pandownTheme } from "./theme.ts";
import { pandownHighlightStyle } from "./highlight.ts";
import { wysiwygExtension } from "./wysiwyg/index.ts";
import { htmlRenderer } from "./wysiwyg/html-renderers.ts";
import { citationDecorationExtension } from "./citation.ts";
import { formattingPlugin } from "./commands/index.ts";
import { replaceToggleExtension, toggleReplaceRow } from "./replace-toggle.ts";
import { registerRenderer } from "./renderers.ts";
import { tablePlugin } from "./table/plugin.ts";
import { mathHoverPlugin } from "./math/math-hover.ts";
import { handleTableEnter, handleTableTab } from "./table/table-commands.ts";
import {
  emphasisRenderer,
  strongRenderer,
  strikethroughRenderer,
  inlineCodeRenderer,
  superscriptRenderer,
  subscriptRenderer,
  headingRenderer,
  heading2Renderer,
  heading3Renderer,
  heading4Renderer,
  heading5Renderer,
  heading6Renderer,
  blockquoteRenderer,
  linkRenderer,
} from "./wysiwyg/index.ts";

export interface PandownEditorConfig {
  /** Additional plugins contributed by the consumer. */
  plugins?: readonly PandownPlugin[];
  /** When true, citation regex decorations are active. Default: true. */
  citations?: boolean;
}

function registerBuiltinRenderers(): void {
  const renderers = [
    emphasisRenderer, strongRenderer, strikethroughRenderer,
    inlineCodeRenderer, superscriptRenderer, subscriptRenderer,
    headingRenderer, heading2Renderer, heading3Renderer,
    heading4Renderer, heading5Renderer, heading6Renderer,
    blockquoteRenderer, linkRenderer, htmlRenderer,
  ];
  for (const r of renderers) registerRenderer(r);
}

registerBuiltinRenderers();

/**
 * Create the full Pandown editor extension set.
 *
 * GhostWrite-style WYSIWYG: syntax markers are faded but visible,
 * content renders with semantic styles.
 *
 * Usage:
 * ```ts
 * new EditorView({
 *   state: EditorState.create({
 *     doc: "# Hello",
 *     extensions: [pandownEditor()],
 *   }),
 * })
 * ```
 */
export function pandownEditor(config: PandownEditorConfig = {}): Extension {
  const { plugins = [], citations = true } = config;

  return [
    markdown({ extensions: [GFM, pandownExtensions] }),
    pandownHighlightStyle,
    pandownTheme,
    codeFolding(),
    EditorView.lineWrapping,
    // Undo/redo via CodeMirror's own history. Without this, Ctrl+Z falls
    // through to the WebView's native undo, which mutates the DOM at stale
    // positions and undoes unrelated native edits (e.g. sidebar inputs).
    history(),
    keymap.of(historyKeymap),
    // Ctrl+F: CodeMirror's own search panel. Without it, Ctrl+F falls
    // through to the WebView's native find-in-page, which searches only
    // the rendered DOM — matching sidebar UI and missing text outside the
    // editor viewport (CodeMirror only renders visible lines).
    search({ top: true }),
    keymap.of(searchKeymap),
    replaceToggleExtension,
    pandownPlugins([formattingPlugin, tablePlugin, ...plugins]),
    wysiwygExtension(),
    mathHoverPlugin,
    citations ? citationDecorationExtension : [],
    keymap.of([
      { key: "Enter", run: handleTableEnter },
      // Alt+R: VS Code 同款，切换搜索面板替换行的展开/收起
      { key: "Alt-r", run: toggleReplaceRow },
      // Tab: context-aware — table → next cell, code/list → 4-space indent, else → tab
      { key: "Tab", run: (view) => {
        const pos = view.state.selection.main.from;
        const tree = syntaxTree(view.state);
        let node = tree.resolve(pos, -1);
        let ctx = "";
        while (node) {
          const n = node.name;
          if (n.startsWith("Table") || n === "Table") ctx = "table";
          else if (n === "FencedCode" || n === "CodeBlock") ctx = "code";
          else if (n === "BulletList" || n === "OrderedList" || n === "ListItem") ctx = "list";
          node = node.parent as any;
        }
        if (ctx === "table") return handleTableTab(view);
        if (ctx === "code" || ctx === "list") {
          const line = view.state.doc.lineAt(pos);
          view.dispatch({ changes: { from: line.from, insert: "    " } });
          return true;
        }
        view.dispatch({ changes: { from: pos, insert: "\t" }, selection: { anchor: pos + 1 } });
        return true;
      } },
    ]),
  ];
}
