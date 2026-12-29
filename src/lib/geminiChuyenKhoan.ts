/**
 * Đọc ảnh màn hình chuyển khoản bằng Gemini (dùng chung cho trình duyệt, server.ts và hàm /api trên Vercel).
 * Chỉ import @google/genai, không đụng tới DOM.
 */
import { GoogleGenAI, Type } from '@google/genai';
import type { DuLieuAnhCK } from './noiDungChuyenKhoan';

export const MO_HINH_DOC_ANH = 'gemini-2.5-flash';

const HUONG_DAN = `Đây là ảnh chụp màn hình xác nhận chuyển khoản (hoặc biên lai, sao kê) của một ngân hàng Việt Nam.
Trích xuất đúng như trên ảnh, không tự suy đoán:
- soTien: số tiền chuyển, số nguyên VND, không dấu phân cách
- ngay: ngày giao dịch dạng YYYY-MM-DD
- gio: giờ dạng HH:mm nếu có
- noiDung: NGUYÊN VĂN nội dung / lời nhắn chuyển khoản, giữ nguyên chữ hoa, dấu gạch, số
- nguoiNhan: tên người hoặc đơn vị nhận tiền
- soTaiKhoanNhan: số tài khoản nhận, chỉ chữ số
- nganHangNhan: ngân hàng của người nhận
- nganHangChuyen: ngân hàng của ứng dụng / tài khoản chuyển đi (ví dụ Techcombank, SCB)
- maGiaoDich: mã giao dịch / số tham chiếu
Trường nào không có trên ảnh thì để chuỗi rỗng (soTien để 0).`;

const KHUON = {
  type: Type.OBJECT,
  properties: {
    soTien: { type: Type.NUMBER },
    ngay: { type: Type.STRING },
    gio: { type: Type.STRING },
    noiDung: { type: Type.STRING },
    nguoiNhan: { type: Type.STRING },
    soTaiKhoanNhan: { type: Type.STRING },
    nganHangNhan: { type: Type.STRING },
    nganHangChuyen: { type: Type.STRING },
    maGiaoDich: { type: Type.STRING },
  },
  required: ['soTien', 'noiDung'],
};

export async function docAnhBangGemini(apiKey: string, base64: string, mimeType: string): Promise<DuLieuAnhCK> {
  const ai = new GoogleGenAI({ apiKey });
  const res = await ai.models.generateContent({
    model: MO_HINH_DOC_ANH,
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data: base64 } }, { text: HUONG_DAN }] }],
    config: { responseMimeType: 'application/json', responseSchema: KHUON, temperature: 0 },
  });
  const raw = JSON.parse(res.text || '{}');
  const sach = (v: any) => (typeof v === 'string' ? v.trim() : '') || undefined;
  return {
    soTien: Number(raw.soTien) > 0 ? Math.round(Number(raw.soTien)) : undefined,
    ngay: /^\d{4}-\d{2}-\d{2}$/.test(raw.ngay || '') ? raw.ngay : undefined,
    gio: sach(raw.gio),
    noiDung: sach(raw.noiDung),
    nguoiNhan: sach(raw.nguoiNhan),
    soTaiKhoanNhan: sach(raw.soTaiKhoanNhan)?.replace(/\D/g, ''),
    nganHangNhan: sach(raw.nganHangNhan),
    nganHangChuyen: sach(raw.nganHangChuyen),
    maGiaoDich: sach(raw.maGiaoDich),
  };
}
