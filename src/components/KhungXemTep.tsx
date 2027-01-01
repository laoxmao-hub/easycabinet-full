/**
 * Cửa sổ xem tệp đính kèm dùng chung (gắn một lần ở App, mở bằng xemTep() ở lib/xemTep).
 * Ảnh · PDF · văn bản xem ngay; Office có địa chỉ công khai xem qua Office Online; loại khác hiện nút tải về.
 */
import { ChevronLeft, ChevronRight, Download, ExternalLink, File, FileText, Image as ImageIcon, Loader2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { dataUrlSangBlob, loaiXem, moTabMoi, SU_KIEN_XEM_TEP, taiTepVe, type TepXem } from '../lib/xemTep';

export default function KhungXemTep() {
  const [ds, setDs] = useState<TepXem[]>([]);
  const [i, setI] = useState(0);
  const [dangTai, setDangTai] = useState(false);
  const [vanBan, setVanBan] = useState<string | null>(null);

  useEffect(() => {
    const nghe = (e: Event) => { const d = (e as CustomEvent).detail; setDs(d.ds); setI(d.batDau || 0); };
    window.addEventListener(SU_KIEN_XEM_TEP, nghe);
    return () => window.removeEventListener(SU_KIEN_XEM_TEP, nghe);
  }, []);

  const t = ds[i];
  const loai = t ? loaiXem(t) : 'khac';
  /** data: → blob: cho khung xem (PDF không xem được data URL trong iframe) */
  const diaChi = useMemo(() => {
    if (!t) return '';
    if (t.url.startsWith('data:') && loai !== 'anh') { try { return URL.createObjectURL(dataUrlSangBlob(t.url)); } catch { return t.url; } }
    return t.url;
  }, [t, loai]);
  useEffect(() => () => { if (diaChi.startsWith('blob:') && t && !t.url.startsWith('blob:')) URL.revokeObjectURL(diaChi); }, [diaChi, t]);

  useEffect(() => {
    setVanBan(null);
    if (!t || loai !== 'van_ban') return;
    let huy = false;
    fetch(diaChi).then(r => r.text()).then(x => { if (!huy) setVanBan(x.slice(0, 500000)); }).catch(() => { if (!huy) setVanBan(''); });
    return () => { huy = true; };
  }, [t, loai, diaChi]);

  const dong = () => setDs([]);
  useEffect(() => {
    if (!ds.length) return;
    const phim = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); dong(); }
      if (e.key === 'ArrowLeft' && ds.length > 1) setI(x => (x - 1 + ds.length) % ds.length);
      if (e.key === 'ArrowRight' && ds.length > 1) setI(x => (x + 1) % ds.length);
    };
    window.addEventListener('keydown', phim);
    return () => window.removeEventListener('keydown', phim);
  }, [ds.length]);

  if (!t) return null;
  const congKhai = /^https?:\/\//.test(t.url);
  const tai = async () => { setDangTai(true); try { await taiTepVe(t); } finally { setDangTai(false); } };
  const Icon = loai === 'anh' ? ImageIcon : loai === 'khac' ? File : FileText;

  return (
    <div className="fixed inset-0 z-[400] bg-black/80 flex items-center justify-center p-0 backdrop-blur-sm" data-khung-xem-tep onClick={dong}>
      <div className="bg-white w-full h-full shadow-2xl overflow-hidden flex flex-col cua-so-lon" onClick={e => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center shrink-0"><Icon size={16} className="text-indigo-600" /></div>
            <div className="min-w-0">
              {t.nhan && <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest truncate">{t.nhan}</p>}
              <h3 className="text-sm font-black text-slate-900 truncate" title={t.ten}>{t.ten}</h3>
            </div>
            {ds.length > 1 && <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg shrink-0">{i + 1} / {ds.length}</span>}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={tai} data-tai-tep
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
              {dangTai ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Tải về
            </button>
            <button type="button" onClick={() => moTabMoi(t)} title="Mở ở tab mới"
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">
              <ExternalLink size={13} /> Tab mới
            </button>
            <button type="button" onClick={dong} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer" title="Đóng"><X size={18} /></button>
          </div>
        </div>

        <div className="relative flex-1 min-h-0 bg-slate-100 flex items-center justify-center overflow-auto" data-loai-xem={loai}>
          {loai === 'anh' && <img src={diaChi} alt={t.ten} className="max-w-full max-h-full object-contain" />}
          {loai === 'pdf' && <iframe src={diaChi} title={t.ten} className="w-full h-full min-h-[70vh] bg-white border-0" />}
          {loai === 'van_ban' && (vanBan === null
            ? <Loader2 className="animate-spin text-slate-400" />
            : <pre className="w-full h-full overflow-auto bg-white p-4 text-xs text-slate-800 whitespace-pre-wrap">{vanBan || '—'}</pre>)}
          {loai === 'office' && congKhai && (
            <iframe src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(t.url)}`} title={t.ten} className="w-full h-full min-h-[70vh] bg-white border-0" />
          )}
          {(loai === 'khac' || (loai === 'office' && !congKhai)) && (
            <div className="text-center px-6">
              <File size={48} className="mx-auto text-slate-300" />
              <p className="mt-3 text-sm font-black text-slate-700 break-all">{t.ten}</p>
              <p className="mt-1 text-xs text-slate-500">Trình duyệt không xem trước được loại tệp này — tải về để mở bằng phần mềm tương ứng.</p>
              <button type="button" onClick={tai}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                {dangTai ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Tải về
              </button>
            </div>
          )}
          {ds.length > 1 && (
            <>
              <button type="button" onClick={() => setI(x => (x - 1 + ds.length) % ds.length)} title="Tệp trước"
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-lg bg-slate-900/60 text-white hover:bg-slate-900/80 cursor-pointer"><ChevronLeft size={22} /></button>
              <button type="button" onClick={() => setI(x => (x + 1) % ds.length)} title="Tệp sau"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-lg bg-slate-900/60 text-white hover:bg-slate-900/80 cursor-pointer"><ChevronRight size={22} /></button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Nút tải ảnh / tệp về máy — dùng trong các khung xem ảnh riêng của từng màn (nền tối) */
export function NutTaiAnh({ url, ten = 'anh.jpg', className = '' }: { url?: string; ten?: string; className?: string }) {
  const [dang, setDang] = useState(false);
  if (!url) return null;
  return (
    <button type="button" data-tai-anh title="Tải về"
      onClick={async e => { e.stopPropagation(); setDang(true); try { await taiTepVe({ ten, url }); } finally { setDang(false); } }}
      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-black uppercase tracking-widest cursor-pointer ${className}`}>
      {dang ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Tải về
    </button>
  );
}
