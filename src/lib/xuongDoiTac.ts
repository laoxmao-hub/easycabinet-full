/**
 * PHÂN HỆ XƯỞNG ĐỐI TÁC — đặt sản phẩm hoàn chỉnh, đóng gói theo BOQ cho xưởng đối tác cùng dùng hệ thống.
 *
 * Bên mình KHÔNG quản lý công đoạn sản xuất của xưởng, nhưng quản lý dữ liệu cấu kiện như xưởng mình:
 * cấu kiện (projectConfigs/{dự án}/modules), 3D, tem, mã QR, đóng gói (packing), lên hàng (loading / PKL).
 *
 * Luồng:
 *   1. Lập đơn (bước "lap_don_xdt"): dự án → mục BOQ, SL, đơn giá đặt, hạn giao, điều khoản, bản vẽ → trình duyệt.
 *   2. CEO duyệt (bước "duyet_don_xdt") → đơn gửi xưởng (guiXuong); trả lại thì người lập sửa trình lại.
 *   3. Xưởng nhận đơn (cam kết ngày giao) hoặc từ chối.
 *   4. Bên mình gán cấu kiện vào từng mục BOQ của đơn (module.xuongDoiTac = { id, ten, donId, soDon, dongId }).
 *      Xưởng in tem / QR, đóng gói, lên hàng bằng chính các màn Lệnh sản xuất, Đóng gói, Lên hàng, Quét QR
 *      — tài khoản xưởng chỉ thấy cấu kiện gắn xưởng mình.
 *   5. Bên mình nhận hàng theo phiếu lên hàng (PKL) (bước "nhan_hang_xdt"): từng cấu kiện đạt / lỗi.
 *      Mọi cấu kiện của mọi mục nhận đạt → đơn hoàn thành.
 *   6. Nghiệm thu mỗi mục = giá trị mục × cấu kiện nhận đạt / tổng cấu kiện của mục. Công nợ = nghiệm thu (+VAT) − đã trả.
 *
 * Giá trị đơn tính vào kiểm soát ngân sách BOQ theo mục WBS (lib/nganSachWBS).
 * Cô lập dữ liệu ở máy chủ cần admin cập nhật firestore.rules (docs/de-xuat-firestore-rules.md mục 4).
 */
import { addDoc, collection, deleteField, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { getModuleInstances, type ProjectEntry } from '../types';
import { useAuth } from './AuthContext';
import { useQuyen } from './phanQuyen';
import { useEffect, useMemo, useState } from 'react';
import { db } from './firebase';
import { nguoiNhanBuoc } from './nguoiNhanBuoc';

export const COL_XUONG = 'xuongDoiTac';
export const COL_DON_XUONG = 'donXuongDoiTac';
export const VAI_TRO_DOI_TAC = 'xuong_doi_tac';

export interface TaiKhoanXuong { uid: string; ten: string; email: string }
export interface XuongDoiTac {
  id: string; ma: string; ten: string; mst?: string; diaChi?: string; nguoiLienHe?: string; sdt?: string; email?: string;
  nangLuc?: string; trangThai: 'hoat_dong' | 'ngung'; taiKhoan: TaiKhoanXuong[];
}

export interface TepDon { id: string; name: string; fileId: string; size?: number }
/** Tệp hồ sơ kỹ thuật gửi xưởng: ai tải lên, lúc nào */
export interface TepHS extends TepDon { boi: string; luc: string }
/** Các phần hồ sơ kỹ thuật gửi xưởng đối tác — như hồ sơ sản xuất của Lệnh sản xuất xưởng mình */
export const PHAN_HS_XDT = [
  { key: 'mo_hinh_3d', ten: 'Bản vẽ 3D', goiY: 'Mô hình .glb / .gltf xem trong app' },
  { key: 'shop', ten: 'Shop drawings', goiY: 'Bản vẽ thi công, PDF' },
  { key: 'assembly', ten: 'Bản vẽ lắp ráp', goiY: 'Bản vẽ lắp từng cấu kiện' },
  { key: 'checklist', ten: 'Checklist', goiY: 'Danh sách cấu kiện, kiểm tra' },
  { key: 'bom', ten: 'BOM', goiY: 'Chi tiết, phụ kiện, vật tư' },
  { key: 'cnc', ten: 'File CNC', goiY: 'File máy CNC' },
  { key: 'khac', ten: 'Tài liệu khác', goiY: 'Spec, mẫu màu, hướng dẫn' },
] as const;
export interface DongDon {
  id: string;
  /** Mục BOQ gốc */
  wbsCode: string; maBOQ: string; ten: string; dvt: string;
  sl: number; donGia: number; ghiChu?: string;
}
/** Kết quả nhận một cấu kiện (khoá: `${moduleId}|${instanceIndex}`) */
export interface NhanCK { kq: 'dat' | 'loi'; luc: string; boi: string; pkl: string; ghiChu?: string }
/** Gắn trên module (cấu kiện) của dự án */
export interface TheXuong { id: string; ten: string; donId: string; soDon: string; dongId: string }
export interface ThanhToanDon { id: string; ngay: string; soTien: number; ghiChu?: string; boi: string }
export interface NhatKy { luc: string; boi: string; noiDung: string }

export type TrangThaiDon = 'nhap' | 'cho_duyet' | 'tra_lai' | 'cho_xuong' | 'xuong_tu_choi' | 'dang_sx' | 'hoan_thanh' | 'huy';
export interface DonXuong {
  id: string; soDon: string; projectCode: string; projectName: string; xuongId: string; xuongTen: string;
  dong: DongDon[]; hanGiao: string; noiGiao: 'kho' | 'cong_truong'; diaChiGiao?: string;
  vat: number; tamUngPT: number; dieuKhoan?: string; ghiChu?: string; tep: TepDon[];
  trangThai: TrangThaiDon; lapBoi: string; lapUid?: string; lapLuc: string;
  trinhLuc?: string; duyet?: { boi: string; luc: string; yKien?: string }; lyDoTraLai?: string;
  xuongNhan?: { boi: string; luc: string; hanCamKet: string; ghiChu?: string }; lyDoTuChoi?: string;
  /** Nhận hàng từng cấu kiện (theo phiếu lên hàng) */
  /** Hồ sơ kỹ thuật cho xưởng (như hồ sơ sản xuất của xưởng mình), theo phần — PHAN_HS_XDT */
  hoSoKT?: Record<string, TepHS[]>;
  nhanCK?: Record<string, NhanCK>; bienBanNhan?: Array<{ pkl: string; boi: string; luc: string; ghiChu?: string; tep: TepDon[] }>;
  thanhToan: ThanhToanDon[]; nhatKy: NhatKy[];
  /** Vượt ngân sách BOQ khi trình */
  vuotNS?: any[]; lyDoVuotNS?: string;
}

export const NHAN_TT_DON: Record<TrangThaiDon, { ten: string; cls: string }> = {
  nhap: { ten: 'Nháp', cls: 'bg-slate-100 text-slate-600' },
  cho_duyet: { ten: 'Chờ CEO duyệt', cls: 'bg-amber-100 text-amber-700' },
  tra_lai: { ten: 'Bị trả lại', cls: 'bg-rose-100 text-rose-700' },
  cho_xuong: { ten: 'Chờ xưởng nhận', cls: 'bg-blue-100 text-blue-700' },
  xuong_tu_choi: { ten: 'Xưởng từ chối', cls: 'bg-rose-100 text-rose-700' },
  dang_sx: { ten: 'Đang sản xuất', cls: 'bg-indigo-100 text-indigo-700' },
  hoan_thanh: { ten: 'Hoàn thành', cls: 'bg-emerald-100 text-emerald-700' },
  huy: { ten: 'Đã huỷ', cls: 'bg-slate-100 text-slate-500' },
};

const so = (v: any) => Number(v) || 0;
const lam3 = (n: number) => Math.round(n * 1000) / 1000;
export const homNay = () => new Date().toISOString().slice(0, 10);

export const tongDon = (d: Pick<DonXuong, 'dong'>) => Math.round(d.dong.reduce((a, x) => a + so(x.sl) * so(x.donGia), 0));

/* ------------------------------------------------------------------ */
/*  CẤU KIỆN CỦA ĐƠN (từ module dự án gắn thẻ xuongDoiTac)              */
/* ------------------------------------------------------------------ */
export interface CKDon {
  key: string; entry: ProjectEntry; idx: number; dongId: string;
  /** QC lắp ráp hoàn thiện (qcFinish của instance) — xưởng đối tác bỏ QC công đoạn */
  qc?: 'pass' | 'fail'; qcBoi?: string; qcGhiChu?: string;
  dongGoi: boolean; lenHang: boolean; pkl: string; xe: string; nhan?: NhanCK;
  /** Cấu kiện lỗi đã được xưởng giao lại trên phiếu khác */
  giaoLai?: boolean;
}
export const theXuongCua = (e: any): TheXuong | undefined => e?.xuongDoiTac;

/** Các cấu kiện (từng chiếc) của một đơn */
export function cauKienDon(d: Pick<DonXuong, 'id' | 'nhanCK'>, entries: ProjectEntry[]): CKDon[] {
  const ds: CKDon[] = [];
  entries.filter(e => theXuongCua(e)?.donId === d.id).forEach(e => {
    const the = theXuongCua(e)!;
    const inst = getModuleInstances(e);
    const mang = inst.length ? inst : Array.from({ length: Math.max(1, so(e.quantity)) }, (_, k) => ({ instanceIndex: k + 1 } as any));
    mang.forEach((x: any) => {
      const key = `${e.id}|${x.instanceIndex}`;
      const li = x.loadInfo;
      // Cấu kiện lỗi xưởng làm lại, lên phiếu khác → chờ nhận lại
      const nh = d.nhanCK?.[key];
      const nhan = nh?.kq === 'loi' && li?.pklCode && li.pklCode !== nh.pkl ? undefined : nh;
      ds.push({
        key, entry: e, idx: x.instanceIndex, dongId: the.dongId,
        qc: x.qcFinish?.status === 'pass' || x.qcFinish?.status === 'fail' ? x.qcFinish.status : undefined, qcBoi: x.qcFinish?.by, qcGhiChu: x.qcFinish?.notes,
        dongGoi: x.packStatus === 'done' || !!li, lenHang: !!li, pkl: li?.pklCode || '', xe: li?.vehicleInfo || '', nhan, giaoLai: nhan !== nh,
      });
    });
  });
  return ds;
}

/** Thống kê cấu kiện theo dòng đơn */
export function thongKeDong(d: DonXuong, cks: CKDon[]) {
  const m = new Map<string, { tong: number; qcDat: number; qcLoi: number; dongGoi: number; lenHang: number; dat: number; loi: number; choNhan: number }>();
  d.dong.forEach(x => m.set(x.id, { tong: 0, qcDat: 0, qcLoi: 0, dongGoi: 0, lenHang: 0, dat: 0, loi: 0, choNhan: 0 }));
  cks.forEach(c => {
    const r = m.get(c.dongId); if (!r) return;
    r.tong++; if (c.qc === 'pass') r.qcDat++; else if (c.qc === 'fail') r.qcLoi++; if (c.dongGoi) r.dongGoi++; if (c.lenHang) r.lenHang++;
    if (c.nhan?.kq === 'dat') r.dat++; else if (c.nhan?.kq === 'loi') r.loi++; else if (c.lenHang) r.choNhan++;
  });
  return m;
}

/** Tiến độ theo giá trị (0–100): QC hoàn thiện · đóng gói · lên hàng · nhận đạt — mỗi mục tính theo tỉ lệ cấu kiện */
export function tienDo(d: DonXuong, cks: CKDon[]) {
  const t = tongDon(d) || 1;
  const tk = thongKeDong(d, cks);
  const pt = (k: 'qcDat' | 'dongGoi' | 'lenHang' | 'dat') => Math.round(d.dong.reduce((a, x) => {
    const r = tk.get(x.id)!; return a + (r.tong ? so(x.sl) * so(x.donGia) * r[k] / r.tong : 0);
  }, 0) / t * 100);
  return { qc: pt('qcDat'), dongGoi: pt('dongGoi'), lenHang: pt('lenHang'), nhan: pt('dat'), soCK: cks.length, chuaGan: d.dong.filter(x => !tk.get(x.id)!.tong).length };
}

/** Công nợ: nghiệm thu (giá trị mục × cấu kiện nhận đạt / tổng cấu kiện mục, +VAT) − đã thanh toán */
export function congNo(d: DonXuong, cks: CKDon[]) {
  const tk = thongKeDong(d, cks);
  const truocVat = d.dong.reduce((a, x) => { const r = tk.get(x.id)!; return a + (r.tong ? so(x.sl) * so(x.donGia) * r.dat / r.tong : 0); }, 0);
  const nghiemThu = Math.round(truocVat * (1 + so(d.vat) / 100));
  const daTra = Math.round((d.thanhToan || []).reduce((a, x) => a + so(x.soTien), 0));
  const tongVat = Math.round(tongDon(d) * (1 + so(d.vat) / 100));
  return { tongVat, nghiemThu, daTra, conNo: nghiemThu - daTra, tamUng: Math.round(tongVat * so(d.tamUngPT) / 100) };
}

/** Cấu kiện đã lên hàng chưa nhận, gom theo phiếu lên hàng */
export function choNhanTheoPKL(cks: CKDon[]) {
  const m = new Map<string, CKDon[]>();
  cks.filter(c => c.lenHang && !c.nhan).forEach(c => m.set(c.pkl, [...(m.get(c.pkl) || []), c]));
  return m;
}

export const treHan = (d: DonXuong) => ['cho_xuong', 'dang_sx'].includes(d.trangThai) && !!d.hanGiao && (d.xuongNhan?.hanCamKet || d.hanGiao) < homNay();

/** Đơn còn hiệu lực (tính vào số đã đặt của mục BOQ và ngân sách) */
export const donHieuLuc = (d: Pick<DonXuong, 'trangThai'>) => !['huy', 'xuong_tu_choi'].includes(d.trangThai);

/** Số lượng đã đặt xưởng theo mục WBS (trừ đơn đang sửa) */
export function daDatTheoMuc(ds: DonXuong[], projectCode: string, boQua?: string) {
  const m = new Map<string, number>();
  ds.filter(d => d.projectCode === projectCode && d.id !== boQua && donHieuLuc(d))
    .forEach(d => d.dong.forEach(x => m.set(x.wbsCode, lam3((m.get(x.wbsCode) || 0) + so(x.sl)))));
  return m;
}

/* ------------------------------------------------------------------ */
/*  ĐỌC DỮ LIỆU                                                         */
/* ------------------------------------------------------------------ */
/** Tài khoản xưởng đối tác (không phải admin / CEO) — chỉ đọc dữ liệu của xưởng mình */
export function useLaDoiTac() {
  const { roles, user } = useAuth();
  const quyen = useQuyen();
  return { laDoiTac: roles.includes(VAI_TRO_DOI_TAC) && !quyen.toanBo, uid: user?.uid || '' };
}

/**
 * Danh mục xưởng. Tài khoản xưởng chỉ truy vấn xưởng có uid của mình (truy vấn khớp rules đề xuất
 * ở docs/de-xuat-firestore-rules.md — rules không cho đọc cả collection).
 */
export function useXuongDoiTac(bat: boolean = true) {
  const { laDoiTac, uid } = useLaDoiTac();
  const [ds, setDs] = useState<XuongDoiTac[]>([]);
  useEffect(() => {
    // Chưa cần dùng (vd người nội bộ ở App chỉ cần phạm vi khi là tài khoản xưởng) → không đọc
    if (!bat) { setDs([]); return; }
    if (laDoiTac && !uid) return;
    const q = laDoiTac ? query(collection(db, COL_XUONG), where('uids', 'array-contains', uid)) : collection(db, COL_XUONG);
    return onSnapshot(q,
      s => setDs(s.docs.map(d => ({ id: d.id, taiKhoan: [], trangThai: 'hoat_dong', ...(d.data() as any) } as XuongDoiTac)).sort((a, b) => a.ma.localeCompare(b.ma))),
      err => console.error('Lỗi tải xưởng đối tác:', err));
  }, [bat, laDoiTac, uid]);
  return ds;
}

/** Phạm vi dữ liệu của tài khoản xưởng đối tác: id xưởng + uid các tài khoản xưởng; null với người nội bộ */
export interface PhamViXuong { ids: string[]; uids: string[] }
export function usePhamViXuong(): PhamViXuong | null {
  const { laDoiTac } = useLaDoiTac();
  // Người nội bộ không bị lọc theo xưởng → không đọc danh mục xưởng (tránh lỗi quyền khi mở app)
  const ds = useXuongDoiTac(laDoiTac);
  return useMemo(() => laDoiTac
    ? { ids: ds.map(x => x.id), uids: [...new Set(ds.flatMap(x => (x.taiKhoan || []).map(t => t.uid)))] }
    : null, [laDoiTac, ds]);
}
/** Cấu kiện trong phạm vi xưởng (con đi theo mẹ) */
export function locCauKienXuong(entries: ProjectEntry[], pv: PhamViXuong | null): ProjectEntry[] {
  if (!pv) return entries;
  const ids = new Set(pv.ids);
  const me = new Set(entries.filter(e => ids.has(theXuongCua(e)?.id || '')).map(e => e.id));
  return entries.filter(e => me.has(e.id) || (!!e.parentId && me.has(e.parentId)));
}
/** Phiếu đóng gói / lên hàng trong phạm vi xưởng */
export const trongPhamViXuong = (p: any, pv: PhamViXuong | null) => !pv || pv.ids.includes(p?.xuongDoiTacId) || pv.uids.includes(p?.ownerId) || pv.uids.includes(p?.createdById);

/** Đơn xưởng. Tài khoản xưởng chỉ truy vấn đơn đã gửi xưởng mình (guiXuong) */
export function useDonXuong() {
  const { laDoiTac } = useLaDoiTac();
  const dsXuong = useXuongDoiTac(laDoiTac);
  const idXuong = laDoiTac ? dsXuong.map(x => x.id).slice(0, 30).join(',') : '';
  const [ds, setDs] = useState<DonXuong[]>([]);
  const [dangTai, setDangTai] = useState(true);
  const [loi, setLoi] = useState('');
  useEffect(() => {
    if (laDoiTac && !idXuong) { setDs([]); return; }
    const q = laDoiTac
      ? query(collection(db, COL_DON_XUONG), where('xuongId', 'in', idXuong.split(',')), where('guiXuong', '==', true))
      : collection(db, COL_DON_XUONG);
    return onSnapshot(q, s => {
      setDs(s.docs.map(d => ({ id: d.id, dong: [], tep: [], thanhToan: [], nhatKy: [], vat: 8, tamUngPT: 0, ...(d.data() as any) } as DonXuong))
        .sort((a, b) => String(b.lapLuc || '').localeCompare(String(a.lapLuc || ''))));
      setLoi('');
      setDangTai(false);
    }, err => {
      console.error('Lỗi tải đơn xưởng đối tác:', err);
      setLoi((err as any)?.code === 'permission-denied' ? 'permission-denied' : String((err as any)?.message || 'error'));
      setDangTai(false);
    });
  }, [laDoiTac, idXuong]);
  return { ds, dangTai, loi };
}

/* ------------------------------------------------------------------ */
/*  GHI DỮ LIỆU                                                         */
/* ------------------------------------------------------------------ */
const luc = () => new Date().toISOString();
const ghiNK = (d: DonXuong, boi: string, noiDung: string): NhatKy[] => [...(d.nhatKy || []), { luc: luc(), boi, noiDung }];

/** Tải lên / gỡ tệp hồ sơ kỹ thuật của đơn; xưởng được báo khi có tệp mới */
export async function capNhatHoSoKT(d: DonXuong, phan: string, ds: TepHS[], ten: string, xuong?: XuongDoiTac) {
  const cu = d.hoSoKT?.[phan] || [];
  const them = ds.filter(t => !cu.some(x => x.id === t.id));
  const bot = cu.filter(t => !ds.some(x => x.id === t.id));
  const tenPhan = PHAN_HS_XDT.find(x => x.key === phan)?.ten || phan;
  await updateDoc(doc(db, COL_DON_XUONG, d.id), {
    [`hoSoKT.${phan}`]: ds,
    nhatKy: ghiNK(d, ten, `${them.length ? `Tải lên ${them.length} tệp` : `Gỡ ${bot.length} tệp`} hồ sơ kỹ thuật · ${tenPhan}${them.length ? `: ${them.map(t => t.name).join(', ')}` : ''}`),
  });
  if (them.length && (d as any).guiXuong) await bao(`${d.soDon} · hồ sơ kỹ thuật mới · ${tenPhan}`,
    `${ten} tải lên ${them.map(t => t.name).join(', ')}. Xem ở Quản lý sản xuất xưởng đối tác.`, { users: uidXuong(xuong) });
}

async function bao(title: string, content: string, dich: { buoc?: string; users?: string[] }) {
  const n = dich.buoc ? await nguoiNhanBuoc(dich.buoc) : { targetRoles: [], targetUsers: [] };
  await addDoc(collection(db, 'notifications'), {
    title, content, type: 'info', targetRoles: n.targetRoles, targetUsers: [...new Set([...n.targetUsers, ...(dich.users || [])])],
    readBy: [], linkTo: 'partner-orders', createdAt: serverTimestamp(),
  }).catch(() => {});
}
const uidXuong = (x?: XuongDoiTac) => (x?.taiKhoan || []).map(t => t.uid).filter(Boolean);

export async function luuXuong(x: Partial<XuongDoiTac> & { ma: string; ten: string }) {
  const { id, ...du } = x as any;
  // uids: mảng phẳng để rules kiểm tra tài khoản xưởng (rules không tìm được trong mảng object)
  du.uids = (du.taiKhoan || []).map((t: TaiKhoanXuong) => t.uid).filter(Boolean);
  if (id) await updateDoc(doc(db, COL_XUONG, id), { ...du, suaLuc: luc() });
  else await addDoc(collection(db, COL_XUONG), { taiKhoan: [], trangThai: 'hoat_dong', ...du, taoLuc: luc() });
}

/** Lưu nháp / trình duyệt đơn mới hoặc đơn bị trả lại */
export async function luuDon(p: {
  id?: string; soDon?: string; du: Omit<DonXuong, 'id' | 'soDon' | 'trangThai' | 'lapBoi' | 'lapLuc' | 'thanhToan' | 'nhatKy'>;
  trinh: boolean; nguoi: { uid: string; ten: string }; dsDon: DonXuong[];
}): Promise<string> {
  const cu = p.id ? p.dsDon.find(d => d.id === p.id) : undefined;
  const soDon = cu?.soDon || (() => {
    const tien = `DXT-${p.du.projectCode}-`;
    const n = p.dsDon.filter(d => d.soDon?.startsWith(tien)).map(d => Number(d.soDon.slice(tien.length)) || 0);
    return `${tien}${String((n.length ? Math.max(...n) : 0) + 1).padStart(2, '0')}`;
  })();
  const trangThai: TrangThaiDon = p.trinh ? 'cho_duyet' : (cu?.trangThai === 'tra_lai' ? 'tra_lai' : 'nhap');
  const goc = cu || ({ nhatKy: [] } as unknown as DonXuong);
  const ghi = {
    ...p.du, soDon, trangThai,
    ...(p.trinh ? { trinhLuc: luc(), lyDoTraLai: '' } : {}),
    nhatKy: ghiNK(goc, p.nguoi.ten, p.trinh ? (cu?.trangThai === 'tra_lai' ? 'Sửa và trình lại' : 'Trình CEO duyệt') : (cu ? 'Sửa nháp' : 'Lập nháp')),
  };
  let id = p.id;
  if (cu) await updateDoc(doc(db, COL_DON_XUONG, cu.id), ghi);
  else id = (await addDoc(collection(db, COL_DON_XUONG), { ...ghi, lapBoi: p.nguoi.ten, lapUid: p.nguoi.uid, lapLuc: luc(), nhanCK: {}, thanhToan: [] })).id;
  if (p.trinh) await bao(`Đơn xưởng đối tác ${soDon} · chờ CEO duyệt`, `${p.nguoi.ten} trình đơn đặt ${p.du.xuongTen} — dự án ${p.du.projectCode}, ${p.du.dong.length} mục.`, { buoc: 'duyet_don_xdt' });
  return id!;
}

export async function duyetDon(d: DonXuong, ten: string, dongY: boolean, yKien: string, xuong?: XuongDoiTac) {
  if (dongY) {
    // Thông tin ngân sách nội bộ (vượt ngân sách, lý do) chuyển sang nhật ký nội bộ trước khi đơn hiện cho xưởng
    if (d.vuotNS?.length) await addDoc(collection(db, 'nhatKyNoiBo'), { loai: 'dxt_vuot_ngan_sach', donId: d.id, soDon: d.soDon, projectCode: d.projectCode, vuotNS: d.vuotNS, lyDo: d.lyDoVuotNS || '', duyetBoi: ten, luc: luc() }).catch(() => {});
    await updateDoc(doc(db, COL_DON_XUONG, d.id), {
      trangThai: 'cho_xuong', guiXuong: true, duyet: { boi: ten, luc: luc(), yKien }, vuotNS: deleteField(), lyDoVuotNS: deleteField(),
      nhatKy: ghiNK(d, ten, `CEO duyệt${yKien ? `: ${yKien}` : ''} — gửi xưởng`),
    });
    await bao(`Đơn đặt hàng mới ${d.soDon}`, `DRACO đặt ${d.dong.length} mục — dự án ${d.projectCode}, hạn giao ${d.hanGiao}. Vui lòng xác nhận nhận đơn.`, { users: uidXuong(xuong) });
    await bao(`Đơn ${d.soDon} đã được duyệt`, `Đã gửi ${d.xuongTen}.`, { users: d.lapUid ? [d.lapUid] : [] });
  } else {
    await updateDoc(doc(db, COL_DON_XUONG, d.id), { trangThai: 'tra_lai', lyDoTraLai: yKien, nhatKy: ghiNK(d, ten, `Trả lại: ${yKien}`) });
    await bao(`Đơn ${d.soDon} bị trả lại`, `${ten}: ${yKien}`, { users: d.lapUid ? [d.lapUid] : [] });
  }
}

export async function huyDon(d: DonXuong, ten: string, lyDo: string) {
  await updateDoc(doc(db, COL_DON_XUONG, d.id), { trangThai: 'huy', lyDoHuy: lyDo, nhatKy: ghiNK(d, ten, `Huỷ đơn: ${lyDo}`) });
}

/** Xưởng nhận đơn (cam kết ngày giao) hoặc từ chối */
export async function xuongPhanHoi(d: DonXuong, ten: string, nhan: boolean, p: { hanCamKet?: string; ghiChu: string }) {
  if (nhan) {
    await updateDoc(doc(db, COL_DON_XUONG, d.id), {
      trangThai: 'dang_sx', xuongNhan: { boi: ten, luc: luc(), hanCamKet: p.hanCamKet || d.hanGiao, ghiChu: p.ghiChu },
      nhatKy: ghiNK(d, ten, `Xưởng nhận đơn, cam kết giao ${p.hanCamKet || d.hanGiao}${p.ghiChu ? ` — ${p.ghiChu}` : ''}`),
    });
    await bao(`${d.xuongTen} đã nhận đơn ${d.soDon}`, `Cam kết giao ${p.hanCamKet || d.hanGiao}.`, { buoc: 'lap_don_xdt', users: d.lapUid ? [d.lapUid] : [] });
  } else {
    await updateDoc(doc(db, COL_DON_XUONG, d.id), { trangThai: 'xuong_tu_choi', lyDoTuChoi: p.ghiChu, nhatKy: ghiNK(d, ten, `Xưởng từ chối: ${p.ghiChu}`) });
    await bao(`${d.xuongTen} từ chối đơn ${d.soDon}`, p.ghiChu, { buoc: 'lap_don_xdt', users: d.lapUid ? [d.lapUid] : [] });
  }
}

/**
 * Gán / bỏ gán cấu kiện (module dự án) vào một dòng của đơn. Con (isChild) đi theo cấu kiện mẹ.
 * Ghi lô vào projectConfigs/{configId}/modules + chạm projectConfigs/{configId} để App tải lại cấu kiện dự án.
 */
export async function ganCauKien(entries: ProjectEntry[], chon: ProjectEntry[], the: TheXuong | null, d: DonXuong, ten: string) {
  const ids = new Set(chon.map(e => e.id));
  const kem = entries.filter(e => e.parentId && ids.has(e.parentId));
  const tat = [...chon, ...kem.filter(e => !ids.has(e.id))];
  const theoConfig = new Map<string, ProjectEntry[]>();
  tat.forEach(e => { const c = e.configId || e.projectCode; theoConfig.set(c, [...(theoConfig.get(c) || []), e]); });
  for (const [configId, ds] of theoConfig) {
    for (let k = 0; k < ds.length; k += 400) {
      const b = writeBatch(db);
      ds.slice(k, k + 400).forEach(e => b.update(doc(db, 'projectConfigs', configId, 'modules', e.id), { xuongDoiTac: the ? the : deleteField() }));
      if (k === 0) b.update(doc(db, 'projectConfigs', configId), { _lastModuleUpdate: serverTimestamp() });
      await b.commit();
    }
  }
  const dong = the ? d.dong.find(x => x.id === the.dongId) : undefined;
  await updateDoc(doc(db, COL_DON_XUONG, d.id), {
    nhatKy: ghiNK(d, ten, the ? `Gán ${chon.length} cấu kiện vào mục ${dong?.wbsCode || ''}` : `Bỏ gán ${chon.length} cấu kiện`),
  });
}

/** Bước của một cấu kiện trong luồng xưởng đối tác */
export type BuocCK = 'cho_qc' | 'qc_loi' | 'cho_goi' | 'cho_len' | 'cho_nhan' | 'nhan_loi' | 'xong';
export const buocCK = (c: CKDon): BuocCK =>
  c.nhan?.kq === 'dat' ? 'xong' : c.nhan?.kq === 'loi' ? 'nhan_loi' : c.lenHang ? 'cho_nhan' : c.dongGoi ? 'cho_len'
    : c.qc === 'pass' ? 'cho_goi' : c.qc === 'fail' ? 'qc_loi' : 'cho_qc';
export const NHAN_BUOC_CK: Record<BuocCK, { ten: string; cls: string }> = {
  cho_qc: { ten: 'Chờ QC hoàn thiện', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  qc_loi: { ten: 'QC hoàn thiện lỗi', cls: 'bg-rose-100 text-rose-700 border-rose-200' },
  cho_goi: { ten: 'Chờ đóng gói', cls: 'bg-sky-100 text-sky-700 border-sky-200' },
  cho_len: { ten: 'Chờ lên hàng', cls: 'bg-violet-100 text-violet-700 border-violet-200' },
  cho_nhan: { ten: 'Chờ nhận', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
  nhan_loi: { ten: 'Nhận lỗi', cls: 'bg-rose-100 text-rose-700 border-rose-200' },
  xong: { ten: 'Nhận đạt', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
};

/** Nhận hàng một phiếu lên hàng: từng cấu kiện đạt / lỗi. Mọi cấu kiện mọi mục nhận đạt → đơn hoàn thành */
export async function nhanHangCK(d: DonXuong, cks: CKDon[], pkl: string, kq: Record<string, 'dat' | 'loi'>, p: { ten: string; ghiChu: string; tep: TepDon[] }, xuong?: XuongDoiTac) {
  const l = luc();
  const nhanCK = { ...(d.nhanCK || {}) };
  Object.entries(kq).forEach(([key, v]) => { nhanCK[key] = { kq: v, luc: l, boi: p.ten, pkl, ...(v === 'loi' && p.ghiChu ? { ghiChu: p.ghiChu } : {}) }; });
  const moi = cks.map(c => ({ ...c, nhan: nhanCK[c.key] }));
  const tk = thongKeDong(d, moi);
  const du = d.dong.every(x => { const r = tk.get(x.id)!; return r.tong > 0 && r.dat === r.tong; });
  const soLoi = Object.values(kq).filter(v => v === 'loi').length;
  await updateDoc(doc(db, COL_DON_XUONG, d.id), {
    nhanCK, bienBanNhan: [...(d.bienBanNhan || []), { pkl, boi: p.ten, luc: l, ghiChu: p.ghiChu, tep: p.tep }],
    ...(du ? { trangThai: 'hoan_thanh', hoanThanhLuc: l } : {}),
    nhatKy: ghiNK(d, p.ten, `Nhận ${Object.keys(kq).length} cấu kiện phiếu ${pkl}${soLoi ? ` — ${soLoi} lỗi` : ' — đạt'}${du ? ' — đơn hoàn thành' : ''}`),
  });
  await bao(`${d.soDon} · ${pkl} ${soLoi ? `có ${soLoi} cấu kiện lỗi` : 'nghiệm thu đạt'}`,
    `${p.ten} đã nhận ${Object.keys(kq).length} cấu kiện${soLoi ? ` — ${soLoi} lỗi cần làm lại / giao bù` : ''}${p.ghiChu ? `: ${p.ghiChu}` : ''}.`, { users: uidXuong(xuong) });
}

export async function ghiThanhToan(d: DonXuong, ten: string, tt: Omit<ThanhToanDon, 'id' | 'boi'>) {
  const moi: ThanhToanDon = { ...tt, id: `tt_${Date.now().toString(36)}`, boi: ten };
  await updateDoc(doc(db, COL_DON_XUONG, d.id), { thanhToan: [...(d.thanhToan || []), moi], nhatKy: ghiNK(d, ten, `Ghi nhận thanh toán ${Math.round(tt.soTien).toLocaleString('vi-VN')} đ`) });
}
