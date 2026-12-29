/**
 * ĐỀ NGHỊ CÔNG TÁC — tạo, duyệt, tạm ứng, quyết toán phiếu công tác của nhân viên.
 * Quy trình và đồng bộ dữ liệu: xem src/lib/congTac.ts.
 */
import { addDoc, collection, doc, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Banknote, Briefcase, CalendarRange, Check, ClipboardCheck, Loader2, MapPin, Plus, Search, Trash2, Users, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import {
  DINH_MUC_CT, LOAI_CHI_CT, NHAN_TT_CT, PHUONG_TIEN, daDuyetCT, soNgayLich, useCongTac,
  type DongChiCT, type PhieuCongTac, type TrangThaiCT,
} from '../lib/congTac';
import { TAI_KHOAN_TIEN, tienVN } from '../lib/financeCodes';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { layNguoiDuyetCaNhan, ngayVN, useNhanVien, type NhanVien } from '../lib/hcns';
import { useQuyen } from '../lib/phanQuyen';
import { NguoiDuyetDon } from './HrAttendanceScreen';

const homNay = () => new Date().toISOString().slice(0, 10);
const bayGio = () => new Date().toLocaleString('vi-VN');
const tong = (ds: DongChiCT[]) => ds.reduce((a, d) => a + (Number(d.soTien) || 0), 0);
const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const oNho = 'px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

/* ------------------------------------------------------------------ */
/*  Thao tác dùng chung (màn này và Công việc của tôi)                */
/* ------------------------------------------------------------------ */
export async function duyetCongTac(p: PhieuCongTac, dongY: boolean, nguoi: string, lyDo = '') {
  await updateDoc(doc(db, 'hrBusinessTrips', p.id), {
    trangThai: dongY ? 'da_duyet' : 'tu_choi', duyetBoi: nguoi, duyetLuc: bayGio(),
    ...(dongY ? {} : { lyDoTuChoi: lyDo }),
  });
}

/** Mã hạch toán của phiếu công tác: dự án nếu đi cho dự án, không thì văn phòng */
const noiHachToan = (p: PhieuCongTac) => p.projectCode || 'VP';
const tenNoiHachToan = (p: PhieuCongTac) => p.projectCode ? (p.projectName || p.projectCode) : 'Văn phòng';

export async function chiTamUngCongTac(p: PhieuCongTac, taiKhoan: string, nguoi: string) {
  const soPhieu = `PC-${p.soPhieu}`;
  const ngay = homNay();
  await addDoc(collection(db, 'financeTransactions'), {
    soPhieu, ngay, loai: 'chi', taiKhoan, khoanMuc: 'CTU',
    projectCode: noiHachToan(p), projectName: tenNoiHachToan(p),
    soTien: p.tamUng, doiTac: p.hoTen,
    dienGiai: `Tạm ứng công tác ${p.noiDen} ${ngayVN(p.tuNgay)}–${ngayVN(p.denNgay)} · ${p.soPhieu}`,
    nguon: p.soPhieu, cachNhap: 'thu_cong', createdAt: serverTimestamp(), createdByName: nguoi,
  });
  await updateDoc(doc(db, 'hrBusinessTrips', p.id), {
    trangThai: 'da_tam_ung', chiTamUng: { soPhieu, ngay, taiKhoan, boi: nguoi },
  });
}

/**
 * Quyết toán: chuyển tạm ứng (CTU) sang chi phí thực tế công tác phí (CPBH4).
 * Ghi một dòng CTU số âm bằng số đã ứng + một dòng CPBH4 bằng thực chi — tổng = tiền chi thêm (dương)
 * hoặc nhân viên nộp lại (âm). Cùng cách ghi với "Giải chi tạm ứng" của đề nghị cá nhân.
 */
export async function duyetQuyetToanCongTac(p: PhieuCongTac, taiKhoan: string, nguoi: string) {
  const qt = p.quyetToan!;
  const daUng = p.chiTamUng ? p.tamUng : 0;
  const chenh = qt.tongThucChi - daUng;
  const soPhieu = `QT-${p.soPhieu}`;
  const chung = {
    soPhieu, ngay: homNay(), loai: 'chi', taiKhoan, projectCode: noiHachToan(p), projectName: tenNoiHachToan(p),
    doiTac: p.hoTen, nguon: p.soPhieu, cachNhap: 'thu_cong', createdAt: serverTimestamp(), createdByName: nguoi,
  };
  const soDong = daUng ? 2 : 1;
  if (daUng) await addDoc(collection(db, 'financeTransactions'), {
    ...chung, khoanMuc: 'CTU', soTien: -daUng, phieuGoc: soPhieu, dongSo: 1, soDong,
    dienGiai: `Quyết toán tạm ứng công tác ${p.soPhieu} — chuyển sang công tác phí`,
  });
  if (qt.tongThucChi) await addDoc(collection(db, 'financeTransactions'), {
    ...chung, khoanMuc: 'CPBH4', soTien: qt.tongThucChi, ...(soDong > 1 ? { phieuGoc: soPhieu, dongSo: 2, soDong } : {}),
    dienGiai: `Công tác phí ${p.noiDen} ${ngayVN(p.tuNgay)}–${ngayVN(p.denNgay)} · ${p.soPhieu}`,
  });
  await updateDoc(doc(db, 'hrBusinessTrips', p.id), {
    trangThai: 'da_quyet_toan',
    quyetToan: { ...qt, duyetBoi: nguoi, duyetLuc: bayGio(), chenhLech: chenh, soPhieu, taiKhoan },
  });
  return chenh;
}

/* ------------------------------------------------------------------ */
/*  Form tạo phiếu                                                    */
/* ------------------------------------------------------------------ */
export const FormCongTac: React.FC<{ dsNV: NhanVien[]; nvCoDinh?: NhanVien; dsPhieu: PhieuCongTac[]; onClose: () => void }> =
  ({ dsNV, nvCoDinh, dsPhieu, onClose }) => {
    const { user, userProfile } = useAuth();
    const { showSuccess, showError } = useAlert();
    const [nvId, setNvId] = useState(nvCoDinh?.id || '');
    const [diCung, setDiCung] = useState<string[]>([]);
    const [noiDen, setNoiDen] = useState('');
    const [projectCode, setProjectCode] = useState('');
    const [mucDich, setMucDich] = useState('');
    const [tu, setTu] = useState(homNay());
    const [den, setDen] = useState(homNay());
    const [gioDi, setGioDi] = useState('07:30');
    const [gioVe, setGioVe] = useState('17:30');
    const [phuongTien, setPhuongTien] = useState(PHUONG_TIEN[0]);
    const [duToan, setDuToan] = useState<DongChiCT[]>([]);
    const [tamUng, setTamUng] = useState(0);
    const [dmNgay, setDmNgay] = useState(DINH_MUC_CT.phuCapNgay);
    const [dmDem, setDmDem] = useState(DINH_MUC_CT.luuTruDem);
    const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
    const [dangLuu, setDangLuu] = useState(false);

    useEffect(() => {
      getDocs(collection(db, 'projectConfigs')).then(s => setDuAn(s.docs.map(d => d.data() as any).filter(d => d.projectCode)
        .map(d => ({ code: d.projectCode, name: d.projectName || '' })).sort((a, b) => a.code.localeCompare(b.code)))).catch(() => {});
    }, []);

    const nv = nvCoDinh || dsNV.find(n => n.id === nvId);
    const soNgay = soNgayLich(tu, den);
    const soNguoi = 1 + diCung.length;
    const tongDT = tong(duToan);
    const trung = nv ? dsPhieu.find(p => !['tu_choi', 'huy'].includes(p.trangThai) && [p.nvId, ...(p.nguoiDiCung || []).map(x => x.nvId)].includes(nv.id)
      && p.tuNgay <= den && p.denNgay >= tu) : undefined;

    const tinhDinhMuc = () => {
      const giu = duToan.filter(d => d.loai !== 'Phụ cấp công tác' && d.loai !== 'Lưu trú');
      const moi: DongChiCT[] = [
        { loai: 'Phụ cấp công tác', dienGiai: `${soNgay} ngày × ${soNguoi} người × ${tienVN(dmNgay)} đ`, soTien: soNgay * soNguoi * dmNgay },
        ...(soNgay > 1 && dmDem > 0 ? [{ loai: 'Lưu trú', dienGiai: `${soNgay - 1} đêm × ${soNguoi} người × ${tienVN(dmDem)} đ`, soTien: (soNgay - 1) * soNguoi * dmDem }] : []),
      ];
      setDuToan([...moi, ...giu]);
    };

    const gui = async () => {
      if (!nv) return showError('Chọn nhân viên đi công tác.', 'Thiếu thông tin');
      if (!noiDen.trim()) return showError('Ghi nơi công tác.', 'Thiếu thông tin');
      if (!mucDich.trim()) return showError('Ghi mục đích, nội dung công việc.', 'Thiếu thông tin');
      if (!soNgay) return showError('Ngày về phải sau hoặc bằng ngày đi.', 'Sai ngày');
      if (tamUng > tongDT) return showError('Số tạm ứng không được lớn hơn tổng dự toán.', 'Sai số tiền');
      setDangLuu(true);
      try {
        const ql = await layNguoiDuyetCaNhan(nv.uid);
        const tien = `CT${tu.slice(2, 4)}${tu.slice(5, 7)}-`;
        const da = new Set(dsPhieu.map(p => p.soPhieu));
        let n = dsPhieu.filter(p => p.soPhieu?.startsWith(tien)).length + 1;
        while (da.has(`${tien}${String(n).padStart(3, '0')}`)) n++;
        const soPhieu = `${tien}${String(n).padStart(3, '0')}`;
        const da1 = duAn.find(d => d.code === projectCode);
        await addDoc(collection(db, 'hrBusinessTrips'), {
          soPhieu, nvId: nv.id, nvUid: nv.uid || '', maNV: nv.maNV, hoTen: nv.hoTen, phongBan: nv.phongBan || '',
          nguoiDiCung: diCung.map(id => { const x = dsNV.find(k => k.id === id)!; return { nvId: x.id, hoTen: x.hoTen, maNV: x.maNV }; }),
          noiDen: noiDen.trim(), projectCode, projectName: da1?.name || '', mucDich: mucDich.trim(),
          tuNgay: tu, denNgay: den, gioDi, gioVe, soNgay, phuongTien,
          duToan: duToan.filter(d => d.soTien > 0 || d.dienGiai.trim()), tongDuToan: tongDT, tamUng,
          trangThai: 'cho_duyet', quanLyUid: ql.quanLyUid, quanLyTen: ql.quanLyTen,
          taoBoi: userProfile?.ten_that || user?.displayName || '', taoUid: user?.uid || '', taoLuc: bayGio(),
          createdAt: serverTimestamp(),
        });
        showSuccess(`Đã gửi phiếu ${soPhieu}, chờ CEO duyệt.`);
        onClose();
      } catch (err) {
        console.error(err);
        showError('Không gửi được phiếu công tác.');
      } finally {
        setDangLuu(false);
      }
    };

    return (
      <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
        <div className="relative bg-white w-full max-h-full overflow-y-auto rounded-lg border border-slate-200 shadow-2xl cua-so-lon">
          <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between z-10">
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><Briefcase size={18} className="text-indigo-600" /> Phiếu đề nghị công tác</h3>
            <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={nhanCls}>Người đi công tác *</label>
                {nvCoDinh ? <div className="text-sm font-black text-slate-800 py-2">{nvCoDinh.hoTen} · {nvCoDinh.maNV}</div> : (
                  <select value={nvId} onChange={e => { setNvId(e.target.value); setDiCung(d => d.filter(x => x !== e.target.value)); }} className={inputCls}>
                    <option value="">— Chọn nhân viên —</option>
                    {dsNV.filter(n => n.trangThai !== 'nghi_viec').map(n => <option key={n.id} value={n.id}>{n.maNV} — {n.hoTen}</option>)}
                  </select>
                )}
              </div>
              <div>
                <label className={nhanCls}>Người đi cùng</label>
                <select value="" onChange={e => e.target.value && setDiCung(d => [...d, e.target.value])} className={inputCls}>
                  <option value="">+ Thêm người đi cùng</option>
                  {dsNV.filter(n => n.trangThai !== 'nghi_viec' && n.id !== nv?.id && !diCung.includes(n.id)).map(n => <option key={n.id} value={n.id}>{n.maNV} — {n.hoTen}</option>)}
                </select>
                {diCung.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {diCung.map(id => { const x = dsNV.find(k => k.id === id); return (
                      <span key={id} className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2 py-1 rounded-lg flex items-center gap-1">
                        {x?.hoTen}<button onClick={() => setDiCung(d => d.filter(k => k !== id))} className="cursor-pointer text-slate-400 hover:text-rose-600"><X size={11} /></button>
                      </span>); })}
                  </div>
                )}
              </div>
              <div>
                <label className={nhanCls}>Nơi công tác *</label>
                <input value={noiDen} onChange={e => setNoiDen(e.target.value)} placeholder="VD: Công trình Phú Quốc, Kiên Giang" className={inputCls} />
              </div>
              <div>
                <label className={nhanCls}>Dự án liên quan</label>
                <select value={projectCode} onChange={e => setProjectCode(e.target.value)} className={inputCls}>
                  <option value="">Không gắn dự án (chi phí văn phòng)</option>
                  {duAn.map(d => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={nhanCls}>Mục đích, nội dung công việc *</label>
                <textarea value={mucDich} onChange={e => setMucDich(e.target.value)} rows={2} placeholder="VD: Khảo sát hiện trạng, đo đạc lại kích thước phòng bếp, họp với chủ đầu tư" className={inputCls} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className={nhanCls}>Ngày đi *</label><input type="date" value={tu} onChange={e => { setTu(e.target.value); if (den < e.target.value) setDen(e.target.value); }} className={inputCls} /></div>
                <div><label className={nhanCls}>Giờ đi</label><input type="time" value={gioDi} onChange={e => setGioDi(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className={nhanCls}>Ngày về *</label><input type="date" value={den} min={tu} onChange={e => setDen(e.target.value)} className={inputCls} /></div>
                <div><label className={nhanCls}>Giờ về</label><input type="time" value={gioVe} onChange={e => setGioVe(e.target.value)} className={inputCls} /></div>
              </div>
              <div>
                <label className={nhanCls}>Phương tiện</label>
                <select value={phuongTien} onChange={e => setPhuongTien(e.target.value)} className={inputCls}>
                  {PHUONG_TIEN.map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div className="flex items-end text-sm text-slate-700 pb-2">
                <span><b>{soNgay}</b> ngày · <b>{soNguoi}</b> người</span>
              </div>
            </div>
            {trung && <div className="text-[11px] text-amber-700 bg-amber-100 rounded-lg px-3 py-2">{nv?.hoTen} đã có phiếu {trung.soPhieu} trùng thời gian ({ngayVN(trung.tuNgay)}–{ngayVN(trung.denNgay)}).</div>}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">Dự toán chi phí</span>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-500 flex-wrap">
                  Phụ cấp/ngày <input type="number" value={dmNgay} onChange={e => setDmNgay(Number(e.target.value))} className={`${oNho} w-24 text-right`} />
                  Lưu trú/đêm <input type="number" value={dmDem} onChange={e => setDmDem(Number(e.target.value))} className={`${oNho} w-24 text-right`} />
                  <button onClick={tinhDinhMuc} className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 font-black text-indigo-700 hover:bg-indigo-100 cursor-pointer">Tính theo định mức</button>
                </div>
              </div>
              <div className="divide-y divide-slate-200">
                {duToan.map((d, i) => (
                  <div key={i} className="p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                    <select value={d.loai} onChange={e => setDuToan(x => x.map((y, k) => k === i ? { ...y, loai: e.target.value } : y))} className={`${oNho} sm:col-span-3`}>
                      {LOAI_CHI_CT.map(l => <option key={l}>{l}</option>)}
                    </select>
                    <input value={d.dienGiai} onChange={e => setDuToan(x => x.map((y, k) => k === i ? { ...y, dienGiai: e.target.value } : y))} placeholder="Diễn giải" className={`${oNho} col-span-2 sm:col-span-5`} />
                    <input type="number" value={d.soTien || ''} onChange={e => setDuToan(x => x.map((y, k) => k === i ? { ...y, soTien: Number(e.target.value) } : y))} className={`${oNho} sm:col-span-3 text-right font-bold`} />
                    <button onClick={() => setDuToan(x => x.filter((_, k) => k !== i))} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end"><Trash2 size={13} /></button>
                  </div>
                ))}
                {duToan.length === 0 && <div className="p-3 text-[11px] text-slate-500">Bấm "Tính theo định mức" hoặc thêm từng khoản.</div>}
              </div>
              <div className="px-3 py-2 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                <button onClick={() => setDuToan(x => [...x, { loai: 'Đi lại / vé', dienGiai: '', soTien: 0 }])} className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Plus size={13} /> Thêm khoản</button>
                <span className="text-xs font-black text-slate-800">Tổng dự toán {tienVN(tongDT)} đ</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label className={nhanCls}>Đề nghị tạm ứng</label>
                <div className="flex gap-2">
                  <input type="number" min={0} value={tamUng || ''} onChange={e => setTamUng(Number(e.target.value))} className={`${inputCls} text-right font-bold`} />
                  <button onClick={() => setTamUng(tongDT)} className="px-2 rounded-lg border border-slate-200 text-[10px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0">BẰNG DỰ TOÁN</button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 pb-2">Duyệt xong, kế toán chi tạm ứng (ghi phiếu chi CTU). Về nộp quyết toán: tạm ứng chuyển thành công tác phí CPBH4 theo thực chi — hạch toán vào {projectCode || 'Văn phòng'}.</p>
            </div>
            <NguoiDuyetDon uid={nv?.uid} />
          </div>
          <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={gui} disabled={dangLuu} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
              {dangLuu && <Loader2 size={14} className="animate-spin" />} Gửi duyệt
            </button>
          </div>
        </div>
      </div>
    );
  };

/* ------------------------------------------------------------------ */
/*  Form gửi quyết toán                                               */
/* ------------------------------------------------------------------ */
export const FormQuyetToanCT: React.FC<{ p: PhieuCongTac; onClose: () => void }> = ({ p, onClose }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const [thucChi, setThucChi] = useState<DongChiCT[]>(() => p.duToan.map(d => ({ ...d })));
  const [ketQua, setKetQua] = useState('');
  const [dangLuu, setDangLuu] = useState(false);
  const tc = tong(thucChi);
  const daUng = p.chiTamUng ? p.tamUng : 0;
  const gui = async () => {
    if (!ketQua.trim()) return showError('Ghi kết quả công tác.', 'Thiếu thông tin');
    setDangLuu(true);
    try {
      await updateDoc(doc(db, 'hrBusinessTrips', p.id), {
        trangThai: 'cho_quyet_toan',
        quyetToan: { thucChi: thucChi.filter(d => d.soTien > 0), tongThucChi: tc, ketQua: ketQua.trim(), guiBoi: userProfile?.ten_that || user?.displayName || '', guiLuc: bayGio() },
      });
      showSuccess(`Đã gửi quyết toán ${p.soPhieu}, chờ kế toán duyệt.`);
      onClose();
    } catch (err) { console.error(err); showError('Không gửi được quyết toán.'); } finally { setDangLuu(false); }
  };
  return (
    <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full max-h-full overflow-y-auto rounded-lg border border-slate-200 shadow-2xl cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-black text-slate-900 uppercase tracking-tight">Quyết toán công tác {p.soPhieu}</h3>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className={nhanCls}>Kết quả công tác *</label>
            <textarea value={ketQua} onChange={e => setKetQua(e.target.value)} rows={3} placeholder="Công việc đã làm, kết quả, việc cần theo dõi tiếp" className={inputCls} />
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-3 py-2 bg-slate-100 text-[10px] font-black text-slate-600 uppercase tracking-widest">Chi phí thực tế (theo hoá đơn, chứng từ)</div>
            <div className="divide-y divide-slate-200">
              {thucChi.map((d, i) => (
                <div key={i} className="p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                  <select value={d.loai} onChange={e => setThucChi(x => x.map((y, k) => k === i ? { ...y, loai: e.target.value } : y))} className={`${oNho} sm:col-span-3`}>
                    {LOAI_CHI_CT.map(l => <option key={l}>{l}</option>)}
                  </select>
                  <input value={d.dienGiai} onChange={e => setThucChi(x => x.map((y, k) => k === i ? { ...y, dienGiai: e.target.value } : y))} className={`${oNho} col-span-2 sm:col-span-5`} />
                  <input type="number" value={d.soTien || ''} onChange={e => setThucChi(x => x.map((y, k) => k === i ? { ...y, soTien: Number(e.target.value) } : y))} className={`${oNho} sm:col-span-3 text-right font-bold`} />
                  <button onClick={() => setThucChi(x => x.filter((_, k) => k !== i))} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
            <div className="px-3 py-2 border-t border-slate-200 flex items-center justify-between">
              <button onClick={() => setThucChi(x => [...x, { loai: 'Chi khác', dienGiai: '', soTien: 0 }])} className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Plus size={13} /> Thêm khoản</button>
              <span className="text-xs font-black text-slate-800">Thực chi {tienVN(tc)} đ</span>
            </div>
          </div>
          <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
            Dự toán {tienVN(p.tongDuToan)} đ · đã tạm ứng {tienVN(daUng)} đ ·{' '}
            {tc - daUng > 0 ? <b className="text-rose-700">công ty chi thêm {tienVN(tc - daUng)} đ</b>
              : tc - daUng < 0 ? <b className="text-emerald-700">nhân viên hoàn lại {tienVN(daUng - tc)} đ</b> : <b>không chênh lệch</b>}
          </div>
        </div>
        <div className="border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={gui} disabled={dangLuu} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
            {dangLuu && <Loader2 size={14} className="animate-spin" />} Gửi quyết toán
          </button>
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Màn chính                                                         */
/* ------------------------------------------------------------------ */
const HrBusinessTripScreen: React.FC = () => {
  const { user, userProfile } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { ds: dsNV } = useNhanVien();
  const { ds, loading } = useCongTac();
  const [loc, setLoc] = useState<'' | TrangThaiCT | 'dang_di'>('');
  const [tim, setTim] = useState('');
  const [moForm, setMoForm] = useState(false);
  const [chiTietId, setChiTietId] = useState<string | null>(null);
  // Đến từ "Công việc của tôi": mở đúng phiếu công tác
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('hrBusinessTrips');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (ds.some(p => p.id === moPhieuYC)) { setChiTietId(moPhieuYC); xongMoPhieuYC(); }
  }, [moPhieuYC, ds, xongMoPhieuYC]);
  const [qtCho, setQtCho] = useState<PhieuCongTac | null>(null);
  const [taiKhoan, setTaiKhoan] = useState('TM');
  const tenToi = userProfile?.ten_that || user?.displayName || '';
  const hn = homNay();

  const duyetDuoc = (p: PhieuCongTac) => quyen.coTheDuyetCaNhan({ taoUid: p.nvUid || p.taoUid });
  const keToan = quyen.duocDuyet('chi_tam_ung_cong_tac');
  const laCuaToi = (p: PhieuCongTac) => p.taoUid === user?.uid || (!!p.nvUid && p.nvUid === user?.uid);
  const dangDi = (p: PhieuCongTac) => daDuyetCT(p) && p.tuNgay <= hn && p.denNgay >= hn;

  const dsLoc = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return ds.filter(p => (!loc || (loc === 'dang_di' ? dangDi(p) : p.trangThai === loc)) &&
      (!t || `${p.soPhieu} ${p.hoTen} ${p.maNV} ${p.noiDen} ${p.projectCode} ${(p.nguoiDiCung || []).map(x => x.hoTen).join(' ')}`.toLowerCase().includes(t)));
  }, [ds, loc, tim]);

  const thongKe = {
    choDuyet: ds.filter(p => p.trangThai === 'cho_duyet').length,
    dangDi: ds.filter(dangDi).reduce((a, p) => a + 1 + (p.nguoiDiCung || []).length, 0),
    choTamUng: ds.filter(p => p.trangThai === 'da_duyet' && p.tamUng > 0).length,
    choQT: ds.filter(p => p.trangThai === 'cho_quyet_toan').length,
    tamUngTon: ds.filter(p => p.trangThai === 'da_tam_ung' || p.trangThai === 'cho_quyet_toan').reduce((a, p) => a + (p.chiTamUng ? p.tamUng : 0), 0),
  };
  const ct = ds.find(p => p.id === chiTietId) || null;

  const xuLy = async (p: PhieuCongTac, dongY: boolean) => {
    let lyDo = '';
    if (!dongY) { lyDo = (window.prompt('Lý do từ chối:') || '').trim(); if (!lyDo) return; }
    try { await duyetCongTac(p, dongY, tenToi, lyDo); showSuccess(dongY ? `Đã duyệt ${p.soPhieu}.` : `Đã từ chối ${p.soPhieu}.`); }
    catch (e) { console.error(e); showError('Không cập nhật được phiếu.'); }
  };
  const chiTU = (p: PhieuCongTac) => showConfirm({
    title: 'Chi tạm ứng công tác',
    message: `Chi tạm ứng ${tienVN(p.tamUng)} đ cho ${p.hoTen} từ tài khoản ${taiKhoan}? Hệ thống ghi phiếu chi CTU vào sổ thu chi, hạch toán ${p.projectCode || 'Văn phòng'}.`,
    onConfirm: async () => {
      try { await chiTamUngCongTac(p, taiKhoan, tenToi); showSuccess(`Đã chi tạm ứng ${p.soPhieu}.`); }
      catch (e) { console.error(e); showError('Không ghi được phiếu chi tạm ứng.'); }
    },
  });
  const duyetQT = (p: PhieuCongTac) => {
    const chenh = (p.quyetToan?.tongThucChi || 0) - (p.chiTamUng ? p.tamUng : 0);
    showConfirm({
      title: 'Duyệt quyết toán công tác',
      message: `Ghi công tác phí (CPBH4) ${tienVN(p.quyetToan?.tongThucChi || 0)} đ${p.chiTamUng ? ` và đảo tạm ứng CTU ${tienVN(p.tamUng)} đ` : ''}. `
        + (chenh > 0 ? `Công ty chi thêm ${tienVN(chenh)} đ cho ${p.hoTen} (TK ${taiKhoan}).` : chenh < 0 ? `${p.hoTen} nộp lại ${tienVN(-chenh)} đ tạm ứng thừa (TK ${taiKhoan}).` : 'Không chênh lệch tiền.'),
      onConfirm: async () => {
        try { await duyetQuyetToanCongTac(p, taiKhoan, tenToi); showSuccess(`Đã quyết toán ${p.soPhieu}.`); }
        catch (e) { console.error(e); showError('Không duyệt được quyết toán.'); }
      },
    });
  };
  const huy = (p: PhieuCongTac) => showConfirm({
    title: 'Huỷ phiếu công tác', message: `Huỷ ${p.soPhieu}?`,
    onConfirm: async () => { try { await updateDoc(doc(db, 'hrBusinessTrips', p.id), { trangThai: 'huy', huyBoi: tenToi, huyLuc: bayGio() }); showSuccess('Đã huỷ phiếu.'); } catch { showError('Không huỷ được.'); } },
  });

  const nut = (chu: string, onClick: () => void, cls: string, Icon?: any) => (
    <button onClick={onClick} className={`flex items-center gap-1 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${cls}`}>
      {Icon && <Icon size={13} />} {chu}
    </button>
  );

  const thaoTac = (p: PhieuCongTac) => (
    <div className="flex items-center gap-2 flex-wrap">
      {p.trangThai === 'cho_duyet' && duyetDuoc(p) && <>
        {nut('Từ chối', () => xuLy(p, false), 'border border-rose-200 text-rose-600 hover:bg-rose-100')}
        {nut('Duyệt', () => xuLy(p, true), 'bg-emerald-600 text-white hover:bg-emerald-700', Check)}
      </>}
      {p.trangThai === 'cho_duyet' && laCuaToi(p) && nut('Huỷ', () => huy(p), 'border border-slate-200 text-slate-600 hover:bg-slate-100')}
      {p.trangThai === 'da_duyet' && p.tamUng > 0 && keToan && nut(`Chi tạm ứng`, () => chiTU(p), 'bg-sky-600 text-white hover:bg-sky-700', Banknote)}
      {(p.trangThai === 'da_tam_ung' || (p.trangThai === 'da_duyet' && !p.tamUng)) && (laCuaToi(p) || keToan || quyen.duocVaoTab('hr-employees', ['admin'])) &&
        nut('Gửi quyết toán', () => setQtCho(p), 'border border-indigo-200 text-indigo-700 hover:bg-indigo-100', ClipboardCheck)}
      {p.trangThai === 'cho_quyet_toan' && keToan && nut('Duyệt quyết toán', () => duyetQT(p), 'bg-indigo-600 text-white hover:bg-indigo-700', Check)}
    </div>
  );

  const hoSoToi = dsNV.find(n => n.uid && n.uid === user?.uid && n.trangThai !== 'nghi_viec');

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Briefcase className="text-indigo-600" size={24} /> Đề Nghị Công Tác
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">CEO duyệt · kế toán chi tạm ứng và quyết toán vào sổ thu chi · ngày công tác tự lên bảng công (CT)</p>
        </div>
        <button onClick={() => setMoForm(true)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer shrink-0">
          <Plus size={16} /> Tạo phiếu công tác
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { nhan: 'Chờ duyệt', so: String(thongKe.choDuyet), mau: thongKe.choDuyet ? 'text-amber-600' : 'text-slate-800', k: 'cho_duyet' },
          { nhan: 'Đang đi công tác hôm nay', so: `${thongKe.dangDi} người`, mau: 'text-sky-700', k: 'dang_di' },
          { nhan: 'Chờ chi tạm ứng', so: String(thongKe.choTamUng), mau: 'text-slate-800', k: 'da_duyet' },
          { nhan: 'Chờ duyệt quyết toán', so: String(thongKe.choQT), mau: 'text-indigo-700', k: 'cho_quyet_toan', phu: `tạm ứng chưa quyết toán ${tienVN(thongKe.tamUngTon)} đ` },
        ].map(x => (
          <button key={x.nhan} onClick={() => setLoc(loc === x.k ? '' : x.k as any)}
            className={`text-left bg-white p-4 rounded-lg border shadow-sm cursor-pointer ${loc === x.k ? 'border-indigo-600' : 'border-gray-100 hover:border-slate-300'}`}>
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-xl font-black mt-1 ${x.mau}`}>{x.so}</div>
            {x.phu && <div className="text-[10px] text-slate-500">{x.phu}</div>}
          </button>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm số phiếu, nhân viên, nơi công tác, dự án…" className={`${inputCls} pl-9`} />
        </div>
        <select value={loc} onChange={e => setLoc(e.target.value as any)} className={`${inputCls} sm:w-56`}>
          <option value="">Mọi trạng thái</option>
          <option value="dang_di">Đang đi công tác</option>
          {(Object.keys(NHAN_TT_CT) as TrangThaiCT[]).map(k => <option key={k} value={k}>{NHAN_TT_CT[k][0]}</option>)}
        </select>
        {keToan && (
          <select value={taiKhoan} onChange={e => setTaiKhoan(e.target.value)} title="Tài khoản chi tạm ứng / quyết toán" className={`${inputCls} sm:w-44`}>
            {TAI_KHOAN_TIEN.map(t => <option key={t.code} value={t.code}>Chi từ {t.code}</option>)}
          </select>
        )}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm divide-y divide-slate-100">
        {loading ? (
          <div className="py-14 text-center text-slate-400"><Loader2 size={18} className="animate-spin inline mr-2" /> Đang tải…</div>
        ) : dsLoc.length === 0 ? (
          <div className="py-14 text-center">
            <Briefcase size={26} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-black text-slate-700 uppercase">{ds.length ? 'Không có phiếu phù hợp' : 'Chưa có phiếu công tác'}</p>
            {!dsNV.length && <p className="text-xs text-slate-500 mt-1">Tạo hồ sơ nhân viên ở mục Hồ sơ nhân viên trước.</p>}
          </div>
        ) : dsLoc.map(p => (
          <div key={p.id} className="px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3 hover:bg-slate-100 cursor-pointer" onClick={() => setChiTietId(p.id)}>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-slate-500">{p.soPhieu}</span>
                <span className="text-sm font-black text-slate-800">{p.hoTen}</span>
                {(p.nguoiDiCung || []).length > 0 && <span className="text-[11px] text-slate-500 flex items-center gap-1"><Users size={11} /> +{(p.nguoiDiCung || []).length}: {(p.nguoiDiCung || []).map(x => x.hoTen).join(', ')}</span>}
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_TT_CT[p.trangThai][1]}`}>{NHAN_TT_CT[p.trangThai][0]}</span>
                {dangDi(p) && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest bg-sky-100 text-sky-700">Đang đi</span>}
              </div>
              <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="flex items-center gap-1"><MapPin size={11} /> {p.noiDen}{p.projectCode && <b className="text-indigo-700"> · {p.projectCode}</b>}</span>
                <span className="flex items-center gap-1"><CalendarRange size={11} /> {ngayVN(p.tuNgay)}{p.denNgay !== p.tuNgay ? ` → ${ngayVN(p.denNgay)}` : ''} · {p.soNgay} ngày · {p.phuongTien}</span>
                <span>Dự toán <b>{tienVN(p.tongDuToan)} đ</b>{p.tamUng > 0 && <> · tạm ứng <b>{tienVN(p.tamUng)} đ</b></>}</span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {p.trangThai === 'cho_duyet' && <b className="text-amber-700">Chờ CEO duyệt · </b>}
                Tạo bởi {p.taoBoi} · {p.taoLuc}{p.duyetBoi ? ` · ${p.trangThai === 'tu_choi' ? 'Từ chối' : 'Duyệt'} bởi ${p.duyetBoi}` : ''}{p.lyDoTuChoi ? ` · ${p.lyDoTuChoi}` : ''}
              </div>
            </div>
            <div onClick={e => e.stopPropagation()} className="shrink-0">{thaoTac(p)}</div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">
        Mọi phiếu công tác phải được CEO duyệt trước (duyệt nhanh ở "Công việc của tôi"), sau đó mới chuyển kế toán chi tạm ứng và tính công CT.
        {hoSoToi ? ' Nhân viên tự tạo phiếu ở "Công việc của tôi" → Đề nghị công tác.' : ''}
      </p>

      {ct && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setChiTietId(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3 z-10">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-slate-800">{ct.soPhieu} · {ct.hoTen}</h2>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${NHAN_TT_CT[ct.trangThai][1]}`}>{NHAN_TT_CT[ct.trangThai][0]}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{ct.maNV} · {ct.phongBan}{(ct.nguoiDiCung || []).length > 0 && ` · đi cùng ${(ct.nguoiDiCung || []).map(x => x.hoTen).join(', ')}`}</div>
              </div>
              <button onClick={() => setChiTietId(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  ['Nơi công tác', ct.noiDen], ['Dự án', ct.projectCode ? `${ct.projectCode} — ${ct.projectName}` : 'Không (chi phí văn phòng)'],
                  ['Thời gian', `${ngayVN(ct.tuNgay)} ${ct.gioDi || ''} → ${ngayVN(ct.denNgay)} ${ct.gioVe || ''} · ${ct.soNgay} ngày`], ['Phương tiện', ct.phuongTien],
                ].map(([k, v]) => (
                  <div key={k} className="bg-slate-100 rounded-lg px-3 py-2"><div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{k}</div><div className="text-slate-800 font-bold">{v}</div></div>
                ))}
                <div className="sm:col-span-2 bg-slate-100 rounded-lg px-3 py-2"><div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Mục đích</div><div className="text-slate-800">{ct.mucDich}</div></div>
              </div>
              <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead><tr className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest text-left">
                  <th className="px-3 py-2">Khoản</th><th className="px-3 py-2">Diễn giải</th><th className="px-3 py-2 text-right">Dự toán</th>{ct.quyetToan && <th className="px-3 py-2 text-right">Thực chi</th>}
                </tr></thead>
                <tbody>
                  {[...new Set([...ct.duToan.map(d => d.loai), ...(ct.quyetToan?.thucChi || []).map(d => d.loai)])].map(l => (
                    <tr key={l} className="border-t border-slate-200">
                      <td className="px-3 py-2 font-bold text-slate-700">{l}</td>
                      <td className="px-3 py-2 text-slate-600">{ct.duToan.filter(d => d.loai === l).map(d => d.dienGiai).join('; ')}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">{tienVN(tong(ct.duToan.filter(d => d.loai === l)))}</td>
                      {ct.quyetToan && <td className="px-3 py-2 text-right whitespace-nowrap font-bold">{tienVN(tong(ct.quyetToan.thucChi.filter(d => d.loai === l)))}</td>}
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200 bg-slate-100 font-black">
                    <td className="px-3 py-2" colSpan={2}>Cộng · đề nghị tạm ứng {tienVN(ct.tamUng)} đ</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{tienVN(ct.tongDuToan)}</td>
                    {ct.quyetToan && <td className="px-3 py-2 text-right whitespace-nowrap">{tienVN(ct.quyetToan.tongThucChi)}</td>}
                  </tr>
                </tbody>
              </table>
              <div className="space-y-1 text-[12px] text-slate-600">
                <div>• Tạo bởi {ct.taoBoi} lúc {ct.taoLuc}</div>
                {ct.duyetBoi && <div>• {ct.trangThai === 'tu_choi' ? 'Từ chối' : 'Duyệt'} bởi {ct.duyetBoi} lúc {ct.duyetLuc}{ct.lyDoTuChoi ? ` — ${ct.lyDoTuChoi}` : ''}</div>}
                {ct.chiTamUng && <div>• Chi tạm ứng {tienVN(ct.tamUng)} đ ngày {ngayVN(ct.chiTamUng.ngay)} · {ct.chiTamUng.soPhieu} · TK {ct.chiTamUng.taiKhoan} · {ct.chiTamUng.boi}</div>}
                {ct.quyetToan && <div>• Gửi quyết toán bởi {ct.quyetToan.guiBoi} lúc {ct.quyetToan.guiLuc}</div>}
                {ct.quyetToan?.duyetBoi && <div>• Quyết toán duyệt bởi {ct.quyetToan.duyetBoi} lúc {ct.quyetToan.duyetLuc}
                  {` · ${ct.quyetToan.soPhieu}`}{ct.quyetToan.chenhLech ? ` · ${ct.quyetToan.chenhLech > 0 ? 'chi thêm' : 'nộp lại'} ${tienVN(Math.abs(ct.quyetToan.chenhLech))} đ` : ' · không chênh lệch'}</div>}
              </div>
              {ct.quyetToan?.ketQua && <div className="bg-emerald-100 rounded-lg px-3 py-2 text-[12px] text-emerald-900"><b>Kết quả công tác:</b> {ct.quyetToan.ketQua}</div>}
              <div className="flex justify-end">{thaoTac(ct)}</div>
            </div>
          </div>
        </div>
      )}

      {moForm && <FormCongTac dsNV={dsNV} dsPhieu={ds} onClose={() => setMoForm(false)} />}
      {qtCho && <FormQuyetToanCT p={qtCho} onClose={() => setQtCho(null)} />}
    </div>
  );
};

export default HrBusinessTripScreen;
