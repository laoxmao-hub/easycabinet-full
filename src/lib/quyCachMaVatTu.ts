/**
 * QUY ƯỚC MÃ VẬT TƯ — dùng chung cho mọi luồng sinh mã mới.
 *
 * Theo danh mục kho chuẩn (excel/Kho_Vat_Tu_2026-11-19):
 *   <PREFIX>-<MNEMONIC>-<THÔNG SỐ>[-<THƯƠNG HIỆU>][-<VẬT LIỆU>]
 *   Ví dụ: PK-BLAD-NA-DTC-KEM, MEP-ANDD-36W-DIEN, VTP-BTGA-T03-GO,
 *          MMC-CTXA-80X60M-TOTAL-DIEN22, VLXD-GTTM-100X100M-NA
 * Ván công nghiệp:
 *   <VCN>-<LOẠI VÁN>-<ĐỘ DÀY>-<PHỦ>[-<SỐ MẶT>][-<MÀU>]-<VẬT LIỆU>
 *   Ví dụ: VCN-MDF-18-MEL-2M-0367-MEL, VCN-HDF-18-RAW-1M-RAW
 * Mã cũ MAT-XXXXX không còn được sinh mới.
 *
 * MNEMONIC: 4 ký tự — chữ cái đầu các từ + ký tự thứ hai (bỏ từ nối, bỏ từ bắt đầu bằng số).
 * THÔNG SỐ: kích thước / Ø / W / M / đơn vị... không có thì `NA`.
 * VẬT LIỆU: inox, kẽm, niken, melamine, laminate, veneer, nhôm, gỗ, đá...; nhóm Phụ kiện mặc định KEM.
 */

const boDau = (t: string) =>
  String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');

const rutGon = (s: string, max = 10) =>
  boDau(s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, max) || 'NA';

const THUONG_HIEU: Record<string, string> = {
  blum: 'Blum', hafele: 'Hafele', dtc: 'DTC', ivan: 'Ivan', vickini: 'Vickini', taura: 'Taura',
  inax: 'Inax', makita: 'Makita', total: 'Total', eurogold: 'Eurogold', higold: 'Higold',
  starlink: 'Starlink', xingfa: 'Xingfa', duratool: 'Duratool', apollo: 'Apollo', arden: 'Arden',
  bluenails: 'Bluenails', outriger: 'Outriger', matex: 'Matex', genta: 'Genta', toda: 'Toda',
  vvp: 'VVP', sala: 'Sala', adino: 'Adino', teeniax: 'Teeniax', bugjo: 'Bugjo', dosle: 'Dosle',
  slido: 'Slido', 'd-line': 'D-Line', toto: 'Toto', camel: 'Camel',
};

const MA_VAT_LIEU: Array<[RegExp, string]> = [
  [/inox\s*304/, 'INOX304'], [/inox/, 'INX'], [/mạ kẽm|kẽm/, 'KEM'], [/niken/, 'NIK'],
  [/melamine/, 'MEL'], [/laminate/, 'LAM'], [/veneer/, 'VEN'],
  [/nhựa/, 'NHU'], [/nhôm/, 'ANO'], [/cao su/, 'CAOSU'], [/thép/, 'THEP'],
  [/mica/, 'MICA'], [/kính/, 'KINH'], [/gỗ/, 'GO'], [/đá/, 'DA'],
  [/sơn/, 'SON'], [/keo/, 'KEO'], [/đồng/, 'DONG'], [/sắt/, 'SAT'],
  [/giấy/, 'GIAY'], [/vải/, 'VAI'], [/xốp|mốp/, 'XOP'], [/bông/, 'BONG'], [/nylon/, 'NYLON'],
];

/** Mã vật liệu suy từ tên; không nhận ra thì lấy mặc định theo nhóm */
export function maVatLieu(ten: string, prefix: string): string {
  const t = boDau(ten).toLowerCase();
  for (const [re, ma] of MA_VAT_LIEU) if (re.test(t)) return ma;
  if (prefix === 'PK') return 'KEM';
  if (prefix === 'MEP') return /led/.test(t) ? 'LED' : 'DIEN';
  if (prefix === 'MMC') return /pin/.test(t) ? 'PIN' : 'DIEN22';
  if (prefix === 'CCDC') return 'THUC';
  if (prefix === 'FOIL') return 'PVCE';
  return 'NA';
}

const TU_NOI = /^(va|cho|cua|theo|loai|co|khong)$/i;

/** Viết tắt 4 ký tự: chữ cái đầu các từ + ký tự thứ hai (bỏ từ nối và từ bắt đầu bằng số) */
export function vietTat(ten: string): string {
  const words = boDau(ten).replace(/[^A-Za-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
    .filter(w => !TU_NOI.test(w) && !/^\d/.test(w));
  const initials = words.map(w => w[0].toUpperCase()).join('');
  const base = (initials + words.map(w => w[1] || '').join('').toUpperCase()).slice(0, 4);
  return base.length >= 2 ? base : (words[0] || 'VT').slice(0, 4).toUpperCase();
}

const NA = 'Không áp dụng';

/** Thông số kỹ thuật chính trong tên */
function thongSo(ten: string): string {
  const t = ten.replace(/\s+/g, ' ');
  let m = t.match(/(?<!\/)(\d+(?:[.,]\d+)?)\s*[x×]\s*(?<!\/)(\d+(?:[.,]\d+)?)(?:\s*[x×]\s*(\d+(?:[.,]\d+)?))?/i);
  if (m) return `${m[1].replace(',', '.')} x ${m[2].replace(',', '.')}${m[3] ? ' x ' + m[3].replace(',', '.') : ''} mm`;
  m = t.match(/Ø\s*(\d+(?:[.,]\d+)?)/) || t.match(/phi\s*(\d+(?:[.,]\d+)?)/i);
  if (m) return `Ø${m[1].replace(',', '.')} mm`;
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(w|kw)\b/i);
  if (m) return `${m[1].replace(',', '.')}${m[2].toUpperCase()}`;
  m = t.match(/(\d+(?:[.,]\d+)?)(M)\b/);
  if (m) return `${m[1].replace(',', '.')}M`;
  m = t.match(/(\d+(?:[.,]\d+)?)\s*(ml|mm|l|kg|m)\b/i);
  if (m) return `${m[1].replace(',', '.')} ${m[2].toLowerCase()}`;
  m = t.match(/\b(\d{1,2}\/\d{1,3})\b/);
  if (m) return m[1];
  m = t.match(/\b([A-Z]{1,3}\d{1,4}[A-Z]?)\b/);
  if (m) return m[1].toUpperCase();
  const soCuoi = [...t.matchAll(/\b(\d{1,4}(?:[.,]\d+)?)\b/g)].pop();
  if (soCuoi) return soCuoi[1].replace(',', '.');
  return NA;
}

/** Đuôi thông số cho mã: 18 mm → 18, Ø25 → 25, 127x89 → 127x89, 80x60mm → 80X60M */
function maThongSo(ten: string): string {
  const spec = thongSo(ten);
  if (!spec || spec === NA) return 'NA';
  return rutGon(spec.replace(/\s*mm\s*$/i, 'm').replace(/\s+/g, ''), 10);
}

/** Mã thương hiệu (DTC, BLUM...) — không có thì bỏ phần này */
export function maThuongHieu(ten: string): string {
  const t = boDau(ten).toLowerCase();
  const b = Object.keys(THUONG_HIEU)
    .find(k => new RegExp(`(^|[^a-z])${k.replace('-', '\\-')}([^a-z]|$)`).test(t));
  return b ? rutGon(THUONG_HIEU[b] || b, 6) : '';
}

const laVan = (ten: string) =>
  /^(ván|mdf|hdf|mfc|plywood|wpb|cdf|okal|osb|lvl|pb|tấm laminate|tấm veneer|veneer)/i.test(ten);

/** Vật tư thực sự là ván: mã nhóm VCN-… hoặc tên bắt đầu bằng loại ván. Dùng để gắn nhãn "Ván"
 * (mảng projectPanels/panels chứa mọi vật tư dự án, không riêng ván). */
export function laVatTuVan(ten: string, ma?: string): boolean {
  const m = String(ma || '').trim().toUpperCase();
  if (m.startsWith('VCN-')) return true;
  return laVan(String(ten || '').trim());
}

/** Nhãn nhóm vật tư theo tiền tố mã kho — để mọi dòng vật tư đều có nhãn loại */
const NHAN_THEO_TIEN_TO: Record<string, { nhan: string; ten: string }> = {
  VCN: { nhan: 'Ván', ten: 'Ván công nghiệp' },
  PK: { nhan: 'Phụ kiện', ten: 'Phụ kiện' },
  MEP: { nhan: 'Cơ điện', ten: 'Cơ điện (MEP)' },
  VTP: { nhan: 'Vật tư phụ', ten: 'Vật tư phụ' },
  GTN: { nhan: 'Gỗ TN', ten: 'Gỗ tự nhiên' },
  BN: { nhan: 'Bọc nệm', ten: 'Bọc nệm' },
  FOIL: { nhan: 'Foil', ten: 'Tấm phủ / foil' },
  MMC: { nhan: 'Máy móc', ten: 'Máy móc, thiết bị' },
  CCDC: { nhan: 'CCDC', ten: 'Công cụ dụng cụ' },
  VLXD: { nhan: 'VLXD', ten: 'Vật liệu xây dựng' },
};

/** Nhóm của một vật tư theo tiền tố mã (VCN-, PK-, MEP-, VTP-…); không khớp thì null */
export function nhomVatTuTheoMa(ma?: string): { nhan: string; ten: string } | null {
  const m = String(ma || '').trim().toUpperCase();
  const prefix = (m.match(/^[A-Z]+/) || [])[0] || '';
  return NHAN_THEO_TIEN_TO[prefix] || null;
}

/** Ván công nghiệp: VCN-<loại ván>-<độ dày>-<phủ>[-<số mặt>][-<màu>]-<vật liệu> */
function maVan(prefix: string, ten: string): string {
  const board = ((ten.match(/^(mdf|hdf|mfc|plywood|wpb|cdf|okal|osb|lvl|pb)/i) || [])[1]
    || (ten.match(/^ván\s+(mdf|hdf|mfc|plywood|wpb|okal)/i) || [])[1]
    || 'VAN').toUpperCase();
  const day = ten.match(/(\d+(?:[.,]\d+)?)\s*mm/i)?.[1]?.replace(',', '.');
  const phu = /melamine/i.test(ten) ? 'Melamine' : /lame/i.test(ten) ? 'Laminate' : /veneer/i.test(ten) ? 'Veneer' : 'mộc';
  const maPhu = phu === 'Melamine' ? 'MEL' : phu === 'Laminate' ? 'LAM' : phu === 'Veneer' ? 'VEN' : 'RAW';
  const haiMat = /\b2m\b|2 mặt/i.test(ten);
  const motMat = !haiMat && (/\b1m\b|1 mặt/i.test(ten) || /1m .*1m/i.test(ten));
  const mau = (ten.match(/\b(\d{3,4}[a-z]{0,2}|h1[68]|h42)\b/i) || [])[1];
  const mauTen = mau ? mau.toUpperCase() : '';
  const parts = [prefix, board.replace(/[^A-Z]/g, '').slice(0, 4) || 'VAN', day || 'NA', maPhu];
  if (haiMat) parts.push('2M'); else if (motMat) parts.push('1M');
  if (mauTen) parts.push(rutGon(mauTen, 6));
  parts.push(maPhu);
  return parts.join('-');
}

/** Mã gốc theo quy ước (chưa xử lý trùng) */
export function maVatTuTheoQuyCach(maNhom: string, ten: string, quyCach = ''): string {
  const prefix = (maNhom || 'VT').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'VT';
  const full = `${ten} ${quyCach}`.replace(/\s+/g, ' ').trim();
  if (prefix === 'VCN' || laVan(ten)) return maVan(prefix === 'VCN' ? 'VCN' : prefix, full);

  const parts = [prefix, vietTat(full), maThongSo(full)];
  const brand = maThuongHieu(full);
  if (brand) parts.push(brand);
  const vl = maVatLieu(full, prefix);
  if (vl && vl !== 'NA') parts.push(vl);
  return parts.join('-').replace(/-+/g, '-');
}

/** Mã duy nhất: trùng thì thêm đuôi -2, -3… (đúng quy ước danh mục kho) */
export function maVatTuDuyNhat(base: string, daCo: Iterable<string>): string {
  const co = new Set([...daCo].map(c => String(c || '').trim().toUpperCase()));
  let ma = base;
  let n = 2;
  while (co.has(ma)) ma = `${base}-${n++}`;
  return ma;
}

/** Mã nhóm chuẩn theo tên nhóm khi nhóm chưa có vật tư nào để suy ra.
 * Mẫu viết KHÔNG DẤU vì `maNhomChuanTheoTen` so trên chuỗi đã bỏ dấu. */
const NHOM_CHUAN: Array<[RegExp, string]> = [
  [/boc nem/, 'BN'], [/cong cu/, 'CCDC'], [/foil|tam phu/, 'FOIL'], [/go tu nhien/, 'GTN'],
  [/co dien|\bmep\b/, 'MEP'], [/may moc|thiet bi/, 'MMC'], [/phu kien/, 'PK'],
  [/\bvan\b/, 'VCN'], [/vat lieu xay dung/, 'VLXD'], [/vat tu phu/, 'VTP'],
];

export function maNhomChuanTheoTen(tenNhom: string): string {
  const t = boDau(tenNhom).toLowerCase();
  return NHOM_CHUAN.find(([re]) => re.test(t))?.[1] || '';
}

/**
 * Mã vật tư MỚI theo quy ước danh mục kho (VCN-…, PK-…, MEP-…).
 * Mã cũ MAT-XXXXX chỉ dùng để đối chiếu vật tư cũ — không sinh mới nữa.
 * `daCo` để tránh trùng: truyền mã (và maMoi/maCu) của các vật tư đã có.
 */
export function sinhMaVatTuMoi(
  ten: string,
  opts: { nhom?: string; quyCach?: string } = {},
  daCo: Iterable<string> = [],
): string {
  const prefix = maNhomChuanTheoTen(opts.nhom || '') || 'VTP';
  const base = maVatTuTheoQuyCach(prefix, String(ten || '').trim(), opts.quyCach || '');
  return maVatTuDuyNhat(base, daCo);
}
