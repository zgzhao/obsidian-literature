import { LiteratureEntry } from '../types';
import { LiteratureStorage } from '../storage/LiteratureStorage';
import { queryReferenceDois } from './crossref';

const CARD_WIDTH = 300;
const CARD_HEIGHT = 120;
const YEAR_SPACING = 320;   // 年份列之间的 x 间距
const ROW_SPACING = 130;    // 同组内卡片之间的 y 间距
const GROUP_SPACING = 190;  // 组与组之间的 y 间距
const GROUP_PADDING = 40;   // 分组矩形相对节点的 padding
const REF_EDGE_COLOR = '#3b82f6';     // Crossref 引用边：蓝
const KEYWORD_EDGE_COLOR = '#22c55e'; // 共享关键词边：绿
const KEYWORD_THRESHOLD = 2;          // 共享 ≥2 个关键词才连线

export interface EntryGroupInfo {
    displayName: string;
    color: string;
}

/** Build a text card's markdown content for a literature entry. */
function buildCardText(entry: LiteratureEntry): string {
    const authors = (entry.authors || []).join(', ') || '';
    const parts = [authors, entry.year, entry.journal].filter(Boolean);
    const meta = parts.length > 0 ? `\n\n**${parts.join('** · **')}**` : '';
    return `# ${entry.title || ''}${meta}\n\n[[${entry.id}]]`;
}

/**
 * Pure layout + edges + groups construction. No I/O.
 * Returns a .canvas JSON object: { nodes, edges, groups, version }.
 */
export function buildGraphJson(
    entries: LiteratureEntry[],
    entryGroups: Map<string, EntryGroupInfo>,
    refMap: Map<string, Set<string>>
): any {
    const nodes: any[] = [];
    const nodeById = new Map<string, any>();

    // ── 布局：年份为 x 轴，无年份放最左；同列内按分组聚类 ──
    const years = entries.map(e => e.year).filter((y): y is number => y !== null);
    const minYear = years.length > 0 ? Math.min(...years) : 0;

    const sorted = [...entries].sort((a, b) => {
        const ay = a.year ?? -1;
        const by = b.year ?? -1;
        if (ay !== by) return ay - by;
        const ag = entryGroups.get(a.id)?.displayName ?? '';
        const bg = entryGroups.get(b.id)?.displayName ?? '';
        if (ag !== bg) {
            if (!ag) return 1;   // 无分组排末尾
            if (!bg) return -1;
            return ag.localeCompare(bg);
        }
        return (a.title || '').localeCompare(b.title || '');
    });

    let currentX: number | null = null;
    let currentGroup: string | null = null;
    let rowY = 0;

    for (const entry of sorted) {
        const x = ((entry.year ?? minYear - 1) - minYear + 1) * YEAR_SPACING;
        if (x !== currentX) {
            currentX = x;
            currentGroup = null;
            rowY = 0;
        }
        const groupName = entryGroups.get(entry.id)?.displayName ?? '';
        if (groupName !== currentGroup) {
            currentGroup = groupName;
            if (rowY > 0) rowY += GROUP_SPACING;
        }
        const node = {
            id: entry.id,
            type: 'text',
            text: buildCardText(entry),
            x,
            y: rowY,
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
        };
        nodes.push(node);
        nodeById.set(entry.id, node);
        rowY += ROW_SPACING;
    }

    // ── 连线：Crossref 引用边（蓝）+ 共享关键词边（绿，≥2 个关键词）──
    const edges: any[] = [];
    const edgeSet = new Set<string>();
    const edgeKey = (a: string, b: string) => `${a}->${b}`;
    let edgeCounter = 0;

    for (const [id, refDois] of refMap) {
        if (!nodeById.has(id)) continue;
        for (const doi of refDois) {
            const target = entries.find(e =>
                e.doi && e.doi.toLowerCase() === doi.toLowerCase()
            );
            if (target && target.id !== id && nodeById.has(target.id)) {
                edges.push({
                    id: `edge-${edgeCounter++}`,
                    fromNode: id,
                    fromSide: 'right',
                    toNode: target.id,
                    toSide: 'left',
                    color: REF_EDGE_COLOR,
                });
                edgeSet.add(edgeKey(id, target.id));
            }
        }
    }

    for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
            const a = entries[i];
            const b = entries[j];
            if (!nodeById.has(a.id) || !nodeById.has(b.id)) continue;
            const shared = (a.keywords || []).filter(k => (b.keywords || []).includes(k));
            if (shared.length >= KEYWORD_THRESHOLD
                && !edgeSet.has(edgeKey(a.id, b.id))
                && !edgeSet.has(edgeKey(b.id, a.id))) {
                edges.push({
                    id: `edge-${edgeCounter++}`,
                    fromNode: a.id,
                    fromSide: 'right',
                    toNode: b.id,
                    toSide: 'left',
                    color: KEYWORD_EDGE_COLOR,
                });
            }
        }
    }

    // ── 分组着色：每个 displayName 一个 group 矩形 ──
    const groups: any[] = [];
    const groupNodes = new Map<string, { nodes: any[]; color: string }>();
    for (const entry of entries) {
        const info = entryGroups.get(entry.id);
        const node = nodeById.get(entry.id);
        if (!info || !node) continue;
        const bucket = groupNodes.get(info.displayName) || { nodes: [], color: info.color };
        bucket.nodes.push(node);
        groupNodes.set(info.displayName, bucket);
    }
    let groupCounter = 0;
    for (const [label, bucket] of groupNodes) {
        const xs = bucket.nodes.map(n => n.x);
        const ys = bucket.nodes.map(n => n.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        groups.push({
            id: `group-${groupCounter++}`,
            label,
            color: bucket.color,
            rect: {
                x: minX - GROUP_PADDING,
                y: minY - GROUP_PADDING,
                width: (maxX - minX) + CARD_WIDTH + GROUP_PADDING * 2,
                height: (maxY - minY) + CARD_HEIGHT + GROUP_PADDING * 2,
            },
        });
    }

    return { nodes, edges, groups, version: '1.0.0' };
}

/** Format a timestamp as YYYYMMDD-HHmmss (seconds included to avoid same-minute collisions). */
function timestamp(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/**
 * Generate a literature graph canvas file for the given entry IDs:
 * loads entries, queries Crossref, builds JSON, writes canvas/{名}-{ts}.canvas, opens it.
 * crossrefFailed=true when entries have DOIs but every Crossref query failed
 * (caller should notify about keyword-only fallback).
 */
export async function generateLiteratureCanvas(
    app: any,
    storage: LiteratureStorage,
    ids: Set<string>
): Promise<{ ok: boolean; crossrefFailed: boolean; count: number }> {
    const entries: LiteratureEntry[] = [];
    for (const id of ids) {
        const entry = storage.getLiteratureById(id) || (await storage.reloadEntry(id));
        if (entry) entries.push(entry);
    }
    if (entries.length === 0) return { ok: false, crossrefFailed: false, count: 0 };

    // Ensure the group-match index is ready so getDisplayGroups (sync) hits
    // the index instead of falling back, keeping results consistent with the
    // table view (rg is forced when group keywords contain regex).
    await storage.ensureGroupIndexReady();

    const entryGroups = new Map<string, EntryGroupInfo>();
    for (const entry of entries) {
        const display = storage.getDisplayGroups(entry)[0];
        if (display) entryGroups.set(entry.id, { displayName: display.displayName, color: display.color });
    }

    const refMap = await queryReferenceDois(app, entries);
    const withDoi = entries.filter(e => e.doi && e.doi.trim());
    const crossrefFailed = withDoi.length > 0 && refMap.size === 0;

    const json = buildGraphJson(entries, entryGroups, refMap);

    const canvasDir = storage.paths.canvas;
    if (!(await app.vault.adapter.exists(canvasDir))) {
        await app.vault.createFolder(canvasDir);
    }
    const filePath = `${canvasDir}/文献图谱-${timestamp()}.canvas`;
    await app.vault.create(filePath, JSON.stringify(json, null, 2));

    const file = app.vault.getAbstractFileByPath(filePath);
    if (file) {
        await app.workspace.getLeaf('tab').openFile(file);
    }

    return { ok: true, crossrefFailed, count: entries.length };
}
