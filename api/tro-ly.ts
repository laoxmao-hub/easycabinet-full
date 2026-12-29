/**
 * POST /api/tro-ly  { contents, nguCanh }  →  { ok, content }
 * Trợ lý quy trình: Gemini phía máy chủ (khoá GEMINI_API_KEY không lộ ra trình duyệt). Máy chủ không đọc dữ liệu —
 * yêu cầu gọi công cụ được trả về trình duyệt, trình duyệt chạy bằng quyền của người hỏi rồi gửi kết quả lên.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
// Ban tự chứa (esbuild sinh từ src/lib/troLy/gemini.ts): Vercel không bundle import ra ngoài thư mục api
import { hoiTroLy, kiemTraDauVao } from './troLyGemini.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(501).json({ ok: false, error: 'GEMINI_API_KEY is not configured' });
  const v = kiemTraDauVao(req.body);
  if (typeof v === 'string') return res.status(400).json({ ok: false, error: v });
  try {
    res.json({ ok: true, content: await hoiTroLy(key, v.contents, v.nguCanh) });
  } catch (e) {
    console.error('[tro-ly]', e);
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}
