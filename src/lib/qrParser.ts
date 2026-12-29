/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ParsedQR {
 moduleId?: string;
 instanceId?: string;
 legacyCode?: string;
 cncid?: string;
 moduleCode?: string;
 cthtId?: string;
}

/**
 * Phân tích dữ liệu thô từ mã QR quét được.
 * Hỗ trợ các định dạng:
 * 1. Dạng 1 (CNC thô): 26.MOR026_ENT.T1 (cncid = 26, moduleCode = MOR026_ENT.T1)
 * 2. Dạng 2 (Cấu kiện lắp ráp): MOR026_ENT.T1|1 (moduleCode = MOR026_ENT.T1, instanceIndex = 1)
 * 3. JSON mới: {"moduleId": "abc", "instanceId": "Cánh tủ|2"}
 * 4. Text mới: moduleId=abc|instanceId=Cánh tủ|2
 * 5. Legacy (cũ): Chỉ chứa mã code thông thường
 */
export function parseQRCode(rawCode: string): ParsedQR {
 const trimmedTemp = rawCode.trim();
 // 1. Loại bỏ hậu tố ----EASYCABINET---- (tem mới) hoặc ----DRACO DESIGN & BUILD---- (tem cũ — giữ tương thích ngược)
 let trimmed = trimmedTemp.replace(/----?EASYCABINET----?$/i, '').trim();
 trimmed = trimmed.replace(/----?DRACO DESIGN\s*&\s*BUILD----?$/i, '').trim();
 if (!trimmed) return {};

 // 1b. CTHT format: ${id}|${name} (id bắt đầu bằng ctht-)
 const cthtMatch = trimmed.match(/^(ctht-\d+)\|(.+)$/);
 if (cthtMatch) {
   return {
     moduleId: cthtMatch[2].trim(),
     moduleCode: cthtMatch[2].trim(),
     instanceId: cthtMatch[0],
     cthtId: cthtMatch[1].trim(),
   };
 }

 // 1. Kiểm tra định dạng text mới: moduleId=abc|instanceId=Cánh tủ|2
 const newFormatMatch = trimmed.match(/^moduleId=([^|]+)\|instanceId=(.+)$/);
 if (newFormatMatch) {
  return {
   moduleId: newFormatMatch[1].trim(),
   instanceId: newFormatMatch[2].trim(),
  };
 }

 // 2. Kiểm tra định dạng JSON
 if (trimmed.startsWith('{')) {
  try {
   const parsed = JSON.parse(trimmed);
   if (parsed.moduleId) {
    return {
     moduleId: String(parsed.moduleId).trim(),
     instanceId: parsed.instanceId ? String(parsed.instanceId).trim() : undefined,
    };
   }
  } catch (e) {
   // Bỏ qua lỗi JSON parse
  }
 }

 // 3. Tách phần CNC ID nếu có (ví dụ: "26.MOR026_ENT.T1|1" hoặc "26.MOR026_ENT.T1")
 let cncid: string | undefined = undefined;
 let remaining = trimmed;
 const cncMatch = trimmed.match(/^(\d+)\.(.+)$/);
 if (cncMatch) {
  const cncVal = cncMatch[1].trim();
  const rest = cncMatch[2].trim();
  // Đảm bảo phần còn lại không phải là số đơn thuần để tránh nhầm lẫn các định dạng khác
  if (rest.includes('_') || rest.includes('.') || rest.includes('|') || isNaN(Number(rest))) {
   cncid = cncVal;
   remaining = rest;
  }
 }

 // 4. Kiểm tra cấu kiện lắp ráp có index (ví dụ: "MOR026_ENT.T1|1")
 const instanceMatch = remaining.match(/^([^|]+)\|(\d+)$/);
 if (instanceMatch) {
  const modCode = instanceMatch[1].trim();
  const instIndex = instanceMatch[2].trim();
  return {
   moduleId: modCode,
   moduleCode: modCode,
   instanceId: `${modCode}|${instIndex}`, // Chuẩn hóa ID instance thành "ModuleCode|Index"
   cncid: cncid,
  };
 }

 // Fallback: tách theo dấu '='
 const parts = remaining.split('=');
 if (parts.length >= 2) {
  const key = parts[0];
  const rest = parts.slice(1).join('=');
  if (key === 'moduleId') {
   return { moduleId: rest.trim(), cncid: cncid };
  }
 }

 // Nếu không khớp, trả về legacy code
 return { legacyCode: remaining, moduleId: remaining, cncid: cncid };
}

/**
 * Tiền tố nội dung QR chuẩn mới (tự mô tả + có version).
 */
export const QR_PAYLOAD_VERSION = 'EC1';

/**
 * Loại đối tượng mà mã QR trỏ tới:
 * - `M` kiện module (theo mã cấu kiện)
 * - `B` module kiểu bộ
 * - `C` kiện CTHT (theo id kiện)
 * - `A` kiện phụ kiện (theo id kiện)
 */
export type QrTargetType = 'M' | 'B' | 'C' | 'A';

const QR_TARGET_TYPES: QrTargetType[] = ['M', 'B', 'C', 'A'];

const cleanQrPart = (value: unknown): string =>
  String(value ?? '')
    .replace(/[|]+/g, '-')
    .replace(/----.*/g, '')
    .trim();

/**
 * NỘI DUNG QR CHUẨN cho tem có cá thể:
 *   EC1|<tên trang>|<mã dự án>|<loại>|<mã>|<instanceIndex?>
 *   EC1|DG|KOJI|M|KITT1|2  → kiện module KITT1 cá thể 2 của dự án KOJI
 *
 * Tem cũ (không phải EC1) vẫn được parseQRCode nhận diện như trước.
 */
export function buildQrPayload(input: {
  page?: string;
  projectCode?: string;
  type?: QrTargetType;
  code?: string;
  instanceIndex?: number | null;
}): string {
  const parts = [
    QR_PAYLOAD_VERSION,
    cleanQrPart(input.page) || 'DG',
    cleanQrPart(input.projectCode),
    input.type || 'M',
    cleanQrPart(input.code),
  ];
  const idx = Number(input.instanceIndex);
  if (Number.isFinite(idx) && idx > 0) parts.push(String(idx));
  return parts.join('|');
}

/** Tem CTHT do trang Đóng gói sinh ra có dạng `<id>|<tên kiện>` (id bắt đầu bằng ctht-). */
export const CTHT_KIEN_ID_PREFIX = /^(?:ctht|acc|kien)[-_]/i;

/** Bóc tem kiện CTHT `<id>|<tên kiện>` → { id, name }; tem khác → null. */
export function parseCthtKienQr(rawCode: string): { id: string; name: string } | null {
  const text = (rawCode || '').trim().replace(/----.*----/, '').trim();
  if (!text || !CTHT_KIEN_ID_PREFIX.test(text)) return null;
  const i = text.indexOf('|');
  if (i <= 0) return null;
  const id = text.slice(0, i).trim();
  const name = text.slice(i + 1).trim();
  if (!id || !name) return null;
  return { id, name };
}

export interface Ec1QrPayload {
  page: string;
  projectCode: string;
  type: QrTargetType;
  code: string;
  instanceIndex?: number;
}

/** Đọc nội dung QR chuẩn `EC1|…`; trả về null nếu không phải tem chuẩn. */
export function parseEc1Qr(rawCode: string): Ec1QrPayload | null {
  const text = (rawCode || '').trim().replace(/----.*----/, '').trim();
  if (!/^ec1\|/i.test(text)) return null;
  const parts = text.split('|');
  if (parts.length < 5) return null;
  const [, page, projectCode, type, code, indexPart] = parts;
  const cleanCode = (code || '').trim();
  if (!cleanCode) return null;
  const typeUp = (type || '').trim().toUpperCase() as QrTargetType;
  const instanceIndex = indexPart ? Number(indexPart) : NaN;
  return {
    page: (page || 'DG').trim() || 'DG',
    projectCode: (projectCode || '').trim(),
    type: QR_TARGET_TYPES.includes(typeUp) ? typeUp : 'M',
    code: cleanCode,
    ...(Number.isFinite(instanceIndex) && instanceIndex > 0 ? { instanceIndex } : {}),
  };
}
