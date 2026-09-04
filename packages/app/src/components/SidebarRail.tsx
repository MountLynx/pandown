import { BookOpen, GitBranch, List, Sigma } from "lucide-react";

export type SidebarPanel = "outline" | "symbols" | "citation" | "git";

interface SidebarRailProps {
  active: SidebarPanel;
  citationAvailable: boolean;
  onSelect: (panel: SidebarPanel) => void;
}

export function SidebarRail({ active, citationAvailable, onSelect }: SidebarRailProps) {
  return (
    <nav className="pandown-sidebar-rail" aria-label="侧边栏切换">
      <button
        type="button"
        className={`pandown-rail-button ${active === "outline" ? "active" : ""}`}
        title="大纲"
        aria-label="大纲"
        aria-pressed={active === "outline"}
        onClick={() => onSelect("outline")}
      >
        <List size={18} />
      </button>
      <button
        type="button"
        className={`pandown-rail-button ${active === "symbols" ? "active" : ""}`}
        title="符号"
        aria-label="符号"
        aria-pressed={active === "symbols"}
        onClick={() => onSelect("symbols")}
      >
        <Sigma size={18} />
      </button>
      <button
        type="button"
        className={`pandown-rail-button ${active === "citation" ? "active" : ""}`}
        title={citationAvailable ? "引文" : "引文（未配置文献库）"}
        aria-label={citationAvailable ? "引文" : "引文，未配置文献库"}
        aria-pressed={active === "citation"}
        disabled={!citationAvailable}
        onClick={() => onSelect("citation")}
      >
        <BookOpen size={18} />
      </button>
      <button
        type="button"
        className={`pandown-rail-button ${active === "git" ? "active" : ""}`}
        title="Git"
        aria-label="Git"
        aria-pressed={active === "git"}
        onClick={() => onSelect("git")}
      >
        <GitBranch size={18} />
      </button>
    </nav>
  );
}
