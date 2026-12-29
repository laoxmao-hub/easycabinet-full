/**
 * PHÂN HỆ XƯỞNG ĐỐI TÁC — màn Đơn hàng (partner-orders) và Danh mục xưởng (partner-factories).
 * Nghiệp vụ, trạng thái và ghi dữ liệu ở lib/xuongDoiTac.ts.
 */
import {
  AlertTriangle, Boxes, Building2, Check, CheckCircle2, Download, Factory, FileDown, FileSpreadsheet, Link2, Loader2, Package, Paperclip, Pencil, Plus,
  Search, Send, Trash2, Truck, Undo2, Upload, Wallet, X, XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { CanhBaoVuotNS } from '../components/BangNganSachWBS';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { db } from '../lib/firebase';
import { useLienKet } from '../lib/lienKet';
import { useNganSachWBS, vuotTheoDong } from '../lib/nganSachWBS';
import { useQuyen } from '../lib/phanQuyen';
import { chuanBoPhan, maChaCua, tienVN } from '../lib/projectCodes';
import { moManLienKet } from '../lib/lienKet';
import { docFileDon, taiFormMauDon, xuatDonExcel, type ThongTinExcelDon } from '../lib/xuatDonXuong';
import type { ProjectEntry } from '../types';
import {
  cauKienDon, choNhanTheoPKL, congNo, daDatTheoMuc, duyetDon, ganCauKien, ghiThanhToan, homNay, huyDon, luuDon, luuXuong, nhanHangCK,
  NHAN_TT_DON, theXuongCua, thongKeDong, tienDo, tongDon, treHan, useDonXuong, useXuongDoiTac, VAI_TRO_DOI_TAC, xuongPhanHoi,
  type CKDon, type DongDon, type DonXuong, type TepDon, type TrangThaiDon, type XuongDoiTac,
} from '../lib/xuongDoiTac';

const so = (v: any) => Number(v) || 0;
const sl3 = (n: number) => (Number(n) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const inputCls = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600 bg-white';
const nhanCls = 'text-[10px] font-black text-slate-500 uppercase tracking-widest';
const nutChinh = 'flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer disabled:opacity-50';

function useNguoi() {
  const { user, userProfile, roles } = useAuth();
  const quyen = useQuyen();
  const ten = userProfile?.ten_that || user?.displayName || user?.email || '';
  const laDoiTac = roles.includes(VAI_TRO_DOI_TAC) && !quyen.toanBo;
  return { user, ten, quyen, laDoiTac, uid: user?.uid || '' };
}

/** Thanh tiến độ nhỏ */
const Thanh = ({ pt, mau, nhan }: { pt: number; mau: string; nhan: string }) => (
  <div className="flex items-center gap-1.5" title={`${nhan} ${pt}%`}>
    <span className="text-[9px] font-black text-slate-400 w-7">{nhan}</span>
    <div className="flex-1 h-1.5 rounded-lg bg-slate-200 overflow-hidden min-w-[60px]"><div className={`h-full ${mau}`} style={{ width: `${Math.min(100, pt)}%` }} /></div>
    <span className="text-[10px] font-black text-slate-600 w-8 text-right">{pt}%</span>
  </div>
);

const Khung = ({ tieuDe, onDong, children, chan, rong = true }: { tieuDe: React.ReactNode; onDong: () => void; children: React.ReactNode; chan?: React.ReactNode; rong?: boolean }) => (
  <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onDong} />
    <div className={`relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] ${rong ? 'cua-so-lon' : 'max-w-lg'}`}>
      <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">{tieuDe}</div>
        <button onClick={onDong} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-4">{children}</div>
      {chan && <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2 flex-wrap">{chan}</div>}
    </div>
  </div>
);

/** Tệp đính kèm: danh sách (bấm xem / tải) + nút tải lên */
function DsTep({ tep, onDoi, nhan = 'Tệp đính kèm' }: { tep: TepDon[]; onDoi?: (t: TepDon[]) => void; nhan?: string }) {
  const { showError } = useAlert();
  const ref = useRef<HTMLInputElement>(null);
  const [dang, setDang] = useState(false);
  const tai = async (fs: FileList | null) => {
    if (!fs || !onDoi) return;
    setDang(true);
    const moi: TepDon[] = [];
    for (const f of Array.from(fs)) {
      try { const r = await luuFileKyThuat(f); moi.push({ id: r.id, name: r.name, fileId: r.id, size: r.size }); } catch { showError(`Không tải lên được ${f.name}.`); }
    }
    onDoi([...tep, ...moi]); setDang(false);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <span className={nhanCls}>{nhan}</span>
        {onDoi && (
          <button type="button" onClick={() => ref.current?.click()} className="flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer">
            {dang ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />} Tải lên
          </button>
        )}
        <input ref={ref} type="file" multiple className="hidden" onChange={e => { tai(e.target.files); e.target.value = ''; }} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tep.length === 0 && <span className="text-[11px] text-slate-400">—</span>}
        {tep.map(t => (
          <span key={t.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-700">
            <Paperclip size={11} className="text-slate-400" />
            <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId } as any).catch(e => showError(e.message))} className="max-w-[220px] truncate hover:text-indigo-700 cursor-pointer">{t.name}</button>
            {onDoi && <button type="button" onClick={() => onDoi(tep.filter(x => x.id !== t.id))} className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ================================================================== */
/*  LẬP / SỬA ĐƠN                                                       */
/* ================================================================== */
interface DongForm { chon: boolean; wbsCode: string; maBOQ: string; ten: string; dvt: string; klBOQ: number; donGiaNS: number; boPhan: string; sl: number; donGia: number; ghiChu: string; idCu?: string }

function FormDon({ cu, dsDon, dsXuong, onDong }: { cu?: DonXuong; dsDon: DonXuong[]; dsXuong: XuongDoiTac[]; onDong: () => void }) {
  const { ten, uid } = useNguoi();
  const { showError, showSuccess } = useAlert();
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [pc, setPc] = useState(cu?.projectCode || '');
  const [xuongId, setXuongId] = useState(cu?.xuongId || '');
  const [hanGiao, setHanGiao] = useState(cu?.hanGiao || '');
  const [noiGiao, setNoiGiao] = useState<'kho' | 'cong_truong'>(cu?.noiGiao || 'cong_truong');
  const [diaChiGiao, setDiaChiGiao] = useState(cu?.diaChiGiao || '');
  const [vat, setVat] = useState(cu?.vat ?? 8);
  const [tamUngPT, setTamUngPT] = useState(cu?.tamUngPT ?? 30);
  const [dieuKhoan, setDieuKhoan] = useState(cu?.dieuKhoan || 'Sản phẩm hoàn chỉnh, đóng gói theo từng mục BOQ, dán nhãn mã mục / số kiện. Bảo hành 24 tháng.');
  const [ghiChu, setGhiChu] = useState(cu?.ghiChu || '');
  const [tep, setTep] = useState<TepDon[]>(cu?.tep || []);
  const [dong, setDong] = useState<DongForm[]>([]);
  const [chiNhaMay, setChiNhaMay] = useState(true);
  const [lyDoVuot, setLyDoVuot] = useState(cu?.lyDoVuotNS || '');
  const [dangLuu, setDangLuu] = useState(false);

  useEffect(() => onSnapshot(collection(db, 'projectConfigs'), s => setDuAn(s.docs.map(d => d.data() as any)
    .filter(d => d.projectCode && !d.isCompleted).map(d => ({ code: d.projectCode, name: d.projectName || d.projectCode }))
    .sort((a, b) => a.code.localeCompare(b.code)))), []);

  // Mục BOQ lá của dự án + số đã đặt xưởng ở đơn khác
  useEffect(() => {
    if (!pc) { setDong([]); return; }
    let huy = false;
    getDocs(query(collection(db, 'projectBOQ'), where('projectCode', '==', pc))).then(s => {
      if (huy) return;
      const boq = s.docs.map(d => d.data() as any).filter(b => b.code);
      const cha = new Set(boq.map(b => maChaCua(String(b.code))).filter(Boolean));
      const la = boq.filter(b => !cha.has(String(b.code))).sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
      setDong(la.map(b => {
        const x = cu?.projectCode === pc ? cu.dong.find(y => y.wbsCode === String(b.code)) : undefined;
        return {
          chon: !!x, wbsCode: String(b.code), maBOQ: String(b.maBOQ || b.code), ten: String(b.name || ''), dvt: String(b.unit || ''),
          klBOQ: so(b.quantity), donGiaNS: b.hangBu ? 0 : so(b.unitPrice), boPhan: chuanBoPhan(b.boPhan),
          sl: x ? so(x.sl) : 0, donGia: x ? so(x.donGia) : 0, ghiChu: x?.ghiChu || '', idCu: x?.id,
        };
      }));
    });
    return () => { huy = true; };
  }, [pc]); // eslint-disable-line react-hooks/exhaustive-deps

  const daDat = useMemo(() => (pc ? daDatTheoMuc(dsDon, pc, cu?.id) : new Map<string, number>()), [dsDon, pc, cu?.id]);
  const hien = dong.map((d, i) => ({ d, i })).filter(({ d }) => d.chon || !chiNhaMay || d.boPhan === 'nha_may');
  const chon = dong.filter(d => d.chon && d.sl > 0);
  const tong = chon.reduce((a, d) => a + d.sl * d.donGia, 0);
  const { kq: nsKq } = useNganSachWBS(pc || undefined);
  /**
   * Ngân sách: (1) từng mục BOQ đặt xưởng — đơn xưởng khác cùng mục + đơn này so với KL × đơn giá BOQ của mục;
   * (2) chung theo lib/nganSachWBS — mục Công trường theo mục, mục Nhà máy theo tổng Nhà máy (gồm cả mua vật tư BOM).
   */
  const vuotNS = useMemo(() => {
    const theoMuc = chon.filter(d => d.boPhan === 'nha_may').flatMap(d => {
      const ns = Math.round(d.klBOQ * d.donGiaNS);
      const khac = dsDon.filter(x => x.projectCode === pc && x.id !== cu?.id && !['huy', 'xuong_tu_choi', 'nhap', 'tra_lai'].includes(x.trangThai))
        .reduce((a, x) => a + x.dong.filter(y => y.wbsCode === d.wbsCode).reduce((b, y) => b + so(y.sl) * so(y.donGia), 0), 0);
      const tien = Math.round(d.sl * d.donGia);
      return khac + tien > ns ? [{ code: d.wbsCode, name: d.ten, nganSach: ns, daCam: Math.round(khac), phieuNay: tien, vuot: Math.round(khac + tien - ns) }] : [];
    });
    const chung = vuotTheoDong(nsKq, pc, chon.map(d => ({ d: { wbsCode: d.wbsCode }, tien: d.sl * d.donGia })), cu?.id);
    return [...theoMuc, ...chung.filter(v => !theoMuc.some(t => t.code === v.code))];
  }, [nsKq, pc, chon, cu?.id, dsDon]); // eslint-disable-line react-hooks/exhaustive-deps
  const sua = (i: number, p: Partial<DongForm>) => setDong(x => x.map((d, k) => (k === i ? { ...d, ...p } : d)));
  const xuong = dsXuong.find(x => x.id === xuongId);

  /* Excel: form mẫu (mục BOQ đang hiện), nhập lại theo Mã WBS, xuất đơn đang lập */
  const fileRef = useRef<HTMLInputElement>(null);
  const ttExcel = (): ThongTinExcelDon => ({
    soDon: cu?.soDon, projectCode: pc, projectName: duAn.find(x => x.code === pc)?.name, xuongTen: xuong ? `${xuong.ma} — ${xuong.ten}` : '',
    hanGiao, noiGiao: noiGiao === 'kho' ? 'Kho nhà máy' : 'Công trường', diaChiGiao, vat: so(vat), tamUngPT: so(tamUngPT), dieuKhoan, ghiChu, lapBoi: ten,
  });
  const dongExcel = (d: DongForm) => ({ wbsCode: d.wbsCode, maBOQ: d.maBOQ, ten: d.ten, dvt: d.dvt, klBOQ: d.klBOQ, daDat: daDat.get(d.wbsCode) || 0, donGiaNS: d.donGiaNS, sl: d.chon ? d.sl : 0, donGia: d.chon ? d.donGia : 0, ghiChu: d.chon ? d.ghiChu : '' });
  const taiMau = () => taiFormMauDon(ttExcel(), hien.map(({ d }) => dongExcel(d)));
  const xuatExcel = () => { if (!chon.length) return showError('Chưa có mục nào được chọn để xuất.'); xuatDonExcel(ttExcel(), chon.map(dongExcel)); };
  const nhapExcel = async (f?: File) => {
    if (!f) return;
    try {
      const m = await docFileDon(f);
      const la: string[] = [];
      setDong(x => x.map(d => { const r = m.get(d.wbsCode); if (!r) return d;
        return r.sl > 0 ? { ...d, chon: true, sl: r.sl, donGia: r.donGia || d.donGia, ghiChu: r.ghiChu || d.ghiChu } : { ...d, chon: false, sl: 0 }; }));
      m.forEach((r, w) => { if (r.sl > 0 && !dong.some(d => d.wbsCode === w)) la.push(w); });
      if (la.length) setChiNhaMay(false);
      const daChon = [...m.values()].filter(r => r.sl > 0).length;
      if (!daChon) return showError('File không có dòng nào có SL đặt > 0.');
      la.length ? showError(`Đã nhập ${daChon - la.length} mục. Không thấy trong BOQ dự án ${pc}: ${la.join(', ')}.`, 'Nhập Excel')
        : showSuccess(`Đã nhập ${daChon} mục từ Excel — kiểm tra lại SL, đơn giá trước khi trình.`);
    } catch (e: any) { showError(e?.message || 'Không đọc được file Excel.'); }
  };

  const luu = async (trinh: boolean) => {
    if (!pc) return showError('Chọn dự án.');
    if (!xuong) return showError('Chọn xưởng đối tác.');
    if (!chon.length) return showError('Tích chọn mục BOQ và nhập số lượng đặt.');
    if (trinh) {
      if (!hanGiao) return showError('Nhập hạn giao.');
      if (chon.some(d => !d.donGia)) return showError('Nhập đơn giá đặt cho mọi mục.');
      if (vuotNS.length && !lyDoVuot.trim()) return showError('Đơn vượt ngân sách BOQ — ghi lý do vượt ngân sách trước khi trình.', 'Vượt ngân sách');
    }
    setDangLuu(true);
    try {
      const dongDon: DongDon[] = chon.map((d, k) => {
        return { id: d.idCu || `d${k + 1}_${Date.now().toString(36)}`, wbsCode: d.wbsCode, maBOQ: d.maBOQ, ten: d.ten, dvt: d.dvt, sl: d.sl, donGia: d.donGia, ghiChu: d.ghiChu };
      });
      await luuDon({
        id: cu?.id, trinh, nguoi: { uid, ten }, dsDon,
        du: {
          projectCode: pc, projectName: duAn.find(x => x.code === pc)?.name || pc, xuongId: xuong.id, xuongTen: xuong.ten,
          dong: dongDon, hanGiao, noiGiao, diaChiGiao, vat: so(vat), tamUngPT: so(tamUngPT), dieuKhoan, ghiChu, tep,
          vuotNS, lyDoVuotNS: vuotNS.length ? lyDoVuot.trim() : '',
        },
      });
      showSuccess(trinh ? 'Đã trình CEO duyệt đơn.' : 'Đã lưu nháp đơn.');
      onDong();
    } catch (e) { console.error(e); showError('Không lưu được đơn.'); } finally { setDangLuu(false); }
  };

  return (
    <Khung onDong={onDong}
      tieuDe={<><h2 className="text-base font-black text-slate-800">{cu ? `Sửa đơn ${cu.soDon}` : 'Lập đơn đặt xưởng đối tác'}</h2>
        <p className="text-[11px] text-slate-500">Sản phẩm hoàn chỉnh, đóng gói theo mục BOQ. Trình CEO duyệt rồi đơn mới gửi xưởng.</p></>}
      chan={<>
        <span className="mr-auto text-sm font-black text-slate-800">{`Tổng: ${tienVN(tong)} đ · ${chon.length} mục (chưa VAT)`}</span>
        <button onClick={onDong} className={`${nutChinh} border border-slate-200 text-slate-600 hover:bg-slate-100`}>Huỷ</button>
        <button onClick={() => luu(false)} disabled={dangLuu} className={`${nutChinh} border border-indigo-600 text-indigo-700 hover:bg-indigo-100`}>Lưu nháp</button>
        <button onClick={() => luu(true)} disabled={dangLuu} data-trinh-don className={`${nutChinh} bg-indigo-600 text-white hover:bg-indigo-700`}>{dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Trình CEO duyệt</button>
      </>}>
      {cu?.trangThai === 'tra_lai' && cu.lyDoTraLai && <div className="p-3 rounded-lg bg-rose-100 border border-rose-200 text-xs text-rose-800"><b>CEO trả lại:</b> {cu.lyDoTraLai}</div>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="flex flex-col gap-1"><span className={nhanCls}>Dự án</span>
          <select value={pc} onChange={e => setPc(e.target.value)} disabled={!!cu} className={inputCls} data-chon-du-an>
            <option value="">-- Chọn dự án --</option>
            {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
          </select></label>
        <label className="flex flex-col gap-1"><span className={nhanCls}>Xưởng đối tác</span>
          <select value={xuongId} onChange={e => setXuongId(e.target.value)} className={inputCls} data-chon-xuong>
            <option value="">-- Chọn xưởng --</option>
            {dsXuong.filter(x => x.trangThai !== 'ngung' || x.id === xuongId).map(x => <option key={x.id} value={x.id}>{x.ma} — {x.ten}</option>)}
          </select></label>
        <label className="flex flex-col gap-1"><span className={nhanCls}>Hạn giao</span><input type="date" value={hanGiao} min={homNay()} onChange={e => setHanGiao(e.target.value)} className={inputCls} data-han-giao /></label>
        <label className="flex flex-col gap-1"><span className={nhanCls}>Nơi giao</span>
          <select value={noiGiao} onChange={e => setNoiGiao(e.target.value as any)} className={inputCls}>
            <option value="cong_truong">Công trường</option><option value="kho">Kho nhà máy</option>
          </select></label>
        <label className="flex flex-col gap-1 col-span-2"><span className={nhanCls}>Địa chỉ giao</span><input value={diaChiGiao} onChange={e => setDiaChiGiao(e.target.value)} className={inputCls} placeholder="Địa chỉ, người nhận, SĐT…" /></label>
        <label className="flex flex-col gap-1"><span className={nhanCls}>VAT (%)</span><input type="number" value={vat} onChange={e => setVat(Number(e.target.value))} className={inputCls} /></label>
        <label className="flex flex-col gap-1"><span className={nhanCls}>Tạm ứng (%)</span><input type="number" value={tamUngPT} onChange={e => setTamUngPT(Number(e.target.value))} className={inputCls} /></label>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <span className={nhanCls}>Mục BOQ đặt xưởng</span>
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
          <input type="checkbox" checked={chiNhaMay} onChange={e => setChiNhaMay(e.target.checked)} /> Chỉ mục phân bổ Nhà máy
        </label>
        {xuong?.nangLuc && <span className="text-[11px] text-slate-500">{`Năng lực xưởng: ${xuong.nangLuc}`}</span>}
        <div className="ml-auto flex items-center gap-2 flex-wrap" data-excel-don>
          <button type="button" onClick={taiMau} data-tai-mau-don title={pc ? 'Form Excel có sẵn các mục BOQ đang hiện — điền SL đặt, đơn giá rồi nhập lại' : 'Chọn dự án để form có sẵn mục BOQ'}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"><FileDown size={13} /> Tải form mẫu</button>
          <button type="button" onClick={() => (pc ? fileRef.current?.click() : showError('Chọn dự án trước khi nhập Excel.'))} data-nhap-excel-don
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"><Upload size={13} /> Nhập Excel</button>
          <button type="button" onClick={xuatExcel} data-xuat-excel-don
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"><FileSpreadsheet size={13} /> Xuất Excel</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" data-input-excel-don onChange={e => { nhapExcel(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>
      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left min-w-[1000px]">
          <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
            <tr>
              <th className="px-3 py-2 w-8"></th><th className="px-3 py-2">Mã WBS</th><th className="px-3 py-2">Tên sản phẩm / công việc</th><th className="px-3 py-2">ĐVT</th>
              <th className="px-3 py-2 text-right">KL BOQ</th><th className="px-3 py-2 text-right">Đã đặt</th><th className="px-3 py-2 text-right">ĐG ngân sách</th>
              <th className="px-3 py-2 text-right w-28">SL đặt</th><th className="px-3 py-2 text-right w-36">Đơn giá đặt</th><th className="px-3 py-2 text-right">Thành tiền</th><th className="px-3 py-2">Ghi chú</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!pc && <tr><td colSpan={11} className="px-3 py-6 text-center text-[11px] text-slate-400">Chọn dự án để hiện các mục BOQ.</td></tr>}
            {pc && !hien.length && <tr><td colSpan={11} className="px-3 py-6 text-center text-[11px] text-slate-400">Không có mục BOQ phù hợp — bỏ lọc "Chỉ mục phân bổ Nhà máy" để xem tất cả.</td></tr>}
            {hien.map(({ d, i }) => {
              const da = daDat.get(d.wbsCode) || 0;
              const con = Math.max(0, d.klBOQ - da);
              const vuotKL = d.chon && d.sl > con + 1e-9;
              return (
                <tr key={d.wbsCode} className={d.chon ? 'bg-indigo-100' : ''} data-dong-boq={d.wbsCode}>
                  <td className="px-3 py-1.5"><input type="checkbox" checked={d.chon} onChange={e => sua(i, { chon: e.target.checked, sl: e.target.checked && !d.sl ? con : d.sl })} className="cursor-pointer" /></td>
                  <td className="px-3 py-1.5 text-xs font-black text-slate-700">{d.wbsCode}</td>
                  <td className="px-3 py-1.5 text-xs text-slate-700">{d.ten}{d.boPhan !== 'nha_may' && <span className="ml-1.5 text-[9px] font-black px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-700">CT</span>}</td>
                  <td className="px-3 py-1.5 text-xs text-slate-500">{d.dvt}</td>
                  <td className="px-3 py-1.5 text-xs text-right">{sl3(d.klBOQ)}</td>
                  <td className="px-3 py-1.5 text-xs text-right text-slate-500">{da ? sl3(da) : '—'}</td>
                  <td className="px-3 py-1.5 text-xs text-right text-slate-500">{tienVN(d.donGiaNS)}</td>
                  <td className="px-3 py-1.5"><input type="number" min={0} value={d.sl || ''} disabled={!d.chon} onChange={e => sua(i, { sl: Number(e.target.value) })} title={vuotKL ? `Vượt KL còn lại ${sl3(con)}` : ''}
                    className={`w-full px-2 py-1 border rounded-lg text-xs text-right outline-none ${vuotKL ? 'border-rose-400 text-rose-700' : 'border-slate-200'}`} /></td>
                  <td className="px-3 py-1.5"><input type="number" min={0} value={d.donGia || ''} disabled={!d.chon} onChange={e => sua(i, { donGia: Number(e.target.value) })}
                    className={`w-full px-2 py-1 border rounded-lg text-xs text-right outline-none ${d.chon && d.donGiaNS && d.donGia > d.donGiaNS ? 'border-amber-400' : 'border-slate-200'}`} /></td>
                  <td className="px-3 py-1.5 text-xs text-right font-bold">{d.chon ? tienVN(d.sl * d.donGia) : ''}</td>
                  <td className="px-3 py-1.5"><input value={d.ghiChu} disabled={!d.chon} onChange={e => sua(i, { ghiChu: e.target.value })} className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs outline-none" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <CanhBaoVuotNS vuot={vuotNS} lyDo={lyDoVuot} onLyDo={setLyDoVuot} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1"><span className={nhanCls}>Điều khoản (đóng gói, bảo hành, thanh toán)</span><textarea rows={3} value={dieuKhoan} onChange={e => setDieuKhoan(e.target.value)} className={inputCls} /></label>
        <label className="flex flex-col gap-1"><span className={nhanCls}>Ghi chú</span><textarea rows={3} value={ghiChu} onChange={e => setGhiChu(e.target.value)} className={inputCls} /></label>
      </div>
      <DsTep tep={tep} onDoi={setTep} nhan="Bản vẽ, BOQ chi tiết, spec" />
    </Khung>
  );
}

/* ================================================================== */
/*  CHI TIẾT ĐƠN                                                        */
/* ================================================================== */
type HanhDong = null | 'tra_lai' | 'huy' | 'tu_choi' | 'nhan_don' | 'thanh_toan' | { nhan: string };

/** Chọn cấu kiện của dự án để gán vào một mục của đơn */
function GanCauKien({ d, entries, onDong }: { d: DonXuong; entries: ProjectEntry[]; onDong: () => void }) {
  const { ten } = useNguoi();
  const { showError, showSuccess } = useAlert();
  const [dongId, setDongId] = useState(d.dong[0]?.id || '');
  const [tim, setTim] = useState('');
  const [cum, setCum] = useState('');
  const [chon, setChon] = useState<Set<string>>(new Set());
  const [dang, setDang] = useState(false);
  const ds = entries.filter(e => e.projectCode === d.projectCode && !e.isChild && !String(e.id).startsWith('completed-') && e.moduleCode);
  const dsCum = [...new Set(ds.map(e => e.cluster).filter(Boolean))].sort();
  const hien = ds.filter(e => (!cum || e.cluster === cum)
    && (!tim || `${e.moduleCode} ${e.displayName || ''} ${e.cluster} ${e.area || ''} ${e.classification || ''}`.toLowerCase().includes(tim.toLowerCase())));
  const ranh = (e: ProjectEntry) => !theXuongCua(e) || theXuongCua(e)!.donId === d.id;
  const dong = d.dong.find(x => x.id === dongId);
  const gan = async () => {
    const ck = ds.filter(e => chon.has(e.id));
    if (!dong) return showError('Chọn mục BOQ.');
    if (!ck.length) return showError('Tích chọn cấu kiện.');
    setDang(true);
    try {
      await ganCauKien(entries, ck, { id: d.xuongId, ten: d.xuongTen, donId: d.id, soDon: d.soDon, dongId }, d, ten);
      showSuccess(`Đã gán ${ck.length} cấu kiện vào mục ${dong.wbsCode}.`); onDong();
    } catch (e) { console.error(e); showError('Không gán được cấu kiện.'); } finally { setDang(false); }
  };
  return (
    <Khung onDong={onDong}
      tieuDe={<><h2 className="text-base font-black text-slate-800">{`Gán cấu kiện · ${d.soDon}`}</h2>
        <p className="text-[11px] text-slate-500">{`Cấu kiện của dự án ${d.projectCode} (Lệnh sản xuất / Excel / 3D). Xưởng in tem QR, đóng gói, lên hàng các cấu kiện này như xưởng mình.`}</p></>}
      chan={<>
        <select value={dongId} onChange={e => setDongId(e.target.value)} className="mr-auto px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white" data-chon-muc>
          {d.dong.map(x => <option key={x.id} value={x.id}>{`Vào mục ${x.wbsCode} — ${x.ten}`}</option>)}
        </select>
        <button onClick={onDong} className={`${nutChinh} border border-slate-200 text-slate-600 hover:bg-slate-100`}>Huỷ</button>
        <button onClick={gan} disabled={dang} data-gan className={`${nutChinh} bg-indigo-600 text-white hover:bg-indigo-700`}>{dang ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />} {`Gán ${chon.size} cấu kiện`}</button>
      </>}>
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm mã cấu kiện, cụm, khu vực…" className={`${inputCls} pl-9`} />
        </div>
        <select value={cum} onChange={e => setCum(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
          <option value="">Mọi cụm</option>{dsCum.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <button onClick={() => setChon(new Set(hien.filter(ranh).map(e => e.id)))} className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer">Chọn tất cả đang lọc</button>
        <button onClick={() => setChon(new Set())} className="text-[11px] font-bold text-slate-500 hover:text-slate-700 cursor-pointer">Bỏ chọn</button>
      </div>
      <div className="border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left min-w-[900px]">
          <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
            <tr><th className="px-3 py-2 w-8"></th><th className="px-3 py-2">Mã cấu kiện</th><th className="px-3 py-2">Cụm</th><th className="px-3 py-2">Khu vực</th><th className="px-3 py-2">Phân loại</th><th className="px-3 py-2">Vật liệu</th><th className="px-3 py-2 text-right">SL</th><th className="px-3 py-2">Đang thuộc</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!hien.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-[11px] text-slate-400">Dự án chưa có cấu kiện — nhập cấu kiện ở Lệnh sản xuất / Kỹ thuật như dự án làm tại xưởng mình.</td></tr>}
            {hien.map(e => {
              const t = theXuongCua(e); const r = ranh(e);
              return (
                <tr key={e.id} className={`text-xs ${r ? 'text-slate-700' : 'text-slate-400'}`} data-ck={e.moduleCode}>
                  <td className="px-3 py-1.5"><input type="checkbox" disabled={!r} checked={chon.has(e.id)} onChange={ev => setChon(p => { const n = new Set(p); ev.target.checked ? n.add(e.id) : n.delete(e.id); return n; })} className="cursor-pointer" /></td>
                  <td className="px-3 py-1.5 font-black">{e.displayName || e.moduleCode}</td>
                  <td className="px-3 py-1.5">{e.cluster}</td><td className="px-3 py-1.5">{e.area || '—'}</td><td className="px-3 py-1.5">{e.classification || '—'}</td>
                  <td className="px-3 py-1.5">{e.material || '—'}</td><td className="px-3 py-1.5 text-right">{e.quantity}</td>
                  <td className="px-3 py-1.5">{t ? (t.donId === d.id ? `Mục ${d.dong.find(x => x.id === t.dongId)?.wbsCode || ''}` : `${t.ten} · ${t.soDon}`) : 'Xưởng mình'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Khung>
  );
}

function ChiTietDon({ d, xuong, entries, onDong, onSua }: { d: DonXuong; xuong?: XuongDoiTac; entries: ProjectEntry[]; onDong: () => void; onSua: () => void }) {
  const { ten, uid, quyen, laDoiTac } = useNguoi();
  const { showError, showSuccess } = useAlert();
  const [hd, setHd] = useState<HanhDong>(null);
  const [dang, setDang] = useState(false);
  const [txt, setTxt] = useState('');
  const [ngay, setNgay] = useState('');
  const [moGan, setMoGan] = useState(false);
  const [kqNhan, setKqNhan] = useState<Record<string, 'dat' | 'loi'>>({});
  const [tepNhan, setTepNhan] = useState<TepDon[]>([]);
  const [ttForm, setTtForm] = useState({ ngay: homNay(), soTien: 0, ghiChu: '' });

  const laXuongNay = !!xuong && (xuong.taiKhoan || []).some(t => t.uid === uid);
  const xuongLam = laXuongNay || quyen.toanBo;
  const ben = !laDoiTac;
  const cks = useMemo(() => cauKienDon(d, entries), [d, entries]);
  const tk = thongKeDong(d, cks);
  const td = tienDo(d, cks);
  const cn = congNo(d, cks);
  const choNhan = choNhanTheoPKL(cks);
  const tong = tongDon(d);
  const tre = treHan(d);
  const tt = NHAN_TT_DON[d.trangThai];
  const ganDuoc = ben && quyen.duocDuyet('lap_don_xdt') && ['nhap', 'tra_lai', 'cho_duyet', 'cho_xuong', 'dang_sx'].includes(d.trangThai);

  const chay = async (f: () => Promise<void>, ok: string) => {
    setDang(true);
    try { await f(); showSuccess(ok); setHd(null); setTxt(''); } catch (e) { console.error(e); showError('Không lưu được.'); } finally { setDang(false); }
  };
  const moHD = (h: HanhDong) => {
    setHd(h); setTxt(''); setNgay(d.hanGiao);
    if (h && typeof h === 'object') { setKqNhan(Object.fromEntries((choNhan.get(h.nhan) || []).map(c => [c.key, 'dat' as const]))); setTepNhan([]); }
  };
  const den = (tab: string) => moManLienKet(tab);

  const nut = (nhan: string, onClick: () => void, cls: string, icon: React.ReactNode, data?: string) => (
    <button onClick={onClick} data-hd={data} className={`${nutChinh} ${cls}`}>{icon} {nhan}</button>
  );
  const nutHD: React.ReactNode[] = [];
  if (ben && ['nhap', 'tra_lai'].includes(d.trangThai) && (d.lapUid === uid || quyen.duocDuyet('lap_don_xdt'))) nutHD.push(nut('Sửa / trình lại', onSua, 'bg-indigo-600 text-white hover:bg-indigo-700', <Pencil size={14} />, 'sua'));
  if (ben && d.trangThai === 'cho_duyet' && quyen.duocDuyet('duyet_don_xdt')) {
    nutHD.push(nut('Trả lại', () => moHD('tra_lai'), 'border border-rose-200 text-rose-600 hover:bg-rose-100', <Undo2 size={14} />, 'tra-lai'));
    nutHD.push(nut('Duyệt & gửi xưởng', () => chay(() => duyetDon(d, ten, true, '', xuong), `Đã duyệt, gửi ${d.xuongTen}.`), 'bg-emerald-600 text-white hover:bg-emerald-700', <CheckCircle2 size={14} />, 'duyet'));
  }
  if (xuongLam && d.trangThai === 'cho_xuong') {
    nutHD.push(nut('Từ chối', () => moHD('tu_choi'), 'border border-rose-200 text-rose-600 hover:bg-rose-100', <XCircle size={14} />, 'tu-choi'));
    nutHD.push(nut('Nhận đơn', () => moHD('nhan_don'), 'bg-emerald-600 text-white hover:bg-emerald-700', <Check size={14} />, 'nhan-don'));
  }
  if (d.trangThai === 'dang_sx' && cks.length) {
    nutHD.push(nut('Quản lý sản xuất · hồ sơ · QC · tem', () => den('partner-production'), 'border border-slate-200 text-slate-600 hover:bg-slate-100', <Boxes size={14} />, 'mo-ck'));
    nutHD.push(nut('Đóng gói', () => den('packing'), 'border border-slate-200 text-slate-600 hover:bg-slate-100', <Package size={14} />, 'mo-dong-goi'));
    nutHD.push(nut('Lên hàng', () => den('loading'), 'border border-slate-200 text-slate-600 hover:bg-slate-100', <Truck size={14} />, 'mo-len-hang'));
  }
  if (ben && ['nhap', 'tra_lai', 'cho_duyet', 'cho_xuong', 'xuong_tu_choi'].includes(d.trangThai) && (d.lapUid === uid || quyen.duocDuyet('lap_don_xdt') || quyen.duocDuyet('duyet_don_xdt')))
    nutHD.push(nut('Huỷ đơn', () => moHD('huy'), 'border border-slate-200 text-slate-500 hover:bg-slate-100', <Trash2 size={14} />, 'huy'));

  const o = (nhan: string, gt: React.ReactNode) => <div><div className={nhanCls}>{nhan}</div><div className="text-sm font-bold text-slate-800">{gt || '—'}</div></div>;
  const ckTheoDong = (dongId: string) => {
    const m = new Map<string, { e: ProjectEntry; ds: CKDon[] }>();
    cks.filter(c => c.dongId === dongId).forEach(c => { const r = m.get(c.entry.id) || { e: c.entry, ds: [] }; r.ds.push(c); m.set(c.entry.id, r); });
    return [...m.values()];
  };

  return (
    <Khung onDong={onDong}
      tieuDe={<div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-base font-black text-slate-800">{d.soDon}</h2>
        <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${tt.cls}`}>{tt.ten}</span>
        {tre && <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">Trễ hạn</span>}
        <span className="text-xs text-slate-500">{d.xuongTen} · {d.projectCode} — {d.projectName}</span>
      </div>}
      chan={<>
        <button onClick={() => xuatDonExcel({
          soDon: d.soDon, trangThai: tt.ten, projectCode: d.projectCode, projectName: d.projectName, xuongTen: d.xuongTen, hanGiao: d.hanGiao,
          noiGiao: d.noiGiao === 'kho' ? 'Kho nhà máy' : 'Công trường', diaChiGiao: d.diaChiGiao, vat: d.vat, tamUngPT: d.tamUngPT,
          dieuKhoan: d.dieuKhoan, ghiChu: d.ghiChu, lapBoi: d.lapBoi, duyetBoi: d.duyet?.boi,
        }, d.dong.map(x => ({ wbsCode: x.wbsCode, maBOQ: x.maBOQ, ten: x.ten, dvt: x.dvt, sl: so(x.sl), donGia: so(x.donGia), ghiChu: x.ghiChu })))}
          data-xuat-excel-chi-tiet className={`${nutChinh} mr-auto border border-emerald-600 text-emerald-700 hover:bg-emerald-100`}><Download size={14} /> Xuất Excel</button>
        {nutHD}
      </>}>
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-x-6 gap-y-3">
        {o('Hạn giao', d.hanGiao)}
        {o('Xưởng cam kết', d.xuongNhan?.hanCamKet)}
        {o('Nơi giao', `${d.noiGiao === 'kho' ? 'Kho nhà máy' : 'Công trường'}${d.diaChiGiao ? ` · ${d.diaChiGiao}` : ''}`)}
        {o('Giá trị (chưa VAT)', `${tienVN(tong)} đ`)}
        {o('Lập', `${d.lapBoi} · ${d.lapLuc ? new Date(d.lapLuc).toLocaleDateString('vi-VN') : ''}`)}
        {o('CEO duyệt', d.duyet ? `${d.duyet.boi} · ${new Date(d.duyet.luc).toLocaleDateString('vi-VN')}` : '')}
      </div>
      {d.trangThai === 'tra_lai' && d.lyDoTraLai && <div className="p-3 rounded-lg bg-rose-100 border border-rose-200 text-xs text-rose-800"><b>Trả lại:</b> {d.lyDoTraLai}</div>}
      {d.trangThai === 'xuong_tu_choi' && <div className="p-3 rounded-lg bg-rose-100 border border-rose-200 text-xs text-rose-800"><b>Xưởng từ chối:</b> {d.lyDoTuChoi}</div>}
      {ben && !!d.vuotNS?.length && <CanhBaoVuotNS vuot={d.vuotNS} lyDo={d.lyDoVuotNS} />}
      {['cho_xuong', 'dang_sx'].includes(d.trangThai) && td.chuaGan > 0 && (
        <div className="p-3 rounded-lg bg-amber-100 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="flex-1">{`${td.chuaGan} mục chưa gán cấu kiện — xưởng chưa in tem / đóng gói được, và mục đó chưa tính nghiệm thu.`}</span>
          {ganDuoc && <button onClick={() => setMoGan(true)} className="font-black underline cursor-pointer">Gán cấu kiện</button>}
        </div>
      )}

      {hd && (
        <div className="p-4 rounded-lg border border-indigo-200 bg-indigo-100 flex flex-col gap-3" data-hop-hd>
          {(hd === 'tra_lai' || hd === 'huy' || hd === 'tu_choi') && (<>
            <span className={nhanCls}>{hd === 'tra_lai' ? 'Ý kiến trả lại' : hd === 'huy' ? 'Lý do huỷ' : 'Lý do từ chối'}</span>
            <textarea rows={2} value={txt} onChange={e => setTxt(e.target.value)} className={inputCls} data-ly-do />
            <div className="flex justify-end gap-2">
              <button onClick={() => setHd(null)} className={`${nutChinh} border border-slate-200 text-slate-600 bg-white hover:bg-slate-100`}>Thôi</button>
              <button disabled={dang} data-xac-nhan onClick={() => { if (!txt.trim()) return showError('Nhập lý do.');
                if (hd === 'tra_lai') chay(() => duyetDon(d, ten, false, txt.trim(), xuong), 'Đã trả lại đơn.');
                else if (hd === 'huy') chay(() => huyDon(d, ten, txt.trim()), 'Đã huỷ đơn.');
                else chay(() => xuongPhanHoi(d, ten, false, { ghiChu: txt.trim() }), 'Đã từ chối đơn.'); }}
                className={`${nutChinh} bg-rose-600 text-white hover:bg-rose-700`}>Xác nhận</button>
            </div>
          </>)}
          {hd === 'nhan_don' && (<>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1"><span className={nhanCls}>Cam kết ngày giao</span><input type="date" value={ngay} onChange={e => setNgay(e.target.value)} className={inputCls} data-cam-ket /></label>
              <label className="flex flex-col gap-1 lg:col-span-2"><span className={nhanCls}>Ghi chú</span><input value={txt} onChange={e => setTxt(e.target.value)} className={inputCls} /></label>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setHd(null)} className={`${nutChinh} border border-slate-200 text-slate-600 bg-white hover:bg-slate-100`}>Thôi</button>
              <button disabled={dang} data-xac-nhan onClick={() => chay(() => xuongPhanHoi(d, ten, true, { hanCamKet: ngay || d.hanGiao, ghiChu: txt.trim() }), 'Đã nhận đơn.')} className={`${nutChinh} bg-emerald-600 text-white hover:bg-emerald-700`}><Check size={14} /> Nhận đơn</button>
            </div>
          </>)}
          {hd && typeof hd === 'object' && (() => {
            const ds = choNhan.get(hd.nhan) || [];
            const soLoi = Object.values(kqNhan).filter(v => v === 'loi').length;
            return (<>
              <span className={nhanCls}>{`Nhận hàng phiếu ${hd.nhan} · ${ds.length} cấu kiện — bấm vào cấu kiện lỗi`}</span>
              <div className="flex flex-wrap gap-1.5 bg-white rounded-lg p-2 border border-slate-200 max-h-64 overflow-y-auto">
                {ds.map(c => {
                  const loi = kqNhan[c.key] === 'loi';
                  return (
                    <button key={c.key} type="button" data-nhan-ck={`${c.entry.moduleCode}#${c.idx}`} onClick={() => setKqNhan(p => ({ ...p, [c.key]: loi ? 'dat' : 'loi' }))}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${loi ? 'bg-rose-100 border-rose-300 text-rose-700' : 'bg-emerald-100 border-emerald-200 text-emerald-800'}`}>
                      {loi ? <XCircle size={11} className="inline mr-1" /> : <Check size={11} className="inline mr-1" />}{`${c.entry.displayName || c.entry.moduleCode} #${c.idx}`}
                    </button>
                  );
                })}
              </div>
              <label className="flex flex-col gap-1"><span className={nhanCls}>{soLoi ? `Tình trạng ${soLoi} cấu kiện lỗi (bắt buộc)` : 'Ghi chú nghiệm thu'}</span><textarea rows={2} value={txt} onChange={e => setTxt(e.target.value)} className={inputCls} data-ghi-chu-nhan /></label>
              <DsTep tep={tepNhan} onDoi={setTepNhan} nhan="Biên bản giao nhận, ảnh hàng" />
              <div className="flex justify-end gap-2">
                <button onClick={() => setHd(null)} className={`${nutChinh} border border-slate-200 text-slate-600 bg-white hover:bg-slate-100`}>Thôi</button>
                <button disabled={dang} data-xac-nhan onClick={() => {
                  if (soLoi && !txt.trim()) return showError('Có cấu kiện lỗi — ghi tình trạng để xưởng làm lại / giao bù.');
                  chay(() => nhanHangCK(d, cks, hd.nhan, kqNhan, { ten, ghiChu: txt.trim(), tep: tepNhan }, xuong), 'Đã nhận hàng.');
                }} className={`${nutChinh} bg-emerald-600 text-white hover:bg-emerald-700`}><CheckCircle2 size={14} /> {`Xác nhận nhận ${ds.length} cấu kiện`}</button>
              </div>
            </>);
          })()}
          {hd === 'thanh_toan' && (<>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1"><span className={nhanCls}>Ngày chi</span><input type="date" value={ttForm.ngay} onChange={e => setTtForm(f => ({ ...f, ngay: e.target.value }))} className={inputCls} /></label>
              <label className="flex flex-col gap-1"><span className={nhanCls}>Số tiền (đ)</span><input type="number" value={ttForm.soTien || ''} onChange={e => setTtForm(f => ({ ...f, soTien: Number(e.target.value) }))} className={inputCls} data-so-tien /></label>
              <label className="flex flex-col gap-1"><span className={nhanCls}>Nội dung</span><input value={ttForm.ghiChu} onChange={e => setTtForm(f => ({ ...f, ghiChu: e.target.value }))} className={inputCls} placeholder="Tạm ứng / thanh toán đợt…" /></label>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setHd(null)} className={`${nutChinh} border border-slate-200 text-slate-600 bg-white hover:bg-slate-100`}>Thôi</button>
              <button disabled={dang} data-xac-nhan onClick={() => { if (!ttForm.soTien) return showError('Nhập số tiền.'); chay(() => ghiThanhToan(d, ten, ttForm), 'Đã ghi nhận thanh toán.'); }}
                className={`${nutChinh} bg-indigo-600 text-white hover:bg-indigo-700`}>Ghi nhận</button>
            </div>
          </>)}
        </div>
      )}

      {/* Hàng đặt theo mục BOQ & tiến độ cấu kiện */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-4 flex-wrap">
          <span className={nhanCls}>{`Hàng đặt & tiến độ · ${td.soCK} cấu kiện`}</span>
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-3 max-w-4xl">
            <Thanh pt={td.qc} mau="bg-sky-500" nhan="QC" /><Thanh pt={td.dongGoi} mau="bg-violet-500" nhan="Gói" /><Thanh pt={td.lenHang} mau="bg-indigo-500" nhan="Lên" /><Thanh pt={td.nhan} mau="bg-emerald-500" nhan="Nhận" />
          </div>
          {ganDuoc && <button onClick={() => setMoGan(true)} data-mo-gan className="flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"><Link2 size={12} /> Gán cấu kiện</button>}
        </div>
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left min-w-[1000px]">
            <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <tr><th className="px-3 py-2">Mã WBS</th><th className="px-3 py-2">Sản phẩm</th><th className="px-3 py-2">ĐVT</th><th className="px-3 py-2 text-right">SL đặt</th><th className="px-3 py-2 text-right">Đơn giá</th><th className="px-3 py-2 text-right">Thành tiền</th>
                <th className="px-3 py-2 text-right">Cấu kiện</th><th className="px-3 py-2 text-right">QC hoàn thiện đạt</th><th className="px-3 py-2 text-right">Đã đóng gói</th><th className="px-3 py-2 text-right">Đã lên hàng</th><th className="px-3 py-2 text-right">Nhận đạt</th><th className="px-3 py-2 text-right">Lỗi</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {d.dong.map(x => { const r = tk.get(x.id)!; const ck = ckTheoDong(x.id); return (
                <React.Fragment key={x.id}>
                  <tr className="text-xs text-slate-700" data-dong-don={x.wbsCode}>
                    <td className="px-3 py-1.5 font-black">{x.wbsCode}</td>
                    <td className="px-3 py-1.5">{x.ten}{x.ghiChu && <div className="text-[10px] text-slate-500">{x.ghiChu}</div>}</td>
                    <td className="px-3 py-1.5 text-slate-500">{x.dvt}</td>
                    <td className="px-3 py-1.5 text-right font-bold">{sl3(x.sl)}</td>
                    <td className="px-3 py-1.5 text-right">{tienVN(x.donGia)}</td>
                    <td className="px-3 py-1.5 text-right font-bold">{tienVN(x.sl * x.donGia)}</td>
                    <td className="px-3 py-1.5 text-right">{r.tong || <span className="text-amber-700 font-bold">Chưa gán</span>}</td>
                    <td className={`px-3 py-1.5 text-right ${r.qcLoi ? 'text-rose-600 font-bold' : ''}`}>{`${r.qcDat}${r.qcLoi ? ` (${r.qcLoi} lỗi)` : ''}`}</td>
                    <td className="px-3 py-1.5 text-right">{r.dongGoi}</td>
                    <td className="px-3 py-1.5 text-right">{r.lenHang}{r.choNhan > 0 && <div className="text-[10px] text-amber-700">{`chờ nhận ${r.choNhan}`}</div>}</td>
                    <td className={`px-3 py-1.5 text-right font-bold ${r.tong && r.dat === r.tong ? 'text-emerald-700' : ''}`}>{r.dat}</td>
                    <td className={`px-3 py-1.5 text-right ${r.loi ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>{r.loi || '—'}</td>
                  </tr>
                  {ck.length > 0 && (
                    <tr><td colSpan={12} className="px-3 pb-2 pt-0">
                      <div className="flex flex-wrap gap-1.5 pl-6">
                        {ck.map(({ e, ds }) => {
                          const dat = ds.filter(c => c.nhan?.kq === 'dat').length, loi = ds.filter(c => c.nhan?.kq === 'loi').length;
                          const len = ds.filter(c => c.lenHang).length, goi = ds.filter(c => c.dongGoi).length;
                          return (
                            <span key={e.id} title={`${e.cluster}${e.area ? ` · ${e.area}` : ''} — đóng gói ${goi}/${ds.length}, lên hàng ${len}, nhận đạt ${dat}${loi ? `, lỗi ${loi}` : ''}`}
                              className={`inline-flex items-center gap-1 pl-2 ${ganDuoc && !len ? 'pr-1' : 'pr-2'} py-0.5 rounded-lg border text-[10px] font-bold ${loi ? 'border-rose-200 bg-rose-100 text-rose-700' : dat === ds.length ? 'border-emerald-200 bg-emerald-100 text-emerald-800' : len ? 'border-indigo-200 bg-indigo-100 text-indigo-700' : goi ? 'border-violet-200 bg-violet-100 text-violet-700' : 'border-slate-200 bg-white text-slate-600'}`}>
                              {`${e.displayName || e.moduleCode} ×${ds.length}`}
                              {ganDuoc && !len && <button onClick={() => ganCauKien(entries, [e], null, d, ten).then(() => showSuccess('Đã bỏ gán.')).catch(() => showError('Không bỏ gán được.'))} title="Bỏ gán" className="p-0.5 hover:text-rose-600 cursor-pointer"><X size={10} /></button>}
                            </span>
                          );
                        })}
                      </div>
                    </td></tr>
                  )}
                </React.Fragment>); })}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-slate-400">Trạng thái cấu kiện lấy từ QC hoàn thiện (Quản lý sản xuất xưởng đối tác), Đóng gói (quét QR tem) và Lên hàng (phiếu PKL). Màu: trắng chưa gói · tím đã gói · xanh dương đã lên hàng · xanh lá nhận đạt · đỏ lỗi.</p>
      </div>

      {/* Nhận hàng theo phiếu lên hàng */}
      <div className="flex flex-col gap-2">
        <span className={nhanCls}>Giao nhận theo phiếu lên hàng (PKL)</span>
        {!choNhan.size && !(d.bienBanNhan || []).length && <p className="text-[11px] text-slate-400">Chưa có cấu kiện lên hàng.</p>}
        {[...choNhan.entries()].map(([pkl, ds]) => (
          <div key={pkl} className="border border-amber-200 bg-amber-100 rounded-lg p-3 flex items-center gap-2 flex-wrap" data-pkl={pkl}>
            <Truck size={14} className="text-amber-700" />
            <span className="text-xs font-black text-slate-800">{pkl || '—'}</span>
            <span className="text-[11px] text-slate-600">{`${ds.length} cấu kiện${ds[0]?.xe ? ` · xe ${ds[0].xe}` : ''} · chờ nhận`}</span>
            {ben && quyen.duocDuyet('nhan_hang_xdt') && (
              <button onClick={() => moHD({ nhan: pkl })} data-nhan-pkl={pkl} className={`ml-auto ${nutChinh} bg-emerald-600 text-white hover:bg-emerald-700`}><CheckCircle2 size={14} /> Nhận hàng</button>
            )}
          </div>
        ))}
        {(d.bienBanNhan || []).map((b, i) => {
          const ds = cks.filter(c => c.nhan?.pkl === b.pkl && c.nhan.luc === b.luc);
          const loi = ds.filter(c => c.nhan?.kq === 'loi');
          return (
            <div key={i} className="border border-slate-200 rounded-lg p-3 flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Truck size={14} className="text-slate-500" />
                <span className="text-xs font-black text-slate-800">{b.pkl}</span>
                <span className="text-[11px] text-slate-500">{`Nhận bởi ${b.boi} · ${new Date(b.luc).toLocaleDateString('vi-VN')} · ${ds.length} cấu kiện`}</span>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${loi.length ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{loi.length ? `Có ${loi.length} lỗi` : 'Đạt'}</span>
              </div>
              {loi.length > 0 && <div className="text-[11px] text-rose-700">{`Lỗi: ${loi.map(c => `${c.entry.displayName || c.entry.moduleCode} #${c.idx}`).join(', ')}`}</div>}
              {b.ghiChu && <div className="text-[11px] text-slate-600">{b.ghiChu}</div>}
              {!!b.tep?.length && <DsTep tep={b.tep} nhan="Biên bản nhận" />}
            </div>
          );
        })}
      </div>

      {/* Thanh toán / công nợ */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className={nhanCls}>Thanh toán · công nợ</span>
          {ben && quyen.duocDuyet('thanh_toan_xdt') && ['dang_sx', 'hoan_thanh', 'cho_xuong'].includes(d.trangThai) && (
            <button onClick={() => moHD('thanh_toan')} data-hd="thanh-toan" className="ml-auto flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"><Wallet size={12} /> Ghi nhận thanh toán</button>
          )}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {o(`Tổng đơn (VAT ${d.vat}%)`, `${tienVN(cn.tongVat)} đ`)}
          {o(`Tạm ứng ${d.tamUngPT}%`, `${tienVN(cn.tamUng)} đ`)}
          {o('Nghiệm thu đạt', `${tienVN(cn.nghiemThu)} đ`)}
          {o('Đã thanh toán', `${tienVN(cn.daTra)} đ`)}
          <div><div className={nhanCls}>Còn phải trả</div><div className={`text-sm font-black ${cn.conNo > 0 ? 'text-rose-600' : 'text-slate-800'}`}>{`${tienVN(Math.max(0, cn.conNo))} đ`}</div>
            {cn.conNo < 0 && <div className="text-[10px] font-bold text-amber-700">{`Tạm ứng chưa trừ hết ${tienVN(-cn.conNo)} đ`}</div>}</div>
        </div>
        {!!d.thanhToan.length && (
          <div className="text-[11px] text-slate-600 flex flex-col gap-0.5">
            {d.thanhToan.map(t => <div key={t.id}>{`${t.ngay} · ${tienVN(t.soTien)} đ${t.ghiChu ? ` · ${t.ghiChu}` : ''} · ${t.boi}`}</div>)}
          </div>
        )}
      </div>

      {(d.dieuKhoan || d.ghiChu) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {d.dieuKhoan && <div><div className={nhanCls}>Điều khoản</div><p className="text-xs text-slate-700 whitespace-pre-wrap">{d.dieuKhoan}</p></div>}
          {d.ghiChu && <div><div className={nhanCls}>Ghi chú</div><p className="text-xs text-slate-700 whitespace-pre-wrap">{d.ghiChu}</p></div>}
        </div>
      )}
      <DsTep tep={d.tep} nhan="Bản vẽ, BOQ chi tiết, spec" />
      <div className="flex flex-col gap-1">
        <span className={nhanCls}>Nhật ký</span>
        {[...d.nhatKy].reverse().map((n, i) => <div key={i} className="text-[11px] text-slate-600"><span className="text-slate-400">{new Date(n.luc).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</span> · <b>{n.boi}</b>: {n.noiDung}</div>)}
      </div>
      {moGan && <GanCauKien d={d} entries={entries} onDong={() => setMoGan(false)} />}
    </Khung>
  );
}

/* ================================================================== */
/*  MÀN ĐƠN HÀNG                                                        */
/* ================================================================== */
const LOC_TT: Array<{ k: string; ten: string; tt: TrangThaiDon[] }> = [
  { k: 'dang', ten: 'Đang thực hiện', tt: ['cho_duyet', 'cho_xuong', 'dang_sx', 'tra_lai', 'nhap', 'xuong_tu_choi'] },
  { k: 'hoan_thanh', ten: 'Hoàn thành', tt: ['hoan_thanh'] },
  { k: 'huy', ten: 'Đã huỷ', tt: ['huy'] },
  { k: 'tat_ca', ten: 'Tất cả', tt: [] },
];

export default function PartnerOrderScreen({ projectEntries = [] }: { projectEntries?: ProjectEntry[] }) {
  const { uid, quyen, laDoiTac } = useNguoi();
  const { ds: tatCa, dangTai, loi } = useDonXuong();
  const dsXuong = useXuongDoiTac();
  const [tim, setTim] = useState('');
  const [locXuong, setLocXuong] = useState('');
  const [locTT, setLocTT] = useState('dang');
  const [form, setForm] = useState<{ cu?: DonXuong } | null>(null);
  const [moId, setMoId] = useState<string | null>(null);
  useLienKet('partner-orders', ts => { if (ts.id) setMoId(ts.id); });

  const xuongCuaToi = useMemo(() => new Set(dsXuong.filter(x => (x.taiKhoan || []).some(t => t.uid === uid)).map(x => x.id)), [dsXuong, uid]);
  /** Tài khoản xưởng: chỉ đơn của xưởng mình, từ khi CEO duyệt gửi xưởng */
  const dsDon = useMemo(() => (laDoiTac ? tatCa.filter(d => xuongCuaToi.has(d.xuongId) && !['nhap', 'cho_duyet', 'tra_lai'].includes(d.trangThai)) : tatCa), [tatCa, laDoiTac, xuongCuaToi]);
  const loc = LOC_TT.find(l => l.k === locTT)!;
  const hien = dsDon.filter(d => (!loc.tt.length || loc.tt.includes(d.trangThai)) && (!locXuong || d.xuongId === locXuong)
    && (!tim || `${d.soDon} ${d.projectCode} ${d.projectName} ${d.xuongTen} ${d.dong.map(x => `${x.wbsCode} ${x.ten}`).join(' ')}`.toLowerCase().includes(tim.toLowerCase())));
  const dangChay = dsDon.filter(d => d.trangThai === 'dang_sx');
  const ckCua = useMemo(() => new Map(dsDon.map(d => [d.id, cauKienDon(d, projectEntries)])), [dsDon, projectEntries]);
  const ck = (d: DonXuong) => ckCua.get(d.id) || [];
  const choNhan = dsDon.reduce((a, d) => a + ck(d).filter(c => c.lenHang && !c.nhan).length, 0);
  const soTre = dsDon.filter(treHan).length;
  const tongNo = dsDon.filter(d => d.trangThai !== 'huy').reduce((a, d) => a + Math.max(0, congNo(d, ck(d)).conNo), 0);
  const moDon = moId ? tatCa.find(d => d.id === moId) : undefined;
  const lapDuoc = !laDoiTac && quyen.duocDuyet('lap_don_xdt');

  if (laDoiTac && !xuongCuaToi.size) return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-10 text-center">
      <Factory size={40} className="mx-auto text-slate-300" />
      <p className="mt-3 text-sm font-bold text-slate-700">Tài khoản chưa được gắn với xưởng đối tác nào.</p>
      <p className="text-xs text-slate-500">Liên hệ DRACO để được gắn tài khoản vào xưởng.</p>
    </div>
  );

  const O = ({ nhan, gt, cls = 'text-slate-800' }: { nhan: string; gt: string; cls?: string }) => (
    <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm"><div className={nhanCls}>{nhan}</div><div className={`text-lg font-black mt-1 ${cls}`}>{gt}</div></div>
  );

  return (
    <div className="flex flex-col gap-4" data-man-xuong-doi-tac>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2"><Factory size={22} className="text-indigo-600" /> {laDoiTac ? 'Đơn hàng DRACO đặt' : 'Đơn Hàng Xưởng Đối Tác'}</h1>
          <p className="text-xs text-slate-500">{laDoiTac ? 'Nhận đơn, cập nhật tiến độ sản xuất / đóng gói và xuất hàng từng đợt.' : 'Đặt sản phẩm hoàn chỉnh, đóng gói theo BOQ — theo dõi tiến độ, giao nhận, nghiệm thu và công nợ từng xưởng.'}</p>
        </div>
        {lapDuoc && <button onClick={() => setForm({})} data-lap-don className={`${nutChinh} bg-indigo-600 text-white hover:bg-indigo-700`}><Plus size={14} /> Lập đơn</button>}
      </div>

      {loi === 'permission-denied' && (
        <div className="bg-amber-100 border border-amber-200 text-amber-800 rounded-lg px-4 py-3 text-xs font-bold">
          Không đọc được dữ liệu xưởng đối tác: tài khoản thiếu quyền đọc `xuongDoiTac` / `donXuongDoiTac` trên Firestore Rules. Nhờ admin cập nhật rules theo “docs/de-xuat-firestore-rules.md” mục 4.
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <O nhan="Đang sản xuất" gt={`${dangChay.length} đơn · ${tienVN(dangChay.reduce((a, d) => a + tongDon(d), 0))} đ`} cls="text-indigo-700" />
        <O nhan="Cấu kiện chờ nhận" gt={String(choNhan)} cls={choNhan ? 'text-amber-700' : 'text-slate-800'} />
        <O nhan="Trễ hạn" gt={String(soTre)} cls={soTre ? 'text-rose-600' : 'text-slate-800'} />
        <O nhan={laDoiTac ? 'Còn được thanh toán' : 'Công nợ còn phải trả'} gt={`${tienVN(tongNo)} đ`} />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm số đơn, dự án, mục BOQ…" className={`${inputCls} pl-9`} />
        </div>
        {!laDoiTac && (
          <select value={locXuong} onChange={e => setLocXuong(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white">
            <option value="">Mọi xưởng</option>{dsXuong.map(x => <option key={x.id} value={x.id}>{x.ten}</option>)}
          </select>
        )}
        {LOC_TT.map(l => (
          <button key={l.k} onClick={() => setLocTT(l.k)} className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer ${locTT === l.k ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}>{l.ten}</button>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-left min-w-[1100px]">
          <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
            <tr><th className="px-4 py-3">Số đơn</th><th className="px-4 py-3">Dự án</th>{!laDoiTac && <th className="px-4 py-3">Xưởng</th>}<th className="px-4 py-3 text-right">Giá trị</th><th className="px-4 py-3">Hạn giao</th><th className="px-4 py-3 w-64">Tiến độ</th><th className="px-4 py-3">Trạng thái</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {dangTai && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400"><Loader2 className="animate-spin inline mr-2" size={16} /> Đang tải…</td></tr>}
            {!dangTai && !loi && !hien.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-400">Không có đơn.</td></tr>}
            {hien.map(d => {
              const t = tienDo(d, ck(d)); const tt = NHAN_TT_DON[d.trangThai]; const cho = ck(d).filter(c => c.lenHang && !c.nhan).length;
              return (
                <tr key={d.id} onClick={() => setMoId(d.id)} className="hover:bg-slate-100 cursor-pointer" data-don={d.soDon}>
                  <td className="px-4 py-3"><div className="text-xs font-black text-indigo-700">{d.soDon}</div><div className="text-[10px] text-slate-500">{`${d.dong.length} mục · ${d.lapBoi}`}</div></td>
                  <td className="px-4 py-3"><div className="text-xs font-bold text-slate-800">{d.projectCode}</div><div className="text-[10px] text-slate-500 truncate max-w-[220px]">{d.projectName}</div></td>
                  {!laDoiTac && <td className="px-4 py-3 text-xs text-slate-700"><Building2 size={12} className="inline mr-1 text-slate-400" />{d.xuongTen}</td>}
                  <td className="px-4 py-3 text-xs text-right font-black text-slate-800">{tienVN(tongDon(d))}</td>
                  <td className="px-4 py-3 text-xs"><div className={treHan(d) ? 'text-rose-600 font-black' : 'text-slate-700'}>{d.xuongNhan?.hanCamKet || d.hanGiao}</div>{d.xuongNhan?.hanCamKet && d.xuongNhan.hanCamKet !== d.hanGiao && <div className="text-[10px] text-slate-400">{`đặt ${d.hanGiao}`}</div>}</td>
                  <td className="px-4 py-3"><div className="flex flex-col gap-1"><Thanh pt={t.qc} mau="bg-sky-500" nhan="QC" /><Thanh pt={t.dongGoi} mau="bg-violet-500" nhan="Gói" /><Thanh pt={t.lenHang} mau="bg-indigo-500" nhan="Lên" /><Thanh pt={t.nhan} mau="bg-emerald-500" nhan="Nhận" />
                    {['cho_xuong', 'dang_sx'].includes(d.trangThai) && t.chuaGan > 0 && <span className="text-[10px] font-bold text-amber-700">{`${t.chuaGan} mục chưa gán cấu kiện`}</span>}</div></td>
                  <td className="px-4 py-3"><span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${tt.cls}`}>{tt.ten}</span>
                    {treHan(d) && <div className="mt-1 text-[10px] font-black text-rose-600 flex items-center gap-1"><AlertTriangle size={11} /> Trễ hạn</div>}
                    {cho > 0 && <div className="mt-1 text-[10px] font-black text-amber-700 flex items-center gap-1"><Truck size={11} /> {`${cho} cấu kiện chờ nhận`}</div>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {moDon && (!laDoiTac || dsDon.includes(moDon)) && (
        <ChiTietDon d={moDon} xuong={dsXuong.find(x => x.id === moDon.xuongId)} entries={projectEntries} onDong={() => setMoId(null)} onSua={() => { setMoId(null); setForm({ cu: moDon }); }} />
      )}
      {form && <FormDon cu={form.cu} dsDon={tatCa} dsXuong={dsXuong} onDong={() => setForm(null)} />}
    </div>
  );
}

/* ================================================================== */
/*  DANH MỤC XƯỞNG ĐỐI TÁC                                              */
/* ================================================================== */
export function PartnerFactoryScreen({ projectEntries = [] }: { projectEntries?: ProjectEntry[] }) {
  const { showError, showSuccess } = useAlert();
  const dsXuong = useXuongDoiTac();
  const { ds: dsDon } = useDonXuong();
  const [nguoiDung, setNguoiDung] = useState<Array<{ uid: string; ten: string; email: string; doiTac: boolean }>>([]);
  const [sua, setSua] = useState<Partial<XuongDoiTac> | null>(null);
  useEffect(() => onSnapshot(collection(db, 'users'), s => setNguoiDung(s.docs.map(d => {
    const x = d.data() as any;
    return { uid: d.id, ten: x.ten_that || x.displayName || x.email || d.id, email: x.email || '', doiTac: (x.roles || []).includes(VAI_TRO_DOI_TAC) };
  })), () => {}), []);

  const kpi = (x: XuongDoiTac) => {
    const don = dsDon.filter(d => d.xuongId === x.id && !['nhap', 'cho_duyet', 'tra_lai', 'huy'].includes(d.trangThai));
    const xong = don.filter(d => d.trangThai === 'hoan_thanh');
    const dungHan = xong.filter(d => {
      const cuoi = Object.values(d.nhanCK || {}).map(r => r.luc.slice(0, 10)).sort().pop() || '';
      return cuoi && cuoi <= (d.xuongNhan?.hanCamKet || d.hanGiao);
    }).length;
    const nhan = don.flatMap(d => Object.values(d.nhanCK || {}));
    const tongNhan = nhan.length; const loi = nhan.filter(r => r.kq === 'loi').length;
    return { soDon: don.length, dangSX: don.filter(d => d.trangThai === 'dang_sx').length, giaTri: don.reduce((a, d) => a + tongDon(d), 0),
      dungHan: xong.length ? Math.round(dungHan / xong.length * 100) : null, loi: tongNhan ? Math.round(loi / tongNhan * 1000) / 10 : null,
      no: don.reduce((a, d) => a + Math.max(0, congNo(d, cauKienDon(d, projectEntries)).conNo), 0) };
  };

  const luu = async () => {
    if (!sua?.ma?.trim() || !sua?.ten?.trim()) return showError('Nhập mã và tên xưởng.');
    if (dsXuong.some(x => x.ma === sua.ma!.trim() && x.id !== sua.id)) return showError('Mã xưởng đã có.');
    try { await luuXuong({ ...(sua as any), ma: sua.ma!.trim(), ten: sua.ten!.trim() }); showSuccess('Đã lưu xưởng.'); setSua(null); } catch { showError('Không lưu được xưởng.'); }
  };
  const tk = sua?.taiKhoan || [];

  return (
    <div className="flex flex-col gap-4" data-man-danh-muc-xuong>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2"><Building2 size={22} className="text-indigo-600" /> Danh Mục Xưởng Đối Tác</h1>
          <p className="text-xs text-slate-500">Thông tin xưởng, tài khoản đăng nhập của xưởng và hiệu suất: đúng hạn, tỉ lệ lỗi, công nợ.</p>
        </div>
        <button onClick={() => setSua({ trangThai: 'hoat_dong', taiKhoan: [] })} data-them-xuong className={`${nutChinh} bg-indigo-600 text-white hover:bg-indigo-700`}><Plus size={14} /> Thêm xưởng</button>
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-left min-w-[1000px]">
          <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
            <tr><th className="px-4 py-3">Xưởng</th><th className="px-4 py-3">Liên hệ</th><th className="px-4 py-3">Tài khoản</th><th className="px-4 py-3 text-right">Đơn / đang SX</th><th className="px-4 py-3 text-right">Giá trị đặt</th><th className="px-4 py-3 text-right">Đúng hạn</th><th className="px-4 py-3 text-right">Tỉ lệ lỗi</th><th className="px-4 py-3 text-right">Công nợ</th><th className="px-4 py-3"></th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!dsXuong.length && <tr><td colSpan={9} className="px-4 py-10 text-center text-xs text-slate-400">Chưa có xưởng đối tác.</td></tr>}
            {dsXuong.map(x => { const k = kpi(x); return (
              <tr key={x.id} className="text-xs text-slate-700" data-xuong={x.ma}>
                <td className="px-4 py-3"><div className="font-black text-slate-800">{x.ma} — {x.ten}</div><div className="text-[10px] text-slate-500">{[x.mst && `MST ${x.mst}`, x.diaChi].filter(Boolean).join(' · ')}</div>
                  {x.trangThai === 'ngung' && <span className="text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-slate-100 text-slate-500">Ngừng hợp tác</span>}</td>
                <td className="px-4 py-3">{[x.nguoiLienHe, x.sdt, x.email].filter(Boolean).join(' · ') || '—'}</td>
                <td className="px-4 py-3">{x.taiKhoan.length ? x.taiKhoan.map(t => t.ten).join(', ') : <span className="text-amber-700">Chưa gắn</span>}</td>
                <td className="px-4 py-3 text-right">{k.soDon} / {k.dangSX}</td>
                <td className="px-4 py-3 text-right font-bold">{tienVN(k.giaTri)}</td>
                <td className="px-4 py-3 text-right">{k.dungHan === null ? '—' : `${k.dungHan}%`}</td>
                <td className={`px-4 py-3 text-right ${k.loi ? 'text-rose-600 font-bold' : ''}`}>{k.loi === null ? '—' : `${k.loi}%`}</td>
                <td className="px-4 py-3 text-right font-bold">{tienVN(k.no)}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => setSua({ ...x })} className="p-1.5 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Pencil size={14} /></button></td>
              </tr>); })}
          </tbody>
        </table>
      </div>

      {sua && (
        <Khung rong={false} onDong={() => setSua(null)} tieuDe={<h2 className="text-base font-black text-slate-800">{sua.id ? `Sửa xưởng ${sua.ma}` : 'Thêm xưởng đối tác'}</h2>}
          chan={<><button onClick={() => setSua(null)} className={`${nutChinh} border border-slate-200 text-slate-600 hover:bg-slate-100`}>Huỷ</button>
            <button onClick={luu} data-luu-xuong className={`${nutChinh} bg-indigo-600 text-white hover:bg-indigo-700`}>Lưu</button></>}>
          <div className="grid grid-cols-2 gap-3">
            {([['ma', 'Mã xưởng'], ['ten', 'Tên xưởng'], ['mst', 'Mã số thuế'], ['sdt', 'Điện thoại'], ['nguoiLienHe', 'Người liên hệ'], ['email', 'Email']] as const).map(([k, n]) => (
              <label key={k} className="flex flex-col gap-1"><span className={nhanCls}>{n}</span><input value={(sua as any)[k] || ''} onChange={e => setSua(s => ({ ...s, [k]: e.target.value }))} className={inputCls} data-o={k} /></label>
            ))}
            <label className="flex flex-col gap-1 col-span-2"><span className={nhanCls}>Địa chỉ</span><input value={sua.diaChi || ''} onChange={e => setSua(s => ({ ...s, diaChi: e.target.value }))} className={inputCls} /></label>
            <label className="flex flex-col gap-1 col-span-2"><span className={nhanCls}>Năng lực / sản phẩm thế mạnh</span><input value={sua.nangLuc || ''} onChange={e => setSua(s => ({ ...s, nangLuc: e.target.value }))} className={inputCls} /></label>
            <label className="flex items-center gap-2 col-span-2 text-xs font-bold text-slate-600 cursor-pointer">
              <input type="checkbox" checked={sua.trangThai === 'ngung'} onChange={e => setSua(s => ({ ...s, trangThai: e.target.checked ? 'ngung' : 'hoat_dong' }))} /> Ngừng hợp tác (không chọn được khi lập đơn mới)
            </label>
          </div>
          <div className="flex flex-col gap-2">
            <span className={nhanCls}>Tài khoản đăng nhập của xưởng</span>
            <p className="text-[11px] text-slate-500">Tạo người dùng ở Nhân sự & phân quyền với vai trò "Xưởng đối tác", rồi gắn vào đây. Tài khoản chỉ thấy đơn đã duyệt gửi xưởng này.</p>
            <div className="flex flex-wrap gap-1.5">
              {tk.map(t => (
                <span key={t.uid} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-lime-100 text-lime-700 text-[11px] font-bold">
                  {t.ten}<button onClick={() => setSua(s => ({ ...s, taiKhoan: tk.filter(y => y.uid !== t.uid) }))} className="p-0.5 hover:text-rose-600 cursor-pointer"><X size={10} /></button>
                </span>
              ))}
            </div>
            <select value="" onChange={e => { const n = nguoiDung.find(x => x.uid === e.target.value); if (n) setSua(s => ({ ...s, taiKhoan: [...tk, { uid: n.uid, ten: n.ten, email: n.email }] })); }} className={inputCls} data-gan-tai-khoan>
              <option value="">+ Gắn tài khoản…</option>
              {nguoiDung.filter(n => !tk.some(t => t.uid === n.uid)).sort((a, b) => Number(b.doiTac) - Number(a.doiTac)).map(n => (
                <option key={n.uid} value={n.uid}>{n.doiTac ? '★ ' : ''}{n.ten}{n.email ? ` (${n.email})` : ''}</option>
              ))}
            </select>
          </div>
        </Khung>
      )}
    </div>
  );
}

