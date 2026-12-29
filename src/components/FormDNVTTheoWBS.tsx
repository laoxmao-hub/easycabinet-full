/**
 * LẬP ĐỀ NGHỊ VẬT TƯ / CUNG ỨNG THEO ĐẦU MỤC WBS CÔNG TRƯỜNG — dùng chung cho:
 *  - Scope thi công                                                       → nguon 'thi_cong'
 *  - Đề nghị vật tư (thông báo đầu mục WBS Công trường chưa có ĐNVT)      → nguon 'wbs_cong_truong'
 *
 * Hai loại phiếu (loaiDN):
 *  - 'cong_truong_mua'  Công trường trực tiếp mua: mỗi dòng ghi NCC + đơn giá; duyệt xong → Thanh toán (ĐNTT theo NCC).
 *  - 'chuyen_mua_hang'  Chuyển bộ phận Mua hàng xử lý (như ĐNVT của Kế hoạch xưởng): duyệt xong → Mua hàng mua phần phải mua,
 *                       phần thiếu sang Đề nghị mua hàng → báo giá → PO → hợp đồng → thanh toán.
 * Hai loại dòng: 'vat_tu' chọn theo Danh mục vật tư chung (thêm mã mới đúng quy định) · 'cung_ung' chỉ ghi thông tin
 * sản phẩm (+ thông tin NCC), không đưa vào danh mục.
 * QLDA / Chỉ huy trưởng lập → Trưởng bộ phận dự án duyệt → CEO duyệt, rồi mới chuyển Mua hàng / Thanh toán.
 *
 * Lập từ dòng phân rã Scope thi công (dongScope, nhóm Vật tư / Đồ gia công): mỗi dòng phân rã thành một dòng phiếu
 * (scopeLineId), không thêm dòng tự do; phiếu ghi nhomCU ('vat_tu' | 'gia_cong') và scopeLineIds.
 */
import { homNayISO } from '../lib/ngayCanGiao';
import { addDoc, collection, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { FileText, Loader2, Package, Paperclip, Plus, ShoppingCart, Store, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useDanhMucVatTu, type FormVatTuMoi, type VatTuDM } from '../lib/danhMucVatTu';
import { db } from '../lib/firebase';
import { maBOQDayDu, tienVN, vietTatCongViec } from '../lib/projectCodes';
import { ChonVatTu, FormThemVatTu } from './ChonVatTu';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { kiemTraTrungDauMuc, soPhieuTiep } from '../lib/trangThaiWbs';
import { DK_RONG, duDK, type DieuKhoanNT } from './DeNghiThauPhu';
import { chiaTheoTiLe, gomDongTrung, khoaGopDong, type DongScope } from '../lib/scopeLines';
import { ODieuKhoanHang } from './DonHangCongTruong';
import { timTonKho } from '../lib/thuongHieu';
import { useTonKhoVatTu } from '../lib/tonKhoVatTu';
import { moTaGiu, tinhPhanBo, useTonPhanBo, type PhanBoTon } from '../lib/tonPhanBo';
import { taoPhieuXuatXuong } from '../lib/xuatKhoXuong';
import { CanhBaoVuotNS } from './BangNganSachWBS';
import { useNganSachWBS, vuotTheoDong } from '../lib/nganSachWBS';

export interface DongWBS {
  id: string;
  projectCode: string;
  code: string;
  name: string;
  unit?: string;
  quantity?: number;
  tat?: string;
  /** Ghi chú / quy cách của đầu mục ở BOQ — điền sẵn cho dòng cung ứng */
  ghiChu?: string;
  /** Mã hạng mục đã tính sẵn (lập từ dòng phân rã) */
  maBOQ?: string;
}

export interface TepDinhKem { id: string; name: string; size: number; fileId: string }

export type LoaiDNCongTruong = 'cong_truong_mua' | 'chuyen_mua_hang';
export const TEN_LOAI_DN: Record<LoaiDNCongTruong, string> = {
  cong_truong_mua: 'Công trường tự mua',
  chuyen_mua_hang: 'Chuyển Mua hàng xử lý',
};

interface DongVatTu {
  loaiDong: 'vat_tu' | 'cung_ung';
  /** brand = Tên thương hiệu · maThuongHieu = mã màu / mã hàng của hãng — tồn kho xưởng tính theo đúng thương hiệu */
  materialCode: string; materialName: string; brand: string; maThuongHieu?: string; unit: string;
  quyCach: string;
  slBom: number; nhuCau: number; tonKho: number; capTuKho: number; phaiMua: number;
  nccTen: string; nccSDT: string; donGia: number;
  maBOQ: string; congViec: string; wbsId: string; wbsCode: string;
  ghiChu: string;
  /** Bản vẽ, spec kèm theo dòng */
  tep: TepDinhKem[];
  /** Dòng phân rã Scope thi công */
  scopeLineId?: string; maDong?: string;
  /** Công trường tự mua: báo giá của các NCC cho dòng này (chọn một NCC như quy trình mua hàng) */
  baoGia?: Array<{ nccTen: string; donGia: number }>;
  /** Đề nghị Kế hoạch xưởng cấp phần tồn khả dụng (mặc định có) và số lượng xin cấp (bỏ trống = tối đa khả dụng) */
  khongXinXuong?: boolean;
  slXinXuong?: number;
  /** Gom mục trùng: dòng đặt hàng gộp từ nhiều dòng phân rã (cộng số lượng) — khi lưu tách lại theo từng dòng */
  gop?: Array<{ scopeLineId: string; maDong: string; wbsId: string; wbsCode: string; maBOQ: string; congViec: string; sl: number }>;
  /** Các dòng phiếu tách từ cùng một dòng gộp mang chung khoá */
  gopKey?: string;
}

export const maHangMuc = (d: DongWBS) => d.maBOQ || maBOQDayDu(d.projectCode, d.code, d.tat || vietTatCongViec(d.name));

const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600 min-w-0';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1';

/** Dòng mới của một đầu mục. Dòng cung ứng lấy đồng bộ thông tin từ WBS: tên, quy cách (ghi chú BOQ), ĐVT, khối lượng */
const dongRong = (cv: DongWBS, loaiDong: DongVatTu['loaiDong'], sl = 0): DongVatTu => {
  const cu = loaiDong === 'cung_ung';
  const kl = cu ? (Number(cv.quantity) || 0) : sl;
  return {
    loaiDong, materialCode: '', materialName: cu ? cv.name : '', brand: '', unit: cu ? (cv.unit || '') : '', quyCach: cu ? (cv.ghiChu || '') : '',
    slBom: 0, nhuCau: kl, tonKho: 0, capTuKho: 0, phaiMua: kl, nccTen: '', nccSDT: '', donGia: 0,
    maBOQ: maHangMuc(cv), congViec: cv.name, wbsId: cv.id, wbsCode: cv.code, ghiChu: '', tep: [],
  };
};

export const FormDNVTTheoWBS: React.FC<{
  projectCode: string;
  projectName: string;
  items: DongWBS[];
  nguon: 'thi_cong' | 'wbs_cong_truong';
  tieuDe: string;
  /** Điền sẵn một dòng cho mỗi đầu mục, số lượng = khối lượng WBS */
  dienSan?: boolean;
  /** Lập từ dòng phân rã Scope thi công (cùng một nhóm, cùng dự án) */
  dongScope?: DongScope[];
  nhomCU?: 'vat_tu' | 'gia_cong';
  onClose: () => void;
  onXong?: (soPhieu: string) => void;
}> = ({ projectCode, projectName, items: itemsGoc, nguon, tieuDe, dienSan, dongScope, nhomCU, onClose, onXong }) => {
  const theoDong = !!dongScope?.length;
  const giaCong = nhomCU === 'gia_cong';
  /** Dòng phân rã trùng vật tư ở nhiều mục WBS → một dòng đặt hàng (cộng số lượng) */
  const nhomDong = theoDong ? gomDongTrung(dongScope!) : [];
  const idGop = (g: DongScope[]) => `gop:${khoaGopDong(g[0])}`;
  const itemsBanDau: DongWBS[] = theoDong
    ? [...new Map(nhomDong.map(g => g.length > 1
      ? [idGop(g), { id: idGop(g), projectCode, code: g.map(l => l.wbsCode).join(' + '), name: `Gộp ${g.length} mục WBS ${g[0].gopThuCong ? '(gom thủ công)' : 'trùng vật tư'}: ${g.map(l => `${l.wbsCode} (${(Number(l.khoiLuong) || 0).toLocaleString('vi-VN')})`).join(' + ')}`, maBOQ: 'GỘP' }]
      : [g[0].wbsId, { id: g[0].wbsId, projectCode, code: g[0].wbsCode, name: g[0].congViec, maBOQ: g[0].maBOQ }])).values()]
    : itemsGoc;
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const { ds: danhMuc } = useDanhMucVatTu();
  const { tonCua } = useTonKhoVatTu();
  /** Danh mục gắn tồn kho thật (kh_inventory) thay cho tồn cũ trong materials */
  const danhMucTon = useMemo(() => danhMuc.map(v => ({ ...v, currentStock: tonCua(v.code) })), [danhMuc, tonCua]);
  /** Tồn đã phân bổ cho BOM các dự án — chỉ phần khả dụng mới được đề nghị xưởng cấp */
  const daTaiPhanBo = useTonPhanBo();
  const phanBo = (d: DongVatTu): PhanBoTon | null => (d.loaiDong === 'vat_tu' && d.materialCode ? tinhPhanBo(danhMucTon, d, projectCode) : null);
  /** Số đề nghị Kế hoạch cấp của dòng: mặc định = khả dụng (tồn không dùng cho dự án nào); được xin thêm tối đa phần
   *  đang giữ cho dự án khác — phần đó chỉ xuất khi Kế hoạch đồng ý và đề nghị vật tư bù lại */
  const slXuong = (d: DongVatTu) => {
    const pb = phanBo(d);
    if (!pb || d.khongXinXuong || !daTaiPhanBo) return 0;
    const nc = Number(d.nhuCau) || 0;
    const macDinh = Math.max(0, Math.min(pb.khaDung, nc));
    const toiDa = Math.max(0, Math.min(pb.khaDung + pb.tongGiuKhac, nc));
    return Math.round(Math.min(toiDa, d.slXinXuong ?? macDinh) * 100) / 100;
  };
  /** Phần xin dùng từ tồn giữ cho dự án khác */
  const slPhanGiu = (d: DongVatTu) => { const pb = phanBo(d); return pb ? Math.round(Math.max(0, slXuong(d) - pb.khaDung) * 100) / 100 : 0; };
  const slMua = (d: DongVatTu) => Math.round(Math.max(0, (Number(d.nhuCau) || 0) - slXuong(d)) * 100) / 100;
  const [loaiDN, setLoaiDN] = useState<LoaiDNCongTruong | ''>('');
  /** Ngày cần hàng về công trường — đi theo phiếu sang ĐNMH / đơn đặt hàng / giao nhận */
  const [ngayCanGiao, setNgayCanGiao] = useState('');
  const [items, setItems] = useState(itemsBanDau);
  const [themVT, setThemVT] = useState<{ dong: number; goiY: Partial<FormVatTuMoi> } | null>(null);
  const [dangLuu, setDangLuu] = useState(false);
  const [goiYNCC, setGoiYNCC] = useState<string[]>([]);
  /** Công trường tự mua: điều khoản thanh toán, thời gian giao hàng theo từng NCC — duyệt cùng phiếu, chép sang đơn đặt hàng */
  const [dkNCC, setDkNCC] = useState<Record<string, DieuKhoanNT>>({});
  /** Công trường tự mua: các NCC báo giá (so sánh, chọn NCC từng dòng như Đề nghị mua hàng) */
  const [nccBG, setNccBG] = useState<Array<{ ten: string; sdt: string }>>([]);
  const [nccMoi, setNccMoi] = useState({ ten: '', sdt: '' });
  const themNCCBG = () => {
    const ten = nccMoi.ten.trim();
    if (!ten) return;
    if (nccBG.some(n => n.ten.toLowerCase() === ten.toLowerCase())) return showError('NCC đã có trong bảng báo giá.');
    setNccBG(x => [...x, { ten, sdt: nccMoi.sdt.trim() }]); setNccMoi({ ten: '', sdt: '' });
  };
  const boNCCBG = (ten: string) => {
    setNccBG(x => x.filter(n => n.ten !== ten));
    setDongVT(p => p.map(d => ({ ...d, baoGia: (d.baoGia || []).filter(b => b.nccTen !== ten), ...(d.nccTen === ten ? { nccTen: '', nccSDT: '', donGia: 0 } : {}) })));
  };
  /** Nhập giá của một NCC cho một dòng — nếu đang chọn NCC đó thì cập nhật đơn giá */
  const giaNCC = (i: number, ten: string, gia: number) => setDongVT(p => p.map((d, k) => {
    if (k !== i) return d;
    const baoGia = [...(d.baoGia || []).filter(b => b.nccTen !== ten), ...(gia > 0 ? [{ nccTen: ten, donGia: gia }] : [])];
    return d.nccTen === ten ? { ...d, baoGia, donGia: gia, ...(gia > 0 ? {} : { nccTen: '', nccSDT: '' }) } : { ...d, baoGia };
  }));
  const chonNCC = (i: number, ten: string) => setDongVT(p => p.map((d, k) => k !== i ? d : {
    ...d, nccTen: ten, nccSDT: nccBG.find(n => n.ten === ten)?.sdt || '', donGia: (d.baoGia || []).find(b => b.nccTen === ten)?.donGia || 0,
  }));
  const chonReNhat = () => setDongVT(p => p.map(d => {
    const r = [...(d.baoGia || [])].filter(b => b.donGia > 0).sort((a, b) => a.donGia - b.donGia)[0];
    return r ? { ...d, nccTen: r.nccTen, nccSDT: nccBG.find(n => n.ten === r.nccTen)?.sdt || '', donGia: r.donGia } : d;
  }));
  const [dongVT, setDongVT] = useState<DongVatTu[]>(() => theoDong
    ? nhomDong.map(g => {
      const l = g[0];
      const gopNhieu = g.length > 1;
      const cv = itemsBanDau.find(x => x.id === (gopNhieu ? idGop(g) : l.wbsId))!;
      const sl = g.reduce((a, x) => a + (Number(x.khoiLuong) || 0), 0);
      const ghiChuGop = [...new Set(g.map(x => (x.ghiChu || '').trim()).filter(Boolean))].join(' · ');
      /** Gom thủ công: tên các dòng có thể khác nhau → ghi đủ các tên */
      const tenGop = [...new Set(g.map(x => (x.ten || '').trim()).filter(Boolean))].join(' / ');
      const m = dongRong(cv, giaCong ? 'cung_ung' : 'vat_tu', sl);
      const goc = giaCong
        ? { ...m, materialName: tenGop, unit: l.dvt, quyCach: ghiChuGop, nhuCau: sl, phaiMua: sl, scopeLineId: l.id, maDong: l.ma }
        : { ...m, materialCode: l.materialCode || '', materialName: l.materialCode ? '' : tenGop, unit: l.dvt, ...(l.quyCach ? { quyCach: l.quyCach } : {}),
          ghiChu: l.materialCode ? ghiChuGop : [tenGop, l.quyCach, ghiChuGop].filter(Boolean).join(' · '), scopeLineId: l.id, maDong: l.ma,
          brand: l.tenThuongHieu || '', maThuongHieu: l.maThuongHieu || '' };
      if (!gopNhieu) return goc;
      return {
        ...goc, scopeLineId: undefined, maDong: undefined, wbsCode: cv.code, congViec: cv.name, gopKey: khoaGopDong(l),
        gop: g.map(x => ({ scopeLineId: x.id, maDong: x.ma, wbsId: x.wbsId, wbsCode: x.wbsCode, maBOQ: x.maBOQ, congViec: x.congViec, sl: Number(x.khoiLuong) || 0 })),
      };
    })
    : (dienSan ? itemsBanDau.map(cv => dongRong(cv, 'vat_tu', Number(cv.quantity) || 0)) : []));
  const tuMua = loaiDN === 'cong_truong_mua';

  useEffect(() => {
    getDocs(collection(db, 'suppliers')).then(s => setGoiYNCC(s.docs.map(d => (d.data() as any).name).filter(Boolean).sort())).catch(() => {});
  }, []);

  const themDong = (cv: DongWBS, loai: DongVatTu['loaiDong']) => setDongVT(p => [...p, dongRong(cv, loai)]);
  // Dòng phân rã đã chọn sẵn vật tư danh mục: điền tên, ĐVT, tồn kho khi danh mục tải xong
  useEffect(() => {
    if (!danhMuc.length) return;
    setDongVT(p => p.map(d => {
      if (d.loaiDong !== 'vat_tu' || !d.materialCode || d.materialName) return d;
      const vt = danhMuc.find(v => v.code === d.materialCode);
      if (!vt) return d;
      // Thương hiệu ghi ở dòng phân rã được giữ nguyên; chưa ghi thì lấy theo danh mục
      const moi = { ...d, materialName: vt.name, brand: d.brand || vt.brand || '', maThuongHieu: d.maThuongHieu || vt.maThuongHieu || '', unit: vt.unit || d.unit, quyCach: vt.quyCach || '' };
      return tinhLai({ ...moi, tonKho: timTonKho(danhMucTon, moi).ton });
    }));
  }, [danhMuc.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const tinhLai = (m: DongVatTu): DongVatTu => {
    // Phiếu công trường không tự cấp từ kho khi duyệt: vật tư ngoài BOM dự án mà kho xưởng còn tồn được tách sang
    // phiếu đề nghị gửi Kế hoạch xưởng xuất kho (nút ở chi tiết phiếu, xem lib/xuatKhoXuong.ts); phần còn lại phải mua.
    return { ...m, capTuKho: 0, phaiMua: Math.round(m.nhuCau * 100) / 100 };
  };
  useEffect(() => { setDongVT(p => p.map(tinhLai)); }, [loaiDN]); // eslint-disable-line react-hooks/exhaustive-deps

  const suaDong = (i: number, patch: Partial<DongVatTu> | { chonVT: VatTuDM | null }) => setDongVT(p => p.map((d, k) => {
    if (k !== i) return d;
    let m = { ...d };
    if ('chonVT' in patch) {
      const vt = patch.chonVT;
      m = { ...m, materialCode: vt?.code || '', materialName: vt?.name || '', brand: vt?.brand || '', maThuongHieu: vt?.maThuongHieu || '', unit: vt?.unit || '', quyCach: vt?.quyCach || '' };
    } else m = { ...m, ...patch };
    // Tồn kho xưởng theo đúng mã + thương hiệu
    if (m.loaiDong === 'vat_tu') m.tonKho = m.materialCode ? timTonKho(danhMucTon, m).ton : 0;
    m.nhuCau = Math.max(0, Number(m.nhuCau) || 0);
    m.donGia = Math.max(0, Number(m.donGia) || 0);
    return tinhLai(m);
  }));

  const [dangTai, setDangTai] = useState(0);
  const taiTep = async (i: number, files: FileList | null) => {
    const ds = Array.from(files || []);
    setDangTai(n => n + ds.length);
    for (const f of ds) {
      try {
        if (f.size > 15 * 1024 * 1024) { showError(`${f.name} lớn hơn 15MB.`); continue; }
        const r = await luuFileKyThuat(f);
        setDongVT(p => p.map((d, k) => k === i ? { ...d, tep: [...d.tep, { id: r.id, name: r.name, size: r.size, fileId: r.id }] } : d));
      } catch { showError(`Không tải được ${f.name}.`); }
      finally { setDangTai(n => n - 1); }
    }
  };

  const boDauMuc = (cv: DongWBS) => {
    setItems(p => p.filter(x => x.id !== cv.id));
    setDongVT(p => p.filter(d => d.wbsId !== cv.id));
  };

  const hopLe = useMemo(() => dongVT.filter(d => d.nhuCau > 0 && (d.loaiDong === 'vat_tu' ? !!d.materialCode : !!d.materialName.trim() && !!d.unit.trim())
    && (!tuMua || (!!d.nccTen.trim() && d.donGia > 0))), [dongVT, tuMua]);
  /** Dòng gộp tách lại theo từng dòng phân rã (chia số lượng theo tỉ lệ khối lượng gốc) — lưu, kiểm trùng, kiểm ngân sách */
  const tachGop = (d: DongVatTu): DongVatTu[] => {
    if (!d.gop?.length) return [d];
    const sl = chiaTheoTiLe(d.nhuCau, d.gop.map(g => g.sl));
    const { gop, ...r } = d;
    return gop.map((g, k) => ({ ...r, nhuCau: sl[k], phaiMua: sl[k], wbsId: g.wbsId, wbsCode: g.wbsCode, maBOQ: g.maBOQ, congViec: g.congViec, scopeLineId: g.scopeLineId, maDong: g.maDong }));
  };
  const hopLeLuu = useMemo(() => hopLe.flatMap(tachGop), [hopLe]); // eslint-disable-line react-hooks/exhaustive-deps
  const tongTien = useMemo(() => hopLeLuu.reduce((a, d) => a + Math.round(d.nhuCau * d.donGia), 0), [hopLeLuu]);
  const dsNCC = useMemo(() => [...new Set(dongVT.map(d => d.nccTen.trim()).filter(Boolean))], [dongVT]);
  /** Công trường tự mua: kiểm ngân sách BOQ theo mục WBS (chuyển Mua hàng thì kiểm ở Đề nghị mua hàng khi có giá) */
  const { kq: nsKq } = useNganSachWBS(projectCode);
  const vuotNS = useMemo(() => (tuMua ? vuotTheoDong(nsKq, projectCode, hopLeLuu.map(d => ({ d, tien: Math.round(d.nhuCau * d.donGia) }))) : []), [tuMua, nsKq, projectCode, hopLeLuu]);
  const [lyDoVuot, setLyDoVuot] = useState('');

  const luu = async () => {
    if (!loaiDN) return showError('Chọn loại đề nghị: Công trường tự mua hoặc Chuyển Mua hàng xử lý.', 'Chưa chọn loại');
    if (!ngayCanGiao) return showError('Nhập ngày cần giao — ngày này đi theo phiếu sang Mua hàng, đơn đặt hàng và giao nhận công trường.', 'Thiếu ngày cần giao');
    if (ngayCanGiao < homNayISO()) return showError('Ngày cần giao không được trước hôm nay.', 'Ngày cần giao chưa đúng');
    const thieuThongTin = dongVT.filter(d => !hopLe.includes(d));
    if (thieuThongTin.length) {
      return showError(tuMua
        ? `Còn ${thieuThongTin.length} dòng thiếu thông tin. Công trường tự mua: mỗi dòng cần vật tư / sản phẩm, số lượng và chọn NCC (có đơn giá) ở bảng so sánh báo giá.`
        : `Còn ${thieuThongTin.length} dòng thiếu thông tin: vật tư (hoặc tên sản phẩm cung ứng, ĐVT) và số lượng.`, 'Thiếu thông tin');
    }
    if (!hopLe.length) return showError('Thêm ít nhất một dòng vật tư hoặc cung ứng.', 'Chưa có dòng');
    if (tuMua) {
      const thieuDK = dsNCC.filter(n => !duDK(dkNCC[n]));
      if (thieuDK.length) return showError(`Ghi điều khoản thanh toán và thời gian giao hàng cho NCC: ${thieuDK.join(', ')}.`, 'Thiếu điều khoản');
    }
    if (vuotNS.length && !lyDoVuot.trim()) return showError(`Phiếu vượt ngân sách BOQ ở ${vuotNS.length} mục WBS — ghi lý do vượt ngân sách trước khi lập phiếu.`, 'Vượt ngân sách');
    const thieu = items.filter(cv => !hopLe.some(d => d.wbsId === cv.id));
    if (thieu.length && nguon === 'wbs_cong_truong') {
      return showError(`Còn ${thieu.length} đầu mục chưa có vật tư: ${thieu.map(t => t.code).join(', ')}. Chọn vật tư hoặc bấm "Bỏ đầu mục" để lập sau.`, 'Thiếu vật tư');
    }
    if (dangTai > 0) return showError('Đang tải file đính kèm, đợi xong rồi lập phiếu.', 'Đang tải file');
    setDangLuu(true);
    try {
      const dauMuc = items.filter(cv => hopLe.some(d => d.wbsId === cv.id));
      // Đầu mục đã có ĐNVT / DNTP còn hiệu lực (đã đặt hàng, đã giao thầu…) thì không lập thêm — phải xoá phiếu cũ
      const trung = theoDong
        ? await kiemTraTrungDauMuc(projectCode, hopLeLuu.filter(d => d.scopeLineId).map(d => ({ maBOQ: d.maDong || d.maBOQ, code: d.maDong, lineId: d.scopeLineId })))
        : await kiemTraTrungDauMuc(projectCode, dauMuc.map(cv => ({ id: cv.id, maBOQ: maHangMuc(cv), code: cv.code })));
      if (trung) { setDangLuu(false); return showError(trung, 'Đầu mục đã có đề nghị'); }
      const snap = await getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', projectCode)));
      const stt = soPhieuTiep(snap.docs.map(d => d.data()), `DNCC-${projectCode}-`);
      const soPhieu = `DNCC-${projectCode}-${stt}`;
      // Dòng cung ứng không có mã danh mục: mã tạm theo phiếu; các dòng tách từ cùng một dòng gộp dùng chung mã (Mua hàng gom một dòng)
      let n = 0;
      const maTheoGop = new Map<string, string>();
      const maCU = (d: DongVatTu) => {
        if (d.gopKey && maTheoGop.has(d.gopKey)) return maTheoGop.get(d.gopKey)!;
        const ma = `${giaCong ? 'GC' : 'CU'}-${projectCode}-${stt}-${String(++n).padStart(2, '0')}`;
        if (d.gopKey) maTheoGop.set(d.gopKey, ma);
        return ma;
      };
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      // Phần tồn khả dụng (không dùng cho dự án nào) được đề nghị Kế hoạch cấp ngay khi lập phiếu — Kế hoạch lập đề nghị xuất kho
      // Số xin xưởng cấp tính trên dòng đặt hàng (đã gộp), rồi chia về các dòng phiếu tách ra theo thứ tự
      const xinGop = hopLe.map((d, k) => ({ k, sl: slXuong(d), ton: phanBo(d)?.khaDung || 0, maKho: phanBo(d)?.vt?.code, phanGiu: slPhanGiu(d) })).filter(x => x.sl > 0);
      const viTri: number[][] = [];
      { let n0 = 0; hopLe.forEach(d => { const c = tachGop(d).length; viTri.push(Array.from({ length: c }, (_, j) => n0 + j)); n0 += c; }); }
      const xinXuong = xinGop.flatMap(x => {
        let con = x.sl, conGiu = x.phanGiu;
        return viTri[x.k].map(k => {
          const sl = Math.round(Math.min(con, Number(hopLeLuu[k]?.nhuCau) || 0) * 100) / 100;
          const giu = Math.round(Math.min(conGiu, sl) * 100) / 100;
          con -= sl; conGiu -= giu;
          return { k, sl, ton: x.ton, maKho: x.maKho, phanGiu: giu };
        }).filter(y => y.sl > 0);
      });
      const itemsPhieu = hopLeLuu.map(d => {
        const { khongXinXuong: _a, slXinXuong: _b, ...dong } = d;
        return dong;
      });
      const maVT = itemsPhieu.map(d => (d.loaiDong === 'cung_ung' ? maCU(d) : d.materialCode));
      const refPhieu = await addDoc(collection(db, 'supplyRequests'), {
        soPhieu, projectCode, projectName: projectName || projectCode,
        items: itemsPhieu.map((d, k) => ({
          ...d,
          // Dòng cung ứng không có mã danh mục: dùng mã tạm theo phiếu để đi tiếp sang Mua hàng / thanh toán
          materialCode: maVT[k],
          laCungUng: d.loaiDong === 'cung_ung',
          ...(giaCong ? { laGiaCong: true } : {}),
          nccTen: d.nccTen.trim(), nccSDT: d.nccSDT.trim(), ghiChu: d.ghiChu.trim(),
          ...(tuMua ? { baoGia: (d.baoGia || []).filter(b => b.donGia > 0) } : { baoGia: [] }),
          thanhTien: Math.round(d.nhuCau * d.donGia),
          ngayCanGiao,
        })),
        ngayCanGiao,
        status: 'cho_qlda',
        loaiDN,
        nguon,
        tongTien: tuMua ? tongTien : 0,
        ...(vuotNS.length ? { vuotNS, lyDoVuotNS: lyDoVuot.trim() } : {}),
        ...(tuMua ? { dieuKhoanNCC: Object.fromEntries(dsNCC.map(n => [n, { ...DK_RONG, ...(dkNCC[n] || {}) }])), baoGiaNCC: nccBG } : {}),
        hangMuc: [...new Set(hopLeLuu.map(d => d.maBOQ))],
        ...(theoDong
          ? { nhomCU: nhomCU || 'vat_tu', scopeLineIds: hopLeLuu.map(d => d.scopeLineId).filter(Boolean) }
          : { wbsIds: dauMuc.map(d => d.id) }),
        createdAt: serverTimestamp(),
        createdBy: user?.uid || '',
        createdByName: nguoi,
      });
      let soXuong = '';
      if (xinXuong.length) {
        const itemsDaGhi = itemsPhieu.map((d, k) => ({
          ...d, materialCode: maVT[k],
          laCungUng: d.loaiDong === 'cung_ung', nccTen: d.nccTen.trim(), nccSDT: d.nccSDT.trim(), ghiChu: d.ghiChu.trim(),
          ...(tuMua ? { baoGia: (d.baoGia || []).filter(b => b.donGia > 0) } : { baoGia: [] }), thanhTien: Math.round(d.nhuCau * d.donGia),
        }));
        try {
          soXuong = await taoPhieuXuatXuong({ id: refPhieu.id, soPhieu, projectCode, projectName: projectName || projectCode, loaiDN, items: itemsDaGhi, phieuXuatXuong: [], ngayCanGiao },
            xinXuong, { uid: user?.uid || '', ten: nguoi });
        } catch (e) { console.error('Lỗi tạo phiếu đề nghị xưởng cấp:', e); }
      }
      await addDoc(collection(db, 'notifications'), {
        title: `${giaCong ? 'Đề nghị gia công' : 'ĐNVT công trường'} ${soPhieu} chờ Trưởng BP dự án duyệt`,
        content: `${nguoi} lập ${soPhieu} (${TEN_LOAI_DN[loaiDN]}) cho dự án ${projectCode} — ${hopLe.length} dòng${tuMua ? `, ${tienVN(tongTien)} đ` : ''}. Trưởng BP dự án duyệt, rồi CEO duyệt.`,
        type: 'info', targetRoles: ['project_manager'], targetUsers: [], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
        refCollection: 'supplyRequests', refId: refPhieu.id,
      }).catch(() => {});
      showSuccess(`Đã lập ${soPhieu} (${TEN_LOAI_DN[loaiDN]}). Chờ Trưởng BP dự án duyệt, sau đó CEO duyệt.${soXuong ? ` ${xinXuong.length} mã có tồn kho đã gửi Kế hoạch cấp: ${soXuong} — Kế hoạch duyệt rồi đề nghị kho xuất.` : xinXuong.length ? ' Chưa tạo được phiếu đề nghị Kế hoạch cấp — tạo lại ở chi tiết phiếu.' : ''}`);
      onXong?.(soPhieu);
      onClose();
    } catch (err) {
      console.error('Lỗi lập đề nghị vật tư:', err);
      showError('Không lập được phiếu. Vui lòng thử lại.');
    } finally { setDangLuu(false); }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{giaCong ? 'Lập đề nghị gia công' : 'Lập đề nghị vật tư'} · {projectCode}</p>
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">{tieuDe}</h3>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <label className={nhanCls}>Loại đề nghị *</label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {([
                ['cong_truong_mua', Store, 'Công trường trực tiếp mua', 'Báo giá nhiều NCC, chọn NCC từng dòng · Trưởng BP dự án → CEO duyệt → thực hiện hợp đồng → tạm ứng / thanh toán'],
                ['chuyen_mua_hang', ShoppingCart, 'Chuyển bộ phận Mua hàng xử lý', 'Như ĐNVT của Kế hoạch xưởng · Trưởng BP dự án → CEO duyệt → phần phải mua sang Đề nghị mua hàng (phần kho còn tồn tách phiếu đề nghị Kế hoạch cấp)'],
              ] as const).map(([ma, Icon, ten, mota]) => (
                <button key={ma} type="button" onClick={() => setLoaiDN(ma)}
                  className={`text-left rounded-lg border px-3 py-2.5 cursor-pointer flex gap-2.5 ${loaiDN === ma ? 'border-indigo-600 bg-indigo-100' : 'border-slate-200 hover:bg-slate-100'}`}>
                  <Icon size={18} className={loaiDN === ma ? 'text-indigo-700 mt-0.5' : 'text-slate-400 mt-0.5'} />
                  <span><span className="block text-sm font-black text-slate-800">{ten}</span><span className="block text-[11px] text-slate-500 mt-0.5">{mota}</span></span>
                </button>
              ))}
            </div>
          </div>

          <div className="max-w-xs">
            <label className={nhanCls}>Ngày cần giao *</label>
            <input type="date" value={ngayCanGiao} min={homNayISO()} onChange={e => setNgayCanGiao(e.target.value)} data-ngay-can-giao
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600" />
          </div>

          {items.length === 0 && <p className="text-sm text-slate-400">Không còn đầu mục nào trong phiếu.</p>}
          {items.map(cv => {
            const maHM = maHangMuc(cv);
            const dong = dongVT.map((d, i) => ({ d, i })).filter(x => x.d.wbsId === cv.id);
            return (
              <div key={cv.id} className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <span className="text-[11px] font-mono text-indigo-700">{maHM}</span>
                    <span className="text-xs font-bold text-slate-700 ml-2">{cv.name}</span>
                    {!theoDong && <span className="text-[11px] text-slate-500 ml-2">WBS: {cv.quantity || 0} {cv.unit || ''}</span>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {items.length > 1 && !theoDong && (
                      <button onClick={() => boDauMuc(cv)} title="Bỏ đầu mục khỏi phiếu này (lập sau)"
                        className="px-2 py-1 rounded-lg text-[10px] font-bold text-slate-500 hover:bg-slate-200 cursor-pointer">Bỏ đầu mục</button>
                    )}
                    {!theoDong && <button onClick={() => themDong(cv, 'vat_tu')}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                      <Package size={12} /> Vật tư
                    </button>}
                  </div>
                </div>
                {dong.length === 0 ? (
                  <p className="px-3 py-2 text-[11px] text-slate-400">{theoDong ? 'Không còn dòng nào của đầu mục này.' : 'Chưa có dòng. "Vật tư" chọn từ Danh mục vật tư chung.'}</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {dong.map(({ d, i }) => (
                      <div key={i} className="px-3 py-2.5 space-y-2">
                        <div className="flex items-start gap-2">
                          <span title={d.gop ? d.gop.map(g => g.maDong).join(', ') : d.maDong || ''} className={`shrink-0 mt-2 w-[76px] whitespace-nowrap text-center text-[10px] font-black px-1 py-1 rounded-lg ${d.gop ? 'bg-emerald-100 text-emerald-700' : d.loaiDong === 'vat_tu' ? 'bg-indigo-100 text-indigo-700' : giaCong ? 'bg-violet-100 text-violet-700' : 'bg-amber-100 text-amber-700'}`}>
                            {d.gop ? `Gộp ${d.gop.length}` : d.maDong ? d.maDong.split('-').pop() : d.loaiDong === 'vat_tu' ? 'Vật tư' : giaCong ? 'Gia công' : 'Cung ứng'}
                          </span>
                          <div className="flex-1 min-w-0">
                            {d.loaiDong === 'vat_tu' ? (
                              <ChonVatTu ds={danhMuc} value={d.materialCode} onChange={v => suaDong(i, { chonVT: v })}
                                onThemMoi={goiY => setThemVT({ dong: i, goiY: { ...goiY, name: goiY.name || (dienSan ? cv.name : ''), unit: goiY.unit || cv.unit || '' } })} />
                            ) : (
                              <div className="grid grid-cols-12 gap-1.5">
                                <input value={d.materialName} onChange={e => suaDong(i, { materialName: e.target.value })} placeholder={giaCong ? 'Tên đồ gia công *' : 'Tên sản phẩm *'} className={`${inputCls} col-span-12 md:col-span-6`} />
                                <input value={d.quyCach} onChange={e => suaDong(i, { quyCach: e.target.value })} placeholder="Quy cách / mô tả, model" className={`${inputCls} col-span-8 md:col-span-4`} />
                                <input value={d.unit} onChange={e => suaDong(i, { unit: e.target.value })} placeholder="ĐVT *" className={`${inputCls} col-span-4 md:col-span-2`} />
                              </div>
                            )}
                          </div>
                          <input type="number" min={0} step="0.01" value={d.nhuCau || ''} onChange={e => suaDong(i, { nhuCau: Number(e.target.value) })}
                            placeholder="SL *" title="Số lượng" className={`${inputCls} w-24 shrink-0 text-right font-black`} />
                          <button onClick={() => setDongVT(p => p.filter((_, k) => k !== i))} title="Xoá dòng"
                            className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer shrink-0"><Trash2 size={14} /></button>
                        </div>
                        <div className="pl-[84px] space-y-2">
                          {d.loaiDong === 'vat_tu' && (
                            <div className="grid grid-cols-12 gap-1.5">
                              <label className="col-span-6 md:col-span-4 flex flex-col gap-0.5">
                                <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Mã thương hiệu</span>
                                <input value={d.maThuongHieu || ''} onChange={e => suaDong(i, { maThuongHieu: e.target.value })} data-ma-thuong-hieu
                                  placeholder="Mã màu / mã hàng, VD 250SH" title="Mã thương hiệu — mã màu / mã hàng của hãng" className={inputCls} />
                              </label>
                              <label className="col-span-6 md:col-span-4 flex flex-col gap-0.5">
                                <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Tên thương hiệu</span>
                                <input value={d.brand} onChange={e => suaDong(i, { brand: e.target.value })} data-ten-thuong-hieu
                                  placeholder="VD Mộc Phát" title="Tên thương hiệu / hãng" className={inputCls} />
                              </label>
                            </div>
                          )}
                          {d.loaiDong === 'vat_tu' && d.materialCode && (() => {
                            const pb = phanBo(d)!;
                            const xuong = slXuong(d);
                            const phanGiu = slPhanGiu(d);
                            const xinDuoc = pb.khaDung > 0 || pb.tongGiuKhac > 0;
                            const mua = slMua(d);
                            const dv = d.unit || '';
                            const o = 'rounded-lg border px-2.5 py-1.5 min-w-0';
                            const nhan = 'block text-[9px] font-black uppercase tracking-widest';
                            return (
                              <div className="grid grid-cols-2 md:grid-cols-5 gap-1.5" data-phan-bo-ton>
                                <div className={`${o} border-slate-200 bg-slate-100`}>
                                  <span className={`${nhan} text-slate-500`}>1 · Tồn kho</span>
                                  <span className="text-sm font-black text-slate-800">{pb.ton} <span className="text-[10px] font-normal text-slate-500">{dv}</span></span>
                                  <span className="block text-[10px] leading-tight text-slate-500" title={pb.trangThai === 'khac_thuong_hieu' ? `Kho chỉ có thương hiệu ${pb.khoCo}` : pb.vt?.code}>
                                    {pb.trangThai === 'khac_thuong_hieu' ? `khác TH: ${pb.khoCo}` : pb.trangThai === 'khong_co' ? 'chưa có trong kho' : pb.vt && pb.vt.code !== d.materialCode ? `mã ${pb.vt.code}` : 'đúng mã + thương hiệu'}
                                  </span>
                                </div>
                                <div className={`${o} ${pb.tongGiuKhac > 0 ? 'border-violet-200 bg-violet-100' : 'border-slate-200 bg-white'}`}>
                                  <span className={`${nhan} ${pb.tongGiuKhac > 0 ? 'text-violet-700' : 'text-slate-500'}`}>2 · Giữ cho dự án khác</span>
                                  <span className={`text-sm font-black ${pb.tongGiuKhac > 0 ? 'text-violet-800' : 'text-slate-400'}`}>{daTaiPhanBo ? pb.tongGiuKhac : '…'}</span>
                                  <span className="block text-[10px] leading-tight text-violet-700" title={moTaGiu(pb, 20, true)}>{pb.tongGiuKhac > 0 ? moTaGiu(pb, 3, true) : 'không dự án khác giữ'}</span>
                                  {pb.cuaDuAn > 0 && <span className="block text-[10px] leading-tight font-bold text-emerald-700">{`của ${projectCode}: ${pb.cuaDuAn} — dùng được`}</span>}
                                  {pb.tongChoCap > 0 && <span className="block text-[10px] leading-tight text-indigo-700" title={pb.choCap.map(c => `${c.soPhieu}: ${c.sl}`).join(', ')}>{`+ chờ Kế hoạch cấp ${pb.tongChoCap} (${pb.choCap.map(c => c.soPhieu).join(', ')})`}</span>}
                                </div>
                                <div className={`${o} ${pb.khaDung > 0 ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200 bg-white'}`}>
                                  <span className={`${nhan} ${pb.khaDung > 0 ? 'text-emerald-700' : 'text-slate-500'}`}>{`3 · ${projectCode} dùng được`}</span>
                                  <span className={`text-sm font-black ${pb.khaDung > 0 ? 'text-emerald-800' : 'text-slate-400'}`}>{daTaiPhanBo ? pb.khaDung : '…'}</span>
                                  <span className="block text-[10px] text-slate-500">{pb.tongChoCap > 0 ? '= tồn − giữ DA khác − chờ cấp' : '= tồn − giữ cho DA khác'}</span>
                                </div>
                                <div className={`${o} ${xuong > 0 ? 'border-indigo-300 bg-indigo-100' : 'border-slate-200 bg-white'}`}>
                                  <label className={`${nhan} ${xinDuoc ? 'text-indigo-700 cursor-pointer' : 'text-slate-400'} flex items-center gap-1`}>
                                    <input type="checkbox" disabled={!xinDuoc} checked={!d.khongXinXuong && xinDuoc} onChange={e => suaDong(i, { khongXinXuong: !e.target.checked })} data-xin-xuong />
                                    4 · Đề nghị Kế hoạch cấp
                                  </label>
                                  {xinDuoc && !d.khongXinXuong
                                    ? <input type="number" min={0} step="0.01" value={xuong} onChange={e => suaDong(i, { slXinXuong: Math.max(0, Number(e.target.value) || 0) })}
                                      title={`Tối đa ${Math.min(pb.khaDung + pb.tongGiuKhac, Number(d.nhuCau) || 0)}: khả dụng ${pb.khaDung}${pb.tongGiuKhac > 0 ? ` + xin dùng phần giữ dự án khác ${pb.tongGiuKhac}` : ''}`}
                                      className="w-full mt-0.5 px-1.5 py-0.5 bg-white border border-indigo-200 rounded-lg text-sm font-black text-indigo-800 text-right outline-none" data-sl-xin-xuong />
                                    : <span className="block text-sm font-black text-slate-400">0</span>}
                                  {phanGiu > 0
                                    ? <span className="block text-[10px] leading-tight font-bold text-amber-700" data-xin-phan-giu>{`gồm ${phanGiu} xin dùng phần giữ DA khác — Kế hoạch quyết, phải đề nghị bù`}</span>
                                    : <span className="block text-[10px] leading-tight text-slate-500">{pb.khaDung > 0 ? 'gửi Kế hoạch khi lập phiếu → Kế hoạch đề nghị xuất kho' : pb.tongGiuKhac > 0 ? 'tồn đang giữ cho DA khác — chỉ Kế hoạch được cho xuất' : 'kho không có'}</span>}
                                </div>
                                <div className={`${o} ${mua > 0 ? 'border-amber-300 bg-amber-100' : 'border-slate-200 bg-white'}`}>
                                  <span className={`${nhan} ${mua > 0 ? 'text-amber-700' : 'text-slate-500'}`}>5 · Cần mua mới</span>
                                  <span className={`text-sm font-black ${mua > 0 ? 'text-amber-800' : 'text-slate-400'}`} data-can-mua>{mua} <span className="text-[10px] font-normal">{dv}</span></span>
                                  <span className="block text-[10px] leading-tight text-slate-500">{tuMua ? 'công trường tự mua' : 'chuyển Mua hàng'} sau khi duyệt</span>
                                </div>
                              </div>
                            );
                          })()}
                          {tuMua && (
                            <div className="text-[11px] text-slate-600">
                              {d.nccTen ? <>NCC chọn: <b className="text-slate-800">{d.nccTen}</b> · {tienVN(d.donGia)} đ · thành tiền <b className="text-slate-800">{tienVN(Math.round(slMua(d) * d.donGia))} đ</b>{slXuong(d) > 0 && <span className="text-slate-400">{` (mua ${slMua(d)}, Kế hoạch cấp ${slXuong(d)})`}</span>}
                                {(d.baoGia || []).length > 1 && <span className="text-slate-400"> · {(d.baoGia || []).length} báo giá</span>}</>
                                : <span className="text-amber-700">Chưa chọn NCC — nhập báo giá các NCC ở bảng "So sánh báo giá" bên dưới.</span>}
                            </div>
                          )}
                          {!tuMua && d.loaiDong === 'cung_ung' && (
                            <div className="grid grid-cols-12 gap-1.5">
                              <input list="dl_ncc_ct" value={d.nccTen} onChange={e => suaDong(i, { nccTen: e.target.value })}
                                placeholder={tuMua ? 'Nhà cung cấp *' : 'NCC gợi ý (không bắt buộc)'} className={`${inputCls} col-span-12 md:col-span-5`} />
                              <input value={d.nccSDT} onChange={e => suaDong(i, { nccSDT: e.target.value })} placeholder="SĐT / liên hệ NCC" className={`${inputCls} ${tuMua ? 'col-span-12 md:col-span-3' : 'col-span-12 md:col-span-4'}`} />
                              {tuMua ? <>
                                <input type="number" min={0} value={d.donGia || ''} onChange={e => suaDong(i, { donGia: Number(e.target.value) })} placeholder="Đơn giá *" className={`${inputCls} col-span-6 md:col-span-2 text-right`} />
                                <span className="col-span-6 md:col-span-2 text-right text-sm font-black text-slate-800 self-center">{tienVN(Math.round(d.nhuCau * d.donGia))} đ</span>
                              </> : <span className="col-span-12 md:col-span-3 text-[11px] text-slate-400 self-center">Mua hàng lấy báo giá và chọn NCC</span>}
                            </div>
                          )}
                          <div className="flex items-start gap-1.5 flex-wrap">
                            <input value={d.ghiChu} onChange={e => suaDong(i, { ghiChu: e.target.value })} placeholder="Ghi chú (yêu cầu kỹ thuật, thời gian cần, vị trí giao…)" className={`${inputCls} flex-1 min-w-[220px]`} />
                            <label className="flex items-center gap-1 px-3 py-2 rounded-lg border border-dashed border-slate-300 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0">
                              <Paperclip size={13} /> Bản vẽ / spec
                              <input type="file" multiple className="hidden" accept="image/*,application/pdf,.dwg,.dxf,.xlsx,.xls,.doc,.docx,.zip"
                                onChange={e => { taiTep(i, e.target.files); e.target.value = ''; }} />
                            </label>
                          </div>
                          {d.tep.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {d.tep.map(t => (
                                <span key={t.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-700">
                                  <FileText size={12} className="text-slate-400" />
                                  <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(err => showError(err.message))} className="hover:text-indigo-700 cursor-pointer max-w-[200px] truncate">{t.name}</button>
                                  <button type="button" onClick={() => setDongVT(p => p.map((x, k) => k === i ? { ...x, tep: x.tep.filter(y => y.id !== t.id) } : x))} className="p-0.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <datalist id="dl_ncc_ct">{goiYNCC.map(n => <option key={n} value={n} />)}</datalist>
          {tuMua && dongVT.length > 0 && (
            <div>
              <label className={nhanCls}>So sánh báo giá NCC · chọn NCC từng dòng *</label>
              <div className="flex flex-col sm:flex-row gap-2 mb-2">
                <input list="dl_ncc_ct" value={nccMoi.ten} onChange={e => setNccMoi(x => ({ ...x, ten: e.target.value }))} onKeyDown={e => e.key === 'Enter' && themNCCBG()} placeholder="Tên NCC báo giá" className={`${inputCls} flex-1`} />
                <input value={nccMoi.sdt} onChange={e => setNccMoi(x => ({ ...x, sdt: e.target.value }))} onKeyDown={e => e.key === 'Enter' && themNCCBG()} placeholder="SĐT / liên hệ" className={`${inputCls} sm:w-48`} />
                <button type="button" onClick={themNCCBG} className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-lg border border-indigo-200 text-[11px] font-black text-indigo-700 hover:bg-indigo-100 cursor-pointer"><Plus size={13} /> Thêm NCC báo giá</button>
                <button type="button" onClick={chonReNhat} disabled={!nccBG.length} className="shrink-0 px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50">Chọn giá thấp nhất</button>
              </div>
              {nccBG.length === 0 ? <p className="text-[11px] text-amber-700">Thêm các NCC báo giá (một hoặc nhiều), nhập đơn giá từng dòng rồi chọn NCC.</p> : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse" style={{ minWidth: 420 + nccBG.length * 150 }}>
                    <thead className="bg-slate-100">
                      <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        <th className="px-3 py-2">Dòng</th><th className="px-3 py-2 w-20 text-right">SL</th>
                        {nccBG.map(n => (
                          <th key={n.ten} className="px-3 py-2 w-36 text-right">
                            <span className="inline-flex items-center gap-1 normal-case tracking-normal text-[11px] text-slate-700">{n.ten}
                              <button type="button" onClick={() => boNCCBG(n.ten)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button></span>
                            {n.sdt && <div className="text-[10px] font-normal normal-case tracking-normal text-slate-400">{n.sdt}</div>}
                          </th>
                        ))}
                        <th className="px-3 py-2 w-40">NCC chọn</th><th className="px-3 py-2 w-32 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dongVT.map((d, i) => {
                        const gia = (d.baoGia || []).filter(b => b.donGia > 0);
                        const thap = gia.length > 1 ? Math.min(...gia.map(b => b.donGia)) : 0;
                        return (
                          <tr key={i} className="border-t border-slate-200">
                            <td className="px-3 py-2"><div className="text-[10px] font-mono text-indigo-700">{d.maDong || d.maBOQ}</div><div className="text-xs text-slate-700">{d.materialName || d.materialCode || '—'}</div></td>
                            <td className="px-3 py-2 text-xs text-right font-bold">{d.nhuCau} {d.unit}</td>
                            {nccBG.map(n => {
                              const g = (d.baoGia || []).find(b => b.nccTen === n.ten)?.donGia || 0;
                              return (
                                <td key={n.ten} className={`px-3 py-2 ${d.nccTen === n.ten ? 'bg-emerald-100' : ''}`}>
                                  <input type="number" min={0} value={g || ''} onChange={e => giaNCC(i, n.ten, Math.max(0, Number(e.target.value) || 0))}
                                    className={`${inputCls} w-full text-right ${thap && g === thap ? 'border-emerald-400' : ''}`} />
                                </td>
                              );
                            })}
                            <td className="px-3 py-2">
                              <select value={d.nccTen} onChange={e => chonNCC(i, e.target.value)} className={`${inputCls} w-full`}>
                                <option value="">—</option>
                                {gia.map(b => <option key={b.nccTen} value={b.nccTen}>{b.nccTen}</option>)}
                              </select>
                            </td>
                            <td className="px-3 py-2 text-xs text-right font-black text-slate-800">{d.donGia ? tienVN(Math.round(d.nhuCau * d.donGia)) : '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 bg-slate-100">
                        <td colSpan={2 + nccBG.length + 1} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Tổng theo NCC chọn</td>
                        <td className="px-3 py-2 text-sm text-right font-black text-slate-800">{tienVN(dongVT.reduce((a, d) => a + Math.round(d.nhuCau * d.donGia), 0))} đ</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
          {tuMua && dsNCC.length > 0 && (
            <div>
              <label className={nhanCls}>Điều khoản thanh toán · thời gian giao hàng theo NCC *</label>
              <div className="space-y-2">
                {dsNCC.map(n => {
                  const tongNCC = dongVT.filter(d => d.nccTen.trim() === n).reduce((a, d) => a + Math.round(d.nhuCau * d.donGia), 0);
                  return (
                    <div key={n} className="rounded-lg border border-slate-200 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-black text-slate-800">{n}</span><span className="text-[10px] font-black text-slate-500">{tienVN(tongNCC)} đ</span></div>
                      <ODieuKhoanHang d={{ ...DK_RONG, ...(dkNCC[n] || {}) }} onDoi={d => setDkNCC(x => ({ ...x, [n]: d }))} batBuoc />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {theoDong && !giaCong && dongVT.some(d => !d.materialCode) && (
            <p className="text-[11px] text-amber-700">Dòng phân rã chưa gắn mã: chọn vật tư theo Danh mục (tên ở dòng phân rã đã ghi vào ghi chú).</p>
          )}
          <p className="text-[10px] text-slate-400">
            Vật tư: chọn theo cấu trúc Danh mục vật tư (Nhóm → Phân nhóm → Vật tư), chưa có mã thì "Thêm vật tư mới" đúng quy định. Đồ gia công: ghi tên, quy cách, ĐVT theo dòng phân rã, không thêm vào danh mục. Công trường tự mua: nhập báo giá các NCC, chọn NCC từng dòng, ghi điều khoản → Trưởng BP → CEO duyệt → thực hiện hợp đồng → giao nhận hàng hoá.
          </p>
        </div>

        {vuotNS.length > 0 && <div className="px-5 pt-4"><CanhBaoVuotNS vuot={vuotNS} lyDo={lyDoVuot} onLyDo={setLyDoVuot} /></div>}
        <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[11px] text-slate-500">
            {hopLe.length}/{dongVT.length} dòng hợp lệ{hopLe.some(d => slXuong(d) > 0) ? ` · ${hopLe.filter(d => slXuong(d) > 0).length} mã đề nghị Kế hoạch cấp từ kho` : ''}{tuMua ? ` · tổng ${tienVN(hopLe.reduce((a, d) => a + Math.round(slMua(d) * d.donGia), 0))} đ` : ''} · Trưởng BP dự án → CEO duyệt{dangTai > 0 ? ` · đang tải ${dangTai} file…` : ''}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={luu} disabled={dangLuu || !items.length}
              className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
              {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Lập phiếu
            </button>
          </div>
        </div>
      </div>

      {themVT && (
        <FormThemVatTu ds={danhMuc} goiY={themVT.goiY} taoTu="cong_truong" onClose={() => setThemVT(null)}
          onXong={v => { suaDong(themVT.dong, { chonVT: v }); setThemVT(null); }} />
      )}
    </div>
  );
};
