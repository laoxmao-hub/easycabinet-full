/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { CalendarRange, FileText, FolderKanban, Layers, Loader2, Paperclip, Factory, HardHat, PenTool, Plus, Search, Trash2, UserCog, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useDanhSachKhachHang } from '../lib/khachHang';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { tienVN } from '../lib/projectCodes';
import { duocXemGiaTri } from '../lib/quyenGiaTri';
import { dongBoGiaTriDuAn, tongBOQDuAn, type NguonGiaTri } from '../lib/giaTriBOQ';
import { DanhSachTepKD, moTaGiaTriBOQ, useDuAnKinhDoanh, type DuAnKD } from '../lib/duAnKinhDoanh';
import { chiDuAnPhuTrach, coVaiTro, phuTrachDuAn, tomTatNhanSu, useTaiKhoanDuAn, type NhanSuDuAn } from '../lib/nhanSuDuAn';
import { khongCanLenh, useMucNhaMayTheoDuAn } from '../lib/canLenhSX';
import { demDuLieuDuAn, moTa, timDuLieuMoCoi, xoaTheoLo, xoaTheoLoBoQua, type DemDuAn, type MoCoi } from '../lib/xoaDuAn';
import ProjectBOQScreen from './ProjectBOQScreen';
import ProjectDocScreen from './ProjectDocScreen';
import ProjectTimelineScreen from './ProjectTimelineScreen';
import { dichNgamDoc } from '../lib/tuDongDich';
import NutHienDuAnCu from '../components/NutHienDuAnCu';
import { useAnDuAnCu, sapXepDuAnTheoNgayTao } from '../lib/duAnCu';

interface HoSoDuAn extends NhanSuDuAn {
  id: string;
  projectCode: string;
  projectName?: string;
  customerCode?: string;
  diaDiem?: string;
  /** Dự án kinh doanh (Sale gửi BOQ, bản vẽ tham khảo) mà dự án này được tạo từ */
  duAnKDId?: string;
  giaTriHopDong?: number;
  /** Giá trị lấy từ mục Hợp đồng khách hàng — không sửa tay ở đây */
  giaTriTuHopDong?: boolean;
  /** Nguồn giá trị hợp đồng: hợp đồng → BOQ chính thức → BOQ Kinh doanh → nhập tay */
  giaTriNguon?: NguonGiaTri;
  soHopDongKH?: string;
  ngayBatDau?: string;
  ngayKetThuc?: string;
  ghiChu?: string;
  isCompleted?: boolean;
  wbsChotBoi?: string;
  wbsChotLuc?: string;
  donHangSXLuc?: string;
  donHangSXNguon?: string;
}

type Tab = 'boq' | 'design' | 'shop' | 'spec' | 'timeline';

const TABS: Array<{ key: Tab; ten: string; icon: any }> = [
  { key: 'boq', ten: 'BOQ', icon: Layers },
  { key: 'design', ten: 'Bản vẽ thiết kế', icon: FileText },
  { key: 'shop', ten: 'Shop drawings', icon: PenTool },
  { key: 'spec', ten: 'Spec vật liệu', icon: Paperclip },
  { key: 'timeline', ten: 'Timeline', icon: CalendarRange },
];

/**
 * moMaDuAn: mã dự án cần mở sẵn khi vào màn (ví dụ bấm từ Dữ Liệu Khách Hàng).
 * Mở xong gọi onDaMo để màn cha xoá yêu cầu, tránh mở lại khi quay về.
 */
/** onXemDonHang: mở chi tiết đơn hàng sản xuất của dự án bên Quản lý sản xuất (không truyền = không có quyền) */
const ProjectRegistryScreen: React.FC<{ moMaDuAn?: string; onDaMo?: () => void; onXemDonHang?: (projectCode: string) => void }> = ({ moMaDuAn, onDaMo, onXemDonHang }) => {
  const mucNhaMayDA = useMucNhaMayTheoDuAn();
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  const canEdit = roles.some(r => ['admin', 'mod_x1', 'mod_x2', 'ceo', 'project_manager', 'project_lead'].includes(r));
  const canDelete = roles.includes('admin');
  /** Giá trị dự án chỉ hiện ở menu Dự án và chỉ với người được phân quyền */
  const xemGiaTri = duocXemGiaTri(roles);

  const [ds, setDs] = useState<HoSoDuAn[]>([]);
  /** QLDA / CHT / GS chỉ thấy dự án mình được phân bổ hoặc tự tạo */
  const gioiHan = chiDuAnPhuTrach(roles);
  const taiKhoan = useTaiKhoanDuAn();
  const dsQLDA = taiKhoan.filter(t => coVaiTro(t, 'project_lead', 'project_manager'));
  const dsCHT = taiKhoan.filter(t => coVaiTro(t, 'site_commander'));
  const dsGS = taiKhoan.filter(t => coVaiTro(t, 'site_supervisor'));
  const tenTK = (uid: string) => taiKhoan.find(t => t.uid === uid)?.ten || '';
  /** Dự án Kinh doanh gửi sang (BOQ + bản vẽ tham khảo), chờ QLDA tạo dự án chính thức */
  const dsKD = useDuAnKinhDoanh();
  const choTaoKD = dsKD.filter(k => k.trangThai === 'cho_qlda');
  const [nguonKD, setNguonKD] = useState<DuAnKD | null>(null);
  const [xemKD, setXemKD] = useState<DuAnKD | null>(null);
  // Đến từ "Công việc của tôi": mở đúng dự án kinh doanh
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('salesProjects');
  useEffect(() => {
    if (!moPhieuYC) return;
    const k = dsKD.find(x => x.id === moPhieuYC);
    if (k) { setXemKD(k); xongMoPhieuYC(); }
  }, [moPhieuYC, dsKD, xongMoPhieuYC]);
  const khachHang = useDanhSachKhachHang();
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');

  /** Tổng BOQ chính thức (KL × đơn giá) của từng dự án — nguồn giá trị hợp đồng khi chưa có hợp đồng */
  const [tongBOQ, setTongBOQ] = useState<Record<string, number>>({});
  /** Số liệu khai báo của từng dự án, dùng cho thanh tiến độ hồ sơ */
  const [soBOQ, setSoBOQ] = useState<Record<string, number>>({});
  const [soHoSo, setSoHoSo] = useState<Record<string, Record<string, number>>>({});
  const [soMoc, setSoMoc] = useState<Record<string, number>>({});

  const [mo, setMo] = useState<HoSoDuAn | null>(null);
  const [tab, setTab] = useState<Tab>('boq');
  const [noiBat, setNoiBat] = useState('');

  useEffect(() => {
    if (!moMaDuAn || ds.length === 0) return;
    const d = ds.find(x => x.projectCode === moMaDuAn);
    if (d) {
      setTim('');
      setNoiBat(d.projectCode);
      setMo(d);
      setTab('boq');
      setTimeout(() => document.getElementById(`du-an-${d.projectCode}`)?.scrollIntoView({ block: 'center' }), 50);
      setTimeout(() => setNoiBat(''), 4000);
    }
    onDaMo?.();
  }, [moMaDuAn, ds]);

  const [showForm, setShowForm] = useState(false);
  const [dangSua, setDangSua] = useState<HoSoDuAn | null>(null);
  const [form, setForm] = useState({
    customerCode: '', projectName: '', projectCode: '',
    diaDiem: '', giaTriHopDong: 0, ngayBatDau: '', ngayKetThuc: '', ghiChu: '',
    qldaUid: '', chtUid: '', gsUid: '',
  });
  const [maTuSua, setMaTuSua] = useState(false);
  const [dangLuu, setDangLuu] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'projectConfigs'),
      snap => {
        setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(d => d.projectCode));
        setLoading(false);
      },
      err => { console.error('Lỗi tải hồ sơ dự án:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);


  /** Đếm số mục đã khai báo ở từng hạng mục để biết hồ sơ đầy đủ tới đâu */
  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'projectBOQ'), snap => {
      const m: Record<string, number> = {};
      const theoDA: Record<string, any[]> = {};
      snap.docs.forEach(d => { const x = d.data() as any; if (x.projectCode) (theoDA[x.projectCode] = theoDA[x.projectCode] || []).push(x); });
      setTongBOQ(Object.fromEntries(Object.entries(theoDA).map(([k, v]) => [k, tongBOQDuAn(v)])));
      snap.docs.forEach(d => {
        const ma = (d.data() as any).projectCode;
        if (ma) m[ma] = (m[ma] || 0) + 1;
      });
      setSoBOQ(m);
    }, err => console.error('Lỗi đếm BOQ:', err));

    const u2 = onSnapshot(collection(db, 'projectDocs'), snap => {
      const m: Record<string, Record<string, number>> = {};
      snap.docs.forEach(d => {
        const x = d.data() as any;
        if (!x.projectCode) return;
        m[x.projectCode] = m[x.projectCode] || {};
        m[x.projectCode][x.loai] = (m[x.projectCode][x.loai] || 0) + 1;
      });
      setSoHoSo(m);
    }, err => console.error('Lỗi đếm hồ sơ:', err));

    const u3 = onSnapshot(collection(db, 'projectTimeline'), snap => {
      const m: Record<string, number> = {};
      snap.docs.forEach(d => {
        const ma = (d.data() as any).projectCode;
        if (ma) m[ma] = (m[ma] || 0) + 1;
      });
      setSoMoc(m);
    }, err => console.error('Lỗi đếm timeline:', err));

    return () => { u1(); u2(); u3(); };
  }, []);

  /** Năm hạng mục khai báo của một dự án, kèm số lượng đã nhập */
  const hangMuc = (ma: string) => [
    { key: 'boq' as Tab, ten: 'BOQ', so: soBOQ[ma] || 0, icon: Layers },
    { key: 'design' as Tab, ten: 'Bản vẽ TK', so: soHoSo[ma]?.design || 0, icon: FileText },
    { key: 'shop' as Tab, ten: 'Shop drawing', so: soHoSo[ma]?.shop || 0, icon: PenTool },
    { key: 'spec' as Tab, ten: 'Spec vật liệu', so: soHoSo[ma]?.spec || 0, icon: Paperclip },
    { key: 'timeline' as Tab, ten: 'Timeline', so: soMoc[ma] || 0, icon: CalendarRange },
  ];

  const sinhMa = (maKH: string, ten: string) => {
    const bo = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd');
    const tat = bo(ten).toUpperCase().split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 4);
    return maKH && tat ? `${maKH}_${tat}` : '';
  };

  const moThem = () => {
    setDangSua(null); setMaTuSua(false); setNguonKD(null);
    setForm({
      customerCode: '', projectName: '', projectCode: '', diaDiem: '', giaTriHopDong: 0, ngayBatDau: '', ngayKetThuc: '', ghiChu: '',
      // Quản lý dự án tự tạo dự án thì mặc định là QLDA của dự án đó
      qldaUid: roles.includes('project_lead') ? (user?.uid || '') : '', chtUid: '', gsUid: '',
    });
    setShowForm(true);
  };

  /** Tạo dự án chính thức từ dự án Kinh doanh gửi sang: điền sẵn khách hàng, tên, địa điểm */
  const moTuKD = (k: DuAnKD) => {
    moThem();
    setNguonKD(k);
    setForm(p => ({ ...p, customerCode: k.customerCode, projectName: k.tenDuAn, diaDiem: k.diaDiem || '', ghiChu: k.ghiChu || '', projectCode: sinhMa(k.customerCode, k.tenDuAn) }));
  };

  /** Dự án có giá trị tự đồng bộ từ hợp đồng / BOQ thì không sửa tay */
  const coNguonTuDong = (d?: HoSoDuAn | null) => !!d && (!!d.giaTriTuHopDong || ['hop_dong', 'boq_du_an', 'boq_kd'].includes(d.giaTriNguon || '') || (tongBOQ[d.projectCode] || 0) > 0);

  /** BOQ chính thức thay đổi (thêm hạng mục, đổi KL / đơn giá) → đồng bộ lại giá trị dự án chưa có hợp đồng */
  useEffect(() => {
    if (!canEdit) return;
    ds.forEach(d => {
      const boq = tongBOQ[d.projectCode] || 0;
      if (d.giaTriTuHopDong || d.giaTriNguon === 'hop_dong') return;
      if (boq > 0 && (d.giaTriHopDong !== boq || d.giaTriNguon !== 'boq_du_an')) dongBoGiaTriDuAn(d.projectCode).catch(() => {});
      if (boq === 0 && d.giaTriNguon === 'boq_du_an') dongBoGiaTriDuAn(d.projectCode).catch(() => {});
    });
  }, [tongBOQ, ds, canEdit]);

  const moSua = (d: HoSoDuAn) => {
    setNguonKD(null);
    setDangSua(d); setMaTuSua(true);
    setForm({
      customerCode: d.customerCode || '', projectName: d.projectName || '', projectCode: d.projectCode,
      diaDiem: d.diaDiem || '', giaTriHopDong: d.giaTriHopDong || 0,
      ngayBatDau: d.ngayBatDau || '', ngayKetThuc: d.ngayKetThuc || '', ghiChu: d.ghiChu || '',
      qldaUid: d.qldaUid || '', chtUid: d.chtUid || '', gsUid: d.gsUid || '',
    });
    setShowForm(true);
  };

  const luu = async () => {
    const ma = form.projectCode.trim().toUpperCase();
    if (!form.customerCode) return showError('Chọn khách hàng của dự án.', 'Thiếu khách hàng');
    if (!form.projectName.trim()) return showError('Nhập tên dự án.', 'Thiếu tên');
    if (!ma) return showError('Mã dự án không được để trống.', 'Thiếu mã');
    if (!dangSua && ds.some(d => d.projectCode.toUpperCase() === ma)) {
      return showError(`Mã dự án "${ma}" đã tồn tại.`, 'Trùng mã');
    }
    if (!form.qldaUid && dsQLDA.length > 0) return showError('Chọn Quản lý dự án phụ trách.', 'Thiếu Quản lý dự án');
    if (!form.chtUid && !form.gsUid && (dsCHT.length + dsGS.length) > 0) {
      return showError('Phân bổ ít nhất một Chỉ huy trưởng hoặc Giám sát cho dự án (không bắt buộc có cả hai).', 'Thiếu nhân sự công trường');
    }

    setDangLuu(true);
    try {
      const duLieu = {
        projectCode: ma,
        projectName: form.projectName.trim(),
        customerCode: form.customerCode,
        diaDiem: form.diaDiem.trim(),
        // Giá trị chỉ nhập tay khi dự án chưa có nguồn tự đồng bộ (hợp đồng / BOQ)
        ...(coNguonTuDong(dangSua) || nguonKD ? {} : { giaTriHopDong: form.giaTriHopDong, giaTriNguon: form.giaTriHopDong > 0 ? 'nhap_tay' : '' }),
        ngayBatDau: form.ngayBatDau,
        ngayKetThuc: form.ngayKetThuc,
        ghiChu: form.ghiChu.trim(),
        qldaUid: form.qldaUid, qldaTen: form.qldaUid ? (tenTK(form.qldaUid) || dangSua?.qldaTen || '') : '',
        chtUid: form.chtUid, chtTen: form.chtUid ? (tenTK(form.chtUid) || dangSua?.chtTen || '') : '',
        gsUid: form.gsUid, gsTen: form.gsUid ? (tenTK(form.gsUid) || dangSua?.gsTen || '') : '',
      };
      // Báo cho người mới được phân bổ vào dự án
      const moi = ([['qldaUid', 'Quản lý dự án'], ['chtUid', 'Chỉ huy trưởng'], ['gsUid', 'Giám sát']] as const)
        .filter(([k]) => form[k] && form[k] !== (dangSua?.[k] || '') && form[k] !== user?.uid);
      const baoPhanBo = () => Promise.all(moi.map(([k, vt]) => addDoc(collection(db, 'notifications'), {
        title: `Bạn được phân bổ vào dự án ${ma}`,
        content: `${userProfile?.ten_that || user?.displayName || 'Quản lý'} phân bổ bạn làm ${vt} dự án ${ma} — ${form.projectName.trim()}.`,
        type: 'info', targetRoles: [], targetUsers: [form[k]], readBy: [], linkTo: 'project-registry', createdAt: serverTimestamp(),
      }).catch(() => {})));
      if (dangSua) {
        await updateDoc(doc(db, 'projectConfigs', dangSua.id), duLieu);
        dichNgamDoc('projectConfigs', duLieu);
        await baoPhanBo();
        showSuccess(`Đã cập nhật hồ sơ ${ma}.`);
      } else {
        dichNgamDoc('projectConfigs', duLieu);
        await setDoc(doc(db, 'projectConfigs', ma), {
          ...duLieu,
          projectOrder: ds.length + 1,
          isCompleted: false,
          createdAt: serverTimestamp(),
          createdBy: user?.uid || '',
          createdByName: userProfile?.ten_that || user?.displayName || '',
          ...(nguonKD ? { duAnKDId: nguonKD.id } : {}),
        });
        if (nguonKD) {
          const toi = userProfile?.ten_that || user?.displayName || '';
          await updateDoc(doc(db, 'salesProjects', nguonKD.id), { trangThai: 'da_tao', projectCode: ma, daTaoBoi: toi, daTaoLuc: new Date().toLocaleString('vi-VN') }).catch(() => {});
          // Hợp đồng khách đã ký theo dự án kinh doanh: tự gắn sang dự án triển khai, đồng bộ giá trị hợp đồng
          try {
            const hdSnap = await getDocs(query(collection(db, 'contracts'), where('duAnKDId', '==', nguonKD.id)));
            const hd = hdSnap.docs.map(x => ({ id: x.id, ...(x.data() as any) })).filter(h => h.loai === 'khach' && !h.projectCode);
            for (const h of hd) await updateDoc(doc(db, 'contracts', h.id), { projectCode: ma, projectName: form.projectName.trim() });
          } catch (e) { console.error('Lỗi gắn hợp đồng khách sang dự án:', e); }
          if (nguonKD.taoUid) await addDoc(collection(db, 'notifications'), {
            title: `Dự án ${ma} đã được tạo từ ${nguonKD.maKD}`,
            content: `${toi} đã tạo dự án chính thức ${ma} — ${form.projectName.trim()} từ BOQ và bản vẽ Kinh doanh gửi.`,
            type: 'success', targetRoles: [], targetUsers: [nguonKD.taoUid], readBy: [], linkTo: 'crm-customers', createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        await baoPhanBo();
        // Giá trị hợp đồng tự đồng bộ: hợp đồng (đã ký theo dự án kinh doanh) → BOQ → BOQ Kinh doanh
        await dongBoGiaTriDuAn(ma).catch(e => console.error('Lỗi đồng bộ giá trị:', e));
        showSuccess(`Đã tạo dự án ${ma}. Khai báo tiếp BOQ, bản vẽ, spec và timeline.`);
      }
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu hồ sơ dự án:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const xoa = async (d: HoSoDuAn) => {
    if (d.donHangSXLuc) {
      return showError(
        `${d.projectCode} đã lên đơn hàng sản xuất nên không xoá được. Cần huỷ đơn hàng trước.`,
        'Không thể xoá'
      );
    }
    // Đếm mọi dữ liệu gắn mã dự án: còn đơn đặt hàng / ĐNTT / thu chi / giao nhận… thì không cho xoá
    let dem: DemDuAn;
    try { dem = await demDuLieuDuAn(d.projectCode); }
    catch (err) { console.error('Lỗi kiểm tra dữ liệu dự án:', err); return showError('Không kiểm tra được dữ liệu của dự án. Vui lòng thử lại.'); }
    if (dem.chan.length) {
      return showError(
        `${d.projectCode} đã phát sinh ${moTa(dem.chan)}. Huỷ hoặc chuyển các chứng từ này sang dự án khác trước, rồi mới xoá dự án.`,
        'Không thể xoá dự án'
      );
    }
    showConfirm({
      title: 'Xoá dự án',
      message: dem.xoa.length
        ? `Xoá dự án ${d.projectCode} — ${d.projectName} cùng ${moTa(dem.xoa)}? Không khôi phục được.`
        : `Xoá dự án ${d.projectCode} — ${d.projectName}?`,
      onConfirm: async () => {
        try {
          await xoaTheoLo(dem.refs);
          await deleteDoc(doc(db, 'projectConfigs', d.id));
          showSuccess(dem.xoa.length ? `Đã xoá dự án ${d.projectCode} cùng ${moTa(dem.xoa)}.` : `Đã xoá dự án ${d.projectCode}.`);
          if (canDelete) quetMoCoi();
        } catch (err) {
          console.error('Lỗi xoá dự án:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  /* Phiếu còn lại của dự án đã xoá (xoá từ bản cũ chưa dọn kèm) */
  const [moCoi, setMoCoi] = useState<MoCoi[]>([]);
  const quetMoCoi = () => { timDuLieuMoCoi().then(setMoCoi).catch(e => console.error('Lỗi quét dữ liệu mồ côi:', e)); };
  useEffect(() => { if (canDelete) quetMoCoi(); }, [canDelete]);
  const donMoCoi = () => {
    // Dọn phần xoá được của MỌI mã (kể cả mã còn chứng từ tiền / hàng).
    // Chứng từ tiền / hàng không nằm trong refs nên luôn được giữ nguyên.
    const tatCa = moCoi.filter(m => m.refs.length > 0);
    if (!tatCa.length) return showSuccess('Không còn dữ liệu của dự án đã xoá.');
    const giu = moCoi.filter(m => m.biChan);
    showConfirm({
      title: 'Dọn dữ liệu của dự án đã xoá',
      message: `Xoá ${tatCa.reduce((a, m) => a + m.refs.length, 0)} phiếu / dòng của ${tatCa.length} mã dự án không còn tồn tại: ${tatCa.map(m => `${m.ma} (${m.chiTiet})`).join('; ')}? Không khôi phục được.`
        + (giu.length ? `\nChứng từ tiền / hàng được giữ nguyên: ${giu.map(m => `${m.ma} — ${m.biChan}`).join('; ')}.` : ''),
      onConfirm: async () => {
        try {
          const daXoa = await xoaTheoLoBoQua(tatCa.flatMap(m => m.refs));
          if (daXoa === 0) {
            showError('Không xoá được tài liệu nào. Tài khoản không có quyền xoá dữ liệu này.', 'Không dọn được');
          } else {
            showSuccess(`Đã dọn ${daXoa} phiếu / dòng của dự án đã xoá.`);
          }
          quetMoCoi();
        } catch (err) {
          console.error('Lỗi dọn dữ liệu:', err);
          showError('Không dọn được. Vui lòng thử lại.');
          quetMoCoi();
        }
      },
    });
  };

  // Ẩn dự án tạo trước 25/10/2026 — xem nút "Hiện dự án cũ"
  const { hienDuAnCu, setHienDuAnCu, soDuAnCu, dsHienThi: dsSauLocCu } = useAnDuAnCu(ds);

  /** Người chỉ làm theo dự án được phân bổ có thể mở tạm toàn bộ danh sách */
  const [hienHetDuAn, setHienHetDuAn] = useState(false);
  const soBiAnPhanBo = useMemo(
    () => (gioiHan ? dsSauLocCu.filter(d => !phuTrachDuAn(d, user?.uid)).length : 0),
    [dsSauLocCu, gioiHan, user?.uid],
  );

  const dsLoc = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return sapXepDuAnTheoNgayTao(dsSauLocCu.filter(d => !gioiHan || hienHetDuAn || phuTrachDuAn(d, user?.uid)).filter(d => !tu || d.projectCode?.toLowerCase().includes(tu)
      || d.projectName?.toLowerCase().includes(tu) || d.customerCode?.toLowerCase().includes(tu)));
  }, [dsSauLocCu, tim, gioiHan, hienHetDuAn, user?.uid]);

  const thongKe = useMemo(() => ({
    tong: ds.length,
    chotWbs: ds.filter(d => d.wbsChotBoi).length,
    donHang: ds.filter(d => d.donHangSXLuc).length,
    giaTri: ds.reduce((a, b) => a + (b.giaTriHopDong || 0), 0),
  }), [ds]);

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <FolderKanban className="text-indigo-600" size={24} /> Hồ Sơ Dự Án
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Khai báo dự án và năm hạng mục: BOQ, bản vẽ thiết kế, shop drawings, spec vật liệu, timeline
          </p>
        </div>
        {canEdit && (
          <button onClick={moThem}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer shrink-0">
            <Plus size={16} /> Tạo dự án
          </button>
        )}
      </div>

      {canEdit && choTaoKD.length > 0 && (
        <div className="bg-white p-4 rounded-lg border border-amber-200 shadow-sm space-y-3">
          <div>
            <div className="text-[11px] font-black text-amber-800 uppercase tracking-widest flex items-center gap-1.5">
              <FolderKanban size={14} /> Dự án Kinh doanh gửi sang · chờ tạo dự án ({choTaoKD.length})
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">BOQ của Kinh doanh chỉ để tham khảo. Tạo dự án rồi lập BOQ chính thức ở tab BOQ — đó là BOQ quản lý trên hệ thống.</p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {choTaoKD.map(k => (
              <div key={k.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-black text-amber-700">{k.maKD} · {k.customerCode}</div>
                    <div className="text-sm font-bold text-slate-800 truncate">{k.tenDuAn}</div>
                    <div className="text-[11px] text-slate-500 truncate">{k.customerName}{k.diaDiem ? ` · ${k.diaDiem}` : ''} · Sale: {k.taoBoi}</div>
                    {xemGiaTri && Number(k.giaTriBOQ) > 0 && <div className="text-[11px] font-bold text-emerald-700">Giá trị BOQ: {moTaGiaTriBOQ(k)}</div>}
                  </div>
                  <button onClick={() => moTuKD(k)}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                    <Plus size={13} /> Tạo dự án
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <DanhSachTepKD tieuDe="BOQ tham khảo" loai="boq" ds={k.boq || []} onLoi={m => showError(m)} />
                  <DanhSachTepKD tieuDe="Bản vẽ" loai="banVe" ds={k.banVe || []} onLoi={m => showError(m)} />
                </div>
                {k.ghiChu && <p className="text-[11px] text-slate-600">Ghi chú: {k.ghiChu}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`grid grid-cols-2 gap-4 ${xemGiaTri ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {[
          ['Tổng dự án', String(thongKe.tong), 'text-slate-800'],
          ['Đã chốt WBS', String(thongKe.chotWbs), 'text-emerald-600'],
          ['Đã lên đơn hàng SX', String(thongKe.donHang), 'text-indigo-600'],
          ...(xemGiaTri ? [['Giá trị hợp đồng', `${tienVN(thongKe.giaTri)} đ`, 'text-slate-800']] : []),
        ].map(([nhan, so, mau], i) => (
          <div key={i} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
            <div className={`text-lg font-black mt-1 ${mau}`}>{so}</div>
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo mã dự án, tên hoặc khách hàng…" className={`${inputCls} pl-9`} />
        </div>
        {soDuAnCu > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-3">
            <p className="text-xs text-slate-500">
              {hienDuAnCu
                ? `Đang hiện cả ${soDuAnCu} dự án cũ (tạo trước 25/10/2026).`
                : `${soDuAnCu} dự án tạo trước 25/10/2026 đang được ẩn.`}
            </p>
            <NutHienDuAnCu soDuAnCu={soDuAnCu} dangHien={hienDuAnCu} onToggle={() => setHienDuAnCu(v => !v)} />
          </div>
        )}
        {soBiAnPhanBo > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-3 pt-3 border-t border-slate-200">
            <p className="text-xs text-slate-500">
              {hienHetDuAn
                ? `Đang hiện cả ${soBiAnPhanBo} dự án bạn không được phân bổ.`
                : `${soBiAnPhanBo} dự án bạn không được phân bổ đang được ẩn.`}
            </p>
            <button onClick={() => setHienHetDuAn(v => !v)}
              className="shrink-0 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
              {hienHetDuAn ? 'Ẩn lại' : `Hiện cả (${soBiAnPhanBo})`}
            </button>
          </div>
        )}
      </div>

      {canDelete && moCoi.length > 0 && (
        <div className="p-4 rounded-lg border border-amber-200 bg-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-du-lieu-mo-coi>
          <div className="text-xs text-amber-900">
            <b>Còn dữ liệu của dự án đã xoá:</b>{' '}
            {moCoi.map(m => `${m.ma} (${[m.chiTiet, m.biChan ? `còn ${m.biChan}` : ''].filter(Boolean).join(' · ')})`).join('; ')}
          </div>
          <button onClick={donMoCoi} data-don-mo-coi
            className="shrink-0 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-black hover:bg-amber-700 cursor-pointer flex items-center gap-1.5">
            <Trash2 size={13} /> Dọn dữ liệu
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
        </div>
      ) : dsLoc.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex flex-col items-center justify-center py-16 text-center px-4">
          <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
            <FolderKanban size={24} />
          </div>
          <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
            {ds.length === 0 ? 'Chưa có dự án nào' : 'Không tìm thấy'}
          </p>
          <p className="text-xs text-slate-500 mt-1">Bấm "Tạo dự án" để khai báo dự án đầu tiên.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {dsLoc.map(d => {
            const hm = hangMuc(d.projectCode);
            const xong = hm.filter(x => x.so > 0).length;
            return (
              <div key={d.id} id={`du-an-${d.projectCode}`}
                className={`bg-white rounded-lg border shadow-sm overflow-hidden transition-colors ${noiBat === d.projectCode ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-gray-100'}`}>
                <div className="px-4 py-3 border-b border-slate-200 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-indigo-700">{d.projectCode}</span>
                      {d.wbsChotBoi && (
                        <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">
                          WBS đã chốt
                        </span>
                      )}
                      {d.donHangSXLuc && (
                        <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">
                          Đã lên đơn hàng
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-slate-700 mt-0.5 truncate">{d.projectName}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {d.customerCode || '—'}
                      {d.diaDiem && ` · ${d.diaDiem}`}
                      {xemGiaTri && d.giaTriHopDong ? ` · ${tienVN(d.giaTriHopDong)} đ${d.giaTriNguon && d.giaTriNguon !== 'nhap_tay' ? ` (${({ hop_dong: 'theo HĐ, gồm VAT', boq_du_an: 'theo BOQ, trước VAT', boq_kd: 'theo BOQ KD, trước VAT' } as any)[d.giaTriNguon] || ''})` : ''}` : ''}
                      {d.soHopDongKH && ` · HĐ ${d.soHopDongKH}`}
                      {d.ngayBatDau && ` · từ ${d.ngayBatDau}`}
                    </div>
                    {d.duAnKDId && dsKD.find(k => k.id === d.duAnKDId) && (
                      <button onClick={() => setXemKD(dsKD.find(k => k.id === d.duAnKDId)!)}
                        className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-lg hover:bg-amber-200 cursor-pointer">
                        <Paperclip size={10} /> BOQ, bản vẽ tham khảo từ Kinh doanh
                      </button>
                    )}
                    {tomTatNhanSu(d).length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        {tomTatNhanSu(d).map(([vt, ten]) => (
                          <span key={vt} className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                            <span className="font-black text-blue-700">{vt}</span> {ten}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {canEdit && (
                      <button onClick={() => moSua(d)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">
                        Sửa
                      </button>
                    )}
                    {canDelete && (
                      <button onClick={() => xoa(d)} title="Xoá dự án"
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      Hạng mục khai báo
                    </span>
                    <span className={`text-[10px] font-black ${xong === 5 ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {xong}/5 hạng mục
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {hm.map(x => (
                      <button key={x.key} onClick={() => { setMo(d); setTab(x.key); }}
                        title={`Mở ${x.ten}`}
                        className={`flex flex-col items-center gap-1 px-1 py-2 rounded-lg border transition-colors cursor-pointer ${
                          x.so > 0 ? 'border-emerald-200 bg-emerald-100 hover:bg-emerald-200'
                            : 'border-slate-200 bg-white hover:bg-slate-100'}`}>
                        <x.icon size={14} className={x.so > 0 ? 'text-emerald-700' : 'text-slate-400'} />
                        <span className={`text-[9px] font-black uppercase tracking-tight text-center leading-tight ${
                          x.so > 0 ? 'text-emerald-800' : 'text-slate-500'}`}>{x.ten}</span>
                        <span className={`text-[10px] font-black ${x.so > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                          {x.so > 0 ? x.so : '—'}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Nói rõ dự án đang vướng gì để đơn hàng sản xuất lên được */}
                  {(() => {
                    const soBOQ = hm.find(x => x.key === 'boq')?.so || 0;
                    if (d.donHangSXLuc) return (
                      <div className="mt-3 px-3 py-2 rounded-lg bg-emerald-100 border border-emerald-200 text-[11px] text-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span>
                          <span className="font-black">Lệnh sản xuất đã tạo</span>
                          {` ngày ${d.donHangSXLuc}`}
                          {' — Kế hoạch đã lập lệnh, nhà máy nhận kèm hồ sơ dự án đã khai báo.'}
                        </span>
                        {onXemDonHang && (
                          <button onClick={() => onXemDonHang(d.projectCode)}
                            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold hover:bg-emerald-800 cursor-pointer">
                            <Factory size={13} /> Xem lệnh sản xuất
                          </button>
                        )}
                      </div>
                    );
                    if (soBOQ === 0) return (
                      <div className="mt-3 px-3 py-2 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-600">
                        <span className="font-black">Chưa có BOQ.</span> Lập bảng khối lượng và phân bổ bộ phận trước, chốt WBS xong Kế hoạch mới tạo được lệnh sản xuất.
                      </div>
                    );
                    if (d.wbsChotBoi && khongCanLenh(d, mucNhaMayDA)) return (
                      <div className="mt-3 px-3 py-2 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-600">
                        <span className="font-black">Đã chốt WBS</span> — toàn bộ đầu mục phân bổ Công trường, không cần lệnh sản xuất.
                      </div>
                    );
                    if (d.wbsChotBoi) return (
                      <div className="mt-3 px-3 py-2 rounded-lg bg-sky-100 border border-sky-200 text-[11px] text-sky-800">
                        <span className="font-black">Đã chốt WBS</span> — chờ Kế hoạch tạo lệnh sản xuất thủ công.
                      </div>
                    );
                    return (
                      <div className="mt-3 px-3 py-2 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-between gap-3">
                        <span className="text-[11px] text-amber-800">
                          <span className="font-black">Chưa chốt WBS</span> — chốt xong Kế hoạch mới tạo được lệnh sản xuất.
                        </span>
                        <button onClick={() => { setMo(d); setTab('boq'); }}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-amber-700 cursor-pointer">
                          Mở BOQ để chốt
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Hồ sơ chi tiết một dự án, năm hạng mục trong một chỗ */}
      {mo && (
        <div className="fixed inset-0 z-[120] flex items-stretch justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setMo(null)} />
          <div className="relative bg-slate-100 rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-3 z-20">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                    {mo.projectCode} — {mo.projectName}
                  </h2>
                  <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                    {mo.customerCode || '—'}
                    {mo.wbsChotBoi && ` · WBS chốt bởi ${mo.wbsChotBoi}`}
                  </p>
                </div>
                {mo.donHangSXLuc && onXemDonHang && (
                  <button onClick={() => onXemDonHang(mo.projectCode)}
                    className="ml-auto shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-emerald-700 text-xs font-semibold hover:bg-emerald-100 cursor-pointer">
                    <Factory size={14} /> Xem lệnh sản xuất
                  </button>
                )}
                <button onClick={() => setMo(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
              </div>
              <div className="flex gap-1.5 mt-3 flex-wrap">
                {TABS.map(x => {
                  const so = hangMuc(mo.projectCode).find(h => h.key === x.key)?.so || 0;
                  return (
                    <button key={x.key} onClick={() => setTab(x.key)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border cursor-pointer transition-colors ${
                        tab === x.key ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                      <x.icon size={13} /> {x.ten}
                      {so > 0 && (
                        <span className={`text-[9px] px-1.5 py-0.5 rounded ${
                          tab === x.key ? 'bg-white/25' : 'bg-slate-100 text-slate-600'}`}>{so}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4">
              {tab === 'boq' && mo.duAnKDId && dsKD.find(k => k.id === mo.duAnKDId) && (
                <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-amber-100 border border-amber-200 text-[12px] text-amber-800">
                  <span><b>BOQ chính thức</b> của dự án lập ở bảng dưới. BOQ của Kinh doanh ({dsKD.find(k => k.id === mo.duAnKDId)!.maKD}) chỉ để tham khảo.</span>
                  <button onClick={() => setXemKD(dsKD.find(k => k.id === mo.duAnKDId)!)}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-800 hover:bg-amber-200 cursor-pointer">
                    <Paperclip size={12} /> Xem BOQ, bản vẽ tham khảo
                  </button>
                </div>
              )}
              {tab === 'boq' && <ProjectBOQScreen duAnCoDinh={mo.projectCode} />}
              {tab === 'design' && <ProjectDocScreen loai="design" duAnCoDinh={mo.projectCode} />}
              {tab === 'shop' && <ProjectDocScreen loai="shop" duAnCoDinh={mo.projectCode} />}
              {tab === 'spec' && <ProjectDocScreen loai="spec" duAnCoDinh={mo.projectCode} />}
              {tab === 'timeline' && <ProjectTimelineScreen duAnCoDinh={mo.projectCode} />}
            </div>
          </div>
        </div>
      )}

      {/* Biểu mẫu khai báo dự án */}
      {showForm && (
        <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                  {dangSua ? `Sửa hồ sơ ${dangSua.projectCode}` : 'Tạo dự án'}
                </h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Tạo xong, khai báo tiếp BOQ, bản vẽ, spec và timeline trong hồ sơ dự án
                </p>
              </div>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Khách hàng *</label>
                  <select value={form.customerCode}
                    onChange={e => {
                      const kh = e.target.value;
                      setForm(p => ({ ...p, customerCode: kh, projectCode: maTuSua ? p.projectCode : sinhMa(kh, p.projectName) }));
                    }}
                    className={inputCls}>
                    <option value="">-- Chọn khách hàng --</option>
                    {khachHang.map(c => <option key={c.code} value={c.code}>{c.code} — {c.name}{c.ngung ? ' (ngừng)' : ''}</option>)}
                  </select>
                  {khachHang.length === 0 && (
                    <p className="text-[11px] text-amber-700 mt-1.5">
                      Chưa có khách hàng nào. Khai báo ở menu Quản lý kinh doanh → Dữ liệu khách hàng trước, rồi quay lại tạo dự án.
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên dự án *</label>
                  <input value={form.projectName}
                    onChange={e => {
                      const ten = e.target.value;
                      setForm(p => ({ ...p, projectName: ten, projectCode: maTuSua ? p.projectCode : sinhMa(p.customerCode, ten) }));
                    }}
                    placeholder="Biệt thự Thảo Điền" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã dự án *</label>
                  <input value={form.projectCode} disabled={!!dangSua}
                    onChange={e => { setMaTuSua(true); setForm(p => ({ ...p, projectCode: e.target.value.toUpperCase().replace(/\s/g, '') })); }}
                    className={`${inputCls} font-black disabled:bg-slate-100`} />
                  <p className="text-[10px] text-slate-400 mt-1">Ghép từ mã khách hàng và tên dự án, sửa được.</p>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Địa điểm thi công</label>
                  <input value={form.diaDiem} onChange={e => setForm(p => ({ ...p, diaDiem: e.target.value }))}
                    placeholder="Quận 2, TP.HCM" className={inputCls} />
                </div>
                {xemGiaTri && (
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Giá trị hợp đồng</label>
                    <input type="number" min={0} value={(nguonKD && !dangSua ? Number(nguonKD.giaTriBOQ) || 0 : form.giaTriHopDong) || ''} disabled={coNguonTuDong(dangSua) || (!!nguonKD && !dangSua)}
                      onChange={e => setForm(p => ({ ...p, giaTriHopDong: Number(e.target.value) }))}
                      className={`${inputCls} text-right font-black disabled:bg-slate-100`} />
                    <p className="text-[10px] text-slate-500 mt-1">
                      {dangSua?.giaTriTuHopDong || dangSua?.giaTriNguon === 'hop_dong'
                        ? `Tự đồng bộ từ Hợp đồng khách hàng ${dangSua?.soHopDongKH || ''} (gồm phụ lục).`
                        : dangSua && (tongBOQ[dangSua.projectCode] || 0) > 0 ? 'Tự đồng bộ từ BOQ chính thức của dự án (KL × đơn giá) — có hợp đồng thì lấy theo hợp đồng.'
                        : nguonKD && !dangSua ? `Lấy từ BOQ Kinh doanh ${nguonKD.maKD}${Number(nguonKD.giaTriBOQ) ? `: ${moTaGiaTriBOQ(nguonKD)}` : ' (chưa có giá trị)'} — có BOQ chính thức / hợp đồng sẽ tự cập nhật.`
                        : dangSua?.giaTriNguon === 'boq_kd' ? 'Tự đồng bộ từ BOQ Kinh doanh — có BOQ chính thức / hợp đồng sẽ tự cập nhật.'
                        : 'Chưa có hợp đồng / BOQ có đơn giá — nhập tạm, sẽ tự thay khi có.'}
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bắt đầu</label>
                    <input type="date" value={form.ngayBatDau} onChange={e => setForm(p => ({ ...p, ngayBatDau: e.target.value }))} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Kết thúc</label>
                    <input type="date" value={form.ngayKetThuc} onChange={e => setForm(p => ({ ...p, ngayKetThuc: e.target.value }))} className={inputCls} />
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-lg border border-blue-200 space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-black text-blue-800 uppercase tracking-widest">
                  <UserCog size={14} /> Nhân sự dự án
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Quản lý dự án *</label>
                    <select value={form.qldaUid} onChange={e => setForm(p => ({ ...p, qldaUid: e.target.value }))} className={inputCls}>
                      <option value="">— Chọn QLDA —</option>
                      {dsQLDA.map(t => <option key={t.uid} value={t.uid}>{t.ten}{t.uid === user?.uid ? ' (tôi)' : ''}</option>)}
                      {form.qldaUid && !dsQLDA.some(t => t.uid === form.qldaUid) && <option value={form.qldaUid}>{(dangSua as any)?.qldaTen || tenTK(form.qldaUid) || form.qldaUid}</option>}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Chỉ huy trưởng</label>
                    <select value={form.chtUid} onChange={e => setForm(p => ({ ...p, chtUid: e.target.value }))} className={inputCls}>
                      <option value="">— Không có —</option>
                      {dsCHT.map(t => <option key={t.uid} value={t.uid}>{t.ten}{t.uid === user?.uid ? ' (tôi)' : ''}</option>)}
                      {form.chtUid && !dsCHT.some(t => t.uid === form.chtUid) && <option value={form.chtUid}>{(dangSua as any)?.chtTen || tenTK(form.chtUid) || form.chtUid}</option>}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Giám sát</label>
                    <select value={form.gsUid} onChange={e => setForm(p => ({ ...p, gsUid: e.target.value }))} className={inputCls}>
                      <option value="">— Không có —</option>
                      {dsGS.map(t => <option key={t.uid} value={t.uid}>{t.ten}{t.uid === user?.uid ? ' (tôi)' : ''}</option>)}
                      {form.gsUid && !dsGS.some(t => t.uid === form.gsUid) && <option value={form.gsUid}>{(dangSua as any)?.gsTen || tenTK(form.gsUid) || form.gsUid}</option>}
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
                  <HardHat size={13} className="shrink-0 mt-0.5 text-blue-700" />
                  <span>Phân bổ ít nhất một Chỉ huy trưởng hoặc Giám sát — không bắt buộc có cả hai. Người được phân bổ nhận thông báo và chỉ thấy các dự án của mình.</span>
                </p>
                {taiKhoan.length > 0 && dsCHT.length + dsGS.length === 0 && (
                  <p className="text-[11px] text-amber-700">Chưa có tài khoản Chỉ huy trưởng / Giám sát. Tạo hồ sơ ở Hồ sơ nhân viên rồi tạo tài khoản ở Hệ thống → Nhân sự.</p>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                <input value={form.ghiChu} onChange={e => setForm(p => ({ ...p, ghiChu: e.target.value }))} className={inputCls} />
              </div>

              {nguonKD && !dangSua && (
                <div className="p-3 rounded-lg border border-amber-200 space-y-2">
                  <div className="text-[11px] font-black text-amber-800 uppercase tracking-widest">Tạo từ {nguonKD.maKD} · tài liệu tham khảo của Kinh doanh</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <DanhSachTepKD tieuDe="BOQ tham khảo" loai="boq" ds={nguonKD.boq || []} onLoi={m => showError(m)} />
                    <DanhSachTepKD tieuDe="Bản vẽ" loai="banVe" ds={nguonKD.banVe || []} onLoi={m => showError(m)} />
                  </div>
                  <p className="text-[11px] text-slate-500">BOQ này không được nhập vào hệ thống. Sau khi tạo dự án, lập BOQ chính thức ở tab BOQ.</p>
                </div>
              )}

              {!dangSua && (
                <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-100">
                  <div className="text-[10px] font-black text-indigo-800 uppercase tracking-widest mb-1.5">
                    Sau khi tạo, khai báo tiếp 5 hạng mục
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {TABS.map(x => (
                      <span key={x.key} className="flex items-center gap-1 text-[11px] text-indigo-700 bg-white border border-indigo-200 px-2 py-1 rounded-lg">
                        <x.icon size={11} /> {x.ten}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />}
                {dangSua ? 'Lưu thay đổi' : 'Tạo dự án'}
              </button>
            </div>
          </div>
        </div>
      )}
      {xemKD && (
        <div className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setXemKD(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">{xemKD.maKD} · {xemKD.tenDuAn}</h2>
                <p className="text-[11px] text-slate-500 mt-0.5">{xemKD.customerCode} — {xemKD.customerName} · Sale: {xemKD.taoBoi}</p>
              </div>
              <button onClick={() => setXemKD(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="px-3 py-2 rounded-lg bg-amber-100 border border-amber-200 text-[12px] text-amber-800">Tài liệu tham khảo từ khâu Kinh doanh. BOQ chính thức của dự án là BOQ lập ở tab BOQ.</p>
              <DanhSachTepKD tieuDe="BOQ tham khảo" loai="boq" ds={xemKD.boq || []} onLoi={m => showError(m)} />
              <DanhSachTepKD tieuDe="Bản vẽ" loai="banVe" ds={xemKD.banVe || []} onLoi={m => showError(m)} />
              {xemKD.ghiChu && <p className="text-xs text-slate-600">Ghi chú: {xemKD.ghiChu}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectRegistryScreen;
