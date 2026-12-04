import { BibtexRawEntry, NewLiteratureInput } from '../types';

export class BibtexParser {
    static parse(content: string): BibtexRawEntry[] {
        const entries: BibtexRawEntry[] = [];

        const entryStartRegex = /@(\w+)\s*\{([^,]+),/g;
        let match;

        while ((match = entryStartRegex.exec(content)) !== null) {
            const type = match[1];
            const key = match[2].trim();

            let pos = match.index + match[0].length;
            let braceCount = 1;
            while (pos < content.length && braceCount > 0) {
                const ch = content[pos];
                if (ch === '{') braceCount++;
                else if (ch === '}') braceCount--;
                pos++;
            }
            const body = content.substring(match.index + match[0].length, pos - 1);

            const entry: Partial<BibtexRawEntry> = { type, key };

            const fieldStartRegex = /(\w+)\s*=\s*/g;
            let fieldMatch;
            while ((fieldMatch = fieldStartRegex.exec(body)) !== null) {
                const fieldName = fieldMatch[1].toLowerCase() as keyof Omit<BibtexRawEntry, 'type' | 'key'>;
                const valueStart = fieldMatch.index + fieldMatch[0].length;
                if (valueStart >= body.length) break;

                const quote = body[valueStart];
                let rawValue: string;

                if (quote === '{') {
                    let bCount = 1;
                    let vPos = valueStart + 1;
                    while (vPos < body.length && bCount > 0) {
                        const ch = body[vPos];
                        if (ch === '{') bCount++;
                        else if (ch === '}') bCount--;
                        vPos++;
                    }
                    rawValue = body.substring(valueStart + 1, vPos - 1);
                } else {
                    const endQuote = body.indexOf(quote, valueStart + 1);
                    if (endQuote === -1) continue;
                    rawValue = body.substring(valueStart + 1, endQuote);
                }

                let fieldValue: string | string[] = rawValue.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();

                if (fieldName === 'author') {
                    let authors = fieldValue
                        .split(/\s+and\s+/i)
                        .map((s: string) => s.trim())
                        .filter((s: string) => s);
                    if (authors.length <= 1) {
                        authors = fieldValue
                            .split(';')
                            .map((s: string) => s.trim())
                            .filter((s: string) => s);
                    }
                    fieldValue = authors;
                } else if (fieldName === 'keywords') {
                    fieldValue = fieldValue
                        .split(/[;\n]/)
                        .map((s: string) => s.trim())
                        .filter((s: string) => s);
                }

                (entry as Record<string, string | string[]>)[fieldName] = fieldValue;
            }

            entries.push(entry as BibtexRawEntry);
        }

        return entries;
    }

    static toLiterature(entry: BibtexRawEntry): NewLiteratureInput {
        return {
            title: typeof entry.title === 'string' ? entry.title.trim() : '',
            authors: Array.isArray(entry.author) ? entry.author.filter((a: any) => typeof a === 'string') : [],
            year: entry.year === null || entry.year === undefined ? null : (typeof entry.year === 'number' ? entry.year : parseInt(entry.year, 10) || null),
            journal: typeof entry.journal === 'string' ? entry.journal.trim() : (typeof entry.journaltitle === 'string' ? entry.journaltitle.trim() : ''),
            journalFull: typeof entry.journal === 'string' ? entry.journal.trim() : (typeof entry.journaltitle === 'string' ? entry.journaltitle.trim() : ''),
            volume: typeof entry.volume === 'string' ? entry.volume.trim() : '',
            issue: typeof entry.number === 'string' ? entry.number.trim() : '',
            pages: typeof entry.pages === 'string' ? entry.pages.trim() : '',
            doi: typeof entry.doi === 'string' && entry.doi.trim() ? entry.doi.trim() : null,
            pmid: typeof entry.pmid === 'string' && entry.pmid.trim() ? entry.pmid.trim() : null,
            institution: typeof entry.institution === 'string' ? entry.institution.trim() : '',
            issn: typeof entry.issn === 'string' ? entry.issn.trim() : '',
            abstract: typeof entry.abstract === 'string' ? entry.abstract.trim() : '',
            keywords: Array.isArray(entry.keywords) ? entry.keywords.filter((k: any) => typeof k === 'string') : [],
            pubtype: [],
            url: typeof entry.url === 'string' ? entry.url.trim() : '',
            fund: '',
        };
    }
}
