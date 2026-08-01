# Pandown 依赖型 CSL 持久缓存 + 可选"样式目录"设计

- 日期：2026-08-01
- 状态：已批准（用户确认 A + B：应用数据目录持久化 + 可选样式目录；实时预览引擎一并接入统一查找链）
- 前置：`2026-08-01-citation-system-design.md`（引文系统总体设计）

## 背景与问题

`citation-system-design.md` 原定依赖型 CSL 采用「内存→磁盘→GitHub 拉取」，但实现时"磁盘缓存"落地为 **localStorage**（`pandown.csl-parent-cache`），并非真实磁盘文件。实测暴露四个问题：

1. **pandoc 路径未解析依赖样式**：实时预览引擎会 `resolveDependentStyle`，但 pandoc 预览/导出把原始 stub 路径直接传给 `pandoc --csl`。pandoc 每次调用都自行到网络拉父样式——GitHub 慢/断网时单次渲染固定等待 ~43s（`user`≈0，纯网络超时），与文档有无引文、bib 大小无关。
2. **唯一持久缓存是 localStorage**：绑定 WebView 数据目录，被清理或换机后只要断网，首次 pandoc 渲染再次进入 43s 慢路径。
3. **临时文件机制脆弱**：解析结果写系统 temp（重启即清），每次启动重复写入；缓存实际不持久。
4. **首次打开预览有轻微卡顿**：首次（缓存未命中）实时引擎的网络拉取被 `engine.init()` 阻塞，引文在解析完成前不渲染。

## 用户确认的关键决策

| 决策点 | 结论 |
|---|---|
| 缓存形式 | 应用数据目录持久化：解析后的父样式以 `.csl` 文件落盘（`<appData>/csl-cache/<styleName>.csl`），pandoc 直接用该路径，**废弃临时文件机制** |
| 样式目录 | 设置面板新增可选「CSL 样式目录」字段（可指向 Zotero 的 `styles` 目录），查找优先级在 appData 缓存之前 |
| 实时引擎 | 一并接入统一查找链（不在范围外）：首次解析成本只发生一次，之后全部命中本地文件 |
| 内置父样式 | 不做（YAGNI：需维护仓库同步、CC-BY-SA 授权、体积增加；pandoc 自身也不内置） |
| localStorage | 保留作迁移缓存（appData 缓存未命中时兜底），避免升级后重复联网 |

## 查找优先级链（统一）

```
用户样式目录文件（B，可选）          ← locate_csl 命中即用
  → appData 持久缓存文件（A）        ← locate_csl 命中即用
  → resolveDependentStyle（内存 → localStorage → 网络，仅未命中本地文件时进入）
  → 网络拉取成功即落盘到 A（write_csl_cache），下次直接命中
  → 全部失败：回退原始 stub 路径（保持现有降级，pandoc 慢路径仅此情况复现）
```

实时引擎消费**内容**（citeproc-js 编译），pandoc 预览/导出消费**路径**（`--csl`）。两条路径共用同一解析结果：一次解析，双向复用。

## Rust 变更（`src-tauri/src/commands/preview.rs`）

新增两个命令（均需 `tauri::AppHandle` 以取 `app_data_dir`）：

```rust
/// 按「用户样式目录 → appData/csl-cache」依次查找现成父样式文件。
/// 返回存在的路径；都未命中返回 None。
#[tauri::command]
pub fn locate_csl(
    app: tauri::AppHandle,
    style_name: String,
    styles_dir: Option<String>,
) -> Result<Option<String>, String>;

/// 把解析后的完整父样式写入 appData/csl-cache/<style_name>.csl（确定性文件名，覆盖写），返回路径。
#[tauri::command]
pub fn write_csl_cache(
    app: tauri::AppHandle,
    style_name: String,
    content: String,
) -> Result<String, String>;
```

- `locate_csl` 查找规则：`<styles_dir>/<style_name>.csl` 存在即返回；否则目录扫描匹配文件名主干（大小写不敏感）；否则查 `<appData>/csl-cache/<style_name>.csl`。
- 缓存目录：`app_data_dir()/csl-cache/`（Windows 即 `%APPDATA%/com.pandown.app/csl-cache/`）。
- **移除** `write_temp_csl`（及其在 `lib.rs` 的注册）——被 `write_csl_cache` 取代。
- `lib.rs` 注册 `locate_csl`、`write_csl_cache`。

## 前端变更

### `packages/app/src/lib/citation-engine.ts`

- 抽出并导出纯函数 `extractDependentParentName(xml): string | null`（正则匹配 `rel="independent-parent"` 的 href，两种属性顺序都要处理），供 `resolveDependentStyle` 与 `resolveCsl` 共用。
- `resolveDependentStyle` **保持原样**（内存 → localStorage → GitHub raw）：本地文件查找已由 `resolveCsl` 在调用它之前完成，无需注入。
- `CitationEngine` 不改动：App 现在传入已解析的内容，`init()` 内的二次解析为 no-op。

### `packages/app/src/lib/csl-resolve.ts`（新文件）

- 导出 `resolveCsl(rawPath, stylesDir) -> Promise<{ path, content }>`（invoke 依赖集中在模块内，便于 mock 测试）：
  1. `read_file` 读原始 CSL 内容；`extractDependentParentName` 为 null（非依赖样式）→ 直接 `{ path: rawPath, content: raw }`。
  2. `locate_csl` 命中 → `read_file` 得内容 → `{ path, content }`。
  3. 未命中 → `resolveDependentStyle(raw)`（内存/localStorage/网络）→ 内容与 raw 不同则 `write_csl_cache` 落盘 → `{ path: 缓存路径, content }`。
  4. 解析失败 → `{ path: rawPath, content: raw }`（回退）。

### `packages/app/src/App.tsx`

- 引擎构建 effect 改为：先 `resolveCsl`，把 `content` 交给 `new CitationEngine(content, ...)`，把 `path` 存入 `resolvedCsl` 状态。
- `resolvedCsl` 状态形状扩为 `{ rawPath, stylesDir, resolvedPath }`；`effectiveCslPath` 守卫同时校验 `rawPath` 与 `stylesDir` 均未变（防止设置刚保存、effect 未完成的 400ms 窗口内使用旧路径）。
- 传给 `Editor` 的 `cslPath` 仍用 `effectiveCslPath`（pandoc 预览与导出共用）。

### `packages/app/src/components/SettingsPanel.tsx`

- `CitationSettings` 增加 `stylesDir: string`（`citation-settings.ts` 用 `normalizePath` 归一化，默认 `""`）。
- 引文区新增一行「CSL 样式目录」：文本输入 + 目录选择按钮（`open({ directory: true })`），hint：*"可选。指向含完整样式文件的目录（如 Zotero 的 `styles` 目录），优先于自动拉取；留空则使用缓存/网络。"*

## 错误处理

- `locate_csl` / `write_csl_cache` 的 `app_data_dir()` 失败 → 返回 `Err`，前端 `.catch(() => null)` 降级：pandoc 用原始路径、实时引擎用 stub 内容（与现状一致）。
- 网络拉取失败且无本地缓存 → `resolveDependentStyle` 返回原 stub：实时引擎构建失败走现有 catch（引文按纯文本渲染），pandoc 回退原始路径（慢路径仅此情形复现，已文档化）。
- 样式目录指向不存在/无权限目录 → 静默跳过（等价于未配置）。

## 测试

- **Rust**（`src-tauri/src/commands/preview.rs` 或测试模块）：
  - `locate_csl`：stylesDir 命中 / appData 命中 / 均未命中 / stylesDir 为 None / 文件名大小写。
  - `write_csl_cache`：创建目录、写入、返回路径；重复写入覆盖。
- **TS**（`citation-engine.test.ts` 追加）：
  - `extractDependentParentName`：两种属性顺序、无 parent、`.csl` 后缀剥离。
- **TS**（`csl-resolve.test.ts` 新建，mock `@tauri-apps/api/core` invoke）：
  - `resolveCsl` 优先级链：样式目录命中 > appData 缓存命中 > 网络（`resolveDependentStyle`）落盘 > 全失败回退原始路径；非依赖样式直通。

## 范围边界

- 不做内置父样式（见决策表）。
- localStorage 保留为兜底缓存，不迁移既有缓存数据。
- `CREATE_NO_WINDOW` 终端窗口修复为独立改动，不属于本 spec（已另行实现）。
- 离线 + 从未缓存 + 未配置样式目录：首次仍可能走 pandoc 慢路径（既定降级，文档化）。
