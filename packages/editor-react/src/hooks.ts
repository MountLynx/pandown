import { useSyncExternalStore, useCallback } from "react";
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

export function usePandownEditor(
  view: EditorView | null,
): PandownEditorState {
  const subscribe = useCallback(
    (callback: () => void) => {
      if (!view) {
        callback();
        return () => {};
      }
      const store = getPandownEditorReactStore(view);
      return store.subscribe(callback);
    },
    [view],
  );

  const getSnapshot = useCallback((): PandownEditorState => {
    if (!view) return EMPTY_STATE;
    const sel = view.state.selection.main;
    return {
      doc: view.state.doc.toString(),
      anchor: sel.anchor,
      head: sel.head,
      toolbarActions: listPandownUi(view, "toolbar"),
      docLength: view.state.doc.length,
    };
  }, [view]);

  return useSyncExternalStore(subscribe, getSnapshot);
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
      if (!view) {
        callback();
        return () => {};
      }
      const store = getPandownEditorReactStore(view);
      return store.subscribe(callback);
    },
    [view],
  );

  const getSnapshot = useCallback(() => {
    if (!view) return null;
    const coords = view.coordsAtPos(offset);
    if (!coords) return null;
    const rect = view.dom.getBoundingClientRect();
    return {
      left: coords.left - rect.left,
      top: coords.top - rect.top,
      bottom: coords.bottom - rect.top,
    };
  }, [view, offset]);

  return useSyncExternalStore(subscribe, getSnapshot);
}
