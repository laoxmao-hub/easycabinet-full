/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * personalDeliveryExcel.ts — Xuất Excel danh sách kiện giao nhận của 1 dự án
 * (đã giao / còn thiếu) cho trang Cá nhân.
 *
 * Dùng cùng thư viện `xlsx` và cách ghi file như `projectTemplate.ts`
 * (`XLSX.utils.aoa_to_sheet` + `!cols` + `XLSX.writeFile`).
 */

import * as XLSX from 'xlsx';
import {
  buildDeliveryExportMatrix,
  type ProjectDeliveryItem,
  type ProjectDeliveryRow,
} from './personalDelivery';

const SHEET_NAME = 'Kiện giao nhận';
const EXPORT_COLS = [
  { wch: 6 },
  { wch: 22 },
  { wch: 20 },
  { wch: 8 },
  { wch: 10 },
  { wch: 10 },
  { wch: 16 },
];

/** Loại ký tự Excel không cho phép trong tên sheet / tên file. */
function safeCode(code: string): string {
  return (code || 'du-an').replace(/[\\/?*[\]:]/g, '-');
}

/**
 * Xuất file Excel danh sách kiện đã giao / còn thiếu của dự án.
 * Trả về tên file đã ghi để nơi gọi có thể thông báo lại.
 */
export function exportProjectDeliveryExcel(
  project: ProjectDeliveryRow,
  items: ProjectDeliveryItem[],
  exportedAt: Date = new Date(),
): string {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(
    buildDeliveryExportMatrix(project, items, exportedAt),
  );
  ws['!cols'] = EXPORT_COLS;
  XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);

  // Dùng ngày THEO GIỜ MÁY (không dùng toISOString) để tên file không bị lùi
  // một ngày khi xuất vào buổi tối ở múi giờ +07.
  const pad = (n: number) => String(n).padStart(2, '0');
  const ngay = `${exportedAt.getFullYear()}-${pad(exportedAt.getMonth() + 1)}-${pad(exportedAt.getDate())}`;
  const fileName = `Kien-giao-nhan-${safeCode(project.code)}-${ngay}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}
