/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { AlertTriangle, CalendarRange, Loader2, Plus, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { BO_PHAN, timBoPhan } from '../lib/projectCodes';

interface MocTimeline {
  id: string;
  projectCode: string;
  name: string;
  maBOQ?: string;
  boPhan?: string;
  batDau: string;    // YYYY-MM-DD
  ketThuc: string;
  tienDo: number;    // 0..100
  ghiChu?: string;
}

const NGAY = 86400000;
const ngayCua = (s: string) => new Date(`${s}T00:00:00`);
const soNgay = (a: string, b: string) => Math.max(1, Math.round((ngayCua(b).getTime() - ngayCua(a).getTime()) / NGAY) + 1);
const dinhDang = (s: string) => {
  const d = ngayCua(s);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

const ProjectTimelineScreen: React.FC<{ duAnCoDinh?: string }> = ({ duAnCoDinh }) => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  const canEdit = roles.some(r => ['admin', 'mod_x1', 'mod_x2'].includes(r));

  const [ds, setDs] = useState<MocTimeline[]>([]);
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [maDuAn, setMaDuAn] = useState('');
  const [dsBOQ, setDsBOQ] = useState<Array<{ code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const homNay = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ name: '', maBOQ: '', boPhan: '', batDau: homNay, ketThuc: homNay, ghiChu: '' });
  const [dangLuu, setDangLuu] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        const dsDA = snap.docs.map(d => d.data() as any).filter(d => d.projectCode)
          .map(d => ({ code: d.projectCode, name: d.projectName || '' }));
        setDuAn(dsDA);
        setMaDuAn(prev => duAnCoDinh || prev || dsDA[0]?.code || '');
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  useEffect(() => {
    if (!maDuAn) { setDs([]); setLoading(false); return; }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'projectTimeline'), where('projectCode', '==', maDuAn)),
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải timeline:', err); setLoading(false); }
    );
    return () => unsub();
  }, [maDuAn]);

  useEffect(() => {
    if (!maDuAn) { setDsBOQ([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'projectBOQ'), where('projectCode', '==', maDuAn)),
      snap => setDsBOQ(snap.docs.map(d => d.data() as any).map(d => ({ code: d.code, name: d.name }))),
      err => console.error('Lỗi tải BOQ:', err)
    );
    return () => unsub();
  }, [maDuAn]);

  const dsSapXep = useMemo(
    () => [...ds].sort((a, b) => (a.batDau || '').localeCompare(b.batDau || '')),
    [ds]
  );

  /** Khung thời gian chung của biểu đồ, lấy mốc sớm nhất tới muộn nhất */
  const khung = useMemo(() => {
    if (ds.length === 0) return null;
    const batDau = ds.map(d => d.batDau).filter(Boolean).sort()[0];
    const ketThuc = ds.map(d => d.ketThuc).filter(Boolean).sort().slice(-1)[0];
    if (!batDau || !ketThuc) return null;
    return { batDau, ketThuc, tong: soNgay(batDau, ketThuc) };
  }, [ds]);

  /** Vị trí và độ dài thanh Gantt tính theo phần trăm khung thời gian */
  const viTri = (d: MocTimeline) => {
    if (!khung || !d.batDau || !d.ketThuc) return { left: 0, width: 0 };
    const lech = Math.round((ngayCua(d.batDau).getTime() - ngayCua(khung.batDau).getTime()) / NGAY);
    return {
      left: (lech / khung.tong) * 100,
      width: (soNgay(d.batDau, d.ketThuc) / khung.tong) * 100,
    };
  };

  const viTriHomNay = useMemo(() => {
    if (!khung) return null;
    const lech = Math.round((ngayCua(homNay).getTime() - ngayCua(khung.batDau).getTime()) / NGAY);
    if (lech < 0 || lech > khung.tong) return null;
    return (lech / khung.tong) * 100;
  }, [khung, homNay]);

  const luu = async () => {
    if (!form.name.trim()) return showError('Nhập tên công việc.', 'Thiếu tên');
    if (form.ketThuc < form.batDau) return showError('Ngày kết thúc phải sau ngày bắt đầu.', 'Sai thời gian');
    setDangLuu(true);
    try {
      await addDoc(collection(db, 'projectTimeline'), {
        projectCode: maDuAn,
        name: form.name.trim(),
        maBOQ: form.maBOQ,
        boPhan: form.boPhan,
        batDau: form.batDau,
        ketThuc: form.ketThuc,
        tienDo: 0,
        ghiChu: form.ghiChu.trim(),
        createdAt: serverTimestamp(),
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess(`Đã thêm mốc "${form.name.trim()}".`);
      setShowForm(false);
      setForm({ name: '', maBOQ: '', boPhan: '', batDau: homNay, ketThuc: homNay, ghiChu: '' });
    } catch (err) {
      console.error('Lỗi lưu mốc:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const sua = async (d: MocTimeline, truong: string, giaTri: any) => {
    try {
      await updateDoc(doc(db, 'projectTimeline', d.id), { [truong]: giaTri });
    } catch (err) {
      console.error('Lỗi cập nhật:', err);
      showError('Không lưu được thay đổi.');
    }
  };

  const xoa = (d: MocTimeline) => showConfirm({
    title: 'Xoá mốc công việc',
    message: `Xoá "${d.name}" khỏi tiến độ dự án?`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, 'projectTimeline', d.id));
        showSuccess('Đã xoá mốc công việc.');
      } catch (err) {
        console.error('Lỗi xoá:', err);
        showError('Không xoá được.');
      }
    },
  });

  const thongKe = useMemo(() => {
    const treHan = ds.filter(d => d.ketThuc < homNay && (d.tienDo || 0) < 100).length;
    const xong = ds.filter(d => (d.tienDo || 0) >= 100).length;
    const tb = ds.length ? Math.round(ds.reduce((a, b) => a + (b.tienDo || 0), 0) / ds.length) : 0;
    return { tong: ds.length, xong, treHan, tb };
  }, [ds, homNay]);

  const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <CalendarRange className="text-indigo-600" size={24} /> Timeline Dự Án
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Tiến độ từng mốc công việc theo bộ phận, gắn với đầu mục BOQ
          </p>
        </div>
        {canEdit && maDuAn && (
          <button onClick={() => setShowForm(true)}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer shrink-0">
            <Plus size={16} /> Thêm mốc
          </button>
        )}
      </div>

      {!duAnCoDinh && (
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
          <select value={maDuAn} onChange={e => setMaDuAn(e.target.value)} className={`${inputCls} w-full sm:w-96`}>
            <option value="">-- Chọn dự án --</option>
            {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
          </select>
        </div>
      )}

      {ds.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ['Tổng mốc', String(thongKe.tong), 'text-slate-800'],
            ['Đã xong', String(thongKe.xong), 'text-emerald-600'],
            ['Trễ hạn', String(thongKe.treHan), thongKe.treHan > 0 ? 'text-rose-600' : 'text-slate-400'],
            ['Tiến độ trung bình', `${thongKe.tb}%`, 'text-indigo-600'],
          ].map(([nhan, so, mau], i) => (
            <div key={i} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
              <div className={`text-xl font-black mt-1 ${mau}`}>{so}</div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : !maDuAn ? (
          <p className="text-xs text-slate-500 py-16 text-center">Chọn dự án để xem tiến độ.</p>
        ) : ds.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <CalendarRange size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có mốc công việc nào</p>
            <p className="text-xs text-slate-500 mt-1">Thêm mốc để dựng tiến độ dự án.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1100px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-3 py-2.5 w-64">Công việc</th>
                  <th className="px-3 py-2.5 w-32">Bộ phận</th>
                  <th className="px-3 py-2.5 w-28">Bắt đầu</th>
                  <th className="px-3 py-2.5 w-28">Kết thúc</th>
                  <th className="px-3 py-2.5 w-24 text-center">Tiến độ</th>
                  <th className="px-3 py-2.5">
                    Biểu đồ {khung && <span className="normal-case tracking-normal text-slate-400">({dinhDang(khung.batDau)} → {dinhDang(khung.ketThuc)})</span>}
                  </th>
                  {canEdit && <th className="px-3 py-2.5 w-12" />}
                </tr>
              </thead>
              <tbody>
                {dsSapXep.map(d => {
                  const v = viTri(d);
                  const bp = timBoPhan(d.boPhan);
                  const tre = d.ketThuc < homNay && (d.tienDo || 0) < 100;
                  const xong = (d.tienDo || 0) >= 100;
                  return (
                    <tr key={d.id} className="border-b border-slate-200 last:border-0 hover:bg-slate-100">
                      <td className="px-3 py-2.5">
                        <div className="text-xs font-bold text-slate-800">{d.name}</div>
                        {d.maBOQ && <div className="text-[10px] text-indigo-600 font-bold mt-0.5">BOQ {d.maBOQ}</div>}
                        {tre && (
                          <div className="flex items-center gap-1 text-[10px] font-black text-rose-600 uppercase tracking-widest mt-0.5">
                            <AlertTriangle size={10} /> Trễ hạn
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {bp ? (
                          <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${bp.cls}`}>{bp.ten}</span>
                        ) : <span className="text-[10px] text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <input type="date" defaultValue={d.batDau} disabled={!canEdit}
                          onChange={e => e.target.value && sua(d, 'batDau', e.target.value)}
                          className="text-[11px] text-slate-600 bg-transparent outline-none cursor-pointer" />
                      </td>
                      <td className="px-3 py-2.5">
                        <input type="date" defaultValue={d.ketThuc} disabled={!canEdit}
                          onChange={e => e.target.value && sua(d, 'ketThuc', e.target.value)}
                          className="text-[11px] text-slate-600 bg-transparent outline-none cursor-pointer" />
                      </td>
                      <td className="px-3 py-2.5">
                        <input type="number" min={0} max={100} defaultValue={d.tienDo || 0} disabled={!canEdit}
                          onBlur={e => {
                            const v2 = Math.max(0, Math.min(100, Number(e.target.value)));
                            if (v2 !== (d.tienDo || 0)) sua(d, 'tienDo', v2);
                          }}
                          className={`w-16 px-2 py-1 border border-transparent hover:border-slate-200 focus:border-indigo-600 rounded text-xs text-right outline-none bg-transparent font-black ${
                            xong ? 'text-emerald-700' : 'text-slate-700'}`} />
                        <span className="text-[10px] text-slate-400">%</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="relative h-6 bg-slate-100 rounded">
                          {viTriHomNay !== null && (
                            <div className="absolute top-0 bottom-0 w-px bg-rose-500 z-10" style={{ left: `${viTriHomNay}%` }} />
                          )}
                          <div className={`absolute top-1 bottom-1 rounded ${
                            xong ? 'bg-emerald-500' : tre ? 'bg-rose-400' : 'bg-indigo-500'}`}
                            style={{ left: `${v.left}%`, width: `${Math.max(v.width, 1)}%` }}>
                            <div className="h-full rounded bg-white/35"
                              style={{ width: `${100 - (d.tienDo || 0)}%`, marginLeft: `${d.tienDo || 0}%` }} />
                          </div>
                        </div>
                      </td>
                      {canEdit && (
                        <td className="px-3 py-2.5">
                          <button onClick={() => xoa(d)} title="Xoá mốc"
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {khung && (
        <p className="text-[10px] text-slate-400">
          Vạch đỏ dọc là ngày hôm nay. Thanh xanh lá là mốc đã xong, đỏ là trễ hạn, phần nhạt bên phải mỗi thanh
          là khối lượng còn lại theo phần trăm tiến độ.
        </p>
      )}

      {/* Biểu mẫu thêm mốc */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Thêm mốc công việc</h2>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên công việc *</label>
                <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="Sản xuất tủ bếp đợt 1" className={`${inputCls} w-full`} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bắt đầu</label>
                  <input type="date" value={form.batDau} onChange={e => setForm(p => ({ ...p, batDau: e.target.value }))} className={`${inputCls} w-full`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Kết thúc</label>
                  <input type="date" value={form.ketThuc} onChange={e => setForm(p => ({ ...p, ketThuc: e.target.value }))} className={`${inputCls} w-full`} />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Đầu mục BOQ liên quan</label>
                <select value={form.maBOQ} onChange={e => setForm(p => ({ ...p, maBOQ: e.target.value }))} className={`${inputCls} w-full`}>
                  <option value="">-- Không gắn --</option>
                  {dsBOQ.sort((a, b) => a.code.localeCompare(b.code)).map(b => (
                    <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bộ phận thực hiện</label>
                <div className="flex gap-2 flex-wrap">
                  {BO_PHAN.map(b => (
                    <button key={b.code} onClick={() => setForm(p => ({ ...p, boPhan: p.boPhan === b.code ? '' : b.code }))}
                      className={`px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border cursor-pointer transition-colors ${
                        form.boPhan === b.code ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                      {b.ten}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                <input value={form.ghiChu} onChange={e => setForm(p => ({ ...p, ghiChu: e.target.value }))} className={`${inputCls} w-full`} />
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} Thêm mốc
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectTimelineScreen;
