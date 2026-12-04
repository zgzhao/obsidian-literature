import { Modal, ButtonComponent } from 'obsidian';
import { t as translate } from '../lang';

export class ConfirmModal extends Modal {
    message: string;
    onConfirm: () => void;
    onCancel?: () => void;
    t: (key: string) => string;

    constructor(app: any, message: string, onConfirm: () => void, onCancel?: () => void) {
        super(app);
        this.message = message;
        this.onConfirm = onConfirm;
        this.onCancel = onCancel;
        this.t = (key: string) => translate(this.app, key);
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl('h2', { text: this.t('confirm') });
        contentEl.createEl('p', { text: this.message });

        const buttonContainer = contentEl.createDiv('modal-button-container');

        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('confirm'))
            .setCta()
            .onClick(() => {
                this.close();
                this.onConfirm();
            });

        new ButtonComponent(buttonContainer)
            .setButtonText(this.t('cancel'))
            .onClick(() => {
                this.close();
                if (this.onCancel) this.onCancel();
            });
    }
}
