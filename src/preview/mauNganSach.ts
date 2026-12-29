/**
 * DỮ LIỆU MẪU — KIỂM SOÁT NGÂN SÁCH THEO MỤC WBS (chỉ bản demo)
 *
 * Dự án MAU-VILLA, BOQ là ngân sách:
 *   04    Lắp đặt hoàn thiện   1 gói × 185.000.000 = 185.000.000
 *         · DNTP-…-NS1 đội nhóm nhân công 45 công × 650.000 = 29.250.000 — đã duyệt
 *         · DNTP-…-NS2 giao khoán điện chiếu sáng 1 gói × 168.000.000 — chờ CEO, vượt 12.250.000 (có lý do vượt)
 *   01.03 Mặt đá bếp           6,2 md × 6.500.000 = 40.300.000
 *         · DNCC-…-NS1 công trường tự mua 6,2 md × 6.200.000 = 38.440.000 — đã duyệt (dùng 95%)
 * Id cố định (mau_ns_…) nên nạp lại không trùng; xoaMauNganSach() xoá trọn bộ.
 */
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { maBOQDayDu, vietTatCongViec } from '../lib/projectCodes';

const PC = 'MAU-VILLA';
const TEN_DA = 'Biệt thự mẫu Thảo Điền';
const luc = (truoc: number) => new Date(Date.now() - truoc * 864e5);
const iso = (truoc: number) => luc(truoc).toISOString();
const ngay = (lech: number) => new Date(Date.now() + lech * 864e5).toISOString().slice(0, 10);
const MA_04 = maBOQDayDu(PC, '04', vietTatCongViec('Lắp đặt hoàn thiện tại công trình'));
const MA_0103 = maBOQDayDu(PC, '01.03', vietTatCongViec('Mặt đá bếp thạch anh 20mm'));
const DK = (soNgay: number) => ({ tamUng: 30, thanhToan: 'Tạm ứng 30%, còn lại sau nghiệm thu', soNgay, batDau: ngay(2), ketThuc: '' });

const PHIEU: Array<[string, string, any]> = [
  ['subcontractRequests', 'mau_ns_tp1', {
    soPhieu: `DNTP-${PC}-NS1`, projectCode: PC, projectName: TEN_DA, loai: 'doi_nhom', yeuCau: 'Tổ lắp đặt tủ bếp, tủ áo', hanCan: ngay(5),
    items: [{ maBOQ: `${MA_04}-NC01`, wbsCode: '04', wbsId: 'mau_boq8', scopeLineId: 'mau_sc4', congViec: 'Lắp đặt hoàn thiện tại công trình', name: 'Tổ lắp đặt tủ bếp, tủ áo', unit: 'công', quantity: 45,
      baoGia: [{ nhaThau: 'Tổ lắp đặt Minh Phát', donGia: 650000 }, { nhaThau: 'Đội Hoàng Long', donGia: 700000 }], chonNT: 'Tổ lắp đặt Minh Phát', donGia: 650000 }],
    nhaThau: ['Tổ lắp đặt Minh Phát', 'Đội Hoàng Long'], dieuKhoanNT: { 'Tổ lắp đặt Minh Phát': DK(20), 'Đội Hoàng Long': DK(20) },
    status: 'da_duyet', trinhBoi: 'Võ Minh Trường', trinhLuc: iso(8), qldaBoi: 'Phạm Quốc Dự', qldaLuc: iso(7), ceoBoi: 'Nguyễn Thành Đạt', ceoLuc: iso(6),
    duyetBoi: 'Nguyễn Thành Đạt', duyetLuc: luc(6).toLocaleString('vi-VN'), createdByName: 'Võ Minh Trường', taoLuc: luc(10).toLocaleString('vi-VN'), createdAt: luc(10),
  }],
  ['subcontractRequests', 'mau_ns_tp2', {
    soPhieu: `DNTP-${PC}-NS2`, projectCode: PC, projectName: TEN_DA, loai: 'thau_phu', yeuCau: 'Khoán trọn gói điện chiếu sáng tủ và hoàn thiện', hanCan: ngay(7),
    items: [{ maBOQ: `${MA_04}-GK01`, wbsCode: '04', wbsId: 'mau_boq8', scopeLineId: 'mau_sc5', congViec: 'Lắp đặt hoàn thiện tại công trình', name: 'Khoán điện chiếu sáng tủ', unit: 'gói', quantity: 1,
      baoGia: [{ nhaThau: 'Điện Nhẹ Sài Gòn', donGia: 168000000 }, { nhaThau: 'Cơ điện Phú An', donGia: 176000000 }], chonNT: 'Điện Nhẹ Sài Gòn', donGia: 168000000 }],
    nhaThau: ['Điện Nhẹ Sài Gòn', 'Cơ điện Phú An'], dieuKhoanNT: { 'Điện Nhẹ Sài Gòn': DK(25), 'Cơ điện Phú An': DK(30) },
    status: 'cho_ceo', trinhBoi: 'Võ Minh Trường', trinhLuc: iso(2), qldaBoi: 'Phạm Quốc Dự', qldaLuc: iso(1), qldaYKien: 'Đồng ý, chủ đầu tư bổ sung đèn hắt trần',
    vuotNS: [{ code: '04', name: 'Lắp đặt hoàn thiện tại công trình', nganSach: 185000000, daCam: 29250000, phieuNay: 168000000, vuot: 12250000 }],
    lyDoVuotNS: 'Chủ đầu tư bổ sung đèn LED hắt trần phòng khách, chờ phụ lục hợp đồng tăng giá trị',
    createdByName: 'Võ Minh Trường', taoLuc: luc(4).toLocaleString('vi-VN'), createdAt: luc(4),
  }],
  ['supplyRequests', 'mau_ns_vt1', {
    soPhieu: `DNCC-${PC}-NS1`, projectCode: PC, projectName: TEN_DA, loaiDN: 'cong_truong_mua', nguon: 'thi_cong', nhomCU: 'gia_cong', ngayCanGiao: ngay(6),
    items: [{ loaiDong: 'cung_ung', laCungUng: true, laGiaCong: true, materialCode: `GC-${PC}-NS1-01`, materialName: 'Mặt đá thạch anh 20mm gia công khoét chậu', brand: '', unit: 'md', quyCach: '',
      slBom: 0, nhuCau: 6.2, tonKho: 0, capTuKho: 0, phaiMua: 6.2, nccTen: 'Đá Granite Thủ Đức', nccSDT: '0909 111 222', donGia: 6200000, thanhTien: 38440000,
      baoGia: [{ nccTen: 'Đá Granite Thủ Đức', donGia: 6200000 }, { nccTen: 'Stone Việt', donGia: 6450000 }],
      maBOQ: MA_0103, congViec: 'Mặt đá bếp thạch anh 20mm', wbsId: 'mau_boq4', wbsCode: '01.03', scopeLineId: 'mau_sc3', maDong: '01.03-GC01', ghiChu: '', tep: [], ngayCanGiao: ngay(6) }],
    tongTien: 38440000, hangMuc: [MA_0103], scopeLineIds: ['mau_sc3'],
    dieuKhoanNCC: { 'Đá Granite Thủ Đức': { tamUng: 0, thanhToan: 'Thanh toán 100% sau giao nhận', soNgay: 10, batDau: ngay(1), ketThuc: '' } },
    status: 'approved', qldaBoi: 'Phạm Quốc Dự', qldaLuc: iso(5), ceoBoi: 'Nguyễn Thành Đạt', ceoLuc: iso(4),
    createdAt: luc(6), createdBy: '', createdByName: 'Võ Minh Trường',
  }],
  // Mục trùng vật tư / công việc ở 2 mục WBS (01.03 và 04) — xem "Gom mục trùng" ở Scope thi công
  ['scopeLines', 'mau_ns_sc1', { projectCode: PC, wbsId: 'mau_boq4', wbsCode: '01.03', maBOQ: '01.03', congViec: 'Mặt đá bếp thạch anh 20mm', nhom: 'vat_tu', ma: '01.03-VT01', ten: 'Bản lề giảm chấn trùm ngoài', dvt: 'Cái', khoiLuong: 16, materialCode: 'MAU-BL-GIAMCHAN', maThuongHieu: '', tenThuongHieu: '', quyCach: '', ghiChu: '', stt: 20, createdByName: 'Võ Minh Trường', createdAt: luc(9) }],
  ['scopeLines', 'mau_ns_sc2', { projectCode: PC, wbsId: 'mau_boq8', wbsCode: '04', maBOQ: '04', congViec: 'Lắp đặt hoàn thiện tại công trình', nhom: 'vat_tu', ma: '04-VT01', ten: 'Bản lề giảm chấn trùm ngoài', dvt: 'Cái', khoiLuong: 24, materialCode: 'MAU-BL-GIAMCHAN', maThuongHieu: '', tenThuongHieu: '', quyCach: '', ghiChu: '', stt: 21, createdByName: 'Võ Minh Trường', createdAt: luc(9) }],
  ['scopeLines', 'mau_ns_sc3', { projectCode: PC, wbsId: 'mau_boq4', wbsCode: '01.03', maBOQ: '01.03', congViec: 'Mặt đá bếp thạch anh 20mm', nhom: 'nhan_cong', ma: '01.03-NC01', ten: 'Nhân công lắp đặt hoàn thiện', dvt: 'm2', khoiLuong: 6.2, materialCode: '', maThuongHieu: '', tenThuongHieu: '', quyCach: '', ghiChu: '', stt: 22, createdByName: 'Võ Minh Trường', createdAt: luc(9) }],
  ['scopeLines', 'mau_ns_sc4', { projectCode: PC, wbsId: 'mau_boq8', wbsCode: '04', maBOQ: '04', congViec: 'Lắp đặt hoàn thiện tại công trình', nhom: 'nhan_cong', ma: '04-NC02', ten: 'Nhân công lắp đặt hoàn thiện', dvt: 'm2', khoiLuong: 30, materialCode: '', maThuongHieu: '', tenThuongHieu: '', quyCach: '', ghiChu: '', stt: 23, createdByName: 'Võ Minh Trường', createdAt: luc(9) }],
  // Khác tên nhưng là cùng một loại keo — dùng thử "Gom thủ công"
  ['scopeLines', 'mau_ns_sc5', { projectCode: PC, wbsId: 'mau_boq4', wbsCode: '01.03', maBOQ: '01.03', congViec: 'Mặt đá bếp thạch anh 20mm', nhom: 'vat_tu', ma: '01.03-VT02', ten: 'Keo silicone trung tính A500', dvt: 'Chai', khoiLuong: 4, materialCode: '', maThuongHieu: '', tenThuongHieu: '', quyCach: '', ghiChu: 'Màu trong', stt: 30, createdByName: 'Võ Minh Trường', createdAt: luc(9) }],
  ['scopeLines', 'mau_ns_sc6', { projectCode: PC, wbsId: 'mau_boq8', wbsCode: '04', maBOQ: '04', congViec: 'Lắp đặt hoàn thiện tại công trình', nhom: 'vat_tu', ma: '04-VT02', ten: 'Silicone Apollo A500 trong', dvt: 'chai', khoiLuong: 10, materialCode: '', maThuongHieu: '', tenThuongHieu: '', quyCach: '', ghiChu: '', stt: 31, createdByName: 'Võ Minh Trường', createdAt: luc(9) }],
];

export async function napMauNganSach() {
  for (const [c, id, d] of PHIEU) await setDoc(doc(db, c, id), d);
}

export async function xoaMauNganSach() {
  for (const [c, id] of PHIEU) await deleteDoc(doc(db, c, id)).catch(() => {});
}
