/**
 * MÔ HÌNH 3D CỦA MỘT CẤU KIỆN
 *
 * Dự án có thể có nhiều file .glb. Khung này đọc tên object trong từng file,
 * chọn file chứa cấu kiện rồi mới dựng `ModuleThreeViewer` cho đúng file đó.
 * Không file nào chứa cấu kiện → báo lỗi, KHÔNG hiển thị toàn bộ mô hình.
 */
import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { ModuleThreeViewer, MatchLogEntry } from './ModuleThreeViewer';
import { timFile3DChuaCauKien } from '../../lib/timFile3D';

type TrangThai =
  | { kieu: 'dangTim' }
  | { kieu: 'loi'; loi: string }
  | { kieu: 'ok'; url: string };

interface MoHinhCauKien3DProps {
  /** Toàn bộ link .glb của dự án (glbUrl + glbUrls) */
  urls: string[];
  /** Tên dùng để dò: mã cấu kiện, tên object, tên hiển thị… */
  tenTim: string[];
  /** Tên hiển thị trong thông báo lỗi */
  tenHienThi?: string;
  moduleName: string | string[];
  cameraAngle?: number;
  onMatchLog?: (logs: MatchLogEntry[]) => void;
  customFadedKeys?: string[];
  customClearKeys?: string[];
  clearKeyExcludes?: string[];
  fadedKeyExcludes?: string[];
  stateOverrides?: Record<string, 'clear' | 'faded' | 'hidden'> | null;
}

function HopLoi({ loi }: { loi: string }) {
  return (
    <div className="w-full h-100 bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center text-center p-4">
      <AlertCircle size={22} className="text-rose-500" />
      <span className="text-[10px] font-black text-slate-800 uppercase tracking-widest mt-1">
        Không tìm thấy cấu kiện trong mô hình 3D
      </span>
      <span className="text-[9px] font-bold text-slate-500 mt-1 max-w-sm">{loi}</span>
    </div>
  );
}

export function MoHinhCauKien3D({ urls, tenTim, tenHienThi, moduleName, ...rest }: MoHinhCauKien3DProps) {
  // Khoá chuỗi để effect không chạy lại mỗi lần cha render (mảng mới cùng nội dung)
  const khoaFile = useMemo(
    () => Array.from(new Set(urls.map((u) => String(u || '').trim()).filter(Boolean))).join('\n'),
    [urls],
  );
  const khoaTen = tenTim.map((s) => String(s || '')).join('|');

  const [trangThai, setTrangThai] = useState<TrangThai>({ kieu: 'dangTim' });

  useEffect(() => {
    let huy = false;
    const ds = khoaFile ? khoaFile.split('\n') : [];
    if (!ds.length) {
      setTrangThai({ kieu: 'loi', loi: 'Dự án chưa có file mô hình 3D (.glb).' });
      return;
    }
    setTrangThai({ kieu: 'dangTim' });
    timFile3DChuaCauKien(ds, tenTim)
      .then((kq) => {
        if (huy) return;
        if (!kq.url) {
          setTrangThai({
            kieu: 'loi',
            loi: `Không có object "${tenHienThi || tenTim[0] || ''}" trong ${kq.soFile} file 3D của dự án.`,
          });
          return;
        }
        setTrangThai({ kieu: 'ok', url: kq.url });
      })
      .catch(() => {
        if (!huy) setTrangThai({ kieu: 'loi', loi: 'Không đọc được file mô hình 3D của dự án.' });
      });
    return () => { huy = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [khoaFile, khoaTen]);

  if (trangThai.kieu === 'dangTim') {
    return (
      <div className="w-full h-100 bg-slate-100 rounded-lg border border-slate-200 flex flex-col items-center justify-center gap-2">
        <Loader2 size={18} className="text-indigo-500 animate-spin" />
        <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">Đang dò file 3D chứa cấu kiện…</span>
      </div>
    );
  }

  if (trangThai.kieu === 'loi') return <HopLoi loi={trangThai.loi} />;

  return <ModuleThreeViewer url={trangThai.url} moduleName={moduleName} {...rest} />;
}
