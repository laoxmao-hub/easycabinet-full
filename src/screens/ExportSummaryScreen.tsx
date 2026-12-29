/**
 * XUẤT EXCEL TỔNG HỢP — một màn dùng chung cho Quản lý chuỗi cung ứng và Quản lý tài chính.
 * Chọn kỳ, dự án và các sheet cần xuất; xem trước số dòng từng sheet rồi tải file .xlsx.
 */
import { CheckSquare, Download, FileSpreadsheet, Loader2, RefreshCw, Square } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { tienVN } from '../lib/financeCodes';
import { sapXepDuAnTheoNgayTao } from '../lib/duAnCu';
import {
  SHEET_XUAT, ghiFileExcel, taiDuLieuXuat, taoBaoCao, type DuLieuXuat, type PhanHeXuat,
} from '../lib/xuatTongHop';

const ExportSummaryScreen: React.FC<{ phanHe: PhanHeXuat }> = ({ phanHe }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const [duLieu, setDuLieu] = useState<DuLieuXuat | null>(null);
  const [dangTai, setDangTai] = useState(true);
  const [tuNgay, setTuNgay] = useState(() => `${new Date().getFullYear()}-01-01`);
  const [denNgay, setDenNgay] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectCode, setProjectCode] = useState('');
  const [chon, setChon] = useState<string[]>(() => SHEET_XUAT[phanHe].map(s => s.k));
  const [dangXuat, setDangXuat] = useState(false);

  const tai = async () => {
    setDangTai(true);
    try { setDuLieu(await taiDuLieuXuat(phanHe)); } finally { setDangTai(false); }
  };
  useEffect(() => { tai(); }, [phanHe]);

  const tc = { tuNgay, denNgay, projectCode };
  const sheets = useMemo(() => (duLieu ? taoBaoCao(phanHe, duLieu, tc) : []), [duLieu, tuNgay, denNgay, projectCode, phanHe]);
  const tongQuan = sheets.find(s => s.k === 'tong_quan');
  const duAn = useMemo(() => sapXepDuAnTheoNgayTao([...(duLieu?.projectConfigs || [])].filter(p => p.projectCode)), [duLieu]);

  const xuat = () => {
    if (!duLieu || !chon.length) return;
    setDangXuat(true);
    try {
      const ds = taoBaoCao(phanHe, duLieu, tc, chon);
      const ten = ghiFileExcel(phanHe, ds, tc, userProfile?.ten_that || user?.displayName || '');
      showSuccess(`Đã xuất ${ds.length} sheet · ${ten}`);
    } catch (e) {
      console.error('Lỗi xuất Excel:', e);
      showError('Không xuất được file Excel.');
    } finally {
      setDangXuat(false);
    }
  };

  const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const tenPhanHe = phanHe === 'cung_ung' ? 'Chuỗi Cung Ứng' : 'Tài Chính';
  const dsSheet = SHEET_XUAT[phanHe];

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="text-emerald-600" size={24} /> Xuất Excel Tổng Hợp {tenPhanHe}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {phanHe === 'cung_ung'
              ? 'Một file gồm đề nghị cung cấp, mua hàng, báo giá, PO, nhận hàng, thanh toán, hợp đồng, công nợ NCC và kho'
              : 'Một file gồm sổ thu chi, KQKD, kết quả dự án, lưu chuyển tài khoản, ngân sách, hợp đồng và công nợ'}
          </p>
        </div>
        <button onClick={xuat} disabled={dangTai || dangXuat || !chon.length}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300 shrink-0">
          {dangXuat ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Xuất Excel ({chon.length} sheet)
        </button>
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row gap-3 lg:items-center flex-wrap">
        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Kỳ</span>
        <input type="date" value={tuNgay} onChange={e => setTuNgay(e.target.value)} className={inputCls} />
        <span className="text-xs text-slate-400">đến</span>
        <input type="date" value={denNgay} onChange={e => setDenNgay(e.target.value)} className={inputCls} />
        <button onClick={() => { setTuNgay(''); setDenNgay(''); }} className="text-[11px] font-black text-indigo-700 cursor-pointer">Toàn bộ</button>
        <select value={projectCode} onChange={e => setProjectCode(e.target.value)} className={`${inputCls} lg:ml-auto lg:w-64`}>
          <option value="">Tất cả dự án</option>
          {duAn.map(p => <option key={p.projectCode} value={p.projectCode}>{p.projectCode} — {p.projectName}</option>)}
        </select>
        <button onClick={tai} title="Tải lại số liệu" className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer">
          <RefreshCw size={15} className={dangTai ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
            <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Các sheet trong file</span>
            <button onClick={() => setChon(chon.length === dsSheet.length ? [] : dsSheet.map(s => s.k))} className="text-[11px] font-black text-indigo-700 cursor-pointer">
              {chon.length === dsSheet.length ? 'Bỏ chọn hết' : 'Chọn hết'}
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {dsSheet.map(s => {
              const co = chon.includes(s.k);
              const soDong = sheets.find(x => x.k === s.k)?.dong.length ?? 0;
              return (
                <button key={s.k} onClick={() => setChon(c => co ? c.filter(x => x !== s.k) : [...c, s.k])}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-slate-100 cursor-pointer text-left">
                  {co ? <CheckSquare size={16} className="text-emerald-600 shrink-0" /> : <Square size={16} className="text-slate-300 shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-slate-800">{s.ten}</div>
                    <div className="text-[10px] text-slate-500">{s.moTa}</div>
                  </div>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg shrink-0 ${soDong ? 'bg-slate-100 text-slate-700' : 'bg-slate-100 text-slate-400'}`}>
                    {dangTai ? '…' : `${soDong} dòng`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase tracking-widest">
            Xem trước sheet Tổng quan
          </div>
          {dangTai ? (
            <div className="py-16 text-center text-slate-400"><Loader2 size={18} className="animate-spin inline mr-2" /> Đang tải số liệu…</div>
          ) : (
            <table className="w-full text-left text-xs">
              <tbody>
                {(tongQuan?.dong || []).map((r, i) => (
                  <tr key={i} className="border-b border-slate-200 last:border-0">
                    <td className="px-4 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest whitespace-nowrap">{r[0]}</td>
                    <td className="px-4 py-2 text-slate-700">{r[1]}</td>
                    <td className={`px-4 py-2 text-right font-black whitespace-nowrap ${typeof r[2] === 'number' && r[2] < 0 ? 'text-rose-700' : 'text-slate-800'}`}>
                      {typeof r[2] === 'number' ? tienVN(r[2]) : r[2]}
                    </td>
                    <td className="px-4 py-2 text-[11px] text-slate-500">{r[3]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="px-4 py-3 text-[10px] text-slate-400 border-t border-slate-200">
            Phiếu, đơn hàng, thu chi lọc theo kỳ. Hợp đồng, công nợ{phanHe === 'cung_ung' ? ', tồn kho' : ''} tính đến ngày xuất. Mỗi sheet có tiêu đề, bộ lọc cột và dòng cộng.
          </p>
        </div>
      </div>
    </div>
  );
};

export default ExportSummaryScreen;
