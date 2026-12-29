/**
 * packingCompletion.ts — Hoàn tất đóng gói một kiện.
 *
 * Khi một kiện được đóng gói xong bên màn Đóng Gói:
 *  - instance thuộc kiện được đánh dấu `packStatus = 'done'`;
 *  - pass bù toàn bộ giai đoạn QC (Trắng → Sơn → Hoàn Thiện → Đóng Gói) cho
 *    đúng những instance nằm trong kiện;
 *  - cập nhật giao nhận (`receivedQuantity`) theo số lượng kiện thực tế;
 *  - kiện Thùng: pass bù + nhận đủ cho các cấu kiện con (`parentId`), vì con
 *    nằm trong kiện và không được đóng gói riêng;
 *  - kiện CTHT: pass bù + nhận đủ cho từng CTHT nằm trong kiện.
 *
 * Toàn bộ thông tin QC được ghi vào TỪNG instance (đúng quy tắc lưu trữ QC),
 * chỉ ghi ở cấp module khi module không có instance (vd `moduleType = 'bo'`).
 *
 * ĐIỂM VÀO DUY NHẤT cho mọi luồng đóng gói:
 *  - `completePackingItem`  — đóng thủ công / quét QR xác nhận / đồng bộ ngầm;
 *  - `syncPackingItemStates` — bảng Excel (tích đóng mới + bỏ tích);
 *  - `syncProjectPackingCompletion` — tự dò cả dự án khi mở chi tiết.
 */

import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { getModuleInstances, ProjectEntry } from '../types';
import { findProjectConfigId, updateProjectModule } from './dualWrite';

export const QC_STAGE_FIELDS = [
  'qcWhite',
  'qcPaint',
  'qcFinish',
  'qcPack',
] as const;

export type QcStageField = (typeof QC_STAGE_FIELDS)[number];

const STAGE_LOG_KEY: Record<QcStageField, string> = {
  qcWhite: 'white',
  qcPaint: 'paint',
  qcFinish: 'finish',
  qcPack: 'pack',
};

/** Item trong phiếu đóng gói (chỉ các trường cần cho việc hoàn tất). */
export interface PackingItemRef {
  id?: string;
  name?: string;
  quantity?: number;
  packedQty?: number;
  packed?: boolean;
  packedAt?: any;
  instanceIndex?: number;
  subType?: string;
  accessories?: Array<{ name?: string; quantity?: number; entryId?: string }> | null;
}

/** Phiếu đóng gói (chỉ các trường cần để dò dữ liệu chưa đồng bộ). */
export interface PackingListRef {
  id?: string;
  projectCode?: string;
  items?: PackingItemRef[] | null;
  createdAt?: any;
  updatedAt?: any;
}

export interface PackCompletionUser {
  label: string;
  role?: string;
}

export interface BuildPackPatchOptions extends PackCompletionUser {
  now?: Date;
  note?: string;
  /** Chỉ đánh dấu các instance có instanceIndex này (kiện của 1 instance cụ thể). */
  instanceIndices?: number[];
  /**
   * `packedQty` là số kiện CỘNG THÊM (kiện CTHT: mỗi kiện chứa một phần CTHT)
   * thay vì tổng số đã đóng của module.
   */
  incremental?: boolean;
}

/**
 * Instance đã đóng gói chưa?
 *
 * `packStatus` là nguồn chính. Ngoài ra, hoàn tất đóng gói luôn pass QC Đóng Gói
 * nên `qcPack.status === 'pass'` cũng là bằng chứng đã đóng gói — cần cho dữ liệu
 * cũ (cấu kiện con / CTHT được pass bù nhưng chưa từng set packStatus).
 */
export function isInstancePacked(inst: any): boolean {
  if (!inst) return false;
  if (inst.packStatus === 'done' || inst.packStatus === 'packed') return true;
  return inst.qcPack?.status === 'pass';
}

/** Instance đã pass đủ 4 giai đoạn QC (Trắng → Sơn → Hoàn Thiện → Đóng Gói). */
export function isInstanceQcFullyPassed(inst: any): boolean {
  if (!inst) return false;
  return QC_STAGE_FIELDS.every((stage) => inst[stage]?.status === 'pass');
}

/** Số lượng đã đóng gói của 1 module (đếm theo instance, chặn trần theo quantity). */
export function countPackedInstances(entry: ProjectEntry | null | undefined): number {
  if (!entry) return 0;
  const qty = Number(entry.quantity) || 0;
  if (qty <= 0) return 0;
  const stored = Array.isArray(entry.instances) ? entry.instances : [];
  const instances = getModuleInstances(entry);
  if (instances.length === 0) {
    return isInstancePacked(entry as any) ? qty : 0;
  }
  const packed = instances.filter(isInstancePacked).length;
  // Module cũ chưa từng lưu instances: trạng thái đóng gói nằm ở cấp module.
  if (packed === 0 && stored.length === 0 && isInstancePacked(entry as any)) {
    return qty;
  }
  return Math.min(packed, qty);
}

/** Instance đã đóng gói VÀ đã pass đủ QC (đồng bộ hoàn toàn sang dự án). */
function isInstanceFullySynced(inst: any): boolean {
  return isInstancePacked(inst) && isInstanceQcFullyPassed(inst);
}

/**
 * Kiện đã được đồng bộ hoàn toàn vào module chưa?
 * - Có instance cụ thể → kiểm tra đúng các instance đó.
 * - Không có → tổng số instance đã đóng VÀ pass đủ QC phải đủ số lượng kiện.
 * (Chỉ `packStatus = done` mà QC Đóng Gói còn pending vẫn tính là chưa đồng bộ.)
 */
export function isPackingTargetComplete(
  entry: ProjectEntry | null | undefined,
  packedQty: number,
  instanceIndices?: number[],
): boolean {
  if (!entry) return false;
  const qty = Number(entry.quantity) || 0;
  if (qty <= 0) return false;
  const instances = getModuleInstances(entry);
  if (instanceIndices && instanceIndices.length > 0) {
    return instanceIndices.every((idx) =>
      instances.some(
        (i) => i.instanceIndex === idx && isInstanceFullySynced(i),
      ),
    );
  }
  const stored = Array.isArray(entry.instances) ? entry.instances : [];
  if (instances.length === 0 || stored.length === 0) {
    // Module không có instance (hoặc dữ liệu cũ chưa lưu instances) → QC cấp module.
    return isInstanceFullySynced(entry);
  }
  const target = Math.min(Math.max(Number(packedQty) || 0, 0), qty);
  return instances.filter(isInstanceFullySynced).length >= target;
}

/** Module Thùng (kiện chứa các cấu kiện con). */
export function isThungModule(entry: ProjectEntry | null | undefined): boolean {
  if (!entry) return false;
  if (entry.classification === 'Thùng') return true;
  if ((entry as any).moduleType === 'thung') return true;
  return (entry.moduleCode || '').toLowerCase().includes('thung');
}

/**
 * Loại cấu kiện được đóng gói như CHI TIẾT bên trong kiện CTHT — không tạo kiện riêng.
 */
export function isCthtDetailClassification(classification?: string): boolean {
  return classification === 'CTHT' || classification === 'Len, Filler';
}


/**
 * Chia các module được chọn ở hộp thoại "Thêm kiện từ dự án" thành:
 * - kienEntries: CHỈ module Thùng → tạo kiện mới trong phiếu
 * - detailEntries: mọi loại còn lại (CTHT, Cánh, Đợt, Mặt HK, Len/Filler, gia công ngoài…) →
 *   chi tiết nằm rời trong danh sách chờ đóng gói, KHÔNG bị gói vào kiện nào.
 *
 * Trước đây mọi loại khác Thùng đều bị đóng thành "kiện CTHT" chứa chi tiết đó —
 * đó là lỗi: thêm một CTHT không được sinh ra kiện CTHT bao quanh nó.
 */
export function splitMissingPackingEntries<T>(
  entries: T[],
  getClassification: (entry: T) => string,
): { kienEntries: T[]; detailEntries: T[] } {
  const kienEntries: T[] = [];
  const detailEntries: T[] = [];
  entries.forEach(entry => {
    if (getClassification(entry) === 'Thùng') kienEntries.push(entry);
    else detailEntries.push(entry);
  });
  return { kienEntries, detailEntries };
}

export interface CthtAssignableItem {
  entryId?: string;
  moduleCode?: string;
  quantity?: number;
}

/**
 * Danh sách cấu kiện CTHT / Len, Filler còn chờ đóng gói — tính theo TRẠNG THÁI ĐANG SỬA
 * (các kiện CTHT hiện có trong bộ sửa Excel) thay vì dữ liệu đã lưu.
 *
 * Nhờ vậy tháo một chi tiết ra khỏi kiện là nó quay lại danh sách “chờ đóng gói”
 * ngay lập tức, không cần lưu; và đóng bảng mà không lưu thì dữ liệu vẫn như cũ.
 */
export function computeCthtRemainingEntries<T extends ProjectEntry>(
  entries: T[],
  kiens: { items: CthtAssignableItem[] }[],
  getClassification: (entry: T) => string,
  projectCode?: string,
): (T & { packedQty: number; remainingQty: number; isPacked: boolean })[] {
  const assignedById = new Map<string, number>();
  const assignedByName = new Map<string, number>();
  kiens.forEach(kien => {
    (kien.items || []).forEach(item => {
      const qty = item.quantity || 0;
      const id = item.entryId || '';
      if (id && !id.startsWith('dummy_')) {
        assignedById.set(id, (assignedById.get(id) || 0) + qty);
        return;
      }
      // Chi tiết không còn khớp id dự án (dữ liệu cũ / chi tiết ngoài dự án) → so theo tên
      const nameKey = (item.moduleCode || '').trim().toLowerCase();
      if (nameKey) assignedByName.set(nameKey, (assignedByName.get(nameKey) || 0) + qty);
    });
  });

  return entries
    .filter(entry => !projectCode || entry.projectCode === projectCode)
    .filter(entry => isCthtDetailClassification(getClassification(entry)))
    .map(entry => {
      const totalQty = entry.quantity || 1;
      const byId = assignedById.get(entry.id) || 0;
      const byName = assignedByName.get((entry.moduleCode || '').trim().toLowerCase()) || 0;
      const packedQty = Math.min(totalQty, Math.max(byId, byName));
      const remainingQty = Math.max(0, totalQty - packedQty);
      return { ...entry, packedQty, remainingQty, isPacked: remainingQty <= 0 };
    })
    .filter(entry => entry.remainingQty > 0);
}

/** Module CTHT (chi tiết hoàn thiện) — dùng cho kiện CTHT. */
export function isCthtModule(entry: ProjectEntry | null | undefined): boolean {
  if (!entry) return false;
  if (entry.classification) return entry.classification === 'CTHT';
  const code = (entry.moduleCode || '').toLowerCase();
  return (
    code.includes('ctht') ||
    code.includes('hoàn thiện') ||
    code.includes('hoan thien') ||
    code.includes('mặt hoàn thiện')
  );
}

/** Bỏ hậu tố instance "#2/3" khỏi tên kiện để so khớp mã module. */
function normalizeCode(raw?: string): string {
  return String(raw || '')
    .replace(/\s*#\s*\d+\s*(?:\/\s*\d+)?\s*$/, '')
    .trim()
    .toLowerCase();
}

function moduleIdFromItemId(rawId?: string): string {
  const id = String(rawId || '');
  if (!id || id.startsWith('ctht-')) return '';
  return id.includes('_') ? id.split('_')[0] : id;
}

export interface ResolvedPackingTarget {
  entry: ProjectEntry;
  packedQty: number;
  instanceIndices?: number[];
  incremental?: boolean;
}

/**
 * Xác định module(s) mà một kiện đóng gói đại diện.
 * - Kiện CTHT: từng CTHT trong `accessories` (số lượng đóng của CTHT đó).
 * - Kiện Module/khác: module theo id kiện (`<moduleId>_<i>`) hoặc theo tên.
 */
export function resolvePackingItemTargets(
  item: PackingItemRef,
  entries: ProjectEntry[],
  projectCode?: string,
): ResolvedPackingTarget[] {
  const pool = entries.filter(
    (e) => !projectCode || e.projectCode === projectCode,
  );

  if (item.subType === 'kienCTHT' && item.accessories && item.accessories.length > 0) {
    const targets: ResolvedPackingTarget[] = [];
    for (const acc of item.accessories) {
      const entry =
        pool.find((e) => acc.entryId && e.id === acc.entryId) ||
        pool.find(
          (e) =>
            isCthtModule(e) &&
            normalizeCode(e.moduleCode) === normalizeCode(acc.name),
        );
      if (!entry) continue;
      targets.push({
        entry,
        packedQty: Math.max(1, Number(acc.quantity) || 1),
        // Kiện CTHT: số lượng trong kiện là phần đóng THÊM, cộng dồn qua các kiện.
        incremental: true,
      });
    }
    return targets;
  }

  const idBase = moduleIdFromItemId(item.id);
  const entry =
    pool.find((e) => item.id && e.id === item.id) ||
    (idBase ? pool.find((e) => e.id === idBase) : undefined) ||
    pool.find((e) => normalizeCode(e.moduleCode) === normalizeCode(item.name));
  if (!entry) return [];

  if (item.instanceIndex != null) {
    return [{ entry, packedQty: 1, instanceIndices: [item.instanceIndex] }];
  }


  // Số kiện thực tế đã đóng: ưu tiên packedQty (đóng một phần), không vượt quantity.
  const itemQty = Math.max(1, Number(item.quantity) || 1);
  const packedQty = Number(item.packedQty);
  return [
    {
      entry,
      packedQty:
        packedQty > 0 ? Math.min(itemQty, Math.max(1, packedQty)) : itemQty,
    },
  ];
}

/** Đổi Timestamp/Date/number/string của Firestore về mili giây. */
export function toMillis(value: any): number {
  if (!value) return 0;
  if (typeof value === 'number') {
    // Firestore Timestamp dạng giây (~1.7e9) → đổi sang mili giây.
    return value > 0 && value < 1e11 ? value * 1000 : value;
  }
  if (value instanceof Date) return value.getTime();
  if (typeof value?.toMillis === 'function') {
    try {
      return value.toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

/** Thời điểm cập nhật đóng gói gần nhất của các phiếu (item.packedAt / updatedAt). */
export function getPackingListsUpdateTime(
  lists: PackingListRef[] | null | undefined,
): number {
  let latest = 0;
  (lists || []).forEach((list) => {
    latest = Math.max(latest, toMillis(list.updatedAt));
    (list.items || []).forEach((item) => {
      if (!item?.packed) return;
      latest = Math.max(latest, toMillis(item.packedAt));
    });
  });
  return latest;
}

/**
 * Các kiện ĐÃ đóng gói nhưng dữ liệu module chưa được pass/ghi nhận đủ.
 * Dùng cho việc tự kiểm tra ngầm khi mở chi tiết dự án.
 */
export function findUnsyncedPackingItems(
  lists: PackingListRef[] | null | undefined,
  entries: ProjectEntry[],
  projectCode?: string,
): PackingItemRef[] {
  const pool = entries.filter(
    (e) => !projectCode || e.projectCode === projectCode,
  );
  const packedItems: PackingItemRef[] = [];
  (lists || []).forEach((list) => {
    if (projectCode && list.projectCode && list.projectCode !== projectCode) return;
    (list.items || []).forEach((item) => {
      if (!item?.packed) return;
      const qty = Number(item.packedQty ?? item.quantity);
      if (qty <= 0) return;
      packedItems.push(item);
    });
  });
  if (packedItems.length === 0) return [];

  // Kiện CTHT cộng dồn qua nhiều kiện → so tổng số đã đóng với tổng số lượng
  // của TẤT CẢ kiện CTHT đã đóng, không so từng kiện riêng lẻ.
  const incrementalExpected = new Map<string, number>();
  packedItems.forEach((item) => {
    resolvePackingItemTargets(item, pool, projectCode).forEach((t) => {
      if (!t.incremental) return;
      incrementalExpected.set(
        t.entry.id,
        (incrementalExpected.get(t.entry.id) || 0) + t.packedQty,
      );
    });
  });

  const unsynced: PackingItemRef[] = [];
  const seen = new Set<string>();
  for (const item of packedItems) {
    const key = `${item.id || ''}|${item.instanceIndex ?? ''}|${item.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const targets = resolvePackingItemTargets(item, pool, projectCode);
    let synced = targets.length > 0;
    for (const target of targets) {
      if (target.incremental) {
        const qty = Number(target.entry.quantity) || 0;
        const expected = Math.min(
          qty,
          incrementalExpected.get(target.entry.id) || target.packedQty,
        );
        synced = countPackedInstances(target.entry) >= expected;
      } else {
        synced = isPackingTargetComplete(
          target.entry,
          target.packedQty,
          target.instanceIndices,
        );
      }
      if (!synced) break;

      // Kiện đã pass đủ → mặc định giao nhận đủ cho phần đã đóng gói
      // (packedCount đã bao gồm instance pass QC Đóng Gói).
      const targetQty = Number(target.entry.quantity) || 0;
      const received = Number(target.entry.receivedQuantity) || 0;
      const expectedReceived = Math.min(
        targetQty,
        countPackedInstances(target.entry),
      );
      if (received < expectedReceived) {
        synced = false;
        break;
      }

      // Kiện Thùng: khi toàn bộ kiện cha đã đóng thì cấu kiện con phải được
      // pass bù + nhận đủ, nếu không vẫn tính là chưa đồng bộ.
      const children = pool.filter((e) => e.parentId === target.entry.id);
      if (children.length > 0) {
        const parentQty = Number(target.entry.quantity) || 1;
        if (countPackedInstances(target.entry) >= parentQty) {
          synced = children.every((child) => {
            const childQty = Number(child.quantity) || 1;
            if (!isPackingTargetComplete(child, childQty)) return false;
            // Con đã pass đủ nhưng chưa giao nhận → vẫn phải bù giao nhận.
            const received = Number(child.receivedQuantity) || 0;
            return received >= Math.min(childQty, countPackedInstances(child));
          });
          if (!synced) break;
        }
      }
    }
    if (!synced) unsynced.push(item);
  }
  return unsynced;
}

function makeStage(
  existing: any,
  stage: QcStageField,
  opts: BuildPackPatchOptions,
  now: Date,
  note: string,
  passedQty: number,
) {
  if (existing && existing.status === 'pass') return existing;
  return {
    status: 'pass' as const,
    date: now,
    by: opts.label,
    role: opts.role || '',
    notes: stage === 'qcPack' ? 'Duyệt Đóng Gói hoàn tất' : note,
    passedQty,
    photos: existing?.photos || [],
  };
}

function appendPassLogs(
  logs: any[] | undefined,
  opts: BuildPackPatchOptions,
  now: Date,
  note: string,
) {
  let next = Array.isArray(logs) ? [...logs] : [];
  QC_STAGE_FIELDS.forEach((stage) => {
    const key = STAGE_LOG_KEY[stage];
    if (!next.some((l: any) => l?.stage === key && l.status === 'pass')) {
      next = next.filter((l: any) => l?.stage !== key);
      next.push({
        stage: key,
        status: 'pass',
        date: now,
        by: opts.label,
        notes: note,
      });
    }
  });
  return next;
}

/**
 * Payload cập nhật 1 module khi `packedQty` đơn vị của nó vừa được đóng gói xong.
 * Trả về `null` nếu không có gì để cập nhật.
 */
export function buildPackCompletionPatch(
  entry: ProjectEntry,
  packedQty: number,
  opts: BuildPackPatchOptions,
): Record<string, any> | null {
  const qty = Number(entry.quantity) || 1;
  const target = Math.min(Math.max(Number(packedQty) || 0, 0), qty);
  if (target <= 0) return null;

  const now = opts.now || new Date();
  const note = opts.note || 'Tự động pass bù do hoàn tất đóng gói';
  const prevReceived = Number(entry.receivedQuantity) || 0;
  const instances = getModuleInstances(entry);
  const data: Record<string, any> = {};
  let changed = false;

  if (instances.length > 0) {
    const indexSet =
      opts.instanceIndices && opts.instanceIndices.length > 0
        ? new Set(opts.instanceIndices)
        : null;

    const scope = indexSet
      ? instances.filter((i) => indexSet.has(i.instanceIndex))
      : instances;
    const alreadyPackedInScope = scope.filter(isInstancePacked).length;
    const alreadyPackedTotal = instances.filter(isInstancePacked).length;
    // Kiện gắn instance cụ thể / kiểu "tổng đã đóng": chỉ đánh dấu thêm cho đủ.
    // Kiện CTHT (incremental): mỗi kiện đóng thêm packedQty đơn vị.
    const remaining = opts.incremental
      ? target
      : Math.max(0, target - alreadyPackedInScope);
    // Instance cần đánh dấu đóng gói mới (theo số kiện vừa đóng).
    const newlyTargets = scope
      .filter((i) => !isInstancePacked(i))
      .slice(0, remaining);
    // Instance ĐÃ đánh dấu đóng gói nhưng QC (nhất là Đóng Gói) chưa pass — ví dụ
    // dữ liệu cũ hoặc luồng Excel chỉ set packStatus = done. Luôn pass bù cho
    // những instance này, nếu không module sẽ mắc kẹt "đã đóng gói mà chưa pass".
    const repairTargets = scope.filter(
      (i) =>
        isInstancePacked(i) &&
        (i.packStatus !== 'done' || !isInstanceQcFullyPassed(i)),
    );
    const targets = [...newlyTargets, ...repairTargets];
    const targetSet = new Set(targets);
    if (targets.length > 0) changed = true;
    let newlyPacked = 0;

    data.instances = instances.map((inst) => {
      if (!targetSet.has(inst)) return inst;
      if (!isInstancePacked(inst)) newlyPacked += 1;
      const next: any = { ...inst, packStatus: 'done' };
      QC_STAGE_FIELDS.forEach((stage) => {
        next[stage] = makeStage(next[stage], stage, opts, now, note, 1);
      });
      next.qcLogs = appendPassLogs(next.qcLogs, opts, now, note);
      next.qcDone = true;
      return next;
    });

    const packedTotal = alreadyPackedTotal + newlyPacked;
    const nextReceived = Math.min(
      qty,
      Math.max(
        prevReceived,
        opts.incremental ? packedTotal : Math.max(target, packedTotal),
      ),
    );
    if (nextReceived > prevReceived) data.receivedQuantity = nextReceived;
    data.status = nextReceived >= qty ? 'Đóng Gói' : 'Đang Đóng Gói';
  } else {
    // Module không có instance (moduleType 'bo') → QC nằm ở cấp module.
    const stageChanged = QC_STAGE_FIELDS.some(
      (stage) => (entry as any)[stage]?.status !== 'pass',
    );
    if (stageChanged) changed = true;
    QC_STAGE_FIELDS.forEach((stage) => {
      data[stage] = makeStage((entry as any)[stage], stage, opts, now, note, target);
    });
    // Module đã pass đủ từ trước → mặc định giao nhận đủ.
    const fullyPassed = isInstancePacked(entry) && isInstanceQcFullyPassed(entry);
    const nextReceived = Math.min(
      qty,
      Math.max(prevReceived, fullyPassed ? qty : target),
    );
    if (nextReceived > prevReceived) data.receivedQuantity = nextReceived;
    data.status = nextReceived >= qty ? 'Đóng Gói' : 'Đang Đóng Gói';
  }

  if (data.status !== entry.status) changed = true;
  if (data.receivedQuantity != null) changed = true;
  // Không có gì thay đổi → không ghi để tránh vòng lặp / ghi thừa.
  if (!changed) return null;

  const history = Array.isArray(entry.statusHistory)
    ? [...entry.statusHistory]
    : [];
  const statusText = `Đóng Gói: PASS (Tự động pass bù - ${opts.label})`;
  if (!history.length || !String(history[history.length - 1]).includes('Tự động pass bù')) {
    history.push(`${statusText}|${now.getTime()}`);
  }
  const finalReceived = data.receivedQuantity ?? prevReceived;
  if (data.receivedQuantity != null && finalReceived > prevReceived) {
    history.push(
      `Giao Nhận - Đã nhận ${finalReceived}/${qty} (Tự động theo đóng gói - ${opts.label})|${now.getTime()}`,
    );
  }
  data.statusHistory = history;

  return data;
}

/** Đọc module mới nhất (state có thể cũ sau khi kiện trước vừa ghi). */
async function loadLatestEntry(entry: ProjectEntry): Promise<ProjectEntry> {
  try {
    const configId =
      entry.configId || (await findProjectConfigId(entry.projectCode || ''));
    if (!configId) return entry;
    const snap = await getDoc(
      doc(db, 'projectConfigs', configId, 'modules', entry.id),
    );
    if (snap.exists()) {
      return {
        ...(entry as any),
        ...(snap.data() as any),
        id: entry.id,
        configId,
      } as ProjectEntry;
    }
    return { ...(entry as any), configId } as ProjectEntry;
  } catch {
    /* dùng entry từ state */
  }
  return entry;
}

async function writePackCompletion(
  entry: ProjectEntry,
  packedQty: number,
  opts: BuildPackPatchOptions,
): Promise<{ ok: boolean; entry?: ProjectEntry }> {
  try {
    const latest = await loadLatestEntry(entry);
    if (!latest.configId) return { ok: false };

    const patch = buildPackCompletionPatch(latest, packedQty, opts);
    if (!patch) return { ok: false };
    await updateProjectModule(entry.id, patch, entry.projectCode);
    return {
      ok: true,
      entry: {
        ...latest,
        ...patch,
        id: latest.id,
        configId: latest.configId,
      } as ProjectEntry,
    };
  } catch (err) {
    console.error('Lỗi hoàn tất đóng gói module', entry.moduleCode, err);
    return { ok: false };
  }
}

export interface PackCompletionOutcome {
  updatedModuleIds: string[];
  updatedModuleCodes: string[];
  /** Module sau khi đã ghi (dùng cập nhật state, tránh phải tải lại). */
  updatedEntries: ProjectEntry[];
}

/**
 * Logic nền của một kiện: pass bù + giao nhận cho chính kiện, cấu kiện con của
 * kiện Thùng và từng CTHT nằm trong kiện CTHT.
 *
 * UI KHÔNG gọi trực tiếp hàm này — dùng `completePackingItem` (một kiện) hoặc
 * `syncPackingItemStates` (loạt thay đổi từ Excel) để mọi luồng đi chung một
 * đường và không lệch dữ liệu.
 */
export async function applyPackingCompletionForItem(
  item: PackingItemRef,
  entries: ProjectEntry[],
  projectCode: string,
  user: PackCompletionUser,
  options?: { note?: string; packChildren?: boolean },
): Promise<PackCompletionOutcome> {
  const packChildren = options?.packChildren !== false;
  const projectEntries = entries.filter(
    (e) => !projectCode || e.projectCode === projectCode,
  );
  const targets = resolvePackingItemTargets(item, projectEntries, projectCode);

  const jobs: Array<{
    entry: ProjectEntry;
    packedQty: number;
    instanceIndices?: number[];
    incremental?: boolean;
    note?: string;
  }> = [];

  for (const target of targets) {
    jobs.push({
      entry: target.entry,
      packedQty: target.packedQty,
      instanceIndices: target.instanceIndices,
      incremental: target.incremental,
    });

  }

  const updated: ProjectEntry[] = [];
  for (const job of jobs) {
    const res = await writePackCompletion(job.entry, job.packedQty, {
      ...user,
      note: job.note || options?.note,
      instanceIndices: job.instanceIndices,
      incremental: job.incremental,
    });
    if (res.ok) updated.push(res.entry || job.entry);
  }

  // Kiện Thùng: cấu kiện con nằm trong kiện → chỉ pass bù khi TOÀN BỘ kiện Thùng
  // đã đóng xong. Đọc lại module vì state có thể cũ sau khi vừa ghi ở trên.
  if (packChildren) {
    for (const target of targets) {
      const children = projectEntries.filter(
        (e) => e.parentId === target.entry.id,
      );
      if (children.length === 0) continue;
      const fresh = await loadLatestEntry(target.entry);
      const parentQty = Number(fresh.quantity) || 1;
      if (countPackedInstances(fresh) < parentQty) continue;
      for (const child of children) {
        const res = await writePackCompletion(
          child,
          Number(child.quantity) || 1,
          {
            ...user,
            note: `Tự động pass bù theo Thùng cha ${fresh.moduleCode}`,
          },
        );
        if (res.ok) updated.push(res.entry || child);
      }
    }
  }

  return {
    updatedModuleIds: [...new Set(updated.map((e) => e.id))],
    updatedModuleCodes: [
      ...new Set(updated.map((e) => e.moduleCode).filter(Boolean) as string[]),
    ],
    updatedEntries: updated,
  };
}

export interface CompletePackingItemInput {
  /** Kiện trong phiếu đóng gói. */
  item: PackingItemRef;
  entries: ProjectEntry[];
  projectCode: string;
  user: PackCompletionUser;
  /** Số đơn vị vừa đóng (mặc định `item.packedQty` → `item.quantity`). */
  packedQty?: number;
  /** Kiện Thùng: chỉ pass bù cấu kiện con khi đã đóng đủ cả Thùng. */
  packChildren?: boolean;
  note?: string;
}

/**
 * ĐIỂM VÀO DUY NHẤT khi một kiện hoàn tất đóng gói.
 *
 * Mọi luồng (đóng thủ công, bảng Excel, quét QR → xác nhận, đồng bộ ngầm) đều
 * gọi hàm này để tránh mỗi luồng ghi dữ liệu dự án một kiểu:
 *  - đánh dấu instance thuộc kiện đã đóng gói;
 *  - pass bù Trắng → Sơn → Hoàn Thiện → Đóng Gói cho đúng instance đó;
 *  - giao nhận đủ cho kiện (kể cả cấu kiện con của Thùng, CTHT trong kiện);
 *  - idempotent: kiện đã đồng bộ đủ thì không ghi gì.
 */
export async function completePackingItem(
  input: CompletePackingItemInput,
): Promise<PackCompletionOutcome> {
  const qty = Math.max(
    1,
    Number(
      input.packedQty ?? input.item.packedQty ?? input.item.quantity ?? 1,
    ) || 1,
  );
  return applyPackingCompletionForItem(
    { ...input.item, packed: true, packedQty: qty },
    input.entries,
    input.projectCode,
    input.user,
    { note: input.note, packChildren: input.packChildren },
  );
}

/** Một dòng thay đổi trạng thái đóng gói từ bảng Excel. */
export interface PackingItemStateChange {
  item: PackingItemRef;
  /** Trạng thái mới của kiện. */
  packed: boolean;
  packedQty?: number;
}

/** Bỏ đánh dấu đóng gói trên đúng các instance thuộc kiện (huỷ tích trong Excel). */
async function unmarkPackingItemInstances(
  item: PackingItemRef,
  entries: ProjectEntry[],
  projectCode?: string,
): Promise<ProjectEntry[]> {
  const targets = resolvePackingItemTargets(item, entries, projectCode);
  const updated: ProjectEntry[] = [];
  for (const target of targets) {
    // Kiện CTHT cộng dồn số lượng — không tự suy ngược được instance nào cần bỏ.
    if (target.incremental) continue;
    const latest = await loadLatestEntry(target.entry);
    const instances = getModuleInstances(latest);
    if (instances.length === 0) continue;

    // Chỉ bỏ đánh dấu trên ĐÚNG instance của kiện. Trước đây khi kiện không ghi
    // instance, code lấy N instance ĐẦU TIÊN của module → hạ nhầm instance của
    // kiện khác và làm mất trạng thái đã đóng gói. Nay:
    //  - kiện có instance → dùng đúng index đó;
    //  - không có → chỉ bỏ khi không thể nhầm (module 1 instance, hoặc số instance
    //    đang đóng đúng bằng số cần bỏ); còn lại bỏ qua thay vì đoán.
    const explicitIndices =
      target.instanceIndices && target.instanceIndices.length > 0
        ? target.instanceIndices
        : item.instanceIndex != null
          ? [item.instanceIndex]
          : null;

    let indices: Set<number>;
    if (explicitIndices) {
      indices = new Set<number>(explicitIndices);
    } else {
      const soBo = Math.max(1, Number(item.packedQty ?? item.quantity ?? 1) || 1);
      const doneInstances = instances.filter(
        (i: any) => i.packStatus === 'done' || i.packStatus === 'packed',
      );
      if (doneInstances.length > soBo) continue;
      indices = new Set<number>(doneInstances.map((i) => i.instanceIndex));
    }
    if (indices.size === 0) continue;

    // QC đã pass giữ nguyên (bằng chứng lịch sử), chỉ hạ cờ đóng gói.
    const nextInstances = instances.map((inst: any) =>
      indices.has(inst.instanceIndex) &&
      (inst.packStatus === 'done' || inst.packStatus === 'packed')
        ? { ...inst, packStatus: 'pending' }
        : inst,
    );
    const changed = nextInstances.some(
      (inst, i) => inst.packStatus !== instances[i].packStatus,
    );
    if (!changed) continue;

    await updateProjectModule(
      latest.id,
      { instances: nextInstances },
      latest.projectCode,
    );
    updated.push({
      ...latest,
      instances: nextInstances,
    } as ProjectEntry);
  }
  return updated;
}

/**
 * Đồng bộ một loạt thay đổi đóng gói (bảng Excel: tích đóng mới + bỏ tích) sang
 * dự án qua cùng một logic hoàn tất.
 */
export async function syncPackingItemStates(
  changes: PackingItemStateChange[],
  entries: ProjectEntry[],
  projectCode: string,
  user: PackCompletionUser,
  options?: { note?: string },
): Promise<PackCompletionOutcome> {
  const updatedById = new Map<string, ProjectEntry>();

  // Bỏ tích trước để không bị bước hoàn tất bên dưới pass bù lại.
  for (const change of changes) {
    if (change.packed) continue;
    const updated = await unmarkPackingItemInstances(
      change.item,
      entries,
      projectCode,
    );
    updated.forEach((e) => updatedById.set(e.id, e));
  }

  for (const change of changes) {
    if (!change.packed) continue;
    const outcome = await completePackingItem({
      item: change.item,
      entries,
      projectCode,
      user,
      packedQty: change.packedQty,
      note: options?.note,
    });
    outcome.updatedEntries.forEach((e) => updatedById.set(e.id, e));
  }

  const updatedEntries = [...updatedById.values()];
  return {
    updatedModuleIds: updatedEntries.map((e) => e.id),
    updatedModuleCodes: [
      ...new Set(updatedEntries.map((e) => e.moduleCode).filter(Boolean) as string[]),
    ],
    updatedEntries,
  };
}

/**
 * Đồng bộ ngầm toàn bộ phiếu đóng gói của 1 dự án: dò các kiện đã đóng nhưng
 * module chưa được pass/ghi nhận đủ rồi pass bù (idempotent, chỉ ghi khi lệch).
 * Dùng khi mở chi tiết dự án để tránh trường hợp module đã đóng gói bên Đóng Gói
 * mà bên dự án vẫn chưa pass Đóng Gói.
 */
export async function syncProjectPackingCompletion(
  lists: PackingListRef[] | null | undefined,
  entries: ProjectEntry[],
  projectCode: string,
  user: PackCompletionUser,
  options?: { onProgress?: (done: number, total: number) => void },
): Promise<PackCompletionOutcome> {
  const unsynced = findUnsyncedPackingItems(lists, entries, projectCode);
  const updatedById = new Map<string, ProjectEntry>();
  if (unsynced.length === 0) {
    return { updatedModuleIds: [], updatedModuleCodes: [], updatedEntries: [] };
  }

  options?.onProgress?.(0, unsynced.length);
  let working = entries;
  let processed = 0;
  for (const item of unsynced) {
    const outcome = await completePackingItem({
      item,
      entries: working,
      projectCode,
      user,
      note: 'Tự động đồng bộ khi mở chi tiết dự án',
    });
    outcome.updatedEntries.forEach((e) => updatedById.set(e.id, e));
    if (updatedById.size > 0) {
      working = working.map((e) => updatedById.get(e.id) || e);
    }
    processed += 1;
    options?.onProgress?.(processed, unsynced.length);
  }

  const updatedEntries = [...updatedById.values()];
  return {
    updatedModuleIds: updatedEntries.map((e) => e.id),
    updatedModuleCodes: [
      ...new Set(updatedEntries.map((e) => e.moduleCode).filter(Boolean) as string[]),
    ],
    updatedEntries,
  };
}
