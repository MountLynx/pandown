import { cleanup, render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "./Editor.tsx";

// 复现：启动恢复 / 新窗口加载（initialDoc 直接创建 view）不触发 docChanged，
// onDocChange 从未被调用 → App 的 docText 保持空 → 引用侧边栏「无匹配引用」。
describe("Editor initial doc reporting", () => {
  afterEach(cleanup);

  it("reports the initial document content on mount", async () => {
    const onDocChange = vi.fn();
    render(<Editor initialDoc="See [@smith2020] and [@jones2019]." onDocChange={onDocChange} />);
    await waitFor(() =>
      expect(onDocChange).toHaveBeenCalledWith(
        "See [@smith2020] and [@jones2019].",
      ),
    );
  });
});
