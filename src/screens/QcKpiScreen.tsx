/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Check, CheckCircle2, Download, Gauge, Minus, Settings2, X, XCircle } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import {
  CAI_DAT_MAC_DINH, KHAU, diemKPI, gomLuotKiem, luiThang, tenThang, tinhChiTieu, useCaiDatKpiQC, xepLoai,
  type CaiDatKpiQC, type ChiTieu, type LuotKiem, type MaKhau, type NhatKyKiemDinh,
} from '../lib/kpiQC';
import { useQuyen } from '../lib/phanQuyen';
import type { ProjectEntry } from '../types';

/**
 * KPI CHẤT LƯỢNG — tỷ lệ lỗi QC theo từng khâu sản xuất.
 * Cách tính và nguồn số liệu: xem src/lib/kpiQC.ts.
 */

const THANG_NAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
const pt = (n: number | null | undefined, so = 1) => (n === null || n === undefined ? '—' : `${n.toFixed(so).replace('.', ',')}%`);

/** Trạng thái so với mục tiêu: dùng màu trạng thái kèm biểu tượng, không để màu tự nói */
const trangThai = (tyLe: number, soKiem: number, mucTieu: number, toiDa: number) => {
  if (!soKiem) return { nhan: 'Chưa kiểm', cls: 'text-slate-400', Icon: Minus };
  if (tyLe <= mucTieu) return { nhan: 'Đạt mục tiêu', cls: 'text-emerald-700', Icon: CheckCircle2 };
  if (tyLe < toiDa) return { nhan: 'Vượt mục tiêu', cls: 'text-amber-700', Icon: AlertTriangle };
  return { nhan: 'Vượt ngưỡng', cls: 'text-rose-700', Icon: XCircle };
};

const MAU_XEP_LOAI: Record<string, string> = {
  A: 'bg-emerald-100 text-emerald-800', B: 'bg-sky-100 text-sky-800', C: 'bg-amber-100 text-amber-800', D: 'bg-rose-100 text-rose-800',
};

const QcKpiScreen: React.FC<{ projectEntries: ProjectEntry[] }> = ({ projectEntries }) => {
  const { roles } = useAuth();
  const quyen = useQuyen();
  const cd = useCaiDatKpiQC();
  const [thang, setThang] = useState(THANG_NAY);
  const [duAn, setDuAn] = useState('');
  const [nhatKy, setNhatKy] = useState<NhatKyKiemDinh[]>([]);
  const [khauPareto, setKhauPareto] = useState<MaKhau>('paint');
  const [moCaiDat, setMoCaiDat] = useState(false);
  const suaDuoc = quyen.toanBo || quyen.vaiTro.some(v => ['qc_manager', 'production_director'].includes(v)) || (!quyen.heMoi && roles.includes('admin'));

  // Nạp nhật ký từ 6 tháng trước kỳ đang xem
  const tuNgay = `${luiThang(thang, 5)}-01`;
  useEffect(() => onSnapshot(query(collection(db, 'qcEvents'), where('ngay', '>=', tuNgay)),
    s => setNhatKy(s.docs.map(d => d.data() as NhatKyKiemDinh)),
    err => console.error('Lỗi tải nhật ký kiểm định:', err)), [tuNgay]);

  const { ds: tatCa, loiTon } = useMemo(() => gomLuotKiem(nhatKy, projectEntries), [nhatKy, projectEntries]);
  const dsDuAn = useMemo(() => Array.from(new Set(tatCa.map(x => x.projectCode).filter(Boolean))).sort(), [tatCa]);
  const ds = useMemo(() => tatCa.filter(x => !duAn || x.projectCode === duAn), [tatCa, duAn]);
  const trongThang = (t: string) => ds.filter(x => x.ngay.startsWith(t));
  const kyNay = trongThang(thang);
  const kyTruoc = trongThang(luiThang(thang, 1));

  const theoKhau = KHAU.map(k => {
    const c = tinhChiTieu(kyNay.filter(x => x.stage === k.ma));
    const t = tinhChiTieu(kyTruoc.filter(x => x.stage === k.ma));
    const diem = c.soKiem ? diemKPI(c.tyLe, cd.khau[k.ma]) : null;
    const ton = loiTon[k.ma].filter(x => !duAn || x.projectCode === duAn).length;
    return { k, c, t, diem, xl: diem === null ? null : xepLoai(diem, cd), ton };
  });
  const coKiem = theoKhau.filter(x => x.c.soKiem > 0);
  const tongKiem = coKiem.reduce((t, x) => t + x.c.soKiem, 0);
  const diemTong = tongKiem ? Math.round(coKiem.reduce((t, x) => t + (x.diem || 0) * x.c.soKiem, 0) / tongKiem) : null;
  const chung = tinhChiTieu(kyNay);
  const tongTon = theoKhau.reduce((t, x) => t + x.ton, 0);
  const nguonNK = kyNay.filter(x => x.nguon === 'nhat_ky').reduce((t, x) => t + x.soKiem, 0);

  const xuHuong = Array.from({ length: 6 }, (_, i) => luiThang(thang, 5 - i));

  // Mở sẵn khâu điểm thấp nhất để thấy ngay lỗi cần xử lý trước
  const khauYeuNhat = [...theoKhau].filter(x => x.diem !== null).sort((a, b) => (a.diem! - b.diem!) || (b.c.tyLe - a.c.tyLe))[0]?.k.ma;
  useEffect(() => { if (khauYeuNhat) setKhauPareto(khauYeuNhat); }, [thang, duAn, khauYeuNhat]);

  const pareto = useMemo(() => {
    const dem = new Map<string, number>();
    kyNay.filter(x => x.stage === khauPareto).forEach(x => x.loiTieuChi.forEach(t => dem.set(t, (dem.get(t) || 0) + Math.max(1, x.soLoi))));
    const tong = [...dem.values()].reduce((a, b) => a + b, 0);
    return { ds: [...dem.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8), tong };
  }, [kyNay, khauPareto]);

  const theoDuAn = useMemo(() => Array.from(new Set(kyNay.map(x => x.projectCode))).sort().map(ma => ({
    ma, khau: KHAU.map(k => tinhChiTieu(kyNay.filter(x => x.projectCode === ma && x.stage === k.ma))),
    tong: tinhChiTieu(kyNay.filter(x => x.projectCode === ma)),
  })), [kyNay]);

  const theoNguoi = useMemo(() => {
    const m = new Map<string, LuotKiem[]>();
    kyNay.forEach(x => { const n = x.nguoiKiem || '—'; m.set(n, [...(m.get(n) || []), x]); });
    return [...m.entries()].map(([ten, l]) => ({ ten, c: tinhChiTieu(l) })).sort((a, b) => b.c.soKiem - a.c.soKiem);
  }, [kyNay]);

  const xuatExcel = () => {
    const wb = XLSX.utils.book_new();
    const s1 = [[`KPI CHẤT LƯỢNG THÁNG ${tenThang(thang)}${duAn ? ` · DỰ ÁN ${duAn}` : ''}`], [`Điểm KPI chung: ${diemTong ?? '—'}${diemTong !== null ? ` · xếp loại ${xepLoai(diemTong, cd)}` : ''}`], [],
      ['Khâu', 'Tổ phụ trách', 'Người phụ trách', 'Lượt kiểm', 'Lỗi', 'Tỷ lệ lỗi (%)', 'Mục tiêu (%)', 'Ngưỡng 0 điểm (%)', 'Đạt lần đầu (%)', 'Lỗi tồn', 'Điểm', 'Xếp loại', 'Tỷ lệ lỗi tháng trước (%)'],
      ...theoKhau.map(x => [x.k.ten, cd.khau[x.k.ma].toPhuTrach, cd.khau[x.k.ma].nguoiPhuTrach, x.c.soKiem, x.c.soLoi, +x.c.tyLe.toFixed(2),
        cd.khau[x.k.ma].mucTieu, cd.khau[x.k.ma].toiDa, x.c.fpy === null ? '' : +x.c.fpy.toFixed(2), x.ton, x.diem ?? '', x.xl ?? '', x.t.soKiem ? +x.t.tyLe.toFixed(2) : ''])];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s1), 'KPI theo khau');
    const s2 = [['Dự án', ...KHAU.flatMap(k => [`${k.ten} - kiểm`, `${k.ten} - lỗi`, `${k.ten} - %`]), 'Tổng kiểm', 'Tổng lỗi', 'Tỷ lệ chung (%)'],
      ...theoDuAn.map(d => [d.ma, ...d.khau.flatMap(c => [c.soKiem, c.soLoi, c.soKiem ? +c.tyLe.toFixed(2) : '']), d.tong.soKiem, d.tong.soLoi, +d.tong.tyLe.toFixed(2)])];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s2), 'Theo du an');
    const s3: any[][] = [['Khâu', 'Tiêu chí lỗi', 'Số lỗi']];
    KHAU.forEach(k => {
      const dem = new Map<string, number>();
      kyNay.filter(x => x.stage === k.ma).forEach(x => x.loiTieuChi.forEach(t => dem.set(t, (dem.get(t) || 0) + Math.max(1, x.soLoi))));
      [...dem.entries()].sort((a, b) => b[1] - a[1]).forEach(([t, n]) => s3.push([k.ten, t, n]));
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s3), 'Loi theo tieu chi');
    const s4 = [['Người kiểm', 'Lượt kiểm', 'Lỗi phát hiện', 'Tỷ lệ phát hiện lỗi (%)'], ...theoNguoi.map(n => [n.ten, n.c.soKiem, n.c.soLoi, +n.c.tyLe.toFixed(2)])];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s4), 'Theo nguoi kiem');
    XLSX.writeFile(wb, `KPI-chat-luong-${thang}${duAn ? `-${duAn}` : ''}.xlsx`);
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2"><Gauge className="text-indigo-600" size={24} /> KPI Chất Lượng</h1>
          <p className="text-xs text-slate-500 mt-1">Tỷ lệ lỗi QC theo từng khâu sản xuất · so với mục tiêu, chấm điểm và xếp loại theo tháng</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input type="month" value={thang} onChange={e => e.target.value && setThang(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-bold text-slate-700" />
          <select value={duAn} onChange={e => setDuAn(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-700 bg-white">
            <option value="">Tất cả dự án</option>
            {dsDuAn.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <button onClick={xuatExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-[11px] font-black uppercase tracking-widest text-emerald-700 hover:bg-emerald-100 cursor-pointer"><Download size={14} /> Xuất Excel</button>
          {suaDuoc && <button onClick={() => setMoCaiDat(true)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer"><Settings2 size={14} /> Mục tiêu</button>}
        </div>
      </div>

      {/* Tổng quan kỳ */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="col-span-2 bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex items-center gap-4">
          <div>
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Điểm KPI chung tháng {tenThang(thang)}</div>
            <div className="text-4xl font-black text-slate-900 mt-1">{diemTong ?? '—'}</div>
          </div>
          {diemTong !== null && (
            <span className={`ml-auto text-2xl font-black px-4 py-2 rounded-lg ${MAU_XEP_LOAI[xepLoai(diemTong, cd)]}`}>{xepLoai(diemTong, cd)}</span>
          )}
        </div>
        {[['Lượt kiểm', String(chung.soKiem)], ['Lỗi phát hiện', String(chung.soLoi)], ['Tỷ lệ lỗi chung', pt(chung.soKiem ? chung.tyLe : null)], ['Đạt lần đầu', pt(chung.fpy)]].map(([n, v]) => (
          <div key={n} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div>
            <div className="text-2xl font-black text-slate-800 mt-1">{v}</div>
          </div>
        ))}
      </div>

      {/* Bảng KPI theo khâu */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Bảng KPI theo khâu sản xuất</span>
          <span className="text-[11px] text-slate-500">Lỗi tồn chưa khắc phục: <b className={tongTon ? 'text-rose-700' : 'text-slate-500'}>{tongTon}</b> cấu kiện</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[1040px]">
            <thead>
              <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-right border-b border-slate-200">
                <th className="px-4 py-2.5 text-left">Khâu</th><th className="px-4 py-2.5 text-left">Tổ phụ trách</th>
                <th className="px-4 py-2.5">Lượt kiểm</th><th className="px-4 py-2.5">Lỗi</th><th className="px-4 py-2.5">Tỷ lệ lỗi</th>
                <th className="px-4 py-2.5">Mục tiêu</th><th className="px-4 py-2.5 text-left">Đánh giá</th><th className="px-4 py-2.5">Đạt lần đầu</th>
                <th className="px-4 py-2.5">Lỗi tồn</th><th className="px-4 py-2.5">So tháng trước</th><th className="px-4 py-2.5">Điểm</th><th className="px-4 py-2.5 text-center">Xếp loại</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {theoKhau.map(({ k, c, t, diem, xl, ton }) => {
                const st = trangThai(c.tyLe, c.soKiem, cd.khau[k.ma].mucTieu, cd.khau[k.ma].toiDa);
                const chenh = c.soKiem && t.soKiem ? c.tyLe - t.tyLe : null;
                return (
                  <tr key={k.ma} className="text-right whitespace-nowrap">
                    <td className="px-4 py-3 text-left"><span className="inline-flex items-center gap-2 font-black text-slate-800"><span className="w-2.5 h-2.5 rounded-full" style={{ background: k.mau }} />{k.ten}</span></td>
                    <td className="px-4 py-3 text-left text-slate-600">{cd.khau[k.ma].toPhuTrach}{cd.khau[k.ma].nguoiPhuTrach && <div className="text-[11px] text-slate-400">{cd.khau[k.ma].nguoiPhuTrach}</div>}</td>
                    <td className="px-4 py-3 text-slate-700">{c.soKiem || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{c.soKiem ? c.soLoi : '—'}</td>
                    <td className="px-4 py-3 font-black text-slate-900">{c.soKiem ? pt(c.tyLe) : '—'}</td>
                    <td className="px-4 py-3 text-slate-500">≤ {pt(cd.khau[k.ma].mucTieu, 0)}</td>
                    <td className={`px-4 py-3 text-left font-bold ${st.cls}`}><span className="inline-flex items-center gap-1"><st.Icon size={14} /> {st.nhan}</span></td>
                    <td className="px-4 py-3 text-slate-700">{pt(c.fpy)}</td>
                    <td className={`px-4 py-3 font-bold ${ton ? 'text-rose-700' : 'text-slate-400'}`}>{ton}</td>
                    <td className="px-4 py-3">
                      {chenh === null ? <span className="text-slate-300">—</span> : (
                        <span className={`inline-flex items-center gap-0.5 font-bold ${chenh > 0.05 ? 'text-rose-700' : chenh < -0.05 ? 'text-emerald-700' : 'text-slate-500'}`}
                          title={`Tháng trước ${pt(t.tyLe)}`}>
                          {chenh > 0.05 ? <ArrowUpRight size={14} /> : chenh < -0.05 ? <ArrowDownRight size={14} /> : <Minus size={14} />}
                          {Math.abs(chenh).toFixed(1).replace('.', ',')} điểm %
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-black text-slate-900">{diem ?? '—'}</td>
                    <td className="px-4 py-3 text-center">{xl ? <span className={`inline-block w-8 py-0.5 rounded-lg font-black ${MAU_XEP_LOAI[xl]}`}>{xl}</span> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-100 text-[11px] text-slate-500">
          Điểm 100 khi tỷ lệ lỗi ≤ mục tiêu, giảm dần về 0 tại ngưỡng tối đa · xếp loại A ≥ {cd.xepLoai.A}, B ≥ {cd.xepLoai.B}, C ≥ {cd.xepLoai.C}, D dưới {cd.xepLoai.C} ·
          điểm chung bình quân theo số lượt kiểm · đi xuống là tỷ lệ lỗi giảm (tốt).
          {chung.soKiem > 0 && nguonNK < chung.soKiem && <> Có {chung.soKiem - nguonNK} lượt lấy từ trạng thái QC hiện tại (chưa có nhật ký kiểm định) nên chưa tính được lỗi đã sửa xong.</>}
        </div>
      </div>

      {/* Xu hướng 6 tháng — mỗi khâu một biểu đồ vì mỗi khâu có mục tiêu riêng */}
      <div>
        <div className="text-[11px] font-black text-slate-700 uppercase tracking-widest mb-2">Xu hướng tỷ lệ lỗi 6 tháng</div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {KHAU.map(k => (
            <XuHuongKhau key={k.ma} ten={k.ten} mau={k.mau} muc={cd.khau[k.ma].mucTieu}
              diem={xuHuong.map(th => ({ thang: th, c: tinhChiTieu(ds.filter(x => x.stage === k.ma && x.ngay.startsWith(th))) }))} />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Pareto lỗi theo tiêu chí */}
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Lỗi thường gặp tháng {tenThang(thang)}</span>
            <div className="flex gap-1">
              {KHAU.map(k => (
                <button key={k.ma} onClick={() => setKhauPareto(k.ma)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer ${khauPareto === k.ma ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{k.ten}</button>
              ))}
            </div>
          </div>
          {pareto.ds.length === 0 ? <p className="text-sm text-slate-500 py-6 text-center">Không có lỗi nào được ghi tiêu chí ở khâu này.</p> : (
            <div className="space-y-2">
              {pareto.ds.map(([t, n]) => (
                <div key={t} title={`${t}: ${n} lỗi (${pt(100 * n / pareto.tong)})`}>
                  <div className="flex justify-between text-xs text-slate-700 mb-0.5"><span className="truncate pr-2">{t}</span><span className="font-bold shrink-0">{n} · {pt(100 * n / pareto.tong, 0)}</span></div>
                  <div className="h-2.5 bg-slate-100 rounded-r-lg"><div className="h-2.5 rounded-r-lg" style={{ width: `${(100 * n) / pareto.ds[0][1]}%`, background: KHAU.find(k => k.ma === khauPareto)!.mau }} /></div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Theo người kiểm */}
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 text-[11px] font-black text-slate-700 uppercase tracking-widest">Theo người kiểm</div>
          <table className="w-full text-sm">
            <thead><tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-right border-b border-slate-200">
              <th className="px-4 py-2 text-left">Người kiểm</th><th className="px-4 py-2">Lượt kiểm</th><th className="px-4 py-2">Lỗi phát hiện</th><th className="px-4 py-2">Tỷ lệ phát hiện</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {theoNguoi.map(n => (
                <tr key={n.ten} className="text-right"><td className="px-4 py-2 text-left font-bold text-slate-800">{n.ten}</td>
                  <td className="px-4 py-2">{n.c.soKiem}</td><td className="px-4 py-2">{n.c.soLoi}</td><td className="px-4 py-2 text-slate-600">{pt(n.c.tyLe)}</td></tr>
              ))}
            </tbody>
          </table>
          {theoNguoi.length === 0 && <p className="text-sm text-slate-500 py-6 text-center">Chưa có lượt kiểm trong tháng.</p>}
        </div>
      </div>

      {/* Theo dự án */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 text-[11px] font-black text-slate-700 uppercase tracking-widest">Tỷ lệ lỗi theo dự án · tháng {tenThang(thang)}</div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead><tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-right border-b border-slate-200">
              <th className="px-4 py-2.5 text-left">Dự án</th>{KHAU.map(k => <th key={k.ma} className="px-4 py-2.5">{k.ten}</th>)}<th className="px-4 py-2.5">Chung</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {theoDuAn.map(d => (
                <tr key={d.ma} className="text-right">
                  <td className="px-4 py-2.5 text-left font-black text-indigo-700">{d.ma}</td>
                  {d.khau.map((c, i) => {
                    const ck = cd.khau[KHAU[i].ma]; const st = trangThai(c.tyLe, c.soKiem, ck.mucTieu, ck.toiDa);
                    return (
                      <td key={i} className="px-4 py-2.5" title={c.soKiem ? `${c.soLoi} lỗi / ${c.soKiem} lượt · ${st.nhan}` : 'Chưa kiểm'}>
                        {c.soKiem ? <span className={`inline-flex items-center gap-1 font-bold ${st.cls}`}><st.Icon size={12} />{pt(c.tyLe)}</span> : <span className="text-slate-300">—</span>}
                        {c.soKiem > 0 && <div className="text-[10px] text-slate-400">{c.soLoi}/{c.soKiem}</div>}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2.5 font-black text-slate-800">{pt(d.tong.tyLe)}<div className="text-[10px] font-normal text-slate-400">{d.tong.soLoi}/{d.tong.soKiem}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {theoDuAn.length === 0 && <p className="text-sm text-slate-500 py-8 text-center">Chưa có lượt kiểm QC nào trong tháng này.</p>}
        </div>
      </div>

      {moCaiDat && <CaiDatMucTieu cd={cd} onClose={() => setMoCaiDat(false)} />}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   BIỂU ĐỒ XU HƯỚNG MỘT KHÂU
   Một chuỗi số liệu nên không cần chú giải; đường mục tiêu là đường tham chiếu mảnh.
   ══════════════════════════════════════════════════════════════════ */

const XuHuongKhau: React.FC<{ ten: string; mau: string; muc: number; diem: { thang: string; c: ChiTieu }[] }> = ({ ten, mau, muc, diem }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300, H = 140, L = 34, R = 12, T = 12, B = 24;
  const coSo = diem.filter(d => d.c.soKiem > 0);
  const max = Math.max(muc * 2, ...coSo.map(d => d.c.tyLe), 1) * 1.15;
  const buoc = max > 20 ? 10 : max > 8 ? 4 : max > 4 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(max / buoc) + 1 }, (_, i) => i * buoc);
  const x = (i: number) => L + (i * (W - L - R)) / (diem.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const duong = diem.map((d, i) => (d.c.soKiem ? `${x(i)},${y(d.c.tyLe)}` : null));
  // Nối các điểm liên tiếp có số liệu; tháng không kiểm thì ngắt nét
  const doan: string[][] = []; let cur: string[] = [];
  duong.forEach(p => { if (p) cur.push(p); else if (cur.length) { doan.push(cur); cur = []; } });
  if (cur.length) doan.push(cur);
  const cuoi = [...diem].reverse().find(d => d.c.soKiem > 0);
  const h = hover !== null ? diem[hover] : null;

  return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-3 relative">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-black text-slate-800 inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: mau }} />{ten}</span>
        <span className="text-[11px] text-slate-500">mục tiêu ≤ {muc}%</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto mt-1" onMouseLeave={() => setHover(null)} role="img"
        aria-label={`Tỷ lệ lỗi ${ten} 6 tháng: ${diem.map(d => `${tenThang(d.thang)} ${d.c.soKiem ? d.c.tyLe.toFixed(1) + '%' : 'chưa kiểm'}`).join(', ')}`}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth={1} />
            <text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={9} fill="#64748b">{t}%</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(muc)} y2={y(muc)} stroke="#334155" strokeWidth={1} />
        <text x={L + 4} y={y(muc) - 4} textAnchor="start" fontSize={9} fill="#334155">mục tiêu {muc}%</text>
        {doan.map((d, i) => d.length > 1 && <polyline key={i} points={d.join(' ')} fill="none" stroke={mau} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {diem.map((d, i) => d.c.soKiem > 0 && (
          <circle key={i} cx={x(i)} cy={y(d.c.tyLe)} r={hover === i ? 5 : 4} fill={mau} stroke="#ffffff" strokeWidth={2} />
        ))}
        {diem.map((d, i) => (
          <text key={`t${i}`} x={x(i)} y={H - 6} textAnchor="middle" fontSize={9} fill="#64748b">{d.thang.slice(5)}/{d.thang.slice(2, 4)}</text>
        ))}
        {cuoi && <text x={x(diem.indexOf(cuoi))} y={y(cuoi.c.tyLe) - 9} textAnchor="middle" fontSize={10} fontWeight={700} fill="#0f172a">{cuoi.c.tyLe.toFixed(1).replace('.', ',')}%</text>}
        {/* Vùng bắt chuột rộng hơn điểm để dễ trỏ */}
        {diem.map((_, i) => (
          <rect key={`h${i}`} x={x(i) - (W - L - R) / 10} y={T} width={(W - L - R) / 5} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
      </svg>
      {h && (
        <div className="absolute top-8 right-3 bg-slate-900 text-white text-[11px] rounded-lg px-2.5 py-1.5 pointer-events-none">
          <b>Tháng {tenThang(h.thang)}</b><br />
          {h.c.soKiem ? <>Tỷ lệ lỗi {h.c.tyLe.toFixed(1).replace('.', ',')}% · {h.c.soLoi}/{h.c.soKiem} lượt</> : 'Chưa có lượt kiểm'}
        </div>
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   CẤU HÌNH MỤC TIÊU
   ══════════════════════════════════════════════════════════════════ */

const CaiDatMucTieu: React.FC<{ cd: CaiDatKpiQC; onClose: () => void }> = ({ cd, onClose }) => {
  const { showSuccess, showError } = useAlert();
  const [f, setF] = useState<CaiDatKpiQC>(cd);
  const inputCls = 'w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const luu = async () => {
    for (const k of KHAU) {
      const c = f.khau[k.ma];
      if (c.toiDa <= c.mucTieu) return showError(`${k.ten}: ngưỡng 0 điểm phải lớn hơn mục tiêu.`, 'Sai ngưỡng');
    }
    try { await setDoc(doc(db, 'qcKpiSettings', 'chung'), f); showSuccess('Đã lưu mục tiêu KPI.'); onClose(); }
    catch (err) { console.error(err); showError('Không lưu được.'); }
  };
  const doi = (ma: MaKhau, k: string, v: any) => setF(p => ({ ...p, khau: { ...p.khau, [ma]: { ...p.khau[ma], [k]: v } } }));
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Mục tiêu KPI chất lượng</h3>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">
          <table className="w-full text-sm">
            <thead><tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
              <th className="py-1">Khâu</th><th className="py-1 px-1">Mục tiêu tỷ lệ lỗi (%)</th><th className="py-1 px-1">Ngưỡng 0 điểm (%)</th><th className="py-1 px-1">Tổ phụ trách</th><th className="py-1 px-1">Người phụ trách</th></tr></thead>
            <tbody>
              {KHAU.map(k => (
                <tr key={k.ma}>
                  <td className="py-1.5 font-bold text-slate-800 whitespace-nowrap">{k.ten}</td>
                  <td className="py-1.5 px-1"><input type="number" step="0.5" min={0} value={f.khau[k.ma].mucTieu} onChange={e => doi(k.ma, 'mucTieu', Number(e.target.value) || 0)} className={inputCls} /></td>
                  <td className="py-1.5 px-1"><input type="number" step="0.5" min={0} value={f.khau[k.ma].toiDa} onChange={e => doi(k.ma, 'toiDa', Number(e.target.value) || 0)} className={inputCls} /></td>
                  <td className="py-1.5 px-1"><input value={f.khau[k.ma].toPhuTrach} onChange={e => doi(k.ma, 'toPhuTrach', e.target.value)} className={inputCls} /></td>
                  <td className="py-1.5 px-1"><input value={f.khau[k.ma].nguoiPhuTrach} onChange={e => doi(k.ma, 'nguoiPhuTrach', e.target.value)} placeholder="Tổ trưởng" className={inputCls} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid grid-cols-3 gap-3 max-w-md">
            {(['A', 'B', 'C'] as const).map(x => (
              <div key={x}><label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Điểm tối thiểu loại {x}</label>
                <input type="number" min={0} max={100} value={f.xepLoai[x]} onChange={e => setF({ ...f, xepLoai: { ...f.xepLoai, [x]: Number(e.target.value) || 0 } })} className={inputCls} /></div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">Ví dụ: mục tiêu 3%, ngưỡng 9% — tỷ lệ lỗi 3% trở xuống được 100 điểm, 6% được 50 điểm, từ 9% trở lên 0 điểm.</p>
        </div>
        <div className="px-5 py-4 border-t border-slate-200 flex justify-between gap-2">
          <button onClick={() => setF(CAI_DAT_MAC_DINH)} className="px-3 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 cursor-pointer">Mặc định</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 cursor-pointer">Huỷ</button>
            <button onClick={luu} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><Check size={14} /> Lưu</button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QcKpiScreen;
