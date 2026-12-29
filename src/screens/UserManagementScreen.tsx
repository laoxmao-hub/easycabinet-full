/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  BadgeCheck, Check, Eye, KeyRound, Loader2, Lock, Mail, Search, Share2, ShieldCheck, Trash2, UserMinus,
  UserPlus, Users, X, IdCard, ArrowRight, Copy, RefreshCw, EyeOff,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { auth, db } from '../lib/firebase';
import { BUOC_DUYET, NHAN_CAP, THU_TU_CAP, TEN_TAB, VAI_TRO, moRongVaiTro, timVaiTro, useQuyen, vaiTroMoiCua, type MaTranDuyet } from '../lib/phanQuyen';
import { nhomQuanLy, tenVaiTroQuanLy } from '../lib/vaiTro';
import { CoCauToChuc } from '../components/CoCauToChuc';
import { DO_DAI_MAT_KHAU, kiemTraMatKhau, sinhMatKhau, taoTaiKhoanMatKhau } from '../lib/taoTaiKhoan';
import { UserProfile } from '../types';
import { useNhanVien, type NhanVien } from '../lib/hcns';
import { dongBoHoSoTuTaiKhoan, dongBoTaiKhoanTuHoSo, hoSoChuaCoTK, layHoSoChoTaoTK, lienKetHoSo, uidQuanLyCua, viTriCua } from '../lib/dongBoNhanSu';

/**
 * NHÂN SỰ & PHÂN QUYỀN
 *
 *  - Admin/CEO: thấy toàn bộ, gán mọi vai trò, xoá tài khoản, sửa ma trận phê duyệt.
 *  - Trưởng bộ phận: chỉ thấy nhân viên trong phạm vi, gán/gỡ vai trò nhân viên
 *    của bộ phận mình; quản đốc sản xuất chia sẻ thêm quyền cho cấp dưới.
 *
 * Quy trình: HCNS tạo HỒ SƠ NHÂN VIÊN trước (Quản lý nhân sự → Hồ sơ nhân viên), rồi ở đây
 * "Thêm người dùng" chọn hồ sơ đó → app lấy họ tên, chức vụ, email, mã NV từ hồ sơ, admin chỉ gán
 * vai trò và quản lý trực tiếp. Lời mời theo email: người đó đăng nhập Google lần đầu là vai trò
 * được áp và tài khoản tự liên kết với hồ sơ (hrEmployees.uid ↔ users.nhanVienId).
 */

interface LoiMoi {
  email: string;
  ten_that: string;
  chuc_danh: string;
  vaiTro: string[];
  quanLyBoi: string;
  moiBoi: string;
  moiLuc: string;
  /** Hồ sơ nhân viên được tạo tài khoản */
  nhanVienId?: string;
  maNV?: string;
}

const DOC_LOI_MOI = doc(db, 'configs', 'loiMoiNhanSu');
const DOC_MA_TRAN = doc(db, 'configs', 'phanQuyenDuyet');

const tenNguoi = (u?: Partial<UserProfile> | null) => u?.ten_that || u?.displayName || u?.email || '—';
const laChoDuyet = (u: UserProfile) => {
  const r = Array.isArray(u.roles) && u.roles.length ? u.roles : u.role ? [u.role] : [];
  return r.length === 0 || (r.length === 1 && r[0] === 'pending');
};
const vaiTroCuaNguoi = (u: UserProfile) => {
  const r = Array.isArray(u.roles) && u.roles.length ? u.roles : u.role ? [u.role] : [];
  // Vị trí đã chọn tường minh khi lưu (có thể gồm cả admin và ceo). CEO mang sẵn vai trò cũ
  // 'admin' cho rules nên không suy ra được từ roles — phải đọc lựa chọn đã lưu.
  const chon: string[] = Array.isArray((u as any).viTriChon) ? ((u as any).viTriChon as string[]).filter(x => !!timVaiTro(x)) : [];
  if (chon.length) return Array.from(new Set(chon));
  // 'admin' vừa là vai trò cũ vừa là vai trò mới cùng mã
  return [...(r.includes('admin') && !r.includes('ceo') ? ['admin'] : []), ...vaiTroMoiCua(r)];
};
const vaiTroCuCuaNguoi = (u: UserProfile) => {
  const r = Array.isArray(u.roles) && u.roles.length ? u.roles : u.role ? [u.role] : [];
  return vaiTroCuaNguoi(u).length ? [] : r.filter(x => x !== 'pending');
};

const NhanVaiTro: React.FC<{ ma: string }> = ({ ma }) => {
  const v = timVaiTro(ma);
  return (
    <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-wide ${v?.mau || 'bg-slate-200 text-slate-600'}`}>
      {v?.ten || ma}
    </span>
  );
};

export function UserManagementScreen({ onNavigateToTab }: { allUsers?: UserProfile[]; onNavigateToTab?: (tab: string) => void }) {
  const { user, userProfile, batXemNhu, coXemNhu } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();

  const [tab, setTab] = useState<'nhan_su' | 'phe_duyet' | 'vai_tro'>('nhan_su');
  const [dsNguoi, setDsNguoi] = useState<UserProfile[]>([]);
  const [loiMoi, setLoiMoi] = useState<LoiMoi[]>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');
  const [locVaiTro, setLocVaiTro] = useState('');
  const [dangSua, setDangSua] = useState<UserProfile | null>(null);
  const [moiMoi, setMoiMoi] = useState<LoiMoi | null>(null);
  // Hồ sơ nhân viên (Quản lý nhân sự) — để hiện liên kết và đồng bộ ngược họ tên, chức danh
  const { ds: dsNV } = useNhanVien();
  const hoSoCua = (u: UserProfile) => dsNV.find(n => n.uid === u.uid);
  /** Chỉ admin được bấm vào chính mình để sửa; người khác chỉ mở được người khác */
  const duocSuaNguoi = (u: UserProfile) => u.uid !== user?.uid || quyen.laAdmin;

  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'users'), s => {
      setDsNguoi(s.docs.map(d => ({ uid: d.id, ...(d.data() as any) } as UserProfile)));
      setLoading(false);
    }, err => { console.error('Lỗi tải nhân sự:', err); setLoading(false); });
    const u2 = onSnapshot(DOC_LOI_MOI, s => setLoiMoi(((s.data() as any)?.ds || []) as LoiMoi[]),
      err => console.error('Lỗi tải lời mời:', err));
    return () => { u1(); u2(); };
  }, []);

  const tenToi = userProfile?.ten_that || user?.displayName || '';
  const mauMoi = (nv?: NhanVien): LoiMoi => ({
    email: nv?.email?.trim().toLowerCase() || '', ten_that: nv?.hoTen || '', chuc_danh: nv?.chucVu || '',
    vaiTro: nv && viTriCua(nv) && quyen.vaiTroGanDuoc.includes(viTriCua(nv)) ? [viTriCua(nv)] : [],
    quanLyBoi: (nv ? uidQuanLyCua(nv, dsNV) : '') || (quyen.quanLyToanBo ? '' : user?.uid || ''), moiBoi: tenToi, moiLuc: '',
    ...(nv ? { nhanVienId: nv.id, maNV: nv.maNV } : {}),
  });

  // Đến từ nút "Tạo tài khoản" ở Hồ sơ nhân viên → mở sẵn form cho hồ sơ đó
  const daMoTuHoSo = useRef(false);
  useEffect(() => {
    if (daMoTuHoSo.current || dsNV.length === 0) return;
    daMoTuHoSo.current = true;
    const id = layHoSoChoTaoTK();
    const nv = id ? dsNV.find(n => n.id === id) : undefined;
    if (nv && !nv.uid) setMoiMoi(mauMoi(nv));
  }, [dsNV]);

  const ghiNhatKy = (hanhDong: string, chiTiet: string) =>
    addDoc(collection(db, 'activities'), {
      userId: user?.uid || '', userName: tenToi, userEmail: user?.email || '',
      action: hanhDong, details: chiTiet, timestamp: serverTimestamp(),
    }).catch(() => { /* nhật ký không chặn thao tác chính */ });

  /* ── Lời mời: người được mời đã đăng nhập thì áp vai trò ngay ── */
  useEffect(() => {
    if (loading || loiMoi.length === 0 || quyen.vaiTroGanDuoc.length === 0) return;
    const khop = loiMoi.filter(m => dsNguoi.some(u => u.email?.toLowerCase() === m.email && laChoDuyet(u)));
    if (khop.length === 0) return;
    (async () => {
      for (const m of khop) {
        const u = dsNguoi.find(x => x.email?.toLowerCase() === m.email)!;
        try {
          const { role, roles } = moRongVaiTro(m.vaiTro);
          const nv = m.nhanVienId ? dsNV.find(n => n.id === m.nhanVienId) : undefined;
          // Quản lý trực tiếp: theo hồ sơ nhân viên (lúc kích hoạt), không có thì theo lời mời
          const ql = uidQuanLyCua(nv, dsNV) || m.quanLyBoi;
          await updateDoc(doc(db, 'users', u.uid), {
            role, roles, viTriChon: m.vaiTro,
            ...(m.ten_that ? { ten_that: m.ten_that } : {}),
            ...(m.chuc_danh ? { chuc_danh: m.chuc_danh } : {}),
            ...(ql ? { quanLyBoi: ql } : {}),
          });
          // Liên kết hồ sơ nhân viên đã chọn khi mời
          if (nv && !nv.uid) await lienKetHoSo(nv, u.uid, dsNV).catch(e => console.warn('Không liên kết được hồ sơ:', e));
        } catch (err) {
          console.error('Không áp được lời mời cho', m.email, err);
          return;
        }
      }
      try {
        await setDoc(DOC_LOI_MOI, { ds: loiMoi.filter(m => !khop.includes(m)) });
        showSuccess(`Đã kích hoạt ${khop.length} tài khoản theo lời mời.`);
      } catch (err) { console.error('Lỗi cập nhật lời mời:', err); }
    })();
  }, [loading, loiMoi, dsNguoi, dsNV]);

  /* ── Phạm vi nhìn thấy ── */
  const trongPhamVi = (u: UserProfile) => {
    // Admin, CEO, Office Admin sắp xếp tổ chức nên thấy toàn bộ
    if (quyen.quanLyToanBo || quyen.suaToChuc) return true;
    if (u.uid === user?.uid) return true;
    if (laChoDuyet(u)) return true;
    if (u.quanLyBoi === user?.uid) return true;
    return vaiTroCuaNguoi(u).some(v => quyen.vaiTroGanDuoc.includes(v));
  };

  const dsHienThi = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return dsNguoi
      .filter(trongPhamVi)
      .filter(u => !t || `${u.ten_that} ${u.displayName} ${u.email} ${u.chuc_danh}`.toLowerCase().includes(t))
      .filter(u => !locVaiTro || (locVaiTro === 'pending' ? laChoDuyet(u) : vaiTroCuaNguoi(u).includes(locVaiTro)))
      .sort((a, b) => Number(laChoDuyet(b)) - Number(laChoDuyet(a)) || tenNguoi(a).localeCompare(tenNguoi(b)));
  }, [dsNguoi, tim, locVaiTro, quyen]);

  const loiMoiHienThi = loiMoi.filter(m => quyen.quanLyToanBo || m.quanLyBoi === user?.uid || m.vaiTro.some(v => quyen.vaiTroGanDuoc.includes(v)));
  const soChoDuyet = dsHienThi.filter(laChoDuyet).length;
  const coTheThem = quyen.vaiTroGanDuoc.length > 0;

  const nutTab = (k: typeof tab, nhan: string) => (
    <button key={k} onClick={() => setTab(k)}
      className={`px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${
        tab === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
      {nhan}
    </button>
  );

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <ShieldCheck className="text-indigo-600" size={24} /> Nhân Sự & Phân Quyền
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {quyen.quanLyToanBo
              ? 'Toàn bộ nhân sự · gán vai trò, thêm/bớt người dùng, phân quyền các bước phê duyệt'
              : quyen.suaToChuc
                ? 'Toàn bộ nhân sự · gán quản lý trực tiếp cho mọi người, phân quyền HR Manager và nhân viên HCNS, chia sẻ quyền màn hình HCNS'
                : `Nhân sự trong phạm vi quản lý của ${tenToi || 'anh chị'} · ${quyen.vaiTro.map(v => timVaiTro(v)?.ten).join(', ')}`}
          </p>
        </div>
        {coTheThem && tab === 'nhan_su' && (
          <button onClick={() => setMoiMoi(mauMoi())}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
            <UserPlus size={14} /> Thêm người dùng
          </button>
        )}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit flex-wrap">
        {nutTab('nhan_su', `Nhân sự (${dsHienThi.length})`)}
        {nutTab('phe_duyet', 'Phân quyền phê duyệt')}
        {nutTab('vai_tro', 'Cơ cấu & phân quyền')}
      </div>

      {tab === 'nhan_su' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Nhân sự', String(dsHienThi.filter(u => !laChoDuyet(u)).length), 'text-slate-800'],
              ['Chờ phân quyền', String(soChoDuyet), soChoDuyet ? 'text-rose-600' : 'text-slate-400'],
              ['Lời mời chờ đăng nhập', String(loiMoiHienThi.length), loiMoiHienThi.length ? 'text-amber-600' : 'text-slate-400'],
              ['Vai trò bạn gán được', String(quyen.vaiTroGanDuoc.length), 'text-indigo-600'],
            ].map(([n, v, m]) => (
              <div key={n} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div>
                <div className={`text-xl font-black mt-1 ${m}`}>{v}</div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm tên, email, chức danh…"
                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600" />
              </div>
              <select value={locVaiTro} onChange={e => setLocVaiTro(e.target.value)}
                className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600">
                <option value="">Tất cả vai trò</option>
                <option value="pending">Chờ phân quyền</option>
                {VAI_TRO.map(v => <option key={v.ma} value={v.ma}>{v.ten} — {v.tenViet}</option>)}
              </select>
            </div>

            {loading ? (
              <div className="py-16 flex items-center justify-center text-slate-400"><Loader2 className="animate-spin mr-2" size={18} /> Đang tải…</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[760px]">
                  <thead>
                    <tr className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
                      <th className="px-4 py-3">Nhân sự</th>
                      <th className="px-4 py-3">Vai trò</th>
                      <th className="px-4 py-3">Quản lý trực tiếp</th>
                      <th className="px-4 py-3">Quyền chia sẻ</th>
                      <th className="px-4 py-3 w-16"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loiMoiHienThi.map(m => (
                      <tr key={`moi_${m.email}`} className="bg-amber-100/40">
                        <td className="px-4 py-3">
                          <div className="font-black text-slate-800">{m.ten_that || m.email}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1"><Mail size={11} /> {m.email}</div>
                          {m.maNV && <div className="text-[10px] font-bold text-emerald-700 mt-0.5">Hồ sơ {m.maNV}{(() => { const nv = dsNV.find(n => n.id === m.nhanVienId); return nv?.phongBan ? ` · ${nv.phongBan}` : ''; })()}</div>}
                          <div className="text-[10px] font-black text-amber-700 uppercase tracking-widest mt-0.5">Chờ đăng nhập lần đầu</div>
                        </td>
                        <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{m.vaiTro.map(v => <NhanVaiTro key={v} ma={v} />)}</div></td>
                        <td className="px-4 py-3 text-slate-600">{tenNguoi(dsNguoi.find(u => u.uid === m.quanLyBoi))}</td>
                        <td className="px-4 py-3 text-slate-400">—</td>
                        <td className="px-4 py-3 text-right">
                          <button title="Huỷ lời mời" onClick={() => showConfirm({
                            title: 'Huỷ lời mời', message: `Huỷ lời mời ${m.email}?`,
                            onConfirm: async () => {
                              try {
                                await setDoc(DOC_LOI_MOI, { ds: loiMoi.filter(x => x.email !== m.email) });
                                showSuccess('Đã huỷ lời mời.');
                              } catch (err) { console.error(err); showError('Không huỷ được lời mời.'); }
                            },
                          })} className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {dsHienThi.map(u => {
                      const vt = vaiTroCuaNguoi(u);
                      const cu = vaiTroCuCuaNguoi(u);
                      const cho = laChoDuyet(u);
                      const quanLy = dsNguoi.find(x => x.uid === u.quanLyBoi);
                      const chiaSe = (u.quyenThem || []).length;
                      return (
                        <tr key={u.uid} onClick={() => duocSuaNguoi(u) && setDangSua(u)}
                          className={`${duocSuaNguoi(u) ? 'cursor-pointer' : ''} ${cho ? 'bg-rose-100/40' : 'hover:bg-slate-100/60'}`}>
                          <td className="px-4 py-3">
                            <div className="font-black text-slate-800">{tenNguoi(u)}{u.uid === user?.uid && <span className="ml-1.5 text-[10px] text-indigo-600">(bạn)</span>}</div>
                            <div className="text-[11px] text-slate-500">{u.email}{u.chuc_danh ? ` · ${u.chuc_danh}` : ''}</div>
                            {(() => {
                              const nv = hoSoCua(u);
                              if (nv) return <div className="text-[10px] font-bold text-emerald-700 mt-0.5">Hồ sơ {nv.maNV}{nv.phongBan ? ` · ${nv.phongBan}` : ''}{nv.trangThai === 'nghi_viec' ? ' · đã nghỉ việc' : ''}</div>;
                              return !cho ? <div className="text-[10px] font-black text-amber-600 mt-0.5">Chưa có hồ sơ nhân sự</div> : null;
                            })()}
                            {cho && <div className="text-[10px] font-black text-rose-600 uppercase tracking-widest mt-0.5">{u.nghiViec ? 'Đã nghỉ việc · đã thu hồi quyền' : 'Chờ phân quyền'}</div>}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {vt.map(v => <NhanVaiTro key={v} ma={v} />)}
                              {cu.map(v => (
                                <span key={v} title="Vai trò của hệ cũ — gán vai trò mới để thay thế"
                                  className="text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-wide border border-dashed border-slate-300 text-slate-500">
                                  {v} (cũ)
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{quanLy ? tenNguoi(quanLy) : <span className="text-slate-300">—</span>}</td>
                          <td className="px-4 py-3">
                            {chiaSe ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-black text-indigo-700"><Share2 size={12} /> {chiaSe} quyền</span>
                            ) : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {coXemNhu && u.uid !== user?.uid && !cho && (
                              <button onClick={e => { e.stopPropagation(); batXemNhu(u); showSuccess(`Bản demo: đang xem như ${tenNguoi(u)}.`); }}
                                title="Bản demo: xem và thao tác như người này"
                                className="p-2 mr-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-amber-600 hover:border-amber-300 cursor-pointer">
                                <Eye size={15} />
                              </button>
                            )}
                            {duocSuaNguoi(u) && (
                              <button onClick={e => { e.stopPropagation(); setDangSua(u); }} title="Phân quyền"
                                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-indigo-600 hover:border-indigo-300 cursor-pointer">
                                <KeyRound size={15} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {dsHienThi.length === 0 && loiMoiHienThi.length === 0 && (
                  <div className="py-16 text-center text-slate-400">
                    <Users size={40} className="mx-auto mb-2 text-slate-200" />
                    <p className="text-sm">Không có nhân sự phù hợp</p>
                  </div>
                )}
              </div>
            )}
          </div>
          {!quyen.quanLyToanBo && (
            <p className="text-[11px] text-slate-500">
              Người mới đăng nhập Google lần đầu sẽ hiện ở dòng "Chờ phân quyền". Gán vai trò nhân viên của bộ phận là họ vào nhóm của bạn.
            </p>
          )}
        </>
      )}

      {tab === 'phe_duyet' && <MaTranPheDuyet dsNguoi={dsNguoi} tenToi={tenToi} ghiNhatKy={ghiNhatKy} />}

      {tab === 'vai_tro' && <CoCauToChuc cheDo="phan_quyen" />}

      {dangSua && (
        <SuaNguoiDung nguoi={dangSua} dsNguoi={dsNguoi} hoSo={hoSoCua(dangSua)} dsNV={dsNV} onClose={() => setDangSua(null)} ghiNhatKy={ghiNhatKy} />
      )}
      {moiMoi && (
        <MoiNguoiDung
          mau={moiMoi} dsNguoi={dsNguoi} loiMoi={loiMoi} dsNV={dsNV} onClose={() => setMoiMoi(null)} ghiNhatKy={ghiNhatKy}
          moHoSo={onNavigateToTab ? () => { setMoiMoi(null); onNavigateToTab('hr-employees'); } : undefined}
        />
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   CHỌN VAI TRÒ — dùng chung cho sửa và mời
   ══════════════════════════════════════════════════════════════════ */

const ChonVaiTro: React.FC<{ chon: string[]; doi: (v: string[]) => void; ganDuoc: string[] }> = ({ chon, doi, ganDuoc }) => (
  <div className="space-y-3">
    {THU_TU_CAP.map(cap => {
      const ds = VAI_TRO.filter(v => v.cap === cap && (ganDuoc.includes(v.ma) || chon.includes(v.ma)));
      if (ds.length === 0) return null;
      return (
        <div key={cap}>
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">{NHAN_CAP[cap]}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {ds.map(v => {
              const co = chon.includes(v.ma);
              const khoa = !ganDuoc.includes(v.ma);
              return (
                <button key={v.ma} type="button" disabled={khoa}
                  onClick={() => doi(co ? chon.filter(x => x !== v.ma) : [...chon, v.ma])}
                  title={khoa ? 'Vai trò ngoài phạm vi bạn được gán — giữ nguyên' : v.moTa}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left text-[11px] font-black uppercase tracking-wide cursor-pointer disabled:cursor-not-allowed ${
                    co ? 'bg-indigo-100 border-indigo-300 text-indigo-800' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'}`}>
                  <span className="truncate">{v.ten}<span className="block text-[10px] normal-case font-bold text-slate-500 tracking-normal">{v.tenViet}</span></span>
                  {khoa ? <Lock size={13} className="text-slate-400 shrink-0" /> : co && <Check size={14} className="text-indigo-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      );
    })}
  </div>
);

/** Người làm được quản lý trực tiếp: CEO, ban giám đốc, trưởng bộ phận (không gồm admin hệ thống) */
const rolesCuaNguoi = (u: UserProfile) => (Array.isArray(u.roles) && u.roles.length ? u.roles : u.role ? [u.role] : []);

/** Ô chọn quản lý trực tiếp — nhóm trưởng bộ phận phụ trách lên đầu */
const ChonQuanLy: React.FC<{ value: string; onChange: (v: string) => void; dsNguoi: UserProfile[]; vaiTro: string[]; disabled?: boolean; cls: string }> =
  ({ value, onChange, dsNguoi, vaiTro, disabled, cls }) => {
    const nhom = nhomQuanLy(dsNguoi, rolesCuaNguoi, vaiTro);
    const hienTai = value && !nhom.some(n => n.ds.some(u => u.uid === value)) ? dsNguoi.find(u => u.uid === value) : undefined;
    return (
      <>
        <select value={value} onChange={e => onChange(e.target.value)} disabled={disabled} className={cls}>
          <option value="">— Không có —</option>
          {nhom.map(n => (
            <optgroup key={n.ten} label={n.ten}>
              {n.ds.map(u => <option key={u.uid} value={u.uid}>{tenNguoi(u)} · {tenVaiTroQuanLy(rolesCuaNguoi(u))}</option>)}
            </optgroup>
          ))}
          {hienTai && <option value={hienTai.uid}>{tenNguoi(hienTai)}{hienTai.chuc_danh ? ` · ${hienTai.chuc_danh}` : ''}</option>}
        </select>
        {nhom.length === 0 && !value && (
          <p className="text-[11px] text-amber-700 mt-1">Chưa có tài khoản CEO hoặc trưởng bộ phận. Tạo tài khoản và gán vai trò quản lý cho họ trước.</p>
        )}
      </>
    );
  };

/* ══════════════════════════════════════════════════════════════════
   SỬA QUYỀN MỘT NGƯỜI
   ══════════════════════════════════════════════════════════════════ */

const SuaNguoiDung: React.FC<{
  nguoi: UserProfile; dsNguoi: UserProfile[]; onClose: () => void;
  ghiNhatKy: (a: string, b: string) => Promise<any>;
  hoSo?: NhanVien; dsNV: NhanVien[];
}> = ({ nguoi, dsNguoi, onClose, ghiNhatKy, hoSo, dsNV }) => {
  const { user } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();

  const vtBanDau = vaiTroCuaNguoi(nguoi);
  const [vaiTro, setVaiTro] = useState<string[]>(vtBanDau);
  const [ten, setTen] = useState(nguoi.ten_that || '');
  const [chucDanh, setChucDanh] = useState(nguoi.chuc_danh || '');
  const [quanLyBoi, setQuanLyBoi] = useState(nguoi.quanLyBoi || uidQuanLyCua(hoSo, dsNV) || (quyen.suaToChuc ? '' : user?.uid || ''));
  const [quyenThem, setQuyenThem] = useState<string[]>(nguoi.quyenThem || []);
  const [dangLuu, setDangLuu] = useState(false);
  // Tài khoản chưa có hồ sơ (tự đăng nhập, không qua lời mời): chọn hồ sơ để liên kết
  const dsHoSoTrong = hoSoChuaCoTK(dsNV);
  const [hoSoMoi, setHoSoMoi] = useState(() => hoSo ? '' : (dsHoSoTrong.find(n => n.email && n.email.trim().toLowerCase() === nguoi.email?.toLowerCase())?.id || ''));
  const nvMoi = dsHoSoTrong.find(n => n.id === hoSoMoi);

  const cu = vaiTroCuCuaNguoi(nguoi);

  // Quyền đã có sẵn theo vai trò thì không cần chia sẻ thêm
  const tabSan = new Set<string>();
  vaiTro.forEach(m => { const t = timVaiTro(m)?.tabs; if (Array.isArray(t)) t.forEach(x => tabSan.add(x)); });
  // 'delivery' (Giao nhận chuyển bước) đi kèm bước "Tạo phiếu giao nhận chuyển bước" bên dưới — không chia sẻ riêng
  const tabChiaSeDuoc = (quyen.toanBo ? Object.keys(TEN_TAB) : Array.from(quyen.tabDuoc))
    .filter(t => !['my-tasks', 'users', 'delivery'].includes(t) && !tabSan.has(t));
  const buocChiaSeDuoc = BUOC_DUYET.filter(b => quyen.duocDuyet(b.ma));
  const hienChiaSe = quyen.giaoQuyenDuoc && !vaiTro.some(v => timVaiTro(v)?.tabs === '*');

  const doiQuyenThem = (k: string) => setQuyenThem(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]);

  const luu = async () => {
    setDangLuu(true);
    try {
      // Giữ vai trò cũ khi chưa gán vai trò mới nào, để không khoá nhầm người đang dùng
      const { role, roles } = vaiTro.length
        ? moRongVaiTro(vaiTro)
        : cu.length ? { role: cu[0], roles: cu } : moRongVaiTro([]);
      await updateDoc(doc(db, 'users', nguoi.uid), {
        role, roles, viTriChon: vaiTro,
        ten_that: ten.trim(), chuc_danh: hoSo ? (hoSo.chucVu || chucDanh.trim()) : chucDanh.trim(),
        quanLyBoi: quanLyBoi || '',
        quyenThem: hienChiaSe ? quyenThem : (nguoi.quyenThem || []),
      });
      // Liên kết hồ sơ vừa chọn: thông tin hồ sơ là gốc, ghi đè họ tên / chức danh tài khoản
      if (!hoSo && nvMoi) {
        await lienKetHoSo(nvMoi, nguoi.uid, dsNV);
        await dongBoTaiKhoanTuHoSo({ ...nvMoi, uid: nguoi.uid }, undefined, quanLyBoi || uidQuanLyCua(nvMoi, dsNV) || '');
      }
      // Quản lý trực tiếp đổi ở đây thì ghi ngược về hồ sơ nhân viên (theo hồ sơ của người quản lý)
      const hsLienKet = hoSo || nvMoi;
      if (hsLienKet && quanLyBoi !== (nguoi.quanLyBoi || '')) {
        const qlNv = quanLyBoi ? dsNV.find(x => x.uid === quanLyBoi)?.id : '';
        if (qlNv !== undefined) await updateDoc(doc(db, 'hrEmployees', hsLienKet.id), { quanLyNvId: qlNv }).catch(e => console.warn('Không ghi được quản lý vào hồ sơ:', e));
      }
      // Đổi họ tên / chức danh thì ghi luôn về hồ sơ nhân viên đã liên kết
      // (chức danh theo vị trí trong hồ sơ nên không ghi ngược)
      if (hoSo && ten.trim() !== hoSo.hoTen) {
        await dongBoHoSoTuTaiKhoan(hoSo.id, ten.trim(), hoSo.chucVu || '').catch(e => console.warn('Không đồng bộ được hồ sơ nhân viên:', e));
      }
      await ghiNhatKy('Cập nhật phân quyền',
        `${tenNguoi(nguoi)}: ${vaiTro.map(v => timVaiTro(v)?.ten).join(', ') || 'chờ phân quyền'}${quyenThem.length ? ` · chia sẻ ${quyenThem.length} quyền` : ''}`);
      showSuccess(`Đã cập nhật quyền cho ${tenNguoi(nguoi)}.`);
      onClose();
    } catch (err) {
      console.error('Lỗi cập nhật phân quyền:', err);
      showError('Không lưu được. Trên hệ thống thật, chỉ tài khoản admin được sửa hồ sơ người khác cho tới khi admin cập nhật rules Firestore.');
    } finally {
      setDangLuu(false);
    }
  };

  /** Trưởng bộ phận: gỡ khỏi nhóm. Admin/CEO: xoá hẳn tài khoản. */
  const bot = () => {
    if (quyen.quanLyToanBo) {
      return showConfirm({
        title: 'Xoá tài khoản',
        message: `Xoá tài khoản ${tenNguoi(nguoi)} (${nguoi.email})? Toàn bộ vai trò, quyền và liên kết hồ sơ bị xoá.`
          + ' Muốn cấp lại cho email này: bấm "Thêm người dùng" như tài khoản mới — hệ thống tự gửi email đặt lại mật khẩu để người đó đăng nhập lại.',
        onConfirm: async () => {
          try {
            await deleteDoc(doc(db, 'users', nguoi.uid));
            if (hoSo) await updateDoc(doc(db, 'hrEmployees', hoSo.id), { uid: '' }).catch(() => {});
            await ghiNhatKy('Xoá nhân sự', `${tenNguoi(nguoi)} (${nguoi.email})`);
            showSuccess('Đã xoá tài khoản.');
            onClose();
          } catch (err) { console.error(err); showError('Không xoá được tài khoản.'); }
        },
      });
    }
    showConfirm({
      title: 'Gỡ khỏi bộ phận',
      message: `Gỡ ${tenNguoi(nguoi)} khỏi bộ phận của bạn? Các vai trò bạn đã gán và quyền chia sẻ sẽ bị thu hồi.`,
      onConfirm: async () => {
        try {
          const conLai = vtBanDau.filter(v => !quyen.vaiTroGanDuoc.includes(v));
          const { role, roles } = moRongVaiTro(conLai);
          await updateDoc(doc(db, 'users', nguoi.uid), { role, roles, viTriChon: conLai, quanLyBoi: '', quyenThem: [] });
          await ghiNhatKy('Gỡ nhân sự khỏi bộ phận', tenNguoi(nguoi));
          showSuccess('Đã gỡ khỏi bộ phận.');
          onClose();
        } catch (err) { console.error(err); showError('Không gỡ được.'); }
      },
    });
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const dsQuanLy = dsNguoi.filter(u => u.uid !== nguoi.uid);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight truncate">{tenNguoi(nguoi)}</h3>
            <p className="text-[11px] text-slate-500 truncate">{nguoi.email}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Họ và tên</label>
              <input value={ten} onChange={e => setTen(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Chức danh</label>
              <input value={hoSo ? (hoSo.chucVu || chucDanh) : chucDanh} onChange={e => setChucDanh(e.target.value)} disabled={!!hoSo}
                title={hoSo ? 'Theo vị trí nhân sự trong hồ sơ nhân viên' : ''} className={`${inputCls} disabled:bg-slate-100`} />
            </div>
            {hoSo ? (
              <p className="sm:col-span-2 text-[11px] -mt-2 text-emerald-700">
                Liên kết hồ sơ nhân viên {hoSo.maNV} · {hoSo.phongBan || '—'}: chức danh theo vị trí trong hồ sơ (đổi ở Hồ sơ nhân viên); sửa họ tên ở đây sẽ cập nhật luôn hồ sơ. Phiếu cá nhân (nghỉ phép, công tác, tạm ứng…) do CEO duyệt.
              </p>
            ) : (
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-black text-amber-700 uppercase tracking-widest mb-1.5">Liên kết hồ sơ nhân viên</label>
                <select value={hoSoMoi} onChange={e => setHoSoMoi(e.target.value)} className={inputCls}>
                  <option value="">— Chưa liên kết —</option>
                  {dsHoSoTrong.map(n => <option key={n.id} value={n.id}>{n.maNV} · {n.hoTen}{n.chucVu ? ` · ${n.chucVu}` : ''}{n.email ? ` · ${n.email}` : ''}</option>)}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  {nvMoi ? `Lưu sẽ lấy họ tên, chức vụ, phòng ban, mã NV theo hồ sơ ${nvMoi.maNV}.` : 'Tài khoản này chưa có hồ sơ. Chưa thấy trong danh sách thì HCNS tạo hồ sơ ở Quản lý nhân sự → Hồ sơ nhân viên trước.'}
                </p>
              </div>
            )}
          </div>

          <div>
            <div className="text-[11px] font-black text-indigo-700 uppercase tracking-widest mb-2 flex items-center gap-1.5"><BadgeCheck size={14} /> Vai trò</div>
            {cu.length > 0 && (
              <p className="text-[11px] text-slate-500 mb-2">
                Đang dùng vai trò hệ cũ: <b>{cu.join(', ')}</b>. Gán vai trò mới bên dưới để chuyển sang phân quyền mới.
              </p>
            )}
            <ChonVaiTro chon={vaiTro} doi={setVaiTro} ganDuoc={quyen.vaiTroGanDuoc} />
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Quản lý trực tiếp</label>
            <ChonQuanLy value={quanLyBoi} onChange={setQuanLyBoi} dsNguoi={dsQuanLy} vaiTro={vaiTro} disabled={!quyen.suaToChuc} cls={inputCls} />
          </div>

          {hienChiaSe && (tabChiaSeDuoc.length > 0 || buocChiaSeDuoc.length > 0) && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-100/40 p-4 space-y-3">
              <div className="text-[11px] font-black text-indigo-700 uppercase tracking-widest flex items-center gap-1.5">
                <Share2 size={14} /> Chia sẻ quyền hạn của bạn
              </div>
              <p className="text-[11px] text-slate-600">Chỉ chia sẻ được những quyền bạn đang có. Quyền đã có sẵn theo vai trò không cần chọn.</p>
              {tabChiaSeDuoc.length > 0 && (
                <div>
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Màn hình</div>
                  <div className="flex flex-wrap gap-1.5">
                    {tabChiaSeDuoc.map(t => (
                      <button key={t} type="button" onClick={() => doiQuyenThem(t)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          quyenThem.includes(t) ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
                        {TEN_TAB[t] || t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {buocChiaSeDuoc.length > 0 && (
                <div>
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bước phê duyệt</div>
                  <div className="flex flex-wrap gap-1.5">
                    {buocChiaSeDuoc.map(b => {
                      const k = `duyet:${b.ma}`;
                      return (
                        <button key={k} type="button" onClick={() => doiQuyenThem(k)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                            quyenThem.includes(k) ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
                          {b.ten}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-between gap-2">
          {/* Chỉ gỡ được người đang giữ vai trò mình quản lý — Office Admin xem mọi người nhưng không gỡ người bộ phận khác */}
          {quyen.quanLyToanBo || vtBanDau.some(v => quyen.vaiTroGanDuoc.includes(v)) ? (
            <button onClick={bot}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">
              {quyen.quanLyToanBo ? <><Trash2 size={14} /> Xoá tài khoản</> : <><UserMinus size={14} /> Gỡ khỏi bộ phận</>}
            </button>
          ) : <span />}
          {nguoi.email && nguoi.uid !== user?.uid && (
            <button onClick={async () => {
              try { await sendPasswordResetEmail(auth, nguoi.email!); showSuccess(`Đã gửi email đặt lại mật khẩu tới ${nguoi.email}.`); }
              catch { showError('Không gửi được email đặt lại mật khẩu.'); }
            }} title="Gửi email để người dùng tự đặt mật khẩu mới"
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer">
              <KeyRound size={14} /> Đặt lại mật khẩu
            </button>
          )}
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={luu} disabled={dangLuu}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Lưu phân quyền
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   THÊM NGƯỜI DÙNG (LỜI MỜI THEO EMAIL)
   ══════════════════════════════════════════════════════════════════ */

const MoiNguoiDung: React.FC<{
  mau: LoiMoi; dsNguoi: UserProfile[]; loiMoi: LoiMoi[]; dsNV: NhanVien[]; onClose: () => void;
  ghiNhatKy: (a: string, b: string) => Promise<any>; moHoSo?: () => void;
}> = ({ mau, dsNguoi, loiMoi, dsNV, onClose, ghiNhatKy, moHoSo }) => {
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();
  const [f, setF] = useState<LoiMoi>(mau);
  const [dangLuu, setDangLuu] = useState(false);
  // Cách đăng nhập: tạo sẵn mật khẩu (mặc định) hoặc mời đăng nhập Google
  const [cach, setCach] = useState<'mat_khau' | 'google'>('mat_khau');
  const [matKhau, setMatKhau] = useState(() => sinhMatKhau());
  const [nhapLai, setNhapLai] = useState('');
  const [hienMK, setHienMK] = useState(true);
  const [ketQua, setKetQua] = useState<{ ten: string; email: string; matKhau: string } | null>(null);
  const loiMK = cach === 'mat_khau' ? kiemTraMatKhau(matKhau) : '';

  // Chỉ tạo tài khoản cho hồ sơ đã có ở Quản lý nhân sự, còn làm việc, chưa có tài khoản và chưa được mời
  const daMoi = new Set(loiMoi.map(m => m.nhanVienId).filter(Boolean));
  const dsHoSo = hoSoChuaCoTK(dsNV).filter(n => !daMoi.has(n.id) || n.id === mau.nhanVienId)
    .sort((a, b) => (a.maNV || '').localeCompare(b.maNV || ''));
  const nv = dsNV.find(n => n.id === f.nhanVienId);
  const chonHoSo = (id: string) => {
    const n = dsNV.find(x => x.id === id);
    setF(p => n
      ? { ...p, nhanVienId: n.id, maNV: n.maNV, ten_that: n.hoTen, chuc_danh: n.chucVu || '', email: n.email?.trim().toLowerCase() || '',
          quanLyBoi: uidQuanLyCua(n, dsNV) || p.quanLyBoi,
          // Vai trò gợi ý theo vị trí nhân sự trong hồ sơ (người tạo được gán vai trò đó)
          vaiTro: viTriCua(n) && quyen.vaiTroGanDuoc.includes(viTriCua(n)) ? [viTriCua(n)] : p.vaiTro }
      : { ...p, nhanVienId: undefined, maNV: undefined, ten_that: '', chuc_danh: '', email: '' });
  };

  const luu = async () => {
    if (!nv) return showError('Chọn hồ sơ nhân viên. Chưa có hồ sơ thì tạo ở Quản lý nhân sự → Hồ sơ nhân viên trước.', 'Chưa chọn hồ sơ');
    const email = f.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError('Email không hợp lệ.', 'Thiếu thông tin');
    if (f.vaiTro.length === 0) return showError('Chọn ít nhất một vai trò.', 'Thiếu vai trò');
    const daCo = dsNguoi.find(u => u.email?.toLowerCase() === email);
    if (daCo && !laChoDuyet(daCo)) {
      return showError(`${email} đã có tài khoản (${tenNguoi(daCo)}). Bấm vào người đó trong danh sách để sửa quyền.`, 'Đã có tài khoản');
    }
    if (cach === 'mat_khau') {
      if (daCo) return showError(`${email} đã đăng nhập hệ thống (đang chờ phân quyền). Chọn "Mời đăng nhập Google" hoặc phân quyền trực tiếp cho người đó trong danh sách.`, 'Đã có tài khoản');
      if (loiMK) return showError(loiMK, 'Mật khẩu chưa hợp lệ');
      if (!hienMK && nhapLai !== matKhau) return showError('Mật khẩu nhập lại không khớp.', 'Mật khẩu chưa khớp');
    }
    setDangLuu(true);
    if (cach === 'mat_khau') {
      try {
        // Tạo tài khoản đăng nhập trên App phụ (người tạo không bị đăng xuất), rồi gán vai trò và liên kết hồ sơ
        const uid = await taoTaiKhoanMatKhau(email, matKhau, nv.hoTen, nv.chucVu || '');
        const { role, roles } = moRongVaiTro(f.vaiTro);
        await updateDoc(doc(db, 'users', uid), {
          role, roles, ten_that: nv.hoTen, chuc_danh: nv.chucVu || '',
          quanLyBoi: f.quanLyBoi || uidQuanLyCua(nv, dsNV) || '',
        });
        if ((nv.email || '').trim().toLowerCase() !== email) {
          await updateDoc(doc(db, 'hrEmployees', nv.id), { email }).catch(e => console.warn('Không ghi được email vào hồ sơ:', e));
        }
        await lienKetHoSo({ ...nv, email }, uid, dsNV).catch(e => console.warn('Không liên kết được hồ sơ:', e));
        await ghiNhatKy('Tạo tài khoản mật khẩu', `${nv.maNV} ${nv.hoTen} · ${email}: ${f.vaiTro.map(v => timVaiTro(v)?.ten).join(', ')}`);
        setKetQua({ ten: nv.hoTen, email, matKhau });
      } catch (err: any) {
        if (err?.code === 'auth/email-already-in-use' && !daCo) {
          // Email còn tài khoản đăng nhập cũ (hồ sơ người dùng đã bị xoá) — trình duyệt không xoá được tài khoản Firebase của người khác.
          // Dùng lại tài khoản đó: lưu vai trò đã chọn làm lời mời + gửi email đặt lại mật khẩu; đăng nhập lại là kích hoạt như mới.
          try {
            const moi: LoiMoi = { ...f, email, ten_that: nv.hoTen, chuc_danh: nv.chucVu || '', nhanVienId: nv.id, maNV: nv.maNV, moiLuc: new Date().toLocaleDateString('vi-VN') };
            await setDoc(DOC_LOI_MOI, { ds: [...loiMoi.filter(m => m.email !== email && m.nhanVienId !== nv.id), moi] });
            if ((nv.email || '').trim().toLowerCase() !== email) {
              await updateDoc(doc(db, 'hrEmployees', nv.id), { email }).catch(e => console.warn('Không ghi được email vào hồ sơ:', e));
            }
            let daGui = true;
            try { await sendPasswordResetEmail(auth, email); } catch (e) { daGui = false; console.warn('Không gửi được email đặt lại mật khẩu:', e); }
            await ghiNhatKy('Kích hoạt lại tài khoản cũ', `${nv.maNV} ${nv.hoTen} · ${email}: ${f.vaiTro.map(v => timVaiTro(v)?.ten).join(', ')}`);
            showConfirm({
              title: 'Kích hoạt lại tài khoản cũ',
              message: `${email} còn tài khoản đăng nhập cũ (hồ sơ đã xoá trước đó). Hệ thống đã lưu vai trò vừa chọn`
                + (daGui ? ` và gửi email đặt lại mật khẩu tới ${email}.` : '. Chưa gửi được email đặt lại mật khẩu — bấm "Gửi email đặt lại mật khẩu" sau khi người đó có trong danh sách, hoặc để họ dùng "Quên mật khẩu".')
                + ' Người đó đặt mật khẩu mới (hoặc đăng nhập Google) là có đúng quyền như tài khoản mới.',
              onConfirm: () => {},
            });
            onClose();
          } catch (e2) {
            console.error('Lỗi kích hoạt lại tài khoản:', e2);
            showError('Không lưu được lời mời cho tài khoản cũ.', 'Không tạo được tài khoản');
          }
          return;
        }
        console.error('Lỗi tạo tài khoản:', err);
        showError(err?.message || 'Không tạo được tài khoản.', 'Không tạo được tài khoản');
      } finally {
        setDangLuu(false);
      }
      return;
    }
    try {
      const moi: LoiMoi = { ...f, email, ten_that: nv.hoTen, chuc_danh: nv.chucVu || '', nhanVienId: nv.id, maNV: nv.maNV, moiLuc: new Date().toLocaleDateString('vi-VN') };
      await setDoc(DOC_LOI_MOI, { ds: [...loiMoi.filter(m => m.email !== email && m.nhanVienId !== nv.id), moi] });
      // Hồ sơ chưa ghi email → lưu email đăng nhập vào hồ sơ
      if ((nv.email || '').trim().toLowerCase() !== email) {
        await updateDoc(doc(db, 'hrEmployees', nv.id), { email }).catch(e => console.warn('Không ghi được email vào hồ sơ:', e));
      }
      await ghiNhatKy('Thêm người dùng', `${nv.maNV} ${nv.hoTen} · ${email}: ${f.vaiTro.map(v => timVaiTro(v)?.ten).join(', ')}`);
      showSuccess(daCo
        ? `Đã thêm. ${tenNguoi(daCo)} đã đăng nhập nên vai trò được áp ngay.`
        : `Đã thêm ${email}. Người này đăng nhập Google lần đầu là có quyền ngay.`);
      onClose();
    } catch (err) {
      console.error('Lỗi thêm người dùng:', err);
      showError('Không thêm được. Trên hệ thống thật, chỉ admin ghi được cấu hình cho tới khi admin cập nhật rules Firestore.');
    } finally {
      setDangLuu(false);
    }
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const dsQuanLy = dsNguoi;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Thêm người dùng</h3>
            <p className="text-[11px] text-slate-500">Chọn hồ sơ nhân viên đã tạo ở Quản lý nhân sự, tạo mật khẩu đăng nhập (hoặc mời đăng nhập Google) và gán vai trò.</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-1.5"><IdCard size={13} /> Hồ sơ nhân viên *</label>
            <select value={f.nhanVienId || ''} onChange={e => chonHoSo(e.target.value)} className={inputCls}>
              <option value="">— Chọn hồ sơ ({dsHoSo.length} hồ sơ chưa có tài khoản) —</option>
              {dsHoSo.map(n => <option key={n.id} value={n.id}>{n.maNV} · {n.hoTen}{n.phongBan ? ` · ${n.phongBan}` : ''}{n.chucVu ? ` · ${n.chucVu}` : ''}</option>)}
            </select>
            {dsHoSo.length === 0 && (
              <div className="mt-2 p-3 rounded-lg border border-amber-200 bg-amber-100 text-[12px] text-amber-800 flex items-center justify-between gap-3">
                <span>Không còn hồ sơ nào chưa có tài khoản. Tạo hồ sơ nhân viên ở Quản lý nhân sự trước.</span>
                {moHoSo && (
                  <button onClick={moHoSo} className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-black uppercase tracking-widest text-amber-800 hover:bg-amber-200 cursor-pointer">
                    Hồ sơ nhân viên <ArrowRight size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
          {nv && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg border border-gray-100 bg-slate-100 text-[12px]">
                {[['Mã NV', nv.maNV], ['Họ và tên', nv.hoTen], ['Phòng ban', nv.phongBan || '—'], ['Chức vụ', nv.chucVu || '—']].map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{k}</div>
                    <div className="font-bold text-slate-800 truncate">{v}</div>
                  </div>
                ))}
                <p className="col-span-2 sm:col-span-4 text-[11px] text-slate-500">Thông tin lấy từ hồ sơ — muốn sửa thì sửa ở Hồ sơ nhân viên, tài khoản tự cập nhật theo.</p>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Email đăng nhập *</label>
                <input value={f.email} onChange={e => setF(p => ({ ...p, email: e.target.value }))} placeholder="ten@congty.vn" className={inputCls} />
                {!nv.email && <p className="text-[11px] text-amber-700 mt-1">Hồ sơ chưa có email — email nhập ở đây sẽ được lưu vào hồ sơ.</p>}
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Cách đăng nhập</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {([['mat_khau', 'Email + mật khẩu', 'Tạo sẵn mật khẩu, gửi cho nhân viên đăng nhập ngay'], ['google', 'Mời đăng nhập Google', 'Nhân viên tự đăng nhập bằng tài khoản Google của email này']] as const).map(([k, ten, mota]) => (
                    <button key={k} type="button" onClick={() => setCach(k)}
                      className={`text-left px-3 py-2 rounded-lg border cursor-pointer ${cach === k ? 'border-indigo-600 bg-indigo-100' : 'border-slate-200 hover:bg-slate-100'}`}>
                      <div className={`text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 ${cach === k ? 'text-indigo-700' : 'text-slate-700'}`}>
                        {k === 'mat_khau' ? <KeyRound size={13} /> : <Mail size={13} />} {ten}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{mota}</div>
                    </button>
                  ))}
                </div>
              </div>
              {cach === 'mat_khau' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mật khẩu *</label>
                    <div className="relative">
                      <input type={hienMK ? 'text' : 'password'} value={matKhau} onChange={e => setMatKhau(e.target.value)} autoComplete="new-password"
                        className={`${inputCls} pr-24 font-mono`} />
                      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                        <button type="button" title={hienMK ? 'Ẩn' : 'Hiện'} onClick={() => setHienMK(v => !v)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer">{hienMK ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                        <button type="button" title="Tạo mật khẩu ngẫu nhiên" onClick={() => { setMatKhau(sinhMatKhau()); setNhapLai(''); setHienMK(true); }} className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-700 cursor-pointer"><RefreshCw size={14} /></button>
                        <button type="button" title="Sao chép" onClick={() => navigator.clipboard?.writeText(matKhau).catch(() => {})} className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-700 cursor-pointer"><Copy size={14} /></button>
                      </div>
                    </div>
                    <p className={`text-[11px] mt-1 ${loiMK ? 'text-rose-600' : 'text-slate-500'}`}>{loiMK || `Tối thiểu ${DO_DAI_MAT_KHAU} ký tự, có chữ và số. Nhân viên nên đổi sau lần đăng nhập đầu.`}</p>
                  </div>
                  {!hienMK && (
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Nhập lại mật khẩu *</label>
                      <input type="password" value={nhapLai} onChange={e => setNhapLai(e.target.value)} autoComplete="new-password" className={inputCls} />
                      {nhapLai && nhapLai !== matKhau && <p className="text-[11px] text-rose-600 mt-1">Chưa khớp.</p>}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          <div>
            <div className="text-[11px] font-black text-indigo-700 uppercase tracking-widest mb-2">Vai trò *</div>
            <ChonVaiTro chon={f.vaiTro} doi={v => setF(p => ({ ...p, vaiTro: v }))} ganDuoc={quyen.vaiTroGanDuoc} />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Quản lý trực tiếp</label>
            <ChonQuanLy value={f.quanLyBoi} onChange={v => setF(p => ({ ...p, quanLyBoi: v }))} dsNguoi={dsQuanLy} vaiTro={f.vaiTro} disabled={!quyen.suaToChuc} cls={inputCls} />
            {(() => {
              const ql = nv?.quanLyNvId ? dsNV.find(x => x.id === nv.quanLyNvId) : undefined;
              if (!ql) return nv ? <p className="text-[11px] text-slate-500 mt-1">Hồ sơ chưa gán quản lý trực tiếp — gán ở Quản lý nhân sự → Hồ sơ nhân viên để app tự lấy.</p> : null;
              return ql.uid
                ? <p className="text-[11px] text-emerald-700 mt-1">Lấy từ hồ sơ nhân viên: {ql.hoTen}{ql.chucVu ? ` · ${ql.chucVu}` : ''}.</p>
                : <p className="text-[11px] text-amber-700 mt-1">Hồ sơ gán quản lý {ql.hoTen} nhưng người này chưa có tài khoản — khi {ql.hoTen} có tài khoản, app tự gán.</p>;
            })()}
          </div>
        </div>
        <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
            {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} {cach === 'mat_khau' ? 'Tạo tài khoản' : 'Thêm người dùng'}
          </button>
        </div>
        {ketQua && (
          <div className="absolute inset-0 bg-white rounded-lg flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
              <BadgeCheck size={20} className="text-emerald-600" />
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Đã tạo tài khoản</h3>
            </div>
            <div className="p-5 space-y-3 flex-1 overflow-y-auto">
              <p className="text-sm text-slate-700">Gửi thông tin đăng nhập cho <b>{ketQua.ten}</b>. Mật khẩu chỉ hiện một lần — sao chép ngay.</p>
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-200">
                {[['Địa chỉ', typeof window !== 'undefined' ? window.location.origin : ''], ['Email', ketQua.email], ['Mật khẩu', ketQua.matKhau]].map(([k, v]) => (
                  <div key={k} className="px-3 py-2 flex items-center justify-between gap-3">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest w-20 shrink-0">{k}</span>
                    <span className="flex-1 text-sm font-mono text-slate-800 truncate">{v}</span>
                  </div>
                ))}
              </div>
              <button onClick={() => navigator.clipboard?.writeText(`Đăng nhập EASYSYSTEM\nĐịa chỉ: ${window.location.origin}\nEmail: ${ketQua.email}\nMật khẩu: ${ketQua.matKhau}\n(Đổi mật khẩu sau khi đăng nhập lần đầu)`).then(() => showSuccess('Đã sao chép thông tin đăng nhập.')).catch(() => {})}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-600 text-indigo-700 text-[11px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
                <Copy size={14} /> Sao chép thông tin đăng nhập
              </button>
              <p className="text-[11px] text-slate-500">Ở màn đăng nhập, nhân viên nhập email vào ô "ID đăng nhập" và mật khẩu. Quên mật khẩu thì bấm "Quên mật khẩu" để nhận email đặt lại.</p>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex justify-end">
              <button onClick={onClose} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">Xong</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   MA TRẬN PHÊ DUYỆT — AI ĐƯỢC LÀM BƯỚC CHẶN NÀO
   ══════════════════════════════════════════════════════════════════ */

const MaTranPheDuyet: React.FC<{
  dsNguoi: UserProfile[]; tenToi: string; ghiNhatKy: (a: string, b: string) => Promise<any>;
}> = ({ dsNguoi, tenToi, ghiNhatKy }) => {
  const quyen = useQuyen();
  const { showSuccess, showError } = useAlert();
  const [nhap, setNhap] = useState<MaTranDuyet>(quyen.maTran);
  const [dangLuu, setDangLuu] = useState(false);
  const sua = quyen.suaMaTranDuoc;

  useEffect(() => { setNhap(quyen.maTran); }, [quyen.maTran]);

  const doi = (maBuoc: string, loai: 'vaiTro' | 'nguoi', gt: string) => setNhap(p => {
    const c = p.buoc[maBuoc] || { vaiTro: [], nguoi: [] };
    const ds = c[loai].includes(gt) ? c[loai].filter(x => x !== gt) : [...c[loai], gt];
    return { ...p, buoc: { ...p.buoc, [maBuoc]: { ...c, [loai]: ds } } };
  });

  const thayDoi = JSON.stringify(nhap) !== JSON.stringify(quyen.maTran);

  const luu = async () => {
    setDangLuu(true);
    try {
      await setDoc(DOC_MA_TRAN, { buoc: nhap.buoc, adminDuocDuyet: nhap.adminDuocDuyet, capNhatBoi: tenToi, capNhatLuc: new Date().toLocaleString('vi-VN') });
      await ghiNhatKy('Cập nhật phân quyền phê duyệt', 'Sửa ma trận các bước chặn');
      showSuccess('Đã lưu phân quyền phê duyệt.');
    } catch (err) {
      console.error('Lỗi lưu ma trận:', err);
      showError('Không lưu được ma trận phê duyệt.');
    } finally {
      setDangLuu(false);
    }
  };

  const vaiTroChon = VAI_TRO.filter(v => v.ma !== 'admin' && v.ma !== 'ceo');
  const phanHe = Array.from(new Set(BUOC_DUYET.map(b => b.phanHe)));
  const dsNguoiCoQuyen = dsNguoi.filter(u => !laChoDuyet(u));

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 space-y-1">
          <p><b>CEO</b> luôn duyệt được mọi bước — là người phê duyệt cuối cùng ở các bước chặn.</p>
          <p>Mỗi bước chọn vai trò được duyệt, hoặc thêm người cụ thể. {sua ? '' : 'Chỉ Admin và CEO được sửa bảng này.'}</p>
          {quyen.maTran.capNhatBoi && <p className="text-slate-400">Cập nhật lần cuối: {quyen.maTran.capNhatBoi} · {quyen.maTran.capNhatLuc}</p>}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <label className={`flex items-center gap-2 text-[11px] font-black uppercase tracking-widest ${sua ? 'cursor-pointer text-slate-700' : 'text-slate-400'}`}>
            <input type="checkbox" disabled={!sua} checked={nhap.adminDuocDuyet}
              onChange={e => setNhap(p => ({ ...p, adminDuocDuyet: e.target.checked }))} className="w-4 h-4 accent-indigo-600" />
            Admin hệ thống được duyệt thay
          </label>
          {sua && (
            <button onClick={luu} disabled={!thayDoi || dangLuu}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Lưu
            </button>
          )}
        </div>
      </div>

      {phanHe.map(ph => (
        <div key={ph} className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-100 text-[11px] font-black text-slate-700 uppercase tracking-widest">{ph}</div>
          <div className="divide-y divide-slate-100">
            {BUOC_DUYET.filter(b => b.phanHe === ph).map(b => {
              const c = nhap.buoc[b.ma] || { vaiTro: [], nguoi: [] };
              return (
                <div key={b.ma} className="p-4 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-3">
                  <div>
                    <div className="text-sm font-black text-slate-800">{b.ten}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{b.moTa}</div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="px-2.5 py-1.5 rounded-lg bg-rose-100 text-rose-700 text-[11px] font-black">CEO</span>
                      {vaiTroChon.map(v => {
                        const co = c.vaiTro.includes(v.ma);
                        return (
                          <button key={v.ma} type="button" disabled={!sua} onClick={() => doi(b.ma, 'vaiTro', v.ma)}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${sua ? 'cursor-pointer' : 'cursor-default'} ${
                              co ? 'bg-emerald-600 border-emerald-600 text-white' : sua ? 'bg-white border-slate-200 text-slate-500 hover:border-slate-300' : 'hidden'}`}>
                            {v.ten}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {c.nguoi.map(uid => {
                        const u = dsNguoi.find(x => x.uid === uid);
                        return (
                          <span key={uid} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-700 text-[11px] font-bold">
                            {tenNguoi(u)}
                            {sua && <button onClick={() => doi(b.ma, 'nguoi', uid)} className="hover:text-rose-600 cursor-pointer"><X size={11} /></button>}
                          </span>
                        );
                      })}
                      {sua && (
                        <select value="" onChange={e => e.target.value && doi(b.ma, 'nguoi', e.target.value)}
                          className="px-2 py-1 bg-white border border-dashed border-slate-300 rounded-lg text-[11px] text-slate-500 outline-none">
                          <option value="">+ Thêm người cụ thể</option>
                          {dsNguoiCoQuyen.filter(u => !c.nguoi.includes(u.uid)).map(u => <option key={u.uid} value={u.uid}>{tenNguoi(u)}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

export default UserManagementScreen;
