/**
 * Xoá trạng thái "chờ kiểm" (pending) của các kiện KHÔNG nằm trong phiếu QC.
 *
 * Dữ liệu QC thỉnh thoảng còn sót pending trên instance/module dù phiếu chờ kiểm
 * đã bị xoá hoặc kiện chưa từng được đưa vào phiếu → kiện hiện "Chờ kiểm" mãi.
 * Hàm ở đây chỉ gỡ pending, tuyệt đối giữ nguyên pass/fail (kèm ảnh, tiêu chí,
 * người kiểm) để không mất dữ liệu kiểm định đã có.
 */

import { type ProjectEntry } from '../types';
import {
    QC_FIELD_BY_STAGE,
    QC_STAGE_ORDER,
    QC_STAGE_LABEL,
    type QcStageId,
} from './qcPassBuInstance';

export interface XoaPendingUpdate {
    moduleId: string;
    projectCode?: string;
    data: Record<string, any>;
}

export interface XoaPendingItem {
    moduleId: string;
    moduleCode: string;
    /** "#2/3" khi cấu kiện chia nhiều kiện */
    instanceLabel?: string;
    /** Các giai đoạn được gỡ pending */
    stages: QcStageId[];
}

export interface XoaPendingPlan {
    updates: XoaPendingUpdate[];
    items: XoaPendingItem[];
    /** Số instance được gỡ pending */
    soInstance: number;
    /** Số module không chia instance (QC nằm ở cấp module) được gỡ pending */
    soModule: number;
}

/** Phiếu đã xong thì không còn là "phiếu chờ kiểm" */
function laPhieuDangChoKiem(ticket: any): boolean {
    const st = String(ticket?.status || '').toLowerCase();
    return st !== 'completed' && st !== 'done' && st !== 'finished';
}

/** Tập khoá "<module>#<instanceIndex>" của mọi kiện đang nằm trong phiếu QC */
function collectTicketKeys(tickets: any[], projectCode?: string): Set<string> {
    const keys = new Set<string>();
    (tickets || []).forEach((ticket) => {
        if (!laPhieuDangChoKiem(ticket)) return;
        if (
            projectCode &&
            ticket?.projectCode &&
            ticket.projectCode !== projectCode
        ) {
            return;
        }
        (ticket?.modules || []).forEach((m: any) => {
            const idx = m?.instanceIndex ?? 0;
            if (m?.moduleId) keys.add(`id:${m.moduleId}#${idx}`);
            if (m?.moduleCode) keys.add(`code:${m.moduleCode}#${idx}`);
        });
    });
    return keys;
}

function trongPhieu(
    keys: Set<string>,
    entry: ProjectEntry,
    instanceIndex: number | null,
): boolean {
    const idx = instanceIndex ?? 0;
    return (
        keys.has(`id:${entry.id}#${idx}`) ||
        keys.has(`code:${entry.moduleCode}#${idx}`)
    );
}

/** Tính lại status module từ lịch sử còn lại */
function statusTuHistory(history: string[]): string {
    if (history.length === 0) return 'Chưa nhận';
    const last = history[history.length - 1];
    return last.split('|')[0] || 'Chưa nhận';
}

/**
 * Lập kế hoạch gỡ pending cho các kiện không nằm trong phiếu QC của dự án.
 *
 * @param entries  danh sách cấu kiện (ProjectEntry) của dự án đang mở
 * @param tickets  toàn bộ phiếu `qc_tickets` (hàm tự lọc theo dự án + trạng thái)
 * @param projectCode mã dự án đang mở
 */
export function planXoaPendingNgoaiPhieu(
    entries: ProjectEntry[],
    tickets: any[],
    projectCode?: string,
): XoaPendingPlan {
    const updates: XoaPendingUpdate[] = [];
    const items: XoaPendingItem[] = [];
    const keys = collectTicketKeys(tickets, projectCode);

    (entries || []).forEach((entry) => {
        const instances: any[] = Array.isArray((entry as any).instances)
            ? (entry as any).instances
            : [];
        const updateData: Record<string, any> = {};
        let changed = false;

        if (instances.length > 0) {
            const instItems: XoaPendingItem[] = [];
            const nextInstances = instances.map((inst) => {
                const idx = Number(inst?.instanceIndex ?? 0);
                if (trongPhieu(keys, entry, idx)) return inst;

                const next: any = { ...inst };
                const cleared: QcStageId[] = [];
                QC_STAGE_ORDER.forEach((stage) => {
                    const field = QC_FIELD_BY_STAGE[stage];
                    if (next[field]?.status === 'pending') {
                        delete next[field];
                        cleared.push(stage);
                    }
                });
                if (cleared.length === 0) return inst;

                if (Array.isArray(next.qcLogs)) {
                    next.qcLogs = next.qcLogs.filter(
                        (log: any) =>
                            !(
                                log?.status === 'pending' &&
                                cleared.includes(log?.stage)
                            ),
                    );
                }

                instItems.push({
                    moduleId: entry.id,
                    moduleCode: entry.moduleCode,
                    instanceLabel: `#${idx}/${instances.length}`,
                    stages: cleared,
                });
                return next;
            });

            if (instItems.length > 0) {
                updateData.instances = nextInstances;
                changed = true;
                items.push(...instItems);
            }
        } else if (!trongPhieu(keys, entry, null)) {
            const cleared: QcStageId[] = [];
            QC_STAGE_ORDER.forEach((stage) => {
                const field = QC_FIELD_BY_STAGE[stage];
                if ((entry as any)?.[field]?.status === 'pending') {
                    updateData[field] = null;
                    cleared.push(stage);
                }
            });
            if (cleared.length > 0) {
                changed = true;
                items.push({
                    moduleId: entry.id,
                    moduleCode: entry.moduleCode,
                    stages: cleared,
                });
            }
        }

        if (!changed) return;

        // Gỡ các dòng "Chờ kiểm ..." còn sót lại của những kiện vừa dọn
        const daDon = new Set(
            items
                .filter((it) => it.moduleId === entry.id)
                .map((it) => it.instanceLabel || ''),
        );
        const history: string[] = Array.isArray((entry as any).statusHistory)
            ? (entry as any).statusHistory
            : [];
        const remaining = history.filter((line) => {
            const lower = String(line).toLowerCase();
            if (!lower.includes('chờ kiểm')) return true;
            if (instances.length === 0) return !daDon.has('');
            return !Array.from(daDon).some(
                (label) => label && lower.includes(`${label.split('/')[0]}/`),
            );
        });
        if (remaining.length !== history.length) {
            updateData.statusHistory = remaining;
            updateData.status = statusTuHistory(remaining);
        }

        updates.push({
            moduleId: entry.id,
            projectCode: entry.projectCode || projectCode,
            data: updateData,
        });
    });

    const soInstance = items.filter((it) => !!it.instanceLabel).length;
    const soModule = items.filter((it) => !it.instanceLabel).length;

    return { updates, items, soInstance, soModule };
}

/** Tóm tắt kế hoạch để hiện trong hộp xác nhận */
export function moTaXoaPending(plan: XoaPendingPlan): string {
    const dong: string[] = [];
    if (plan.soInstance > 0) dong.push(`${plan.soInstance} kiện`);
    if (plan.soModule > 0) dong.push(`${plan.soModule} cấu kiện (QC cấp module)`);
    const stages = new Set<QcStageId>();
    plan.items.forEach((it) => it.stages.forEach((s) => stages.add(s)));
    const dsGiaiDoan = QC_STAGE_ORDER.filter((s) => stages.has(s))
        .map((s) => QC_STAGE_LABEL[s])
        .join(', ');
    return `${dong.join(' + ')} đang ở trạng thái "Chờ kiểm" nhưng không nằm trong phiếu QC nào.\nGiai đoạn sẽ gỡ pending: ${dsGiaiDoan}.\nTrạng thái pass/fail (kèm ảnh, tiêu chí) được giữ nguyên.`;
}
