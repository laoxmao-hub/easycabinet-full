/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * SINH MÃ VẬT TƯ (MAT-XXXXX) — dùng chung cho mọi luồng tạo vật tư mới.
 *
 * QUAN TRỌNG: mã kế tiếp phải tính trên TOÀN BỘ collection kho `kh_inventory`
 * (đọc mới từ server), KHÔNG chỉ dựa vào danh sách trong state:
 *  - `kh_materials` (danh mục chuẩn dạng VCN-…, PK-…) CHỈ cho đọc và sửa, không
 *    nhận vật tư mới → mã kế tiếp tuyệt đối không được tính theo collection này.
 *  - App cũ (C:\Users\DELL\Downloads\easycabinet) vẫn ghi vào cùng collection này,
 *    nên state của app mới có thể thiếu những mã vừa được tạo bên app cũ.
 *  - Nếu chỉ lấy max trong state (hoặc trong một collection khác) thì mã sinh ra
 *    trùng với một mã đã tồn tại mang vật tư KHÁC → tồn kho bị trộn lẫn.
 */

import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import { KHO_VAT_TU } from './materialSources';

export const MATERIAL_CODE_PREFIX = 'MAT-';

/** Phần số của mã vật tư (MAT-00416 → 416); mã sai định dạng → 0 */
export function materialCodeNum(code?: string): number {
  const n = parseInt(String(code || '').replace(MATERIAL_CODE_PREFIX, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

/** Số lớn nhất trong một danh sách vật tư (dùng làm mốc dự phòng) */
export function maxMaterialCodeNum(
  list: { code?: string }[] = [],
): number {
  return list.reduce((max, m) => Math.max(max, materialCodeNum(m?.code)), 0);
}

/** Định dạng mã từ số: 416 → MAT-00416 */
export function formatMaterialCode(num: number): string {
  return `${MATERIAL_CODE_PREFIX}${String(Math.max(0, Math.trunc(num))).padStart(5, '0')}`;
}

/**
 * Số thứ tự kế tiếp — max trên `kh_inventory` (đọc mới) kết hợp danh sách truyền vào.
 * Nếu không đọc được collection (mạng/quyền) thì dùng danh sách cục bộ.
 */
export async function nextMaterialCodeNum(
  fallbackList: { code?: string }[] = [],
): Promise<number> {
  let maxNum = maxMaterialCodeNum(fallbackList);
  try {
    // Đọc đủ 3 nguồn vật tư (kh_inventory, kh_materials, materials)
    for (const kho of KHO_VAT_TU) {
      try {
        const snap = await getDocs(collection(db, kho));
        snap.docs.forEach((d) => {
          maxNum = Math.max(maxNum, materialCodeNum((d.data() as any)?.code));
        });
      } catch { /* bỏ qua kho không đọc được */ }
    }
  } catch (err) {
    console.warn(
      '[materialCode] Không đọc được kh_inventory, dùng danh sách cục bộ:',
      err,
    );
  }
  return maxNum + 1;
}

/** Mã vật tư kế tiếp: MAT-XXXXX */
export async function nextMaterialCode(
  fallbackList: { code?: string }[] = [],
): Promise<string> {
  return formatMaterialCode(await nextMaterialCodeNum(fallbackList));
}
