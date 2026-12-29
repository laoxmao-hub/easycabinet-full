/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NGHIỆP VỤ ĐỐI CHIẾU KHO — tab Kho Hàng › Kiểm kê › Đối chiếu.
 *
 * Luồng làm việc:
 *   1. Thủ kho lọc danh sách vật tư theo NHÓM và TÊN/MÃ.
 *   2. Xuất Excel đúng danh sách sau khi lọc (kèm cột trống "Tồn kiểm thực tế").
 *   3. Kiểm thực tế tại kho rồi điền cột "Tồn kiểm thực tế" vào file.
 *   4. Nhập lại file → hệ thống đối chiếu chênh lệch từng dòng (khớp / thừa / thiếu /
 *      không tìm thấy) để rà soát TRƯỚC khi ghi.
 *   5. Xác nhận mới ghi tồn kho + sinh lịch sử biến động (STOCK_TAKE).
 *
 * Toàn bộ phép tính nằm ở đây (thuần, không phụ thuộc React/Firestore) để test được
 * và để màn hình chỉ còn phần hiển thị.
 */
import { khopTuKhoa, normalizeSearchText, round1 } from './formatters';
import { maHienThiCuaVatTu } from './maVatTuHienThi';
import { tenVatTuCoPipe } from './tenVatTu';
import { nhomVatTuTheoMa } from './quyCachMaVatTu';

/** Vật tư tối thiểu cần cho việc đối chiếu (Material trong InventoryScreen thoả interface này). */
export interface VatTuDoiChieu {
  id?: string;
  code: string;
  name: string;
  unit: string;
  category: string;
  /** Mã nhóm vật tư (VD: VAN, PK) — hiển thị kèm tên nhóm */
  maNhom?: string;
  currentStock: number;
  nguonKho?: string;
  /** Mã thương hiệu (mã màu / mã hàng của hãng) và Tên thương hiệu */
  maThuongHieu?: string;
  brand?: string;
  /** Mã mới ghi trên bản ghi + mã cũ (MAT-xxxxx) — chỉ để đối chiếu, không hiển thị chính */
  maMoi?: string;
  maCu?: string;
  /** Quy cách / bề mặt — dùng ghép tên hiển thị giống Vật tư trung tâm */
  quyCach?: string;
  beMat?: string;
}

/** Kết quả đối chiếu 1 dòng vật tư. */
export type TrangThaiDoiChieu =
  | 'khớp'
  | 'thừa'
  | 'thiếu'
  | 'không tìm thấy'
  | 'bỏ qua';

export interface DongDoiChieu {
  materialId?: string;
  code: string;
  name: string;
  unit: string;
  category: string;
  nguonKho?: string;
  /** Tồn trên hệ thống. */
  stockBefore: number;
  /** Tồn kiểm thực tế đọc từ file Excel. */
  stockAfter: number;
  /** stockAfter - stockBefore (đã làm tròn 1 số thập phân). */
  diff: number;
  /** Ghi chú lấy từ file (nếu có). */
  note: string;
  trangThai: TrangThaiDoiChieu;
  /** Số dòng trong file Excel (đã tính cả dòng tiêu đề). */
  dongExcel: number;
}

/** 1 dòng đọc từ file Excel người dùng gửi lên. */
export interface DongExcelDoiChieu {
  ma: string;
  ten: string;
  tonKiem: number;
  note: string;
  dong: number;
}

export interface TongHopDoiChieu {
  soDongExcel: number;
  khop: number;
  thua: number;
  thieu: number;
  khongThay: number;
  boQua: number;
  tongThua: number;
  tongThieu: number;
  /** Số dòng cần điều chỉnh tồn (thừa + thiếu). */
  soThayDoi: number;
}

export interface KetQuaDoiChieu {
  rows: DongDoiChieu[];
  tongHop: TongHopDoiChieu;
}

/** Tên cột file Excel đối chiếu — export và import dùng CHUNG bộ nhãn này. */
export const COT_DOI_CHIEU = {
  stt: 'STT',
  ma: 'Mã vật tư',
  ten: 'Tên vật tư',
  nhom: 'Nhóm vật tư',
  dvt: 'ĐVT',
  tonMayTinh: 'Tồn máy tính',
  tonKiem: 'Tồn kiểm thực tế',
  ghiChu: 'Ghi chú',
} as const;

const ALIAS_MA = ['Mã vật tư', 'Mã VT', 'Mã hàng', 'Mã', 'Code'];
const ALIAS_TEN = ['Tên vật tư', 'Tên VT', 'Tên hàng', 'Tên', 'Name'];
const ALIAS_TON_KIEM = [
  'Tồn kiểm thực tế',
  'Tồn thực tế',
  'Số lượng kiểm',
  'Số lượng thực tế',
  'Tồn kiểm',
  'ActualStock',
];
const ALIAS_GHI_CHU = ['Ghi chú', 'Giải trình', 'Lý do', 'Note'];

/** Số thứ tự cột khi xuất Excel (dùng cho worksheet['!cols']). */
export const DO_RONG_COT_DOI_CHIEU = [
  { wch: 6 }, { wch: 26 }, { wch: 56 }, { wch: 30 }, { wch: 8 }, { wch: 14 }, { wch: 18 }, { wch: 34 },
];

/**
 * Lọc danh sách vật tư theo nhóm + từ khoá tên/mã (tìm không dấu) và sắp xếp A→Z
 * theo tên rồi theo mã — đúng thứ tự bảng "Vật tư trung tâm".
 */
export function locVatTuDoiChieu<T extends VatTuDoiChieu>(
  mats: T[],
  { nhom, tuKhoa }: { nhom?: string; tuKhoa?: string },
): T[] {
  const term = normalizeSearchText(tuKhoa);
  const nhomLoc = (nhom || '').trim();
  return mats
    .filter((m) => {
      const dungNhom = !nhomLoc || (m.category || '').trim() === nhomLoc;
      if (!dungNhom) return false;
      if (!term) return true;
      return khopTuKhoa([m.name, m.code, m.maThuongHieu, m.brand, (m as any).quyCach], term);
    })
    .sort((a, b) => {
      const ten = a.name.localeCompare(b.name, 'vi', { sensitivity: 'base' });
      if (ten !== 0) return ten;
      return a.code.localeCompare(b.code);
    });
}

/**
 * Làm sạch tên vật tư: bỏ các đoạn "Không áp dụng" / "Phổ thông" (chúng không giúp
 * phân biệt vật tư), VD "BN Keo xịt bọc nệm | Bình xịt 500 ml | Không áp dụng"
 * → "BN Keo xịt bọc nệm | Bình xịt 500 ml".
 */
export function lamSachTenVatTu(ten: string | null | undefined): string {
  let s = String(ten ?? '').trim();
  if (!s) return '';
  const cum = '(?:không\\s+áp\\s+dụng|phổ\\s+thông)';
  s = s.replace(new RegExp(`\\s*[|–—\\-/,;:]\\s*${cum}(?=\\s*(?:[|–—\\-/,;:]|$))`, 'gi'), '');
  s = s.replace(new RegExp(`^\\s*${cum}\\s*[|–—\\-/,;:]\\s*`, 'gi'), '');
  s = s.replace(new RegExp(`^\\s*${cum}\\s*$`, 'gi'), '');
  s = s.replace(/\s*\|(?:\s*\|)+\s*/g, ' | ');
  s = s.replace(/^\s*\|\s*/, '').replace(/\s*\|\s*$/, '');
  s = s.replace(/\s{2,}/g, ' ').replace(/\s+([|–—])\s*/g, ' $1 ').trim();
  return s;
}

/** Mã nhóm chuẩn của vật tư: ưu tiên chữ đầu TÊN vật tư (VD: "VCN MDF 18mm…" → VCN),
 *  sau đó tiền tố MÃ vật tư, cuối cùng mã nhóm đang lưu. Không nhận thì trả ''. */
export function maNhomChuanCuaVatTu(m: { maNhom?: string; category?: string; code?: string; name?: string } | null | undefined): string {
  const word = (String(m?.name || '').trim().split(/\s+/)[0] || '').toUpperCase();
  if (nhomVatTuTheoMa(word)) return word;
  const pre = (String(m?.code || '').trim().toUpperCase().match(/^[A-Z]+/) || [''])[0];
  if (nhomVatTuTheoMa(pre)) return pre;
  return String(m?.maNhom || '').trim().toUpperCase();
}

/** Nhãn nhóm vật tư hiển thị / xuất Excel: "MÃ NHÓM · Tên nhóm" theo tên vật tư. */
export function nhanNhomVatTu(m: { maNhom?: string; category?: string; code?: string; name?: string } | null | undefined): string {
  const ma = maNhomChuanCuaVatTu(m);
  const tenChuan = ma ? nhomVatTuTheoMa(ma)?.ten : '';
  const ten = tenChuan || String(m?.category || '').trim();
  if (!ma) return ten;
  if (!ten) return ma;
  if (ten.toUpperCase().startsWith(ma.toUpperCase())) return ten;
  return `${ma} · ${ten}`;
}

/**
 * Dựng mảng dòng để ghi ra Excel (cột "Tồn kiểm thực tế" để trống cho thủ kho điền).
 * Thông tin từng dòng khớp đúng bảng "Vật tư trung tâm" trên app: cùng mã hiển thị,
 * tên vật tư (tenVatTuCoPipe), nhóm vật tư đang lưu (m.category), ĐVT, tồn máy tính.
 */
export function taoDongXuatDoiChieu<T extends VatTuDoiChieu>(
  mats: T[],
): Record<string, string | number>[] {
  return mats.map((m, i) => ({
    [COT_DOI_CHIEU.stt]: i + 1,
    [COT_DOI_CHIEU.ma]: maHienThiCuaVatTu(m) || m.code || '',
    [COT_DOI_CHIEU.ten]: tenVatTuCoPipe(m) || '',
    [COT_DOI_CHIEU.nhom]: String(m.category ?? '').trim() || '—',
    [COT_DOI_CHIEU.dvt]: m.unit || '',
    [COT_DOI_CHIEU.tonMayTinh]: round1(m.currentStock),
    [COT_DOI_CHIEU.tonKiem]: '',
    [COT_DOI_CHIEU.ghiChu]: '',
  }));
}

/** Đọc số từ ô Excel: chấp nhận number, "1.5", "1,5", " 12 ". */
function soTuO(val: any): number {
  if (typeof val === 'number') return val;
  const s = String(val ?? '').trim();
  if (!s) return NaN;
  const cleaned = /\d,\d/.test(s)
    ? s.replace(/\./g, '').replace(',', '.')
    : s.replace(/\s+/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

/** Tìm key thật trong file theo danh sách nhãn có thể có (khớp không dấu, không phân biệt hoa thường). */
function timCot(keys: string[], aliases: string[]): string | undefined {
  const theoChuan = new Map<string, string>();
  keys.forEach((k) => theoChuan.set(normalizeSearchText(k), k));
  for (const a of aliases) {
    const hit = theoChuan.get(normalizeSearchText(a));
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Đọc file Excel đối chiếu (mảng object của `XLSX.utils.sheet_to_json`).
 * Ném lỗi rõ ràng khi file không đúng mẫu để người dùng biết phải xuất lại file.
 */
export function docDongDoiChieuTuExcel(rawRows: any[]): DongExcelDoiChieu[] {
  const rows = (rawRows || []).filter((r) => r && typeof r === 'object');
  if (rows.length === 0) {
    throw new Error('Tệp Excel không có dòng dữ liệu nào!');
  }

  // Gộp key của vài dòng đầu: `sheet_to_json` bỏ key của ô trống nên key có thể lệch nhau.
  const keys = Array.from(
    new Set(rows.slice(0, 20).flatMap((r) => Object.keys(r))),
  );
  const kMa = timCot(keys, ALIAS_MA);
  const kTen = timCot(keys, ALIAS_TEN);
  const kTon = timCot(keys, ALIAS_TON_KIEM);
  const kGhiChu = timCot(keys, ALIAS_GHI_CHU);

  if (!kMa && !kTen) {
    throw new Error(
      `Tệp Excel thiếu cột "${COT_DOI_CHIEU.ma}" / "${COT_DOI_CHIEU.ten}" — hãy dùng file xuất từ nút "Xuất Excel đối chiếu".`,
    );
  }
  if (!kTon) {
    throw new Error(
      `Tệp Excel thiếu cột "${COT_DOI_CHIEU.tonKiem}" — hãy dùng file xuất từ nút "Xuất Excel đối chiếu" rồi điền tồn kiểm thực tế.`,
    );
  }

  const out: DongExcelDoiChieu[] = [];
  rows.forEach((r, i) => {
    const ma = kMa ? String(r[kMa] ?? '').trim() : '';
    const ten = kTen ? String(r[kTen] ?? '').trim() : '';
    if (!ma && !ten) return; // dòng trống
    out.push({
      ma,
      ten,
      tonKiem: soTuO(r[kTon]),
      note: kGhiChu ? String(r[kGhiChu] ?? '').trim() : '',
      dong: i + 2, // +1 dòng tiêu đề, +1 vì Excel đếm từ 1
    });
  });

  if (out.length === 0) {
    throw new Error('Tệp Excel không có dòng vật tư hợp lệ nào để đối chiếu!');
  }
  return out;
}

/** Tìm vật tư theo mã (ưu tiên) rồi tới tên — so khớp không dấu, không phân biệt hoa thường. */
export function timVatTuTheoDong<T extends VatTuDoiChieu>(
  mats: T[],
  dong: { ma?: string; ten?: string },
): T | undefined {
  const ma = normalizeSearchText(dong.ma);
  const ten = normalizeSearchText(dong.ten);
  if (ma) {
    // File xuất ra mã MỚI → khớp cả mã gốc, maMoi, maCu và mã hiển thị
    const hit = mats.find((m) => {
      const maCu = Array.isArray(m.maCu) ? m.maCu : String(m.maCu || '').split(/[,;\n]+/);
      return [m.code, m.maMoi, ...maCu, maHienThiCuaVatTu(m)].some((x) => x && normalizeSearchText(x) === ma);
    });
    if (hit) return hit;
  }
  if (ten) {
    const hit = mats.find((m) =>
      normalizeSearchText(m.name) === ten || normalizeSearchText(tenVatTuCoPipe(m)) === ten,
    );
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Đối chiếu tồn máy tính với tồn kiểm trong file → bảng chênh lệch + tổng hợp.
 * Dòng trùng vật tư (cùng mã xuất hiện 2 lần) bị đánh dấu "bỏ qua" để không ghi tồn 2 lần.
 */
export function tinhDoiChieu<T extends VatTuDoiChieu>(
  mats: T[],
  rowsExcel: DongExcelDoiChieu[],
): KetQuaDoiChieu {
  const rows: DongDoiChieu[] = [];
  const daGap = new Set<string>();

  for (const dx of rowsExcel) {
    const mat = timVatTuTheoDong(mats, dx);

    if (!Number.isFinite(dx.tonKiem)) {
      rows.push({
        code: dx.ma, name: dx.ten || lamSachTenVatTu(mat?.name), unit: mat?.unit || '',
        category: mat?.category || '', stockBefore: round1(mat?.currentStock || 0),
        stockAfter: 0, diff: 0,
        note: dx.note || 'Chưa điền tồn kiểm thực tế',
        trangThai: 'bỏ qua', dongExcel: dx.dong, materialId: mat?.id, nguonKho: mat?.nguonKho,
      });
      continue;
    }

    if (!mat) {
      rows.push({
        code: dx.ma, name: dx.ten, unit: '', category: '',
        stockBefore: 0, stockAfter: round1(dx.tonKiem), diff: 0,
        note: dx.note || 'Không có trong danh mục vật tư của kho',
        trangThai: 'không tìm thấy', dongExcel: dx.dong,
      });
      continue;
    }

    const maHienThi = maHienThiCuaVatTu(mat) || mat.code;
    const khoa = String(mat.id || mat.code);
    if (daGap.has(khoa)) {
      rows.push({
        code: maHienThi, name: tenVatTuCoPipe(mat), unit: mat.unit, category: mat.category,
        stockBefore: round1(mat.currentStock), stockAfter: round1(dx.tonKiem), diff: 0,
        note: dx.note || 'Trùng vật tư — đã lấy dòng đầu tiên',
        trangThai: 'bỏ qua', dongExcel: dx.dong, materialId: mat.id, nguonKho: mat.nguonKho,
      });
      continue;
    }
    daGap.add(khoa);

    const stockBefore = round1(mat.currentStock);
    const stockAfter = round1(dx.tonKiem);
    const diff = round1(stockAfter - stockBefore);
    rows.push({
      materialId: mat.id,
      code: maHienThi,
      name: tenVatTuCoPipe(mat),
      unit: mat.unit,
      category: mat.category,
      nguonKho: mat.nguonKho,
      stockBefore,
      stockAfter,
      diff,
      note: dx.note,
      trangThai: diff === 0 ? 'khớp' : diff > 0 ? 'thừa' : 'thiếu',
      dongExcel: dx.dong,
    });
  }

  return { rows, tongHop: tongHopDoiChieu(rows, rowsExcel.length) };
}

/** Tổng hợp số liệu của bảng đối chiếu. */
export function tongHopDoiChieu(
  rows: DongDoiChieu[],
  soDongExcel = rows.length,
): TongHopDoiChieu {
  const dem = (tt: TrangThaiDoiChieu) => rows.filter((r) => r.trangThai === tt).length;
  const tongTheo = (tt: TrangThaiDoiChieu) =>
    round1(
      rows
        .filter((r) => r.trangThai === tt)
        .reduce((s, r) => s + Math.abs(r.diff), 0),
    );
  return {
    soDongExcel,
    khop: dem('khớp'),
    thua: dem('thừa'),
    thieu: dem('thiếu'),
    khongThay: dem('không tìm thấy'),
    boQua: dem('bỏ qua'),
    tongThua: tongTheo('thừa'),
    tongThieu: tongTheo('thiếu'),
    soThayDoi: dem('thừa') + dem('thiếu'),
  };
}

/** Các dòng thực sự cần điều chỉnh tồn (chỉ thừa/thiếu, đã khớp được vật tư). */
export function dongCanDieuChinh(kq: KetQuaDoiChieu | null): DongDoiChieu[] {
  if (!kq) return [];
  return kq.rows.filter(
    (r) => (r.trangThai === 'thừa' || r.trangThai === 'thiếu') && r.diff !== 0 && !!r.materialId,
  );
}

/**
 * Nội dung ghi vào lịch sử biến động: gộp ghi chú chung của phiên đối chiếu,
 * ghi chú riêng từng dòng và tên file nguồn.
 */
export function ghiChuBienDong(
  ghiChuChung: string,
  ghiChuDong: string,
  tenFile: string,
): string {
  const phan: string[] = [];
  if (tenFile) phan.push(`File: ${tenFile}`);
  if (ghiChuDong) phan.push(ghiChuDong);
  if (ghiChuChung) phan.push(ghiChuChung);
  return phan.join(' — ') || 'Không có';
}

/** Sắp xếp bảng đối chiếu: dòng lệch lên trước để thủ kho rà soát nhanh. */
export function sapXepBangDoiChieu(rows: DongDoiChieu[]): DongDoiChieu[] {
  const hang: Record<TrangThaiDoiChieu, number> = {
    'thừa': 0, 'thiếu': 0, 'không tìm thấy': 1, 'bỏ qua': 2, 'khớp': 3,
  };
  return [...rows].sort((a, b) => {
    const h = hang[a.trangThai] - hang[b.trangThai];
    if (h !== 0) return h;
    if (a.trangThai === 'thừa' || a.trangThai === 'thiếu') {
      return Math.abs(b.diff) - Math.abs(a.diff);
    }
    return a.dongExcel - b.dongExcel;
  });
}
