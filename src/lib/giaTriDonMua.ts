/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * GIÁ TRỊ ĐƠN MUA — tiền hàng + chi phí khác (vận chuyển, bốc xếp, lắp đặt…) + thuế GTGT (VAT).
 *
 *  - VAT theo từng nhà cung cấp (vatNCC: { mãNCC: % }), mỗi dòng chi phí khác có VAT riêng.
 *  - Đơn đặt hàng NCC lưu tienHang, tienChiPhi, tienVAT và tongTien = số phải trả (gồm VAT) —
 *    các khâu sau (hợp đồng, đề nghị thanh toán, công nợ) đều đọc tongTien.
 *  - ĐNMH cũ không có vatNCC (đã phát hành trước khi có VAT) → tính VAT = 0 để khớp PO đã ra.
 */

export interface ChiPhiKhac {
  id: string;
  noiDung: string;
  /** Nhà cung cấp — chi phí đi vào đơn đặt hàng của NCC này */
  supplierCode: string;
  /** Số lượng (mặc định 1), đơn vị tính và đơn giá chưa VAT — thành tiền = số lượng × đơn giá */
  soLuong?: number;
  donViTinh?: string;
  donGia?: number;
  soTien: number;  // thành tiền chưa VAT = số lượng × đơn giá
  vat: number;     // %
}

/** Chuẩn hoá dòng chi phí: dòng cũ chỉ có soTien → số lượng 1, đơn giá = thành tiền */
export const chuanHoaChiPhi = (c: ChiPhiKhac): ChiPhiKhac => {
  const soLuong = Number(c.soLuong) > 0 ? Number(c.soLuong) : 1;
  const donGia = c.donGia != null ? Number(c.donGia) || 0 : (Number(c.soTien) || 0) / soLuong;
  return { ...c, soLuong, donGia, soTien: Math.round(soLuong * donGia) };
};

export const VAT_MAC_DINH = 10;
export const MUC_VAT = [0, 5, 8, 10];

interface DongCoGia { donGia?: number; quantity?: number; chonNCC?: string }

const tron = (x: number) => Math.round(x);

/** VAT % của một NCC; vatNCC null = phiếu cũ không tính VAT */
export const vatCua = (vatNCC: Record<string, number> | null | undefined, ma: string) =>
  vatNCC === null ? 0 : Number(vatNCC?.[ma] ?? VAT_MAC_DINH);

export interface GiaTri { tienHang: number; tienChiPhi: number; tienVAT: number; tong: number }

/** Giá trị phần của một NCC (dòng đã chốt NCC đó + chi phí khác gán cho NCC đó) */
export function giaTriNCC(items: DongCoGia[], chiPhi: ChiPhiKhac[] | undefined, vatNCC: Record<string, number> | null | undefined, ma: string): GiaTri {
  const tienHang = tron(items.filter(i => i.chonNCC === ma).reduce((a, i) => a + (Number(i.donGia) || 0) * (Number(i.quantity) || 0), 0));
  const cp = (chiPhi || []).filter(c => c.supplierCode === ma);
  const tienChiPhi = tron(cp.reduce((a, c) => a + (Number(c.soTien) || 0), 0));
  const tienVAT = tron(tienHang * vatCua(vatNCC, ma) / 100 + cp.reduce((a, c) => a + (Number(c.soTien) || 0) * (Number(c.vat) || 0) / 100, 0));
  return { tienHang, tienChiPhi, tienVAT, tong: tienHang + tienChiPhi + tienVAT };
}

/** Giá trị cả phiếu: cộng theo các NCC đã chốt và các NCC có chi phí khác */
export function giaTriPhieu(items: DongCoGia[], chiPhi: ChiPhiKhac[] | undefined, vatNCC: Record<string, number> | null | undefined): GiaTri {
  const dsMa = [...new Set([...items.map(i => i.chonNCC || ''), ...(chiPhi || []).map(c => c.supplierCode || '')])];
  return dsMa.reduce<GiaTri>((a, ma) => {
    const g = giaTriNCC(items, chiPhi, vatNCC, ma);
    return { tienHang: a.tienHang + g.tienHang, tienChiPhi: a.tienChiPhi + g.tienChiPhi, tienVAT: a.tienVAT + g.tienVAT, tong: a.tong + g.tong };
  }, { tienHang: 0, tienChiPhi: 0, tienVAT: 0, tong: 0 });
}

/** Giá trị đã lưu trên đơn đặt hàng (đơn cũ chỉ có tongTien) */
export const giaTriPO = (po: any): GiaTri => {
  const tong = Number(po?.tongTien) || 0;
  if (po?.tienHang == null) return { tienHang: tong, tienChiPhi: 0, tienVAT: 0, tong };
  return { tienHang: Number(po.tienHang) || 0, tienChiPhi: Number(po.tienChiPhi) || 0, tienVAT: Number(po.tienVAT) || 0, tong };
};

export const idMoi = () => `cp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
