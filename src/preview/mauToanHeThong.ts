/**
 * DỮ LIỆU MẪU TOÀN HỆ THỐNG (chỉ bản demo) — chạy thử mọi phân hệ trên cùng một câu chuyện:
 *
 *   Kinh doanh : 3 khách hàng, 2 dự án kinh doanh, 2 hợp đồng khách (đợt thanh toán, đã thu một phần)
 *   Dự án      : MAU-VILLA (biệt thự, đang thi công) & MAU-CANHO (căn hộ, chuẩn bị) — BOQ/WBS, scope thi công,
 *                nhật ký, tiến độ khối lượng, giao nhận công trường, hồ sơ chất lượng
 *   Sản xuất   : BOM cấu kiện có tiến độ QC trắng / sơn / hoàn thiện / đóng gói theo từng sản phẩm, việc kế hoạch
 *   Cung ứng   : 4 NCC, 8 vật tư có tồn, BOM vật tư, đề nghị cung ứng, đề nghị mua hàng, PO, hợp đồng NCC, ĐNTT,
 *                nhập / xuất kho, phiếu yêu cầu xuất (chờ GĐ nhà máy / chờ thủ kho / đã xuất) + bộ Gia công ngoài
 *   Tài chính  : phiếu thu chi, ngân sách dự án, đề nghị tạm ứng / thanh toán cá nhân
 *   HCNS       : 10 nhân viên, chấm công tháng này, đơn nghỉ phép, công tác, tài sản, VPP, công văn, đề nghị thiết bị
 *
 * Mọi chứng từ có id bắt đầu bằng "mau_" (dự án: MAU-VILLA, MAU-CANHO) — nạp lại không trùng, xoá được trọn bộ.
 */
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { napMauGCN, xoaMauGCN } from '../lib/mauGiaCongNgoai';
import { napMauBomChinh, xoaMauBomChinh } from './mauBomChinh';
import { napMauNganSach, xoaMauNganSach } from './mauNganSach';
import { napMauXuongDoiTac, xoaMauXuongDoiTac } from './mauXuongDoiTac';
import { maBOQDayDu, vietTatCongViec } from '../lib/projectCodes';

type Ghi = [string, string, Record<string, any>];

const NGAY = 864e5;
const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const ngay = (lech: number) => iso(new Date(Date.now() + lech * NGAY));
const luc = (truoc: number) => new Date(Date.now() - truoc * NGAY).toISOString();
const vn = (truoc: number) => new Date(Date.now() - truoc * NGAY).toLocaleString('vi-VN');
const thangLech = (k: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + k); return iso(d).slice(0, 7); };

/* ── danh mục chung ── */
const KH = [
  { id: 'mau_kh1', customerCode: 'MAU-KH01', name: 'Công ty CP Đầu tư Mẫu An Phú', taxCode: '0312345678', contactPerson: 'Ông Lê Minh Quân', phone: '0903 100 200', email: 'quan@anphu-mau.vn', address: '12 Nguyễn Văn Hưởng, Thảo Điền, TP Thủ Đức' },
  { id: 'mau_kh2', customerCode: 'MAU-KH02', name: 'Bà Trần Thu Hà', taxCode: '', contactPerson: 'Bà Trần Thu Hà', phone: '0909 222 333', email: 'thuha@gmail.com', address: 'Sala, An Lợi Đông, TP Thủ Đức' },
  { id: 'mau_kh3', customerCode: 'MAU-KH03', name: 'Khách sạn Mẫu Biển Xanh', taxCode: '4201234567', contactPerson: 'Ông Phạm Hải', phone: '0912 345 678', email: 'haipham@bienxanh-mau.vn', address: 'Trần Phú, Nha Trang' },
];
const NCC = [
  { id: 'mau_ncc1', supplierCode: 'MAU-NCC-VAN', name: 'Ván gỗ Mẫu An Cường', phone: '028 3888 1111', email: 'sales@van-mau.vn', nhomHang: 'Ván công nghiệp' },
  { id: 'mau_ncc2', supplierCode: 'MAU-NCC-PK', name: 'Phụ kiện Mẫu Hafele', phone: '028 3888 2222', email: 'pk@phukien-mau.vn', nhomHang: 'Phụ kiện' },
  { id: 'mau_ncc3', supplierCode: 'MAU-NCC-SON', name: 'Sơn gỗ Mẫu Inchem', phone: '028 3888 3333', email: 'son@son-mau.vn', nhomHang: 'Sơn' },
  { id: 'mau_ncc4', supplierCode: 'MAU-NCC-DA', name: 'Đá Mẫu Vicostone', phone: '028 3888 4444', email: 'da@da-mau.vn', nhomHang: 'Đá' },
];
/** [id, mã, tên, nhóm, ĐVT, tồn, tồn tối thiểu, đơn giá, mã TH, tên TH, quy cách, loại kho] */
const VT: Array<[string, string, string, string, string, number, number, number, string, string, string, string]> = [
  ['mau_vt1', 'MAU-MDF-18-MEL', 'MDF chống ẩm 18mm Melamine 2 mặt', 'Ván công nghiệp', 'Tấm', 42, 20, 685000, 'MS-388', 'An Cường', '1220×2440×18', 'bom'],
  ['mau_vt2', 'MAU-MDF-9-MEL', 'MDF chống ẩm 9mm Melamine 2 mặt', 'Ván công nghiệp', 'Tấm', 18, 10, 455000, 'MS-388', 'An Cường', '1220×2440×9', 'bom'],
  ['mau_vt3', 'MAU-ACR-18', 'MDF 18mm phủ Acrylic bóng gương', 'Ván công nghiệp', 'Tấm', 8, 6, 1650000, 'AC-102', 'An Cường', '1220×2440×18', 'bom'],
  ['mau_vt4', 'MAU-BL-GIAMCHAN', 'Bản lề giảm chấn trùm ngoài', 'Phụ kiện', 'Cái', 240, 100, 38000, '311.01.500', 'Hafele', 'Góc mở 110°', 'bom'],
  ['mau_vt5', 'MAU-RAY-500', 'Ray bi giảm chấn 500mm', 'Phụ kiện', 'Bộ', 36, 30, 165000, '433.32.050', 'Hafele', 'L500, tải 35kg', 'bom'],
  ['mau_vt6', 'MAU-SON-PU', 'Sơn PU lót trắng', 'Sơn', 'Lít', 64, 40, 92000, 'PU-W01', 'Inchem', 'Thùng 20L', 'tieu_hao'],
  ['mau_vt7', 'MAU-KEO-PVA', 'Keo dán gỗ PVA', 'Hoá chất', 'Kg', 25, 20, 48000, 'D3', 'Dongnai', 'Can 5kg', 'tieu_hao'],
  ['mau_vt8', 'MAU-TAYNAM-160', 'Tay nắm nhôm âm 160mm', 'Phụ kiện', 'Cái', 4, 50, 52000, 'TN-160', 'Hafele', 'Đen mờ', 'bom'],
];
const vtTen = (ma: string) => VT.find(v => v[1] === ma)?.[2] || ma;
const vtDVT = (ma: string) => VT.find(v => v[1] === ma)?.[4] || '';
const vtGia = (ma: string) => VT.find(v => v[1] === ma)?.[7] || 0;
const vtId = (ma: string) => VT.find(v => v[1] === ma)?.[0] || '';

const NV = [
  ['mau_nv01', 'MNV01', 'Nguyễn Thành Đạt', 'nam', 'Ban Giám đốc', 'Giám đốc điều hành', 'ceo', 45000000],
  ['mau_nv02', 'MNV02', 'Lê Thị Kế Hoạch', 'nu', 'Phòng Kế hoạch', 'Trưởng phòng kế hoạch', 'planning_manager', 22000000],
  ['mau_nv03', 'MNV03', 'Trần Văn Kho', 'nam', 'Kho', 'Thủ kho kiêm mua hàng', 'warehouse_manager', 14000000],
  ['mau_nv04', 'MNV04', 'Phạm Quốc Dự', 'nam', 'Phòng Dự án', 'Quản lý dự án', 'project_manager', 25000000],
  ['mau_nv05', 'MNV05', 'Võ Minh Trường', 'nam', 'Phòng Dự án', 'Chỉ huy trưởng', 'site_commander', 20000000],
  ['mau_nv06', 'MNV06', 'Đỗ Thị Kế Toán', 'nu', 'Phòng Kế toán', 'Kế toán trưởng', 'accountant', 20000000],
  ['mau_nv07', 'MNV07', 'Huỳnh Văn Sơn', 'nam', 'Sản xuất', 'Tổ trưởng tổ sơn', 'production_staff', 13000000],
  ['mau_nv08', 'MNV08', 'Bùi Thị Lắp', 'nu', 'Sản xuất', 'Công nhân lắp ráp', 'production_staff', 9500000],
  ['mau_nv09', 'MNV09', 'Ngô Văn QC', 'nam', 'QC', 'Nhân viên QC', 'qc_staff', 11000000],
  ['mau_nv10', 'MNV10', 'Mai Thu Sale', 'nu', 'Phòng Kinh doanh', 'Nhân viên kinh doanh', 'sale_staff', 12000000],
] as const;

/* ── dự án ── */
const DA = [
  { id: 'MAU-VILLA', projectCode: 'MAU-VILLA', projectName: 'Biệt thự mẫu Thảo Điền', customerCode: 'MAU-KH01', diaDiem: 'Thảo Điền, TP Thủ Đức', giaTriHopDong: 2420000000, ngayBatDau: ngay(-45), ngayKetThuc: ngay(40), duAnKDId: 'mau_kd1' },
  { id: 'MAU-CANHO', projectCode: 'MAU-CANHO', projectName: 'Căn hộ mẫu Sala 3PN', customerCode: 'MAU-KH02', diaDiem: 'Sala, TP Thủ Đức', giaTriHopDong: 864000000, ngayBatDau: ngay(-5), ngayKetThuc: ngay(55) },
];
/** BOQ / WBS: [dự án, mã, tên, ĐVT, KL, đơn giá, bộ phận] */
const BOQ: Array<[string, string, string, string, number, number, string]> = [
  ['MAU-VILLA', '01', 'Hệ tủ bếp', 'bộ', 1, 0, 'nha_may'],
  ['MAU-VILLA', '01.01', 'Tủ bếp dưới MDF chống ẩm, cánh Acrylic', 'md', 6.2, 9500000, 'nha_may'],
  ['MAU-VILLA', '01.02', 'Tủ bếp trên cánh kính khung nhôm', 'md', 4.8, 7800000, 'nha_may'],
  ['MAU-VILLA', '01.03', 'Mặt đá bếp thạch anh 20mm', 'md', 6.2, 6500000, 'cong_truong'],
  ['MAU-VILLA', '02', 'Tủ áo phòng ngủ', 'bộ', 3, 0, 'nha_may'],
  ['MAU-VILLA', '02.01', 'Tủ áo cánh lùa kịch trần', 'm2', 18.5, 4200000, 'nha_may'],
  ['MAU-VILLA', '03', 'Ốp vách gỗ phòng khách', 'm2', 32, 2650000, 'nha_may'],
  ['MAU-VILLA', '04', 'Lắp đặt hoàn thiện tại công trình', 'gói', 1, 185000000, 'cong_truong'],
  ['MAU-CANHO', '01', 'Tủ bếp chữ L', 'md', 5.4, 8900000, 'nha_may'],
  ['MAU-CANHO', '02', 'Tủ áo 3 phòng ngủ', 'm2', 22, 3900000, 'nha_may'],
  ['MAU-CANHO', '03', 'Kệ tivi + vách trang trí', 'bộ', 1, 68000000, 'nha_may'],
  ['MAU-CANHO', '04', 'Lắp đặt hoàn thiện', 'gói', 1, 72000000, 'cong_truong'],
];
/** Cấu kiện sản xuất: [dự án, mã, cụm, vật liệu, SL, phân loại, khu vực, số SP đã qua: trắng/sơn/hoàn thiện/đóng gói] */
const CK: Array<[string, string, string, string, number, string, string, [number, number, number, number]]> = [
  ['MAU-VILLA', 'VL-TBD-01', 'Thùng tủ bếp dưới', 'MDF chống ẩm 18mm', 6, 'Thùng', 'Bếp', [6, 6, 6, 4]],
  ['MAU-VILLA', 'VL-CBD-01', 'Cánh tủ bếp dưới Acrylic', 'MDF Acrylic 18mm', 10, 'Cánh', 'Bếp', [10, 8, 6, 2]],
  ['MAU-VILLA', 'VL-TBT-02', 'Thùng tủ bếp trên', 'MDF chống ẩm 18mm', 5, 'Thùng', 'Bếp', [5, 5, 3, 0]],
  ['MAU-VILLA', 'VL-TA-03', 'Thùng tủ áo master', 'MDF Melamine 18mm', 4, 'Thùng', 'Phòng ngủ', [4, 2, 0, 0]],
  ['MAU-VILLA', 'VL-CL-03', 'Cánh lùa tủ áo', 'MDF Melamine 18mm', 6, 'Cánh', 'Phòng ngủ', [3, 0, 0, 0]],
  ['MAU-VILLA', 'VL-OV-04', 'Tấm ốp vách phòng khách', 'MDF veneer sồi', 16, 'CTHT', 'Phòng khách', [12, 8, 4, 0]],
  ['MAU-CANHO', 'CH-TB-01', 'Thùng tủ bếp chữ L', 'MDF chống ẩm 18mm', 7, 'Thùng', 'Bếp', [3, 0, 0, 0]],
  ['MAU-CANHO', 'CH-KTV-03', 'Kệ tivi treo', 'MDF Melamine 18mm', 2, 'Thùng', 'Phòng khách', [0, 0, 0, 0]],
];

function dsMau(): Ghi[] {
  const g: Ghi[] = [];
  const add = (c: string, id: string, d: Record<string, any>) => g.push([c, id, d]);
  const nguoi = 'Dữ liệu mẫu';

  /* ═════ Quản trị / danh mục ═════ */
  KH.forEach(k => add('customerProfiles', k.id, { ...k, note: 'Khách hàng mẫu', createdAt: luc(120), createdByName: nguoi }));
  NCC.forEach(n => add('suppliers', n.id, { supplierCode: n.supplierCode, name: n.name, phone: n.phone, email: n.email, nhomHang: n.nhomHang, status: 'active', createdAt: luc(150) }));
  VT.forEach(([id, code, name, category, unit, ton, min, gia, maTH, tenTH, quyCach, loaiKho]) => add('materials', id, {
    code, name, category, unit, currentStock: ton, minStock: min, donGia: gia, maThuongHieu: maTH, brand: tenTH, quyCach, loaiKho, status: 'active', createdAt: luc(150),
  }));

  /* ═════ Kinh doanh ═════ */
  add('salesProjects', 'mau_kd1', {
    maKD: 'KD-MAU-KH01-01', customerCode: 'MAU-KH01', customerName: KH[0].name, tenDuAn: 'Nội thất biệt thự Thảo Điền', diaDiem: 'Thảo Điền, TP Thủ Đức',
    ghiChu: 'Khách cần hoàn thiện trước Tết', boq: [], banVe: [], giaTriBOQ: 2240000000, trangThai: 'da_tao', projectCode: 'MAU-VILLA',
    daTaoBoi: 'Phạm Quốc Dự', daTaoLuc: vn(46), taoBoi: 'Mai Thu Sale', taoUid: '', taoLuc: luc(60), createdAt: luc(60),
  });
  add('salesProjects', 'mau_kd2', {
    maKD: 'KD-MAU-KH03-01', customerCode: 'MAU-KH03', customerName: KH[2].name, tenDuAn: 'Nội thất 40 phòng khách sạn Biển Xanh', diaDiem: 'Nha Trang',
    ghiChu: 'Đang báo giá, chờ khách duyệt phương án', boq: [], banVe: [], giaTriBOQ: 5600000000, trangThai: 'cho_qlda',
    taoBoi: 'Mai Thu Sale', taoUid: '', taoLuc: luc(6), createdAt: luc(6),
  });
  const hdKhach = (id: string, soHD: string, da: typeof DA[number], kh: typeof KH[number], gt: number, dots: Array<[string, number, string, number]>) => add('contracts', id, {
    loai: 'khach', soHD, tenHD: `Thiết kế, sản xuất và lắp đặt nội thất ${da.projectName}`, ngayKy: ngay(-48), ngayHetHan: ngay(120),
    doiTacCode: kh.customerCode, doiTacTen: kh.name, projectCode: da.projectCode, projectName: da.projectName,
    ...(da.duAnKDId ? { duAnKDId: da.duAnKDId, maKD: 'KD-MAU-KH01-01' } : {}),
    giaTriTruocThue: Math.round(gt / 1.08), vat: 8, giaTri: gt, phuLuc: [],
    dotTT: dots.map(([ten, tyLe, han, i]) => ({ id: `mau_dot${i}`, ten, tyLe, soTien: Math.round(gt * tyLe / 100), dieuKien: '', han })),
    baoHanhThang: 12, giuLaiBH: 5, baoLanh: [], trangThai: 'hieu_luc', tep: [], nguoiPhuTrach: 'Mai Thu Sale', ghiChu: '', createdAt: luc(48), createdByName: nguoi,
  });
  hdKhach('mau_hdk1', '01/2026/HĐKT/DRACO-MAU-VILLA', DA[0], KH[0], DA[0].giaTriHopDong, [['Tạm ứng ký hợp đồng', 30, ngay(-46), 1], ['Giao hàng tại công trình', 40, ngay(10), 2], ['Nghiệm thu bàn giao', 25, ngay(45), 3], ['Hết bảo hành', 5, ngay(410), 4]]);
  hdKhach('mau_hdk2', '02/2026/HĐKT/DRACO-MAU-CANHO', DA[1], KH[1], DA[1].giaTriHopDong, [['Tạm ứng', 50, ngay(-3), 1], ['Bàn giao', 50, ngay(55), 2]]);

  /* ═════ Dự án ═════ */
  DA.forEach((d, i) => add('projectConfigs', d.id, {
    projectCode: d.projectCode, projectName: d.projectName, customerCode: d.customerCode, diaDiem: d.diaDiem, giaTriHopDong: d.giaTriHopDong,
    ngayBatDau: d.ngayBatDau, ngayKetThuc: d.ngayKetThuc, ghiChu: 'Dự án mẫu', qldaTen: 'Phạm Quốc Dự', chtTen: 'Võ Minh Trường', gsTen: '',
    qldaUid: '', chtUid: '', gsUid: '', projectOrder: -1000 - i, isCompleted: false, createdAt: luc(46 - i * 40), createdByName: nguoi,
    ...(d.duAnKDId ? { duAnKDId: d.duAnKDId } : {}),
    // MAU-VILLA: cập nhật WBS lần 2 làm đổi BOQ Nhà máy → Kỹ thuật thấy cảnh báo bổ sung hồ sơ (lib/boqNhaMayKT)
    ...(d.projectCode === 'MAU-VILLA' ? (() => {
      const dong = BOQ.filter(b => b[0] === 'MAU-VILLA' && b[6] === 'nha_may' && !BOQ.some(x => x[0] === 'MAU-VILLA' && x[1].startsWith(`${b[1]}.`)))
        .map(b => ({ code: b[1], name: b[2], unit: b[3], quantity: b[4], ghiChu: '' }));
      const luc2 = new Date(Date.now() - 2 * 864e5).toLocaleString('vi-VN');
      const luc1 = new Date(Date.now() - 20 * 864e5).toLocaleString('vi-VN');
      const ban1 = { phienBan: 1, luc: luc1, boi: 'Phạm Quốc Dự', dong: [
        ...dong.filter(x => x.code !== '03').map(x => (x.code === '01.01' ? { ...x, quantity: 5.8 } : x)),
        { code: '01.04', name: 'Tủ đồ khô âm tường', unit: 'md', quantity: 1.2, ghiChu: '' },
      ].sort((x, y) => x.code.localeCompare(y.code, 'vi', { numeric: true })) };
      return {
        boqNhaMayLS: [ban1, { phienBan: 2, luc: luc2, boi: 'Phạm Quốc Dự', dong }],
        boqNhaMay: { phienBan: 2, luc: luc2, boi: 'Phạm Quốc Dự', dong },
        boqThayDoi: {
          phienBan: 2, luc: luc2, boi: 'Phạm Quốc Dự',
          them: dong.filter(x => x.code === '03'),
          doi: [{ code: '01.01', name: 'Tủ bếp dưới MDF chống ẩm, cánh Acrylic', truoc: { quantity: 5.8 }, sau: { quantity: 6.2 } }],
          bo: [{ code: '01.04', name: 'Tủ đồ khô âm tường', unit: 'md', quantity: 1.2, ghiChu: '' }],
        },
      };
    })() : {}),
  }));
  BOQ.forEach(([pc, code, name, unit, quantity, unitPrice, boPhan], i) => add('projectBOQ', `mau_boq${i + 1}`, {
    projectCode: pc, code, name, tat: '', unit, quantity, unitPrice, boPhan, ghiChu: '', hangBu: false, lyDoBu: '', createdAt: luc(44), createdByName: 'Phạm Quốc Dự',
    // Cột Phân bổ: mục lắp đặt căn hộ chia Nhân công + Giao khoán → phân rã tự sinh ở Scope thi công
    ...(pc === 'MAU-CANHO' && code === '04' ? { phanBo: ['nhan_cong', 'giao_khoan'] } : {}),
  }));
  {
    const i = BOQ.findIndex(b => b[0] === 'MAU-CANHO' && b[1] === '04');
    if (i >= 0) {
      const b = BOQ[i];
      const maBOQ = maBOQDayDu('MAU-CANHO', '04', vietTatCongViec(String(b[2])));
      (['nhan_cong', 'giao_khoan'] as const).forEach(nhom => add('scopeLines', `pb_mau_boq${i + 1}_${nhom}`, {
        projectCode: 'MAU-CANHO', wbsId: `mau_boq${i + 1}`, wbsCode: '04', maBOQ, congViec: b[2], nhom,
        ma: `${maBOQ}-${nhom === 'nhan_cong' ? 'NC' : 'GK'}01`, ten: `${nhom === 'nhan_cong' ? 'Nhân công' : 'Giao khoán'} ${b[2]}`,
        dvt: b[3], khoiLuong: b[4], ghiChu: '', materialCode: '', maThuongHieu: '', tenThuongHieu: '', quyCach: '',
        tuDongBOQ: true, createdByName: 'Theo phân bổ BOQ', createdAt: luc(30),
      }));
    }
  }
  const scope: Array<[string, string, string, string, string, string, number, string?]> = [
    ['mau_boq2', '01.01', 'vat_tu', 'VT01', 'MDF chống ẩm 18mm Melamine 2 mặt', 'Tấm', 28, 'MAU-MDF-18-MEL'],
    ['mau_boq2', '01.01', 'vat_tu', 'VT02', 'Bản lề giảm chấn trùm ngoài', 'Cái', 64, 'MAU-BL-GIAMCHAN'],
    ['mau_boq4', '01.03', 'gia_cong', 'GC01', 'Mặt đá thạch anh 20mm gia công khoét chậu', 'md', 6.2],
    ['mau_boq8', '04', 'nhan_cong', 'NC01', 'Tổ lắp đặt tủ bếp, tủ áo', 'công', 45],
    ['mau_boq8', '04', 'giao_khoan', 'GK01', 'Khoán điện chiếu sáng tủ', 'gói', 1],
  ];
  scope.forEach(([wbsId, wbsCode, nhom, hau, ten, dvt, kl, mat], i) => {
    const b = BOQ[Number(wbsId.replace('mau_boq', '')) - 1];
    add('scopeLines', `mau_sc${i + 1}`, {
      projectCode: 'MAU-VILLA', wbsId, wbsCode, maBOQ: wbsCode, congViec: b[2], nhom, ma: `${wbsCode}-${hau}`, ten, dvt, khoiLuong: kl,
      ...(mat ? { materialCode: mat, maThuongHieu: VT.find(v => v[1] === mat)?.[8] || '', tenThuongHieu: VT.find(v => v[1] === mat)?.[9] || '', quyCach: VT.find(v => v[1] === mat)?.[10] || '' } : {}),
      stt: i + 1, createdByName: 'Võ Minh Trường', createdAt: luc(30),
    });
  });
  [[3, 'Nắng', 14, 'Lắp tủ bếp dưới khu bếp chính; đo đạc lại vách phòng khách', 'Thiếu 2 tay nắm âm, đã báo kho'], [2, 'Mưa rào', 9, 'Lắp tủ bếp trên, căn chỉnh cánh', ''], [1, 'Nắng gián đoạn', 12, 'Bắt đầu lắp tủ áo phòng master', 'Trần thạch cao lệch 12mm, chờ chủ đầu tư quyết']]
    .forEach(([t, tt, nl, cv, vm], i) => add('constructionLogs', `mau_nk${i + 1}`, {
      projectCode: 'MAU-VILLA', projectName: DA[0].projectName, ngay: ngay(-(t as number)), thoiTiet: tt, nhanLuc: nl, thauPhu: 'Tổ lắp đặt Minh Phát',
      congViec: cv, vatTu: 'Theo phiếu giao nhận', vuongMac: vm, anToan: 'Đã nhắc đeo dây an toàn khi làm trên giàn', yKien: '',
      nhanSu: [{ ten: 'Võ Minh Trường', chucDanh: 'Chỉ huy trưởng' }], anh: [], createdAt: luc(t as number), createdBy: '', createdByName: 'Võ Minh Trường',
    }));
  add('constructionLogs', 'mau_nk4', {
    projectCode: 'MAU-CANHO', projectName: DA[1].projectName, ngay: ngay(-1), thoiTiet: 'Nắng', nhanLuc: 4, thauPhu: '', congViec: 'Khảo sát hiện trạng, đo đạc chi tiết 3 phòng ngủ và bếp',
    vatTu: '', vuongMac: 'Ổ điện bếp lệch so với bản vẽ, chờ khách xác nhận', anToan: '', yKien: '', nhanSu: [{ ten: 'Võ Minh Trường', chucDanh: 'Chỉ huy trưởng' }], anh: [], createdAt: luc(1), createdBy: '', createdByName: 'Võ Minh Trường',
  });
  [['01.01', 4.4, 71], ['01.02', 2.4, 50], ['03', 12, 38], ['04', 0.3, 30]].forEach(([wbs, kl, td]) => add('constructionProgress', `MAU-VILLA__${wbs}`, {
    projectCode: 'MAU-VILLA', maWBS: wbs, khoiLuong: kl, tienDo: td, ghiChu: '', capNhatNgay: ngay(-1), capNhatKy: 'ngay', nguoiCapNhat: 'Võ Minh Trường',
    lichSu: [{ ngay: ngay(-1), ky: 'ngay', phatSinh: kl, khoiLuong: kl, tienDo: td, nguoi: 'Võ Minh Trường' }], capNhatLuc: luc(1),
  }));
  add('siteDeliveries', 'mau_gnct1', {
    soPhieu: 'GNCT-MAU-VILLA-001', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, ngay: ngay(-6), giaoTu: 'nha_may', nguoiGiao: 'Xe xưởng — tài xế Hùng', bienSo: '51C-123.45',
    ghiChu: 'Đợt 1 tủ bếp', dong: [{ wbsCode: '01.01', name: BOQ[1][2], unit: 'md', boPhan: 'nha_may', slWbs: 6.2, slTruoc: 0, slNhan: 4.4, tinhTrang: 'dat', ghiChu: '' }],
    trangThai: 'da_duyet', taoBoi: 'Võ Minh Trường', taoUid: '', taoLuc: luc(6), duyetQLDA: { boi: 'Phạm Quốc Dự', luc: luc(5) }, duyetCEO: { boi: 'Nguyễn Thành Đạt', luc: luc(5) }, createdAt: luc(6),
  });
  add('siteDeliveries', 'mau_gnct2', {
    soPhieu: 'GNCT-MAU-VILLA-002', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, ngay: ngay(-1), giaoTu: 'nha_may', nguoiGiao: 'Xe xưởng — tài xế Hùng', bienSo: '51C-123.45',
    ghiChu: 'Đợt 2 tủ bếp trên + tấm ốp', dong: [
      { wbsCode: '01.02', name: BOQ[2][2], unit: 'md', boPhan: 'nha_may', slWbs: 4.8, slTruoc: 0, slNhan: 2.4, tinhTrang: 'dat', ghiChu: '' },
      { wbsCode: '03', name: BOQ[6][2], unit: 'm2', boPhan: 'nha_may', slWbs: 32, slTruoc: 0, slNhan: 12, tinhTrang: 'loi', ghiChu: '2 tấm trầy mặt, trả xưởng' },
    ], trangThai: 'cho_qlda', taoBoi: 'Võ Minh Trường', taoUid: '', taoLuc: luc(1), createdAt: luc(1),
  });
  add('qualityRecords', 'mau_qr1', { loai: 'vat_lieu', projectCode: 'MAU-VILLA', materialCode: 'MAU-ACR-18', materialName: vtTen('MAU-ACR-18'), unit: 'Tấm', ketQua: 'dat', nguoiNghiemThu: 'Phạm Quốc Dự', ngayNghiemThu: ngay(-20), files: [], ghiChu: 'Mẫu màu khách đã duyệt', createdAt: luc(20) });
  add('qualityRecords', 'mau_qr2', {
    loai: 'nghiem_thu', projectCode: 'MAU-VILLA', soPhieu: 'NT-MAU-VILLA-001', maWBS: '01.01', tenCongViec: BOQ[1][2], viTri: 'Bếp tầng 1', khoiLuong: 4.4, donVi: 'md',
    ngayYeuCau: ngay(-3), ngayNghiemThu: ngay(-2), thanhPhan: [{ ten: 'Phạm Quốc Dự', chucDanh: 'QLDA', donVi: 'Nhà thầu' }, { ten: 'Lê Minh Quân', chucDanh: 'Đại diện CĐT', donVi: 'Chủ đầu tư' }],
    trangThai: 'da_nghiem_thu', ketQua: 'dat_dk', tonTai: 'Chỉnh khe cánh 2 tủ góc', files: [], createdAt: luc(3), createdByName: 'Phạm Quốc Dự', nghiemThuBoi: 'Phạm Quốc Dự',
  });
  add('qualityRecords', 'mau_qr3', {
    loai: 'nghiem_thu', projectCode: 'MAU-VILLA', soPhieu: 'NT-MAU-VILLA-002', maWBS: '01.02', tenCongViec: BOQ[2][2], viTri: 'Bếp tầng 1', khoiLuong: 2.4, donVi: 'md',
    ngayYeuCau: ngay(0), ngayNghiemThu: ngay(3), thanhPhan: [{ ten: 'Phạm Quốc Dự', chucDanh: 'QLDA', donVi: 'Nhà thầu' }], trangThai: 'cho_nghiem_thu', files: [], createdAt: luc(0), createdByName: 'Phạm Quốc Dự',
  });

  /* ═════ Sản xuất ═════ */
  CK.forEach(([pc, ma, cum, vl, sl, pl, kv, [w, p, f, k]], i) => {
    const qc = (n: number, i2: number, ngayTruoc: number, by: string) => (i2 <= n ? { status: 'pass', date: luc(ngayTruoc), by } : undefined);
    const instances = Array.from({ length: sl }, (_, j) => {
      const k1 = j + 1;
      const o: any = { id: `${ma}|${k1}`, instanceId: `${ma}|${k1}`, instanceIndex: k1, tempLabelIndex: k1 };
      const a = qc(w, k1, 12, 'Ngô Văn QC'); if (a) o.qcWhite = a;
      const b = qc(p, k1, 8, 'Ngô Văn QC'); if (b) o.qcPaint = b;
      const c = qc(f, k1, 5, 'Ngô Văn QC'); if (c) o.qcFinish = c;
      const d = qc(k, k1, 3, 'Ngô Văn QC'); if (d) { o.qcPack = d; o.qcDone = true; }
      return o;
    });
    add(`projectConfigs/${pc}/modules`, `mau_ck${i + 1}`, {
      projectCode: pc, projectName: DA.find(d => d.projectCode === pc)!.projectName, customerCode: DA.find(d => d.projectCode === pc)!.customerCode,
      moduleCode: ma, cluster: cum, material: vl, quantity: sl, unit: 'cái', classification: pl, area: kv,
      length: 600 + i * 50, depth: 560, height: 720, stt: i + 1, sortIndex: i + 1, ownerId: 'mau', instances, createdAt: luc(40),
    });
  });
  [['Sơn lót đợt 2 cánh tủ áo MAU-VILLA', 'Sơn', 2, 'high', false], ['Lắp ráp thùng tủ bếp trên MAU-VILLA', 'Lắp Ráp', 1, 'medium', false], ['Đóng gói đợt 3 tấm ốp vách', 'Đóng Gói', 4, 'medium', false], ['Sơn hoàn thiện cánh Acrylic đợt 1', 'Sơn', -2, 'high', true]]
    .forEach(([title, dept, han, pr, xong], i) => add('tasks', `mau_task${i + 1}`, {
      title, department: dept, notes: [], isCompleted: xong, ...(xong ? { completedAt: luc(1) } : {}), dueDate: ngay(han as number), priority: pr,
      createdBy: 'Lê Thị Kế Hoạch', createdByEmail: '', createdAt: luc(5 - i),
    }));
  add('packing', 'mau_pk1', { title: 'PKL-MAU-VILLA-01 · Thùng tủ bếp dưới (đợt 1)', projectCode: 'MAU-VILLA', items: [], isCompleted: false, ownerId: 'mau', userName: 'Huỳnh Văn Sơn (Tổ trưởng)', createdAt: luc(3) });
  add('packing', 'mau_pk2', { title: 'PKL-MAU-VILLA-02 · Tấm ốp vách phòng khách', projectCode: 'MAU-VILLA', items: [], isCompleted: false, ownerId: 'mau', userName: 'Huỳnh Văn Sơn (Tổ trưởng)', createdAt: luc(1) });
  add('qc_tickets', 'mau_qct1', { name: `#${ngay(0).replace(/-/g, '')} - MAU-VILLA/Hàng sơn`, projectCode: 'MAU-VILLA', stage: 'paint', createdBy: 'Huỳnh Văn Sơn', createdByEmail: '', createdAt: luc(0.2), status: 'pending', modules: [], ownerId: 'mau' });
  add('calendar_notes', 'mau_cal1', { date: ngay(2), note: 'Giao đợt 3 MAU-VILLA (xe 51C-123.45)', createdBy: 'Lê Thị Kế Hoạch', createdByEmail: '', createdAt: luc(1) });

  /* ═════ Cung ứng ═════ */
  [['MAU-MDF-18-MEL', 28], ['MAU-ACR-18', 12], ['MAU-BL-GIAMCHAN', 64], ['MAU-RAY-500', 18], ['MAU-TAYNAM-160', 26]].forEach(([ma, norm], i) => add('materialBOM', `mau_bom${i + 1}`, {
    projectCode: 'MAU-VILLA', materialCode: ma, materialName: vtTen(ma as string), unit: vtDVT(ma as string), norm,
    brand: `${VT.find(v => v[1] === ma)?.[8]} · ${VT.find(v => v[1] === ma)?.[9]}`, createdAt: luc(40),
  }));
  const dongDN = (ma: string, nc: number, ton: number) => ({ materialCode: ma, materialName: vtTen(ma), brand: VT.find(v => v[1] === ma)?.[9] || '', maThuongHieu: VT.find(v => v[1] === ma)?.[8] || '', unit: vtDVT(ma), slBom: nc, nhuCau: nc, tonKho: ton, capTuKho: Math.min(nc, ton), phaiMua: Math.max(0, nc - ton) });
  add('supplyRequests', 'mau_dncc1', { soPhieu: 'DNCC-MAU-VILLA-001', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, items: [dongDN('MAU-MDF-18-MEL', 28, 42), dongDN('MAU-TAYNAM-160', 26, 4)], ngayCanGiao: ngay(2), status: 'approved', approvedByName: 'Lê Thị Kế Hoạch', approvedAt: luc(20), createdAt: luc(22), createdBy: '', createdByName: 'Lê Thị Kế Hoạch' });
  add('supplyRequests', 'mau_dncc2', { soPhieu: 'DNCC-MAU-CANHO-001', projectCode: 'MAU-CANHO', projectName: DA[1].projectName, items: [dongDN('MAU-MDF-18-MEL', 20, 14), dongDN('MAU-RAY-500', 24, 36)], ngayCanGiao: ngay(10), status: 'pending', createdAt: luc(1), createdBy: '', createdByName: 'Lê Thị Kế Hoạch' });
  const dongMua = (ma: string, sl: number, ncc: string, gia: number, chot = true) => ({
    materialCode: ma, materialName: vtTen(ma), brand: VT.find(v => v[1] === ma)?.[9] || '', unit: vtDVT(ma), quantity: sl, klBom: sl,
    baoGia: [{ supplierCode: ncc, supplierName: NCC.find(n => n.supplierCode === ncc)!.name, donGia: gia }, { supplierCode: 'MAU-NCC-PK', supplierName: NCC[1].name, donGia: Math.round(gia * 1.08) }],
    ...(chot ? { chonNCC: ncc, donGia: gia } : {}),
  });
  add('purchaseRequests', 'mau_dnmh1', { soPhieu: 'DNMH-MAU-VILLA-001', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, items: [dongMua('MAU-TAYNAM-160', 26, 'MAU-NCC-PK', 52000)], ngayCanGiao: ngay(2), status: 'ordered', duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: luc(18), soDonHang: 'PO-MAU-VILLA-MAU-NCC-PK-01', nguonPhieu: 'DNCC-MAU-VILLA-001', createdAt: luc(20), createdByName: 'Trần Văn Kho' });
  add('purchaseRequests', 'mau_dnmh2', { soPhieu: 'DNMH-MAU-VILLA-002', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, items: [dongMua('MAU-ACR-18', 12, 'MAU-NCC-VAN', 1650000)], ngayCanGiao: ngay(-26), status: 'ordered', duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: luc(30), soDonHang: 'PO-MAU-VILLA-MAU-NCC-VAN-02', createdAt: luc(32), createdByName: 'Trần Văn Kho' });
  add('purchaseRequests', 'mau_dnmh3', { soPhieu: 'DNMH-MAU-CANHO-001', projectCode: 'MAU-CANHO', projectName: DA[1].projectName, items: [dongMua('MAU-MDF-18-MEL', 6, 'MAU-NCC-VAN', 685000, false), dongMua('MAU-SON-PU', 40, 'MAU-NCC-SON', 92000, false)], status: 'pending', ngayGiaoDuKien: ngay(7), ngayCanGiao: ngay(6),
    // VAT theo NCC + chi phí khác nhập tay
    vatNCC: { 'MAU-NCC-VAN': 8, 'MAU-NCC-SON': 10, 'MAU-NCC-PK': 10 },
    chiPhiKhac: [{ id: 'cp_mau1', noiDung: 'Phí vận chuyển đến công trình', supplierCode: 'MAU-NCC-VAN', soTien: 450000, vat: 8 }],
    createdAt: luc(1), createdByName: 'Trần Văn Kho' });
  const po = (id: string, soPO: string, pc: string, ncc: string, items: Array<[string, number, number]>, status: string, nguon: string, them: any = {}) => {
    const n = NCC.find(x => x.supplierCode === ncc)!;
    const ds = items.map(([ma, sl, gia]) => ({ materialCode: ma, materialName: vtTen(ma), brand: VT.find(v => v[1] === ma)?.[9] || '', maThuongHieu: VT.find(v => v[1] === ma)?.[8] || '', unit: vtDVT(ma), quantity: sl, donGia: gia, thanhTien: sl * gia }));
    add('purchaseOrders', id, {
      soPO, projectCode: pc, projectName: DA.find(d => d.projectCode === pc)!.projectName, supplierCode: ncc, supplierName: n.name, supplierEmail: n.email, supplierPhone: n.phone,
      // Giá trị đơn gồm VAT 8%: tongTien là số phải trả NCC
      items: ds, ...(() => { const h = ds.reduce((a, x) => a + x.thanhTien, 0); const v = Math.round(h * 0.08); return { vat: 8, tienHang: h, tienChiPhi: 0, tienVAT: v, tongTien: h + v }; })(), ngayGiaoDuKien: ngay(3), nguonDNMH: nguon, dnmhDuyetBoi: 'Nguyễn Thành Đạt', status, createdAt: luc(17), createdByName: 'Trần Văn Kho', ...them,
    });
  };
  po('mau_po1', 'PO-MAU-VILLA-MAU-NCC-PK-01', 'MAU-VILLA', 'MAU-NCC-PK', [['MAU-TAYNAM-160', 26, 52000]], 'confirmed', 'DNMH-MAU-VILLA-001', { hopDongId: 'mau_hdn2', ngayCanGiao: ngay(2) });
  po('mau_po2', 'PO-MAU-VILLA-MAU-NCC-VAN-02', 'MAU-VILLA', 'MAU-NCC-VAN', [['MAU-ACR-18', 12, 1650000]], 'received', 'DNMH-MAU-VILLA-002', { hopDongId: 'mau_hdn1', ngayCanGiao: ngay(-26), ngayNhan: ngay(-24), nguoiNhan: 'Trần Văn Kho', phieuNhapKho: 'PN-MAU-0001' });
  const hdNCC = (id: string, soHD: string, ncc: string, them: any) => add('contracts', id, {
    loai: 'ncc', soHD, tenHD: '', ngayKy: ngay(-35), doiTacCode: ncc, doiTacTen: NCC.find(n => n.supplierCode === ncc)!.name,
    giaTriTruocThue: 0, vat: 8, giaTri: 0, phuLuc: [], dotTT: [], baoHanhThang: 0, giuLaiBH: 0, baoLanh: [], trangThai: 'hieu_luc', tep: [], ghiChu: '', createdAt: luc(35), createdByName: 'Phòng mua hàng', ...them,
  });
  hdNCC('mau_hdn1', '01/2026/HĐMB/MAU-NCC-VAN', 'MAU-NCC-VAN', { tenHD: 'Mua ván Acrylic dự án MAU-VILLA', phamVi: 'du_an', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, poIds: ['mau_po2'], soPOs: ['PO-MAU-VILLA-MAU-NCC-VAN-02'], giaTriTruocThue: 19800000, giaTri: 21384000 });
  hdNCC('mau_hdn2', '02/2026/HĐMB/MAU-NCC-PK', 'MAU-NCC-PK', { tenHD: 'Hợp đồng nguyên tắc mua phụ kiện 2026', phamVi: 'nguyen_tac', ngayHetHan: ngay(330), poIds: ['mau_po1'], soPOs: ['PO-MAU-VILLA-MAU-NCC-PK-01'] });
  add('paymentRequests', 'mau_tt1', { soPhieu: 'DNTT-MAU-VILLA-001', poId: 'mau_po2', soPO: 'PO-MAU-VILLA-MAU-NCC-VAN-02', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, supplierCode: 'MAU-NCC-VAN', supplierName: NCC[0].name, loaiTT: 'toan_bo', soTien: 21384000, tongPO: 21384000, hoSo: {}, hopDongId: 'mau_hdn1', soHopDong: '01/2026/HĐMB/MAU-NCC-VAN', status: 'paid', ngayThanhToan: ngay(-22), phieuChi: 'PC-MAU-0003', createdAt: luc(26), createdByName: 'Trần Văn Kho' });
  add('paymentRequests', 'mau_tt2', { soPhieu: 'DNTT-MAU-VILLA-002', poId: 'mau_po1', soPO: 'PO-MAU-VILLA-MAU-NCC-PK-01', projectCode: 'MAU-VILLA', projectName: DA[0].projectName, supplierCode: 'MAU-NCC-PK', supplierName: NCC[1].name, loaiTT: 'toan_bo', soTien: 1460160, tongPO: 1460160, hoSo: {}, hopDongId: 'mau_hdn2', soHopDong: '02/2026/HĐMB/MAU-NCC-PK', status: 'cho_ceo', createdAt: luc(2), createdByName: 'Trần Văn Kho' });
  const sk = (id: string, type: string, ma: string, sl: number, truoc: number, pc: string, ticket: string, note: string, ngayTruoc: number, them: any = {}) => add('stockTransactions', id, {
    type, materialId: vtId(ma), materialCode: ma, materialName: vtTen(ma), unit: vtDVT(ma), quantity: sl, stockBefore: truoc, stockAfter: type === 'IMPORT' ? truoc + sl : truoc - sl,
    ticketCode: ticket, projectId: pc, projectIds: [pc], projectName: DA.find(d => d.projectCode === pc)?.projectName || pc, projectCode: pc, note, createdBy: 'Trần Văn Kho', createdByEmail: '', createdAt: luc(ngayTruoc), ...them,
  });
  sk('mau_sk1', 'IMPORT', 'MAU-ACR-18', 12, 0, 'MAU-VILLA', 'PN-MAU-0001', 'Kho nhận hàng theo đơn PO-MAU-VILLA-MAU-NCC-VAN-02', 24, { donGia: 1650000, nhaCungCap: NCC[0].name, refType: 'purchaseRequest', refCode: 'PO-MAU-VILLA-MAU-NCC-VAN-02' });
  sk('mau_sk2', 'IMPORT', 'MAU-MDF-18-MEL', 60, 0, 'MAU-VILLA', 'PN-MAU-0002', 'Nhập tồn đầu kỳ', 40, { donGia: 685000, nhaCungCap: NCC[0].name });
  sk('mau_sk3', 'EXPORT_REQUEST', 'MAU-MDF-18-MEL', 18, 60, 'MAU-VILLA', 'PX-MAU-0001', 'Xuất cho sản xuất thùng tủ bếp', 15, { deNghiXuatId: 'mau_dx3' });
  sk('mau_sk4', 'EXPORT_REQUEST', 'MAU-ACR-18', 4, 12, 'MAU-VILLA', 'PX-MAU-0001', 'Xuất cánh Acrylic', 15, { deNghiXuatId: 'mau_dx3' });
  const dx = (id: string, status: string, items: Array<[string, number]>, them: any) => add('export_proposals', id, {
    projectCode: 'MAU-VILLA', projectCodes: ['MAU-VILLA'], projectName: DA[0].projectName,
    items: items.map(([ma, sl]) => ({ name: vtTen(ma), materialName: vtTen(ma), materialCode: ma, unit: vtDVT(ma), quantity: sl, projectCode: 'MAU-VILLA', projectName: DA[0].projectName, note: '' })),
    status, requestedBy: 'Huỳnh Văn Sơn', createdByName: 'Huỳnh Văn Sơn', createdByEmail: '', boPhanLap: 'to_truong', boPhanLapTen: 'Tổ trưởng', issuedToName: 'Huỳnh Văn Sơn', ...them,
  });
  dx('mau_dx1', 'pending', [['MAU-SON-PU', 12], ['MAU-KEO-PVA', 3]], { notes: 'Sơn lót đợt 2 cánh tủ áo', createdAt: luc(0.2) });
  dx('mau_dx2', 'cho_xuat', [['MAU-BL-GIAMCHAN', 40], ['MAU-RAY-500', 10]], { notes: 'Lắp ráp tủ bếp trên', createdAt: luc(1), gdDuyetBoi: 'Nguyễn Thành Đạt', gdDuyetLuc: luc(0.5), requestedBy: 'Lê Thị Kế Hoạch', createdByName: 'Lê Thị Kế Hoạch', boPhanLap: 'ke_hoach', boPhanLapTen: 'Kế hoạch' });
  dx('mau_dx3', 'approved', [['MAU-MDF-18-MEL', 18], ['MAU-ACR-18', 4]], { notes: 'Sản xuất thùng + cánh tủ bếp', createdAt: luc(16), gdDuyetBoi: 'Nguyễn Thành Đạt', gdDuyetLuc: luc(15.5), approvedBy: 'Trần Văn Kho', approvedAt: luc(15), maPhieuXuat: 'PX-MAU-0001' });

  /* ═════ Tài chính ═════ */
  const tc = (id: string, soPhieu: string, n: number, loai: 'thu' | 'chi', km: string, pc: string, soTien: number, doiTac: string, dienGiai: string, them: any = {}) => add('financeTransactions', id, {
    soPhieu, ngay: ngay(-n), loai, taiKhoan: 'TCB', doiTac, nccCode: '', chungTu: '', noiDungCK: '', maGiaoDich: '', cachNhap: 'thu_cong', tongPhieu: soTien,
    khoanMuc: km, projectCode: pc, projectName: DA.find(d => d.projectCode === pc)?.projectName || '', soTien, dienGiai, createdAt: luc(n), createdByName: 'Đỗ Thị Kế Toán', ...them,
  });
  tc('mau_tc1', 'PT-MAU-0001', 46, 'thu', 'DTTN', 'MAU-VILLA', 726000000, KH[0].name, 'Tạm ứng 30% hợp đồng 01/2026/HĐKT', { khachCode: 'MAU-KH01', hopDongId: 'mau_hdk1', soHopDong: '01/2026/HĐKT/DRACO-MAU-VILLA' });
  tc('mau_tc2', 'PT-MAU-0002', 3, 'thu', 'DTTN', 'MAU-CANHO', 432000000, KH[1].name, 'Tạm ứng 50% hợp đồng căn hộ Sala', { khachCode: 'MAU-KH02', hopDongId: 'mau_hdk2', soHopDong: '02/2026/HĐKT/DRACO-MAU-CANHO' });
  tc('mau_tc3', 'PC-MAU-0003', 22, 'chi', 'CPNVLNC', 'MAU-VILLA', 21384000, NCC[0].name, 'Thanh toán PO-MAU-VILLA-MAU-NCC-VAN-02', { nccCode: 'MAU-NCC-VAN', dnttId: 'mau_tt1', nguon: 'DNTT-MAU-VILLA-001', hopDongId: 'mau_hdn1', soHopDong: '01/2026/HĐMB/MAU-NCC-VAN' });
  tc('mau_tc4', 'PC-MAU-0004', 20, 'chi', 'CPVH6', 'XUONG', 85000000, 'Chủ xưởng Bình Chánh', 'Thuê xưởng tháng này');
  tc('mau_tc5', 'PC-MAU-0005', 15, 'chi', 'CPVH4', 'XUONG', 18600000, 'EVN HCMC', 'Tiền điện xưởng');
  tc('mau_tc6', 'PC-MAU-0006', 10, 'chi', 'CPVH7', 'XUONG', 186000000, 'Công nhân xưởng', 'Lương công nhân tháng trước');
  tc('mau_tc7', 'PC-MAU-0007', 10, 'chi', 'CPL1', 'VP', 142000000, 'Nhân viên văn phòng', 'Lương nhân viên tháng trước');
  tc('mau_tc8', 'PC-MAU-0008', 8, 'chi', 'CPBH1', 'CTY', 12500000, 'Facebook Ads', 'Chạy quảng cáo fanpage');
  tc('mau_tc9', 'PC-MAU-0009', 5, 'chi', 'PCT', 'MAU-VILLA', 4800000, 'Ban quản lý Thảo Điền', 'Phí ra vào thi công công trình');
  // Sổ thu chi cả năm theo mẫu KQKD: doanh thu có VAT, giá vốn, bán hàng, QLDN, bút toán khấu hao / trích quỹ, nộp thuế
  // Năm tài chính hiện tại đã khai báo số dư tiền đầu kỳ (Báo cáo tài chính → Số dư đầu kỳ)
  (() => {
    const nam = new Date().getFullYear();
    add('configs', 'namTaiChinh', { ds: { [String(nam)]: {
      nam, tuNgay: `${nam}-01-01`, denNgay: `${nam}-12-31`, tiepNoi: null,
      soDuDau: { TCB: 1250000000, SCB: 320000000, GNSCB: 0, TM: 45000000 },
      taoBoi: 'Đỗ Thị Kế Toán', taoLuc: `02/01/${nam} 09:00`, capNhatBoi: 'Đỗ Thị Kế Toán', capNhatLuc: `02/01/${nam} 09:00`,
    } } });
  })();
  (() => {
    const nay = new Date(); const nam = nay.getFullYear();
    const dsThang = Array.from({ length: nay.getMonth() + 1 }, (_, i) => i + 1);
    const ng = (m: number, d: number) => `${nam}-${String(m).padStart(2, '0')}-${String(Math.min(d, m === nay.getMonth() + 1 ? Math.max(1, nay.getDate() - 1) : 28)).padStart(2, '0')}`;
    let n = 0;
    const kq = (m: number, d: number, loai: 'thu' | 'chi', km: string, pc: string, soTien: number, doiTac: string, dienGiai: string, them: any = {}) => {
      n += 1;
      add('financeTransactions', `mau_kq${n}`, {
        soPhieu: `${loai === 'thu' ? 'PT' : them.taiKhoan === 'BT' ? 'BT' : 'PC'}-MAU-K${String(n).padStart(3, '0')}`, ngay: ng(m, d), loai, taiKhoan: 'TCB', doiTac, nccCode: '', chungTu: '', noiDungCK: '', maGiaoDich: '',
        cachNhap: 'thu_cong', tongPhieu: soTien, khoanMuc: km, projectCode: pc, projectName: DA.find(x => x.projectCode === pc)?.projectName || '', soTien, dienGiai,
        createdAt: new Date(ng(m, d)).toISOString(), createdByName: 'Đỗ Thị Kế Toán',
        // Số liệu mẫu cho báo cáo KQKD cả năm: không gắn hợp đồng khách mẫu để công nợ / hợp đồng không bị cộng dồn
        ...(loai === 'thu' ? { hopDongId: 'mau_kq_khong_hd' } : {}), ...them,
      });
    };
    const vat = (tien: number, suat = 8) => ({ thueSuatGTGT: suat, thueGTGT: Math.round(tien * suat / (100 + suat)) });
    dsThang.forEach(m => {
      const h = 1 + (m % 3) * 0.15;
      kq(m, 5, 'thu', 'DTTN', m % 2 ? 'MAU-VILLA' : 'MAU-CANHO', Math.round(1134e6 * h), m % 2 ? KH[0].name : KH[1].name, `Thu đợt thanh toán tháng ${m}`, vat(Math.round(1134e6 * h)));
      if (m % 3 === 0) kq(m, 18, 'thu', 'DTKL', 'MAU-CANHO', 54e6, 'Khách lẻ', 'Bán tủ lẻ showroom', vat(54e6));
      kq(m, 8, 'chi', 'CPNVLNC', m % 2 ? 'MAU-VILLA' : 'MAU-CANHO', Math.round(270e6 * h), NCC[0].name, `Mua ván, phụ kiện tháng ${m}`, vat(Math.round(270e6 * h)));
      kq(m, 25, 'chi', 'CPVH7', 'XUONG', 168e6, 'Công nhân xưởng', `Lương công nhân tháng ${m}`);
      kq(m, 3, 'chi', 'CPVH6', 'XUONG', 54e6, 'Chủ xưởng Bình Chánh', `Thuê xưởng tháng ${m}`, vat(54e6, 10));
      kq(m, 12, 'chi', 'CPVH4', 'XUONG', 16.5e6, 'EVN HCMC', `Điện sản xuất tháng ${m}`, vat(16.5e6, 8));
      kq(m, 28, 'chi', 'SX06', 'XUONG', 22e6, '', `Khấu hao máy CNC, máy dán cạnh tháng ${m}`, { taiKhoan: 'BT' });
      kq(m, 25, 'chi', 'CPL1', 'VP', 126e6, 'Nhân viên văn phòng', `Lương văn phòng tháng ${m}`);
      kq(m, 25, 'chi', 'BHG4', 'VP', 38e6, 'Nhân viên kinh doanh', `Lương kinh doanh tháng ${m}`);
      kq(m, 26, 'chi', 'BHXH', 'CTY', 46e6, 'BHXH Q.7', `BHXH phần công ty tháng ${m}`);
      kq(m, 6, 'chi', 'CSVC2', 'VP', 32e6, 'Toà nhà văn phòng', `Thuê văn phòng tháng ${m}`, vat(32e6, 10));
      kq(m, 10, 'chi', 'CPBH1', 'CTY', 14e6, 'Facebook Ads', `Quảng cáo online tháng ${m}`, vat(14e6, 10));
      kq(m, 28, 'chi', 'QL13', 'VP', 6.5e6, '', `Khấu hao ô tô, máy tính văn phòng tháng ${m}`, { taiKhoan: 'BT' });
      kq(m, 20, 'chi', 'QL19', 'CTY', 1.2e6, 'Techcombank', `Phí ngân hàng tháng ${m}`);
      kq(m, 21, 'chi', 'CPLV', 'CTY', 9.8e6, 'Techcombank', `Lãi vay vốn lưu động tháng ${m}`);
      kq(m, 15, 'thu', 'DTTC', 'CTY', 0.6e6, 'Techcombank', `Lãi tiền gửi tháng ${m}`);
      if (m % 3 === 0) {
        kq(m, 28, 'chi', 'QL28', 'CTY', 45e6, '', `Trích Quỹ phát triển KH&CN quý ${m / 3}`, { taiKhoan: 'BT' });
        kq(m, 22, 'chi', 'QL16', 'CTY', 8e6, 'Công ty Kế toán Sao Việt', `Dịch vụ kế toán quý ${m / 3}`, vat(8e6, 10));
      }
    });
    if (dsThang.includes(1)) kq(1, 20, 'chi', 'QL03', 'CTY', 290e6, 'Toàn công ty', 'Thưởng Tết');
    if (dsThang.includes(4)) kq(4, 27, 'chi', 'QL02', 'CTY', 120e6, 'Du lịch Vũng Tàu', 'Team building 30/4');
    if (dsThang.includes(8)) kq(8, 14, 'chi', 'QL02', 'CTY', 260e6, 'Resort Phan Thiết', 'Nghỉ mát công ty');
    if (dsThang.includes(6)) kq(6, 9, 'chi', 'CKH4', 'CTY', 4.5e6, 'Chi cục thuế', 'Phạt chậm nộp tờ khai');
    if (dsThang.includes(9)) kq(9, 11, 'chi', 'QL26', 'CTY', 60e6, 'Đối tác phần mềm', 'Chuyển đổi số: phần mềm ERP xưởng', vat(60e6, 10));
    // Nộp thuế các quý đã qua (quý liền trước ngày nộp)
    [[4, 'Q1'], [7, 'Q2'], [10, 'Q3']].forEach(([m, q]) => {
      if (!dsThang.includes(m as number)) return;
      kq(m as number, 20, 'chi', 'NOPTNDN', 'CTY', 150e6, 'Kho bạc Nhà nước', `Tạm nộp thuế TNDN ${q}/${nam}`);
      kq(m as number, 20, 'chi', 'NOPGTGT', 'CTY', 95e6, 'Kho bạc Nhà nước', `Nộp thuế GTGT ${q}/${nam}`);
    });
  })();
  add('budgets', 'mau_ns1', { projectCode: 'MAU-VILLA', projectName: DA[0].projectName, doanhThuKeHoach: 2240000000, dong: [{ khoanMuc: 'CPNVLNC', soTien: 980000000 }, { khoanMuc: 'PCT', soTien: 25000000 }, { khoanMuc: 'CPBH3', soTien: 40000000 }], ghiChu: 'Ngân sách mẫu', createdAt: luc(44), createdByName: 'Đỗ Thị Kế Toán' });
  add('personalRequests', 'mau_dn1', { soPhieu: 'TU-MAU-0001', loai: 'tam_ung', nguoiUid: '', nguoiTen: 'Võ Minh Trường', maNV: 'MNV05', phongBan: 'Phòng Dự án', projectCode: 'MAU-VILLA', lyDo: 'Tạm ứng mua vật tư phụ lắp đặt tại công trình', soTien: 8000000, hinhThucNhan: 'CK', thuHuong: { ten: 'Võ Minh Trường', soTaiKhoan: '0123456789', nganHang: 'Vietcombank' }, ngayCan: ngay(1), hanGiaiChi: ngay(15), trangThai: 'cho_duyet', quanLyTen: 'Phạm Quốc Dự', taoLuc: luc(0.3), createdAt: luc(0.3) });
  add('personalRequests', 'mau_dn2', { soPhieu: 'TT-MAU-0001', loai: 'thanh_toan', nguoiUid: '', nguoiTen: 'Mai Thu Sale', maNV: 'MNV10', phongBan: 'Phòng Kinh doanh', projectCode: 'MAU-VILLA', lyDo: 'Thanh toán chi phí tiếp khách MAU-KH01', soTien: 2350000, dong: [{ noiDung: 'Ăn trưa tiếp khách', khoanMuc: 'CPBH2', projectCode: 'MAU-VILLA', soTien: 2350000 }], hinhThucNhan: 'TM', trangThai: 'da_duyet', duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: vn(1), taoLuc: luc(2), createdAt: luc(2) });

  /* ═════ HCNS ═════ */
  NV.forEach(([id, maNV, hoTen, gioiTinh, phongBan, chucVu, viTri, luong], i) => add('hrEmployees', id, {
    maNV, maChamCong: String(901 + i), hoTen, gioiTinh, ngaySinh: `19${85 + (i % 12)}-0${(i % 9) + 1}-1${i % 9}`, cccd: '', sdt: `0901 000 1${String(i).padStart(2, '0')}`, email: '',
    diaChi: 'TP Hồ Chí Minh', phongBan, chucVu, viTri, toSX: phongBan === 'Sản xuất' ? (i === 6 ? 'Tổ sơn' : 'Tổ lắp ráp') : '', ngayVaoLam: ngay(-(400 + i * 60)),
    trangThai: i === 7 ? 'thu_viec' : 'dang_lam', loaiLuong: 'thoi_gian', luongCoBan: luong, phuCap: 1000000, mucDongBH: Math.min(luong, 20000000), soBHXH: '',
    nguoiPhuThuoc: i % 3, nganHang: 'Vietcombank', soTaiKhoan: `00710000${String(i).padStart(4, '0')}`,
    hopDong: [{ id: `mau_hdld${i}`, so: `${String(i + 1).padStart(2, '0')}/2025/HĐLĐ`, loai: i === 7 ? 'thu_viec' : 'xac_dinh', tuNgay: ngay(-(400 + i * 60)), denNgay: i === 3 ? ngay(20) : ngay(330), luong }],
    ghiChu: 'Nhân viên mẫu', ...(i > 0 ? { quanLyNvId: i < 6 ? 'mau_nv01' : 'mau_nv02' } : {}), createdAt: luc(400),
  }));
  // Chấm công tháng này: ngày làm việc đến hôm qua, vài ngày đi trễ / tăng ca
  const thang = thangLech(0);
  const homNay = new Date();
  NV.forEach(([id, maNV, hoTen], i) => {
    const ngayCong: Record<string, any> = {};
    for (let d = 1; d < homNay.getDate(); d++) {
      const dt = new Date(homNay.getFullYear(), homNay.getMonth(), d);
      if (dt.getDay() === 0) continue;
      if (i === 4 && d % 9 === 0) continue; // vắng
      const tre = (d + i) % 7 === 0;
      ngayCong[iso(dt)] = { vao: tre ? '08:22' : '07:5' + (i % 6), ra: (d + i) % 5 === 0 ? '19:30' : '17:3' + (i % 4) };
    }
    add('hrAttendance', `${thang}__${id}`, { thang, nvId: id, maNV, hoTen, ngay: ngayCong, nguon: 'Dữ liệu mẫu', capNhatBoi: 'Dữ liệu mẫu', capNhatLuc: vn(0) });
  });
  const nghi = (id: string, i: number, loai: string, tu: number, so: number, tt: string, lyDo: string, them: any = {}) => add('hrLeave', id, {
    nvId: NV[i][0], maNV: NV[i][1], hoTen: NV[i][2], phongBan: NV[i][4], loai, tuNgay: ngay(tu), denNgay: ngay(tu + Math.max(0, Math.ceil(so) - 1)), nuaNgay: so === 0.5, soNgay: so,
    lyDo, trangThai: tt, taoBoi: NV[i][2], taoLuc: vn(2), taoUid: `mau_u${i}`, ...them,
  });
  nghi('mau_ng1', 7, 'phep_nam', 4, 1, 'cho_duyet', 'Về quê dự đám cưới');
  nghi('mau_ng2', 8, 'om', -6, 2, 'da_duyet', 'Sốt xuất huyết', { duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: vn(6) });
  nghi('mau_ng3', 9, 'viec_rieng', 2, 0.5, 'tu_choi', 'Đi làm giấy tờ', { duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: vn(1), lyDoTuChoi: 'Trùng lịch gặp khách MAU-KH03' });
  add('hrBusinessTrips', 'mau_ct1', {
    soPhieu: 'CT-MAU-0001', nvId: 'mau_nv10', nvUid: '', maNV: 'MNV10', hoTen: 'Mai Thu Sale', phongBan: 'Phòng Kinh doanh', nguoiDiCung: [{ nvId: 'mau_nv04', hoTen: 'Phạm Quốc Dự', maNV: 'MNV04' }],
    noiDen: 'Nha Trang', projectCode: '', projectName: '', mucDich: 'Khảo sát khách sạn Biển Xanh, trình bày phương án', tuNgay: ngay(5), denNgay: ngay(7), soNgay: 3, phuongTien: 'Máy bay',
    duToan: [{ loai: 'Vé máy bay', dienGiai: '2 người khứ hồi', soTien: 6400000 }, { loai: 'Khách sạn', dienGiai: '2 đêm', soTien: 2800000 }, { loai: 'Công tác phí', dienGiai: '3 ngày × 2 người', soTien: 1800000 }],
    tongDuToan: 11000000, tamUng: 8000000, trangThai: 'cho_duyet', quanLyTen: 'Nguyễn Thành Đạt', taoBoi: 'Mai Thu Sale', taoLuc: vn(0.5), createdAt: luc(0.5),
  });
  add('hrBusinessTrips', 'mau_ct2', {
    soPhieu: 'CT-MAU-0002', nvId: 'mau_nv04', nvUid: '', maNV: 'MNV04', hoTen: 'Phạm Quốc Dự', phongBan: 'Phòng Dự án', noiDen: 'Bình Dương', projectCode: 'MAU-VILLA', projectName: DA[0].projectName,
    mucDich: 'Kiểm tra mẫu đá tại nhà máy NCC', tuNgay: ngay(-12), denNgay: ngay(-12), soNgay: 1, phuongTien: 'Xe công ty', duToan: [{ loai: 'Công tác phí', dienGiai: '1 ngày', soTien: 300000 }],
    tongDuToan: 300000, tamUng: 0, trangThai: 'da_quyet_toan', duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: vn(13), taoBoi: 'Phạm Quốc Dự', taoLuc: vn(14), createdAt: luc(14),
    quyetToan: { thucChi: [{ loai: 'Công tác phí', dienGiai: '1 ngày', soTien: 300000 }], tongThucChi: 300000, ketQua: 'Mẫu đạt, chốt màu Calacatta', guiBoi: 'Phạm Quốc Dự', guiLuc: vn(11), duyetBoi: 'Đỗ Thị Kế Toán', duyetLuc: vn(10), chenhLech: 0 },
  });
  const ts = (id: string, ma: string, ten: string, loai: string, gia: number, i: number | null, tinhTrang = 'tot') => add('hrAssets', id, {
    ma, ten, loai, serial: `SN-${ma}`, giaTri: gia, ngayMua: ngay(-300), tinhTrang, nvId: i === null ? '' : NV[i][0], hoTen: i === null ? '' : NV[i][2], ngayCap: i === null ? '' : ngay(-200), ghiChu: '',
    lichSu: [{ ngay: ngay(-300), hanhDong: 'Nhập tài sản', nguoi: 'HCNS' }, ...(i === null ? [] : [{ ngay: ngay(-200), hanhDong: `Cấp cho ${NV[i][2]}`, nguoi: 'HCNS' }])], createdAt: luc(300),
  });
  ts('mau_ts1', 'TS-MAU-001', 'Laptop Dell Latitude 5440', 'Máy tính', 24500000, 3);
  ts('mau_ts2', 'TS-MAU-002', 'Máy khoan pin Makita', 'Dụng cụ cầm tay', 4200000, 4);
  ts('mau_ts3', 'TS-MAU-003', 'Máy in HP LaserJet', 'Máy in, thiết bị VP', 6800000, null, 'hong');
  [['mau_vpp1', 'VPP-01', 'Giấy A4 Double A', 'Ram', 24, 10], ['mau_vpp2', 'VPP-02', 'Bút bi Thiên Long', 'Hộp', 3, 5], ['mau_vpp3', 'VPP-03', 'Băng keo trong 5cm', 'Cuộn', 40, 20]]
    .forEach(([id, ma, ten, dvt, ton, toiThieu]) => add('hrStationery', id as string, { ma, ten, dvt, ton, toiThieu, lichSu: [{ ngay: ngay(-10), hanhDong: 'Nhập kho', sl: ton, nguoi: 'HCNS' }] }));
  add('hrDocuments', 'mau_cv1', { loai: 'den', so: '125/BQL-TĐ', ngay: ngay(-4), noi: 'Ban quản lý khu Thảo Điền', trichYeu: 'Quy định giờ thi công cuối tuần', nguoiXuLy: 'Phạm Quốc Dự', hanXuLy: ngay(3), trangThai: 'dang_xu_ly', tep: '', ghiChu: '', createdAt: luc(4) });
  add('hrDocuments', 'mau_cv2', { loai: 'di', so: '08/2026/CV-DRACO', ngay: ngay(-2), noi: 'Công ty CP Đầu tư Mẫu An Phú', trichYeu: 'Đề nghị xác nhận phương án xử lý trần lệch', nguoiXuLy: 'Phạm Quốc Dự', hanXuLy: ngay(5), trangThai: 'cho_xu_ly', tep: '', ghiChu: '', createdAt: luc(2) });
  add('hrEquipmentRequests', 'mau_tb1', { so: 'TB-MAU-0001', taoUid: '', hoTen: 'Ngô Văn QC', nvId: 'mau_nv09', phongBan: 'QC', loai: 'Dụng cụ cầm tay', tenThietBi: 'Thước đo độ ẩm gỗ', soLuong: 1, lyDo: 'Kiểm tra độ ẩm ván trước khi sơn', canTruoc: ngay(5), trangThai: 'cho_quan_ly', quanLyUid: '', quanLyTen: 'Lê Thị Kế Hoạch', taoLuc: vn(1) });

  return g;
}

/** Nạp toàn bộ dữ liệu mẫu (kể cả bộ Gia công ngoài). Trả về số chứng từ đã ghi. */
export async function napMauToanHeThong(): Promise<number> {
  const ds = dsMau();
  for (const [c, id, d] of ds) await setDoc(doc(db, c, id), d);
  await napMauGCN();
  await napMauBomChinh();
  await napMauNganSach();
  await napMauXuongDoiTac();
  return ds.length;
}

/** Xoá toàn bộ dữ liệu mẫu */
export async function xoaMauToanHeThong() {
  const ds = dsMau();
  for (const [c, id] of ds) await deleteDoc(doc(db, c, id)).catch(() => {});
  // Chấm công mẫu của các tháng trước (nạp từ tháng khác)
  for (const k of [-1, -2, -3]) for (const [id] of NV) await deleteDoc(doc(db, 'hrAttendance', `${thangLech(k)}__${id}`)).catch(() => {});
  await xoaMauGCN();
  await xoaMauBomChinh();
  await xoaMauNganSach();
  await xoaMauXuongDoiTac();
}
