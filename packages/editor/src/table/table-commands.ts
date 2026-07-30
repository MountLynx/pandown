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
 * - If the current row is empty → replace it with a blank line (exit table).
 * - Otherwise → insert a new row after current, align, place cursor in first cell.
 */
export function handleTableEnter(view: EditorView): boolean {
  const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
  const block = findTableBlock(view.state.doc, cursorLine);
  if (!block || block.separatorIndex < 0) return false;

  const currentLine = view.state.doc.line(cursorLine);

  // Empty row at end of table → replace with blank line + extra newline (exit table with gap)
  const isEmptyRow = /^\s*\|[\s|]*\|\s*$/.test(currentLine.text) &&
    currentLine.text.replace(/[\s|]/g, "").length < 2;
  if (isEmptyRow) {
    view.dispatch({
      changes: { from: currentLine.from, to: currentLine.to, insert: "\n" },
      selection: { anchor: currentLine.from + 1 },
    });
    return true;
  }

  // Not empty → insert new row after current, align
  const sepLine = view.state.doc.line(block.startLine + block.separatorIndex);
  const colCount = sepLine.text.split("|").length - 2;
  const emptyCells = Array(colCount).fill("");
  const emptyRow = `| ${emptyCells.join(" | ")} |`;

  // Simulate the inserted document for alignment
  const newDocText =
    view.state.doc.sliceString(0, currentLine.to) +
    "\n" + emptyRow +
    view.state.doc.sliceString(currentLine.to);

  const tempDoc = EditorState.create({ doc: newDocText }).doc;
  const newBlock = findTableBlock(tempDoc, cursorLine + 1);
  if (!newBlock || newBlock.separatorIndex < 0) return false;

  const aligned = alignTable(tempDoc, newBlock);
  if (!aligned) return false;

  // Replace original table block with aligned text
  const firstOrig = view.state.doc.line(block.startLine);
  const lastOrig = view.state.doc.line(block.endLine);

  // Cursor position: start of the newly inserted row (index cursorLine - block.startLine + 1)
  const newRowIdx = cursorLine - block.startLine + 1;
  let cursorPos = firstOrig.from;
  for (let i = 0; i < newRowIdx && i < aligned.lines.length; i++) {
    cursorPos += aligned.lines[i].length + 1; // +1 for \n
  }

  view.dispatch({
    changes: {
      from: firstOrig.from,
      to: lastOrig.to,
      insert: aligned.lines.join("\n"),
    },
    selection: { anchor: cursorPos + 2 }, // skip "| "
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
    // Last column: Add new row after current, use single-transaction alignment
    const emptyCells = Array(colCount).fill("");
    const emptyRow = `| ${emptyCells.join(" | ")} |`;
    const newDocText =
      view.state.doc.sliceString(0, currentLine.to) +
      "\n" + emptyRow +
      view.state.doc.sliceString(currentLine.to);
    const tempDoc = EditorState.create({ doc: newDocText }).doc;
    const newBlock = findTableBlock(tempDoc, cursorLine + 1);
    if (!newBlock || newBlock.separatorIndex < 0) return false;
    const aligned = alignTable(tempDoc, newBlock);
    if (!aligned) return false;
    const firstOrig = view.state.doc.line(block.startLine);
    const lastOrig = view.state.doc.line(block.endLine);
    // The new row is at index cursorLine - block.startLine + 1
    const newRowIdx = cursorLine - block.startLine + 1;
    let cursorPos = firstOrig.from;
    for (let i = 0; i < newRowIdx && i < aligned.lines.length; i++) {
      cursorPos += aligned.lines[i].length + 1;
    }
    view.dispatch({
      changes: { from: firstOrig.from, to: lastOrig.to, insert: aligned.lines.join("\n") },
      selection: { anchor: cursorPos + 2 },
    });
    return true;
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
    // Realign after cursor move (single dispatch, same doc)
    applyAlignment(view);
    return true;
  }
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
