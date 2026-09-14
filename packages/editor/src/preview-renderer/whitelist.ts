/**
 * 白名单 HTML 支持。
 *
 * 预览只透传白名单内的原始 HTML（Markdown/pandoc 语法不原生支持的排版效果：
 * 强制换行、下划线、高亮、彩色文字）；白名单外的标签一律转义为文字显示。
 * 白名单即消毒——script/on* 事件属性/javascript: 链接天然进不来。
 *
 * 扩充白名单只需在 {@link htmlWhitelist} 里加一个条目。
 */

/** 一个白名单条目：一组命中即放行的整标签正则（含开/闭标签）。 */
export interface HtmlWhitelistEntry {
  name: string;
  patterns: RegExp[];
}

/**
 * `<span style="color: …">`：仅允许 color 一条声明（尾随的 `;` 与空白容忍，
 * 但分号后出现任何额外声明即拒绝），色值只做字符集限制（非空，排除引号、
 * <、>、分号），不校验是否为合法颜色——非法值由浏览器忽略，行为与
 * pandoc/浏览器一致。引号样式、`=` 两侧与冒号后的空格均容忍；标签与
 * 属性大小写不敏感。
 */
const spanColorOpen =
  /^<span\s+style\s*=\s*(?:"\s*color\s*:\s*[^"'<>;]+(?:;\s*)*"|'\s*color\s*:\s*[^"'<>;]+(?:;\s*)*')\s*>$/i;

export const htmlWhitelist: HtmlWhitelistEntry[] = [
  { name: "br", patterns: [/^<br\s*\/?>$/i] },
  { name: "u", patterns: [/^<u>$/i, /^<\/u>$/i] },
  { name: "mark", patterns: [/^<mark>$/i, /^<\/mark>$/i] },
  { name: "span-color", patterns: [spanColorOpen, /^<\/span>$/i] },
];

/** 判断一段原始 HTML（markdown-it 的单个 html_inline/html_block token 内容）是否在白名单内。 */
export function isWhitelistedHtml(html: string): boolean {
  return htmlWhitelist.some((entry) =>
    entry.patterns.some((pattern) => pattern.test(html)),
  );
}

/** 白名单内会给内部文字带来样式的开标签及其载荷（编辑器 wysiwyg 用）。 */
export type InlineHtmlStyle =
  | { kind: "span-color"; color: string }
  | { kind: "u" }
  | { kind: "mark" };

/**
 * 解析一个白名单内、能给内部文字着样式的**开标签**：
 * span-color 返回色值（原文大小写保留），u/mark 返回种类；
 * 闭标签、`<br>`、未命中白名单的标签返回 null。
 */
export function inlineHtmlStyle(html: string): InlineHtmlStyle | null {
  const match = /^<span\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')\s*>$/i.exec(html);
  if (match) {
    const content = (match[1] ?? match[2] ?? "").trim();
    const color = /^color\s*:\s*([^]+?)\s*;*\s*$/i.exec(content)?.[1];
    if (
      color === undefined ||
      color === "" ||
      /["'<>;]/.test(color) ||
      color.includes(":")
    ) {
      return null;
    }
    return { kind: "span-color", color };
  }
  if (/^<u>$/i.test(html)) return { kind: "u" };
  if (/^<mark>$/i.test(html)) return { kind: "mark" };
  return null;
}
