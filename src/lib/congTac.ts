/**
 * PHIẾU ĐỀ NGHỊ CÔNG TÁC (collection hrBusinessTrips)
 *
 * Quy trình:
 *   1. Nhân viên (hoặc HCNS lập thay) tạo phiếu: nơi đến, dự án, mục đích, thời gian, phương tiện,
 *      dự toán chi phí và số tiền đề nghị tạm ứng.
 *   2. CEO duyệt (bước "ceo_duyet_ca_nhan") — duyệt xong mới chuyển kế toán / HCNS.
 *   3. Có tạm ứng: kế toán chi tạm ứng → tự ghi phiếu chi mã CTU vào sổ thu chi.
 *   4. Về: nhân viên gửi quyết toán (chi phí thực tế + báo cáo kết quả).
 *   5. Kế toán duyệt quyết toán: dòng CTU âm (đảo tạm ứng) + dòng CPBH4 (công tác phí) bằng thực chi;
 *      tổng hai dòng = tiền công ty chi thêm hoặc nhân viên nộp lại.
 * Ngày công tác đã duyệt tự lên bảng công là "CT" (tính đủ công).
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

export type TrangThaiCT = 'cho_duyet' | 'da_duyet' | 'da_tam_ung' | 'cho_quyet_toan' | 'da_quyet_toan' | 'tu_choi' | 'huy';

export interface DongChiCT { loai: string; dienGiai: string; soTien: number }

export interface PhieuCongTac {
  id: string;
  soPhieu: string;
  nvId: string; nvUid?: string; maNV: string; hoTen: string; phongBan?: string;
  nguoiDiCung?: Array<{ nvId: string; hoTen: string; maNV?: string }>;
  noiDen: string;
  projectCode?: string; projectName?: string;
  mucDich: string;
  tuNgay: string; denNgay: string; gioDi?: string; gioVe?: string;
  soNgay: number;
  phuongTien: string;
  duToan: DongChiCT[];
  tongDuToan: number;
  tamUng: number;
  trangThai: TrangThaiCT;
  quanLyUid?: string; quanLyTen?: string;
  taoBoi?: string; taoUid?: string; taoLuc?: string;
  duyetBoi?: string; duyetLuc?: string; lyDoTuChoi?: string;
  chiTamUng?: { soPhieu: string; ngay: string; taiKhoan: string; boi: string };
  quyetToan?: { thucChi: DongChiCT[]; tongThucChi: number; ketQua: string; guiBoi: string; guiLuc: string;
    duyetBoi?: string; duyetLuc?: string; chenhLech?: number; soPhieu?: string; taiKhoan?: string };
  createdAt?: any;
}

export const NHAN_TT_CT: Record<TrangThaiCT, [string, string]> = {
  cho_duyet: ['Chờ duyệt', 'bg-amber-100 text-amber-700'],
  da_duyet: ['Đã duyệt', 'bg-emerald-100 text-emerald-700'],
  da_tam_ung: ['Đã tạm ứng', 'bg-sky-100 text-sky-700'],
  cho_quyet_toan: ['Chờ duyệt quyết toán', 'bg-indigo-100 text-indigo-700'],
  da_quyet_toan: ['Đã quyết toán', 'bg-slate-200 text-slate-700'],
  tu_choi: ['Từ chối', 'bg-rose-100 text-rose-700'],
  huy: ['Đã huỷ', 'bg-slate-200 text-slate-500'],
};

export const LOAI_CHI_CT = ['Phụ cấp công tác', 'Lưu trú', 'Đi lại / vé', 'Xăng xe, cầu đường', 'Tiếp khách', 'Chi khác'];
export const PHUONG_TIEN = ['Xe công ty', 'Xe cá nhân', 'Máy bay', 'Tàu / xe khách', 'Taxi / Grab', 'Khác'];

/** Định mức gợi ý khi bấm "Tính theo định mức" — sửa được trên từng phiếu */
export const DINH_MUC_CT = { phuCapNgay: 150000, luuTruDem: 400000 };

/** Phiếu đã duyệt thì người đi được tính công tác (lên bảng công, hiện "đang công tác") */
export const daDuyetCT = (p: PhieuCongTac) => ['da_duyet', 'da_tam_ung', 'cho_quyet_toan', 'da_quyet_toan'].includes(p.trangThai);

export const soNgayLich = (tu: string, den: string) => {
  if (!tu || !den || den < tu) return 0;
  return Math.round((new Date(den).getTime() - new Date(tu).getTime()) / 864e5) + 1;
};

export const nguoiCuaPhieu = (p: PhieuCongTac) => [p.nvId, ...(p.nguoiDiCung || []).map(x => x.nvId)];

/** Các ngày công tác đã duyệt của một nhân viên (ISO), dùng cho bảng công */
export function ngayCongTacCua(nvId: string, ds: PhieuCongTac[]): Set<string> {
  const s = new Set<string>();
  ds.filter(p => daDuyetCT(p) && nguoiCuaPhieu(p).includes(nvId)).forEach(p => {
    const d = new Date(p.tuNgay);
    const het = new Date(p.denNgay || p.tuNgay);
    while (d <= het) { s.add(d.toISOString().slice(0, 10)); d.setDate(d.getDate() + 1); }
  });
  return s;
}

export function useCongTac() {
  const [ds, setDs] = useState<PhieuCongTac[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(collection(db, 'hrBusinessTrips'), s => {
    setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) } as PhieuCongTac))
      .sort((a, b) => (b.tuNgay || '').localeCompare(a.tuNgay || '') || (b.soPhieu || '').localeCompare(a.soPhieu || '')));
    setLoading(false);
  }, err => { console.error('Lỗi tải phiếu công tác:', err); setLoading(false); }), []);
  return { ds, loading };
}
