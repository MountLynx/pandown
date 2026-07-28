import { useState, useCallback } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

type Platform = "windows" | "macos" | "linux";

function resolvePlatform(): Platform {
  if (typeof navigator === "undefined") return "windows";
  const ua = navigator.userAgent;
  if (ua.includes("Mac")) return "macos";
  if (ua.includes("Linux")) return "linux";
  return "windows";
}

export function CustomTitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const platform = resolvePlatform();

  const handleMinimize = useCallback(() => {
    getCurrentWindow().minimize();
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    const win = getCurrentWindow();
    const maximized = await win.isMaximized();
    if (maximized) {
      await win.unmaximize();
      setIsMaximized(false);
    } else {
      await win.maximize();
      setIsMaximized(true);
    }
  }, []);

  const handleClose = useCallback(() => {
    getCurrentWindow().close();
  }, []);

  // macOS uses red/yellow/green traffic lights, handled natively
  if (platform === "macos") {
    return (
      <div className="pandown-titlebar" data-tauri-drag-region>
        <div className="pandown-titlebar-drag" data-tauri-drag-region>
          <span className="pandown-titlebar-logo">Pandown</span>
        </div>
        <div className="pandown-window-controls" />
      </div>
    );
  }

  return (
    <div className="pandown-titlebar" data-tauri-drag-region>
      <div className="pandown-window-controls" style={{ flex: "0 0 96px" }}>
        {/* spacer for symmetry */}
      </div>
      <div className="pandown-titlebar-drag" data-tauri-drag-region>
        <span className="pandown-titlebar-logo">Pandown</span>
      </div>
      <div className="pandown-window-controls" style={{ flex: "0 0 96px", justifyContent: "flex-end" }}>
        <button className="pandown-window-btn" onClick={handleMinimize} aria-label="Minimize">
          ─
        </button>
        <button className="pandown-window-btn" onClick={handleToggleMaximize} aria-label={isMaximized ? "Restore" : "Maximize"}>
          {isMaximized ? "❐" : "□"}
        </button>
        <button className="pandown-window-btn close" onClick={handleClose} aria-label="Close">
          ✕
        </button>
      </div>
    </div>
  );
}
