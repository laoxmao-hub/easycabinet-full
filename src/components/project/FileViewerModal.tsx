/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Download, FileText, X } from 'lucide-react';

interface FileViewerModalProps {
  /** Tên file gốc, dùng cho tiêu đề và khi tải xuống */
  ten: string;
  /** Địa chỉ tạm của nội dung file trong trình duyệt */
  url: string;
  /** Nhãn nhóm hồ sơ, ví dụ "Bản vẽ lắp ráp · CK-BEP-T01" */
  nhan?: string;
  onClose: () => void;
}

/**
 * Xem file hồ sơ sản xuất ngay trong app.
 *
 * Dùng cho PDF, ảnh và văn bản — bản vẽ lắp ráp, shop drawings, checklist,
 * file CNC. Người dùng không phải rời app hay mở tab mới mới xem được.
 */
export function FileViewerModal({ ten, url, nhan, onClose }: FileViewerModalProps) {
  const taiXuong = () => {
    const the = document.createElement('a');
    the.href = url;
    the.download = ten;
    document.body.appendChild(the);
    the.click();
    the.remove();
  };

  return (
    // z cao hơn khung menu bên trái (z-100) để tiêu đề file không bị che
    <div className="fixed inset-0 sm:bottom-0 bottom-[40px] bg-black/80 flex items-center justify-center z-[105] p-0 backdrop-blur-md">
      <div className="bg-white w-full h-full shadow-2xl overflow-hidden flex flex-col border-0 border-slate-200 cua-so-lon">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-100 flex items-center justify-center shrink-0">
              <FileText size={16} className="text-rose-600" />
            </div>
            <div className="min-w-0">
              {nhan && (
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest truncate">{nhan}</p>
              )}
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight truncate">{ten}</h3>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={taiXuong}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Download size={13} /> Tải xuống
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-100 rounded-lg transition-all cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 bg-slate-100">
          <iframe src={url} title={ten} className="w-full h-full border-0" />
        </div>
      </div>
    </div>
  );
}
