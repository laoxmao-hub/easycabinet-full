import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Vật liệu kính (glass) — hỗ trợ hiển thị mặt kính trong suốt trong view 3D
// ---------------------------------------------------------------------------

// Độ trong suốt mặc định áp cho kính khi GLB không khai báo sẵn độ trong suốt
export const GLASS_OPACITY = 0.3;

// Từ khóa nhận diện kính (tiếng Việt + tiếng Anh), so khớp không phân biệt hoa/thường
const GLASS_KEYWORDS = [
  'kinh',      // Kính / KINH / Kinh 5ly...
  'kính',
  'glass',
  'thuytinh',  // Thủy tinh / Thuỷ tinh (bỏ dấu)
  'thuy tinh',
  'thủy tinh',
  'thuỷ tinh',
  'glazing',
  'cua kinh',  // Cửa kính (bỏ dấu)
  'cửa kính',
];

// Từ khóa loại trừ — từ chứa "kính" nhưng KHÔNG phải vật liệu kính
// (vd "đường kính" = diameter)
const GLASS_EXCLUDE_KEYWORDS = [
  'đường kính',
  'duong kinh',
];

/**
 * Kiểm tra tên (material / mesh) có phải là kính hay không.
 */
export function isGlassMaterialName(name?: string | null): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  if (GLASS_EXCLUDE_KEYWORDS.some((kw) => lower.includes(kw))) return false;
  return GLASS_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Nhận diện material kính theo nhiều tiêu chí:
 * 1. Tên mesh chứa từ khóa kính.
 * 2. Tên material chứa từ khóa kính.
 * 3. Material PBR có transmission > 0 (kính thật).
 * 4. Material gốc đã khai báo trong suốt sẵn (transparent + opacity < 1) —
 *    trường hợp phổ biến khi CAD xuất GLB có sẵn thuộc tính kính.
 */
export function isGlassMaterial(
  mat?: THREE.Material | null,
  meshName?: string,
): boolean {
  if (isGlassMaterialName(meshName)) return true;

  if (!mat) return false;
  const m = mat as any;

  if (isGlassMaterialName(m.name)) return true;
  if (typeof m.transmission === 'number' && m.transmission > 0) return true;
  if (m.transparent === true && typeof m.opacity === 'number' && m.opacity < 0.95) return true;

  return false;
}

/**
 * Áp hiệu ứng kính cho material:
 * - Bật transparent + opacity (ưu tiên độ trong suốt gốc của GLB nếu có).
 * - Không ghi depth để các lớp kính / vật thể phía sau hiển thị xuyên qua đúng.
 * - Render 2 mặt (CAD thường xuất panel kính 1 mặt).
 * - Hạ metalness & tắt transmission để đúng kiểu view CAD đơn giản.
 */
export function applyGlassMaterial(
  mat: THREE.Material,
  original?: THREE.Material | null,
): void {
  const orig = (original || mat) as any;
  const origOpacity =
    typeof orig.opacity === 'number' && orig.opacity < 1 ? orig.opacity : undefined;

  const m = mat as any;
  m.transparent = true;
  // Clamp 0.3–0.85: thân kính LUÔN nhìn thấy được. GLB từ CAD thường khai báo opacity rất
  // thấp (0–0.1) → nếu giữ nguyên thì chỉ thấy viền đen (wireframe) mà không thấy vật thể.
  const rawOpacity = origOpacity ?? GLASS_OPACITY;
  m.opacity = Math.min(Math.max(rawOpacity, GLASS_OPACITY), 0.85);
  m.depthWrite = false;
  m.side = THREE.DoubleSide;
  if (typeof m.transmission === 'number') m.transmission = 0;
  if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.2);
  if (typeof m.roughness === 'number') m.roughness = Math.min(m.roughness, 0.15);
}
