import { describe, it, expect, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { CustomTitleBar } from "./CustomTitleBar.tsx";

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isMaximized: async () => false,
    onResized: () => Promise.resolve(() => {}),
    startDragging: vi.fn(),
    toggleMaximize: vi.fn(),
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn(),
  }),
}));

function renderBar(props: { filename?: string; dirty?: boolean } = {}) {
  render(
    <CustomTitleBar
      groups={[]}
      filename={props.filename}
      dirty={props.dirty}
      onOpenSettings={vi.fn()}
    />,
  );
}

describe("CustomTitleBar filename", () => {
  afterEach(cleanup);

  it("renders the filename without a marker when clean", () => {
    renderBar({ filename: "notes.md" });
    expect(screen.getByText("notes.md")).toBeInTheDocument();
  });

  it("prefixes an asterisk when the document is dirty", () => {
    renderBar({ filename: "notes.md", dirty: true });
    expect(screen.getByText("*notes.md")).toBeInTheDocument();
  });

  it("falls back to the app name with the marker for unnamed dirty docs", () => {
    renderBar({ dirty: true });
    expect(screen.getByText("*Pandown")).toBeInTheDocument();
  });
});
