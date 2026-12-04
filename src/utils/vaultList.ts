/**
 * Read the list of vaults registered in Obsidian's own `obsidian.json`.
 *
 * Obsidian exposes no public "vault switcher" API to plugins (`app.vault` is
 * bound to the current vault), so the export picker offers the vaults the app
 * itself remembers and, as a fallback, an arbitrary directory.
 *
 * Pure functions with injected fs, so parsing and path normalisation can be
 * tested without a running app.
 */

export interface VaultInfo {
    name: string;
    path: string;
}

export interface VaultListFs {
    existsSync(path: string): boolean;
    readFileSync(path: string): string;
}

/** Last path segment, tolerating both separators and trailing slashes. */
export function baseNameFromPath(path: string): string {
    const cleaned = path.replace(/[\\/]+$/, '');
    const index = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
    return index >= 0 ? cleaned.slice(index + 1) : cleaned;
}

/**
 * Parse `obsidian.json` into vault entries.
 *
 * Shape (Obsidian's own file): `{ "vaults": { "<id>": { "path": "…", … } } }`.
 * Anything unexpected yields an empty list rather than throwing — a corrupt
 * or future-format file must not break the export flow.
 */
export function parseObsidianVaults(raw: string): VaultInfo[] {
    let parsed: any;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return [];
    }

    const vaults = parsed?.vaults;
    if (!vaults || typeof vaults !== 'object') return [];

    const seen = new Set<string>();
    const out: VaultInfo[] = [];
    for (const key of Object.keys(vaults)) {
        const value = (vaults as Record<string, any>)[key];
        const rawPath = value?.path;
        if (typeof rawPath !== 'string' || !rawPath.trim()) continue;

        const normalized = rawPath.replace(/[\\/]+$/, '');
        const key2 = normalizeVaultPath(normalized);
        if (seen.has(key2)) continue;
        seen.add(key2);

        out.push({ name: baseNameFromPath(normalized) || normalized, path: normalized });
    }
    return out;
}

/**
 * First candidate file that exists and parses to a non-empty vault list.
 * A missing/empty/corrupt file falls through to the next candidate.
 */
export function listVaultsFromCandidates(
    candidateFiles: string[],
    fs: VaultListFs,
    opts: { requireExisting?: boolean } = {},
): VaultInfo[] {
    for (const file of candidateFiles) {
        try {
            if (!fs.existsSync(file)) continue;
            const list = parseObsidianVaults(fs.readFileSync(file));
            if (list.length === 0) continue;
            const usable = opts.requireExisting === false
                ? list
                : list.filter(v => {
                    try {
                        return fs.existsSync(v.path);
                    } catch {
                        return false;
                    }
                });
            if (usable.length > 0) return usable;
        } catch {
            // Unreadable candidate — try the next one.
        }
    }
    return [];
}

/**
 * Canonical form for path comparison: forward slashes, no trailing slash,
 * and lower-cased Windows drive paths (case-insensitive there; POSIX paths
 * stay case-sensitive).
 */
export function normalizeVaultPath(path: string): string {
    let out = (path || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
    if (/^[a-zA-Z]:\//.test(out)) out = out.toLowerCase();
    return out;
}

/** True when both paths point at the same vault/directory. */
export function isSameVaultPath(a: string, b: string): boolean {
    const left = normalizeVaultPath(a);
    const right = normalizeVaultPath(b);
    return left.length > 0 && left === right;
}
