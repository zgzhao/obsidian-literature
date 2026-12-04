import { LiteratureEntry, LiteratureGroup, LiteratureSettings, SearchScope } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';

export interface ViewContext {
    app: any;
    storage: LiteratureStorage;
    settings: LiteratureSettings;
    t: (key: string) => string;
}

export interface ViewCallbacks {
    onSearch?: (query: string) => void;
    onSearchExecute?: () => void;
    onSearchScopeChange?: (scope: SearchScope) => void;
    onOpenSettings?: () => void;
    onImport?: () => void;
    onNew?: () => void;
    onPubMedQuery?: () => void;
    onGroupSelect?: (groupId: string | null) => void;
    onKeywordSelect?: (keyword: string | null) => void;
    onLiteratureSelect?: (lit: LiteratureEntry) => void;
    onLiteratureAction?: (action: string, lit: LiteratureEntry, extra?: any) => void;
    onSelectionChange?: (selectedIds: Set<string>) => void;
    onLayoutChange?: (key: string, value: any) => void;
    onAddSubGroup?: (parentGroup: LiteratureGroup) => void;
    onEditGroup?: (group: LiteratureGroup) => void;
    onDeleteGroup?: (group: LiteratureGroup) => void;
    onManageGroups?: () => void;
    onColumnWidthsChange?: (columnWidths: Record<string, number>) => void;
}