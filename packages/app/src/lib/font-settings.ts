/**
 * 正文字体设置：主字体 + 回退字体。
 *
 * CSS font-family 本身就是逐字形回退——每个字符用链中第一个含该字形的
 * 字体，因此「主字体不支持中文就落到回退字体」由浏览器原生完成，这里只
 * 负责把两个名字合成一条链。
 */

export interface BodyFontSettings {
  /** 主字体，空 = 使用内置默认字体栈。 */
  primary: string;
  /** 回退字体，可空。 */
  fallback: string;
}

export const defaultBodyFontSettings: BodyFontSettings = {
  primary: "",
  fallback: "",
};

/** 仅含 ASCII 字母数字连字符的名称可不加引号；其余（含中文名）统一包裹。 */
const BARE_FONT_NAME = /^[\w-]+$/;

function normalizeFontName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    // 用户已自包引号，信任原样
    return trimmed;
  }
  if (BARE_FONT_NAME.test(trimmed)) {
    return trimmed;
  }
  return `"${trimmed.replace(/"/g, '\\"')}"`;
}

/**
 * 合成 font-family 链。两框都空返回 ""（调用方不设 CSS 变量，落到内置
 * 默认栈）；任一非空返回 `"主", "回退", sans-serif`，sans-serif 永远兜底。
 */
export function composeFontFamily(s: BodyFontSettings): string {
  const primary = s.primary.trim();
  const fallback = s.fallback.trim();
  if (!primary && !fallback) return "";
  const names = [primary, fallback].filter((name) => name !== "");
  return [...names.map(normalizeFontName), "sans-serif"].join(", ");
}

/** store 读取防御：非字符串/缺省归位空串，字符串 trim。 */
export function normalizeBodyFontSettings(value: unknown): BodyFontSettings {
  if (typeof value !== "object" || value === null) {
    return { ...defaultBodyFontSettings };
  }
  const s = value as Partial<BodyFontSettings>;
  return {
    primary: typeof s.primary === "string" ? s.primary.trim() : "",
    fallback: typeof s.fallback === "string" ? s.fallback.trim() : "",
  };
}

/**
 * 把合成的字体链写入根元素 CSS 变量 `--font-body`，编辑器（CodeMirror 主题）
 * 与预览（ShadowRoot 继承）即时生效；两框为空时移除变量，回到内置默认栈。
 */
export function applyBodyFont(s: BodyFontSettings): void {
  const chain = composeFontFamily(s);
  if (chain) {
    document.documentElement.style.setProperty("--font-body", chain);
  } else {
    document.documentElement.style.removeProperty("--font-body");
  }
}
