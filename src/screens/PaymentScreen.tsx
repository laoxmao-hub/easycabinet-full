/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import {
  AlertTriangle, Banknote, Building2, CheckCircle2, Copy, Download, FileText, Image as ImageIcon, Loader2,
  Paperclip, Plus, Search, ShieldCheck, Trash2, Truck, Upload, Wallet, X, XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { db } from '../lib/firebase';
import MaVatTuCopy from '../components/MaVatTuCopy';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { taiTepVe as taiTepDungChung } from '../lib/xemTep';
import { soanNoiDungCK } from '../lib/noiDungChuyenKhoan';
import { daThanhToan as daTTHopDong, ganGiaoDich, giaTriHienHanh, hopDongCuaPO, type GiaoDichHD, type HopDong } from '../lib/hopDong';
import { choDuyetHaiBen, daDuyetHaiBen, mienHopDong } from '../lib/trangThaiMuaHang';
import { CLOUDINARY_MAX_FILE_BYTES, hasCloudinaryConfig, uploadFileToCloudinary } from '../lib/cloudinary';
import { useHopThoaiLinkDrive } from '../components/HopThoaiLinkDrive';
import { batBuocHoSoDNTT } from '../lib/banDemo';

/* ---------- Kiểu dữ liệu ---------- */

interface FileDinhKem {
  name: string;
  size: number;
  type?: string;
  /** Đường dẫn tệp trên Cloudinary — dùng để tải về */
  url?: string;
  /** Tệp cũ lưu thẳng nội dung dạng data URL */
  dataUrl?: string;
  publicId?: string;
  uploadedAt?: string;
  uploadedBy?: string;
  /** Hồ sơ "Hợp đồng" lấy thẳng từ mục Hợp Đồng NCC */
  hopDongId?: string;
  /** Tệp xác nhận duyệt 2 bên lưu ở contractFiles */
  contractFileId?: string;
}

/** Thư mục Cloudinary lưu hồ sơ đề nghị thanh toán */
const THU_MUC_HO_SO_TT = 'Home/DNTT';

type LoaiHoSo = 'hopDong' | 'dntt' | 'hoaDon' | 'phieuGiaoHang' | 'hinhNhanHang';

interface PhieuThanhToan {
  id: string;
  soPhieu: string;
  poId: string;
  soPO: string;
  projectCode: string;
  projectName: string;
  supplierCode: string;
  supplierName: string;
  loaiTT: 'tam_ung' | 'con_lai' | 'toan_bo' | 'dot';
  soTien: number;
  tongPO: number;
  hoSo: Partial<Record<LoaiHoSo, FileDinhKem[]>>;
  /** cho_qlda / cho_ceo: ĐNTT thầu phụ / đội chờ Trưởng BP dự án / CEO duyệt (duyệt ở Scope thi công) */
  status: 'draft' | 'ns_ok' | 'cho_qlda' | 'cho_ceo' | 'ceo_ok' | 'scheduled' | 'paid' | 'rejected';
  nsBoi?: string;
  ceoBoi?: string;
  ngayKeHoach?: string;
  ngayThanhToan?: string;
  hinhThuc?: string;
  ketToanBoi?: string;
  lyDoTuChoi?: string;
  ghiChu?: string;
  khoanMuc?: string;
  daHachToan?: boolean;
  hopDongId?: string;
  soHopDong?: string;
  createdAt?: any;
  createdByName?: string;
  /** Công trường tự mua: sinh từ ĐNVT công trường đã qua Trưởng BP dự án + CEO, không có PO */
  nguon?: string;
  soDNVT?: string;
  supplierPhone?: string;
  dong?: Array<{ materialCode: string; materialName: string; quyCach?: string; unit: string; soLuong: number; donGia: number; thanhTien: number }>;
  /** Thầu phụ / đội: lập ở Scope thi công theo phiếu giao khoán (soPO = số GK) */
  soGK?: string; soDNTP?: string; loaiTTTP?: 'tam_ung' | 'dot' | 'quyet_toan'; hanThanhToan?: string;
  nhanTien?: { stk: string; nganHang: string; chuTK: string };
  tep?: Array<{ id: string; name: string; size: number; fileId: string }>;
}

const LOAI_TT: Record<string, string> = {
  tam_ung: 'Tạm ứng',
  con_lai: 'Thanh toán phần còn lại',
  toan_bo: 'Thanh toán toàn bộ',
  dot: 'Thanh toán đợt',
};

const NHAN: Record<string, { text: string; cls: string }> = {
  draft: { text: 'Chờ kiểm soát ngân sách', cls: 'bg-slate-200 text-slate-700' },
  ns_ok: { text: 'Chờ CEO duyệt', cls: 'bg-amber-100 text-amber-700' },
  cho_qlda: { text: 'Chờ Trưởng BP duyệt (Scope thi công)', cls: 'bg-amber-100 text-amber-700' },
  cho_ceo: { text: 'Chờ CEO duyệt (Scope thi công)', cls: 'bg-orange-100 text-orange-700' },
  ceo_ok: { text: 'Chờ lên kế hoạch', cls: 'bg-indigo-100 text-indigo-700' },
  scheduled: { text: 'Đã lên kế hoạch', cls: 'bg-sky-100 text-sky-700' },
  paid: { text: 'Đã thanh toán', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { text: 'Bị từ chối', cls: 'bg-rose-100 text-rose-700' },
};

const NHOM_HO_SO: Array<{ key: LoaiHoSo; ten: string; icon: any }> = [
  { key: 'hopDong', ten: 'Hợp đồng', icon: FileText },
  { key: 'dntt', ten: 'Đề nghị thanh toán (file)', icon: Wallet },
  { key: 'hoaDon', ten: 'Hoá đơn', icon: Banknote },
  { key: 'phieuGiaoHang', ten: 'Phiếu giao hàng (kho xác nhận)', icon: Truck },
  { key: 'hinhNhanHang', ten: 'Hình ảnh nhận hàng', icon: ImageIcon },
];

/**
 * Hồ sơ nào bắt buộc, tuỳ loại thanh toán và hợp đồng của PO:
 *  - Hợp đồng: không bắt buộc khi NCC đã có hợp đồng nguyên tắc, hợp đồng của PO đã lưu bản ký ở Hợp Đồng NCC,
 *    hoặc đơn dưới 20 triệu (không yêu cầu hợp đồng).
 *  - File đề nghị thanh toán: không bắt buộc (có thể có, có thể không).
 *  - Hoá đơn: bắt buộc trừ tạm ứng.
 *  - Phiếu giao hàng + hình nhận hàng: bắt buộc khi thanh toán phần còn lại.
 */
const hoSoBatBuoc = (key: LoaiHoSo, loaiTT: string, hd?: Pick<HopDong, 'phamVi' | 'tep'> | null, mienHD = false): boolean => {
  if (key === 'hopDong') return !mienHD && !(hd && (hd.phamVi === 'nguyen_tac' || (hd.tep || []).length > 0));
  if (key === 'hoaDon') return loaiTT !== 'tam_ung';
  if (key === 'phieuGiaoHang' || key === 'hinhNhanHang') return loaiTT === 'con_lai';
  return false;
};

const tien = (n: number) => (n || 0).toLocaleString('vi-VN');

const PaymentScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  /** Nhân viên mua hàng lập phiếu; ngân sách và CEO duyệt; kế toán chi tiền */
  const quyen = useQuyen();
  /** Lập ĐNTT theo ma trận phê duyệt (bước "ĐNTT — Lập đề nghị thanh toán") */
  const laMuaHang = quyen.duocDuyet('lap_dntt');
  /** Thủ kho / nhân viên thủ kho: lập ĐNTT cho đơn gia công ngoài của xưởng (mua hàng vẫn lập mọi PO) */
  const laThuKho = roles.some(r => ['warehouse_manager', 'vt_nhan_vien_kho'].includes(r))
    || quyen.vaiTro.some(v => ['warehouse_manager', 'vt_nhan_vien_kho'].includes(v));
  /** PO gia công ngoài của xưởng */
  const laPOGCN = (p: any) => p?.phamVi === 'xuong_gcn';
  /** PO này có được lập ĐNTT không: mua hàng lập mọi PO, thủ kho chỉ lập đơn gia công ngoài */
  const duocLapTT = (p: any) => laMuaHang || (laThuKho && laPOGCN(p));
  const laNganSach = quyen.duocDuyet('dntt_ngan_sach');
  const laCEO = quyen.duocDuyet('dntt_ceo');
  const laKeHoachChi = quyen.duocDuyet('dntt_ke_hoach');
  const laChiTien = quyen.duocDuyet('dntt_chi_tien');

  const [ds, setDs] = useState<PhieuThanhToan[]>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');
  const [locTrangThai, setLocTrangThai] = useState('');
  const [chiTiet, setChiTiet] = useState<PhieuThanhToan | null>(null);
  // Đến từ "Công việc của tôi": mở đúng phiếu ĐNTT
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('paymentRequests');
  useEffect(() => {
    if (!moPhieuYC) return;
    const d = ds.find(x => x.id === moPhieuYC);
    if (d) { setChiTiet(d); setKeHoach(d.ngayKeHoach || ''); xongMoPhieuYC(); }
  }, [moPhieuYC, ds, xongMoPhieuYC]);

  const [showForm, setShowForm] = useState(false);
  const [poKhaDung, setPoKhaDung] = useState<any[]>([]);
  const [poChon, setPoChon] = useState('');
  const [loaiTT, setLoaiTT] = useState<PhieuThanhToan['loaiTT']>('tam_ung');
  const [tyLe, setTyLe] = useState(30);
  const [soTien, setSoTien] = useState(0);
  const [hoSoMoi, setHoSoMoi] = useState<Partial<Record<LoaiHoSo, FileDinhKem[]>>>({});
  const [dangTaiFile, setDangTaiFile] = useState(false);
  const [ghiChu, setGhiChu] = useState('');
  const [dangLuu, setDangLuu] = useState(false);

  const [keHoach, setKeHoach] = useState('');
  const [hinhThuc, setHinhThuc] = useState('Chuyển khoản');
  /** Khoản mục hạch toán khi chi tiền, mặc định chi phí vật tư */
  const [khoanMucChi, setKhoanMucChi] = useState('CPNVLNC');

  // Hợp đồng NCC và sổ thu chi: để gắn ĐNTT vào hợp đồng và biết giá trị còn lại
  const [hopDongs, setHopDongs] = useState<HopDong[]>([]);
  const [gdThuChi, setGdThuChi] = useState<GiaoDichHD[]>([]);
  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'contracts'), s => setHopDongs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter((h: any) => h.loai === 'ncc')), () => {});
    const u2 = onSnapshot(collection(db, 'financeTransactions'), s => setGdThuChi(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
    return () => { u1(); u2(); };
  }, []);
  const theoHopDong = useMemo(() => ganGiaoDich(hopDongs, gdThuChi), [hopDongs, gdThuChi]);
  const hopDongCua = (p: { supplierCode?: string; projectCode?: string; hopDongId?: string }) =>
    hopDongCuaPO(hopDongs, { ...p, ngay: new Date().toISOString().slice(0, 10) });

  useEffect(() => {
    const q = query(collection(db, 'paymentRequests'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải phiếu thanh toán:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  /** Đồng bộ bản sao trong hộp chi tiết khi dữ liệu đổi */
  useEffect(() => {
    if (!chiTiet) return;
    const moi = ds.find(d => d.id === chiTiet.id);
    if (moi && JSON.stringify(moi) !== JSON.stringify(chiTiet)) setChiTiet(moi);
  }, [ds, chiTiet]);

  /** PO đã được nhà cung cấp xác nhận mới được lập đề nghị thanh toán */
  /** Toàn bộ PO — để lập ĐNTT theo từng dòng PO và biết trạng thái hợp đồng (bước trước) */
  const [dsPO, setDsPO] = useState<any[]>([]);
  useEffect(() => onSnapshot(collection(db, 'purchaseOrders'), s => setDsPO(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {}), []);
  /** PO đã được NCC xác nhận: trạng thái hợp đồng + số đã đề nghị / đã chi */
  const poCanTT = useMemo(() => dsPO.filter(p => p.status === 'confirmed' || p.status === 'received').map(p => {
    const hd = hopDongs.find(h => (h.poIds || []).includes(p.id)) || hopDongCua(p);
    const phieu = ds.filter(d => d.poId === p.id && d.status !== 'rejected');
    const tong = Number(p.tongTien) || 0;
    const daDN = phieu.reduce((a, d) => a + (d.soTien || 0), 0);
    const daChi = phieu.filter(d => d.status === 'paid').reduce((a, d) => a + (d.soTien || 0), 0);
    // NCC có HĐ nguyên tắc: PO / báo giá phải duyệt 2 bên mới lập ĐNTT
    const cho2Ben = choDuyetHaiBen(p, hopDongs);
    // Đơn dưới 20 triệu không yêu cầu hợp đồng
    const mien = !hd && mienHopDong(p);
    return { p, hd, mien, phieu, tong, daDN, daChi, conLai: Math.max(0, tong - daDN), cho2Ben };
  }).sort((a, b) => Number(!!a.hd || a.mien) - Number(!!b.hd || b.mien) || String(b.p.soPO).localeCompare(String(a.p.soPO))), [dsPO, ds, hopDongs]);

  const moForm = async (poId?: string) => {
    try {
      const snap = await getDocs(query(collection(db, 'purchaseOrders'), where('status', 'in', ['confirmed', 'received'])));
      // Chỉ hiện PO người dùng được lập ĐNTT: thủ kho chỉ thấy đơn gia công ngoài
      setPoKhaDung(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(duocLapTT));
      setPoChon(typeof poId === 'string' ? poId : ''); setLoaiTT('tam_ung'); setTyLe(30); setSoTien(0);
      setHoSoMoi({}); setGhiChu('');
      setShowForm(true);
    } catch (err) {
      console.error('Lỗi tải đơn đặt hàng:', err);
      showError('Không tải được danh sách PO.');
    }
  };

  const poDangChon = useMemo(() => poKhaDung.find(p => p.id === poChon), [poKhaDung, poChon]);
  const hdPO = useMemo(() => (poDangChon ? (hopDongs.find(h => (h.poIds || []).includes(poDangChon.id)) || hopDongCua(poDangChon)) : null), [poDangChon, hopDongs]);
  const hdConLai = hdPO ? giaTriHienHanh(hdPO) - daTTHopDong(hdPO, theoHopDong.get(hdPO.id) || []) : 0;

  useEffect(() => {
    if (!poDangChon) return;
    const tong = Number(poDangChon.tongTien) || 0;
    setSoTien(loaiTT === 'toan_bo' ? tong : Math.round(tong * tyLe / 100));
  }, [poDangChon, loaiTT, tyLe]);

  /** Đính kèm file: tải nội dung lên Cloudinary để tải về được sau này */
  const themFile = async (nhom: LoaiHoSo, files: FileList | null, vaoChiTiet = false) => {
    const arr = Array.from(files || []);
    if (!arr.length) return;
    if (!hasCloudinaryConfig() && arr.every(f => f.size <= CLOUDINARY_MAX_FILE_BYTES)) {
      return showError('Chưa cấu hình Cloudinary — không lưu được nội dung tệp để tải về. Cần VITE_CLOUDINARY_CLOUD_NAME và VITE_CLOUDINARY_UPLOAD_PRESET.', 'Thiếu cấu hình');
    }
    setDangTaiFile(true);
    const moi: FileDinhKem[] = [];
    const loi: string[] = [];
    for (const f of arr) {
      if (f.size > CLOUDINARY_MAX_FILE_BYTES) {
        const link = await xinLink(f);
        if (!link) { loi.push(`${f.name}: chưa có link Drive`); continue; }
        moi.push({
          name: f.name,
          size: f.size,
          type: f.type || '',
          url: link,
          uploadedAt: new Date().toLocaleDateString('vi-VN'),
          uploadedBy: userProfile?.ten_that || user?.displayName || '',
        });
        continue;
      }
      try {
        const up = await uploadFileToCloudinary(f, THU_MUC_HO_SO_TT);
        moi.push({
          name: f.name,
          size: f.size,
          type: f.type || '',
          url: up.url,
          publicId: up.publicId,
          uploadedAt: new Date().toLocaleDateString('vi-VN'),
          uploadedBy: userProfile?.ten_that || user?.displayName || '',
        });
      } catch (err: any) {
        loi.push(err?.message || `Không tải lên được "${f.name}".`);
      }
    }
    setDangTaiFile(false);
    if (loi.length) showError(loi.join('\n'), 'Có tệp không tải lên được');
    if (!moi.length) return;
    if (vaoChiTiet && chiTiet) {
      const capNhat = { ...(chiTiet.hoSo || {}), [nhom]: [...((chiTiet.hoSo || {})[nhom] || []), ...moi] };
      updateDoc(doc(db, 'paymentRequests', chiTiet.id), { hoSo: capNhat })
        .then(() => {
          setChiTiet(c => c && c.id === chiTiet.id ? { ...c, hoSo: capNhat } : c);
          showSuccess(`Đã đính kèm ${moi.length} file.`);
        })
        .catch(err => { console.error('Lỗi đính kèm:', err); showError('Không đính kèm được.'); });
    } else {
      setHoSoMoi(prev => ({ ...prev, [nhom]: [...(prev[nhom] || []), ...moi] }));
    }
  };

  const { xinLink, modal: modalLinkDrive } = useHopThoaiLinkDrive();

  const xoaFile = (nhom: LoaiHoSo, idx: number) =>
    setHoSoMoi(prev => ({ ...prev, [nhom]: (prev[nhom] || []).filter((_, i) => i !== idx) }));

  const luuPhieu = async () => {
    if (!poDangChon) return showError('Chọn đơn đặt hàng cần thanh toán.', 'Thiếu thông tin');
    if (!duocLapTT(poDangChon)) return showError('Chỉ được lập đề nghị thanh toán cho đơn gia công ngoài của xưởng.', 'Không có quyền');
    if (choDuyetHaiBen(poDangChon, hopDongs)) return showError(`${poDangChon.soPO} thuộc hợp đồng nguyên tắc ${hdPO?.soHD || ''} — PO / báo giá phải được bên mua duyệt và NCC xác nhận (duyệt 2 bên) trước khi lập ĐNTT.`, 'Chưa duyệt 2 bên');
    if (!soTien || soTien <= 0) return showError('Số tiền đề nghị phải lớn hơn 0.', 'Sai số tiền');
    // Hồ sơ bắt buộc theo loại thanh toán: tạm ứng không cần hoá đơn; NCC có HĐ nguyên tắc / HĐ đã lưu bản ký không cần đính lại HĐ
    // (tạm thời không chặn — xem BAT_BUOC_HO_SO_DNTT)
    const thieu = NHOM_HO_SO.filter(n => hoSoBatBuoc(n.key, loaiTT, hdPO, !hdPO && !!poDangChon && mienHopDong(poDangChon)) && (hoSoMoi[n.key] || []).length === 0);
    if (batBuocHoSoDNTT() && thieu.length > 0) {
      return showError(`Còn thiếu hồ sơ: ${thieu.map(t => t.ten).join(', ')}.`, loaiTT === 'con_lai' ? 'Thiếu hồ sơ / giao nhận' : 'Thiếu hồ sơ');
    }

    setDangLuu(true);
    try {
      const daCo = await getDocs(query(collection(db, 'paymentRequests'), where('projectCode', '==', poDangChon.projectCode)));
      await addDoc(collection(db, 'paymentRequests'), {
        soPhieu: `DNTT-${poDangChon.projectCode}-${String(daCo.size + 1).padStart(3, '0')}`,
        poId: poDangChon.id,
        soPO: poDangChon.soPO,
        projectCode: poDangChon.projectCode,
        projectName: poDangChon.projectName,
        supplierCode: poDangChon.supplierCode,
        supplierName: poDangChon.supplierName,
        loaiTT,
        soTien,
        tongPO: Number(poDangChon.tongTien) || 0,
        hoSo: hdPO && !(hoSoMoi.hopDong || []).length
          ? { ...hoSoMoi, hopDong: [
            { name: `Hợp đồng ${hdPO.soHD}`, size: 0, uploadedAt: new Date().toLocaleDateString('vi-VN'), uploadedBy: 'Hợp Đồng NCC', hopDongId: hdPO.id },
            ...(daDuyetHaiBen(poDangChon) ? (poDangChon.duyet2Ben.tep || []).map((t: any) => ({
              name: `${poDangChon.duyet2Ben.loai === 'bao_gia' ? 'Báo giá' : 'PO'} duyệt 2 bên — ${t.ten}`, size: 0, uploadedAt: new Date().toLocaleDateString('vi-VN'),
              uploadedBy: `Bên mua: ${poDangChon.duyet2Ben.benMua?.boi || ''} · NCC: ${poDangChon.duyet2Ben.ncc?.nguoi || ''}`, contractFileId: t.id,
            })) : []),
          ] }
          : hoSoMoi,
        ...(daDuyetHaiBen(poDangChon) ? { duyet2Ben: poDangChon.duyet2Ben } : {}),
        ...(hdPO ? { hopDongId: hdPO.id, soHopDong: hdPO.soHD } : {}),
        status: 'draft',
        ghiChu,
        createdAt: serverTimestamp(),
        createdBy: user?.uid || '',
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess('Đã lập đề nghị thanh toán, chuyển kiểm soát ngân sách.');
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu phiếu thanh toán:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const doiTrangThai = async (d: PhieuThanhToan, patch: any, thongBao: string) => {
    try {
      await updateDoc(doc(db, 'paymentRequests', d.id), patch);
      showSuccess(thongBao);
    } catch (err) {
      console.error('Lỗi cập nhật phiếu:', err);
      showError('Không cập nhật được. Vui lòng thử lại.');
    }
  };

  const duyetNganSach = (d: PhieuThanhToan) => showConfirm({
    title: 'Kiểm soát ngân sách duyệt',
    message: `Phiếu ${d.soPhieu} · ${tien(d.soTien)} đ cho ${d.supplierName}. Xác nhận nằm trong ngân sách?`,
    onConfirm: async () => doiTrangThai(d, {
      status: 'ns_ok', nsBoi: userProfile?.ten_that || user?.displayName || '', nsLuc: serverTimestamp(),
    }, `${d.soPhieu} đã qua kiểm soát ngân sách, chờ CEO duyệt.`),
  });

  const duyetCEO = (d: PhieuThanhToan) => {
    if (batBuocHoSoDNTT() && d.loaiTT === 'con_lai') {
      const thieu = NHOM_HO_SO.filter(n => (n.key === 'phieuGiaoHang' || n.key === 'hinhNhanHang') && ((d.hoSo || {})[n.key] || []).length === 0);
      if (thieu.length > 0) {
        return showError(`Thanh toán phần còn lại cần đủ: ${thieu.map(t => t.ten).join(', ')}.`, 'Thiếu hồ sơ giao nhận');
      }
    }
    showConfirm({
      title: 'CEO phê duyệt thanh toán',
      message: `Duyệt chi ${tien(d.soTien)} đ cho ${d.supplierName} theo ${d.soPO}?`,
      onConfirm: async () => doiTrangThai(d, {
        status: 'ceo_ok', ceoBoi: userProfile?.ten_that || user?.displayName || '', ceoLuc: serverTimestamp(),
      }, `${d.soPhieu} đã được CEO duyệt, chuyển kế toán lên kế hoạch.`),
    });
  };

  const tuChoi = (d: PhieuThanhToan) => showConfirm({
    title: 'Từ chối phiếu thanh toán',
    message: `Từ chối ${d.soPhieu}? Phiếu giữ lại để tra cứu.`,
    onConfirm: async () => doiTrangThai(d, {
      status: 'rejected', tuChoiBoi: userProfile?.ten_that || user?.displayName || '',
    }, `Đã từ chối ${d.soPhieu}.`),
  });

  const lenKeHoach = async (d: PhieuThanhToan) => {
    if (!keHoach) return showError('Chọn ngày dự kiến thanh toán.', 'Thiếu ngày');
    await doiTrangThai(d, {
      status: 'scheduled', ngayKeHoach: keHoach, hinhThuc,
      ketToanBoi: userProfile?.ten_that || user?.displayName || '',
    }, `Đã lên kế hoạch chi ${d.soPhieu} vào ${keHoach}.`);
  };

  /** Nội dung chuyển khoản chuẩn: MÃ DỰ ÁN - NCC - MÃ CP + viết tắt loại thanh toán */
  const noiDungCKCua = (d: PhieuThanhToan) => (d as any).noiDungCK || soanNoiDungCK({
    projectCode: d.projectCode,
    ncc: d.supplierCode ? { code: d.supplierCode, name: d.supplierName || '' } : null,
    doiTac: d.supplierName,
    khoanMuc: khoanMucChi,
    ghiChu: `${d.loaiTT === 'tam_ung' ? 'TU' : d.loaiTT === 'con_lai' ? 'TT CL' : 'TT'} ${d.soPO || ''}`,
  });


  const xoaPhieu = (d: PhieuThanhToan) => {
    if (d.status === 'paid') {
      return showError(`${d.soPhieu} đã thanh toán nên không xoá được.`, 'Không thể xoá');
    }
    showConfirm({
      title: 'Xoá phiếu thanh toán',
      message: `Xoá ${d.soPhieu}? Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'paymentRequests', d.id));
          showSuccess(`Đã xoá ${d.soPhieu}.`);
        } catch (err) {
          console.error('Lỗi xoá phiếu:', err);
          showError('Không xoá được.');
        }
      },
    });
  };

  const dsLoc = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return ds.filter(d =>
      (!locTrangThai || d.status === locTrangThai) &&
      (!tu || d.soPhieu?.toLowerCase().includes(tu) || d.soPO?.toLowerCase().includes(tu) ||
        d.supplierName?.toLowerCase().includes(tu) || d.projectCode?.toLowerCase().includes(tu))
    );
  }, [ds, tim, locTrangThai]);

  /** Gom theo dự án để dễ kiểm soát dòng tiền từng công trình */
  const nhomTheoDuAn = useMemo(() => {
    const m = new Map<string, { projectCode: string; projectName: string; ds: PhieuThanhToan[]; tong: number }>();
    dsLoc.forEach(d => {
      const ma = d.projectCode || '(chưa gán)';
      if (!m.has(ma)) m.set(ma, { projectCode: ma, projectName: d.projectName || '', ds: [], tong: 0 });
      const g = m.get(ma)!;
      g.ds.push(d);
      g.tong += d.soTien || 0;
    });
    return Array.from(m.values()).sort((a, b) => a.projectCode.localeCompare(b.projectCode));
  }, [dsLoc]);

  const thongKe = useMemo(() => ({
    choNS: ds.filter(d => d.status === 'draft').length,
    choCEO: ds.filter(d => d.status === 'ns_ok' || d.status === 'cho_ceo').length,
    choChi: ds.filter(d => d.status === 'ceo_ok' || d.status === 'scheduled').length,
    daChi: ds.filter(d => d.status === 'paid').reduce((a, b) => a + (b.soTien || 0), 0),
  }), [ds]);

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  /** Tải nội dung một tệp về máy (dùng chung: data URL đổi sang blob, Cloudinary có đường tải riêng) */
  const taiTepVe = async (url: string, ten: string) => {
    await taiTepDungChung({ ten, url });
  };

  /** Tải tệp hồ sơ về máy: tệp mới có url Cloudinary; tệp lấy từ Hợp đồng NCC / duyệt 2 bên tra ở contractFiles */
  const taiHoSo = async (f: FileDinhKem) => {
    try {
      const trucTiep = String(f.url || f.dataUrl || '');
      if (trucTiep) return await taiTepVe(trucTiep, f.name);
      if (f.contractFileId) {
        const s = await getDoc(doc(db, 'contractFiles', f.contractFileId));
        const d = s.data() as any;
        const url = String(d?.url || d?.dataUrl || '');
        if (url) return await taiTepVe(url, d?.ten || f.name);
      }
      if (f.hopDongId) {
        const hd = hopDongs.find(h => h.id === f.hopDongId);
        const tep = hd?.tep || [];
        let daTai = 0;
        for (const t of tep) {
          const sc = await getDoc(doc(db, 'contractFiles', t.id)).catch(() => null);
          const sd = sc?.data() as any;
          const url = String(t.url || sd?.url || sd?.dataUrl || '');
          if (url) { await taiTepVe(url, t.ten || f.name); daTai++; }
        }
        if (daTai) return;
      }
      // Tệp cũ chỉ lưu tên: thử tìm tệp cùng tên đã lưu ở Hợp đồng NCC (contractFiles) để tải về
      if (f.name) {
        const hdTep = hopDongs.flatMap(h => h.tep || []).find(t => t.ten === f.name);
        if (hdTep) {
          const sc = await getDoc(doc(db, 'contractFiles', hdTep.id)).catch(() => null);
          const sd = sc?.data() as any;
          const url = String(hdTep.url || sd?.url || sd?.dataUrl || '');
          if (url) return await taiTepVe(url, hdTep.ten || f.name);
        }
        const s = await getDocs(query(collection(db, 'contractFiles'), where('ten', '==', f.name), limit(1))).catch(() => null);
        const d = s && !s.empty ? (s.docs[0].data() as any) : null;
        const url = String(d?.url || d?.dataUrl || '');
        if (url) return await taiTepVe(url, d?.ten || f.name);
      }
      showError('Tệp cũ chỉ lưu tên và dung lượng, không có nội dung để tải về.', 'Không có tệp');
    } catch {
      showError(`Không tải được "${f.name}".`, 'Lỗi tải tệp');
    }
  };

  /** Ô đính kèm dùng chung cho biểu mẫu lập và hộp chi tiết */
  const KhoiHoSo = ({ nhom, ds: dsFile, vaoChiTiet, batBuoc }: { nhom: typeof NHOM_HO_SO[number]; ds: FileDinhKem[]; vaoChiTiet?: boolean; batBuoc: boolean }) => (
    <div className="border border-slate-200 rounded-lg p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5">
          <nhom.icon size={13} className="text-slate-500" />
          <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">{nhom.ten}</span>
          {!batBuoc ? <span className="text-[9px] font-black text-slate-400">KHÔNG BẮT BUỘC</span>
            : batBuocHoSoDNTT() ? <span className="text-[9px] font-black text-rose-600">BẮT BUỘC</span>
            : <span className="text-[9px] font-black text-amber-600" title="Theo quy định cần có — tạm thời chưa bắt buộc" data-ho-so-tam-khong-bat-buoc>CẦN CÓ · TẠM CHƯA BẮT BUỘC</span>}
        </div>
        <label className={`flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-600 text-indigo-700 text-[10px] font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer ${dangTaiFile ? 'opacity-50 pointer-events-none' : ''}`}>
          {dangTaiFile ? <Loader2 size={11} className="animate-spin" /> : <Upload size={11} />} {dangTaiFile ? 'Đang tải…' : 'Tải lên'}
          <input type="file" multiple className="hidden" disabled={dangTaiFile}
            onChange={e => {
              const fl = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = '';
              const dt = new DataTransfer();
              fl.forEach(f => dt.items.add(f));
              void themFile(nhom.key, dt.files, vaoChiTiet);
            }} />
        </label>
      </div>
      {dsFile.length === 0 ? (
        <p className="text-[11px] text-slate-400">Chưa có file.</p>
      ) : (
        <div className="space-y-1">
          {dsFile.map((f, i) => {
            const coTheTai = !!(f.url || f.contractFileId || f.hopDongId || f.name);
            return (
              <div key={i} className="flex items-center gap-2 text-[11px] text-slate-600">
                <Paperclip size={11} className="text-slate-400 shrink-0" />
                <button type="button" onClick={() => taiHoSo(f)} disabled={!coTheTai}
                  title={coTheTai ? 'Bấm để tải về' : 'Tệp cũ chỉ lưu tên — không có nội dung để tải về'}
                  className={`truncate flex-1 text-left ${coTheTai ? 'text-indigo-700 hover:underline cursor-pointer' : 'text-slate-400 cursor-not-allowed'}`}>
                  {f.name}
                </button>
                <span className="text-slate-400 shrink-0">{Math.round(f.size / 1024)} KB</span>
                <button type="button" onClick={() => taiHoSo(f)} disabled={!coTheTai}
                  title={coTheTai ? 'Tải về' : 'Tệp cũ chỉ lưu tên — không có nội dung để tải về'}
                  data-tai-ho-so={f.name}
                  className={`p-1 rounded-lg shrink-0 ${coTheTai ? 'text-indigo-700 hover:bg-indigo-100 cursor-pointer' : 'text-slate-300 cursor-not-allowed'}`}>
                  <Download size={12} />
                </button>
                {!vaoChiTiet && (
                  <button onClick={() => xoaFile(nhom.key, i)}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer shrink-0">
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Wallet className="text-indigo-600" size={24} /> Thanh Toán
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Lập ĐNTT theo từng PO đã được nhà cung cấp xác nhận (sau khi có hợp đồng) · ngân sách và CEO duyệt · kế toán lập phiếu chi ở Sổ thu chi
          </p>
        </div>
        {(laMuaHang || laThuKho) && (
          <button onClick={() => moForm()}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0">
            <Plus size={16} /> Lập ĐNTT
          </button>
        )}
      </div>

      {/* Lập ĐNTT theo từng dòng PO — kèm trạng thái bước trước (hợp đồng) */}
      {poCanTT.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
            <Truck size={14} className="text-indigo-600" />
            <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">PO đã được NCC xác nhận · lập ĐNTT theo từng PO ({poCanTT.length})</span>
            <span className="ml-auto text-[10px] font-black text-rose-700">{[poCanTT.filter(x => !x.hd && !x.mien).length ? `${poCanTT.filter(x => !x.hd && !x.mien).length} PO chờ lập hợp đồng` : '', poCanTT.filter(x => x.cho2Ben).length ? `${poCanTT.filter(x => x.cho2Ben).length} PO chờ duyệt 2 bên` : ''].filter(Boolean).join(' · ')}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead className="bg-slate-100">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-2">PO</th>
                  <th className="px-4 py-2">Nhà cung cấp</th>
                  <th className="px-4 py-2">Hợp đồng (bước trước)</th>
                  <th className="px-4 py-2 text-right">Giá trị PO</th>
                  <th className="px-4 py-2 text-right">Đã đề nghị</th>
                  <th className="px-4 py-2 text-right">Đã chi</th>
                  <th className="px-4 py-2">Trạng thái</th>
                  <th className="px-4 py-2 w-28" />
                </tr>
              </thead>
              <tbody>
                {poCanTT.map(x => {
                  const tt = x.p.status === 'received' ? ['Kho đã nhận hàng', 'bg-emerald-100 text-emerald-700']
                    : !x.hd && !x.mien ? ['Chờ làm hợp đồng', 'bg-rose-100 text-rose-700']
                    : x.cho2Ben ? ['Chờ duyệt PO/báo giá 2 bên', 'bg-rose-100 text-rose-700']
                    : x.daChi > 0 ? ['Chờ kho nhận hàng', 'bg-indigo-100 text-indigo-700']
                    : x.phieu.length ? ['Đang xử lý ĐNTT', 'bg-amber-100 text-amber-700'] : ['Chờ thanh toán', 'bg-amber-100 text-amber-700'];
                  return (
                    <tr key={x.p.id} className="border-t border-slate-200 align-top">
                      <td className="px-4 py-2.5"><div className="text-xs font-black text-slate-800">{x.p.soPO}</div><div className="text-[10px] font-black text-indigo-700">{x.p.projectCode}</div>{x.p.phamVi === 'xuong_gcn' && <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded-lg text-[9px] font-black ${x.p.loaiPhieu === 'vat_tu' ? 'bg-amber-100 text-amber-800' : 'bg-violet-100 text-violet-700'}`} data-nhan-gcn-tt>{x.p.loaiPhieu === 'vat_tu' ? 'Vật tư dùng chung · xưởng' : 'Gia công ngoài · xưởng'}</span>}</td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">{x.p.supplierName}</td>
                      <td className="px-4 py-2.5 text-xs">
                        {x.hd ? <span className="text-indigo-700 font-bold">{x.hd.soHD}{x.hd.phamVi === 'nguyen_tac' ? ' · nguyên tắc' : ''}
                          {x.hd.phamVi === 'nguyen_tac' && !(x.hd.poIds || []).includes(x.p.id) && (
                            <span className={`block mt-0.5 w-fit text-[10px] font-black px-1.5 py-0.5 rounded-lg ${x.cho2Ben ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                              {x.cho2Ben ? 'Chờ duyệt PO/báo giá 2 bên' : `✓ ${x.p.duyet2Ben?.loai === 'bao_gia' ? 'Báo giá' : 'PO'} đã duyệt 2 bên`}
                            </span>
                          )}</span>
                          : x.mien ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600" data-mien-hd>Dưới 20 triệu · không cần HĐ</span>
                          : <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">Chưa có HĐ · chờ khâu Hợp đồng</span>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-right font-bold text-slate-800">{tien(x.tong)}</td>
                      <td className="px-4 py-2.5 text-xs text-right text-slate-700">{tien(x.daDN)}<div className="text-[10px] text-slate-400">{x.phieu.length} phiếu</div></td>
                      <td className="px-4 py-2.5 text-xs text-right font-bold text-emerald-700">{tien(x.daChi)}</td>
                      <td className="px-4 py-2.5"><span className={`text-[10px] font-black px-2 py-0.5 rounded-lg whitespace-nowrap ${tt[1]}`}>{tt[0]}</span></td>
                      <td className="px-4 py-2.5 text-right">
                        {duocLapTT(x.p) && (
                          <button onClick={() => moForm(x.p.id)} disabled={(!x.hd && !x.mien) || x.cho2Ben || x.conLai <= 0}
                            title={!x.hd && !x.mien ? 'PO chưa có hợp đồng — chờ khâu Hợp đồng lập (trừ NCC có hợp đồng nguyên tắc)' : x.cho2Ben ? 'NCC có hợp đồng nguyên tắc — PO / báo giá phải được duyệt 2 bên (Hợp Đồng NCC hoặc Đơn Đặt Hàng NCC)' : x.conLai <= 0 ? 'Đã đề nghị đủ giá trị PO' : `Lập ĐNTT cho ${x.p.soPO}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed whitespace-nowrap">
                            <Plus size={11} /> Lập ĐNTT
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { nhan: 'Chờ kiểm soát NS', so: String(thongKe.choNS), mau: 'text-slate-700' },
          { nhan: 'Chờ CEO duyệt', so: String(thongKe.choCEO), mau: 'text-amber-600' },
          { nhan: 'Chờ chi tiền', so: String(thongKe.choChi), mau: 'text-indigo-600' },
          { nhan: 'Đã chi', so: `${tien(thongKe.daChi)} đ`, mau: 'text-emerald-600' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-xl font-black mt-1 ${x.mau}`}>{x.so}</div>
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo số phiếu, số PO, nhà cung cấp hoặc dự án…" className={`${inputCls} pl-9`} />
        </div>
        <select value={locTrangThai} onChange={e => setLocTrangThai(e.target.value)} className={`${inputCls} sm:w-56`}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(NHAN).map(([k, v]) => <option key={k} value={k}>{v.text}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : nhomTheoDuAn.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Wallet size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {ds.length === 0 ? 'Chưa có đề nghị thanh toán' : 'Không tìm thấy'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {ds.length === 0
                ? 'Lập ĐNTT cho các PO đã được nhà cung cấp xác nhận.'
                : 'Thử đổi từ khoá hoặc bỏ bộ lọc.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {nhomTheoDuAn.map(nhom => (
              <div key={nhom.projectCode}>
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black text-indigo-700">{nhom.projectCode}</span>
                    <span className="text-[11px] text-slate-600">{nhom.projectName}</span>
                  </div>
                  <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                    {nhom.ds.length} phiếu · {tien(nhom.tong)} đ
                  </span>
                </div>

                {nhom.ds.map(d => {
                  const n = NHAN[d.status] || NHAN.draft;
                  return (
                    <div key={d.id} onClick={() => { setChiTiet(d); setKeHoach(d.ngayKeHoach || ''); }}
                      title="Bấm để xem chi tiết phiếu"
                      className="px-4 py-3 hover:bg-slate-100 transition-colors flex flex-col lg:flex-row lg:items-center gap-3 border-b border-slate-200 last:border-0 cursor-pointer">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-slate-800">{d.soPhieu}</span>
                          <span className="text-[10px] font-black text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">{d.soPO}</span>
                          <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${n.cls}`}>{n.text}</span>
                          {d.nguon === 'cong_truong_mua' && <span className="text-[10px] font-black text-sky-700 bg-sky-100 px-2 py-0.5 rounded-lg">Công trường tự mua{d.soGK ? ` · ${d.soGK}` : ''}</span>}
                          {d.nguon === 'thau_phu' && <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg">{(d as any).loaiTP === 'cung_ung' ? 'Cung ứng' : 'Thầu phụ / đội'} · {d.soGK}</span>}
                        </div>
                        <div className="text-xs text-slate-600 mt-1 flex items-center gap-1.5 flex-wrap">
                          <Building2 size={12} className="text-slate-400" />
                          <span className="font-bold">{d.supplierName}</span>
                          <span className="text-slate-400">·</span>
                          <span>{LOAI_TT[d.loaiTT]}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-black text-slate-800">{tien(d.soTien)} đ</span>
                          {d.tongPO > 0 && <span className="text-slate-400">/ {tien(d.tongPO)} đ</span>}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Người lập: {d.createdByName || '—'}
                          {d.nsBoi && ` · NS: ${d.nsBoi}`}
                          {d.ceoBoi && ` · CEO: ${d.ceoBoi}`}
                          {d.ngayThanhToan && ` · chi ngày ${d.ngayThanhToan}`}
                        </div>
                      </div>
                      {roles.includes('admin') && d.status !== 'paid' && (
                        <button onClick={e => { e.stopPropagation(); xoaPhieu(d); }} title="Xoá phiếu"
                          className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer shrink-0">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Chi tiết phiếu: hồ sơ, duyệt và chi tiền */}
      {chiTiet && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setChiTiet(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">{chiTiet.soPhieu}</h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  {chiTiet.soPO} · {chiTiet.projectCode} · {chiTiet.supplierName} · người lập {chiTiet.createdByName || '—'}
                </p>
              </div>
              <button onClick={() => setChiTiet(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              {/* Luồng 5 bước */}
              <div className="flex flex-wrap gap-2">
                {[
                  { so: '1', ten: 'Lập ĐNTT', xong: true, ct: chiTiet.createdByName || '' },
                  { so: '2', ten: chiTiet.nguon === 'cong_truong_mua' || chiTiet.nguon === 'thau_phu' ? 'Trưởng BP dự án duyệt' : 'Kiểm soát ngân sách', xong: !!chiTiet.nsBoi, ct: chiTiet.nsBoi || 'chờ duyệt' },
                  { so: '3', ten: 'CEO duyệt', xong: !!chiTiet.ceoBoi, ct: chiTiet.ceoBoi || 'chờ duyệt' },
                  { so: '4', ten: 'Kế hoạch chi', xong: !!chiTiet.ngayKeHoach, ct: chiTiet.ngayKeHoach || 'chưa lên' },
                  { so: '5', ten: 'Đã thanh toán', xong: chiTiet.status === 'paid', ct: chiTiet.ngayThanhToan || 'chưa chi' },
                ].map((b, i) => (
                  <div key={i} className={`flex-1 min-w-[150px] px-3 py-2 rounded-lg border ${
                    b.xong ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200 bg-white'}`}>
                    <div className="flex items-center gap-1.5">
                      <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black ${
                        b.xong ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}`}>{b.so}</span>
                      <span className={`text-[10px] font-black uppercase tracking-tight ${b.xong ? 'text-emerald-800' : 'text-slate-600'}`}>{b.ten}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 pl-5.5 truncate">{b.ct}</div>
                  </div>
                ))}
              </div>

              {/* Số liệu phiếu */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-slate-100 border border-slate-200">
                {[
                  ['Loại thanh toán', LOAI_TT[chiTiet.loaiTT]],
                  ['Số tiền đề nghị', `${tien(chiTiet.soTien)} đ`],
                  [chiTiet.nguon === 'cong_truong_mua' ? 'Giá trị ĐNVT' : chiTiet.nguon === 'thau_phu' ? ((chiTiet as any).loaiTP === 'cung_ung' ? 'Giá trị đơn hàng / thực nhận' : 'Giá trị giao khoán / quyết toán') : 'Giá trị PO', `${tien(chiTiet.tongPO)} đ`],
                  ['Tỷ lệ', chiTiet.tongPO > 0 ? `${Math.round(chiTiet.soTien / chiTiet.tongPO * 100)}%` : '—'],
                ].map(([nhan, giaTri], i) => (
                  <div key={i}>
                    <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">{giaTri}</div>
                  </div>
                ))}
              </div>

              {chiTiet.nguon === 'cong_truong_mua' && (chiTiet.dong || []).length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                    Công trường tự mua theo {chiTiet.soDNVT} · NCC {chiTiet.supplierName}{chiTiet.supplierPhone ? ` · ${chiTiet.supplierPhone}` : ''}
                  </div>
                  <table className="w-full text-left border-collapse min-w-[560px]">
                    <tbody>
                      {(chiTiet.dong || []).map((r, i) => (
                        <tr key={i} className="border-b border-slate-200 last:border-0">
                          <td className="px-3 py-2 text-xs"><div className="font-bold text-slate-700">{r.materialName}</div><div className="text-[10px] text-slate-400"><MaVatTuCopy ma={r.materialCode} iconSize={10} />{r.quyCach ? ` · ${r.quyCach}` : ''}</div></td>
                          <td className="px-3 py-2 text-xs text-right text-slate-600 w-24">{r.soLuong} {r.unit}</td>
                          <td className="px-3 py-2 text-xs text-right text-slate-600 w-28">{tien(r.donGia)}</td>
                          <td className="px-3 py-2 text-xs text-right font-black text-slate-800 w-32">{tien(r.thanhTien)} đ</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {(chiTiet.nguon === 'thau_phu' || (chiTiet.nguon === 'cong_truong_mua' && chiTiet.soGK)) && (
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-100 text-[11px] text-amber-900 space-y-1">
                  <div><b>{({ tam_ung: 'Tạm ứng', dot: 'Thanh toán đợt', quyet_toan: chiTiet.nguon === 'thau_phu' && (chiTiet as any).loaiTP !== 'cung_ung' ? 'Thanh toán quyết toán' : 'Thanh toán còn lại (sau giao nhận)' } as Record<string, string>)[chiTiet.loaiTTTP || ''] || 'Thanh toán'}</b> theo {chiTiet.nguon === 'thau_phu' && (chiTiet as any).loaiTP !== 'cung_ung' ? 'phiếu giao khoán' : 'đơn đặt hàng'} {chiTiet.soGK} ({chiTiet.nguon === 'thau_phu' ? chiTiet.soDNTP : (chiTiet as any).soDNVT}) · lập ở Scope thi công{chiTiet.hanThanhToan ? ` · hạn ${chiTiet.hanThanhToan.split('-').reverse().join('/')}` : ''}</div>
                  {chiTiet.nhanTien?.stk && <div>Nhận tiền: <b>{chiTiet.nhanTien.stk}</b>{chiTiet.nhanTien.nganHang ? ` · ${chiTiet.nhanTien.nganHang}` : ''}{chiTiet.nhanTien.chuTK ? ` · ${chiTiet.nhanTien.chuTK}` : ''}</div>}
                  {(chiTiet.tep || []).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {(chiTiet.tep || []).map(t => (
                        <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
                          className="px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer max-w-[220px] truncate">{t.name}</button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Hồ sơ đính kèm */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {NHOM_HO_SO.map(n => (
                  <KhoiHoSo key={n.key} nhom={n} ds={(chiTiet.hoSo || {})[n.key] || []} vaoChiTiet
                    batBuoc={chiTiet.nguon === 'thau_phu' || chiTiet.soGK ? false : chiTiet.nguon === 'cong_truong_mua' ? n.key === 'hoaDon' : hoSoBatBuoc(n.key, chiTiet.loaiTT, hopDongs.find(h => h.id === chiTiet.hopDongId) || (chiTiet.hopDongId ? { phamVi: 'du_an', tep: [{} as any] } : null), !chiTiet.hopDongId && mienHopDong({ tongTien: chiTiet.tongPO }))} />
                ))}
              </div>

              {chiTiet.loaiTT === 'con_lai' && (
                <div className="flex gap-2 p-3 rounded-lg bg-amber-100 border border-amber-200">
                  <AlertTriangle size={14} className="text-amber-700 shrink-0 mt-0.5" />
                  <span className="text-xs text-amber-800">
                    Thanh toán phần còn lại: cần đủ phiếu giao hàng có xác nhận của kho và hình ảnh nhận hàng trước khi CEO duyệt.
                  </span>
                </div>
              )}

              {/* Thao tác theo từng bước */}
              {chiTiet.status === 'draft' && laNganSach && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-100 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest flex-1">
                    Kiểm soát ngân sách xác nhận
                  </span>
                  <button onClick={() => duyetNganSach(chiTiet)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                    <ShieldCheck size={14} /> Duyệt ngân sách
                  </button>
                  <button onClick={() => tuChoi(chiTiet)}
                    className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                    <XCircle size={14} /> Từ chối
                  </button>
                </div>
              )}

              {chiTiet.status === 'ns_ok' && laCEO && (
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-100 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black text-amber-800 uppercase tracking-widest flex-1">
                    CEO phê duyệt chi {tien(chiTiet.soTien)} đ
                  </span>
                  <button onClick={() => duyetCEO(chiTiet)}
                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                    <CheckCircle2 size={14} /> CEO duyệt
                  </button>
                  <button onClick={() => tuChoi(chiTiet)}
                    className="flex items-center gap-1.5 px-4 py-2 border border-amber-300 text-amber-800 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-amber-200 cursor-pointer">
                    <XCircle size={14} /> Từ chối
                  </button>
                </div>
              )}

              {chiTiet.status === 'ceo_ok' && laKeHoachChi && (
                <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-100 space-y-2">
                  <div className="text-[11px] font-black text-indigo-800 uppercase tracking-widest">
                    Kế toán lên kế hoạch thanh toán
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input type="date" value={keHoach} onChange={e => setKeHoach(e.target.value)} className={inputCls} />
                    <select value={hinhThuc} onChange={e => setHinhThuc(e.target.value)} className={`${inputCls} sm:w-52`}>
                      <option>Chuyển khoản</option>
                      <option>Tiền mặt</option>
                      <option>Uỷ nhiệm chi</option>
                    </select>
                    <button onClick={() => lenKeHoach(chiTiet)}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer shrink-0">
                      Lên kế hoạch
                    </button>
                  </div>
                </div>
              )}

              {chiTiet.status === 'scheduled' && laChiTien && (
                <div className="p-3 rounded-lg border border-sky-200 bg-sky-100 space-y-2">
                  <span className="text-[11px] font-black text-sky-800 uppercase tracking-widest block">
                    Kế hoạch chi {chiTiet.ngayKeHoach} · {chiTiet.hinhThuc}
                  </span>
                  <div className="flex items-start gap-2 bg-white rounded-lg border border-sky-200 px-3 py-2 text-[11px] text-sky-800">
                    <Banknote size={14} className="shrink-0 mt-0.5" />
                    <span>Kế toán lập <b>phiếu chi</b> ở <b>Sổ thu chi</b>, chọn đề nghị {chiTiet.soPhieu}. Lưu phiếu chi xong, ĐNTT tự chuyển <b>Đã thanh toán</b> — không cần xác nhận tay ở đây.</span>
                  </div>
                  {chiTiet.hinhThuc !== 'Tiền mặt' && (
                    <div className="flex items-center gap-2 bg-white rounded-lg border border-sky-200 px-3 py-2">
                      <span className="text-[10px] font-black text-sky-800 uppercase tracking-widest shrink-0">Nội dung CK</span>
                      <span className="font-mono text-xs font-bold text-slate-800 break-all">{noiDungCKCua(chiTiet)}</span>
                      <button onClick={() => navigator.clipboard?.writeText(noiDungCKCua(chiTiet)).then(() => showSuccess('Đã sao chép nội dung chuyển khoản.'))}
                        className="ml-auto p-1.5 rounded-lg text-sky-700 hover:bg-sky-100 cursor-pointer shrink-0" title="Sao chép"><Copy size={13} /></button>
                    </div>
                  )}
                  <p className="text-[10px] text-sky-700">
                    Gõ đúng nội dung CK trên app ngân hàng để ảnh chuyển khoản đọc lại được.
                  </p>
                </div>
              )}

              {chiTiet.status === 'paid' && (
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 text-[11px] text-emerald-800">
                  <b>Đã thanh toán</b> ngày {chiTiet.ngayThanhToan}{(chiTiet as any).phieuChi ? ` · phiếu chi ${(chiTiet as any).phieuChi}` : ''} · {chiTiet.hinhThuc || '—'} · kế toán {chiTiet.ketToanBoi || '—'}
                  {chiTiet.khoanMuc && (
                    <span> · đã hạch toán vào {chiTiet.projectCode} khoản mục {chiTiet.khoanMuc}</span>
                  )}
                </div>
              )}

              {chiTiet.ghiChu && (
                <div className="text-[11px] text-slate-600">Ghi chú: {chiTiet.ghiChu}</div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-between gap-2">
              {roles.includes('admin') && chiTiet.status !== 'paid' ? (
                <button onClick={() => { xoaPhieu(chiTiet); setChiTiet(null); }}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-sm font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer">
                  <Trash2 size={14} /> Xoá phiếu
                </button>
              ) : <span />}
              <button onClick={() => setChiTiet(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* Biểu mẫu lập ĐNTT */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Lập đề nghị thanh toán</h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Theo từng PO đã được nhà cung cấp xác nhận · tạm ứng không cần hoá đơn · NCC có HĐ nguyên tắc không cần đính lại hợp đồng
                </p>
              </div>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                  Đơn đặt hàng (PO) *
                </label>
                <select value={poChon} onChange={e => setPoChon(e.target.value)} className={inputCls}>
                  <option value="">-- Chọn PO đã được NCC xác nhận --</option>
                  {poKhaDung.map(p => (
                    <option key={p.id} value={p.id} disabled={choDuyetHaiBen(p, hopDongs)}>
                      {p.soPO}{p.phamVi === 'xuong_gcn' ? (p.loaiPhieu === 'vat_tu' ? ' [Vật tư dùng chung · xưởng]' : ' [Gia công ngoài · xưởng]') : ''} — {p.supplierName} — {tien(p.tongTien)} đ — {(() => { const h = hopDongs.find(x => (x.poIds || []).includes(p.id)) || hopDongCua(p); return h ? `HĐ ${h.soHD}${h.phamVi === 'nguyen_tac' ? ' (NT)' : ''}` : mienHopDong(p) ? 'DƯỚI 20 TRIỆU · KHÔNG CẦN HĐ' : 'CHƯA CÓ HĐ'; })()}{choDuyetHaiBen(p, hopDongs) ? ' — CHỜ DUYỆT 2 BÊN' : ''}
                    </option>
                  ))}
                </select>
                {poKhaDung.length === 0 && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Chưa có PO nào ở trạng thái NCC đã xác nhận. Cập nhật ở Đơn Đặt Hàng NCC trước.
                  </p>
                )}
              </div>

              {poDangChon && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Loại thanh toán</label>
                      <select value={loaiTT} onChange={e => setLoaiTT(e.target.value as any)} className={inputCls}>
                        {Object.entries(LOAI_TT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tỷ lệ (%)</label>
                      <input type="number" min={0} max={100} value={tyLe} disabled={loaiTT === 'toan_bo'}
                        onChange={e => setTyLe(Number(e.target.value))} className={`${inputCls} disabled:bg-slate-100`} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Số tiền đề nghị</label>
                      <input type="number" min={0} value={soTien} onChange={e => setSoTien(Number(e.target.value))}
                        className={`${inputCls} font-black text-right`} />
                      <p className="text-[10px] text-slate-400 mt-1">Giá trị PO: {tien(Number(poDangChon.tongTien) || 0)} đ</p>
                    </div>
                  </div>

                  {hdPO ? (() => {
                    // HĐ nguyên tắc không có giá trị cố định: không đối chiếu giá trị còn lại
                    const khongGiaTri = hdPO.phamVi === 'nguyen_tac' && giaTriHienHanh(hdPO) <= 0;
                    const vuot = !khongGiaTri && soTien > hdConLai;
                    const cho2 = choDuyetHaiBen(poDangChon, hopDongs);
                    return (
                    <div className={`p-3 rounded-lg border text-xs ${vuot || cho2 ? 'bg-rose-100 border-rose-200 text-rose-800' : 'bg-emerald-100 border-emerald-200 text-emerald-800'}`}>
                      <div className="font-black">Thuộc hợp đồng {hdPO.soHD}{hdPO.phamVi === 'nguyen_tac' ? ' (nguyên tắc)' : ''}</div>
                      <div className="mt-0.5">
                        {khongGiaTri ? 'Hợp đồng nguyên tắc — giá trị theo từng PO' : <>Giá trị {tien(giaTriHienHanh(hdPO))} đ · còn phải trả {tien(hdConLai)} đ</>}
                        {vuot && <b> · đề nghị vượt giá trị còn lại của hợp đồng</b>}
                      </div>
                      <div className="mt-0.5 text-[11px]">
                        {hdPO.phamVi === 'nguyen_tac'
                          ? (daDuyetHaiBen(poDangChon)
                            ? `NCC đã có hợp đồng nguyên tắc ${hdPO.soHD} · ${poDangChon.duyet2Ben.loai === 'bao_gia' ? 'báo giá' : 'PO'} đã duyệt 2 bên (bên mua ${poDangChon.duyet2Ben.benMua?.boi}, NCC ${poDangChon.duyet2Ben.ncc?.nguoi}) — bản xác nhận tự đính vào hồ sơ.`
                            : `NCC đã có hợp đồng nguyên tắc ${hdPO.soHD} — PO / báo giá CHƯA duyệt 2 bên, chưa lập được ĐNTT.`)
                          : (hdPO.tep || []).length > 0
                          ? `Hồ sơ "Hợp đồng" lấy từ bản ký đã lưu ở Hợp Đồng NCC (${(hdPO.tep || []).length} tệp) — không cần đính lại.`
                          : 'Hợp đồng chưa upload bản ký — đính file hợp đồng bên dưới hoặc upload ở Hợp Đồng NCC.'}
                      </div>
                    </div>
                    );
                  })() : mienHopDong(poDangChon) ? (
                    <div className="p-3 rounded-lg border bg-slate-100 border-slate-200 text-xs text-slate-700" data-mien-hd-form>
                      <b>Đơn dưới 20 triệu</b> — không yêu cầu hợp đồng, lập ĐNTT theo PO đã được NCC xác nhận.
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg border bg-amber-100 border-amber-200 text-xs text-amber-800">
                      <b>Bước trước chưa xong:</b> PO {poDangChon.soPO} chưa có hợp đồng NCC (khâu Hợp đồng đang chờ lập). Theo quy trình, ĐNTT lập sau khi có hợp đồng — trường hợp đặc biệt phải đính file hợp đồng bên dưới.
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {NHOM_HO_SO.map(n => (
                      <KhoiHoSo key={n.key} nhom={n} ds={hoSoMoi[n.key] || []} batBuoc={hoSoBatBuoc(n.key, loaiTT, hdPO, !hdPO && !!poDangChon && mienHopDong(poDangChon))} />
                    ))}
                  </div>

                  {loaiTT === 'con_lai' && (
                    <div className="flex gap-2 p-3 rounded-lg bg-amber-100 border border-amber-200">
                      <AlertTriangle size={14} className="text-amber-700 shrink-0 mt-0.5" />
                      <span className="text-xs text-amber-800">
                        {batBuocHoSoDNTT() ? 'Thanh toán phần còn lại bắt buộc có phiếu giao hàng (kho xác nhận) và hình ảnh nhận hàng.' : 'Thanh toán phần còn lại cần có phiếu giao hàng (kho xác nhận) và hình ảnh nhận hàng — tạm thời chưa bắt buộc.'}
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                    <input value={ghiChu} onChange={e => setGhiChu(e.target.value)} className={inputCls} />
                  </div>
                </>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luuPhieu} disabled={dangLuu || !poDangChon}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} Lập phiếu
              </button>
            </div>
          </div>
        </div>
      )}
      {modalLinkDrive}
    </div>
  );
};

export default PaymentScreen;
