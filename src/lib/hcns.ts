/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { PHONG_BAN_MAC_DINH } from './coCauMacDinh';
import { useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { db } from './firebase';
import { vaiTroMoiCua } from './vaiTro';

/**
 * HÀNH CHÍNH NHÂN SỰ — dữ liệu và cách tính dùng chung
 *
 * Collection:
 *  - hrEmployees   : hồ sơ nhân viên, hợp đồng lao động nằm trong hồ sơ
 *  - hrAttendance  : dữ liệu máy chấm công, mỗi doc = 1 nhân viên × 1 tháng
 *  - hrLeave       : đơn nghỉ phép
 *  - hrPayroll     : bảng lương, mỗi doc = 1 tháng
 *  - hrAssets, hrStationery, hrDocuments : hành chính văn phòng
 *  - hrSettings/chung : ca làm việc, thông số lương, thuế, bảo hiểm
 *
 * Các con số thuế, bảo hiểm là mặc định theo quy định năm 2026 và sửa được ở
 * phần Thông số lương, để khi luật thay đổi không phải sửa mã nguồn.
 */

/* ------------------------------------------------------------------
   KIỂU DỮ LIỆU
   ------------------------------------------------------------------ */

export type TrangThaiNV = 'thu_viec' | 'dang_lam' | 'nghi_viec';
export type LoaiLuong = 'thoi_gian' | 'san_pham';
export type LoaiHopDong = 'thu_viec' | 'xac_dinh' | 'khong_xac_dinh';

export interface HopDong {
  id: string;
  so: string;
  loai: LoaiHopDong;
  tuNgay: string;
  denNgay: string;
  luong: number;
  ghiChu?: string;
}

export interface NhanVien {
  id: string;
  maNV: string;
  maChamCong: string;
  hoTen: string;
  gioiTinh: 'nam' | 'nu';
  ngaySinh: string;
  cccd: string;
  sdt: string;
  email: string;
  diaChi: string;
  phongBan: string;
  chucVu: string;
  /** Vị trí nhân sự = mã vai trò hệ thống (ceo, technical_manager, sale_staff…). chucVu là tên hiển thị của vị trí */
  viTri?: string;
  toSX: string;
  ngayVaoLam: string;
  ngayNghiViec?: string;
  trangThai: TrangThaiNV;
  /** Liên kết tài khoản đăng nhập app (để tự xin nghỉ phép) */
  uid?: string;
  /** Quản lý trực tiếp — hồ sơ nhân viên của người quản lý (CEO / trưởng bộ phận). Gán được cả khi chưa có tài khoản */
  quanLyNvId?: string;
  loaiLuong: LoaiLuong;
  luongCoBan: number;
  phuCap: number;
  mucDongBH: number;
  soBHXH: string;
  nguoiPhuThuoc: number;
  nganHang: string;
  soTaiKhoan: string;
  hopDong: HopDong[];
  ghiChu?: string;
}

export interface CaLamViec {
  batDau: string;
  ketThuc: string;
  nghiTruaTu: string;
  nghiTruaDen: string;
  /** Phút cho phép đến muộn mà không tính trễ */
  choPhepTre: number;
  /** Ra sau giờ kết thúc bao nhiêu phút thì bắt đầu tính tăng ca */
  tangCaSau: number;
  /** Làm Thứ 7 cả ngày, nửa ngày hay nghỉ */
  thuBay: 'ca_ngay' | 'nua_ngay' | 'nghi';
}

export interface ThongSoLuong {
  giamTruBanThan: number;
  giamTruPhuThuoc: number;
  /** Bậc thuế: thu nhập tính thuế/tháng đến mức `den` chịu thuế suất `ts` */
  bacThue: { den: number; ts: number }[];
  bhNLD: { bhxh: number; bhyt: number; bhtn: number };
  bhDN: { bhxh: number; bhyt: number; bhtn: number };
  tranBHXH: number;
  tranBHTN: number;
  heSoTangCa: { thuong: number; nghiTuan: number; le: number };
  phepNamCoBan: number;
}

export interface CauHinhHCNS {
  ca: CaLamViec;
  luong: ThongSoLuong;
  phongBan: string[];
  ngayLe: string[];
}

export const CAU_HINH_MAC_DINH: CauHinhHCNS = {
  ca: {
    batDau: '07:30', ketThuc: '16:30', nghiTruaTu: '11:30', nghiTruaDen: '12:30',
    choPhepTre: 5, tangCaSau: 30, thuBay: 'ca_ngay',
  },
  luong: {
    // Luật Thuế TNCN 2025 (109/2025/QH15), Nghị quyết 110/2025/UBTVQH15 — áp dụng kỳ tính thuế 2026
    giamTruBanThan: 15_500_000,
    giamTruPhuThuoc: 6_200_000,
    bacThue: [
      { den: 10_000_000, ts: 0.05 },
      { den: 30_000_000, ts: 0.10 },
      { den: 60_000_000, ts: 0.20 },
      { den: 100_000_000, ts: 0.30 },
      { den: Infinity, ts: 0.35 },
    ],
    bhNLD: { bhxh: 0.08, bhyt: 0.015, bhtn: 0.01 },
    bhDN: { bhxh: 0.175, bhyt: 0.03, bhtn: 0.01 },
    // 20 × lương cơ sở 2.530.000 (từ 1/7/2026) và 20 × lương tối thiểu vùng I 5.310.000
    tranBHXH: 50_600_000,
    tranBHTN: 106_200_000,
    heSoTangCa: { thuong: 1.5, nghiTuan: 2, le: 3 },
    phepNamCoBan: 12,
  },
  phongBan: PHONG_BAN_MAC_DINH.map(p => p.ten), // theo cơ cấu mặc định; sửa ở Quản lý HCNS → Danh mục tổ chức
  ngayLe: [
    '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20',
    '2026-04-26', '2026-04-30', '2026-05-01', '2026-09-01', '2026-09-02',
  ],
};

export const NHAN_TRANG_THAI_NV: Record<TrangThaiNV, { text: string; cls: string }> = {
  thu_viec: { text: 'Thử việc', cls: 'bg-amber-100 text-amber-700' },
  dang_lam: { text: 'Đang làm', cls: 'bg-emerald-100 text-emerald-700' },
  nghi_viec: { text: 'Đã nghỉ', cls: 'bg-slate-200 text-slate-600' },
};

export const NHAN_LOAI_HD: Record<LoaiHopDong, string> = {
  thu_viec: 'Thử việc',
  xac_dinh: 'Xác định thời hạn',
  khong_xac_dinh: 'Không xác định thời hạn',
};

/* ------------------------------------------------------------------
   HOOK ĐỌC DỮ LIỆU
   ------------------------------------------------------------------ */

export function useCauHinhHCNS(): CauHinhHCNS {
  const [ch, setCh] = useState<CauHinhHCNS>(CAU_HINH_MAC_DINH);
  useEffect(() => onSnapshot(doc(db, 'hrSettings', 'chung'), s => {
    const d = (s.data() || {}) as Partial<CauHinhHCNS>;
    // Firestore không lưu Infinity: bậc cuối lưu den = 0 nghĩa là không giới hạn
    const bac = d.luong?.bacThue?.map(b => ({ ...b, den: b.den || Infinity }));
    setCh({
      ca: { ...CAU_HINH_MAC_DINH.ca, ...(d.ca || {}) },
      luong: { ...CAU_HINH_MAC_DINH.luong, ...(d.luong || {}), ...(bac ? { bacThue: bac } : {}) },
      phongBan: d.phongBan?.length ? d.phongBan : CAU_HINH_MAC_DINH.phongBan,
      ngayLe: d.ngayLe || CAU_HINH_MAC_DINH.ngayLe,
    });
  }, err => console.error('Lỗi tải cấu hình HCNS:', err)), []);
  return ch;
}

export function useNhanVien() {
  const [ds, setDs] = useState<NhanVien[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(collection(db, 'hrEmployees'), s => {
    setDs(s.docs.map(d => ({ id: d.id, hopDong: [], ...(d.data() as any) } as NhanVien))
      .sort((a, b) => a.maNV.localeCompare(b.maNV)));
    setLoading(false);
  }, err => { console.error('Lỗi tải nhân viên:', err); setLoading(false); }), []);
  return { ds, loading };
}

/** Lương là thông tin nhạy cảm: chỉ HCNS, kế toán, CEO và admin xem được */
export function useXemLuong() {
  const { roles } = useAuth();
  const moi = vaiTroMoiCua(roles);
  if (moi.length === 0) return roles.includes('admin');
  return moi.some(v => ['ceo', 'office_admin', 'hr_manager', 'accountant'].includes(v));
}

/* ------------------------------------------------------------------
   TIỆN ÍCH NGÀY GIỜ
   ------------------------------------------------------------------ */

export const tien = (n: number) => Math.round(n || 0).toLocaleString('vi-VN');
export const phut = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};
export const ngayISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const ngayVN = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '');

/** Các ngày trong tháng 'YYYY-MM' */
export function cacNgayTrongThang(thang: string): string[] {
  const [y, m] = thang.split('-').map(Number);
  const so = new Date(y, m, 0).getDate();
  return Array.from({ length: so }, (_, i) => `${thang}-${String(i + 1).padStart(2, '0')}`);
}

export const thuCua = (iso: string) => new Date(`${iso}T00:00:00`).getDay(); // 0 = Chủ nhật

/** Ngày công chuẩn: trừ Chủ nhật, Thứ 7 tính theo cấu hình, ngày lễ được nghỉ hưởng lương nên vẫn tính */
export function ngayCongChuan(thang: string, ca: CaLamViec) {
  return cacNgayTrongThang(thang).reduce((t, d) => {
    const thu = thuCua(d);
    if (thu === 0) return t;
    if (thu === 6) return t + (ca.thuBay === 'ca_ngay' ? 1 : ca.thuBay === 'nua_ngay' ? 0.5 : 0);
    return t + 1;
  }, 0);
}

/** Số ngày phép năm theo thâm niên: cứ đủ 5 năm được thêm 1 ngày (Điều 114 BLLĐ 2019) */
export function phepNamTieuChuan(nv: NhanVien, nam: number, coBan: number) {
  if (!nv.ngayVaoLam) return coBan;
  const vao = new Date(`${nv.ngayVaoLam}T00:00:00`);
  const thamNien = Math.max(0, nam - vao.getFullYear());
  // Năm đầu tiên tính theo số tháng làm việc
  if (vao.getFullYear() === nam) return Math.floor((coBan * (12 - vao.getMonth())) / 12);
  return coBan + Math.floor(thamNien / 5);
}

/* ------------------------------------------------------------------
   PHÂN TÍCH CHẤM CÔNG MỘT NGÀY
   ------------------------------------------------------------------ */

export interface NgayCong {
  vao?: string;
  ra?: string;
  /** Sửa tay bởi HCNS, ghi lại lý do */
  suaTay?: string;
}

export interface KetQuaNgay {
  cong: number;
  gioLam: number;
  tre: number;
  veSom: number;
  tcThuong: number;
  tcNghiTuan: number;
  tcLe: number;
  kyHieu: string;
}

export function phanTichNgay(iso: string, nc: NgayCong | undefined, ca: CaLamViec, ngayLe: string[]): KetQuaNgay {
  const thu = thuCua(iso);
  const le = ngayLe.includes(iso);
  const nghiTuan = thu === 0 || (thu === 6 && ca.thuBay === 'nghi');
  const rong: KetQuaNgay = { cong: 0, gioLam: 0, tre: 0, veSom: 0, tcThuong: 0, tcNghiTuan: 0, tcLe: 0, kyHieu: le ? 'L' : nghiTuan ? '·' : '' };
  if (!nc?.vao || !nc?.ra) {
    if (nc?.vao || nc?.ra) return { ...rong, kyHieu: '?' }; // thiếu một lần chấm
    return rong;
  }
  const v = phut(nc.vao), r = phut(nc.ra);
  if (isNaN(v) || isNaN(r) || r <= v) return { ...rong, kyHieu: '?' };

  const bd = phut(ca.batDau), kt = phut(ca.ketThuc), ntTu = phut(ca.nghiTruaTu), ntDen = phut(ca.nghiTruaDen);
  const trungNghi = Math.max(0, Math.min(r, ntDen) - Math.max(v, ntTu));
  const gioLam = Math.max(0, (r - v - trungNghi) / 60);
  const lamTronNuaGio = (p: number) => Math.floor(p / 30) / 2;

  // Đi làm ngày lễ hoặc ngày nghỉ tuần: toàn bộ giờ làm là tăng ca
  if (le || nghiTuan) {
    const gio = lamTronNuaGio(gioLam * 60);
    return { ...rong, gioLam, tcLe: le ? gio : 0, tcNghiTuan: le ? 0 : gio, kyHieu: le ? 'L+' : 'TC' };
  }

  const tre = Math.max(0, v - bd - ca.choPhepTre);
  const ketThucNgay = thu === 6 && ca.thuBay === 'nua_ngay' ? ntTu : kt;
  const veSom = Math.max(0, ketThucNgay - r);
  const tcPhut = r - ketThucNgay >= ca.tangCaSau ? r - ketThucNgay : 0;
  const chuan = thu === 6 && ca.thuBay === 'nua_ngay' ? 0.5 : 1;
  const gioChuan = ((ketThucNgay - bd) - (thu === 6 && ca.thuBay === 'nua_ngay' ? 0 : ntDen - ntTu)) / 60;
  const lamDu = gioLam >= gioChuan * 0.9;
  const cong = lamDu ? chuan : gioLam >= gioChuan * 0.45 ? chuan / 2 : 0;
  return {
    cong, gioLam, tre, veSom,
    tcThuong: lamTronNuaGio(tcPhut), tcNghiTuan: 0, tcLe: 0,
    kyHieu: cong === chuan ? (tre > 0 ? 'T' : 'X') : cong > 0 ? '½' : '?',
  };
}

/* ------------------------------------------------------------------
   NGHỈ PHÉP
   ------------------------------------------------------------------ */

export type LoaiNghi = 'phep_nam' | 'viec_rieng' | 'om' | 'khong_luong' | 'thai_san';

export const LOAI_NGHI: Record<LoaiNghi, { text: string; kh: string; coLuong: boolean; mau: string }> = {
  phep_nam: { text: 'Phép năm', kh: 'P', coLuong: true, mau: 'bg-emerald-100 text-emerald-700' },
  viec_rieng: { text: 'Việc riêng có lương (cưới, tang)', kh: 'R', coLuong: true, mau: 'bg-teal-100 text-teal-700' },
  om: { text: 'Nghỉ ốm (BHXH chi trả)', kh: 'Ô', coLuong: false, mau: 'bg-sky-100 text-sky-700' },
  khong_luong: { text: 'Nghỉ không lương', kh: 'KL', coLuong: false, mau: 'bg-slate-200 text-slate-700' },
  thai_san: { text: 'Thai sản (BHXH chi trả)', kh: 'TS', coLuong: false, mau: 'bg-pink-100 text-pink-700' },
};

export interface DonNghi {
  id: string;
  nvId: string;
  maNV: string;
  hoTen: string;
  phongBan: string;
  loai: LoaiNghi;
  tuNgay: string;
  denNgay: string;
  nuaNgay: boolean;
  soNgay: number;
  lyDo: string;
  trangThai: 'cho_duyet' | 'da_duyet' | 'tu_choi';
  taoBoi: string;
  taoLuc: string;
  duyetBoi?: string;
  duyetLuc?: string;
  lyDoTuChoi?: string;
  taoUid?: string;
  /** Quản lý trực tiếp của người làm đơn tại thời điểm tạo — người duyệt */
  quanLyUid?: string;
  quanLyTen?: string;
}

/* ------------------------------------------------------------------
   ĐỀ NGHỊ CẤP THIẾT BỊ
   ------------------------------------------------------------------ */

export interface DeNghiThietBi {
  id: string;
  so: string;
  taoUid: string;
  hoTen: string;
  nvId: string;
  phongBan: string;
  loai: string;
  tenThietBi: string;
  soLuong: number;
  lyDo: string;
  canTruoc: string;
  trangThai: 'cho_quan_ly' | 'cho_cap_phat' | 'da_cap' | 'tu_choi';
  quanLyUid: string;
  quanLyTen: string;
  taoLuc: string;
  duyetBoi?: string;
  duyetLuc?: string;
  lyDoTuChoi?: string;
  capBoi?: string;
  capLuc?: string;
  taiSan?: string[];
}

export const NHAN_DNTB: Record<DeNghiThietBi['trangThai'], [string, string]> = {
  cho_quan_ly: ['Chờ CEO duyệt', 'bg-amber-100 text-amber-700'],
  cho_cap_phat: ['Chờ cấp phát', 'bg-indigo-100 text-indigo-700'],
  da_cap: ['Đã cấp', 'bg-emerald-100 text-emerald-700'],
  tu_choi: ['Từ chối', 'bg-rose-100 text-rose-700'],
};

export const LOAI_THIET_BI = ['Máy tính', 'Điện thoại', 'Máy in, thiết bị VP', 'Dụng cụ cầm tay', 'Máy móc xưởng', 'Bàn ghế, nội thất', 'Xe', 'Khác'];

/** Duyệt / từ chối đơn nghỉ phép — dùng chung cho màn HCNS và Công việc của tôi */
export async function xuLyDonNghi(id: string, dongY: boolean, nguoi: string, lyDo = '') {
  await updateDoc(doc(db, 'hrLeave', id), {
    trangThai: dongY ? 'da_duyet' : 'tu_choi', duyetBoi: nguoi, duyetLuc: new Date().toLocaleString('vi-VN'),
    ...(dongY ? {} : { lyDoTuChoi: lyDo }),
  });
}

/** Quản lý trực tiếp duyệt / từ chối đề nghị cấp thiết bị */
export async function xuLyDeNghiTB(id: string, dongY: boolean, nguoi: string, lyDo = '') {
  await updateDoc(doc(db, 'hrEquipmentRequests', id), {
    trangThai: dongY ? 'cho_cap_phat' : 'tu_choi', duyetBoi: nguoi, duyetLuc: new Date().toLocaleString('vi-VN'),
    ...(dongY ? {} : { lyDoTuChoi: lyDo }),
  });
}

/**
 * Người duyệt phiếu cá nhân: CEO (bước "ceo_duyet_ca_nhan" trong ma trận phê duyệt).
 * quanLyUid để trống để mọi CEO / người được uỷ quyền đều duyệt được.
 */
export const NGUOI_DUYET_CA_NHAN = { quanLyUid: '', quanLyTen: 'CEO' };
export async function layNguoiDuyetCaNhan(_uid?: string): Promise<{ quanLyUid: string; quanLyTen: string }> {
  return NGUOI_DUYET_CA_NHAN;
}

/** Ngày phải đi làm: trừ Chủ nhật, ngày lễ và Thứ 7 nếu công ty nghỉ */
export const laNgayLamViec = (iso: string, ch: CauHinhHCNS) => {
  const thu = thuCua(iso);
  if (thu === 0 || ch.ngayLe.includes(iso)) return false;
  return !(thu === 6 && ch.ca.thuBay === 'nghi');
};

export function cacNgayGiua(tu: string, den: string): string[] {
  const kq: string[] = [];
  const d = new Date(`${tu}T00:00:00`), cuoi = new Date(`${den || tu}T00:00:00`);
  while (d <= cuoi && kq.length < 400) { kq.push(ngayISO(d)); d.setDate(d.getDate() + 1); }
  return kq;
}

/** Số ngày nghỉ tính phép: chỉ đếm ngày phải đi làm */
export function soNgayNghi(tu: string, den: string, nuaNgay: boolean, ch: CauHinhHCNS) {
  const n = cacNgayGiua(tu, den).filter(d => laNgayLamViec(d, ch))
    .reduce((t, d) => t + (thuCua(d) === 6 && ch.ca.thuBay === 'nua_ngay' ? 0.5 : 1), 0);
  return nuaNgay ? Math.min(n, 0.5) : n;
}

/* ------------------------------------------------------------------
   TỔNG HỢP CÔNG THÁNG CỦA MỘT NHÂN VIÊN
   ------------------------------------------------------------------ */

export interface CongThang {
  ngay: Record<string, { kh: string; cong: number; tre: number; nghi?: LoaiNghi; suaTay?: string }>;
  cong: number;
  phepCoLuong: number;
  nghiKhongLuong: number;
  nghiBHXH: number;
  tcThuong: number;
  tcNghiTuan: number;
  tcLe: number;
  soLanTre: number;
  phutTre: number;
  thieuCham: number;
  /** Số ngày đi công tác (phiếu đề nghị công tác đã duyệt) */
  congTac: number;
}

export function tongHopCong(
  thang: string, nvId: string, duLieu: Record<string, NgayCong> | undefined, dsNghi: DonNghi[], ch: CauHinhHCNS,
  /** Ngày đi công tác đã duyệt (ISO) — tính đủ công, ký hiệu CT */
  ngayCongTac?: Set<string>,
): CongThang {
  const kq: CongThang = {
    ngay: {}, cong: 0, phepCoLuong: 0, nghiKhongLuong: 0, nghiBHXH: 0,
    tcThuong: 0, tcNghiTuan: 0, tcLe: 0, soLanTre: 0, phutTre: 0, thieuCham: 0, congTac: 0,
  };
  const nghi = dsNghi.filter(d => d.nvId === nvId && d.trangThai === 'da_duyet');
  for (const iso of cacNgayTrongThang(thang)) {
    const r = phanTichNgay(iso, duLieu?.[iso], ch.ca, ch.ngayLe);
    const don = nghi.find(d => iso >= d.tuNgay && iso <= (d.denNgay || d.tuNgay));
    const o: CongThang['ngay'][string] = { kh: r.kyHieu, cong: r.cong, tre: r.tre, suaTay: duLieu?.[iso]?.suaTay };

    if (don && laNgayLamViec(iso, ch)) {
      const phan = don.nuaNgay ? 0.5 : thuCua(iso) === 6 && ch.ca.thuBay === 'nua_ngay' ? 0.5 : 1;
      const ln = LOAI_NGHI[don.loai];
      if (ln.coLuong) kq.phepCoLuong += phan;
      else if (don.loai === 'khong_luong') kq.nghiKhongLuong += phan;
      else kq.nghiBHXH += phan;
      o.nghi = don.loai;
      // Nghỉ nửa ngày vẫn tính phần công đi làm thực tế
      o.kh = don.nuaNgay && r.cong > 0 ? `${ln.kh}½` : ln.kh;
      if (!don.nuaNgay) { kq.ngay[iso] = { ...o, cong: 0, tre: 0 }; continue; }
    } else if (ngayCongTac?.has(iso) && laNgayLamViec(iso, ch)) {
      // Đi công tác: không chấm công tại công ty nhưng vẫn tính đủ công ngày đó
      const du = thuCua(iso) === 6 && ch.ca.thuBay === 'nua_ngay' ? 0.5 : 1;
      kq.congTac += 1;
      kq.cong += Math.max(r.cong, du);
      kq.tcThuong += r.tcThuong;
      kq.ngay[iso] = { ...o, kh: 'CT', cong: Math.max(r.cong, du), tre: 0 };
      continue;
    } else if (r.kyHieu === '?' && laNgayLamViec(iso, ch)) {
      kq.thieuCham += 1;
    }
    kq.cong += r.cong;
    kq.tcThuong += r.tcThuong;
    kq.tcNghiTuan += r.tcNghiTuan;
    kq.tcLe += r.tcLe;
    if (r.tre > 0) { kq.soLanTre += 1; kq.phutTre += r.tre; }
    kq.ngay[iso] = o;
  }
  return kq;
}

/* ------------------------------------------------------------------
   ĐỌC FILE MÁY CHẤM CÔNG
   ------------------------------------------------------------------ */

/**
 * Nhận hai dạng file thường gặp khi xuất từ phần mềm máy chấm công:
 *  A. Mỗi dòng một ngày: Mã chấm công | (Họ tên) | Ngày | Giờ vào | Giờ ra
 *  B. Nhật ký quẹt thẻ: Mã chấm công | Thời gian (ngày giờ), mỗi lần chấm một dòng
 *     → lần chấm sớm nhất trong ngày là giờ vào, muộn nhất là giờ ra.
 * Tên cột nhận dạng không phân biệt hoa thường, có dấu hay không dấu.
 */
export interface DongCham { ma: string; ten: string; ngay: string; gio: string[] }

const boDau = (t: string) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();

const docNgay = (v: any): string => {
  if (v instanceof Date && !isNaN(v.getTime())) return ngayISO(v);
  if (typeof v === 'number' && v > 20000) { // số ngày kiểu Excel
    const d = new Date(Math.round((v - 25569) * 86400000));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const t = String(v || '').trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
};

const docGio = (v: any): string => {
  if (v instanceof Date && !isNaN(v.getTime())) return `${String(v.getHours()).padStart(2, '0')}:${String(v.getMinutes()).padStart(2, '0')}`;
  if (typeof v === 'number') { // phần lẻ của ngày kiểu Excel
    const p = Math.round((v % 1) * 1440);
    return `${String(Math.floor(p / 60)).padStart(2, '0')}:${String(p % 60).padStart(2, '0')}`;
  }
  const m = /(\d{1,2}):(\d{2})/.exec(String(v || ''));
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
};

export function docFileChamCong(rows: any[][]): { dong: DongCham[]; loi: string } {
  // Tìm dòng tiêu đề trong 15 dòng đầu
  const tim = (h: string[], cac: string[]) => h.findIndex(x => cac.some(c => x === c || x.includes(c)));
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map(boDau);
    const cMa = tim(h, ['ma cham cong', 'ma cc', 'ac-no', 'ac no', 'user id', 'ma nv', 'ma nhan vien', 'id', 'ma']);
    const cTen = tim(h, ['ho ten', 'ho va ten', 'ten', 'name']);
    const cNgay = tim(h, ['ngay', 'date']);
    const cVao = tim(h, ['gio vao', 'vao', 'check in', 'time in', 'in']);
    const cRa = tim(h, ['gio ra', 'ra', 'check out', 'time out', 'out']);
    const cTG = tim(h, ['thoi gian', 'checktime', 'datetime', 'time', 'gio cham', 'gio']);
    if (cMa < 0 || (cNgay < 0 && cTG < 0)) continue;

    const nhom = new Map<string, DongCham>();
    const them = (ma: string, ten: string, ngay: string, gio: string) => {
      if (!ma || !ngay || !gio) return;
      const k = `${ma}|${ngay}`;
      if (!nhom.has(k)) nhom.set(k, { ma, ten, ngay, gio: [] });
      nhom.get(k)!.gio.push(gio);
    };
    for (const r of rows.slice(i + 1)) {
      const ma = String(r?.[cMa] ?? '').trim();
      if (!ma) continue;
      const ten = cTen >= 0 ? String(r[cTen] ?? '').trim() : '';
      if (cVao >= 0 && cRa >= 0 && cVao !== cRa && cNgay >= 0) {
        const ngay = docNgay(r[cNgay]);
        them(ma, ten, ngay, docGio(r[cVao]));
        them(ma, ten, ngay, docGio(r[cRa]));
      } else {
        const v = cTG >= 0 ? r[cTG] : r[cNgay];
        const ngay = docNgay(cNgay >= 0 && cTG >= 0 && cNgay !== cTG ? r[cNgay] : v);
        them(ma, ten, ngay, docGio(v));
      }
    }
    const dong = Array.from(nhom.values()).map(d => ({ ...d, gio: d.gio.filter(Boolean).sort() }));
    if (dong.length) return { dong, loi: '' };
  }
  return { dong: [], loi: 'Không nhận ra cấu trúc file. Cần có cột Mã chấm công, Ngày và Giờ vào/Giờ ra (hoặc cột Thời gian chấm).' };
}

/* ------------------------------------------------------------------
   THUẾ, BẢO HIỂM
   ------------------------------------------------------------------ */

/** Thuế TNCN lũy tiến từng phần trên thu nhập tính thuế của tháng */
export function tinhThueTNCN(thuNhapTinhThue: number, bac: ThongSoLuong['bacThue']) {
  let con = Math.max(0, thuNhapTinhThue), truoc = 0, thue = 0;
  for (const b of bac) {
    if (con <= 0) break;
    const tang = Math.min(con, b.den - truoc);
    thue += tang * b.ts;
    con -= tang;
    truoc = b.den;
  }
  return Math.round(thue);
}

export function tinhBaoHiem(mucDong: number, ts: ThongSoLuong) {
  const bhxhYt = Math.min(mucDong, ts.tranBHXH);
  const bhtn = Math.min(mucDong, ts.tranBHTN);
  const nld = bhxhYt * (ts.bhNLD.bhxh + ts.bhNLD.bhyt) + bhtn * ts.bhNLD.bhtn;
  const dn = bhxhYt * (ts.bhDN.bhxh + ts.bhDN.bhyt) + bhtn * ts.bhDN.bhtn;
  return { nld: Math.round(nld), dn: Math.round(dn) };
}

/**
 * Bỏ các trường undefined trước khi ghi: Firestore thật từ chối undefined
 * (bản demo chạy bộ nhớ nên không báo lỗi, dễ lọt).
 */
export function boUndefined<T>(v: T): T {
  if (Array.isArray(v)) return v.map(boUndefined) as any;
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, boUndefined(x)])) as any;
  }
  return v;
}

/* ------------------------------------------------------------------
   IN ẤN
   ------------------------------------------------------------------ */

/** Mở hộp in của trình duyệt cho một đoạn HTML khổ A4 */
export function inHTML(html: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open(); d.write(html); d.close();
  setTimeout(() => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 1000); }, 300);
}

export const CSS_IN = `
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Times New Roman', serif; font-size: 13px; color: #111; }
  h1 { font-size: 18px; text-align: center; margin: 4px 0 2px; text-transform: uppercase; }
  .phu { text-align: center; font-style: italic; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  td, th { border: 1px solid #333; padding: 5px 7px; vertical-align: top; }
  th { background: #eee; text-align: left; }
  .so { text-align: right; white-space: nowrap; }
  .dam td { font-weight: bold; }
  .ky { display: flex; justify-content: space-between; margin-top: 28px; text-align: center; }
  .ky div { width: 45%; }
  .ky b { display: block; margin-bottom: 60px; }
`;
