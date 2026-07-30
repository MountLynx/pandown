import { type PandownPlugin } from "../plugin.ts";

/**
 * Plugin definition for table formatting support.
 * Provides Enter/Tab commands for GFM pipe table editing.
 */
export const tablePlugin: PandownPlugin = {
  id: "pandown.table",
  commands: [
    {
      id: "pandown.table-enter",
      label: "Table Enter",
      run: () => false, // handled via keybinding override
    },
    {
      id: "pandown.table-tab",
      label: "Table Tab",
      run: () => false,
    },
  ],
};
