/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * PHÂN LOẠI KHO
 *
 * Mỗi vật tư trong Danh Mục Vật Tư (`materials`) thuộc đúng MỘT loại kho, lưu ở
 * trường `loaiKho`. Loại kho quyết định cách xuất:
 *
 *  - ccdc  : Máy móc, thiết bị, công cụ dụng cụ — CẤP PHÁT cho một người nhận, theo
 *            dõi ai đang giữ (trường `dangCapPhat` trên vật tư) và THU HỒI về kho.
 *  - chung : Vật tư sản xuất chung (keo, vít, giấy nhám…) — xuất cho XƯỞNG, không
 *            gắn đơn hàng, chi phí phân bổ chung.
 *  - bom   : Vật tư sản xuất theo đơn hàng — BẮT BUỘC xuất cho một dự án/đơn hàng
 *            cụ thể và đối chiếu với BOM do Kỹ thuật phát hành.
 *
 * Phân loại CHỈ đọc từ trường `loaiKho`. Vật tư chưa có trường này là "chưa phân
 * loại"; `goiYLoaiKho` chỉ dùng để đề xuất khi thủ kho bấm phân loại hàng loạt.
 */

export type LoaiKho = 'ccdc' | 'chung' | 'bom';

export interface ThongTinLoaiKho {
  ma: LoaiKho;
  ten: string;
  tenNgan: string;
  moTa: string;
  quyTacXuat: string;
  /** Lớp màu nhãn (Tailwind, shade ≥ 100) */
  nhan: string;
  /** Màu viền trái của thẻ thống kê */
  vien: string;
}

export const LOAI_KHO: ThongTinLoaiKho[] = [
  {
    ma: 'ccdc',
    ten: 'Máy móc, thiết bị, công cụ dụng cụ',
    tenNgan: 'Máy móc · CCDC',
    moTa: 'Tài sản dùng nhiều lần, cấp cho người sử dụng',
    quyTacXuat: 'Cấp phát cho người nhận, theo dõi người đang giữ, thu hồi về kho',
    nhan: 'bg-violet-100 text-violet-700 border-violet-200',
    vien: 'border-l-violet-500',
  },
  {
    ma: 'chung',
    ten: 'Vật tư sản xuất chung',
    tenNgan: 'VT sản xuất chung',
    moTa: 'Vật tư tiêu hao dùng chung cho xưởng',
    quyTacXuat: 'Xuất cho xưởng, không gắn đơn hàng',
    nhan: 'bg-amber-100 text-amber-800 border-amber-200',
    vien: 'border-l-amber-500',
  },
  {
    ma: 'bom',
    ten: 'Vật tư sản xuất theo đơn hàng (BOM)',
    tenNgan: 'VT theo đơn hàng',
    moTa: 'Vật tư có định mức trong BOM của từng đơn hàng',
    quyTacXuat: 'Bắt buộc xuất cho một dự án / đơn hàng, đối chiếu BOM',
    nhan: 'bg-sky-100 text-sky-700 border-sky-200',
    vien: 'border-l-sky-500',
  },
];

/** Mã dự án dùng cho phiếu xuất về xưởng (không gắn đơn hàng) */
export const MA_XUONG = 'GENERAL_XUONG';

/** Mã xưởng cũ (Gia công ngoài / mua hàng dùng 'XUONG') và chứng từ cũ ghi 'Xưởng' — cùng một xưởng */
export const laMaXuong = (code?: string | null): boolean => {
  const c = String(code || '').trim();
  return c === MA_XUONG || ['XUONG', 'XƯỞNG', 'Xưởng', 'xưởng'].includes(c);
};

export const thongTinLoaiKho = (ma?: string | null) => LOAI_KHO.find(l => l.ma === ma);

/** Loại kho của một vật tư; `null` = chưa phân loại */
export function loaiKhoCua(m?: { loaiKho?: string } | null): LoaiKho | null {
  const v = String(m?.loaiKho || '');
  return v === 'ccdc' || v === 'chung' || v === 'bom' ? v : null;
}

/** Nhóm vật tư (category) nghiêng về từng loại — chỉ để GỢI Ý */
const NHOM_CCDC = ['máy móc', 'thiết bị', 'công cụ', 'dụng cụ'];
const NHOM_CHUNG = ['vật tư phụ', 'keo', 'tiêu hao'];

/**
 * Gợi ý loại kho cho vật tư chưa phân loại:
 *  1. Có trong BOM đã phát hành → theo đơn hàng
 *  2. Nhóm máy móc / thiết bị / công cụ dụng cụ → CCDC
 *  3. Nhóm vật tư phụ → sản xuất chung
 *  4. Còn lại (ván, phụ kiện, gỗ, vật liệu…) → theo đơn hàng
 */
export function goiYLoaiKho(m: { code?: string; category?: string }, maTrongBom?: Set<string>): LoaiKho {
  const ma = String(m.code || '').toUpperCase();
  if (ma && maTrongBom?.has(ma)) return 'bom';
  const nhom = String(m.category || '').toLowerCase();
  if (NHOM_CCDC.some(k => nhom.includes(k))) return 'ccdc';
  if (NHOM_CHUNG.some(k => nhom.includes(k))) return 'chung';
  return 'bom';
}

/* ------------------------------------------------------------------
   CẤP PHÁT CCDC — lưu trên chính vật tư: dangCapPhat[khoaNguoi]
   ------------------------------------------------------------------ */

export interface DongCapPhat {
  ten: string;
  uid?: string;
  soLuong: number;
  lanCuoi: string;
  maPhieu?: string;
}

/** Khoá ổn định cho người nhận (uid nếu có, không thì tên đã bỏ ký tự đặc biệt) */
export function khoaNguoiNhan(uid?: string | null, ten?: string | null): string {
  const goc = String(uid || ten || 'khong_ro').trim();
  return goc.replace(/[.#$/[\]\s]+/g, '_').slice(0, 120) || 'khong_ro';
}

/** Danh sách đang cấp phát của một vật tư, bỏ dòng đã thu hồi hết */
export function dsCapPhat(m?: { dangCapPhat?: Record<string, DongCapPhat> } | null): Array<DongCapPhat & { khoa: string }> {
  return Object.entries(m?.dangCapPhat || {})
    .map(([khoa, v]) => ({ khoa, ...(v as DongCapPhat) }))
    .filter(v => (Number(v.soLuong) || 0) > 0);
}
