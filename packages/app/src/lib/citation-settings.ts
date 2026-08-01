import { load } from "@tauri-apps/plugin-store";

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

export function normalizeCitationSettings(value: unknown): CitationSettings {
  if (typeof value !== "object" || value === null) {
    return { ...defaultCitationSettings };
  }
  const settings = value as Partial<CitationSettings>;
  return {
    enabled: typeof settings.enabled === "boolean" ? settings.enabled : false,
    bibliographyPath: normalizePath(settings.bibliographyPath),
    cslPath: normalizePath(settings.cslPath),
    stylesDir: normalizePath(settings.stylesDir),
  };
}

function normalizePath(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, 1000);
}

const STORE_KEY = "citationSettings";

async function loadSettingsStore() {
  // Default path: app data dir, file "settings.json"
  return await load("settings.json", { autoSave: false });
}

export async function getStoredCitationSettings(): Promise<CitationSettings> {
  try {
    const store = await loadSettingsStore();
    const stored = await store.get<Partial<CitationSettings>>(STORE_KEY);
    return normalizeCitationSettings(stored);
  } catch {
    return { ...defaultCitationSettings };
  }
}

export async function saveStoredCitationSettings(
  settings: CitationSettings,
): Promise<void> {
  const store = await loadSettingsStore();
  await store.set(STORE_KEY, normalizeCitationSettings(settings));
  await store.save();
}
