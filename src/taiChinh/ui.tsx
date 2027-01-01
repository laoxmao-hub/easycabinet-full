/** Thành phần giao diện dùng chung của module Quản lý tài chính */
import React from 'react';

export const THE = 'bg-white rounded-lg border border-slate-200 shadow-sm';
export const O_NHAP = 'px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';
export const NUT = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border cursor-pointer disabled:opacity-40';
export const NUT_CHINH = `${NUT} bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700`;
export const NUT_PHU = `${NUT} bg-white text-slate-700 border-slate-200 hover:bg-slate-100`;

/** Ô số: 0 hiện "–", âm màu đỏ */
export function So({ v, dam, mau }: { v: number; dam?: boolean; mau?: string }) {
  const n = Math.round(v) || 0;
  if (!n) return <span className="text-slate-300">–</span>;
  return <span className={`${dam ? 'font-black' : ''} ${n < 0 ? 'text-rose-600' : mau || 'text-slate-700'}`}>{n.toLocaleString('vi-VN')}</span>;
}

export function TieuDe({ icon, ten, mota, phai }: { icon: React.ReactNode; ten: string; mota?: string; phai?: React.ReactNode }) {
  return (
    <div className={`${THE} p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
      <div>
        <h1 className="text-lg font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">{icon} {ten}</h1>
        {mota && <p className="text-xs text-slate-500 mt-0.5">{mota}</p>}
      </div>
      {phai && <div className="flex flex-wrap items-center gap-2">{phai}</div>}
    </div>
  );
}

export function TheSo({ nhan, so, mau, phu }: { nhan: string; so: number; mau?: string; phu?: string }) {
  return (
    <div className={`${THE} p-3`}>
      <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
      <div className={`text-base font-black mt-0.5 ${mau || 'text-slate-800'}`}>{(Math.round(so) || 0).toLocaleString('vi-VN')} đ</div>
      {phu && <div className="text-[10px] text-slate-500 mt-0.5">{phu}</div>}
    </div>
  );
}

/** Ô nhập số trong bảng: Enter / rời ô thì lưu */
export function ONhapSo({ v, onLuu, onHuy }: { v: number; onLuu: (n: number) => void; onHuy: () => void }) {
  const [s, setS] = React.useState(v ? String(Math.round(v)) : '');
  return (
    <input autoFocus value={s} onChange={e => setS(e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric"
      onKeyDown={e => { if (e.key === 'Enter') onLuu(Number(s) || 0); if (e.key === 'Escape') { e.preventDefault(); onHuy(); } }}
      onBlur={() => onLuu(Number(s) || 0)}
      className="w-full px-1.5 py-0.5 border border-indigo-600 rounded-lg text-[11px] text-right outline-none bg-white" />
  );
}

/**
 * Ô bảng kiểu Excel. choSua: ô nền vàng, bấm để sửa ngay trên ô.
 * Enter lưu rồi xuống ô dưới, Tab lưu rồi sang ô phải (cùng lưới `luoi`), Esc huỷ, rời ô thì lưu.
 * kieu: 'so' (số nguyên, bỏ dấu chấm phân cách), 'thap_phan', 'chu', 'ngay'.
 */
export function OExcel({
  luoi, r, c, choSua, giaTri, onLuu, kieu = 'so', className = '', title, children, colSpan, khoa,
}: {
  /** khoa: ô đã ghi nhận theo giao dịch thực tế — không cho gõ đè */
  khoa?: boolean;
  luoi: string; r: number; c: number; choSua: boolean; giaTri?: string | number; onLuu?: (v: any) => void | Promise<void>;
  kieu?: 'so' | 'thap_phan' | 'chu' | 'ngay'; className?: string; title?: string; children?: React.ReactNode; colSpan?: number;
}) {
  const [sua, setSua] = React.useState(false);
  const [s, setS] = React.useState('');
  const huy = React.useRef(false);
  const daXong = React.useRef(false);
  const mo = () => {
    if (!choSua || khoa || sua) return;
    huy.current = false; daXong.current = false;
    setS(giaTri === undefined || giaTri === null || giaTri === 0 ? '' : kieu === 'so' ? String(Math.round(Number(giaTri))) : String(giaTri));
    setSua(true);
  };
  const doc = (x: string) => (kieu === 'so' ? Number(x.replace(/[.,\s]/g, '')) || 0 : kieu === 'thap_phan' ? Number(x.replace(',', '.')) || 0 : x.trim());
  const xong = async (dr = 0, dc = 0) => {
    if (daXong.current) return;
    daXong.current = true;
    setSua(false);
    if (huy.current) return;
    const v = doc(s);
    const cu = kieu === 'so' || kieu === 'thap_phan' ? Number(giaTri) || 0 : String(giaTri ?? '');
    if (v !== cu) await onLuu?.(v);
    if (dr || dc) setTimeout(() => (document.querySelector(`[data-oex="${luoi}:${r + dr}:${c + dc}"]`) as HTMLElement | null)?.click(), 30);
  };
  return (
    <td data-oex={`${luoi}:${r}:${c}`} colSpan={colSpan} onClick={mo} title={title}
      className={`${className} ${khoa ? 'o-khoa' : choSua ? (sua ? 'o-dang-sua' : 'o-nhap') : ''}`}>
      {sua ? (
        <input autoFocus value={s} type={kieu === 'ngay' ? 'date' : 'text'} inputMode={kieu === 'so' || kieu === 'thap_phan' ? 'decimal' : undefined}
          onChange={e => setS(e.target.value)} onBlur={() => xong()}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); xong(1, 0); }
            else if (e.key === 'Tab') { e.preventDefault(); xong(0, e.shiftKey ? -1 : 1); }
            else if (e.key === 'Escape') { e.preventDefault(); huy.current = true; daXong.current = true; setSua(false); }
          }}
          className={`o-input ${kieu === 'so' || kieu === 'thap_phan' ? 'text-right' : ''}`} />
      ) : children}
    </td>
  );
}
