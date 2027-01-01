/**
 * ĐỀ NGHỊ THANH TOÁN THẦU PHỤ / ĐỘI NHÓM THEO PHIẾU GIAO KHOÁN (Scope thi công)
 *
 * QLDA / Chỉ huy trưởng lập đề nghị thanh toán thủ công cho từng phiếu giao khoán (tạm ứng, thanh toán đợt,
 * thanh toán quyết toán) → Trưởng BP dự án duyệt (cho_qlda) → CEO duyệt (cho_ceo) → chuyển Kế toán (ceo_ok) và
 * báo Kế toán — Kế toán lập phiếu chi ở Quản lý Thu Chi, lưu xong ĐNTT tự chuyển "Đã thanh toán" và hiện lại ở
 * đây (đã đề nghị / đã chi / còn lại). Khung duyệt dùng chung với ĐNVT, DNTP (KhungDuyet2Buoc).
 *
 * Dùng chung cho đơn đặt hàng của ĐNVT công trường tự mua (kieu 'vt'): căn cứ là giá trị đơn đặt hàng / giá trị
 * thực nhận sau giao nhận hàng hoá; đợt cuối là "thanh toán còn lại (sau giao nhận)". Công trường tự mua không qua
 * Mua hàng và không duyệt lại: NCC, đơn giá, điều khoản đã qua Trưởng BP + CEO ở ĐNVT, nên ĐNTT chuyển thẳng Kế toán
 * (ceo_ok) và báo Kế toán lập phiếu chi — trong giới hạn giá trị đơn đã duyệt.
 *
 * Đơn đặt hàng của ĐỀ NGHỊ CUNG ỨNG (kieu 'cu', subcontractRequests loai 'cung_ung'): chữ như 'vt' (đơn đặt hàng /
 * giao nhận), quy trình như thầu phụ: Trưởng BP dự án → CEO duyệt → Kế toán chi. Ghi nguon 'thau_phu' + loaiTP 'cung_ung'.
 */
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { FileText, Loader2, Paperclip, Plus, Receipt, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { buocQLDACEO, KhungDuyet2Buoc, lucCua, ThanhBuocDuyet } from './KhungDuyet2Buoc';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { db } from '../lib/firebase';
import { tienVN } from '../lib/projectCodes';
import { soPhieuTiep } from '../lib/trangThaiWbs';
import { batBuocHoSoDNTT } from '../lib/quyDinhChungTu';
import { soanNoiDungCK, type DuAnCK, type NccCK } from '../lib/noiDungChuyenKhoan';
import { RotateCcw } from 'lucide-react';

export type LoaiTTTP = 'tam_ung' | 'dot' | 'quyet_toan';
export const TEN_LOAI_TT_TP: Record<LoaiTTTP, string> = { tam_ung: 'Tạm ứng', dot: 'Thanh toán đợt', quyet_toan: 'Thanh toán quyết toán' };

const NHAN_TT: Record<string, { text: string; cls: string }> = {
  cho_qlda: { text: 'Chờ Trưởng BP duyệt', cls: 'bg-amber-100 text-amber-700' },
  cho_ceo: { text: 'Chờ CEO duyệt', cls: 'bg-orange-100 text-orange-700' },
  draft: { text: 'Chờ kiểm soát', cls: 'bg-slate-200 text-slate-700' },
  ns_ok: { text: 'Chờ CEO', cls: 'bg-amber-100 text-amber-700' },
  ceo_ok: { text: 'Kế toán chờ chi', cls: 'bg-indigo-100 text-indigo-700' },
  scheduled: { text: 'Đã lên lịch chi', cls: 'bg-sky-100 text-sky-700' },
  paid: { text: 'Đã chi', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { text: 'Bị từ chối', cls: 'bg-rose-100 text-rose-700' },
};

interface GKToiThieu {
  soGK: string; nhaThau: string; tong: number;
  /** Hợp đồng thực hiện: chỉ khi đã upload bản ký (hieuLuc) mới được đề nghị tạm ứng / thanh toán */
  hopDong?: { so: string; hieuLuc?: boolean };
  dieuKhoan?: { tamUng: number; thanhToan: string; soNgay: number; batDau: string; ketThuc: string };
  quyetToan?: { giaTri: number };
}
interface Tep { id: string; name: string; size: number; fileId: string }

/** Chữ theo loại chứng từ: phiếu giao khoán thầu phụ ('tp') / đơn đặt hàng công trường tự mua ('vt') */
const CHU = {
  tp: { coSo: 'hợp đồng / giao khoán', ketThuc: 'quyết toán', dotCuoi: 'Thanh toán quyết toán', chuaKetThuc: 'Chưa nghiệm thu, quyết toán phiếu giao khoán — chưa lập thanh toán quyết toán được.', tieuDeChua: 'Chưa quyết toán', chungTu: 'Phiếu giao khoán', nguon: 'thau_phu', ref: 'subcontractRequestId', soRef: 'soDNTP', hoSo: 'biên bản nghiệm thu khối lượng, đề nghị của đơn vị, hoá đơn nếu có' },
  cu: { coSo: 'đơn đặt hàng', ketThuc: 'giao nhận', dotCuoi: 'Thanh toán còn lại (sau giao nhận)', chuaKetThuc: 'Chưa giao nhận hàng hoá — chưa lập thanh toán còn lại được.', tieuDeChua: 'Chưa giao nhận', chungTu: 'Đơn đặt hàng', nguon: 'thau_phu', ref: 'subcontractRequestId', soRef: 'soDNTP', hoSo: 'hoá đơn, phiếu giao hàng / biên bản giao nhận, đề nghị của NCC' },
  vt: { coSo: 'đơn đặt hàng', ketThuc: 'giao nhận', dotCuoi: 'Thanh toán còn lại (sau giao nhận)', chuaKetThuc: 'Chưa giao nhận hàng hoá — chưa lập thanh toán còn lại được.', tieuDeChua: 'Chưa giao nhận', chungTu: 'Đơn đặt hàng', nguon: 'cong_truong_mua', ref: 'supplyRequestId', soRef: 'soDNVT', hoSo: 'hoá đơn, phiếu giao hàng / biên bản giao nhận, đề nghị của NCC' },
} as const;

const oNho = 'px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';

export const ThanhToanGK: React.FC<{
  p: { id: string; soPhieu: string; projectCode: string; projectName: string; loai: string; ceoBoi?: string; qldaBoi?: string };
  g: GKToiThieu;
  quyenLap: boolean;
  /** 'tp' phiếu giao khoán thầu phụ (mặc định) · 'cu' đơn đặt hàng đề nghị cung ứng · 'vt' đơn đặt hàng công trường tự mua */
  kieu?: 'tp' | 'vt' | 'cu';
}> = ({ p, g, quyenLap, kieu = 'tp' }) => {
  const C = CHU[kieu];
  const tenLoai = (l?: string) => l === 'quyet_toan' ? C.dotCuoi : TEN_LOAI_TT_TP[l as LoaiTTTP] || 'Thanh toán';
  const { user, userProfile, roles } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const [ds, setDs] = useState<any[]>([]);
  const [mo, setMo] = useState(false);
  const [loai, setLoai] = useState<LoaiTTTP>('tam_ung');
  const [soTien, setSoTien] = useState(0);
  const [noiDung, setNoiDung] = useState('');
  /** Người dùng đã tự sửa nội dung CK → không ghi đè khi đổi loại thanh toán */
  const [suaTayND, setSuaTayND] = useState(false);
  const [duAnCK, setDuAnCK] = useState<DuAnCK | null>(null);
  const [nccCK, setNccCK] = useState<NccCK | null>(null);
  const [han, setHan] = useState('');
  const [stk, setStk] = useState('');
  const [nganHang, setNganHang] = useState('');
  const [chuTK, setChuTK] = useState('');
  const [tep, setTep] = useState<Tep[]>([]);
  const [dangTai, setDangTai] = useState(0);
  const [dangLuu, setDangLuu] = useState(false);
  const [dangDuyet, setDangDuyet] = useState(false);
  /** Đề nghị đang mở khung duyệt */
  const [moDuyet, setMoDuyet] = useState<string | null>(null);
  const quyen = useQuyen();
  const ten = userProfile?.ten_that || user?.displayName || '';
  const duocBuoc = (x: any) => x.status === 'cho_qlda' ? quyen.duocDuyet('tttp_tbp') : x.status === 'cho_ceo' ? quyen.duocDuyet('tttp_ceo') : false;

  useEffect(() => onSnapshot(query(collection(db, 'paymentRequests'), where(C.ref, '==', p.id)),
    s => setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(x => x.soGK === g.soGK || (kieu === 'vt' && !x.soGK && x.supplierName === g.nhaThau))
      .sort((a, b) => String(a.soPhieu).localeCompare(String(b.soPhieu), undefined, { numeric: true }))), () => setDs([])), [p.id, g.soGK, kieu, g.nhaThau]);

  useEffect(() => {
    if (moDuyet && ds.some(x => x.id === moDuyet && (x.status === 'cho_qlda' || x.status === 'cho_ceo'))) return;
    setMoDuyet(ds.find(x => duocBuoc(x))?.id || null);
  }, [ds]); // eslint-disable-line react-hooks/exhaustive-deps

  const coSo = g.quyetToan?.giaTri || g.tong;          // căn cứ: giá trị quyết toán nếu đã có, không thì giá trị giao khoán
  const conHieuLuc = ds.filter(x => x.status !== 'rejected');
  const daDeNghi = conHieuLuc.reduce((a, x) => a + (Number(x.soTien) || 0), 0);
  const daChi = ds.filter(x => x.status === 'paid').reduce((a, x) => a + (Number(x.soTien) || 0), 0);
  const conLai = Math.max(0, coSo - daDeNghi);
  const daTamUng = conHieuLuc.filter(x => x.loaiTTTP === 'tam_ung').reduce((a, x) => a + (Number(x.soTien) || 0), 0);
  const tamUngToiDa = g.dieuKhoan?.tamUng ? Math.round(g.tong * g.dieuKhoan.tamUng / 100) : 0;

  /** Số tiền gợi ý theo loại đợt */
  const goiY = useMemo(() => {
    if (loai === 'tam_ung') return Math.max(0, Math.min(conLai, tamUngToiDa - daTamUng));
    if (loai === 'quyet_toan') return conLai;
    return 0;
  }, [loai, conLai, tamUngToiDa, daTamUng]);

  /** Nội dung chuyển khoản theo cấu trúc chuẩn: MÃ DỰ ÁN - ĐƠN VỊ - MÃ CP + loại thanh toán + số chứng từ */
  const maLoaiCK = (l: LoaiTTTP) => l === 'tam_ung' ? 'TU' : l === 'dot' ? 'TT DOT' : kieu === 'tp' ? 'TT QT' : 'TT CL';
  const noiDungChuan = (l: LoaiTTTP) => soanNoiDungCK({
    duAn: duAnCK, projectCode: p.projectCode, ncc: nccCK, doiTac: g.nhaThau, khoanMuc: 'CPNVLNC', ghiChu: `${maLoaiCK(l)} ${g.soGK}`,
  });
  const moForm = async () => {
    const l: LoaiTTTP = g.quyetToan ? 'quyet_toan' : daTamUng === 0 && tamUngToiDa > 0 ? 'tam_ung' : 'dot';
    setLoai(l); setHan(''); setTep([]); setSuaTayND(false);
    setMo(true);
    // Viết tắt dự án / đơn vị đã khai (Dự án, Danh mục NCC) + số tài khoản NCC nếu có
    try {
      const [pc, ncc] = await Promise.all([
        getDocs(query(collection(db, 'projectConfigs'), where('projectCode', '==', p.projectCode))),
        getDocs(collection(db, 'suppliers')),
      ]);
      const c = pc.docs[0]?.data() as any;
      setDuAnCK({ code: p.projectCode, name: p.projectName || '', vietTat: c?.tenVietTat || '' });
      const t = ncc.docs.map(d => d.data() as any).find(x => String(x.name || '').trim().toLowerCase() === g.nhaThau.trim().toLowerCase());
      if (t) {
        setNccCK({ code: t.code || t.supplierCode || '', name: t.name, vietTat: t.tenVietTat || '', soTaiKhoan: t.soTaiKhoan || '' });
        if (t.soTaiKhoan) setStk(x => x || t.soTaiKhoan);
        if (t.nganHang) setNganHang(x => x || t.nganHang);
      } else setNccCK(null);
    } catch { /* dùng tên đơn vị */ }
  };
  useEffect(() => { if (mo) setSoTien(goiY); }, [mo, loai]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (mo && !suaTayND) setNoiDung(noiDungChuan(loai)); }, [mo, loai, duAnCK, nccCK]); // eslint-disable-line react-hooks/exhaustive-deps

  const taiTep = async (files: FileList | null) => {
    for (const f of Array.from(files || [])) {
      if (f.size > 15 * 1024 * 1024) { showError(`${f.name} lớn hơn 15MB.`); continue; }
      setDangTai(n => n + 1);
      try { const r = await luuFileKyThuat(f); setTep(x => [...x, { id: r.id, name: r.name, size: r.size, fileId: r.id }]); }
      catch { showError(`Không tải được ${f.name}.`); }
      finally { setDangTai(n => n - 1); }
    }
  };

  const lap = () => {
    if (!g.hopDong?.hieuLuc) return showError('Hợp đồng chưa có hiệu lực — upload hợp đồng đã ký trước khi tạm ứng / thanh toán.', 'Hợp đồng chưa hiệu lực');
    if (!(soTien > 0)) return showError('Nhập số tiền đề nghị thanh toán.', 'Thiếu số tiền');
    if (daDeNghi + soTien > coSo) return showError(`Tổng đề nghị (${tienVN(daDeNghi + soTien)} đ) vượt giá trị ${g.quyetToan ? C.ketThuc : C.coSo} ${tienVN(coSo)} đ. Còn được đề nghị ${tienVN(conLai)} đ.`, 'Vượt giá trị');
    if (loai === 'quyet_toan' && !g.quyetToan) return showError(C.chuaKetThuc, C.tieuDeChua);
    if (batBuocHoSoDNTT() && loai !== 'tam_ung' && !tep.length) return showError(`Đính kèm hồ sơ thanh toán (${C.hoSo}).`, 'Thiếu hồ sơ');
    if (dangTai > 0) return showError('Đang tải file, đợi một chút.');
    showConfirm({
      title: 'Lập đề nghị thanh toán',
      message: kieu === 'vt'
        ? `${tenLoai(loai)} ${tienVN(soTien)} đ cho ${g.nhaThau} theo ${g.soGK}? Đơn đã được Trưởng BP dự án và CEO duyệt ở ĐNVT — đề nghị chuyển thẳng Kế toán (Quản lý Thu Chi) lập phiếu chi.`
        : `${tenLoai(loai)} ${tienVN(soTien)} đ cho ${g.nhaThau} theo ${g.soGK}? Trưởng BP dự án duyệt, rồi CEO duyệt, sau đó chuyển Kế toán (Quản lý Thu Chi) lập phiếu chi.`,
      onConfirm: async () => {
        setDangLuu(true);
        try {
          const snap = await getDocs(query(collection(db, 'paymentRequests'), where('projectCode', '==', p.projectCode)));
          const so = `DNTT-${p.projectCode}-${soPhieuTiep(snap.docs.map(d => d.data()), `DNTT-${p.projectCode}-`)}`;
          const dienGiai = `${tenLoai(loai)} ${g.soGK} — ${g.nhaThau}`;
          const noiDungCK = noiDung.trim() || noiDungChuan(loai);
          await addDoc(collection(db, 'paymentRequests'), {
            soPhieu: so, poId: '', soPO: g.soGK, projectCode: p.projectCode, projectName: p.projectName,
            supplierCode: nccCK?.code || '', supplierName: g.nhaThau,
            loaiTT: loai === 'tam_ung' ? 'tam_ung' : loai === 'quyet_toan' ? 'con_lai' : 'dot', loaiTTTP: loai,
            soTien, tongPO: coSo, hoSo: {}, tep,
            // Thầu phụ: Trưởng BP dự án → CEO duyệt → Kế toán chi · Tự mua: đã duyệt ở ĐNVT → thẳng Kế toán chi
            ...(kieu === 'vt'
              ? { status: 'ceo_ok', nsBoi: `Theo ${p.soPhieu} đã duyệt (Trưởng BP ${p.qldaBoi || ''})`.trim(), ceoBoi: p.ceoBoi || '', ceoLuc: serverTimestamp() }
              : { status: 'cho_qlda' }),
            nguon: C.nguon, [C.ref]: p.id, [C.soRef]: p.soPhieu, soGK: g.soGK, ...(g.hopDong ? { soHopDong: g.hopDong.so, ...((g.hopDong as any).contractId ? { hopDongId: (g.hopDong as any).contractId } : {}) } : {}), ...(kieu === 'cu' ? { loaiTP: 'cung_ung' } : {}),
            dienGiai, ghiChu: dienGiai, noiDungCK, hanThanhToan: han,
            nhanTien: { stk: stk.trim(), nganHang: nganHang.trim(), chuTK: chuTK.trim() },
            createdAt: serverTimestamp(), createdBy: user?.uid || '', createdByName: ten,
          });
          const hanTxt = han ? `, hạn ${han.split('-').reverse().join('/')}` : '';
          await addDoc(collection(db, 'notifications'), kieu === 'vt' ? {
            title: `${so} chờ chi · ${g.nhaThau} (công trường tự mua)`,
            content: `${ten} đề nghị ${tenLoai(loai).toLowerCase()} ${tienVN(soTien)} đ cho ${g.nhaThau} theo ${g.soGK} (${p.projectCode})${hanTxt} — ĐNVT ${p.soPhieu} đã duyệt. Lập phiếu chi ở Quản lý Thu Chi.`,
            type: 'info', targetRoles: ['accountant', 'accountant_staff', 'mod_x2'], targetUsers: [], readBy: [], linkTo: 'finance-transactions', createdAt: serverTimestamp(),
          } : {
            title: `${so} chờ Trưởng BP dự án duyệt · ${g.nhaThau}${kieu === 'cu' ? ' (cung ứng)' : ''}`,
            content: `${ten} đề nghị ${tenLoai(loai).toLowerCase()} ${tienVN(soTien)} đ cho ${g.nhaThau} theo ${g.soGK} (${p.projectCode})${hanTxt}. Duyệt ở Scope thi công.`,
            type: 'info', targetRoles: ['project_manager'], targetUsers: [], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
          }).catch(() => {});
          showSuccess(kieu === 'vt' ? `Đã lập ${so} — đã báo Kế toán lập phiếu chi.` : `Đã lập ${so} — chờ Trưởng BP dự án duyệt, rồi CEO, sau đó chuyển Kế toán.`);
          setMo(false);
        } catch { showError('Không lập được đề nghị thanh toán.'); }
        finally { setDangLuu(false); }
      },
    });
  };

  const thongBao = (d: Record<string, any>) => addDoc(collection(db, 'notifications'), { type: 'info', targetRoles: [], targetUsers: [], readBy: [], createdAt: serverTimestamp(), ...d }).catch(() => {});
  const duyet = (x: any) => (yk: string) => {
    const tbp = x.status === 'cho_qlda';
    showConfirm({
      title: tbp ? 'Trưởng BP dự án duyệt thanh toán' : 'CEO duyệt thanh toán',
      message: `Duyệt ${x.soPhieu} · ${tenLoai(x.loaiTTTP)} ${tienVN(x.soTien)} đ cho ${x.supplierName}? ${tbp ? 'Đề nghị chuyển CEO duyệt.' : 'Đề nghị chuyển Kế toán lập phiếu chi.'}${yk ? `\nÝ kiến: ${yk}` : ''}`,
      onConfirm: async () => {
        setDangDuyet(true);
        try {
          if (tbp) {
            await updateDoc(doc(db, 'paymentRequests', x.id), { status: 'cho_ceo', qldaBoi: ten, qldaUid: user?.uid || '', qldaLuc: new Date().toISOString(), qldaYKien: yk, nsBoi: `Trưởng BP ${ten}`, nsLuc: serverTimestamp() });
            await thongBao({ title: `${x.soPhieu} chờ CEO duyệt · ${x.supplierName}`, content: `Trưởng BP dự án ${ten} đã duyệt ${tenLoai(x.loaiTTTP).toLowerCase()} ${tienVN(x.soTien)} đ theo ${x.soGK} (${x.projectCode}).${yk ? ` Ý kiến: ${yk}` : ''}`, targetRoles: ['ceo'], linkTo: 'construction-scope' });
            showSuccess(`Trưởng BP dự án đã duyệt ${x.soPhieu}, chuyển CEO.`);
          } else {
            await updateDoc(doc(db, 'paymentRequests', x.id), { status: 'ceo_ok', ceoBoi: ten, ceoLuc: new Date().toISOString(), ceoYKien: yk });
            await thongBao({ title: `${x.soPhieu} chờ chi · ${x.supplierName}`, content: `Trưởng BP dự án và CEO đã duyệt ${tenLoai(x.loaiTTTP).toLowerCase()} ${tienVN(x.soTien)} đ cho ${x.supplierName} theo ${x.soGK} (${x.projectCode})${x.hanThanhToan ? `, hạn ${String(x.hanThanhToan).split('-').reverse().join('/')}` : ''}. Lập phiếu chi ở Quản lý Thu Chi.`, targetRoles: ['accountant', 'accountant_staff', 'mod_x2'], linkTo: 'finance-transactions' });
            showSuccess(`CEO đã duyệt ${x.soPhieu} — đã báo Kế toán lập phiếu chi.`);
          }
          if (x.createdBy) thongBao({ title: `${x.soPhieu}: ${tbp ? 'Trưởng BP dự án' : 'CEO'} đã duyệt`, content: `${ten} đã duyệt ${x.soPhieu}.${yk ? ` Ý kiến: ${yk}` : ''}`, targetUsers: [x.createdBy], linkTo: 'construction-scope' });
        } catch { showError('Không duyệt được. Vui lòng thử lại.'); }
        finally { setDangDuyet(false); }
      },
    });
  };
  const tuChoi = (x: any) => (lyDo: string) => showConfirm({
    title: 'Từ chối đề nghị thanh toán', message: `Từ chối ${x.soPhieu} (${tienVN(x.soTien)} đ)?\nLý do: ${lyDo}`,
    onConfirm: async () => {
      setDangDuyet(true);
      try {
        const buoc = x.status === 'cho_qlda' ? 'qlda' : 'ceo';
        await updateDoc(doc(db, 'paymentRequests', x.id), { status: 'rejected', lyDoTuChoi: lyDo, tuChoiBoi: ten, tuChoi: { buoc, boi: ten, luc: new Date().toISOString(), lyDo } });
        if (x.createdBy) await thongBao({ title: `${x.soPhieu} bị từ chối`, content: `${ten} (${buoc === 'qlda' ? 'Trưởng BP dự án' : 'CEO'}): ${lyDo}`, type: 'warning', targetUsers: [x.createdBy], linkTo: 'construction-scope' });
        showSuccess(`Đã từ chối ${x.soPhieu}.`);
      } catch { showError('Không thực hiện được.'); }
      finally { setDangDuyet(false); }
    },
  });

  const huy = (x: any) => showConfirm({
    title: 'Huỷ đề nghị thanh toán', message: `Huỷ ${x.soPhieu} (${tienVN(x.soTien)} đ)? Kế toán sẽ không thấy đề nghị này nữa.`,
    onConfirm: async () => {
      try { await deleteDoc(doc(db, 'paymentRequests', x.id)); showSuccess(`Đã huỷ ${x.soPhieu}.`); }
      catch { showError('Không huỷ được.'); }
    },
  });
  // Người lập huỷ được khi chưa ai duyệt; admin huỷ được khi chưa chi
  const huyDuoc = (x: any) => x.status !== 'paid' && !x.daHachToan && (roles.includes('admin') || (x.createdBy === user?.uid && (kieu === 'vt' || x.status === 'cho_qlda' || x.status === 'rejected')));

  return (
    <div className="px-3 py-2 border-t border-slate-200 space-y-2">
      <div className="flex items-center gap-2 flex-wrap text-[11px]">
        <Receipt size={12} className="text-slate-400" />
        <span className="text-slate-600">Thanh toán: đã đề nghị <b className="text-slate-800">{tienVN(daDeNghi)}</b> · đã chi <b className="text-emerald-700">{tienVN(daChi)}</b> · còn lại <b className="text-slate-800">{tienVN(conLai)}</b> / {tienVN(coSo)} đ <span className="text-slate-400">(theo {g.quyetToan ? C.ketThuc : C.coSo})</span></span>
        {quyenLap && !mo && conLai > 0 && !g.hopDong?.hieuLuc && (
          <span className="ml-auto text-[10px] font-black text-amber-700" title="Upload hợp đồng đã ký ở dòng hợp đồng phía trên">
            {g.hopDong ? `HĐ ${g.hopDong.so} chưa hiệu lực — chưa được tạm ứng / thanh toán` : 'Chưa có hợp đồng — chưa được tạm ứng / thanh toán'}
          </span>
        )}
        {quyenLap && !mo && conLai > 0 && g.hopDong?.hieuLuc && (
          <button onClick={moForm} className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 text-indigo-700 text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
            <Plus size={12} /> Đề nghị thanh toán
          </button>
        )}
      </div>
      {ds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {ds.map(x => {
            const n = NHAN_TT[x.status] || NHAN_TT.ceo_ok;
            return (
              <span key={x.id} className="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-lg border border-slate-200 bg-white text-[10px]">
                <b className="font-mono text-slate-700">{x.soPhieu}</b>
                <span className="text-slate-500">{tenLoai(x.loaiTTTP)} {tienVN(x.soTien)} đ</span>
                {(x.status === 'cho_qlda' || x.status === 'cho_ceo' || x.status === 'rejected') ? (
                  <button onClick={() => setMoDuyet(moDuyet === x.id ? null : x.id)} title="Xem / duyệt (Trưởng BP dự án → CEO)"
                    className={`font-black px-1.5 py-0.5 rounded-lg cursor-pointer hover:ring-2 hover:ring-indigo-300 ${n.cls}`}>{n.text}</button>
                ) : <span className={`font-black px-1.5 py-0.5 rounded-lg ${n.cls}`}>{n.text}{x.status === 'paid' && x.ngayThanhToan ? ` ${x.ngayThanhToan}` : ''}</span>}
                {(x.tep || []).map((t: Tep) => (
                  <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))} title={t.name} className="text-indigo-600 hover:text-indigo-800 cursor-pointer"><FileText size={11} /></button>
                ))}
                {huyDuoc(x) && <button onClick={() => huy(x)} title="Huỷ đề nghị" className="p-0.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"><X size={11} /></button>}
              </span>
            );
          })}
        </div>
      )}
      {(() => {
        const x = ds.find(y => y.id === moDuyet);
        if (!x) return null;
        const dangCho = x.status === 'cho_qlda' || x.status === 'cho_ceo';
        const buoc = x.status === 'cho_qlda' ? 'qlda' : 'ceo';
        return (
          <div className="space-y-2">
            <ThanhBuocDuyet cacBuoc={[
              { ten: 'QLDA / CHT lập', trang: 'xong', nhanXong: 'Đã lập', nguoi: x.createdByName || '—', luc: lucCua(x.createdAt) },
              ...buocQLDACEO(x, { dangQLDA: x.status === 'cho_qlda', dangCEO: x.status === 'cho_ceo', biTuChoi: x.status === 'rejected' }),
            ]} />
            {dangCho && (
              <KhungDuyet2Buoc
                khoa={`${x.id}|${x.status}`}
                tieuDe={`${x.soPhieu} · Bước ${buoc === 'qlda' ? '2/3 · Trưởng BP dự án duyệt' : '3/3 · CEO duyệt'}`}
                nguoiDuyet={buoc === 'qlda' ? 'Trưởng bộ phận dự án' : 'CEO'}
                duocDuyet={duocBuoc(x)} dangGhi={dangDuyet}
                lyDoKhongDuoc={buoc === 'qlda' ? 'Bạn không có quyền duyệt bước Trưởng BP dự án.' : 'Bạn không có quyền duyệt bước CEO.'}
                canKiemTra={[
                  `${tenLoai(x.loaiTTTP)} ${tienVN(x.soTien)} đ · ${x.supplierName} · ${x.soGK}`,
                  `Đã đề nghị ${tienVN(daDeNghi)} / ${tienVN(coSo)} đ (theo ${g.quyetToan ? C.ketThuc : C.coSo}) · đã chi ${tienVN(daChi)} đ`,
                  g.dieuKhoan?.thanhToan ? `Điều khoản: ${g.dieuKhoan.tamUng ? `tạm ứng ${g.dieuKhoan.tamUng}% · ` : ''}${g.dieuKhoan.thanhToan}` : `${C.chungTu} chưa có điều khoản thanh toán`,
                  (x.tep || []).length ? `Hồ sơ: ${(x.tep || []).map((t: Tep) => t.name).join(', ')}` : 'Không có hồ sơ đính kèm',
                  ...(buoc === 'ceo' ? [`Ý kiến Trưởng BP dự án${x.qldaBoi ? ` (${x.qldaBoi})` : ''}`] : []),
                ]}
                ketQua={buoc === 'qlda' ? 'Chuyển đề nghị sang CEO duyệt và báo CEO.' : 'Chuyển Kế toán: hiện ở "Đề nghị thanh toán chờ chi" trong Quản lý Thu Chi, Kế toán lập phiếu chi.'}
                ketQuaTuChoi="Từ chối: đề nghị dừng lại, không cộng vào số đã đề nghị — QLDA / CHT lập đề nghị khác nếu cần."
                nhanDuyet={buoc === 'qlda' ? 'Duyệt · chuyển CEO' : 'Duyệt · chuyển Kế toán'}
                onDuyet={duyet(x)} onTuChoi={tuChoi(x)}
              />
            )}
            {x.status === 'rejected' && x.tuChoi && <div className="text-[11px] text-rose-800 bg-rose-100 border border-rose-200 rounded-lg px-3 py-2">{x.soPhieu} bị từ chối bởi {x.tuChoi.boi} — {x.tuChoi.lyDo}</div>}
          </div>
        );
      })()}
      {mo && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-100 p-3 space-y-2">
          <div className="text-[10px] font-black text-indigo-800 uppercase tracking-widest">Đề nghị thanh toán · {g.soGK} · {g.nhaThau}</div>
          {g.dieuKhoan?.thanhToan && <div className="text-[11px] text-indigo-900">Điều khoản: {g.dieuKhoan.tamUng ? `Tạm ứng ${g.dieuKhoan.tamUng}% (${tienVN(tamUngToiDa)} đ) · ` : ''}{g.dieuKhoan.thanhToan}</div>}
          <div className="grid grid-cols-12 gap-1.5">
            <label className="col-span-12 md:col-span-3 text-[10px] font-bold text-slate-600">Loại
              <select value={loai} onChange={e => setLoai(e.target.value as LoaiTTTP)} className={`${oNho} w-full mt-0.5`}>
                <option value="tam_ung">Tạm ứng</option>
                <option value="dot">Thanh toán đợt (theo khối lượng)</option>
                <option value="quyet_toan" disabled={!g.quyetToan}>{C.dotCuoi}{g.quyetToan ? '' : ` (chưa ${C.ketThuc})`}</option>
              </select>
            </label>
            <label className="col-span-6 md:col-span-3 text-[10px] font-bold text-slate-600">Số tiền (đ) *
              <input type="number" min={0} value={soTien || ''} onChange={e => setSoTien(Math.max(0, Number(e.target.value) || 0))} className={`${oNho} w-full text-right mt-0.5 font-black`} />
            </label>
            <label className="col-span-6 md:col-span-2 text-[10px] font-bold text-slate-600">Hạn thanh toán
              <input type="date" value={han} onChange={e => setHan(e.target.value)} className={`${oNho} w-full mt-0.5`} />
            </label>
            <div className="col-span-12 md:col-span-4 text-[10px] font-bold text-slate-600">Loại · chứng từ
              <div className={`${oNho} w-full mt-0.5 bg-slate-100 text-slate-600 truncate`}>{tenLoai(loai)} · {g.soGK}</div>
            </div>
            <label className="col-span-12 text-[10px] font-bold text-slate-600">
              <span className="flex items-center justify-between gap-2">
                <span>Nội dung chuyển khoản <span className="font-normal text-slate-400">(chuẩn: MÃ DỰ ÁN - ĐƠN VỊ - MÃ CP + loại + số chứng từ)</span></span>
                {suaTayND && <button type="button" onClick={() => { setSuaTayND(false); setNoiDung(noiDungChuan(loai)); }} className="flex items-center gap-1 text-indigo-700 hover:text-indigo-900 cursor-pointer"><RotateCcw size={11} /> Về nội dung chuẩn</button>}
              </span>
              <input value={noiDung} onChange={e => { setNoiDung(e.target.value); setSuaTayND(true); }} className={`${oNho} w-full mt-0.5 font-mono`} />
            </label>
            <label className="col-span-12 md:col-span-4 text-[10px] font-bold text-slate-600">Số tài khoản nhận
              <input value={stk} onChange={e => setStk(e.target.value)} className={`${oNho} w-full mt-0.5`} />
            </label>
            <label className="col-span-6 md:col-span-4 text-[10px] font-bold text-slate-600">Ngân hàng
              <input value={nganHang} onChange={e => setNganHang(e.target.value)} className={`${oNho} w-full mt-0.5`} />
            </label>
            <label className="col-span-6 md:col-span-4 text-[10px] font-bold text-slate-600">Chủ tài khoản
              <input value={chuTK} onChange={e => setChuTK(e.target.value)} className={`${oNho} w-full mt-0.5`} />
            </label>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-dashed border-indigo-300 bg-white text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer">
              <Paperclip size={12} /> Hồ sơ thanh toán{batBuocHoSoDNTT() && loai !== 'tam_ung' ? ' *' : ''}
              <input type="file" multiple className="hidden" accept="image/*,application/pdf,.xlsx,.xls,.doc,.docx" onChange={e => { taiTep(e.target.files); e.target.value = ''; }} />
            </label>
            {tep.map(t => (
              <span key={t.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700">
                <FileText size={11} className="text-slate-400" /><span className="max-w-[180px] truncate">{t.name}</span>
                <button onClick={() => setTep(x => x.filter(y => y.id !== t.id))} className="p-0.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>
              </span>
            ))}
            {dangTai > 0 && <span className="text-[11px] text-slate-500 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> đang tải {dangTai} file</span>}
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] text-indigo-900">Còn được đề nghị {tienVN(conLai)} đ{loai === 'tam_ung' && tamUngToiDa ? ` · tạm ứng tối đa theo điều khoản ${tienVN(tamUngToiDa)} đ (đã ${tienVN(daTamUng)} đ)` : ''} · {kieu === 'vt' ? 'đơn đã duyệt ở ĐNVT → chuyển thẳng Kế toán lập phiếu chi' : 'Trưởng BP dự án → CEO duyệt → Kế toán chi'}</span>
            <div className="flex gap-2">
              <button onClick={() => setMo(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={lap} disabled={dangLuu} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
                {dangLuu ? <Loader2 size={12} className="animate-spin" /> : <Receipt size={12} />} {kieu === 'vt' ? 'Lập · chuyển Kế toán' : 'Lập · trình duyệt'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
