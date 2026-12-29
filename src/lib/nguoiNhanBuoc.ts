/**
 * Người nhận thông báo theo BƯỚC trong ma trận phê duyệt (configs/phanQuyenDuyet):
 * vai trò + người được gán cho bước đó, cộng vai trò cũ tương ứng — để thông báo đến đúng người được giao việc
 * (vd thủ kho kiêm mua hàng xưởng có thể mang vai trò khác "warehouse_manager").
 */
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { BUOC_DUYET, MA_TRAN_MAC_DINH, maViTriHienHanh } from './vaiTro';

export async function nguoiNhanBuoc(maBuoc: string, themVaiTro: string[] = []): Promise<{ targetRoles: string[]; targetUsers: string[] }> {
  let ch = MA_TRAN_MAC_DINH.buoc[maBuoc] || { vaiTro: [], nguoi: [] };
  try {
    const s = await getDoc(doc(db, 'configs', 'phanQuyenDuyet'));
    const b = s.exists() ? (s.data() as any)?.buoc?.[maBuoc] : null;
    if (b) ch = { vaiTro: (b.vaiTro || []).map(maViTriHienHanh), nguoi: b.nguoi || [] };
  } catch { /* không đọc được cấu hình: dùng mặc định */ }
  const cu = BUOC_DUYET.find(x => x.ma === maBuoc)?.vaiTroCu || [];
  return { targetRoles: [...new Set([...ch.vaiTro.map(maViTriHienHanh), ...cu, ...themVaiTro])], targetUsers: [...new Set(ch.nguoi)] };
}
