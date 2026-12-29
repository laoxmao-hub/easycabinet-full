/**
 * KHOẢN VAY — sheet "Khoản vay" + "Giao dịch vay" của file 2027.
 * Giao dịch vay KHÔNG nhập riêng: là các phiếu trong sổ thu chi mã VAY (giải ngân), TRAVAY (trả gốc),
 * CPLV (trả lãi) có chọn khoản vay. Lịch dự kiến (giải ngân / trả gốc / trả lãi sắp tới) đưa vào Dòng tiền tuần.
 */
import { doc, setDoc } from 'firebase/firestore';
import { AlertTriangle, ChevronDown, ChevronRight, Landmark, Pencil, Plus, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { db } from '../lib/firebase';
import {
  LOAI_GD_CUA_MA, TEN_GD_VAY, TEN_LOAI_VAY, ngayVN, tien, tongKhoanVay,
  type KhoanVay, type LichVay, type LoaiGDVay, type LoaiVay, type useDuLieuTC,
} from './duLieu';
import { homNayISO } from './tuan';
import { NUT_CHINH, NUT_PHU, O_NHAP, OExcel, So, TheSo, TieuDe } from './ui';

type DuLieu = ReturnType<typeof useDuLieuTC>;
const VAY_RONG = (ma: string): KhoanVay => ({ id: ma, benChoVay: '', soHD: '', loai: 'ngan_han', hanMuc: 0, laiSuat: 0, ngayVay: homNayISO(), ngayDaoHan: '', ghiChu: '', lich: [] });

export default function ManKhoanVay({ du }: { du: DuLieu }) {
  const { showError, showSuccess } = useAlert();
  const [mo, setMo] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<KhoanVay | null>(null);
  const [laMoi, setLaMoi] = useState(false);
  const tongs = useMemo(() => new Map(du.vay.map(v => [v.id, tongKhoanVay(v, du.gd)])), [du.vay, du.gd]);
  const chuaGan = useMemo(() => du.gd.filter(g => (g.khoanMuc === 'VAY' || g.khoanMuc === 'TRAVAY') && !g.khoanVayId), [du.gd]);
  const tc = [...tongs.values()].reduce((a, t) => ({ gn: a.gn + t.giaiNgan, tg: a.tg + t.traGoc, dn: a.dn + t.duNo, lai: a.lai + t.laiDaTra }), { gn: 0, tg: 0, dn: 0, lai: 0 });
  const maMoi = () => { let i = du.vay.length + 1; while (du.vay.some(v => v.id === `VAY${String(i).padStart(2, '0')}`)) i++; return `VAY${String(i).padStart(2, '0')}`; };

  /** Bản mới nhất (gồm lần ghi chưa kịp về): Tab sửa liền nhiều ô không đè nhau */
  const vayRef = useRef(du.vay);
  useEffect(() => { vayRef.current = du.vay; }, [du.vay]);
  const luuDS = async (ds: KhoanVay[]) => { vayRef.current = ds; await setDoc(doc(db, 'configs', 'khoanVay'), { ds }, { merge: true }); };
  const luu = async () => {
    if (!form) return;
    if (!form.benChoVay.trim()) return showError('Nhập bên cho vay.');
    try {
      const ds = laMoi ? [...du.vay, form] : du.vay.map(v => (v.id === form.id ? form : v));
      await luuDS(ds);
      showSuccess(`Đã lưu khoản vay ${form.id}.`);
      setForm(null);
    } catch (e) { console.error(e); showError('Không lưu được khoản vay (cần quyền quản trị / kế toán).'); }
  };
  const xoa = async (v: KhoanVay) => {
    if ((tongs.get(v.id)?.gd.length || 0) > 0) return showError(`${v.id} đã có giao dịch trong sổ thu chi, không xoá được.`);
    await luuDS(du.vay.filter(x => x.id !== v.id)).catch(() => showError('Không xoá được.'));
  };
  /** Sửa một ô ngay trên bảng (như Excel) */
  const suaO = async (id: string, p: Partial<KhoanVay>) => {
    try { await luuDS(vayRef.current.map(v => (v.id === id ? { ...v, ...p } : v))); }
    catch (e) { console.error(e); showError('Không lưu được khoản vay (cần quyền quản trị / kế toán).'); }
  };
  const themDong = async () => {
    const id = maMoi();
    try {
      await luuDS([...vayRef.current, VAY_RONG(id)]);
      setTimeout(() => (document.querySelector(`[data-oex="vay:${du.vay.length}:0"]`) as HTMLElement | null)?.click(), 150);
    } catch (e) { console.error(e); showError('Không thêm được khoản vay.'); }
  };
  const suaLich = (i: number, p: Partial<LichVay>) => setForm(f => f && { ...f, lich: (f.lich || []).map((l, k) => (k === i ? { ...l, ...p } : l)) });
  const doiMo = (id: string) => setMo(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="space-y-4">
      <TieuDe icon={<Landmark className="text-indigo-600" size={22} />} ten="Khoản vay"
        mota="Ô nền vàng sửa trực tiếp như Excel. Giải ngân / trả gốc / trả lãi lấy từ sổ thu chi (mã VAY · TRAVAY · CPLV có chọn khoản vay) — không nhập hai lần. Lịch dự kiến (nút bút) đưa vào Dòng tiền tuần."
        phai={<button onClick={themDong} className={NUT_CHINH} data-them-vay><Plus size={14} /> Thêm khoản vay</button>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <TheSo nhan="Đã giải ngân" so={tc.gn} mau="text-emerald-700" />
        <TheSo nhan="Đã trả gốc" so={tc.tg} />
        <TheSo nhan="Dư nợ còn lại" so={tc.dn} mau="text-rose-600" />
        <TheSo nhan="Lãi đã trả" so={tc.lai} mau="text-amber-700" />
      </div>
      {chuaGan.length > 0 && (
        <div className="rounded-lg border border-amber-600 bg-amber-100 px-4 py-2.5 text-xs text-amber-800 flex items-start gap-2" data-vay-chua-gan>
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{chuaGan.length} phiếu vay / trả nợ gốc chưa chọn khoản vay: {chuaGan.slice(0, 5).map(g => `${g.soPhieu} (${tien(g.soTien)})`).join(', ')}{chuaGan.length > 5 ? '…' : ''}. Mở phiếu ở Sổ thu chi để chọn khoản vay.</span>
        </div>
      )}

      <div className="bg-white overflow-x-auto">
        <table className="bang-excel w-full text-left min-w-[1200px]" data-bang-vay>
          <thead className="text-[10px] font-black text-slate-500 uppercase border-b border-slate-200">
            <tr>
              <th className="px-3 py-2 w-8" /><th className="px-3 py-2">Mã</th><th className="px-3 py-2">Bên cho vay</th><th className="px-3 py-2">Số hợp đồng</th>
              <th className="px-3 py-2">Loại vay</th><th className="px-3 py-2 text-right">GT HĐ / hạn mức</th><th className="px-3 py-2 text-right">Lãi suất</th>
              <th className="px-3 py-2">Ngày vay</th><th className="px-3 py-2">Đáo hạn</th><th className="px-3 py-2 text-right">Đã giải ngân</th>
              <th className="px-3 py-2 text-right">Đã trả gốc</th><th className="px-3 py-2 text-right">Dư nợ còn lại</th><th className="px-3 py-2 text-right">Lãi đã trả</th><th className="px-3 py-2 w-16" />
            </tr>
          </thead>
          <tbody>
            {du.vay.map((v, r) => {
              const t = tongs.get(v.id)!;
              const sapDH = v.ngayDaoHan && v.ngayDaoHan <= new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) && t.duNo > 0;
              return (
                <React.Fragment key={v.id}>
                  <tr className="border-b border-slate-200 hover:bg-slate-100" data-vay={v.id}>
                    <td className="px-3 py-2"><button onClick={() => doiMo(v.id)} className="cursor-pointer text-slate-500">{mo.has(v.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></td>
                    <td className="px-3 py-2 font-black text-indigo-700">{v.id}</td>
                    <OExcel luoi="vay" r={r} c={0} choSua kieu="chu" giaTri={v.benChoVay} onLuu={x => suaO(v.id, { benChoVay: x })} className="font-bold text-slate-800 min-w-[200px]">{v.benChoVay}</OExcel>
                    <OExcel luoi="vay" r={r} c={1} choSua kieu="chu" giaTri={v.soHD} onLuu={x => suaO(v.id, { soHD: x })} className="min-w-[140px]">{v.soHD}</OExcel>
                    <td className="o-nhap p-0 min-w-[160px]">
                      <select value={v.loai} onChange={e => suaO(v.id, { loai: e.target.value as LoaiVay })} className="w-full h-[25px] bg-transparent text-xs outline-none px-1.5 cursor-pointer">
                        {Object.entries(TEN_LOAI_VAY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                      </select>
                    </td>
                    <OExcel luoi="vay" r={r} c={3} choSua giaTri={v.hanMuc} onLuu={x => suaO(v.id, { hanMuc: x })} className="text-right"><So v={v.hanMuc} /></OExcel>
                    <OExcel luoi="vay" r={r} c={4} choSua kieu="thap_phan" giaTri={v.laiSuat} onLuu={x => suaO(v.id, { laiSuat: x })} className="text-right">{v.laiSuat ? `${v.laiSuat}%/năm` : '–'}</OExcel>
                    <OExcel luoi="vay" r={r} c={5} choSua kieu="ngay" giaTri={v.ngayVay} onLuu={x => suaO(v.id, { ngayVay: x })}>{ngayVN(v.ngayVay)}</OExcel>
                    <OExcel luoi="vay" r={r} c={6} choSua kieu="ngay" giaTri={v.ngayDaoHan} onLuu={x => suaO(v.id, { ngayDaoHan: x })} className={sapDH ? 'text-rose-600 font-bold' : ''}>{ngayVN(v.ngayDaoHan)}{sapDH ? ' · sắp đáo hạn' : ''}</OExcel>
                    <td className="px-3 py-2 text-right"><So v={t.giaiNgan} /></td>
                    <td className="px-3 py-2 text-right"><So v={t.traGoc} /></td>
                    <td className="px-3 py-2 text-right"><So v={t.duNo} dam mau="text-rose-600" /></td>
                    <td className="px-3 py-2 text-right"><So v={t.laiDaTra} /></td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button onClick={() => { setLaMoi(false); setForm(JSON.parse(JSON.stringify({ lich: [], ...v }))); }} className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-100 cursor-pointer" title="Sửa chi tiết, lịch dự kiến"><Pencil size={13} /></button>
                      <button onClick={() => xoa(v)} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer" title="Xoá"><Trash2 size={13} /></button>
                    </td>
                  </tr>
                  {mo.has(v.id) && (
                    <tr className="border-b border-slate-200 bg-slate-100">
                      <td />
                      <td colSpan={13} className="px-3 py-3">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div>
                            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Giao dịch vay (từ sổ thu chi)</div>
                            {t.gd.length === 0 ? <div className="text-slate-500">Chưa có phiếu nào chọn khoản vay này.</div> : (
                              <table className="w-full bg-white rounded-lg">
                                <tbody>{t.gd.map(g => (
                                  <tr key={g.id} className="border-b border-slate-200">
                                    <td className="px-2 py-1">{ngayVN(g.ngay)}</td>
                                    <td className="px-2 py-1 font-bold">{TEN_GD_VAY[LOAI_GD_CUA_MA(g.khoanMuc)!]}</td>
                                    <td className="px-2 py-1 text-right"><So v={g.soTien} /></td>
                                    <td className="px-2 py-1 text-slate-500">{g.soPhieu}</td>
                                    <td className="px-2 py-1 text-slate-500 truncate max-w-[200px]">{g.dienGiai}</td>
                                  </tr>
                                ))}</tbody>
                              </table>
                            )}
                          </div>
                          <div>
                            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Lịch dự kiến (đưa vào Dòng tiền tuần)</div>
                            {!(v.lich || []).length ? <div className="text-slate-500">Chưa có lịch. Bấm Sửa để thêm.</div> : (
                              <table className="w-full bg-white rounded-lg">
                                <tbody>{[...(v.lich || [])].sort((a, b) => a.ngay.localeCompare(b.ngay)).map(l => (
                                  <tr key={l.id} className={`border-b border-slate-200 ${l.ngay < homNayISO() ? 'text-slate-400' : ''}`}>
                                    <td className="px-2 py-1">{ngayVN(l.ngay)}</td>
                                    <td className="px-2 py-1 font-bold">{TEN_GD_VAY[l.loai]}</td>
                                    <td className="px-2 py-1 text-right"><So v={l.soTien} /></td>
                                    <td className="px-2 py-1">{l.ghiChu}{l.ngay < homNayISO() ? ' · đã qua' : ''}</td>
                                  </tr>
                                ))}</tbody>
                              </table>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {!du.vay.length && <tr><td colSpan={14} className="px-4 py-8 text-center text-slate-500">Chưa có khoản vay.</td></tr>}
          </tbody>
          {du.vay.length > 0 && (
            <tfoot className="bg-slate-100 font-black">
              <tr>
                <td colSpan={5} className="px-3 py-2 text-[11px] uppercase">Tổng cộng</td>
                <td className="px-3 py-2 text-right"><So v={du.vay.reduce((a, v) => a + (Number(v.hanMuc) || 0), 0)} dam /></td>
                <td colSpan={3} />
                <td className="px-3 py-2 text-right"><So v={tc.gn} dam /></td>
                <td className="px-3 py-2 text-right"><So v={tc.tg} dam /></td>
                <td className="px-3 py-2 text-right"><So v={tc.dn} dam /></td>
                <td className="px-3 py-2 text-right"><So v={tc.lai} dam /></td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" data-form-vay>
          <div className="bg-white rounded-lg w-full cua-so-lon max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="font-black text-slate-800">{laMoi ? 'Thêm khoản vay' : 'Sửa khoản vay'} {form.id}</div>
              <button onClick={() => setForm(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              {([
                ['benChoVay', 'Bên cho vay', 'text'], ['soHD', 'Số hợp đồng', 'text'], ['hanMuc', 'Giá trị HĐ / hạn mức', 'number'],
                ['laiSuat', 'Lãi suất (%/năm)', 'number'], ['ngayVay', 'Ngày vay', 'date'], ['ngayDaoHan', 'Ngày đáo hạn', 'date'],
              ] as const).map(([k, nhan, kieu]) => (
                <label key={k} className="flex flex-col gap-1">
                  <span className="text-[10px] font-black text-slate-500 uppercase">{nhan}</span>
                  <input type={kieu} value={(form as any)[k] ?? ''} data-o-vay={k}
                    onChange={e => setForm({ ...form, [k]: kieu === 'number' ? Number(e.target.value) : e.target.value })} className={O_NHAP} />
                </label>
              ))}
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-black text-slate-500 uppercase">Loại vay</span>
                <select value={form.loai} onChange={e => setForm({ ...form, loai: e.target.value as LoaiVay })} className={O_NHAP}>
                  {Object.entries(TEN_LOAI_VAY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-[10px] font-black text-slate-500 uppercase">Ghi chú</span>
                <input value={form.ghiChu || ''} onChange={e => setForm({ ...form, ghiChu: e.target.value })} className={O_NHAP} />
              </label>
              <div className="sm:col-span-3 mt-2">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] font-black text-slate-500 uppercase">Lịch dự kiến</span>
                  <button onClick={() => setForm({ ...form, lich: [...(form.lich || []), { id: `l${Date.now()}`, ngay: homNayISO(), loai: 'tra_goc', soTien: 0 }] })} className={NUT_PHU} data-them-lich><Plus size={12} /> Thêm dòng</button>
                </div>
                {(form.lich || []).map((l, i) => (
                  <div key={l.id} className="grid grid-cols-12 gap-2 mb-1.5">
                    <input type="date" value={l.ngay} onChange={e => suaLich(i, { ngay: e.target.value })} className={`${O_NHAP} col-span-3`} />
                    <select value={l.loai} onChange={e => suaLich(i, { loai: e.target.value as LoaiGDVay })} className={`${O_NHAP} col-span-3`}>
                      {Object.entries(TEN_GD_VAY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
                    </select>
                    <input type="number" value={l.soTien || ''} onChange={e => suaLich(i, { soTien: Number(e.target.value) })} placeholder="Số tiền" className={`${O_NHAP} col-span-3 text-right`} />
                    <input value={l.ghiChu || ''} onChange={e => suaLich(i, { ghiChu: e.target.value })} placeholder="Ghi chú" className={`${O_NHAP} col-span-2`} />
                    <button onClick={() => setForm({ ...form, lich: (form.lich || []).filter((_, k) => k !== i) })} className="col-span-1 p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><Trash2 size={13} /></button>
                  </div>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setForm(null)} className={NUT_PHU}>Huỷ</button>
              <button onClick={luu} className={NUT_CHINH} data-luu-vay>Lưu</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
