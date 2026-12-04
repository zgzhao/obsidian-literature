import esbuild from 'esbuild';
import process from 'process';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));

esbuild.build({
    entryPoints: ['src/main.ts'],
    bundle: true,
    external: ['obsidian', 'electron'],
    format: 'cjs',
    target: 'ES2020',
    outfile: 'main.js',
    platform: 'node',
    sourcemap: process.argv.includes('--production') ? false : 'inline',
    treeShaking: true,
    absWorkingDir: __dirname,
    loader: {
        '.ts': 'ts',
        '.tsx': 'tsx'
    }
}).catch(() => process.exit(1));
