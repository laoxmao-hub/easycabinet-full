/**
 * QUẢN LÝ VỊ TRÍ HỆ THỐNG — Nhân sự & phân quyền → tab "Vị trí hệ thống"
 *
 * Admin / CEO tạo thêm, sửa, xoá vị trí (vai trò) của hệ thống. Lưu ở configs/viTriHeThong
 * (xem vaiTro.ts → CauHinhViTri); bước phê duyệt của vị trí ghi thẳng vào ma trận configs/phanQuyenDuyet.
 *  - Vị trí có sẵn: sửa tên, mô tả, cấp, màn hình, nhân viên quản lý, màu; xoá được (trừ Admin, CEO) và khôi phục lại.
 *  - Vị trí tạo thêm: chọn thêm nhóm quyền dữ liệu (vai trò cũ firestore.rules nhận), không bao giờ là admin.
 *  - Không xoá được vị trí còn người dùng / hồ sơ nhân viên / chức vụ trong Danh mục tổ chức đang dùng.
 */
import { doc, setDoc } from 'firebase/firestore';
import { Check, Loader2, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import React, { useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useDanhMucHCNS } from '../lib/danhMucHCNS';
import { db } from '../lib/firebase';
import { useNhanVien } from '../lib/hcns';
import { useQuyen } from '../lib/phanQuyen';
import {
  BUOC_DUYET, MAU_VI_TRI, NHAN_CAP, NHOM_DU_LIEU, TEN_TAB, THU_TU_CAP, TRUONG_SUA_VI_TRI, VAI_TRO, VAI_TRO_GOC, VI_TRI_KHOA, VI_TRI_KHONG_XOA,
  apDungCauHinhViTri, laViTriGoc, layCauHinhViTri, timVaiTro, type CapVaiTro, type CauHinhViTri, type VaiTro,
} from '../lib/vaiTro';
import type { UserProfile } from '../types';

const DOC_VI_TRI = doc(db, 'configs', 'viTriHeThong');
const DOC_MA_TRAN = doc(db, 'configs', 'phanQuyenDuyet');
const sach = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-600';

/** Nhóm màn hình để chọn quyền vào */
const NHOM_TAB: { ten: string; tabs: string[] }[] = [
  { ten: 'Kinh doanh', tabs: ['sales', 'crm-customers', 'customers', 'contracts-customer'] },
  { ten: 'Hành chính nhân sự', tabs: ['hr-employees', 'hr-catalog', 'hr-attendance', 'hr-business-trip', 'hr-payroll', 'hr-office', 'personal-requests'] },
  { ten: 'Dự án', tabs: ['project-registry', 'construction-scope', 'construction-log', 'construction-progress', 'site-receipt', 'quality-dossier'] },
  { ten: 'Kỹ thuật & sản xuất', tabs: ['engineering', 'production-orders', 'stats', 'planning', 'delivery', 'qc', 'qc-kpi', 'scanner', 'packing', 'loading', 'printer-station'] },
  { ten: 'Chuỗi cung ứng', tabs: ['supply-request', 'purchase-request', 'supplier-orders', 'contracts-supplier', 'goods-receipt', 'inventory', 'suppliers', 'materials-catalog', 'supply-export'] },
  { ten: 'Tài chính', tabs: ['payment', 'finance-transactions', 'finance-receipts', 'finance-payments', 'finance-loans', 'cash-flow', 'financial-report', 'budget', 'finance-export'] },
  { ten: 'Hệ thống', tabs: ['process-guide', 'data-integrity', 'data-translation', 'loc-hang'] },
];
const BO_QUA_TAB = new Set(['my-tasks', 'users', 'management', 'hr']);
const tabKhac = Object.keys(TEN_TAB).filter(t => !BO_QUA_TAB.has(t) && !NHOM_TAB.some(n => n.tabs.includes(t)));
if (tabKhac.length) NHOM_TAB.push({ ten: 'Khác', tabs: tabKhac });

const boDau = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const taoMa = (ten: string) => {
  const goc = boDau(ten).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'vi_tri';
  let ma = `vt_${goc}`;
  while (VAI_TRO.some(v => v.ma === ma) || VAI_TRO_GOC.some(v => v.ma === ma)) ma = `vt_${goc}_${Math.random().toString(36).slice(2, 5)}`;
  return ma;
};

export const NhanViTri: React.FC<{ ma: string; v?: Partial<VaiTro> }> = ({ ma, v }) => {
  const x = v || timVaiTro(ma);
  return (
    <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg uppercase tracking-wide ${x?.mau || 'bg-slate-200 text-slate-600'}`}>
      {x?.ten || ma}
    </span>
  );
};

interface Nhap {
  ma: string; ten: string; tenViet: string; moTa: string; cap: CapVaiTro; thuoc: string;
  tabs: string[] | '*'; quanLy: string[] | '*'; giaoQuyen: boolean; mau: string; vaiTroCu: string; buoc: string[];
}

/**
 * Bộ sửa vị trí hệ thống dùng chung (tab Vị trí hệ thống, cây Cơ cấu tổ chức): lưu cấu hình, bước duyệt,
 * form sửa (`bangSua`), xoá, khôi phục, tạo bản sao quyền cho một chức vụ.
 */
export function useBoSuaViTri({ dsNguoi, tenToi, ghiNhatKy, onDaLuu }: {
  dsNguoi: UserProfile[]; tenToi: string; ghiNhatKy: (a: string, b: string) => Promise<any>; onDaLuu?: (ma: string, thuoc: string, laMoi: boolean) => void;
}) {
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { ds: dsNV } = useNhanVien();
  const dm = useDanhMucHCNS();
  const sua = quyen.suaMaTranDuoc;
  const [nhap, setNhap] = useState<Nhap | null>(null);
  const [laMoi, setLaMoi] = useState(false);
  const [dangLuu, setDangLuu] = useState(false);
  const ch = layCauHinhViTri();

  const rolesCua = (u: UserProfile) => (Array.isArray(u.roles) && u.roles.length ? u.roles : u.role ? [u.role] : []);
  const soNguoi = (ma: string) => dsNguoi.filter(u => rolesCua(u).includes(ma) && !(ma === 'admin' && rolesCua(u).includes('ceo'))).length;
  const buocCua = (ma: string) => BUOC_DUYET.filter(b => (quyen.maTran.buoc[b.ma]?.vaiTro || b.macDinh).includes(ma)).map(b => b.ma);
  const daXoa = VAI_TRO_GOC.filter(v => ch.xoa.includes(v.ma));

  /* ── Lưu ── */
  const luuCauHinh = async (moi: CauHinhViTri, buocMoi?: Record<string, { vaiTro: string[]; nguoi: string[] }>) => {
    const luc = new Date().toISOString();
    await setDoc(DOC_VI_TRI, sach({ them: moi.them, sua: moi.sua, xoa: moi.xoa, capNhatBoi: tenToi, capNhatLuc: luc }));
    apDungCauHinhViTri({ ...moi, capNhatBoi: tenToi, capNhatLuc: luc }); // áp ngay, không chờ snapshot
    if (buocMoi) await setDoc(DOC_MA_TRAN, { buoc: buocMoi, capNhatBoi: tenToi, capNhatLuc: new Date().toLocaleString('vi-VN') }, { merge: true });
  };
  /** Ma trận sau khi đặt bước của một vị trí (null nếu không đổi) */
  const maTranVoi = (ma: string, buocChon: string[] | null) => {
    const buoc = { ...quyen.maTran.buoc };
    let doi = false;
    BUOC_DUYET.forEach(b => {
      const c = buoc[b.ma] || { vaiTro: [...b.macDinh], nguoi: [] };
      const co = c.vaiTro.includes(ma);
      const can = !!buocChon && buocChon.includes(b.ma);
      if (co !== can) { doi = true; buoc[b.ma] = { ...c, vaiTro: can ? [...c.vaiTro, ma] : c.vaiTro.filter(x => x !== ma) }; }
    });
    return doi ? buoc : undefined;
  };

  const moSua = (v: VaiTro) => {
    setLaMoi(false);
    setNhap({
      ma: v.ma, ten: v.ten, tenViet: v.tenViet, moTa: v.moTa, cap: v.cap, thuoc: v.thuoc || '',
      tabs: v.tabs === '*' ? '*' : [...v.tabs], quanLy: v.quanLy === '*' ? '*' : [...(v.quanLy || [])],
      giaoQuyen: !!v.giaoQuyen, mau: v.mau, vaiTroCu: v.vaiTroCu[0] || 'member', buoc: buocCua(v.ma),
    });
  };
  /** Thêm vị trí — có vị trí cha thì đặt sẵn "thuộc", cấp Nhân viên, màn hình và nhóm quyền theo cha */
  const moMoi = (cha?: VaiTro) => {
    setLaMoi(true);
    const cu = cha?.vaiTroCu.find(r => NHOM_DU_LIEU.some(n => n.ma === r)) || 'member';
    setNhap({
      ma: '', ten: '', tenViet: '', moTa: '', cap: 'nhan_vien', thuoc: cha?.ma || '',
      tabs: cha && Array.isArray(cha.tabs) ? [...cha.tabs] : [], quanLy: [], giaoQuyen: false, mau: cha?.mau || MAU_VI_TRI[0], vaiTroCu: cu, buoc: [],
    });
  };

  const luu = async () => {
    if (!nhap) return;
    const tenViet = nhap.tenViet.trim();
    const ten = (nhap.ten.trim() || tenViet).toUpperCase();
    if (!tenViet) { showError('Nhập tên vị trí.'); return; }
    const trung = VAI_TRO.find(v => v.ma !== nhap.ma && boDau(v.tenViet).trim() === boDau(tenViet).trim());
    if (trung) { showError(`Đã có vị trí "${trung.tenViet}".`); return; }
    const khoa = VI_TRI_KHOA.includes(nhap.ma);
    const thuoc = nhap.cap === 'nhan_vien' || nhap.cap === 'quan_ly_cap_trung' ? nhap.thuoc : '';
    const quanLy = nhap.quanLy === '*' ? '*' : nhap.quanLy.length ? nhap.quanLy : undefined;
    const ban: Partial<VaiTro> = {
      ten, tenViet, moTa: nhap.moTa.trim(), cap: nhap.cap, thuoc, mau: nhap.mau, giaoQuyen: nhap.giaoQuyen,
      tabs: nhap.tabs, quanLy,
    };
    const moi: CauHinhViTri = { them: [...ch.them], sua: { ...ch.sua }, xoa: [...ch.xoa] };
    const ma = laMoi ? taoMa(tenViet) : nhap.ma;
    apVao(moi, ma, ban, laMoi || timVaiTro(ma)?.tuyChinh ? nhap.vaiTroCu : undefined);
    setDangLuu(true);
    try {
      await luuCauHinh(moi, khoa ? undefined : maTranVoi(ma, nhap.buoc));
      await ghiNhatKy(laMoi ? 'Tạo vị trí hệ thống' : 'Sửa vị trí hệ thống', `${tenViet} (${ma})`);
      showSuccess(laMoi ? `Đã tạo vị trí "${tenViet}"` : `Đã lưu vị trí "${tenViet}"`);
      setNhap(null);
      onDaLuu?.(ma, thuoc, laMoi);
    } catch (e) {
      console.error('Lỗi lưu vị trí:', e);
      showError('Không lưu được vị trí. Kiểm tra quyền ghi cấu hình (chỉ Admin / CEO).');
    } finally { setDangLuu(false); }
  };

  const xoa = (v: VaiTro) => {
    if (VI_TRI_KHONG_XOA.includes(v.ma)) { showError(`"${v.tenViet}" là vị trí không xoá được.`, 'Chưa xoá được'); return; }
    const nguoi = soNguoi(v.ma);
    const hoSo = dsNV.filter(n => n.viTri === v.ma).length;
    const chucVu = dm.chucVu.filter(c => c.viTri === v.ma).length;
    const lyDo = [
      nguoi ? `${nguoi} tài khoản đang mang vị trí này` : '',
      hoSo ? `${hoSo} hồ sơ nhân viên đang gắn vị trí này` : '',
      chucVu ? `${chucVu} chức vụ trong Danh mục tổ chức gắn vị trí này` : '',
    ].filter(Boolean);
    if (lyDo.length) {
      showError(`${lyDo.join('; ')}. Đổi vị trí cho họ rồi mới xoá được.`, 'Chưa xoá được');
      return;
    }
    const capDuoi = VAI_TRO.filter(x => x.thuoc === v.ma).map(x => x.tenViet);
    showConfirm({
      title: 'Xoá vị trí hệ thống',
      message: `Xoá vị trí "${v.tenViet}"?${capDuoi.length ? ` ${capDuoi.join(', ')} sẽ không còn thuộc vị trí này.` : ''} Vị trí cũng được gỡ khỏi các bước phê duyệt.${v.tuyChinh ? '' : ' Vị trí có sẵn — khôi phục lại được.'}`,
      onConfirm: async () => {
        const moi: CauHinhViTri = {
          them: ch.them.filter(x => x.ma !== v.ma), sua: { ...ch.sua }, xoa: v.tuyChinh ? [...ch.xoa] : [...ch.xoa, v.ma],
        };
        if (v.tuyChinh) delete moi.sua[v.ma];
        try {
          await luuCauHinh(moi, maTranVoi(v.ma, null));
          await ghiNhatKy('Xoá vị trí hệ thống', `${v.tenViet} (${v.ma})`);
          showSuccess(`Đã xoá vị trí "${v.tenViet}"`);
        } catch (e) { console.error(e); showError('Không xoá được vị trí.'); }
      },
    });
  };

  const khoiPhuc = async (ma: string, macDinh = false) => {
    const moi: CauHinhViTri = { them: [...ch.them], sua: { ...ch.sua }, xoa: ch.xoa.filter(x => x !== ma) };
    if (macDinh) delete moi.sua[ma];
    const goc = VAI_TRO_GOC.find(v => v.ma === ma);
    try {
      // Khôi phục vị trí đã xoá: trả lại bước phê duyệt mặc định của vị trí
      const buocMD = macDinh ? undefined : maTranVoi(ma, BUOC_DUYET.filter(b => b.macDinh.includes(ma)).map(b => b.ma));
      await luuCauHinh(moi, buocMD);
      await ghiNhatKy(macDinh ? 'Đặt lại vị trí hệ thống' : 'Khôi phục vị trí hệ thống', `${goc?.tenViet} (${ma})`);
      showSuccess(macDinh ? `Đã đặt lại "${goc?.tenViet}" về mặc định` : `Đã khôi phục "${goc?.tenViet}"`);
      setNhap(null);
    } catch (e) { console.error(e); showError('Không lưu được.'); }
  };

  /* ── Ghi một vị trí vào cấu hình (vị trí có sẵn: chỉ lưu phần khác gốc) ── */
  const apVao = (moi: CauHinhViTri, ma: string, ban: Partial<VaiTro>, vaiTroCu?: string) => {
    if (!laViTriGoc(ma)) {
      const i = moi.them.findIndex(x => x.ma === ma);
      const cu = i >= 0 ? moi.them[i] : undefined;
      const vt = { ...(cu || {}), ...ban, ma, tuyChinh: true, vaiTroCu: vaiTroCu ? [vaiTroCu] : (cu?.vaiTroCu || timVaiTro(ma)?.vaiTroCu || ['member']) } as VaiTro;
      if (i >= 0) moi.them[i] = vt; else moi.them.push(vt);
      return;
    }
    const goc = VAI_TRO_GOC.find(v => v.ma === ma)!;
    const khoa = VI_TRI_KHOA.includes(ma);
    const macDinh = (k: string) => (k === 'thuoc' ? '' : k === 'giaoQuyen' ? false : null);
    const khac: Partial<VaiTro> = {};
    TRUONG_SUA_VI_TRI.forEach(k => {
      if (khoa && (k === 'tabs' || k === 'quanLy' || k === 'cap')) return;
      const gt = (ban as any)[k];
      if (JSON.stringify(gt ?? macDinh(k)) !== JSON.stringify((goc as any)[k] ?? macDinh(k))) (khac as any)[k] = gt ?? (k === 'quanLy' ? [] : k === 'thuoc' ? '' : gt);
    });
    if (Object.keys(khac).length) moi.sua[ma] = khac; else delete moi.sua[ma];
  };
  const layBan = (v: VaiTro): Partial<VaiTro> => {
    const o: any = {};
    TRUONG_SUA_VI_TRI.forEach(k => { o[k] = (v as any)[k]; });
    return o;
  };

  /** Tạo vị trí mới cho một chức vụ — sao chép quyền (màn hình, quản lý, bước duyệt) từ vị trí mẫu nếu có */
  const taoBanSao = async (tenViet: string, maMau?: string, ganThem?: Partial<VaiTro>): Promise<string | null> => {
    const mau = maMau ? timVaiTro(maMau) : undefined;
    const ma = taoMa(tenViet);
    const moi: CauHinhViTri = { them: [...ch.them], sua: { ...ch.sua }, xoa: [...ch.xoa] };
    const ban: Partial<VaiTro> = mau
      ? { ...layBan(mau), ten: tenViet.toUpperCase(), tenViet, moTa: mau.moTa }
      : { ten: tenViet.toUpperCase(), tenViet, moTa: '', cap: 'nhan_vien', tabs: [], mau: MAU_VI_TRI[0], thuoc: '', giaoQuyen: false };
    if (ganThem) Object.assign(ban, ganThem);
    if (mau && VI_TRI_KHOA.includes(mau.ma)) { ban.cap = 'quan_ly'; ban.giaoQuyen = false; }
    const cu = mau?.vaiTroCu.find(r => NHOM_DU_LIEU.some(n => n.ma === r)) || 'member';
    apVao(moi, ma, ban, cu);
    try {
      await luuCauHinh(moi, mau && !VI_TRI_KHOA.includes(mau.ma) ? maTranVoi(ma, buocCua(mau.ma)) : undefined);
      await ghiNhatKy('Tạo vị trí hệ thống', `${tenViet} (${ma})${mau ? ` — sao chép quyền ${mau.tenViet}` : ''}`);
      return ma;
    } catch (e) {
      console.error('Lỗi tạo vị trí:', e);
      showError('Không tạo được vị trí. Kiểm tra quyền ghi cấu hình (chỉ Admin / CEO).');
      return null;
    }
  };

  /** Xoá vị trí không hỏi lại (dùng khi xoá chức vụ — chức vụ và vị trí là một) */
  const xoaThang = async (v: VaiTro) => {
    if (VI_TRI_KHONG_XOA.includes(v.ma)) return;
    const moi: CauHinhViTri = {
      them: ch.them.filter(x => x.ma !== v.ma), sua: { ...ch.sua }, xoa: v.tuyChinh || !laViTriGoc(v.ma) ? [...ch.xoa] : [...ch.xoa, v.ma],
    };
    if (v.tuyChinh || !laViTriGoc(v.ma)) delete moi.sua[v.ma];
    await luuCauHinh(moi, maTranVoi(v.ma, null));
    await ghiNhatKy('Xoá vị trí hệ thống', `${v.tenViet} (${v.ma})`);
  };
  /** Tạo nhiều vị trí trong một lần ghi (sao chép quyền + bước duyệt từ vị trí mẫu) */
  const taoNhieu = async (ds: Array<{ tenViet: string; maMau?: string; ganThem?: Partial<VaiTro> }>): Promise<string[]> => {
    const moi: CauHinhViTri = { them: [...ch.them], sua: { ...ch.sua }, xoa: [...ch.xoa] };
    const buoc = { ...quyen.maTran.buoc };
    const daDung = new Set<string>();
    const kq = ds.map(({ tenViet, maMau, ganThem }) => {
      const mau = maMau ? timVaiTro(maMau) : undefined;
      let ma = taoMa(tenViet); while (daDung.has(ma)) ma = `${ma}_${Math.random().toString(36).slice(2, 4)}`; daDung.add(ma);
      const ban: Partial<VaiTro> = mau
        ? { ...layBan(mau), ten: tenViet.toUpperCase(), tenViet, moTa: mau.moTa }
        : { ten: tenViet.toUpperCase(), tenViet, moTa: '', cap: 'nhan_vien', tabs: [], mau: MAU_VI_TRI[0], thuoc: '', giaoQuyen: false };
      if (ganThem) Object.assign(ban, ganThem);
      if (ban.tabs === '*') ban.tabs = [];
      if (ban.quanLy === '*') ban.quanLy = undefined;
      if (mau && VI_TRI_KHOA.includes(mau.ma)) { ban.cap = 'quan_ly'; ban.giaoQuyen = false; }
      apVao(moi, ma, ban, mau?.vaiTroCu.find(r => NHOM_DU_LIEU.some(n => n.ma === r)) || 'member');
      if (mau && !VI_TRI_KHOA.includes(mau.ma)) BUOC_DUYET.forEach(b => {
        const c = buoc[b.ma] || { vaiTro: [...b.macDinh], nguoi: [] };
        if (c.vaiTro.includes(mau.ma) && !c.vaiTro.includes(ma)) buoc[b.ma] = { ...c, vaiTro: [...c.vaiTro, ma] };
      });
      return ma;
    });
    await luuCauHinh(moi, buoc);
    await ghiNhatKy('Tạo vị trí hệ thống', ds.map((x, i) => `${x.tenViet} (${kq[i]})`).join(', '));
    return kq;
  };

  const bangSua = nhap ? (
    <FormViTri nhap={nhap} setNhap={setNhap} laMoi={laMoi} dangLuu={dangLuu} onLuu={luu} onDong={() => setNhap(null)}
      coSua={!laMoi && !!ch.sua[nhap.ma] && !timVaiTro(nhap.ma)?.tuyChinh} onDatLai={() => khoiPhuc(nhap.ma, true)}
      onXoa={!laMoi && !VI_TRI_KHONG_XOA.includes(nhap.ma) ? () => { const v = timVaiTro(nhap.ma); if (v) { setNhap(null); xoa(v); } } : undefined} />
  ) : null;

  return { quyen, sua, ch, nhap, laMoi, dangLuu, rolesCua, soNguoi, buocCua, daXoa, luuCauHinh, maTranVoi, apVao, layBan, moSua, moMoi, luu, xoa, xoaThang, khoiPhuc, taoBanSao, taoNhieu, bangSua };
}

/* ── Form tạo / sửa vị trí ── */
const FormViTri: React.FC<{
  nhap: Nhap; setNhap: (n: Nhap) => void; laMoi: boolean; dangLuu: boolean; onLuu: () => void; onDong: () => void;
  coSua: boolean; onDatLai: () => void; onXoa?: () => void;
}> = ({ nhap, setNhap, laMoi, dangLuu, onLuu, onDong, coSua, onDatLai, onXoa }) => {
  const khoa = VI_TRI_KHOA.includes(nhap.ma);
  const goc = !laMoi && !timVaiTro(nhap.ma)?.tuyChinh;
  const dat = (p: Partial<Nhap>) => setNhap({ ...nhap, ...p });
  const doiDS = (k: 'tabs' | 'quanLy' | 'buoc', gt: string) => {
    const ds = (nhap[k] === '*' ? [] : nhap[k]) as string[];
    dat({ [k]: ds.includes(gt) ? ds.filter(x => x !== gt) : [...ds, gt] } as any);
  };
  const capCo = nhap.cap === 'nhan_vien' || nhap.cap === 'quan_ly_cap_trung';
  const dsQuanLy = VAI_TRO.filter(v => v.ma !== nhap.ma && v.ma !== 'admin' && v.cap !== 'nhan_vien' && !(nhap.cap === 'nhan_vien' ? false : v.cap === 'quan_ly_cap_trung' && nhap.cap === 'quan_ly_cap_trung'));
  const dsDuocQuanLy = VAI_TRO.filter(v => v.ma !== nhap.ma && !VI_TRI_KHOA.includes(v.ma));
  const phanHe = Array.from(new Set(BUOC_DUYET.map(b => b.phanHe)));
  const nhan = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1';

  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onDong}>
      <div className="bg-white rounded-lg shadow-xl w-full my-6 cua-so-lon" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
            <ShieldCheck size={16} className="text-indigo-600" /> {laMoi ? 'Thêm vị trí hệ thống' : 'Sửa vị trí hệ thống'}
          </h3>
          <button onClick={onDong} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
        </div>

        <div className="p-5 space-y-5 max-h-[72vh] overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className={nhan}>Tên vị trí *</label>
              <input value={nhap.tenViet} onChange={e => dat({ tenViet: e.target.value })} placeholder="VD Tổ trưởng lắp đặt" className={inputCls} autoFocus />
            </div>
            <div>
              <label className={nhan}>Nhãn viết tắt</label>
              <input value={nhap.ten} onChange={e => dat({ ten: e.target.value.toUpperCase() })} placeholder="VD TỔ TRƯỞNG LẮP ĐẶT" className={inputCls} />
            </div>
            <div className="md:col-span-2">
              <label className={nhan}>Mô tả công việc, phạm vi quyền</label>
              <textarea value={nhap.moTa} onChange={e => dat({ moTa: e.target.value })} rows={2} className={inputCls} />
            </div>
            <div>
              <label className={nhan}>Cấp</label>
              <select value={nhap.cap} disabled={khoa} onChange={e => dat({ cap: e.target.value as CapVaiTro })} className={inputCls}>
                {THU_TU_CAP.map(c => <option key={c} value={c}>{NHAN_CAP[c]}</option>)}
              </select>
            </div>
            <div>
              <label className={nhan}>Thuộc bộ phận của</label>
              <select value={capCo ? nhap.thuoc : ''} disabled={!capCo} onChange={e => dat({ thuoc: e.target.value })} className={inputCls}>
                <option value="">{capCo ? '— Không thuộc ai —' : '— Chỉ áp dụng cho cấp dưới —'}</option>
                {dsQuanLy.map(v => <option key={v.ma} value={v.ma}>{v.tenViet}</option>)}
              </select>
            </div>
            <div>
              <label className={nhan}>Nhóm quyền dữ liệu</label>
              {goc ? (
                <div className="px-3 py-2 rounded-lg bg-slate-100 text-xs text-slate-600">
                  {timVaiTro(nhap.ma)?.vaiTroCu.join(', ') || '—'} <span className="text-slate-400">· cố định theo firestore.rules</span>
                </div>
              ) : (
                <select value={nhap.vaiTroCu} onChange={e => dat({ vaiTroCu: e.target.value })} className={inputCls}>
                  {NHOM_DU_LIEU.map(n => <option key={n.ma} value={n.ma}>{n.ten}</option>)}
                </select>
              )}
              {!goc && <p className="text-[11px] text-slate-500 mt-1">{NHOM_DU_LIEU.find(n => n.ma === nhap.vaiTroCu)?.moTa} — quyết định dữ liệu được ghi theo firestore.rules.</p>}
            </div>
            <div>
              <label className={nhan}>Màu nhãn</label>
              <div className="flex flex-wrap gap-1.5">
                {MAU_VI_TRI.map(m => (
                  <button key={m} type="button" onClick={() => dat({ mau: m })}
                    className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase cursor-pointer ${m} ${nhap.mau === m ? 'ring-2 ring-indigo-600' : ''}`}>
                    {(nhap.ten || nhap.tenViet || 'Aa').slice(0, 6)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className={nhan}>Màn hình được vào</label>
            {khoa ? (
              <div className="px-3 py-2 rounded-lg bg-slate-100 text-xs text-slate-600">Toàn bộ màn hình — cố định cho {timVaiTro(nhap.ma)?.tenViet}</div>
            ) : nhap.tabs === '*' ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-100 text-xs text-slate-600">
                <span>Toàn bộ màn hình</span>
                <button type="button" onClick={() => dat({ tabs: [] })} className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-black uppercase tracking-widest text-slate-600 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer">Chọn từng màn hình</button>
              </div>
            ) : (
              <div className="space-y-2 border border-slate-200 rounded-lg p-3">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={false} onChange={() => dat({ tabs: '*' })} className="w-4 h-4 accent-indigo-600" />
                  Toàn bộ màn hình
                </label>
                {NHOM_TAB.map(n => {
                  const tabs = nhap.tabs as string[];
                  const du = n.tabs.every(t => tabs.includes(t));
                  return (
                    <div key={n.ten} className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-2">
                      <button type="button" onClick={() => dat({ tabs: du ? tabs.filter(t => !n.tabs.includes(t)) : Array.from(new Set([...tabs, ...n.tabs])) })}
                        className="text-left text-[11px] font-black text-slate-700 hover:text-indigo-700 cursor-pointer">{n.ten}</button>
                      <div className="flex flex-wrap gap-1.5">
                        {n.tabs.map(t => {
                          const co = tabs.includes(t);
                          return (
                            <button key={t} type="button" onClick={() => doiDS('tabs', t)} data-tab={t}
                              className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${co ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'}`}>
                              {TEN_TAB[t] || t}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                <p className="text-[11px] text-slate-400">Công việc của tôi luôn có. Vị trí quản lý nhân viên tự có màn Nhân sự & phân quyền.</p>
              </div>
            )}
          </div>

          <div>
            <label className={nhan}>Được thêm/bớt nhân viên có vị trí</label>
            {khoa ? (
              <div className="px-3 py-2 rounded-lg bg-slate-100 text-xs text-slate-600">Mọi vị trí</div>
            ) : nhap.quanLy === '*' ? (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-100 text-xs text-slate-600">
                <span>Mọi vị trí</span>
                <button type="button" onClick={() => dat({ quanLy: [] })} className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-black uppercase tracking-widest text-slate-600 hover:border-indigo-300 hover:text-indigo-700 cursor-pointer">Chọn từng vị trí</button>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={false} onChange={() => dat({ quanLy: '*' })} className="w-4 h-4 accent-indigo-600" />
                  Mọi vị trí
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {dsDuocQuanLy.map(v => {
                    const co = (nhap.quanLy as string[]).includes(v.ma);
                    return (
                      <button key={v.ma} type="button" onClick={() => doiDS('quanLy', v.ma)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${co ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'}`}>
                        {v.tenViet}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={nhap.giaoQuyen} disabled={khoa} onChange={e => dat({ giaoQuyen: e.target.checked })} className="w-4 h-4 accent-indigo-600" />
              Được chia sẻ quyền (menu, bước duyệt) của mình cho nhân viên cấp dưới
            </label>
          </div>

          {!khoa && (
            <div>
              <label className={nhan}>Quyền lập phiếu đề nghị và bước được phê duyệt</label>
              <div className="space-y-2 border border-slate-200 rounded-lg p-3">
                {phanHe.map(ph => (
                  <div key={ph} className="grid grid-cols-1 md:grid-cols-[150px_1fr] gap-2">
                    <div className="text-[11px] font-black text-slate-700">{ph}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {BUOC_DUYET.filter(b => b.phanHe === ph).map(b => {
                        const co = nhap.buoc.includes(b.ma);
                        return (
                          <button key={b.ma} type="button" onClick={() => doiDS('buoc', b.ma)} title={b.moTa}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-bold text-left cursor-pointer ${co ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'}`}>
                            {b.ten}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <p className="text-[11px] text-slate-400">Ghi thẳng vào tab Phân quyền phê duyệt.</p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-4 border-t border-slate-100">
          <div className="flex items-center gap-2">
            {onXoa && (
              <button onClick={onXoa} data-xoa-vi-tri
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-[11px] font-black uppercase tracking-widest text-rose-600 hover:bg-rose-100 cursor-pointer">
                <Trash2 size={13} /> Xoá vị trí
              </button>
            )}
            {coSua && (
              <button onClick={onDatLai} className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-100 cursor-pointer">
                <RotateCcw size={13} /> Đặt lại mặc định
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onDong} className="px-4 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={onLuu} disabled={dangLuu}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {laMoi ? 'Tạo vị trí' : 'Lưu'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

