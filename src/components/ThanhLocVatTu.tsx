/**
 * THANH LỌC VẬT TƯ DÙNG CHUNG — đúng 4 bộ lọc của Danh Mục Vật Tư trung tâm:
 * Nhóm · Phân nhóm · Loại kho · Thương hiệu. Đặt cạnh ô tìm mã/tên vật tư để mọi chỗ
 * chọn vật tư có cùng một bộ lọc.
 */
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { BO_LOC_VAT_TU_RONG, dsHangVatTu, dsNhomVatTu, dsPhanNhomVatTu, locVatTuTheoBoLoc, type BoLocVatTu, type VatTuLoc } from '../lib/locVatTu';
import { LOAI_KHO, loaiKhoCua } from '../lib/loaiKho';

/** Bộ lọc vật tư + danh sách đã lọc theo bộ lọc dùng chung */
export function useBoLocVatTu<T extends VatTuLoc>(ds: T[], init?: Partial<BoLocVatTu>) {
  const [boLoc, setBoLoc] = useState<BoLocVatTu>({ ...BO_LOC_VAT_TU_RONG, ...(init || {}) });
  // Danh mục đổi (tải xong / lọc nguồn) mà nhóm đang chọn không còn thì bỏ chọn nhóm
  useEffect(() => {
    if (boLoc.nhom && ds.length > 0 && !ds.some(v => v.category === boLoc.nhom)) {
      setBoLoc(b => ({ ...b, nhom: '', phanNhom: '' }));
    }
  }, [ds]); // eslint-disable-line react-hooks/exhaustive-deps
  // Giữ gõ chữ mượt: ô nhập cập nhật ngay, danh sách lọc theo giá trị trễ 1 nhịp
  const boLocTre = useDeferredValue(boLoc);
  const dsLoc = useMemo(() => locVatTuTheoBoLoc(ds, boLocTre), [ds, boLocTre]);
  return { boLoc, setBoLoc, dsLoc };
}

export const ThanhLocVatTu: React.FC<{
  ds: VatTuLoc[];
  boLoc: BoLocVatTu;
  onChange: (b: BoLocVatTu) => void;
  /** Cỡ nhỏ cho ô chọn trong bảng */
  nho?: boolean;
  className?: string;
}> = ({ ds, boLoc, onChange, nho, className = '' }) => {
  const nhomList = useMemo(() => dsNhomVatTu(ds), [ds]);
  const phanNhomList = useMemo(() => dsPhanNhomVatTu(ds, boLoc.nhom), [ds, boLoc.nhom]);
  const hangList = useMemo(() => dsHangVatTu(ds), [ds]);
  const coLoai = useMemo(() => ds.some(v => !!loaiKhoCua(v)) || !!boLoc.loai, [ds, boLoc.loai]);
  const cls = nho
    ? 'w-full min-w-0 px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-600 cursor-pointer'
    : 'w-full min-w-0 px-2 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600 cursor-pointer';
  const dat = (p: Partial<BoLocVatTu>) => onChange({ ...boLoc, ...p });

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-4 gap-1.5 ${className}`} data-thanh-loc-vat-tu>
      <select value={boLoc.nhom} onChange={e => dat({ nhom: e.target.value, phanNhom: '' })} className={cls} title="Lọc theo nhóm vật tư" aria-label="Lọc theo nhóm vật tư">
        <option value="">Tất cả nhóm</option>
        {nhomList.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
      <select value={boLoc.phanNhom} onChange={e => dat({ phanNhom: e.target.value })} disabled={!boLoc.nhom || phanNhomList.length === 0} className={`${cls} disabled:bg-slate-100 disabled:text-slate-400`} title="Lọc theo phân nhóm" aria-label="Lọc theo phân nhóm">
        <option value="">{boLoc.nhom && phanNhomList.length ? 'Tất cả phân nhóm' : 'Phân nhóm'}</option>
        {phanNhomList.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
      <select value={boLoc.loai} onChange={e => dat({ loai: e.target.value })} className={cls} title="Lọc theo loại kho" aria-label="Lọc theo loại kho">
        <option value="">Tất cả loại kho</option>
        {LOAI_KHO.map(l => <option key={l.ma} value={l.ma}>{l.tenNgan}</option>)}
        {coLoai && <option value="chua">Chưa phân loại</option>}
      </select>
      <select value={boLoc.hang} onChange={e => dat({ hang: e.target.value })} className={cls} title="Lọc theo thương hiệu" aria-label="Lọc theo thương hiệu">
        <option value="">Tất cả thương hiệu</option>
        {hangList.map(h => <option key={h} value={h}>{h}</option>)}
      </select>
    </div>
  );
};
