/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * projectStats.ts — Thống kê gọn nhẹ theo dự án, thay cho cache toàn bộ collection.
 *
 * Mỗi dự án có 1 doc `project_stats/{configId}`:
 *   { projectName, projectCode, projectOrder, isCompleted, totalModules,
 *     totalQuantity, whitePassed, paintPassed, finishPassed, packPassed,
 *     updatedAt }
 * Doc này do Cloud Function `onModuleWritten` tự ghi (set merge) mỗi khi module
 * thay đổi → client CHỈ ĐỌC, không ghi (tránh lệch số liệu).
 *
 * Cache localStorage giữ TỔNG HỢP các doc (mỗi doc ~200 bytes → 100 dự án ~20KB,
 * không thể đầy quota). TTL dài vì server luôn tự cập nhật đằng sau.
 */

import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from './firebase';

export interface ProjectStat {
  configId: string;
  projectName: string;
  projectCode: string;
  projectOrder?: number;
  isCompleted: boolean;
  totalModules: number;
  totalQuantity: number;
  whitePassed: number;
  paintPassed: number;
  finishPassed: number;
  packPassed: number;
  /** Tổng đã nhận (min(quantity, receivedQuantity) mọi module) — cột "Tiến độ nhận" */
  receivedTotal?: number;
  /** Trạng thái mới nhất của dự án (từ statusHistory) — cột "Trạng thái" */
  latestStatus?: string;
  /** Nhóm khách hàng (mã dự án cha) — cột "Nhóm" bảng dự án.
   *  Đồng bộ từ collection `customers` bởi Cloud Function onCustomerWritten. */
  groupCode?: string;
  /** Thứ tự của nhóm trong danh sách nhóm — dùng sắp xếp dự án hoàn tất theo nhóm
   *  mà không cần tải collection `customers`. */
  groupOrder?: number | null;
  /** Số instance QC FAIL từng stage (trang Thống kê hiển thị ngay khi chưa load modules) */
  whiteFailed?: number;
  paintFailed?: number;
  finishFailed?: number;
  packFailed?: number;
  updatedAt?: number;
}

const STATS_CACHE_KEY = 'easycabinet_stats_cache';
const STATS_TTL_MS = 24 * 60 * 60 * 1000; // 24h — server tự cập nhật nên TTL dài an toàn

// --- Cache tổng hợp (nhỏ, an toàn quota) ---

function readStatsCache(): ProjectStat[] | null {
  try {
    const raw = localStorage.getItem(STATS_CACHE_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw);
    if (!Array.isArray(payload?.stats)) return null;
    return payload.stats;
  } catch { return null; }
}

function writeStatsCache(stats: ProjectStat[]) {
  try {
    localStorage.setItem(STATS_CACHE_KEY, JSON.stringify({ ts: Date.now(), stats }));
  } catch { /* quota — bỏ qua, cache chỉ là tối ưu */ }
}

export function readCachedStats(): ProjectStat[] {
  return readStatsCache() || [];
}

export function hasFreshStatsCache(): boolean {
  try {
    const raw = localStorage.getItem(STATS_CACHE_KEY);
    if (!raw) return false;
    const ts = JSON.parse(raw)?.ts || 0;
    return Date.now() - ts <= STATS_TTL_MS;
  } catch { return false; }
}

// --- Fetch từ Firestore ---

/** Tải toàn bộ doc project_stats (mỗi doc ~200B — 1 getDocs cho cả app). */
export async function fetchAllProjectStats(): Promise<ProjectStat[]> {
  const snap = await getDocs(collection(db, 'project_stats'));
  const stats: ProjectStat[] = snap.docs.map(d => ({
    configId: d.id,
    ...(d.data() as Omit<ProjectStat, 'configId'>),
  }));
  // GIỮ THỨ TỰ NGƯỜI DÙNG VỪA ĐẶT trong cache.
  //
  // `project_stats` được Cloud Function `onProjectConfigWritten` đồng bộ, nên
  // sau lúc kéo-thả, server còn giữ projectOrder CŨ vài giây. Nếu ghi đè cache
  // bằng giá trị server, F5 lại hiện thứ tự cũ → dự án nhảy chỗ rồi mới đúng.
  // Giữ giá trị đã set trong cache (patchCachedProjectOrder) là nguồn đúng hơn.
  const cachedById = new Map((readStatsCache() || []).map(s => [s.configId, s.projectOrder]));
  stats.forEach(s => {
    const local = cachedById.get(s.configId);
    if (local != null) s.projectOrder = local;
  });
  writeStatsCache(stats);
  return stats;
}

/**
 * Tải 1 doc thống kê (dùng khi cần cập nhật 1 dự án cụ thể, vd sau khi ghi module).
 * Trả về null nếu doc chưa tồn tại.
 */
export async function fetchProjectStat(configId: string): Promise<ProjectStat | null> {
  const snap = await getDoc(doc(db, 'project_stats', configId));
  if (!snap.exists()) return null;
  const stat: ProjectStat = { configId: snap.id, ...(snap.data() as Omit<ProjectStat, 'configId'>) };
  // Cập nhật cache tại chỗ (không fetch lại toàn bộ)
  const cached = readStatsCache() || [];
  const idx = cached.findIndex(s => s.configId === configId);
  if (idx >= 0) cached[idx] = stat; else cached.push(stat);
  writeStatsCache(cached);
  return stat;
}

/**
 * Ghi thẳng `projectOrder` mới của một danh sách dự án vào cache.
 *
 * BẮT BUỘC sau khi kéo-thả sắp xếp dự án. Cloud Function `onProjectConfigWritten`
 * chỉ đồng bộ `projectOrder` xuống project_stats, còn cache localStorage đọc lúc
 * F5 thì không tự biết → F5 hiện thứ tự CŨ, vài giây sau dữ liệu mới về mới
 * nhảy sang thứ tự mới. Ghi cache tại chỗ ở đây làm F5 ra đúng ngay.
 *
 * Gọi được trước khi Firestore kịp đồng bộ: giá trị chỉ tồn tại ở cache và sẽ
 * bị thay bằng dữ liệu server ngay sau đó.
 */
export function patchCachedProjectOrder(orders: Record<string, number>): void {
  try {
    const cached = readStatsCache();
    if (!cached || cached.length === 0) return;
    let changed = false;
    for (const s of cached) {
      const next = orders[s.configId];
      if (next != null && s.projectOrder !== next) {
        s.projectOrder = next;
        changed = true;
      }
    }
    if (changed) writeStatsCache(cached);
  } catch { /* ignore — cache chỉ là tối ưu */ }
}
