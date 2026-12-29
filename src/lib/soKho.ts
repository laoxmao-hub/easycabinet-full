/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * SỔ KHO DÙNG CHUNG
 *
 * Mọi biến động tồn kho — dù phát sinh ở màn Kho Hàng, ở bước "hàng về kho" của
 * Đề nghị mua hàng hay khi duyệt Đề nghị vật tư — đều ghi cùng một định dạng vào
 * `stockTransactions`, kèm phiếu nhập (`stockReceipts`) hoặc phiếu xuất
 * (`stockIssues`). Nhờ vậy tab Lịch sử của Kho gom đúng theo phiếu, in lại được
 * phiếu, và tab Vật tư BOM tính đúng lượng đã xuất cho từng dự án.
 */

/** Mã phiếu kho: PN-YYYYMMDD-HHMMSS (nhập) hoặc PX-… (xuất), cùng định dạng màn Kho. */
export function maPhieuKho(loai: 'PN' | 'PX', luc = new Date()): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${loai}-${luc.getFullYear()}${p2(luc.getMonth() + 1)}${p2(luc.getDate())}-${p2(luc.getHours())}${p2(luc.getMinutes())}${p2(luc.getSeconds())}`;
}

export interface DongSoKho {
  type: 'IMPORT' | 'EXPORT';
  materialId: string;
  materialCode: string;
  materialName: string;
  unit: string;
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  ticketCode: string;
  projectCode?: string;
  projectName?: string;
  note?: string;
  /** Chứng từ gốc sinh ra biến động, để truy ngược */
  refType: 'purchaseRequest' | 'supplyRequest';
  refCode: string;
  createdBy: string;
  createdByEmail?: string;
  supplierCode?: string;
  donGia?: number;
}

/**
 * Bản ghi sổ cái theo đúng trường màn Kho đọc: `projectId`/`projectIds` cho dự án,
 * `createdAt` dạng chuỗi ISO (màn Kho sắp xếp và phân trang theo chuỗi này).
 */
export function dongSoKho(d: DongSoKho) {
  const { projectCode, projectName, ...rest } = d;
  return {
    ...rest,
    note: d.note || '',
    ...(projectCode ? { projectId: projectCode, projectIds: [projectCode], projectName: projectName || projectCode } : {}),
    // Giữ projectCode để các màn cũ lọc theo dự án vẫn chạy
    ...(projectCode ? { projectCode } : {}),
    createdByEmail: d.createdByEmail || '',
    createdAt: new Date().toISOString(),
  };
}
