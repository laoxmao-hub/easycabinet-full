/**
 * BỘ LỌC VẬT TƯ DÙNG CHUNG — lấy đúng bộ lọc của Danh Mục Vật Tư trung tâm làm gốc:
 *   Tìm theo mã / tên / quy cách / bề mặt / thương hiệu / nhóm  +  Nhóm  +  Phân nhóm  +  Loại kho  +  Thương hiệu.
 * Mọi ô chọn vật tư trong app (Chọn vật tư, Ô tra cứu vật tư, Đề nghị vật tư xưởng, Kho…) dùng chung
 * logic này để danh sách xổ ra giống hệt màn Danh Mục Vật Tư.
 *
 * Tối ưu tốc độ gõ: chữ của từng vật tư được tách từ + chuẩn hoá một lần rồi lưu đệm (WeakMap),
 * và điểm tìm kiếm được tính một lần cho mỗi vật tư (không tính lại trong hàm sắp xếp).
 */
import { normalizeSearchText } from './formatters';
import { maVatTuHienThi, phienBanQuyDoiMaVatTu } from './maVatTuHienThi';
import { loaiKhoCua } from './loaiKho';

export interface BoLocVatTu {
  tim: string;
  nhom: string;
  phanNhom: string;
  loai: string;
  hang: string;
}

export const BO_LOC_VAT_TU_RONG: BoLocVatTu = { tim: '', nhom: '', phanNhom: '', loai: '', hang: '' };

export interface VatTuLoc {
  id?: string;
  code?: string;
  name?: string;
  maMoi?: string;
  maCu?: string;
  tenLoai?: string;
  specification?: string;
  quyCach?: string;
  beMat?: string;
  brand?: string;
  maThuongHieu?: string;
  category?: string;
  phanNhom?: string;
  loaiKho?: string;
  currentStock?: number;
  unit?: string;
}

/** Một từ gõ khớp một từ trong dữ liệu: khớp phần đầu từ; số phải khớp trọn số */
function khopTu(q: string, w: string): boolean {
  if (!w.startsWith(q)) return false;
  return !(/[0-9]$/.test(q) && /[0-9]/.test(w.charAt(q.length)));
}

interface ChiMucVatTu {
  /** Tất cả từ đã chuẩn hoá (kèm từ ghép tách số/chữ) */
  dsTu: string[];
  tapTu: Set<string>;
  /** Từng trường đã tách từ — để chấm điểm cụm từ liền nhau */
  chuoiTu: string[][];
}

const demChiMuc = new WeakMap<object, ChiMucVatTu & { phienBan: number }>();

function chiMucCua(v: VatTuLoc): ChiMucVatTu {
  const phienBan = phienBanQuyDoiMaVatTu();
  const daCo = demChiMuc.get(v as any);
  if (daCo && daCo.phienBan === phienBan) return daCo;
  const truong = [
    v.code, maVatTuHienThi(v.code), v.maMoi, v.maCu, v.name, v.tenLoai,
    v.quyCach, v.beMat, v.brand, v.maThuongHieu, v.category, v.phanNhom, v.specification,
  ];
  const tapTu = new Set<string>();
  const chuoiTu: string[][] = [];
  for (const t of truong) {
    if (t === undefined || t === null || String(t).trim() === '') continue;
    const goc = normalizeSearchText(String(t)).split(/[^a-z0-9]+/).filter(Boolean);
    if (!goc.length) continue;
    chuoiTu.push(goc);
    goc.forEach(w => {
      tapTu.add(w);
      (w.match(/[a-z]+|[0-9]+/g) || []).forEach(x => tapTu.add(x));
    });
  }
  const chiMuc = { dsTu: [...tapTu], tapTu, chuoiTu, phienBan };
  demChiMuc.set(v as any, chiMuc);
  return chiMuc;
}

/** Điểm tìm kiếm của một vật tư — đúng các trường và cách tính của màn Danh Mục Vật Tư */
export function diemVatTu(v: VatTuLoc, tu: string): number {
  const q = normalizeSearchText(String(tu || '').trim()).split(/[^a-z0-9]+/).filter(Boolean);
  if (!q.length) return 0;
  const c = chiMucCua(v);
  let diem = 0;
  for (const t of q) {
    let khop = false;
    for (const w of c.dsTu) { if (khopTu(t, w)) { khop = true; break; } }
    if (!khop) return -1;
    if (c.tapTu.has(t)) diem += 10;
  }
  if (q.length > 1) {
    let caCum = false;
    const capLien = new Array(q.length - 1).fill(false);
    for (const w of c.chuoiTu) {
      if (!caCum) {
        for (let i = 0; i < w.length; i++) {
          let ok = true;
          for (let j = 0; j < q.length; j++) {
            if (w[i + j] === undefined || !khopTu(q[j], w[i + j])) { ok = false; break; }
          }
          if (ok) { caCum = true; break; }
        }
      }
      for (let k = 0; k < q.length - 1; k++) {
        if (capLien[k]) continue;
        for (let i = 0; i < w.length - 1; i++) {
          if (khopTu(q[k], w[i]) && khopTu(q[k + 1], w[i + 1])) { capLien[k] = true; break; }
        }
      }
    }
    if (caCum) diem += 100;
    diem += 30 * capLien.filter(Boolean).length;
  }
  return diem;
}

export const dsNhomVatTu = (ds: VatTuLoc[]): string[] =>
  [...new Set(ds.map(v => String(v.category || '').trim()).filter(Boolean))].sort();

export const dsPhanNhomVatTu = (ds: VatTuLoc[], nhom: string): string[] =>
  [...new Set(ds.filter(v => !nhom || v.category === nhom)
    .map(v => String(v.phanNhom || '').trim()).filter(Boolean))].sort();

export const dsHangVatTu = (ds: VatTuLoc[]): string[] =>
  [...new Set(ds.map(v => String(v.brand || '').trim()).filter(Boolean))].sort();

/** Lọc + xếp hạng vật tư theo bộ lọc chung (giống hệt màn Danh Mục Vật Tư) */
export function locVatTuTheoBoLoc<T extends VatTuLoc>(ds: T[], b: BoLocVatTu): T[] {
  const tu = String(b.tim || '').trim().toLowerCase();
  const ra: Array<{ v: T; diem: number }> = [];
  for (const v of ds) {
    if (b.nhom && v.category !== b.nhom) continue;
    if (b.phanNhom && v.phanNhom !== b.phanNhom) continue;
    if (b.hang && v.brand !== b.hang) continue;
    if (b.loai && (b.loai === 'chua' ? !!loaiKhoCua(v) : loaiKhoCua(v) !== b.loai)) continue;
    const diem = tu ? diemVatTu(v, tu) : 0;
    if (diem < 0) continue;
    ra.push({ v, diem });
  }
  if (tu) ra.sort((a, c) => c.diem - a.diem);
  return ra.map(x => x.v);
}
