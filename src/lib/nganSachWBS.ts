/**
 * NGÂN SÁCH THEO BOQ / WBS
 *
 * Giá trị nhập ở BOQ của Dự án là NGÂN SÁCH: mỗi mục con WBS (dòng lá của BOQ) có ngân sách = khối lượng × đơn giá.
 * Mọi đơn đặt hàng gắn với mục đó được cộng dồn và so với ngân sách:
 *   - Công trường (theo từng mục WBS):
 *       · Đề nghị nhân công / thầu phụ / đội nhóm / cung ứng ở Scope thi công (subcontractRequests): đơn giá chọn × KL;
 *         đã nghiệm thu · quyết toán thì lấy giá trị thực tế
 *       · ĐNVT công trường tự mua (supplyRequests, loaiDN cong_truong_mua): đơn giá NCC × số lượng
 *       · ĐNVT công trường chuyển Mua hàng: giá trị lấy từ ĐNMH (dòng có soPhieuDN của ĐNVT, cùng mã vật tư)
 *   - Đơn xưởng đối tác (donXuongDoiTac): đơn giá đặt × SL theo mục BOQ; mục Nhà máy dồn vào tổng Nhà máy
 *   - Nhà máy: BOM chưa gắn từng mục WBS → kiểm theo TỔNG ngân sách các mục Nhà máy, so với mọi ĐNMH còn lại của dự án
 *     (vật tư theo BOM, gia công ngoài xưởng).
 * Giá trị tính trước VAT (cùng cơ sở với BOQ). Phiếu bị từ chối không tính; phiếu đang trình duyệt tính riêng ("đang trình").
 *
 * Vượt ngân sách: vẫn cho lập, nhưng phiếu hiện cảnh báo đỏ (mục nào, vượt bao nhiêu), người lập ghi lý do vượt,
 * Trưởng BP / CEO thấy rõ khi duyệt.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { chuanBoPhan, maChaCua } from './projectCodes';

export type TrangThaiCK = 'trinh' | 'duyet';
export interface PhieuCK { id: string; so: string; loai: 'dntp' | 'vt_tu_mua' | 'dnmh' | 'dxt'; tien: number; tt: TrangThaiCK }
export interface DongNS {
  code: string; name: string; unit: string; quantity: number; donGia: number;
  nganSach: number; boPhan: string;
  /** Công trường: các phiếu gắn mục này */
  phieu: PhieuCK[];
  daDuyet: number; dangTrinh: number; conLai: number;
}
export interface TongNS { nganSach: number; daDuyet: number; dangTrinh: number; conLai: number; phieu: PhieuCK[] }
export interface KetQuaNS {
  dong: DongNS[];
  /** Tổng các mục Nhà máy và các đơn mua cho nhà máy */
  nhaMay: TongNS;
  congTruong: TongNS;
  /** Phiếu công trường không gắn được mục WBS nào (mã cũ / mục đã xoá) */
  khongGan: PhieuCK[];
}

const so = (v: any) => Number(v) || 0;
const lam = (n: number) => Math.round(n);

/** Mục lá BOQ (không có mục con) và ngân sách KL × đơn giá */
export function dongNganSach(boq: any[]): Array<Omit<DongNS, 'phieu' | 'daDuyet' | 'dangTrinh' | 'conLai'>> {
  const ds = boq.filter(b => b.code);
  const cha = new Set(ds.map(b => maChaCua(String(b.code))).filter(Boolean));
  return ds.filter(b => !cha.has(String(b.code)))
    .map(b => ({
      code: String(b.code), name: String(b.name || ''), unit: String(b.unit || ''), quantity: so(b.quantity),
      donGia: b.hangBu ? 0 : so(b.unitPrice), nganSach: b.hangBu ? 0 : lam(so(b.quantity) * so(b.unitPrice)),
      boPhan: chuanBoPhan(b.boPhan),
    }))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

/** Mã mục WBS của một dòng phiếu: wbsCode; phiếu cũ chỉ có maBOQ "<dự án>-<mã WBS>-<viết tắt>" */
function maMuc(d: any, projectCode: string, laMa: Set<string>): string {
  if (d?.wbsCode && laMa.has(String(d.wbsCode))) return String(d.wbsCode);
  const m = String(d?.maBOQ || '');
  if (m.startsWith(projectCode + '-')) {
    const phan = m.slice(projectCode.length + 1).split('-');
    for (let k = phan.length; k > 0; k--) { const c = phan.slice(0, k).join('-'); if (laMa.has(c)) return c; }
    if (laMa.has(phan[0])) return phan[0];
  }
  return d?.wbsCode ? String(d.wbsCode) : '';
}

const ttDNTP = (s: string): TrangThaiCK | null => s === 'cho_qlda' || s === 'cho_ceo' ? 'trinh' : s === 'da_duyet' || s === 'da_giao' ? 'duyet' : null;
const ttDNVT = (s: string): TrangThaiCK | null => s === 'cho_qlda' || s === 'cho_ceo' || s === 'pending' ? 'trinh' : s === 'rejected' || s === 'cancelled' ? null : s ? 'duyet' : null;
const ttDNMH = (s: string): TrangThaiCK | null => s === 'rejected' || s === 'cancelled' ? null : s === 'pending' || !s ? 'trinh' : 'duyet';
export const laDNVTCongTruong = (d: any) => !!d && (String(d.loaiDN || '').startsWith('cong_truong') || !!d.wbsIds?.length || !!d.scopeLineIds?.length);

/** Giá trị từng mục WBS của một phiếu (để kiểm tra trước khi trình / lưu) */
export interface DongKiem { code: string; tien: number }

/** Đóng góp của từng phiếu vào các mục (công trường) hoặc nhà máy */
export function tachPhieu(projectCode: string, laMa: Set<string>, nguon: { dntp: any[]; dnvt: any[]; dnmh: any[]; dxt?: any[] }) {
  const congTruong: Array<{ code: string; p: PhieuCK }> = [];
  const nhaMay: PhieuCK[] = [];
  // 1. Đề nghị nhân công / thầu phụ / cung ứng ở Scope thi công
  nguon.dntp.forEach(p => {
    const tt = ttDNTP(p.status);
    if (!tt) return;
    const qt = new Map<string, number>();
    (p.giaoThau || []).forEach((g: any) => (g.quyetToan?.dong || []).forEach((d: any) => qt.set(`${g.nhaThau}|${d.maBOQ}`, so(d.giaTriThucTe))));
    const gom = new Map<string, number>();
    (p.items || []).forEach((d: any) => {
      const c = maMuc(d, projectCode, laMa);
      const k = `${d.chonNT}|${d.maBOQ}`;
      const v = qt.has(k) ? qt.get(k)! : so(d.donGia) * so(d.quantity);
      if (v) gom.set(c, (gom.get(c) || 0) + v);
    });
    gom.forEach((v, c) => congTruong.push({ code: c, p: { id: p.id, so: p.soPhieu || p.id, loai: 'dntp', tien: lam(v), tt } }));
  });
  // 2. ĐNVT công trường tự mua
  const dnvtCT = nguon.dnvt.filter(laDNVTCongTruong);
  dnvtCT.filter(d => d.loaiDN === 'cong_truong_mua').forEach(d => {
    const tt = ttDNVT(d.status);
    if (!tt) return;
    const gom = new Map<string, number>();
    (d.items || []).forEach((i: any) => {
      const v = so(i.thanhTien) || so(i.donGia) * so(i.nhuCau);
      if (v) { const c = maMuc(i, projectCode, laMa); gom.set(c, (gom.get(c) || 0) + v); }
    });
    gom.forEach((v, c) => congTruong.push({ code: c, p: { id: d.id, so: d.soPhieu || d.id, loai: 'vt_tu_mua', tien: lam(v), tt } }));
  });
  // 3. ĐNMH: dòng từ ĐNVT công trường (chuyển Mua hàng) → mục WBS; còn lại → nhà máy
  const dnvtTheoSo = new Map(dnvtCT.filter(d => d.loaiDN !== 'cong_truong_mua').map(d => [String(d.soPhieu), d]));
  nguon.dnmh.forEach(m => {
    const tt = ttDNMH(m.status);
    if (!tt) return;
    const gom = new Map<string, number>();
    let nm = 0;
    (m.items || []).forEach((i: any) => {
      const v = so(i.donGia) * so(i.quantity);
      if (!v) return;
      const goc = String(i.soPhieuDN || '').split(', ').map(s => dnvtTheoSo.get(s)).find(Boolean);
      const dongGoc = goc && (goc.items || []).find((x: any) => x.materialCode === i.materialCode);
      if (dongGoc) { const c = maMuc(dongGoc, projectCode, laMa); gom.set(c, (gom.get(c) || 0) + v); }
      else nm += v;
    });
    gom.forEach((v, c) => congTruong.push({ code: c, p: { id: m.id, so: m.soPhieu || m.id, loai: 'dnmh', tien: lam(v), tt } }));
    if (nm) nhaMay.push({ id: m.id, so: m.soPhieu || m.id, loai: 'dnmh', tien: lam(nm), tt });
  });
  // 4. Đơn xưởng đối tác (sản phẩm hoàn chỉnh theo mục BOQ) — mục Nhà máy dồn vào tổng Nhà máy ở tinhNganSach
  (nguon.dxt || []).forEach(d => {
    const tt: TrangThaiCK | null = d.trangThai === 'cho_duyet' ? 'trinh' : ['cho_xuong', 'dang_sx', 'hoan_thanh'].includes(d.trangThai) ? 'duyet' : null;
    if (!tt) return;
    const gom = new Map<string, number>();
    (d.dong || []).forEach((x: any) => { const v = so(x.sl) * so(x.donGia); if (v) { const c = maMuc(x, projectCode, laMa); gom.set(c, (gom.get(c) || 0) + v); } });
    gom.forEach((v, c) => congTruong.push({ code: c, p: { id: d.id, so: d.soDon || d.id, loai: 'dxt', tien: lam(v), tt } }));
  });
  return { congTruong, nhaMay };
}

const tong = (ds: PhieuCK[], tt: TrangThaiCK, boQua?: string) => ds.filter(p => p.tt === tt && p.id !== boQua).reduce((a, p) => a + p.tien, 0);

export function tinhNganSach(projectCode: string, boq: any[], nguon: { dntp: any[]; dnvt: any[]; dnmh: any[]; dxt?: any[] }): KetQuaNS {
  const muc = dongNganSach(boq);
  const laMa = new Set(muc.map(m => m.code));
  const { congTruong, nhaMay } = tachPhieu(projectCode, laMa, nguon);
  // Phiếu gắn mục Nhà máy (đơn xưởng đối tác) → kiểm theo tổng Nhà máy
  const laNhaMay = new Set(muc.filter(m => m.boPhan === 'nha_may').map(m => m.code));
  congTruong.filter(x => laNhaMay.has(x.code)).forEach(x => nhaMay.push(x.p));
  const theoMa = new Map<string, PhieuCK[]>();
  const khongGan: PhieuCK[] = [];
  congTruong.forEach(({ code, p }) => { if (laNhaMay.has(code)) return; if (laMa.has(code)) theoMa.set(code, [...(theoMa.get(code) || []), p]); else khongGan.push(p); });
  const dong: DongNS[] = muc.map(m => {
    const phieu = m.boPhan === 'nha_may' ? [] : theoMa.get(m.code) || [];
    const daDuyet = tong(phieu, 'duyet'), dangTrinh = tong(phieu, 'trinh');
    return { ...m, phieu, daDuyet, dangTrinh, conLai: m.nganSach - daDuyet - dangTrinh };
  });
  const gom = (ds: DongNS[], phieu: PhieuCK[]): TongNS => {
    const nganSach = ds.reduce((a, d) => a + d.nganSach, 0);
    const daDuyet = tong(phieu, 'duyet'), dangTrinh = tong(phieu, 'trinh');
    return { nganSach, daDuyet, dangTrinh, conLai: nganSach - daDuyet - dangTrinh, phieu };
  };
  return {
    dong,
    nhaMay: gom(dong.filter(d => d.boPhan === 'nha_may'), nhaMay),
    congTruong: gom(dong.filter(d => d.boPhan !== 'nha_may'), dong.filter(d => d.boPhan !== 'nha_may').flatMap(d => d.phieu)),
    khongGan,
  };
}

/** Một mục vượt ngân sách khi thêm phiếu này */
export interface MucVuot { code: string; name: string; nganSach: number; daCam: number; phieuNay: number; vuot: number }

/**
 * Kiểm tra vượt ngân sách cho một phiếu: congTruong = giá trị theo mục WBS, nhaMay = giá trị đơn mua cho nhà máy.
 * boQua: id của chính phiếu (đang sửa / đang duyệt) để không cộng hai lần.
 */
export function kiemTraVuot(kq: KetQuaNS, phieu: { congTruong?: DongKiem[]; nhaMay?: number; boQua?: string }): MucVuot[] {
  const vuot: MucVuot[] = [];
  const gom = new Map<string, number>();
  let nmThem = 0;
  (phieu.congTruong || []).forEach(d => { if (d.tien) gom.set(d.code, (gom.get(d.code) || 0) + d.tien); });
  gom.forEach((tien, code) => {
    const d = kq.dong.find(x => x.code === code);
    if (!d) return;
    if (d.boPhan === 'nha_may') { nmThem += tien; return; }
    const daCam = tong(d.phieu, 'duyet', phieu.boQua) + tong(d.phieu, 'trinh', phieu.boQua);
    if (daCam + tien > d.nganSach) vuot.push({ code, name: d.name, nganSach: d.nganSach, daCam, phieuNay: lam(tien), vuot: lam(daCam + tien - d.nganSach) });
  });
  const tienNM = (phieu.nhaMay || 0) + nmThem;
  if (tienNM) {
    const n = kq.nhaMay;
    const daCam = tong(n.phieu, 'duyet', phieu.boQua) + tong(n.phieu, 'trinh', phieu.boQua);
    if (daCam + tienNM > n.nganSach) vuot.push({ code: 'NHA_MAY', name: '', nganSach: n.nganSach, daCam, phieuNay: lam(tienNM), vuot: lam(daCam + tienNM - n.nganSach) });
  }
  return vuot;
}

/** Giá trị theo mục của một ĐNMH (dòng từ ĐNVT công trường → mục WBS; còn lại → nhà máy) */
export function giaTriDNMH(projectCode: string, kq: KetQuaNS, dnmh: any, dnvt: any[]): { congTruong: DongKiem[]; nhaMay: number } {
  const laMa = new Set(kq.dong.map(d => d.code));
  const t = tachPhieu(projectCode, laMa, { dntp: [], dnvt, dnmh: [{ ...dnmh, status: 'pending', id: dnmh.id || '_moi' }] });
  return { congTruong: t.congTruong.map(x => ({ code: x.code, tien: x.p.tien })), nhaMay: t.nhaMay.reduce((a, p) => a + p.tien, 0) };
}

/** Theo dõi ngân sách WBS của một dự án (BOQ + các phiếu đặt hàng, cập nhật trực tiếp) */
export function useNganSachWBS(projectCode?: string) {
  const [boq, setBoq] = useState<any[] | null>(null);
  const [dntp, setDntp] = useState<any[]>([]);
  const [dnvt, setDnvt] = useState<any[]>([]);
  const [dnmh, setDnmh] = useState<any[]>([]);
  const [dxt, setDxt] = useState<any[]>([]);
  useEffect(() => {
    if (!projectCode) { setBoq(null); return; }
    const theo = (kho: string, set: (v: any[]) => void) => onSnapshot(query(collection(db, kho), where('projectCode', '==', projectCode)),
      s => set(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => set([]));
    const u = [theo('projectBOQ', setBoq as any), theo('subcontractRequests', setDntp), theo('supplyRequests', setDnvt), theo('purchaseRequests', setDnmh), theo('donXuongDoiTac', setDxt)];
    return () => u.forEach(f => f());
  }, [projectCode]);
  const kq = useMemo(() => (projectCode && boq ? tinhNganSach(projectCode, boq, { dntp, dnvt, dnmh, dxt }) : null), [projectCode, boq, dntp, dnvt, dnmh, dxt]);
  return { kq, dnvt, dangTai: !!projectCode && boq === null };
}

/** Kiểm tra vượt ngân sách theo các dòng của một phiếu công trường (mỗi dòng có wbsCode / maBOQ và giá trị) */
export function vuotTheoDong(kq: KetQuaNS | null, projectCode: string, dong: Array<{ d: any; tien: number }>, boQua?: string): MucVuot[] {
  if (!kq || !projectCode) return [];
  const laMa = new Set(kq.dong.map(x => x.code));
  return kiemTraVuot(kq, { congTruong: dong.map(x => ({ code: maMuc(x.d, projectCode, laMa), tien: x.tien })), boQua });
}
