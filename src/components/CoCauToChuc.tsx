/**
 * CƠ CẤU TỔ CHỨC & PHÂN QUYỀN — cây Bộ phận (lồng nhau: Khối → Phòng → …) → Chức vụ → Vị trí hệ thống (quyền)
 *
 * Dùng chung cho:
 *  - Quản lý HCNS → Danh mục tổ chức (cheDo 'hcns'): HCNS thêm/bớt/sửa bộ phận, chức vụ; xem quyền.
 *  - Hệ thống → Nhân sự & phân quyền → Cơ cấu & phân quyền (cheDo 'phan_quyen'): như trên + Admin/CEO sửa quyền ngay trên chức vụ.
 *
 * Dữ liệu: hrSettings/danhMuc (phòng ban có chaId, chức vụ gắn viTri) + configs/viTriHeThong (quyền của vị trí).
 * Đổi tên bộ phận / chức vụ → cập nhật hồ sơ nhân viên đang dùng; xoá → chỉ khi không còn nhân viên dùng.
 * CHỨC VỤ = VỊ TRÍ HỆ THỐNG: mỗi chức vụ trên cây là một vị trí (quyền) riêng. Thêm chức vụ → tạo vị trí; đổi tên → đổi tên vị trí;
 * xoá chức vụ → xoá vị trí. Dữ liệu cũ còn dùng chung vị trí → "Tách thành vị trí riêng".
 */
import { addDoc, collection, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { ArrowDown, ArrowUp, Briefcase, ChevronDown, ChevronRight, Copy, Download, Eye, Folder, FolderOpen, FolderPlus, FolderTree, Loader2, Pencil, Plus, RotateCcw, Search, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import {
  danhMucMacDinh, duongDanPB, luuDanhMucHCNS, pbCon, pbTheoCay, sttPB, taoIdDM, useDanhMucHCNS, type ChucVuDM, type PhongBanDM,
} from '../lib/danhMucHCNS';
import { db } from '../lib/firebase';
import { useNhanVien } from '../lib/hcns';
import { useQuyen, useViTriHeThong } from '../lib/phanQuyen';
import { BUOC_DUYET, MA_TRAN_MAC_DINH, NHAN_CAP, TEN_TAB, VAI_TRO, VI_TRI_KHOA, VI_TRI_KHONG_XOA, laViTriGoc, moRongVaiTro, timVaiTro, vaiTroMoiCua, viTriTheoChucVu, type VaiTro } from '../lib/vaiTro';
import type { UserProfile } from '../types';
import { NhanViTri, useBoSuaViTri } from './QuanLyViTri';
import { VI_TRI_MAC_DINH } from '../lib/coCauMacDinh';
import { xuatCoCauExcel } from '../lib/xuatCoCauExcel';

const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1';
const btnCls = 'flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 cursor-pointer disabled:opacity-40';
const boDau = (s: any) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').trim().toLowerCase();
const CHUNG = 'chung';

type Keo = { loai: 'pb' | 'cv' | 'vt'; id: string } | null;
interface FormPB { id?: string; ten: string; ma: string; moTa: string; chaId: string }
interface FormCV { id?: string; ten: string; moTa: string; phongBanId: string; viTri: string; mau: string }

export const CoCauToChuc: React.FC<{ cheDo: 'hcns' | 'phan_quyen' }> = ({ cheDo }) => {
  const { user, userProfile, rolesThat, batXemThu } = useAuth();
  const { showError, showSuccess, showConfirm } = useAlert();
  const quyen = useQuyen();
  useViTriHeThong();
  const dm = useDanhMucHCNS();
  const { ds: nhanVien } = useNhanVien();
  const tenToi = userProfile?.ten_that || user?.displayName || '';
  const suaQuyen = quyen.suaMaTranDuoc;
  const suaCauTruc = cheDo === 'hcns' || suaQuyen || quyen.duocVaoTab('hr-catalog');

  // Tài khoản (đếm người, cập nhật vai trò khi tách quyền) — chỉ admin/CEO đọc
  const [dsNguoi, setDsNguoi] = useState<UserProfile[]>([]);
  useEffect(() => {
    if (!suaQuyen) return;
    return onSnapshot(collection(db, 'users'), s => setDsNguoi(s.docs.map(d => ({ uid: d.id, ...(d.data() as any) } as UserProfile))), () => {});
  }, [suaQuyen]);

  const ghiNhatKy = (hanhDong: string, chiTiet: string) => addDoc(collection(db, 'activities'), {
    userId: user?.uid || '', userName: tenToi, userEmail: user?.email || '', action: hanhDong, details: chiTiet, timestamp: serverTimestamp(),
  }).catch(() => {});

  const bo = useBoSuaViTri({ dsNguoi, tenToi, ghiNhatKy, onDaLuu: ma => dongBoTenCV(ma) });

  const [chon, setChon] = useState<string>('');
  const [dong, setDong] = useState<Set<string>>(new Set());
  const [tim, setTim] = useState('');
  const [keo, setKeo] = useState<Keo>(null);
  const [tha, setTha] = useState<string | null>(null);
  const [formPB, setFormPB] = useState<FormPB | null>(null);
  const [formCV, setFormCV] = useState<FormCV | null>(null);
  const [dang, setDang] = useState(false);
  // Sửa trực tiếp trên cây: key 'pb:<id>' | 'cv:<id>' (đổi tên), 'moipb:<chaId|goc>' | 'moicv:<pbId|chung>' (thêm mới)
  const [suaO, setSuaO] = useState<{ key: string; gt: string } | null>(null);
  const suaRef = useRef<{ key: string; gt: string } | null>(null);
  const datSua = (x: { key: string; gt: string } | null) => { suaRef.current = x; setSuaO(x); };
  /* ── Số liệu ── */
  const stt = useMemo(() => sttPB(dm), [dm]);
  const nvTheoPB = useMemo(() => { const m = new Map<string, typeof nhanVien>(); nhanVien.forEach(n => { if (n.trangThai === 'nghi_viec') return; m.set(n.phongBan, [...(m.get(n.phongBan) || []), n]); }); return m; }, [nhanVien]);
  const nvTheoCV = useMemo(() => { const m = new Map<string, typeof nhanVien>(); nhanVien.forEach(n => { if (n.trangThai === 'nghi_viec') return; m.set(n.chucVu, [...(m.get(n.chucVu) || []), n]); }); return m; }, [nhanVien]);
  const coPB = new Set(dm.phongBan.map(p => p.id));
  const cvCua = (id: string) => dm.chucVu.filter(c => (id === CHUNG ? !c.phongBanId || !coPB.has(c.phongBanId) : c.phongBanId === id)).sort((a, b) => (a.thuTu ?? 0) - (b.thuTu ?? 0));
  const cvTheoViTri = (ma: string) => dm.chucVu.filter(c => c.viTri === ma);
  const conChau = (id: string): string[] => pbCon(dm, id).flatMap(p => [p.id, ...conChau(p.id)]);
  const soNVPB = (id: string): number => {
    const ids = [id, ...conChau(id)];
    return ids.reduce((t, x) => t + (nvTheoPB.get(dm.phongBan.find(p => p.id === x)?.ten || '')?.length || 0), 0);
  };

  /* ── Lưu danh mục (+ đổi tên → cập nhật hồ sơ) ── */
  const luuDM = async (phongBan: PhongBanDM[], chucVu: ChucVuDM[], doiTen?: { truong: 'phongBan' | 'chucVu'; cu: string; moi: string; pb?: string }, thongBao?: string) => {
    setDang(true);
    try {
      await luuDanhMucHCNS(phongBan, chucVu, tenToi);
      let soNV = 0;
      if (doiTen && doiTen.cu !== doiTen.moi) {
        const ds = nhanVien.filter(n => (n as any)[doiTen.truong] === doiTen.cu && (!doiTen.pb || n.phongBan === doiTen.pb));
        for (let i = 0; i < ds.length; i += 400) {
          const b = writeBatch(db);
          ds.slice(i, i + 400).forEach(n => b.update(doc(db, 'hrEmployees', n.id), { [doiTen.truong]: doiTen.moi }));
          await b.commit();
        }
        soNV = ds.length;
      }
      if (thongBao) showSuccess(`${thongBao}${soNV ? ` · cập nhật ${soNV} hồ sơ nhân viên` : ''}.`);
      return true;
    } catch (e) { console.error(e); showError('Không lưu được danh mục. Kiểm tra quyền ghi cấu hình HCNS.'); return false; }
    finally { setDang(false); }
  };
  const datViTriHoSo = async (tenCV: string, viTri: string, pb?: string) => {
    const ds = nhanVien.filter(n => n.chucVu === tenCV && (!pb || n.phongBan === pb));
    for (let i = 0; i < ds.length; i += 400) {
      const b = writeBatch(db); ds.slice(i, i + 400).forEach(n => b.update(doc(db, 'hrEmployees', n.id), { viTri })); await b.commit();
    }
    return ds;
  };
  const trungTen = (ds: Array<{ id: string; ten: string }>, ten: string, boQua?: string) => ds.some(x => x.id !== boQua && boDau(x.ten) === boDau(ten));
  /** Chức vụ được trùng tên ở bộ phận khác (VD "Giám đốc nhà máy" ở Khối sản xuất và Nhà máy) → lọc nhân viên theo cả bộ phận */
  const tenPBCua = (c: ChucVuDM) => dm.phongBan.find(p => p.id === c.phongBanId)?.ten || '';
  const coTrungTen = (c: Pick<ChucVuDM, 'id' | 'ten'>) => dm.chucVu.some(x => x.id !== c.id && boDau(x.ten) === boDau(c.ten));
  const locPB = (c: ChucVuDM) => (coTrungTen(c) ? tenPBCua(c) : undefined);
  const nvCuaCV = (c: ChucVuDM) => { const ds = nvTheoCV.get(c.ten) || []; const pb = locPB(c); return pb ? ds.filter(n => n.phongBan === pb) : ds; };
  const trungTrongPB = (ten: string, phongBanId: string, boQua?: string) => trungTen(dm.chucVu.filter(x => (x.phongBanId || '') === (phongBanId || '')), ten, boQua);
  const dungChung = (ma: string) => cvTheoViTri(ma).length > 1;
  /** Sửa tên ở form phân quyền → tên chức vụ đổi theo (chức vụ và vị trí là một) */
  const dongBoTenCV = (ma: string) => {
    const v = timVaiTro(ma); const ds = cvTheoViTri(ma);
    if (!v || ds.length !== 1 || ds[0].ten === v.tenViet || trungTrongPB(v.tenViet, ds[0].phongBanId, ds[0].id)) return;
    const c = ds[0];
    luuDM(dm.phongBan, dm.chucVu.map(x => (x.id === c.id ? { ...x, ten: v.tenViet } : x)), { truong: 'chucVu', cu: c.ten, moi: v.tenViet, pb: locPB(c) });
  };
  /** Đổi tên chức vụ → đổi tên vị trí (nhãn viết tắt đổi theo nếu đang là tên viết hoa) */
  const doiTenViTri = async (ma: string, ten: string) => {
    const v = timVaiTro(ma); if (!v || v.tenViet === ten || dungChung(ma)) return;
    const moi = { them: [...bo.ch.them], sua: { ...bo.ch.sua }, xoa: [...bo.ch.xoa] };
    bo.apVao(moi, ma, { ...bo.layBan(v), tenViet: ten, ...(v.ten === v.tenViet.toUpperCase() ? { ten: ten.toUpperCase() } : {}) });
    await bo.luuCauHinh(moi);
  };
  /** Đoán cấp và vị trí quản lý cho chức vụ mới theo tên + trưởng bộ phận cùng phòng */
  const doanQuyenMoi = (ten: string, phongBanId: string): Partial<VaiTro> => {
    const t = boDau(ten);
    const cap: VaiTro['cap'] = /^(truong|giam doc)/.test(t) ? 'quan_ly' : /^(quan ly|to truong|pho|ql)/.test(t) ? 'quan_ly_cap_trung' : 'nhan_vien';
    const truong = cvCua(phongBanId).map(c => timVaiTro(c.viTri)).find(v => v && (v.cap === 'quan_ly' || v.cap === 'dieu_hanh') && v.ma !== 'admin');
    return { cap, thuoc: cap !== 'quan_ly' && truong ? truong.ma : '' };
  };

  /* ── Bộ phận ── */
  const luuPB = async () => {
    if (!formPB) return;
    const ten = formPB.ten.trim();
    if (!ten) return showError('Nhập tên bộ phận.');
    if (trungTen(dm.phongBan, ten, formPB.id)) return showError(`Bộ phận "${ten}" đã có.`);
    if (formPB.id && formPB.chaId && (formPB.chaId === formPB.id || conChau(formPB.id).includes(formPB.chaId))) return showError('Không đặt bộ phận vào chính nó hoặc bộ phận con của nó.');
    if (formPB.id) {
      const cu = dm.phongBan.find(p => p.id === formPB.id)!;
      const doiCha = (cu.chaId || '') !== formPB.chaId;
      const ds = dm.phongBan.map(p => (p.id === formPB.id ? { ...p, ten, ma: formPB.ma.trim(), moTa: formPB.moTa.trim(), chaId: formPB.chaId || undefined, ...(doiCha ? { thuTu: dm.phongBan.length } : {}) } : p));
      if (await luuDM(ds, dm.chucVu, { truong: 'phongBan', cu: cu.ten, moi: ten }, `Đã lưu bộ phận "${ten}"`)) setFormPB(null);
    } else {
      const moi: PhongBanDM = { id: taoIdDM('pb'), ten, ma: formPB.ma.trim(), moTa: formPB.moTa.trim(), thuTu: dm.phongBan.length, ...(formPB.chaId ? { chaId: formPB.chaId } : {}) };
      if (await luuDM([...dm.phongBan, moi], dm.chucVu, undefined, `Đã tạo bộ phận "${ten}"`)) {
        setFormPB(null); setChon(`pb:${moi.id}`);
        if (formPB.chaId) setDong(p => { const n = new Set(p); n.delete(`pb:${formPB.chaId}`); return n; });
      }
    }
  };
  const xoaPB = (p: PhongBanDM) => {
    const soNV = nvTheoPB.get(p.ten)?.length || 0;
    if (soNV) return showError(`Còn ${soNV} nhân viên thuộc "${p.ten}". Chuyển họ sang bộ phận khác rồi mới xoá được.`, 'Chưa xoá được');
    const con = pbCon(dm, p.id); const cv = cvCua(p.id);
    const den = p.chaId && coPB.has(p.chaId) ? dm.phongBan.find(x => x.id === p.chaId)!.ten : '';
    showConfirm({
      title: 'Xoá bộ phận',
      message: `Xoá "${p.ten}"?${con.length ? ` ${con.length} bộ phận con chuyển lên ${den ? `"${den}"` : 'cấp gốc'}.` : ''}${cv.length ? ` ${cv.length} chức vụ chuyển sang ${den ? `"${den}"` : '"Chức vụ dùng chung"'}.` : ''}`,
      onConfirm: async () => {
        const ok = await luuDM(
          dm.phongBan.filter(x => x.id !== p.id).map(x => (x.chaId === p.id ? { ...x, chaId: p.chaId || undefined } : x)),
          dm.chucVu.map(c => (c.phongBanId === p.id ? { ...c, phongBanId: p.chaId && coPB.has(p.chaId) ? p.chaId : '' } : c)),
          undefined, `Đã xoá bộ phận "${p.ten}"`);
        if (ok) setChon(p.chaId ? `pb:${p.chaId}` : '');
      },
    });
  };
  const doiThuTuPB = (p: PhongBanDM, huong: -1 | 1) => {
    const anhEm = pbCon(dm, p.chaId && coPB.has(p.chaId) ? p.chaId : '');
    const i = anhEm.findIndex(x => x.id === p.id); const j = i + huong;
    if (j < 0 || j >= anhEm.length) return;
    [anhEm[i], anhEm[j]] = [anhEm[j], anhEm[i]];
    const tt = new Map(anhEm.map((x, k) => [x.id, k]));
    // giữ thứ tự tương đối với các nhánh khác: đánh lại thuTu toàn bộ theo cây sau khi đổi
    const ds = dm.phongBan.map(x => (tt.has(x.id) ? { ...x, thuTu: (tt.get(x.id) as number) } : x));
    luuDM(ds, dm.chucVu);
  };
  const chuyenPB = (id: string, chaId: string) => {
    const p = dm.phongBan.find(x => x.id === id);
    if (!p || (p.chaId || '') === chaId) return;
    if (chaId && (chaId === id || conChau(id).includes(chaId))) return showError('Không chuyển bộ phận vào chính nó hoặc bộ phận con của nó.');
    const den = chaId ? dm.phongBan.find(x => x.id === chaId)?.ten : 'cấp gốc';
    luuDM(dm.phongBan.map(x => (x.id === id ? { ...x, chaId: chaId || undefined, thuTu: dm.phongBan.length } : x)), dm.chucVu, undefined, `Đã chuyển "${p.ten}" vào ${den}`);
    if (chaId) setDong(s => { const n = new Set(s); n.delete(`pb:${chaId}`); return n; });
  };

  /* ── Chức vụ ── */
  /** Mở form thêm chức vụ; viTri = vị trí đang chưa có trong cơ cấu (đưa vào bộ phận) */
  const moThemCV = (phongBanId: string, viTri = '') => {
    if (!suaQuyen) return showError('Chỉ Admin / CEO thêm chức vụ — mỗi chức vụ là một vị trí hệ thống (quyền).');
    setFormCV({ ten: viTri ? timVaiTro(viTri)?.tenViet || '' : '', moTa: '', phongBanId, viTri, mau: '' });
  };
  const luuCV = async () => {
    if (!formCV) return;
    const ten = formCV.ten.trim();
    if (!ten) return showError('Nhập tên chức vụ.');
    const phongBanId = formCV.phongBanId === CHUNG ? '' : formCV.phongBanId;
    if (trungTrongPB(ten, phongBanId, formCV.id)) return showError(`Chức vụ "${ten}" đã có trong bộ phận này.`);
    if (formCV.id) {
      const cu = dm.chucVu.find(c => c.id === formCV.id)!;
      const ds = dm.chucVu.map(c => (c.id === formCV.id ? { ...c, ten, moTa: formCV.moTa.trim(), phongBanId } : c));
      const ok = await luuDM(dm.phongBan, ds, { truong: 'chucVu', cu: cu.ten, moi: ten, pb: locPB(cu) }, `Đã lưu chức vụ "${ten}"`);
      if (ok && suaQuyen) await doiTenViTri(cu.viTri, ten).catch(e => console.error(e));
      if (ok) setFormCV(null);
      return;
    }
    if (!suaQuyen) return showError('Chỉ Admin / CEO thêm chức vụ — mỗi chức vụ là một vị trí hệ thống (quyền).');
    let viTri = formCV.viTri;
    if (!viTri) {
      setDang(true);
      if (formCV.mau.startsWith('vt:')) viTri = formCV.mau.slice(3); // dùng vị trí có sẵn của phần mềm
      else {
        const mauCV = formCV.mau.startsWith('cv:') ? dm.chucVu.find(c => c.id === formCV.mau.slice(3)) : undefined;
        const ma = await bo.taoBanSao(ten, mauCV?.viTri, mauCV ? undefined : doanQuyenMoi(ten, phongBanId));
        if (!ma) { setDang(false); return; }
        viTri = ma;
      }
      setDang(false);
    }
    const moi: ChucVuDM = { id: taoIdDM('cv'), ten, moTa: formCV.moTa.trim(), phongBanId, viTri, thuTu: dm.chucVu.length };
    if (await luuDM(dm.phongBan, [...dm.chucVu, moi], undefined, `Đã thêm chức vụ "${ten}"`)) {
      if (formCV.mau.startsWith('vt:') || formCV.viTri) await doiTenViTri(viTri, ten).catch(e => console.error(e)); // chức vụ = vị trí: tên khớp nhau
      setFormCV(null); setChon(`cv:${moi.id}`);
      if (phongBanId) setDong(p => { const n = new Set(p); n.delete(`pb:${phongBanId}`); return n; });
    }
  };
  /** Xoá chức vụ = xoá luôn vị trí hệ thống của nó (trừ CEO; vị trí còn chức vụ khác dùng chung thì giữ) */
  const xoaCV = (c: ChucVuDM) => {
    if (!suaQuyen) return showError('Chỉ Admin / CEO xoá chức vụ — mỗi chức vụ là một vị trí hệ thống (quyền).');
    const v = timVaiTro(c.viTri);
    const soNV = nvCuaCV(c).length;
    const soTK = v && !dungChung(v.ma) ? bo.soNguoi(v.ma) : 0;
    if (soNV || soTK) return showError(`${[soNV ? `Còn ${soNV} nhân viên giữ chức vụ "${c.ten}"` : '', soTK ? `${soTK} tài khoản đang mang vị trí này` : ''].filter(Boolean).join('; ')}. Đổi chức vụ cho họ rồi mới xoá được.`, 'Chưa xoá được');
    if (v && VI_TRI_KHONG_XOA.includes(v.ma)) return showError(`"${c.ten}" là vị trí ${v.ten} — không xoá được.`, 'Chưa xoá được');
    const xoaVT = !!v && !dungChung(v.ma);
    showConfirm({
      title: 'Xoá chức vụ',
      message: `Xoá chức vụ "${c.ten}"${xoaVT ? ' cùng vị trí hệ thống và phân quyền của nó' : ''}?${v && !v.tuyChinh && xoaVT ? ' (Vị trí có sẵn — khôi phục được ở cuối cây.)' : ''}`,
      onConfirm: async () => {
        const ok = await luuDM(dm.phongBan, dm.chucVu.filter(x => x.id !== c.id), undefined, `Đã xoá chức vụ "${c.ten}"`);
        if (ok && xoaVT) await bo.xoaThang(v!).catch(e => { console.error(e); showError('Đã xoá chức vụ nhưng chưa xoá được vị trí hệ thống (chỉ Admin / CEO).'); });
        if (ok) setChon(c.phongBanId ? `pb:${c.phongBanId}` : '');
      },
    });
  };
  /** Chức vụ chưa có trong cơ cấu kéo vào bộ phận → tạo chức vụ dùng đúng vị trí đó */
  const themCVTuViTri = async (ma: string, pbId: string) => {
    const v = timVaiTro(ma); if (!v || !suaQuyen || pbId === 'goc') return;
    const phongBanId = pbId === CHUNG ? '' : pbId;
    if (trungTrongPB(v.tenViet, phongBanId)) return showError(`Chức vụ "${v.tenViet}" đã có trong bộ phận này.`);
    const moi: ChucVuDM = { id: taoIdDM('cv'), ten: v.tenViet, phongBanId, viTri: ma, thuTu: dm.chucVu.length };
    if (await luuDM(dm.phongBan, [...dm.chucVu, moi], undefined, `Đã đưa "${v.tenViet}" vào ${phongBanId ? dm.phongBan.find(p => p.id === phongBanId)?.ten : 'Chức vụ dùng chung'}`)) setChon(`cv:${moi.id}`);
  };
  /** Sao chép phân quyền (màn hình, quản lý, bước duyệt) từ chức vụ khác */
  const saoChepQuyen = (c: ChucVuDM, tuId: string) => {
    const v = timVaiTro(c.viTri); const nguon = timVaiTro(dm.chucVu.find(x => x.id === tuId)?.viTri || '');
    if (!v || !nguon || v.ma === nguon.ma) return;
    showConfirm({
      title: 'Sao chép phân quyền',
      message: `Áp phân quyền của "${nguon.tenViet}" (màn hình, nhân viên quản lý, bước duyệt) cho "${c.ten}"? Quyền hiện tại của "${c.ten}" bị thay.`,
      onConfirm: async () => {
        const moi = { them: [...bo.ch.them], sua: { ...bo.ch.sua }, xoa: [...bo.ch.xoa] };
        bo.apVao(moi, v.ma, { ...bo.layBan(nguon), ten: v.ten, tenViet: v.tenViet, moTa: v.moTa, mau: v.mau, ...(VI_TRI_KHOA.includes(nguon.ma) ? { tabs: [], quanLy: undefined, cap: 'quan_ly' as const } : {}) });
        try {
          await bo.luuCauHinh(moi, bo.maTranVoi(v.ma, VI_TRI_KHOA.includes(nguon.ma) ? [] : bo.buocCua(nguon.ma)));
          await ghiNhatKy('Sao chép phân quyền', `${nguon.tenViet} → ${v.tenViet}`);
          showSuccess(`Đã sao chép phân quyền của "${nguon.tenViet}" cho "${c.ten}".`);
        } catch (e) { console.error(e); showError('Không lưu được phân quyền.'); }
      },
    });
  };
  const chuyenCV = (id: string, phongBanId: string) => {
    const c = dm.chucVu.find(x => x.id === id);
    const pb = phongBanId === CHUNG ? '' : phongBanId;
    if (!c || c.phongBanId === pb) return;
    luuDM(dm.phongBan, dm.chucVu.map(x => (x.id === id ? { ...x, phongBanId: pb, thuTu: dm.chucVu.length } : x)), undefined,
      `Đã chuyển "${c.ten}" sang ${pb ? dm.phongBan.find(p => p.id === pb)?.ten : 'Chức vụ dùng chung'}`);
    if (pb) setDong(s => { const n = new Set(s); n.delete(`pb:${pb}`); return n; });
  };
  const doiThuTuCV = (c: ChucVuDM, huong: -1 | 1) => {
    const anhEm = cvCua(c.phongBanId && coPB.has(c.phongBanId) ? c.phongBanId : CHUNG);
    const i = anhEm.findIndex(x => x.id === c.id); const j = i + huong;
    if (j < 0 || j >= anhEm.length) return;
    [anhEm[i], anhEm[j]] = [anhEm[j], anhEm[i]];
    const tt = new Map(anhEm.map((x, k) => [x.id, k]));
    luuDM(dm.phongBan, dm.chucVu.map(x => (tt.has(x.id) ? { ...x, thuTu: tt.get(x.id) as number } : x)));
  };
  /** Khôi phục chức vụ có sẵn đã xoá: trả lại vị trí + đặt lại vào bộ phận mặc định */
  const khoiPhucCV = async (ma: string) => {
    await bo.khoiPhuc(ma);
    if (!dm.chucVu.some(c => c.viTri === ma)) await themCVTuViTri(ma, CHUNG); // kéo sang bộ phận cần đặt
  };
  const taoQuyenChoCV = async (c: ChucVuDM) => {
    const ma = await bo.taoBanSao(c.ten, undefined, doanQuyenMoi(c.ten, c.phongBanId));
    if (ma && await luuDM(dm.phongBan, dm.chucVu.map(x => (x.id === c.id ? { ...x, viTri: ma } : x)), undefined, `Đã tạo phân quyền cho "${c.ten}"`)) await datViTriHoSo(c.ten, ma, locPB(c));
  };
  /** Tách thành vị trí riêng: chức vụ đang dùng chung vị trí với chức vụ khác → tạo vị trí mới (sao chép quyền) cho từng chức vụ */
  const canTach = (() => {
    const theoVT = new Map<string, ChucVuDM[]>();
    dm.chucVu.forEach(c => theoVT.set(c.viTri, [...(theoVT.get(c.viTri) || []), c]));
    return [...theoVT.values()].filter(ds => ds.length > 1).flatMap(ds => ds.slice(1)); // chức vụ đầu giữ vị trí cũ
  })();
  const tachRieng = async (ds: ChucVuDM[]) => {
    if (!ds.length) return;
    setDang(true);
    try {
      const maMoi = await bo.taoNhieu(ds.map(c => ({ tenViet: c.ten, maMau: c.viTri })));
      const doi = new Map(ds.map((c, i) => [c.id, maMoi[i]]));
      await luuDanhMucHCNS(dm.phongBan, dm.chucVu.map(x => (doi.has(x.id) ? { ...x, viTri: doi.get(x.id)! } : x)), tenToi);
      let soHS = 0; let soTK = 0;
      for (const c of ds) {
        const ma = doi.get(c.id)!;
        const dsNV = await datViTriHoSo(c.ten, ma, locPB(c)); soHS += dsNV.length;
        const uids = new Set(dsNV.map(n => n.uid).filter(Boolean) as string[]);
        for (const u of dsNguoi.filter(x => uids.has(x.uid))) {
          const r = Array.isArray(u.roles) ? u.roles : [];
          if (!r.includes(c.viTri)) continue;
          const { role, roles } = moRongVaiTro(vaiTroMoiCua(r).map(x => (x === c.viTri ? ma : x)));
          await updateDoc(doc(db, 'users', u.uid), { role, roles }); soTK++;
        }
      }
      showSuccess(`Đã tách ${ds.length} chức vụ thành vị trí riêng${soHS ? ` · ${soHS} hồ sơ` : ''}${soTK ? ` · ${soTK} tài khoản` : ''}.`);
    } catch (e) { console.error(e); showError('Không tách được quyền.'); }
    finally { setDang(false); }
  };
  const tachQuyen = (c: ChucVuDM) => showConfirm({
    title: 'Tách thành vị trí riêng',
    message: `"${c.ten}" đang dùng chung vị trí với chức vụ khác. Tạo vị trí riêng (sao chép quyền hiện tại) để sửa quyền "${c.ten}" không ảnh hưởng chức vụ khác?`,
    onConfirm: () => tachRieng([c]),
  });

  /** Vị trí có sẵn của phần mềm chưa gắn chức vụ nào (CEO, Kế toán trưởng… — giữ quy trình duyệt mặc định) */
  const viTriCoSanTrong = VAI_TRO.filter(v => laViTriGoc(v.ma) && v.ma !== 'admin' && !dm.chucVu.some(c => c.viTri === v.ma));
  /** Chức vụ mới trùng tên một vị trí có sẵn chưa dùng → gắn luôn vị trí đó */
  const viTriCoSanTheoTen = (ten: string) => { const ma = viTriTheoChucVu(ten); return ma && viTriCoSanTrong.some(v => v.ma === ma) ? ma : ''; };

  /* ── Xuất Excel cơ cấu & phân quyền ── */
  const xuatExcel = () => {
    try {
      xuatCoCauExcel({
        dm, maTran: quyen.maTran, soNV: c => nvCuaCV(c).length, soTK: ma => bo.soNguoi(ma),
        tenNguoi: uid => { const u = dsNguoi.find(x => x.uid === uid); return u?.ten_that || u?.displayName || u?.email || uid; },
      });
      showSuccess('Đã xuất Excel cơ cấu phân quyền.');
    } catch (e) { console.error('Lỗi xuất Excel:', e); showError('Không xuất được file Excel.'); }
  };

  /* ── Khôi phục cơ cấu mặc định của app (coCauMacDinh.ts) ── */
  const khoiPhucMacDinh = () => {
    const md = danhMucMacDinh();
    showConfirm({
      title: 'Khôi phục cơ cấu mặc định',
      message: `Thay cơ cấu hiện tại bằng cơ cấu mặc định của app (${md.phongBan.length} bộ phận, ${md.chucVu.length} chức vụ, kèm phân quyền và bước duyệt)?`
        + ' Bộ phận, chức vụ, vị trí tạo thêm không có trong mặc định sẽ bị xoá. Hồ sơ nhân viên giữ nguyên tên phòng ban / chức vụ.',
      onConfirm: async () => {
        setDang(true);
        try {
          await luuDanhMucHCNS(md.phongBan, md.chucVu, tenToi);
          const buoc = Object.fromEntries(Object.entries(MA_TRAN_MAC_DINH.buoc).map(([k, v]) => [k, { ...v, nguoi: quyen.maTran.buoc[k]?.nguoi || [] }]));
          await bo.luuCauHinh({ them: VI_TRI_MAC_DINH.them, sua: VI_TRI_MAC_DINH.sua, xoa: VI_TRI_MAC_DINH.xoa }, buoc);
          await ghiNhatKy('Khôi phục cơ cấu mặc định', `${md.phongBan.length} bộ phận, ${md.chucVu.length} chức vụ`);
          setChon('');
          showSuccess('Đã khôi phục cơ cấu mặc định.');
        } catch (e) { console.error(e); showError('Không khôi phục được (chỉ Admin / CEO).'); }
        finally { setDang(false); }
      },
    });
  };

  /* ── Xoá toàn bộ cơ cấu (Admin / CEO) — để tạo thủ công lại từ đầu ── */
  const xoaToanBo = () => {
    const tuyChinh = VAI_TRO.filter(v => !laViTriGoc(v.ma)).map(v => v.ma);
    const soTK = dsNguoi.filter(u => (u.roles || []).some(r => tuyChinh.includes(r))).length;
    showConfirm({
      title: 'Xoá toàn bộ cơ cấu',
      message: `Xoá toàn bộ ${dm.phongBan.length} bộ phận, ${dm.chucVu.length} chức vụ và ${tuyChinh.length} vị trí hệ thống tạo thêm (kèm phân quyền, bước duyệt)?`
        + ' Vị trí có sẵn của phần mềm trở về mặc định.'
        + `${soTK ? ` ${soTK} tài khoản đang mang vị trí tạo thêm sẽ mất các quyền đó cho tới khi được gán chức vụ mới.` : ''}`
        + ' Hồ sơ nhân viên giữ nguyên tên phòng ban / chức vụ cũ. Không hoàn tác được.',
      onConfirm: async () => {
        setDang(true);
        try {
          await luuDanhMucHCNS([], [], tenToi);
          const buoc = Object.fromEntries(Object.entries(quyen.maTran.buoc).map(([k, v]) => [k, { ...v, vaiTro: v.vaiTro.filter(r => laViTriGoc(r)) }]));
          await bo.luuCauHinh({ them: [], sua: {}, xoa: [] }, buoc);
          await ghiNhatKy('Xoá toàn bộ cơ cấu tổ chức', `${dm.phongBan.length} bộ phận, ${dm.chucVu.length} chức vụ, ${tuyChinh.length} vị trí tạo thêm`);
          setChon('');
          showSuccess('Đã xoá toàn bộ cơ cấu. Bắt đầu tạo bộ phận, chức vụ mới.');
        } catch (e) { console.error(e); showError('Không xoá được cơ cấu (chỉ Admin / CEO).'); }
        finally { setDang(false); }
      },
    });
  };

  /* ── Sửa trực tiếp trên cây ── */
  const moNhanh = (key: string) => setDong(p => { const n = new Set(p); n.delete(key); return n; });
  const themNhanhPB = (chaId: string) => { if (chaId && chaId !== 'goc') moNhanh(`pb:${chaId}`); datSua({ key: `moipb:${chaId || 'goc'}`, gt: '' }); };
  const themNhanhCV = (pbId: string) => { if (pbId === CHUNG) moNhanh('chung'); else moNhanh(`pb:${pbId}`); datSua({ key: `moicv:${pbId}`, gt: '' }); };
  const doiTenNhanh = (key: string) => {
    const [loai, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    const ten = loai === 'pb' ? dm.phongBan.find(x => x.id === id)?.ten : dm.chucVu.find(x => x.id === id)?.ten;
    if (ten !== undefined && (loai === 'cv' ? suaQuyen : suaCauTruc)) datSua({ key, gt: ten });
  };
  const ghiO = async (tiep = false) => {
    const x = suaRef.current;
    if (!x) return;
    suaRef.current = null; setSuaO(null);
    const ten = x.gt.trim();
    const loai = x.key.slice(0, x.key.indexOf(':')); const id = x.key.slice(x.key.indexOf(':') + 1);
    if (!ten) return;
    if (loai === 'pb') {
      const p = dm.phongBan.find(z => z.id === id); if (!p || p.ten === ten) return;
      if (trungTen(dm.phongBan, ten, id)) return showError(`Bộ phận "${ten}" đã có.`);
      await luuDM(dm.phongBan.map(z => (z.id === id ? { ...z, ten } : z)), dm.chucVu, { truong: 'phongBan', cu: p.ten, moi: ten }, `Đã đổi tên bộ phận "${ten}"`);
    } else if (loai === 'cv') {
      const c = dm.chucVu.find(z => z.id === id); if (!c || c.ten === ten) return;
      if (trungTrongPB(ten, c.phongBanId, id)) return showError(`Chức vụ "${ten}" đã có trong bộ phận này.`);
      const ok = await luuDM(dm.phongBan, dm.chucVu.map(z => (z.id === id ? { ...z, ten } : z)), { truong: 'chucVu', cu: c.ten, moi: ten, pb: locPB(c) }, `Đã đổi tên chức vụ "${ten}"`);
      if (ok) await doiTenViTri(c.viTri, ten).catch(e => console.error(e));
    } else if (loai === 'moicv') {
      if (!suaQuyen) return showError('Chỉ Admin / CEO thêm chức vụ — mỗi chức vụ là một vị trí hệ thống (quyền).');
      const phongBanId = id === CHUNG ? '' : id;
      if (trungTrongPB(ten, phongBanId)) return showError(`Chức vụ "${ten}" đã có trong bộ phận này.`);
      const coSan = viTriCoSanTheoTen(ten);
      const ma = coSan || await bo.taoBanSao(ten, undefined, doanQuyenMoi(ten, phongBanId));
      if (!ma) return;
      const moi: ChucVuDM = { id: taoIdDM('cv'), ten, phongBanId, viTri: ma, thuTu: dm.chucVu.length };
      const ok = await luuDM(dm.phongBan, [...dm.chucVu, moi], undefined, coSan
        ? `Đã thêm chức vụ "${ten}" — dùng vị trí có sẵn của phần mềm (giữ quy trình duyệt mặc định)`
        : `Đã thêm chức vụ "${ten}" — bấm "Sửa phân quyền" để chọn màn hình, bước duyệt`);
      if (ok) { setChon(`cv:${moi.id}`); if (tiep) datSua({ key: x.key, gt: '' }); }
    } else if (loai === 'moipb') {
      if (trungTen(dm.phongBan, ten)) return showError(`Bộ phận "${ten}" đã có.`);
      const chaId = id === 'goc' ? '' : id;
      const moi: PhongBanDM = { id: taoIdDM('pb'), ten, thuTu: dm.phongBan.length, ...(chaId ? { chaId } : {}) };
      const ok = await luuDM([...dm.phongBan, moi], dm.chucVu, undefined, `Đã tạo bộ phận "${ten}"`);
      if (ok) { setChon(`pb:${moi.id}`); if (tiep) datSua({ key: x.key, gt: '' }); }
    }
  };
  const oNhap = (placeholder: string) => (
    <input autoFocus value={suaO?.gt || ''} placeholder={placeholder} data-o-nhap
      onChange={e => datSua({ key: suaO!.key, gt: e.target.value })}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); ghiO(true); } else if (e.key === 'Escape') { e.preventDefault(); datSua(null); } }}
      onBlur={() => ghiO(false)} onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
      className="flex-1 min-w-0 px-2 py-0.5 bg-white border border-indigo-400 rounded-lg text-[13px] text-slate-800 outline-none" />
  );
  /** Dòng nhập mới trong cây (thêm bộ phận / chức vụ) */
  const dongNhap = (key: string, muc: number, loai: 'pb' | 'cv') => (suaO?.key === key ? (
    <div key={key} style={{ paddingLeft: 8 + muc * 18 }} className="flex items-center gap-1.5 pr-2 py-1 rounded-lg bg-indigo-100">
      <span className="w-[18px]" />
      {loai === 'pb' ? <Folder size={15} className="text-amber-500 shrink-0" /> : <Briefcase size={14} className="text-slate-400 shrink-0" />}
      {oNhap(loai === 'pb' ? 'Tên bộ phận mới — Enter lưu, Esc thoát' : 'Tên chức vụ mới (tạo luôn vị trí hệ thống) — Enter lưu, Esc thoát')}
    </div>
  ) : null);
  /** Phím tắt trên cây: F2 đổi tên, Delete xoá, Insert thêm chức vụ */
  const phimCay = (e: React.KeyboardEvent) => {
    if (!suaCauTruc || suaO || !chon) return;
    const loai = chon.slice(0, chon.indexOf(':')); const id = chon.slice(chon.indexOf(':') + 1);
    if (e.key === 'F2' && (loai === 'pb' || loai === 'cv')) { e.preventDefault(); doiTenNhanh(chon); }
    else if (e.key === 'Delete') {
      e.preventDefault();
      if (loai === 'vt' && suaQuyen && !VI_TRI_KHONG_XOA.includes(id)) { const v = timVaiTro(id); if (v) bo.xoa(v); }
      if (loai === 'pb') { const p = dm.phongBan.find(x => x.id === id); if (p) xoaPB(p); }
      if (loai === 'cv') { const c = dm.chucVu.find(x => x.id === id); if (c) xoaCV(c); }
    } else if (e.key === 'Insert' && loai === 'pb' && suaQuyen) { e.preventDefault(); themNhanhCV(id); }
  };

  /* ── Tìm kiếm & cây ── */
  const k = boDau(tim);
  const khopCV = (c: ChucVuDM) => !k || boDau(`${c.ten} ${timVaiTro(c.viTri)?.tenViet || ''}`).includes(k);
  const khopPB = (p: PhongBanDM): boolean => !k || boDau(p.ten).includes(k) || cvCua(p.id).some(khopCV) || pbCon(dm, p.id).some(khopPB);
  const doiMo = (key: string) => setDong(p => { const n = new Set(p); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const keoProps = (loai: 'pb' | 'cv' | 'vt', id: string) => ((loai === 'vt' ? suaQuyen : suaCauTruc) && !suaO ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.stopPropagation(); setKeo({ loai, id }); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', `${loai}:${id}`); },
    onDragEnd: () => { setKeo(null); setTha(null); },
  } : {});
  const thaProps = (key: string, pbId: string) => (suaCauTruc || suaQuyen ? {
    onDragOver: (e: React.DragEvent) => {
      if (!keo || (keo.loai === 'pb' && (keo.id === pbId || pbId === CHUNG))) return;
      if (keo.loai === 'vt' && pbId === 'goc') return; // vị trí chưa xếp chỉ thả vào bộ phận
      e.preventDefault(); e.stopPropagation(); setTha(key);
    },
    onDragLeave: () => setTha(t => (t === key ? null : t)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); e.stopPropagation();
      const raw = keo ? `${keo.loai}:${keo.id}` : e.dataTransfer.getData('text/plain');
      setKeo(null); setTha(null);
      const [loai, id] = raw.split(':');
      if (loai === 'vt') { themCVTuViTri(id, pbId); return; }
      if (loai === 'cv') chuyenCV(id, pbId);
      else if (loai === 'pb') chuyenPB(id, pbId === 'goc' ? '' : pbId);
    },
  } : {});

  const nutNho = 'opacity-0 group-hover:opacity-100 group-data-[chon=true]:opacity-100 [@media(hover:none)]:opacity-100 p-1 rounded-lg text-slate-400 hover:bg-white cursor-pointer';
  const dongCV = (c: ChucVuDM, muc: number) => {
    if (!khopCV(c)) return null;
    const v = timVaiTro(c.viTri);
    const n = nvCuaCV(c).length;
    const key = `cv:${c.id}`;
    const dangChon = chon === key;
    return (
      <div key={key} {...keoProps('cv', c.id)} onClick={() => setChon(key)} data-cv={c.ten} data-chon={dangChon} style={{ paddingLeft: 8 + muc * 18 }}
        className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg cursor-pointer select-none ${dangChon ? 'bg-indigo-100' : 'hover:bg-slate-100'} ${keo?.id === c.id ? 'opacity-40' : ''}`}>
        <span className="w-[18px]" />
        <Briefcase size={14} className={v ? 'text-slate-400 shrink-0' : 'text-rose-500 shrink-0'} />
        {suaO?.key === key ? oNhap('Tên chức vụ') : (
          <>
            <span onDoubleClick={e => { e.stopPropagation(); doiTenNhanh(key); }} title={suaQuyen ? 'Bấm đúp hoặc F2 để đổi tên' : undefined}
              className={`text-[13px] truncate ${dangChon ? 'font-black text-indigo-800' : 'font-semibold text-slate-700'}`}>{c.ten}</span>
            {!v && <span className="text-[10px] font-bold text-rose-600">chưa có quyền</span>}
            {v && dungChung(v.ma) && <span className="text-[10px] font-bold text-amber-600 shrink-0" title={`Dùng chung vị trí với: ${cvTheoViTri(v.ma).filter(x => x.id !== c.id).map(x => x.ten).join(', ')}`}>dùng chung</span>}
            <span className="ml-auto flex items-center gap-0.5 shrink-0">
              {suaQuyen && v && <button title="Sửa phân quyền" onClick={e => { e.stopPropagation(); setChon(key); bo.moSua(v); }} className={`${nutNho} hover:text-indigo-700`}><ShieldCheck size={12} /></button>}
              {suaQuyen && (
                <>
                  <button title="Đổi tên (F2)" onClick={e => { e.stopPropagation(); doiTenNhanh(key); }} className={`${nutNho} hover:text-indigo-700`}><Pencil size={12} /></button>
                  <button title="Xoá chức vụ (Delete)" onClick={e => { e.stopPropagation(); xoaCV(c); }} className={`${nutNho} hover:text-rose-600`}><Trash2 size={12} /></button>
                </>
              )}
              {n > 0 && <span className="text-[10px] font-black text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded-lg">{n}</span>}
            </span>
          </>
        )}
      </div>
    );
  };
  const nutPB = (p: PhongBanDM, muc: number, da: string[]): React.ReactNode => {
    if (da.includes(p.id) || !khopPB(p)) return null;
    const key = `pb:${p.id}`;
    const con = pbCon(dm, p.id); const cv = cvCua(p.id);
    const mo = !!k || !dong.has(key);
    const dangChon = chon === key;
    const n = soNVPB(p.id);
    return (
      <div key={key}>
        <div {...keoProps('pb', p.id)} {...thaProps(key, p.id)} onClick={() => setChon(key)} data-pb={p.ten} data-chon={dangChon} style={{ paddingLeft: 8 + muc * 18 }}
          className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg cursor-pointer select-none ${
            tha === key ? 'bg-emerald-100 ring-2 ring-emerald-600' : dangChon ? 'bg-indigo-100' : 'hover:bg-slate-100'} ${keo?.id === p.id ? 'opacity-40' : ''}`}>
          {con.length + cv.length ? (
            <button onClick={e => { e.stopPropagation(); doiMo(key); }} className="p-0.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer">
              {mo ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : <span className="w-[18px]" />}
          {mo && con.length + cv.length ? <FolderOpen size={15} className="text-amber-500 shrink-0" /> : <Folder size={15} className="text-amber-500 shrink-0" />}
          <span className="text-[10px] font-black text-slate-400 shrink-0">{p.ma || stt.get(p.id)}</span>
          {suaO?.key === key ? oNhap('Tên bộ phận') : (
            <>
              <span onDoubleClick={e => { e.stopPropagation(); doiTenNhanh(key); }} title={suaCauTruc ? 'Bấm đúp hoặc F2 để đổi tên' : undefined}
                className={`text-[13px] truncate ${dangChon ? 'font-black text-indigo-800' : muc === 0 ? 'font-black text-slate-800 uppercase' : 'font-bold text-slate-700'}`}>{p.ten}</span>
              <span className="ml-auto flex items-center gap-0.5 shrink-0">
                {suaCauTruc && (
                  <>
                    {suaQuyen && <button title="Thêm chức vụ (Insert)" onClick={e => { e.stopPropagation(); themNhanhCV(p.id); }} className={`${nutNho} hover:text-emerald-700`}><Plus size={13} /></button>}
                    <button title="Thêm bộ phận con" onClick={e => { e.stopPropagation(); themNhanhPB(p.id); }} className={`${nutNho} hover:text-amber-600`}><FolderPlus size={13} /></button>
                    <button title="Đổi tên (F2)" onClick={e => { e.stopPropagation(); doiTenNhanh(key); }} className={`${nutNho} hover:text-indigo-700`}><Pencil size={12} /></button>
                    <button title="Xoá bộ phận (Delete)" onClick={e => { e.stopPropagation(); xoaPB(p); }} className={`${nutNho} hover:text-rose-600`}><Trash2 size={12} /></button>
                  </>
                )}
                {n > 0 && <span className="text-[10px] font-black text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded-lg">{n}</span>}
              </span>
            </>
          )}
        </div>
        {mo && cv.map(c => dongCV(c, muc + 1))}
        {dongNhap(`moicv:${p.id}`, muc + 1, 'cv')}
        {mo && con.map(x => nutPB(x, muc + 1, [...da, p.id]))}
        {dongNhap(`moipb:${p.id}`, muc + 1, 'pb')}
      </div>
    );
  };

  /** Vị trí hệ thống chưa nằm trong cơ cấu nhưng còn người dùng — cần đưa vào bộ phận (kéo thả) hoặc đổi vị trí cho họ */
  const viTriChuaXep = VAI_TRO.filter(v => v.ma !== 'admin' && !dm.chucVu.some(c => c.viTri === v.ma)
    && (bo.soNguoi(v.ma) > 0 || nhanVien.some(n => n.viTri === v.ma && n.trangThai !== 'nghi_viec')));
  /** Gỡ hẳn các vị trí "chưa xếp vào cơ cấu" khỏi người đang giữ (hồ sơ + tài khoản) */
  const goViTriChuaXep = () => {
    const ds = viTriChuaXep;
    if (!ds.length) return;
    const maDS = ds.map(v => v.ma);
    const hsGo = nhanVien.filter(n => maDS.includes(n.viTri || ''));
    const tkGo = dsNguoi.filter(u => (Array.isArray(u.roles) ? u.roles : u.role ? [u.role] : []).some(r => maDS.includes(r)));
    showConfirm({
      title: 'Gỡ phân quyền chưa xếp vào cơ cấu',
      message: `Gỡ ${ds.length} phân quyền chưa xếp vào cơ cấu (${ds.map(v => v.tenViet).join(', ')}) khỏi ${hsGo.length} hồ sơ và ${tkGo.length} tài khoản?`
        + ' Hồ sơ vẫn giữ tên phòng ban / chức vụ, chỉ bỏ vị trí phân quyền — sau đó cấp lại bằng chức vụ trong cơ cấu.',
      onConfirm: async () => {
        setDang(true);
        try {
          let soHS = 0; let soTK = 0;
          for (let i = 0; i < hsGo.length; i += 400) {
            const b = writeBatch(db);
            hsGo.slice(i, i + 400).forEach(n => b.update(doc(db, 'hrEmployees', n.id), { viTri: '' }));
            await b.commit(); soHS += hsGo.slice(i, i + 400).length;
          }
          // Tài khoản: chỉ bỏ mã vị trí này, giữ nguyên vai trò cũ còn lại để không mất quyền truy cập
          for (const u of tkGo) {
            const r = Array.isArray(u.roles) ? u.roles : (u.role ? [u.role] : []);
            const conLai = r.filter(x => !maDS.includes(x));
            if (conLai.length === r.length) continue;
            const role = conLai.includes(u.role || '') ? (u.role as string)
              : (['member', 'mod_qc', 'mod_x2', 'mod_x1', 'admin'].find(x => conLai.includes(x)) || 'member');
            await updateDoc(doc(db, 'users', u.uid), { roles: conLai, role }); soTK++;
          }
          ghiNhatKy('Gỡ phân quyền chưa xếp vào cơ cấu', `${maDS.join(', ')} · ${soHS} hồ sơ · ${soTK} tài khoản`);
          showSuccess(`Đã gỡ ${ds.length} phân quyền chưa xếp vào cơ cấu${soHS ? ` · ${soHS} hồ sơ` : ''}${soTK ? ` · ${soTK} tài khoản` : ''}.`);
        } catch (e) { console.error(e); showError('Không gỡ được phân quyền. Kiểm tra quyền ghi hồ sơ / người dùng.'); }
        finally { setDang(false); }
      },
    });
  };
  const dongVT = (v: VaiTro) => {
    const key = `vt:${v.ma}`;
    const dangChon = chon === key;
    const n = bo.soNguoi(v.ma);
    return (
      <div key={key} {...keoProps('vt', v.ma)} onClick={() => setChon(key)} data-vt={v.ma} data-chon={dangChon} style={{ paddingLeft: 26 }}
        className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg cursor-pointer select-none ${dangChon ? 'bg-indigo-100' : 'hover:bg-slate-100'} ${keo?.id === v.ma ? 'opacity-40' : ''}`}>
        <span className="w-[18px]" />
        <Briefcase size={14} className="text-amber-500 shrink-0" />
        <span className={`text-[13px] truncate ${dangChon ? 'font-black text-indigo-800' : 'text-slate-600'}`}>{v.tenViet}</span>
        {n > 0 && <span className="ml-auto text-[10px] font-black text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded-lg" title="Tài khoản">{n}</span>}
      </div>
    );
  };

  /* ── Chi tiết ── */
  const [loaiChon, idChon] = chon.split(':');
  const pbChon = loaiChon === 'pb' ? dm.phongBan.find(p => p.id === idChon) : undefined;
  const cvChon = loaiChon === 'cv' ? dm.chucVu.find(c => c.id === idChon) : undefined;
  const vtChon = loaiChon === 'vt' ? timVaiTro(idChon) : undefined;

  const KhungQuyen: React.FC<{ v: VaiTro; cv?: ChucVuDM }> = ({ v, cv }) => {
    const buoc = BUOC_DUYET.filter(b => (quyen.maTran.buoc[b.ma]?.vaiTro || b.macDinh).includes(v.ma));
    const dung = cvTheoViTri(v.ma);
    return (
      <div className="border border-slate-200 rounded-lg p-4 space-y-3" data-quyen={v.ma}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className={nhanCls}>Phân quyền</div>
            <div className="flex items-center gap-2 flex-wrap">
              <NhanViTri ma={v.ma} />
              <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">{NHAN_CAP[v.cap]}</span>
              {v.thuoc && <span className="text-[11px] text-slate-500">thuộc {timVaiTro(v.thuoc)?.tenViet}</span>}
            </div>
            {dung.length > 1 && (
              <p className="text-[11px] text-amber-700 mt-1.5">Đang dùng chung vị trí với: {dung.filter(x => x.id !== cv?.id).map(x => x.ten).join(', ')} — sửa quyền sẽ áp cho tất cả. Bấm "Tách thành vị trí riêng".</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {suaQuyen && (
              <button onClick={() => bo.moSua(v)} className={`${btnCls} border-indigo-300 text-indigo-700 hover:bg-indigo-100`}><ShieldCheck size={13} /> Sửa phân quyền</button>
            )}
            {suaQuyen && cv && dung.length > 1 && !VI_TRI_KHONG_XOA.includes(v.ma) && (
              <button onClick={() => tachQuyen(cv)} className={`${btnCls} border-amber-300 text-amber-700 hover:bg-amber-100`}><Copy size={13} /> Tách thành vị trí riêng</button>
            )}
            {rolesThat.includes('admin') && v.ma !== 'admin' && (
              <button onClick={() => { batXemThu([v.ma]); showSuccess(`Đang xem giao diện với quyền ${v.ten}.`); }} className={`${btnCls} hover:border-indigo-300 hover:text-indigo-700`}><Eye size={13} /> Xem thử</button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          <div>
            <div className={nhanCls}>Màn hình được vào</div>
            {v.tabs === '*' ? <div className="text-xs text-slate-700">Toàn bộ</div> : (
              <div className="flex flex-wrap gap-1">
                {[...v.tabs, ...(v.quanLy ? ['users'] : []), 'my-tasks'].map(t => <span key={t} className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">{TEN_TAB[t] || t}</span>)}
              </div>
            )}
          </div>
          <div>
            <div className={nhanCls}>Bước được phê duyệt</div>
            {v.ma === 'admin' ? <div className="text-xs text-slate-700">{quyen.maTran.adminDuocDuyet ? 'Mọi bước (đang bật duyệt thay)' : 'Không'}</div>
              : buoc.length ? <div className="flex flex-wrap gap-1">{buoc.map(b => <span key={b.ma} className="text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">{b.ten}</span>)}</div>
                  : <div className="text-xs text-slate-400">Không có</div>}
          </div>
          <div>
            <div className={nhanCls}>Thêm/bớt nhân viên</div>
            <div className="flex flex-wrap gap-1">
              {!v.quanLy ? <span className="text-xs text-slate-400">Không</span> : v.quanLy === '*' ? <span className="text-xs text-slate-700">Mọi vị trí</span> : v.quanLy.map(m => <NhanViTri key={m} ma={m} />)}
              {v.giaoQuyen && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 uppercase tracking-wide">Chia sẻ quyền</span>}
            </div>
          </div>
          <div>
            <div className={nhanCls}>Mô tả</div>
            <div className="text-xs text-slate-600">{v.moTa || '—'}</div>
          </div>
        </div>
        {suaQuyen && cv && !VI_TRI_KHONG_XOA.includes(v.ma) && (
          <label className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
            <Copy size={13} /> Sao chép phân quyền từ chức vụ
            <select value="" onChange={e => e.target.value && saoChepQuyen(cv, e.target.value)}
              className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600">
              <option value="">— Chọn chức vụ —</option>
              {dm.chucVu.filter(x => x.id !== cv.id && x.viTri !== v.ma && timVaiTro(x.viTri) && !VI_TRI_KHOA.includes(x.viTri)).map(x => <option key={x.id} value={x.id}>{x.ten}{tenPBCua(x) ? ` · ${tenPBCua(x)}` : ''}</option>)}
            </select>
          </label>
        )}
        {!suaQuyen && <p className="text-[11px] text-slate-400">Chỉ Admin / CEO sửa được phân quyền.</p>}
      </div>
    );
  };

  const duongDan = (pbId: string) => (
    <div className="text-[11px] text-slate-500 flex items-center gap-1 flex-wrap">
      <button onClick={() => setChon('')} className="font-bold hover:text-indigo-700 cursor-pointer">Cơ cấu tổ chức</button>
      {duongDanPB(dm, pbId).map(p => (
        <React.Fragment key={p.id}><ChevronRight size={12} />
          <button onClick={() => setChon(`pb:${p.id}`)} className="font-bold hover:text-indigo-700 cursor-pointer">{p.ten}</button>
        </React.Fragment>
      ))}
    </div>
  );
  const dsNguoiGiu = (ds: typeof nhanVien) => (
    ds.length ? (
      <div className="flex flex-wrap gap-1.5">
        {ds.slice(0, 40).map(n => <span key={n.id} className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-1 rounded-lg">{n.maNV} · {n.hoTen}</span>)}
        {ds.length > 40 && <span className="text-[11px] text-slate-400">+{ds.length - 40}</span>}
      </div>
    ) : <span className="text-xs text-slate-400">Chưa có nhân viên</span>
  );

  const chiTiet = () => {
    if (cvChon) {
      const c = cvChon; const v = timVaiTro(c.viTri);
      const ds = nvCuaCV(c);
      return (
        <div className="space-y-4" data-chi-tiet={`cv:${c.ten}`}>
          {duongDan(c.phongBanId)}
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><Briefcase size={18} className="text-slate-400" /><span className="text-lg font-black text-slate-800">{c.ten}</span></div>
              <p className="text-sm text-slate-600 mt-1">{c.moTa || <span className="text-slate-400">Chưa có mô tả công việc</span>}</p>
            </div>
            <div className="text-right shrink-0"><div className="text-2xl font-black text-slate-800">{ds.length}</div><div className="text-[10px] text-slate-500 uppercase tracking-widest">nhân viên</div></div>
          </div>
          {suaCauTruc && (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setFormCV({ id: c.id, ten: c.ten, moTa: c.moTa || '', phongBanId: c.phongBanId && coPB.has(c.phongBanId) ? c.phongBanId : CHUNG, viTri: c.viTri, mau: '' })} className={`${btnCls} hover:border-indigo-300 hover:text-indigo-700`}><Pencil size={13} /> Sửa chức vụ</button>
              <button onClick={() => doiThuTuCV(c, -1)} className={btnCls} title="Lên"><ArrowUp size={13} /></button>
              <button onClick={() => doiThuTuCV(c, 1)} className={btnCls} title="Xuống"><ArrowDown size={13} /></button>
              {suaQuyen && !VI_TRI_KHONG_XOA.includes(c.viTri) && <button onClick={() => xoaCV(c)} className={`${btnCls} border-rose-200 text-rose-600 hover:bg-rose-100`} data-xoa-cv={c.ten}><Trash2 size={13} /> Xoá chức vụ</button>}
              <label className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">Thuộc bộ phận
                <select value={c.phongBanId && coPB.has(c.phongBanId) ? c.phongBanId : CHUNG} onChange={e => chuyenCV(c.id, e.target.value)}
                  className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600">
                  <option value={CHUNG}>Chức vụ dùng chung</option>
                  {pbTheoCay(dm).map(p => <option key={p.id} value={p.id}>{'— '.repeat(p.sau)}{p.ten}</option>)}
                </select>
              </label>
            </div>
          )}
          {v ? <KhungQuyen v={v} cv={c} /> : (
            <div className="border border-rose-200 bg-rose-100 rounded-lg p-4 text-sm text-rose-700 flex items-center justify-between gap-3 flex-wrap">
              <span>Chức vụ chưa có phân quyền (vị trí "{c.viTri || 'trống'}" không còn).</span>
              {suaQuyen && <button onClick={() => taoQuyenChoCV(c)} className={`${btnCls} bg-white`}><ShieldCheck size={13} /> Tạo phân quyền</button>}
            </div>
          )}
          <div className="border border-slate-100 rounded-lg p-3">
            <div className={nhanCls}>Nhân viên giữ chức vụ ({ds.length})</div>
            {dsNguoiGiu(ds)}
          </div>
        </div>
      );
    }
    if (pbChon) {
      const p = pbChon;
      const con = pbCon(dm, p.id); const cv = cvCua(p.id);
      const ds = nvTheoPB.get(p.ten) || [];
      const coTheLaCha = pbTheoCay(dm).filter(x => x.id !== p.id && !conChau(p.id).includes(x.id));
      return (
        <div className="space-y-4" data-chi-tiet={`pb:${p.ten}`}>
          {duongDan(p.chaId || '')}
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><FolderOpen size={18} className="text-amber-500" />
                <span className="text-xs font-black text-slate-400">{p.ma || stt.get(p.id)}</span>
                <span className="text-lg font-black text-slate-800">{p.ten}</span></div>
              <p className="text-sm text-slate-600 mt-1">{p.moTa || <span className="text-slate-400">Chưa có mô tả</span>}</p>
            </div>
            <div className="text-right shrink-0"><div className="text-2xl font-black text-slate-800">{soNVPB(p.id)}</div><div className="text-[10px] text-slate-500 uppercase tracking-widest">nhân viên</div></div>
          </div>
          {suaCauTruc && (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => setFormPB({ id: p.id, ten: p.ten, ma: p.ma || '', moTa: p.moTa || '', chaId: p.chaId && coPB.has(p.chaId) ? p.chaId : '' })} className={`${btnCls} hover:border-indigo-300 hover:text-indigo-700`}><Pencil size={13} /> Sửa</button>
              <button onClick={() => themNhanhPB(p.id)} className={`${btnCls} hover:border-amber-300 hover:text-amber-700`}><FolderPlus size={13} /> Thêm bộ phận con</button>
              <button onClick={() => themNhanhCV(p.id)} className={`${btnCls} hover:border-emerald-300 hover:text-emerald-700`}><Plus size={13} /> Thêm chức vụ</button>
              <button onClick={() => doiThuTuPB(p, -1)} className={btnCls} title="Lên"><ArrowUp size={13} /></button>
              <button onClick={() => doiThuTuPB(p, 1)} className={btnCls} title="Xuống"><ArrowDown size={13} /></button>
              <button onClick={() => xoaPB(p)} className={`${btnCls} hover:border-rose-300 hover:text-rose-600`}><Trash2 size={13} /> Xoá</button>
              <label className="ml-auto flex items-center gap-2 text-[11px] text-slate-500">Thuộc
                <select value={p.chaId && coPB.has(p.chaId) ? p.chaId : ''} onChange={e => chuyenPB(p.id, e.target.value)}
                  className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600">
                  <option value="">— Cấp gốc —</option>
                  {coTheLaCha.map(x => <option key={x.id} value={x.id}>{'— '.repeat(x.sau)}{x.ten}</option>)}
                </select>
              </label>
            </div>
          )}
          <div className="border border-slate-100 rounded-lg overflow-hidden">
            <table className="w-full text-sm bang-excel">
              <thead><tr className="bg-slate-100 text-[11px] font-black text-slate-500 text-left">
                <th className="px-3 py-2">Chức vụ</th><th className="px-3 py-2">Vị trí hệ thống (quyền)</th><th className="px-3 py-2 text-right w-24">Nhân viên</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {cv.map(c => (
                  <tr key={c.id} onClick={() => setChon(`cv:${c.id}`)} className="cursor-pointer hover:bg-slate-100">
                    <td className="px-3 py-2 font-bold text-slate-800">{c.ten}</td>
                    <td className="px-3 py-2">{timVaiTro(c.viTri) ? <NhanViTri ma={c.viTri} /> : <span className="text-rose-600 text-xs">chưa có quyền</span>} <span className="text-xs text-slate-500">{timVaiTro(c.viTri)?.tenViet}</span></td>
                    <td className="px-3 py-2 text-right font-black">{nvCuaCV(c).length}</td>
                  </tr>
                ))}
                {con.map(x => (
                  <tr key={x.id} onClick={() => setChon(`pb:${x.id}`)} className="cursor-pointer hover:bg-slate-100">
                    <td className="px-3 py-2 font-bold text-slate-700" colSpan={2}><span className="inline-flex items-center gap-1.5"><Folder size={14} className="text-amber-500" />{stt.get(x.id)} {x.ten}</span></td>
                    <td className="px-3 py-2 text-right font-black">{soNVPB(x.id)}</td>
                  </tr>
                ))}
                {!cv.length && !con.length && <tr><td colSpan={3} className="px-3 py-6 text-center text-xs text-slate-400">Chưa có chức vụ. Bấm "Thêm chức vụ".</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="border border-slate-100 rounded-lg p-3">
            <div className={nhanCls}>Nhân viên thuộc trực tiếp ({ds.length})</div>
            {dsNguoiGiu(ds)}
          </div>
        </div>
      );
    }
    if (vtChon) {
      const v = vtChon;
      return (
        <div className="space-y-4" data-chi-tiet={`vt:${v.ma}`}>
          <div className="text-[11px] text-amber-700 font-bold">Chức vụ chưa có trong cơ cấu — còn người đang giữ. Kéo vào một bộ phận (hoặc chọn bên dưới) để xếp vào cơ cấu.</div>
          <div className="flex items-center gap-2"><Briefcase size={18} className="text-amber-500" /><span className="text-lg font-black text-slate-800">{v.tenViet}</span></div>
          <KhungQuyen v={v} />
          {suaQuyen && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                <Plus size={13} /> Đưa vào bộ phận
                <select value="" onChange={e => e.target.value && themCVTuViTri(v.ma, e.target.value)}
                  className="px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600">
                  <option value="">— Chọn bộ phận —</option>
                  {pbTheoCay(dm).map(p => <option key={p.id} value={p.id}>{'— '.repeat(p.sau)}{p.ten}</option>)}
                </select>
              </label>
              {!VI_TRI_KHONG_XOA.includes(v.ma) && <button onClick={() => bo.xoa(v)} className={`${btnCls} border-rose-200 text-rose-600 hover:bg-rose-100`}><Trash2 size={13} /> Xoá</button>}
            </div>
          )}
        </div>
      );
    }
    // Tổng quan
    const goc = pbCon(dm, '');
    return (
      <div className="space-y-4" data-chi-tiet="tong">
        <div className="flex items-center gap-2"><FolderTree size={18} className="text-indigo-600" /><span className="text-lg font-black text-slate-800">Cơ cấu tổ chức</span></div>
        <div className="grid grid-cols-3 gap-3">
          {[['Bộ phận', dm.phongBan.length], ['Chức vụ', dm.chucVu.length], ['Nhân viên', nhanVien.filter(n => n.trangThai !== 'nghi_viec').length]].map(([t, n]) => (
            <div key={t as string} className="border border-slate-100 rounded-lg p-3"><div className={nhanCls}>{t}</div><div className="text-xl font-black text-slate-800">{n}</div></div>
          ))}
        </div>
        <div className="border border-slate-100 rounded-lg overflow-hidden">
          <table className="w-full text-sm bang-excel">
            <thead><tr className="bg-slate-100 text-[11px] font-black text-slate-500 text-left">
              <th className="px-3 py-2 w-16">STT</th><th className="px-3 py-2">Bộ phận</th><th className="px-3 py-2">Chức vụ</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {pbTheoCay(dm).map(p => (
                <tr key={p.id} className="align-top">
                  <td className="px-3 py-2 text-xs font-black text-slate-500">{p.ma || stt.get(p.id)}</td>
                  <td className="px-3 py-2"><button onClick={() => setChon(`pb:${p.id}`)} className={`text-left hover:text-indigo-700 cursor-pointer ${p.sau === 0 ? 'font-black uppercase text-slate-800' : 'font-bold text-slate-700'}`} style={{ paddingLeft: p.sau * 12 }}>{p.ten}</button></td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {cvCua(p.id).map(c => <button key={c.id} onClick={() => setChon(`cv:${c.id}`)} className="text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-indigo-100 px-2 py-0.5 rounded-lg cursor-pointer">{c.ten}</button>)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!goc.length && <p className="text-xs text-slate-400">Chưa có bộ phận nào.</p>}
      </div>
    );
  };

  const dsChung = cvCua(CHUNG);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 space-y-1">
          <p>Cây <b>Bộ phận → Chức vụ</b>. Mỗi <b>chức vụ là một vị trí hệ thống</b>: có phân quyền riêng (màn hình được vào, bước phê duyệt, nhân viên được quản lý). Thêm chức vụ là tạo vị trí, xoá chức vụ là xoá vị trí.</p>
          <p>{suaCauTruc ? 'Sửa ngay trên cây: bấm đúp tên (hoặc F2) để đổi tên, nút + để thêm chức vụ / bộ phận con, Delete để xoá; kéo thả để chuyển. ' : ''}{suaQuyen ? 'Bấm vào chức vụ → "Sửa phân quyền".' : 'Chỉ Admin / CEO thêm, xoá, đổi tên chức vụ và sửa phân quyền.'}</p>
          {suaQuyen && canTach.length > 0 && (
            <p className="text-amber-700 font-bold flex items-center gap-2 flex-wrap">
              {canTach.length} chức vụ đang dùng chung vị trí hệ thống với chức vụ khác.
              <button onClick={() => showConfirm({ title: 'Tách thành vị trí riêng', message: `Tạo vị trí riêng (sao chép quyền hiện tại) cho ${canTach.length} chức vụ: ${canTach.map(c => c.ten).join(', ')}?`, onConfirm: () => tachRieng(canTach) })}
                className="px-2 py-1 rounded-lg border border-amber-300 bg-white text-[11px] font-black uppercase tracking-widest hover:bg-amber-100 cursor-pointer" data-tach-tat-ca>Tách thành vị trí riêng</button>
            </p>
          )}
          {!dm.daLuu && dm.chucVu.length > 0 && <p className="text-indigo-700 font-bold">Đang dùng cơ cấu mặc định của app — sửa bất kỳ mục nào sẽ lưu thành cơ cấu của công ty.</p>}
          {!dm.phongBan.length && !dm.chucVu.length && <p className="text-amber-700 font-bold">Chưa có cơ cấu — bấm "Thêm bộ phận" để tạo bộ phận đầu tiên, rồi thêm chức vụ vào từng bộ phận.</p>}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
            {(dm.phongBan.length > 0 || dm.chucVu.length > 0) && (
              <button onClick={xuatExcel} data-xuat-excel
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:border-emerald-300 hover:text-emerald-700 cursor-pointer">
                <Download size={14} /> Xuất Excel
              </button>
            )}
            {suaQuyen && dm.daLuu && (
              <button onClick={khoiPhucMacDinh} data-khoi-phuc-md
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:border-indigo-300 cursor-pointer">
                <RotateCcw size={14} /> Khôi phục cơ cấu mặc định
              </button>
            )}
            {suaQuyen && (dm.phongBan.length > 0 || dm.chucVu.length > 0 || bo.ch.them.length > 0) && (
              <button onClick={xoaToanBo} data-xoa-toan-bo
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-rose-200 text-[11px] font-black uppercase tracking-widest text-rose-600 hover:bg-rose-100 cursor-pointer">
                <Trash2 size={14} /> Xoá toàn bộ cơ cấu
              </button>
            )}
            {suaCauTruc && <button onClick={() => themNhanhPB(pbChon?.id || 'goc')}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:border-amber-300 cursor-pointer">
              <FolderPlus size={14} /> Thêm bộ phận
            </button>}
            {suaQuyen && <button onClick={() => moThemCV(pbChon?.id || (cvChon?.phongBanId && coPB.has(cvChon.phongBanId) ? cvChon.phongBanId : CHUNG))} data-them-cv-form
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
              <Plus size={14} /> Thêm chức vụ
            </button>}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-4 items-start">
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm lg:sticky lg:top-4">
          <div className="p-3 border-b border-slate-100 space-y-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm bộ phận, chức vụ…"
                className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600" />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-black text-slate-500 uppercase tracking-widest">{dm.phongBan.length} bộ phận · {dm.chucVu.length} chức vụ</span>
              <span className="flex gap-2">
                <button onClick={() => setDong(new Set())} className="font-bold text-slate-500 hover:text-indigo-700 cursor-pointer">Mở hết</button>
                <button onClick={() => setDong(new Set([...dm.phongBan.map(p => `pb:${p.id}`), 'chung', 'vt', 'daxoa']))} className="font-bold text-slate-500 hover:text-indigo-700 cursor-pointer">Thu gọn</button>
              </span>
            </div>
          </div>
          <div className="p-2 max-h-[72vh] overflow-y-auto outline-none" tabIndex={0} onKeyDown={phimCay} data-cay>
            <div {...thaProps('goc', 'goc')} onClick={() => setChon('')}
              className={`group flex items-center gap-1.5 px-2 py-2 rounded-lg cursor-pointer select-none ${tha === 'goc' ? 'bg-emerald-100 ring-2 ring-emerald-600' : chon === '' ? 'bg-indigo-100' : 'hover:bg-slate-100'}`}>
              <FolderTree size={15} className="text-indigo-600" />
              <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Cơ cấu tổ chức</span>
              <span className="ml-auto flex items-center gap-1">
                {suaCauTruc && (
                  <button title="Thêm khối / bộ phận cấp gốc" onClick={e => { e.stopPropagation(); themNhanhPB('goc'); }} className={`${nutNho} hover:text-amber-600`}><FolderPlus size={13} /></button>
                )}
                <span className="text-[10px] font-black text-slate-400 flex items-center gap-1"><Users size={11} />{nhanVien.filter(n => n.trangThai !== 'nghi_viec').length}</span>
              </span>
            </div>
            {pbCon(dm, '').map(p => nutPB(p, 0, []))}
            {dongNhap('moipb:goc', 0, 'pb')}
            {(dsChung.length > 0 || suaO?.key === `moicv:${CHUNG}`) && (!k || dsChung.some(khopCV) || !!suaO) && (
              <div className="mt-1">
                <div {...thaProps('chung', CHUNG)} onClick={() => doiMo('chung')}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer select-none ${tha === 'chung' ? 'bg-emerald-100 ring-2 ring-emerald-600' : 'hover:bg-slate-100'}`}>
                  {dong.has('chung') && !k ? <ChevronRight size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                  <Folder size={15} className="text-slate-400" />
                  <span className="text-[13px] font-bold text-slate-600">Chức vụ dùng chung</span>
                  <span className="ml-auto text-[10px] font-black text-slate-400">{dsChung.length}</span>
                </div>
                {(!dong.has('chung') || k) && dsChung.map(c => dongCV(c, 1))}
                {dongNhap(`moicv:${CHUNG}`, 1, 'cv')}
              </div>
            )}
            {/* Chức vụ (vị trí) chưa xếp vào cơ cấu nhưng còn người giữ */}
            {viTriChuaXep.length > 0 && !k && (
              <div className="mt-2 pt-2 border-t border-slate-100" data-chua-xep>
                <div onClick={() => doiMo('vt')} className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer select-none hover:bg-slate-100">
                  {dong.has('vt') ? <ChevronRight size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                  <Folder size={15} className="text-amber-500" />
                  <span className="text-[13px] font-bold text-amber-700">Chưa xếp vào cơ cấu</span>
                  <span className="ml-auto flex items-center gap-1">
                    <span className="text-[10px] font-black text-slate-400">{viTriChuaXep.length}</span>
                    {suaQuyen && (
                      <button onClick={e => { e.stopPropagation(); goViTriChuaXep(); }}
                        title="Gỡ các phân quyền này khỏi người đang giữ (hồ sơ + tài khoản)"
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer">
                        <Trash2 size={12} />
                      </button>
                    )}
                  </span>
                </div>
                {!dong.has('vt') && viTriChuaXep.map(dongVT)}
              </div>
            )}
            {suaQuyen && bo.daXoa.length > 0 && !k && (
              <div className="mt-2 pt-2 border-t border-slate-100">
                <div onClick={() => doiMo('daxoa')} className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer select-none hover:bg-slate-100">
                  {dong.has('daxoa') ? <ChevronRight size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
                  <Trash2 size={14} className="text-slate-400" />
                  <span className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Chức vụ có sẵn đã xoá</span>
                  <span className="ml-auto text-[10px] font-black text-slate-400">{bo.daXoa.length}</span>
                </div>
                {!dong.has('daxoa') && bo.daXoa.map(x => (
                  <div key={x.ma} className="flex items-center gap-1.5 pr-2 py-1.5 rounded-lg" style={{ paddingLeft: 26 }}>
                    <span className="text-[13px] text-slate-400 line-through truncate">{bo.ch.sua[x.ma]?.tenViet || x.tenViet}</span>
                    <button onClick={() => khoiPhucCV(x.ma)} title="Khôi phục chức vụ cùng phân quyền (về Chức vụ dùng chung, kéo sang bộ phận cần đặt)"
                      className="ml-auto flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest text-indigo-700 hover:bg-indigo-100 cursor-pointer">
                      <RotateCcw size={12} /> Khôi phục
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-5 min-h-[300px]">
          {dang && <div className="flex items-center gap-2 text-xs text-slate-500 mb-3"><Loader2 size={14} className="animate-spin" /> Đang lưu…</div>}
          {chiTiet()}
        </div>
      </div>

      {/* Form bộ phận */}
      {formPB && (
        <Modal tieuDe={formPB.id ? 'Sửa bộ phận' : 'Thêm bộ phận'} onDong={() => setFormPB(null)} onLuu={luuPB} dang={dang}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2"><label className={nhanCls}>Tên bộ phận *</label>
              <input autoFocus value={formPB.ten} onChange={e => setFormPB({ ...formPB, ten: e.target.value })} placeholder="VD Phòng Thiết kế" className={inputCls} /></div>
            <div><label className={nhanCls}>STT / mã riêng</label>
              <input value={formPB.ma} onChange={e => setFormPB({ ...formPB, ma: e.target.value })} placeholder="Trống: tự đánh số" className={inputCls} /></div>
            <div className="md:col-span-3"><label className={nhanCls}>Thuộc</label>
              <select value={formPB.chaId} onChange={e => setFormPB({ ...formPB, chaId: e.target.value })} className={inputCls}>
                <option value="">— Cấp gốc —</option>
                {pbTheoCay(dm).filter(x => !formPB.id || (x.id !== formPB.id && !conChau(formPB.id).includes(x.id))).map(x => <option key={x.id} value={x.id}>{'— '.repeat(x.sau)}{x.ten}</option>)}
              </select></div>
            <div className="md:col-span-3"><label className={nhanCls}>Mô tả chức năng</label>
              <textarea value={formPB.moTa} onChange={e => setFormPB({ ...formPB, moTa: e.target.value })} rows={2} className={inputCls} /></div>
          </div>
        </Modal>
      )}

      {/* Form chức vụ */}
      {formCV && (
        <Modal tieuDe={formCV.id ? 'Sửa chức vụ' : 'Thêm chức vụ'} onDong={() => setFormCV(null)} onLuu={luuCV} dang={dang}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div><label className={nhanCls}>Tên chức vụ *</label>
              <input autoFocus value={formCV.ten} onChange={e => setFormCV({ ...formCV, ten: e.target.value })} placeholder="VD Tổ trưởng PU" className={inputCls} /></div>
            <div><label className={nhanCls}>Thuộc bộ phận</label>
              <select value={formCV.phongBanId} onChange={e => setFormCV({ ...formCV, phongBanId: e.target.value })} className={inputCls}>
                <option value={CHUNG}>Chức vụ dùng chung</option>
                {pbTheoCay(dm).map(p => <option key={p.id} value={p.id}>{'— '.repeat(p.sau)}{p.ten}</option>)}
              </select></div>
            <div className="md:col-span-2"><label className={nhanCls}>Mô tả công việc</label>
              <textarea value={formCV.moTa} onChange={e => setFormCV({ ...formCV, moTa: e.target.value })} rows={2} className={inputCls} /></div>
            {!formCV.id && !formCV.viTri && (
              <div className="md:col-span-2">
                <label className={nhanCls}>Phân quyền ban đầu</label>
                <select value={formCV.mau} onChange={e => setFormCV({ ...formCV, mau: e.target.value })} className={inputCls}>
                  <option value="">— Để trống (tự đoán cấp theo tên) —</option>
                  {viTriCoSanTrong.length > 0 && (
                    <optgroup label="Dùng vị trí có sẵn của phần mềm (giữ quy trình duyệt mặc định)">
                      {viTriCoSanTrong.map(v => <option key={v.ma} value={`vt:${v.ma}`}>{v.tenViet}</option>)}
                    </optgroup>
                  )}
                  {dm.chucVu.some(x => timVaiTro(x.viTri) && !VI_TRI_KHOA.includes(x.viTri)) && (
                    <optgroup label="Sao chép quyền của chức vụ">
                      {dm.chucVu.filter(x => timVaiTro(x.viTri) && !VI_TRI_KHOA.includes(x.viTri)).map(x => <option key={x.id} value={`cv:${x.id}`}>{x.ten}{tenPBCua(x) ? ` · ${tenPBCua(x)}` : ''}</option>)}
                    </optgroup>
                  )}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">Chức vụ là một vị trí hệ thống: lưu xong sẽ có phân quyền riêng, bấm "Sửa phân quyền" để chỉnh màn hình, bước duyệt.</p>
              </div>
            )}
            {!formCV.id && !!formCV.viTri && (
              <p className="md:col-span-2 text-[11px] text-slate-500">Dùng phân quyền hiện có của vị trí "{timVaiTro(formCV.viTri)?.tenViet}".</p>
            )}
          </div>
        </Modal>
      )}

      {bo.bangSua}
    </div>
  );
};

const Modal: React.FC<{ tieuDe: string; onDong: () => void; onLuu: () => void; dang: boolean; children: React.ReactNode }> = ({ tieuDe, onDong, onLuu, dang, children }) => (
  <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onDong}>
    <div className="bg-white rounded-lg shadow-xl w-full max-w-xl my-10" onClick={e => e.stopPropagation()}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest">{tieuDe}</h3>
        <button onClick={onDong} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
      </div>
      <div className="p-5">{children}</div>
      <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
        <button onClick={onDong} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
        <button onClick={onLuu} disabled={dang} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
          {dang && <Loader2 size={14} className="animate-spin" />} Lưu
        </button>
      </div>
    </div>
  </div>
);

export default CoCauToChuc;
