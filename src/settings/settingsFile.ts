import { LiteratureSettings, PluginSettings, CitationSettings, DEFAULT_PLUGIN_SETTINGS, DEFAULT_CITATION_SETTINGS } from '../types';

/** Keys stored in config/settings.json: PluginSettings minus pubmedApiKey, plus CitationSettings. */
export const SETTINGS_KEYS: (keyof PluginSettings | keyof CitationSettings)[] = [
    // PluginSettings (pubmedApiKey stays in plugin data.json)
    'listFontSize', 'detailFontSize', 'defaultTemplate', 'templates', 'rgPath',
    'ollamaEndpoint', 'ollamaModel', 'ollamaAvailableModels', 'ocrModel',
    // CitationSettings
    'citeOneAuthor', 'citeTwoAuthors', 'citeManyAuthors', 'authorFormat',
    'etAlToken', 'bracketLeft', 'bracketRight', 'biblioTemplate', 'biblioPreset',
    'biblioSort', 'biblioNumbering', 'biblioAuthorSeparator', 'biblioLastAuthorConnector',
    'biblioMaxAuthors',
];

const DEFAULT_SETTINGS: LiteratureSettings = {
    ...DEFAULT_PLUGIN_SETTINGS,
    ...DEFAULT_CITATION_SETTINGS,
} as LiteratureSettings;

/**
 * Persists non-layout, non-API-key settings to config/settings.json.
 * Mirrors LayoutSettingsManager: whitelist keys only, vault-relative path.
 */
export class SettingsFileStore {
    private settings: LiteratureSettings;
    private filePath: string | null = null;
    private app: any | null = null;

    constructor() {
        this.settings = { ...DEFAULT_SETTINGS };
    }

    init(app: any, filePath: string): void {
        this.app = app;
        this.filePath = filePath;
    }

    private getRelativePath(): string | null {
        if (!this.filePath || !this.app) return null;
        const rootPath = this.app.vault.getRoot().path;
        let relativePath = this.filePath;
        if (relativePath.startsWith(rootPath)) {
            relativePath = relativePath.substring(rootPath.length);
            if (relativePath.startsWith('/')) {
                relativePath = relativePath.substring(1);
            }
        }
        return relativePath;
    }

    /** Load config/settings.json merged over defaults. exists = the file is present. */
    async load(): Promise<{ settings: LiteratureSettings; exists: boolean }> {
        let exists = false;
        try {
            const relativePath = this.getRelativePath();
            if (relativePath && await this.app?.vault.adapter.exists(relativePath)) {
                exists = true;
                const content = await this.app.vault.adapter.read(relativePath);
                const parsed = JSON.parse(content);
                this.settings = Object.assign({}, DEFAULT_SETTINGS, parsed);
            }
        } catch (e) {
            console.error('Failed to load settings file:', e);
        }
        return { settings: { ...this.settings }, exists };
    }

    /** Save only whitelist keys to config/settings.json. */
    async save(settings: LiteratureSettings): Promise<void> {
        try {
            const relativePath = this.getRelativePath();
            if (!relativePath || !this.app) return;
            const dir = relativePath.substring(0, relativePath.lastIndexOf('/'));
            if (!(await this.app.vault.adapter.exists(dir))) {
                await this.app.vault.createFolder(dir);
            }
            const saveObj: Record<string, any> = {};
            for (const key of SETTINGS_KEYS) {
                saveObj[key] = (settings as any)[key];
            }
            await this.app.vault.adapter.write(relativePath, JSON.stringify(saveObj, null, 2));
        } catch (e) {
            console.error('Failed to save settings file:', e);
        }
    }
}

export const settingsFile = new SettingsFileStore();
