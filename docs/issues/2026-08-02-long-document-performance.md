# Issue：长文档性能 — 消除每次按键的 O(n) 全量计算

- 状态：开放（记录，未实施）
- 日期：2026-08-02
- 优先级：低（8000 词学术写作当前可流畅支撑；感知阈值约 5k–20k 行 ≈ 5 万词以上）
- 记录人：用户确认记录
- GitHub：https://github.com/MountLynx/pandown/issues/1

## 结论先行

- **编辑器不需要虚拟化**：CodeMirror 6 已按视口虚拟化 DOM，滚动/编辑本身是常数的。
- 卡顿来源是 CM6 之上的**每次按键/滚动触发的 O(n) 全量计算**。
- 修复方向是**算法优化**（视口限定 + 节流/防抖），不是虚拟化。

## 每次按键的 O(n) 热点

| # | 位置 | 现状 | 影响 |
|---|---|---|---|
| 1 | `packages/editor/src/wysiwyg/engine.ts` `buildDecorations` | 注释写 "visible tree"，但 `tree.iterate` 遍历**整棵语法树**，未用 `visibleRanges`；每次 `docChanged` + `viewportChanged` 全树重建 + 排序 | 最重项，编辑 + 滚屏都触发 |
| 2 | `packages/app/src/components/Editor.tsx` `extractHeadingsFromView` | 每次 `docChanged` + `viewportChanged` 都 `for i in 1..doc.lines` 全文档扫行（每行 O(log n)） | 滚一帧 = 全文档扫描 |
| 3 | `packages/editor-react/src/hooks.ts` `usePandownEditor` + 状态栏 | 每次 revision 变化 `doc.toString()` 全串；状态栏词数 `split(/\s+/)` 全串分词；光标行号 `slice` | 每按键 O(n) 字符串操作 |
| 4 | `packages/app/src/components/PreviewPane.tsx` 分屏预览 | 80ms 防抖后 `renderPreview(state)` **全文档** markdown-it 渲染 + `innerHTML` 重建 | 长文档分屏模式每 80ms 全量重渲染 |

## 量级参考

- 8000 词 ≈ 1k 行 / 56k 字符 → 流畅区（当前无压力）
- 5k–20k 行：滚屏（热点 1、2）与分屏预览（热点 4）开始明显
- 20k+ 行：纯编辑也吃力
- 100k+ 行：不可用

## 建议修复（按收益排序，未排期）

1. **wysiwyg 装饰按视口**：`tree.iterate` 用 `update.view.visibleRanges` 限定范围（收益最大，改动小）。
2. **标题提取去掉 `viewportChanged` 触发** + `docChanged` 防抖（100–200ms）。大纲需全文档标题，不能视口化，但可节流。
3. **状态栏词数/光标计算节流**：在 docChanged 时算或防抖，不在每次渲染算。
4. **预览**：超大文档可只渲染可见段落（唯一沾"虚拟化"边的优化），或降低刷新频率/暂停。

## 触发条件（满足时才值得实施）

- 文档 > 5 万词，且
- 实际体感卡顿（分屏 + 大量公式/引文时最明显）
