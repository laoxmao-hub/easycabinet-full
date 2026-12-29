/**
 * TỒN KHO ĐÃ PHÂN BỔ CHO BOM DỰ ÁN — dùng khi công trường đề nghị vật tư / Kế hoạch xưởng xuất kho.
 *
 * Tồn của một vật tư (đúng mã + thương hiệu) được giữ cho các dự án đang chạy:
 *   - dự án có vật tư trong BOM đã phát hành (materialBOM), và/hoặc
 *   - dự án được ghi trên phiếu nhập kho (hàng nhập riêng cho dự án).
 * Phần giữ của mỗi dự án = max(nhu cầu BOM, số đã nhập cho dự án) − số đã xuất kho cho dự án, và không vượt tồn thực. Chỉ phần còn lại
 * (KHẢ DỤNG = tồn − tổng phần giữ) mới được đề nghị xưởng cấp; phần vượt khả dụng phải mua mới theo quy trình.
 *
 * Phiếu xin Kế hoạch cấp đang chờ duyệt / chờ kho xuất (chưa xuất kho) cũng trừ vào khả dụng để không xin trùng.
 *
 * Nhu cầu BOM lấy theo dòng materialBOM (BOM tạm / BOM chính của Kỹ thuật ghi tổng số lượng của dự án).
 */
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { laDongGCN, thuongHieuBom } from './bomDuAn';
import { NGUON_XUAT_XUONG } from './xuatKhoXuong';
import { MA_XUONG } from './loaiKho';
import { khopChuoiThuongHieu, timTonKho, type DongCanDoiChieu, type VatTuKho } from './thuongHieu';

interface DongBomGiu { projectCode: string; code: string; thuongHieu: string; sl: number }

/** Dữ liệu dùng chung cho mọi màn đang mở (một bộ listener) */
let bom: DongBomGiu[] = [];
let xuat = new Map<string, number>();
/** Đã nhập kho gắn dự án: "dự án|mã" → số lượng */
let nhap = new Map<string, number>();
let duAnXong = new Set<string>();
/** Phiếu xin xưởng cấp đang chờ duyệt: mã kho → [{ soPhieu, sl }] */
let choCapXuong = new Map<string, Array<{ soPhieu: string; sl: number }>>();
let sanSang = { bom: false, xuat: false, duAn: false, cho: false };
let soNguoiDung = 0;
let huyNghe: Array<() => void> = [];
const nguoiNghe = new Set<() => void>();
const bao = () => nguoiNghe.forEach(f => f());
const lam = (n: number) => Math.round(n * 1000) / 1000;

let dongStock: any[] = [];
let dongKh: any[] = [];
/** Tính lại lượng xuất/nhập cho dự án từ sổ kho (đọc gộp stockTransactions + kh_stockTransactions) */
function tinhXuatNhap() {
  const mX = new Map<string, number>();
  const mN = new Map<string, number>();
  // Dòng cùng id ở kh_stockTransactions là bản thay thế / đánh dấu đã xoá của dòng ở stockTransactions
  const idsKh = new Set(dongKh.map((x: any) => x.id));
  const rows = [...dongKh, ...dongStock.filter((x: any) => !idsKh.has(x.id))];
  rows.forEach((x: any) => {
    if (x.daXoa) return;
    // Xuất trực tiếp (EXPORT) và xuất theo đề nghị xuất kho (EXPORT_REQUEST) đều trừ phần giữ của dự án nhận
    const m = x.type === 'EXPORT' || x.type === 'EXPORT_REQUEST' ? mX : x.type === 'IMPORT' ? mN : null;
    if (!m) return;
    // Khoá theo ĐÚNG bản ghi vật tư (materialId) như Lịch sử biến động; giao dịch cũ không có materialId thì theo mã
    const ma = x.materialId ? `#${x.materialId}` : String(x.materialCode || '').toUpperCase();
    const dsDA: string[] = [...new Set<string>((x.projectIds?.length ? x.projectIds : x.projectId ? [x.projectId] : []).map((pc: any) => String(pc || '').trim()))]
      .filter(pc => pc && pc !== MA_XUONG && pc !== 'GENERAL');
    if (!ma || ma === '#' || !dsDA.length) return;
    const sl = (Number(x.quantity) || 0) / dsDA.length;
    dsDA.forEach(pc => m.set(`${pc}|${ma}`, (m.get(`${pc}|${ma}`) || 0) + sl));
  });
  xuat = mX; nhap = mN; sanSang.xuat = true; bao();
}

function batDauNghe() {
  huyNghe = [
    onSnapshot(collection(db, 'materialBOM'), s => {
      bom = s.docs.filter(d => !laDongGCN(d.data())).map(d => {
        const x: any = d.data();
        return { projectCode: String(x.projectCode || ''), code: String(x.materialCode || '').toUpperCase(), thuongHieu: thuongHieuBom(x), sl: Number(x.norm) || 0 };
      }).filter(r => r.projectCode && r.code && r.sl > 0);
      sanSang.bom = true; bao();
    }, () => { sanSang.bom = true; bao(); }),
    onSnapshot(collection(db, 'stockTransactions'), s => {
      dongStock = s.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      tinhXuatNhap();
    }, () => { sanSang.xuat = true; bao(); }),
    onSnapshot(collection(db, 'kh_stockTransactions'), s => {
      dongKh = s.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      tinhXuatNhap();
    }, () => { tinhXuatNhap(); }),
    onSnapshot(query(collection(db, 'supplyRequests'), where('nguon', '==', NGUON_XUAT_XUONG)), s => {
      const m = new Map<string, Array<{ soPhieu: string; sl: number }>>();
      s.docs.forEach(d => {
        const x: any = d.data();
        // Chờ Kế hoạch duyệt, hoặc Kế hoạch đã duyệt chờ kho xuất. Phần lấy từ tồn giữ cho dự án khác không trừ lần nữa
        if (x.status !== 'pending' && x.status !== 'cho_xuat_kho') return;
        (x.items || []).forEach((i: any) => {
          const ma = String(i.materialCode || '').toUpperCase();
          const sl = x.status === 'cho_xuat_kho'
            ? (Number(i.slKeHoachDuyet ?? i.nhuCau) || 0) - (Number(i.slTuPhanGiu) || 0)
            : (Number(i.nhuCau) || 0) - (Number(i.slXinPhanGiu) || 0);
          if (!ma || !(sl > 0)) return;
          m.set(ma, [...(m.get(ma) || []), { soPhieu: x.soPhieu || d.id, sl }]);
        });
      });
      choCapXuong = m; sanSang.cho = true; bao();
    }, () => { sanSang.cho = true; bao(); }),
    onSnapshot(collection(db, 'projectConfigs'), s => {
      duAnXong = new Set(s.docs.map(d => d.data() as any).filter(x => x.isCompleted).map(x => String(x.projectCode || '')));
      sanSang.duAn = true; bao();
    }, () => { sanSang.duAn = true; bao(); }),
  ];
}

export interface PhanBoTon {
  /** Vật tư trong kho đúng mã + thương hiệu (mã sẽ xuất) */
  vt?: VatTuKho;
  trangThai: 'khop' | 'khac_thuong_hieu' | 'khong_co';
  khoCo?: string;
  ton: number;
  /** Phần tồn đang giữ cho từng dự án (đã trừ số đã xuất cho dự án); nguon: theo BOM / nhập riêng cho dự án */
  giu: Array<{ projectCode: string; sl: number; nguon: 'bom' | 'nhap' | 'ca_hai' }>;
  tongGiu: number;
  /** Đang chờ Kế hoạch xưởng cấp theo các phiếu xin xưởng cấp chưa duyệt */
  choCap: Array<{ soPhieu: string; sl: number }>;
  tongChoCap: number;
  /** Dự án đang xin (nếu có): phần tồn đang giữ cho CHÍNH dự án này — dự án được dùng phần của mình */
  duAnXin?: string;
  cuaDuAn: number;
  /** Phần giữ cho các dự án KHÁC dự án đang xin */
  tongGiuKhac: number;
  /** Tồn dự án đang xin được dùng = tồn − phần giữ cho dự án khác − phần chờ xưởng cấp
   *  (không có dự án đang xin: tồn tự do = tồn − toàn bộ phần giữ − chờ cấp) */
  khaDung: number;
}

/** Tính tồn khả dụng của một dòng vật tư (mã + Mã / Tên thương hiệu) trên danh mục / kho */
export function tinhPhanBo<T extends VatTuKho>(ds: T[], dong: DongCanDoiChieu, duAnXin?: string): PhanBoTon {
  const kq = timTonKho(ds, dong);
  if (!kq.vt) return { trangThai: kq.trangThai, khoCo: kq.khoCo, ton: 0, giu: [], tongGiu: 0, choCap: [], tongChoCap: 0, duAnXin, cuaDuAn: 0, tongGiuKhac: 0, khaDung: 0 };
  const vt = kq.vt;
  const maVT = String(vt.code).toUpperCase();
  const maGoc = String(dong.materialCode || '').toUpperCase();
  const chuan = (x: any) => String(x ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  /** Dòng BOM ghi theo mã gốc + thương hiệu: vật tư kho là biến thể (cùng tên + quy cách với mã gốc) của đúng thương hiệu đó */
  const laBienTheCua = (maBom: string) => {
    if (maBom === maGoc && maGoc !== maVT) return true;
    const goc = ds.find(v => String(v.code).toUpperCase() === maBom);
    return !!goc && chuan(goc.name) === chuan(vt.name) && chuan(goc.quyCach) === chuan(vt.quyCach);
  };
  const theoDA = new Map<string, { can: number; ma: Set<string> }>();
  bom.forEach(r => {
    if (duAnXong.has(r.projectCode)) return;
    const khop = (r.code === maVT && (!r.thuongHieu || khopChuoiThuongHieu(vt, r.thuongHieu)))
      || (r.code !== maVT && !!r.thuongHieu && khopChuoiThuongHieu(vt, r.thuongHieu) && laBienTheCua(r.code));
    if (!khop) return;
    const g = theoDA.get(r.projectCode) || { can: 0, ma: new Set([maVT]) };
    g.can += r.sl; g.ma.add(r.code);
    theoDA.set(r.projectCode, g);
  });
  /** Khoá sổ kho của một mã: các bản ghi vật tư có mã đó (#id) + giao dịch cũ chỉ ghi mã */
  const idVT = (vt as any).id ? `#${(vt as any).id}` : '';
  const khoaCua = (ma: string): string[] => {
    // Chính vật tư đang xem: chỉ bản ghi này (trùng mã ở bản ghi khác không tính vào)
    if (ma === maVT && idVT) return [idVT, ma];
    const ids = ds.filter(v => String(v.code).toUpperCase() === ma && (v as any).id).map(v => `#${(v as any).id}`);
    return [...ids, ma];
  };
  const tong = (m: Map<string, number>, pc: string, mas: Iterable<string>) =>
    [...new Set([...mas].flatMap(khoaCua))].reduce((a, k) => a + (m.get(`${pc}|${k}`) || 0), 0);
  // Hàng nhập kho ghi dự án (nhập riêng cho dự án) — đúng bản ghi vật tư này
  const khoaVT = khoaCua(maVT);
  const daNhap = new Map<string, number>();
  nhap.forEach((sl, k) => {
    const i = k.indexOf('|');
    const pc = k.slice(0, i), ma = k.slice(i + 1);
    if (!khoaVT.includes(ma) || duAnXong.has(pc)) return;
    daNhap.set(pc, (daNhap.get(pc) || 0) + sl);
    if (!theoDA.has(pc)) theoDA.set(pc, { can: 0, ma: new Set([maVT]) });
  });
  let conTon = kq.ton;
  const giu = [...theoDA.entries()].map(([projectCode, g]) => {
    const da = tong(xuat, projectCode, g.ma);
    const n = daNhap.get(projectCode) || 0;
    const nguon: 'bom' | 'nhap' | 'ca_hai' = g.can > 0 && n > 0 ? 'ca_hai' : g.can > 0 ? 'bom' : 'nhap';
    return { projectCode, sl: lam(Math.max(0, Math.max(g.can, n) - da)), nguon };
  }).filter(x => x.sl > 0)
    // Nhập riêng cho dự án ưu tiên giữ trước, rồi đến nhu cầu BOM lớn hơn; không giữ quá tồn thực
    .sort((a, b) => (a.nguon === 'bom' ? 1 : 0) - (b.nguon === 'bom' ? 1 : 0) || b.sl - a.sl)
    .map(x => { const sl = lam(Math.min(x.sl, Math.max(0, conTon))); conTon -= sl; return { ...x, sl }; })
    .filter(x => x.sl > 0);
  const tongGiu = lam(giu.reduce((a, x) => a + x.sl, 0));
  const choCap = choCapXuong.get(maVT) || [];
  const tongChoCap = lam(choCap.reduce((a, x) => a + x.sl, 0));
  const cuaDuAn = duAnXin ? lam(giu.filter(g => g.projectCode === duAnXin).reduce((a, g) => a + g.sl, 0)) : 0;
  const tongGiuKhac = lam(tongGiu - cuaDuAn);
  return {
    vt, trangThai: kq.trangThai, khoCo: kq.khoCo, ton: kq.ton, giu, tongGiu, choCap, tongChoCap, duAnXin, cuaDuAn, tongGiuKhac,
    khaDung: lam(Math.max(0, kq.ton - tongGiuKhac - tongChoCap)),
  };
}

/** Hook: bật dữ liệu phân bổ (BOM dự án, sổ xuất kho) — trả về cờ đã tải xong; dùng tinhPhanBo để tính */
export function useTonPhanBo(): boolean {
  const [, ve] = useState(0);
  useEffect(() => {
    const f = () => ve(n => n + 1);
    nguoiNghe.add(f);
    if (soNguoiDung++ === 0) batDauNghe();
    return () => {
      nguoiNghe.delete(f);
      if (--soNguoiDung === 0) { huyNghe.forEach(u => u()); huyNghe = []; sanSang = { bom: false, xuat: false, duAn: false, cho: false }; }
    };
  }, []);
  return sanSang.bom && sanSang.xuat && sanSang.duAn && sanSang.cho;
}

/** Diễn giải ngắn phần giữ: "TONY_2 8 · TONY_3 2" (chiDuAnKhac: bỏ dự án đang xin) */
export const moTaGiu = (p: PhanBoTon, toiDa = 3, chiDuAnKhac = false) => {
  const ds = chiDuAnKhac && p.duAnXin ? p.giu.filter(g => g.projectCode !== p.duAnXin) : p.giu;
  return ds.slice(0, toiDa).map(g => `${g.projectCode} ${g.sl}`).join(' · ') + (ds.length > toiDa ? ` · +${ds.length - toiDa} dự án` : '');
};
