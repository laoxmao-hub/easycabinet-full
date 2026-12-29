/**
 * ĐỀ NGHỊ VẬT TƯ - GIA CÔNG NGOÀI — mua hàng riêng của xưởng, hai loại phiếu:
 *   - 'gia_cong': các mục gia công ngoài theo BOM phát hành của dự án (xưởng nhận hàng)
 *   - 'vat_tu'  : vật tư sử dụng chung cho xưởng (keo, vít, giấy nhám, CCDC…) — không gắn dự án,
 *                 trung tâm chi phí XUONG, kho nhận cộng tồn
 *
 * Quy trình (riêng xưởng, tách khỏi menu Mua hàng chung):
 *   1. THỦ KHO LẬP phiếu đề nghị (bước "lap_dnvt_xuong"): mục, số lượng, ngày cần giao
 *   2. KẾ HOẠCH KIỂM (bước "gcn_ke_hoach_kiem" trong ma trận phê duyệt) — đối chiếu số lượng với BOM / tồn / tiến độ
 *   3. MUA HÀNG LẬP ĐỀ NGHỊ MUA HÀNG (bước "lap_dnmh_xuong", ĐNMH) ngay trong menu xưởng: NCC, đơn giá, VAT theo NCC,
 *      chi phí khác, file báo giá (lưu trữ)
 *   4. CEO DUYỆT ĐNMH (bước "gcn_ceo_duyet") — có thể trả lại Mua hàng sửa ĐNMH
 *   5. Mua hàng phát hành đơn đặt hàng cho từng NCC (tiền hàng + chi phí khác + VAT) → gửi NCC → NCC xác nhận
 *   6. THANH TOÁN theo quy trình mua hàng chung (Hợp đồng NCC / ĐNTT ở màn Thanh toán)
 *   7. Nhận hàng: gia công — xưởng nhận; vật tư xưởng — kho nhận, cộng tồn
 *
 * Phiếu cũ (trước khi thủ kho xưởng tự lập ĐNMH) đã chuyển sang phòng Mua hàng vẫn giữ trạng thái
 * 'chuyen_mua_hang' và đi theo quy trình mua hàng chung như trước.
 *
 * Dữ liệu dùng chung collection với mua hàng (purchaseRequests / purchaseOrders) nên màn Thanh toán, Hợp đồng NCC
 * nhận đơn gia công như đơn mua thường; đánh dấu phamVi = 'xuong_gcn' để các màn Mua hàng chung bỏ qua.
 */
import { addDoc, collection, doc, getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { giaTriNCC, giaTriPhieu, vatCua, type ChiPhiKhac } from './giaTriDonMua';
import type { TepChungTu } from './chungTuKho';
import type { TepGCN } from './bomDuAn';
import { nguoiNhanBuoc } from './nguoiNhanBuoc';
import { khoXacNhanNhanHang } from './nhanHang';

export const PHAM_VI_GCN = 'xuong_gcn';
export const laPhieuGCN = (d: any) => d?.phamVi === PHAM_VI_GCN;

/** Loại phiếu của xưởng — phiếu cũ không có trường loaiPhieu là gia công ngoài */
export type LoaiPhieuXuong = 'gia_cong' | 'vat_tu';
export const loaiPhieuXuong = (d: any): LoaiPhieuXuong => (d?.loaiPhieu === 'vat_tu' ? 'vat_tu' : 'gia_cong');
export const laVatTuXuong = (d: any) => laPhieuGCN(d) && loaiPhieuXuong(d) === 'vat_tu';
export const TEN_LOAI_PHIEU: Record<LoaiPhieuXuong, string> = { gia_cong: 'Gia công ngoài', vat_tu: 'Vật tư dùng chung xưởng' };
/** Trung tâm chi phí của phiếu vật tư dùng chung — dùng chung một mã xưởng với Kho hàng */
export const MA_XUONG = 'GENERAL_XUONG';
/** Tiền tố số chứng từ của xưởng (DNVT-XUONG-…, DNCC-XUONG-…) */
export const TIEN_TO_XUONG = 'XUONG';
export const TEN_XUONG = 'Vật tư dùng chung xưởng';

export type TrangThaiGCN = 'cho_ke_hoach' | 'cho_dnmh' | 'cho_ceo' | 'da_duyet' | 'da_dat' | 'chuyen_mua_hang' | 'da_mua_quy' | 'tra_lai' | 'tu_choi' | 'da_huy';
export const NHAN_GCN: Record<TrangThaiGCN, { text: string; cls: string; buoc: number }> = {
  tra_lai: { text: 'Trả lại · cần sửa', cls: 'bg-orange-100 text-orange-700', buoc: 0 },
  cho_ke_hoach: { text: 'Chờ Kế hoạch kiểm', cls: 'bg-amber-100 text-amber-700', buoc: 1 },
  cho_dnmh: { text: 'Kế hoạch đã kiểm · chờ lập ĐNMH', cls: 'bg-violet-100 text-violet-700', buoc: 2 },
  cho_ceo: { text: 'ĐNMH chờ CEO duyệt', cls: 'bg-sky-100 text-sky-700', buoc: 3 },
  da_duyet: { text: 'CEO đã duyệt · chờ phát hành đơn', cls: 'bg-indigo-100 text-indigo-700', buoc: 4 },
  da_dat: { text: 'Đã phát hành đơn đặt hàng', cls: 'bg-emerald-100 text-emerald-700', buoc: 5 },
  /** Phiếu vật tư dùng chung xưởng: CEO đã duyệt → thành ĐNVT (supplyRequests) cho Mua hàng lập ĐNMH theo quy trình chung */
  chuyen_mua_hang: { text: 'CEO đã duyệt · Mua hàng lập ĐNMH', cls: 'bg-emerald-100 text-emerald-700', buoc: 5 },
  tu_choi: { text: 'Bị từ chối', cls: 'bg-rose-100 text-rose-700', buoc: -1 },
  da_huy: { text: 'Đã huỷ', cls: 'bg-slate-200 text-slate-600', buoc: -1 },
  /** Vật tư nhỏ lẻ: thủ kho đã mua, tự thanh toán bằng quỹ thủ kho và nhập kho — chờ giải chi */
  da_mua_quy: { text: 'Đã mua bằng quỹ thủ kho · nhập kho', cls: 'bg-emerald-100 text-emerald-700', buoc: 5 },
};
/** Huỷ được khi chưa phát hành đơn đặt hàng (đã phát hành thì xử lý ở đơn đặt hàng) */
export const HUY_DUOC_GCN: TrangThaiGCN[] = ['tra_lai', 'cho_ke_hoach', 'cho_dnmh', 'cho_ceo', 'da_duyet'];
export const BUOC_XUONG = ['Thủ kho lập đề nghị', 'Kế hoạch kiểm', 'Thủ kho lập ĐNMH', 'CEO duyệt ĐNMH', 'Phát hành đơn'];
/**
 * Phiếu vật tư dùng chung xưởng: thủ kho lập ĐNVT → Kế hoạch kiểm → CEO duyệt → chuyển Mua hàng
 * (Quản lý chuỗi cung ứng) lập ĐNMH và mua theo quy trình chung (CEO duyệt ĐNMH → đơn NCC → thanh toán → kho nhận).
 */
export const BUOC_VT_XUONG = ['Thủ kho lập ĐNVT', 'Kế hoạch kiểm', 'CEO duyệt', 'Mua hàng lập ĐNMH'];
/**
 * Phiếu vật tư xưởng nhỏ lẻ, thủ kho tự mua (thuKhoTuMua): thủ kho lập ĐNVT → Kế hoạch kiểm → thủ kho lập ĐNMH
 * (NCC, đơn giá, VAT) → CEO duyệt ĐNMH → thủ kho phát hành đơn; thanh toán chung, kho nhận cộng tồn.
 */
export const laVTTuMua = (d: any) => loaiPhieuXuong(d) === 'vat_tu' && !!d?.thuKhoTuMua;
/** Hạn mức vật tư nhỏ lẻ thủ kho tự mua: giá trị ĐNMH (gồm VAT, chi phí khác) phải dưới 3.000.000 đ */
export const HAN_MUC_TU_MUA = 3_000_000;
/** Bước của phiếu vật tư nhỏ lẻ thủ kho tự mua, tự thanh toán bằng quỹ riêng rồi giải chi */
export const BUOC_VT_TU_MUA = ['Thủ kho lập ĐNVT', 'Kế hoạch kiểm', 'Thủ kho lập ĐNMH (< 3 triệu)', 'CEO duyệt', 'Mua · thanh toán quỹ · nhập kho', 'Giải chi'];
/** Mã chi phí mặc định khi giải chi vật tư nhỏ lẻ xưởng */
export const MA_CP_VT_NHO_LE = 'CPVH1';
/** Nguồn của ĐNVT (supplyRequests) sinh từ phiếu vật tư dùng chung xưởng */
export const NGUON_VT_XUONG = 'xuong_vat_tu';
/** Bước đang ở (0-based) của phiếu theo loại; -1 = từ chối / huỷ; vượt độ dài = xong */
export function buocPhieuXuong(d: any, coDNMH = false): { buoc: string[]; hienTai: number } {
  const tt = d?.gcnTrangThai as TrangThaiGCN;
  if (loaiPhieuXuong(d) !== 'vat_tu') {
    return { buoc: BUOC_XUONG, hienTai: tt === 'tu_choi' || tt === 'da_huy' ? -1 : tt === 'tra_lai' ? 0 : (NHAN_GCN[tt] || NHAN_GCN.cho_ke_hoach).buoc };
  }
  // Vật tư nhỏ lẻ thủ kho tự mua, hoặc phiếu cũ đang dở theo cách thủ kho tự lập ĐNMH: các bước như gia công ngoài
  if (laVTTuMua(d)) {
    // coDNMH ở đây = đã giải chi xong khoản mua
    const hienTai = tt === 'tu_choi' || tt === 'da_huy' ? -1 : tt === 'tra_lai' ? 0 : tt === 'cho_ke_hoach' ? 1 : tt === 'cho_dnmh' ? 2
      : tt === 'cho_ceo' ? 3 : tt === 'da_duyet' ? 4 : tt === 'da_mua_quy' ? (coDNMH ? 6 : 5) : 0;
    return { buoc: BUOC_VT_TU_MUA, hienTai };
  }
  if (['cho_dnmh', 'da_duyet', 'da_dat'].includes(tt)) {
    const hienTai = (NHAN_GCN[tt] || NHAN_GCN.cho_ke_hoach).buoc;
    return { buoc: BUOC_XUONG, hienTai };
  }
  const hienTai = tt === 'tu_choi' || tt === 'da_huy' ? -1 : tt === 'tra_lai' ? 0 : tt === 'cho_ke_hoach' ? 1 : tt === 'cho_ceo' ? 2
    : tt === 'chuyen_mua_hang' ? (coDNMH ? 4 : 3) : 0;
  return { buoc: BUOC_VT_XUONG, hienTai };
}

/** Số ĐNMH của phiếu xưởng: DNVT-XUONG-002 → DNMH-XUONG-VT-002; GCN-<dự án>-001 → DNMH-GCN-<dự án>-001 */
export const soDNMHXuong = (soPhieu: string) =>
  String(soPhieu || '').replace(/^DNVT-(.*)-(\d+)$/, 'DNMH-$1-VT-$2').replace(/^GCN-/, 'DNMH-GCN-');

/** VAT theo NCC đã lưu ở ĐNMH xưởng; phiếu cũ chưa có ĐNMH → không tính VAT (khớp giá đã duyệt trước đây) */
export const vatNCCXuong = (d: any): Record<string, number> | null => (d?.dnmh ? (d.vatNCC || {}) : null);
export const giaTriXuong = (d: any) => giaTriPhieu(d?.items || [], d?.chiPhiKhac, vatNCCXuong(d));

/** Mục BOM sản xuất thuộc diện gia công ngoài (phụ kiện PK- không tính) */
export function laMucGCN(e: any): boolean {
  if (e?.classification === 'Phụ kiện' || String(e?.moduleCode || '').startsWith('PK-')) return false;
  const pl = String(e?.classification || '').toLowerCase();
  if (pl === 'gia công ngoài') return true;
  if (pl) return false;
  const ma = String(e?.moduleCode || '').toLowerCase();
  return /gcn|gia ?cong ?ngoai|giacongngoai|outsource/.test(ma);
}

/** Dòng BOM vật tư Kỹ thuật phát hành (materialBOM) thuộc diện gia công ngoài: nhóm / mã / tên ghi GCN hoặc "gia công ngoài". Chỉ nhận dòng do Kỹ thuật phát hành (nguon = 'ky_thuat'). */
export function laDongBomKTGCN(r: any): boolean {
  if (r?.nguon !== 'ky_thuat') return false;
  const chuoi = [r?.materialCategory, r?.productGroupCode, r?.materialCode, r?.materialName, r?.note].filter(Boolean).join(' ').toLowerCase();
  return /\bgcn\b|gcn-|gia công ngoài|gia cong ngoai/.test(chuoi);
}

/** Quy cách hiển thị của mục BOM: D x R x C (mm) */
export function quyCachMuc(e: any): string {
  const d = [e?.length || e?.width, e?.depth || e?.pDepth, e?.height || e?.pHeight].map(x => Number(x) || 0);
  return d.some(x => x > 0) ? d.map(x => x || '—').join(' × ') : '';
}

export interface DongGCN {
  /** id mục BOM (gia công) hoặc id vật tư trong Danh mục (vật tư xưởng) */
  entryId: string;
  materialCode: string;          // mã mục BOM (moduleCode)
  materialName: string;          // tên / cụm
  quyCach: string;
  vatLieu: string;
  unit: string;
  slBom: number;
  slDaDeNghi: number;            // đã đề nghị ở các phiếu GCN khác (chưa bị từ chối)
  quantity: number;              // số lượng đề nghị gia công
  chonNCC: string;
  tenNCC?: string;
  donGia: number;
  ghiChu: string;
  /** Vật tư xưởng: tồn kho lúc lập phiếu, tồn tối thiểu, dùng cho việc gì */
  tonKho?: number;
  tonToiThieu?: number;
  mucDich?: string;
  /** Vật tư tùy chỉnh ngoài danh mục (kho không cộng tồn được đến khi có mã trong danh mục) */
  tuyChinh?: boolean;
  /** NCC gõ mới, chưa có trong danh mục NCC */
  nccMoi?: boolean;
  /** Chỉ dùng trên form: chữ đang gõ ở ô NCC (không lưu) */
  nhapNCC?: string;
  /** Gia công: nguồn dòng — cấu kiện BOM sản xuất hay dòng BOM vật tư kỹ thuật phát hành */
  nguon?: 'bom_sx' | 'bom_kt';
  /** để màn Mua hàng / trạng thái dùng chung nhận ra đã có báo giá */
  baoGia?: Array<{ ncc: string; donGia: number }>;
  /** bản vẽ / tài liệu đính kèm của mục BOM (file kỹ thuật ở Bước 4) — đi theo phiếu sang xưởng, NCC */
  tepDinhKem?: TepGCN[];
}

export const tongTienGCN = (items: DongGCN[]) => items.reduce((a, i) => a + (Number(i.donGia) || 0) * (Number(i.quantity) || 0), 0);

/** Chuẩn hoá chuỗi để so khoá mục BOM (bỏ dấu, chữ thường, gộp khoảng trắng) */
const chuanKhoa = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/\s+/g, ' ').trim();
/** Tên phân biệt của dòng BOM kỹ thuật: mục GCN đã phân loại thì giữ nguyên tên; dòng khác ghép thêm mã thương hiệu (chưa khai thì ghi chú) */
export const tenMucBomKT = (r: any) => r?.giaCongNgoai === true
  ? String(r?.materialName || '')
  : [r?.materialName, r?.brandCode || r?.brandName || r?.note].filter(Boolean).join(' · ');
/** Viết tắt tên (bỏ dấu): lấy chữ đầu của các chữ; thiếu ký tự thì lấy tiếp chữ kế tiếp trong từng chữ.
 *  "Quầy Inox ốp Inox" · 2 ký tự → "QI", 3 ký tự → "QIO". */
function vietTatGCN(text: any, soKyTu: number): string {
  const stripped = String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');
  const words = stripped.split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const out: string[] = words.map(w => w[0]);
  for (let i = 1; i < 8 && out.length < soKyTu; i++) {
    words.forEach(w => { if (w[i] && out.length < soKyTu) out.push(w[i]); });
  }
  return out.slice(0, soKyTu).join('').toUpperCase();
}
/** 2 ký tự đầu của 2 chữ đầu trong tên (bỏ dấu): "Quầy Inox ốp Inox" → "QI" */
export function haiKyTuDauGCN(text: any): string {
  return vietTatGCN(text, 2);
}
/** Mã GCN chuẩn: GCN-<mã dự án>-<2 ký tự đầu của 2 chữ đầu trong tên>.
 *  Nếu 2 ký tự bị trùng mã đã có thì lấy 3 ký tự (rồi 4, 5…); vẫn trùng mới thêm số -2, -3…
 *  Chưa có tên thì GCN-<mã dự án>. */
export function maGCNChuan(projectCode: any, materialName: any, daDung: Iterable<string> = []): string {
  const pc = String(projectCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const co = new Set([...daDung].map(x => String(x || '').trim().toUpperCase()));
  const goc = (vt: string) => ['GCN', pc, vt].filter(Boolean).join('-');
  const khongTen = goc('');
  if (!String(materialName || '').trim()) {
    if (!co.has(khongTen.toUpperCase())) return khongTen;
    let n = 2;
    while (co.has(`${khongTen}-${n}`.toUpperCase())) n++;
    return `${khongTen}-${n}`;
  }
  let banCuoi = khongTen;
  for (let so = 2; so <= 6; so++) {
    const vt = vietTatGCN(materialName, so);
    if (!vt) break;
    const ma = goc(vt);
    if (!co.has(ma.toUpperCase())) return ma;
    if (vt.length < so) break;
    banCuoi = ma;
  }
  let n = 2;
  while (co.has(`${banCuoi}-${n}`.toUpperCase())) n++;
  return `${banCuoi}-${n}`;
}
/** Mã GCN tự sinh kiểu cũ (GCN-01, GCN-02…) — cần đổi sang mã chuẩn */
export const laMaGCNCu = (ma: any) => /^GCN-\d+$/i.test(String(ma || '').trim());
/**
 * Đổi mã GCN tự sinh kiểu cũ (GCN-01…) của các dòng sang mã chuẩn theo mã dự án + tên.
 * Trả về danh sách mới và map mã cũ → mã mới (để tra phiếu / BOM đã phát hành theo mã cũ).
 */
export function chuanHoaMaGCN<T = any>(items: T[], projectCode: any,
  laDong: (it: any) => boolean = (it) => it?.giaCongNgoai === true): { items: T[]; doiMa: Map<string, string> } {
  const ds = Array.isArray(items) ? items : [];
  const daDung = new Set<string>();
  ds.forEach((it: any) => {
    if (laDong(it) && it?.materialCode && !laMaGCNCu(it.materialCode)) daDung.add(String(it.materialCode).trim().toUpperCase());
  });
  const doiMa = new Map<string, string>();
  const kq = ds.map((it: any) => {
    if (!laDong(it)) return it;
    const maCu = String(it?.materialCode || '').trim().toUpperCase();
    if (!laMaGCNCu(maCu)) return it;
    const ma = maGCNChuan(projectCode, it?.materialName, daDung);
    daDung.add(ma);
    if (!doiMa.has(maCu)) doiMa.set(maCu, ma);
    return { ...(it as any), materialCode: ma } as T;
  });
  return { items: kq, doiMa };
}

/**
 * Mục GCN trong BOM Kỹ thuật của một dự án (phần extras đã lưu ở engineeringStore):
 * BOM hiện hành → bản nháp BOM chính → BOM tạm cũ → BOM cấu kiện; gộp theo mã, giữ đúng tên và bản vẽ đã nhập.
 * Mã tự sinh cũ (GCN-01…) được đổi sang mã chuẩn GCN-<mã DA>-<2 ký tự đầu>; maCu giữ mã cũ để tra phiếu cũ.
 */
export function mucGCNTrongExtras(extras: any, projectCode?: string): Array<{ materialCode: string; materialName: string; unit: string; quantity: number; tepDinhKem: TepGCN[]; maCu?: string }> {
  const bt = extras?.bomTam || {};
  const ds = (items: any) => (Array.isArray(items) ? items : []).filter((it: any) => it?.giaCongNgoai === true && it.materialCode);
  const raw: any[] = [
    ...ds(bt.items),
    ...ds(bt.nhapChinh?.items),
    ...ds(bt.banTamCu),
    ...((Array.isArray(extras?.components) ? extras.components : []) as any[]).flatMap(c => ds(c?.dossier?.bom?.items)),
  ];
  const { items: chuan, doiMa } = chuanHoaMaGCN(raw, projectCode || '');
  const gop = new Map<string, any>();
  chuan.forEach(it => {
    if (!(Number(it.quantity) > 0)) return;
    const ma = String(it.materialCode || '').trim().toUpperCase();
    if (ma && !gop.has(ma)) gop.set(ma, it);
  });
  const maCuCua = new Map<string, string>();
  doiMa.forEach((moi, cu) => { if (!maCuCua.has(moi)) maCuCua.set(moi, cu); });
  return [...gop.values()].map(it => {
    const ma = String(it.materialCode || '').trim().toUpperCase();
    const maCu = maCuCua.get(ma);
    return {
      materialCode: ma, materialName: String(it.materialName || ''),
      unit: it.unit || '', quantity: Number(it.quantity) || 0, tepDinhKem: it.tepDinhKem || [],
      ...(maCu && maCu !== ma ? { maCu } : {}),
    };
  });
}

/** Khoá nhận diện dòng BOM kỹ thuật: mã + tên phân biệt (nhiều dòng cùng mã "GCN-..." vẫn tách riêng) */
export const khoaMucBomKT = (materialCode: any, ten: any) => `muc:${String(materialCode || '').trim().toUpperCase()}#${chuanKhoa(ten)}`;

/** Số lượng đã đề nghị gia công theo mục BOM (các phiếu chưa bị từ chối) */
export function daDeNghiTheoMuc(dsPhieu: any[], projectCode: string, boQuaId?: string): Map<string, number> {
  const m = new Map<string, number>();
  const cong = (k: string, sl: number) => m.set(k, (m.get(k) || 0) + sl);
  dsPhieu.filter(d => laPhieuGCN(d) && d.projectCode === projectCode && d.id !== boQuaId && d.gcnTrangThai !== 'tu_choi' && d.gcnTrangThai !== 'da_huy')
    .forEach(d => (d.items || []).forEach((i: any) => {
      const sl = Number(i.quantity) || 0;
      cong(i.entryId || i.materialCode, sl);
      // Dòng BOM kỹ thuật: nhận diện theo mã + tên phân biệt, không theo id dòng —
      // BOM chính cập nhật / phát hành lại làm id dòng đổi, id cũ có thể trỏ sang mục khác.
      if (i.nguon === 'bom_kt' || String(i.entryId || '').startsWith('kt_')) {
        cong(khoaMucBomKT(i.materialCode, i.materialName), sl);
      }
    }));
  return m;
}

export interface MucGCNCho { id: string; materialCode: string; materialName: string; unit: string; slBom: number; daDeNghi: number; conLai: number; tepDinhKem: TepGCN[] }
export interface DuAnGCNCho { projectCode: string; bomLoai: 'tam' | 'chinh'; muc: MucGCNCho[] }

/**
 * Dòng materialBOM phân loại Gia công ngoài (BOM chính thay BOM tạm nếu dự án đã có BOM chính) trừ phần đã đề nghị —
 * dùng cho việc "lập đề nghị gia công ngoài" ở trang Công việc và màn Gia công ngoài.
 */
export function mucGCNChoDeNghi(dongBom: any[], dsPhieu: any[]): DuAnGCNCho[] {
  const theoDA = new Map<string, any[]>();
  dongBom.filter(r => r?.giaCongNgoai === true && r.projectCode).forEach(r => theoDA.set(r.projectCode, [...(theoDA.get(r.projectCode) || []), r]));
  const kq: DuAnGCNCho[] = [];
  theoDA.forEach((ds, pc) => {
    const coChinh = ds.some(r => r.bomLoai === 'chinh');
    const bomLoai = coChinh ? 'chinh' : 'tam';
    const daDN = daDeNghiTheoMuc(dsPhieu, pc);
    const gop = new Map<string, MucGCNCho>();
    const { items: dsChuan, doiMa } = chuanHoaMaGCN(ds.filter(r => r.bomLoai === bomLoai), pc,
      (r) => r?.giaCongNgoai === true && !!r.materialCode && Number(r.norm) > 0);
    const maCuCua = new Map<string, string>();
    doiMa.forEach((moi, cu) => { if (!maCuCua.has(moi)) maCuCua.set(moi, cu); });
    dsChuan.forEach(r => {
      const ma = String(r.materialCode || '').toUpperCase();
      const ten = tenMucBomKT(r);
      // Gộp theo mã + tên phân biệt: các dòng cùng mã "GCN-..." nhưng khác tên / thương hiệu là mục riêng
      const khoa = khoaMucBomKT(ma, ten);
      const cu = gop.get(khoa);
      if (cu) { cu.slBom += Number(r.norm) || 0; cu.tepDinhKem = [...cu.tepDinhKem, ...(r.tepDinhKem || [])]; return; }
      gop.set(khoa, { id: `kt_${r.id}`, materialCode: ma, materialName: ten || '', unit: r.unit || '', slBom: Number(r.norm) || 0, daDeNghi: 0, conLai: 0, tepDinhKem: r.tepDinhKem || [] });
    });
    const muc = [...gop.entries()].map(([khoa, x]) => {
      const maCu = maCuCua.get(String(x.materialCode || '').toUpperCase());
      const da = (daDN.get(khoa) || 0) + (!daDN.get(khoa) && maCu ? (daDN.get(khoaMucBomKT(maCu, x.materialName)) || 0) : 0);
      return { ...x, daDeNghi: da, conLai: Math.max(0, Math.round((x.slBom - da) * 1000) / 1000) };
    }).filter(x => x.conLai > 0);
    if (muc.length) kq.push({ projectCode: pc, bomLoai, muc });
  });
  return kq.sort((a, b) => a.projectCode.localeCompare(b.projectCode));
}

const nguoiCua = (ten: string) => ({ boi: ten, luc: new Date().toISOString() });

type ThamChieuPhieu = { collection: string; id?: string };

async function baoTin(title: string, content: string, targetRoles: string[], targetUsers: string[] = [], linkTo = 'outsourcing', ref?: ThamChieuPhieu) {
  await addDoc(collection(db, 'notifications'), {
    title, content, type: 'info', targetRoles, targetUsers, readBy: [], linkTo, createdAt: serverTimestamp(),
    ...(ref?.id ? { refCollection: ref.collection, refId: ref.id } : {}),
  }).catch(() => {});
}

/** Báo người được giao bước (theo ma trận phê duyệt) + người liên quan */
async function baoBuoc(title: string, content: string, maBuoc: string, themUsers: string[] = [], ref?: ThamChieuPhieu) {
  const n = await nguoiNhanBuoc(maBuoc);
  await baoTin(title, content, n.targetRoles, [...new Set([...n.targetUsers, ...themUsers])], 'outsourcing', ref);
}

/** Lập (hoặc lập lại sau khi bị trả) phiếu đề nghị gia công — gửi Kế hoạch kiểm */
export async function luuPhieuGCN(p: {
  id?: string; projectCode: string; projectName: string; items: DongGCN[]; ngayCan: string; ghiChu: string;
  nguoi: { uid: string; ten: string }; loai?: LoaiPhieuXuong;
  /** Vật tư nhỏ lẻ: thủ kho tự lập ĐNMH và đặt hàng (không chuyển Mua hàng) */
  thuKhoTuMua?: boolean;
}): Promise<string> {
  const loai: LoaiPhieuXuong = p.loai || 'gia_cong';
  const tenLoai = loai === 'vat_tu' ? 'đề nghị vật tư xưởng' : 'gia công ngoài';
  const items = p.items.map(i => ({ ...i, baoGia: i.chonNCC && i.donGia > 0 ? [{ ncc: i.chonNCC, donGia: i.donGia }] : [] }));
  const chung = {
    items, ngayCan: p.ngayCan, ngayCanGiao: p.ngayCan, ghiChu: p.ghiChu, tongTien: tongTienGCN(items),
    gcnTrangThai: 'cho_ke_hoach', status: 'pending', keHoachKiem: null, ceoDuyet: null, duyetBoi: null, lyDoTraLai: '', lyDoTraLaiDNMH: '',
    ...(loai === 'vat_tu' ? { thuKhoTuMua: !!p.thuKhoTuMua } : {}),
  };
  if (p.id) {
    await updateDoc(doc(db, 'purchaseRequests', p.id), { ...chung, capNhatLuc: serverTimestamp(), capNhatBoi: p.nguoi.ten });
    await baoBuoc(`Phiếu ${tenLoai} lập lại · chờ Kế hoạch kiểm`, `${p.nguoi.ten} sửa và gửi lại phiếu ${tenLoai} ${loai === 'vat_tu' ? '' : `dự án ${p.projectCode}`}.`, 'gcn_ke_hoach_kiem', [], { collection: 'purchaseRequests', id: p.id });
    return p.id;
  }
  const snap = await getDocs(query(collection(db, 'purchaseRequests'), where('projectCode', '==', p.projectCode)));
  const stt = snap.docs.filter(d => laPhieuGCN(d.data()) && loaiPhieuXuong(d.data()) === loai).length + 1;
  const soPhieu = `${loai === 'vat_tu' ? 'DNVT' : 'GCN'}-${p.projectCode}-${String(stt).padStart(3, '0')}`;
  const refPhieu = await addDoc(collection(db, 'purchaseRequests'), {
    soPhieu, phamVi: PHAM_VI_GCN, loaiPhieu: loai, projectCode: p.projectCode, projectName: p.projectName, ...chung,
    createdAt: serverTimestamp(), createdBy: p.nguoi.uid, createdByName: p.nguoi.ten,
  });
  await baoBuoc(`Phiếu ${tenLoai} ${soPhieu} · chờ Kế hoạch kiểm`,
    `${p.nguoi.ten} lập ${soPhieu} — ${items.length} ${loai === 'vat_tu' ? 'vật tư dùng chung xưởng' : `mục BOM gia công ngoài, dự án ${p.projectCode}`}, ${tongTienGCN(items).toLocaleString('vi-VN')} đ.`,
    'gcn_ke_hoach_kiem', [], { collection: 'purchaseRequests', id: refPhieu.id });
  return soPhieu;
}

/** Kế hoạch kiểm: đạt → chuyển bước lập ĐNMH; không đạt → trả lại người lập */
export async function keHoachKiemGCN(d: any, dat: boolean, ten: string, ghiChu = '') {
  // Vật tư dùng chung chuyển Mua hàng: Kế hoạch kiểm xong trình CEO; vật tư nhỏ lẻ thủ kho tự mua: như gia công (thủ kho lập ĐNMH)
  const vt = loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d);
  await updateDoc(doc(db, 'purchaseRequests', d.id), dat
    ? { gcnTrangThai: vt ? 'cho_ceo' : 'cho_dnmh', keHoachKiem: { ...nguoiCua(ten), ghiChu } }
    : { gcnTrangThai: 'tra_lai', lyDoTraLai: `Kế hoạch: ${ghiChu}`, keHoachKiem: null });
  // Vật tư dùng chung xưởng: Kế hoạch kiểm xong trình thẳng CEO duyệt ĐNVT
  if (dat && vt) await baoBuoc(`${d.soPhieu} · Kế hoạch đã kiểm · chờ CEO duyệt`,
    `${ten} (Kế hoạch) đã kiểm phiếu đề nghị vật tư dùng chung xưởng ${d.soPhieu} (${(d.items || []).length} mã). CEO duyệt — duyệt xong chuyển Mua hàng lập ĐNMH.`, 'gcn_ceo_duyet', d.createdBy ? [d.createdBy] : []);
  else if (dat) await baoBuoc(`${d.soPhieu} · Kế hoạch đã kiểm · thủ kho lập ĐNMH`, `${ten} (Kế hoạch) đã kiểm phiếu ${d.soPhieu}. Thủ kho kiêm mua hàng xưởng lập đề nghị mua hàng (NCC, đơn giá, VAT) trình CEO.`, 'lap_dnvt_xuong', d.createdBy ? [d.createdBy] : []);
  else await baoTin(`${d.soPhieu} bị Kế hoạch trả lại`, `${ten}: ${ghiChu}`, [], d.createdBy ? [d.createdBy] : []);
}

/** Người được giao bước lập (hoặc sửa lại) ĐNMH: NCC, đơn giá, VAT theo NCC, chi phí khác → trình CEO */
export async function lapDNMHXuong(d: any, p: { items: DongGCN[]; vatNCC: Record<string, number>; chiPhiKhac: ChiPhiKhac[]; ten: string }): Promise<string> {
  const soDNMH = d.dnmh?.soPhieu || soDNMHXuong(d.soPhieu);
  const items = p.items.map(({ nhapNCC, ...i }) => ({ ...i, baoGia: i.chonNCC && i.donGia > 0 ? [{ ncc: i.chonNCC, donGia: i.donGia }] : [] }));
  const chiPhiKhac = p.chiPhiKhac.filter(c => (Number(c.soTien) || 0) !== 0).map(c => ({ ...c, noiDung: c.noiDung.trim(), donViTinh: (c.donViTinh || '').trim(), soTien: Number(c.soTien) || 0, vat: Number(c.vat) || 0 }));
  const g = giaTriPhieu(items, chiPhiKhac, p.vatNCC);
  if (laVTTuMua(d) && g.tong >= HAN_MUC_TU_MUA) throw new Error(`Vật tư nhỏ lẻ thủ kho tự mua phải dưới ${HAN_MUC_TU_MUA.toLocaleString('vi-VN')} đ (ĐNMH ${g.tong.toLocaleString('vi-VN')} đ) — chuyển luồng Mua hàng.`);
  await updateDoc(doc(db, 'purchaseRequests', d.id), {
    items, vatNCC: p.vatNCC, chiPhiKhac, tongTien: g.tong, tienHang: g.tienHang, tienChiPhi: g.tienChiPhi, tienVAT: g.tienVAT,
    dnmh: { soPhieu: soDNMH, ...nguoiCua(p.ten) }, soDNMH, gcnTrangThai: 'cho_ceo', lyDoTraLaiDNMH: '', ceoDuyet: null,
  });
  await baoBuoc(`${soDNMH} (ĐNMH xưởng) · chờ CEO duyệt`,
    `${p.ten} lập ${soDNMH} từ ${d.soPhieu}: ${[...new Set(items.map(i => i.tenNCC || i.chonNCC))].length} NCC, tổng ${g.tong.toLocaleString('vi-VN')} đ (gồm VAT ${g.tienVAT.toLocaleString('vi-VN')} đ). CEO duyệt.`,
    'gcn_ceo_duyet', [], { collection: 'purchaseRequests', id: d.id });
  return soDNMH;
}

/** CEO duyệt ĐNMH xưởng / từ chối phiếu */
export async function ceoDuyetGCN(d: any, dongY: boolean, ten: string, ghiChu = '') {
  if (dongY && loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) && !d.dnmh) return chuyenMuaHangVT(d, ten, ghiChu);
  await updateDoc(doc(db, 'purchaseRequests', d.id), dongY
    ? { gcnTrangThai: 'da_duyet', ceoDuyet: { ...nguoiCua(ten), ghiChu }, duyetBoi: ten, duyetLuc: serverTimestamp() }
    : { gcnTrangThai: 'tu_choi', status: 'rejected', biTuChoi: true, lyDoTuChoi: ghiChu, ceoDuyet: { ...nguoiCua(ten), ghiChu, tuChoi: true } });
  const so = d.dnmh?.soPhieu || d.soPhieu;
  if (dongY && laVTTuMua(d)) await baoBuoc(`${so} đã được CEO duyệt · thủ kho mua bằng quỹ`,
    `${ten} duyệt ${so}. Thủ kho mua, tự thanh toán bằng quỹ thủ kho, ghi nhận mua và nhập kho; sau đó đưa vào giải chi.`, 'lap_dnvt_xuong', d.createdBy ? [d.createdBy] : []);
  else if (dongY) await baoBuoc(`${so} đã được CEO duyệt · phát hành đơn đặt hàng`,
    `${ten} duyệt ${so}. Thủ kho kiêm mua hàng xưởng phát hành đơn ${loaiPhieuXuong(d) === 'vat_tu' ? 'đặt hàng' : 'đặt gia công'} cho NCC.`, 'lap_dnvt_xuong', d.createdBy ? [d.createdBy] : []);
  else await baoTin(`${so} bị CEO từ chối`, `${ten}: ${ghiChu}`, [], d.createdBy ? [d.createdBy] : []);
}

/**
 * Huỷ phiếu đề nghị vật tư / gia công ngoài (thủ kho / người lập), bắt buộc lý do.
 * Số lượng đã đề nghị được trả lại cho mục BOM (lập đề nghị mới được); người đang giữ bước được báo.
 */
export async function huyPhieuGCN(d: any, ten: string, lyDo: string) {
  if (!HUY_DUOC_GCN.includes(d.gcnTrangThai)) throw new Error('Phiếu đã phát hành đơn hoặc đã kết thúc — không huỷ được');
  await updateDoc(doc(db, 'purchaseRequests', d.id), {
    gcnTrangThaiTruocHuy: d.gcnTrangThai || '', gcnTrangThai: 'da_huy', status: 'cancelled',
    lyDoHuy: lyDo, huy: { ...nguoiCua(ten), lyDo },
  });
  const so = d.dnmh?.soPhieu ? `${d.soPhieu} / ${d.dnmh.soPhieu}` : d.soPhieu;
  const tieuDe = `${so} đã bị huỷ`;
  const noiDung = `${ten} huỷ phiếu ${loaiPhieuXuong(d) === 'vat_tu' ? 'đề nghị vật tư xưởng' : 'gia công ngoài'} ${so}: ${lyDo}`;
  const buoc = d.gcnTrangThai === 'cho_ke_hoach' ? 'gcn_ke_hoach_kiem' : d.gcnTrangThai === 'cho_ceo' ? 'gcn_ceo_duyet' : '';
  if (buoc) await baoBuoc(tieuDe, noiDung, buoc, d.createdBy ? [d.createdBy] : []);
  else await baoTin(tieuDe, noiDung, [], d.createdBy ? [d.createdBy] : []);
}

/**
 * CEO duyệt phiếu vật tư dùng chung xưởng → sinh ĐNVT đã duyệt (supplyRequests, trung tâm XUONG, toàn bộ là phần phải mua)
 * để Mua hàng lập ĐNMH theo quy trình chung; báo Mua hàng (Quản lý chuỗi cung ứng › Đề nghị mua hàng).
 */
export async function chuyenMuaHangVT(d: any, ten: string, ghiChu = '') {
  const ngayCan = d.ngayCanGiao || d.ngayCan || '';
  const items = (d.items || []).map((i: DongGCN) => ({
    materialCode: i.materialCode, materialName: i.materialName || '', quyCach: i.quyCach || '', unit: i.unit || '',
    slBom: 0, nhuCau: Number(i.quantity) || 0, tonKho: Number(i.tonKho) || 0, capTuKho: 0, phaiMua: Number(i.quantity) || 0,
    ...(i.mucDich || i.ghiChu ? { moTaYC: i.mucDich || i.ghiChu } : {}),
    ...(i.tuyChinh ? { tuyChinh: true } : {}),
    ...(ngayCan ? { ngayCanGiao: ngayCan } : {}),
  }));
  const ref = await addDoc(collection(db, 'supplyRequests'), {
    soPhieu: d.soPhieu, projectCode: d.projectCode || MA_XUONG, projectName: d.projectName || TEN_XUONG, items,
    ...(ngayCan ? { ngayCanGiao: ngayCan } : {}),
    status: 'approved', nguon: NGUON_VT_XUONG, tuPhieuXuongId: d.id,
    ghiChu: `Vật tư dùng chung xưởng — thủ kho ${d.createdByName || ''} lập, Kế hoạch ${d.keHoachKiem?.boi || ''} kiểm, CEO ${ten} duyệt.${d.ghiChu ? ` ${d.ghiChu}` : ''}`,
    duyetBoi: ten, duyetLuc: serverTimestamp(), approvedBy: ten,
    createdAt: serverTimestamp(), createdBy: d.createdBy || '', createdByName: d.createdByName || '',
  });
  await updateDoc(doc(db, 'purchaseRequests', d.id), {
    gcnTrangThai: 'chuyen_mua_hang', ceoDuyet: { ...nguoiCua(ten), ghiChu }, duyetBoi: ten, duyetLuc: serverTimestamp(),
    soDNVT: d.soPhieu, supplyRequestId: ref.id,
  });
  await baoTin(`${d.soPhieu} · vật tư dùng chung xưởng đã duyệt · lập ĐNMH`,
    `CEO ${ten} đã duyệt đề nghị vật tư dùng chung xưởng ${d.soPhieu} (${items.length} mã${ngayCan ? `, cần giao ${ngayCan.split('-').reverse().join('/')}` : ''}). Mua hàng lập ĐNMH theo quy trình chung.`,
    ['purchasing_manager', 'purchasing_staff'], [], 'purchase-request');
  await baoTin(`${d.soPhieu} đã được CEO duyệt · chuyển Mua hàng`, `${ten} duyệt. Mua hàng lập ĐNMH, đặt hàng; kho nhận hàng và cộng tồn.`, [], d.createdBy ? [d.createdBy] : []);
}

/**
 * Vật tư nhỏ lẻ vượt hạn mức (hoặc thủ kho muốn): chuyển sang luồng Mua hàng — Kế hoạch đã kiểm nên trình thẳng CEO duyệt ĐNVT.
 */
export async function chuyenLuongMuaHangVT(d: any, ten: string) {
  await updateDoc(doc(db, 'purchaseRequests', d.id), {
    thuKhoTuMua: false, gcnTrangThai: 'cho_ceo', dnmh: null, soDNMH: '', vatNCC: {}, chiPhiKhac: [], lyDoTraLaiDNMH: '',
    items: (d.items || []).map((i: DongGCN) => ({ ...i, chonNCC: '', tenNCC: '', donGia: 0, baoGia: [] })), tongTien: 0,
    chuyenLuongBoi: ten,
  });
  await baoBuoc(`${d.soPhieu} · chuyển luồng Mua hàng · chờ CEO duyệt`,
    `${ten} chuyển ${d.soPhieu} từ vật tư nhỏ lẻ thủ kho tự mua sang luồng Mua hàng (giá trị từ ${HAN_MUC_TU_MUA.toLocaleString('vi-VN')} đ). CEO duyệt — duyệt xong chuyển Mua hàng lập ĐNMH.`, 'gcn_ceo_duyet');
}

/** Chứng từ mua bằng quỹ thủ kho (hoá đơn, phiếu thu của NCC) */
export interface MuaQuyTK {
  ngayMua: string; soTien: number; ncc: string; ghiChu: string; boi: string; boiUid: string; luc: string; maPN?: string;
  tep: TepChungTu[];
}

/** Tổng số tiền mua bằng quỹ của một phiếu (0 nếu chưa mua) */
export const tienMuaQuy = (d: any) => Number(d?.muaQuy?.soTien) || 0;

/**
 * Giải chi (personalRequests loại giai_chi) có chứa khoản mua nhỏ lẻ của phiếu này: dòng có refMuaNhoLe = id phiếu.
 * Phiếu giải chi bị trả lại / từ chối / huỷ thì khoản mua được giải chi lại.
 */
export function giaiChiCuaPhieu(d: any, dsGiaiChi: any[]): { gc: any; soTien: number } | null {
  for (const gc of dsGiaiChi) {
    if (gc.loai !== 'giai_chi' || ['tu_choi', 'huy'].includes(gc.trangThai)) continue;
    const dong = (gc.dong || []).filter((x: any) => x.refMuaNhoLe === d.id);
    if (dong.length) return { gc, soTien: dong.reduce((a: number, x: any) => a + (Number(x.soTien) || 0), 0) };
  }
  return null;
}

/**
 * Thủ kho ghi nhận đã mua vật tư nhỏ lẻ, tự thanh toán bằng quỹ thủ kho: nhập kho (cộng tồn, sổ kho, phiếu nhập)
 * và lưu chứng từ mua để đối chiếu khi giải chi. Không qua đơn đặt hàng / ĐNTT của kế toán.
 */
export async function ghiMuaQuyTK(d: any, p: { ngayMua: string; soTien: number; ncc: string; ghiChu: string; tep: TepChungTu[]; slNhan: number[]; maPN: string },
  nguoi: { ten: string; uid: string; email: string }) {
  const dong = (d.items || []).map((i: DongGCN, k: number) => ({
    materialCode: i.materialCode, materialName: i.materialName || '', unit: i.unit || '', slDat: Number(i.quantity) || 0,
    slNhan: Number(p.slNhan[k]) || 0, supplierCode: i.chonNCC || '', donGia: Number(i.donGia) || 0,
  }));
  const kq = await khoXacNhanNhanHang({
    nguon: 'dnmh', id: d.id, soDon: d.soPhieu, projectCode: d.projectCode || MA_XUONG, projectName: d.projectName || TEN_XUONG,
    supplierName: p.ncc, nguonDNMH: d.soPhieu, trangThai: 'da_duyet', dong,
  }, dong, nguoi.ten, nguoi.email, `Mua bằng quỹ thủ kho ${p.ngayMua}${p.ghiChu ? ` · ${p.ghiChu}` : ''}`, { maPN: p.maPN, chungTu: p.tep, ngayNhap: p.ngayMua });
  const duyet = Number(d.tongTien) || 0;
  const muaQuy: MuaQuyTK & { vuotHanMuc?: boolean; vuotDuyet?: boolean } = {
    ngayMua: p.ngayMua, soTien: p.soTien, ncc: p.ncc, ghiChu: p.ghiChu, boi: nguoi.ten, boiUid: nguoi.uid, luc: new Date().toISOString(),
    maPN: kq.maPN, tep: p.tep,
    ...(p.soTien >= HAN_MUC_TU_MUA ? { vuotHanMuc: true } : {}), ...(p.soTien > duyet ? { vuotDuyet: true } : {}),
  };
  await updateDoc(doc(db, 'purchaseRequests', d.id), { gcnTrangThai: 'da_mua_quy', muaQuy });
  if (muaQuy.vuotHanMuc || muaQuy.vuotDuyet) await baoTin(`${d.soPhieu} · mua quỹ thủ kho ${p.soTien.toLocaleString('vi-VN')} đ ${muaQuy.vuotHanMuc ? 'vượt hạn mức 3 triệu' : 'vượt giá trị CEO duyệt'}`,
    `${nguoi.ten} ghi mua ${p.soTien.toLocaleString('vi-VN')} đ (CEO duyệt ${duyet.toLocaleString('vi-VN')} đ). Ghi chú: ${p.ghiChu || '—'}`, ['ceo', 'accountant'], []);
  return kq;
}

/** CEO trả lại phiếu vật tư dùng chung xưởng cho thủ kho sửa (chưa có ĐNMH) */
export async function ceoTraLaiPhieuVT(d: any, ten: string, lyDo: string) {
  await updateDoc(doc(db, 'purchaseRequests', d.id), { gcnTrangThai: 'tra_lai', lyDoTraLai: `CEO ${ten}: ${lyDo}`, keHoachKiem: null });
  await baoTin(`${d.soPhieu} bị CEO trả lại`, `${ten}: ${lyDo}`, [], d.createdBy ? [d.createdBy] : []);
}

/** CEO trả lại ĐNMH cho thủ kho sửa (NCC, đơn giá, VAT, chi phí) — số lượng đã kiểm giữ nguyên */
export async function ceoTraLaiDNMH(d: any, ten: string, lyDo: string) {
  await updateDoc(doc(db, 'purchaseRequests', d.id), { gcnTrangThai: 'cho_dnmh', lyDoTraLaiDNMH: `CEO ${ten}: ${lyDo}` });
  await baoBuoc(`${d.dnmh?.soPhieu || d.soPhieu} bị CEO trả lại · sửa ĐNMH`, `${ten}: ${lyDo}`, 'lap_dnmh_xuong', d.createdBy ? [d.createdBy] : [], { collection: 'purchaseRequests', id: d.id });
}

/** File báo giá của ĐNMH xưởng: chỉ lưu trữ, đi kèm sang đơn đặt hàng của NCC đó */
export async function luuFileBaoGiaXuong(d: any, ds: Array<TepChungTu & { supplierCode?: string; supplierName?: string }>) {
  await updateDoc(doc(db, 'purchaseRequests', d.id), { fileBaoGia: ds });
}

/**
 * Phiếu vật tư dùng chung xưởng đã được CEO duyệt → sinh phiếu Đề nghị vật tư (supplyRequests) đã duyệt cho
 * trung tâm XUONG, toàn bộ số lượng là phần phải mua. Mua hàng thấy ở "Vật tư đã đề nghị", lập ĐNMH và đi tiếp
 * quy trình chung (báo giá → duyệt ĐNMH → đặt hàng → thanh toán → kho nhận, cộng tồn).
 */
export async function chuyenMuaHangVatTuXuong(d: any, ten: string, ghiChu = ''): Promise<string> {
  const s = await getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', MA_XUONG)));
  const n = s.docs.map(x => String((x.data() as any).soPhieu || ''))    .filter(so => so.startsWith(`DNCC-${TIEN_TO_XUONG}-`))
    .reduce((m, so) => Math.max(m, Number(so.split('-').pop()) || 0), 0) + 1;
  const soDNVT = `DNCC-${TIEN_TO_XUONG}-${String(n).padStart(3, '0')}`;
  const items: DongGCN[] = d.items || [];
  const ref = await addDoc(collection(db, 'supplyRequests'), {
    soPhieu: soDNVT, projectCode: MA_XUONG, projectName: TEN_XUONG,
    items: items.map(i => ({
      materialCode: String(i.materialCode || '').toUpperCase(), materialName: i.materialName || '', brand: i.vatLieu || '', unit: i.unit || '',
      quyCach: i.quyCach || '', slBom: 0, nhuCau: i.quantity, tonKho: Number(i.tonKho) || 0, capTuKho: 0, phaiMua: i.quantity,
      donGiaDuKien: i.donGia || 0, nccDeXuat: i.tenNCC || i.chonNCC || '', ghiChu: i.mucDich || i.ghiChu || '',
      ngayCanGiao: d.ngayCanGiao || d.ngayCan || '',
      ...(i.tuyChinh ? { tuyChinh: true } : {}),
    })),
    status: 'approved', nguon: 'xuong_vat_tu', tuPhieuXuongId: d.id, tuPhieuXuongSo: d.soPhieu,
    tongTienDuKien: tongTienGCN(items), ngayCan: d.ngayCan || '', ngayCanGiao: d.ngayCanGiao || d.ngayCan || '',
    ghiChu: `Từ phiếu đề nghị vật tư xưởng ${d.soPhieu} — Kế hoạch ${d.keHoachKiem?.boi || ''} đã kiểm, CEO ${ten} đã duyệt.${d.ghiChu ? ` ${d.ghiChu}` : ''}`,
    approvedAt: serverTimestamp(), approvedByName: ten,
    createdAt: serverTimestamp(), createdBy: d.createdBy || '', createdByName: d.createdByName || '',
  });
  await updateDoc(doc(db, 'purchaseRequests', d.id), {
    gcnTrangThai: 'chuyen_mua_hang', ceoDuyet: { ...nguoiCua(ten), ghiChu }, duyetBoi: ten, duyetLuc: serverTimestamp(),
    soDNVT, dnvtId: ref.id,
  });
  await baoTin(`ĐNVT ${soDNVT} (vật tư xưởng) · Mua hàng lập ĐNMH`,
    `${ten} duyệt phiếu ${d.soPhieu}. Đã chuyển thành đề nghị vật tư ${soDNVT} cho ${MA_XUONG} — ${items.length} vật tư, dự kiến ${tongTienGCN(items).toLocaleString('vi-VN')} đ. Mua hàng lập đề nghị mua hàng theo quy trình chung.`,
    ['purchasing_manager', 'purchasing_staff', 'admin'], d.createdBy ? [d.createdBy] : [], 'supply-request', { collection: 'supplyRequests', id: ref.id });
  return soDNVT;
}

/** Phát hành đơn đặt gia công (purchaseOrders) — mỗi NCC một đơn */
export async function phatHanhDonGCN(d: any, ncc: Array<{ code: string; name: string; email?: string; phone?: string }>, ten: string, ngayGiao: string): Promise<string[]> {
  const items: DongGCN[] = d.items || [];
  const theoNCC = new Map<string, DongGCN[]>();
  items.forEach(i => theoNCC.set(i.chonNCC, [...(theoNCC.get(i.chonNCC) || []), i]));
  const daCo = await getDocs(query(collection(db, 'purchaseOrders'), where('projectCode', '==', d.projectCode)));
  const loai = loaiPhieuXuong(d);
  let stt = daCo.docs.filter(x => laPhieuGCN(x.data()) && loaiPhieuXuong(x.data()) === loai).length;
  const batch = writeBatch(db);
  const so: string[] = [];
  theoNCC.forEach((dong, maNCC) => {
    stt += 1;
    const n = ncc.find(x => x.code === maNCC);
    // NCC gõ mới (chưa có mã) thì số đơn ghi "NCCMOI"
    const soPO = `${loai === 'vat_tu' ? 'POVT' : 'POGC'}-${d.projectCode}-${n ? maNCC : 'NCCMOI'}-${String(stt).padStart(2, '0')}`;
    so.push(soPO);
    batch.set(doc(collection(db, 'purchaseOrders')), {
      soPO, phamVi: PHAM_VI_GCN, loaiPhieu: loai, projectCode: d.projectCode, projectName: d.projectName || '',
      supplierCode: n ? maNCC : '', supplierName: n?.name || dong[0]?.tenNCC || maNCC, supplierEmail: n?.email || '', supplierPhone: n?.phone || '',
      items: dong.map(i => ({
        materialCode: i.materialCode, materialName: i.materialName, entryId: i.entryId, quyCach: i.quyCach, vatLieu: i.vatLieu,
        ...(i.mucDich ? { mucDich: i.mucDich } : {}),
        unit: i.unit, quantity: i.quantity, donGia: i.donGia || 0, thanhTien: (i.donGia || 0) * (i.quantity || 0), ghiChu: i.ghiChu || '',
        // giữ bản vẽ Kỹ thuật đã link để đơn đặt gia công vẫn mở được bản vẽ
        ...(i.tepDinhKem ? { tepDinhKem: i.tepDinhKem } : {}),
      })),
      ...(() => {
        const vatNCC = vatNCCXuong(d);
        const g = giaTriNCC(dong, d.chiPhiKhac, vatNCC, maNCC);
        return {
          tienHang: g.tienHang, tienChiPhi: g.tienChiPhi, tienVAT: g.tienVAT, tongTien: g.tong, vat: vatCua(vatNCC, maNCC),
          chiPhiKhac: (d.chiPhiKhac || []).filter((c: ChiPhiKhac) => c.supplierCode === maNCC),
          fileBaoGia: (d.fileBaoGia || []).filter((f: any) => !f.supplierCode || f.supplierCode === maNCC),
        };
      })(),
      ngayGiaoDuKien: ngayGiao || d.ngayCan || '', ngayCanGiao: d.ngayCanGiao || d.ngayCan || '',
      nguonDNMH: d.dnmh?.soPhieu || d.soPhieu, nguonDeNghi: d.soPhieu, dnmhDuyetBoi: d.duyetBoi || d.ceoDuyet?.boi || '',
      status: 'issued', createdAt: serverTimestamp(), createdByName: ten,
    });
  });
  batch.update(doc(db, 'purchaseRequests', d.id), {
    gcnTrangThai: 'da_dat', status: 'ordered', soPO: so, soDonHang: so.join(', '), ngayPhatHanh: serverTimestamp(), phatHanhBoi: ten,
  });
  await batch.commit();
  return so;
}

/** Xưởng nhận hàng gia công: ghi số nhận từng dòng; đủ hết thì đơn "đã nhận" */
export async function nhanHangGCN(po: any, slNhan: Record<number, number>, ten: string, ghiChu: string) {
  const dongNhan = (po.items || []).map((i: any, k: number) => ({
    materialCode: i.materialCode, entryId: i.entryId || '', slDat: Number(i.quantity) || 0,
    slNhan: Math.round(((Number((po.dongNhan || [])[k]?.slNhan) || 0) + (Number(slNhan[k]) || 0)) * 100) / 100,
  }));
  const du = dongNhan.every((x: any) => x.slNhan + 1e-9 >= x.slDat);
  const lan = [...(po.lanNhan || []), { luc: new Date().toISOString(), boi: ten, ghiChu, dong: Object.entries(slNhan).filter(([, v]) => Number(v) > 0).map(([k, v]) => ({ k: Number(k), sl: Number(v) })) }];
  await updateDoc(doc(db, 'purchaseOrders', po.id), {
    dongNhan, lanNhan: lan,
    ...(du ? { status: 'received', nhanThieu: false, ngayNhan: serverTimestamp(), nguoiNhan: ten } : {}),
  });
  return du;
}
