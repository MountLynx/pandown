import {
  Decoration,
  type DecorationSet,
  EditorView,
  hoverTooltip,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { RangeSetBuilder } from "@codemirror/state";

/**
 * Pandoc citation pattern: [@key], [-@key], [@a; @b], [@key, p.42], -@key
 * Same pattern as md-cite / markra citation systems, plus a word-boundary
 * guard on the bare `@key` branch so `user@example.com` is not a citation
 * (the `@` must not be preceded by a word character).
 */
export const CITATION_PATTERN =
  /\[-?@[A-Za-z][\w:.\-+]*(?:\s*;\s*-?@[A-Za-z][\w:.\-+]*)*[^\]]*\]|(?<![\w@])-?@[A-Za-z][\w:.\-+]*/g;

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

/**
 * CodeMirror hover tooltip: hovering a citation marker ([@key] / @key)
 * calls getDetail(ids) and shows the returned full citation text.
 */
export function citationHover(
  getDetail: (ids: string[]) => string | undefined,
) {
  return hoverTooltip((view, pos) => {
    const line = view.state.doc.lineAt(pos);
    const rel = pos - line.from;
    const matches: { from: number; to: number }[] = [];
    const pattern = new RegExp(CITATION_PATTERN.source, "g");
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line.text)) !== null) {
      matches.push({ from: match.index, to: match.index + match[0].length });
    }
    const hit = matches.find((r) => rel >= r.from && rel <= r.to);
    if (!hit) return null;
    const ids = extractCitekeys(line.text.slice(hit.from, hit.to));
    if (ids.length === 0) return null;
    const detail = getDetail(ids);
    if (!detail) return null;
    return {
      pos: line.from + hit.from,
      end: line.from + hit.to,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-pandown-citation-tooltip";
        dom.textContent = detail;
        return { dom };
      },
    };
  });
}
