/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dựng danh sách cấu kiện của MỘT dự án để in phiếu check giao nhận thủ công.
 *
 * Nguồn dữ liệu là chính các module của dự án (danh sách Thùng / Cánh / CTHT /
 * Đợt / Mặt HK… đang hiển thị trong trang chi tiết dự án), KHÔNG phải kiện trong
 * phiếu đóng gói. Mỗi module là một dòng trên bản in.
 */
import type { ProjectEntry } from '../types';
import { formatDimensions } from './formatters';

export interface DongGiaoNhan {
  /** id module — khoá dòng trên bản in */
  key: string;
  /** Mã cấu kiện (ưu tiên tên hiển thị đã chỉnh) */
  name: string;
  cluster: string;
  /** Loại cấu kiện: Thùng, Cánh, CTHT, Mặt HK, Đợt, Len, Filler… */
  loai: string;
  quantity: number;
  unit: string;
  /** W x D x H (mm) */
  size: string;
  /** Trạng thái sản xuất hiện tại của cấu kiện */
  status: string;
}

/** Tên cấu kiện để in: tên hiển thị đã chỉnh → mã module → tên gốc. */
export const tenCauKienDeIn = (entry: any): string =>
  String(
    entry?.displayName || entry?.moduleCode || entry?.moduleName || entry?.name || '',
  ).trim();

/** Kích thước đóng gói (W x D x H), ưu tiên kích thước đóng gói pWidth/pDepth/pHeight. */
export const kichThuocCauKien = (entry: any): string => {
  const w = Number(entry?.pWidth || entry?.width || 0);
  const d = Number(entry?.pDepth || entry?.depth || 0);
  const h = Number(entry?.pHeight || entry?.height || 0);
  if (!w && !d && !h) return '';
  return formatDimensions(w, d, h, 'mm');
};

/**
 * Nhóm cộng dồn số lượng — Len, Filler (Filter), Thanh treo.
 * Trên phiếu giao nhận không tick từng cái mà ghi số lượng thực giao vào ô trống.
 */
export const laPhanLoaiCongDon = (loai: string): boolean =>
  /(^|[,\s])(len|filler|filter|fillter|thanh treo|thanh_treo)([,\s]|$)/i.test(
    String(loai || '').trim(),
  );

/** Danh sách cụm xuất hiện trong dự án, đã sắp xếp. */
export function danhSachCumDuAn(entries: ProjectEntry[]): string[] {
  const set = new Set<string>();
  (entries || []).forEach((e) => {
    const c = String(e?.cluster || '').trim();
    if (c) set.add(c);
  });
  return Array.from(set).sort((a, b) =>
    a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' }),
  );
}

const soTuNhien = (a: string, b: string) =>
  a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' });

/**
 * Chuyển danh sách module của dự án thành các dòng in.
 *
 * @param entries  module của dự án (ProjectEntry)
 * @param layLoai  hàm phân loại cấu kiện của app (getEntryType) — truyền vào để
 *                 lib không phụ thuộc ngược vào màn hình
 */
export function danhSachGiaoNhan(
  entries: ProjectEntry[],
  layLoai: (entry: any) => string,
): DongGiaoNhan[] {
  const rows: DongGiaoNhan[] = (entries || [])
    .filter((e) => e && (e.moduleCode || (e as any).name || (e as any).displayName))
    .map((e, index) => ({
      key: String(e.id || `dong-${index}`),
      name: tenCauKienDeIn(e),
      cluster: String(e.cluster || '').trim(),
      loai: String(layLoai ? layLoai(e) : '').trim(),
      quantity: Number(e.quantity) || 0,
      unit: String((e as any).unit || '').trim(),
      size: kichThuocCauKien(e),
      status: String(e.status || '').trim(),
    }));

  return rows.sort(
    (a, b) =>
      soTuNhien(a.cluster || '~', b.cluster || '~') ||
      soTuNhien(a.loai, b.loai) ||
      soTuNhien(a.name, b.name),
  );
}

/** Danh sách loại cấu kiện có trong dữ liệu, đã sắp xếp. */
export function danhSachLoaiCauKien(rows: DongGiaoNhan[]): string[] {
  const set = new Set<string>();
  rows.forEach((r) => {
    if (r.loai) set.add(r.loai);
  });
  return Array.from(set).sort((a, b) => soTuNhien(a, b));
}
