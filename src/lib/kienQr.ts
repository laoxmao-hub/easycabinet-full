/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Tem thùng (kiện module) — mã QR dạng JSON chứa các thông tin:
 *  - project : mã dự án (VD: MED026)
 *  - cluster : cụm / khu vực (VD: BLDG1)
 *  - kien    : tên kiện (VD: MED026_BLDG1.2|2)
 *  - type    : loại kiện (kienModule)
 *
 * Các loại kiện khác (CTHT / Phụ kiện) giữ nguyên định dạng cũ "id|name".
 */

export interface KienQrInfo {
  kien: string;
  project?: string;
  cluster?: string;
  type?: string;
}

/**
 * Phân tích mã QR tem thùng dạng JSON.
 * Trả về null nếu không phải JSON tem thùng (vd JSON moduleId, hoặc định dạng cũ).
 */
export function parseKienQrJson(rawCode: string): KienQrInfo | null {
  const raw = (rawCode || '').trim().replace(/----.*----/, '').trim();
  if (!raw.startsWith('{')) return null;
  try {
    const obj = JSON.parse(raw);
    const kien = obj.kien ?? obj.package ?? obj.name ?? obj.moduleCode ?? obj.kienName;
    if (!kien || typeof kien !== 'string' || !kien.trim()) return null;
    return {
      kien: kien.trim(),
      project: obj.project || obj.projectCode || obj.project_code || undefined,
      cluster: obj.cluster || obj.cum || undefined,
      type: obj.type || obj.subType || undefined,
    };
  } catch {
    return null;
  }
}
