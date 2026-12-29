/**
 * BẢN DỊCH DỮ LIỆU — Admin / CEO rà soát, sửa và duyệt bản dịch tiếng Anh của dữ liệu người dùng nhập
 * (vật tư, cấu kiện, hạng mục BOQ, dự án, chức vụ / phòng ban…). AI dịch tự động khi dữ liệu được thêm hoặc khi
 * màn hình English gặp chữ chưa có bản dịch; bản đã sửa tay không bị AI ghi đè.
 */
import { deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { CheckCheck, CheckCircle2, Languages, Loader2, RefreshCw, Search, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import {
  NHAN_LOAI_DU_LIEU, NHAN_NGUON, type BanDich, type LoaiDuLieu, type NguonBanDich,
} from '../lib/banDichDuLieu';
import { dichDanhSach, dichLai, dsBanDich, onBanDichThayDoi, quetDuLieuHienCo, theoDoiBanDich } from '../lib/tuDongDich';
import { vaiTroMoiCua } from '../lib/vaiTro';

const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const laBanDemo = () => (import.meta as any).env?.VITE_BAN_DEMO === '1';

const DataTranslationScreen: React.FC = () => {
  const { roles, user, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const hoi = (title: string, message: string) => new Promise<boolean>(res => showConfirm({ title, message, onConfirm: () => res(true) }));
  const duocSua = roles.includes('admin') || vaiTroMoiCua(roles).includes('ceo');
  const ten = userProfile?.ten_that || user?.displayName || '';

  const [ds, setDs] = useState<BanDich[]>([]);
  const [tim, setTim] = useState('');
  const [loai, setLoai] = useState<'' | LoaiDuLieu>('');
  const [trangThai, setTrangThai] = useState<'' | 'cho_duyet' | 'da_duyet'>('cho_duyet');
  const [nguon, setNguon] = useState<'' | NguonBanDich>('');
  const [sua, setSua] = useState<Record<string, string>>({});
  const [soHien, setSoHien] = useState(100);
  const [dangQuet, setDangQuet] = useState<null | { xong: number; tong: number; buoc: string }>(null);
  const [dangLam, setDangLam] = useState<string | null>(null);

  useEffect(() => {
    const huy = theoDoiBanDich();
    const capNhat = () => setDs(dsBanDich().sort((a, b) => String(b.taoLuc || '').localeCompare(String(a.taoLuc || ''))));
    capNhat();
    const huyBao = onBanDichThayDoi(capNhat);
    return () => { huyBao(); huy(); };
  }, []);

  const loc = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return ds.filter(b => (!loai || b.loai === loai) && (!trangThai || b.trangThai === trangThai) && (!nguon || b.nguon === nguon)
      && (!t || `${b.vi} ${b.en}`.toLowerCase().includes(t)));
  }, [ds, tim, loai, trangThai, nguon]);

  const thongKe = useMemo(() => ({
    tong: ds.length,
    cho: ds.filter(b => b.trangThai !== 'da_duyet').length,
    duyet: ds.filter(b => b.trangThai === 'da_duyet').length,
    tay: ds.filter(b => b.nguon === 'tay').length,
  }), [ds]);

  if (!duocSua) {
    return (
      <div className="bg-white rounded-lg border border-gray-100 p-10 text-center">
        <ShieldAlert size={28} className="mx-auto text-slate-400" />
        <p className="mt-3 text-sm font-bold text-slate-700">Chỉ Admin và CEO được rà soát, sửa bản dịch dữ liệu.</p>
      </div>
    );
  }

  const luu = async (b: BanDich) => {
    const en = (sua[b.id] ?? b.en).trim();
    if (!en) return showError('Bản dịch không được để trống.');
    setDangLam(b.id);
    try {
      const suaNoiDung = en !== b.en;
      await updateDoc(doc(db, 'banDich', b.id), {
        en, trangThai: 'da_duyet', duyetBoi: ten, duyetLuc: new Date().toISOString(),
        ...(suaNoiDung ? { nguon: 'tay', suaBoi: ten, suaLuc: new Date().toISOString() } : {}),
      });
      setSua(x => { const y = { ...x }; delete y[b.id]; return y; });
    } catch (e) { console.error(e); showError('Không lưu được bản dịch.'); }
    finally { setDangLam(null); }
  };

  const duyetHet = async () => {
    const cho = loc.filter(b => b.trangThai !== 'da_duyet' && sua[b.id] === undefined);
    if (!cho.length) return;
    const ok = await hoi('Duyệt hàng loạt', `Duyệt ${cho.length} bản dịch đang lọc (giữ nguyên nội dung hiện tại)?`);
    if (!ok) return;
    setDangLam('all');
    try {
      const luc = new Date().toISOString();
      await Promise.all(cho.map(b => updateDoc(doc(db, 'banDich', b.id), { trangThai: 'da_duyet', duyetBoi: ten, duyetLuc: luc })));
      showSuccess(`Đã duyệt ${cho.length} bản dịch.`);
    } catch (e) { console.error(e); showError('Không duyệt được.'); }
    finally { setDangLam(null); }
  };

  const aiDichLai = async (b: BanDich) => {
    if (b.nguon === 'tay') {
      const ok = await hoi('Dịch lại', 'Bản này đã được sửa tay. Dịch lại bằng AI sẽ thay nội dung hiện tại?');
      if (!ok) return;
    }
    setDangLam(b.id);
    try {
      const en = await dichLai(b);
      await updateDoc(doc(db, 'banDich', b.id), { en, nguon: laBanDemo() ? 'mo_phong' : 'ai', trangThai: 'cho_duyet', taoLuc: new Date().toISOString() });
    } catch (e: any) { showError(e?.message || 'Không dịch lại được.'); }
    finally { setDangLam(null); }
  };

  const xoa = async (b: BanDich) => {
    const ok = await hoi('Xoá bản dịch', `Xoá bản dịch "${b.vi}"? Lần sau gặp lại chữ này hệ thống sẽ dịch lại.`);
    if (!ok) return;
    try { await deleteDoc(doc(db, 'banDich', b.id)); } catch { showError('Không xoá được.'); }
  };

  const dichHienCo = async () => {
    setDangQuet({ xong: 0, tong: 0, buoc: 'Đang quét dữ liệu…' });
    try {
      const can = await quetDuLieuHienCo();
      if (!can.length) { showSuccess('Toàn bộ dữ liệu hiện có đã có bản dịch.'); return; }
      setDangQuet({ xong: 0, tong: can.length, buoc: 'Đang dịch' });
      const n = await dichDanhSach(can, (xong, tong) => setDangQuet({ xong, tong, buoc: 'Đang dịch' }));
      showSuccess(`Đã dịch ${n} chuỗi dữ liệu. Rà soát ở danh sách "Chờ duyệt".`);
      setTrangThai('cho_duyet');
    } catch (e: any) { showError(e?.message || 'Không dịch được dữ liệu hiện có.'); }
    finally { setDangQuet(null); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-gray-100 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2"><Languages size={20} className="text-indigo-600" /> Bản Dịch Dữ Liệu</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-3xl">
            Tên vật tư, nhóm vật tư, quy cách, cấu kiện, hạng mục BOQ, dự án, chức vụ / phòng ban… được AI dịch sang tiếng Anh ngay khi thêm vào hệ thống
            (hoặc khi màn hình English gặp chữ chưa có bản dịch). Admin / CEO sửa và duyệt tại đây — bản đã sửa tay không bị AI ghi đè.
          </p>
          {laBanDemo() && <p className="text-[11px] text-amber-700 mt-1">Bản demo: dịch mô phỏng theo từ điển, không gọi AI. Hệ thống thật dùng Gemini ở máy chủ.</p>}
        </div>
        <button onClick={dichHienCo} disabled={!!dangQuet}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 shrink-0">
          {dangQuet ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
          {dangQuet ? `${dangQuet.buoc}${dangQuet.tong ? ` ${dangQuet.xong}/${dangQuet.tong}` : ''}` : 'Dịch dữ liệu hiện có'}
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Tổng bản dịch', thongKe.tong, 'text-slate-900'], ['Chờ duyệt', thongKe.cho, 'text-amber-600'], ['Đã duyệt', thongKe.duyet, 'text-emerald-600'], ['Sửa tay', thongKe.tay, 'text-indigo-600']].map(([n, v, c]) => (
          <div key={n as string} className="bg-white rounded-lg border border-gray-100 p-4">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div>
            <div className={`text-2xl font-black mt-1 ${c}`}>{(v as number).toLocaleString('vi-VN')}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 p-4 flex flex-col lg:flex-row gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm tiếng Việt hoặc tiếng Anh…" className={`${inputCls} w-full pl-9`} />
        </div>
        <select value={trangThai} onChange={e => setTrangThai(e.target.value as any)} className={inputCls}>
          <option value="">Mọi trạng thái</option><option value="cho_duyet">Chờ duyệt</option><option value="da_duyet">Đã duyệt</option>
        </select>
        <select value={loai} onChange={e => setLoai(e.target.value as any)} className={inputCls}>
          <option value="">Mọi loại dữ liệu</option>
          {Object.entries(NHAN_LOAI_DU_LIEU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={nguon} onChange={e => setNguon(e.target.value as any)} className={inputCls}>
          <option value="">Mọi nguồn</option>
          {Object.entries(NHAN_NGUON).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button onClick={duyetHet} disabled={dangLam === 'all' || !loc.some(b => b.trangThai !== 'da_duyet')}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-emerald-700 text-sm font-bold hover:bg-emerald-100 cursor-pointer disabled:border-slate-200 disabled:text-slate-400">
          <CheckCheck size={15} /> Duyệt tất cả đang lọc
        </button>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 overflow-hidden">
        {loc.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-400">
            {ds.length ? 'Không có bản dịch phù hợp bộ lọc.' : 'Chưa có bản dịch nào. Bấm "Dịch dữ liệu hiện có" để dịch toàn bộ dữ liệu đang có.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left">
              <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                <tr>
                  <th className="px-4 py-2.5 w-[32%]">Tiếng Việt</th>
                  <th className="px-4 py-2.5">Tiếng Anh</th>
                  <th className="px-4 py-2.5 w-28">Loại</th>
                  <th className="px-4 py-2.5 w-36">Nguồn · trạng thái</th>
                  <th className="px-4 py-2.5 w-40"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loc.slice(0, soHien).map(b => {
                  const giaTri = sua[b.id] ?? b.en;
                  const doi = sua[b.id] !== undefined && sua[b.id] !== b.en;
                  return (
                    <tr key={b.id} className="align-top">
                      <td className="px-4 py-2.5 text-sm text-slate-800" data-no-translate>
                        {b.vi}
                        {b.noiPhatSinh && <div className="text-[10px] text-slate-400 font-mono mt-0.5">{b.noiPhatSinh}</div>}
                      </td>
                      <td className="px-4 py-2" data-no-translate>
                        <textarea value={giaTri} rows={giaTri.length > 60 ? 2 : 1}
                          onChange={e => setSua(x => ({ ...x, [b.id]: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); luu(b); } }}
                          className={`${inputCls} w-full resize-y ${doi ? 'border-indigo-600' : ''}`} />
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-slate-600">{NHAN_LOAI_DU_LIEU[b.loai] || b.loai}</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-lg ${NHAN_NGUON[b.nguon]?.[1] || 'bg-slate-200 text-slate-600'}`}>{NHAN_NGUON[b.nguon]?.[0] || b.nguon}</span>
                        <div className={`text-[10px] font-bold mt-1 ${b.trangThai === 'da_duyet' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {b.trangThai === 'da_duyet' ? `Đã duyệt${b.duyetBoi ? ` · ${b.duyetBoi}` : ''}` : 'Chờ duyệt'}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-1 justify-end">
                          <button onClick={() => luu(b)} disabled={dangLam === b.id} title={doi ? 'Lưu bản sửa và duyệt' : 'Duyệt'}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300">
                            {dangLam === b.id ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />} {doi ? 'Lưu' : 'Duyệt'}
                          </button>
                          <button onClick={() => aiDichLai(b)} disabled={dangLam === b.id} title="Dịch lại bằng AI"
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><RefreshCw size={14} /></button>
                          <button onClick={() => xoa(b)} title="Xoá bản dịch"
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {loc.length > soHien && (
              <button onClick={() => setSoHien(n => n + 200)} className="w-full py-3 text-sm font-bold text-indigo-700 hover:bg-slate-100 cursor-pointer border-t border-slate-100">
                Xem thêm ({(loc.length - soHien).toLocaleString('vi-VN')})
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default DataTranslationScreen;
