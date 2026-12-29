/**
 * Màn Quản lý tài chính trong menu app (mỗi tab một màn, dùng chung năm tài chính đã chọn):
 *  finance-receipts  → Thu theo hợp đồng      finance-payments → Chi theo hợp đồng (thay màn Công nợ cũ)
 *  finance-loans     → Khoản vay              cash-flow        → Dòng tiền (tháng + 48 tuần)
 *  financial-report  → Báo cáo tài chính (KQKD / thuế + khoản mục quản trị)
 * Thanh trên: chọn năm tài chính, mở khung tạo năm / nhập số dư đầu kỳ, xuất Excel đúng bố cục file 2027.
 */
import { CalendarPlus, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import ManDanhMuc from './ManDanhMuc';
import ManDongTien from './ManDongTien';
import ManHopDong from './ManHopDong';
import ManKhoanVay from './ManKhoanVay';
import NamTaiChinhTC, { daNhapSoDu } from './NamTaiChinhTC';
import { useDuLieuTC, useNamTC } from './duLieu';
import { xuatExcelTC } from './xuatExcelTC';
import { NUT_PHU, O_NHAP } from './ui';

export type ManTCApp = 'thu' | 'chi' | 'vay' | 'dong_tien' | 'bao_cao';
const KHOA_NAM = 'draco-tc-nam';

export default function ManTaiChinhApp({ man }: { man: ManTCApp }) {
  const du = useDuLieuTC();
  const dsNam = useNamTC(du.namTC, du.gd);
  const [nam, setNamTrong] = useState(() => {
    try { return Number(localStorage.getItem(KHOA_NAM)) || new Date().getFullYear(); } catch { return new Date().getFullYear(); }
  });
  const setNam = (n: number) => { setNamTrong(n); try { localStorage.setItem(KHOA_NAM, String(n)); } catch { /* bỏ qua */ } };
  const [moNam, setMoNam] = useState(false);
  // Năm đã lưu không còn trong danh sách (vd. dữ liệu khác) → về năm hiện tại
  useEffect(() => { if (!du.dangTai && dsNam.length && !dsNam.includes(nam)) setNam(new Date().getFullYear()); }, [du.dangTai, dsNam, nam]);

  return (
    <div className="space-y-4 pb-24 lg:pb-8 w-full" data-man-tai-chinh={man}>
      <div className="flex items-center gap-2 flex-wrap justify-end" data-thanh-tai-chinh>
        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Năm tài chính</label>
        <select value={nam} onChange={e => setNam(Number(e.target.value))} className={O_NHAP} data-nam-tc-module>
          {dsNam.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <button onClick={() => setMoNam(v => !v)} data-mo-nam-tc
          className={`${NUT_PHU} ${moNam ? 'border-indigo-600 text-indigo-700' : ''}`} title="Tạo năm tài chính mới, nhập tay số dư đầu kỳ">
          <CalendarPlus size={14} /> Năm tài chính{daNhapSoDu(du.namTC[String(nam)]) ? '' : ' · chưa nhập số dư'}
        </button>
        <button onClick={() => xuatExcelTC(du, nam)} className={`${NUT_PHU} text-emerald-700 border-emerald-600`} data-xuat-excel-tc
          title="Xuất 8 sheet đúng bố cục file DRACO - Finance Management">
          <FileSpreadsheet size={14} /> Xuất Excel
        </button>
      </div>
      {moNam && !du.dangTai && <NamTaiChinhTC du={du} nam={nam} dsNam={dsNam} setNam={setNam} dong={() => setMoNam(false)} />}
      {du.dangTai ? (
        <div className="flex items-center justify-center py-24 text-slate-500 gap-2"><Loader2 className="animate-spin" size={18} /> Đang tải…</div>
      ) : man === 'thu' ? <ManHopDong du={du} nam={nam} loai="khach" />
        : man === 'chi' ? <ManHopDong du={du} nam={nam} loai="ncc" />
        : man === 'vay' ? <ManKhoanVay du={du} />
        : man === 'dong_tien' ? <ManDongTien du={du} nam={nam} moNamTC={() => setMoNam(true)} />
        : <ManDanhMuc du={du} nam={nam} />}
    </div>
  );
}
