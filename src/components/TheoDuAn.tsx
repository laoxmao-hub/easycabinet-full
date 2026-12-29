/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowLeft, ChevronRight, FolderKanban, LayoutGrid, Table2 } from 'lucide-react';
import React from 'react';

/**
 * KHUNG QUẢN LÝ THEO DỰ ÁN
 *
 * Dùng chung cho các màn chứng từ (Đề nghị vật tư, Đề nghị mua hàng…):
 *  - Theo dự án: lưới thẻ dự án → bấm vào một dự án để làm việc trong dự án đó.
 *  - Tổng hợp: bảng số liệu theo từng dự án + toàn bộ chứng từ của mọi dự án.
 */

export type CheDoXem = 'du_an' | 'tong_hop';

export interface ChiSo {
  nhan: string;
  so: number | string;
  /** Lớp màu chữ khi số khác 0 */
  mau?: string;
}

export interface TheDuAn {
  code: string;
  name: string;
  chiSo: ChiSo[];
  /** Số việc đang chờ — thẻ có việc chờ được đưa lên đầu và có viền nhấn */
  dangCho?: number;
}

/** Thanh chuyển chế độ, kèm đường dẫn quay lại khi đang ở trong một dự án */
export const ThanhCheDo: React.FC<{
  cheDo: CheDoXem;
  doiCheDo: (c: CheDoXem) => void;
  soDuAn: number;
  duAnDangXem?: { code: string; name: string } | null;
  boChon: () => void;
}> = ({ cheDo, doiCheDo, soDuAn, duAnDangXem, boChon }) => (
  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit">
      {([
        ['du_an', `Theo dự án (${soDuAn})`, LayoutGrid],
        ['tong_hop', 'Tổng hợp', Table2],
      ] as const).map(([k, nhan, Icon]) => (
        <button key={k} onClick={() => doiCheDo(k)}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer transition-colors ${
            cheDo === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
          <Icon size={13} /> {nhan}
        </button>
      ))}
    </div>
    {cheDo === 'du_an' && duAnDangXem && (
      <div className="flex items-center gap-2 min-w-0">
        <button onClick={boChon}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0">
          <ArrowLeft size={13} /> Tất cả dự án
        </button>
        <ChevronRight size={14} className="text-slate-300 shrink-0" />
        <span className="text-sm font-black text-indigo-700 shrink-0">{duAnDangXem.code}</span>
        <span className="text-sm text-slate-600 truncate">{duAnDangXem.name}</span>
      </div>
    )}
  </div>
);

/** Lưới thẻ dự án */
export const LuoiDuAn: React.FC<{
  ds: TheDuAn[];
  onChon: (code: string) => void;
  rong?: React.ReactNode;
}> = ({ ds, onChon, rong }) => {
  if (ds.length === 0) {
    return (
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
        <FolderKanban size={40} className="mx-auto mb-3 text-slate-200" />
        {rong || <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có dự án nào</p>}
      </div>
    );
  }
  const xep = [...ds].sort((a, b) => (b.dangCho || 0) - (a.dangCho || 0) || a.code.localeCompare(b.code));
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {xep.map(d => (
        <button key={d.code} onClick={() => onChon(d.code)}
          className={`text-left bg-white rounded-lg border shadow-sm p-4 hover:border-indigo-300 hover:shadow transition-all cursor-pointer ${
            d.dangCho ? 'border-amber-300' : 'border-gray-100'}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-black text-indigo-700">{d.code}</div>
              <div className="text-xs text-slate-600 truncate">{d.name || '—'}</div>
            </div>
            {!!d.dangCho && (
              <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg uppercase tracking-widest shrink-0">
                {d.dangCho} chờ xử lý
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-3 pt-3 border-t border-slate-100">
            {d.chiSo.map(c => (
              <div key={c.nhan}>
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{c.nhan}</div>
                <div className={`text-base font-black ${c.so && c.so !== '0' ? (c.mau || 'text-slate-800') : 'text-slate-300'}`}>{c.so}</div>
              </div>
            ))}
          </div>
        </button>
      ))}
    </div>
  );
};

/** Bảng tổng hợp số liệu theo từng dự án, bấm một dòng để vào dự án đó */
export const BangTongHopDuAn: React.FC<{
  tieuDe: string;
  cot: string[];
  ds: TheDuAn[];
  onChon: (code: string) => void;
}> = ({ tieuDe, cot, ds, onChon }) => {
  if (ds.length === 0) return null;
  return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase tracking-widest">
        {tieuDe}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200">
              <th className="px-4 py-2.5 text-left">Dự án</th>
              {cot.map(c => <th key={c} className="px-4 py-2.5 text-right">{c}</th>)}
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {ds.map(d => (
              <tr key={d.code} onClick={() => onChon(d.code)} className="hover:bg-slate-100 cursor-pointer">
                <td className="px-4 py-2.5">
                  <span className="text-[12px] font-black text-indigo-700">{d.code}</span>
                  <span className="text-xs text-slate-500 ml-2">{d.name}</span>
                </td>
                {d.chiSo.map(c => (
                  <td key={c.nhan} className={`px-4 py-2.5 text-right font-bold ${c.so && c.so !== '0' ? (c.mau || 'text-slate-700') : 'text-slate-300'}`}>
                    {c.so}
                  </td>
                ))}
                <td className="pr-3 text-slate-300"><ChevronRight size={14} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200 bg-slate-100">
              <td className="px-4 py-2.5 text-[10px] font-black text-slate-600 uppercase tracking-widest">Tổng cộng</td>
              {cot.map((c, i) => {
                const so = ds.map(d => d.chiSo[i]?.so);
                const tong = so.every(x => typeof x === 'number') ? (so as number[]).reduce((a, b) => a + b, 0) : '';
                return <td key={c} className="px-4 py-2.5 text-right font-black text-slate-800">{tong}</td>;
              })}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
