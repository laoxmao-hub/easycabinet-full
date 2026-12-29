/**
 * Hộp thoại yêu cầu tải file lớn hơn 10 MB lên Google Drive và dán link chia sẻ.
 * Dùng khi file vượt giới hạn Cloudinary.
 */
import React, { useEffect, useRef, useState } from 'react';
import { CloudUpload, ExternalLink, Link2, X } from 'lucide-react';

interface HopThoaiLinkDriveProps {
  file: { name: string; size: number } | null;
  onHuy: () => void;
  onXong: (url: string) => void;
}

function coDinhDangLink(url: string): boolean {
  return /^https?:\/\/\S+\.\S+/i.test(url.trim());
}

export function HopThoaiLinkDrive({ file, onHuy, onXong }: HopThoaiLinkDriveProps) {
  const [link, setLink] = useState('');
  const [loi, setLoi] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (file) {
      setLink('');
      setLoi('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [file]);

  if (!file) return null;

  const kb = (n: number) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

  const xacNhan = () => {
    if (!coDinhDangLink(link)) {
      setLoi('Link chưa đúng. Dán link Google Drive bắt đầu bằng https://…');
      return;
    }
    onXong(link.trim());
  };

  return (
    <div className="fixed inset-0 z-[300] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-100 rounded-xl shadow-2xl w-full max-w-lg font-sans">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-100 text-amber-700 rounded-lg">
              <CloudUpload size={20} />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">File lớn hơn 10 MB</h3>
              <p className="text-[11px] font-bold text-slate-500">Không tải lên Cloudinary được — hãy dùng Google Drive</p>
            </div>
          </div>
          <button onClick={onHuy} className="text-slate-400 hover:text-rose-500 cursor-pointer" aria-label="Đóng">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-amber-100 border border-amber-200">
            <div className="text-xs font-bold text-amber-800 space-y-1">
              <p>File <span className="font-black">{file.name}</span> nặng {kb(file.size)} — vượt giới hạn 10 MB của Cloudinary.</p>
              <ol className="list-decimal pl-4 space-y-1 font-medium">
                <li>Tải file lên Google Drive.</li>
                <li>Bật chia sẻ: bất kỳ ai có link đều xem được.</li>
                <li>Sao chép link và dán vào ô bên dưới, bấm Hoàn thành.</li>
              </ol>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Link Google Drive</label>
            <div className="relative">
              <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                value={link}
                onChange={(e) => { setLink(e.target.value); setLoi(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') xacNhan(); }}
                placeholder="https://drive.google.com/..."
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-400"
              />
            </div>
            {loi && <p className="mt-1.5 text-[11px] font-bold text-rose-600">{loi}</p>}
            <a
              href="https://drive.google.com/drive/my-drive"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 mt-2 text-[11px] font-bold text-indigo-600 hover:underline"
            >
              <ExternalLink size={12} /> Mở Google Drive
            </a>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            onClick={onHuy}
            className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Hủy
          </button>
          <button
            onClick={xacNhan}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs rounded-lg shadow transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Link2 size={14} /> Hoàn thành
          </button>
        </div>
      </div>
    </div>
  );
}

/** Hook tiện dụng: gọi xinLink(file) để mở hộp thoại, chèn `modal` vào JSX. */
export function useHopThoaiLinkDrive() {
  const [cho, setCho] = useState<{ file: File; xong: (url: string | null) => void } | null>(null);
  const xinLink = (file: File) => new Promise<string | null>((resolve) => setCho({ file, xong: resolve }));
  const dong = () => setCho(null);
  const modal = (
    <HopThoaiLinkDrive
      file={cho ? { name: cho.file.name, size: cho.file.size } : null}
      onHuy={() => { cho?.xong(null); dong(); }}
      onXong={(url) => { cho?.xong(url); dong(); }}
    />
  );
  return { xinLink, modal };
}
