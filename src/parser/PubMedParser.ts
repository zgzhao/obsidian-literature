import { NewLiteratureInput } from '../types';

export interface PubMedResultRaw {
    pmid: string;
    title: string;
    authors: string[];
    year: number | null;
    journal: string;
    journalFull: string;
    volume: string;
    issue: string;
    pages: string;
    doi: string | null;
    issn: string;
    institution: string;
    abstract?: string;
    keywords?: string[];
    pubtype?: string[];
}

export interface EsearchHistoryResult {
    count: number;
    webEnv: string;
    queryKey: string;
    pmidList: string[];
}

export class PubMedParser {
    /** Extract PMID list from esearch JSON response */
    static parseSearchResponse(json: any): string[] {
        try {
            const idList = json?.esearchresult?.idlist;
            if (!Array.isArray(idList)) {
                console.warn('[PubMed] Unexpected esearch response structure', json);
                return [];
            }
            return idList.map((id: any) => String(id));
        } catch (e) {
            console.error('[PubMed] Failed to parse search response:', e);
            return [];
        }
    }

    /** Parse esearch JSON response with usehistory=y into structured result */
    static parseSearchResponseWithHistory(json: any): EsearchHistoryResult {
        const er = json?.esearchresult;
        const count = parseInt(String(er?.count ?? '0'), 10);
        const webEnv = String(er?.webenv ?? '');
        const queryKey = String(er?.querykey ?? '');
        const idList: string[] = Array.isArray(er?.idlist)
            ? er.idlist.map((id: any) => String(id))
            : [];
        return { count, webEnv, queryKey, pmidList: idList };
    }

    /** Parse esummary JSON response into an array of PubMedResultRaw */
    static parseSummaryResponse(json: any): PubMedResultRaw[] {
        const results: PubMedResultRaw[] = [];
        try {
            const uids = json?.result?.uids;
            if (!Array.isArray(uids)) {
                console.warn('[PubMed] Unexpected esummary response structure', json);
                return [];
            }

            for (const uid of uids) {
                try {
                    const item = json.result[String(uid)];
                    if (!item) continue;

                    // Extract authors
                    const authors: string[] = [];
                    if (Array.isArray(item.authors)) {
                        for (const author of item.authors) {
                            if (typeof author.name === 'string' && author.name.trim()) {
                                authors.push(author.name.trim());
                            }
                        }
                    }

                    // Extract year from pubdate
                    const pubdate: string = item.pubdate || item.epubdate || '';
                    const yearMatch = pubdate.match(/\b(\d{4})\b/);
                    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;

                    // Extract DOI from elocationid
                    let doi: string | null = null;
                    const elocationid: string = item.elocationid || '';
                    const doiMatch = elocationid.match(/doi:\s*(10\.[\d.]+\/\S+)/i);
                    if (doiMatch) {
                        doi = doiMatch[1].replace(/\.$/, '');
                    } else if (typeof item.doi === 'string' && item.doi.trim()) {
                        doi = item.doi.trim();
                    }

                    results.push({
                        pmid: String(item.pmid || item.uid || ''),
                        title: typeof item.title === 'string' ? item.title.trim() : 'Untitled',
                        authors,
                        year,
                        journal: typeof item.source === 'string' ? item.source.trim() : '',
                        journalFull: '',
                        volume: typeof item.volume === 'string' ? item.volume.trim() : '',
                        issue: typeof item.issue === 'string' ? item.issue.trim() : '',
                        pages: typeof item.pages === 'string' ? item.pages.trim() : '',
                        doi,
                        issn: typeof item.issn === 'string' ? item.issn.trim() : '',
                        institution: '',
                        pubtype: [],
                    });
                } catch (e) {
                    console.error(`[PubMed] Failed to parse item uid=${uid}:`, e);
                }
            }
        } catch (e) {
            console.error('[PubMed] Failed to parse summary response:', e);
        }
        return results;
    }

    /**
     * Filter out grant/funding types from PubMed PublicationType values.
     * PubMed mixes funding information (MeSH Category V terms like
     * "Research Support, N.I.H., Extramural") into the PT field; these are
     * not publication types and are dropped.
     */
    static cleanPubTypes(pubtypes: string[]): string[] {
        const FUNDING_PATTERNS: RegExp[] = [
            /^Research Support/,   // Research Support, N.I.H. / Non-U.S. Gov't / ...
            /^U\.S\. Gov't/,       // legacy grant types without the prefix (pre-2007 data)
            /^Support of Research/,
        ];
        return pubtypes.filter((t) =>
            !FUNDING_PATTERNS.some((pattern) => pattern.test(t))
        );
    }

    /**
     * Whether a parsed record is meaningful enough to import. Records missing
     * required fields (title, journal), records with no real author (placeholder
     * "Unknown"), or records that cannot produce a stable ID (no year, and no
     * doi/pmid/pages — generateId() would fall back to a random suffix) are
     * rejected.
     */
    static isValidResult(raw: PubMedResultRaw): boolean {
        // Title required (esummary fallback 'Untitled' means missing)
        if (!raw.title || raw.title === 'Untitled') return false;
        // Journal required
        if (!raw.journal) return false;
        // Authors required, and no placeholder "Unknown"
        if (raw.authors.length === 0) return false;
        if (raw.authors.some((a) => !a || a.toLowerCase() === 'unknown')) return false;
        // Stable ID must be generatable: a year, plus at least one of
        // doi/pmid/pages as the suffix source
        if (!raw.year) return false;
        if (!raw.doi && !raw.pmid && !raw.pages) return false;
        return true;
    }

    /** Convert PubMedResultRaw to NewLiteratureInput for storage.addLiterature() */
    static toLiteratureInput(raw: PubMedResultRaw): NewLiteratureInput {
        return {
            title: raw.title,
            authors: raw.authors,
            year: raw.year,
            journal: raw.journal,
            journalFull: raw.journalFull || '',
            volume: raw.volume,
            issue: raw.issue,
            pages: raw.pages,
            doi: raw.doi,
            pmid: raw.pmid || null,
            institution: raw.institution || '',
            issn: raw.issn || '',
            abstract: raw.abstract || '',
            keywords: raw.keywords || [],
            pubtype: raw.pubtype || [],
            url: '',
            fund: '',
        };
    }

    // ── efetch XML parser ──────────────────────────────────────

    /**
     * Parse NCBI efetch XML response into NewLiteratureInput[].
     * efetch returns full article data (abstract, keywords, DOI, full authors).
     */
    static parseEfetchXML(xmlStr: string): NewLiteratureInput[] {
        const results: NewLiteratureInput[] = [];
        try {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(xmlStr, 'text/xml');

            const articles = xmlDoc.getElementsByTagName('PubmedArticle');
            for (let i = 0; i < articles.length; i++) {
                try {
                    const article = articles[i];
                    // PMID from MedlineCitation
                    const pmid = PubMedParser._text(article, 'MedlineCitation > PMID') ||
                        PubMedParser._getArticleId(article, 'pubmed');

                    // Title
                    const title = PubMedParser._text(article, 'MedlineCitation > Article > ArticleTitle') || '';

                    // Authors & affiliation (institution)
                    const authors: string[] = [];
                    let institution = '';
                    const authorList = article.querySelector('MedlineCitation > Article > AuthorList');
                    if (authorList) {
                        const authorEls = authorList.querySelectorAll('Author');
                        authorEls.forEach((auth, idx) => {
                            const last = PubMedParser._text(auth, 'LastName');
                            const fore = PubMedParser._text(auth, 'ForeName') || PubMedParser._text(auth, 'FirstName') || '';
                            if (last) {
                                authors.push(fore ? `${last}, ${fore}` : last);
                            }
                            // Extract affiliation from the first author only
                            if (idx === 0) {
                                const affil = PubMedParser._text(auth, 'AffiliationInfo > Affiliation');
                                if (affil) {
                                    institution = affil;
                                }
                            }
                        });
                    }

                    // Year
                    let year: number | null = null;
                    const pubDateEl = article.querySelector('MedlineCitation > Article > Journal > JournalIssue > PubDate');
                    if (pubDateEl) {
                        const yearStr = PubMedParser._text(pubDateEl, 'Year');
                        if (yearStr) {
                            const m = yearStr.match(/\b(\d{4})\b/);
                            if (m) year = parseInt(m[1], 10);
                        }
                    }

                    // Journal (abbreviated) and full journal name
                    const journal = PubMedParser._text(article, 'MedlineCitation > Article > Journal > ISOAbbreviation')
                        || PubMedParser._text(article, 'MedlineCitation > Article > Journal > Title') || '';
                    const journalFull = PubMedParser._text(article, 'MedlineCitation > Article > Journal > Title') || '';

                    // ISSN
                    const issn = PubMedParser._text(article, 'MedlineCitation > Article > Journal > ISSN') || '';

                    // Volume, Issue, Pages
                    const volume = PubMedParser._text(article, 'MedlineCitation > Article > Journal > JournalIssue > Volume') || '';
                    const issue = PubMedParser._text(article, 'MedlineCitation > Article > Journal > JournalIssue > Issue') || '';
                    const pages = PubMedParser._text(article, 'MedlineCitation > Article > Pagination > MedlinePgn') || '';

                    // DOI
                    const doi = PubMedParser._getArticleId(article, 'doi');

                    // Abstract
                    const abstractParts: string[] = [];
                    const abstractEls = article.querySelectorAll('MedlineCitation > Article > Abstract > AbstractText');
                    if (abstractEls.length > 0) {
                        abstractEls.forEach((el) => {
                            const label = el.getAttribute('Label');
                            const text = el.textContent || '';
                            if (label && text) {
                                abstractParts.push(`${label}: ${text}`);
                            } else if (text) {
                                abstractParts.push(text);
                            }
                        });
                    }
                    const abstract = abstractParts.join('\n');

                    // Keywords
                    const keywords: string[] = [];
                    const keywordLists = article.querySelectorAll('MedlineCitation > KeywordList');
                    keywordLists.forEach((kl) => {
                        const kwEls = kl.querySelectorAll('Keyword');
                        kwEls.forEach((kw) => {
                            const k = (kw.textContent || '').trim();
                            if (k) keywords.push(k);
                        });
                    });

                    // Publication types (grant/funding types filtered out)
                    const pubtype: string[] = [];
                    const ptEls = article.querySelectorAll('PubmedData > PublicationTypeList > PublicationType');
                    ptEls.forEach((el) => {
                        const t = (el.textContent || '').trim();
                        if (t) pubtype.push(t);
                    });
                    const cleanedPubtype = PubMedParser.cleanPubTypes(pubtype);

                    results.push({
                        title,
                        authors,
                        year,
                        journal,
                        journalFull,
                        volume,
                        issue,
                        pages,
                        doi,
                        pmid: pmid || null,
                        institution,
                        issn,
                        abstract,
                        keywords: [...new Set(keywords)],
                        pubtype: cleanedPubtype,
                        url: '',
                        fund: '',
                    });
                } catch (e) {
                    console.error(`[PubMed] Failed to parse efetch article #${i}:`, e);
                }
            }
        } catch (e) {
            console.error('[PubMed] Failed to parse efetch XML:', e);
        }
        return results;
    }

    /** Helper: get text content of a child element via CSS selector */
    private static _text(parent: Element, selector: string): string {
        const el = parent.querySelector(selector);
        return el?.textContent?.trim() ?? '';
    }

    /** Helper: find ArticleId by IdType attribute */
    private static _getArticleId(article: Element, idType: string): string | null {
        const selector = `PubmedData > ArticleIdList > ArticleId[IdType="${idType}"]`;
        const el = article.querySelector(selector);
        const val = el?.textContent?.trim();
        return val || null;
    }
}
