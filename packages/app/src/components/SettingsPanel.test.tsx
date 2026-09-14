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
  showLineNumbers: false,
  lineSpacing: 1.5,
  focusMode: false,
  selectionHighlight: true,
  bodyFontPrimary: "",
  bodyFontFallback: "",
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
      showLineNumbers: false,
      lineSpacing: 1.5,
      focusMode: false,
      selectionHighlight: true,
      bodyFontPrimary: "",
      bodyFontFallback: "",
    });
  });
});

describe("SettingsPanel selection highlight", () => {
  afterEach(cleanup);

  it("renders the selection-highlight checkbox with the stored value", () => {
    renderPanel({
      fileSettings: { ...fileSettings, selectionHighlight: false },
    });
    expect(screen.getByLabelText("选区联动高亮")).not.toBeChecked();
  });

  it("toggling selection highlight reports the new settings", () => {
    const { onSaveFileSettings } = renderPanel();
    screen.getByLabelText("选区联动高亮").click();
    expect(onSaveFileSettings).toHaveBeenCalledWith({
      ...fileSettings,
      selectionHighlight: false,
    });
  });
});

describe("SettingsPanel focus mode", () => {
  afterEach(cleanup);

  it("renders the focus-mode checkbox with the stored value", () => {
    renderPanel({ fileSettings: { ...fileSettings, focusMode: true } });
    expect(screen.getByLabelText("专注模式")).toBeChecked();
  });

  it("toggling focus mode reports the new settings", () => {
    const { onSaveFileSettings } = renderPanel();
    screen.getByLabelText("专注模式").click();
    expect(onSaveFileSettings).toHaveBeenCalledWith({
      ...fileSettings,
      focusMode: true,
    });
  });
});

describe("SettingsPanel editor section", () => {
  afterEach(cleanup);

  it("renders the line-number checkbox with the stored value", () => {
    renderPanel({
      fileSettings: { ...fileSettings, showLineNumbers: true },
    });
    expect(screen.getByLabelText("行号显示")).toBeChecked();
  });

  it("toggling line numbers reports the new settings", () => {
    const { onSaveFileSettings } = renderPanel();
    screen.getByLabelText("行号显示").click();
    expect(onSaveFileSettings).toHaveBeenCalledWith({
      ...fileSettings,
      showLineNumbers: true,
    });
  });

  it("renders the line-spacing input with the stored value", () => {
    renderPanel({ fileSettings: { ...fileSettings, lineSpacing: 2 } });
    expect(screen.getByLabelText("行间距")).toHaveValue(2);
  });

  it("changing line spacing reports the clamped value", () => {
    const { onSaveFileSettings } = renderPanel();
    const input = screen.getByLabelText("行间距");
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, "2.5");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onSaveFileSettings).toHaveBeenCalledWith({
      ...fileSettings,
      lineSpacing: 2.5,
    });
  });
});

describe("SettingsPanel font section", () => {
  afterEach(cleanup);

  it("renders primary and fallback font inputs with stored values", () => {
    renderPanel({
      fileSettings: {
        ...fileSettings,
        bodyFontPrimary: "Segoe UI",
        bodyFontFallback: "微软雅黑",
      },
    });
    expect(screen.getByLabelText("主字体")).toHaveValue("Segoe UI");
    expect(screen.getByLabelText("回退字体")).toHaveValue("微软雅黑");
  });

  it("typing a primary font reports updated settings", () => {
    const { onSaveFileSettings } = renderPanel();
    const input = screen.getByLabelText("主字体") as HTMLInputElement;
    // React 受控输入：经原生 value setter 触发 onChange
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, "Consolas");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(onSaveFileSettings).toHaveBeenCalledWith(
      expect.objectContaining({ bodyFontPrimary: "Consolas" }),
    );
  });

  it("previews the composed font on the primary input itself", () => {
    renderPanel({
      fileSettings: { ...fileSettings, bodyFontPrimary: "Consolas" },
    });
    const input = screen.getByLabelText("主字体") as HTMLElement;
    expect(input.style.fontFamily).toContain("Consolas");
    expect(input.style.fontFamily).toContain("sans-serif");
  });
});
