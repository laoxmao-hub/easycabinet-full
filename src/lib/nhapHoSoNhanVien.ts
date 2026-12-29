/**
 * MẪU EXCEL & NHẬP HÀNG LOẠT HỒ SƠ NHÂN VIÊN (collection hrEmployees)
 *
 * - taiMauExcel(): file mẫu gồm 3 sheet
 *     "HoSoNhanVien" : dòng tiêu đề (cột có * là bắt buộc) — điền từ dòng 2, mỗi dòng một nhân viên
 *     "HuongDan"     : ý nghĩa từng cột, định dạng, giá trị cho phép, ví dụ
 *     "DanhMuc"      : danh sách Phòng ban, Chức vụ (vị trí hệ thống), Trạng thái, Loại lương, Loại HĐ
 * - docFileExcel(): đọc file (.xlsx / .xls / .csv), nhận cột theo tên tiêu đề (không phân biệt dấu, hoa thường,
 *   thứ tự cột), chuyển ngày (dd/mm/yyyy, yyyy-mm-dd, số ngày Excel), số tiền; kiểm tra từng dòng.
 *   Trùng Mã NV với hồ sơ có sẵn → cập nhật (giữ hợp đồng, tài khoản đã liên kết); Mã NV trống → tự cấp NVxxx.
 * - Ghi bằng writeBatch theo lô 400 dòng — nhập được hàng trăm, hàng nghìn hồ sơ một lần.
 */
import * as XLSX from 'xlsx';
import { collection, doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { boUndefined, ngayISO, type HopDong, type LoaiHopDong, type LoaiLuong, type NhanVien, type TrangThaiNV } from './hcns';
import { danhMucMacDinh, timChucVu, type DanhMucHCNS } from './danhMucHCNS';

type Truong = keyof Omit<NhanVien, 'id' | 'hopDong' | 'uid' | 'quanLyNvId' | 'viTri' | 'ngayNghiViec'>
  | 'hdLoai' | 'hdSo' | 'hdTu' | 'hdDen' | 'hdLuong';

interface Cot { k: Truong; ten: string; batBuoc?: boolean; dinhDang: string; viDu: string; rong: number }

export const COT_MAU: Cot[] = [
  { k: 'maNV', ten: 'Mã NV', dinhDang: 'Chữ + số, không trùng. Để trống: hệ thống tự cấp NVxxx. Trùng mã có sẵn: cập nhật hồ sơ đó', viDu: 'NV101', rong: 10 },
  { k: 'maChamCong', ten: 'Mã chấm công', dinhDang: 'Mã trên máy chấm công. Để trống: lấy phần số của Mã NV', viDu: '101', rong: 12 },
  { k: 'hoTen', ten: 'Họ tên', batBuoc: true, dinhDang: 'Họ và tên đầy đủ', viDu: 'Nguyễn Văn Bình', rong: 24 },
  { k: 'gioiTinh', ten: 'Giới tính', dinhDang: 'Nam / Nữ', viDu: 'Nam', rong: 9 },
  { k: 'ngaySinh', ten: 'Ngày sinh', dinhDang: 'dd/mm/yyyy', viDu: '15/08/1995', rong: 12 },
  { k: 'cccd', ten: 'CCCD', dinhDang: '12 số — nhập dạng chữ (Text) để giữ số 0 đầu', viDu: '079095001234', rong: 15 },
  { k: 'sdt', ten: 'SĐT', dinhDang: 'Nhập dạng chữ (Text) để giữ số 0 đầu', viDu: '0909123456', rong: 13 },
  { k: 'email', ten: 'Email', dinhDang: 'Email công việc (dùng liên kết tài khoản app)', viDu: 'binh.nv@draco.vn', rong: 24 },
  { k: 'diaChi', ten: 'Địa chỉ', dinhDang: 'Địa chỉ liên hệ', viDu: '12 Lê Lợi, Q.1, TP.HCM', rong: 28 },
  { k: 'phongBan', ten: 'Phòng ban', batBuoc: true, dinhDang: 'Đúng tên trong sheet DanhMuc. Để trống: lấy theo chức vụ', viDu: 'Phòng Kinh doanh', rong: 14 },
  { k: 'chucVu', ten: 'Chức vụ', batBuoc: true, dinhDang: 'Đúng tên chức vụ trong sheet DanhMuc (Danh mục tổ chức của HCNS)', viDu: 'Nhân viên kinh doanh', rong: 24 },
  { k: 'toSX', ten: 'Tổ', dinhDang: 'Tổ sản xuất / nhóm (nếu có)', viDu: 'Tổ CNC', rong: 12 },
  { k: 'ngayVaoLam', ten: 'Ngày vào làm', dinhDang: 'dd/mm/yyyy. Để trống: hôm nay', viDu: '01/03/2026', rong: 13 },
  { k: 'trangThai', ten: 'Trạng thái', dinhDang: 'Thử việc / Đang làm / Đã nghỉ. Để trống: Thử việc', viDu: 'Đang làm', rong: 11 },
  { k: 'loaiLuong', ten: 'Loại lương', dinhDang: 'Thời gian / Sản phẩm. Để trống: Thời gian', viDu: 'Thời gian', rong: 11 },
  { k: 'luongCoBan', ten: 'Lương cơ bản', dinhDang: 'Số tiền (đ / tháng)', viDu: '8500000', rong: 13 },
  { k: 'phuCap', ten: 'Phụ cấp', dinhDang: 'Số tiền (đ / tháng)', viDu: '500000', rong: 11 },
  { k: 'mucDongBH', ten: 'Mức đóng BH', dinhDang: 'Số tiền làm căn cứ đóng bảo hiểm', viDu: '6000000', rong: 13 },
  { k: 'soBHXH', ten: 'Số BHXH', dinhDang: 'Mã số BHXH (Text)', viDu: '7912345678', rong: 13 },
  { k: 'nguoiPhuThuoc', ten: 'Người phụ thuộc', dinhDang: 'Số người giảm trừ gia cảnh', viDu: '1', rong: 10 },
  { k: 'nganHang', ten: 'Ngân hàng', dinhDang: 'Tên / mã ngân hàng nhận lương', viDu: 'Vietcombank', rong: 14 },
  { k: 'soTaiKhoan', ten: 'Số tài khoản', dinhDang: 'Nhập dạng chữ (Text)', viDu: '0071000123456', rong: 16 },
  { k: 'hdLoai', ten: 'Loại HĐ', dinhDang: 'Thử việc / Xác định thời hạn / Không xác định thời hạn. Để trống: không tạo HĐ', viDu: 'Xác định thời hạn', rong: 18 },
  { k: 'hdSo', ten: 'Số HĐ', dinhDang: 'Số hợp đồng lao động', viDu: '15/2026/HĐLĐ', rong: 14 },
  { k: 'hdTu', ten: 'HĐ từ ngày', dinhDang: 'dd/mm/yyyy (bắt buộc khi có Loại HĐ)', viDu: '01/03/2026', rong: 12 },
  { k: 'hdDen', ten: 'HĐ đến ngày', dinhDang: 'dd/mm/yyyy (trống nếu không xác định thời hạn)', viDu: '28/02/2027', rong: 12 },
  { k: 'hdLuong', ten: 'Lương theo HĐ', dinhDang: 'Số tiền. Để trống: lấy Lương cơ bản', viDu: '8500000', rong: 13 },
  { k: 'ghiChu', ten: 'Ghi chú', dinhDang: 'Ghi chú khác', viDu: '', rong: 20 },
];
export const SHEET_MAU = 'HoSoNhanVien';

const boDau = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').replace(/[*\s.:_-]+/g, ' ').trim().toLowerCase();
const tieuDe = (c: Cot) => `${c.ten}${c.batBuoc ? ' *' : ''}`;

const TRANG_THAI: Record<string, TrangThaiNV> = { 'thu viec': 'thu_viec', 'dang lam': 'dang_lam', 'chinh thuc': 'dang_lam', 'da nghi': 'nghi_viec', 'nghi viec': 'nghi_viec' };
const LOAI_LUONG: Record<string, LoaiLuong> = { 'thoi gian': 'thoi_gian', 'san pham': 'san_pham' };
const LOAI_HD: Record<string, LoaiHopDong> = {
  'thu viec': 'thu_viec', 'xac dinh thoi han': 'xac_dinh', 'xac dinh': 'xac_dinh', 'co thoi han': 'xac_dinh',
  'khong xac dinh thoi han': 'khong_xac_dinh', 'khong xac dinh': 'khong_xac_dinh', 'vo thoi han': 'khong_xac_dinh',
};

/* ── File mẫu ── */
export function taoMauExcel(phongBan: string[], dmTC: DanhMucHCNS = danhMucMacDinh()): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([COT_MAU.map(tieuDe)]);
  ws['!cols'] = COT_MAU.map(c => ({ wch: Math.max(c.rong, tieuDe(c).length + 2) }));
  // Cột dạng chữ để giữ số 0 đầu (CCCD, SĐT, số tài khoản, số BHXH) — định dạng sẵn 500 dòng
  ['cccd', 'sdt', 'soTaiKhoan', 'soBHXH', 'maChamCong', 'maNV'].forEach(k => {
    const c = COT_MAU.findIndex(x => x.k === k);
    for (let r = 1; r <= 500; r++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      ws[ref] = { t: 's', v: '', z: '@' };
    }
  });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 500, c: COT_MAU.length - 1 } });
  XLSX.utils.book_append_sheet(wb, ws, SHEET_MAU);

  const hd = XLSX.utils.aoa_to_sheet([
    ['HƯỚNG DẪN ĐIỀN MẪU HỒ SƠ NHÂN VIÊN'],
    ['Điền ở sheet "HoSoNhanVien", mỗi dòng một nhân viên, bắt đầu từ dòng 2. Không đổi tên cột (có thể đổi thứ tự hoặc xoá cột không dùng). Cột có dấu * là bắt buộc.'],
    ['Trùng Mã NV với hồ sơ đã có: hồ sơ đó được cập nhật theo file (giữ nguyên tài khoản app đã liên kết). Ô để trống không xoá dữ liệu cũ.'],
    [],
    ['Cột', 'Bắt buộc', 'Định dạng / giá trị cho phép', 'Ví dụ'],
    ...COT_MAU.map(c => [c.ten, c.batBuoc ? 'Có' : '', c.dinhDang, c.viDu]),
  ]);
  hd['!cols'] = [{ wch: 18 }, { wch: 9 }, { wch: 80 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, hd, 'HuongDan');

  // Chức vụ theo Danh mục tổ chức (HCNS → Danh mục tổ chức)
  const pbDM = dmTC.phongBan.length ? dmTC.phongBan.map(p => p.ten) : phongBan;
  const cv = dmTC.chucVu.map(c => ({ ten: c.ten, pb: dmTC.phongBan.find(p => p.id === c.phongBanId)?.ten || '(Dùng chung)' }));
  const n = Math.max(pbDM.length, cv.length, 3);
  const dm = XLSX.utils.aoa_to_sheet([
    ['Phòng ban', 'Chức vụ', 'Thuộc phòng ban', 'Trạng thái', 'Loại lương', 'Loại HĐ', 'Giới tính'],
    ...Array.from({ length: n }, (_, i) => [
      pbDM[i] || '', cv[i]?.ten || '', cv[i]?.pb || '',
      ['Thử việc', 'Đang làm', 'Đã nghỉ'][i] || '', ['Thời gian', 'Sản phẩm'][i] || '',
      ['Thử việc', 'Xác định thời hạn', 'Không xác định thời hạn'][i] || '', ['Nam', 'Nữ'][i] || '',
    ]),
  ]);
  dm['!cols'] = [{ wch: 22 }, { wch: 28 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 24 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, dm, 'DanhMuc');
  return wb;
}

export function taiMauExcel(phongBan: string[], dmTC?: DanhMucHCNS) {
  XLSX.writeFile(taoMauExcel(phongBan, dmTC), 'Mau-ho-so-nhan-vien.xlsx');
}

/* ── Đọc & kiểm tra ── */
export interface DongNhap {
  dong: number;               // số dòng trong file (1 = tiêu đề)
  dl: Omit<NhanVien, 'id'>;
  hopDongMoi?: HopDong;
  idCu?: string;              // trùng Mã NV → cập nhật hồ sơ này
  loi: string[];
  canhBao: string[];
  /** Các trường có giá trị trong file (cập nhật chỉ ghi các trường này) */
  coGiaTri: Set<string>;
}

const ngayTuO = (v: any): string => {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !isNaN(+v)) return ngayISO(new Date(v.getFullYear(), v.getMonth(), v.getDate()));
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : '';
  }
  const s = String(v).trim();
  const hopLe = (y: number, mo: number, d: number) => {
    const dt = new Date(y, mo - 1, d);
    return y > 1900 && y < 2200 && dt.getMonth() === mo - 1 && dt.getDate() === d ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : 'x';
  };
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return hopLe(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (m) return hopLe(+m[1], +m[2], +m[3]);
  return 'x';
};
const soTuO = (v: any): number => {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').replace(/[^\d,.-]/g, '');
  if (!s) return 0;
  // 8.500.000 hoặc 8,500,000 → bỏ phân cách hàng nghìn
  return Number(s.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
};
const chuTuO = (v: any) => (v === null || v === undefined ? '' : String(v).trim());

export async function docFileExcel(file: File, dsCu: NhanVien[], phongBanCH: string[], dmTC: DanhMucHCNS = danhMucMacDinh()): Promise<{ dong: DongNhap[]; loiFile?: string }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const ten = wb.SheetNames.find(n => boDau(n) === boDau(SHEET_MAU)) || wb.SheetNames[0];
  const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[ten], { header: 1, raw: true, defval: '' });
  // Dòng tiêu đề: dòng đầu tiên có cột "Họ tên"
  const iTD = rows.findIndex(r => r.some(c => boDau(c) === 'ho ten'));
  if (iTD < 0) return { dong: [], loiFile: 'Không tìm thấy dòng tiêu đề có cột "Họ tên". Hãy dùng file mẫu.' };
  const td = rows[iTD].map(boDau);
  const viTriCot = new Map<Truong, number>();
  COT_MAU.forEach(c => { const i = td.indexOf(boDau(c.ten)); if (i >= 0) viTriCot.set(c.k, i); });
  // Tên cột khác thường gặp
  ([['sdt', ['so dien thoai', 'dien thoai']], ['cccd', ['cmnd', 'cmnd cccd', 'so cccd']], ['chucVu', ['vi tri', 'chuc danh']], ['hoTen', ['ho va ten']], ['maNV', ['ma nhan vien']]] as Array<[Truong, string[]]>)
    .forEach(([k, ds]) => { if (!viTriCot.has(k)) { const i = td.findIndex(t => ds.includes(t)); if (i >= 0) viTriCot.set(k, i); } });

  const maCu = new Map(dsCu.map(n => [n.maNV.trim().toUpperCase(), n]));
  const pbChuan = new Map([...phongBanCH, ...dmTC.phongBan.map(p => p.ten)].map(p => [boDau(p), p]));
  let soMax = dsCu.reduce((m, n) => Math.max(m, Number(n.maNV.replace(/\D/g, '')) || 0), 0);
  const daThay = new Map<string, number>();
  const kq: DongNhap[] = [];

  rows.slice(iTD + 1).forEach((r, k) => {
    const lay = (t: Truong) => { const i = viTriCot.get(t); return i === undefined ? '' : r[i]; };
    if (COT_MAU.every(c => chuTuO(lay(c.k)) === '')) return; // dòng trống
    const dong = iTD + k + 2;
    const loi: string[] = []; const canhBao: string[] = [];
    const coGiaTri = new Set<string>(COT_MAU.filter(c => chuTuO(lay(c.k)) !== '').map(c => c.k));

    let maNV = chuTuO(lay('maNV')).toUpperCase();
    const cu = maNV ? maCu.get(maNV) : undefined;
    if (!maNV) { soMax += 1; maNV = `NV${String(soMax).padStart(3, '0')}`; canhBao.push(`Tự cấp mã ${maNV}`); coGiaTri.add('maNV'); }
    else { const so = Number(maNV.replace(/\D/g, '')) || 0; if (!cu) soMax = Math.max(soMax, so); }
    if (daThay.has(maNV)) loi.push(`Trùng Mã NV ${maNV} với dòng ${daThay.get(maNV)}`);
    daThay.set(maNV, dong);

    const hoTen = chuTuO(lay('hoTen'));
    if (!hoTen && !cu) loi.push('Thiếu họ tên');

    const chucVuTho = chuTuO(lay('chucVu'));
    // Chức vụ phải có trong Danh mục tổ chức (chức vụ = vị trí hệ thống)
    const cvDM = chucVuTho ? timChucVu(dmTC, chucVuTho) : null;
    const viTri = chucVuTho ? (cvDM?.viTri || '') : (cu?.viTri || '');
    if (chucVuTho && !cvDM) loi.push(`Chức vụ "${chucVuTho}" không có trong Danh mục tổ chức (xem sheet DanhMuc)`);
    if (!chucVuTho && !cu) loi.push('Thiếu chức vụ');
    const chucVu = cvDM ? cvDM.ten : chucVuTho;

    const pbTho = chuTuO(lay('phongBan'));
    let phongBan = pbTho ? (pbChuan.get(boDau(pbTho)) || '') : '';
    if (pbTho && !phongBan) { phongBan = pbTho; canhBao.push(`Phòng ban "${pbTho}" chưa có trong cấu hình`); }
    if (!phongBan && viTri && !cu?.phongBan) { phongBan = cvDM?.phongBan || ''; if (phongBan) { canhBao.push(`Phòng ban lấy theo chức vụ: ${phongBan}`); coGiaTri.add('phongBan'); } }
    if (!phongBan && !cu?.phongBan) loi.push('Thiếu phòng ban');

    const ngay = (t: Truong, nhan: string) => { const v = ngayTuO(lay(t)); if (v === 'x') { loi.push(`${nhan} sai định dạng (dd/mm/yyyy)`); return ''; } return v; };
    const enumO = <T,>(t: Truong, bang: Record<string, T>, nhan: string): T | undefined => {
      const s = boDau(lay(t)); if (!s) return undefined;
      const v = bang[s]; if (v === undefined) loi.push(`${nhan} "${chuTuO(lay(t))}" không hợp lệ`); return v;
    };
    const gt = boDau(lay('gioiTinh'));
    const gioiTinh: 'nam' | 'nu' = gt === 'nu' || gt === 'female' ? 'nu' : 'nam';
    if (gt && !['nam', 'nu', 'male', 'female'].includes(gt)) loi.push(`Giới tính "${chuTuO(lay('gioiTinh'))}" không hợp lệ`);
    const email = chuTuO(lay('email'));
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) loi.push(`Email "${email}" không hợp lệ`);
    const cccd = chuTuO(lay('cccd')).replace(/\s/g, '');
    if (cccd && !/^\d{9}(\d{3})?$/.test(cccd)) canhBao.push('CCCD không đủ 12 số (kiểm tra số 0 đầu)');

    const ngaySinh = ngay('ngaySinh', 'Ngày sinh');
    const ngayVaoLam = ngay('ngayVaoLam', 'Ngày vào làm');
    const trangThai = enumO('trangThai', TRANG_THAI, 'Trạng thái');
    const loaiLuong = enumO('loaiLuong', LOAI_LUONG, 'Loại lương');
    const luongCoBan = soTuO(lay('luongCoBan'));

    const dl: Omit<NhanVien, 'id'> = {
      maNV, maChamCong: chuTuO(lay('maChamCong')) || cu?.maChamCong || String(Number(maNV.replace(/\D/g, '')) || ''),
      hoTen: hoTen || cu?.hoTen || '', gioiTinh, ngaySinh, cccd, sdt: chuTuO(lay('sdt')), email, diaChi: chuTuO(lay('diaChi')),
      phongBan: phongBan || cu?.phongBan || '', chucVu: chucVu || cu?.chucVu || '', viTri: viTri || undefined, toSX: chuTuO(lay('toSX')),
      ngayVaoLam: ngayVaoLam || cu?.ngayVaoLam || ngayISO(new Date()), trangThai: trangThai || cu?.trangThai || 'thu_viec',
      loaiLuong: loaiLuong || cu?.loaiLuong || 'thoi_gian', luongCoBan, phuCap: soTuO(lay('phuCap')), mucDongBH: soTuO(lay('mucDongBH')),
      soBHXH: chuTuO(lay('soBHXH')), nguoiPhuThuoc: Math.max(0, Math.round(soTuO(lay('nguoiPhuThuoc')))),
      nganHang: chuTuO(lay('nganHang')), soTaiKhoan: chuTuO(lay('soTaiKhoan')).replace(/\s/g, ''),
      hopDong: cu?.hopDong || [], ghiChu: chuTuO(lay('ghiChu')), uid: cu?.uid || '',
    };
    if (viTri) coGiaTri.add('viTri');
    if (dl.trangThai === 'nghi_viec' && !cu?.ngayNghiViec) canhBao.push('Trạng thái Đã nghỉ — nhớ cập nhật ngày nghỉ việc');

    let hopDongMoi: HopDong | undefined;
    const hdLoai = enumO('hdLoai', LOAI_HD, 'Loại HĐ');
    if (hdLoai) {
      const tu = ngay('hdTu', 'HĐ từ ngày'); const den = ngay('hdDen', 'HĐ đến ngày');
      if (!tu) loi.push('Có Loại HĐ nhưng thiếu "HĐ từ ngày"');
      if (hdLoai !== 'khong_xac_dinh' && !den) canhBao.push('HĐ có thời hạn nhưng thiếu ngày kết thúc');
      if (den && tu && den < tu) loi.push('HĐ đến ngày trước HĐ từ ngày');
      const so = chuTuO(lay('hdSo'));
      if (tu && !(dl.hopDong || []).some(h => h.tuNgay === tu && h.loai === hdLoai)) {
        hopDongMoi = { id: `hd_${Date.now().toString(36)}_${k}`, so, loai: hdLoai, tuNgay: tu, denNgay: hdLoai === 'khong_xac_dinh' ? '' : den, luong: soTuO(lay('hdLuong')) || luongCoBan };
      } else if (tu) canhBao.push('Hợp đồng cùng loại, cùng ngày bắt đầu đã có — bỏ qua');
    }
    kq.push({ dong, dl, hopDongMoi, idCu: cu?.id, loi, canhBao, coGiaTri });
  });
  return { dong: kq };
}

/** Ghi các dòng hợp lệ — hồ sơ mới thêm đủ; hồ sơ trùng mã chỉ ghi các cột có giá trị trong file */
export async function ghiHoSo(ds: DongNhap[], onTienDo?: (xong: number) => void): Promise<{ moi: number; capNhat: number }> {
  let moi = 0; let capNhat = 0; let xong = 0;
  const hopLe = ds.filter(d => !d.loi.length);
  for (let i = 0; i < hopLe.length; i += 400) {
    const batch = writeBatch(db);
    hopLe.slice(i, i + 400).forEach(d => {
      const hopDong = d.hopDongMoi ? [...(d.dl.hopDong || []), d.hopDongMoi] : d.dl.hopDong;
      if (d.idCu) {
        const sua: Record<string, any> = {};
        d.coGiaTri.forEach(k => { if (k in d.dl) sua[k] = (d.dl as any)[k]; });
        if (d.coGiaTri.has('chucVu')) sua.chucVu = d.dl.chucVu;
        if (d.hopDongMoi) sua.hopDong = hopDong;
        batch.update(doc(db, 'hrEmployees', d.idCu), boUndefined({ ...sua, capNhatTuExcel: new Date().toISOString() }));
        capNhat += 1;
      } else {
        batch.set(doc(collection(db, 'hrEmployees')), boUndefined({ ...d.dl, hopDong, nhapTuExcel: new Date().toISOString(), createdAt: new Date().toISOString() }));
        moi += 1;
      }
    });
    await batch.commit();
    xong += Math.min(400, hopLe.length - i);
    onTienDo?.(xong);
  }
  return { moi, capNhat };
}
