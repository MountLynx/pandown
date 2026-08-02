export type Eol = "lf" | "crlf";

/**
 * Detect the line ending of raw file content. Must run on the RAW string read
 * from disk — CodeMirror normalizes CRLF to LF, so the editor document alone
 * can't tell us what the file on disk uses.
 */
export function detectEol(text: string): Eol {
  return text.includes("\r\n") ? "crlf" : "lf";
}

/**
 * Convert text to the target line ending. The CodeMirror document only ever
 * contains `\n`; this is applied at the write boundary so the file on disk
 * keeps the user's preferred EOL.
 */
export function convertEol(text: string, eol: Eol): string {
  return eol === "crlf"
    ? text.replace(/\n/g, "\r\n")
    : text.replace(/\r\n/g, "\n");
}
