import { load } from "@tauri-apps/plugin-store";
import {
  PANDOWN_LINE_SPACING_MAX,
  PANDOWN_LINE_SPACING_MIN,
} from "@pandown/editor";

/** 初始"start 文档"内容，App 与 Editor 共用判定 fresh 状态。 */
export const START_DOC = "# Untitled\n\nStart writing…\n";

export const AUTOSAVE_INTERVALS_SEC = [15, 30, 60, 120, 300] as const;

export type FileSettings = {
  autosaveEnabled: boolean;
  autosaveIntervalSec: number;
  /** 编辑器显示行号。 */
  showLineNumbers: boolean;
  /** 行间距（行号不同的行之间），1.0–3.0，默认 1.5。 */
  lineSpacing: number;
  /** 专注模式：高亮光标所在行与预览对应位置。 */
  focusMode: boolean;
  /** 选区联动强调：对侧高亮显示选中行（编辑区 ↔ 预览）。 */
  selectionHighlight: boolean;
  /** 正文字体（编辑器+预览共用），空 = 内置默认栈。 */
  bodyFontPrimary: string;
  /** 正文回退字体（主字体缺字时使用），可空。 */
  bodyFontFallback: string;
};

export const defaultFileSettings: FileSettings = {
  autosaveEnabled: true,
  autosaveIntervalSec: 60,
  showLineNumbers: false,
  lineSpacing: 1.5,
  focusMode: false,
  selectionHighlight: true,
  bodyFontPrimary: "",
  bodyFontFallback: "",
};

export function normalizeFileSettings(value: unknown): FileSettings {
  if (typeof value !== "object" || value === null) {
    return { ...defaultFileSettings };
  }
  const s = value as Partial<FileSettings>;
  const interval =
    typeof s.autosaveIntervalSec === "number" &&
    (AUTOSAVE_INTERVALS_SEC as readonly number[]).includes(
      s.autosaveIntervalSec,
    )
      ? s.autosaveIntervalSec
      : defaultFileSettings.autosaveIntervalSec;
  const spacing =
    typeof s.lineSpacing === "number" &&
    s.lineSpacing >= PANDOWN_LINE_SPACING_MIN &&
    s.lineSpacing <= PANDOWN_LINE_SPACING_MAX
      ? s.lineSpacing
      : defaultFileSettings.lineSpacing;
  return {
    autosaveEnabled:
      typeof s.autosaveEnabled === "boolean"
        ? s.autosaveEnabled
        : defaultFileSettings.autosaveEnabled,
    autosaveIntervalSec: interval,
    showLineNumbers:
      typeof s.showLineNumbers === "boolean"
        ? s.showLineNumbers
        : defaultFileSettings.showLineNumbers,
    lineSpacing: spacing,
    focusMode:
      typeof s.focusMode === "boolean"
        ? s.focusMode
        : defaultFileSettings.focusMode,
    selectionHighlight:
      typeof s.selectionHighlight === "boolean"
        ? s.selectionHighlight
        : defaultFileSettings.selectionHighlight,
    bodyFontPrimary:
      typeof s.bodyFontPrimary === "string"
        ? s.bodyFontPrimary.trim()
        : defaultFileSettings.bodyFontPrimary,
    bodyFontFallback:
      typeof s.bodyFontFallback === "string"
        ? s.bodyFontFallback.trim()
        : defaultFileSettings.bodyFontFallback,
  };
}

const FILE_SETTINGS_KEY = "fileSettings";
const LAST_OPENED_KEY = "lastOpenedPath";

async function loadSettingsStore() {
  // Default path: app data dir, file "settings.json"（与 citation-settings 共用）
  return await load("settings.json", { autoSave: false });
}

export async function getStoredFileSettings(): Promise<FileSettings> {
  try {
    const store = await loadSettingsStore();
    const stored = await store.get<Partial<FileSettings>>(FILE_SETTINGS_KEY);
    return normalizeFileSettings(stored);
  } catch {
    return { ...defaultFileSettings };
  }
}

export async function saveStoredFileSettings(
  settings: FileSettings,
): Promise<void> {
  const store = await loadSettingsStore();
  await store.set(FILE_SETTINGS_KEY, normalizeFileSettings(settings));
  await store.save();
}

export async function getStoredLastOpenedPath(): Promise<string | null> {
  try {
    const store = await loadSettingsStore();
    const path = await store.get<string>(LAST_OPENED_KEY);
    return typeof path === "string" && path.trim() ? path : null;
  } catch {
    return null;
  }
}

export async function setStoredLastOpenedPath(
  path: string | null,
): Promise<void> {
  const store = await loadSettingsStore();
  if (path) {
    await store.set(LAST_OPENED_KEY, path);
  } else {
    await store.delete(LAST_OPENED_KEY);
  }
  await store.save();
}
