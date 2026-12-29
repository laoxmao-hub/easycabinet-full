/**
 * ĐỐI CHIẾU TỒN KHO THEO THƯƠNG HIỆU
 *
 * Một mã vật tư chung (VD VCN-MDF-12-MEL-1M) có thể nhiều màu / mã hàng của nhiều hãng. Dòng vật tư công trường
 * ghi thêm Mã thương hiệu (mã màu, mã hàng của hãng — VD 250SH) và Tên thương hiệu (VD Mộc Phát); tồn kho chỉ
 * được tính khi vật tư trong kho đúng cả hai thông tin đó.
 *
 * Cách tìm: vật tư cùng mã, hoặc cùng tên + quy cách với mã đã chọn (biến thể thương hiệu được khai báo thành
 * mã riêng trong Danh mục vật tư), và khớp Mã / Tên thương hiệu của dòng. Dòng không ghi thương hiệu thì so theo mã.
 */
const chuan = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
  .replace(/\s+/g, ' ').trim().toLowerCase();
const bang = (a: any, b: any) => chuan(a) === chuan(b);

export interface VatTuKho {
  code: string; name?: string; quyCach?: string; brand?: string; maThuongHieu?: string; currentStock?: number;
}
export interface DongCanDoiChieu {
  materialCode?: string; maThuongHieu?: string;
  /** Tên thương hiệu (ĐNVT: brand · phân rã: tenThuongHieu) */
  brand?: string; tenThuongHieu?: string;
}

export type KetQuaTon = {
  /** Vật tư trong kho khớp (mã sẽ xuất kho) */
  vt?: VatTuKho;
  ton: number;
  trangThai: 'khop' | 'khac_thuong_hieu' | 'khong_co';
  /** Kho đang có thương hiệu nào (khi khác thương hiệu) */
  khoCo?: string;
};

export const nhanThuongHieu = (ma?: string, ten?: string) => [ma, ten].map(x => String(x ?? '').trim()).filter(Boolean).join(' · ');

export function timTonKho<T extends VatTuKho>(ds: T[], dong: DongCanDoiChieu): KetQuaTon & { vt?: T } {
  const ma = String(dong.materialCode || '').toUpperCase();
  if (!ma) return { ton: 0, trangThai: 'khong_co' };
  const goc = ds.find(v => String(v.code).toUpperCase() === ma);
  const maTH = String(dong.maThuongHieu || '').trim();
  const tenTH = String(dong.tenThuongHieu ?? dong.brand ?? '').trim();
  if (!maTH && !tenTH) return goc ? { vt: goc, ton: Number(goc.currentStock) || 0, trangThai: 'khop' } : { ton: 0, trangThai: 'khong_co' };
  const khop = (v: T) => (!maTH || bang(v.maThuongHieu, maTH)) && (!tenTH || bang(v.brand, tenTH));
  const ungVien = ds.filter(v => khop(v) && (String(v.code).toUpperCase() === ma || (!!goc && bang(v.name, goc.name) && bang(v.quyCach, goc.quyCach))));
  if (ungVien.length) {
    const tot = [...ungVien].sort((a, b) => (Number(b.currentStock) || 0) - (Number(a.currentStock) || 0)
      || (String(b.code).toUpperCase() === ma ? 1 : 0) - (String(a.code).toUpperCase() === ma ? 1 : 0))[0];
    return { vt: tot, ton: Number(tot.currentStock) || 0, trangThai: 'khop' };
  }
  return goc
    ? { ton: 0, trangThai: 'khac_thuong_hieu', khoCo: nhanThuongHieu(goc.maThuongHieu, goc.brand) || 'chưa ghi thương hiệu' }
    : { ton: 0, trangThai: 'khong_co' };
}

/**
 * Chuỗi thương hiệu đầy đủ của một dòng (Mã · Tên) để hiển thị, xuất Excel, gửi NCC.
 * Dòng chưa ghi thì lấy theo vật tư trong danh mục.
 */
export function thuongHieuDong(i: { maThuongHieu?: string; brand?: string } | null | undefined, mat?: { maThuongHieu?: string; brand?: string } | null): string {
  const ma = String(i?.maThuongHieu || '').trim();
  const ten = String(i?.brand || '').trim();
  // brand cũ có thể đã là chuỗi gộp "Mã · Tên" — giữ nguyên
  if (ma || ten) return ten.includes(' · ') && !ma ? ten : nhanThuongHieu(ma, ten);
  return nhanThuongHieu(mat?.maThuongHieu, mat?.brand);
}

/** Khoá gộp dòng vật tư theo mã + thương hiệu (cùng mã khác thương hiệu là hai dòng) */
export const khoaVatTu = (ma: string, thuongHieu?: string) => `${String(ma || '').toUpperCase()}|${chuan(thuongHieu)}`;

/** Tách chuỗi thương hiệu gộp "Mã · Tên" (đi theo ĐNMH, đơn đặt hàng) thành mã và tên */
export function tachThuongHieu(chuoi?: string): { maThuongHieu: string; brand: string } {
  const s = String(chuoi ?? '').trim();
  if (!s || s === '—') return { maThuongHieu: '', brand: '' };
  const p = s.split(' · ').map(x => x.trim()).filter(Boolean);
  return p.length >= 2 ? { maThuongHieu: p[0], brand: p.slice(1).join(' · ') } : { maThuongHieu: '', brand: p[0] || '' };
}

/** Vật tư trong kho có đúng thương hiệu của chuỗi gộp (so cả dạng "Mã · Tên", chỉ tên hoặc chỉ mã) */
export function khopChuoiThuongHieu(v: { maThuongHieu?: string; brand?: string }, chuoi?: string): boolean {
  const s = chuan(chuoi);
  if (!s || s === '—') return true;
  const t = tachThuongHieu(chuoi);
  if (t.maThuongHieu) return bang(v.maThuongHieu, t.maThuongHieu) && (!t.brand || bang(v.brand, t.brand));
  return bang(v.brand, t.brand) || bang(v.maThuongHieu, t.brand) || chuan(nhanThuongHieu(v.maThuongHieu, v.brand)) === s;
}

/** Vật tư cùng loại (cùng mã, hoặc cùng tên + quy cách với mã gốc) có đúng thương hiệu */
export function timBienThe<T extends VatTuKho>(ds: T[], goc: T | undefined, ma: string, chuoi?: string): T | undefined {
  const MA = String(ma || '').toUpperCase();
  return ds.find(v => String(v.code).toUpperCase() === MA && khopChuoiThuongHieu(v, chuoi))
    || (goc ? ds.find(v => bang(v.name, goc.name) && bang(v.quyCach, goc.quyCach) && khopChuoiThuongHieu(v, chuoi)) : undefined);
}

/** Mã biến thể thương hiệu mới: <mã gốc>-<mã thương hiệu hoặc tên rút gọn>, không trùng mã đã có */
export function maBienThe(ma: string, th: { maThuongHieu?: string; brand?: string }, daCo: Set<string>): string {
  const goc = String(th.maThuongHieu || th.brand || 'TH').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'D')
    .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'TH';
  let ra = `${String(ma).toUpperCase()}-${goc}`;
  let n = 2;
  while (daCo.has(ra)) ra = `${String(ma).toUpperCase()}-${goc}${n++}`;
  return ra;
}

/** Mã / Tên thương hiệu của dòng — luôn hiển thị hai cột riêng. Dòng chỉ lưu chuỗi gộp "Mã · Tên" (ĐNMH, PO…) thì tách ra */
export function haiCotThuongHieu(d: { maThuongHieu?: string; brand?: string } | null | undefined): { ma: string; ten: string } {
  const ma = String(d?.maThuongHieu || '').trim();
  const brand = String(d?.brand || '').trim();
  if (ma) return { ma, ten: brand.startsWith(`${ma} · `) ? brand.slice(ma.length + 3) : brand };
  const t = tachThuongHieu(brand);
  return { ma: t.maThuongHieu, ten: t.brand };
}

/**
 * Mã gốc chưa có tồn và thương hiệu đang ghi không mâu thuẫn (trường trống hoặc trùng) với Mã / Tên thương hiệu mới
 * → bổ sung thương hiệu cho chính mã gốc thay vì tạo mã biến thể.
 */
export function boSungDuocChoGoc(goc: VatTuKho, maTH?: string, tenTH?: string): boolean {
  if (Number(goc.currentStock) > 0) return false;
  const hop = (cu: any, moi: any) => !String(cu ?? '').trim() || !String(moi ?? '').trim() || bang(cu, moi);
  return hop(goc.maThuongHieu, maTH) && hop(goc.brand, tenTH);
}
