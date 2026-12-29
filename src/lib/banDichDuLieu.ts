/**
 * BẢN DỊCH DỮ LIỆU (collection banDich) — phần dùng chung trình duyệt + máy chủ, không đụng DOM / Firestore.
 *
 * Dữ liệu người dùng nhập (tên vật tư, nhóm vật tư, quy cách, cấu kiện, hạng mục BOQ, chức vụ, phòng ban…) được dịch
 * sang tiếng Anh bằng AI và lưu một lần vào kho chung `banDich`. Khi chọn English, lớp dịch giao diện tra kho này.
 * Mỗi doc: id = khoá băm của câu tiếng Việt đã chuẩn hoá.
 */

export type NguonBanDich = 'ai' | 'mo_phong' | 'tay';
export type TrangThaiBanDich = 'cho_duyet' | 'da_duyet';
export type LoaiDuLieu = 'vat_tu' | 'cau_kien' | 'boq' | 'du_an' | 'nhan_su' | 'khac';

export interface BanDich {
  id: string;
  vi: string;
  en: string;
  nguon: NguonBanDich;
  trangThai: TrangThaiBanDich;
  loai: LoaiDuLieu;
  /** Nơi phát sinh, VD "materials.name" */
  noiPhatSinh?: string;
  taoLuc?: string;
  suaBoi?: string;
  suaLuc?: string;
  duyetBoi?: string;
  duyetLuc?: string;
}

export const NHAN_LOAI_DU_LIEU: Record<LoaiDuLieu, string> = {
  vat_tu: 'Vật tư', cau_kien: 'Cấu kiện', boq: 'Hạng mục BOQ', du_an: 'Dự án', nhan_su: 'Nhân sự', khac: 'Khác',
};
export const NHAN_NGUON: Record<NguonBanDich, [string, string]> = {
  ai: ['AI dịch', 'bg-indigo-100 text-indigo-700'],
  mo_phong: ['Dịch mô phỏng', 'bg-amber-100 text-amber-700'],
  tay: ['Sửa tay', 'bg-emerald-100 text-emerald-700'],
};

export const VI_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
/** Độ dài tối đa của một chuỗi dữ liệu đưa đi dịch (ghi chú dài không dịch tự động) */
export const DAI_TOI_DA = 200;

export const chuanKhoa = (s: string) => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/** Khoá doc ổn định cho một câu tiếng Việt (2 × FNV-1a 32 bit) */
export function idBanDich(vi: string): string {
  const s = chuanKhoa(vi);
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x5bd1e995) >>> 0;
  }
  return `bd_${h1.toString(36)}${h2.toString(36)}`;
}

/** Chuỗi có đáng đưa đi dịch không */
export const canDich = (s: unknown): s is string =>
  typeof s === 'string' && VI_RE.test(s) && s.trim().length > 0 && s.trim().length <= DAI_TOI_DA;

/** Thuật ngữ ngành nội thất / xây dựng — AI phải dịch theo đúng bảng này */
export const THUAT_NGU: Array<[string, string]> = [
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

export const NHAN_LOAI_EN: Record<LoaiDuLieu, string> = {
  vat_tu: 'material / material group / specification', cau_kien: 'furniture component / cluster / accessory',
  boq: 'bill of quantities work item', du_an: 'project name / location', nhan_su: 'job title / department / team', khac: 'general',
};

/** Prompt cho AI: dịch danh sách chuỗi, trả về mảng cùng thứ tự */
export function promptDich(ds: Array<{ vi: string; loai: LoaiDuLieu }>): string {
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
export function docKetQuaAI(text: string, n: number): string[] {
  const m = String(text || '').match(/\[[\s\S]*\]/);
  const arr = m ? JSON.parse(m[0]) : [];
  if (!Array.isArray(arr)) throw new Error('AI trả về không phải mảng');
  return Array.from({ length: n }, (_, i) => String(arr[i] ?? '').trim());
}
