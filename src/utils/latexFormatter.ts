// 常见化学元素符号（含 IUPAC 全部 118 种）
const ELEMENTS: ReadonlySet<string> = new Set([
    'H','He','Li','Be','B','C','N','O','F','Ne','Na','Mg','Al','Si','P','S',
    'Cl','Ar','K','Ca','Sc','Ti','V','Cr','Mn','Fe','Co','Ni','Cu','Zn','Ga',
    'Ge','As','Se','Br','Kr','Rb','Sr','Y','Zr','Nb','Mo','Tc','Ru','Rh','Pd',
    'Ag','Cd','In','Sn','Sb','Te','I','Xe','Cs','Ba','La','Ce','Pr','Nd','Pm',
    'Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb','Lu','Hf','Ta','W','Re','Os',
    'Ir','Pt','Au','Hg','Tl','Pb','Bi','Po','At','Rn','Fr','Ra','Ac','Th','Pa',
    'U','Np','Pu','Am','Cm','Bk','Cf','Es','Fm','Md','No','Lr','Rf','Db','Sg',
    'Bh','Hs','Mt','Ds','Rg','Cn','Nh','Fl','Mc','Lv','Ts','Og'
]);

interface ChemVerdict {
    isChem: boolean;
    score: number;
    signals: string[];
}

/**
 * 判断一行内容（可含 $$...$$ 包裹）是否为化学分子式/反应式。
 * 采用多信号打分：正向信号累加，出现强数学命令则直接否决。
 */
function detectChemical(line: string): ChemVerdict {
    // 去掉 $$ / $ 包裹后做判断
    const s = line.replace(/^\s*\$\$?|\$\$?\s*$/g, '').trim();
    const signals: string[] = [];
    let score = 0;

    if (!s) return { isChem: false, score: 0, signals };

    // ─── 负向信号：明确的数学命令 → 直接否决 ───
    if (/\\(?:frac|sqrt|int|sum|prod|lim|alpha|beta|gamma|theta|lambda|mu|sigma|phi|psi|omega|vec|hat|bar|partial|nabla|infty)\b/.test(s)) {
	return { isChem: false, score: 0, signals: ['math-command'] };
    }

    // ─── 正向信号 1：反应箭头 ───
    if (/[→⟶⟹⇌↔]|\\rightarrow|\\longrightarrow|\\rightleftharpoons|->|=>/.test(s)) {
	signals.push('reaction-arrow');
	score += 3;
    }

    // ─── 正向信号 2：状态符号 (aq) (s) (l) (g) ───
    if (/\((?:aq|s|l|g)\)/.test(s)) {
	signals.push('state-symbol');
	score += 2;
    }

    // ─── 正向信号 3：连续的元素+数字组合（如 H2O、C6H12O6、Na2CO3） ───
    const formulaMatches = s.match(/(?:[A-Z][a-z]?\d*){2,}/g) ?? [];
    const hasValidFormula = formulaMatches.some((f) => {
	const elems = f.match(/[A-Z][a-z]?/g) ?? [];
	return elems.length >= 2 && elems.every((e) => ELEMENTS.has(e));
    });
    if (hasValidFormula) {
	signals.push('element-formula');
	score += 2;
    }

    // ─── 正向信号 4：带电荷（如 Na⁺、SO₄²⁻、Fe³⁺） ───
    if (/[A-Z][a-z]?\d*[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/.test(s)) {
	signals.push('charge');
	score += 1;
    }

    // ─── 正向信号 5：化学计量数（行首数字 + 元素，如 2H2 + O2） ───
    if (/^\s*\d+\s*(?:[A-Z][a-z]?\d*)+/.test(s)) {
	signals.push('coefficient');
	score += 1;
    }

    // 阈值：≥2 分视为化学
    return { isChem: score >= 2, score, signals };
}

/**
 * 把化学式正文转换为可交给 mhchem (\ce{}) 渲染的 LaTeX 片段。
 * mhchem 的上标/下标语法与普通 LaTeX 略有不同：直接用 ^ 和 _ 加花括号。
 */
function toCeExpression(body: string, xmap: Record<string, string>): string {
    // 1) Unicode 上标 → ^{...}
    let s = body.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, '^{$1}');
    // 2) Unicode 下标 → _{...}
    s = s.replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, '_{$1}');
    // 3) Unicode 上下标字符本身映射回 ASCII（避免 mhchem 不认识）
    s = s.replace(/[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺-]/g, (ch) => xmap[ch] ?? ch);
    // 4) 用 \ce{} 包裹，交给 mhchem 渲染
    return `\\ce{${s}}`;
}

/**
 * 对一"行"（可能带 $$...$$ 包裹）做化学专用格式化。
 * 保留外层的 $$ 包裹，只处理内部内容。
 */
function formatChemLine(line: string, xmap: Record<string, string>): string {
    const m = line.match(/^(\s*\$\$\{?)([\s\S]*?)(\}?\$\$\s*)$/);
    if (!m) {
	// 没有 $$ 包裹（少见），整体当化学处理
	return toCeExpression(line, xmap);
    }
    const [, prefix, body, suffix] = m;
    return prefix + toCeExpression(body, xmap) + suffix;
}

function formatInlineLatex(text: string): string {
    text = text.replace(/\\\(/g, () => '${');
    text = text.replace(/\\\)/g, () => '}$ ');
    text = text.replace(/\\textsuperscript(\{[^}]+})/g, (_match, p1) => `$^${p1}$`);
    text = text.replace(/\\textsubscript(\{[^}]+})/g, (_match, p1) => `$_${p1}$`);
    // 文内非链接`[]`处理
    text = text.replace(/([\[\]][^\[\]])/g, '\\$1');
    return text;
}

/**
 * 把同一行内相邻的 inline LaTeX 片段合并。
 * 形如：$A$, $B$,$C$  →  $A,B,C$
 * 特例：$^{3}$, $^{4}$ →  $^{3,4}$（同前缀合并进一个花括号）
 */
function mergeAdjacentInlineMath(line: string): string {
    // 匹配 "$片段$" + "标点" + "$片段$"
    // 片段内容不允许包含 $ 或换行
    const cell = String.raw`\$([^$\n]+?)\$`;
    // 中英文标点都支持
    const glue = String.raw`\s*([,，;；、])\s*`;
    const re = new RegExp(`${cell}${glue}${cell}`, 'g');

    // 反复替换，直到不再变化（处理 3 个以上连续片段）
    let prev = '';
    while (prev !== line) {
	prev = line;
	line = line.replace(re, (_match, a: string, punct: string, b: string) => {
	    // 尝试识别 ^{...} / _{...} 形式
	    const m1 = a.match(/^([\^_])\{([^}]*)\}$/);
	    const m2 = b.match(/^([\^_])\{([^}]*)\}$/);

	    // 两边都是同类型上下标 → 合并花括号
	    if (m1 && m2 && m1[1] === m2[1]) {
		return `$${m1[1]}{${m1[2]}${punct}${m2[2]}}$`;
	    }
	    // 普通内容 → 合并成一个 $...$
	    return `$${a}${punct}${b}$`;
	});
    }
    return line;
}

function formatLatex(lines: string[]): string[] {
    let inLatexSection = false;
    const ans: string[] = [];
    const xmap: Record<string, string> = {
	'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4',
	'₅':'5','₆':'6','₇':'7','₈':'8','₉':'9',
	'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4',
	'⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9',
	'⁺':'+','⁻':'-','-':'-',
    };

    const toAscii = (s: string): string =>
	Array.from(s).map(c => xmap[c] ?? c).join('');

    for (let line of lines) {
	line = line.replace(/^\s*\\\[/, () => '$${');
	line = line.replace(/\\]\s*$/, () => '}$$');
	line = line.replace(/\\text\{([^}]+)\}/g, '$1');

	if (/^\$\$/.test(line)) inLatexSection = true;

	if (inLatexSection) {
	    const verdict = detectChemical(line);
	    if (verdict.isChem) {
		line = formatChemLine(line, xmap);
	    } else {
		line = line.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (m) => `^{${toAscii(m)}}`);
		line = line.replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, (m) => `_{${toAscii(m)}}`);
		line = line.replace(/[₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻-]/g, (ch) => xmap[ch] ?? ch);
		line = line.replace(/\\quad *\( *(\d+(\.\d+)*) *\) */g, '\\tag{$1}');
	    }
	} else {
	    line = line.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (m) => `$^{${toAscii(m)}}$`);
	    line = line.replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, (m) => `$_{${toAscii(m)}}$`);
	    line = formatInlineLatex(line);
	}

	if (/\$\$$/.test(line)) inLatexSection = false;
	line = mergeAdjacentInlineMath(line);
	ans.push(line);
    }
    return ans;
}


export function convertLatexForObsidian(text: string): string {
    let lines = text.split('\n');
    lines = formatLatex(lines);
    lines = lines.map(x => x.replace(/___+/g, '＿＿＿＿'));
    lines = lines.map(x => x.replace(/<tr>/g, '|'));
    lines = lines.map(x => x.replace(/<\/td>/g, '|'));
    lines = lines.map(x => x.replace(/<td>/g, ''));
    lines = lines.map(x => x.replace(/<\/tr>/g, '\n'));
    lines = lines.map(x => x.replace(/<\/?table>/g, '\n'));
    lines = lines.map(x => x.replace(/\|\|/g, '| |'));
    return lines.join('\n');
}
