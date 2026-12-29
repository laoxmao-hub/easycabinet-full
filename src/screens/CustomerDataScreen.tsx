/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import {
  Activity, AlertTriangle, Building2, FileSignature, Link2, ChevronDown, ChevronRight, FolderKanban, FolderPlus, Loader2, Lock, Pencil, Plus, Search, Trash2, Upload, Users, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { suggestCustomerCode } from '../lib/codeUtils';
import { db } from '../lib/firebase';
import { duocXemGiaTri } from '../lib/quyenGiaTri';
import { NHAN_TRANG_THAI_HD, giaTriHienHanh, type HopDong } from '../lib/hopDong';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { docGiaTriFileBOQ, dongBoGiaTriDuAn, TEN_NGUON_GIA_TRI } from '../lib/giaTriBOQ';
import {
  DanhSachTepKD, GIOI_HAN_TEP_KD, chuanHoaLink, tenTuLink, VAI_TRO_TAO_DU_AN_KD, useDuAnKinhDoanh, type DuAnKD, type TepKD,
} from '../lib/duAnKinhDoanh';
import { dichNgamDoc } from '../lib/tuDongDich';

export interface CustomerProfile {
  id: string;
  customerCode: string;
  name: string;
  taxCode?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  status: 'active' | 'inactive';
  createdAt?: any;
  createdByName?: string;
}

const EMPTY: Omit<CustomerProfile, 'id'> = {
  customerCode: '', name: '', taxCode: '', contactPerson: '',
  phone: '', email: '', address: '', note: '', status: 'active',
};

/** Trạng thái dự án theo các mốc đã ghi trên projectConfigs */
const trangThaiDuAn = (d: any): { text: string; cls: string } => {
  if (d.isCompleted) return { text: 'Hoàn thành', cls: 'bg-slate-200 text-slate-700' };
  if (d.sanXuatBatDauLuc) return { text: 'Đang sản xuất', cls: 'bg-indigo-100 text-indigo-700' };
  if (d.donHangSXLuc) return { text: 'Đã lên đơn hàng', cls: 'bg-sky-100 text-sky-700' };
  if (d.wbsChotBoi) return { text: 'Đã chốt WBS', cls: 'bg-emerald-100 text-emerald-700' };
  return { text: 'Đang lập hồ sơ', cls: 'bg-amber-100 text-amber-700' };
};
const ngayVN = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s || '');

/**
 * onMoDuAn: bấm vào một dự án của khách hàng → chuyển sang màn Dự Án và mở chi tiết.
 * Không truyền (người không có quyền vào Dự Án) thì danh sách dự án chỉ để xem.
 */
const CustomerDataScreen: React.FC<{ onMoDuAn?: (projectCode: string) => void }> = ({ onMoDuAn }) => {
  const { roles, userProfile, user } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  // Phân quyền: sửa dành cho admin và tổ trưởng kinh doanh; xoá chỉ admin
  const canEdit = roles.includes('admin') || roles.includes('mod_x2');
  const canDelete = roles.includes('admin');

  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [codeTouched, setCodeTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [duAn, setDuAn] = useState<any[]>([]);
  const [moKH, setMoKH] = useState<string | null>(null);
  const xemGiaTri = duocXemGiaTri(roles);

  /* ── Dự án kinh doanh: Sale tạo theo khách hàng, tải BOQ (tham khảo) + bản vẽ cho QLDA ── */
  const coTheTaoKD = roles.some(r => VAI_TRO_TAO_DU_AN_KD.includes(r));
  const dsKD = useDuAnKinhDoanh();
  const kdTheoKH = useMemo(() => {
    const m: Record<string, DuAnKD[]> = {};
    dsKD.forEach(d => { const k = String(d.customerCode || '').toUpperCase(); (m[k] = m[k] || []).push(d); });
    return m;
  }, [dsKD]);
  /** Dự án triển khai (projectConfigs) liên kết với dự án kinh doanh — nguồn "tình hình triển khai" cho Sale */
  /** Hợp đồng khách hàng gắn với dự án kinh doanh (Hợp Đồng Khách Hàng) */
  const [hopDongKH, setHopDongKH] = useState<HopDong[]>([]);
  useEffect(() => onSnapshot(collection(db, 'contracts'),
    s => setHopDongKH(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter((h: any) => h.loai === 'khach')), () => {}), []);
  const hopDongCuaKD = (k: DuAnKD) => hopDongKH.filter(h => h.duAnKDId === k.id || (!!k.projectCode && h.projectCode === k.projectCode));
  const duAnCuaKD = (k: DuAnKD) => duAn.find(d => d.duAnKDId === k.id) || (k.projectCode ? duAn.find(d => d.projectCode === k.projectCode) : undefined);
  const [formKD, setFormKD] = useState<null | { id?: string; kh: CustomerProfile; tenDuAn: string; diaDiem: string; ghiChu: string; boq: TepKD[]; banVe: TepKD[];
    giaTriBOQ: number; giaTriBOQTu: DuAnKD['giaTriBOQTu']; projectCode?: string }>(null);
  const [dangTaiKD, setDangTaiKD] = useState(0);
  const [luuKD, setLuuKD] = useState(false);
  /** Ô nhập link tải về (bản vẽ / BOQ quá 25MB) cho từng loại */
  const [linkKD, setLinkKD] = useState<Record<'boq' | 'banVe', { url: string; ten: string }>>({ boq: { url: '', ten: '' }, banVe: { url: '', ten: '' } });
  const themLinkKD = (loai: 'boq' | 'banVe') => {
    const url = chuanHoaLink(linkKD[loai].url);
    if (!url) return showError('Link không hợp lệ. Dán đường dẫn tải về dạng https://…', 'Link không hợp lệ');
    if (formKD?.[loai].some(t => t.url === url)) return showError('Link này đã có trong danh sách.');
    const tep: TepKD = { id: 'l_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), name: linkKD[loai].ten.trim() || tenTuLink(url), size: 0, url, luc: new Date().toISOString().slice(0, 10) };
    setFormKD(f => f && ({ ...f, [loai]: [...f[loai], tep] }));
    setLinkKD(l => ({ ...l, [loai]: { url: '', ten: '' } }));
  };

  const moTaoKD = (c: CustomerProfile) => (setLinkKD({ boq: { url: '', ten: '' }, banVe: { url: '', ten: '' } }), setFormKD({ kh: c, tenDuAn: '', diaDiem: c.address || '', ghiChu: '', boq: [], banVe: [], giaTriBOQ: 0, giaTriBOQTu: null }));
  const moSuaKD = (d: DuAnKD) => {
    const kh = customers.find(c => c.customerCode === d.customerCode);
    setLinkKD({ boq: { url: '', ten: '' }, banVe: { url: '', ten: '' } });
    if (kh) setFormKD({ id: d.id, kh, tenDuAn: d.tenDuAn, diaDiem: d.diaDiem || '', ghiChu: d.ghiChu || '', boq: d.boq || [], banVe: d.banVe || [],
      giaTriBOQ: Number(d.giaTriBOQ) || 0, giaTriBOQTu: d.giaTriBOQTu || null, projectCode: duAnCuaKD(d)?.projectCode });
  };
  const taiTepKD = async (loai: 'boq' | 'banVe', files: FileList | null) => {
    if (!files?.length) return;
    const ds = Array.from(files);
    setDangTaiKD(n => n + ds.length);
    for (const file of ds) {
      try {
        if (file.size > GIOI_HAN_TEP_KD) {
          showError(`"${file.name}" lớn hơn 25MB. Tải file lên Google Drive / OneDrive / WeTransfer rồi dán link tải về vào ô "Link tải về" bên dưới.`, 'File quá lớn');
          setLinkKD(l => ({ ...l, [loai]: { ...l[loai], ten: l[loai].ten || file.name } }));
          continue;
        }
        // File BOQ Excel / CSV: đọc tổng giá trị để làm giá trị dự án (hợp đồng) — Sale kiểm lại và sửa được
        if (loai === 'boq') {
          const gt = await docGiaTriFileBOQ(file).catch(() => null);
          if (gt && gt.tong > 0) {
            const usd = gt.tienTe !== 'VND';
            setFormKD(f => f && ({ ...f,
              giaTriBOQ: usd ? Math.round(gt.tong * (f.giaTriBOQTu?.tienTe === gt.tienTe ? (f.giaTriBOQTu?.tyGia || 0) : 0)) : gt.tong,
              giaTriBOQTu: { tenFile: file.name, cach: gt.cach, ghiChu: gt.ghiChu, sheet: gt.sheet, tienTe: gt.tienTe, soGoc: gt.tong, tyGia: usd ? (f.giaTriBOQTu?.tienTe === gt.tienTe ? (f.giaTriBOQTu?.tyGia || 0) : 0) : 1 } }));
            showSuccess(`Đọc được giá trị BOQ ${gt.tong.toLocaleString('vi-VN')} ${usd ? gt.tienTe : 'đ'} từ "${file.name}" (${gt.ghiChu}, sheet ${gt.sheet}).${usd ? ' Nhập tỷ giá để quy ra VNĐ.' : ''}`);
          } else if (/\.(xlsx|xlsm|xls|csv)$/i.test(file.name)) {
            showError(`Không nhận ra cột Thành tiền / Đơn giá trong "${file.name}". Nhập giá trị BOQ bằng tay.`, 'Chưa đọc được giá trị');
          }
        }
        const r = await luuFileKyThuat(file);
        const tep: TepKD = { id: r.id, name: r.name, size: r.size, fileId: r.id, luc: r.uploadedAt };
        setFormKD(f => f && ({ ...f, [loai]: [...f[loai], tep] }));
      } catch { showError(`Không tải được "${file.name}".`); }
      finally { setDangTaiKD(n => n - 1); }
    }
  };
  const luuDuAnKD = async () => {
    if (!formKD) return;
    const ten = formKD.tenDuAn.trim();
    if (!ten) return showError('Nhập tên dự án.', 'Thiếu tên dự án');
    if (formKD.boq.length + formKD.banVe.length === 0) return showError('Tải lên BOQ hoặc bản vẽ (hoặc gắn link tải về) để Quản lý dự án tham khảo.', 'Chưa có file');
    if (dangTaiKD > 0) return showError('Đang tải file, chờ một chút.');
    if (formKD.giaTriBOQTu?.tienTe && formKD.giaTriBOQTu.tienTe !== 'VND' && (formKD.giaTriBOQTu.soGoc || 0) > 0 && !(formKD.giaTriBOQTu.tyGia! > 0)) return showError(`BOQ tính bằng ${formKD.giaTriBOQTu.tienTe} — nhập tỷ giá để quy ra giá trị VNĐ.`, 'Thiếu tỷ giá');
    const conLink = (['boq', 'banVe'] as const).find(l => linkKD[l].url.trim());
    if (conLink) return showError(`Còn link chưa thêm ở mục ${conLink === 'boq' ? 'BOQ' : 'Bản vẽ'} — bấm "Thêm link" hoặc xoá ô link.`, 'Link chưa thêm');
    setLuuKD(true);
    try {
      const tenToi = userProfile?.ten_that || user?.displayName || '';
      const duLieu = { tenDuAn: ten, diaDiem: formKD.diaDiem.trim(), ghiChu: formKD.ghiChu.trim(), boq: formKD.boq, banVe: formKD.banVe,
        giaTriBOQ: Math.max(0, Math.round(formKD.giaTriBOQ || 0)), giaTriBOQTu: formKD.giaTriBOQTu || null };
      if (formKD.id) {
        await updateDoc(doc(db, 'salesProjects', formKD.id), duLieu);
        dichNgamDoc('salesProjects', duLieu);
        // Dự án đã triển khai: đồng bộ lại giá trị hợp đồng (khi chưa có hợp đồng / BOQ chính thức)
        if (formKD.projectCode) await dongBoGiaTriDuAn(formKD.projectCode).catch(() => {});
        showSuccess(`Đã cập nhật dự án kinh doanh ${ten}.`);
      } else {
        const kh = formKD.kh;
        const stt = (kdTheoKH[kh.customerCode.toUpperCase()] || []).length + 1;
        const maKD = `KD-${kh.customerCode}-${String(stt).padStart(2, '0')}`;
        dichNgamDoc('salesProjects', duLieu);
        await addDoc(collection(db, 'salesProjects'), {
          ...duLieu, maKD, customerCode: kh.customerCode, customerName: kh.name, trangThai: 'cho_qlda',
          taoBoi: tenToi, taoUid: user?.uid || '', taoLuc: new Date().toISOString(), createdAt: serverTimestamp(),
        });
        await addDoc(collection(db, 'notifications'), {
          title: `Kinh doanh gửi dự án mới: ${ten}`,
          content: `${tenToi} tạo ${maKD} cho khách hàng ${kh.customerCode} — ${kh.name}, kèm ${formKD.boq.length} file BOQ tham khảo và ${formKD.banVe.length} bản vẽ. Tham khảo để tạo dự án chính thức ở Dự Án.`,
          type: 'info', targetRoles: ['project_manager', 'project_lead', 'admin', 'ceo'], targetUsers: [], readBy: [],
          linkTo: 'project-registry', createdAt: serverTimestamp(),
        }).catch(() => {});
        showSuccess(`Đã tạo ${maKD} và gửi thông báo cho Quản lý dự án.`);
      }
      setFormKD(null);
    } catch (err) {
      console.error('Lỗi lưu dự án kinh doanh:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally { setLuuKD(false); }
  };
  const xoaDuAnKD = (d: DuAnKD) => showConfirm({
    title: 'Xoá dự án kinh doanh', message: `Xoá ${d.maKD} — ${d.tenDuAn}?`,
    onConfirm: async () => {
      try { await deleteDoc(doc(db, 'salesProjects', d.id)); showSuccess(`Đã xoá ${d.maKD}.`); }
      catch { showError('Không xoá được.'); }
    },
  });

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'projectConfigs'),
      snap => setDuAn(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(d => d.projectCode)),
      err => console.error('Lỗi tải dự án:', err));
    return () => unsub();
  }, []);

  /** Dự án theo mã khách hàng, dự án đang làm lên trước, mới khởi công lên trước */
  const duAnTheoKH = useMemo(() => {
    const m: Record<string, any[]> = {};
    duAn.forEach(d => {
      const k = String(d.customerCode || '').toUpperCase();
      if (!k) return;
      (m[k] = m[k] || []).push(d);
    });
    Object.values(m).forEach(ds => ds.sort((a, b) =>
      Number(!!a.isCompleted) - Number(!!b.isCompleted) || String(b.ngayBatDau || '').localeCompare(String(a.ngayBatDau || ''))));
    return m;
  }, [duAn]);

  useEffect(() => {
    const q = query(collection(db, 'customerProfiles'), orderBy('customerCode', 'asc'));
    const unsub = onSnapshot(
      q,
      snap => {
        setCustomers(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
        setLoading(false);
      },
      err => {
        console.error('Lỗi tải dữ liệu khách hàng:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return customers;
    return customers.filter(c =>
      [c.customerCode, c.name, c.taxCode, c.contactPerson, c.phone]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(kw))
    );
  }, [customers, search]);

  const openCreate = () => {
    setForm({ ...EMPTY });
    setEditingId(null);
    setCodeTouched(false);
    setShowForm(true);
  };

  const openEdit = (c: CustomerProfile) => {
    const { id, createdAt, createdByName, ...rest } = c;
    setForm({ ...EMPTY, ...rest });
    setEditingId(c.id);
    setCodeTouched(true);
    setShowForm(true);
  };

  // Tên đổi thì mã tự gợi ý theo, trừ khi người dùng đã tự gõ mã
  const handleNameChange = (name: string) => {
    setForm(prev => ({
      ...prev,
      name,
      customerCode: codeTouched ? prev.customerCode : suggestCustomerCode(name),
    }));
  };

  const handleSave = async () => {
    const code = form.customerCode.trim().toUpperCase();
    const name = form.name.trim();

    if (!code) return showError('Vui lòng nhập mã khách hàng.', 'Thiếu thông tin');
    if (!name) return showError('Vui lòng nhập tên khách hàng.', 'Thiếu thông tin');
    if (!/^[A-Z0-9_-]+$/.test(code)) {
      return showError('Mã khách hàng chỉ gồm chữ in hoa, số, dấu gạch ngang hoặc gạch dưới.', 'Mã không hợp lệ');
    }

    // Mã phải là duy nhất để các phân hệ khác tham chiếu được
    const trung = customers.find(c => c.customerCode.toUpperCase() === code && c.id !== editingId);
    if (trung) {
      return showError(`Mã "${code}" đã dùng cho khách hàng "${trung.name}". Vui lòng chọn mã khác.`, 'Mã bị trùng');
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        customerCode: code,
        name,
        taxCode: form.taxCode?.trim() || '',
        contactPerson: form.contactPerson?.trim() || '',
        phone: form.phone?.trim() || '',
        email: form.email?.trim() || '',
        address: form.address?.trim() || '',
        note: form.note?.trim() || '',
      };

      if (editingId) {
        await updateDoc(doc(db, 'customerProfiles', editingId), payload as any);
        showSuccess(`Đã cập nhật khách hàng ${code}.`);
      } else {
        await addDoc(collection(db, 'customerProfiles'), {
          ...payload,
          createdAt: serverTimestamp(),
          createdBy: user?.uid || '',
          createdByName: userProfile?.ten_that || user?.displayName || '',
        });
        showSuccess(`Đã tạo khách hàng ${code}.`);
      }
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu khách hàng:', err);
      showError('Không lưu được dữ liệu khách hàng. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (c: CustomerProfile) => {
    showConfirm({
      title: 'Xoá khách hàng',
      message: `Xoá vĩnh viễn khách hàng "${c.customerCode} — ${c.name}"? Thao tác này không hoàn tác được.`,
      onConfirm: async () => {
        try {
          // Chặn xoá nếu mã đang được dự án tham chiếu, tránh mồ côi dữ liệu
          const snap = await getDocs(collection(db, 'projectConfigs'));
          const dangDung = snap.docs.filter(d => (d.data() as any)?.customerCode === c.customerCode);
          if (dangDung.length > 0) {
            const ten = dangDung.slice(0, 3).map(d => (d.data() as any)?.projectCode).join(', ');
            showError(
              `Khách hàng này đang gắn với ${dangDung.length} dự án (${ten}${dangDung.length > 3 ? '…' : ''}). Gỡ liên kết ở các dự án đó trước khi xoá.`,
              'Không thể xoá'
            );
            return;
          }
          await deleteDoc(doc(db, 'customerProfiles', c.id));
          showSuccess(`Đã xoá khách hàng ${c.customerCode}.`);
        } catch (err) {
          console.error('Lỗi xoá khách hàng:', err);
          showError('Không xoá được khách hàng. Vui lòng thử lại.');
        }
      },
    });
  };

  const inputCls =
    'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600 transition-colors';
  const labelCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Tiêu đề */}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Users className="text-indigo-600" size={24} /> Dữ Liệu Khách Hàng
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bộ mã khách hàng dùng chung cho báo giá, hợp đồng và dự án sản xuất
          </p>
        </div>

        {canEdit ? (
          <button
            onClick={openCreate}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0"
          >
            <Plus size={16} /> Thêm khách hàng
          </button>
        ) : (
          <span className="flex items-center gap-2 text-[10px] font-black text-slate-500 uppercase tracking-widest bg-slate-100 border border-slate-200 px-3 py-2 rounded-lg shrink-0">
            <Lock size={12} /> Chỉ xem
          </span>
        )}
      </div>

      {/* Thẻ tổng hợp + tìm kiếm */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Tổng khách hàng</div>
          <div className="text-2xl font-black text-slate-800 mt-1">{customers.length}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Đang hoạt động</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">
            {customers.filter(c => c.status === 'active').length}
          </div>
        </div>
        <div className="lg:col-span-2 bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex items-center">
          <div className="relative w-full">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Tìm theo mã, tên, mã số thuế, người liên hệ…"
              className={`${inputCls} pl-9`}
            />
          </div>
        </div>
      </div>

      {/* Danh sách */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Building2 size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {search ? 'Không tìm thấy khách hàng phù hợp' : 'Chưa có khách hàng nào'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {search ? 'Thử từ khoá khác.' : 'Bấm "Thêm khách hàng" để tạo bản ghi đầu tiên.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-3 w-32">Mã KH</th>
                  <th className="px-4 py-3">Tên khách hàng</th>
                  <th className="px-4 py-3 w-40">Người liên hệ</th>
                  <th className="px-4 py-3 w-32">Điện thoại</th>
                  <th className="px-4 py-3 w-28">Trạng thái</th>
                  <th className="px-4 py-3 w-24 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => {
                  const dsDA = duAnTheoKH[c.customerCode.toUpperCase()] || [];
                  /** Dự án của khách hàng ghi nhận ở Kinh doanh; dự án QLDA tạo trực tiếp (không từ Kinh doanh) hiện thêm để Sale nắm */
                  const dsKDCuaKH = kdTheoKH[c.customerCode.toUpperCase()] || [];
                  const dsDALe = dsDA.filter(d => !dsKDCuaKH.some(k => duAnCuaKD(k)?.id === d.id));
                  const soDuAn = dsKDCuaKH.length + dsDALe.length;
                  const dangMo = moKH === c.id;
                  return (
                  <React.Fragment key={c.id}>
                  <tr className={`border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors ${dangMo ? 'bg-slate-100' : ''}`}>
                    <td className="px-4 py-3">
                      <span className="text-xs font-black text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg">
                        {c.customerCode}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => setMoKH(dangMo ? null : c.id)}
                        title={soDuAn ? 'Xem dự án của khách hàng' : 'Khách hàng chưa có dự án'}
                        className="group flex items-start gap-1.5 text-left cursor-pointer">
                        {dangMo ? <ChevronDown size={15} className="mt-0.5 text-indigo-600 shrink-0" /> : <ChevronRight size={15} className="mt-0.5 text-slate-400 group-hover:text-indigo-600 shrink-0" />}
                        <span>
                          <span className="text-sm font-bold text-slate-800 group-hover:text-indigo-700 group-hover:underline">{c.name}</span>
                          <span className={`ml-2 align-middle text-[11px] font-semibold px-1.5 py-0.5 rounded-lg ${soDuAn ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-500'}`}>
                            {soDuAn} dự án
                          </span>
                          {c.taxCode && <span className="block text-[10px] text-slate-400 mt-0.5">MST: {c.taxCode}</span>}
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600">{c.contactPerson || '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-600">{c.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${
                          c.status === 'active'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {c.status === 'active' ? 'Hoạt động' : 'Ngừng'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {coTheTaoKD && (
                          <button onClick={() => moTaoKD(c)} title="Tạo dự án cho khách hàng này (gửi BOQ, bản vẽ cho Quản lý dự án)"
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer whitespace-nowrap">
                            <FolderPlus size={13} /> Tạo dự án
                          </button>
                        )}
                        {canEdit && (
                          <button
                            onClick={() => openEdit(c)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 transition-colors cursor-pointer"
                            title="Sửa"
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            onClick={() => handleDelete(c)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Xoá"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        {!canEdit && !canDelete && !coTheTaoKD && <span className="text-slate-300 text-xs">—</span>}
                      </div>
                    </td>
                  </tr>
                  {dangMo && (
                    <tr className="border-b border-slate-200 bg-slate-100">
                      <td></td>
                      <td colSpan={5} className="px-4 pb-4 pt-1">
                        {soDuAn === 0 ? (
                          <p className="text-xs text-slate-500 py-2">Khách hàng {c.customerCode} chưa có dự án.{coTheTaoKD ? ' Bấm "Tạo dự án" để ghi nhận dự án và tải BOQ, bản vẽ.' : ''}</p>
                        ) : (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                            {dsKDCuaKH.map(k => {
                              const da = duAnCuaKD(k);
                              const tt = da ? trangThaiDuAn(da) : null;
                              const suaDuoc = canEdit || k.taoUid === user?.uid;
                              return (
                                <div key={k.id} className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <FolderKanban size={14} className="text-indigo-600 shrink-0" />
                                      <span className="text-[11px] font-black text-indigo-700">{k.maKD}</span>
                                    </div>
                                    <div className="text-sm font-bold text-slate-800 truncate mt-0.5">{k.tenDuAn}</div>
                                    <div className="text-[11px] text-slate-500">{k.diaDiem || '—'} · Sale: {k.taoBoi}{xemGiaTri && Number(k.giaTriBOQ) > 0 ? <b className="text-emerald-700"> · BOQ {Number(k.giaTriBOQ).toLocaleString('vi-VN')} đ{k.giaTriBOQTu?.tienTe && k.giaTriBOQTu.tienTe !== 'VND' ? ` (${(k.giaTriBOQTu.soGoc || 0).toLocaleString('vi-VN')} ${k.giaTriBOQTu.tienTe} × ${(k.giaTriBOQTu.tyGia || 0).toLocaleString('vi-VN')})` : ' (VND)'}</b> : ''}</div>
                                  </div>
                                  <DanhSachTepKD tieuDe="BOQ tham khảo" loai="boq" ds={k.boq || []} onLoi={m => showError(m)} />
                                  <DanhSachTepKD tieuDe="Bản vẽ" loai="banVe" ds={k.banVe || []} onLoi={m => showError(m)} />
                                  {k.ghiChu && <p className="text-[11px] text-slate-600">Ghi chú: {k.ghiChu}</p>}

                                  {/* Hợp đồng khách hàng của dự án (link Hợp Đồng Khách Hàng) */}
                                  <div className="rounded-lg border border-slate-200 px-3 py-2">
                                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1"><FileSignature size={11} /> Hợp đồng ({hopDongCuaKD(k).length})</div>
                                    {hopDongCuaKD(k).length === 0 ? <p className="text-[11px] text-slate-400 mt-1">Chưa có hợp đồng — lập ở Hợp Đồng Khách Hàng, chọn dự án kinh doanh {k.maKD}.</p> : (
                                      <div className="mt-1 space-y-1">
                                        {hopDongCuaKD(k).map(h => (
                                          <div key={h.id} className="flex items-center gap-2 text-[11px]">
                                            <span className="font-black text-slate-800">{h.soHD}</span>
                                            <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${NHAN_TRANG_THAI_HD[h.trangThai]?.cls || ''}`}>{NHAN_TRANG_THAI_HD[h.trangThai]?.chu}</span>
                                            <span className="text-slate-500">ký {ngayVN(h.ngayKy)}</span>
                                            {xemGiaTri && <span className="ml-auto font-bold text-slate-700">{giaTriHienHanh(h).toLocaleString('vi-VN')} đ</span>}
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  {/* Tình hình triển khai — chỉ để Sale theo dõi, cập nhật từ dự án của Quản lý dự án */}
                                  <div className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1"><Activity size={11} /> Tình hình triển khai</span>
                                      {tt ? <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg whitespace-nowrap ${tt.cls}`}>{tt.text}</span>
                                        : <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg whitespace-nowrap bg-slate-200 text-slate-600">Chưa triển khai</span>}
                                    </div>
                                    {da ? (
                                      <div className="text-[11px] text-slate-600 mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                                        <span>Mã dự án <b className="text-slate-800">{da.projectCode}</b></span>
                                        {da.qldaTen && <span>QLDA {da.qldaTen}</span>}
                                        {da.chtTen && <span>CHT {da.chtTen}</span>}
                                        {da.gsTen && <span>GS {da.gsTen}</span>}
                                        {(da.ngayBatDau || da.ngayKetThuc) && <span>{ngayVN(da.ngayBatDau)} → {ngayVN(da.ngayKetThuc)}</span>}
                                        {da.soHopDongKH && <span>HĐ {da.soHopDongKH}</span>}
                                        {xemGiaTri && Number(da.giaTriHopDong) > 0 && <span>Giá trị {Number(da.giaTriHopDong).toLocaleString('vi-VN')} đ{da.giaTriNguon && (TEN_NGUON_GIA_TRI as any)[da.giaTriNguon] ? ` (${(TEN_NGUON_GIA_TRI as any)[da.giaTriNguon].toLowerCase()})` : ''}</span>}
                                      </div>
                                    ) : (
                                      <p className="text-[11px] text-slate-500 mt-1">Quản lý dự án đã nhận thông báo; tình hình sẽ cập nhật ở đây khi dự án được triển khai.</p>
                                    )}
                                  </div>

                                  {(suaDuoc || (da && onMoDuAn)) && (
                                    <div className="flex items-center justify-end gap-2">
                                      {da && onMoDuAn && (
                                        <button onClick={() => onMoDuAn(da.projectCode)} className="mr-auto text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer">Xem dự án triển khai →</button>
                                      )}
                                      {suaDuoc && <button onClick={() => moSuaKD(k)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Sửa / thêm file</button>}
                                      {suaDuoc && !da && <button onClick={() => xoaDuAnKD(k)} className="px-2.5 py-1 rounded-lg border border-rose-200 text-[11px] font-bold text-rose-600 hover:bg-rose-100 cursor-pointer">Xoá</button>}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                            {dsDALe.map(d => {
                              const tt = trangThaiDuAn(d);
                              const noiDung = (
                                <>
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <FolderKanban size={14} className="text-indigo-600 shrink-0" />
                                        <span className="text-sm font-bold text-indigo-700">{d.projectCode}</span>
                                      </div>
                                      <div className="text-sm text-slate-800 mt-0.5 truncate">{d.projectName || '—'}</div>
                                      <div className="text-[10px] text-slate-400">Dự án do Quản lý dự án tạo trực tiếp</div>
                                    </div>
                                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg whitespace-nowrap ${tt.cls}`}>{tt.text}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                                    {(d.ngayBatDau || d.ngayKetThuc) && <span>{ngayVN(d.ngayBatDau)} → {ngayVN(d.ngayKetThuc)}</span>}
                                    {xemGiaTri && Number(d.giaTriHopDong) > 0 && <span>{Number(d.giaTriHopDong).toLocaleString('vi-VN')} đ</span>}
                                    {d.soHopDongKH && <span>HĐ {d.soHopDongKH}</span>}
                                    {d.diaDiem && <span className="truncate max-w-[260px]">{d.diaDiem}</span>}
                                  </div>
                                  {onMoDuAn && <div className="text-[11px] font-semibold text-indigo-700 mt-1.5">Xem chi tiết dự án →</div>}
                                </>
                              );
                              return onMoDuAn ? (
                                <button key={d.id} type="button" onClick={() => onMoDuAn(d.projectCode)}
                                  className="bg-white border border-slate-200 rounded-lg p-3 text-left hover:border-indigo-600 hover:shadow-sm transition-colors cursor-pointer">
                                  {noiDung}
                                </button>
                              ) : (
                                <div key={d.id} className="bg-white border border-slate-200 rounded-lg p-3">{noiDung}</div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Biểu mẫu thêm / sửa */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                  {editingId ? 'Sửa khách hàng' : 'Thêm khách hàng'}
                </h2>
                <p className="text-[10px] text-slate-500 mt-0.5 uppercase tracking-widest font-black">
                  Mã khách hàng dùng làm khoá liên kết, không nên đổi sau khi đã phát sinh hợp đồng
                </p>
              </div>
              <button
                onClick={() => setShowForm(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className={labelCls}>Tên khách hàng *</label>
                <input
                  value={form.name}
                  onChange={e => handleNameChange(e.target.value)}
                  placeholder="VD: Công ty TNHH Nội Thất Hoàng Gia"
                  className={inputCls}
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Mã khách hàng *</label>
                  <input
                    value={form.customerCode}
                    onChange={e => {
                      setCodeTouched(true);
                      setForm(prev => ({ ...prev, customerCode: e.target.value.toUpperCase() }));
                    }}
                    placeholder="VD: NTHG"
                    className={`${inputCls} font-black tracking-widest`}
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Tự gợi ý theo chữ cái đầu, anh chị sửa lại tuỳ ý. Chữ in hoa, số, gạch ngang hoặc gạch dưới.
                  </p>
                </div>
                <div>
                  <label className={labelCls}>Mã số thuế</label>
                  <input
                    value={form.taxCode}
                    onChange={e => setForm(prev => ({ ...prev, taxCode: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={labelCls}>Người liên hệ</label>
                  <input
                    value={form.contactPerson}
                    onChange={e => setForm(prev => ({ ...prev, contactPerson: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Điện thoại</label>
                  <input
                    value={form.phone}
                    onChange={e => setForm(prev => ({ ...prev, phone: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Email</label>
                  <input
                    value={form.email}
                    onChange={e => setForm(prev => ({ ...prev, email: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Địa chỉ</label>
                <input
                  value={form.address}
                  onChange={e => setForm(prev => ({ ...prev, address: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className={labelCls}>Ghi chú</label>
                  <input
                    value={form.note}
                    onChange={e => setForm(prev => ({ ...prev, note: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Trạng thái</label>
                  <select
                    value={form.status}
                    onChange={e => setForm(prev => ({ ...prev, status: e.target.value as 'active' | 'inactive' }))}
                    className={inputCls}
                  >
                    <option value="active">Hoạt động</option>
                    <option value="inactive">Ngừng</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2">
              <button
                onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Huỷ
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer disabled:opacity-60 flex items-center gap-2"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                {editingId ? 'Lưu thay đổi' : 'Tạo khách hàng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tạo / sửa dự án kinh doanh */}
      {formKD && (
        <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setFormKD(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                  <FolderPlus size={18} className="text-indigo-600" /> {formKD.id ? 'Sửa dự án kinh doanh' : 'Tạo dự án cho khách hàng'}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">{formKD.kh.customerCode} — {formKD.kh.name}</p>
              </div>
              <button onClick={() => setFormKD(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Tên dự án *</label>
                  <input value={formKD.tenDuAn} onChange={e => setFormKD(f => f && ({ ...f, tenDuAn: e.target.value }))} placeholder="Biệt thự Thảo Điền" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Địa điểm thi công</label>
                  <input value={formKD.diaDiem} onChange={e => setFormKD(f => f && ({ ...f, diaDiem: e.target.value }))} placeholder="Quận 2, TP.HCM" className={inputCls} />
                </div>
              </div>
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-100 border border-amber-200 text-[12px] text-amber-800">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span><b>BOQ ở khâu Kinh doanh chỉ để tham khảo</b> — lưu dạng file đính kèm, không nhập vào hệ thống. Quản lý dự án tham khảo để tạo dự án; BOQ chính thức được lập ở tab BOQ của dự án và là BOQ quản lý trên hệ thống.</span>
              </div>
              {(['boq', 'banVe'] as const).map(loai => (
                <div key={loai} className="p-3 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">{loai === 'boq' ? 'BOQ tham khảo' : 'Bản vẽ'}</span>
                    <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer">
                      <Upload size={13} /> Tải file
                      <input type="file" multiple className="hidden" accept={loai === 'boq' ? '.xlsx,.xls,.csv,.pdf' : '.pdf,.dwg,.dxf,.png,.jpg,.jpeg,.zip,.rar'}
                        onChange={e => { taiTepKD(loai, e.target.files); e.target.value = ''; }} />
                    </label>
                  </div>
                  <DanhSachTepKD tieuDe={loai === 'boq' ? 'Excel / PDF' : 'PDF, DWG, ảnh'} loai={loai} ds={formKD[loai]} onLoi={m => showError(m)}
                    onXoa={id => setFormKD(f => f && ({ ...f, [loai]: f[loai].filter(t => t.id !== id) }))} />
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                      <Link2 size={12} className="text-indigo-600" /> Link tải về {loai === 'banVe' ? '(bản vẽ quá 25MB)' : '(file quá 25MB)'}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input value={linkKD[loai].url} onChange={e => setLinkKD(l => ({ ...l, [loai]: { ...l[loai], url: e.target.value } }))}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); themLinkKD(loai); } }}
                        placeholder="https://drive.google.com/… · OneDrive · WeTransfer" className={`${inputCls} sm:flex-[2]`} />
                      <input value={linkKD[loai].ten} onChange={e => setLinkKD(l => ({ ...l, [loai]: { ...l[loai], ten: e.target.value } }))}
                        placeholder="Tên hiển thị (tuỳ chọn)" className={`${inputCls} sm:flex-1`} />
                      <button type="button" onClick={() => themLinkKD(loai)}
                        className="shrink-0 px-3 py-2 rounded-lg border border-indigo-200 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer">Thêm link</button>
                    </div>
                    <p className="text-[10px] text-slate-400">Nhớ mở quyền xem cho người có link để Quản lý dự án tải được.</p>
                  </div>
                </div>
              ))}
              {dangTaiKD > 0 && <p className="text-xs text-indigo-700 flex items-center gap-1.5"><Loader2 size={13} className="animate-spin" /> Đang tải {dangTaiKD} file…</p>}
              {(() => {
                const tu = formKD.giaTriBOQTu;
                const tienTe = tu?.tienTe || 'VND';
                const soGoc = tienTe === 'VND' ? (formKD.giaTriBOQ || 0) : (tu?.soGoc || 0);
                const tyGia = tienTe === 'VND' ? 1 : (tu?.tyGia || 0);
                /** Cập nhật loại tiền / số gốc / tỷ giá → tính lại giá trị VNĐ */
                const dat = (p: { tienTe?: 'VND' | 'USD' | 'EUR'; soGoc?: number; tyGia?: number; suaTay?: boolean }) => setFormKD(f => {
                  if (!f) return f;
                  const cu = f.giaTriBOQTu || { tenFile: '', cach: 'nhap_tay', ghiChu: 'Nhập tay', sheet: '' };
                  const tt = p.tienTe || cu.tienTe || 'VND';
                  const sg = p.soGoc ?? (tt === 'VND' && !p.tienTe ? f.giaTriBOQ : (cu.soGoc ?? f.giaTriBOQ)) ?? 0;
                  const tg = tt === 'VND' ? 1 : (p.tyGia ?? (cu.tienTe === tt ? cu.tyGia : 0) ?? 0);
                  return { ...f, giaTriBOQ: Math.round((sg || 0) * (tg || 0)),
                    giaTriBOQTu: { ...cu, tienTe: tt, soGoc: sg || 0, tyGia: tg || 0, ...(p.suaTay ? { cach: 'sua_tay' } : {}) } };
                });
                return (
                  <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 space-y-3">
                    <div className="text-[11px] font-black text-emerald-800 uppercase tracking-widest">Giá trị BOQ (hàng TOTAL, trước VAT)</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className={labelCls}>Loại tiền</label>
                        <select value={tienTe} onChange={e => dat({ tienTe: e.target.value as any })} className={inputCls}>
                          <option value="VND">VND — Việt Nam đồng</option>
                          <option value="USD">USD — Đô la Mỹ</option>
                          <option value="EUR">EUR — Euro</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelCls}>Giá trị BOQ ({tienTe})</label>
                        <input type="number" min={0} value={soGoc || ''} onChange={e => dat({ soGoc: Number(e.target.value), suaTay: true })} className={`${inputCls} text-right font-black`} />
                      </div>
                      <div>
                        <label className={labelCls}>Tỷ giá (VNĐ / {tienTe}){tienTe !== 'VND' ? ' *' : ''}</label>
                        <input type="number" min={0} disabled={tienTe === 'VND'} value={tienTe === 'VND' ? 1 : (tyGia || '')} placeholder={tienTe === 'USD' ? 'VD: 25400' : tienTe === 'EUR' ? 'VD: 27500' : ''}
                          onChange={e => dat({ tyGia: Number(e.target.value) })} className={`${inputCls} text-right font-black disabled:bg-slate-100`} />
                      </div>
                      <div>
                        <label className={labelCls}>Quy đổi VNĐ</label>
                        <div className={`px-3 py-2 rounded-lg bg-white text-sm text-right font-black ${tienTe !== 'VND' && !tyGia ? 'text-rose-600' : 'text-slate-800'}`}>
                          {tienTe !== 'VND' && !tyGia ? 'Nhập tỷ giá' : `${(formKD.giaTriBOQ || 0).toLocaleString('vi-VN')} đ`}
                        </div>
                      </div>
                    </div>
                    {tienTe !== 'VND' && soGoc > 0 && tyGia > 0 && (
                      <div className="text-xs text-emerald-900">{soGoc.toLocaleString('vi-VN')} {tienTe} × {tyGia.toLocaleString('vi-VN')} = <b>{(formKD.giaTriBOQ || 0).toLocaleString('vi-VN')} đ</b></div>
                    )}
                    <p className="text-[11px] text-emerald-800">
                      {tu?.tenFile ? <>Đọc từ <b>{tu.tenFile}</b> · {tu.cach === 'sua_tay' ? 'đã sửa tay' : tu.ghiChu}{tu.cach !== 'sua_tay' ? ` · nhận là ${tienTe}` : ''}. </> : 'Tải file BOQ Excel để app tự đọc giá trị ở hàng TOTAL và loại tiền, hoặc nhập tay. '}
                      Giá trị VNĐ đi theo dự án: điền sẵn vào hợp đồng khách hàng và là giá trị dự án khi Quản lý dự án tạo dự án (cho đến khi có hợp đồng / BOQ chính thức).
                    </p>
                  </div>
                );
              })()}
              <div>
                <label className={labelCls}>Ghi chú cho Quản lý dự án</label>
                <textarea value={formKD.ghiChu} onChange={e => setFormKD(f => f && ({ ...f, ghiChu: e.target.value }))} rows={3}
                  placeholder="Phạm vi chào giá, yêu cầu của khách, mốc bàn giao dự kiến…" className={inputCls} />
              </div>
            </div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2">
              <button onClick={() => setFormKD(null)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luuDuAnKD} disabled={luuKD || dangTaiKD > 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:opacity-60 flex items-center gap-2">
                {luuKD && <Loader2 size={14} className="animate-spin" />}
                {formKD.id ? 'Lưu thay đổi' : 'Tạo và gửi QLDA'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerDataScreen;
