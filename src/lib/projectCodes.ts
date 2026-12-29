/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Bộ phận chịu trách nhiệm thực hiện đầu mục công việc — scope chỉ phân bổ cho Công trường và Nhà máy */
export const BO_PHAN = [
  { code: 'cong_truong', ten: 'Công trường', cls: 'bg-amber-100 text-amber-700' },
  { code: 'nha_may', ten: 'Nhà máy', cls: 'bg-indigo-100 text-indigo-700' },
] as const;

/** Chuẩn hoá bộ phận: đầu mục cũ phân bổ "Mua hàng" (đã bỏ) tính là Công trường */
export const chuanBoPhan = (code?: string): string => (code === 'mua_hang' ? 'cong_truong' : (code || ''));

export const timBoPhan = (code?: string) => BO_PHAN.find(b => b.code === chuanBoPhan(code));

export const tienVN = (n: number) => (n || 0).toLocaleString('vi-VN');

/**
 * Sinh mã WBS kế tiếp trong cùng một cấp.
 * Cấp 1 cho mã "01", "02"; cấp con nối thêm sau dấu chấm: "01.01", "01.02".
 */
export function maWbsKeTiep(maCha: string, cacMaAnhEm: string[]): string {
  const tienTo = maCha ? `${maCha}.` : '';
  const soDaDung = cacMaAnhEm
    .filter(m => m.startsWith(tienTo) && !m.slice(tienTo.length).includes('.'))
    .map(m => parseInt(m.slice(tienTo.length), 10))
    .filter(n => !isNaN(n));
  const ke = soDaDung.length ? Math.max(...soDaDung) + 1 : 1;
  return `${tienTo}${String(ke).padStart(2, '0')}`;
}

/** Cấp của mã WBS: "01" là cấp 1, "01.02" là cấp 2 */
export const capCuaMa = (ma: string) => String(ma || '').split('.').length;

/** Mã cha của một mã WBS, rỗng nếu đang ở cấp 1 */
export const maChaCua = (ma: string) => {
  const phan = String(ma || '').split('.');
  return phan.length > 1 ? phan.slice(0, -1).join('.') : '';
};

/** Sắp xếp theo thứ tự WBS tự nhiên: 01 → 01.01 → 01.02 → 02 */
export const sapXepWbs = <T extends { code: string }>(ds: T[]) =>
  [...ds].sort((a, b) => {
    const pa = a.code.split('.').map(x => parseInt(x, 10) || 0);
    const pb = b.code.split('.').map(x => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const va = pa[i] ?? -1;
      const vb = pb[i] ?? -1;
      if (va !== vb) return va - vb;
    }
    return 0;
  });

/** Định dạng dung lượng file cho dễ đọc */
export const doLonFile = (byte: number) =>
  byte > 1048576 ? `${(byte / 1048576).toFixed(1)} MB` : `${Math.round(byte / 1024)} KB`;

/**
 * MÃ HẠNG MỤC BOQ
 *
 * Cấu trúc: {MÃ DỰ ÁN}-{WBS}-{VIẾT TẮT NỘI DUNG}
 * Ví dụ: TN_TD01-01.01-SXTT  (dự án Thảo Điền · mục 01.01 · Sản xuất thùng tủ)
 *
 * Phần WBS giữ thứ bậc cây công việc, phần viết tắt giúp đọc mã là đoán được
 * nội dung mà không phải tra bảng.
 */

/** Bỏ dấu tiếng Việt để sinh mã viết tắt */
const boDau = (t: string) =>
  String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, m => m === 'đ' ? 'd' : 'D');

/** Những từ không mang nghĩa, bỏ khi viết tắt cho mã gọn */
const TU_BO = new Set(['va', 'cho', 'cua', 'theo', 'bang', 'voi', 'cac', 'den']);

/**
 * Viết tắt nội dung công việc: lấy chữ cái đầu các từ có nghĩa.
 * "Sản xuất thùng tủ và cánh" → "SXTTC"
 */
export function vietTatCongViec(ten: string, toiDa = 6): string {
  const tu = boDau(ten).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  const coNghia = tu.filter(w => !TU_BO.has(w.toLowerCase()));
  const nguon = coNghia.length > 0 ? coNghia : tu;
  // Từ thuần số giữ nguyên để không mất kích thước, ví dụ "450mm"
  const chu = nguon.map(w => (/^\d+$/.test(w) ? w : w[0])).join('');
  return chu.slice(0, toiDa);
}

/** Ghép mã đầy đủ của một hạng mục BOQ */
export const maBOQDayDu = (maDuAn: string, wbs: string, tat?: string) =>
  [maDuAn, wbs, tat].filter(Boolean).join('-');
