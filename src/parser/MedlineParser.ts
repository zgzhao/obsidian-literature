import { PubMedParser, PubMedResultRaw } from './PubMedParser';

/**
 * Parser for NCBI Medline plain-text format (rettype=medline, retmode=text).
 *
 * Medline fields are line-oriented: `TAG  - value`.
 * Multi-line values continue on lines starting with 6 spaces.
 *
 * Reference: https://www.nlm.nih.gov/bsd/formats/medline.html
 */
export class MedlineParser {

    /**
     * Parse a raw medline text string (possibly containing multiple records)
     * into an array of PubMedResultRaw.
     */
    static parse(text: string): PubMedResultRaw[] {
        // Normalise CRLF/CR (files exported on Windows or synced from PubMed
        // carry \r\n) and strip a UTF-8 BOM before splitting. Continuation
        // detection below relies on line starts, so stray \r would break it.
        const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        // Split on "PMID- " at start of line — each block is one record
        const blocks = normalized.split(/\n(?=PMID\s*- )/).filter(b => b.trim().length > 0);
        const results: PubMedResultRaw[] = [];

        for (const block of blocks) {
            try {
                const parsed = MedlineParser._parseOne(block);
                if (parsed) results.push(parsed);
            } catch (e) {
                console.error('[MedlineParser] Failed to parse a record:', e);
            }
        }

        return results;
    }

    // ── Private ─────────────────────────────────────────────────

    /**
     * Parse a single medline record block into a PubMedResultRaw.
     * Returns null if the block has no PMID or title.
     */
    private static _parseOne(block: string): PubMedResultRaw | null {
        // 1. Join continuation lines (6 leading spaces) with the previous line
        const lines = block.split('\n');
        const joined: string[] = [];
        for (const rawLine of lines) {
            if (rawLine.startsWith('      ') && joined.length > 0) {
                // Continuation — append to previous, collapsing extra whitespace
                const trimmed = rawLine.trimEnd();
                if (trimmed.length > 6) {
                    joined[joined.length - 1] += ' ' + trimmed.substring(6).trimStart();
                }
            } else {
                joined.push(rawLine);
            }
        }

        // 2. Helper accessors
        const firstValue = (prefix: string): string => {
            for (const line of joined) {
                if (line.startsWith(prefix)) {
                    return line.substring(prefix.length).trim();
                }
            }
            return '';
        };

        const allValues = (prefix: string): string[] => {
            const vals: string[] = [];
            for (const line of joined) {
                if (line.startsWith(prefix)) {
                    const v = line.substring(prefix.length).trim();
                    if (v) vals.push(v);
                }
            }
            return vals;
        };

        // 3. Extract fields

        const pmid = firstValue('PMID- ');
        if (!pmid) return null;

        const title = firstValue('TI  - ');
        if (!title) return null;

        // Full author names (FAU) preferred; fall back to abbreviated (AU)
        let authors = allValues('FAU - ');
        if (authors.length === 0) {
            authors = allValues('AU  - ');
        }

        // Year from DP (Date of Publication)
        const dp = firstValue('DP  - ');
        let year: number | null = null;
        if (dp) {
            const m = dp.match(/\b(\d{4})\b/);
            if (m) year = parseInt(m[1], 10);
        }

        // Abbreviated journal (TA) goes to `journal`, full title (JT) to `journalFull`
        const journal = firstValue('TA  - ') || firstValue('JT  - ') || '';
        const journalFull = firstValue('JT  - ') || '';

        const volume = firstValue('VI  - ') || '';
        const issue = firstValue('IP  - ') || '';
        const pages = firstValue('PG  - ') || '';

        // Affiliation from first AD field
        const institution = firstValue('AD  - ') || '';

        // DOI: AID / LID lines with a [doi] suffix (LID is what PubMed exports
        // write for the article's own DOI, AID covers registry records).
        let doi: string | null = null;
        for (const tag of ['AID - ', 'LID - ']) {
            for (const value of allValues(tag)) {
                const doiMatch = value.match(/^(10\.[\d.]+\/\S+?)\s*\[doi\]/i);
                if (doiMatch) {
                    doi = doiMatch[1].replace(/[.,;:]$/, '');
                    break;
                }
            }
            if (doi) break;
        }

        // Abstract (may contain continuation lines already joined)
        const abstract = firstValue('AB  - ') || '';

        // Keywords: MeSH terms (MH) and Other terms (OT, author keywords)
        const keywords: string[] = [];
        for (const kw of allValues('MH  - ')) {
            // Strip subheadings like "/drug therapy" after *
            const base = kw.split('*')[0].trim().replace(/\s*\/.*$/, '');
            if (base && !keywords.includes(base)) keywords.push(base);
        }
        for (const kw of allValues('OT  - ')) {
            if (!keywords.includes(kw)) keywords.push(kw);
        }

        // ISSN: first IS field, without its role annotation, e.g.
        // "1095-9203 (Electronic)" → "1095-9203"
        const issn = (firstValue('IS  - ') || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

        // Publication types (PT) — grant/funding types filtered out
        const pubtype = PubMedParser.cleanPubTypes(allValues('PT  - '));

        return {
            pmid,
            title,
            authors,
            year,
            journal,
            journalFull,
            volume,
            issue,
            pages,
            doi,
            issn,
            institution,
            abstract,
            keywords,
            pubtype,
        };
    }
}
