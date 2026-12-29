/**
 * Ô hợp đồng của một phiếu giao khoán / đơn đặt hàng (bước "Thực hiện hợp đồng"):
 * số hợp đồng tự tạo · tải mẫu (.docx) · upload bản đã ký → hiệu lực (mới được tạm ứng / thanh toán).
 */
import { CheckCircle2, Eye, FileCheck2, FileText, Loader2, Upload, X } from 'lucide-react';
import React, { useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { ghiHieuLuc, type HopDongDon, type TepHDCT } from '../lib/hopDongCongTruong';
import { batBuocTep, GHI_CHU_DEMO_TEP } from '../lib/banDemo';

const oNho = 'px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600';

export const OHopDongDon: React.FC<{
  hd?: HopDongDon;
  quyen: boolean;
  /** Phiếu cũ chưa có hợp đồng: cấp số và lập hợp đồng */
  onLap?: () => Promise<void>;
  taiMau: () => Promise<void>;
  onLuu: (hd: HopDongDon) => Promise<void>;
}> = ({ hd, quyen, onLap, taiMau, onLuu }) => {
  const { user, userProfile } = useAuth();
  const { showError, showSuccess, showConfirm } = useAlert();
  const [tep, setTep] = useState<TepHDCT[]>([]);
  const [ngayKy, setNgayKy] = useState(new Date().toISOString().slice(0, 10));
  const [dangTai, setDangTai] = useState(0);
  const [mo, setMo] = useState(false);
  const [dang, setDang] = useState(false);

  const tai = async (files: FileList | null) => {
    const ds = Array.from(files || []);
    setDangTai(n => n + ds.length);
    for (const f of ds) {
      try {
        if (!/^image\//.test(f.type) && !/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { showError(`${f.name}: chỉ nhận ảnh hoặc PDF.`); continue; }
        if (f.size > 15 * 1024 * 1024) { showError(`${f.name} lớn hơn 15MB.`); continue; }
        const r = await luuFileKyThuat(f);
        setTep(x => [...x, { id: r.id, name: r.name, size: r.size, fileId: r.id }]);
      } catch { showError(`Không tải được ${f.name}.`); }
      finally { setDangTai(n => n - 1); }
    }
  };

  const xacNhan = () => {
    if (!hd) return;
    if (batBuocTep() && !tep.length) return showError('Upload bản hợp đồng đã ký (scan PDF hoặc ảnh chụp đủ các trang).', 'Thiếu hợp đồng');
    if (dangTai > 0) return showError('Đang tải file, chờ một chút.');
    showConfirm({
      title: 'Hợp đồng có hiệu lực',
      message: `Xác nhận hợp đồng ${hd.so} đã ký (${tep.length} file, ngày ký ${ngayKy.split('-').reverse().join('/')})? Sau đó mới đề nghị tạm ứng / thanh toán được.`,
      onConfirm: async () => {
        setDang(true);
        try {
          await onLuu(await ghiHieuLuc(hd, tep, ngayKy, userProfile?.ten_that || user?.displayName || ''));
          showSuccess(`Hợp đồng ${hd.so} đã có hiệu lực.`);
          setMo(false); setTep([]);
        } catch { showError('Không lưu được hợp đồng.'); }
        finally { setDang(false); }
      },
    });
  };

  if (!hd) {
    return (
      <div className="px-3 py-1.5 border-t border-slate-200 flex items-center gap-2 flex-wrap text-[11px] bg-amber-100">
        <FileCheck2 size={12} className="text-amber-700" />
        <span className="text-amber-900">Chưa có hợp đồng — lập hợp đồng (số tự tạo), ký và upload bản đã ký để tạm ứng / thanh toán.</span>
        {quyen && onLap && (
          <button disabled={dang} onClick={async () => { setDang(true); try { await onLap(); } finally { setDang(false); } }}
            className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
            {dang ? <Loader2 size={11} className="animate-spin" /> : <FileCheck2 size={11} />} Lập hợp đồng
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={`px-3 py-1.5 border-t border-slate-200 text-[11px] space-y-1.5 ${hd.hieuLuc ? '' : 'bg-amber-100'}`}>
      <div className="flex items-center gap-2 flex-wrap">
        <FileCheck2 size={12} className={hd.hieuLuc ? 'text-emerald-700' : 'text-amber-700'} />
        <span className="text-slate-600">Hợp đồng</span>
        <b className="font-mono text-slate-800">{hd.so}</b>
        {hd.hieuLuc
          ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 flex items-center gap-1"><CheckCircle2 size={11} /> Đang hiệu lực{hd.ngayKy ? ` · ký ${hd.ngayKy.split('-').reverse().join('/')}` : ''}</span>
          : <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-200 text-amber-800">Chờ ký · chưa được tạm ứng / thanh toán</span>}
        <span className="ml-auto flex items-center gap-1.5">
          <button onClick={() => taiMau().catch(() => showError('Không tạo được file hợp đồng.'))} title="Tải mẫu hợp đồng chuẩn điền sẵn số, hai bên, khối lượng, đơn giá, điều khoản"
            className="flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[10px] font-black text-slate-700 hover:bg-slate-100 cursor-pointer"><FileText size={11} /> Tải hợp đồng (.docx)</button>
          {!hd.hieuLuc && quyen && !mo && (
            <button onClick={() => setMo(true)} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black hover:bg-indigo-700 cursor-pointer"><Upload size={11} /> Upload HĐ đã ký</button>
          )}
        </span>
      </div>
      {hd.hieuLuc && (hd.tep || []).length > 0 && (
        <div className="flex flex-wrap gap-1.5 pl-5">
          {(hd.tep || []).map(t => (
            <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[11px] text-emerald-800 hover:bg-emerald-100 cursor-pointer"><Eye size={11} /> {t.name}</button>
          ))}
          {hd.kyBoi && <span className="text-[10px] text-slate-400 self-center">· xác nhận bởi {hd.kyBoi} {hd.kyLuc}</span>}
        </div>
      )}
      {mo && !hd.hieuLuc && (
        <div className="rounded-lg border border-indigo-200 bg-white p-2 space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-indigo-300 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer">
              <Upload size={12} /> Chọn file scan / ảnh hợp đồng đã ký *
              <input type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={e => { tai(e.target.files); e.target.value = ''; }} />
            </label>
            <label className="text-[10px] font-bold text-slate-500 flex items-center gap-1">Ngày ký
              <input type="date" value={ngayKy} onChange={e => setNgayKy(e.target.value)} className={oNho} />
            </label>
            {tep.map(t => (
              <span key={t.id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-lg bg-slate-100 text-[11px] text-slate-700">
                {t.name}<button onClick={() => setTep(x => x.filter(y => y.id !== t.id))} className="p-0.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>
              </span>
            ))}
            {dangTai > 0 && <span className="text-[11px] text-slate-500 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> đang tải</span>}
            {!batBuocTep() && !tep.length && <span className="text-[11px] text-amber-700">{GHI_CHU_DEMO_TEP}</span>}
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => { setMo(false); setTep([]); }} className="px-3 py-1 rounded-lg border border-slate-200 text-[11px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={xacNhan} disabled={dang} className="flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-black hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300">
              {dang ? <Loader2 size={11} className="animate-spin" /> : <CheckCircle2 size={11} />} Xác nhận hiệu lực
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
