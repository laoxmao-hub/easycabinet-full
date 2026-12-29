/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * personalDelivery.ts — Bộ đếm GIAO NHẬN theo dự án cho trang Cá nhân.
 *
 * Trang Cá nhân (mod_thongke) cần nhìn nhanh dự án nào còn hàng chưa giao nhận.
 * Quy tắc tính giữ ĐÚNG như cột "Giao nhận" ở Danh sách dự án để hai nơi ra cùng
 * một con số:
 *  - Chỉ lấy dự án ĐANG HOẠT ĐỘNG (bỏ dự án đã hoàn tất).
 *  - Bỏ dòng phụ kiện (`PK-` / classification "Phụ kiện") — không thuộc luồng
 *    giao nhận cấu kiện.
 *  - Đã nhận = tổng min(quantity, receivedQuantity) từng dòng.
 *  - Dự án còn nhiều hàng chưa nhận xếp lên đầu.
 */

import type { ProjectEntry } from '../types';

export type DeliveryStatus = 'done' | 'partial' | 'pending';

export interface ProjectDeliveryRow {
  code: string;
  name: string;
  /** Tổng cấu kiện phải giao nhận */
  total: number;
  /** Số đã nhận (đã chặn trần theo quantity) */
  received: number;
  /** Số còn lại */
  remaining: number;
  /** Tiến độ 0..100 (%) */
  percent: number;
  status: DeliveryStatus;
}

/** Dòng phụ kiện — không tính vào tiến độ giao nhận cấu kiện */
function isAccessoryLine(entry: ProjectEntry): boolean {
  return (
    (entry.classification as string) === 'Phụ kiện' ||
    (entry.moduleCode || '').startsWith('PK-')
  );
}

/**
 * Dựng danh sách bộ đếm giao nhận cho các dự án đang hoạt động.
 * Dự án chưa có cấu kiện (tổng = 0) cũng bị bỏ — không có gì để kiểm soát.
 */
export function buildActiveDeliveryRows(
  entries: ProjectEntry[] = [],
): ProjectDeliveryRow[] {
  const byProject = new Map<string, ProjectEntry[]>();
  for (const entry of entries) {
    const code = (entry.projectCode || '').trim();
    if (!code) continue;
    const list = byProject.get(code);
    if (list) list.push(entry);
    else byProject.set(code, [entry]);
  }

  const rows: ProjectDeliveryRow[] = [];
  for (const [code, list] of byProject) {
    // Dự án đã hoàn tất → không cần kiểm soát giao nhận nữa
    if (list.some((e) => e.isCompleted)) continue;

    const lines = list.filter((e) => !isAccessoryLine(e));
    const total = lines.reduce((acc, e) => acc + (Number(e.quantity) || 0), 0);
    if (total <= 0) continue;

    const received = lines.reduce(
      (acc, e) =>
        acc +
        Math.min(Number(e.quantity) || 0, Number(e.receivedQuantity) || 0),
      0,
    );
    const safeReceived = Math.min(received, total);
    const remaining = Math.max(0, total - safeReceived);
    rows.push({
      code,
      name: list[0]?.projectName || code,
      total,
      received: safeReceived,
      remaining,
      percent: Math.min(100, Math.round((safeReceived / total) * 100)),
      status:
        safeReceived >= total
          ? 'done'
          : safeReceived > 0
            ? 'partial'
            : 'pending',
    });
  }

  return rows.sort(
    (a, b) =>
      b.remaining - a.remaining ||
      String(a.code || '').localeCompare(String(b.code || ''), 'vi', { numeric: true }),
  );
}

/** Một dòng cấu kiện trong modal "kiện đã giao / còn thiếu" của 1 dự án. */
export interface ProjectDeliveryItem {
  id: string;
  moduleCode: string;
  cluster: string;
  quantity: number;
  /** Số đã giao (đã chặn trần theo quantity) */
  delivered: number;
  /** Số còn thiếu */
  remaining: number;
  status: DeliveryStatus;
}

/**
 * Danh sách cấu kiện đã giao / còn thiếu của MỘT dự án — dùng cho modal ở trang
 * Cá nhân. Cùng quy tắc với bộ đếm dòng (bỏ phụ kiện, chặn trần theo quantity)
 * nên tổng trong modal khớp với con số ở bảng bên ngoài.
 * Sắp xếp: còn thiếu nhiều lên trước, sau đó theo mã cấu kiện.
 */
export function buildProjectDeliveryItems(
  entries: ProjectEntry[] = [],
  projectCode = '',
): ProjectDeliveryItem[] {
  const code = (projectCode || '').trim();
  if (!code) return [];

  return entries
    .filter((e) => (e.projectCode || '').trim() === code)
    .filter((e) => !isAccessoryLine(e))
    .map((e) => {
      const quantity = Number(e.quantity) || 0;
      const delivered = Math.min(quantity, Number(e.receivedQuantity) || 0);
      const remaining = Math.max(0, quantity - delivered);
      return {
        id: e.id,
        moduleCode: e.moduleCode || e.id,
        cluster: e.cluster || '',
        quantity,
        delivered,
        remaining,
        status:
          quantity <= 0 || delivered >= quantity
            ? ('done' as DeliveryStatus)
            : delivered > 0
              ? ('partial' as DeliveryStatus)
              : ('pending' as DeliveryStatus),
      };
    })
    .filter((item) => item.quantity > 0)
    .sort(
      (a, b) =>
        b.remaining - a.remaining ||
        String(a.moduleCode || '').localeCompare(String(b.moduleCode || ''), 'vi', { numeric: true }),
    );
}

/** Trạng thái hiển thị trong file Excel */
const EXPORT_STATUS_LABEL: Record<DeliveryStatus, string> = {
  done: 'Đã giao đủ',
  partial: 'Giao một phần',
  pending: 'Chưa giao',
};

function formatExportDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Ma trận dữ liệu (array-of-arrays) cho file Excel danh sách kiện của 1 dự án.
 * Tách khỏi phần ghi file để test được mà không cần thư viện xlsx.
 */
export function buildDeliveryExportMatrix(
  project: Pick<
    ProjectDeliveryRow,
    'code' | 'name' | 'total' | 'received' | 'remaining'
  >,
  items: ProjectDeliveryItem[] = [],
  exportedAt: Date = new Date(),
): (string | number)[][] {
  const rows: (string | number)[][] = [
    ['DANH SÁCH KIỆN GIAO NHẬN'],
    [`Dự án: ${project.code}${project.name ? ` — ${project.name}` : ''}`],
    [
      `Tổng kiện: ${project.total}  ·  Đã giao: ${project.received}  ·  Còn thiếu: ${project.remaining}  ·  Xuất lúc: ${formatExportDate(exportedAt)}`,
    ],
    [],
    ['STT', 'Mã cấu kiện', 'Cụm', 'Tổng', 'Đã giao', 'Còn thiếu', 'Trạng thái'],
  ];

  items.forEach((item, index) => {
    rows.push([
      index + 1,
      item.moduleCode,
      item.cluster,
      item.quantity,
      item.delivered,
      item.remaining,
      EXPORT_STATUS_LABEL[item.status],
    ]);
  });

  if (items.length === 0) {
    rows.push(['', 'Không có kiện nào', '', '', '', '', '']);
  }

  return rows;
}

/** Tổng hợp các bộ đếm để hiển thị ở hàng thẻ đầu trang */
export function summarizeDeliveryRows(rows: ProjectDeliveryRow[]) {
  const total = rows.reduce((acc, r) => acc + r.total, 0);
  const received = rows.reduce((acc, r) => acc + r.received, 0);
  return {
    projects: rows.length,
    total,
    received,
    remaining: Math.max(0, total - received),
    percent: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0,
  };
}
