/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ArrowDownToLine, ArrowUpFromLine, Building2, Check, ClipboardList, FileText, History, Laptop, Loader2, Mail, PackageOpen, Plus, Search,
  Trash2, Undo2, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import {
  LOAI_THIET_BI, NHAN_DNTB, boUndefined, layNguoiDuyetCaNhan, ngayISO, ngayVN, tien, useNhanVien, xuLyDeNghiTB,
  type DeNghiThietBi, type NhanVien,
} from '../lib/hcns';
import { useQuyen } from '../lib/phanQuyen';

/**
 * HÀNH CHÍNH VĂN PHÒNG
 *  - Tài sản, thiết bị: theo dõi ai đang giữ, cấp phát, thu hồi, hỏng, thanh lý.
 *  - Văn phòng phẩm: tồn kho, nhập thêm, cấp phát cho nhân viên, cảnh báo dưới mức tối thiểu.
 *  - Công văn đến / đi: sổ đăng ký, người xử lý, hạn xử lý, cảnh báo quá hạn.
 */

const HOM_NAY = ngayISO(new Date());
const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

interface LichSu { ngay: string; hanhDong: string; nguoi: string; ghiChu?: string; sl?: number }

/** Hộp thoại khung chung cho các form nhỏ */
const Hop: React.FC<{ tieuDe: string; onClose: () => void; onLuu?: () => void; nutLuu?: string; dangLuu?: boolean; rong?: boolean; children: React.ReactNode }> =
  ({ tieuDe, onClose, onLuu, nutLuu = 'Lưu', dangLuu, rong, children }) => (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className={`relative bg-white w-full ${rong ? 'max-w-2xl' : 'max-w-lg'} rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[92vh]`}>
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">{tieuDe}</h3>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {onLuu && (
          <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 cursor-pointer">Huỷ</button>
            <button onClick={onLuu} disabled={dangLuu} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangLuu && <Loader2 size={14} className="animate-spin" />} {nutLuu}
            </button>
          </div>
        )}
      </div>
    </div>
  );

const LichSuList: React.FC<{ ds: LichSu[] }> = ({ ds }) => (
  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
    {[...ds].reverse().map((l, i) => (
      <div key={i} className="px-3 py-2 text-xs flex justify-between gap-3">
        <span><b className="text-slate-800">{l.hanhDong}</b>{l.sl ? ` · ${l.sl}` : ''}{l.ghiChu ? ` · ${l.ghiChu}` : ''}</span>
        <span className="text-slate-400 shrink-0">{ngayVN(l.ngay)} · {l.nguoi}</span>
      </div>
    ))}
    {ds.length === 0 && <p className="px-3 py-4 text-xs text-slate-500">Chưa có lịch sử.</p>}
  </div>
);

const ChonNV: React.FC<{ ds: NhanVien[]; value: string; onChange: (id: string) => void }> = ({ ds, value, onChange }) => (
  <select value={value} onChange={e => onChange(e.target.value)} className={inputCls}>
    <option value="">— Chọn nhân viên —</option>
    {ds.filter(n => n.trangThai !== 'nghi_viec').map(n => <option key={n.id} value={n.id}>{n.maNV} — {n.hoTen} · {n.phongBan}</option>)}
  </select>
);

const HrOfficeScreen: React.FC = () => {
  const [tab, setTab] = useState<'de_nghi' | 'tai_san' | 'vpp' | 'cong_van'>('de_nghi');
  const { ds: dsNV } = useNhanVien();
  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2"><Building2 className="text-indigo-600" size={24} /> Hành Chính Văn Phòng</h1>
        <p className="text-xs text-slate-500 mt-1">Tài sản cấp phát cho nhân viên, văn phòng phẩm, sổ công văn đến và đi</p>
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit flex-wrap">
        {([['de_nghi', 'Đề nghị cấp thiết bị', ClipboardList], ['tai_san', 'Tài sản, thiết bị', Laptop], ['vpp', 'Văn phòng phẩm', PackageOpen], ['cong_van', 'Công văn', Mail]] as const).map(([k, n, I]) => (
          <button key={k} onClick={() => setTab(k)} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${tab === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
            <I size={13} /> {n}
          </button>
        ))}
      </div>
      {tab === 'de_nghi' ? <DeNghiTB dsNV={dsNV} /> : tab === 'tai_san' ? <TaiSan dsNV={dsNV} /> : tab === 'vpp' ? <VanPhongPham dsNV={dsNV} /> : <CongVan dsNV={dsNV} />}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   TÀI SẢN, THIẾT BỊ
   ══════════════════════════════════════════════════════════════════ */

interface TaiSanT {
  id: string; ma: string; ten: string; loai: string; serial: string; giaTri: number; ngayMua: string;
  tinhTrang: 'tot' | 'hong' | 'thanh_ly'; nvId: string; hoTen: string; ngayCap: string; ghiChu: string; lichSu: LichSu[];
}
const LOAI_TS = LOAI_THIET_BI;
const NHAN_TS: Record<TaiSanT['tinhTrang'], [string, string]> = { tot: ['Tốt', 'bg-emerald-100 text-emerald-700'], hong: ['Hỏng / sửa', 'bg-amber-100 text-amber-700'], thanh_ly: ['Thanh lý', 'bg-slate-200 text-slate-600'] };

const TaiSan: React.FC<{ dsNV: NhanVien[] }> = ({ dsNV }) => {
  const { userProfile, user } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const toi = userProfile?.ten_that || user?.displayName || '';
  const [ds, setDs] = useState<TaiSanT[]>([]);
  const [tim, setTim] = useState('');
  const [loc, setLoc] = useState<'' | 'dang_cap' | 'trong_kho' | 'hong'>('');
  const [sua, setSua] = useState<Partial<TaiSanT> | null>(null);
  const [cap, setCap] = useState<{ ts: TaiSanT; nvId: string; ghiChu: string } | null>(null);
  const [xem, setXem] = useState<TaiSanT | null>(null);

  useEffect(() => onSnapshot(collection(db, 'hrAssets'), s => setDs(s.docs.map(d => ({ id: d.id, lichSu: [], ...(d.data() as any) })).sort((a, b) => a.ma.localeCompare(b.ma)))), []);

  const dsLoc = ds.filter(t => {
    const q = tim.trim().toLowerCase();
    if (q && !`${t.ma} ${t.ten} ${t.serial} ${t.hoTen}`.toLowerCase().includes(q)) return false;
    if (loc === 'dang_cap') return !!t.nvId && t.tinhTrang !== 'thanh_ly';
    if (loc === 'trong_kho') return !t.nvId && t.tinhTrang === 'tot';
    if (loc === 'hong') return t.tinhTrang === 'hong';
    return true;
  });

  const luu = async () => {
    if (!sua?.ten?.trim()) return showError('Nhập tên tài sản.');
    const ma = sua.ma?.trim() || `TS${String(ds.reduce((m, t) => Math.max(m, Number(t.ma.replace(/\D/g, '')) || 0), 0) + 1).padStart(4, '0')}`;
    try {
      const dl = boUndefined({ ma, ten: sua.ten.trim(), loai: sua.loai || LOAI_TS[0], serial: sua.serial || '', giaTri: sua.giaTri || 0, ngayMua: sua.ngayMua || '', tinhTrang: sua.tinhTrang || 'tot', ghiChu: sua.ghiChu || '' });
      if (sua.id) await updateDoc(doc(db, 'hrAssets', sua.id), dl);
      else await addDoc(collection(db, 'hrAssets'), { ...dl, nvId: '', hoTen: '', ngayCap: '', lichSu: [{ ngay: HOM_NAY, hanhDong: 'Nhập tài sản', nguoi: toi }], createdAt: serverTimestamp() });
      showSuccess(`Đã lưu ${ma}.`); setSua(null);
    } catch (err) { console.error(err); showError('Không lưu được.'); }
  };
  const capPhat = async () => {
    if (!cap) return;
    const nv = dsNV.find(n => n.id === cap.nvId);
    if (!nv) return showError('Chọn nhân viên nhận.');
    try {
      await updateDoc(doc(db, 'hrAssets', cap.ts.id), {
        nvId: nv.id, hoTen: nv.hoTen, ngayCap: HOM_NAY,
        lichSu: [...cap.ts.lichSu, { ngay: HOM_NAY, hanhDong: `Cấp cho ${nv.hoTen}`, nguoi: toi, ghiChu: cap.ghiChu }],
      });
      showSuccess(`Đã cấp ${cap.ts.ten} cho ${nv.hoTen}.`); setCap(null);
    } catch (err) { console.error(err); showError('Không cấp phát được.'); }
  };
  const thuHoi = (t: TaiSanT) => showConfirm({
    title: 'Thu hồi tài sản', message: `Thu hồi ${t.ten} từ ${t.hoTen}?`,
    onConfirm: async () => {
      try {
        await updateDoc(doc(db, 'hrAssets', t.id), { nvId: '', hoTen: '', ngayCap: '', lichSu: [...t.lichSu, { ngay: HOM_NAY, hanhDong: `Thu hồi từ ${t.hoTen}`, nguoi: toi }] });
        showSuccess('Đã thu hồi.');
      } catch (err) { console.error(err); showError('Không thu hồi được.'); }
    },
  });

  const tongGiaTri = ds.filter(t => t.tinhTrang !== 'thanh_ly').reduce((s, t) => s + (t.giaTri || 0), 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[['Tổng tài sản', ds.filter(t => t.tinhTrang !== 'thanh_ly').length], ['Đang cấp cho NV', ds.filter(t => t.nvId && t.tinhTrang !== 'thanh_ly').length],
          ['Hỏng / đang sửa', ds.filter(t => t.tinhTrang === 'hong').length], ['Giá trị (đ)', tien(tongGiaTri)]].map(([n, v]) => (
          <div key={n as string} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div><div className="text-xl font-black text-slate-800 mt-1">{v}</div>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm mã, tên, serial, người giữ…" className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600" /></div>
          <select value={loc} onChange={e => setLoc(e.target.value as any)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">Tất cả</option><option value="dang_cap">Đang cấp cho nhân viên</option><option value="trong_kho">Trong kho, sẵn sàng</option><option value="hong">Hỏng / đang sửa</option>
          </select>
          <button onClick={() => setSua({ tinhTrang: 'tot', loai: LOAI_TS[0], ngayMua: HOM_NAY })} className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><Plus size={14} /> Thêm tài sản</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead><tr className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
              <th className="px-4 py-2.5">Mã</th><th className="px-4 py-2.5">Tài sản</th><th className="px-4 py-2.5">Loại</th><th className="px-4 py-2.5 text-right">Giá trị</th>
              <th className="px-4 py-2.5">Người đang giữ</th><th className="px-4 py-2.5">Tình trạng</th><th className="px-4 py-2.5"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {dsLoc.map(t => (
                <tr key={t.id} className="hover:bg-slate-100/60">
                  <td className="px-4 py-2.5 font-black text-indigo-700 cursor-pointer" onClick={() => setSua(t)}>{t.ma}</td>
                  <td className="px-4 py-2.5 cursor-pointer" onClick={() => setSua(t)}><b className="text-slate-800">{t.ten}</b>{t.serial && <div className="text-[11px] text-slate-400">SN: {t.serial}</div>}</td>
                  <td className="px-4 py-2.5 text-slate-600">{t.loai}</td>
                  <td className="px-4 py-2.5 text-right text-slate-700">{t.giaTri ? tien(t.giaTri) : ''}</td>
                  <td className="px-4 py-2.5">{t.hoTen ? <><b className="text-slate-800">{t.hoTen}</b><div className="text-[11px] text-slate-400">từ {ngayVN(t.ngayCap)}</div></> : <span className="text-slate-400">Trong kho</span>}</td>
                  <td className="px-4 py-2.5"><span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_TS[t.tinhTrang][1]}`}>{NHAN_TS[t.tinhTrang][0]}</span></td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1.5">
                      {t.tinhTrang !== 'thanh_ly' && (t.nvId
                        ? <button onClick={() => thuHoi(t)} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer"><Undo2 size={12} /> Thu hồi</button>
                        : t.tinhTrang === 'tot' && <button onClick={() => setCap({ ts: t, nvId: '', ghiChu: '' })} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><ArrowUpFromLine size={12} /> Cấp phát</button>)}
                      <button onClick={() => setXem(t)} title="Lịch sử" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"><History size={15} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {dsLoc.length === 0 && <p className="py-12 text-center text-sm text-slate-500">{ds.length ? 'Không có tài sản phù hợp.' : 'Chưa có tài sản nào. Bấm "Thêm tài sản".'}</p>}
        </div>
      </div>

      {sua && (
        <Hop tieuDe={sua.id ? `Tài sản ${sua.ma}` : 'Thêm tài sản'} onClose={() => setSua(null)} onLuu={luu}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2"><label className={nhanCls}>Tên tài sản *</label><input value={sua.ten || ''} onChange={e => setSua({ ...sua, ten: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Mã (để trống tự sinh)</label><input value={sua.ma || ''} onChange={e => setSua({ ...sua, ma: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Loại</label><select value={sua.loai} onChange={e => setSua({ ...sua, loai: e.target.value })} className={inputCls}>{LOAI_TS.map(l => <option key={l}>{l}</option>)}</select></div>
            <div><label className={nhanCls}>Serial / số máy</label><input value={sua.serial || ''} onChange={e => setSua({ ...sua, serial: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Giá trị (đ)</label><input inputMode="numeric" value={sua.giaTri ? tien(sua.giaTri) : ''} onChange={e => setSua({ ...sua, giaTri: Number(e.target.value.replace(/\D/g, '')) || 0 })} className={`${inputCls} text-right`} /></div>
            <div><label className={nhanCls}>Ngày mua</label><input type="date" value={sua.ngayMua || ''} onChange={e => setSua({ ...sua, ngayMua: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Tình trạng</label><select value={sua.tinhTrang} onChange={e => setSua({ ...sua, tinhTrang: e.target.value as any })} className={inputCls}>
              <option value="tot">Tốt</option><option value="hong">Hỏng / đang sửa</option><option value="thanh_ly">Thanh lý</option></select></div>
            <div className="sm:col-span-2"><label className={nhanCls}>Ghi chú</label><input value={sua.ghiChu || ''} onChange={e => setSua({ ...sua, ghiChu: e.target.value })} className={inputCls} /></div>
          </div>
        </Hop>
      )}
      {cap && (
        <Hop tieuDe={`Cấp phát ${cap.ts.ma}`} onClose={() => setCap(null)} onLuu={capPhat} nutLuu="Cấp phát">
          <p className="text-sm text-slate-700 mb-3"><b>{cap.ts.ten}</b>{cap.ts.serial ? ` · SN ${cap.ts.serial}` : ''}</p>
          <div className="space-y-3">
            <div><label className={nhanCls}>Nhân viên nhận</label><ChonNV ds={dsNV} value={cap.nvId} onChange={id => setCap({ ...cap, nvId: id })} /></div>
            <div><label className={nhanCls}>Ghi chú bàn giao</label><input value={cap.ghiChu} onChange={e => setCap({ ...cap, ghiChu: e.target.value })} placeholder="Kèm sạc, túi…" className={inputCls} /></div>
          </div>
        </Hop>
      )}
      {xem && <Hop tieuDe={`Lịch sử ${xem.ma}`} onClose={() => setXem(null)}><LichSuList ds={xem.lichSu} /></Hop>}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   ĐỀ NGHỊ CẤP THIẾT BỊ
   Mọi người tạo được → CEO duyệt → hành chính cấp từ kho tài sản
   ══════════════════════════════════════════════════════════════════ */

export const FormDeNghiThietBi: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const { ds: dsNV } = useNhanVien();
  const [f, setF] = useState({ loai: LOAI_THIET_BI[0], tenThietBi: '', soLuong: 1, lyDo: '', canTruoc: '' });
  const [ql, setQl] = useState<{ quanLyUid: string; quanLyTen: string } | null>(null);
  const [dangLuu, setDangLuu] = useState(false);
  useEffect(() => { layNguoiDuyetCaNhan(user?.uid).then(setQl); }, [user?.uid]);
  const hoSo = dsNV.find(n => n.uid && n.uid === user?.uid);

  const gui = async () => {
    if (!f.tenThietBi.trim()) return showError('Ghi rõ thiết bị cần cấp.', 'Thiếu thông tin');
    if (!f.lyDo.trim()) return showError('Ghi lý do cần thiết bị.', 'Thiếu thông tin');
    setDangLuu(true);
    try {
      const q = ql || await layNguoiDuyetCaNhan(user?.uid);
      const so = `DNTB-${HOM_NAY.slice(0, 7).replace('-', '')}-${String(Date.now()).slice(-4)}`;
      await addDoc(collection(db, 'hrEquipmentRequests'), {
        so, taoUid: user?.uid || '', hoTen: hoSo?.hoTen || userProfile?.ten_that || user?.displayName || '',
        nvId: hoSo?.id || '', phongBan: hoSo?.phongBan || userProfile?.chuc_danh || '',
        loai: f.loai, tenThietBi: f.tenThietBi.trim(), soLuong: Math.max(1, f.soLuong), lyDo: f.lyDo.trim(), canTruoc: f.canTruoc,
        trangThai: 'cho_quan_ly', quanLyUid: q.quanLyUid, quanLyTen: q.quanLyTen,
        taoLuc: new Date().toLocaleString('vi-VN'), createdAt: serverTimestamp(),
      });
      showSuccess(`Đã gửi ${so}, chờ CEO duyệt.`);
      onClose();
    } catch (err) { console.error(err); showError('Không gửi được đề nghị.'); }
    finally { setDangLuu(false); }
  };
  return (
    <Hop tieuDe="Đề nghị cấp thiết bị" onClose={onClose} onLuu={gui} nutLuu="Gửi đề nghị" dangLuu={dangLuu}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2 text-sm text-slate-700"><b>{hoSo?.hoTen || userProfile?.ten_that || user?.displayName}</b>{hoSo ? ` · ${hoSo.maNV} · ${hoSo.phongBan}` : ''}</div>
        <div><label className={nhanCls}>Loại</label><select value={f.loai} onChange={e => setF({ ...f, loai: e.target.value })} className={inputCls}>{LOAI_THIET_BI.map(l => <option key={l}>{l}</option>)}</select></div>
        <div><label className={nhanCls}>Số lượng</label><input type="number" min={1} value={f.soLuong} onChange={e => setF({ ...f, soLuong: Number(e.target.value) || 1 })} className={inputCls} /></div>
        <div className="sm:col-span-2"><label className={nhanCls}>Thiết bị cần cấp *</label><input value={f.tenThietBi} onChange={e => setF({ ...f, tenThietBi: e.target.value })} placeholder="Laptop chạy được AutoCAD, máy khoan pin…" className={inputCls} /></div>
        <div className="sm:col-span-2"><label className={nhanCls}>Lý do *</label><textarea rows={2} value={f.lyDo} onChange={e => setF({ ...f, lyDo: e.target.value })} className={inputCls} /></div>
        <div><label className={nhanCls}>Cần trước ngày</label><input type="date" value={f.canTruoc} onChange={e => setF({ ...f, canTruoc: e.target.value })} className={inputCls} /></div>
        <div className="sm:col-span-2 text-[12px] text-slate-600">
          Người duyệt: <b className="text-slate-800">CEO</b> — duyệt xong chuyển hành chính cấp phát
          <span className="text-slate-400"> · duyệt xong hành chính cấp từ kho</span>
        </div>
      </div>
    </Hop>
  );
};

const DeNghiTB: React.FC<{ dsNV: NhanVien[] }> = ({ dsNV }) => {
  const { user, userProfile } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError } = useAlert();
  const toi = userProfile?.ten_that || user?.displayName || '';
  const [ds, setDs] = useState<DeNghiThietBi[]>([]);
  const [taiSan, setTaiSan] = useState<TaiSanT[]>([]);
  const [loc, setLoc] = useState<'' | DeNghiThietBi['trangThai']>('cho_cap_phat');
  const [moForm, setMoForm] = useState(false);
  const [cap, setCap] = useState<{ dn: DeNghiThietBi; chon: string[] } | null>(null);
  // Đến từ "Công việc của tôi": hiện đúng đề nghị thiết bị
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('hrEquipmentRequests');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (ds.some(d => d.id === moPhieuYC)) { setLoc(''); xongMoPhieuYC(); }
  }, [moPhieuYC, ds, xongMoPhieuYC]);
  useEffect(() => onSnapshot(collection(db, 'hrEquipmentRequests'), s => setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => String(b.taoLuc).localeCompare(String(a.taoLuc))))), []);
  useEffect(() => onSnapshot(collection(db, 'hrAssets'), s => setTaiSan(s.docs.map(d => ({ id: d.id, lichSu: [], ...(d.data() as any) })))), []);

  const capDuoc = quyen.duocDuyet('cap_thiet_bi');
  const dsLoc = ds.filter(d => !loc || d.trangThai === loc);
  const trongKho = taiSan.filter(t => !t.nvId && t.tinhTrang === 'tot');

  const tuChoi = async (d: DeNghiThietBi) => {
    const lyDo = window.prompt('Lý do từ chối:') || '';
    if (!lyDo.trim()) return;
    try { await xuLyDeNghiTB(d.id, false, toi, lyDo.trim()); showSuccess('Đã từ chối.'); } catch (err) { console.error(err); showError('Không cập nhật được.'); }
  };
  const duyet = async (d: DeNghiThietBi) => {
    try { await xuLyDeNghiTB(d.id, true, toi); showSuccess('Đã duyệt, chuyển hành chính cấp phát.'); } catch (err) { console.error(err); showError('Không cập nhật được.'); }
  };
  const capPhat = async () => {
    if (!cap || cap.chon.length === 0) return showError('Chọn tài sản trong kho để cấp.');
    const giu = cap.dn.nvId || `uid:${cap.dn.taoUid}`;
    try {
      for (const id of cap.chon) {
        const t = taiSan.find(x => x.id === id)!;
        await updateDoc(doc(db, 'hrAssets', id), {
          nvId: giu, hoTen: cap.dn.hoTen, ngayCap: HOM_NAY,
          lichSu: [...t.lichSu, { ngay: HOM_NAY, hanhDong: `Cấp cho ${cap.dn.hoTen}`, nguoi: toi, ghiChu: `Theo ${cap.dn.so}` }],
        });
      }
      await updateDoc(doc(db, 'hrEquipmentRequests', cap.dn.id), {
        trangThai: 'da_cap', capBoi: toi, capLuc: new Date().toLocaleString('vi-VN'),
        taiSan: cap.chon.map(id => taiSan.find(x => x.id === id)?.ma || id),
      });
      showSuccess(`Đã cấp ${cap.chon.length} tài sản cho ${cap.dn.hoTen}.`); setCap(null);
    } catch (err) { console.error(err); showError('Không cấp phát được.'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit flex-wrap">
          {([['cho_quan_ly', 'Chờ CEO duyệt'], ['cho_cap_phat', 'Chờ cấp phát'], ['da_cap', 'Đã cấp'], ['tu_choi', 'Từ chối'], ['', 'Tất cả']] as const).map(([k, n]) => (
            <button key={k} onClick={() => setLoc(k)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${loc === k ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
              {n} ({k ? ds.filter(d => d.trangThai === k).length : ds.length})
            </button>
          ))}
        </div>
        {(quyen.laAdmin || quyen.duocDuyet('lap_dnvt_van_phong')) && <button onClick={() => setMoForm(true)} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer w-fit"><Plus size={14} /> Tạo đề nghị</button>}
      </div>
      <p className="text-[11px] text-slate-500">CEO duyệt đề nghị ở "Công việc của tôi". Đề nghị đã duyệt hiện ở "Chờ cấp phát" để hành chính cấp tài sản trong kho — kho trống thì thêm tài sản ở tab Tài sản, thiết bị trước.</p>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm divide-y divide-slate-100">
        {dsLoc.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">Không có đề nghị nào.</p> : dsLoc.map(d => {
          const quaHan = d.canTruoc && d.canTruoc < HOM_NAY && d.trangThai !== 'da_cap' && d.trangThai !== 'tu_choi';
          return (
            <div key={d.id} className="px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-slate-800">{d.tenThietBi}{d.soLuong > 1 ? ` × ${d.soLuong}` : ''}</span>
                  <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">{d.loai}</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_DNTB[d.trangThai][1]}`}>{NHAN_DNTB[d.trangThai][0]}</span>
                  {quaHan && <span className="text-[10px] font-black text-rose-600 uppercase tracking-widest">Quá hạn cần</span>}
                </div>
                <div className="text-xs text-slate-600 mt-1"><b>{d.hoTen}</b>{d.phongBan ? ` · ${d.phongBan}` : ''} · {d.lyDo}{d.canTruoc ? ` · cần trước ${ngayVN(d.canTruoc)}` : ''}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {d.so} · {d.taoLuc}
                  {d.trangThai === 'cho_quan_ly' && <b className="text-amber-700"> · chờ CEO duyệt</b>}
                  {d.duyetBoi && ` · ${d.trangThai === 'tu_choi' ? 'Từ chối' : 'Duyệt'} bởi ${d.duyetBoi}`}{d.lyDoTuChoi ? ` · ${d.lyDoTuChoi}` : ''}
                  {d.capBoi && ` · Cấp bởi ${d.capBoi}: ${(d.taiSan || []).join(', ')}`}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {d.trangThai === 'cho_quan_ly' && quyen.coTheDuyetCaNhan({ taoUid: d.taoUid }) && <>
                  <button onClick={() => tuChoi(d)} className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">Từ chối</button>
                  <button onClick={() => duyet(d)} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer"><Check size={13} /> Duyệt</button>
                </>}
                {d.trangThai === 'cho_cap_phat' && capDuoc && <>
                  <button onClick={() => tuChoi(d)} className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">Từ chối</button>
                  <button onClick={() => setCap({ dn: d, chon: [] })} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><ArrowUpFromLine size={13} /> Cấp phát</button>
                </>}
              </div>
            </div>
          );
        })}
      </div>
      {moForm && <FormDeNghiThietBi onClose={() => setMoForm(false)} />}
      {cap && (
        <Hop rong tieuDe={`Cấp phát theo ${cap.dn.so}`} onClose={() => setCap(null)} onLuu={capPhat} nutLuu={`Cấp ${cap.chon.length} tài sản`}>
          <p className="text-sm text-slate-700 mb-3"><b>{cap.dn.hoTen}</b> đề nghị <b>{cap.dn.tenThietBi}{cap.dn.soLuong > 1 ? ` × ${cap.dn.soLuong}` : ''}</b> ({cap.dn.loai})</p>
          {trongKho.length === 0 ? (
            <p className="text-sm text-amber-700 bg-amber-100 rounded-lg p-3">Kho chưa có tài sản sẵn sàng. Thêm tài sản ở tab "Tài sản, thiết bị" rồi quay lại cấp.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-80 overflow-y-auto">
              {[...trongKho].sort((a, b) => Number(b.loai === cap.dn.loai) - Number(a.loai === cap.dn.loai)).map(t => {
                const co = cap.chon.includes(t.id);
                return (
                  <label key={t.id} className={`flex items-center gap-3 px-3 py-2 cursor-pointer ${co ? 'bg-indigo-100/50' : 'hover:bg-slate-100'}`}>
                    <input type="checkbox" checked={co} onChange={() => setCap({ ...cap, chon: co ? cap.chon.filter(x => x !== t.id) : [...cap.chon, t.id] })} className="w-4 h-4 accent-indigo-600" />
                    <span className="text-sm"><b className="text-indigo-700">{t.ma}</b> · {t.ten}{t.serial ? ` · SN ${t.serial}` : ''}</span>
                    <span className={`ml-auto text-[10px] font-black uppercase tracking-widest ${t.loai === cap.dn.loai ? 'text-emerald-700' : 'text-slate-400'}`}>{t.loai}</span>
                  </label>
                );
              })}
            </div>
          )}
        </Hop>
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   VĂN PHÒNG PHẨM
   ══════════════════════════════════════════════════════════════════ */

interface VPP { id: string; ma: string; ten: string; dvt: string; ton: number; toiThieu: number; lichSu: LichSu[] }

const VanPhongPham: React.FC<{ dsNV: NhanVien[] }> = ({ dsNV }) => {
  const { userProfile, user } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const toi = userProfile?.ten_that || user?.displayName || '';
  const [ds, setDs] = useState<VPP[]>([]);
  const [sua, setSua] = useState<Partial<VPP> | null>(null);
  const [gd, setGd] = useState<{ vpp: VPP; loai: 'nhap' | 'xuat'; sl: number; nvId: string; ghiChu: string } | null>(null);
  const [xem, setXem] = useState<VPP | null>(null);
  useEffect(() => onSnapshot(collection(db, 'hrStationery'), s => setDs(s.docs.map(d => ({ id: d.id, lichSu: [], ...(d.data() as any) })).sort((a, b) => a.ten.localeCompare(b.ten)))), []);

  const luu = async () => {
    if (!sua?.ten?.trim()) return showError('Nhập tên.');
    const dl = { ma: sua.ma?.trim() || `VPP${String(ds.length + 1).padStart(3, '0')}`, ten: sua.ten.trim(), dvt: sua.dvt || 'cái', toiThieu: sua.toiThieu || 0 };
    try {
      if (sua.id) await updateDoc(doc(db, 'hrStationery', sua.id), dl);
      else await addDoc(collection(db, 'hrStationery'), { ...dl, ton: 0, lichSu: [] });
      showSuccess('Đã lưu.'); setSua(null);
    } catch (err) { console.error(err); showError('Không lưu được.'); }
  };
  const giaoDich = async () => {
    if (!gd || gd.sl <= 0) return showError('Nhập số lượng.');
    const nv = dsNV.find(n => n.id === gd.nvId);
    if (gd.loai === 'xuat') {
      if (!nv) return showError('Chọn nhân viên nhận.');
      if (gd.sl > gd.vpp.ton) return showError(`Chỉ còn ${gd.vpp.ton} ${gd.vpp.dvt}.`, 'Không đủ tồn');
    }
    try {
      await updateDoc(doc(db, 'hrStationery', gd.vpp.id), {
        ton: gd.vpp.ton + (gd.loai === 'nhap' ? gd.sl : -gd.sl),
        lichSu: [...gd.vpp.lichSu, boUndefined({ ngay: HOM_NAY, hanhDong: gd.loai === 'nhap' ? 'Nhập kho' : `Cấp cho ${nv?.hoTen}`, sl: gd.sl, nguoi: toi, ghiChu: gd.ghiChu || undefined })],
      });
      showSuccess(gd.loai === 'nhap' ? 'Đã nhập kho.' : `Đã cấp cho ${nv?.hoTen}.`); setGd(null);
    } catch (err) { console.error(err); showError('Không ghi nhận được.'); }
  };
  const thapTon = ds.filter(v => v.toiThieu > 0 && v.ton < v.toiThieu);
  const thangNay = HOM_NAY.slice(0, 7);
  const capThangNay = ds.reduce((t, v) => t + v.lichSu.filter(l => l.ngay.startsWith(thangNay) && l.hanhDong.startsWith('Cấp')).reduce((a, l) => a + (l.sl || 0), 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        {[['Mặt hàng', ds.length, 'text-slate-800'], ['Dưới mức tối thiểu', thapTon.length, thapTon.length ? 'text-rose-600' : 'text-slate-300'], ['Đã cấp tháng này', capThangNay, 'text-indigo-600']].map(([n, v, m]) => (
          <div key={n as string} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div><div className={`text-xl font-black mt-1 ${m}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center gap-3">
          <span className="text-[11px] text-slate-500">{thapTon.length ? <b className="text-rose-600">Cần mua thêm: {thapTon.map(v => v.ten).join(', ')}</b> : 'Tồn kho đủ dùng'}</span>
          <button onClick={() => setSua({ dvt: 'cái', toiThieu: 0 })} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer shrink-0"><Plus size={14} /> Thêm mặt hàng</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead><tr className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
              <th className="px-4 py-2.5">Mặt hàng</th><th className="px-4 py-2.5">ĐVT</th><th className="px-4 py-2.5 text-right">Tồn</th><th className="px-4 py-2.5 text-right">Tối thiểu</th><th className="px-4 py-2.5"></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {ds.map(v => (
                <tr key={v.id} className="hover:bg-slate-100/60">
                  <td className="px-4 py-2.5 cursor-pointer" onClick={() => setSua(v)}><b className="text-slate-800">{v.ten}</b> <span className="text-[11px] text-slate-400">{v.ma}</span></td>
                  <td className="px-4 py-2.5 text-slate-600">{v.dvt}</td>
                  <td className={`px-4 py-2.5 text-right font-black ${v.toiThieu > 0 && v.ton < v.toiThieu ? 'text-rose-600' : 'text-slate-800'}`}>{v.ton}</td>
                  <td className="px-4 py-2.5 text-right text-slate-500">{v.toiThieu || ''}</td>
                  <td className="px-4 py-2.5"><div className="flex justify-end gap-1.5">
                    <button onClick={() => setGd({ vpp: v, loai: 'nhap', sl: 0, nvId: '', ghiChu: '' })} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 text-[10px] font-black uppercase tracking-widest hover:bg-emerald-100 cursor-pointer"><ArrowDownToLine size={12} /> Nhập</button>
                    <button onClick={() => setGd({ vpp: v, loai: 'xuat', sl: 1, nvId: '', ghiChu: '' })} disabled={v.ton <= 0} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300"><ArrowUpFromLine size={12} /> Cấp</button>
                    <button onClick={() => setXem(v)} title="Lịch sử" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"><History size={15} /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {ds.length === 0 && <p className="py-12 text-center text-sm text-slate-500">Chưa có mặt hàng nào.</p>}
        </div>
      </div>
      {sua && (
        <Hop tieuDe={sua.id ? sua.ten || '' : 'Thêm mặt hàng'} onClose={() => setSua(null)} onLuu={luu}>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2"><label className={nhanCls}>Tên *</label><input value={sua.ten || ''} onChange={e => setSua({ ...sua, ten: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Đơn vị tính</label><input value={sua.dvt || ''} onChange={e => setSua({ ...sua, dvt: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Tồn tối thiểu</label><input type="number" min={0} value={sua.toiThieu || 0} onChange={e => setSua({ ...sua, toiThieu: Number(e.target.value) || 0 })} className={inputCls} /></div>
          </div>
          {sua.id && <button onClick={() => showConfirm({ title: 'Xoá mặt hàng', message: `Xoá ${sua.ten}?`, onConfirm: async () => { await deleteDoc(doc(db, 'hrStationery', sua.id!)); setSua(null); } })}
            className="mt-4 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-rose-600 cursor-pointer"><Trash2 size={13} /> Xoá mặt hàng</button>}
        </Hop>
      )}
      {gd && (
        <Hop tieuDe={gd.loai === 'nhap' ? `Nhập ${gd.vpp.ten}` : `Cấp ${gd.vpp.ten}`} onClose={() => setGd(null)} onLuu={giaoDich} nutLuu={gd.loai === 'nhap' ? 'Nhập kho' : 'Cấp phát'}>
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Tồn hiện tại: <b>{gd.vpp.ton} {gd.vpp.dvt}</b></p>
            <div><label className={nhanCls}>Số lượng</label><input type="number" min={1} value={gd.sl || ''} onChange={e => setGd({ ...gd, sl: Number(e.target.value) || 0 })} className={inputCls} /></div>
            {gd.loai === 'xuat' && <div><label className={nhanCls}>Nhân viên nhận</label><ChonNV ds={dsNV} value={gd.nvId} onChange={id => setGd({ ...gd, nvId: id })} /></div>}
            <div><label className={nhanCls}>Ghi chú</label><input value={gd.ghiChu} onChange={e => setGd({ ...gd, ghiChu: e.target.value })} className={inputCls} /></div>
          </div>
        </Hop>
      )}
      {xem && <Hop tieuDe={`Lịch sử ${xem.ten}`} onClose={() => setXem(null)}><LichSuList ds={xem.lichSu} /></Hop>}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   CÔNG VĂN ĐẾN / ĐI
   ══════════════════════════════════════════════════════════════════ */

interface CongVanT {
  id: string; loai: 'den' | 'di'; so: string; ngay: string; noi: string; trichYeu: string;
  nguoiXuLy: string; hanXuLy: string; trangThai: 'cho_xu_ly' | 'dang_xu_ly' | 'xong'; tep: string; ghiChu: string;
}
const NHAN_CV: Record<CongVanT['trangThai'], [string, string]> = { cho_xu_ly: ['Chờ xử lý', 'bg-amber-100 text-amber-700'], dang_xu_ly: ['Đang xử lý', 'bg-indigo-100 text-indigo-700'], xong: ['Đã xong', 'bg-emerald-100 text-emerald-700'] };

const CongVan: React.FC<{ dsNV: NhanVien[] }> = ({ dsNV }) => {
  const { showSuccess, showError, showConfirm } = useAlert();
  const [ds, setDs] = useState<CongVanT[]>([]);
  const [loai, setLoai] = useState<'den' | 'di'>('den');
  const [tim, setTim] = useState('');
  const [sua, setSua] = useState<Partial<CongVanT> | null>(null);
  useEffect(() => onSnapshot(collection(db, 'hrDocuments'), s => setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).sort((a, b) => b.ngay.localeCompare(a.ngay) || b.so.localeCompare(a.so)))), []);

  const dsLoc = useMemo(() => ds.filter(c => c.loai === loai && (!tim.trim() || `${c.so} ${c.noi} ${c.trichYeu} ${c.nguoiXuLy}`.toLowerCase().includes(tim.trim().toLowerCase()))), [ds, loai, tim]);
  const quaHan = (c: CongVanT) => c.trangThai !== 'xong' && c.hanXuLy && c.hanXuLy < HOM_NAY;

  const soDiKeTiep = () => {
    const nam = HOM_NAY.slice(0, 4);
    const n = ds.filter(c => c.loai === 'di' && c.ngay.startsWith(nam)).length + 1;
    return `${String(n).padStart(3, '0')}/${nam}/CV-DRACO`;
  };
  const luu = async () => {
    if (!sua?.trichYeu?.trim()) return showError('Nhập trích yếu nội dung.');
    if (!sua.noi?.trim()) return showError(loai === 'den' ? 'Nhập nơi gửi.' : 'Nhập nơi nhận.');
    const dl = boUndefined({
      loai: sua.loai || loai, so: sua.so?.trim() || (loai === 'di' ? soDiKeTiep() : ''), ngay: sua.ngay || HOM_NAY, noi: sua.noi.trim(),
      trichYeu: sua.trichYeu.trim(), nguoiXuLy: sua.nguoiXuLy || '', hanXuLy: sua.hanXuLy || '', trangThai: sua.trangThai || 'cho_xu_ly',
      tep: sua.tep || '', ghiChu: sua.ghiChu || '',
    });
    try {
      if (sua.id) await updateDoc(doc(db, 'hrDocuments', sua.id), dl);
      else await addDoc(collection(db, 'hrDocuments'), { ...dl, createdAt: serverTimestamp() });
      showSuccess(`Đã lưu công văn ${dl.so || ''}.`); setSua(null);
    } catch (err) { console.error(err); showError('Không lưu được.'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit">
          {([['den', 'Công văn đến'], ['di', 'Công văn đi']] as const).map(([k, n]) => (
            <button key={k} onClick={() => setLoai(k)} className={`px-4 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${loai === k ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
              {n} ({ds.filter(c => c.loai === k).length}){ds.some(c => c.loai === k && quaHan(c)) && <span className="ml-1 text-rose-500">•</span>}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm số, nơi, nội dung…" className="pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm bg-white outline-none focus:border-indigo-600" /></div>
          <button onClick={() => setSua({ loai, ngay: HOM_NAY, trangThai: loai === 'di' ? 'xong' : 'cho_xu_ly' })} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer shrink-0"><Plus size={14} /> Vào sổ</button>
        </div>
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead><tr className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
              <th className="px-4 py-2.5">Số · ngày</th><th className="px-4 py-2.5">{loai === 'den' ? 'Nơi gửi' : 'Nơi nhận'}</th><th className="px-4 py-2.5">Trích yếu</th>
              <th className="px-4 py-2.5">Người xử lý · hạn</th><th className="px-4 py-2.5">Trạng thái</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {dsLoc.map(c => (
                <tr key={c.id} onClick={() => setSua(c)} className={`cursor-pointer hover:bg-slate-100/60 ${quaHan(c) ? 'bg-rose-100/40' : ''}`}>
                  <td className="px-4 py-2.5"><b className="text-slate-800">{c.so || '—'}</b><div className="text-[11px] text-slate-400">{ngayVN(c.ngay)}</div></td>
                  <td className="px-4 py-2.5 text-slate-700">{c.noi}</td>
                  <td className="px-4 py-2.5 text-slate-700 max-w-md">{c.trichYeu}{c.tep && <div className="text-[11px] text-indigo-600 flex items-center gap-1"><FileText size={11} /> {c.tep}</div>}</td>
                  <td className="px-4 py-2.5 text-slate-600">{c.nguoiXuLy || '—'}{c.hanXuLy && <div className={`text-[11px] ${quaHan(c) ? 'text-rose-600 font-black' : 'text-slate-400'}`}>hạn {ngayVN(c.hanXuLy)}{quaHan(c) ? ' · quá hạn' : ''}</div>}</td>
                  <td className="px-4 py-2.5"><span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_CV[c.trangThai][1]}`}>{NHAN_CV[c.trangThai][0]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {dsLoc.length === 0 && <p className="py-12 text-center text-sm text-slate-500">Chưa có công văn {loai === 'den' ? 'đến' : 'đi'}.</p>}
        </div>
      </div>
      {sua && (
        <Hop rong tieuDe={sua.id ? `Công văn ${sua.so || ''}` : loai === 'den' ? 'Vào sổ công văn đến' : 'Vào sổ công văn đi'} onClose={() => setSua(null)} onLuu={luu}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className={nhanCls}>Số công văn{loai === 'di' && !sua.id ? ' (trống: tự cấp số)' : ''}</label><input value={sua.so || ''} onChange={e => setSua({ ...sua, so: e.target.value })} placeholder={loai === 'di' && !sua.id ? soDiKeTiep() : ''} className={inputCls} /></div>
            <div><label className={nhanCls}>Ngày</label><input type="date" value={sua.ngay || ''} onChange={e => setSua({ ...sua, ngay: e.target.value })} className={inputCls} /></div>
            <div className="sm:col-span-2"><label className={nhanCls}>{(sua.loai || loai) === 'den' ? 'Nơi gửi *' : 'Nơi nhận *'}</label><input value={sua.noi || ''} onChange={e => setSua({ ...sua, noi: e.target.value })} className={inputCls} /></div>
            <div className="sm:col-span-2"><label className={nhanCls}>Trích yếu nội dung *</label><textarea rows={2} value={sua.trichYeu || ''} onChange={e => setSua({ ...sua, trichYeu: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Người xử lý</label>
              <select value={sua.nguoiXuLy || ''} onChange={e => setSua({ ...sua, nguoiXuLy: e.target.value })} className={inputCls}>
                <option value="">—</option>{dsNV.filter(n => n.trangThai !== 'nghi_viec').map(n => <option key={n.id} value={n.hoTen}>{n.hoTen} · {n.phongBan}</option>)}
              </select></div>
            <div><label className={nhanCls}>Hạn xử lý</label><input type="date" value={sua.hanXuLy || ''} onChange={e => setSua({ ...sua, hanXuLy: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Trạng thái</label><select value={sua.trangThai} onChange={e => setSua({ ...sua, trangThai: e.target.value as any })} className={inputCls}>
              <option value="cho_xu_ly">Chờ xử lý</option><option value="dang_xu_ly">Đang xử lý</option><option value="xong">Đã xong</option></select></div>
            <div><label className={nhanCls}>Tên tệp bản scan</label><input value={sua.tep || ''} onChange={e => setSua({ ...sua, tep: e.target.value })} placeholder="CV-so-123.pdf" className={inputCls} /></div>
            <div className="sm:col-span-2"><label className={nhanCls}>Ghi chú</label><input value={sua.ghiChu || ''} onChange={e => setSua({ ...sua, ghiChu: e.target.value })} className={inputCls} /></div>
          </div>
          {sua.id && <button onClick={() => showConfirm({ title: 'Xoá công văn', message: `Xoá ${sua.so || 'công văn này'} khỏi sổ?`, onConfirm: async () => { await deleteDoc(doc(db, 'hrDocuments', sua.id!)); setSua(null); } })}
            className="mt-4 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-rose-600 cursor-pointer"><Trash2 size={13} /> Xoá khỏi sổ</button>}
        </Hop>
      )}
    </div>
  );
};

export default HrOfficeScreen;
