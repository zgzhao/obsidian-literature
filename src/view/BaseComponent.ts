import { ViewContext } from './types';

export abstract class BaseComponent {
    protected context: ViewContext;
    protected container: HTMLElement;
    
    constructor(context: ViewContext, container: HTMLElement) {
        this.context = context;
        this.container = container;
    }
    
    abstract render(...args: any[]): void;
    onDestroy?(): void;
}