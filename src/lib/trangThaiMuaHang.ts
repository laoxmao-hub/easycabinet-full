/**
 * TRẠNG THÁI MUA HÀNG — tính từ dữ liệu thật của các khâu, dùng chung cho Đề nghị mua hàng, Kế hoạch, Công việc.
 *
 * Phiếu ĐNMH đi qua 2 bước trước khi đặt hàng:
 *   1. CHỜ BÁO GIÁ        — còn dòng chưa có báo giá / chưa chốt nhà cung cấp
 *   2. CHỜ DUYỆT BÁO GIÁ  — mọi dòng đã có giá và NCC, chờ cấp quản lý duyệt
 * Sau khi duyệt: chờ phát hành đơn → đơn đặt hàng NCC (đã gửi, NCC xác nhận) → kho nhận hàng.
 *
 * Từng đầu mục (mã vật tư của một dự án) được theo dõi xuyên suốt: ĐNMH → PO → kho nhận → hợp đồng → thanh toán.
 */
import { hopDongCuaPO, ngayCua, type HopDong } from './hopDong';

export interface NhanTT { text: string; cls: string; buoc: number }

const NH = {
  chuaLap: { text: 'Chưa lập ĐNMH', cls: 'bg-slate-200 text-slate-700', buoc: 0 },
  choBaoGia: { text: 'Chờ báo giá', cls: 'bg-amber-100 text-amber-700', buoc: 1 },
  choDuyetBG: { text: 'Chờ duyệt báo giá', cls: 'bg-orange-100 text-orange-700', buoc: 2 },
  choPhatHanh: { text: 'Đã duyệt · chờ phát hành đơn', cls: 'bg-sky-100 text-sky-700', buoc: 3 },
  daPhatHanh: { text: 'Đã phát hành PO', cls: 'bg-indigo-100 text-indigo-700', buoc: 4 },
  daGui: { text: 'Đã gửi NCC', cls: 'bg-indigo-100 text-indigo-700', buoc: 4 },
  nccXacNhan: { text: 'NCC đã xác nhận', cls: 'bg-violet-100 text-violet-700', buoc: 5 },
  nhanMotPhan: { text: 'Kho nhận một phần', cls: 'bg-amber-100 text-amber-700', buoc: 5 },
  veKho: { text: 'Đã về kho', cls: 'bg-emerald-100 text-emerald-700', buoc: 6 },
  tuChoi: { text: 'Bị từ chối', cls: 'bg-rose-100 text-rose-700', buoc: -1 },
} satisfies Record<string, NhanTT>;

/** PO đã có ĐNTT được chi (tạm ứng / toàn bộ) — điều kiện để kho nhận hàng */
export const poDaThanhToan = (p: { id: string }, dntt: any[] = []) => dntt.some(x => x.poId === p.id && x.status === 'paid');
/**
 * Đơn đặt hàng (NCC / gia công) có tổng giá trị dưới ngưỡng này — gồm VAT và chi phí khác — không yêu cầu lập hợp đồng:
 * NCC xác nhận đơn xong là lập đề nghị thanh toán được ngay.
 */
export const NGUONG_MIEN_HOP_DONG = 20_000_000;
/** Đơn dưới 20 triệu: không cần hợp đồng */
export const mienHopDong = (p: any) => { const t = Number(p?.tongTien) || 0; return t > 0 && t < NGUONG_MIEN_HOP_DONG; };
/** Đơn cần lập hợp đồng mà chưa có (đơn dưới 20 triệu không tính) */
export const canLapHopDong = (p: any, hds: HopDong[] = []) => !mienHopDong(p) && !hopDongCuaDon(p, hds);
/** Hợp đồng của PO: HĐ lập từ PO, HĐ theo dự án hoặc HĐ nguyên tắc của NCC */
export const hopDongCuaDon = (p: any, hds: HopDong[] = []) =>
  hds.find(h => (h.poIds || []).includes(p.id)) || hopDongCuaPO(hds, { ...p, ngay: ngayCua(p.createdAt) || new Date().toISOString().slice(0, 10) });

/**
 * NCC ĐÃ CÓ HỢP ĐỒNG NGUYÊN TẮC: không lập hợp đồng riêng cho từng PO. Thay vào đó PO (hoặc báo giá của NCC) phải
 * được DUYỆT 2 BÊN — bên mua duyệt và NCC xác nhận (có bản PO / báo giá ký xác nhận) — rồi mới lập ĐNTT.
 */
export interface DuyetHaiBen {
  /** Chứng từ được hai bên duyệt */
  loai: 'po' | 'bao_gia';
  benMua?: { boi: string; luc: string };
  ncc?: { nguoi: string; ngay: string; ghiNhanBoi: string; luc: string };
  /** Bản PO / báo giá có xác nhận của NCC (lưu ở contractFiles) */
  tep?: Array<{ id: string; ten: string; type: string }>;
}
/** HĐ nguyên tắc áp cho PO (PO chưa được đưa vào một hợp đồng riêng) — null nếu không thuộc diện duyệt 2 bên */
export const hdNguyenTacCuaPO = (p: any, hds: HopDong[] = []): HopDong | null => {
  const hd = hopDongCuaDon(p, hds);
  return hd && hd.phamVi === 'nguyen_tac' && !(hd.poIds || []).includes(p.id) ? hd : null;
};
/** PO / báo giá đã đủ duyệt 2 bên: bên mua duyệt + NCC xác nhận + có bản xác nhận */
export const daDuyetHaiBen = (p: any) => !!(p?.duyet2Ben?.benMua && p?.duyet2Ben?.ncc && (p.duyet2Ben.tep || []).length);
/** PO thuộc HĐ nguyên tắc mà chưa duyệt 2 bên — chưa được lập ĐNTT */
export const choDuyetHaiBen = (p: any, hds: HopDong[] = []) => !!hdNguyenTacCuaPO(p, hds) && !daDuyetHaiBen(p);

/**
 * Trạng thái đơn đặt hàng NCC theo quy trình:
 * Đã phát hành → Đã gửi NCC → NCC xác nhận → Chờ làm hợp đồng (nếu chưa có HĐ / không có HĐ nguyên tắc; đơn dưới 20 triệu bỏ qua bước này)
 * → Chờ thanh toán → (ĐNTT đã chi) Chờ kho nhận hàng → Kho đã nhận hàng.
 */
export function trangThaiPO(p: any, hds: HopDong[] = [], dntt: any[] = []): NhanTT & { hd?: HopDong | null; phu?: string } {
  if (p.status === 'received') return { text: p.nhanThieu ? 'Kho đã nhận · có thiếu' : 'Kho đã nhận hàng', cls: p.nhanThieu ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700', buoc: 8 };
  if (p.status === 'issued') return { text: 'Đã phát hành', cls: 'bg-slate-200 text-slate-700', buoc: 1 };
  if (p.status === 'sent') return { text: 'Đã gửi NCC · chờ xác nhận', cls: 'bg-indigo-100 text-indigo-700', buoc: 2 };
  const hd = hopDongCuaDon(p, hds);
  if (!hd && !mienHopDong(p)) return { text: 'Chờ làm hợp đồng', cls: 'bg-rose-100 text-rose-700', buoc: 4, hd: null };
  const mien = !hd ? 'dưới 20 triệu · không cần hợp đồng' : '';
  if (choDuyetHaiBen(p, hds)) {
    const d: DuyetHaiBen | undefined = p.duyet2Ben;
    const thieu = [!d?.benMua && 'bên mua', !(d?.ncc && (d.tep || []).length) && 'NCC'].filter(Boolean).join(', ');
    return { text: 'Chờ duyệt PO/báo giá 2 bên', cls: 'bg-rose-100 text-rose-700', buoc: 4, hd, phu: `HĐ nguyên tắc ${hd.soHD} · chờ ${thieu}` };
  }
  if (!poDaThanhToan(p, dntt)) {
    const dang = dntt.filter(x => x.poId === p.id && x.status !== 'rejected' && x.status !== 'paid');
    return { text: 'Chờ thanh toán', cls: 'bg-amber-100 text-amber-700', buoc: 5, hd, phu: [mien, dang.length ? `${dang[0].soPhieu} đang duyệt` : 'chưa lập ĐNTT'].filter(Boolean).join(' · ') };
  }
  return { text: 'Chờ kho nhận hàng', cls: 'bg-violet-100 text-violet-700', buoc: 6, hd, ...(mien ? { phu: mien } : {}) };
}

const coGia = (i: any) => Number(i.donGia) > 0 && !!i.chonNCC;

/** PO tách từ một phiếu ĐNMH */
export const poCuaDNMH = (d: { soPhieu: string }, pos: any[]) => pos.filter(p => p.nguonDNMH === d.soPhieu);

/** Trạng thái của cả phiếu ĐNMH */
export function trangThaiDNMH(d: any, pos: any[] = []): NhanTT & { phu?: string } {
  if (d.biTuChoi || d.status === 'rejected') return NH.tuChoi;
  if (d.status === 'received') return NH.veKho;
  const items: any[] = d.items || [];
  if (!d.duyetBoi) {
    const du = items.length > 0 && items.every(coGia);
    const so = items.filter(coGia).length;
    return du ? { ...NH.choDuyetBG, phu: `${items.length} mã đã có giá` } : { ...NH.choBaoGia, phu: `báo giá ${so}/${items.length}` };
  }
  if (d.status !== 'ordered') return NH.choPhatHanh;
  const ds = poCuaDNMH(d, pos);
  if (ds.length === 0) return NH.daPhatHanh;
  if (ds.every(p => p.status === 'received')) return ds.some(p => p.nhanThieu) ? NH.nhanMotPhan : NH.veKho;
  if (ds.some(p => p.status === 'received')) return { ...NH.nhanMotPhan, phu: `${ds.filter(p => p.status === 'received').length}/${ds.length} PO đã nhận` };
  if (ds.every(p => p.status === 'confirmed')) return NH.nccXacNhan;
  if (ds.some(p => p.status === 'sent' || p.status === 'confirmed')) return { ...NH.daGui, phu: `${ds.filter(p => p.status !== 'issued').length}/${ds.length} PO đã gửi` };
  return NH.daPhatHanh;
}

/** Nhóm đếm cho thẻ thống kê */
export const laChoBaoGia = (d: any) => trangThaiDNMH(d).buoc === 1;
export const laChoDuyetBG = (d: any) => trangThaiDNMH(d).buoc === 2;

export interface TheoDoiDong {
  tt: NhanTT;
  soDNMH?: string;
  soPO?: string;
  ncc?: string;
  slDat?: number;
  slNhan?: number;
  hopDong?: string;
  /** Hợp đồng là nguyên tắc */
  nguyenTac?: boolean;
  /** Đã thanh toán / giá trị PO (tỷ lệ %) */
  daTT?: number;
  ptTT?: number;
}

/**
 * Theo dõi một đầu mục (dự án + mã vật tư) qua các khâu sau ĐNMH.
 * dsDon: phiếu ĐNMH; pos: đơn đặt hàng NCC; hds: hợp đồng NCC; dntt: đề nghị thanh toán.
 */
export function theoDoiDauMuc(projectCode: string, materialCode: string, dsDon: any[], pos: any[], hds: HopDong[] = [], dntt: any[] = []): TheoDoiDong {
  const don = dsDon
    .filter(d => d.projectCode === projectCode && !d.biTuChoi && d.status !== 'rejected' && d.status !== 'cancelled' && (d.items || []).some((i: any) => i.materialCode === materialCode))
    .sort((a, b) => String(b.soPhieu || '').localeCompare(String(a.soPhieu || '')))[0];
  if (!don) return { tt: NH.chuaLap };
  const dong = (don.items || []).find((i: any) => i.materialCode === materialCode) || {};
  const soDNMH = don.soPhieu;
  if (!don.duyetBoi) return { tt: coGia(dong) ? NH.choDuyetBG : NH.choBaoGia, soDNMH, ncc: dong.chonNCC };
  if (don.status !== 'ordered' && don.status !== 'received') return { tt: NH.choPhatHanh, soDNMH, ncc: dong.chonNCC };
  const p = poCuaDNMH(don, pos).find(x => (x.items || []).some((i: any) => i.materialCode === materialCode));
  if (!p) return { tt: don.status === 'received' ? NH.veKho : NH.daPhatHanh, soDNMH, ncc: dong.chonNCC };
  const slDat = Number((p.items || []).find((i: any) => i.materialCode === materialCode)?.quantity) || 0;
  const nhan = (p.dongNhan || []).find((x: any) => x.materialCode === materialCode);
  const slNhan = nhan ? Number(nhan.slNhan) || 0 : (p.status === 'received' ? slDat : 0);
  const ttPO = trangThaiPO(p, hds, dntt);
  const tt = p.status === 'received' ? (slNhan + 1e-9 >= slDat ? NH.veKho : NH.nhanMotPhan)
    : p.status === 'confirmed' ? { text: ttPO.text, cls: ttPO.cls, buoc: 5 } : p.status === 'sent' ? NH.daGui : NH.daPhatHanh;
  const hd = hopDongCuaDon(p, hds);
  const tong = Number(p.tongTien) || 0;
  const daTT = dntt.filter(x => x.poId === p.id && x.status === 'paid').reduce((a, x) => a + (Number(x.soTien) || 0), 0);
  return {
    tt, soDNMH, soPO: p.soPO, ncc: p.supplierName, slDat, slNhan,
    hopDong: hd?.soHD, nguyenTac: hd?.phamVi === 'nguyen_tac',
    daTT, ptTT: tong > 0 ? Math.round(daTT / tong * 100) : 0,
  };
}
