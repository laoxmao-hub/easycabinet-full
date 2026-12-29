/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * XOÁ DỰ ÁN KÈM DỮ LIỆU — để không còn phiếu đề nghị vật tư, đề nghị mua hàng… của dự án đã xoá.
 *
 *  - XOA_KEM : hồ sơ và phiếu đề nghị chưa phát sinh tiền / hàng → xoá cùng dự án
 *  - CHAN    : đơn đặt hàng, ĐNTT, thu chi, hợp đồng, giao nhận, kho… → còn thì KHÔNG xoá dự án,
 *              người dùng xử lý (huỷ đơn / chuyển dự án) trước, tránh mất dấu chứng từ tiền và hàng
 *
 * Phiếu "mồ côi" (dự án đã xoá từ bản cũ) dọn bằng donDuLieuMoCoi với cùng nguyên tắc.
 */
import { collection, getDocs, query, where, writeBatch, type DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import { laTrungTam } from './financeCodes';

export const XOA_KEM: Array<{ kho: string; ten: string }> = [
  { kho: 'projectBOQ', ten: 'dòng BOQ' },
  { kho: 'projectDocs', ten: 'hồ sơ bản vẽ / spec' },
  { kho: 'projectTimeline', ten: 'mốc timeline' },
  { kho: 'supplyRequests', ten: 'phiếu đề nghị vật tư' },
  { kho: 'purchaseRequests', ten: 'phiếu đề nghị mua hàng' },
  { kho: 'materialBOM', ten: 'dòng BOM vật tư' },
  { kho: 'scopeLines', ten: 'dòng scope thi công' },
  { kho: 'subcontractRequests', ten: 'đề nghị thầu phụ' },
  { kho: 'rfqRequests', ten: 'yêu cầu báo giá' },
];
export const CHAN: Array<{ kho: string; ten: string }> = [
  { kho: 'purchaseOrders', ten: 'đơn đặt hàng NCC' },
  { kho: 'paymentRequests', ten: 'đề nghị thanh toán' },
  { kho: 'financeTransactions', ten: 'phiếu thu chi' },
  { kho: 'contracts', ten: 'hợp đồng' },
  { kho: 'siteDeliveries', ten: 'phiếu giao nhận công trường' },
  { kho: 'stockTransactions', ten: 'giao dịch kho' },
  { kho: 'packing', ten: 'kiện đóng gói' },
];

const theoDuAn = async (kho: string, ma: string) =>
  (await getDocs(query(collection(db, kho), where('projectCode', '==', ma)))).docs;

export interface DemDuAn { xoa: Array<{ ten: string; so: number }>; chan: Array<{ ten: string; so: number }>; refs: DocumentReference[] }

/** Đếm dữ liệu gắn với một mã dự án */
export async function demDuLieuDuAn(ma: string): Promise<DemDuAn> {
  const xoa: DemDuAn['xoa'] = []; const chan: DemDuAn['chan'] = []; const refs: DocumentReference[] = [];
  for (const k of XOA_KEM) {
    const ds = await theoDuAn(k.kho, ma).catch(() => []);
    if (ds.length) { xoa.push({ ten: k.ten, so: ds.length }); refs.push(...ds.map(d => d.ref)); }
  }
  for (const k of CHAN) {
    // Đơn / ĐNTT đã huỷ, từ chối không giữ dự án lại
    const ds = (await theoDuAn(k.kho, ma).catch(() => [])).filter(d => !['cancelled', 'rejected', 'huy'].includes(String((d.data() as any).status || '')));
    if (ds.length) chan.push({ ten: k.ten, so: ds.length });
  }
  return { xoa, chan, refs };
}

/** Xoá theo lô, bỏ qua tài liệu bị từ chối quyền. Trả về số tài liệu đã xoá. */
export async function xoaTheoLoBoQua(refs: DocumentReference[]): Promise<number> {
  let xong = 0;
  for (let i = 0; i < refs.length; i += 450) {
    const lo = refs.slice(i, i + 450);
    const b = writeBatch(db);
    lo.forEach(r => b.delete(r));
    try {
      await b.commit();
      xong += lo.length;
    } catch {
      // Lô có tài liệu không được phép xoá → xoá riêng từng tài liệu, bỏ qua cái bị chặn
      for (const r of lo) {
        try {
          const b1 = writeBatch(db);
          b1.delete(r);
          await b1.commit();
          xong += 1;
        } catch { /* giữ lại tài liệu không có quyền xoá */ }
      }
    }
  }
  return xong;
}

/** Xoá theo lô (≤ 450 thao tác / lô) */
export async function xoaTheoLo(refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 450) {
    const b = writeBatch(db);
    refs.slice(i, i + 450).forEach(r => b.delete(r));
    await b.commit();
  }
}

export const moTa = (ds: Array<{ ten: string; so: number }>) => ds.map(x => `${x.so} ${x.ten}`).join(', ');

/* ------------------------------------------------------------------ */
/*  Phiếu mồ côi: mang mã dự án không còn trong projectConfigs         */
/* ------------------------------------------------------------------ */
export interface MoCoi { ma: string; so: number; chiTiet: string; biChan: string; refs: DocumentReference[] }

export async function timDuLieuMoCoi(): Promise<MoCoi[]> {
  const conLai = new Set((await getDocs(collection(db, 'projectConfigs'))).docs.map(d => String((d.data() as any).projectCode || '')).filter(Boolean));
  const laMoCoi = (ma: string) => !!ma && !conLai.has(ma) && !laTrungTam(ma);
  const theoMa = new Map<string, { refs: DocumentReference[]; dem: Map<string, number>; chan: Map<string, number> }>();
  const lay = (ma: string) => {
    if (!theoMa.has(ma)) theoMa.set(ma, { refs: [], dem: new Map(), chan: new Map() });
    return theoMa.get(ma)!;
  };
  for (const k of XOA_KEM) {
    const s = await getDocs(collection(db, k.kho)).catch(() => null);
    s?.docs.forEach(d => {
      const ma = String((d.data() as any).projectCode || '');
      if (!laMoCoi(ma)) return;
      const x = lay(ma); x.refs.push(d.ref); x.dem.set(k.ten, (x.dem.get(k.ten) || 0) + 1);
    });
  }
  if (!theoMa.size) return [];
  for (const k of CHAN) {
    const s = await getDocs(collection(db, k.kho)).catch(() => null);
    s?.docs.forEach(d => {
      const v = d.data() as any;
      const ma = String(v.projectCode || '');
      if (!theoMa.has(ma) || ['cancelled', 'rejected', 'huy'].includes(String(v.status || ''))) return;
      const x = theoMa.get(ma)!; x.chan.set(k.ten, (x.chan.get(k.ten) || 0) + 1);
    });
  }
  return [...theoMa.entries()].map(([ma, x]) => ({
    ma, so: x.refs.length, refs: x.refs,
    chiTiet: [...x.dem.entries()].map(([t, n]) => `${n} ${t}`).join(', '),
    biChan: [...x.chan.entries()].map(([t, n]) => `${n} ${t}`).join(', '),
  })).sort((a, b) => a.ma.localeCompare(b.ma));
}
