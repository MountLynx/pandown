import { type ReactNode } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { setAutoAlignEnabled } from "@pandown/editor";
import type { CitationSettings } from "../lib/citation-settings.ts";
import {
  AUTOSAVE_INTERVALS_SEC,
  type FileSettings,
} from "../lib/file-settings.ts";
import { composeFontFamily } from "../lib/font-settings.ts";

interface SettingsPanelProps {
  onClose: () => void;
  citationSettings: CitationSettings;
  onSaveCitationSettings: (settings: CitationSettings) => void;
  fileSettings: FileSettings;
  onSaveFileSettings: (settings: FileSettings) => void;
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

export function SettingsPanel({ onClose, citationSettings, onSaveCitationSettings, fileSettings, onSaveFileSettings }: SettingsPanelProps) {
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
              hint="在编辑器左侧显示行号"
              control={
                <input
                  type="checkbox"
                  aria-label="行号显示"
                  checked={fileSettings.showLineNumbers}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      showLineNumbers: e.target.checked,
                    })
                  }
                  style={{ accentColor: "var(--accent)" }}
                />
              }
            />
            <SettingsRow
              label="行间距"
              hint="行号不同的行之间的间距；同一行的自动换行不受影响"
              control={
                <input
                  type="number"
                  aria-label="行间距"
                  min={1}
                  max={3}
                  step={0.05}
                  value={fileSettings.lineSpacing}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!isNaN(v)) {
                      onSaveFileSettings({
                        ...fileSettings,
                        lineSpacing: Math.min(3, Math.max(1, v)),
                      });
                    }
                  }}
                  style={{ width: 64, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                />
              }
            />
            <SettingsRow
              label="专注模式"
              hint="高亮光标所在行，并让预览跟随到对应位置"
              control={
                <input
                  type="checkbox"
                  aria-label="专注模式"
                  checked={fileSettings.focusMode}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      focusMode: e.target.checked,
                    })
                  }
                  style={{ accentColor: "var(--accent)" }}
                />
              }
            />
            <SettingsRow
              label="选区联动高亮"
              hint="编辑区或预览中选中文字时，对侧对应行高亮显示（不影响实际选中与复制）"
              control={
                <input
                  type="checkbox"
                  aria-label="选区联动高亮"
                  checked={fileSettings.selectionHighlight}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      selectionHighlight: e.target.checked,
                    })
                  }
                  style={{ accentColor: "var(--accent)" }}
                />
              }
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

          <SettingsSection title="字体">
            <SettingsRow
              label="主字体"
              hint="正文（编辑器+预览）字体；留空使用内置默认"
              control={
                <input
                  type="text"
                  aria-label="主字体"
                  placeholder="如：微软雅黑"
                  value={fileSettings.bodyFontPrimary}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      bodyFontPrimary: e.target.value,
                    })
                  }
                  style={{
                    width: 180,
                    padding: "4px 8px",
                    border: "1px solid var(--border-default)",
                    borderRadius: 4,
                    fontSize: 12,
                    fontFamily: composeFontFamily({
                      primary: fileSettings.bodyFontPrimary,
                      fallback: fileSettings.bodyFontFallback,
                    }),
                  }}
                />
              }
            />
            <SettingsRow
              label="回退字体"
              hint="主字体不含的字形（如中文）会用回退字体渲染"
              control={
                <input
                  type="text"
                  aria-label="回退字体"
                  placeholder="如：Segoe UI"
                  value={fileSettings.bodyFontFallback}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      bodyFontFallback: e.target.value,
                    })
                  }
                  style={{
                    width: 180,
                    padding: "4px 8px",
                    border: "1px solid var(--border-default)",
                    borderRadius: 4,
                    fontSize: 12,
                    fontFamily: composeFontFamily({
                      primary: fileSettings.bodyFontPrimary,
                      fallback: fileSettings.bodyFontFallback,
                    }),
                  }}
                />
              }
            />
          </SettingsSection>

          <SettingsSection title="文件">
            <SettingsRow
              label="自动保存"
              hint="定时保存已命名的文档；未命名文档不自动保存"
              control={
                <label>
                  <input
                    type="checkbox"
                    aria-label="自动保存"
                    checked={fileSettings.autosaveEnabled}
                    onChange={(e) =>
                      onSaveFileSettings({
                        ...fileSettings,
                        autosaveEnabled: e.target.checked,
                      })
                    }
                    style={{ accentColor: "var(--accent)" }}
                  />
                </label>
              }
            />
            <SettingsRow
              label="自动保存间隔"
              control={
                <select
                  value={fileSettings.autosaveIntervalSec}
                  disabled={!fileSettings.autosaveEnabled}
                  onChange={(e) =>
                    onSaveFileSettings({
                      ...fileSettings,
                      autosaveIntervalSec: Number(e.target.value),
                    })
                  }
                  style={{ padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                >
                  {AUTOSAVE_INTERVALS_SEC.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec >= 60 ? `${sec / 60} 分钟` : `${sec} 秒`}
                    </option>
                  ))}
                </select>
              }
            />
          </SettingsSection>

          <SettingsSection title="预览">
            <SettingsRow
              label="实时预览"
              hint="基于解析器的实时渲染，无需 IPC 开销"
              control={<span style={{ fontSize: 12, color: "var(--text-secondary)" }}>已启用</span>}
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

          <SettingsSection title="引文">
            <SettingsRow
              label="启用引文功能"
              hint="启用后加载文献库并渲染引文"
              control={
                <input
                  type="checkbox"
                  checked={citationSettings.enabled}
                  onChange={(e) =>
                    onSaveCitationSettings({ ...citationSettings, enabled: e.target.checked })
                  }
                  style={{ accentColor: "var(--accent)" }}
                />
              }
            />
            <SettingsRow
              label="参考文献库路径"
              hint="Zotero Better BibTeX 导出的 .bib 文件"
              control={
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="text"
                    value={citationSettings.bibliographyPath}
                    onChange={(e) =>
                      onSaveCitationSettings({ ...citationSettings, bibliographyPath: e.target.value })
                    }
                    placeholder="/path/to/library.bib"
                    style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const path = await open({
                        filters: [{ name: "Bibliography", extensions: ["bib", "json", "yaml", "yml"] }],
                      });
                      if (typeof path === "string") {
                        onSaveCitationSettings({ ...citationSettings, bibliographyPath: path });
                      }
                    }}
                    style={{ padding: "4px 10px", border: "1px solid var(--border-default)", borderRadius: 4, background: "var(--bg-surface)", fontSize: 12, cursor: "pointer" }}
                  >
                    选择文件
                  </button>
                </div>
              }
            />
            <SettingsRow
              label="CSL 样式路径"
              hint="留空使用内置 Chicago Author-Date；支持依赖型 CSL（自动拉取父样式）"
              control={
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="text"
                    value={citationSettings.cslPath}
                    onChange={(e) =>
                      onSaveCitationSettings({ ...citationSettings, cslPath: e.target.value })
                    }
                    placeholder="(留空 = chicago-author-date)"
                    style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const path = await open({
                        filters: [{ name: "CSL Style", extensions: ["csl"] }],
                      });
                      if (typeof path === "string") {
                        onSaveCitationSettings({ ...citationSettings, cslPath: path });
                      }
                    }}
                    style={{ padding: "4px 10px", border: "1px solid var(--border-default)", borderRadius: 4, background: "var(--bg-surface)", fontSize: 12, cursor: "pointer" }}
                  >
                    选择文件
                  </button>
                </div>
              }
            />
            <SettingsRow
              label="CSL 样式目录"
              hint="可选。指向含完整样式文件的目录（如 Zotero 的 styles 目录），优先于自动拉取；留空则使用缓存/网络。"
              control={
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="text"
                    value={citationSettings.stylesDir}
                    onChange={(e) =>
                      onSaveCitationSettings({
                        ...citationSettings,
                        stylesDir: e.target.value,
                      })
                    }
                    placeholder="(留空 = 缓存/网络)"
                    style={{ flex: 1, padding: "4px 8px", border: "1px solid var(--border-default)", borderRadius: 4, fontSize: 12 }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const path = await open({ directory: true });
                      if (typeof path === "string") {
                        onSaveCitationSettings({
                          ...citationSettings,
                          stylesDir: path,
                        });
                      }
                    }}
                    style={{ padding: "4px 10px", border: "1px solid var(--border-default)", borderRadius: 4, background: "var(--bg-surface)", fontSize: 12, cursor: "pointer" }}
                  >
                    选择目录
                  </button>
                </div>
              }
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
