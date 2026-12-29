/**
 * PHÂN RÃ ĐẦU MỤC WBS CÔNG TRƯỜNG THÀNH 3 NHÓM (collection scopeLines) — Scope thi công
 *
 * Mỗi đầu mục BOQ đã phân bổ cho Công trường được chia tiếp thành các dòng:
 *   - 'vat_tu'    Vật tư       → Đề nghị vật tư (công trường tự mua / chuyển Mua hàng xử lý)
 *   - 'nhan_cong' Nhân công    → Đề nghị nhân công (quy trình thầu phụ / đội nhóm: báo giá → duyệt → giao thầu → nghiệm thu, quyết toán)
 *   - 'gia_cong'  Đồ gia công  → Đề nghị gia công (công trường tự mua / chuyển Mua hàng xử lý, như vật tư)
 *   - 'giao_khoan' Giao khoán  → Đề nghị giao khoán (khoán gọn cho thầu phụ / đội nhóm — cùng quy trình thầu phụ như nhân công)
 * Đề nghị lập theo dòng (scopeLineId); một dòng có phiếu còn hiệu lực thì khoá, muốn lập lại phải xoá phiếu cũ.
 */
import { collection, deleteField, doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

export type NhomScope = 'vat_tu' | 'nhan_cong' | 'gia_cong' | 'giao_khoan';
export const NHOM_SCOPE: NhomScope[] = ['vat_tu', 'nhan_cong', 'gia_cong', 'giao_khoan'];
/** Nhóm đi theo quy trình thầu phụ / đội nhóm (subcontractRequests) */
export const laNhomThauPhu = (n?: string) => n === 'nhan_cong' || n === 'giao_khoan';
export const TEN_NHOM_SCOPE: Record<NhomScope, string> = { vat_tu: 'Vật tư', nhan_cong: 'Nhân công', gia_cong: 'Đồ gia công', giao_khoan: 'Giao khoán' };
/** Tiền tố mã dòng theo nhóm: <mã hạng mục>-VT01 / -NC01 / -GC01 */
export const TIEN_TO_NHOM: Record<NhomScope, string> = { vat_tu: 'VT', nhan_cong: 'NC', gia_cong: 'GC', giao_khoan: 'GK' };
export const MAU_NHOM_SCOPE: Record<NhomScope, string> = {
  vat_tu: 'bg-indigo-100 text-indigo-700', nhan_cong: 'bg-amber-100 text-amber-700', gia_cong: 'bg-violet-100 text-violet-700', giao_khoan: 'bg-sky-100 text-sky-700',
};

export interface DongScope {
  id: string;
  projectCode: string;
  /** Đầu mục cha (projectBOQ) */
  wbsId: string; wbsCode: string; maBOQ: string; congViec: string;
  nhom: NhomScope;
  /** Mã dòng: <maBOQ>-VT01 */
  ma: string;
  ten: string; dvt: string; khoiLuong: number;
  /** Vật tư: ghi chú / yêu cầu kỹ thuật · nhóm khác: quy cách, yêu cầu kỹ thuật */
  ghiChu?: string;
  /** Vật tư: quy cách theo Danh mục vật tư (kích thước, độ dày, bề mặt…) */
  quyCach?: string;
  /** Vật tư: mã trong Danh mục vật tư chung (nếu đã chọn) */
  materialCode?: string;
  /** Vật tư: Mã thương hiệu (mã màu / mã hàng của hãng) và Tên thương hiệu — đối chiếu tồn kho đúng thương hiệu */
  maThuongHieu?: string;
  tenThuongHieu?: string;
  stt?: number;
  /** Sinh từ cột Phân bổ của BOQ (id pb_<boq>_<nhóm>); tên / ĐVT / khối lượng theo BOQ */
  tuDongBOQ?: boolean;
  /** Đã sửa tên / ĐVT / khối lượng ở Scope thi công → thôi cập nhật theo BOQ */
  suaTay?: boolean;
  /** Gom thủ công: các dòng cùng mã nhóm được đặt hàng chung (cộng số lượng) dù tên / mã vật tư khác nhau */
  gopThuCong?: string; gopThuCongBoi?: string;
  createdBy?: string; createdByName?: string; createdAt?: any;
}

export function useScopeLines() {
  const [ds, setDs] = useState<DongScope[]>([]);
  useEffect(() => onSnapshot(collection(db, 'scopeLines'), s => setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) } as DongScope))
    .sort((a, b) => a.ma.localeCompare(b.ma, undefined, { numeric: true }))), () => setDs([])), []);
  return ds;
}

/** Mã dòng tiếp theo của một đầu mục trong nhóm (không dùng đếm — xoá dòng sẽ trùng mã) */
export function maDongTiep(maBOQ: string, nhom: NhomScope, daCo: DongScope[]): string {
  const tt = `${maBOQ}-${TIEN_TO_NHOM[nhom]}`;
  const max = daCo.reduce((m, x) => {
    if (!x.ma.startsWith(tt)) return m;
    const n = parseInt(x.ma.slice(tt.length), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `${tt}${String(max + 1).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/*  GOM MỤC TRÙNG ĐỂ ĐẶT HÀNG                                           */
/* ------------------------------------------------------------------ */
const chuanGop = (s?: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Khoá gom: cùng dự án, cùng nhóm, cùng vật tư (mã danh mục + thương hiệu, hoặc tên + quy cách khi chưa có mã), cùng ĐVT.
 * Các dòng phân rã cùng khoá ở nhiều mục WBS được gom thành một dòng đặt hàng (cộng số lượng); khi lưu phiếu tách lại
 * theo từng dòng (giữ scopeLineId / mục WBS để theo dõi trạng thái và ngân sách), các dòng cùng gopKey chung NCC, đơn giá.
 */
export const khoaGopDong = (l: Pick<DongScope, 'projectCode' | 'nhom' | 'materialCode' | 'tenThuongHieu' | 'maThuongHieu' | 'ten' | 'quyCach' | 'dvt' | 'gopThuCong'>) =>
  l.gopThuCong ? [l.projectCode, l.nhom, `tc:${l.gopThuCong}`].join('#') : [l.projectCode, l.nhom,
    l.materialCode ? `m:${l.materialCode.toUpperCase()}|${chuanGop(l.tenThuongHieu)}|${chuanGop(l.maThuongHieu)}` : `t:${chuanGop(l.ten)}|${chuanGop(l.quyCach)}`,
    chuanGop(l.dvt)].join('#');

/** Gom các dòng theo khoá (giữ thứ tự xuất hiện) */
export function gomDongTrung<T extends DongScope>(ds: T[]): T[][] {
  const m = new Map<string, T[]>();
  ds.forEach(l => { const k = khoaGopDong(l); m.set(k, [...(m.get(k) || []), l]); });
  return [...m.values()];
}

/** Chia khối lượng đã gộp về từng dòng theo tỉ lệ khối lượng gốc (dòng cuối nhận phần dư làm tròn) */
export function chiaTheoTiLe(tong: number, goc: number[]): number[] {
  const t = goc.reduce((a, b) => a + (Number(b) || 0), 0);
  let con = Math.round((Number(tong) || 0) * 1000) / 1000;
  return goc.map((g, k) => {
    if (k === goc.length - 1) return Math.round(con * 1000) / 1000;
    const v = t > 0 ? Math.round(((Number(tong) || 0) * (Number(g) || 0) / t) * 1000) / 1000 : 0;
    con -= v;
    return v;
  });
}

/** ĐVT chuẩn hoá để kiểm tra trước khi gom thủ công (khác ĐVT thì không cộng số lượng được) */
export const dvtChuan = (s?: string) => chuanGop(s);

/**
 * Gom thủ công các nhóm dòng (cùng dự án, cùng nhóm, cùng ĐVT) thành một nhóm đặt hàng chung.
 * Nếu trong các nhóm đã có nhóm gom thủ công thì nhập vào nhóm đó. Trả lỗi (chuỗi) nếu không gom được.
 */
export async function gomThuCong(cacNhom: DongScope[][], nguoi: string, tatCa: DongScope[] = []): Promise<string | null> {
  let ds = cacNhom.flat();
  if (cacNhom.length < 2) return 'Chọn ít nhất 2 mục khác nhau để gom.';
  if (new Set(ds.map(l => l.projectCode)).size > 1) return 'Chỉ gom các mục trong cùng một dự án.';
  if (new Set(ds.map(l => l.nhom)).size > 1) return 'Chỉ gom các mục cùng nhóm (Vật tư với Vật tư, Nhân công với Nhân công…).';
  if (new Set(ds.map(l => dvtChuan(l.dvt))).size > 1) return `Các mục khác ĐVT (${[...new Set(ds.map(l => l.dvt || '—'))].join(', ')}) — không cộng số lượng được.`;
  const id = ds.find(l => l.gopThuCong)?.gopThuCong || `tc_${Date.now().toString(36)}`;
  // Nhóm gom thủ công khác bị nhập vào: mọi dòng của nhóm đó (kể cả đang ẩn theo bộ lọc) chuyển sang mã chung
  const cu = new Set(ds.map(l => l.gopThuCong).filter(Boolean));
  const daCo = new Set(ds.map(l => l.id));
  ds = [...ds, ...tatCa.filter(l => l.gopThuCong && cu.has(l.gopThuCong) && !daCo.has(l.id))];
  const b = writeBatch(db);
  ds.forEach(l => b.update(doc(db, 'scopeLines', l.id), { gopThuCong: id, gopThuCongBoi: nguoi, gopThuCongLuc: serverTimestamp() }));
  await b.commit();
  return null;
}

/** Tách nhóm gom thủ công: các dòng trở về gom tự động theo vật tư trùng */
export async function tachGomThuCong(ds: DongScope[]) {
  const b = writeBatch(db);
  ds.filter(l => l.gopThuCong).forEach(l => b.update(doc(db, 'scopeLines', l.id), { gopThuCong: deleteField(), gopThuCongBoi: deleteField(), gopThuCongLuc: deleteField() }));
  await b.commit();
}
