/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ModuleInstance } from '../types';

/**
 * CHUẨN HÓA MÃ QUÉT CẤU KIỆN (Giao Nhận Chuyển Bước) — dùng chung cho phiếu GIAO lẫn phiếu NHẬN.
 *
 * Trên thực tế cùng một instance được in ra QR ở nhiều dạng:
 *  - rawQR mới: "MOR026_ENT.T1|1" (kể cả có prefix CNC "26.MOR026_ENT.T1|1") — đuôi "|N"
 *  - Tem tạm theo TÊN: "COTE.T1 #1/2" / "COTE.T1#1/2" — instance chỉ nằm trong "#X/Y"
 *  - Bảng Excel: "CFS026_COTE.T1-1/3" — hậu tố "-X/Y"
 * Trước đây phiếu GIAO lưu mã theo QR thô (giữ nguyên "26.X|1" / "Tên #1/2|1") trong khi
 * phiếu NHẬN quy về instance chuẩn "moduleCode|N" của dự án → hai danh sách mã quét
 * KHÔNG khớp nhau ("bên giao có |1, bên nhận thì không"). Toàn bộ luồng GHI và ĐỐI CHIẾU
 * mã quét phải đi qua helper này để hết dùng một chuẩn duy nhất.
 */

export interface ParsedScanInstance {
  /** Mã/module gốc đã gột sạch mọi đuôi & prefix (không dấu cách thừa) */
  moduleCode: string;
  /** Index instance nếu mã có đuôi "|N" / "#X/Y" / "-X/Y"; không có → undefined */
  index?: number;
}

/** Cắt phần trước khớp regex, trim (RegExpMatchArray.index là optional) */
function headOf(s: string, m: RegExpMatchArray): string {
  return typeof m.index === 'number' ? s.slice(0, m.index).trim() : s.trim();
}

export function parseScanInstance(raw?: string | null): ParsedScanInstance | null {
  if (!raw) return null;
  let s = String(raw).trim();
  if (!s) return null;

  // 0. QR tem tạm của cấu kiện TRÙNG TÊN trong dự án: "moduleId=<id>|instanceId=<mã>|<N>"
  //    → bỏ phần moduleId, xử lý phần sau "instanceId=" như mã thường bên dưới.
  const instanceIdPart = s.match(/(?:^|\|)\s*instanceId=(.+)$/i);
  if (instanceIdPart) s = instanceIdPart[1].trim();

  let idx: number | undefined = undefined;
  let m: RegExpMatchArray | null;

  // 1. Đuôi "|N" — rawQR mới ("MOR026_ENT.T1|1"). Ưu tiên cao nhất: index chuẩn của mã.
  if ((m = s.match(/\|([1-9][0-9]*)$/))) {
    idx = parseInt(m[1], 10);
    s = headOf(s, m);
  }

  // 2. Đuôi "#X/Y" / "#X" trên TÊN (tem tạm: "COTE.T1 #1/2") — chỉ tính phần số đầu
  if ((m = s.match(/\s*#([1-9][0-9]*)(?:\s*\/\s*[0-9]+)?$/))) {
    idx = idx ?? parseInt(m[1], 10);
    s = headOf(s, m);
  }

  // 3. Hậu tố "-X/Y" (Excel: "CFS026_COTE.T1-1/3")
  if ((m = s.match(/-([1-9][0-9]*)\/[0-9]+$/))) {
    idx = idx ?? parseInt(m[1], 10);
    s = headOf(s, m);
  }

  // Prefix số định danh CNC "N." — KHÔNG phải index instance, chỉ gỡ phần định danh
  s = s.replace(/^[0-9]+\.(?=[^.\s])/, '').trim();

  if (!s) return null;
  return { moduleCode: s, index: idx };
}

/**
 * So khớp "mềm" 2 mã quét instance: quy cả 2 về chung chuẩn rồi so mã + index.
 * - Hai bên cùng có index → index phải bằng nhau.
 * - Một bên không rõ index (dữ liệu cũ lưu thiếu đuôi "|1") → cùng mã gốc là khớp.
 * Dùng cho đối chiếu giao↔nhận, gỡ instance khỏi phiếu, và đánh dấu đã có trong phiếu.
 */
export function sameScanInstance(a?: string | null, b?: string | null): boolean {
  const pa = parseScanInstance(a);
  const pb = parseScanInstance(b);
  if (!pa || !pb) return false;
  const ma = pa.moduleCode.toLowerCase();
  const mb = pb.moduleCode.toLowerCase();
  if (!ma || !mb) return false;
  if (ma !== mb) return false;
  if (pa.index !== undefined && pb.index !== undefined) return pa.index === pb.index;
  return true;
}

/**
 * Tìm instance của entry theo mã quét (bất kể dạng "|N", "#X/Y", "-X/Y", prefix CNC).
 * Trả undefined nếu mã không mang index — phía gọi tự chọn instance idle tiếp theo.
 */
export function findScanInstanceByScan(
  scanned?: string | null,
  instances: ModuleInstance[] = [],
): ModuleInstance | undefined {
  const parsed = parseScanInstance(scanned);
  if (!parsed || typeof parsed.index !== 'number') return undefined;
  return (
    instances.find(i => i.instanceIndex === parsed.index) ||
    instances.find(i => i.tempLabelIndex === parsed.index)
  );
}
