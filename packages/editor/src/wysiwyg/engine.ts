import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { RangeSetBuilder, type Range } from "@codemirror/state";
import { getAllRenderers, type Renderer } from "../renderers.ts";

export interface WysiwygConfig {
  /** When false, inline markers are always shown (source mode). */
  enableInlineCollapse?: boolean;
}

/**
 * Build a DecorationSet from all registered renderers over the visible tree.
 */
function buildDecorations(view: EditorView, collapse: boolean): DecorationSet {
  const tree = syntaxTree(view.state);
  const decos: Range<Decoration>[] = [];
  const renderers = getAllRenderers();
  if (renderers.size === 0) return Decoration.none;

  // Collect all syntax nodes
  const nodes: { from: number; to: number; name: string }[] = [];
  tree.iterate({
    enter: (ref) => {
      nodes.push({ from: ref.from, to: ref.to, name: ref.name });
    },
  });

  for (const [nodeType, renderer] of renderers) {
    const matches = nodes.filter((n) => n.name === nodeType);
    for (const m of matches) {
      // Skip decoration if cursor is inside this node (expand markers)
      if (collapse && renderer.scope === "inline") {
        const sel = view.state.selection.main;
        if (sel.from >= m.from && sel.to <= m.to) continue;
      }
      decos.push(...renderer.decorate(m, view.state, nodes));
    }
  }

  // Sort by from position for RangeSet
  decos.sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide);

  const builder = new RangeSetBuilder<Decoration>();
  for (const d of decos) builder.add(d.from, d.to, d.value);
  return builder.finish();
}

class WysiwygPlugin {
  decorations: DecorationSet = Decoration.none;
  private collapse: boolean;

  constructor(view: EditorView, config: WysiwygConfig) {
    this.collapse = config.enableInlineCollapse ?? true;
    this.decorations = buildDecorations(view, this.collapse);
  }

  update(update: ViewUpdate) {
    if (
      update.docChanged ||
      update.viewportChanged ||
      update.selectionSet
    ) {
      this.decorations = buildDecorations(update.view, this.collapse);
    }
  }
}

export function wysiwygExtension(config: WysiwygConfig = {}) {
  return ViewPlugin.define(
    (view) => new WysiwygPlugin(view, config),
    {
      decorations: (plugin) => plugin.decorations,
    },
  );
}
