// Grammar re-exports
export { pandocSuperscript, pandocSubscript, pandocCitation } from "@pandown/grammar";

// Plugin system
export {
  definePandownPlugin,
  pandownPlugins,
  runPandownCommand,
  listPandownUi,
  searchPandownUi,
  listPandownPlugins,
  type PandownPlugin,
  type PandownCommand,
  type PandownUiContribution,
  type PandownUiAction,
  type PandownUiPlacement,
  type PandownKeyBinding,
} from "./plugin.ts";

// Renderer system
export {
  registerRenderer,
  getRenderer,
  getAllRenderers,
  type Renderer,
} from "./renderers.ts";

// WYSIWYG
export {
  wysiwygExtension,
  emphasisRenderer,
  strongRenderer,
  strikethroughRenderer,
  inlineCodeRenderer,
  superscriptRenderer,
  subscriptRenderer,
  headingRenderer,
  blockquoteRenderer,
} from "./wysiwyg/index.ts";

// Citation
export {
  citationDecorationExtension,
  citationHover,
  CITATION_PATTERN,
  extractCitekeys,
} from "./citation.ts";

// Theme + Highlight
export {
  pandownTheme,
  pandownLineNumbers,
  pandownLineSpacing,
  pandownFocusMode,
  lineSpacingPaddingEm,
  PANDOWN_LINE_SPACING_MIN,
  PANDOWN_LINE_SPACING_MAX,
} from "./theme.ts";
export { pandownHighlightStyle } from "./highlight.ts";

// Commands
export { formattingPlugin } from "./commands/index.ts";

// Table
export { tablePlugin } from "./table/plugin.ts";
export {
  handleTableEnter,
  handleTableTab,
  handleTablePaste,
  setAutoAlignEnabled,
  isAutoAlignEnabled,
} from "./table/index.ts";

// Math
export { mathHoverPlugin, findMathRanges, renderMathToHtml } from "./math/index.ts";

// Preview renderer
export {
  renderPreview,
  renderLineText,
  type CitationRenderer,
  type CitationRequest,
  type RenderPreviewOptions,
} from "./preview-renderer/index.ts";

// Diff gutter（git 行级 diff 提示）
export {
  parseUnifiedDiff,
  type DiffLineType,
  type DiffRange,
} from "./diff/parse-unified-diff.ts";
export { diffGutterExtension, setDiffRanges } from "./diff/diff-gutter.ts";

// Main editor factory
export { pandownEditor, type PandownEditorConfig } from "./editor.ts";
