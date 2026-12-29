/**
 * Bảng kiểm soát ngân sách theo mục WBS: ngân sách (BOQ) – đang trình – đã duyệt / đặt – còn lại.
 * Công trường theo từng mục con WBS; Nhà máy gộp một dòng (BOM chưa gắn từng mục WBS).
 */
import { AlertTriangle, ChevronDown, ChevronRight, Factory, Loader2, Wallet } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { tienVN } from '../lib/projectCodes';
import { useNganSachWBS, type MucVuot, type PhieuCK, type TongNS } from '../lib/nganSachWBS';

const TEN_LOAI: Record<PhieuCK['loai'], string> = {
  dntp: 'Đề nghị thầu phụ / nhân công',
  vt_tu_mua: 'ĐNVT công trường tự mua',
  dnmh: 'Đề nghị mua hàng',
  dxt: 'Đơn xưởng đối tác',
};

function ThanhPhanTram({ ns, daDung }: { ns: number; daDung: number }) {
  const pt = ns > 0 ? Math.round((daDung / ns) * 100) : daDung > 0 ? 999 : 0;
  const mau = pt > 100 ? 'bg-rose-500' : pt >= 90 ? 'bg-amber-500' : 'bg-emerald-500';
  return (
    <div className="flex items-center gap-2 min-w-[110px]">
      <div className="flex-1 h-1.5 rounded-lg bg-slate-200 overflow-hidden">
        <div className={`h-full ${mau}`} style={{ width: `${Math.min(100, pt)}%` }} />
      </div>
      <span className={`text-[10px] font-black w-10 text-right ${pt > 100 ? 'text-rose-600' : 'text-slate-600'}`}>{pt > 998 ? '>999' : pt}%</span>
    </div>
  );
}

function DsPhieu({ phieu }: { phieu: PhieuCK[] }) {
  if (!phieu.length) return <div className="text-[11px] text-slate-400 italic">Chưa có phiếu đặt hàng nào.</div>;
  return (
    <div className="flex flex-col gap-1">
      {phieu.map((p, i) => (
        <div key={p.id + i} className="flex items-center gap-2 text-[11px]">
          <span className="font-black text-slate-700 w-52 shrink-0">{p.so}</span>
          <span className="text-slate-500 flex-1">{TEN_LOAI[p.loai]}</span>
          <span className={`px-1.5 py-0.5 rounded-lg text-[10px] font-black ${p.tt === 'duyet' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
            {p.tt === 'duyet' ? 'Đã duyệt' : 'Đang trình'}
          </span>
          <span className="font-bold text-slate-800 w-32 text-right">{tienVN(p.tien)}</span>
        </div>
      ))}
    </div>
  );
}

const O = ({ nhan, gt, mau = 'text-slate-800' }: { nhan: string; gt: number; mau?: string }) => (
  <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
    <div className={`text-lg font-black mt-1 ${mau}`}>{tienVN(gt)} đ</div>
  </div>
);

export default function BangNganSachWBS({ projectCode }: { projectCode: string }) {
  const { kq, dangTai } = useNganSachWBS(projectCode);
  const [mo, setMo] = useState<Set<string>>(new Set());
  const [chiVuot, setChiVuot] = useState(false);
  const bat = (k: string) => setMo(p => { const s = new Set(p); s.has(k) ? s.delete(k) : s.add(k); return s; });

  const dongCT = useMemo(() => (kq?.dong || []).filter(d => d.boPhan !== 'nha_may'), [kq]);
  const dongHien = chiVuot ? dongCT.filter(d => d.conLai < 0) : dongCT;
  const soVuot = dongCT.filter(d => d.conLai < 0).length + (kq && kq.nhaMay.conLai < 0 ? 1 : 0);

  if (dangTai) return <div className="flex items-center justify-center py-16 text-slate-400"><Loader2 className="animate-spin mr-2" size={18} /> Đang tải…</div>;
  if (!kq || !kq.dong.length) return <p className="text-xs text-slate-500 py-16 text-center">Chưa có BOQ cho dự án này — ngân sách lấy từ thành tiền các mục con WBS ở BOQ.</p>;

  const tongNS = kq.congTruong.nganSach + kq.nhaMay.nganSach;
  const tongDuyet = kq.congTruong.daDuyet + kq.nhaMay.daDuyet;
  const tongTrinh = kq.congTruong.dangTrinh + kq.nhaMay.dangTrinh;
  const dongTong = (ten: string, t: TongNS, k: string, icon: React.ReactNode, soMuc: number) => (
    <React.Fragment key={k}>
      <tr className={`border-b border-slate-200 ${t.conLai < 0 ? 'bg-rose-100' : 'bg-slate-100'}`} data-ns-tong={k}>
        <td className="px-3 py-2" colSpan={2}>
          <button onClick={() => bat(k)} className="flex items-center gap-1.5 text-[11px] font-black text-slate-800 cursor-pointer">
            {mo.has(k) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{icon}{ten}
          </button>
          <div className="text-[10px] text-slate-500 ml-5">{`${soMuc} mục Nhà máy · kiểm theo tổng vì BOM chưa gắn từng mục WBS`}</div>
        </td>
        <td colSpan={3} />
        <td className="px-3 py-2 text-right text-[11px] font-black text-slate-800">{tienVN(t.nganSach)}</td>
        <td className="px-3 py-2 text-right text-[11px] font-bold text-amber-700">{tienVN(t.dangTrinh)}</td>
        <td className="px-3 py-2 text-right text-[11px] font-bold text-emerald-700">{tienVN(t.daDuyet)}</td>
        <td className={`px-3 py-2 text-right text-[11px] font-black ${t.conLai < 0 ? 'text-rose-600' : 'text-slate-800'}`}>{tienVN(t.conLai)}</td>
        <td className="px-3 py-2"><ThanhPhanTram ns={t.nganSach} daDung={t.daDuyet + t.dangTrinh} /></td>
      </tr>
      {mo.has(k) && <tr className="border-b border-slate-200"><td colSpan={10} className="px-8 py-2 bg-white"><DsPhieu phieu={t.phieu} /></td></tr>}
    </React.Fragment>
  );

  return (
    <div className="flex flex-col gap-4" data-ngan-sach-wbs>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <O nhan="Ngân sách (BOQ)" gt={tongNS} mau="text-indigo-700" />
        <O nhan="Đang trình duyệt" gt={tongTrinh} mau="text-amber-700" />
        <O nhan="Đã duyệt / đặt" gt={tongDuyet} mau="text-emerald-700" />
        <O nhan="Còn lại" gt={tongNS - tongDuyet - tongTrinh} mau={tongNS - tongDuyet - tongTrinh < 0 ? 'text-rose-600' : 'text-slate-800'} />
        <div className={`p-4 rounded-lg border shadow-sm ${soVuot ? 'bg-rose-100 border-rose-200' : 'bg-white border-gray-100'}`}>
          <div className={`text-[10px] font-black uppercase tracking-widest ${soVuot ? 'text-rose-700' : 'text-slate-500'}`}>Mục vượt ngân sách</div>
          <div className={`text-lg font-black mt-1 ${soVuot ? 'text-rose-700' : 'text-slate-800'}`}>{soVuot}</div>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <p className="text-[11px] text-slate-500 flex-1 min-w-[260px]">
          Ngân sách mỗi mục con WBS = khối lượng × đơn giá nhập ở BOQ. Giá trị đặt hàng tính trước VAT, gồm đề nghị thầu phụ / nhân công, ĐNVT công trường tự mua và đề nghị mua hàng; phiếu bị từ chối không tính.
        </p>
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
          <input type="checkbox" checked={chiVuot} onChange={e => setChiVuot(e.target.checked)} /> Chỉ mục vượt ngân sách
        </label>
      </div>

      {kq.khongGan.length > 0 && (
        <div className="p-3 rounded-lg border border-amber-200 bg-amber-100 flex items-start gap-2">
          <AlertTriangle size={14} className="text-amber-700 shrink-0 mt-0.5" />
          <span className="text-xs text-amber-800">{`${kq.khongGan.length} phiếu không gắn được mục WBS hiện có (mã cũ hoặc mục đã xoá): ${[...new Set(kq.khongGan.map(p => p.so))].slice(0, 6).join(', ')}`}</span>
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1100px]">
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <th className="px-3 py-2.5 w-28">Mã WBS</th>
              <th className="px-3 py-2.5 min-w-[240px]">Tên công việc</th>
              <th className="px-3 py-2.5 w-16">ĐVT</th>
              <th className="px-3 py-2.5 w-20 text-right">Khối lượng</th>
              <th className="px-3 py-2.5 w-28 text-right">Đơn giá</th>
              <th className="px-3 py-2.5 w-32 text-right">Ngân sách</th>
              <th className="px-3 py-2.5 w-32 text-right">Đang trình</th>
              <th className="px-3 py-2.5 w-32 text-right">Đã duyệt / đặt</th>
              <th className="px-3 py-2.5 w-32 text-right">Còn lại</th>
              <th className="px-3 py-2.5 w-36">Đã dùng</th>
            </tr>
          </thead>
          <tbody>
            {dongHien.map(d => (
              <React.Fragment key={d.code}>
                <tr data-ns={d.code} className={`border-b border-slate-200 hover:bg-slate-100 ${d.conLai < 0 ? 'bg-rose-100' : ''}`}>
                  <td className="px-3 py-2">
                    <button onClick={() => bat(d.code)} disabled={!d.phieu.length} className="flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer disabled:cursor-default">
                      {d.phieu.length ? (mo.has(d.code) ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span className="w-[13px]" />}{d.code}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-700">{d.name}</td>
                  <td className="px-3 py-2 text-[11px] text-slate-500">{d.unit}</td>
                  <td className="px-3 py-2 text-right text-[11px] text-slate-700">{d.quantity.toLocaleString('vi-VN')}</td>
                  <td className="px-3 py-2 text-right text-[11px] text-slate-700">{tienVN(d.donGia)}</td>
                  <td className="px-3 py-2 text-right text-[11px] font-black text-slate-800">{tienVN(d.nganSach)}</td>
                  <td className="px-3 py-2 text-right text-[11px] font-bold text-amber-700">{d.dangTrinh ? tienVN(d.dangTrinh) : '—'}</td>
                  <td className="px-3 py-2 text-right text-[11px] font-bold text-emerald-700">{d.daDuyet ? tienVN(d.daDuyet) : '—'}</td>
                  <td className={`px-3 py-2 text-right text-[11px] font-black ${d.conLai < 0 ? 'text-rose-600' : 'text-slate-800'}`}>{tienVN(d.conLai)}</td>
                  <td className="px-3 py-2"><ThanhPhanTram ns={d.nganSach} daDung={d.daDuyet + d.dangTrinh} /></td>
                </tr>
                {mo.has(d.code) && <tr className="border-b border-slate-200"><td colSpan={10} className="px-8 py-2 bg-white"><DsPhieu phieu={d.phieu} /></td></tr>}
              </React.Fragment>
            ))}
            {!dongHien.length && <tr><td colSpan={10} className="px-3 py-6 text-center text-[11px] text-slate-400">Không có mục Công trường nào vượt ngân sách.</td></tr>}
            {(kq.nhaMay.nganSach > 0 || kq.nhaMay.phieu.length > 0) && (!chiVuot || kq.nhaMay.conLai < 0)
              && dongTong('Nhà máy (gộp)', kq.nhaMay, '__nha_may', <Factory size={13} className="text-slate-500" />, kq.dong.filter(d => d.boPhan === 'nha_may').length)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Cảnh báo vượt ngân sách trong phiếu (khi lập, khi duyệt) */
export function CanhBaoVuotNS({ vuot, lyDo, onLyDo, className = '' }: { vuot: MucVuot[]; lyDo?: string; onLyDo?: (v: string) => void; className?: string }) {
  if (!vuot.length) return null;
  return (
    <div className={`p-3 rounded-lg border border-rose-200 bg-rose-100 flex flex-col gap-1.5 ${className}`} data-vuot-ngan-sach>
      <div className="flex items-center gap-1.5 text-xs font-black text-rose-700"><Wallet size={14} /> Vượt ngân sách BOQ</div>
      {vuot.map(v => (
        <div key={v.code} className="text-[11px] text-rose-800">
          <b>{v.code === 'NHA_MAY' ? 'Nhà máy (tổng)' : `${v.code} ${v.name}`}</b>
          {`: ngân sách ${tienVN(v.nganSach)} · đã đặt / đang trình ${tienVN(v.daCam)} · phiếu này ${tienVN(v.phieuNay)} → vượt ${tienVN(v.vuot)} đ`}
        </div>
      ))}
      {onLyDo && (
        <textarea value={lyDo || ''} onChange={e => onLyDo(e.target.value)} rows={2} data-ly-do-vuot
          placeholder="Lý do vượt ngân sách (bắt buộc)…"
          className="mt-1 w-full px-2 py-1.5 border border-rose-300 rounded-lg text-xs outline-none focus:border-rose-500 bg-white" />
      )}
      {!onLyDo && lyDo && <div className="text-[11px] text-rose-800"><b>Lý do vượt:</b> {lyDo}</div>}
    </div>
  );
}
