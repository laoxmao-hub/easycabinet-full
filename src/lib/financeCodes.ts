/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * HỆ THỐNG MÃ DOANH THU / CHI PHÍ — theo mẫu "Báo cáo kết quả kinh doanh" (mã số 01 → 60).
 *
 * Mỗi dòng chi tiết của mẫu (VD 11.10 "Điện, nước sản xuất") có ít nhất một mã để khai báo khi thu chi.
 * Mã cũ của app (DTTN, CPVH4, CPL1…) được giữ nguyên và gắn vào đúng dòng của mẫu, nên phiếu cũ vẫn
 * cộng đúng chỉ tiêu. Mã mới đặt theo nhóm: GTDT (giảm trừ), SX (giá vốn / SX chung), TC (tài chính),
 * BHG (bán hàng), QL (quản lý DN), TNK (thu nhập khác), CKH (chi phí khác).
 *
 * `phanBo` cho biết khoản đó hạch toán vào đâu:
 *  - du_an : bắt buộc gắn một dự án (CPNVLNC còn được gán XƯỞNG khi mua dự trữ kho)
 *  - xuong : trung tâm chi phí Xưởng
 *  - vp    : trung tâm chi phí Văn phòng
 *  - cty   : chung toàn công ty (góp vốn, lãi vay, BHXH…)
 *  - tu_do : được chọn dự án hoặc trung tâm chi phí
 */

export type LoaiPhieu = 'thu' | 'chi';
export type PhanBo = 'du_an' | 'xuong' | 'vp' | 'cty' | 'tu_do';
/** Khối lớn: vào KQKD (doanh_thu / chi_phi) hay chỉ là dòng tiền (góp vốn, nội bộ, ngoài KQKD) */
export type KhoiKQKD = 'gop_von' | 'doanh_thu' | 'chi_phi' | 'noi_bo' | 'ngoai_kqkd';
/** Mã số chỉ tiêu trên mẫu KQKD mà mã DT/CP cộng vào */
export type MaSoKQKD = '01' | '02' | '11' | '21' | '22' | '25' | '26' | '31' | '32';
/** Tính chất dùng khi xác định thuế TNDN */
export type TinhChatThue = 'luong' | 'phuc_loi' | 'quy_khcn' | 'khong_duoc_tru' | 'rd' | 'lai_vay';
/** Mã nộp thuế (ngoài KQKD) — dùng cho bảng khai thuế quý */
export type LoaiNopThue = 'tndn' | 'gtgt';

export interface KhoanMuc {
  code: string;
  name: string;
  loai: LoaiPhieu;
  /** Tên nhóm hiển thị trong ô chọn (optgroup) */
  nhom: string;
  khoi: KhoiKQKD;
  phanBo: PhanBo;
  /** Cho phép gán XƯỞNG dù phanBo = du_an (mua vật tư dự trữ) */
  choPhepXuong?: boolean;
  /** Với mã tu_do: trung tâm chi phí gợi ý khi nội dung không ghi dự án */
  ttMacDinh?: 'XUONG' | 'VP' | 'CTY';
  /** Mã số chỉ tiêu KQKD (chỉ mã doanh_thu / chi_phi) */
  maSo?: MaSoKQKD;
  /** Dòng chi tiết trong mẫu, VD '11.10' */
  dong?: string;
  tinhChat?: TinhChatThue[];
  /** Khoản không chi tiền (khấu hao, dự phòng, trích quỹ) — ghi bằng phiếu tài khoản BT */
  butToan?: boolean;
  nopThue?: LoaiNopThue;
}

/* ------------------------------------------------------------------ */
/*  Mẫu báo cáo KQKD — mã số, chỉ tiêu và dòng chi tiết                */
/* ------------------------------------------------------------------ */
export interface DongMau {
  id: string;
  ten: string;
  /** Ghi chú khi dòng được bổ sung / chuyển chỗ so với file mẫu */
  ghiChu?: string;
}
export interface ChiTieuKQKD {
  maSo: string;
  ten: string;
  /** Chỉ tiêu cộng từ mã DT/CP (có dòng chi tiết) hoặc tính theo công thức */
  dong?: DongMau[];
  congThuc?: string;
}

const D = (id: string, ten: string, ghiChu?: string): DongMau => ({ id, ten, ...(ghiChu ? { ghiChu } : {}) });

export const MAU_KQKD: ChiTieuKQKD[] = [
  { maSo: '01', ten: 'Doanh thu bán hàng và cung cấp dịch vụ', dong: [
    D('01.1', 'Khách dự án'), D('01.2', 'Khách lẻ'), D('01.3', 'Xuất khẩu'), D('01.4', 'Gia công'),
  ] },
  { maSo: '02', ten: 'Các khoản giảm trừ doanh thu', dong: [
    D('02.1', 'Chiết khấu thương mại'), D('02.2', 'Giảm giá hàng bán'), D('02.3', 'Hàng bán bị trả lại'),
  ] },
  { maSo: '10', ten: 'Doanh thu thuần', congThuc: '10 = 01 – 02' },
  { maSo: '11', ten: 'Giá vốn hàng bán', dong: [
    D('11.1', 'Giá vốn (NVL, đầu vào trực tiếp dự án)'),
    D('11.2', 'Nhân công trực tiếp sản xuất', 'Bổ sung: mẫu chưa có dòng lương công nhân trong giá vốn'),
    D('11.3', 'Thuê nhà xưởng', 'Chuyển từ Chi phí QLDN (26) sang giá vốn'),
    D('11.4', 'Bảo hộ lao động'),
    D('11.5', 'Đồng phục bằng hiện vật'),
    D('11.6', 'Sửa chữa, bảo dưỡng máy móc'),
    D('11.7', 'Sửa chữa nhỏ nhà xưởng'),
    D('11.8', 'Dự phòng giảm giá hàng tồn kho'),
    D('11.9', 'Khấu hao TSCĐ sản xuất (máy móc, nhà xưởng)'),
    D('11.10', 'Điện, nước sản xuất'),
    D('11.11', 'Hàng hỏng, hết hạn tiêu hủy; hao hụt trong định mức'),
    D('11.12', 'Vật tư tiêu hao, phụ tùng thay thế'),
    D('11.13', 'Chi phí sản xuất chung khác', 'Bổ sung: vận chuyển, internet, chi phí chung của xưởng'),
  ] },
  { maSo: '20', ten: 'Lợi nhuận gộp', congThuc: '20 = 10 – 11' },
  { maSo: '21', ten: 'Doanh thu hoạt động tài chính', dong: [D('21.1', 'Lãi tiền gửi, lãi chênh lệch tỷ giá, cổ tức')] },
  { maSo: '22', ten: 'Chi phí tài chính', dong: [
    D('22.1', 'Lãi vay (mã 23)'), D('22.2', 'Dự phòng tổn thất đầu tư'), D('22.3', 'Lỗ chênh lệch tỷ giá'), D('22.4', 'Chiết khấu thanh toán cho khách'),
  ] },
  { maSo: '25', ten: 'Chi phí bán hàng', dong: [
    D('25.1', 'Hội nghị khách hàng, tiếp khách'),
    D('25.2', 'Quà tặng khách hàng'),
    D('25.3', 'Dự phòng bảo hành sản phẩm'),
    D('25.4', 'Vận chuyển, giao hàng, logistics'),
    D('25.5', 'Lương, BH nhân viên bán hàng'),
    D('25.6', 'Hoa hồng đại lý, môi giới'),
    D('25.7', 'Bao bì, đóng gói, kho bãi'),
    D('25.8', 'Hội chợ, triển lãm'),
    D('25.9', 'Quảng cáo online, catalogue, website'),
  ] },
  { maSo: '26', ten: 'Chi phí quản lý doanh nghiệp', dong: [
    D('26.1', 'Lương'),
    D('26.2', 'Tiệc, team building'),
    D('26.3', 'Thưởng Tết, thưởng hiệu quả'),
    D('26.4', 'Đào tạo chuyên môn'),
    D('26.5', 'Công cụ dụng cụ giá trị nhỏ'),
    D('26.6', 'Văn phòng phẩm, vật dụng văn phòng'),
    D('26.7', 'Khám sức khỏe định kỳ'),
    D('26.8', 'Tư vấn quản lý doanh nghiệp'),
    D('26.9', 'Trích quỹ dự phòng tiền lương'),
    D('26.10', 'Dự phòng nợ phải thu khó đòi'),
    D('26.11', 'BHXH, BHYT, BHTN, KPCĐ phần công ty đóng'),
    D('26.12', 'Tiền ăn giữa ca'),
    D('26.13', 'Khấu hao TSCĐ văn phòng, xe, phần mềm'),
    D('26.14', 'Điện, nước, internet, điện thoại văn phòng'),
    D('26.15', 'Công tác phí (đi lại, lưu trú)'),
    D('26.16', 'Phí kiểm toán, dịch vụ kế toán, pháp lý'),
    D('26.17', 'Bảo hiểm tài sản, cháy nổ bắt buộc'),
    D('26.18', 'Bảo vệ, vệ sinh, xử lý rác thải, môi trường'),
    D('26.19', 'Phí ngân hàng, phí chuyển tiền'),
    D('26.20', 'Thuê văn phòng, kho, xe'),
    D('26.21', 'Xăng dầu, sửa chữa, bảo dưỡng xe'),
    D('26.22', 'Phần mềm, bản quyền thuê bao'),
    D('26.23', 'Thuế, phí, lệ phí (thuế đất, phí môi trường, đăng kiểm…)'),
    D('26.24', 'Tuyển dụng'),
    D('26.25', 'Bảo hiểm hưu trí tự nguyện, bảo hiểm sức khỏe cho NLĐ'),
    D('26.26', 'Chi phí R&D, đổi mới sáng tạo, chuyển đổi số'),
    D('26.27', 'Thiết bị PCCC, an toàn lao động'),
    D('26.28', 'Trích Quỹ phát triển KH&CN'),
    D('26.29', 'Chi phí quản lý khác', 'Bổ sung: khoản QLDN chưa có dòng riêng'),
  ] },
  { maSo: '30', ten: 'Lợi nhuận thuần từ HĐKD', congThuc: '30 = 20 + 21 – 22 – 25 – 26' },
  { maSo: '31', ten: 'Thu nhập khác', dong: [
    D('31.1', 'Thanh lý, nhượng bán TSCĐ', 'Bổ sung: mẫu chưa chia dòng thu nhập khác'),
    D('31.2', 'Tiền phạt, bồi thường nhận được'),
    D('31.3', 'Thu nhập khác'),
  ] },
  { maSo: '32', ten: 'Chi phí khác', dong: [
    D('32.1', 'Giá trị còn lại TSCĐ thanh lý, nhượng bán'),
    D('32.2', 'Phạt vi phạm hợp đồng trả cho đối tác'),
    D('32.3', 'Tổn thất thiên tai, hỏa hoạn (phần không được bồi thường)'),
    D('32.4', 'Phạt vi phạm hành chính, tiền chậm nộp thuế', 'Bổ sung: khoản bị loại ở B2 phải có chỗ hạch toán'),
  ] },
  { maSo: '40', ten: 'Lợi nhuận khác', congThuc: '40 = 31 – 32' },
  { maSo: '50', ten: 'Tổng lợi nhuận kế toán trước thuế', congThuc: '50 = 30 + 40' },
  { maSo: '51', ten: 'Chi phí thuế TNDN hiện hành', congThuc: '51 = G (mục III)' },
  { maSo: '60', ten: 'Lợi nhuận sau thuế TNDN', congThuc: '60 = 50 – 51' },
];

/** Tên dòng chi tiết theo id */
export const tenDongMau = (id?: string) => MAU_KQKD.flatMap(c => c.dong || []).find(d => d.id === id)?.ten || '';

/* ------------------------------------------------------------------ */
/*  Danh sách mã được phép hạch toán                                  */
/* ------------------------------------------------------------------ */
const NHOM_MS: Record<MaSoKQKD, string> = {
  '01': '01 · Doanh thu bán hàng',
  '02': '02 · Giảm trừ doanh thu',
  '11': '11 · Giá vốn hàng bán',
  '21': '21 · Doanh thu tài chính',
  '22': '22 · Chi phí tài chính',
  '25': '25 · Chi phí bán hàng',
  '26': '26 · Chi phí quản lý DN',
  '31': '31 · Thu nhập khác',
  '32': '32 · Chi phí khác',
};
/** Mã vào KQKD: loại thu/chi theo mã số, nhóm hiển thị theo mã số */
const K = (code: string, name: string, dong: string, phanBo: PhanBo, them: Partial<KhoanMuc> = {}): KhoanMuc => {
  const maSo = dong.split('.')[0] as MaSoKQKD;
  const laThu = maSo === '01' || maSo === '21' || maSo === '31';
  return { code, name, loai: laThu ? 'thu' : 'chi', nhom: NHOM_MS[maSo], khoi: laThu ? 'doanh_thu' : 'chi_phi', phanBo, maSo, dong, ...them };
};
/** Mã ngoài KQKD (chỉ là dòng tiền) */
const N = (code: string, name: string, loai: LoaiPhieu, nhom: string, khoi: KhoiKQKD, phanBo: PhanBo, them: Partial<KhoanMuc> = {}): KhoanMuc =>
  ({ code, name, loai, nhom, khoi, phanBo, ...them });

const BT = { butToan: true } as const;

export const KHOAN_MUC: KhoanMuc[] = [
  // 01 Doanh thu
  K('DTTN', 'Doanh thu khách dự án', '01.1', 'du_an'),
  K('DTKL', 'Doanh thu khách lẻ', '01.2', 'du_an'),
  K('DTXK', 'Doanh thu xuất khẩu', '01.3', 'du_an'),
  K('DTGC', 'Doanh thu gia công', '01.4', 'du_an'),
  // 02 Giảm trừ
  K('GTDT1', 'Chiết khấu thương mại', '02.1', 'du_an'),
  K('GTDT2', 'Giảm giá hàng bán', '02.2', 'du_an'),
  K('GTDT3', 'Hàng bán bị trả lại', '02.3', 'du_an'),
  // 11 Giá vốn
  K('CPNVLNC', 'Chi phí NVL, đầu vào trực tiếp', '11.1', 'du_an', { choPhepXuong: true }),
  K('PCT', 'Phí công trình', '11.1', 'du_an'),
  K('CPVH7', 'Lương công nhân', '11.2', 'xuong', { tinhChat: ['luong'] }),
  K('CPVH8', 'Lương công nhân thuê ngoài', '11.2', 'xuong'),
  K('CPVH6', 'Thuê nhà xưởng', '11.3', 'xuong'),
  K('SX01', 'Bảo hộ lao động', '11.4', 'xuong'),
  K('SX02', 'Đồng phục bằng hiện vật', '11.5', 'xuong'),
  K('SX03', 'Sửa chữa, bảo dưỡng máy móc', '11.6', 'xuong'),
  K('SX04', 'Sửa chữa nhỏ nhà xưởng', '11.7', 'xuong'),
  K('SX05', 'Dự phòng giảm giá hàng tồn kho', '11.8', 'xuong', BT),
  K('SX06', 'Khấu hao TSCĐ sản xuất', '11.9', 'xuong', BT),
  K('CPVH4', 'Điện nhà xưởng', '11.10', 'xuong'),
  K('CPVH5', 'Nước nhà xưởng', '11.10', 'xuong'),
  K('SX07', 'Hàng hỏng, tiêu hủy; hao hụt trong định mức', '11.11', 'xuong', BT),
  K('CPVH1', 'Vật tư tiêu hao, phụ tùng thay thế', '11.12', 'xuong'),
  K('CPVH2', 'Chi phí sản xuất chung khác', '11.13', 'xuong'),
  K('CPVH3', 'Vận chuyển, Grab, thuê xe (xưởng)', '11.13', 'tu_do', { ttMacDinh: 'XUONG' }),
  K('CPVH9', 'Internet nhà xưởng', '11.13', 'xuong'),
  // 21 Doanh thu tài chính
  K('DTTC', 'Doanh thu tài chính', '21.1', 'cty'),
  // 22 Chi phí tài chính
  K('CPLV', 'Chi phí lãi vay', '22.1', 'cty', { tinhChat: ['lai_vay'] }),
  K('TC01', 'Dự phòng tổn thất đầu tư', '22.2', 'cty', BT),
  K('TC02', 'Lỗ chênh lệch tỷ giá', '22.3', 'cty'),
  K('TC03', 'Chiết khấu thanh toán cho khách', '22.4', 'du_an'),
  // 25 Chi phí bán hàng
  K('BHG1', 'Hội nghị khách hàng', '25.1', 'cty'),
  K('CPBH2', 'Chi phí tiếp khách', '25.1', 'tu_do', { ttMacDinh: 'VP' }),
  K('CPBH3', 'Quà tặng khách hàng', '25.2', 'du_an'),
  K('BHG2', 'Dự phòng bảo hành sản phẩm', '25.3', 'du_an', BT),
  K('PTVC', 'Vận chuyển hàng xuất khẩu', '25.4', 'du_an'),
  K('BHG3', 'Vận chuyển, giao hàng, logistics', '25.4', 'tu_do', { ttMacDinh: 'XUONG' }),
  K('BHG4', 'Lương, BH nhân viên bán hàng', '25.5', 'vp', { tinhChat: ['luong'] }),
  K('BHG5', 'Hoa hồng đại lý, môi giới', '25.6', 'du_an'),
  K('CPL3', 'Hoa hồng nhân viên / CTV', '25.6', 'tu_do', { ttMacDinh: 'VP' }),
  K('BHG6', 'Bao bì, đóng gói, kho bãi', '25.7', 'tu_do', { ttMacDinh: 'XUONG' }),
  K('BHG7', 'Hội chợ, triển lãm', '25.8', 'cty'),
  K('CPBH1', 'Quảng cáo online, catalogue, website', '25.9', 'cty'),
  // 26 Chi phí quản lý doanh nghiệp
  K('CPL1', 'Lương nhân viên', '26.1', 'tu_do', { ttMacDinh: 'VP', tinhChat: ['luong'] }),
  K('CPL2', 'Lương cộng tác viên', '26.1', 'tu_do', { ttMacDinh: 'VP' }),
  K('TNCN', 'Thuế TNCN nộp thay nhân viên (trong lương)', '26.1', 'cty', { tinhChat: ['luong'] }),
  K('QL02', 'Tiệc, team building', '26.2', 'cty', { tinhChat: ['phuc_loi'] }),
  K('QL03', 'Thưởng Tết, thưởng hiệu quả', '26.3', 'cty', { tinhChat: ['luong'] }),
  K('QL04', 'Đào tạo chuyên môn', '26.4', 'vp'),
  K('QL05', 'Công cụ dụng cụ giá trị nhỏ', '26.5', 'tu_do', { ttMacDinh: 'VP' }),
  K('CSVC6', 'Văn phòng phẩm, vật dụng văn phòng', '26.6', 'tu_do', { ttMacDinh: 'VP' }),
  K('QL07', 'Khám sức khỏe định kỳ', '26.7', 'cty'),
  K('QL08', 'Tư vấn quản lý doanh nghiệp', '26.8', 'cty'),
  K('QL09', 'Trích quỹ dự phòng tiền lương', '26.9', 'cty', BT),
  K('QL10', 'Dự phòng nợ phải thu khó đòi', '26.10', 'cty', BT),
  K('BHXH', 'BHXH, BHYT, BHTN, KPCĐ phần công ty đóng', '26.11', 'cty'),
  K('QL12', 'Tiền ăn giữa ca', '26.12', 'tu_do', { ttMacDinh: 'XUONG' }),
  K('QL13', 'Khấu hao TSCĐ văn phòng, xe, phần mềm', '26.13', 'vp', BT),
  K('CSVC3', 'Điện văn phòng', '26.14', 'vp'),
  K('CSVC4', 'Phí quản lý, xe, nước văn phòng', '26.14', 'vp'),
  K('CSVC5', 'Internet, điện thoại văn phòng', '26.14', 'vp'),
  K('CPBH4', 'Công tác phí (đi lại, lưu trú)', '26.15', 'tu_do', { ttMacDinh: 'VP' }),
  K('CSVC1', 'Chuyển phát nhanh, Grab, thuê xe', '26.15', 'tu_do', { ttMacDinh: 'VP' }),
  K('QL16', 'Phí kiểm toán, dịch vụ kế toán, pháp lý', '26.16', 'cty'),
  K('QL17', 'Bảo hiểm tài sản, cháy nổ bắt buộc', '26.17', 'cty'),
  K('CSVC8', 'Bảo vệ, vệ sinh, xử lý rác thải', '26.18', 'tu_do', { ttMacDinh: 'VP' }),
  K('QL19', 'Phí ngân hàng, phí chuyển tiền', '26.19', 'cty'),
  K('PBLTU', 'Phí bảo lãnh, ký quỹ BLTU', '26.19', 'du_an'),
  K('CSVC2', 'Thuê văn phòng', '26.20', 'vp'),
  K('CSVC7', 'Thuê máy, kho, xe', '26.20', 'tu_do', { ttMacDinh: 'VP' }),
  K('QL21', 'Xăng dầu, sửa chữa, bảo dưỡng xe', '26.21', 'tu_do', { ttMacDinh: 'VP' }),
  K('QL22', 'Phần mềm, bản quyền thuê bao', '26.22', 'cty'),
  K('QL23', 'Thuế, phí, lệ phí (môn bài, đất, đăng kiểm…)', '26.23', 'cty'),
  K('CSVC9', 'Tuyển dụng', '26.24', 'vp'),
  K('QL25', 'BH hưu trí tự nguyện, BH sức khỏe NLĐ', '26.25', 'cty'),
  K('QL26', 'Chi phí R&D, đổi mới sáng tạo, chuyển đổi số', '26.26', 'cty', { tinhChat: ['rd'] }),
  K('QL27', 'Thiết bị PCCC, an toàn lao động', '26.27', 'tu_do', { ttMacDinh: 'XUONG' }),
  K('QL28', 'Trích Quỹ phát triển KH&CN', '26.28', 'cty', { ...BT, tinhChat: ['quy_khcn'] }),
  K('CPK', 'Chi phí quản lý khác', '26.29', 'tu_do', { ttMacDinh: 'VP' }),
  // 31 Thu nhập khác
  K('TNK1', 'Thu thanh lý, nhượng bán TSCĐ', '31.1', 'cty'),
  K('TNK2', 'Tiền phạt, bồi thường nhận được', '31.2', 'tu_do', { ttMacDinh: 'CTY' }),
  K('DTK', 'Thu nhập khác', '31.3', 'tu_do', { ttMacDinh: 'CTY' }),
  // 32 Chi phí khác
  K('CKH1', 'Giá trị còn lại TSCĐ thanh lý, nhượng bán', '32.1', 'cty', BT),
  K('CKH2', 'Phạt vi phạm hợp đồng trả cho đối tác', '32.2', 'du_an'),
  K('CKH3', 'Tổn thất thiên tai, hỏa hoạn (không được bồi thường)', '32.3', 'tu_do', { ttMacDinh: 'CTY' }),
  K('CKH4', 'Phạt vi phạm hành chính, tiền chậm nộp thuế', '32.4', 'cty', { tinhChat: ['khong_duoc_tru'] }),

  // Ngoài KQKD — góp vốn
  N('GV00', 'Góp vốn chủ sở hữu', 'thu', 'Vốn chủ sở hữu (ngoài KQKD)', 'gop_von', 'cty'),
  N('GV01', 'Góp vốn thành viên', 'thu', 'Vốn chủ sở hữu (ngoài KQKD)', 'gop_von', 'cty'),
  N('GV02', 'Góp vốn hợp tác', 'thu', 'Vốn chủ sở hữu (ngoài KQKD)', 'gop_von', 'cty'),
  N('RV00', 'Rút vốn chủ sở hữu', 'chi', 'Vốn chủ sở hữu (ngoài KQKD)', 'gop_von', 'cty'),
  // Ngoài KQKD — tài sản, ký quỹ, tạm ứng, vay
  N('TSCĐNX', 'Mua TSCĐ nhà xưởng (khấu hao qua SX06)', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'xuong'),
  N('TSCĐVP', 'Mua TSCĐ văn phòng (khấu hao qua QL13)', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'vp'),
  N('PTVCVP', 'Mua phương tiện vận chuyển VP (xe hơi)', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'vp'),
  N('BLTU', 'Ký quỹ BLTU', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'du_an'),
  N('DTKQ', 'Giải toả ký quỹ (tiền ký quỹ về)', 'thu', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'tu_do', { ttMacDinh: 'CTY' }),
  N('CTU', 'Chi tạm ứng', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'tu_do', { ttMacDinh: 'VP' }),
  N('HU', 'Hoàn ứng', 'thu', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'tu_do', { ttMacDinh: 'CTY' }),
  N('VAY', 'Nhận tiền vay', 'thu', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'cty'),
  N('TRAVAY', 'Trả nợ gốc vay', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'cty'),
  N('GNHĐ', 'Giải ngân hoá đơn (vay theo hoá đơn)', 'chi', 'Tài sản, ký quỹ, tạm ứng (ngoài KQKD)', 'ngoai_kqkd', 'tu_do', { ttMacDinh: 'CTY' }),
  // Ngoài KQKD — nộp thuế
  N('NOPTNDN', 'Nộp thuế TNDN (tạm nộp quý / quyết toán)', 'chi', 'Nộp thuế (ngoài KQKD)', 'ngoai_kqkd', 'cty', { nopThue: 'tndn' }),
  N('NOPGTGT', 'Nộp thuế GTGT', 'chi', 'Nộp thuế (ngoài KQKD)', 'ngoai_kqkd', 'cty', { nopThue: 'gtgt' }),
  // Nội bộ
  N('CKNB', 'Chuyển tiền nội bộ giữa tài khoản', 'chi', 'Nội bộ (không vào KQKD)', 'noi_bo', 'cty'),
  N('NKNB', 'Nhận tiền nội bộ giữa tài khoản', 'thu', 'Nội bộ (không vào KQKD)', 'noi_bo', 'cty'),
];

/**
 * Mã cũ của app và mã gõ sai hay gặp trong sổ Excel → mã chuẩn.
 * Số liệu cũ vẫn cộng đúng chỉ tiêu, không phải sửa từng phiếu.
 */
export const MA_THAY_THE: Record<string, string> = {
  'DT-HD': 'DTTN', 'DT-PSKN': 'DTTN', 'DT-BH': 'DTK', 'DT-KHAC': 'DTK',
  'CP-VT': 'CPNVLNC', 'CP-NC': 'CPNVLNC', 'CP-GC': 'CPNVLNC', 'CP-VC': 'PTVC',
  'CP-QLDA': 'PCT', 'CP-MAY': 'TSCĐNX', 'CP-DIEN': 'CPVH4', 'CP-KHAC': 'CPK',
  CSCV1: 'CSVC1', 'TCSĐVP': 'TSCĐVP', 'TCSĐNX': 'TSCĐNX', TSCDNX: 'TSCĐNX', TSCDVP: 'TSCĐVP', GNHD: 'GNHĐ',
};

/** Chuẩn hoá mã: bỏ dấu cách, viết hoa, đổi mã cũ sang mã chuẩn */
export function maChuan(code: string | undefined | null): string {
  if (!code) return '';
  const c = String(code).trim().toUpperCase();
  return MA_THAY_THE[c] || c;
}

export const timKhoanMuc = (code: string) => {
  const c = maChuan(code);
  return KHOAN_MUC.find(k => k.code === c);
};

/* ------------------------------------------------------------------ */
/*  Trung tâm chi phí và tài khoản tiền                               */
/* ------------------------------------------------------------------ */
export const TRUNG_TAM = [
  { code: 'XUONG', name: 'Xưởng sản xuất' },
  { code: 'VP', name: 'Văn phòng' },
  { code: 'CTY', name: 'Công ty (chung)' },
];
export const laTrungTam = (code: string) => TRUNG_TAM.some(t => t.code === code);
export const MA_TRUNG_TAM_THEO_PHAN_BO: Partial<Record<PhanBo, string>> = { xuong: 'XUONG', vp: 'VP', cty: 'CTY' };

/** Mã tài khoản (cột MTK trong sổ TRANSACTION) */
export const TAI_KHOAN = [
  { code: 'TCB', name: 'Techcombank', nganHang: ['TECHCOMBANK', 'TCB'] },
  { code: 'SCB', name: 'SCB', nganHang: ['SCB', 'SAI GON THUONG TIN', 'SAIGON COMMERCIAL'] },
  { code: 'GNSCB', name: 'Giải ngân vay SCB', nganHang: [] as string[] },
  { code: 'TM', name: 'Tiền mặt', nganHang: [] as string[] },
  /** Không phải tài khoản tiền: khấu hao, dự phòng, trích quỹ — vào KQKD nhưng không vào lưu chuyển tiền */
  { code: 'BT', name: 'Bút toán không dùng tiền', nganHang: [] as string[], khongTien: true },
] as Array<{ code: string; name: string; nganHang: string[]; khongTien?: boolean }>;
/** Các tài khoản tiền thật (bỏ BT) — dùng cho số dư, lưu chuyển */
export const TAI_KHOAN_TIEN = TAI_KHOAN.filter(t => !t.khongTien);
export const laButToan = (g: { taiKhoan?: string }) => g.taiKhoan === 'BT';
export const tenTaiKhoan = (code?: string) => TAI_KHOAN.find(t => t.code === code)?.name || code || '—';

/** Kiểm tra một dòng hạch toán có đúng quy tắc phân bổ của mã không */
export function kiemTraPhanBo(code: string, projectCode: string): string | null {
  const km = timKhoanMuc(code);
  if (!km) return 'Mã DT/CP không có trong hệ thống';
  if (!projectCode) return 'Chưa chọn dự án / trung tâm chi phí';
  const tt = laTrungTam(projectCode);
  if (km.phanBo === 'du_an' && tt && !(km.choPhepXuong && projectCode === 'XUONG'))
    return `${km.code} phải gắn vào một dự án cụ thể`;
  if (km.phanBo === 'xuong' && projectCode !== 'XUONG') return `${km.code} hạch toán vào trung tâm XƯỞNG`;
  if (km.phanBo === 'vp' && projectCode !== 'VP') return `${km.code} hạch toán vào trung tâm VĂN PHÒNG`;
  return null;
}

/* ------------------------------------------------------------------ */
export const tienVN = (n: number) => (n || 0).toLocaleString('vi-VN');

/** Tháng dạng YYYY-MM từ chuỗi ngày hoặc Timestamp của Firestore */
export function thangCua(ngay: any): string {
  if (!ngay) return '';
  let d: Date;
  if (typeof ngay === 'string') d = new Date(ngay);
  else if (ngay?.toDate) d = ngay.toDate();
  else if (ngay?.seconds) d = new Date(ngay.seconds * 1000);
  else d = new Date(ngay);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const tenThang = (ym: string) => {
  const [y, m] = ym.split('-');
  return `Tháng ${Number(m)}/${y}`;
};
