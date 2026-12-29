/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * SUY LUẬN DỰ ÁN CỦA PHIẾU GIAO / PHIẾU NHẬN
 *
 * Phiếu giao & phiếu nhận thường được tạo từ mã quét nên phần dự án trên phiếu bị trống
 * (projectCode/projectName = '' hoặc 'UNASSIGNED') trong khi các kiện bên trong hoàn toàn
 * xác định được dự án. Module này tự "load các module bên trong phiếu" rồi dò ra (các) dự án
 * tương ứng — CHỈ trong danh sách dự án CHƯA HOÀN TẤT (entries truyền vào đã lọc sẵn, và ở đây
 * lọc thêm isCompleted).
 *
 * Thứ tự dò (dừng ngay khi tìm thấy):
 *   1. Dự án ghi trực tiếp trên phiếu.
 *   2. Dự án ghi trên từng kiện (projectCode / projectName).
 *   3. id kiện ↔ id module của dự án.
 *   4. Mã module / tên kiện ↔ moduleCode (chuẩn hóa: bỏ đuôi "|N", "#X/Y", "-X/Y", prefix CNC "N.").
 *   5. Dò "mềm": mã module chứa/được chứa trong moduleCode của dự án (khác tiền tố dự án,
 *      ví dụ kiện "BAR01.T3" thuộc module "SHR026_BAR01.T3").
 *   6. Tiền tố mã module chính là mã dự án ("SHR026_BAR01.T3" → dự án SHR026).
 */

import type { ProjectEntry, ShippingOrderItem } from '../types';
import { parseScanInstance } from './scanInstanceUtil';
import { formatProjectCode } from './formatters';

export interface ProjectRef {
  code: string;
  name: string;
}

/** Phiếu giao/nhận ở dạng tối thiểu cần cho việc suy luận dự án */
export interface ResolvableOrder {
  projectCode?: string | null;
  projectName?: string | null;
  items?: ShippingOrderItem[] | null;
}

/** Mã giả — không phải dự án thật */
const INVALID_PROJECT_CODES = new Set(['UNASSIGNED', 'MULTI', 'N/A', 'NA', 'NULL', 'UNDEFINED']);

/** Ký tự phân tách hợp lệ khi dò "mềm" phần đuôi mã module */
const BOUNDARY_CHARS = ['_', '.', '-', '/', ' '];

export interface ProjectIndex {
  entries: ProjectEntry[];
  byId: Map<string, ProjectEntry>;
  byCode: Map<string, ProjectEntry>;
  byName: Map<string, ProjectEntry>;
  /** Mã dự án chưa hoàn tất, sắp xếp theo độ dài giảm dần để dò tiền tố dài nhất trước */
  projectCodes: ProjectRef[];
  /** Cache cho các bước dò tốn kém (theo mã đã chuẩn hóa) */
  softCache: Map<string, ProjectRef | null>;
}

/** Chuẩn hóa mã quét về dạng so sánh được: bỏ đuôi instance, prefix CNC, khoảng trắng, chữ hoa */
export function normalizeScanCode(raw?: string | null): string {
  if (!raw) return '';
  const parsed = parseScanInstance(raw);
  const base = (parsed?.moduleCode || String(raw)).trim();
  return base.toLowerCase().replace(/\s+/g, '');
}

function isUsableProjectCode(code?: string | null): boolean {
  if (!code) return false;
  const upper = String(code).trim().toUpperCase();
  return upper !== '' && !INVALID_PROJECT_CODES.has(upper);
}

export function createProjectIndex(entries?: ProjectEntry[] | null): ProjectIndex {
  const active = (entries || []).filter(e => e && !e.isCompleted);
  const byId = new Map<string, ProjectEntry>();
  const byCode = new Map<string, ProjectEntry>();
  const byName = new Map<string, ProjectEntry>();

  for (const e of active) {
    if (e.id) byId.set(e.id, e);
    const code = normalizeScanCode(e.moduleCode);
    if (code && !byCode.has(code)) byCode.set(code, e);
    // Tên hiển thị của module (order item có thể lưu tên thay cho mã)
    const name = normalizeScanCode(e.displayName);
    if (name && !byName.has(name)) byName.set(name, e);
  }

  const codeMap = new Map<string, ProjectRef>();
  for (const e of active) {
    if (!isUsableProjectCode(e.projectCode)) continue;
    const code = String(e.projectCode).trim();
    if (!codeMap.has(code)) {
      codeMap.set(code, { code, name: e.projectName || formatProjectCode(code) });
    }
  }

  const projectCodes = Array.from(codeMap.values()).sort(
    (a, b) => normalizeScanCode(b.code).length - normalizeScanCode(a.code).length
  );

  return { entries: active, byId, byCode, byName, projectCodes, softCache: new Map() };
}

function toIndex(source?: ProjectEntry[] | ProjectIndex | null): ProjectIndex {
  if (source && typeof (source as ProjectIndex).byCode !== 'undefined') return source as ProjectIndex;
  return createProjectIndex(source as ProjectEntry[] | undefined);
}

/** So khớp "mềm" khi 2 mã lệch nhau phần tiền tố dự án / cụm chi tiết: "BAR01.T3" ∈ "SHR026_BAR01.T3" */
function softMatch(longer: string, shorter: string): boolean {
  if (!longer || !shorter || longer === shorter) return false;
  if (shorter.length < 4) return false;
  if (!longer.endsWith(shorter)) return false;
  const boundary = longer[longer.length - shorter.length - 1];
  return BOUNDARY_CHARS.includes(boundary);
}

function entryToRef(entry: ProjectEntry): ProjectRef | null {
  if (!isUsableProjectCode(entry.projectCode)) return null;
  return {
    code: String(entry.projectCode).trim(),
    name: entry.projectName || formatProjectCode(String(entry.projectCode)),
  };
}

/** Dự án suy ra từ mã dự án nằm ngay trong tiền tố mã module (ví dụ SHR026_BAR01.T3 → SHR026) */
function projectFromCodePrefix(base: string, index: ProjectIndex): ProjectRef | null {
  for (const ref of index.projectCodes) {
    const norm = normalizeScanCode(ref.code);
    if (!norm || norm.length < 3) continue;
    if (!base.startsWith(norm)) continue;
    const boundary = base[norm.length];
    if (boundary === undefined || BOUNDARY_CHARS.includes(boundary)) return ref;
  }
  return null;
}

/** Tìm dự án của một kiện dựa trên thông tin đã lưu trên kiện và mã module bên trong */
export function resolveItemProject(
  item: ShippingOrderItem | null | undefined,
  source?: ProjectEntry[] | ProjectIndex | null,
): ProjectRef | null {
  if (!item) return null;
  const index = toIndex(source);

  // 1. Dự án ghi trực tiếp trên kiện
  if (isUsableProjectCode(item.projectCode)) {
    const code = String(item.projectCode).trim();
    const entry = index.entries.find(e => e.projectCode === code);
    return { code, name: item.projectName || entry?.projectName || formatProjectCode(code) };
  }
  // Kiện chỉ có tên dự án (không có mã)
  if (item.projectName) {
    const wanted = normalizeScanCode(item.projectName);
    const entry = index.entries.find(e => normalizeScanCode(e.projectName) === wanted);
    const ref = entry ? entryToRef(entry) : null;
    if (ref) return ref;
  }

  // 2. Khớp theo id module
  if (item.id) {
    const entry = index.byId.get(item.id);
    const ref = entry ? entryToRef(entry) : null;
    if (ref) return ref;
  }

  const rawCandidates = [item.moduleCode, item.name].map(v => (v || '').trim()).filter(Boolean);

  // 3. Khớp chính xác theo mã module / tên kiện đã chuẩn hóa
  for (const raw of rawCandidates) {
    const key = normalizeScanCode(raw);
    if (!key) continue;
    const entry = index.byCode.get(key) || index.byName.get(key);
    const ref = entry ? entryToRef(entry) : null;
    if (ref) return ref;
  }

  // 4. Dò "mềm" (khác tiền tố dự án) + 5. suy ra dự án từ tiền tố mã module
  for (const raw of rawCandidates) {
    const key = normalizeScanCode(raw);
    if (!key) continue;
    if (index.softCache.has(key)) {
      const cached = index.softCache.get(key);
      if (cached) return cached;
      continue;
    }
    let ref: ProjectRef | null = null;
    for (const entry of index.entries) {
      const entryCode = normalizeScanCode(entry.moduleCode);
      if (softMatch(entryCode, key) || softMatch(key, entryCode)) {
        ref = entryToRef(entry);
        break;
      }
    }
    if (!ref) ref = projectFromCodePrefix(key, index);
    index.softCache.set(key, ref);
    if (ref) return ref;
  }

  return null;
}

/** Đưa kiện về danh sách mã/tên cần dò (giữ nguyên shape để dùng chung với order) */
function orderItemCandidates(order: ResolvableOrder): ShippingOrderItem[] {
  return (order.items || []).filter(Boolean) as ShippingOrderItem[];
}

function orderCandidates(order: ResolvableOrder, index: ProjectIndex): ProjectRef[] {
  const found = new Map<string, ProjectRef>();

  const push = (ref: ProjectRef | null) => {
    if (!ref) return;
    if (!found.has(ref.code)) found.set(ref.code, ref);
  };

  // 1. Dự án ghi trên phiếu
  if (isUsableProjectCode(order.projectCode)) {
    const code = String(order.projectCode).trim();
    const entry = index.entries.find(e => e.projectCode === code);
    push({ code, name: order.projectName || entry?.projectName || formatProjectCode(code) });
  }

  // 2. Dò theo từng kiện bên trong phiếu
  for (const item of orderItemCandidates(order)) push(resolveItemProject(item, index));

  return Array.from(found.values());
}

/**
 * Suy ra (các) dự án của một phiếu giao/nhận — CHỈ gồm dự án CHƯA HOÀN TẤT.
 * `entries` là danh sách module của các dự án đang xử lý (App truyền activeProjectEntries),
 * cũng có thể truyền sẵn một ProjectIndex để tái sử dụng.
 */
export function resolveOrderProjects(
  order: ResolvableOrder | null | undefined,
  entries?: ProjectEntry[] | ProjectIndex | null,
): ProjectRef[] {
  if (!order) return [];
  const index = toIndex(entries);
  return orderCandidates(order, index);
}

/**
 * Danh sách dự án để CHỌN GÁN cho phiếu khi không suy luận được.
 * Ưu tiên dự án suy ra từ các kiện bên trong, phần còn lại là toàn bộ dự án chưa hoàn tất.
 */
export function orderProjectCandidates(
  order: ResolvableOrder | null | undefined,
  entries?: ProjectEntry[] | ProjectIndex | null,
): ProjectRef[] {
  const index = toIndex(entries);
  const derived = order ? orderCandidates(order, index) : [];
  const seen = new Set(derived.map(p => p.code));
  const rest = index.projectCodes.filter(p => !seen.has(p.code));
  return [...derived, ...rest];
}
