/**
 * XUẤT EXCEL TỔNG HỢP — Quản lý chuỗi cung ứng và Quản lý tài chính.
 *
 * Đọc thẳng các collection gốc (không qua màn hình) để một file Excel có đủ mọi khâu,
 * cùng bộ lọc kỳ (từ ngày – đến ngày) và dự án. Hợp đồng, công nợ và tồn kho là
 * số liệu "tính đến ngày xuất" nên chỉ lọc theo dự án, không lọc theo kỳ.
 */
import { ngaySomNhat, ngayVN } from './ngayCanGiao';
import { collection, getDocs } from 'firebase/firestore';
import { haiCotThuongHieu } from './thuongHieu';
import * as XLSX from 'xlsx';
import { db } from './firebase';

import {
  MAU_KQKD, TAI_KHOAN_TIEN, laTrungTam, maChuan, tenThang, thangCua, timKhoanMuc,
} from './financeCodes';
import { tienChuaThue, tongHop } from './kqkd';
import {
  NHAN_TRANG_THAI_HD, daThanhToan, dotKeTiep, ganGiaoDich, giaTriHienHanh, hopDongCuaPO, laHDXuong, ngayCua, soNgayConLai,
  tienDoDot, type HopDong,
} from './hopDong';

export type PhanHeXuat = 'cung_ung' | 'tai_chinh';

export const SHEET_XUAT: Record<PhanHeXuat, Array<{ k: string; ten: string; moTa: string }>> = {
  cung_ung: [
    { k: 'tong_quan', ten: 'Tổng quan', moTa: 'Số phiếu, giá trị và việc đang chờ ở từng khâu' },
    { k: 'dncc', ten: 'Đề nghị cung cấp', moTa: 'Từng vật tư: nhu cầu, cấp từ kho, phải mua' },
    { k: 'dnmh', ten: 'Đề nghị mua hàng', moTa: 'Từng vật tư: NCC chọn, đơn giá, thành tiền, PO' },
    { k: 'rfq', ten: 'Yêu cầu báo giá', moTa: 'NCC được gửi, hạn báo giá' },
    { k: 'po', ten: 'Đơn đặt hàng NCC', moTa: 'Giá trị, đã đề nghị, đã thanh toán, còn phải trả' },
    { k: 'nhan_hang', ten: 'Giao nhận hàng', moTa: 'Từng vật tư đã nhận theo PO' },
    { k: 'dntt', ten: 'Đề nghị thanh toán', moTa: 'Trạng thái duyệt, ngày chi, hợp đồng' },
    { k: 'hd_ncc', ten: 'Hợp đồng NCC', moTa: 'Giá trị, đã chi, đợt kế tiếp' },
    { k: 'cong_no_ncc', ten: 'Công nợ NCC', moTa: 'Từng đợt phải trả theo hợp đồng, quá hạn' },
    { k: 'ton_kho', ten: 'Tồn kho', moTa: 'Mã đang có tồn hoặc có mức tối thiểu' },
    { k: 'xuat_nhap', ten: 'Nhập xuất kho', moTa: 'Sổ cái kho trong kỳ' },
    { k: 'ncc', ten: 'Danh mục NCC', moTa: 'Mã, viết tắt CK, tài khoản nhận tiền' },
  ],
  tai_chinh: [
    { k: 'tong_quan', ten: 'Tổng quan', moTa: 'Thu, chi, lợi nhuận, công nợ, số dư theo tài khoản' },
    { k: 'so_thu_chi', ten: 'Sổ thu chi', moTa: 'Cùng khuôn sheet TRANSACTION' },
    { k: 'kqkd', ten: 'KQKD theo tháng', moTa: 'Cây chỉ tiêu A–D theo mã DT/CP' },
    { k: 'du_an', ten: 'Kết quả theo dự án', moTa: 'Giá trị HĐ, doanh thu, chi phí, lợi nhuận gộp' },
    { k: 'tai_khoan', ten: 'Lưu chuyển theo TK', moTa: 'Thu, chi, thuần từng tài khoản theo tháng' },
    { k: 'ngan_sach', ten: 'Ngân sách và thực chi', moTa: 'Theo dự án và mã chi phí' },
    { k: 'dntt', ten: 'Đề nghị thanh toán', moTa: 'Trạng thái duyệt, ngày chi' },
    { k: 'hd_kh', ten: 'Hợp đồng khách hàng', moTa: 'Giá trị, đã thu, còn phải thu' },
    { k: 'cong_no_kh', ten: 'Công nợ phải thu', moTa: 'Từng đợt theo hợp đồng khách, quá hạn' },
    { k: 'hd_ncc', ten: 'Hợp đồng NCC', moTa: 'Giá trị, đã chi, còn phải trả' },
    { k: 'cong_no_ncc', ten: 'Công nợ phải trả', moTa: 'Từng đợt theo hợp đồng NCC, quá hạn' },
  ],
};

const COLLECTIONS: Record<PhanHeXuat, string[]> = {
  cung_ung: ['supplyRequests', 'purchaseRequests', 'rfqRequests', 'purchaseOrders', 'goodsReceipts', 'paymentRequests',
    'contracts', 'financeTransactions', 'materials', 'stockTransactions', 'suppliers', 'projectConfigs'],
  tai_chinh: ['financeTransactions', 'budgets', 'paymentRequests', 'contracts', 'projectConfigs'],
};

export type DuLieuXuat = Record<string, any[]>;

export async function taiDuLieuXuat(phanHe: PhanHeXuat): Promise<DuLieuXuat> {
  const kq: DuLieuXuat = {};
  await Promise.all(COLLECTIONS[phanHe].map(async c => {
    try {
      const s = await getDocs(collection(db, c));
      kq[c] = s.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
    } catch (e) {
      console.warn(`[Xuất tổng hợp] không đọc được ${c}:`, e);
      kq[c] = [];
    }
  }));
  return kq;
}

export interface TuyChonXuat { tuNgay: string; denNgay: string; projectCode: string }

export interface SheetXuat {
  k: string;
  ten: string;
  tieuDe: string;
  cot: string[];
  dong: any[][];
  /** Chỉ số các cột tiền / số lượng để định dạng #,##0 */
  cotSo: number[];
  rong?: number[];
}

/* ------------------------------------------------------------------ */
const NHAN_DNCC: Record<string, string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Bị từ chối' };
const NHAN_DNMH: Record<string, string> = { pending: 'Chờ báo giá', approved: 'ĐNMH đã duyệt', rejected: 'Bị từ chối', ordered: 'Đã đặt hàng', received: 'Đã về kho' };
const NHAN_PO: Record<string, string> = { issued: 'Đã phát hành', sent: 'Đã gửi NCC', confirmed: 'NCC đã xác nhận', received: 'Đã nhận hàng' };
const NHAN_DNTT: Record<string, string> = { draft: 'Chờ kiểm soát ngân sách', ns_ok: 'Chờ CEO duyệt', ceo_ok: 'Chờ lên kế hoạch', scheduled: 'Đã lên kế hoạch', paid: 'Đã thanh toán', rejected: 'Bị từ chối' };
const NHAN_LOAI_TT: Record<string, string> = { tam_ung: 'Tạm ứng', con_lai: 'Thanh toán còn lại', toan_bo: 'Thanh toán toàn bộ' };
const NHAN_KHO: Record<string, string> = { IMPORT: 'Nhập kho', EXPORT: 'Xuất kho', STOCK_TAKE: 'Kiểm kê', RETURN: 'Trả lại' };

const so = (v: any) => Number(v) || 0;
const nhan = (m: Record<string, string>, v: any) => m[v] || v || '';

export function taoBaoCao(phanHe: PhanHeXuat, d: DuLieuXuat, tc: TuyChonXuat, chon?: string[]): SheetXuat[] {
  const trongKy = (v: any) => {
    const n = ngayCua(v);
    if (!n) return !tc.tuNgay && !tc.denNgay;
    return (!tc.tuNgay || n >= tc.tuNgay) && (!tc.denNgay || n <= tc.denNgay);
  };
  const theoDA = (x: any) => !tc.projectCode || x.projectCode === tc.projectCode;
  const loc = (c: string, truongNgay = 'createdAt') => (d[c] || []).filter(x => theoDA(x) && trongKy(x[truongNgay]))
    .sort((a, b) => ngayCua(a[truongNgay]).localeCompare(ngayCua(b[truongNgay])));
  // Xuất của chuỗi cung ứng (phòng mua hàng) không gồm hợp đồng / phiếu / đơn gia công ngoài do xưởng quản lý
  const laCU = phanHe === 'cung_ung';
  const poGcn = new Set<string>((d.purchaseOrders || []).filter((x: any) => x.phamVi === 'xuong_gcn').map((x: any) => x.id));
  const hopDongs = ((d.contracts || []) as HopDong[]).filter(h => !laCU || !laHDXuong(h, poGcn));
  const gdTatCa = (d.financeTransactions || []);
  const gdKy = gdTatCa.filter(g => theoDA(g) && trongKy(g.ngay)).sort((a, b) => (a.ngay || '').localeCompare(b.ngay || ''));
  const theoHD = ganGiaoDich(hopDongs, gdTatCa);
  const tenDA = (c: string) => (d.projectConfigs || []).find(p => p.projectCode === c)?.projectName || '';
  const can = (k: string) => !chon || chon.includes(k);
  const out: SheetXuat[] = [];
  const them = (s: SheetXuat) => { if (can(s.k)) out.push(s); };

  /* ---------- dùng chung ---------- */
  const hdCua = (loai: 'khach' | 'ncc') => hopDongs.filter(h => h.loai === loai && h.trangThai !== 'huy' && (!tc.projectCode || h.projectCode === tc.projectCode || (loai === 'ncc' && h.phamVi === 'nguyen_tac')));
  const dongHD = (loai: 'khach' | 'ncc') => hdCua(loai).map(h => {
    const da = daThanhToan(h, theoHD.get(h.id) || []);
    const gt = giaTriHienHanh(h);
    const dots = tienDoDot(h, da);
    const kt = dotKeTiep(dots);
    return [h.soHD, h.tenHD || '', h.doiTacCode, h.doiTacTen, loai === 'ncc' ? (h.phamVi === 'nguyen_tac' ? 'Nguyên tắc' : 'Theo dự án') : '',
      h.projectCode || '', h.ngayKy || '', h.ngayHetHan || '', h.giaTri, gt - h.giaTri, gt, da, gt - da,
      kt?.ten || (dots.length ? 'Đã thanh toán đủ' : ''), kt?.han || '', dots.filter(x => x.quaHan).reduce((a, x) => a + x.conLai, 0),
      NHAN_TRANG_THAI_HD[h.trangThai]?.chu || h.trangThai, (h.tep || []).length];
  });
  const cotHD = (loai: 'khach' | 'ncc') => ['Số hợp đồng', 'Tên hợp đồng', loai === 'khach' ? 'Mã KH' : 'Mã NCC', loai === 'khach' ? 'Khách hàng' : 'Nhà cung cấp',
    'Phạm vi', 'Dự án', 'Ngày ký', 'Hết hạn', 'Giá trị gốc', 'Phụ lục', 'Giá trị hiện hành', loai === 'khach' ? 'Đã thu' : 'Đã chi',
    loai === 'khach' ? 'Còn phải thu' : 'Còn phải trả', 'Đợt kế tiếp', 'Hạn đợt kế tiếp', 'Tiền quá hạn', 'Trạng thái', 'Số tệp'];
  const dongCongNo = (loai: 'khach' | 'ncc') => hdCua(loai).filter(h => h.trangThai === 'hieu_luc' || h.trangThai === 'thanh_ly').flatMap(h => {
    const dots = tienDoDot(h, daThanhToan(h, theoHD.get(h.id) || []));
    return dots.map(x => [h.soHD, h.doiTacTen, h.projectCode || 'Nguyên tắc', x.ten, x.dieuKien, x.han || '', x.soTien, x.daTT, x.conLai,
      x.conLai <= 0 ? 'Đã đủ' : x.quaHan ? `Quá hạn ${-soNgayConLai(x.han)} ngày` : x.sapDen ? `Đến hạn sau ${soNgayConLai(x.han)} ngày` : x.daTT > 0 ? 'Một phần' : 'Chưa đến hạn']);
  });
  const cotCongNo = (loai: 'khach' | 'ncc') => ['Số hợp đồng', loai === 'khach' ? 'Khách hàng' : 'Nhà cung cấp', 'Dự án', 'Đợt', 'Điều kiện', 'Hạn',
    loai === 'khach' ? 'Phải thu' : 'Phải trả', loai === 'khach' ? 'Đã thu' : 'Đã trả', 'Còn lại', 'Tình trạng'];
  const dongDNTT = () => loc('paymentRequests').map(p => [p.soPhieu, ngayCua(p.createdAt), p.projectCode, p.supplierCode, p.supplierName, p.soPO,
    nhan(NHAN_LOAI_TT, p.loaiTT), so(p.soTien), so(p.tongPO), nhan(NHAN_DNTT, p.status), p.ngayKeHoach || '', p.ngayThanhToan || '', p.hinhThuc || '',
    p.khoanMuc || '', p.soHopDong || '', p.createdByName || '']);
  const cotDNTT = ['Số phiếu', 'Ngày lập', 'Dự án', 'Mã NCC', 'Nhà cung cấp', 'Số PO', 'Loại thanh toán', 'Số tiền', 'Giá trị PO', 'Trạng thái',
    'Ngày kế hoạch chi', 'Ngày thanh toán', 'Hình thức', 'Mã CP', 'Hợp đồng', 'Người lập'];

  if (phanHe === 'cung_ung') {
    const dncc = loc('supplyRequests');
    const dnmh = loc('purchaseRequests').filter((x: any) => x.phamVi !== 'xuong_gcn');
    const rfq = loc('rfqRequests');
    const po = loc('purchaseOrders').filter((x: any) => x.phamVi !== 'xuong_gcn');
    const gr = loc('goodsReceipts');
    const dntt = loc('paymentRequests');
    const daTTPO = (id: string) => (d.paymentRequests || []).filter(p => p.poId === id && p.status === 'paid').reduce((a, p) => a + so(p.soTien), 0);
    const daDNPO = (id: string) => (d.paymentRequests || []).filter(p => p.poId === id && p.status !== 'rejected').reduce((a, p) => a + so(p.soTien), 0);
    // Danh mục có hàng nghìn mã: chỉ lấy mã đang có tồn hoặc có đặt mức tối thiểu
    const vt = (d.materials || []).filter(m => m.status !== 'inactive' && (so(m.currentStock) !== 0 || so(m.minStock) > 0));

    const hdNCC = dongHD('ncc');
    const cn = dongCongNo('ncc');
    them({
      k: 'tong_quan', ten: 'Tổng quan', tieuDe: 'TỔNG QUAN CHUỖI CUNG ỨNG', cot: ['Khâu', 'Chỉ tiêu', 'Giá trị', 'Ghi chú'], cotSo: [2], rong: [24, 40, 18, 46],
      dong: [
        ['Đề nghị cung cấp', 'Số phiếu', dncc.length, `${dncc.filter(x => x.status === 'pending').length} chờ GĐ sản xuất duyệt`],
        ['Đề nghị cung cấp', 'Số dòng vật tư', dncc.reduce((a, x) => a + (x.items || []).length, 0), ''],
        ['Đề nghị mua hàng', 'Số phiếu', dnmh.length, `${dnmh.filter(x => x.status === 'pending').length} chờ báo giá · ${dnmh.filter(x => x.status === 'approved').length} đã duyệt chưa đặt`],
        ['Yêu cầu báo giá', 'Số phiếu', rfq.length, ''],
        ['Đơn đặt hàng NCC', 'Số PO', po.length, `${po.filter(x => x.status !== 'received').length} PO chưa nhận đủ hàng`],
        ['Đơn đặt hàng NCC', 'Tổng giá trị PO', po.reduce((a, x) => a + so(x.tongTien), 0), 'đồng'],
        ['Đơn đặt hàng NCC', 'Đã thanh toán cho PO', po.reduce((a, x) => a + daTTPO(x.id), 0), 'đồng'],
        ['Giao nhận hàng', 'Số phiếu nhận', gr.length, ''],
        ['Đề nghị thanh toán', 'Số phiếu', dntt.length, `${dntt.filter(x => ['draft', 'ns_ok', 'ceo_ok', 'scheduled'].includes(x.status)).length} đang chờ duyệt / chi`],
        ['Đề nghị thanh toán', 'Đã thanh toán', dntt.filter(x => x.status === 'paid').reduce((a, x) => a + so(x.soTien), 0), 'đồng'],
        ['Hợp đồng NCC', 'Số hợp đồng còn hiệu lực', hdCua('ncc').filter(h => h.trangThai === 'hieu_luc').length, ''],
        ['Hợp đồng NCC', 'Còn phải trả theo hợp đồng', hdNCC.reduce((a, r) => a + Math.max(0, so(r[12])), 0), 'đồng'],
        ['Hợp đồng NCC', 'Đợt quá hạn chưa trả', cn.filter(r => String(r[9]).startsWith('Quá hạn')).length, ''],
        ['Kho', 'Mã vật tư có tồn', vt.filter(m => so(m.currentStock) > 0).length, ''],
        ['Kho', 'Mã dưới mức tối thiểu', vt.filter(m => so(m.minStock) > 0 && so(m.currentStock) <= so(m.minStock)).length, 'cần đề nghị mua bổ sung'],
      ],
    });
    them({
      k: 'dncc', ten: 'Đề nghị cung cấp', tieuDe: 'ĐỀ NGHỊ CUNG CẤP VẬT TƯ', cotSo: [11, 12, 13, 14],
      cot: ['Số phiếu', 'Ngày', 'Dự án', 'Trạng thái', 'Ngày cần giao', 'Người lập', 'Mã VT', 'Tên vật tư', 'Mã thương hiệu', 'Tên thương hiệu', 'ĐVT', 'Nhu cầu', 'Tồn kho', 'Cấp từ kho', 'Phải mua'],
      dong: dncc.flatMap(x => (x.items || [{}]).map((i: any) => [x.soPhieu, ngayCua(x.createdAt), x.projectCode, nhan(NHAN_DNCC, x.status), ngayVN(i.ngayCanGiao || x.ngayCanGiao), x.createdByName || '',
        i.materialCode || '', i.materialName || '', haiCotThuongHieu(i).ma, haiCotThuongHieu(i).ten, i.unit || '', so(i.nhuCau ?? i.quantity), so(i.tonKho), so(i.capTuKho), so(i.phaiMua)])),
    });
    them({
      k: 'dnmh', ten: 'Đề nghị mua hàng', tieuDe: 'ĐỀ NGHỊ MUA HÀNG', cotSo: [10, 11, 13, 14],
      cot: ['Số phiếu', 'Ngày', 'Dự án', 'Trạng thái', 'Ngày cần giao', 'Mã VT', 'Tên vật tư', 'Mã thương hiệu', 'Tên thương hiệu', 'ĐVT', 'Số lượng', 'Đã nhận', 'NCC chọn', 'Đơn giá', 'Thành tiền', 'Số PO', 'Người duyệt'],
      dong: dnmh.flatMap(x => (x.items || [{}]).map((i: any) => [x.soPhieu, ngayCua(x.createdAt), x.projectCode, nhan(NHAN_DNMH, x.status), ngayVN(i.ngayCanGiao || x.ngayCanGiao), i.materialCode || '', i.materialName || '',
        haiCotThuongHieu(i).ma, haiCotThuongHieu(i).ten, i.unit || '', so(i.quantity), so(i.daNhan), i.chonNCC || '', so(i.donGia), so(i.quantity) * so(i.donGia), x.soDonHang || '', x.duyetBoi || ''])),
    });
    them({
      k: 'rfq', ten: 'Yêu cầu báo giá', tieuDe: 'YÊU CẦU BÁO GIÁ', cotSo: [5, 7],
      cot: ['Số phiếu', 'Ngày', 'Dự án', 'Hạn báo giá', 'Trạng thái', 'Số NCC', 'Nhà cung cấp được gửi', 'Số mã vật tư', 'Người lập'],
      dong: rfq.map(x => [x.soPhieu, ngayCua(x.createdAt), x.projectCode, x.hanBaoGia || '', x.status || '', (x.suppliers || []).length,
        (x.suppliers || []).map((n: any) => n.supplierName || n.supplierCode).join(', '), (x.items || []).length, x.createdByName || '']),
    });
    them({
      k: 'po', ten: 'Đơn đặt hàng NCC', tieuDe: 'ĐƠN ĐẶT HÀNG NHÀ CUNG CẤP', cotSo: [10, 11, 12, 13],
      cot: ['Số PO', 'Ngày', 'Dự án', 'Mã NCC', 'Nhà cung cấp', 'Trạng thái', 'Ngày cần giao', 'Giao dự kiến', 'Ngày nhận', 'Hợp đồng', 'Giá trị PO', 'Đã đề nghị TT', 'Đã thanh toán', 'Còn phải trả', 'Nguồn ĐNMH'],
      dong: po.map(x => {
        const hd = hopDongCuaPO(hopDongs.filter(h => h.loai === 'ncc'), { ...x, ngay: ngayCua(x.createdAt) });
        const tt = daTTPO(x.id);
        return [x.soPO, ngayCua(x.createdAt), x.projectCode, x.supplierCode, x.supplierName, nhan(NHAN_PO, x.status), ngayVN(x.ngayCanGiao || ngaySomNhat((x.items || []).map((i: any) => i.ngayCanGiao))), x.ngayGiaoDuKien || '', x.ngayNhan || '',
          hd?.soHD || '', so(x.tongTien), daDNPO(x.id), tt, so(x.tongTien) - tt, x.nguonDNMH || ''];
      }),
    });
    them({
      k: 'nhan_hang', ten: 'Giao nhận hàng', tieuDe: 'GIAO NHẬN HÀNG HOÁ', cotSo: [7],
      cot: ['Số phiếu', 'Ngày nhận', 'Dự án', 'Số PO', 'Mã VT', 'Tên vật tư', 'ĐVT', 'Số lượng', 'Mã NCC', 'Người nhận', 'Trạng thái'],
      dong: gr.flatMap(x => (x.items || [{}]).map((i: any) => [x.soPhieu, ngayCua(x.createdAt), x.projectCode, x.donHang || x.soPO || '', i.materialCode || '', i.materialName || '',
        i.unit || '', so(i.quantity), i.supplierCode || '', x.createdByName || '', x.status === 'completed' ? 'Đã nhận đủ' : 'Đang nhận'])),
    });
    them({ k: 'dntt', ten: 'Đề nghị thanh toán', tieuDe: 'ĐỀ NGHỊ THANH TOÁN NHÀ CUNG CẤP', cot: cotDNTT, dong: dongDNTT(), cotSo: [7, 8] });
    them({ k: 'hd_ncc', ten: 'Hợp đồng NCC', tieuDe: 'HỢP ĐỒNG NHÀ CUNG CẤP (tính đến ngày xuất)', cot: cotHD('ncc'), dong: hdNCC, cotSo: [8, 9, 10, 11, 12, 15, 17] });
    them({ k: 'cong_no_ncc', ten: 'Công nợ NCC', tieuDe: 'CÔNG NỢ PHẢI TRẢ THEO ĐỢT HỢP ĐỒNG NCC (tính đến ngày xuất)', cot: cotCongNo('ncc'), dong: cn, cotSo: [6, 7, 8] });
    them({
      k: 'ton_kho', ten: 'Tồn kho', tieuDe: 'TỒN KHO (tính đến ngày xuất)', cotSo: [6, 7],
      cot: ['Mã VT', 'Tên vật tư', 'Nhóm', 'Quy cách', 'ĐVT', 'Kho', 'Tồn hiện tại', 'Tối thiểu', 'Dưới mức', 'Tên thương hiệu', 'Mã thương hiệu'],
      dong: [...vt].sort((a, b) => String(a.code).localeCompare(String(b.code))).map(m => [m.code, m.name, m.category || m.tenLoai || '', m.quyCach || '', m.unit || '', m.loaiKho || '',
        so(m.currentStock), so(m.minStock), so(m.minStock) > 0 && so(m.currentStock) <= so(m.minStock) ? 'Dưới mức' : '', m.brand || '', m.maThuongHieu || '']),
    });
    them({
      k: 'xuat_nhap', ten: 'Nhập xuất kho', tieuDe: 'SỔ NHẬP XUẤT KHO', cotSo: [6, 7, 8],
      cot: ['Thời gian', 'Loại', 'Mã phiếu', 'Mã VT', 'Tên vật tư', 'ĐVT', 'Số lượng', 'Tồn trước', 'Tồn sau', 'Dự án', 'Người nhận / NCC', 'Người thực hiện', 'Ghi chú'],
      dong: loc('stockTransactions').map(x => [String(x.createdAt?.toDate ? x.createdAt.toDate().toISOString() : x.createdAt || '').replace('T', ' ').slice(0, 16),
        nhan(NHAN_KHO, x.type), x.ticketCode || '', x.materialCode || '', x.materialName || '', x.unit || '', so(x.quantity), so(x.stockBefore), so(x.stockAfter),
        x.projectCode || '', x.issuedToName || x.supplierCode || '', x.createdBy || '', x.ticketNote || x.note || '']),
    });
    them({
      k: 'ncc', ten: 'Danh mục NCC', tieuDe: 'DANH MỤC NHÀ CUNG CẤP', cotSo: [],
      cot: ['Mã NCC', 'Tên', 'Nhóm hàng', 'Mã số thuế', 'Viết tắt CK', 'Số tài khoản', 'Ngân hàng', 'Người liên hệ', 'Điện thoại', 'Email', 'Địa chỉ'],
      dong: [...(d.suppliers || [])].sort((a, b) => String(a.supplierCode).localeCompare(String(b.supplierCode))).map(n => [n.supplierCode, n.name || n.supplierName || '',
        n.nhomHang || '', n.taxCode || '', n.tenVietTat || '', n.soTaiKhoan || '', n.nganHang || '', n.contactPerson || '', n.phone || '', n.email || '', n.address || '']),
    });
    return out;
  }

  /* ======================= TÀI CHÍNH ======================= */
  // KQKD theo mẫu mã số 01–50 (số chưa thuế GTGT) — cùng cách tính với màn Báo cáo tài chính
  const thangs = [...new Set(gdKy.map(g => thangCua(g.ngay)).filter(Boolean))].sort();
  const kqKy = tongHop(gdKy);
  const kqThang = new Map(thangs.map(t => [t, tongHop(gdKy.filter(g => thangCua(g.ngay) === t))]));
  const gopVon = gdKy.reduce((a, g) => { const km = timKhoanMuc(g.khoanMuc); return km?.khoi === 'gop_von' ? a + (g.loai === 'thu' ? 1 : -1) * so(g.soTien) : a; }, 0);

  const hdKH = dongHD('khach');
  const hdNCC = dongHD('ncc');
  const cnKH = dongCongNo('khach');
  const cnNCC = dongCongNo('ncc');
  const ngoaiNoiBo = (g: any) => timKhoanMuc(g.khoanMuc)?.khoi !== 'noi_bo';
  const tongThu = gdKy.filter(g => g.loai === 'thu' && ngoaiNoiBo(g)).reduce((a, g) => a + so(g.soTien), 0);
  const tongChi = gdKy.filter(g => g.loai === 'chi' && ngoaiNoiBo(g)).reduce((a, g) => a + so(g.soTien), 0);
  const maLa = gdKy.filter(g => !timKhoanMuc(g.khoanMuc));

  them({
    k: 'tong_quan', ten: 'Tổng quan', tieuDe: 'TỔNG QUAN TÀI CHÍNH', cot: ['Nhóm', 'Chỉ tiêu', 'Giá trị', 'Ghi chú'], cotSo: [2], rong: [22, 42, 18, 46],
    dong: [
      ['Thu chi trong kỳ', 'Số phiếu', gdKy.length, ''],
      ['Thu chi trong kỳ', 'Tiền thu vào (không gồm nội bộ)', tongThu, 'đồng'],
      ['Thu chi trong kỳ', 'Tiền chi ra (không gồm nội bộ)', tongChi, 'đồng'],
      ['KQKD', '10 · Doanh thu thuần', kqKy.ms['10'], 'đồng, chưa thuế GTGT'],
      ['KQKD', '20 · Lợi nhuận gộp', kqKy.ms['20'], 'đồng'],
      ['KQKD', '50 · Lợi nhuận kế toán trước thuế', kqKy.ms['50'], 'đồng · thuế TNDN xem Báo cáo tài chính'],
      ['Vốn', 'Góp vốn thuần (ngoài KQKD)', gopVon, 'đồng'],
      ...TAI_KHOAN_TIEN.map(t => {
        const cua = gdKy.filter(g => g.taiKhoan === t.code);
        return ['Tài khoản', `Phát sinh thuần ${t.code} · ${t.name}`, cua.reduce((a, g) => a + (g.loai === 'thu' ? 1 : -1) * so(g.soTien), 0), `${cua.length} phiếu`];
      }),
      ['Công nợ', 'Còn phải thu theo hợp đồng khách', hdKH.reduce((a, r) => a + Math.max(0, so(r[12])), 0), `${cnKH.filter(r => String(r[9]).startsWith('Quá hạn')).length} đợt quá hạn`],
      ['Công nợ', 'Còn phải trả theo hợp đồng NCC', hdNCC.reduce((a, r) => a + Math.max(0, so(r[12])), 0), `${cnNCC.filter(r => String(r[9]).startsWith('Quá hạn')).length} đợt quá hạn`],
      ['Đề nghị thanh toán', 'Đang chờ duyệt / chi', loc('paymentRequests').filter(p => ['draft', 'ns_ok', 'ceo_ok', 'scheduled'].includes(p.status)).reduce((a, p) => a + so(p.soTien), 0), 'đồng'],
      ...(maLa.length ? [['Cảnh báo', 'Phiếu mang mã không có trong cây KQKD', maLa.length, [...new Set(maLa.map(g => g.khoanMuc || '(trống)'))].join(', ')]] : []),
    ],
  });

  them({
    k: 'so_thu_chi', ten: 'Sổ thu chi', tieuDe: 'SỔ THU CHI (khuôn sheet TRANSACTION)', cotSo: [9, 10],
    cot: ['Ngày CT', 'Tháng', 'Số phiếu', 'Số HĐ / chứng từ', 'Mã DT/CP', 'Tên mã', 'Dự án', 'Diễn giải', 'Đối tác', 'Thu', 'Chi', 'MTK', 'Hợp đồng', 'Nội dung giao dịch ngân hàng', 'Người lập'],
    rong: [11, 9, 14, 14, 10, 28, 12, 44, 26, 15, 15, 7, 24, 44, 18],
    dong: gdKy.map(g => {
      const km = timKhoanMuc(g.khoanMuc);
      const t = thangCua(g.ngay);
      return [g.ngay, t ? `Tháng ${Number(t.slice(5))}` : '', g.soPhieu || '', g.chungTu || '', km?.code || g.khoanMuc || '', km?.name || '', g.projectCode || '', g.dienGiai || '',
        g.doiTac || '', g.loai === 'thu' ? so(g.soTien) : '', g.loai === 'chi' ? so(g.soTien) : '', g.taiKhoan || '', g.soHopDong || '', g.noiDungCK || '', g.createdByName || ''];
    }),
  });

  const dongKQKD: any[][] = [];
  MAU_KQKD.filter(c => !['51', '60'].includes(c.maSo)).forEach(c => {
    dongKQKD.push([c.maSo, `${c.ten}${c.congThuc ? ` (${c.congThuc})` : ''}`, '', ...thangs.map(t => kqThang.get(t)!.ms[c.maSo] || 0), kqKy.ms[c.maSo] || 0]);
    (c.dong || []).forEach(d => dongKQKD.push([d.id, `    – ${d.ten}`, [...new Set(gdKy.map(g => timKhoanMuc(g.khoanMuc)).filter(k => k?.dong === d.id).map(k => k!.code))].join(', '),
      ...thangs.map(t => kqThang.get(t)!.dong[d.id] || 0), kqKy.dong[d.id] || 0]));
  });
  them({
    k: 'kqkd', ten: 'KQKD theo tháng', tieuDe: 'BÁO CÁO KẾT QUẢ HOẠT ĐỘNG SẢN XUẤT KINH DOANH',
    cot: ['Mã số', 'Chỉ tiêu', 'Mã DT/CP', ...thangs.map(tenThang), 'Cộng kỳ'], dong: dongKQKD,
    cotSo: [...thangs.map((_, i) => 3 + i), 3 + thangs.length], rong: [8, 48, 10, ...thangs.map(() => 15), 17],
  });

  const daMap = new Map<string, { dt: number; nvl: number; khac: number }>();
  gdKy.forEach(g => {
    const km = timKhoanMuc(g.khoanMuc);
    if (!km || !km.maSo) return;
    const c = g.projectCode || '(chưa gán)';
    const x = daMap.get(c) || { dt: 0, nvl: 0, khac: 0 };
    const v = (g.loai === km.loai ? 1 : -1) * tienChuaThue(g);
    if (km.khoi === 'doanh_thu') x.dt += v; else if (km.maSo === '02') x.dt -= v; else if (km.code === 'CPNVLNC') x.nvl += v; else x.khac += v;
    daMap.set(c, x);
  });
  (d.projectConfigs || []).filter(theoDA).forEach(p => { if (!daMap.has(p.projectCode)) daMap.set(p.projectCode, { dt: 0, nvl: 0, khac: 0 }); });
  them({
    k: 'du_an', ten: 'Kết quả theo dự án', tieuDe: 'KẾT QUẢ THEO DỰ ÁN', cotSo: [2, 3, 4, 5, 6, 7, 8],
    cot: ['Mã', 'Tên', 'Giá trị HĐ', 'Doanh thu đã thu', 'Còn phải thu', 'CP NVL trực tiếp', 'CP khác của dự án', 'Lợi nhuận gộp', 'Tỷ suất (%)', 'Loại'],
    dong: [...daMap.entries()].sort((a, b) => Number(laTrungTam(a[0])) - Number(laTrungTam(b[0])) || a[0].localeCompare(b[0])).map(([c, x]) => {
      const gtHD = so((d.projectConfigs || []).find(p => p.projectCode === c)?.giaTriHopDong);
      const ln = x.dt - x.nvl - x.khac;
      return [c, tenDA(c) || ({ XUONG: 'Xưởng sản xuất', VP: 'Văn phòng', CTY: 'Công ty (chung)' } as Record<string, string>)[c] || '', gtHD, x.dt, gtHD ? Math.max(0, gtHD - x.dt) : '',
        x.nvl, x.khac, ln, x.dt ? Math.round(ln / x.dt * 1000) / 10 : '', laTrungTam(c) ? 'Trung tâm chi phí' : 'Dự án'];
    }),
  });

  const tkThang = new Map<string, Record<string, number>>();
  gdKy.forEach(g => {
    const t = thangCua(g.ngay); if (!t || g.taiKhoan === 'BT') return;
    const r = tkThang.get(t) || {};
    const v = (g.loai === 'thu' ? 1 : -1) * so(g.soTien);
    r[g.taiKhoan || '?'] = (r[g.taiKhoan || '?'] || 0) + v;
    if (ngoaiNoiBo(g)) { if (g.loai === 'thu') r._thu = (r._thu || 0) + so(g.soTien); else r._chi = (r._chi || 0) + so(g.soTien); }
    tkThang.set(t, r);
  });
  let luyKe = 0;
  them({
    k: 'tai_khoan', ten: 'Lưu chuyển theo TK', tieuDe: 'LƯU CHUYỂN TIỀN THEO TÀI KHOẢN', cotSo: [1, 2, 3, ...TAI_KHOAN_TIEN.map((_, i) => 4 + i), 4 + TAI_KHOAN_TIEN.length, 5 + TAI_KHOAN_TIEN.length],
    cot: ['Tháng', 'Thu vào', 'Chi ra', 'Thuần', ...TAI_KHOAN_TIEN.map(t => `Thuần ${t.code}`), 'Chưa gắn TK', 'Luỹ kế'],
    dong: [...tkThang.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([t, r]) => {
      const thuan = (r._thu || 0) - (r._chi || 0);
      luyKe += thuan;
      return [tenThang(t), r._thu || 0, r._chi || 0, thuan, ...TAI_KHOAN_TIEN.map(k => r[k.code] || 0), r['?'] || 0, luyKe];
    }),
  });

  const thucChi = new Map<string, number>();
  gdKy.filter(g => g.loai === 'chi').forEach(g => {
    const k = `${g.projectCode}|${maChuan(g.khoanMuc)}`;
    thucChi.set(k, (thucChi.get(k) || 0) + so(g.soTien));
  });
  them({
    k: 'ngan_sach', ten: 'Ngân sách và thực chi', tieuDe: 'NGÂN SÁCH VÀ THỰC CHI THEO DỰ ÁN', cotSo: [3, 4, 5, 6],
    cot: ['Dự án', 'Mã CP', 'Tên mã', 'Ngân sách', 'Thực chi', 'Còn lại', '% sử dụng', 'Doanh thu kế hoạch'],
    dong: (d.budgets || []).filter(theoDA).flatMap(b => {
      const gop = new Map<string, number>();
      (b.dong || []).forEach((x: any) => { const c = maChuan(x.khoanMuc); gop.set(c, (gop.get(c) || 0) + so(x.soTien)); });
      return [...gop.entries()].map(([c, ns]) => {
        const tc2 = thucChi.get(`${b.projectCode}|${c}`) || 0;
        return [b.projectCode, c, timKhoanMuc(c)?.name || '', ns, tc2, ns - tc2, ns ? Math.round(tc2 / ns * 1000) / 10 : '', so(b.doanhThuKeHoach)];
      });
    }),
  });
  them({ k: 'dntt', ten: 'Đề nghị thanh toán', tieuDe: 'ĐỀ NGHỊ THANH TOÁN', cot: cotDNTT, dong: dongDNTT(), cotSo: [7, 8] });
  them({ k: 'hd_kh', ten: 'Hợp đồng khách hàng', tieuDe: 'HỢP ĐỒNG KHÁCH HÀNG (tính đến ngày xuất)', cot: cotHD('khach'), dong: hdKH, cotSo: [8, 9, 10, 11, 12, 15, 17] });
  them({ k: 'cong_no_kh', ten: 'Công nợ phải thu', tieuDe: 'CÔNG NỢ PHẢI THU THEO ĐỢT (tính đến ngày xuất)', cot: cotCongNo('khach'), dong: cnKH, cotSo: [6, 7, 8] });
  them({ k: 'hd_ncc', ten: 'Hợp đồng NCC', tieuDe: 'HỢP ĐỒNG NHÀ CUNG CẤP (tính đến ngày xuất)', cot: cotHD('ncc'), dong: hdNCC, cotSo: [8, 9, 10, 11, 12, 15, 17] });
  them({ k: 'cong_no_ncc', ten: 'Công nợ phải trả', tieuDe: 'CÔNG NỢ PHẢI TRẢ THEO ĐỢT (tính đến ngày xuất)', cot: cotCongNo('ncc'), dong: cnNCC, cotSo: [6, 7, 8] });
  return out;
}

/* ------------------------------------------------------------------ */
export function ghiFileExcel(phanHe: PhanHeXuat, sheets: SheetXuat[], tc: TuyChonXuat, nguoiLap: string): string {
  const wb = XLSX.utils.book_new();
  const ky = tc.tuNgay || tc.denNgay ? `${tc.tuNgay || '…'} đến ${tc.denNgay || '…'}` : 'Toàn bộ số liệu';
  sheets.forEach(s => {
    const dau: any[][] = [
      [s.tieuDe],
      ['CÔNG TY TNHH DRACO DESIGN & BUILD'],
      [`Kỳ: ${ky} · Phạm vi: ${tc.projectCode || 'Tất cả dự án'} · Người lập: ${nguoiLap} · Ngày xuất: ${new Date().toLocaleDateString('vi-VN')}`],
      [],
      s.cot,
    ];
    const dongTong = s.dong.length && s.cotSo.length && !['tong_quan', 'kqkd', 'tai_khoan'].includes(s.k)
      ? [['CỘNG', ...s.cot.slice(1).map((_, i) => s.cotSo.includes(i + 1) && !/%|Tồn|Đơn giá|Tối thiểu|Số NCC|Số mã/.test(s.cot[i + 1])
        ? s.dong.reduce((a, r) => a + (typeof r[i + 1] === 'number' ? r[i + 1] : 0), 0) : '')]]
      : [];
    const ws = XLSX.utils.aoa_to_sheet([...dau, ...s.dong, ...dongTong]);
    const tong = dau.length + s.dong.length + dongTong.length;
    for (let r = dau.length; r < tong; r++) {
      s.cotSo.forEach(c => {
        const o = ws[XLSX.utils.encode_cell({ r, c })];
        if (o && typeof o.v === 'number') o.z = Number.isInteger(o.v) ? '#,##0' : '#,##0.0';
      });
    }
    ws['!cols'] = (s.rong || s.cot.map((c, i) => ({ w: Math.min(48, Math.max(10, c.length + 2, ...s.dong.slice(0, 200).map(r => String(r[i] ?? '').length + 1))) }).w))
      .map(w => ({ wch: w }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: dau.length - 1, c: 0 }, e: { r: dau.length - 1 + s.dong.length, c: s.cot.length - 1 } }) };
    ws['!freeze'] = { xSplit: 0, ySplit: dau.length } as any;
    XLSX.utils.book_append_sheet(wb, ws, s.ten.slice(0, 31));
  });
  const ten = `${phanHe === 'cung_ung' ? 'Tong-hop-chuoi-cung-ung' : 'Tong-hop-tai-chinh'}${tc.projectCode ? `-${tc.projectCode}` : ''}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, ten);
  return ten;
}

