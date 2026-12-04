import { LiteratureEntry } from '../types';

const CROSSREF_URL = 'https://api.crossref.org/works/{doi}/references';
const TIMEOUT_MS = 10000;
const CONCURRENCY = 5;

/** Cache: lowercase DOI -> referenced DOIs (null = known failure) */
const cache = new Map<string, string[] | null>();

/**
 * Fetch the list of DOIs referenced by a paper via Crossref.
 * Returns null on failure (network error, timeout, non-OK response, missing DOI).
 */
async function fetchReferences(doi: string): Promise<string[] | null> {
    const key = doi.toLowerCase();
    if (cache.has(key)) return cache.get(key)!;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const url = CROSSREF_URL.replace('{doi}', encodeURIComponent(doi));
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) {
            cache.set(key, null);
            return null;
        }
        const data = await res.json();
        const refs: string[] = (data?.message?.reference || [])
            .map((r: any) => r?.DOI)
            .filter((d: string | undefined): d is string => typeof d === 'string' && d.length > 0);
        cache.set(key, refs);
        return refs;
    } catch {
        cache.set(key, null);
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Query Crossref references for all entries with a DOI, with limited concurrency.
 * Returns a map: entry id -> set of referenced DOIs (only for successful queries).
 */
export async function queryReferenceDois(app: any, entries: LiteratureEntry[]): Promise<Map<string, Set<string>>> {
    const result = new Map<string, Set<string>>();
    const targets = entries.filter(e => e.doi && e.doi.trim());
    if (targets.length === 0) return result;

    let index = 0;
    async function worker(): Promise<void> {
        while (index < targets.length) {
            const entry = targets[index++];
            const refs = await fetchReferences(entry.doi!.trim());
            if (refs) {
                // 查询成功即入 map（即使引用列表为空，如图书），下游据此区分"全部成功"与"全部失败"
                result.set(entry.id, new Set(refs));
            }
        }
    }

    const workerCount = Math.min(CONCURRENCY, targets.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return result;
}
