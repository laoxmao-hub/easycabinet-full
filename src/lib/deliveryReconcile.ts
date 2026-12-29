/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * KIỂM TRA GIAO NHẬN — tính lại số lượng nhận của module DỰA TRÊN PHIẾU GIAO.
 *
 * Quy tắc nghiệp vụ (do người dùng xác nhận):
 *  - Kết quả CẬP NHẬT LẠI TỪ ĐẦU, KHÔNG phụ thuộc `receivedQuantity` đã có trong dự án:
 *    module có dòng trong danh sách giao thì số nhận mới = tổng số đã kiểm (checkedQty)
 *    của các dòng đó (dòng phiếu giao hoàn tất → tính cả số lượng dòng), chặn trần theo
 *    `quantity` của module.
 *  - Cá thể (instance) được chọn lại y hệt: ưu tiên cá thể đã quét trên phiếu giao,
 *    sau đó lấy theo thứ tự index cho đủ số nhận — cá thể vượt quá số nhận mới bị đặt
 *    về `chưa giao` (log giao nhận cũ vẫn giữ làm lịch sử).
 *  - Module KHÔNG có dòng nào trong danh sách giao → KHÔNG bị đụng tới.
 *  - Dòng phiếu giao không ghép được với module nào của dự án → báo lại, không im lặng.
 *
 * Toàn bộ hàm ở đây thuần (không Firestore) để test được; phần ghi dữ liệu nằm ở màn hình.
 */

import { getModuleInstances } from '../types';
import type { ModuleInstance, ProjectEntry } from '../types';
import { findScanInstanceByScan, parseScanInstance } from './scanInstanceUtil';
import { resolveShipLineModule, instanceKey, type ShipLineLike, type DeliveryLog } from './receiveFromShipOrder';

/** Một dòng phiếu giao khi tra cứu (kèm thông tin của phiếu chứa nó) */
export interface ReconcileLine extends ShipLineLike {
  /** Số phiếu giao chứa dòng này (chỉ dùng để báo cáo) */
  sequenceNumber?: number;
  /** Đã kiểm nhận bao nhiêu trên phiếu giao */
  checkedQty?: number;
  /** Phiếu giao đã hoàn tất/đã kiểm đủ → tính cả số lượng dòng */
  orderCompleted?: boolean;
}

/** Số lượng MỘT dòng phiếu giao đóng góp vào số nhận của module */
export function lineReceivedQty(line: ReconcileLine): number {
  const qty = Math.max(0, Number(line.quantity) || 0);
  if (line.orderCompleted) return qty;
  const checked = Math.max(0, Number(line.checkedQty) || 0);
  return Math.min(checked, qty);
}

/** Nhãn dòng phiếu giao để báo cáo (gột đuôi "|N"/"-X/Y", giữ lại dạng "#X" đọc được) */
function lineLabel(line: ReconcileLine): string {
  const raw = (line.moduleCode || line.name || '').trim();
  const parsed = parseScanInstance(raw);
  const base = (parsed?.moduleCode || raw).trim();
  if (parsed?.index !== undefined) return `${base} #${parsed.index}`;
  const hash = raw.match(/#\s*([1-9][0-9]*)\s*$/);
  if (hash) return `${base} #${hash[1]}`;
  return base;
}

export interface ModuleReconcilePlan {
  entry: ProjectEntry;
  /** Các dòng phiếu giao ứng với module này */
  lines: ReconcileLine[];
  /** Tổng số nhận từ phiếu giao (chặn trần theo quantity) */
  countedQty: number;
  receivedBefore: number;
  receivedAfter: number;
  deliveredBefore: number;
  deliveredAfter: number;
  statusAfter: string;
  /** Có gì phải ghi xuống dự án không */
  changed: boolean;
  /** Payload ghi lên projectConfigs/{config}/modules/{id} */
  data: Record<string, any>;
}

export interface ProjectReconcilePlan {
  /** Chỉ gồm module CÓ dòng phiếu giao — module không có dòng không bị đụng tới */
  plans: ModuleReconcilePlan[];
  /** Dòng phiếu giao không ghép được module nào của dự án */
  unmatchedLines: { label: string; sequenceNumber?: number }[];
}

function statusFor(received: number, qty: number): string {
  if (received <= 0) return 'Giao Nhận - Chưa nhận';
  if (qty > 0 && received >= qty) return 'Giao Nhận - Đã nhận';
  return 'Giao Nhận - Đang nhận';
}

/**
 * Tính lại giao nhận cho MỘT module từ các dòng phiếu giao của nó.
 * Nhập liệu thuần dữ liệu — không đọc/cộng dồn trạng thái cũ của dự án để ra kết quả.
 */
export function planModuleReconcile(
  entry: ProjectEntry,
  lines: ReconcileLine[],
  log?: DeliveryLog,
): ModuleReconcilePlan {
  const instances = getModuleInstances(entry);
  const qty = Number(entry.quantity) || 0;

  const countedQty = lines.reduce((sum, line) => sum + lineReceivedQty(line), 0);
  const want = qty > 0 ? Math.min(countedQty, qty) : countedQty;

  // Chọn cá thể cho số nhận mới:
  //  1) cá thể đã quét trên từng dòng (scannedInstanceIds),
  //  2) cá thể ứng với index ngay trong mã dòng ("...|2", "... #1/3", "...-1/3"),
  //  3) lấy tiếp theo thứ tự index cho đủ số nhận.
  const chosen: string[] = [];
  const taken = new Set<string>();

  for (const line of lines) {
    let left = lineReceivedQty(line);
    const takeKey = (key?: string) => {
      if (!key || taken.has(key) || left <= 0 || chosen.length >= want) return;
      taken.add(key);
      chosen.push(key);
      left--;
    };
    const resolveKey = (scan?: string | null) => {
      const inst =
        findScanInstanceByScan(scan, instances) ||
        instances.find(i => instanceKey(i) === scan || i.id === scan);
      return inst ? instanceKey(inst) : undefined;
    };

    for (const sid of line.scannedInstanceIds || []) {
      if (left <= 0 || chosen.length >= want) break;
      takeKey(resolveKey(sid));
    }

    const rawLine = (line.moduleCode || line.name || '').trim();
    if (left > 0 && typeof parseScanInstance(rawLine)?.index === 'number') {
      takeKey(resolveKey(rawLine));
    }
  }

  const byIndex = [...instances].sort((a, b) => (a.instanceIndex || 0) - (b.instanceIndex || 0));
  for (const inst of byIndex) {
    if (chosen.length >= want) break;
    const key = instanceKey(inst);
    if (taken.has(key)) continue;
    taken.add(key);
    chosen.push(key);
  }

  const deliveredBefore = instances.filter(i => i.delivered).length;
  const receivedBefore = Number(entry.receivedQuantity) || 0;

  const hasInstances = instances.length > 0;
  const receivedAfter = hasInstances ? chosen.length : want;

  const instancesAfter: ModuleInstance[] = instances.map(inst => {
    const shouldBe = taken.has(instanceKey(inst));
    if (shouldBe && !inst.delivered && log) {
      return { ...inst, delivered: true, deliveryLogs: [...(inst.deliveryLogs || []), log] };
    }
    // Đặt lại flag theo kết quả tra cứu — log cũ vẫn giữ làm lịch sử
    return { ...inst, delivered: shouldBe };
  });
  const deliveredAfter = instancesAfter.filter(i => i.delivered).length;

  const statusAfter = statusFor(receivedAfter, qty);

  const data: Record<string, any> = {};
  if (receivedAfter !== receivedBefore) data.receivedQuantity = receivedAfter;
  const instChanged = instancesAfter.some(
    (inst, idx) =>
      inst.delivered !== instances[idx].delivered ||
      (inst.deliveryLogs || []).length !== (instances[idx].deliveryLogs || []).length,
  );
  if (hasInstances && instChanged) {
    data.instances = instancesAfter;
  }
  if (statusAfter !== (entry.status || '')) {
    data.status = statusAfter;
    const history = [...(entry.statusHistory || [])];
    if (!history.length || history[history.length - 1].split('|')[0] !== statusAfter) {
      history.push(`${statusAfter}|${Date.now()}`);
    }
    data.statusHistory = history;
  }

  return {
    entry,
    lines,
    countedQty: want,
    receivedBefore,
    receivedAfter,
    deliveredBefore,
    deliveredAfter,
    statusAfter,
    changed: Object.keys(data).length > 0,
    data,
  };
}

/**
 * Lập KẾ HOÀCH đồng bộ giao/nhận cho TOÀN BỘ module của một dự án:
 * ghép dòng phiếu giao → module (theo mã gốc, đúng dự án), tính lại từng module,
 * và thu nhận các dòng không ghép được để báo cáo.
 */
export function planProjectReconcile(params: {
  /** Module của dự án — nên đọc fresh từ Firestore */
  entries: ProjectEntry[];
  /** Mọi dòng của các phiếu giao liên quan */
  lines: ReconcileLine[];
  log?: DeliveryLog;
}): ProjectReconcilePlan {
  const { entries, lines } = params;

  const byEntryId = new Map<string, ReconcileLine[]>();
  const unmatchedLines: { label: string; sequenceNumber?: number }[] = [];

  for (const line of lines) {
    const resolved = resolveShipLineModule({ item: line, entries });
    if (resolved.entry) {
      const arr = byEntryId.get(resolved.entry.id) || [];
      arr.push(line);
      byEntryId.set(resolved.entry.id, arr);
    } else {
      unmatchedLines.push({ label: lineLabel(line), sequenceNumber: line.sequenceNumber });
    }
  }

  const plans: ModuleReconcilePlan[] = [];
  for (const entry of entries) {
    const entryLines = byEntryId.get(entry.id);
    if (!entryLines || entryLines.length === 0) continue; // không có dòng giao → không đụng tới
    plans.push(planModuleReconcile(entry, entryLines, params.log));
  }

  return { plans, unmatchedLines };
}