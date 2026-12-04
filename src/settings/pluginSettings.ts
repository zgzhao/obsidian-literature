import { PluginSettingTab, Setting } from 'obsidian';
import { PluginSettings, DEFAULT_PLUGIN_SETTINGS } from '../types';
import { t as translate } from '../lang';

export class LiteratureSettingsTab extends PluginSettingTab {
    plugin: any;
    t: (key: string) => string;

    constructor(app: any, plugin: any) {
        super(app, plugin);
        this.plugin = plugin;
        this.t = (key: string) => translate(this.app, key);
    }

    display() {
        const { containerEl } = this;
        containerEl.empty();

        containerEl.createEl('h2', { text: this.t('pluginName') + ' ' + this.t('settings') });

        containerEl.createEl('h3', { text: this.t('pubmedApiKeySetting') });

        new Setting(containerEl)
            .setName(this.t('pubmedApiKeySetting'))
            .setDesc(this.t('pubmedApiKeyDesc') + ' https://www.ncbi.nlm.nih.gov/account/settings/')
            .addText((text) => text
                .setPlaceholder('your-api-key')
                .setValue(this.plugin.settings.pubmedApiKey || '')
                .onChange(async (value: string) => {
                    this.plugin.settings.pubmedApiKey = value.trim();
                    await this.plugin.saveSettings();
                }));

        containerEl.createEl('p', {
            text: this.t('openSettingsDesc'),
            cls: 'literature-settings-no-templates',
        });
    }
}

export const createDefaultPluginSettings = (): PluginSettings => {
    return { ...DEFAULT_PLUGIN_SETTINGS };
};
