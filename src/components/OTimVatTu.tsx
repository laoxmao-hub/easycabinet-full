/**
 * Ô TRA CỨU VẬT TƯ — gõ mã / tên / quy cách / thương hiệu (có dấu hoặc không dấu) để lọc, thay cho xổ danh sách dài.
 *  - ↑/↓ di chuyển, Enter chọn, Esc đóng; bấm ra ngoài để đóng.
 *  - Danh sách gợi ý dùng chung bộ lọc với Danh Mục Vật Tư trung tâm (lib/locVatTu.ts):
 *    ngay trong danh sách xổ có thêm Nhóm · Phân nhóm · Loại kho · Thương hiệu.
 *  - Danh sách gợi ý vẽ ở lớp trên cùng (portal) nên không bị cắt trong bảng cuộn ngang hay hộp thoại.
 * Dùng chung cho mọi ô chọn vật tư theo Danh mục vật tư.
 */
import { Search, X } from 'lucide-react';
import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BO_LOC_VAT_TU_RONG, locVatTuTheoBoLoc, type BoLocVatTu } from '../lib/locVatTu';
import { maHienThiCuaVatTu } from '../lib/maVatTuHienThi';
import { ThanhLocVatTu, useBoLocVatTu } from './ThanhLocVatTu';

export interface VatTuTraCuu {
  code: string;
  name: string;
  quyCach?: string;
  brand?: string;
  maThuongHieu?: string;
  unit?: string;
  category?: string;
  phanNhom?: string;
  currentStock?: number;
  loaiKho?: string;
  maMoi?: string;
  maCu?: string;
}

const GIOI_HAN = 50;

/** Lọc theo bộ lọc vật tư dùng chung (logic giống màn Danh Mục Vật Tư) */
export function locVatTu<T extends VatTuTraCuu>(ds: T[], tim: string, gioiHan = GIOI_HAN, boLoc: Partial<BoLocVatTu> = {}): T[] {
  return locVatTuTheoBoLoc(ds, { ...BO_LOC_VAT_TU_RONG, ...boLoc, tim }).slice(0, gioiHan) as T[];
}

export function OTimVatTu<T extends VatTuTraCuu>({
  ds, dsToanBo, value, khoaCua, onChange, placeholder = 'Gõ mã, tên, quy cách…', disabled, className = '', nho, hienTon = true, tenLa, autoFocus, anBoLoc,
}: {
  ds: T[];
  /** Đang lọc theo nhóm: không có kết quả trong nhóm thì tìm tiếp trong toàn danh mục này */
  dsToanBo?: T[];
  /** Mã vật tư đang chọn (hoặc khoá theo khoaCua) */
  value: string;
  /** Khoá nhận diện một dòng gợi ý — mặc định là mã; dùng khi cùng mã có nhiều thương hiệu */
  khoaCua?: (v: T) => string;
  onChange: (v: T | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Cỡ chữ nhỏ (trong bảng) */
  nho?: boolean;
  hienTon?: boolean;
  /** Nhãn khi mã đang chọn không có trong danh sách */
  tenLa?: string;
  autoFocus?: boolean;
  /** Đã có thanh lọc vật tư ở ngoài (ChọnVatTu) — không vẽ lại trong danh sách xổ */
  anBoLoc?: boolean;
}) {
  const khoa = (v: T) => (khoaCua ? khoaCua(v) : v.code);
  const chon = useMemo(() => ds.find(v => khoa(v) === value) || dsToanBo?.find(v => khoa(v) === value), [ds, dsToanBo, value]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mo, setMo] = useState(false);
  const [tim, setTim] = useState('');
  const [sang, setSang] = useState(0);
  const { boLoc, setBoLoc } = useBoLocVatTu(ds);
  const oRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLInputElement>(null);
  const dsRef = useRef<HTMLDivElement>(null);
  const [vt, setVt] = useState<{ left: number; top: number; width: number; len: boolean } | null>(null);

  /** Có dữ liệu nhóm / thương hiệu / loại kho để lọc không */
  const coDuLieuLoc = useMemo(() => !anBoLoc && ds.some(v => v.category || v.phanNhom || v.brand || v.loaiKho), [ds, anBoLoc]);

  // Giữ gõ chữ mượt: ô nhập cập nhật ngay, danh sách lọc theo từ khoá trễ 1 nhịp
  const timTre = useDeferredValue(tim);
  const boLocTre = useDeferredValue(boLoc);
  const locNhom = useMemo(() => (mo ? locVatTu(ds, timTre, GIOI_HAN, boLocTre) : []), [ds, timTre, mo, boLocTre]);
  const moRong = mo && !locNhom.length && !!timTre.trim() && !!dsToanBo && dsToanBo !== ds;
  const loc = useMemo(() => {
    if (!moRong) return locNhom;
    const theoLoc = locVatTu(dsToanBo!, timTre, GIOI_HAN, boLocTre);
    return theoLoc.length ? theoLoc : locVatTu(dsToanBo!, timTre, GIOI_HAN);
  }, [moRong, locNhom, dsToanBo, timTre, boLocTre]);
  useEffect(() => { setSang(0); }, [tim, boLoc]);

  // Vị trí danh sách gợi ý theo ô nhập (cập nhật khi cuộn / đổi cỡ)
  useLayoutEffect(() => {
    if (!mo) return;
    const dat = () => {
      const r = oRef.current?.getBoundingClientRect(); if (!r) return;
      const cao = Math.min(320, window.innerHeight * 0.5);
      const len = r.bottom + cao > window.innerHeight - 8 && r.top > cao;
      setVt({ left: r.left, top: len ? r.top - 4 : r.bottom + 4, width: Math.min(Math.max(r.width, 520), window.innerWidth - 16), len });
    };
    dat();
    window.addEventListener('scroll', dat, true); window.addEventListener('resize', dat);
    return () => { window.removeEventListener('scroll', dat, true); window.removeEventListener('resize', dat); };
  }, [mo]);

  // Bấm ra ngoài thì đóng — không đóng khi đang thao tác ô lọc trong danh sách xổ.
  // Ô <select> mở bảng chọn hệ thống nên khi bấm chọn, target của sự kiện chuột có thể
  // không nằm trong portal, nhưng focus vẫn ở <select> trong portal → giữ danh sách mở.
  useEffect(() => {
    if (!mo) return;
    const f = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (oRef.current?.contains(t) || (t && dsRef.current?.contains(t))) return;
      const ae = document.activeElement as Node | null;
      if (ae && dsRef.current?.contains(ae)) return;
      setMo(false); setTim('');
    };
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, [mo]);

  /** Chọn bộ lọc xong: giữ danh sách mở và trả con trỏ về ô tìm để ↑/↓/Enter hoạt động ngay */
  const doiBoLoc = (b: BoLocVatTu) => {
    setBoLoc(b);
    setMo(true);
    requestAnimationFrame(() => inRef.current?.focus({ preventScroll: true }));
  };

  // Giữ dòng đang sáng trong tầm nhìn
  useEffect(() => { dsRef.current?.querySelector(`[data-i="${sang}"]`)?.scrollIntoView({ block: 'nearest' }); }, [sang]);

  const chonVT = (v: T) => { onChange(v); setMo(false); setTim(''); inRef.current?.blur(); };
  const phim = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMo(true); setSang(h => Math.min(h + 1, Math.max(loc.length - 1, 0))); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSang(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { if (mo && loc[sang]) { e.preventDefault(); chonVT(loc[sang]); } }
    else if (e.key === 'Escape') { if (mo) { e.preventDefault(); e.stopPropagation(); setMo(false); setTim(''); } }
    else if (e.key === 'Tab') { setMo(false); setTim(''); }
  };

  const thChon = chon ? [chon.maThuongHieu, chon.brand].filter(Boolean).join(' ') : '';
  const nhanChon = chon ? `${maHienThiCuaVatTu(chon as any)} — ${chon.name}${chon.quyCach ? ` · ${chon.quyCach}` : ''}${thChon ? ` · ${thChon}` : ''}` : value ? `${value}${tenLa ? ` — ${tenLa}` : ' (chưa có trong danh mục)'}` : '';
  const co = nho ? 'text-xs py-1.5' : 'text-xs py-2';

  return (
    <div ref={oRef} className={`relative min-w-0 ${className}`} data-o-tim-vat-tu>
      <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
      <input
        ref={inRef}
        disabled={disabled}
        autoFocus={autoFocus}
        value={mo ? tim : nhanChon}
        onChange={e => { setTim(e.target.value); setMo(true); }}
        onFocus={() => { setMo(true); }}
        onKeyDown={phim}
        placeholder={mo && nhanChon ? nhanChon : placeholder}
        title={nhanChon || placeholder}
        className={`w-full pl-7 ${value && !disabled ? 'pr-7' : 'pr-2'} ${co} bg-white border border-slate-200 rounded-lg text-slate-700 outline-none focus:border-indigo-600 truncate disabled:bg-slate-100 ${value && !chon ? 'text-rose-700' : chon ? 'font-bold' : ''}`}
      />
      {value && !disabled && (
        <button type="button" tabIndex={-1} title="Bỏ chọn" onMouseDown={e => e.preventDefault()} onClick={() => { onChange(null); setTim(''); }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100 cursor-pointer"><X size={12} /></button>
      )}
      {mo && vt && createPortal(
        <div ref={dsRef} data-goi-y-vat-tu
          style={{ position: 'fixed', left: Math.min(vt.left, window.innerWidth - vt.width - 8), width: vt.width, ...(vt.len ? { bottom: window.innerHeight - vt.top } : { top: vt.top }), zIndex: 2000 }}
          className="bg-white border border-slate-200 rounded-lg shadow-lg max-h-[min(360px,60vh)] overflow-y-auto">
          {coDuLieuLoc && (
            <div className="sticky top-0 z-10 p-2 bg-slate-100 border-b border-slate-200">
              <ThanhLocVatTu nho ds={ds} boLoc={boLoc} onChange={doiBoLoc} />
            </div>
          )}
          {loc.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-400">{tim.trim() ? 'Không tìm thấy vật tư khớp' : ds.length === 0 ? 'Không có vật tư' : 'Danh mục vật tư trống'}</div>
          ) : (
            <>
              {moRong && <div className="px-3 py-1.5 text-[10px] font-black text-amber-700 bg-amber-100 border-b border-amber-200">Không có trong nhóm đang lọc — kết quả trong toàn danh mục</div>}
              {!tim.trim() && <div className="px-3 py-1.5 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-100">Gõ để tìm trong {ds.length} mã</div>}
              {loc.map((v, i) => (
                <button key={khoa(v)} type="button" data-i={i}
                  onMouseDown={e => e.preventDefault()} onClick={() => chonVT(v)} onMouseEnter={() => setSang(i)}
                  className={`w-full text-left px-3 py-1.5 text-xs flex items-start gap-2 border-b border-slate-100 last:border-b-0 cursor-pointer ${i === sang ? 'bg-indigo-100' : khoa(v) === value ? 'bg-slate-100' : 'hover:bg-slate-100'}`}>
                  <span className="font-mono font-black text-indigo-700 shrink-0">{maHienThiCuaVatTu(v as any)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-bold text-slate-800 truncate">{v.name}</span>
                    {(v.quyCach || v.brand || v.maThuongHieu || v.phanNhom || v.category) && <span className="block text-[10px] text-slate-500 truncate">{[v.quyCach, [v.maThuongHieu, v.brand].filter(Boolean).join(' '), v.category, v.phanNhom].filter(Boolean).join(' · ')}</span>}
                  </span>
                  {hienTon && v.currentStock !== undefined && <span className="text-[10px] text-slate-400 shrink-0 whitespace-nowrap">Tồn {v.currentStock}{v.unit ? ` ${v.unit}` : ''}</span>}
                </button>
              ))}
              {loc.length === GIOI_HAN && <div className="px-3 py-1.5 text-[10px] text-slate-400">Còn nữa — gõ thêm để thu hẹp</div>}
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
