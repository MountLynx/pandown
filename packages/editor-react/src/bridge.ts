import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";

type StoreListener = () => void;

class PandownEditorReactStore {
  private listeners = new Set<StoreListener>();
  private revision = 0;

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
    for (const listener of this.listeners) listener();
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
