/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Activity, ChevronLeft, Factory, HardHat, History, Loader2, RefreshCw, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { sapXepDuAnTheoNgayTao } from '../lib/duAnCu';
import { capCuaMa, sapXepWbs, tienVN, timBoPhan } from '../lib/projectCodes';
import { duocXemGiaTri } from '../lib/quyenGiaTri';
import { ProjectEntry, getModuleInstances } from '../types';

/**
 * TIẾN ĐỘ THI CÔNG THEO ĐẦU MỤC BOQ
 *
 * Mỗi đầu mục công việc trong BOQ là một dòng theo dõi:
 *  - Đầu mục của Công trường và Mua hàng: công trường nhập khối lượng hoàn thành
 *    hằng ngày, phần trăm tự tính trên khối lượng hợp đồng, mỗi ngày ghi một mốc.
 *  - Đầu mục của Nhà máy: lấy thẳng tỷ lệ hoàn thành từ dữ liệu sản xuất, không nhập tay.
 *  - Mục cha tự cộng từ các mục con, trọng số theo giá trị của từng mục.
 */

interface DongBOQ {
  id: string;
  projectCode: string;
  code: string;
  name: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  boPhan?: string;
}

interface MocTienDo {
  ngay: string;
  /** 'ngay' hoặc 'tuan' — kỳ ghi nhận */
  ky?: string;
  /** Khối lượng làm được trong kỳ */
  phatSinh?: number;
  /** Luỹ kế sau kỳ này */
  khoiLuong?: number;
  tienDo: number;
  nguoi: string;
}

interface GhiNhan {
  id: string;
  projectCode: string;
  maWBS: string;
  khoiLuong?: number;
  tienDo?: number;
  ghiChu?: string;
  capNhatNgay?: string;
  nguoiCapNhat?: string;
  lichSu?: MocTienDo[];
}

interface MucTienDo extends DongBOQ {
  cap: number;
  laLa: boolean;
  tuSanXuat: boolean;
  giaTri: number;
  klHopDong: number;
  klHoanThanh: number;
  tienDo: number;
  ghiChu: string;
  capNhatNgay: string;
  nguoiCapNhat: string;
  lichSu: MocTienDo[];
}

const lamTron = (n: number) => Math.round(n * 100) / 100;

const ConstructionProgressScreen: React.FC<{ projectEntries?: ProjectEntry[] }> = ({ projectEntries = [] }) => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const quyenCapNhat = roles.some(r => ['admin', 'mod_x1', 'mod_x2'].includes(r));
  const xemGiaTri = duocXemGiaTri(roles);

  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [boq, setBoq] = useState<DongBOQ[]>([]);
  const [ghi, setGhi] = useState<GhiNhan[]>([]);
  const [loading, setLoading] = useState(true);
  const [maDuAn, setMaDuAn] = useState('');
  const [dangLuu, setDangLuu] = useState('');
  const [xemLichSu, setXemLichSu] = useState<MucTienDo | null>(null);
  /** Bảng nhập khối lượng theo kỳ */
  const [showNhap, setShowNhap] = useState(false);
  const [kyLoai, setKyLoai] = useState<'ngay' | 'tuan'>('ngay');
  const [kyNgay, setKyNgay] = useState(new Date().toISOString().slice(0, 10));
  const [cheDoNhap, setCheDoNhap] = useState<'phat_sinh' | 'luy_ke'>('phat_sinh');
  const [soNhap, setSoNhap] = useState<Record<string, string>>({});
  const [ghiChuNhap, setGhiChuNhap] = useState<Record<string, string>>({});

  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'projectConfigs'), snap => {
      const ds = sapXepDuAnTheoNgayTao(snap.docs
        .map(d => d.data() as any)
        .filter(d => d.projectCode && !d.isCompleted)
        .map(d => ({ code: d.projectCode, name: d.projectName || d.projectCode, createdAt: d.createdAt })));
      setDuAn(ds);
    }, err => console.error('Lỗi tải dự án:', err));

    const u2 = onSnapshot(collection(db, 'projectBOQ'), snap => {
      setBoq(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      setLoading(false);
    }, err => { console.error('Lỗi tải BOQ:', err); setLoading(false); });

    const u3 = onSnapshot(collection(db, 'constructionProgress'), snap => {
      setGhi(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    }, err => console.error('Lỗi tải tiến độ:', err));

    return () => { u1(); u2(); u3(); };
  }, []);

  /** Tỷ lệ hoàn thành khâu sản xuất của từng dự án, đếm theo cấu kiện đã đóng gói hoặc đã giao */
  const sanXuatTheoDuAn = useMemo(() => {
    const m: Record<string, { tong: number; xong: number; phanTram: number }> = {};
    projectEntries.forEach(e => {
      const ma = String(e.projectCode || '');
      if (!ma) return;
      if (!m[ma]) m[ma] = { tong: 0, xong: 0, phanTram: 0 };
      const inst = getModuleInstances(e);
      if (inst.length === 0) { m[ma].tong += Number(e.quantity) || 0; return; }
      m[ma].tong += inst.length;
      m[ma].xong += inst.filter((i: any) => i.packStatus === 'packed' || i.delivered).length;
    });
    Object.values(m).forEach(x => { x.phanTram = x.tong > 0 ? Math.round((x.xong / x.tong) * 100) : 0; });
    return m;
  }, [projectEntries]);

  const tienDoSanXuat = sanXuatTheoDuAn[maDuAn] || { tong: 0, xong: 0, phanTram: 0 };

  /** Dựng cây đầu mục kèm tiến độ: lá tính trực tiếp, cha cộng từ con */
  const danhSach = useMemo<MucTienDo[]>(() => {
    const cua = sapXepWbs(boq.filter(d => d.projectCode === maDuAn));
    const laLaCua = (ma: string) => !cua.some(x => x.code !== ma && x.code.startsWith(`${ma}.`));

    const la: Record<string, MucTienDo> = {};
    const dsMuc: MucTienDo[] = cua.map(d => {
      const laLa = laLaCua(d.code);
      const klHopDong = Number(d.quantity) || 0;
      const giaTri = klHopDong * (Number(d.unitPrice) || 0);
      const g = ghi.find(x => x.projectCode === maDuAn && x.maWBS === d.code);
      const tuSanXuat = laLa && d.boPhan === 'nha_may';

      let klHoanThanh = 0;
      let tienDo = 0;
      if (laLa) {
        if (tuSanXuat) {
          tienDo = tienDoSanXuat.phanTram;
          klHoanThanh = lamTron((klHopDong * tienDo) / 100);
        } else if (typeof g?.khoiLuong === 'number') {
          klHoanThanh = g.khoiLuong;
          tienDo = klHopDong > 0 ? Math.round((klHoanThanh / klHopDong) * 100) : 0;
        } else if (typeof g?.tienDo === 'number') {
          tienDo = g.tienDo;
          klHoanThanh = lamTron((klHopDong * tienDo) / 100);
        }
      }

      const muc: MucTienDo = {
        ...d,
        cap: capCuaMa(d.code),
        laLa,
        tuSanXuat,
        giaTri,
        klHopDong,
        klHoanThanh,
        tienDo: Math.max(0, Math.min(100, tienDo)),
        ghiChu: g?.ghiChu || '',
        capNhatNgay: tuSanXuat ? '' : (g?.capNhatNgay || ''),
        nguoiCapNhat: tuSanXuat ? '' : (g?.nguoiCapNhat || ''),
        lichSu: g?.lichSu || [],
      };
      if (laLa) la[d.code] = muc;
      return muc;
    });

    // Mục cha: cộng giá trị và tiến độ từ các lá nằm dưới nó
    dsMuc.forEach(m => {
      if (m.laLa) return;
      const conLa = Object.values(la).filter(x => x.code.startsWith(`${m.code}.`));
      const tongGia = conLa.reduce((a, b) => a + b.giaTri, 0);
      m.giaTri = tongGia;
      m.klHopDong = 0;
      m.klHoanThanh = 0;
      m.tienDo = conLa.length === 0 ? 0
        : tongGia > 0
          ? Math.round(conLa.reduce((a, b) => a + b.tienDo * b.giaTri, 0) / tongGia)
          : Math.round(conLa.reduce((a, b) => a + b.tienDo, 0) / conLa.length);
    });

    return dsMuc;
  }, [boq, maDuAn, ghi, tienDoSanXuat]);

  const laTatCa = useMemo(() => danhSach.filter(m => m.laLa), [danhSach]);

  const tongHop = useMemo(() => {
    const tongGia = laTatCa.reduce((a, b) => a + b.giaTri, 0);
    const daLam = laTatCa.reduce((a, b) => a + (b.giaTri * b.tienDo) / 100, 0);
    const homNay = new Date().toISOString().slice(0, 10);
    return {
      tienDo: laTatCa.length === 0 ? 0
        : tongGia > 0
          ? Math.round((daLam / tongGia) * 100)
          : Math.round(laTatCa.reduce((a, b) => a + b.tienDo, 0) / laTatCa.length),
      dauMuc: laTatCa.length,
      capNhatHomNay: laTatCa.filter(m => m.capNhatNgay === homNay).length,
      giaTri: tongGia,
      giaTriDaLam: Math.round(daLam),
    };
  }, [laTatCa]);

  /** Tóm tắt tiến độ của mọi dự án cho màn danh sách */
  const tomTat = useMemo(() => duAn.map(p => {
    const cua = boq.filter(d => d.projectCode === p.code);
    const la = cua.filter(d => !cua.some(x => x.code !== d.code && x.code.startsWith(`${d.code}.`)));
    const sx = sanXuatTheoDuAn[p.code]?.phanTram || 0;
    let tongGia = 0;
    let daLam = 0;
    let tongPT = 0;
    la.forEach(d => {
      const kl = Number(d.quantity) || 0;
      const gia = kl * (Number(d.unitPrice) || 0);
      const g = ghi.find(x => x.projectCode === p.code && x.maWBS === d.code);
      const pt = d.boPhan === 'nha_may' ? sx
        : typeof g?.khoiLuong === 'number' ? (kl > 0 ? Math.round((g.khoiLuong / kl) * 100) : 0)
        : (g?.tienDo || 0);
      tongGia += gia;
      daLam += (gia * pt) / 100;
      tongPT += pt;
    });
    const moc = ghi.filter(x => x.projectCode === p.code).map(x => x.capNhatNgay || '').sort().pop() || '';
    return {
      ...p,
      dauMuc: la.length,
      tienDo: la.length === 0 ? 0
        : tongGia > 0 ? Math.round((daLam / tongGia) * 100) : Math.round(tongPT / la.length),
      capNhat: moc,
    };
  }), [duAn, boq, ghi, sanXuatTheoDuAn]);

  /** Các đầu mục công trường được phép nhập khối lượng */
  const dongNhap = useMemo(() => danhSach.filter(m => m.laLa && !m.tuSanXuat), [danhSach]);

  const moBangNhap = () => {
    setKyLoai('ngay');
    setKyNgay(new Date().toISOString().slice(0, 10));
    setCheDoNhap('phat_sinh');
    setSoNhap({});
    setGhiChuNhap(Object.fromEntries(dongNhap.map(m => [m.code, m.ghiChu || ''])));
    setShowNhap(true);
  };

  /** Luỹ kế mới của một dòng theo số vừa nhập */
  const luyKeMoi = (m: MucTienDo) => {
    const so = Number(soNhap[m.code]);
    if (!soNhap[m.code] || isNaN(so)) return m.klHoanThanh;
    const kq = cheDoNhap === 'phat_sinh' ? m.klHoanThanh + so : so;
    return lamTron(Math.max(0, Math.min(m.klHopDong || kq, kq)));
  };

  const soDongCoSo = useMemo(
    () => dongNhap.filter(m => soNhap[m.code] && !isNaN(Number(soNhap[m.code])) && Number(soNhap[m.code]) !== 0).length,
    [dongNhap, soNhap]
  );

  /** Ghi cả bảng trong một lần, mỗi dòng một mốc của kỳ đang chọn */
  const luuBangNhap = async () => {
    const canGhi = dongNhap.filter(m => {
      const co = soNhap[m.code] && !isNaN(Number(soNhap[m.code])) && Number(soNhap[m.code]) !== 0;
      const doiGhiChu = (ghiChuNhap[m.code] || '') !== (m.ghiChu || '');
      return co || doiGhiChu;
    });
    if (canGhi.length === 0) return showError('Chưa nhập khối lượng cho đầu mục nào.', 'Không có gì để ghi');

    setDangLuu('bang');
    try {
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      const lo = writeBatch(db);
      canGhi.forEach(m => {
        const moi = luyKeMoi(m);
        const phanTram = m.klHopDong > 0 ? Math.round((moi / m.klHopDong) * 100) : 0;
        const cu = ghi.find(x => x.id === `${maDuAn}__${m.code}`);
        const lichSu = [...(cu?.lichSu || []).filter(x => !(x.ngay === kyNgay && (x.ky || 'ngay') === kyLoai)),
          { ngay: kyNgay, ky: kyLoai, phatSinh: lamTron(moi - m.klHoanThanh), khoiLuong: moi, tienDo: phanTram, nguoi }]
          .sort((a, b) => a.ngay.localeCompare(b.ngay))
          .slice(-120);
        lo.set(doc(db, 'constructionProgress', `${maDuAn}__${m.code}`), {
          projectCode: maDuAn, maWBS: m.code,
          khoiLuong: moi, tienDo: phanTram,
          ghiChu: ghiChuNhap[m.code] || '',
          capNhatNgay: kyNgay, capNhatKy: kyLoai, nguoiCapNhat: nguoi,
          lichSu, capNhatLuc: serverTimestamp(),
        }, { merge: true });
      });
      await lo.commit();
      showSuccess(`Đã ghi khối lượng ${kyLoai === 'tuan' ? 'tuần' : 'ngày'} ${kyNgay} cho ${canGhi.length} đầu mục.`);
      setShowNhap(false);
    } catch (err) {
      console.error('Lỗi ghi khối lượng:', err);
      showError('Không ghi được khối lượng. Vui lòng thử lại.');
    } finally {
      setDangLuu('');
    }
  };

  const mauThanh = (p: number) => p >= 100 ? 'bg-emerald-500' : p >= 60 ? 'bg-indigo-500' : p >= 30 ? 'bg-amber-500' : 'bg-rose-400';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Activity className="text-amber-600" size={24} /> Tiến Độ Thi Công
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Theo từng đầu mục công việc trong BOQ · công trường nhập khối lượng hoàn thành hằng ngày, khâu sản xuất lấy từ dữ liệu sản xuất
          </p>
        </div>
        {maDuAn && (
          <div className="flex items-center gap-3">
            <button onClick={() => setMaDuAn('')}
              className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-slate-500 hover:text-indigo-600 cursor-pointer">
              <ChevronLeft size={15} /> Danh sách dự án
            </button>
            <div className="text-right min-w-0">
              <span className="text-sm font-black text-indigo-700">{maDuAn}</span>
              <span className="text-xs font-bold text-slate-700 ml-2 truncate">
                {duAn.find(p => p.code === maDuAn)?.name || ''}
              </span>
            </div>
            {quyenCapNhat && (
              <button onClick={moBangNhap}
                className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer shrink-0">
                <RefreshCw size={14} /> Cập nhật khối lượng
              </button>
            )}
          </div>
        )}
      </div>

      {/* Chưa chọn dự án thì chỉ hiện danh sách dự án */}
      {!maDuAn ? (
        loading ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : duAn.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
            <Activity size={40} className="mx-auto mb-3 text-slate-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có dự án</p>
            <p className="text-xs text-slate-500 mt-1">Khai báo dự án ở Quản lý dự án trước.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {tomTat.map(p => (
              <button key={p.code} type="button" onClick={() => setMaDuAn(p.code)}
                className="bg-white rounded-lg border border-gray-100 shadow-sm px-4 py-3 text-left hover:border-indigo-200 hover:bg-slate-100 transition-colors cursor-pointer">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-sm font-black text-indigo-700">{p.code}</span>
                    <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {p.dauMuc > 0
                        ? `${p.dauMuc} đầu mục${p.capNhat ? ` · cập nhật ${p.capNhat}` : ' · chưa cập nhật'}`
                        : 'Chưa lập BOQ'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-black text-indigo-600 leading-none">{p.tienDo}%</p>
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Mở bảng →</span>
                  </div>
                </div>
                <div className="mt-2 h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${mauThanh(p.tienDo)}`} style={{ width: `${p.tienDo}%` }} />
                </div>
              </button>
            ))}
          </div>
        )
      ) : (
      <>
      <div className={`grid grid-cols-2 gap-4 ${xemGiaTri ? 'lg:grid-cols-6' : 'lg:grid-cols-4'}`}>
        {[
          ['Tiến độ chung', `${tongHop.tienDo}%`, 'text-indigo-600'],
          ['Đầu mục theo dõi', String(tongHop.dauMuc), 'text-slate-800'],
          ['Cập nhật hôm nay', String(tongHop.capNhatHomNay), tongHop.capNhatHomNay > 0 ? 'text-emerald-600' : 'text-amber-600'],
          ['Cấu kiện đã xong', `${tienDoSanXuat.xong}/${tienDoSanXuat.tong}`, 'text-slate-800'],
          ...(xemGiaTri ? [
            ['Giá trị hợp đồng', `${tienVN(tongHop.giaTri)} đ`, 'text-slate-800'],
            ['Giá trị đã thực hiện', `${tienVN(tongHop.giaTriDaLam)} đ`, 'text-emerald-600'],
          ] : []),
        ].map(([nhan, so, mau], i) => (
          <div key={i} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
            <div className={`text-xl font-black mt-1 ${mau}`}>{so}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
        </div>
      ) : danhSach.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
          <Activity size={40} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có đầu mục công việc</p>
          <p className="text-xs text-slate-500 mt-1">Lập BOQ cho dự án ở Quản lý dự án thì các đầu mục hiện ở đây.</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left">
              <thead className="bg-slate-100 text-[9px] font-black text-slate-500 uppercase tracking-widest">
                <tr>
                  <th className="px-3 py-2">Mã WBS</th>
                  <th className="px-3 py-2 min-w-[220px]">Đầu mục công việc</th>
                  <th className="px-3 py-2">Bộ phận</th>
                  <th className="px-3 py-2">ĐVT</th>
                  <th className="px-3 py-2 text-right">KL hợp đồng</th>
                  <th className="px-3 py-2 text-right">Luỹ kế</th>
                  <th className="px-3 py-2 text-right">Còn lại</th>
                  <th className="px-3 py-2 min-w-[150px]">Tiến độ</th>
                  {xemGiaTri && <th className="px-3 py-2 text-right">Giá trị đã làm</th>}
                  <th className="px-3 py-2">Cập nhật</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {danhSach.map(m => (
                  <DongMuc key={m.id} m={m} xemGiaTri={xemGiaTri} mauThanh={mauThanh}
                    onLichSu={() => setXemLichSu(m)} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2.5 text-[10px] text-slate-400 border-t border-slate-100">
            Mục cha tự cộng từ các mục con theo trọng số giá trị nên không nhập khối lượng. Đầu mục của nhà máy lấy tỷ lệ từ dữ liệu sản xuất.
          </p>
        </div>
      )}

      </>
      )}

      {showNhap && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowNhap(false)} />
          <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{maDuAn}</p>
                <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Cập nhật khối lượng</h3>
              </div>
              <button onClick={() => setShowNhap(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
                {([['ngay', 'Theo ngày'], ['tuan', 'Theo tuần']] as const).map(([k, nhan]) => (
                  <button key={k} onClick={() => setKyLoai(k)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer transition-colors ${
                      kyLoai === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:text-slate-700'}`}>
                    {nhan}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  {kyLoai === 'tuan' ? 'Tuần kết thúc' : 'Ngày'}
                </span>
                <input type="date" value={kyNgay} onChange={e => setKyNgay(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
              </div>
              <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
                {([['phat_sinh', 'Nhập phát sinh'], ['luy_ke', 'Nhập luỹ kế']] as const).map(([k, nhan]) => (
                  <button key={k} onClick={() => setCheDoNhap(k)}
                    className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer transition-colors ${
                      cheDoNhap === k ? 'bg-slate-700 text-white' : 'text-slate-500 hover:text-slate-700'}`}>
                    {nhan}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500">
                {cheDoNhap === 'phat_sinh'
                  ? 'Nhập khối lượng làm được trong kỳ, hệ thống tự cộng vào luỹ kế.'
                  : 'Nhập thẳng luỹ kế đến thời điểm này, dùng khi cần chỉnh lại số.'}
              </span>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="min-w-full text-left">
                <thead className="bg-slate-100 text-[9px] font-black text-slate-500 uppercase tracking-widest sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Mã WBS</th>
                    <th className="px-3 py-2 min-w-[200px]">Đầu mục công việc</th>
                    <th className="px-3 py-2">ĐVT</th>
                    <th className="px-3 py-2 text-right">Hợp đồng</th>
                    <th className="px-3 py-2 text-right">Luỹ kế trước</th>
                    <th className="px-3 py-2 text-right w-32">{cheDoNhap === 'phat_sinh' ? 'Làm trong kỳ' : 'Luỹ kế mới'}</th>
                    <th className="px-3 py-2 text-right">Luỹ kế sau</th>
                    <th className="px-3 py-2 text-right">Tiến độ</th>
                    <th className="px-3 py-2 min-w-[140px]">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dongNhap.length === 0 ? (
                    <tr><td colSpan={9} className="px-4 py-8 text-center text-[11px] text-slate-400">
                      Dự án này chưa có đầu mục nào thuộc công trường.
                    </td></tr>
                  ) : dongNhap.map(m => {
                    const sau = luyKeMoi(m);
                    const pt = m.klHopDong > 0 ? Math.round((sau / m.klHopDong) * 100) : 0;
                    const doi = sau !== m.klHoanThanh;
                    return (
                      <tr key={m.code} className={doi ? 'bg-indigo-100/40' : ''}>
                        <td className="px-3 py-2 text-xs font-black text-slate-700">{m.code}</td>
                        <td className="px-3 py-2 text-xs text-slate-700">{m.name}</td>
                        <td className="px-3 py-2 text-xs text-slate-500">{m.unit || '—'}</td>
                        <td className="px-3 py-2 text-xs text-right text-slate-600">{m.klHopDong}</td>
                        <td className="px-3 py-2 text-xs text-right text-slate-500">{m.klHoanThanh}</td>
                        <td className="px-3 py-2 text-right">
                          <input type="number" step="0.01" min={0} value={soNhap[m.code] || ''}
                            onChange={e => setSoNhap(p => ({ ...p, [m.code]: e.target.value }))}
                            placeholder="0"
                            className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs text-right font-black text-slate-700 outline-none focus:border-indigo-600" />
                        </td>
                        <td className="px-3 py-2 text-xs text-right font-black text-slate-800">{sau}</td>
                        <td className="px-3 py-2 text-xs text-right">
                          <span className={pt >= 100 ? 'text-emerald-600 font-black' : 'text-slate-600 font-black'}>{pt}%</span>
                        </td>
                        <td className="px-3 py-2">
                          <input value={ghiChuNhap[m.code] || ''} onChange={e => setGhiChuNhap(p => ({ ...p, [m.code]: e.target.value }))}
                            placeholder="Ghi chú"
                            className="w-full px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                {soDongCoSo} đầu mục có số · ghi vào kỳ {kyLoai === 'tuan' ? 'tuần' : 'ngày'} {kyNgay}
              </span>
              <div className="flex items-center gap-2">
                <button onClick={() => setShowNhap(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
                  Huỷ
                </button>
                <button onClick={luuBangNhap} disabled={dangLuu === 'bang'}
                  className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                  {dangLuu === 'bang' && <Loader2 size={14} className="animate-spin" />} Ghi khối lượng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {xemLichSu && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setXemLichSu(null)} />
          <div className="relative bg-white w-full max-w-lg max-h-[80vh] rounded-lg border border-slate-200 shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Lịch sử cập nhật</p>
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight truncate">
                  {xemLichSu.code} · {xemLichSu.name}
                </h3>
              </div>
              <button onClick={() => setXemLichSu(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {xemLichSu.lichSu.length === 0 ? (
                <p className="px-4 py-6 text-[11px] text-slate-400 text-center">Chưa có mốc nào được ghi.</p>
              ) : [...xemLichSu.lichSu].reverse().map((x, i) => (
                <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-black text-slate-800">
                      {x.ngay}
                      <span className="ml-1.5 text-[9px] font-black text-slate-400 uppercase tracking-widest">
                        {x.ky === 'tuan' ? 'Tuần' : 'Ngày'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">{x.nguoi || '—'}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-black text-indigo-700">{x.tienDo}%</p>
                    {typeof x.khoiLuong === 'number' && (
                      <p className="text-[11px] text-slate-500">
                        luỹ kế {x.khoiLuong} {xemLichSu.unit || ''}
                        {typeof x.phatSinh === 'number' && x.phatSinh !== 0 ? ` · kỳ này +${x.phatSinh}` : ''}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/** Một dòng đầu mục trong bảng theo dõi — chỉ xem, việc nhập nằm ở bảng nhập theo kỳ */
const DongMuc: React.FC<{
  m: MucTienDo;
  xemGiaTri: boolean;
  mauThanh: (p: number) => string;
  onLichSu: () => void;
}> = ({ m, xemGiaTri, mauThanh, onLichSu }) => {
  const bp = timBoPhan(m.boPhan);
  const conLai = lamTron(Math.max(0, m.klHopDong - m.klHoanThanh));

  return (
    <tr className={m.laLa ? '' : 'bg-slate-100'}>
      <td className="px-3 py-2 text-xs font-black text-slate-700 align-top">{m.code}</td>
      <td className="px-3 py-2 align-top">
        <span className={`text-xs ${m.laLa ? 'text-slate-700' : 'font-black text-slate-800'}`}
          style={{ paddingLeft: `${(m.cap - 1) * 14}px` }}>
          {m.name}
        </span>
        {m.ghiChu && <p className="text-[10px] text-slate-400 mt-0.5" style={{ paddingLeft: `${(m.cap - 1) * 14}px` }}>{m.ghiChu}</p>}
      </td>
      <td className="px-3 py-2 align-top">
        {m.tuSanXuat ? (
          <span className="text-[9px] font-black text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded uppercase tracking-tight flex items-center gap-1 w-fit">
            <Factory size={10} /> Nhà máy
          </span>
        ) : bp ? (
          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-tight ${bp.cls}`}>{bp.ten}</span>
        ) : m.laLa ? (
          <span className="text-[9px] font-black text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded uppercase tracking-tight">Chưa phân bổ</span>
        ) : (
          <span className="text-[10px] text-slate-400">theo mục con</span>
        )}
      </td>
      <td className="px-3 py-2 text-xs text-slate-500 align-top">{m.laLa ? (m.unit || '—') : ''}</td>
      <td className="px-3 py-2 text-xs text-right text-slate-600 align-top">{m.laLa ? m.klHopDong : ''}</td>
      <td className="px-3 py-2 text-xs text-right align-top">
        {m.laLa ? <span className="font-black text-slate-800">{m.klHoanThanh}</span> : ''}
      </td>
      <td className="px-3 py-2 text-xs text-right align-top">
        {m.laLa ? <span className={conLai > 0 ? 'text-amber-600' : 'text-emerald-600'}>{conLai}</span> : ''}
      </td>
      <td className="px-3 py-2 align-top">
        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${mauThanh(m.tienDo)}`} style={{ width: `${m.tienDo}%` }} />
        </div>
        <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1.5">
          <span className="font-black text-slate-600">{m.tienDo}%</span>
          {m.tuSanXuat && <span>· từ sản xuất</span>}
          {m.lichSu.length > 0 && (
            <button onClick={onLichSu} className="flex items-center gap-0.5 text-indigo-600 hover:underline cursor-pointer">
              <History size={10} /> {m.lichSu.length} kỳ
            </button>
          )}
        </div>
      </td>
      {xemGiaTri && (
        <td className="px-3 py-2 text-xs text-right align-top">
          <span className="font-black text-emerald-700">{tienVN(Math.round(m.giaTri * m.tienDo / 100))}</span>
          <span className="block text-[10px] text-slate-400">/ {tienVN(m.giaTri)}</span>
        </td>
      )}
      <td className="px-3 py-2 align-top">
        {m.capNhatNgay ? (
          <span className="text-[10px] text-slate-400">{m.capNhatNgay}{m.nguoiCapNhat ? ` · ${m.nguoiCapNhat}` : ''}</span>
        ) : m.tuSanXuat ? (
          <span className="text-[10px] text-slate-400 flex items-center gap-1"><HardHat size={10} /> theo sản xuất</span>
        ) : null}
      </td>
    </tr>
  );
};

export default ConstructionProgressScreen;
