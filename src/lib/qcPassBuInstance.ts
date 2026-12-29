/**
 * Pass bù công đoạn QC trước cho MỘT instance.
 *
 * Khi một kiện được PASS ở công đoạn sau (VD: Hoàn Thiện) thì các công đoạn trước
 * (Hàng Trắng, Hàng Sơn) coi như đã đạt — nếu chưa có dữ liệu pass thì ghi pass bù
 * kèm log, đúng quy ước dữ liệu QC đang dùng (mỗi instance tự giữ QC của mình).
 *
 * Trước đây phần tính pass bù chỉ được dùng để ghi chú lịch sử, không ghi vào
 * instance của chính kiện đang kiểm → kiện thùng chỉ có Hoàn Thiện, thiếu Trắng/Sơn
 * (trong khi các cấu kiện con vẫn được pass bù).
 */

import { type ProjectEntry } from '../types';
import {
 resolvePackingItemTargets,
 type PackingListRef,
} from './packingCompletion';

export type QcStageId = 'white' | 'paint' | 'finish' | 'pack';

/** Thứ tự công đoạn sản xuất */
export const QC_STAGE_ORDER: QcStageId[] = ['white', 'paint', 'finish', 'pack'];

/** Field QC tương ứng trên instance */
export const QC_FIELD_BY_STAGE: Record<QcStageId, 'qcWhite' | 'qcPaint' | 'qcFinish' | 'qcPack'> = {
 white: 'qcWhite',
 paint: 'qcPaint',
 finish: 'qcFinish',
 pack: 'qcPack',
};

/** Tên hiển thị của từng công đoạn */
export const QC_STAGE_LABEL: Record<QcStageId, string> = {
 white: 'Trắng',
 paint: 'Sơn',
 finish: 'Hoàn Thiện',
 pack: 'Đóng Gói',
};

/** Các công đoạn cần pass bù khi PASS ở `stageId` (mọi công đoạn đứng trước) */
export function stagesToPassBu(stageId: QcStageId): QcStageId[] {
 const idx = QC_STAGE_ORDER.indexOf(stageId);
 if (idx <= 0) return [];
 return QC_STAGE_ORDER.slice(0, idx);
}

/**
 * Trả về bản sao instance đã pass bù các công đoạn trước.
 * Không sửa instance gốc; công đoạn nào đã pass thì giữ nguyên dữ liệu (ảnh, tiêu chí…).
 */
export function applyInstancePassBu<T extends Record<string, any>>(
 inst: T,
 stageId: QcStageId,
 meta: { by: string; date?: Date; notes?: string },
): T {
 return applyPassBuStages(inst, stagesToPassBu(stageId), meta);
}

/**
 * Trả về bản sao đã pass bù ĐÚNG danh sách công đoạn cho trước.
 * Công đoạn nào đã pass thì giữ nguyên dữ liệu (ảnh, tiêu chí, người kiểm…).
 */
export function applyPassBuStages<T extends Record<string, any>>(
 inst: T,
 stages: QcStageId[],
 meta: { by: string; date?: Date; notes?: string },
): T {
 if (stages.length === 0) return inst;

 const date = meta.date || new Date();
 const notes = meta.notes || 'Pass bù';
 const canPassBu = stages;
 let logs: any[] = Array.isArray((inst as any).qcLogs) ? [...(inst as any).qcLogs] : [];
 const next: any = { ...inst };

 canPassBu.forEach(stage => {
  const field = QC_FIELD_BY_STAGE[stage];
  if (next[field]?.status === 'pass') return;

  next[field] = {
   status: 'pass',
   date,
   by: meta.by,
   notes,
   checkedCriteria: {},
  };

  logs = logs.filter(log => log?.stage !== stage);
  logs.push({ stage, status: 'pass', date, by: meta.by, notes });
 });

 next.qcLogs = logs;
 return next as T;
}

/* ------------------------------------------------------------------
   Pass bù cho cả dự án: quét mọi cấu kiện của dự án, tìm các kiện
   còn thiếu dữ liệu pass ở công đoạn đã đi qua rồi sinh bản ghi cập nhật
   để gọi batchUpdateProjectModules.

   Hai trường hợp được xử lý:
   - Kiện đã PASS Hoàn Thiện nhưng Trắng / Sơn chưa pass.
   - Kiện ĐÃ ĐÓNG GÓI nhưng chưa PASS Đóng Gói (khi đó pass bù luôn cả
     Trắng / Sơn / Hoàn Thiện / Đóng Gói còn thiếu).
   ------------------------------------------------------------------ */

export interface PassBuPlanUpdate {
 /** ID cấu kiện (ProjectEntry.id) */
 moduleId: string;
 /** Dữ liệu ghi đè — chỉ chứa trường thay đổi (instances, hoặc qcWhite/qcPaint/qcFinish/qcPack/qcLogs) */
 data: Record<string, any>;
}

/** Một dòng trong bảng xem trước pass bù */
export interface PassBuPlanItem {
 moduleId: string;
 moduleCode: string;
 /** "#1/3" khi module chia nhiều instance */
 instanceLabel?: string;
 /** Các giai đoạn sẽ được pass bù cho kiện này */
 stages: QcStageId[];
 /** Kiện đã đóng gói (theo module hoặc theo phiếu đóng gói) */
 packed: boolean;
 /** Đã đóng gói nhưng dữ liệu đó nằm ở phiếu đóng gói, chưa ghi sang module */
 packedFromSheet: boolean;
}

export interface PassBuPlan {
 updates: PassBuPlanUpdate[];
 items: PassBuPlanItem[];
 /** Số instance được pass bù */
 soInstance: number;
 /** Số module không chia instance được pass bù (QC nằm ở cấp module) */
 soModule: number;
 /** Số kiện được pass bù giai đoạn Đóng Gói */
 soPack: number;
 /** Số kiện đã đóng gói theo phiếu nhưng module chưa có dữ liệu QC */
 soSheet: number;
}

/** Kiện đã đóng gói: `packStatus` done/packed hoặc đã pass QC Đóng Gói. */
export function isPackedForPassBu(x: any): boolean {
 if (!x) return false;
 if (x.packStatus === 'done' || x.packStatus === 'packed') return true;
 return x.qcPack?.status === 'pass';
}

/**
 * Các giai đoạn cần pass bù cho một kiện/module:
 * - Đã đóng gói → mọi giai đoạn chưa pass (kể cả Đóng Gói).
 * - Chỉ mới pass Hoàn Thiện → các giai đoạn trước Hoàn Thiện.
 */
function stagesCanPassBu(target: any, packed: boolean): QcStageId[] {
 const candidates = packed ? QC_STAGE_ORDER : stagesToPassBu('finish');
 return candidates.filter(
  (stage) => target?.[QC_FIELD_BY_STAGE[stage]]?.status !== 'pass',
 );
}

interface PackedEvidence {
 /** Instance (theo instanceIndex) đã nằm trong kiện đã đóng */
 instanceIndices: Set<number>;
 /** Số kiện đã đóng của module, khi phiếu không ghi rõ instance */
 baoKien: number;
}

/**
 * Dò bằng chứng "đã đóng gói" từ PHIẾU ĐÓNG GÓI (item.packed).
 *
 * Nhiều module hiển thị là đã đóng gói ở màn Đóng Gói nhưng dữ liệu đó chỉ nằm
 * trên phiếu — module chưa được set `packStatus` và chưa pass QC Đóng Gói. Nếu
 * chỉ dựa vào instance thì các kiện này bị bỏ sót khi pass bù.
 */
function collectPackedEvidence(
 entries: ProjectEntry[],
 lists: PackingListRef[] | null | undefined,
 projectCode?: string,
): Map<string, PackedEvidence> {
 const evidence = new Map<string, PackedEvidence>();
 if (!lists || lists.length === 0) return evidence;

 const pool = projectCode
  ? entries.filter((e) => e.projectCode === projectCode)
  : entries;

 const get = (id: string): PackedEvidence => {
  let found = evidence.get(id);
  if (!found) {
   found = { instanceIndices: new Set<number>(), baoKien: 0 };
   evidence.set(id, found);
  }
  return found;
 };

 lists.forEach((list) => {
  if (projectCode && list?.projectCode && list.projectCode !== projectCode) return;
  (list?.items || []).forEach((item) => {
   if (!item?.packed) return;
   const qty = Number(item.packedQty ?? item.quantity);
   if (!Number.isFinite(qty) || qty <= 0) return;

   const targets = resolvePackingItemTargets(item, pool, projectCode);
   targets.forEach((target) => {
    const id = target.entry.id;
    if (!id) return;
    const slot = get(id);
    if (target.instanceIndices && target.instanceIndices.length > 0) {
     target.instanceIndices.forEach((idx) => slot.instanceIndices.add(idx));
     return;
    }
    slot.baoKien += target.packedQty;
   });
  });
 });

 return evidence;
}

/**
 * Số instance đã đóng theo phiếu, khi phiếu chỉ ghi số kiện (không ghi instance).
 * Điền vào các instance chưa có bằng chứng đóng gói, theo thứ tự instance.
 */
function pickPackedByCount(
 instances: any[],
 baoKien: number,
 instanceIndices: Set<number>,
): Set<number> {
 const chosen = new Set<number>(instanceIndices);
 if (baoKien <= 0) return chosen;

 const packedNow = instances.filter(
  (inst, idx) =>
   chosen.has(inst?.instanceIndex ?? idx + 1) || isPackedForPassBu(inst),
 ).length;
 let conThieu = Math.min(instances.length, baoKien) - packedNow;
 if (conThieu <= 0) return chosen;

 instances.forEach((inst, idx) => {
  if (conThieu <= 0) return;
  const key = inst?.instanceIndex ?? idx + 1;
  if (chosen.has(key) || isPackedForPassBu(inst)) return;
  chosen.add(key);
  conThieu -= 1;
 });
 return chosen;
}

/**
 * Lập kế hoạch pass bù giai đoạn QC cho danh sách cấu kiện của một dự án.
 *
 * - Module có `instances` thật: chỉ sửa đúng instance cần pass bù.
 * - Module không chia instance (hoặc dữ liệu cũ chỉ có QC ở cấp module): sửa
 *   các trường qc* trên chính module.
 * - `packingLists` (phiếu đóng gói của dự án) được dùng để nhận ra kiện ĐÃ ĐÓNG
 *   GÓI dù module chưa được ghi `packStatus` / chưa pass QC Đóng Gói.
 * Không trả về cấu kiện nào không cần thay đổi.
 */
export function planPassBuGiaiDoan(
 entries: ProjectEntry[],
 by: string,
 notes = 'Pass bù do đã đóng gói / pass Hoàn Thiện',
 packingLists?: PackingListRef[] | null,
): PassBuPlan {
 const updates: PassBuPlanUpdate[] = [];
 const items: PassBuPlanItem[] = [];
 let soInstance = 0;
 let soModule = 0;
 let soPack = 0;
 let soSheet = 0;

 // `entries` đã là các cấu kiện của MỘT dự án; phiếu đóng gói được truyền vào
 // cũng đã lọc theo dự án đó nên không cần lọc lại theo projectCode.
 const evidence = collectPackedEvidence(entries, packingLists);

 entries.forEach((entry) => {
  const rawInstances = (entry as any).instances;
  const coInstanceThat = Array.isArray(rawInstances) && rawInstances.length > 0;
  const bangChung = evidence.get(entry.id);

  if (coInstanceThat) {
   const instances = rawInstances as any[];
   const total = instances.length;
   const packedIndices = pickPackedByCount(
    instances,
    bangChung?.baoKien || 0,
    bangChung?.instanceIndices || new Set<number>(),
   );
   let changed = false;

   const nextInstances = instances.map((inst, idx) => {
    const key = inst?.instanceIndex ?? idx + 1;
    const packedModule = isPackedForPassBu(inst);
    const packedSheet = packedIndices.has(key);
    const packed = packedModule || packedSheet;
    const finishPassed = inst?.qcFinish?.status === 'pass';
    if (!packed && !finishPassed) return inst;

    const stages = stagesCanPassBu(inst, packed);
    if (stages.length === 0) return inst;

    changed = true;
    soInstance += 1;
    if (stages.includes('pack')) soPack += 1;
    if (packedSheet && !packedModule) soSheet += 1;
    items.push({
     moduleId: entry.id,
     moduleCode: entry.moduleCode || '',
     instanceLabel:
      total > 1 ? `#${inst.instanceIndex ?? idx + 1}/${total}` : undefined,
     stages,
     packed,
     packedFromSheet: packedSheet && !packedModule,
    });
    return applyPassBuStages(inst, stages, { by, notes });
   });

   if (changed) {
    updates.push({
     moduleId: entry.id,
     data: { instances: nextInstances },
    });
   }
   return;
  }

  // QC nằm ở cấp module
  const packedModule = isPackedForPassBu(entry);
  const packedSheet =
   !!bangChung &&
   bangChung.baoKien >= Math.max(1, Number(entry.quantity) || 1);
  const packed = packedModule || packedSheet;
  const finishPassed = (entry as any).qcFinish?.status === 'pass';
  if (!packed && !finishPassed) return;

  const stages = stagesCanPassBu(entry, packed);
  if (stages.length === 0) return;

  const patched: any = applyPassBuStages(entry as any, stages, { by, notes });
  const data: Record<string, any> = {};
  stages.forEach((stage) => {
   const field = QC_FIELD_BY_STAGE[stage];
   if (patched[field] !== (entry as any)[field]) data[field] = patched[field];
  });
  if (Object.keys(data).length === 0) return;
  if (patched.qcLogs) data.qcLogs = patched.qcLogs;

  soModule += 1;
  if (stages.includes('pack')) soPack += 1;
  if (packedSheet && !packedModule) soSheet += 1;
  items.push({
   moduleId: entry.id,
   moduleCode: entry.moduleCode || '',
   stages,
   packed,
   packedFromSheet: packedSheet && !packedModule,
  });
  updates.push({ moduleId: entry.id, data });
 });

 return { updates, items, soInstance, soModule, soPack, soSheet };
}
