/**
 * BẢNG KIỂU EXCEL dùng chung cho các màn danh sách
 * - Lưới ô kẻ viền, dòng gọn, cột số thứ tự như bảng tính
 * - Cố định dòng tiêu đề + dòng lọc khi cuộn dọc, cố định các cột đầu (coDinh) khi cuộn ngang
 * - Bấm tiêu đề để sắp xếp (tăng → giảm → bỏ), ô lọc dưới tiêu đề: chữ (chứa, không phân biệt dấu) hoặc chọn giá trị
 * - Dòng cuối: số dòng (đang lọc / tổng) và tổng các cột số (tong: true)
 * - Tuỳ chọn ô tích chọn nhiều dòng (chon) — "chọn tất cả" áp cho các dòng đang hiển thị sau lọc
 */
import { ArrowDown, ArrowUp, ArrowUpDown, CheckSquare, FilterX, MinusSquare, Square } from 'lucide-react';
import React, { useMemo, useState } from 'react';

export interface CotExcel<T> {
  k: string;
  ten: string;
  rong: number;
  /** Giá trị để sắp xếp / lọc / tính tổng (mặc định: hiển thị dạng chữ của gt) */
  gt: (r: T) => string | number;
  /** Nội dung ô (mặc định: gt) */
  hien?: (r: T) => React.ReactNode;
  canh?: 'trai' | 'phai' | 'giua';
  /** Ô lọc: 'chu' gõ chữ, 'chon' chọn trong các giá trị đang có, false không lọc */
  loc?: 'chu' | 'chon' | false;
  /** Cột ngày lưu dạng yyyy-mm-dd: sắp xếp theo ngày, lọc theo dd/mm/yyyy */
  ngay?: boolean;
  tong?: boolean;
  dinhDangTong?: (n: number) => string;
}

const boDau = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const ngayVN = (s: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s);

export function BangExcel<T>({ cot, dong, khoa, coDinh = 0, onMo, chon, dongClass, rongToiThieu, rongCao = 'max-h-[70vh]' }: {
  cot: CotExcel<T>[];
  dong: T[];
  khoa: (r: T) => string;
  /** Số cột dữ liệu đầu tiên được cố định khi cuộn ngang (ngoài cột STT / ô chọn) */
  coDinh?: number;
  onMo?: (r: T) => void;
  chon?: { ids: Set<string>; doi: (id: string) => void; datNhieu: (ids: string[], chon: boolean) => void };
  dongClass?: (r: T) => string;
  rongToiThieu?: number;
  rongCao?: string;
}) {
  const [sx, setSx] = useState<{ k: string; tang: boolean } | null>(null);
  const [loc, setLoc] = useState<Record<string, string>>({});

  const giaTriChon = useMemo(() => Object.fromEntries(cot.filter(c => c.loc === 'chon').map(c => [c.k,
    [...new Set(dong.map(r => String(c.gt(r) ?? '')))].sort((a, b) => a.localeCompare(b, 'vi'))])), [cot, dong]);

  const hienThi = useMemo(() => {
    let ds = dong.filter(r => cot.every(c => {
      const f = loc[c.k];
      if (!f) return true;
      const v = c.gt(r);
      if (c.loc === 'chon') return String(v ?? '') === (f === '__trong__' ? '' : f);
      return boDau(c.ngay ? `${v} ${ngayVN(String(v))}` : v).includes(boDau(f));
    }));
    if (sx) {
      const c = cot.find(x => x.k === sx.k);
      if (c) ds = [...ds].sort((a, b) => {
        const x = c.gt(a), y = c.gt(b);
        const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'vi', { numeric: true });
        return sx.tang ? r : -r;
      });
    }
    return ds;
  }, [dong, cot, loc, sx]);

  const coLoc = Object.values(loc).some(Boolean);
  const W_STT = 44, W_CHON = chon ? 32 : 0;
  const trai = (i: number) => W_STT + W_CHON + cot.slice(0, i).reduce((a, c) => a + c.rong, 0);
  const tongRong = W_STT + W_CHON + cot.reduce((a, c) => a + c.rong, 0);
  const canh = (c: CotExcel<T>) => (c.canh === 'phai' ? 'text-right' : c.canh === 'giua' ? 'text-center' : 'text-left');
  const daChon = chon ? hienThi.filter(r => chon.ids.has(khoa(r))).length : 0;
  const o = 'border-r border-b border-slate-200';
  const dinh = (i: number, nen: string) => (i < coDinh ? `sticky z-[2] ${nen}` : '');

  const doiSx = (k: string) => setSx(x => (!x || x.k !== k ? { k, tang: true } : x.tang ? { k, tang: false } : null));

  return (
    <div className={`overflow-auto ${rongCao} border-t border-slate-200`}>
      <table className="bang-excel border-separate border-spacing-0 text-[13px] table-fixed" style={{ width: Math.max(tongRong, rongToiThieu || 0) }}>
        <colgroup>
          <col style={{ width: W_STT }} />
          {chon && <col style={{ width: W_CHON }} />}
          {cot.map(c => <col key={c.k} style={{ width: c.rong }} />)}
        </colgroup>
        <thead className="sticky top-0 z-[3]">
          <tr className="bg-slate-200">
            <th className={`${o} sticky left-0 z-[4] bg-slate-200 px-1 py-1.5 text-[10px] font-black text-slate-500`}>#</th>
            {chon && (
              <th className={`${o} sticky z-[4] bg-slate-200 px-1`} style={{ left: W_STT }}>
                <button onClick={() => chon.datNhieu(hienThi.map(khoa), daChon < hienThi.length)} title={daChon === hienThi.length && hienThi.length ? 'Bỏ chọn các dòng đang hiển thị' : `Chọn ${hienThi.length} dòng đang hiển thị`}
                  className="inline-flex text-slate-500 hover:text-indigo-600 cursor-pointer">
                  {daChon === 0 ? <Square size={14} /> : daChon === hienThi.length ? <CheckSquare size={14} className="text-indigo-600" /> : <MinusSquare size={14} className="text-indigo-600" />}
                </button>
              </th>
            )}
            {cot.map((c, i) => (
              <th key={c.k} className={`${o} ${dinh(i, 'bg-slate-200')} bg-slate-200 px-2 py-1.5 font-black text-[11px] text-slate-700 whitespace-nowrap select-none`} style={i < coDinh ? { left: trai(i) } : undefined}>
                <button onClick={() => doiSx(c.k)} className={`w-full flex items-center gap-1 cursor-pointer ${c.canh === 'phai' ? 'justify-end' : c.canh === 'giua' ? 'justify-center' : ''}`} title="Bấm để sắp xếp">
                  <span className="truncate">{c.ten}</span>
                  {sx?.k === c.k ? (sx.tang ? <ArrowUp size={11} className="text-indigo-600 shrink-0" /> : <ArrowDown size={11} className="text-indigo-600 shrink-0" />) : <ArrowUpDown size={11} className="text-slate-400 shrink-0" />}
                </button>
              </th>
            ))}
          </tr>
          <tr className="bg-slate-100">
            <th className={`${o} sticky left-0 z-[4] bg-slate-100 px-0.5`}>
              {coLoc && <button onClick={() => setLoc({})} title="Xoá mọi bộ lọc cột" className="inline-flex text-rose-600 hover:text-rose-700 cursor-pointer"><FilterX size={13} /></button>}
            </th>
            {chon && <th className={`${o} sticky z-[4] bg-slate-100`} style={{ left: W_STT }} />}
            {cot.map((c, i) => (
              <th key={c.k} className={`${o} ${dinh(i, 'bg-slate-100')} bg-slate-100 p-0.5 font-normal`} style={i < coDinh ? { left: trai(i) } : undefined}>
                {c.loc === 'chon' ? (
                  <select value={loc[c.k] || ''} onChange={e => setLoc(x => ({ ...x, [c.k]: e.target.value }))}
                    className={`w-full px-1 py-1 rounded-lg border text-[11px] outline-none focus:border-indigo-600 ${loc[c.k] ? 'border-indigo-400 bg-indigo-100 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                    <option value="">(Tất cả)</option>
                    {(giaTriChon[c.k] || []).map(v => <option key={v || '__trong__'} value={v || '__trong__'}>{v || '(Trống)'}</option>)}
                  </select>
                ) : c.loc === false ? null : (
                  <input value={loc[c.k] || ''} onChange={e => setLoc(x => ({ ...x, [c.k]: e.target.value }))} placeholder="Lọc…"
                    className={`w-full px-1.5 py-1 rounded-lg border text-[11px] outline-none focus:border-indigo-600 ${loc[c.k] ? 'border-indigo-400 bg-indigo-100' : 'border-slate-200 bg-white'}`} />
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hienThi.map((r, n) => {
            const id = khoa(r);
            const sel = !!chon?.ids.has(id);
            const nen = sel ? 'bg-rose-100' : 'bg-white';
            return (
              <tr key={id} onClick={() => onMo?.(r)} className={`group ${onMo ? 'cursor-pointer' : ''} ${dongClass?.(r) || ''}`}>
                <td className={`${o} sticky left-0 z-[1] bg-slate-100 text-center text-[11px] text-slate-500 group-hover:bg-indigo-100`}>{n + 1}</td>
                {chon && (
                  <td className={`${o} sticky z-[1] ${nen} group-hover:bg-indigo-100 text-center`} style={{ left: W_STT }} onClick={e => { e.stopPropagation(); chon.doi(id); }}>
                    <span className="inline-flex text-slate-400 hover:text-indigo-600 cursor-pointer">{sel ? <CheckSquare size={14} className="text-rose-600" /> : <Square size={14} />}</span>
                  </td>
                )}
                {cot.map((c, i) => (
                  <td key={c.k} className={`${o} ${i < coDinh ? `sticky z-[1]` : ''} ${nen} group-hover:bg-indigo-100 px-2 py-1 ${canh(c)} truncate`} style={i < coDinh ? { left: trai(i) } : undefined}
                    title={typeof c.gt(r) === 'string' ? String(c.gt(r)) : undefined}>
                    {c.hien ? c.hien(r) : (c.ngay ? ngayVN(String(c.gt(r) ?? '')) : String(c.gt(r) ?? ''))}
                  </td>
                ))}
              </tr>
            );
          })}
          {hienThi.length === 0 && (
            <tr><td colSpan={cot.length + 1 + (chon ? 1 : 0)} className="px-3 py-8 text-center text-xs text-slate-400 border-b border-slate-200">Không có dòng nào khớp bộ lọc.</td></tr>
          )}
        </tbody>
        <tfoot className="sticky bottom-0 z-[3]">
          <tr className="bg-slate-200">
            <td className={`${o} sticky left-0 z-[4] bg-slate-200`} />
            {chon && <td className={`${o} sticky z-[4] bg-slate-200`} style={{ left: W_STT }} />}
            {cot.map((c, i) => (
              <td key={c.k} className={`${o} ${i < coDinh || i === 0 ? 'sticky z-[4]' : ''} bg-slate-200 px-2 py-1.5 text-[11px] font-black text-slate-700 ${i === 0 ? 'text-left whitespace-nowrap overflow-visible' : `${canh(c)} truncate`}`} style={i < coDinh || i === 0 ? { left: trai(i) } : undefined}>
                {i === 0 ? `${hienThi.length}${hienThi.length !== dong.length ? ` / ${dong.length}` : ''} dòng${chon && chon.ids.size ? ` · chọn ${chon.ids.size}` : ''}`
                  : c.tong ? (c.dinhDangTong || ((x: number) => x.toLocaleString('vi-VN')))(hienThi.reduce((a, r) => a + (Number(c.gt(r)) || 0), 0)) : ''}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
