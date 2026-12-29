/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * TẠO PHIẾU NHẬN TỪ PHIẾU GIAO — chọn cá thể (instance) cần đánh dấu đã nhận.
 *
 * Một dòng phiếu giao có `quantity` cấu kiện. Khi bấm "Tạo phiếu nhận" phải nhận đủ
 * đúng số lượng đó, chứ không phải mỗi dòng chỉ 1 cá thể:
 *  - Dòng có `scannedInstanceIds` (đã quét từng tem) → nhận đúng các cá thể đó.
 *  - Dòng có index trong mã (\"...|2\", \"... #1/2\", \"...-1/3\") → nhận cá thể theo index.
 *  - Dòng chỉ có số lượng → nhận lần lượt các cá thể CHƯA ĐƯỢC GIAO, tối đa `quantity`.
 * Phần chênh lệch khi dự án không còn đủ cá thể chưa giao được báo lại qua `shortage`
 * để phía gọi biết dòng phiếu giao chỉ được nhận một phần.
 */

import type { ModuleInstance, ProjectEntry } from '../types';
import { findScanInstanceByScan, parseScanInstance } from './scanInstanceUtil';
import { findModuleForScan, getOrderProjectScope, moduleBaseCode, type ScanLike } from './deliveryScanResolve';

export interface ReceiveTargets {
  /** id cá thể (instanceId || id) cần đánh dấu đã nhận — giữ đúng thứ tự chọn */
  targetIds: string[];
  /** Số cá thể tìm thấy thật trong module (để biết id nào là dữ liệu cũ không còn tồn tại) */
  matchedCount: number;
  /** Số lượng phiếu giao yêu cầu nhưng module không còn cá thể chưa giao để nhận */
  shortage: number;
}

export function instanceKey(inst: ModuleInstance): string {
  return inst.instanceId || inst.id;
}

/**
 * Chọn (các) cá thể cần nhận cho MỘT dòng phiếu giao.
 * `instances` là danh sách cá thể hiện tại của module trong dự án.
 */
export function pickReceiveTargets(params: {
  scannedInstanceIds?: string[] | null;
  rawCode?: string | null;
  quantity?: number;
  instances?: ModuleInstance[] | null;
}): ReceiveTargets {
  const instances = params.instances || [];
  const wanted = Math.max(1, Number(params.quantity) || 1);
  const targetIds: string[] = [];
  const push = (v?: string) => {
    if (v && !targetIds.includes(v)) targetIds.push(v);
  };

  let matchedCount = 0;

  const explicitIds = (params.scannedInstanceIds || []).filter(Boolean) as string[];
  if (explicitIds.length > 0) {
    for (const sid of explicitIds) {
      const inst =
        findScanInstanceByScan(sid, instances) ||
        instances.find(i => instanceKey(i) === sid || i.id === sid);
      if (inst) {
        matchedCount++;
        push(instanceKey(inst));
      } else {
        // Mã quét cũ không còn khớp cá thể nào → vẫn giữ lại để không mất dấu
        push(sid);
      }
    }
    return { targetIds, matchedCount, shortage: Math.max(0, wanted - targetIds.length) };
  }

  const parsedIndex = parseScanInstance(params.rawCode)?.index;
  if (typeof parsedIndex === 'number') {
    const inst =
      findScanInstanceByScan(params.rawCode, instances) ||
      instances.find(i => i.instanceIndex === parsedIndex || i.tempLabelIndex === parsedIndex);
    if (inst) {
      matchedCount++;
      push(instanceKey(inst));
    } else {
      push(`${parseScanInstance(params.rawCode)?.moduleCode || params.rawCode}|${parsedIndex}`);
    }
    return { targetIds, matchedCount, shortage: Math.max(0, wanted - targetIds.length) };
  }

  // Không có thông tin cá thể → nhận lần lượt các cá thể chưa giao, đủ theo số lượng
  for (const inst of instances) {
    if (targetIds.length >= wanted) break;
    if (inst.delivered) continue;
    matchedCount++;
    push(instanceKey(inst));
  }

  return { targetIds, matchedCount, shortage: Math.max(0, wanted - targetIds.length) };
}

export interface MarkDeliveredResult {
  instances: ModuleInstance[];
  /** Số cá thể thực sự chuyển từ chưa giao → đã giao trong lần này */
  deliveredCount: number;
}

/** Một dòng log giao nhận của cá thể */
export type DeliveryLog = NonNullable<ModuleInstance['deliveryLogs']>[number];

/** Dòng kiện trên phiếu giao/nhận — đủ trường cần để ghép module dự án */
export interface ShipLineLike {
  id?: string | null;
  moduleCode?: string | null;
  name?: string | null;
  /** Số lượng cấu kiện của dòng */
  quantity?: number | null;
  projectCode?: string | null;
  scannedInstanceIds?: string[] | null;
}

/**
 * GHÉP DÒNG PHIẾU GIAO VỚI MODULE TRONG DỰ ÁN (không cần Firestore).
 *
 * Mọi dòng phiếu giao BẮT BUỘC tìm được đúng module trong dự án:
 *  1) theo id dòng kiện (nếu cùng dự án),
 *  2) theo mã parse (findModuleForScan: gột "|N", "#X/Y", "-X/Y", prefix "N.", ghép đầu_cuối),
 *  3) cuối cùng so MÃ GỐC đã gột sạch (case-insensitive) — không so chuỗi tuyệt đối nữa.
 * Ưu tiên dòng thuộc đúng dự án của phiếu trước, sau đó mới mở rộng toàn dự án.
 */
export function resolveShipLineModule(params: {
  item?: ShipLineLike | null;
  order?: { projectCode?: string | null; items?: { projectCode?: string | null }[] | null } | null;
  entries?: ProjectEntry[] | null;
}): { entry: ProjectEntry | undefined; baseCode: string; index?: number; scope?: string } {
  const entries: ProjectEntry[] = params.entries || [];
  const item = params.item || {};
  const raw = (item.moduleCode || item.name || '').trim();
  const parsed = parseScanInstance(raw);
  const baseCode = ((parsed?.moduleCode || raw) as string).trim();
  const scope = (item.projectCode || getOrderProjectScope(params.order) || '').trim() || undefined;

  const scanLike: ScanLike = {
    rawCode: raw,
    moduleCode: raw,
    matchedId: item.id || undefined,
    instanceId: item.scannedInstanceIds?.[0] || undefined,
    projectCode: item.projectCode || undefined,
  };
  const byId = item.id ? entries.find(e => e.id === item.id) : undefined;
  const sameScope = (e?: ProjectEntry) => !!e && (!scope || e.projectCode === scope);
  const byBase = (scoped: boolean) =>
    entries.find(e => sameScope(e) === scoped && moduleBaseCode(e.moduleCode) === moduleBaseCode(baseCode));

  const entry =
    (sameScope(byId) ? byId : undefined) ||
    findModuleForScan(scanLike, entries, { scope, projectCode: item.projectCode }) ||
    byBase(true) ||
    findModuleForScan(scanLike, entries, { projectCode: item.projectCode }) ||
    byBase(false) ||
    byId;

  return { entry, baseCode, index: parsed?.index, scope };
}

/**
 * CÂN BẰNG `receivedQuantity` CỦA MODULE sau khi đánh dấu cá thể đã nhận.
 *
 * Số lượng trong dự án PHẢI khớp với thực tế:
 *  - Lấy max giữa (số đã nhận trước đó + số vừa đánh dấu) và TỔNG CÁ THỂ đang `delivered`,
 *    nên dữ liệu cũ lệch (cá thể đã đánh dấu nhưng receivedQuantity chưa tăng, hoặc ngược lại)
 *    được tự sửa về đúng khi có phiếu nhận đi qua module này.
 *  - Không bao giờ vượt quá `quantity` của module (số lượng phải phù hợp với dự án).
 *  - Module không có instances (dòng bộ/CTHT) → chỉ cộng dồn + chặn trần theo quantity.
 */
export function calcModuleReceiveUpdate(params: {
  /** Danh sách cá thể SAU khi đã đánh dấu (null/[] → module không theo dõi cá thể) */
  instances?: ModuleInstance[] | null;
  prevReceived?: number;
  /** Số cá thể vừa chuyển sang delivered (hoặc quantity dòng phiếu nếu module không có instances) */
  newlyMarked?: number;
  moduleQuantity?: number;
}): number {
  const instances = params.instances;
  const prev = Math.max(0, Number(params.prevReceived) || 0);
  const added = Math.max(0, Number(params.newlyMarked) || 0);
  const qty = Number(params.moduleQuantity) || 0;

  let next = prev + added;
  if (instances && instances.length > 0) {
    const deliveredTotal = instances.filter(i => i.delivered).length;
    next = Math.max(next, deliveredTotal);
  }
  if (qty > 0) next = Math.min(next, qty);
  return next;
}

/** Đánh dấu đã nhận cho các cá thể trong `targetIds`, ghi log giao nhận vào từng cá thể */
export function markInstancesDelivered(
  instances: ModuleInstance[],
  targetIds: string[],
  log: DeliveryLog,
): MarkDeliveredResult {
  let deliveredCount = 0;
  const updated = instances.map(inst => {
    const key = instanceKey(inst);
    if (!targetIds.includes(key) && !targetIds.includes(inst.id)) return inst;
    if (inst.delivered) return inst;
    deliveredCount++;
    return { ...inst, delivered: true, deliveryLogs: [...(inst.deliveryLogs || []), log] };
  });
  return { instances: updated, deliveredCount };
}
