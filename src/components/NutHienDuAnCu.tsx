/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Nút bật/tắt hiển thị dự án cũ ở phân hệ Quản Lý Dự Án.
 */
import { CalendarRange } from 'lucide-react';
import React from 'react';

interface Props {
  /** Số dự án đang bị ẩn (tạo trước 25/10/2026) */
  soDuAnCu: number;
  /** Đang hiện dự án cũ hay không */
  dangHien: boolean;
  onToggle: () => void;
}

const NutHienDuAnCu: React.FC<Props> = ({ soDuAnCu, dangHien, onToggle }) => {
  if (soDuAnCu === 0 && !dangHien) return null;

  return (
    <button
      type="button"
      onClick={onToggle}
      title={
        dangHien
          ? 'Ẩn lại các dự án được tạo trước 25/10/2026'
          : `Hiện ${soDuAnCu} dự án được tạo trước 25/10/2026`
      }
      className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-slate-600 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-slate-100 cursor-pointer shrink-0"
    >
      <CalendarRange size={16} />
      {dangHien ? 'Ẩn dự án cũ' : `Hiện dự án cũ (${soDuAnCu})`}
    </button>
  );
};

export default NutHienDuAnCu;
