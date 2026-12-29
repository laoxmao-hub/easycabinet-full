/**
 * Excel cho ĐƠN ĐẶT XƯỞNG ĐỐI TÁC: form mẫu (điền SL / đơn giá rồi nhập lại), xuất đơn, đọc file nhập.
 * Cột SL đặt / Đơn giá đặt / Ghi chú khớp theo Mã WBS — đổi tên cột tiêu đề thì nhập lại không nhận.
 */
import * as XLSX from 'xlsx';

export interface DongExcelDon {
  wbsCode: string; maBOQ?: string; ten: string; dvt: string;
  klBOQ?: number; daDat?: number; donGiaNS?: number; sl: number; donGia: number; ghiChu?: string;
}
export interface ThongTinExcelDon {
  soDon?: string; trangThai?: string; projectCode: string; projectName?: string; xuongTen?: string;
  hanGiao?: string; noiGiao?: string; diaChiGiao?: string; vat?: number; tamUngPT?: number;
  dieuKhoan?: string; ghiChu?: string; lapBoi?: string; duyetBoi?: string;
}

const CONG_TY = 'CÔNG TY TNHH DRACO DESIGN & BUILD';
const COT = ['STT', 'Mã WBS', 'Mã BOQ', 'Tên sản phẩm / công việc', 'ĐVT', 'KL BOQ', 'Đã đặt', 'Còn lại', 'ĐG ngân sách', 'SL đặt', 'Đơn giá đặt', 'Thành tiền', 'Ghi chú'];
const so = (v: any) => Number(v) || 0;
const ngay = (s?: string) => (s ? s.split('-').reverse().join('/') : '');
const fx = (f: string, v: number) => ({ t: 'n', f, v });
const tenTep = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_');

/** Dựng sheet đơn: thông tin chung, bảng mục (Thành tiền / Còn lại là công thức), cộng – VAT – tạm ứng, ký */
function sheetDon(tt: ThongTinExcelDon, dong: DongExcelDon[], laMau: boolean) {
  const rows: any[][] = [
    [CONG_TY], [laMau ? 'FORM MẪU ĐƠN ĐẶT HÀNG XƯỞNG ĐỐI TÁC' : 'ĐƠN ĐẶT HÀNG XƯỞNG ĐỐI TÁC'],
    ['Số đơn', tt.soDon || (laMau ? '(hệ thống cấp khi lưu)' : '')],
    ['Dự án', tt.projectCode ? `${tt.projectCode}${tt.projectName ? ` — ${tt.projectName}` : ''}` : ''],
    ['Xưởng đối tác', tt.xuongTen || ''],
    ['Hạn giao', ngay(tt.hanGiao)],
    ['Nơi giao', [tt.noiGiao, tt.diaChiGiao].filter(Boolean).join(' · ')],
    ['VAT (%)', tt.vat ?? 8], ['Tạm ứng (%)', tt.tamUngPT ?? 30],
    ...(tt.trangThai ? [['Trạng thái', tt.trangThai]] : []),
    [], COT,
  ];
  const dau = rows.length + 1; // dòng Excel (1-based) của mục đầu tiên
  const ds = dong.length ? dong : laMau ? Array.from({ length: 10 }, () => ({ wbsCode: '', ten: '', dvt: '', sl: 0, donGia: 0 }) as DongExcelDon) : [];
  ds.forEach((d, k) => {
    const r = dau + k;
    rows.push([k + 1, d.wbsCode, d.maBOQ || '', d.ten, d.dvt, d.klBOQ ?? '', d.daDat ?? '', d.klBOQ != null ? fx(`MAX(0,F${r}-G${r})`, Math.max(0, so(d.klBOQ) - so(d.daDat))) : '',
      d.donGiaNS ?? '', d.sl || '', d.donGia || '', fx(`J${r}*K${r}`, so(d.sl) * so(d.donGia)), d.ghiChu || '']);
  });
  const cuoi = dau + ds.length - 1;
  const rCong = cuoi + 2;
  const vatO = 'B8', tuO = 'B9';
  const cong = ds.reduce((a, d) => a + so(d.sl) * so(d.donGia), 0);
  const tVat = Math.round(cong * so(tt.vat ?? 8) / 100);
  const _ = ['', '', '', '', '', '', ''];
  rows.push([], ['', '', '', 'CỘNG (chưa VAT)', ..._, fx(ds.length ? `SUM(L${dau}:L${cuoi})` : '0', cong)],
    ['', '', '', 'VAT', ..._, fx(`ROUND(L${rCong}*${vatO}/100,0)`, tVat)],
    ['', '', '', 'TỔNG CỘNG', ..._, fx(`L${rCong}+L${rCong + 1}`, cong + tVat)],
    ['', '', '', 'Tạm ứng', ..._, fx(`ROUND(L${rCong + 2}*${tuO}/100,0)`, Math.round((cong + tVat) * so(tt.tamUngPT ?? 30) / 100))],
    [], ['Điều khoản', tt.dieuKhoan || ''], ['Ghi chú', tt.ghiChu || ''], [],
    ['', '', '', 'NGƯỜI LẬP', '', '', '', '', 'CEO DUYỆT', '', '', 'XƯỞNG ĐỐI TÁC'],
    ['', '', '', tt.lapBoi || '', '', '', '', '', tt.duyetBoi || ''],
  );
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 5 }, { wch: 14 }, { wch: 12 }, { wch: 40 }, { wch: 7 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 28 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 12 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } }];
  for (let r = dau; r <= rCong + 3; r++) for (const c of ['F', 'G', 'H', 'I', 'J', 'K', 'L']) {
    const o = ws[`${c}${r}`]; if (o && (o.t === 'n' || o.f)) o.z = c === 'F' || c === 'G' || c === 'H' || c === 'J' ? '#,##0.###' : '#,##0';
  }
  return ws;
}

function sheetHuongDan() {
  return XLSX.utils.aoa_to_sheet([
    ['HƯỚNG DẪN ĐIỀN FORM MẪU'],
    ['1. Chỉ điền 3 cột: SL đặt, Đơn giá đặt, Ghi chú. Giữ nguyên cột Mã WBS và dòng tiêu đề bảng.'],
    ['2. Dòng có SL đặt > 0 sẽ được tích chọn khi nhập lại; để trống SL thì bỏ qua mục đó.'],
    ['3. Đơn giá đặt là giá chưa VAT. Thành tiền và tổng tự tính.'],
    ['4. Trong app: Lập đơn đặt xưởng đối tác → chọn đúng dự án → Nhập Excel → chọn file này.'],
    ['5. Thông tin chung (xưởng, hạn giao, VAT, tạm ứng) nhập trên form của app, không đọc từ file.'],
  ]);
}

function ghi(wb: XLSX.WorkBook, ten: string) { XLSX.writeFile(wb, `${tenTep(ten)}.xlsx`); }

/** Form mẫu: các mục BOQ của dự án (đã điền sẵn SL / đơn giá nếu có) + sheet hướng dẫn */
export function taiFormMauDon(tt: ThongTinExcelDon, dong: DongExcelDon[]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetDon(tt, dong, true), 'Don dat xuong');
  XLSX.utils.book_append_sheet(wb, sheetHuongDan(), 'Huong dan');
  ghi(wb, `FormMau_DonXuong_${tt.projectCode || 'trong'}`);
}

/** Xuất đơn (các mục đã chọn) ra Excel */
export function xuatDonExcel(tt: ThongTinExcelDon, dong: DongExcelDon[]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetDon(tt, dong, false), 'Don dat xuong');
  ghi(wb, tt.soDon || `DonXuong_${tt.projectCode}_nhap`);
}

/** Đọc file đã điền: tìm dòng tiêu đề có "Mã WBS", lấy SL đặt / Đơn giá đặt / Ghi chú theo Mã WBS */
export async function docFileDon(f: File): Promise<Map<string, { sl: number; donGia: number; ghiChu: string }>> {
  const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
  const chuan = (s: any) => String(s).trim().toLowerCase();
  const h = aoa.findIndex(r => r.some(c => chuan(c) === 'mã wbs'));
  if (h < 0) throw new Error('Không thấy dòng tiêu đề có cột "Mã WBS" — dùng đúng form mẫu.');
  const tim = (t: string) => aoa[h].findIndex(c => chuan(c) === t);
  const cW = tim('mã wbs'), cSL = tim('sl đặt'), cDG = tim('đơn giá đặt'), cGC = tim('ghi chú');
  if (cSL < 0 || cDG < 0) throw new Error('Thiếu cột "SL đặt" hoặc "Đơn giá đặt".');
  const kq = new Map<string, { sl: number; donGia: number; ghiChu: string }>();
  for (const r of aoa.slice(h + 1)) {
    if (r.some(c => chuan(c).startsWith('cộng (chưa vat)'))) break; // hết bảng mục
    const w = String(r[cW] ?? '').trim();
    if (!w) continue;
    kq.set(w, { sl: so(r[cSL]), donGia: so(r[cDG]), ghiChu: cGC >= 0 ? String(r[cGC] ?? '').trim() : '' });
  }
  return kq;
}
