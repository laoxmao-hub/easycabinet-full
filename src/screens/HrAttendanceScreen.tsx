/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import {
  CalendarCheck, CalendarDays, Check, Clock, Download, FileSpreadsheet, Loader2, Plus, Settings2, Upload, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import {
  LOAI_NGHI, boUndefined, layNguoiDuyetCaNhan, cacNgayTrongThang, docFileChamCong, laNgayLamViec, ngayISO, ngayVN, phepNamTieuChuan,
  soNgayNghi, thuCua, tongHopCong, useCauHinhHCNS, useNhanVien,
  type CauHinhHCNS, type DonNghi, type LoaiNghi, type NgayCong, type NhanVien,
} from '../lib/hcns';
import { useQuyen } from '../lib/phanQuyen';
import { ngayCongTacCua, useCongTac } from '../lib/congTac';

/**
 * CHẤM CÔNG, TĂNG CA, NGHỈ PHÉP
 *
 *  - Bảng công tháng: nhập file từ máy chấm công, hệ thống tự tính công, đi trễ,
 *    tăng ca theo ca làm việc; đơn nghỉ phép đã duyệt tự lên bảng. HCNS sửa tay
 *    từng ô khi máy chấm thiếu, có ghi lý do.
 *  - Đơn nghỉ phép: tạo, duyệt theo ma trận phê duyệt (bước "Duyệt nghỉ phép").
 *  - Quỹ phép năm: tiêu chuẩn theo thâm niên, đã nghỉ, còn lại.
 *  - Ca làm việc: giờ ca, Thứ 7, ngày lễ, danh sách phòng ban.
 */

const THANG_NAY = ngayISO(new Date()).slice(0, 7);
const TEN_THU = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const HrAttendanceScreen: React.FC = () => {
  const [tab, setTab] = useState<'bang_cong' | 'nghi_phep' | 'quy_phep' | 'ca'>('bang_cong');
  const ch = useCauHinhHCNS();
  const { ds: dsNV, loading } = useNhanVien();
  const [dsNghi, setDsNghi] = useState<DonNghi[]>([]);
  // Đến từ "Công việc của tôi": mở tab Đơn nghỉ phép
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('hrLeave');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (dsNghi.some(d => d.id === moPhieuYC)) { setTab('nghi_phep'); xongMoPhieuYC(); }
  }, [moPhieuYC, dsNghi, xongMoPhieuYC]);
  useEffect(() => onSnapshot(collection(db, 'hrLeave'), s =>
    setDsNghi(s.docs.map(d => ({ id: d.id, ...(d.data() as any) } as DonNghi)).sort((a, b) => b.tuNgay.localeCompare(a.tuNgay))),
    err => console.error('Lỗi tải đơn nghỉ phép:', err)), []);

  const choDuyet = dsNghi.filter(d => d.trangThai === 'cho_duyet').length;

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
          <CalendarCheck className="text-indigo-600" size={24} /> Chấm Công & Nghỉ Phép
        </h1>
        <p className="text-xs text-slate-500 mt-1">Dữ liệu từ máy chấm công, tự tính công, đi trễ, tăng ca; đơn nghỉ phép duyệt xong tự lên bảng công</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit flex-wrap">
        {([
          ['bang_cong', 'Bảng công tháng', CalendarDays],
          ['nghi_phep', `Đơn nghỉ phép${choDuyet ? ` (${choDuyet})` : ''}`, CalendarCheck],
          ['quy_phep', 'Quỹ phép năm', Clock],
          ['ca', 'Ca làm việc', Settings2],
        ] as const).map(([k, n, I]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${
              tab === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
            <I size={13} /> {n}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 py-16 flex items-center justify-center text-slate-400"><Loader2 className="animate-spin mr-2" size={18} /> Đang tải…</div>
      ) : dsNV.length === 0 && tab !== 'ca' ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
          <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có hồ sơ nhân viên</p>
          <p className="text-xs text-slate-500 mt-1">Tạo hồ sơ và khai báo mã chấm công ở mục Hồ sơ nhân viên trước.</p>
        </div>
      ) : tab === 'bang_cong' ? <BangCong dsNV={dsNV} dsNghi={dsNghi} ch={ch} />
        : tab === 'nghi_phep' ? <DonNghiPhep dsNV={dsNV} dsNghi={dsNghi} ch={ch} />
          : tab === 'quy_phep' ? <QuyPhep dsNV={dsNV} dsNghi={dsNghi} ch={ch} />
            : <CaLamViecForm ch={ch} />}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   BẢNG CÔNG THÁNG
   ══════════════════════════════════════════════════════════════════ */

const BangCong: React.FC<{ dsNV: NhanVien[]; dsNghi: DonNghi[]; ch: CauHinhHCNS }> = ({ dsNV, dsNghi, ch }) => {
  const { userProfile, user } = useAuth();
  const { showSuccess, showError } = useAlert();
  const [thang, setThang] = useState(THANG_NAY);
  const [duLieu, setDuLieu] = useState<Record<string, Record<string, NgayCong>>>({});
  const [nguon, setNguon] = useState('');
  const [dangNhap, setDangNhap] = useState(false);
  const [ketQua, setKetQua] = useState<{ dong: number; nv: number; thang: string[]; khongKhop: string[] } | null>(null);
  const [suaO, setSuaO] = useState<{ nv: NhanVien; iso: string; vao: string; ra: string; lyDo: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => onSnapshot(query(collection(db, 'hrAttendance'), where('thang', '==', thang)), s => {
    const m: Record<string, Record<string, NgayCong>> = {};
    let ng = '';
    s.docs.forEach(d => { const x = d.data() as any; m[x.nvId] = x.ngay || {}; ng = x.nguon || ng; });
    setDuLieu(m); setNguon(ng);
  }, err => console.error('Lỗi tải chấm công:', err)), [thang]);

  const ngay = cacNgayTrongThang(thang);
  // Nhân viên còn làm trong tháng, hoặc đã nghỉ nhưng có dữ liệu tháng này
  const dsHien = dsNV.filter(n =>
    (n.trangThai !== 'nghi_viec' || duLieu[n.id] || (n.ngayNghiViec || '') >= `${thang}-01`) && (!n.ngayVaoLam || n.ngayVaoLam <= `${thang}-31`));
  const { ds: dsCongTac } = useCongTac();
  const bang = useMemo(() => dsHien.map(nv => ({ nv, c: tongHopCong(thang, nv.id, duLieu[nv.id], dsNghi, ch, ngayCongTacCua(nv.id, dsCongTac)) })),
    [dsHien, thang, duLieu, dsNghi, ch, dsCongTac]);

  const nhapFile = async (f: File | null) => {
    if (!f) return;
    setDangNhap(true);
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      const rows = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      const { dong, loi } = docFileChamCong(rows);
      if (loi) { showError(loi, 'File không hợp lệ'); return; }

      const theoMa = new Map<string, NhanVien>();
      dsNV.forEach(n => { if (n.maChamCong) theoMa.set(n.maChamCong.trim(), n); theoMa.set(n.maNV.trim().toUpperCase(), n); });
      const khongKhop = new Set<string>();
      const gom = new Map<string, { nv: NhanVien; thang: string; ngay: Record<string, NgayCong> }>();
      dong.forEach(d => {
        const nv = theoMa.get(d.ma) || theoMa.get(d.ma.toUpperCase()) || theoMa.get(String(Number(d.ma)));
        if (!nv) { khongKhop.add(d.ten ? `${d.ma} (${d.ten})` : d.ma); return; }
        const th = d.ngay.slice(0, 7);
        const k = `${th}__${nv.id}`;
        if (!gom.has(k)) gom.set(k, { nv, thang: th, ngay: {} });
        gom.get(k)!.ngay[d.ngay] = { vao: d.gio[0], ...(d.gio.length > 1 ? { ra: d.gio[d.gio.length - 1] } : {}) };
      });
      if (gom.size === 0) { showError(`Không mã nào khớp hồ sơ nhân viên. Mã trong file: ${[...khongKhop].slice(0, 8).join(', ')}`, 'Không khớp mã'); return; }

      // Ghi theo lô; ngày đã được HCNS sửa tay thì giữ nguyên bản sửa
      const cacThang = new Set<string>();
      const lo = writeBatch(db);
      for (const [k, g] of gom) {
        cacThang.add(g.thang);
        const cu = g.thang === thang ? duLieu[g.nv.id] || {} : {};
        const giuSua = Object.fromEntries(Object.entries(cu).filter(([, v]) => v.suaTay));
        lo.set(doc(db, 'hrAttendance', k), {
          thang: g.thang, nvId: g.nv.id, maNV: g.nv.maNV, hoTen: g.nv.hoTen,
          ngay: { ...cu, ...g.ngay, ...giuSua }, nguon: f.name,
          capNhatBoi: userProfile?.ten_that || user?.displayName || '', capNhatLuc: new Date().toLocaleString('vi-VN'),
          // Tháng đang xem đã có đủ dữ liệu cũ để ghép nên ghi đè cả doc; tháng khác thì gộp
        }, { merge: g.thang !== thang });
      }
      await lo.commit();
      const thangs = [...cacThang].sort();
      setKetQua({ dong: dong.length, nv: new Set([...gom.values()].map(g => g.nv.id)).size, thang: thangs, khongKhop: [...khongKhop] });
      if (!thangs.includes(thang)) setThang(thangs[thangs.length - 1]);
    } catch (err) {
      console.error('Lỗi nhập file chấm công:', err);
      showError('Không đọc được file. Kiểm tra lại định dạng Excel/CSV.');
    } finally {
      setDangNhap(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const taiMau = () => {
    const vd = dsNV.filter(n => n.trangThai !== 'nghi_viec').slice(0, 3);
    const rows = [['Mã chấm công', 'Họ tên', 'Ngày', 'Giờ vào', 'Giờ ra'],
      ...vd.flatMap(n => [[n.maChamCong || n.maNV, n.hoTen, ngayVN(`${thang}-01`), '07:25', '16:40'], [n.maChamCong || n.maNV, n.hoTen, ngayVN(`${thang}-02`), '07:35', '18:15']])];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 14 }, { wch: 24 }, { wch: 12 }, { wch: 10 }, { wch: 10 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cham cong');
    XLSX.writeFile(wb, 'Mau-file-cham-cong.xlsx');
  };

  const xuatExcel = () => {
    const rows: any[][] = [
      [`BẢNG CHẤM CÔNG THÁNG ${thang.slice(5)}/${thang.slice(0, 4)}`], [],
      ['Mã NV', 'Họ tên', 'Phòng ban', ...ngay.map(d => `${d.slice(8)} ${TEN_THU[thuCua(d)]}`), 'Công', 'Phép có lương', 'Không lương', 'Nghỉ BHXH', 'TC thường (h)', 'TC nghỉ tuần (h)', 'TC lễ (h)', 'Số lần trễ', 'Phút trễ', 'Thiếu chấm'],
      ...bang.map(({ nv, c }) => [nv.maNV, nv.hoTen, nv.phongBan, ...ngay.map(d => c.ngay[d]?.kh || ''),
        c.cong, c.phepCoLuong, c.nghiKhongLuong, c.nghiBHXH, c.tcThuong, c.tcNghiTuan, c.tcLe, c.soLanTre, c.phutTre, c.thieuCham]),
      [], ['Ký hiệu: X đủ công · T đi trễ · ½ nửa công · ? thiếu lần chấm · TC đi làm ngày nghỉ · CT đi công tác · L lễ · P phép năm · R việc riêng có lương · Ô ốm · KL không lương · TS thai sản'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 8 }, { wch: 22 }, { wch: 12 }, ...ngay.map(() => ({ wch: 5 })), ...Array(10).fill({ wch: 9 })];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Cong ${thang}`);
    XLSX.writeFile(wb, `Bang-cham-cong-${thang}.xlsx`);
  };

  const luuSuaO = async () => {
    if (!suaO) return;
    if (!suaO.lyDo.trim()) return showError('Ghi lý do sửa để đối chiếu sau này.', 'Thiếu lý do');
    try {
      const o = boUndefined({ vao: suaO.vao || undefined, ra: suaO.ra || undefined, suaTay: `${suaO.lyDo.trim()} — ${userProfile?.ten_that || ''}` });
      const ref = doc(db, 'hrAttendance', `${thang}__${suaO.nv.id}`);
      // Ghi đè đúng ô ngày đó: setDoc merge của Firestore gộp lồng nhau nên xoá giờ ra sẽ không ăn
      if (duLieu[suaO.nv.id]) await updateDoc(ref, { [`ngay.${suaO.iso}`]: o });
      else await setDoc(ref, { thang, nvId: suaO.nv.id, maNV: suaO.nv.maNV, hoTen: suaO.nv.hoTen, ngay: { [suaO.iso]: o } });
      showSuccess('Đã sửa công.');
      setSuaO(null);
    } catch (err) { console.error(err); showError('Không lưu được.'); }
  };

  const mauO = (kh: string) =>
    kh === 'X' ? 'text-emerald-700' : kh === 'T' ? 'text-amber-600 font-black' : kh === '?' ? 'bg-rose-100 text-rose-700 font-black'
      : kh === '½' ? 'text-amber-700' : kh.startsWith('TC') || kh === 'L+' ? 'text-indigo-700 font-black'
        : kh === 'L' || kh === '·' ? 'text-slate-300' : kh === 'CT' ? 'bg-sky-100 text-sky-700 font-black' : 'text-teal-700 font-black';
  const tongThieu = bang.reduce((t, b) => t + b.c.thieuCham, 0);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <input type="month" value={thang} onChange={e => e.target.value && setThang(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-700 outline-none focus:border-indigo-600" />
          <span className="text-xs text-slate-500">
            {nguon ? <>Nguồn: <b className="text-slate-700">{nguon}</b></> : 'Chưa nhập dữ liệu máy chấm công cho tháng này'}
            {tongThieu > 0 && <span className="ml-2 text-rose-600 font-bold">· {tongThieu} ngày thiếu lần chấm</span>}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={taiMau} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">
            <FileSpreadsheet size={14} /> File mẫu
          </button>
          <button onClick={xuatExcel} disabled={!bang.length} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-[11px] font-black uppercase tracking-widest text-emerald-700 hover:bg-emerald-100 cursor-pointer disabled:opacity-40">
            <Download size={14} /> Xuất Excel
          </button>
          <label className={`flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer ${dangNhap ? 'opacity-60 pointer-events-none' : ''}`}>
            {dangNhap ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Nhập file máy chấm công
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => nhapFile(e.target.files?.[0] || null)} />
          </label>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="text-[11px] border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-500 font-black uppercase">
                <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 text-left min-w-[170px] border-r border-slate-200">Nhân viên</th>
                {ngay.map(d => {
                  const nghi = !laNgayLamViec(d, ch);
                  return (
                    <th key={d} className={`px-0 py-1 w-7 min-w-[28px] text-center font-black ${nghi ? 'text-rose-400' : ''}`}>
                      <div>{Number(d.slice(8))}</div><div className="text-[9px] font-bold">{TEN_THU[thuCua(d)]}</div>
                    </th>
                  );
                })}
                {['Công', 'Phép', 'KL', 'TC', 'Trễ', '?'].map(h => <th key={h} className="px-2 py-2 text-right border-l border-slate-200">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {bang.map(({ nv, c }) => (
                <tr key={nv.id} className="border-t border-slate-100 hover:bg-slate-100/60">
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5 border-r border-slate-200">
                    <div className="font-black text-slate-800 truncate max-w-[160px]">{nv.hoTen}</div>
                    <div className="text-[10px] text-slate-400">{nv.maNV} · {nv.phongBan}</div>
                  </td>
                  {ngay.map(d => {
                    const o = c.ngay[d];
                    const nc = duLieu[nv.id]?.[d];
                    return (
                      <td key={d} onClick={() => setSuaO({ nv, iso: d, vao: nc?.vao || '', ra: nc?.ra || '', lyDo: '' })}
                        title={`${ngayVN(d)}${nc?.vao ? ` · vào ${nc.vao}` : ''}${nc?.ra ? ` · ra ${nc.ra}` : ''}${o?.tre ? ` · trễ ${o.tre}′` : ''}${o?.nghi ? ` · ${LOAI_NGHI[o.nghi].text}` : ''}${o?.suaTay ? ` · Sửa tay: ${o.suaTay}` : ''}`}
                        className={`text-center py-1.5 cursor-pointer ${mauO(o?.kh || '')} ${o?.suaTay ? 'underline decoration-dotted' : ''}`}>
                        {o?.kh || ''}
                      </td>
                    );
                  })}
                  <td className="px-2 text-right font-black text-slate-800 border-l border-slate-200">{c.cong}</td>
                  <td className="px-2 text-right font-bold text-emerald-700">{c.phepCoLuong || ''}</td>
                  <td className="px-2 text-right font-bold text-slate-500">{c.nghiKhongLuong || ''}</td>
                  <td className="px-2 text-right font-bold text-indigo-700">{c.tcThuong + c.tcNghiTuan + c.tcLe || ''}</td>
                  <td className="px-2 text-right font-bold text-amber-600">{c.soLanTre || ''}</td>
                  <td className="px-2 text-right font-bold text-rose-600">{c.thieuCham || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-100 text-[11px] text-slate-500">
          <b>X</b> đủ công · <b className="text-amber-600">T</b> đi trễ · <b>½</b> nửa công · <b className="text-rose-600">?</b> thiếu lần chấm ·
          <b className="text-indigo-700"> TC</b> đi làm ngày nghỉ · <b>L</b> lễ · <b className="text-teal-700">P / R</b> phép, việc riêng có lương ·
          <b className="text-teal-700"> Ô / TS</b> nghỉ BHXH · <b className="text-teal-700">KL</b> không lương · gạch chân là ô đã sửa tay. Bấm vào ô để sửa.
        </div>
      </div>

      {ketQua && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setKetQua(null)} />
          <div className="relative bg-white w-full max-w-md rounded-lg border border-slate-200 shadow-2xl p-5 space-y-3">
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><Check className="text-emerald-600" /> Đã nhập dữ liệu chấm công</h3>
            <ul className="text-sm text-slate-700 space-y-1">
              <li>• {ketQua.dong} lượt ngày công của <b>{ketQua.nv}</b> nhân viên</li>
              <li>• Tháng: {ketQua.thang.map(t => `${t.slice(5)}/${t.slice(0, 4)}`).join(', ')}</li>
            </ul>
            {ketQua.khongKhop.length > 0 && (
              <div className="rounded-lg bg-amber-100 p-3 text-xs text-amber-800">
                <b>{ketQua.khongKhop.length} mã không khớp hồ sơ</b> nên chưa nhập: {ketQua.khongKhop.slice(0, 12).join(', ')}{ketQua.khongKhop.length > 12 ? '…' : ''}.
                Khai báo "Mã chấm công" trong hồ sơ nhân viên rồi nhập lại file.
              </div>
            )}
            <div className="flex justify-end"><button onClick={() => setKetQua(null)} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest cursor-pointer">Đóng</button></div>
          </div>
        </div>
      )}

      {suaO && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setSuaO(null)} />
          <div className="relative bg-white w-full max-w-sm rounded-lg border border-slate-200 shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-black text-slate-900 uppercase tracking-tight">Sửa công {ngayVN(suaO.iso)}</h3>
              <p className="text-[11px] text-slate-500">{suaO.nv.hoTen} · {TEN_THU[thuCua(suaO.iso)]}</p>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Giờ vào</label>
                  <input type="time" value={suaO.vao} onChange={e => setSuaO({ ...suaO, vao: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" /></div>
                <div><label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Giờ ra</label>
                  <input type="time" value={suaO.ra} onChange={e => setSuaO({ ...suaO, ra: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" /></div>
              </div>
              <div><label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Lý do sửa *</label>
                <input value={suaO.lyDo} onChange={e => setSuaO({ ...suaO, lyDo: e.target.value })} placeholder="Quên chấm ra, có xác nhận của tổ trưởng…" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm" /></div>
              <p className="text-[11px] text-slate-500">Để trống cả hai giờ là ngày vắng. Lần nhập file sau không ghi đè ô đã sửa tay.</p>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setSuaO(null)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 cursor-pointer">Huỷ</button>
              <button onClick={luuSuaO} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">Lưu</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   ĐƠN NGHỈ PHÉP
   ══════════════════════════════════════════════════════════════════ */

export const FormDonNghi: React.FC<{
  dsNV: NhanVien[]; ch: CauHinhHCNS; nvCoDinh?: NhanVien; onClose: () => void; quyPhepCon?: (nv: NhanVien) => number;
}> = ({ dsNV, ch, nvCoDinh, onClose, quyPhepCon }) => {
  const { userProfile, user } = useAuth();
  const { showSuccess, showError } = useAlert();
  const homNay = ngayISO(new Date());
  const [nvId, setNvId] = useState(nvCoDinh?.id || '');
  const [loai, setLoai] = useState<LoaiNghi>('phep_nam');
  const [tu, setTu] = useState(homNay);
  const [den, setDen] = useState(homNay);
  const [nua, setNua] = useState(false);
  const [lyDo, setLyDo] = useState('');
  const [dangLuu, setDangLuu] = useState(false);
  const nv = nvCoDinh || dsNV.find(n => n.id === nvId);
  const so = soNgayNghi(tu, nua ? tu : den, nua, ch);
  const con = nv && quyPhepCon ? quyPhepCon(nv) : null;

  const gui = async () => {
    if (!nv) return showError('Chọn nhân viên.', 'Thiếu thông tin');
    if (!tu || (!nua && den < tu)) return showError('Khoảng ngày nghỉ không hợp lệ.', 'Sai ngày');
    if (so <= 0) return showError('Khoảng ngày đã chọn không có ngày làm việc nào.', 'Sai ngày');
    if (!lyDo.trim()) return showError('Ghi lý do nghỉ.', 'Thiếu thông tin');
    setDangLuu(true);
    try {
      // Phiếu cá nhân: CEO duyệt trước, duyệt xong mới vào bảng công của HCNS
      const ql = await layNguoiDuyetCaNhan(nv.uid);
      await addDoc(collection(db, 'hrLeave'), {
        nvId: nv.id, nvUid: nv.uid || '', maNV: nv.maNV, hoTen: nv.hoTen, phongBan: nv.phongBan, loai,
        tuNgay: tu, denNgay: nua ? tu : den, nuaNgay: nua, soNgay: so, lyDo: lyDo.trim(),
        trangThai: 'cho_duyet', taoBoi: userProfile?.ten_that || user?.displayName || '', taoLuc: new Date().toLocaleString('vi-VN'),
        taoUid: user?.uid || '', quanLyUid: ql.quanLyUid, quanLyTen: ql.quanLyTen, createdAt: serverTimestamp(),
      });
      showSuccess(`Đã gửi đơn nghỉ ${so} ngày, chờ CEO duyệt.`);
      onClose();
    } catch (err) { console.error(err); showError('Không gửi được đơn.'); }
    finally { setDangLuu(false); }
  };
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhan = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full max-w-lg rounded-lg border border-slate-200 shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Đơn xin nghỉ phép</h3>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className={nhan}>Nhân viên</label>
            {nvCoDinh ? <div className="text-sm font-black text-slate-800">{nvCoDinh.hoTen} · {nvCoDinh.maNV}</div> : (
              <select value={nvId} onChange={e => setNvId(e.target.value)} className={inputCls}>
                <option value="">— Chọn —</option>
                {dsNV.filter(n => n.trangThai !== 'nghi_viec').map(n => <option key={n.id} value={n.id}>{n.maNV} — {n.hoTen}</option>)}
              </select>)}
          </div>
          <div className="sm:col-span-2"><label className={nhan}>Loại nghỉ</label>
            <select value={loai} onChange={e => setLoai(e.target.value as LoaiNghi)} className={inputCls}>
              {Object.entries(LOAI_NGHI).map(([k, v]) => <option key={k} value={k}>{v.text}</option>)}
            </select>
          </div>
          <div><label className={nhan}>Từ ngày</label><input type="date" value={tu} onChange={e => { setTu(e.target.value); if (den < e.target.value) setDen(e.target.value); }} className={inputCls} /></div>
          <div><label className={nhan}>Đến ngày</label><input type="date" value={nua ? tu : den} disabled={nua} min={tu} onChange={e => setDen(e.target.value)} className={`${inputCls} disabled:bg-slate-100`} /></div>
          <label className="sm:col-span-2 flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={nua} onChange={e => setNua(e.target.checked)} className="w-4 h-4 accent-indigo-600" /> Nghỉ nửa ngày
          </label>
          <div className="sm:col-span-2"><label className={nhan}>Lý do *</label><input value={lyDo} onChange={e => setLyDo(e.target.value)} className={inputCls} /></div>
          <NguoiDuyetDon uid={nv?.uid} />
          <div className="sm:col-span-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
            Số ngày tính nghỉ: <b>{so}</b> (không tính Chủ nhật, ngày lễ{ch.ca.thuBay === 'nghi' ? ', Thứ 7' : ''})
            {loai === 'phep_nam' && con !== null && <span className={so > con ? ' text-rose-600 font-bold' : ''}> · quỹ phép còn {con} ngày{so > con ? ' — vượt quỹ phép' : ''}</span>}
          </div>
        </div>
        <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 cursor-pointer">Huỷ</button>
          <button onClick={gui} disabled={dangLuu} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
            {dangLuu && <Loader2 size={14} className="animate-spin" />} Gửi đơn
          </button>
        </div>
      </div>
    </div>
  );
};

/** Cho người làm đơn thấy trước đơn sẽ đến tay ai duyệt */
export const NguoiDuyetDon: React.FC<{ uid?: string }> = ({ uid }) => {
  const [ql, setQl] = useState<{ quanLyUid: string; quanLyTen: string } | null>(null);
  useEffect(() => { let song = true; layNguoiDuyetCaNhan(uid).then(x => song && setQl(x)); return () => { song = false; }; }, [uid]);
  if (!ql) return null;
  return (
    <div className="sm:col-span-2 text-[12px] text-slate-600">
      Người duyệt: <b className="text-slate-800">CEO</b> — duyệt xong đơn mới chuyển HCNS ghi vào bảng công
    </div>
  );
};

/** Số ngày phép năm còn lại trong năm hiện tại */
export const tinhPhepCon = (nv: NhanVien, dsNghi: DonNghi[], ch: CauHinhHCNS, nam = new Date().getFullYear()) => {
  const tc = phepNamTieuChuan(nv, nam, ch.luong.phepNamCoBan);
  const daNghi = dsNghi.filter(d => d.nvId === nv.id && d.loai === 'phep_nam' && d.trangThai === 'da_duyet' && d.tuNgay.startsWith(String(nam)))
    .reduce((t, d) => t + d.soNgay, 0);
  return { tc, daNghi, con: tc - daNghi };
};

const DonNghiPhep: React.FC<{ dsNV: NhanVien[]; dsNghi: DonNghi[]; ch: CauHinhHCNS }> = ({ dsNV, dsNghi, ch }) => {
  const { userProfile, user } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError } = useAlert();
  /** Phiếu cá nhân: CEO (hoặc người CEO uỷ quyền) duyệt */
  const duyetDuoc = (d: DonNghi) => quyen.coTheDuyetCaNhan({ taoUid: (d as any).nvUid || d.taoUid });
  const [loc, setLoc] = useState<'' | DonNghi['trangThai']>('cho_duyet');
  const [moForm, setMoForm] = useState(false);
  const ds = dsNghi.filter(d => !loc || d.trangThai === loc);
  /** Đơn đang nhập lý do từ chối (hộp trong trang — không dùng prompt của trình duyệt) */
  const [tuChoi, setTuChoi] = useState<DonNghi | null>(null);
  const [lyDoTC, setLyDoTC] = useState('');
  const [dangGan, setDangGan] = useState(false);
  const chDuyet = quyen.maTran.buoc['ceo_duyet_ca_nhan'] || { vaiTro: ['ceo'], nguoi: [] };
  const coDonChoMaKhongDuyet = dsNghi.some(d => d.trangThai === 'cho_duyet' && !duyetDuoc(d) && ((d as any).nvUid || d.taoUid) !== user?.uid);

  /** Admin / CEO tự thêm mình vào bước "CEO duyệt phiếu cá nhân" của ma trận phê duyệt (uỷ quyền duyệt) */
  const ganToiDuyet = async () => {
    if (!user?.uid) return;
    setDangGan(true);
    try {
      await setDoc(doc(db, 'configs', 'phanQuyenDuyet'), {
        buoc: { ceo_duyet_ca_nhan: { vaiTro: chDuyet.vaiTro || ['ceo'], nguoi: Array.from(new Set([...(chDuyet.nguoi || []), user.uid])) } },
      }, { merge: true });
      showSuccess('Đã thêm bạn vào người duyệt phiếu cá nhân (nghỉ phép, công tác, tạm ứng…). Nút Duyệt hiện ngay.');
    } catch (err) { console.error(err); showError('Không cập nhật được ma trận phê duyệt.'); }
    finally { setDangGan(false); }
  };

  const xuLy = async (d: DonNghi, dongY: boolean, lyDo = '') => {
    if (!dongY && !lyDo.trim()) { setLyDoTC(''); setTuChoi(d); return; }
    setTuChoi(null);
    try {
      await updateDoc(doc(db, 'hrLeave', d.id), {
        trangThai: dongY ? 'da_duyet' : 'tu_choi', duyetBoi: userProfile?.ten_that || user?.displayName || '',
        duyetLuc: new Date().toLocaleString('vi-VN'), ...(dongY ? {} : { lyDoTuChoi: lyDo.trim() }),
      });
      showSuccess(dongY ? `Đã duyệt đơn của ${d.hoTen}.` : 'Đã từ chối đơn.');
    } catch (err) { console.error(err); showError('Không cập nhật được đơn.'); }
  };

  const NHAN: Record<DonNghi['trangThai'], [string, string]> = {
    cho_duyet: ['Chờ duyệt', 'bg-amber-100 text-amber-700'], da_duyet: ['Đã duyệt', 'bg-emerald-100 text-emerald-700'], tu_choi: ['Từ chối', 'bg-rose-100 text-rose-700'],
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit">
          {([['cho_duyet', 'Chờ duyệt'], ['da_duyet', 'Đã duyệt'], ['tu_choi', 'Từ chối'], ['', 'Tất cả']] as const).map(([k, n]) => (
            <button key={k} onClick={() => setLoc(k)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${loc === k ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
              {n} ({k ? dsNghi.filter(d => d.trangThai === k).length : dsNghi.length})
            </button>
          ))}
        </div>
        <button onClick={() => setMoForm(true)} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer w-fit">
          <Plus size={14} /> Tạo đơn nghỉ
        </button>
      </div>
      <p className="text-[11px] text-slate-500">Mọi đơn nghỉ phải được CEO (hoặc người CEO uỷ quyền) duyệt — duyệt ngay tại đây hoặc ở "Công việc của tôi"; đơn đã duyệt mới tính vào bảng công.</p>
      {coDonChoMaKhongDuyet && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3 rounded-lg border border-amber-200 bg-amber-100 text-xs text-amber-800" data-chua-quyen-duyet-nghi>
          <span className="flex-1">
            <b>Bạn chưa có quyền duyệt đơn nghỉ.</b> Người duyệt là CEO hoặc người được thêm ở bước «CEO duyệt phiếu cá nhân» trong Ma trận phê duyệt
            {chDuyet.nguoi?.length ? ` (đang uỷ quyền ${chDuyet.nguoi.length} người)` : ''}.
          </span>
          {quyen.suaMaTranDuoc && (
            <button type="button" onClick={ganToiDuyet} disabled={dangGan} data-gan-toi-duyet
              className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-amber-700 disabled:opacity-50 cursor-pointer">
              {dangGan ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Cho tôi duyệt phiếu cá nhân
            </button>
          )}
        </div>
      )}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm divide-y divide-slate-100">
        {ds.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">Không có đơn nào.</p> : ds.map(d => {
          const nv = dsNV.find(n => n.id === d.nvId);
          const con = nv ? tinhPhepCon(nv, dsNghi, ch).con : null;
          return (
            <div key={d.id} className="px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-slate-800">{d.hoTen}</span>
                  <span className="text-[11px] text-slate-500">{d.maNV} · {d.phongBan}</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${LOAI_NGHI[d.loai].mau}`}>{LOAI_NGHI[d.loai].text}</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN[d.trangThai][1]}`}>{NHAN[d.trangThai][0]}</span>
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  <b>{ngayVN(d.tuNgay)}{d.denNgay !== d.tuNgay ? ` → ${ngayVN(d.denNgay)}` : ''}</b>{d.nuaNgay ? ' (nửa ngày)' : ''} · {d.soNgay} ngày · {d.lyDo}
                  {d.loai === 'phep_nam' && d.trangThai === 'cho_duyet' && con !== null && (
                    <span className={d.soNgay > con ? 'text-rose-600 font-bold' : 'text-slate-500'}> · quỹ phép còn {con}</span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">{d.trangThai === 'cho_duyet' && <b className="text-amber-700">Chờ CEO duyệt · </b>}Tạo bởi {d.taoBoi} · {d.taoLuc}{d.duyetBoi ? ` · ${d.trangThai === 'tu_choi' ? 'Từ chối' : 'Duyệt'} bởi ${d.duyetBoi}` : ''}{d.lyDoTuChoi ? ` · ${d.lyDoTuChoi}` : ''}</div>
              </div>
              {d.trangThai === 'cho_duyet' && !duyetDuoc(d) && (
                <span className="shrink-0 text-[10px] font-bold text-slate-400" data-khong-duyet-duoc>
                  {((d as any).nvUid || d.taoUid) === user?.uid ? 'Đơn của bạn — không tự duyệt' : 'Chờ CEO / người được uỷ quyền duyệt'}
                </span>
              )}
              {d.trangThai === 'cho_duyet' && duyetDuoc(d) && (
                <div className="flex items-center gap-2 shrink-0">
                  <button onClick={() => xuLy(d, false)} className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">Từ chối</button>
                  <button onClick={() => xuLy(d, true)} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer"><Check size={13} /> Duyệt</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {moForm && <FormDonNghi dsNV={dsNV} ch={ch} onClose={() => setMoForm(false)} quyPhepCon={nv => tinhPhepCon(nv, dsNghi, ch).con} />}
      {tuChoi && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center p-4" data-hop-tu-choi-nghi>
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setTuChoi(null)} />
          <div className="relative bg-white w-full max-w-md rounded-lg border border-slate-200 shadow-2xl p-5 space-y-3">
            <h3 className="text-sm font-black uppercase tracking-wider text-rose-700">Từ chối đơn nghỉ</h3>
            <p className="text-xs text-slate-600">{`${tuChoi.hoTen} · ${ngayVN(tuChoi.tuNgay)}${tuChoi.denNgay !== tuChoi.tuNgay ? ` → ${ngayVN(tuChoi.denNgay)}` : ''} · ${tuChoi.soNgay} ngày`}</p>
            <textarea autoFocus value={lyDoTC} onChange={e => setLyDoTC(e.target.value)} rows={3} placeholder="Lý do từ chối"
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-rose-400" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTuChoi(null)} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button type="button" disabled={!lyDoTC.trim()} onClick={() => xuLy(tuChoi, false, lyDoTC)} className="px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-black hover:bg-rose-700 disabled:opacity-50 cursor-pointer">Từ chối đơn</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   QUỸ PHÉP NĂM
   ══════════════════════════════════════════════════════════════════ */

const QuyPhep: React.FC<{ dsNV: NhanVien[]; dsNghi: DonNghi[]; ch: CauHinhHCNS }> = ({ dsNV, dsNghi, ch }) => {
  const [nam, setNam] = useState(new Date().getFullYear());
  const ds = dsNV.filter(n => n.trangThai !== 'nghi_viec');
  return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
          Quỹ phép năm {nam} · {ch.luong.phepNamCoBan} ngày cơ bản, thêm 1 ngày mỗi 5 năm thâm niên; năm đầu tính theo số tháng làm việc
        </span>
        <select value={nam} onChange={e => setNam(Number(e.target.value))} className="px-2 py-1 border border-slate-200 rounded-lg text-xs bg-white">
          {[0, 1, 2].map(i => new Date().getFullYear() - i).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead><tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-left border-b border-slate-200">
            <th className="px-4 py-2.5">Nhân viên</th><th className="px-4 py-2.5">Ngày vào</th>
            <th className="px-4 py-2.5 text-right">Tiêu chuẩn</th><th className="px-4 py-2.5 text-right">Đã nghỉ</th><th className="px-4 py-2.5 text-right">Còn lại</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {ds.map(nv => {
              const p = tinhPhepCon(nv, dsNghi, ch, nam);
              return (
                <tr key={nv.id}>
                  <td className="px-4 py-2.5"><b className="text-slate-800">{nv.hoTen}</b> <span className="text-[11px] text-slate-400">{nv.maNV} · {nv.phongBan}</span></td>
                  <td className="px-4 py-2.5 text-slate-600">{ngayVN(nv.ngayVaoLam)}</td>
                  <td className="px-4 py-2.5 text-right font-bold">{p.tc}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-amber-700">{p.daNghi || ''}</td>
                  <td className={`px-4 py-2.5 text-right font-black ${p.con < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{p.con}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   CA LÀM VIỆC, NGÀY LỄ, PHÒNG BAN
   ══════════════════════════════════════════════════════════════════ */

const CaLamViecForm: React.FC<{ ch: CauHinhHCNS }> = ({ ch }) => {
  const { showSuccess, showError } = useAlert();
  const [ca, setCa] = useState(ch.ca);
  const [ngayLe, setNgayLe] = useState<string[]>(ch.ngayLe);
  const [phongBan, setPhongBan] = useState(ch.phongBan.join('\n'));
  const [leMoi, setLeMoi] = useState('');
  useEffect(() => { setCa(ch.ca); setNgayLe(ch.ngayLe); setPhongBan(ch.phongBan.join('\n')); }, [ch]);

  const luu = async () => {
    try {
      await setDoc(doc(db, 'hrSettings', 'chung'), {
        ca, ngayLe: [...ngayLe].sort(), phongBan: phongBan.split('\n').map(x => x.trim()).filter(Boolean),
      }, { merge: true });
      showSuccess('Đã lưu cấu hình ca làm việc.');
    } catch (err) { console.error(err); showError('Không lưu được.'); }
  };
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhan = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
  const gio = (k: keyof typeof ca, label: string) => (
    <div><label className={nhan}>{label}</label><input type="time" value={ca[k] as string} onChange={e => setCa({ ...ca, [k]: e.target.value })} className={inputCls} /></div>
  );
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 space-y-4 lg:col-span-2">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Ca hành chính</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {gio('batDau', 'Bắt đầu')}{gio('ketThuc', 'Kết thúc')}{gio('nghiTruaTu', 'Nghỉ trưa từ')}{gio('nghiTruaDen', 'Nghỉ trưa đến')}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><label className={nhan}>Cho phép trễ (phút)</label><input type="number" min={0} value={ca.choPhepTre} onChange={e => setCa({ ...ca, choPhepTre: Number(e.target.value) || 0 })} className={inputCls} /></div>
          <div><label className={nhan}>Tính tăng ca khi ra muộn hơn (phút)</label><input type="number" min={0} value={ca.tangCaSau} onChange={e => setCa({ ...ca, tangCaSau: Number(e.target.value) || 0 })} className={inputCls} /></div>
          <div><label className={nhan}>Thứ 7</label>
            <select value={ca.thuBay} onChange={e => setCa({ ...ca, thuBay: e.target.value as any })} className={inputCls}>
              <option value="ca_ngay">Làm cả ngày</option><option value="nua_ngay">Làm buổi sáng</option><option value="nghi">Nghỉ</option>
            </select></div>
        </div>
        <p className="text-[11px] text-slate-500">Đủ ~90% giờ chuẩn tính 1 công, ~45% tính nửa công. Tăng ca làm tròn xuống 30 phút. Đi làm Chủ nhật/ngày nghỉ tính toàn bộ là tăng ca nghỉ tuần; ngày lễ là tăng ca lễ.</p>
        <div className="pt-2 border-t border-slate-100">
          <label className={nhan}>Phòng ban (mỗi dòng một phòng)</label>
          <textarea rows={6} value={phongBan} onChange={e => setPhongBan(e.target.value)} className={inputCls} />
        </div>
        <button onClick={luu} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><Check size={14} /> Lưu cấu hình</button>
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 space-y-3">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Ngày lễ, Tết ({ngayLe.length})</h3>
        <div className="flex gap-2">
          <input type="date" value={leMoi} onChange={e => setLeMoi(e.target.value)} className={inputCls} />
          <button onClick={() => { if (leMoi && !ngayLe.includes(leMoi)) setNgayLe([...ngayLe, leMoi].sort()); setLeMoi(''); }}
            className="px-3 rounded-lg border border-indigo-300 text-indigo-700 cursor-pointer hover:bg-indigo-100"><Plus size={16} /></button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[...ngayLe].sort().map(d => (
            <span key={d} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-xs text-slate-700">
              {ngayVN(d)}<button onClick={() => setNgayLe(ngayLe.filter(x => x !== d))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Nhớ bấm "Lưu cấu hình" sau khi sửa ngày lễ. Lịch nghỉ Tết âm lịch cập nhật theo thông báo hằng năm.</p>
      </div>
    </div>
  );
};

export default HrAttendanceScreen;
