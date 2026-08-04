# 右键菜单「转化为行句 / 转化为段落」设计

- 日期：2026-08-04
- 状态：已批准（用户确认：直接转换可撤销；固定正向行句转换并追加「转化为段落」选项；复用内置 diff 工具同一转换函数）
- 前置：无（`packages/app/src/diff/textProcessor.ts` 已存在，为内置 diff 编辑器工具（DiffEditModal / DiffEditorPanel）的文本处理层）

## 背景与问题

编辑器右键菜单目前只有「进入diff编辑」一个入口（打开 DiffEditModal 弹窗手动编辑）。用户需要更快的格式转换：选中文本后右键直接「转化为行句」（或「转化为段落」），转换行为与内置 diff 编辑器工具**完全一致**（同一套转换函数，非重新实现）。

内置工具现状（已核实）：
- `textProcessor.ts` 导出 `processText`（行句：中英文智能拆句、缩写识别 Fig./et al./e.g.、段间保留空行）与 `mergeToParagraphs`（段落：句间按中英文决定有无空格）。
- DiffEditorPanel 粘贴时用 `processText` 把粘贴内容转为行句；DiffEditModal 的「段落」样式确认时用 `mergeToParagraphs`。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 交互形态 | 右键菜单点击即转换（不弹窗），CodeMirror dispatch 可 Ctrl+Z 撤销 |
| 菜单项 | 新增两个：**「转化为行句」**（`processText`）+ **「转化为段落」**（`mergeToParagraphs`），固定显示，不根据内容动态切换标签 |
| 一致性 | 转换函数直接复用 `packages/app/src/diff/textProcessor.ts`，与内置工具零重复 |
| 无变化处理 | 转换结果与选区原文相同（已是目标格式）→ 不 dispatch，零操作且不产生 undo 历史 |
| 选区保持 | 转换后选区覆盖转换结果文本（anchor = 原文起点，head = 起点 + 结果长度） |

## 功能设计

### 1. EditorContextMenu.tsx（修改）

- props 追加：`onConvertToLineSentences: () => void`、`onConvertToParagraphs: () => void`。
- 菜单在「进入diff编辑」按钮之后追加两个按钮（同 `.pd-ctxmenu-item` 样式、同 `hasSelection` 禁用逻辑）：

```tsx
      <button
        className={`pd-ctxmenu-item${menu.hasSelection ? "" : " disabled"}`}
        disabled={!menu.hasSelection}
        onClick={() => {
          onConvertToLineSentences();
          onClose();
        }}
      >
        转化为行句
      </button>
      <button
        className={`pd-ctxmenu-item${menu.hasSelection ? "" : " disabled"}`}
        disabled={!menu.hasSelection}
        onClick={() => {
          onConvertToParagraphs();
          onClose();
        }}
      >
        转化为段落
      </button>
```

### 2. Editor.tsx（修改）

- import：`import { mergeToParagraphs, processText } from "../diff/textProcessor.ts";`
- 新增通用处理函数（两个方向共用 dispatch 封装）：

```tsx
  // 右键「转化为行句/段落」：选区 → 转换函数 → 无变化跳过 → dispatch（可撤销）
  const handleConvertSelection = useCallback(
    (convert: (text: string) => string) => {
      if (!view) return;
      const { from, to } = view.state.selection.main;
      if (from === to) return; // 空选区（菜单项已禁用，双保险）
      const selected = view.state.doc.sliceString(from, to);
      const converted = convert(selected);
      if (converted === selected) return; // 已是目标格式：零操作
      view.dispatch({
        changes: { from, to, insert: converted },
        selection: { anchor: from, head: from + converted.length },
      });
      view.focus();
    },
    [view],
  );
```

- 传给菜单：`onConvertToLineSentences={() => handleConvertSelection(processText)}`、`onConvertToParagraphs={() => handleConvertSelection(mergeToParagraphs)}`。
- 撤销由既有 `history()`（`pandownEditor` 内）天然支持，无额外工作。

### 3. 测试（Editor.test.tsx）

沿用仓库既有测试模式（renderEditor + mock），用 `EditorView.findFromDOM` 获取 view 设置选区：

- 中文段落选区 → 点「转化为行句」→ 文档变为每句一行（断言 onDocChange 收到含换行的句行文本）。
- 句行选区 → 点「转化为段落」→ 合并为单段（中文句间无空格）。
- 已是目标格式 → 点转换 → 文档不变、onDocChange 不再被调用（无 dispatch）。
- 转换后 Ctrl+Z（`undo` 命令）→ 恢复原文。
- 空选区（无选区右键）→ 两个新菜单项均 disabled。

### 4. 边界与风险

- 多段选区：`processText` 按空行分段、段间保留空行；`mergeToParagraphs` 同样按空行分段合并——语义与内置工具一致。
- `\r\n`：两个转换函数内部均归一化为 `\n`，写入 doc 时为 LF（CM 文档恒为 LF，保存边界由既有 EOL 逻辑处理，不受影响）。
- 无 CSS 改动（复用 `.pd-ctxmenu-item`）。
- 不改 DiffEditModal / DiffEditorPanel / textProcessor（复用而非重构）。

## 涉及文件

| 文件 | 改动 |
|---|---|
| `packages/app/src/components/EditorContextMenu.tsx` | 两个新菜单项 + 两个新 props |
| `packages/app/src/components/Editor.tsx` | `handleConvertSelection` + 菜单接线 |
| `packages/app/src/components/Editor.test.tsx` | 转换行为测试（行句/段落/无变化/撤销/禁用） |

## 范围外（YAGNI）

- 「转化为段落」的智能标签切换（isLineFormatted 动态文案）——用户确认固定显示
- 快捷键绑定、命令注册表接入（0.2 里程碑统一）
- 转换预览弹窗、转换历史（仅依赖 CM undo）
- 移动/重构 textProcessor 到 editor 包（层规则不允许 app 逻辑下沉）
