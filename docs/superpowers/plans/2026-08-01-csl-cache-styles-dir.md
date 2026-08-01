# 依赖型 CSL 持久缓存 + 可选"样式目录"实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把依赖型 CSL 的父样式解析结果持久化到应用数据目录（`<appData>/csl-cache/<name>.csl`），并新增可选"样式目录"设置，使实时引擎与 pandoc 预览/导出共用一条「样式目录 → 持久缓存 → 网络」的本地优先解析链。

**Architecture:** 解析收敛到前端 `resolveCsl(rawPath, stylesDir)`（`lib/csl-resolve.ts`）：一次解析产出 `{ path, content }`——实时引擎用 `content`（citeproc-js 编译），pandoc 预览/导出用 `path`（`--csl`）。Rust 侧新增 `locate_csl` / `write_csl_cache` 两个命令（核心逻辑抽成可测纯函数），移除此前的 `write_temp_csl` 临时文件机制。首次解析成本只发生一次，之后全部命中本地文件。

**Tech Stack:** Rust（Tauri 2 命令 + std-only 单测）、TypeScript（vitest + jsdom，mock `invoke` 与 `fetch`）、React 19（SettingsPanel）。

**前置状态（本计划开工时文件已含此前会话改动）：**
- `src-tauri/src/commands/preview.rs`：已有 `write_temp_csl`（将被移除）、`pandoc_to_html` 中已有 `suppress_console` 调用。
- `src-tauri/src/lib.rs`：已注册 `commands::preview::write_temp_csl`。
- `packages/app/src/App.tsx`：引擎 effect 中已有"`resolveDependentStyle` + `write_temp_csl`"旧实现块（将被替换）。
- `docs/superpowers/specs/2026-08-01-csl-cache-styles-dir-design.md`：已批准的设计文档。

---

### Task 1: Rust 纯函数 `find_csl_in_dir` + `write_csl_cache_to`（TDD）

**Files:**
- Modify: `src-tauri/src/commands/preview.rs`

- [ ] **Step 1: 在 preview.rs 追加测试模块 + 桩实现（保证可编译但测试失败）**

在 `preview.rs` 文件末尾追加：

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pandown-csl-test-{}-{}",
            tag,
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_exact_csl_in_dir() {
        let dir = temp_dir("exact");
        fs::write(dir.join("elsevier-harvard.csl"), "<style/>").unwrap();
        assert_eq!(
            find_csl_in_dir(&dir, "elsevier-harvard"),
            Some(dir.join("elsevier-harvard.csl"))
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn matches_style_name_case_insensitively() {
        let dir = temp_dir("case");
        fs::write(dir.join("Elsevier-Harvard.CSL"), "<style/>").unwrap();
        assert_eq!(
            find_csl_in_dir(&dir, "elsevier-harvard"),
            Some(dir.join("Elsevier-Harvard.CSL"))
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn returns_none_when_style_absent() {
        let dir = temp_dir("absent");
        fs::write(dir.join("other.csl"), "<style/>").unwrap();
        assert_eq!(find_csl_in_dir(&dir, "elsevier-harvard"), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn returns_none_when_dir_missing() {
        let dir = temp_dir("nodir");
        assert_eq!(find_csl_in_dir(&dir.join("nope"), "elsevier-harvard"), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn writes_and_overwrites_csl_cache_file() {
        let dir = temp_dir("write");
        let path =
            write_csl_cache_to(&dir, "elsevier-harvard", "<style/>FULL</style>").unwrap();
        assert_eq!(path, dir.join("elsevier-harvard.csl"));
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "<style/>FULL</style>"
        );
        write_csl_cache_to(&dir, "elsevier-harvard", "v2").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "v2");
        let _ = fs::remove_dir_all(&dir);
    }
}
```

并在 `pandoc_to_html` 之前（文件中部）追加两个桩函数（与测试同文件，保证编译通过但断言失败）：

```rust
/// 在 dir 中查找 <style_name>.csl；先精确匹配，再大小写不敏感扫描文件主干。
fn find_csl_in_dir(dir: &std::path::Path, style_name: &str) -> Option<std::path::PathBuf> {
    None
}

/// 把完整父样式写入 cache_dir/<style_name>.csl，返回路径。
fn write_csl_cache_to(
    cache_dir: &std::path::Path,
    style_name: &str,
    content: &str,
) -> Result<std::path::PathBuf, String> {
    Err("stub".into())
}
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd src-tauri && cargo test preview::tests 2>&1 | tail -20`
Expected: `failures:` 列出 5 个测试（断言失败或 `Err("stub")`）。

- [ ] **Step 3: 实现两个纯函数（替换桩）**

```rust
/// 在 dir 中查找 <style_name>.csl；先精确匹配，再大小写不敏感扫描文件主干。
fn find_csl_in_dir(dir: &std::path::Path, style_name: &str) -> Option<std::path::PathBuf> {
    let exact = dir.join(format!("{}.csl", style_name));
    if exact.is_file() {
        return Some(exact);
    }
    let lower = style_name.to_lowercase();
    std::fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .find(|path| {
            path.is_file()
                && path
                    .file_stem()
                    .and_then(|stem| stem.to_str())
                    .map(|stem| stem.to_lowercase() == lower)
                    .unwrap_or(false)
        })
}

/// 把完整父样式写入 cache_dir/<style_name>.csl，返回路径。
fn write_csl_cache_to(
    cache_dir: &std::path::Path,
    style_name: &str,
    content: &str,
) -> Result<std::path::PathBuf, String> {
    std::fs::create_dir_all(cache_dir)
        .map_err(|e| format!("Failed to create csl cache dir: {}", e))?;
    let path = cache_dir.join(format!("{}.csl", style_name));
    std::fs::write(&path, content)
        .map_err(|e| format!("Failed to write csl cache file: {}", e))?;
    Ok(path)
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd src-tauri && cargo test preview::tests 2>&1 | tail -5`
Expected: `test result: ok. 5 passed`

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/commands/preview.rs
git commit -m "test(tauri): find_csl_in_dir / write_csl_cache_to pure helpers"
```

---

### Task 2: Rust 命令 `locate_csl` / `write_csl_cache` + 注册

**Files:**
- Modify: `src-tauri/src/commands/preview.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: 添加命令（放在 `write_temp_csl` 之前）**

在 `preview.rs` 中，将 `write_temp_csl` 命令整体删除，并在同一位置替换为：

```rust
/// 解析 appData/csl-cache 目录路径。
fn csl_cache_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("csl-cache"))
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))
}

/// 按「用户样式目录 → appData/csl-cache」查找现成的父样式文件。
/// 未命中返回 None；styles_dir 为 None 时跳过第一步。
#[tauri::command]
pub fn locate_csl(
    app: tauri::AppHandle,
    style_name: String,
    styles_dir: Option<String>,
) -> Result<Option<String>, String> {
    if let Some(dir) = styles_dir {
        if let Some(path) = find_csl_in_dir(std::path::Path::new(&dir), &style_name) {
            return Ok(Some(path.to_string_lossy().to_string()));
        }
    }
    let cache = csl_cache_dir(&app)?;
    let path = cache.join(format!("{}.csl", style_name));
    if path.is_file() {
        Ok(Some(path.to_string_lossy().to_string()))
    } else {
        Ok(None)
    }
}

/// 把解析后的完整父样式写入 appData/csl-cache/<style_name>.csl，返回路径。
#[tauri::command]
pub fn write_csl_cache(
    app: tauri::AppHandle,
    style_name: String,
    content: String,
) -> Result<String, String> {
    let cache = csl_cache_dir(&app)?;
    let path = write_csl_cache_to(&cache, &style_name, &content)?;
    Ok(path.to_string_lossy().to_string())
}
```

- [ ] **Step 2: 更新 lib.rs 注册**

在 `src-tauri/src/lib.rs` 中，把：

```rust
            commands::preview::write_temp_csl,
```

替换为：

```rust
            commands::preview::locate_csl,
            commands::preview::write_csl_cache,
```

- [ ] **Step 3: 编译 + 测试**

Run: `cd src-tauri && cargo check 2>&1 | tail -3 && cargo test preview::tests 2>&1 | tail -3`
Expected: `Finished` / `test result: ok. 5 passed`

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands/preview.rs src-tauri/src/lib.rs
git commit -m "feat(tauri): locate_csl / write_csl_cache commands (persistent CSL cache)"
```

---

### Task 3: TS 抽 `extractDependentParentName` + 重构 `resolveDependentStyle`（TDD）

**Files:**
- Modify: `packages/app/src/lib/citation-engine.ts`
- Modify: `packages/app/src/lib/citation-engine.test.ts`

- [ ] **Step 1: 在测试文件追加 `extractDependentParentName` 用例**

在 `citation-engine.test.ts` 中把 import 改为：

```ts
import {
  CitationEngine,
  extractDependentParentName,
  resolveDependentStyle,
} from "./citation-engine.ts";
```

并在文件末尾（`resolveDependentStyle` describe 块之后）追加：

```ts
describe("extractDependentParentName", () => {
  it("returns the parent name for rel-before-href order", () => {
    const xml =
      '<style><info><link rel="independent-parent" href="styles/elsevier-harvard.csl"/></info></style>';
    expect(extractDependentParentName(xml)).toBe("elsevier-harvard");
  });

  it("returns the parent name for href-before-rel order", () => {
    const xml =
      '<style><info><link href="http://www.zotero.org/styles/apa.csl" rel="independent-parent"/></info></style>';
    expect(extractDependentParentName(xml)).toBe("apa");
  });

  it("returns null for a non-dependent style", () => {
    expect(
      extractDependentParentName(
        '<style xmlns="http://purl.org/net/xbiblio/csl"><info><title>X</title></info></style>',
      ),
    ).toBeNull();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd packages/app && pnpm test 2>&1 | tail -15`
Expected: FAIL —— `citation-engine.test.ts` transform/import 错误（`extractDependentParentName` 未导出）或 `TypeError: extractDependentParentName is not a function`。

- [ ] **Step 3: 实现 `extractDependentParentName` 并重构 `resolveDependentStyle`**

在 `citation-engine.ts` 中，`resolveDependentStyle` 之前新增导出纯函数：

```ts
/** Extract the parent style name from a dependent CSL stub, or null. */
export function extractDependentParentName(xml: string): string | null {
  const match = xml.match(
    /rel="independent-parent"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*rel="independent-parent"/,
  );
  if (!match) return null;
  const parentUrl = match[1] || match[2];
  const nameMatch = parentUrl.match(/\/([^/]+?)(?:\.csl)?$/);
  return nameMatch ? nameMatch[1] : null;
}
```

把 `resolveDependentStyle` 函数体整体替换为（缓存键从 URL 改为 style name，行为等价）：

```ts
/**
 * Resolve a dependent CSL style by fetching its independent parent.
 * Zotero-downloaded CSLs may only reference the parent (rel="independent-parent"),
 * so we resolve memory → localStorage cache → GitHub raw.
 */
export async function resolveDependentStyle(xml: string): Promise<string> {
  const styleName = extractDependentParentName(xml);
  if (!styleName) return xml;

  if (memCache.has(styleName)) return memCache.get(styleName)!;

  const cached = readDiskCache()[styleName];
  if (cached && cached.includes("<style") && cached.includes("</style>")) {
    memCache.set(styleName, cached);
    return cached;
  }

  const rawUrl = `https://raw.githubusercontent.com/citation-style-language/styles/master/${styleName}.csl`;
  try {
    const res = await fetch(rawUrl, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "pandown" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const content = await res.text();
    if (content.includes("<style") && content.includes("</style>")) {
      memCache.set(styleName, content);
      writeDiskCache(styleName, content);
      return content;
    }
  } catch (error) {
    console.warn("[citation] failed to fetch parent style:", styleName, String(error));
  }
  return xml;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd packages/app && pnpm test 2>&1 | tail -8`
Expected: `Test Files 6 passed` / `Tests 56 passed`（原 53 + 新 3）。

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/lib/citation-engine.ts packages/app/src/lib/citation-engine.test.ts
git commit -m "refactor(app): extract extractDependentParentName; key parent cache by name"
```

---

### Task 4: `lib/csl-resolve.ts` 统一解析（TDD）

**Files:**
- Create: `packages/app/src/lib/csl-resolve.ts`
- Create: `packages/app/src/lib/csl-resolve.test.ts`

- [ ] **Step 1: 写失败测试**

创建 `packages/app/src/lib/csl-resolve.test.ts`：

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "@tauri-apps/api/core";
import { resolveCsl } from "./csl-resolve.ts";

const mockedInvoke = vi.mocked(invoke);

const DEPENDENT_XML =
  '<style xmlns="http://purl.org/net/xbiblio/csl"><info><link rel="independent-parent" href="styles/elsevier-harvard.csl"/></info></style>';
const PARENT_XML =
  '<style xmlns="http://purl.org/net/xbiblio/csl" version="1.0">FULL_PARENT</style>';

afterEach(() => {
  mockedInvoke.mockReset();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("resolveCsl", () => {
  it("passes through a non-dependent style", async () => {
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return PARENT_XML;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out).toEqual({ path: "raw.csl", content: PARENT_XML });
    expect(mockedInvoke).not.toHaveBeenCalledWith("locate_csl", expect.anything());
  });

  it("uses the styles dir when it contains the parent", async () => {
    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "read_file" && args.path === "raw.csl") return DEPENDENT_XML;
      if (cmd === "locate_csl") return "C:/zotero/styles/elsevier-harvard.csl";
      if (cmd === "read_file" && args.path === "C:/zotero/styles/elsevier-harvard.csl")
        return PARENT_XML;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", "C:/zotero/styles");
    expect(out.path).toBe("C:/zotero/styles/elsevier-harvard.csl");
    expect(out.content).toContain("FULL_PARENT");
  });

  it("uses the appData cache when the styles dir is unset", async () => {
    mockedInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "read_file" && args.path === "raw.csl") return DEPENDENT_XML;
      if (cmd === "locate_csl") return "C:/cache/elsevier-harvard.csl";
      if (cmd === "read_file" && args.path === "C:/cache/elsevier-harvard.csl")
        return PARENT_XML;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out.path).toBe("C:/cache/elsevier-harvard.csl");
  });

  it("fetches over the network and writes the cache on a miss", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, text: async () => PARENT_XML }),
    );
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return DEPENDENT_XML;
      if (cmd === "locate_csl") return null;
      if (cmd === "write_csl_cache") return "C:/cache/elsevier-harvard.csl";
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out.path).toBe("C:/cache/elsevier-harvard.csl");
    expect(out.content).toContain("FULL_PARENT");
    expect(mockedInvoke).toHaveBeenCalledWith("write_csl_cache", {
      styleName: "elsevier-harvard",
      content: PARENT_XML,
    });
  });

  it("falls back to the stub when the fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );
    mockedInvoke.mockImplementation(async (cmd) => {
      if (cmd === "read_file") return DEPENDENT_XML;
      if (cmd === "locate_csl") return null;
      throw new Error(`unexpected ${cmd}`);
    });
    const out = await resolveCsl("raw.csl", null);
    expect(out).toEqual({ path: "raw.csl", content: DEPENDENT_XML });
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd packages/app && pnpm test csl-resolve 2>&1 | tail -8`
Expected: FAIL（`csl-resolve.ts` 模块不存在 → 导入错误）。

- [ ] **Step 3: 创建 `packages/app/src/lib/csl-resolve.ts`**

```ts
import { invoke } from "@tauri-apps/api/core";
import {
  extractDependentParentName,
  resolveDependentStyle,
} from "./citation-engine.ts";

export interface ResolvedCsl {
  /** --csl 路径：本地命中文件或写入 appData 缓存后的路径。 */
  path: string;
  /** 完整样式内容：交给实时引擎的 citeproc-js。 */
  content: string;
}

/**
 * 解析 CSL 一次，产出 pandoc 可用的路径与实时引擎可用的内容。
 * 查找链：用户样式目录文件 → appData/csl-cache 持久缓存 → 内存/localStorage → 网络。
 * 全部失败时回退原始路径与原始内容（pandoc 慢路径仅此情形复现）。
 */
export async function resolveCsl(
  rawPath: string,
  stylesDir: string | null,
): Promise<ResolvedCsl> {
  const raw = await invoke<string>("read_file", { path: rawPath });
  const parent = extractDependentParentName(raw);
  if (!parent) return { path: rawPath, content: raw };

  // 1. 本地文件：用户样式目录 → appData 持久缓存。
  const localPath = await invoke<string | null>("locate_csl", {
    styleName: parent,
    stylesDir,
  });
  if (localPath) {
    const content = await invoke<string>("read_file", { path: localPath }).catch(
      () => null,
    );
    if (content) return { path: localPath, content };
  }

  // 2. 内存/localStorage/网络（resolveDependentStyle 已有缓存），成功后落盘到 appData。
  const resolved = await resolveDependentStyle(raw);
  if (resolved !== raw) {
    const cachePath = await invoke<string>("write_csl_cache", {
      styleName: parent,
      content: resolved,
    });
    return { path: cachePath, content: resolved };
  }

  // 3. 网络失败 → 回退原始 stub。
  return { path: rawPath, content: raw };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd packages/app && pnpm test 2>&1 | tail -8`
Expected: `Test Files 7 passed` / `Tests 61 passed`（56 + 新 5）。

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/lib/csl-resolve.ts packages/app/src/lib/csl-resolve.test.ts
git commit -m "feat(app): resolveCsl — unified local-first CSL resolution for live + pandoc paths"
```

---

### Task 5: `CitationSettings.stylesDir` + App.tsx 接入 `resolveCsl`

**Files:**
- Modify: `packages/app/src/lib/citation-settings.ts`
- Modify: `packages/app/src/App.tsx`

- [ ] **Step 1: 扩展 `CitationSettings` 类型**

在 `citation-settings.ts` 中：

```ts
export type CitationSettings = {
  enabled: boolean;
  bibliographyPath: string;
  cslPath: string;
  stylesDir: string;
};

export const defaultCitationSettings: CitationSettings = {
  enabled: false,
  bibliographyPath: "",
  cslPath: "",
  stylesDir: "",
};
```

并在 `normalizeCitationSettings` 返回对象中新增一行（紧随 `cslPath`）：

```ts
    stylesDir: normalizePath(settings.stylesDir),
```

- [ ] **Step 2: App.tsx 替换旧解析块**

在 `App.tsx` 中：

(a) 把 import `import { CitationEngine, resolveDependentStyle } from "./lib/citation-engine.ts";` 改为：

```ts
import { CitationEngine } from "./lib/citation-engine.ts";
import { resolveCsl } from "./lib/csl-resolve.ts";
```

(b) 把 `resolvedCsl` state 类型改为：

```ts
  const [resolvedCsl, setResolvedCsl] = useState<{
    rawPath: string;
    stylesDir: string;
    resolvedPath: string;
  } | null>(null);
```

(c) 把 `effectiveCslPath` 计算改为同时校验 stylesDir：

```ts
  const effectiveCslPath =
    resolvedCsl &&
    resolvedCsl.rawPath === citationSettings.cslPath &&
    resolvedCsl.stylesDir === citationSettings.stylesDir
      ? resolvedCsl.resolvedPath
      : citationSettings.cslPath;
```

(d) 把引擎构建 effect 中从 `const styleXml = settings.cslPath` 到 `setResolvedCsl(resolved);` 的整段替换为：

```ts
      // 解析 CSL 一次：实时引擎用内容，pandoc 预览/导出用稳定路径
      // （样式目录 → appData 缓存 → 网络）。
      const cslPath = settings.cslPath;
      let resolved: { path: string; content: string } = {
        path: cslPath,
        content: chicagoCitationStyle,
      };
      if (cslPath) {
        resolved = await resolveCsl(cslPath, settings.stylesDir || null).catch(
          () => ({ path: cslPath, content: chicagoCitationStyle }),
        );
      }
      if (cancelled) return;

      const engine = new CitationEngine(resolved.content, enUsCitationLocale);
      currentEngine = engine;
      engineRef.current = engine;
      await engine.init();
      if (cancelled) {
        engine.dispose();
        return;
      }

      setResolvedCsl(
        resolved.path !== cslPath
          ? {
              rawPath: cslPath,
              stylesDir: settings.stylesDir,
              resolvedPath: resolved.path,
            }
          : null,
      );
```

（注：此替换同时删除旧实现里 `invoke<string>("read_file", ...)` 读 CSL 的两处与 `write_temp_csl` 调用；`chicagoCitationStyle` 仍用于回退默认值。effect 下方读取 bibliography 的 `invoke` 保持不变。）

- [ ] **Step 3: 类型检查 + 测试**

Run: `cd packages/app && pnpm typecheck && pnpm test 2>&1 | tail -8`
Expected: typecheck 无输出错误；`Tests 61 passed`。

- [ ] **Step 4: Commit**

```bash
git add packages/app/src/lib/citation-settings.ts packages/app/src/App.tsx
git commit -m "feat(app): wire resolveCsl into engine build; persist stylesDir setting"
```

---

### Task 6: SettingsPanel「CSL 样式目录」UI

**Files:**
- Modify: `packages/app/src/components/SettingsPanel.tsx`

- [ ] **Step 1: 在「CSL 样式路径」行之后追加新行**

找到「CSL 样式路径」`SettingsRow` 结束（`/>`）的位置，在它之后追加：

```tsx
            <SettingsRow
              label="CSL 样式目录"
              hint="可选。指向含完整样式文件的目录（如 Zotero 的 styles 目录），优先于自动拉取；留空则使用缓存/网络。"
              control={
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="text"
                    value={citationSettings.stylesDir}
                    onChange={(e) =>
                      onSaveCitationSettings({
                        ...citationSettings,
                        stylesDir: e.target.value,
                      })
                    }
                    placeholder="(留空 = 缓存/网络)"
                    style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const path = await open({ directory: true });
                      if (typeof path === "string") {
                        onSaveCitationSettings({
                          ...citationSettings,
                          stylesDir: path,
                        });
                      }
                    }}
                    style={{ padding: "4px 10px", border: "1px solid var(--border-default)", borderRadius: 4, background: "var(--bg-surface)", fontSize: 12, cursor: "pointer" }}
                  >
                    选择目录
                  </button>
                </div>
              }
            />
```

（`open` 已从 `@tauri-apps/plugin-dialog` 导入，无需新增 import。）

- [ ] **Step 2: 类型检查**

Run: `cd packages/app && pnpm typecheck`
Expected: 无输出错误。

- [ ] **Step 3: Commit**

```bash
git add packages/app/src/components/SettingsPanel.tsx
git commit -m "feat(app): settings row for CSL styles directory"
```

---

### Task 7: 全量验证 + 重建 release 可执行文件

**Files:**
- 无（仅验证与构建）

- [ ] **Step 1: Rust 全量检查与测试**

Run: `cd src-tauri && cargo check 2>&1 | tail -3 && cargo test 2>&1 | tail -3`
Expected: `Finished` / `test result: ok`（含 `preview::tests` 5 项）。

- [ ] **Step 2: 前端类型检查与测试**

Run: `cd packages/app && pnpm typecheck && pnpm test 2>&1 | tail -6`
Expected: typecheck 无错误；`Test Files 7 passed` / `Tests 61 passed`。

- [ ] **Step 3: 重建前端 dist**

Run: `cd "C:\Users\xingy\Desktop\开发\journalwrite\pandown" && pnpm build`
Expected: `✓ built in ...s`（出现 chunk 体积警告可忽略）。

- [ ] **Step 4: 重建 release exe**

Run: `cd src-tauri && cargo build --release`
Expected: `Finished \`release\` profile`.

- [ ] **Step 5: 手动验收清单**

用新 `src-tauri/target/release/pandown.exe` 验证：
1. 启用引文 + 选择 `C:\Users\xingy\Desktop\Write\artival_v8\environmental-research.csl`（依赖样式）→ pandoc 预览不再弹终端窗口、首次约 0.5–1.5s、后续秒开。
2. 设置面板出现「CSL 样式目录」；指向 `C:\Users\xingy\Zotero\styles` → 断网时 pandoc 预览仍正常。
3. `%APPDATA%\com.pandown.app\csl-cache\` 下出现 `elsevier-harvard.csl`。

---

## Self-Review

**Spec 覆盖核对：**
- 持久缓存 `write_csl_cache` / `locate_csl` → Task 1、2 ✓
- 样式目录设置（类型 + UI + 优先级）→ Task 5（类型）、6（UI）、`locate_csl` 的 styles_dir 分支（Task 2）✓
- 实时引擎并入统一链（`resolveCsl` 产出 content 喂 `CitationEngine`）→ Task 4、5 ✓
- 移除 `write_temp_csl` → Task 2 ✓
- 回退语义（网络失败 → 原始 stub）→ Task 4 步骤 3 注释 + 测试 ✓
- `effectiveCslPath` 同时校验 rawPath 与 stylesDir → Task 5 步骤 2(c) ✓
- 测试（Rust locate/write、TS extract + resolveCsl 链）→ Task 1、3、4 ✓

**类型一致性核对：** `resolveCsl` 返回 `{ path, content }`（Task 4）与 App.tsx 使用处（Task 5）一致；`extractDependentParentName` 命名在 Task 3/4 一致；Rust 命令参数 `style_name`/`styles_dir` 与前端 camelCase `styleName`/`stylesDir`（Tauri v2 默认转换）一致；`locate_csl` 返回 `Option<String>` ↔ `string | null`。
