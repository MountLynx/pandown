import { markdown } from "@codemirror/lang-markdown";
import { codeFolding } from "@codemirror/language";
import { Compartment, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { GFM } from "@lezer/markdown";
import { pandownExtensions } from "@pandown/grammar";
import { type PandownPlugin, pandownPlugins } from "./plugin.ts";
import { pandownTheme } from "./theme.ts";
import { pandownHighlightStyle } from "./highlight.ts";
import { wysiwygExtension, type WysiwygConfig } from "./wysiwyg/index.ts";
import { citationDecorationExtension } from "./citation.ts";
import { formattingPlugin } from "./commands/index.ts";
import {
  registerRenderer,
} from "./renderers.ts";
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

export interface PandownEditorConfig extends WysiwygConfig {
  /** Additional plugins contributed by the consumer. */
  plugins?: readonly PandownPlugin[];
  /** When true, citation regex decorations are active. Default: true. */
  citations?: boolean;
}

function registerBuiltinRenderers(): void {
  const renderers = [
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
  ];
  for (const r of renderers) registerRenderer(r);
}

// Register built-in renderers once at module load, not per-view
registerBuiltinRenderers();

// Compartment to toggle WYSIWYG inline collapse at runtime
const wysiwygCompartment = new Compartment();

/**
 * Create the full Pandown editor extension set.
 *
 * Usage:
 *
 * ```ts
 * new EditorView({
 *   state: EditorState.create({
 *     doc: "# Hello",
 *     extensions: [pandownEditor({ enableInlineCollapse: true })],
 *   }),
 * })
 * ```
 */
export function pandownEditor(config: PandownEditorConfig = {}): Extension {
  const {
    plugins = [],
    citations = true,
    ...wysiwygConfig
  } = config;

  const langExtension = markdown({
    extensions: [GFM, pandownExtensions],
  });

  return [
    langExtension,
    pandownHighlightStyle,
    pandownTheme,
    codeFolding(),
    pandownPlugins([formattingPlugin, ...plugins]),
    wysiwygCompartment.of(wysiwygExtension(wysiwygConfig)),
    citations ? citationDecorationExtension : [],
  ];
}

/**
 * Toggle WYSIWYG inline collapse on an existing EditorView.
 * When disabled, the editor shows full Markdown syntax (source mode).
 * Enabled = Typora-style inline marker collapse.
 */
export function setWysiwygEnabled(view: EditorView, enabled: boolean): void {
  view.dispatch({
    effects: wysiwygCompartment.reconfigure(
      enabled
        ? wysiwygExtension({ enableInlineCollapse: true })
        : wysiwygExtension({ enableInlineCollapse: false }),
    ),
  });
}
