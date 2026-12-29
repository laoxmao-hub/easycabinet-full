/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * NHÃN CÁ THỂ TRÊN PHIẾU GIAO / PHIẾU NHẬN.
 *
 * Cùng một kiện được lưu ở nhiều dạng mã khác nhau tuỳ nguồn:
 *  - QR in thô:      "BEP-T02|1"      (đuôi "|N")
 *  - Tem tạm/Excel:  "BEP-T02 #1/3" / "CFS026_COTE.T1-1/3"
 * Trong khi đó nhãn hiển thị thống nhất phải là "#X/Y" để người dùng đọc được
 * ngay kiện nào trên tổng bao nhiêu. Vì vậy MỌI nơi hiển thị mã kiện đều đi qua
 * displayOrderItemCode() — nó tự tách mã gốc + index rồi ghép lại nhãn chuẩn.
 *
 * Hậu tố "#X/Y" chỉ có nghĩa khi module thực sự có nhiều cá thể:
 *   formatInstanceLabel('BEP-T03', 1, 1)   → 'BEP-T03'
 *   formatInstanceLabel('BEP-T02', 2, 3)   → 'BEP-T02 #2/3'
 *   formatInstanceLabel('BEP-T02', 2, undefined) → 'BEP-T02'  (không rõ số lượng thì không đoán)
 */

import { parseScanInstance } from './scanInstanceUtil';
import { buildQrPayload } from './qrParser';

/** Bỏ hậu tố "#X/1" (module một cá thể) khỏi nhãn đã lưu */
export function stripSingleInstanceSuffix(label?: string | null): string {
  if (!label) return '';
  const s = String(label).trim();
  const cleaned = s.replace(/\s*#\s*\d+\s*\/\s*1\s*$/, '').trim();
  return cleaned || s;
}

/**
 * NỘI DUNG QR CỦA TEM TẠM.
 *
 * Tem tạm in theo `instance.id` = "<mã cấu kiện>|<index>" — chuỗi này KHÔNG duy nhất khi
 * dự án có 2 cấu kiện CÙNG TÊN nhưng KHÁC KÍCH THƯỚC (2 module riêng, `instances` dùng
 * chung id). Khi đó 2 tem in ra 2 mã QR giống hệt nhau: nhìn như tem trùng, và quét tem
 * nào cũng ra cùng một module.
 *
 * Vì vậy khi mã cấu kiện bị trùng trong dự án, QR mang thêm ID của đúng module:
 *   "moduleId=<id module>|instanceId=<mã cấu kiện>|<index>"
 * (ScannerModal + parseQRCode đã đọc được dạng này: moduleId = id module).
 * Mã không trùng thì giữ nguyên dạng cũ để không đổi tem đang lưu hành.
 */
export function buildTempLabelQrContent(
  module: { id?: string | null; moduleCode?: string | null; moduleType?: string | null; projectCode?: string | null },
  instance: { id?: string | null; instanceIndex?: number | null },
  _isDuplicateCode?: boolean,
  projectCode?: string | null,
): string {
  const code = String(module?.moduleCode || '').trim();
  const isBo = module?.moduleType === 'bo';
  // Tem chuẩn EC1: luôn mang mã dự án + loại kiện + index nên không cần nhánh
  // "mã bị trùng" như trước — mọi tem đều tự phân biệt được với tem trùng mã.
  return buildQrPayload({
    page: 'TP',
    projectCode: String(projectCode || module?.projectCode || '').trim(),
    type: isBo ? 'B' : 'M',
    code,
    instanceIndex: isBo ? undefined : instance?.instanceIndex,
  });
}

/** Nhãn cá thể: chỉ ghép "#X/Y" khi module có nhiều hơn 1 cá thể */
export function formatInstanceLabel(
  code?: string | null,
  index?: number | null,
  total?: number | null,
): string {
  const base = String(code ?? '').trim();
  if (!base) return '';
  const totalNum = Number(total);
  const idxNum = Number(index);
  if (!Number.isFinite(totalNum) || totalNum <= 1) return stripSingleInstanceSuffix(base);
  if (!Number.isFinite(idxNum) || idxNum <= 0) return stripSingleInstanceSuffix(base);
  return `${stripSingleInstanceSuffix(base)} #${idxNum}/${totalNum}`;
}

/** Dòng phiếu giao/nhận (hoặc kiện đang soạn) — chỉ cần các trường dùng để dựng nhãn */
export interface OrderItemLabelSource {
  moduleCode?: string | null;
  name?: string | null;
  quantity?: number | null;
  /** Tổng số cá thể của module (nếu dòng đã lưu sẵn) */
  totalQty?: number | null;
  /** Cá thể đã quét — dùng để suy index khi mã không mang đuôi */
  scannedInstanceIds?: string[] | null;
}

/** Module trong dự án — nguồn chuẩn để biết một module có bao nhiêu cá thể */
export interface ModuleLabelSource {
  moduleCode?: string | null;
  name?: string | null;
  quantity?: number | null;
  /** Phân loại module ("Len, Filler" là nhóm cộng dồn số lượng) */
  classification?: string | null;
  instances?: Array<{ instanceId?: string | null; id?: string | null }> | null;
}

/**
 * Tra module trong dự án theo mã/tên của dòng phiếu giao/nhận.
 * Mã dòng có thể còn đuôi "|N" / "#X/Y" / "-X/Y" / prefix CNC → gột về mã gốc trước khi so.
 */
export function findModuleForOrderItem(
  item?: OrderItemLabelSource | null,
  modules?: ModuleLabelSource[] | null,
): ModuleLabelSource | undefined {
  if (!item) return undefined;
  const raw = String(item.moduleCode || item.name || '').trim();
  const lookup = (parseScanInstance(raw)?.moduleCode || raw).trim().toLowerCase();
  if (!lookup) return undefined;
  return modules?.find(m => {
    if (!m) return false;
    const code = String(m.moduleCode || '').trim().toLowerCase();
    const name = String(m.name || '').trim().toLowerCase();
    return (code && code === lookup) || (name && name === lookup);
  });
}

/**
 * Module CỘNG DỒN SỐ LƯỢNG: Len, Filler (Filter), Thanh treo.
 * Những module này không phải các cá thể #X/Y rời rạc — mỗi lần giao cộng dồn vào cùng
 * một số lượng (SL 2: giao 1 rồi 1 nữa là đủ 2), nên KHÔNG hiển thị bộ đếm "đã nhận/tổng".
 */
export function isQtyAccumulatedModule(raw?: string | null): boolean {
  const lower = String(raw ?? '').toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('len') ||
    lower.includes('filler') ||
    lower.includes('fillter') ||
    lower.includes('filter') ||
    lower.includes('thanh treo') ||
    lower.includes('thanh_treo')
  );
}

/** Dòng phiếu giao/nhận có thuộc nhóm cộng dồn số lượng không (xét cả classification của module) */
export function isQtyAccumulatedItem(
  item?: OrderItemLabelSource | null,
  modules?: ModuleLabelSource[] | null,
): boolean {
  if (!item) return false;
  const mod = findModuleForOrderItem(item, modules);
  const classification = String(mod?.classification || '').toLowerCase();
  if (classification.includes('len') || classification.includes('filler') || classification.includes('filter')) {
    return true;
  }
  return (
    isQtyAccumulatedModule(item.moduleCode) ||
    isQtyAccumulatedModule(item.name) ||
    isQtyAccumulatedModule(mod?.moduleCode) ||
    isQtyAccumulatedModule(mod?.name)
  );
}

/** Tổng cá thể ghi ngay trong nhãn ("#2/3" hoặc "-2/3") */
function explicitTotalFromLabel(raw: string): number | undefined {
  const m = raw.match(/(?:#|-)\s*[1-9][0-9]*\s*\/\s*([1-9][0-9]*)\s*$/);
  if (!m) return undefined;
  const total = parseInt(m[1], 10);
  return Number.isFinite(total) && total > 0 ? total : undefined;
}

/** Tổng cá thể của module: ưu tiên đếm instances thật, rồi tới quantity */
function moduleInstanceTotal(mod?: ModuleLabelSource | null): number | undefined {
  if (!mod) return undefined;
  const counted = (mod.instances || []).filter(i => i && (i.instanceId || i.id)).length;
  if (counted > 0) return counted;
  const qty = Number(mod.quantity);
  return Number.isFinite(qty) && qty > 0 ? qty : undefined;
}

/** Mã gốc + số cá thể của một dòng phiếu giao/nhận */
export interface NhanCauKien {
  /** Mã gốc, đã bỏ đuôi "#X/Y" / "|N" */
  base: string;
  /** Thứ tự cá thể ghi ngay trong mã (nếu có) */
  index?: number;
  /** Tổng số cá thể của module (nếu xác định được) */
  total?: number;
}

/**
 * Tách mã dòng phiếu giao/nhận thành mã gốc + cá thể.
 * Dùng cho cả việc hiển thị nhãn lẫn việc tách một dòng SL > 1 thành nhiều dòng cá thể.
 */
export function tachNhanCauKien(
  item?: OrderItemLabelSource | null,
  modules?: ModuleLabelSource[] | null,
): NhanCauKien | null {
  if (!item) return null;
  const raw = String(item.moduleCode || item.name || '').trim();
  if (!raw) return null;

  const parsed = parseScanInstance(raw);
  if (!parsed) return { base: stripSingleInstanceSuffix(raw) };

  const base = stripSingleInstanceSuffix(parsed.moduleCode) || parsed.moduleCode;

  // Mã không mang index nhưng dòng ứng với ĐÚNG MỘT cá thể đã quét → lấy index từ đó
  // (dòng nhiều cá thể thì không được gắn hậu tố của cá thể đầu tiên)
  let index = parsed.index;
  if (index === undefined && (item.quantity ?? 1) <= 1 && (item.scannedInstanceIds?.length || 0) === 1) {
    for (const sid of item.scannedInstanceIds || []) {
      const fromScan = parseScanInstance(sid)?.index;
      if (fromScan !== undefined) {
        index = fromScan;
        break;
      }
    }
  }

  const found = findModuleForOrderItem(item, modules);

  const storedTotal = Number(item.totalQty);
  const total =
    explicitTotalFromLabel(raw) ??
    moduleInstanceTotal(found) ??
    (Number.isFinite(storedTotal) && storedTotal > 0 ? storedTotal : undefined);

  return { base, index, total };
}

/**
 * Mã hiển thị của một dòng phiếu giao/nhận.
 * - "BEP-T02|1"      → "BEP-T02 #1/3" (total lấy từ module trong dự án)
 * - "BEP-T02 #2/3"   → "BEP-T02 #2/3"
 * - "BEP-T03 #1/1"   → "BEP-T03"      (module một cá thể thì không hiện #1/1)
 * - "BEP-T02"        → "BEP-T02"
 */
export function displayOrderItemCode(
  item?: OrderItemLabelSource | null,
  modules?: ModuleLabelSource[] | null,
): string {
  const nhan = tachNhanCauKien(item, modules);
  if (!nhan) return '';
  return formatInstanceLabel(nhan.base, nhan.index, nhan.total);
}
