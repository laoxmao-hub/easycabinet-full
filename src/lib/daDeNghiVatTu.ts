/**
 * ĐÃ ĐỀ NGHỊ VẬT TƯ (ĐNVT) THEO BOM CỦA DỰ ÁN
 *
 * Gom mọi ĐNVT theo BOM của một dự án chưa bị từ chối — kể cả phiếu đang chờ duyệt, chưa nhập kho —
 * theo mã + thương hiệu. Mỗi ĐNVT gồm phần cấp từ kho (kho xuất cho dự án) và phần phải mua (sang ĐNMH).
 *
 *   BOM tạm  : cần đề nghị = BOM tạm;               cần đặt mua = cần đề nghị − tồn khả dụng
 *   BOM chính: cần đề nghị thêm = BOM chính − đã ĐNVT; cần đặt mua = cần đề nghị thêm − tồn khả dụng
 *   (tồn khả dụng = tồn kho − phần các phiếu đang chờ duyệt dự kiến cấp)
 *
 * Ví dụ: BOM tạm 40, tồn 42 → ĐNVT 40 cấp hết từ kho, không mua (tồn còn 2).
 *        BOM chính 48 → còn cần 8: cấp từ kho 2, cần đặt mua 6.
 *
 * BOM chính thấp hơn số đã ĐNVT (đề nghị theo BOM tạm dư):
 *   - phiếu còn chờ duyệt → nút liên kết sang ĐNVT để điều chỉnh giảm trước khi duyệt;
 *   - phiếu đã duyệt → không thông báo, chỉ không lập thêm.
 *
 * Không tính: phiếu công trường (Scope thi công / WBS), phiếu xin xưởng cấp kho, phiếu bị từ chối.
 */
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { khoaVatTu, nhanThuongHieu } from './thuongHieu';
import { NGUON_XUAT_XUONG } from './xuatKhoXuong';

/** Một ĐNVT góp vào số đã đề nghị: cho = còn chờ duyệt (chưa xuất kho / chưa sang mua) */
export interface PhieuDN { so: string; cho: boolean; id?: string; boi?: string }
export interface DaDeNghi { sl: number; capKho: number; mua: number; phieu: PhieuDN[] }

/** Phiếu chờ duyệt ở bất kỳ bước nào — còn điều chỉnh số lượng được */
export const laDNVTChoDuyet = (s: string) => s === 'pending' || s === 'cho_qlda' || s === 'cho_ceo';

const lam = (n: number) => Math.round(n * 1000) / 1000;

/** ĐNVT công trường (Scope thi công / WBS) — đi luồng riêng, không trừ vào BOM nhà máy */
export const laDNVTCongTruong = (d: any) => !!d?.loaiDN || d?.nguon === 'thi_cong' || d?.nguon === 'wbs_cong_truong';

/** Gom ĐNVT theo BOM của dự án: khoá mã + thương hiệu → tổng số lượng đã đề nghị và các phiếu */
export function gomDaDNVT(ds: any[], projectCode: string): Map<string, DaDeNghi> {
  const m = new Map<string, DaDeNghi>();
  if (!projectCode) return m;
  ds.forEach(dn => {
    if (dn.projectCode !== projectCode || dn.status === 'rejected' || dn.nguon === NGUON_XUAT_XUONG || laDNVTCongTruong(dn)) return;
    (dn.items || []).forEach((i: any) => {
      if (!i.materialCode) return;
      const k = khoaVatTu(i.materialCode, nhanThuongHieu(i.maThuongHieu, i.brand));
      const cu = m.get(k) || { sl: 0, capKho: 0, mua: 0, phieu: [] };
      const sl = Number(i.nhuCau) || 0;
      const cap = Math.min(sl, Number(i.capTuKho) || 0);
      cu.sl = lam(cu.sl + sl);
      cu.capKho = lam(cu.capKho + cap);
      cu.mua = lam(cu.mua + (i.phaiMua != null ? Number(i.phaiMua) || 0 : sl - cap));
      if (!cu.phieu.some(x => x.so === dn.soPhieu)) cu.phieu.push({ so: dn.soPhieu, cho: laDNVTChoDuyet(dn.status), id: dn.id, boi: dn.createdBy });
      m.set(k, cu);
    });
  });
  return m;
}

/**
 * Tìm số đã đề nghị cho một dòng BOM: đúng mã + thương hiệu trước.
 * Phiếu cũ chưa ghi thương hiệu (hoặc BOM chưa ghi) — thường gặp khi BOM tạm chưa có cột thương hiệu,
 * BOM cập nhật mới bổ sung — thì gộp theo mã; mã chỉ có một dòng BOM thì gộp cả khi phiếu ghi thương hiệu khác cách viết.
 * Như vậy vật tư đã đề nghị rồi không bị đề nghị lại khi Kỹ thuật cập nhật BOM.
 */
export function timDaDNVT(daDN: Map<string, DaDeNghi>, ma: string, thuongHieu: string, motDongTheoMa: boolean): DaDeNghi | undefined {
  const dung = daDN.get(khoaVatTu(ma, thuongHieu));
  if (dung) return dung;
  const MA = String(ma || '').toUpperCase();
  const coTH = !!String(thuongHieu || '').trim();
  let gop: DaDeNghi | undefined;
  daDN.forEach((v, k) => {
    const [kMa, kTh] = k.split('|');
    if (kMa !== MA) return;
    if (!motDongTheoMa && coTH && String(kTh || '').trim()) return;
    gop = gop || { sl: 0, capKho: 0, mua: 0, phieu: [] };
    gop.sl = lam(gop.sl + v.sl);
    gop.capKho = lam(gop.capKho + v.capKho);
    gop.mua = lam(gop.mua + v.mua);
    v.phieu.forEach(x => { if (!gop!.phieu.some(y => y.so === x.so)) gop!.phieu.push(x); });
  });
  return gop;
}

/** Nghe ĐNVT của một dự án (dùng ở màn Kỹ thuật khi xem BOM chính) */
export function useDaDNVT(projectCode: string): Map<string, DaDeNghi> {
  const [m, setM] = useState<Map<string, DaDeNghi>>(new Map());
  useEffect(() => {
    if (!projectCode) { setM(new Map()); return; }
    return onSnapshot(
      query(collection(db, 'supplyRequests'), where('projectCode', '==', projectCode)),
      snap => setM(gomDaDNVT(snap.docs.map(d => ({ id: d.id, ...d.data() })), projectCode)),
      () => setM(new Map()),
    );
  }, [projectCode]);
  return m;
}

/**
 * Tồn đã được các phiếu đang chờ duyệt (chưa xuất kho) dự kiến cấp, theo mã kho —
 * trừ ra khỏi tồn để hai phiếu không cùng trông vào một lượng tồn.
 */
export function gomGiuTon(ds: any[]): Map<string, number> {
  const m = new Map<string, number>();
  ds.forEach(dn => {
    if (!['pending', 'cho_qlda', 'cho_ceo'].includes(dn.status) || dn.nguon === NGUON_XUAT_XUONG) return;
    (dn.items || []).forEach((i: any) => {
      const ma = String(i.maKho || i.materialCode || '').toUpperCase();
      const c = Number(i.capTuKho) || 0;
      if (ma && c > 0) m.set(ma, lam((m.get(ma) || 0) + c));
    });
  });
  return m;
}

/** Nghe mọi ĐNVT để tính tồn đang được giữ (dùng ở màn Kỹ thuật) */
export function useGiuTon(batDau: boolean): Map<string, number> {
  const [m, setM] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!batDau) return;
    return onSnapshot(collection(db, 'supplyRequests'), snap => setM(gomGiuTon(snap.docs.map(d => d.data()))), () => setM(new Map()));
  }, [batDau]);
  return m;
}

/**
 * Dòng BOM chính mà số đã ĐNVT vượt BOM chính (đề nghị theo BOM tạm dư) và còn phiếu chờ duyệt để điều chỉnh.
 * Phiếu đã duyệt hết thì bỏ qua — không thông báo.
 */
export function duDNVTChoDieuChinh<T extends { materialCode: string; thuongHieu?: string; slChinh?: any; giaCongNgoai?: boolean }>(
  ds: T[], daDN: Map<string, DaDeNghi>,
): Array<T & { daDN: number; du: number; phieuCho: PhieuDN[] }> {
  const demMa = new Map<string, number>();
  ds.forEach(d => demMa.set(d.materialCode, (demMa.get(d.materialCode) || 0) + 1));
  const kq: Array<T & { daDN: number; du: number; phieuCho: PhieuDN[] }> = [];
  ds.forEach(d => {
    if (d.giaCongNgoai) return;
    const da = timDaDNVT(daDN, d.materialCode, d.thuongHieu || '', demMa.get(d.materialCode) === 1);
    const du = lam((da?.sl || 0) - (Number(d.slChinh) || 0));
    const phieuCho = (da?.phieu || []).filter(p => p.cho && p.id);
    if (du > 0 && phieuCho.length) kq.push({ ...d, daDN: da!.sl, du, phieuCho });
  });
  return kq;
}

/** Liên kết mở ĐNVT ở chế độ điều chỉnh theo BOM chính */
export const lienKetDieuChinhDNVT = (id: string) => `supply-request?id=${encodeURIComponent(id)}&dieuChinh=1`;
