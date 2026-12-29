/**
 * HỢP ĐỒNG KHÁCH HÀNG VÀ NHÀ CUNG CẤP
 *
 * Một collection `contracts`, phân biệt bằng `loai`:
 *  - khach : hợp đồng bán với khách hàng, luôn gắn một dự án. Giá trị hiện hành (gồm phụ lục)
 *            được ghi ngược vào projectConfigs.giaTriHopDong để Dự Án, Dữ liệu khách hàng,
 *            Ngân sách và Báo cáo dùng chung một con số.
 *  - ncc   : hợp đồng mua với nhà cung cấp, theo dự án hoặc hợp đồng nguyên tắc (dùng cho mọi dự án).
 *            Đơn đặt hàng (PO), đề nghị thanh toán (ĐNTT) và phiếu chi tự gắn vào hợp đồng phù hợp.
 *
 * Tiền đã thu / đã chi KHÔNG nhập tay ở hợp đồng mà cộng từ sổ thu chi (financeTransactions):
 * phiếu mang hopDongId thì gắn thẳng; phiếu cũ chưa có hopDongId được gắn theo dự án + đối tác.
 */
import { laTrungTam, timKhoanMuc } from './financeCodes';

export type LoaiHopDong = 'khach' | 'ncc';
export type TrangThaiHD = 'nhap' | 'hieu_luc' | 'thanh_ly' | 'huy';

export interface PhuLucHD { id: string; so: string; ngay: string; noiDung: string; giaTriTang: number }
export interface DotThanhToan { id: string; ten: string; tyLe: number; soTien: number; dieuKien: string; han: string }
export interface BaoLanhHD { id: string; loai: 'tam_ung' | 'thuc_hien' | 'bao_hanh'; so: string; nganHang: string; soTien: number; hetHan: string }
export interface TepHD {
  id: string; ten: string; type: string; nhom: string;
  /** Đường dẫn Cloudinary (bản mới) — bản cũ lưu data URL trong contractFiles */
  url?: string; publicId?: string;
}

export interface HopDong {
  id: string;
  loai: LoaiHopDong;
  soHD: string;
  tenHD: string;
  ngayKy: string;
  ngayHetHan?: string;
  doiTacCode: string;
  doiTacTen: string;
  projectCode?: string;
  projectName?: string;
  /** HĐ khách: dự án kinh doanh (Dữ liệu khách hàng → dự án Sale tạo) mà hợp đồng thuộc về */
  duAnKDId?: string;
  maKD?: string;
  /** HĐ NCC lập từ PO đã hoàn tất */
  poIds?: string[];
  soPOs?: string[];
  /** Chỉ hợp đồng NCC: theo dự án hay nguyên tắc */
  phamVi?: 'du_an' | 'nguyen_tac';
  /** HĐ NCC gia công ngoài do xưởng quản lý (Sản xuất › Hợp đồng gia công) — tách khỏi HĐ của phòng mua hàng */
  boPhan?: 'xuong_gcn';
  giaTriTruocThue: number;
  vat: number;               // %
  giaTri: number;            // gồm VAT, chưa gồm phụ lục
  phuLuc?: PhuLucHD[];
  dotTT?: DotThanhToan[];
  baoHanhThang?: number;
  giuLaiBH?: number;         // % giữ lại bảo hành
  baoLanh?: BaoLanhHD[];
  trangThai: TrangThaiHD;
  tep?: TepHD[];
  nguoiPhuTrach?: string;
  ghiChu?: string;
  createdAt?: any;
  createdByName?: string;
}

export const NHAN_TRANG_THAI_HD: Record<TrangThaiHD, { chu: string; cls: string }> = {
  nhap: { chu: 'Đang soạn', cls: 'bg-slate-200 text-slate-700' },
  hieu_luc: { chu: 'Đang hiệu lực', cls: 'bg-emerald-100 text-emerald-700' },
  thanh_ly: { chu: 'Đã thanh lý', cls: 'bg-indigo-100 text-indigo-700' },
  huy: { chu: 'Đã huỷ', cls: 'bg-rose-100 text-rose-700' },
};

export const NHAN_BAO_LANH: Record<BaoLanhHD['loai'], string> = {
  tam_ung: 'Bảo lãnh tạm ứng', thuc_hien: 'Bảo lãnh thực hiện HĐ', bao_hanh: 'Bảo lãnh bảo hành',
};

export const NHOM_TEP_HD = [
  { k: 'hop_dong', ten: 'Hợp đồng đã ký' },
  { k: 'phu_luc', ten: 'Phụ lục' },
  { k: 'bao_gia', ten: 'Báo giá / BOQ đính kèm' },
  { k: 'bao_lanh', ten: 'Thư bảo lãnh' },
  { k: 'thanh_ly', ten: 'Biên bản thanh lý' },
  { k: 'khac', ten: 'Khác' },
];

/** Mẫu đợt thanh toán hay dùng */
export const MAU_DOT_TT: Record<LoaiHopDong, Array<{ ten: string; dot: Array<[string, number, string]> }>> = {
  khach: [
    { ten: '30 · 35 · 30 · 5', dot: [['Tạm ứng khi ký HĐ', 30, 'Ký hợp đồng'], ['Đợt 2 — giao hàng đợt 1', 35, 'Giao hàng đợt 1 tại công trình'], ['Đợt 3 — hoàn thành lắp đặt', 30, 'Nghiệm thu bàn giao'], ['Giữ lại bảo hành', 5, 'Hết thời hạn bảo hành']] },
    { ten: '50 · 45 · 5', dot: [['Tạm ứng khi ký HĐ', 50, 'Ký hợp đồng'], ['Nghiệm thu bàn giao', 45, 'Nghiệm thu bàn giao'], ['Giữ lại bảo hành', 5, 'Hết thời hạn bảo hành']] },
  ],
  ncc: [
    { ten: '30 · 70', dot: [['Tạm ứng', 30, 'Ký hợp đồng / xác nhận PO'], ['Thanh toán còn lại', 70, 'Giao đủ hàng, kho xác nhận']] },
    { ten: '100% sau giao', dot: [['Thanh toán toàn bộ', 100, 'Giao đủ hàng, có hoá đơn']] },
  ],
};

export const giaTriHienHanh = (h: Pick<HopDong, 'giaTri' | 'phuLuc'>) =>
  (h.giaTri || 0) + (h.phuLuc || []).reduce((a, p) => a + (p.giaTriTang || 0), 0);

const conHieuLuc = (h: HopDong) => h.trangThai === 'hieu_luc' || h.trangThai === 'thanh_ly';

/* ------------------------------------------------------------------ */
/*  Gắn phiếu thu chi vào hợp đồng                                    */
/* ------------------------------------------------------------------ */
export interface GiaoDichHD {
  id: string; soPhieu?: string; ngay: string; loai: 'thu' | 'chi'; khoanMuc: string; projectCode: string;
  soTien: number; nccCode?: string; doiTac?: string; hopDongId?: string; dienGiai?: string; taiKhoan?: string;
}

/** Hợp đồng phù hợp nhất cho một phiếu chưa chọn hợp đồng (null nếu không có) */
export function hopDongChoPhieu<T extends HopDong>(
  ds: T[], p: { loai: 'thu' | 'chi'; projectCode?: string; nccCode?: string; ngay?: string; khoanMuc?: string },
): T | null {
  const km = timKhoanMuc(p.khoanMuc || '');
  if (km && (km.khoi === 'noi_bo' || km.khoi === 'gop_von')) return null;
  if (p.loai === 'thu') {
    if (km && km.khoi !== 'doanh_thu') return null;
    if (!p.projectCode || laTrungTam(p.projectCode)) return null;
    return ds.filter(h => h.loai === 'khach' && conHieuLuc(h) && h.projectCode === p.projectCode)
      .sort((a, b) => (a.ngayKy || '').localeCompare(b.ngayKy || ''))[0] || null;
  }
  if (!p.nccCode) return null;
  const hop = ds.filter(h => h.loai === 'ncc' && conHieuLuc(h) && h.doiTacCode === p.nccCode &&
    (!p.ngay || !h.ngayKy || p.ngay >= h.ngayKy));
  return hop.find(h => h.phamVi !== 'nguyen_tac' && h.projectCode && h.projectCode === p.projectCode)
    || hop.find(h => h.phamVi === 'nguyen_tac')
    || null;
}

/** Map hopDongId → các phiếu thu/chi của hợp đồng đó */
export function ganGiaoDich<T extends GiaoDichHD>(ds: HopDong[], gd: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>(ds.map(h => [h.id, []]));
  gd.forEach(g => {
    if (g.hopDongId) {
      if (m.has(g.hopDongId)) m.get(g.hopDongId)!.push(g);
      return;
    }
    const h = hopDongChoPhieu(ds, { loai: g.loai, projectCode: g.projectCode, nccCode: g.nccCode, ngay: g.ngay, khoanMuc: g.khoanMuc });
    if (h && ((h.loai === 'khach' && g.loai === 'thu') || (h.loai === 'ncc' && g.loai === 'chi'))) m.get(h.id)!.push(g);
  });
  return m;
}

/** Tiền đã thu (khách) / đã chi (NCC) của một hợp đồng từ danh sách phiếu đã gắn */
export const daThanhToan = (h: HopDong, gd: GiaoDichHD[]) =>
  gd.filter(g => (h.loai === 'khach' ? g.loai === 'thu' : g.loai === 'chi')).reduce((a, g) => a + (g.soTien || 0), 0);

export interface TienDoDot extends DotThanhToan { daTT: number; conLai: number; quaHan: boolean; sapDen: boolean }

/** Phân tiền đã thanh toán vào các đợt theo thứ tự */
export function tienDoDot(h: HopDong, da: number, homNay = new Date().toISOString().slice(0, 10)): TienDoDot[] {
  let con = da;
  const sau7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  return (h.dotTT || []).map(d => {
    const tra = Math.max(0, Math.min(d.soTien, con));
    con -= tra;
    const conLai = d.soTien - tra;
    return {
      ...d, daTT: tra, conLai,
      quaHan: conLai > 0 && !!d.han && d.han < homNay,
      sapDen: conLai > 0 && !!d.han && d.han >= homNay && d.han <= sau7,
    };
  });
}

/** Đợt kế tiếp còn phải thanh toán */
export const dotKeTiep = (dots: TienDoDot[]) => dots.find(d => d.conLai > 0) || null;

/* ------------------------------------------------------------------ */
/*  Đơn đặt hàng NCC thuộc hợp đồng nào                               */
/* ------------------------------------------------------------------ */
/** HĐ gia công ngoài của xưởng */
/**
 * HĐ gia công ngoài của xưởng: có dấu boPhan, hoặc (dữ liệu trước khi có dấu) số HĐ dạng …/HĐGC/…, hay chỉ gắn đơn gia công ngoài.
 * poGcnIds: id các đơn đặt gia công (phamVi 'xuong_gcn') nếu nơi gọi có danh sách đơn.
 */
export const laHDXuong = (h: any, poGcnIds?: Set<string>) => h?.boPhan === 'xuong_gcn'
  || /(^|\/)HĐGC[-/]/.test(String(h?.soHD || '')) || String(h?.id || '').startsWith('mau_gcn_hd')
  || (!!poGcnIds && (h?.poIds || []).length > 0 && (h.poIds as string[]).every(id => poGcnIds.has(id)));
/** Hợp đồng cùng phạm vi với đơn: đơn gia công ngoài chỉ gắn HĐ của xưởng, đơn mua hàng chỉ gắn HĐ của phòng mua hàng */
export const hdCungPhamViPO = <T extends HopDong>(ds: T[], po: { phamVi?: string }) => ds.filter(h => laHDXuong(h) === (po?.phamVi === 'xuong_gcn'));

export function hopDongCuaPO<T extends HopDong>(ds: T[], po: { supplierCode?: string; projectCode?: string; hopDongId?: string; ngay?: string; phamVi?: string }): T | null {
  if (po.hopDongId) return ds.find(h => h.id === po.hopDongId) || null;
  return hopDongChoPhieu(hdCungPhamViPO(ds, po), { loai: 'chi', nccCode: po.supplierCode, projectCode: po.projectCode, ngay: po.ngay });
}

export const ngayCua = (v: any): string => {
  if (!v) return '';
  if (typeof v === 'string') return v.slice(0, 10);
  const d = typeof v.toDate === 'function' ? v.toDate() : typeof v.seconds === 'number' ? new Date(v.seconds * 1000) : new Date(v);
  return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

export const soNgayConLai = (ngay?: string) => {
  if (!ngay) return Infinity;
  return Math.ceil((new Date(ngay).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 864e5);
};
