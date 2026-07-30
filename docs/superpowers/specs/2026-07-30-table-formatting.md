# Pandown Table Formatting Assistant

**Date**: 2026-07-30
**Status**: Draft
**Stack**: CodeMirror 6, TypeScript

## 1. Overview

Source-level table auto-formatting for GFM tables. When the user types inside a table, pipes are
automatically aligned by padding cells with spaces — the actual document content is modified, not
just visual decoration.

### Trigger Summary

| Trigger | Behavior | Default |
|---|---|---|
| Enter in table row | Insert new empty row → realign all rows | On |
| Tab in table row | Jump to next column → realign (last col adds row) | On |
| Edit debounced auto-align | 500ms debounce → detect column width changes → realign | Off (settings toggle) |
| Paste multi-row table data | Parse + merge → realign | On |
| Enter outside table | Normal newline, no table interaction | — |

## 2. File Structure

```
packages/editor/src/
├── table/
│   ├── index.ts            # Barrel export
│   ├── table-align.ts      # Align algorithm (pure function, fully testable)
│   ├── table-detect.ts     # Table block detection (is cursor inside a table?)
│   └── table-commands.ts   # Enter / Tab / paste handlers as CodeMirror commands
```

## 3. Algorithm

### 3.1 Table Detection (`table-detect.ts`)

```typescript
interface TableBlock {
  /** Line numbers (1-based, inclusive). */
  startLine: number;
  endLine: number;
  /** The separator row index within the block (-1 if none). */
  separatorIndex: number;
}

/**
 * Starting from `cursorLine`, scan upward/downward to find
 * the contiguous block of lines starting with `|`.
 */
function findTableBlock(doc: Text, cursorLine: number): TableBlock | null;
```

- A table row starts with `|` (optional leading whitespace allowed)
- The separator row matches `|` + dashes with optional colons
- Returns `null` if cursor is not inside a table

### 3.2 Align Algorithm (`table-align.ts`)

```typescript
interface AlignedTable {
  /** Formatted lines (each including trailing newline). */
  lines: string[];
  /** Range to replace in the document. */
  from: number;
  to: number;
}

/**
 * Parse and re-align a table block.
 *
 * 1. Split each row by `|` into cells
 * 2. Trim each cell, compute max width per column
 * 3. Rebuild: `| cell1 | cell2 | ... |`
 *    - Each cell padded to max column width + 1 space on each side
 *    - Separator row dashes adjusted to max(3, column width)
 *    - Alignment colons (`:---` `:---:` `---:`) preserved
 * 4. Return the replacement range and formatted text
 */
function alignTable(doc: Text, table: TableBlock): AlignedTable;
```

Edge cases:
- **Single-row table** (no separator): don't touch it (invalid GFM per spec)
- **Inconsistent column count**: pad with empty cells to max column count
- **Trailing `|`**: always present (GFM convention)
- **Leading whitespace on first `|`**: preserved for indented tables
- **Alignment colons**: `|---|` → `|------|`, `|:---|` → `|:-----|`, `|:---:|` → `|:-----:|`

### 3.3 Commands (`table-commands.ts`)

```typescript
/**
 * Enter key handler inside a table.
 * - Calculates cursor column, inserts a new empty row,
 *   then re-aligns the entire table.
 */
function handleTableEnter(view: EditorView): boolean;

/**
 * Tab key handler inside a table.
 * - Moves cursor to next cell (or to the first cell of a new row
 *   if at the last cell).
 * - Realigns after the move.
 */
function handleTableTab(view: EditorView): boolean;

/**
 * Paste handler — if pasted content contains `|`, parse it as
 * table rows and merge into the current table, then realign.
 */
function handleTablePaste(view: EditorView, event: ClipboardEvent): boolean;

/**
 * Debounced auto-align (for the settings toggle).
 * Called from EditorView.updateListener after doc changes.
 */
function scheduleAutoAlign(view: EditorView): void;
```

## 4. Integration

The table commands are registered via plugin system:

```typescript
export const tablePlugin: PandownPlugin = {
  id: "pandown.table",
  extension: [], // no decoration needed
  commands: [
    {
      id: "pandown.table-enter",
      label: "Table Enter",
      run: handleTableEnter,
    },
    {
      id: "pandown.table-tab",
      label: "Table Tab",
      run: handleTableTab,
    },
  ],
};
```

CodeMirror keybindings override `Enter` and `Tab` only when the cursor is
inside a table block (checked in the handler, returns `false` to propagate).

```typescript
const tableKeyBindings = [
  { key: "Enter", run: handleTableEnter },
  { key: "Tab", run: handleTableTab },
];
```

## 5. Testing

| File | Tests | Focus |
|---|---|---|
| `table-align.test.ts` | ~8 tests | Basic 3x3, uneven cells, separator width, alignment colons, single row (skip), empty cells |
| `table-detect.test.ts` | ~4 tests | Basic table, outside table, adjacent non-table lines, separator detection |
| `table-commands.test.ts` | ~4 tests | Enter inserts row, Tab jumps column, Tab at last column adds row, paste merges |

All pure function tests — no DOM needed.

## 6. Settings

A single boolean toggle in the SettingsPanel:

> **编辑时自动对齐表格** — 编辑表格内容后自动重新对齐（默认关闭）

Stored in a simple module-level flag until the settings persistence system
is built.

## 7. Scope & Non-Goals

**In scope:**
- GFM pipe table formatting
- Enter/Tab handlers
- Optional debounced auto-align
- Paste merge

**Explicitly out of scope (Phase 1):**
- No visual table rendering widget
- No column drag-to-resize
- No row/column add/delete buttons
- No alignment popup (colons in separator row are preserved)
- No cell selection with keyboard navigation beyond Tab
