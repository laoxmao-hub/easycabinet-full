/**
 * TRẠNG THÁI TỪNG ĐẦU MỤC WBS CÔNG TRƯỜNG
 *
 * Gom từ các chứng từ đã gắn với đầu mục (theo wbsId hoặc mã hạng mục maBOQ):
 *  - Vật tư / cung ứng: supplyRequests → (chuyển Mua hàng) purchaseRequests · (tự mua) paymentRequests
 *  - Thầu phụ / đội nhóm: subcontractRequests → giao khoán → nghiệm thu, quyết toán
 *  - Giao nhận công trường: siteDeliveries (khối lượng đã nhận so với WBS)
 */
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { daNhanTheoWbs, type PhieuGNCT } from './giaoNhanCongTruong';
import { tienVN } from './projectCodes';

export type MucWBS = 'chua' | 'cho_duyet' | 'dang' | 'xong';
export const NHAN_MUC_WBS: Record<MucWBS, string> = {
  chua: 'Chưa triển khai', cho_duyet: 'Chờ duyệt', dang: 'Đang thực hiện', xong: 'Hoàn tất',
};

export interface TheTrangThai {
  nhom: 'vat_tu' | 'thau_phu' | 'cung_ung' | 'thanh_toan';
  id: string;       // id chứng từ (mở chi tiết / duyệt)
  so: string;       // số chứng từ
  /** Chip thanh toán thuộc phiếu ĐNVT (mở chi tiết ĐNVT thay vì DNTP) */
  moVT?: boolean;
  /** Người đang được chờ duyệt (Trưởng BP dự án / CEO) */
  cho?: string;
  text: string;
  cls: string;
  muc: Exclude<MucWBS, 'chua'>;
}

export interface TrangThaiWBS {
  muc: MucWBS;
  the: TheTrangThai[];
  daNhan: number;   // khối lượng đã giao nhận tại công trường
  klWbs: number;
  /** Số phiếu (ĐNVT / DNTP chưa bị từ chối) đang giữ đầu mục — còn phiếu thì không lập đề nghị mới */
  khoa: string[];
}

const XAM = 'bg-slate-200 text-slate-600';
const VANG = 'bg-amber-100 text-amber-700';
const CAM = 'bg-orange-100 text-orange-700';
const XANH = 'bg-indigo-100 text-indigo-700';
const TROI = 'bg-sky-100 text-sky-700';
const LUC = 'bg-emerald-100 text-emerald-700';

const THU_TU_DNMH = ['', 'pending', 'approved', 'ordered', 'received'];

export interface NguonTrangThai {
  dnvt: any[];
  dnmh: any[];
  dntt: any[];
  dntp: any[];
  gnct: PhieuGNCT[];
}

/** Tính trạng thái cho danh sách đầu mục của một dự án */
export function trangThaiCacWBS(
  projectCode: string,
  /** lineId: tính cho một dòng phân rã (scopeLines) — chỉ lấy chứng từ có scopeLineId trùng; không có thì tính cho đầu mục (bỏ qua dòng lập theo phân rã) */
  dauMuc: Array<{ id: string; code: string; maBOQ: string; quantity?: number; lineId?: string }>,
  src: NguonTrangThai,
  tenQLDA = '',
): Map<string, TrangThaiWBS> {
  const daNhan = daNhanTheoWbs(src.gnct, projectCode);
  // Mức tiến độ ĐNMH theo mã vật tư của dự án (lấy mức cao nhất trong các ĐNMH chưa bị từ chối)
  const mucDNMH = new Map<string, number>();
  src.dnmh.filter(x => x.projectCode === projectCode && x.status !== 'rejected').forEach(x =>
    (x.items || []).forEach((i: any) => {
      const k = String(i.materialCode || '').toUpperCase();
      if (k) mucDNMH.set(k, Math.max(mucDNMH.get(k) || 0, Math.max(1, THU_TU_DNMH.indexOf(x.status))));
    }));
  const dnvt = src.dnvt.filter(x => x.projectCode === projectCode);
  const dntp = src.dntp.filter(x => x.projectCode === projectCode);

  const kq = new Map<string, TrangThaiWBS>();
  dauMuc.forEach(dm => {
    const the: TheTrangThai[] = [];

    /* ---- Vật tư / cung ứng ---- */
    const cuaDong = (i: any) => dm.lineId ? i.scopeLineId === dm.lineId : !i.scopeLineId && (i.wbsId === dm.id || (!i.wbsId && i.maBOQ === dm.maBOQ));
    const cua = dnvt.filter(p => (!dm.lineId && !(p.scopeLineIds || []).length && (p.wbsIds || []).includes(dm.id)) || (p.items || []).some(cuaDong));
    const conHieuLuc = cua.filter(p => p.status !== 'rejected');
    (conHieuLuc.length ? conHieuLuc : cua.slice(0, 1)).forEach(p => {
      const dong = (p.items || []).filter(cuaDong);
      const ds = dong.length ? dong : (p.items || []);
      let text = ''; let cls = VANG; let muc: TheTrangThai['muc'] = 'cho_duyet'; let cho = '';
      const DN = p.nhomCU === 'gia_cong' ? 'ĐN gia công' : 'ĐNVT';
      if (p.status === 'rejected') { text = `${DN} bị từ chối`; cls = 'bg-rose-100 text-rose-700'; muc = 'dang'; }
      else if (p.status === 'cho_qlda') { text = `${DN} chờ Trưởng BP duyệt`; cho = 'Trưởng BP dự án'; }
      else if (p.status === 'cho_ceo') { text = `${DN} chờ CEO duyệt`; cls = CAM; cho = 'CEO'; }
      else if (p.status === 'pending') text = `${DN} chờ duyệt`;
      else if ((p.tuMua || p.loaiDN === 'cong_truong_mua') && !(p.soDNTT || []).length) {
        // Tự mua: chờ đặt hàng → đã đặt, chờ giao nhận → đã giao nhận hàng hoá
        const dh: any[] = p.donHang || [];
        const daNhanDH = dh.filter(d => d.giaoNhan).length;
        muc = 'dang'; cls = TROI;
        if (!dh.length) text = 'Tự mua · chờ thực hiện HĐ';
        else if (dh.some(d => !d.hopDong?.hieuLuc)) { text = `Tự mua · chờ ký HĐ ${dh.filter(d => d.hopDong?.hieuLuc).length}/${dh.length}`; cls = VANG; }
        else if (daNhanDH < dh.length) text = `Tự mua · HĐ hiệu lực, giao nhận ${daNhanDH}/${dh.length}`;
        else {
          const tt = src.dntt.filter(t => t.supplyRequestId === p.id && t.status !== 'rejected');
          const chiDu = tt.length > 0 && tt.every(t => t.status === 'paid');
          text = chiDu ? 'Tự mua · đã giao nhận, đã thanh toán' : 'Tự mua · đã giao nhận hàng hoá'; cls = LUC; muc = 'xong';
        }
      }
      else if (p.tuMua || p.loaiDN === 'cong_truong_mua') {
        const tt = src.dntt.filter(t => t.supplyRequestId === p.id && t.status !== 'rejected');
        const daChi = tt.filter(t => t.status === 'paid').length;
        if (tt.length && daChi === tt.length) { text = 'Tự mua · đã thanh toán'; cls = LUC; muc = 'xong'; }
        else { text = tt.length ? `Tự mua · đã chi ${daChi}/${tt.length} NCC` : 'Tự mua · chờ lập thanh toán'; cls = TROI; muc = 'dang'; }
      } else {
        const phaiMua = ds.filter((i: any) => Number(i.phaiMua) > 0);
        muc = 'dang';
        if (!phaiMua.length) { text = 'Kho đã cấp đủ'; cls = LUC; muc = 'xong'; }
        else {
          const thap = Math.min(...phaiMua.map((i: any) => mucDNMH.get(String(i.materialCode || '').toUpperCase()) || 0));
          if (thap === 0) { text = 'Chờ Mua hàng lập ĐNMH'; cls = VANG; }
          else if (thap === 1) { text = 'Mua hàng · chờ báo giá'; cls = TROI; }
          else if (thap === 2) { text = 'Mua hàng · ĐNMH đã duyệt'; cls = TROI; }
          else if (thap === 3) { text = 'Mua hàng · đã đặt hàng'; cls = XANH; }
          else { text = 'Vật tư đã về kho'; cls = LUC; muc = 'xong'; }
        }
      }
      the.push({ nhom: 'vat_tu', id: p.id, so: p.soPhieu, text, cls, muc, cho });
      // Đề nghị thanh toán đơn đặt hàng (tự mua) đang chờ duyệt — mở phiếu ĐNVT để duyệt
      src.dntt.filter(t => t.nguon === 'cong_truong_mua' && t.supplyRequestId === p.id && (t.status === 'cho_qlda' || t.status === 'cho_ceo')).forEach(t => {
        the.push({ nhom: 'thanh_toan', moVT: true, id: p.id, so: t.soPhieu, text: t.status === 'cho_qlda' ? 'ĐNTT chờ Trưởng BP duyệt' : 'ĐNTT chờ CEO duyệt', cls: t.status === 'cho_qlda' ? VANG : CAM, muc: 'cho_duyet', cho: t.status === 'cho_qlda' ? 'Trưởng BP dự án' : 'CEO' });
      });
    });

    /* ---- Thầu phụ / đội nhóm ---- */
    const cuaTP = (i: any) => dm.lineId ? i.scopeLineId === dm.lineId : !i.scopeLineId && (i.maBOQ === dm.maBOQ || (!i.maBOQ && i.wbsCode === dm.code));
    const tp = dntp.filter(p => (p.items || []).some(cuaTP));
    const tpHieuLuc = tp.filter(p => p.status !== 'tu_choi');
    (tpHieuLuc.length ? tpHieuLuc : tp.slice(0, 1)).forEach(p => {
      const dong = (p.items || []).find(cuaTP);
      let text = ''; let cls = VANG; let muc: TheTrangThai['muc'] = 'cho_duyet'; let cho = '';
      const cu = p.loai === 'cung_ung';
      const T = cu ? 'Cung ứng' : p.nhomCU === 'giao_khoan' ? 'Giao khoán' : dm.lineId ? 'Nhân công' : 'Thầu phụ';
      if (p.status === 'tu_choi') { text = `${T} bị từ chối`; cls = 'bg-rose-100 text-rose-700'; muc = 'dang'; }
      else if (p.status === 'da_giao') {
        const gk = (p.giaoThau || []).find((g: any) => g.nhaThau === dong?.chonNT);
        const qt = gk?.quyetToan;
        if (qt) {
          const dqt = (qt.dong || []).find((d: any) => d.maBOQ === dm.maBOQ);
          text = `${cu ? 'Đã giao nhận' : 'Đã quyết toán'}${dqt ? ` ${tienVN(dqt.giaTriThucTe)} đ` : ''}`; cls = LUC; muc = 'xong';
        } else { text = !gk?.hopDong?.hieuLuc ? `${gk?.hopDong?.so ? `HĐ ${gk.hopDong.so}` : 'Hợp đồng'} · chờ ký` : cu ? 'HĐ hiệu lực · chờ giao nhận' : 'HĐ hiệu lực · chờ nghiệm thu'; cls = !gk?.hopDong?.hieuLuc ? VANG : XANH; muc = 'dang'; }
        if (gk?.nhaThau) text += ` · ${gk.nhaThau}`;
      } else if (p.status === 'da_duyet') { text = `${T} đã duyệt · chờ thực hiện HĐ`; cls = TROI; muc = 'dang'; }
      else if (p.status === 'cho_qlda') { text = `${T} chờ Trưởng BP duyệt`; cho = 'Trưởng BP dự án'; }
      else if (p.status === 'cho_ceo') { text = `${T} chờ CEO duyệt`; cls = CAM; cho = 'CEO'; }
      else {
        const du = (p.items || []).length > 0 && (p.items || []).every((i: any) => !!i.chonNT && Number(i.donGia) > 0);
        text = du ? `${T} · đủ báo giá, chờ trình` : `${T} · chờ báo giá`; muc = 'dang';
      }
      the.push({ nhom: cu ? 'cung_ung' : 'thau_phu', id: p.id, so: p.soPhieu, text, cls, muc, cho });
      // Đề nghị thanh toán của phiếu đang chờ duyệt (mở phiếu DNTP để duyệt)
      src.dntt.filter(t => t.nguon === 'thau_phu' && t.subcontractRequestId === p.id && (t.status === 'cho_qlda' || t.status === 'cho_ceo')).forEach(t => {
        the.push({ nhom: 'thanh_toan', id: p.id, so: t.soPhieu, text: t.status === 'cho_qlda' ? 'ĐNTT chờ Trưởng BP duyệt' : 'ĐNTT chờ CEO duyệt', cls: t.status === 'cho_qlda' ? VANG : CAM, muc: 'cho_duyet', cho: t.status === 'cho_qlda' ? 'Trưởng BP dự án' : 'CEO' });
      });
    });

    const klWbs = Number(dm.quantity) || 0;
    const nhan = daNhan.get(dm.code) || 0;
    let muc: MucWBS = 'chua';
    if (the.length || nhan > 0) {
      if (the.some(t => t.muc === 'cho_duyet')) muc = 'cho_duyet';
      else if ((the.length && the.every(t => t.muc === 'xong')) || (klWbs > 0 && nhan >= klWbs)) muc = 'xong';
      else muc = 'dang';
    }
    const khoa = [...conHieuLuc.map(p => p.soPhieu), ...tpHieuLuc.map(p => p.soPhieu)].filter(Boolean);
    kq.set(dm.id, { muc, the, daNhan: nhan, klWbs, khoa });
  });
  return kq;
}

export const MAU_MUC_WBS: Record<MucWBS, string> = { chua: XAM, cho_duyet: VANG, dang: XANH, xong: LUC };

/* ── Chặn lập trùng đề nghị cho cùng một đầu mục ── */

/** Phiếu ĐNVT / DNTP còn hiệu lực có chứa đầu mục (theo wbsId hoặc mã hạng mục) */
export function phieuGiuDauMuc(dm: { id?: string; maBOQ: string; code?: string; lineId?: string }, dnvt: any[], dntp: any[]): string[] {
  // Dòng phân rã: chỉ phiếu lập cho đúng dòng đó · Đầu mục: phiếu lập thẳng cho đầu mục (không tính phiếu theo dòng phân rã)
  const vt = dnvt.filter(p => p.status !== 'rejected' && (dm.lineId
    ? (p.items || []).some((i: any) => i.scopeLineId === dm.lineId)
    : (dm.id && !(p.scopeLineIds || []).length && (p.wbsIds || []).includes(dm.id))
      || (p.items || []).some((i: any) => !i.scopeLineId && ((dm.id && i.wbsId === dm.id) || (i.maBOQ && i.maBOQ === dm.maBOQ)))));
  const tp = dntp.filter(p => p.status !== 'tu_choi' && (p.items || []).some((i: any) => dm.lineId ? i.scopeLineId === dm.lineId
    : !i.scopeLineId && (i.maBOQ === dm.maBOQ || (!i.maBOQ && dm.code && i.wbsCode === dm.code))));
  return [...vt, ...tp].map(p => p.soPhieu).filter(Boolean);
}

/**
 * Kiểm tra ngay trước khi lưu (đọc lại dữ liệu mới nhất): đầu mục nào đã có ĐNVT / DNTP còn hiệu lực
 * thì trả về thông báo lỗi — muốn lập lại phải xoá (hoặc từ chối) phiếu cũ.
 */
export async function kiemTraTrungDauMuc(projectCode: string, dauMuc: Array<{ id?: string; maBOQ: string; code?: string; lineId?: string }>): Promise<string> {
  const [a, b] = await Promise.all([
    getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', projectCode))),
    getDocs(query(collection(db, 'subcontractRequests'), where('projectCode', '==', projectCode))),
  ]);
  const dnvt = a.docs.map(d => d.data()); const dntp = b.docs.map(d => d.data());
  const trung = dauMuc.map(dm => ({ dm, so: phieuGiuDauMuc(dm, dnvt, dntp) })).filter(x => x.so.length);
  if (!trung.length) return '';
  return `Đầu mục đã có đề nghị: ${trung.map(x => `${x.dm.code || x.dm.maBOQ} (${x.so.join(', ')})`).join('; ')}. Muốn lập lại phải xoá phiếu cũ trước.`;
}

/** Số thứ tự tiếp theo theo số phiếu đã có (không dùng số lượng phiếu — xoá phiếu sẽ bị trùng số) */
export function soPhieuTiep(ds: any[], tienTo: string): string {
  const max = ds.reduce((m, x) => {
    const s = String(x.soPhieu || '');
    if (!s.startsWith(tienTo)) return m;
    const n = parseInt(s.slice(tienTo.length), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return String(max + 1).padStart(3, '0');
}

/**
 * Phiếu đã có thanh toán thì không được xoá: trả về lý do chặn ('' nếu xoá được).
 *  - Đã chi (tạm ứng / thanh toán) → không xoá được.
 *  - Còn ĐNTT đang chờ duyệt / chờ chi → phải huỷ ĐNTT trước.
 */
export async function lyDoKhongXoaVi(truong: 'subcontractRequestId' | 'supplyRequestId', id: string, soPhieu: string): Promise<string> {
  const snap = await getDocs(query(collection(db, 'paymentRequests'), where(truong, '==', id)));
  const ds = snap.docs.map(d => d.data() as any).filter(x => x.status !== 'rejected');
  const daChi = ds.filter(x => x.status === 'paid' || x.daHachToan);
  if (daChi.length) return `${soPhieu} đã chi ${daChi.map(x => `${x.soPhieu} (${(Number(x.soTien) || 0).toLocaleString('vi-VN')} đ)`).join(', ')} — đã tạm ứng / thanh toán nên không xoá được phiếu.`;
  if (ds.length) return `${soPhieu} còn đề nghị thanh toán ${ds.map(x => x.soPhieu).join(', ')} đang chờ duyệt / chờ chi. Huỷ các đề nghị này trước rồi mới xoá phiếu.`;
  return '';
}
