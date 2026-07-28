import type { SyntaxNode } from "@lezer/common";
import { Decoration, type WidgetType } from "@codemirror/view";
import type { EditorState } from "@codemirror/state";

export interface Renderer {
  readonly nodeType: string;
  readonly scope: "inline" | "block";
  readonly decorate: (
    node: { from: number; to: number },
    state: EditorState,
    nodes: readonly { from: number; to: number; name: string }[],
  ) => Decoration[];
  readonly widget?: (
    node: { from: number; to: number },
    view: { state: EditorState },
  ) => WidgetType | null;
}

// Simple Map-based registry (not Facet — renderers are
// contributed by plugins at registration time via a side channel)
const rendererMap = new Map<string, Renderer>();

export function registerRenderer(renderer: Renderer): void {
  if (rendererMap.has(renderer.nodeType)) {
    console.warn(
      `Renderer for "${renderer.nodeType}" is being overwritten`,
    );
  }
  rendererMap.set(renderer.nodeType, renderer);
}

export function getRenderer(nodeType: string): Renderer | undefined {
  return rendererMap.get(nodeType);
}

export function getAllRenderers(): ReadonlyMap<string, Renderer> {
  return rendererMap;
}
