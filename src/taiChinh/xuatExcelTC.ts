/** Xuất Excel đúng bố cục file "DRACO - Finance Management": 8 sheet như file mẫu */
import * as XLSX from 'xlsx';
import { timKhoanMuc } from '../lib/financeCodes';
import { CAY_CHI, CAY_QT, CAY_THU, DONG_MAC_DINH_HD_NCC, duoiCay, nhanDongCuaMa, type NutQT } from './khoanMucQT';
import {
  LOAI_GD_CUA_MA, TEN_GD_VAY, TEN_LOAI_VAY, bangThang, bangTuan, cacLanThanhToan, keHoachTheoLoai, laTienThat,
  soDuDauNam, tongKhoanVay, type BangDongTien, type KeHoachHD, type useDuLieuTC,
} from './duLieu';
import { dsTuanNam } from './tuan';

type DuLieu = ReturnType<typeof useDuLieuTC>;
const THANG_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const r0 = (n: number) => Math.round(n) || 0;

function dongCay(b: BangDongTien, chiSo: number[], tongCot: (vals: number[]) => number): any[][] {
  const kq: any[][] = [];
  const them = (ten: string, vals: number[], stt = '') => kq.push([stt, ten, r0(tongCot(vals)), ...chiSo.map(i => r0(vals[i]))]);
  them('Số dư đầu kỳ', b.dau);
  kq.push(['', 'THU TIỀN']);
  const di = (ds: NutQT[]) => ds.forEach(n => {
    them(`${'  '.repeat(n.cap)}${n.ten}`, b.gt.map(m => m.get(n.id) || 0), /^T\d/.test(n.id) ? '' : n.id);
    n.con && di(n.con);
  });
  di(CAY_THU);
  them('Tổng thu', b.tongThu);
  kq.push(['', 'CHI TIỀN']);
  di(CAY_CHI);
  them('Tổng chi', b.tongChi);
  them('Dòng tiền ròng', b.rong);
  them('Số dư cuối kỳ', b.cuoi);
  return kq;
}

function sheetHD(ds: KeHoachHD[], nam: number, laThu: boolean) {
  const tuan = dsTuanNam(nam);
  const soLan = Math.max(1, ...ds.map(k => k.lanTT.length));
  const dau1 = [...(laThu ? ['Tên dự án', 'Số hợp đồng', 'Khách hàng'] : ['Khoản mục', 'Dự án', 'Nhà cung cấp', 'Số hợp đồng']), 'Diễn giải', 'Giá trị HĐ', 'Quyết toán'];
  const r1: any[] = [...dau1], r2: any[] = dau1.map(() => '');
  for (let i = 0; i < soLan; i++) { r1.push(`Thanh toán lần ${i + 1}`, '', '', ''); r2.push('Ngày', 'Số tiền', 'Số hóa đơn', 'Số chứng từ'); }
  r1.push(laThu ? 'Đã thu' : 'Đã chi', 'Còn lại'); r2.push('', '');
  tuan.forEach(t => { r1.push(t.w === 1 ? `${THANG_EN[t.thang - 1]} ${String(nam).slice(2)}` : ''); r2.push(`${t.nhan} (${Number(t.tu.slice(8))}–${Number(t.den.slice(8))})`); });
  const rows = [r1, r2];
  ds.forEach(k => {
    const h = k.hd;
    const r: any[] = laThu ? [h.projectCode || '', h.soHD, h.doiTacTen] : [`${h.khoanMucTC || DONG_MAC_DINH_HD_NCC}`, h.projectCode || '', h.doiTacTen, h.soHD];
    r.push(h.tenHD || '', r0(k.giaTri), r0(Number(h.giaTriQuyetToan) || 0) || '');
    for (let i = 0; i < soLan; i++) { const l = k.lanTT[i]; r.push(l?.ngay || '', l ? r0(l.soTien) : '', l?.soHoaDon || '', l ? (l.chungTu || l.soPhieu) : ''); }
    r.push(r0(k.daTT), r0(k.conLai));
    tuan.forEach(t => { const o = k.tuan.get(t.khoa); r.push(o ? r0(o.thucTe + o.duTru) || '' : ''); });
    rows.push(r);
  });
  return XLSX.utils.aoa_to_sheet(rows);
}

export function xuatExcelTC(du: DuLieu, nam: number) {
  const wb = XLSX.utils.book_new();
  const { soDu: dauKy } = soDuDauNam(du.gd, du.namTC, nam);
  const khach = keHoachTheoLoai(du.hd, du.gd, 'khach');
  const ncc = keHoachTheoLoai(du.hd, du.gd, 'ncc', du.po);

  // 1. Kết quả kinh doanh (thực tế theo tháng)
  const bt = bangThang(du.gd, nam, dauKy);
  const s1 = [['KẾT QUẢ KINH DOANH – THỰC TẾ (từ sổ thu chi)'], ['Tháng bắt đầu', `01/${nam}`], ['Số dư tiền đầu kỳ', r0(dauKy)], [],
    ['STT', 'Khoản mục', 'Tổng cộng', ...THANG_EN.map(t => `${t} ${String(nam).slice(2)}`)],
    ...dongCay(bt, Array.from({ length: 12 }, (_, i) => i), v => v.reduce((a, b) => a + b, 0))];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s1), 'Kết quả kinh doanh');

  // 2. Giao dịch thực tế
  const lan = new Map<string, number>();
  [...khach, ...ncc].forEach(k => {
    const ids = du.gd.filter(g => g.hopDongId === k.hd.id || (g.soHopDong && g.soHopDong === k.hd.soHD));
    cacLanThanhToan(ids).forEach(l => ids.filter(g => (g.soPhieu || '') === l.soPhieu).forEach(g => lan.set(g.id, l.lan)));
  });
  const s2: any[][] = [['Ngày', 'Loại giao dịch', 'Khoản mục thu/chi', 'Mã DT/CP', 'Đối tượng (KH / NCC)', 'Dự án', 'Số hợp đồng', 'Giá trị hợp đồng', 'Số hóa đơn', 'Số chứng từ', 'Diễn giải', 'Số tiền (VND)', 'Hình thức TT', 'Tài khoản', 'Lần TT', 'Số phiếu', 'Khoản vay']];
  du.gd.filter(g => (g.ngay || '').startsWith(`${nam}-`)).sort((a, b) => a.ngay.localeCompare(b.ngay)).forEach(g => {
    const h = du.hd.find(x => x.id === g.hopDongId);
    s2.push([g.ngay, g.loai === 'thu' ? 'Thu' : 'Chi', laTienThat(g) ? nhanDongCuaMa(g.khoanMuc) : '(không vào dòng tiền)', g.khoanMuc, g.doiTac || '', g.projectCode || '',
      g.soHopDong || '', h ? r0(h.giaTri) : '', g.soHoaDon || '', g.chungTu || '', g.dienGiai || '', r0(g.soTien),
      g.taiKhoan === 'TM' ? 'Tiền mặt' : g.taiKhoan === 'BT' ? 'Bút toán' : 'Chuyển khoản', g.taiKhoan || '', lan.get(g.id) || '', g.soPhieu || '', g.khoanVayId || '']);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s2), 'Giao dịch thực tế');

  // 3. Dòng tiền tuần
  const bw = bangTuan(du.gd, nam, dauKy, khach, ncc, du.duTruKM, du.vay, du.duTruLuc);
  const tuan = bw.tuan;
  const s3 = [['KẾ HOẠCH DÒNG TIỀN'], ['Tháng bắt đầu', `01/${nam}`], ['Số dư tiền đầu kỳ', r0(dauKy)], [],
    ['STT', 'Khoản mục', 'Hiện tại', ...tuan.map(t => (t.w === 1 ? `${THANG_EN[t.thang - 1]} ${String(nam).slice(2)}` : ''))],
    ['', '', '', ...tuan.map(t => `${t.nhan} (${Number(t.tu.slice(8))}–${Number(t.den.slice(8))}/${t.thang})`)],
    ...dongCay(bw, tuan.map((_, i) => i + 1), v => v[0])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s3), 'Dòng tiền tuần');

  // 4–5. Thu, Chi theo hợp đồng
  XLSX.utils.book_append_sheet(wb, sheetHD(khach, nam, true), 'Thu');
  XLSX.utils.book_append_sheet(wb, sheetHD(ncc, nam, false), 'Chi');

  // 6–7. Khoản vay, Giao dịch vay
  const s6: any[][] = [['Mã khoản vay', 'Bên cho vay', 'Số hợp đồng', 'Loại vay', 'Giá trị HĐ / hạn mức', 'Lãi suất (%/năm)', 'Ngày vay', 'Ngày đáo hạn', 'Đã giải ngân', 'Đã trả gốc', 'Dư nợ còn lại', 'Lãi đã trả']];
  const s7: any[][] = [['Ngày', 'Mã khoản vay', 'Loại giao dịch', 'Số tiền (VND)', 'Ghi chú']];
  du.vay.forEach(v => {
    const t = tongKhoanVay(v, du.gd);
    s6.push([v.id, v.benChoVay, v.soHD, TEN_LOAI_VAY[v.loai], r0(v.hanMuc), v.laiSuat || '', v.ngayVay, v.ngayDaoHan, r0(t.giaiNgan), r0(t.traGoc), r0(t.duNo), r0(t.laiDaTra)]);
    t.gd.forEach(g => s7.push([g.ngay, v.id, TEN_GD_VAY[LOAI_GD_CUA_MA(g.khoanMuc)!], r0(g.soTien), `${g.soPhieu || ''} ${g.dienGiai || ''}`.trim()]));
    (v.lich || []).forEach(l => s7.push([l.ngay, v.id, `${TEN_GD_VAY[l.loai]} (dự kiến)`, r0(l.soTien), l.ghiChu || '']));
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s6), 'Khoản vay');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([s7[0], ...s7.slice(1).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]), 'Giao dịch vay');

  // 8. Danh mục
  const s8: any[][] = [['STT', 'Khoản mục', 'Mã DT/CP', 'Tên mã']];
  duoiCay(CAY_QT).forEach(n => {
    s8.push([/^T\d/.test(n.id) ? '' : n.id, `${'  '.repeat(n.cap)}${n.ten}`, '', '']);
    (n.ma || []).forEach(m => s8.push(['', '', m, timKhoanMuc(m)?.name || '']));
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s8), 'Danh mục');

  XLSX.writeFile(wb, `DRACO - Finance Management ${nam}.xlsx`);
}
