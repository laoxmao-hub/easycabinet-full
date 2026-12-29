/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * CÔNG THỨC BOQ — giữ công thức Excel của ô Khối lượng / Đơn giá (diễn giải khối lượng).
 *
 *  - Lưu trên dòng BOQ: ctKL, ctDG (không có dấu "="), cú pháp Excel: số dùng ".", tham số cách nhau ",".
 *  - Tham chiếu tới dòng khác lưu theo mã WBS, không theo ô: {01.02.KL} · {01.02.DG} · {01.02.TT}
 *    → sắp xếp / thêm dòng không làm lệch công thức; dòng được tham chiếu đổi số thì dòng phụ thuộc tự tính lại.
 *  - Nhập Excel: ô có công thức được dịch ô tham chiếu (G12 → {mã WBS dòng 12}.KL); ô ngoài bảng (cột phụ, sheet khác)
 *    thay bằng giá trị. Hàm không hỗ trợ → lấy giá trị đã tính trong file.
 *  - Xuất Excel: dịch ngược {mã}.KL → ô G của dòng đó; Thành tiền = KL × ĐG, mục cha = SUM mục con.
 */
import { maChaCua } from './projectCodes';

export type TruongCT = 'KL' | 'DG' | 'TT';
export interface DongCT {
  id?: string;
  code: string;
  quantity?: number;
  unitPrice?: number;
  hangBu?: boolean;
  ctKL?: string;
  ctDG?: string;
}

const lamTron = (x: number) => Math.round(x * 1e6) / 1e6;
const RE_THAM_CHIEU = /\{([^{}]+)\.(KL|DG|TT)\}/g;

/* ------------------------------------------------------------------ */
/*  Bộ tính biểu thức (con của cú pháp Excel)                         */
/* ------------------------------------------------------------------ */
type Tok = { k: 'so'; v: number } | { k: 'ref'; ma: string; t: TruongCT } | { k: 'ten'; v: string } | { k: 'op'; v: string };

function tachTu(s: string): Tok[] {
  const ds: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const so = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
    if (so) { ds.push({ k: 'so', v: Number(so[0]) }); i += so[0].length; continue; }
    if (c === '{') {
      const j = s.indexOf('}', i);
      const m = j > 0 ? /^\{([^{}]+)\.(KL|DG|TT)\}$/.exec(s.slice(i, j + 1)) : null;
      if (!m) throw new Error('Tham chiếu sai');
      ds.push({ k: 'ref', ma: m[1], t: m[2] as TruongCT }); i = j + 1; continue;
    }
    const ten = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(s.slice(i));
    if (ten) { ds.push({ k: 'ten', v: ten[0].toUpperCase() }); i += ten[0].length; continue; }
    if ('+-*/^(),%'.includes(c)) { ds.push({ k: 'op', v: c }); i++; continue; }
    throw new Error(`Ký tự không hợp lệ: ${c}`);
  }
  return ds;
}

const HAM: Record<string, (a: number[]) => number> = {
  SUM: a => a.reduce((x, y) => x + y, 0),
  PRODUCT: a => a.reduce((x, y) => x * y, 1),
  MIN: a => (a.length ? Math.min(...a) : 0),
  MAX: a => (a.length ? Math.max(...a) : 0),
  AVERAGE: a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0),
  ROUND: ([x, n = 0]) => { const p = 10 ** n; return Math.round(x * p) / p; },
  ROUNDUP: ([x, n = 0]) => { const p = 10 ** n; return Math.sign(x) * Math.ceil(Math.abs(x) * p - 1e-9) / p; },
  ROUNDDOWN: ([x, n = 0]) => { const p = 10 ** n; return Math.sign(x) * Math.floor(Math.abs(x) * p + 1e-9) / p; },
  CEILING: ([x, s = 1]) => (s ? Math.ceil(x / s - 1e-9) * s : 0),
  FLOOR: ([x, s = 1]) => (s ? Math.floor(x / s + 1e-9) * s : 0),
  INT: ([x]) => Math.floor(x),
  ABS: ([x]) => Math.abs(x),
  SQRT: ([x]) => Math.sqrt(x),
  POWER: ([x, y]) => x ** y,
  PI: () => Math.PI,
};

/** Tính một công thức (đã chuẩn hoá); lay trả giá trị tham chiếu {mã.trường} */
export function tinhBieuThuc(ct: string, lay: (ma: string, t: TruongCT) => number): number {
  const tk = tachTu(ct);
  let p = 0;
  const xem = () => tk[p];
  const laOp = (v: string) => { const t = tk[p]; return !!t && t.k === 'op' && t.v === v; };
  const can = (v: string) => { if (!laOp(v)) throw new Error(`Thiếu "${v}"`); p++; };

  const bieuThuc = (): number => {
    let x = hang();
    while (laOp('+') || laOp('-')) { const o = (tk[p++] as any).v; const y = hang(); x = o === '+' ? x + y : x - y; }
    return x;
  };
  const hang = (): number => {
    let x = luyThua();
    while (laOp('*') || laOp('/')) {
      const o = (tk[p++] as any).v; const y = luyThua();
      if (o === '/' && y === 0) throw new Error('Chia cho 0');
      x = o === '*' ? x * y : x / y;
    }
    return x;
  };
  const luyThua = (): number => {
    let x = mot();
    while (laOp('^')) { p++; x = x ** mot(); }
    return x;
  };
  const mot = (): number => {
    if (laOp('-')) { p++; return -mot(); }
    if (laOp('+')) { p++; return mot(); }
    let x = coSo();
    while (laOp('%')) { p++; x /= 100; }
    return x;
  };
  const coSo = (): number => {
    const t = xem();
    if (!t) throw new Error('Công thức chưa hết');
    if (t.k === 'so') { p++; return t.v; }
    if (t.k === 'ref') { p++; return lay(t.ma, t.t); }
    if (t.k === 'ten') {
      p++;
      const f = HAM[t.v];
      if (!f) throw new Error(`Hàm ${t.v} chưa hỗ trợ`);
      can('(');
      const ts: number[] = [];
      if (!laOp(')')) { ts.push(bieuThuc()); while (laOp(',')) { p++; ts.push(bieuThuc()); } }
      can(')');
      return f(ts);
    }
    if (laOp('(')) { p++; const x = bieuThuc(); can(')'); return x; }
    throw new Error('Công thức sai');
  };
  const kq = bieuThuc();
  if (p < tk.length) throw new Error('Công thức sai');
  if (!Number.isFinite(kq)) throw new Error('Kết quả không hợp lệ');
  return kq;
}

/**
 * Chuẩn hoá công thức người dùng gõ: bỏ "=", "2,4" → 2.4 (dấu thập phân kiểu Việt), ";" là dấu cách tham số,
 * "2 x 3" → 2*3. Trả về công thức theo cú pháp Excel.
 */
export function chuanHoaNhap(s: string): string {
  let t = String(s || '').trim().replace(/^=+/, '').trim();
  if (t.includes(';')) t = t.replace(/,/g, '.').replace(/;/g, ',');
  else if (!t.includes('(')) t = t.replace(/,/g, '.');
  t = t.replace(/(?<=[\d)\s])[xX×](?=[\s\d(])/g, '*').replace(/÷/g, '/');
  return t.replace(/\s+/g, '');
}

/** Đọc ô số người dùng gõ: "1.250.000", "2,5", "2.5" */
export function docSo(s: string): number {
  const t = String(s || '').trim().replace(/\s/g, '');
  if (!t) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^-?\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));
  return Number(t.replace(/,/g, ''));
}

/* ------------------------------------------------------------------ */
/*  Tính cả bảng BOQ theo công thức                                    */
/* ------------------------------------------------------------------ */
export interface KetQuaCT { quantity: number; unitPrice: number; loiKL?: string; loiDG?: string }

/** Bộ tính dùng chung: giá trị từng ô theo mã WBS, có chống vòng lặp tham chiếu */
export function boTinhBOQ(ds: DongCT[]) {
  const theoMa = new Map(ds.map(d => [d.code, d]));
  const con = new Map<string, DongCT[]>();
  ds.forEach(d => { const c = maChaCua(d.code); if (c) con.set(c, [...(con.get(c) || []), d]); });
  const nho = new Map<string, number>();
  const dangTinh = new Set<string>();

  const lay = (ma: string, t: TruongCT): number => {
    const k = `${ma}.${t}`;
    if (nho.has(k)) return nho.get(k)!;
    const d = theoMa.get(ma);
    if (!d) throw new Error(`Không có mục WBS ${ma}`);
    if (dangTinh.has(k)) throw new Error(`Tham chiếu vòng tại ${ma}`);
    dangTinh.add(k);
    try {
      let v: number;
      const dsCon = con.get(ma) || [];
      if (t === 'TT') v = dsCon.length ? dsCon.reduce((a, x) => a + lay(x.code, 'TT'), 0) : (d.hangBu ? 0 : lay(ma, 'KL') * lay(ma, 'DG'));
      else if (t === 'KL') v = d.ctKL ? tinhBieuThuc(d.ctKL, lay) : Number(d.quantity) || 0;
      else v = d.hangBu ? 0 : d.ctDG ? tinhBieuThuc(d.ctDG, lay) : Number(d.unitPrice) || 0;
      v = lamTron(v);
      nho.set(k, v);
      return v;
    } finally { dangTinh.delete(k); }
  };

  return {
    lay,
    /** Tính một công thức mới trên nền bảng hiện tại */
    tinh: (ct: string) => lamTron(tinhBieuThuc(ct, lay)),
    /** Giá trị khối lượng / đơn giá của từng dòng; dòng lỗi giữ số đang lưu */
    ketQua(): Map<string, KetQuaCT> {
      const m = new Map<string, KetQuaCT>();
      ds.forEach(d => {
        const r: KetQuaCT = { quantity: Number(d.quantity) || 0, unitPrice: Number(d.unitPrice) || 0 };
        try { r.quantity = lay(d.code, 'KL'); } catch (e: any) { r.loiKL = e?.message || 'Lỗi'; }
        try { r.unitPrice = lay(d.code, 'DG'); } catch (e: any) { r.loiDG = e?.message || 'Lỗi'; }
        m.set(d.id || d.code, r);
      });
      return m;
    },
  };
}

/** Các dòng có số lưu khác với kết quả công thức (cần ghi lại) */
export function dongCanCapNhat(ds: DongCT[]): Array<{ d: DongCT; quantity: number; unitPrice: number }> {
  const kq = boTinhBOQ(ds).ketQua();
  const ra: Array<{ d: DongCT; quantity: number; unitPrice: number }> = [];
  ds.forEach(d => {
    const r = kq.get(d.id || d.code)!;
    const kl = r.loiKL ? Number(d.quantity) || 0 : r.quantity;
    const dg = r.loiDG ? Number(d.unitPrice) || 0 : r.unitPrice;
    if (kl !== (Number(d.quantity) || 0) || dg !== (Number(d.unitPrice) || 0)) ra.push({ d, quantity: kl, unitPrice: dg });
  });
  return ra;
}

/** Hiện công thức cho người xem: "=2.4*0.6*12" */
export const hienCT = (ct?: string) => (ct ? `=${ct}` : '');

/* ------------------------------------------------------------------ */
/*  Dịch công thức Excel ↔ công thức BOQ                               */
/* ------------------------------------------------------------------ */
const cotSo = (chu: string) => chu.split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
const cotChu = (n: number) => { let s = ''; n++; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const RE_O = /^(?:('(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?/;

export interface NguCanhExcel {
  /** Mã WBS + trường của ô (hàng, cột 0-based) trong bảng BOQ, không thuộc bảng thì null */
  oBOQ: (hang: number, cot: number) => { ma: string; t: TruongCT } | null;
  /** Giá trị của một ô (sheet null = sheet đang nhập) */
  giaTri: (sheet: string | null, hang: number, cot: number) => number;
}

/** Công thức Excel (không có "=") → công thức BOQ; null nếu không dịch được */
export function tuExcel(f: string, nc: NguCanhExcel): string | null {
  let ra = '';
  let i = 0;
  const so = (x: number) => (x < 0 ? `(${x})` : String(x));
  while (i < f.length) {
    const c = f[i];
    if (c === '"') return null; // chuỗi ký tự: không dùng cho khối lượng / đơn giá
    const truoc = i > 0 ? f[i - 1] : '';
    const m = /[A-Za-z0-9_.$]/.test(truoc) ? null : RE_O.exec(f.slice(i));
    const sau = m ? f[i + m[0].length] || '' : '';
    if (m && !/[A-Za-z0-9_(!]/.test(sau)) {
      const sheet = m[1] ? m[1].replace(/^'|'$/g, '').replace(/''/g, "'") : null;
      const c1 = cotSo(m[2]), h1 = Number(m[3]) - 1;
      const c2 = m[4] ? cotSo(m[4]) : c1, h2 = m[5] ? Number(m[5]) - 1 : h1;
      if ((Math.abs(c2 - c1) + 1) * (Math.abs(h2 - h1) + 1) > 5000) return null;
      const phan: string[] = [];
      for (let h = Math.min(h1, h2); h <= Math.max(h1, h2); h++) {
        for (let k = Math.min(c1, c2); k <= Math.max(c1, c2); k++) {
          const o = sheet ? null : nc.oBOQ(h, k);
          phan.push(o ? `{${o.ma}.${o.t}}` : so(nc.giaTri(sheet, h, k)));
        }
      }
      ra += phan.join(',');
      i += m[0].length;
      continue;
    }
    const ten = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(f.slice(i));
    if (ten) { ra += ten[0]; i += ten[0].length; continue; }
    ra += c === ';' ? ',' : c;
    i++;
  }
  return ra.replace(/\s+/g, '');
}

/** Công thức BOQ → công thức Excel theo vị trí dòng khi xuất; null nếu có mã không nằm trong file */
export function raExcel(ct: string, hangCua: (ma: string) => number | null, cot: Record<TruongCT, number>): string | null {
  let thieu = false;
  const f = ct.replace(RE_THAM_CHIEU, (_, ma: string, t: TruongCT) => {
    const h = hangCua(ma);
    if (h == null) { thieu = true; return '0'; }
    return `${cotChu(cot[t])}${h}`;
  });
  return thieu ? null : f;
}

export { cotChu };
