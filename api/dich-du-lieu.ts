/**
 * POST /api/dich-du-lieu  { ds: [{ vi, loai }] }  →  { ok, en: string[] }
 * Dịch dữ liệu người dùng nhập sang tiếng Anh bằng Gemini phía máy chủ (khoá GEMINI_API_KEY không lộ ra trình duyệt).
 *
 * Hàm serverless tự chứa (chỉ import gói npm): Vercel không bundle import ra ngoài thư mục api.
 * Logic giữ đồng bộ với src/lib/geminiDichDuLieu.ts + src/lib/banDichDuLieu.ts (THUAT_NGU, NHAN_LOAI_EN, promptDich).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { GoogleGenAI, Type } from '@google/genai';

const MO_HINH_DOC_ANH = 'gemini-2.5-flash';

type LoaiDuLieu = 'vat_tu' | 'cau_kien' | 'boq' | 'du_an' | 'nhan_su' | 'khac';

/** Thuật ngữ ngành nội thất / xây dựng — AI phải dịch theo đúng bảng này */
const THUAT_NGU: Array<[string, string]> = [
  ['Cánh', 'Door'], ['Cánh tủ', 'Cabinet door'], ['Mặt hộc kéo', 'Drawer face'], ['Hộc kéo', 'Drawer'], ['Ngăn kéo', 'Drawer'],
  ['Đợt di động', 'Adjustable shelf'], ['Đợt cố định', 'Fixed shelf'], ['Thùng', 'Box'], ['Thùng tủ', 'Cabinet carcass'],
  ['Chi tiết hỗ trợ', 'Support parts'], ['CTHT', 'Support parts'], ['Hông', 'Side panel'], ['Nóc', 'Top panel'], ['Đáy', 'Bottom panel'],
  ['Hậu', 'Back panel'], ['Chân tủ', 'Cabinet leg'], ['Len chân', 'Plinth'], ['Tủ bếp trên', 'Upper kitchen cabinet'],
  ['Tủ bếp dưới', 'Lower kitchen cabinet'], ['Tủ áo', 'Wardrobe'], ['Bếp', 'Kitchen'], ['Phòng ngủ', 'Bedroom'], ['Phòng khách', 'Living room'],
  ['Ván MDF chống ẩm', 'Moisture-resistant MDF board'], ['MDF chống ẩm', 'Moisture-resistant MDF'], ['Ván dăm', 'Particleboard'],
  ['Ván ép', 'Plywood'], ['Gỗ tự nhiên', 'Natural wood'], ['Gỗ công nghiệp', 'Engineered wood'], ['Ván công nghiệp', 'Engineered board'],
  ['Phủ Melamine', 'Melamine-faced'], ['Phủ Laminate', 'Laminate-faced'], ['Phủ Acrylic', 'Acrylic-faced'], ['Veneer', 'Veneer'],
  ['Chỉ nhựa', 'Edge banding'], ['Chỉ cạnh', 'Edge banding'], ['Nẹp', 'Trim'], ['Bản lề', 'Hinge'], ['Bản lề giảm chấn', 'Soft-close hinge'],
  ['Ray trượt', 'Slide rail'], ['Ray bi', 'Ball-bearing slide'], ['Ray âm', 'Concealed slide'], ['Tay nắm', 'Handle'], ['Tay nắm âm', 'Recessed handle'],
  ['Tay nâng', 'Lift mechanism'], ['Khóa', 'Lock'], ['Chốt', 'Pin'], ['Pát', 'Bracket'], ['Vít', 'Screw'], ['Bu lông', 'Bolt'], ['Keo', 'Glue'],
  ['Sơn lót', 'Primer'], ['Sơn phủ', 'Topcoat'], ['Sơn PU', 'PU paint'], ['Bọc nệm', 'Upholstery'], ['Mút', 'Foam'], ['Vải bọc', 'Upholstery fabric'],
  ['Đá', 'Stone'], ['Kính', 'Glass'], ['Gương', 'Mirror'], ['Nhôm', 'Aluminum'], ['Inox', 'Stainless steel'], ['Thép', 'Steel'],
  ['Phụ kiện', 'Accessories'], ['Vật tư phụ', 'Auxiliary materials'], ['Công cụ dụng cụ', 'Tools & instruments'],
  ['Máy móc & thiết bị', 'Machinery & equipment'], ['Cơ điện (MEP)', 'MEP'], ['Vật liệu xây dựng', 'Construction materials'],
  ['Cấp thoát nước', 'Water supply & drainage'], ['Chiếu sáng', 'Lighting'], ['Đèn LED', 'LED light'], ['Bảo hộ lao động', 'PPE'],
  ['Tấm', 'Sheet'], ['Cái', 'Pc'], ['Bộ', 'Set'], ['Mét', 'Meter'], ['Cuộn', 'Roll'], ['Hộp', 'Box'], ['Lít', 'Liter'], ['Chai', 'Bottle'],
  ['Dày', 'Thickness'], ['Khổ', 'Size'], ['Trắng', 'White'], ['Đen', 'Black'], ['Vân gỗ', 'Wood grain'], ['Trong suốt', 'Clear'],
  ['Lắp đặt', 'Installation'], ['Sản xuất', 'Production'], ['Thi công', 'Construction'], ['Hoàn thiện', 'Finishing'],
  ['Chỉ huy trưởng', 'Site Commander'], ['Giám sát', 'Site Supervisor'], ['Quản lý dự án', 'Project Manager'], ['Kế toán', 'Accounting'],
  ['Kỹ thuật', 'Engineering'], ['Kế hoạch', 'Planning'], ['Mua hàng', 'Purchasing'], ['Kho', 'Warehouse'], ['Nhân viên', 'Staff'],
  ['Trưởng phòng', 'Head of department'], ['Tổ trưởng', 'Team leader'], ['Biệt thự', 'Villa'], ['Căn hộ', 'Apartment'], ['Nhà phố', 'Townhouse'],
];

const NHAN_LOAI_EN: Record<LoaiDuLieu, string> = {
  vat_tu: 'material / material group / specification', cau_kien: 'furniture component / cluster / accessory',
  boq: 'bill of quantities work item', du_an: 'project name / location', nhan_su: 'job title / department / team', khac: 'general',
};

/** Prompt cho AI: dịch danh sách chuỗi, trả về mảng cùng thứ tự */
function promptDich(ds: Array<{ vi: string; loai: LoaiDuLieu }>): string {
  const bang = THUAT_NGU.map(([v, e]) => `${v} = ${e}`).join('; ');
  const dong = ds.map((d, i) => `${i + 1}. [${NHAN_LOAI_EN[d.loai] || 'general'}] ${d.vi}`).join('\n');
  return `You translate data of a Vietnamese interior fit-out & furniture manufacturing ERP into concise professional English.
Rules:
- Return ONLY a JSON array of strings, same length and order as the input list.
- Use this glossary exactly when the terms appear: ${bang}.
- Keep codes, model numbers, dimensions, numbers, units like mm/m²/Ø and brand names unchanged (e.g. An Cường, Blum, Hafele).
- Keep personal names and company names exactly as given, including Vietnamese diacritics. If an item is only a proper name, return it unchanged.
- Keep separators such as " | ", " · ", " – " and their order.
- Short labels stay short (Title Case for group names, normal case otherwise). No explanations.
Input:
${dong}`;
}

/** Đọc mảng JSON trả về từ AI, đảm bảo đủ độ dài */
function docKetQuaAI(text: string, n: number): string[] {
  const m = String(text || '').match(/\[[\s\S]*\]/);
  const arr = m ? JSON.parse(m[0]) : [];
  if (!Array.isArray(arr)) throw new Error('AI trả về không phải mảng');
  return Array.from({ length: n }, (_, i) => String(arr[i] ?? '').trim());
}

async function dichBangGemini(apiKey: string, ds: Array<{ vi: string; loai: LoaiDuLieu }>): Promise<string[]> {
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Chỉ nhận POST' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(501).json({ ok: false, error: 'Máy chủ chưa cấu hình GEMINI_API_KEY' });
  const ds = (req.body?.ds || []) as Array<{ vi: string; loai: LoaiDuLieu }>;
  if (!Array.isArray(ds) || !ds.length) return res.status(400).json({ ok: false, error: 'Thiếu danh sách cần dịch' });
  if (ds.length > 60 || ds.some(d => typeof d?.vi !== 'string' || d.vi.length > 300)) return res.status(413).json({ ok: false, error: 'Danh sách quá lớn' });
  try {
    res.json({ ok: true, en: await dichBangGemini(key, ds) });
  } catch (e) {
    console.error('[dich-du-lieu]', e);
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
}
