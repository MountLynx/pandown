import { EditorView } from "@codemirror/view";

const baseStyles = EditorView.theme(
  {
    "&": {
      height: "100%",
      fontSize: "16px",
      fontFamily: '"Noto Sans SC Variable", "Noto Sans SC", sans-serif',
      lineHeight: "1.65",
      color: "#333333",
      backgroundColor: "#FFFFFF",
    },
    ".cm-content": {
      padding: "24px 0",
      maxWidth: "780px",
      margin: "0 auto",
      caretColor: "#1A1C1E",
    },
    ".cm-cursor": {
      borderLeftColor: "#1A1C1E",
    },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: "#D4E2F5 !important",
    },
    ".cm-activeLine": {
      backgroundColor: "transparent",
    },
    ".cm-gutters": {
      display: "none",
    },
    ".cm-foldPlaceholder": {
      color: "#999999",
      border: "none",
      backgroundColor: "#F5F5F5",
      borderRadius: "4px",
      padding: "0 6px",
    },
    // Markdown syntax tokens (faded when idle)
    ".cm-pandown-syntax": {
      color: "#D7D5D5",
    },
  },
  { dark: false },
);

export const pandownTheme: import("@codemirror/state").Extension = [
  baseStyles,
];
