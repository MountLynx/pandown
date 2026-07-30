import {
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import katex from "katex";
import "katex/dist/katex.min.css";
import { findMathRanges } from "./math-detect.ts";

class MathHoverPlugin {
  private popup: HTMLElement | null = null;
  private currentRange: { from: number; to: number } | null = null;

  constructor(readonly view: EditorView) {
    this.view.dom.addEventListener("pointermove", this.onPointerMove);
    this.view.dom.addEventListener("pointerleave", this.onPointerLeave);
  }

  private onPointerMove = (event: PointerEvent) => {
    const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) { this.hidePopup(); return; }

    const ranges = findMathRanges(this.view.state.doc);
    const range = ranges.find((r) => pos >= r.from && pos <= r.to);

    if (!range) { this.hidePopup(); return; }

    // Same range — popup already visible
    if (this.currentRange && pos >= this.currentRange.from && pos <= this.currentRange.to) return;

    this.currentRange = { from: range.from, to: range.to };
    this.showPopup(range.latex, range.display, pos);
  };

  private onPointerLeave = () => {
    this.hidePopup();
  };

  private showPopup(latex: string, display: boolean, pos: number) {
    this.hidePopup();

    const coords = this.view.coordsAtPos(pos);
    if (!coords) return;

    const popup = document.createElement("div");
    popup.className = "pandown-math-popup";
    popup.style.cssText = `
      position: fixed;
      z-index: 1000;
      background: #1a1c1e;
      color: #f4f4f5;
      padding: 8px 14px;
      border-radius: 6px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.3);
      font-size: ${display ? "18px" : "14px"};
      pointer-events: none;
      max-width: 600px;
      overflow-x: auto;
      transition: opacity 0.1s ease;
    `;

    // Position: above the hover point
    const rect = this.view.dom.getBoundingClientRect();
    popup.style.left = `${coords.left - rect.left + rect.left}px`;
    popup.style.top = `${coords.top - rect.top + rect.top - 8}px`;
    popup.style.transform = "translate(-50%, -100%)";

    try {
      katex.render(latex, popup, {
        displayMode: display,
        throwOnError: false,
        output: "html",
      });
    } catch {
      popup.textContent = `$${latex}$`;
      popup.style.color = "#e57373";
    }

    document.body.appendChild(popup);
    this.popup = popup;
  }

  private hidePopup() {
    if (this.popup) {
      this.popup.remove();
      this.popup = null;
    }
    this.currentRange = null;
  }

  destroy() {
    this.hidePopup();
    this.view.dom.removeEventListener("pointermove", this.onPointerMove);
    this.view.dom.removeEventListener("pointerleave", this.onPointerLeave);
  }
}

/**
 * ViewPlugin that shows a KaTeX-rendered popup when hovering over $...$ or $$...$$.
 * Source text is always visible (GhostWrite style).
 */
export const mathHoverPlugin = ViewPlugin.define(
  (view) => new MathHoverPlugin(view),
);
