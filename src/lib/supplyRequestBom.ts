/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dựng BOM tham chiếu cho phiếu Đề nghị vật tư.
 *
 * Có hai nguồn BOM trong hệ thống:
 * - `materialBOM`: BOM vật tư đã phát hành (định mức theo sản phẩm).
 * - Phụ kiện theo module của dự án (`projectConfigs/<id>/modules[].accessories`),
 *   tức BOM & vật tư BOM nhập từ Quản lý kỹ thuật. Dự án mới thường chỉ có nguồn này,
 *   nên trước đây phiếu luôn báo "chưa có BOM phát hành".
 */

export type VatTuTrongKho = { code: string; name: string; unit: string };
export type DongBomThamChieu = {
  code: string;
  name: string;
  unit: string;
  dinhMuc: number;
  soSP: number;
  nhuCau: number;
};

/** Bỏ dấu + viết thường để so tên phụ kiện với tên vật tư trong kho */
export const chuanHoaTen = (s: string): string => String(s || '')
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd');

/** Tìm mã vật tư theo tên phụ kiện: đúng tên trước, sau đó mới tới chứa tên */
export function timMaTheoTen(ten: string, dsVatTu: VatTuTrongKho[]): string {
  const n = chuanHoaTen(ten);
  if (!n) return '';
  const dungTen = dsVatTu.find(v => chuanHoaTen(v.name) === n);
  if (dungTen) return dungTen.code;
  const ganDung = dsVatTu.find(v => {
    const vn = chuanHoaTen(v.name);
    return !!vn && (vn.includes(n) || n.includes(vn));
  });
  return ganDung?.code || '';
}

/** BOM vật tư đã phát hành: cộng định mức theo mã, nhân số lượng sản phẩm của module */
export function gomBomTuMaterialBom(
  bomDocs: any[],
  soLuongSP: Map<string, number>
): DongBomThamChieu[] {
  const gom = new Map<string, DongBomThamChieu>();
  bomDocs.forEach(b => {
    const ma = String(b?.materialCode || '').toUpperCase();
    if (!ma) return;
    const dinhMuc = Number(b.norm) || 0;
    const sl = soLuongSP.get(String(b.productCode || '').toUpperCase()) ?? 1;
    const can = dinhMuc * sl;
    const cu = gom.get(ma);
    if (cu) {
      cu.dinhMuc += dinhMuc;
      cu.soSP += 1;
      cu.nhuCau += can;
    } else {
      gom.set(ma, { code: ma, name: b.materialName || '', unit: b.unit || '', dinhMuc, soSP: 1, nhuCau: can });
    }
  });
  return Array.from(gom.values()).sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')));
}

/**
 * BOM phụ kiện theo module của dự án (dữ liệu nhập từ Excel BOM ở Quản lý kỹ thuật).
 * Phụ kiện đã đồng bộ kho thì có sẵn mã vật tư; chưa có mã thì khớp theo tên
 * trong Danh mục vật tư. Dòng không khớp được mã nào thì đếm vào `soDongChuaMa`.
 */
export function gomBomTuModule(
  modDocs: any[],
  dsVatTu: VatTuTrongKho[]
): { dong: DongBomThamChieu[]; soDongChuaMa: number } {
  const gom = new Map<string, DongBomThamChieu>();
  let soDongChuaMa = 0;

  modDocs.forEach(m => {
    const accessories = Array.isArray(m?.accessories) ? m.accessories : [];
    accessories.forEach((a: any) => {
      const soLuong = Number(a?.quantity) || 0;
      if (soLuong <= 0) return;
      const ma = String(a?.materialCode || '').trim().toUpperCase() || timMaTheoTen(a?.name, dsVatTu);
      if (!ma) {
        soDongChuaMa += 1;
        return;
      }
      const vt = dsVatTu.find(v => v.code === ma);
      const cu = gom.get(ma);
      if (cu) {
        cu.dinhMuc += soLuong;
        cu.soSP += 1;
        cu.nhuCau += soLuong;
      } else {
        gom.set(ma, {
          code: ma,
          name: vt?.name || a?.materialName || a?.name || '',
          unit: vt?.unit || a?.materialUnit || '',
          dinhMuc: soLuong,
          soSP: 1,
          nhuCau: soLuong,
        });
      }
    });
  });

  return { dong: Array.from(gom.values()).sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''))), soDongChuaMa };
}
