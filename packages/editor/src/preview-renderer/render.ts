import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { renderBlocks } from "./block.ts";
import { htmlShell } from "./template.ts";

/**
 * Render the full editor state to an HTML preview string.
 * Uses the Lezer syntax tree — no IPC, no subprocess.
 */
export function renderPreview(state: EditorState, css?: string): string {
  const tree = syntaxTree(state);
  const bodyHtml = renderBlocks(state, 0, state.doc.length);
  return htmlShell(
    bodyHtml || "<p style='color:#999'>Empty document</p>",
    css,
  );
}
