# 预览光标行标记(移除同步滚动)设计

日期:2026-09-22
状态:已批准(用户明确指示:不要同步滚动,改为默认在预览侧标记光标所在行)

## 背景与问题

分屏模式的编辑区 ↔ 预览**双向同步滚动**(`usePreviewScrollSync`)存在缺陷:
两侧内容高度不成比例,滚到接近底部后继续向下滚动时,反向同步(预览 → 编辑区
→ 预览)把滚动位置弹回,预览永远滑不到最底端。这是双向锚点互抢 scrollTop 的
固有问题,补丁(阈值、防抖)无法根治。

用户决定:**直接移除同步滚动**,预览完全由用户自由滚动;改为默认在预览侧
**标记光标所在的行**,提供位置参照。

## 目标

1. 预览侧滚动完全自由,滑到底不再回弹;编辑区滚动、打字都不再拖动预览。
2. 实时预览默认显示光标行标记,光标移动时标记跟随。
3. 专注模式行为不变(整块背景高亮),与默认标记互斥切换。

## 非目标

- 不做任何方向的自动滚动(包括"光标移动后把标记滚入视野")。
- 不改 diff 工具的 `useScrollSync.ts`(独立功能)。
- 不改选区联动强调(`selection-highlight-sync.ts`)。
- pandoc 预览无 `data-line` 映射,不参与标记(与现状一致)。

## 设计

### 1. 移除双向同步滚动

- 删除 `usePreviewScrollSync` 及滚动插值函数 `lineToPreviewScrollTop`、
  `previewScrollTopToLine`、`viewportTopLine`、`contentOffset`。
- `PreviewPane` 删除 `⇅` 开关按钮与 `syncEnabled`/`syncActive` 状态。
- `writePreview` 的 innerHTML 重建保留现有 `prevScrollTop` 恢复(防编辑时
  预览跳顶),删除 `alignFromEditor` 调用。

### 2. 光标行标记(替换 useFocusModeSync → useCursorMarkerSync)

同一钩子按状态套用两种样式,避免两套状态争夺同一元素:

- **默认(实时预览)**:光标行所在块/行 span 左缘 3px accent 竖条,
  `box-shadow: inset 3px 0 0 0 var(--cursor-marker)`。box-shadow 不参与
  布局(不动流),且与选区联动/专注模式的 `backgroundColor` 属性正交,
  互不覆盖。颜色走新 CSS 变量 `--cursor-marker`(引用 `--accent`,便于主题化)。
- **专注模式**:沿用 `--focus-highlight` 整块背景高亮(现状不变);此时
  清除竖条——专注高亮本身已携带位置信息。
- 离开实时模式(pandoc 预览/关闭):清除两种样式。
- 光标行变化时清除旧元素样式、标记新元素;`findMappedElement` 定位
  (多行段落精确到行 span,代码块等回退到块元素,与专注模式一致)。
- innerHTML 重建抹掉内联样式:渲染完成后经 `apply` 重应用。

### 3. 模块改名

`preview-scroll-sync.ts` → `preview-line-map.ts`:滚动同步删除后模块只剩
行映射(`collectMappedElements`/`findMappedElement`/`isMappingFresh`)与
光标标记钩子,原名误导。`selection-map.ts`、`selection-highlight-sync.ts`
的类型导入同步更新。

## 数据流

编辑区光标移动 → `Editor` 计算的 `cursorLine` prop → `useCursorMarkerSync`
→ `findMappedElement(mapped, cursorLine)` → 预览元素内联样式(竖条或专注
背景)。全程单向、无滚动副作用。

## 测试

- `preview-line-map.test.ts`:删除两个滚动插值函数的用例;
  `useFocusModeSync` 用例改为 `useCursorMarkerSync`(默认竖条 / 专注背景 /
  失效清除 / 不触碰 scrollTop);行映射与端到端用例保留。
- `PreviewPane.test.tsx`:删除同步开关用例;新增默认标记用例(光标行元素
  出现竖条、`cursorLine` 变化跟随)。

## 权衡记录

- **为什么不修双向同步**:高度非线性 + 双向锚点,根治需单向化 + 周边补偿,
  复杂度高于其价值;用户直接选择移除。
- **竖条 vs 背景标记**:默认背景会与选区联动降级路径(jsdom / 无 Custom
  Highlight API)抢 `backgroundColor`;竖条用 `box-shadow`,属性正交。
- **不做跟随滚动**:用户明确只要"标记";自动滚动会重新引入锚点冲突。
