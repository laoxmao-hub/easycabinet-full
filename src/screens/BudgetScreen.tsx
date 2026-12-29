/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { AlertTriangle, Loader2, Plus, Target, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import BangNganSachWBS from '../components/BangNganSachWBS';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { KHOAN_MUC, maChuan, timKhoanMuc, tienVN } from '../lib/financeCodes';

interface DongNganSach {
  khoanMuc: string;
  soTien: number;
}

interface NganSach {
  id: string;
  projectCode: string;
  projectName: string;
  doanhThuKeHoach: number;
  dong: DongNganSach[];
  ghiChu?: string;
  createdByName?: string;
  createdAt?: any;
}

const BudgetScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  const canEdit = roles.some(r => ['admin', 'mod_x2'].includes(r));
  const khoanMucChi = KHOAN_MUC.filter(k => k.loai === 'chi' && k.khoi === 'chi_phi' && (k.phanBo === 'du_an' || k.phanBo === 'tu_do'));

  const [ds, setDs] = useState<NganSach[]>([]);
  const [thucTe, setThucTe] = useState<any[]>([]);
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [dangSua, setDangSua] = useState<NganSach | null>(null);
  const [maDuAn, setMaDuAn] = useState('');
  const [doanhThu, setDoanhThu] = useState(0);
  const [dong, setDong] = useState<Record<string, number>>({});
  const [dangLuu, setDangLuu] = useState(false);
  /** Dự án đang xem ngân sách theo mục WBS (từ BOQ) */
  const [maWBS, setMaWBS] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'budgets')),
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải ngân sách:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'financeTransactions')),
      snap => setThucTe(snap.docs.map(d => d.data() as any)),
      err => console.error('Lỗi tải thực tế:', err)
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        setDuAn(snap.docs.map(d => d.data() as any).filter(d => d.projectCode && !d.isCompleted)
          .map(d => ({ code: d.projectCode, name: d.projectName || '' })));
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  /** Thực chi theo dự án và khoản mục, lấy từ Sổ Thu Chi */
  const thucChi = useMemo(() => {
    const m = new Map<string, number>();
    thucTe.forEach(t => {
      if (t.loai !== 'chi') return;
      const k = `${t.projectCode}|${maChuan(t.khoanMuc)}`;
      m.set(k, (m.get(k) || 0) + (Number(t.soTien) || 0));
    });
    return m;
  }, [thucTe]);

  const thucThu = useMemo(() => {
    const m = new Map<string, number>();
    thucTe.forEach(t => {
      if (t.loai !== 'thu') return;
      m.set(t.projectCode, (m.get(t.projectCode) || 0) + (Number(t.soTien) || 0));
    });
    return m;
  }, [thucTe]);

  const moThem = () => {
    setDangSua(null); setMaDuAn(''); setDoanhThu(0); setDong({}); setShowForm(true);
  };

  const moSua = (n: NganSach) => {
    setDangSua(n);
    setMaDuAn(n.projectCode);
    setDoanhThu(n.doanhThuKeHoach || 0);
    const d: Record<string, number> = {};
    (n.dong || []).forEach(x => { const c = maChuan(x.khoanMuc); d[c] = (d[c] || 0) + x.soTien; });
    setDong(d);
    setShowForm(true);
  };

  const luu = async () => {
    if (!maDuAn) return showError('Chọn dự án lập ngân sách.', 'Thiếu dự án');
    const cacDong = Object.entries(dong)
      .filter(([, v]) => v > 0)
      .map(([khoanMuc, soTien]) => ({ khoanMuc, soTien }));
    if (cacDong.length === 0) return showError('Nhập ít nhất một khoản mục chi phí.', 'Chưa có số liệu');

    const trung = ds.find(x => x.projectCode === maDuAn && x.id !== dangSua?.id);
    if (trung) return showError(`Dự án ${maDuAn} đã có ngân sách. Mở dòng đó để sửa.`, 'Đã có ngân sách');

    setDangLuu(true);
    try {
      const da = duAn.find(p => p.code === maDuAn);
      const duLieu = {
        projectCode: maDuAn,
        projectName: da?.name || '',
        doanhThuKeHoach: doanhThu,
        dong: cacDong,
        updatedAt: serverTimestamp(),
        updatedBy: userProfile?.ten_that || user?.displayName || '',
      };
      if (dangSua) {
        await updateDoc(doc(db, 'budgets', dangSua.id), duLieu);
        showSuccess(`Đã cập nhật ngân sách ${maDuAn}.`);
      } else {
        await addDoc(collection(db, 'budgets'), {
          ...duLieu, createdAt: serverTimestamp(),
          createdByName: userProfile?.ten_that || user?.displayName || '',
        });
        showSuccess(`Đã lập ngân sách cho ${maDuAn}.`);
      }
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu ngân sách:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const xoa = (n: NganSach) => showConfirm({
    title: 'Xoá ngân sách',
    message: `Xoá ngân sách dự án ${n.projectCode}? Số liệu thu chi thực tế không bị ảnh hưởng.`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, 'budgets', n.id));
        showSuccess(`Đã xoá ngân sách ${n.projectCode}.`);
      } catch (err) {
        console.error('Lỗi xoá:', err);
        showError('Không xoá được.');
      }
    },
  });

  const tongDuKien = Object.values(dong).reduce((a, b) => a + (b || 0), 0);
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Target className="text-indigo-600" size={24} /> Quản Lý Ngân Sách
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ngân sách chi phí từng dự án theo khoản mục, đối chiếu với thực chi
          </p>
        </div>
        {canEdit && (
          <button onClick={moThem}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0">
            <Plus size={16} /> Lập ngân sách
          </button>
        )}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col gap-4" data-ns-wbs-khung>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1">
            <h2 className="text-sm font-black text-slate-800 uppercase tracking-tight">Ngân sách theo mục WBS (BOQ)</h2>
            <p className="text-[11px] text-slate-500">Mỗi mục con WBS là một dòng ngân sách = khối lượng × đơn giá ở BOQ dự án; theo dõi giá trị đặt hàng từng mục.</p>
          </div>
          <select value={maWBS} onChange={e => setMaWBS(e.target.value)} data-chon-du-an-ns
            className="w-full sm:w-80 px-3 py-2 border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600 bg-white">
            <option value="">-- Chọn dự án --</option>
            {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
          </select>
        </div>
        {maWBS && <BangNganSachWBS projectCode={maWBS} />}
      </div>

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
        </div>
      ) : ds.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex flex-col items-center justify-center py-16 text-center px-4">
          <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
            <Target size={24} />
          </div>
          <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa lập ngân sách dự án nào</p>
          <p className="text-xs text-slate-500 mt-1">Bấm "Lập ngân sách" để đặt hạn mức chi phí cho từng dự án.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {ds.map(n => {
            const tongNS = (n.dong || []).reduce((a, b) => a + (b.soTien || 0), 0);
            const tongChi = (n.dong || []).reduce((a, b) => a + (thucChi.get(`${n.projectCode}|${maChuan(b.khoanMuc)}`) || 0), 0);
            const daThu = thucThu.get(n.projectCode) || 0;
            const vuot = tongChi > tongNS;
            const laiKeHoach = (n.doanhThuKeHoach || 0) - tongNS;
            const laiThucTe = daThu - tongChi;

            return (
              <div key={n.id} className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black text-indigo-700">{n.projectCode}</span>
                    <span className="text-xs text-slate-600">{n.projectName}</span>
                    {vuot && (
                      <span className="flex items-center gap-1 text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded uppercase tracking-widest">
                        <AlertTriangle size={11} /> Vượt ngân sách
                      </span>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <button onClick={() => moSua(n)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-white cursor-pointer">
                        Sửa
                      </button>
                      <button onClick={() => xoa(n)} title="Xoá ngân sách"
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 p-4 border-b border-slate-200">
                  {[
                    ['Doanh thu kế hoạch', tienVN(n.doanhThuKeHoach || 0), 'text-slate-800'],
                    ['Ngân sách chi', tienVN(tongNS), 'text-slate-800'],
                    ['Thực chi', tienVN(tongChi), vuot ? 'text-rose-600' : 'text-emerald-600'],
                    ['Lãi kế hoạch', tienVN(laiKeHoach), laiKeHoach >= 0 ? 'text-indigo-600' : 'text-rose-600'],
                    ['Lãi thực tế', tienVN(laiThucTe), laiThucTe >= 0 ? 'text-emerald-600' : 'text-rose-600'],
                  ].map(([nhan, so, mau], i) => (
                    <div key={i}>
                      <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
                      <div className={`text-sm font-black mt-0.5 ${mau}`}>{so} đ</div>
                    </div>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead className="bg-white border-b border-slate-200">
                      <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        <th className="px-4 py-2 w-28">Mã khoản mục</th>
                        <th className="px-4 py-2">Tên khoản mục</th>
                        <th className="px-4 py-2 w-32 text-right">Ngân sách</th>
                        <th className="px-4 py-2 w-32 text-right">Thực chi</th>
                        <th className="px-4 py-2 w-32 text-right">Còn lại</th>
                        <th className="px-4 py-2 w-40">Tỷ lệ dùng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(n.dong || []).map(d => {
                        const chi = thucChi.get(`${n.projectCode}|${maChuan(d.khoanMuc)}`) || 0;
                        const conLai = d.soTien - chi;
                        const tyLe = d.soTien > 0 ? Math.round(chi / d.soTien * 100) : 0;
                        return (
                          <tr key={d.khoanMuc} className="border-b border-slate-200 last:border-0">
                            <td className="px-4 py-2">
                              <span className="text-[10px] font-black text-slate-700 bg-slate-100 px-2 py-1 rounded">{d.khoanMuc}</span>
                            </td>
                            <td className="px-4 py-2 text-xs text-slate-600">{timKhoanMuc(d.khoanMuc)?.name || '—'}</td>
                            <td className="px-4 py-2 text-xs text-right font-bold text-slate-700">{tienVN(d.soTien)}</td>
                            <td className="px-4 py-2 text-xs text-right font-bold text-slate-700">{tienVN(chi)}</td>
                            <td className={`px-4 py-2 text-xs text-right font-black ${conLai >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {tienVN(conLai)}
                            </td>
                            <td className="px-4 py-2">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 rounded bg-slate-200 overflow-hidden">
                                  <div className={`h-full rounded ${tyLe > 100 ? 'bg-rose-500' : tyLe > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                    style={{ width: `${Math.min(tyLe, 100)}%` }} />
                                </div>
                                <span className={`text-[10px] font-black w-10 text-right ${tyLe > 100 ? 'text-rose-700' : 'text-slate-600'}`}>
                                  {tyLe}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Biểu mẫu ngân sách */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                {dangSua ? `Sửa ngân sách ${dangSua.projectCode}` : 'Lập ngân sách dự án'}
              </h2>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Dự án *</label>
                  <select value={maDuAn} onChange={e => setMaDuAn(e.target.value)} disabled={!!dangSua}
                    className={`${inputCls} disabled:bg-slate-100`}>
                    <option value="">-- Chọn dự án --</option>
                    {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Doanh thu kế hoạch</label>
                  <input type="number" min={0} value={doanhThu || ''} onChange={e => setDoanhThu(Number(e.target.value))}
                    className={`${inputCls} font-black text-right`} />
                </div>
              </div>

              <div>
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                  Ngân sách theo khoản mục chi phí
                </div>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {khoanMucChi.map(k => (
                    <div key={k.code} className="flex items-center gap-3 px-3 py-2">
                      <span className="text-[10px] font-black text-slate-700 bg-slate-100 px-2 py-1 rounded shrink-0 w-24">{k.code}</span>
                      <span className="text-xs text-slate-600 flex-1 min-w-0 truncate">{k.name}</span>
                      <input type="number" min={0} value={dong[k.code] || ''}
                        onChange={e => setDong(p => ({ ...p, [k.code]: Number(e.target.value) }))}
                        placeholder="0"
                        className="w-40 px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right outline-none focus:border-indigo-600" />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between mt-2 px-3 py-2 rounded-lg bg-slate-100">
                  <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Tổng ngân sách chi</span>
                  <span className="text-sm font-black text-slate-800">{tienVN(tongDuKien)} đ</span>
                </div>
                {doanhThu > 0 && (
                  <div className={`flex items-center justify-between mt-1 px-3 py-2 rounded-lg ${
                    doanhThu - tongDuKien >= 0 ? 'bg-indigo-100' : 'bg-rose-100'}`}>
                    <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Lãi kế hoạch</span>
                    <span className={`text-sm font-black ${doanhThu - tongDuKien >= 0 ? 'text-indigo-700' : 'text-rose-700'}`}>
                      {tienVN(doanhThu - tongDuKien)} đ
                      <span className="text-[10px] font-bold ml-1">
                        ({doanhThu > 0 ? Math.round((doanhThu - tongDuKien) / doanhThu * 100) : 0}%)
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} {dangSua ? 'Lưu thay đổi' : 'Lập ngân sách'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BudgetScreen;
