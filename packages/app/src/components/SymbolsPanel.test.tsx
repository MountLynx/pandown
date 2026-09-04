import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SymbolsPanel } from "./SymbolsPanel.tsx";
import { MRU_KEY } from "../lib/use-symbol-mru.ts";

function renderPanel(props: Partial<Parameters<typeof SymbolsPanel>[0]> = {}) {
  const onInsert = vi.fn();
  render(<SymbolsPanel onInsert={onInsert} {...props} />);
  return { onInsert };
}

describe("SymbolsPanel", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("shows unicode tab by default with greek group", () => {
    renderPanel();
    expect(screen.getByText("希腊字母")).toBeInTheDocument();
    expect(screen.getByTitle("alpha（U+03B1）")).toBeInTheDocument();
  });

  it("switches to the latex tab", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "LaTeX 公式" }));
    expect(screen.getByText(/结构模板/)).toBeInTheDocument();
    expect(screen.queryByText("希腊字母")).not.toBeInTheDocument();
  });

  it("renders latex cells as katex html", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "LaTeX 公式" }));
    expect(document.querySelector(".katex")).not.toBeNull();
  });

  it("inserts a unicode char on click", () => {
    const { onInsert } = renderPanel();
    fireEvent.click(screen.getByTitle("破折号（U+2014）"));
    expect(onInsert).toHaveBeenCalledWith("—");
  });

  it("inserts a bare latex command on click", () => {
    const { onInsert } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "LaTeX 公式" }));
    fireEvent.click(screen.getByTitle(/分式 \\frac\{a\}\{b\}/));
    expect(onInsert).toHaveBeenCalledWith("\\frac{a}{b}");
  });

  it("inserts the multi-line matrix template on click", () => {
    const { onInsert } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "LaTeX 公式" }));
    fireEvent.click(screen.getByTitle(/圆括号矩阵/));
    expect(onInsert).toHaveBeenCalledWith(
      "\\begin{pmatrix}\n  a & b \\\\\n  c & d\n\\end{pmatrix}",
    );
  });

  it("filters by name and shows the empty state", () => {
    renderPanel();
    fireEvent.change(screen.getByPlaceholderText("搜索符号…"), {
      target: { value: "破折号" },
    });
    expect(screen.getByTitle("破折号（U+2014）")).toBeInTheDocument();
    expect(screen.queryByTitle("乘号（U+00D7）")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("搜索符号…"), {
      target: { value: "zzz 不存在" },
    });
    expect(screen.getByText("无匹配符号")).toBeInTheDocument();
  });

  it("hides the mru row until something is used", () => {
    const { onInsert } = renderPanel();
    expect(screen.queryByText("常用")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle("破折号（U+2014）"));
    expect(screen.getByText("常用")).toBeInTheDocument();
    const mruCell = screen.getAllByTitle("破折号（U+2014）");
    expect(mruCell.length).toBe(2); // mru row + grid
    fireEvent.click(mruCell[0]);
    expect(onInsert).toHaveBeenCalledTimes(2);
  });

  it("resolves mru entries against the catalog and drops stale ones", () => {
    localStorage.setItem(MRU_KEY, JSON.stringify(["—", "stale-gone"]));
    renderPanel();
    expect(screen.getByText("常用")).toBeInTheDocument();
    expect(screen.getAllByTitle("破折号（U+2014）")).toHaveLength(2);
  });

  it("hides the mru row while searching", () => {
    localStorage.setItem(MRU_KEY, JSON.stringify(["—"]));
    renderPanel();
    expect(screen.getByText("常用")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("搜索符号…"), {
      target: { value: "箭头" },
    });
    expect(screen.queryByText("常用")).not.toBeInTheDocument();
  });
});
