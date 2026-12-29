/**
 * QUẢN LÝ HỢP ĐỒNG — dùng chung cho hợp đồng khách hàng (loai = 'khach') và nhà cung cấp (loai = 'ncc').
 *
 * Đồng bộ với dữ liệu khác trên app:
 *  - Khách hàng / NCC lấy từ Dữ liệu khách hàng (customerProfiles) và Nhà cung cấp (suppliers).
 *  - HĐ khách gắn dự án; lưu xong ghi giá trị hiện hành (gồm phụ lục) vào projectConfigs.giaTriHopDong.
 *  - Đã thu / đã chi cộng từ sổ thu chi (financeTransactions), chia vào từng đợt thanh toán.
 *  - HĐ NCC: hiện các PO và ĐNTT thuộc hợp đồng; ĐNTT tự lấy hợp đồng làm hồ sơ.
 */
import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle, CalendarClock, CheckCircle2, Eye, FileSignature, FileText, FolderOpen, Loader2, Paperclip, Pencil,
  Plus, Search, ShieldCheck, Trash2, Upload, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { sapXepDuAnTheoNgayTao } from '../lib/duAnCu';
import { maChuan, tienVN, timKhoanMuc } from '../lib/financeCodes';
import {
  MAU_DOT_TT, NHAN_BAO_LANH, NHAN_TRANG_THAI_HD, NHOM_TEP_HD, daThanhToan, dotKeTiep, ganGiaoDich, giaTriHienHanh,
  hopDongCuaPO, laHDXuong, ngayCua, soNgayConLai, tienDoDot,
  type BaoLanhHD, type DotThanhToan, type GiaoDichHD, type HopDong, type LoaiHopDong, type PhuLucHD, type TepHD, type TrangThaiHD,
} from '../lib/hopDong';
import { CLOUDINARY_MAX_FILE_BYTES, uploadFileToCloudinary } from '../lib/cloudinary';
import { useQuyen } from '../lib/phanQuyen';
import { duocXemGiaTri } from '../lib/quyenGiaTri';
import { moTaGiaTriBOQ, useDuAnKinhDoanh } from '../lib/duAnKinhDoanh';
import { dongBoGiaTriDuAn } from '../lib/giaTriBOQ';
import { daDuyetHaiBen, hdNguyenTacCuaPO, mienHopDong } from '../lib/trangThaiMuaHang';
import { DuyetHaiBenModal } from '../components/DuyetHaiBenModal';
import { useHopThoaiLinkDrive } from '../components/HopThoaiLinkDrive';

import { xemTep } from '../lib/xemTep';
interface Props {
  loai: LoaiHopDong;
  onMoDuAn?: (projectCode: string) => void;
  /** 'xuong_gcn': HĐ NCC gia công ngoài do xưởng quản lý — chỉ thấy HĐ / đơn gia công của xưởng, tách khỏi phòng mua hàng */
  boPhan?: 'xuong_gcn';
}

interface TepMoi { ten: string; type: string; nhom: string; url: string; publicId: string; resourceType: 'image' | 'raw'; kichThuoc: number }
type FormHD = Omit<HopDong, 'id'> & { tepMoi: TepMoi[]; tepBo: string[] };

const homNay = () => new Date().toISOString().slice(0, 10);
const idNgau = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** Tệp hợp đồng lưu trên Cloudinary thư mục Home/HDNCC — tối đa 10 MB mỗi tệp */
const THU_MUC_TEP_HD = 'Home/HDNCC';
const TEP_TOI_DA = CLOUDINARY_MAX_FILE_BYTES;
const kb = (n: number) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

const FORM_RONG = (loai: LoaiHopDong): FormHD => ({
  loai, soHD: '', tenHD: '', ngayKy: homNay(), ngayHetHan: '', doiTacCode: '', doiTacTen: '',
  projectCode: '', projectName: '', phamVi: loai === 'ncc' ? 'du_an' : undefined,
  giaTriTruocThue: 0, vat: 8, giaTri: 0, phuLuc: [], dotTT: [], baoHanhThang: loai === 'khach' ? 12 : 0,
  giuLaiBH: loai === 'khach' ? 5 : 0, baoLanh: [], trangThai: 'hieu_luc', tep: [], nguoiPhuTrach: '', ghiChu: '',
  tepMoi: [], tepBo: [],
});

const ContractScreen: React.FC<Props> = ({ loai, onMoDuAn, boPhan }) => {
  const { user, roles, userProfile } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { xinLink, modal: modalLinkDrive } = useHopThoaiLinkDrive();
  const laKhach = loai === 'khach';
  /** Hợp đồng gia công ngoài của xưởng (Sản xuất) — thủ kho kiêm mua hàng, Giám đốc sản xuất, Kế hoạch quản lý */
  const laXuong = !laKhach && boPhan === 'xuong_gcn';
  const poCungBoPhan = (p: any) => laXuong ? p?.phamVi === 'xuong_gcn' : p?.phamVi !== 'xuong_gcn';

  const vaiTroSua = laKhach ? ['ceo', 'sale_manager', 'accountant']
    : laXuong ? ['ceo', 'production_director', 'planning_manager', 'warehouse_manager', 'accountant']
    : ['ceo', 'purchasing_manager', 'purchasing_staff', 'accountant'];
  const canEdit = roles.some(r => ['admin', 'mod_x2', ...(laXuong ? ['warehouse_manager'] : [])].includes(r)) || quyen.toanBo || quyen.vaiTro.some(v => vaiTroSua.includes(v))
    || (laXuong && (quyen.vaiTro.some(v => /kho|ke_hoach/.test(v)) || /thủ kho|kế hoạch/.test(String(userProfile?.chuc_danh || '').toLowerCase())));
  const xemTien = !laKhach || duocXemGiaTri(roles) || quyen.vaiTro.some(v => ['accountant', 'accountant_staff'].includes(v));

  const [dsGoc, setDsGoc] = useState<HopDong[]>([]);
  const [loading, setLoading] = useState(true);
  const [gd, setGd] = useState<GiaoDichHD[]>([]);
  const [duAn, setDuAn] = useState<any[]>([]);
  const [doiTacGoc, setDoiTacGoc] = useState<Array<{ code: string; name: string }>>([]);
  const [poTatCa, setPoTatCa] = useState<any[]>([]);
  /** Đơn gia công ngoài — HĐ chỉ gắn các đơn này (dữ liệu cũ chưa có dấu bộ phận) cũng tính là HĐ của xưởng */
  const poGcnIds = useMemo(() => new Set<string>(poTatCa.filter(p => p.phamVi === 'xuong_gcn').map(p => p.id)), [poTatCa]);
  const po = useMemo(() => poTatCa.filter(poCungBoPhan), [poTatCa, laXuong]);
  const ds = useMemo(() => dsGoc.filter(h => laKhach || (laXuong ? laHDXuong(h, poGcnIds) : !laHDXuong(h, poGcnIds))), [dsGoc, poGcnIds, laKhach, laXuong]);
  const [dntt, setDntt] = useState<any[]>([]);
  /**
   * Danh sách NCC để chọn khi lập hợp đồng = danh mục Nhà cung cấp + NCC có trên đơn đặt hàng / ĐNTT.
   * NCC gõ tay ở phiếu gia công (chưa có mã, chưa vào danh mục) vẫn hiện để chọn đúng tên.
   */
  const doiTac = useMemo(() => {
    if (laKhach) return doiTacGoc;
    const dsNCC = [...doiTacGoc];
    const co = new Set(dsNCC.map(d => d.code));
    const them = (code?: string, name?: string) => {
      const ma = String(code || name || '').trim();
      if (!ma || co.has(ma)) return;
      co.add(ma);
      dsNCC.push({ code: ma, name: String(name || ma).trim() });
    };
    poTatCa.forEach(p => them(p.supplierCode, p.supplierName));
    dntt.forEach(d => them(d.supplierCode, d.supplierName));
    return dsNCC.sort((a, b) => (a.name || a.code).localeCompare(b.name || b.code, 'vi'));
  }, [doiTacGoc, poTatCa, dntt, laKhach]);
  /** Dự án kinh doanh (Sale tạo theo khách hàng) — hợp đồng khách gắn vào đây */
  const dsKD = useDuAnKinhDoanh();
  /** Dự án triển khai của một dự án kinh doanh (nếu QLDA đã tạo) */
  const duAnCuaKD = (kdId?: string) => {
    if (!kdId) return undefined;
    const k = dsKD.find(x => x.id === kdId);
    return duAn.find(d => d.duAnKDId === kdId) || (k?.projectCode ? duAn.find(d => d.projectCode === k.projectCode) : undefined);
  };

  const [tim, setTim] = useState('');
  const [locTT, setLocTT] = useState('');
  const [locDuAn, setLocDuAn] = useState('');
  const [chiTietId, setChiTietId] = useState<string | null>(null);
  // Đến từ "Công việc của tôi": mở đúng hợp đồng
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('contracts');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (dsGoc.some(h => h.id === moPhieuYC)) { setChiTietId(moPhieuYC); xongMoPhieuYC(); }
  }, [moPhieuYC, dsGoc, xongMoPhieuYC]);
  const [form, setForm] = useState<(FormHD & { id?: string }) | null>(null);
  const [dangLuu, setDangLuu] = useState(false);
  /** Xem tệp hợp đồng: cửa sổ xem chung (xem + tải về) */
  const setTepXem = (x: { ten: string; url: string; type: string } | null) => { if (x) xemTep({ ten: x.ten, url: x.url, type: x.type }); };
  const tepRef = useRef<HTMLInputElement>(null);

  /* ------------------------------ tải dữ liệu ------------------------------ */
  useEffect(() => {
    const loi = (c: string) => (e: any) => console.warn(`[Hợp đồng] tải ${c} lỗi:`, e);
    const nghe = (c: string, dat: (v: any[]) => void) =>
      onSnapshot(collection(db, c), s => dat(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi(c));
    const us = [
      nghe('contracts', v => { setDsGoc((v as HopDong[]).filter(h => h.loai === loai)); setLoading(false); }),
      nghe('financeTransactions', v => setGd(v as GiaoDichHD[])),
      nghe('projectConfigs', v => setDuAn(sapXepDuAnTheoNgayTao(v.filter(d => d.projectCode)))),
      laKhach
        ? nghe('customerProfiles', v => setDoiTacGoc(v.filter(d => d.customerCode).map(d => ({ code: d.customerCode, name: d.name || d.customerCode }))
          .sort((a, b) => a.code.localeCompare(b.code))))
        : nghe('suppliers', v => setDoiTacGoc(v.filter(d => d.supplierCode).map(d => ({ code: d.supplierCode, name: d.name || d.supplierName || d.supplierCode }))
          .sort((a, b) => a.code.localeCompare(b.code)))),
      ...(laKhach ? [] : [nghe('purchaseOrders', setPoTatCa), nghe('paymentRequests', setDntt)]),
    ];
    return () => us.forEach(u => u());
  }, [loai, laKhach, laXuong]);

  /* ------------------------------ số liệu ------------------------------ */
  const theoHD = useMemo(() => ganGiaoDich(ds, gd), [ds, gd]);

  const tongHop = useMemo(() => ds.map(h => {
    const phieu = theoHD.get(h.id) || [];
    const da = daThanhToan(h, phieu);
    const gt = giaTriHienHanh(h);
    const dots = tienDoDot(h, da);
    const poCua = laKhach ? [] : po.filter(p => hopDongCuaPO([h], { ...p, ngay: ngayCua(p.createdAt) })?.id === h.id);
    const blSap = (h.baoLanh || []).filter(b => soNgayConLai(b.hetHan) <= 30);
    return {
      h, phieu, da, gt, conLai: gt - da, dots, keTiep: dotKeTiep(dots),
      quaHan: dots.filter(d => d.quaHan), sapDen: dots.filter(d => d.sapDen),
      poCua, giaTriPO: poCua.reduce((a, p) => a + (Number(p.tongTien) || 0), 0),
      hetHanSap: h.trangThai === 'hieu_luc' && soNgayConLai(h.ngayHetHan) <= 30, blSap,
    };
  }), [ds, theoHD, po, laKhach]);

  const dsLoc = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return tongHop.filter(x =>
      (!locTT || x.h.trangThai === locTT) &&
      (!locDuAn || x.h.projectCode === locDuAn) &&
      (!t || `${x.h.soHD} ${x.h.tenHD} ${x.h.doiTacTen} ${x.h.doiTacCode} ${x.h.projectCode}`.toLowerCase().includes(t)))
      .sort((a, b) => (b.h.ngayKy || '').localeCompare(a.h.ngayKy || ''));
  }, [tongHop, tim, locTT, locDuAn]);

  const thongKe = useMemo(() => {
    const hl = tongHop.filter(x => x.h.trangThai === 'hieu_luc');
    return {
      soHL: hl.length,
      giaTri: hl.reduce((a, x) => a + x.gt, 0),
      da: hl.reduce((a, x) => a + x.da, 0),
      conLai: hl.reduce((a, x) => a + Math.max(0, x.conLai), 0),
      quaHan: tongHop.reduce((a, x) => a + x.quaHan.length, 0),
      tienQuaHan: tongHop.reduce((a, x) => a + x.quaHan.reduce((s, d) => s + d.conLai, 0), 0),
    };
  }, [tongHop]);

  const dsDuAnCoHD = useMemo(() => [...new Set(ds.map(h => h.projectCode).filter(Boolean))].sort() as string[], [ds]);
  const chiTiet = tongHop.find(x => x.h.id === chiTietId) || null;

  /* ------------------------------ đồng bộ dự án ------------------------------ */
  /** Ghi giá trị hợp đồng khách (gồm phụ lục) của dự án vào projectConfigs */
  /**
   * Đồng bộ giá trị hợp đồng của dự án: hợp đồng khách (gồm phụ lục) → BOQ chính thức → BOQ Kinh doanh.
   * Hợp đồng huỷ / xoá hết thì dự án tự quay về giá trị theo BOQ.
   */
  const dongBoDuAn = async (projectCode: string, _dsMoi?: HopDong[]) => {
    if (!projectCode) return;
    const cfg = duAn.find(d => d.projectCode === projectCode);
    await dongBoGiaTriDuAn(projectCode);
    const h = (_dsMoi || []).find(x => x.loai === 'khach' && x.projectCode === projectCode);
    if (cfg && !cfg.customerCode && h) await updateDoc(doc(db, 'projectConfigs', cfg.id), { customerCode: h.doiTacCode }).catch(() => {});
  };

  /* ------------------------------ form ------------------------------ */
  const goiYSoHD = (f: FormHD) => {
    const nam = (f.ngayKy || homNay()).slice(0, 4);
    const stt = String(ds.filter(h => (h.ngayKy || '').startsWith(nam)).length + 1).padStart(2, '0');
    return laKhach
      ? `${stt}/${nam}/HĐKT/DRACO${f.projectCode ? `-${f.projectCode}` : ''}`
      : `${stt}/${nam}/${laXuong ? 'HĐGC' : 'HĐMB'}/${(f.doiTacCode || 'NCC').replace(/^NCC-/i, '')}`;
  };

  const moThem = () => setForm(FORM_RONG(loai));
  /** HĐ NCC nguyên tắc tạo thủ công: áp dụng mọi dự án, không bắt buộc giá trị */
  const moThemNguyenTac = () => setForm({ ...FORM_RONG('ncc'), phamVi: 'nguyen_tac', tenHD: laXuong ? 'Hợp đồng nguyên tắc gia công' : 'Hợp đồng nguyên tắc mua bán vật tư' });

  /** NCC có HĐ nguyên tắc: PO / báo giá phải được duyệt 2 bên (bên mua + NCC) mới lập ĐNTT */
  const duyetBenMua = roles.includes('admin') || quyen.toanBo || quyen.vaiTro.some(v => (laXuong ? ['ceo', 'production_director'] : ['ceo', 'purchasing_manager']).includes(v));
  const [duyet2, setDuyet2] = useState<any | null>(null);
  const poCho2Ben = useMemo(() => laKhach ? [] : po.filter(p => ['sent', 'confirmed', 'received'].includes(p.status)
    && hdNguyenTacCuaPO(p, ds) && !daDuyetHaiBen(p)), [po, ds, laKhach]);
  const nhan2Ben = (p: any) => {
    const d = p.duyet2Ben;
    return [
      { ten: 'Bên mua', ok: !!d?.benMua },
      { ten: 'NCC', ok: !!(d?.ncc && (d.tep || []).length) },
    ];
  };

  /** PO đã hoàn tất (NCC xác nhận / kho đã nhận) nhưng chưa thuộc hợp đồng nào — chờ khâu Hợp đồng lập (đơn dưới 20 triệu không cần) */
  const poChoHD = useMemo(() => laKhach ? [] : po.filter(p => ['confirmed', 'received'].includes(p.status) && !mienHopDong(p)
    && !ds.some(h => (h.poIds || []).includes(p.id))
    && !hopDongCuaPO(ds, { ...p, ngay: ngayCua(p.createdAt) || homNay() })), [po, ds, laKhach]);
  /** Lập hợp đồng từ PO: gom các PO cùng NCC + dự án còn chờ, điền sẵn giá trị */
  const lapTuPO = (p: any) => {
    const nhom = poChoHD.filter(x => x.supplierCode === p.supplierCode && x.projectCode === p.projectCode);
    const tong = nhom.reduce((a, x) => a + (Number(x.tongTien) || 0), 0);
    // PO mới đã gồm VAT + chi phí khác (tienHang…): giá trị trước thuế = tổng − VAT; PO cũ chưa có VAT thì cộng 8% như trước
    const coVAT = nhom.every(x => x.tienHang != null);
    const truocThue = coVAT ? nhom.reduce((a, x) => a + (Number(x.tongTien) || 0) - (Number(x.tienVAT) || 0), 0) : tong;
    const dsVat = [...new Set(nhom.map(x => Number(x.vat) || 0))];
    const vat = coVAT ? (dsVat.length === 1 ? dsVat[0] : Math.round((tong / Math.max(1, truocThue) - 1) * 1000) / 10) : 8;
    const f: FormHD = {
      ...FORM_RONG('ncc'), doiTacCode: p.supplierCode || String(p.supplierName || '').trim(), doiTacTen: p.supplierName, phamVi: 'du_an', projectCode: p.projectCode,
      tenHD: laXuong ? `Gia công ngoài dự án ${p.projectCode} theo ${nhom.map(x => x.soPO).join(', ')}` : `Mua vật tư dự án ${p.projectCode} theo ${nhom.map(x => x.soPO).join(', ')}`,
      giaTriTruocThue: truocThue, vat, giaTri: coVAT ? tong : Math.round(tong * 1.08),
      poIds: nhom.map(x => x.id), soPOs: nhom.map(x => x.soPO),
    };
    setForm({ ...f, soHD: goiYSoHD(f) });
  };
  const moSua = (h: HopDong) => setForm({ ...FORM_RONG(loai), ...h, tepMoi: [], tepBo: [] });

  const sua = (p: Partial<FormHD>) => setForm(f => f ? { ...f, ...p } : f);

  const tinhGiaTri = (truocThue: number, vat: number) => Math.round(truocThue * (1 + (vat || 0) / 100));

  /** Đổi giá trị gốc thì tính lại các đợt theo tỷ lệ; đợt của phụ lục (id pl_…) giữ nguyên */
  const capNhatDotTheoGiaTri = (f: FormHD, gtGoc: number): DotThanhToan[] =>
    (f.dotTT || []).map(d => d.id.startsWith('pl_') ? d : ({ ...d, soTien: Math.round(gtGoc * (d.tyLe || 0) / 100) }));

  /** Mỗi phụ lục có giá trị khác 0 sinh một đợt thanh toán riêng; đợt đã thu/chi của hợp đồng gốc không bị đổi */
  const dongBoDotPL = (dots: DotThanhToan[], phuLuc: PhuLucHD[]): DotThanhToan[] => {
    const goc = dots.filter(d => !d.id.startsWith('pl_'));
    const pl = phuLuc.filter(p => p.giaTriTang).map(p => {
      const cu = dots.find(d => d.id === `pl_${p.id}`);
      return { id: `pl_${p.id}`, ten: cu?.ten || `Thanh toán phụ lục ${p.so}`, tyLe: 100, soTien: p.giaTriTang, dieuKien: cu?.dieuKien || `Theo phụ lục ${p.so}`, han: cu?.han || '' };
    });
    return [...goc, ...pl];
  };

  const apMauDot = (f: FormHD, dot: Array<[string, number, string]>) => {
    const goc = dot.map(([ten, tyLe, dieuKien]) => ({ id: idNgau(), ten, tyLe, soTien: Math.round(f.giaTri * tyLe / 100), dieuKien, han: '' }));
    sua({ dotTT: dongBoDotPL(goc, f.phuLuc || []) });
  };

  /** Tải tệp hợp đồng lên Cloudinary (Home/HDNCC), lưu đường dẫn vào hợp đồng */
  const themTep = async (files: FileList | null) => {
    const moi: TepMoi[] = [];
    const loi: string[] = [];
    for (const file of Array.from(files || [])) {
      const laAnh = file.type.startsWith('image/');
      const laPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (!laAnh && !laPdf) { loi.push(`${file.name}: chỉ nhận ảnh hoặc PDF`); continue; }
      if (file.size > TEP_TOI_DA) {
        const link = await xinLink(file);
        if (!link) { loi.push(`${file.name}: chưa có link Drive`); continue; }
        moi.push({
          ten: file.name, type: laAnh ? 'image/jpeg' : 'application/pdf', nhom: 'hop_dong',
          url: link, publicId: '', resourceType: 'raw', kichThuoc: file.size,
        });
        continue;
      }
      try {
        const up = await uploadFileToCloudinary(file, THU_MUC_TEP_HD);
        moi.push({
          ten: file.name, type: laAnh ? 'image/jpeg' : 'application/pdf', nhom: 'hop_dong',
          url: up.url, publicId: up.publicId, resourceType: up.resourceType, kichThuoc: up.bytes,
        });
      } catch (e: any) {
        loi.push(e?.message || `${file.name}: tải lên thất bại`);
      }
    }
    if (moi.length) setForm(f => f ? { ...f, tepMoi: [...f.tepMoi, ...moi] } : f);
    if (loi.length) showError(loi.join('\n'), 'Có tệp chưa thêm được');
  };

  const loiForm = (f: FormHD): string[] => {
    const l: string[] = [];
    if (!f.soHD.trim()) l.push('Chưa có số hợp đồng');
    if (!f.doiTacCode) l.push(laKhach ? 'Chưa chọn khách hàng' : 'Chưa chọn nhà cung cấp');
    if (laKhach && !f.projectCode && !f.duAnKDId) l.push('Hợp đồng khách hàng phải gắn dự án kinh doanh (hoặc dự án triển khai)');
    if (!laKhach && f.phamVi === 'du_an' && !f.projectCode) l.push('Hợp đồng theo dự án cần chọn dự án');
    if (!f.ngayKy) l.push('Chưa có ngày ký');
    // HĐ nguyên tắc NCC không có giá trị cố định — giá trị phát sinh theo từng PO
    if ((!f.giaTri || f.giaTri <= 0) && !(!laKhach && f.phamVi === 'nguyen_tac')) l.push('Giá trị hợp đồng phải lớn hơn 0');
    const trung = ds.find(h => h.soHD.trim().toLowerCase() === f.soHD.trim().toLowerCase() && h.id !== (f as any).id);
    if (trung) l.push(`Số hợp đồng đã dùng cho ${trung.doiTacTen}`);
    return l;
  };

  const luu = async () => {
    if (!form) return;
    const loi = loiForm(form);
    if (loi.length) return showError(loi.join('\n'), 'Hợp đồng chưa hợp lệ');
    setDangLuu(true);
    try {
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      const tep: TepHD[] = (form.tep || []).filter(t => !form.tepBo.includes(t.id));
      for (const t of form.tepMoi) {
        const r = await addDoc(collection(db, 'contractFiles'), {
          url: t.url, publicId: t.publicId, resourceType: t.resourceType, thuMuc: THU_MUC_TEP_HD,
          ten: t.ten, type: t.type, nhom: t.nhom, soHD: form.soHD, createdAt: serverTimestamp(),
        });
        tep.push({ id: r.id, ten: t.ten, type: t.type, nhom: t.nhom, url: t.url, publicId: t.publicId });
      }
      for (const id of form.tepBo) await deleteDoc(doc(db, 'contractFiles', id)).catch(() => {});
      const { tepMoi: _m, tepBo: _b, id: idCu, ...goc } = form as any;
      const da = duAn.find(d => d.projectCode === form.projectCode);
      const duLieu: Omit<HopDong, 'id'> = {
        ...goc,
        soHD: form.soHD.trim(), tenHD: form.tenHD.trim(),
        projectName: da?.projectName || '',
        ...(laKhach && form.duAnKDId ? { maKD: dsKD.find(k => k.id === form.duAnKDId)?.maKD || form.maKD || '' } : {}),
        doiTacTen: doiTac.find(d => d.code === form.doiTacCode)?.name || form.doiTacTen,
        phamVi: laKhach ? undefined : form.phamVi,
        ...(laXuong ? { boPhan: 'xuong_gcn' as const } : {}),
        projectCode: !laKhach && form.phamVi === 'nguyen_tac' ? '' : form.projectCode,
        tep,
      };
      Object.keys(duLieu).forEach(k => (duLieu as any)[k] === undefined && delete (duLieu as any)[k]);
      let id = idCu as string | undefined;
      if (id) await updateDoc(doc(db, 'contracts', id), { ...duLieu, updatedAt: serverTimestamp(), updatedByName: nguoi });
      else id = (await addDoc(collection(db, 'contracts'), { ...duLieu, createdAt: serverTimestamp(), createdByName: nguoi })).id;
      // HĐ lập từ PO: gắn hợp đồng vào từng PO để ĐNTT, theo dõi mua hàng thấy ngay
      for (const poId of duLieu.poIds || []) await updateDoc(doc(db, 'purchaseOrders', poId), { hopDongId: id, soHopDong: duLieu.soHD }).catch(() => {});

      if (laKhach) {
        const dsMoi = [...ds.filter(h => h.id !== id), { ...duLieu, id } as HopDong];
        const cu = ds.find(h => h.id === id);
        await dongBoDuAn(duLieu.projectCode || '', dsMoi);
        if (cu?.projectCode && cu.projectCode !== duLieu.projectCode) await dongBoDuAn(cu.projectCode, dsMoi);
      }
      showSuccess(`Đã lưu hợp đồng ${duLieu.soHD}${laKhach && duLieu.projectCode ? ' · đã cập nhật giá trị hợp đồng của dự án' : ''}.`);
      setForm(null);
      setChiTietId(id!);
    } catch (err) {
      console.error('Lỗi lưu hợp đồng:', err);
      showError('Không lưu được hợp đồng. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const doiTrangThai = (h: HopDong, tt: TrangThaiHD) => showConfirm({
    title: `${NHAN_TRANG_THAI_HD[tt].chu}`,
    message: tt === 'thanh_ly'
      ? `Thanh lý hợp đồng ${h.soHD}? Hợp đồng vẫn được tính vào giá trị dự án và công nợ.`
      : tt === 'huy' ? `Huỷ hợp đồng ${h.soHD}? Hợp đồng huỷ không còn tính vào giá trị dự án.`
      : `Chuyển hợp đồng ${h.soHD} về trạng thái "${NHAN_TRANG_THAI_HD[tt].chu}"?`,
    onConfirm: async () => {
      try {
        await updateDoc(doc(db, 'contracts', h.id), { trangThai: tt, ...(tt === 'thanh_ly' ? { ngayThanhLy: homNay() } : {}) });
        if (laKhach && h.projectCode) await dongBoDuAn(h.projectCode, ds.map(x => x.id === h.id ? { ...x, trangThai: tt } : x));
        showSuccess(`${h.soHD}: ${NHAN_TRANG_THAI_HD[tt].chu.toLowerCase()}.`);
      } catch {
        showError('Không cập nhật được.');
      }
    },
  });

  const xoa = (h: HopDong) => showConfirm({
    title: 'Xoá hợp đồng',
    message: `Xoá ${h.soHD}? Phiếu thu chi đã gắn hợp đồng giữ nguyên, chỉ mất liên kết.`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, 'contracts', h.id));
        for (const t of h.tep || []) await deleteDoc(doc(db, 'contractFiles', t.id)).catch(() => {});
        if (laKhach && h.projectCode) await dongBoDuAn(h.projectCode, ds.filter(x => x.id !== h.id));
        setChiTietId(null);
        showSuccess(`Đã xoá ${h.soHD}.`);
      } catch {
        showError('Không xoá được.');
      }
    },
  });

  const moTep = async (t: TepHD) => {
    try {
      const s = await getDoc(doc(db, 'contractFiles', t.id));
      // Bản mới lưu url Cloudinary; bản cũ lưu dataUrl
      const url = String((s.data() as any)?.url || (s.data() as any)?.dataUrl || t.url || '');
      if (!url) throw new Error('missing');
      let xem = url;
      if (!t.type?.startsWith('image/')) { try { xem = URL.createObjectURL(await (await fetch(url)).blob()); } catch { /* giữ link gốc */ } }
      setTepXem({ ten: t.ten, url: xem, type: t.type || 'application/pdf' });
    } catch {
      showError(`Không mở được "${t.ten}".`);
    }
  };
  const moTepMoi = async (t: TepMoi) => {
    let xem = t.url;
    if (!t.type.startsWith('image/')) { try { xem = URL.createObjectURL(await (await fetch(t.url)).blob()); } catch { /* giữ link gốc */ } }
    setTepXem({ ten: t.ten, url: xem, type: t.type });
  };

  /* ------------------------------ giao diện chung ------------------------------ */
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const oNho = 'px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';
  const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
  const tien = (n: number) => xemTien ? `${tienVN(n)} đ` : '•••';
  const tenDoiTac = laKhach ? 'Khách hàng' : 'Nhà cung cấp';
  /** Nhãn một dòng trong ô chọn đối tác: có mã thì "mã — tên", NCC gõ tay chỉ có tên */
  const nhanDoiTac = (d: { code: string; name: string }) => (d.code && d.code !== d.name ? `${d.code} — ${d.name}` : d.name || d.code);
  const chuTT = laKhach ? 'thu' : 'chi';

  const thanhTienDo = (da: number, gt: number) => {
    const pt = gt > 0 ? Math.min(100, Math.round((da / gt) * 100)) : 0;
    return (
      <div className="w-full">
        <div className="h-1.5 bg-slate-200 rounded-lg overflow-hidden">
          <div className={`h-full rounded-lg ${pt >= 100 ? 'bg-emerald-600' : 'bg-indigo-600'}`} style={{ width: `${pt}%` }} />
        </div>
        <div className="text-[10px] text-slate-500 mt-0.5">{pt}%</div>
      </div>
    );
  };

  /* ------------------------------ khung form ------------------------------ */
  const khungForm = () => {
    if (!form) return null;
    const f = form;
    const gtHH = giaTriHienHanh(f);
    const tongDot = (f.dotTT || []).reduce((a, d) => a + (d.soTien || 0), 0);
    const loi = loiForm(f);
    const duAnChon = laKhach && f.doiTacCode
      ? duAn.filter(d => !d.customerCode || d.customerCode === f.doiTacCode || d.projectCode === f.projectCode)
      : duAn;
    const suaDot = (i: number, p: Partial<DotThanhToan>) => sua({ dotTT: (f.dotTT || []).map((d, k) => k === i ? { ...d, ...p } : d) });
    const suaPL = (i: number, p: Partial<PhuLucHD>) => {
      const phuLuc = (f.phuLuc || []).map((d, k) => k === i ? { ...d, ...p } : d);
      sua({ phuLuc, dotTT: dongBoDotPL(f.dotTT || [], phuLuc) });
    };
    const suaBL = (i: number, p: Partial<BaoLanhHD>) => sua({ baoLanh: (f.baoLanh || []).map((d, k) => k === i ? { ...d, ...p } : d) });

    return (
      <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-6">
        <div className="absolute inset-0 bg-slate-900/60" onClick={() => setForm(null)} />
        <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
          <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
            <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
              <FileSignature size={18} className="text-indigo-600" />
              {(f as any).id ? 'Sửa' : 'Thêm'} hợp đồng {laKhach ? 'khách hàng' : 'nhà cung cấp'}
            </h2>
            <button onClick={() => setForm(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
          </div>

          <div className="p-5 space-y-5">
            {/* Thông tin chung */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={nhanCls}>{tenDoiTac} *</label>
                <select value={f.doiTacCode} onChange={e => {
                  const d = doiTac.find(x => x.code === e.target.value);
                  sua({ doiTacCode: e.target.value, doiTacTen: d?.name || '' });
                }} className={inputCls}>
                  <option value="">-- Chọn {tenDoiTac.toLowerCase()} --</option>
                  {f.doiTacCode && !doiTac.some(d => d.code === f.doiTacCode) && (
                    <option value={f.doiTacCode}>{nhanDoiTac({ code: f.doiTacCode, name: f.doiTacTen || f.doiTacCode })}</option>
                  )}
                  {doiTac.map(d => <option key={d.code} value={d.code}>{nhanDoiTac(d)}</option>)}
                </select>
                {!laKhach && f.doiTacCode && !doiTacGoc.some(d => d.code === f.doiTacCode) && (
                  <p className="text-[10px] text-amber-700 mt-1">NCC gõ tay ở phiếu, chưa có trong danh mục Nhà cung cấp — vẫn lập được hợp đồng; thêm vào danh mục để có mã NCC.</p>
                )}
              </div>
              {!laKhach && (
                <div>
                  <label className={nhanCls}>Phạm vi</label>
                  <select value={f.phamVi} onChange={e => sua({ phamVi: e.target.value as any, projectCode: e.target.value === 'nguyen_tac' ? '' : f.projectCode })} className={inputCls}>
                    <option value="du_an">Theo một dự án</option>
                    <option value="nguyen_tac">Hợp đồng nguyên tắc (mọi dự án)</option>
                  </select>
                </div>
              )}
              {laKhach && (
                <div>
                  <label className={nhanCls}>Dự án kinh doanh *</label>
                  <select value={f.duAnKDId || ''} onChange={e => {
                    const k = dsKD.find(x => x.id === e.target.value);
                    const da = duAnCuaKD(k?.id);
                    // Giá trị đọc từ file BOQ của dự án kinh doanh → điền sẵn giá trị trước thuế (nếu chưa nhập)
                    const gtBOQ = Number(k?.giaTriBOQ) || 0;
                    const dien = gtBOQ > 0 && !f.giaTriTruocThue;
                    const gt = dien ? tinhGiaTri(gtBOQ, f.vat) : f.giaTri;
                    sua({ duAnKDId: k?.id || '', maKD: k?.maKD || '', projectCode: da?.projectCode || f.projectCode, tenHD: f.tenHD || (k ? k.tenDuAn : ''),
                      ...(dien ? { giaTriTruocThue: gtBOQ, giaTri: gt, dotTT: capNhatDotTheoGiaTri(f, gt) } : {}) });
                  }} className={inputCls} disabled={!f.doiTacCode}>
                    <option value="">{f.doiTacCode ? '-- Chọn dự án kinh doanh --' : 'Chọn khách hàng trước'}</option>
                    {dsKD.filter(k => k.customerCode === f.doiTacCode || k.id === f.duAnKDId).map(k => (
                      <option key={k.id} value={k.id}>{k.maKD} — {k.tenDuAn}{duAnCuaKD(k.id) ? ` · ${duAnCuaKD(k.id)!.projectCode}` : ''}</option>
                    ))}
                  </select>
                  {f.duAnKDId && Number(dsKD.find(k => k.id === f.duAnKDId)?.giaTriBOQ) > 0 && (
                    <p className="text-[10px] text-emerald-700 mt-1">Giá trị BOQ của dự án kinh doanh: {moTaGiaTriBOQ(dsKD.find(k => k.id === f.duAnKDId))}, trước VAT{f.giaTriTruocThue !== Number(dsKD.find(k => k.id === f.duAnKDId)?.giaTriBOQ) ? ' — khác giá trị đang nhập' : ' — đã điền vào hợp đồng'}</p>
                  )}
                  {f.doiTacCode && dsKD.filter(k => k.customerCode === f.doiTacCode).length === 0 && (
                    <p className="text-[10px] text-amber-700 mt-1">Khách hàng chưa có dự án kinh doanh — tạo ở Dữ liệu khách hàng → Tạo dự án.</p>
                  )}
                </div>
              )}
              {(laKhach || f.phamVi === 'du_an') && (
                <div>
                  <label className={nhanCls}>{laKhach ? 'Dự án triển khai' : 'Dự án *'}</label>
                  <select value={f.projectCode} onChange={e => sua({ projectCode: e.target.value })} className={inputCls}>
                    <option value="">{laKhach ? '— Chưa triển khai —' : '-- Chọn dự án --'}</option>
                    {duAnChon.map(d => <option key={d.projectCode} value={d.projectCode}>{d.projectCode} — {d.projectName}</option>)}
                  </select>
                </div>
              )}
              {laKhach && (
                <p className="sm:col-span-3 -mt-2 text-[10px] text-slate-500">Hợp đồng ghi nhận theo dự án kinh doanh. Khi Quản lý dự án tạo dự án triển khai từ dự án kinh doanh này, hợp đồng tự gắn sang và giá trị đồng bộ vào dự án.</p>
              )}
              {!laKhach && f.phamVi === 'nguyen_tac' && (
                <p className="sm:col-span-3 -mt-2 text-[10px] text-slate-500">Hợp đồng nguyên tắc áp dụng cho mọi dự án của NCC này — không bắt buộc giá trị; PO và ĐNTT của NCC tự gắn vào, ĐNTT không phải khai báo lại hợp đồng.</p>
              )}
              <div className={laKhach ? '' : 'sm:col-span-3'} />
              <div>
                <label className={nhanCls}>Số hợp đồng *</label>
                <div className="flex gap-2">
                  <input value={f.soHD} onChange={e => sua({ soHD: e.target.value })} className={inputCls} />
                  <button onClick={() => sua({ soHD: goiYSoHD(f) })} title="Gợi ý số hợp đồng"
                    className="px-2 rounded-lg border border-slate-200 text-[10px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0">TỰ ĐẶT</button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className={nhanCls}>Tên / nội dung hợp đồng</label>
                <input value={f.tenHD} onChange={e => sua({ tenHD: e.target.value })} className={inputCls}
                  placeholder={laKhach ? 'VD: Thiết kế, sản xuất và lắp đặt nội thất biệt thự' : 'VD: Cung cấp ván MDF chống ẩm năm 2026'} />
              </div>
              <div>
                <label className={nhanCls}>Ngày ký *</label>
                <input type="date" value={f.ngayKy} onChange={e => sua({ ngayKy: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={nhanCls}>Ngày hết hạn / hoàn thành</label>
                <input type="date" value={f.ngayHetHan || ''} onChange={e => sua({ ngayHetHan: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={nhanCls}>Trạng thái</label>
                <select value={f.trangThai} onChange={e => sua({ trangThai: e.target.value as TrangThaiHD })} className={inputCls}>
                  {(Object.keys(NHAN_TRANG_THAI_HD) as TrangThaiHD[]).map(k => <option key={k} value={k}>{NHAN_TRANG_THAI_HD[k].chu}</option>)}
                </select>
              </div>
            </div>

            {/* Giá trị */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 rounded-lg bg-slate-100">
              <div>
                <label className={nhanCls}>Giá trị trước thuế {!laKhach && f.phamVi === 'nguyen_tac' ? '(tuỳ chọn)' : '*'}</label>
                <input type="number" min={0} value={f.giaTriTruocThue || ''} onChange={e => {
                  const tt = Number(e.target.value); const gt = tinhGiaTri(tt, f.vat);
                  sua({ giaTriTruocThue: tt, giaTri: gt, dotTT: capNhatDotTheoGiaTri(f, gt) });
                }} className={`${inputCls} text-right font-bold`} />
              </div>
              <div>
                <label className={nhanCls}>VAT (%)</label>
                <select value={f.vat} onChange={e => {
                  const v = Number(e.target.value); const gt = tinhGiaTri(f.giaTriTruocThue, v);
                  sua({ vat: v, giaTri: gt, dotTT: capNhatDotTheoGiaTri(f, gt) });
                }} className={inputCls}>
                  {[0, 5, 8, 10].map(v => <option key={v} value={v}>{v}%</option>)}
                </select>
              </div>
              <div>
                <label className={nhanCls}>Giá trị gồm VAT</label>
                <div className="px-3 py-2 rounded-lg bg-white text-sm text-right font-black text-slate-800">{tienVN(f.giaTri)} đ</div>
              </div>
              <div>
                <label className={nhanCls}>Giá trị hiện hành (gồm phụ lục)</label>
                <div className="px-3 py-2 rounded-lg bg-white text-sm text-right font-black text-indigo-700">{tienVN(gtHH)} đ</div>
              </div>
              {laKhach && (
                <p className="sm:col-span-4 text-[11px] text-slate-500">
                  Lưu xong, giá trị hiện hành được ghi vào giá trị hợp đồng của dự án {f.projectCode || '(chưa chọn)'} — Dự án, Dữ liệu khách hàng và báo cáo dùng chung con số này.
                </p>
              )}
            </div>

            {/* Đợt thanh toán */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><CalendarClock size={13} /> Đợt thanh toán</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] text-slate-500">Mẫu:</span>
                  {MAU_DOT_TT[loai].map(m => (
                    <button key={m.ten} onClick={() => apMauDot(f, m.dot)} className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-black text-slate-700 hover:bg-indigo-100 cursor-pointer">{m.ten}</button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-slate-200">
                {(f.dotTT || []).map((d, i) => (
                  <div key={d.id} className="p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                    <input value={d.ten} onChange={e => suaDot(i, { ten: e.target.value })} placeholder="Tên đợt" className={`${oNho} col-span-2 sm:col-span-3`} />
                    <div className="flex items-center gap-1 sm:col-span-1">
                      <input type="number" value={d.tyLe || ''} disabled={d.id.startsWith('pl_')} title={d.id.startsWith('pl_') ? 'Đợt của phụ lục: bằng giá trị phụ lục' : '% trên giá trị hợp đồng gốc'}
                        onChange={e => { const t = Number(e.target.value); suaDot(i, { tyLe: t, soTien: Math.round(f.giaTri * t / 100) }); }} className={`${oNho} w-full text-right disabled:bg-slate-100`} />
                      <span className="text-[10px] text-slate-500">%</span>
                    </div>
                    <input type="number" value={d.soTien || ''} onChange={e => suaDot(i, { soTien: Number(e.target.value), tyLe: d.id.startsWith('pl_') ? 100 : f.giaTri ? Math.round(Number(e.target.value) / f.giaTri * 1000) / 10 : 0 })}
                      className={`${oNho} sm:col-span-2 text-right font-bold`} />
                    <input value={d.dieuKien} onChange={e => suaDot(i, { dieuKien: e.target.value })} placeholder="Điều kiện thanh toán" className={`${oNho} col-span-2 sm:col-span-3`} />
                    <input type="date" value={d.han} onChange={e => suaDot(i, { han: e.target.value })} title="Hạn thanh toán" className={`${oNho} sm:col-span-2`} />
                    <button onClick={() => sua({ dotTT: (f.dotTT || []).filter((_, k) => k !== i) })} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end"><Trash2 size={13} /></button>
                  </div>
                ))}
                {(f.dotTT || []).length === 0 && <div className="p-3 text-[11px] text-slate-500">Chưa có đợt thanh toán — chọn mẫu ở trên hoặc thêm từng đợt.</div>}
              </div>
              <div className="px-3 py-2 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                <button onClick={() => sua({ dotTT: [...(f.dotTT || []), { id: idNgau(), ten: `Đợt ${(f.dotTT || []).length + 1}`, tyLe: 0, soTien: Math.max(0, gtHH - tongDot), dieuKien: '', han: '' }] })}
                  className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Plus size={13} /> Thêm đợt</button>
                {(f.dotTT || []).length > 0 && (
                  <span className={`text-[10px] font-black ${tongDot === gtHH ? 'text-emerald-700' : 'text-amber-700'}`}>
                    Tổng các đợt {tienVN(tongDot)} / {tienVN(gtHH)} đ{tongDot !== gtHH && ` · lệch ${tienVN(gtHH - tongDot)}`}
                  </span>
                )}
              </div>
            </div>

            {/* Phụ lục */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><FileText size={13} /> Phụ lục hợp đồng</div>
              <div className="divide-y divide-slate-200">
                {(f.phuLuc || []).map((p, i) => (
                  <div key={p.id} className="p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                    <input value={p.so} onChange={e => suaPL(i, { so: e.target.value })} placeholder="Số PL" className={`${oNho} sm:col-span-2`} />
                    <input type="date" value={p.ngay} onChange={e => suaPL(i, { ngay: e.target.value })} className={`${oNho} sm:col-span-2`} />
                    <input value={p.noiDung} onChange={e => suaPL(i, { noiDung: e.target.value })} placeholder="Nội dung (phát sinh, điều chỉnh…)" className={`${oNho} col-span-2 sm:col-span-5`} />
                    <input type="number" value={p.giaTriTang || ''} onChange={e => suaPL(i, { giaTriTang: Number(e.target.value) })} placeholder="+/- giá trị" title="Giá trị tăng (âm nếu giảm)" className={`${oNho} sm:col-span-2 text-right font-bold`} />
                    <button onClick={() => { const phuLuc = (f.phuLuc || []).filter((_, k) => k !== i); sua({ phuLuc, dotTT: dongBoDotPL(f.dotTT || [], phuLuc) }); }}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end"><Trash2 size={13} /></button>
                  </div>
                ))}
              </div>
              <div className="px-3 py-2 border-t border-slate-200">
                <button onClick={() => sua({ phuLuc: [...(f.phuLuc || []), { id: idNgau(), so: `PL${String((f.phuLuc || []).length + 1).padStart(2, '0')}`, ngay: homNay(), noiDung: '', giaTriTang: 0 }] })}
                  className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Plus size={13} /> Thêm phụ lục</button>
              </div>
            </div>

            {/* Bảo hành & bảo lãnh */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><ShieldCheck size={13} /> Bảo hành và bảo lãnh</div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-slate-200">
                <div>
                  <label className={nhanCls}>Bảo hành (tháng)</label>
                  <input type="number" min={0} value={f.baoHanhThang || ''} onChange={e => sua({ baoHanhThang: Number(e.target.value) })} className={inputCls} />
                </div>
                <div>
                  <label className={nhanCls}>Giữ lại bảo hành (%)</label>
                  <input type="number" min={0} value={f.giuLaiBH || ''} onChange={e => sua({ giuLaiBH: Number(e.target.value) })} className={inputCls} />
                </div>
                <div className="col-span-2">
                  <label className={nhanCls}>Người phụ trách</label>
                  <input value={f.nguoiPhuTrach || ''} onChange={e => sua({ nguoiPhuTrach: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="divide-y divide-slate-200">
                {(f.baoLanh || []).map((b, i) => (
                  <div key={b.id} className="p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                    <select value={b.loai} onChange={e => suaBL(i, { loai: e.target.value as any })} className={`${oNho} sm:col-span-3`}>
                      {(Object.keys(NHAN_BAO_LANH) as BaoLanhHD['loai'][]).map(k => <option key={k} value={k}>{NHAN_BAO_LANH[k]}</option>)}
                    </select>
                    <input value={b.so} onChange={e => suaBL(i, { so: e.target.value })} placeholder="Số thư BL" className={`${oNho} sm:col-span-2`} />
                    <input value={b.nganHang} onChange={e => suaBL(i, { nganHang: e.target.value })} placeholder="Ngân hàng" className={`${oNho} sm:col-span-2`} />
                    <input type="number" value={b.soTien || ''} onChange={e => suaBL(i, { soTien: Number(e.target.value) })} placeholder="Số tiền" className={`${oNho} sm:col-span-2 text-right`} />
                    <input type="date" value={b.hetHan} onChange={e => suaBL(i, { hetHan: e.target.value })} title="Hết hạn" className={`${oNho} sm:col-span-2`} />
                    <button onClick={() => sua({ baoLanh: (f.baoLanh || []).filter((_, k) => k !== i) })} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end"><Trash2 size={13} /></button>
                  </div>
                ))}
              </div>
              <div className="px-3 py-2 border-t border-slate-200">
                <button onClick={() => sua({ baoLanh: [...(f.baoLanh || []), { id: idNgau(), loai: 'thuc_hien', so: '', nganHang: '', soTien: Math.round(gtHH * 0.1), hetHan: f.ngayHetHan || '' }] })}
                  className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Plus size={13} /> Thêm bảo lãnh</button>
              </div>
            </div>

            {/* Tệp */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 flex items-center justify-between">
                <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><Paperclip size={13} /> Tệp hợp đồng</span>
                <span className="text-[10px] text-slate-500">Ảnh hoặc PDF ≤ 10 MB · lưu Cloudinary Home/HDNCC</span>
              </div>
              <input ref={tepRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { themTep(e.target.files); e.target.value = ''; }} />
              <div className="divide-y divide-slate-200">
                {(f.tep || []).filter(t => !f.tepBo.includes(t.id)).map(t => (
                  <div key={t.id} className="px-3 py-2 flex items-center gap-3">
                    <FileText size={16} className="text-slate-500 shrink-0" />
                    <span className="text-xs font-bold text-slate-800 truncate flex-1">{t.ten}</span>
                    <span className="text-[10px] text-slate-500">{NHOM_TEP_HD.find(n => n.k === t.nhom)?.ten}</span>
                    <button onClick={() => moTep(t)} className="p-1.5 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Eye size={14} /></button>
                    <button onClick={() => sua({ tepBo: [...f.tepBo, t.id] })} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={14} /></button>
                  </div>
                ))}
                {f.tepMoi.map((t, i) => (
                  <div key={`m${i}`} className="px-3 py-2 flex items-center gap-3">
                    <FileText size={16} className="text-indigo-600 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">{t.ten}</div>
                      <div className="text-[10px] text-slate-500">{kb(t.kichThuoc)} · chưa lưu</div>
                    </div>
                    <select value={t.nhom} onChange={e => sua({ tepMoi: f.tepMoi.map((x, k) => k === i ? { ...x, nhom: e.target.value } : x) })} className={`${oNho} w-44`}>
                      {NHOM_TEP_HD.map(n => <option key={n.k} value={n.k}>{n.ten}</option>)}
                    </select>
                    <button onClick={() => moTepMoi(t)} className="p-1.5 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Eye size={14} /></button>
                    <button onClick={() => sua({ tepMoi: f.tepMoi.filter((_, k) => k !== i) })} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
              <div className="px-3 py-2 border-t border-slate-200">
                <button onClick={() => tepRef.current?.click()} className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Upload size={13} /> Upload tệp hợp đồng, phụ lục, bảo lãnh…</button>
              </div>
            </div>

            <div>
              <label className={nhanCls}>Ghi chú</label>
              <textarea value={f.ghiChu || ''} onChange={e => sua({ ghiChu: e.target.value })} rows={2} className={inputCls} />
            </div>

            {loi.length > 0 && (f.doiTacCode || f.giaTri > 0) && (
              <div className="bg-rose-100 text-rose-700 rounded-lg px-3 py-2 text-[11px] space-y-0.5">{loi.map(x => <div key={x}>• {x}</div>)}</div>
            )}
          </div>

          <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
            <button onClick={() => setForm(null)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={luu} disabled={dangLuu || loi.length > 0}
              className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
              {dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu hợp đồng
            </button>
          </div>
        </div>
      </div>
    );
  };

  /* ------------------------------ khung chi tiết ------------------------------ */
  const khungChiTiet = () => {
    if (!chiTiet) return null;
    const { h, phieu, da, gt, conLai, dots, poCua, giaTriPO, blSap } = chiTiet;
    const dnttCua = laKhach ? [] : dntt.filter(d => poCua.some(p => p.id === d.poId) || d.hopDongId === h.id);
    const phieuSX = [...phieu].sort((a, b) => (b.ngay || '').localeCompare(a.ngay || ''));
    const the = (nhan: string, so: string, mau = 'text-slate-800', phu?: string) => (
      <div className="bg-slate-100 rounded-lg p-3">
        <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
        <div className={`text-base font-black mt-0.5 ${mau}`}>{so}</div>
        {phu && <div className="text-[10px] text-slate-500 mt-0.5">{phu}</div>}
      </div>
    );
    return (
      <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
        <div className="absolute inset-0 bg-slate-900/60" onClick={() => setChiTietId(null)} />
        <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
          <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3 z-10">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-black text-slate-800 tracking-tight">{h.soHD}</h2>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${NHAN_TRANG_THAI_HD[h.trangThai].cls}`}>{NHAN_TRANG_THAI_HD[h.trangThai].chu}</span>
                {!laKhach && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">{h.phamVi === 'nguyen_tac' ? 'Nguyên tắc' : 'Theo dự án'}</span>}
              </div>
              <div className="text-xs text-slate-600 mt-0.5">{h.tenHD || '—'}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {h.doiTacCode} · {h.doiTacTen}{h.maKD && <> · dự án KD <b className="text-amber-700">{h.maKD}</b></>}{h.projectCode && <> · dự án <b className="text-indigo-700">{h.projectCode}</b></>} · ký {h.ngayKy}{h.ngayHetHan && ` · đến ${h.ngayHetHan}`}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              {laKhach && h.projectCode && onMoDuAn && (
                <button onClick={() => onMoDuAn(h.projectCode!)} className="px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer flex items-center gap-1.5"><FolderOpen size={13} /> Dự án</button>
              )}
              {canEdit && (
                <>
                  <button onClick={() => moSua(h)} className="px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer flex items-center gap-1.5"><Pencil size={13} /> Sửa</button>
                  {h.trangThai === 'hieu_luc' && (
                    <button onClick={() => doiTrangThai(h, 'thanh_ly')} className="px-3 py-2 rounded-lg border border-indigo-200 text-[11px] font-black uppercase text-indigo-700 hover:bg-indigo-100 cursor-pointer">Thanh lý</button>
                  )}
                  {h.trangThai === 'nhap' && (
                    <button onClick={() => doiTrangThai(h, 'hieu_luc')} className="px-3 py-2 rounded-lg bg-emerald-600 text-[11px] font-black uppercase text-white hover:bg-emerald-700 cursor-pointer">Hiệu lực</button>
                  )}
                  {(h.trangThai === 'nhap' || h.trangThai === 'huy') && (
                    <button onClick={() => xoa(h)} className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer" title="Xoá"><Trash2 size={15} /></button>
                  )}
                </>
              )}
              <button onClick={() => setChiTietId(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {the('Giá trị hiện hành', tien(gt), 'text-slate-800', (h.phuLuc || []).length ? `gốc ${tien(h.giaTri)} · ${(h.phuLuc || []).length} phụ lục` : `trước thuế ${tien(h.giaTriTruocThue)} · VAT ${h.vat}%`)}
              {the(laKhach ? 'Đã thu' : 'Đã chi', tien(da), laKhach ? 'text-emerald-700' : 'text-rose-700', `${phieu.length} phiếu ${chuTT} trong sổ thu chi`)}
              {the(laKhach ? 'Còn phải thu' : 'Còn phải trả', tien(conLai), conLai < 0 ? 'text-rose-700' : 'text-indigo-700', conLai < 0 ? `vượt giá trị hợp đồng` : undefined)}
              {laKhach
                ? the('Bảo hành', h.baoHanhThang ? `${h.baoHanhThang} tháng` : '—', 'text-slate-800', h.giuLaiBH ? `giữ lại ${h.giuLaiBH}% = ${tien(Math.round(gt * h.giuLaiBH / 100))}` : undefined)
                : the('Đã đặt hàng (PO)', tien(giaTriPO), giaTriPO > gt ? 'text-rose-700' : 'text-slate-800', `${poCua.length} PO${giaTriPO > gt ? ' · vượt giá trị HĐ' : ''}`)}
            </div>

            {/* Đợt */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><CalendarClock size={13} /> Tiến độ thanh toán theo đợt</div>
              {dots.length === 0 ? <div className="p-3 text-[11px] text-slate-500">Hợp đồng chưa khai báo đợt thanh toán.</div> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[720px]">
                    <thead><tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200">
                      <th className="px-3 py-2">Đợt</th><th className="px-3 py-2">Điều kiện</th><th className="px-3 py-2">Hạn</th>
                      <th className="px-3 py-2 text-right">Phải {chuTT}</th><th className="px-3 py-2 text-right">Đã {chuTT}</th><th className="px-3 py-2 text-right">Còn lại</th><th className="px-3 py-2">Tình trạng</th>
                    </tr></thead>
                    <tbody>
                      {dots.map(d => (
                        <tr key={d.id} className="border-b border-slate-200 last:border-0">
                          <td className="px-3 py-2 font-bold text-slate-800">{d.ten} <span className="text-slate-500 font-normal">· {d.id.startsWith('pl_') ? 'phụ lục' : `${d.tyLe}%`}</span></td>
                          <td className="px-3 py-2 text-slate-600">{d.dieuKien || '—'}</td>
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{d.han || '—'}</td>
                          <td className="px-3 py-2 text-right font-bold whitespace-nowrap">{tien(d.soTien)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700 whitespace-nowrap">{tien(d.daTT)}</td>
                          <td className="px-3 py-2 text-right font-black whitespace-nowrap">{tien(d.conLai)}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {d.conLai <= 0 ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700">Đã đủ</span>
                              : d.quaHan ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">Quá hạn {-soNgayConLai(d.han)} ngày</span>
                              : d.sapDen ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700">Đến hạn sau {soNgayConLai(d.han)} ngày</span>
                              : d.daTT > 0 ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700">Đã {chuTT} một phần</span>
                              : <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-slate-200 text-slate-600">Chưa đến</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Phiếu thu chi */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest">Phiếu {chuTT} trong sổ thu chi</div>
              {phieuSX.length === 0 ? <div className="p-3 text-[11px] text-slate-500">Chưa có phiếu {chuTT} nào gắn hợp đồng này.</div> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[640px]">
                    <tbody>
                      {phieuSX.map(g => (
                        <tr key={g.id} className="border-b border-slate-200 last:border-0">
                          <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{g.ngay}</td>
                          <td className="px-3 py-2 font-black text-slate-700 whitespace-nowrap">{g.soPhieu}</td>
                          <td className="px-3 py-2"><span className="text-[10px] font-black bg-slate-100 px-2 py-0.5 rounded-lg">{maChuan(g.khoanMuc)}</span></td>
                          <td className="px-3 py-2 text-slate-600">{g.dienGiai || timKhoanMuc(g.khoanMuc)?.name}{!g.hopDongId && <span className="text-[10px] text-slate-400"> · gắn tự động theo dự án / đối tác</span>}</td>
                          <td className="px-3 py-2 text-[10px] font-black text-slate-500">{g.taiKhoan}</td>
                          <td className={`px-3 py-2 text-right font-black whitespace-nowrap ${g.loai === 'thu' ? 'text-emerald-700' : 'text-rose-700'}`}>{tien(g.soTien)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {!laKhach && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest">Đơn đặt hàng thuộc hợp đồng</div>
                  {poCua.length === 0 ? <div className="p-3 text-[11px] text-slate-500">Chưa có PO.</div> : poCua.map(p => (
                    <div key={p.id} className="px-3 py-2 border-b border-slate-200 last:border-0 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0"><div className="font-black text-slate-700 truncate">{p.soPO}</div><div className="text-[10px] text-slate-500">{p.projectCode} · {p.status}</div></div>
                      {h.phamVi === 'nguyen_tac' && !(h.poIds || []).includes(p.id) && (
                        <button type="button" onClick={() => setDuyet2(p)} title="Duyệt PO / báo giá 2 bên"
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg whitespace-nowrap cursor-pointer ${daDuyetHaiBen(p) ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {daDuyetHaiBen(p) ? '✓ Duyệt 2 bên' : 'Chờ duyệt 2 bên'}
                        </button>
                      )}
                      <span className="font-bold whitespace-nowrap">{tien(Number(p.tongTien) || 0)}</span>
                    </div>
                  ))}
                </div>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest">Đề nghị thanh toán</div>
                  {dnttCua.length === 0 ? <div className="p-3 text-[11px] text-slate-500">Chưa có ĐNTT.</div> : dnttCua.map(d => (
                    <div key={d.id} className="px-3 py-2 border-b border-slate-200 last:border-0 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0"><div className="font-black text-slate-700 truncate">{d.soPhieu}</div><div className="text-[10px] text-slate-500">{d.soPO} · {d.status === 'paid' ? 'đã chi' : 'đang duyệt'}</div></div>
                      <span className="font-bold whitespace-nowrap">{tien(d.soTien)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest">Phụ lục</div>
                {(h.phuLuc || []).length === 0 ? <div className="p-3 text-[11px] text-slate-500">Không có phụ lục.</div> : (h.phuLuc || []).map(p => (
                  <div key={p.id} className="px-3 py-2 border-b border-slate-200 last:border-0 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0"><div className="font-black text-slate-700">{p.so} <span className="font-normal text-slate-500">· {p.ngay}</span></div><div className="text-[11px] text-slate-600">{p.noiDung}</div></div>
                    <span className={`font-bold whitespace-nowrap ${p.giaTriTang < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{p.giaTriTang >= 0 ? '+' : ''}{tien(p.giaTriTang)}</span>
                  </div>
                ))}
              </div>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest">Bảo lãnh</div>
                {(h.baoLanh || []).length === 0 ? <div className="p-3 text-[11px] text-slate-500">Không có bảo lãnh.</div> : (h.baoLanh || []).map(b => {
                  const n = soNgayConLai(b.hetHan);
                  return (
                    <div key={b.id} className="px-3 py-2 border-b border-slate-200 last:border-0 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0"><div className="font-black text-slate-700">{NHAN_BAO_LANH[b.loai]}</div><div className="text-[11px] text-slate-600">{b.so} · {b.nganHang} · hết hạn {b.hetHan || '—'}</div></div>
                      <div className="text-right"><div className="font-bold whitespace-nowrap">{tien(b.soTien)}</div>
                        {n <= 30 && <div className={`text-[10px] font-black ${n < 0 ? 'text-rose-700' : 'text-amber-700'}`}>{n < 0 ? 'Đã hết hạn' : `Còn ${n} ngày`}</div>}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><Paperclip size={13} /> Tệp hợp đồng</div>
              {(h.tep || []).length === 0 ? <div className="p-3 text-[11px] text-amber-700">Chưa upload bản hợp đồng đã ký.</div> : (h.tep || []).map(t => (
                <button key={t.id} onClick={() => moTep(t)} className="w-full px-3 py-2 border-b border-slate-200 last:border-0 flex items-center gap-3 hover:bg-slate-100 cursor-pointer text-left">
                  <FileText size={16} className={t.type?.startsWith('image/') ? 'text-indigo-600' : 'text-rose-600'} />
                  <span className="text-xs font-bold text-slate-800 flex-1 truncate">{t.ten}</span>
                  <span className="text-[10px] text-slate-500">{NHOM_TEP_HD.find(n => n.k === t.nhom)?.ten}</span>
                </button>
              ))}
            </div>
            {h.ghiChu && <div className="text-[11px] text-slate-600">Ghi chú: {h.ghiChu}</div>}
            {blSap.length > 0 && <div className="text-[11px] text-amber-700">• Có {blSap.length} bảo lãnh hết hạn trong 30 ngày — liên hệ ngân hàng gia hạn.</div>}
          </div>
        </div>
      </div>
    );
  };

  /* ------------------------------ màn chính ------------------------------ */
  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <FileSignature className={laXuong ? 'text-violet-600' : 'text-indigo-600'} size={24} /> {laXuong ? 'Hợp Đồng NCC Gia Công Ngoài' : `Hợp Đồng ${laKhach ? 'Khách Hàng' : 'Nhà Cung Cấp'}`}
            {laXuong && <span className="text-[10px] font-black normal-case tracking-normal px-2 py-0.5 rounded-lg bg-violet-100 text-violet-700">Xưởng quản lý</span>}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {laXuong ? 'Hợp đồng gia công ngoài do xưởng quản lý, tách riêng phòng mua hàng · gắn đơn đặt gia công, ĐNTT (quy trình thanh toán chung) và phiếu chi · theo dõi công nợ từng đợt'
            : laKhach
              ? 'Hợp đồng bán theo dự án · giá trị đồng bộ sang Dự án · tiền đã thu lấy từ phiếu thu, theo dõi từng đợt'
              : 'Hợp đồng mua theo dự án hoặc nguyên tắc · gắn PO, đề nghị thanh toán và phiếu chi · theo dõi công nợ từng đợt'}
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {!laKhach && (
              <button onClick={moThemNguyenTac} className="flex items-center justify-center gap-2 px-4 py-2.5 border border-indigo-600 text-indigo-700 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer">
                <FileText size={16} /> HĐ nguyên tắc
              </button>
            )}
            <button onClick={moThem} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer">
              <Plus size={16} /> Thêm hợp đồng
            </button>
          </div>
        )}
      </div>

      {!laKhach && poChoHD.length > 0 && (
        <div className="bg-white p-4 rounded-lg border border-amber-200 shadow-sm space-y-2">
          <div className="text-[11px] font-black text-amber-800 uppercase tracking-widest flex items-center gap-1.5">
            <AlertTriangle size={14} /> {`${laXuong ? 'Đơn đặt gia công' : 'Đơn đặt hàng NCC'} đã hoàn tất · chờ lập hợp đồng (${poChoHD.length})`}
          </div>
          <p className="text-[11px] text-slate-500">NCC đã xác nhận đơn nhưng chưa thuộc hợp đồng theo dự án hay hợp đồng nguyên tắc nào. Lập hợp đồng để theo dõi công nợ, ĐNTT tự lấy hợp đồng làm hồ sơ.</p>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {poChoHD.map(p => (
              <div key={p.id} className="px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex-1 min-w-0 text-xs">
                  <span className="font-black text-slate-800">{p.soPO}</span>
                  <span className="ml-2 text-[10px] font-black text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-lg">{p.projectCode}</span>
                  <span className="ml-2 text-slate-600">{p.supplierName}</span>
                  <span className="ml-2 font-bold text-slate-800">{tien(Number(p.tongTien) || 0)}</span>
                  <span className="ml-2 text-[10px] text-slate-500">{p.status === 'received' ? (laXuong ? 'Xưởng đã nhận hàng' : 'Kho đã nhận hàng') : 'NCC đã xác nhận'}</span>
                </div>
                {canEdit && (
                  <button onClick={() => lapTuPO(p)} className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                    <FileSignature size={13} /> Lập hợp đồng
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {!laKhach && poCho2Ben.length > 0 && (
        <div className="bg-white p-4 rounded-lg border border-rose-200 shadow-sm space-y-2" data-po-cho-2-ben>
          <div className="text-[11px] font-black text-rose-800 uppercase tracking-widest flex items-center gap-1.5">
            <FileSignature size={14} /> {`PO / báo giá theo hợp đồng nguyên tắc · chờ duyệt 2 bên (${poCho2Ben.length})`}
          </div>
          <p className="text-[11px] text-slate-500">NCC đã có hợp đồng nguyên tắc nên không lập hợp đồng riêng. Đơn chỉ được lập đề nghị thanh toán khi PO hoặc báo giá được bên mua duyệt và NCC xác nhận (có bản ký / đóng dấu).</p>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {poCho2Ben.map(p => (
              <div key={p.id} className="px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex-1 min-w-0 text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-black text-slate-800">{p.soPO}</span>
                  <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-lg">{p.projectCode}</span>
                  <span className="text-slate-600">{p.supplierName}</span>
                  <span className="font-bold text-slate-800">{tien(Number(p.tongTien) || 0)}</span>
                  <span className="text-[10px] text-slate-500">HĐ {hdNguyenTacCuaPO(p, ds)?.soHD}</span>
                  {nhan2Ben(p).map(b => (
                    <span key={b.ten} className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${b.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{b.ok ? '✓' : '○'} {b.ten}</span>
                  ))}
                </div>
                {(canEdit || duyetBenMua) && (
                  <button onClick={() => setDuyet2(p)} className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                    <FileSignature size={13} /> Duyệt 2 bên
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {duyet2 && (
        <DuyetHaiBenModal po={duyet2} hd={hdNguyenTacCuaPO(duyet2, ds)} nguoi={userProfile?.ten_that || user?.displayName || ''}
          duyetBenMua={duyetBenMua} ghiNCC={canEdit} onClose={() => setDuyet2(null)} />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { nhan: 'Đang hiệu lực', so: String(thongKe.soHL), mau: 'text-slate-800' },
          { nhan: 'Giá trị hiện hành', so: tien(thongKe.giaTri), mau: 'text-slate-800' },
          { nhan: laKhach ? 'Đã thu · còn phải thu' : 'Đã chi · còn phải trả', so: tien(thongKe.da), mau: laKhach ? 'text-emerald-700' : 'text-rose-700', phu: `còn ${tien(thongKe.conLai)}` },
          { nhan: 'Đợt quá hạn', so: String(thongKe.quaHan), mau: thongKe.quaHan ? 'text-rose-700' : 'text-slate-800', phu: thongKe.quaHan ? tien(thongKe.tienQuaHan) : 'không có' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-lg font-black mt-1 ${x.mau}`}>{x.so}</div>
            {x.phu && <div className="text-[11px] text-slate-500">{x.phu}</div>}
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder={`Tìm số hợp đồng, ${tenDoiTac.toLowerCase()}, dự án…`} className={`${inputCls} pl-9`} />
        </div>
        <select value={locDuAn} onChange={e => setLocDuAn(e.target.value)} className={`${inputCls} sm:w-52`}>
          <option value="">Tất cả dự án</option>
          {dsDuAnCoHD.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={locTT} onChange={e => setLocTT(e.target.value)} className={`${inputCls} sm:w-44`}>
          <option value="">Mọi trạng thái</option>
          {(Object.keys(NHAN_TRANG_THAI_HD) as TrangThaiHD[]).map(k => <option key={k} value={k}>{NHAN_TRANG_THAI_HD[k].chu}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1050px]">
          <thead className="bg-slate-100">
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <th className="px-4 py-2.5">Số hợp đồng</th>
              <th className="px-4 py-2.5">{tenDoiTac}</th>
              <th className="px-4 py-2.5">Dự án</th>
              <th className="px-4 py-2.5 text-right">Giá trị</th>
              <th className="px-4 py-2.5 text-right">Đã {chuTT}</th>
              <th className="px-4 py-2.5 w-28">Tiến độ</th>
              <th className="px-4 py-2.5">Đợt kế tiếp</th>
              <th className="px-4 py-2.5">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="py-14 text-center text-slate-400"><Loader2 size={18} className="animate-spin inline mr-2" /> Đang tải…</td></tr>
            ) : dsLoc.length === 0 ? (
              <tr><td colSpan={8} className="py-14 text-center">
                <FileSignature size={26} className="mx-auto text-slate-300 mb-2" />
                <div className="text-sm font-black text-slate-700 uppercase">{ds.length ? 'Không tìm thấy' : 'Chưa có hợp đồng nào'}</div>
              </td></tr>
            ) : dsLoc.map(x => {
              const { h, keTiep } = x;
              return (
                <tr key={h.id} onClick={() => setChiTietId(h.id)} className="border-t border-slate-200 hover:bg-slate-100 cursor-pointer align-top">
                  <td className="px-4 py-3">
                    <div className="text-xs font-black text-slate-800">{h.soHD}</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-[240px]">{h.tenHD || '—'}</div>
                    <div className="text-[10px] text-slate-400">Ký {h.ngayKy}{(h.tep || []).length ? ` · ${(h.tep || []).length} tệp` : ' · chưa có tệp'}</div>
                  </td>
                  <td className="px-4 py-3 text-xs"><div className="font-bold text-slate-700">{h.doiTacTen}</div><div className="text-[10px] text-slate-500">{h.doiTacCode}</div></td>
                  <td className="px-4 py-3 text-xs">
                    {h.projectCode ? <span className="font-black text-indigo-700">{h.projectCode}</span>
                      : laKhach ? <span className="text-[10px] font-black bg-amber-100 text-amber-700 px-2 py-0.5 rounded-lg">Chưa triển khai</span>
                      : <span className="text-[10px] font-black bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg">Nguyên tắc</span>}
                    {laKhach && h.maKD && <div className="text-[10px] text-slate-500 mt-0.5">KD {h.maKD}</div>}
                    {!laKhach && (h.soPOs || []).length > 0 && <div className="text-[10px] text-slate-500 mt-0.5">{(h.soPOs || []).join(', ')}</div>}
                  </td>
                  <td className="px-4 py-3 text-xs text-right font-black text-slate-800 whitespace-nowrap">
                    {tien(x.gt)}
                    {(h.phuLuc || []).length > 0 && <div className="text-[10px] font-normal text-slate-500">gồm {(h.phuLuc || []).length} phụ lục</div>}
                    {!laKhach && x.giaTriPO > 0 && <div className={`text-[10px] font-normal ${x.giaTriPO > x.gt ? 'text-rose-600' : 'text-slate-500'}`}>PO {tien(x.giaTriPO)}</div>}
                  </td>
                  <td className={`px-4 py-3 text-xs text-right font-black whitespace-nowrap ${laKhach ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {tien(x.da)}<div className="text-[10px] font-normal text-slate-500">còn {tien(x.conLai)}</div>
                  </td>
                  <td className="px-4 py-3">{thanhTienDo(x.da, x.gt)}</td>
                  <td className="px-4 py-3 text-xs">
                    {keTiep ? (
                      <>
                        <div className="font-bold text-slate-700">{keTiep.ten}</div>
                        <div className={`text-[10px] ${keTiep.quaHan ? 'text-rose-700 font-black' : keTiep.sapDen ? 'text-amber-700 font-black' : 'text-slate-500'}`}>
                          {tien(keTiep.conLai)}{keTiep.han ? ` · hạn ${keTiep.han}` : ''}{keTiep.quaHan ? ' · quá hạn' : ''}
                        </div>
                      </>
                    ) : x.dots.length ? <span className="text-[10px] font-black text-emerald-700 flex items-center gap-1"><CheckCircle2 size={12} /> Đã {chuTT} đủ</span> : <span className="text-[10px] text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${NHAN_TRANG_THAI_HD[h.trangThai].cls}`}>{NHAN_TRANG_THAI_HD[h.trangThai].chu}</span>
                    {(x.hetHanSap || x.blSap.length > 0) && (
                      <div className="text-[10px] text-amber-700 mt-1 flex items-center gap-1"><AlertTriangle size={11} /> {x.hetHanSap ? (soNgayConLai(h.ngayHetHan) < 0 ? 'Quá ngày hết hạn' : 'Sắp hết hạn') : 'Bảo lãnh sắp hết hạn'}</div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {khungChiTiet()}
      {khungForm()}
      {modalLinkDrive}

    </div>
  );
};

export default ContractScreen;
