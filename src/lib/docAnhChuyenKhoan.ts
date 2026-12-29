/**
 * Đọc ảnh màn hình chuyển khoản trong trình duyệt.
 *
 * Thứ tự thử:
 *  1. Máy chủ /api/doc-chuyen-khoan (Gemini, khoá nằm ở máy chủ)
 *  2. Gemini gọi thẳng từ trình duyệt nếu bản build có GEMINI_API_KEY (môi trường AI Studio)
 *  3. OCR Tesseract chạy ngay trong trình duyệt (tải bộ chữ tiếng Việt lần đầu ~10 MB)
 * Cả ba đều trả về cùng một khuôn DuLieuAnhCK; phần dò dự án / NCC / mã CP do noiDungChuyenKhoan.ts làm.
 */
import { tachTuChuOCR, type DuLieuAnhCK } from './noiDungChuyenKhoan';

export type CachDoc = 'may_chu' | 'gemini' | 'ocr';
export const TEN_CACH_DOC: Record<CachDoc, string> = {
  may_chu: 'AI máy chủ', gemini: 'AI Gemini', ocr: 'OCR trong máy',
};

/** Thu nhỏ ảnh, trả về JPEG. Dùng cả cho gửi đi đọc và cho lưu chứng từ. */
export function nenAnh(file: Blob, canhDai = 1600, chatLuong = 0.82): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const tile = Math.min(1, canhDai / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * tile);
      c.height = Math.round(img.height * tile);
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', chatLuong);
      resolve({ dataUrl, base64: dataUrl.split(',')[1], mimeType: 'image/jpeg' });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Không mở được ảnh')); };
    img.src = url;
  });
}

const laBanDemo = () => (import.meta as any).env?.VITE_BAN_DEMO === '1';

async function quaMayChu(base64: string, mimeType: string): Promise<DuLieuAnhCK | null> {
  if (laBanDemo()) return null;
  const ctl = new AbortController();
  const hen = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetch('/api/doc-chuyen-khoan', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64, mimeType }), signal: ctl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.ok ? (j.duLieu as DuLieuAnhCK) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(hen);
  }
}

async function quaGeminiTrinhDuyet(base64: string, mimeType: string): Promise<DuLieuAnhCK | null> {
  let key = '';
  try { key = process.env.GEMINI_API_KEY || ''; } catch { key = ''; }
  if (!key) return null;
  const { docAnhBangGemini } = await import('./geminiChuyenKhoan');
  return docAnhBangGemini(key, base64, mimeType);
}

/* Tesseract: giữ một worker dùng lại cho nhiều ảnh */
let workerHua: Promise<any> | null = null;
function layWorker(baoTienDo?: (p: number, buoc: string) => void) {
  if (!workerHua) {
    workerHua = (async () => {
      const { createWorker } = await import('tesseract.js');
      const duongDan = (globalThis as any).__TESS_PATHS || {};
      const w = await createWorker('vie+eng', 1, {
        ...duongDan,
        logger: (m: any) => {
          if (typeof m?.progress === 'number') baoTienDo?.(m.progress, m.status || '');
        },
      });
      // Màn hình ngân hàng có chữ số tiền rất to: chế độ mặc định (một khối) hay bỏ sót dòng này,
      // chế độ 4 (một cột, cỡ chữ khác nhau) đọc đủ.
      await w.setParameters({ tessedit_pageseg_mode: '4' as any, preserve_interword_spaces: '1' });
      return w;
    })();
    workerHua.catch(() => { workerHua = null; });
  }
  return workerHua;
}

export async function docChuBangOCR(dataUrl: string, baoTienDo?: (p: number, buoc: string) => void): Promise<string> {
  const w = await layWorker(baoTienDo);
  const { data } = await w.recognize(dataUrl);
  return data?.text || '';
}

export async function docAnhChuyenKhoan(file: Blob, baoTienDo?: (p: number, buoc: string) => void):
  Promise<{ duLieu: DuLieuAnhCK; cach: CachDoc; chuTho?: string }> {
  const anh = await nenAnh(file, 1600, 0.85);
  baoTienDo?.(0.05, 'gửi ảnh');
  const mc = await quaMayChu(anh.base64, anh.mimeType);
  if (mc && (mc.soTien || mc.noiDung)) return { duLieu: mc, cach: 'may_chu' };
  try {
    const gm = await quaGeminiTrinhDuyet(anh.base64, anh.mimeType);
    if (gm && (gm.soTien || gm.noiDung)) return { duLieu: gm, cach: 'gemini' };
  } catch (e) {
    console.warn('[docAnh] Gemini lỗi, chuyển sang OCR:', e);
  }
  const chu = await docChuBangOCR(anh.dataUrl, baoTienDo);
  return { duLieu: tachTuChuOCR(chu), cach: 'ocr', chuTho: chu };
}
