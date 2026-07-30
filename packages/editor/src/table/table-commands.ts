import { EditorSelection, EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { findTableBlock } from "./table-detect.ts";
import { alignTable } from "./table-align.ts";

/** Module-level flag for auto-align on edit. */
let _autoAlignEnabled = false;

export function setAutoAlignEnabled(enabled: boolean): void {
  _autoAlignEnabled = enabled;
}

export function isAutoAlignEnabled(): boolean {
  return _autoAlignEnabled;
}

/** Apply alignment to the table at the cursor, return true if modified. */
function applyAlignment(view: EditorView): boolean {
  const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
  const block = findTableBlock(view.state.doc, cursorLine);
  if (!block || block.separatorIndex < 0) return false;

  const aligned = alignTable(view.state.doc, block);
  if (!aligned) return false;

  view.dispatch({
    changes: { from: aligned.from, to: aligned.to, insert: aligned.lines.join("\n") },
  });
  return true;
}

/** Find which cell the cursor is in (0-based column index). */
function cursorColumn(view: EditorView): number {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const text = line.text;
  const pos = view.state.selection.main.head - line.from;
  // Find the | pair surrounding the cursor
  let col = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "|") {
      if (i > pos) break;
      col++;
    }
  }
  return Math.max(0, col - 1);
}

/**
 * Enter key handler inside a table.
 * - If the current row is empty (only pipes/spaces), let Enter propagate (exit table).
 * - Otherwise, insert a new empty row after current, then realign.
 */
export function handleTableEnter(view: EditorView): boolean {
  const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
  const block = findTableBlock(view.state.doc, cursorLine);
  if (!block || block.separatorIndex < 0) return false;

  const currentLine = view.state.doc.line(cursorLine);

  // Check if current row is empty (only pipes and whitespace)
  const isEmptyRow = /^\s*\|[\s|]*\|\s*$/.test(currentLine.text) &&
    currentLine.text.replace(/[\s|]/g, "").length < 2;

  // Let Enter propagate (exit table) on an empty row
  if (isEmptyRow) return false;

  // Build the new document text with row inserted
  const sepLine = view.state.doc.line(block.startLine + block.separatorIndex);
  const colCount = sepLine.text.split("|").length - 2;
  const emptyCells = Array(colCount).fill("");
  const emptyRow = `| ${emptyCells.join(" | ")} |`;

  // Build new document text with empty row inserted
  const newDocText =
    view.state.doc.sliceString(0, currentLine.to) +
    "\n" + emptyRow +
    view.state.doc.sliceString(currentLine.to);

  // Create a temporary doc to align (synchronous, no DOM needed)
  const tempDoc = EditorState.create({ doc: newDocText }).doc;

  const newBlock = findTableBlock(tempDoc, cursorLine + 1);
  if (!newBlock || newBlock.separatorIndex < 0) return false;

  const aligned = alignTable(tempDoc, newBlock);
  if (!aligned) return false;

  // Single dispatch: replace original table block with aligned text
  const firstOrig = view.state.doc.line(block.startLine);
  const lastOrig = view.state.doc.line(block.endLine);
  view.dispatch({
    changes: {
      from: firstOrig.from,
      to: lastOrig.to,
      insert: aligned.lines.join("\n"),
    },
    selection: { anchor: firstOrig.from + 2 },
  });
  return true;
}

/**
 * Tab key handler: move to next cell. If at last cell, add new row.
 */
export function handleTableTab(view: EditorView): boolean {
  const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
  const block = findTableBlock(view.state.doc, cursorLine);
  if (!block || block.separatorIndex < 0) return false;

  const currentLine = view.state.doc.lineAt(view.state.selection.main.head);
  const col = cursorColumn(view);
  const sepLine = view.state.doc.line(block.startLine + block.separatorIndex);
  const colCount = sepLine.text.split("|").length - 2;

  if (col >= colCount - 1) {
    // Last column: Add new row after current, move to start
    const emptyCells = Array(colCount).fill("");
    const emptyRow = `| ${emptyCells.join(" | ")} |`;
    view.dispatch({
      changes: { from: currentLine.to, insert: "\n" + emptyRow },
      selection: { anchor: currentLine.to + 2 }, // after newline + first |
    });
  } else {
    // Move to next cell — find the next | after cursor
    const text = currentLine.text;
    const cursorPos = view.state.selection.main.head - currentLine.from;
    const nextPipe = text.indexOf("|", cursorPos + 1);
    if (nextPipe >= 0) {
      view.dispatch({
        selection: { anchor: currentLine.from + nextPipe + 1 },
      });
    }
  }

  applyAlignment(view);
  return true;
}

/**
 * Paste handler: if clipboard contains `|`, parse as table rows
 * and merge into the current table, then realign.
 */
export function handleTablePaste(
  view: EditorView,
  event: ClipboardEvent,
): boolean {
  const text = event.clipboardData?.getData("text/plain");
  if (!text || !text.includes("|")) return false;

  const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
  const block = findTableBlock(view.state.doc, cursorLine);
  if (!block || block.separatorIndex < 0) return false;

  event.preventDefault();
  const cursorPos = view.state.selection.main.head;

  // Paste the text at cursor
  view.dispatch({
    changes: { from: cursorPos, insert: text },
  });

  // Realign
  applyAlignment(view);
  return true;
}
