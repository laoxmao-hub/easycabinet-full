/**
 * KẾ HOẠCH DUYỆT CẤP TỪ KHO cho phiếu công trường xin cấp (supplyRequests nguon 'cong_truong_xuat_xuong').
 * Mỗi dòng: tồn, phần của dự án, khả dụng, phần giữ cho dự án khác. Kế hoạch nhập số cho xuất:
 *   ≤ khả dụng          → xuất bình thường
 *   > khả dụng          → lấy từ phần giữ của dự án khác (Kế hoạch có quyền) — hệ thống lập ĐNVT bù khi kho xuất
 * Duyệt → lập đề nghị xuất kho gửi thủ kho (lib/capKhoKeHoach.ts).
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Send, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useAlert } from '../lib/AlertContext';
import { useDanhMucVatTu } from '../lib/danhMucVatTu';
import MaVatTuCopy from './MaVatTuCopy';
import { tinhPhanBo, useTonPhanBo } from '../lib/tonPhanBo';
import { chiaPhanGiu, keHoachYeuCauXuatKho, type PhanGiu } from '../lib/capKhoKeHoach';
import { haiCotThuongHieu } from '../lib/thuongHieu';

const lam = (n: number) => Math.round(n * 100) / 100;

export const KeHoachDuyetCapKho: React.FC<{ dn: any; onClose: () => void; onXong?: () => void }> = ({ dn, onClose, onXong }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const { ds: danhMuc } = useDanhMucVatTu();
  const daTai = useTonPhanBo();
  const [sl, setSl] = useState<Record<number, number>>({});
  const [ghiChu, setGhiChu] = useState('');
  const [dangLuu, setDangLuu] = useState(false);
  const [xacNhanBu, setXacNhanBu] = useState(false);

  const dong = useMemo(() => (dn.items || []).map((i: any, k: number) => {
    const pb = tinhPhanBo(danhMuc, { materialCode: i.materialCode, maThuongHieu: i.maThuongHieu, brand: i.brand }, dn.projectCode);
    // Phần chờ cấp của CHÍNH phiếu này không tính vào khả dụng của nó
    const cuaPhieu = lam(pb.choCap.filter(c => c.soPhieu === dn.soPhieu).reduce((a, c) => a + c.sl, 0));
    const khaDung = lam(Math.min(pb.ton, pb.khaDung + cuaPhieu));
    const deNghi = Number(i.nhuCau) || 0;
    const xinGiu = Number(i.slXinPhanGiu) || 0;
    const toiDa = lam(Math.max(0, Math.min(deNghi, khaDung + pb.tongGiuKhac, pb.ton)));
    const macDinh = lam(Math.min(deNghi, khaDung + (xinGiu > 0 ? Math.min(xinGiu, pb.tongGiuKhac) : 0), toiDa));
    const chon = Math.min(toiDa, Math.max(0, sl[k] ?? macDinh));
    const giu: PhanGiu[] = chiaPhanGiu(pb, chon, khaDung, dn.projectCode);
    return { i, k, pb, khaDung, deNghi, xinGiu, toiDa, chon: lam(chon), giu };
  }), [dn, danhMuc, sl, daTai]);

  const coPhanGiu = dong.some((d: any) => d.giu.length);
  const tongXuat = dong.filter((d: any) => d.chon > 0).length;

  const duyet = async () => {
    if (!tongXuat) return showError('Chưa có dòng nào cho xuất. Không cấp được thì bấm Từ chối ở phiếu.', 'Chưa có số lượng');
    if (coPhanGiu && !xacNhanBu) return showError('Có dòng lấy từ phần tồn giữ cho dự án khác — đánh dấu xác nhận đề nghị vật tư bù lại.', 'Cần xác nhận bù');
    setDangLuu(true);
    try {
      const kq = await keHoachYeuCauXuatKho(dn, dong.map((d: any) => ({ k: d.k, sl: d.chon, dungPhanGiu: d.giu })),
        { uid: user?.uid || '', ten: userProfile?.ten_that || user?.displayName || 'Kế hoạch', email: user?.email || '' }, ghiChu);
      showSuccess(`Đã lập phiếu yêu cầu xuất ${tongXuat} mã — chờ Giám đốc nhà máy duyệt rồi thủ kho lập phiếu xuất.${kq.traLai ? ` ${kq.traLai} dòng cấp ít hơn đề nghị — trả lại phần phải mua của phiếu công trường.` : ''}${coPhanGiu ? ' Khi kho xuất, hệ thống lập ĐNVT bù cho dự án bị lấy phần giữ.' : ''}`);
      onXong?.();
      onClose();
    } catch (e: any) {
      console.error('Lỗi Kế hoạch duyệt cấp kho:', e);
      showError(e?.message || 'Không lập được đề nghị xuất kho. Vui lòng thử lại.');
    } finally { setDangLuu(false); }
  };

  const th = 'px-2 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500';
  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center p-4" data-ke-hoach-duyet-cap>
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800">{`Kế hoạch duyệt cấp từ kho · ${dn.soPhieu}`}</h3>
            <p className="text-xs text-slate-500 mt-1">{`Công trường ${dn.projectCode}${dn.tuDNVTSo ? ` · ĐNVT ${dn.tuDNVTSo}` : ''} · người lập ${dn.createdByName || '—'}. Duyệt sẽ lập phiếu yêu cầu xuất kho → Giám đốc nhà máy duyệt → thủ kho lập phiếu xuất.`}</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 overflow-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg border border-emerald-200 bg-emerald-100 px-3 py-2 text-emerald-800"><b>Khả dụng</b> — tồn không dùng cho dự án nào (và phần của chính dự án): cho xuất bình thường.</div>
            <div className="rounded-lg border border-violet-200 bg-violet-100 px-3 py-2 text-violet-800"><b>Giữ cho dự án khác</b> — chỉ Kế hoạch được cho xuất; bắt buộc đề nghị vật tư bù lại cho dự án đó.</div>
            <div className="rounded-lg border border-amber-200 bg-amber-100 px-3 py-2 text-amber-800"><b>Không cấp được</b> — số còn thiếu trả lại phần phải mua của phiếu công trường (quy trình mua đã có).</div>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr>
                  <th className={th}>Vật tư</th>
                  <th className={th}>Mã TH</th>
                  <th className={th}>Tên TH</th>
                  <th className={`${th} text-right`}>Đề nghị</th>
                  <th className={`${th} text-right`}>Tồn</th>
                  <th className={`${th} text-right`}>Khả dụng</th>
                  <th className={th}>Giữ cho dự án khác</th>
                  <th className={`${th} text-right w-32`}>Cho xuất</th>
                  <th className={th}>Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dong.map((d: any) => {
                  const t = haiCotThuongHieu({ maThuongHieu: d.i.maThuongHieu, brand: d.i.brand });
                  const giuKhac = d.pb.giu.filter((g: any) => g.projectCode !== dn.projectCode);
                  const thieu = lam(d.deNghi - d.chon);
                  return (
                    <tr key={d.k} data-dong-kh={d.k} className={d.giu.length ? 'bg-violet-100/40' : ''}>
                      <td className="px-2 py-2">
                        <p className="text-xs font-black text-slate-800">{d.i.materialName}</p>
                        <MaVatTuCopy ma={d.i.materialCode} className="text-[10px] font-mono text-slate-400" iconSize={10} />
                      </td>
                      <td className="px-2 py-2 text-[11px] font-mono text-slate-600">{t.ma || '—'}</td>
                      <td className="px-2 py-2 text-[11px] text-slate-600">{t.ten || '—'}</td>
                      <td className="px-2 py-2 text-right text-xs font-black text-slate-800">
                        {`${d.deNghi} ${d.i.unit || ''}`}
                        {d.xinGiu > 0 && <span className="block text-[10px] font-bold text-amber-700">{`xin dùng phần giữ ${d.xinGiu}`}</span>}
                      </td>
                      <td className="px-2 py-2 text-right text-xs font-mono text-slate-700">{daTai ? d.pb.ton : '…'}</td>
                      <td className="px-2 py-2 text-right text-xs font-black font-mono text-emerald-700">
                        {daTai ? d.khaDung : '…'}
                        {d.pb.cuaDuAn > 0 && <span className="block text-[10px] font-semibold">{`gồm của ${dn.projectCode} ${d.pb.cuaDuAn}`}</span>}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-violet-700">
                        {giuKhac.length ? giuKhac.map((g: any) => <span key={g.projectCode} className="block">{`${g.projectCode}: ${g.sl}`}</span>) : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input type="number" min={0} max={d.toiDa} step="0.01" value={d.chon} data-sl-kh={d.k}
                          onChange={e => setSl(s => ({ ...s, [d.k]: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-lg text-sm font-black text-right outline-none focus:border-indigo-500" />
                        <span className="block text-[10px] text-slate-400">{`tối đa ${d.toiDa}`}</span>
                        {d.chon < d.toiDa && d.khaDung < d.toiDa && (
                          <button type="button" onClick={() => setSl(s => ({ ...s, [d.k]: d.toiDa }))} className="text-[10px] font-black text-violet-700 hover:underline cursor-pointer" data-cho-dung-giu={d.k}>Cho dùng phần giữ</button>
                        )}
                      </td>
                      <td className="px-2 py-2 text-[11px]">
                        {d.giu.length > 0 && (
                          <span className="block font-bold text-violet-800" data-bu-lai>{`Lấy phần giữ: ${d.giu.map((g: PhanGiu) => `${g.projectCode} ${g.sl}`).join(', ')} → lập ĐNVT bù`}</span>
                        )}
                        {thieu > 0 && <span className="block text-amber-700">{`${thieu} không cấp — trả về phải mua`}</span>}
                        {!d.giu.length && thieu <= 0 && <span className="text-emerald-700 font-bold">Đủ</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {coPhanGiu && (
            <label className="flex items-start gap-2 rounded-lg border border-violet-300 bg-violet-100 px-3 py-2 text-xs text-violet-900 cursor-pointer" data-xac-nhan-bu>
              <input type="checkbox" checked={xacNhanBu} onChange={e => setXacNhanBu(e.target.checked)} className="mt-0.5" />
              <span><b>Kế hoạch cho xuất phần tồn đang giữ cho dự án khác</b> và đề nghị vật tư bù lại. Khi thủ kho xuất, hệ thống tự lập ĐNVT bù cho từng dự án bị lấy (chờ duyệt như đề nghị vật tư thường: kho có thì cấp, thiếu thì mua).</span>
            </label>
          )}
          <label className="block">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ghi chú trên phiếu yêu cầu xuất</span>
            <input value={ghiChu} onChange={e => setGhiChu(e.target.value)} placeholder="VD: giao trước 8h sáng mai"
              className="mt-1 w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-indigo-500" />
          </label>
        </div>
        <div className="px-5 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            {coPhanGiu && <AlertTriangle size={13} className="text-violet-600" />}
            {`${tongXuat}/${dong.length} mã cho xuất${coPhanGiu ? ' · có lấy phần giữ dự án khác' : ''}`}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={duyet} disabled={dangLuu || !daTai} data-kh-gui-kho
              className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-black hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
              {dangLuu ? <Loader2 size={14} className="animate-spin" /> : coPhanGiu ? <Send size={14} /> : <CheckCircle2 size={14} />} Duyệt & đề nghị xuất kho
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default KeHoachDuyetCapKho;
