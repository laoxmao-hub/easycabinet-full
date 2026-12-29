/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { CalendarClock } from 'lucide-react';
import React from 'react';
import { hanCanGiao } from '../lib/ngayCanGiao';

/** Nhãn "Cần giao dd/mm/yyyy" — đỏ khi trễ / hôm nay, vàng khi còn ≤ 3 ngày */
const NhanCanGiao: React.FC<{ ngay?: string; className?: string }> = ({ ngay, className = '' }) => {
  const h = hanCanGiao(ngay);
  if (!h) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg whitespace-nowrap ${h.cls} ${className}`} data-can-giao={ngay}>
      <CalendarClock size={11} /> {h.text}
    </span>
  );
};
export default NhanCanGiao;
