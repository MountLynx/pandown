import { useState, type ReactNode } from "react";
import { setAutoAlignEnabled } from "@pandown/editor";
import { setPreviewRefreshMode, type PreviewRefreshMode } from "./PreviewPane.tsx";

interface SettingsPanelProps {
  onClose: () => void;
}

function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pandown-settings-section">
      <div className="pandown-settings-section-title">{title}</div>
      {children}
    </div>
  );
}

function SettingsRow({ label, hint, control }: { label: string; hint?: string; control: ReactNode }) {
  return (
    <div className="pandown-settings-row">
      <div>
        <div className="pandown-settings-label">{label}</div>
        {hint && <div className="pandown-settings-hint">{hint}</div>}
      </div>
      {control}
    </div>
  );
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const [refreshMode, setLocalRefreshMode] = useState<PreviewRefreshMode>("debounced");
  return (
    <div className="pandown-settings-overlay" onClick={onClose}>
      <div className="pandown-settings-panel" onClick={(e) => e.stopPropagation()}>
        <div className="pandown-settings-header">
          <span className="pandown-settings-title">设置</span>
          <button className="pandown-settings-close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="pandown-settings-body">
          <SettingsSection title="编辑器">
            <SettingsRow
              label="字体大小"
              hint="编辑器内容的字号"
              control={<input type="number" defaultValue={16} style={{ width: 64, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }} />}
            />
            <SettingsRow
              label="制表符宽度"
              control={<input type="number" defaultValue={4} style={{ width: 64, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }} />}
            />
            <SettingsRow
              label="自动换行"
              control={<input type="checkbox" defaultChecked style={{ accentColor: "var(--accent)" }} />}
            />
            <SettingsRow
              label="行号显示"
              control={<input type="checkbox" style={{ accentColor: "var(--accent)" }} />}
            />
            <SettingsRow
              label="编辑时自动对齐表格"
              hint="编辑表格内容后自动重新对齐"
              control={
                <input
                  type="checkbox"
                  defaultChecked={false}
                  onChange={(e) => setAutoAlignEnabled(e.target.checked)}
                  style={{ accentColor: "var(--accent)" }}
                />
              }
            />
          </SettingsSection>

          <SettingsSection title="预览">
            <SettingsRow
              label="预览刷新强度"
              hint="手动：点击按钮刷新；自动：编辑后自动刷新"
              control={
                <select
                  value={refreshMode}
                  onChange={(e) => {
                    const mode = e.target.value as PreviewRefreshMode;
                    setLocalRefreshMode(mode);
                    setPreviewRefreshMode(mode);
                  }}
                  style={{ padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                >
                  <option value="manual">手动刷新</option>
                  <option value="debounced">自动刷新</option>
                </select>
              }
            />
            <SettingsRow
              label="预览 CSS"
              hint="自定义预览样式表路径"
              control={<input type="text" defaultValue="" placeholder="/path/to/custom.css" style={{ width: 200, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }} />}
            />
          </SettingsSection>

          <SettingsSection title="导出">
            <SettingsRow
              label="默认导出格式"
              control={
                <select style={{ padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}>
                  <option>DOCX</option>
                  <option>HTML</option>
                  <option>PDF</option>
                  <option>LaTeX</option>
                </select>
              }
            />
            <SettingsRow
              label="默认 CSL 样式"
              hint="引文格式"
              control={<input type="text" defaultValue="apa" style={{ width: 200, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }} />}
            />
          </SettingsSection>

          <SettingsSection title="关于">
            <div style={{ fontSize: 13, color: "var(--text-body)", lineHeight: 1.6 }}>
              <strong>Pandown</strong> v0.1.0<br />
              基于 Pandoc 的 Markdown 编辑器
            </div>
          </SettingsSection>
        </div>
      </div>
    </div>
  );
}
