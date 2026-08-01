import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UnsavedDialog } from "./UnsavedDialog.tsx";

describe("UnsavedDialog", () => {
  afterEach(cleanup);

  it("renders three choices", () => {
    render(<UnsavedDialog onChoose={() => {}} />);
    expect(screen.getByText("保存")).toBeInTheDocument();
    expect(screen.getByText("不保存")).toBeInTheDocument();
    expect(screen.getByText("取消")).toBeInTheDocument();
  });

  it("reports save", () => {
    const onChoose = vi.fn();
    render(<UnsavedDialog onChoose={onChoose} />);
    screen.getByText("保存").click();
    expect(onChoose).toHaveBeenCalledWith("save");
  });

  it("reports discard", () => {
    const onChoose = vi.fn();
    render(<UnsavedDialog onChoose={onChoose} />);
    screen.getByText("不保存").click();
    expect(onChoose).toHaveBeenCalledWith("discard");
  });

  it("reports cancel", () => {
    const onChoose = vi.fn();
    render(<UnsavedDialog onChoose={onChoose} />);
    screen.getByText("取消").click();
    expect(onChoose).toHaveBeenCalledWith("cancel");
  });
});
