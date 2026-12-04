import { LiteratureEntry, CitationSettings } from '../types';

export type AuthorFormat = 'apa' | 'last-only' | 'full-first';

/** Format a list of author strings according to the given style. */
export function formatAuthorList(
    authors: string[],
    format: AuthorFormat,
    separator: string,
    lastConnector: string,
    maxAuthors: number,
    etAlToken: string,
): string {
    if (authors.length === 0) return 'Unknown';
    const formatted = authors.slice(0, maxAuthors).map(a => formatAuthorName(a, format));
    if (authors.length > maxAuthors) {
        return formatted.join(separator) + ' ' + etAlToken;
    }
    if (formatted.length === 1) return formatted[0];
    if (formatted.length === 2) return formatted.join(lastConnector);
    const allButLast = formatted.slice(0, -1).join(separator);
    return allButLast + lastConnector + formatted[formatted.length - 1];
}

/** Format a single author name. Input: "Smith, John" or "John Smith". */
export function formatAuthorName(name: string, format: AuthorFormat): string {
    const parts = name.split(',').map(s => s.trim());
    let lastName: string, firstName: string;
    if (parts.length >= 2) {
        lastName = parts[0];
        firstName = parts.slice(1).join(' ');
    } else {
        const spaceParts = name.trim().split(/\s+/);
        lastName = spaceParts.pop() || '';
        firstName = spaceParts.join(' ');
    }
    switch (format) {
        case 'apa': {
            const initials = firstName.split(/\s+/).map(w => w.charAt(0).toUpperCase() + '.').join(' ');
            return `${lastName}, ${initials}`;
        }
        case 'last-only':
            return lastName;
        case 'full-first':
            return `${firstName} ${lastName}`;
        default:
            return `${lastName}, ${firstName}`;
    }
}

export function formatInlineCitation(
    entry: LiteratureEntry,
    config: CitationSettings,
): string {
    const count = entry.authors.length;
    let template: string;
    if (count === 0) {
        template = config.citeOneAuthor;
    } else if (count === 1) {
        template = config.citeOneAuthor;
    } else if (count === 2) {
        template = config.citeTwoAuthors;
    } else {
        template = config.citeManyAuthors;
    }

    const allAuthors = formatAuthorList(entry.authors, config.authorFormat, ', ', config.biblioLastAuthorConnector, config.biblioMaxAuthors, config.etAlToken);
    const firstAuthor = entry.authors.length > 0
        ? formatAuthorName(entry.authors[0], config.authorFormat === 'full-first' ? 'full-first' : 'last-only')
        : 'Unknown';
    const secondAuthor = entry.authors.length >= 2
        ? formatAuthorName(entry.authors[1], config.authorFormat === 'full-first' ? 'full-first' : 'last-only')
        : '';

    // Replace {author1} and {author2} first so {author} in same template doesn't
    // consume them via string replacement ordering
    let result = template
        .replace('{author1}', firstAuthor)
        .replace('{author2}', secondAuthor)
        .replace('{author}', allAuthors)
        .replace('{year}', entry.year?.toString() || 'n.d.');
    return result;
}

export const BIBLIO_PRESETS: Record<string, string> = {
    apa: `{author} ({year}). {title}. {journal}, {volume}({issue}), {pages}. https://doi.org/{doi}`,
    mla: `{author}. "{title}." {journal}, vol. {volume}, no. {issue}, {year}, pp. {pages}.`,
    gb7714: `{author} [{year}]. {title}[J]. {journal}, {volume}({issue}): {pages}.`,
    vancouver: `{author}. {title}. {journal}. {year};{volume}({issue}):{pages}.`,
};

/** Get the effective bibliography template (preset or custom). */
export function getEffectiveBiblioTemplate(config: CitationSettings): string {
    if (config.biblioPreset !== 'custom' && BIBLIO_PRESETS[config.biblioPreset]) {
        return BIBLIO_PRESETS[config.biblioPreset];
    }
    return config.biblioTemplate;
}

/** Render a bibliography template with entry data and clean up orphans. */
export function renderBiblioTemplate(
    template: string,
    entry: LiteratureEntry,
    formattedAuthors: string,
): string {
    let result = template
        .replace(/{author}/g, formattedAuthors)
        .replace(/{year}/g, entry.year?.toString() || 'n.d.')
        .replace(/{title}/g, entry.title)
        .replace(/{journal}/g, entry.journal)
        .replace(/{volume}/g, entry.volume)
        .replace(/{issue}/g, entry.issue)
        .replace(/{pages}/g, entry.pages)
        .replace(/{doi}/g, entry.doi || '')
        .replace(/{pmid}/g, entry.pmid || '')
        .replace(/{citekey}/g, entry.id);

    // Post-process: clean up orphaned punctuation from missing fields
    result = result
        .replace(/\s*\(\)\s*/g, '')                        // empty ()
        .replace(/\(\s*\)/g, '')                            // empty ( ) with space
        .replace(/,(\s*\.)/g, '$1')                         // ", ." → "."
        .replace(/:(\s*\.)/g, '.')                          // ": ." → "."
        .replace(/(\w)\.\./g, '$1.')                        // word.. → word.
        .replace(/,?\s*https?:\/\/doi\.org\/?\s*\.?$/g, '.') // empty DOI link
        .replace(/\s{2,}/g, ' ')                            // collapse spaces
        .replace(/\s+\./g, '.')                             // space before period
        .replace(/,\s*$/, '')                               // trailing comma
        .trim();

    // Ensure period at end
    if (!result.endsWith('.')) result += '.';
    return result;
}

const CITEKEY_RE = /\[@(\d{4}-[^\]]+)\]/g;

/** Extract all unique citekeys from a text, handling multi-key `[@k1; k2]`. */
export function parseCiteKeys(text: string): string[] {
    const keys = new Set<string>();
    let match: RegExpExecArray | null;
    while ((match = CITEKEY_RE.exec(text)) !== null) {
        const inner = match[1];
        const parts = inner.split(';').map(s => s.trim()).filter(Boolean);
        for (const p of parts) {
            if (p) keys.add(p);
        }
    }
    return Array.from(keys);
}

// ── Context-aware inline citation insertion ─────────────────────

const FENCE_SCAN_RE = /\[@(\d{4}-[^\]]*)\]/g;

interface FenceKey { key: string; start: number; end: number }
interface CitationFence { start: number; end: number; keys: FenceKey[] }

/** Scan every `[@...]` fence, recording each inner key's absolute offsets. */
function scanCitationFences(content: string): CitationFence[] {
    const fences: CitationFence[] = [];
    FENCE_SCAN_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FENCE_SCAN_RE.exec(content)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        const innerStart = start + 2;
        const keys: FenceKey[] = [];
        let offset = 0;
        for (const part of match[1].split(';')) {
            const trimmed = part.trim();
            if (trimmed) {
                const lead = part.length - part.trimStart().length;
                const keyStart = innerStart + offset + lead;
                keys.push({ key: trimmed, start: keyStart, end: keyStart + trimmed.length });
            }
            offset += part.length + 1; // account for the ';' consumed by split
        }
        fences.push({ start, end, keys });
    }
    return fences;
}

/** Offset just past the `]` of the fence the caret sits in, or null if none. */
export function fenceEndAfterCaret(content: string, pos: number): number | null {
    const fence = scanCitationFences(content).find(f => pos > f.start && pos < f.end);
    return fence ? fence.end : null;
}

/** Deduplicate keys, keeping the order of first occurrence. */
function dedupeKeys(keys: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const key of keys) {
        if (key && !seen.has(key)) {
            seen.add(key);
            out.push(key);
        }
    }
    return out;
}

const formatFence = (keys: string[]): string => `[@${keys.join('; ')}]`;

/** Offset of a caret placed right after the first `count` keys of a rewritten fence. */
const caretAfter = (fenceStart: number, keys: string[], count: number): number =>
    fenceStart + 2 + keys.slice(0, count).join('; ').length;

export interface CitationInsertPlan {
    /** Start of the range to replace (document offset). */
    from: number;
    /** End of the range to replace, exclusive (document offset). */
    to: number;
    /** Replacement text. */
    text: string;
    /** Where to put the caret afterwards (document offset). */
    cursor: number;
}

/**
 * Plan an inline citation insertion around `from`/`to`.
 *
 * Existing fences are never broken: a caret inside one is merged into it, a
 * caret next to one appends/prepends to it, and a caret between two of them
 * merges all three. Returns null when there is nothing to insert.
 */
export function computeCitationInsert(
    content: string,
    from: number,
    to: number,
    keys: string[],
): CitationInsertPlan | null {
    const newKeys = dedupeKeys(keys);
    if (newKeys.length === 0) return null;

    const bare = formatFence(newKeys);
    // A non-empty selection means an ambiguous intent — never merge, just insert.
    if (from !== to) {
        return { from, to: from, text: bare, cursor: from + bare.length };
    }

    const pos = Math.max(0, Math.min(from, content.length));
    const fences = scanCitationFences(content);

    // 1. Caret inside a fence → merge into it. The new key snaps to the last key
    //    boundary before the caret, so it can never land inside an existing key.
    const inside = fences.find(f => pos > f.start && pos < f.end);
    if (inside) {
        const oldKeys = inside.keys.map(k => k.key);
        let at = 0;
        inside.keys.forEach((k, i) => { if (k.start < pos) at = i + 1; });
        const merged = dedupeKeys([...oldKeys.slice(0, at), ...newKeys, ...oldKeys.slice(at)]);
        const head = dedupeKeys([...oldKeys.slice(0, at), ...newKeys]).length;
        return {
            from: inside.start,
            to: inside.end,
            text: formatFence(merged),
            cursor: caretAfter(inside.start, merged, head),
        };
    }

    // 2. An unterminated `[@...` right before the caret → rewrite that prefix.
    const prefix = /\[@([^\]\n]*)$/.exec(content.slice(0, pos));
    if (prefix) {
        let start = pos - prefix[0].length;
        const typed = prefix[1].split(';');
        typed.pop(); // the trailing segment is what the user is still typing
        let merged = dedupeKeys([...typed.map(s => s.trim()), ...newKeys]);
        const before = [...fences].filter(f => f.end <= start).pop();
        if (before && /^[ \t]*$/.test(content.slice(before.end, start))) {
            merged = dedupeKeys([...before.keys.map(k => k.key), ...merged]);
            start = before.start;
        }
        return {
            from: start,
            to: pos,
            text: formatFence(merged),
            cursor: caretAfter(start, merged, merged.length),
        };
    }

    // 3. Caret adjacent to fence(s) on the same line → merge (blank runs are
    //    collapsed; a line break stops the search so separate paragraphs stay apart).
    let lineStart = pos;
    while (lineStart > 0 && /[ \t]/.test(content[lineStart - 1])) lineStart--;
    const prevFence = fences.find(f => f.end === lineStart);
    let lineEnd = pos;
    while (lineEnd < content.length && /[ \t]/.test(content[lineEnd])) lineEnd++;
    const nextFence = fences.find(f => f.start === lineEnd);

    if (prevFence && nextFence) {
        const prevKeys = prevFence.keys.map(k => k.key);
        const merged = dedupeKeys([...prevKeys, ...newKeys, ...nextFence.keys.map(k => k.key)]);
        const head = dedupeKeys([...prevKeys, ...newKeys]).length;
        return {
            from: prevFence.start,
            to: nextFence.end,
            text: formatFence(merged),
            cursor: caretAfter(prevFence.start, merged, head),
        };
    }
    if (prevFence) {
        const merged = dedupeKeys([...prevFence.keys.map(k => k.key), ...newKeys]);
        return {
            from: prevFence.start,
            to: prevFence.end,
            text: formatFence(merged),
            cursor: caretAfter(prevFence.start, merged, merged.length),
        };
    }
    if (nextFence) {
        const merged = dedupeKeys([...newKeys, ...nextFence.keys.map(k => k.key)]);
        return {
            from: nextFence.start,
            to: nextFence.end,
            text: formatFence(merged),
            cursor: caretAfter(nextFence.start, merged, newKeys.length),
        };
    }

    // 4. Nothing to merge with — insert a fresh fence at the caret.
    return { from: pos, to: pos, text: bare, cursor: pos + bare.length };
}

/** Sort entries according to the configured sort mode. */
export function sortEntries(
    entries: LiteratureEntry[],
    sort: CitationSettings['biblioSort'],
    citeOrder: string[],
): LiteratureEntry[] {
    const map = new Map(entries.map(e => [e.id, e]));
    switch (sort) {
        case 'order':
            return citeOrder.map(id => map.get(id)).filter((e): e is LiteratureEntry => !!e);
        case 'author':
            return [...entries].sort((a, b) => {
                const aName = a.authors[0]?.toLowerCase() || '';
                const bName = b.authors[0]?.toLowerCase() || '';
                return aName.localeCompare(bName);
            });
        case 'year-asc':
            return [...entries].sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
        case 'year-desc':
            return [...entries].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
        default:
            return entries;
    }
}

export const BIBLIO_BLOCK_RE = /<!-- refs: auto -->[\s\S]*?<!-- refs: end -->/;
const BIBLIO_BLOCK_WITH_BLANKS_RE = /\n*<!-- refs: auto -->[\s\S]*?<!-- refs: end -->[ \t]*\n*/;

/** Generate the full "## References" block with auto markers. */
export function generateBiblioBlock(
    sortedEntries: LiteratureEntry[],
    config: CitationSettings,
    numbering: string,
    missingKeys: string[] = [],
    missingLabel = '',
): string {
    const template = getEffectiveBiblioTemplate(config);
    const lines: string[] = ['<!-- refs: auto -->', '', '## References', ''];
    sortedEntries.forEach((entry, i) => {
        const authors = formatAuthorList(
            entry.authors,
            config.authorFormat,
            config.biblioAuthorSeparator,
            config.biblioLastAuthorConnector,
            config.biblioMaxAuthors,
            config.etAlToken,
        );
        let entryText = renderBiblioTemplate(template, entry, authors);
        // Apply prefix
        switch (numbering) {
            case 'none':
                entryText = '  ' + entryText;
                break;
            case 'vancouver':
                entryText = `[${i + 1}] ${entryText}`;
                break;
            case 'numeric':
                entryText = `${i + 1}. ${entryText}`;
                break;
            case 'citekey':
                entryText = `[${entry.id}] ${entryText}`;
                break;
        }
        lines.push('');
        lines.push(entryText);
    });
    // Cite keys with no matching entry are listed as placeholders so the
    // bibliography still accounts for every citation in the note.
    for (const key of missingKeys) {
        lines.push('');
        lines.push(missingLabel ? `[${key}] ${missingLabel}` : `[${key}]`);
    }
    lines.push('', '<!-- refs: end -->');
    return lines.join('\n');
}

/** Locate the auto-managed bibliography block. */
export function findBiblioBlock(content: string): { from: number; to: number } | null {
    const match = BIBLIO_BLOCK_RE.exec(content);
    if (!match || match.index === undefined) return null;
    return { from: match.index, to: match.index + match[0].length };
}

/**
 * Compute the edit that writes — or, when `block` is null, removes — the
 * bibliography block. Returns a no-op range when there is nothing to do.
 * Shared by the editor commands and the export path.
 */
export function planBiblioUpdate(
    content: string,
    block: string | null,
): { from: number; to: number; text: string } {
    const existing = findBiblioBlock(content);
    if (existing) {
        if (block !== null) return { from: existing.from, to: existing.to, text: block };
        // Removal swallows the surrounding blank lines so no triple newline is
        // left behind, then restores the paragraph break between the neighbours.
        const del = BIBLIO_BLOCK_WITH_BLANKS_RE.exec(content);
        if (!del || del.index === undefined) {
            return { from: existing.from, to: existing.to, text: '' };
        }
        const from = del.index;
        const to = from + del[0].length;
        const before = content.slice(0, from);
        const after = content.slice(to);
        const text = before.trimEnd() && after.trimStart() ? '\n\n' : '';
        return { from, to, text };
    }
    if (block === null) return { from: content.length, to: content.length, text: '' };
    const lead = content.endsWith('\n') ? '\n' : '\n\n';
    return { from: content.length, to: content.length, text: lead + block };
}

/** Replace all `[@key]` in text with formatted inline citations. */
export function replaceCitationsInText(
    text: string,
    entryMap: Map<string, LiteratureEntry>,
    config: CitationSettings,
): string {
    const CITE_BLOCK_RE = /\[@([^\]]+)\]/g;
    return text.replace(CITE_BLOCK_RE, (_match, inner: string) => {
        const keys = inner.split(';').map(s => s.trim()).filter(Boolean);
        if (keys.length === 1) {
            const entry = entryMap.get(keys[0]);
            return entry ? formatInlineCitation(entry, config) : `[${keys[0]}]`;
        }
        // Multiple keys in one block → wrap once, separate with semicolons.
        // Reuse formatInlineCitation, stripping an outer bracket pair only when
        // the template actually produced one (a bracket-less custom template
        // such as `{author} ({year})` must keep its first and last characters).
        const left = config.bracketLeft;
        const right = config.bracketRight;
        const bodies = keys.map(k => {
            const entry = entryMap.get(k);
            if (!entry) return `[${k}]`;
            const formatted = formatInlineCitation(entry, config);
            const wrapped = formatted.length >= left.length + right.length
                && formatted.startsWith(left)
                && formatted.endsWith(right);
            return wrapped ? formatted.slice(left.length, formatted.length - right.length) : formatted;
        });
        return `${left}${bodies.join('; ')}${right}`;
    });
}
