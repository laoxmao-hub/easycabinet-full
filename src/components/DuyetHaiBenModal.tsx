/**
 * DUYỆT PO / BÁO GIÁ 2 BÊN (NCC có hợp đồng nguyên tắc)
 *  - Bên mua: người có thẩm quyền mua hàng bấm duyệt.
 *  - NCC: ghi người xác nhận phía NCC, ngày, và tải bản PO / báo giá có ký / đóng dấu xác nhận.
 * Đủ cả hai bên mới lập được đề nghị thanh toán.
 */
import { CheckCircle2, Circle, FileSignature, FileText, Loader2, Upload, X } from 'lucide-react';
import React, { useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { docTepChungTu, moTepChungTu, type TepChoLuu } from '../lib/chungTuKho';
import { docTepDuyet, luuDuyetHaiBen } from '../lib/duyetHaiBen';
import type { HopDong } from '../lib/hopDong';
import type { DuyetHaiBen } from '../lib/trangThaiMuaHang';

const homNay = () => new Date().toISOString().slice(0, 10);
const tien = (n: number) => (n || 0).toLocaleString('vi-VN');

export const DuyetHaiBenModal: React.FC<{
  po: any;
  hd: HopDong | null;
  nguoi: string;
  /** Được duyệt thay mặt bên mua (CEO / Trưởng BP mua hàng) */
  duyetBenMua: boolean;
  /** Được ghi nhận xác nhận của NCC (nhân viên mua hàng trở lên) */
  ghiNCC: boolean;
  onClose: () => void;
}> = ({ po, hd, nguoi, duyetBenMua, ghiNCC, onClose }) => {
  const { showSuccess, showError } = useAlert();
  const cu: DuyetHaiBen = po.duyet2Ben || { loai: 'po' };
  const [loai, setLoai] = useState<DuyetHaiBen['loai']>(cu.loai || 'po');
  const [benMua, setBenMua] = useState(cu.benMua);
  const [nguoiNCC, setNguoiNCC] = useState(cu.ncc?.nguoi || '');
  const [ngayNCC, setNgayNCC] = useState(cu.ncc?.ngay || homNay());
  const [tepMoi, setTepMoi] = useState<TepChoLuu[]>([]);
  const [dangLuu, setDangLuu] = useState(false);
  const inRef = useRef<HTMLInputElement>(null);

  const tepCu = cu.tep || [];
  const coTep = tepCu.length + tepMoi.length > 0;
  const nccDu = !!nguoiNCC.trim() && !!ngayNCC && coTep;
  const tenCT = loai === 'bao_gia' ? 'báo giá' : 'PO';

  const chonTep = async (fs: FileList | null) => {
    const { moi, loi } = await docTepChungTu(fs);
    if (moi.length) setTepMoi(x => [...x, ...moi]);
    if (loi.length) showError(loi.join('\n'), 'Có tệp chưa thêm được');
  };
  const xemTepCu = async (id: string, ten?: string) => {
    const url = await docTepDuyet(id).catch(() => '');
    if (url) moTepChungTu(url, ten); else showError('Không mở được tệp.');
  };

  const luu = async () => {
    if (nguoiNCC.trim() && !coTep) return showError(`Tải bản ${tenCT} có ký / đóng dấu xác nhận của NCC.`, 'Thiếu bản xác nhận');
    setDangLuu(true);
    try {
      const luc = new Date().toLocaleString('vi-VN');
      const d: DuyetHaiBen = {
        loai,
        ...(benMua ? { benMua } : {}),
        ...(nccDu ? { ncc: { nguoi: nguoiNCC.trim(), ngay: ngayNCC, ghiNhanBoi: cu.ncc?.ghiNhanBoi || nguoi, luc: cu.ncc?.luc || luc } } : {}),
        tep: tepCu,
      };
      const kq = await luuDuyetHaiBen(po, d, tepMoi.map(t => ({ ...t, nhom: 'khac' })), hd, nguoi);
      showSuccess(kq.du
        ? `${po.soPO} đã duyệt 2 bên — chuyển bước lập đề nghị thanh toán.`
        : `Đã lưu. ${po.soPO} còn chờ ${[!d.benMua && 'bên mua duyệt', !d.ncc && 'NCC xác nhận'].filter(Boolean).join(' và ')}.`);
      onClose();
    } catch (e) {
      console.error('Lỗi duyệt 2 bên:', e);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const nhan = 'block text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5';
  const o = 'w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 outline-none focus:border-indigo-500 disabled:bg-slate-100';

  return (
    <div className="fixed inset-0 z-[110] bg-black/60 flex items-center justify-center p-4" onClick={onClose} data-duyet-2-ben>
      <div className="bg-white w-full overflow-y-auto rounded-lg border border-gray-100 shadow-xl max-h-[calc(100dvh-2rem)] cua-so-lon" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3 sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 flex items-center gap-2"><FileSignature size={16} className="text-indigo-600" /> Duyệt PO / báo giá 2 bên</h3>
            <p className="text-xs text-slate-500 mt-1">
              <span className="font-mono font-black text-slate-700">{po.soPO}</span> · {po.supplierName} · dự án {po.projectCode} · {tien(Number(po.tongTien) || 0)} đ
              {hd && <b>{` · HĐ nguyên tắc ${hd.soHD}`}</b>}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer" title="Đóng"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-5">
          <p className="text-xs text-slate-600 bg-slate-100 rounded-lg px-3 py-2">
            {`NCC đã có hợp đồng nguyên tắc nên không lập hợp đồng riêng cho đơn này. Đơn chỉ chuyển sang lập đề nghị thanh toán khi ${tenCT} được bên mua duyệt và NCC xác nhận.`}
          </p>

          <div>
            <label className={nhan}>Chứng từ được duyệt</label>
            <div className="flex gap-2">
              {([['po', 'Đơn đặt hàng (PO)'], ['bao_gia', 'Báo giá của NCC']] as const).map(([k, t]) => (
                <button key={k} type="button" disabled={!ghiNCC && !duyetBenMua} onClick={() => setLoai(k)}
                  className={`flex-1 px-3 py-2.5 rounded-lg border text-sm font-bold cursor-pointer ${loai === k ? 'border-indigo-500 bg-indigo-100 text-indigo-800' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>{t}</button>
              ))}
            </div>
          </div>

          {/* Bên mua */}
          <div className="rounded-lg border border-slate-200 p-4">
            <div className="flex items-center gap-2 mb-2">
              {benMua ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Circle size={18} className="text-slate-300" />}
              <span className="text-sm font-black text-slate-800">1. Bên mua duyệt</span>
            </div>
            {benMua ? (
              <div className="flex items-center justify-between gap-3 text-xs text-slate-600">
                <span className="text-slate-800">{`Đã duyệt bởi ${benMua.boi} · ${benMua.luc}`}</span>
                {duyetBenMua && <button type="button" onClick={() => setBenMua(undefined)} className="text-rose-600 font-bold hover:underline cursor-pointer">Huỷ duyệt</button>}
              </div>
            ) : duyetBenMua ? (
              <button type="button" onClick={() => setBenMua({ boi: nguoi, luc: new Date().toLocaleString('vi-VN') })}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-black uppercase tracking-wider hover:bg-emerald-700 cursor-pointer">{`Duyệt ${tenCT} thay mặt bên mua`}</button>
            ) : (
              <p className="text-xs text-amber-700">Chờ CEO / Trưởng bộ phận mua hàng duyệt.</p>
            )}
          </div>

          {/* NCC */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2">
              {nccDu ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Circle size={18} className="text-slate-300" />}
              <span className="text-sm font-black text-slate-800">2. NCC xác nhận</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className={nhan}>Người xác nhận phía NCC</label>
                <input value={nguoiNCC} onChange={e => setNguoiNCC(e.target.value)} disabled={!ghiNCC} placeholder="Họ tên, chức vụ" className={o} />
              </div>
              <div>
                <label className={nhan}>Ngày xác nhận</label>
                <input type="date" value={ngayNCC} onChange={e => setNgayNCC(e.target.value)} disabled={!ghiNCC} className={o} />
              </div>
            </div>
            <div>
              <label className={nhan}>{`Bản ${tenCT} có ký / đóng dấu xác nhận của NCC`}</label>
              <div className="flex flex-wrap gap-2">
                {tepCu.map(t => (
                  <button key={t.id} type="button" onClick={() => xemTepCu(t.id, t.ten)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-700 hover:border-indigo-400 cursor-pointer">
                    <FileText size={13} className="text-rose-600" /> {t.ten}
                  </button>
                ))}
                {tepMoi.map((t, i) => (
                  <span key={i} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-100 text-xs font-semibold text-indigo-800">
                    <FileText size={13} /> {t.ten}
                    <button type="button" onClick={() => setTepMoi(x => x.filter((_, k) => k !== i))} className="text-indigo-400 hover:text-rose-600 cursor-pointer" title="Bỏ tệp"><X size={12} /></button>
                  </span>
                ))}
                {ghiNCC && (
                  <button type="button" onClick={() => inRef.current?.click()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 text-xs font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 cursor-pointer">
                    <Upload size={13} /> Tải ảnh / PDF
                  </button>
                )}
                <input ref={inRef} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={e => { const f = e.target.files; chonTep(f); e.target.value = ''; }} />
              </div>
              {!coTep && <p className="text-[11px] text-slate-400 mt-1.5">{`Ảnh chụp hoặc PDF (tối đa 950 KB) bản ${tenCT} NCC đã ký / đóng dấu, hoặc email xác nhận của NCC.`}</p>}
            </div>
            {cu.ncc && <p className="text-[11px] text-slate-500">{`Ghi nhận bởi ${cu.ncc.ghiNhanBoi} · ${cu.ncc.luc}`}</p>}
          </div>
        </div>

        <div className="px-5 py-4 border-t border-gray-100 flex items-center justify-between gap-3 sticky bottom-0 bg-white">
          <span className={`text-xs font-bold ${benMua && nccDu ? 'text-emerald-700' : 'text-amber-700'}`}>
            {benMua && nccDu ? 'Đủ 2 bên — lưu để chuyển bước lập ĐNTT' : `Còn chờ ${[!benMua && 'bên mua', !nccDu && 'NCC'].filter(Boolean).join(', ')}`}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={luu} disabled={dangLuu || (!ghiNCC && !duyetBenMua)} data-luu-duyet-2-ben
              className="flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-xs font-black uppercase tracking-wider hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
