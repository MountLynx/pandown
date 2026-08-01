import { load } from "@tauri-apps/plugin-store";

/** 初始"start 文档"内容，App 与 Editor 共用判定 fresh 状态。 */
export const START_DOC = "# Untitled\n\nStart writing…\n";

export const AUTOSAVE_INTERVALS_SEC = [15, 30, 60, 120, 300] as const;

export type FileSettings = {
  autosaveEnabled: boolean;
  autosaveIntervalSec: number;
};

export const defaultFileSettings: FileSettings = {
  autosaveEnabled: true,
  autosaveIntervalSec: 60,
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
  return {
    autosaveEnabled:
      typeof s.autosaveEnabled === "boolean"
        ? s.autosaveEnabled
        : defaultFileSettings.autosaveEnabled,
    autosaveIntervalSec: interval,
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
