/**
 * DANH MỤC PHÒNG BAN & CHỨC VỤ (hrSettings/danhMuc) — Quản lý HCNS → Danh mục tổ chức
 *
 * - Phòng ban là "thư mục"; mỗi chức vụ nằm trong một phòng ban (hoặc dùng chung — phongBanId '').
 * - Chức vụ là chức danh của công ty (VD "Tổ trưởng CNC", "Thợ mộc", "Kế toán thuế"), gắn với một VỊ TRÍ NHÂN SỰ của
 *   hệ thống (vaiTro.VI_TRI_NHAN_SU) — vị trí quyết định quyền truy cập, bước duyệt; chức danh để hiển thị, in ấn.
 * - Phòng ban lồng nhau qua `chaId` (Khối → Phòng). Chưa lưu lần nào: cơ cấu mặc định của app (coCauMacDinh.ts).
 * - Khi lưu, đồng bộ hrSettings/chung.phongBan (danh sách tên) cho các màn đang đọc cấu hình cũ.
 */
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { CHUC_VU_MAC_DINH, PHONG_BAN_MAC_DINH } from './coCauMacDinh';

/** Phòng ban / bộ phận — `chaId` để lồng nhau (Khối → Phòng → Tổ…) */
export interface PhongBanDM { id: string; ten: string; ma?: string; moTa?: string; thuTu?: number; chaId?: string }
export interface ChucVuDM { id: string; ten: string; phongBanId: string; viTri: string; moTa?: string; thuTu?: number }
export interface DanhMucHCNS { phongBan: PhongBanDM[]; chucVu: ChucVuDM[]; daLuu: boolean }

export const taoIdDM = (tien: string) => `${tien}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const boDau = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').trim().toLowerCase();

/** Chưa lưu lần nào: cơ cấu mặc định của app (coCauMacDinh.ts) — sửa trên cây sẽ lưu thành cơ cấu riêng */
export function danhMucMacDinh(): DanhMucHCNS {
  return { phongBan: PHONG_BAN_MAC_DINH.map(p => ({ ...p })), chucVu: CHUC_VU_MAC_DINH.map(c => ({ ...c })), daLuu: false };
}

/* ── Cây phòng ban ── */
const theoThuTu = <T extends { thuTu?: number }>(a: T, b: T) => (a.thuTu ?? 0) - (b.thuTu ?? 0);
/** Phòng ban con trực tiếp ('' = gốc). Phòng ban có chaId trỏ tới phòng ban không còn → xem là gốc. */
export function pbCon(dm: Pick<DanhMucHCNS, 'phongBan'>, chaId: string): PhongBanDM[] {
  const co = new Set(dm.phongBan.map(p => p.id));
  return dm.phongBan.filter(p => (chaId ? p.chaId === chaId : !p.chaId || !co.has(p.chaId) || p.chaId === p.id)).sort(theoThuTu);
}
/** Chuỗi phòng ban từ gốc đến id */
export function duongDanPB(dm: Pick<DanhMucHCNS, 'phongBan'>, id: string): PhongBanDM[] {
  const ds: PhongBanDM[] = []; let x = dm.phongBan.find(p => p.id === id);
  while (x && !ds.includes(x) && ds.length < 12) { ds.unshift(x); x = x.chaId ? dm.phongBan.find(p => p.id === x!.chaId) : undefined; }
  return ds;
}
const LA_MA = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
/** Số thứ tự kiểu I, II, II.1, II.1.2 theo vị trí trong cây */
export function sttPB(dm: Pick<DanhMucHCNS, 'phongBan'>): Map<string, string> {
  const m = new Map<string, string>();
  const di = (chaId: string, tienTo: string, da: Set<string>) => pbCon(dm, chaId).forEach((p, i) => {
    if (da.has(p.id)) return;
    const so = tienTo ? `${tienTo}.${i + 1}` : (LA_MA[i] || String(i + 1));
    m.set(p.id, so); di(p.id, so, new Set([...da, p.id]));
  });
  di('', '', new Set());
  return m;
}
/** Danh sách phòng ban theo thứ tự cây, kèm độ sâu — cho ô chọn phòng ban */
export function pbTheoCay(dm: Pick<DanhMucHCNS, 'phongBan'>): Array<PhongBanDM & { sau: number }> {
  const kq: Array<PhongBanDM & { sau: number }> = [];
  const di = (chaId: string, sau: number, da: Set<string>) => pbCon(dm, chaId).forEach(p => {
    if (da.has(p.id)) return; kq.push({ ...p, sau }); di(p.id, sau + 1, new Set([...da, p.id]));
  });
  di('', 0, new Set());
  return kq;
}

export function useDanhMucHCNS(): DanhMucHCNS {
  const [dm, setDm] = useState<DanhMucHCNS>(danhMucMacDinh);
  useEffect(() => onSnapshot(doc(db, 'hrSettings', 'danhMuc'), s => {
    const d = s.data() as any;
    if (!d || !Array.isArray(d.phongBan)) { setDm(danhMucMacDinh()); return; }
    const so = (a: any, b: any) => (a.thuTu ?? 0) - (b.thuTu ?? 0) || String(a.ten).localeCompare(String(b.ten), 'vi');
    setDm({ phongBan: [...d.phongBan].sort(so), chucVu: [...(d.chucVu || [])].sort(so), daLuu: true });
  }, () => setDm(danhMucMacDinh())), []);
  return dm;
}

export async function luuDanhMucHCNS(phongBan: PhongBanDM[], chucVu: ChucVuDM[], nguoi: string) {
  const sach = <T extends object>(x: T) => JSON.parse(JSON.stringify(x));
  await setDoc(doc(db, 'hrSettings', 'danhMuc'), { phongBan: sach(phongBan), chucVu: sach(chucVu), capNhatBoi: nguoi, capNhatLuc: new Date().toISOString() });
  // Các màn đang đọc hrSettings/chung.phongBan (chấm công, bảng lương, lọc) dùng chung danh sách
  await setDoc(doc(db, 'hrSettings', 'chung'), { phongBan: phongBan.map(p => p.ten) }, { merge: true });
}

/** Tìm chức vụ trong Danh mục tổ chức theo tên (không phân biệt dấu) */
export function timChucVu(dm: DanhMucHCNS, ten: string): { ten: string; viTri: string; phongBan?: string } | null {
  const k = boDau(ten);
  if (!k) return null;
  const cv = dm.chucVu.find(c => boDau(c.ten) === k);
  return cv ? { ten: cv.ten, viTri: cv.viTri, phongBan: dm.phongBan.find(p => p.id === cv.phongBanId)?.ten } : null;
}
