import { NewLiteratureInput } from '../types';

/**
 * Parser for CNKI's own export format (知网「导出参考文献」的 CNKI 格式).
 *
 * Shape of one record — CRLF line endings, records separated by a blank line:
 *
 *   SrcDatabase-来源库: 期刊
 *   Title-题名: ...
 *   Author-作者:张三;李四
 *   Organ-单位: A;B
 *   Source-文献来源: ...
 *   Keyword-关键词: a;b;c
 *   Summary-摘要: ...
 *   PubTime-发表时间: 2026-09-15
 *   Year-年: 2026
 *   Volume-卷: 62
 *   Period-期: 9
 *   PageCount-页码: 62-72
 *   ISSN-国际标准刊号: 1001-7488
 *   URL-网址: https://...
 *   DOI-DOI: 10.xxxx/yyyy
 *
 * Mapping is driven by the English key before the `-`: the Chinese text after
 * it is a display label only, and field order varies between records (Year /
 * Volume / Period / DOI can be missing entirely).
 */
export class CnkiParser {
    /**
     * The English field keys CNKI emits. A label-shaped line whose key is not
     * in this set counts as a wrapped value instead: continuation lines can
     * legitimately start with `Word-...:` (e.g. "COVID-19疫情: ...").
     */
    private static FIELD_KEYS = new Set([
        'srcdatabase', 'title', 'author', 'organ', 'source', 'keyword',
        'summary', 'pubtime', 'firstduty', 'fund', 'year', 'volume',
        'period', 'pagecount', 'clc', 'issn', 'url', 'doi',
    ]);

    /** One field line: `Title-题名: 值`, `Author-作者:值`, or a bare `DOI: 值`. */
    private static FIELD_LINE = /^([A-Za-z][A-Za-z0-9]*)\s*(?:-[^:\n]*?)?\s*[:：][ \t]?(.*)$/;

    /** A block that starts a new record rather than continuing the previous one. */
    private static RECORD_START = /^(?:SrcDatabase|Title)\s*-/m;

    /** Parse a raw CNKI export (possibly containing many records). */
    static parse(text: string): NewLiteratureInput[] {
        return CnkiParser.splitRecords(text)
            .map(block => CnkiParser.toLiterature(CnkiParser.readFields(block)));
    }

    // ── Private ─────────────────────────────────────────────────

    /**
     * Split the export into one string per record.
     *
     * Records are separated by a blank line, but CNKI also emits bare BOM
     * characters on their own line in the middle of a record — once the BOMs
     * are stripped those become blank lines too, so fragments left without a
     * record-start label are folded back into the record they came from.
     */
    private static splitRecords(text: string): string[] {
        const normalized = text.replace(/\uFEFF/g, '').replace(/\r\n?/g, '\n');
        const records: string[] = [];

        for (const block of normalized.split(/\n[ \t]*\n/)) {
            if (!block.trim()) continue;
            if (records.length === 0 || CnkiParser.RECORD_START.test(block)) {
                records.push(block);
            } else {
                records[records.length - 1] += '\n' + block;
            }
        }

        return records;
    }

    /** Read one record block into `key → value`, joining wrapped lines. */
    private static readFields(block: string): Map<string, string> {
        const fields = new Map<string, string>();
        let lastKey = '';

        for (const rawLine of block.split('\n')) {
            const line = rawLine.trim();
            if (!line) continue;

            const match = line.match(CnkiParser.FIELD_LINE);
            const key = match && CnkiParser.FIELD_KEYS.has(match[1].toLowerCase())
                ? match[1].toLowerCase()
                : '';

            if (!key || !match) {
                // Wrapped value — belongs to the field it follows (e.g. Fund).
                if (lastKey) {
                    fields.set(lastKey, `${fields.get(lastKey) ?? ''} ${line}`.trim());
                }
                continue;
            }

            const value = match[2].trim();
            fields.set(key, fields.has(key) ? `${fields.get(key)} ${value}` : value);
            lastKey = key;
        }

        return fields;
    }

    private static toLiterature(fields: Map<string, string>): NewLiteratureInput {
        const value = (key: string): string => (fields.get(key) ?? '').trim();
        const list = (key: string): string[] => value(key)
            .split(';')
            .map(part => part.trim())
            .filter(part => part.length > 0);

        const journal = value('source');

        return {
            title: value('title'),
            authors: list('author'),
            // `Year-年` is absent on some records; `PubTime-发表时间`
            // ("2026-09-15" or "2026-07-06 08:11") always carries one.
            year: CnkiParser.readYear(value('year') || value('pubtime')),
            journal,
            journalFull: journal,
            volume: value('volume'),
            issue: value('period'),
            pages: value('pagecount'),
            doi: value('doi') || null,
            pmid: null,
            institution: value('organ'),
            issn: value('issn'),
            abstract: value('summary'),
            keywords: list('keyword'),
            pubtype: [],
            // CNKI separates funding programmes with ";;" and leaves a
            // trailing separator behind.
            fund: value('fund').replace(/;{2,}/g, ';').replace(/;\s*$/, ''),
            url: value('url'),
        };
    }

    private static readYear(raw: string): number | null {
        const match = raw.match(/\b(1[89]\d{2}|20\d{2})\b/);
        return match ? parseInt(match[1], 10) : null;
    }
}
