/**
 * ĐƠN ĐẶT HÀNG · THANH TOÁN · GIAO NHẬN HÀNG HOÁ — ĐNVT công trường tự mua (cùng khuôn với Đề nghị thầu phụ)
 *
 *   Lập · trình → Trưởng BP dự án duyệt → CEO duyệt → Đặt hàng (tách đơn theo NCC) → Giao nhận hàng hoá
 *
 *  - Điều khoản thanh toán, thời gian giao hàng theo từng NCC ghi lúc lập phiếu (dieuKhoanNCC), duyệt cùng phiếu,
 *    chép sang đơn đặt hàng khi đặt; người lập sửa được trên đơn trước khi giao nhận.
 *  - Mỗi đơn: đề nghị thanh toán thủ công (tạm ứng, đợt, còn lại sau giao nhận) → Trưởng BP → CEO → Kế toán chi
 *    ở Quản lý Thu Chi (ThanhToanGK kiểu 'vt'); giao nhận hàng hoá: số lượng thực nhận từng dòng, người nhận /
 *    người giao, ảnh phiếu giao hàng / biên bản — thay cho "nghiệm thu, quyết toán" của thầu phụ.
 */
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { CalendarClock, ClipboardCheck, FileText, Loader2, Package, Pencil, Truck, Upload, Wallet, X } from 'lucide-react';
import React, { useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import MaVatTuCopy from './MaVatTuCopy';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { db } from '../lib/firebase';
import { tienVN } from '../lib/projectCodes';
import { VAI_TRO_LAP_DNVT_WBS } from '../lib/wbsMuaHang';
import { congNgay, DK_RONG, duDK, quaHan, type DieuKhoanNT } from './DeNghiThauPhu';
import { ThanhToanGK } from './ThanhToanThauPhu';
import { taiBienBan } from '../lib/bienBanNghiemThu';
import { batBuocTep } from '../lib/banDemo';
import { lapHopDong, loaiHDCT, taiMauHopDong, thongTinBenB, type HopDongDon } from '../lib/hopDongCongTruong';
import { OHopDongDon } from './OHopDongDon';

interface Tep { id: string; name: string; size: number; fileId: string }
export interface DongGiaoNhan { materialCode: string; materialName: string; unit: string; wbsCode?: string; slDat: number; slNhan: number; donGia: number; thanhTien: number }
export interface GiaoNhanDH {
  ngay: string; dong: DongGiaoNhan[]; giaTri: number;
  /** Người nhận phía công ty (CHT / thủ kho công trường) và người giao của NCC */
  nguoiNhan: string; nguoiGiao: string; ghiChu: string; tep: Tep[]; boi: string; luc: string;
}
export interface DonHangCT {
  soDH: string; nccTen: string; nccSDT?: string; tong: number; soDong: number;
  dieuKhoan?: DieuKhoanNT; dkSuaBoi?: string; giaoNhan?: GiaoNhanDH;
  /** Hợp đồng thực hiện (số tự tạo) — upload bản ký mới có hiệu lực để tạm ứng / thanh toán */
  hopDong?: HopDongDon;
}

const ngayVN = (d?: string) => (d ? d.split('-').reverse().join('/') : '');
const oNho = 'px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
export const nccCua = (i: any) => (i.nccTen || '').trim() || '(chưa ghi NCC)';
export const moTaDKHang = (d?: DieuKhoanNT) => !d ? '' : [
  d.tamUng > 0 ? `Tạm ứng ${d.tamUng}%` : '', d.thanhToan ? `TT: ${d.thanhToan}` : '',
  d.soNgay > 0 ? `giao trong ${d.soNgay} ngày${(d.ketThuc || congNgay(d.batDau, d.soNgay)) ? ` (dự kiến ${ngayVN(d.ketThuc || congNgay(d.batDau, d.soNgay))})` : ''}` : '',
].filter(Boolean).join(' · ');

/** Ô điều khoản (tạm ứng, thanh toán, thời gian giao hàng) — dùng ở form lập phiếu và khi sửa đơn */
export const ODieuKhoanHang: React.FC<{ d: DieuKhoanNT; onDoi: (d: DieuKhoanNT) => void; batBuoc?: boolean }> = ({ d, onDoi, batBuoc }) => {
  const doi = (patch: Partial<DieuKhoanNT>) => {
    const m = { ...d, ...patch };
    if ('batDau' in patch || 'soNgay' in patch) m.ketThuc = congNgay(m.batDau, m.soNgay) || m.ketThuc;
    onDoi(m);
  };
  return (
    <div className="grid grid-cols-12 gap-1.5">
      <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">Tạm ứng (%)
        <input type="number" min={0} max={100} value={d.tamUng || ''} onChange={e => doi({ tamUng: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} className={`${oNho} w-full text-right mt-0.5`} />
      </label>
      <label className="col-span-8 md:col-span-4 text-[10px] font-bold text-slate-500">Điều khoản thanh toán{batBuoc ? ' *' : ''}
        <input list="dl_dk_hang" value={d.thanhToan} onChange={e => doi({ thanhToan: e.target.value })} placeholder="VD: 100% sau khi giao nhận đủ" className={`${oNho} w-full mt-0.5`} />
      </label>
      <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">Giao trong (ngày){batBuoc ? ' *' : ''}
        <input type="number" min={0} value={d.soNgay || ''} onChange={e => doi({ soNgay: Math.max(0, Number(e.target.value) || 0) })} className={`${oNho} w-full text-right mt-0.5`} />
      </label>
      <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">Ngày đặt
        <input type="date" value={d.batDau} onChange={e => doi({ batDau: e.target.value })} className={`${oNho} w-full mt-0.5`} />
      </label>
      <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-500">Giao dự kiến
        <input type="date" value={d.ketThuc} onChange={e => doi({ ketThuc: e.target.value })} className={`${oNho} w-full mt-0.5`} />
      </label>
      <datalist id="dl_dk_hang">
        {['100% sau khi giao nhận đủ hàng', 'Tạm ứng khi đặt, còn lại sau giao nhận', '100% trước khi giao hàng', 'Thanh toán trong 7 ngày sau khi nhận hàng và hoá đơn', 'Công nợ 30 ngày'].map(o => <option key={o} value={o} />)}
      </datalist>
    </div>
  );
};

/** Đặt hàng, thanh toán, giao nhận hàng hoá của một ĐNVT công trường tự mua đã duyệt */
export const DonHangCongTruong: React.FC<{ dn: any }> = ({ dn }) => {
  const { user, userProfile, roles } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const ten = userProfile?.ten_that || user?.displayName || '';
  const quyenLap = roles.some(r => VAI_TRO_LAP_DNVT_WBS.includes(r));
  const quyenNhan = quyenLap || roles.includes('site_supervisor');
  const [dkDH, setDkDH] = useState<{ soDH: string; d: DieuKhoanNT } | null>(null);
  const [gnMo, setGnMo] = useState<string | null>(null);
  const [gn, setGn] = useState<{ ngay: string; dong: DongGiaoNhan[]; nguoiNhan: string; nguoiGiao: string; ghiChu: string; tep: Tep[] }>({ ngay: '', dong: [], nguoiNhan: '', nguoiGiao: '', ghiChu: '', tep: [] });
  const [dangTai, setDangTai] = useState(0);

  const donHang: DonHangCT[] = dn.donHang || [];
  const theoNCC = new Map<string, any[]>();
  // Dòng kho xưởng đã xuất hết (SL mua = 0) không đặt hàng
  (dn.items || []).filter((i: any) => Number(i.nhuCau) > 0).forEach((i: any) => theoNCC.set(nccCua(i), [...(theoNCC.get(nccCua(i)) || []), i]));
  const daDuyet = dn.status === 'approved';

  /** Thực hiện hợp đồng: mỗi NCC một hợp đồng (số tự tạo, ghi Quản lý Hợp đồng · chờ ký) kèm đơn hàng */
  const maHD = loaiHDCT('vat_tu', dn.nhomCU);
  const datHang = () => showConfirm({
    title: 'Thực hiện hợp đồng', message: `Lập ${theoNCC.size} hợp đồng (số tự tạo theo hệ thống) cho: ${[...theoNCC.keys()].join(', ')}? Điều khoản đã duyệt chép sang từng hợp đồng. Hợp đồng chỉ có hiệu lực — và mới được tạm ứng / thanh toán — sau khi upload bản đã ký.`,
    onConfirm: async () => {
      try {
        let k = 0;
        const dsNCC = [...theoNCC.entries()];
        const benB = await Promise.all(dsNCC.map(([n]) => thongTinBenB(n)));
        const ds: DonHangCT[] = dsNCC.map(([nccTen, dong]) => ({
          soDH: `DH-${String(dn.soPhieu).replace(/^DNCC-/, '')}-${String(++k).padStart(2, '0')}`, nccTen,
          nccSDT: dong.find((i: any) => i.nccSDT)?.nccSDT || '',
          tong: dong.reduce((a: number, i: any) => a + (Number(i.thanhTien) || Math.round(i.nhuCau * (Number(i.donGia) || 0))), 0),
          soDong: dong.length,
          ...(dn.dieuKhoanNCC?.[nccTen] ? { dieuKhoan: dn.dieuKhoanNCC[nccTen] } : {}),
        }));
        const hd = await lapHopDong(ds.map((d, x) => ({
          ma: maHD, projectCode: dn.projectCode, projectName: dn.projectName || dn.projectCode, doiTacTen: d.nccTen, doiTacCode: benB[x].code, giaTri: d.tong,
          ref: { collection: 'supplyRequests' as const, id: dn.id, soPhieu: dn.soPhieu, soDon: d.soDH }, nguoi: ten,
        })));
        await updateDoc(doc(db, 'supplyRequests', dn.id), { donHang: ds.map((d, x) => ({ ...d, hopDong: hd[x] })), datHangBoi: ten, datHangLuc: new Date().toLocaleString('vi-VN') });
        showSuccess(`Đã lập hợp đồng ${hd.map(h => h.so).join(', ')} — tải mẫu, ký và upload bản đã ký.`);
      } catch { showError('Không lập được hợp đồng.'); }
    },
  });
  const luuHD = async (soDH: string, hd: HopDongDon) => {
    await updateDoc(doc(db, 'supplyRequests', dn.id), { donHang: donHang.map(d => d.soDH === soDH ? { ...d, hopDong: hd } : d) });
  };
  const lapHDCu = async (d: DonHangCT) => {
    const b = await thongTinBenB(d.nccTen);
    const [hd] = await lapHopDong([{ ma: maHD, projectCode: dn.projectCode, projectName: dn.projectName || dn.projectCode, doiTacTen: d.nccTen, doiTacCode: b.code, giaTri: d.tong,
      ref: { collection: 'supplyRequests', id: dn.id, soPhieu: dn.soPhieu, soDon: d.soDH }, nguoi: ten }]);
    await luuHD(d.soDH, hd);
    showSuccess(`Đã lập hợp đồng ${hd.so}.`);
  };
  const taiHD = async (d: DonHangCT) => {
    if (!d.hopDong) return;
    const b = await thongTinBenB(d.nccTen);
    await taiMauHopDong({
      ma: maHD, soHD: d.hopDong.so, soPhieu: dn.soPhieu, soDon: d.soDH, projectCode: dn.projectCode, projectName: dn.projectName || '',
      benB: d.nccTen, benBThongTin: { ...b.info, dienThoai: b.info?.dienThoai || d.nccSDT || '' }, dieuKhoan: d.dieuKhoan,
      dong: (theoNCC.get(d.nccTen) || []).map((i: any) => ({ maBOQ: i.maDong || i.wbsCode || '', name: i.materialName, unit: i.unit, quantity: Number(i.nhuCau) || 0, donGia: Number(i.donGia) || 0, ghiChu: [i.quyCach, i.ghiChu].filter(Boolean).join(' · ') })),
    });
  };

  const luuDK = async () => {
    if (!dkDH) return;
    if (!duDK(dkDH.d)) return showError('Ghi điều khoản thanh toán và thời gian giao hàng (ngày).', 'Thiếu điều khoản');
    try {
      await updateDoc(doc(db, 'supplyRequests', dn.id), { donHang: donHang.map(d => d.soDH === dkDH.soDH ? { ...d, dieuKhoan: dkDH.d, dkSuaBoi: `${ten} ${new Date().toLocaleString('vi-VN')}` } : d) });
      showSuccess(`Đã lưu điều khoản ${dkDH.soDH}.`); setDkDH(null);
    } catch { showError('Không lưu được.'); }
  };

  const moGN = (d: DonHangCT) => {
    setGn({
      ngay: new Date().toISOString().slice(0, 10), nguoiNhan: ten, nguoiGiao: '', ghiChu: '', tep: [],
      dong: (theoNCC.get(d.nccTen) || []).map((i: any) => ({ materialCode: i.materialCode, materialName: i.materialName, unit: i.unit, wbsCode: i.wbsCode, slDat: Number(i.nhuCau) || 0, slNhan: Number(i.nhuCau) || 0, donGia: Number(i.donGia) || 0, thanhTien: Math.round((Number(i.nhuCau) || 0) * (Number(i.donGia) || 0)) })),
    });
    setGnMo(d.soDH);
  };
  const taiTep = async (files: FileList | null) => {
    for (const f of Array.from(files || [])) {
      if (!/^image\/|pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { showError(`${f.name}: chỉ nhận ảnh hoặc PDF.`); continue; }
      if (f.size > 15 * 1024 * 1024) { showError(`${f.name} lớn hơn 15MB.`); continue; }
      setDangTai(n => n + 1);
      try { const r = await luuFileKyThuat(f); setGn(x => ({ ...x, tep: [...x.tep, { id: r.id, name: r.name, size: r.size, fileId: r.id }] })); }
      catch { showError(`Không tải được ${f.name}.`); }
      finally { setDangTai(n => n - 1); }
    }
  };
  const giaTriGN = gn.dong.reduce((a, d) => a + d.thanhTien, 0);
  const luuGN = async () => {
    if (!gnMo) return;
    if (gn.dong.every(d => !(d.slNhan > 0))) return showError('Nhập số lượng thực nhận cho ít nhất một dòng.', 'Thiếu số lượng');
    if (batBuocTep() && !gn.tep.length) return showError('Upload ảnh phiếu giao hàng / biên bản giao nhận có chữ ký.', 'Thiếu chứng từ');
    if (!gn.nguoiNhan.trim() || !gn.nguoiGiao.trim()) return showError('Ghi tên người nhận (công trường) và người giao (NCC).', 'Thiếu người ký');
    if (dangTai > 0) return showError('Đang tải ảnh, chờ một chút.');
    try {
      const d = donHang.find(x => x.soDH === gnMo)!;
      const ghi: GiaoNhanDH = { ...gn, nguoiNhan: gn.nguoiNhan.trim(), nguoiGiao: gn.nguoiGiao.trim(), ghiChu: gn.ghiChu.trim(), giaTri: giaTriGN, boi: ten, luc: new Date().toLocaleString('vi-VN') };
      await updateDoc(doc(db, 'supplyRequests', dn.id), { donHang: donHang.map(x => x.soDH === gnMo ? { ...x, giaoNhan: ghi } : x) });
      const thieu = gn.dong.filter(x => x.slNhan < x.slDat);
      await addDoc(collection(db, 'notifications'), {
        title: `Giao nhận ${d.soDH} · ${d.nccTen}`,
        content: `${ten} xác nhận nhận hàng ${dn.projectCode} — giá trị thực nhận ${tienVN(giaTriGN)} đ / đặt ${tienVN(d.tong)} đ${thieu.length ? `, ${thieu.length} dòng nhận thiếu` : ''}.`,
        type: thieu.length ? 'warning' : 'info', targetRoles: ['project_manager'], targetUsers: dn.createdBy ? [dn.createdBy] : [], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
      }).catch(() => {});
      showSuccess(`Đã ghi giao nhận ${d.soDH}.`); setGnMo(null);
    } catch { showError('Không lưu được giao nhận.'); }
  };

  return (
    <div className="space-y-4">
      {/* Điều khoản theo NCC (duyệt cùng phiếu) */}
      {theoNCC.size > 0 && (
        <div>
          <div className={nhanCls}>Điều khoản thanh toán · thời gian giao hàng theo NCC</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {[...theoNCC.entries()].map(([nccTen, dong]) => {
              const d = { ...DK_RONG, ...(dn.dieuKhoanNCC?.[nccTen] || {}) };
              const tong = dong.reduce((a: number, i: any) => a + (Number(i.thanhTien) || 0), 0);
              return (
                <div key={nccTen} className="rounded-lg border border-emerald-200 bg-emerald-100 p-3 space-y-1 text-[11px] text-slate-700">
                  <div className="flex items-center justify-between gap-2"><b className="text-xs text-slate-800">{nccTen}</b><span className="text-[10px] font-black text-emerald-700">{dong.length} dòng · {tienVN(tong)} đ</span></div>
                  <div className="flex items-start gap-1.5"><Wallet size={12} className="text-slate-400 mt-0.5 shrink-0" /><span>{d.tamUng > 0 ? `Tạm ứng ${d.tamUng}% (${tienVN(Math.round(tong * d.tamUng / 100))} đ) · ` : ''}{d.thanhToan || <i className="text-slate-400">chưa ghi điều khoản thanh toán</i>}</span></div>
                  <div className="flex items-start gap-1.5"><CalendarClock size={12} className="text-slate-400 mt-0.5 shrink-0" /><span>{d.soNgay > 0 ? `Giao trong ${d.soNgay} ngày${(d.ketThuc || congNgay(d.batDau, d.soNgay)) ? ` · dự kiến ${ngayVN(d.ketThuc || congNgay(d.batDau, d.soNgay))}` : ''}` : <i className="text-slate-400">chưa ghi thời gian giao hàng</i>}</span></div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Đặt hàng */}
      {daDuyet && donHang.length === 0 && (
        <div className="p-3 rounded-lg border border-sky-200 bg-sky-100 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-[11px] text-sky-900"><b>Đã duyệt · chờ thực hiện hợp đồng.</b> QLDA / CHT lập {theoNCC.size} hợp đồng theo NCC (số tự tạo), tải mẫu, ký và upload bản đã ký; hợp đồng có hiệu lực mới đề nghị tạm ứng / thanh toán, sau đó giao nhận hàng hoá.</span>
          {quyenLap && (
            <button onClick={datHang} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase hover:bg-indigo-700 cursor-pointer"><Package size={13} /> Thực hiện hợp đồng ({theoNCC.size})</button>
          )}
        </div>
      )}

      {donHang.length > 0 && (
        <div className="space-y-1">
          <div className={nhanCls}>Hợp đồng thực hiện · đơn hàng</div>
          {donHang.map(d => {
            const g = d.giaoNhan;
            const chenh = g ? g.giaTri - d.tong : 0;
            return (
              <div key={d.soDH} className="rounded-lg border border-slate-200 text-xs">
                <div className="flex items-center gap-2 px-3 py-2 flex-wrap">
                  <Package size={13} className="text-indigo-600" />
                  <b>{d.soDH}</b><span className="text-slate-600">{d.nccTen}{d.nccSDT ? ` · ${d.nccSDT}` : ''} · {d.soDong} dòng</span>
                  {!g && quaHan(d.dieuKhoan) > 0 && <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-lg">Trễ giao {quaHan(d.dieuKhoan)} ngày</span>}
                  <span className="ml-auto text-slate-500">Giá trị đặt <b className="text-slate-800">{tienVN(d.tong)} đ</b></span>
                  {g && <span className="text-emerald-700">· Thực nhận <b>{tienVN(g.giaTri)} đ</b>{chenh ? <span className={chenh > 0 ? 'text-rose-600' : 'text-amber-700'}> ({chenh > 0 ? '+' : ''}{tienVN(chenh)})</span> : ''}</span>}
                  {!g && quyenLap && dkDH?.soDH !== d.soDH && (
                    <button onClick={() => setDkDH({ soDH: d.soDH, d: { ...DK_RONG, ...(d.dieuKhoan || {}) } })} title="Sửa điều khoản thanh toán, thời gian giao hàng"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Pencil size={13} /></button>
                  )}
                  {!g && quyenNhan && gnMo !== d.soDH && (
                    <button onClick={() => moGN(d)} className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><Truck size={12} /> Giao nhận hàng hoá</button>
                  )}
                </div>
                {dkDH?.soDH === d.soDH ? (
                  <div className="px-3 py-2 border-t border-slate-200 bg-slate-100 space-y-2">
                    <ODieuKhoanHang d={dkDH.d} onDoi={x => setDkDH({ ...dkDH, d: x })} batBuoc />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setDkDH(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-black text-slate-600 hover:bg-white cursor-pointer">Huỷ</button>
                      <button onClick={luuDK} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 cursor-pointer">Lưu điều khoản</button>
                    </div>
                  </div>
                ) : (
                  <div className="px-3 py-1.5 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                    <span className="flex items-center gap-1.5"><Wallet size={12} className="text-slate-400" />{d.dieuKhoan?.tamUng ? `Tạm ứng ${d.dieuKhoan.tamUng}% (${tienVN(Math.round(d.tong * d.dieuKhoan.tamUng / 100))} đ) · ` : ''}{d.dieuKhoan?.thanhToan || <i className="text-amber-700">chưa có điều khoản thanh toán</i>}</span>
                    <span className="flex items-center gap-1.5"><CalendarClock size={12} className="text-slate-400" />{d.dieuKhoan?.soNgay ? `Giao trong ${d.dieuKhoan.soNgay} ngày${(d.dieuKhoan.ketThuc || congNgay(d.dieuKhoan.batDau, d.dieuKhoan.soNgay)) ? ` · dự kiến ${ngayVN(d.dieuKhoan.ketThuc || congNgay(d.dieuKhoan.batDau, d.dieuKhoan.soNgay))}` : ''}` : <i className="text-amber-700">chưa có thời gian giao hàng</i>}</span>
                    {d.dkSuaBoi && <span className="text-slate-400">· sửa bởi {d.dkSuaBoi}</span>}
                  </div>
                )}
                <OHopDongDon hd={d.hopDong} quyen={quyenLap} onLap={() => lapHDCu(d)} taiMau={() => taiHD(d)} onLuu={hd => luuHD(d.soDH, hd)} />
                <ThanhToanGK kieu="vt" quyenLap={quyenLap}
                  p={{ id: dn.id, soPhieu: dn.soPhieu, projectCode: dn.projectCode, projectName: dn.projectName, loai: 'vat_tu', ceoBoi: dn.ceoBoi, qldaBoi: dn.qldaBoi }}
                  g={{ soGK: d.soDH, nhaThau: d.nccTen, tong: d.tong, dieuKhoan: d.dieuKhoan, ...(d.hopDong ? { hopDong: d.hopDong } : {}), ...(g ? { quyetToan: { giaTri: g.giaTri } } : {}) }} />
                {gnMo === d.soDH && (
                  <div className="px-3 py-3 border-t border-slate-200 bg-indigo-100 space-y-2">
                    <div className="text-[10px] font-black text-indigo-800 uppercase tracking-widest">Giao nhận hàng hoá · {d.soDH} · {d.nccTen}</div>
                    <div className="overflow-x-auto rounded-lg border border-indigo-200 bg-white">
                      <table className="min-w-full text-left text-[11px]">
                        <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                          <tr><th className="px-2 py-1.5">Vật tư / sản phẩm</th><th className="px-2 py-1.5 w-20 text-right">SL đặt</th><th className="px-2 py-1.5 w-28 text-right">SL thực nhận</th><th className="px-2 py-1.5 w-24 text-right">Đơn giá</th><th className="px-2 py-1.5 w-28 text-right">Giá trị nhận</th></tr>
                        </thead>
                        <tbody>
                          {gn.dong.map((x, k) => (
                            <tr key={k} className="border-t border-slate-200">
                              <td className="px-2 py-1.5"><div className="font-bold text-slate-700">{x.materialName}</div><div className="flex items-center gap-1 text-[10px] text-slate-400">{x.wbsCode && <span>WBS {x.wbsCode} ·</span>}<MaVatTuCopy ma={x.materialCode} iconSize={10} /></div></td>
                              <td className="px-2 py-1.5 text-right">{x.slDat} {x.unit}</td>
                              <td className="px-2 py-1.5 text-right">
                                <input type="number" min={0} value={x.slNhan || ''} onChange={e => { const v = Math.max(0, Number(e.target.value) || 0); setGn(y => ({ ...y, dong: y.dong.map((z, j) => j === k ? { ...z, slNhan: v, thanhTien: Math.round(v * z.donGia) } : z) })); }}
                                  className={`${oNho} w-full text-right ${x.slNhan < x.slDat ? 'border-amber-400' : ''}`} />
                              </td>
                              <td className="px-2 py-1.5 text-right text-slate-600">{tienVN(x.donGia)}</td>
                              <td className="px-2 py-1.5 text-right font-black text-slate-800">{tienVN(x.thanhTien)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot><tr className="border-t border-slate-200 bg-slate-100"><td colSpan={4} className="px-2 py-1.5 text-right text-[10px] font-black text-slate-500 uppercase tracking-widest">Giá trị thực nhận</td><td className="px-2 py-1.5 text-right font-black text-slate-900">{tienVN(giaTriGN)}</td></tr></tfoot>
                      </table>
                    </div>
                    <div className="grid grid-cols-12 gap-1.5">
                      <label className="col-span-4 md:col-span-2 text-[10px] font-bold text-slate-600">Ngày nhận
                        <input type="date" value={gn.ngay} onChange={e => setGn(x => ({ ...x, ngay: e.target.value }))} className={`${oNho} w-full mt-0.5`} />
                      </label>
                      <label className="col-span-8 md:col-span-3 text-[10px] font-bold text-slate-600">Người nhận (công trường) *
                        <input value={gn.nguoiNhan} onChange={e => setGn(x => ({ ...x, nguoiNhan: e.target.value }))} className={`${oNho} w-full mt-0.5`} />
                      </label>
                      <label className="col-span-6 md:col-span-3 text-[10px] font-bold text-slate-600">Người giao (NCC) *
                        <input value={gn.nguoiGiao} onChange={e => setGn(x => ({ ...x, nguoiGiao: e.target.value }))} className={`${oNho} w-full mt-0.5`} />
                      </label>
                      <label className="col-span-6 md:col-span-4 text-[10px] font-bold text-slate-600">Ghi chú (thiếu / lỗi / đổi trả…)
                        <input value={gn.ghiChu} onChange={e => setGn(x => ({ ...x, ghiChu: e.target.value }))} className={`${oNho} w-full mt-0.5`} />
                      </label>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button type="button" title="Tải mẫu biên bản giao nhận điền sẵn — in ra ký rồi chụp / scan tải lên"
                        onClick={() => taiBienBan({
                          kieu: 'giao_nhan', soGK: d.soDH, soPhieu: dn.soPhieu, projectCode: dn.projectCode, projectName: dn.projectName || '',
                          benB: d.nccTen, tenLoaiBenB: 'Nhà cung cấp', daiDienA: gn.nguoiNhan, daiDienB: gn.nguoiGiao, ngay: gn.ngay, ghiChu: gn.ghiChu,
                          dong: gn.dong.map(x => ({ maBOQ: x.wbsCode || x.materialCode, name: x.materialName, unit: x.unit, klGiao: x.slDat, donGiaGiao: x.donGia, klThucTe: x.slNhan, donGiaThucTe: x.donGia })),
                          dieuKhoan: moTaDKHang(d.dieuKhoan),
                        }).catch(() => showError('Không tạo được file biên bản.'))}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">
                        <FileText size={12} /> Tải mẫu biên bản (.docx)
                      </button>
                      <label className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-dashed border-indigo-300 bg-white text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer">
                        <Upload size={12} /> Ảnh phiếu giao hàng / biên bản *
                        <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={e => { taiTep(e.target.files); e.target.value = ''; }} />
                      </label>
                      {gn.tep.map(t => (
                        <span key={t.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-700">
                          <FileText size={11} className="text-slate-400" />
                          <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))} className="max-w-[180px] truncate hover:text-indigo-700 cursor-pointer">{t.name}</button>
                          <button onClick={() => setGn(x => ({ ...x, tep: x.tep.filter(y => y.id !== t.id) }))} className="p-0.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>
                        </span>
                      ))}
                      {dangTai > 0 && <span className="text-[11px] text-slate-500 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> đang tải</span>}
                    </div>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setGnMo(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
                      <button onClick={luuGN} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 cursor-pointer"><ClipboardCheck size={12} /> Xác nhận giao nhận</button>
                    </div>
                  </div>
                )}
                {g && (
                  <div className="px-3 py-2 border-t border-slate-200 bg-emerald-100 space-y-1">
                    <div className="text-emerald-800">Giao nhận {ngayVN(g.ngay)} · nhận: <b>{g.nguoiNhan}</b> · giao (NCC): <b>{g.nguoiGiao}</b> · ghi bởi {g.boi} {g.luc}</div>
                    <div className="overflow-x-auto rounded-lg border border-emerald-200 bg-white">
                      <table className="min-w-full text-left text-[11px]">
                        <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                          <tr><th className="px-2 py-1">Vật tư / sản phẩm</th><th className="px-2 py-1 text-right">SL đặt</th><th className="px-2 py-1 text-right">Thực nhận</th><th className="px-2 py-1 text-right">Giá trị nhận</th></tr>
                        </thead>
                        <tbody>
                          {g.dong.map((x, k) => (
                            <tr key={k} className="border-t border-slate-200">
                              <td className="px-2 py-1">{x.materialName}</td>
                              <td className="px-2 py-1 text-right">{x.slDat} {x.unit}</td>
                              <td className={`px-2 py-1 text-right font-bold ${x.slNhan < x.slDat ? 'text-amber-700' : 'text-slate-800'}`}>{x.slNhan}</td>
                              <td className="px-2 py-1 text-right">{tienVN(x.thanhTien)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {g.ghiChu && <div className="text-emerald-800">Ghi chú: {g.ghiChu}</div>}
                    <div className="flex flex-wrap gap-1">
                      {g.tep.map(t => (
                        <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
                          className="px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer max-w-[220px] truncate">{t.name}</button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {dn.datHangLuc && <p className="text-[11px] text-emerald-700 text-right">Lập hợp đồng {dn.datHangLuc}{dn.datHangBoi ? ` · ${dn.datHangBoi}` : ''} · ký, upload hợp đồng → tạm ứng / thanh toán, giao nhận hàng hoá trên từng đơn</p>}
        </div>
      )}
    </div>
  );
};
