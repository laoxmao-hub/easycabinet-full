/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import { maVatTuHienThi } from './maVatTuHienThi';

/**
 * NGUỒN DANH MỤC VẬT TƯ — kho hàng tham chiếu HAI collection (giống bản 1116):
 *
 *  - `kh_inventory`  : nơi DUY NHẤT được tạo vật tư mới (mã MAT-XXXXX) và cũng là
 *                      nơi giữ tồn kho, sổ giao dịch `kh_stockTransactions`.
 *  - `kh_materials`  : danh mục chuẩn (mã dạng VCN-…, PK-…, VTP-…), doc ID = mã
 *                      vật tư — CHỈ đọc và sửa, TUYỆT ĐỐI không thêm mới.
 *  - `materials`     : danh mục cũ còn sót, chỉ đọc để tra tên khi cần đối chiếu.
 *
 * Màn Kho hiển thị HỢP của `kh_inventory` + `kh_materials` và mỗi doc được ghi
 * trả về đúng collection đã chứa nó (nhờ field `nguonKho`).
 */

export const KHO_VAT_TU = ['kh_inventory', 'kh_materials', 'materials'] as const;

export type KhoVatTu = (typeof KHO_VAT_TU)[number];

/** Collection duy nhất được phép tạo vật tư mới. */
export const KHO_TAO_MOI: KhoVatTu = 'kh_inventory';

/** true = collection chỉ cho đọc/sửa, mọi luồng "thêm mới" phải bỏ qua. */
export function laKhoChiDocSua(kho: KhoVatTu): boolean {
  return kho === 'kh_materials';
}

/** Nhãn hiển thị cho nguồn. */
export function nhanKho(kho: KhoVatTu): string {
  if (kho === 'kh_materials') return 'Danh mục chuẩn';
  if (kho === 'materials') return 'Danh mục vật tư (cũ)';
  return 'Kho nội bộ';
}

/** Nhãn ngắn — để trống vì bảng không cần huy hiệu nguồn. */
export function nhanNganKho(_kho: KhoVatTu): string {
  return '';
}

/**
 * Collection thật của một vật tư. Bản ghi thiếu field (state cũ, dữ liệu đọc trước
 * khi nâng cấp) mặc định thuộc `kh_inventory` — đúng như hành vi trước đây.
 */
export function khoCuaVatTu(mat?: { nguonKho?: string } | null): KhoVatTu {
  const kho = String(mat?.nguonKho || '');
  return (KHO_VAT_TU as readonly string[]).includes(kho) ? (kho as KhoVatTu) : KHO_TAO_MOI;
}

/** Mốc thời gian của giá trị bất kỳ: Firestore Timestamp / Date / ISO string / number. */
export function mocThoiGian(v: any): number {
  if (v == null) return 0;
  if (typeof v?.toMillis === 'function') return v.toMillis() || 0;
  if (typeof v?.toDate === 'function') {
    const d = v.toDate();
    return d instanceof Date ? d.getTime() : 0;
  }
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Khoá gộp vật tư: mã hiển thị (maMoi → bảng quy đổi mã → code → id), viết hoa. */
export function khoaGopVatTu(v: { id?: string; code?: string; maMoi?: string } | null | undefined): string {
  const maMoi = String(v?.maMoi || '').trim().toUpperCase();
  if (maMoi) return maMoi;
  const hienThi = String(maVatTuHienThi(v?.code) || '').trim().toUpperCase();
  if (hienThi) return hienThi;
  return String(v?.code || v?.id || '').trim().toUpperCase();
}

/** Field được bù từ bản trùng ở kho khác khi gộp (không bù tồn kho / id / nguồn). */
const FIELD_BU_TU_BAN_TRUNG = [
  'name', 'unit', 'brand', 'maThuongHieu', 'category', 'maNhom', 'phanNhom', 'quyCach', 'beMat',
  'khoKichThuoc', 'loaiKho', 'maMoi', 'maCu', 'specification', 'status', 'supplier',
];

/**
 * GỘP 3 NGUỒN VẬT TƯ (`kh_inventory`, `kh_materials`, `materials`) thành một danh sách,
 * mỗi mã hiển thị chỉ 1 dòng. Bản ở kho ưu tiên thắng (mặc định kh_inventory → kh_materials
 * → materials); field còn trống của bản thắng được bù từ bản trùng.
 */
export function gopVatTuTheoMa<T extends Record<string, any>>(
  theoKho: Partial<Record<KhoVatTu, T[]>>,
  uuTien: readonly KhoVatTu[] = ['kh_inventory', 'kh_materials', 'materials'],
): T[] {
  const gap = new Map<string, T>();
  for (const kho of uuTien) {
    for (const v of theoKho[kho] || []) {
      const khoa = khoaGopVatTu(v);
      if (!khoa) continue;
      const da = gap.get(khoa);
      if (!da) { gap.set(khoa, v); continue; }
      const gop: any = { ...da };
      for (const f of FIELD_BU_TU_BAN_TRUNG) {
        const cur = gop[f];
        const trong = cur === undefined || cur === null || (typeof cur === 'string' && cur.trim() === '');
        const moi = (v as any)[f];
        if (trong && moi !== undefined && moi !== null && String(moi).trim() !== '') gop[f] = moi;
      }
      gap.set(khoa, gop);
    }
  }
  return [...gap.values()];
}

/** Đọc + gộp cả 3 nguồn vật tư một lần (dùng cho các màn tra cứu / chọn vật tư). */
export async function taiTatCaVatTu<T = any>(): Promise<(T & { id: string; nguonKho: KhoVatTu })[]> {
  const theoKho: Partial<Record<KhoVatTu, any[]>> = {};
  await Promise.all(KHO_VAT_TU.map(async (kho) => {
    try {
      const snap = await getDocs(collection(db, kho));
      theoKho[kho] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any), nguonKho: kho }));
    } catch (err) {
      console.warn(`[materialSources] Không đọc được ${kho}:`, err);
    }
  }));
  return gopVatTuTheoMa(theoKho as any) as any;
}

/** Một bản ghi trong nhóm trùng mã hiển thị. */
export type BanGhiTrungMa = {
  kho: KhoVatTu;
  id: string;
  /** Mã lưu trên bản ghi (có thể là mã cũ MAT-xxxxx). */
  code: string;
  /** Mã mới ghi đè nếu có. */
  maMoi: string;
  name: string;
  unit: string;
  currentStock: number;
};

/** Nhóm các bản ghi khác nhau cùng hiển thị một mã sau quy đổi. */
export type NhomTrungMa = {
  /** Mã hiển thị chung (maMoi → bảng quy đổi → code). */
  ma: string;
  banGhi: BanGhiTrungMa[];
};

/**
 * Tìm các bản ghi vật tư KHÁC NHAU nhưng cùng mã hiển thị sau quy đổi.
 *
 * Bỏ qua cặp bản trùng "gương" (khác collection nhưng cùng mã gốc và cùng đơn vị)
 * — đó là bản sao danh mục bình thường, gộp hiển thị đã xử lý. Chỉ báo khi:
 *  - hai bản ghi cùng collection mà khác id, hoặc
 *  - khác mã gốc (maMoi || code) sau khi viết hoa, hoặc
 *  - khác đơn vị tính.
 */
export function timNhomTrungMa(theoKho: Partial<Record<KhoVatTu, any[]>>): NhomTrungMa[] {
  const gom = new Map<string, BanGhiTrungMa[]>();
  for (const kho of KHO_VAT_TU) {
    for (const v of theoKho[kho] || []) {
      const ma = khoaGopVatTu(v);
      if (!ma) continue;
      const ds = gom.get(ma) || [];
      ds.push({
        kho,
        id: String(v?.id || ''),
        code: String(v?.code || '').trim(),
        maMoi: String(v?.maMoi || '').trim(),
        name: String(v?.name || '').trim(),
        unit: String(v?.unit || '').trim(),
        currentStock: Number(v?.currentStock) || 0,
      });
      gom.set(ma, ds);
    }
  }
  const ket: NhomTrungMa[] = [];
  for (const [ma, banGhi] of gom.entries()) {
    if (banGhi.length < 2) continue;
    const maGoc = new Set(banGhi.map(b => String(b.maMoi || b.code).trim().toUpperCase()));
    const donVi = new Set(banGhi.map(b => b.unit.trim().toUpperCase()));
    const coCungKho = new Set(banGhi.map(b => b.kho)).size < banGhi.length;
    if (maGoc.size > 1 || donVi.size > 1 || coCungKho) {
      ket.push({ ma, banGhi });
    }
  }
  return ket.sort((a, b) => a.ma.localeCompare(b.ma, 'vi'));
}

/**
 * Sắp xếp mới nhất trước (thay cho orderBy('createdAt','desc') ở server — orderBy
 * sẽ LOẠI BỎ khỏi kết quả những doc thiếu field createdAt).
 */
export function sapXepMoiNhat<T extends { createdAt?: any }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => mocThoiGian(b?.createdAt) - mocThoiGian(a?.createdAt));
}
