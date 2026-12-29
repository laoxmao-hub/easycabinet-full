/**
 * CÂY KHOẢN MỤC QUẢN TRỊ — theo sheet "Danh mục" của file DRACO Finance Management 2027.
 *
 * Phiếu thu chi vẫn ghi theo mã DT/CP hiện có (lib/financeCodes) để báo cáo thuế KQKD 01–60 không đổi.
 * Mỗi mã được gắn vào đúng một dòng của cây này; mỗi mã là một dòng con riêng, nên mỗi chi phí
 * có mã của nó. Mã chi chưa có dòng tương ứng trong file nằm thành dòng con riêng dưới "2.8 Chi phí khác".
 * Bút toán không dùng tiền (khấu hao, trích quỹ, dự phòng) và chuyển nội bộ không vào cây dòng tiền.
 */
import { KHOAN_MUC, maChuan, timKhoanMuc } from '../lib/financeCodes';

export interface NutQT {
  /** Mã dòng theo file: T1, I.1, 1.2, 2.1.3, III… */
  id: string;
  ten: string;
  loai: 'thu' | 'chi';
  cap: number;
  /** Nhóm có dòng con (tổng = cộng con) */
  con?: NutQT[];
  /** Dòng lá: các mã DT/CP gắn vào */
  ma?: string[];
}

const L = (id: string, ten: string, ma: string[]): NutQT => ({ id, ten, loai: 'chi', cap: 0, ma });
const G = (id: string, ten: string, con: NutQT[]): NutQT => ({ id, ten, loai: 'chi', cap: 0, con });

/* ── Thu ── */
const THU: NutQT[] = [
  { id: 'T1', ten: 'Thu dự án', loai: 'thu', cap: 0, ma: ['DTTN', 'DTKL', 'DTXK', 'DTGC'] },
  { id: 'T2', ten: 'Thu khác', loai: 'thu', cap: 0, ma: ['DTK', 'TNK1', 'TNK2', 'DTTC', 'HU', 'DTKQ', 'GV00', 'GV01', 'GV02'] },
  { id: 'T3', ten: 'Vay tài chính', loai: 'thu', cap: 0, ma: ['VAY'] },
];

/* ── Chi (I → IV như file) ── */
const CHI_GOC: NutQT[] = [
  G('I', 'Tài sản cố định', [
    L('I.1', 'Chi phí nhà xưởng (TSCĐ)', ['TSCĐNX']),
    L('I.2', 'Chi phí văn phòng (TSCĐ)', ['TSCĐVP']),
  ]),
  G('II', 'Chi phí vận hành', [
    G('1', 'Nhà xưởng', [
      L('1.1', 'Vật tư nhà xưởng', ['CPVH1']),
      L('1.2', 'Chi phí nhà xưởng', ['CPVH2', 'SX01', 'SX02', 'SX03', 'SX04', 'SX07', 'QL27']),
      L('1.3', 'Chi phí vận chuyển, Grab, thuê xe', ['CPVH3']),
      L('1.4', 'Điện', ['CPVH4']),
      L('1.5', 'Nước', ['CPVH5']),
      L('1.6', 'Internet', ['CPVH9']),
      L('1.7', 'Thuê xưởng', ['CPVH6']),
      L('1.8', 'Lương công nhân', ['CPVH7']),
      L('1.9', 'Lương công nhân thuê ngoài', ['CPVH8']),
    ]),
    G('2', 'Văn phòng', [
      G('2.1', 'Cơ sở vật chất', [
        L('2.1.1', 'Phí chuyển phát nhanh, Grab, thuê xe', ['CSVC1']),
        L('2.1.2', 'Thuê văn phòng', ['CSVC2']),
        L('2.1.3', 'Điện', ['CSVC3']),
        L('2.1.4', 'Phí quản lý, xe, nước', ['CSVC4']),
        L('2.1.5', 'Internet', ['CSVC5']),
        L('2.1.6', 'Chi phí văn phòng', ['CSVC6', 'QL05', 'QL22']),
        L('2.1.7', 'Máy thuê', ['CSVC7']),
        L('2.1.8', 'Vệ sinh VP', ['CSVC8']),
        L('2.1.9', 'Nhân sự', ['CSVC9', 'QL02', 'QL03', 'QL04', 'QL07', 'QL12', 'QL25']),
        L('2.1.10', 'Phí công trình', ['PCT']),
        L('2.1.11', 'Phương tiện vận chuyển VP (xe hơi)', ['PTVCVP', 'QL21']),
      ]),
      G('2.2', 'Chi phí lương', [
        L('2.2.1', 'Nhân viên', ['CPL1', 'BHG4']),
        L('2.2.2', 'Cộng tác viên', ['CPL2']),
        L('2.2.3', 'Hoa hồng nhân viên / cộng tác viên', ['CPL3']),
      ]),
      L('2.3', 'Thuế TNCN của nhân viên', ['TNCN']),
      L('2.4', 'BHXH', ['BHXH']),
      L('2.5', 'Phương tiện vận chuyển (hàng xuất khẩu)', ['PTVC', 'BHG3']),
      G('2.6', 'Chi phí bán hàng', [
        L('2.6.1', 'Chi phí marketing', ['CPBH1', 'BHG1', 'BHG7']),
        L('2.6.2', 'Chi phí tiếp khách', ['CPBH2']),
        L('2.6.3', 'Chi phí hoa hồng khách, quà tặng khách hàng', ['CPBH3', 'BHG5']),
        L('2.6.4', 'Công tác phí', ['CPBH4']),
      ]),
      G('2.7', 'Chi phí tài chính', [
        L('2.7.1', 'Ký quỹ BLTU', ['BLTU']),
        L('2.7.2', 'Phí ký quỹ BLTU', ['PBLTU']),
        L('2.7.3', 'Chi phí lãi vay, phí TK', ['CPLV', 'QL19']),
        L('2.7.4', 'Giải ngân hóa đơn', ['GNHĐ']),
      ]),
      // 2.8: CPK + mọi mã chi chưa có dòng trong file (điền tự động bên dưới)
      G('2.8', 'Chi phí khác', [L('2.8.1', 'Chi phí quản lý khác', ['CPK'])]),
      L('2.9', 'Chi tạm ứng', ['CTU']),
    ]),
  ]),
  L('III', 'Chi phí nguyên vật liệu, đầu vào trực tiếp', ['CPNVLNC']),
  L('IV', 'Trả nợ tài chính (gốc)', ['TRAVAY']),
];

/** Mã không phải tiền thật hoặc chỉ chuyển giữa tài khoản: không vào cây dòng tiền */
export const laMaNgoaiDongTien = (code: string) => {
  const k = timKhoanMuc(code);
  return !k || !!k.butToan || k.khoi === 'noi_bo';
};

function dungCay(): NutQT[] {
  const daGan = new Set<string>();
  const duyet = (ds: NutQT[]) => ds.forEach(n => { (n.ma || []).forEach(m => daGan.add(m)); n.con && duyet(n.con); });
  duyet(THU); duyet(CHI_GOC);
  // Mã chi còn lại → mỗi mã một dòng 2.8.x
  const khac = CHI_GOC[1].con![1].con!.find(n => n.id === '2.8')!;
  let i = khac.con!.length;
  KHOAN_MUC.filter(k => k.loai === 'chi' && !daGan.has(k.code) && !laMaNgoaiDongTien(k.code)).forEach(k => {
    i += 1;
    khac.con!.push(L(`2.8.${i}`, k.name, [k.code]));
  });
  // Mã thu còn lại → Thu khác
  KHOAN_MUC.filter(k => k.loai === 'thu' && !daGan.has(k.code) && !laMaNgoaiDongTien(k.code)).forEach(k => THU[1].ma!.push(k.code));
  const datCap = (ds: NutQT[], cap: number, loai: 'thu' | 'chi') => ds.forEach(n => { n.cap = cap; n.loai = loai; n.con && datCap(n.con, cap + 1, loai); });
  datCap(THU, 0, 'thu'); datCap(CHI_GOC, 0, 'chi');
  return [...THU, ...CHI_GOC];
}

export const CAY_QT: NutQT[] = dungCay();
export const CAY_THU = CAY_QT.filter(n => n.loai === 'thu');
export const CAY_CHI = CAY_QT.filter(n => n.loai === 'chi');

/** Duỗi cây theo thứ tự hiển thị */
export function duoiCay(ds: NutQT[] = CAY_QT): NutQT[] {
  const kq: NutQT[] = [];
  const di = (x: NutQT[]) => x.forEach(n => { kq.push(n); n.con && di(n.con); });
  di(ds);
  return kq;
}
export const DS_NUT = duoiCay();
export const DS_LA = DS_NUT.filter(n => n.ma);
export const timNut = (id: string) => DS_NUT.find(n => n.id === id);

const MA_SANG_DONG = new Map<string, string>();
DS_LA.forEach(n => n.ma!.forEach(m => MA_SANG_DONG.set(m, n.id)));

/** Dòng lá của một mã DT/CP ('' nếu mã không vào dòng tiền) */
export const dongCuaMa = (code: string) => MA_SANG_DONG.get(maChuan(code)) || '';
/** Nhãn "1.2 Chi phí nhà xưởng" của mã */
export const nhanDongCuaMa = (code: string) => { const n = timNut(dongCuaMa(code)); return n ? (/^T\d/.test(n.id) ? n.ten : `${n.id} ${n.ten}`) : ''; };

/** Cộng giá trị lá lên nhóm: nhận map lá → số, trả map mọi nút → số */
export function congLenCay(la: Map<string, number>): Map<string, number> {
  const kq = new Map<string, number>();
  const tinh = (n: NutQT): number => {
    const v = n.con ? n.con.reduce((a, c) => a + tinh(c), 0) : (la.get(n.id) || 0);
    kq.set(n.id, v);
    return v;
  };
  CAY_QT.forEach(tinh);
  return kq;
}

/** Dòng mặc định cho hợp đồng NCC khi chưa chọn (mua vật tư / gia công → III) */
export const DONG_MAC_DINH_HD_NCC = 'III';
