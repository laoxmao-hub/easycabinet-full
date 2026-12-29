/**
 * Dữ liệu mẫu riêng của bản demo module Quản lý tài chính: dùng bộ mẫu toàn hệ thống (sổ thu chi cả năm,
 * hợp đồng khách / NCC) rồi thêm khoản vay, hợp đồng NCC có đợt thanh toán, dự trù theo khoản mục.
 */
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { napMauToanHeThong } from '../preview/mauToanHeThong';

const p2 = (n: number) => String(n).padStart(2, '0');
const ngayLech = (n: number) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };

export async function napMauTaiChinh(): Promise<boolean> {
  const daCo = await getDoc(doc(db, 'configs', 'khoanVay'));
  if (daCo.exists()) return false;
  const hd = await getDocs(collection(db, 'contracts'));
  if (hd.empty) await napMauToanHeThong();
  const nam = new Date().getFullYear();
  const sau = nam + 1;
  const luc = new Date().toISOString();

  /* ── Khoản vay ── */
  await setDoc(doc(db, 'configs', 'khoanVay'), { ds: [
    { id: 'VAY01', benChoVay: 'Techcombank – CN Phú Mỹ Hưng', soHD: `HMTD-0126/${nam}/TCB`, loai: 'han_muc', hanMuc: 3000000000, laiSuat: 8.9,
      ngayVay: `${nam}-01-05`, ngayDaoHan: `${sau}-01-05`, ghiChu: 'Hạn mức vốn lưu động, giải ngân theo hoá đơn',
      lich: [
        { id: 'l1', ngay: `${sau}-01-05`, loai: 'tra_goc', soTien: 1000000000, ghiChu: 'Đáo hạn hạn mức' },
        ...[1, 2, 3, 4, 5, 6].map(t => ({ id: `lai${t}`, ngay: `${sau}-${p2(t)}-21`, loai: 'tra_lai', soTien: 9800000, ghiChu: `Lãi tháng ${t}` })),
        { id: 'l2', ngay: `${sau}-01-10`, loai: 'giai_ngan', soTien: 1000000000, ghiChu: 'Tái cấp hạn mức năm sau' },
      ] },
    { id: 'VAY02', benChoVay: 'Ông Trần Minh Khang (cá nhân)', soHD: `HĐVCN-01/${nam}`, loai: 'ca_nhan', hanMuc: 500000000, laiSuat: 12,
      ngayVay: `${nam}-08-10`, ngayDaoHan: `${sau}-02-10`, ghiChu: 'Vay bổ sung vốn mua vật tư dự án biệt thự',
      lich: [{ id: 'l1', ngay: `${sau}-02-10`, loai: 'tra_goc', soTien: 500000000, ghiChu: 'Trả hết gốc' }, { id: 'l2', ngay: `${sau}-02-10`, loai: 'tra_lai', soTien: 5000000, ghiChu: 'Lãi tháng cuối' }] },
  ] });
  const tc = (id: string, ngay: string, loai: 'thu' | 'chi', km: string, soTien: number, doiTac: string, dienGiai: string, them: any = {}) =>
    setDoc(doc(db, 'financeTransactions', id), {
      soPhieu: `${loai === 'thu' ? 'PT' : 'PC'}-TC-${id.slice(-3).toUpperCase()}`, ngay, loai, taiKhoan: 'TCB', doiTac, nccCode: '', chungTu: '', noiDungCK: '', maGiaoDich: '',
      cachNhap: 'thu_cong', tongPhieu: soTien, khoanMuc: km, projectCode: 'CTY', projectName: 'Công ty (chung)', soTien, dienGiai, createdAt: luc, createdByName: 'Đỗ Thị Kế Toán', ...them,
    });
  await tc('tc_vay001', `${nam}-01-06`, 'thu', 'VAY', 2000000000, 'Techcombank', 'Giải ngân hạn mức vốn lưu động', { khoanVayId: 'VAY01', chungTu: 'KU-0106' });
  await tc('tc_vay002', `${nam}-07-15`, 'chi', 'TRAVAY', 1000000000, 'Techcombank', 'Trả bớt gốc hạn mức', { khoanVayId: 'VAY01', chungTu: 'GNO-0715' });
  await tc('tc_vay003', `${nam}-08-10`, 'thu', 'VAY', 500000000, 'Trần Minh Khang', 'Nhận tiền vay cá nhân', { khoanVayId: 'VAY02', chungTu: 'HĐVCN-01' });
  for (const t of [9, 10, 11]) await tc(`tc_lai${t}2`, `${nam}-${p2(t)}-10`, 'chi', 'CPLV', 5000000, 'Trần Minh Khang', `Lãi vay cá nhân tháng ${t}`, { khoanVayId: 'VAY02' });
  await tc('tc_vay004', `${nam}-11-05`, 'thu', 'VAY', 300000000, 'Techcombank', 'Giải ngân theo hoá đơn mua ván', { chungTu: 'KU-1105' }); // chưa chọn khoản vay (demo cảnh báo)
  // Gắn khoản vay cho phiếu lãi vay Techcombank sẵn có + số hoá đơn mẫu
  const gd = await getDocs(collection(db, 'financeTransactions'));
  for (const d of gd.docs) {
    const g = d.data() as any;
    if (g.khoanMuc === 'CPLV' && /techcombank/i.test(g.doiTac || '') && !g.khoanVayId) await updateDoc(d.ref, { khoanVayId: 'VAY01' });
    if (g.loai === 'chi' && g.khoanMuc === 'CPNVLNC' && !g.soHoaDon) await updateDoc(d.ref, { soHoaDon: `00${String(1200 + Number(g.ngay?.slice(5, 7) || 0) * 7)}` });
  }

  /* ── Hợp đồng NCC có đợt thanh toán ── */
  const hdNCC = (id: string, them: any) => setDoc(doc(db, 'contracts', id), {
    loai: 'ncc', ngayKy: ngayLech(-40), phuLuc: [], baoHanhThang: 0, giuLaiBH: 0, baoLanh: [], trangThai: 'hieu_luc', tep: [], ghiChu: '',
    vat: 8, createdAt: luc, createdByName: 'Phòng mua hàng', ...them,
  });
  await hdNCC('tc_hdn_son', {
    soHD: `07/${nam}/HĐGC/SON-PHUCTHINH`, tenHD: 'Gia công sơn PU cánh tủ biệt thự', doiTacCode: 'NCC-SON-PT', doiTacTen: 'Xưởng sơn Phúc Thịnh',
    phamVi: 'du_an', projectCode: 'MAU-VILLA', projectName: 'Biệt thự Thảo Điền', giaTriTruocThue: 166666667, giaTri: 180000000, khoanMucTC: 'III',
    dotTT: [
      { id: 'd1', ten: 'Tạm ứng', tyLe: 30, soTien: 54000000, dieuKien: '', han: ngayLech(-25) },
      { id: 'd2', ten: 'Giao hàng', tyLe: 60, soTien: 108000000, dieuKien: '', han: ngayLech(12) },
      { id: 'd3', ten: 'Bảo hành', tyLe: 10, soTien: 18000000, dieuKien: '', han: ngayLech(120) },
    ],
  });
  await setDoc(doc(db, 'financeTransactions', 'tc_son1'), {
    soPhieu: 'PC-TC-SON1', ngay: ngayLech(-24), loai: 'chi', taiKhoan: 'TCB', doiTac: 'Xưởng sơn Phúc Thịnh', nccCode: 'NCC-SON-PT', chungTu: 'UNC-SON-01', soHoaDon: '0004512',
    noiDungCK: '', maGiaoDich: '', cachNhap: 'thu_cong', tongPhieu: 54000000, khoanMuc: 'CPNVLNC', projectCode: 'MAU-VILLA', projectName: 'Biệt thự Thảo Điền',
    soTien: 54000000, dienGiai: 'Tạm ứng 30% gia công sơn PU', hopDongId: 'tc_hdn_son', soHopDong: `07/${nam}/HĐGC/SON-PHUCTHINH`, createdAt: luc, createdByName: 'Đỗ Thị Kế Toán',
  });
  await hdNCC('tc_hdn_xuong', {
    soHD: `01/${sau}/HĐTX/BINHCHANH`, tenHD: `Thuê nhà xưởng Bình Chánh năm ${sau}`, doiTacCode: 'CHU-XUONG', doiTacTen: 'Chủ xưởng Bình Chánh',
    phamVi: 'nguyen_tac', giaTriTruocThue: 589090909, giaTri: 648000000, khoanMucTC: '1.7', ngayKy: `${nam}-12-01`,
    dotTT: Array.from({ length: 12 }, (_, i) => ({ id: `t${i + 1}`, ten: `Tiền thuê tháng ${i + 1}`, tyLe: 8.33, soTien: 54000000, dieuKien: '', han: `${sau}-${p2(i + 1)}-03` })),
  });

  /* ── Thêm hợp đồng khách có đợt thanh toán năm sau ── */
  const hdKhach = (id: string, soHD: string, kh: [string, string], pc: [string, string], gt: number, dots: Array<[string, number, string]>) => setDoc(doc(db, 'contracts', id), {
    loai: 'khach', soHD, tenHD: `Thiết kế, sản xuất và lắp đặt nội thất ${pc[1]}`, ngayKy: ngayLech(-20), ngayHetHan: `${sau}-12-31`,
    doiTacCode: kh[0], doiTacTen: kh[1], projectCode: pc[0], projectName: pc[1], giaTriTruocThue: Math.round(gt / 1.08), vat: 8, giaTri: gt, phuLuc: [],
    dotTT: dots.map(([ten, tyLe, han], i) => ({ id: `${id}_d${i + 1}`, ten, tyLe, soTien: Math.round(gt * tyLe / 100), dieuKien: '', han })),
    baoHanhThang: 12, giuLaiBH: 5, baoLanh: [], trangThai: 'hieu_luc', tep: [], ghiChu: '', createdAt: luc, createdByName: 'Dữ liệu mẫu',
  });
  await hdKhach('tc_hdk_ks', `03/${nam}/HĐKT/DRACO-MAU-KS`, ['MAU-KH03', 'Khách sạn Mẫu Biển Xanh'], ['MAU-KS', 'Khách sạn Biển Xanh 40 phòng'], 5600000000,
    [['Tạm ứng ký hợp đồng', 30, ngayLech(-4)], ['Giao hàng đợt 1', 30, `${sau}-03-12`], ['Giao hàng đợt 2', 25, `${sau}-05-20`], ['Nghiệm thu bàn giao', 10, `${sau}-07-08`], ['Hết bảo hành', 5, `${sau + 1}-07-08`]]);
  await hdKhach('tc_hdk_vp', `04/${nam}/HĐKT/DRACO-MAU-VP`, ['MAU-KH01', 'Công ty CP Đầu tư Mẫu An Phú'], ['MAU-VP', 'Văn phòng An Phú tầng 5'], 1250000000,
    [['Tạm ứng', 40, ngayLech(-10)], ['Hoàn thiện', 50, `${sau}-02-18`], ['Bảo hành', 10, `${sau}-08-18`]]);
  await setDoc(doc(db, 'financeTransactions', 'tc_vp1'), {
    soPhieu: 'PT-TC-VP1', ngay: ngayLech(-8), loai: 'thu', taiKhoan: 'TCB', doiTac: 'Công ty CP Đầu tư Mẫu An Phú', khachCode: 'MAU-KH01', nccCode: '', chungTu: 'BC-1208', soHoaDon: '0000317',
    noiDungCK: '', maGiaoDich: '', cachNhap: 'thu_cong', tongPhieu: 500000000, khoanMuc: 'DTTN', projectCode: 'MAU-VP', projectName: 'Văn phòng An Phú tầng 5',
    soTien: 500000000, dienGiai: 'Tạm ứng 40% hợp đồng văn phòng An Phú', hopDongId: 'tc_hdk_vp', soHopDong: `04/${nam}/HĐKT/DRACO-MAU-VP`, createdAt: luc, createdByName: 'Đỗ Thị Kế Toán',
  });

  /* ── Dự trù theo khoản mục (khoản không có hợp đồng) ── */
  const duTru: Record<string, Record<string, number>> = { '1.8': {}, '2.2.1': {}, '2.4': {}, '2.1.2': {}, '1.4': {}, '2.6.1': {} };
  const datThang = (y: number, t: number) => {
    const k = (w: number) => `${y}-${p2(t)}-W${w}`;
    duTru['1.8'][k(4)] = 168000000; duTru['2.2.1'][k(4)] = 164000000; duTru['2.4'][k(4)] = 46000000;
    duTru['2.1.2'][k(1)] = 32000000; duTru['1.4'][k(2)] = 16500000; duTru['2.6.1'][k(2)] = 14000000;
  };
  const tNay = new Date().getMonth() + 1;
  const namNay: typeof duTru = JSON.parse(JSON.stringify(duTru));
  datThang(nam, tNay);
  Object.keys(duTru).forEach(d => { namNay[d] = { ...duTru[d] }; duTru[d] = {}; });
  for (let t = 1; t <= 12; t++) datThang(sau, t);
  // Ngày gõ dự trù: đầu tháng này (giao dịch tháng này đã ghi sẽ thay / trừ dự trù như macro)
  const ngayGo = `${nam}-${p2(tNay)}-01`;
  const lucCua = (m: typeof duTru) => Object.fromEntries(Object.entries(m).map(([d, o]) => [d, Object.fromEntries(Object.keys(o).map(k => [k, ngayGo]))]));
  await setDoc(doc(db, 'configs', 'duTruDongTien'), { nam: { [nam]: namNay, [sau]: duTru }, luc: { [nam]: lucCua(namNay), [sau]: lucCua(duTru) } });
  return true;
}

/** Xoá phần dữ liệu mẫu riêng của tài chính (khoản vay, dự trù, hợp đồng / phiếu mẫu tc_*) */
export async function xoaMauTaiChinh() {
  for (const id of ['khoanVay', 'duTruDongTien']) await deleteDoc(doc(db, 'configs', id)).catch(() => {});
  for (const c of ['contracts', 'financeTransactions']) {
    const ds = await getDocs(collection(db, c));
    for (const d of ds.docs) if (d.id.startsWith('tc_')) await deleteDoc(d.ref).catch(() => {});
  }
}
