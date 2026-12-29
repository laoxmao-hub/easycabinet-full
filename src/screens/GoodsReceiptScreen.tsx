/**
 * Giao Nhận Hàng Hoá — kho nhận hàng từ nhà cung cấp.
 *
 * Mua hàng không bấm nhận hàng. Đơn đặt hàng NCC đã duyệt hiện ở "Đơn chờ kho nhận";
 * KHO kiểm hàng, nhập số lượng thực nhận và xác nhận → app cộng tồn, sinh phiếu nhập kho
 * và phiếu giao nhận, đơn đặt hàng chuyển "Đã nhận hàng" (mua hàng chỉ thấy trạng thái).
 */
import NhanCanGiao from '../components/NhanCanGiao';
import { collection, onSnapshot } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Loader2, PackageCheck, Paperclip, Search, Truck, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { dsChoNhan, khoXacNhanNhanHang, type DongNhanHang, type PhieuChoNhan } from '../lib/nhanHang';
import { luuChungTu, xoaChungTu, type TepChoLuu } from '../lib/chungTuKho';
import { maPhieuKho } from '../lib/soKho';
import { ONhapChungTu, XemChungTu } from '../components/ChungTuNhapKho';
import { maVatTuHienThi } from '../lib/maVatTuHienThi';

interface DongNhan {
  materialCode: string;
  materialName: string;
  brand?: string;
  unit: string;
  quantity: number;
  slDat?: number;
  supplierCode?: string;
}

interface PhieuNhan {
  id: string;
  soPhieu?: string;
  projectCode?: string;
  projectName?: string;
  donHang?: string;
  soPO?: string;
  items?: DongNhan[];
  status?: string;
  createdAt?: any;
  createdByName?: string;
  phieuNhapKho?: string;
  chungTu?: Array<{ id: string }>;
}

const ngayCua = (v: any): Date | null => {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

const fmtSL = (n: number) => (Math.round((n || 0) * 10) / 10).toLocaleString('vi-VN');

const NHAN_PO: Record<string, string> = { issued: 'Đã phát hành', sent: 'Đã gửi NCC', confirmed: 'NCC đã xác nhận', ordered: 'Đã đặt hàng' };

const GoodsReceiptScreen: React.FC = () => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const quyen = useQuyen();
  const khoNhan = quyen.duocDuyet('kho_nhan_hang');
  const [po, setPo] = useState<any[]>([]);
  const [dnmh, setDnmh] = useState<any[]>([]);
  const [nhan, setNhan] = useState<{ p: PhieuChoNhan; dong: DongNhanHang[]; ghiChu: string; chungTu: TepChoLuu[] } | null>(null);
  const [dangNhan, setDangNhan] = useState(false);
  const [ds, setDs] = useState<PhieuNhan[]>([]);
  const [tenNCC, setTenNCC] = useState<Record<string, string>>({});
  const [tim, setTim] = useState('');
  const [locDuAn, setLocDuAn] = useState('');
  const [mo, setMo] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'goodsReceipts'), snap => {
      const rows = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as PhieuNhan[];
      rows.sort((a, b) => (ngayCua(b.createdAt)?.getTime() || 0) - (ngayCua(a.createdAt)?.getTime() || 0));
      setDs(rows);
    }, err => console.warn('[GoodsReceipt] tải phiếu lỗi:', err));
    const unsubNCC = onSnapshot(collection(db, 'suppliers'), snap => {
      const m: Record<string, string> = {};
      snap.docs.forEach(d => { const x: any = d.data(); if (x.supplierCode) m[x.supplierCode] = x.name || x.supplierCode; });
      setTenNCC(m);
    }, () => {});
    const u3 = onSnapshot(collection(db, 'purchaseOrders'), snap => setPo(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
    const u4 = onSnapshot(collection(db, 'purchaseRequests'), snap => setDnmh(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
    const u5 = onSnapshot(collection(db, 'paymentRequests'), snap => setDntt(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
    return () => { unsub(); unsubNCC(); u3(); u4(); u5(); };
  }, []);

  /** Kho chỉ nhận đơn đã thanh toán (xác nhận → hợp đồng → thanh toán → kho nhận) */
  const [dntt, setDntt] = useState<any[]>([]);
  const choNhan = useMemo(() => dsChoNhan(po, dnmh, dntt), [po, dnmh, dntt]);
  // Đến từ "Công việc của tôi": mở luôn phiếu nhận hàng của đơn
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('purchaseOrders');
  useEffect(() => {
    if (!moPhieuYC) return;
    const p = choNhan.find(x => x.id === moPhieuYC);
    if (p) { setNhan({ p, dong: p.dong.map(d => ({ ...d })), ghiChu: '', chungTu: [] }); xongMoPhieuYC(); }
  }, [moPhieuYC, choNhan, xongMoPhieuYC]);
  const choThanhToan = useMemo(() => po.filter(d => (d.phamVi !== 'xuong_gcn' || d.loaiPhieu === 'vat_tu') && d.status === 'confirmed' && !dntt.some(x => x.poId === d.id && x.status === 'paid')), [po, dntt]);
  const homNay = new Date().toISOString().slice(0, 10);

  const xacNhan = async () => {
    if (!nhan) return;
    if (nhan.dong.every(d => !(d.slNhan > 0))) return showError('Nhập số lượng thực nhận cho ít nhất một mã.', 'Chưa có số lượng');
    setDangNhan(true);
    let daLuu: Awaited<ReturnType<typeof luuChungTu>> = [];
    try {
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      const maPN = maPhieuKho('PN');
      if (nhan.chungTu.length) daLuu = await luuChungTu(nhan.chungTu, { maPhieu: maPN, soDon: nhan.p.soDon, projectCode: nhan.p.projectCode, nguoi });
      const kq = await khoXacNhanNhanHang(nhan.p, nhan.dong, nguoi, user?.email || '', nhan.ghiChu.trim(), { maPN, chungTu: daLuu });
      const them = kq.khongCoMa.length ? ` ${kq.khongCoMa.length} mã chưa có trong Danh mục vật tư nên chưa cộng tồn: ${kq.khongCoMa.slice(0, 4).join(', ')}.` : '';
      showSuccess(`Kho đã nhận hàng đơn ${nhan.p.soDon}${kq.maPN ? `, phiếu nhập ${kq.maPN}` : ''}${kq.thieu ? ` · ${kq.thieu} mã nhận thiếu` : ''}.${them}`);
      setNhan(null);
    } catch (err) {
      console.error('Lỗi kho nhận hàng:', err);
      await xoaChungTu(daLuu);
      showError('Không ghi nhận được. Vui lòng thử lại.');
    } finally {
      setDangNhan(false);
    }
  };

  const dsDuAn = useMemo(() => [...new Set(ds.map(d => d.projectCode).filter(Boolean))].sort() as string[], [ds]);

  const dsLoc = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return ds.filter(d =>
      (!locDuAn || d.projectCode === locDuAn) &&
      (!tu ||
        (d.soPhieu || '').toLowerCase().includes(tu) ||
        (d.donHang || d.soPO || '').toLowerCase().includes(tu) ||
        (d.items || []).some(i => `${i.materialCode} ${i.materialName}`.toLowerCase().includes(tu))));
  }, [ds, tim, locDuAn]);

  const thongKe = useMemo(() => {
    const thang = new Date(); thang.setDate(1); thang.setHours(0, 0, 0, 0);
    return {
      tong: ds.length,
      thangNay: ds.filter(d => (ngayCua(d.createdAt)?.getTime() || 0) >= thang.getTime()).length,
      soMa: new Set(ds.flatMap(d => (d.items || []).map(i => i.materialCode))).size,
      ncc: new Set(ds.flatMap(d => (d.items || []).map(i => i.supplierCode).filter(Boolean))).size,
    };
  }, [ds]);

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
          <Truck className="text-indigo-600" size={24} /> Giao Nhận Hàng Hoá
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Kho kiểm và xác nhận hàng nhà cung cấp giao theo từng đơn đặt hàng · mua hàng chỉ theo dõi trạng thái đơn
        </p>
      </div>

      {/* Đơn chờ kho nhận */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
          <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest flex items-center gap-2">
            <PackageCheck size={14} className="text-slate-500" /> Đơn chờ kho nhận ({choNhan.length})
          </span>
          {!khoNhan && <span className="text-[10px] text-slate-500">Chỉ kho (bước "Kho xác nhận nhận hàng") mới xác nhận được</span>}
        </div>
        {choThanhToan.length > 0 && (
          <div className="px-4 py-2 border-b border-slate-200 text-[11px] text-slate-500">
            {choThanhToan.length} đơn NCC đã xác nhận nhưng chưa thanh toán (chờ hợp đồng / ĐNTT): {choThanhToan.slice(0, 5).map(d => d.soPO).join(', ')}{choThanhToan.length > 5 ? '…' : ''} — sẽ hiện ở đây khi kế toán lập phiếu chi.
          </div>
        )}
        {choNhan.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">Không có đơn đặt hàng nào đang chờ hàng về.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {choNhan.map(p => {
              const tre = p.ngayGiaoDuKien && p.ngayGiaoDuKien < homNay;
              return (
                <div key={`${p.nguon}_${p.id}`} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-800">{p.soDon}</span>
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 uppercase tracking-widest">{NHAN_PO[p.trangThai] || p.trangThai}</span>
                      {tre && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 uppercase tracking-widest">Trễ hẹn giao</span>}
                      <NhanCanGiao ngay={p.ngayCanGiao} />
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.projectCode} · {p.supplierName || '—'} · {p.dong.length} mã{p.ngayGiaoDuKien ? ` · giao dự kiến ${p.ngayGiaoDuKien.split('-').reverse().join('/')}` : ''}
                    </div>
                  </div>
                  {khoNhan && (
                    <button onClick={() => setNhan({ p, dong: p.dong.map(d => ({ ...d })), ghiChu: '', chungTu: [] })}
                      className="shrink-0 flex items-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                      <CheckCircle2 size={14} /> Kho nhận hàng
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {nhan && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => !dangNhan && setNhan(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="text-base font-black text-slate-800 uppercase tracking-tight">Kho nhận hàng · {nhan.p.soDon}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{nhan.p.projectCode} · {nhan.p.supplierName || '—'} · kiểm đếm rồi nhập số lượng thực nhận</p>
              </div>
              <button onClick={() => setNhan(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-3">
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-left text-xs text-slate-600">
                      <th className="px-3 py-2">Mã vật tư</th>
                      <th className="px-3 py-2">Tên vật tư</th>
                      <th className="px-3 py-2 text-right">SL đặt</th>
                      <th className="px-3 py-2 text-right w-32">SL thực nhận</th>
                      <th className="px-3 py-2">ĐVT</th>
                      <th className="px-3 py-2">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nhan.dong.map((d, k) => (
                      <tr key={k} className="border-t border-slate-100">
                        <td className="px-3 py-1.5 font-semibold text-slate-700 whitespace-nowrap">{maVatTuHienThi(d.materialCode)}</td>
                        <td className="px-3 py-1.5 text-slate-700">{d.materialName}{d.brand && <div className="text-[10px] font-black text-violet-700">{d.brand}</div>}</td>
                        <td className="px-3 py-1.5 text-right text-slate-600">{fmtSL(d.slDat)}</td>
                        <td className="px-3 py-1.5">
                          <input type="number" min={0} step="any" value={d.slNhan}
                            onChange={e => setNhan(n => n && ({ ...n, dong: n.dong.map((x, i) => i === k ? { ...x, slNhan: Number(e.target.value) || 0 } : x) }))}
                            className={`w-full px-2 py-1 border rounded-lg text-right text-sm outline-none focus:border-indigo-600 ${d.slNhan < d.slDat ? 'border-amber-400 bg-amber-100' : 'border-slate-200'}`} />
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{d.unit}</td>
                        <td className="px-3 py-1.5">
                          <input value={d.ghiChu || ''} placeholder={d.slNhan < d.slDat ? 'Lý do thiếu' : ''}
                            onChange={e => setNhan(n => n && ({ ...n, dong: n.dong.map((x, i) => i === k ? { ...x, ghiChu: e.target.value } : x) }))}
                            className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {nhan.dong.some(d => d.slNhan < d.slDat) && (
                <p className="text-[11px] text-amber-800 bg-amber-100 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-2">
                  <AlertTriangle size={13} /> Có mã nhận thiếu — phiếu giao nhận ghi "Nhận thiếu" để mua hàng làm việc lại với NCC.
                </p>
              )}
              <textarea value={nhan.ghiChu} onChange={e => setNhan(n => n && ({ ...n, ghiChu: e.target.value }))} rows={2}
                placeholder="Ghi chú của kho (tình trạng hàng, số xe, người giao…)" className={inputCls} />
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Hình ảnh · chứng từ</p>
                <ONhapChungTu ds={nhan.chungTu} onChange={ds => setNhan(n => n && ({ ...n, chungTu: ds }))} disabled={dangNhan} onLoi={loi => showError(loi.join('\n'), 'Có tệp chưa thêm được')} />
              </div>
            </div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setNhan(null)} disabled={dangNhan} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={xacNhan} disabled={dangNhan}
                className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-black uppercase hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangNhan && <Loader2 size={14} className="animate-spin" />} Xác nhận nhận hàng
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { nhan: 'Phiếu nhận hàng', so: thongKe.tong, mau: 'text-slate-700' },
          { nhan: 'Trong tháng này', so: thongKe.thangNay, mau: 'text-indigo-600' },
          { nhan: 'Mã vật tư đã nhận', so: thongKe.soMa, mau: 'text-sky-600' },
          { nhan: 'Nhà cung cấp', so: thongKe.ncc, mau: 'text-emerald-600' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-xl font-black mt-1 ${x.mau}`}>{x.so}</div>
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo số phiếu, đơn hàng hoặc mã vật tư…" className={`${inputCls} pl-9`} />
        </div>
        <select value={locDuAn} onChange={e => setLocDuAn(e.target.value)} className={`${inputCls} sm:w-52`}>
          <option value="">Tất cả dự án</option>
          {dsDuAn.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-100 text-left text-xs text-slate-600">
              <th className="px-3 py-2 w-8"></th>
              <th className="px-3 py-2">Số phiếu</th>
              <th className="px-3 py-2">Ngày nhận</th>
              <th className="px-3 py-2">Dự án</th>
              <th className="px-3 py-2">Đơn hàng</th>
              <th className="px-3 py-2">Nhà cung cấp</th>
              <th className="px-3 py-2 text-right">Số mã</th>
              <th className="px-3 py-2">Người nhận</th>
              <th className="px-3 py-2">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {dsLoc.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-10 text-center text-slate-400">
                <PackageCheck size={28} className="mx-auto mb-2 text-slate-300" />
                Chưa có phiếu nhận hàng. Phiếu sinh khi kho xác nhận nhận hàng ở "Đơn chờ kho nhận".
              </td></tr>
            )}
            {dsLoc.map(d => {
              const items = d.items || [];
              const ncc = [...new Set(items.map(i => i.supplierCode).filter(Boolean))] as string[];
              const ngay = ngayCua(d.createdAt);
              const dangMo = !!mo[d.id];
              return (
                <React.Fragment key={d.id}>
                  <tr className="border-t border-slate-100 hover:bg-slate-100 cursor-pointer" onClick={() => setMo(m => ({ ...m, [d.id]: !m[d.id] }))}>
                    <td className="px-3 py-2 text-slate-400">{dangMo ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800 whitespace-nowrap">
                      {d.soPhieu || d.id}
                      {(d.chungTu?.length || 0) > 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-slate-200 text-slate-600 text-[10px] font-black align-middle" title="Hình ảnh / chứng từ"><Paperclip size={10} />{d.chungTu!.length}</span>}
                      {d.phieuNhapKho && <div className="text-[10px] font-mono text-slate-400">{d.phieuNhapKho}</div>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-600">{ngay ? ngay.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="font-semibold text-slate-700">{d.projectCode || '—'}</div>
                      {d.projectName && <div className="text-xs text-slate-500">{d.projectName}</div>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">{d.donHang || d.soPO || '—'}</td>
                    <td className="px-3 py-2 text-slate-700">{ncc.map(c => tenNCC[c] || c).join(', ') || '—'}</td>
                    <td className="px-3 py-2 text-right text-slate-700">{items.length}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-600">{d.createdByName || '—'}</td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${d.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {d.status === 'completed' ? 'Đã nhận đủ' : d.status === 'thieu' ? 'Nhận thiếu' : 'Đang nhận'}
                      </span>
                    </td>
                  </tr>
                  {dangMo && (
                    <tr className="bg-slate-100">
                      <td></td>
                      <td colSpan={8} className="px-3 py-3">
                        <table className="w-full text-xs bg-white rounded-lg border border-slate-200">
                          <thead>
                            <tr className="text-left text-slate-500">
                              <th className="px-3 py-1.5">Mã vật tư</th>
                              <th className="px-3 py-1.5">Tên vật tư</th>
                              <th className="px-3 py-1.5">NCC</th>
                              <th className="px-3 py-1.5 text-right">SL đặt</th>
                              <th className="px-3 py-1.5 text-right">SL nhận</th>
                              <th className="px-3 py-1.5">ĐVT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((i, k) => (
                              <tr key={k} className="border-t border-slate-100">
                                <td className="px-3 py-1.5 font-semibold text-slate-700 whitespace-nowrap">{maVatTuHienThi(i.materialCode)}</td>
                                <td className="px-3 py-1.5 text-slate-700">{i.materialName}{i.brand && <div className="text-[10px] font-black text-violet-700">{i.brand}</div>}</td>
                                <td className="px-3 py-1.5 text-slate-600 whitespace-nowrap">{i.supplierCode ? (tenNCC[i.supplierCode] || i.supplierCode) : '—'}</td>
                                <td className="px-3 py-1.5 text-right text-slate-500">{i.slDat !== undefined ? fmtSL(i.slDat) : '—'}</td>
                                <td className={`px-3 py-1.5 text-right font-semibold ${i.slDat !== undefined && i.quantity < i.slDat ? 'text-amber-700' : 'text-slate-800'}`}>{fmtSL(i.quantity)}</td>
                                <td className="px-3 py-1.5 text-slate-600">{i.unit}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {d.phieuNhapKho && (d.chungTu?.length || 0) > 0 && <XemChungTu maPhieu={d.phieuNhapKho} className="mt-3 p-3 bg-white rounded-lg border border-slate-200" />}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default GoodsReceiptScreen;
