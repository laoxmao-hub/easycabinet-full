/**
 * XEM / TẢI TỆP ĐÍNH KÈM — dùng chung cho mọi màn.
 *
 * xemTep(ds, batDau) mở cửa sổ xem trong app (KhungXemTep gắn ở App): ảnh, PDF, văn bản xem ngay;
 * Word / Excel / PowerPoint có địa chỉ công khai (Cloudinary…) xem qua Office Online; loại khác (DWG, ZIP…)
 * hiện tên + nút tải về. Mọi tệp đều có nút "Tải về" và "Mở tab mới".
 * Nhiều tệp (album ảnh, bộ chứng từ) chuyển qua lại bằng nút ‹ › hoặc phím mũi tên.
 */
export interface TepXem {
  ten: string;
  /** http(s) / blob: / data: */
  url: string;
  /** MIME nếu biết (không có thì đoán theo đuôi tên / data URL) */
  type?: string;
  /** Nhãn nhóm hiển thị trên tiêu đề (vd "Hợp đồng · HD-001") */
  nhan?: string;
}

export const SU_KIEN_XEM_TEP = 'xem-tep-dinh-kem';

export function xemTep(ds: TepXem | TepXem[], batDau = 0) {
  const mang = (Array.isArray(ds) ? ds : [ds]).filter(t => t && t.url);
  if (!mang.length) return;
  window.dispatchEvent(new CustomEvent(SU_KIEN_XEM_TEP, { detail: { ds: mang, batDau: Math.max(0, Math.min(batDau, mang.length - 1)) } }));
}

const DUOI_ANH = /\.(png|jpe?g|gif|webp|bmp|svg|heic|avif)$/i;
const DUOI_VAN_BAN = /\.(txt|csv|json|xml|nc|gcode|tap|log|md)$/i;
const DUOI_OFFICE = /\.(docx?|xlsx?|pptx?)$/i;

/** Loại hiển thị của tệp */
export function loaiXem(t: TepXem): 'anh' | 'pdf' | 'van_ban' | 'office' | 'khac' {
  const mime = (t.type || /^data:([^;,]+)/.exec(t.url)?.[1] || '').toLowerCase();
  const ten = (t.ten || '').toLowerCase();
  const duongDan = t.url.split('?')[0].toLowerCase();
  if (mime.startsWith('image/') || DUOI_ANH.test(ten) || (!mime && DUOI_ANH.test(duongDan))) return 'anh';
  if (mime === 'application/pdf' || ten.endsWith('.pdf') || (!mime && duongDan.endsWith('.pdf'))) return 'pdf';
  if (mime.startsWith('text/') || mime === 'application/json' || DUOI_VAN_BAN.test(ten)) return 'van_ban';
  if (DUOI_OFFICE.test(ten) || /officedocument|msword|ms-excel|ms-powerpoint/.test(mime)) return 'office';
  return 'khac';
}

/** data: URL → Blob (trình xem PDF chặn data URL trong khung nhúng; blob: thì xem được) */
export function dataUrlSangBlob(dataUrl: string): Blob {
  const [dau, du = ''] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(dau)?.[1] || 'application/octet-stream';
  if (!/;base64/i.test(dau)) return new Blob([decodeURIComponent(du)], { type: mime });
  const bin = atob(du);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

const bamTai = (href: string, ten: string) => {
  const a = document.createElement('a');
  a.href = href; a.download = ten || 'tep'; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
};

/** Tải tệp về máy với đúng tên — data:/blob: tải thẳng; http(s) tải qua blob, không được thì nhờ Cloudinary / mở tab */
export async function taiTepVe(t: TepXem) {
  if (t.url.startsWith('data:')) {
    const u = URL.createObjectURL(dataUrlSangBlob(t.url));
    bamTai(u, t.ten); setTimeout(() => URL.revokeObjectURL(u), 60000);
    return;
  }
  if (t.url.startsWith('blob:')) { bamTai(t.url, t.ten); return; }
  try {
    const r = await fetch(t.url, { mode: 'cors' });
    if (!r.ok) throw new Error(String(r.status));
    const u = URL.createObjectURL(await r.blob());
    bamTai(u, t.ten); setTimeout(() => URL.revokeObjectURL(u), 60000);
  } catch {
    // Cloudinary: cờ fl_attachment buộc trình duyệt tải về
    const m = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/[^/]+\/upload\/)(.*)$/.exec(t.url);
    if (m) bamTai(`${m[1]}fl_attachment/${m[2]}`, t.ten);
    else window.open(t.url, '_blank', 'noopener');
  }
}

/** Mở tệp ở tab mới của trình duyệt */
export function moTabMoi(t: TepXem) {
  if (t.url.startsWith('data:')) {
    const u = URL.createObjectURL(dataUrlSangBlob(t.url));
    window.open(u, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(u), 120000);
    return;
  }
  window.open(t.url, '_blank', 'noopener');
}
