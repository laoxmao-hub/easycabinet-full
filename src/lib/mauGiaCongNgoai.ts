/**
 * DỮ LIỆU MẪU — GIA CÔNG NGOÀI (chỉ bản demo)
 *
 * Hợp đồng mẫu thuộc xưởng (boPhan 'xuong_gcn') — hiện ở Sản xuất › Hợp đồng gia công.
 * Một dự án mẫu MAU-GCN với BOM có 6 mục gia công ngoài, 3 nhà cung cấp gia công và 9 phiếu ở đủ các bước:
 *   001 chờ Kế hoạch kiểm · 002 chờ CEO duyệt · 003 CEO đã duyệt (chờ phát hành đơn) · 004 bị Kế hoạch trả lại
 *   005 bị CEO từ chối · 006 đã phát hành 2 đơn (1 chưa gửi, 1 đã gửi NCC) · 007 NCC đã xác nhận, có HĐ, chờ thanh toán
 *   008 đã thanh toán tạm ứng → xưởng nhận hàng được · 009 xưởng đã nhận đủ
 * Kèm 2 phiếu đề nghị vật tư dùng chung xưởng (4 vật tư loại kho "chung"/CCDC):
 *   DNVT-XUONG-001 chờ Kế hoạch kiểm · DNVT-XUONG-002 CEO đã duyệt → ĐNVT chuyển Mua hàng (chờ Mua hàng lập ĐNMH)
 *   Vật tư nhỏ lẻ thủ kho tự mua (dưới 3 triệu, thanh toán bằng quỹ thủ kho): DNVT-XUONG-003 CEO đã duyệt, chờ thủ kho mua ·
 *   004 đã mua chưa giải chi · 005 đã mua, giải chi GC-MAU-XUONG-01 đã hạch toán · 006 đã mua, giải chi GC-MAU-XUONG-02 chờ kế toán (lệch +60.000 đ)
 * Ghi bằng id cố định (mau_gcn_…) nên nạp lại nhiều lần không bị trùng; xoá được bằng xoaMauGCN().
 */
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { MA_XUONG, NGUON_VT_XUONG, PHAM_VI_GCN, TEN_XUONG } from './giaCongNgoai';

const PC = 'MAU-GCN';
const TEN_DA = 'Dự án mẫu · Gia công ngoài';
const ngay = (soNgay: number) => new Date(Date.now() + soNgay * 864e5).toISOString().slice(0, 10);
const luc = (soNgayTruoc: number) => new Date(Date.now() - soNgayTruoc * 864e5).toISOString();

const NCC = [
  { id: 'mau_gcn_ncc1', supplierCode: 'GC-KINH', name: 'Kính cường lực Minh Phát', phone: '0909 111 222', email: 'kinh@minhphat.vn' },
  { id: 'mau_gcn_ncc2', supplierCode: 'GC-SAT', name: 'Cơ khí Tân Tiến', phone: '0909 333 444', email: 'cokhi@tantien.vn' },
  { id: 'mau_gcn_ncc3', supplierCode: 'GC-DA', name: 'Đá ốp Hoàng Gia', phone: '0909 555 666', email: 'da@hoanggia.vn' },
  { id: 'mau_gcn_ncc4', supplierCode: 'VT-XUONG', name: 'Vật tư xưởng Thành Đạt', phone: '0909 777 888', email: 'banhang@thanhdat.vn' },
];
/** Vật tư dùng chung xưởng: [id, mã, tên, quy cách, ĐVT, tồn, tối thiểu, loại kho, đơn giá] */
const VT_XUONG: Array<[string, string, string, string, string, number, number, string, number]> = [
  ['mau_gcn_vt1', 'MAU-KEO-PVA', 'Keo sữa PVA dán gỗ', 'Thùng 20kg', 'thùng', 2, 6, 'chung', 1150000],
  ['mau_gcn_vt2', 'MAU-VIT-4x30', 'Vít bắn gỗ 4×30', 'Hộp 1.000 con', 'hộp', 5, 10, 'chung', 185000],
  ['mau_gcn_vt3', 'MAU-NHAM-240', 'Giấy nhám cuộn P240', 'Cuộn 115mm × 50m', 'cuộn', 8, 6, 'chung', 320000],
  ['mau_gcn_vt4', 'MAU-LUOI-CUA-300', 'Lưỡi cưa hợp kim 300mm', '300 × 96T', 'cái', 1, 2, 'ccdc', 1450000],
];
const dongVT = (i: number, sl: number, donGia: number, mucDich: string) => {
  const [id, ma, ten, qc, dvt, ton, min] = VT_XUONG[i];
  return {
    entryId: id, materialCode: ma, materialName: ten, quyCach: qc, vatLieu: '', unit: dvt, slBom: 0, slDaDeNghi: 0, tonKho: ton, tonToiThieu: min,
    quantity: sl, chonNCC: 'VT-XUONG', tenNCC: 'Vật tư xưởng Thành Đạt', donGia, ghiChu: mucDich, mucDich, baoGia: [{ ncc: 'VT-XUONG', donGia }],
  };
};
const tenNCC = (ma: string) => NCC.find(n => n.supplierCode === ma)?.name || ma;

/** BOM: [id, mã, tên, vật liệu, SL, ĐVT, D, R, C, phân loại] */
const BOM: Array<[string, string, string, string, number, string, number, number, number, string]> = [
  ['mau_gcn_m1', 'GCN-KINH-TB01', 'Kính cường lực cánh tủ bếp trên', 'Kính trắng 8mm mài cạnh', 12, 'tấm', 396, 5, 716, 'Gia công ngoài'],
  ['mau_gcn_m2', 'GCN-KINH-VT02', 'Kính ốp vách bếp (backsplash)', 'Kính sơn màu 8mm', 3, 'tấm', 1200, 8, 600, 'Gia công ngoài'],
  ['mau_gcn_m3', 'GCN-SAT-CH03', 'Chân sắt bàn đảo', 'Sắt hộp 40×40 sơn tĩnh điện đen', 4, 'bộ', 800, 600, 860, 'Gia công ngoài'],
  ['mau_gcn_m4', 'GCN-SAT-KE04', 'Khung kệ treo tường', 'Sắt la 5mm sơn tĩnh điện', 6, 'bộ', 900, 250, 30, 'Gia công ngoài'],
  ['mau_gcn_m5', 'GCN-DA-MB05', 'Mặt đá bàn bếp', 'Đá nhân tạo gốc thạch anh 20mm', 2, 'tấm', 3000, 600, 20, 'Gia công ngoài'],
  ['mau_gcn_m6', 'GCN-DA-DA06', 'Mặt đá bàn đảo', 'Đá nhân tạo gốc thạch anh 20mm', 1, 'tấm', 1800, 900, 20, 'Gia công ngoài'],
  ['mau_gcn_m7', 'TB-01', 'Thùng tủ bếp dưới', 'MDF chống ẩm 18mm', 6, 'cái', 800, 560, 720, 'Thùng'],
  ['mau_gcn_m8', 'CA-01', 'Cánh tủ bếp dưới', 'MDF Acrylic 18mm', 12, 'cái', 396, 18, 716, 'Cánh'],
];
const dongBom = (i: number, sl: number, ncc: string, donGia: number, ghiChu = '') => {
  const [id, ma, ten, vl, slBom, dvt, d, r, c] = BOM[i];
  return {
    entryId: id, materialCode: ma, materialName: ten, quyCach: `${d} × ${r} × ${c}`, vatLieu: vl, unit: dvt,
    slBom, slDaDeNghi: 0, quantity: sl, chonNCC: ncc, tenNCC: tenNCC(ncc), donGia, ghiChu, baoGia: [{ ncc, donGia }],
  };
};
const tong = (items: any[]) => items.reduce((a, i) => a + i.quantity * i.donGia, 0);

const NGUOI_LAP = { createdBy: 'mau_thu_kho', createdByName: 'Trần Văn Kho (thủ kho kiêm mua hàng)' };
const KH = (n: number) => ({ boi: 'Lê Thị Kế Hoạch', luc: luc(n), ghiChu: '' });
const CEO = (n: number) => ({ boi: 'Phạm Minh CEO', luc: luc(n), ghiChu: '' });

/** Bước đề nghị chỉ có nhu cầu — chưa NCC / đơn giá */
const chuaGia = (items: any[]) => items.map(i => ({ ...i, chonNCC: '', tenNCC: '', donGia: 0, baoGia: [] }));
/** ĐNMH thủ kho xưởng đã lập: VAT theo NCC + chi phí khác; tongTien gồm VAT */
const DNMH = (so: string, n: number, items: any[], vat: number, chiPhi: Array<[string, string, number]> = []) => {
  const vatNCC = Object.fromEntries([...new Set(items.map(i => i.chonNCC))].map(ma => [ma, vat]));
  const chiPhiKhac = chiPhi.map(([noiDung, supplierCode, soTien], k) => ({ id: `mau_cp_${so}_${k}`, noiDung, supplierCode, soTien, vat }));
  const tienHang = tong(items); const tienChiPhi = chiPhiKhac.reduce((a, c) => a + c.soTien, 0);
  const tienVAT = Math.round((tienHang + tienChiPhi) * vat / 100);
  const soDNMH = so.replace(/^DNVT-(.*)-(\d+)$/, 'DNMH-$1-VT-$2').replace(/^GCN-/, 'DNMH-GCN-');
  return { dnmh: { soPhieu: soDNMH, boi: NGUOI_LAP.createdByName, luc: luc(n) }, soDNMH, vatNCC, chiPhiKhac, tienHang, tienChiPhi, tienVAT, tongTien: tienHang + tienChiPhi + tienVAT };
};

function dsPhieu() {
  const p: Array<[string, string, any]> = [];
  const them = (id: string, so: string, items: any[], tt: string, them2: any = {}, soNgay = 5) =>
    p.push([id, so, { soPhieu: so, phamVi: PHAM_VI_GCN, projectCode: PC, projectName: TEN_DA, items, tongTien: tong(items), ngayCan: ngay(14), ngayCanGiao: ngay(14), ghiChu: '', gcnTrangThai: tt, status: 'pending', ...NGUOI_LAP, createdAt: luc(soNgay), ...them2 }]);
  them('mau_gcn_p1', 'GCN-MAU-GCN-001', [dongBom(0, 6, 'GC-KINH', 420000, 'Mài cạnh, khoan lỗ bản lề'), dongBom(1, 3, 'GC-KINH', 1650000)], 'cho_ke_hoach', {}, 1);
  them('mau_gcn_p2', 'GCN-MAU-GCN-002', [dongBom(2, 2, 'GC-SAT', 2800000, 'Sơn đen nhám')], 'cho_ceo', { keHoachKiem: KH(1) }, 2);
  them('mau_gcn_p3', 'GCN-MAU-GCN-003', [dongBom(4, 1, 'GC-DA', 9800000, 'Khoét lỗ chậu + bếp'), dongBom(5, 1, 'GC-DA', 6200000)], 'da_duyet', { keHoachKiem: KH(3), ceoDuyet: CEO(2), duyetBoi: 'Phạm Minh CEO' }, 4);
  them('mau_gcn_p4', 'GCN-MAU-GCN-004', [dongBom(3, 10, 'GC-SAT', 650000)], 'tra_lai', { lyDoTraLai: 'Kế hoạch: BOM chỉ có 6 bộ khung kệ — sửa lại số lượng.' }, 3);
  them('mau_gcn_p5', 'GCN-MAU-GCN-005', [dongBom(1, 1, 'GC-KINH', 2400000, 'Kính màu đặc biệt')], 'tu_choi', { status: 'rejected', biTuChoi: true, lyDoTuChoi: 'Giá cao hơn mặt bằng 40% — chọn NCC khác.', keHoachKiem: KH(6), ceoDuyet: { ...CEO(5), tuChoi: true } }, 7);
  them('mau_gcn_p6', 'GCN-MAU-GCN-006', [dongBom(0, 4, 'GC-KINH', 420000), dongBom(3, 3, 'GC-SAT', 650000)], 'da_dat', { status: 'ordered', keHoachKiem: KH(8), ceoDuyet: CEO(7), duyetBoi: 'Phạm Minh CEO', soPO: ['POGC-MAU-GCN-GC-KINH-01', 'POGC-MAU-GCN-GC-SAT-02'], phatHanhBoi: NGUOI_LAP.createdByName, ngayPhatHanh: luc(6) }, 9);
  them('mau_gcn_p7', 'GCN-MAU-GCN-007', [dongBom(2, 2, 'GC-SAT', 2800000)], 'da_dat', { status: 'ordered', keHoachKiem: KH(12), ceoDuyet: CEO(11), duyetBoi: 'Phạm Minh CEO', soPO: ['POGC-MAU-GCN-GC-SAT-03'], phatHanhBoi: NGUOI_LAP.createdByName, ngayPhatHanh: luc(10) }, 13);
  them('mau_gcn_p8', 'GCN-MAU-GCN-008', [dongBom(0, 2, 'GC-KINH', 420000)], 'da_dat', { status: 'ordered', keHoachKiem: KH(16), ceoDuyet: CEO(15), duyetBoi: 'Phạm Minh CEO', soPO: ['POGC-MAU-GCN-GC-KINH-04'], phatHanhBoi: NGUOI_LAP.createdByName, ngayPhatHanh: luc(14) }, 17);
  const vt = (id: string, so: string, items: any[], tt: string, them2: any = {}, soNgay = 5) =>
    p.push([id, so, { soPhieu: so, phamVi: PHAM_VI_GCN, loaiPhieu: 'vat_tu', projectCode: MA_XUONG, projectName: TEN_XUONG, items, tongTien: tong(items), ngayCan: ngay(7), ngayCanGiao: ngay(7), ghiChu: '', gcnTrangThai: tt, status: 'pending', ...NGUOI_LAP, createdAt: luc(soNgay), ...them2 }]);
  vt('mau_gcn_p10', 'DNVT-XUONG-001', chuaGia([dongVT(0, 6, 1150000, 'Dán cạnh, ghép tấm'), dongVT(1, 10, 185000, 'Lắp ráp thùng tủ'), dongVT(3, 2, 1450000, 'Thay lưỡi máy cưa bàn trượt')]), 'cho_ke_hoach', { tongTien: 0 }, 1);
  const p11 = [dongVT(2, 10, 320000, 'Chà nhám cánh sơn'), dongVT(1, 6, 185000, 'Lắp ráp thùng tủ')];
  const p12 = [dongVT(3, 1, 1450000, 'Lưỡi cưa dự phòng máy cưa bàn trượt'), dongVT(2, 2, 320000, 'Chà nhám cạnh')];
  vt('mau_gcn_p12', 'DNVT-XUONG-003', p12, 'da_duyet', { thuKhoTuMua: true, keHoachKiem: KH(3), ...DNMH('DNVT-XUONG-003', 3, p12, 10, [['Phí giao hàng', 'VT-XUONG', 100000]]), ceoDuyet: CEO(2), duyetBoi: 'Phạm Minh CEO' }, 4);
  // Đã mua bằng quỹ thủ kho
  const muaQuy = (n: number, soTien: number, ncc: string, maPN: string) => ({ ngayMua: ngay(-n), soTien, ncc, ghiChu: '', boi: NGUOI_LAP.createdByName, boiUid: NGUOI_LAP.createdBy, luc: luc(n), maPN, tep: [] });
  const p13 = [dongVT(1, 4, 185000, 'Lắp ráp thùng tủ')];
  vt('mau_gcn_p13', 'DNVT-XUONG-004', p13, 'da_mua_quy', { thuKhoTuMua: true, status: 'received', keHoachKiem: KH(5), ...DNMH('DNVT-XUONG-004', 5, p13, 8), ceoDuyet: CEO(4), duyetBoi: 'Phạm Minh CEO', muaQuy: muaQuy(3, 799200, 'Cửa hàng kim khí Tân Bình', 'PN-MAU-Q01') }, 6);
  const p14 = [dongVT(0, 1, 1150000, 'Dán cạnh')];
  vt('mau_gcn_p14', 'DNVT-XUONG-005', p14, 'da_mua_quy', { thuKhoTuMua: true, status: 'received', keHoachKiem: KH(12), ...DNMH('DNVT-XUONG-005', 12, p14, 8), ceoDuyet: CEO(11), duyetBoi: 'Phạm Minh CEO', muaQuy: muaQuy(10, 1242000, 'Đại lý keo Thành Công', 'PN-MAU-Q02') }, 13);
  const p15 = [dongVT(2, 2, 320000, 'Chà nhám cánh')];
  vt('mau_gcn_p15', 'DNVT-XUONG-006', p15, 'da_mua_quy', { thuKhoTuMua: true, status: 'received', keHoachKiem: KH(9), ...DNMH('DNVT-XUONG-006', 9, p15, 0), ceoDuyet: CEO(8), duyetBoi: 'Phạm Minh CEO', muaQuy: muaQuy(7, 640000, 'Hộ kinh doanh Nhám Phát', 'PN-MAU-Q03') }, 10);
  vt('mau_gcn_p11', 'DNVT-XUONG-002', chuaGia(p11), 'chuyen_mua_hang', { tongTien: 0, keHoachKiem: KH(6), ceoDuyet: CEO(5), duyetBoi: 'Phạm Minh CEO', soDNVT: 'DNVT-XUONG-002', supplyRequestId: 'mau_gcn_dn2' }, 7);
  them('mau_gcn_p9', 'GCN-MAU-GCN-009', [dongBom(3, 3, 'GC-SAT', 650000)], 'da_dat', { status: 'received', keHoachKiem: KH(25), ceoDuyet: CEO(24), duyetBoi: 'Phạm Minh CEO', soPO: ['POGC-MAU-GCN-GC-SAT-05'], phatHanhBoi: NGUOI_LAP.createdByName, ngayPhatHanh: luc(23) }, 26);
  return p;
}

function dsDon() {
  const d: Array<[string, any]> = [];
  const them = (id: string, soPO: string, ncc: string, items: any[], nguon: string, status: string, them2: any = {}) => {
    const n = NCC.find(x => x.supplierCode === ncc)!;
    d.push([id, {
      soPO, phamVi: PHAM_VI_GCN, projectCode: PC, projectName: TEN_DA, supplierCode: ncc, supplierName: n.name, supplierEmail: n.email, supplierPhone: n.phone,
      items: items.map(i => ({ materialCode: i.materialCode, materialName: i.materialName, entryId: i.entryId, quyCach: i.quyCach, vatLieu: i.vatLieu, unit: i.unit, quantity: i.quantity, donGia: i.donGia, thanhTien: i.quantity * i.donGia, ghiChu: i.ghiChu })),
      tongTien: tong(items), ngayGiaoDuKien: ngay(10), ngayCanGiao: ngay(12), nguonDNMH: nguon, dnmhDuyetBoi: 'Phạm Minh CEO', status,
      createdAt: luc(6), createdByName: NGUOI_LAP.createdByName, ...them2,
    }]);
  };
  them('mau_gcn_po1', 'POGC-MAU-GCN-GC-KINH-01', 'GC-KINH', [dongBom(0, 4, 'GC-KINH', 420000)], 'GCN-MAU-GCN-006', 'issued');
  them('mau_gcn_po2', 'POGC-MAU-GCN-GC-SAT-02', 'GC-SAT', [dongBom(3, 3, 'GC-SAT', 650000)], 'GCN-MAU-GCN-006', 'sent');
  them('mau_gcn_po3', 'POGC-MAU-GCN-GC-SAT-03', 'GC-SAT', [dongBom(2, 2, 'GC-SAT', 2800000)], 'GCN-MAU-GCN-007', 'confirmed', { hopDongId: 'mau_gcn_hd1' });
  them('mau_gcn_po4', 'POGC-MAU-GCN-GC-KINH-04', 'GC-KINH', [dongBom(0, 2, 'GC-KINH', 420000)], 'GCN-MAU-GCN-008', 'confirmed', { hopDongId: 'mau_gcn_hd2' });
  them('mau_gcn_po5', 'POGC-MAU-GCN-GC-SAT-05', 'GC-SAT', [dongBom(3, 3, 'GC-SAT', 650000)], 'GCN-MAU-GCN-009', 'received', {
    hopDongId: 'mau_gcn_hd3', dongNhan: [{ materialCode: 'GCN-SAT-KE04', entryId: 'mau_gcn_m4', slDat: 3, slNhan: 3 }],
    lanNhan: [{ luc: luc(18), boi: NGUOI_LAP.createdByName, ghiChu: 'Đủ, sơn đạt', dong: [{ k: 0, sl: 3 }] }], nhanThieu: false, nguoiNhan: NGUOI_LAP.createdByName,
  });
  return d;
}

const hopDong = (id: string, soHD: string, ncc: string, poId: string, soPO: string, giaTri: number) => [id, {
  loai: 'ncc', soHD, tenHD: `Hợp đồng gia công ${soPO}`, ngayKy: ngay(-9), doiTacCode: ncc, doiTacTen: tenNCC(ncc),
  projectCode: PC, projectName: TEN_DA, poIds: [poId], soPOs: [soPO], phamVi: 'du_an', boPhan: 'xuong_gcn',
  giaTriTruocThue: giaTri, vat: 0, giaTri, trangThai: 'hieu_luc', dotTT: [], phuLuc: [], baoLanh: [], tep: [],
  createdAt: luc(9), createdByName: 'Phòng mua hàng',
}] as [string, any];

/** Nạp (hoặc nạp lại) bộ dữ liệu mẫu gia công ngoài */
export async function napMauGCN() {
  const ghi = (c: string, id: string, d: any) => setDoc(doc(db, c, id), d);
  await ghi('projectConfigs', PC, { projectCode: PC, projectName: TEN_DA, customerCode: 'MAU', isCompleted: false, createdAt: serverTimestamp(), ghiChu: 'Dự án mẫu kiểm tra chức năng Gia công ngoài' });
  for (const [id, ma, ten, vl, sl, dvt, d, r, c, pl] of BOM) {
    await ghi(`projectConfigs/${PC}/modules`, id, {
      projectCode: PC, projectName: TEN_DA, moduleCode: ma, cluster: ten, material: vl, quantity: sl, unit: dvt,
      length: d, depth: r, height: c, classification: pl, ownerId: 'mau', createdAt: serverTimestamp(),
    });
  }
  for (const [id, code, name, quyCach, unit, ton, min, loaiKho, gia] of VT_XUONG) {
    await ghi('materials', id, { code, name, quyCach, unit, currentStock: ton, minStock: min, loaiKho, donGia: gia, category: 'Vật tư xưởng', status: 'active', createdAt: serverTimestamp() });
  }
  for (const n of NCC) await ghi('suppliers', n.id, { supplierCode: n.supplierCode, name: n.name, phone: n.phone, email: n.email, nhomHang: 'Gia công', status: 'active', createdAt: serverTimestamp() });
  for (const [id, , data] of dsPhieu()) await ghi('purchaseRequests', id, data);
  for (const [id, data] of dsDon()) await ghi('purchaseOrders', id, data);
  // Quỹ thủ kho: tạm ứng quỹ và giải chi các khoản mua nhỏ lẻ (đối chiếu ở tab Quỹ thủ kho)
  const nv = { nguoiUid: NGUOI_LAP.createdBy, nguoiTen: NGUOI_LAP.createdByName, phongBan: 'Xưởng', projectCode: '' };
  const dongGC = (id: string, so: string, ncc: string, soTien: number) => ({ noiDung: `${so} · mua vật tư nhỏ lẻ xưởng · ${ncc}`, khoanMuc: 'CPVH1', projectCode: 'XUONG', soTien, refMuaNhoLe: id });
  await ghi('personalRequests', 'mau_gcn_tu1', { ...nv, soPhieu: 'TU-MAU-XUONG-01', loai: 'tam_ung', lyDo: 'Quỹ mua vật tư nhỏ lẻ xưởng', soTien: 3000000, trangThai: 'hoan_tat', hinhThucNhan: 'TM', taoLuc: luc(20), createdAt: luc(20), giaiChi: { id: 'mau_gcn_gc1', soPhieu: 'GC-MAU-XUONG-01', ngay: ngay(-5) } });
  await ghi('personalRequests', 'mau_gcn_gc1', { ...nv, soPhieu: 'GC-MAU-XUONG-01', loai: 'giai_chi', lyDo: 'Giải chi quỹ thủ kho', soTien: 1242000, daUng: 3000000, tamUngId: 'mau_gcn_tu1', soTamUng: 'TU-MAU-XUONG-01',
    dong: [dongGC('mau_gcn_p14', 'DNVT-XUONG-005', 'Đại lý keo Thành Công', 1242000)], trangThai: 'hoan_tat', taoLuc: luc(6), createdAt: luc(6) });
  await ghi('personalRequests', 'mau_gcn_tu2', { ...nv, soPhieu: 'TU-MAU-XUONG-02', loai: 'tam_ung', lyDo: 'Quỹ mua vật tư nhỏ lẻ xưởng', soTien: 3000000, trangThai: 'hoan_tat', hinhThucNhan: 'TM', taoLuc: luc(5), createdAt: luc(5) });
  await ghi('personalRequests', 'mau_gcn_gc2', { ...nv, soPhieu: 'GC-MAU-XUONG-02', loai: 'giai_chi', lyDo: 'Giải chi quỹ thủ kho', soTien: 700000, daUng: 3000000, tamUngId: 'mau_gcn_tu2', soTamUng: 'TU-MAU-XUONG-02',
    dong: [dongGC('mau_gcn_p15', 'DNVT-XUONG-006', 'Hộ kinh doanh Nhám Phát', 700000)], trangThai: 'cho_ke_toan', taoLuc: luc(1), createdAt: luc(1) });
  // ĐNVT vật tư dùng chung xưởng CEO đã duyệt → Mua hàng lập ĐNMH (Quản lý chuỗi cung ứng)
  const p11 = dsPhieu().find(x => x[0] === 'mau_gcn_p11')![2];
  await ghi('supplyRequests', 'mau_gcn_dn2', {
    soPhieu: p11.soPhieu, projectCode: MA_XUONG, projectName: TEN_XUONG, ngayCanGiao: p11.ngayCanGiao,
    items: p11.items.map((i: any) => ({ materialCode: i.materialCode, materialName: i.materialName, quyCach: i.quyCach, unit: i.unit, slBom: 0, nhuCau: i.quantity, tonKho: i.tonKho || 0, capTuKho: 0, phaiMua: i.quantity, moTaYC: i.mucDich, ngayCanGiao: p11.ngayCanGiao })),
    status: 'approved', nguon: NGUON_VT_XUONG, tuPhieuXuongId: 'mau_gcn_p11', duyetBoi: 'Phạm Minh CEO', approvedBy: 'Phạm Minh CEO',
    ghiChu: 'Vật tư dùng chung xưởng — thủ kho lập, Kế hoạch kiểm, CEO duyệt.', createdAt: luc(7), createdBy: NGUOI_LAP.createdBy, createdByName: NGUOI_LAP.createdByName,
  });
  for (const [id, data] of [
    hopDong('mau_gcn_hd1', 'HĐGC-MAU-01', 'GC-SAT', 'mau_gcn_po3', 'POGC-MAU-GCN-GC-SAT-03', 5600000),
    hopDong('mau_gcn_hd2', 'HĐGC-MAU-02', 'GC-KINH', 'mau_gcn_po4', 'POGC-MAU-GCN-GC-KINH-04', 840000),
    hopDong('mau_gcn_hd3', 'HĐGC-MAU-03', 'GC-SAT', 'mau_gcn_po5', 'POGC-MAU-GCN-GC-SAT-05', 1950000),
  ]) await ghi('contracts', id, data);
  // ĐNTT đã chi: tạm ứng 50% đơn 04 (→ xưởng nhận hàng được) và toàn bộ đơn 05
  const dntt = (id: string, so: string, poId: string, soPO: string, ncc: string, soTien: number, tongPO: number, loaiTT: string, hdId: string, soHD: string) =>
    ghi('paymentRequests', id, {
      soPhieu: so, poId, soPO, projectCode: PC, projectName: TEN_DA, supplierCode: ncc, supplierName: tenNCC(ncc), loaiTT, soTien, tongPO,
      hoSo: {}, status: 'paid', hopDongId: hdId, soHopDong: soHD, ngayThanhToan: ngay(-2), hinhThuc: 'Chuyển khoản',
      ghiChu: 'Dữ liệu mẫu gia công ngoài', createdAt: luc(4), createdByName: 'Kế toán mẫu',
    });
  await dntt('mau_gcn_tt1', 'DNTT-MAU-GCN-001', 'mau_gcn_po4', 'POGC-MAU-GCN-GC-KINH-04', 'GC-KINH', 420000, 840000, 'tam_ung', 'mau_gcn_hd2', 'HĐGC-MAU-02');
  // ĐNVT công ty sinh từ phiếu vật tư xưởng DNVT-XUONG-002 (CEO đã duyệt) — chờ Mua hàng lập ĐNMH
  await ghi('supplyRequests', 'mau_gcn_dn1', {
    soPhieu: 'DNCC-XUONG-001', projectCode: MA_XUONG, projectName: TEN_XUONG, status: 'approved', nguon: 'xuong_vat_tu',
    tuPhieuXuongId: 'mau_gcn_p11', tuPhieuXuongSo: 'DNVT-XUONG-002', ngayCanGiao: ngay(7), approvedAt: luc(5), approvedByName: 'Phạm Minh CEO',
    items: [dongVT(2, 10, 320000, 'Chà nhám cánh sơn'), dongVT(1, 6, 185000, 'Lắp ráp thùng tủ')].map(i => ({
      materialCode: i.materialCode, materialName: i.materialName, brand: '', unit: i.unit, quyCach: i.quyCach, slBom: 0, nhuCau: i.quantity,
      tonKho: i.tonKho, capTuKho: 0, phaiMua: i.quantity, donGiaDuKien: i.donGia, nccDeXuat: i.tenNCC, ghiChu: i.mucDich, ngayCanGiao: ngay(7),
    })),
    tongTienDuKien: 4310000, ghiChu: 'Từ phiếu đề nghị vật tư xưởng DNVT-XUONG-002 — Kế hoạch đã kiểm, CEO đã duyệt.',
    createdAt: luc(7), createdBy: '', createdByName: NGUOI_LAP.createdByName,
  });
  await dntt('mau_gcn_tt2', 'DNTT-MAU-GCN-002', 'mau_gcn_po5', 'POGC-MAU-GCN-GC-SAT-05', 'GC-SAT', 1950000, 1950000, 'toan_bo', 'mau_gcn_hd3', 'HĐGC-MAU-03');
}

/** Xoá toàn bộ dữ liệu mẫu gia công ngoài */
export async function xoaMauGCN() {
  const xoa = (c: string, id: string) => deleteDoc(doc(db, c, id)).catch(() => {});
  for (const [id] of BOM) await xoa(`projectConfigs/${PC}/modules`, id);
  await xoa('projectConfigs', PC);
  for (const n of NCC) await xoa('suppliers', n.id);
  for (let i = 1; i <= 15; i++) await xoa('purchaseRequests', `mau_gcn_p${i}`);
  for (const id of ['mau_gcn_tu1', 'mau_gcn_gc1', 'mau_gcn_tu2', 'mau_gcn_gc2']) await xoa('personalRequests', id);
  for (let i = 1; i <= 6; i++) await xoa('purchaseOrders', `mau_gcn_po${i}`);
  for (const [id] of VT_XUONG) await xoa('materials', id);
  for (let i = 1; i <= 3; i++) await xoa('contracts', `mau_gcn_hd${i}`);
  for (let i = 1; i <= 3; i++) await xoa('paymentRequests', `mau_gcn_tt${i}`);
  await xoa('supplyRequests', 'mau_gcn_dn1'); // dữ liệu mẫu bản cũ (trước khi thủ kho xưởng tự lập ĐNMH)
  await xoa('supplyRequests', 'mau_gcn_dn2');
}
