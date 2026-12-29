/**
 * NHÂN SỰ DỰ ÁN — phân bổ Quản lý dự án, Chỉ huy trưởng, Giám sát cho từng dự án (lưu trong projectConfigs).
 *
 * Cấp bậc mục Dự án: Trưởng bộ phận dự án (project_manager) → Quản lý dự án (project_lead)
 * → Chỉ huy trưởng (site_commander) / Giám sát (site_supervisor).
 *
 * Quản lý dự án tạo dự án và phân bổ Chỉ huy trưởng / Giám sát ngay lúc tạo (ít nhất một trong hai).
 * Người chỉ mang vai trò cấp dự án (QLDA, CHT, GS) chỉ thấy các dự án mình được phân bổ hoặc tự tạo;
 * Trưởng bộ phận dự án, CEO, admin thấy tất cả.
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { vaiTroMoiCua } from './vaiTro';

export interface NhanSuDuAn {
  qldaUid?: string; qldaTen?: string;
  chtUid?: string; chtTen?: string;
  gsUid?: string; gsTen?: string;
  createdBy?: string;
}

export interface TaiKhoanDuAn { uid: string; ten: string; email: string; roles: string[] }

/** Vai trò chỉ làm việc trên dự án được phân bổ */
export const VAI_TRO_CAP_DU_AN = ['project_lead', 'site_commander', 'site_supervisor'];

/** Người này chỉ được thấy dự án mình phụ trách (không phải trưởng bộ phận, CEO, admin hay bộ phận khác) */
export function chiDuAnPhuTrach(roles: string[] = []): boolean {
  if (roles.includes('admin')) return false;
  const moi = vaiTroMoiCua(roles);
  return moi.length > 0 && moi.every(r => VAI_TRO_CAP_DU_AN.includes(r));
}

/** uid có được phân bổ vào dự án (QLDA / CHT / GS) hoặc là người tạo dự án */
export const phuTrachDuAn = (da: NhanSuDuAn | undefined, uid?: string) => {
  if (!da) return false;
  const duocPhanBo = [da.qldaUid, da.chtUid, da.gsUid, da.createdBy].filter(Boolean) as string[];
  // Dự án chưa phân bổ ai và không ghi người tạo: không giấu, vì nếu giấu thì không ai thấy
  if (duocPhanBo.length === 0) return true;
  return !!uid && duocPhanBo.includes(uid);
};

/** Chuỗi tóm tắt nhân sự để hiện trên thẻ dự án */
export function tomTatNhanSu(da: NhanSuDuAn): Array<[string, string]> {
  const ra: Array<[string, string]> = [];
  if (da.qldaTen) ra.push(['QLDA', da.qldaTen]);
  if (da.chtTen) ra.push(['CHT', da.chtTen]);
  if (da.gsTen) ra.push(['GS', da.gsTen]);
  return ra;
}

/** Danh sách tài khoản (để chọn QLDA / CHT / GS). Người không có quyền đọc users nhận danh sách rỗng. */
export function useTaiKhoanDuAn() {
  const [ds, setDs] = useState<TaiKhoanDuAn[]>([]);
  useEffect(() => onSnapshot(collection(db, 'users'), s => setDs(s.docs.map(d => {
    const u = d.data() as any;
    return { uid: d.id, ten: u.ten_that || u.displayName || u.email || '', email: u.email || '', roles: u.roles || (u.role ? [u.role] : []) };
  }).filter(t => !t.roles.includes('pending') || t.roles.length > 1)), () => setDs([])), []);
  return ds;
}

export const coVaiTro = (t: TaiKhoanDuAn, ...ma: string[]) => t.roles.some(r => ma.includes(r));
