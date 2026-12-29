/**
 * TUẦN DÒNG TIỀN — như file 2027: mỗi tháng 4 tuần W1 (1–7), W2 (8–14), W3 (15–21), W4 (22–cuối tháng).
 * Khoá tuần: "2027-01-W1".
 */
export interface Tuan { khoa: string; nam: number; thang: number; w: 1 | 2 | 3 | 4; tu: string; den: string; nhan: string; nhanThang: string }

const p2 = (n: number) => String(n).padStart(2, '0');
const cuoiThang = (nam: number, thang: number) => new Date(nam, thang, 0).getDate();
const THANG_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function tuanCuaNgay(ngay: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(ngay || '')) return '';
  const [y, m, d] = ngay.slice(0, 10).split('-').map(Number);
  const w = Math.min(4, Math.floor((d - 1) / 7) + 1);
  return `${y}-${p2(m)}-W${w}`;
}

export function taoTuan(nam: number, thang: number, w: 1 | 2 | 3 | 4): Tuan {
  const dTu = (w - 1) * 7 + 1;
  const dDen = w === 4 ? cuoiThang(nam, thang) : w * 7;
  return {
    khoa: `${nam}-${p2(thang)}-W${w}`, nam, thang, w,
    tu: `${nam}-${p2(thang)}-${p2(dTu)}`, den: `${nam}-${p2(thang)}-${p2(dDen)}`,
    nhan: `W${w}`, nhanThang: `${THANG_EN[thang - 1]} ${String(nam).slice(2)}`,
  };
}

/** 48 tuần của năm tài chính (bắt đầu tháng 1) */
export function dsTuanNam(nam: number): Tuan[] {
  const kq: Tuan[] = [];
  for (let t = 1; t <= 12; t++) for (const w of [1, 2, 3, 4] as const) kq.push(taoTuan(nam, t, w));
  return kq;
}

export const homNayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const tuanHienTai = () => tuanCuaNgay(homNayISO());
export const nhanTuanDai = (khoa: string) => {
  const m = /^(\d{4})-(\d{2})-W(\d)$/.exec(khoa);
  if (!m) return khoa;
  const t = taoTuan(Number(m[1]), Number(m[2]), Number(m[3]) as 1);
  return `W${t.w} ${t.nhanThang} (${Number(t.tu.slice(8))}–${Number(t.den.slice(8))}/${t.thang})`;
};
export const thangCuaNgay = (ngay: string) => (ngay || '').slice(0, 7);
