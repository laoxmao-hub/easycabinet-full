/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * TÍNH BÁO CÁO KẾT QUẢ KINH DOANH + THUẾ TNDN + KHAI THUẾ QUÝ từ sổ thu chi.
 *
 * Một nguồn duy nhất: mọi số (mục I, II, III, IV và bảng khai thuế quý) đều cộng từ
 * financeTransactions qua mã DT/CP → dòng mẫu → mã số. Thuế TNDN quý tính theo luỹ kế
 * nên tổng 4 quý luôn bằng số cả năm ở mục III và mã 51 ở mục I.
 *
 * Số tiền vào KQKD là số CHƯA THUẾ GTGT: soTien − thueGTGT (thueGTGT ghi trên phiếu, mặc định 0).
 */

import { MAU_KQKD, maChuan, timKhoanMuc, type KhoanMuc } from './financeCodes';

export interface GDKQ {
  ngay: any;
  loai: 'thu' | 'chi';
  khoanMuc: string;
  soTien: number;
  thueGTGT?: number;
  thueSuatGTGT?: number | null;
  taiKhoan?: string;
  kyThue?: string;
  projectCode?: string;
}

export const so = (v: any) => Number(v) || 0;
export const tienChuaThue = (g: { soTien?: any; thueGTGT?: any }) => so(g.soTien) - so(g.thueGTGT);

/** Ngày (chuỗi / Timestamp) → Date */
export function ngayCua(ngay: any): Date | null {
  if (!ngay) return null;
  const d = typeof ngay === 'string' ? new Date(ngay) : ngay?.toDate ? ngay.toDate() : ngay?.seconds ? new Date(ngay.seconds * 1000) : new Date(ngay);
  return isNaN(d.getTime()) ? null : d;
}
export const quyCua = (d: Date) => Math.floor(d.getMonth() / 3) + 1;

/* ------------------------------------------------------------------ */
/*  Cộng một tập phiếu theo dòng mẫu và mã số                          */
/* ------------------------------------------------------------------ */
export interface GiaTri {
  dong: Record<string, number>;
  /** theo mã DT/CP */
  ma: Record<string, number>;
  ms: Record<string, number>;
  luong: number;
  phucLoi: number;
  quyKHCN: number;
  khongDuocTru: number;
  rd: number;
}

const MS_CONG = MAU_KQKD.filter(c => c.dong).map(c => c.maSo);

/** Số của một phiếu theo chiều của mã: thu đúng chiều mã thu → +, ngược lại → − */
const giaTriPhieu = (g: GDKQ, km: KhoanMuc) => (g.loai === km.loai ? 1 : -1) * tienChuaThue(g);

export function tongHop(ds: GDKQ[]): GiaTri {
  const r: GiaTri = { dong: {}, ma: {}, ms: {}, luong: 0, phucLoi: 0, quyKHCN: 0, khongDuocTru: 0, rd: 0 };
  ds.forEach(g => {
    const km = timKhoanMuc(g.khoanMuc);
    if (!km || !km.maSo || !km.dong) return;
    const v = giaTriPhieu(g, km);
    r.dong[km.dong] = (r.dong[km.dong] || 0) + v;
    r.ma[km.code] = (r.ma[km.code] || 0) + v;
    r.ms[km.maSo] = (r.ms[km.maSo] || 0) + v;
    const tc = km.tinhChat || [];
    if (tc.includes('luong')) r.luong += v;
    if (tc.includes('phuc_loi')) r.phucLoi += v;
    if (tc.includes('quy_khcn')) r.quyKHCN += v;
    if (tc.includes('khong_duoc_tru')) r.khongDuocTru += v;
    if (tc.includes('rd')) r.rd += v;
  });
  MS_CONG.forEach(m => { r.ms[m] = r.ms[m] || 0; });
  const m = r.ms;
  m['10'] = m['01'] - m['02'];
  m['20'] = m['10'] - m['11'];
  m['23'] = r.dong['22.1'] || 0;
  m['30'] = m['20'] + m['21'] - m['22'] - m['25'] - m['26'];
  m['40'] = m['31'] - m['32'];
  m['50'] = m['30'] + m['40'];
  return r;
}

/** Phiếu có mã không thuộc hệ thống (để cảnh báo) */
export function phieuMaLa(ds: GDKQ[]) {
  const m = new Map<string, { so: number; tien: number }>();
  ds.forEach(g => {
    if (timKhoanMuc(g.khoanMuc)) return;
    const c = maChuan(g.khoanMuc) || '(trống)';
    const x = m.get(c) || { so: 0, tien: 0 };
    m.set(c, { so: x.so + 1, tien: x.tien + so(g.soTien) });
  });
  return m;
}

/* ------------------------------------------------------------------ */
/*  Thông số thuế (lưu configs/thueTNDN_<năm>)                         */
/* ------------------------------------------------------------------ */
export const DIEU_CHINH = [
  { k: 'b2_hoaDon', muc: 'B2', ten: 'Chi không có hóa đơn hợp lệ; chi từ 5 triệu trả bằng tiền mặt' },
  { k: 'b2_chuSoHuu', muc: 'B2', ten: 'Chi cho chủ sở hữu (lương, vé máy bay, chi tiêu cá nhân)' },
  { k: 'b2_oTo', muc: 'B2', ten: 'Khấu hao ô tô dưới 9 chỗ phần nguyên giá vượt 1,6 tỷ' },
  { k: 'b2_khac', muc: 'B2', ten: 'Chi phí không được trừ khác' },
  { k: 'b3_rd', muc: 'B3', ten: 'Phần chi R&D được trừ thêm (tối đa thêm 100% chi R&D thực tế)' },
  { k: 'b3_mien', muc: 'B3', ten: 'Thu nhập được miễn thuế' },
  { k: 'b3_lo', muc: 'B3', ten: 'Lỗ các năm trước được chuyển (tối đa 5 năm)' },
] as const;
export type KhoaDieuChinh = typeof DIEU_CHINH[number]['k'];

export interface ThongSoThue {
  /** Quỹ lương thực hiện cả năm — để trống thì lấy tổng các mã lương trong sổ */
  quyLuong?: number | null;
  /** Thuế suất TNDN (0,2 = 20%) — để trống thì gợi ý theo doanh thu năm */
  thueSuat?: number | null;
  /** Tỷ lệ trích Quỹ KH&CN tối đa trên thu nhập tính thuế */
  tyLeKHCN: number;
  /** Điều chỉnh nhập tay theo quý [Q1, Q2, Q3, Q4] */
  dieuChinh: Partial<Record<KhoaDieuChinh, number[]>>;
  /** Thuế GTGT còn được khấu trừ chuyển từ kỳ trước sang quý 1 */
  gtgtDauKy?: number;
}
export const THONG_SO_MAC_DINH: ThongSoThue = { quyLuong: null, thueSuat: null, tyLeKHCN: 0.1, dieuChinh: {}, gtgtDauKy: 0 };

/** Gợi ý thuế suất theo Luật TNDN 2025 / NĐ 320/2025: DT năm ≤ 3 tỷ: 15%, ≤ 50 tỷ: 17%, còn lại 20% */
export const thueSuatGoiY = (doanhThuNam: number) => doanhThuNam <= 3e9 ? 0.15 : doanhThuNam <= 50e9 ? 0.17 : 0.2;

/* ------------------------------------------------------------------ */
/*  Mục III — xác định thuế TNDN (cho một khoảng luỹ kế)               */
/* ------------------------------------------------------------------ */
export interface KetQuaTNDN {
  A: number;
  quyLuong: number; tranPhucLoi: number; phucLoi: number; B1: number;
  b2PhatHC: number; b2: Record<string, number>; B2: number;
  b3: Record<string, number>; B3: number; rdThucTe: number;
  B4: number; C: number;
  tranKHCN: number; D: number; vuotTranKHCN: boolean;
  E: number; F: number; G: number;
}

/**
 * @param lk     số luỹ kế từ đầu năm đến hết quý `denQuy`
 * @param soThang số tháng đã qua trong khoảng luỹ kế (để tính lương bình quân tháng)
 */
export function tinhTNDN(lk: GiaTri, ts: ThongSoThue, denQuy: number, soThang: number, doanhThuNam: number): KetQuaTNDN {
  const cong = (k: KhoaDieuChinh) => (ts.dieuChinh[k] || []).slice(0, denQuy).reduce((a, b) => a + so(b), 0);
  const A = lk.ms['50'];
  const quyLuong = ts.quyLuong ? so(ts.quyLuong) : lk.luong;
  // Trần phúc lợi = 1 tháng lương bình quân thực hiện
  const tranPhucLoi = Math.round(ts.quyLuong ? so(ts.quyLuong) / 12 : soThang > 0 ? lk.luong / soThang : 0);
  const B1 = Math.max(0, lk.phucLoi - tranPhucLoi);
  const b2 = { b2_hoaDon: cong('b2_hoaDon'), b2_chuSoHuu: cong('b2_chuSoHuu'), b2_oTo: cong('b2_oTo'), b2_khac: cong('b2_khac') };
  const B2 = lk.khongDuocTru + Object.values(b2).reduce((a, b) => a + b, 0);
  const b3 = { b3_rd: Math.min(cong('b3_rd'), Math.max(0, lk.rd)), b3_mien: cong('b3_mien'), b3_lo: cong('b3_lo') };
  const B3 = Object.values(b3).reduce((a, b) => a + b, 0);
  const B4 = lk.quyKHCN;
  const C = A + B1 + B2 + B4 - B3;
  const tranKHCN = Math.max(0, C) * (ts.tyLeKHCN || 0);
  const D = Math.min(Math.max(0, B4), tranKHCN);
  const E = C - D;
  const F = ts.thueSuat ?? thueSuatGoiY(doanhThuNam);
  const G = Math.round(Math.max(0, E) * F);
  return { A, quyLuong, tranPhucLoi, phucLoi: lk.phucLoi, B1, b2PhatHC: lk.khongDuocTru, b2, B2, b3, B3, rdThucTe: lk.rd, B4, C, tranKHCN, D, vuotTranKHCN: B4 > tranKHCN + 1, E, F, G };
}

/* ------------------------------------------------------------------ */
/*  Kỳ thuế của phiếu nộp thuế                                         */
/* ------------------------------------------------------------------ */
/** Phiếu nộp thuế thuộc kỳ nào: theo kyThue 'YYYY-Qn' nếu có, không thì là quý liền trước ngày nộp */
export function kyNopThue(g: GDKQ): { nam: number; quy: number } | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(g.kyThue || '');
  if (m) return { nam: Number(m[1]), quy: Number(m[2]) };
  const d = ngayCua(g.ngay);
  if (!d) return null;
  let nam = d.getFullYear(); let quy = quyCua(d) - 1;
  if (quy === 0) { quy = 4; nam -= 1; }
  return { nam, quy };
}
/** Hạn nộp tờ khai / tiền thuế quý: ngày cuối tháng đầu của quý sau */
export const hanNopQuy = (nam: number, quy: number) => (['30/04', '31/07', '31/10'][quy - 1] ? `${['30/04', '31/07', '31/10'][quy - 1]}/${nam}` : `31/01/${nam + 1}`);

/* ------------------------------------------------------------------ */
/*  Báo cáo cả năm: 4 quý + cả năm, TNDN luỹ kế, GTGT                  */
/* ------------------------------------------------------------------ */
export interface DongGTGT {
  dauKy: number;          // [22]
  muaVao: number;         // [23]
  thueMuaVao: number;     // [24] = [25]
  khongChiuThue: number;  // [26]
  theoSuat: Record<string, { dt: number; thue: number }>; // '0' '5' '8' '10'
  tongDT: number;         // [34]
  tongThueRa: number;     // [35]
  phatSinh: number;       // [36] = [35] − [25]
  phaiNop: number;        // [40a]
  chuyenKySau: number;    // [43]
  daNop: number;
}

export interface BaoCaoNam {
  nam: number;
  quy: GiaTri[];          // 4 quý
  ca: GiaTri;             // cả năm
  luyKe: GiaTri[];        // luỹ kế đến hết từng quý
  tndnLk: KetQuaTNDN[];   // TNDN luỹ kế từng quý
  tndn: KetQuaTNDN;       // cả năm (= tndnLk[3])
  thue51: number[];       // mã 51 từng quý = chênh luỹ kế
  keKhai: number[];       // số TNDN phải tạm nộp từng quý (không âm)
  daNopTNDN: number[];
  gtgt: DongGTGT[];
  soThangDaQua: number;
}

export function baoCaoNam(ds: GDKQ[], nam: number, ts: ThongSoThue, homNay = new Date()): BaoCaoNam {
  const theoQuy: GDKQ[][] = [[], [], [], []];
  const nop = { tndn: [0, 0, 0, 0], gtgt: [0, 0, 0, 0] };
  ds.forEach(g => {
    const km = timKhoanMuc(g.khoanMuc);
    if (km?.nopThue) {
      const k = kyNopThue(g);
      if (k && k.nam === nam) nop[km.nopThue][k.quy - 1] += (g.loai === 'chi' ? 1 : -1) * so(g.soTien);
      return;
    }
    const d = ngayCua(g.ngay);
    if (d && d.getFullYear() === nam) theoQuy[quyCua(d) - 1].push(g);
  });
  const quy = theoQuy.map(tongHop);
  const luyKeDs = theoQuy.map((_, i) => theoQuy.slice(0, i + 1).flat());
  const luyKe = luyKeDs.map(tongHop);
  const ca = luyKe[3];
  const doanhThuNam = ca.ms['01'];

  const thangDaQua = homNay.getFullYear() > nam ? 12 : homNay.getFullYear() < nam ? 0 : homNay.getMonth() + 1;
  const tndnLk = luyKe.map((lk, i) => tinhTNDN(lk, ts, i + 1, Math.min(3 * (i + 1), Math.max(thangDaQua, 1)), doanhThuNam));
  const tndn = tndnLk[3];
  const thue51 = tndnLk.map((t, i) => t.G - (i ? tndnLk[i - 1].G : 0));
  quy.forEach((q, i) => { q.ms['51'] = thue51[i]; q.ms['60'] = q.ms['50'] - thue51[i]; });
  luyKe.forEach((q, i) => { q.ms['51'] = tndnLk[i].G; q.ms['60'] = q.ms['50'] - tndnLk[i].G; });

  // Số phải tạm nộp từng quý: luỹ kế phải nộp − đã kê khai các quý trước (không âm)
  const keKhai: number[] = [];
  tndnLk.forEach((t, i) => {
    const truoc = keKhai.reduce((a, b) => a + b, 0);
    keKhai.push(Math.max(0, t.G - truoc));
  });

  // GTGT khấu trừ theo quý (mẫu 01/GTGT)
  const gtgt: DongGTGT[] = [];
  theoQuy.forEach((dsq, i) => {
    const r: DongGTGT = {
      dauKy: i ? gtgt[i - 1].chuyenKySau : so(ts.gtgtDauKy), muaVao: 0, thueMuaVao: 0, khongChiuThue: 0,
      theoSuat: { '0': { dt: 0, thue: 0 }, '5': { dt: 0, thue: 0 }, '8': { dt: 0, thue: 0 }, '10': { dt: 0, thue: 0 } },
      tongDT: 0, tongThueRa: 0, phatSinh: 0, phaiNop: 0, chuyenKySau: 0, daNop: nop.gtgt[i],
    };
    dsq.forEach(g => {
      const km = timKhoanMuc(g.khoanMuc);
      if (!km || km.khoi === 'noi_bo' || km.khoi === 'gop_von') return;
      const thue = so(g.thueGTGT);
      if (g.loai === 'chi') {
        if (km.maSo === '02') return; // giảm trừ doanh thu xử lý ở dưới
        if (thue > 0) { r.muaVao += tienChuaThue(g); r.thueMuaVao += thue; }
        return;
      }
      // Bán ra: chỉ doanh thu bán hàng (01) và thu nhập khác (31); giảm trừ (02) trừ bớt
      if (km.maSo !== '01' && km.maSo !== '31') return;
      const dt = tienChuaThue(g);
      const s = g.thueSuatGTGT;
      if (s === null || s === undefined || (s !== 0 && thue === 0)) { r.khongChiuThue += dt; return; }
      const k = String(s);
      if (!r.theoSuat[k]) r.theoSuat[k] = { dt: 0, thue: 0 };
      r.theoSuat[k].dt += dt; r.theoSuat[k].thue += thue;
    });
    // Giảm trừ doanh thu có thuế GTGT: giảm thuế đầu ra
    dsq.forEach(g => {
      const km = timKhoanMuc(g.khoanMuc);
      if (km?.maSo !== '02' || !so(g.thueGTGT)) return;
      const k = String(g.thueSuatGTGT ?? 10);
      if (!r.theoSuat[k]) r.theoSuat[k] = { dt: 0, thue: 0 };
      r.theoSuat[k].dt -= tienChuaThue(g); r.theoSuat[k].thue -= so(g.thueGTGT);
    });
    r.tongDT = r.khongChiuThue + Object.values(r.theoSuat).reduce((a, b) => a + b.dt, 0);
    r.tongThueRa = Object.values(r.theoSuat).reduce((a, b) => a + b.thue, 0);
    r.phatSinh = r.tongThueRa - r.thueMuaVao;
    const conLai = r.phatSinh - r.dauKy;
    r.phaiNop = Math.max(0, conLai);
    r.chuyenKySau = Math.max(0, -conLai);
    gtgt.push(r);
  });

  return { nam, quy, ca, luyKe, tndnLk, tndn, thue51, keKhai, daNopTNDN: nop.tndn, gtgt, soThangDaQua: thangDaQua };
}

/** Các chỉ số quản lý (mục IV) */
export function chiSoQuanLy(ca: GiaTri, t: KetQuaTNDN) {
  const dt = ca.ms['10'];
  const tl = (a: number, b: number) => (b ? a / b : null);
  return [
    { ten: 'Biên lợi nhuận gộp', v: tl(ca.ms['20'], dt), ct: '20 / 10' },
    { ten: 'Biên lợi nhuận trước thuế', v: tl(ca.ms['50'], dt), ct: '50 / 10' },
    { ten: 'Biên lợi nhuận sau thuế', v: tl(ca.ms['60'], dt), ct: '60 / 10' },
    { ten: 'Thuế suất thực tế (thuế / LN trước thuế)', v: tl(ca.ms['51'], ca.ms['50']), ct: '51 / 50' },
    { ten: 'Chi phí bán hàng / doanh thu thuần', v: tl(ca.ms['25'], dt), ct: '25 / 10' },
    { ten: 'Chi phí QLDN / doanh thu thuần', v: tl(ca.ms['26'], dt), ct: '26 / 10' },
    { ten: 'Chi phúc lợi cả năm / trần được trừ (trên 100% là bị loại)', v: tl(t.phucLoi, t.tranPhucLoi), ct: 'phúc lợi / trần' },
  ];
}
