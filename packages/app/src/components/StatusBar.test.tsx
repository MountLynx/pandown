import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatusBar } from "./StatusBar.tsx";

function renderBar(
  props: Partial<Parameters<typeof StatusBar>[0]> = {},
) {
  const onToggleMode = vi.fn();
  const onToggleEol = vi.fn();
  render(
    <StatusBar
      mode="wysiwyg"
      onToggleMode={onToggleMode}
      cursorLine={1}
      cursorCol={1}
      wordCount={0}
      fileEol="lf"
      onToggleEol={onToggleEol}
      {...props}
    />,
  );
  return { onToggleMode, onToggleEol };
}

describe("StatusBar", () => {
  afterEach(cleanup);

  it("shows LF by default", () => {
    renderBar();
    expect(screen.getByText("LF")).toBeInTheDocument();
  });

  it("shows CRLF when set", () => {
    renderBar({ fileEol: "crlf" });
    expect(screen.getByText("CRLF")).toBeInTheDocument();
  });

  it("toggles EOL on click", () => {
    const { onToggleEol } = renderBar();
    screen.getByText("LF").click();
    expect(onToggleEol).toHaveBeenCalled();
  });
});
