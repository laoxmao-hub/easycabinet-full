/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from './AuthContext';
import { db } from './firebase';

/**
 * PHÂN QUYỀN THEO VAI TRÒ
 *
 * Hệ vai trò mới chạy song song với vai trò cũ (admin, mod_x1, mod_x2, mod_qc,
 * member) chứ không thay thế, vì firestore.rules chỉ nhận vai trò cũ và không
 * được sửa rules từ mã nguồn. Cách làm:
 *
 *  - Hồ sơ người dùng lưu `role` = một vai trò cũ (để rules chấp nhận) và
 *    `roles` = vai trò cũ tương ứng + mã vai trò mới. Rules chỉ kiểm tra vai trò
 *    cũ nên vẫn chạy; app đọc mã vai trò mới để quyết định menu và quyền duyệt.
 *  - Người dùng cũ chưa gán vai trò mới vẫn chạy theo cách cũ, không ai bị khoá.
 *
 * Ba lớp quyền:
 *  1. Menu được vào   — theo vai trò, cộng thêm quyền được cấp trên chia sẻ.
 *  2. Bước phê duyệt  — theo ma trận lưu ở configs/phanQuyenDuyet, admin/CEO sửa.
 *  3. Quản lý cấp dưới — trưởng bộ phận thêm/bớt nhân viên trong phạm vi của mình.
 */

import {
  BUOC_DUYET, MA_TRAN_MAC_DINH, VAI_TRO, apDungCauHinhViTri, layPhienBanViTri, maViTriHienHanh, ngheThayDoiViTri, timVaiTro, vaiTroMoiCua,
  type MaTranDuyet,
} from './vaiTro';

export * from './vaiTro';

/* ------------------------------------------------------------------
   VỊ TRÍ HỆ THỐNG — cấu hình admin (configs/viTriHeThong), nghe một lần cho cả app
   ------------------------------------------------------------------ */
let daNgheViTri = false;
function batDauNgheViTri() {
  if (daNgheViTri) return;
  daNgheViTri = true;
  onSnapshot(doc(db, 'configs', 'viTriHeThong'),
    s => apDungCauHinhViTri(s.exists() ? (s.data() as any) : null),
    err => console.error('Lỗi tải vị trí hệ thống:', err));
}
/** Trả về số phiên bản danh sách vị trí — component gọi hook này sẽ vẽ lại khi admin sửa vị trí */
export function useViTriHeThong(): number {
  batDauNgheViTri();
  return useSyncExternalStore(ngheThayDoiViTri, layPhienBanViTri);
}

/* ------------------------------------------------------------------
   ĐỌC MA TRẬN PHÊ DUYỆT
   ------------------------------------------------------------------ */

/** Đọc ma trận phê duyệt, thiếu bước nào thì lấy mặc định */
export function useMaTranDuyet(): MaTranDuyet {
  const [mt, setMt] = useState<MaTranDuyet>(MA_TRAN_MAC_DINH);
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'configs', 'phanQuyenDuyet'),
      snap => {
        const d = snap.exists() ? (snap.data() as Partial<MaTranDuyet>) : {};
        const gop: Record<string, { vaiTro: string[]; nguoi: string[] }> = { ...MA_TRAN_MAC_DINH.buoc, ...(d.buoc || {}) };
        // Đổi mã vị trí đã gộp (vd vt_nhan_vien_kho → warehouse_manager) để bước đã lưu vẫn khớp người dùng mới
        const buoc = Object.fromEntries(Object.entries(gop).map(([k, b]) => [k, {
          vaiTro: Array.from(new Set((b?.vaiTro || []).map(maViTriHienHanh))),
          nguoi: b?.nguoi || [],
        }]));
        setMt({
          ...MA_TRAN_MAC_DINH,
          ...d,
          buoc,
          adminDuocDuyet: d.adminDuocDuyet ?? true,
        });
      },
      err => console.error('Lỗi tải ma trận phê duyệt:', err)
    );
    return () => unsub();
  }, []);
  return mt;
}

/* ------------------------------------------------------------------
   3. HOOK DÙNG TRONG MÀN HÌNH
   ------------------------------------------------------------------ */

export function useQuyen() {
  const { roles, user, userProfile } = useAuth();
  const maTran = useMaTranDuyet();
  const pbViTri = useViTriHeThong();

  return useMemo(() => {
    const vaiTro = vaiTroMoiCua(roles);
    const laCeo = vaiTro.includes('ceo');
    // Vị trí đã chọn tường minh ở trang Nhân sự (gồm cả 'admin' nếu được chọn kèm)
    const viTriChon: string[] = Array.isArray((userProfile as any)?.viTriChon) ? (userProfile as any).viTriChon : [];
    // Admin hệ thống: vai trò 'admin' (cũ hay mới đều cùng mã). CEO cũng mang
    // vai trò cũ 'admin' để rules cho phép, nhưng tính riêng — trừ khi được chọn
    // tường minh cả Admin lẫn CEO ở trang Nhân sự.
    const laAdmin = roles.includes('admin') && (!laCeo || viTriChon.includes('admin'));
    const heMoi = vaiTro.length > 0;
    const quyenThem: string[] = Array.isArray(userProfile?.quyenThem) ? userProfile.quyenThem : [];

    const tabDuoc = new Set<string>(['my-tasks']);
    let toanBo = laAdmin;
    vaiTro.forEach(m => {
      const v = timVaiTro(m);
      if (!v) return;
      if (v.tabs === '*') toanBo = true;
      else v.tabs.forEach(t => tabDuoc.add(t));
      if (v.quanLy) tabDuoc.add('users');
    });
    quyenThem.filter(q => !q.startsWith('duyet:')).forEach(t => tabDuoc.add(t));
    // Được chia sẻ quyền "Tạo phiếu giao nhận chuyển bước" thì mở màn Giao nhận chuyển bước
    if (quyenThem.includes('duyet:lap_phieu_giao_nhan') || quyenThem.includes('delivery')) tabDuoc.add('delivery');
    // Màn Công nợ cũ ('debts') đã thay bằng Thu / Chi theo hợp đồng + Khoản vay: cấu hình vị trí cũ vẫn mở được màn mới
    if (tabDuoc.has('debts')) ['finance-receipts', 'finance-payments', 'finance-loans'].forEach(t => tabDuoc.add(t));
    if (tabDuoc.has('cash-flow')) tabDuoc.add('finance-loans');

    /** Menu: người đã có vai trò mới đi theo bảng vai trò, người cũ đi theo vai trò cũ */
    /** Tài khoản xưởng đối tác (người ngoài): chỉ các màn của vai trò, không xem quy trình nội bộ */
    const chiDoiTac = !toanBo && vaiTro.length > 0 && vaiTro.every(v => v === 'xuong_doi_tac');
    const duocVaoTab = (tab: string, vaiTroCuCuaTab: readonly string[] = []) => {
      if (chiDoiTac) return tab === 'my-tasks' || tabDuoc.has(tab);
      if (toanBo || tab === 'my-tasks' || tab === 'process-guide') return true;
      if (!heMoi) return vaiTroCuCuaTab.some(r => roles.includes(r)) || tabDuoc.has(tab);
      // 'management' là cùng màn đơn hàng sản xuất ở thanh điều hướng điện thoại
      if (tab === 'management') return tabDuoc.has('production-orders');
      return tabDuoc.has(tab);
    };

    /**
     * Bước phê duyệt:
     *  - Mọi vị trí (kể cả CEO) đi theo ma trận phê duyệt; CEO mặc định nằm ở các bước cuối.
     *  - Admin hệ thống duyệt được khi ma trận bật "admin được duyệt".
     *  - Người đã có vai trò mới: theo ma trận + quyền được cấp trên chia sẻ.
     *  - Người cũ chưa gán vai trò mới: giữ quy tắc cũ.
     */
    const duocDuyet = (maBuoc: string) => {
      if (laAdmin) return maTran.adminDuocDuyet;
      const b = BUOC_DUYET.find(x => x.ma === maBuoc);
      if (!b) return false;
      const cauHinh = maTran.buoc[maBuoc] || { vaiTro: [], nguoi: [] };
      // Người được thêm cụ thể trong ma trận phê duyệt luôn có quyền, kể cả tài khoản chưa gán vị trí mới
      if (user?.uid && cauHinh.nguoi.includes(user.uid)) return true;
      // Người dùng hệ vai trò cũ vẫn dùng được quyền được chia sẻ ở Nhân sự & phân quyền
      if (!heMoi) return b.vaiTroCu.some(r => roles.includes(r)) || quyenThem.includes(`duyet:${maBuoc}`);
      if (vaiTro.some(v => cauHinh.vaiTro.includes(v))) return true;
      // Màn Giao nhận chuyển bước ('delivery') đã chia sẻ từ trước cũng tính là quyền tạo phiếu giao nhận
      return quyenThem.includes(`duyet:${maBuoc}`) || (maBuoc === 'lap_phieu_giao_nhan' && quyenThem.includes('delivery'));
    };
    // Ai được giao bước "Tạo phiếu giao nhận chuyển bước" (theo vị trí hay chia sẻ) đều mở màn Giao nhận chuyển bước
    if (duocDuyet('lap_phieu_giao_nhan')) tabDuoc.add('delivery');

    /** Vai trò mà người này được gán cho người khác */
    const vaiTroGanDuoc: string[] = (() => {
      if (laAdmin) return VAI_TRO.map(v => v.ma);
      const s = new Set<string>();
      vaiTro.forEach(m => {
        const q = timVaiTro(m)?.quanLy;
        if (q === '*') VAI_TRO.forEach(v => s.add(v.ma));
        else q?.forEach(x => s.add(x));
      });
      return Array.from(s);
    })();
    const quanLyToanBo = laAdmin || vaiTro.some(m => timVaiTro(m)?.quanLy === '*');
    /** Sắp xếp tổ chức: gán quản lý trực tiếp cho mọi người — admin, CEO, Office Admin */
    const suaToChuc = quanLyToanBo || vaiTro.includes('office_admin');

    /**
     * Duyệt đơn của một người (nghỉ phép, đề nghị thiết bị): chặn ở quản lý trực tiếp.
     *  - Đơn có quản lý trực tiếp: chỉ đúng người đó duyệt (CEO và admin vẫn duyệt thay được).
     *  - Đơn chưa có quản lý trực tiếp: theo bước dự phòng trong ma trận phê duyệt.
     */
    const coTheDuyetDon = (don: { quanLyUid?: string; taoUid?: string }, buocDuPhong: string) => {
      if (laCeo) return true;
      if (laAdmin && maTran.adminDuocDuyet) return true;
      if (don.taoUid && don.taoUid === user?.uid) return false; // không tự duyệt đơn của mình
      if (don.quanLyUid) return don.quanLyUid === user?.uid;
      return duocDuyet(buocDuPhong);
    };
    /**
     * Phiếu cá nhân (nghỉ phép, vật tư thiết bị, công tác, tạm ứng, thanh toán, giải chi): CEO duyệt.
     * Không theo quản lý trực tiếp, không theo quyền "admin được duyệt" — chỉ CEO hoặc người CEO
     * thêm vào bước "ceo_duyet_ca_nhan" trong ma trận phê duyệt (uỷ quyền). Không tự duyệt phiếu của mình (trừ CEO).
     */
    const coTheDuyetCaNhan = (don: { taoUid?: string }) => {
      if (laCeo) return true;
      if (don.taoUid && don.taoUid === user?.uid) return false;
      const ch = maTran.buoc['ceo_duyet_ca_nhan'] || { vaiTro: ['ceo'], nguoi: [] };
      if (user?.uid && ch.nguoi.includes(user.uid)) return true;
      if (vaiTro.some(v => ch.vaiTro.includes(v))) return true;
      return laAdmin && ch.vaiTro.includes('admin');
    };
    const giaoQuyenDuoc = quanLyToanBo || vaiTro.some(m => timVaiTro(m)?.giaoQuyen);

    return {
      vaiTro, heMoi, laAdmin, laCeo, toanBo, tabDuoc, quyenThem, maTran,
      duocVaoTab, duocDuyet, vaiTroGanDuoc, quanLyToanBo, giaoQuyenDuoc, suaToChuc, coTheDuyetDon, coTheDuyetCaNhan,
      suaMaTranDuoc: laCeo || laAdmin,
    };
  }, [roles, user, userProfile, maTran, pbViTri]);
}
