import { NewLiteratureInput } from '../types';

/**
 * Parser for RIS exports (`.ris`), the interchange format written by EndNote,
 * Zotero, Web of Science, Scopus, PubMed and most reference managers.
 *
 * Shape of one record — one field per line, `XX  - value`, terminated by
 * `ER  -`:
 *
 *   TY  - JOUR
 *   TI  - Title
 *   AU  - Smith, John
 *   PY  - 2020/05/01/
 *   T2  - Full journal title
 *   VL  - 12
 *   SP  - 100
 *   EP  - 110
 *   ER  -
 *
 * Wrapped values continue on the following line (EndNote indents them by six
 * spaces); a line that does not start with a known tag belongs to the field
 * above it. Repeated tags stay separate values (`AU`, `KW`, `SN`).
 */
export class RisParser {
    /** `TI  - value`, `TY - JOUR`, `A1  - value` — tags are one or two characters. */
    private static TAG_LINE = /^([A-Z][A-Z0-9])[ \t]{0,2}-[ \t]?(.*)$/;

    /**
     * Tags this parser understands. A tag-shaped line whose tag is not in this
     * set is a wrapped value instead, so a continuation line like "XY  - ..."
     * cannot invent a field.
     */
    private static TAGS = new Set((
        'TY A1 A2 A3 A4 AB AD AN AU AV BT C1 C2 C3 C4 C5 C6 C7 C8 CA CN CP ' +
        'CT CY DA DB DO DP ED EP ET ID IS J1 J2 JA JF JO JT KW L1 L2 L3 L4 LA ' +
        'LB LK M1 M2 M3 N1 N2 NV OP PB PP PY RI RN RP SE SN SP ST TA TI T1 ' +
        'T2 T3 TT U1 U2 U3 UR VL VO Y1 Y2 ER'
    ).split(' '));

    /** Parse a raw RIS export (possibly containing many records). */
    static parse(text: string): NewLiteratureInput[] {
        return RisParser.readRecords(text).map(fields => RisParser.toLiterature(fields));
    }

    // ── Private ─────────────────────────────────────────────────

    /**
     * Split the export into records and read each into `tag → values`.
     *
     * `ER` normally ends a record, but exporters occasionally drop it, so a
     * new `TY` starts a fresh record as well.
     */
    private static readRecords(text: string): Map<string, string[]>[] {
        const normalized = text.replace(/\uFEFF/g, '').replace(/\r\n?/g, '\n');
        const records: Map<string, string[]>[] = [];
        let current: Map<string, string[]> | null = null;
        let lastTag = '';

        for (const rawLine of normalized.split('\n')) {
            const line = rawLine.trim();
            if (!line) continue;

            const match = line.match(RisParser.TAG_LINE);
            const tag = match && RisParser.TAGS.has(match[1]) ? match[1] : '';

            if (!tag || !match) {
                // Wrapped value — belongs to the field it follows.
                if (current && lastTag) {
                    const values = current.get(lastTag);
                    if (values && values.length > 0) {
                        values[values.length - 1] =
                            `${values[values.length - 1]} ${line}`.trim();
                    }
                }
                continue;
            }

            if (tag === 'TY' && current) {
                // Previous record ended without `ER  -`.
                current = null;
            }

            if (!current) {
                current = new Map<string, string[]>();
                records.push(current);
            }

            const value = match[2].trim();
            const values = current.get(tag) ?? [];
            values.push(value);
            current.set(tag, values);

            if (tag === 'ER') {
                current = null;
                lastTag = '';
            } else {
                lastTag = tag;
            }
        }

        return records;
    }

    /** First non-empty value among `tags`, whitespace-collapsed. */
    private static scalar(fields: Map<string, string[]>, ...tags: string[]): string {
        for (const tag of tags) {
            for (const value of fields.get(tag) ?? []) {
                const clean = value.replace(/\s+/g, ' ').trim();
                if (clean) return clean;
            }
        }
        return '';
    }

    /** Every value among `tags`, split on `;` and cleaned. */
    private static list(fields: Map<string, string[]>, ...tags: string[]): string[] {
        const out: string[] = [];
        for (const tag of tags) {
            for (const value of fields.get(tag) ?? []) {
                for (const part of value.split(';')) {
                    const clean = part.replace(/\s+/g, ' ').trim();
                    if (clean) out.push(clean);
                }
            }
        }
        return out;
    }

    private static toLiterature(fields: Map<string, string[]>): NewLiteratureInput {
        const scalar = (...tags: string[]): string => RisParser.scalar(fields, ...tags);

        const journalFull = scalar('T2', 'JO', 'JF', 'JT');
        const journal = scalar('JA', 'J2', 'JI', 'TA') || journalFull;

        // `PB` is the publisher on journal records and the awarding
        // institution on theses/reports; only the latter is an institution.
        const type = scalar('TY').toUpperCase();
        const institution = type === 'THES' || type === 'RPRT' ? scalar('PB') : '';

        const startPage = scalar('SP');
        const endPage = scalar('EP');
        const pages = !startPage || endPage === startPage
            ? startPage
            : (endPage ? `${startPage}-${endPage}` : startPage);

        const keywords = [...new Set(
            RisParser.list(fields, 'KW').map(keyword => keyword.replace(/\.$/, '').trim())
        )].filter(keyword => keyword.length > 0);

        const authors = RisParser.list(fields, 'AU');
        const fallbackAuthors = authors.length > 0
            ? authors
            : RisParser.list(fields, 'A1', 'A2');

        const doi = scalar('DO');

        return {
            title: scalar('TI', 'T1', 'BT'),
            authors: fallbackAuthors,
            year: RisParser.readYear(scalar('PY', 'Y1', 'DA')),
            journal,
            journalFull,
            volume: scalar('VL', 'VO'),
            issue: scalar('IS'),
            pages,
            doi: doi || null,
            pmid: null,
            institution,
            issn: scalar('SN'),
            abstract: scalar('AB', 'N2'),
            keywords,
            pubtype: [],
            url: scalar('UR'),
            fund: '',
        };
    }

    private static readYear(raw: string): number | null {
        const match = raw.match(/\b(1[89]\d{2}|20\d{2})\b/);
        return match ? parseInt(match[1], 10) : null;
    }
}
