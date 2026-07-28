import { useState, useRef, useEffect, useCallback, type ReactNode } from "react";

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

interface MenuBarProps {
  groups: MenuGroup[];
  onOpenSettings?: () => void;
  onExport?: () => void;
}

export function MenuBar({ groups, onOpenSettings, onExport }: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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

  const allGroups: MenuGroup[] = [
    ...groups,
    {
      label: "设置",
      items: [
        { label: "打开设置", action: onOpenSettings },
      ],
    },
    {
      label: "导出",
      items: [
        { label: "导出文档…", action: onExport },
      ],
    },
  ];

  return (
    <div className="pandown-menubar" ref={menuRef}>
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
    </div>
  );
}
