import { markdown } from "@codemirror/lang-markdown";
import { codeFolding } from "@codemirror/language";
import { type Extension } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { type PandownPlugin, pandownPlugins } from "./plugin.ts";
import { pandownTheme } from "./theme.ts";
import { pandownHighlightStyle } from "./highlight.ts";
import { wysiwygExtension } from "./wysiwyg/index.ts";
import { citationDecorationExtension } from "./citation.ts";
import { formattingPlugin } from "./commands/index.ts";
import { registerRenderer } from "./renderers.ts";
import { tablePlugin } from "./table/plugin.ts";
import { mathHoverPlugin } from "./math/math-hover.ts";
import { handleTableEnter } from "./table/table-commands.ts";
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
    blockquoteRenderer, linkRenderer,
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
    pandownPlugins([formattingPlugin, tablePlugin, ...plugins]),
    wysiwygExtension(),
    mathHoverPlugin,
    citations ? citationDecorationExtension : [],
    keymap.of([
      { key: "Enter", run: handleTableEnter },
      // Tab inserts literal tab character (prevent browser focus-traversal)
      { key: "Tab", run: (view) => { const sel = view.state.selection.main; view.dispatch({ changes: { from: sel.from, to: sel.to, insert: "\t" }, selection: { anchor: sel.from + 1 } }); return true; } },
    ]),
  ];
}
