/**
 * LOẠI & HÃNG CONTAINER của phiếu lên hàng (PKL)
 *
 * - loai  : '20ft' | '40ft' — kích thước thùng
 * - hang  : 'generic' (cont thường) | 'one' (Ocean Network Express)
 *
 * Ảnh thùng nằm trong `public/`: cont-20.png / cont-40.png (thường) và
 * cont-one-20.png / cont-one-40.png (ONE).
 */

export type LoaiCont = '20ft' | '40ft';
export type HangCont = 'generic' | 'one';

export const HANG_CONT: { ma: HangCont; ten: string; moTa: string }[] = [
  { ma: 'generic', ten: 'Cont thường', moTa: 'Cont không logo hãng' },
  { ma: 'one', ten: 'ONE', moTa: 'Ocean Network Express' },
];

export const LOAI_CONT: LoaiCont[] = ['20ft', '40ft'];

/** Chuẩn hoá giá trị lưu trên phiếu (phiếu cũ chưa có → 40ft / cont thường) */
export function chuanHoaLoaiCont(v?: string | null): LoaiCont {
  return String(v || '').trim() === '20ft' ? '20ft' : '40ft';
}

export function chuanHoaHangCont(v?: string | null): HangCont {
  return String(v || '').trim().toLowerCase() === 'one' ? 'one' : 'generic';
}

export function tenLoaiCont(loai: LoaiCont): string {
  return loai === '20ft' ? 'Cont 20ft' : 'Cont 40ft';
}

export function tenHangCont(hang: HangCont): string {
  return hang === 'one' ? 'ONE' : 'Cont thường';
}

/** Đường dẫn ảnh thùng theo loại + hãng */
export function anhCont(loai: LoaiCont, hang: HangCont): string {
  const ft = loai === '20ft' ? '20' : '40';
  return hang === 'one' ? `/cont-one-${ft}.png` : `/cont-${ft}.png`;
}
