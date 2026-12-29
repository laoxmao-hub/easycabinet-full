/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Phạm vi dự án của tài khoản khách (guest).
 *
 * Mã dự án trong hệ thống tồn tại ở nhiều dạng: mã gốc `MED026`, mã công trình
 * `MED026_BLDG1`, mã đầy đủ có hậu tố `MED026_BLDG1_2240`. Khách được giao mã
 * gốc hoặc mã công trình, còn phiếu đóng gói / phiếu lên hàng lại lưu mã đầy đủ
 * (hoặc ngược lại), nên so sánh tuyệt đối `includes()` sẽ trượt và khách không
 * thấy phiếu nào. Ở đây so khớp chịu được cả ba dạng.
 */

/** Chuẩn hoá mã để so sánh: bỏ khoảng trắng, không phân biệt hoa thường. */
export const chuanHoaMa = (code?: string | null): string =>
  (code || '').trim().replace(/\s+/g, '').toUpperCase();

/** Tập mã dự án của khách (đã chuẩn hoá). */
export function taoTapMaKhach(guestProjectCodes: string[] = []): Set<string> {
  const set = new Set<string>();
  guestProjectCodes.forEach((c) => {
    const ma = chuanHoaMa(c);
    if (ma) set.add(ma);
  });
  return set;
}

/**
 * Hai mã cùng một dự án: trùng nhau, hoặc mã này là phần đầu của mã kia ngăn
 * bởi dấu `_` (mã gốc ↔ mã công trình ↔ mã đầy đủ).
 */
export function khopMaDuAn(a?: string | null, b?: string | null): boolean {
  const x = chuanHoaMa(a);
  const y = chuanHoaMa(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return x.startsWith(y + '_') || y.startsWith(x + '_');
}

/**
 * Lọc phiếu lên hàng (PKL) theo phạm vi dự án của khách.
 * Dùng chung cho danh sách phiếu và badge menu, để hai nơi luôn ra cùng số.
 * Tập mã rỗng nghĩa là khách không bị giới hạn dự án.
 */
export function locPhieuLenHangTheoKhach<T>(ds: T[], guestProjectCodes: string[] = []): T[] {
  if (guestProjectCodes.length === 0) return ds;
  const guestSet = new Set(guestProjectCodes.map(c => c.toLowerCase().trim()).filter(Boolean));
  const norm = (code?: string) => (code || '').toLowerCase().trim();
  return ds.filter((p: any) => {
    const pCodes = (p?.projectCodes || []).map(norm);
    if (pCodes.some((code: string) => guestSet.has(code))) return true;
    if (guestSet.has(norm(p?.projectId))) return true;
    const itemCodes = [
      ...((p?.scanQRItems || []) as any[]),
      ...((p?.manualItems || []) as any[]),
    ].map(i => norm(i.projectCode)).filter(Boolean);
    return itemCodes.some((code: string) => guestSet.has(code));
  });
}

/**
 * Một bản ghi (phiếu, cấu kiện, dự án) có thuộc phạm vi khách hay không.
 * `tap` rỗng nghĩa là khách không bị giới hạn dự án → luôn đúng.
 */
export function thuocPhamViKhach(
  tap: Set<string>,
  ...codes: (string | undefined | null)[]
): boolean {
  if (tap.size === 0) return true;
  for (const code of codes) {
    const ma = chuanHoaMa(code);
    if (!ma) continue;
    for (const cuaKhach of tap) {
      if (khopMaDuAn(ma, cuaKhach)) return true;
    }
  }
  return false;
}
