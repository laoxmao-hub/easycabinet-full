/**
 * DUYỆT PO / BÁO GIÁ 2 BÊN — dùng cho NCC đã ký hợp đồng nguyên tắc.
 * Lưu bản PO / báo giá có xác nhận của NCC vào contractFiles, ghi duyet2Ben lên đơn đặt hàng.
 * Đủ 2 bên: đơn đang "Đã gửi NCC" chuyển "NCC đã xác nhận", báo người lập ĐNTT.
 */
import { addDoc, collection, deleteDoc, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { TepChoLuu } from './chungTuKho';
import type { HopDong } from './hopDong';
import type { DuyetHaiBen } from './trangThaiMuaHang';

export async function luuDuyetHaiBen(po: any, d: DuyetHaiBen, tepMoi: TepChoLuu[], hd: HopDong | null, nguoi: string) {
  const daLuu: Array<{ id: string; ten: string; type: string }> = [];
  try {
    for (const t of tepMoi) {
      const r = await addDoc(collection(db, 'contractFiles'), {
        dataUrl: t.dataUrl, ten: t.ten, type: t.type, nhom: 'po_duyet_2_ben',
        soPO: po.soPO || '', poId: po.id, soHD: hd?.soHD || '', createdBy: nguoi, createdAt: serverTimestamp(),
      });
      daLuu.push({ id: r.id, ten: t.ten, type: t.type });
    }
    const moi: DuyetHaiBen = { ...d, tep: [...(d.tep || []), ...daLuu] };
    const du = !!(moi.benMua && moi.ncc && moi.tep!.length);
    await updateDoc(doc(db, 'purchaseOrders', po.id), {
      duyet2Ben: moi,
      ...(du && po.status === 'sent' ? { status: 'confirmed', capNhatLuc: serverTimestamp() } : {}),
    });
    if (du && !(po.duyet2Ben?.benMua && po.duyet2Ben?.ncc && (po.duyet2Ben.tep || []).length)) {
      await addDoc(collection(db, 'notifications'), {
        title: `${po.soPO} đã duyệt 2 bên · lập ĐNTT`,
        content: `${moi.loai === 'bao_gia' ? 'Báo giá' : 'PO'} ${po.soPO} của ${po.supplierName} (${(Number(po.tongTien) || 0).toLocaleString('vi-VN')} đ, dự án ${po.projectCode}) đã được bên mua duyệt và NCC xác nhận theo hợp đồng nguyên tắc ${hd?.soHD || ''}. Lập đề nghị thanh toán.`,
        type: 'info', targetRoles: ['purchasing_manager', 'purchasing_staff', 'accountant'], targetUsers: [], readBy: [],
        linkTo: 'payment', createdAt: serverTimestamp(),
      }).catch(() => {});
    }
    return { du, tep: moi.tep! };
  } catch (e) {
    for (const t of daLuu) await deleteDoc(doc(db, 'contractFiles', t.id)).catch(() => {});
    throw e;
  }
}

/** Nội dung một tệp xác nhận (data URL) */
export async function docTepDuyet(id: string): Promise<string> {
  const s = await getDoc(doc(db, 'contractFiles', id));
  return s.exists() ? String((s.data() as any).dataUrl || '') : '';
}
