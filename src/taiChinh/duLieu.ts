/**
 * Dữ liệu và phép tính của module Quản lý tài chính.
 *
 * Nguồn:
 *  - financeTransactions : sổ thu chi (một bản ghi mỗi dòng phân bổ)
 *  - contracts           : hợp đồng khách / NCC — thêm duTruTuan, duTruMoc, khoanMucTC
 *  - configs/khoanVay    : danh mục khoản vay + lịch giải ngân / trả gốc / trả lãi dự kiến
 *  - configs/duTruDongTien : dự trù theo khoản mục cho khoản không có hợp đồng { [năm]: { [dòng]: { [tuần]: số } } }
 *  - configs/namTaiChinh : số dư đầu kỳ (Báo cáo tài chính → Số dư đầu kỳ)
 */
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../lib/firebase';
import { ganGiaoDich, giaTriHienHanh, tienDoDot, type HopDong } from '../lib/hopDong';
import { kyNam, soDuCuoiNam, tongSoDu, type NamTaiChinh } from '../lib/namTaiChinh';
import { CAY_CHI, CAY_THU, DONG_MAC_DINH_HD_NCC, congLenCay, dongCuaMa, laMaNgoaiDongTien } from './khoanMucQT';
import { dsTuanNam, homNayISO, tuanCuaNgay, tuanHienTai, type Tuan } from './tuan';

export interface GD {
  id: string; soPhieu?: string; ngay: string; loai: 'thu' | 'chi'; taiKhoan?: string; khoanMuc: string;
  projectCode: string; projectName?: string; soTien: number; doiTac?: string; nccCode?: string; khachCode?: string;
  hopDongId?: string; soHopDong?: string; chungTu?: string; soHoaDon?: string; dienGiai?: string; khoanVayId?: string;
  phieuGoc?: string;
}
export interface HopDongTC extends HopDong {
  /** Dự trù gõ tay theo tuần (khoá tuan.ts). Có thì dùng thay cho lịch đợt thanh toán */
  duTruTuan?: Record<string, number>;
  /** Số đã thanh toán lúc sửa dự trù: chỉ tiền về / chi sau mốc này mới trừ dự trù (như macro file Excel) */
  duTruMoc?: number;
  /** HĐ NCC: dòng khoản mục quản trị (mặc định III) */
  khoanMucTC?: string;
  giaTriQuyetToan?: number;
}
export type LoaiVay = 'ngan_han' | 'dai_han' | 'han_muc' | 'ca_nhan';
export const TEN_LOAI_VAY: Record<LoaiVay, string> = { ngan_han: 'Ngắn hạn', dai_han: 'Dài hạn', han_muc: 'Hạn mức tín dụng', ca_nhan: 'Vay cá nhân / khác' };
export type LoaiGDVay = 'giai_ngan' | 'tra_goc' | 'tra_lai';
export const TEN_GD_VAY: Record<LoaiGDVay, string> = { giai_ngan: 'Giải ngân', tra_goc: 'Trả gốc', tra_lai: 'Trả lãi' };
/** Mã DT/CP của từng loại giao dịch vay trong sổ thu chi */
export const MA_GD_VAY: Record<LoaiGDVay, string> = { giai_ngan: 'VAY', tra_goc: 'TRAVAY', tra_lai: 'CPLV' };
export const LOAI_GD_CUA_MA = (code: string): LoaiGDVay | null =>
  code === 'VAY' ? 'giai_ngan' : code === 'TRAVAY' ? 'tra_goc' : code === 'CPLV' ? 'tra_lai' : null;
export interface LichVay { id: string; ngay: string; loai: LoaiGDVay; soTien: number; ghiChu?: string }
export interface KhoanVay {
  id: string; benChoVay: string; soHD: string; loai: LoaiVay; hanMuc: number; laiSuat: number;
  ngayVay: string; ngayDaoHan: string; ghiChu?: string; lich?: LichVay[];
}
export type DuTruKM = Record<string, Record<string, Record<string, number>>>;
/** Ngày gõ từng ô dự trù khoản mục (YYYY-MM-DD): giao dịch có ngày trước ngày gõ không trừ ô đó */
export type DuTruLuc = Record<string, Record<string, Record<string, string>>>;

const so = (x: any) => Number(x) || 0;

/* ------------------------------ tải dữ liệu ------------------------------ */
export function useDuLieuTC() {
  const [gd, setGd] = useState<GD[]>([]);
  const [hd, setHd] = useState<HopDongTC[]>([]);
  const [vay, setVay] = useState<KhoanVay[]>([]);
  const [duTruKM, setDuTruKM] = useState<DuTruKM>({});
  const [duTruLuc, setDuTruLuc] = useState<DuTruLuc>({});
  const [namTC, setNamTC] = useState<Record<string, NamTaiChinh>>({});
  const [po, setPo] = useState<any[]>([]);
  const [daTai, setDaTai] = useState(0);
  useEffect(() => {
    const xong = () => setDaTai(n => n + 1);
    const u = [
      onSnapshot(collection(db, 'financeTransactions'), s => { setGd(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); xong(); }, xong),
      onSnapshot(collection(db, 'contracts'), s => { setHd(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); xong(); }, xong),
      onSnapshot(collection(db, 'purchaseRequests'), s => { setPo(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); xong(); }, xong),
      onSnapshot(doc(db, 'configs', 'khoanVay'), s => { setVay(((s.exists() ? (s.data() as any).ds : null) || []) as KhoanVay[]); xong(); }, xong),
      onSnapshot(doc(db, 'configs', 'duTruDongTien'), s => { const x = (s.exists() ? s.data() : {}) as any; setDuTruKM(x.nam || {}); setDuTruLuc(x.luc || {}); xong(); }, xong),
      onSnapshot(doc(db, 'configs', 'namTaiChinh'), s => { setNamTC(((s.exists() ? (s.data() as any).ds : null) || {}) as Record<string, NamTaiChinh>); xong(); }, xong),
    ];
    return () => u.forEach(f => f());
  }, []);
  return { gd, hd, vay, duTruKM, duTruLuc, namTC, po, dangTai: daTai < 6 };
}

/* ------------------------------ hợp đồng: các lần thanh toán + dự trù ------------------------------ */
export interface LanTT { lan: number; ngay: string; soTien: number; soHoaDon: string; chungTu: string; soPhieu: string; tuan: string }
export interface OTuan { thucTe: number; duTru: number; quaHan: boolean }
export interface KeHoachHD {
  hd: HopDongTC; lanTT: LanTT[]; daTT: number; giaTri: number; conLai: number;
  tuan: Map<string, OTuan>;
  nguon: 'tay' | 'dot' | 'khong';
  /** Đợt thanh toán còn tiền nhưng chưa có hạn (không xếp được vào tuần) */
  chuaHan: number;
}

/** Gom các dòng cùng số phiếu thành một lần thanh toán, theo ngày */
export function cacLanThanhToan(ds: GD[]): LanTT[] {
  const m = new Map<string, LanTT>();
  [...ds].sort((a, b) => (a.ngay || '').localeCompare(b.ngay || '')).forEach(g => {
    const k = g.phieuGoc || g.soPhieu || g.id;
    if (!m.has(k)) m.set(k, { lan: 0, ngay: g.ngay, soTien: 0, soHoaDon: g.soHoaDon || '', chungTu: g.chungTu || '', soPhieu: g.soPhieu || '', tuan: tuanCuaNgay(g.ngay) });
    const x = m.get(k)!;
    x.soTien += so(g.soTien);
    if (!x.soHoaDon && g.soHoaDon) x.soHoaDon = g.soHoaDon;
  });
  return [...m.values()].map((x, i) => ({ ...x, lan: i + 1 }));
}

export function keHoachHopDong(h: HopDongTC, gdHD: GD[], homNay = homNayISO(), giaTriPO = 0): KeHoachHD {
  const dung = gdHD.filter(g => (h.loai === 'khach' ? g.loai === 'thu' : g.loai === 'chi'));
  const lanTT = cacLanThanhToan(dung);
  const daTT = lanTT.reduce((a, l) => a + l.soTien, 0);
  const giaTri = so(h.giaTriQuyetToan) || Math.max(giaTriHienHanh(h), giaTriPO);
  const tuan = new Map<string, OTuan>();
  const o = (k: string) => { if (!tuan.has(k)) tuan.set(k, { thucTe: 0, duTru: 0, quaHan: false }); return tuan.get(k)!; };
  lanTT.forEach(l => { if (l.tuan) o(l.tuan).thucTe += l.soTien; });
  const tuanNay = tuanCuaNgay(homNay);
  let chuaHan = 0;
  let nguon: KeHoachHD['nguon'] = 'khong';
  const dat = (k: string, v: number) => {
    if (v <= 0) return;
    if (k < tuanNay) { const x = o(tuanNay); x.duTru += v; x.quaHan = true; } else o(k).duTru += v;
  };
  const tay = Object.entries(h.duTruTuan || {}).filter(([, v]) => so(v) > 0);
  if (tay.length) {
    nguon = 'tay';
    // Dự trù gõ tay: tiền thực tế sau mốc trừ vào ô cùng tuần trước, rồi ô sớm nhất (quy tắc macro file Excel)
    const o2 = new Map(tay.map(([k, v]) => [k, so(v)]));
    let boQua = so(h.duTruMoc);
    lanTT.forEach(l => {
      let a = l.soTien;
      if (boQua > 0) { const tru = Math.min(boQua, a); boQua -= tru; a -= tru; }
      if (a <= 0) return;
      const tru = (k: string) => { const v = o2.get(k) || 0; const t = Math.min(v, a); o2.set(k, v - t); a -= t; };
      if (o2.has(l.tuan)) tru(l.tuan);
      [...o2.keys()].sort().forEach(k => { if (a > 0) tru(k); });
    });
    o2.forEach((v, k) => dat(k, v));
  } else if ((h.dotTT || []).length) {
    nguon = 'dot';
    tienDoDot(h, daTT, homNay).forEach(d => {
      if (d.conLai <= 0) return;
      if (!d.han) { chuaHan += d.conLai; return; }
      dat(tuanCuaNgay(d.han), d.conLai);
    });
  }
  return { hd: h, lanTT, daTT, giaTri, conLai: giaTri - daTT, tuan, nguon, chuaHan };
}

const conHieuLuc = (h: HopDong) => h.trangThai === 'hieu_luc' || h.trangThai === 'thanh_ly';

const PO_NO = ['confirmed', 'received'];
/** Tổng đơn hàng (PO) đã xác nhận của một HĐ NCC — HĐ nguyên tắc giá trị 0 lấy theo PO */
export const tongPOCuaHD = (h: HopDong, po: any[]) => po
  .filter(p => PO_NO.includes(p.status) && ((h.poIds || []).includes(p.id) || p.hopDongId === h.id))
  .reduce((a, p) => a + so(p.tongTien), 0);
/** Đơn hàng NCC đã xác nhận chưa thuộc hợp đồng nào */
export const poChuaCoHD = (hd: HopDong[], po: any[]) => {
  const co = new Set<string>();
  hd.filter(h => h.loai === 'ncc').forEach(h => (h.poIds || []).forEach(id => co.add(id)));
  return po.filter(p => PO_NO.includes(p.status) && !co.has(p.id) && !hd.some(h => h.id === p.hopDongId));
};

export function keHoachTheoLoai(hd: HopDongTC[], gd: GD[], loai: 'khach' | 'ncc', po: any[] = []): KeHoachHD[] {
  const ds = hd.filter(h => h.loai === loai && conHieuLuc(h));
  const gan = ganGiaoDich(ds, gd as any) as Map<string, GD[]>;
  return ds.map(h => keHoachHopDong(h, gan.get(h.id) || [], homNayISO(), loai === 'ncc' ? tongPOCuaHD(h, po) : 0));
}

/* ------------------------------ khoản vay ------------------------------ */
export interface TongVay { giaiNgan: number; traGoc: number; duNo: number; laiDaTra: number; gd: GD[] }
export function tongKhoanVay(v: KhoanVay, gd: GD[]): TongVay {
  const cua = gd.filter(g => g.khoanVayId === v.id && LOAI_GD_CUA_MA(g.khoanMuc));
  const c = (m: string) => cua.filter(g => g.khoanMuc === m).reduce((a, g) => a + so(g.soTien), 0);
  const giaiNgan = c('VAY'), traGoc = c('TRAVAY');
  return { giaiNgan, traGoc, duNo: giaiNgan - traGoc, laiDaTra: c('CPLV'), gd: cua.sort((a, b) => a.ngay.localeCompare(b.ngay)) };
}

/* ------------------------------ dòng tiền ------------------------------ */
export const laTienThat = (g: GD) => g.taiKhoan !== 'BT' && !laMaNgoaiDongTien(g.khoanMuc) && !!dongCuaMa(g.khoanMuc);

/** Số dư tiền đầu năm: nhập tay ở năm tài chính, chưa nhập thì tạm tính = cuối năm trước */
export function soDuDauNam(gd: GD[], namTC: Record<string, NamTaiChinh>, nam: number): { soDu: number; tamTinh: boolean } {
  const c = namTC[String(nam)];
  if (c?.capNhatLuc) return { soDu: tongSoDu(c.soDuDau), tamTinh: false };
  return { soDu: tongSoDu(soDuCuoiNam(gd as any, namTC, nam - 1)), tamTinh: true };
}

export interface BangDongTien {
  cot: string[];
  /** giá trị mọi nút (cả nhóm) theo cột */
  gt: Map<string, number>[];
  tongThu: number[]; tongChi: number[]; rong: number[]; dau: number[]; cuoi: number[];
  /** ô có phần dự trù / quá hạn (khoá `${dòng}|${cột}`) để tô màu */
  duTru: Set<string>; quaHan: Set<string>;
  /** ô thực tế đã thay dự trù gõ tay (khoá `${dòng}|${cột}` → ghi chú) */
  thay?: Map<string, string>;
  /** Phần thực tế (sổ thu chi) của từng ô lá theo cột — ô có thực tế thì khoá, không gõ đè */
  thucTe?: Map<string, number>[];
}

const tongGoc = (gt: Map<string, number>, goc: { id: string }[]) => goc.reduce((a, n) => a + (gt.get(n.id) || 0), 0);

function hoanTat(cot: string[], la: Map<string, number>[], dauKy: number, duTru: Set<string>, quaHan: Set<string>): BangDongTien {
  const gt = la.map(congLenCay);
  const tongThu = gt.map(m => tongGoc(m, CAY_THU));
  const tongChi = gt.map(m => tongGoc(m, CAY_CHI));
  const rong = tongThu.map((t, i) => t - tongChi[i]);
  const dau: number[] = [], cuoi: number[] = [];
  let sd = dauKy;
  rong.forEach(r => { dau.push(sd); sd += r; cuoi.push(sd); });
  return { cot, gt, tongThu, tongChi, rong, dau, cuoi, duTru, quaHan };
}

/** Thực tế theo tháng (sheet "Kết quả kinh doanh" của file) */
export function bangThang(gd: GD[], nam: number, dauKy: number): BangDongTien {
  const la = Array.from({ length: 12 }, () => new Map<string, number>());
  gd.forEach(g => {
    if (!laTienThat(g) || !(g.ngay || '').startsWith(`${nam}-`)) return;
    const t = Number(g.ngay.slice(5, 7)) - 1;
    const d = dongCuaMa(g.khoanMuc);
    la[t].set(d, (la[t].get(d) || 0) + so(g.soTien));
  });
  return hoanTat(Array.from({ length: 12 }, (_, i) => `${nam}-${String(i + 1).padStart(2, '0')}`), la, dauKy, new Set(), new Set());
}

export interface KetQuaDuTruKM {
  /** Dự trù còn lại theo tuần (quá hạn chưa có giao dịch dồn vào tuần này) */
  conLai: Map<string, { v: number; quaHan: boolean }>;
  /** Tuần có thực tế → ô dự trù nó đã thay ("cùng tuần" hoặc tuần của ô bị trừ) */
  thay: Map<string, string[]>;
}

/**
 * Dự trù khoản mục theo đúng macro file Excel (XuLyTimeline):
 *  1. Tuần có giao dịch thực tế đúng mã của dòng → thực tế thay ô dự trù của tuần đó.
 *  2. Giao dịch ở tuần không có dự trù (trả sớm / trả trễ) → trừ ô dự trù sớm nhất còn lại.
 * Chỉ giao dịch có ngày từ ngày gõ ô trở đi mới trừ được ô ở bước 2 (như mốc "lần trước" của macro),
 * nên sổ thu chi cũ không xoá dự trù mới gõ. Ô còn lại đã qua tuần mà chưa có giao dịch → dồn vào tuần này.
 */
export function apDuTruKM(
  o: Record<string, number>, luc: Record<string, string>, thucTe: Map<string, string>, tuanNay: string,
): KetQuaDuTruKM {
  const con = new Map(Object.entries(o || {}).filter(([, v]) => so(v) > 0).map(([k, v]) => [k, so(v)]));
  const thay = new Map<string, string[]>();
  const tuanTT = [...thucTe.keys()].sort();
  const conTuan: string[] = [];
  tuanTT.forEach(t => { if (con.has(t)) { con.delete(t); thay.set(t, [t]); } else conTuan.push(t); });
  conTuan.forEach(t => {
    const ngay = thucTe.get(t) || '';
    const k = [...con.keys()].sort().find(x => (luc?.[x] || '') <= ngay);
    if (!k) return;
    con.delete(k);
    thay.set(t, [...(thay.get(t) || []), k]);
  });
  const conLai = new Map<string, { v: number; quaHan: boolean }>();
  con.forEach((v, k) => {
    const dich = k < tuanNay ? tuanNay : k;
    const x = conLai.get(dich) || { v: 0, quaHan: false };
    conLai.set(dich, { v: x.v + v, quaHan: x.quaHan || k < tuanNay });
  });
  return { conLai, thay };
}

/**
 * Kế hoạch theo tuần (sheet "Dòng tiền tuần"): cột đầu "Hiện tại" = thực tế từ đầu năm tới hôm nay, rồi 48 tuần.
 * Ô tuần = thực tế của tuần + dự trù còn lại. Dự trù: gõ tay theo khoản mục (quy tắc macro ở apDuTruKM),
 * hợp đồng khách → Thu dự án, hợp đồng NCC → dòng khoản mục của HĐ, lịch khoản vay (giải ngân → Vay tài chính,
 * trả gốc → IV, trả lãi → 2.7.3; tuần đã có giao dịch của khoản vay đó thì thay bằng thực tế).
 */
export function bangTuan(
  gd: GD[], nam: number, dauKy: number, khach: KeHoachHD[], ncc: KeHoachHD[], duTruKM: DuTruKM, vay: KhoanVay[],
  duTruLuc: DuTruLuc = {},
): BangDongTien & { tuan: Tuan[] } {
  const tuan = dsTuanNam(nam);
  const homNay = homNayISO();
  const tuanNay = tuanHienTai();
  const idx = new Map(tuan.map((t, i) => [t.khoa, i + 1]));
  const la = Array.from({ length: tuan.length + 1 }, () => new Map<string, number>());
  const thucTe = Array.from({ length: tuan.length + 1 }, () => new Map<string, number>());
  const duTru = new Set<string>(), quaHan = new Set<string>(), thayO = new Map<string, string>();
  const cong = (c: number, d: string, v: number) => la[c].set(d, (la[c].get(d) || 0) + v);
  /** dòng → tuần → ngày giao dịch muộn nhất trong tuần */
  const ttTuan = new Map<string, Map<string, string>>();
  const vayTuan = new Set<string>();
  gd.forEach(g => {
    if (!laTienThat(g) || !(g.ngay || '').startsWith(`${nam}-`)) return;
    const d = dongCuaMa(g.khoanMuc);
    const t = tuanCuaNgay(g.ngay);
    if (g.ngay <= homNay) cong(0, d, so(g.soTien));
    const c = idx.get(t);
    if (c) { cong(c, d, so(g.soTien)); thucTe[c].set(d, (thucTe[c].get(d) || 0) + so(g.soTien)); }
    if (!ttTuan.has(d)) ttTuan.set(d, new Map());
    const m = ttTuan.get(d)!;
    if ((m.get(t) || '') < g.ngay) m.set(t, g.ngay);
    if (g.khoanVayId) vayTuan.add(`${g.khoanVayId}|${g.khoanMuc}|${t}`);
  });
  const duKien = (k: string, d: string, v: number, qh = false) => {
    const c = idx.get(k);
    if (!c || k < tuanNay || v <= 0) return;
    cong(c, d, v);
    duTru.add(`${d}|${c}`);
    if (qh) quaHan.add(`${d}|${c}`);
  };
  khach.forEach(k => k.tuan.forEach((o, t) => duKien(t, 'T1', o.duTru, o.quaHan)));
  ncc.forEach(k => k.tuan.forEach((o, t) => duKien(t, k.hd.khoanMucTC || DONG_MAC_DINH_HD_NCC, o.duTru, o.quaHan)));
  Object.entries(duTruKM[String(nam)] || {}).forEach(([d, m]) => {
    const kq = apDuTruKM(m || {}, duTruLuc[String(nam)]?.[d] || {}, ttTuan.get(d) || new Map(), tuanNay);
    kq.conLai.forEach((x, t) => duKien(t, d, x.v, x.quaHan));
    kq.thay.forEach((ds, t) => {
      const c = idx.get(t);
      if (c) thayO.set(`${d}|${c}`, ds.map(x => (x === t ? 'thay dự trù cùng tuần' : `trừ dự trù ${x}`)).join(' · '));
    });
  });
  vay.forEach(v => (v.lich || []).forEach(l => {
    if (!l.ngay || l.ngay < homNay) return;
    const t = tuanCuaNgay(l.ngay);
    if (vayTuan.has(`${v.id}|${MA_GD_VAY[l.loai]}|${t}`)) return; // tuần đã có giao dịch của khoản vay → thực tế thay lịch
    duKien(t, l.loai === 'giai_ngan' ? 'T3' : l.loai === 'tra_goc' ? 'IV' : '2.7.3', so(l.soTien));
  }));
  // Cột "Hiện tại" không nối số dư theo chuỗi tuần: tính riêng
  const bang = hoanTat(['hien_tai', ...tuan.map(t => t.khoa)], la, dauKy, duTru, quaHan);
  const [, ...rongTuan] = bang.rong;
  let sd = dauKy;
  const dau = [dauKy], cuoi = [dauKy + bang.rong[0]];
  rongTuan.forEach(r => { dau.push(sd); sd += r; cuoi.push(sd); });
  return { ...bang, dau, cuoi, tuan, thay: thayO, thucTe };
}

/* ------------------------------ tiện ích ------------------------------ */
export const tien = (n: number) => (Math.round(n) || 0).toLocaleString('vi-VN');
export const ngayVN = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s || '');
export const namHienTai = () => new Date().getFullYear();
export const kyCuaNam = kyNam;

export function useNamTC(namTC: Record<string, NamTaiChinh>, gd: GD[]) {
  return useMemo(() => {
    // Năm có trong cấu hình năm tài chính, năm có giao dịch và năm hiện tại; năm mới tạo bằng nút "Tạo năm tài chính"
    const s = new Set<number>([namHienTai()]);
    Object.keys(namTC).forEach(n => Number(n) && s.add(Number(n)));
    gd.forEach(g => { const y = Number((g.ngay || '').slice(0, 4)); if (y > 2000) s.add(y); });
    return [...s].sort((a, b) => a - b);
  }, [namTC, gd]);
}
