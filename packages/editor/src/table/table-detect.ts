import type { Text } from "@codemirror/state";

export interface TableBlock {
  /** 1-based start line (inclusive). */
  readonly startLine: number;
  /** 1-based end line (inclusive). */
  readonly endLine: number;
  /** Index within the block of the separator row (0-based, -1 if none). */
  readonly separatorIndex: number;
}

/** A separator row: starts/ends with |, contains only -, :, |, and whitespace. */
function isSeparatorRow(text: string): boolean {
  const withoutPipes = text.replace(/\s*\|\s*/g, "");
  return /^[-:\s]+$/.test(withoutPipes) && withoutPipes.includes("-");
}

function isTableRow(text: string): boolean {
  return /^\s*\|/.test(text);
}

/**
 * Starting from `cursorLine` (1-based), scan upward and downward
 * to find a contiguous block of lines starting with `|`.
 * Returns `null` if the cursor is not inside a table.
 */
export function findTableBlock(
  doc: Text,
  cursorLine: number,
): TableBlock | null {
  if (cursorLine < 1 || cursorLine > doc.lines) return null;

  // Must be on a table row to start
  if (!isTableRow(doc.line(cursorLine).text)) return null;

  let startLine = cursorLine;
  while (startLine > 1 && isTableRow(doc.line(startLine - 1).text)) {
    startLine--;
  }

  let endLine = cursorLine;
  while (endLine < doc.lines && isTableRow(doc.line(endLine + 1).text)) {
    endLine++;
  }

  // Find separator
  let separatorIndex = -1;
  for (let i = startLine; i <= endLine; i++) {
    if (isSeparatorRow(doc.line(i).text)) {
      separatorIndex = i - startLine;
      break;
    }
  }

  // No separator means it's not a valid table
  if (separatorIndex === -1) return null;

  return { startLine, endLine, separatorIndex };
}
