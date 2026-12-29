/**
 * Dịch dữ liệu người dùng nhập sang tiếng Anh bằng Gemini (dùng ở server.ts và hàm /api trên Vercel).
 * Chỉ import @google/genai, không đụng DOM.
 */
import { GoogleGenAI, Type } from '@google/genai';
import { docKetQuaAI, promptDich, type LoaiDuLieu } from './banDichDuLieu';
import { MO_HINH_DOC_ANH } from './geminiChuyenKhoan';

export async function dichBangGemini(apiKey: string, ds: Array<{ vi: string; loai: LoaiDuLieu }>): Promise<string[]> {
  if (!ds.length) return [];
  const ai = new GoogleGenAI({ apiKey });
  const r = await ai.models.generateContent({
    model: MO_HINH_DOC_ANH,
    contents: promptDich(ds),
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
  });
  return docKetQuaAI(r.text || '', ds.length);
}
