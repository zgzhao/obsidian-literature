import { LayoutSettings, DEFAULT_LAYOUT_SETTINGS } from '../types';

export class LayoutSettingsManager {
    private settings: LayoutSettings;
    private filePath: string | null = null;
    private app: any | null = null;
    
    constructor() {
        this.settings = { ...DEFAULT_LAYOUT_SETTINGS };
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
    
    async load(): Promise<LayoutSettings> {
        try {
            const relativePath = this.getRelativePath();
            if (relativePath && await this.app?.vault.adapter.exists(relativePath)) {
                const content = await this.app.vault.adapter.read(relativePath);
                const parsed = JSON.parse(content);
                this.settings = Object.assign({}, DEFAULT_LAYOUT_SETTINGS, parsed);
                // Migrate legacy field: drop sidebarCollapsed if present, we use sidebarWidth now
                delete (this.settings as any).sidebarCollapsed;
            }
        } catch (e) {
            console.error('Failed to load layout settings:', e);
        }
        return { ...this.settings };
    }
    
    async save(): Promise<void> {
        try {
            const relativePath = this.getRelativePath();
            if (!relativePath || !this.app) return;
            const dir = relativePath.substring(0, relativePath.lastIndexOf('/'));
            if (!(await this.app.vault.adapter.exists(dir))) {
                await this.app.vault.createFolder(dir);
            }
            // Only save known LayoutSettings keys to prevent stale keys
            const saveObj: Record<string, any> = {};
            const keys: (keyof LayoutSettings)[] = ['sidebarWidth', 'tableHeight', 'miscPanelWidth', 'showRightPanel', 'columnWidths'];
            for (const key of keys) {
                saveObj[key] = this.settings[key];
            }
            await this.app.vault.adapter.write(relativePath, JSON.stringify(saveObj, null, 2));
        } catch (e) {
            console.error('Failed to save layout settings:', e);
        }
    }
    
    get(key: keyof LayoutSettings): any {
        return this.settings[key];
    }
    
    async set(key: keyof LayoutSettings, value: any): Promise<void> {
        (this.settings as any)[key] = value;
        await this.save();
    }
    
    getAll(): LayoutSettings {
        return { ...this.settings };
    }
    
    async update(settings: Partial<LayoutSettings>): Promise<void> {
        Object.assign(this.settings, settings);
        await this.save();
    }
    
    async mergeFromSettings(settings: { [key: string]: any }): Promise<void> {
        const layoutKeys: (keyof LayoutSettings)[] = ['sidebarWidth', 'tableHeight', 'miscPanelWidth', 'showRightPanel', 'columnWidths'];
        const layoutUpdates: Partial<LayoutSettings> = {};
        for (const key of layoutKeys) {
            if (key in settings) {
                layoutUpdates[key] = settings[key];
            }
        }
        await this.update(layoutUpdates);
    }
}

export const layoutSettings = new LayoutSettingsManager();
