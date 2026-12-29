/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Các từ trong tên pháp nhân không mang nghĩa nhận diện */
const TU_PHAP_NHAN = new Set([
  'cong', 'ty', 'co', 'phan', 'tnhh', 'cp', 'ctcp', 'mtv', 'dn', 'doanh', 'nghiep',
  'tap', 'doan', 'chi', 'nhanh', 'ltd', 'jsc', 'corp', 'group', 'inc', 'va', 'and',
]);

/** Các từ mở đầu tên dự án không mang nghĩa nhận diện */
const TU_DU_AN = new Set([
  'du', 'an', 'cong', 'trinh', 'nha', 'can', 'ho', 'khu', 'toa', 'block', 'lo',
  'project', 'the', 'of', 'va', 'and',
]);

/** Bỏ dấu tiếng Việt và ký tự đặc biệt, giữ lại chữ và số */
function chuanHoa(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
}

/**
 * Sinh mã viết tắt từ chữ cái đầu mỗi từ, bỏ qua các từ không mang nghĩa nhận diện.
 * Nếu bỏ hết thì quay lại dùng toàn bộ từ, để không bao giờ trả về chuỗi rỗng vô lý.
 */
export function vietTat(name: string, loaiTru: Set<string>, maxLen = 8): string {
  const cleaned = chuanHoa(name);
  if (!cleaned) return '';

  const allWords = cleaned.split(/\s+/).filter(Boolean);
  const keptWords = allWords.filter(w => !loaiTru.has(w.toLowerCase()));
  const source = keptWords.length > 0 ? keptWords : allWords;

  return source
    .map(w => (/^\d+$/.test(w) ? w : w[0]))
    .join('')
    .toUpperCase()
    .slice(0, maxLen);
}

/** Gợi ý mã khách hàng từ tên pháp nhân. VD: "Công ty TNHH Nội Thất Hoàng Gia" → NTHG */
export function suggestCustomerCode(name: string): string {
  return vietTat(name, TU_PHAP_NHAN, 8);
}

/** Gợi ý phần viết tắt của tên dự án. VD: "Chung cư Sài Gòn Pearl" → CCSGP */
export function suggestProjectAbbr(name: string): string {
  return vietTat(name, TU_DU_AN, 10);
}

/**
 * Ghép mã dự án theo cấu trúc: Mã khách hàng + Tên dự án viết tắt.
 * VD: NTHG + "Biệt thự Thảo Điền" → NTHG_BTTD
 */
export function buildProjectCode(customerCode: string, projectName: string): string {
  const kh = (customerCode || '').trim().toUpperCase();
  const da = suggestProjectAbbr(projectName || '');
  if (!kh) return da;
  if (!da) return kh;
  return `${kh}_${da}`;
}
