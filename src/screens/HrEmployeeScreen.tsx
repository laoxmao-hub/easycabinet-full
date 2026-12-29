/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  AlertTriangle, Cake, Copy, Download, Eye, EyeOff, FileSignature, FileSpreadsheet, KeyRound, Upload, Link2, Loader2, Plus, RefreshCw, Search, Trash2, UserPlus, UserRound, Users, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { auth, db } from '../lib/firebase';
import { kiemTraMatKhau, sinhMatKhau } from '../lib/taoTaiKhoan';
import { capNhatCapDuoi, datHoSoChoTaoTK, dongBoTaiKhoanTuHoSo, nhomQuanLyHoSo, thuHoiQuyenNghiViec, timTaiKhoanKhop, uidQuanLyCua, type TaiKhoanTom } from '../lib/dongBoNhanSu';
import { timVaiTro, useQuyen } from '../lib/phanQuyen';
import { VI_TRI_NHAN_SU, viTriTheoChucVu } from '../lib/vaiTro';
import {
  NHAN_LOAI_HD, NHAN_TRANG_THAI_NV, boUndefined, ngayISO, ngayVN, tien, useCauHinhHCNS, useNhanVien, useXemLuong,
  type HopDong, type LoaiHopDong, type NhanVien,
} from '../lib/hcns';
import { dichNgamDoc } from '../lib/tuDongDich';
import { NhapHoSoExcel } from '../components/NhapHoSoExcel';
import { pbTheoCay, timChucVu, useDanhMucHCNS, type DanhMucHCNS } from '../lib/danhMucHCNS';
import { BangExcel, type CotExcel } from '../components/BangExcel';
import { taiMauExcel } from '../lib/nhapHoSoNhanVien';

/**
 * HỒ SƠ NHÂN VIÊN & HỢP ĐỒNG LAO ĐỘNG
 * Hồ sơ là gốc cho chấm công (mã chấm công), nghỉ phép (quỹ phép theo thâm niên)
 * và bảng lương (lương cơ bản, phụ cấp, mức đóng BH, người phụ thuộc).
 */

const HOM_NAY = ngayISO(new Date());
const congNgay = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return ngayISO(d); };

/** Hợp đồng đang hiệu lực: hợp đồng có ngày bắt đầu gần nhất */
export const hopDongHienTai = (nv: NhanVien): HopDong | undefined =>
  [...(nv.hopDong || [])].sort((a, b) => b.tuNgay.localeCompare(a.tuNgay))[0];

/** Hợp đồng có thời hạn hết trong 30 ngày tới hoặc đã hết mà chưa ký tiếp */
const canhBaoHD = (nv: NhanVien) => {
  if (nv.trangThai === 'nghi_viec') return '';
  const hd = hopDongHienTai(nv);
  if (!hd) return 'Chưa có hợp đồng';
  if (hd.loai === 'khong_xac_dinh' || !hd.denNgay) return '';
  if (hd.denNgay < HOM_NAY) return `Hết hạn ${ngayVN(hd.denNgay)}`;
  if (hd.denNgay <= congNgay(HOM_NAY, 30)) return `Hết hạn ${ngayVN(hd.denNgay)}`;
  return '';
};

const NV_RONG: Omit<NhanVien, 'id'> = {
  maNV: '', maChamCong: '', hoTen: '', gioiTinh: 'nam', ngaySinh: '', cccd: '', sdt: '', email: '', diaChi: '',
  phongBan: '', chucVu: '', toSX: '', ngayVaoLam: HOM_NAY, trangThai: 'thu_viec', uid: '',
  loaiLuong: 'thoi_gian', luongCoBan: 0, phuCap: 0, mucDongBH: 0, soBHXH: '', nguoiPhuThuoc: 0,
  nganHang: '', soTaiKhoan: '', hopDong: [], ghiChu: '',
};

const HrEmployeeScreen: React.FC<{ onNavigateToTab?: (tab: string) => void }> = ({ onNavigateToTab }) => {
  const { roles } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { ds, loading } = useNhanVien();
  const ch = useCauHinhHCNS();
  const xemLuong = useXemLuong();

  const [tim, setTim] = useState('');
  const [locPB, setLocPB] = useState('');
  const [locTT, setLocTT] = useState<'con_lam' | 'nghi_viec' | ''>('con_lam');
  const [dangSua, setDangSua] = useState<NhanVien | null>(null);
  const [taiKhoan, setTaiKhoan] = useState<TaiKhoanTom[]>([]);
  const [moDoiChieu, setMoDoiChieu] = useState(false);
  const [dangDongBo, setDangDongBo] = useState(false);
  const [moNhapExcel, setMoNhapExcel] = useState(false);
  const dm = useDanhMucHCNS();
  /* ── Chọn nhiều hồ sơ để xoá (chỉ admin) ── */
  const laAdmin = roles.includes('admin');
  const [chon, setChon] = useState<Set<string>>(new Set());
  const [dangXoa, setDangXoa] = useState(false);
  const doiChon = (id: string) => setChon(x => { const y = new Set(x); if (y.has(id)) y.delete(id); else y.add(id); return y; });
  const quyen = useQuyen();
  // Lời mời tài khoản đang chờ đăng nhập (tạo ở Hệ thống → Nhân sự) theo hồ sơ
  const [loiMoi, setLoiMoi] = useState<Array<{ email: string; nhanVienId?: string }>>([]);
  useEffect(() => onSnapshot(doc(db, 'configs', 'loiMoiNhanSu'), s => setLoiMoi(((s.data() as any)?.ds || [])), () => {}), []);
  const loiMoiCua = (nv: NhanVien) => loiMoi.find(m => m.nhanVienId === nv.id);
  const taoTaiKhoanDuoc = !!onNavigateToTab && quyen.vaiTroGanDuoc.length > 0;
  const taoTaiKhoan = (nv: NhanVien) => { datHoSoChoTaoTK(nv.id); onNavigateToTab?.('users'); };

  useEffect(() => onSnapshot(collection(db, 'users'), s => setTaiKhoan(s.docs.map(d => {
    const u = d.data() as any;
    return {
      uid: d.id, ten: u.ten_that || u.displayName || '', email: u.email || '', roles: u.roles || (u.role ? [u.role] : []),
      quanLyBoi: u.quanLyBoi || '', nhanVienId: u.nhanVienId || '', chucDanh: u.chuc_danh || '',
    };
  })), () => { /* người không có quyền đọc users vẫn dùng được màn */ }), []);

  /* ── Đối chiếu tài khoản app ↔ hồ sơ ── */
  const daGanUid = useMemo(() => new Set(ds.filter(n => n.uid).map(n => n.uid as string)), [ds]);
  const tkCua = (nv: NhanVien) => taiKhoan.find(t => t.uid === nv.uid);
  const goiYKhop = useMemo(() => ds.filter(n => !n.uid && n.trangThai !== 'nghi_viec')
    .map(n => ({ nv: n, tk: timTaiKhoanKhop(n, taiKhoan, daGanUid) })).filter(x => x.tk) as Array<{ nv: NhanVien; tk: TaiKhoanTom }>, [ds, taiKhoan, daGanUid]);
  const tkChuaCoHoSo = taiKhoan.filter(t => !daGanUid.has(t.uid) && !goiYKhop.some(g => g.tk.uid === t.uid) && !t.roles.includes('pending'));
  const nvChuaCoTK = ds.filter(n => !n.uid && n.trangThai !== 'nghi_viec' && !goiYKhop.some(g => g.nv.id === n.id));
  const lechThongTin = ds.filter(n => {
    const t = tkCua(n);
    return t && (t.ten !== n.hoTen || t.chucDanh !== (n.chucVu || '') || t.nhanVienId !== n.id);
  });

  const dongBoTatCa = async () => {
    setDangDongBo(true);
    try {
      for (const g of goiYKhop) {
        await updateDoc(doc(db, 'hrEmployees', g.nv.id), { uid: g.tk.uid });
        await dongBoTaiKhoanTuHoSo({ ...g.nv, uid: g.tk.uid }, undefined, uidQuanLyCua(g.nv, ds) || undefined);
        await capNhatCapDuoi(g.nv, g.tk.uid, ds);
      }
      for (const n of lechThongTin) await dongBoTaiKhoanTuHoSo(n, undefined, uidQuanLyCua(n, ds) || undefined);
      showSuccess(`Đã liên kết ${goiYKhop.length} tài khoản, cập nhật ${lechThongTin.length} tài khoản theo hồ sơ.`);
    } catch (err) {
      console.error(err);
      showError('Không đồng bộ được. Trên hệ thống thật cần quyền sửa hồ sơ người dùng (xem đề xuất rules 3.12).');
    } finally {
      setDangDongBo(false);
    }
  };
  const taoHoSoTuTaiKhoan = (t: TaiKhoanTom) => {
    const ma = maKeTiep();
    setMoDoiChieu(false);
    // Vị trí lấy theo vai trò của tài khoản (bỏ admin), không có thì đối chiếu từ chức danh
    const vt = t.roles.find(r => VI_TRI_NHAN_SU.some(v => v.ma === r)) || viTriTheoChucVu(t.chucDanh);
    setDangSua({ id: '', ...NV_RONG, maNV: ma, maChamCong: String(Number(ma.replace(/\D/g, ''))), hoTen: t.ten, email: t.email,
      chucVu: vt ? timVaiTro(vt)?.tenViet || t.chucDanh : t.chucDanh, viTri: vt, phongBan: '', uid: t.uid });
  };

  const thangNay = HOM_NAY.slice(5, 7);
  const dsLoc = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return ds.filter(nv =>
      (!t || `${nv.maNV} ${nv.hoTen} ${nv.sdt} ${nv.chucVu} ${nv.cccd}`.toLowerCase().includes(t)) &&
      (!locPB || nv.phongBan === locPB) &&
      (!locTT || (locTT === 'con_lam' ? nv.trangThai !== 'nghi_viec' : nv.trangThai === 'nghi_viec')));
  }, [ds, tim, locPB, locTT]);

  // Bỏ chọn hồ sơ đã bị xoá / không còn
  useEffect(() => { setChon(x => { const con = new Set(ds.map(n => n.id)); const y = new Set([...x].filter(id => con.has(id))); return y.size === x.size ? x : y; }); }, [ds]);
  const chonTrongLoc = dsLoc.filter(n => chon.has(n.id)).length;
  const xoaNhieu = () => {
    const dsXoa = ds.filter(n => chon.has(n.id));
    if (!dsXoa.length) return;
    const coTK = dsXoa.filter(n => n.uid).length;
    const conLamX = dsXoa.filter(n => n.trangThai !== 'nghi_viec').length;
    showConfirm({
      title: `Xoá ${dsXoa.length} hồ sơ nhân viên`,
      message: `Xoá hẳn ${dsXoa.length} hồ sơ (${dsXoa.slice(0, 5).map(n => `${n.maNV} ${n.hoTen}`).join(', ')}${dsXoa.length > 5 ? `, … +${dsXoa.length - 5}` : ''})?`
        + `${conLamX ? ` ${conLamX} người đang làm / thử việc — nên chuyển "Nghỉ việc" để giữ lịch sử chấm công, lương.` : ''}`
        + `${coTK ? ` ${coTK} hồ sơ đã liên kết tài khoản app: tài khoản vẫn giữ nguyên, chỉ bỏ liên kết.` : ''} Không hoàn tác được.`,
      onConfirm: async () => {
        setDangXoa(true);
        try {
          for (let i = 0; i < dsXoa.length; i += 400) {
            const b = writeBatch(db);
            dsXoa.slice(i, i + 400).forEach(n => b.delete(doc(db, 'hrEmployees', n.id)));
            await b.commit();
          }
          setChon(new Set());
          showSuccess(`Đã xoá ${dsXoa.length} hồ sơ nhân viên.`);
        } catch (err) { console.error(err); showError('Không xoá được. Trên hệ thống thật chỉ admin được xoá hồ sơ nhân viên.'); }
        finally { setDangXoa(false); }
      },
    });
  };

  /** Trạng thái tài khoản app của hồ sơ (chữ — để lọc / sắp xếp) */
  const ttTaiKhoan = (nv: NhanVien) => {
    const t = tkCua(nv);
    if (t) return t.roles.includes('pending') ? 'Có TK · chưa có quyền' : 'Đã liên kết';
    if (nv.uid) return 'Tài khoản đã bị xoá';
    if (goiYKhop.some(g => g.nv.id === nv.id)) return 'Có TK khớp · chờ đồng bộ';
    if (loiMoiCua(nv)) return 'Đã mời · chờ đăng nhập';
    if (nv.trangThai === 'nghi_viec') return '—';
    return 'Chưa có tài khoản';
  };
  const cotBang: CotExcel<NhanVien>[] = [
    { k: 'maNV', ten: 'Mã NV', rong: 96, gt: nv => nv.maNV, hien: nv => <span className="font-black text-indigo-700">{nv.maNV}</span> },
    { k: 'hoTen', ten: 'Họ tên', rong: 190, gt: nv => nv.hoTen, hien: nv => (
      <span className="font-bold text-slate-800 inline-flex items-center gap-1">{nv.hoTen}
        {nv.ngaySinh?.slice(5, 7) === thangNay && nv.trangThai !== 'nghi_viec' && <span title={`Sinh nhật ${ngayVN(nv.ngaySinh).slice(0, 5)}`}><Cake size={12} className="text-pink-500" /></span>}
      </span>) },
    { k: 'maCC', ten: 'Mã CC', rong: 84, gt: nv => nv.maChamCong || '', canh: 'giua' },
    { k: 'gioiTinh', ten: 'Giới tính', rong: 92, gt: nv => (nv.gioiTinh === 'nu' ? 'Nữ' : 'Nam'), loc: 'chon', canh: 'giua' },
    { k: 'ngaySinh', ten: 'Ngày sinh', rong: 108, gt: nv => nv.ngaySinh || '', ngay: true, canh: 'giua' },
    { k: 'sdt', ten: 'SĐT', rong: 112, gt: nv => nv.sdt || '' },
    { k: 'email', ten: 'Email', rong: 190, gt: nv => nv.email || '' },
    { k: 'phongBan', ten: 'Phòng ban', rong: 130, gt: nv => nv.phongBan || '', loc: 'chon' },
    { k: 'chucVu', ten: 'Chức vụ', rong: 180, gt: nv => nv.chucVu || '', loc: 'chon' },
    { k: 'toSX', ten: 'Tổ', rong: 90, gt: nv => nv.toSX || '', loc: 'chon' },
    { k: 'ngayVao', ten: 'Ngày vào', rong: 108, gt: nv => nv.ngayVaoLam || '', ngay: true, canh: 'giua' },
    { k: 'trangThai', ten: 'Trạng thái', rong: 100, gt: nv => (NHAN_TRANG_THAI_NV[nv.trangThai] || NHAN_TRANG_THAI_NV.dang_lam).text, loc: 'chon', canh: 'giua',
      hien: nv => { const tt = NHAN_TRANG_THAI_NV[nv.trangThai] || NHAN_TRANG_THAI_NV.dang_lam; return <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${tt.cls}`}>{tt.text}</span>; } },
    { k: 'loaiHD', ten: 'Loại HĐ', rong: 170, gt: nv => { const hd = hopDongHienTai(nv); return hd ? NHAN_LOAI_HD[hd.loai] : '(Chưa có)'; }, loc: 'chon' },
    { k: 'hdDen', ten: 'HĐ đến ngày', rong: 150, gt: nv => hopDongHienTai(nv)?.denNgay || '', ngay: true,
      hien: nv => { const hd = hopDongHienTai(nv); const cb = canhBaoHD(nv); return cb ? <span className="text-rose-600 font-black inline-flex items-center gap-1"><AlertTriangle size={11} /> {cb}</span> : (hd?.denNgay ? ngayVN(hd.denNgay) : ''); } },
    { k: 'soBHXH', ten: 'Số BHXH', rong: 110, gt: nv => nv.soBHXH || '' },
    { k: 'taiKhoan', ten: 'Tài khoản app', rong: 200, gt: ttTaiKhoan, loc: 'chon',
      hien: nv => {
        const t = tkCua(nv);
        if (t) return <span className="inline-flex items-center gap-1 text-slate-700"><Link2 size={11} className="text-emerald-600 shrink-0" /> {t.email}</span>;
        const v = ttTaiKhoan(nv);
        if (v === 'Chưa có tài khoản' && taoTaiKhoanDuoc) return (
          <button onClick={e => { e.stopPropagation(); taoTaiKhoan(nv); }} title="Sang Hệ thống → Nhân sự để tạo tài khoản và phân quyền cho hồ sơ này"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-indigo-200 text-[10px] font-black text-indigo-700 hover:bg-indigo-100 cursor-pointer"><UserPlus size={11} /> Tạo tài khoản</button>);
        return <span className={`text-[11px] font-bold ${v === 'Tài khoản đã bị xoá' ? 'text-rose-600' : v === '—' ? 'text-slate-400' : 'text-amber-700'}`}>{v}</span>;
      } },
    ...(xemLuong ? [
      { k: 'luong', ten: 'Lương cơ bản', rong: 120, gt: (nv: NhanVien) => Number(nv.luongCoBan) || 0, hien: (nv: NhanVien) => tien(nv.luongCoBan), canh: 'phai' as const, loc: false as const, tong: true, dinhDangTong: tien },
      { k: 'phuCap', ten: 'Phụ cấp', rong: 110, gt: (nv: NhanVien) => Number(nv.phuCap) || 0, hien: (nv: NhanVien) => tien(nv.phuCap), canh: 'phai' as const, loc: false as const, tong: true, dinhDangTong: tien },
    ] : []),
  ];

  const conLam = ds.filter(n => n.trangThai !== 'nghi_viec');
  const thongKe = [
    ['Đang làm việc', conLam.filter(n => n.trangThai === 'dang_lam').length, 'text-emerald-600'],
    ['Thử việc', conLam.filter(n => n.trangThai === 'thu_viec').length, 'text-amber-600'],
    ['Hợp đồng cần xử lý', conLam.filter(n => canhBaoHD(n)).length, 'text-rose-600'],
    ['Sinh nhật tháng này', conLam.filter(n => n.ngaySinh?.slice(5, 7) === thangNay).length, 'text-indigo-600'],
  ] as const;

  const maKeTiep = () => {
    const max = ds.reduce((m, n) => Math.max(m, Number(n.maNV.replace(/\D/g, '')) || 0), 0);
    return `NV${String(max + 1).padStart(3, '0')}`;
  };

  const moThem = () => {
    const ma = maKeTiep();
    setDangSua({ id: '', ...NV_RONG, maNV: ma, maChamCong: String(Number(ma.replace(/\D/g, ''))) });
  };

  const xuatExcel = () => {
    const rows: any[][] = [
      ['DANH SÁCH NHÂN VIÊN'], [`Ngày xuất: ${ngayVN(HOM_NAY)}`], [],
      ['Mã NV', 'Mã chấm công', 'Họ tên', 'Giới tính', 'Ngày sinh', 'CCCD', 'SĐT', 'Email', 'Phòng ban', 'Chức vụ', 'Tổ',
        'Ngày vào làm', 'Trạng thái', 'Loại HĐ', 'HĐ đến ngày', 'Số BHXH',
        ...(xemLuong ? ['Lương cơ bản', 'Phụ cấp', 'Mức đóng BH', 'Người phụ thuộc'] : [])],
      ...dsLoc.map(nv => {
        const hd = hopDongHienTai(nv);
        return [nv.maNV, nv.maChamCong, nv.hoTen, nv.gioiTinh === 'nu' ? 'Nữ' : 'Nam', ngayVN(nv.ngaySinh), nv.cccd, nv.sdt,
          nv.email, nv.phongBan, nv.chucVu, nv.toSX, ngayVN(nv.ngayVaoLam), NHAN_TRANG_THAI_NV[nv.trangThai]?.text,
          hd ? NHAN_LOAI_HD[hd.loai] : '', hd?.denNgay ? ngayVN(hd.denNgay) : '', nv.soBHXH,
          ...(xemLuong ? [nv.luongCoBan, nv.phuCap, nv.mucDongBH, nv.nguoiPhuThuoc] : [])];
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[3].map((_: any, i: number) => ({ wch: i === 2 ? 24 : 14 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Nhan vien');
    XLSX.writeFile(wb, `Danh-sach-nhan-vien-${HOM_NAY}.xlsx`);
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {moNhapExcel && <NhapHoSoExcel ds={ds} phongBan={ch.phongBan} dm={dm} onClose={() => setMoNhapExcel(false)} />}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Users className="text-indigo-600" size={24} /> Hồ Sơ Nhân Viên
          </h1>
          <p className="text-xs text-slate-500 mt-1">Thông tin cá nhân, công việc, hợp đồng lao động và bảo hiểm — gốc cho chấm công và bảng lương</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setMoDoiChieu(true)} title="Đối chiếu tài khoản đăng nhập app với hồ sơ nhân viên"
            className="flex items-center gap-1.5 px-3 py-2.5 border border-indigo-600 text-indigo-700 rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
            <RefreshCw size={14} /> Đồng bộ tài khoản{(goiYKhop.length + lechThongTin.length + tkChuaCoHoSo.length) > 0 && ` (${goiYKhop.length + lechThongTin.length + tkChuaCoHoSo.length})`}
          </button>
          <button onClick={() => taiMauExcel(ch.phongBan, dm)} title="Tải file Excel mẫu hồ sơ nhân viên (kèm hướng dẫn, danh mục)"
            className="flex items-center gap-1.5 px-3 py-2.5 border border-slate-300 text-slate-700 rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer">
            <FileSpreadsheet size={14} /> Mẫu Excel
          </button>
          <button onClick={() => setMoNhapExcel(true)} title="Nhập hàng loạt hồ sơ từ file Excel theo mẫu"
            className="flex items-center gap-1.5 px-3 py-2.5 border border-indigo-600 text-indigo-700 rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
            <Upload size={14} /> Nhập từ Excel
          </button>
          <button onClick={xuatExcel} disabled={dsLoc.length === 0}
            className="flex items-center gap-1.5 px-3 py-2.5 border border-emerald-600 text-emerald-700 rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-emerald-100 cursor-pointer disabled:opacity-40">
            <Download size={14} /> Xuất Excel
          </button>
          <button onClick={moThem}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
            <Plus size={14} /> Thêm nhân viên
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {thongKe.map(([n, v, m]) => (
          <div key={n} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div>
            <div className={`text-xl font-black mt-1 ${v ? m : 'text-slate-300'}`}>{v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm mã, tên, SĐT, CCCD…"
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600" />
          </div>
          <select value={locPB} onChange={e => setLocPB(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600">
            <option value="">Tất cả phòng ban</option>
            {ch.phongBan.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={locTT} onChange={e => setLocTT(e.target.value as any)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600">
            <option value="con_lam">Đang làm & thử việc</option>
            <option value="nghi_viec">Đã nghỉ việc</option>
            <option value="">Tất cả</option>
          </select>
        </div>

        {laAdmin && chon.size > 0 && (
          <div className="px-4 py-2.5 border-b border-rose-200 bg-rose-100 flex items-center gap-3 flex-wrap">
            <span className="text-sm font-black text-rose-800">Đã chọn {chon.size} hồ sơ{chonTrongLoc < chon.size ? ` (${chon.size - chonTrongLoc} ngoài bộ lọc hiện tại)` : ''}</span>
            <button onClick={() => setChon(new Set())} className="text-[11px] font-black text-slate-600 hover:underline cursor-pointer">Bỏ chọn</button>
            <button onClick={xoaNhieu} disabled={dangXoa}
              className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-rose-700 cursor-pointer disabled:bg-slate-300">
              {dangXoa ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Xoá {chon.size} hồ sơ
            </button>
          </div>
        )}
        {loading ? (
          <div className="py-16 flex items-center justify-center text-slate-400"><Loader2 className="animate-spin mr-2" size={18} /> Đang tải…</div>
        ) : dsLoc.length === 0 ? (
          <div className="py-16 text-center px-4">
            <UserRound size={40} className="mx-auto mb-3 text-slate-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">{ds.length ? 'Không có nhân viên phù hợp' : 'Chưa có nhân viên nào'}</p>
            {!ds.length && <p className="text-xs text-slate-500 mt-1">Bấm "Thêm nhân viên" để tạo hồ sơ đầu tiên.</p>}
          </div>
        ) : (
          <BangExcel<NhanVien>
            dong={dsLoc} khoa={nv => nv.id} coDinh={2} onMo={nv => setDangSua(nv)}
            chon={laAdmin ? { ids: chon, doi: doiChon, datNhieu: (ids, c) => setChon(x => { const y = new Set(x); ids.forEach(id => (c ? y.add(id) : y.delete(id))); return y; }) } : undefined}
            cot={cotBang}
          />
        )}
      </div>

      {moDoiChieu && (
        <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setMoDoiChieu(false)} />
          <div className="relative bg-white w-full max-h-full overflow-y-auto rounded-lg border border-slate-200 shadow-2xl cua-so-lon">
            <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between z-10">
              <div>
                <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><RefreshCw size={18} className="text-indigo-600" /> Đồng bộ tài khoản ↔ hồ sơ</h3>
                <p className="text-[11px] text-slate-500">{taiKhoan.length} tài khoản app · {ds.length} hồ sơ nhân viên · {daGanUid.size} đã liên kết</p>
              </div>
              <button onClick={() => setMoDoiChieu(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              {[
                { ten: 'Sẽ liên kết tự động (trùng email hoặc trùng họ tên)', ds: goiYKhop.map(g => ({ k: g.nv.id, trai: `${g.nv.maNV} · ${g.nv.hoTen}`, phai: `${g.tk.ten} · ${g.tk.email}` })), mau: 'text-indigo-700' },
                { ten: 'Sẽ cập nhật tài khoản theo hồ sơ (họ tên, chức vụ khác nhau)', ds: lechThongTin.map(n => { const t = tkCua(n)!; return { k: n.id, trai: `${n.maNV} · ${n.hoTen} · ${n.chucVu || '—'}`, phai: `đang là: ${t.ten} · ${t.chucDanh || '—'}` }; }), mau: 'text-amber-700' },
              ].map(nhom => (
                <div key={nhom.ten} className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className={`px-3 py-2 bg-slate-100 text-[10px] font-black uppercase tracking-widest ${nhom.mau}`}>{nhom.ten} ({nhom.ds.length})</div>
                  {nhom.ds.length === 0 ? <div className="px-3 py-2 text-[11px] text-slate-400">Không có.</div> : nhom.ds.map(x => (
                    <div key={x.k} className="px-3 py-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-1 text-xs">
                      <span className="font-bold text-slate-800 sm:w-1/2">{x.trai}</span><span className="text-slate-500">→ {x.phai}</span>
                    </div>
                  ))}
                </div>
              ))}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 text-[10px] font-black uppercase tracking-widest text-rose-700">Tài khoản đang dùng app nhưng chưa có hồ sơ nhân viên ({tkChuaCoHoSo.length})</div>
                {tkChuaCoHoSo.length === 0 ? <div className="px-3 py-2 text-[11px] text-slate-400">Không có.</div> : tkChuaCoHoSo.map(t => (
                  <div key={t.uid} className="px-3 py-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <span><b className="text-slate-800">{t.ten || t.email}</b> <span className="text-slate-500">· {t.email}{t.chucDanh ? ` · ${t.chucDanh}` : ''}</span></span>
                    <button onClick={() => taoHoSoTuTaiKhoan(t)} className="px-2 py-1 rounded-lg border border-indigo-200 text-[10px] font-black text-indigo-700 hover:bg-indigo-100 cursor-pointer shrink-0">Tạo hồ sơ</button>
                  </div>
                ))}
              </div>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-600">Nhân viên chưa có tài khoản app ({nvChuaCoTK.length})</div>
                {nvChuaCoTK.length === 0 ? <div className="px-3 py-2 text-[11px] text-slate-400">Không có.</div> : (
                  <div className="px-3 py-2 border-t border-slate-100 text-xs text-slate-600">
                    {nvChuaCoTK.map(n => `${n.maNV} ${n.hoTen}`).join(' · ')}
                    <div className="text-[11px] text-slate-500 mt-1">Người này đăng nhập Google lần đầu (đúng email trong hồ sơ) rồi bấm Đồng bộ là tự liên kết. Có thể mời trước ở Quản lý người dùng.</div>
                  </div>
                )}
              </div>
            </div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setMoDoiChieu(false)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
              <button onClick={dongBoTatCa} disabled={dangDongBo || (goiYKhop.length + lechThongTin.length) === 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangDongBo && <Loader2 size={14} className="animate-spin" />} Đồng bộ ({goiYKhop.length + lechThongTin.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {dangSua && (
        <SuaNhanVien
          nv={dangSua} dsNV={ds} phongBan={ch.phongBan} dm={dm} onMoDanhMuc={onNavigateToTab ? () => onNavigateToTab('hr-catalog') : undefined} taiKhoan={taiKhoan} xemLuong={xemLuong}
          laAdmin={laAdmin} onClose={() => setDangSua(null)}
          onLuu={async (dl) => {
            const trung = ds.find(n => n.id !== dl.id && (n.maNV === dl.maNV || (dl.maChamCong && n.maChamCong === dl.maChamCong)));
            if (trung) { showError(`Mã NV hoặc mã chấm công trùng với ${trung.hoTen}.`, 'Trùng mã'); return false; }
            try {
              const { id, createdAt: _c, ...con } = dl as any;
              const luu = boUndefined(con);
              let idMoi = id;
              if (id) await updateDoc(doc(db, 'hrEmployees', id), luu);
              else idMoi = (await addDoc(collection(db, 'hrEmployees'), { ...luu, createdAt: serverTimestamp() })).id;
              dichNgamDoc('hrEmployees', luu);
              const cu = ds.find(n => n.id === id);
              // Đồng bộ sang tài khoản app: họ tên, chức vụ, phòng ban, SĐT, mã NV, quản lý trực tiếp (theo hồ sơ quản lý)
              try {
                await dongBoTaiKhoanTuHoSo({ ...dl, id: idMoi }, cu?.uid, dl.uid ? uidQuanLyCua(dl, ds) : undefined, cu?.viTri);
                if (dl.uid) await capNhatCapDuoi({ id: idMoi }, dl.uid, ds);
              } catch (e) { console.warn('Không đồng bộ được tài khoản:', e); }
              showSuccess(`Đã lưu hồ sơ ${dl.hoTen}${dl.uid ? ' · đã cập nhật tài khoản app' : ''}.`);
              if (dl.uid && dl.trangThai === 'nghi_viec' && cu?.trangThai !== 'nghi_viec') {
                const t = taiKhoan.find(x => x.uid === dl.uid);
                if (t && !t.roles.includes('pending') && !t.roles.includes('admin')) showConfirm({
                  title: 'Thu hồi quyền tài khoản',
                  message: `${dl.hoTen} đã nghỉ việc. Thu hồi toàn bộ quyền của tài khoản ${t.email}? Tài khoản về trạng thái chờ phân quyền, lịch sử vẫn giữ.`,
                  onConfirm: async () => { try { await thuHoiQuyenNghiViec(dl.uid!); showSuccess('Đã thu hồi quyền.'); } catch { showError('Không thu hồi được quyền.'); } },
                });
              }
              return true;
            } catch (err) {
              console.error('Lỗi lưu nhân viên:', err);
              showError('Không lưu được hồ sơ.');
              return false;
            }
          }}
          onXoa={(nv) => showConfirm({
            title: 'Xoá hồ sơ', message: `Xoá hẳn hồ sơ ${nv.hoTen}? Nên dùng "Nghỉ việc" để giữ lịch sử chấm công và lương.`,
            onConfirm: async () => {
              try { await deleteDoc(doc(db, 'hrEmployees', nv.id)); showSuccess('Đã xoá hồ sơ.'); setDangSua(null); }
              catch (err) { console.error(err); showError('Không xoá được.'); }
            },
          })}
        />
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   FORM HỒ SƠ
   ══════════════════════════════════════════════════════════════════ */

const SuaNhanVien: React.FC<{
  nv: NhanVien; dsNV: NhanVien[]; phongBan: string[]; dm: DanhMucHCNS; onMoDanhMuc?: () => void; taiKhoan: TaiKhoanTom[];
  xemLuong: boolean; laAdmin: boolean; onClose: () => void;
  onLuu: (nv: NhanVien) => Promise<boolean>; onXoa: (nv: NhanVien) => void;
}> = ({ nv, dsNV, phongBan, dm, onMoDanhMuc, taiKhoan, xemLuong, laAdmin, onClose, onLuu, onXoa }) => {
  const { showError } = useAlert();
  // Hồ sơ cũ chưa có quanLyNvId: suy ra từ quản lý đang gán ở tài khoản
  const [f, setF] = useState<NhanVien>(() => {
    const qlUid = taiKhoan.find(t => t.uid === nv.uid)?.quanLyBoi;
    const qlNv = nv.quanLyNvId || (qlUid ? dsNV.find(x => x.uid === qlUid)?.id : '') || '';
    // Chức vụ theo Danh mục tổ chức; hồ sơ cũ ghi chức vụ bằng chữ: đối chiếu danh mục / vị trí hệ thống
    const cv = timChucVu(dm, nv.chucVu);
    const vt = nv.viTri || cv?.viTri || viTriTheoChucVu(nv.chucVu);
    return { ...nv, hopDong: [...(nv.hopDong || [])], quanLyNvId: qlNv, viTri: vt, chucVu: cv?.ten || nv.chucVu };
  });
  const [tab, setTab] = useState<'ca_nhan' | 'cong_viec' | 'luong' | 'hop_dong'>('ca_nhan');
  const [dangLuu, setDangLuu] = useState(false);
  const [moDoiMK, setMoDoiMK] = useState(false);
  const tkLienKet = taiKhoan.find(t => t.uid === nv.uid);
  const dat = <K extends keyof NhanVien>(k: K, v: NhanVien[K]) => setF(p => ({ ...p, [k]: v }));

  const luu = async () => {
    if (!f.hoTen.trim()) return showError('Nhập họ tên.', 'Thiếu thông tin');
    if (!f.maNV.trim()) return showError('Nhập mã nhân viên.', 'Thiếu thông tin');
    if (!f.phongBan) { setTab('cong_viec'); return showError('Chọn phòng ban.', 'Thiếu thông tin'); }
    if (!f.viTri) { setTab('cong_viec'); return showError('Chọn chức vụ trong Danh mục tổ chức (chức vụ gắn vị trí hệ thống để phân quyền).', 'Thiếu chức vụ'); }
    setDangLuu(true);
    const ok = await onLuu({
      ...f, hoTen: f.hoTen.trim(), maNV: f.maNV.trim().toUpperCase(), maChamCong: f.maChamCong.trim(),
      ngayNghiViec: f.trangThai === 'nghi_viec' ? (f.ngayNghiViec || ngayISO(new Date())) : '',
    });
    setDangLuu(false);
    if (ok) onClose();
  };

  const themHD = () => {
    const cuoi = hopDongHienTai(f);
    const tu = cuoi?.denNgay ? congNgay(cuoi.denNgay, 1) : f.ngayVaoLam || HOM_NAY;
    const loai: LoaiHopDong = !cuoi ? 'thu_viec' : cuoi.loai === 'thu_viec' ? 'xac_dinh' : 'khong_xac_dinh';
    const den = loai === 'thu_viec' ? congNgay(tu, 59) : loai === 'xac_dinh' ? congNgay(congNgay(tu, 365), -1) : '';
    const so = `${String((f.hopDong?.length || 0) + 1).padStart(2, '0')}/${tu.slice(0, 4)}/HĐLĐ-${f.maNV}`;
    setF(p => ({
      ...p, hopDong: [...p.hopDong, { id: `hd_${Date.now()}`, so, loai, tuNgay: tu, denNgay: den, luong: p.luongCoBan, ghiChu: '' }],
      trangThai: loai === 'thu_viec' ? p.trangThai : p.trangThai === 'thu_viec' ? 'dang_lam' : p.trangThai,
    }));
    setTab('hop_dong');
  };
  const suaHD = (id: string, k: keyof HopDong, v: any) =>
    setF(p => ({ ...p, hopDong: p.hopDong.map(h => (h.id === id ? { ...h, [k]: v } : h)) }));

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhan = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
  const o = (label: string, el: React.ReactNode, rong = false) => (
    <div className={rong ? 'sm:col-span-2' : ''}><label className={nhan}>{label}</label>{el}</div>
  );
  const soInput = (k: keyof NhanVien) => (
    <input type="text" inputMode="numeric" value={(f[k] as number) ? tien(f[k] as number) : ''}
      onChange={e => dat(k, (Number(e.target.value.replace(/\D/g, '')) || 0) as any)} className={`${inputCls} text-right`} />
  );
  const daGanTK = new Set(dsNV.filter(x => x.id !== f.id && x.uid).map(x => x.uid));

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">{nv.id ? f.hoTen || 'Hồ sơ nhân viên' : 'Thêm nhân viên'}</h3>
            <p className="text-[11px] text-slate-500">{f.maNV}{f.phongBan ? ` · ${f.phongBan}` : ''}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="px-5 pt-3 flex gap-1 flex-wrap border-b border-slate-100">
          {([['ca_nhan', 'Cá nhân'], ['cong_viec', 'Công việc'], ...(xemLuong ? [['luong', 'Lương & bảo hiểm']] : []), ['hop_dong', `Hợp đồng (${f.hopDong.length})`]] as [typeof tab, string][]).map(([k, n]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-2 rounded-lg rounded-b-none text-[11px] font-black uppercase tracking-widest cursor-pointer border-b-2 ${
                tab === k ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{n}</button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto">
          {tab === 'ca_nhan' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {o('Họ và tên *', <input value={f.hoTen} onChange={e => dat('hoTen', e.target.value)} className={inputCls} />)}
              {o('Giới tính', <select value={f.gioiTinh} onChange={e => dat('gioiTinh', e.target.value as any)} className={inputCls}><option value="nam">Nam</option><option value="nu">Nữ</option></select>)}
              {o('Ngày sinh', <input type="date" value={f.ngaySinh} onChange={e => dat('ngaySinh', e.target.value)} className={inputCls} />)}
              {o('Số CCCD', <input value={f.cccd} onChange={e => dat('cccd', e.target.value)} className={inputCls} />)}
              {o('Số điện thoại', <input value={f.sdt} onChange={e => dat('sdt', e.target.value)} className={inputCls} />)}
              {o('Email', <input value={f.email} onChange={e => dat('email', e.target.value)} className={inputCls} />)}
              {o('Địa chỉ', <input value={f.diaChi} onChange={e => dat('diaChi', e.target.value)} className={inputCls} />, true)}
              {o('Ghi chú', <textarea rows={2} value={f.ghiChu || ''} onChange={e => dat('ghiChu', e.target.value)} className={inputCls} />, true)}
            </div>
          )}
          {tab === 'cong_viec' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {o('Mã nhân viên *', <input value={f.maNV} onChange={e => dat('maNV', e.target.value)} className={inputCls} />)}
              {o('Mã chấm công (trên máy)', <input value={f.maChamCong} onChange={e => dat('maChamCong', e.target.value)} className={inputCls} placeholder="Khớp với cột mã trong file máy chấm công" />)}
              {o('Phòng ban *', (() => {
                const cay = pbTheoCay(dm);
                const ds = cay.length ? cay.map(p => p.ten) : phongBan;
                return (
                  <select value={f.phongBan} onChange={e => dat('phongBan', e.target.value)} className={inputCls}>
                    <option value="">— Chọn phòng ban —</option>
                    {cay.length ? cay.map(p => <option key={p.id} value={p.ten}>{'— '.repeat(p.sau)}{p.ten}</option>) : ds.map(p => <option key={p} value={p}>{p}</option>)}
                    {f.phongBan && !ds.includes(f.phongBan) && <option value={f.phongBan}>{f.phongBan} (ngoài danh mục)</option>}
                  </select>
                );
              })())}
              {o('Chức vụ *', (() => {
                const idPB = dm.phongBan.find(p => p.ten === f.phongBan)?.id;
                const coPB = new Set(dm.phongBan.map(p => p.id));
                const nhom = [
                  ...(idPB ? [{ ten: f.phongBan, ds: dm.chucVu.filter(c => c.phongBanId === idPB) }] : []),
                  { ten: 'Chức vụ dùng chung', ds: dm.chucVu.filter(c => !c.phongBanId || !coPB.has(c.phongBanId)) },
                  ...dm.phongBan.filter(p => p.id !== idPB).map(p => ({ ten: p.ten, ds: dm.chucVu.filter(c => c.phongBanId === p.id) })),
                ].filter(n => n.ds.length);
                const trongDM = dm.chucVu.some(c => c.ten === f.chucVu);
                return (<>
                  <select value={trongDM ? f.chucVu : ''} onChange={e => {
                    const cv = dm.chucVu.find(c => c.ten === e.target.value);
                    if (!cv) return;
                    const tenPB = dm.phongBan.find(p => p.id === cv.phongBanId)?.ten;
                    setF(p => ({ ...p, chucVu: cv.ten, viTri: cv.viTri, phongBan: p.phongBan || tenPB || '' }));
                  }} className={inputCls}>
                    <option value="">— Chọn chức vụ —</option>
                    {nhom.map(n => (
                      <optgroup key={n.ten} label={n.ten}>
                        {n.ds.map(c => <option key={c.id} value={c.ten}>{c.ten}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {f.viTri && <p className="text-[11px] text-slate-500 mt-1">Vị trí hệ thống (quyền): <b className="text-slate-700">{timVaiTro(f.viTri)?.tenViet || f.viTri}</b></p>}
                  {!trongDM && f.chucVu && <p className="text-[11px] text-amber-700 mt-1">Chức vụ "{f.chucVu}" chưa có trong Danh mục tổ chức — chọn lại hoặc thêm vào danh mục.</p>}
                  {onMoDanhMuc && <button type="button" onClick={onMoDanhMuc} className="text-[11px] font-bold text-indigo-600 hover:underline cursor-pointer mt-1">Quản lý danh mục phòng ban, chức vụ →</button>}
                </>);
              })())}
              {o('Tổ / nhóm', <input value={f.toSX} onChange={e => dat('toSX', e.target.value)} className={inputCls} placeholder="Tổ lắp ráp, Tổ sơn…" />)}
              {o('Ngày vào làm', <input type="date" value={f.ngayVaoLam} onChange={e => dat('ngayVaoLam', e.target.value)} className={inputCls} />)}
              {o('Trạng thái', <select value={f.trangThai} onChange={e => dat('trangThai', e.target.value as any)} className={inputCls}>
                <option value="thu_viec">Thử việc</option><option value="dang_lam">Đang làm</option><option value="nghi_viec">Đã nghỉ việc</option>
              </select>)}
              {f.trangThai === 'nghi_viec' && o('Ngày nghỉ việc', <input type="date" value={f.ngayNghiViec || ''} onChange={e => dat('ngayNghiViec', e.target.value)} className={inputCls} />)}
              {o('Tài khoản đăng nhập app', <>
                <select value={f.uid || ''} onChange={e => {
                  const uid = e.target.value;
                  setF(p => ({ ...p, uid }));
                }} className={inputCls}>
                  <option value="">— Không liên kết —</option>
                  {taiKhoan.filter(t => !daGanTK.has(t.uid)).map(t => <option key={t.uid} value={t.uid}>{t.ten} · {t.email}</option>)}
                </select>
                {laAdmin && f.uid && (
                  <button type="button" onClick={() => setMoDoiMK(true)}
                    className="mt-2 flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 text-indigo-700 text-[11px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
                    <KeyRound size={13} /> Đổi mật khẩu
                  </button>
                )}
                {!laAdmin && <p className="text-[11px] text-slate-500 mt-1">Chỉ admin được đổi mật khẩu.</p>}
              </>)}
              {o('Quản lý trực tiếp', (() => {
                const nhom = nhomQuanLyHoSo(f, dsNV, taiKhoan);
                const daChon = dsNV.find(x => x.id === f.quanLyNvId);
                const conTrongDS = nhom.some(n => n.ds.some(x => x.id === f.quanLyNvId));
                return (
                  <>
                    <select value={f.quanLyNvId || ''} onChange={e => dat('quanLyNvId', e.target.value)} className={inputCls}>
                      <option value="">— Chưa gán —</option>
                      {nhom.map(n => (
                        <optgroup key={n.ten} label={n.ten}>
                          {n.ds.map(x => <option key={x.id} value={x.id}>{x.hoTen} · {x.chucVu || x.phongBan}{x.uid ? '' : ' (chưa có tài khoản)'}</option>)}
                        </optgroup>
                      ))}
                      {daChon && !conTrongDS && <option value={daChon.id}>{daChon.hoTen} · {daChon.chucVu || '—'}</option>}
                    </select>
                    {nhom.length === 0 && <p className="text-[11px] text-amber-700 mt-1">Chưa có hồ sơ CEO / trưởng bộ phận. Tạo hồ sơ cho họ (chức vụ Giám đốc, Trưởng…, Quản lý…) trước.</p>}
                    {daChon && !daChon.uid && <p className="text-[11px] text-slate-500 mt-1">{daChon.hoTen} chưa có tài khoản app — khi có, app tự gán làm quản lý cho tài khoản của nhân viên này.</p>}
                  </>
                );
              })())}
              {!f.uid && (() => {
                const k = timTaiKhoanKhop(f, taiKhoan, daGanTK);
                return k ? (
                  <button onClick={() => setF(p => ({ ...p, uid: k.uid, quanLyNvId: p.quanLyNvId || dsNV.find(x => x.uid === k.quanLyBoi)?.id || '' }))} className="sm:col-span-2 -mt-2 text-left text-[11px] font-black text-indigo-700 cursor-pointer flex items-center gap-1">
                    <Link2 size={12} /> Có tài khoản khớp: {k.ten} · {k.email} — bấm để liên kết
                  </button>
                ) : null;
              })()}
              <p className="sm:col-span-2 text-[11px] text-slate-500 -mt-2">
                Quản lý trực tiếp gán ngay ở hồ sơ, chưa cần tài khoản. Khi tạo tài khoản app cho hồ sơ (Hệ thống → Nhân sự), họ tên, chức vụ, phòng ban, SĐT và quản lý trực tiếp được lấy tự động; nhân viên tự gửi đơn từ "Công việc của tôi".
                Chuyển "Đã nghỉ việc" thì app hỏi thu hồi quyền tài khoản.
              </p>
            </div>
          )}
          {tab === 'luong' && xemLuong && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {o('Hình thức trả lương', <select value={f.loaiLuong} onChange={e => dat('loaiLuong', e.target.value as any)} className={inputCls}>
                <option value="thoi_gian">Theo thời gian (ngày công)</option><option value="san_pham">Theo sản phẩm</option>
              </select>)}
              {o(f.loaiLuong === 'san_pham' ? 'Lương cơ bản (làm căn cứ tăng ca, nghỉ phép)' : 'Lương cơ bản / tháng', soInput('luongCoBan'))}
              {o('Phụ cấp cố định / tháng', soInput('phuCap'))}
              {o('Mức lương đóng BHXH', soInput('mucDongBH'))}
              {o('Số sổ BHXH', <input value={f.soBHXH} onChange={e => dat('soBHXH', e.target.value)} className={inputCls} />)}
              {o('Số người phụ thuộc (giảm trừ thuế)', <input type="number" min={0} value={f.nguoiPhuThuoc} onChange={e => dat('nguoiPhuThuoc', Math.max(0, Number(e.target.value) || 0))} className={inputCls} />)}
              {o('Ngân hàng', <input value={f.nganHang} onChange={e => dat('nganHang', e.target.value)} className={inputCls} />)}
              {o('Số tài khoản', <input value={f.soTaiKhoan} onChange={e => dat('soTaiKhoan', e.target.value)} className={inputCls} />)}
            </div>
          )}
          {tab === 'hop_dong' && (
            <div className="space-y-3">
              {f.hopDong.length === 0 && <p className="text-sm text-slate-500">Chưa có hợp đồng nào.</p>}
              {[...f.hopDong].sort((a, b) => b.tuNgay.localeCompare(a.tuNgay)).map((h, i) => (
                <div key={h.id} className={`rounded-lg border p-3 grid grid-cols-1 sm:grid-cols-6 gap-2 items-end ${i === 0 ? 'border-indigo-300 bg-indigo-100/30' : 'border-slate-200'}`}>
                  <div className="sm:col-span-2"><label className={nhan}>Số hợp đồng {i === 0 && <span className="text-indigo-600">· hiện tại</span>}</label>
                    <input value={h.so} onChange={e => suaHD(h.id, 'so', e.target.value)} className={inputCls} /></div>
                  <div className="sm:col-span-2"><label className={nhan}>Loại</label>
                    <select value={h.loai} onChange={e => suaHD(h.id, 'loai', e.target.value)} className={inputCls}>
                      {Object.entries(NHAN_LOAI_HD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select></div>
                  <div><label className={nhan}>Từ ngày</label><input type="date" value={h.tuNgay} onChange={e => suaHD(h.id, 'tuNgay', e.target.value)} className={inputCls} /></div>
                  <div><label className={nhan}>Đến ngày</label><input type="date" value={h.denNgay} disabled={h.loai === 'khong_xac_dinh'} onChange={e => suaHD(h.id, 'denNgay', e.target.value)} className={`${inputCls} disabled:bg-slate-100`} /></div>
                  {xemLuong && <div className="sm:col-span-2"><label className={nhan}>Lương theo HĐ</label>
                    <input inputMode="numeric" value={h.luong ? tien(h.luong) : ''} onChange={e => suaHD(h.id, 'luong', Number(e.target.value.replace(/\D/g, '')) || 0)} className={`${inputCls} text-right`} /></div>}
                  <div className={xemLuong ? 'sm:col-span-3' : 'sm:col-span-5'}><label className={nhan}>Ghi chú</label>
                    <input value={h.ghiChu || ''} onChange={e => suaHD(h.id, 'ghiChu', e.target.value)} className={inputCls} /></div>
                  <button onClick={() => setF(p => ({ ...p, hopDong: p.hopDong.filter(x => x.id !== h.id) }))}
                    className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end" title="Xoá hợp đồng"><Trash2 size={15} /></button>
                </div>
              ))}
              <button onClick={themHD}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-indigo-300 text-indigo-700 text-[11px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
                <FileSignature size={14} /> Thêm hợp đồng (tự gợi ý loại và thời hạn)
              </button>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-between gap-2">
          <div>
            {nv.id && laAdmin && (
              <button onClick={() => onXoa(nv)} className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">
                <Trash2 size={14} /> Xoá hồ sơ
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={luu} disabled={dangLuu}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu hồ sơ
            </button>
          </div>
        </div>
      </div>
      {moDoiMK && f.uid && tkLienKet && (
        <DoiMatKhauNhanVien hoTen={f.hoTen} email={tkLienKet.email} uid={f.uid} onClose={() => setMoDoiMK(false)} />
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   ADMIN ĐẶT MẬT KHẨU MỚI CHO TÀI KHOẢN CỦA NHÂN VIÊN
   ══════════════════════════════════════════════════════════════════ */
const DoiMatKhauNhanVien: React.FC<{ hoTen: string; email: string; uid: string; onClose: () => void }> = ({ hoTen, email, uid, onClose }) => {
  const { showSuccess, showError } = useAlert();
  const [mk, setMk] = useState(() => sinhMatKhau());
  const [hien, setHien] = useState(true);
  const [dangLuu, setDangLuu] = useState(false);
  const loi = kiemTraMatKhau(mk);
  const inputCls = 'w-full pl-3 pr-10 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  const luu = async () => {
    if (loi) return showError(loi, 'Mật khẩu chưa đạt');
    setDangLuu(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Phiên đăng nhập đã hết. Đăng nhập lại.');
      const r = await fetch('/api/doi-mat-khau', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ uid, matKhau: mk }),
      });
      const j = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => ({} as any)) : null;
      if (!j) throw new Error('Máy chủ chưa bật chức năng đổi mật khẩu: cần chạy bản trên Vercel và khai báo biến FIREBASE_SERVICE_ACCOUNT.');
      if (!r.ok || !j.ok) throw new Error(j.error || 'Không đổi được mật khẩu.');
      showSuccess(`Đã đặt mật khẩu mới cho ${hoTen} (${email}). Mật khẩu: ${mk} — gửi cho nhân viên rồi đóng hộp thoại.`, 'Đã đổi mật khẩu');
      onClose();
    } catch (e: any) {
      showError(e?.message || 'Không đổi được mật khẩu.', 'Không đổi được');
    } finally {
      setDangLuu(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full max-w-md rounded-lg border border-slate-200 shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><KeyRound size={16} className="text-indigo-600" /> Đổi mật khẩu đăng nhập</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{hoTen} · {email}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-3">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mật khẩu mới</label>
            <div className="relative">
              <input type={hien ? 'text' : 'password'} value={mk} onChange={e => setMk(e.target.value)} autoComplete="new-password" className={inputCls} />
              <button type="button" title={hien ? 'Ẩn' : 'Hiện'} onClick={() => setHien(v => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-indigo-700 cursor-pointer">
                {hien ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMk(sinhMatKhau())}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer">Tạo mật khẩu khác</button>
            <button type="button" onClick={() => navigator.clipboard?.writeText(mk).then(() => showSuccess('Đã sao chép mật khẩu.')).catch(() => {})}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer flex items-center gap-1.5"><Copy size={12} /> Sao chép</button>
          </div>
          {loi && <p className="text-[11px] font-bold text-rose-700">{loi}</p>}
          <p className="text-[11px] text-slate-500">Nhân viên đăng nhập bằng email này và mật khẩu mới ngay. Mật khẩu cũ không dùng được nữa.</p>
        </div>
        <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu || !!loi}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
            {dangLuu && <Loader2 size={14} className="animate-spin" />} Đặt mật khẩu mới
          </button>
        </div>
      </div>
    </div>
  );
};

export default HrEmployeeScreen;
