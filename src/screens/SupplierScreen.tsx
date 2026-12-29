/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Building2, Download, Loader2, Mail, Pencil, Phone, Plus, Search, Trash2, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { taiTatCaVatTu } from '../lib/materialSources';
import { useQuyen } from '../lib/phanQuyen';
import { xuatBangExcel } from '../lib/xuatDanhMuc';

interface NhaCungCap {
  id: string;
  supplierCode: string;
  name: string;
  nhomHang: string;      // các nhóm vật tư cung ứng, phân tách bằng dấu phẩy
  taxCode?: string;
  tenVietTat?: string;   // viết tắt dùng trong nội dung chuyển khoản
  soTaiKhoan?: string;
  nganHang?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  status?: 'active' | 'inactive';
}

const RONG: Omit<NhaCungCap, 'id'> = {
  supplierCode: '', name: '', nhomHang: '', taxCode: '', tenVietTat: '', soTaiKhoan: '', nganHang: '',
  contactPerson: '', phone: '', email: '', address: '', note: '', status: 'active',
};

/** Sinh mã nhà cung cấp từ tên: "Công ty Ván Hoàng Phát" -> NCC-VANHOANGPHAT */
const BO_QUA = ['cong', 'ty', 'tnhh', 'cp', 'ctcp', 'mtv', 'dai', 'ly', 'co', 'phan', 'doanh', 'nghiep'];
function goiYMa(ten: string): string {
  const chu = ten.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd')
    .split(/\s+/).map(w => w.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(w => w && !BO_QUA.includes(w.toLowerCase()));
  if (chu.length === 0) return '';
  return `NCC-${chu.join('').toUpperCase().slice(0, 12)}`;
}

const SupplierScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();

  /**
   * Thêm/sửa NCC: admin, nhóm quyền mua hàng–kho (mod_x2), thủ kho (kể cả mã nhân viên kho cũ),
   * và người có vị trí được vào màn Nhà cung cấp trong phân quyền nhân sự.
   */
  const canEdit = quyen.toanBo || quyen.duocVaoTab('suppliers')
    || roles.some(r => ['admin', 'mod_x2', 'warehouse_manager', 'vt_nhan_vien_kho'].includes(r));
  const canDelete = roles.includes('admin');

  const [ds, setDs] = useState<NhaCungCap[]>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');
  const [locNhom, setLocNhom] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [dangSua, setDangSua] = useState<NhaCungCap | null>(null);
  const [form, setForm] = useState({ ...RONG });
  const [maTuSua, setMaTuSua] = useState(false);
  const [dangLuu, setDangLuu] = useState(false);

  /** Nhóm vật tư lấy từ Danh Mục Vật Tư, để nhà cung cấp khai đúng nhóm đang dùng */
  const [nhomVatTu, setNhomVatTu] = useState<string[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'suppliers'), orderBy('supplierCode'));
    const unsub = onSnapshot(
      q,
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải nhà cung cấp:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const dsMatNguon = await taiTatCaVatTu();
        const nhom = new Set<string>();
        dsMatNguon.forEach((m: any) => {
          const c = String(m?.category || '').trim();
          if (c) nhom.add(c);
        });
        setNhomVatTu([...nhom].sort());
      } catch (err) {
        console.error('Lỗi tải nhóm vật tư:', err);
      }
    })();
  }, []);

  const danhSachLoc = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return ds.filter(n =>
      (!locNhom || String(n.nhomHang || '').split(',').map(x => x.trim()).includes(locNhom)) &&
      (!tu ||
        n.supplierCode?.toLowerCase().includes(tu) ||
        n.name?.toLowerCase().includes(tu) ||
        n.phone?.toLowerCase().includes(tu) ||
        n.email?.toLowerCase().includes(tu))
    );
  }, [ds, tim, locNhom]);

  const moThem = () => { setDangSua(null); setForm({ ...RONG }); setMaTuSua(false); setShowForm(true); };

  /** Xuất đúng danh sách đang lọc trên màn hình */
  const xuatExcel = () => {
    if (!danhSachLoc.length) return showError('Không có nhà cung cấp nào để xuất.');
    try {
      const loc = [locNhom && `nhóm hàng ${locNhom}`, tim.trim() && `tìm "${tim.trim()}"`].filter(Boolean);
      xuatBangExcel({
        tieuDe: 'DANH MỤC NHÀ CUNG CẤP',
        tenSheet: 'Nhà cung cấp',
        tenFile: `Danh-muc-nha-cung-cap-${new Date().toISOString().slice(0, 10)}.xlsx`,
        phamVi: loc.length ? `Lọc: ${loc.join(', ')}` : 'Toàn bộ danh mục',
        nguoiLap: userProfile?.ten_that || user?.displayName || '',
        cot: ['STT', 'Mã NCC', 'Tên nhà cung cấp', 'Nhóm hàng', 'Mã số thuế', 'Viết tắt nội dung CK', 'Số tài khoản', 'Ngân hàng',
          'Người liên hệ', 'Điện thoại', 'Email', 'Địa chỉ', 'Ghi chú', 'Trạng thái'],
        dong: [...danhSachLoc].sort((a, b) => (a.supplierCode || '').localeCompare(b.supplierCode || '')).map((n, i) => [
          i + 1, n.supplierCode, n.name, n.nhomHang || '', n.taxCode || '', n.tenVietTat || (n.supplierCode || '').replace(/^NCC-/i, ''),
          n.soTaiKhoan || '', n.nganHang || '', n.contactPerson || '', n.phone || '', n.email || '', n.address || '', n.note || '',
          n.status === 'inactive' ? 'Ngừng giao dịch' : 'Đang giao dịch',
        ]),
      });
      showSuccess(`Đã xuất ${danhSachLoc.length} nhà cung cấp ra Excel.`);
    } catch (err) {
      console.error('Lỗi xuất Excel:', err);
      showError('Không xuất được file Excel.');
    }
  };
  const moSua = (n: NhaCungCap) => {
    setDangSua(n);
    setForm({ ...RONG, ...n });
    setMaTuSua(true);
    setShowForm(true);
  };

  const doiNhom = (nhom: string) => {
    const hienTai = String(form.nhomHang || '').split(',').map(x => x.trim()).filter(Boolean);
    const moi = hienTai.includes(nhom) ? hienTai.filter(x => x !== nhom) : [...hienTai, nhom];
    setForm(p => ({ ...p, nhomHang: moi.join(', ') }));
  };

  const luu = async () => {
    const ma = form.supplierCode.trim().toUpperCase();
    if (!form.name.trim()) return showError('Vui lòng nhập tên nhà cung cấp.', 'Thiếu thông tin');
    if (!ma) return showError('Mã nhà cung cấp không được để trống.', 'Thiếu thông tin');
    if (!/^[A-Z0-9_-]+$/.test(ma)) return showError('Mã chỉ gồm chữ in hoa, số, gạch ngang và gạch dưới.', 'Mã không hợp lệ');
    if (!form.nhomHang.trim()) return showError('Chọn ít nhất một nhóm hàng cung ứng.', 'Thiếu nhóm hàng');

    const trung = ds.find(n => n.supplierCode?.toUpperCase() === ma && n.id !== dangSua?.id);
    if (trung) return showError(`Mã "${ma}" đã dùng cho ${trung.name}.`, 'Mã bị trùng');

    setDangLuu(true);
    try {
      const duLieu = {
        ...form,
        supplierCode: ma,
        name: form.name.trim(),
        updatedAt: serverTimestamp(),
        updatedBy: userProfile?.ten_that || user?.displayName || '',
      };
      if (dangSua) {
        await updateDoc(doc(db, 'suppliers', dangSua.id), duLieu);
        showSuccess(`Đã cập nhật ${ma}.`);
      } else {
        await addDoc(collection(db, 'suppliers'), { ...duLieu, createdAt: serverTimestamp() });
        showSuccess(`Đã thêm nhà cung cấp ${ma}.`);
      }
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu nhà cung cấp:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /** Xoá: chặn nếu mã đang được dùng ở đơn mua hoặc phiếu yêu cầu báo giá */
  const xoa = async (n: NhaCungCap) => {
    try {
      const [poSnap, rfqSnap] = await Promise.all([
        getDocs(collection(db, 'purchaseRequests')),
        getDocs(collection(db, 'rfqRequests')),
      ]);
      const dungODon = poSnap.docs.filter(d =>
        ((d.data() as any).items || []).some((i: any) => i.chonNCC === n.supplierCode)
      ).length;
      const dungORfq = rfqSnap.docs.filter(d =>
        ((d.data() as any).suppliers || []).some((s: any) => s.code === n.supplierCode)
      ).length;

      if (dungODon + dungORfq > 0) {
        return showError(
          `${n.supplierCode} đang được dùng ở ${dungODon} đơn mua và ${dungORfq} phiếu báo giá nên không xoá được. ` +
          `Chuyển sang trạng thái Ngừng hợp tác nếu không dùng nữa.`,
          'Không thể xoá'
        );
      }
    } catch (err) {
      console.error('Lỗi kiểm tra ràng buộc:', err);
    }

    showConfirm({
      title: 'Xoá nhà cung cấp',
      message: `Xoá ${n.supplierCode} — ${n.name}? Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'suppliers', n.id));
          showSuccess(`Đã xoá ${n.supplierCode}.`);
        } catch (err) {
          console.error('Lỗi xoá:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhomDaChon = String(form.nhomHang || '').split(',').map(x => x.trim()).filter(Boolean);

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Building2 className="text-indigo-600" size={24} /> Nhà Cung Cấp
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Nguồn dữ liệu dùng chung cho Yêu cầu báo giá và Đề nghị mua hàng
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={xuatExcel} disabled={!danhSachLoc.length} title="Xuất danh sách đang hiển thị (theo bộ lọc) ra Excel"
            className="flex items-center justify-center gap-2 px-4 py-2.5 border border-emerald-600 text-emerald-700 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-emerald-100 transition-colors cursor-pointer shrink-0 disabled:border-slate-300 disabled:text-slate-400">
            <Download size={16} /> Xuất Excel ({danhSachLoc.length})
          </button>
          {canEdit && (
            <button onClick={moThem}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0">
              <Plus size={16} /> Thêm nhà cung cấp
            </button>
          )}
        </div>
      </div>

      {/* Bộ lọc */}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo mã, tên, điện thoại hoặc email…" className={`${inputCls} pl-9`} />
        </div>
        <select value={locNhom} onChange={e => setLocNhom(e.target.value)} className={`${inputCls} sm:w-56`}>
          <option value="">Tất cả nhóm hàng</option>
          {nhomVatTu.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>

      {/* Danh sách */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : danhSachLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Building2 size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {ds.length === 0 ? 'Chưa có nhà cung cấp nào' : 'Không tìm thấy'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {ds.length === 0 ? 'Bấm "Thêm nhà cung cấp" để khai báo.' : 'Thử đổi từ khoá hoặc bỏ bộ lọc.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-3 w-36">Mã</th>
                  <th className="px-4 py-3">Tên nhà cung cấp</th>
                  <th className="px-4 py-3 w-52">Nhóm hàng cung ứng</th>
                  <th className="px-4 py-3 w-52">Liên hệ</th>
                  <th className="px-4 py-3 w-28">Trạng thái</th>
                  {canEdit && <th className="px-4 py-3 w-24 text-center">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {danhSachLoc.map(n => (
                  <tr key={n.id} className="border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors">
                    <td className="px-4 py-3">
                      <span className="text-[11px] font-black text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg">{n.supplierCode}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm font-bold text-slate-800">{n.name}</div>
                      {n.contactPerson && <div className="text-[11px] text-slate-500">Liên hệ: {n.contactPerson}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {String(n.nhomHang || '').split(',').map(x => x.trim()).filter(Boolean).map(g => (
                          <span key={g} className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">{g}</span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      {n.phone && <div className="flex items-center gap-1"><Phone size={10} /> {n.phone}</div>}
                      {n.email && <div className="flex items-center gap-1 truncate"><Mail size={10} /> {n.email}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${
                        n.status === 'inactive' ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-700'}`}>
                        {n.status === 'inactive' ? 'Ngừng' : 'Đang hợp tác'}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <button onClick={() => moSua(n)} title="Sửa"
                            className="p-2 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-600 transition-colors cursor-pointer">
                            <Pencil size={14} />
                          </button>
                          {canDelete && (
                            <button onClick={() => xoa(n)} title="Xoá"
                              className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer">
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Biểu mẫu */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                {dangSua ? `Sửa ${dangSua.supplierCode}` : 'Thêm nhà cung cấp'}
              </h2>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên nhà cung cấp *</label>
                  <input value={form.name}
                    onChange={e => {
                      const ten = e.target.value;
                      setForm(p => ({ ...p, name: ten, supplierCode: maTuSua ? p.supplierCode : goiYMa(ten) }));
                    }}
                    placeholder="VD: Công ty Ván Hoàng Phát" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã nhà cung cấp *</label>
                  <input value={form.supplierCode}
                    onChange={e => { setMaTuSua(true); setForm(p => ({ ...p, supplierCode: e.target.value.toUpperCase().replace(/\s/g, '') })); }}
                    placeholder="NCC-VANHOANGPHAT" className={`${inputCls} font-black tracking-widest`} />
                  <p className="text-[10px] text-slate-400 mt-1">Tự gợi ý từ tên, sửa lại được.</p>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                  Nhóm hàng cung ứng * ({nhomDaChon.length})
                </label>
                {nhomVatTu.length === 0 ? (
                  <p className="text-[11px] text-amber-700">
                    Chưa có nhóm vật tư nào. Khai báo ở Quản Trị Hệ Thống → Danh Mục Vật Tư trước.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {nhomVatTu.map(g => {
                      const chon = nhomDaChon.includes(g);
                      return (
                        <button key={g} type="button" onClick={() => doiNhom(g)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer border ${
                            chon ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                          {g}
                        </button>
                      );
                    })}
                  </div>
                )}
                <p className="text-[10px] text-slate-400 mt-2">
                  Nhóm hàng quyết định nhà cung cấp này hiện ra ở phiếu Yêu cầu báo giá nào.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Người liên hệ</label>
                  <input value={form.contactPerson} onChange={e => setForm(p => ({ ...p, contactPerson: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Điện thoại</label>
                  <input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Email nhận báo giá</label>
                  <input type="email" value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                    placeholder="baogia@nhacungcap.vn" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã số thuế</label>
                  <input value={form.taxCode} onChange={e => setForm(p => ({ ...p, taxCode: e.target.value }))} className={inputCls} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3 rounded-lg bg-slate-100">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Viết tắt trong nội dung CK</label>
                  <input value={form.tenVietTat || ''} onChange={e => setForm(p => ({ ...p, tenVietTat: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
                    placeholder={(form.supplierCode || '').replace(/^NCC-/i, '') || 'VD: VANHP'} className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Số tài khoản nhận tiền</label>
                  <input value={form.soTaiKhoan || ''} onChange={e => setForm(p => ({ ...p, soTaiKhoan: e.target.value.replace(/[^\d]/g, '') }))} className={`${inputCls} font-mono`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ngân hàng</label>
                  <input value={form.nganHang || ''} onChange={e => setForm(p => ({ ...p, nganHang: e.target.value }))} placeholder="Vietcombank, Techcombank…" className={inputCls} />
                </div>
                <p className="sm:col-span-3 text-[10px] text-slate-500">
                  Dùng khi đọc ảnh chuyển khoản: viết tắt được dò trong nội dung CK, số tài khoản nhận khớp là nhận ra NCC ngay cả khi nội dung thiếu.
                </p>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Địa chỉ</label>
                <input value={form.address} onChange={e => setForm(p => ({ ...p, address: e.target.value }))} className={inputCls} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Trạng thái</label>
                  <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value as any }))} className={inputCls}>
                    <option value="active">Đang hợp tác</option>
                    <option value="inactive">Ngừng hợp tác</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                  <input value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} className={inputCls} />
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} {dangSua ? 'Lưu thay đổi' : 'Thêm mới'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SupplierScreen;
