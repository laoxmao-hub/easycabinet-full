/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * NGÀY CẦN GIAO — người đề nghị vật tư (Chuỗi cung ứng, công trường, xưởng) ghi ngày cần hàng về.
 * Trường `ngayCanGiao` (YYYY-MM-DD) đi theo phiếu suốt các khâu:
 *   ĐNVT (supplyRequests) → dòng "Vật tư đã đề nghị" → ĐNMH (từng dòng + ngày sớm nhất) → đơn đặt hàng NCC
 *   → phiếu chờ kho nhận → Công việc của tôi. Ngày NCC hẹn giao (ngayGiaoDuKien) trễ hơn thì cảnh báo.
 */

export const homNayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** YYYY-MM-DD → dd/mm/yyyy */
export const ngayVN = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso || '');

/** Ngày sớm nhất trong danh sách (bỏ trống) */
export const ngaySomNhat = (ds: Array<string | undefined | null>) =>
  ds.filter((x): x is string => !!x).sort()[0] || '';

const soNgay = (iso: string) => Math.round((new Date(`${iso}T00:00:00`).getTime() - new Date(`${homNayISO()}T00:00:00`).getTime()) / 86400000);

/** Nhãn hạn giao: quá hạn / hôm nay / còn N ngày */
export function hanCanGiao(iso?: string): { text: string; cls: string; gap: boolean; tre: boolean } | null {
  if (!iso) return null;
  const n = soNgay(iso);
  if (n < 0) return { text: `Cần giao ${ngayVN(iso)} · trễ ${-n} ngày`, cls: 'bg-rose-100 text-rose-700', gap: true, tre: true };
  if (n === 0) return { text: `Cần giao hôm nay ${ngayVN(iso)}`, cls: 'bg-rose-100 text-rose-700', gap: true, tre: false };
  if (n <= 3) return { text: `Cần giao ${ngayVN(iso)} · còn ${n} ngày`, cls: 'bg-amber-100 text-amber-800', gap: true, tre: false };
  return { text: `Cần giao ${ngayVN(iso)}`, cls: 'bg-sky-100 text-sky-700', gap: false, tre: false };
}

/** NCC hẹn giao sau ngày cần giao → cảnh báo */
export const giaoTreHon = (ngayGiaoDuKien?: string, ngayCanGiao?: string) =>
  !!ngayGiaoDuKien && !!ngayCanGiao && ngayGiaoDuKien.slice(0, 10) > ngayCanGiao.slice(0, 10);
