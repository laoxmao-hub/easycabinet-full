/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Ẩn dự án cũ ở phân hệ Quản Lý Dự Án.
 *
 * Các trang thuộc nhóm Quản Lý Dự Án (Quản Lý Kỹ Thuật, Scope / Nhật ký / Tiến độ
 * thi công, Hồ Sơ Chất Lượng) mặc định chỉ hiện dự án tạo từ mốc bên dưới.
 * Dự án tạo trước mốc (hoặc không rõ ngày tạo) nằm sau nút "Hiện dự án cũ".
 */
import { useMemo, useState } from 'react';

/** Mốc 0h ngày 25/10/2026 (giờ máy): dự án tạo trước mốc này là dự án cũ. */
export const MOC_DU_AN_CU = new Date(2026, 9, 25, 0, 0, 0, 0).getTime();

/** Đọc thời điểm tạo dự án từ Firestore Timestamp / Date / chuỗi / số. */
export const thoiDiemTaoDuAn = (d: any): number => {
  const v: any = d?.createdAt;
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return 0;
};

/**
 * Mã dự án luôn được xử lý như dự án cũ, không áp các chức năng mới,
 * dù ngày tạo có sau mốc 25/10/2026.
 *
 * 3HB1914: dự án chạy theo quy trình trước đây — hiển thị và xử lý giống SHR026:
 * vẫn thấy trong danh sách (sau nút "Hiện dự án cũ"), nhưng không tính vào
 * danh sách chờ chốt WBS / lên đơn sản xuất.
 */
export const MA_DU_AN_CU: string[] = ['SHR026', '3HB1914'];

const chuanHoaMaDuAn = (v: any) => String(v || '').trim().toUpperCase();

/** Mã dự án này có nằm trong danh sách luôn xem là dự án cũ hay không. */
export const laMaDuAnCu = (ma: any): boolean => {
  const code = chuanHoaMaDuAn(ma);
  return !!code && MA_DU_AN_CU.some((x) => chuanHoaMaDuAn(x) === code);
};

/** Dự án được tạo trước mốc 25/10/2026 (hoặc không rõ ngày tạo, hoặc có mã trong danh sách cũ). */
export const laDuAnCu = (d: any): boolean => {
  const ma = d?.projectCode ?? d?.code ?? d?.maDuAn;
  if (laMaDuAnCu(ma)) return true;
  // Dự án đã xác nhận hoàn tất cũng xếp vào dự án cũ (ẩn sau nút "Hiện dự án cũ", tìm kiếm vẫn ra)
  if (d?.isCompleted) return true;
  return thoiDiemTaoDuAn(d) < MOC_DU_AN_CU;
};

/**
 * Sắp xếp danh sách dự án theo ngày tạo: dự án tạo sau (mới nhất) lên trước.
 * Dự án không rõ ngày tạo xếp cuối; cùng ngày tạo thì xếp theo mã dự án.
 * Dùng chung cho mọi danh sách dự án trong app để thứ tự luôn giống nhau.
 */
export function sapXepDuAnTheoNgayTao<T extends { createdAt?: any; code?: string; projectCode?: string }>(ds: T[]): T[] {
  const ma = (x: any) => String(x?.code ?? x?.projectCode ?? '');
  return [...ds].sort((a, b) => {
    const ta = thoiDiemTaoDuAn(a);
    const tb = thoiDiemTaoDuAn(b);
    if (ta !== tb) {
      if (!ta) return 1;
      if (!tb) return -1;
      return tb - ta;
    }
    return ma(a).localeCompare(ma(b), 'vi', { numeric: true });
  });
}

/**
 * Sắp xếp danh sách mã dự án dựng từ các bản ghi cấu kiện (projectEntries)
 * theo ngày tạo dự án: dự án mới nhất lên trước.
 * `projectCreatedAt` là ngày tạo dự án do App gắn vào từng bản ghi.
 */
export function sapXepMaDuAnTheoNgayTao(
  entries: Array<{ projectCode?: string; projectCreatedAt?: any }>,
): string[] {
  const moc = new Map<string, number>();
  entries.forEach((e) => {
    const ma = String(e?.projectCode || '').trim();
    if (!ma) return;
    const t = thoiDiemTaoDuAn({ createdAt: e?.projectCreatedAt });
    if (t > (moc.get(ma) || 0)) moc.set(ma, t);
  });
  return [...moc.keys()].sort((a, b) => {
    const ta = moc.get(a) || 0;
    const tb = moc.get(b) || 0;
    if (ta !== tb) {
      if (!ta) return 1;
      if (!tb) return -1;
      return tb - ta;
    }
    return a.localeCompare(b, 'vi', { numeric: true });
  });
}

/**
 * Lọc danh sách dự án theo mốc ẩn dự án cũ.
 * Trả về cả trạng thái nút "Hiện dự án cũ" để nơi dùng tự vẽ nút.
 */
export function useAnDuAnCu<T>(ds: T[], macDinhHien = false) {
  const [hienDuAnCu, setHienDuAnCu] = useState(macDinhHien);

  const soDuAnCu = useMemo(() => ds.filter(d => laDuAnCu(d)).length, [ds]);

  const dsHienThi = useMemo(
    () => (hienDuAnCu ? ds : ds.filter(d => !laDuAnCu(d))),
    [ds, hienDuAnCu],
  );

  return { hienDuAnCu, setHienDuAnCu, soDuAnCu, dsHienThi };
}
