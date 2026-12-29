/**
 * NĂM TÀI CHÍNH — configs/namTaiChinh: { ds: { "<năm>": NamTaiChinh } }
 *
 * Mỗi năm có kỳ 01/01–31/12 và số dư tiền đầu kỳ theo từng tài khoản (kế toán nhập tay).
 * "Tạo năm tiếp nối" thêm năm sau năm lớn nhất, chép thông số thuế (thuế suất, tỷ lệ Quỹ KH&CN) sang
 * configs/thueTNDN_<năm>. Thuế GTGT còn được khấu trừ đầu năm vẫn lưu ở thueTNDN_<năm>.gtgtDauKy.
 * Số dư cuối năm trước chỉ là GỢI Ý (đầu năm trước + phát sinh thuần) — không tự ghi đè số nhập tay.
 */
import { so } from './kqkd';

export interface NamTaiChinh {
  nam: number;
  tuNgay: string;
  denNgay: string;
  /** Số dư tiền đầu kỳ theo mã tài khoản (TAI_KHOAN_TIEN) */
  soDuDau: Record<string, number>;
  /** Năm liền trước khi tạo bằng "tiếp nối" */
  tiepNoi?: number | null;
  taoBoi?: string; taoLuc?: string;
  capNhatBoi?: string; capNhatLuc?: string;
}

export const DOC_NAM_TC = 'namTaiChinh';
export const kyNam = (nam: number) => ({ tuNgay: `${nam}-01-01`, denNgay: `${nam}-12-31` });
export const namMoi = (nam: number, tiepNoi: number | null, nguoi: string): NamTaiChinh =>
  ({ nam, ...kyNam(nam), soDuDau: {}, tiepNoi, taoBoi: nguoi, taoLuc: new Date().toLocaleString('vi-VN') });

export const tongSoDu = (m?: Record<string, number>) => Object.values(m || {}).reduce((a, b) => a + so(b), 0);

interface GDTien { ngay?: string; loai: 'thu' | 'chi'; soTien?: number; taiKhoan?: string }

/** Phát sinh thuần theo tài khoản trong [tu, den] (ngày dạng yyyy-mm-dd; bỏ bút toán BT) */
export function thuanTheoTK(ds: GDTien[], tu: string, den: string): Record<string, number> {
  const m: Record<string, number> = {};
  ds.forEach(g => {
    const n = g.ngay || '';
    if (!n || n < tu || n > den || g.taiKhoan === 'BT') return;
    const k = g.taiKhoan || '?';
    m[k] = (m[k] || 0) + (g.loai === 'thu' ? 1 : -1) * so(g.soTien);
  });
  return m;
}

/** Số dư cuối năm theo tài khoản = số dư đầu năm (nhập tay, chưa có thì 0) + phát sinh thuần trong năm */
export function soDuCuoiNam(ds: GDTien[], cauHinh: Record<string, NamTaiChinh>, nam: number): Record<string, number> {
  const dau = cauHinh[String(nam)]?.soDuDau || {};
  const { tuNgay, denNgay } = kyNam(nam);
  const thuan = thuanTheoTK(ds, tuNgay, denNgay);
  const m: Record<string, number> = {};
  new Set([...Object.keys(dau), ...Object.keys(thuan)]).forEach(k => { m[k] = so(dau[k]) + so(thuan[k]); });
  return m;
}
