import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";

type StoreListener = () => void;

class PandownEditorReactStore {
  private listeners = new Set<StoreListener>();
  private revision = 0;
  private notifyScheduled = false;

  getSnapshot = () => this.revision;

  subscribe = (listener: StoreListener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  update(update: ViewUpdate) {
    if (
      update.transactions.length === 0 &&
      !update.focusChanged &&
      !update.viewportChanged
    ) {
      return;
    }
    this.revision += 1;
    this.scheduleNotify();
  }

  // Notify asynchronously (macrotask), coalescing bursts of CodeMirror updates
  // into one React render. Notifying synchronously from inside a CodeMirror
  // update cycle re-enters React rendering while the editor is mid-update,
  // which loops ("Maximum update depth exceeded") under vitest/jsdom.
  private scheduleNotify() {
    if (this.notifyScheduled) return;
    this.notifyScheduled = true;
    setTimeout(() => {
      this.notifyScheduled = false;
      for (const listener of this.listeners) listener();
    }, 0);
  }
}

export const pandownEditorReactBridge = ViewPlugin.fromClass(
  PandownEditorReactStore,
);

export function getPandownEditorReactStore(view: EditorView) {
  const store = view.plugin(pandownEditorReactBridge);
  if (!store) {
    throw new Error(
      "pandownEditorReactBridge must be registered in EditorView extensions",
    );
  }
  return store;
}
