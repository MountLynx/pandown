export type LaunchAction = "open" | "new";

/** Build a URL for a new document window, preserving the current base URL. */
export function buildDocumentWindowUrl(
  action: LaunchAction,
  path?: string,
): string {
  const base = window.location.href.split("?")[0];
  if (action === "open" && path) {
    return `${base}?action=open&path=${encodeURIComponent(path)}`;
  }
  return `${base}?action=new`;
}

/** Parse the startup query of a window into its launch intent. */
export function parseLaunchAction(
  search: string,
): { action: LaunchAction | null; path: string | null } {
  const params = new URLSearchParams(search);
  const action = params.get("action");
  if (action === "open") {
    return { action: "open", path: params.get("path") };
  }
  if (action === "new") {
    return { action: "new", path: null };
  }
  return { action: null, path: null };
}
