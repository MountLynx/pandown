import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { renderInline } from "./inline.ts";

export interface BlockHandler {
  (state: EditorState, from: number, to: number): string;
}

/**
 * Render block-level content. Walks the top-level tree,
 * dispatching each block node to its handler.
 */
export function renderBlocks(state: EditorState, from: number, to: number): string {
  const tree = syntaxTree(state);
  const parts: string[] = [];
  let last = from;

  tree.iterate({
    from, to,
    enter: (node) => {
      if (node.from < from) return;
      if (node.from >= to) return false;
      if (node.from > last) {
        parts.push(renderInline(state, last, node.from));
      }

      const handler = blockHandlers[node.name];
      if (handler) {
        parts.push(handler(state, node.from, node.to));
        last = node.to;
        return false;
      }
    },
  });

  if (last < to) {
    parts.push(renderInline(state, last, to));
  }

  return parts.join("\n");
}

const blockHandlers: Record<string, BlockHandler> = {};

function register(name: string, handler: BlockHandler) {
  blockHandlers[name] = handler;
}

// Document (root node) doesn't need a handler — renderBlocks
// iterates the top-level tree directly.

for (let i = 1; i <= 6; i++) {
  const level = i;
  register(`ATXHeading${i}`, (state, from, to) => {
    // Skip the # markers
    const line = state.doc.lineAt(from);
    const contentStart = line.from + line.text.search(/[^#\s]/);
    return `<h${level}>${renderInline(state, contentStart, to)}</h${level}>`;
  });
  register(`SetextHeading${i}`, (state, from, to) => {
    const line = state.doc.lineAt(from);
    return `<h${level}>${renderInline(state, line.from, line.to)}</h${level}>`;
  });
}

register("Paragraph", (state, from, to) => {
  // Don't wrap in <p> if it's inside a list item or blockquote
  const parent = findParent(state, from);
  if (parent === "ListItem" || parent === "Blockquote") {
    return renderInline(state, from, to);
  }
  return `<p>${renderInline(state, from, to)}</p>`;
});

register("Blockquote", (state, from, to) => {
  const inner = stripMarkers(state, from, to, ">");
  return `<blockquote>${renderBlocks(state, inner.from, inner.to)}</blockquote>`;
});

register("FencedCode", (state, from, to) => {
  const lines = state.doc.sliceString(from, to);
  // Strip the fence markers (```) and language tag
  const text = lines.replace(/^```\w*\n?/, "").replace(/\n```\s*$/, "");
  return `<pre><code>${escapeHtml(text)}</code></pre>`;
});

register("HorizontalRule", () => "<hr>");

// List handling — uses BulletList / OrderedList nodes
register("BulletList", (state, from, to) => {
  return `<ul>${renderListItems(state, from, to)}</ul>`;
});

register("OrderedList", (state, from, to) => {
  return `<ol>${renderListItems(state, from, to)}</ol>`;
});

register("ListItem", (state, from, to) => {
  const content = renderBlocks(state, from, to);
  return `<li>${content}</li>`;
});

register("Table", (state, from, to) => {
  return renderTable(state, from, to);
});

// ── Helpers ──────────────────────────────

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function findParent(state: EditorState, pos: number): string | null {
  const tree = syntaxTree(state);
  let parent: string | null = null;
  tree.iterate({
    enter: (node) => {
      if (node.from <= pos && node.to >= pos && node.name !== "Document") {
        parent = node.name;
      }
    },
  });
  return parent;
}

function stripMarkers(
  state: EditorState,
  from: number,
  to: number,
  marker: string,
): { from: number; to: number } {
  const text = state.doc.sliceString(from, to);
  const lines = text.split("\n");
  let adjustedFrom = from;

  // Compute the character offset after stripping the first line's marker
  if (lines.length > 0) {
    const stripped = lines[0].replace(new RegExp(`^\\s*\\${marker}\\s?`), "");
    const diff = lines[0].length - stripped.length;
    adjustedFrom = from + diff;
  }

  return { from: adjustedFrom, to };
}

function renderTable(state: EditorState, from: number, to: number): string {
  const text = state.doc.sliceString(from, to);
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length < 2) return escapeHtml(text);

  const rows = lines.map((l) => {
    // Split by |, trim each cell, remove leading/trailing empty cells
    // from the delimiter splitting, but preserve intentional empty cells
    const cells = l.split("|").map((c) => c.trim());
    if (cells[0] === "") cells.shift();
    if (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
    return cells;
  });

  const maxCols = Math.max(...rows.map((r) => r.length));
  let html = "<table>";

  // First row + second row (separator) → thead
  if (rows.length >= 2) {
    html += "<thead><tr>";
    for (let c = 0; c < Math.max(rows[0].length, maxCols); c++) {
      html += `<th>${escapeHtml(rows[0][c] || "")}</th>`;
    }
    html += "</tr></thead>";
  }

  // Remaining rows → tbody
  html += "<tbody>";
  for (let r = 2; r < rows.length; r++) {
    html += "<tr>";
    for (let c = 0; c < maxCols; c++) {
      html += `<td>${escapeHtml(rows[r][c] || "")}</td>`;
    }
    html += "</tr>";
  }
  html += "</tbody></table>";

  return html;
}

function renderListItems(state: EditorState, from: number, to: number): string {
  // List items are handled by the ListItem node handler
  return renderBlocks(state, from, to);
}
