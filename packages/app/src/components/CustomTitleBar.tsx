import { useState, useRef, useEffect, useCallback } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

interface MenuItem {
  label: string;
  shortcut?: string;
  action?: () => void;
  separator?: boolean;
  disabled?: boolean;
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
  disabled?: boolean;
}

interface CustomTitleBarProps {
  groups: MenuGroup[];
  filename?: string;
  /** 文档有未保存修改时文件名前缀 *。 */
  dirty?: boolean;
  onOpenSettings?: () => void;
}

function resolvePlatform(): "windows" | "macos" | "linux" {
  if (typeof navigator === "undefined") return "windows";
  const ua = navigator.userAgent;
  if (ua.includes("Mac")) return "macos";
  if (ua.includes("Linux")) return "linux";
  return "windows";
}

export function CustomTitleBar({ groups, filename, dirty, onOpenSettings }: CustomTitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const platform = resolvePlatform();

  const allGroups: MenuGroup[] = [
    ...groups,
    {
      label: "设置",
      items: [
        { label: "打开设置", action: onOpenSettings },
      ],
    },
  ];

  // Close menu on outside click/Escape
  useEffect(() => {
    if (!openMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("mousedown", handler);
    window.addEventListener("keydown", keyHandler);
    return () => {
      window.removeEventListener("mousedown", handler);
      window.removeEventListener("keydown", keyHandler);
    };
  }, [openMenu]);

  const handleMenuClick = useCallback((label: string) => {
    setOpenMenu((prev) => (prev === label ? null : label));
  }, []);

  const handleItemClick = useCallback((item: MenuItem) => {
    setOpenMenu(null);
    if (!item.disabled && item.action) item.action();
  }, []);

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

  if (platform === "macos") {
    return (
      <div className="pandown-titlebar" data-tauri-drag-region>
        <span className="pandown-titlebar-filename">{(dirty ? "*" : "") + (filename || "Pandown")}</span>
      </div>
    );
  }

  return (
    <div className="pandown-titlebar" ref={menuRef}>
      {/* Left: icon + menu tabs */}
      <div className="pandown-titlebar-left">
        <div className="pandown-titlebar-icon-wrap">
          <img src="/icon.ico" className="pandown-titlebar-icon" alt="" draggable={false} width="20" height="20" />
        </div>
        <nav className="pandown-titlebar-menus">
          {allGroups.map((group) => (
            <div key={group.label} className="pandown-menubar-item">
              <button
                className={`pandown-menubar-btn${group.disabled ? " placeholder" : ""}`}
                data-active={openMenu === group.label || undefined}
                onClick={() => !group.disabled && handleMenuClick(group.label)}
                disabled={group.disabled}
              >
                {group.label}
              </button>
              {openMenu === group.label && !group.disabled && (
                <div className="pandown-menubar-dropdown" role="menu">
                  {group.items.map((item, i) =>
                    item.separator ? (
                      <div key={i} className="pandown-menu-separator" />
                    ) : (
                      <button
                        key={i}
                        className={`pandown-menu-item${item.disabled ? " placeholder" : ""}`}
                        role="menuitem"
                        onClick={() => handleItemClick(item)}
                        disabled={item.disabled}
                      >
                        <span>{item.label}</span>
                        {item.shortcut && <kbd>{item.shortcut}</kbd>}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          ))}
        </nav>
      </div>

      {/* Center: filename */}
      <div className="pandown-titlebar-center" data-tauri-drag-region>
        <span className="pandown-titlebar-filename">{(dirty ? "*" : "") + (filename || "Pandown")}</span>
      </div>

      {/* Right: window controls */}
      <div className="pandown-titlebar-right">
        <div className="pandown-titlebar-winctrl">
          <button className="pandown-window-btn" onClick={handleMinimize} aria-label="Minimize">─</button>
          <button className="pandown-window-btn" onClick={handleToggleMaximize} aria-label={isMaximized ? "Restore" : "Maximize"}>
            {isMaximized ? "❐" : "□"}
          </button>
          <button className="pandown-window-btn close" onClick={handleClose} aria-label="Close">✕</button>
        </div>
      </div>
    </div>
  );
}
