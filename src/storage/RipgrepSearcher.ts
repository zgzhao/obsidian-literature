import { spawn } from 'child_process';
import { platform } from 'os';
import { isRegexKeyword, escapeLiteralKeyword, normalizeQueryBackslashes, normalizeRegexQuantifierSpaces } from '../utils/queryParser';

/**
 * Convert a search keyword into an rg pattern:
 * - regex keywords (`\w{3,10}`, `[a-z]+`, ...) are passed through as-is;
 * - plain keywords are escaped so rg matches them literally (`.`, `+`, ... stay literal);
 * - invalid regex patterns are escaped as well, so rg never silently drops a pattern.
 */
function toRgPattern(keyword: string): string {
    const normalized = normalizeRegexQuantifierSpaces(normalizeQueryBackslashes(keyword));
    if (isRegexKeyword(normalized)) {
        try {
            new RegExp(normalized);
            return normalized;
        } catch {
            // Invalid regex — fall through to literal escaping
        }
    }
    return escapeLiteralKeyword(normalized);
}

export class RipgrepSearcher {
    private rgPath: string | null = null;

    constructor(configuredPath?: string) {
        this.detectRgPath(configuredPath);
    }

    private detectRgPath(configuredPath?: string): void {
        if (configuredPath && configuredPath.trim()) {
            this.rgPath = configuredPath.trim();
            return;
        }

        this.rgPath = platform() === 'win32' ? 'rg.exe' : 'rg';
    }

    setRgPath(path: string): void {
        this.rgPath = path.trim() || null;
    }

    async isAvailable(): Promise<boolean> {
        if (!this.rgPath) {
            console.debug('[RipgrepSearcher] isAvailable: rgPath is null, returning false');
            return false;
        }

        const rg = this.rgPath;
        return new Promise((resolve) => {
            const process = spawn(rg, ['--version'], {
                stdio: ['ignore', 'ignore', 'ignore'] as const
            });

            process.on('close', (code: number) => {
                const available = code === 0;
                console.debug(`[RipgrepSearcher] isAvailable: rg="${rg}", exitCode=${code}, available=${available}`);
                resolve(available);
            });

            process.on('error', (err: Error) => {
                console.debug(`[RipgrepSearcher] isAvailable: rg="${rg}" error: ${err.message}`);
                resolve(false);
            });
        });
    }

    async searchFiles(keywords: string[], directory: string, options?: { caseInsensitive?: boolean; glob?: string }): Promise<string[]> {
        if (!this.rgPath || keywords.length === 0) {
            console.debug(`[RipgrepSearcher] searchFiles: skipped (rgPath=${this.rgPath}, keywords=${JSON.stringify(keywords)})`);
            return [];
        }

        const rg = this.rgPath;
        const args: string[] = [];
        for (const kw of keywords) {
            args.push('-e', toRgPattern(kw));
        }
        // Default to case-insensitive to match evaluateQuery's 'i' flag.
        // Callers may explicitly opt out with caseInsensitive: false.
        if (options?.caseInsensitive !== false) {
            args.push('-i');
        }
        // Default glob matches entry/note md files; callers may narrow it
        // (e.g. '*@notes*.md' / '*@ocr.md'). rg matches slash-free globs
        // against the basename, so these apply recursively.
        args.push('--glob=' + (options?.glob ?? '*.md'), '--files-with-matches', '--no-messages');
        console.debug(`[RipgrepSearcher] searchFiles: spawning rg ${args.join(' ')} in cwd="${directory}"`);

        return new Promise((resolve) => {
            const process = spawn(rg, args, {
                cwd: directory,
                stdio: ['ignore', 'pipe', 'pipe'] as const  // close stdin, capture stdout/stderr
            });

            let stdout = '';
            let stderr = '';
            process.stdout.on('data', (data: Buffer) => { stdout += data.toString(); });
            process.stderr.on('data', (data: Buffer) => { stderr += data.toString(); });

            const timeout = setTimeout(() => {
                console.warn(`[RipgrepSearcher] searchFiles: rg timed out (30s), killing process. stderr: "${stderr.trim()}"`);
                process.kill();
                resolve([]);
            }, 30000);

            process.on('close', (code: number | null) => {
                clearTimeout(timeout);
                const files = stdout.trim().split('\n').filter(f => f.trim());
                console.debug(`[RipgrepSearcher] searchFiles: rg exited code=${code}, matched ${files.length} files. stderr: "${stderr.trim()}"`);
                resolve(files);
            });

            process.on('error', (err: Error) => {
                clearTimeout(timeout);
                console.debug(`[RipgrepSearcher] searchFiles: rg error: ${err.message}. stderr: "${stderr.trim()}"`);
                resolve([]);
            });
        });
    }

    async searchWithContext(query: string, directory: string, maxResults: number = 50): Promise<{ file: string; line: number; content: string }[]> {
        if (!this.rgPath || !query.trim()) return [];

        const rg = this.rgPath;
        const args = [
            '-e',
            toRgPattern(query.trim()),
            '-i',
            '--glob=*.md',
            '--line-number',
            '--max-count=' + maxResults.toString(),
            '--no-messages'
        ];
        console.debug(`[RipgrepSearcher] searchWithContext: spawning rg ${args.join(' ')} in cwd="${directory}"`);

        return new Promise((resolve) => {
            const process = spawn(rg, args, {
                cwd: directory,
                stdio: ['ignore', 'pipe', 'pipe'] as const
            });

            let stdout = '';
            let stderr = '';
            process.stdout.on('data', (data: Buffer) => { stdout += data.toString(); });
            process.stderr.on('data', (data: Buffer) => { stderr += data.toString(); });

            const timeout = setTimeout(() => {
                console.warn(`[RipgrepSearcher] searchWithContext: rg timed out (30s), killing process. stderr: "${stderr.trim()}"`);
                process.kill();
                resolve([]);
            }, 30000);

            process.on('close', () => {
                clearTimeout(timeout);
                const results: { file: string; line: number; content: string }[] = [];
                const lines = stdout.trim().split('\n');

                for (const line of lines) {
                    const match = line.match(/^(.*?):(\d+):(.*)$/);
                    if (match) {
                        results.push({
                            file: match[1],
                            line: parseInt(match[2], 10),
                            content: match[3]
                        });
                    }
                }

                console.debug(`[RipgrepSearcher] searchWithContext: rg matched ${results.length} results. stderr: "${stderr.trim()}"`);
                resolve(results);
            });

            process.on('error', () => {
                clearTimeout(timeout);
                resolve([]);
            });
        });
    }
}