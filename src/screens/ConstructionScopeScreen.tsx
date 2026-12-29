/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection, deleteDoc, doc, onSnapshot,
} from 'firebase/firestore';
import { ChevronDown, ChevronRight, ClipboardList, Combine, Group, Ungroup, Handshake, HardHat, Hammer, Loader2, Package, Search, ShoppingCart, Trash2, Users, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useLienKet } from '../lib/lienKet';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { timTheoMaTrongThongBao } from '../lib/moTheoThongBao';
import { sapXepDuAnTheoNgayTao } from '../lib/duAnCu';
import { maBOQDayDu, sapXepWbs, tienVN, vietTatCongViec, chuanBoPhan } from '../lib/projectCodes';
import { duocXemGiaTri } from '../lib/quyenGiaTri';
import { DanhSachThauPhu, FormLapThauPhu, useDeNghiThauPhu } from '../components/DeNghiThauPhu';
import { ChiTietDNVTCongTruong } from '../components/DuyetDNVTCongTruong';
import { useGiaoNhanCongTruong } from '../lib/giaoNhanCongTruong';
import { lyDoKhongXoaVi, MAU_MUC_WBS, NHAN_MUC_WBS, trangThaiCacWBS, type MucWBS, type TrangThaiWBS } from '../lib/trangThaiWbs';
import { FormDNVTTheoWBS } from '../components/FormDNVTTheoWBS';
import { gomDongTrung, gomThuCong, khoaGopDong, tachGomThuCong, laNhomThauPhu, MAU_NHOM_SCOPE, NHOM_SCOPE, TEN_NHOM_SCOPE, useScopeLines, type DongScope, type NhomScope } from '../lib/scopeLines';
import { NHAN_PHAN_BO } from '../lib/phanBoWBS';

/**
 * SCOPE THI CÔNG
 *
 * Phần việc của công trường không khai báo lại: lấy thẳng các đầu mục BOQ đã
 * phân bổ cho bộ phận Công trường ở Quản Lý Dự Án. Mỗi đầu mục được phân rã tiếp
 * thành các nhóm (scopeLines, sinh từ cột Phân bổ của BOQ): Vật tư · Nhân công · Đồ gia công · Giao khoán.
 * Mỗi đầu mục có nút "Đặt hàng"; chế độ "Gom mục trùng" gom các dòng cùng vật tư / công việc ở nhiều mục WBS
 * thành một dòng (cộng số lượng) để đặt một lần. Tích chọn nhiều mục rồi "Đề nghị cung ứng" để lập chung một phiếu:
 *   - Vật tư, Đồ gia công → công trường trực tiếp mua / chuyển Mua hàng xử lý (ĐNVT công trường)
 *   - Nhân công, Giao khoán → quy trình thầu phụ / đội nhóm (báo giá → duyệt → giao thầu → nghiệm thu, quyết toán)
 */

interface DongBOQ {
  id: string;
  projectCode: string;
  code: string;
  name: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  tat?: string;
  ghiChu?: string;
}


/** Ô trạng thái một đầu mục: chứng từ vật tư / thầu phụ và khối lượng đã giao nhận */
const OTrangThai: React.FC<{ tt?: TrangThaiWBS; unit?: string; onMo?: (id: string) => void; onMoTP?: (id: string) => void; nhan?: string }> = ({ tt, unit, onMo, onMoTP, nhan }) => {
  if (!tt) return null;
  if (tt.muc === 'chua') return <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${MAU_MUC_WBS.chua}`}>Chưa triển khai</span>;
  const tyLe = tt.klWbs > 0 ? Math.min(100, Math.round(tt.daNhan / tt.klWbs * 100)) : 0;
  return (
    <div className="space-y-1">
      {tt.the.map((t, i) => (
        <div key={i} className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold text-slate-400 w-16 shrink-0 whitespace-nowrap">{t.nhom === 'thanh_toan' ? 'Thanh toán' : nhan || (t.nhom === 'vat_tu' ? 'Vật tư' : t.nhom === 'cung_ung' ? 'Cung ứng' : 'Thầu phụ')}</span>
          {(() => { const mo = t.nhom === 'vat_tu' || t.moVT ? onMo : onMoTP; return mo ? <>
            <button onClick={() => mo(t.id)} title="Xem phiếu, duyệt (Trưởng BP dự án / CEO)"
              className={`text-[10px] font-black px-2 py-0.5 rounded-lg cursor-pointer hover:ring-2 hover:ring-indigo-300 ${t.cls}`}>{t.text}</button>
            {t.cho && <span className="text-[10px] font-bold text-slate-500" title="Người đang được chờ duyệt">→ {t.cho}</span>}
            <button onClick={() => mo(t.id)} className="text-[10px] font-mono text-indigo-600 hover:underline cursor-pointer">{t.so}</button>
          </> : <>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${t.cls}`}>{t.text}</span>
            <span className="text-[10px] font-mono text-slate-400">{t.so}</span>
          </>; })()}
        </div>
      ))}
      {tt.daNhan > 0 && (
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-slate-400 w-16 shrink-0 whitespace-nowrap">Giao nhận</span>
          <div className="w-20 h-1.5 rounded-lg bg-slate-200 overflow-hidden"><div className={`h-full ${tyLe >= 100 ? 'bg-emerald-600' : 'bg-indigo-600'}`} style={{ width: `${tyLe}%` }} /></div>
          <span className="text-[10px] font-bold text-slate-600">{tt.daNhan}/{tt.klWbs} {unit || ''}</span>
        </div>
      )}
    </div>
  );
};

const ConstructionScopeScreen: React.FC = () => {
  const { roles, user } = useAuth();
  const { showError, showConfirm, showSuccess } = useAlert();
  /** Xoá ĐNVT công trường (mở từ Scope): admin, hoặc người lập khi chưa duyệt — và chỉ khi chưa tạm ứng / thanh toán */
  const xoaDNVTDuoc = (dn: any) => roles.includes('admin') || ((dn.status === 'cho_qlda' || dn.status === 'pending' || dn.status === 'rejected') && !!user?.uid && dn.createdBy === user.uid);
  const xoaDNVT = async (dn: any) => {
    const chan = await lyDoKhongXoaVi('supplyRequestId', dn.id, dn.soPhieu).catch(() => '');
    if (chan) return showError(chan, 'Không xoá được phiếu');
    showConfirm({
      title: 'Xoá đề nghị vật tư',
      message: `Xoá ${dn.soPhieu}?${(dn.donHang || []).length ? ` Đơn đặt hàng ${(dn.donHang || []).map((d: any) => d.soDH).join(', ')} và giao nhận ghi trên phiếu sẽ mất.` : ''} Đầu mục WBS được mở lại để lập đề nghị mới. Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try { await deleteDoc(doc(db, 'supplyRequests', dn.id)); setMoDNVT(null); showSuccess(`Đã xoá ${dn.soPhieu}.`); }
        catch { showError('Không xoá được phiếu.'); }
      },
    });
  };
  // QLDA / Chỉ huy trưởng lập đề nghị (vật tư, thầu phụ); Trưởng BP dự án và CEO duyệt
  const quyenPQ = useQuyen();
  /** Quyền lập giao theo vị trí: "Lập đề nghị cung ứng công trường (Scope Thi Công, theo WBS)" */
  const quyenLap = quyenPQ.laAdmin || quyenPQ.duocDuyet('lap_dnvt_cong_truong');
  /** Giá trị phần việc chỉ hiện với người được phân quyền */
  const xemGiaTri = duocXemGiaTri(roles);
  const thanhTien = (d: DongBOQ) => (Number(d.quantity) || 0) * (Number(d.unitPrice) || 0);

  const [duAn, setDuAn] = useState<Array<{ code: string; name: string; qldaTen?: string }>>([]);
  /** Phiếu ĐNVT đang mở để xem / duyệt (bấm vào trạng thái của đầu mục) */
  const [moDNVT, setMoDNVT] = useState<string | null>(null);
  /** Mở đề nghị thầu phụ (bấm vào trạng thái thầu phụ của đầu mục) */
  const [moTP, setMoTP] = useState<{ id: string; n: number } | null>(null);
  // Liên kết sâu (Công việc của tôi): mở đúng đề nghị thầu phụ / ĐNVT công trường
  const [choTbCS, setChoTbCS] = useState<{ t?: string; c?: string } | null>(null);
  useLienKet('construction-scope', ts => {
    if (ts.tp) { setMoTP({ id: ts.tp, n: Date.now() }); return; }
    if (ts.dnvt) { setMoDNVT(ts.dnvt); return; }
    if (ts._tbTitle || ts._tbContent) setChoTbCS({ t: ts._tbTitle, c: ts._tbContent });
  });
  const [boq, setBoq] = useState<DongBOQ[]>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');
  /** Dòng phân rã đang chọn để lập đề nghị cung ứng */
  const [chonDong, setChonDong] = useState<Record<string, boolean>>({});
  /** Dự án đang xem dạng gom mục trùng (cộng số lượng các dòng cùng vật tư / công việc ở nhiều mục WBS) */
  const [gomDA, setGomDA] = useState<Record<string, boolean>>({});
  /** Đầu mục đang xổ danh sách dòng phân bổ (chọn từng dòng để gom / đặt hàng) */
  const [moRong, setMoRong] = useState<Record<string, boolean>>({});
  /** Dự án đang xổ bảng hạng mục (mặc định thu gọn) */
  const [moTheoDuAn, setMoTheoDuAn] = useState<Record<string, boolean>>({});
  /** Menu chọn nhóm của nút Đặt hàng (đầu mục / nhóm gộp có nhiều nhóm phân rã) */
  const [menuDat, setMenuDat] = useState<string | null>(null);
  const [locNhom, setLocNhom] = useState<NhomScope | ''>('');
  /** Bộ lọc theo từng cột của bảng hạng mục — lưu riêng cho từng dự án */
  type LocCot = { wbs: string; ma: string; ten: string; dvt: string; kl: string; pb: NhomScope | ''; tt: MucWBS | ''; dh: '' | 'con' | 'het' };
  const LOC_COT_TRONG: LocCot = { wbs: '', ma: '', ten: '', dvt: '', kl: '', pb: '', tt: '', dh: '' };
  const [locCotTheoDA, setLocCotTheoDA] = useState<Record<string, LocCot>>({});
  const locCotCua = (ma: string): LocCot => locCotTheoDA[ma] || LOC_COT_TRONG;
  const coLocCotCua = (ma: string) => Object.values(locCotCua(ma)).some(Boolean);
  const datLocCot = (ma: string, p: Partial<LocCot>) => setLocCotTheoDA(s => ({ ...s, [ma]: { ...(s[ma] || LOC_COT_TRONG), ...p } }));
  const xoaLocCot = (ma: string) => setLocCotTheoDA(s => { const n = { ...s }; delete n[ma]; return n; });
  const [menuCU, setMenuCU] = useState(false);
  /** Form đề nghị cung ứng đang mở: nhóm + các dòng đã chọn */
  const [lapCU, setLapCU] = useState<{ nhom: NhomScope; dong: DongScope[] } | null>(null);
  const dongScope = useScopeLines();

  /* Chứng từ gắn với đầu mục để thể hiện trạng thái từng WBS */
  const [dnvt, setDnvt] = useState<any[]>([]);
  const [dnmh, setDnmh] = useState<any[]>([]);
  const [dntt, setDntt] = useState<any[]>([]);
  const dntp = useDeNghiThauPhu();
  const { ds: gnct } = useGiaoNhanCongTruong();
  useEffect(() => {
    if (!choTbCS) return;
    if (dnvt.length) {
      const d = timTheoMaTrongThongBao(dnvt, choTbCS.t, choTbCS.c, x => [x.soPhieu, x.tuDNVTSo]);
      if (d) { setMoDNVT(d.id); setChoTbCS(null); return; }
    }
    if (dntp.length) {
      const tp = timTheoMaTrongThongBao(dntp, choTbCS.t, choTbCS.c, x => [
        x.soPhieu, ...((x.giaoThau || []).map((g: any) => g.soGK).filter(Boolean) as string[]),
      ]);
      if (tp) { setMoTP({ id: tp.id, n: Date.now() }); setChoTbCS(null); return; }
    }
    if (dnvt.length || dntp.length) setChoTbCS(null);
  }, [choTbCS, dnvt, dntp]);
  // Đến từ "Công việc của tôi": mở đúng phiếu ĐNVT / đề nghị thầu phụ
  const [moDnYC, xongDnYC] = useMoPhieu('supplyRequests');
  useEffect(() => {
    if (!moDnYC) return;
    if (dnvt.some(x => x.id === moDnYC)) { setMoDNVT(moDnYC); xongDnYC(); }
  }, [moDnYC, dnvt, xongDnYC]);
  const [moTpYC, xongTpYC] = useMoPhieu('subcontractRequests');
  useEffect(() => {
    if (!moTpYC) return;
    if (dntp.some(x => x.id === moTpYC)) { setMoTP({ id: moTpYC, n: Date.now() }); xongTpYC(); }
  }, [moTpYC, dntp, xongTpYC]);
  const [locMuc, setLocMuc] = useState<MucWBS | ''>('');
  useEffect(() => {
    const nap = (ten: string, set: (v: any[]) => void) => onSnapshot(collection(db, ten), sn => set(sn.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => set([]));
    const u = [nap('supplyRequests', setDnvt), nap('purchaseRequests', setDnmh), nap('paymentRequests', setDntt)];
    return () => u.forEach(f => f());
  }, []);

  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'projectConfigs'), snap => {
      setDuAn(sapXepDuAnTheoNgayTao(snap.docs
        .map(d => d.data() as any)
        .filter(d => d.projectCode && !d.isCompleted)
        .map(d => ({ code: d.projectCode, name: d.projectName || d.projectCode, qldaTen: d.qldaTen || '', createdAt: d.createdAt }))));
    }, err => console.error('Lỗi tải dự án:', err));

    const u2 = onSnapshot(collection(db, 'projectBOQ'), snap => {
      setBoq(snap.docs
        .map(d => ({ id: d.id, ...(d.data() as any) }))
        .filter(d => chuanBoPhan(d.boPhan) === 'cong_truong'));
      setLoading(false);
    }, err => { console.error('Lỗi tải BOQ:', err); setLoading(false); });

    return () => { u1(); u2(); };
  }, []);

  /** Mức của đầu mục = gộp phiếu lập thẳng cho đầu mục (quy trình cũ) và trạng thái các dòng phân rã */
  const gopMuc = (cha: MucWBS | undefined, con: MucWBS[]): MucWBS => {
    const ds = [...(cha && cha !== 'chua' ? [cha] : []), ...con];
    if (!ds.some(m => m !== 'chua')) return 'chua';
    if (ds.includes('cho_duyet')) return 'cho_duyet';
    if (ds.every(m => m === 'xong')) return 'xong';
    return 'dang';
  };

  /** Tính trạng thái cho mọi dự án (trước khi lọc) */
  const tatCa = useMemo(() => {
    const src = { dnvt, dnmh, dntt, dntp, gnct };
    const m = new Map<string, DongBOQ[]>();
    boq.filter(x => duAn.some(p => p.code === x.projectCode)).forEach(x => m.set(x.projectCode, [...(m.get(x.projectCode) || []), x]));
    return [...m.entries()].map(([ma, ds]) => {
      const maBOQ = (d: DongBOQ) => maBOQDayDu(ma, d.code, d.tat || vietTatCongViec(d.name));
      const tt = trangThaiCacWBS(ma, ds.map(d => ({ id: d.id, code: d.code, quantity: d.quantity, maBOQ: maBOQ(d) })), src, duAn.find(p => p.code === ma)?.qldaTen);
      const ids = new Set(ds.map(d => d.id));
      const dong = dongScope.filter(l => l.projectCode === ma && ids.has(l.wbsId));
      const ttDong = trangThaiCacWBS(ma, dong.map(l => ({ id: l.id, code: l.ma, maBOQ: l.ma, quantity: l.khoiLuong, lineId: l.id })), src);
      const muc = new Map<string, MucWBS>();
      ds.forEach(d => muc.set(d.id, gopMuc(tt.get(d.id)?.muc, dong.filter(l => l.wbsId === d.id).map(l => ttDong.get(l.id)?.muc || 'chua'))));
      return { ma, ten: duAn.find(p => p.code === ma)?.name || ma, ds, tt, dong, ttDong, muc, maBOQ };
    });
  }, [boq, duAn, dnvt, dnmh, dntt, dntp, gnct, dongScope]);

  /** Gom đầu mục công trường theo từng dự án (sau khi lọc) */
  const theoDuAn = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return tatCa.map(x => {
      const cot = locCotTheoDA[x.ma] || LOC_COT_TRONG;
      const coCot = Object.values(cot).some(Boolean);
      const dem: Record<MucWBS, number> = { chua: 0, cho_duyet: 0, dang: 0, xong: 0 };
      x.muc.forEach(m => { dem[m] += 1; });
      const ds = sapXepWbs(x.ds).filter(d => {
        if (tu && !(`${d.code} ${d.name}`.toLowerCase().includes(tu) || x.ma.toLowerCase().includes(tu)
          || x.dong.some(l => l.wbsId === d.id && `${l.ma} ${l.ten}`.toLowerCase().includes(tu)))) return false;
        if (locMuc && x.muc.get(d.id) !== locMuc) return false;
        if (locNhom && !x.dong.some(l => l.wbsId === d.id && l.nhom === locNhom)) return false;
        const dong = x.dong.filter(l => l.wbsId === d.id);
        const boDau = (s: unknown) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
        const cWbs = boDau(cot.wbs.trim());
        const cMa = boDau(cot.ma.trim());
        const cTen = boDau(cot.ten.trim());
        const cDvt = boDau(cot.dvt.trim());
        const cKl = cot.kl.trim().toLowerCase();
        if (cWbs && !boDau(d.code).includes(cWbs)) return false;
        if (cMa && !boDau(x.maBOQ(d)).includes(cMa)) return false;
        if (cTen && !boDau(d.name).includes(cTen)) return false;
        if (cDvt && !boDau(d.unit).includes(cDvt)) return false;
        if (cKl) {
          const kl = Number(d.quantity) || 0;
          const klText = `${kl} ${kl.toLocaleString('vi-VN')}`.toLowerCase();
          if (!klText.includes(cKl)) return false;
        }
        if (cot.pb && !dong.some(l => l.nhom === cot.pb)) return false;
        if (cot.tt && x.muc.get(d.id) !== cot.tt) return false;
        if (cot.dh) {
          const con = dong.filter(l => !(x.ttDong.get(l.id)?.khoa.length || 0) && (!locNhom || l.nhom === locNhom));
          if (cot.dh === 'con' && !con.length) return false;
          if (cot.dh === 'het' && con.length > 0) return false;
        }
        return true;
      });
      return { ...x, dem, ds, dsGoc: x.ds, coCot };
    }).filter(x => x.ds.length > 0 || (x.coCot && x.dsGoc.length > 0)).sort((a, b) => a.ma.localeCompare(b.ma));
  }, [tatCa, tim, locMuc, locNhom, locCotTheoDA]);

  /** Đếm theo trạng thái trên toàn bộ dự án (trước khi lọc trạng thái) để hiện trên nút lọc */
  const demTong = useMemo(() => {
    const d: Record<MucWBS, number> = { chua: 0, cho_duyet: 0, dang: 0, xong: 0 };
    tatCa.forEach(x => x.muc.forEach(m => { d[m] += 1; }));
    return d;
  }, [tatCa]);

  /** Dòng phân rã có phiếu còn hiệu lực → khoá */
  const khoaDong = useMemo(() => {
    const m = new Map<string, string[]>();
    tatCa.forEach(x => x.ttDong.forEach((t, id) => { if (t.khoa.length) m.set(id, t.khoa); }));
    return m;
  }, [tatCa]);
  // Bỏ chọn dòng vừa bị khoá / đã xoá
  useEffect(() => {
    const con = new Set(dongScope.map(l => l.id));
    if (Object.keys(chonDong).some(id => chonDong[id] && (khoaDong.has(id) || !con.has(id))))
      setChonDong(p => Object.fromEntries(Object.entries(p).filter(([id]) => !khoaDong.has(id) && con.has(id))));
  }, [khoaDong, dongScope]); // eslint-disable-line react-hooks/exhaustive-deps
  const dsDongChon = useMemo(() => dongScope.filter(l => chonDong[l.id] && !khoaDong.has(l.id)), [dongScope, chonDong, khoaDong]);
  const demChon = (n: NhomScope) => dsDongChon.filter(l => l.nhom === n).length;

  /** Đề nghị cung ứng theo nhóm: các dòng đã chọn cùng nhóm, cùng một dự án */
  const moDeNghi = (nhom: NhomScope) => {
    setMenuCU(false);
    const ds = dsDongChon.filter(l => l.nhom === nhom);
    if (!ds.length) return showError(`Tích chọn các mục có ${TEN_NHOM_SCOPE[nhom].toLowerCase()} cần đề nghị.`, 'Chưa chọn dòng');
    const da = [...new Set(ds.map(l => l.projectCode))];
    if (da.length > 1) return showError(`Các dòng đang chọn thuộc ${da.length} dự án (${da.join(', ')}). Mỗi phiếu chỉ lập cho một dự án.`, 'Nhiều dự án');
    setLapCU({ nhom, dong: ds });
  };
  const xongLap = () => { setLapCU(null); setChonDong({}); };
  /** Dòng còn đặt được (chưa có phiếu còn hiệu lực), theo bộ lọc nhóm */
  const conDat = (ds: DongScope[]) => ds.filter(l => !khoaDong.has(l.id) && (!locNhom || l.nhom === locNhom));
  /** Đặt hàng cho một đầu mục / một nhóm gộp: một nhóm phân rã → mở form ngay; nhiều nhóm → chọn nhóm */
  const datHang = (key: string, ds: DongScope[], nhom?: NhomScope) => {
    const con = conDat(ds);
    const cacNhom = NHOM_SCOPE.filter(n => con.some(l => l.nhom === n));
    const n = nhom || (cacNhom.length === 1 ? cacNhom[0] : undefined);
    if (!n) { setMenuDat(m => (m === key ? null : key)); return; }
    setMenuDat(null);
    setLapCU({ nhom: n, dong: con.filter(l => l.nhom === n) });
  };
  /** Tích chọn cả đầu mục / nhóm gộp = chọn mọi dòng còn đặt được */
  const chonCa = (ds: DongScope[], bat: boolean) => setChonDong(p => ({ ...p, ...Object.fromEntries(conDat(ds).map(l => [l.id, bat])) }));
  /** Gom thủ công các mục đang tích chọn trong một dự án (tên / mã vật tư khác nhau nhưng đặt chung một dòng) */
  const tenToi = user?.displayName || user?.email || '';
  const lamGomThuCong = (tatCa: DongScope[], cacNhom: DongScope[][]) => {
    const ten = [...new Set(cacNhom.map(g => g[0].ten))];
    showConfirm({
      title: 'Gom thủ công',
      message: `Gom ${cacNhom.length} mục thành một dòng đặt hàng chung (cộng số lượng):\n• ${ten.join('\n• ')}\nKhi đặt hàng, các mục này hiện thành một dòng "Gộp" — chọn vật tư, NCC, đơn giá một lần.`,
      confirmLabel: 'Gom',
      onConfirm: async () => {
        try {
          const loi = await gomThuCong(cacNhom, tenToi, tatCa);
          if (loi) return showError(loi, 'Không gom được');
          setChonDong({});
          showSuccess(`Đã gom ${cacNhom.length} mục — xem ở chế độ "Gom mục trùng".`);
        } catch { showError('Không lưu được nhóm gom.'); }
      },
    });
  };
  const lamTachNhom = (g: DongScope[]) => showConfirm({
    title: 'Tách nhóm gom thủ công',
    message: `Tách ${g.length} dòng về như cũ (chỉ gom tự động khi trùng vật tư / công việc).`,
    confirmLabel: 'Tách',
    onConfirm: async () => {
      try { await tachGomThuCong(g); showSuccess('Đã tách nhóm.'); } catch { showError('Không tách được nhóm.'); }
    },
  });
  const daChonCa = (ds: DongScope[]) => { const c = conDat(ds); return c.length > 0 && c.every(l => chonDong[l.id]); };
  const NutDatHang: React.FC<{ k: string; ds: DongScope[]; nhan?: string; nho?: boolean }> = ({ k, ds, nhan, nho }) => {
    const con = conDat(ds);
    if (!ds.length) return null;
    if (!con.length) return nho ? null : <span className="text-[10px] font-black text-slate-400 whitespace-nowrap">Đã đề nghị</span>;
    const cacNhom = NHOM_SCOPE.filter(n => con.some(l => l.nhom === n));
    return (
      <div className="relative inline-block">
        {nho ? (
          <button onClick={() => datHang(k, ds)} data-dat-hang={k} title="Đặt hàng riêng dòng này"
            className="p-1.5 rounded-lg border border-indigo-600 text-indigo-600 hover:bg-indigo-100 cursor-pointer"><ShoppingCart size={12} /></button>
        ) : (
          <button onClick={() => datHang(k, ds)} data-dat-hang={k}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer whitespace-nowrap">
            <ShoppingCart size={12} /> {nhan || 'Đặt hàng'}{cacNhom.length > 1 && <ChevronDown size={12} />}
          </button>
        )}
        {menuDat === k && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setMenuDat(null)} />
            <div className="absolute right-0 mt-1 z-30 w-56 bg-white border border-slate-200 rounded-lg shadow-lg p-1">
              {cacNhom.map(n => (
                <button key={n} onClick={() => datHang(k, ds, n)} className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer flex items-center gap-2">
                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${MAU_NHOM_SCOPE[n]}`}>{NHAN_PHAN_BO[n]}</span>
                  Đề nghị {TEN_NHOM_SCOPE[n].toLowerCase()} ({con.filter(l => l.nhom === n).length})
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderTTDong = (dx: { ttDong: Map<string, TrangThaiWBS> }) => (l: DongScope) => {
    const t = dx.ttDong.get(l.id);
    return <OTrangThai tt={t} nhan={l.nhom === 'gia_cong' ? 'Gia công' : TEN_NHOM_SCOPE[l.nhom]} onMo={setMoDNVT} onMoTP={id => setMoTP({ id, n: Date.now() })} />;
  };

  const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const locCotCls = 'w-full px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <HardHat className="text-amber-600" size={24} /> Scope Thi Công
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Đầu mục đã phân bổ cho Công trường ở BOQ — bấm "Đặt hàng" từng mục, hoặc "Gom mục trùng" để cộng số lượng các mục cùng vật tư / công việc rồi đặt một lần
          </p>
        </div>
        <div className="flex items-center gap-3">
        {quyenLap && (
          <div className="relative">
            <button onClick={() => setMenuCU(x => !x)}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
              <ClipboardList size={14} /> Đề nghị cung ứng{dsDongChon.length > 0 ? ` (${dsDongChon.length})` : ''} <ChevronDown size={14} />
            </button>
            {menuCU && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuCU(false)} />
                <div className="absolute right-0 mt-1 z-30 w-80 bg-white border border-slate-200 rounded-lg shadow-lg p-1.5">
                  {([['vat_tu', Package, 'Công trường tự mua / chuyển Mua hàng xử lý'], ['nhan_cong', Users, 'Đội nhóm / công nhật: báo giá → duyệt → giao việc → nghiệm thu, quyết toán'], ['gia_cong', Hammer, 'Công trường tự mua / chuyển Mua hàng xử lý'], ['giao_khoan', Handshake, 'Thầu phụ khoán gọn: báo giá → duyệt → giao khoán → nghiệm thu, quyết toán']] as const).map(([n, Icon, mota]) => (
                    <button key={n} onClick={() => moDeNghi(n)} disabled={!demChon(n)}
                      className="w-full text-left flex items-start gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
                      <Icon size={16} className="text-indigo-600 mt-0.5 shrink-0" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-black text-slate-800">Đề nghị {TEN_NHOM_SCOPE[n].toLowerCase()} <span className="text-indigo-600">({demChon(n)})</span></span>
                        <span className="block text-[11px] text-slate-500">{mota}</span>
                      </span>
                    </button>
                  ))}
                  <p className="px-3 py-1.5 text-[10px] text-slate-400">Tích chọn các mục (hoặc nhóm mục trùng) ở bảng. Mỗi phiếu: một nhóm, một dự án; các dòng trùng vật tư / công việc được gom một dòng, cộng số lượng. Mục khác tên nhưng đặt chung: tích chọn rồi bấm "Gom thủ công".</p>
                </div>
              </>
            )}
          </div>
        )}
        </div>
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo mã dự án, mã WBS hoặc tên công việc…" className={`${inputCls} w-full pl-9`} />
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-1">Trạng thái WBS</span>
          {([['', 'Tất cả', Object.values(demTong).reduce((a, b) => a + b, 0)], ...(['chua', 'cho_duyet', 'dang', 'xong'] as MucWBS[]).map(k => [k, NHAN_MUC_WBS[k], demTong[k]])] as Array<[MucWBS | '', string, number]>).map(([k, ten, so]) => (
            <button key={k || 'all'} onClick={() => setLocMuc(k)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer border ${locMuc === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
              {ten} <span className={`ml-1 text-[11px] font-black ${locMuc === k ? 'text-indigo-700' : 'text-indigo-600'}`}>{so}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mr-1">Nhóm phân rã</span>
          {([['', 'Tất cả', dongScope.length], ...NHOM_SCOPE.map(n => [n, TEN_NHOM_SCOPE[n], dongScope.filter(l => l.nhom === n).length])] as Array<[NhomScope | '', string, number]>).map(([k, ten, so]) => (
            <button key={k || 'all'} onClick={() => setLocNhom(k)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer border ${locNhom === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
              {ten} <span className={`ml-1 text-[11px] font-black ${locNhom === k ? 'text-indigo-700' : 'text-indigo-600'}`}>{so}</span>
            </button>
          ))}
          {dsDongChon.length > 0 && (
            <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-600">
              Đã chọn {NHOM_SCOPE.filter(n => demChon(n)).map(n => `${demChon(n)} ${TEN_NHOM_SCOPE[n].toLowerCase()}`).join(' · ')}
              <button onClick={() => setChonDong({})} className="font-black text-indigo-600 hover:underline cursor-pointer">Bỏ chọn</button>
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
        </div>
      ) : theoDuAn.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
          <HardHat size={40} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có phần việc công trường</p>
          <p className="text-xs text-slate-500 mt-1">
            Vào Quản lý dự án · BOQ, phân bổ đầu mục cho bộ phận Công trường thì chúng hiện ở đây.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {theoDuAn.map(dx => {
            const gom = !!gomDA[dx.ma];
            // Dòng phân rã của các đầu mục đang hiện (theo bộ lọc) → gom theo vật tư / công việc trùng
            const idHien = new Set(dx.ds.map(d => d.id));
            const nhomGop = gomDongTrung(dx.dong.filter(l => idHien.has(l.wbsId) && (!locNhom || l.nhom === locNhom)))
              .sort((a, b) => b.length - a.length);
            const soTrung = nhomGop.filter(g => g.length > 1).length;
            // Gom thủ công: các nhóm (theo khoá gom hiện tại) có dòng đang tích chọn
            const nhomTatCa = gomDongTrung(dx.dong);
            const nhomChon = nhomTatCa.filter(g => g.some(l => chonDong[l.id] && !khoaDong.has(l.id)));
            /** Dòng → các dòng đặt chung (gom tự động khi trùng, hoặc gom thủ công) */
            const nhomCua = new Map<string, DongScope[]>();
            nhomTatCa.forEach(g => g.forEach(l => nhomCua.set(l.id, g)));
            const coXo = dx.ds.some(d => dx.dong.some(l => l.wbsId === d.id));
            const xoHet = coXo && dx.ds.every(d => !dx.dong.some(l => l.wbsId === d.id) || moRong[d.id]);
            const locCot = locCotCua(dx.ma);
            const coLocCot = coLocCotCua(dx.ma);
            const dangLoc = !!tim.trim() || !!locMuc || !!locNhom || coLocCot;
            const moDA = !!moTheoDuAn[dx.ma] || dangLoc;
            return (
              <div key={dx.ma} className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden" data-scope-da={dx.ma} data-mo-da={moDA ? 1 : undefined}>
                <div className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-100 transition-colors ${moDA ? 'border-b border-slate-200' : ''}`}
                  onClick={() => setMoTheoDuAn(p => ({ ...p, [dx.ma]: !moDA }))}>
                  <div className="min-w-0 flex items-center gap-2">
                    {moDA ? <ChevronDown size={16} className="text-slate-500 shrink-0" /> : <ChevronRight size={16} className="text-slate-500 shrink-0" />}
                    <div className="min-w-0">
                      <span className="text-sm font-black text-indigo-700">{dx.ma}</span>
                      <span className="text-xs font-bold text-slate-700 ml-2 truncate">{dx.ten}</span>
                      <span className="inline-flex flex-wrap gap-1.5 ml-3 align-middle">
                        {(['cho_duyet', 'dang', 'xong', 'chua'] as MucWBS[]).filter(k => dx.dem[k] > 0).map(k => (
                          <span key={k} className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${MAU_MUC_WBS[k]}`}>{dx.dem[k]} {NHAN_MUC_WBS[k].toLowerCase()}</span>
                        ))}
                        <span className="text-[10px] font-bold text-slate-400">{dx.ds.length} hạng mục</span>
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
                  {!gom && coXo && (
                    <button onClick={() => setMoRong(p => ({ ...p, ...Object.fromEntries(dx.ds.map(d => [d.id, !xoHet])) }))} data-xo-het={dx.ma}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer text-slate-600 hover:bg-slate-100">
                      {xoHet ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {xoHet ? 'Thu gọn' : 'Xổ tất cả'}
                    </button>
                  )}
                  {quyenLap && nhomChon.length > 0 && (
                    <NutDatHang k={`chon:${dx.ma}`} ds={nhomChon.flatMap(g => g.filter(l => chonDong[l.id]))}
                      nhan={`Đặt hàng ${nhomChon.flatMap(g => g.filter(l => chonDong[l.id] && !khoaDong.has(l.id))).length} dòng đã chọn`} />
                  )}
                  {quyenLap && nhomChon.length >= 2 && (
                    <button onClick={() => lamGomThuCong(dx.dong, nhomChon)} data-gom-thu-cong={dx.ma}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer bg-violet-600 text-white hover:bg-violet-700">
                      <Group size={14} /> {`Gom thủ công (${nhomChon.length} mục)`}
                    </button>
                  )}
                  <button onClick={() => setGomDA(p => ({ ...p, [dx.ma]: !gom }))} data-gom-trung={dx.ma}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer shrink-0 ${gom ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'border border-emerald-600 text-emerald-700 hover:bg-emerald-100'}`}>
                    <Combine size={14} /> {gom ? 'Xem theo mục WBS' : `Gom mục trùng${soTrung ? ` (${soTrung})` : ''}`}
                  </button>
                  </div>
                </div>
                {moDA && <div className="overflow-x-auto">
                  {gom ? (
                    <table className="min-w-full text-left">
                      <thead className="bg-slate-100 text-[9px] font-black text-slate-500 uppercase tracking-widest">
                        <tr>
                          <th className="px-3 py-2 w-10"></th>
                          <th className="px-3 py-2">Nhóm</th>
                          <th className="px-3 py-2">Vật tư / công việc</th>
                          <th className="px-3 py-2">ĐVT</th>
                          <th className="px-3 py-2">Các mục WBS</th>
                          <th className="px-3 py-2 text-right">Tổng số lượng</th>
                          <th className="px-3 py-2">Trạng thái</th>
                          <th className="px-3 py-2 text-right">Đặt hàng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {nhomGop.map(g => {
                          const l = g[0];
                          const k = `gop:${khoaGopDong(l)}`;
                          const con = conDat(g);
                          const tong = g.reduce((a, x) => a + (Number(x.khoiLuong) || 0), 0);
                          const tongCon = con.reduce((a, x) => a + (Number(x.khoiLuong) || 0), 0);
                          return (
                            <tr key={k} className="hover:bg-slate-100" data-nhom-gop={g.length} data-gop-tc={l.gopThuCong ? 1 : undefined}>
                              <td className="px-3 py-2">
                                {con.length > 0 && quyenLap && <input type="checkbox" checked={daChonCa(g)} onChange={e => chonCa(g, e.target.checked)} className="cursor-pointer" />}
                              </td>
                              <td className="px-3 py-2"><span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${MAU_NHOM_SCOPE[l.nhom]}`}>{NHAN_PHAN_BO[l.nhom]}</span></td>
                              <td className="px-3 py-2">
                                {l.gopThuCong
                                  ? [...new Set(g.map(x => x.ten))].map(t => <div key={t} className="text-xs font-bold text-slate-800">{t}</div>)
                                  : <div className="text-xs font-bold text-slate-800">{l.ten}</div>}
                                {(l.materialCode || l.quyCach) && <div className="text-[10px] text-slate-500">{[l.materialCode, l.quyCach, l.tenThuongHieu].filter(Boolean).join(' · ')}</div>}
                                {l.gopThuCong ? (
                                  <span className="inline-flex items-center gap-1.5 mt-0.5">
                                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-violet-100 text-violet-700" title={l.gopThuCongBoi ? `Gom bởi ${l.gopThuCongBoi}` : ''}>{`Gom thủ công · ${g.length} mục`}</span>
                                    {quyenLap && <button onClick={() => lamTachNhom(g)} data-tach-nhom className="flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"><Ungroup size={12} /> Tách</button>}
                                  </span>
                                ) : g.length > 1 && <span className="inline-block mt-0.5 text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-700">Trùng {g.length} mục</span>}
                              </td>
                              <td className="px-3 py-2 text-xs text-slate-500">{l.dvt || '—'}</td>
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap gap-1 max-w-[340px]">
                                  {g.map(x => (
                                    <span key={x.id} title={`${x.ma} · ${x.congViec}${khoaDong.has(x.id) ? ` · đã đề nghị: ${khoaDong.get(x.id)!.join(', ')}` : ''}`}
                                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-lg ${khoaDong.has(x.id) ? 'bg-slate-100 text-slate-400 line-through' : 'bg-indigo-100 text-indigo-700'}`}>
                                      {x.wbsCode}: {(Number(x.khoiLuong) || 0).toLocaleString('vi-VN')}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right">
                                <div className="text-xs font-black text-slate-800">{tong.toLocaleString('vi-VN', { maximumFractionDigits: 3 })}</div>
                                {tongCon > 0 && tongCon !== tong && <div className="text-[10px] font-bold text-indigo-600">{`còn đặt ${tongCon.toLocaleString('vi-VN', { maximumFractionDigits: 3 })}`}</div>}
                              </td>
                              <td className="px-3 py-2">
                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${con.length === g.length ? MAU_MUC_WBS.chua : con.length ? MAU_MUC_WBS.dang : MAU_MUC_WBS.xong}`}>{g.length - con.length}/{g.length} dòng đã đề nghị</span>
                              </td>
                              <td className="px-3 py-2 text-right">{quyenLap && <NutDatHang k={k} ds={g} />}</td>
                            </tr>
                          );
                        })}
                        {!nhomGop.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-[11px] text-slate-400">Chưa có dòng phân bổ nào — phân bổ Vật tư · Nhân công · Gia công · Giao khoán ở BOQ.</td></tr>}
                      </tbody>
                    </table>
                  ) : (
                  <table className="min-w-full text-left">
                    <thead className="bg-slate-100 text-[9px] font-black text-slate-500 uppercase tracking-widest">
                      <tr>
                        <th className="px-3 py-2 w-10"></th>
                        <th className="px-3 py-2">Mã WBS</th>
                        <th className="px-3 py-2">Mã hạng mục</th>
                        <th className="px-3 py-2">Tên công việc</th>
                        <th className="px-3 py-2">ĐVT</th>
                        <th className="px-3 py-2 text-right">Khối lượng</th>
                        <th className="px-3 py-2">Phân bổ</th>
                        <th className="px-3 py-2 min-w-[240px]">Trạng thái</th>
                        {xemGiaTri && <th className="px-3 py-2 text-right">Đơn giá</th>}
                        {xemGiaTri && <th className="px-3 py-2 text-right">Thành tiền</th>}
                        <th className="px-3 py-2 text-right">Đặt hàng</th>
                      </tr>
                      <tr className="bg-slate-100 border-t border-slate-200">
                        <th className="px-2 py-1.5 align-middle">
                          {coLocCot && (
                            <button onClick={() => xoaLocCot(dx.ma)} title="Xóa lọc cột" className="p-1 rounded-lg text-slate-500 hover:bg-red-100 hover:text-red-600 cursor-pointer">
                              <X size={12} />
                            </button>
                          )}
                        </th>
                        <th className="px-2 py-1.5">
                          <input value={locCot.wbs} onChange={e => datLocCot(dx.ma, { wbs: e.target.value })} placeholder="Lọc mã WBS…" className={locCotCls} />
                        </th>
                        <th className="px-2 py-1.5">
                          <input value={locCot.ma} onChange={e => datLocCot(dx.ma, { ma: e.target.value })} placeholder="Lọc mã hạng mục…" className={locCotCls} />
                        </th>
                        <th className="px-2 py-1.5">
                          <input value={locCot.ten} onChange={e => datLocCot(dx.ma, { ten: e.target.value })} placeholder="Lọc tên công việc…" className={locCotCls} />
                        </th>
                        <th className="px-2 py-1.5">
                          <input value={locCot.dvt} onChange={e => datLocCot(dx.ma, { dvt: e.target.value })} placeholder="ĐVT…" className={locCotCls} />
                        </th>
                        <th className="px-2 py-1.5">
                          <input value={locCot.kl} onChange={e => datLocCot(dx.ma, { kl: e.target.value })} placeholder="Khối lượng…" className={locCotCls} />
                        </th>
                        <th className="px-2 py-1.5">
                          <select value={locCot.pb} onChange={e => datLocCot(dx.ma, { pb: e.target.value as NhomScope | '' })} className={locCotCls}>
                            <option value="">Tất cả nhóm</option>
                            {NHOM_SCOPE.map(n => <option key={n} value={n}>{NHAN_PHAN_BO[n]} — {TEN_NHOM_SCOPE[n]}</option>)}
                          </select>
                        </th>
                        <th className="px-2 py-1.5">
                          <select value={locCot.tt} onChange={e => datLocCot(dx.ma, { tt: e.target.value as MucWBS | '' })} className={locCotCls}>
                            <option value="">Tất cả trạng thái</option>
                            {(['chua', 'cho_duyet', 'dang', 'xong'] as MucWBS[]).map(k => <option key={k} value={k}>{NHAN_MUC_WBS[k]}</option>)}
                          </select>
                        </th>
                        {xemGiaTri && <th className="px-2 py-1.5" />}
                        {xemGiaTri && <th className="px-2 py-1.5" />}
                        <th className="px-2 py-1.5">
                          <select value={locCot.dh} onChange={e => datLocCot(dx.ma, { dh: e.target.value as '' | 'con' | 'het' })} className={locCotCls}>
                            <option value="">Tất cả</option>
                            <option value="con">Còn đặt được</option>
                            <option value="het">Đã đề nghị</option>
                          </select>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dx.ds.length === 0 && (
                        <tr>
                          <td colSpan={9 + (xemGiaTri ? 2 : 0)} className="px-3 py-6 text-center text-[11px] text-slate-400">
                            Không có hạng mục phù hợp bộ lọc cột — bấm nút X ở cột Mã WBS để xoá lọc.
                          </td>
                        </tr>
                      )}
                      {dx.ds.map(d => {
                        const dong = dx.dong.filter(l => l.wbsId === d.id);
                        const ttCha = dx.tt.get(d.id);
                        const muc = dx.muc.get(d.id) || 'chua';
                        const daDN = dong.filter(l => (dx.ttDong.get(l.id)?.the.length || 0) > 0).length;
                        const coPhieu = dong.filter(l => (dx.ttDong.get(l.id)?.the.length || 0) > 0);
                        const mo = !!moRong[d.id] && dong.length > 0;
                        const dongHien = dong.filter(l => !locNhom || l.nhom === locNhom);
                        return (
                          <React.Fragment key={d.id}>
                          <tr className={`hover:bg-slate-100 ${mo ? 'bg-slate-100' : ''}`} data-wbs={d.code}>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1.5">
                                {dong.length > 0
                                  ? <button onClick={() => setMoRong(p => ({ ...p, [d.id]: !p[d.id] }))} data-xo={d.code} title="Xem các dòng phân bổ" className="text-slate-500 hover:text-indigo-600 cursor-pointer">{mo ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
                                  : <span className="w-[14px]" />}
                                {quyenLap && conDat(dong).length > 0 && <input type="checkbox" checked={daChonCa(dong)} onChange={e => chonCa(dong, e.target.checked)} className="cursor-pointer" />}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-xs font-black text-slate-700">{d.code}</td>
                            <td className="px-3 py-2 text-[11px] font-mono text-indigo-600">{dx.maBOQ(d)}</td>
                            <td className="px-3 py-2 text-xs text-slate-700">{d.name}</td>
                            <td className="px-3 py-2 text-xs text-slate-500">{d.unit || '—'}</td>
                            <td className="px-3 py-2 text-xs text-right font-black text-slate-800">{d.quantity || 0}</td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap gap-1">
                                {NHOM_SCOPE.filter(n => dong.some(l => l.nhom === n)).map(n => {
                                  const so = dong.filter(l => l.nhom === n).length;
                                  return <span key={n} title={TEN_NHOM_SCOPE[n]} className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${MAU_NHOM_SCOPE[n]}`}>{NHAN_PHAN_BO[n]}{so > 1 ? ` ${so}` : ''}</span>;
                                })}
                                {dong.some(l => l.gopThuCong) && <span title="Đặt hàng chung với mục khác (gom thủ công)" className="text-[10px] font-black px-1.5 py-0.5 rounded-lg bg-violet-100 text-violet-700">Gom</span>}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              {ttCha && ttCha.the.length > 0 && <OTrangThai tt={ttCha} unit={d.unit} onMo={setMoDNVT} onMoTP={id => setMoTP({ id, n: Date.now() })} />}
                              {!mo && coPhieu.map(l => <div key={l.id}>{renderTTDong(dx)(l)}</div>)}
                              {dong.length > 0 ? (dong.length > coPhieu.length &&
                                <span className={`inline-block mt-0.5 text-[10px] font-black px-2 py-0.5 rounded-lg ${MAU_MUC_WBS[muc]}`}>{NHAN_MUC_WBS[muc]} · {daDN}/{dong.length} dòng đã đề nghị</span>
                              ) : !(ttCha && ttCha.the.length) && <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${MAU_MUC_WBS.chua}`}>Chưa phân bổ</span>}
                            </td>
                            {xemGiaTri && <td className="px-3 py-2 text-xs text-right text-slate-600">{tienVN(d.unitPrice || 0)}</td>}
                            {xemGiaTri && <td className="px-3 py-2 text-xs text-right font-black text-indigo-700">{tienVN(thanhTien(d))}</td>}
                            <td className="px-3 py-2 text-right">{quyenLap && <NutDatHang k={d.id} ds={dong} />}</td>
                          </tr>
                          {mo && (
                            <tr data-xo-dong={d.code}>
                              <td colSpan={xemGiaTri ? 11 : 9} className="pl-10 pr-3 pb-3 pt-1 bg-slate-100">
                                <table className="w-full table-fixed text-left bg-white rounded-lg border border-slate-200 overflow-hidden">
                                  <colgroup>
                                    <col className="w-9" /><col className="w-28" /><col /><col className="w-16" /><col className="w-20" /><col className="w-36" /><col className="w-80" /><col className="w-14" />
                                  </colgroup>
                                  <tbody className="divide-y divide-slate-100">
                                    {dongHien.map(l => {
                                      const khoa = khoaDong.has(l.id);
                                      const ban = (nhomCua.get(l.id) || []).filter(x => x.id !== l.id);
                                      const coPhieuDong = (dx.ttDong.get(l.id)?.the.length || 0) > 0;
                                      return (
                                        <tr key={l.id} className="hover:bg-slate-100" data-dong={l.ma}>
                                          <td className="px-3 py-1.5">
                                            {quyenLap && !khoa && <input type="checkbox" checked={!!chonDong[l.id]} onChange={e => setChonDong(p => ({ ...p, [l.id]: e.target.checked }))} className="cursor-pointer" />}
                                          </td>
                                          <td className="px-2 py-1.5 whitespace-nowrap">
                                            <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${MAU_NHOM_SCOPE[l.nhom]}`}>{NHAN_PHAN_BO[l.nhom]}</span>
                                            <span className="ml-1.5 text-[10px] font-mono text-slate-500">{l.ma.split('-').pop()}</span>
                                          </td>
                                          <td className="px-2 py-1.5">
                                            <div className="text-xs text-slate-800">{l.ten}</div>
                                            {(l.materialCode || l.quyCach) && <div className="text-[10px] text-slate-500">{[l.materialCode, l.quyCach, l.tenThuongHieu].filter(Boolean).join(' · ')}</div>}
                                          </td>
                                          <td className="px-2 py-1.5 text-xs text-slate-500">{l.dvt || '—'}</td>
                                          <td className="px-2 py-1.5 text-xs text-right font-bold text-slate-800">{(Number(l.khoiLuong) || 0).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}</td>
                                          <td className="px-2 py-1.5">
                                            {ban.length > 0 && (
                                              <span title={ban.map(x => `${x.wbsCode} · ${x.ten} · ${(Number(x.khoiLuong) || 0).toLocaleString('vi-VN')} ${x.dvt}`).join('\n')}
                                                className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg ${l.gopThuCong ? 'bg-violet-100 text-violet-700' : 'bg-emerald-100 text-emerald-700'}`}>
                                                {l.gopThuCong ? `Gom với ${ban.map(x => x.wbsCode).join(', ')}` : `Trùng với ${ban.map(x => x.wbsCode).join(', ')}`}
                                              </span>
                                            )}
                                          </td>
                                          <td className="px-2 py-1.5">
                                            {coPhieuDong ? renderTTDong(dx)(l) : <span className="text-[10px] font-bold text-slate-400">Chưa đề nghị</span>}
                                          </td>
                                          <td className="px-3 py-1.5 text-right">{quyenLap && <NutDatHang k={`d:${l.id}`} ds={[l]} nho />}</td>
                                        </tr>
                                      );
                                    })}
                                    {!dongHien.length && <tr><td colSpan={8} className="px-3 py-3 text-center text-[11px] text-slate-400">Không có dòng thuộc nhóm đang lọc.</td></tr>}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    {xemGiaTri && (
                      <tfoot>
                        <tr className="bg-slate-100 border-t border-slate-200">
                          <td className="px-3 py-2" colSpan={8}>
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                              Tổng giá trị phần việc công trường
                            </span>
                          </td>
                          <td className="px-3 py-2" />
                          <td className="px-3 py-2 text-xs text-right font-black text-indigo-700 whitespace-nowrap">
                            {tienVN(dx.ds.reduce((a, b) => a + thanhTien(b), 0))} đ
                          </td>
                          <td className="px-3 py-2" />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                  )}
                </div>}
              </div>
            );
          })}
        </div>
      )}

      {/* ĐNVT / cung ứng công trường tự mua: không qua Mua hàng — duyệt, đặt hàng, thanh toán (Kế toán lập phiếu chi), giao nhận ở đây */}
      {(() => {
        // ĐNVT / gia công công trường: tự mua và chuyển Mua hàng xử lý (không hiện ở màn Đề nghị vật tư của Xưởng)
        const tuMua = dnvt.filter(x => (x.loaiDN || x.nguon === 'thi_cong' || x.nguon === 'wbs_cong_truong') && duAn.some(p => p.code === x.projectCode))
          .sort((a, b) => String(b.soPhieu).localeCompare(String(a.soPhieu), undefined, { numeric: true }));
        if (!tuMua.length) return null;
        const nhan = (x: any): [string, string] => {
          if (x.status === 'cho_qlda') return ['Chờ Trưởng BP duyệt', 'bg-amber-100 text-amber-700'];
          if (x.status === 'cho_ceo') return ['Chờ CEO duyệt', 'bg-orange-100 text-orange-700'];
          if (x.status === 'rejected') return ['Bị từ chối', 'bg-rose-100 text-rose-700'];
          if (!(x.tuMua || x.loaiDN === 'cong_truong_mua')) {
            // Chuyển Mua hàng xử lý: kho cấp phần có sẵn, phần thiếu sang Đề nghị mua hàng
            const phaiMua = (x.items || []).filter((i: any) => Number(i.phaiMua) > 0);
            const maMH = new Set(dnmh.filter(r => r.projectCode === x.projectCode && r.status !== 'rejected').flatMap((r: any) => (r.items || []).map((i: any) => String(i.materialCode || '').toUpperCase())));
            if (x.status === 'pending') return ['Chờ duyệt', 'bg-amber-100 text-amber-700'];
            if (!phaiMua.length) return ['Kho đã cấp đủ', 'bg-emerald-100 text-emerald-700'];
            const da = phaiMua.filter((i: any) => maMH.has(String(i.materialCode || '').toUpperCase())).length;
            return da < phaiMua.length ? [`Mua hàng xử lý · đã lập ĐNMH ${da}/${phaiMua.length} mã`, 'bg-sky-100 text-sky-700'] : ['Mua hàng xử lý · đã lập ĐNMH', 'bg-indigo-100 text-indigo-700'];
          }
          const dh: any[] = x.donHang || [];
          if (!dh.length) return [(x.soDNTT || []).length ? 'Đã duyệt · quy trình cũ' : 'Đã duyệt · chờ thực hiện HĐ', 'bg-sky-100 text-sky-700'];
          const ky = dh.filter(d => d.hopDong?.hieuLuc).length;
          if (ky < dh.length) return [`Thực hiện HĐ · đã ký ${ky}/${dh.length}`, 'bg-amber-100 text-amber-700'];
          const n = dh.filter(d => d.giaoNhan).length;
          return n === dh.length ? ['Đã giao nhận hàng hoá', 'bg-emerald-100 text-emerald-700'] : [`Đang thực hiện HĐ · giao nhận ${n}/${dh.length}`, 'bg-indigo-100 text-indigo-700'];
        };
        return (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 flex-wrap">
              <ClipboardList size={15} className="text-indigo-600" />
              <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Đề nghị vật tư / gia công công trường ({tuMua.length})</span>
              <span className="ml-auto text-[10px] text-slate-500">Tự mua: Trưởng BP → CEO → thực hiện hợp đồng → tạm ứng / thanh toán → giao nhận · Chuyển Mua hàng: Trưởng BP → CEO → Mua hàng xử lý</span>
            </div>
            <div className="divide-y divide-slate-200">
              {tuMua.map(x => {
                const [t, cls] = nhan(x);
                const cho = dntt.filter(d => d.supplyRequestId === x.id && (d.status === 'ceo_ok' || d.status === 'scheduled')).length;
                return (
                  <button key={x.id} onClick={() => setMoDNVT(x.id)} className="w-full text-left px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 hover:bg-slate-100 cursor-pointer">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-slate-800">{x.soPhieu}</span>
                        <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{x.projectCode}</span>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${x.loaiDN === 'cong_truong_mua' || x.tuMua ? 'bg-sky-100 text-sky-700' : 'bg-violet-100 text-violet-700'}`}>{x.loaiDN === 'cong_truong_mua' || x.tuMua ? 'Tự mua' : 'Chuyển Mua hàng'}{x.nhomCU === 'gia_cong' ? ' · gia công' : ''}</span>
                        <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${cls}`}>{t}</span>
                        {cho > 0 && <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{cho} ĐNTT Kế toán chờ chi</span>}
                      </div>
                      <div className="text-xs text-slate-500 mt-1">{(x.items || []).length} dòng · {[...new Set((x.items || []).map((i: any) => (i.nccTen || '').trim()).filter(Boolean))].join(', ') || '—'}{(x.donHang || []).length ? ` · ${(x.donHang || []).map((d: any) => d.soDH).join(', ')}` : ''} · {x.createdByName || ''}</div>
                    </div>
                    {Number(x.tongTien) > 0 && <div className="text-sm font-black text-slate-800 shrink-0">{tienVN(Number(x.tongTien) || 0)} đ</div>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      <DanhSachThauPhu quyenLap={quyenLap} yeuCauMo={moTP} />
      <DanhSachThauPhu quyenLap={quyenLap} yeuCauMo={moTP} nhom="cung_ung" anKhiTrong />

      {lapCU && laNhomThauPhu(lapCU.nhom) && (
        <FormLapThauPhu projectCode={lapCU.dong[0].projectCode} projectName={duAn.find(p => p.code === lapCU.dong[0].projectCode)?.name || lapCU.dong[0].projectCode}
          dauMuc={lapCU.dong.map(l => ({ maBOQ: l.ma, wbsCode: l.wbsCode, name: l.ten, unit: l.dvt, quantity: Number(l.khoiLuong) || 0, ghiChu: l.ghiChu || '', scopeLineId: l.id, wbsId: l.wbsId, congViec: l.congViec, gopKey: khoaGopDong(l) }))}
          nhomCU={lapCU.nhom === 'giao_khoan' ? 'giao_khoan' : 'nhan_cong'}
          onClose={() => setLapCU(null)} onXong={xongLap} />
      )}

      {moDNVT && (() => {
        const dn = dnvt.find(x => x.id === moDNVT);
        if (!dn) return null;
        const klWbs = new Map<string, { kl: number; unit?: string }>([
          ...boq.filter(b => b.projectCode === dn.projectCode).map(b => [b.id, { kl: Number(b.quantity) || 0, unit: b.unit }] as [string, { kl: number; unit?: string }]),
          ...dongScope.filter(l => l.projectCode === dn.projectCode).map(l => [l.id, { kl: Number(l.khoiLuong) || 0, unit: l.dvt }] as [string, { kl: number; unit?: string }]),
        ]);
        return (
          <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
            <div className="absolute inset-0 bg-slate-900/60" onClick={() => setMoDNVT(null)} />
            <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
              <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
                <div>
                  <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">{dn.soPhieu}</h2>
                  <p className="text-[10px] text-slate-500 mt-0.5 font-bold">{dn.nhomCU === 'gia_cong' ? 'Đề nghị đồ gia công' : 'Đề nghị vật tư'} · {dn.projectCode} · người lập {dn.createdByName || '—'}</p>
                </div>
                <div className="flex items-center gap-2">
                  {xoaDNVTDuoc(dn) && (
                    <button onClick={() => xoaDNVT(dn)} className="flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase cursor-pointer hover:bg-rose-100"><Trash2 size={13} /> Xoá phiếu</button>
                  )}
                  <button onClick={() => setMoDNVT(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
                </div>
              </div>
              <div className="p-5">
                <ChiTietDNVTCongTruong dn={dn} klWbs={klWbs} />
              </div>
            </div>
          </div>
        );
      })()}

      {lapCU && !laNhomThauPhu(lapCU.nhom) && (
        <FormDNVTTheoWBS projectCode={lapCU.dong[0].projectCode} projectName={duAn.find(p => p.code === lapCU.dong[0].projectCode)?.name || lapCU.dong[0].projectCode}
          items={[]} dongScope={lapCU.dong} nhomCU={lapCU.nhom === 'gia_cong' ? 'gia_cong' : 'vat_tu'} nguon="thi_cong"
          tieuDe={lapCU.nhom === 'gia_cong' ? 'Đề nghị đồ gia công' : 'Đề nghị vật tư'}
          onClose={() => setLapCU(null)} onXong={xongLap} />
      )}
    </div>
  );
};

export default ConstructionScopeScreen;
