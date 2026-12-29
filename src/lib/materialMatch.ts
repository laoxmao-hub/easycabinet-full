/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Tiện ích so khớp tên phụ kiện / vật tư BOM với danh mục vật tư kho trung tâm (kh_inventory).
// Dùng chung cho tab Vật tư BOM (Kho Hàng) và modal Đồng bộ vật tư.

export interface MatchMaterial {
  id?: string;
  code: string;
  name: string;
  unit: string;
  category: string;
  currentStock: number;
}

// Chuẩn hóa tên để so khớp: bỏ dấu, lowercase, gộp khoảng trắng, bỏ ký tự đặc biệt
export const normalizeMaterialName = (s: string) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Tự động tìm vật tư kho khớp theo tên phụ kiện:
// ưu tiên khớp chính xác → chứa nhau; ưu tiên nhóm 'Phụ kiện'; ưu tiên tên ngắn hơn
export function findBestMaterial(
  accName: string,
  materials: MatchMaterial[]
): MatchMaterial | null {
  const target = normalizeMaterialName(accName);
  if (!target || materials.length === 0) return null;

  const candidates = materials.filter((m) => {
    const mn = normalizeMaterialName(m.name);
    if (!mn) return false;
    return (
      mn === target ||
      (target.length >= 3 && (mn.includes(target) || target.includes(mn)))
    );
  });
  if (candidates.length === 0) return null;

  return [...candidates].sort((a, b) => {
    const aPk = normalizeMaterialName(a.category).includes('phu kien') ? 0 : 1;
    const bPk = normalizeMaterialName(b.category).includes('phu kien') ? 0 : 1;
    if (aPk !== bPk) return aPk - bPk;
    const aExact = normalizeMaterialName(a.name) === target ? 0 : 1;
    const bExact = normalizeMaterialName(b.name) === target ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return normalizeMaterialName(a.name).length - normalizeMaterialName(b.name).length;
  })[0];
}
