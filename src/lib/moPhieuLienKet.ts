/**
 * Yêu cầu mở phiếu liên kết — dùng khi bấm "Đến trang phiếu" ở modal xem phiếu
 * trong "Công việc của tôi": chuyển tab xong, màn đích tự mở đúng phiếu đó.
 */
import { useCallback, useEffect, useState } from 'react';

let cho: { collection: string; id: string } | null = null;
const nguoiNghe = new Set<() => void>();

/** Ghi nhận yêu cầu mở phiếu (gọi trước khi chuyển tab) */
export function yeuCauMoPhieu(collection: string, id: string): void {
  cho = { collection, id };
  nguoiNghe.forEach(f => f());
}

/**
 * Màn hình đích dùng để nhận yêu cầu mở phiếu:
 *   const [moPhieu, xongMoPhieu] = useMoPhieu('supplyRequests');
 * Khi dữ liệu có phiếu đó thì mở phiếu rồi gọi xongMoPhieu().
 */
export function useMoPhieu(collection: string): [string | null, () => void] {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const lay = () => {
      if (cho && cho.collection === collection) { setId(cho.id); cho = null; }
    };
    lay();
    nguoiNghe.add(lay);
    return () => { nguoiNghe.delete(lay); };
  }, [collection]);
  const xong = useCallback(() => setId(null), []);
  return [id, xong];
}
