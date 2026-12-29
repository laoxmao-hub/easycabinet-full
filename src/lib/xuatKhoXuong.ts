/**
 * XUẤT KHO XƯỞNG CHO ĐỀ NGHỊ VẬT TƯ CÔNG TRƯỜNG
 *
 * Dòng vật tư (theo Danh mục) được xin xưởng cấp phần tồn KHẢ DỤNG — tồn đúng mã + thương hiệu trừ phần đang giữ cho
 * BOM các dự án (lib/tonPhanBo.ts) — qua một phiếu đề nghị vật tư gửi Kế hoạch xưởng (supplyRequests, nguon
 * 'cong_truong_xuat_xuong'). Kế hoạch xưởng duyệt ở màn Đề nghị vật tư → kho xuất. Phần còn lại phải mua đi tiếp
 * theo quy trình ĐNVT công trường hiện tại (Trưởng BP dự án → CEO → Mua hàng / công trường tự mua).
 *
 * Trên phiếu công trường, mỗi dòng đã tách ghi:
 *   xuatXuong       số lượng chuyển kho xưởng xuất
 *   nhuCauGoc       số lượng đề nghị ban đầu (phiếu tự mua: nhuCau giảm còn phần phải mua để đặt hàng đúng số)
 * Kế hoạch xưởng từ chối, hoặc kho xuất thiếu, thì số chưa xuất được trả lại phần phải mua của phiếu công trường.
 */
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { laDongGCN } from './bomDuAn';
import { soPhieuTiep } from './trangThaiWbs';

export const NGUON_XUAT_XUONG = 'cong_truong_xuat_xuong';

const lam = (n: number) => Math.round(n * 100) / 100;
const maCua = (i: any) => String(i?.materialCode || '').toUpperCase();

/** Mã vật tư trong BOM đã phát hành của dự án */
export async function maTrongBom(projectCode: string): Promise<Set<string>> {
  const s = await getDocs(query(collection(db, 'materialBOM'), where('projectCode', '==', projectCode)));
  return new Set(s.docs.filter(d => !laDongGCN(d.data())).map(d => maCua(d.data())).filter(Boolean));
}

/** Số lượng đề nghị ban đầu của một dòng */
export const nhuCauGocCua = (i: any) => Number(i.nhuCauGoc ?? i.nhuCau) || 0;

/**
 * Dòng được tách sang kho xưởng: vật tư danh mục, ngoài BOM, kho còn tồn ĐÚNG mã + thương hiệu, chưa tách.
 * timTon(dòng) trả về tồn và mã vật tư trong kho khớp thương hiệu (mã sẽ xuất — có thể là mã biến thể thương hiệu).
 */
export function dongXuatXuong(items: any[], timTon: (i: any) => { ton: number; maKho?: string; khacThuongHieu?: boolean; khoCo?: string }, bom: Set<string>) {
  return items.map((i, k) => {
    const ma = maCua(i);
    const t = i.laCungUng || !ma ? { ton: 0 } : timTon(i);
    const maKho = String(t.maKho || ma).toUpperCase();
    const ton = t.ton || 0;
    const trongBom = bom.has(ma) || bom.has(maKho);
    const conCan = lam(nhuCauGocCua(i) - (Number(i.xuatXuong) || 0));
    const duoc = !i.laCungUng && !!ma && !trongBom && ton > 0 && !(Number(i.xuatXuong) > 0) && conCan > 0;
    return { k, ma, maKho, ton, trongBom, khacThuongHieu: !!t.khacThuongHieu, khoCo: t.khoCo || '', sl: duoc ? lam(Math.min(conCan, ton)) : 0 };
  });
}

/** Ghi lại một dòng phiếu công trường theo số lượng kho xưởng xuất */
function apXuatXuong(i: any, xuat: number, tuMua: boolean) {
  const goc = nhuCauGocCua(i);
  const conMua = lam(Math.max(0, goc - xuat));
  const moi: any = { ...i, nhuCauGoc: goc, xuatXuong: lam(xuat), capTuKho: 0, phaiMua: conMua };
  if (tuMua) { moi.nhuCau = conMua; moi.thanhTien = Math.round(conMua * (Number(i.donGia) || 0)); }
  if (xuat <= 0) delete moi.xuatXuong;
  return moi;
}
const tongTien = (items: any[]) => items.reduce((a, i) => a + (Number(i.thanhTien) || 0), 0);

/**
 * Tạo phiếu đề nghị vật tư gửi Kế hoạch xưởng cho các dòng đã chọn, đồng thời giảm phần phải mua của phiếu công trường.
 * Trả về số phiếu mới.
 */
export async function taoPhieuXuatXuong(dn: any, chon: Array<{ k: number; sl: number; ton: number; maKho?: string; phanGiu?: number }>, nguoi: { uid: string; ten: string }) {
  const items: any[] = [...(dn.items || [])];
  const tuMua = dn.loaiDN === 'cong_truong_mua';
  const s = await getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', dn.projectCode)));
  const soPhieu = `DNCC-${dn.projectCode}-${soPhieuTiep(s.docs.map(d => d.data()), `DNCC-${dn.projectCode}-`)}`;
  const dong = chon.filter(c => c.sl > 0).map(c => {
    const i = items[c.k];
    items[c.k] = apXuatXuong(i, c.sl, tuMua);
    // Không chép wbsId / maBOQ: phiếu kho xưởng không giữ đầu mục WBS (đầu mục vẫn thuộc phiếu công trường)
    return {
      // Xuất đúng mã trong kho khớp thương hiệu; maGoc giữ mã của dòng công trường để trả lại khi kho không xuất
      materialCode: c.maKho || i.materialCode, maGoc: i.materialCode, materialName: i.materialName || '', brand: i.brand || '', maThuongHieu: i.maThuongHieu || '',
      unit: i.unit || '', quyCach: i.quyCach || '',
      slBom: 0, nhuCau: c.sl, tonKho: c.ton, capTuKho: c.sl, phaiMua: 0,
      hangMuc: [i.maDong || i.wbsCode, i.congViec].filter(Boolean).join(' · '), dongGoc: c.k,
      // Phần công trường xin dùng từ tồn đang giữ cho dự án khác — chỉ Kế hoạch quyết, phải đề nghị vật tư bù
      ...(c.phanGiu && c.phanGiu > 0 ? { slXinPhanGiu: lam(Math.min(c.phanGiu, c.sl)) } : {}),
    };
  });
  if (!dong.length) throw new Error('Không có dòng nào để xuất kho xưởng.');
  const refPhieuXuong = await addDoc(collection(db, 'supplyRequests'), {
    soPhieu, projectCode: dn.projectCode, projectName: dn.projectName || '', items: dong, status: 'pending',
    nguon: NGUON_XUAT_XUONG, tuDNVTId: dn.id, tuDNVTSo: dn.soPhieu,
    ...(dn.ngayCanGiao ? { ngayCanGiao: dn.ngayCanGiao } : {}),
    ghiChu: `Đề nghị Kế hoạch cấp từ kho cho đề nghị vật tư công trường ${dn.soPhieu} — phần tồn khả dụng (ngoài phần giữ cho các dự án)${dong.some((d: any) => d.slXinPhanGiu > 0) ? '; có dòng xin dùng phần giữ cho dự án khác' : ''}. Kế hoạch duyệt → lập đề nghị xuất kho gửi thủ kho.`,
    createdAt: serverTimestamp(), createdBy: nguoi.uid, createdByName: nguoi.ten,
  });
  await updateDoc(doc(db, 'supplyRequests', dn.id), {
    items, ...(tuMua ? { tongTien: tongTien(items) } : {}),
    phieuXuatXuong: [...(dn.phieuXuatXuong || []), soPhieu],
  });
  await addDoc(collection(db, 'notifications'), {
    type: 'info', title: `Đề nghị cấp từ kho ${soPhieu}`,
    content: `${nguoi.ten} đề nghị Kế hoạch cấp ${dong.length} mã vật tư của ${dn.soPhieu} (dự án ${dn.projectCode}) từ tồn kho — Kế hoạch duyệt và lập đề nghị xuất kho.`,
    targetRoles: ['planning_manager', 'production_director'], targetUsers: [], readBy: [], linkTo: 'supply-request', createdAt: serverTimestamp(),
    refCollection: 'supplyRequests', refId: refPhieuXuong.id,
  }).catch(() => {});
  return soPhieu;
}

/**
 * Trả lại phiếu công trường phần kho xưởng chưa xuất (Kế hoạch từ chối, hoặc kho xuất thiếu).
 * daXuat: số đã xuất theo mã vật tư (bỏ trống = không xuất gì).
 */
export async function traVePhieuCongTruong(phieuXuong: any, daXuat: Map<string, number> = new Map(), lyDo = '') {
  if (!phieuXuong?.tuDNVTId) return 0;
  const ref = doc(db, 'supplyRequests', phieuXuong.tuDNVTId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return 0;
  const dn: any = snap.data();
  const tuMua = dn.loaiDN === 'cong_truong_mua';
  const items: any[] = [...(dn.items || [])];
  const conLai = new Map(daXuat);
  let soDong = 0;
  (phieuXuong.items || []).forEach((x: any) => {
    const i = items[x.dongGoc];
    if (!i || maCua(i) !== String(x.maGoc || x.materialCode || '').toUpperCase()) return;
    const ma = maCua(x);
    const xuat = Math.min(Number(x.nhuCau) || 0, conLai.get(ma) ?? 0);
    conLai.set(ma, (conLai.get(ma) ?? 0) - xuat);
    if (xuat >= (Number(i.xuatXuong) || 0)) return;
    items[x.dongGoc] = apXuatXuong(i, xuat, tuMua);
    soDong++;
  });
  if (!soDong) return 0;
  await updateDoc(ref, { items, ...(tuMua ? { tongTien: tongTien(items) } : {}) });
  if (dn.createdBy) await addDoc(collection(db, 'notifications'), {
    type: 'warning', title: `${dn.soPhieu}: kho xưởng chưa xuất đủ`,
    content: `Phiếu ${phieuXuong.soPhieu} ${lyDo ? `bị từ chối (${lyDo})` : 'xuất thiếu'} — ${soDong} dòng trả lại phần phải mua của ${dn.soPhieu}.`,
    targetRoles: [], targetUsers: [dn.createdBy], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
    refCollection: 'supplyRequests', refId: phieuXuong.tuDNVTId,
  }).catch(() => {});
  return soDong;
}
