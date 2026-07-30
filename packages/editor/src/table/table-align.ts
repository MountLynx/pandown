import type { Text } from "@codemirror/state";
import type { TableBlock } from "./table-detect.ts";

export interface AlignedTable {
  /** Formatted lines (without trailing newlines). */
  readonly lines: readonly string[];
  /** Start offset in document. */
  readonly from: number;
  /** End offset in document. */
  readonly to: number;
}

/** Split a table row string into cell contents (trimmed). */
function splitCells(row: string): string[] {
  const parts = row.split("|");
  // First and last parts are empty if row starts/ends with |
  const cells: string[] = [];
  // Slice(1, -1) skips leading/trailing empty splits from outer pipes
  const inner = parts.length > 2 ? parts.slice(1, -1) : parts;
  for (const c of inner) cells.push(c.trim());
  return cells;
}

/** Get the visual width of a cell (accounting for alignment colons). */
function cellWidth(cell: string): number {
  return cell.replace(/^:?(-*):?$/, (_, dashes) => dashes || "").length || cell.length;
}

/** Check if a row looks like a separator (only dashes, colons, spaces inside pipes). */
function isSeparatorRow(row: string): boolean {
  const inner = row.replace(/\s*\|\s*/g, "");
  return /^[-:\s]+$/.test(inner) && inner.includes("-");
}

/**
 * Given a separator cell content (`---`, `:---`, `:---:`, `---:`),
 * produce a padded version matching `width`.
 */
function padSeparatorCell(cell: string, width: number): string {
  const leftColon = cell.startsWith(":");
  const rightColon = cell.endsWith(":");
  const padCount = Math.max(width, 3);
  if (leftColon && rightColon) return `:${"-".repeat(padCount)}:`;
  if (leftColon) return `:${"-".repeat(padCount)}`;
  if (rightColon) return `${"-".repeat(padCount)}:`;
  return "-".repeat(padCount);
}

/** Extract leading whitespace from a line. */
function leadingWhitespace(line: string): string {
  const m = line.match(/^(\s*)/);
  return m ? m[1] : "";
}

/**
 * Parse and re-align a table block.
 *
 * 1. Split each row into cells, trim contents
 * 2. Rebuild each row with proper spacing
 * 3. Return the replacement range
 */
export function alignTable(doc: Text, block: TableBlock): AlignedTable {
  const rows: string[] = [];
  for (let i = block.startLine; i <= block.endLine; i++) {
    rows.push(doc.line(i).text);
  }

  if (rows.length < 2) {
    // Single row — no separator, skip
    const line = doc.line(block.startLine);
    return { lines: [line.text], from: line.from, to: line.to };
  }

  // Parse all rows into cell arrays
  const parsed: string[][] = rows.map(splitCells);
  const isSep: boolean[] = rows.map(isSeparatorRow);

  // Extract leading whitespace per row
  const ws: string[] = rows.map(leadingWhitespace);

  // Build formatted rows
  const formatted: string[] = [];

  // Compute max width per column across ALL rows (including separator)
  const maxCols = Math.max(...parsed.map((c) => c.length));
  const colWidths: number[] = Array(maxCols).fill(0);
  for (let r = 0; r < parsed.length; r++) {
    const cells = parsed[r];
    for (let c = 0; c < cells.length; c++) {
      const w = isSep[r] ? cellWidth(cells[c]) : cells[c].length;
      colWidths[c] = Math.max(colWidths[c], w);
    }
  }
  // Ensure min column width of 3 for tables with a separator
  if (isSep.some(Boolean)) {
    for (let c = 0; c < maxCols; c++) colWidths[c] = Math.max(colWidths[c], 3);
  }

  // Pad all rows to same column count
  for (const cells of parsed) {
    while (cells.length < maxCols) cells.push("");
  }

  for (let r = 0; r < parsed.length; r++) {
    const cells = parsed[r];
    const parts: string[] = [];
    for (let c = 0; c < cells.length; c++) {
      if (isSep[r]) {
        // Separator: no spaces around cells, but dash count = width + 2
        // to match data cells which have ` content ` (space on each side)
        parts.push(padSeparatorCell(cells[c], colWidths[c] + 2));
      } else {
        parts.push((cells[c] || "").padEnd(colWidths[c]));
      }
    }
    // Separator: |------|  (no spaces, standard GFM)
    // Data:      | col   |  (with spaces)
    formatted.push(
      isSep[r]
        ? `${ws[r]}|${parts.join("|")}|`
        : `${ws[r]}| ${parts.join(" | ")} |`,
    );
  }

  const firstLine = doc.line(block.startLine);
  const lastLine = doc.line(block.endLine);

  return {
    lines: formatted,
    from: firstLine.from,
    to: lastLine.to,
  };
}
