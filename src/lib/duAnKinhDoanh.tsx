/**
 * DỰ ÁN KINH DOANH (collection salesProjects)
 *
 * Sau khi có Dữ liệu khách hàng, Sale tạo dự án theo từng khách hàng và tải lên BOQ + bản vẽ. Dự án này là bản ghi
 * của khâu Kinh doanh (luôn hiện ở Dữ liệu khách hàng, Sale sửa / bổ sung được), độc lập với dự án triển khai.
 * Quản lý dự án nhận thông báo, tham khảo các file này để tạo DỰ ÁN TRIỂN KHAI ở Quản lý dự án → Dự Án; khi đó
 * Kinh doanh chỉ xem "tình hình triển khai" (trạng thái, nhân sự, mốc thời gian) để nắm, không thao tác gì thêm.
 *
 *  - BOQ ở khâu Kinh doanh CHỈ ĐỂ THAM KHẢO (file đính kèm, không nhập vào hệ thống).
 *  - BOQ ở khâu Dự án (tab BOQ của dự án chính thức) mới là BOQ quản lý trên hệ thống — WBS, giao nhận,
 *    đề nghị vật tư đều đi theo BOQ này.
 *
 * Tạo dự án chính thức từ một dự án kinh doanh thì hai bên liên kết với nhau (projectConfigs.duAnKDId,
 * salesProjects.projectCode) để tra lại file tham khảo bất cứ lúc nào.
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { Download, ExternalLink, Eye, FileSpreadsheet, FileText, Link2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { db } from './firebase';
import { moTepHoSoDuAn } from './engineeringData';

/** File tải lên (fileId) hoặc link tải về (url) — dùng link cho bản vẽ quá 25MB (Google Drive, OneDrive, WeTransfer…) */
export interface TepKD { id: string; name: string; size: number; fileId?: string; url?: string; luc?: string }

/** Giới hạn file tải trực tiếp lên hệ thống; lớn hơn thì gắn link */
export const GIOI_HAN_TEP_KD = 25 * 1024 * 1024;

/** Kiểm tra link tải về hợp lệ (http/https) */
export function chuanHoaLink(t: string): string {
  const s = t.trim();
  if (!s) return '';
  const u = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try { const x = new URL(u); return /\./.test(x.hostname) ? x.href : ''; } catch { return ''; }
}

/** Tên gợi ý cho link: host + tên file cuối đường dẫn nếu có */
export function tenTuLink(url: string): string {
  try {
    const x = new URL(url);
    const cuoi = decodeURIComponent(x.pathname.split('/').filter(Boolean).pop() || '');
    return /\.[a-z0-9]{2,5}$/i.test(cuoi) ? cuoi : `Link ${x.hostname.replace(/^www\./, '')}`;
  } catch { return 'Link tải về'; }
}

export type TrangThaiDuAnKD = 'cho_qlda' | 'da_tao';

export interface DuAnKD {
  id: string;
  maKD: string;
  customerCode: string;
  customerName: string;
  tenDuAn: string;
  diaDiem: string;
  ghiChu: string;
  /** BOQ tham khảo của Kinh doanh */
  boq: TepKD[];
  /** Bản vẽ (thiết kế, mặt bằng, phối cảnh…) */
  banVe: TepKD[];
  /** Giá trị đọc từ file BOQ (trước VAT) — Sale sửa được; nguồn giá trị dự án khi chưa có hợp đồng / BOQ chính thức */
  giaTriBOQ?: number;
  giaTriBOQTu?: { tenFile: string; cach: string; ghiChu: string; sheet: string; tienTe?: 'VND' | 'USD' | 'EUR'; soGoc?: number; tyGia?: number } | null;
  trangThai: TrangThaiDuAnKD;
  /** Mã dự án chính thức khi QLDA đã tạo */
  projectCode?: string;
  daTaoBoi?: string;
  daTaoLuc?: string;
  taoBoi: string;
  taoUid: string;
  taoLuc: string;
  createdAt?: any;
}

/** Vai trò được tạo dự án kinh doanh */
export const VAI_TRO_TAO_DU_AN_KD = ['admin', 'ceo', 'mod_x2', 'sale_manager', 'sale_staff'];

export function useDuAnKinhDoanh() {
  const [ds, setDs] = useState<DuAnKD[]>([]);
  useEffect(() => onSnapshot(collection(db, 'salesProjects'), s => setDs(
    s.docs.map(d => ({ id: d.id, boq: [], banVe: [], ...(d.data() as any) } as DuAnKD))
      .sort((a, b) => String(b.taoLuc || '').localeCompare(String(a.taoLuc || '')) || (b.maKD || '').localeCompare(a.maKD || '')),
  ), err => { console.error('Lỗi tải dự án kinh doanh:', err); setDs([]); }), []);
  return ds;
}

export const kichThuoc = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Danh sách file tham khảo (BOQ / bản vẽ) với nút Xem / Tải */
export const DanhSachTepKD: React.FC<{ tieuDe: string; ds: TepKD[]; loai: 'boq' | 'banVe'; onLoi: (m: string) => void; onXoa?: (id: string) => void }> = ({ tieuDe, ds, loai, onLoi, onXoa }) => (
  <div>
    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5 flex items-center gap-1.5">
      {loai === 'boq' ? <FileSpreadsheet size={12} className="text-emerald-700" /> : <FileText size={12} className="text-indigo-700" />}
      {tieuDe} ({ds.length})
    </div>
    {ds.length === 0 ? <p className="text-xs text-slate-400">Chưa có file.</p> : (
      <div className="space-y-1">
        {ds.map(t => (
          <div key={t.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white">
            {t.url && <Link2 size={12} className="text-indigo-600 shrink-0" />}
            <span className="text-xs text-slate-700 truncate flex-1" title={t.url || t.name}>{t.name}</span>
            {t.url ? <>
              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-lg shrink-0">Link</span>
              <a href={t.url} target="_blank" rel="noopener noreferrer" title="Mở link tải về"
                className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"><ExternalLink size={12} /> Mở</a>
            </> : <>
            <span className="text-[10px] text-slate-400 shrink-0">{kichThuoc(t.size)}</span>
            <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => onLoi(e.message))} title="Xem"
              className="p-1 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Eye size={13} /></button>
            <button type="button" onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }, true).catch(e => onLoi(e.message))} title="Tải về"
              className="p-1 rounded-lg text-slate-500 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer"><Download size={13} /></button>
            </>}
            {onXoa && <button type="button" onClick={() => onXoa(t.id)} title="Bỏ file"
              className="px-1.5 py-0.5 rounded-lg text-[10px] font-bold text-rose-600 hover:bg-rose-100 cursor-pointer">Bỏ</button>}
          </div>
        ))}
      </div>
    )}
  </div>
);

/** "2.042.541.000 đ (80.415 USD × 25.400)" — giá trị BOQ kèm loại tiền gốc và tỷ giá quy đổi */
export function moTaGiaTriBOQ(k: Pick<DuAnKD, 'giaTriBOQ' | 'giaTriBOQTu'> | undefined | null): string {
  const v = Number(k?.giaTriBOQ) || 0;
  if (!k || v <= 0) return '';
  const tu = k.giaTriBOQTu;
  const goc = tu?.tienTe && tu.tienTe !== 'VND' ? ` (${(tu.soGoc || 0).toLocaleString('vi-VN')} ${tu.tienTe} × tỷ giá ${(tu.tyGia || 0).toLocaleString('vi-VN')})` : ' (VND)';
  return `${v.toLocaleString('vi-VN')} đ${goc}`;
}
