import { Modal, TextComponent, ButtonComponent, Notice } from 'obsidian';
import { t as translate } from '../lang';

export class TemplateNameModal extends Modal {
    existingNames: string[];
    onSubmit: (name: string) => void;
    t: (key: string) => string;
    
    constructor(app: any, existingNames: string[], onSubmit: (name: string) => void) {
        super(app);
        this.existingNames = existingNames;
        this.onSubmit = onSubmit;
        this.t = (key: string) => translate(this.app, key);
    }
    
    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        
        contentEl.createEl('h2', { text: this.t('addTemplate') });
        
        const nameInput = new TextComponent(contentEl)
            .setPlaceholder(this.t('templateName'));
        
        const buttonContainer = contentEl.createDiv('modal-button-container');
        
        const cancelBtn = new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => this.close());
        
        const submitBtn = new ButtonComponent(buttonContainer)
            .setButtonText(this.t('confirm'))
            .setCta()
            .onClick(() => this.handleSubmit(nameInput));
        
        nameInput.onChange(() => this.validateForm(nameInput, submitBtn));
        
        this.validateForm(nameInput, submitBtn);
    }
    
    validateForm(nameInput: TextComponent, submitBtn: ButtonComponent) {
        const name = nameInput.getValue().trim();
        submitBtn.setDisabled(!name);
    }
    
    handleSubmit(nameInput: TextComponent) {
        const name = nameInput.getValue().trim();
        if (!name) return;
        
        if (this.existingNames.includes(name)) {
            new Notice(this.t('templateNameExists'));
            return;
        }
        
        this.close();
        this.onSubmit(name);
    }
}