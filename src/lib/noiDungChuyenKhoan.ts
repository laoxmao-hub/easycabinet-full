/**
 * NỘI DUNG CHUYỂN KHOẢN CHUẨN — soạn và đọc ngược
 *
 * Quy ước một lệnh chi:   <MÃ DỰ ÁN> - <NCC VIẾT TẮT> - <MÃ CP> <NỘI DUNG VIẾT TẮT>
 *   ví dụ:                KCI-BTDK - VANHP - CPNVLNC TT TH D2
 *   đọc thành:            dự án KCI_BTDK · NCC Ván Hoàng Phát · CPNVLNC · "Thanh toán tiền hàng đợt 2"
 *
 * Bộ đọc không dựa vào dấu "-" mà dò theo danh sách dự án, nhà cung cấp và mã DT/CP có trong hệ thống,
 * nên vẫn đọc được khi ngân hàng bỏ dấu, đổi "_" thành khoảng trắng hoặc tự chèn chữ phía trước.
 */
import { KHOAN_MUC, MA_THAY_THE, laTrungTam, timKhoanMuc } from './financeCodes';

/* ------------------------------------------------------------------ */
/*  Chuẩn hoá                                                         */
/* ------------------------------------------------------------------ */
export function boDau(s: string): string {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}
/** Viết hoa, bỏ dấu, chỉ giữ chữ số và khoảng trắng */
export function chuanHoa(s: string): string {
  return boDau(s).toUpperCase().replace(/[^A-Z0-9%]+/g, ' ').trim().replace(/\s+/g, ' ');
}
export const gop = (s: string) => chuanHoa(s).replace(/\s+/g, '');

/** Chữ được phép trong nội dung chuyển khoản (đa số ngân hàng chỉ nhận A-Z 0-9 khoảng trắng và - . ,) */
const choPhepCK = (s: string) => boDau(s).toUpperCase().replace(/_/g, '-').replace(/[^A-Z0-9 .,\-]+/g, ' ').replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------------ */
/*  Từ viết tắt phần nội dung                                         */
/* ------------------------------------------------------------------ */
export const VIET_TAT: Array<{ ma: string; nghia: string }> = [
  { ma: 'TT', nghia: 'Thanh toán' },
  { ma: 'TU', nghia: 'Tạm ứng' },
  { ma: 'DC', nghia: 'Đặt cọc' },
  { ma: 'CL', nghia: 'còn lại' },
  { ma: 'QT', nghia: 'Quyết toán' },
  { ma: 'TH', nghia: 'tiền hàng' },
  { ma: 'NC', nghia: 'nhân công' },
  { ma: 'VC', nghia: 'vận chuyển' },
  { ma: 'GC', nghia: 'gia công' },
  { ma: 'LD', nghia: 'lắp đặt' },
  { ma: 'VT', nghia: 'vật tư' },
  { ma: 'PK', nghia: 'phụ kiện' },
  { ma: 'HD', nghia: 'hợp đồng' },
  { ma: 'HDON', nghia: 'hoá đơn' },
  { ma: 'BH', nghia: 'bảo hành' },
  { ma: 'PS', nghia: 'phát sinh' },
  { ma: 'D1', nghia: 'đợt 1' }, { ma: 'D2', nghia: 'đợt 2' }, { ma: 'D3', nghia: 'đợt 3' },
  { ma: 'D4', nghia: 'đợt 4' }, { ma: 'D5', nghia: 'đợt 5' },
];
const BANG_VIET_TAT = new Map(VIET_TAT.map(v => [v.ma, v.nghia]));

/** Chữ ngân hàng tự chèn hoặc lặp lại, bỏ khỏi diễn giải */
const TU_NHIEU = new Set(['DRACO', 'IBFT', 'NAPAS', 'MBVCB', 'TRACE', 'REF', 'CK', 'CT']);
const laNhieu = (t: string) => TU_NHIEU.has(t) || /^FT\d{5,}/.test(t) || /^\d{9,}$/.test(t);

function moRongToken(t: string): string {
  if (BANG_VIET_TAT.has(t)) return BANG_VIET_TAT.get(t)!;
  const pt = t.match(/^(\d{1,3})PT$/);
  if (pt) return `${pt[1]}%`;
  const dot = t.match(/^DOT(\d)$/);
  if (dot) return `đợt ${dot[1]}`;
  const th = t.match(/^T(\d{1,2})$/);
  if (th && Number(th[1]) >= 1 && Number(th[1]) <= 12) return `tháng ${Number(th[1])}`;
  return t.toLowerCase();
}

/** Chữ không dấu hay gặp trong nội dung CK → có dấu, để diễn giải dễ đọc */
const CO_DAU: Array<[RegExp, string]> = ([
  ['thanh toan', 'thanh toán'], ['tam ung', 'tạm ứng'], ['dat coc', 'đặt cọc'], ['con lai', 'còn lại'],
  ['tien hang', 'tiền hàng'], ['tien', 'tiền'], ['hang', 'hàng'], ['dien', 'điện'], ['nuoc', 'nước'],
  ['luong', 'lương'], ['nhan vien', 'nhân viên'], ['cong nhan', 'công nhân'], ['nhan cong', 'nhân công'],
  ['van chuyen', 'vận chuyển'], ['lap dat', 'lắp đặt'], ['gia cong', 'gia công'], ['hop dong', 'hợp đồng'],
  ['hoa don', 'hoá đơn'], ['vat tu', 'vật tư'], ['phu kien', 'phụ kiện'], ['thang', 'tháng'], ['dot', 'đợt'],
  ['mua', 'mua'], ['son', 'sơn'], ['go', 'gỗ'], ['kinh', 'kính'], ['ung', 'ứng'], ['thue', 'thuê'],
  ['xuong', 'xưởng'], ['van phong', 'văn phòng'], ['phi', 'phí'], ['coc', 'cọc'], ['quyet toan', 'quyết toán'],
] as Array<[string, string]>).map(([a, b]) => [new RegExp(`(^|\\s)${a}(?=\\s|$)`, 'g'), `$1${b}`]);

function themDau(s: string): string {
  let r = s;
  for (const [re, thay] of CO_DAU) r = r.replace(re, thay);
  return r.replace(/tháng (\d{1,2}) (\d{4})/g, 'tháng $1/$2');
}

/* ------------------------------------------------------------------ */
/*  Soạn nội dung chuẩn                                               */
/* ------------------------------------------------------------------ */
export interface DuAnCK { code: string; name: string; vietTat?: string }
export interface NccCK { code: string; name: string; vietTat?: string; soTaiKhoan?: string }

const BO_QUA_TEN = new Set(['CONG', 'TY', 'TNHH', 'CP', 'CTCP', 'MTV', 'DAI', 'LY', 'CO', 'PHAN', 'DOANH', 'NGHIEP',
  'THUONG', 'MAI', 'DICH', 'VU', 'SAN', 'XUAT', 'XAY', 'DUNG', 'TM', 'DV', 'SX', 'XD', 'VA', 'CN', 'CHI', 'NHANH', 'HO', 'KINH']);

/** Viết tắt NCC dùng trong nội dung CK: ưu tiên tên viết tắt đã khai, rồi mã bỏ "NCC-" */
export function vietTatNcc(n: NccCK): string {
  if (n.vietTat?.trim()) return choPhepCK(n.vietTat).replace(/\s+/g, '');
  if (n.code) return choPhepCK(n.code.replace(/^NCC[-_]?/i, '')).replace(/\s+/g, '');
  return chuanHoa(n.name).split(' ').filter(w => !BO_QUA_TEN.has(w)).join('').slice(0, 12);
}
export function vietTatDuAn(d: DuAnCK): string {
  return choPhepCK(d.vietTat?.trim() || d.code).replace(/\s+/g, '-');
}

export function soanNoiDungCK(p: { duAn?: DuAnCK | null; projectCode?: string; ncc?: NccCK | null; doiTac?: string; khoanMuc?: string; ghiChu?: string }): string {
  const da = p.duAn ? vietTatDuAn(p.duAn) : (p.projectCode ? choPhepCK(p.projectCode).replace(/\s+/g, '-') : '');
  const nc = p.ncc ? vietTatNcc(p.ncc) : (p.doiTac ? chuanHoa(p.doiTac).split(' ').filter(w => !BO_QUA_TEN.has(w)).join('').slice(0, 12) : '');
  const km = p.khoanMuc ? choPhepCK(timKhoanMuc(p.khoanMuc)?.code || p.khoanMuc) : '';
  const gc = p.ghiChu ? choPhepCK(p.ghiChu) : '';
  return [da, nc, [km, gc].filter(Boolean).join(' ')].filter(Boolean).join(' - ');
}

/* ------------------------------------------------------------------ */
/*  Đọc ngược nội dung                                                */
/* ------------------------------------------------------------------ */
export type MucTin = 'noi_dung' | 'suy_luan' | 'khong';

export interface KetQuaPhanTich {
  projectCode: string;
  projectTin: MucTin;
  nccCode: string;
  doiTac: string;
  nccTin: MucTin;
  khoanMuc: string;
  kmTin: MucTin;
  kmLyDo: string;
  dienGiai: string;
  canhBao: string[];
}

interface Khop { start: number; end: number; diem: number }

/** Tìm đoạn token liên tiếp ghép lại đúng bằng khoá (đã gộp, không khoảng trắng) */
function timDoan(tokens: string[], khoa: string, daDung: boolean[]): Khop | null {
  if (!khoa) return null;
  for (let i = 0; i < tokens.length; i++) {
    if (daDung[i]) continue;
    let s = '';
    for (let j = i; j < tokens.length && s.length < khoa.length; j++) {
      if (daDung[j]) break;
      s += tokens[j];
      if (s === khoa) return { start: i, end: j, diem: khoa.length };
    }
  }
  return null;
}

interface UngVien<T> { muc: T; khoa: string[]; uuTien: number }

function chonTotNhat<T>(tokens: string[], daDung: boolean[], ds: UngVien<T>[], gopToanBo: string): { muc: T; khop: Khop | null } | null {
  let tot: { muc: T; khop: Khop | null; diem: number } | null = null;
  for (const u of ds) {
    for (const k of u.khoa) {
      if (k.length < 2) continue;
      const kh = timDoan(tokens, k, daDung);
      if (kh) {
        const diem = kh.diem * 10 + u.uuTien;
        if (!tot || diem > tot.diem) tot = { muc: u.muc, khop: kh, diem };
      } else if (k.length >= 6 && gopToanBo.includes(k)) {
        // dính liền với chữ khác (ngân hàng bỏ khoảng trắng) — tin thấp hơn
        const diem = k.length * 5 + u.uuTien;
        if (!tot || diem > tot.diem) tot = { muc: u.muc, khop: null, diem };
      }
    }
  }
  return tot ? { muc: tot.muc, khop: tot.khop } : null;
}

const dungDoan = (daDung: boolean[], k: Khop | null) => { if (k) for (let i = k.start; i <= k.end; i++) daDung[i] = true; };

/** Bảng mã đã gộp → mã chuẩn, gồm cả mã cũ và mã gõ sai hay gặp */
const BANG_MA: Map<string, string> = (() => {
  const m = new Map<string, string>();
  KHOAN_MUC.forEach(k => m.set(gop(k.code), k.code));
  Object.entries(MA_THAY_THE).forEach(([cu, moi]) => m.set(gop(cu), moi));
  return m;
})();

/** Gợi ý mã DT/CP từ chữ trong nội dung khi người chuyển không ghi mã */
function suyMa(text: string, projectCode: string, coNcc: boolean): { code: string; lyDo: string } | null {
  const xuong = projectCode === 'XUONG';
  const vp = projectCode === 'VP';
  const duAnThat = !!projectCode && !laTrungTam(projectCode);
  const co = (re: RegExp) => re.test(text);
  if (co(/\bNOI BO\b|CHUYEN TIEN NOI BO/)) return { code: 'CKNB', lyDo: 'có chữ "nội bộ"' };
  if (co(/\bBHXH\b|BAO HIEM XA HOI/)) return { code: 'BHXH', lyDo: 'có chữ BHXH' };
  if (co(/\bTNCN\b/)) return { code: 'TNCN', lyDo: 'có chữ TNCN' };
  if (co(/LAI VAY|PHI QUAN LY TAI KHOAN|PHI TK|PHI SMS/)) return { code: 'CPLV', lyDo: 'lãi vay / phí tài khoản' };
  if (co(/RUT VON|RUT TIEN/)) return { code: 'RV00', lyDo: 'rút vốn / rút tiền' };
  if (co(/HOA HONG/)) return duAnThat ? { code: 'CPBH3', lyDo: 'hoa hồng khách của dự án' } : { code: 'CPL3', lyDo: 'hoa hồng nhân viên' };
  if (co(/\bLUONG\b/)) {
    if (co(/\bCTV\b|CONG TAC VIEN/)) return { code: 'CPL2', lyDo: 'lương cộng tác viên' };
    if (co(/THUE NGOAI/)) return { code: 'CPVH8', lyDo: 'lương công nhân thuê ngoài' };
    if (xuong || co(/CONG NHAN/)) return { code: 'CPVH7', lyDo: 'lương công nhân xưởng' };
    return { code: 'CPL1', lyDo: 'lương nhân viên' };
  }
  if (co(/TIEP KHACH/)) return { code: 'CPBH2', lyDo: 'tiếp khách' };
  if (co(/CONG TAC/)) return { code: 'CPBH4', lyDo: 'công tác phí' };
  if (co(/MARKETING|QUANG CAO|\bADS\b/)) return { code: 'CPBH1', lyDo: 'marketing' };
  if (co(/THUE XUONG/)) return { code: 'CPVH6', lyDo: 'thuê xưởng' };
  if (co(/THUE VP|THUE VAN PHONG/)) return { code: 'CSVC2', lyDo: 'thuê văn phòng' };
  if (co(/TIEN DIEN|\bDIEN\b|\bEVN\b/)) return xuong || !vp ? { code: 'CPVH4', lyDo: 'tiền điện xưởng' } : { code: 'CSVC3', lyDo: 'tiền điện văn phòng' };
  if (co(/TIEN NUOC|CAP NUOC/)) return vp ? { code: 'CSVC4', lyDo: 'tiền nước văn phòng' } : { code: 'CPVH5', lyDo: 'tiền nước xưởng' };
  if (co(/INTERNET|WIFI|CUOC MANG|\bFPT\b|VIETTEL/)) return vp ? { code: 'CSVC5', lyDo: 'internet văn phòng' } : { code: 'CPVH9', lyDo: 'internet xưởng' };
  if (co(/\bCONT\b|CONTAINER|XUAT KHAU|LOGISTIC|\bCO\b CHUNG NHAN/)) return { code: 'PTVC', lyDo: 'vận chuyển hàng xuất khẩu' };
  if (co(/GRAB|THUE XE|VAN CHUYEN|\bVC\b|CHUYEN PHAT|\bSHIP\b|GIAO HANG/))
    return xuong ? { code: 'CPVH3', lyDo: 'vận chuyển của xưởng' } : { code: 'CSVC1', lyDo: 'vận chuyển, Grab, thuê xe' };
  if (co(/PHI CONG TRINH/)) return { code: 'PCT', lyDo: 'phí công trình' };
  if (co(/\bTU\b|TAM UNG/) && !coNcc) return { code: 'CTU', lyDo: 'tạm ứng cho người, không phải NCC' };
  return null;
}

export interface NguCanh {
  duAn: DuAnCK[];
  ncc: NccCK[];
  /** Mã DT/CP dùng nhiều nhất trước đây theo mã NCC — học từ sổ thu chi */
  maQuenNcc?: Record<string, string>;
}

export function phanTichNoiDungCK(noiDung: string, ctx: NguCanh, phu: { nguoiNhan?: string; soTaiKhoanNhan?: string } = {}): KetQuaPhanTich {
  const text = chuanHoa(noiDung);
  const tokens = text ? text.split(' ') : [];
  const daDung = tokens.map(laNhieu);
  const gopTB = tokens.join('');
  const canhBao: string[] = [];

  /* 1. Mã DT/CP: chỉ nhận khi đứng thành chữ riêng (hoặc ghép 2 chữ liền nhau như "CPVH 1") */
  let khoanMuc = '';
  let kmTin: MucTin = 'khong';
  let kmLyDo = '';
  for (let i = 0; i < tokens.length && !khoanMuc; i++) {
    if (daDung[i]) continue;
    const mot = BANG_MA.get(tokens[i]);
    if (mot) { khoanMuc = mot; daDung[i] = true; break; }
    if (i + 1 < tokens.length && !daDung[i + 1]) {
      const hai = BANG_MA.get(tokens[i] + tokens[i + 1]);
      if (hai && /^[A-Z]+$/.test(tokens[i])) { khoanMuc = hai; daDung[i] = daDung[i + 1] = true; }
    }
  }
  if (khoanMuc) { kmTin = 'noi_dung'; kmLyDo = 'ghi trong nội dung'; }

  /* 2. Dự án */
  const dsDuAn: UngVien<DuAnCK>[] = ctx.duAn.map(d => ({
    muc: d, uuTien: 3,
    khoa: [gop(d.code), d.vietTat ? gop(d.vietTat) : '', gop(d.name)].filter(k => k.length >= 3),
  }));
  dsDuAn.push(
    { muc: { code: 'XUONG', name: 'Xưởng sản xuất' }, khoa: ['XUONG', 'NHAXUONG'], uuTien: 1 },
    { muc: { code: 'VP', name: 'Văn phòng' }, khoa: ['VP', 'VANPHONG'], uuTien: 1 },
  );
  // "VP" quá ngắn: chỉ nhận khi đứng riêng — timDoan đã bảo đảm điều đó
  const daChon = chonTotNhat(tokens, daDung, dsDuAn, gopTB);
  let projectCode = daChon?.muc.code || '';
  let projectTin: MucTin = projectCode ? 'noi_dung' : 'khong';
  if (daChon) dungDoan(daDung, daChon.khop);

  /* 3. Nhà cung cấp: số tài khoản nhận > nội dung > tên người nhận */
  let ncc: NccCK | null = null;
  let nccTin: MucTin = 'khong';
  const stk = (phu.soTaiKhoanNhan || '').replace(/\D/g, '');
  if (stk.length >= 6) {
    ncc = ctx.ncc.find(n => (n.soTaiKhoan || '').replace(/\D/g, '') === stk) || null;
    if (ncc) nccTin = 'noi_dung';
  }
  const dsNcc: UngVien<NccCK>[] = ctx.ncc.map(n => ({
    muc: n, uuTien: 2,
    khoa: [
      n.vietTat ? gop(n.vietTat) : '',
      gop(n.code.replace(/^NCC[-_]?/i, '')),
      gop(n.code),
      chuanHoa(n.name).split(' ').filter(w => !BO_QUA_TEN.has(w)).join(''),
    ].filter(k => k.length >= 3),
  }));
  const nccTrongND = chonTotNhat(tokens, daDung, dsNcc, gopTB);
  if (nccTrongND) {
    if (!ncc) { ncc = nccTrongND.muc; nccTin = 'noi_dung'; }
    if (nccTrongND.muc === ncc) dungDoan(daDung, nccTrongND.khop);
  }
  if (!ncc && phu.nguoiNhan) {
    const ten = chuanHoa(phu.nguoiNhan).split(' ').filter(w => !BO_QUA_TEN.has(w)).join('');
    if (ten.length >= 3) {
      ncc = ctx.ncc.find(n => {
        const k = chuanHoa(n.name).split(' ').filter(w => !BO_QUA_TEN.has(w)).join('');
        return k.length >= 3 && (ten.includes(k) || k.includes(ten));
      }) || null;
      if (ncc) nccTin = 'suy_luan';
    }
  }
  let doiTac = ncc?.name || '';
  if (!ncc && phu.nguoiNhan) doiTac = phu.nguoiNhan.trim();

  /* 4. Mã chưa ghi → suy từ chữ trong nội dung, rồi từ thói quen của NCC, rồi theo loại dự án */
  if (!khoanMuc) {
    const s = suyMa(text, projectCode, !!ncc);
    if (s) { khoanMuc = s.code; kmLyDo = s.lyDo; kmTin = 'suy_luan'; }
    else if (ncc && ctx.maQuenNcc?.[ncc.code]) { khoanMuc = ctx.maQuenNcc[ncc.code]; kmLyDo = `mã hay dùng cho ${vietTatNcc(ncc)}`; kmTin = 'suy_luan'; }
    else if (projectCode && !laTrungTam(projectCode)) { khoanMuc = 'CPNVLNC'; kmLyDo = 'chi cho dự án'; kmTin = 'suy_luan'; }
    else if (projectCode === 'XUONG') { khoanMuc = 'CPVH1'; kmLyDo = 'chi cho xưởng'; kmTin = 'suy_luan'; }
  }

  /* 5. Dự án chưa ghi → theo quy tắc phân bổ của mã */
  const km = timKhoanMuc(khoanMuc);
  if (!projectCode && km) {
    const tt = km.phanBo === 'xuong' ? 'XUONG' : km.phanBo === 'vp' ? 'VP' : km.phanBo === 'cty' ? 'CTY' : (km.ttMacDinh || '');
    if (tt) { projectCode = tt; projectTin = 'suy_luan'; }
  }

  /* 6. Diễn giải: phần còn lại, mở rộng chữ viết tắt */
  const conLai = tokens.filter((_, i) => !daDung[i]);
  let dienGiai = themDau(conLai.map(moRongToken).join(' ').replace(/\s+/g, ' ').trim());
  if (dienGiai) dienGiai = dienGiai.charAt(0).toUpperCase() + dienGiai.slice(1);
  if (!dienGiai && km) dienGiai = km.name;
  if (ncc && dienGiai && !gop(dienGiai).includes(gop(vietTatNcc(ncc))))
    dienGiai = /\scho$/.test(dienGiai) ? `${dienGiai} ${ncc.name}` : `${dienGiai} cho ${ncc.name}`;

  if (!projectCode) canhBao.push('Không thấy mã dự án trong nội dung — chọn dự án trước khi lưu.');
  if (!khoanMuc) canhBao.push('Không xác định được mã DT/CP.');
  else if (kmTin === 'suy_luan') canhBao.push(`Mã ${khoanMuc} là gợi ý (${kmLyDo}) — kiểm tra lại.`);
  if (!ncc) canhBao.push(phu.nguoiNhan ? `Người nhận "${phu.nguoiNhan}" chưa có trong danh mục NCC.` : 'Không thấy nhà cung cấp trong nội dung.');

  return { projectCode, projectTin, nccCode: ncc?.code || '', doiTac, nccTin, khoanMuc, kmTin, kmLyDo, dienGiai, canhBao };
}

/* ------------------------------------------------------------------ */
/*  Tách trường từ chữ OCR của ảnh màn hình ngân hàng                 */
/* ------------------------------------------------------------------ */
export interface DuLieuAnhCK {
  soTien?: number;
  ngay?: string;          // YYYY-MM-DD
  gio?: string;
  noiDung?: string;
  nguoiNhan?: string;
  soTaiKhoanNhan?: string;
  nganHangNhan?: string;
  nganHangChuyen?: string;
  maGiaoDich?: string;
}

export function docSoTien(s: string): number {
  const m = (s || '').replace(/[^\d.,\s]/g, ' ').match(/\d{1,3}(?:[.,\s]\d{3})+|\d{4,}/);
  if (!m) return 0;
  return Number(m[0].replace(/[.,\s]/g, '')) || 0;
}

export function nganHangTuChu(s: string): string {
  const t = chuanHoa(s);
  if (/TECHCOMBANK|\bTCB\b/.test(t)) return 'TCB';
  if (/\bSCB\b|SAI GON THUONG TIN|SAIGON COMMERCIAL/.test(t)) return 'SCB';
  return '';
}

export function tachTuChuOCR(raw: string): DuLieuAnhCK {
  const dong = (raw || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const khong = dong.map(d => boDau(d).toLowerCase());
  const kq: DuLieuAnhCK = {};

  const sauNhan = (re: RegExp): string | undefined => {
    for (let i = 0; i < dong.length; i++) {
      const m = khong[i].match(re);
      if (!m) continue;
      const vt = (m.index || 0) + m[0].length;
      let gt = dong[i].slice(vt).replace(/^[\s:：\-]+/, '').trim();
      if (!gt && i + 1 < dong.length) gt = dong[i + 1];
      if (gt) return gt;
    }
    return undefined;
  };

  // Số tiền: ưu tiên số có đơn vị VND / đ
  for (const d of dong) {
    const m = d.match(/([+\-]?\s*\d{1,3}(?:[.,\s]\d{3})+|\d{4,})\s*(VND|VNĐ|vnd|đ|₫)/);
    if (m) { kq.soTien = docSoTien(m[1]); break; }
  }
  if (!kq.soTien) {
    const g = sauNhan(/so tien|amount/);
    if (g) kq.soTien = docSoTien(g) || undefined;
  }
  if (!kq.soTien) {
    // Số có dấu phân cách nghìn, bỏ qua dòng số tài khoản / mã giao dịch / ngày giờ
    const so = dong
      .filter((_, i) => !/tai khoan|\bstk\b|ma giao dich|tham chieu|account|so the|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{4}/.test(khong[i]))
      .map(d => d.match(/\d{1,3}(?:[.,]\d{3})+/)?.[0])
      .filter(Boolean)
      .map(x => Number(x!.replace(/[.,]/g, '')))
      .filter(n => n >= 1000 && n < 1e12);
    if (so.length) kq.soTien = Math.max(...so);
  }

  // Ngày giờ
  for (const d of dong) {
    const m = d.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
    if (m) {
      kq.ngay = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      const g = d.match(/(\d{1,2}):(\d{2})/);
      if (g) kq.gio = `${g[1].padStart(2, '0')}:${g[2]}`;
      break;
    }
  }

  // Nội dung: có thể xuống 2 dòng
  for (let i = 0; i < dong.length; i++) {
    const m = khong[i].match(/(noi dung|loi nhan|dien giai|message|description|remark)/);
    if (!m) continue;
    let gt = dong[i].slice((m.index || 0) + m[0].length).replace(/^[\s:：\-]+/, '').trim();
    let j = i + 1;
    if (!gt && j < dong.length) gt = dong[j++];
    // dòng tiếp theo không có nhãn và viết hoa → còn nội dung
    while (j < dong.length && /^[A-Z0-9 .,\-_/]{4,}$/.test(boDau(dong[j])) && !/:/.test(dong[j])) gt += ' ' + dong[j++];
    if (gt) { kq.noiDung = gt; break; }
  }

  kq.nguoiNhan = sauNhan(/ten nguoi nhan|nguoi nhan|ten tai khoan nhan|ten tai khoan|beneficiary|den tai khoan|^toi\b|^den\b/);
  const stk = sauNhan(/so tai khoan|tai khoan nhan|\bstk\b|account/);
  if (stk) { const s = stk.replace(/[^\d]/g, ''); if (s.length >= 6) kq.soTaiKhoanNhan = s; }
  kq.nganHangNhan = sauNhan(/ngan hang nhan|ngan hang thu huong|^ngan hang\b|bank/);
  const mgd = sauNhan(/ma giao dich|so tham chieu|ma tham chieu|transaction id|reference/);
  if (mgd) kq.maGiaoDich = mgd.split(/\s+/)[0];
  kq.nganHangChuyen = nganHangTuChu(raw);
  if (kq.nguoiNhan) kq.nguoiNhan = kq.nguoiNhan.replace(/\s{2,}/g, ' ');
  return kq;
}
