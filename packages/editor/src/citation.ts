import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { RangeSetBuilder } from "@codemirror/state";

/**
 * Pandoc citation pattern: [@key], [-@key], [@a; @b], [@key, p.42], -@key
 * Same pattern as md-cite / markra citation systems.
 */
export const CITATION_PATTERN =
  /\[-?@[A-Za-z][\w:.\-+]*(?:\s*;\s*-?@[A-Za-z][\w:.\-+]*)*[^\]]*\]|-?@[A-Za-z][\w:.\-+]*/g;

function parseCitekeysFromMatch(matchText: string): string[] {
  const inner = matchText.startsWith("[") ? matchText.slice(1, -1) : matchText;
  const keys: string[] = [];
  for (const part of inner.split(";")) {
    const match = part.match(/@([A-Za-z][\w:.\-+]*)/);
    if (match) keys.push(match[1]);
  }
  return keys;
}

/** Extract unique citekeys from text (used by hover, preview, and the panel). */
export function extractCitekeys(text: string): string[] {
  const keys = new Set<string>();
  const pattern = new RegExp(CITATION_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    for (const key of parseCitekeysFromMatch(match[0])) keys.add(key);
  }
  return [...keys];
}

function buildCitationDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = view.state.doc.toString();
  const pattern = new RegExp(CITATION_PATTERN.source, "g");
  let match: RegExpExecArray | null;

  const deco = Decoration.mark({ class: "cm-pandown-citation" });

  while ((match = pattern.exec(text)) !== null) {
    const from = match.index;
    const to = match.index + match[0].length;
    builder.add(from, to, deco);
  }

  return builder.finish();
}

class CitationPlugin {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = buildCitationDecorations(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = buildCitationDecorations(update.view);
    }
  }
}

export const citationDecorationExtension = ViewPlugin.fromClass(
  CitationPlugin,
  {
    decorations: (plugin) => plugin.decorations,
  },
);
