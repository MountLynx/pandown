import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsPanel } from "./SettingsPanel.tsx";
import type { FileSettings } from "../lib/file-settings.ts";
import type { CitationSettings } from "../lib/citation-settings.ts";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

const citationSettings: CitationSettings = {
  enabled: false,
  bibliographyPath: "",
  cslPath: "",
  stylesDir: "",
};

const fileSettings: FileSettings = {
  autosaveEnabled: true,
  autosaveIntervalSec: 60,
};

function renderPanel(
  overrides: {
    fileSettings?: FileSettings;
    onSaveFileSettings?: (s: FileSettings) => void;
  } = {},
) {
  const onSaveFileSettings = overrides.onSaveFileSettings ?? vi.fn();
  render(
    <SettingsPanel
      onClose={vi.fn()}
      citationSettings={citationSettings}
      onSaveCitationSettings={vi.fn()}
      fileSettings={overrides.fileSettings ?? fileSettings}
      onSaveFileSettings={onSaveFileSettings}
    />,
  );
  return { onSaveFileSettings };
}

describe("SettingsPanel file section", () => {
  afterEach(cleanup);

  it("renders the autosave toggle with the stored value", () => {
    renderPanel();
    const checkbox = screen.getByLabelText("自动保存");
    expect(checkbox).toBeChecked();
  });

  it("toggling autosave reports the new settings", () => {
    const { onSaveFileSettings } = renderPanel();
    screen.getByLabelText("自动保存").click();
    expect(onSaveFileSettings).toHaveBeenCalledWith({
      autosaveEnabled: false,
      autosaveIntervalSec: 60,
    });
  });
});
