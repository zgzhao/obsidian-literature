import { LiteratureEntry, MAX_LITERATURE_RANK } from '../types';

/**
 * Pure markdown serialization / deserialization for literature entries,
 * plus file I/O using caller-provided paths.
 *
 * This class does NOT hold path state — all file paths are passed in
 * by the caller (typically LiteratureStorage with a LiteraturePaths instance).
 * This makes it a focused utility: parse, format, read, write.
 */
export class LiteratureMarkdown {
    constructor(private app: any) {}

    // ── Serialization ──────────────────────────────────────────

    async entryToMarkdown(entry: LiteratureEntry): Promise<string> {
        const frontmatterStr = `---\n${JSON.stringify(entry, null, 2).replace(/"([^"]+)":/g, '$1:')}\n---\n\n`;
        return frontmatterStr;
    }

    async markdownToEntry(content: string): Promise<LiteratureEntry> {
        const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);

        let raw: any = {};
        if (frontmatterMatch) {
            const yamlStr = frontmatterMatch[1];

            // Strategy 1: Try JSON-style frontmatter (quoted keys, JSON arrays)
            raw = this.tryParseJsonFrontmatter(yamlStr);
            if (raw === null) {
                // Strategy 2: Try native YAML frontmatter (unquoted keys, YAML block lists)
                raw = this.tryParseYamlFrontmatter(yamlStr);
            }
            if (raw === null) {
                // Strategy 3: Ultimate fallback — line-by-line for truly malformed files
                raw = this.tryParseLineByLine(yamlStr);
            }
        }

        return this.normalizeFrontmatter(raw);
    }

    /**
     * Parse frontmatter that uses JSON-like formatting:
     *   key: "value"
     *   key: ["item1", "item2"]
     */
    private tryParseJsonFrontmatter(yamlStr: string): Record<string, any> | null {
        try {
            // Quote unquoted keys: "key:" → '"key":'
            const jsonStr = yamlStr.replace(/^\s*(\w+):/gm, '"$1":');
            // Fix single backslashes not part of valid JSON escapes.
            // Negative lookbehind (?<!\\) ensures we don't re-match a
            // \ that's already paired as \\.
            // Valid JSON escapes: \" \\ \/ \b \f \n \r \t \uXXXX
            const fixedJson = jsonStr.replace(/(?<!\\)\\([^"\\\/bfnrtu])/g, '\\\\$1');
            return JSON.parse(fixedJson);
        } catch {
            return null;
        }
    }

    /**
     * Parse native YAML frontmatter:
     *   key: value
     *   key:
     *     - item1
     *     - item2
     *   long_value: starts here
     *     continues here
     *
     * Handles the subset of YAML needed for literature entry frontmatter.
     */
    private tryParseYamlFrontmatter(yaml: string): Record<string, any> | null {
        try {
            const result: Record<string, any> = {};
            const lines = yaml.split('\n');
            let currentKey: string | null = null;
            let currentArray: string[] | null = null;

            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const trimmed = line.trim();

                if (!trimmed || trimmed.startsWith('#')) continue;

                // Block list item
                if (trimmed.startsWith('- ') && currentArray) {
                    currentArray.push(trimmed.slice(2).trim());
                    continue;
                }

                // When a new key-value pair is encountered, flush any pending block list
                const sepIdx = trimmed.indexOf(':');
                if (sepIdx === -1) {
                    // Continuation of a multi-line scalar value
                    if (currentKey && !currentArray) {
                        const existing = result[currentKey];
                        if (typeof existing === 'string') {
                            result[currentKey] = existing + ' ' + trimmed;
                        }
                    }
                    continue;
                }

                // New key-value pair — flush previous block list
                if (currentArray !== null && currentKey) {
                    result[currentKey] = currentArray;
                    currentArray = null;
                }

                const key = trimmed.slice(0, sepIdx).trim();
                let val = trimmed.slice(sepIdx + 1).trim();

                // Empty value: could be a block list header or an empty scalar
                if (!val) {
                    currentKey = key;
                    currentArray = [];
                    continue;
                }

                currentKey = key;
                currentArray = null;

                // Inline list: [item1, item2]
                if (val.startsWith('[') && val.endsWith(']')) {
                    try { result[key] = JSON.parse(val.replace(/'/g, '"')); }
                    catch { result[key] = val.slice(1, -1).split(',').map((s: string) => s.trim().replace(/^["']|["']$/g, '')).filter((s: string) => s); }
                    continue;
                }

                // Strip surrounding quotes
                val = val.replace(/^["']|["']$/g, '');

                // Type coercion
                if (/^-?\d+(\.\d+)?$/.test(val)) {
                    result[key] = parseFloat(val);
                    continue;
                }
                if (val === 'true') { result[key] = true; continue; }
                if (val === 'false') { result[key] = false; continue; }
                if (val === 'null') { result[key] = null; continue; }

                result[key] = val;
            }

            // Flush final block list
            if (currentArray !== null && currentArray.length > 0 && currentKey) {
                result[currentKey] = currentArray;
            }

            // Sanity check: at minimum we need an id field
            if (result.id) return result;
            return null;
        } catch {
            return null;
        }
    }

    /**
     * Minimal line-by-line fallback for files that are neither valid JSON
     * nor valid YAML frontmatter.
     */
    private tryParseLineByLine(yamlStr: string): Record<string, any> | null {
        try {
            const raw: Record<string, any> = {};
            for (const line of yamlStr.split('\n')) {
                const sepIdx = line.indexOf(':');
                if (sepIdx === -1) continue;
                const key = line.slice(0, sepIdx).trim();
                let val = line.slice(sepIdx + 1).trim();
                if (!key) continue;
                if (val.startsWith('[') && val.endsWith(']')) {
                    try { raw[key] = JSON.parse(val.replace(/'/g, '"')); }
                    catch { raw[key] = val.slice(1, -1).split(',').map((s: string) => s.trim().replace(/^["']|["']$/g, '')).filter((s: string) => s); }
                    continue;
                }
                if (/^-?\d+(\.\d+)?$/.test(val)) { raw[key] = parseFloat(val); continue; }
                if (val === 'true') { raw[key] = true; continue; }
                if (val === 'false') { raw[key] = false; continue; }
                if (val === 'null') { raw[key] = null; continue; }
                raw[key] = val.replace(/^["']|["']$/g, '').replace(/,$/, '');
            }
            return Object.keys(raw).length > 0 ? raw : null;
        } catch {
            return null;
        }
    }

    private normalizeFrontmatter(raw: any): LiteratureEntry {
        const getYear = (value: any): number | null => {
            if (value === null || value === undefined) return null;
            if (typeof value === 'number') return value;
            const parsed = parseInt(String(value), 10);
            return isNaN(parsed) ? null : parsed;
        };

        const getStringArray = (value: any): string[] => {
            if (!value) return [];
            if (Array.isArray(value)) return value.filter((v: any) => typeof v === 'string');
            if (typeof value === 'string') return [value.trim()];
            return [];
        };

        const getString = (value: any): string => {
            if (!value) return '';
            return String(value).trim();
        };

        const getOptionalString = (value: any): string | null => {
            const str = getString(value);
            return str || null;
        };

        const getRank = (value: any): number | undefined => {
            if (value === null || value === undefined || value === '') return undefined;
            const parsed = typeof value === 'number' ? value : parseFloat(String(value));
            if (!Number.isFinite(parsed)) return undefined;
            return Math.max(0, Math.min(MAX_LITERATURE_RANK, Math.round(parsed)));
        };

        const entry: LiteratureEntry = {
            id: getString(raw.id),
            title: getString(raw.title),
            authors: getStringArray(raw.authors),
            year: getYear(raw.year),
            journal: getString(raw.journal),
            journalFull: getString(raw.journalFull),
            volume: getString(raw.volume),
            issue: getString(raw.issue),
            pages: getString(raw.pages),
            doi: getOptionalString(raw.doi),
            pmid: getOptionalString(raw.pmid),
            institution: getString(raw.institution),
            issn: getString(raw.issn),
            abstract: getString(raw.abstract),
            keywords: getStringArray(raw.keywords),
            pubtype: getStringArray(raw.pubtype),
            url: getString(raw.url),
            fund: getString(raw.fund)
        };

        // Unranked entries stay without the property (round-trips as no
        // `rank:` line in the file), rather than carrying an explicit 0.
        const rank = getRank(raw.rank);
        if (rank !== undefined) entry.rank = rank;

        return entry;
    }

    // ── File I/O (paths provided by caller) ────────────────────

    async saveLiterature(filePath: string, entry: LiteratureEntry): Promise<void> {
        const content = await this.entryToMarkdown(entry);
        await this.app.vault.adapter.write(filePath, content);
    }

    async loadLiterature(filePath: string): Promise<LiteratureEntry | null> {
        try {
            if (!(await this.app.vault.adapter.exists(filePath))) {
                return null;
            }
            const content = await this.app.vault.adapter.read(filePath);
            const frontmatter = await this.markdownToEntry(content);
            if (!frontmatter) return null;
            return frontmatter;
        } catch (e) {
            console.error(`Failed to load literature at ${filePath}:`, e);
            return null;
        }
    }

    async deleteLiterature(filePath: string): Promise<void> {
        if (await this.app.vault.adapter.exists(filePath)) {
            await this.app.vault.delete(this.app.vault.getAbstractFileByPath(filePath));
        }
    }

    /**
     * Lightweight extraction of the fields needed for PDF legacy-pattern matching.
     * Returns null on read/parse failure (caller can skip).
     */
    async readEntryMini(filePath: string): Promise<{
        id: string;
        year: number | null;
        authors: string[];
        pages: string;
    } | null> {
        try {
            const content = await this.app.vault.adapter.read(filePath);
            const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
            if (!frontmatterMatch) return null;
            const yamlStr = frontmatterMatch[1];
            let raw = this.tryParseJsonFrontmatter(yamlStr);
            if (raw === null) raw = this.tryParseYamlFrontmatter(yamlStr);
            if (raw === null) raw = this.tryParseLineByLine(yamlStr);
            if (!raw) return null;

            const getYear = (v: any): number | null => {
                if (v === null || v === undefined) return null;
                if (typeof v === 'number') return v;
                const p = parseInt(String(v), 10);
                return isNaN(p) ? null : p;
            };
            const getAuthors = (v: any): string[] => {
                if (!v) return [];
                if (Array.isArray(v)) return v.filter((x: any) => typeof x === 'string');
                if (typeof v === 'string') return [v.trim()];
                return [];
            };
            const getStr = (v: any): string => (v ? String(v).trim() : '');

            return {
                id: getStr(raw.id),
                year: getYear(raw.year),
                authors: getAuthors(raw.authors),
                pages: getStr(raw.pages),
            };
        } catch {
            return null;
        }
    }

    // ── Note content generation ────────────────────────────────

    /** Generate initial note content using a template (with {{template}} placeholders) */
    generateNoteContent(entry: LiteratureEntry, template?: string): string {
        if (template) {
            return template
                .replace('{{title}}', entry.title)
                .replace('{{authors}}', entry.authors.join(', '))
                .replace('{{year}}', entry.year?.toString() || '')
                .replace('{{journal}}', entry.journal)
                .replace('{{doi}}', entry.doi || '')
                .replace('{{institution}}', entry.institution)
                .replace('{{issn}}', entry.issn)
                .replace('{{url}}', entry.url)
                .replace('{{fund}}', entry.fund)
                .replace('{{abstract}}', entry.abstract);
        }
        return "---\n---\n\n";
    }
}
