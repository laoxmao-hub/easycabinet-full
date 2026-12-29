/**
 * ĐẦU MỤC WBS PHÂN BỔ CHO CÔNG TRƯỜNG → ĐỀ NGHỊ VẬT TƯ
 *
 * Scope chỉ phân bổ cho Công trường và Nhà máy (đầu mục cũ "Mua hàng" tính là Công trường). Đầu mục BOQ (lá) của
 * Công trường hiện thông báo ở Đề nghị vật tư cho tới khi có ĐNVT (không bị từ chối) gắn đầu mục đó — lập ở đây hoặc
 * ở Scope thi công đều tính. Quản lý dự án / CHT bấm "Tạo ĐNVT" → phiếu chạy tiếp quy trình mua hàng bình thường.
 */
import { chuanBoPhan, maBOQDayDu, vietTatCongViec } from './projectCodes';
import { chiDuAnPhuTrach, phuTrachDuAn } from './nhanSuDuAn';
import type { DongWBS } from '../components/FormDNVTTheoWBS';

export interface NhomWBSMuaHang {
  projectCode: string;
  projectName: string;
  daChotWBS: boolean;
  tong: number;
  choLap: DongWBS[];
}

/** Người lập ĐNVT / đề nghị thầu phụ từ WBS công trường: QLDA, Chỉ huy trưởng (và admin / mod).
 *  Trưởng BP dự án và CEO là người duyệt nên không lập phiếu. */
export const VAI_TRO_LAP_DNVT_WBS = ['admin', 'mod_x1', 'mod_x2', 'project_lead', 'site_commander'];

export function duocLapDNVTWBS(roles: string[], cfg: any, uid?: string): boolean {
  if (!roles.some(r => VAI_TRO_LAP_DNVT_WBS.includes(r))) return false;
  // QLDA / CHT chỉ lập cho dự án mình được phân bổ
  if (chiDuAnPhuTrach(roles)) return roles.some(r => r === 'project_lead' || r === 'site_commander') && phuTrachDuAn(cfg, uid);
  return true;
}

/** Gom đầu mục WBS (lá) bộ phận Công trường chưa có ĐNVT, theo dự án */
/** dsDNTP: đầu mục đã có đề nghị thầu phụ / đội nhóm còn hiệu lực cũng không cần lập ĐNVT nữa */
export function wbsMuaHangChoLap(boq: any[], dsDNVT: any[], duAn: any[], dsDNTP: any[] = []): NhomWBSMuaHang[] {
  const daCo = new Set<string>();
  dsDNVT.filter(d => d.status !== 'rejected').forEach(d => {
    (d.wbsIds || []).forEach((id: string) => daCo.add(id));
    (d.items || []).forEach((i: any) => { if (i.wbsId) daCo.add(i.wbsId); if (i.maBOQ) daCo.add(`ma:${i.maBOQ}`); });
  });
  dsDNTP.filter(p => p.status !== 'tu_choi').forEach(p => (p.items || []).forEach((i: any) => { if (i.maBOQ) daCo.add(`ma:${i.maBOQ}`); }));
  const theoDuAn = new Map<string, any[]>();
  boq.forEach(b => { if (b.projectCode) theoDuAn.set(b.projectCode, [...(theoDuAn.get(b.projectCode) || []), b]); });
  const kq: NhomWBSMuaHang[] = [];
  theoDuAn.forEach((ds, ma) => {
    const cfg = duAn.find(p => p.projectCode === ma);
    if (!cfg || cfg.isCompleted) return;
    const codes = ds.map(d => String(d.code || ''));
    const la = ds.filter(d => chuanBoPhan(d.boPhan) === 'cong_truong' && !codes.some(c => c !== d.code && c.startsWith(`${d.code}.`)));
    if (!la.length) return;
    const choLap = la.filter(d => !daCo.has(d.id) && !daCo.has(`ma:${maBOQDayDu(ma, d.code, d.tat || vietTatCongViec(d.name))}`))
      .sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }))
      .map(d => ({ id: d.id, projectCode: ma, code: d.code, name: d.name, unit: d.unit, quantity: Number(d.quantity) || 0, tat: d.tat, ghiChu: d.ghiChu || '' }));
    kq.push({ projectCode: ma, projectName: cfg.projectName || ma, daChotWBS: !!cfg.wbsChotBoi, tong: la.length, choLap });
  });
  return kq.sort((a, b) => b.choLap.length - a.choLap.length || a.projectCode.localeCompare(b.projectCode));
}
