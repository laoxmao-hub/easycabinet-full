/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * HỒ SƠ CHẤT LƯỢNG DỰ ÁN
 *
 * Gom toàn bộ bằng chứng chất lượng của một dự án vào một bộ hồ sơ bàn giao:
 *
 *   A. Trình duyệt shop drawing — từng bản vẽ triển khai khai báo ở Dự Án được trình
 *                           chủ đầu tư/thiết kế duyệt trước khi kỹ thuật bóc tách và sản xuất
 *   B. Trình duyệt mẫu   — mẫu màu sơn, vân gỗ, phụ kiện, đá, mẫu thành phẩm trình duyệt
 *                           trước khi mua và sản xuất
 *                           (A và B dùng chung cơ chế: mỗi lần trình lại là một lần mới, giữ đủ lịch sử)
 *   C. Vật liệu đầu vào  — CO/CQ và biên bản nghiệm thu vật liệu theo từng mã vật tư
 *   D. Sản xuất tại xưởng — biên bản QC 4 khâu, lấy thẳng từ dữ liệu kiểm hàng của
 *                           từng cấu kiện (không nhập lại)
 *   E. Thi công lắp đặt  — phiếu yêu cầu nghiệm thu và biên bản nghiệm thu theo WBS
 *   F. Không phù hợp     — phiếu NCR: phát hiện → khắc phục → xác nhận đóng
 *   G. Bàn giao          — biên bản bàn giao, hướng dẫn sử dụng, bảo hành, hoàn công
 *
 * Dữ liệu nhập tay nằm chung một collection `qualityRecords`, phân biệt bằng `loai`.
 * File scan (PDF/ảnh) nằm riêng ở `qualityFiles` để bản ghi không vượt giới hạn 1MB
 * của một document Firestore — cùng cách Nhật ký thi công lưu ảnh hiện trường.
 */

export type LoaiHoSo = 'shop' | 'mau' | 'vat_lieu' | 'nghiem_thu' | 'ncr' | 'ban_giao' | 'chot';

export interface TepHoSo {
  id: string;
  name: string;
  size: number;
  type: string;
  /** Nhóm tệp trong một bản ghi, ví dụ 'co', 'cq', 'bien_ban', 'anh' */
  nhom?: string;
  uploadedAt?: string;
  uploadedBy?: string;
}

/** Kết quả nghiệm thu dùng chung cho vật liệu và công việc */
export type KetQua = 'dat' | 'dat_dk' | 'khong_dat';
export const NHAN_KET_QUA: Record<KetQua, { text: string; cls: string }> = {
  dat: { text: 'Đạt', cls: 'bg-emerald-100 text-emerald-700' },
  dat_dk: { text: 'Đạt có điều kiện', cls: 'bg-amber-100 text-amber-700' },
  khong_dat: { text: 'Không đạt', cls: 'bg-rose-100 text-rose-700' },
};

/* ── A. Trình duyệt mẫu ── */
export type LoaiMau = 'mau_son' | 'be_mat' | 'phu_kien' | 'da_kinh' | 'thanh_pham' | 'khac';
export const NHAN_LOAI_MAU: Record<LoaiMau, string> = {
  mau_son: 'Màu sơn',
  be_mat: 'Vân gỗ / bề mặt',
  phu_kien: 'Phụ kiện',
  da_kinh: 'Đá, kính',
  thanh_pham: 'Mẫu thành phẩm',
  khac: 'Khác',
};
export type TrangThaiMau = 'chuan_bi' | 'da_trinh' | 'duyet' | 'duyet_y_kien' | 'khong_duyet';
export const NHAN_TT_MAU: Record<TrangThaiMau, { text: string; cls: string }> = {
  chuan_bi: { text: 'Đang chuẩn bị', cls: 'bg-slate-200 text-slate-700' },
  da_trinh: { text: 'Chờ phản hồi', cls: 'bg-indigo-100 text-indigo-700' },
  duyet: { text: 'Đã duyệt', cls: 'bg-emerald-100 text-emerald-700' },
  duyet_y_kien: { text: 'Duyệt có ý kiến', cls: 'bg-amber-100 text-amber-700' },
  khong_duyet: { text: 'Không duyệt', cls: 'bg-rose-100 text-rose-700' },
};
export type KetQuaMau = 'duyet' | 'duyet_y_kien' | 'khong_duyet';
/** Một lần trình: Rev.01, Rev.02… */
export interface LanTrinh {
  lan: number;
  /** Phiên bản bản vẽ tại thời điểm trình (chỉ với shop drawing), ví dụ Rev.02 */
  phienBan?: string;
  ngayTrinh: string;          // yyyy-mm-dd
  nguoiTrinh: string;
  files: TepHoSo[];           // ảnh mẫu, catalogue, phiếu trình
  ketQua?: KetQuaMau;
  ngayPhanHoi?: string;
  nguoiDuyet?: string;
  yKien?: string;
  filesPhanHoi?: TepHoSo[];   // phiếu trình duyệt có chữ ký bên duyệt
}
export interface MauTrinhDuyet {
  id: string;
  /** 'mau' = trình duyệt mẫu, 'shop' = trình duyệt shop drawing */
  loai: 'mau' | 'shop';
  /** Mã bản vẽ ở Dự Án → Shop drawing (chỉ với loai 'shop') */
  maBanVe?: string;
  projectCode: string;
  soPhieu: string;            // TDM-<mã dự án>-001
  tenMau: string;
  loaiMau: LoaiMau;
  maWBS?: string;
  maVatTu?: string;
  thuongHieu?: string;
  maMau?: string;             // mã màu / mã sản phẩm của nhà cung cấp
  viTri?: string;             // vị trí áp dụng
  benDuyet: string;           // Chủ đầu tư, Tư vấn thiết kế…
  hanPhanHoi?: string;        // yyyy-mm-dd
  luuMau?: string;            // nơi lưu mẫu đối chứng
  trangThai: TrangThaiMau;
  lan: number;                // lần trình hiện tại
  lichSu: LanTrinh[];
  filesNhap: TepHoSo[];       // tệp của lần trình đang chuẩn bị
  createdAt?: any;
  createdByName?: string;
}
export const revMau = (n: number) => `Rev.${String(n).padStart(2, '0')}`;
export const mauDaDuyet = (m: MauTrinhDuyet) => m.trangThai === 'duyet' || m.trangThai === 'duyet_y_kien';
export const mauQuaHan = (m: MauTrinhDuyet, homNay: string) => m.trangThai === 'da_trinh' && !!m.hanPhanHoi && m.hanPhanHoi < homNay;

/* ── B. Vật liệu đầu vào ── */
export interface HoSoVatLieu {
  id: string;
  loai: 'vat_lieu';
  projectCode: string;
  materialCode: string;
  materialName?: string;
  unit?: string;
  ketQua?: KetQua;
  ghiChu?: string;
  nguoiNghiemThu?: string;
  ngayNghiemThu?: string;     // yyyy-mm-dd
  files: TepHoSo[];
  createdAt?: any;
  updatedByName?: string;
}

/* ── D. Nghiệm thu công việc tại công trường ── */
export type TrangThaiNT = 'cho_nghiem_thu' | 'da_nghiem_thu';
export interface PhieuNghiemThu {
  id: string;
  loai: 'nghiem_thu';
  projectCode: string;
  soPhieu: string;            // NT-<mã dự án>-001
  maWBS: string;
  tenCongViec?: string;
  viTri?: string;
  khoiLuong: number;
  donVi?: string;
  ngayYeuCau: string;         // yyyy-mm-dd
  ngayNghiemThu: string;      // ngày hẹn hoặc ngày thực tế
  thanhPhan: Array<{ ten: string; chucDanh: string; donVi: string }>;
  trangThai: TrangThaiNT;
  ketQua?: KetQua;
  tonTai?: string;            // tồn tại cần khắc phục khi đạt có điều kiện
  files: TepHoSo[];
  createdAt?: any;
  createdByName?: string;
  nghiemThuBoi?: string;
}

/* ── E. Phiếu không phù hợp (NCR) ── */
export type NguonNCR = 'qc_xuong' | 'cong_truong' | 'chu_dau_tu' | 'vat_lieu';
export const NHAN_NGUON_NCR: Record<NguonNCR, string> = {
  qc_xuong: 'QC xưởng',
  cong_truong: 'Công trường',
  chu_dau_tu: 'Chủ đầu tư phản ánh',
  vat_lieu: 'Vật liệu đầu vào',
};
export type MucDoNCR = 'nhe' | 'nang' | 'nghiem_trong';
export const NHAN_MUC_DO_NCR: Record<MucDoNCR, { text: string; cls: string }> = {
  nhe: { text: 'Nhẹ', cls: 'bg-slate-200 text-slate-700' },
  nang: { text: 'Nặng', cls: 'bg-amber-100 text-amber-700' },
  nghiem_trong: { text: 'Nghiêm trọng', cls: 'bg-rose-100 text-rose-700' },
};
export type TrangThaiNCR = 'mo' | 'dang_xu_ly' | 'cho_xac_nhan' | 'da_dong';
export const NHAN_TT_NCR: Record<TrangThaiNCR, { text: string; cls: string }> = {
  mo: { text: 'Mới mở', cls: 'bg-rose-100 text-rose-700' },
  dang_xu_ly: { text: 'Đang khắc phục', cls: 'bg-amber-100 text-amber-700' },
  cho_xac_nhan: { text: 'Chờ xác nhận', cls: 'bg-indigo-100 text-indigo-700' },
  da_dong: { text: 'Đã đóng', cls: 'bg-emerald-100 text-emerald-700' },
};
export interface PhieuNCR {
  id: string;
  loai: 'ncr';
  projectCode: string;
  soPhieu: string;            // NCR-<mã dự án>-001
  ngayPhatHien: string;       // yyyy-mm-dd
  nguon: NguonNCR;
  doiTuong: string;           // mã cấu kiện #n, mã WBS hoặc mã vật tư
  /** Liên kết về instance QC khi NCR sinh từ lỗi kiểm hàng: `${moduleId}|${instanceIndex}|${stage}` */
  lienKetQC?: string;
  moTa: string;
  mucDo: MucDoNCR;
  nguyenNhan?: string;
  bienPhap?: string;
  phuTrachUid?: string;
  phuTrachTen?: string;
  hanXuLy?: string;           // yyyy-mm-dd
  trangThai: TrangThaiNCR;
  ketQuaKhacPhuc?: string;
  dongBoi?: string;
  dongLuc?: string;
  files: TepHoSo[];
  createdAt?: any;
  createdByName?: string;
}

/* ── F. Tài liệu bàn giao ── */
export const TAI_LIEU_BAN_GIAO: Array<{ ma: string; ten: string; moTa: string; batBuoc: boolean }> = [
  { ma: 'bien_ban_ban_giao', ten: 'Biên bản nghiệm thu hoàn thành và bàn giao', moTa: 'Có chữ ký chủ đầu tư, xác nhận toàn bộ hạng mục', batBuoc: true },
  { ma: 'ban_ve_hoan_cong', ten: 'Bản vẽ hoàn công', moTa: 'Bản vẽ thể hiện đúng hiện trạng đã lắp đặt', batBuoc: true },
  { ma: 'huong_dan_su_dung', ten: 'Hướng dẫn sử dụng và bảo quản', moTa: 'Cách vệ sinh bề mặt, chỉnh bản lề, ray, tải trọng', batBuoc: true },
  { ma: 'phieu_bao_hanh', ten: 'Phiếu bảo hành', moTa: 'Thời hạn và phạm vi bảo hành từng hạng mục', batBuoc: true },
  { ma: 'khac', ten: 'Tài liệu khác', moTa: 'Ảnh hoàn thiện, catalogue phụ kiện…', batBuoc: false },
];
export interface TaiLieuBanGiao {
  id: string;
  loai: 'ban_giao';
  projectCode: string;
  maTaiLieu: string;
  ghiChu?: string;
  files: TepHoSo[];
  createdAt?: any;
  updatedByName?: string;
}

export interface ChotHoSo {
  id: string;
  loai: 'chot';
  projectCode: string;
  chotBoi: string;
  chotLuc: string;
  tyLe: number;
}

export type BanGhiChatLuong = MauTrinhDuyet | HoSoVatLieu | PhieuNghiemThu | PhieuNCR | TaiLieuBanGiao | ChotHoSo;

/** Id cố định cho bản ghi một-một (vật liệu, tài liệu bàn giao, chốt) */
export const idVatLieu = (ma: string, maVT: string) => `${ma}__vl__${maVT}`.replace(/[/.#$[\]]/g, '_');
export const idBanGiao = (ma: string, maTL: string) => `${ma}__bg__${maTL}`;
export const idChot = (ma: string) => `${ma}__chot`;
export const idShop = (ma: string, maBanVe: string) => `${ma}__sd__${maBanVe}`.replace(/[/.#$[\]]/g, '_');

/** Số phiếu tiếp theo trong dự án: TIEN_TO-<mã dự án>-001 */
export function soPhieuTiep(tienTo: string, ma: string, dsSo: string[]): string {
  const dau = `${tienTo}-${ma}-`;
  const lon = dsSo.filter(s => s?.startsWith(dau)).map(s => Number(s.slice(dau.length)) || 0);
  return `${dau}${String((lon.length ? Math.max(...lon) : 0) + 1).padStart(3, '0')}`;
}

/** NCR quá hạn: chưa đóng, chưa báo khắc phục xong và đã qua hạn xử lý */
export const ncrQuaHan = (n: PhieuNCR, homNay: string) =>
  (n.trangThai === 'mo' || n.trangThai === 'dang_xu_ly') && !!n.hanXuLy && n.hanXuLy < homNay;

/* ------------------------------------------------------------------
   MỨC ĐỘ ĐẦY ĐỦ CỦA BỘ HỒ SƠ
   ------------------------------------------------------------------ */

export interface MucHoSo {
  ma: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
  ten: string;
  moTa: string;
  xong: number;
  tong: number;
  /** Danh sách cụ thể còn thiếu để người dùng biết phải làm gì */
  thieu: string[];
}

export const tyLeMuc = (m: MucHoSo) => (m.tong > 0 ? m.xong / m.tong : 1);

/** Tỷ lệ chung: trung bình các mục có phát sinh hồ sơ */
export function tyLeChung(ds: MucHoSo[]): number {
  const co = ds.filter(m => m.tong > 0);
  if (co.length === 0) return 0;
  return co.reduce((a, m) => a + tyLeMuc(m), 0) / co.length;
}
