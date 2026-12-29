/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * TỆP ĐÍNH KÈM — chọn tệp (chưa lưu) và xem tệp đã lưu.
 * Nội dung tệp nằm ở kho chứng từ dùng chung (stockReceiptFiles); phiếu chỉ giữ { id, ten, type, nhom }.
 */
import React, { useState } from 'react';
import { FileText, Image as ImageIcon, Loader2, Paperclip, X } from 'lucide-react';
import { docTepChungTu, moTepTheoId, tenNhomChungTu, type NhomChungTu, type TepChoLuu, type TepChungTu } from '../lib/chungTuKho';
import { useAlert } from '../lib/AlertContext';

const laAnh = (type?: string) => String(type || '').startsWith('image/');
const kb = (n?: number) => (n ? `${Math.max(1, Math.round(n / 1024))} KB` : '');

/** Danh sách tệp đã lưu: bấm để mở / tải về */
export const DsTepXem: React.FC<{ ds?: TepChungTu[]; nho?: boolean; onXoa?: (t: TepChungTu) => void; className?: string }> = ({ ds, nho, onXoa, className = '' }) => {
  const { showError } = useAlert();
  const [dangMo, setDangMo] = useState('');
  if (!ds?.length) return null;
  return (
    <div className={`flex flex-wrap gap-1 ${className}`} data-ds-tep>
      {ds.map(t => (
        <span key={t.id} className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white ${nho ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'} text-slate-700 max-w-[220px]`}>
          <button type="button" title={`${tenNhomChungTu(t.nhom)} · ${t.ten}`} data-mo-tep={t.ten}
            onClick={async () => { setDangMo(t.id); try { await moTepTheoId(t.id, t.ten); } catch { showError('Không mở được tệp.'); } finally { setDangMo(''); } }}
            className="inline-flex items-center gap-1 min-w-0 cursor-pointer hover:text-indigo-700">
            {dangMo === t.id ? <Loader2 size={11} className="animate-spin shrink-0" /> : laAnh(t.type) ? <ImageIcon size={11} className="shrink-0 text-sky-600" /> : <FileText size={11} className="shrink-0 text-indigo-600" />}
            <span className="truncate">{t.ten}</span>
          </button>
          {onXoa && (
            <button type="button" onClick={() => onXoa(t)} title="Gỡ tệp" className="p-0.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>
          )}
        </span>
      ))}
    </div>
  );
};

/** Chọn tệp chờ lưu (lưu khi bấm lưu phiếu) */
export const ChonTep: React.FC<{
  ds: TepChoLuu[]; onDoi: (ds: TepChoLuu[]) => void; nhom: NhomChungTu; nhomAnh?: NhomChungTu; moiLoai?: boolean; nhan?: string; data?: string;
}> = ({ ds, onDoi, nhom, nhomAnh, moiLoai, nhan = 'Đính kèm', data }) => {
  const { showError } = useAlert();
  const [dangDoc, setDangDoc] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-indigo-300 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer" data-chon-tep={data}>
        {dangDoc ? <Loader2 size={11} className="animate-spin" /> : <Paperclip size={11} />} {nhan}
        <input type="file" multiple className="hidden" accept={moiLoai ? undefined : 'image/*,.pdf'}
          onChange={async e => {
            // Chép danh sách trước khi xoá value (xoá value làm rỗng FileList)
            const f = Array.from(e.target.files || []); e.target.value = '';
            if (!f?.length) return;
            setDangDoc(true);
            const { moi, loi } = await docTepChungTu(f, { nhom, nhomAnh, moiLoai });
            setDangDoc(false);
            if (moi.length) onDoi([...ds, ...moi]);
            if (loi.length) showError(loi.join('\n'), 'Có tệp không nhận');
          }} />
      </label>
      {ds.map((t, i) => (
        <span key={i} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-slate-100 text-[10px] text-slate-700 max-w-[200px]">
          {laAnh(t.type) ? <ImageIcon size={10} className="shrink-0 text-sky-600" /> : <FileText size={10} className="shrink-0 text-indigo-600" />}
          <span className="truncate">{t.ten}</span>
          <span className="text-slate-400 shrink-0">{kb(t.kichThuoc)}</span>
          <button type="button" onClick={() => onDoi(ds.filter((_, k) => k !== i))} className="p-0.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>
        </span>
      ))}
    </div>
  );
};
