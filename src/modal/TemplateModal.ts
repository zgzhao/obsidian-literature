import { Modal, Notice, TextComponent, TextAreaComponent, ButtonComponent } from 'obsidian';
import { LiteratureTemplate } from '../types';
import { t as translate } from '../lang';

export class TemplateModal extends Modal {
    templates: LiteratureTemplate[];
    onSave: (templates: LiteratureTemplate[]) => void;
    t: (key: string) => string;
    
    constructor(app: any, templates: LiteratureTemplate[], onSave: (templates: LiteratureTemplate[]) => void) {
        super(app);
        this.templates = templates;
        this.onSave = onSave;
        this.t = (key: string) => translate(this.app, key);
    }
    
    onOpen() {
        const { contentEl } = this;
        contentEl.createEl('h2', { text: this.t('templates') });
        
        const templateList = contentEl.createDiv('literature-template-list');
        this.templates.forEach((template, index) => {
            const item = templateList.createDiv('literature-template-item');
            item.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center; width: 100%;">
                    <div style="flex: 1;">
                        <div style="font-weight: bold;">${template.name}</div>
                        <div style="font-size: 0.8em; color: var(--text-muted);">${template.isDefault ? this.t('defaultTemplate') : ''}</div>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        ${!template.isDefault ? `<button class="literature-template-action-btn" data-action="set-default" data-index="${index}">${this.t('setAsDefault')}</button>` : ''}
                        <button class="literature-template-action-btn" data-action="edit" data-index="${index}">${this.t('edit')}</button>
                    </div>
                </div>
            `;
        });
        
        templateList.addEventListener('click', (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            const actionBtn = target.closest('.literature-template-action-btn') as HTMLElement;
            if (actionBtn) {
                const action = actionBtn.dataset.action;
                const index = parseInt(actionBtn.dataset.index || '0');
                
                if (action === 'set-default') {
                    this.setDefaultTemplate(index);
                } else if (action === 'edit') {
                    this.editTemplate(index);
                }
            }
        });
        
        const buttonContainer = contentEl.createDiv('modal-button-container');
        
        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());
        
        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('addTemplate'))
            .setCta()
            .onClick(() => this.addTemplate());
    }
    
    addTemplate() {
        const name = prompt(this.t('templateName'));
        if (!name) return;
        
        const defaultContent = `---
---

## Literature
- Title: {{title}}
- Authors: {{authors}}
- Year: {{year}}
- Journal: {{journal}}
- DOI: {{doi}}
- Institution: {{institution}}
- ISSN: {{issn}}

## Summary

## Notes

## Key Points

## Questions
`;
        
        const newTemplate: LiteratureTemplate = {
            id: name.toLowerCase().replace(/\s+/g, '-'),
            name,
            content: defaultContent,
            isDefault: this.templates.length === 0
        };
        
        this.templates.push(newTemplate);
        this.onSave(this.templates);
        this.onOpen();
    }
    
    editTemplate(index: number) {
        const template = this.templates[index];
        const newContent = prompt(this.t('editTemplate'), template.content);
        if (newContent === null) return;
        
        this.templates[index].content = newContent;
        this.onSave(this.templates);
        this.onOpen();
    }
    
    setDefaultTemplate(index: number) {
        this.templates.forEach((t) => {
            t.isDefault = false;
        });
        this.templates[index].isDefault = true;
        this.onSave(this.templates);
        this.onOpen();
    }
}