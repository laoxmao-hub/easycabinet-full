/**
 * Formats project code for display.
 * Example: MED026_BLDG1_2240 -> MED026_BLDG1
 * It removes the ID suffix (the part after the last underscore when there are 3 or more parts).
 */
export function formatProjectCode(code: string | undefined | null): string {
 if (!code) return '';
 const parts = code.split('_');
 if (parts.length >= 3) {
 return parts.slice(0, 2).join('_');
 }
 return code;
}

/**
 * Formats project name for display.
 * Example: ELM026_ELMB1_4445 -> ELM026_ELMB1
 * It removes the ID suffix if it has 3 or more parts separated by underscores.
 */
export function formatProjectName(name: string | undefined | null): string {
 if (!name) return '';
 const parts = name.split('_');
 if (parts.length >= 3) {
 return parts.slice(0, 2).join('_');
 }
 return name;
}

// Color palette for project groups
const GROUP_COLORS = [
 { bg: 'bg-indigo-100', text: 'text-indigo-700', border: 'border-indigo-200', dot: 'bg-indigo-500' },
 { bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
 { bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-500' },
 { bg: 'bg-rose-100', text: 'text-rose-700', border: 'border-rose-200', dot: 'bg-rose-500' },
 { bg: 'bg-cyan-100', text: 'text-cyan-700', border: 'border-cyan-200', dot: 'bg-cyan-500' },
 { bg: 'bg-violet-100', text: 'text-violet-700', border: 'border-violet-200', dot: 'bg-violet-500' },
 { bg: 'bg-orange-100', text: 'text-orange-700', border: 'border-orange-200', dot: 'bg-orange-500' },
 { bg: 'bg-pink-100', text: 'text-pink-700', border: 'border-pink-200', dot: 'bg-pink-500' },
 { bg: 'bg-teal-100', text: 'text-teal-700', border: 'border-teal-200', dot: 'bg-teal-500' },
 { bg: 'bg-sky-100', text: 'text-sky-700', border: 'border-sky-200', dot: 'bg-sky-500' },
];

export type DisplayUnit = 'mm' | 'inch';

/**
 * Convert mm to inch (1 inch = 25.4 mm)
 */
export function mmToInch(mm: number): number {
  return mm / 25.4;
}

const groupColorCache: Record<string, typeof GROUP_COLORS[0]> = {};

export function getProjectGroupColor(groupCode: string): typeof GROUP_COLORS[0] {
 if (!groupCode) return { bg: 'bg-slate-100', text: 'text-slate-500', border: 'border-slate-200', dot: 'bg-slate-400' };
 if (groupColorCache[groupCode]) return groupColorCache[groupCode];
 let hash = 0;
 for (let i = 0; i < groupCode.length; i++) {
   hash = ((hash << 5) - hash + groupCode.charCodeAt(i)) | 0;
 }
 const color = GROUP_COLORS[Math.abs(hash) % GROUP_COLORS.length];
 groupColorCache[groupCode] = color;
 return color;
}

/* ---- Bổ sung cho phân hệ Kho: tìm kiếm không dấu, làm tròn 1 chữ số ---- */

/**
 * Chuẩn hóa chuỗi để tìm kiếm không dấu: bỏ dấu tiếng Việt (kể cả đ → d), lowercase, gộp khoảng trắng.
 * Dùng cho mọi ô autocomplete/tìm kiếm để người dùng gõ "van ep" vẫn khớp "Ván Ép", "dai" khớp "Đài".
 * Khác normalizeMaterialName (materialMatch.ts): helper này GIỮ ký tự đặc biệt (vd "_")
 * nên dùng được cho cả mã dự án/vật tư ("CFS026" vẫn như cũ).
 */
/** Tách chữ thành các từ (không dấu, chữ thường); từ dính số như "12mm", "1m" tách thêm "12"+"mm", "1"+"m" */
function tachTu(s: string): string[] {
  const goc = normalizeSearchText(s).split(/[^a-z0-9]+/).filter(Boolean);
  const ra = new Set<string>();
  goc.forEach(w => {
    ra.add(w);
    (w.match(/[a-z]+|[0-9]+/g) || []).forEach(x => ra.add(x));
  });
  return [...ra];
}

/** Một từ gõ khớp một từ trong dữ liệu: khớp phần đầu từ; số phải khớp trọn số ("2" không khớp "12mm" hay "25") */
function khopTu(q: string, w: string): boolean {
  if (!w.startsWith(q)) return false;
  return !(/[0-9]$/.test(q) && /[0-9]/.test(w.charAt(q.length)));
}

/**
 * Điểm tìm kiếm theo từng từ (không dấu, không phân biệt hoa thường): -1 là không khớp.
 * Mọi từ gõ vào phải khớp phần đầu một từ trong các trường (không cần đúng thứ tự); số phải khớp trọn số.
 * Điểm cao hơn khi cụm gõ vào đứng liền nhau đúng thứ tự (VD "2 mặt") và khi từ khớp trọn.
 * Dùng chung cho mọi ô tìm vật tư để kết quả giống nhau ở Đề nghị vật tư, Kho, Danh mục vật tư.
 */
export function diemTuKhoa(truong: Array<string | number | undefined | null>, tuKhoa: string | undefined | null): number {
  const q = normalizeSearchText(tuKhoa).split(/[^a-z0-9]+/).filter(Boolean);
  if (!q.length) return 0;
  const cacTruong = truong.filter(x => x !== undefined && x !== null && String(x).trim() !== '').map(x => String(x));
  const tu = new Set<string>();
  cacTruong.forEach(t => tachTu(t).forEach(w => tu.add(w)));
  const dsTu = [...tu];
  let diem = 0;
  for (const t of q) {
    if (!dsTu.some(w => khopTu(t, w))) return -1;
    if (tu.has(t)) diem += 10;
  }
  // Cụm liền nhau đúng thứ tự trong cùng một trường: cả cụm +100, mỗi cặp từ liền nhau +30 (VD "2 mặt")
  const chuoiTu = cacTruong.map(t => normalizeSearchText(t).split(/[^a-z0-9]+/).filter(Boolean));
  if (q.length > 1) {
    const caCum = chuoiTu.some(w => w.some((_, i) => q.every((t, j) => w[i + j] !== undefined && khopTu(t, w[i + j]))));
    if (caCum) diem += 100;
    for (let i = 0; i < q.length - 1; i++) {
      if (chuoiTu.some(w => w.some((x, k) => khopTu(q[i], x) && w[k + 1] !== undefined && khopTu(q[i + 1], w[k + 1])))) diem += 30;
    }
  }
  return diem;
}

/** Có khớp từ khoá (xem diemTuKhoa) */
export function khopTuKhoa(truong: Array<string | number | undefined | null>, tuKhoa: string | undefined | null): boolean {
  return diemTuKhoa(truong, tuKhoa) >= 0;
}

export function normalizeSearchText(s: string | undefined | null): string {
 return (s || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/\s+/g, ' ')
  .trim();
}

/**
 * So khớp autocomplete ƯU TIÊN ĐÚNG KEY (giữ dấu) trước, rồi mới fallback so không dấu.
 * Trả về 3 mức: 'exact' (khớp chính xác), 'contains' (chứa), null (không khớp).
 * Ví dụ gõ "ván" → khớp chính xác "Ván" thắng mọi kết quả chỉ khớp không dấu "van".
 */
export type AccentMatch = 'exact' | 'contains' | null;

export function matchSearchText(
 target: string | undefined | null,
 query: string | undefined | null,
): AccentMatch {
 const t = (target || '').replace(/\s+/g, ' ').trim().toLowerCase();
 const q = (query || '').replace(/\s+/g, ' ').trim().toLowerCase();
 if (!q) return 'contains'; // không có từ khóa → khớp mọi thứ (mức thấp nhất)
 if (t.includes(q)) return 'exact';
 return normalizeSearchText(t).includes(normalizeSearchText(q))
  ? 'contains'
  : null;
}

/**
 * Lọc + xếp hạng danh sách autocomplete: mục KHỚP ĐÚNG KEY (giữ dấu, gồm cả "chứa")
 * đứng trước, sau đó mới đến mục chỉ khớp không dấu. Mỗi nhóm giữ thứ tự gốc.
 */
export function rankSearchMatches<T>(
 items: T[],
 query: string | undefined | null,
 getText: (item: T) => string | (string | undefined | null)[],
): T[] {
 const q = (query || '').trim();
 if (!q) return items;
 return items
  .map((item) => {
   const raw = getText(item);
   const texts = (Array.isArray(raw) ? raw : [raw]) as (
    | string
    | undefined
    | null
   )[];
   const levels = texts.map((t) => matchSearchText(t, q));
   // Mức tốt nhất của item: exact > contains > null (exact = 0, contains = 1)
   const best = levels.some((l) => l === 'exact')
    ? 0
    : levels.some((l) => l === 'contains')
     ? 1
     : 2;
   return { item, best, miss: best === 2 };
  })
  .filter((x) => !x.miss)
  .sort((a, b) => a.best - b.best)
  .map((x) => x.item);
}

/**
 * Làm tròn số lượng vật tư về 1 đơn vị thập phân (VD: 17.0000000001 → 17, 15.3 → 15.3).
 * Dùng cho MỌI phép tính ghi tồn kho (nhập/xuất/duyệt/kiểm kê/điều chỉnh) để chống lỗi số thực.
 */
export function round1(n: number | undefined | null): number {
 const v = Number(n) || 0;
 return Math.round(v * 10) / 10;
}

/**
 * Format số lượng vật tư để hiển thị: làm tròn 1 đơn vị thập phân,
 * số nguyên hiển thị không dấu thập phân (17 → "17"), lẻ giữ 1 chữ số (15.3 → "15.3").
 */
export function fmt1(n: number | undefined | null): string {
 const v = round1(n);
 return Number.isInteger(v) ? String(v) : v.toFixed(1);
}


/** mm → chuỗi theo đơn vị hiển thị */
export function formatDim(mmValue: number | undefined | null, unit: DisplayUnit): string {
  const v = mmValue || 0;
  if (unit === 'inch') return mmToInch(v).toFixed(1);
  return String(v);
}

/** Kích thước W x D x H theo đơn vị hiển thị */
export function formatDimensions(
  w: number | undefined | null,
  d: number | undefined | null,
  h: number | undefined | null,
  unit: DisplayUnit,
  separator: string = 'x',
): string {
  return `${formatDim(w, unit)}${separator}${formatDim(d, unit)}${separator}${formatDim(h, unit)}`;
}
