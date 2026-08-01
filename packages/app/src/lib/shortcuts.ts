export type ShortcutAction = "save" | "open" | "new" | "close";

/**
 * Match app-level window shortcuts. Returns null when the event should not be
 * consumed (e.g. Ctrl+Shift+S — CodeMirror's strikethrough binding).
 */
export function matchShortcut(
  e: Pick<
    KeyboardEvent,
    "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "key"
  >,
): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey || e.shiftKey) return null;
  switch (e.key.toLowerCase()) {
    case "s":
      return "save";
    case "o":
      return "open";
    case "n":
      return "new";
    case "w":
      return "close";
    default:
      return null;
  }
}
