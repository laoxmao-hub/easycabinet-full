/**
 * PHIẾU NHÁP CỦA KHO (nhập / xuất)
 *
 * Phiếu nháp lưu trong CHÍNH collection phiếu (`stockReceipts` / `stockIssues`) với
 * `isDraft = true` + `createdByUid` — không mở collection mới để khỏi vướng rules.
 *  - Phiếu nháp KHÔNG cộng/trừ tồn kho, KHÔNG sinh sổ cái; chỉ ghi khi người tạo bấm phát hành.
 *  - Danh sách nháp lọc theo `createdByUid` của người đang đăng nhập → chỉ người tạo thấy.
 *  - Chứng từ đã chọn được lưu ngay vào kho chứng từ theo mã tạm, phát hành xong gắn lại mã phiếu thật.
 */
import { collection, deleteDoc, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { xoaChungTu, type TepChungTu } from './chungTuKho';

export type LoaiPhieuNhap = 'stockReceipts' | 'stockIssues';

/** Mã tạm của phiếu nháp — dùng để gắn chứng từ trước khi phát hành phiếu chính thức */
export function maNhapPhieu(tienTo: 'PN' | 'PX'): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${tienTo}-NHAP-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Phiếu nháp của CHÍNH người đang đăng nhập (real-time) */
export function usePhieuNhapCuaToi(loai: LoaiPhieuNhap, uid?: string) {
  const [ds, setDs] = useState<any[]>([]);
  useEffect(() => {
    if (!uid) { setDs([]); return; }
    const q = query(collection(db, loai), where('isDraft', '==', true));
    const un = onSnapshot(
      q,
      snap => {
        const rows = snap.docs
          .map(d => ({ id: d.id, ...(d.data() as any) }))
          .filter(r => r.createdByUid === uid);
        rows.sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
        setDs(rows);
      },
      () => setDs([])
    );
    return () => un();
  }, [loai, uid]);
  return ds;
}

/** Xoá phiếu nháp kèm chứng từ đã đính kèm */
export async function xoaBanNhap(loai: LoaiPhieuNhap, d: any) {
  const files: TepChungTu[] = Array.isArray(d?.chungTu) ? d.chungTu : [];
  if (files.length) await xoaChungTu(files);
  await deleteDoc(doc(db, loai, d.id));
}
