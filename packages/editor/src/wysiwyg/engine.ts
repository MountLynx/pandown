import { syntaxTree } from "@codemirror/language";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { RangeSetBuilder, type Range } from "@codemirror/state";
import { getAllRenderers } from "../renderers.ts";

/**
 * Build a DecorationSet from all registered renderers over the visible tree.
 */
function buildDecorations(view: EditorView): DecorationSet {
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
      decos.push(...renderer.decorate(m, view.state, nodes));
    }
  }

  // Sort by from position for RangeSet
  decos.sort(
    (a, b) => a.from - b.from || a.value.startSide - b.value.startSide,
  );

  const builder = new RangeSetBuilder<Decoration>();
  for (const d of decos) builder.add(d.from, d.to, d.value);
  return builder.finish();
}

class WysiwygPlugin {
  decorations: DecorationSet = Decoration.none;

  constructor(view: EditorView) {
    this.decorations = buildDecorations(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = buildDecorations(update.view);
    }
  }
}

/**
 * GhostWrite-style WYSIWYG extension.
 * Syntax markers (**, *, ~~, `, ^, ~, #, >) are faded but visible;
 * content between them is rendered with its semantic style (bold, italic, etc.).
 * No cursor-based expand/collapse logic — source is always readable.
 */
export function wysiwygExtension() {
  return ViewPlugin.define(
    (view) => new WysiwygPlugin(view),
    {
      decorations: (plugin) => plugin.decorations,
    },
  );
}
