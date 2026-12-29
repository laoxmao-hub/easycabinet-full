/**
 * Cửa sổ nội dung một công việc (Công việc của tôi): bấm vào việc để xem đủ nội dung trước khi xử lý.
 *  - Việc hệ thống: tiêu đề, mô tả + nội dung chứng từ gốc (số phiếu, dự án, người lập, ngày, giá trị, các dòng).
 *  - Việc được giao: người giao / nhận, dự án, hạn, mức độ, trạng thái, mô tả đầy đủ.
 */
import { CalendarClock, CheckCircle2, ExternalLink, Send, X } from 'lucide-react';
import React from 'react';
import troLy from '../data/troLy.json';
import { useLanguage } from '../lib/LanguageContext';

const TT = (troLy as any).trangThai as Record<string, [string, string]>;

/** Trường chứng từ hiển thị theo thứ tự — lấy khoá đầu tiên có giá trị */
const TRUONG: Array<{ k: string[]; nhan: string; kieu?: 'tt' | 'ngay' | 'tien' | 'dai' }> = [
  { k: ['soPhieu', 'soPO', 'soDon', 'soHD', 'maKD', 'soGK'], nhan: 'Số chứng từ' },
  { k: ['projectCode'], nhan: 'Dự án' },
  { k: ['projectName', 'tenDuAn'], nhan: 'Tên dự án' },
  { k: ['supplierName', 'doiTacTen', 'nccTen', 'customerCode'], nhan: 'Đối tác' },
  { k: ['hoTen', 'nvTen', 'nguoiTen'], nhan: 'Nhân viên' },
  { k: ['gcnTrangThai', 'status', 'trangThai'], nhan: 'Trạng thái', kieu: 'tt' },
  { k: ['createdByName', 'taoBoi', 'trinhBoi'], nhan: 'Người lập' },
  { k: ['createdAt', 'taoLuc', 'trinhLuc'], nhan: 'Ngày lập', kieu: 'ngay' },
  { k: ['ngayCanGiao', 'hanCan'], nhan: 'Ngày cần giao', kieu: 'ngay' },
  { k: ['tuNgay'], nhan: 'Từ ngày', kieu: 'ngay' },
  { k: ['denNgay'], nhan: 'Đến ngày', kieu: 'ngay' },
  { k: ['hanThanhToan', 'ngayKeHoach', 'ngayHetHan', 'hetHan'], nhan: 'Hạn', kieu: 'ngay' },
  { k: ['tongTien', 'soTien', 'giaTri', 'giaTriHD'], nhan: 'Giá trị', kieu: 'tien' },
  { k: ['tamUng'], nhan: 'Tạm ứng', kieu: 'tien' },
  { k: ['yeuCau', 'noiDung', 'mucDich'], nhan: 'Nội dung', kieu: 'dai' },
  { k: ['noiDen'], nhan: 'Nơi đến' },
  { k: ['tenThietBi'], nhan: 'Thiết bị' },
  { k: ['lyDo'], nhan: 'Lý do', kieu: 'dai' },
  { k: ['ghiChu'], nhan: 'Ghi chú', kieu: 'dai' },
  { k: ['lyDoTuChoi', 'lyDoTraLai'], nhan: 'Lý do trả lại / từ chối', kieu: 'dai' },
];

/** Cột của bảng dòng chứng từ — lấy khoá đầu tiên có giá trị trong mỗi dòng */
const COT: Array<{ k: string[]; nhan: string; so?: boolean }> = [
  { k: ['materialCode', 'maBOQ', 'maDong', 'ma', 'code', 'wbsCode'], nhan: 'Mã' },
  { k: ['materialName', 'name', 'ten', 'congViec', 'tenVatTu', 'moTa'], nhan: 'Tên' },
  { k: ['unit', 'dvt'], nhan: 'ĐVT' },
  { k: ['quantity', 'nhuCau', 'soLuong', 'khoiLuong', 'phaiMua', 'qty'], nhan: 'Số lượng', so: true },
  { k: ['donGia', 'unitPrice'], nhan: 'Đơn giá', so: true },
];

const coGiaTri = (v: any) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
const lay = (d: any, ks: string[]) => { const k = ks.find(x => coGiaTri(d?.[x]) && typeof d[x] !== 'object' || (x.endsWith('At') || x.endsWith('Luc')) && d?.[x]); return k ? d[k] : undefined; };
const so = (n: any) => (Number(n) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });

function ngay(v: any): string {
  if (!v) return '';
  try {
    const d = typeof v?.toDate === 'function' ? v.toDate() : typeof v?.seconds === 'number' ? new Date(v.seconds * 1000) : v instanceof Date ? v : new Date(v);
    if (isNaN(d.getTime())) return String(v);
    const coGio = typeof v !== 'string' || v.length > 10;
    return d.toLocaleDateString('vi-VN') + (coGio ? ` ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : '');
  } catch { return String(v); }
}

/** Nội dung chứng từ gốc của một việc (đọc mềm — không phụ thuộc loại chứng từ) */
export function NoiDungChungTu({ d }: { d: any }) {
  const { lang } = useLanguage();
  if (!d || typeof d !== 'object') return null;
  const truong = TRUONG.map(t => {
    const v = lay(d, t.k);
    if (!coGiaTri(v) || (typeof v === 'object' && t.kieu !== 'ngay')) return null;
    const hien = t.kieu === 'tt' ? (TT[String(v)]?.[lang === 'en' ? 1 : 0] || String(v))
      : t.kieu === 'ngay' ? ngay(v) : t.kieu === 'tien' ? `${so(v)} đ` : String(v);
    return hien ? { ...t, hien } : null;
  }).filter(Boolean) as Array<(typeof TRUONG)[number] & { hien: string }>;
  const dongGoc: any[] = [d.items, d.dong, d.choLap, d.lines].find(a => Array.isArray(a) && a.length && typeof a[0] === 'object') || [];
  const cot = COT.filter(c => dongGoc.some(r => coGiaTri(lay(r, c.k))));
  const coTien = dongGoc.some(r => Number(r.thanhTien) || (Number(r.donGia) && Number(lay(r, COT[3].k))));
  return (
    <div className="flex flex-col gap-4" data-noi-dung-chung-tu>
      {truong.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3">
          {truong.map(t => (
            <div key={t.nhan} className={t.kieu === 'dai' ? 'col-span-2 lg:col-span-4' : ''}>
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{t.nhan}</div>
              <div className={`text-sm text-slate-800 ${t.kieu === 'dai' ? 'whitespace-pre-wrap' : 'font-bold'}`}>{t.hien}</div>
            </div>
          ))}
        </div>
      )}
      {dongGoc.length > 0 && cot.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <tr>
                <th className="px-3 py-2 w-10">#</th>
                {cot.map(c => <th key={c.nhan} className={`px-3 py-2 ${c.so ? 'text-right' : ''}`}>{c.nhan}</th>)}
                {coTien && <th className="px-3 py-2 text-right">Thành tiền</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dongGoc.slice(0, 300).map((r, i) => {
                const sl = Number(lay(r, COT[3].k)) || 0;
                return (
                  <tr key={i} className="text-xs text-slate-700">
                    <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                    {cot.map(c => {
                      const v = lay(r, c.k);
                      return <td key={c.nhan} className={`px-3 py-1.5 ${c.so ? 'text-right font-bold' : ''} ${c.nhan === 'Mã' ? 'font-mono text-[11px] text-indigo-700' : ''}`}>{coGiaTri(v) ? (c.so ? so(v) : String(v)) : '—'}</td>;
                    })}
                    {coTien && <td className="px-3 py-1.5 text-right font-bold">{so(Number(r.thanhTien) || (Number(r.donGia) || 0) * sl)}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {dongGoc.length > 300 && <div className="px-3 py-2 text-[11px] text-slate-500">{`… và ${dongGoc.length - 300} dòng nữa`}</div>}
        </div>
      )}
    </div>
  );
}

export interface NhanHien { text: string; cls: string }

/** Khung cửa sổ chung: tiêu đề, nhãn, thân, nút */
export function CuaSoViec({ tieuDe, nhan, onDong, children, nut }: {
  tieuDe: string; nhan: NhanHien[]; onDong: () => void; children: React.ReactNode; nut: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" data-chi-tiet-viec>
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onDong} />
      <div className="relative bg-white w-full max-h-[calc(100dvh-2rem)] rounded-lg border border-slate-200 shadow-2xl flex flex-col cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-black text-slate-800">{tieuDe}</h2>
            <div className="flex items-center gap-1.5 flex-wrap mt-1">
              {nhan.map(n => <span key={n.text} className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${n.cls}`}>{n.text}</span>)}
            </div>
          </div>
          <button onClick={onDong} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4">{children}</div>
        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2 flex-wrap">
          <button onClick={onDong} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer">Đóng</button>
          {nut}
        </div>
      </div>
    </div>
  );
}

/** Nút "Mở màn hình xử lý" / Duyệt / Từ chối của việc hệ thống */
export function NutViecHeThong({ duyet, tuChoi, onMo }: { duyet?: () => void; tuChoi?: () => void; onMo: () => void }) {
  return duyet ? (
    <>
      <button onClick={tuChoi} className="px-4 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">Từ chối</button>
      <button onClick={duyet} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer"><CheckCircle2 size={14} /> Duyệt</button>
    </>
  ) : (
    <button onClick={onMo} data-mo-xu-ly className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
      <Send size={14} /> Mở màn hình xử lý <ExternalLink size={12} />
    </button>
  );
}

/** Nội dung việc được giao */
export function NoiDungViecGiao({ v }: { v: { mota?: string; duAn?: string; hanChot?: string; nguoiGiaoTen?: string; nguoiNhanTen?: string; createdAt?: any } }) {
  const o = (nhan: string, gt?: string, icon?: React.ReactNode) => gt ? (
    <div>
      <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
      <div className="text-sm font-bold text-slate-800 flex items-center gap-1">{icon}{gt}</div>
    </div>
  ) : null;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3">
        {o('Người giao', v.nguoiGiaoTen)}
        {o('Người nhận', v.nguoiNhanTen)}
        {o('Dự án', v.duAn)}
        {o('Hạn chót', v.hanChot ? ngay(v.hanChot) : '', <CalendarClock size={13} className="text-slate-500" />)}
        {o('Ngày giao', ngay(v.createdAt))}
      </div>
      <div>
        <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Nội dung công việc</div>
        <div className="text-sm text-slate-800 whitespace-pre-wrap bg-slate-100 rounded-lg px-4 py-3 min-h-[80px]">{v.mota || 'Không có mô tả.'}</div>
      </div>
    </>
  );
}
