/**
 * CÔNG CỤ CỦA TRỢ LÝ QUY TRÌNH — chạy trong trình duyệt bằng chính tài khoản người hỏi (chỉ đọc):
 *  - tim_chung_tu: tìm chứng từ theo số
 *  - tong_quan_du_an: đếm chứng từ theo trạng thái của một dự án
 *  - viec_cua_toi: việc đang chờ (lấy từ màn Công việc của tôi, truyền vào qua layViec)
 * Chỉ trả chứng từ thuộc màn người hỏi được vào (hoặc phiếu cá nhân của chính họ); luật Firestore vẫn chặn phía máy chủ.
 * Kết quả rút gọn: bỏ ảnh / tệp / mảng dài, cắt chuỗi dài — vừa đủ để trả lời, không đẩy dữ liệu thừa lên mô hình.
 */
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { TRO_LY, type Ngu } from './kienThuc';

export interface ViecTroLy { tieuDe: string; mota?: string; phanHe?: string; tab?: string; mucDo?: string }

export interface NguCanhCongCu {
  uid?: string;
  /** Màn người hỏi được vào (lấy từ menu đã lọc quyền) */
  tabDuoc: Set<string>;
  ngu: Ngu;
  layViec: () => Promise<ViecTroLy[]>;
}

/** Nguồn chứng từ: bộ sưu tập, tên loại, trường số phiếu, màn chứa nó, quy trình hướng dẫn liên quan */
interface Nguon { c: string; so: string[]; tab: string[]; qt: string; cuaToi?: boolean }
const NGUON: Nguon[] = [
  { c: 'supplyRequests', so: ['soPhieu'], tab: ['supply-request', 'construction-scope', 'outsourcing'], qt: 'bom' },
  { c: 'purchaseRequests', so: ['soPhieu', 'soDNMH'], tab: ['purchase-request', 'outsourcing'], qt: 'bom' },
  { c: 'purchaseOrders', so: ['soPO'], tab: ['supplier-orders', 'outsourcing', 'payment'], qt: 'bom' },
  { c: 'paymentRequests', so: ['soPhieu'], tab: ['payment', 'finance-transactions'], qt: 'bom' },
  { c: 'contracts', so: ['soHD'], tab: ['contracts-supplier', 'contracts-customer', 'outsourcing-contracts'], qt: 'kd' },
  { c: 'subcontractRequests', so: ['soPhieu'], tab: ['construction-scope'], qt: 'ct' },
  { c: 'siteDeliveries', so: ['soPhieu'], tab: ['site-receipt'], qt: 'tcl' },
  { c: 'personalRequests', so: ['soPhieu'], tab: ['personal-requests'], qt: 'cn', cuaToi: true },
  { c: 'hrBusinessTrips', so: ['soPhieu'], tab: ['hr-business-trip'], qt: 'cn', cuaToi: true },
];
const tenLoai = (c: string, ngu: Ngu) => TRO_LY.loaiChungTu[c]?.[ngu === 'en' ? 1 : 0] || c;
const tabMo = (n: Nguon, d: any) => n.c === 'contracts' ? (d.loai === 'khach' || d.loai === 'kh' ? 'contracts-customer' : 'contracts-supplier') : n.tab[0];

/** Trường giữ lại khi rút gọn chứng từ */
const GIU = /^(so[A-Z]\w*|status|trangThai|loai\w*|nguon|projectCode|projectName|supplierName|nccTen|customerName|tenKhachHang|tieuDe|noiDung|lyDo\w*|ghiChu|tongTien|soTien|giaTri\w*|tong\w*|conLai|daChi|daThanhToan|ngay\w*|han\w*|createdByName|nguoiLap\w*|\w+Boi|\w+ByName|approvedAt|createdAt|phamVi|loaiTT|nhanVien\w*|ten\w*)$/;

const ngayChu = (v: any): string | null => {
  if (!v) return null;
  if (typeof v === 'string') return v.slice(0, 16);
  const t = typeof v.toDate === 'function' ? v.toDate() : typeof v.seconds === 'number' ? new Date(v.seconds * 1000) : null;
  return t ? t.toISOString().slice(0, 16) : null;
};

export function nhanTrangThai(ma: string, ngu: Ngu): string {
  const x = TRO_LY.trangThai[ma];
  return x ? x[ngu === 'en' ? 1 : 0] : ma;
}

function rutGon(d: any, ngu: Ngu) {
  const o: Record<string, any> = {};
  Object.entries(d).forEach(([k, v]) => {
    if (!GIU.test(k) || v == null || v === '') return;
    if (/^(createdAt|approvedAt|ngay\w*|han\w*)$/.test(k)) { const t = ngayChu(v); if (t) o[k] = t; return; }
    if (typeof v === 'string') o[k] = v.length > 200 ? v.slice(0, 200) + '…' : v;
    else if (typeof v === 'number' || typeof v === 'boolean') o[k] = v;
  });
  const st = d.status || d.trangThai;
  if (st) o.trang_thai_nghia = nhanTrangThai(String(st), ngu);
  const items = Array.isArray(d.items) ? d.items : Array.isArray(d.dong) ? d.dong : null;
  if (items) {
    o.so_dong = items.length;
    o.dong_dau = items.slice(0, 8).map((i: any) => [i.materialCode || i.maVatTu || i.ma || i.code, i.materialName || i.ten || i.name, i.nhuCau ?? i.quantity ?? i.soLuong ?? i.khoiLuong, i.unit || i.dvt].filter(x => x != null && x !== '').join(' · '));
  }
  return o;
}

const duocXem = (n: Nguon, ctx: NguCanhCongCu) => n.tab.some(t => ctx.tabDuoc.has(t));
const laCuaToi = (d: any, uid?: string) => !!uid && [d.createdBy, d.createdByUid, d.nguoiLapUid, d.uid, d.nhanVienUid].includes(uid);

export async function timChungTu(ma: string, ctx: NguCanhCongCu) {
  const goc = String(ma || '').trim();
  if (!goc) return { loi: 'thieu_ma' };
  const bien = [...new Set([goc, goc.toUpperCase()])];
  const ketQua: any[] = [];
  let anBotVi = 0;
  await Promise.all(NGUON.map(async n => {
    const xem = duocXem(n, ctx);
    if (!xem && !n.cuaToi) return;
    for (const f of n.so) for (const v of bien) {
      try {
        const s = await getDocs(query(collection(db, n.c), where(f, '==', v)));
        s.docs.forEach(x => {
          const d = x.data() as any;
          if (!xem && !laCuaToi(d, ctx.uid)) { anBotVi++; return; }
          if (ketQua.some(k => k.id === x.id)) return;
          ketQua.push({ id: x.id, nguon_ct: n.c, loai: tenLoai(n.c, ctx.ngu), man: tabMo(n, d), quy_trinh: n.qt, ...rutGon(d, ctx.ngu) });
        });
      } catch { /* không có quyền đọc bộ sưu tập này: bỏ qua */ }
    }
  }));
  return { ma: goc, tim_thay: ketQua.length, chung_tu: ketQua.slice(0, 5), ...(anBotVi ? { khong_du_quyen: anBotVi } : {}) };
}

export async function tongQuanDuAn(ma: string, ctx: NguCanhCongCu) {
  const code = String(ma || '').trim().toUpperCase();
  if (!code) return { loi: 'thieu_ma' };
  let duAn: any = null;
  try {
    const s = await getDocs(query(collection(db, 'projectConfigs'), where('projectCode', '==', code)));
    const d = s.docs[0]?.data() as any;
    if (d) duAn = { projectCode: d.projectCode, projectName: d.projectName, customerName: d.customerName || d.customerCode, diaDiem: d.diaDiem || d.location, wbsDaChot: !!(d.wbsChot || d.chotWBS || d.wbsLock), hoanThanh: !!d.isCompleted };
  } catch { /* bỏ qua */ }
  const chungTu: any[] = [];
  await Promise.all(NGUON.filter(n => duocXem(n, ctx)).map(async n => {
    try {
      const s = await getDocs(query(collection(db, n.c), where('projectCode', '==', code)));
      if (!s.size) return;
      const dem: Record<string, number> = {};
      s.docs.forEach(x => { const d = x.data() as any; const st = nhanTrangThai(String(d.status || d.trangThai || '—'), ctx.ngu); dem[st] = (dem[st] || 0) + 1; });
      chungTu.push({ loai: tenLoai(n.c, ctx.ngu), man: n.tab[0], tong: s.size, theo_trang_thai: dem });
    } catch { /* không có quyền */ }
  }));
  if (!duAn && !chungTu.length) return { ma: code, tim_thay: false };
  return { ma: code, du_an: duAn, chung_tu: chungTu };
}

export async function chayCongCu(ten: string, args: any, ctx: NguCanhCongCu): Promise<any> {
  if (ten === 'tim_chung_tu') return timChungTu(args?.ma, ctx);
  if (ten === 'tong_quan_du_an') return tongQuanDuAn(args?.ma_du_an || args?.ma, ctx);
  if (ten === 'viec_cua_toi') {
    const ds = await ctx.layViec();
    return { so_viec: ds.length, viec: ds.slice(0, 30) };
  }
  return { loi: 'cong_cu_khong_co' };
}
