import { useSyncExternalStore, useCallback, useMemo } from "react";
import type { EditorView } from "@codemirror/view";
import { getPandownEditorReactStore } from "./bridge.ts";
import { listPandownUi, type PandownUiAction } from "@pandown/editor";

export interface PandownEditorState {
  /** Document content as string. */
  doc: string;
  /** Current selection anchor position. */
  anchor: number;
  /** Current selection head position. */
  head: number;
  /** Formatted toolbar actions. */
  toolbarActions: readonly PandownUiAction[];
  /** Number of characters in the document. */
  docLength: number;
}

const EMPTY_STATE: PandownEditorState = {
  doc: "",
  anchor: 0,
  head: 0,
  toolbarActions: [],
  docLength: 0,
};

/**
 * Track a single revision number via useSyncExternalStore (stable primitive),
 * then compute derived state with useMemo.
 * This avoids the infinite loop caused by returning a new object from getSnapshot
 * (each new object fails Object.is comparison, triggering re-render → new object → …).
 */
export function usePandownEditor(
  view: EditorView | null,
): PandownEditorState {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!view) { return () => {}; }
      return getPandownEditorReactStore(view).subscribe(callback);
    },
    [view],
  );

  const getSnapshotRevision = useCallback((): number => {
    if (!view) return 0;
    return getPandownEditorReactStore(view).getSnapshot();
  }, [view]);

  const revision = useSyncExternalStore(subscribe, getSnapshotRevision);

  const state = useMemo((): PandownEditorState => {
    if (!view) return EMPTY_STATE;
    const sel = view.state.selection.main;
    return {
      doc: view.state.doc.toString(),
      anchor: sel.anchor,
      head: sel.head,
      toolbarActions: listPandownUi(view, "toolbar"),
      docLength: view.state.doc.length,
    };
  }, [revision, view]);

  return state;
}

/**
 * Hook that returns the pixel position of a given document offset,
 * for positioning floating UI (selection toolbar, etc.).
 */
export function usePandownCaretAnchor(
  view: EditorView | null,
  offset: number,
): { left: number; top: number; bottom: number } | null {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!view) { return () => {}; }
      return getPandownEditorReactStore(view).subscribe(callback);
    },
    [view],
  );

  const getSnapshotRevision = useCallback((): number => {
    if (!view) return 0;
    return getPandownEditorReactStore(view).getSnapshot();
  }, [view]);

  const revision = useSyncExternalStore(subscribe, getSnapshotRevision);

  const coords = useMemo(() => {
    if (!view) return null;
    const c = view.coordsAtPos(offset);
    if (!c) return null;
    const rect = view.dom.getBoundingClientRect();
    return {
      left: c.left - rect.left,
      top: c.top - rect.top,
      bottom: c.bottom - rect.top,
    };
  }, [revision, view, offset]);

  return coords;
}
