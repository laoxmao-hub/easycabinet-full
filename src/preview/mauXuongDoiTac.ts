/**
 * DỮ LIỆU MẪU — PHÂN HỆ XƯỞNG ĐỐI TÁC (chỉ bản demo)
 *   XDT-TP Xưởng Mộc Tân Phú: DXT-MAU-VILLA-01 đang sản xuất — cấu kiện VL-TA-03 + VL-CL-03 (mục 02.01) đã đóng gói, lên xe
 *     phiếu PKL-XDT-TP-01 chờ nhận; VL-OV-04 (mục 03) đóng gói 8/16
 *   XDT-HB Nội thất Hòa Bình: DXT-MAU-CANHO-01 chờ CEO duyệt; DXT-MAU-CANHO-02 hoàn thành (CH-KTV-03 nhận đạt, đã tạm ứng)
 */
import { deleteDoc, deleteField, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

const iso = (lech: number) => new Date(Date.now() + lech * 864e5).toISOString();
const ngay = (lech: number) => iso(lech).slice(0, 10);
const nk = (lech: number, boi: string, noiDung: string) => ({ luc: iso(lech), boi, noiDung });

const XUONG: Array<[string, any]> = [
  ['mau_xdt1', { ma: 'XDT-TP', ten: 'Xưởng Mộc Tân Phú', mst: '0312345678', diaChi: 'KCN Tân Phú Trung, Củ Chi, TP.HCM', nguoiLienHe: 'Lê Văn Phú', sdt: '0908 222 333', email: 'xuong@tanphu.vn', nangLuc: 'Tủ áo, vách ốp, cửa gỗ — 400 m2/tháng, sơn PU', trangThai: 'hoat_dong', taiKhoan: [], uids: [] }],
  ['mau_xdt2', { ma: 'XDT-HB', ten: 'Nội thất Hòa Bình', mst: '0309876543', diaChi: 'Thuận An, Bình Dương', nguoiLienHe: 'Trần Hòa', sdt: '0912 444 555', email: 'kinhdoanh@hoabinh.vn', nangLuc: 'Tủ bếp, kệ tivi, tủ áo laminate', trangThai: 'hoat_dong', taiKhoan: [], uids: [] }],
];

const DON: Array<[string, any]> = [
  ['mau_dxt1', {
    soDon: 'DXT-MAU-VILLA-01', projectCode: 'MAU-VILLA', projectName: 'Biệt thự mẫu Thảo Điền', xuongId: 'mau_xdt1', xuongTen: 'Xưởng Mộc Tân Phú',
    dong: [
      { id: 'd1', wbsCode: '02.01', maBOQ: '02.01', ten: 'Tủ áo cánh lùa kịch trần', dvt: 'm2', sl: 18.5, donGia: 3600000, ghiChu: 'Cánh lùa ray giảm chấn Hafele' },
      { id: 'd2', wbsCode: '03', maBOQ: '03', ten: 'Ốp vách gỗ phòng khách', dvt: 'm2', sl: 32, donGia: 2250000, ghiChu: '' },
    ],
    hanGiao: ngay(5), noiGiao: 'cong_truong', diaChiGiao: '12 Nguyễn Văn Hưởng, Thảo Điền — anh Trường 0903 111 222', vat: 8, tamUngPT: 30,
    dieuKhoan: 'Sản phẩm hoàn chỉnh, đóng gói theo từng mục BOQ, dán nhãn mã mục / số kiện. Bảo hành 24 tháng.', ghiChu: '', tep: [],
    trangThai: 'dang_sx', guiXuong: true, lapBoi: 'Ngô Kế Hoạch', lapUid: '', lapLuc: iso(-12), trinhLuc: iso(-12),
    duyet: { boi: 'Nguyễn Thành Đạt', luc: iso(-11), yKien: '' }, xuongNhan: { boi: 'Lê Văn Phú', luc: iso(-10), hanCamKet: ngay(7), ghiChu: 'Ốp vách giao sau 2 ngày do chờ veneer' },
    thanhToan: [{ id: 'tt1', ngay: ngay(-9), soTien: 37152000, ghiChu: 'Tạm ứng 30%', boi: 'Kế toán Mai' }],
    nhatKy: [nk(-12, 'Ngô Kế Hoạch', 'Trình CEO duyệt'), nk(-11, 'Nguyễn Thành Đạt', 'CEO duyệt — gửi xưởng'), nk(-10, 'Lê Văn Phú', `Xưởng nhận đơn, cam kết giao ${ngay(7)}`), nk(-9, 'Kế toán Mai', 'Ghi nhận thanh toán 37.152.000 đ'), nk(-10, 'Ngô Kế Hoạch', 'Gán 2 cấu kiện vào mục 02.01'), nk(-10, 'Ngô Kế Hoạch', 'Gán 1 cấu kiện vào mục 03')],
  }],
  ['mau_dxt2', {
    soDon: 'DXT-MAU-CANHO-01', projectCode: 'MAU-CANHO', projectName: 'Căn hộ mẫu Vinhomes', xuongId: 'mau_xdt2', xuongTen: 'Nội thất Hòa Bình',
    dong: [{ id: 'd1', wbsCode: '02', maBOQ: '02', ten: 'Tủ áo 3 phòng ngủ', dvt: 'm2', sl: 22, donGia: 3300000, ghiChu: 'Laminate vân gỗ sồi' }],
    hanGiao: ngay(20), noiGiao: 'kho', diaChiGiao: 'Kho nhà máy DRACO', vat: 8, tamUngPT: 30, dieuKhoan: 'Sản phẩm hoàn chỉnh, đóng gói theo từng mục BOQ. Bảo hành 24 tháng.', ghiChu: '', tep: [],
    trangThai: 'cho_duyet', lapBoi: 'Ngô Kế Hoạch', lapUid: '', lapLuc: iso(-1), trinhLuc: iso(-1), thanhToan: [],
    nhatKy: [nk(-1, 'Ngô Kế Hoạch', 'Trình CEO duyệt')],
  }],
  ['mau_dxt3', {
    soDon: 'DXT-MAU-CANHO-02', projectCode: 'MAU-CANHO', projectName: 'Căn hộ mẫu Vinhomes', xuongId: 'mau_xdt2', xuongTen: 'Nội thất Hòa Bình',
    dong: [{ id: 'd1', wbsCode: '03', maBOQ: '03', ten: 'Kệ tivi + vách trang trí', dvt: 'bộ', sl: 1, donGia: 60000000, ghiChu: '' }],
    hanGiao: ngay(-6), noiGiao: 'kho', diaChiGiao: 'Kho nhà máy DRACO', vat: 8, tamUngPT: 30, dieuKhoan: '', ghiChu: '', tep: [],
    trangThai: 'hoan_thanh', guiXuong: true, lapBoi: 'Ngô Kế Hoạch', lapUid: '', lapLuc: iso(-30), trinhLuc: iso(-30),
    duyet: { boi: 'Nguyễn Thành Đạt', luc: iso(-29) }, xuongNhan: { boi: 'Trần Hòa', luc: iso(-28), hanCamKet: ngay(-6) },
    nhanCK: { 'mau_ck8|1': { kq: 'dat', luc: iso(-7), boi: 'Thủ kho Hùng', pkl: 'PKL-XDT-HB-01' }, 'mau_ck8|2': { kq: 'dat', luc: iso(-7), boi: 'Thủ kho Hùng', pkl: 'PKL-XDT-HB-01' } },
    bienBanNhan: [{ pkl: 'PKL-XDT-HB-01', boi: 'Thủ kho Hùng', luc: iso(-7), ghiChu: 'Đủ kiện, đóng gói tốt', tep: [] }],
    thanhToan: [{ id: 'tt1', ngay: ngay(-27), soTien: 19440000, ghiChu: 'Tạm ứng 30%', boi: 'Kế toán Mai' }],
    nhatKy: [nk(-30, 'Ngô Kế Hoạch', 'Trình CEO duyệt'), nk(-29, 'Nguyễn Thành Đạt', 'CEO duyệt — gửi xưởng'), nk(-28, 'Trần Hòa', 'Xưởng nhận đơn'), nk(-27, 'Ngô Kế Hoạch', 'Gán 1 cấu kiện vào mục 03'), nk(-7, 'Thủ kho Hùng', 'Nhận 2 cấu kiện phiếu PKL-XDT-HB-01 — đạt — đơn hoàn thành')],
  }],
];

/** Phiếu lên hàng của xưởng đối tác */
const PKL: Array<[string, any]> = [
  ['mau_pkl_xdt1', { pklCode: 'PKL-XDT-TP-01', projectId: 'MAU-VILLA', projectCodes: ['MAU-VILLA'], projectName: 'Biệt thự mẫu Thảo Điền', vehicleInfo: '51D-123.45', driverName: 'Anh Tâm 0909 777 888',
    note: 'Tủ áo phòng ngủ master', status: 'closed', createdBy: 'Lê Văn Phú (Xưởng Tân Phú)', createdByEmail: '', createdAt: iso(0), packageIds: [], overallImages: [], xuongDoiTacId: 'mau_xdt1' }],
  ['mau_pkl_xdt2', { pklCode: 'PKL-XDT-HB-01', projectId: 'MAU-CANHO', projectCodes: ['MAU-CANHO'], projectName: 'Căn hộ mẫu Vinhomes', vehicleInfo: '61C-456.78', driverName: '',
    note: '', status: 'closed', createdBy: 'Trần Hòa (Hòa Bình)', createdByEmail: '', createdAt: iso(-7), packageIds: [], overallImages: [], xuongDoiTacId: 'mau_xdt2' }],
];
const PACK: Array<[string, any]> = [
  ['mau_pk_xdt1', { title: 'XDT-TP · Tủ áo master + cánh lùa', projectCode: 'MAU-VILLA', items: [], isCompleted: true, ownerId: 'mau', userName: 'Lê Văn Phú (Xưởng Tân Phú)', createdAt: iso(-1), xuongDoiTacId: 'mau_xdt1' }],
  ['mau_pk_xdt2', { title: 'XDT-TP · Tấm ốp vách phòng khách (đợt 1)', projectCode: 'MAU-VILLA', items: [], isCompleted: false, ownerId: 'mau', userName: 'Lê Văn Phú (Xưởng Tân Phú)', createdAt: iso(0), xuongDoiTacId: 'mau_xdt1' }],
];
/** Cấu kiện gán cho xưởng: [dự án, module, đơn, dòng, số QC final đạt, số thứ tự QC không đạt, số đã đóng gói, phiếu lên hàng (cả cấu kiện)] */
const GAN: Array<[string, string, string, string, number, number[], number, [string, string, string, number] | null]> = [
  ['MAU-VILLA', 'mau_ck4', 'mau_dxt1', 'd1', 99, [], 99, ['mau_pkl_xdt1', 'PKL-XDT-TP-01', '51D-123.45', 0]],
  ['MAU-VILLA', 'mau_ck5', 'mau_dxt1', 'd1', 99, [], 99, ['mau_pkl_xdt1', 'PKL-XDT-TP-01', '51D-123.45', 0]],
  ['MAU-VILLA', 'mau_ck6', 'mau_dxt1', 'd2', 10, [11, 12], 8, null],
  ['MAU-CANHO', 'mau_ck8', 'mau_dxt3', 'd1', 99, [], 99, ['mau_pkl_xdt2', 'PKL-XDT-HB-01', '61C-456.78', -7]],
];
const tenXuong = (id: string) => XUONG.find(x => x[0] === id)![1];
const donCua = (id: string) => DON.find(x => x[0] === id)![1];

async function ganMau(xoa: boolean) {
  for (const [pc, mid, donId, dongId, qcDat, qcLoi, goi, len] of GAN) {
    const r = doc(db, 'projectConfigs', pc, 'modules', mid);
    const s = await getDoc(r).catch(() => null);
    if (!s?.exists()) continue;
    const m: any = s.data();
    const don = donCua(donId);
    const instances = (m.instances || []).map((x: any) => {
      const o = { ...x }; delete o.packStatus; delete o.loadInfo; delete o.qcFinish; delete o.qcPack; delete o.qcDone;
      if (xoa) return o;
      // Xưởng đối tác không qua công đoạn hàng trắng / sơn ở xưởng mình
      delete o.qcWhite; delete o.qcPaint; o.qcLogs = [];
      if (x.instanceIndex <= qcDat) { o.qcFinish = { status: 'pass', date: iso(-2), by: 'QC Nguyễn Thị Lan', notes: '', photos: [] }; o.qcDone = true; }
      else if (qcLoi.includes(x.instanceIndex)) o.qcFinish = { status: 'fail', date: iso(-1), by: 'QC Nguyễn Thị Lan', notes: 'Mép dán cạnh bong, vân gỗ lệch tấm bên', photos: [] };
      if (x.instanceIndex <= goi) { o.packStatus = 'done'; o.qcPack = { status: 'pass', date: iso(-1), by: 'Lê Văn Phú (Xưởng Tân Phú)', notes: 'Duyệt Đóng Gói hoàn tất', photos: [] }; }
      if (len) o.loadInfo = { pklId: len[0], pklCode: len[1], loadedAt: iso(len[3]), loadedBy: don.xuongTen, vehicleInfo: len[2] };
      return o;
    });
    const tatCa = (f: string) => instances.length > 0 && instances.every((x: any) => x[f]?.status === 'pass');
    const mod = (f: string) => xoa || !tatCa(f) ? deleteField() : { status: 'pass', date: iso(-1), by: 'QC Nguyễn Thị Lan', notes: '', photos: [] };
    await updateDoc(r, {
      instances,
      qcWhite: deleteField(), qcPaint: deleteField(), qcFinish: mod('qcFinish'), qcPack: mod('qcPack'),
      xuongDoiTac: xoa ? deleteField() : { id: don.xuongId, ten: tenXuong(don.xuongId).ten, donId, soDon: don.soDon, dongId },
    });
  }
  // App tải lại cấu kiện dự án khi cấu hình đổi
  for (const pc of new Set(GAN.map(g => g[0]))) await updateDoc(doc(db, 'projectConfigs', pc), { _lastModuleUpdate: iso(0) }).catch(() => {});
}

export async function napMauXuongDoiTac() {
  for (const [id, d] of XUONG) await setDoc(doc(db, 'xuongDoiTac', id), d);
  for (const [id, d] of DON) await setDoc(doc(db, 'donXuongDoiTac', id), d);
  for (const [id, d] of PKL) await setDoc(doc(db, 'loading', id), d);
  for (const [id, d] of PACK) await setDoc(doc(db, 'packing', id), d);
  await ganMau(false);
}
export async function xoaMauXuongDoiTac() {
  await ganMau(true).catch(() => {});
  for (const [id] of XUONG) await deleteDoc(doc(db, 'xuongDoiTac', id)).catch(() => {});
  for (const [id] of DON) await deleteDoc(doc(db, 'donXuongDoiTac', id)).catch(() => {});
  for (const [id] of PKL) await deleteDoc(doc(db, 'loading', id)).catch(() => {});
  for (const [id] of PACK) await deleteDoc(doc(db, 'packing', id)).catch(() => {});
}
