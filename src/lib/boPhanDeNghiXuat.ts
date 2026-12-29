/**
 * BỘ PHẬN LẬP ĐỀ NGHỊ XUẤT KHO — Tổ trưởng các tổ sản xuất hoặc Kế hoạch (trưởng phòng / nhân viên kế hoạch).
 * Ghi lên export_proposals (boPhanLap, boPhanLapTen) để thủ kho biết nguồn đề nghị và lọc theo bộ phận.
 */
export type MaBoPhanLap = 'ke_hoach' | 'to_truong' | 'san_xuat' | 'khac';
export interface BoPhanLap { ma: MaBoPhanLap; ten: string }

export function boPhanLapTu(roles: string[], chucDanh: string, laSanXuat = false): BoPhanLap {
  const cd = String(chucDanh || '').toLowerCase();
  const rs = roles || [];
  if (rs.includes('planning_manager') || rs.some(r => /ke_hoach/.test(r)) || cd.includes('kế hoạch')) return { ma: 'ke_hoach', ten: 'Kế hoạch' };
  if (rs.some(r => /to_truong/.test(r)) || cd.includes('tổ trưởng')) return { ma: 'to_truong', ten: 'Tổ trưởng' };
  if (laSanXuat || rs.some(r => /quan_doc|san_x|production/.test(r))) return { ma: 'san_xuat', ten: 'Sản xuất' };
  return { ma: 'khac', ten: String(chucDanh || '').trim() };
}

/** Bộ phận của một đề nghị — phiếu cũ chưa ghi boPhanLap thì suy từ chức danh người lập (createdByTitle) */
export function boPhanCuaPhieu(r: any): BoPhanLap | null {
  if (r?.boPhanLap) return { ma: r.boPhanLap, ten: r.boPhanLapTen || '' };
  const cd = String(r?.createdByTitle || '').toLowerCase();
  if (cd.includes('kế hoạch')) return { ma: 'ke_hoach', ten: 'Kế hoạch' };
  if (cd.includes('tổ trưởng')) return { ma: 'to_truong', ten: 'Tổ trưởng' };
  return null;
}

export const mauBoPhanLap = (ma?: string) => ma === 'ke_hoach' ? 'bg-sky-100 text-sky-700' : ma === 'to_truong' ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-600';
