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
    }).catch(() => null);
    if (cachePath) return { path: cachePath, content: resolved };
    // 落盘失败：内容仍可用，实时引擎用它；pandoc 回退原始路径。
    return { path: rawPath, content: resolved };
  }

  // 3. 网络失败 → 回退原始 stub。
  return { path: rawPath, content: raw };
}
