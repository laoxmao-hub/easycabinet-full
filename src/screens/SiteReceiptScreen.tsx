/**
 * GIAO NHẬN CÔNG TRƯỜNG
 *
 * Nhận hàng tại công trường theo các hạng mục WBS đã chốt của dự án. Mỗi phiếu ghi số lượng nhận,
 * tình trạng (đạt / lỗi), người giao, biển số, ảnh. Bảng theo dõi cộng dồn đã nhận / còn lại theo WBS.
 * Mục ngoài WBS hoặc nhận vượt WBS: phiếu chờ Quản lý dự án rồi CEO duyệt mới được ghi nhận.
 */
import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  AlertTriangle, CheckCircle2, ClipboardCheck, Download, Loader2, Paperclip, Plus, Search, ShieldCheck, Trash2, Truck, Upload, X, XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { useLienKet } from '../lib/lienKet';
import { timTheoMaTrongThongBao } from '../lib/moTheoThongBao';
import { maChaCua, sapXepWbs, timBoPhan } from '../lib/projectCodes';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import {
  GIAO_TU, NHAN_GNCT, daGhiNhan, daNhanTheoWbs, lyDoCanDuyet, useGiaoNhanCongTruong,
  type DongGNCT, type PhieuGNCT,
} from '../lib/giaoNhanCongTruong';
import { chiDuAnPhuTrach, phuTrachDuAn } from '../lib/nhanSuDuAn';

const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const labelCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
const so = (n: number) => (Math.round((Number(n) || 0) * 1000) / 1000).toLocaleString('vi-VN');
const homNayISO = () => new Date().toISOString().slice(0, 10);

interface DongWBS { code: string; name: string; unit: string; quantity: number; boPhan: string }

const SiteReceiptScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const quyen = useQuyen();
  const tenToi = userProfile?.ten_that || user?.displayName || '';
  const coTheLap = roles.some(r => ['admin', 'mod_x1', 'mod_x2', 'project_manager', 'project_lead', 'site_commander', 'site_supervisor'].includes(r));
  const duyetCEO = quyen.duocDuyet('gnct_ngoai_wbs_ceo');
  /** QLDA / CHT / GS chỉ thấy dự án được phân bổ; QLDA chỉ duyệt phiếu của dự án mình quản lý */
  const gioiHan = chiDuAnPhuTrach(roles);
  const coBuocQLDA = quyen.duocDuyet('gnct_ngoai_wbs_qlda');
  const duyetQLDACua = (p: Pick<PhieuGNCT, 'qldaUid'>) => coBuocQLDA && (!gioiHan || !p.qldaUid || p.qldaUid === user?.uid);

  const { ds: dsPhieu, loading } = useGiaoNhanCongTruong();
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string; wbsChot: boolean; qldaUid: string; qldaTen: string }>>([]);
  const [maDuAn, setMaDuAn] = useState('');
  const [wbs, setWbs] = useState<DongWBS[]>([]);
  const [timKiem, setTimKiem] = useState('');
  const [form, setForm] = useState<null | { ngay: string; giaoTu: PhieuGNCT['giaoTu']; nguoiGiao: string; bienSo: string; ghiChu: string; dong: DongGNCT[]; tep: NonNullable<PhieuGNCT['tep']> }>(null);
  const [dangLuu, setDangLuu] = useState(false);
  const [dangTai, setDangTai] = useState(0);
  const [chiTiet, setChiTiet] = useState<PhieuGNCT | null>(null);
  // Đến từ "Công việc của tôi": mở đúng phiếu giao nhận
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('siteDeliveries');
  useEffect(() => {
    if (!moPhieuYC) return;
    const p = dsPhieu.find(x => x.id === moPhieuYC);
    if (p) { setChiTiet(p); setLyDoTC(''); xongMoPhieuYC(); }
  }, [moPhieuYC, dsPhieu, xongMoPhieuYC]);
  // Bấm thông báo: mở đúng phiếu giao nhận công trường
  const [choMoGN, setChoMoGN] = useState<{ id?: string; t?: string; c?: string } | null>(null);
  useLienKet('site-receipt', ts => {
    if (ts.id) { setChoMoGN({ id: ts.id }); return; }
    if (ts._tbTitle || ts._tbContent) setChoMoGN({ t: ts._tbTitle, c: ts._tbContent });
  });
  useEffect(() => {
    if (!choMoGN || !dsPhieu.length) return;
    const p = choMoGN.id
      ? dsPhieu.find(x => x.id === choMoGN.id)
      : timTheoMaTrongThongBao(dsPhieu, choMoGN.t, choMoGN.c, x => [x.soPhieu]);
    if (p) { setChiTiet(p); setLyDoTC(''); }
    setChoMoGN(null);
  }, [choMoGN, dsPhieu]);
  const [lyDoTC, setLyDoTC] = useState('');

  useEffect(() => onSnapshot(collection(db, 'projectConfigs'), s => {
    const ds = s.docs.map(d => d.data() as any).filter(d => d.projectCode && !d.isCompleted && (!gioiHan || phuTrachDuAn(d, user?.uid)))
      .map(d => ({ code: String(d.projectCode), name: d.projectName || '', wbsChot: !!d.wbsChotBoi, qldaUid: d.qldaUid || '', qldaTen: d.qldaTen || '' }))
      .sort((a, b) => Number(b.wbsChot) - Number(a.wbsChot) || a.code.localeCompare(b.code));
    setDuAn(ds);
    setMaDuAn(prev => prev || ds.find(d => d.wbsChot)?.code || ds[0]?.code || '');
  }, () => {}), [gioiHan, user?.uid]);

  useEffect(() => {
    if (!maDuAn) { setWbs([]); return; }
    return onSnapshot(query(collection(db, 'projectBOQ'), where('projectCode', '==', maDuAn)), s => {
      const rows = s.docs.map(d => d.data() as any).map(r => ({ code: String(r.code || ''), name: r.name || '', unit: r.unit || '', quantity: Number(r.quantity) || 0, boPhan: r.boPhan || '' }));
      // Chỉ hạng mục lá (không có hạng mục con) mới có khối lượng để giao nhận
      setWbs(sapXepWbs(rows.filter(r => r.code && !rows.some(x => maChaCua(x.code) === r.code))));
    }, () => setWbs([]));
  }, [maDuAn]);

  const da = duAn.find(d => d.code === maDuAn);
  const maCuaToi = new Set(duAn.map(d => d.code));
  const phieuDuAn = useMemo(() => dsPhieu.filter(p => p.projectCode === maDuAn), [dsPhieu, maDuAn]);
  const daNhan = useMemo(() => daNhanTheoWbs(dsPhieu, maDuAn), [dsPhieu, maDuAn]);
  const ngoaiWbsDaDuyet = useMemo(() => phieuDuAn.filter(daGhiNhan).flatMap(p => p.dong.filter(d => d.ngoaiWbs).map(d => ({ ...d, soPhieu: p.soPhieu, ngay: p.ngay }))), [phieuDuAn]);
  const choDuyet = dsPhieu.filter(p => (!gioiHan || maCuaToi.has(p.projectCode)) && ((p.trangThai === 'cho_qlda' && duyetQLDACua(p)) || (p.trangThai === 'cho_ceo' && duyetCEO)));
  const wbsLoc = wbs.filter(w => !timKiem || `${w.code} ${w.name}`.toLowerCase().includes(timKiem.toLowerCase()));

  /* ---------- Lập phiếu ---------- */
  const moForm = () => {
    if (!da?.wbsChot) return showError('Dự án chưa chốt WBS. Quản lý dự án chốt WBS trước, sau đó mới giao nhận theo WBS.', 'Chưa chốt WBS');
    setForm({ ngay: homNayISO(), giaoTu: 'nha_may', nguoiGiao: '', bienSo: '', ghiChu: '', dong: [], tep: [] });
  };
  const dongTuWbs = (w: DongWBS): DongGNCT => {
    const truoc = daNhan.get(w.code) || 0;
    return { wbsCode: w.code, name: w.name, unit: w.unit, boPhan: w.boPhan, slWbs: w.quantity, slTruoc: truoc,
      slNhan: Math.max(0, Math.round((w.quantity - truoc) * 1000) / 1000), tinhTrang: 'dat', ghiChu: '' };
  };
  const themWbs = (w: DongWBS) => setForm(f => f && (f.dong.some(d => d.wbsCode === w.code) ? f : { ...f, dong: [...f.dong, dongTuWbs(w)] }));
  const themConLai = () => setForm(f => f && ({ ...f, dong: [...f.dong, ...wbs.filter(w => (daNhan.get(w.code) || 0) < w.quantity && !f.dong.some(d => d.wbsCode === w.code)).map(dongTuWbs)] }));
  const themNgoaiWbs = () => setForm(f => f && ({ ...f, dong: [...f.dong, { wbsCode: '', name: '', unit: '', slWbs: 0, slTruoc: 0, slNhan: 0, tinhTrang: 'dat', ghiChu: '', ngoaiWbs: true, lyDo: '' }] }));
  const suaDong = (i: number, p: Partial<DongGNCT>) => setForm(f => f && ({ ...f, dong: f.dong.map((d, k) => k === i ? { ...d, ...p } : d) }));
  const xoaDong = (i: number) => setForm(f => f && ({ ...f, dong: f.dong.filter((_, k) => k !== i) }));

  const taiTep = async (files: FileList | null) => {
    if (!files?.length) return;
    const ds = Array.from(files);
    setDangTai(n => n + ds.length);
    for (const file of ds) {
      try {
        if (file.size > 15 * 1024 * 1024) { showError(`"${file.name}" lớn hơn 15MB.`); continue; }
        const r = await luuFileKyThuat(file);
        setForm(f => f && ({ ...f, tep: [...f.tep, { id: r.id, name: r.name, size: r.size, fileId: r.id }] }));
      } catch { showError(`Không tải được "${file.name}".`); }
      finally { setDangTai(n => n - 1); }
    }
  };

  const lyDo = form ? lyDoCanDuyet(form.dong) : [];
  const luu = async () => {
    if (!form || !da) return;
    const dong = form.dong.filter(d => d.slNhan > 0);
    if (dong.length === 0) return showError('Chưa có dòng nào có số lượng nhận > 0.', 'Thiếu dữ liệu');
    const thieu = dong.find(d => d.ngoaiWbs && (!d.name.trim() || !d.unit.trim() || !String(d.lyDo || '').trim()));
    if (thieu) return showError('Mục ngoài WBS cần nhập tên, ĐVT và lý do phát sinh.', 'Thiếu thông tin');
    const canDuyet = lyDoCanDuyet(dong);
    setDangLuu(true);
    try {
      const stt = dsPhieu.filter(p => p.projectCode === da.code).length + 1;
      const soPhieu = `GNCT-${da.code}-${String(stt).padStart(3, '0')}`;
      const refPhieuGN = await addDoc(collection(db, 'siteDeliveries'), {
        soPhieu, projectCode: da.code, projectName: da.name, ngay: form.ngay, giaoTu: form.giaoTu,
        nguoiGiao: form.nguoiGiao.trim(), bienSo: form.bienSo.trim(), ghiChu: form.ghiChu.trim(),
        dong: dong.map(d => ({ ...d, name: d.name.trim(), unit: d.unit.trim(), ghiChu: d.ghiChu.trim(), ...(d.ngoaiWbs ? { lyDo: String(d.lyDo || '').trim() } : {}) })),
        tep: form.tep,
        trangThai: canDuyet.length ? 'cho_qlda' : 'da_nhan',
        canDuyet,
        qldaUid: da.qldaUid, qldaTen: da.qldaTen,
        taoBoi: tenToi, taoUid: user?.uid || '', taoLuc: new Date().toLocaleString('vi-VN'),
        createdAt: serverTimestamp(),
      });
      if (canDuyet.length) {
        await addDoc(collection(db, 'notifications'), {
          title: `Giao nhận ${soPhieu} cần QLDA duyệt`, content: `${tenToi}: ${canDuyet.join('; ')}.`,
          type: 'warning', targetRoles: da.qldaUid ? ['admin'] : ['project_manager', 'project_lead', 'admin'], targetUsers: da.qldaUid ? [da.qldaUid] : [],
          readBy: [], linkTo: 'site-receipt', createdAt: serverTimestamp(),
          refCollection: 'siteDeliveries', refId: refPhieuGN.id,
        }).catch(() => {});
      }
      showSuccess(canDuyet.length ? `Đã gửi ${soPhieu} — chờ QLDA rồi CEO duyệt (${canDuyet.join('; ')}).` : `Đã ghi nhận phiếu ${soPhieu}.`);
      setForm(null);
    } catch (err) {
      console.error('Lỗi lưu phiếu giao nhận:', err);
      showError('Không lưu được phiếu. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /* ---------- Duyệt ---------- */
  const duyet = async (p: PhieuGNCT) => {
    const luc = new Date().toLocaleString('vi-VN');
    try {
      if (p.trangThai === 'cho_qlda') {
        await updateDoc(doc(db, 'siteDeliveries', p.id), { trangThai: 'cho_ceo', duyetQLDA: { boi: tenToi, luc } });
        await addDoc(collection(db, 'notifications'), {
          title: `Giao nhận ${p.soPhieu} cần CEO duyệt`, content: `QLDA ${tenToi} đã duyệt: ${(p.canDuyet || []).join('; ')}.`,
          type: 'warning', targetRoles: ['ceo', 'admin'], targetUsers: [], readBy: [], linkTo: 'site-receipt', createdAt: serverTimestamp(),
          refCollection: 'siteDeliveries', refId: p.id,
        }).catch(() => {});
        showSuccess(`QLDA đã duyệt ${p.soPhieu}, chuyển CEO.`);
      } else if (p.trangThai === 'cho_ceo') {
        await updateDoc(doc(db, 'siteDeliveries', p.id), { trangThai: 'da_duyet', duyetCEO: { boi: tenToi, luc } });
        showSuccess(`CEO đã duyệt ${p.soPhieu}. Khối lượng đã ghi nhận vào dự án.`);
      }
      setChiTiet(null);
    } catch { showError('Không duyệt được phiếu.'); }
  };
  const tuChoi = async (p: PhieuGNCT) => {
    if (!lyDoTC.trim()) return showError('Nhập lý do từ chối.', 'Thiếu lý do');
    try {
      await updateDoc(doc(db, 'siteDeliveries', p.id), {
        trangThai: 'tu_choi', tuChoi: { boi: tenToi, luc: new Date().toLocaleString('vi-VN'), lyDo: lyDoTC.trim(), buoc: p.trangThai === 'cho_qlda' ? 'qlda' : 'ceo' },
      });
      showSuccess(`Đã từ chối ${p.soPhieu}.`);
      setChiTiet(null); setLyDoTC('');
    } catch { showError('Không cập nhật được phiếu.'); }
  };
  const duocDuyetPhieu = (p: PhieuGNCT) => (p.trangThai === 'cho_qlda' && duyetQLDACua(p)) || (p.trangThai === 'cho_ceo' && duyetCEO);

  const xuatExcel = () => {
    const rows: any[][] = [['THEO DÕI GIAO NHẬN CÔNG TRƯỜNG'], ['Dự án', `${maDuAn} — ${da?.name || ''}`], [],
      ['Mã WBS', 'Hạng mục', 'ĐVT', 'Bộ phận', 'KL WBS', 'Đã nhận', 'Còn lại'],
      ...wbs.map(w => { const n = daNhan.get(w.code) || 0; return [w.code, w.name, w.unit, timBoPhan(w.boPhan)?.ten || '', w.quantity, n, Math.round((w.quantity - n) * 1000) / 1000]; }),
      [], ['MỤC NGOÀI WBS ĐÃ DUYỆT'], ['Phiếu', 'Ngày', 'Hạng mục', 'ĐVT', 'SL', 'Lý do'],
      ...ngoaiWbsDaDuyet.map(d => [d.soPhieu, d.ngay, d.name, d.unit, d.slNhan, d.lyDo || ''])];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 12 }, { wch: 40 }, { wch: 8 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Giao nhan');
    XLSX.writeFile(wb, `Giao-nhan-cong-truong-${maDuAn}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><Truck size={22} className="text-indigo-600" /> Giao nhận công trường</h1>
          <p className="text-xs text-slate-500 mt-0.5">Nhận hàng tại công trường theo WBS đã chốt · mục ngoài WBS hoặc vượt khối lượng cần QLDA và CEO duyệt</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={maDuAn} onChange={e => setMaDuAn(e.target.value)} className={`${inputCls} md:w-72`}>
            {duAn.length === 0 && <option value="">— Chưa có dự án —</option>}
            {duAn.map(d => <option key={d.code} value={d.code}>{d.code} — {d.name}{d.wbsChot ? '' : ' (chưa chốt WBS)'}</option>)}
          </select>
          {coTheLap && (
            <button onClick={moForm} className="shrink-0 flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
              <Plus size={14} /> Lập phiếu
            </button>
          )}
        </div>
      </div>

      {choDuyet.length > 0 && (
        <div className="bg-white rounded-lg border border-amber-200 p-4">
          <p className="text-[10px] font-black text-amber-700 uppercase tracking-widest mb-2 flex items-center gap-1.5"><ShieldCheck size={13} /> Chờ bạn duyệt ({choDuyet.length})</p>
          <div className="space-y-1.5">
            {choDuyet.map(p => (
              <button key={p.id} onClick={() => { setChiTiet(p); setLyDoTC(''); }} className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-100 cursor-pointer flex items-center justify-between gap-2">
                <span className="text-sm text-slate-700"><b>{p.soPhieu}</b> · {p.projectCode} · {(p.canDuyet || []).join('; ')}</span>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_GNCT[p.trangThai][1]}`}>{NHAN_GNCT[p.trangThai][0]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {da && !da.wbsChot && (
        <div className="px-4 py-3 rounded-lg bg-amber-100 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle size={14} /> Dự án {da.code} chưa chốt WBS — chưa giao nhận theo WBS được. Quản lý dự án chốt WBS ở Dự án → BOQ.
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white rounded-lg border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-1.5"><ClipboardCheck size={14} /> Theo dõi theo WBS ({wbs.length} hạng mục)</span>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={timKiem} onChange={e => setTimKiem(e.target.value)} placeholder="Tìm mã, hạng mục" className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" />
              </div>
              <button onClick={xuatExcel} disabled={wbs.length === 0} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40">
                <Download size={12} /> Excel
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-3 py-2">Mã WBS</th><th className="px-3 py-2">Hạng mục</th><th className="px-3 py-2">Bộ phận</th>
                  <th className="px-3 py-2 text-right">KL WBS</th><th className="px-3 py-2 text-right">Đã nhận</th><th className="px-3 py-2 text-right">Còn lại</th><th className="px-3 py-2 w-32">Tiến độ</th>
                </tr>
              </thead>
              <tbody>
                {wbsLoc.map(w => {
                  const n = daNhan.get(w.code) || 0;
                  const pt = w.quantity > 0 ? Math.min(100, Math.round(n / w.quantity * 100)) : 0;
                  const bp = timBoPhan(w.boPhan);
                  return (
                    <tr key={w.code} className="border-t border-slate-100">
                      <td className="px-3 py-2 font-mono text-xs text-slate-600 whitespace-nowrap">{w.code}</td>
                      <td className="px-3 py-2 text-slate-800">{w.name}</td>
                      <td className="px-3 py-2">{bp && <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${bp.cls}`}>{bp.ten}</span>}</td>
                      <td className="px-3 py-2 text-right text-slate-600 whitespace-nowrap">{so(w.quantity)} {w.unit}</td>
                      <td className={`px-3 py-2 text-right font-bold whitespace-nowrap ${n > w.quantity ? 'text-rose-600' : 'text-slate-800'}`}>{so(n)}</td>
                      <td className="px-3 py-2 text-right text-slate-600 whitespace-nowrap">{so(Math.max(0, w.quantity - n))}</td>
                      <td className="px-3 py-2">
                        <div className="h-1.5 rounded-lg bg-slate-200 overflow-hidden"><div className={`h-full ${pt >= 100 ? 'bg-emerald-500' : 'bg-indigo-500'}`} style={{ width: `${pt}%` }} /></div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{pt}%</div>
                      </td>
                    </tr>
                  );
                })}
                {wbs.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-xs text-slate-500">Dự án chưa có WBS. Lập BOQ / WBS ở Dự án → BOQ.</td></tr>}
              </tbody>
            </table>
          </div>
          {ngoaiWbsDaDuyet.length > 0 && (
            <div className="px-4 py-3 border-t border-slate-200">
              <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mục ngoài WBS đã duyệt ({ngoaiWbsDaDuyet.length})</p>
              {ngoaiWbsDaDuyet.map((d, i) => (
                <div key={i} className="text-xs text-slate-700 py-0.5">{d.soPhieu} · {d.name} · <b>{so(d.slNhan)} {d.unit}</b>{d.lyDo ? <span className="text-slate-500"> — {d.lyDo}</span> : null}</div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase tracking-widest">Phiếu giao nhận ({phieuDuAn.length})</div>
          {loading ? <div className="p-6 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={18} /></div> : (
            <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {phieuDuAn.map(p => (
                <button key={p.id} onClick={() => { setChiTiet(p); setLyDoTC(''); }} className="w-full text-left px-4 py-3 hover:bg-slate-100 cursor-pointer">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-slate-800">{p.soPhieu}</span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_GNCT[p.trangThai][1]}`}>{NHAN_GNCT[p.trangThai][0]}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{p.ngay.split('-').reverse().join('/')} · {GIAO_TU[p.giaoTu]} · {p.dong.length} dòng · {p.taoBoi}</div>
                  {p.dong.some(d => d.tinhTrang === 'loi') && <div className="text-[11px] text-rose-600 mt-0.5">Có hàng lỗi</div>}
                </button>
              ))}
              {phieuDuAn.length === 0 && <p className="px-4 py-8 text-center text-xs text-slate-500">Chưa có phiếu giao nhận.</p>}
            </div>
          )}
        </div>
      </div>

      {/* Form lập phiếu */}
      {form && da && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => !dangLuu && setForm(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="text-base font-black text-slate-800 uppercase tracking-tight">Lập phiếu giao nhận công trường</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{da.code} — {da.name}</p>
              </div>
              <button onClick={() => setForm(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div><label className={labelCls}>Ngày nhận</label><input type="date" value={form.ngay} onChange={e => setForm({ ...form, ngay: e.target.value })} className={inputCls} /></div>
                <div><label className={labelCls}>Giao từ</label>
                  <select value={form.giaoTu} onChange={e => setForm({ ...form, giaoTu: e.target.value as any })} className={inputCls}>
                    {Object.entries(GIAO_TU).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select></div>
                <div><label className={labelCls}>Người giao</label><input value={form.nguoiGiao} onChange={e => setForm({ ...form, nguoiGiao: e.target.value })} className={inputCls} /></div>
                <div><label className={labelCls}>Biển số xe</label><input value={form.bienSo} onChange={e => setForm({ ...form, bienSo: e.target.value })} className={inputCls} /></div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="rounded-lg border border-slate-200">
                  <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Hạng mục WBS</span>
                    <button onClick={themConLai} className="text-[10px] font-black text-indigo-700 uppercase tracking-widest hover:underline cursor-pointer">Thêm tất cả còn lại</button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {wbs.map(w => {
                      const n = daNhan.get(w.code) || 0;
                      const daChon = form.dong.some(d => d.wbsCode === w.code);
                      return (
                        <button key={w.code} onClick={() => themWbs(w)} disabled={daChon}
                          className="w-full text-left px-3 py-2 hover:bg-slate-100 cursor-pointer disabled:opacity-50 disabled:cursor-default">
                          <div className="text-xs text-slate-800"><span className="font-mono text-slate-500">{w.code}</span> {w.name}</div>
                          <div className="text-[10px] text-slate-500">còn {so(Math.max(0, w.quantity - n))}/{so(w.quantity)} {w.unit}{daChon ? ' · đã chọn' : ''}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-2 space-y-2">
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-100 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">
                          <th className="px-2 py-2">Hạng mục</th><th className="px-2 py-2 text-right">Còn lại</th><th className="px-2 py-2 w-24 text-right">SL nhận</th>
                          <th className="px-2 py-2 w-24">Tình trạng</th><th className="px-2 py-2">Ghi chú</th><th className="w-8" />
                        </tr>
                      </thead>
                      <tbody>
                        {form.dong.map((d, i) => {
                          const vuot = !d.ngoaiWbs && d.slTruoc + d.slNhan > d.slWbs + 1e-9;
                          return (
                            <tr key={i} className={`border-t border-slate-100 align-top ${d.ngoaiWbs ? 'bg-amber-100' : ''}`}>
                              <td className="px-2 py-1.5">
                                {d.ngoaiWbs ? (
                                  <div className="space-y-1">
                                    <span className="text-[10px] font-black text-amber-700 uppercase tracking-widest">Ngoài WBS</span>
                                    <input value={d.name} onChange={e => suaDong(i, { name: e.target.value })} placeholder="Tên hạng mục / vật tư" className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs bg-white" />
                                    <div className="flex gap-1">
                                      <input value={d.unit} onChange={e => suaDong(i, { unit: e.target.value })} placeholder="ĐVT" className="w-16 px-2 py-1 border border-slate-200 rounded-lg text-xs bg-white" />
                                      <input value={d.lyDo || ''} onChange={e => suaDong(i, { lyDo: e.target.value })} placeholder="Lý do phát sinh *" className="flex-1 px-2 py-1 border border-slate-200 rounded-lg text-xs bg-white" />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-xs text-slate-800"><span className="font-mono text-slate-500">{d.wbsCode}</span> {d.name}<div className="text-[10px] text-slate-500">{d.unit}</div></div>
                                )}
                              </td>
                              <td className="px-2 py-1.5 text-right text-xs text-slate-600 whitespace-nowrap">{d.ngoaiWbs ? '—' : so(Math.max(0, d.slWbs - d.slTruoc))}</td>
                              <td className="px-2 py-1.5">
                                <input type="number" min={0} step="any" value={d.slNhan} onChange={e => suaDong(i, { slNhan: Number(e.target.value) || 0 })}
                                  className={`w-full px-2 py-1 border rounded-lg text-xs text-right bg-white ${vuot ? 'border-rose-400' : 'border-slate-200'}`} />
                                {vuot && <div className="text-[10px] text-rose-600 mt-0.5">Vượt WBS — cần duyệt</div>}
                              </td>
                              <td className="px-2 py-1.5">
                                <select value={d.tinhTrang} onChange={e => suaDong(i, { tinhTrang: e.target.value as any })} className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs bg-white">
                                  <option value="dat">Đạt</option><option value="loi">Lỗi / hỏng</option>
                                </select>
                              </td>
                              <td className="px-2 py-1.5"><input value={d.ghiChu} onChange={e => suaDong(i, { ghiChu: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs bg-white" /></td>
                              <td className="px-1 py-1.5"><button onClick={() => xoaDong(i)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 size={13} /></button></td>
                            </tr>
                          );
                        })}
                        {form.dong.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-xs text-slate-500">Chọn hạng mục WBS bên trái để nhận hàng.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <button onClick={themNgoaiWbs} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-amber-400 text-[11px] font-black uppercase tracking-widest text-amber-700 hover:bg-amber-100 cursor-pointer">
                    <Plus size={13} /> Thêm mục ngoài WBS (cần QLDA và CEO duyệt)
                  </button>
                </div>
              </div>

              {lyDo.length > 0 && (
                <div className="px-3 py-2 rounded-lg bg-amber-100 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  <span>Phiếu có {lyDo.join(' và ')} → gửi Quản lý dự án duyệt, sau đó CEO duyệt. Chưa duyệt xong thì chưa ghi nhận khối lượng.</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={labelCls}>Ghi chú</label><textarea value={form.ghiChu} onChange={e => setForm({ ...form, ghiChu: e.target.value })} rows={2} className={inputCls} /></div>
                <div>
                  <label className={labelCls}>Ảnh / biên bản giao nhận</label>
                  <label className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-100 cursor-pointer w-fit">
                    {dangTai > 0 ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} {dangTai > 0 ? 'Đang tải…' : 'Tải ảnh / file'}
                    <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={e => { taiTep(e.target.files); e.target.value = ''; }} />
                  </label>
                  <div className="mt-1 space-y-0.5">
                    {form.tep.map(t => (
                      <div key={t.id} className="flex items-center gap-1.5 text-xs text-slate-600"><Paperclip size={11} />
                        <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))} className="hover:text-indigo-700 cursor-pointer">{t.name}</button>
                        <button onClick={() => setForm({ ...form, tep: form.tep.filter(x => x.id !== t.id) })} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setForm(null)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu || dangTai > 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} {lyDo.length ? 'Gửi duyệt' : 'Xác nhận đã nhận'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chi tiết phiếu */}
      {chiTiet && (() => {
        const p = dsPhieu.find(x => x.id === chiTiet.id) || chiTiet;
        return (
          <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
            <div className="absolute inset-0 bg-slate-900/60" onClick={() => setChiTiet(null)} />
            <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
              <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
                <div>
                  <h3 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">{p.soPhieu}
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_GNCT[p.trangThai][1]}`}>{NHAN_GNCT[p.trangThai][0]}</span></h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{p.projectCode} · {p.ngay.split('-').reverse().join('/')} · {GIAO_TU[p.giaoTu]}{p.nguoiGiao ? ` · ${p.nguoiGiao}` : ''}{p.bienSo ? ` · ${p.bienSo}` : ''}</p>
                </div>
                <button onClick={() => setChiTiet(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
              </div>
              <div className="p-5 space-y-3">
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-slate-100 text-left text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      <th className="px-3 py-2">Hạng mục</th><th className="px-3 py-2 text-right">KL WBS</th><th className="px-3 py-2 text-right">Trước đó</th><th className="px-3 py-2 text-right">Nhận</th><th className="px-3 py-2">Tình trạng</th>
                    </tr></thead>
                    <tbody>
                      {p.dong.map((d, i) => (
                        <tr key={i} className={`border-t border-slate-100 ${d.ngoaiWbs ? 'bg-amber-100' : ''}`}>
                          <td className="px-3 py-1.5 text-xs text-slate-800">
                            {d.ngoaiWbs ? <span className="text-[10px] font-black text-amber-700 uppercase mr-1">Ngoài WBS</span> : <span className="font-mono text-slate-500 mr-1">{d.wbsCode}</span>}
                            {d.name} <span className="text-slate-500">({d.unit})</span>
                            {d.lyDo && <div className="text-[11px] text-amber-800">Lý do: {d.lyDo}</div>}
                            {d.ghiChu && <div className="text-[11px] text-slate-500">{d.ghiChu}</div>}
                          </td>
                          <td className="px-3 py-1.5 text-right text-xs text-slate-600">{d.ngoaiWbs ? '—' : so(d.slWbs)}</td>
                          <td className="px-3 py-1.5 text-right text-xs text-slate-600">{d.ngoaiWbs ? '—' : so(d.slTruoc)}</td>
                          <td className={`px-3 py-1.5 text-right text-xs font-bold ${!d.ngoaiWbs && d.slTruoc + d.slNhan > d.slWbs ? 'text-rose-600' : 'text-slate-800'}`}>{so(d.slNhan)}</td>
                          <td className="px-3 py-1.5 text-xs">{d.tinhTrang === 'loi' ? <span className="text-rose-600 font-bold">Lỗi / hỏng</span> : <span className="text-emerald-700">Đạt</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {(p.tep || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {p.tep!.map(t => (
                      <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-xs text-indigo-700 hover:bg-slate-100 cursor-pointer"><Paperclip size={11} /> {t.name}</button>
                    ))}
                  </div>
                )}
                {p.ghiChu && <p className="text-xs text-slate-600">Ghi chú: {p.ghiChu}</p>}
                <div className="rounded-lg border border-slate-200 p-3 space-y-1 text-xs text-slate-600">
                  <div>Lập: <b className="text-slate-800">{p.taoBoi}</b> · {p.taoLuc}</div>
                  {(p.canDuyet || []).length > 0 && <div className="text-amber-800">Cần duyệt vì: {(p.canDuyet || []).join('; ')}</div>}
                  {p.duyetQLDA && <div className="flex items-center gap-1 text-emerald-700"><CheckCircle2 size={12} /> QLDA duyệt: {p.duyetQLDA.boi} · {p.duyetQLDA.luc}</div>}
                  {p.duyetCEO && <div className="flex items-center gap-1 text-emerald-700"><CheckCircle2 size={12} /> CEO duyệt: {p.duyetCEO.boi} · {p.duyetCEO.luc}</div>}
                  {p.tuChoi && <div className="flex items-center gap-1 text-rose-600"><XCircle size={12} /> Từ chối ({p.tuChoi.buoc === 'qlda' ? 'QLDA' : 'CEO'}): {p.tuChoi.boi} · {p.tuChoi.lyDo}</div>}
                </div>
                {duocDuyetPhieu(p) && (
                  <div className="space-y-2">
                    <input value={lyDoTC} onChange={e => setLyDoTC(e.target.value)} placeholder="Lý do (bắt buộc khi từ chối)" className={inputCls} />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => tuChoi(p)} className="px-4 py-2.5 rounded-lg border border-rose-300 text-rose-700 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">Từ chối</button>
                      <button onClick={() => duyet(p)} className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer flex items-center gap-1.5">
                        <ShieldCheck size={14} /> {p.trangThai === 'cho_qlda' ? 'QLDA duyệt' : 'CEO duyệt'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default SiteReceiptScreen;
