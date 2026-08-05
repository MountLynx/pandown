import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

/**
 * VS Code 风格「替换框」开关：在搜索面板查找框右侧注入一个 chevron 按钮，
 * 默认收起替换行（`cm-pandown-replace-open` 类控制展开），展开时自动聚焦
 * 替换框、收起时聚焦回查找框。面板关闭/重开时重置为收起态。
 */
// 面板 DOM：单个 div，同时携带 cm-search 与 cm-panel 两个 class（无内层容器）
const PANEL_SELECTOR = ".cm-panel.cm-search";
const OPEN_CLASS = "cm-pandown-replace-open";

class ReplaceToggle {
  private panel: HTMLElement | null = null;
  private toggleBtn: HTMLButtonElement | null = null;

  // 搜索面板内焦点时（面板 keydown 事件冒泡到面板 div），Alt+R 由这里处理；
  // 编辑器焦点时由 CM keymap 的 Alt-r 绑定处理。
  private onPanelKeydown = (e: KeyboardEvent) => {
    if (e.altKey && (e.key === "r" || e.key === "R")) {
      e.preventDefault();
      this.toggle();
    }
  };

  update(update: ViewUpdate) {
    const panel = update.view.dom.querySelector<HTMLElement>(PANEL_SELECTOR);
    if (panel === this.panel) return;
    this.teardown();
    this.panel = panel;
    if (!panel) return;
    panel.addEventListener("keydown", this.onPanelKeydown);
    this.toggleBtn = this.buildToggle(panel);
  }

  /** 切换替换行展开状态；面板未打开时返回 false（供 Alt-R keymap 回落）。 */
  toggle(): boolean {
    const panel = this.panel;
    if (!panel) return false;
    const open = !panel.classList.contains(OPEN_CLASS);
    panel.classList.toggle(OPEN_CLASS, open);
    const target = panel.querySelector<HTMLInputElement>(
      open ? 'input[name="replace"]' : 'input[name="search"]',
    );
    target?.focus();
    return true;
  }

  private buildToggle(panel: HTMLElement): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cm-pandown-replace-toggle";
    btn.title = "展开/收起替换框 (Alt+R)";
    btn.setAttribute("aria-label", "展开/收起替换框");
    btn.textContent = "▾";
    btn.addEventListener("click", () => this.toggle());
    panel.querySelector('input[name="search"]')?.after(btn);
    return btn;
  }

  private teardown() {
    this.panel?.removeEventListener("keydown", this.onPanelKeydown);
    this.toggleBtn?.remove();
    this.toggleBtn = null;
  }

  destroy() {
    this.teardown();
    this.panel = null;
  }
}

export const replaceToggleExtension = ViewPlugin.fromClass(ReplaceToggle);

/** Alt+R：切换替换行（编辑器焦点下走 CM keymap；面板内由面板级 keydown 处理）。 */
export function toggleReplaceRow(view: EditorView): boolean {
  const plugin = view.plugin(replaceToggleExtension);
  return plugin ? plugin.toggle() : false;
}
