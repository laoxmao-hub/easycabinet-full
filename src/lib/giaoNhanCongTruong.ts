/**
 * GIAO NHẬN HÀNG TẠI CÔNG TRƯỜNG (collection siteDeliveries)
 *
 * Chỉ huy trưởng / Giám sát lập phiếu khi hàng (từ nhà máy, mua hàng, NCC) về tới công trường,
 * nhận theo từng hạng mục WBS đã chốt của dự án — app cộng dồn khối lượng đã nhận, còn lại bao nhiêu.
 *
 * Mục ngoài WBS (phát sinh) hoặc nhận vượt khối lượng WBS vẫn lập được, nhưng phiếu phải qua 2 bước
 * duyệt: Quản lý dự án → CEO. Chưa duyệt xong thì khối lượng của phiếu chưa được ghi nhận vào dự án.
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

export type TrangThaiGNCT = 'da_nhan' | 'cho_qlda' | 'cho_ceo' | 'da_duyet' | 'tu_choi';

export interface DongGNCT {
  /** Mã WBS — trống với mục ngoài WBS */
  wbsCode: string;
  name: string;
  unit: string;
  boPhan?: string;
  /** Khối lượng theo WBS (0 với mục ngoài WBS) */
  slWbs: number;
  /** Đã nhận ở các phiếu trước, chốt lại lúc lập phiếu */
  slTruoc: number;
  slNhan: number;
  tinhTrang: 'dat' | 'loi';
  ghiChu: string;
  ngoaiWbs?: boolean;
  /** Lý do phát sinh (mục ngoài WBS) */
  lyDo?: string;
}

export interface PhieuGNCT {
  id: string;
  soPhieu: string;
  projectCode: string;
  projectName: string;
  ngay: string;
  giaoTu: 'nha_may' | 'mua_hang' | 'ncc' | 'khac';
  nguoiGiao: string;
  bienSo: string;
  ghiChu: string;
  dong: DongGNCT[];
  tep?: Array<{ id: string; name: string; size: number; fileId: string }>;
  trangThai: TrangThaiGNCT;
  /** Lý do phải duyệt: có mục ngoài WBS / nhận vượt WBS */
  canDuyet?: string[];
  /** Quản lý dự án phụ trách (chép từ dự án lúc lập phiếu) — người duyệt bước QLDA */
  qldaUid?: string;
  qldaTen?: string;
  taoBoi: string;
  taoUid: string;
  taoLuc: string;
  duyetQLDA?: { boi: string; luc: string; ghiChu?: string };
  duyetCEO?: { boi: string; luc: string; ghiChu?: string };
  tuChoi?: { boi: string; luc: string; lyDo: string; buoc: 'qlda' | 'ceo' };
  createdAt?: any;
}

export const GIAO_TU: Record<PhieuGNCT['giaoTu'], string> = {
  nha_may: 'Nhà máy', mua_hang: 'Mua hàng', ncc: 'Nhà cung cấp giao thẳng', khac: 'Khác',
};

export const NHAN_GNCT: Record<TrangThaiGNCT, [string, string]> = {
  da_nhan: ['Đã nhận', 'bg-emerald-100 text-emerald-700'],
  cho_qlda: ['Chờ QLDA duyệt', 'bg-amber-100 text-amber-700'],
  cho_ceo: ['Chờ CEO duyệt', 'bg-orange-100 text-orange-700'],
  da_duyet: ['Đã duyệt · đã nhận', 'bg-emerald-100 text-emerald-700'],
  tu_choi: ['Từ chối', 'bg-rose-100 text-rose-700'],
};

/** Phiếu đã được ghi nhận khối lượng (nhận thẳng theo WBS, hoặc đã qua đủ 2 bước duyệt) */
export const daGhiNhan = (p: Pick<PhieuGNCT, 'trangThai'>) => p.trangThai === 'da_nhan' || p.trangThai === 'da_duyet';

const lam = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

/** Khối lượng đã nhận theo mã WBS của một dự án (chỉ tính phiếu đã ghi nhận) */
export function daNhanTheoWbs(ds: PhieuGNCT[], projectCode: string, boQuaId?: string) {
  const m = new Map<string, number>();
  ds.filter(p => p.projectCode === projectCode && daGhiNhan(p) && p.id !== boQuaId).forEach(p =>
    p.dong.forEach(d => { if (!d.ngoaiWbs && d.wbsCode) m.set(d.wbsCode, lam((m.get(d.wbsCode) || 0) + (Number(d.slNhan) || 0))); }));
  return m;
}

/** Lý do phiếu phải qua QLDA + CEO duyệt */
export function lyDoCanDuyet(dong: DongGNCT[]): string[] {
  const ra: string[] = [];
  const ngoai = dong.filter(d => d.ngoaiWbs && d.slNhan > 0);
  if (ngoai.length) ra.push(`${ngoai.length} mục ngoài WBS`);
  const vuot = dong.filter(d => !d.ngoaiWbs && d.slTruoc + d.slNhan > d.slWbs + 1e-9);
  if (vuot.length) ra.push(`${vuot.length} mục nhận vượt khối lượng WBS (${vuot.map(d => d.wbsCode).join(', ')})`);
  return ra;
}

export function useGiaoNhanCongTruong() {
  const [ds, setDs] = useState<PhieuGNCT[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(collection(db, 'siteDeliveries'), s => {
    setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) } as PhieuGNCT))
      .sort((a, b) => (b.soPhieu || '').localeCompare(a.soPhieu || '')));
    setLoading(false);
  }, err => { console.error('Lỗi tải giao nhận công trường:', err); setLoading(false); }), []);
  return { ds, loading };
}
