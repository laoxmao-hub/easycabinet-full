/**
 * CHỨNG TỪ PHIẾU NHẬP KHO
 *  - ONhapChungTu: chọn tệp (ảnh / PDF), chụp ảnh trực tiếp, kéo thả; phân nhóm từng tệp trước khi phát hành phiếu.
 *  - XemChungTu: xem lại chứng từ đã gắn vào một phiếu nhập.
 */
import { Camera, FileText, Loader2, Paperclip, Upload, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { ChupAnhModal } from './ChupAnhModal';
import { docTepChungTu, moTepChungTu, NHOM_CHUNG_TU, taiChungTu, tenNhomChungTu, type NhomChungTu, type TepChoLuu, type TepChungTu } from '../lib/chungTuKho';

const kb = (n?: number) => (n ? (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`) : '');

export const ONhapChungTu: React.FC<{
  ds: TepChoLuu[];
  onChange: (ds: TepChoLuu[]) => void;
  onLoi?: (loi: string[]) => void;
  disabled?: boolean;
}> = ({ ds, onChange, onLoi, disabled }) => {
  const inRef = useRef<HTMLInputElement>(null);
  const [dangDoc, setDangDoc] = useState(false);
  const [keo, setKeo] = useState(false);
  const [moCamera, setMoCamera] = useState(false);
  const dsRef = useRef(ds);
  dsRef.current = ds;

  const them = async (files: FileList | File[] | null) => {
    if (!files || !Array.from(files).length) return;
    setDangDoc(true);
    const { moi, loi } = await docTepChungTu(files);
    setDangDoc(false);
    if (moi.length) onChange([...dsRef.current, ...moi]);
    if (loi.length) onLoi?.(loi);
  };

  return (
    <div data-chung-tu-nhap>
      <div
        onDragOver={e => { e.preventDefault(); if (!disabled) setKeo(true); }}
        onDragLeave={() => setKeo(false)}
        onDrop={e => { e.preventDefault(); setKeo(false); if (!disabled) them(e.dataTransfer.files); }}
        className={`flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 rounded-lg border border-dashed transition-colors ${keo ? 'border-indigo-500 bg-indigo-100' : 'border-slate-300 bg-slate-100'}`}
      >
        <div className="flex items-center gap-2 text-xs text-slate-500 flex-1 min-w-0">
          {dangDoc ? <Loader2 size={16} className="animate-spin text-indigo-600 shrink-0" /> : <Paperclip size={16} className="text-slate-400 shrink-0" />}
          <span>Kéo thả ảnh hàng về, hoá đơn, phiếu giao hàng vào đây — ảnh tự nén, PDF tối đa 950 KB.</span>
        </div>
        <div className="flex gap-2 shrink-0">
          <button type="button" disabled={disabled || dangDoc} onClick={() => setMoCamera(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs font-black uppercase tracking-wider text-slate-700 hover:bg-slate-200 cursor-pointer disabled:opacity-50">
            <Camera size={14} /> Chụp ảnh
          </button>
          <button type="button" disabled={disabled || dangDoc} onClick={() => inRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-black uppercase tracking-wider hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
            <Upload size={14} /> Chọn tệp
          </button>
          <input ref={inRef} type="file" accept="image/*,application/pdf" multiple className="hidden"
            onChange={e => { const f = e.target.files ? Array.from(e.target.files) : []; e.target.value = ''; them(f); }} />
        </div>
      </div>

      {ds.length > 0 && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
          {ds.map((t, i) => (
            <div key={i} className="flex items-center gap-2.5 p-2 rounded-lg border border-slate-200 bg-white">
              {t.type.startsWith('image/')
                ? <img src={t.dataUrl} alt={t.ten} className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0 cursor-zoom-in" onClick={() => moTepChungTu(t.dataUrl)} />
                : <button type="button" onClick={() => moTepChungTu(t.dataUrl)} className="w-14 h-14 rounded-lg bg-rose-100 text-rose-700 flex flex-col items-center justify-center shrink-0 cursor-pointer"><FileText size={20} /><span className="text-[9px] font-black">PDF</span></button>}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate" title={t.ten}>{t.ten}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <select value={t.nhom} disabled={disabled}
                    onChange={e => onChange(ds.map((x, k) => (k === i ? { ...x, nhom: e.target.value as NhomChungTu } : x)))}
                    className="flex-1 min-w-0 px-1.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700 outline-none focus:border-indigo-500">
                    {NHOM_CHUNG_TU.map(n => <option key={n.ma} value={n.ma}>{n.ten}</option>)}
                  </select>
                  <span className="text-[10px] text-slate-400 shrink-0">{kb(t.kichThuoc)}</span>
                </div>
              </div>
              <button type="button" disabled={disabled} title="Bỏ tệp này" onClick={() => onChange(ds.filter((_, k) => k !== i))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100 cursor-pointer shrink-0"><X size={14} /></button>
            </div>
          ))}
        </div>
      )}

      {moCamera && <ChupAnhModal onClose={() => setMoCamera(false)} onXong={fs => { setMoCamera(false); them(fs); }} />}
    </div>
  );
};

/** Chứng từ đã gắn vào phiếu nhập — dùng trong chi tiết phiếu */
export const XemChungTu: React.FC<{ maPhieu: string; className?: string }> = ({ maPhieu, className = '' }) => {
  const [ds, setDs] = useState<Array<TepChungTu & { dataUrl: string }> | null>(null);
  useEffect(() => {
    let huy = false;
    setDs(null);
    taiChungTu(maPhieu).then(x => { if (!huy) setDs(x); }).catch(() => { if (!huy) setDs([]); });
    return () => { huy = true; };
  }, [maPhieu]);

  return (
    <div className={className} data-xem-chung-tu>
      <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
        <Paperclip size={13} /> Hình ảnh · chứng từ {ds && ds.length > 0 && <span className="text-slate-400">({ds.length})</span>}
      </p>
      {ds === null ? (
        <p className="text-xs text-slate-400 flex items-center gap-1.5"><Loader2 size={13} className="animate-spin" /> Đang tải…</p>
      ) : ds.length === 0 ? (
        <p className="text-xs text-slate-400">Phiếu này chưa gắn hình ảnh hay chứng từ nào.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {ds.map(t => (
            <button key={t.id} type="button" onClick={() => moTepChungTu(t.dataUrl)} title={`${t.ten} — ${tenNhomChungTu(t.nhom)}`}
              className="w-28 text-left rounded-lg border border-slate-200 bg-white hover:border-indigo-400 overflow-hidden cursor-pointer">
              {t.type.startsWith('image/')
                ? <img src={t.dataUrl} alt={t.ten} className="w-full h-20 object-cover" />
                : <div className="w-full h-20 bg-rose-100 text-rose-700 flex flex-col items-center justify-center"><FileText size={22} /><span className="text-[10px] font-black">PDF</span></div>}
              <div className="px-1.5 py-1">
                <p className="text-[10px] font-semibold text-slate-700 truncate">{t.ten}</p>
                <p className="text-[9px] text-slate-400 truncate">{tenNhomChungTu(t.nhom)}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
