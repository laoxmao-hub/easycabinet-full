/**
 * HAI CỘT THƯƠNG HIỆU — Mã thương hiệu và Tên thương hiệu luôn là hai cột riêng trong mọi bảng vật tư.
 * Dòng chỉ lưu chuỗi gộp "Mã · Tên" (ĐNMH, PO…) thì tách ra; dòng có sẵn hai trường thì dùng thẳng.
 */
import React from 'react';
import { haiCotThuongHieu } from '../lib/thuongHieu';

export { haiCotThuongHieu };

export const ThThuongHieu: React.FC<{ className?: string }> = ({ className = 'px-3 py-2 w-24' }) => (
  <>
    <th className={className}>Mã thương hiệu</th>
    <th className={className}>Tên thương hiệu</th>
  </>
);

export const TdThuongHieu: React.FC<{ dong: { maThuongHieu?: string; brand?: string } | null | undefined; className?: string }> = ({ dong, className = 'px-3 py-2 text-[11px] text-slate-600' }) => {
  const { ma, ten } = haiCotThuongHieu(dong);
  return (
    <>
      <td className={`${className} font-mono`}>{ma || '—'}</td>
      <td className={className}>{ten || '—'}</td>
    </>
  );
};
