/**
 * TẠM ỨNG · THANH TOÁN · GIẢI CHI CÁ NHÂN
 *  - FormDeNghiCaNhan: nhân viên lập đề nghị (mở từ "Công việc của tôi").
 *  - Màn chính (Quản lý tài chính): kế toán rà mã, chọn tài khoản rồi chi / hạch toán; quản lý duyệt.
 * Quy tắc ghi sổ: xem src/lib/deNghiCaNhan.ts.
 */
import { addDoc, collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { MA_CP_VT_NHO_LE, giaiChiCuaPhieu, tienMuaQuy } from '../lib/giaCongNgoai';
import {
  Banknote, Check, FileText, HandCoins, Loader2, Paperclip, Plus, ReceiptText, Search, Trash2, Undo2, Upload, Users, Wallet, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { DANG_XU_LY_DN, TEN_LOAI_DN, TIEN_TO_DN, chenhGiaiChi, conLaiTamUng, daHoanUng, duyetDeNghi, hoanTatDeNghi, keToanKiemDeNghi, nhanChenhGC, nhanTrangThaiDN, noiHachToanDong, tamUngChuaGiaiChi, useDeNghiCaNhan, type DeNghiCaNhan, type DongDeNghi, type LoaiDeNghi, type TepDN } from '../lib/deNghiCaNhan';
import { nenAnh } from '../lib/docAnhChuyenKhoan';
import { KHOAN_MUC, TAI_KHOAN_TIEN, TRUNG_TAM, kiemTraPhanBo, tienVN } from '../lib/financeCodes';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { layNguoiDuyetCaNhan, ngayVN, type NhanVien } from '../lib/hcns';
import { useQuyen } from '../lib/phanQuyen';
import { NguoiDuyetDon } from './HrAttendanceScreen';

import { xemTep } from '../lib/xemTep';
const homNay = () => new Date().toISOString().slice(0, 10);
const sauNgay = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const oNho = 'px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
const tong = (ds: DongDeNghi[]) => ds.reduce((a, d) => a + (Number(d.soTien) || 0), 0);
const TEP_TOI_DA = 950 * 1024;

/** Khoản mua vật tư nhỏ lẻ xưởng bằng quỹ thủ kho (phiếu xưởng trạng thái da_mua_quy) — để giải chi / đối chiếu */
function useMuaNhoLeQuy(bat = true) {
  const [ds, setDs] = useState<any[]>([]);
  useEffect(() => {
    if (!bat) return;
    return onSnapshot(query(collection(db, 'purchaseRequests'), where('gcnTrangThai', '==', 'da_mua_quy')),
      s => setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => setDs([]));
  }, [bat]);
  return ds;
}

function useDuAn() {
  const [ds, setDs] = useState<Array<{ code: string; name: string }>>([]);
  useEffect(() => {
    getDocs(collection(db, 'projectConfigs')).then(s => setDs(s.docs.map(d => d.data() as any).filter(d => d.projectCode)
      .map(d => ({ code: d.projectCode, name: d.projectName || '' })).sort((a, b) => a.code.localeCompare(b.code)))).catch(() => {});
  }, []);
  return ds;
}

const chonMa = (value: string, onChange: (v: string) => void, cls = oNho, khoa = false) => {
  const ds = KHOAN_MUC.filter(k => k.loai === 'chi' && k.khoi === 'chi_phi');
  return (
    <select disabled={khoa} value={value} onChange={e => onChange(e.target.value)} className={`${cls} disabled:bg-slate-100`}>
      <option value="">-- Mã chi phí --</option>
      {[...new Set(ds.map(k => k.nhom))].map(n => (
        <optgroup key={n} label={n}>{ds.filter(k => k.nhom === n).map(k => <option key={k.code} value={k.code}>{k.code} — {k.name}</option>)}</optgroup>
      ))}
    </select>
  );
};
const chonDuAn = (duAn: Array<{ code: string; name: string }>, value: string, onChange: (v: string) => void, cls = oNho, rong = 'Theo mã / phiếu', khoa = false) => (
  <select disabled={khoa} value={value} onChange={e => onChange(e.target.value)} className={`${cls} disabled:bg-slate-100`}>
    <option value="">{rong}</option>
    <optgroup label="Trung tâm chi phí">{TRUNG_TAM.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}</optgroup>
    <optgroup label="Dự án">{duAn.map(d => <option key={d.code} value={d.code}>{d.code} — {d.name}</option>)}</optgroup>
  </select>
);

/** Bảng dòng chi phí (thanh toán, giải chi) — dùng cả khi lập và khi kế toán rà mã */
const bangDong = (dong: DongDeNghi[], setDong: (d: DongDeNghi[]) => void, duAn: Array<{ code: string; name: string }>, projectPhieu: string | undefined, sua = true, suaMa = true) => (
  <div className="border border-slate-200 rounded-lg overflow-hidden">
    <div className="divide-y divide-slate-200">
      {dong.map((d, i) => {
        const loi = d.khoanMuc ? kiemTraPhanBo(d.khoanMuc, noiHachToanDong(d, projectPhieu)) : null;
        const doi = (p: Partial<DongDeNghi>) => setDong(dong.map((x, k) => k === i ? { ...x, ...p } : x));
        return (
          <div key={i} className="p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
            <input disabled={!sua} value={d.noiDung} onChange={e => doi({ noiDung: e.target.value })} placeholder="Nội dung chi" className={`${oNho} col-span-2 sm:col-span-4`} />
            <div className="sm:col-span-3">{chonMa(d.khoanMuc, v => doi({ khoanMuc: v }), `${oNho} w-full`, !suaMa)}</div>
            <div className="sm:col-span-2">{chonDuAn(duAn, d.projectCode, v => doi({ projectCode: v }), `${oNho} w-full`, 'Theo mã / phiếu', !suaMa)}</div>
            <input disabled={!sua} type="number" value={d.soTien || ''} onChange={e => doi({ soTien: Number(e.target.value) })} className={`${oNho} sm:col-span-2 text-right font-bold`} />
            {sua ? <button onClick={() => setDong(dong.filter((_, k) => k !== i))} className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer justify-self-end"><Trash2 size={13} /></button> : <span />}
            {loi && <div className="col-span-2 sm:col-span-12 text-[10px] text-rose-600">{loi}</div>}
          </div>
        );
      })}
      {dong.length === 0 && <div className="p-3 text-[11px] text-slate-500">Chưa có khoản chi.</div>}
    </div>
    <div className="px-3 py-2 border-t border-slate-200 flex items-center justify-between">
      {sua ? <button onClick={() => setDong([...dong, { noiDung: '', khoanMuc: '', projectCode: '', soTien: 0 }])} className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Plus size={13} /> Thêm khoản</button> : <span />}
      <span className="text-xs font-black text-slate-800">Cộng {tienVN(tong(dong))} đ</span>
    </div>
  </div>
);

/* ------------------------------------------------------------------ */
/*  Form lập đề nghị                                                  */
/* ------------------------------------------------------------------ */
export const FormDeNghiCaNhan: React.FC<{ loai: LoaiDeNghi; hoSo?: NhanVien; dsDeNghi: DeNghiCaNhan[]; onClose: () => void }> =
  ({ loai, hoSo, dsDeNghi, onClose }) => {
    const { user, userProfile } = useAuth();
    const { showSuccess, showError } = useAlert();
    const duAn = useDuAn();
    const ten = userProfile?.ten_that || user?.displayName || '';
    const [projectCode, setProjectCode] = useState('');
    const [lyDo, setLyDo] = useState('');
    const [soTien, setSoTien] = useState(0);
    const [ngayCan, setNgayCan] = useState(homNay());
    const [hanGiaiChi, setHanGiaiChi] = useState(sauNgay(15));
    const [hinhThuc, setHinhThuc] = useState<'TM' | 'CK'>('CK');
    const [choToi, setChoToi] = useState(true);
    const [thuHuong, setThuHuong] = useState({ ten: '', soTaiKhoan: '', nganHang: '' });
    const [dong, setDong] = useState<DongDeNghi[]>([{ noiDung: '', khoanMuc: '', projectCode: '', soTien: 0 }]);
    const [tamUngId, setTamUngId] = useState('');
    // Giải chi: khoản mua vật tư nhỏ lẻ xưởng bằng quỹ thủ kho của tôi chưa giải chi
    const muaNhoLe = useMuaNhoLeQuy(loai === 'giai_chi');
    const muaChuaGC = muaNhoLe.filter(d => d.muaQuy?.boiUid === user?.uid && !giaiChiCuaPhieu(d, dsDeNghi))
      .sort((a, b) => String(a.muaQuy.ngayMua).localeCompare(String(b.muaQuy.ngayMua)));
    const doiMua = (d: any, chon: boolean) => setDong(ds => chon
      ? [...ds.filter(x => x.noiDung || x.khoanMuc || x.soTien), { noiDung: `${d.soPhieu} · mua vật tư nhỏ lẻ xưởng · ${d.muaQuy.ncc} · ${ngayVN(d.muaQuy.ngayMua)}`, khoanMuc: MA_CP_VT_NHO_LE, projectCode: 'XUONG', soTien: tienMuaQuy(d), refMuaNhoLe: d.id }]
      : ds.filter(x => x.refMuaNhoLe !== d.id));
    const [tep, setTep] = useState<Array<{ ten: string; type: string; dataUrl: string }>>([]);
    const [dangLuu, setDangLuu] = useState(false);
    const tepRef = useRef<HTMLInputElement>(null);

    // Tạm ứng đang có phiếu giải chi / hoàn ứng chờ xử lý thì chưa chọn lại được
    const dangGiaiChi = new Set(dsDeNghi.filter(d => (d.loai === 'giai_chi' || d.loai === 'hoan_ung') && DANG_XU_LY_DN.includes(d.trangThai)).map(d => d.tamUngId));
    const tuCuaToi = dsDeNghi.filter(d => tamUngChuaGiaiChi(d) && d.nguoiUid === user?.uid && !dangGiaiChi.has(d.id));
    const tuChon = tuCuaToi.find(d => d.id === tamUngId);
    const tongDong = tong(dong);
    const conLaiTU = tuChon ? conLaiTamUng(tuChon) : 0;
    const tien = loai === 'tam_ung' || loai === 'hoan_ung' ? soTien : tongDong;
    // Hoàn ứng: mặc định nộp lại toàn bộ phần tạm ứng còn lại
    useEffect(() => { if (loai === 'hoan_ung' && tuChon) setSoTien(conLaiTamUng(tuChon)); }, [loai, tamUngId]);

    const themTep = async (files: FileList | null) => {
      const moi: typeof tep = [];
      for (const f of Array.from(files || [])) {
        try {
          if (f.type.startsWith('image/')) { const a = await nenAnh(f, 1600, 0.8); moi.push({ ten: f.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', dataUrl: a.dataUrl }); }
          else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
            if (f.size > TEP_TOI_DA) { showError(`${f.name}: PDF lớn hơn 950 KB.`); continue; }
            const dataUrl = await new Promise<string>((ok, hong) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = hong; r.readAsDataURL(f); });
            moi.push({ ten: f.name, type: 'application/pdf', dataUrl });
          } else showError(`${f.name}: chỉ nhận ảnh hoặc PDF.`);
        } catch { showError(`${f.name}: không đọc được.`); }
      }
      setTep(t => [...t, ...moi]);
    };

    const gui = async () => {
      if (!user) return;
      if ((loai === 'giai_chi' || loai === 'hoan_ung') && !tuChon) return showError(`Chọn khoản tạm ứng cần ${loai === 'giai_chi' ? 'giải chi' : 'hoàn ứng'}.`, 'Thiếu thông tin');
      if (!lyDo.trim() && loai !== 'giai_chi' && loai !== 'hoan_ung') return showError('Ghi lý do / nội dung đề nghị.', 'Thiếu thông tin');
      if (tien <= 0 && loai !== 'giai_chi') return showError('Số tiền phải lớn hơn 0.', 'Sai số tiền');
      if (loai === 'hoan_ung' && tien > conLaiTU) return showError(`Số tiền hoàn tối đa ${tienVN(conLaiTU)} đ (phần tạm ứng còn lại).`, 'Vượt số tạm ứng');
      if (loai === 'thanh_toan' || loai === 'giai_chi') {
        if (dong.some(d => !d.khoanMuc || !d.soTien)) return showError('Mỗi khoản chi cần mã chi phí và số tiền.', 'Thiếu thông tin');
        const loiMa = dong.map(d => kiemTraPhanBo(d.khoanMuc, noiHachToanDong(d, projectCode || tuChon?.projectCode))).find(Boolean);
        if (loiMa) return showError(loiMa, 'Sai phân bổ');
      }
      if (loai === 'thanh_toan' && !choToi && !thuHuong.ten.trim()) return showError('Ghi tên người / đơn vị thụ hưởng.', 'Thiếu thông tin');
      setDangLuu(true);
      try {
        const ql = await layNguoiDuyetCaNhan(user.uid);
        const tienTo = `${TIEN_TO_DN[loai]}${homNay().slice(2, 4)}${homNay().slice(5, 7)}-`;
        const da = new Set(dsDeNghi.map(d => d.soPhieu));
        let n = dsDeNghi.filter(d => d.soPhieu?.startsWith(tienTo)).length + 1;
        while (da.has(`${tienTo}${String(n).padStart(3, '0')}`)) n++;
        const soPhieu = `${tienTo}${String(n).padStart(3, '0')}`;
        const tepLuu: TepDN[] = [];
        for (const t of tep) {
          const r = await addDoc(collection(db, 'financeFiles'), { dataUrl: t.dataUrl, ten: t.ten, type: t.type, soPhieu, createdAt: serverTimestamp() });
          tepLuu.push({ id: r.id, ten: t.ten, type: t.type });
        }
        const banThan = { ten, soTaiKhoan: (hoSo as any)?.soTaiKhoan || '', nganHang: (hoSo as any)?.nganHang || '' };
        await addDoc(collection(db, 'personalRequests'), {
          soPhieu, loai, nguoiUid: user.uid, nguoiTen: ten, maNV: hoSo?.maNV || '', phongBan: hoSo?.phongBan || '',
          projectCode: loai === 'giai_chi' || loai === 'hoan_ung' ? (tuChon?.projectCode || '') : projectCode,
          lyDo: loai === 'giai_chi' ? (lyDo.trim() || `Giải chi ${tuChon!.soPhieu}: ${tuChon!.lyDo}`)
            : loai === 'hoan_ung' ? (lyDo.trim() || `Hoàn ứng ${tuChon!.soPhieu}: ${tuChon!.lyDo}`) : lyDo.trim(),
          soTien: tien,
          ...(loai === 'thanh_toan' || loai === 'giai_chi' ? { dong } : {}),
          ...(loai === 'tam_ung' ? { ngayCan, hanGiaiChi, hinhThucNhan: hinhThuc, thuHuong: banThan } : {}),
          ...(loai === 'thanh_toan' ? { ngayCan, hinhThucNhan: hinhThuc, thuHuong: choToi ? banThan : thuHuong } : {}),
          ...(loai === 'giai_chi' ? { tamUngId: tuChon!.id, soTamUng: tuChon!.soPhieu, daUng: conLaiTU } : {}),
          ...(loai === 'hoan_ung' ? { tamUngId: tuChon!.id, soTamUng: tuChon!.soPhieu, daUng: conLaiTU, hinhThucNhan: hinhThuc } : {}),
          // Tạm ứng / thanh toán / giải chi: kế toán kiểm tra xác nhận trước rồi mới trình CEO
          tep: tepLuu, trangThai: loai === 'hoan_ung' ? 'cho_duyet' : 'cho_ke_toan', quanLyUid: ql.quanLyUid, quanLyTen: ql.quanLyTen,
          taoLuc: new Date().toLocaleString('vi-VN'), createdAt: serverTimestamp(),
        });
        showSuccess(loai === 'hoan_ung' ? `Đã gửi ${soPhieu}, chờ CEO duyệt.` : `Đã gửi ${soPhieu}, chờ kế toán kiểm tra xác nhận rồi CEO duyệt.`);
        onClose();
      } catch (e) {
        console.error(e);
        showError('Không gửi được đề nghị.');
      } finally {
        setDangLuu(false);
      }
    };

    const Icon = loai === 'tam_ung' ? HandCoins : loai === 'thanh_toan' ? ReceiptText : loai === 'hoan_ung' ? Undo2 : Wallet;
    return (
      <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
        <div className="relative bg-white w-full max-h-full overflow-y-auto rounded-lg border border-slate-200 shadow-2xl cua-so-lon">
          <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between z-10">
            <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2"><Icon size={18} className="text-indigo-600" /> {TEN_LOAI_DN[loai]}</h3>
            <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
          </div>
          <div className="p-5 space-y-4">
            <div className="text-sm text-slate-700">Người đề nghị: <b>{ten}</b>{hoSo && <span className="text-slate-500"> · {hoSo.maNV} · {hoSo.phongBan}</span>}</div>

            {(loai === 'giai_chi' || loai === 'hoan_ung') && (
              <div>
                <label className={nhanCls}>Khoản tạm ứng cần {loai === 'giai_chi' ? 'giải chi' : 'hoàn ứng'} *</label>
                <select value={tamUngId} onChange={e => setTamUngId(e.target.value)} className={inputCls}>
                  <option value="">{tuCuaToi.length ? '— Chọn —' : 'Không có khoản tạm ứng nào đang chờ giải chi'}</option>
                  {tuCuaToi.map(t => <option key={t.id} value={t.id}>{t.soPhieu} · {tienVN(conLaiTamUng(t))} đ{daHoanUng(t) ? ` (đã hoàn ${tienVN(daHoanUng(t))} đ)` : ''} · {t.lyDo}{t.hanGiaiChi ? ` · hạn ${ngayVN(t.hanGiaiChi)}` : ''}</option>)}
                </select>
              </div>
            )}

            {loai === 'hoan_ung' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={nhanCls}>Số tiền hoàn ứng *</label>
                  <input type="number" min={0} max={conLaiTU} value={soTien || ''} onChange={e => setSoTien(Number(e.target.value))} className={`${inputCls} text-right font-black`} />
                  {tuChon && <p className="text-[10px] text-slate-500 mt-1">Tạm ứng còn lại {tienVN(conLaiTU)} đ{soTien < conLaiTU && soTien > 0 ? ` · sau hoàn còn ${tienVN(conLaiTU - soTien)} đ phải giải chi` : ''}</p>}
                </div>
                <div>
                  <label className={nhanCls}>Hình thức nộp lại</label>
                  <select value={hinhThuc} onChange={e => setHinhThuc(e.target.value as any)} className={inputCls}>
                    <option value="CK">Chuyển khoản về công ty</option><option value="TM">Nộp tiền mặt</option>
                  </select>
                </div>
                <div>
                  <label className={nhanCls}>Ghi chú</label>
                  <input value={lyDo} onChange={e => setLyDo(e.target.value)} placeholder="VD: Không dùng hết tiền ứng" className={inputCls} />
                </div>
              </div>
            )}

            {loai !== 'giai_chi' && loai !== 'hoan_ung' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className={nhanCls}>{loai === 'tam_ung' ? 'Lý do tạm ứng *' : 'Nội dung thanh toán *'}</label>
                  <input value={lyDo} onChange={e => setLyDo(e.target.value)} className={inputCls}
                    placeholder={loai === 'tam_ung' ? 'VD: Mua vật tư lẻ cho công trình, chi phí tiếp khách…' : 'VD: Thanh toán tiền in bản vẽ, hoàn tiền mua phụ kiện gấp'} />
                </div>
                <div>
                  <label className={nhanCls}>Dự án</label>
                  {chonDuAn(duAn, projectCode, setProjectCode, inputCls, 'Không gắn dự án')}
                </div>
                <div>
                  <label className={nhanCls}>Ngày cần tiền</label>
                  <input type="date" value={ngayCan} onChange={e => setNgayCan(e.target.value)} className={inputCls} />
                </div>
              </div>
            )}

            {loai === 'tam_ung' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={nhanCls}>Số tiền tạm ứng *</label>
                  <input type="number" min={0} value={soTien || ''} onChange={e => setSoTien(Number(e.target.value))} className={`${inputCls} text-right font-black`} />
                </div>
                <div>
                  <label className={nhanCls}>Hạn giải chi</label>
                  <input type="date" value={hanGiaiChi} min={ngayCan} onChange={e => setHanGiaiChi(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={nhanCls}>Nhận tiền</label>
                  <select value={hinhThuc} onChange={e => setHinhThuc(e.target.value as any)} className={inputCls}>
                    <option value="CK">Chuyển khoản</option><option value="TM">Tiền mặt</option>
                  </select>
                </div>
              </div>
            )}

            {loai === 'giai_chi' && muaChuaGC.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-100 p-3 space-y-1.5" data-mua-nho-le-gc>
                <div className="text-[10px] font-black uppercase tracking-widest text-amber-800">{`Mua vật tư nhỏ lẻ xưởng bằng quỹ thủ kho · chưa giải chi (${muaChuaGC.length})`}</div>
                {muaChuaGC.map(d => {
                  const chon = dong.some(x => x.refMuaNhoLe === d.id);
                  return (
                    <label key={d.id} className="flex items-center gap-2 text-xs text-slate-700 bg-white rounded-lg border border-amber-200 px-2 py-1.5 cursor-pointer" data-chon-mua={d.soPhieu}>
                      <input type="checkbox" checked={chon} onChange={e => doiMua(d, e.target.checked)} />
                      <span className="font-mono font-black">{d.soPhieu}</span>
                      <span>{`${ngayVN(d.muaQuy.ngayMua)} · ${d.muaQuy.ncc} · ${(d.items || []).map((i: any) => i.materialCode).join(', ')}`}</span>
                      <b className="ml-auto">{`${tienVN(tienMuaQuy(d))} đ`}</b>
                    </label>
                  );
                })}
                <button type="button" onClick={() => muaChuaGC.forEach(d => !dong.some(x => x.refMuaNhoLe === d.id) && doiMua(d, true))} className="text-[11px] font-black text-amber-800 hover:underline cursor-pointer">Chọn tất cả</button>
              </div>
            )}

            {(loai === 'thanh_toan' || loai === 'giai_chi') && (
              <div>
                <label className={nhanCls}>{loai === 'giai_chi' ? 'Chi phí thực tế đã chi từ tiền tạm ứng *' : 'Các khoản thanh toán *'}</label>
                {bangDong(dong, setDong, duAn, projectCode || tuChon?.projectCode)}
                <p className="text-[10px] text-slate-500 mt-1">Chọn mã chi phí theo hệ thống KQKD; dự án để trống thì hạch toán theo mã (XƯỞNG, VP…) hoặc dự án của phiếu.</p>
              </div>
            )}

            {loai === 'giai_chi' && tuChon && (
              <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
                Tạm ứng còn {tienVN(conLaiTU)} đ{daHoanUng(tuChon) ? ` (đã hoàn ${tienVN(daHoanUng(tuChon))} đ)` : ''} · thực chi {tienVN(tongDong)} đ ·{' '}
                {tongDong - conLaiTU > 0 ? <b className="text-rose-700">công ty chi thêm {tienVN(tongDong - conLaiTU)} đ</b>
                  : tongDong - conLaiTU < 0 ? <b className="text-emerald-700">nộp lại {tienVN(conLaiTU - tongDong)} đ</b> : <b>không chênh lệch</b>}
              </div>
            )}

            {loai === 'thanh_toan' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  {[[true, 'Hoàn tiền cho tôi (tôi đã tự chi)'], [false, 'Trả cho đơn vị / người khác']].map(([v, t]) => (
                    <button key={String(v)} onClick={() => setChoToi(v as boolean)}
                      className={`flex-1 px-3 py-2 rounded-lg text-xs font-black border cursor-pointer ${choToi === v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>{t as string}</button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className={nhanCls}>Hình thức</label>
                    <select value={hinhThuc} onChange={e => setHinhThuc(e.target.value as any)} className={inputCls}>
                      <option value="CK">Chuyển khoản</option><option value="TM">Tiền mặt</option>
                    </select>
                  </div>
                  {!choToi && <>
                    <div><label className={nhanCls}>Thụ hưởng *</label><input value={thuHuong.ten} onChange={e => setThuHuong({ ...thuHuong, ten: e.target.value })} className={inputCls} /></div>
                    <div><label className={nhanCls}>Số tài khoản</label><input value={thuHuong.soTaiKhoan} onChange={e => setThuHuong({ ...thuHuong, soTaiKhoan: e.target.value.replace(/\D/g, '') })} className={`${inputCls} font-mono`} /></div>
                    <div><label className={nhanCls}>Ngân hàng</label><input value={thuHuong.nganHang} onChange={e => setThuHuong({ ...thuHuong, nganHang: e.target.value })} className={inputCls} /></div>
                  </>}
                </div>
              </div>
            )}

            <div>
              <label className={nhanCls}>{loai === 'tam_ung' ? 'Tài liệu kèm theo' : loai === 'hoan_ung' ? 'Chứng từ nộp tiền (ảnh chuyển khoản…)' : 'Hoá đơn, chứng từ *'}</label>
              <input ref={tepRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { themTep(e.target.files); e.target.value = ''; }} />
              <div className="flex flex-wrap gap-2 items-center">
                {tep.map((t, i) => (
                  <span key={i} className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2 py-1 rounded-lg flex items-center gap-1">
                    <FileText size={11} /> {t.ten}<button onClick={() => setTep(x => x.filter((_, k) => k !== i))} className="cursor-pointer text-slate-400 hover:text-rose-600"><X size={11} /></button>
                  </span>
                ))}
                <button onClick={() => tepRef.current?.click()} className="text-xs font-black text-indigo-700 cursor-pointer flex items-center gap-1"><Upload size={13} /> Upload ảnh / PDF</button>
              </div>
            </div>

            <div className="rounded-lg bg-indigo-100 px-3 py-2 text-sm text-indigo-900">{loai === 'hoan_ung' ? 'Số tiền nộp lại' : 'Tổng đề nghị'}: <b>{tienVN(tien)} đ</b></div>
            <NguoiDuyetDon uid={user?.uid} />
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
/*  Màn xử lý cho kế toán / quản lý                                    */
/* ------------------------------------------------------------------ */
const PersonalRequestScreen: React.FC = () => {
  const { user, userProfile } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { ds, loading } = useDeNghiCaNhan();
  const duAn = useDuAn();
  const [loai, setLoai] = useState<'' | LoaiDeNghi>('');
  const [locTT, setLocTT] = useState<'' | 'cho_ke_toan' | 'cho_duyet' | 'da_duyet' | 'cho_giai_chi' | 'hoan_tat'>('');
  const [tim, setTim] = useState('');
  const [chiTietId, setChiTietId] = useState<string | null>(null);
  // Đến từ "Công việc của tôi": mở đúng đề nghị cá nhân
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('personalRequests');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (ds.some(d => d.id === moPhieuYC)) { setChiTietId(moPhieuYC); xongMoPhieuYC(); }
  }, [moPhieuYC, ds, xongMoPhieuYC]);
  const [dongSua, setDongSua] = useState<DongDeNghi[]>([]);
  const [taiKhoan, setTaiKhoan] = useState('TCB');
  /** Xem tệp: cửa sổ xem chung (xem + tải về) */
  const setTepXem = (x: { ten: string; url: string; type: string } | null) => { if (x) xemTep({ ten: x.ten, url: x.url, type: x.type }); };
  const [dangXL, setDangXL] = useState(false);
  const tenToi = userProfile?.ten_that || user?.displayName || '';
  const keToan = quyen.duocDuyet('chi_tam_ung_cong_tac');
  const tenDuAn = (c: string) => TRUNG_TAM.find(t => t.code === c)?.name || duAn.find(d => d.code === c)?.name || '';

  const dsLoc = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return ds.filter(d => (!loai || d.loai === loai) &&
      (!locTT || (locTT === 'cho_giai_chi' ? tamUngChuaGiaiChi(d) : d.trangThai === locTT)) &&
      (!t || `${d.soPhieu} ${d.nguoiTen} ${d.lyDo} ${d.projectCode}`.toLowerCase().includes(t)));
  }, [ds, loai, locTT, tim]);

  const thongKe = {
    choKeToan: ds.filter(d => d.trangThai === 'cho_ke_toan').length,
    choDuyet: ds.filter(d => d.trangThai === 'cho_duyet').length,
    choChi: ds.filter(d => d.trangThai === 'da_duyet').length,
    tamUngTon: ds.filter(tamUngChuaGiaiChi).reduce((a, d) => a + conLaiTamUng(d), 0),
    quaHanGC: ds.filter(d => tamUngChuaGiaiChi(d) && d.hanGiaiChi && d.hanGiaiChi < homNay()).length,
  };

  /** Tổng hợp tạm ứng · giải chi · hoàn ứng theo từng nhân viên — kế toán theo dõi xử lý */
  const [xemTongHop, setXemTongHop] = useState(true);
  const tongHopNV = useMemo(() => {
    const m = new Map<string, { uid: string; ten: string; phongBan: string; daUng: number; daGiaiChi: number; daHoan: number; conLai: number; quaHan: number; choXuLy: number; soTU: number }>();
    const lay = (d: DeNghiCaNhan) => {
      const k = d.nguoiUid || d.nguoiTen;
      if (!m.has(k)) m.set(k, { uid: k, ten: d.nguoiTen, phongBan: d.phongBan || '', daUng: 0, daGiaiChi: 0, daHoan: 0, conLai: 0, quaHan: 0, choXuLy: 0, soTU: 0 });
      return m.get(k)!;
    };
    ds.forEach(d => {
      if (d.trangThai === 'huy' || d.trangThai === 'tu_choi') return;
      const x = lay(d);
      if (DANG_XU_LY_DN.includes(d.trangThai)) x.choXuLy += 1;
      if (d.trangThai !== 'hoan_tat') return;
      if (d.loai === 'tam_ung') {
        x.daUng += d.soTien; x.soTU += 1;
        if (tamUngChuaGiaiChi(d)) { x.conLai += conLaiTamUng(d); if (d.hanGiaiChi && d.hanGiaiChi < homNay()) x.quaHan += 1; }
      }
      if (d.loai === 'giai_chi') x.daGiaiChi += d.daUng || 0;
      if (d.loai === 'hoan_ung') x.daHoan += d.soTien;
    });
    return [...m.values()].filter(x => x.soTU > 0 || x.choXuLy > 0).sort((a, b) => b.conLai - a.conLai || b.quaHan - a.quaHan || a.ten.localeCompare(b.ten));
  }, [ds]);

  const ct = ds.find(d => d.id === chiTietId) || null;
  const coMuaNhoLe = !!ct && ct.loai === 'giai_chi' && (ct.dong || []).some(x => x.refMuaNhoLe);
  const muaNhoLeCT = useMuaNhoLeQuy(coMuaNhoLe);
  useEffect(() => { setDongSua(ct?.dong ? ct.dong.map(x => ({ ...x })) : []); }, [chiTietId, ct?.trangThai]);
  useEffect(() => { if (ct) setTaiKhoan(ct.hinhThucNhan === 'TM' ? 'TM' : 'TCB'); }, [chiTietId]);

  const duyetDuoc = (d: DeNghiCaNhan) => quyen.coTheDuyetCaNhan({ taoUid: d.nguoiUid });
  /** Kế toán sửa được các khoản: giải chi lúc kiểm tra xác nhận (trước CEO), thanh toán lúc chi */
  const suaDong = !!ct && keToan && (((ct.loai === 'giai_chi' || ct.loai === 'thanh_toan') && ct.trangThai === 'cho_ke_toan') || (ct.loai === 'thanh_toan' && ct.trangThai === 'da_duyet'));
  const xuLy = async (d: DeNghiCaNhan, dongY: boolean) => {
    let lyDo = '';
    if (!dongY) { lyDo = (window.prompt('Lý do từ chối:') || '').trim(); if (!lyDo) return; }
    try { await duyetDeNghi(d, dongY, tenToi, lyDo); showSuccess(dongY ? `Đã duyệt ${d.soPhieu}.` : `Đã từ chối ${d.soPhieu}.`); }
    catch { showError('Không cập nhật được.'); }
  };
  /** Kế toán kiểm tra (tạm ứng / thanh toán / giải chi): xác nhận → CEO duyệt, hoặc trả lại nhân viên */
  const keToanKiem = (d: DeNghiCaNhan, dat: boolean) => {
    if (!dat) {
      const lyDo = (window.prompt('Lý do trả lại (thiếu chứng từ, sai số tiền, sai mã chi phí…):') || '').trim();
      if (!lyDo) return;
      keToanKiemDeNghi(d, false, tenToi, [], lyDo).then(() => showSuccess(`Đã trả lại ${d.soPhieu} cho ${d.nguoiTen}.`)).catch(() => showError('Không cập nhật được.'));
      return;
    }
    if (d.loai === 'tam_ung') {
      showConfirm({
        title: 'Kế toán kiểm tra đề nghị tạm ứng',
        message: `Xác nhận ${d.soPhieu}: ${tienVN(d.soTien)} đ cho ${d.nguoiTen} — ${d.lyDo}. Đã kiểm chứng từ, mã chi phí và dự án? Phiếu chuyển CEO duyệt.`,
        onConfirm: async () => {
          try { await keToanKiemDeNghi(d, true, tenToi, []); showSuccess(`Đã xác nhận ${d.soPhieu} — chờ CEO duyệt.`); }
          catch { showError('Không cập nhật được.'); }
        },
      });
      return;
    }
    if (!dongSua.length) return showError(d.loai === 'thanh_toan' ? 'Đề nghị thanh toán chưa có khoản chi nào.' : 'Phiếu giải chi chưa có khoản chi thực tế nào.');
    const loi = dongSua.map(x => !x.khoanMuc ? 'Có khoản chưa có mã chi phí' : !(Number(x.soTien) > 0) ? 'Có khoản chưa có số tiền' : kiemTraPhanBo(x.khoanMuc, noiHachToanDong(x, d.projectCode))).find(Boolean);
    if (loi) return showError(loi, 'Chưa xác nhận được');
    const thucChi = tong(dongSua);
    const chenh = thucChi - (d.daUng || 0);
    const laGC = d.loai === 'giai_chi';
    showConfirm({
      title: laGC ? 'Kế toán xác nhận giải chi' : 'Kế toán kiểm tra đề nghị thanh toán',
      message: laGC
        ? `Xác nhận ${d.soPhieu}: đã ứng ${tienVN(d.daUng || 0)} đ, thực chi ${tienVN(thucChi)} đ theo ${dongSua.length} khoản (chứng từ, mã chi phí, dự án đã kiểm). ${nhanChenhGC(chenh, d.nguoiTen)}. Phiếu chuyển CEO duyệt.`
        : `Xác nhận ${d.soPhieu}: ${tienVN(thucChi)} đ theo ${dongSua.length} khoản chi (chứng từ, mã chi phí, dự án đã kiểm). Phiếu chuyển CEO duyệt.`,
      onConfirm: async () => {
        try { await keToanKiemDeNghi(d, true, tenToi, dongSua.map(x => ({ ...x, soTien: Number(x.soTien) || 0 }))); showSuccess(`Đã xác nhận ${d.soPhieu} — chờ CEO duyệt.`); }
        catch { showError('Không cập nhật được.'); }
      },
    });
  };
  const hoanTat = (d: DeNghiCaNhan) => {
    // Giải chi: dùng đúng các khoản kế toán đã xác nhận và CEO đã duyệt
    const dong = d.loai === 'tam_ung' || d.loai === 'hoan_ung' ? [] : d.loai === 'giai_chi' ? (d.dong || []) : dongSua;
    if (d.loai === 'hoan_ung') {
      return showConfirm({
        title: 'Xác nhận đã thu hoàn ứng',
        message: `Xác nhận đã nhận ${tienVN(d.soTien)} đ ${d.nguoiTen} nộp lại (${d.hinhThucNhan === 'TM' ? 'tiền mặt' : 'chuyển khoản'}) vào tài khoản ${taiKhoan}? Sổ thu chi ghi dòng CTU âm, giảm khoản tạm ứng ${d.soTamUng}.`,
        onConfirm: async () => {
          setDangXL(true);
          try { const so = await hoanTatDeNghi(d, taiKhoan, tenToi, [], tenDuAn, ds); showSuccess(`Đã ghi sổ ${so}.`); }
          catch (e) { console.error(e); showError('Không ghi được sổ thu chi.'); }
          finally { setDangXL(false); }
        },
      });
    }
    if (d.loai !== 'tam_ung') {
      const loi = dong.map(x => !x.khoanMuc ? 'Có khoản chưa có mã chi phí' : kiemTraPhanBo(x.khoanMuc, noiHachToanDong(x, d.projectCode))).find(Boolean);
      if (loi) return showError(loi, 'Sai phân bổ');
    }
    const tongMoi = d.loai === 'tam_ung' ? d.soTien : tong(dong);
    const chenh = d.loai === 'giai_chi' ? tongMoi - (d.daUng || 0) : tongMoi;
    showConfirm({
      title: d.loai === 'giai_chi' ? (chenh > 0 ? 'Chi chênh lệch & hạch toán giải chi' : chenh < 0 ? 'Thu chênh lệch & hạch toán giải chi' : 'Hạch toán giải chi') : 'Chi tiền',
      message: d.loai === 'giai_chi'
        ? `${chenh > 0 ? `Chi thêm ${tienVN(chenh)} đ cho ${d.thuHuong?.ten || d.nguoiTen} từ tài khoản ${taiKhoan}` : chenh < 0 ? `Xác nhận đã thu ${tienVN(-chenh)} đ ${d.nguoiTen} nộp lại vào tài khoản ${taiKhoan}` : 'Không phát sinh thu / chi tiền'}. Sổ thu chi chuyển ${tienVN(d.daUng || 0)} đ tạm ứng ${d.soTamUng} sang ${dong.length} khoản chi phí thực tế (${tienVN(tongMoi)} đ).`
        : `Chi ${tienVN(tongMoi)} đ cho ${d.thuHuong?.ten || d.nguoiTen} từ tài khoản ${taiKhoan}? Sổ thu chi tự ghi ${d.loai === 'tam_ung' ? 'phiếu chi mã CTU' : `${dong.length} dòng theo mã chi phí`}.`,
      onConfirm: async () => {
        setDangXL(true);
        try {
          const so = await hoanTatDeNghi(d, taiKhoan, tenToi, dong, tenDuAn, ds);
          showSuccess(`Đã ghi sổ ${so}.`);
        } catch (e) { console.error(e); showError('Không ghi được sổ thu chi.'); }
        finally { setDangXL(false); }
      },
    });
  };
  const huy = (d: DeNghiCaNhan) => showConfirm({
    title: 'Huỷ đề nghị', message: `Huỷ ${d.soPhieu}?`,
    onConfirm: async () => { try { await updateDoc(doc(db, 'personalRequests', d.id), { trangThai: 'huy' }); showSuccess('Đã huỷ.'); } catch { showError('Không huỷ được.'); } },
  });
  const moTep = async (t: TepDN) => {
    try {
      const url = String(((await getDoc(doc(db, 'financeFiles', t.id))).data() as any)?.dataUrl || '');
      if (!url) throw new Error();
      let xem = url;
      if (!t.type.startsWith('image/')) { try { xem = URL.createObjectURL(await (await fetch(url)).blob()); } catch { /* giữ */ } }
      setTepXem({ ten: t.ten, url: xem, type: t.type });
    } catch { showError(`Không mở được ${t.ten}.`); }
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
          <HandCoins className="text-indigo-600" size={24} /> Tạm Ứng · Thanh Toán · Giải Chi · Hoàn Ứng
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">Đề nghị của nhân viên lập ở "Công việc của tôi" · CEO duyệt · kế toán rà mã chi phí rồi chi / hạch toán / xác nhận thu hoàn ứng, sổ thu chi tự ghi. Tạm ứng / thanh toán / giải chi: kế toán kiểm tra xác nhận trước → CEO duyệt → kế toán chi / hạch toán.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { nhan: 'Chờ kế toán kiểm tra', so: String(thongKe.choKeToan), mau: 'text-violet-700', k: 'cho_ke_toan' },
          { nhan: 'Chờ CEO duyệt', so: String(thongKe.choDuyet), mau: 'text-amber-600', k: 'cho_duyet' },
          { nhan: 'Chờ kế toán chi / hạch toán', so: String(thongKe.choChi), mau: 'text-sky-700', k: 'da_duyet' },
          { nhan: 'Tạm ứng chưa giải chi', so: `${tienVN(thongKe.tamUngTon)} đ`, mau: 'text-indigo-700', k: 'cho_giai_chi' },
          { nhan: 'Quá hạn giải chi', so: String(thongKe.quaHanGC), mau: thongKe.quaHanGC ? 'text-rose-700' : 'text-slate-800', k: 'cho_giai_chi' },
        ].map(x => (
          <button key={x.nhan} onClick={() => setLocTT(locTT === x.k ? '' : x.k as any)}
            className={`text-left bg-white p-4 rounded-lg border shadow-sm cursor-pointer ${locTT === x.k ? 'border-indigo-600' : 'border-gray-100 hover:border-slate-300'}`}>
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-lg font-black mt-1 ${x.mau}`}>{x.so}</div>
          </button>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row gap-3">
        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg w-fit">
          {([['', 'Tất cả'], ['tam_ung', 'Tạm ứng'], ['thanh_toan', 'Thanh toán'], ['giai_chi', 'Giải chi'], ['hoan_ung', 'Hoàn ứng']] as const).map(([k, t]) => (
            <button key={k} onClick={() => setLoai(k)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase cursor-pointer ${loai === k ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>
              {t} ({k ? ds.filter(d => d.loai === k).length : ds.length})
            </button>
          ))}
        </div>
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm số phiếu, người đề nghị, nội dung, dự án…" className={`${inputCls} pl-9`} />
        </div>
      </div>

      {/* Tổng hợp của tất cả nhân viên */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <button onClick={() => setXemTongHop(v => !v)} className="w-full px-4 py-3 flex items-center gap-2 text-left cursor-pointer border-b border-slate-200">
          <Users size={15} className="text-indigo-600" />
          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Tổng hợp tạm ứng · giải chi · hoàn ứng theo nhân viên ({tongHopNV.length})</span>
          <span className="ml-auto text-[11px] text-slate-500">{xemTongHop ? 'Thu gọn' : 'Mở'}</span>
        </button>
        {xemTongHop && (tongHopNV.length === 0 ? <p className="text-xs text-slate-500 text-center py-6">Chưa có nhân viên nào tạm ứng.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[860px]">
              <thead className="bg-slate-100">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-2">Nhân viên</th>
                  <th className="px-4 py-2 text-right">Đã tạm ứng</th>
                  <th className="px-4 py-2 text-right">Đã giải chi</th>
                  <th className="px-4 py-2 text-right">Đã hoàn ứng</th>
                  <th className="px-4 py-2 text-right">Còn phải giải chi / hoàn</th>
                  <th className="px-4 py-2 text-center">Quá hạn</th>
                  <th className="px-4 py-2 text-center">Phiếu chờ xử lý</th>
                </tr>
              </thead>
              <tbody>
                {tongHopNV.map(x => (
                  <tr key={x.uid} onClick={() => { setTim(x.ten); setLoai(''); setLocTT(''); }} className="border-t border-slate-200 hover:bg-slate-100 cursor-pointer" title="Lọc các phiếu của nhân viên này">
                    <td className="px-4 py-2"><div className="text-xs font-black text-slate-800">{x.ten}</div><div className="text-[10px] text-slate-500">{x.phongBan || '—'} · {x.soTU} lần ứng</div></td>
                    <td className="px-4 py-2 text-xs text-right font-bold text-slate-700">{tienVN(x.daUng)}</td>
                    <td className="px-4 py-2 text-xs text-right text-slate-700">{tienVN(x.daGiaiChi)}</td>
                    <td className="px-4 py-2 text-xs text-right text-emerald-700">{tienVN(x.daHoan)}</td>
                    <td className={`px-4 py-2 text-xs text-right font-black ${x.conLai > 0 ? 'text-indigo-700' : 'text-slate-400'}`}>{tienVN(x.conLai)}</td>
                    <td className="px-4 py-2 text-center">{x.quaHan ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">{x.quaHan}</span> : <span className="text-[10px] text-slate-400">—</span>}</td>
                    <td className="px-4 py-2 text-center">{x.choXuLy ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700">{x.choXuLy}</span> : <span className="text-[10px] text-slate-400">—</span>}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-300 bg-slate-100">
                  <td className="px-4 py-2 text-[10px] font-black text-slate-600 uppercase tracking-widest">Cộng</td>
                  {(['daUng', 'daGiaiChi', 'daHoan', 'conLai'] as const).map(k => (
                    <td key={k} className="px-4 py-2 text-xs text-right font-black text-slate-800">{tienVN(tongHopNV.reduce((a, x) => a + x[k], 0))}</td>
                  ))}
                  <td className="px-4 py-2 text-center text-xs font-black text-rose-700">{tongHopNV.reduce((a, x) => a + x.quaHan, 0) || ''}</td>
                  <td className="px-4 py-2 text-center text-xs font-black text-amber-700">{tongHopNV.reduce((a, x) => a + x.choXuLy, 0) || ''}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm divide-y divide-slate-100">
        {loading ? <div className="py-14 text-center text-slate-400"><Loader2 size={18} className="animate-spin inline mr-2" /> Đang tải…</div>
          : dsLoc.length === 0 ? (
            <div className="py-14 text-center">
              <HandCoins size={26} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-black text-slate-700 uppercase">{ds.length ? 'Không có đề nghị phù hợp' : 'Chưa có đề nghị nào'}</p>
              <p className="text-xs text-slate-500 mt-1">Nhân viên lập đề nghị ở Công việc của tôi → Quản lý cá nhân.</p>
            </div>
          ) : dsLoc.map(d => {
            const [nhan, cls] = nhanTrangThaiDN(d);
            const quaHan = tamUngChuaGiaiChi(d) && d.hanGiaiChi && d.hanGiaiChi < homNay();
            return (
              <div key={d.id} onClick={() => setChiTietId(d.id)} className="px-4 py-3 flex flex-col lg:flex-row lg:items-center gap-3 hover:bg-slate-100 cursor-pointer">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-500">{d.soPhieu}</span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 uppercase tracking-widest">{TEN_LOAI_DN[d.loai]}</span>
                    <span className="text-sm font-black text-slate-800">{d.nguoiTen}</span>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${cls}`}>{nhan}</span>
                    {quaHan && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest bg-rose-100 text-rose-700">Quá hạn giải chi</span>}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    {d.lyDo}{d.projectCode && <b className="text-indigo-700"> · {d.projectCode}</b>}
                    {d.loai === 'tam_ung' && d.hanGiaiChi && <span className="text-slate-500"> · hạn giải chi {ngayVN(d.hanGiaiChi)}</span>}
                    {(d.tep || []).length > 0 && <span className="text-slate-500"> · <Paperclip size={10} className="inline" /> {(d.tep || []).length}</span>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-black text-slate-800">{tienVN(d.soTien)} đ</div>
                  {d.loai === 'giai_chi' && <div className="text-[10px] text-slate-500">đã ứng {tienVN(d.daUng || 0)} đ</div>}
                  {d.loai === 'hoan_ung' && <div className="text-[10px] text-slate-500">nộp lại · {d.soTamUng}</div>}
                  {d.loai === 'tam_ung' && daHoanUng(d) > 0 && <div className="text-[10px] text-emerald-700">đã hoàn {tienVN(daHoanUng(d))} đ</div>}
                </div>
              </div>
            );
          })}
      </div>

      {ct && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setChiTietId(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3 z-10">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-black text-slate-800">{ct.soPhieu} · {TEN_LOAI_DN[ct.loai]}</h2>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-widest ${nhanTrangThaiDN(ct)[1]}`}>{nhanTrangThaiDN(ct)[0]}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{ct.nguoiTen}{ct.maNV && ` · ${ct.maNV}`}{ct.phongBan && ` · ${ct.phongBan}`} · lập {ct.taoLuc}</div>
              </div>
              <button onClick={() => setChiTietId(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  ['Số tiền', `${tienVN(ct.soTien)} đ`],
                  ['Dự án', ct.projectCode || '—'],
                  [ct.loai === 'giai_chi' || ct.loai === 'hoan_ung' ? 'Tạm ứng' : 'Ngày cần', ct.loai === 'giai_chi' || ct.loai === 'hoan_ung' ? `${ct.soTamUng} · còn ${tienVN(ct.daUng || 0)} đ` : (ct.ngayCan ? ngayVN(ct.ngayCan) : '—')],
                  ct.loai === 'hoan_ung' ? ['Nộp lại bằng', ct.hinhThucNhan === 'TM' ? 'Tiền mặt' : 'Chuyển khoản']
                    : [ct.loai === 'tam_ung' ? 'Hạn giải chi' : 'Thụ hưởng', ct.loai === 'tam_ung' ? (ct.hanGiaiChi ? ngayVN(ct.hanGiaiChi) : '—') : (ct.thuHuong?.ten || ct.nguoiTen)],
                ].map(([k, v]) => (
                  <div key={k} className="bg-slate-100 rounded-lg px-3 py-2"><div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{k}</div><div className="font-bold text-slate-800">{v}</div></div>
                ))}
              </div>
              <div className="text-slate-700"><b>Nội dung:</b> {ct.lyDo}</div>
              {ct.loai !== 'hoan_ung' && ct.thuHuong && ct.hinhThucNhan === 'CK' && <div className="text-[12px] text-slate-600">Chuyển khoản: {ct.thuHuong.ten} · {ct.thuHuong.soTaiKhoan || 'chưa có STK'} · {ct.thuHuong.nganHang || ''}</div>}
              {(ct.loai === 'thanh_toan' || ct.loai === 'giai_chi') && (
                <div>
                  <div className={nhanCls}>{suaDong ? (ct.loai === 'giai_chi' ? 'Kế toán kiểm tra chứng từ, rà mã chi phí / dự án / số thực chi' : 'Kế toán rà mã chi phí / dự án trước khi ghi sổ') : 'Các khoản'}</div>
                  {bangDong(suaDong ? dongSua : (ct.dong || dongSua), setDongSua, duAn, ct.projectCode, suaDong && ct.loai === 'giai_chi', suaDong)}
                  {coMuaNhoLe && (
                    <div className="mt-2 rounded-lg border border-amber-200 bg-amber-100 px-3 py-2 text-[12px] text-amber-900 space-y-0.5" data-doi-chieu-mua-gc>
                      <b className="text-[10px] uppercase tracking-widest">Đối chiếu mua vật tư nhỏ lẻ xưởng (quỹ thủ kho)</b>
                      {(suaDong ? dongSua : (ct.dong || [])).filter(x => x.refMuaNhoLe).map((x, i) => {
                        const mua = muaNhoLeCT.find(d => d.id === x.refMuaNhoLe);
                        const lech = (Number(x.soTien) || 0) - tienMuaQuy(mua);
                        return <div key={i}>{`${mua?.soPhieu || x.noiDung}: mua ${tienVN(tienMuaQuy(mua))} đ${mua?.muaQuy?.maPN ? ` (nhập kho ${mua.muaQuy.maPN})` : ''} · giải chi ${tienVN(x.soTien)} đ`}{lech ? <b className="text-rose-700">{` · lệch ${lech > 0 ? '+' : ''}${tienVN(lech)} đ`}</b> : ' · khớp'}</div>;
                      })}
                    </div>
                  )}
                  {ct.loai === 'giai_chi' && (() => {
                    const thucChi = suaDong ? tong(dongSua) : (Number(ct.soTien) || 0);
                    const chenh = thucChi - (ct.daUng || 0);
                    return (
                      <div className={`mt-2 rounded-lg border px-3 py-2 text-[12px] ${chenh > 0 ? 'border-sky-200 bg-sky-100 text-sky-800' : chenh < 0 ? 'border-amber-200 bg-amber-100 text-amber-800' : 'border-slate-200 bg-slate-100 text-slate-700'}`} data-chenh-giai-chi={chenh}>
                        <b>{`Đã ứng ${tienVN(ct.daUng || 0)} đ · thực chi ${tienVN(thucChi)} đ → ${nhanChenhGC(chenh, ct.nguoiTen)}`}</b>
                        <div className="text-[11px] mt-0.5 opacity-80">{`Quy trình: kế toán kiểm tra xác nhận → CEO duyệt → kế toán ${chenh > 0 ? 'chi phần chênh lệch' : chenh < 0 ? 'thu phần chênh lệch' : 'hạch toán'}. Ghi sổ: một dòng CTU âm ${tienVN(ct.daUng || 0)} đ (đảo tạm ứng) + các dòng chi phí thực tế theo mã.`}</div>
                      </div>
                    );
                  })()}
                </div>
              )}
              {(ct.tep || []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {(ct.tep || []).map(t => (
                    <button key={t.id} onClick={() => moTep(t)} className="text-[11px] font-bold bg-slate-100 hover:bg-indigo-100 text-slate-700 px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer"><FileText size={11} /> {t.ten}</button>
                  ))}
                </div>
              )}
              <div className="space-y-1 text-[12px] text-slate-600">
                {ct.keToanKiem && <div data-ke-toan-kiem>• {ct.keToanKiem.traLai ? `Kế toán ${ct.keToanKiem.boi} trả lại lúc ${ct.keToanKiem.luc} — ${ct.keToanKiem.ghiChu || ''}` : `Kế toán ${ct.keToanKiem.boi} kiểm tra xác nhận lúc ${ct.keToanKiem.luc} · thực chi ${tienVN(ct.keToanKiem.thucChi || 0)} đ`}</div>}
                {ct.duyetBoi && <div>• {ct.trangThai === 'tu_choi' ? 'Từ chối' : ct.loai === 'giai_chi' ? 'CEO duyệt' : 'Duyệt'} bởi {ct.duyetBoi} lúc {ct.duyetLuc}{ct.lyDoTuChoi ? ` — ${ct.lyDoTuChoi}` : ''}</div>}
                {ct.chi && <div>• {ct.loai === 'giai_chi' ? (chenhGiaiChi(ct) > 0 ? 'Chi chênh lệch & hạch toán' : chenhGiaiChi(ct) < 0 ? 'Thu chênh lệch & hạch toán' : 'Hạch toán') : 'Chi'} ngày {ngayVN(ct.chi.ngay)} · {ct.chi.soPhieu} · TK {ct.chi.taiKhoan} · {ct.chi.boi}</div>}
                {(ct.hoanUng || []).map(h => <div key={h.id}>• Hoàn ứng {h.soPhieu} · {tienVN(h.soTien)} đ ngày {ngayVN(h.ngay)}</div>)}
                {ct.giaiChi && <div>• Đã tất toán bằng {ct.giaiChi.soPhieu} ngày {ngayVN(ct.giaiChi.ngay)}</div>}
              </div>
              <div className="flex items-center justify-end gap-2 flex-wrap">
                {ct.trangThai === 'cho_duyet' && duyetDuoc(ct) && <>
                  <button onClick={() => xuLy(ct, false)} className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase cursor-pointer hover:bg-rose-100">Từ chối</button>
                  <button onClick={() => xuLy(ct, true)} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase cursor-pointer hover:bg-emerald-700 flex items-center gap-1"><Check size={13} /> Duyệt</button>
                </>}
                {ct.trangThai === 'cho_ke_toan' && keToan && <>
                  <button onClick={() => keToanKiem(ct, false)} data-ke-toan-tra-lai className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase cursor-pointer hover:bg-rose-100">Trả lại</button>
                  <button onClick={() => keToanKiem(ct, true)} data-ke-toan-xac-nhan className="px-3 py-2 rounded-lg bg-violet-600 text-white text-[11px] font-black uppercase cursor-pointer hover:bg-violet-700 flex items-center gap-1"><Check size={13} /> Kế toán xác nhận · trình CEO</button>
                </>}
                {(ct.trangThai === 'cho_duyet' || ct.trangThai === 'cho_ke_toan') && ct.nguoiUid === user?.uid && (
                  <button onClick={() => huy(ct)} className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-black uppercase cursor-pointer hover:bg-slate-100">Huỷ</button>
                )}
                {ct.trangThai === 'da_duyet' && keToan && <>
                  <select value={taiKhoan} onChange={e => setTaiKhoan(e.target.value)} className={`${oNho} w-44`}>
                    {TAI_KHOAN_TIEN.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
                  </select>
                  <button onClick={() => hoanTat(ct)} disabled={dangXL} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase cursor-pointer hover:bg-indigo-700 flex items-center gap-1 disabled:bg-slate-300">
                    <Banknote size={13} /> {ct.loai === 'giai_chi' ? (chenhGiaiChi(ct) > 0 ? `Chi chênh lệch ${tienVN(chenhGiaiChi(ct))} đ & hạch toán` : chenhGiaiChi(ct) < 0 ? `Đã thu ${tienVN(-chenhGiaiChi(ct))} đ & hạch toán` : 'Hạch toán giải chi') : ct.loai === 'hoan_ung' ? 'Xác nhận đã thu & ghi sổ' : 'Chi tiền & ghi sổ'}
                  </button>
                </>}
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default PersonalRequestScreen;
