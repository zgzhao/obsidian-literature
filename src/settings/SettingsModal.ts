import { Modal, Setting, Notice } from 'obsidian';
import { t as translate } from '../lang';
import { GroupModal } from '../modal/GroupModal';
import { TemplateEditModal } from '../modal/TemplateEditModal';
import { TemplateNameModal } from '../modal/TemplateNameModal';
import { fetchOllamaModels } from '../utils/ollama';
import { loadOllamaPrompts, saveOllamaPrompts, DEFAULT_OLLAMA_PROMPTS } from '../utils/ollamaPrompts';

/**
 * Central settings panel opened from the toolbar ⚙️ button.
 * Holds all settings except PubMed API key (kept in the Obsidian settings tab).
 * Storage is unchanged: reads/writes plugin.settings via plugin.saveSettings().
 */
export class SettingsModal extends Modal {
    private plugin: any;
    private onGroupChanged?: () => void;

    constructor(app: any, plugin: any, onGroupChanged?: () => void) {
        super(app);
        this.plugin = plugin;
        this.onGroupChanged = onGroupChanged;
    }

    onOpen() {
        this.renderSettings();
    }

    private renderSettings() {
        const { contentEl } = this;
        contentEl.empty();
        // Widen the modal panel itself (not contentEl) — a wider content
        // inside the default 560px modal caused a horizontal scrollbar with
        // the controls pushed out of view to the right.
        this.modalEl.addClass('literature-settings-modal');

        const plugin = this.plugin;
        const t = (key: string) => translate(this.app, key);

        contentEl.createEl('h2', { text: t('settings') });

        // ── 字号 ────────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('fontSizeDesc').replace('（10-24px）', '').replace('(10-24px)', '') + ' ' + t('settings') });

        new Setting(contentEl)
            .setName(t('listFontSize'))
            .setDesc(t('fontSizeDesc'))
            .addSlider((slider) => slider
                .setLimits(10, 24, 1)
                .setValue(plugin.settings.listFontSize)
                .setDynamicTooltip()
                .onChange(async (value: number) => {
                    plugin.settings.listFontSize = value;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('detailFontSize'))
            .setDesc(t('fontSizeDesc'))
            .addSlider((slider) => slider
                .setLimits(10, 24, 1)
                .setValue(plugin.settings.detailFontSize)
                .setDynamicTooltip()
                .onChange(async (value: number) => {
                    plugin.settings.detailFontSize = value;
                    await plugin.saveSettings();
                }));

        // ── 搜索 ────────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('searchSettings') });

        new Setting(contentEl)
            .setName(t('rgPath'))
            .setDesc(t('rgPathDesc'))
            .addText((text) => text
                .setPlaceholder('/usr/bin/rg')
                .setValue(plugin.settings.rgPath || '')
                .onChange(async (value: string) => {
                    plugin.settings.rgPath = value.trim();
                    await plugin.saveSettings();
                    plugin.storage.setRgPath(value.trim());
                }));

        // ── 笔记模板 ────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('noteTemplates') });

        const templates = plugin.settings.templates || [];
        if (templates.length > 0) {
            const templateList = contentEl.createDiv('literature-settings-template-list');

            templates.sort((a: any, b: any) => a.name.localeCompare(b.name)).forEach((template: any) => {
                const item = templateList.createDiv('literature-settings-template-item');

                const nameEl = item.createDiv('literature-settings-template-name');
                nameEl.textContent = template.name;

                if (template.isDefault) {
                    const defaultBadge = nameEl.createSpan('literature-settings-template-default');
                    defaultBadge.textContent = t('default');
                }

                const actions = item.createDiv('literature-settings-template-actions');

                if (!template.isDefault) {
                    const setDefaultBtn = actions.createEl('button', {
                        cls: 'literature-settings-template-btn literature-settings-template-btn-primary',
                        text: t('setAsDefault')
                    });
                    setDefaultBtn.addEventListener('click', async () => {
                        (plugin.settings.templates || []).forEach((t: any) => {
                            t.isDefault = false;
                        });
                        template.isDefault = true;
                        await plugin.saveSettings();
                        contentEl.empty();
                        this.renderSettings();
                        new Notice(t('defaultTemplateSet'));
                    });
                }

                const editBtn = actions.createEl('button', {
                    cls: 'literature-settings-template-btn',
                    text: t('edit')
                });
                editBtn.addEventListener('click', () => {
                    new TemplateEditModal(this.app, template.content, async (newContent: string) => {
                        template.content = newContent;
                        await plugin.saveSettings();
                        new Notice(t('templateSaved'));
                    }).open();
                });

                const deleteBtn = actions.createEl('button', {
                    cls: 'literature-settings-template-btn literature-settings-template-btn-danger',
                    text: t('delete')
                });
                deleteBtn.addEventListener('click', async () => {
                    if (confirm(t('deleteTemplateConfirm'))) {
                        plugin.settings.templates = templates.filter((t: any) => t.id !== template.id);
                        if (template.isDefault && plugin.settings.templates.length > 0) {
                            plugin.settings.templates[0].isDefault = true;
                        }
                        await plugin.saveSettings();
                        contentEl.empty();
                        this.renderSettings();
                        new Notice(t('templateDeleted'));
                    }
                });
            });
        } else {
            contentEl.createEl('p', { text: t('noTemplates'), cls: 'literature-settings-no-templates' });
        }

        new Setting(contentEl)
            .setName('')
            .setDesc(t('addTemplateDesc'))
            .addButton((btn) => btn
                .setButtonText(t('addTemplate'))
                .setCta()
                .onClick(() => {
                    const existingNames = (plugin.settings.templates || []).map((t: any) => t.name);
                    new TemplateNameModal(this.app, existingNames, async (name: string) => {
                        const defaultContent = `---
---

## Literature
- Title: {{title}}
- Authors: {{authors}}
- Year: {{year}}
- Journal: {{journal}}
- DOI: {{doi}}

## Summary

## Notes

## Key Points

## Questions
`;

                        const newTemplate: any = {
                            id: name.toLowerCase().replace(/\s+/g, '-'),
                            name,
                            content: defaultContent,
                            isDefault: (plugin.settings.templates || []).length === 0
                        };

                        plugin.settings.templates = [...(plugin.settings.templates || []), newTemplate];
                        await plugin.saveSettings();
                        contentEl.empty();
                        this.renderSettings();
                    }).open();
                }));

        // ── Ollama ──────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('ollamaSettings') });

        new Setting(contentEl)
            .setName(t('ollamaEndpoint'))
            .setDesc(t('ollamaEndpointDesc'))
            .addText((text) => text
                .setPlaceholder('http://localhost:11434')
                .setValue(plugin.settings.ollamaEndpoint || 'http://localhost:11434')
                .onChange(async (value: string) => {
                    plugin.settings.ollamaEndpoint = value.trim();
                    await plugin.saveSettings();
                }));

        let dropdownComp: any = null;
        const modelSetting = new Setting(contentEl)
            .setName(t('ollamaModel'))
            .setDesc(t('ollamaModelDesc'))
            .addDropdown((dropdown) => {
                dropdownComp = dropdown;
                const models = plugin.settings.ollamaAvailableModels || [];
                if (models.length > 0) {
                    for (const m of models) {
                        dropdown.addOption(m, m);
                    }
                } else {
                    dropdown.addOption('', t('ollamaNoModels'));
                }
                dropdown.setValue(plugin.settings.ollamaModel || '');
                dropdown.onChange(async (value: string) => {
                    plugin.settings.ollamaModel = value;
                    await plugin.saveSettings();
                });
            });

        modelSetting.addButton((btn) => btn
            .setButtonText(t('ollamaRefreshModels'))
            .setCta()
            .onClick(async () => {
                btn.setDisabled(true);
                btn.setButtonText(t('ollamaRefreshing'));
                const models = await fetchOllamaModels(plugin.settings.ollamaEndpoint);
                plugin.settings.ollamaAvailableModels = models;
                await plugin.saveSettings();
                // Rebuild dropdown options
                if (dropdownComp) {
                    dropdownComp.selectEl.empty();
                    if (models.length > 0) {
                        for (const m of models) {
                            dropdownComp.addOption(m, m);
                        }
                        if (!models.includes(plugin.settings.ollamaModel)) {
                            plugin.settings.ollamaModel = models[0];
                            await plugin.saveSettings();
                        }
                        dropdownComp.setValue(plugin.settings.ollamaModel);
                    } else {
                        dropdownComp.addOption('', t('ollamaNoModels'));
                        dropdownComp.setValue('');
                        new Notice(t('ollamaNoModels'));
                    }
                }
                btn.setDisabled(false);
                btn.setButtonText(t('ollamaRefreshModels'));
                new Notice(t('ollamaModelsFound').replace('{n}', String(models.length)));
            }));

        // ── OCR ─────────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('ocrModel') });

        let ocrDropdownComp: any = null;
        const ocrModelSetting = new Setting(contentEl)
            .setName(t('ocrModel'))
            .setDesc(t('ocrModelDesc'))
            .addDropdown((dropdown) => {
                ocrDropdownComp = dropdown;
                const models = plugin.settings.ollamaAvailableModels || [];
                if (models.length > 0) {
                    for (const m of models) {
                        dropdown.addOption(m, m);
                    }
                } else {
                    dropdown.addOption('', t('ollamaNoModels'));
                }
                dropdown.setValue(plugin.settings.ocrModel || '');
                dropdown.onChange(async (value: string) => {
                    plugin.settings.ocrModel = value;
                    await plugin.saveSettings();
                });
            });

        ocrModelSetting.addButton((btn) => btn
            .setButtonText(t('ollamaRefreshModels'))
            .setCta()
            .onClick(async () => {
                btn.setDisabled(true);
                btn.setButtonText(t('ollamaRefreshing'));
                const models = await fetchOllamaModels(plugin.settings.ollamaEndpoint);
                plugin.settings.ollamaAvailableModels = models;
                await plugin.saveSettings();
                if (ocrDropdownComp) {
                    ocrDropdownComp.selectEl.empty();
                    if (models.length > 0) {
                        for (const m of models) {
                            ocrDropdownComp.addOption(m, m);
                        }
                        if (!models.includes(plugin.settings.ocrModel)) {
                            plugin.settings.ocrModel = '';
                            await plugin.saveSettings();
                        }
                        ocrDropdownComp.setValue(plugin.settings.ocrModel);
                    } else {
                        ocrDropdownComp.addOption('', t('ollamaNoModels'));
                        ocrDropdownComp.setValue('');
                        new Notice(t('ollamaNoModels'));
                    }
                }
                btn.setDisabled(false);
                btn.setButtonText(t('ollamaRefreshModels'));
                new Notice(t('ollamaModelsFound').replace('{n}', String(models.length)));
            }));

        // ── 引用格式 ────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('citationSettings') });

        contentEl.createEl('h4', { text: t('citationInlineFormat') });

        new Setting(contentEl)
            .setName(t('citeOneAuthor'))
            .setDesc(t('citeOneAuthorDesc'))
            .addText((text) => text
                .setPlaceholder('({author}, {year})')
                .setValue(plugin.settings.citeOneAuthor || '({author}, {year})')
                .onChange(async (v) => {
                    plugin.settings.citeOneAuthor = v;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('citeTwoAuthors'))
            .setDesc(t('citeTwoAuthorsDesc'))
            .addText((text) => text
                .setPlaceholder('({author1} & {author2}, {year})')
                .setValue(plugin.settings.citeTwoAuthors || '({author1} & {author2}, {year})')
                .onChange(async (v) => {
                    plugin.settings.citeTwoAuthors = v;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('citeManyAuthors'))
            .setDesc(t('citeManyAuthorsDesc'))
            .addText((text) => text
                .setPlaceholder('({author1} et al., {year})')
                .setValue(plugin.settings.citeManyAuthors || '({author1} et al., {year})')
                .onChange(async (v) => {
                    plugin.settings.citeManyAuthors = v;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('authorFormat'))
            .addDropdown((dd) => {
                dd.addOption('apa', t('authorFormatApa'));
                dd.addOption('last-only', t('authorFormatLastOnly'));
                dd.addOption('full-first', t('authorFormatFull'));
                dd.setValue(plugin.settings.authorFormat || 'apa');
                dd.onChange(async (v: string) => {
                    plugin.settings.authorFormat = v as any;
                    await plugin.saveSettings();
                });
            });

        new Setting(contentEl)
            .setName(t('etAlToken'))
            .addText((text) => text
                .setPlaceholder('et al.')
                .setValue(plugin.settings.etAlToken || 'et al.')
                .onChange(async (v) => {
                    plugin.settings.etAlToken = v;
                    await plugin.saveSettings();
                }));

        // ── 参考文献 ────────────────────────────────────────────
        contentEl.createEl('h4', { text: t('biblioSettings') });

        new Setting(contentEl)
            .setName(t('biblioPreset'))
            .addDropdown((dd) => {
                dd.addOption('custom', t('biblioPresetCustom'));
                dd.addOption('apa', t('biblioPresetAPA'));
                dd.addOption('mla', t('biblioPresetMLA'));
                dd.addOption('gb7714', t('biblioPresetGB7714'));
                dd.addOption('vancouver', t('biblioPresetVancouver'));
                dd.setValue(plugin.settings.biblioPreset || 'apa');
                dd.onChange(async (v: string) => {
                    plugin.settings.biblioPreset = v as any;
                    await plugin.saveSettings();
                });
            });

        new Setting(contentEl)
            .setName(t('biblioTemplate'))
            .setDesc(t('biblioTemplateDesc'))
            .setClass('literature-setting-full-width')
            .addText((text) => text
                .setPlaceholder('{author} ({year}). {title}. ...')
                .setValue(plugin.settings.biblioTemplate || '')
                .onChange(async (v) => {
                    plugin.settings.biblioTemplate = v;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('biblioSort'))
            .addDropdown((dd) => {
                dd.addOption('order', t('biblioSortOrder'));
                dd.addOption('author', t('biblioSortAuthor'));
                dd.addOption('year-asc', t('biblioSortYearAsc'));
                dd.addOption('year-desc', t('biblioSortYearDesc'));
                dd.setValue(plugin.settings.biblioSort || 'order');
                dd.onChange(async (v: string) => {
                    plugin.settings.biblioSort = v as any;
                    await plugin.saveSettings();
                });
            });

        new Setting(contentEl)
            .setName(t('biblioNumbering'))
            .addDropdown((dd) => {
                dd.addOption('none', t('biblioNumberingNone'));
                dd.addOption('vancouver', t('biblioNumberingVancouver'));
                dd.addOption('numeric', t('biblioNumberingNumeric'));
                dd.addOption('citekey', t('biblioNumberingCitekey'));
                dd.setValue(plugin.settings.biblioNumbering || 'none');
                dd.onChange(async (v: string) => {
                    plugin.settings.biblioNumbering = v as any;
                    await plugin.saveSettings();
                });
            });

        new Setting(contentEl)
            .setName(t('biblioAuthorSep'))
            .addText((text) => text
                .setPlaceholder(', ')
                .setValue(plugin.settings.biblioAuthorSeparator || ', ')
                .onChange(async (v) => {
                    plugin.settings.biblioAuthorSeparator = v;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('biblioLastAuthorConn'))
            .addText((text) => text
                .setPlaceholder(', & ')
                .setValue(plugin.settings.biblioLastAuthorConnector || ', & ')
                .onChange(async (v) => {
                    plugin.settings.biblioLastAuthorConnector = v;
                    await plugin.saveSettings();
                }));

        new Setting(contentEl)
            .setName(t('biblioMaxAuthors'))
            .addSlider((slider) => slider
                .setLimits(1, 15, 1)
                .setValue(plugin.settings.biblioMaxAuthors || 6)
                .setDynamicTooltip()
                .onChange(async (v) => {
                    plugin.settings.biblioMaxAuthors = v;
                    await plugin.saveSettings();
                }));

        // ── 分组 ────────────────────────────────────────────────
        contentEl.createEl('h3', { text: t('groupTitle') });

        new Setting(contentEl)
            .setName(t('groupTitle'))
            .addButton((btn) => btn
                .setButtonText(t('manageGroups'))
                .setCta()
                .onClick(() => {
                    new GroupModal(this.app, plugin.storage, () => this.onGroupChanged?.()).open();
                }));

        // ── AI 分析提示词 ──────────────────────────────────────
        contentEl.createEl('h3', { text: t('promptsTitle') });

        const renderPrompts = async () => {
            const prompts = await loadOllamaPrompts(this.app);
            const list = contentEl.createDiv('literature-settings-template-list');
            for (const prompt of prompts) {
                const item = list.createDiv('literature-settings-template-item');
                const nameEl = item.createDiv('literature-settings-template-name');
                nameEl.textContent = prompt.name;

                const actions = item.createDiv('literature-settings-template-actions');
                const editBtn = actions.createEl('button', {
                    cls: 'literature-settings-template-btn',
                    text: t('editPrompt'),
                });
                editBtn.addEventListener('click', () => {
                    new TemplateEditModal(this.app, prompt.content, async (newContent: string) => {
                        prompt.content = newContent;
                        await saveOllamaPrompts(this.app, prompts);
                        new Notice(t('templateSaved'));
                    }).open();
                });

                const resetBtn = actions.createEl('button', {
                    cls: 'literature-settings-template-btn literature-settings-template-btn-danger',
                    text: t('resetPrompt'),
                });
                resetBtn.addEventListener('click', async () => {
                    if (!confirm(t('resetPromptConfirm'))) return;
                    const def = DEFAULT_OLLAMA_PROMPTS.find((p) => p.id === prompt.id);
                    if (!def) return;   // no default for this prompt id — nothing to reset
                    prompt.content = def.content;
                    await saveOllamaPrompts(this.app, prompts);
                    new Notice(t('templateSaved'));
                });
            }
        };
        void renderPrompts();
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
