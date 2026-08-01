import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CitationPanel } from "./CitationPanel.tsx";
import type { CitationEntry } from "../lib/citation-types.ts";

const entries: CitationEntry[] = [
  {
    key: "smith2024",
    title: "A Study",
    authors: "Smith, John",
    year: "2024",
    type: "article",
    databasePath: "lib.bib",
  },
  {
    key: "jones2020",
    title: "A Book",
    authors: "Jones, Kate",
    year: "2020",
    type: "book",
    databasePath: "lib.bib",
  },
];

function renderPanel(props: Partial<Parameters<typeof CitationPanel>[0]> = {}) {
  const onInsert = vi.fn();
  const onRefresh = vi.fn();
  render(
    <CitationPanel
      entries={entries}
      databases={[{ path: "lib.bib", name: "lib.bib" }]}
      activeDatabase="lib.bib"
      onInsert={onInsert}
      onRefresh={onRefresh}
      {...props}
    />,
  );
  return { onInsert, onRefresh };
}

describe("CitationPanel", () => {
  afterEach(cleanup);

  it("lists citation entries", () => {
    renderPanel();
    expect(screen.getByText("Smith · (2024)")).toBeInTheDocument();
    expect(screen.getByText("Jones · (2020)")).toBeInTheDocument();
  });

  it("filters entries by search query", () => {
    renderPanel();
    fireEvent.change(screen.getByPlaceholderText("搜索引文…"), {
      target: { value: "smith" },
    });
    expect(screen.getByText("Smith · (2024)")).toBeInTheDocument();
    expect(screen.queryByText("Jones · (2020)")).not.toBeInTheDocument();
  });

  it("inserts a citation when an entry is clicked", () => {
    const { onInsert } = renderPanel();
    fireEvent.click(screen.getByText("Smith · (2024)"));
    expect(onInsert).toHaveBeenCalledWith("smith2024", "");
  });

  it("inserts a citation with a locator when provided", () => {
    const { onInsert } = renderPanel();
    fireEvent.change(screen.getByPlaceholderText("定位值"), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByText("Smith · (2024)"));
    expect(onInsert).toHaveBeenCalledWith("smith2024", "12");
  });

  it("shows only cited entries in reference mode", () => {
    const { onInsert } = renderPanel({
      entries: [
        { key: "smith2024", title: "A Study", authors: "Smith, John", year: "2024", type: "article", databasePath: "lib.bib" },
        { key: "jones2020", title: "A Book", authors: "Jones, Kate", year: "2020", type: "book", databasePath: "lib.bib" },
      ],
      documentContent: "See [@smith2024].",
    });
    fireEvent.click(screen.getByRole("button", { name: "引用" }));
    expect(screen.getByText("Smith · (2024)")).toBeInTheDocument();
    expect(screen.queryByText("Jones · (2020)")).not.toBeInTheDocument();
  });

  it("composes a typed locator when a type is selected", () => {
    const { onInsert } = renderPanel();
    fireEvent.change(screen.getByPlaceholderText("定位值"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("定位类型"), { target: { value: "p." } });
    fireEvent.click(screen.getByText("Smith · (2024)"));
    expect(onInsert).toHaveBeenCalledWith("smith2024", "p. 12");
  });

  it("sanitizes HTML in entry titles", () => {
    renderPanel({
      entries: [
        { key: "evil", title: "Safe <b>Bold</b> <img src=x onerror=alert(1)> end", authors: "X, Y", year: "2020", type: "book", databasePath: "lib.bib" },
      ],
    });
    const container = screen.getByText("Safe", { exact: false }).closest("span");
    expect(container).toBeTruthy();
    expect(container!.innerHTML).toContain("<b>Bold</b>");
    expect(container!.innerHTML).not.toContain("<img");
    expect(container!.innerHTML).not.toContain("onerror");
  });

  it("fires onRefresh when the refresh button is clicked", () => {
    const { onRefresh } = renderPanel();
    fireEvent.click(screen.getByLabelText("重新加载文献库"));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("disables the refresh button and marks it busy while loading", () => {
    renderPanel({ loading: true });
    const button = screen.getByLabelText("重新加载文献库");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveClass("loading");
  });
});
