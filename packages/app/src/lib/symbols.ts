import { renderMathToHtml } from "@pandown/editor";

export interface UnicodeSymbolItem {
  char: string;
  name: string;
  insert?: string;
}

export interface LatexSymbolItem {
  latex: string;
  name: string;
  insert?: string;
}

export interface SymbolGroup<Item extends { name: string }> {
  label: string;
  items: Item[];
}

/** MRU / click insertion resolves to this: what to show and what to insert. */
export interface ResolvedSymbol {
  name: string;
  insert: string;
  /** Native tooltip text: 名称（U+XXXX）for unicode, 名称 + source for latex. */
  title: string;
  char?: string;
  /** KaTeX-rendered HTML for latex entries. */
  html?: string;
}

export const UNICODE_GROUPS: SymbolGroup<UnicodeSymbolItem>[] = [
  {
    label: "希腊字母",
    items: [
      { char: "α", name: "alpha" },
      { char: "β", name: "beta" },
      { char: "γ", name: "gamma" },
      { char: "δ", name: "delta" },
      { char: "ε", name: "epsilon" },
      { char: "ζ", name: "zeta" },
      { char: "η", name: "eta" },
      { char: "θ", name: "theta" },
      { char: "ι", name: "iota" },
      { char: "κ", name: "kappa" },
      { char: "λ", name: "lambda" },
      { char: "μ", name: "mu" },
      { char: "ν", name: "nu" },
      { char: "ξ", name: "xi" },
      { char: "ο", name: "omicron" },
      { char: "π", name: "pi" },
      { char: "ρ", name: "rho" },
      { char: "σ", name: "sigma" },
      { char: "τ", name: "tau" },
      { char: "υ", name: "upsilon" },
      { char: "φ", name: "phi" },
      { char: "χ", name: "chi" },
      { char: "ψ", name: "psi" },
      { char: "ω", name: "omega" },
      { char: "Γ", name: "Gamma" },
      { char: "Δ", name: "Delta" },
      { char: "Θ", name: "Theta" },
      { char: "Λ", name: "Lambda" },
      { char: "Ξ", name: "Xi" },
      { char: "Π", name: "Pi" },
      { char: "Σ", name: "Sigma" },
      { char: "Φ", name: "Phi" },
      { char: "Ψ", name: "Psi" },
      { char: "Ω", name: "Omega" },
    ],
  },
  {
    label: "箭头",
    items: [
      { char: "←", name: "左箭头" },
      { char: "→", name: "右箭头" },
      { char: "↑", name: "上箭头" },
      { char: "↓", name: "下箭头" },
      { char: "↔", name: "左右箭头" },
      { char: "↦", name: "映射箭头" },
      { char: "⇒", name: "双线右箭头" },
      { char: "⇐", name: "双线左箭头" },
      { char: "⇔", name: "双线左右箭头" },
      { char: "⇑", name: "双线上箭头" },
      { char: "⇓", name: "双线下箭头" },
      { char: "⇕", name: "双线上下箭头" },
      { char: "⟶", name: "长右箭头" },
      { char: "⟹", name: "长双线右箭头" },
    ],
  },
  {
    label: "数学运算",
    items: [
      { char: "±", name: "正负号" },
      { char: "×", name: "乘号" },
      { char: "÷", name: "除号" },
      { char: "≠", name: "不等号" },
      { char: "≈", name: "约等号" },
      { char: "≡", name: "恒等号" },
      { char: "≤", name: "小于等于" },
      { char: "≥", name: "大于等于" },
      { char: "∞", name: "无穷大" },
      { char: "√", name: "根号" },
      { char: "∑", name: "求和" },
      { char: "∏", name: "求积" },
      { char: "∫", name: "积分" },
      { char: "∂", name: "偏导数" },
      { char: "∇", name: "梯度算子" },
      { char: "∴", name: "所以" },
      { char: "∵", name: "因为" },
      { char: "∈", name: "属于" },
      { char: "∉", name: "不属于" },
      { char: "⊂", name: "真子集" },
      { char: "⊃", name: "真超集" },
      { char: "⊆", name: "子集" },
      { char: "⊇", name: "超集" },
      { char: "∪", name: "并集" },
      { char: "∩", name: "交集" },
      { char: "∧", name: "逻辑与" },
      { char: "∨", name: "逻辑或" },
      { char: "¬", name: "逻辑非" },
      { char: "∀", name: "任意" },
      { char: "∃", name: "存在" },
      { char: "⊕", name: "同或/直和" },
      { char: "⊗", name: "张量积" },
      { char: "⊥", name: "垂直" },
      { char: "∥", name: "平行" },
      { char: "∠", name: "角" },
      { char: "°", name: "度" },
      { char: "′", name: "角分/撇号" },
      { char: "″", name: "角秒/双撇号" },
      { char: "‰", name: "千分号" },
    ],
  },
  {
    label: "标点排版",
    items: [
      { char: "-", name: "连字符" },
      { char: "‒", name: "数字连接号" },
      { char: "–", name: "短破折号" },
      { char: "—", name: "破折号" },
      { char: "−", name: "减号" },
      { char: "…", name: "省略号" },
      { char: "「", name: "直角引号·起" },
      { char: "」", name: "直角引号·止" },
      { char: "『", name: "双直角引号·起" },
      { char: "』", name: "双直角引号·止" },
      { char: "《", name: "书名号·起" },
      { char: "》", name: "书名号·止" },
      { char: "§", name: "章节号" },
      { char: "¶", name: "段落号" },
      { char: "©", name: "版权符号" },
      { char: "®", name: "注册商标" },
      { char: "™", name: "商标" },
      { char: "†", name: "剑号" },
      { char: "‡", name: "双剑号" },
    ],
  },
];

export const LATEX_GROUPS: SymbolGroup<LatexSymbolItem>[] = [
  {
    label: "结构模板",
    items: [
      { latex: "\\frac{a}{b}", name: "分式" },
      { latex: "\\sqrt{x}", name: "平方根" },
      { latex: "\\sqrt[n]{x}", name: "n 次方根" },
      { latex: "x^{2}", name: "上标" },
      { latex: "x_{i}", name: "下标" },
      { latex: "\\sum_{i=1}^{n}", name: "求和上下限" },
      { latex: "\\prod_{i=1}^{n}", name: "求积上下限" },
      { latex: "\\int_{0}^{\\infty}", name: "积分上下限" },
      { latex: "\\lim_{x \\to 0}", name: "极限" },
      { latex: "\\overline{x}", name: "上划线" },
      { latex: "\\underline{x}", name: "下划线" },
      { latex: "\\hat{x}", name: "尖帽" },
      { latex: "\\tilde{x}", name: "波浪帽" },
      { latex: "\\bar{x}", name: "短上划线" },
      { latex: "\\vec{x}", name: "向量箭头" },
      { latex: "\\dot{x}", name: "一阶导数点" },
      { latex: "\\ddot{x}", name: "二阶导数点" },
    ],
  },
  {
    label: "符号命令",
    items: [
      { latex: "\\alpha", name: "alpha" },
      { latex: "\\beta", name: "beta" },
      { latex: "\\gamma", name: "gamma" },
      { latex: "\\delta", name: "delta" },
      { latex: "\\theta", name: "theta" },
      { latex: "\\lambda", name: "lambda" },
      { latex: "\\mu", name: "mu" },
      { latex: "\\pi", name: "pi" },
      { latex: "\\sigma", name: "sigma" },
      { latex: "\\phi", name: "phi" },
      { latex: "\\omega", name: "omega" },
      { latex: "\\Gamma", name: "Gamma" },
      { latex: "\\Delta", name: "Delta" },
      { latex: "\\Omega", name: "Omega" },
      { latex: "\\times", name: "乘号" },
      { latex: "\\div", name: "除号" },
      { latex: "\\pm", name: "正负号" },
      { latex: "\\cdot", name: "点乘" },
      { latex: "\\cdots", name: "居中省略号" },
      { latex: "\\ldots", name: "基线省略号" },
      { latex: "\\ddots", name: "斜省略号" },
      { latex: "\\vdots", name: "竖省略号" },
      { latex: "\\leq", name: "小于等于" },
      { latex: "\\geq", name: "大于等于" },
      { latex: "\\neq", name: "不等号" },
      { latex: "\\approx", name: "约等号" },
      { latex: "\\equiv", name: "恒等号" },
      { latex: "\\sim", name: "相似于" },
      { latex: "\\propto", name: "成正比" },
      { latex: "\\in", name: "属于" },
      { latex: "\\notin", name: "不属于" },
      { latex: "\\subset", name: "子集" },
      { latex: "\\supset", name: "超集" },
      { latex: "\\cup", name: "并集" },
      { latex: "\\cap", name: "交集" },
      { latex: "\\emptyset", name: "空集" },
      { latex: "\\forall", name: "任意" },
      { latex: "\\exists", name: "存在" },
      { latex: "\\neg", name: "逻辑非" },
      { latex: "\\land", name: "逻辑与" },
      { latex: "\\lor", name: "逻辑或" },
      { latex: "\\Rightarrow", name: "右双线箭头" },
      { latex: "\\rightarrow", name: "右箭头" },
      { latex: "\\leftarrow", name: "左箭头" },
      { latex: "\\leftrightarrow", name: "左右箭头" },
      { latex: "\\Leftrightarrow", name: "双线左右箭头" },
      { latex: "\\mapsto", name: "映射箭头" },
      { latex: "\\infty", name: "无穷大" },
      { latex: "\\partial", name: "偏导数" },
      { latex: "\\nabla", name: "梯度算子" },
      { latex: "\\hbar", name: "约化普朗克常数" },
      { latex: "\\ell", name: "手写体 l" },
    ],
  },
  {
    label: "定界符",
    items: [
      { latex: "\\left( \\right)", name: "自适应圆括号" },
      { latex: "\\left[ \\right]", name: "自适应方括号" },
      { latex: "\\left\\{ \\right\\}", name: "自适应花括号" },
      { latex: "\\langle \\rangle", name: "尖括号" },
      { latex: "\\lceil \\rceil", name: "上取整括号" },
      { latex: "\\lfloor \\rfloor", name: "下取整括号" },
      { latex: "\\|", name: "范数竖线" },
    ],
  },
  {
    label: "字体与环境",
    items: [
      { latex: "\\text{}", name: "正体文本" },
      { latex: "\\mathbf{}", name: "粗体" },
      { latex: "\\mathit{}", name: "斜体" },
      { latex: "\\mathrm{}", name: "正体" },
      { latex: "\\mathcal{}", name: "花体" },
      { latex: "\\mathbb{}", name: "空心粗体" },
      { latex: "\\boldsymbol{}", name: "粗斜体" },
      {
        latex: "\\begin{pmatrix}a & b \\\\ c & d\\end{pmatrix}",
        name: "圆括号矩阵",
        insert:
          "\\begin{pmatrix}\n  a & b \\\\\n  c & d\n\\end{pmatrix}",
      },
      {
        latex: "\\begin{bmatrix}a & b \\\\ c & d\\end{bmatrix}",
        name: "方括号矩阵",
        insert:
          "\\begin{bmatrix}\n  a & b \\\\\n  c & d\n\\end{bmatrix}",
      },
      {
        latex: "\\begin{cases}x, & x \\geq 0 \\\\ -x, & x < 0\\end{cases}",
        name: "分段函数",
        insert:
          "\\begin{cases}\n  x,    & x \\geq 0 \\\\\n  -x,   & x < 0\n\\end{cases}",
      },
    ],
  },
];

function codepointTag(char: string): string {
  const cp = char.codePointAt(0);
  if (cp === undefined) return char;
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

const latexHtmlCache = new Map<string, string>();

function latexHtml(latex: string): string {
  let html = latexHtmlCache.get(latex);
  if (html === undefined) {
    html = renderMathToHtml(latex, false);
    latexHtmlCache.set(latex, html);
  }
  return html;
}

/** Look up a catalog entry by its insert string (MRU keys on inserts). */
export function resolveSymbol(insert: string): ResolvedSymbol | null {
  for (const group of UNICODE_GROUPS) {
    for (const item of group.items) {
      if ((item.insert ?? item.char) !== insert) continue;
      return {
        name: item.name,
        insert,
        title: `${item.name}（${codepointTag(item.char)}）`,
        char: item.char,
      };
    }
  }
  for (const group of LATEX_GROUPS) {
    for (const item of group.items) {
      if ((item.insert ?? item.latex) !== insert) continue;
      return {
        name: item.name,
        insert,
        title: `${item.name} ${item.latex}`,
        html: latexHtml(item.latex),
      };
    }
  }
  return null;
}
