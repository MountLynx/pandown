import { describe, expect, it } from "vitest";
import { matchShortcut } from "./shortcuts.ts";

function key(partial: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    key: "",
    ...partial,
  } as KeyboardEvent;
}

describe("matchShortcut", () => {
  it("maps Ctrl/Cmd+S to save", () => {
    expect(matchShortcut(key({ ctrlKey: true, key: "s" }))).toBe("save");
    expect(matchShortcut(key({ metaKey: true, key: "S" }))).toBe("save");
  });

  it("maps Ctrl+O / Ctrl+N / Ctrl+W", () => {
    expect(matchShortcut(key({ ctrlKey: true, key: "o" }))).toBe("open");
    expect(matchShortcut(key({ ctrlKey: true, key: "n" }))).toBe("new");
    expect(matchShortcut(key({ ctrlKey: true, key: "w" }))).toBe("close");
  });

  it("ignores shift-modified combos (Ctrl+Shift+S is strikethrough)", () => {
    expect(
      matchShortcut(key({ ctrlKey: true, shiftKey: true, key: "s" })),
    ).toBeNull();
  });

  it("ignores alt-modified and bare keys", () => {
    expect(
      matchShortcut(key({ ctrlKey: true, altKey: true, key: "s" })),
    ).toBeNull();
    expect(matchShortcut(key({ key: "s" }))).toBeNull();
    expect(matchShortcut(key({ ctrlKey: true, key: "x" }))).toBeNull();
  });
});
