import { NewLiteratureInput } from '../types';
import { BibtexParser } from './BibtexParser';
import { CnkiParser } from './CnkiParser';
import { RisParser } from './RisParser';
import { MedlineParser } from './MedlineParser';
import { PubMedParser } from './PubMedParser';

export type ImportFormat = 'bibtex' | 'cnki' | 'ris' | 'medline';

/**
 * Entry point for literature-file import: picks the parser a file needs and
 * returns literature ready for storage, so callers only ever handle
 * NewLiteratureInput.
 *
 * Detection is content-based rather than extension-based, so renamed files
 * still import correctly. The CNKI test is anchored on CNKI's own field
 * labels, which a BibTeX file never produces; MEDLINE (PubMed plain text) is
 * recognised by a line-initial `PMID- <digits>` header plus another tagged
 * line; RIS is recognised by a line-initial `TY` tag plus at least one other
 * line-initial tag; anything else falls back to BibTeX, preserving the
 * plugin's original import behaviour.
 */
export class ImportParser {
    private static CNKI_FIELD_LINE =
        /^(?:SrcDatabase|Title|Author|Source|Keyword|Summary|PubTime|Organ)-[^:\n]*[:：]/m;

    /** MEDLINE record header — `PMID- 12345` at the start of a line. */
    private static MEDLINE_HEADER = /^PMID[ \t]*- \d+/m;

    /** Another line-initial MEDLINE tag, so a stray `PMID- ` line is not enough. */
    private static MEDLINE_FIELD = /^(?:TI|FAU|AU|DP|AB|TA|JT|PT|LID|AID|VI|PG|IS)[ \t]*- \S/m;

    /** RIS record header — `TY` must start the line. */
    private static RIS_HEADER = /^TY[ \t]{0,2}-/m;

    /** A second line-initial RIS tag, so a stray `TY  - ` is not enough. */
    private static RIS_FIELD = /^(?:AU|A1|A2|TI|T1|PY|ER)[ \t]{0,2}-/m;

    static detect(content: string): ImportFormat {
        if (ImportParser.CNKI_FIELD_LINE.test(content)) return 'cnki';
        if (ImportParser.MEDLINE_HEADER.test(content) && ImportParser.MEDLINE_FIELD.test(content)) {
            return 'medline';
        }
        if (ImportParser.RIS_HEADER.test(content) && ImportParser.RIS_FIELD.test(content)) {
            return 'ris';
        }
        return 'bibtex';
    }

    static parse(content: string): { format: ImportFormat; literatures: NewLiteratureInput[] } {
        const format = ImportParser.detect(content);

        if (format === 'cnki') {
            return { format, literatures: CnkiParser.parse(content) };
        }

        if (format === 'ris') {
            return { format, literatures: RisParser.parse(content) };
        }

        if (format === 'medline') {
            return {
                format,
                literatures: MedlineParser.parse(content).map(result => PubMedParser.toLiteratureInput(result)),
            };
        }

        return {
            format,
            literatures: BibtexParser.parse(content).map(entry => BibtexParser.toLiterature(entry)),
        };
    }
}
