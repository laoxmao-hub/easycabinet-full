/**
 * Xuất một bảng danh mục ra Excel: tiêu đề, phạm vi lọc, hàng tiêu đề cột có bộ lọc,
 * cột số có dấu phân cách nghìn. Dùng cho Danh mục vật tư và Danh mục nhà cung cấp.
 */
import * as XLSX from 'xlsx';

export function xuatBangExcel(p: {
  tieuDe: string;
  tenSheet: string;
  tenFile: string;
  phamVi: string;
  nguoiLap: string;
  cot: string[];
  dong: any[][];
  rong?: number[];
}) {
  const dau: any[][] = [
    [p.tieuDe],
    ['CÔNG TY TNHH DRACO DESIGN & BUILD'],
    [`${p.phamVi} · ${p.dong.length} dòng · Người xuất: ${p.nguoiLap} · Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}`],
    [],
    p.cot,
  ];
  const ws = XLSX.utils.aoa_to_sheet([...dau, ...p.dong]);
  for (let r = dau.length; r < dau.length + p.dong.length; r++) {
    for (let c = 0; c < p.cot.length; c++) {
      const o = ws[XLSX.utils.encode_cell({ r, c })];
      if (o && typeof o.v === 'number') o.z = Number.isInteger(o.v) ? '#,##0' : '#,##0.##';
    }
  }
  ws['!cols'] = (p.rong || p.cot.map((c, i) => Math.min(50, Math.max(10, c.length + 2,
    ...p.dong.slice(0, 300).map(r => String(r[i] ?? '').length + 1))))).map(w => ({ wch: w }));
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: dau.length - 1, c: 0 }, e: { r: dau.length - 1 + p.dong.length, c: p.cot.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, p.tenSheet.slice(0, 31));
  XLSX.writeFile(wb, p.tenFile);
}
