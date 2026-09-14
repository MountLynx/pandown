# 正文字体设置设计（主字体 + 回退字体）

- 日期：2026-09-14
- 状态：设计已确认，直接进入实现
- 相关代码：`packages/app/src/lib/file-settings.ts`、`packages/app/src/components/SettingsPanel.tsx`、`packages/app/src/App.tsx`、`packages/editor/src/theme.ts`、`packages/app/src/styles/preview.css`、`packages/app/src/styles/preview-css.ts`

## 背景与需求

用户希望可配置正文（内容区）字体，并采用**优先级回退策略**：部分字体不含中文字形，先用主字体，主字体缺字的字符自动落到回退字体。CSS `font-family` 的逐字形回退就是该策略的原生机制——项目内置默认栈 `"Noto Sans SC Variable", "Noto Sans SC", "Noto Sans CJK SC", sans-serif` 即此用法。本功能 = 让用户配置这条有序链。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 应用范围 | **编辑器 + 预览共用一处配置** |
| 输入 UI | **主字体 + 回退字体两个文本框**（自动拼成回退链），输入框文字用当前合成字体实时预览 |
| 字体粒度 | **仅正文字体**；代码等宽字体（JetBrains Mono 栈）与应用界面骨架（`--font-sans`）均不动 |
| 技术方案 | **方案 A：CSS 变量 `--font-body` 贯通**（对比：方案 B Compartment 热换主题 + 预览 inline style——跨包 API 变更、三处三套机制；方案 C 注入 `<style>` 标签——特异性纠缠、Shadow DOM 需额外处理） |

## 架构与数据流

```
SettingsPanel 两输入框
  → onSaveFileSettings（现有通道，Tauri store 持久化）
    → App.tsx useEffect
        composeFontFamily({primary, fallback})   // lib/font-settings.ts 纯函数
        非空 → documentElement.style.setProperty("--font-body", chain)
        为空 → removeProperty
      → 编辑器内容（theme.ts 引用 var）与预览（ShadowRoot 继承 var）即时生效
```

### 1. 纯函数模块（新 `packages/app/src/lib/font-settings.ts`）

```ts
export interface BodyFontSettings { primary: string; fallback: string }
export function composeFontFamily(s: BodyFontSettings): string
```

合成规则：
- 两框都空（trim 后）→ 返回 `""`——App 不设变量，CSS 落到 `var()` 的 fallback 内置栈，**现状零变化**
- 任一非空 → `"主字体", "回退字体", sans-serif`（回退可缺省）
- 名称规范化：trim；若以引号（`"` 或 `'`）开头则视为用户已自包引号，原样保留；否则含空格或 `"'\,` 等特殊字符 → 包 `"…"` 并转义内部 `"`；纯 `\w-` 字符则原样
- `normalizeBodyFontSettings(value: unknown)`：非字符串/缺省归位 `""`，供 store 读取防御

### 2. 持久化（`lib/file-settings.ts` 扩展）

`FileSettings` 增加 `bodyFontPrimary: string`、`bodyFontFallback: string`（默认 `""`）；`normalizeFileSettings` 补两字段字符串归一。沿用 `getStoredFileSettings`/`saveStoredFileSettings`，无新 store。

### 3. 样式接线

> 实现修正（2026-09-14，修复"设置不生效"）：CodeMirror **基础主题**在 `.cm-scroller` 上写死 `font-family: monospace`，直接规则压过根元素继承——`&` 上的 font-family 从未生效；预览侧 `shadowRoot.innerHTML` 的 fragment 解析会**丢弃 `<body>` 标签**，`body` 规则在预览中匹配不到元素。故接线点为：

| 位置 | 改动 |
|---|---|
| `packages/editor/src/theme.ts` | 新增 `".cm-scroller"` 规则：`font-family: var(--font-body, "Noto Sans SC Variable", "Noto Sans SC", sans-serif)`（根元素 `&` 上不再设 font-family） |
| `packages/app/src/styles/preview.css` / `preview-css.ts` | 保留 `body` 规则（pandoc 导出用）并**新增 `:host` 规则**（同一字体栈）——实时预览经宿主元素继承进 shadow 内容；导出场景 `:host` 不匹配任何元素，无副作用 |

说明：CSS 自定义属性从 `:root` 继承进 ShadowRoot；等宽栈与应用骨架不动。

### 4. 设置 UI（`SettingsPanel` 新增「字体」区）

两行 `SettingsRow`：「主字体」「回退字体」。受控绑定 `fileSettings`，`onChange` 即时保存（与「行号显示」一致）；hint：「主字体不含的字形（如中文）会用回退字体渲染」；输入框 `style.fontFamily` 用当前合成值，打字即见字形。设置面板中「字体大小/制表符宽度/自动换行」三个未接线行为既有问题，本次不动。

### 5. App 接线（`App.tsx`）

一个 `useEffect` 依赖 `fileSettings.bodyFontPrimary`/`bodyFontFallback`：合成非空 → `document.documentElement.style.setProperty("--font-body", chain)`；为空 → `removeProperty`。

## 错误处理与边界

- 字体名未安装：浏览器自动跳到链中下一个 → 回退 → `sans-serif` 终端兜底，永不白屏
- CSS 注入面：合成函数引号规范化 + 值经 `setProperty` 写入单个自定义属性，无法逃逸注入规则
- store 数据损坏：`normalizeFileSettings` 归位空值

## 测试

| 文件 | 用例 |
|---|---|
| `font-settings.test.ts`（新） | 空→`""`；仅主字体→`"主", sans-serif`；双字体链；名称含空格自动引号包裹；内部引号转义；已引号名称保留；normalize 防御 |
| `file-settings.test.ts`（补） | 新字段 normalize：缺省/非字符串归空、字符串保留（trim） |
| `SettingsPanel.test.tsx`（补） | 字体区两框渲染默认值；输入触发 `onSaveFileSettings` 且字段正确 |
| `editor.test.ts`（补） | 生成的主题样式含带 `var(--font-body` 的 `.cm-scroller` 规则 |
| `preview-css.test.ts`（新） | `previewCss` 同时含 `:host` 与 `body` 的 `var(--font-body` 字体规则 |
| 既有回归 | 全量 `pnpm test` + `pnpm typecheck` |
