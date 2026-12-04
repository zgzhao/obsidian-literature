/**
 * Boolean expression parser for literature search queries.
 *
 * Supports: `and`, `or`, parentheses `()`, quoted strings, implicit AND.
 *
 * Examples:
 *   "machine learning"                      → single keyword (phrase)
 *   transformer or attention                → keyword1 OR keyword2
 *   "machine learning" and deep learning    → keyword1 AND keyword2 AND keyword3
 *   (machine or deep) and learning          → (keyword1 OR keyword2) AND keyword3
 *
 * Regex support: keywords containing regex meta characters (`\`, `{`, `[`, `|`)
 * are matched as regular expressions. Both `\w{3,10}` and `\\w{3,10}` work —
 * double backslashes are normalized to single ones.
 *   optimal \w{3,10} theory                 → matches "optimal defense theory",
 *                                              "optimal control theory", ...
 */

// ── Token types ──────────────────────────────────────────────

export type Token =
    | { type: 'word'; value: string }
    | { type: 'and' }
    | { type: 'or' }
    | { type: 'lparen' }
    | { type: 'rparen' };

// ── AST node types ───────────────────────────────────────────

export type QueryNode =
    | { type: 'keyword'; value: string }
    | { type: 'and'; left: QueryNode; right: QueryNode }
    | { type: 'or'; left: QueryNode; right: QueryNode };

// ── Regex support ────────────────────────────────────────

/**
 * Meta characters that turn a keyword into a regex pattern. Includes
 * `\ { } [ |` plus anchors `^ $` — all rare in plain literature terms and
 * unambiguous regex signals. Deliberately NOT including bare `. * + ?` so
 * plain terms like `S. aureus`, `C++`, `e.g.` keep their literal meaning;
 * the `.*`/`.+`/`.?` combos are caught separately by REGEX_QUANTIFIER_COMBO.
 */
const REGEX_META = /[\\{}[|^$]/;

/** Unambiguous regex quantifier combos: `.*` `.+` `.?` (dot followed by a quantifier). */
const REGEX_QUANTIFIER_COMBO = /\.[*+?]/;

/**
 * Normalize backslashes: `\\w` (double backslash) → `\w` (single), so both
 * input spellings are treated as the same regex pattern.
 */
export function normalizeQueryBackslashes(query: string): string {
    return query.replace(/\\\\/g, '\\');
}

/**
 * Collapse whitespace inside regex quantifiers: `{3, 10}` → `{3,10}`,
 * `{ 3 , 5 }` → `{3,5}`. JS RegExp (and rg) treat `{n, m}` with spaces as
 * literal characters rather than a quantifier, so a user typing
 * `optimal \w{3, 10} theory` would silently fail to match. Only an unescaped
 * `{` followed by a digit is treated as a quantifier; `\{` stays literal.
 */
export function normalizeRegexQuantifierSpaces(query: string): string {
    return query.replace(/(?<!\\)\{\s*(\d+)\s*,\s*(\d*)\s*\}/g, '{$1,$2}');
}

/** Whether a keyword should be matched as a regex pattern (regex meta chars or `.*`/`.+`/`.?` combo). */
export function isRegexKeyword(value: string): boolean {
    return REGEX_META.test(value) || REGEX_QUANTIFIER_COMBO.test(value);
}

/**
 * Quote space-separated runs of words that contain a regex meta character,
 * so `optimal \w{3,10} theory` matches the continuous phrase "optimal defense
 * theory" instead of AND-ing three separate words (where `\w{3,10}` would
 * match any word anywhere in the entry). Runs are bounded by `and`/`or`,
 * parentheses and quotes (NOT commas — `{3,10}` needs its comma); already
 * quoted segments are left alone.
 *   optimal \w{3,10} theory            → "optimal \w{3,10} theory"
 *   \w{3,10} theory and biofilm        → "\w{3,10} theory" and biofilm
 *   transformer or attention           → unchanged (no regex meta chars)
 */
export function mergeRegexPhrases(query: string): string {
    let prevIsQuote = false;
    return query
        .split(/((?<!\\)\b(?:and|or)\b|\(|\)|"|')/gi)
        .map(seg => {
            const trimmed = seg.trim();
            const isQuote = /^["']$/.test(trimmed);
            const wasQuoted = prevIsQuote;
            prevIsQuote = isQuote;
            if (!trimmed || isQuote || /^[()]$/.test(trimmed) || /^(?:and|or)$/i.test(trimmed)) return seg;
            if (wasQuoted) return seg; // preceded by a quote — leave as-is
            const words = trimmed.split(/\s+/);
            if (words.length < 2 || !words.some(w => isRegexKeyword(w))) return seg;
            const lead = seg.slice(0, seg.indexOf(trimmed));
            const trail = seg.slice(seg.indexOf(trimmed) + trimmed.length);
            return lead + '"' + trimmed + '"' + trail;
        })
        .join('');
}

/** Escape regex meta characters so the keyword matches literally (for rg's -e). */
export function escapeLiteralKeyword(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface TextRange {
    start: number;
    end: number;
}

/**
 * Split a group-keyword input on commas, ignoring commas inside regex
 * quantifiers like `{3,10}`. So `optimal \w{3,10} theory, receptor` splits
 * into two keywords, not three.
 */
export function splitGroupKeywords(input: string): string[] {
    const parts: string[] = [];
    let current = '';
    let braceDepth = 0;
    let bracketDepth = 0;
    let prevIsBackslash = false;
    for (const ch of input) {
        // Track regex quantifier {a,b} and character class [...] depths so
        // commas inside them are not treated as keyword separators. A leading
        // backslash escapes the next char (e.g. \[ \] \, ) so it never affects
        // depth counting or splitting.
        if (prevIsBackslash) {
            current += ch;
            prevIsBackslash = false;
            continue;
        }
        if (ch === '\\') {
            current += ch;
            prevIsBackslash = true;
            continue;
        }
        if (ch === '{') braceDepth++;
        else if (ch === '}' && braceDepth > 0) braceDepth--;
        else if (ch === '[') bracketDepth++;
        else if (ch === ']' && bracketDepth > 0) bracketDepth--;
        if (ch === ',' && braceDepth === 0 && bracketDepth === 0) {
            if (current.trim()) parts.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}

/**
 * Find all match ranges of the given keywords in the text (for highlighting).
 * Regex keywords are matched with a case-insensitive regex; plain keywords use
 * literal substring matching — same semantics as evaluateQuery.
 * Returns merged ranges (overlapping/adjacent ranges collapsed), sorted by start.
 */
export function findKeywordRanges(text: string, keywords: string[]): TextRange[] {
    const lowerText = text.toLowerCase();
    const ranges: TextRange[] = [];

    for (const rawKw of keywords) {
        // Normalize backslashes + quantifier spaces so `\w{3, 10}` highlights
        // the same way it matches in evaluateQuery.
        const kw = normalizeRegexQuantifierSpaces(normalizeQueryBackslashes(rawKw));
        if (isRegexKeyword(kw)) {
            let re: RegExp | null = null;
            try {
                re = new RegExp(kw, 'gi');
            } catch {
                // Invalid regex — fall through to literal matching below
            }
            if (re) {
                let m: RegExpExecArray | null;
                while ((m = re.exec(text)) !== null) {
                    if (m[0].length === 0) {
                        re.lastIndex += 1; // zero-width match guard — avoid infinite loop
                        continue;
                    }
                    ranges.push({ start: m.index, end: m.index + m[0].length });
                }
                continue;
            }
        }
        // Plain keyword (or invalid regex): literal substring match
        const lowerKw = kw.toLowerCase();
        let pos = 0;
        while ((pos = lowerText.indexOf(lowerKw, pos)) !== -1) {
            ranges.push({ start: pos, end: pos + kw.length });
            pos += 1;
        }
    }

    if (ranges.length === 0) return [];

    // Merge overlapping/adjacent ranges
    ranges.sort((a, b) => a.start - b.start);
    const merged: TextRange[] = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
        const last = merged[merged.length - 1];
        if (ranges[i].start <= last.end) {
            last.end = Math.max(last.end, ranges[i].end);
        } else {
            merged.push(ranges[i]);
        }
    }
    return merged;
}

// ── Tokenizer ────────────────────────────────────────────────

function tokenize(query: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;
    const s = query.trim();

    while (i < s.length) {
        // Skip whitespace
        if (/\s/.test(s[i])) { i++; continue; }

        // Parentheses
        if (s[i] === '(') { tokens.push({ type: 'lparen' }); i++; continue; }
        if (s[i] === ')') { tokens.push({ type: 'rparen' }); i++; continue; }

        // Quoted string
        if (s[i] === '"' || s[i] === "'") {
            const quote = s[i];
            let j = i + 1;
            while (j < s.length && s[j] !== quote) j++;
            const value = s.slice(i + 1, j);
            tokens.push({ type: 'word', value });
            i = j + 1;
            continue;
        }

        // Unquoted word — word boundary at whitespace, paren, or end
        let j = i;
        while (j < s.length && !/\s/.test(s[j]) && s[j] !== '(' && s[j] !== ')') j++;
        const word = s.slice(i, j).toLowerCase();

        if (word === 'and') {
            tokens.push({ type: 'and' });
        } else if (word === 'or') {
            tokens.push({ type: 'or' });
        } else {
            tokens.push({ type: 'word', value: s.slice(i, j) });
        }
        i = j;
    }

    return tokens;
}

// ── Recursive-descent parser ─────────────────────────────────

class Parser {
    private tokens: Token[];
    private pos = 0;

    constructor(tokens: Token[]) {
        this.tokens = tokens;
    }

    parse(): QueryNode | null {
        if (this.tokens.length === 0) return null;
        const result = this.parseOr();
        // If only a single keyword token with no operators, wrap as-is
        return result;
    }

    /** or_expr → and_expr (('or') and_expr)* */
    private parseOr(): QueryNode {
        let left = this.parseAnd();
        while (this.peek()?.type === 'or') {
            this.consume(); // consume 'or'
            const right = this.parseAnd();
            left = { type: 'or', left, right };
        }
        return left;
    }

    /** and_expr → primary (('and' | implicit-and) primary)* */
    private parseAnd(): QueryNode {
        let left = this.parsePrimary();
        while (
            this.peek()?.type === 'and' ||
            this.peek()?.type === 'word' ||
            this.peek()?.type === 'lparen'
        ) {
            // Consume explicit 'and' if present, otherwise implicit AND
            if (this.peek()?.type === 'and') {
                this.consume();
            }
            const right = this.parsePrimary();
            left = { type: 'and', left, right };
        }
        return left;
    }

    /** primary → '(' expression ')' | word */
    private parsePrimary(): QueryNode {
        const token = this.peek();
        if (!token) throw new Error('Unexpected end of expression');

        if (token.type === 'lparen') {
            this.consume();
            const expr = this.parseOr();
            const closing = this.peek();
            if (!closing || closing.type !== 'rparen') {
                throw new Error('Missing closing parenthesis');
            }
            this.consume(); // consume ')'
            return expr;
        }

        if (token.type === 'word') {
            this.consume();
            return { type: 'keyword', value: token.value };
        }

        throw new Error(`Unexpected token: ${JSON.stringify(token)}`);
    }

    private peek(): Token | undefined {
        return this.tokens[this.pos];
    }

    private consume(): Token {
        return this.tokens[this.pos++];
    }
}

// ── Public API ───────────────────────────────────────────────

/**
 * Parse a search query string into a boolean expression AST.
 * Returns null for empty input.
 */
export function parseQuery(query: string): QueryNode | null {
    const normalized = normalizeRegexQuantifierSpaces(normalizeQueryBackslashes(query));
    const merged = mergeRegexPhrases(normalized);
    const tokens = tokenize(merged);
    const parser = new Parser(tokens);
    try {
        return parser.parse();
    } catch (e) {
        console.warn('[queryParser] Failed to parse query:', query, e);
        // Fallback: treat entire query as a single phrase
        return merged.trim() ? { type: 'keyword', value: merged.trim() } : null;
    }
}

/**
 * Evaluate a parsed query AST against a block of text.
 * The text should be the concatenation of all searchable fields (lowercased).
 */
export function evaluateQuery(node: QueryNode, text: string): boolean {
    switch (node.type) {
        case 'keyword': {
            const value = node.value;
            if (isRegexKeyword(value)) {
                try {
                    // Use the original text — the 'i' flag already handles
                    // case-insensitivity. Pre-lowercasing text would break
                    // character-class ranges like [A-Z] (no uppercase left to
                    // match), and would diverge from findKeywordRanges ('gi').
                    return new RegExp(value, 'i').test(text);
                } catch {
                    // Invalid regex — fall back to literal substring match
                    return text.toLowerCase().includes(value.toLowerCase());
                }
            }
            return text.toLowerCase().includes(value.toLowerCase());
        }
        case 'and':
            return evaluateQuery(node.left, text) && evaluateQuery(node.right, text);
        case 'or':
            return evaluateQuery(node.left, text) || evaluateQuery(node.right, text);
    }
}

/**
 * Collect all keyword values from a query AST (leaf nodes only).
 */
export function extractAllKeywords(node: QueryNode): string[] {
    const results: string[] = [];
    function walk(n: QueryNode): void {
        if (n.type === 'keyword') {
            results.push(`${n.value}`);
        } else {
            walk(n.left);
            walk(n.right);
        }
    }
    walk(node);
    return results;
}

/**
 * Build the full searchable text for a literature entry.
 */
export function getEntryText(entry: { 
    id?: string; 
    title?: string; 
    authors?: string[]; 
    abstract?: string; 
    journal?: string; 
    journalFull?: string;
    keywords?: string[];
    doi?: string | null;
    pmid?: string | null;
    institution?: string;
}): string {
    return [
        entry.id || '',
        entry.doi || '',
        entry.pmid || '',
        entry.title || '',
        (entry.authors || []).join(' '),
        entry.abstract || '',
        entry.journal || '',
        entry.journalFull || '',
        entry.institution || '',
        (entry.keywords || []).join(' ')
    ].join(' ');
}

/**
 * Build the searchable text for a literature entry restricted to one field
 * scope (used by field-scoped searches). 'all' falls back to getEntryText.
 * Note: 'notes'/'fulltext' scopes are handled by note-file search, never here.
 */
export function getScopedEntryText(
    entry: Parameters<typeof getEntryText>[0],
    scope: import('../types').SearchScope,
): string {
    switch (scope) {
        case 'title':
            return entry.title || '';
        case 'abstract':
            return entry.abstract || '';
        case 'journal':
            return `${entry.journal || ''} ${entry.journalFull || ''}`;
        case 'authors':
            return (entry.authors || []).join(' ');
        case 'all':
        default:
            return getEntryText(entry);
    }
}

/**
 * Evaluate a query AST against a literature entry restricted to one search
 * scope. 'journal' uses EXACT, case-insensitive matching: a plain keyword
 * must equal the whole journal or journalFull value (so "Nature" does not
 * match "Nature Communications"); regex keywords keep their regex semantics.
 * All other scopes behave like evaluateQuery against getScopedEntryText.
 */
export function evaluateScopedQuery(
    node: QueryNode,
    entry: Parameters<typeof getEntryText>[0],
    scope: import('../types').SearchScope,
): boolean {
    if (scope === 'journal') {
        return evaluateJournalQuery(node, entry);
    }
    return evaluateQuery(node, getScopedEntryText(entry, scope));
}

/** Journal scope: exact case-insensitive equality per plain keyword leaf. */
function evaluateJournalQuery(
    node: QueryNode,
    entry: Parameters<typeof getEntryText>[0],
): boolean {
    const candidates = [entry.journal || '', entry.journalFull || ''];
    const text = candidates.join(' ');
    switch (node.type) {
        case 'keyword': {
            const value = node.value;
            if (isRegexKeyword(value)) {
                try {
                    return new RegExp(value, 'i').test(text);
                } catch {
                    // Invalid regex — fall through to literal exact match
                }
            }
            const kw = value.trim().toLowerCase();
            return candidates.some(c => c.trim().toLowerCase() === kw);
        }
        case 'and':
            return evaluateJournalQuery(node.left, entry) && evaluateJournalQuery(node.right, entry);
        case 'or':
            return evaluateJournalQuery(node.left, entry) || evaluateJournalQuery(node.right, entry);
    }
}

/**
 * Check if a query matches a literature ID pattern for fast lookup:
 * - PMID: pure digits (e.g., "12345678")
 * - DOI: starts with "10." (e.g., "10.1234/j.abc.2020.1234")
 * - Exact ID: alphanumeric with hyphens/underscores (custom IDs)
 * Returns the ID type and value if matched, or null otherwise.
 */
export function detectLiteratureId(query: string): { type: 'pmid' | 'doi' | 'id'; value: string } | null {
    const trimmed = query.trim();
    
    // PMID: pure digits (typically 1-8 digits)
    if (/^\d{1,10}$/.test(trimmed)) {
        return { type: 'pmid', value: trimmed };
    }
    
    // DOI: starts with "10." followed by alphanumeric and common DOI characters
    // Supports both "10.1234/abc" and "10.1234567890/abc-def_123"
    if (/^10\.\d{4,9}\/[\w\-._;()/:]+$/i.test(trimmed)) {
        return { type: 'doi', value: trimmed };
    }
    
    // Exact ID match: year-author-\d{1,6}
    if (/^\d{4}-.+-\d{1,6}$/i.test(trimmed) && trimmed.length >= 3) {
        return { type: 'id', value: trimmed };
    }
    
    return null;
}

/**
 * Find a literature entry by ID, PMID, or DOI (fast path).
 * Returns the matching entry or null.
 */
export function findEntryById<T extends { id: string; pmid: string | null; doi: string | null }>(
    entries: T[],
    idInfo: { type: 'pmid' | 'doi' | 'id'; value: string }
): T | null {
    const { type, value } = idInfo;
    
    // Direct exact match for our custom ID
    if (type === 'id') {
        // Try exact match first
        let found = entries.find(e => e.id === value);
        if (found) return found;
        
        // Try case-insensitive match
        const lowerValue = value.toLowerCase();
        found = entries.find(e => e.id.toLowerCase() === lowerValue);
        if (found) return found;
        
        // Try partial match (starts with), but still fast
        found = entries.find(e => e.id.toLowerCase().startsWith(lowerValue));
        return found || null;
    }
    
    // PMID match
    if (type === 'pmid') {
        return entries.find(e => e.pmid === value) || null;
    }
    
    // DOI match (case-insensitive, ignore trailing slash)
    if (type === 'doi') {
        const doiLower = value.toLowerCase().replace(/\/$/, '');
        return entries.find(e => {
            if (!e.doi) return false;
            const eDoi = e.doi.toLowerCase().replace(/\/$/, '');
            return eDoi === doiLower || eDoi.startsWith(doiLower);
        }) || null;
    }
    
    return null;
}

/**
 * Whether any leaf keyword of a query string is a regex pattern
 * (contains a regex meta char). Used to decide whether to force the rg path.
 */
export function queryHasRegex(query: string): boolean {
    const node = parseQuery(query);
    return node ? extractAllKeywords(node).some(isRegexKeyword) : false;
}

/**
 * Whether any of a group's keyword expressions contains a regex pattern.
 */
export function keywordsHaveRegex(keywords: string[]): boolean {
    return keywords.some(queryHasRegex);
}
