/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * MÃ VẬT TƯ HIỂN THỊ (mã mới)
 *
 * RULE: KHÔNG hiển thị mã vật tư cũ dạng `MAT-xxxxx` ở bất kỳ màn nào. Mọi chỗ hiển thị
 * mã vật tư phải đi qua `traMaVatTuMoi` / `useBangQuyDoiMaVatTu` để ra mã chuẩn mới.
 *
 * Nguồn quy đổi (ưu tiên từ trên xuống):
 *   1. Bảng quy đổi trên Firestore `kh_meta/maVatTu.map` (màn Kho Hàng cập nhật từ Excel)
 *   2. `maCu` / `maMoi` ghi ngay trên vật tư
 *   3. Bảng tĩnh `maVatTuCuMoi.json` sinh từ file Kho vật tư chuẩn (sheet MA THAY DOI)
 *
 * Mã gốc (`code`) vẫn giữ nguyên trong dữ liệu để tra giao dịch, tồn kho.
 */

import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import MAP_MA_CU_MOI from './maVatTuCuMoi.json';

/** Bảng quy đổi tĩnh: mã cũ (MAT-xxxxx) → mã chuẩn mới */
export const BANG_QUY_DOI_TINH: Record<string, string> = MAP_MA_CU_MOI as Record<string, string>;

/** Mã cũ dạng MAT-00416 — không được hiển thị ra ngoài */
export const laMaVatTuCu = (ma?: string | null) => /^MAT-\d+$/i.test(String(ma || '').trim());

/** Mã hiển thị: mã mới nếu tra được, không thì giữ nguyên mã truyền vào */
export function traMaVatTuMoi(code?: string | null, bangQuyDoi?: Record<string, string> | null): string {
  const c = String(code || '').trim();
  if (!c) return '';
  const khoa = c.toUpperCase();
  const tra = (k: string) => String((bangQuyDoi || {})[k] || BANG_QUY_DOI_TINH[k] || '').trim();
  const truc = tra(khoa);
  if (truc) return truc;
  // Mã cũ có hậu tố (VD MAT-00102-KTP, MAT-00467-728): tra theo mã gốc MAT-xxxxx
  const goc = khoa.match(/^(MAT-\d+)-[A-Z0-9]+$/);
  if (goc) {
    const moi = tra(goc[1]);
    if (moi) return moi;
  }
  return c;
}

/** Bảng quy đổi dùng chung toàn app — nạp từ Firestore ở App, mặc định là bảng tĩnh */
let bangQuyDoiToanCuc: Record<string, string> = BANG_QUY_DOI_TINH;
let phienBanQuyDoi = 0;

/** Số hiệu bảng quy đổi — tăng khi bảng thay đổi, để bộ đệm tìm kiếm làm mới */
export const phienBanQuyDoiMaVatTu = () => phienBanQuyDoi;

/** Cập nhật bảng quy đổi toàn cục (gọi ở App khi bảng trên Firestore thay đổi) */
export function datBangQuyDoiToanCuc(map?: Record<string, string> | null) {
  bangQuyDoiToanCuc = { ...BANG_QUY_DOI_TINH, ...(map || {}) };
  phienBanQuyDoi++;
}

/** Mã hiển thị dùng được ở mọi component (không cần hook): luôn trả mã mới nếu có */
export function maVatTuHienThi(code?: string | null): string {
  return traMaVatTuMoi(code, bangQuyDoiToanCuc);
}

/** Danh sách mã cũ của vật tư (mã đã đổi trước đây) — lưu trong `maCu`, cách nhau dấu phẩy */
export function dsMaCu(maCu: any): string[] {
  const ds = Array.isArray(maCu) ? maCu : String(maCu || '').split(/[,;\n]+/);
  return [...new Set(ds.map(x => String(x || '').trim().toUpperCase()).filter(Boolean))];
}

/**
 * Mã hiển thị của MỘT bản ghi vật tư: ưu tiên `maMoi` ghi ngay trên bản ghi, rồi
 * mới đến bảng quy đổi — để không còn hiện mã cũ dạng MAT-xxxxx.
 */
export function maHienThiCuaVatTu(m?: { code?: string; maMoi?: string } | null): string {
  const moi = String(m?.maMoi || '').trim();
  if (moi) return moi;
  return maVatTuHienThi(m?.code);
}

export function useBangQuyDoiMaVatTu() {
  const [map, setMap] = useState<Record<string, string>>(BANG_QUY_DOI_TINH);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'kh_meta', 'maVatTu'),
      (snap) => {
        const m = snap.data()?.map;
        const trenFirestore = m && typeof m === 'object' ? (m as Record<string, string>) : {};
        datBangQuyDoiToanCuc(trenFirestore);
        setMap({ ...BANG_QUY_DOI_TINH, ...trenFirestore });
      },
      // Mất quyền đọc bảng quy đổi vẫn phải hiện mã mới theo bảng tĩnh
      () => { datBangQuyDoiToanCuc(null); setMap(BANG_QUY_DOI_TINH); },
    );
    return () => unsub();
  }, []);

  /** Mã hiển thị: mã mới nếu có trong bảng quy đổi, không thì giữ mã gốc */
  const maHienThi = useCallback(
    (code?: string) => traMaVatTuMoi(code, map),
    [map],
  );

  return { maHienThi, bangQuyDoi: map };
}
