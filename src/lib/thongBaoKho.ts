/**
 * THÔNG BÁO KHO — phiếu yêu cầu xuất (collection `kh_exportproposals`)
 *
 * Mỗi khi có phiếu yêu cầu xuất kho, chức vụ WAREHOUSE MANAGER (Thủ kho) phải nhận
 * được thông báo; admin/mod_x2 vẫn nhận để theo dõi. Tiêu đề/nội dung thông báo lấy
 * trực tiếp từ dữ liệu phiếu (dự án, mã vật tư, số lượng, người yêu cầu, ngày, ghi chú),
 * không lấy theo người đang thao tác.
 */
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/** Vai trò nhận thông báo phiếu yêu cầu xuất: Thủ kho (WAREHOUSE MANAGER, cả mã cũ
 *  nhân viên kho) + admin/mod_x2. Thêm chức danh "Thủ kho" cho tài khoản đặt chức danh tự do. */
export const VAI_TRO_NHAN_YEU_CAU_XUAT = ['warehouse_manager', 'vt_nhan_vien_kho', 'Thủ kho', 'admin', 'mod_x2'];

export interface VatTuYeuCauXuat {
  materialCode?: string;
  materialName?: string;
  name?: string;
  quantity?: number;
  unit?: string;
}

/** Dữ liệu phiếu yêu cầu xuất (kh_exportproposals) dùng để dựng thông báo */
export interface PhieuYeuCauXuat {
  /** Id tài liệu để thông báo bấm vào mở đúng phiếu */
  id?: string;
  /** Collection chứa phiếu (mặc định export_proposals) */
  collection?: string;
  projectCode?: string;
  projectName?: string;
  projectCodes?: string[];
  items?: VatTuYeuCauXuat[];
  /** Người yêu cầu (requestedBy/createdByName của phiếu) */
  requestedBy?: string;
  createdByName?: string;
  /** Ngày yêu cầu — yyyy-mm-dd */
  requestDate?: string;
  notes?: string;
  /** Nhãn xuất phụ trách (đề nghị xuất phụ kiện) */
  exportLabel?: string;
  /** Phiếu có dòng vượt SL BOM của dự án */
  requestOverBom?: boolean;
  /** Số phiếu đề nghị vật tư đã sinh ra phiếu xuất này */
  sourceSupplyRequestCode?: string;
}

const SO_MA_HIEN_THI = 6;
const DO_DAI_GHI_CHU = 120;

const soVN = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/** Dự án của phiếu: 1 dự án → "MÃ (Tên)"; nhiều dự án → "N dự án: MÃ1, MÃ2" */
function moTaDuAn(p: PhieuYeuCauXuat): string {
  const codes = (p.projectCodes && p.projectCodes.length ? p.projectCodes : [p.projectCode || '']).filter(Boolean);
  if (codes.length === 0) return 'chưa chọn dự án';
  if (codes.length === 1) return p.projectName ? `${codes[0]} (${p.projectName})` : codes[0];
  return `${codes.length} dự án: ${codes.slice(0, SO_MA_HIEN_THI).join(', ')}${codes.length > SO_MA_HIEN_THI ? '…' : ''}`;
}

const ngayVN = (iso?: string) =>
  iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '';

/** Tiêu đề + nội dung thông báo dựng từ chính phiếu yêu cầu xuất */
export function noiDungYeuCauXuat(p: PhieuYeuCauXuat): { title: string; content: string } {
  const items = p.items || [];
  const soMa = items.length;
  const dsMa = items
    .slice(0, SO_MA_HIEN_THI)
    .map(i => {
      const ma = i.materialCode || i.materialName || i.name || '';
      if (!ma) return '';
      return i.quantity ? `${ma}×${soVN(i.quantity)}${i.unit ? ` ${i.unit}` : ''}` : ma;
    })
    .filter(Boolean)
    .join(', ');
  const duAn = moTaDuAn(p);
  const nguoi = p.requestedBy || p.createdByName || 'Thành viên';

  const phan: string[] = [];
  phan.push(
    `${nguoi} yêu cầu xuất ${soMa} mã vật tư` +
      (dsMa ? `: ${dsMa}${soMa > SO_MA_HIEN_THI ? `, +${soMa - SO_MA_HIEN_THI} mã` : ''}` : ''),
  );
  phan.push(`dự án ${duAn}`);
  const ngay = ngayVN(p.requestDate);
  if (ngay) phan.push(`ngày ${ngay}`);
  if (p.sourceSupplyRequestCode) phan.push(`từ đề nghị vật tư ${p.sourceSupplyRequestCode}`);
  if (p.exportLabel) phan.push(`nhãn xuất: ${p.exportLabel}`);
  if (p.requestOverBom) phan.push('VƯỢT SL BOM — cần xác nhận riêng');
  const ghiChu = (p.notes || '').trim();
  if (ghiChu) {
    phan.push(`ghi chú: ${ghiChu.length > DO_DAI_GHI_CHU ? `${ghiChu.slice(0, DO_DAI_GHI_CHU)}…` : ghiChu}`);
  }

  const soDuAn = p.projectCodes && p.projectCodes.length > 1 ? `${p.projectCodes.length} dự án` : p.projectCode || 'chưa rõ dự án';
  return {
    title: `Phiếu yêu cầu xuất ${soMa} mã vật tư · ${soDuAn}`,
    content: `${phan.join(' · ')}. Nhấn để duyệt.`,
  };
}

/** Gửi thông báo phiếu yêu cầu xuất tới Thủ kho (WAREHOUSE MANAGER) + admin/mod_x2 */
export async function thongBaoYeuCauXuat(p: PhieuYeuCauXuat): Promise<void> {
  const { title, content } = noiDungYeuCauXuat(p);
  try {
    await addDoc(collection(db, 'notifications'), {
      title,
      content,
      type: 'export_request',
      createdAt: serverTimestamp(),
      targetUsers: [],
      targetRoles: VAI_TRO_NHAN_YEU_CAU_XUAT,
      readBy: [],
      // Mở thẳng tab «Yêu cầu xuất» của Kho Hàng, không chỉ dừng ở trang Kho Hàng
      linkTo: 'inventory?tab=requests',
      ...(p.id ? { refCollection: p.collection || 'export_proposals', refId: p.id } : {}),
    });
  } catch (err) {
    console.warn('Không gửi được thông báo phiếu yêu cầu xuất:', err);
  }
}
