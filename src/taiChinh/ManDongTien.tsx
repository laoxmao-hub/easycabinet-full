/**
 * DÒNG TIỀN — 2 tab theo file 2027:
 *  - Thực tế theo tháng  (sheet "Kết quả kinh doanh")
 *  - Kế hoạch theo tuần  (sheet "Dòng tiền tuần"), W1–W4 mỗi tháng; bấm ô tuần tới của dòng lá để gõ dự trù
 */
import { doc, setDoc } from 'firebase/firestore';
import { ChevronDown, ChevronRight, TrendingUp } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../lib/firebase';
import { timKhoanMuc } from '../lib/financeCodes';
import { CAY_CHI, CAY_THU, type NutQT } from './khoanMucQT';
import { bangThang, bangTuan, laTienThat, soDuDauNam, keHoachTheoLoai, tien, type BangDongTien, type useDuLieuTC } from './duLieu';
import { homNayISO, tuanHienTai } from './tuan';
import { OExcel, So, TieuDe, TheSo } from './ui';

type DuLieu = ReturnType<typeof useDuLieuTC>;
const THANG = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];

export default function ManDongTien({ du, nam, moNamTC }: { du: DuLieu; nam: number; moNamTC?: () => void }) {
  const [tab, setTab] = useState<'thang' | 'tuan'>('tuan');
  const [dong, setDong] = useState<Set<string>>(new Set());
  const [hienMa, setHienMa] = useState(false);
  const { soDu: dauKy, tamTinh } = useMemo(() => soDuDauNam(du.gd, du.namTC, nam), [du.gd, du.namTC, nam]);
  const khach = useMemo(() => keHoachTheoLoai(du.hd, du.gd, 'khach'), [du.hd, du.gd]);
  const ncc = useMemo(() => keHoachTheoLoai(du.hd, du.gd, 'ncc', du.po), [du.hd, du.gd, du.po]);
  const thang = useMemo(() => bangThang(du.gd, nam, dauKy), [du.gd, nam, dauKy]);
  const tuan = useMemo(() => bangTuan(du.gd, nam, dauKy, khach, ncc, du.duTruKM, du.vay, du.duTruLuc), [du.gd, nam, dauKy, khach, ncc, du.duTruKM, du.vay, du.duTruLuc]);
  /** Theo mã DT/CP (chỉ bảng tháng): mã → giá trị 12 tháng */
  const theoMa = useMemo(() => {
    const m = new Map<string, number[]>();
    du.gd.forEach(g => {
      if (!laTienThat(g) || !(g.ngay || '').startsWith(`${nam}-`)) return;
      if (!m.has(g.khoanMuc)) m.set(g.khoanMuc, Array(12).fill(0));
      m.get(g.khoanMuc)![Number(g.ngay.slice(5, 7)) - 1] += Number(g.soTien) || 0;
    });
    return m;
  }, [du.gd, nam]);

  const bang: BangDongTien = tab === 'thang' ? thang : tuan;
  const tuanNay = tuanHienTai();
  const laTuan = tab === 'tuan';

  /** Bản mới nhất (gồm lần ghi chưa kịp về): Tab gõ liền nhiều ô không đè nhau */
  const dtRef = useRef(du.duTruKM);
  const lucRef = useRef(du.duTruLuc);
  useEffect(() => { dtRef.current = du.duTruKM; lucRef.current = du.duTruLuc; }, [du.duTruKM, du.duTruLuc]);
  const luuDuTru = async (dongId: string, khoaTuan: string, v: number) => {
    const cu = dtRef.current[String(nam)]?.[dongId]?.[khoaTuan] || 0;
    if (cu === v) return;
    const tatCa = JSON.parse(JSON.stringify(dtRef.current || {}));
    tatCa[nam] = tatCa[nam] || {};
    tatCa[nam][dongId] = tatCa[nam][dongId] || {};
    if (v) tatCa[nam][dongId][khoaTuan] = v; else delete tatCa[nam][dongId][khoaTuan];
    // Ngày gõ ô: giao dịch trước ngày này không trừ ô (mốc như macro)
    const luc = JSON.parse(JSON.stringify(lucRef.current || {}));
    luc[nam] = luc[nam] || {}; luc[nam][dongId] = luc[nam][dongId] || {};
    if (v) luc[nam][dongId][khoaTuan] = homNayISO(); else delete luc[nam][dongId][khoaTuan];
    dtRef.current = tatCa; lucRef.current = luc;
    await setDoc(doc(db, 'configs', 'duTruDongTien'), { nam: tatCa, luc }, { merge: true });
  };

  const doiMo = (id: string) => setDong(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const cot = bang.cot;
  /** Cột số hiển thị: bảng tuần bỏ cột 0 (đã hiện ở cột "Hiện tại") */
  const chiSo = cot.map((_, i) => i).slice(laTuan ? 1 : 0);
  const cotTong = (vals: number[]) => (laTuan ? vals[0] : vals.reduce((a, b) => a + b, 0));

  let demHang = 0;
  const oTuan = (n: NutQT, i: number, r: number) => {
    const v = bang.gt[i].get(n.id) || 0;
    const khoa = `${n.id}|${i}`;
    const coDuTru = bang.duTru.has(khoa), qh = bang.quaHan.has(khoa);
    const choSua = laTuan && i > 0 && !!n.ma && cot[i] >= tuanNay;
    const tay = laTuan ? du.duTruKM[String(nam)]?.[n.id]?.[cot[i]] || 0 : 0;
    const thay = laTuan ? bang.thay?.get(khoa) : undefined;
    const coTT = laTuan && !!n.ma && (bang.thucTe?.[i]?.get(n.id) || 0) > 0;
    return (
      <OExcel key={i} luoi={`dt-${tab}`} r={r} c={i} choSua={choSua} khoa={choSua && coTT} giaTri={tay} onLuu={x => luuDuTru(n.id, cot[i], x)}
        title={coTT && choSua ? `Đã ghi nhận theo giao dịch thực tế ở sổ thu chi${thay ? ` (${thay})` : ''} — không sửa được`
          : [thay ? `Thực tế ${thay}` : '', choSua ? `Ô nhập dự trù${tay ? ` (đang gõ ${tien(tay)})` : ''}` : ''].filter(Boolean).join(' · ') || undefined}
        className={`text-right whitespace-nowrap ${laTuan && cot[i] === tuanNay && !choSua ? 'bg-indigo-100' : ''}`}>
        <span className={coDuTru ? (qh ? 'text-rose-600 italic' : 'text-amber-700 italic') : thay ? 'text-emerald-700 font-bold' : ''}><So v={v} dam={!n.ma} mau={thay && !coDuTru ? 'text-emerald-700' : undefined} /></span>
      </OExcel>
    );
  };

  const dongNut = (n: NutQT): React.ReactNode[] => {
    const r = demHang++;
    const dongCon = !!n.con && dong.has(n.id);
    const hang = (
      <tr key={n.id} className={`border-b border-slate-200 ${n.cap === 0 ? 'bg-slate-100' : 'bg-white'}`} data-dong-dt={n.id}>
        <td className="px-2 py-1 text-[11px] text-slate-500 whitespace-nowrap sticky left-0 bg-inherit z-10 w-16">{/^T\d/.test(n.id) ? '' : n.id}</td>
        <td className="px-2 py-1 text-xs whitespace-nowrap sticky left-16 bg-inherit z-10 min-w-[260px] max-w-[320px]" style={{ paddingLeft: 8 + n.cap * 14 }}>
          <button onClick={() => n.con && doiMo(n.id)} className={`inline-flex items-center gap-1 text-left ${n.con ? 'font-black text-slate-800 cursor-pointer' : 'text-slate-700'}`}>
            {n.con ? (dongCon ? <ChevronRight size={12} /> : <ChevronDown size={12} />) : null}{n.ten}
          </button>
        </td>
        <td className="px-2 py-1 text-right text-xs font-bold"><So v={cotTong(bang.gt.map(m => m.get(n.id) || 0))} dam /></td>
        {chiSo.map(i => oTuan(n, i, r))}
      </tr>
    );
    const kq: React.ReactNode[] = [hang];
    if (n.con && !dongCon) n.con.forEach(c => kq.push(...dongNut(c)));
    if (!n.con && hienMa && !laTuan) n.ma!.filter(m => theoMa.has(m)).forEach(m => {
      const v = theoMa.get(m)!;
      kq.push(
        <tr key={`${n.id}-${m}`} className="border-b border-slate-200 text-slate-500" data-ma-dt={m}>
          <td className="px-2 py-0.5 sticky left-0 bg-white z-10" />
          <td className="px-2 py-0.5 text-[11px] sticky left-16 bg-white z-10" style={{ paddingLeft: 22 + n.cap * 14 }}>
            <span className="font-mono text-indigo-700">{m}</span> {timKhoanMuc(m)?.name}
          </td>
          <td className="px-2 py-0.5 text-right text-[11px]"><So v={v.reduce((a, b) => a + b, 0)} /></td>
          {v.map((x, i) => <td key={i} className="px-2 py-0.5 text-right text-[11px]"><So v={x} /></td>)}
        </tr>,
      );
    });
    return kq;
  };

  const dongTong = (ten: string, vals: number[], mau: string, tong?: number, data?: string) => (
    <tr className={`border-b border-slate-200 ${mau}`} data-dong-tong={data}>
      <td className="px-2 py-1.5 sticky left-0 bg-inherit z-10" />
      <td className="px-2 py-1.5 text-[11px] font-black uppercase tracking-wide sticky left-16 bg-inherit z-10">{ten}</td>
      <td className="px-2 py-1.5 text-right text-xs font-black">{tong !== undefined ? <So v={tong} dam /> : <So v={cotTong(vals)} dam />}</td>
      {chiSo.map(i => <td key={i} className={`px-2 py-1.5 text-right text-xs font-black whitespace-nowrap ${laTuan && cot[i] === tuanNay ? 'bg-indigo-100' : ''}`}><So v={vals[i]} dam /></td>)}
    </tr>
  );

  const tongNam = { thu: cotTong(bang.tongThu), chi: cotTong(bang.tongChi) };
  const cuoiNam = laTuan ? bang.cuoi[bang.cuoi.length - 1] : bang.cuoi[11];

  return (
    <div className="space-y-4">
      <TieuDe icon={<TrendingUp className="text-indigo-600" size={22} />} ten={`Dòng tiền năm ${nam}`}
        mota={laTuan ? 'Kế hoạch theo tuần W1 (1–7) · W2 (8–14) · W3 (15–21) · W4 (22–cuối tháng). Ô vàng gõ dự trù (Enter xuống dòng, Tab sang tuần sau). Tuần có giao dịch đúng mã của dòng thì thực tế tự thay dự trù; giao dịch ở tuần khác thì trừ ô dự trù sớm nhất — như macro file Excel.'
          : 'Thực tế theo tháng từ sổ thu chi, theo cây khoản mục của file 2027'}
        phai={
          <>
            <div className="flex rounded-lg border border-slate-200 overflow-hidden" data-tab-dong-tien>
              {([['tuan', 'Kế hoạch theo tuần'], ['thang', 'Thực tế theo tháng']] as const).map(([k, t]) => (
                <button key={k} onClick={() => setTab(k)} data-tab-dt={k}
                  className={`px-3 py-2 text-[11px] font-black uppercase cursor-pointer ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'}`}>{t}</button>
              ))}
            </div>
            {!laTuan && (
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
                <input type="checkbox" checked={hienMa} onChange={e => setHienMa(e.target.checked)} data-hien-ma /> Hiện mã DT/CP
              </label>
            )}
          </>
        } />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button onClick={moNamTC} className="text-left cursor-pointer" data-the-so-du title="Bấm để nhập tay số dư đầu kỳ">
          <TheSo nhan="Số dư đầu kỳ · bấm để nhập" so={dauKy} mau={tamTinh ? 'text-amber-700' : undefined}
            phu={tamTinh ? `Tạm tính = cuối năm ${nam - 1} (chưa nhập số dư đầu kỳ ${nam})` : `Nhập tay ở năm tài chính ${nam}`} />
        </button>
        <TheSo nhan={laTuan ? 'Thu (thực tế tới nay)' : 'Tổng thu'} so={tongNam.thu} mau="text-emerald-700" />
        <TheSo nhan={laTuan ? 'Chi (thực tế tới nay)' : 'Tổng chi'} so={tongNam.chi} mau="text-rose-600" />
        <TheSo nhan={laTuan ? 'Số dư dự kiến cuối năm' : 'Số dư cuối năm'} so={cuoiNam} mau={cuoiNam < 0 ? 'text-rose-600' : 'text-indigo-700'} />
      </div>

      <div className="bg-white overflow-auto max-h-[calc(100vh-260px)]">
        <table className="bang-excel text-left" data-bang-dong-tien={tab}>
          <thead className="sticky top-0 z-20 bg-white">
            {laTuan && (
              <tr className="text-[10px] font-black text-slate-500 uppercase">
                <th className="sticky left-0 bg-white z-30" /><th className="sticky left-16 bg-white z-30" /><th />
                {tuan.tuan.filter(t => t.w === 1).map(t => (
                  <th key={t.khoa} colSpan={4} className="px-2 py-1 text-center border-l border-slate-200">{THANG[t.thang - 1]}/{t.nam}</th>
                ))}
              </tr>
            )}
            <tr className="text-[10px] font-black text-slate-500 uppercase border-b border-slate-200">
              <th className="px-2 py-2 sticky left-0 bg-white z-30 w-16">STT</th>
              <th className="px-2 py-2 sticky left-16 bg-white z-30">Khoản mục</th>
              <th className="px-2 py-2 text-right whitespace-nowrap" title={laTuan ? 'Thực tế từ 01/01 tới hôm nay' : undefined}>{laTuan ? 'Hiện tại' : 'Tổng cộng'}</th>
              {laTuan ? (
                <>
                  {tuan.tuan.map(t => (
                    <th key={t.khoa} className={`px-2 py-1 text-right whitespace-nowrap ${t.w === 1 ? 'border-l border-slate-200' : ''} ${t.khoa === tuanNay ? 'bg-indigo-100 text-indigo-700' : ''}`}>
                      {t.nhan}<div className="text-[9px] font-bold normal-case text-slate-400">{Number(t.tu.slice(8))}–{Number(t.den.slice(8))}</div>
                    </th>
                  ))}
                </>
              ) : THANG.map(t => <th key={t} className="px-2 py-2 text-right whitespace-nowrap">{t}</th>)}
            </tr>
          </thead>
          <tbody>
            {dongTong(laTuan ? 'Số dư đầu tuần' : 'Số dư đầu tháng', bang.dau, 'bg-indigo-100 text-indigo-800', bang.dau[0], 'dau')}
            <tr><td className="sticky left-0 bg-white z-10" /><td className="px-2 py-1 text-[10px] font-black text-emerald-700 uppercase tracking-widest sticky left-16 bg-white z-10">Thu tiền</td><td colSpan={1 + chiSo.length} /></tr>
            {CAY_THU.flatMap(dongNut)}
            {dongTong('Tổng thu', bang.tongThu, 'bg-emerald-100 text-emerald-800', undefined, 'thu')}
            <tr><td className="sticky left-0 bg-white z-10" /><td className="px-2 py-1 text-[10px] font-black text-rose-700 uppercase tracking-widest sticky left-16 bg-white z-10">Chi tiền</td><td colSpan={1 + chiSo.length} /></tr>
            {CAY_CHI.flatMap(dongNut)}
            {dongTong('Tổng chi', bang.tongChi, 'bg-rose-100 text-rose-800', undefined, 'chi')}
            {dongTong('Dòng tiền ròng', bang.rong, 'bg-slate-100 text-slate-800', undefined, 'rong')}
            {dongTong(laTuan ? 'Số dư cuối tuần' : 'Số dư cuối tháng', bang.cuoi, 'bg-indigo-100 text-indigo-800', laTuan ? bang.cuoi[0] : cuoiNam, 'cuoi')}
          </tbody>
        </table>
      </div>
      {laTuan && (
        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
          <span><span className="px-1.5 rounded-lg" style={{ background: '#fef9c3' }}>ô vàng</span> ô nhập dự trù khoản mục</span>
          <span><span className="text-amber-700 italic font-bold">1.234</span> dự trù (hợp đồng, khoản vay, gõ tay)</span>
          <span><span className="text-rose-600 italic font-bold">1.234</span> dự trù quá hạn dồn vào tuần này</span>
          <span><span className="text-emerald-700 font-bold">1.234</span> thực tế đã thay dự trù (rê chuột để xem)</span>
          <span><span className="px-1.5 rounded-lg" style={{ background: '#d1fae5' }}>ô xanh nhạt</span> đã có giao dịch thực tế ở sổ thu chi — khoá, không gõ đè</span>
          <span><span className="bg-indigo-100 px-1 rounded">cột tô</span> tuần hiện tại</span>
          <span>Cột "Hiện tại" = thu chi đã ghi từ 01/01 tới hôm nay, số dư cuối là số dư tiền hiện tại</span>
        </div>
      )}
    </div>
  );
}
