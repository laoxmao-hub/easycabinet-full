/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * QUẢN LÝ THU CHI — sổ thu chi theo mã DT/CP của báo cáo KQKD.
 *
 * - Mỗi phiếu có tài khoản tiền (TM / TCB / SCB / GNSCB) và một hoặc nhiều dòng phân bổ (dự án + mã + số tiền).
 *   Phiếu nhiều dòng được ghi thành nhiều bản ghi cùng số phiếu để báo cáo cộng thẳng theo dự án và theo mã.
 * - Phiếu chi: đọc ảnh màn hình chuyển khoản, dò dự án / NCC / mã CP từ nội dung chuẩn
 *   "<MÃ DỰ ÁN> - <NCC> - <MÃ CP> <nội dung viết tắt>", người dùng xác nhận rồi mới ghi.
 * - Phiếu thu: nhập tay, vì nội dung khách chuyển không theo quy ước.
 */

import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, Copy, Eye, FileImage, FileText, ImagePlus, Landmark, Layers,
  Loader2, Paperclip, Plus, Receipt, ScanLine, Search, Sparkles, Trash2, Upload, Wand2, X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import {
  KHOAN_MUC, MA_TRUNG_TAM_THEO_PHAN_BO, TAI_KHOAN, TAI_KHOAN_TIEN, TRUNG_TAM, kiemTraPhanBo, laTrungTam, maChuan,
  tenTaiKhoan, tienVN, timKhoanMuc, type LoaiPhieu,
} from '../lib/financeCodes';
import { docAnhChuyenKhoan, nenAnh, TEN_CACH_DOC, type CachDoc } from '../lib/docAnhChuyenKhoan';
import {
  VIET_TAT, gop, nganHangTuChu, phanTichNoiDungCK, soanNoiDungCK, type DuAnCK, type MucTin, type NccCK,
} from '../lib/noiDungChuyenKhoan';
import { useQuyen } from '../lib/phanQuyen';
import { daThanhToan as daTTHopDong, ganGiaoDich, giaTriHienHanh, hopDongChoPhieu, type HopDong } from '../lib/hopDong';
import { nhanDongCuaMa } from '../taiChinh/khoanMucQT';

/** Mã giao dịch vay: giải ngân, trả gốc, trả lãi — chọn khoản vay để theo dõi dư nợ */
const MA_KHOAN_VAY = ['VAY', 'TRAVAY', 'CPLV', 'GNHĐ'];

import { xemTep } from '../lib/xemTep';
interface GiaoDich {
  id: string;
  soPhieu: string;
  ngay: string;
  loai: LoaiPhieu;
  taiKhoan?: string;
  khoanMuc: string;
  projectCode: string;
  projectName: string;
  soTien: number;
  doiTac?: string;
  nccCode?: string;
  chungTu?: string;
  /** Số hoá đơn (file Finance Management: cột Số hóa đơn) */
  soHoaDon?: string;
  /** Phiếu vay / trả gốc / trả lãi: mã khoản vay (configs/khoanVay) */
  khoanVayId?: string;
  dienGiai?: string;
  noiDungCK?: string;
  maGiaoDich?: string;
  hopDongId?: string;
  soHopDong?: string;
  anhId?: string;
  tepDinhKem?: TepDaLuu[];
  phieuGoc?: string;
  dongSo?: number;
  soDong?: number;
  cachNhap?: string;
  nguon?: string;
  createdByName?: string;
  createdAt?: any;
}

interface DongPB { projectCode: string; khoanMuc: string; soTien: number; dienGiai: string }

interface FormPhieu {
  loai: LoaiPhieu;
  ngay: string;
  taiKhoan: string;
  taiKhoanNhan: string;
  tong: number;
  doiTac: string;
  nccCode: string;
  /** Phiếu thu: mã khách hàng (customerProfiles) — đồng bộ với dự án và hợp đồng khách */
  khachCode?: string;
  chungTu: string;
  soHoaDon?: string;
  khoanVayId?: string;
  noiDungCK: string;
  maGiaoDich: string;
  /** '' = tự gắn theo dự án / đối tác · 'khong' = không gắn · còn lại là id hợp đồng */
  hopDongId: string;
  dienGiai: string;
  dong: DongPB[];
  anh: string;          // dataUrl đã nén
  cachNhap: 'thu_cong' | CachDoc;
  tep: TepCT[];         // chứng từ đính kèm (phiếu thu)
  /** Phiếu chi theo đề nghị thanh toán NCC (paymentRequests) — lưu xong ĐNTT tự chuyển "Đã thanh toán" */
  dnttId?: string;
  /** Tiền thuế GTGT nằm trong số tiền phiếu (KQKD lấy số chưa thuế) */
  thueGTGT?: number;
  /** Thuế suất GTGT theo hoá đơn (%) — null: không có hoá đơn GTGT / không chịu thuế */
  thueSuatGTGT?: number | null;
  /** Phiếu nộp thuế: kỳ thuế 'YYYY-Qn' (trống = quý liền trước ngày nộp) */
  kyThue?: string;
}

interface MucAnh {
  id: string;
  ten: string;
  file: File;
  xemTruoc: string;
  trangThai: 'cho' | 'dang_doc' | 'xong' | 'loi' | 'da_luu';
  tienDo: number;
  buoc: string;
  cach?: CachDoc;
  loi?: string;
  f: {
    ngay: string; taiKhoan: string; soTien: number; noiDungCK: string; nguoiNhan: string;
    soTaiKhoanNhan: string; maGiaoDich: string; projectCode: string; nccCode: string; doiTac: string;
    khoanMuc: string; dienGiai: string;
  };
  tin: { projectTin: MucTin; nccTin: MucTin; kmTin: MucTin; kmLyDo: string };
  canhBao: string[];
  soPhieu?: string;
}

/** Chứng từ đính kèm phiếu thu: ảnh báo có, hợp đồng, đề nghị thanh toán, hoá đơn… */
interface TepCT { ten: string; type: string; nhom: string; dataUrl: string; kichThuoc: number }
interface TepDaLuu { id: string; ten: string; type: string; nhom: string }
const NHOM_CT_THU = [
  { k: 'bao_co', ten: 'Báo có / ảnh tiền về' },
  { k: 'hop_dong', ten: 'Hợp đồng / phụ lục' },
  { k: 'de_nghi', ten: 'Đề nghị thanh toán / nghiệm thu' },
  { k: 'hoa_don', ten: 'Hoá đơn' },
  { k: 'khac', ten: 'Khác' },
];
const tenNhomCT = (k: string) => NHOM_CT_THU.find(n => n.k === k)?.ten || 'Khác';
const TEP_TOI_DA = 950 * 1024;
const kb = (n: number) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** Trạng thái đọc ảnh chuyển khoản ngay trong phiếu chi */
interface DocPhieu {
  trangThai: 'rong' | 'dang_doc' | 'xong' | 'loi';
  tienDo: number;
  buoc: string;
  xemTruoc: string;
  cach?: CachDoc;
  tin?: { projectTin: MucTin; nccTin: MucTin; kmTin: MucTin; kmLyDo: string };
  canhBao: string[];
  nguoiNhan: string;
  soTaiKhoanNhan: string;
}
const DOC_RONG: DocPhieu = { trangThai: 'rong', tienDo: 0, buoc: '', xemTruoc: '', canhBao: [], nguoiNhan: '', soTaiKhoanNhan: '' };

const homNay = () => new Date().toISOString().slice(0, 10);
const DONG_RONG = (): DongPB => ({ projectCode: '', khoanMuc: '', soTien: 0, dienGiai: '' });
const FORM_RONG = (loai: LoaiPhieu): FormPhieu => ({
  loai, ngay: homNay(), taiKhoan: loai === 'thu' ? 'TCB' : 'TCB', taiKhoanNhan: '', tong: 0,
  doiTac: '', nccCode: '', chungTu: '', soHoaDon: '', khoanVayId: '', noiDungCK: '', maGiaoDich: '', dienGiai: '',
  dong: [DONG_RONG()], anh: '', cachNhap: 'thu_cong', tep: [], hopDongId: '',
  thueGTGT: 0, thueSuatGTGT: null, kyThue: '',
});

const NHAN_TIN: Record<MucTin, { chu: string; cls: string }> = {
  noi_dung: { chu: 'Khớp nội dung', cls: 'bg-emerald-100 text-emerald-700' },
  suy_luan: { chu: 'Gợi ý', cls: 'bg-amber-100 text-amber-700' },
  khong: { chu: 'Chưa rõ', cls: 'bg-rose-100 text-rose-700' },
};

const FinanceTransactionScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();

  const canEdit = roles.some(r => ['admin', 'mod_x2'].includes(r)) || quyen.toanBo ||
    quyen.vaiTro.some(v => ['accountant', 'accountant_staff', 'ceo'].includes(v));

  const [ds, setDs] = useState<GiaoDich[]>([]);
  const [loading, setLoading] = useState(true);
  const [duAn, setDuAn] = useState<DuAnCK[]>([]);
  const [ncc, setNcc] = useState<NccCK[]>([]);
  /** Khách hàng (Dữ liệu khách hàng) và khách của từng dự án (projectConfigs.customerCode) */
  const [khach, setKhach] = useState<Array<{ code: string; name: string }>>([]);
  const [khachDuAn, setKhachDuAn] = useState<Record<string, string>>({});
  /** Đề nghị thanh toán NCC đã được CEO duyệt / đã lên kế hoạch — chờ kế toán lập phiếu chi */
  const [dsDNTT, setDsDNTT] = useState<any[]>([]);
  useEffect(() => onSnapshot(collection(db, 'paymentRequests'),
    s => setDsDNTT(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => setDsDNTT([])), []);
  /** Tên loại thanh toán của ĐNTT (NCC theo PO, công trường tự mua, thầu phụ / đội theo phiếu giao khoán) */
  const nhanLoaiDNTT = (d: any) => d.loaiTTTP
    ? ({ tam_ung: 'Tạm ứng', dot: 'Thanh toán đợt', quyet_toan: d.nguon === 'thau_phu' && d.loaiTP !== 'cung_ung' ? 'Thanh toán quyết toán' : 'Thanh toán còn lại (sau giao nhận)' } as Record<string, string>)[d.loaiTTTP] || 'Thanh toán'
    : d.loaiTT === 'tam_ung' ? 'Tạm ứng' : d.loaiTT === 'con_lai' ? 'Thanh toán phần còn lại' : 'Thanh toán toàn bộ';
  const nhanNguonDNTT = (d: any) => d.nguon === 'thau_phu' ? (d.loaiTP === 'cung_ung' ? 'Cung ứng' : 'Thầu phụ / đội') : d.nguon === 'cong_truong_mua' ? 'Công trường tự mua' : 'NCC theo PO';
  const dnttChoChi = useMemo(() => dsDNTT.filter(d => d.status === 'ceo_ok' || d.status === 'scheduled')
    .sort((a, b) => String(a.ngayKeHoach || '9').localeCompare(String(b.ngayKeHoach || '9'))), [dsDNTT]);

  const [tim, setTim] = useState('');
  const [locDuAn, setLocDuAn] = useState('');
  const [locLoai, setLocLoai] = useState('');
  const [locTK, setLocTK] = useState('');
  const [locMa, setLocMa] = useState('');
  const [locThang, setLocThang] = useState('');
  const [cheDo, setCheDo] = useState<'so' | 'du_an'>('so');
  const [soDongHien, setSoDongHien] = useState(200);

  const [form, setForm] = useState<FormPhieu | null>(null);
  const [mucDangMoForm, setMucDangMoForm] = useState<string | null>(null);
  const [dangLuu, setDangLuu] = useState(false);

  const [moDocAnh, setMoDocAnh] = useState(false);
  const [docPhieu, setDocPhieu] = useState<DocPhieu>(DOC_RONG);
  const [keoThaPhieu, setKeoThaPhieu] = useState(false);
  const anhCKRef = useRef<HTMLInputElement>(null);
  const [dsAnh, setDsAnh] = useState<MucAnh[]>([]);
  const [keoTha, setKeoTha] = useState(false);
  const chonFileRef = useRef<HTMLInputElement>(null);
  const anhPhieuRef = useRef<HTMLInputElement>(null);

  const [moSoan, setMoSoan] = useState(false);
  const [ghiChuCK, setGhiChuCK] = useState('TT TH');
  /** Xem ảnh / tệp chứng từ: cửa sổ xem chung (xem + tải về) */
  const setXemAnh = (x: { src: string; ten: string } | null) => { if (x?.src) xemTep({ ten: x.ten, url: x.src, type: 'image/jpeg' }); };
  const setTepXem = (x: { ten: string; url: string; type: string } | null) => { if (x) xemTep({ ten: x.ten, url: x.url, type: x.type }); };
  const [dsTepPhieu, setDsTepPhieu] = useState<{ soPhieu: string; ds: TepDaLuu[] } | null>(null);
  const [keoThaThu, setKeoThaThu] = useState(false);
  const tepThuRef = useRef<HTMLInputElement>(null);

  /* ------------------------------ tải dữ liệu ------------------------------ */
  useEffect(() => {
    const q = query(collection(db, 'financeTransactions'), orderBy('ngay', 'desc'));
    const unsub = onSnapshot(
      q,
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải thu chi:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [snapDA, snapNCC, snapKH] = await Promise.all([
          getDocs(collection(db, 'projectConfigs')),
          getDocs(collection(db, 'suppliers')),
          getDocs(collection(db, 'customerProfiles')).catch(() => null),
        ]);
        setKhachDuAn(Object.fromEntries(snapDA.docs.map(d => d.data() as any).filter(d => d.projectCode && d.customerCode).map(d => [d.projectCode, d.customerCode])));
        if (snapKH) setKhach(snapKH.docs.map(d => d.data() as any).filter(d => d.customerCode && d.status !== 'inactive')
          .map(d => ({ code: d.customerCode, name: d.name || d.customerCode })).sort((a, b) => a.code.localeCompare(b.code)));
        setDuAn(snapDA.docs.map(d => d.data() as any).filter(d => d.projectCode)
          .map(d => ({ code: d.projectCode, name: d.projectName || '', vietTat: d.tenVietTat || '' }))
          .sort((a, b) => a.code.localeCompare(b.code)));
        setNcc(snapNCC.docs.map(d => d.data() as any).filter(d => d.supplierCode)
          .map(d => ({ code: d.supplierCode, name: d.name || d.supplierName || d.supplierCode, vietTat: d.tenVietTat || '', soTaiKhoan: d.soTaiKhoan || '' }))
          .sort((a, b) => a.code.localeCompare(b.code)));
      } catch (err) {
        console.error('Lỗi tải danh mục:', err);
      }
    })();
  }, []);

  /** Mã CP hay dùng nhất theo NCC — giúp đoán mã khi nội dung CK không ghi */
  const maQuenNcc = useMemo(() => {
    const dem: Record<string, Record<string, number>> = {};
    ds.forEach(d => {
      if (d.loai !== 'chi' || !d.nccCode) return;
      const c = maChuan(d.khoanMuc);
      (dem[d.nccCode] ||= {})[c] = ((dem[d.nccCode] ||= {})[c] || 0) + 1;
    });
    const kq: Record<string, string> = {};
    Object.entries(dem).forEach(([k, m]) => { kq[k] = Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; });
    return kq;
  }, [ds]);

  const nguCanh = useMemo(() => ({ duAn, ncc, maQuenNcc }), [duAn, ncc, maQuenNcc]);

  /* Hợp đồng khách hàng / NCC: phiếu thu chi gắn vào hợp đồng để theo dõi công nợ từng đợt */
  const [hopDongs, setHopDongs] = useState<HopDong[]>([]);
  useEffect(() => onSnapshot(collection(db, 'contracts'), s => setHopDongs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as HopDong[]), () => {}), []);
  const theoHopDong = useMemo(() => ganGiaoDich(hopDongs, ds as any), [hopDongs, ds]);
  /** Khoản vay (Quản lý tài chính → Khoản vay) cho phiếu VAY / TRAVAY / CPLV */
  const [dsVay, setDsVay] = useState<Array<{ id: string; benChoVay: string; soHD: string }>>([]);
  useEffect(() => onSnapshot(doc(db, 'configs', 'khoanVay'), s => setDsVay(((s.exists() ? (s.data() as any).ds : null) || []) as any[]), () => {}), []);
  /** Lần thanh toán của phiếu trong hợp đồng (tự đếm theo ngày, như cột "Lần TT" của file Excel) */
  const lanTTCua = useMemo(() => {
    const m = new Map<string, { lan: number; hd: string }>();
    theoHopDong.forEach((dsGD, hdId) => {
      const hd = hopDongs.find(h => h.id === hdId);
      const dung = (dsGD as any[]).filter(g => (hd?.loai === 'khach' ? g.loai === 'thu' : g.loai === 'chi'))
        .sort((a, b) => (a.ngay || '').localeCompare(b.ngay || ''));
      const phieu: string[] = [];
      dung.forEach(g => { const k = g.phieuGoc || g.soPhieu || g.id; if (!phieu.includes(k)) phieu.push(k); m.set(g.id, { lan: phieu.indexOf(k) + 1, hd: hd?.soHD || '' }); });
    });
    return m;
  }, [theoHopDong, hopDongs]);
  /** Hợp đồng gắn cho một dòng phân bổ của phiếu */
  const hopDongCuaDong = (f: FormPhieu, d: DongPB): HopDong | null => {
    if (f.hopDongId === 'khong') return null;
    if (f.hopDongId) return hopDongs.find(h => h.id === f.hopDongId) || null;
    return hopDongChoPhieu(hopDongs, { loai: f.loai, projectCode: d.projectCode, nccCode: f.nccCode, ngay: f.ngay, khoanMuc: d.khoanMuc });
  };

  const tenDuAn = useCallback((code: string) =>
    TRUNG_TAM.find(t => t.code === code)?.name || duAn.find(p => p.code === code)?.name || '', [duAn]);

  /* ------------------------------ số liệu ------------------------------ */
  const dsLoc = useMemo(() => {
    const tu = gop(tim);
    return ds.filter(d =>
      (!locDuAn || d.projectCode === locDuAn) &&
      (!locLoai || d.loai === locLoai) &&
      (!locTK || (d.taiKhoan || '') === locTK) &&
      (!locMa || maChuan(d.khoanMuc) === locMa) &&
      (!locThang || (d.ngay || '').startsWith(locThang)) &&
      (!tu || gop(`${d.soPhieu} ${d.doiTac} ${d.dienGiai} ${d.khoanMuc} ${d.noiDungCK} ${d.projectCode}`).includes(tu))
    );
  }, [ds, tim, locDuAn, locLoai, locTK, locMa, locThang]);

  const tongLoc = useMemo(() => ({
    thu: dsLoc.filter(d => d.loai === 'thu').reduce((a, b) => a + (b.soTien || 0), 0),
    chi: dsLoc.filter(d => d.loai === 'chi').reduce((a, b) => a + (b.soTien || 0), 0),
  }), [dsLoc]);

  const theoTK = useMemo(() => TAI_KHOAN_TIEN.map(t => {
    const cua = ds.filter(d => (d.taiKhoan || '') === t.code);
    const thu = cua.filter(d => d.loai === 'thu').reduce((a, b) => a + (b.soTien || 0), 0);
    const chi = cua.filter(d => d.loai === 'chi').reduce((a, b) => a + (b.soTien || 0), 0);
    return { ...t, thu, chi, so: cua.length };
  }), [ds]);
  const chuaGanTK = ds.filter(d => !d.taiKhoan).length;

  const theoDuAn = useMemo(() => {
    const m = new Map<string, { code: string; name: string; thu: number; chi: number; ma: Map<string, number>; ds: GiaoDich[] }>();
    dsLoc.forEach(d => {
      const ma = d.projectCode || '(chưa gán)';
      if (!m.has(ma)) m.set(ma, { code: ma, name: d.projectName || tenDuAn(ma), thu: 0, chi: 0, ma: new Map(), ds: [] });
      const g = m.get(ma)!;
      g.ds.push(d);
      if (d.loai === 'thu') g.thu += d.soTien || 0; else g.chi += d.soTien || 0;
      const c = maChuan(d.khoanMuc);
      g.ma.set(c, (g.ma.get(c) || 0) + (d.soTien || 0));
    });
    return Array.from(m.values()).sort((a, b) => {
      const ta = laTrungTam(a.code) ? 1 : 0, tb = laTrungTam(b.code) ? 1 : 0;
      return ta - tb || a.code.localeCompare(b.code);
    });
  }, [dsLoc, tenDuAn]);

  /* ------------------------------ ghi phiếu ------------------------------ */
  const soPhieuMoi = (loai: LoaiPhieu, ngay: string, them = 0) => {
    const tien = `${loai === 'thu' ? 'PT' : 'PC'}-${ngay.slice(2, 4)}${ngay.slice(5, 7)}-`;
    const da = new Set(ds.filter(d => d.soPhieu?.startsWith(tien)).map(d => d.soPhieu));
    let n = da.size + 1 + them;
    while (da.has(`${tien}${String(n).padStart(3, '0')}`)) n++;
    return `${tien}${String(n).padStart(3, '0')}`;
  };

  /** Lỗi chặn ghi của một phiếu; rỗng là hợp lệ */
  const loiPhieu = (f: FormPhieu): string[] => {
    const loi: string[] = [];
    if (!f.ngay) loi.push('Chưa có ngày');
    if (!f.taiKhoan) loi.push('Chưa chọn tài khoản tiền');
    if (!f.tong || f.tong <= 0) loi.push('Số tiền phải lớn hơn 0');
    const tongDong = f.dong.length === 1 ? f.tong : f.dong.reduce((a, b) => a + (b.soTien || 0), 0);
    if (f.dong.length > 1 && tongDong !== f.tong) loi.push(`Tổng phân bổ ${tienVN(tongDong)} đ chưa bằng số tiền phiếu ${tienVN(f.tong)} đ`);
    f.dong.forEach((d, i) => {
      const km = timKhoanMuc(d.khoanMuc);
      if (km && km.loai !== f.loai) loi.push(`Dòng ${i + 1}: ${km.code} là mã ${km.loai === 'thu' ? 'thu' : 'chi'}`);
      const e = kiemTraPhanBo(d.khoanMuc, d.projectCode);
      if (e) loi.push(`Dòng ${i + 1}: ${e}`);
      if (km?.code === 'CKNB' && (!f.taiKhoanNhan || f.taiKhoanNhan === f.taiKhoan)) loi.push('Chuyển nội bộ cần tài khoản nhận khác tài khoản chi');
      if (km && f.taiKhoan === 'BT' && !km.butToan) loi.push(`Dòng ${i + 1}: ${km.code} là khoản chi tiền thật, không ghi bằng bút toán BT`);
    });
    if ((f.thueGTGT || 0) < 0 || (f.thueGTGT || 0) >= f.tong && f.tong > 0) loi.push('Tiền thuế GTGT phải nhỏ hơn số tiền phiếu');
    return loi;
  };

  const ghiPhieu = async (f: FormPhieu, them = 0): Promise<string> => {
    const soPhieu = soPhieuMoi(f.loai, f.ngay, them);
    let anhId = '';
    if (f.anh) {
      const r = await addDoc(collection(db, 'financeFiles'), {
        dataUrl: f.anh, soPhieu, ten: `${soPhieu}.jpg`, createdAt: serverTimestamp(),
      });
      anhId = r.id;
    }
    const tepDinhKem: TepDaLuu[] = [];
    for (const t of f.tep || []) {
      const r = await addDoc(collection(db, 'financeFiles'), {
        dataUrl: t.dataUrl, soPhieu, ten: t.ten, type: t.type, nhom: t.nhom, createdAt: serverTimestamp(),
      });
      tepDinhKem.push({ id: r.id, ten: t.ten, type: t.type, nhom: t.nhom });
    }
    const nguoi = userProfile?.ten_that || user?.displayName || '';
    const dong = f.dong.length === 1 ? [{ ...f.dong[0], soTien: f.tong }] : f.dong;
    const chung = {
      soPhieu, ngay: f.ngay, loai: f.loai, taiKhoan: f.taiKhoan,
      doiTac: f.doiTac.trim(), nccCode: f.nccCode, chungTu: f.chungTu.trim(),
      ...(f.soHoaDon?.trim() ? { soHoaDon: f.soHoaDon.trim() } : {}),
      ...(f.loai === 'thu' && f.khachCode ? { khachCode: f.khachCode } : {}),
      noiDungCK: f.noiDungCK.trim(), maGiaoDich: f.maGiaoDich.trim(),
      cachNhap: f.cachNhap, tongPhieu: f.tong,
      ...(f.thueSuatGTGT !== null && f.thueSuatGTGT !== undefined ? { thueSuatGTGT: f.thueSuatGTGT } : {}),
      ...(anhId ? { anhId } : {}),
      ...(tepDinhKem.length ? { tepDinhKem } : {}),
      ...(f.dnttId ? { dnttId: f.dnttId, nguon: dsDNTT.find(x => x.id === f.dnttId)?.soPhieu || '' } : {}),
      createdAt: serverTimestamp(), createdByName: nguoi,
    };
    for (let i = 0; i < dong.length; i++) {
      const d = dong[i];
      const km = timKhoanMuc(d.khoanMuc)!;
      await addDoc(collection(db, 'financeTransactions'), {
        ...chung,
        khoanMuc: km.code,
        ...(f.khoanVayId && MA_KHOAN_VAY.includes(km.code) ? { khoanVayId: f.khoanVayId } : {}),
        projectCode: d.projectCode, projectName: tenDuAn(d.projectCode),
        ...((() => { const hd = hopDongCuaDong(f, d); return hd ? { hopDongId: hd.id, soHopDong: hd.soHD } : {}; })()),
        soTien: d.soTien,
        // Thuế GTGT chia theo tỷ lệ số tiền từng dòng (dòng cuối nhận phần lẻ)
        ...((() => {
          const t = Number(f.thueGTGT) || 0;
          if (!t || !f.tong) return {};
          const truoc = dong.slice(0, i).reduce((a, x) => a + Math.round(t * (x.soTien || 0) / f.tong), 0);
          return { thueGTGT: i === dong.length - 1 ? t - truoc : Math.round(t * (d.soTien || 0) / f.tong) };
        })()),
        ...(km.nopThue && f.kyThue ? { kyThue: f.kyThue } : {}),
        dienGiai: (d.dienGiai || f.dienGiai).trim(),
        ...(dong.length > 1 ? { phieuGoc: soPhieu, dongSo: i + 1, soDong: dong.length } : {}),
      });
      // Chuyển nội bộ: ghi luôn vế nhận tiền ở tài khoản kia
      if (km.code === 'CKNB') {
        await addDoc(collection(db, 'financeTransactions'), {
          ...chung, soPhieu: `${soPhieu}-N`, loai: 'thu', taiKhoan: f.taiKhoanNhan,
          khoanMuc: 'NKNB', projectCode: 'CTY', projectName: tenDuAn('CTY'), soTien: d.soTien,
          dienGiai: `Nhận từ ${tenTaiKhoan(f.taiKhoan)} · ${(d.dienGiai || f.dienGiai).trim()}`.trim(),
          phieuGoc: soPhieu,
        });
      }
    }
    // Phiếu chi theo ĐNTT: cập nhật đề nghị thanh toán sang "Đã thanh toán" — không xác nhận tay ở màn Thanh toán
    if (f.loai === 'chi' && f.dnttId) {
      await updateDoc(doc(db, 'paymentRequests', f.dnttId), {
        status: 'paid', ngayThanhToan: new Date(f.ngay).toLocaleDateString('vi-VN'), ketToanBoi: nguoi,
        khoanMuc: dong[0]?.khoanMuc || '', daHachToan: true, phieuChi: soPhieu, taiKhoanChi: f.taiKhoan,
      }).catch(e => console.error('Không cập nhật được ĐNTT:', e));
    }
    return soPhieu;
  };

  /** Chọn ĐNTT: điền sẵn số tiền, NCC, dự án, PO, hợp đồng, nội dung chuyển khoản */
  const chonDNTT = (id: string) => setForm(x => {
    if (!x) return x;
    const d = dsDNTT.find(y => y.id === id);
    if (!d) return { ...x, dnttId: '' };
    const km = x.dong[0]?.khoanMuc || 'CPNVLNC';
    const nhan = nhanLoaiDNTT(d);
    return {
      ...x, dnttId: id, tong: Number(d.soTien) || 0, nccCode: d.supplierCode || '', doiTac: d.supplierName || '',
      ...(d.hopDongId ? { hopDongId: d.hopDongId } : {}),
      chungTu: d.soPO || '', hopDongId: d.hopDongId || '',
      dienGiai: `${nhan} theo ${d.soPO} · ${d.soPhieu}`,
      // ĐNTT đã soạn sẵn nội dung CK chuẩn (thầu phụ / tự mua lập ở Scope thi công) thì dùng luôn
      noiDungCK: d.hinhThuc === 'Tiền mặt' ? '' : d.noiDungCK || soanNoiDungCK({
        projectCode: d.projectCode, ncc: d.supplierCode ? { code: d.supplierCode, name: d.supplierName || '' } : null,
        doiTac: d.supplierName, khoanMuc: km, ghiChu: `${d.loaiTT === 'tam_ung' ? 'TU' : d.loaiTT === 'con_lai' ? (d.nguon === 'thau_phu' && d.loaiTP !== 'cung_ung' ? 'TT QT' : 'TT CL') : d.loaiTT === 'dot' ? 'TT DOT' : 'TT'} ${d.soPO || ''}`,
      }),
      dong: [{ projectCode: d.projectCode || '', khoanMuc: km, soTien: Number(d.soTien) || 0, dienGiai: '' }],
    };
  });

  const luuForm = async () => {
    if (!form) return;
    const loi = loiPhieu(form);
    if (loi.length) return showError(loi.join('\n'), 'Phiếu chưa hợp lệ');
    setDangLuu(true);
    try {
      const so = await ghiPhieu(form);
      showSuccess(`Đã ghi ${so} · ${tienVN(form.tong)} đ.`);
      if (mucDangMoForm) setDsAnh(a => a.map(m => m.id === mucDangMoForm ? { ...m, trangThai: 'da_luu', soPhieu: so } : m));
      setForm(null);
      setMucDangMoForm(null);
      setDocPhieu(DOC_RONG);
    } catch (err) {
      console.error('Lỗi lưu phiếu:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const xoa = (d: GiaoDich) => {
    const cung = d.phieuGoc ? ds.filter(x => x.phieuGoc === d.phieuGoc || x.soPhieu === d.phieuGoc) : [d];
    showConfirm({
      title: 'Xoá phiếu',
      message: cung.length > 1
        ? `Phiếu ${d.phieuGoc} có ${cung.length} dòng phân bổ / vế nội bộ. Xoá toàn bộ ${tienVN(cung.reduce((a, b) => a + b.soTien, 0))} đ?`
        : `Xoá ${d.soPhieu} · ${tienVN(d.soTien)} đ? Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          for (const x of cung) await deleteDoc(doc(db, 'financeTransactions', x.id));
          const anh = [...new Set([...cung.map(x => x.anhId), ...cung.flatMap(x => (x.tepDinhKem || []).map(t => t.id))].filter(Boolean))] as string[];
          for (const a of anh) await deleteDoc(doc(db, 'financeFiles', a)).catch(() => {});
          // Xoá phiếu chi theo ĐNTT: đưa ĐNTT về lại "chờ chi"
          for (const id of [...new Set(cung.map(x => (x as any).dnttId).filter(Boolean))] as string[]) {
            const p = dsDNTT.find(y => y.id === id);
            await updateDoc(doc(db, 'paymentRequests', id), { status: p?.ngayKeHoach ? 'scheduled' : 'ceo_ok', daHachToan: false, phieuChi: '' }).catch(() => {});
          }
          showSuccess(`Đã xoá ${d.phieuGoc || d.soPhieu}.`);
        } catch (err) {
          console.error('Lỗi xoá:', err);
          showError('Không xoá được.');
        }
      },
    });
  };

  const moAnhChungTu = async (id: string, ten: string) => {
    try {
      const s = await getDoc(doc(db, 'financeFiles', id));
      const url = (s.data() as any)?.dataUrl;
      if (url) setXemAnh({ src: url, ten }); else showError('Không tìm thấy ảnh chứng từ.');
    } catch {
      showError('Không mở được ảnh chứng từ.');
    }
  };

  /* ------------------------------ đọc ảnh ------------------------------ */
  const timTrung = (f: MucAnh['f']) => ds.find(d =>
    d.loai === 'chi' && (
      (f.maGiaoDich && d.maGiaoDich === f.maGiaoDich) ||
      (f.soTien && d.soTien === f.soTien && d.ngay === f.ngay && f.noiDungCK && gop(d.noiDungCK || '') === gop(f.noiDungCK))
    ));

  const apPhanTich = (m: MucAnh, f: MucAnh['f']): MucAnh => {
    const kq = phanTichNoiDungCK(f.noiDungCK, nguCanh, { nguoiNhan: f.nguoiNhan, soTaiKhoanNhan: f.soTaiKhoanNhan });
    return {
      ...m,
      f: { ...f, projectCode: kq.projectCode, nccCode: kq.nccCode, doiTac: kq.doiTac, khoanMuc: kq.khoanMuc, dienGiai: kq.dienGiai },
      tin: { projectTin: kq.projectTin, nccTin: kq.nccTin, kmTin: kq.kmTin, kmLyDo: kq.kmLyDo },
      canhBao: kq.canhBao,
    };
  };

  const themAnh = (files: FileList | File[] | null) => {
    const anh = Array.from(files || []).filter(f => f.type.startsWith('image/'));
    if (!anh.length) return;
    setDsAnh(a => [...a, ...anh.map((file, i) => ({
      id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      ten: file.name || `anh-${i + 1}.png`, file, xemTruoc: URL.createObjectURL(file),
      trangThai: 'cho' as const, tienDo: 0, buoc: '',
      f: { ngay: homNay(), taiKhoan: 'TCB', soTien: 0, noiDungCK: '', nguoiNhan: '', soTaiKhoanNhan: '', maGiaoDich: '', projectCode: '', nccCode: '', doiTac: '', khoanMuc: '', dienGiai: '' },
      tin: { projectTin: 'khong' as MucTin, nccTin: 'khong' as MucTin, kmTin: 'khong' as MucTin, kmLyDo: '' },
      canhBao: [],
    }))]);
  };

  // Đọc lần lượt các ảnh đang chờ
  const dangDocRef = useRef(false);
  useEffect(() => {
    if (dangDocRef.current) return;
    const m = dsAnh.find(x => x.trangThai === 'cho');
    if (!m) return;
    dangDocRef.current = true;
    setDsAnh(a => a.map(x => x.id === m.id ? { ...x, trangThai: 'dang_doc', buoc: 'Đang đọc ảnh…' } : x));
    (async () => {
      try {
        const { duLieu, cach } = await docAnhChuyenKhoan(m.file, (p, buoc) =>
          setDsAnh(a => a.map(x => x.id === m.id ? { ...x, tienDo: p, buoc: buoc.includes('load') ? 'Tải bộ chữ tiếng Việt…' : 'Nhận dạng chữ…' } : x)));
        const tk = nganHangTuChu(duLieu.nganHangChuyen || '') || 'TCB';
        const f: MucAnh['f'] = {
          ...m.f,
          ngay: duLieu.ngay || homNay(), taiKhoan: tk, soTien: duLieu.soTien || 0,
          noiDungCK: duLieu.noiDung || '', nguoiNhan: duLieu.nguoiNhan || '',
          soTaiKhoanNhan: duLieu.soTaiKhoanNhan || '', maGiaoDich: duLieu.maGiaoDich || '',
        };
        setDsAnh(a => a.map(x => x.id === m.id ? { ...apPhanTich(x, f), trangThai: 'xong', cach, tienDo: 1 } : x));
      } catch (err) {
        console.error('Lỗi đọc ảnh:', err);
        setDsAnh(a => a.map(x => x.id === m.id ? {
          ...x, trangThai: 'loi',
          loi: 'Không đọc được ảnh tự động. Gõ hoặc dán nội dung chuyển khoản bên dưới, hệ thống vẫn dò dự án / NCC / mã CP.',
        } : x));
      } finally {
        dangDocRef.current = false;
        setDsAnh(a => [...a]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dsAnh]);

  // Dán ảnh (Ctrl+V) khi đang mở khung đọc ảnh
  useEffect(() => {
    if (!moDocAnh) return;
    const dan = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) { e.preventDefault(); themAnh(files); }
    };
    window.addEventListener('paste', dan);
    return () => window.removeEventListener('paste', dan);
  }, [moDocAnh]);

  const suaMuc = (id: string, sua: Partial<MucAnh['f']>, phanTichLai = false) =>
    setDsAnh(a => a.map(m => {
      if (m.id !== id) return m;
      const f = { ...m.f, ...sua };
      if (phanTichLai) return apPhanTich({ ...m, trangThai: m.trangThai === 'loi' ? 'xong' : m.trangThai }, f);
      const tin = { ...m.tin };
      if ('projectCode' in sua) tin.projectTin = 'noi_dung';
      if ('khoanMuc' in sua) { tin.kmTin = 'noi_dung'; tin.kmLyDo = 'chọn tay'; }
      if ('nccCode' in sua) tin.nccTin = 'noi_dung';
      return { ...m, f, tin };
    }));

  const formTuMuc = async (m: MucAnh): Promise<FormPhieu> => {
    const anh = await nenAnh(m.file, 1200, 0.72).catch(() => null);
    return {
      ...FORM_RONG('chi'),
      ngay: m.f.ngay, taiKhoan: m.f.taiKhoan, tong: m.f.soTien,
      doiTac: m.f.doiTac, nccCode: m.f.nccCode, noiDungCK: m.f.noiDungCK, maGiaoDich: m.f.maGiaoDich,
      dienGiai: m.f.dienGiai,
      dong: [{ projectCode: m.f.projectCode, khoanMuc: m.f.khoanMuc, soTien: m.f.soTien, dienGiai: '' }],
      anh: anh?.dataUrl || '', cachNhap: m.cach || 'ocr',
    };
  };

  const ghiMuc = async (m: MucAnh, them = 0) => {
    const f = await formTuMuc(m);
    const loi = loiPhieu(f);
    if (loi.length) throw new Error(loi.join('\n'));
    const so = await ghiPhieu(f, them);
    setDsAnh(a => a.map(x => x.id === m.id ? { ...x, trangThai: 'da_luu', soPhieu: so } : x));
    return so;
  };

  const ghiMot = async (m: MucAnh) => {
    try {
      const so = await ghiMuc(m);
      showSuccess(`Đã ghi ${so} · ${tienVN(m.f.soTien)} đ.`);
    } catch (e) {
      showError(e instanceof Error ? e.message : 'Không lưu được.', 'Phiếu chưa hợp lệ');
    }
  };

  const mucHopLe = (m: MucAnh) => m.trangThai === 'xong' && !!m.f.soTien && !!m.f.khoanMuc && !kiemTraPhanBo(m.f.khoanMuc, m.f.projectCode) && !timTrung(m.f);

  const ghiTatCa = async () => {
    const hl = dsAnh.filter(mucHopLe);
    let ok = 0;
    for (let i = 0; i < hl.length; i++) {
      try { await ghiMuc(hl[i], i); ok++; } catch { /* bỏ qua dòng lỗi */ }
    }
    if (ok) showSuccess(`Đã ghi ${ok} phiếu chi.`);
  };

  const moFormTuMuc = async (m: MucAnh) => {
    setForm(await formTuMuc(m));
    setMucDangMoForm(m.id);
    setDocPhieu({
      ...DOC_RONG, trangThai: m.trangThai === 'loi' ? 'loi' : 'xong', xemTruoc: m.xemTruoc, cach: m.cach,
      tin: m.tin, canhBao: m.canhBao, nguoiNhan: m.f.nguoiNhan, soTaiKhoanNhan: m.f.soTaiKhoanNhan,
    });
  };

  /* ------------------------------ giao diện chung ------------------------------ */
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
  const nutPhu = 'flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-black uppercase tracking-tight cursor-pointer border transition-colors shrink-0';

  const chonDuAn = (value: string, onChange: (v: string) => void, cls = inputCls, uuTien?: { nhan: string; ma: string[] }) => {
    const dau = uuTien?.ma.length ? duAn.filter(p => uuTien.ma.includes(p.code)) : [];
    return (
      <select value={value} onChange={e => onChange(e.target.value)} className={cls}>
        <option value="">-- Dự án / trung tâm --</option>
        {dau.length > 0 && (
          <optgroup label={uuTien!.nhan}>
            {dau.map(p => <option key={`u_${p.code}`} value={p.code}>{p.code} — {p.name}</option>)}
          </optgroup>
        )}
        <optgroup label="Trung tâm chi phí">
          {TRUNG_TAM.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
        </optgroup>
        <optgroup label={dau.length ? 'Dự án khác' : 'Dự án'}>
          {duAn.filter(p => !dau.includes(p)).map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
        </optgroup>
      </select>
    );
  };

  /* ── Đồng bộ khách hàng / NCC — dự án — hợp đồng trên phiếu thu chi ── */
  /** Khách của dự án: projectConfigs.customerCode, không có thì lấy theo hợp đồng khách của dự án */
  const khachCuaDuAn = (code: string): { code: string; name: string } | null => {
    if (!code) return null;
    const hd = hopDongs.find(h => h.loai === 'khach' && h.projectCode === code && h.trangThai !== 'huy');
    const kc = khachDuAn[code] || hd?.doiTacCode || '';
    if (!kc) return null;
    return khach.find(k => k.code === kc) || { code: kc, name: hd?.doiTacTen || kc };
  };
  /** Dự án của khách hàng (theo dự án hoặc hợp đồng khách) */
  const duAnCuaKhach = (kc: string) => !kc ? [] : duAn.map(p => p.code).filter(c => khachDuAn[c] === kc
    || hopDongs.some(h => h.loai === 'khach' && h.doiTacCode === kc && h.projectCode === c && h.trangThai !== 'huy'));
  /** Dự án NCC có hợp đồng theo dự án */
  const duAnCuaNcc = (nc: string) => !nc ? [] : [...new Set(hopDongs.filter(h => h.loai === 'ncc' && h.doiTacCode === nc && h.projectCode && h.trangThai !== 'huy').map(h => h.projectCode!))];

  const chonMa = (loai: LoaiPhieu | '', value: string, onChange: (v: string) => void, cls = inputCls) => {
    const dsMa = KHOAN_MUC.filter(k => !loai || k.loai === loai);
    return (
      <select value={maChuan(value)} onChange={e => onChange(e.target.value)} className={cls}>
        <option value="">-- Mã DT/CP --</option>
        {[...new Set(dsMa.map(k => k.nhom))].map(nhom => (
          <optgroup key={nhom} label={nhom}>
            {dsMa.filter(k => k.nhom === nhom).map(k => <option key={k.code} value={k.code}>{k.code} — {k.name}{k.dong ? ` · dòng ${k.dong}` : ''}{k.butToan ? ' · bút toán' : ''}</option>)}
          </optgroup>
        ))}
      </select>
    );
  };

  /** Khi chọn mã có quy tắc phân bổ cố định thì tự gán trung tâm chi phí */
  const ganMa = (d: DongPB, code: string): DongPB => {
    const km = timKhoanMuc(code);
    let projectCode = d.projectCode;
    if (km) {
      const tt = MA_TRUNG_TAM_THEO_PHAN_BO[km.phanBo];
      if (tt) projectCode = tt;
      else if (!projectCode && km.ttMacDinh) projectCode = km.ttMacDinh;
      else if (km.phanBo === 'du_an' && laTrungTam(projectCode) && !(km.choPhepXuong && projectCode === 'XUONG')) projectCode = '';
    }
    return { ...d, khoanMuc: code, projectCode };
  };

  const huyHieu = (t: MucTin, ghiChu?: string) => (
    <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-lg ${NHAN_TIN[t].cls}`} title={ghiChu}>
      {NHAN_TIN[t].chu}
    </span>
  );

  const moPhieu = (loai: LoaiPhieu) => { setDocPhieu(DOC_RONG); setMucDangMoForm(null); setMoSoan(false); setForm(FORM_RONG(loai)); };

  /** Đọc ảnh chuyển khoản và điền thẳng vào phiếu chi đang mở. Nhiều ảnh → chuyển sang ghi hàng loạt. */
  const docAnhVaoPhieu = async (files: FileList | File[] | null) => {
    const anh = Array.from(files || []).filter(f => f.type.startsWith('image/'));
    if (!anh.length) return;
    if (anh.length > 1) {
      setForm(null);
      setDocPhieu(DOC_RONG);
      setMoDocAnh(true);
      themAnh(anh);
      return;
    }
    const file = anh[0];
    setDocPhieu({ ...DOC_RONG, trangThai: 'dang_doc', buoc: 'Đang đọc ảnh…', xemTruoc: URL.createObjectURL(file) });
    const nen = await nenAnh(file, 1200, 0.72).catch(() => null);
    if (nen) setForm(x => x ? { ...x, anh: nen.dataUrl } : x);
    try {
      const { duLieu, cach } = await docAnhChuyenKhoan(file, (p, buoc) =>
        setDocPhieu(d => ({ ...d, tienDo: p, buoc: buoc.includes('load') ? 'Tải bộ chữ tiếng Việt…' : 'Nhận dạng chữ…' })));
      const kq = phanTichNoiDungCK(duLieu.noiDung || '', nguCanh, { nguoiNhan: duLieu.nguoiNhan, soTaiKhoanNhan: duLieu.soTaiKhoanNhan });
      setForm(x => {
        if (!x) return x;
        const tong = duLieu.soTien || x.tong;
        return {
          ...x,
          ngay: duLieu.ngay || x.ngay,
          taiKhoan: nganHangTuChu(duLieu.nganHangChuyen || '') || x.taiKhoan,
          tong,
          noiDungCK: duLieu.noiDung || x.noiDungCK,
          maGiaoDich: duLieu.maGiaoDich || '',
          nccCode: kq.nccCode || x.nccCode,
          doiTac: kq.doiTac || x.doiTac,
          dienGiai: kq.dienGiai || x.dienGiai,
          cachNhap: cach,
          dong: x.dong.length > 1 ? x.dong : [{
            ...x.dong[0],
            projectCode: kq.projectCode || x.dong[0].projectCode,
            khoanMuc: kq.khoanMuc || x.dong[0].khoanMuc,
            soTien: tong,
          }],
        };
      });
      setDocPhieu(d => ({
        ...d, trangThai: 'xong', cach, tienDo: 1,
        tin: { projectTin: kq.projectTin, nccTin: kq.nccTin, kmTin: kq.kmTin, kmLyDo: kq.kmLyDo },
        canhBao: kq.canhBao, nguoiNhan: duLieu.nguoiNhan || '', soTaiKhoanNhan: duLieu.soTaiKhoanNhan || '',
      }));
    } catch (err) {
      console.error('Lỗi đọc ảnh:', err);
      setDocPhieu(d => ({ ...d, trangThai: 'loi' }));
    }
  };

  // Dán ảnh (Ctrl+V) khi đang mở phiếu chi
  const dangMoPhieuChi = form?.loai === 'chi' && !moDocAnh;
  useEffect(() => {
    if (!dangMoPhieuChi) return;
    const dan = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) { e.preventDefault(); docAnhVaoPhieu(files); }
    };
    window.addEventListener('paste', dan);
    return () => window.removeEventListener('paste', dan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dangMoPhieuChi, nguCanh]);

  /** Khối đọc ảnh chuyển khoản ở đầu phiếu chi */
  const khoiDocAnh = (f: FormPhieu) => {
    const d = docPhieu;
    const trung = f.tong ? ds.find(x => x.loai === 'chi' && (
      (f.maGiaoDich && x.maGiaoDich === f.maGiaoDich) ||
      (x.soTien === f.tong && x.ngay === f.ngay && f.noiDungCK && gop(x.noiDungCK || '') === gop(f.noiDungCK)))) : undefined;
    const chonLai = (
      <>
        <input ref={anhCKRef} type="file" accept="image/*" multiple className="hidden"
          onChange={e => { docAnhVaoPhieu(e.target.files); e.target.value = ''; }} />
      </>
    );
    if (d.trangThai === 'rong' && !mucDangMoForm) return (
      <div
        onClick={() => anhCKRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setKeoThaPhieu(true); }}
        onDragLeave={() => setKeoThaPhieu(false)}
        onDrop={e => { e.preventDefault(); setKeoThaPhieu(false); docAnhVaoPhieu(e.dataTransfer.files); }}
        className={`border-2 border-dashed rounded-lg px-4 py-4 cursor-pointer transition-colors flex items-center gap-4 ${keoThaPhieu ? 'border-indigo-600 bg-indigo-100' : 'border-indigo-200 hover:border-indigo-400 hover:bg-slate-100'}`}>
        {chonLai}
        <div className="w-11 h-11 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0"><ScanLine size={22} /></div>
        <div className="min-w-0">
          <div className="text-sm font-black text-slate-800">Đọc ảnh chuyển khoản để tự điền phiếu chi</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Chọn, kéo thả hoặc dán (Ctrl+V) ảnh màn hình CK · nội dung chuẩn <span className="font-mono font-bold text-slate-700">MÃ DỰ ÁN - NCC - MÃ CP nội dung</span>
            {' '}· chọn nhiều ảnh để ghi hàng loạt
          </div>
        </div>
        <Upload size={18} className="text-slate-400 ml-auto shrink-0" />
      </div>
    );
    if (d.trangThai === 'rong') return null;
    return (
      <div className="border border-indigo-200 rounded-lg p-3 flex gap-3 items-start">
        {chonLai}
        {(d.xemTruoc || f.anh) && (
          <button onClick={() => setXemAnh({ src: d.xemTruoc || f.anh, ten: 'Ảnh chuyển khoản' })}
            className="w-20 h-24 rounded-lg border border-slate-200 overflow-hidden bg-slate-100 shrink-0 cursor-zoom-in">
            <img src={d.xemTruoc || f.anh} alt="Ảnh chuyển khoản" className="w-full h-full object-contain" />
          </button>
        )}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-black text-slate-800 flex items-center gap-1.5"><ScanLine size={14} className="text-indigo-600" /> Ảnh chuyển khoản</span>
            {d.trangThai === 'dang_doc' && (
              <span className="text-[11px] font-bold text-indigo-700 flex items-center gap-1">
                <Loader2 size={12} className="animate-spin" /> {d.buoc} {d.tienDo > 0.06 ? `${Math.round(d.tienDo * 100)}%` : ''}
              </span>
            )}
            {d.cach && <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-700">{TEN_CACH_DOC[d.cach]}</span>}
            {d.trangThai !== 'dang_doc' && !mucDangMoForm && (
              <button onClick={() => anhCKRef.current?.click()} className="ml-auto text-[11px] font-black text-indigo-700 hover:text-indigo-800 cursor-pointer">Đọc ảnh khác</button>
            )}
          </div>
          {d.trangThai === 'loi' && (
            <div className="text-[11px] text-amber-700 bg-amber-100 rounded-lg px-3 py-2 flex gap-2">
              <AlertTriangle size={14} className="shrink-0" />
              Không đọc được ảnh tự động. Gõ hoặc dán nội dung chuyển khoản vào ô bên dưới rồi bấm Dò — dự án, NCC, mã CP vẫn được điền.
            </div>
          )}
          {d.trangThai === 'xong' && d.tin && (
            <>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 items-center">
                <span className="flex items-center gap-1">Dự án <b className="text-slate-800">{f.dong[0]?.projectCode || '?'}</b> {huyHieu(d.tin.projectTin)}</span>
                <span className="flex items-center gap-1">NCC <b className="text-slate-800">{f.nccCode || f.doiTac || '?'}</b> {huyHieu(d.tin.nccTin)}</span>
                <span className="flex items-center gap-1">Mã <b className="text-slate-800">{f.dong[0]?.khoanMuc || '?'}</b> {huyHieu(d.tin.kmTin, d.tin.kmLyDo)}</span>
              </div>
              {(d.nguoiNhan || f.maGiaoDich) && (
                <div className="text-[10px] text-slate-500">
                  {d.nguoiNhan && <>Người nhận: <b>{d.nguoiNhan}</b>{d.soTaiKhoanNhan && ` · TK ${d.soTaiKhoanNhan}`}</>}
                  {f.maGiaoDich && <> · Mã GD: {f.maGiaoDich}</>}
                </div>
              )}
              {d.canhBao.map(c => <div key={c} className="text-[11px] text-amber-700">• {c}</div>)}
            </>
          )}
          {trung && <div className="text-[11px] text-rose-700 font-bold">• Có thể trùng phiếu {trung.soPhieu} ({trung.ngay} · {tienVN(trung.soTien)} đ)</div>}
        </div>
      </div>
    );
  };

  /* ------------------------------ chứng từ phiếu thu ------------------------------ */
  const themTepThu = async (files: FileList | File[] | null) => {
    const ds = Array.from(files || []);
    if (!ds.length) return;
    const moi: TepCT[] = [];
    const loi: string[] = [];
    for (const file of ds) {
      const laAnh = file.type.startsWith('image/');
      const laPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (!laAnh && !laPdf) { loi.push(`${file.name}: chỉ nhận ảnh hoặc PDF`); continue; }
      try {
        if (laAnh) {
          const a = await nenAnh(file, 1600, 0.8);
          moi.push({ ten: file.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', nhom: 'bao_co', dataUrl: a.dataUrl, kichThuoc: Math.round(a.base64.length * 0.75) });
        } else {
          if (file.size > TEP_TOI_DA) { loi.push(`${file.name}: PDF lớn hơn 950 KB, hãy nén hoặc chụp ảnh trang cần thiết`); continue; }
          const dataUrl = await new Promise<string>((ok, hong) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = hong; r.readAsDataURL(file); });
          moi.push({ ten: file.name, type: 'application/pdf', nhom: 'hop_dong', dataUrl, kichThuoc: file.size });
        }
      } catch {
        loi.push(`${file.name}: không đọc được tệp`);
      }
    }
    if (moi.length) setForm(x => x ? { ...x, tep: [...(x.tep || []), ...moi] } : x);
    if (loi.length) showError(loi.join('\n'), 'Có tệp chưa thêm được');
  };

  // Dán ảnh (Ctrl+V) khi đang mở phiếu thu
  const dangMoPhieuThu = form?.loai === 'thu';
  useEffect(() => {
    if (!dangMoPhieuThu) return;
    const dan = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) { e.preventDefault(); themTepThu(files); }
    };
    window.addEventListener('paste', dan);
    return () => window.removeEventListener('paste', dan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dangMoPhieuThu]);

  const moTepDataUrl = async (ten: string, url: string, type: string) => {
    let xem = url;
    // PDF mở qua blob URL: trình xem PDF chặn data URL trong một số khung nhúng
    if (!type.startsWith('image/')) {
      try { xem = URL.createObjectURL(await (await fetch(url)).blob()); } catch { /* giữ data URL */ }
    }
    setTepXem({ ten, url: xem, type });
  };

  const moTepDaLuu = async (t: TepDaLuu) => {
    try {
      const s = await getDoc(doc(db, 'financeFiles', t.id));
      const url = (s.data() as any)?.dataUrl;
      if (!url) throw new Error('missing');
      await moTepDataUrl(t.ten, url, t.type || (String(url).startsWith('data:image') ? 'image/jpeg' : 'application/pdf'));
    } catch {
      showError(`Không mở được "${t.ten}".`);
    }
  };

  /** Khối upload chứng từ trong phiếu thu */
  const khoiChungTuThu = (f: FormPhieu, sua: (p: Partial<FormPhieu>) => void) => {
    const ds = f.tep || [];
    return (
      <div className="border border-emerald-200 rounded-lg overflow-hidden">
        <div className="px-3 py-2 bg-emerald-100 flex items-center justify-between gap-2">
          <span className="text-[10px] font-black text-emerald-800 uppercase tracking-widest flex items-center gap-1.5">
            <Paperclip size={13} /> Chứng từ phiếu thu {ds.length > 0 && `(${ds.length})`}
          </span>
          <span className="text-[10px] text-emerald-800">Ảnh hoặc PDF ≤ 950 KB · ảnh tự nén</span>
        </div>
        <input ref={tepThuRef} type="file" accept="image/*,application/pdf" multiple className="hidden"
          onChange={e => { themTepThu(e.target.files); e.target.value = ''; }} />
        <div
          onClick={() => tepThuRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setKeoThaThu(true); }}
          onDragLeave={() => setKeoThaThu(false)}
          onDrop={e => { e.preventDefault(); setKeoThaThu(false); themTepThu(e.dataTransfer.files); }}
          className={`m-3 border-2 border-dashed rounded-lg px-4 py-3 cursor-pointer transition-colors flex items-center gap-3 ${keoThaThu ? 'border-emerald-600 bg-emerald-100' : 'border-slate-300 hover:border-emerald-400 hover:bg-slate-100'}`}>
          <Upload size={18} className="text-emerald-700 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-black text-slate-800">Upload chứng từ</div>
            <div className="text-[11px] text-slate-500">Chọn, kéo thả hoặc dán (Ctrl+V) · báo có / ảnh tiền về, hợp đồng, đề nghị thanh toán, hoá đơn</div>
          </div>
        </div>
        {ds.length === 0 ? (
          <div className="px-3 pb-3 text-[11px] text-amber-700">Chưa có chứng từ — nên đính kèm ít nhất ảnh báo có / sao kê tiền về để đối chiếu.</div>
        ) : (
          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {ds.map((t, i) => (
              <div key={i} className="px-3 py-2 flex items-center gap-3">
                {t.type.startsWith('image/') ? (
                  <img src={t.dataUrl} alt={t.ten} className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0"><FileText size={18} /></div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate">{t.ten}</div>
                  <div className="text-[10px] text-slate-500">{kb(t.kichThuoc)}</div>
                </div>
                <select value={t.nhom} onChange={e => sua({ tep: ds.map((x, k) => k === i ? { ...x, nhom: e.target.value } : x) })}
                  className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-emerald-600 w-52 shrink-0">
                  {NHOM_CT_THU.map(n => <option key={n.k} value={n.k}>{n.ten}</option>)}
                </select>
                <button onClick={() => moTepDataUrl(t.ten, t.dataUrl, t.type)} title="Xem"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-emerald-100 hover:text-emerald-700 cursor-pointer"><Eye size={14} /></button>
                <button onClick={() => sua({ tep: ds.filter((_, k) => k !== i) })} title="Bỏ tệp"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  /** Soạn nội dung CK ngay trong phiếu chi: lấy dự án, NCC, mã CP của phiếu + phần viết tắt */
  const khoiSoanCK = (f: FormPhieu, sua: (p: Partial<FormPhieu>) => void) => {
    const kq = soanNoiDungCK({
      duAn: duAn.find(p => p.code === f.dong[0]?.projectCode) || null, projectCode: f.dong[0]?.projectCode,
      ncc: ncc.find(n => n.code === f.nccCode) || null, doiTac: f.doiTac, khoanMuc: f.dong[0]?.khoanMuc, ghiChu: ghiChuCK,
    });
    const kt = phanTichNoiDungCK(kq, nguCanh);
    const thieu = [!f.dong[0]?.projectCode && 'dự án', !f.nccCode && !f.doiTac && 'nhà cung cấp', !f.dong[0]?.khoanMuc && 'mã CP'].filter(Boolean);
    return (
      <div className="mt-2 border border-indigo-200 rounded-lg p-3 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-black text-slate-800 flex items-center gap-1.5"><Wand2 size={14} className="text-indigo-600" /> Soạn nội dung chuyển khoản</span>
          <span className="text-[11px] text-slate-500">gõ đúng nội dung này trên app ngân hàng, ảnh CK đọc lại sẽ tự điền đủ phiếu</span>
        </div>
        {thieu.length > 0 && (
          <div className="text-[11px] text-amber-700">Chọn {thieu.join(', ')} trong phiếu để nội dung đầy đủ.</div>
        )}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest shrink-0">Nội dung viết tắt</label>
          <input value={ghiChuCK} onChange={e => setGhiChuCK(e.target.value)} className={`${inputCls} font-mono`} placeholder="VD: TT TH D2" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {VIET_TAT.map(v => (
            <button key={v.ma} onClick={() => setGhiChuCK(g => `${g} ${v.ma}`.trim())}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-[10px] cursor-pointer" title={v.nghia}>
              <b className="font-mono text-slate-800">{v.ma}</b> <span className="text-slate-500">{v.nghia}</span>
            </button>
          ))}
          <span className="px-2 py-1 text-[10px] text-slate-500"><b className="font-mono">50PT</b> = 50% · <b className="font-mono">T10</b> = tháng 10</span>
        </div>
        <div className="bg-slate-900 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="font-mono text-sm text-white break-all">{kq || '—'}</span>
          <div className="flex gap-2 shrink-0">
            <button disabled={!kq} onClick={() => navigator.clipboard?.writeText(kq).then(() => showSuccess('Đã sao chép nội dung CK.'))}
              className="px-3 py-2 rounded-lg bg-white text-slate-800 text-xs font-black uppercase cursor-pointer flex items-center gap-1.5 disabled:bg-slate-400">
              <Copy size={13} /> Sao chép
            </button>
            <button disabled={!kq} onClick={() => sua({ noiDungCK: kq, dienGiai: f.dienGiai || kt.dienGiai })}
              className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-black uppercase cursor-pointer disabled:bg-slate-400">
              Điền vào phiếu
            </button>
          </div>
        </div>
        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
          <span>{kq.length} ký tự {kq.length > 120 && <b className="text-amber-700">· nên dưới 120 ký tự</b>}</span>
          <span>Đọc thử: <b className="text-slate-700">{kt.projectCode || '?'} · {kt.nccCode || '—'} · {kt.khoanMuc || '?'}</b> · {kt.dienGiai}</span>
        </div>
      </div>
    );
  };

  /* ------------------------------ khung phiếu ------------------------------ */
  const khungPhieu = () => {
    if (!form) return null;
    const f = form;
    const sua = (p: Partial<FormPhieu>) => setForm(x => x ? { ...x, ...p } : x);
    const suaDong = (i: number, d: DongPB) => setForm(x => x ? { ...x, dong: x.dong.map((y, k) => k === i ? d : y) } : x);
    /** Đổi dự án dòng phân bổ: phiếu thu lấy khách hàng của dự án (dòng đầu); hợp đồng không còn khớp thì bỏ */
    const doiDuAn = (i: number, d: DongPB, v: string) => setForm(x => {
      if (!x) return x;
      const dong = x.dong.map((y, k) => k === i ? { ...d, projectCode: v } : y);
      const hd = x.hopDongId && x.hopDongId !== 'khong' ? hopDongs.find(h => h.id === x.hopDongId) : null;
      const boHD = i === 0 && hd && hd.projectCode && hd.projectCode !== v ? { hopDongId: '' } : {};
      if (x.loai !== 'thu' || i !== 0) return { ...x, dong, ...boHD };
      const kh = khachCuaDuAn(v);
      return { ...x, dong, ...boHD, ...(kh ? { khachCode: kh.code, doiTac: kh.name } : {}) };
    });
    /** Chọn khách hàng: gắn dự án nếu khách chỉ có một dự án; dự án đang chọn thuộc khách khác thì bỏ */
    const doiKhach = (kc: string) => setForm(x => {
      if (!x) return x;
      const kh = khach.find(k => k.code === kc);
      const ds = duAnCuaKhach(kc);
      const hienTai = x.dong[0]?.projectCode || '';
      const khachHienTai = khachCuaDuAn(hienTai)?.code;
      let p0 = hienTai;
      if (kc && ds.length === 1 && (!hienTai || (khachHienTai && khachHienTai !== kc))) p0 = ds[0];
      else if (kc && khachHienTai && khachHienTai !== kc) p0 = '';
      const hd = x.hopDongId && x.hopDongId !== 'khong' ? hopDongs.find(h => h.id === x.hopDongId) : null;
      return {
        ...x, khachCode: kc, doiTac: kh?.name || (kc ? x.doiTac : ''),
        dong: [{ ...x.dong[0], projectCode: p0 }, ...x.dong.slice(1)],
        ...(hd && kc && hd.doiTacCode !== kc ? { hopDongId: '' } : {}),
      };
    });
    /** Chọn NCC (phiếu chi): hợp đồng của NCC khác thì bỏ; NCC chỉ có HĐ theo một dự án mà dòng đầu chưa có dự án thì gắn */
    const doiNcc = (nc: string) => setForm(x => {
      if (!x) return x;
      const n = ncc.find(y => y.code === nc);
      const ds = duAnCuaNcc(nc);
      const hd = x.hopDongId && x.hopDongId !== 'khong' ? hopDongs.find(h => h.id === x.hopDongId) : null;
      return {
        ...x, nccCode: nc, doiTac: n?.name || x.doiTac,
        dong: !x.dong[0]?.projectCode && ds.length === 1 ? [{ ...x.dong[0], projectCode: ds[0] }, ...x.dong.slice(1)] : x.dong,
        ...(hd && nc && hd.doiTacCode !== nc ? { hopDongId: '' } : {}),
      };
    });
    /** Chọn hợp đồng: lấy đối tác và dự án theo hợp đồng */
    const doiHopDong = (id: string) => setForm(x => {
      if (!x) return x;
      const h = hopDongs.find(y => y.id === id);
      if (!h) return { ...x, hopDongId: id };
      const doiTac = x.loai === 'thu'
        ? { khachCode: h.doiTacCode, doiTac: khach.find(k => k.code === h.doiTacCode)?.name || h.doiTacTen }
        : { nccCode: ncc.some(n => n.code === h.doiTacCode) ? h.doiTacCode : x.nccCode, doiTac: h.doiTacTen };
      return { ...x, hopDongId: id, ...doiTac, dong: h.projectCode ? [{ ...x.dong[0], projectCode: h.projectCode }, ...x.dong.slice(1)] : x.dong };
    });
    const nhieuDong = f.dong.length > 1;
    const tongDong = f.dong.reduce((a, b) => a + (b.soTien || 0), 0);
    const loi = loiPhieu(f);
    const coCKNB = f.dong.some(d => maChuan(d.khoanMuc) === 'CKNB');
    const nccChon = ncc.find(n => n.code === f.nccCode) || null;
    const goiY = f.loai === 'chi' ? soanNoiDungCK({
      duAn: duAn.find(p => p.code === f.dong[0]?.projectCode) || null,
      projectCode: f.dong[0]?.projectCode, ncc: nccChon, doiTac: f.doiTac, khoanMuc: f.dong[0]?.khoanMuc,
    }) : '';
    const docLaiNoiDung = () => {
      const kq = phanTichNoiDungCK(f.noiDungCK, nguCanh);
      sua({
        nccCode: kq.nccCode || f.nccCode, doiTac: kq.doiTac || f.doiTac, dienGiai: kq.dienGiai || f.dienGiai,
        dong: [{ ...f.dong[0], projectCode: kq.projectCode || f.dong[0].projectCode, khoanMuc: kq.khoanMuc || f.dong[0].khoanMuc }, ...f.dong.slice(1)],
      });
    };

    return (
      <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-6">
        <div className="absolute inset-0 bg-slate-900/60" onClick={() => { setForm(null); setMucDangMoForm(null); setDocPhieu(DOC_RONG); }} />
        <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
          <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
            <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
              {f.loai === 'thu' ? <ArrowDownLeft size={18} className="text-emerald-600" /> : <ArrowUpRight size={18} className="text-rose-600" />}
              {f.loai === 'thu' ? 'Phiếu thu' : 'Phiếu chi'}
              {f.cachNhap !== 'thu_cong' && (
                <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg normal-case tracking-normal">
                  từ ảnh CK · {TEN_CACH_DOC[f.cachNhap]}
                </span>
              )}
            </h2>
            <button onClick={() => { setForm(null); setMucDangMoForm(null); setDocPhieu(DOC_RONG); }} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
          </div>

          <div className="p-5 space-y-4">
            {f.cachNhap === 'thu_cong' && (
              <div className="flex gap-2">
                {(['thu', 'chi'] as const).map(l => (
                  <button key={l} onClick={() => { if (l !== f.loai) sua({ loai: l, dong: [DONG_RONG()], doiTac: '', nccCode: '', khachCode: '', hopDongId: '' }); setDocPhieu(DOC_RONG); }}
                    className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-black uppercase tracking-tight cursor-pointer border transition-colors ${
                      f.loai === l
                        ? (l === 'thu' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-rose-600 text-white border-rose-600')
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                    {l === 'thu' ? 'Phiếu thu' : 'Phiếu chi'}
                  </button>
                ))}
              </div>
            )}
            {f.loai === 'chi' && khoiDocAnh(f)}
            {f.loai === 'thu' && (
              <p className="text-[11px] text-slate-500 bg-slate-100 rounded-lg px-3 py-2">
                Phiếu thu nhập tay: nội dung khách chuyển không theo quy ước nên kế toán chọn dự án và mã doanh thu (DTTN, DTKL, DTXK…).
              </p>
            )}

            {f.loai === 'chi' && (dnttChoChi.length > 0 || f.dnttId) && (
              <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100">
                <label className={nhanCls}>Chi theo đề nghị thanh toán (ĐNTT) — NCC, công trường tự mua, thầu phụ / đội</label>
                <select value={f.dnttId || ''} onChange={e => chonDNTT(e.target.value)} className={inputCls}>
                  <option value="">— Phiếu chi khác (không theo ĐNTT) —</option>
                  {dnttChoChi.map(d => (
                    <option key={d.id} value={d.id}>{d.soPhieu} · {nhanNguonDNTT(d)} · {d.supplierName} · {d.soPO} · {tienVN(Number(d.soTien) || 0)} đ{d.ngayKeHoach ? ` · KH chi ${d.ngayKeHoach}` : d.hanThanhToan ? ` · hạn ${d.hanThanhToan.split('-').reverse().join('/')}` : ' · chờ lên kế hoạch'}</option>
                  ))}
                </select>
                {(() => { const d = dsDNTT.find(x => x.id === f.dnttId); return d?.nhanTien?.stk ? (
                  <p className="text-[11px] text-emerald-900 mt-1">Nhận tiền: <b>{d.nhanTien.stk}</b>{d.nhanTien.nganHang ? ` · ${d.nhanTien.nganHang}` : ''}{d.nhanTien.chuTK ? ` · ${d.nhanTien.chuTK}` : ''}</p>
                ) : null; })()}
                <p className="text-[10px] text-emerald-800 mt-1">Lưu phiếu chi xong, ĐNTT tự chuyển "Đã thanh toán" và hiện lại ở nơi lập (Thanh toán NCC / Scope thi công).</p>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={nhanCls}>Ngày chứng từ *</label>
                <input type="date" value={f.ngay} onChange={e => sua({ ngay: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className={nhanCls}>Tài khoản tiền (MTK) *</label>
                <select value={f.taiKhoan} onChange={e => sua({ taiKhoan: e.target.value })} className={inputCls}>
                  {TAI_KHOAN.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
                </select>
              </div>
              <div>
                <label className={nhanCls}>Số tiền phiếu *</label>
                <input type="number" min={0} value={f.tong || ''} onChange={e => sua({ tong: Number(e.target.value) })}
                  className={`${inputCls} font-black text-right`} />
                {!!f.tong && <div className="text-[10px] text-slate-500 text-right mt-1">{tienVN(f.tong)} đ</div>}
              </div>
              {(() => {
                const ngoai = f.dong.every(d => { const k = timKhoanMuc(d.khoanMuc); return k && (k.khoi === 'noi_bo' || k.khoi === 'gop_von' || k.nopThue); });
                if (ngoai || f.taiKhoan === 'BT') return null;
                const tinh = (suat: number | null, tong = f.tong) => suat ? Math.round(tong * suat / (100 + suat)) : 0;
                return (
                  <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-4" data-thue-gtgt>
                    <div>
                      <label className={nhanCls}>Hoá đơn GTGT</label>
                      <select value={f.thueSuatGTGT === null || f.thueSuatGTGT === undefined ? '' : String(f.thueSuatGTGT)}
                        onChange={e => { const v = e.target.value === '' ? null : Number(e.target.value); sua({ thueSuatGTGT: v, thueGTGT: tinh(v) }); }} className={inputCls}>
                        <option value="">Không có hoá đơn GTGT / không chịu thuế</option>
                        {[0, 5, 8, 10].map(x => <option key={x} value={x}>Thuế suất {x}%</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={nhanCls}>Tiền thuế GTGT (nằm trong số tiền)</label>
                      <input type="number" min={0} disabled={f.thueSuatGTGT === null || f.thueSuatGTGT === undefined || f.thueSuatGTGT === 0}
                        value={f.thueGTGT || ''} onChange={e => sua({ thueGTGT: Number(e.target.value) })}
                        className={`${inputCls} text-right disabled:bg-slate-100`} />
                    </div>
                    <div className="text-[11px] text-slate-500 sm:pt-6">
                      {f.thueGTGT ? <>Giá chưa thuế <b className="text-slate-800">{tienVN(f.tong - (f.thueGTGT || 0))} đ</b> — số này vào báo cáo KQKD, thuế {f.loai === 'thu' ? 'đầu ra' : 'đầu vào'} vào tờ khai GTGT quý.</>
                        : 'Không có thuế GTGT: toàn bộ số tiền vào KQKD.'}
                    </div>
                  </div>
                );
              })()}
              {f.dong.some(d => timKhoanMuc(d.khoanMuc)?.nopThue) && (
                <div className="sm:col-span-3">
                  <label className={nhanCls}>Kỳ thuế nộp cho</label>
                  <select value={f.kyThue || ''} onChange={e => sua({ kyThue: e.target.value })} className={`${inputCls} sm:w-72`}>
                    <option value="">Tự xác định: quý liền trước ngày nộp</option>
                    {[new Date(f.ngay || Date.now()).getFullYear() - 1, new Date(f.ngay || Date.now()).getFullYear()].flatMap(n => [1, 2, 3, 4].map(q => `${n}-Q${q}`))
                      .map(k => <option key={k} value={k}>Quý {k.slice(-1)}/{k.slice(0, 4)}</option>)}
                  </select>
                </div>
              )}
              {f.taiKhoan === 'BT' && (
                <div className="sm:col-span-3 text-[11px] text-slate-600 bg-slate-100 rounded-lg px-3 py-2">
                  Bút toán không dùng tiền: chỉ chọn mã khấu hao, dự phòng, trích quỹ (đánh dấu "bút toán"). Số tiền vào KQKD nhưng không vào số dư tài khoản và lưu chuyển tiền.
                </div>
              )}
              <div className="sm:col-span-2">
                <label className={nhanCls}>{f.loai === 'chi' ? 'Nhà cung cấp / người nhận' : 'Khách hàng / người nộp'}</label>
                {f.loai === 'chi' ? (
                  <div className="flex gap-2">
                    <select value={f.nccCode} onChange={e => doiNcc(e.target.value)} className={`${inputCls} sm:w-56`}>
                      <option value="">-- Ngoài danh mục --</option>
                      {ncc.map(n => <option key={n.code} value={n.code}>{n.code} — {n.name}</option>)}
                    </select>
                    <input value={f.doiTac} onChange={e => sua({ doiTac: e.target.value })} placeholder="Tên người nhận" className={inputCls} />
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <select value={f.khachCode || ''} onChange={e => doiKhach(e.target.value)} className={`${inputCls} sm:w-56`}>
                      <option value="">-- Ngoài danh mục --</option>
                      {khach.map(k => <option key={k.code} value={k.code}>{k.code} — {k.name}</option>)}
                    </select>
                    <input value={f.doiTac} onChange={e => sua({ doiTac: e.target.value })} placeholder="Tên khách hàng / người nộp" className={inputCls} />
                  </div>
                )}
                {(() => {
                  const p0 = f.dong[0]?.projectCode || '';
                  if (f.loai === 'thu') {
                    const kh = khachCuaDuAn(p0);
                    if (p0 && kh && f.khachCode && kh.code !== f.khachCode) return <p className="text-[11px] text-rose-600 mt-1">Dự án {p0} thuộc khách {kh.code} — {kh.name}, khác khách hàng đang chọn.</p>;
                    const ds = duAnCuaKhach(f.khachCode || '');
                    if (f.khachCode && ds.length > 1 && !p0) return <p className="text-[11px] text-slate-500 mt-1">Khách có {ds.length} dự án: {ds.join(', ')} — chọn dự án ở phần phân bổ.</p>;
                  }
                  return null;
                })()}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={nhanCls}>Số chứng từ</label>
                  <input value={f.chungTu} onChange={e => sua({ chungTu: e.target.value })} className={inputCls} data-o-chung-tu />
                </div>
                <div>
                  <label className={nhanCls}>Số hoá đơn</label>
                  <input value={f.soHoaDon || ''} onChange={e => sua({ soHoaDon: e.target.value })} className={inputCls} data-o-hoa-don />
                </div>
              </div>
            </div>

            {f.dong.some(d => MA_KHOAN_VAY.includes(d.khoanMuc)) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" data-chon-khoan-vay>
                <div className="sm:col-span-2">
                  <label className={nhanCls}>Khoản vay</label>
                  <select value={f.khoanVayId || ''} onChange={e => sua({ khoanVayId: e.target.value })} className={inputCls}>
                    <option value="">-- Chọn khoản vay (Quản lý tài chính → Khoản vay) --</option>
                    {dsVay.map(v => <option key={v.id} value={v.id}>{v.id} — {v.benChoVay}{v.soHD ? ` · HĐ ${v.soHD}` : ''}</option>)}
                  </select>
                </div>
                <p className="text-[11px] text-slate-500 self-end pb-2">Giải ngân (VAY), trả gốc (TRAVAY), trả lãi (CPLV) cộng vào dư nợ của khoản vay đã chọn.</p>
              </div>
            )}
            {(() => {
              const loaiHD = f.loai === 'thu' ? 'khach' : 'ncc';
              const dsHD = hopDongs.filter(h => h.loai === loaiHD && h.trangThai !== 'huy' && h.trangThai !== 'nhap' &&
                (!f.dong[0]?.projectCode || !h.projectCode || h.projectCode === f.dong[0].projectCode) &&
                (f.loai === 'thu' ? (!f.khachCode || h.doiTacCode === f.khachCode) : (!f.nccCode || h.doiTacCode === f.nccCode)));
              const hd = hopDongCuaDong(f, f.dong[0]);
              const tuDong = f.hopDongId ? null : hd;
              const conLai = hd ? giaTriHienHanh(hd) - daTTHopDong(hd, theoHopDong.get(hd.id) || []) : 0;
              return (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                  <div className="sm:col-span-2">
                    <label className={nhanCls}>Hợp đồng {f.loai === 'thu' ? 'khách hàng' : 'nhà cung cấp'}</label>
                    <select value={f.hopDongId} onChange={e => doiHopDong(e.target.value)} className={inputCls}>
                      <option value="">{tuDong ? `Tự gắn: ${tuDong.soHD} — ${tuDong.doiTacTen}` : 'Tự gắn theo dự án / đối tác (chưa thấy hợp đồng phù hợp)'}</option>
                      {dsHD.map(h => <option key={h.id} value={h.id}>{h.soHD} — {h.doiTacTen}{h.projectCode ? ` · ${h.projectCode}` : ' · nguyên tắc'}</option>)}
                      <option value="khong">Không gắn hợp đồng</option>
                    </select>
                  </div>
                  <div className="text-[11px] text-slate-500 pb-2">
                    {hd ? <>Còn phải {f.loai === 'thu' ? 'thu' : 'trả'} theo HĐ: <b className={conLai - f.tong < 0 ? 'text-rose-700' : 'text-slate-800'}>{tienVN(conLai)} đ</b>
                      {f.tong > 0 && conLai - f.tong < 0 && <span className="text-rose-700"> · phiếu vượt giá trị còn lại</span>}</> : 'Phiếu không thuộc hợp đồng nào'}
                  </div>
                </div>
              );
            })()}

            <div>
              <label className={nhanCls}>Nội dung giao dịch ngân hàng</label>
              <div className="flex gap-2">
                <input value={f.noiDungCK} onChange={e => sua({ noiDungCK: e.target.value })}
                  placeholder={f.loai === 'chi' ? 'VD: KCI-BTDK - VANHP - CPNVLNC TT TH D2' : 'Nội dung khách ghi khi chuyển'}
                  className={`${inputCls} font-mono`} />
                {f.loai === 'chi' && (
                  <>
                    <button onClick={docLaiNoiDung} title="Dò dự án, NCC, mã CP từ nội dung"
                      className="px-3 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-100 cursor-pointer shrink-0 flex items-center gap-1.5 text-xs font-black uppercase">
                      <Sparkles size={14} /> Dò
                    </button>
                    <button onClick={() => setMoSoan(v => !v)} title="Soạn nội dung chuyển khoản chuẩn từ dự án, NCC, mã CP của phiếu"
                      className={`px-3 rounded-lg border cursor-pointer shrink-0 flex items-center gap-1.5 text-xs font-black uppercase ${moSoan ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
                      <Wand2 size={14} /> Soạn nội dung CK
                    </button>
                  </>
                )}
              </div>
              {f.loai === 'chi' && !moSoan && goiY && !gop(f.noiDungCK).startsWith(gop(goiY)) && (
                <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                  Nội dung chuẩn: <span className="font-mono font-bold text-slate-700">{goiY}</span>
                  <button onClick={() => navigator.clipboard?.writeText(goiY).then(() => showSuccess('Đã sao chép nội dung CK.'))}
                    className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer" title="Sao chép"><Copy size={12} /></button>
                </div>
              )}
              {f.loai === 'chi' && moSoan && khoiSoanCK(f, sua)}
            </div>

            {/* Phân bổ */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 flex items-center justify-between gap-2">
                <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5">
                  <Layers size={13} /> Phân bổ theo dự án và mã {f.loai === 'thu' ? 'doanh thu' : 'chi phí'}
                </span>
                {nhieuDong && (
                  <span className={`text-[10px] font-black ${tongDong === f.tong ? 'text-emerald-700' : 'text-rose-700'}`}>
                    Đã phân bổ {tienVN(tongDong)} / {tienVN(f.tong)} đ
                    {tongDong !== f.tong && ` · còn ${tienVN(f.tong - tongDong)}`}
                  </span>
                )}
              </div>
              <div className="divide-y divide-slate-200">
                {f.dong.map((d, i) => {
                  const e = d.khoanMuc && d.projectCode ? kiemTraPhanBo(d.khoanMuc, d.projectCode) : null;
                  const km = timKhoanMuc(d.khoanMuc);
                  return (
                    <div key={i} className="p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                      <div className="sm:col-span-4">{chonMa(f.loai, d.khoanMuc, v => suaDong(i, ganMa(d, v)))}</div>
                      <div className="sm:col-span-4">{chonDuAn(d.projectCode, v => doiDuAn(i, d, v), inputCls,
                        f.loai === 'thu' ? (f.khachCode ? { nhan: `Dự án của ${f.khachCode}`, ma: duAnCuaKhach(f.khachCode) } : undefined)
                          : (f.nccCode ? { nhan: `Dự án có HĐ với ${f.nccCode}`, ma: duAnCuaNcc(f.nccCode) } : undefined))}</div>
                      {nhieuDong ? (
                        <input type="number" min={0} value={d.soTien || ''} placeholder="Số tiền"
                          onChange={ev => suaDong(i, { ...d, soTien: Number(ev.target.value) })}
                          className={`${inputCls} sm:col-span-3 text-right font-bold`} />
                      ) : (
                        <div className="sm:col-span-3 px-3 py-2 text-sm text-right font-bold text-slate-700 bg-slate-100 rounded-lg">{tienVN(f.tong)} đ</div>
                      )}
                      <div className="sm:col-span-1 flex justify-end">
                        {nhieuDong && (
                          <button onClick={() => setForm(x => x ? { ...x, dong: x.dong.filter((_, k) => k !== i) } : x)}
                            className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={14} /></button>
                        )}
                      </div>
                      {nhieuDong && (
                        <input value={d.dienGiai} onChange={ev => suaDong(i, { ...d, dienGiai: ev.target.value })}
                          placeholder="Diễn giải riêng dòng này (để trống thì dùng diễn giải chung)" className={`${inputCls} sm:col-span-11`} />
                      )}
                      {(e || km) && (
                        <div className={`sm:col-span-12 text-[11px] ${e ? 'text-rose-600' : 'text-slate-500'}`}>
                          {e || `${km!.nhom} · hạch toán: ${km!.phanBo === 'du_an' ? (km!.choPhepXuong ? 'dự án (hoặc XƯỞNG khi mua dự trữ)' : 'dự án') : km!.phanBo === 'tu_do' ? 'dự án hoặc trung tâm chi phí' : (MA_TRUNG_TAM_THEO_PHAN_BO[km!.phanBo] || '')}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="px-3 py-2 border-t border-slate-200 bg-white">
                <button onClick={() => setForm(x => {
                  if (!x) return x;
                  const dong = x.dong.length === 1 ? [{ ...x.dong[0], soTien: x.tong }] : x.dong;
                  const con = Math.max(0, x.tong - dong.reduce((a, b) => a + (b.soTien || 0), 0));
                  return { ...x, dong: [...dong, { ...DONG_RONG(), khoanMuc: dong[0].khoanMuc, soTien: con }] };
                })} className="text-xs font-black text-indigo-700 hover:text-indigo-800 cursor-pointer flex items-center gap-1">
                  <Plus size={13} /> Thêm dòng phân bổ (một phiếu cho nhiều dự án / nhiều mã)
                </button>
              </div>
            </div>

            {coCKNB && (
              <div className="sm:w-1/3">
                <label className={nhanCls}>Tài khoản nhận *</label>
                <select value={f.taiKhoanNhan} onChange={e => sua({ taiKhoanNhan: e.target.value })} className={inputCls}>
                  <option value="">-- Chọn --</option>
                  {TAI_KHOAN_TIEN.filter(t => t.code !== f.taiKhoan).map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
                </select>
              </div>
            )}

            <div>
              <label className={nhanCls}>Diễn giải</label>
              <input value={f.dienGiai} onChange={e => sua({ dienGiai: e.target.value })} className={inputCls}
                placeholder={f.loai === 'thu' ? 'VD: Thu đợt 2 hợp đồng nội thất' : 'VD: Thanh toán tiền hàng đợt 2 cho Ván Hoàng Phát'} />
            </div>

            {f.loai === 'thu' && khoiChungTuThu(f, sua)}

            {f.loai === 'chi' && docPhieu.trangThai === 'rong' && <div className="flex items-center gap-3">
              {f.anh ? (
                <button onClick={() => setXemAnh({ src: f.anh, ten: 'Ảnh chứng từ' })}
                  className="w-20 h-20 rounded-lg border border-slate-200 overflow-hidden cursor-pointer shrink-0">
                  <img src={f.anh} alt="Ảnh chứng từ" className="w-full h-full object-cover" />
                </button>
              ) : null}
              <input ref={anhPhieuRef} type="file" accept="image/*" className="hidden" onChange={async e => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const a = await nenAnh(file, 1200, 0.72).catch(() => null);
                if (a) sua({ anh: a.dataUrl });
              }} />
              <button onClick={() => anhPhieuRef.current?.click()}
                className="flex items-center gap-1.5 text-xs font-black text-slate-600 hover:text-indigo-700 cursor-pointer">
                <ImagePlus size={14} /> {f.anh ? 'Đổi ảnh chứng từ' : 'Đính kèm ảnh chứng từ'}
              </button>
              {f.anh && (
                <button onClick={() => sua({ anh: '' })} className="text-xs font-bold text-rose-600 cursor-pointer">Bỏ ảnh</button>
              )}
            </div>}

            {loi.length > 0 && (f.tong > 0 || f.dong.some(d => d.khoanMuc)) && (
              <div className="bg-rose-100 text-rose-700 rounded-lg px-3 py-2 text-[11px] space-y-0.5">
                {loi.map(x => <div key={x}>• {x}</div>)}
              </div>
            )}
          </div>

          <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
            <button onClick={() => { setForm(null); setMucDangMoForm(null); setDocPhieu(DOC_RONG); }}
              className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={luuForm} disabled={dangLuu || loi.length > 0}
              className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
              {dangLuu && <Loader2 size={14} className="animate-spin" />} Ghi phiếu
            </button>
          </div>
        </div>
      </div>
    );
  };

  /* ------------------------------ khung đọc ảnh ------------------------------ */
  const khungDocAnh = () => {
    if (!moDocAnh) return null;
    const soHopLe = dsAnh.filter(mucHopLe).length;
    return (
      <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
        <div className="absolute inset-0 bg-slate-900/60" onClick={() => setMoDocAnh(false)} />
        <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
          <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10 gap-3">
            <div>
              <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                <ArrowUpRight size={18} className="text-rose-600" /> Phiếu chi · đọc nhiều ảnh chuyển khoản
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Nội dung CK chuẩn: <span className="font-mono font-bold text-slate-700">MÃ DỰ ÁN - NCC - MÃ CP nội dung viết tắt</span>
                {' '}· hệ thống dò theo danh mục dự án, NCC và mã DT/CP, bạn xác nhận rồi mới ghi sổ.
              </p>
            </div>
            <button onClick={() => setMoDocAnh(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"><X size={18} /></button>
          </div>

          <div className="p-5 space-y-4">
            <input ref={chonFileRef} type="file" accept="image/*" multiple className="hidden"
              onChange={e => { themAnh(e.target.files); e.target.value = ''; }} />
            <div
              onClick={() => chonFileRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setKeoTha(true); }}
              onDragLeave={() => setKeoTha(false)}
              onDrop={e => { e.preventDefault(); setKeoTha(false); themAnh(e.dataTransfer.files); }}
              className={`border-2 border-dashed rounded-lg px-4 py-6 text-center cursor-pointer transition-colors ${keoTha ? 'border-indigo-600 bg-indigo-100' : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-100'}`}>
              <Upload size={22} className="mx-auto text-slate-400 mb-2" />
              <div className="text-sm font-black text-slate-700">Chọn, kéo thả hoặc dán (Ctrl+V) ảnh màn hình chuyển khoản</div>
              <div className="text-[11px] text-slate-500 mt-1">Đọc được nhiều ảnh một lần · Techcombank, SCB và các app ngân hàng khác</div>
            </div>

            {dsAnh.length === 0 && (
              <div className="text-[11px] text-slate-500 bg-slate-100 rounded-lg px-3 py-2">
                Chưa có ảnh. Phiếu thu không đọc ảnh — nhập tay bằng nút <b>Phiếu thu</b>, vì nội dung khách chuyển không theo quy ước.
              </div>
            )}

            {dsAnh.map(m => {
              const trung = m.trangThai === 'xong' ? timTrung(m.f) : undefined;
              const loiPB = m.f.khoanMuc && m.f.projectCode ? kiemTraPhanBo(m.f.khoanMuc, m.f.projectCode) : null;
              const daLuu = m.trangThai === 'da_luu';
              return (
                <div key={m.id} className={`border rounded-lg p-3 flex flex-col lg:flex-row gap-4 ${daLuu ? 'border-emerald-300 bg-emerald-100' : 'border-slate-200'}`}>
                  <button onClick={() => setXemAnh({ src: m.xemTruoc, ten: m.ten })}
                    className="w-full lg:w-36 h-48 lg:h-56 rounded-lg border border-slate-200 overflow-hidden bg-slate-100 shrink-0 cursor-zoom-in">
                    <img src={m.xemTruoc} alt={m.ten} className="w-full h-full object-contain" />
                  </button>

                  <div className="flex-1 min-w-0 space-y-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-slate-700 truncate max-w-[220px]">{m.ten}</span>
                      {m.trangThai === 'dang_doc' && (
                        <span className="text-[10px] font-bold text-indigo-700 flex items-center gap-1">
                          <Loader2 size={12} className="animate-spin" /> {m.buoc} {m.tienDo > 0.06 ? `${Math.round(m.tienDo * 100)}%` : ''}
                        </span>
                      )}
                      {m.trangThai === 'cho' && <span className="text-[10px] font-bold text-slate-500">Chờ đọc…</span>}
                      {m.cach && <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-700">{TEN_CACH_DOC[m.cach]}</span>}
                      {daLuu && <span className="text-[10px] font-black text-emerald-700 flex items-center gap-1"><CheckCircle2 size={13} /> Đã ghi {m.soPhieu}</span>}
                      {!daLuu && (
                        <button onClick={() => setDsAnh(a => a.filter(x => x.id !== m.id))}
                          className="ml-auto p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer" title="Bỏ ảnh này"><X size={14} /></button>
                      )}
                    </div>

                    {m.trangThai === 'loi' && (
                      <div className="text-[11px] text-amber-700 bg-amber-100 rounded-lg px-3 py-2 flex gap-2"><AlertTriangle size={14} className="shrink-0" /> {m.loi}</div>
                    )}

                    {(m.trangThai === 'xong' || m.trangThai === 'loi' || daLuu) && (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                          <div>
                            <label className={nhanCls}>Ngày</label>
                            <input type="date" disabled={daLuu} value={m.f.ngay} onChange={e => suaMuc(m.id, { ngay: e.target.value })} className={inputCls} />
                          </div>
                          <div>
                            <label className={nhanCls}>TK chi</label>
                            <select disabled={daLuu} value={m.f.taiKhoan} onChange={e => suaMuc(m.id, { taiKhoan: e.target.value })} className={inputCls}>
                              {TAI_KHOAN_TIEN.map(t => <option key={t.code} value={t.code}>{t.code}</option>)}
                            </select>
                          </div>
                          <div className="col-span-2">
                            <label className={nhanCls}>Số tiền</label>
                            <input type="number" disabled={daLuu} value={m.f.soTien || ''} onChange={e => suaMuc(m.id, { soTien: Number(e.target.value) })}
                              className={`${inputCls} text-right font-black text-rose-700`} />
                          </div>
                          <div className="col-span-2 md:col-span-4">
                            <label className={nhanCls}>Nội dung chuyển khoản (sửa xong bấm ra ngoài để dò lại)</label>
                            <input disabled={daLuu} defaultValue={m.f.noiDungCK} key={`${m.id}_${m.trangThai}`}
                              onBlur={e => { if (e.target.value !== m.f.noiDungCK) suaMuc(m.id, { noiDungCK: e.target.value }, true); }}
                              placeholder="VD: KCI-BTDK - VANHP - CPNVLNC TT TH D2" className={`${inputCls} font-mono`} />
                            {(m.f.nguoiNhan || m.f.maGiaoDich) && (
                              <div className="text-[10px] text-slate-500 mt-1">
                                {m.f.nguoiNhan && <>Người nhận: <b>{m.f.nguoiNhan}</b>{m.f.soTaiKhoanNhan && ` · TK ${m.f.soTaiKhoanNhan}`}</>}
                                {m.f.maGiaoDich && <> · Mã GD: {m.f.maGiaoDich}</>}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                          <div>
                            <label className={`${nhanCls} flex items-center gap-1.5`}>Dự án {huyHieu(m.tin.projectTin)}</label>
                            {chonDuAn(m.f.projectCode, v => suaMuc(m.id, { projectCode: v }))}
                          </div>
                          <div>
                            <label className={`${nhanCls} flex items-center gap-1.5`}>Nhà cung cấp {huyHieu(m.tin.nccTin)}</label>
                            <select disabled={daLuu} value={m.f.nccCode} onChange={e => {
                              const n = ncc.find(x => x.code === e.target.value);
                              suaMuc(m.id, { nccCode: e.target.value, doiTac: n?.name || m.f.nguoiNhan });
                            }} className={inputCls}>
                              <option value="">{m.f.doiTac ? `${m.f.doiTac} (ngoài danh mục)` : '-- Ngoài danh mục --'}</option>
                              {ncc.map(n => <option key={n.code} value={n.code}>{n.code} — {n.name}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className={`${nhanCls} flex items-center gap-1.5`}>Mã CP {huyHieu(m.tin.kmTin, m.tin.kmLyDo)}</label>
                            {chonMa('chi', m.f.khoanMuc, v => {
                              const d = ganMa({ projectCode: m.f.projectCode, khoanMuc: m.f.khoanMuc, soTien: 0, dienGiai: '' }, v);
                              suaMuc(m.id, { khoanMuc: v, projectCode: d.projectCode });
                            })}
                          </div>
                          <div className="md:col-span-3">
                            <label className={nhanCls}>Diễn giải</label>
                            <input disabled={daLuu} value={m.f.dienGiai} onChange={e => suaMuc(m.id, { dienGiai: e.target.value })} className={inputCls} />
                          </div>
                        </div>

                        {!daLuu && (m.canhBao.length > 0 || loiPB || trung) && (
                          <div className="text-[11px] space-y-0.5">
                            {trung && <div className="text-rose-700 font-bold">• Có thể trùng phiếu {trung.soPhieu} ({trung.ngay} · {tienVN(trung.soTien)} đ)</div>}
                            {loiPB && <div className="text-rose-700">• {loiPB}</div>}
                            {m.canhBao.map(c => <div key={c} className="text-amber-700">• {c}</div>)}
                          </div>
                        )}

                        {!daLuu && (
                          <div className="flex gap-2 justify-end flex-wrap">
                            <button onClick={() => moFormTuMuc(m)}
                              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer flex items-center gap-1.5">
                              <Layers size={13} /> Mở phiếu / phân bổ nhiều dự án
                            </button>
                            <button onClick={() => ghiMot(m)} disabled={!mucHopLe(m) && !(m.trangThai === 'loi' && m.f.soTien && m.f.khoanMuc && !loiPB)}
                              className="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-black uppercase tracking-tight hover:bg-rose-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-1.5">
                              <CheckCircle2 size={13} /> Ghi phiếu chi
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {dsAnh.length > 0 && (
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-slate-500">
                {dsAnh.filter(m => m.trangThai === 'da_luu').length} đã ghi · {soHopLe} sẵn sàng · {dsAnh.filter(m => ['cho', 'dang_doc'].includes(m.trangThai)).length} đang đọc
              </span>
              <div className="flex gap-2">
                <button onClick={() => setDsAnh(a => a.filter(m => m.trangThai !== 'da_luu'))}
                  className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Dọn ảnh đã ghi</button>
                <button onClick={ghiTatCa} disabled={!soHopLe}
                  className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
                  Ghi tất cả hợp lệ ({soHopLe})
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  /* ------------------------------ bảng ------------------------------ */
  const dongBang = (d: GiaoDich, coDuAn: boolean) => {
    const km = timKhoanMuc(d.khoanMuc);
    return (
      <tr key={d.id} className="border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors align-top">
        <td className="px-3 py-2 text-[11px] text-slate-600 whitespace-nowrap">{d.ngay}</td>
        <td className="px-3 py-2 text-[11px] font-black text-slate-700 whitespace-nowrap">
          {d.soPhieu}
          {d.soDong && <div className="text-[9px] font-bold text-indigo-600">dòng {d.dongSo}/{d.soDong}</div>}
        </td>
        <td className="px-3 py-2 whitespace-nowrap">
          <span className={`text-[10px] font-black px-2 py-1 rounded-lg ${km ? 'text-slate-700 bg-slate-100' : 'text-rose-700 bg-rose-100'}`} title={km?.name || 'Mã không có trong hệ thống'}>
            {km?.code || d.khoanMuc || '—'}
          </span>
        </td>
        {coDuAn && (
          <td className="px-3 py-2 text-[11px] whitespace-nowrap">
            <span className={`font-black ${laTrungTam(d.projectCode) ? 'text-slate-500' : 'text-indigo-700'}`}>{d.projectCode || '—'}</span>
          </td>
        )}
        <td className="px-3 py-2 text-xs text-slate-700 min-w-[260px]">
          <div>{d.dienGiai || km?.name || '—'}</div>
          <div className="text-[10px] text-slate-500">
            {[d.dienGiai ? km?.name : '', d.doiTac].filter(Boolean).join(' · ')}{d.nguon && <span className="text-indigo-600"> · từ {d.nguon}</span>}
            {d.soHopDong && <span className="text-slate-600"> · HĐ {d.soHopDong}</span>}
            {lanTTCua.get(d.id) && <span className="text-indigo-700 font-bold"> · lần {lanTTCua.get(d.id)!.lan}</span>}
            {d.soHoaDon && <span className="text-slate-600"> · HĐơn {d.soHoaDon}</span>}
            {d.khoanVayId && <span className="text-amber-700 font-bold"> · {d.khoanVayId}</span>}
            {nhanDongCuaMa(d.khoanMuc) && <span className="text-slate-400"> · {nhanDongCuaMa(d.khoanMuc)}</span>}
          </div>
          {d.noiDungCK && <div className="text-[10px] text-slate-400 font-mono truncate max-w-[360px]" title={d.noiDungCK}>CK: {d.noiDungCK}</div>}
        </td>
        <td className="px-3 py-2 text-xs text-right font-black text-emerald-700 whitespace-nowrap">{d.loai === 'thu' ? tienVN(d.soTien) : ''}</td>
        <td className="px-3 py-2 text-xs text-right font-black text-rose-700 whitespace-nowrap">{d.loai === 'chi' ? tienVN(d.soTien) : ''}</td>
        <td className="px-3 py-2 text-[10px] font-black text-slate-600 whitespace-nowrap">{d.taiKhoan || <span className="text-amber-600">—</span>}
          {d.taiKhoan && d.taiKhoan !== 'BT' && <div className="text-[9px] font-bold text-slate-400" title="Hình thức thanh toán">{d.taiKhoan === 'TM' ? 'Tiền mặt' : 'CK'}</div>}</td>
        <td className="px-3 py-2 whitespace-nowrap text-right">
          {d.anhId && (
            <button onClick={() => moAnhChungTu(d.anhId!, d.soPhieu)} title="Xem ảnh chứng từ"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><FileImage size={13} /></button>
          )}
          {!!d.tepDinhKem?.length && (
            <button onClick={() => d.tepDinhKem!.length === 1 ? moTepDaLuu(d.tepDinhKem![0]) : setDsTepPhieu({ soPhieu: d.soPhieu, ds: d.tepDinhKem! })}
              title={`${d.tepDinhKem.length} chứng từ`}
              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-100 cursor-pointer inline-flex items-center gap-0.5 text-[10px] font-black">
              <Paperclip size={13} />{d.tepDinhKem.length > 1 && d.tepDinhKem.length}
            </button>
          )}
          {canEdit && !d.soPhieu?.endsWith('-N') && (
            <button onClick={() => xoa(d)} title="Xoá phiếu"
              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={13} /></button>
          )}
        </td>
      </tr>
    );
  };

  const dauBang = (coDuAn: boolean) => (
    <thead className="bg-white border-b border-slate-200">
      <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
        <th className="px-3 py-2 w-24">Ngày CT</th>
        <th className="px-3 py-2 w-28">Số phiếu</th>
        <th className="px-3 py-2 w-24">Mã DT/CP</th>
        {coDuAn && <th className="px-3 py-2 w-28">Dự án</th>}
        <th className="px-3 py-2">Diễn giải</th>
        <th className="px-3 py-2 w-28 text-right">Thu</th>
        <th className="px-3 py-2 w-28 text-right">Chi</th>
        <th className="px-3 py-2 w-16">MTK</th>
        <th className="px-3 py-2 w-20" />
      </tr>
    </thead>
  );

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Receipt className="text-indigo-600" size={24} /> Sổ Thu Chi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Mỗi phiếu ghi theo mã DT/CP của báo cáo KQKD, phân bổ đúng dự án hoặc trung tâm chi phí, theo từng tài khoản tiền
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => moPhieu('chi')} className={`${nutPhu} bg-rose-600 text-white border-rose-600 hover:bg-rose-700`}
              title="Lập phiếu chi — đọc ảnh chuyển khoản để tự điền">
              <ArrowUpRight size={16} /> Phiếu chi
            </button>
            <button onClick={() => moPhieu('thu')} className={`${nutPhu} bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-100`}>
              <ArrowDownLeft size={16} /> Phiếu thu
            </button>
          </div>
        )}
      </div>

      {/* Đề nghị thanh toán chờ chi — NCC theo PO, công trường tự mua, thầu phụ / đội theo phiếu giao khoán */}
      {canEdit && dnttChoChi.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 flex-wrap">
            <Receipt size={15} className="text-indigo-600" />
            <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Đề nghị thanh toán chờ chi ({dnttChoChi.length})</span>
            <span className="ml-auto text-[11px] text-slate-500">Tổng {tienVN(dnttChoChi.reduce((a, d) => a + (Number(d.soTien) || 0), 0))} đ · bấm "Lập phiếu chi" để chi — lưu xong đề nghị tự chuyển "Đã thanh toán"</span>
          </div>
          <div className="divide-y divide-slate-200 max-h-[320px] overflow-y-auto">
            {dnttChoChi.map(d => {
              const qua = d.hanThanhToan && d.hanThanhToan < new Date().toISOString().slice(0, 10);
              return (
                <div key={d.id} className="px-4 py-2.5 flex flex-col md:flex-row md:items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-800">{d.soPhieu}</span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${d.nguon === 'thau_phu' ? 'bg-amber-100 text-amber-700' : d.nguon === 'cong_truong_mua' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}>{nhanNguonDNTT(d)}</span>
                      <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{d.projectCode}</span>
                      {d.ngayKeHoach ? <span className="text-[10px] font-bold text-sky-700">KH chi {d.ngayKeHoach}</span>
                        : d.hanThanhToan ? <span className={`text-[10px] font-bold ${qua ? 'text-rose-700' : 'text-slate-500'}`}>hạn {d.hanThanhToan.split('-').reverse().join('/')}{qua ? ' · quá hạn' : ''}</span> : null}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {nhanLoaiDNTT(d)} · <b className="text-slate-700">{d.supplierName}</b> · theo {d.soPO}{d.createdByName ? ` · lập bởi ${d.createdByName}` : ''}
                      {d.nhanTien?.stk ? ` · TK ${d.nhanTien.stk}${d.nhanTien.nganHang ? ` ${d.nhanTien.nganHang}` : ''}` : ''}
                    </div>
                    {d.noiDungCK && <div className="text-[10px] text-slate-400 font-mono truncate">CK: {d.noiDungCK}</div>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-black text-slate-800">{tienVN(Number(d.soTien) || 0)} đ</span>
                    <button onClick={() => { moPhieu('chi'); chonDNTT(d.id); }}
                      className={`${nutPhu} bg-rose-600 text-white border-rose-600 hover:bg-rose-700`}><ArrowUpRight size={14} /> Lập phiếu chi</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tài khoản tiền */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {theoTK.map(t => (
          <button key={t.code} onClick={() => setLocTK(locTK === t.code ? '' : t.code)}
            className={`text-left bg-white p-4 rounded-lg border shadow-sm cursor-pointer transition-colors ${locTK === t.code ? 'border-indigo-600' : 'border-gray-100 hover:border-slate-300'}`}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5"><Landmark size={12} /> {t.code} · {t.name}</span>
              <span className="text-[10px] text-slate-400">{t.so} phiếu</span>
            </div>
            <div className={`text-lg font-black mt-1 ${t.thu - t.chi >= 0 ? 'text-slate-800' : 'text-rose-700'}`}>{tienVN(t.thu - t.chi)} đ</div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              <span className="text-emerald-700">+{tienVN(t.thu)}</span> · <span className="text-rose-700">−{tienVN(t.chi)}</span>
            </div>
          </button>
        ))}
      </div>
      {chuaGanTK > 0 && (
        <p className="text-[11px] text-amber-700 -mt-3">{chuaGanTK} phiếu cũ chưa gắn tài khoản tiền (MTK) nên chưa cộng vào số dư trên.</p>
      )}

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={tim} onChange={e => setTim(e.target.value)}
              placeholder="Tìm số phiếu, đối tác, diễn giải, nội dung CK…" className={`${inputCls} pl-9`} />
          </div>
          {chonDuAn(locDuAn, setLocDuAn, `${inputCls} lg:w-56`)}
          {chonMa('', locMa, setLocMa, `${inputCls} lg:w-56`)}
        </div>
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
          <input type="month" value={locThang} onChange={e => setLocThang(e.target.value)} className={`${inputCls} sm:w-44`} />
          <select value={locLoai} onChange={e => setLocLoai(e.target.value)} className={`${inputCls} sm:w-36`}>
            <option value="">Thu và chi</option>
            <option value="thu">Chỉ thu</option>
            <option value="chi">Chỉ chi</option>
          </select>
          <select value={locTK} onChange={e => setLocTK(e.target.value)} className={`${inputCls} sm:w-44`}>
            <option value="">Mọi tài khoản</option>
            {TAI_KHOAN.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
          </select>
          <div className="sm:ml-auto flex gap-1 bg-slate-100 p-1 rounded-lg">
            {([['so', 'Sổ thu chi'], ['du_an', 'Theo dự án']] as const).map(([k, ten]) => (
              <button key={k} onClick={() => setCheDo(k)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-tight cursor-pointer ${cheDo === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>
                {ten}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] font-black uppercase tracking-widest">
          <span className="text-slate-500">{dsLoc.length} dòng</span>
          <span className="text-emerald-700">Thu {tienVN(tongLoc.thu)} đ</span>
          <span className="text-rose-700">Chi {tienVN(tongLoc.chi)} đ</span>
          <span className={tongLoc.thu - tongLoc.chi >= 0 ? 'text-indigo-700' : 'text-rose-700'}>Chênh {tienVN(tongLoc.thu - tongLoc.chi)} đ</span>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : dsLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4"><Receipt size={24} /></div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">{ds.length === 0 ? 'Chưa có phiếu thu chi nào' : 'Không tìm thấy'}</p>
          </div>
        ) : cheDo === 'so' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1000px]">
              {dauBang(true)}
              <tbody>{dsLoc.slice(0, soDongHien).map(d => dongBang(d, true))}</tbody>
            </table>
            {dsLoc.length > soDongHien && (
              <div className="p-3 text-center border-t border-slate-200">
                <button onClick={() => setSoDongHien(n => n + 300)} className="text-xs font-black text-indigo-700 cursor-pointer">
                  Xem thêm ({dsLoc.length - soDongHien} dòng)
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {theoDuAn.map(g => (
              <div key={g.code}>
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-black ${laTrungTam(g.code) ? 'text-slate-600' : 'text-indigo-700'}`}>{g.code}</span>
                      <span className="text-[11px] text-slate-600">{g.name}</span>
                      {laTrungTam(g.code) && <span className="text-[9px] font-black uppercase bg-white text-slate-500 px-1.5 py-0.5 rounded-lg">Trung tâm chi phí</span>}
                    </div>
                    <div className="flex items-center gap-3 text-[10px] font-black uppercase tracking-widest">
                      <span className="text-emerald-700">Thu {tienVN(g.thu)} đ</span>
                      <span className="text-rose-700">Chi {tienVN(g.chi)} đ</span>
                      <span className={g.thu - g.chi >= 0 ? 'text-indigo-700' : 'text-rose-700'}>Chênh {tienVN(g.thu - g.chi)} đ</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[...g.ma.entries()].sort((a, b) => b[1] - a[1]).map(([c, so]) => (
                      <button key={c} onClick={() => { setLocDuAn(g.code); setLocMa(c); setCheDo('so'); }}
                        className="text-[10px] bg-white rounded-lg px-2 py-0.5 cursor-pointer hover:bg-indigo-100" title={timKhoanMuc(c)?.name}>
                        <b className="text-slate-700">{c}</b> <span className="text-slate-500">{tienVN(so)}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[900px]">
                    {dauBang(false)}
                    <tbody>{g.ds.map(d => dongBang(d, false))}</tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {khungDocAnh()}
      {khungPhieu()}

      {dsTepPhieu && (
        <div className="fixed inset-0 z-[135] flex items-center justify-center p-4" onClick={() => setDsTepPhieu(null)}>
          <div className="absolute inset-0 bg-slate-900/60" />
          <div className="relative bg-white rounded-lg w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-black text-slate-800 flex items-center gap-1.5"><Paperclip size={15} /> Chứng từ {dsTepPhieu.soPhieu}</span>
              <button onClick={() => setDsTepPhieu(null)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="divide-y divide-slate-200">
              {dsTepPhieu.ds.map(t => (
                <button key={t.id} onClick={() => moTepDaLuu(t)} className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-100 cursor-pointer text-left">
                  {t.type?.startsWith('image/') ? <FileImage size={16} className="text-indigo-600 shrink-0" /> : <FileText size={16} className="text-rose-600 shrink-0" />}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{t.ten}</div>
                    <div className="text-[10px] text-slate-500">{tenNhomCT(t.nhom)}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}


    </div>
  );
};

export default FinanceTransactionScreen;
