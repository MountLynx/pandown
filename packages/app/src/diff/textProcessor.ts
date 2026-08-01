/**
 * 句子终结符（中英文兼容）
 */
const SENTENCE_ENDERS = /[。！？.!?]+$/;
const SENTENCE_ENDER_CHARS = /[。！？.!?]/;

/** 常见缩写词（句号前单词），用于排除 "Fig. S2" "et al." 等误判 */
const ABBREVIATIONS = new Set([
  "fig", "eq", "dr", "prof", "mr", "mrs", "ms", "st",
  "et", "al", "vs", "etc", "ca", "cf", "vol", "pp",
  "no", "ed", "eds", "ref", "rev", "dept", "est",
  "min", "max", "viz", "approx", "esp", "e.g", "i.e",
]);

/** 判断句号前紧邻单词是否为已知缩写 */
function isAbbreviationPeriod(text: string, dotPos: number): boolean {
  let wordStart = dotPos - 1;
  while (wordStart >= 0 && /[a-zA-Z.]/.test(text[wordStart])) {
    wordStart--;
  }
  const word = text.slice(wordStart + 1, dotPos).toLowerCase();
  return ABBREVIATIONS.has(word);
}

/**
 * 判断英文句号是否为句子结尾。
 * 规则：句号后跳过空白，如果是 大写字母 / 中文终结符 / 文本末尾 → 句子边界。
 * 如果后跟 数字 / 小写字母 / 逗号等 → 非边界（数字、缩写如 "et al." "Fig." "e.g."）
 */
function isEnglishSentenceEnd(text: string, dotPos: number): boolean {
  // 句号前是已知缩写（Fig. Dr. et al. 等）→ 不是句子边界
  if (isAbbreviationPeriod(text, dotPos)) return false;

  let j = dotPos + 1;
  while (j < text.length && /\s/.test(text[j])) j++;

  // 文本末尾 → 句子结束
  if (j >= text.length) return true;

  const next = text[j];

  // 大写字母 → 新句开始
  if (/[A-Z]/.test(next)) return true;

  // 中文终结符后 → 句子边界
  if (/[。！？]/.test(next)) return true;

  // 数字/小写/标点 → 数字/缩写内部
  return false;
}

/**
 * 在段落内按句拆分。中英文终结符规则不同：
 * - 中文  。！？  → 始终拆分
 * - 英文  !  ?   → 始终拆分（极少歧义）
 * - 英文  .      → 仅当后接 大写字母 或 文本末尾 时拆分
 */
function splitSentences(text: string): string[] {
  const result: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if ("。！？!?".includes(ch)) {
      // 合并连续终结符：!!! → 整体视为一个句子结尾
      let end = i + 1;
      while (end < text.length && "。！？!?".includes(text[end])) {
        end++;
      }
      result.push(text.slice(start, end).trim());
      start = end;
      i = end - 1; // for 循环会自增到 end
    } else if (ch === "." && isEnglishSentenceEnd(text, i)) {
      result.push(text.slice(start, i + 1).trim());
      start = i + 1;
    }
  }

  if (start < text.length) {
    const last = text.slice(start).trim();
    if (last) result.push(last);
  }

  return result;
}

/**
 * 检测文本是否已经是"句行格式"
 * 判断标准：超过 80% 的非空行只包含一个句子（行尾有终结符，且行中间无终结符）
 */
export function isLineFormatted(text: string): boolean {
  if (!text.trim()) return true;

  const lines = text.split("\n");
  const nonEmptyLines = lines.filter((line) => line.trim().length > 0);

  if (nonEmptyLines.length === 0) return true;

  const singleSentenceCount = nonEmptyLines.filter((line) => {
    const trimmed = line.trim();
    if (!SENTENCE_ENDERS.test(trimmed)) return false;
    const withoutTrailingEnders = trimmed.replace(SENTENCE_ENDERS, "");
    return !SENTENCE_ENDER_CHARS.test(withoutTrailingEnders);
  }).length;

  return singleSentenceCount / nonEmptyLines.length > 0.8;
}

/**
 * 处理文本：按句子终结符拆句，段间保留空行
 */
export function processText(text: string): string {
  if (isLineFormatted(text)) return text;

  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // 按空行分段
  const paragraphs = normalized.split(/\n\s*\n/);

  const processedParagraphs = paragraphs.map((paragraph) => {
    // 去除段内已有换行，合并空格
    const flat = paragraph.replace(/\n/g, " ").replace(/\s+/g, " ");

    const sentences = splitSentences(flat);

    return sentences.join("\n");
  });

  return processedParagraphs.filter((p) => p.length > 0).join("\n\n");
}

/**
 * 将句行格式合并回段落格式。
 * 中文段落句间无空格，英文段落在句间加空格。
 */
export function mergeToParagraphs(text: string): string {
  const paragraphs = text.split(/\n\s*\n/);

  const merged = paragraphs.map((paragraph) => {
    const sentences = paragraph
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    // 检测是否主要为中文：含中文字符则不加空格
    const hasCJK = /[\u4e00-\u9fff]/.test(paragraph);
    return sentences.join(hasCJK ? "" : " ");
  });

  return merged.filter((p) => p.length > 0).join("\n\n");
}
