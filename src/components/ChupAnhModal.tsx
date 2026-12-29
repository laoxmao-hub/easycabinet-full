/**
 * CHỤP ẢNH TRỰC TIẾP BẰNG CAMERA (webcam máy tính hoặc camera điện thoại / máy tính bảng)
 *  - Chụp được nhiều ảnh liên tiếp, xem lại và bỏ ảnh không dùng trước khi đưa vào phiếu.
 *  - Có nút đổi camera (trước / sau) khi thiết bị có nhiều camera.
 *  - Trình duyệt không cho mở camera (chưa cấp quyền, không có camera, trang nhúng bị chặn) thì chuyển sang
 *    ô chụp của hệ điều hành (điện thoại mở thẳng app camera).
 */
import { Camera, Check, Loader2, RefreshCw, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

const p2 = (n: number) => String(n).padStart(2, '0');
const tenAnh = (k: number) => {
  const d = new Date();
  return `Anh-chup-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}${k ? `-${k}` : ''}.jpg`;
};

export const ChupAnhModal: React.FC<{
  onXong: (files: File[]) => void;
  onClose: () => void;
}> = ({ onXong, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [trangThai, setTrangThai] = useState<'mo' | 'san_sang' | 'loi'>('mo');
  const [loi, setLoi] = useState('');
  const [huong, setHuong] = useState<'environment' | 'user'>('environment');
  const [soCam, setSoCam] = useState(0);
  const [anh, setAnh] = useState<Array<{ file: File; url: string }>>([]);
  const [nhay, setNhay] = useState(false);

  const tat = () => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null; };

  useEffect(() => {
    let huy = false;
    (async () => {
      tat(); setTrangThai('mo');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('khong_ho_tro');
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: huong }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (huy) { s.getTracks().forEach(t => t.stop()); return; }
        streamRef.current = s;
        if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play().catch(() => {}); }
        setTrangThai('san_sang');
        navigator.mediaDevices.enumerateDevices().then(ds => !huy && setSoCam(ds.filter(d => d.kind === 'videoinput').length)).catch(() => {});
      } catch (e: any) {
        if (huy) return;
        setTrangThai('loi');
        setLoi(e?.name === 'NotAllowedError' ? 'Trình duyệt chưa được cấp quyền dùng camera.'
          : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? 'Không tìm thấy camera trên thiết bị này.'
            : 'Không mở được camera trên trình duyệt này.');
      }
    })();
    return () => { huy = true; tat(); };
  }, [huong]);

  useEffect(() => () => anh.forEach(a => URL.revokeObjectURL(a.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const chup = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob(b => {
      if (!b) return;
      const file = new File([b], tenAnh(anh.length), { type: 'image/jpeg' });
      setAnh(x => [...x, { file, url: URL.createObjectURL(b) }]);
      setNhay(true); setTimeout(() => setNhay(false), 150);
    }, 'image/jpeg', 0.92);
  };

  const xong = (them: File[] = []) => { tat(); onXong([...anh.map(a => a.file), ...them]); };
  const dong = () => { tat(); onClose(); };

  return (
    <div className="fixed inset-0 z-[120] bg-black/85 flex items-center justify-center p-0 sm:p-4" data-chup-anh>
      <div className="bg-white w-full h-full sm:h-auto sm:rounded-lg flex flex-col overflow-hidden sm:max-h-[calc(100dvh-2rem)] cua-so-lon">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <Camera size={16} className="text-indigo-600" />
            <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Chụp ảnh hiện trường</span>
            {anh.length > 0 && <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{anh.length} ảnh</span>}
          </div>
          <button onClick={dong} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100 cursor-pointer" title="Đóng"><X size={18} /></button>
        </div>

        <div className="relative bg-slate-900 flex-1 min-h-[280px] flex items-center justify-center">
          <video ref={videoRef} playsInline muted className={`w-full h-full max-h-[62vh] object-contain ${trangThai === 'san_sang' ? '' : 'hidden'}`} />
          {nhay && <div className="absolute inset-0 bg-white/70" />}
          {trangThai === 'mo' && <div className="text-slate-300 text-sm flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Đang mở camera…</div>}
          {trangThai === 'loi' && (
            <div className="text-center px-6 py-10 space-y-3">
              <p className="text-sm font-bold text-white">{loi}</p>
              <p className="text-xs text-slate-300">Cấp quyền camera cho trang rồi thử lại, hoặc dùng camera của thiết bị:</p>
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-xs font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer">
                <Camera size={14} /> Mở camera thiết bị
                <input type="file" accept="image/*" capture="environment" multiple className="hidden"
                  onChange={e => { const fs = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) xong(fs); }} />
              </label>
            </div>
          )}
          {trangThai === 'san_sang' && soCam > 1 && (
            <button onClick={() => setHuong(h => (h === 'environment' ? 'user' : 'environment'))} title="Đổi camera trước / sau"
              className="absolute top-3 right-3 p-2.5 rounded-lg bg-white/90 text-slate-700 hover:bg-white cursor-pointer"><RefreshCw size={16} /></button>
          )}
        </div>

        {anh.length > 0 && (
          <div className="flex gap-2 overflow-x-auto px-4 py-2 border-t border-slate-200 bg-slate-100 shrink-0">
            {anh.map((a, i) => (
              <div key={a.url} className="relative shrink-0">
                <img src={a.url} alt={a.file.name} className="h-16 w-24 object-cover rounded-lg border border-slate-300" />
                <button onClick={() => { URL.revokeObjectURL(a.url); setAnh(x => x.filter((_, k) => k !== i)); }} title="Bỏ ảnh này"
                  className="absolute top-0.5 right-0.5 p-0.5 rounded-lg bg-white/90 text-slate-500 hover:text-rose-600 cursor-pointer"><X size={11} /></button>
              </div>
            ))}
          </div>
        )}

        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <button onClick={dong} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <div className="flex items-center gap-2">
            <button onClick={chup} disabled={trangThai !== 'san_sang'} data-nut-chup
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-rose-600 text-white text-sm font-black uppercase tracking-tight hover:bg-rose-700 cursor-pointer disabled:bg-slate-300">
              <Camera size={16} /> Chụp
            </button>
            <button onClick={() => xong()} disabled={anh.length === 0} data-nut-xong-chup
              className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              <Check size={16} /> Dùng {anh.length || ''} ảnh
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
