/**
 * MẪU BIÊN BẢN NGHIỆM THU (thầu phụ / đội nhóm / công nhật) và BIÊN BẢN GIAO NHẬN HÀNG HOÁ (cung ứng)
 * — xuất file Word (.docx) điền sẵn dự án, phiếu giao khoán / đơn đặt hàng, hai bên, bảng khối lượng
 * (khối lượng giao, thực tế, đơn giá, giá trị) để in, ký thật, rồi chụp / scan upload lại vào phiếu.
 */
import {
  AlignmentType, BorderStyle, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, VerticalAlign,
} from 'docx';

export interface DongBienBan {
  maBOQ: string; name: string; unit: string;
  klGiao: number; donGiaGiao: number; klThucTe: number; donGiaThucTe: number;
}

export interface DuLieuBienBan {
  kieu: 'nghiem_thu' | 'giao_nhan';
  soGK: string;
  soPhieu: string;
  projectCode: string; projectName: string;
  /** Bên nhận khoán / nhà cung cấp */
  benB: string;
  /** Loại bên B: thầu phụ, đội nhóm, tổ trưởng công nhật, nhà cung cấp */
  tenLoaiBenB: string;
  daiDienA?: string;
  daiDienB?: string;
  ngay?: string;            // yyyy-mm-dd
  dong: DongBienBan[];
  dieuChinh?: number;
  ghiChu?: string;
  dieuKhoan?: string;
}

export const CONG_TY = 'CÔNG TY TNHH DRACO DESIGN & BUILD';
export const so = (n: number) => (Math.round(Number(n) || 0)).toLocaleString('vi-VN');
export const slg = (n: number) => (Number(n) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });

/* ── Đọc số tiền bằng chữ ── */
const CHU_SO = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function docBaSo(n: number, day: boolean): string {
  const tram = Math.floor(n / 100), chuc = Math.floor((n % 100) / 10), dv = n % 10;
  const r: string[] = [];
  if (tram > 0 || day) r.push(`${CHU_SO[tram]} trăm`);
  if (chuc > 1) r.push(`${CHU_SO[chuc]} mươi`);
  else if (chuc === 1) r.push('mười');
  else if (dv > 0 && (tram > 0 || day)) r.push('linh');
  if (dv > 0) r.push(dv === 1 && chuc > 1 ? 'mốt' : dv === 5 && chuc > 0 ? 'lăm' : dv === 4 && chuc > 1 ? 'tư' : CHU_SO[dv]);
  return r.join(' ');
}
export function docTienBangChu(tien: number): string {
  let n = Math.round(Math.abs(Number(tien) || 0));
  if (n === 0) return 'Không đồng';
  const donVi = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ', ' triệu tỷ'];
  const nhom: number[] = [];
  while (n > 0) { nhom.push(n % 1000); n = Math.floor(n / 1000); }
  const phan: string[] = [];
  for (let i = nhom.length - 1; i >= 0; i--) if (nhom[i]) phan.push(docBaSo(nhom[i], i < nhom.length - 1) + donVi[i]);
  const s = phan.join(' ');
  return `${tien < 0 ? 'Âm ' + s : s.charAt(0).toUpperCase() + s.slice(1)} đồng`;
}

/* ── Dựng văn bản ── */
export const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number } = {}) => new TextRun({ text, bold: o.bold, italics: o.italics, size: o.size ?? 24, font: 'Times New Roman' });
export const doan = (parts: TextRun[] | string, o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number; bold?: boolean; size?: number; italics?: boolean } = {}) =>
  new Paragraph({ alignment: o.align, spacing: { after: o.after ?? 80, before: o.before ?? 0 }, children: typeof parts === 'string' ? [run(parts, o)] : parts });
export const VIEN = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
export const KHONG_VIEN = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
export const o = (text: string, w: number, opt: { bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType]; vien?: boolean; size?: number } = {}) => new TableCell({
  width: { size: w, type: WidthType.PERCENTAGE }, verticalAlign: VerticalAlign.CENTER,
  margins: { top: 40, bottom: 40, left: 60, right: 60 },
  borders: opt.vien === false ? { top: KHONG_VIEN, bottom: KHONG_VIEN, left: KHONG_VIEN, right: KHONG_VIEN } : { top: VIEN, bottom: VIEN, left: VIEN, right: VIEN },
  children: text.split('\n').map(t => new Paragraph({ alignment: opt.align, children: [run(t, { bold: opt.bold, size: opt.size ?? 20 })] })),
});

export async function taoBienBanDocx(d: DuLieuBienBan): Promise<Blob> {
  const nt = d.kieu === 'nghiem_thu';
  const ngay = d.ngay ? new Date(`${d.ngay}T00:00:00`) : null;
  const ngayChu = ngay ? `ngày ${String(ngay.getDate()).padStart(2, '0')} tháng ${String(ngay.getMonth() + 1).padStart(2, '0')} năm ${ngay.getFullYear()}` : 'ngày ..... tháng ..... năm 20.....';
  const tongGiao = d.dong.reduce((a, x) => a + Math.round(x.klGiao * x.donGiaGiao), 0);
  const tongTT = d.dong.reduce((a, x) => a + Math.round(x.klThucTe * x.donGiaThucTe), 0);
  const giaTri = tongTT + (Number(d.dieuChinh) || 0);
  const W = [6, 17, 25, 7, 9, 9, 12, 15];

  const dauTrang = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ children: [
      o(`${CONG_TY}\n-------------`, 45, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
      o('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n-------------', 55, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
    ] })],
  });

  const bang = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: ['STT', 'Mã hạng mục', 'Nội dung công việc / hàng hoá', 'ĐVT', nt ? 'KL giao' : 'SL đặt', nt ? 'KL thực tế' : 'SL thực nhận', 'Đơn giá (đ)', 'Thành tiền (đ)']
        .map((t, i) => o(t, W[i], { bold: true, align: AlignmentType.CENTER })) }),
      ...d.dong.map((x, i) => new TableRow({ children: [
        o(String(i + 1), W[0], { align: AlignmentType.CENTER }), o(x.maBOQ, W[1]), o(x.name, W[2]), o(x.unit, W[3], { align: AlignmentType.CENTER }),
        o(slg(x.klGiao), W[4], { align: AlignmentType.RIGHT }), o(x.klThucTe ? slg(x.klThucTe) : '', W[5], { align: AlignmentType.RIGHT }),
        o(so(x.donGiaThucTe || x.donGiaGiao), W[6], { align: AlignmentType.RIGHT }), o(x.klThucTe ? so(Math.round(x.klThucTe * (x.donGiaThucTe || x.donGiaGiao))) : '', W[7], { align: AlignmentType.RIGHT }),
      ] })),
      ...[['Giá trị theo ' + (nt ? 'phiếu giao khoán' : 'đơn đặt hàng'), so(tongGiao)], ['Giá trị thực tế ' + (nt ? 'nghiệm thu' : 'giao nhận'), tongTT ? so(tongTT) : ''],
        ['Điều chỉnh khác (+ phát sinh / − khấu trừ)', d.dieuChinh ? so(d.dieuChinh) : ''], [nt ? 'GIÁ TRỊ QUYẾT TOÁN' : 'GIÁ TRỊ THỰC NHẬN', tongTT ? so(giaTri) : '']].map(([t, v], k) => new TableRow({ children: [
        new TableCell({ columnSpan: 7, borders: { top: VIEN, bottom: VIEN, left: VIEN, right: VIEN }, margins: { top: 40, bottom: 40, left: 60, right: 60 },
          children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(t, { bold: k === 3, size: 20 })] })] }),
        o(v, W[7], { align: AlignmentType.RIGHT, bold: k === 3 }),
      ] })),
    ],
  });

  const ky = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ children: [
        o(`ĐẠI DIỆN BÊN A\n(${nt ? 'Chỉ huy trưởng / Giám sát' : 'Người nhận hàng'})\n(Ký, ghi rõ họ tên)`, 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
        o(`ĐẠI DIỆN BÊN B\n(${d.tenLoaiBenB})\n(Ký, ghi rõ họ tên)`, 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
      ] }),
      new TableRow({ children: [o('\n\n\n\n', 50, { vien: false }), o('\n\n\n\n', 50, { vien: false })] }),
      new TableRow({ children: [
        o(d.daiDienA || '', 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
        o(d.daiDienB || '', 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
      ] }),
    ],
  });

  const dots = '......................................................................................................................';
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 900 } } },
      children: [
        dauTrang,
        doan(`Số: ${nt ? 'BBNT' : 'BBGN'}-${d.soGK}`, { align: AlignmentType.CENTER, before: 200, after: 120, italics: true }),
        doan(nt ? 'BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG HOÀN THÀNH' : 'BIÊN BẢN GIAO NHẬN HÀNG HOÁ', { align: AlignmentType.CENTER, bold: true, size: 30, after: 60 }),
        doan(`(Theo ${nt ? 'phiếu giao khoán' : 'đơn đặt hàng'} số ${d.soGK} — đề nghị ${d.soPhieu})`, { align: AlignmentType.CENTER, italics: true, after: 200 }),
        doan([run('Công trình / dự án: ', { bold: true }), run(`${d.projectCode} — ${d.projectName}`)]),
        doan(`Hôm nay, ${ngayChu}, tại công trình ${d.projectName || d.projectCode}, chúng tôi gồm:`, { after: 120 }),
        doan([run(`BÊN A (${nt ? 'Bên giao khoán' : 'Bên mua'}): `, { bold: true }), run(CONG_TY)]),
        doan(`   Đại diện: ${d.daiDienA || '..................................................'}      Chức vụ: ${nt ? 'Chỉ huy trưởng / Giám sát' : 'Chỉ huy trưởng / Thủ kho'}`),
        doan([run(`BÊN B (${nt ? 'Bên nhận khoán' : 'Bên bán'} — ${d.tenLoaiBenB}): `, { bold: true }), run(d.benB)]),
        doan(`   Đại diện: ${d.daiDienB || '..................................................'}      Chức vụ: ......................................`, { after: 120 }),
        doan(nt ? 'Hai bên cùng tiến hành nghiệm thu khối lượng công việc đã hoàn thành như sau:' : 'Hai bên cùng tiến hành kiểm đếm, giao nhận hàng hoá như sau:', { after: 120 }),
        bang,
        doan([run('Bằng chữ: ', { bold: true }), run(tongTT ? docTienBangChu(giaTri) : dots, { italics: true })], { before: 120 }),
        ...(d.dieuKhoan ? [doan([run('Điều khoản thanh toán: ', { bold: true }), run(d.dieuKhoan)])] : []),
        doan(nt ? 'Đánh giá chất lượng:   ☐ Đạt yêu cầu      ☐ Không đạt — phải sửa chữa' : 'Tình trạng hàng hoá:   ☐ Đủ số lượng, đúng quy cách      ☐ Thiếu / hỏng / sai quy cách', { before: 120, bold: true }),
        doan(`Ý kiến, tồn tại (nếu có): ${d.ghiChu || ''}`),
        doan(dots), doan(dots),
        doan([run('Kết luận: ', { bold: true }), run(nt
          ? 'Đồng ý nghiệm thu khối lượng nêu trên, làm cơ sở để quyết toán và thanh toán theo phiếu giao khoán.'
          : 'Bên A đã nhận đủ số lượng hàng hoá nêu trên, làm cơ sở để thanh toán theo đơn đặt hàng.')], { before: 80 }),
        doan('Biên bản được lập thành 02 bản có giá trị như nhau, mỗi bên giữ 01 bản.', { after: 300, italics: true }),
        ky,
      ],
    }],
  });
  return Packer.toBlob(doc);
}

/** Tải file .docx (trong khung Artifact, thẻ <a download> được chuyển qua quyền tải file của khung xem) */
export async function taiBienBan(d: DuLieuBienBan) {
  const blob = await taoBienBanDocx(d);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${d.kieu === 'nghiem_thu' ? 'BBNT' : 'BBGN'}-${d.soGK}.docx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
