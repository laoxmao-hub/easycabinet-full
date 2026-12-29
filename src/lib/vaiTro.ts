/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Danh mục vai trò và bước phê duyệt — dữ liệu thuần, không phụ thuộc React,
 * để AuthContext dùng được mà không vướng vòng import với phanQuyen.ts.
 * Giải thích cơ chế xem ở đầu src/lib/phanQuyen.ts.
 */

/* ------------------------------------------------------------------
   1. DANH MỤC VAI TRÒ
   ------------------------------------------------------------------ */

import { BUOC_DUYET_MAC_DINH, VI_TRI_MAC_DINH } from './coCauMacDinh';

export type CapVaiTro = 'dieu_hanh' | 'quan_ly' | 'quan_ly_cap_trung' | 'nhan_vien';

/** Thứ tự cấp khi hiển thị: điều hành → trưởng bộ phận → quản lý cấp trung (dưới trưởng bộ phận) → nhân viên */
export const THU_TU_CAP: CapVaiTro[] = ['dieu_hanh', 'quan_ly', 'quan_ly_cap_trung', 'nhan_vien'];

export interface VaiTro {
  ma: string;
  ten: string;
  tenViet: string;
  moTa: string;
  cap: CapVaiTro;
  /** Mã màn hình được vào; '*' là toàn bộ */
  tabs: string[] | '*';
  /** Vai trò cũ tương ứng — để rules và các kiểm tra cũ trong màn hình vẫn chạy */
  vaiTroCu: string[];
  /** Vai trò nhân viên mà người này được thêm/bớt; '*' là mọi vai trò */
  quanLy?: string[] | '*';
  /** Được chia sẻ quyền (menu, bước duyệt) của mình cho nhân viên cấp dưới */
  giaoQuyen?: boolean;
  /** Vai trò nhân viên: thuộc bộ phận của vai trò quản lý nào */
  thuoc?: string;
  /** Màu nhãn */
  mau: string;
  /** Vị trí do admin tạo thêm (không có sẵn trong mã nguồn) */
  tuyChinh?: boolean;
}

const TAB_SAN_XUAT = ['production-orders', 'stats', 'planning', 'delivery', 'qc', 'qc-kpi', 'scanner', 'packing', 'loading'];
/** Gia công ngoài: Giám đốc sản xuất, Kế hoạch, Quản đốc, Thủ kho kiêm mua hàng */
const TAB_GCN = 'outsourcing';
const TAB_HD_GCN = 'outsourcing-contracts';
/** Phân hệ Xưởng đối tác: đơn hàng + danh mục xưởng */
const TAB_XDT = 'partner-orders';
const TAB_XDT_DM = 'partner-factories';
const TAB_XDT_SX = 'partner-production';

/** Vị trí có sẵn trong mã nguồn — gốc để áp cấu hình configs/viTriHeThong (sửa, thêm, xoá) */
export const VAI_TRO_GOC: VaiTro[] = [
  // ── Điều hành ──
  {
    ma: 'admin', ten: 'ADMIN', tenViet: 'Quản trị hệ thống', cap: 'dieu_hanh',
    moTa: 'Quản trị hệ thống, mặc định toàn quyền. Tạo/bớt người dùng, phân quyền mọi vai trò và bước phê duyệt.',
    tabs: '*', vaiTroCu: ['admin'], quanLy: '*', giaoQuyen: true, mau: 'bg-rose-100 text-rose-700',
  },
  {
    ma: 'ceo', ten: 'CEO', tenViet: 'Tổng giám đốc', cap: 'dieu_hanh',
    moTa: 'Phê duyệt cuối cùng ở các bước chặn. Xem toàn bộ, tạo/bớt người dùng và sửa ma trận phê duyệt.',
    tabs: '*', vaiTroCu: ['admin'], quanLy: '*', giaoQuyen: true, mau: 'bg-rose-100 text-rose-700',
  },
  {
    ma: 'production_director', ten: 'GIÁM ĐỐC SẢN XUẤT', tenViet: 'Giám đốc sản xuất', cap: 'dieu_hanh',
    moTa: 'Phê duyệt các vấn đề liên quan sản xuất: đề nghị cung ứng, bắt đầu sản xuất, phát hành hồ sơ kỹ thuật.',
    tabs: [...TAB_SAN_XUAT, 'engineering', 'supply-request', 'project-registry', 'construction-progress', 'quality-dossier', 'inventory', TAB_GCN, TAB_HD_GCN, TAB_XDT, TAB_XDT_SX, TAB_XDT_DM],
    vaiTroCu: ['mod_x1', 'mod_qc'], mau: 'bg-violet-100 text-violet-700',
  },

  // ── Trưởng bộ phận ──
  {
    ma: 'sale_manager', ten: 'SALE MANAGER', tenViet: 'Trưởng kinh doanh', cap: 'quan_ly',
    moTa: 'Quản lý mục Kinh doanh và Dữ liệu khách hàng. Thêm/bớt nhân viên kinh doanh.',
    tabs: ['sales', 'crm-customers', 'contracts-customer', 'customers'], vaiTroCu: ['mod_x2'],
    quanLy: ['sale_staff'], mau: 'bg-amber-100 text-amber-700',
  },
  {
    ma: 'project_manager', ten: 'TRƯỞNG BP DỰ ÁN', tenViet: 'Trưởng bộ phận dự án', cap: 'quan_ly',
    moTa: 'Toàn quyền mục Dự án: khai báo dự án, BOQ, chốt WBS, hồ sơ, thi công. Quản lý các Quản lý dự án, Chỉ huy trưởng, Giám sát; duyệt giao nhận ngoài WBS của mọi dự án.',
    tabs: ['project-registry', 'construction-scope', 'construction-log', 'construction-progress', 'quality-dossier', 'contracts-customer', 'site-receipt', 'supply-request', TAB_XDT, TAB_XDT_SX],
    vaiTroCu: ['mod_x1'], quanLy: ['project_lead', 'site_commander', 'site_supervisor'], mau: 'bg-blue-100 text-blue-700',
  },
  {
    ma: 'planning_manager', ten: 'PLANNING MANAGER', tenViet: 'Trưởng kế hoạch', cap: 'quan_ly',
    moTa: 'Tạo đơn hàng sản xuất, nắm toàn bộ thông tin sản xuất, lập và quản lý đề nghị cung ứng.',
    tabs: [...TAB_SAN_XUAT, 'supply-request', 'inventory', TAB_GCN, TAB_HD_GCN, TAB_XDT, TAB_XDT_SX, TAB_XDT_DM], vaiTroCu: ['mod_x1'], mau: 'bg-emerald-100 text-emerald-700',
  },
  {
    ma: 'technical_manager', ten: 'TECHNICAL MANAGER', tenViet: 'Trưởng kỹ thuật', cap: 'quan_ly',
    moTa: 'Quản lý mục Kỹ thuật sản xuất: bóc tách, BOM, phát hành hồ sơ sản xuất. Thêm/bớt nhân viên kỹ thuật.',
    tabs: ['engineering', 'production-orders', 'materials-catalog'], vaiTroCu: ['mod_x1'],
    quanLy: ['technical_staff'], mau: 'bg-violet-100 text-violet-700',
  },
  {
    ma: 'production_manager', ten: 'PRODUCTION MANAGER', tenViet: 'Quản đốc sản xuất', cap: 'quan_ly',
    moTa: 'Quản lý các khâu sản xuất, tạo phiếu QC. Thêm/bớt nhân viên sản xuất và chia sẻ quyền hạn cho cấp dưới. Sẽ mở rộng sau.',
    tabs: [...TAB_SAN_XUAT, 'printer-station', 'inventory', TAB_GCN, TAB_HD_GCN], vaiTroCu: ['mod_x1', 'mod_qc'],
    quanLy: ['production_staff'], giaoQuyen: true, mau: 'bg-emerald-100 text-emerald-700',
  },
  {
    ma: 'qc_manager', ten: 'QC MANAGER', tenViet: 'Trưởng phòng QC', cap: 'quan_ly',
    moTa: 'Quản lý kiểm soát chất lượng: tiêu chí kiểm, nghiệm thu QC từng công đoạn, xử lý cấu kiện lỗi. Thêm/bớt nhân viên QC. Độc lập với khâu sản xuất.',
    tabs: ['qc', 'qc-kpi', 'quality-dossier', 'scanner', 'delivery', 'production-orders', 'stats', 'packing', TAB_XDT_SX], vaiTroCu: ['mod_qc'],
    quanLy: ['qc_staff'], mau: 'bg-indigo-100 text-indigo-700',
  },
  {
    ma: 'purchasing_manager', ten: 'PURCHASING MANAGER', tenViet: 'Trưởng mua hàng', cap: 'quan_ly',
    moTa: 'Quản lý Chuỗi cung ứng: tiếp nhận đề nghị cung ứng, lập đề nghị mua hàng, đề nghị thanh toán. Thêm/bớt nhân viên.',
    tabs: ['supply-request', 'purchase-request', 'supplier-orders', 'contracts-supplier', 'payment', 'finance-payments', 'goods-receipt', 'inventory', 'supply-export', 'quality-dossier', 'suppliers', 'materials-catalog', TAB_XDT, TAB_XDT_SX, TAB_XDT_DM],
    vaiTroCu: ['mod_x2'], quanLy: ['purchasing_staff'], mau: 'bg-cyan-100 text-cyan-700',
  },
  {
    ma: 'accountant', ten: 'ACCOUNTANT', tenViet: 'Kế toán trưởng', cap: 'quan_ly',
    moTa: 'Quản lý thanh toán: kiểm soát ngân sách, kế hoạch chi, chi tiền, thu chi, dòng tiền. Thêm/bớt nhân viên kế toán.',
    tabs: ['payment', 'finance-transactions', 'finance-receipts', 'finance-payments', 'finance-loans', 'cash-flow', 'budget', 'financial-report', 'finance-export', 'supply-export', 'contracts-customer', 'contracts-supplier', TAB_HD_GCN, 'hr-payroll', 'hr-business-trip', 'personal-requests', 'inventory', TAB_XDT],
    vaiTroCu: ['mod_x2'], quanLy: ['accountant_staff'], mau: 'bg-teal-100 text-teal-700',
  },
  {
    ma: 'office_admin', ten: 'OFFICE ADMIN', tenViet: 'Quản trị hành chính', cap: 'quan_ly',
    moTa: 'Quản trị mục Hành chính nhân sự: phân quyền HR Manager và nhân viên HCNS, sắp xếp quản lý trực tiếp cho toàn bộ nhân sự, cấp phát thiết bị theo đề nghị.',
    tabs: ['hr-employees', 'hr-catalog', 'hr-attendance', 'hr-business-trip', 'hr-payroll', 'hr-office'], vaiTroCu: ['mod_x2'],
    quanLy: ['hr_manager', 'hr_staff'], giaoQuyen: true, mau: 'bg-pink-100 text-pink-700',
  },
  {
    ma: 'hr_manager', ten: 'HR MANAGER', tenViet: 'Trưởng hành chính nhân sự', cap: 'quan_ly',
    moTa: 'Quản lý hành chính nhân sự: hồ sơ nhân viên, hợp đồng, chấm công, nghỉ phép, bảng lương, hành chính văn phòng.',
    tabs: ['hr-employees', 'hr-catalog', 'hr-attendance', 'hr-business-trip', 'hr-payroll', 'hr-office'], vaiTroCu: ['member'], mau: 'bg-pink-100 text-pink-700',
  },
  {
    ma: 'warehouse_manager', ten: 'WAREHOUSE MANAGER', tenViet: 'Thủ kho', cap: 'quan_ly',
    moTa: 'Quản lý kho: nhập, xuất, kiểm kê, duyệt đề nghị xuất kho, theo dõi tồn và nhu cầu BOM.',
    tabs: ['inventory', 'goods-receipt', 'materials-catalog', TAB_GCN, TAB_HD_GCN, 'suppliers', TAB_XDT, TAB_XDT_SX], vaiTroCu: ['mod_x2'], mau: 'bg-orange-100 text-orange-700',
  },


  // ── Quản lý cấp trung (dưới trưởng bộ phận) ──
  {
    ma: 'project_lead', ten: 'QUẢN LÝ DỰ ÁN', tenViet: 'Quản lý dự án', cap: 'quan_ly_cap_trung', thuoc: 'project_manager',
    moTa: 'Dưới Trưởng bộ phận dự án, trên Chỉ huy trưởng và Giám sát. Tạo dự án và phân bổ Chỉ huy trưởng / Giám sát ngay khi tạo; BOQ, chốt WBS, thi công; duyệt giao nhận ngoài WBS của dự án mình quản lý.',
    tabs: ['project-registry', 'construction-scope', 'construction-log', 'construction-progress', 'quality-dossier', 'site-receipt', 'supply-request'],
    vaiTroCu: ['mod_x1'], quanLy: ['site_commander', 'site_supervisor'], mau: 'bg-blue-100 text-blue-700',
  },



  // ── Nhân viên trong từng bộ phận ──
  {
    ma: 'sale_staff', ten: 'NV KINH DOANH', tenViet: 'Nhân viên kinh doanh', cap: 'nhan_vien', thuoc: 'sale_manager',
    moTa: 'Làm việc trong mục Kinh doanh và Dữ liệu khách hàng.',
    tabs: ['sales', 'crm-customers', 'contracts-customer'], vaiTroCu: ['member'], mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'site_commander', ten: 'CHỈ HUY TRƯỞNG', tenViet: 'Chỉ huy trưởng', cap: 'nhan_vien', thuoc: 'project_lead',
    moTa: 'Chỉ huy công trường dưới Quản lý dự án: lập / sửa WBS (BOQ), lập đề nghị vật tư, giao nhận hàng tại công trường, nhật ký và tiến độ thi công.',
    tabs: ['project-registry', 'construction-scope', 'construction-log', 'construction-progress', 'quality-dossier', 'supply-request', 'site-receipt'],
    vaiTroCu: [], mau: 'bg-blue-100 text-blue-700',
  },
  {
    ma: 'site_supervisor', ten: 'GIÁM SÁT', tenViet: 'Giám sát công trường', cap: 'nhan_vien', thuoc: 'project_lead',
    moTa: 'Giám sát thi công dưới Quản lý dự án: nhận hàng tại công trường, nghiệm thu / quyết toán thầu phụ, đội nhóm, nhật ký và tiến độ thi công, hồ sơ chất lượng.',
    tabs: ['construction-scope', 'construction-log', 'construction-progress', 'quality-dossier', 'site-receipt'],
    vaiTroCu: [], mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'technical_staff', ten: 'NV KỸ THUẬT', tenViet: 'Nhân viên kỹ thuật', cap: 'nhan_vien', thuoc: 'technical_manager',
    moTa: 'Bóc tách cấu kiện, lập BOM trong Quản lý kỹ thuật.',
    tabs: ['engineering', 'production-orders'], vaiTroCu: ['member'], mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'production_staff', ten: 'NV SẢN XUẤT', tenViet: 'Nhân viên sản xuất', cap: 'nhan_vien', thuoc: 'production_manager',
    moTa: 'Thao tác tại xưởng: kế hoạch, quét QR, đóng gói, lên hàng.',
    tabs: ['production-orders', 'planning', 'scanner', 'packing', 'loading'], vaiTroCu: ['member'], mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'qc_staff', ten: 'NV QC', tenViet: 'Nhân viên kiểm hàng', cap: 'nhan_vien', thuoc: 'qc_manager',
    moTa: 'Kiểm hàng các công đoạn, giao nhận chuyển bước.',
    tabs: ['qc', 'qc-kpi', 'quality-dossier', 'scanner', 'delivery', 'production-orders', TAB_XDT_SX], vaiTroCu: ['mod_qc'], mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'purchasing_staff', ten: 'NV MUA HÀNG', tenViet: 'Nhân viên mua hàng', cap: 'nhan_vien', thuoc: 'purchasing_manager',
    moTa: 'Hỏi giá, lập đề nghị mua hàng, theo dõi đơn đặt hàng và nhận hàng.',
    tabs: ['supply-request', 'purchase-request', 'supplier-orders', 'contracts-supplier', 'goods-receipt', 'supply-export', 'suppliers'], vaiTroCu: ['mod_x2'],
    mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'accountant_staff', ten: 'NV KẾ TOÁN', tenViet: 'Nhân viên kế toán', cap: 'nhan_vien', thuoc: 'accountant',
    moTa: 'Ghi nhận thu chi, theo dõi thanh toán.',
    tabs: ['payment', 'finance-transactions', 'finance-receipts', 'finance-payments', 'finance-loans', 'cash-flow', 'finance-export', 'contracts-customer', 'contracts-supplier', 'hr-business-trip', 'personal-requests'], vaiTroCu: ['mod_x2'], mau: 'bg-slate-200 text-slate-700',
  },
  {
    ma: 'hr_staff', ten: 'NV HCNS', tenViet: 'Nhân viên hành chính nhân sự', cap: 'nhan_vien', thuoc: 'office_admin',
    moTa: 'Cập nhật hồ sơ nhân viên, nhập chấm công, theo dõi nghỉ phép, quản lý tài sản, văn phòng phẩm, công văn. Không xem bảng lương.',
    tabs: ['hr-employees', 'hr-attendance', 'hr-business-trip', 'hr-office'], vaiTroCu: ['member'], mau: 'bg-slate-200 text-slate-700',
  },

  {
    ma: 'doc_kho', ten: 'CHỈ ĐỌC KHO', tenViet: 'Chỉ đọc kho', cap: 'nhan_vien',
    moTa: 'Chỉ xem Danh mục vật tư và Kho hàng, không lập phiếu, không sửa dữ liệu.',
    tabs: ['materials-catalog', 'inventory'], vaiTroCu: ['member'], mau: 'bg-slate-200 text-slate-700',
  },

  // ── Tài khoản bên ngoài ──
  {
    ma: 'xuong_doi_tac', ten: 'XƯỞNG ĐỐI TÁC', tenViet: 'Tài khoản xưởng đối tác', cap: 'nhan_vien',
    moTa: 'Người của xưởng đối tác: thấy đơn đã duyệt gửi xưởng mình (nhận / từ chối đơn) và chỉ các cấu kiện bên mình gán cho xưởng — quản lý như xưởng mình (Quản lý sản xuất xưởng đối tác: hồ sơ kỹ thuật, tem QR, 3D, yêu cầu QC hoàn thiện / đóng gói, đóng gói, lên hàng, quét QR); không QC công đoạn. Gắn tài khoản vào xưởng ở Danh mục xưởng đối tác.',
    tabs: [TAB_XDT, TAB_XDT_SX, 'qc', 'packing', 'loading', 'scanner'], vaiTroCu: ['member'], mau: 'bg-lime-100 text-lime-700',
  },
];

/** Danh sách vị trí đang dùng = gốc + cấu hình admin. Mảng giữ nguyên tham chiếu, nội dung thay khi cấu hình đổi. */
export const VAI_TRO: VaiTro[] = VAI_TRO_GOC.map(v => ({ ...v }));
export const MA_VAI_TRO_MOI = new Set(VAI_TRO.map(v => v.ma));
/** Vị trí đã gộp vào vị trí khác — hồ sơ / tài khoản cũ có thể còn lưu mã cũ */
export const VI_TRI_DA_GOP: Record<string, string> = { vt_nhan_vien_kho: 'warehouse_manager' };
/** Mã vị trí hiện hành của một mã (mã đã gộp → mã mới) */
export const maViTriHienHanh = (ma: string) => VI_TRI_DA_GOP[ma] || ma;

export const timVaiTro = (ma: string) => VAI_TRO.find(v => v.ma === maViTriHienHanh(ma));

/** Mã các vị trí có mã hoặc tên khớp từ khoá (VD kế hoạch, kỹ thuật) — dùng khi gửi thông báo để gồm cả vị trí admin tự tạo */
export const vaiTroTheoTen = (re: RegExp): string[] =>
  VAI_TRO.filter(v => re.test(`${v.ma} ${v.tenViet || ''} ${v.ten || ''}`)).map(v => v.ma);

/** Lấy ra mã vai trò mới trong mảng roles (bỏ vai trò cũ, đổi mã vị trí đã gộp) */
export const vaiTroMoiCua = (roles: string[] = []) =>
  Array.from(new Set(roles.map(maViTriHienHanh).filter(r => MA_VAI_TRO_MOI.has(r) && r !== 'admin')));

/** Mở rộng vai trò mới thành mảng roles lưu vào hồ sơ: vai trò cũ tương ứng + mã mới */
export function moRongVaiTro(vaiTro: string[]): { role: string; roles: string[] } {
  if (vaiTro.length === 0) return { role: 'pending', roles: ['pending'] };
  const cu = new Set<string>();
  vaiTro.forEach(m => timVaiTro(m)?.vaiTroCu.forEach(r => cu.add(r)));
  // Vai trò chính theo thứ tự ưu tiên — rules chỉ nhận các giá trị này
  const thuTu = ['admin', 'mod_x1', 'mod_x2', 'mod_qc', 'member'];
  const role = thuTu.find(r => cu.has(r)) || 'member';
  return { role, roles: Array.from(new Set([...thuTu.filter(r => cu.has(r)), ...vaiTro])) };
}

/* ------------------------------------------------------------------
   2. CÁC BƯỚC CHẶN / PHÊ DUYỆT
   ------------------------------------------------------------------ */

export interface BuocDuyet {
  ma: string;
  ten: string;
  phanHe: string;
  moTa: string;
  macDinh: string[];
  /** Vai trò cũ được làm bước này — chỉ dùng cho người chưa gán vai trò mới */
  vaiTroCu: string[];
}

export const BUOC_DUYET: BuocDuyet[] = [
  // ── Quyền lập phiếu đề nghị (hiện trong Sửa vị trí để giao cho từng vị trí) ──
  {
    ma: 'lap_dnvt_du_an', ten: 'Lập đề nghị vật tư — Chuỗi cung ứng (theo BOM)', phanHe: 'Lập phiếu đề nghị',
    moTa: 'Nút "Lập đề nghị" / "Lập ĐNVT" ở menu Quản lý chuỗi cung ứng › Đề Nghị Vật Tư: lập theo BOM đã phát hành, đối chiếu tồn kho, tách phần cấp từ kho và phần phải mua. Phiếu đi tiếp quy trình duyệt, Mua hàng lập ĐNMH.',
    macDinh: ['planning_manager', 'project_manager', 'project_lead'],
    vaiTroCu: ['admin', 'mod_x1', 'mod_x2', 'site_commander', 'project_lead', 'project_manager'],
  },
  {
    ma: 'lap_dnvt_cong_truong', ten: 'Lập đề nghị cung ứng công trường (Scope Thi Công, theo WBS)', phanHe: 'Lập phiếu đề nghị',
    moTa: 'Nút "Đề nghị cung ứng" ở Quản lý dự án › Scope Thi Công: vật tư, nhân công, đồ gia công, giao khoán theo dòng phân rã WBS. Phiếu đi tiếp Trưởng BP dự án → CEO → Mua hàng / công trường tự mua.',
    macDinh: ['project_manager', 'project_lead', 'site_commander', 'site_supervisor'],
    vaiTroCu: ['admin', 'mod_x1', 'mod_x2', 'project_lead', 'site_commander'],
  },
  {
    ma: 'lap_dnvt_xuong', ten: 'Lập đề nghị vật tư xưởng / gia công ngoài', phanHe: 'Lập phiếu đề nghị',
    moTa: 'Người được giao bước này (mặc định thủ kho) lập phiếu đề nghị vật tư dùng chung xưởng và gia công ngoài theo BOM, sửa phiếu bị Kế hoạch trả lại, xưởng nhận hàng gia công. ĐNMH và phát hành đơn do người ở bước Lập đề nghị mua hàng xưởng (mặc định Mua hàng) làm.',
    macDinh: ['warehouse_manager'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'lap_dnmh_xuong', ten: 'Lập đề nghị mua hàng xưởng (ĐNMH)', phanHe: 'Lập phiếu đề nghị',
    moTa: 'Người được giao bước này (mặc định Mua hàng) lập ĐNMH xưởng sau khi Kế hoạch kiểm đạt: chọn NCC, đơn giá, VAT, chi phí khác, file báo giá; sửa ĐNMH khi CEO trả lại; phát hành đơn đặt hàng cho NCC sau khi CEO duyệt và theo dõi NCC xác nhận đơn.',
    macDinh: ['purchasing_manager', 'purchasing_staff', 'vt_truong_phong_mua_hang'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'lap_dnvt_van_phong', ten: 'Lập đề nghị vật tư, thiết bị văn phòng', phanHe: 'Lập phiếu đề nghị',
    moTa: 'Lập đề nghị cấp vật tư, thiết bị văn phòng ở Hành Chính Văn Phòng (thay cho nhân viên). Nhân viên tự đề nghị cho mình ở Phiếu cá nhân thì không cần quyền này.',
    macDinh: ['office_admin', 'hr_manager', 'hr_staff'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'chot_wbs', ten: 'Chốt / mở khoá WBS', phanHe: 'Quản lý dự án',
    moTa: 'Khoá BOQ làm mốc gốc cho dự toán, đề nghị vật tư và giao nhận công trường. Chốt xong hệ thống thông báo Kế hoạch (nếu có đầu mục Nhà máy) để lập lệnh sản xuất thủ công.',
    macDinh: ['project_manager', 'project_lead', 'ceo'], vaiTroCu: ['admin', 'mod_x1', 'mod_x2'],
  },
  {
    ma: 'in_tem_tam', ten: 'In tem tạm', phanHe: 'Quản lý dự án',
    moTa: 'Nút "In Tem Tạm" ở đầu trang chi tiết dự án: mở bảng in tem tạm cho toàn bộ hệ tem của dự án đang mở (Thùng, Cánh/Mặt/CTHT, Filler/Len, Đá) — không chỉ tem thùng.',
    macDinh: ['vt_truong_phong_ky_thuat_du', 'vt_truong_phong_ky_thuat'], vaiTroCu: ['admin', 'mod_x1', 'mod_x2'],
  },
  {
    ma: 'gnct_ngoai_wbs_qlda', ten: 'Duyệt giao nhận ngoài WBS — QLDA', phanHe: 'Quản lý dự án',
    moTa: 'Phiếu giao nhận tại công trường có mục ngoài WBS (hoặc vượt khối lượng WBS): Quản lý dự án phụ trách dự án (hoặc Trưởng bộ phận dự án) duyệt trước, rồi chuyển CEO.',
    macDinh: ['project_lead', 'project_manager'], vaiTroCu: ['admin', 'mod_x1'],
  },
  {
    ma: 'gnct_ngoai_wbs_ceo', ten: 'Duyệt giao nhận ngoài WBS — CEO', phanHe: 'Quản lý dự án',
    moTa: 'Bước duyệt cuối của phiếu giao nhận có mục ngoài WBS. Duyệt xong khối lượng mới được ghi nhận vào dự án.',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'dnvt_ct_qlda', ten: 'Duyệt ĐNVT / cung ứng công trường — Trưởng BP dự án', phanHe: 'Quản lý dự án',
    moTa: 'Đề nghị vật tư / cung ứng do QLDA / Chỉ huy trưởng lập từ WBS công trường (tự mua hoặc chuyển Mua hàng): Trưởng bộ phận dự án duyệt trước, rồi chuyển CEO.',
    macDinh: ['project_manager'], vaiTroCu: ['admin', 'mod_x1'],
  },
  {
    ma: 'dnvt_ct_ceo', ten: 'Duyệt ĐNVT / cung ứng công trường — CEO', phanHe: 'Quản lý dự án',
    moTa: 'Bước duyệt cuối: phiếu chuyển Mua hàng thì kho cấp phần có sẵn và phần thiếu sang Đề nghị mua hàng; phiếu công trường tự mua thì sinh đề nghị thanh toán theo NCC.',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'dntp_qlda', ten: 'Duyệt thầu phụ / đội nhóm — Trưởng BP dự án', phanHe: 'Quản lý dự án',
    moTa: 'Đề nghị cung cấp thầu phụ / đội nhóm do QLDA / Chỉ huy trưởng lập, đã đủ báo giá và chọn đơn vị: Trưởng bộ phận dự án duyệt trước, rồi chuyển CEO.',
    macDinh: ['project_manager'], vaiTroCu: ['admin', 'mod_x1'],
  },
  {
    ma: 'dntp_ceo', ten: 'Duyệt thầu phụ / đội nhóm — CEO', phanHe: 'Quản lý dự án',
    moTa: 'Bước duyệt cuối của đề nghị thầu phụ / đội nhóm. Duyệt xong mới giao thầu (tách phiếu giao khoán).',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'tttp_tbp', ten: 'Duyệt thanh toán công trường (thầu phụ / tự mua) — Trưởng BP dự án', phanHe: 'Quản lý dự án',
    moTa: 'Đề nghị thanh toán (tạm ứng, đợt, quyết toán / còn lại sau giao nhận) theo phiếu giao khoán thầu phụ hoặc đơn đặt hàng công trường tự mua, do QLDA / Chỉ huy trưởng lập: Trưởng bộ phận dự án duyệt trước, rồi chuyển CEO.',
    macDinh: ['project_manager'], vaiTroCu: ['admin', 'mod_x1'],
  },
  {
    ma: 'tttp_ceo', ten: 'Duyệt thanh toán công trường (thầu phụ / tự mua) — CEO', phanHe: 'Quản lý dự án',
    moTa: 'Bước duyệt cuối của đề nghị thanh toán thầu phụ / đội và đơn đặt hàng công trường tự mua. Duyệt xong chuyển Kế toán lập phiếu chi ở Quản lý Thu Chi.',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'tao_don_hang_sx', ten: 'Tạo lệnh sản xuất', phanHe: 'Sản xuất',
    moTa: 'Kế hoạch lập lệnh sản xuất thủ công sau khi nhận thông báo chốt WBS từ QLDA (hệ thống không tự lên lệnh).',
    macDinh: ['planning_manager'], vaiTroCu: ['admin'],
  },
  {
    ma: 'tao_phieu_len_hang', ten: 'Tạo phiếu lên hàng (PKL)', phanHe: 'Sản xuất',
    moTa: 'Nút "Tạo PKL Mới" ở màn Lên hàng: lập phiếu xếp hàng (PKL) cho một hoặc nhiều dự án, chọn xe, container, phiếu PKL đã up. Mặc định gồm Kế hoạch (Trưởng/NV Kế hoạch): được tạo phiếu, sửa thông tin phiếu và up ảnh phương tiện. Giao cho từng vị trí trong Sửa vị trí hoặc trong ma trận phê duyệt.',
    macDinh: ['ceo', 'production_director', 'planning_manager', 'vt_truong_phong_ke_hoach', 'vt_nhan_vien_ke_hoach', 'production_manager', 'production_staff'],
    vaiTroCu: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'],
  },
  {
    ma: 'up_anh_phieu_len_hang', ten: 'Up ảnh phiếu lên hàng (PKL)', phanHe: 'Sản xuất',
    moTa: 'Khối "Ảnh Phương Tiện, Chằng Buộc" ở phiếu lên hàng (PKL): được thêm / xoá ảnh phương tiện và lưu vào phiếu. Mặc định gồm Kế hoạch (Trưởng/NV Kế hoạch) và Sản xuất. Giao cho từng vị trí trong Sửa vị trí hoặc trong ma trận phê duyệt.',
    macDinh: ['ceo', 'production_director', 'planning_manager', 'vt_truong_phong_ke_hoach', 'vt_nhan_vien_ke_hoach', 'production_manager', 'production_staff'],
    vaiTroCu: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'],
  },
  {
    ma: 'bat_dau_sx', ten: 'Phê duyệt lệnh sản xuất', phanHe: 'Sản xuất',
    moTa: 'Duyệt thủ công lệnh sản xuất sau khi Kỹ thuật cập nhật, phát hành hồ sơ sản xuất. Duyệt xong các khâu sản xuất mới mở.',
    macDinh: ['production_director'], vaiTroCu: ['admin', 'mod_x1', 'mod_x2', 'mod_qc', 'member'],
  },
  {
    ma: 'bat_dau_sx_thieu_ho_so', ten: 'Duyệt lệnh sản xuất khi thiếu hồ sơ kỹ thuật', phanHe: 'Sản xuất',
    moTa: 'Vượt chốt chặn hồ sơ sản xuất. Hệ thống ghi nhận là sản xuất thiếu hồ sơ.',
    macDinh: ['production_director', 'ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'tao_phieu_qc', ten: 'Tạo phiếu QC', phanHe: 'Sản xuất',
    moTa: 'Nút "Tạo phiếu kiểm" ở màn Kiểm hàng: mở form chọn dự án và giai đoạn (Hàng trắng, Hàng sơn, Hoàn thiện, Đóng gói) để tạo phiếu chờ kiểm QC trống. Người được giao quyền này chọn được mọi giai đoạn; kiểm và nghiệm thu vẫn theo bước "Nghiệm thu QC công đoạn".',
    macDinh: ['ceo', 'production_director', 'planning_manager', 'production_manager', 'production_staff', 'qc_manager', 'qc_staff'],
    vaiTroCu: ['admin', 'qc', 'mod_x1', 'mod_x2', 'mod_qc'],
  },
  {
    ma: 'nghiem_thu_qc', ten: 'Nghiệm thu QC công đoạn', phanHe: 'Sản xuất',
    moTa: 'Đánh giá đạt/không đạt cho cấu kiện ở từng công đoạn.',
    macDinh: ['qc_manager', 'qc_staff', 'production_director'], vaiTroCu: ['admin', 'qc', 'mod_qc'],
  },
  {
    ma: 'dong_ncr', ten: 'Xác nhận đóng phiếu không phù hợp (NCR)', phanHe: 'Quản lý dự án',
    moTa: 'Kiểm tra kết quả khắc phục rồi đóng NCR. Còn NCR chưa đóng thì chưa chốt được hồ sơ chất lượng.',
    macDinh: ['qc_manager', 'project_manager'], vaiTroCu: ['admin', 'mod_qc'],
  },
  {
    ma: 'chot_ho_so_cl', ten: 'Chốt hồ sơ chất lượng dự án', phanHe: 'Quản lý dự án',
    moTa: 'Khoá bộ hồ sơ chất lượng khi đủ 100% để bàn giao cho chủ đầu tư.',
    macDinh: ['project_manager', 'ceo'], vaiTroCu: ['admin', 'mod_x1', 'mod_x2'],
  },
  {
    ma: 'duyet_dncc', ten: 'Duyệt đề nghị cung ứng', phanHe: 'Chuỗi cung ứng',
    moTa: 'Đề nghị cung ứng được duyệt mới chuyển sang mua hàng.',
    macDinh: ['production_director'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'gcn_ke_hoach_kiem', ten: 'Đề nghị vật tư - Gia công ngoài (xưởng) — Kế hoạch kiểm phiếu', phanHe: 'Sản xuất',
    moTa: 'Phiếu đề nghị vật tư dùng chung xưởng / gia công ngoài theo BOM do Kế hoạch kiểm số lượng / tiến độ; đạt thì chuyển bước Lập ĐNMH (người được giao bước Lập đề nghị mua hàng xưởng — mặc định Mua hàng).',
    macDinh: ['planning_manager'], vaiTroCu: ['admin', 'mod_x1'],
  },
  {
    ma: 'lap_don_xdt', ten: 'Lập đơn hàng xưởng đối tác', phanHe: 'Xưởng đối tác',
    moTa: 'Lập đơn đặt sản phẩm hoàn chỉnh theo BOQ cho xưởng đối tác (mục BOQ, số lượng, đơn giá, hạn giao, bản vẽ) và trình CEO duyệt. Nhận thông báo khi xưởng nhận / từ chối đơn.',
    macDinh: ['production_director', 'planning_manager', 'purchasing_manager'], vaiTroCu: ['mod_x1', 'mod_x2'],
  },
  {
    ma: 'duyet_don_xdt', ten: 'Duyệt đơn hàng xưởng đối tác — CEO', phanHe: 'Xưởng đối tác',
    moTa: 'CEO duyệt đơn đặt xưởng đối tác trước khi gửi xưởng; trả lại kèm ý kiến để người lập sửa.',
    macDinh: ['ceo'], vaiTroCu: [],
  },
  {
    ma: 'nhan_hang_xdt', ten: 'Nhận hàng, nghiệm thu đơn xưởng đối tác', phanHe: 'Xưởng đối tác',
    moTa: 'Nhận từng đợt hàng xưởng đối tác xuất (kho hoặc công trường): số lượng nhận, số lỗi, kết quả nghiệm thu, biên bản / ảnh.',
    macDinh: ['warehouse_manager', 'production_director', 'project_manager', 'project_lead', 'site_commander'], vaiTroCu: ['mod_x1', 'mod_x2'],
  },
  {
    ma: 'thanh_toan_xdt', ten: 'Ghi nhận thanh toán đơn xưởng đối tác', phanHe: 'Xưởng đối tác',
    moTa: 'Kế toán ghi nhận các lần chi (tạm ứng, thanh toán theo nghiệm thu) để theo dõi công nợ từng đơn.',
    macDinh: ['accountant', 'accountant_staff'], vaiTroCu: ['mod_x2'],
  },
  {
    ma: 'gcn_ceo_duyet', ten: 'Đề nghị vật tư - Gia công ngoài (xưởng) — CEO duyệt ĐNMH', phanHe: 'Sản xuất',
    moTa: 'CEO duyệt đề nghị mua hàng xưởng (lập sau khi Kế hoạch kiểm); duyệt xong mới phát hành đơn đặt hàng cho NCC. CEO có thể trả lại ĐNMH để sửa.',
    macDinh: ['ceo'], vaiTroCu: [],
  },
  {
    ma: 'duyet_yeu_cau_xuat', ten: 'Duyệt phiếu yêu cầu xuất kho — Giám đốc nhà máy', phanHe: 'Chuỗi cung ứng',
    moTa: 'Phiếu yêu cầu xuất kho (tổ trưởng / Kế hoạch lập) do Giám đốc nhà máy duyệt. Duyệt xong thủ kho mới lập phiếu xuất kho và trừ tồn.',
    macDinh: ['production_director'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'duyet_dnmh', ten: 'Duyệt đề nghị mua hàng', phanHe: 'Chuỗi cung ứng',
    moTa: 'ĐNMH đã duyệt mới phát hành được đơn đặt hàng nhà cung cấp.',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'lap_phieu_giao_nhan', ten: 'Tạo phiếu giao nhận chuyển bước', phanHe: 'Sản xuất',
    moTa: 'Nút "Tạo phiếu giao" và "Tạo phiếu nhận" ở màn Giao nhận chuyển bước: lập phiếu giao / nhận trống rồi thêm cấu kiện vào phiếu. Giao cho từng vị trí trong Sửa vị trí hoặc chọn cho nhân sự ở Nhân sự & phân quyền (Chia sẻ quyền hạn).',
    macDinh: ['ceo', 'production_director', 'planning_manager', 'production_manager', 'warehouse_manager'],
    vaiTroCu: ['admin', 'mod_x1', 'mod_x2'],
  },
  {
    ma: 'gui_ncc', ten: 'Gửi NCC', phanHe: 'Chuỗi cung ứng',
    moTa: 'Xác nhận đã gửi đơn đặt hàng cho nhà cung cấp: nút "Xác nhận đã gửi NCC" ở Đơn Đặt Hàng NCC và nút "Gửi NCC" ở tab Đơn đặt hàng (Đề Nghị Vật Tư - Gia Công Ngoài). Giao cho từng vị trí trong Sửa vị trí hoặc chọn cho nhân sự ở Nhân sự & phân quyền (Chia sẻ quyền hạn).',
    macDinh: ['purchasing_manager', 'purchasing_staff'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'kho_nhan_hang', ten: 'Kho xác nhận nhận hàng', phanHe: 'Chuỗi cung ứng',
    moTa: 'Kho kiểm hàng NCC giao, nhập số lượng thực nhận và xác nhận — app cộng tồn, sinh phiếu nhập và phiếu giao nhận. Mua hàng chỉ theo dõi trạng thái đơn.',
    macDinh: ['warehouse_manager'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'lap_dntt', ten: 'ĐNTT — Lập đề nghị thanh toán', phanHe: 'Thanh toán',
    moTa: 'Lập đề nghị thanh toán theo từng PO đã được NCC xác nhận (sau khi có hợp đồng / HĐ nguyên tắc). Bước đầu của chuỗi ĐNTT.',
    macDinh: ['purchasing_manager', 'purchasing_staff'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'dntt_ngan_sach', ten: 'ĐNTT — Kiểm soát ngân sách', phanHe: 'Thanh toán',
    moTa: 'Đối chiếu đề nghị thanh toán với ngân sách dự án.',
    macDinh: ['accountant'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'dntt_ceo', ten: 'ĐNTT — CEO duyệt', phanHe: 'Thanh toán',
    moTa: 'Phê duyệt cuối cùng trước khi chi tiền.',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
  {
    ma: 'dntt_ke_hoach', ten: 'ĐNTT — Lên kế hoạch chi', phanHe: 'Thanh toán',
    moTa: 'Xếp lịch chi theo dòng tiền.',
    macDinh: ['accountant'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'dntt_chi_tien', ten: 'ĐNTT — Chi tiền', phanHe: 'Thanh toán',
    moTa: 'Xác nhận đã chuyển tiền cho nhà cung cấp.',
    macDinh: ['accountant'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'ceo_duyet_ca_nhan', ten: 'CEO duyệt phiếu cá nhân', phanHe: 'Hành chính nhân sự',
    moTa: 'Mọi phiếu lập ở "Quản lý cá nhân" — xin nghỉ phép, đề nghị vật tư thiết bị, đề nghị công tác, đề nghị tạm ứng, đề nghị thanh toán, giải chi — phải được CEO duyệt rồi mới chuyển sang phòng ban xử lý (HCNS, hành chính, kế toán). Riêng tạm ứng / thanh toán / giải chi: kế toán kiểm tra chứng từ, mã chi phí rồi mới trình CEO. Thêm người vào bước này nếu CEO uỷ quyền duyệt.',
    macDinh: ['ceo'], vaiTroCu: [],
  },
  {
    ma: 'cap_thiet_bi', ten: 'Cấp phát thiết bị theo đề nghị', phanHe: 'Hành chính nhân sự',
    moTa: 'Sau khi CEO duyệt, hành chính cấp tài sản trong kho cho người đề nghị.',
    macDinh: ['office_admin', 'hr_manager', 'hr_staff'], vaiTroCu: ['admin'],
  },
  {
    ma: 'chi_tam_ung_cong_tac', ten: 'Chi tạm ứng, thanh toán, giải chi cá nhân và quyết toán công tác', phanHe: 'Thanh toán',
    moTa: 'Kế toán chi tạm ứng, chi đề nghị thanh toán cá nhân, hạch toán giải chi và quyết toán công tác. Sổ thu chi tự ghi theo mã chi phí.',
    macDinh: ['accountant', 'accountant_staff'], vaiTroCu: ['admin', 'mod_x2'],
  },
  {
    ma: 'duyet_bang_luong', ten: 'Duyệt bảng lương', phanHe: 'Hành chính nhân sự',
    moTa: 'Duyệt xong bảng lương được chốt số liệu.',
    macDinh: ['ceo'], vaiTroCu: ['admin'],
  },
];

export interface MaTranDuyet {
  /** buoc -> danh sách mã vai trò và uid người được làm bước đó */
  buoc: Record<string, { vaiTro: string[]; nguoi: string[] }>;
  /** Admin hệ thống có được duyệt thay mọi bước không */
  adminDuocDuyet: boolean;
  capNhatBoi?: string;
  capNhatLuc?: string;
}

export const MA_TRAN_MAC_DINH: MaTranDuyet = {
  // Bước duyệt mặc định của app (coCauMacDinh.ts), bước mới chưa có trong đó thì theo macDinh của bước
  buoc: Object.fromEntries(BUOC_DUYET.map(b => [b.ma, { vaiTro: [...(BUOC_DUYET_MAC_DINH[b.ma] || b.macDinh)], nguoi: [] }])),
  adminDuocDuyet: true,
};

/* ------------------------------------------------------------------
   TÊN MÀN HÌNH — dùng khi hiển thị quyền và chia sẻ quyền
   ------------------------------------------------------------------ */
export const TEN_TAB: Record<string, string> = {
  'my-tasks': 'Công việc của tôi',
  sales: 'Tổng quan kinh doanh',
  'crm-customers': 'Dữ liệu khách hàng',
  customers: 'Tài khoản khách',
  hr: 'Quản lý HCNS',
  'hr-employees': 'Hồ sơ nhân viên',
  'hr-attendance': 'Chấm công & nghỉ phép',
  'hr-business-trip': 'Đề nghị công tác',
  'personal-requests': 'Tạm ứng, thanh toán, giải chi, hoàn ứng cá nhân',
  'hr-payroll': 'Bảng lương',
  'hr-office': 'Hành chính văn phòng',
  'hr-catalog': 'Danh mục tổ chức (phòng ban, chức vụ)',
  'project-registry': 'Dự án',
  'construction-scope': 'Scope thi công',
  'construction-log': 'Nhật ký thi công',
  'construction-progress': 'Tiến độ thi công',
  'site-receipt': 'Giao nhận công trường',
  'quality-dossier': 'Hồ sơ chất lượng',
  'contracts-customer': 'Hợp đồng khách hàng',
  'contracts-supplier': 'Hợp đồng nhà cung cấp',
  'supply-export': 'Xuất Excel tổng hợp chuỗi cung ứng',
  outsourcing: 'Đề nghị vật tư - Gia công ngoài (xưởng)',
  'outsourcing-contracts': 'Hợp đồng NCC gia công ngoài (xưởng)',
  'partner-orders': 'Đơn hàng xưởng đối tác',
  'partner-factories': 'Danh mục xưởng đối tác',
  'partner-production': 'Quản lý sản xuất xưởng đối tác',
  'finance-export': 'Xuất Excel tổng hợp tài chính',
  'production-orders': 'Lệnh sản xuất',
  management: 'Dự án sản xuất',
  stats: 'Thống kê',
  engineering: 'Quản lý kỹ thuật',
  planning: 'Kế hoạch',
  delivery: 'Giao nhận chuyển bước',
  qc: 'Kiểm hàng',
  'qc-kpi': 'KPI chất lượng',
  scanner: 'Quét QR',
  packing: 'Đóng gói',
  loading: 'Lên hàng',
  'printer-station': 'Trạm in',
  'supply-request': 'Đề nghị cung ứng',
  'purchase-request': 'Đề nghị mua hàng',
  'supplier-orders': 'Đơn đặt hàng NCC',
  payment: 'Thanh toán',
  'goods-receipt': 'Giao nhận hàng hoá',
  inventory: 'Kho hàng',
  'finance-transactions': 'Sổ thu chi',
  'finance-receipts': 'Thu theo hợp đồng',
  'finance-payments': 'Chi theo hợp đồng (công nợ NCC)',
  'finance-loans': 'Khoản vay',
  'cash-flow': 'Dòng tiền',
  debts: 'Chi theo hợp đồng (công nợ NCC)',
  budget: 'Ngân sách',
  'financial-report': 'Báo cáo tài chính',
  'materials-catalog': 'Danh mục vật tư',
  suppliers: 'Nhà cung cấp',
  users: 'Nhân sự & phân quyền',
  'data-integrity': 'Kiểm tra đồng bộ',
  'data-translation': 'Bản dịch dữ liệu',
  'loc-hang': 'Lọc hàng',
  'process-guide': 'Hướng dẫn quy trình',
};

export const NHAN_CAP: Record<CapVaiTro, string> = {
  dieu_hanh: 'Điều hành',
  quan_ly: 'Trưởng bộ phận',
  quan_ly_cap_trung: 'Quản lý cấp trung',
  nhan_vien: 'Nhân viên',
};

/**
 * Người làm được quản lý trực tiếp (người duyệt / phụ trách nhân viên): CEO, ban giám đốc và trưởng bộ phận.
 * Admin hệ thống chỉ quản trị phần mềm nên không nằm trong danh sách, trừ khi cũng mang vai trò quản lý.
 */
export const laVaiTroQuanLy = (ma: string) => {
  const v = timVaiTro(ma);
  return !!v && ma !== 'admin' && (v.cap === 'dieu_hanh' || v.cap === 'quan_ly' || v.cap === 'quan_ly_cap_trung');
};

/**
 * Danh sách chọn quản lý trực tiếp, chia nhóm: trưởng bộ phận phụ trách vai trò đã chọn → CEO / ban giám đốc
 * → trưởng bộ phận khác. `rolesCua` lấy mảng roles của một người.
 */
export function nhomQuanLy<T>(ds: T[], rolesCua: (x: T) => string[], vaiTroNhanVien: string[] = []) {
  const trucThuoc = new Set(vaiTroNhanVien.map(m => timVaiTro(m)?.thuoc).filter(Boolean) as string[]);
  const phuTrach: T[] = [], banGD: T[] = [], khac: T[] = [];
  ds.forEach(x => {
    const r = rolesCua(x).filter(laVaiTroQuanLy);
    if (r.length === 0) return;
    if (r.some(m => trucThuoc.has(m))) phuTrach.push(x);
    else if (r.some(m => timVaiTro(m)?.cap === 'dieu_hanh')) banGD.push(x);
    else khac.push(x);
  });
  return [
    { ten: 'Trưởng bộ phận phụ trách', ds: phuTrach },
    { ten: 'CEO / Ban giám đốc', ds: banGD },
    { ten: trucThuoc.size ? 'Trưởng bộ phận khác' : 'Trưởng bộ phận', ds: khac },
  ].filter(n => n.ds.length > 0);
}

/** Tên các vai trò quản lý của một người, để hiện cạnh tên trong danh sách chọn */
export const tenVaiTroQuanLy = (roles: string[]) => roles.filter(laVaiTroQuanLy).map(m => timVaiTro(m)?.tenViet || m).join(', ');

/* ── Vị trí nhân sự (chức vụ trong hồ sơ nhân viên) ──
 * Chức vụ chọn từ danh sách vai trò của hệ thống (Nhân sự & phân quyền) để hồ sơ, tài khoản và phân quyền
 * dùng chung một bộ vị trí. Admin là vai trò quản trị phần mềm nên không phải một vị trí nhân sự.
 */
export const VI_TRI_NHAN_SU = VAI_TRO.filter(v => v.ma !== 'admin');

/* ------------------------------------------------------------------
   VỊ TRÍ HỆ THỐNG DO ADMIN QUẢN LÝ (configs/viTriHeThong)
   - them: vị trí tạo thêm (đủ trường VaiTro, mã bắt đầu 'vt_')
   - sua:  trường đã sửa của vị trí có sẵn (tên, mô tả, cấp, màn hình, quản lý, màu…)
   - xoa:  mã vị trí có sẵn đã xoá (khôi phục được)
   Vai trò cũ (vaiTroCu) của vị trí có sẵn không sửa được vì rules dựa vào đó;
   vị trí tạo thêm chọn một nhóm quyền dữ liệu, không bao giờ là 'admin'.
   ------------------------------------------------------------------ */
export interface CauHinhViTri {
  them: VaiTro[];
  sua: Record<string, Partial<VaiTro>>;
  xoa: string[];
  capNhatBoi?: string;
  capNhatLuc?: string;
}
export const CAU_HINH_VI_TRI_TRONG: CauHinhViTri = { them: [], sua: {}, xoa: [] };

/** Nhóm quyền dữ liệu (vai trò cũ firestore.rules nhận) cho vị trí tạo thêm */
export const NHOM_DU_LIEU: { ma: string; ten: string; moTa: string }[] = [
  { ma: 'member', ten: 'Nhân viên', moTa: 'Quyền ghi cơ bản như nhân viên các bộ phận' },
  { ma: 'mod_x1', ten: 'Dự án / Sản xuất / Kỹ thuật', moTa: 'Ghi dữ liệu dự án, lệnh sản xuất, kỹ thuật' },
  { ma: 'mod_x2', ten: 'Kinh doanh / Mua hàng / Kế toán / Kho', moTa: 'Ghi dữ liệu kinh doanh, cung ứng, thanh toán, kho' },
  { ma: 'mod_qc', ten: 'QC', moTa: 'Ghi dữ liệu kiểm hàng, nghiệm thu QC' },
];
/** Trường của vị trí có sẵn được sửa */
export const TRUONG_SUA_VI_TRI = ['ten', 'tenViet', 'moTa', 'cap', 'tabs', 'quanLy', 'giaoQuyen', 'thuoc', 'mau'] as const;
/** Vị trí bị khoá hoàn toàn (không sửa, không xoá) — chỉ Admin hệ thống, vì rules và mã nguồn dựa vào */
export const VI_TRI_KHOA = ['admin'];
/** Vị trí sửa phân quyền được nhưng không xoá được (xoá sẽ làm người giữ mất toàn bộ quyền) */
export const VI_TRI_KHONG_XOA = ['admin', 'ceo'];
export const MAU_VI_TRI = [
  'bg-slate-200 text-slate-700', 'bg-rose-100 text-rose-700', 'bg-amber-100 text-amber-700', 'bg-emerald-100 text-emerald-700',
  'bg-teal-100 text-teal-700', 'bg-cyan-100 text-cyan-700', 'bg-blue-100 text-blue-700', 'bg-indigo-100 text-indigo-700',
  'bg-violet-100 text-violet-700', 'bg-pink-100 text-pink-700', 'bg-orange-100 text-orange-700',
];

let cauHinhViTriHienTai: CauHinhViTri = CAU_HINH_VI_TRI_TRONG;
let phienBanViTri = 0;
const ngheViTri = new Set<() => void>();
export const layCauHinhViTri = () => cauHinhViTriHienTai;
export const layPhienBanViTri = () => phienBanViTri;
export const ngheThayDoiViTri = (cb: () => void) => { ngheViTri.add(cb); return () => { ngheViTri.delete(cb); }; };
export const laViTriGoc = (ma: string) => VAI_TRO_GOC.some(v => v.ma === ma);

/** Áp cấu hình vào VAI_TRO / MA_VAI_TRO_MOI / VI_TRI_NHAN_SU (giữ tham chiếu mảng) */
export function apDungCauHinhViTri(chLuu?: Partial<CauHinhViTri> | null) {
  // Chưa lưu cấu hình riêng → dùng vị trí mặc định của app (coCauMacDinh.ts)
  const ch: Partial<CauHinhViTri> = chLuu ?? (VI_TRI_MAC_DINH as Partial<CauHinhViTri>);
  const xoa = new Set((ch?.xoa || []).filter(m => !VI_TRI_KHONG_XOA.includes(m)));
  const sua = ch?.sua || {};
  const ds: VaiTro[] = VAI_TRO_GOC.filter(v => !xoa.has(v.ma)).map(v => {
    const s = sua[v.ma] || {};
    const moi: VaiTro = { ...v };
    TRUONG_SUA_VI_TRI.forEach(k => { if (s[k] !== undefined) (moi as any)[k] = s[k]; });
    if (VI_TRI_KHOA.includes(v.ma)) { moi.tabs = '*'; moi.quanLy = '*'; moi.cap = 'dieu_hanh'; }
    return moi;
  });
  const coMa = new Set(ds.map(v => v.ma));
  (ch?.them || []).forEach(v => {
    if (!v?.ma || coMa.has(v.ma) || laViTriGoc(v.ma)) return;
    const cu = (Array.isArray(v.vaiTroCu) ? v.vaiTroCu : []).filter(r => NHOM_DU_LIEU.some(n => n.ma === r));
    ds.push({
      ...v, tuyChinh: true, ten: v.ten || v.tenViet || v.ma, tenViet: v.tenViet || v.ten || v.ma, moTa: v.moTa || '',
      cap: THU_TU_CAP.includes(v.cap) ? v.cap : 'nhan_vien',
      tabs: Array.isArray(v.tabs) ? v.tabs : [], vaiTroCu: cu.length ? cu : ['member'],
      mau: v.mau || MAU_VI_TRI[0],
    });
    coMa.add(v.ma);
  });
  // Bỏ tham chiếu tới vị trí đã xoá
  ds.forEach(v => {
    if (Array.isArray(v.quanLy)) { v.quanLy = v.quanLy.filter(m => coMa.has(m)); if (!v.quanLy.length) v.quanLy = undefined; }
    if (v.thuoc && !coMa.has(v.thuoc)) v.thuoc = undefined;
  });
  VAI_TRO.splice(0, VAI_TRO.length, ...ds);
  MA_VAI_TRO_MOI.clear(); ds.forEach(v => MA_VAI_TRO_MOI.add(v.ma));
  VI_TRI_NHAN_SU.splice(0, VI_TRI_NHAN_SU.length, ...ds.filter(v => v.ma !== 'admin'));
  cauHinhViTriHienTai = { them: ch?.them || [], sua, xoa: Array.from(xoa), capNhatBoi: ch?.capNhatBoi, capNhatLuc: ch?.capNhatLuc };
  phienBanViTri++;
  ngheViTri.forEach(f => f());
}


const boDauVT = (t: string) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/** Hồ sơ cũ ghi chức vụ bằng chữ: đối chiếu sang vị trí (theo tên tiếng Việt hoặc tên vai trò, VD "CEO") */
export function viTriTheoChucVu(chucVu?: string): string {
  const t = boDauVT(chucVu || '');
  if (!t) return '';
  const v = VI_TRI_NHAN_SU.find(x => boDauVT(x.tenViet) === t || boDauVT(x.ten) === t);
  return v ? v.ma : '';
}

// Áp vị trí mặc định của app ngay khi nạp module (trước khi Firestore trả cấu hình đã lưu)
apDungCauHinhViTri(null);
