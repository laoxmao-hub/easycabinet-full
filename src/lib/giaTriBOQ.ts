/**
 * GIÁ TRỊ THEO BOQ — đọc tổng giá trị từ file BOQ (Excel / CSV) và đồng bộ giá trị hợp đồng của dự án.
 *
 * Đọc file: dò hàng tiêu đề theo tên cột (tiếng Việt hoặc tiếng Anh) — Khối lượng / Qty, Đơn giá / Unit price,
 * Thành tiền / Amount / Total. Ưu tiên dòng "Tổng cộng / Grand total"; không có thì cộng các dòng chi tiết
 * (KL × đơn giá, hoặc cột thành tiền), bỏ các dòng cộng nhóm để không đếm trùng.
 *
 * Giá trị hợp đồng của dự án (projectConfigs.giaTriHopDong) tự đồng bộ theo thứ tự ưu tiên:
 *   1. Hợp đồng khách hàng đang hiệu lực / đã thanh lý (gồm phụ lục)
 *   2. BOQ chính thức của dự án (khâu Dự án — tổng KL × đơn giá các hạng mục lá)
 *   3. BOQ tham khảo của Kinh doanh (giá trị đọc từ file BOQ Sale tải lên)
 */
import * as XLSX from 'xlsx';
import { collection, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { giaTriHienHanh } from './hopDong';
import { maChaCua } from './projectCodes';

export type NguonGiaTri = 'hop_dong' | 'boq_du_an' | 'boq_kd' | 'nhap_tay' | '';
export const TEN_NGUON_GIA_TRI: Record<Exclude<NguonGiaTri, ''>, string> = {
  hop_dong: 'Hợp đồng khách hàng, gồm VAT', boq_du_an: 'BOQ chính thức của dự án, trước VAT', boq_kd: 'BOQ của Kinh doanh, trước VAT', nhap_tay: 'Nhập tay',
};

export interface KetQuaBOQ {
  tong: number;
  /** 'tong_cong' = lấy từ dòng tổng cộng; 'cong_dong' = cộng các dòng chi tiết */
  cach: 'tong_cong' | 'cong_dong';
  soDong: number;
  sheet: string;
  ghiChu: string;
  /** Đơn vị tiền của file: USD khi dòng TOTAL / bảng có ký hiệu $ hoặc chữ USD */
  tienTe: 'VND' | 'USD' | 'EUR';
}

const boDau = (t: any) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/\s+/g, ' ').trim();

const COT = {
  kl: ['khoi luong', 'kl', 'so luong', 'sl', 'qty', 'quantity', "q'ty", 'q.ty'],
  donGia: ['don gia', 'dg', 'unit price', 'unit rate', 'rate', 'price'],
  thanhTien: ['thanh tien', 'thanh tien (vnd)', 'amount', 'total amount', 'total', 'gia tri', 'tong', 'tong tien', 'thanh tien truoc thue'],
};
const khop = (t: string, ds: string[]) => ds.some(b => t === b || t.startsWith(b + ' ') || t.startsWith(b + '(') || t.startsWith(b + ' ('));

/** Đổi ô Excel sang số: hiểu 1.234.567 / 1,234,567 / 1 234 567,5 */
export function soCua(v: any): number {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const coPhay = s.includes(','), coCham = s.includes('.');
  if (coPhay && coCham) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (coPhay) s = /,\d{3}(,|$)/.test(s) && !/,\d{1,2}$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (coCham && /\.\d{3}(\.|$)/.test(s) && (s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  const n = Number(s);
  return isFinite(n) ? n : 0;
}

const LA_TONG_CONG = /(grand total|tong cong|tong gia tri|tong gia tri hop dong|tong cong truoc thue|total contract|contract sum|tong du toan)/;
const LA_CONG_NHOM = /(^|\s)(total|sub ?total|cong|tong|tong cong|subtotal|cong nhom|cong muc)(\s|$|:)/;

/**
 * Quy ước file BOQ của công ty: giá trị BOQ nằm ở hàng có ô ghi đúng "TOTAL" (không phải SUB-TOTAL, Discount…).
 * Lấy số cuối cùng (ô số bên phải nhất) trên hàng đó — đã gồm chiết khấu.
 */
/** Loại tiền từ chữ hiển thị của ô (gồm định dạng số như $ #,##0 / [$€-x]) */
const tienTeCua = (cells: any[]): 'VND' | 'USD' | 'EUR' | '' => {
  const t = cells.map(x => String(x ?? '')).join(' ');
  if (/€|\bEUR\b/i.test(t)) return 'EUR';
  if (/\$|\bUSD\b|US\s?dollar/i.test(t)) return 'USD';
  if (/₫|\bVND\b|\bVNĐ\b|đồng/i.test(t)) return 'VND';
  return '';
};

function docHangTotal(rows: any[][], ten: string, rowsChu: any[][] = rows): KetQuaBOQ | null {
  let kq: KetQuaBOQ | null = null;
  rows.forEach((r, i) => {
    if (!Array.isArray(r) || !r.some(x => boDau(x) === 'total' || boDau(x) === 'total:')) return;
    const so = r.map(soCua).filter(v => v > 0);
    const v = so.length ? so[so.length - 1] : 0;
    if (!(v > 0)) return;
    // Loại tiền: ở hàng TOTAL (ô "$" riêng hoặc định dạng số kế toán $), không có thì tìm ở phần trên của bảng
    const tt = tienTeCua([...(r || []), ...(rowsChu[i] || [])]) || tienTeCua(rowsChu.slice(0, i).flat()) || 'VND';
    const ngoaiTe = tt !== 'VND';
    // Nhiều hàng TOTAL (nhiều sheet / nhiều bảng): lấy hàng cuối cùng của sheet
    kq = { tong: ngoaiTe ? Math.round(v * 100) / 100 : Math.round(v), cach: 'tong_cong', soDong: rows.length, sheet: ten, ghiChu: `Lấy từ hàng TOTAL (dòng ${i + 1})`, tienTe: tt };
  });
  return kq;
}

function docSheet(rows: any[][], ten: string): KetQuaBOQ | null {
  // Hàng tiêu đề: có cột thành tiền, hoặc có cả KL và đơn giá
  let hIdx = -1, cKL = -1, cDG = -1, cTT = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = (rows[i] || []).map(boDau);
    const tt = r.findIndex(t => khop(t, COT.thanhTien));
    const kl = r.findIndex(t => khop(t, COT.kl));
    const dg = r.findIndex((t, k) => k !== tt && khop(t, COT.donGia));
    if (tt >= 0 || (kl >= 0 && dg >= 0)) { hIdx = i; cKL = kl; cDG = dg; cTT = tt; break; }
  }
  if (hIdx < 0) return null;
  const body = rows.slice(hIdx + 1).filter(r => Array.isArray(r) && r.some(x => String(x ?? '').trim()));
  const chu = (r: any[]) => boDau(r.filter(x => typeof x === 'string').join(' '));

  // 1. Dòng tổng cộng: lấy giá trị lớn nhất ở cột thành tiền (hoặc số lớn nhất trên dòng)
  // Giá trị hợp đồng lấy TRƯỚC VAT: ưu tiên dòng "trước thuế / chưa VAT", bỏ dòng "sau thuế / gồm VAT"
  const dongTong = body.filter(r => LA_TONG_CONG.test(chu(r)))
    .map(r => ({ t: chu(r), v: cTT >= 0 ? soCua(r[cTT]) : Math.max(0, ...r.map(soCua)) })).filter(x => x.v > 0);
  const truocThue = dongTong.filter(x => /(truoc thue|chua vat|chua thue|before vat|excl|exclusive)/.test(x.t));
  const sauThue = /(sau thue|gom vat|da gom|bao gom vat|incl|inclusive|after vat)/;
  const chon = truocThue.length ? truocThue : dongTong.filter(x => !sauThue.test(x.t)).length ? dongTong.filter(x => !sauThue.test(x.t)) : dongTong;
  const tongCong = Math.max(0, ...chon.map(x => x.v));
  if (tongCong > 0) return { tong: Math.round(tongCong), cach: 'tong_cong', soDong: body.length, sheet: ten,
    ghiChu: truocThue.length ? 'Lấy từ dòng tổng cộng trước thuế' : chon !== dongTong ? 'Lấy từ dòng tổng cộng (bỏ dòng sau thuế)' : 'Lấy từ dòng tổng cộng', tienTe: 'VND' };

  // 2. Cộng dòng chi tiết, bỏ dòng cộng nhóm
  let tong = 0, so = 0;
  body.forEach(r => {
    if (LA_CONG_NHOM.test(chu(r))) return;
    const kl = cKL >= 0 ? soCua(r[cKL]) : 0;
    const dg = cDG >= 0 ? soCua(r[cDG]) : 0;
    const v = kl > 0 && dg > 0 ? kl * dg : (cTT >= 0 && kl > 0 ? soCua(r[cTT]) : 0);
    if (v > 0) { tong += v; so++; }
  });
  if (tong > 0) return { tong: Math.round(tong), cach: 'cong_dong', soDong: so, sheet: ten, ghiChu: `Cộng ${so} dòng chi tiết (KL × đơn giá)`, tienTe: 'VND' };
  return null;
}

/** Đọc tổng giá trị file BOQ. Trả null nếu không nhận ra cột giá trị. */
export async function docGiaTriFileBOQ(file: File): Promise<KetQuaBOQ | null> {
  if (!/\.(xlsx|xlsm|xls|csv)$/i.test(file.name)) return null;
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const bang = wb.SheetNames.map(t => ({
    t,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[t], { header: 1, defval: '' }) as any[][],
    // Chữ hiển thị của ô (có ký hiệu tiền theo định dạng số) — để nhận loại tiền
    rowsChu: XLSX.utils.sheet_to_json(wb.Sheets[t], { header: 1, defval: '', raw: false }) as any[][],
  }));
  // 1. Quy ước: hàng TOTAL. Nhiều sheet có TOTAL thì lấy giá trị lớn nhất (sheet tổng hợp)
  const tot = bang.map(b => docHangTotal(b.rows, b.t, b.rowsChu)).filter(Boolean) as KetQuaBOQ[];
  if (tot.length) return tot.sort((a, b) => b.tong - a.tong)[0];
  // 2. Không có hàng TOTAL: dò cột / dòng tổng cộng như cũ
  const kq = bang.map(b => docSheet(b.rows, b.t)).filter(Boolean) as KetQuaBOQ[];
  if (!kq.length) return null;
  // Có dòng tổng cộng ở sheet nào (thường là sheet tổng hợp) thì lấy giá trị lớn nhất; không thì cộng các sheet
  const tc = kq.filter(k => k.cach === 'tong_cong').sort((a, b) => b.tong - a.tong)[0];
  if (tc) return tc;
  if (kq.length === 1) return kq[0];
  return { tong: kq.reduce((a, k) => a + k.tong, 0), cach: 'cong_dong', soDong: kq.reduce((a, k) => a + k.soDong, 0), sheet: kq.map(k => k.sheet).join(', '), ghiChu: `Cộng ${kq.length} sheet`, tienTe: 'VND' };
}

/** Tổng BOQ chính thức của dự án: KL × đơn giá các hạng mục lá */
export function tongBOQDuAn(rows: Array<{ code?: string; quantity?: any; unitPrice?: any }>): number {
  const ds = rows.filter(r => r.code);
  return Math.round(ds.filter(r => !ds.some(x => maChaCua(String(x.code)) === r.code))
    .reduce((a, r) => a + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0), 0));
}

/** Tính giá trị hợp đồng của dự án theo thứ tự ưu tiên (không ghi) */
export function tinhGiaTriDuAn(p: { hopDong: any[]; boq: any[]; kd?: { giaTriBOQ?: number } | null }): { giaTri: number; nguon: NguonGiaTri; soHD: string } {
  const hd = p.hopDong.filter(h => h.loai === 'khach' && (h.trangThai === 'hieu_luc' || h.trangThai === 'thanh_ly'));
  if (hd.length) return { giaTri: hd.reduce((a, h) => a + giaTriHienHanh(h), 0), nguon: 'hop_dong', soHD: hd.map(h => h.soHD).join(', ') };
  const boq = tongBOQDuAn(p.boq);
  if (boq > 0) return { giaTri: boq, nguon: 'boq_du_an', soHD: '' };
  const kd = Number(p.kd?.giaTriBOQ) || 0;
  if (kd > 0) return { giaTri: kd, nguon: 'boq_kd', soHD: '' };
  return { giaTri: 0, nguon: '', soHD: '' };
}

/** Đọc dữ liệu và ghi giá trị hợp đồng của dự án theo thứ tự ưu tiên. Dự án đang nhập tay mà chưa có nguồn nào thì giữ nguyên. */
export async function dongBoGiaTriDuAn(projectCode: string) {
  if (!projectCode) return null;
  const cfg = await getDoc(doc(db, 'projectConfigs', projectCode));
  let ref = cfg.exists() ? cfg.ref : null;
  let d: any = cfg.exists() ? cfg.data() : null;
  if (!ref) {
    const s = await getDocs(query(collection(db, 'projectConfigs'), where('projectCode', '==', projectCode)));
    if (s.empty) return null;
    ref = s.docs[0].ref; d = s.docs[0].data();
  }
  const [hdS, boqS] = await Promise.all([
    getDocs(query(collection(db, 'contracts'), where('projectCode', '==', projectCode))),
    getDocs(query(collection(db, 'projectBOQ'), where('projectCode', '==', projectCode))),
  ]);
  let kd: any = null;
  if (d.duAnKDId) { const k = await getDoc(doc(db, 'salesProjects', d.duAnKDId)); kd = k.exists() ? k.data() : null; }
  const kq = tinhGiaTriDuAn({ hopDong: hdS.docs.map(x => x.data()), boq: boqS.docs.map(x => x.data()), kd });
  if (!kq.nguon) return kq;
  if (d.giaTriHopDong === kq.giaTri && d.giaTriNguon === kq.nguon) return kq;
  await updateDoc(ref, {
    giaTriHopDong: kq.giaTri, giaTriNguon: kq.nguon, giaTriTuHopDong: kq.nguon === 'hop_dong',
    soHopDongKH: kq.soHD,
  });
  return kq;
}
