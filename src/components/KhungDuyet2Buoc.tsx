/**
 * KHUNG DUYỆT 2 BƯỚC TRƯỞNG BP DỰ ÁN → CEO — dùng chung cho ĐNVT công trường và Đề nghị cung cấp thầu phụ / đội nhóm.
 *  - ThanhBuocDuyet: các bước với người, thời điểm, ý kiến (đã duyệt / từ chối / đang chờ / chưa tới).
 *  - KhungDuyet2Buoc: ai đang được chờ duyệt, cần kiểm tra gì, duyệt xong hệ thống làm gì, ô ý kiến
 *    (bắt buộc khi từ chối / trả lại) và các nút — chỉ hiện nút cho người có quyền ở bước đó.
 * Phiếu do QLDA / Chỉ huy trưởng lập. Bước 1 do Trưởng bộ phận dự án duyệt — mã trạng thái / trường dữ liệu giữ tên
 * cũ 'cho_qlda' / qlda* để không phải chuyển dữ liệu đã có. Dữ liệu duyệt lưu cùng tên trường ở cả hai loại phiếu: qldaBoi/qldaUid/qldaLuc/qldaYKien,
 * ceoBoi/ceoLuc/ceoYKien, tuChoi {buoc, boi, luc, lyDo}.
 */
import { CheckCircle2, CircleDot, Loader2, RotateCcw, ShieldCheck, XCircle } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useAlert } from '../lib/AlertContext';

export type TrangBuoc = 'xong' | 'tu_choi' | 'dang' | 'cho';
export interface BuocHienThi { ten: string; trang: TrangBuoc; nguoi: string; luc?: string; yk?: string; nhanXong?: string }

export const lucCua = (v: any): string => {
  const ms = v?.toMillis ? v.toMillis() : v?.seconds ? v.seconds * 1000 : typeof v === 'string' ? Date.parse(v) : Number(v) || 0;
  return ms ? new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
};

/** Dựng 2 bước Trưởng BP dự án (trường qlda*), CEO từ dữ liệu phiếu (cùng tên trường cho mọi loại phiếu) */
export function buocQLDACEO(p: any, opt: { dangQLDA: boolean; dangCEO: boolean; biTuChoi: boolean }): BuocHienThi[] {
  const tc = opt.biTuChoi ? (p.tuChoi || { buoc: p.qldaBoi ? 'ceo' : 'qlda', boi: p.approvedByName || p.duyetBoi, lyDo: p.lyDoTuChoi }) : null;
  return [
    {
      ten: 'Trưởng BP dự án duyệt',
      trang: p.qldaBoi ? 'xong' : tc?.buoc === 'qlda' ? 'tu_choi' : opt.dangQLDA ? 'dang' : 'cho',
      nguoi: p.qldaBoi || (tc?.buoc === 'qlda' ? tc.boi : 'Trưởng bộ phận dự án'),
      luc: p.qldaBoi ? lucCua(p.qldaLuc) : tc?.buoc === 'qlda' ? lucCua(tc.luc) : '',
      yk: p.qldaBoi ? p.qldaYKien : tc?.buoc === 'qlda' ? tc.lyDo : '',
    },
    {
      ten: 'CEO duyệt',
      trang: p.ceoBoi ? 'xong' : tc?.buoc === 'ceo' ? 'tu_choi' : opt.dangCEO ? 'dang' : 'cho',
      nguoi: p.ceoBoi || (tc?.buoc === 'ceo' ? tc.boi : 'CEO'),
      luc: p.ceoBoi ? lucCua(p.ceoLuc) : tc?.buoc === 'ceo' ? lucCua(tc.luc) : '',
      yk: p.ceoBoi ? p.ceoYKien : tc?.buoc === 'ceo' ? tc.lyDo : '',
    },
  ];
}

const MAU: Record<TrangBuoc, string> = { xong: 'border-emerald-200 bg-emerald-100', tu_choi: 'border-rose-200 bg-rose-100', dang: 'border-amber-300 bg-amber-100', cho: 'border-slate-200 bg-white' };
const NHAN: Record<TrangBuoc, string> = { xong: 'Đã duyệt', tu_choi: 'Từ chối', dang: 'Đang chờ', cho: 'Chưa tới' };

export const ThanhBuocDuyet: React.FC<{ cacBuoc: BuocHienThi[] }> = ({ cacBuoc }) => (
  <div className={`grid grid-cols-1 gap-2 ${cacBuoc.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
    {cacBuoc.map((b, i) => (
      <div key={i} className={`rounded-lg border px-3 py-2 ${MAU[b.trang]}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">{i + 1}. {b.ten}</span>
          <span className={`text-[9px] font-black uppercase tracking-widest flex items-center gap-1 ${b.trang === 'xong' ? 'text-emerald-700' : b.trang === 'tu_choi' ? 'text-rose-700' : b.trang === 'dang' ? 'text-amber-700' : 'text-slate-400'}`}>
            {b.trang === 'xong' ? <CheckCircle2 size={11} /> : b.trang === 'tu_choi' ? <XCircle size={11} /> : <CircleDot size={11} />}
            {b.trang === 'xong' && b.nhanXong ? b.nhanXong : NHAN[b.trang]}
          </span>
        </div>
        <div className="text-xs font-bold text-slate-700 mt-0.5">{b.nguoi}</div>
        {b.luc && <div className="text-[10px] text-slate-500">{b.luc}</div>}
        {b.yk && <div className="text-[11px] text-slate-700 mt-1 italic">“{b.yk}”</div>}
      </div>
    ))}
  </div>
);

export const KhungDuyet2Buoc: React.FC<{
  /** Tiêu đề bước, ví dụ "Bước 2/3 · Trưởng BP dự án duyệt" */
  tieuDe: string;
  nguoiDuyet: string;
  duocDuyet: boolean;
  lyDoKhongDuoc: string;
  canKiemTra: React.ReactNode[];
  ketQua: string;
  /** Kết quả khi từ chối / trả lại, hiện dưới "Duyệt xong hệ thống sẽ" */
  ketQuaTuChoi: string;
  canhBao?: React.ReactNode;
  nhanDuyet: string;
  dangGhi: boolean;
  /** Đổi khi phiếu / bước đổi để xoá ô ý kiến */
  khoa: string;
  onDuyet: (yKien: string) => void;
  onTuChoi: (lyDo: string) => void;
  /** Trả lại bước trước để sửa (không bắt buộc) */
  onTraLai?: (lyDo: string) => void;
  nhanTraLai?: string;
}> = ({ tieuDe, nguoiDuyet, duocDuyet, lyDoKhongDuoc, canKiemTra, ketQua, ketQuaTuChoi, canhBao, nhanDuyet, dangGhi, khoa, onDuyet, onTuChoi, onTraLai, nhanTraLai }) => {
  const { showError } = useAlert();
  const [yKien, setYKien] = useState('');
  useEffect(() => { setYKien(''); }, [khoa]);
  const canLyDo = (f: (s: string) => void) => () => {
    const s = yKien.trim();
    if (!s) return showError('Ghi lý do vào ô ý kiến để người lập biết cần sửa gì.', 'Thiếu lý do');
    f(s);
  };
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-100 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-black text-amber-800 uppercase tracking-widest">{tieuDe}</div>
          <div className="text-[11px] text-amber-900 mt-0.5">Người duyệt: <b>{nguoiDuyet}</b></div>
        </div>
        {duocDuyet && <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700 bg-white border border-emerald-200 px-2 py-1 rounded-lg flex items-center gap-1"><ShieldCheck size={12} /> Bạn duyệt bước này</span>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-amber-900">
        <div>
          <div className="font-black uppercase tracking-widest text-[9px] text-amber-700 mb-1">Cần kiểm tra</div>
          <ul className="list-disc pl-4 space-y-0.5">{canKiemTra.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
        <div>
          <div className="font-black uppercase tracking-widest text-[9px] text-amber-700 mb-1">Duyệt xong hệ thống sẽ</div>
          <p>{ketQua}</p>
          <p className="mt-1">{ketQuaTuChoi}</p>
        </div>
      </div>
      {canhBao}
      {duocDuyet ? (
        <div className="space-y-2">
          <textarea value={yKien} onChange={e => setYKien(e.target.value)} rows={2}
            placeholder={`Ý kiến duyệt (không bắt buộc) · lý do ${onTraLai ? 'trả lại / ' : ''}từ chối (bắt buộc)`}
            className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => onDuyet(yKien.trim())} disabled={dangGhi}
              className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300">
              {dangGhi ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} {nhanDuyet}
            </button>
            {onTraLai && (
              <button onClick={canLyDo(onTraLai)} disabled={dangGhi}
                className="flex items-center gap-1.5 px-4 py-2 border border-amber-400 bg-white text-amber-800 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-amber-200 cursor-pointer disabled:opacity-50">
                <RotateCcw size={14} /> {nhanTraLai || 'Trả lại'}
              </button>
            )}
            <button onClick={canLyDo(onTuChoi)} disabled={dangGhi}
              className="flex items-center gap-1.5 px-4 py-2 border border-rose-300 bg-white text-rose-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer disabled:opacity-50">
              <XCircle size={14} /> Từ chối
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-amber-800 bg-white border border-amber-200 rounded-lg px-3 py-2">{lyDoKhongDuoc} Phiếu đang chờ người duyệt ở trên — họ được báo trong Công việc của tôi và chuông thông báo.</p>
      )}
    </div>
  );
};
