/**
 * ĐỀ NGHỊ CUNG CẤP THẦU PHỤ / ĐỘI NHÓM (collection subcontractRequests) — lập từ Scope thi công.
 *
 * Quy trình giống Đề nghị mua hàng:
 *   1. CHỜ BÁO GIÁ        — thu báo giá của các thầu phụ / đội nhóm cho từng đầu mục, chọn đơn vị cho mỗi dòng
 *   2. TRÌNH DUYỆT        — mọi dòng đã có giá và đã chọn đơn vị → người lập trình duyệt:
 *                           Quản lý dự án duyệt (bước "dntp_qlda") → CEO duyệt (bước "dntp_ceo"),
 *                           cùng khung duyệt với ĐNVT công trường (ý kiến, trả lại sửa báo giá, từ chối)
 *   3. ĐÃ DUYỆT           — THỰC HIỆN HỢP ĐỒNG: mỗi đơn vị một hợp đồng, số tự tạo (lib/hopDongCongTruong), tải mẫu .docx,
 *                           upload bản đã ký → hợp đồng hiệu lực → mới được đề nghị tạm ứng / thanh toán
 *   4. ĐÃ GIAO THẦU
 *   5. NGHIỆM THU · QUYẾT TOÁN — mỗi phiếu giao khoán ghi giá trị quyết toán sau cùng, kèm ảnh biên bản nghiệm thu
 *      có chữ ký giữa Chỉ huy trưởng / Giám sát và thầu phụ / đội nhóm. Quyết toán hết các phiếu → "Đã quyết toán".
 *
 * ĐỀ NGHỊ CUNG ỨNG (loai 'cung_ung', số DNCU-…) đi cùng quy trình, chỉ khác nội dung bước cuối:
 *   giao thầu → ĐẶT HÀNG (tách đơn đặt hàng theo NCC, số DHCU-…) · nghiệm thu, quyết toán → GIAO NHẬN HÀNG HOÁ
 *   (SL thực nhận, người nhận / người giao, ảnh phiếu giao hàng). Thanh toán theo đơn: Trưởng BP → CEO → Kế toán.
 */
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { Send, CalendarClock, CheckCircle2, ClipboardCheck, Download, Eye, FileSpreadsheet, FileText, HardHat, Loader2, Pencil, Plus, Trash2, Upload, Users, Wallet, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useQuyen } from '../lib/phanQuyen';
import { tienVN } from '../lib/projectCodes';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { kiemTraTrungDauMuc, lyDoKhongXoaVi, soPhieuTiep } from '../lib/trangThaiWbs';
import { buocQLDACEO, KhungDuyet2Buoc, lucCua, ThanhBuocDuyet } from './KhungDuyet2Buoc';
import { ThanhToanGK } from './ThanhToanThauPhu';
import { taiBienBan } from '../lib/bienBanNghiemThu';
import { batBuocTep, GHI_CHU_DEMO_TEP } from '../lib/banDemo';
import { lapHopDong, loaiHDCT, taiMauHopDong, thongTinBenB, type HopDongDon } from '../lib/hopDongCongTruong';
import { OHopDongDon } from './OHopDongDon';
import { CanhBaoVuotNS } from './BangNganSachWBS';
import { chiaTheoTiLe } from '../lib/scopeLines';
import { useNganSachWBS, vuotTheoDong, type MucVuot } from '../lib/nganSachWBS';

export interface BaoGiaTP { nhaThau: string; donGia: number }

/** Điều khoản đơn vị đưa ra khi báo giá — duyệt cùng báo giá, chép sang phiếu giao khoán */
export interface DieuKhoanNT {
  /** Tạm ứng (% giá trị giao khoán) */
  tamUng: number;
  /** Các đợt / điều kiện thanh toán, ví dụ "Tạm ứng 30%, 60% khi nghiệm thu, 10% sau bảo hành" */
  thanhToan: string;
  /** Thời gian thực hiện (ngày) */
  soNgay: number;
  /** Ngày bắt đầu, hoàn thành dự kiến (yyyy-mm-dd) */
  batDau: string;
  ketThuc: string;
}
export const DK_RONG: DieuKhoanNT = { tamUng: 0, thanhToan: '', soNgay: 0, batDau: '', ketThuc: '' };
const ngayVN = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
/** Cộng ngày cho chuỗi yyyy-mm-dd (ngày thứ nhất tính là ngày bắt đầu) */
export const congNgay = (d: string, n: number) => {
  if (!d || !(n > 0)) return '';
  const t = new Date(`${d}T00:00:00`); t.setDate(t.getDate() + n - 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
export const moTaDK = (d?: DieuKhoanNT) => !d ? '' : [
  d.tamUng > 0 ? `Tạm ứng ${d.tamUng}%` : '',
  d.thanhToan ? `TT: ${d.thanhToan}` : '',
  d.soNgay > 0 ? `${d.soNgay} ngày${d.batDau ? ` (${ngayVN(d.batDau)} → ${ngayVN(d.ketThuc || congNgay(d.batDau, d.soNgay))})` : ''}` : '',
].filter(Boolean).join(' · ');
export const duDK = (d?: DieuKhoanNT) => !!d && !!d.thanhToan.trim() && d.soNgay > 0;
/** Số ngày quá hạn hoàn thành (0 nếu chưa quá / chưa có ngày) */
export const quaHan = (d?: DieuKhoanNT) => {
  const kt = d ? (d.ketThuc || congNgay(d.batDau, d.soNgay)) : '';
  if (!kt) return 0;
  const n = Math.floor((Date.now() - new Date(`${kt}T23:59:59`).getTime()) / 86400000);
  return n > 0 ? n : 0;
};
export interface DongTP {
  maBOQ: string; wbsCode: string; name: string; unit: string; quantity: number;
  baoGia: BaoGiaTP[]; chonNT?: string; donGia?: number; ghiChu?: string;
  /** Dòng phân rã nhân công ở Scope thi công */
  scopeLineId?: string; wbsId?: string; congViec?: string;
  /** Tách từ một dòng gộp (gom mục trùng): các dòng cùng gopKey chung báo giá, đơn vị chọn */
  gopKey?: string;
}
export interface PhieuTP {
  id: string; soPhieu: string; projectCode: string; projectName: string;
  loai: 'thau_phu' | 'doi_nhom' | 'cong_nhat' | 'cung_ung'; hanCan?: string; yeuCau?: string;
  items: DongTP[]; nhaThau: string[];
  /** Điều khoản thanh toán, thời gian thực hiện theo từng đơn vị báo giá */
  dieuKhoanNT?: Record<string, DieuKhoanNT>;
  status: 'cho_bao_gia' | 'cho_qlda' | 'cho_ceo' | 'da_duyet' | 'da_giao' | 'tu_choi';
  duyetBoi?: string; duyetLuc?: string; lyDoTuChoi?: string;
  /** QLDA / CHT trình → Trưởng BP dự án duyệt (trường qlda*, giữ tên cũ) → CEO duyệt (cùng tên trường với ĐNVT công trường) */
  trinhBoi?: string; trinhLuc?: string;
  /** Vượt ngân sách BOQ khi trình: các mục vượt và lý do người trình ghi */
  vuotNS?: MucVuot[]; lyDoVuotNS?: string;
  qldaBoi?: string; qldaUid?: string; qldaLuc?: any; qldaYKien?: string;
  ceoBoi?: string; ceoLuc?: any; ceoYKien?: string;
  tuChoi?: { buoc: 'qlda' | 'ceo'; boi: string; luc: string; lyDo: string };
  traLai?: { buoc: 'qlda' | 'ceo'; boi: string; luc: string; lyDo: string };
  giaoThau?: Array<{ soGK: string; nhaThau: string; tong: number; soDong: number; dieuKhoan?: DieuKhoanNT; dkSuaBoi?: string; quyetToan?: QuyetToanGK; hopDong?: HopDongDon }>;
  giaoLuc?: string; giaoBoi?: string;
  createdByName?: string; createdBy?: string; taoLuc?: string; createdAt?: any;
}

/** Khối lượng, giá trị thực tế nghiệm thu của một đầu mục */
export interface DongQT {
  maBOQ: string; wbsCode: string; name: string; unit: string;
  klGiao: number; donGiaGiao: number;
  klThucTe: number; donGiaThucTe: number; giaTriThucTe: number;
}

/** Quyết toán một phiếu giao khoán sau nghiệm thu */
export interface QuyetToanGK {
  /** Giá trị quyết toán sau cùng = Σ giá trị thực tế các đầu mục + điều chỉnh khác */
  giaTri: number;
  /** Khối lượng thực tế từng đầu mục (phiếu cũ có thể chưa có) */
  dong?: DongQT[];
  /** Điều chỉnh khác (+ phát sinh ngoài khối lượng / − khấu trừ) */
  dieuChinh?: number;
  ngayNghiemThu: string;
  /** Người nghiệm thu phía công ty (CHT / Giám sát) */
  nghiemThuBoi: string;
  /** Đại diện thầu phụ / đội ký biên bản */
  daiDienNT: string;
  ghiChu: string;
  tep: Array<{ id: string; name: string; size: number; fileId: string }>;
  boi: string;
  luc: string;
}
export const tongQuyetToan = (p: Pick<PhieuTP, 'giaoThau'>) => (p.giaoThau || []).reduce((a, g) => a + (g.quyetToan?.giaTri || 0), 0);

export const TEN_LOAI_TP = { thau_phu: 'Thầu phụ', doi_nhom: 'Đội nhóm', cong_nhat: 'Công nhật', cung_ung: 'Cung ứng' } as const;
const tenBenNhan = (l?: string) => l === 'doi_nhom' ? 'đội nhóm' : l === 'cong_nhat' ? 'tổ trưởng công nhật' : 'thầu phụ';
export const laCungUng = (l?: string) => l === 'cung_ung';
/** Chữ theo loại đề nghị: thầu phụ / đội nhóm (giao thầu → nghiệm thu, quyết toán) · cung ứng (đặt hàng → giao nhận hàng hoá) */
export const chuTP = (l?: string) => laCungUng(l) ? {
  tieuDe: 'Đề nghị cung ứng', tienTo: 'DNCU', tienToGK: 'DHCU', donVi: 'NCC', themDonVi: 'Thêm NCC báo giá', goiYDonVi: 'Tên nhà cung cấp báo giá',
  giao: 'Thực hiện hợp đồng', daGiao: 'Đang thực hiện HĐ', choGiao: 'chờ thực hiện hợp đồng', phieuGiao: 'Hợp đồng thực hiện', giaTriGiao: 'Giá trị HĐ', giaTriGiaoTu: 'hợp đồng',
  ketThuc: 'Giao nhận hàng hoá', daKetThuc: 'Đã giao nhận', choKetThuc: 'chờ giao nhận', giaTriKT: 'Giá trị thực nhận', giaTriKTTu: 'thực nhận',
  thoiGian: 'Thời gian giao hàng', thoiGianTu: 'thời gian giao hàng', batDau: 'Ngày đặt', hoanThanh: 'Giao dự kiến', canTu: 'Cần hàng từ ngày', yeuCau: 'Quy cách, xuất xứ, vận chuyển…',
  klGiao: 'SL đặt', donGiaGiao: 'Đơn giá đặt', klThucTe: 'SL thực nhận', donGiaThucTe: 'Đơn giá thực tế', bangKT: 'Số lượng · giá trị thực nhận', ngayKT: 'Ngày giao nhận',
  nguoiCT: 'CHT / Thủ kho nhận hàng', daiDien: 'Người giao (NCC)', ghiChuKT: 'Ghi chú giao nhận', goiYGhiChuKT: 'Thiếu / hỏng / đổi trả, chênh số lượng…',
  bienBan: 'Ảnh phiếu giao hàng / biên bản giao nhận có ký (người nhận và người giao)', luuKT: 'Lưu giao nhận', chuaAnh: 'Chưa có ảnh phiếu giao hàng.', excel: 'ĐƠN ĐẶT HÀNG', sheet: 'Đặt hàng',
  dkMau: ['Thanh toán 100% sau giao nhận', 'Tạm ứng 30%, 70% sau giao nhận đủ hàng', '50% khi đặt hàng, 50% sau giao nhận', 'Thanh toán 30 ngày sau giao nhận, kèm hoá đơn'],
  goiYDK: 'VD: 70% sau giao nhận đủ hàng',
} : {
  tieuDe: 'Đề nghị nhân công', tienTo: 'DNTP', tienToGK: 'GK', donVi: 'đơn vị', themDonVi: 'Thêm đơn vị báo giá', goiYDonVi: l === 'thau_phu' ? 'Tên thầu phụ báo giá' : l === 'cong_nhat' ? 'Tên tổ trưởng / người nhận công nhật' : 'Tên đội / tổ trưởng báo giá',
  giao: 'Thực hiện hợp đồng', daGiao: 'Đang thực hiện HĐ', choGiao: 'chờ thực hiện hợp đồng', phieuGiao: 'Hợp đồng thực hiện', giaTriGiao: 'Giá trị HĐ', giaTriGiaoTu: 'hợp đồng',
  ketThuc: 'Nghiệm thu · quyết toán', daKetThuc: 'Đã quyết toán', choKetThuc: 'chờ nghiệm thu', giaTriKT: 'Giá trị quyết toán', giaTriKTTu: 'quyết toán',
  thoiGian: 'Thời gian thực hiện', thoiGianTu: 'thời gian thực hiện', batDau: 'Bắt đầu', hoanThanh: 'Hoàn thành', canTu: 'Cần có mặt từ ngày', yeuCau: 'Nhân lực, thiết bị, an toàn…',
  klGiao: 'KL giao', donGiaGiao: 'Đơn giá giao', klThucTe: 'KL thực tế', donGiaThucTe: 'Đơn giá thực tế', bangKT: 'Khối lượng · giá trị thực tế nghiệm thu', ngayKT: 'Ngày nghiệm thu',
  nguoiCT: 'CHT / Giám sát nghiệm thu', daiDien: `Đại diện ${tenBenNhan(l)} ký`, ghiChuKT: 'Ghi chú quyết toán', goiYGhiChuKT: 'Phát sinh tăng / giảm khối lượng, khấu trừ…',
  bienBan: `Ảnh biên bản nghiệm thu có ký (CHT / Giám sát và ${tenBenNhan(l)})`, luuKT: 'Lưu quyết toán', chuaAnh: 'Chưa có ảnh biên bản.', excel: 'PHIẾU GIAO KHOÁN', sheet: 'Giao khoán',
  dkMau: ['Thanh toán 100% sau nghiệm thu', '70% khi nghiệm thu, 30% sau quyết toán', '60% khi nghiệm thu, 30% sau quyết toán, 10% sau bảo hành', 'Thanh toán theo khối lượng nghiệm thu từng đợt (15 ngày / lần)', 'Thanh toán theo tuần theo khối lượng thực hiện'],
  goiYDK: 'VD: 60% khi nghiệm thu, 10% sau bảo hành',
};
const coGia = (d: DongTP) => !!d.chonNT && Number(d.donGia) > 0;

/**
 * Trạng thái hiển thị: báo giá → trình duyệt (QLDA → CEO) → giao thầu → nghiệm thu, quyết toán.
 * buoc: 1 báo giá (duGia = đủ giá, chờ trình) · 2 chờ duyệt (QLDA / CEO) · 3 đã duyệt chờ giao thầu · 4 đã giao · 5 quyết toán xong
 */
export function trangThaiTP(p: PhieuTP): { text: string; cls: string; buoc: number; phu?: string; duGia?: boolean; hdDu?: boolean } {
  const C = chuTP(p.loai);
  if (p.status === 'tu_choi') return { text: 'Bị từ chối', cls: 'bg-rose-100 text-rose-700', buoc: -1 };
  if (p.status === 'da_giao') {
    const gk = p.giaoThau || [];
    const qt = gk.filter(g => g.quyetToan).length;
    const ky = gk.filter(g => g.hopDong?.hieuLuc).length;
    if (gk.length && qt === gk.length) return { text: laCungUng(p.loai) ? 'Đã giao nhận hàng hoá' : 'Đã quyết toán', cls: 'bg-emerald-100 text-emerald-700', buoc: 5, hdDu: true, phu: `${C.giaTriKTTu} ${tienVN(tongQuyetToan(p))} đ` };
    if (ky < gk.length) return { text: `Thực hiện HĐ · đã ký ${ky}/${gk.length}`, cls: 'bg-amber-100 text-amber-700', buoc: 4, hdDu: false, phu: 'upload hợp đồng đã ký để tạm ứng / thanh toán' };
    return { text: qt ? `${C.daGiao} · ${laCungUng(p.loai) ? 'giao nhận' : 'quyết toán'} ${qt}/${gk.length}` : `${C.daGiao} · ${C.choKetThuc}`, cls: 'bg-indigo-100 text-indigo-700', buoc: 4, hdDu: true };
  }
  if (p.status === 'da_duyet') return { text: `Đã duyệt · ${C.choGiao}`, cls: 'bg-sky-100 text-sky-700', buoc: 3 };
  if (p.status === 'cho_qlda') return { text: 'Chờ Trưởng BP duyệt', cls: 'bg-amber-100 text-amber-700', buoc: 2, phu: `trình bởi ${p.trinhBoi || p.createdByName || '—'}` };
  if (p.status === 'cho_ceo') return { text: 'Chờ CEO duyệt', cls: 'bg-orange-100 text-orange-700', buoc: 2, phu: `Trưởng BP ${p.qldaBoi || ''} đã duyệt` };
  const so = p.items.filter(coGia).length;
  return so === p.items.length && so > 0
    ? { text: 'Đủ báo giá · chờ trình duyệt', cls: 'bg-orange-100 text-orange-700', buoc: 1, duGia: true, phu: `${so} đầu mục đã chọn ${C.donVi}` }
    : { text: 'Chờ báo giá', cls: 'bg-amber-100 text-amber-700', buoc: 1, phu: `đã chọn ${so}/${p.items.length}` };
}

export function useDeNghiThauPhu() {
  const [ds, setDs] = useState<PhieuTP[]>([]);
  useEffect(() => onSnapshot(collection(db, 'subcontractRequests'), s => setDs(s.docs.map(d => ({ id: d.id, items: [], nhaThau: [], ...(d.data() as any) } as PhieuTP))
    .sort((a, b) => (b.soPhieu || '').localeCompare(a.soPhieu || ''))), () => setDs([])), []);
  return ds;
}

const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const oNho = 'px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

/* ------------------------------------------------------------------ */
/*  Form lập đề nghị từ các đầu mục đã chọn                            */
/* ------------------------------------------------------------------ */
export const FormLapThauPhu: React.FC<{
  projectCode: string; projectName: string;
  dauMuc: Array<{ maBOQ: string; wbsCode: string; name: string; unit: string; quantity: number; ghiChu?: string; scopeLineId?: string; wbsId?: string; congViec?: string; gopKey?: string }>;
  onClose: () => void; onXong: () => void;
  /** 'cung_ung' — đề nghị cung ứng (báo giá NCC → duyệt → đặt hàng → giao nhận hàng hoá) */
  nhom?: 'thau_phu' | 'cung_ung';
  /** Nhóm phân rã Scope của các dòng: nhân công / giao khoán */
  nhomCU?: 'nhan_cong' | 'giao_khoan';
}> = ({ projectCode, projectName, dauMuc, onClose, onXong, nhom = 'thau_phu', nhomCU = 'nhan_cong' }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  // Giao khoán: thầu phụ · Nhân công: đội nhóm hoặc công nhật
  const [loai, setLoai] = useState<PhieuTP['loai']>(nhom === 'cung_ung' ? 'cung_ung' : nhomCU === 'giao_khoan' ? 'thau_phu' : 'doi_nhom');
  const CF = chuTP(loai);
  const [hanCan, setHanCan] = useState('');
  const [yeuCau, setYeuCau] = useState('');
  type DauMuc = (typeof dauMuc)[number];
  /** Gom mục trùng: các dòng cùng gopKey (cùng công việc, ĐVT ở nhiều mục WBS) thành một dòng, cộng khối lượng */
  const [dong, setDong] = useState(() => {
    const m = new Map<string, DauMuc[]>();
    dauMuc.forEach((d, k) => { const key = d.gopKey || `_${k}`; m.set(key, [...(m.get(key) || []), d]); });
    return [...m.values()].map(g => g.length === 1
      ? { ...g[0], ghiChu: g[0].ghiChu || '', gop: undefined as DauMuc[] | undefined }
      : {
        ...g[0], name: [...new Set(g.map(x => (x.name || '').trim()).filter(Boolean))].join(' / '),
        maBOQ: g.map(x => x.maBOQ).join(' + '), wbsCode: g.map(x => x.wbsCode).join(' + '),
        quantity: Math.round(g.reduce((a, x) => a + (Number(x.quantity) || 0), 0) * 1000) / 1000,
        ghiChu: [...new Set(g.map(x => (x.ghiChu || '').trim()).filter(Boolean))].join(' · '),
        congViec: `Gộp ${g.length} mục WBS: ${g.map(x => `${x.wbsCode} (${(Number(x.quantity) || 0).toLocaleString('vi-VN')})`).join(' + ')}`, gop: g,
      });
  });
  const [dangLuu, setDangLuu] = useState(false);

  const luu = async () => {
    // Dòng gộp tách lại theo từng dòng phân rã, chia khối lượng theo tỉ lệ khối lượng gốc
    const hopLe = dong.filter(d => d.quantity > 0).flatMap(d => {
      const { gop, ...r } = d;
      if (!gop) return [r];
      const sl = chiaTheoTiLe(d.quantity, gop.map(x => Number(x.quantity) || 0));
      return gop.map((x, k) => ({ ...x, quantity: sl[k], ghiChu: r.ghiChu, gopKey: x.gopKey }));
    });
    if (!hopLe.length) return showError('Nhập khối lượng đề nghị cho ít nhất một đầu mục.', 'Thiếu khối lượng');
    setDangLuu(true);
    try {
      const snap = await getDocs(query(collection(db, 'subcontractRequests'), where('projectCode', '==', projectCode)));
      const trung = await kiemTraTrungDauMuc(projectCode, hopLe.map(d => d.scopeLineId ? { maBOQ: d.maBOQ, code: d.maBOQ, lineId: d.scopeLineId } : { maBOQ: d.maBOQ, code: d.wbsCode }));
      if (trung) { setDangLuu(false); return showError(trung, 'Đầu mục đã có đề nghị'); }
      const soPhieu = `${CF.tienTo}-${projectCode}-${soPhieuTiep(snap.docs.map(d => d.data()), `${CF.tienTo}-${projectCode}-`)}`;
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      const refTP = await addDoc(collection(db, 'subcontractRequests'), {
        soPhieu, projectCode, projectName, loai, hanCan, yeuCau: yeuCau.trim(),
        items: hopLe.map(d => ({ ...d, ghiChu: d.ghiChu.trim(), baoGia: [], chonNT: '', donGia: 0 })), nhaThau: [],
        ...(hopLe.some(d => d.scopeLineId) ? { nhomCU, scopeLineIds: hopLe.map(d => d.scopeLineId).filter(Boolean) } : {}),
        status: 'cho_bao_gia', createdBy: user?.uid || '', createdByName: nguoi, taoLuc: new Date().toLocaleString('vi-VN'), createdAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        title: `Đề nghị ${TEN_LOAI_TP[loai].toLowerCase()} ${soPhieu} · chờ báo giá`,
        content: `${nguoi} lập ${laCungUng(loai) ? 'đề nghị cung ứng' : `đề nghị cung cấp ${TEN_LOAI_TP[loai].toLowerCase()}`} cho ${hopLe.length} đầu mục dự án ${projectCode}. Thu báo giá, chọn ${CF.donVi} rồi trình duyệt.`,
        type: 'info', targetRoles: ['project_manager', 'project_lead', 'admin'], targetUsers: [], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
        refCollection: 'subcontractRequests', refId: refTP.id,
      }).catch(() => {});
      showSuccess(`Đã lập ${soPhieu} — bước 1: chờ báo giá.`);
      onXong();
    } catch (e) { console.error(e); showError('Không lập được phiếu.'); }
    finally { setDangLuu(false); }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full max-h-full overflow-y-auto rounded-lg border border-slate-200 shadow-2xl cua-so-lon">
        <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between z-10">
          <div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{projectCode} · {projectName}</p>
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><Users size={18} className="text-indigo-600" /> {nhom === 'cung_ung' ? 'Đề nghị cung ứng' : nhomCU === 'giao_khoan' ? 'Đề nghị giao khoán · thầu phụ' : 'Đề nghị nhân công · đội nhóm / công nhật'}</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {nhom === 'cung_ung' ? (
              <div>
                <label className={nhanCls}>Loại</label>
                <div className="px-3 py-2 rounded-lg bg-slate-100 text-[11px] font-black uppercase text-indigo-700">Cung ứng · NCC báo giá</div>
              </div>
            ) : nhomCU === 'giao_khoan' ? (
              <div>
                <label className={nhanCls}>Loại</label>
                <div className="px-3 py-2 rounded-lg bg-slate-100 text-[11px] font-black uppercase text-indigo-700">Thầu phụ · khoán gọn</div>
              </div>
            ) : <div>
              <label className={nhanCls}>Loại</label>
              <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                {(['doi_nhom', 'cong_nhat'] as const).map(k => (
                  <button key={k} onClick={() => setLoai(k)} className={`flex-1 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase cursor-pointer ${loai === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>{TEN_LOAI_TP[k]}</button>
                ))}
              </div>
            </div>}
            <div>
              <label className={nhanCls}>{CF.canTu}</label>
              <input type="date" value={hanCan} onChange={e => setHanCan(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Yêu cầu chung</label>
              <input value={yeuCau} onChange={e => setYeuCau(e.target.value)} placeholder={CF.yeuCau} className={inputCls} />
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-3 py-2">Đầu mục (scope)</th><th className="px-3 py-2 w-16">ĐVT</th>
                  <th className="px-3 py-2 w-32 text-right">KL đề nghị</th><th className="px-3 py-2">Ghi chú</th><th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {dong.map((d, i) => (
                  <tr key={d.maBOQ} className="border-t border-slate-200">
                    <td className="px-3 py-2"><div className="text-[11px] font-mono text-indigo-700">{d.gop && <span className="mr-1.5 px-1.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 font-sans font-black text-[10px]">Gộp {d.gop.length}</span>}{d.maBOQ}</div><div className="text-xs text-slate-700">{d.name}</div>{d.congViec && <div className="text-[10px] text-slate-400">{d.congViec}</div>}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">{d.unit || '—'}</td>
                    <td className="px-3 py-2"><input type="number" min={0} value={d.quantity || ''} onChange={e => setDong(x => x.map((y, k) => k === i ? { ...y, quantity: Number(e.target.value) } : y))} className={`${oNho} w-full text-right font-bold`} /></td>
                    <td className="px-3 py-2"><input value={d.ghiChu} onChange={e => setDong(x => x.map((y, k) => k === i ? { ...y, ghiChu: e.target.value } : y))} className={`${oNho} w-full`} /></td>
                    <td className="px-1"><button onClick={() => setDong(x => x.filter((_, k) => k !== i))} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">{nhom === 'cung_ung'
            ? 'Quy trình như đề nghị thầu phụ: bước 1 thu báo giá các NCC, chọn NCC và ghi điều khoản thanh toán, thời gian giao hàng → bước 2 Trưởng BP dự án duyệt → CEO duyệt → đặt hàng (tách đơn theo NCC) → giao nhận hàng hoá.'
            : nhomCU === 'giao_khoan'
              ? 'Giao khoán cho thầu phụ: bước 1 thu báo giá các thầu phụ, chọn đơn vị, ghi điều khoản → bước 2 Trưởng BP dự án → CEO duyệt → giao khoán → nghiệm thu, quyết toán.'
              : 'Nhân công giao đội nhóm hoặc trả công nhật: bước 1 thu báo giá / đơn giá công các đội, tổ trưởng → bước 2 Trưởng BP dự án → CEO duyệt → giao việc → nghiệm thu, quyết toán.'}</p>
        </div>
        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
            {dangLuu && <Loader2 size={14} className="animate-spin" />} Lập đề nghị
          </button>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Danh sách + chi tiết: nhập báo giá, chọn đơn vị, duyệt, giao thầu  */
/* ------------------------------------------------------------------ */
export const DanhSachThauPhu: React.FC<{ quyenLap: boolean; locDuAn?: string; yeuCauMo?: { id: string; n: number } | null; nhom?: 'thau_phu' | 'cung_ung'; anKhiTrong?: boolean }> = ({ quyenLap, locDuAn, yeuCauMo, nhom = 'thau_phu', anKhiTrong }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const ds = useDeNghiThauPhu().filter(p => (!locDuAn || p.projectCode === locDuAn) && (nhom === 'cung_ung') === laCungUng(p.loai));
  const [moId, setMoId] = useState<string | null>(null);
  useEffect(() => { if (yeuCauMo?.id) setMoId(yeuCauMo.id); }, [yeuCauMo?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = ds.find(x => x.id === moId) || null;
  const C = chuTP(p?.loai || (nhom === 'cung_ung' ? 'cung_ung' : 'thau_phu'));
  const [nhaThau, setNhaThau] = useState<string[]>([]);
  const [dong, setDong] = useState<DongTP[]>([]);
  const [ntMoi, setNtMoi] = useState('');
  const [dk, setDk] = useState<Record<string, DieuKhoanNT>>({});
  /** Sửa điều khoản của một phiếu giao khoán (phiếu giao trước khi có điều khoản, hoặc điều chỉnh trước nghiệm thu) */
  const [dkGK, setDkGK] = useState<{ soGK: string; d: DieuKhoanNT } | null>(null);
  const [dangLuu, setDangLuu] = useState(false);
  const [goiY, setGoiY] = useState<string[]>([]);
  const tenToi = userProfile?.ten_that || user?.displayName || '';
  /** Kiểm soát ngân sách BOQ theo mục WBS của phiếu đang mở */
  const { kq: nsKq } = useNganSachWBS(p?.projectCode);
  const vuotNS = useMemo(() => (p ? vuotTheoDong(nsKq, p.projectCode, dong.map(d => ({ d, tien: (Number(d.donGia) || 0) * (Number(d.quantity) || 0) })), p.id) : []), [nsKq, p, dong]);
  const [lyDoVuot, setLyDoVuot] = useState('');
  useEffect(() => { setLyDoVuot(p?.lyDoVuotNS || ''); }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const { roles } = useAuth();
  /** Nghiệm thu, quyết toán: Chỉ huy trưởng / Giám sát / QLDA */
  const quyenQT = quyenLap || roles.includes('site_supervisor');
  const [qtMo, setQtMo] = useState<string | null>(null);
  /** Xoá phiếu: người lập khi còn chờ báo giá; admin mọi lúc (đã giao thầu / quyết toán thì cảnh báo rõ) */
  const xoaDuoc = (x: PhieuTP) => roles.includes('admin') || (x.status === 'cho_bao_gia' && !!user?.uid && x.createdBy === user.uid);
  const xoaPhieu = async (x: PhieuTP) => {
    // Chỉ xoá được khi chưa tạm ứng / thanh toán
    const chan = await lyDoKhongXoaVi('subcontractRequestId', x.id, x.soPhieu).catch(() => '');
    if (chan) return showError(chan, 'Không xoá được phiếu');
    const daGiao = x.status === 'da_giao';
    const coQT = (x.giaoThau || []).some(g => g.quyetToan);
    showConfirm({
      title: `Xoá ${chuTP(x.loai).tieuDe.toLowerCase()}`,
      message: daGiao
        ? `Phiếu ${x.soPhieu} ${chuTP(x.loai).daGiao.toUpperCase()}${coQT ? ` và CÓ ${laCungUng(x.loai) ? 'GIAO NHẬN' : 'QUYẾT TOÁN'}` : ''} (${(x.giaoThau || []).map(g => g.soGK).join(', ')}). Xoá phiếu sẽ xoá luôn ${chuTP(x.loai).giaTriGiaoTu}${coQT ? `, ${laCungUng(x.loai) ? 'giao nhận' : 'quyết toán'}` : ''} và mở lại các đầu mục để lập đề nghị mới. Vẫn xoá?`
        : `Xoá phiếu ${x.soPhieu}? Các đầu mục được mở lại để lập đề nghị mới. Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'subcontractRequests', x.id));
          // Hợp đồng đã lập từ phiếu chuyển "Đã huỷ" ở Quản lý Hợp đồng
          for (const g of x.giaoThau || []) if (g.hopDong?.contractId) await updateDoc(doc(db, 'contracts', g.hopDong.contractId), { trangThai: 'huy', ghiChu: `Huỷ theo xoá ${x.soPhieu}` }).catch(() => {});
          setMoId(null);
          showSuccess(`Đã xoá ${x.soPhieu}.`);
        } catch { showError('Không xoá được phiếu.'); }
      },
    });
  };
  const [qtForm, setQtForm] = useState<{ giaTri: number; dong: DongQT[]; dieuChinh: number; ngayNghiemThu: string; nghiemThuBoi: string; daiDienNT: string; ghiChu: string; tep: QuyetToanGK['tep'] }>({ giaTri: 0, dong: [], dieuChinh: 0, ngayNghiemThu: '', nghiemThuBoi: '', daiDienNT: '', ghiChu: '', tep: [] });
  const lamTron = (n: number) => Math.round(n);
  /** Cập nhật một dòng khối lượng / đơn giá thực tế → tính lại giá trị thực tế và giá trị quyết toán */
  const suaDongQT = (i: number, truong: 'klThucTe' | 'donGiaThucTe', v: number) => setQtForm(x => {
    const dong = x.dong.map((d, k) => {
      if (k !== i) return d;
      const m = { ...d, [truong]: Math.max(0, v || 0) };
      return { ...m, giaTriThucTe: lamTron(m.klThucTe * m.donGiaThucTe) };
    });
    return { ...x, dong, giaTri: dong.reduce((a, d) => a + d.giaTriThucTe, 0) + (x.dieuChinh || 0) };
  });
  const suaDieuChinh = (v: number) => setQtForm(x => ({ ...x, dieuChinh: v || 0, giaTri: x.dong.reduce((a, d) => a + d.giaTriThucTe, 0) + (v || 0) }));
  const [dangTaiQT, setDangTaiQT] = useState(0);
  const moQT = (g: NonNullable<PhieuTP['giaoThau']>[number]) => {
    setQtMo(g.soGK);
    const dong: DongQT[] = (p?.items || []).filter(d => d.chonNT === g.nhaThau).map(d => ({
      maBOQ: d.maBOQ, wbsCode: d.wbsCode, name: d.name, unit: d.unit,
      klGiao: Number(d.quantity) || 0, donGiaGiao: Number(d.donGia) || 0,
      klThucTe: Number(d.quantity) || 0, donGiaThucTe: Number(d.donGia) || 0,
      giaTriThucTe: lamTron((Number(d.quantity) || 0) * (Number(d.donGia) || 0)),
    }));
    setQtForm({ giaTri: dong.length ? dong.reduce((a, d) => a + d.giaTriThucTe, 0) : g.tong, dong, dieuChinh: 0, ngayNghiemThu: new Date().toISOString().slice(0, 10), nghiemThuBoi: tenToi, daiDienNT: '', ghiChu: '', tep: [] });
  };
  const taiAnhQT = async (files: FileList | null) => {
    const ds = Array.from(files || []);
    setDangTaiQT(n => n + ds.length);
    for (const f of ds) {
      try {
        if (!/^image\/|pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { showError(`${f.name}: chỉ nhận ảnh hoặc PDF.`); continue; }
        if (f.size > 15 * 1024 * 1024) { showError(`${f.name} lớn hơn 15MB.`); continue; }
        const r = await luuFileKyThuat(f);
        setQtForm(x => ({ ...x, tep: [...x.tep, { id: r.id, name: r.name, size: r.size, fileId: r.id }] }));
      } catch { showError(`Không tải được ${f.name}.`); }
      finally { setDangTaiQT(n => n - 1); }
    }
  };
  const luuQT = async () => {
    if (!p || !qtMo) return;
    const cu = laCungUng(p.loai);
    if (qtForm.dong.length && qtForm.dong.every(d => !(d.klThucTe > 0))) return showError(cu ? 'Nhập số lượng thực nhận cho ít nhất một đầu mục.' : 'Nhập khối lượng thực tế nghiệm thu cho ít nhất một đầu mục.', 'Thiếu khối lượng');
    if (!(qtForm.giaTri > 0)) return showError(`${C.giaTriKT} phải lớn hơn 0.`, 'Thiếu giá trị');
    if (batBuocTep() && !qtForm.tep.length) return showError(cu ? 'Upload ảnh phiếu giao hàng / biên bản giao nhận có chữ ký người nhận và người giao.' : 'Upload ảnh biên bản nghiệm thu có chữ ký giữa CHT / Giám sát và thầu phụ / đội nhóm.', 'Thiếu biên bản');
    if (!qtForm.nghiemThuBoi.trim() || !qtForm.daiDienNT.trim()) return showError(cu ? 'Ghi tên người nhận hàng (CHT / Thủ kho) và người giao của NCC.' : 'Ghi tên người nghiệm thu (CHT / Giám sát) và đại diện thầu phụ / đội ký biên bản.', 'Thiếu người ký');
    if (dangTaiQT > 0) return showError('Đang tải ảnh, chờ một chút.');
    try {
      const giao = (p.giaoThau || []).map(g => g.soGK !== qtMo ? g : {
        ...g, quyetToan: { ...qtForm, nghiemThuBoi: qtForm.nghiemThuBoi.trim(), daiDienNT: qtForm.daiDienNT.trim(), ghiChu: qtForm.ghiChu.trim(), boi: tenToi, luc: new Date().toLocaleString('vi-VN') },
      });
      await updateDoc(doc(db, 'subcontractRequests', p.id), { giaoThau: giao });
      const g = giao.find(x => x.soGK === qtMo)!;
      const chenh = (g.quyetToan!.giaTri || 0) - g.tong;
      await addDoc(collection(db, 'notifications'), {
        title: `${cu ? 'Giao nhận hàng hoá' : 'Quyết toán'} ${g.soGK} · ${g.nhaThau}`,
        content: `${tenToi} ${cu ? 'ghi giao nhận, giá trị thực nhận' : 'quyết toán'} ${tienVN(g.quyetToan!.giaTri)} đ (${C.giaTriGiaoTu} ${tienVN(g.tong)} đ${chenh ? `, chênh ${chenh > 0 ? '+' : ''}${tienVN(chenh)} đ` : ''}) — dự án ${p.projectCode}, kèm ${g.quyetToan!.tep.length} ảnh ${cu ? 'phiếu giao hàng' : 'biên bản nghiệm thu'}.`,
        type: chenh > 0 ? 'warning' : 'info', targetRoles: ['project_manager', 'accountant', 'ceo', 'admin'], targetUsers: [], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
        refCollection: 'subcontractRequests', refId: p.id,
      }).catch(() => {});
      showSuccess(`Đã ghi ${cu ? 'giao nhận' : 'quyết toán'} ${g.soGK}.`);
      setQtMo(null);
    } catch { showError(`Không lưu được ${C.giaTriKTTu}.`); }
  };

  useEffect(() => { getDocs(collection(db, 'suppliers')).then(s => setGoiY(s.docs.map(d => (d.data() as any).name).filter(Boolean))).catch(() => {}); }, []);
  useEffect(() => { if (p) { setNhaThau(p.nhaThau || []); setDong((p.items || []).map(d => ({ ...d, baoGia: d.baoGia || [] }))); setDk(p.dieuKhoanNT || {}); setDkGK(null); } }, [moId, p?.status]);
  const suaDK = (nt: string, patch: Partial<DieuKhoanNT>) => setDk(x => {
    const d = { ...DK_RONG, ...(x[nt] || {}), ...patch };
    if ('batDau' in patch || 'soNgay' in patch) d.ketThuc = congNgay(d.batDau, d.soNgay) || d.ketThuc;
    return { ...x, [nt]: d };
  });

  /** Dòng cùng gopKey (tách từ một dòng gộp) nhập giá / chọn đơn vị một lần cho cả nhóm */
  const cungGop = (x: DongTP[], i: number, k: number) => k === i || (!!x[i]?.gopKey && x[k].gopKey === x[i].gopKey);
  const suaGia = (i: number, nt: string, gia: number) => setDong(x => x.map((d, k) => {
    if (!cungGop(x, i, k)) return d;
    const baoGia = [...d.baoGia.filter(b => b.nhaThau !== nt), ...(gia > 0 ? [{ nhaThau: nt, donGia: gia }] : [])];
    return { ...d, baoGia, ...(d.chonNT === nt ? { donGia: gia } : {}) };
  }));
  const chonNT = (i: number, nt: string) => setDong(x => x.map((d, k) => cungGop(x, i, k) ? { ...d, chonNT: nt, donGia: d.baoGia.find(b => b.nhaThau === nt)?.donGia || 0 } : d));
  const chonReNhat = () => setDong(x => x.map(d => {
    const r = [...d.baoGia].filter(b => b.donGia > 0).sort((a, b) => a.donGia - b.donGia)[0];
    return r ? { ...d, chonNT: r.nhaThau, donGia: r.donGia } : d;
  }));
  const themNT = () => {
    const t = ntMoi.trim();
    if (!t) return;
    if (nhaThau.includes(t)) return showError(`${C.donVi === 'NCC' ? 'NCC' : 'Đơn vị'} đã có trong bảng báo giá.`);
    setNhaThau([...nhaThau, t]); setNtMoi('');
  };
  const boNT = (nt: string) => { setDk(x => { const y = { ...x }; delete y[nt]; return y; }); setNhaThau(nhaThau.filter(x => x !== nt)); setDong(x => x.map(d => ({ ...d, baoGia: d.baoGia.filter(b => b.nhaThau !== nt), ...(d.chonNT === nt ? { chonNT: '', donGia: 0 } : {}) }))); };

  const luuBaoGia = async (imLang = false) => {
    if (!p) return;
    setDangLuu(true);
    try {
      await updateDoc(doc(db, 'subcontractRequests', p.id), { items: dong, nhaThau, dieuKhoanNT: dk });
      if (!imLang) showSuccess(`Đã lưu báo giá ${p.soPhieu}.`);
    } catch { showError('Không lưu được.'); }
    finally { setDangLuu(false); }
  };
  /** Đủ báo giá, đã chọn đơn vị → QLDA / CHT trình Trưởng BP dự án duyệt, rồi CEO */
  const trinhDuyet = () => {
    if (!p) return;
    if (dong.some(d => !coGia(d))) return showError(`Còn đầu mục chưa có báo giá / chưa chọn ${C.donVi} — chưa trình duyệt được.`, 'Chưa đủ báo giá');
    const thieuDK = [...new Set(dong.map(d => d.chonNT || ''))].filter(nt => nt && !duDK(dk[nt]));
    if (thieuDK.length) return showError(`Ghi điều khoản thanh toán và ${C.thoiGianTu} cho ${C.donVi} được chọn: ${thieuDK.join(', ')}.`, 'Thiếu điều khoản');
    if (vuotNS.length && !lyDoVuot.trim()) return showError(`Phiếu vượt ngân sách BOQ ở ${vuotNS.length} mục WBS — ghi lý do vượt ngân sách trước khi trình.`, 'Vượt ngân sách');
    const tong = dong.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0);
    showConfirm({
      title: `Trình duyệt ${laCungUng(p.loai) ? 'đề nghị cung ứng' : 'thầu phụ / đội nhóm'}`,
      message: `Trình ${p.soPhieu}: ${new Set(dong.map(d => d.chonNT)).size} ${C.donVi} · tổng ${tienVN(tong)} đ? Trưởng BP dự án duyệt trước, rồi CEO. Khi đã trình thì không sửa báo giá được (trừ khi bị trả lại).`,
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'subcontractRequests', p.id), {
            items: dong, nhaThau, dieuKhoanNT: dk, status: 'cho_qlda', trinhBoi: tenToi, trinhLuc: new Date().toISOString(),
            vuotNS, lyDoVuotNS: vuotNS.length ? lyDoVuot.trim() : '',
            qldaBoi: null, qldaUid: null, qldaLuc: null, qldaYKien: null, ceoBoi: null, ceoLuc: null, ceoYKien: null,
          });
          await addDoc(collection(db, 'notifications'), {
            title: `${p.soPhieu} chờ Trưởng BP dự án duyệt`, content: `${tenToi} trình đề nghị ${TEN_LOAI_TP[p.loai].toLowerCase()} ${p.soPhieu} (${p.projectCode}) · ${tienVN(tong)} đ.`,
            type: 'info', targetRoles: ['project_manager'], targetUsers: [], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
            refCollection: 'subcontractRequests', refId: p.id,
          }).catch(() => {});
          showSuccess(`Đã trình ${p.soPhieu} — chờ Trưởng BP dự án duyệt.`);
        } catch { showError('Không trình duyệt được.'); }
      },
    });
  };
  /** Thực hiện hợp đồng: mỗi đơn vị / NCC được chọn một hợp đồng — số tự tạo, ghi vào Quản lý Hợp đồng (chờ ký) */
  const giaoThau = () => {
    if (!p) return;
    const theoNT = new Map<string, DongTP[]>();
    p.items.forEach(d => d.chonNT && theoNT.set(d.chonNT, [...(theoNT.get(d.chonNT) || []), d]));
    const ma = loaiHDCT(p.loai, (p as any).nhomCU);
    showConfirm({
      title: 'Thực hiện hợp đồng',
      message: `Lập ${theoNT.size} hợp đồng (số tự tạo theo hệ thống) cho: ${[...theoNT.keys()].join(', ')}? Hợp đồng chỉ có hiệu lực — và mới được tạm ứng / thanh toán — sau khi upload bản đã ký.`,
      onConfirm: async () => {
        try {
          let i = 0;
          const ds = [...theoNT.entries()];
          const benB = await Promise.all(ds.map(([nt]) => thongTinBenB(nt)));
          const giao = ds.map(([nt, dsDong]) => ({
            soGK: `${C.tienToGK}-${p.soPhieu.replace(/^DN(TP|CU)-/, '')}-${String(++i).padStart(2, '0')}`, nhaThau: nt,
            tong: dsDong.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0), soDong: dsDong.length,
            // Điều khoản đã duyệt cùng báo giá chép sang hợp đồng
            ...(p.dieuKhoanNT?.[nt] ? { dieuKhoan: p.dieuKhoanNT[nt] } : {}),
          }));
          const hd = await lapHopDong(giao.map((g, k) => ({
            ma, projectCode: p.projectCode, projectName: p.projectName, doiTacTen: g.nhaThau, doiTacCode: benB[k].code, giaTri: g.tong,
            ref: { collection: 'subcontractRequests' as const, id: p.id, soPhieu: p.soPhieu, soDon: g.soGK }, nguoi: tenToi,
          })));
          const giaoHD = giao.map((g, k) => ({ ...g, hopDong: hd[k] }));
          await updateDoc(doc(db, 'subcontractRequests', p.id), { status: 'da_giao', giaoThau: giaoHD, giaoBoi: tenToi, giaoLuc: new Date().toLocaleString('vi-VN') });
          showSuccess(`Đã lập hợp đồng ${hd.map(h => h.so).join(', ')} — tải mẫu, ký và upload bản đã ký.`);
        } catch { showError('Không lập được hợp đồng.'); }
      },
    });
  };
  /** Lưu hợp đồng của một đơn (upload bản ký → hiệu lực; phiếu cũ: lập hợp đồng) */
  const luuHD = async (soGK: string, hd: HopDongDon) => {
    if (!p) return;
    await updateDoc(doc(db, 'subcontractRequests', p.id), { giaoThau: (p.giaoThau || []).map(g => g.soGK === soGK ? { ...g, hopDong: hd } : g) });
  };
  const lapHDCu = async (g: NonNullable<PhieuTP['giaoThau']>[number]) => {
    if (!p) return;
    const b = await thongTinBenB(g.nhaThau);
    const [hd] = await lapHopDong([{ ma: loaiHDCT(p.loai, (p as any).nhomCU), projectCode: p.projectCode, projectName: p.projectName, doiTacTen: g.nhaThau, doiTacCode: b.code, giaTri: g.tong,
      ref: { collection: 'subcontractRequests', id: p.id, soPhieu: p.soPhieu, soDon: g.soGK }, nguoi: tenToi }]);
    await luuHD(g.soGK, hd);
    showSuccess(`Đã lập hợp đồng ${hd.so}.`);
  };
  const taiHD = async (g: NonNullable<PhieuTP['giaoThau']>[number]) => {
    if (!p || !g.hopDong) return;
    const b = await thongTinBenB(g.nhaThau);
    await taiMauHopDong({
      ma: loaiHDCT(p.loai, (p as any).nhomCU), soHD: g.hopDong.so, soPhieu: p.soPhieu, soDon: g.soGK, projectCode: p.projectCode, projectName: p.projectName,
      benB: g.nhaThau, benBThongTin: b.info, dieuKhoan: g.dieuKhoan,
      dong: p.items.filter(d => d.chonNT === g.nhaThau).map(d => ({ maBOQ: d.maBOQ, name: d.name, unit: d.unit, quantity: Number(d.quantity) || 0, donGia: Number(d.donGia) || 0, ghiChu: d.ghiChu })),
    });
  };
  const xuatGK = (g: NonNullable<PhieuTP['giaoThau']>[number]) => {
    if (!p) return;
    const ds = p.items.filter(d => d.chonNT === g.nhaThau);
    const d = g.dieuKhoan;
    const tienTU = d?.tamUng ? Math.round(g.tong * d.tamUng / 100) : 0;
    const rows: any[][] = [[C.excel], ['Số phiếu', g.soGK], [laCungUng(p.loai) ? 'Nhà cung cấp' : 'Đơn vị nhận', g.nhaThau], ['Dự án', `${p.projectCode} — ${p.projectName}`], ['Theo đề nghị', p.soPhieu],
      ['Tạm ứng', d?.tamUng ? `${d.tamUng}% = ${tienVN(tienTU)} đ` : '—'], ['Điều khoản thanh toán', d?.thanhToan || '—'],
      [C.thoiGian, d?.soNgay ? `${d.soNgay} ngày` : '—'], [C.batDau, ngayVN(d?.batDau) || '—'], [C.hoanThanh, ngayVN(d?.ketThuc || (d ? congNgay(d.batDau, d.soNgay) : '')) || '—'], [],
      ...(g.quyetToan?.dong?.length ? [
        ['STT', 'Mã hạng mục', 'Đầu mục', 'ĐVT', C.klGiao, C.donGiaGiao, 'Thành tiền', C.klThucTe, C.donGiaThucTe, 'Giá trị thực tế', 'Chênh'],
        ...g.quyetToan.dong.map((d, k) => [k + 1, d.maBOQ, d.name, d.unit, d.klGiao, d.donGiaGiao, Math.round(d.klGiao * d.donGiaGiao), d.klThucTe, d.donGiaThucTe, d.giaTriThucTe, d.giaTriThucTe - Math.round(d.klGiao * d.donGiaGiao)]),
        [], ['', '', '', '', '', `Tổng ${C.giaTriGiaoTu}`, g.tong, '', 'Điều chỉnh khác', g.quyetToan.dieuChinh || 0],
        ['', '', '', '', '', '', '', '', C.giaTriKT.toUpperCase(), g.quyetToan.giaTri],
      ] : [
        ['STT', 'Mã hạng mục', 'Đầu mục', 'ĐVT', 'Khối lượng', 'Đơn giá', 'Thành tiền', 'Ghi chú'],
        ...ds.map((d, k) => [k + 1, d.maBOQ, d.name, d.unit, d.quantity, d.donGia || 0, (d.donGia || 0) * d.quantity, d.ghiChu || '']), [], ['', '', '', '', '', 'Tổng', g.tong],
      ])];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 22 }, { wch: 36 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 20 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, C.sheet);
    XLSX.writeFile(wb, `${g.soGK}.xlsx`);
  };

  /** Tải mẫu biên bản nghiệm thu / giao nhận (.docx) điền sẵn để in, ký thật rồi upload lại */
  const taiMauBB = async (g: NonNullable<PhieuTP['giaoThau']>[number], qt?: { dong?: DongQT[]; dieuChinh?: number; ngayNghiemThu?: string; nghiemThuBoi?: string; daiDienNT?: string; ghiChu?: string }) => {
    if (!p) return;
    const dongGK = qt?.dong?.length ? qt.dong : p.items.filter(d => d.chonNT === g.nhaThau).map(d => ({
      maBOQ: d.maBOQ, wbsCode: d.wbsCode, name: d.name, unit: d.unit, klGiao: Number(d.quantity) || 0, donGiaGiao: Number(d.donGia) || 0, klThucTe: 0, donGiaThucTe: Number(d.donGia) || 0, giaTriThucTe: 0,
    }));
    try {
      await taiBienBan({
        kieu: laCungUng(p.loai) ? 'giao_nhan' : 'nghiem_thu', soGK: g.soGK, soPhieu: p.soPhieu, projectCode: p.projectCode, projectName: p.projectName,
        benB: g.nhaThau, tenLoaiBenB: laCungUng(p.loai) ? 'Nhà cung cấp' : TEN_LOAI_TP[p.loai] || 'Thầu phụ',
        daiDienA: qt?.nghiemThuBoi || '', daiDienB: qt?.daiDienNT || '', ngay: qt?.ngayNghiemThu || '',
        dong: dongGK.map(d => ({ maBOQ: d.maBOQ, name: d.name, unit: d.unit, klGiao: d.klGiao, donGiaGiao: d.donGiaGiao, klThucTe: d.klThucTe, donGiaThucTe: d.donGiaThucTe })),
        dieuChinh: qt?.dieuChinh || 0, ghiChu: qt?.ghiChu || '', dieuKhoan: moTaDK(g.dieuKhoan),
      });
    } catch (e) { console.error(e); showError('Không tạo được file biên bản.'); }
  };

  const luuDkGK = async () => {
    if (!p || !dkGK) return;
    if (!duDK(dkGK.d)) return showError(`Ghi điều khoản thanh toán và ${C.thoiGianTu} (ngày).`, 'Thiếu điều khoản');
    try {
      const giao = (p.giaoThau || []).map(g => g.soGK === dkGK.soGK ? { ...g, dieuKhoan: dkGK.d, dkSuaBoi: `${tenToi} ${new Date().toLocaleString('vi-VN')}` } : g);
      await updateDoc(doc(db, 'subcontractRequests', p.id), { giaoThau: giao });
      showSuccess(`Đã lưu điều khoản ${dkGK.soGK}.`); setDkGK(null);
    } catch { showError('Không lưu được.'); }
  };

  const tt = p ? trangThaiTP({ ...p, items: dong }) : null;
  const suaDuoc = !!p && p.status === 'cho_bao_gia' && quyenLap;

  if (anKhiTrong && !ds.length) return null;
  return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
        <Users size={15} className="text-indigo-600" />
        <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">{nhom === 'cung_ung' ? 'Đề nghị cung ứng (quy trình cũ)' : 'Đề nghị nhân công / giao khoán'} ({ds.length})</span>
        <span className="ml-auto text-[10px] text-slate-500">{ds.filter(x => trangThaiTP(x).buoc === 1).length} chờ báo giá / trình · {ds.filter(x => x.status === 'cho_qlda').length} chờ Trưởng BP · {ds.filter(x => x.status === 'cho_ceo').length} chờ CEO</span>
      </div>
      {ds.length === 0 ? <p className="text-xs text-slate-500 text-center py-6">{nhom === 'cung_ung' ? 'Chưa có đề nghị. Chọn đầu mục ở bảng trên rồi bấm "Cung ứng".' : 'Chưa có đề nghị. Chọn dòng Nhân công / Giao khoán ở bảng trên rồi bấm "Đề nghị cung ứng".'}</p> : (
        <div className="divide-y divide-slate-200">
          {ds.map(x => {
            const t = trangThaiTP(x);
            const tong = x.items.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0);
            return (
              <button key={x.id} onClick={() => setMoId(x.id)} className="w-full text-left px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 hover:bg-slate-100 cursor-pointer">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-slate-800">{x.soPhieu}</span>
                    <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{x.projectCode}</span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 uppercase">{(x as any).nhomCU === 'giao_khoan' ? 'Giao khoán · ' : (x as any).nhomCU === 'nhan_cong' ? 'Nhân công · ' : ''}{TEN_LOAI_TP[x.loai]}</span>
                    <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${t.cls}`}>{t.text}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">{x.items.length} đầu mục{t.phu ? ` · ${t.phu}` : ''}{x.nhaThau.length ? ` · ${x.nhaThau.length} ${chuTP(x.loai).donVi} báo giá` : ''}{x.giaoThau?.length ? ` · ${x.giaoThau.map(g => g.soGK).join(', ')}` : ''} · {x.createdByName}</div>
                </div>
                {tong > 0 && <div className="text-right shrink-0"><div className="text-sm font-black text-slate-800">{tienVN(tong)} đ</div>{tongQuyetToan(x) > 0 && <div className="text-[10px] font-bold text-emerald-700">{chuTP(x.loai).giaTriKTTu} {tienVN(tongQuyetToan(x))} đ</div>}</div>}
              </button>
            );
          })}
        </div>
      )}

      {p && tt && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setMoId(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3 z-10">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-slate-800">{p.soPhieu} · {(p as any).nhomCU === 'giao_khoan' ? 'Giao khoán · ' : (p as any).nhomCU === 'nhan_cong' ? 'Nhân công · ' : ''}{TEN_LOAI_TP[p.loai]}</h2>
                  <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${tt.cls}`}>{tt.text}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{p.projectCode} · {p.projectName} · lập bởi {p.createdByName} {p.taoLuc}{p.hanCan ? ` · cần từ ${p.hanCan}` : ''}{p.yeuCau ? ` · ${p.yeuCau}` : ''}</div>
              </div>
              <button onClick={() => setMoId(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                {[['1', 'Báo giá · trình duyệt', tt.buoc >= 2], ['2', 'Trưởng BP duyệt', !!p.qldaBoi], ['3', 'CEO duyệt', tt.buoc >= 3], ['4', C.giao, tt.buoc >= 4 && tt.hdDu !== false], ['5', C.ketThuc, tt.buoc === 5]].map(([so, ten, xong]) => (
                  <div key={so as string} className={`flex-1 min-w-[140px] px-3 py-2 rounded-lg border ${xong ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200'}`}>
                    <span className={`text-[10px] font-black uppercase ${xong ? 'text-emerald-800' : 'text-slate-600'}`}>{so}. {ten}</span>
                  </div>
                ))}
              </div>

              {p.status === 'cho_bao_gia' && p.traLai && (
                <div className="p-3 rounded-lg border border-amber-300 bg-amber-100 text-[11px] text-amber-900">
                  <b>Bị trả lại</b> ở bước {p.traLai.buoc === 'ceo' ? 'CEO' : 'Trưởng BP dự án'} bởi {p.traLai.boi} {lucCua(p.traLai.luc)} — “{p.traLai.lyDo}”. Sửa báo giá / {C.donVi} rồi trình duyệt lại.
                </div>
              )}
              {p.status !== 'cho_bao_gia' && <DuyetDNTP p={p} />}

              {suaDuoc && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input list="dl_nha_thau" value={ntMoi} onChange={e => setNtMoi(e.target.value)} onKeyDown={e => e.key === 'Enter' && themNT()}
                    placeholder={C.goiYDonVi} className={inputCls} />
                  <datalist id="dl_nha_thau">{goiY.map(g => <option key={g} value={g} />)}</datalist>
                  <button onClick={themNT} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-lg border border-indigo-200 text-[11px] font-black text-indigo-700 hover:bg-indigo-100 cursor-pointer"><Plus size={13} /> {C.themDonVi}</button>
                  <button onClick={chonReNhat} className="shrink-0 px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Chọn giá thấp nhất</button>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead className="bg-slate-100">
                    <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      <th className="px-3 py-2">Đầu mục</th><th className="px-3 py-2 w-14">ĐVT</th><th className="px-3 py-2 w-20 text-right">KL</th>
                      {nhaThau.map(nt => (
                        <th key={nt} className="px-3 py-2 w-36 text-right">
                          <span className="inline-flex items-center gap-1">{nt}{suaDuoc && <button onClick={() => boNT(nt)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button>}</span>
                        </th>
                      ))}
                      <th className="px-3 py-2 w-40">{C.donVi === 'NCC' ? 'NCC chọn' : 'Đơn vị chọn'}</th><th className="px-3 py-2 w-32 text-right">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dong.map((d, i) => (
                      <tr key={d.maBOQ} className="border-t border-slate-200">
                        <td className="px-3 py-2"><div className="text-[11px] font-mono text-indigo-700">{d.maBOQ}</div><div className="text-xs text-slate-700">{d.name}</div>
                          {d.gopKey && dong.filter(x => x.gopKey === d.gopKey).length > 1 && <div className="text-[10px] font-bold text-emerald-700">Gộp đặt hàng cùng {dong.filter(x => x.gopKey === d.gopKey && x !== d).map(x => x.wbsCode || x.maBOQ).join(', ')} · chung giá</div>}</td>
                        <td className="px-3 py-2 text-xs text-slate-500">{d.unit}</td>
                        <td className="px-3 py-2 text-xs text-right font-bold">{d.quantity}</td>
                        {nhaThau.map(nt => {
                          const g = d.baoGia.find(b => b.nhaThau === nt)?.donGia || 0;
                          return (
                            <td key={nt} className={`px-3 py-2 text-right ${d.chonNT === nt ? 'bg-emerald-100' : ''}`}>
                              {suaDuoc ? <input type="number" min={0} value={g || ''} onChange={e => suaGia(i, nt, Number(e.target.value))} className={`${oNho} w-full text-right`} />
                                : <span className="text-xs text-slate-700">{g ? tienVN(g) : '—'}</span>}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2">
                          {suaDuoc ? (
                            <select value={d.chonNT || ''} onChange={e => chonNT(i, e.target.value)} className={`${oNho} w-full`}>
                              <option value="">—</option>
                              {d.baoGia.filter(b => b.donGia > 0).map(b => <option key={b.nhaThau} value={b.nhaThau}>{b.nhaThau}</option>)}
                            </select>
                          ) : <span className="text-xs font-bold text-slate-800">{d.chonNT || '—'}</span>}
                        </td>
                        <td className="px-3 py-2 text-xs text-right font-black text-slate-800">{d.donGia ? tienVN(d.donGia * d.quantity) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-100">
                      <td colSpan={4 + nhaThau.length} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Tổng</td>
                      <td className="px-3 py-2 text-sm text-right font-black text-slate-800">{tienVN(dong.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0))} đ</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {nhaThau.length === 0 && suaDuoc && <p className="text-[11px] text-amber-700">{laCungUng(p.loai) ? 'Thêm các NCC báo giá, nhập đơn giá từng đầu mục rồi chọn NCC.' : 'Thêm các thầu phụ / đội báo giá, nhập đơn giá từng đầu mục rồi chọn đơn vị.'}</p>}

              {nhaThau.length > 0 && (
                <div>
                  <div className={nhanCls}>Điều khoản thanh toán · {C.thoiGianTu} theo {C.donVi}</div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {nhaThau.map(nt => {
                      const d = { ...DK_RONG, ...(dk[nt] || {}) };
                      const tongNT = dong.filter(x => x.chonNT === nt).reduce((a, x) => a + (x.donGia || 0) * x.quantity, 0);
                      const duocChon = tongNT > 0;
                      return (
                        <div key={nt} className={`rounded-lg border p-3 space-y-2 ${duocChon ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200'}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-slate-800">{nt}</span>
                            <span className={`text-[10px] font-black ${duocChon ? 'text-emerald-700' : 'text-slate-400'}`}>{duocChon ? `Được chọn · ${tienVN(tongNT)} đ` : 'Chưa được chọn'}</span>
                          </div>
                          {suaDuoc ? <>
                            <div className="grid grid-cols-12 gap-1.5">
                              <label className="col-span-4 text-[10px] font-bold text-slate-500">Tạm ứng (%)
                                <input type="number" min={0} max={100} value={d.tamUng || ''} onChange={e => suaDK(nt, { tamUng: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} className={`${oNho} w-full text-right mt-0.5`} />
                              </label>
                              <label className="col-span-8 text-[10px] font-bold text-slate-500">Điều khoản thanh toán{duocChon ? ' *' : ''}
                                <input list="dl_dk_tt" value={d.thanhToan} onChange={e => suaDK(nt, { thanhToan: e.target.value })} placeholder={C.goiYDK} className={`${oNho} w-full mt-0.5`} />
                              </label>
                              <label className="col-span-4 text-[10px] font-bold text-slate-500">Thời gian (ngày){duocChon ? ' *' : ''}
                                <input type="number" min={0} value={d.soNgay || ''} onChange={e => suaDK(nt, { soNgay: Math.max(0, Number(e.target.value) || 0) })} className={`${oNho} w-full text-right mt-0.5`} />
                              </label>
                              <label className="col-span-4 text-[10px] font-bold text-slate-500">{C.batDau}
                                <input type="date" value={d.batDau} onChange={e => suaDK(nt, { batDau: e.target.value })} className={`${oNho} w-full mt-0.5`} />
                              </label>
                              <label className="col-span-4 text-[10px] font-bold text-slate-500">{C.hoanThanh}
                                <input type="date" value={d.ketThuc} onChange={e => suaDK(nt, { ketThuc: e.target.value })} className={`${oNho} w-full mt-0.5`} />
                              </label>
                            </div>
                            {duocChon && d.tamUng > 0 && <div className="text-[10px] text-slate-600">Tạm ứng ≈ {tienVN(Math.round(tongNT * d.tamUng / 100))} đ</div>}
                          </> : (
                            <div className="text-[11px] text-slate-700 space-y-0.5">
                              <div className="flex items-start gap-1.5"><Wallet size={12} className="text-slate-400 mt-0.5 shrink-0" /><span>{d.tamUng > 0 ? `Tạm ứng ${d.tamUng}%${duocChon ? ` (${tienVN(Math.round(tongNT * d.tamUng / 100))} đ)` : ''} · ` : ''}{d.thanhToan || <i className="text-slate-400">chưa ghi điều khoản thanh toán</i>}</span></div>
                              <div className="flex items-start gap-1.5"><CalendarClock size={12} className="text-slate-400 mt-0.5 shrink-0" /><span>{d.soNgay > 0 ? `${d.soNgay} ngày${d.batDau ? ` · ${ngayVN(d.batDau)} → ${ngayVN(d.ketThuc || congNgay(d.batDau, d.soNgay))}` : ''}` : <i className="text-slate-400">chưa ghi {C.thoiGianTu}</i>}</span></div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <datalist id="dl_dk_tt">
                    {C.dkMau.map(o => <option key={o} value={o} />)}
                  </datalist>
                </div>
              )}

              {p.duyetBoi && !p.ceoBoi && !p.tuChoi && <p className={`text-[12px] ${p.status === 'tu_choi' ? 'text-rose-700' : 'text-emerald-700'}`}>• {p.status === 'tu_choi' ? 'Từ chối' : 'Duyệt'} bởi {p.duyetBoi} lúc {p.duyetLuc}{p.lyDoTuChoi ? ` — ${p.lyDoTuChoi}` : ''}</p>}
              {(p.giaoThau || []).length > 0 && (
                <div className="space-y-1">
                  <div className={nhanCls}>{C.phieuGiao}</div>
                  {(p.giaoThau || []).map(g => {
                    const qt = g.quyetToan;
                    const chenh = qt ? qt.giaTri - g.tong : 0;
                    return (
                    <div key={g.soGK} className="rounded-lg border border-slate-200 text-xs">
                      <div className="flex items-center gap-2 px-3 py-2 flex-wrap">
                        <FileSpreadsheet size={13} className="text-emerald-700" />
                        <b>{g.soGK}</b><span className="text-slate-600">{g.nhaThau} · {g.soDong} đầu mục</span>
                        <span className="ml-auto text-slate-500">{C.giaTriGiao} <b className="text-slate-800">{tienVN(g.tong)} đ</b></span>
                        {!qt && quaHan(g.dieuKhoan) > 0 && <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-lg">Quá hạn {quaHan(g.dieuKhoan)} ngày</span>}
                        {qt && <span className="text-emerald-700">· {laCungUng(p.loai) ? 'Thực nhận' : 'Quyết toán'} <b>{tienVN(qt.giaTri)} đ</b>{chenh ? <span className={chenh > 0 ? 'text-rose-600' : 'text-emerald-700'}> ({chenh > 0 ? '+' : ''}{tienVN(chenh)})</span> : ''}</span>}
                        <button onClick={() => xuatGK(g)} className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer" title="Xuất Excel"><Download size={13} /></button>
                        {!qt && quyenLap && dkGK?.soGK !== g.soGK && (
                          <button onClick={() => setDkGK({ soGK: g.soGK, d: { ...DK_RONG, ...(g.dieuKhoan || {}) } })} title={`Sửa điều khoản thanh toán, ${C.thoiGianTu}`}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Pencil size={13} /></button>
                        )}
                        {!qt && p.status === 'da_giao' && quyenQT && qtMo !== g.soGK && (
                          <button onClick={() => moQT(g)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><ClipboardCheck size={12} /> {C.ketThuc}</button>
                        )}
                      </div>
                      {dkGK?.soGK === g.soGK ? (
                        <div className="px-3 py-2 border-t border-slate-200 bg-slate-100 space-y-2">
                          <div className="grid grid-cols-12 gap-1.5">
                            <label className="col-span-6 md:col-span-2 text-[10px] font-bold text-slate-500">Tạm ứng (%)
                              <input type="number" min={0} max={100} value={dkGK.d.tamUng || ''} onChange={e => setDkGK({ ...dkGK, d: { ...dkGK.d, tamUng: Math.min(100, Math.max(0, Number(e.target.value) || 0)) } })} className={`${oNho} w-full text-right mt-0.5`} />
                            </label>
                            <label className="col-span-12 md:col-span-4 text-[10px] font-bold text-slate-500">Điều khoản thanh toán *
                              <input list="dl_dk_tt" value={dkGK.d.thanhToan} onChange={e => setDkGK({ ...dkGK, d: { ...dkGK.d, thanhToan: e.target.value } })} className={`${oNho} w-full mt-0.5`} />
                            </label>
                            <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">Thời gian (ngày) *
                              <input type="number" min={0} value={dkGK.d.soNgay || ''} onChange={e => { const n = Math.max(0, Number(e.target.value) || 0); setDkGK({ ...dkGK, d: { ...dkGK.d, soNgay: n, ketThuc: congNgay(dkGK.d.batDau, n) || dkGK.d.ketThuc } }); }} className={`${oNho} w-full text-right mt-0.5`} />
                            </label>
                            <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">{C.batDau}
                              <input type="date" value={dkGK.d.batDau} onChange={e => setDkGK({ ...dkGK, d: { ...dkGK.d, batDau: e.target.value, ketThuc: congNgay(e.target.value, dkGK.d.soNgay) || dkGK.d.ketThuc } })} className={`${oNho} w-full mt-0.5`} />
                            </label>
                            <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">{C.hoanThanh}
                              <input type="date" value={dkGK.d.ketThuc} onChange={e => setDkGK({ ...dkGK, d: { ...dkGK.d, ketThuc: e.target.value } })} className={`${oNho} w-full mt-0.5`} />
                            </label>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button onClick={() => setDkGK(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-black text-slate-600 hover:bg-white cursor-pointer">Huỷ</button>
                            <button onClick={luuDkGK} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 cursor-pointer">Lưu điều khoản</button>
                          </div>
                        </div>
                      ) : (
                        <div className="px-3 py-1.5 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                          <span className="flex items-center gap-1.5"><Wallet size={12} className="text-slate-400" />{g.dieuKhoan?.tamUng ? `Tạm ứng ${g.dieuKhoan.tamUng}% (${tienVN(Math.round(g.tong * g.dieuKhoan.tamUng / 100))} đ) · ` : ''}{g.dieuKhoan?.thanhToan || <i className="text-amber-700">chưa có điều khoản thanh toán</i>}</span>
                          <span className="flex items-center gap-1.5"><CalendarClock size={12} className="text-slate-400" />{g.dieuKhoan?.soNgay ? `${g.dieuKhoan.soNgay} ngày${g.dieuKhoan.batDau ? ` · ${ngayVN(g.dieuKhoan.batDau)} → ${ngayVN(g.dieuKhoan.ketThuc || congNgay(g.dieuKhoan.batDau, g.dieuKhoan.soNgay))}` : ''}` : <i className="text-amber-700">chưa có {C.thoiGianTu}</i>}</span>
                          {g.dkSuaBoi && <span className="text-slate-400">· sửa bởi {g.dkSuaBoi}</span>}
                        </div>
                      )}
                      {p.status === 'da_giao' && <OHopDongDon hd={g.hopDong} quyen={quyenLap} onLap={() => lapHDCu(g)} taiMau={() => taiHD(g)} onLuu={hd => luuHD(g.soGK, hd)} />}
                      {p.status === 'da_giao' && <ThanhToanGK p={p} g={g} quyenLap={quyenLap} kieu={laCungUng(p.loai) ? 'cu' : 'tp'} />}
                      {qt && (
                        <div className="px-3 py-2 border-t border-slate-200 bg-emerald-100 space-y-1">
                          <div className="text-emerald-800">{laCungUng(p.loai) ? 'Giao nhận' : 'Nghiệm thu'} {qt.ngayNghiemThu ? qt.ngayNghiemThu.split('-').reverse().join('/') : ''} · {laCungUng(p.loai) ? 'người nhận' : 'công ty'}: <b>{qt.nghiemThuBoi}</b> · {laCungUng(p.loai) ? 'người giao' : TEN_LOAI_TP[p.loai].toLowerCase()}: <b>{qt.daiDienNT}</b> · ghi bởi {qt.boi} {qt.luc}</div>
                          {qt.dong && qt.dong.length > 0 && (
                            <div className="overflow-x-auto rounded-lg border border-emerald-200 bg-white">
                              <table className="min-w-full text-left text-[11px]">
                                <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                                  <tr><th className="px-2 py-1.5">Đầu mục</th><th className="px-2 py-1.5">ĐVT</th><th className="px-2 py-1.5 text-right">{C.klGiao}</th><th className="px-2 py-1.5 text-right">{C.klThucTe}</th><th className="px-2 py-1.5 text-right">Đơn giá</th><th className="px-2 py-1.5 text-right">Giá trị thực tế</th><th className="px-2 py-1.5 text-right">Chênh</th></tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {qt.dong.map((d, i) => {
                                    const ch = d.giaTriThucTe - Math.round(d.klGiao * d.donGiaGiao);
                                    return (
                                      <tr key={d.maBOQ + i}>
                                        <td className="px-2 py-1"><span className="font-mono text-indigo-700">{d.maBOQ}</span> <span className="text-slate-700">{d.name}</span></td>
                                        <td className="px-2 py-1 text-slate-500">{d.unit}</td>
                                        <td className="px-2 py-1 text-right text-slate-500">{d.klGiao.toLocaleString('vi-VN')}</td>
                                        <td className="px-2 py-1 text-right font-black">{d.klThucTe.toLocaleString('vi-VN')}</td>
                                        <td className="px-2 py-1 text-right">{tienVN(d.donGiaThucTe)}</td>
                                        <td className="px-2 py-1 text-right font-black">{tienVN(d.giaTriThucTe)}</td>
                                        <td className={`px-2 py-1 text-right ${ch > 0 ? 'text-rose-600' : ch < 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{ch ? `${ch > 0 ? '+' : ''}${tienVN(ch)}` : '—'}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                          {!!qt.dieuChinh && <div className="text-slate-700">Điều chỉnh khác: <b>{qt.dieuChinh > 0 ? '+' : '−'}{tienVN(Math.abs(qt.dieuChinh))} đ</b></div>}
                          {qt.ghiChu && <div className="text-slate-700">Ghi chú: {qt.ghiChu}</div>}
                          <div className="flex flex-wrap gap-1.5">
                            <button onClick={() => taiMauBB(g, qt)} title="Tải lại biên bản đã điền theo số liệu đã ghi"
                              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] text-emerald-800 hover:bg-emerald-200 cursor-pointer"><FileText size={11} /> Biên bản (.docx)</button>
                            {qt.tep.map(t => (
                              <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
                                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] text-emerald-800 hover:bg-emerald-200 cursor-pointer"><Eye size={11} /> {t.name}</button>
                            ))}
                          </div>
                        </div>
                      )}
                      {qtMo === g.soGK && (
                        <div className="px-3 py-3 border-t border-slate-200 space-y-3">
                          {qtForm.dong.length > 0 && (
                            <div>
                              <label className={nhanCls}>{C.bangKT} *</label>
                              <div className="overflow-x-auto rounded-lg border border-slate-200">
                                <table className="min-w-full text-left text-[12px]">
                                  <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                                    <tr>
                                      <th className="px-2.5 py-2">Đầu mục</th><th className="px-2.5 py-2">ĐVT</th>
                                      <th className="px-2.5 py-2 text-right">{C.klGiao}</th><th className="px-2.5 py-2 text-right">{C.donGiaGiao}</th>
                                      <th className="px-2.5 py-2 text-right w-28">{C.klThucTe} *</th><th className="px-2.5 py-2 text-right w-32">{C.donGiaThucTe}</th>
                                      <th className="px-2.5 py-2 text-right">Giá trị thực tế</th><th className="px-2.5 py-2 text-right">Chênh</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {qtForm.dong.map((d, i) => {
                                      const ch = d.giaTriThucTe - lamTron(d.klGiao * d.donGiaGiao);
                                      return (
                                        <tr key={d.maBOQ + i}>
                                          <td className="px-2.5 py-1.5"><div className="font-mono text-[10px] text-indigo-700">{d.maBOQ}</div><div className="text-slate-700">{d.name}</div></td>
                                          <td className="px-2.5 py-1.5 text-slate-500">{d.unit}</td>
                                          <td className="px-2.5 py-1.5 text-right text-slate-500">{d.klGiao.toLocaleString('vi-VN')}</td>
                                          <td className="px-2.5 py-1.5 text-right text-slate-500">{tienVN(d.donGiaGiao)}</td>
                                          <td className="px-2.5 py-1"><input type="number" min={0} step="0.01" value={d.klThucTe || ''} onChange={e => suaDongQT(i, 'klThucTe', Number(e.target.value))} className={`${inputCls} text-right font-black py-1.5`} /></td>
                                          <td className="px-2.5 py-1"><input type="number" min={0} value={d.donGiaThucTe || ''} onChange={e => suaDongQT(i, 'donGiaThucTe', Number(e.target.value))} className={`${inputCls} text-right py-1.5`} /></td>
                                          <td className="px-2.5 py-1.5 text-right font-black text-slate-800">{tienVN(d.giaTriThucTe)}</td>
                                          <td className={`px-2.5 py-1.5 text-right font-bold ${ch > 0 ? 'text-rose-600' : ch < 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{ch ? `${ch > 0 ? '+' : ''}${tienVN(ch)}` : '—'}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                            <div>
                              <label className={nhanCls}>{laCungUng(p.loai) ? 'Điều chỉnh khác (+ vận chuyển / − trừ hàng lỗi)' : 'Điều chỉnh khác (+ phát sinh / − khấu trừ)'}</label>
                              <input type="number" value={qtForm.dieuChinh || ''} onChange={e => suaDieuChinh(Number(e.target.value))} placeholder="0" className={`${inputCls} text-right`} disabled={!qtForm.dong.length} />
                            </div>
                            <div className="sm:col-span-2 rounded-lg border border-emerald-200 bg-emerald-100 px-3 py-2 flex items-center justify-between gap-3">
                              <div className="text-[11px] text-emerald-800">
                                <div className="font-black uppercase tracking-widest text-[10px]">{C.giaTriKT} sau cùng</div>
                                {qtForm.dong.length > 0 && <div>Σ giá trị thực tế {tienVN(qtForm.dong.reduce((a, d) => a + d.giaTriThucTe, 0))}{qtForm.dieuChinh ? ` ${qtForm.dieuChinh > 0 ? '+' : '−'} ${tienVN(Math.abs(qtForm.dieuChinh))}` : ''}</div>}
                              </div>
                              <div className="text-right">
                                {qtForm.dong.length ? <div className="text-lg font-black text-emerald-800">{tienVN(qtForm.giaTri)} đ</div>
                                  : <input type="number" min={0} value={qtForm.giaTri || ''} onChange={e => setQtForm(x => ({ ...x, giaTri: Number(e.target.value) }))} className={`${inputCls} text-right font-black w-40`} />}
                                {qtForm.giaTri !== g.tong && <div className={`text-[10px] ${qtForm.giaTri > g.tong ? 'text-rose-600' : 'text-emerald-700'}`}>Chênh {qtForm.giaTri > g.tong ? '+' : ''}{tienVN(qtForm.giaTri - g.tong)} đ so với {C.giaTriGiaoTu} {tienVN(g.tong)} đ</div>}
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className={nhanCls}>{C.ngayKT}</label>
                              <input type="date" value={qtForm.ngayNghiemThu} onChange={e => setQtForm(x => ({ ...x, ngayNghiemThu: e.target.value }))} className={inputCls} />
                            </div>
                            <div>
                              <label className={nhanCls}>{C.nguoiCT} *</label>
                              <input value={qtForm.nghiemThuBoi} onChange={e => setQtForm(x => ({ ...x, nghiemThuBoi: e.target.value }))} className={inputCls} />
                            </div>
                            <div>
                              <label className={nhanCls}>{C.daiDien} *</label>
                              <input value={qtForm.daiDienNT} onChange={e => setQtForm(x => ({ ...x, daiDienNT: e.target.value }))} placeholder={g.nhaThau} className={inputCls} />
                            </div>
                          </div>
                          <div>
                            <label className={nhanCls}>{C.ghiChuKT}</label>
                            <input value={qtForm.ghiChu} onChange={e => setQtForm(x => ({ ...x, ghiChu: e.target.value }))} placeholder={C.goiYGhiChuKT} className={inputCls} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                              <label className={nhanCls}>{C.bienBan} *</label>
                              <span className="flex-1" />
                              <button type="button" onClick={() => taiMauBB(g, qtForm)} title="Tải mẫu điền sẵn khối lượng, đơn giá, hai bên — in ra ký rồi chụp / scan tải lên"
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">
                                <FileText size={12} /> Tải mẫu biên bản (.docx)
                              </button>
                              <label className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer">
                                <Upload size={12} /> Tải ảnh / PDF
                                <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={e => { taiAnhQT(e.target.files); e.target.value = ''; }} />
                              </label>
                            </div>
                            {qtForm.tep.length === 0 ? <p className="text-[11px] text-slate-400">{C.chuaAnh}{!batBuocTep() && <span className="text-amber-700"> {GHI_CHU_DEMO_TEP}</span>}</p> : (
                              <div className="flex flex-wrap gap-1.5">
                                {qtForm.tep.map(t => (
                                  <span key={t.id} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-[11px] text-slate-700">
                                    <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))} className="hover:text-indigo-700 cursor-pointer">{t.name}</button><button onClick={() => setQtForm(x => ({ ...x, tep: x.tep.filter(y => y.id !== t.id) }))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button>
                                  </span>
                                ))}
                              </div>
                            )}
                            {dangTaiQT > 0 && <p className="text-[11px] text-indigo-700 mt-1 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Đang tải {dangTaiQT} ảnh…</p>}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button onClick={() => setQtMo(null)} className="px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
                            <button onClick={luuQT} disabled={dangTaiQT > 0} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-1"><CheckCircle2 size={13} /> {C.luuKT}</button>
                          </div>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}

              {suaDuoc && <CanhBaoVuotNS vuot={vuotNS} lyDo={lyDoVuot} onLyDo={setLyDoVuot} />}
              <div className="flex items-center justify-end gap-2 flex-wrap">
                {xoaDuoc(p) && (
                  <button onClick={() => xoaPhieu(p)} className="mr-auto px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase cursor-pointer hover:bg-rose-100 flex items-center gap-1"><Trash2 size={13} /> Xoá phiếu</button>
                )}
                {suaDuoc && (
                  <button onClick={() => luuBaoGia()} disabled={dangLuu} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-black uppercase cursor-pointer hover:bg-slate-100 flex items-center gap-1">
                    {dangLuu && <Loader2 size={13} className="animate-spin" />} Lưu báo giá
                  </button>
                )}
                {suaDuoc && (
                  <button onClick={async () => { await luuBaoGia(true); trinhDuyet(); }} disabled={!tt.duGia} title={!tt.duGia ? `Chưa đủ báo giá / chưa chọn ${C.donVi} cho mọi đầu mục` : 'Trình Trưởng BP dự án duyệt, rồi CEO'}
                    className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase cursor-pointer hover:bg-emerald-700 flex items-center gap-1 disabled:bg-slate-300 disabled:cursor-not-allowed"><Send size={13} /> Trình duyệt (Trưởng BP → CEO)</button>
                )}
                {p.status === 'da_duyet' && quyenLap && (
                  <button onClick={giaoThau} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase cursor-pointer hover:bg-indigo-700 flex items-center gap-1"><HardHat size={13} /> {C.giao}</button>
                )}
                {p.status === 'da_giao' && <span className="text-[11px] font-black text-emerald-700 flex items-center gap-1"><CheckCircle2 size={14} /> {tt.buoc === 5 ? `${laCungUng(p.loai) ? 'Đã giao nhận đủ · thực nhận' : 'Đã quyết toán'} ${tienVN(tongQuyetToan(p))} đ` : tt.hdDu === false ? `Đã lập hợp đồng ${p.giaoLuc} · upload hợp đồng đã ký để hợp đồng có hiệu lực` : laCungUng(p.loai) ? `Đang thực hiện hợp đồng · giao nhận hàng hoá từng hợp đồng` : `Đang thực hiện hợp đồng · nghiệm thu, quyết toán từng hợp đồng`}</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/** Khung duyệt Trưởng BP dự án → CEO của một đề nghị thầu phụ / đội nhóm (cùng khung với ĐNVT công trường) */
const DuyetDNTP: React.FC<{ p: PhieuTP }> = ({ p }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const quyen = useQuyen();
  const [cfg, setCfg] = useState<any>(null);
  const [dangGhi, setDangGhi] = useState(false);
  useEffect(() => onSnapshot(query(collection(db, 'projectConfigs'), where('projectCode', '==', p.projectCode)),
    s => setCfg(s.docs[0]?.data() || null), () => setCfg(null)), [p.projectCode]);
  const ten = userProfile?.ten_that || user?.displayName || '';
  const C = chuTP(p.loai);
  const buoc: 'qlda' | 'ceo' | null = p.status === 'cho_qlda' ? 'qlda' : p.status === 'cho_ceo' ? 'ceo' : null;
  // Bước 1 Trưởng BP dự án (mã dntp_qlda), bước 2 CEO — theo ma trận phê duyệt
  const duocDuyet = buoc === 'qlda' ? quyen.duocDuyet('dntp_qlda') : buoc === 'ceo' ? quyen.duocDuyet('dntp_ceo') : false;
  const lyDoKhongDuoc = buoc === 'qlda' ? 'Bạn không có quyền duyệt bước Trưởng BP dự án.' : 'Bạn không có quyền duyệt bước CEO.';
  const tong = p.items.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0);
  const { kq: nsKq } = useNganSachWBS(buoc ? p.projectCode : undefined);
  const vuotNS = useMemo(() => vuotTheoDong(nsKq, p.projectCode, p.items.map(d => ({ d, tien: (Number(d.donGia) || 0) * (Number(d.quantity) || 0) })), p.id), [nsKq, p]);
  const donVi = [...new Set(p.items.map(d => d.chonNT).filter(Boolean))] as string[];
  // Đầu mục không chọn giá thấp nhất — để người duyệt chú ý
  const khongReNhat = p.items.filter(d => {
    const gia = d.baoGia.filter(b => b.donGia > 0).map(b => b.donGia);
    return gia.length > 1 && (d.donGia || 0) > Math.min(...gia);
  });
  const thongBao = (d: Record<string, any>) => addDoc(collection(db, 'notifications'), { type: 'info', targetRoles: [], targetUsers: [], readBy: [], linkTo: 'construction-scope', refCollection: 'subcontractRequests', refId: p.id, createdAt: serverTimestamp(), ...d }).catch(() => {});

  const duyet = (yk: string) => showConfirm({
    title: buoc === 'qlda' ? 'Trưởng BP dự án duyệt' : 'CEO duyệt',
    message: `Duyệt ${p.soPhieu} · ${donVi.length} ${C.donVi} · ${tienVN(tong)} đ? ${buoc === 'qlda' ? 'Phiếu chuyển CEO duyệt.' : `Phiếu chuyển người lập thực hiện hợp đồng (lập hợp đồng, số tự tạo).`}${yk ? `\nÝ kiến: ${yk}` : ''}`,
    onConfirm: async () => {
      setDangGhi(true);
      try {
        if (buoc === 'qlda') {
          await updateDoc(doc(db, 'subcontractRequests', p.id), { status: 'cho_ceo', qldaBoi: ten, qldaUid: user?.uid || '', qldaLuc: new Date().toISOString(), qldaYKien: yk });
          await thongBao({ title: `${p.soPhieu} chờ CEO duyệt`, content: `Trưởng BP dự án ${ten} đã duyệt đề nghị ${TEN_LOAI_TP[p.loai].toLowerCase()} ${p.soPhieu} (${p.projectCode}) · ${tienVN(tong)} đ.${yk ? ` Ý kiến: ${yk}` : ''}`, targetRoles: ['ceo'] });
          showSuccess(`Trưởng BP dự án đã duyệt ${p.soPhieu}, chuyển CEO duyệt.`);
        } else {
          await updateDoc(doc(db, 'subcontractRequests', p.id), { status: 'da_duyet', ceoBoi: ten, ceoLuc: new Date().toISOString(), ceoYKien: yk, duyetBoi: ten, duyetLuc: new Date().toLocaleString('vi-VN') });
          showSuccess(`CEO đã duyệt ${p.soPhieu} — ${C.choGiao}.`);
        }
        if (p.createdBy) thongBao({ title: `${p.soPhieu}: ${buoc === 'qlda' ? 'Trưởng BP dự án' : 'CEO'} đã duyệt`, content: `${ten} đã duyệt ${p.soPhieu}.${buoc === 'ceo' ? ` Vào Scope thi công để ${C.giao.toLowerCase()}.` : ''}${yk ? ` Ý kiến: ${yk}` : ''}`, targetUsers: [p.createdBy] });
      } catch { showError('Không duyệt được. Vui lòng thử lại.'); }
      finally { setDangGhi(false); }
    },
  });
  const ghiTra = (loai: 'tra_lai' | 'tu_choi') => (lyDo: string) => showConfirm({
    title: loai === 'tra_lai' ? 'Trả lại sửa báo giá' : 'Từ chối đề nghị',
    message: loai === 'tra_lai'
      ? `Trả ${p.soPhieu} về bước báo giá để người lập sửa rồi trình lại?\nLý do: ${lyDo}`
      : `Từ chối ${p.soPhieu}?\nLý do: ${lyDo}\nPhiếu dừng lại; đầu mục WBS mở lại để lập đề nghị mới.`,
    onConfirm: async () => {
      setDangGhi(true);
      try {
        const ghi = { buoc, boi: ten, luc: new Date().toISOString(), lyDo };
        await updateDoc(doc(db, 'subcontractRequests', p.id), loai === 'tra_lai'
          ? { status: 'cho_bao_gia', traLai: ghi, qldaBoi: null, qldaUid: null, qldaLuc: null, qldaYKien: null, ceoBoi: null, ceoLuc: null, ceoYKien: null }
          : { status: 'tu_choi', tuChoi: ghi, lyDoTuChoi: lyDo, duyetBoi: ten, duyetLuc: new Date().toLocaleString('vi-VN') });
        if (p.createdBy) await thongBao({ title: `${p.soPhieu} ${loai === 'tra_lai' ? 'bị trả lại' : 'bị từ chối'}`, content: `${ten} (${buoc === 'qlda' ? 'Trưởng BP dự án' : 'CEO'}): ${lyDo}`, type: 'warning', targetUsers: [p.createdBy] });
        showSuccess(loai === 'tra_lai' ? `Đã trả lại ${p.soPhieu} về bước báo giá.` : `Đã từ chối ${p.soPhieu}.`);
      } catch { showError('Không thực hiện được.'); }
      finally { setDangGhi(false); }
    },
  });

  const cacBuoc = [
    { ten: 'QLDA / CHT trình', trang: 'xong' as const, nhanXong: 'Đã trình', nguoi: p.trinhBoi || p.createdByName || '—', luc: lucCua(p.trinhLuc) },
    ...buocQLDACEO(p, { dangQLDA: buoc === 'qlda', dangCEO: buoc === 'ceo', biTuChoi: p.status === 'tu_choi' }),
  ];
  return (
    <div className="space-y-3">
      <ThanhBuocDuyet cacBuoc={cacBuoc} />
      {buoc && (
        <KhungDuyet2Buoc
          khoa={`${p.id}|${p.status}`}
          tieuDe={`Bước ${buoc === 'qlda' ? '2/3 · Trưởng BP dự án duyệt' : '3/3 · CEO duyệt'}`}
          nguoiDuyet={buoc === 'qlda' ? 'Trưởng bộ phận dự án' : 'CEO'}
          duocDuyet={duocDuyet} lyDoKhongDuoc={lyDoKhongDuoc} dangGhi={dangGhi}
          canKiemTra={buoc === 'qlda' ? [
            `Số ${C.donVi} báo giá (${p.nhaThau.length}) và giá so sánh từng đầu mục`,
            `${C.donVi === 'NCC' ? 'NCC' : 'Đơn vị'} chọn: ${donVi.join(', ') || '—'} · tổng ${tienVN(tong)} đ`,
            ...donVi.map(nt => `${nt}: ${moTaDK(p.dieuKhoanNT?.[nt]) || 'chưa ghi điều khoản'}`),
            laCungUng(p.loai) ? 'Số lượng đề nghị so với WBS, quy cách, thời gian cần hàng' : 'Khối lượng đề nghị so với WBS, thời gian cần, yêu cầu',
          ] : [
            `Ý kiến của Trưởng BP dự án${p.qldaBoi ? ` (${p.qldaBoi})` : ''}`,
            `Tổng ${tienVN(tong)} đ · ${donVi.length} ${C.donVi}: ${donVi.join(', ')}`,
            ...donVi.map(nt => `${nt}: ${moTaDK(p.dieuKhoanNT?.[nt]) || 'chưa ghi điều khoản'}`),
            'Bảng so sánh báo giá bên dưới',
          ]}
          ketQua={buoc === 'qlda' ? 'Chuyển phiếu sang CEO duyệt và báo CEO.' : `Phiếu sang "Đã duyệt · chờ thực hiện hợp đồng": người lập lập ${donVi.length} hợp đồng (số tự tạo), ký và upload bản đã ký — hợp đồng có hiệu lực mới được tạm ứng / thanh toán; sau đó ${laCungUng(p.loai) ? 'giao nhận hàng hoá' : 'nghiệm thu, quyết toán'}.`}
          ketQuaTuChoi="Trả lại: về bước báo giá để sửa rồi trình lại. Từ chối: phiếu dừng lại, đầu mục WBS mở lại."
          canhBao={khongReNhat.length > 0 || vuotNS.length > 0 ? (
            <div className="flex flex-col gap-2">
              <CanhBaoVuotNS vuot={vuotNS} lyDo={p.lyDoVuotNS} />
              {khongReNhat.length > 0 && <div className="text-[11px] text-amber-900 bg-white border border-amber-200 rounded-lg px-3 py-2">
                {khongReNhat.length} đầu mục không chọn giá thấp nhất: {khongReNhat.map(d => `${d.wbsCode || d.maBOQ} (${d.chonNT})`).join('; ')}
              </div>}
            </div>
          ) : undefined}
          nhanDuyet={buoc === 'qlda' ? 'Duyệt · chuyển CEO' : `Duyệt · cho ${C.giao.toLowerCase()}`}
          onDuyet={duyet} onTuChoi={ghiTra('tu_choi')} onTraLai={ghiTra('tra_lai')} nhanTraLai="Trả lại sửa báo giá"
        />
      )}
      {p.status === 'tu_choi' && p.tuChoi && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-[11px] text-rose-800">
          <b>Bị từ chối</b> ở bước {p.tuChoi.buoc === 'ceo' ? 'CEO' : 'Trưởng BP dự án'} bởi {p.tuChoi.boi} — {p.tuChoi.lyDo}. Đầu mục WBS đã mở lại để lập đề nghị mới.
        </div>
      )}
    </div>
  );
};

export default DanhSachThauPhu;
