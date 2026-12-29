/**
 * TỒN KHO VẬT TƯ — MỘT NGUỒN SỐ LIỆU CHO MỌI Ô CHỌN VẬT TƯ
 *
 * Vì sao cần: vật tư nằm rải ở ba collection
 *   - `kh_inventory` : sổ kho thật — mọi phiếu nhập/xuất cộng trừ ở đây và khớp
 *                      `kh_stockTransactions` (đối chiếu dữ liệu thật: 600/616 mã khớp
 *                      giao dịch cuối, `materials` chỉ 479/549).
 *   - `materials`    : bản danh mục cũ, còn giữ số tồn cũ (lệch tới hàng nghìn đơn vị)
 *                      — chỉ dùng cho mã KHÔNG còn trong `kh_inventory`.
 *   - `kh_materials` : danh mục chuẩn, không giữ tồn (luôn 0).
 *
 * Ngoài ra mã cũ `MAT-xxxxx` được hiển thị bằng mã mới, nên phải tra tồn theo MÃ HIỂN THỊ:
 * một vật tư có thể có bản ghi mã cũ (giữ tồn) và bản ghi mã mới (tồn 0) — nếu tra theo
 * mã riêng lẻ thì ô chọn sẽ hiện 0 sai.
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { db } from './firebase';
import { maVatTuHienThi } from './maVatTuHienThi';

/** Số tồn của một bản ghi vật tư (chấp nhận currentStock / ton / stock) */
export function soTonVatTu(v: any): number {
  const n = Number(v?.currentStock ?? v?.ton ?? v?.stock ?? 0);
  return Number.isFinite(n) ? n : 0;
}

const chuanMa = (code?: string | null) => String(code || '').trim().toUpperCase();

export function useTonKhoVatTu() {
  const [ton, setTon] = useState<Record<string, number>>({});
  const [dangTai, setDangTai] = useState(true);

  useEffect(() => {
    const nguon: Record<'kh_inventory' | 'materials', Record<string, number>> = { kh_inventory: {}, materials: {} };
    const phat = () => {
      const gop: Record<string, number> = {};
      // Bản danh mục cũ nạp trước, sổ kho thật ghi đè — cả theo mã gốc lẫn mã hiển thị
      Object.entries(nguon.materials).forEach(([ma, sl]) => { gop[ma] = sl; });
      Object.entries(nguon.kh_inventory).forEach(([ma, sl]) => {
        gop[ma] = sl;
        const hienThi = chuanMa(maVatTuHienThi(ma));
        if (hienThi) gop[hienThi] = sl;
      });
      setTon(gop);
      setDangTai(false);
    };
    const unsubs = (['kh_inventory', 'materials'] as const).map(kho => onSnapshot(
      collection(db, kho),
      (snap) => {
        // CHỈ đọc một lần mỗi thay đổi của collection — không orderBy để không mất doc thiếu field
        const m: Record<string, number> = {};
        snap.docs.forEach(d => {
          const x = d.data() as any;
          const ma = chuanMa(x.code || x.materialCode || d.id);
          if (!ma || x.status === 'inactive') return;
          m[ma] = soTonVatTu(x);
        });
        nguon[kho] = m;
        phat();
      },
      (err) => {
        console.error(`Lỗi tải tồn kho (${kho}):`, err);
        setDangTai(false);
      },
    ));
    return () => unsubs.forEach(u => u());
  }, []);

  /** Tồn kho thật của một mã — tra được cả mã cũ (MAT-…) lẫn mã mới hiển thị */
  const tonCua = useCallback((code?: string | null) => {
    const ma = chuanMa(code);
    if (!ma) return 0;
    const trucTiep = ton[ma];
    if (trucTiep != null) return trucTiep;
    const hienThi = chuanMa(maVatTuHienThi(ma));
    // Mã mới: tồn đã được gắn sẵn theo mã hiển thị khi nạp sổ kho (mã cũ MAT-… → mã mới)
    return (hienThi ? ton[hienThi] : 0) ?? 0;
  }, [ton]);

  return { tonCua, dangTai };
}
