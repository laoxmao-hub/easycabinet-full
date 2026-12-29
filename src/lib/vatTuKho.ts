/**
 * VẬT TƯ KÈM TỒN KHO THẬT — nguồn dữ liệu cho mọi ô chọn vật tư dạng menu sổ.
 *
 * Danh mục lấy từ `materials` (useDanhMucVatTu), nhưng số tồn lấy từ SỔ KHO THẬT
 * (`kh_inventory` qua useTonKhoVatTu) — giống ô chọn vật tư ở màn Kho Hàng, nên
 * con số hiển thị trong menu khớp với tồn thực tế thay vì tồn cũ trong danh mục.
 */
import { useMemo } from 'react';
import { useDanhMucVatTu, type VatTuDM } from './danhMucVatTu';
import { useTonKhoVatTu } from './tonKhoVatTu';

/** Danh mục vật tư đã gắn tồn kho thật vào `currentStock` */
export function vatTuKemTon(ds: VatTuDM[], tonCua: (code?: string | null) => number): VatTuDM[] {
  return ds.map(v => ({ ...v, currentStock: tonCua(v.code) }));
}

export function useVatTuKho() {
  const { ds, dangTai } = useDanhMucVatTu();
  const { tonCua, dangTai: dangTaiTon } = useTonKhoVatTu();
  const dsKho = useMemo(() => vatTuKemTon(ds, tonCua), [ds, tonCua]);
  return { ds: dsKho, dangTai: dangTai || dangTaiTon };
}
