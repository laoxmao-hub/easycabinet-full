/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';

/** Collection lưu các phiếu PKL (Excel đóng gói) đã tải lên. */
export const PKL_UPLOADS_COLLECTION = 'pkl_uploads';

export interface PklUploadItem {
  /** Khoá nghiệp vụ: mã dự án + cụm + tên kiện (đã chuẩn hoá). */
  key: string;
  name: string;
  cluster: string;
  projectCode: string;
  projectName: string;
  type: string;
  d: string;
  w: string;
  h: string;
  weight: number | null;
}

export interface PklUpload {
  id?: string;
  fileName: string;
  fileUrl: string;
  filePublicId: string;
  projectCodes: string[];
  projectNames: string[];
  totalItems: number;
  items: PklUploadItem[];
  uploadedBy: string;
  uploadedByEmail: string;
  uploadedAt: any;
}

export interface ParsedPklUpload {
  fileName: string;
  items: PklUploadItem[];
  projectCodes: string[];
  projectNames: string[];
  totalItems: number;
}

/** Chuẩn hoá text để so khớp: bỏ dấu, viết hoa, gộp khoảng trắng. */
export function normalizePlanText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function compactHeader(value: unknown): string {
  return normalizePlanText(value).replace(/[^A-Z0-9]/g, '');
}

/** Khoá của một dòng kiện trong phiếu PKL đã up. */
export function planItemKey(projectCode: string, cluster: string, name: string): string {
  return [projectCode, cluster, name].map(normalizePlanText).join('|');
}

/**
 * Các biến thể tên kiện dùng khi so khớp:
 * - tên gốc, ví dụ "BCOA1_BẾP.T7 #1/2"
 * - tên bỏ hậu tố instance "#1/2" → "BCOA1_BẾP.T7"
 */
export function planNameVariants(name: string): string[] {
  const raw = normalizePlanText(name);
  if (!raw) return [];
  const noPair = raw.replace(/\s*#\d+\s*\/\s*\d+\s*$/, '').trim();
  const noSingle = raw.replace(/\s*#\d+\s*$/, '').trim();
  return [...new Set([raw, noPair, noSingle].filter(Boolean))];
}

export interface PlanQuery {
  name: string;
  cluster?: string;
  projectCode?: string;
}

/** Hai tên kiện trùng nhau khi bỏ qua hậu tố instance (#X/Y, #X) ở cả hai phía. */
function planNamesOverlap(a: string, b: string): boolean {
  const aVariants = planNameVariants(a);
  const bVariants = planNameVariants(b);
  return aVariants.some((name) => bVariants.includes(name));
}

/** Tìm dòng kiện tương ứng trong phiếu PKL đã up (ưu tiên khớp cả cụm + dự án). */
export function findPlanMatch(items: PklUploadItem[] | undefined, query: PlanQuery): PklUploadItem | null {
  if (!items || items.length === 0) return null;
  const names = planNameVariants(query.name);
  if (names.length === 0) return null;

  const cluster = normalizePlanText(query.cluster);
  const project = normalizePlanText(query.projectCode);

  const candidates = items.filter((it) =>
    planNameVariants(it.name).some((variant) => names.includes(variant)),
  );
  if (candidates.length === 0) return null;

  return (
    candidates.find(
      (it) => normalizePlanText(it.projectCode) === project && normalizePlanText(it.cluster) === cluster,
    ) ||
    candidates.find((it) => normalizePlanText(it.cluster) === cluster) ||
    candidates.find((it) => normalizePlanText(it.projectCode) === project) ||
    candidates[0]
  );
}

export interface PlanLoadedEntry {
  id?: string;
  name: string;
  cluster?: string;
  projectCode?: string;
  /** Khoá dòng trong phiếu PKL đã up (nếu đã xác định lúc xếp kiện). */
  planKey?: string;
  /** Kiện không có trong phiếu PKL đã up nhưng vẫn được xếp lên xe. */
  outsidePlan?: boolean;
  rawQR?: string;
}

export interface PlanStatRow {
  key: string;
  item: PklUploadItem | null;
  name: string;
  cluster: string;
  projectCode: string;
  dimensions: string;
  status: 'loaded' | 'pending' | 'extra';
}

export interface PlanStats {
  total: number;
  loaded: number;
  remaining: number;
  extras: PlanStatRow[];
  rows: PlanStatRow[];
}

/**
 * Đối chiếu các kiện đã xếp lên xe với danh sách kiện trong phiếu PKL đã up.
 * Mỗi dòng trong file chỉ được tính 1 lần để không đếm trùng khi có nhiều kiện trùng tên.
 */
export function computePlanStats(items: PklUploadItem[], entries: PlanLoadedEntry[]): PlanStats {
  const consumed = new Set<number>();
  const extras: PlanLoadedEntry[] = [];

  const uniqueEntries: PlanLoadedEntry[] = [];
  const seen = new Set<string>();
  entries.forEach((entry) => {
    const identity = `${entry.id || ''}|${entry.rawQR || ''}|${entry.name}`.toLowerCase();
    if (seen.has(identity)) return;
    seen.add(identity);
    uniqueEntries.push(entry);
  });

  uniqueEntries.forEach((entry) => {
    const names = planNameVariants(entry.name);
    let foundIndex = -1;

    if (entry.planKey) {
      foundIndex = items.findIndex((item, index) => !consumed.has(index) && item.key === entry.planKey);
    }

    if (foundIndex === -1 && names.length > 0) {
      const candidates = items
        .map((item, index) => ({ item, index }))
        .filter(({ item, index }) => !consumed.has(index) && names.some((name) => planNamesOverlap(name, item.name)));
      const picked =
        candidates.find(
          ({ item }) =>
            normalizePlanText(item.cluster) === normalizePlanText(entry.cluster) &&
            normalizePlanText(item.projectCode) === normalizePlanText(entry.projectCode),
        ) ||
        candidates.find(({ item }) => normalizePlanText(item.cluster) === normalizePlanText(entry.cluster)) ||
        candidates.find(({ item }) => normalizePlanText(item.projectCode) === normalizePlanText(entry.projectCode)) ||
        candidates[0];
      if (picked) foundIndex = picked.index;
    }

    if (foundIndex === -1) extras.push(entry);
    else consumed.add(foundIndex);
  });

  const total = items.length;
  const loaded = consumed.size;

  const planRows: PlanStatRow[] = items.map((item, index) => ({
    key: `${item.key}#${index}`,
    item,
    name: item.name,
    cluster: item.cluster,
    projectCode: item.projectCode,
    dimensions: [item.d, item.w, item.h].filter(Boolean).join(' × '),
    status: consumed.has(index) ? 'loaded' : 'pending',
  }));

  const extraRows: PlanStatRow[] = extras.map((entry, index) => ({
    key: `extra-${index}-${entry.id || entry.name}`,
    item: null,
    name: entry.name,
    cluster: entry.cluster || '',
    projectCode: entry.projectCode || '',
    dimensions: '',
    status: 'extra',
  }));

  return {
    total,
    loaded,
    remaining: Math.max(total - loaded, 0),
    extras: extraRows,
    rows: [...planRows, ...extraRows],
  };
}

function findColumn(headers: string[], matcher: (key: string) => boolean): number {
  return headers.findIndex((h) => matcher(compactHeader(h)));
}

function pick(row: any[], index: number): string {
  if (index < 0 || index >= row.length) return '';
  const value = row[index];
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/**
 * Đọc file Excel xuất từ trang Đóng gói ("Phiếu Đóng Gói").
 * Cột bắt buộc: TÊN KIỆN. Các cột còn lại tự dò theo tiêu đề:
 * MÃ DỰ ÁN, TÊN DỰ ÁN, TÊN CỤM, TÊN TYPE, D (mm), W (mm), H (mm), CÂN NẠNG (kg).
 */
export async function parsePackingExcelFile(file: File): Promise<ParsedPklUpload> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('File Excel không có sheet dữ liệu nào.');

  const rows = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[sheetName], {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });

  const headerRowIndex = rows.findIndex((row) => {
    if (!Array.isArray(row)) return false;
    return row.some((cell) => {
      const key = compactHeader(cell);
      return key.includes('TENKIEN') || key === 'KIEN';
    });
  });

  if (headerRowIndex === -1) {
    throw new Error(
      'Không tìm thấy cột "TÊN KIỆN" trong file. Hãy dùng file Excel xuất từ trang Đóng gói (nút Xuất Excel phiếu đóng gói).',
    );
  }

  const headers = (rows[headerRowIndex] || []).map((cell) => String(cell ?? ''));
  const nameIdx = findColumn(headers, (k) => k.includes('TENKIEN') || k === 'KIEN');
  const clusterIdx = findColumn(headers, (k) => k.includes('CUM'));
  const projectCodeIdx = findColumn(headers, (k) => k.includes('MADUAN') || k.includes('PROJECTCODE'));
  const projectNameIdx = findColumn(headers, (k) => k.includes('TENDUAN') || k.includes('PROJECTNAME'));
  const typeIdx = findColumn(headers, (k) => k.includes('TYPE'));
  const dIdx = findColumn(headers, (k) => k === 'DMM' || k === 'D');
  const wIdx = findColumn(headers, (k) => k === 'WMM' || k === 'W');
  const hIdx = findColumn(headers, (k) => k === 'HMM' || k === 'H');
  const weightIdx = findColumn(headers, (k) => k.includes('CANNANG') || k.includes('WEIGHT'));

  if (nameIdx === -1) throw new Error('File Excel không có cột "TÊN KIỆN".');

  const items: PklUploadItem[] = [];
  const projectCodes: string[] = [];
  const projectNames: string[] = [];
  let fallbackProjectCode = '';
  let fallbackProjectName = '';

  for (let r = headerRowIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const name = pick(row, nameIdx);
    if (!name) continue;
    const nameKey = compactHeader(name);
    if (nameKey.includes('TENKIEN')) continue; // dòng tiêu đề lặp lại

    const projectCode = pick(row, projectCodeIdx) || fallbackProjectCode;
    const projectName = pick(row, projectNameIdx) || fallbackProjectName;
    if (!fallbackProjectCode && projectCode) fallbackProjectCode = projectCode;
    if (!fallbackProjectName && projectName) fallbackProjectName = projectName;

    const cluster = pick(row, clusterIdx);
    const weightRaw = pick(row, weightIdx).replace(/,/g, '.').replace(/[^\d.]/g, '');
    const weight = weightRaw ? Number(weightRaw) : null;

    items.push({
      key: planItemKey(projectCode, cluster, name),
      name,
      cluster,
      projectCode,
      projectName,
      type: pick(row, typeIdx),
      d: pick(row, dIdx),
      w: pick(row, wIdx),
      h: pick(row, hIdx),
      weight: Number.isFinite(weight as number) ? weight : null,
    });

    if (projectCode && !projectCodes.includes(projectCode)) projectCodes.push(projectCode);
    if (projectName && !projectNames.includes(projectName)) projectNames.push(projectName);
  }

  if (items.length === 0) {
    throw new Error('File Excel không có dòng kiện nào hợp lệ (cột "TÊN KIỆN" đang trống).');
  }

  return {
    fileName: file.name,
    items,
    projectCodes,
    projectNames,
    totalItems: items.length,
  };
}
