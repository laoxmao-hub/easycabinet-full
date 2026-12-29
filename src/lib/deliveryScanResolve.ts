/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * QUÉT QR THÊM KIỆN VÀO PHIẾU GIAO / PHIẾU NHẬN — logic dùng chung.
 *
 * Đây là bản tách ra từ app cũ đang chạy đúng (Downloads/easycabinet), giữ nguyên ngữ nghĩa:
 *  1. `splitHashSuffix` / `resolveScannedInstanceId`: QR có thể là mã thô "|N", tem "#X/Y",
 *     Excel "-X/Y" hoặc instanceId đã chuẩn hóa → luôn quy về ĐÚNG cá thể thứ X của module,
 *     không "gộp mù" sang cá thể khác. Chỉ khi QR không mang định danh mới lấy cá thể chưa giao
 *     (ưu tiên cá thể chưa nằm trong phiếu đang soạn).
 *  2. `getOrderProjectScope` / `withinScope` / `findModuleForScan`: phiếu đang chọn dự án nào thì
 *     chỉ khớp module thuộc dự án đó — tránh 2 dự án trùng mã module lấy nhầm thông tin.
 *  3. `planShipOrderSync`: phân bổ số lượng đã nhận vào đúng DÒNG của phiếu giao
 *     (dòng thứ X khi có nhiều dòng trùng tên + QR "#X/Y"), chỉ trong phiếu cùng dự án.
 */

import type { ProjectEntry } from '../types';
import { parseScanInstance, sameScanInstance } from './scanInstanceUtil';

/** Dữ liệu tối thiểu của một lần quét (khớp ScannedResult của ScannerModal) */
export interface ScanLike {
  rawCode?: string | null;
  moduleCode?: string | null;
  instanceId?: string | null;
  /** Mã module đã parse từ QR (ScannerModal) */
  parsedModuleId?: string | null;
  /** id module ScannerModal ghép được */
  matchedId?: string | null;
  /** Mã dự án ScannerModal ghép được */
  projectCode?: string | null;
}

/** Cá thể tối thiểu cần cho việc đối chiếu */
export interface InstanceLike {
  id: string;
  instanceId?: string;
  instanceIndex?: number;
  tempLabelIndex?: number;
  delivered?: boolean;
}

export interface ResolvedScanInstance {
  instanceId?: string;
  /** QR mang "#X/Y" (kiện thứ X trong các kiện trùng tên) */
  fromHash: boolean;
  /** index của cá thể đã chọn (nếu xác định được) */
  instanceIndex?: number;
}

/** Tách "CODE #X/Y" → mã gốc + X (không có hậu tố → hashIndex null) */
export function splitHashSuffix(code?: string | null): { base: string; hashIndex: number | null } {
  const raw = (code || '').trim();
  const m = raw.match(/^(.*?)\s*#(\d+)\s*\/\s*\d+\s*$/);
  if (!m) return { base: raw, hashIndex: null };
  return { base: m[1].trim(), hashIndex: parseInt(m[2], 10) };
}

function instanceKey(inst: InstanceLike): string {
  return inst.instanceId || inst.id;
}

function instIndex(inst?: InstanceLike | null): number | undefined {
  if (!inst) return undefined;
  return inst.instanceIndex || inst.tempLabelIndex;
}

/**
 * Quy mã quét về ĐÚNG cá thể của module.
 * Thứ tự: instanceId từ QR → hậu tố "|N" → hậu tố "#X/Y" → cá thể chưa giao (ưu tiên chưa có trong phiếu).
 */
export function resolveScannedInstanceId(
  scan: ScanLike | null | undefined,
  instances: InstanceLike[] = [],
  excludeIds?: Set<string>,
): ResolvedScanInstance {
  const byId = (id?: string | null) => (id ? instances.find(i => i.instanceId === id || i.id === id) : undefined);
  const byIndex = (idx?: number) =>
    idx ? instances.find(i => instIndex(i) === idx) : undefined;

  const raw = (scan?.rawCode || scan?.moduleCode || '').trim();
  const hashIndex = splitHashSuffix(raw).hashIndex ?? parseScanInstance(raw)?.index ?? null;

  // 1) instanceId đã được ScannerModal chuẩn hóa
  const direct = byId(scan?.instanceId);
  if (direct) {
    return {
      instanceId: instanceKey(direct),
      fromHash: splitHashSuffix(raw).hashIndex != null,
      instanceIndex: instIndex(direct),
    };
  }

  // 2) hậu tố "|N" trong mã thô
  if (raw.includes('|')) {
    const tail = raw.split('|').pop()?.trim() || '';
    const tailIdx = /^\d+$/.test(tail) ? parseInt(tail, 10) : NaN;
    const inst = !isNaN(tailIdx) ? byIndex(tailIdx) : byId(tail);
    if (inst) return { instanceId: instanceKey(inst), fromHash: false, instanceIndex: instIndex(inst) };
  }

  // 3) hậu tố "#X/Y" (hai kiện trùng tên phân biệt bằng #1/2, #2/2)
  if (hashIndex != null) {
    const inst = byIndex(hashIndex);
    if (inst) return { instanceId: instanceKey(inst), fromHash: true, instanceIndex: instIndex(inst) };
  }

  // 4) Không có định danh → cá thể chưa giao, ưu tiên cá thể chưa nằm trong phiếu
  const isExcluded = (i: InstanceLike) => !!excludeIds?.has(instanceKey(i));
  const idle =
    instances.find(i => !i.delivered && !isExcluded(i)) ||
    instances.find(i => !i.delivered) ||
    instances[0];
  if (idle) {
    return { instanceId: instanceKey(idle), fromHash: false, instanceIndex: instIndex(idle) };
  }
  return { instanceId: undefined, fromHash: false };
}

/** Dự án đang chọn trên phiếu (UNASSIGNED/MULTI → suy từ các dòng kiện nếu đồng nhất) */
export function getOrderProjectScope(
  order?: { projectCode?: string | null; items?: { projectCode?: string | null }[] | null } | null,
): string | undefined {
  const direct = (order?.projectCode || '').trim();
  if (direct && direct !== 'UNASSIGNED' && direct !== 'MULTI') return direct;
  const codes = Array.from(new Set((order?.items || []).map(i => i.projectCode).filter(Boolean))) as string[];
  return codes.length === 1 ? codes[0] : undefined;
}

/** Giữ module chỉ khi thuộc dự án scope (không có scope → giữ nguyên) */
export function withinScope(entry: ProjectEntry | null | undefined, scope?: string): ProjectEntry | undefined {
  if (!entry) return undefined;
  return !scope || entry.projectCode === scope ? entry : undefined;
}

/**
 * Ghép module từ một lần quét: id → mã đã parse → mã thô đã gột (bỏ "|N", "-X/Y", prefix "N.",
 * bỏ dấu phẩy, ghép đầu_cuối), luôn trong phạm vi dự án của phiếu nếu có scope.
 */
export function findModuleForScan(
  scan: ScanLike | null | undefined,
  entries: ProjectEntry[] = [],
  opts: { scope?: string; projectCode?: string | null } = {},
): ProjectEntry | undefined {
  if (!scan) return undefined;
  const scope = opts.scope || undefined;
  const filter = scope || (opts.projectCode || undefined);
  const inScope = (e: ProjectEntry) => !scope || e.projectCode === scope;

  const byIdOrCode = (idOrCode?: string | null): ProjectEntry | undefined => {
    if (!idOrCode) return undefined;
    const byId = entries.find(e => e.id === idOrCode);
    if (byId && inScope(byId)) return byId;
    return entries.find(
      e => (e.moduleCode || '').toLowerCase() === idOrCode.toLowerCase() && (!filter || e.projectCode === filter),
    );
  };

  const direct = byIdOrCode(scan.matchedId) || byIdOrCode(scan.parsedModuleId);
  if (direct) return direct;

  let rawText = (scan.rawCode || scan.moduleCode || '').trim();
  if (!rawText) return undefined;
  if (rawText.includes('|')) rawText = rawText.split('|')[0].trim();

  // Bỏ hậu tố số lượng "-X/Y"
  const cleanCode = rawText.replace(/-\d+(\/\d+)?$/, '').trim();
  const step1Code = cleanCode.replace(/^\d+\./, '').replace(/,/g, '').trim();

  const found =
    entries.find(e => inScope(e) && (e.moduleCode || '').toLowerCase() === step1Code.toLowerCase()) ||
    (() => {
      const parts = step1Code.split('_');
      if (parts.length >= 2) {
        const step2Code = `${parts[0]}_${parts[parts.length - 1]}`;
        return entries.find(e => inScope(e) && (e.moduleCode || '').toLowerCase() === step2Code.toLowerCase());
      }
      return undefined;
    })() ||
    entries.find(e => inScope(e) && (e.moduleCode || '').toLowerCase() === cleanCode.toLowerCase()) ||
    undefined;

  return found;
}

/** Một dòng kiện của phiếu giao (đủ trường để phân bổ số lượng đã nhận) */
export interface ShipSyncItem {
  moduleCode?: string | null;
  quantity?: number;
  checkedQty?: number;
  scannedInstanceIds?: string[] | null;
  [key: string]: any;
}

export interface PlanShipSyncInput {
  /** Các dòng kiện của phiếu giao (sẽ được sao chép, không sửa tại chỗ) */
  items: ShipSyncItem[];
  moduleCode: string;
  qty: number;
  scannedInstanceIds?: string[];
  /** QR "#X/Y" → khoá vào đúng dòng thứ X trong các dòng trùng tên */
  targetHashIndex?: number;
}

export interface PlanShipSyncResult {
  items: ShipSyncItem[];
  /** Đã phân bổ được ít nhất 1 đơn vị */
  changed: boolean;
  /** Mọi dòng trong phiếu đã nhận đủ */
  allCompleted: boolean;
}

/**
 * Phân bổ số lượng vừa nhận vào các dòng kiện của phiếu giao:
 *  - Nhiều dòng trùng tên → chia lần lượt vào các dòng còn thiếu.
 *  - Có targetHashIndex → chỉ vào dòng thứ X (mỗi kiện một dòng, không lan sang dòng khác).
 */
/**
 * Mã gốc (lowercase) của một mã kiện: "BEP-T02|1" / "BEP-T02 #1/3" / "BEP-T02-1/3" → "bep-t02".
 * Dòng phiếu giao có thể lưu mã quét thô trong khi lúc quét nhận ta có mã module gốc —
 * mọi so khớp module phải dùng mã gốc, nếu không dòng có đuôi "|N"/"#X/Y" sẽ không khớp.
 */
export function moduleBaseCode(code?: string | null): string {
  return (parseScanInstance(code)?.moduleCode || '').trim().toLowerCase();
}

export function planShipOrderSync(input: PlanShipSyncInput): PlanShipSyncResult {
  const codeLower = moduleBaseCode(input.moduleCode);
  const matchedIdxs = !codeLower
    ? []
    : input.items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => moduleBaseCode(item.moduleCode) === codeLower);

  const nextItems: ShipSyncItem[] = input.items.map(item => ({ ...item }));
  if (!matchedIdxs.length) {
    return { items: nextItems, changed: false, allCompleted: false };
  }

  let targetIdxs = matchedIdxs;
  if (
    input.targetHashIndex && input.targetHashIndex > 0 &&
    matchedIdxs.length > 1 && input.targetHashIndex <= matchedIdxs.length
  ) {
    targetIdxs = [matchedIdxs[input.targetHashIndex - 1]];
  } else if (input.scannedInstanceIds?.length) {
    // QR mang định danh cá thể ("BEP-T02|2") → phải rơi vào ĐÚNG dòng của cá thể đó,
    // không được đổ vào dòng đầu tiên còn thiếu.
    const wanted = input.scannedInstanceIds.filter(Boolean);
    const byIds = matchedIdxs.filter(({ item }) =>
      (item.scannedInstanceIds || []).some((sid: string) => wanted.some(w => w === sid || sameScanInstance(w, sid))),
    );
    if (byIds.length) {
      targetIdxs = byIds;
    } else {
      const wantedIdx = parseScanInstance(wanted[0])?.index;
      const byCodeIdx = wantedIdx
        ? matchedIdxs.filter(({ item }) => parseScanInstance(item.moduleCode)?.index === wantedIdx)
        : [];
      if (byCodeIdx.length) targetIdxs = byCodeIdx;
    }
  }

  let qtyLeft = Math.max(0, input.qty || 0);
  for (const { idx } of targetIdxs) {
    if (qtyLeft <= 0) break;
    const item = nextItems[idx];
    const remaining = (item.quantity || 0) - (item.checkedQty || 0);
    if (remaining <= 0) continue;
    const add = Math.min(qtyLeft, remaining);
    qtyLeft -= add;
    const nextScannedIds = Array.from(new Set([
      ...(item.scannedInstanceIds || []),
      ...(input.scannedInstanceIds || []),
    ]));
    nextItems[idx] = { ...item, checkedQty: (item.checkedQty || 0) + add, scannedInstanceIds: nextScannedIds };
  }

  const changed = (input.qty || 0) - qtyLeft > 0;
  const allCompleted = nextItems.length > 0 && nextItems.every(i => (i.checkedQty || 0) >= (i.quantity || 0));
  return { items: nextItems, changed, allCompleted };
}

/**
 * Nhãn hiển thị cá thể của một dòng phiếu: "#X/Y" khi dòng ứng với đúng 1 cá thể
 * và module có nhiều hơn 1 cá thể (2 thùng giống nhau → #1/2, #2/2).
 */
export function instanceDisplaySuffix(
  item: { quantity?: number; scannedInstanceIds?: string[] | null; id?: string; moduleCode?: string | null },
  entries: ProjectEntry[] = [],
): string {
  if ((item.quantity || 0) !== 1) return '';
  const ids = item.scannedInstanceIds || [];
  if (ids.length !== 1) return '';
  const entry = entries.find(
    e => e.id === item.id ||
      (item.moduleCode && (e.moduleCode || '').toLowerCase() === item.moduleCode.toLowerCase()),
  );
  if (!entry) return '';
  const instances = (entry.instances || []) as InstanceLike[];
  if (instances.length < 2) return '';
  const inst = instances.find(i => ids.includes(instanceKey(i)));
  const idx = instIndex(inst);
  if (!idx) return '';
  const total = entry.quantity || instances.length;
  return ` #${idx}/${total}`;
}
