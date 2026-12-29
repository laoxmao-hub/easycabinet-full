/**
 * KẾ HOẠCH CẤP VẬT TƯ TỪ KHO CHO CÔNG TRƯỜNG
 *
 * Quy trình:
 *  1. Công trường lập ĐNVT. Vật tư kho còn tồn KHÔNG dùng cho dự án nào (khả dụng) → đề nghị Kế hoạch cấp
 *     (phiếu supplyRequests nguon 'cong_truong_xuat_xuong', lib/xuatKhoXuong.ts). Vật tư không tồn → quy trình mua đã có.
 *  2. Kế hoạch duyệt phiếu đó → lập ĐỀ NGHỊ XUẤT KHO (export_proposals, boPhanLap 'ke_hoach') → Giám đốc nhà máy duyệt → thủ kho lập phiếu xuất.
 *     Kế hoạch được quyền cho xuất cả phần tồn đang GIỮ cho dự án khác (BOM / nhập riêng) — khi đó dòng ghi dungPhanGiu
 *     và bắt buộc đề nghị vật tư bù lại cho dự án bị lấy.
 *  3. Thủ kho duyệt xuất (tab Xuất kho) → phiếu Kế hoạch chuyển "Đã duyệt", hệ thống lập ĐNVT BÙ cho từng dự án bị lấy
 *     (supplyRequests loai 'bu_vat_tu', chờ duyệt như đề nghị thường → xuất phần có sẵn / mua phần thiếu).
 *     Thủ kho từ chối → số lượng trả lại phần phải mua của phiếu công trường.
 */
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { soPhieuTiep } from './trangThaiWbs';
import { traVePhieuCongTruong } from './xuatKhoXuong';
import type { PhanBoTon } from './tonPhanBo';

export interface PhanGiu { projectCode: string; sl: number }
const lam = (n: number) => Math.round(n * 100) / 100;
const tongPhanGiu = (ds?: PhanGiu[]) => lam((ds || []).reduce((a, x) => a + (Number(x.sl) || 0), 0));

/**
 * Chia phần vượt khả dụng vào phần giữ của các dự án KHÁC (lớn trước).
 * Trả về [] khi không vượt; phần không chia hết (thiếu tồn) không ghi.
 */
export function chiaPhanGiu(pb: PhanBoTon, sl: number, khaDung: number, duAn: string): PhanGiu[] {
  let can = lam(sl - khaDung);
  if (!(can > 0)) return [];
  const kq: PhanGiu[] = [];
  [...pb.giu].filter(g => g.projectCode !== duAn).sort((a, b) => b.sl - a.sl).forEach(g => {
    if (!(can > 0)) return;
    const lay = lam(Math.min(can, g.sl));
    if (lay > 0) { kq.push({ projectCode: g.projectCode, sl: lay }); can = lam(can - lay); }
  });
  return kq;
}

export interface DongKeHoachDuyet {
  /** chỉ số dòng trên phiếu xin cấp */
  k: number;
  sl: number;
  dungPhanGiu: PhanGiu[];
}

/** Kế hoạch duyệt phiếu xin cấp từ kho → lập đề nghị xuất kho gửi thủ kho */
export async function keHoachYeuCauXuatKho(dn: any, dong: DongKeHoachDuyet[], nguoi: { uid: string; ten: string; email: string }, ghiChu = '') {
  const items: any[] = [...(dn.items || [])];
  const chon = dong.filter(d => d.sl > 0);
  if (!chon.length) throw new Error('Chưa có dòng nào cho xuất.');
  const goc = dn.tuDNVTId ? await getDoc(doc(db, 'supplyRequests', dn.tuDNVTId)).catch(() => null) : null;
  const dnGoc: any = goc && goc.exists() ? goc.data() : null;
  const dongXuat = chon.map(d => {
    const i = items[d.k];
    return {
      name: i.materialName || '', materialName: i.materialName || '', materialCode: i.materialCode || '',
      maThuongHieu: i.maThuongHieu || '', brand: i.brand || '', unit: i.unit || '', quyCach: i.quyCach || '',
      quantity: lam(d.sl), projectCode: dn.projectCode, projectName: dn.projectName || '',
      note: [i.hangMuc, dnGoc?.soPhieu || dn.tuDNVTSo].filter(Boolean).join(' · '),
      ...(d.dungPhanGiu.length ? { dungPhanGiu: d.dungPhanGiu } : {}),
      dongDNCC: d.k,
    };
  });
  const ref = await addDoc(collection(db, 'export_proposals'), {
    projectCode: dn.projectCode, projectName: dn.projectName || '', projectCodes: [dn.projectCode],
    items: dongXuat,
    notes: [`Kế hoạch cấp cho công trường theo ${dn.soPhieu}${dn.tuDNVTSo ? ` (ĐNVT ${dn.tuDNVTSo})` : ''}`, ghiChu.trim()].filter(Boolean).join(' — '),
    issuedToUserId: dnGoc?.createdBy || dn.createdBy || null,
    issuedToName: dnGoc?.createdByName || dn.createdByName || null,
    status: 'pending',
    boPhanLap: 'ke_hoach', boPhanLapTen: 'Kế hoạch',
    requestedBy: nguoi.ten, createdByName: nguoi.ten, createdByEmail: nguoi.email, createdByUid: nguoi.uid,
    tuDNCCId: dn.id, tuDNCCSo: dn.soPhieu, tuDNVTId: dn.tuDNVTId || null, tuDNVTSo: dn.tuDNVTSo || null,
    createdAt: serverTimestamp(),
  });
  // Ghi lại số Kế hoạch duyệt trên phiếu xin cấp; dòng bị giảm / bỏ trả phần chưa cấp về phải mua của phiếu công trường
  const daDuyet = new Map<string, number>();
  const itemsMoi = items.map((i, k) => {
    const d = chon.find(x => x.k === k);
    const sl = d ? lam(d.sl) : 0;
    const ma = String(i.materialCode || '').toUpperCase();
    daDuyet.set(ma, lam((daDuyet.get(ma) || 0) + sl));
    return { ...i, slKeHoachDuyet: sl, slTuPhanGiu: d ? tongPhanGiu(d.dungPhanGiu) : 0, ...(d?.dungPhanGiu.length ? { dungPhanGiu: d.dungPhanGiu } : {}) };
  });
  await updateDoc(doc(db, 'supplyRequests', dn.id), {
    items: itemsMoi, status: 'cho_xuat_kho', deNghiXuatKhoId: ref.id,
    keHoachDuyetBoi: nguoi.ten, keHoachDuyetLuc: serverTimestamp(),
    approvedByName: nguoi.ten,
  });
  const giam = items.some((i, k) => lam(Number(i.nhuCau) || 0) > lam(chon.find(x => x.k === k)?.sl || 0));
  let traLai = 0;
  if (giam) traLai = await traVePhieuCongTruong(dn, daDuyet, '').catch(() => 0);
  const coPhanGiu = chon.some(d => d.dungPhanGiu.length);
  await addDoc(collection(db, 'notifications'), {
    type: 'export_request', title: `Kế hoạch đề nghị xuất kho cho ${dn.projectCode}`,
    content: `${nguoi.ten} (Kế hoạch) duyệt ${dn.soPhieu} — đề nghị xuất ${chon.length} mã cho công trường ${dn.projectCode}${coPhanGiu ? ', có dùng phần tồn giữ cho dự án khác (sẽ lập ĐNVT bù)' : ''}. Chờ Giám đốc nhà máy duyệt, sau đó thủ kho lập phiếu xuất kho.`,
    targetRoles: ['admin', 'production_director', 'warehouse_manager', 'mod_x2'], targetUsers: [], readBy: [], linkTo: 'inventory?tab=requests', createdAt: serverTimestamp(),
    refCollection: 'export_proposals', refId: ref.id,
  }).catch(() => {});
  return { id: ref.id, traLai };
}

/**
 * Sau khi thủ kho duyệt xuất một đề nghị có dungPhanGiu: lập ĐNVT bù lại cho từng dự án bị lấy phần giữ.
 * Trả về các số phiếu bù đã lập.
 */
export async function taoDeNghiBuLai(req: any, maPhieuXuat: string): Promise<string[]> {
  const theoDuAn = new Map<string, Array<{ it: any; sl: number }>>();
  (req.items || []).forEach((it: any) => (it.dungPhanGiu || []).forEach((g: PhanGiu) => {
    if (!g.projectCode || !(Number(g.sl) > 0)) return;
    theoDuAn.set(g.projectCode, [...(theoDuAn.get(g.projectCode) || []), { it, sl: lam(Number(g.sl)) }]);
  }));
  const so: string[] = [];
  for (const [pc, ds] of theoDuAn) {
    const s = await getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', pc)));
    const soPhieu = `DNCC-${pc}-${soPhieuTiep(s.docs.map(d => d.data()), `DNCC-${pc}-`)}`;
    const duAnLay = req.projectCode || '';
    const refBu = await addDoc(collection(db, 'supplyRequests'), {
      soPhieu, projectCode: pc, projectName: '',
      items: ds.map(({ it, sl }) => ({
        materialCode: it.materialCode || '', materialName: it.materialName || it.name || '', brand: it.brand || '', maThuongHieu: it.maThuongHieu || '',
        unit: it.unit || '', quyCach: it.quyCach || '', slBom: 0, nhuCau: sl, tonKho: 0, capTuKho: 0, phaiMua: sl,
        ghiChu: `Bù phần đã cho ${duAnLay} dùng (${maPhieuXuat})`,
      })),
      status: 'pending', loai: 'bu_vat_tu', buChoDuAn: pc, buTuDuAn: duAnLay, tuPhieuXuat: maPhieuXuat, tuDeNghiXuatId: req.id || '',
      ghiChu: `ĐNVT bù lại: Kế hoạch (${req.createdByName || ''}) cho dự án ${duAnLay} dùng phần tồn giữ cho ${pc} — phiếu xuất ${maPhieuXuat}.`,
      createdAt: serverTimestamp(), createdBy: req.createdByUid || req.issuedToUserId || '', createdByName: req.createdByName || 'Kế hoạch',
    });
    so.push(soPhieu);
    await addDoc(collection(db, 'notifications'), {
      type: 'warning', title: `ĐNVT bù ${soPhieu} cho ${pc}`,
      content: `Kho đã xuất phần tồn giữ cho ${pc} sang dự án ${duAnLay} theo duyệt của Kế hoạch. Đã lập ${soPhieu} để bù lại — duyệt ở Đề nghị vật tư.`,
      targetRoles: ['planning_manager', 'production_director', 'project_manager'], targetUsers: req.createdByUid ? [req.createdByUid] : [], readBy: [],
      linkTo: 'supply-request', createdAt: serverTimestamp(),
      refCollection: 'supplyRequests', refId: refBu.id,
    }).catch(() => {});
  }
  return so;
}

/** Thủ kho duyệt / từ chối đề nghị xuất kho của Kế hoạch → cập nhật phiếu xin cấp gốc (và phiếu công trường khi từ chối) */
export async function capNhatPhieuCapSauKho(req: any, ketQua: 'approved' | 'rejected', nguoiKho: string, lyDo = '', maPhieuXuat = '') {
  if (!req?.tuDNCCId) return;
  const ref = doc(db, 'supplyRequests', req.tuDNCCId);
  const s = await getDoc(ref);
  if (!s.exists()) return;
  const dn: any = { id: s.id, ...s.data() };
  if (ketQua === 'approved') {
    await updateDoc(ref, { status: 'approved', approvedAt: serverTimestamp(), khoDuyetBoi: nguoiKho, maPhieuXuat });
    const goc = dn.tuDNVTId ? await getDoc(doc(db, 'supplyRequests', dn.tuDNVTId)).catch(() => null) : null;
    const nguoiLap = goc && goc.exists() ? (goc.data() as any).createdBy : '';
    if (nguoiLap) await addDoc(collection(db, 'notifications'), {
      type: 'info', title: `${dn.soPhieu}: kho đã xuất`, content: `Kho đã xuất ${maPhieuXuat} cấp vật tư cho ${dn.tuDNVTSo || dn.projectCode} theo đề nghị của Kế hoạch.`,
      targetRoles: [], targetUsers: [nguoiLap], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
      refCollection: 'supplyRequests', refId: dn.tuDNVTId || dn.id,
    }).catch(() => {});
  } else {
    await updateDoc(ref, { status: 'rejected', approvedAt: serverTimestamp(), lyDoTuChoi: `Kho từ chối: ${lyDo}`, khoDuyetBoi: nguoiKho });
    await traVePhieuCongTruong(dn, new Map(), `kho từ chối${lyDo ? `: ${lyDo}` : ''}`).catch(() => 0);
  }
}
