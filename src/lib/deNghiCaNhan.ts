/**
 * ĐỀ NGHỊ TẠM ỨNG · ĐỀ NGHỊ THANH TOÁN · GIẢI CHI (collection personalRequests)
 *
 * Nhân viên lập ở "Công việc của tôi" → kế toán kiểm tra trước (chứng từ, mã chi phí, dự án, số tiền)
 * → CEO duyệt (bước "ceo_duyet_ca_nhan") → kế toán chi / hạch toán (bước "chi_tam_ung_cong_tac")
 * → app tự ghi sổ thu chi. Riêng HOÀN ỨNG: CEO duyệt → kế toán xác nhận đã thu tiền.
 * Giải chi: kế toán kiểm tra xác nhận (chứng từ, mã chi phí, số thực chi) → CEO duyệt
 * → kế toán chi bổ sung (thực chi > đã ứng) hoặc thu lại (thực chi < đã ứng) phần chênh lệch và hạch toán:
 *
 *  - Tạm ứng   : phiếu chi mã CTU (chi tạm ứng), dự án của đề nghị hoặc Văn phòng.
 *  - Thanh toán: mỗi dòng một phiếu chi theo đúng mã CP và dự án (kế toán chỉnh được mã trước khi chi).
 *  - Giải chi  : chuyển khoản tạm ứng sang chi phí thực tế —
 *                một dòng CTU số âm (bằng số đã ứng) + mỗi khoản chi thực tế một dòng theo mã CP / dự án.
 *                Tổng các dòng = thực chi − đã ứng = tiền công ty chi thêm (dương) hoặc nhân viên nộp lại (âm),
 *                nên số dư tài khoản đúng và báo cáo KQKD ghi đúng chi phí theo mã thay vì nằm ở "Chi tạm ứng".
 *  - Hoàn ứng  : nhân viên nộp lại tiền tạm ứng chưa dùng (một phần hoặc toàn bộ). Kế toán xác nhận đã thu →
 *                một dòng CTU số âm (giảm khoản tạm ứng, tiền về tài khoản). Khoản tạm ứng còn lại = đã ứng − đã hoàn;
 *                hoàn hết thì tạm ứng coi như đã tất toán, còn lại thì giải chi phần còn lại.
 */
import { addDoc, collection, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { MA_TRUNG_TAM_THEO_PHAN_BO, timKhoanMuc } from './financeCodes';

export type LoaiDeNghi = 'tam_ung' | 'thanh_toan' | 'giai_chi' | 'hoan_ung';
/** cho_ke_toan: chờ kế toán kiểm tra xác nhận (trước khi CEO duyệt) */
export type TrangThaiDN = 'cho_ke_toan' | 'cho_duyet' | 'da_duyet' | 'hoan_tat' | 'tu_choi' | 'huy';
/** Trạng thái phiếu còn đang xử lý (chưa hoàn tất / từ chối / huỷ) */
export const DANG_XU_LY_DN: TrangThaiDN[] = ['cho_ke_toan', 'cho_duyet', 'da_duyet'];

export interface DongDeNghi {
  noiDung: string; khoanMuc: string; projectCode: string; soTien: number;
  /** Giải chi: dòng là khoản mua vật tư nhỏ lẻ xưởng bằng quỹ thủ kho (id phiếu purchaseRequests) — để đối chiếu */
  refMuaNhoLe?: string;
}
export interface TepDN { id: string; ten: string; type: string }

export interface DeNghiCaNhan {
  id: string;
  soPhieu: string;
  loai: LoaiDeNghi;
  nguoiUid: string; nguoiTen: string; maNV?: string; phongBan?: string;
  projectCode?: string;
  lyDo: string;
  soTien: number;
  dong?: DongDeNghi[];
  hinhThucNhan?: 'TM' | 'CK';
  thuHuong?: { ten: string; soTaiKhoan: string; nganHang: string };
  ngayCan?: string;
  hanGiaiChi?: string;
  /** Giải chi: phiếu tạm ứng được giải chi */
  tamUngId?: string; soTamUng?: string; daUng?: number;
  /** Tạm ứng: đã được giải chi bởi phiếu nào */
  giaiChi?: { id: string; soPhieu: string; ngay: string };
  /** Tạm ứng: các lần hoàn ứng (nộp lại tiền) đã được kế toán xác nhận */
  hoanUng?: Array<{ id: string; soPhieu: string; soTien: number; ngay: string }>;
  tep?: TepDN[];
  trangThai: TrangThaiDN;
  quanLyUid?: string; quanLyTen?: string;
  duyetBoi?: string; duyetLuc?: string; lyDoTuChoi?: string;
  /** Kế toán kiểm tra xác nhận (hoặc trả lại) trước khi CEO duyệt: tạm ứng, thanh toán, giải chi */
  keToanKiem?: { boi: string; luc: string; ghiChu?: string; thucChi?: number; chenh?: number; traLai?: boolean };
  chi?: { soPhieu: string; ngay: string; taiKhoan: string; boi: string };
  taoLuc?: string;
  createdAt?: any;
}

export const TEN_LOAI_DN: Record<LoaiDeNghi, string> = {
  tam_ung: 'Đề nghị tạm ứng', thanh_toan: 'Đề nghị thanh toán', giai_chi: 'Giải chi tạm ứng', hoan_ung: 'Hoàn ứng',
};
export const TIEN_TO_DN: Record<LoaiDeNghi, string> = { tam_ung: 'TU', thanh_toan: 'TT', giai_chi: 'GC', hoan_ung: 'HU' };
export const TEN_NGAN_DN: Record<LoaiDeNghi, string> = { tam_ung: 'Tạm ứng', thanh_toan: 'Thanh toán', giai_chi: 'Giải chi', hoan_ung: 'Hoàn ứng' };

/** Tổng đã hoàn ứng của một khoản tạm ứng */
export const daHoanUng = (d: Pick<DeNghiCaNhan, 'hoanUng'>) => (d.hoanUng || []).reduce((a, x) => a + (Number(x.soTien) || 0), 0);
/** Tạm ứng còn phải giải chi / hoàn = đã ứng − đã hoàn */
export const conLaiTamUng = (d: DeNghiCaNhan) => Math.max(0, (Number(d.soTien) || 0) - daHoanUng(d));

/** Giải chi: chênh lệch = thực chi − đã ứng (> 0 công ty chi thêm cho nhân viên, < 0 nhân viên nộp lại) */
export const chenhGiaiChi = (d: Pick<DeNghiCaNhan, 'soTien' | 'daUng'>) => (Number(d.soTien) || 0) - (Number(d.daUng) || 0);
/** Nhãn phần chênh lệch giải chi */
export const nhanChenhGC = (chenh: number, ten = 'nhân viên') =>
  chenh > 0 ? `Công ty chi thêm ${chenh.toLocaleString('vi-VN')} đ cho ${ten}` : chenh < 0 ? `${ten} nộp lại ${(-chenh).toLocaleString('vi-VN')} đ` : 'Không chênh lệch';

export const nhanTrangThaiDN = (d: DeNghiCaNhan): [string, string] => {
  if (d.trangThai === 'cho_ke_toan') return ['Chờ kế toán kiểm tra', 'bg-violet-100 text-violet-700'];
  if (d.trangThai === 'cho_duyet') return [d.loai === 'giai_chi' ? 'Kế toán đã xác nhận · chờ CEO duyệt' : 'Chờ CEO duyệt', 'bg-amber-100 text-amber-700'];
  if (d.trangThai === 'da_duyet') {
    if (d.loai === 'giai_chi') { const c = chenhGiaiChi(d); return [c > 0 ? 'Chờ kế toán chi chênh lệch' : c < 0 ? 'Chờ kế toán thu chênh lệch' : 'Chờ kế toán hạch toán', 'bg-sky-100 text-sky-700']; }
    return [d.loai === 'hoan_ung' ? 'Chờ kế toán xác nhận thu' : 'Chờ kế toán chi', 'bg-sky-100 text-sky-700'];
  }
  if (d.trangThai === 'hoan_tat') {
    if (d.loai === 'tam_ung') return d.giaiChi ? [conLaiTamUng(d) === 0 && daHoanUng(d) > 0 && d.giaiChi.soPhieu.startsWith('HU') ? 'Đã hoàn ứng' : 'Đã giải chi', 'bg-slate-200 text-slate-700']
      : daHoanUng(d) > 0 ? ['Đã hoàn một phần · chờ giải chi', 'bg-indigo-100 text-indigo-700'] : ['Đã chi · chờ giải chi', 'bg-indigo-100 text-indigo-700'];
    return [d.loai === 'giai_chi' ? 'Đã hạch toán' : d.loai === 'hoan_ung' ? 'Đã thu hoàn ứng' : 'Đã chi', 'bg-emerald-100 text-emerald-700'];
  }
  if (d.trangThai === 'tu_choi') return [d.keToanKiem?.traLai ? 'Kế toán trả lại · lập lại giải chi' : 'Từ chối', 'bg-rose-100 text-rose-700'];
  return ['Đã huỷ', 'bg-slate-200 text-slate-500'];
};

/** Tạm ứng đã chi nhưng chưa giải chi */
export const tamUngChuaGiaiChi = (d: DeNghiCaNhan) => d.loai === 'tam_ung' && d.trangThai === 'hoan_tat' && !d.giaiChi && conLaiTamUng(d) > 0;

const homNay = () => new Date().toISOString().slice(0, 10);
const bayGio = () => new Date().toLocaleString('vi-VN');

/** Nơi hạch toán mặc định của một dòng: dự án của dòng → dự án của phiếu → trung tâm theo mã → Văn phòng */
export function noiHachToanDong(d: DongDeNghi, projectPhieu?: string) {
  if (d.projectCode) return d.projectCode;
  const km = timKhoanMuc(d.khoanMuc);
  const tt = km ? MA_TRUNG_TAM_THEO_PHAN_BO[km.phanBo] : undefined;
  if (tt) return tt;
  return projectPhieu || km?.ttMacDinh || 'VP';
}

/**
 * Kế toán kiểm tra đề nghị (tạm ứng / thanh toán / giải chi):
 * xác nhận (rà chứng từ, mã chi phí, dự án, số tiền) → chuyển CEO duyệt; hoặc trả lại nhân viên lập lại.
 * Phiếu có các khoản chi (thanh toán, giải chi) thì lưu luôn các khoản kế toán đã rà.
 */
export async function keToanKiemDeNghi(d: DeNghiCaNhan, dat: boolean, nguoi: string, dong: DongDeNghi[], ghiChu = '') {
  if (!dat) {
    await updateDoc(doc(db, 'personalRequests', d.id), {
      trangThai: 'tu_choi', lyDoTuChoi: `Kế toán trả lại: ${ghiChu}`, keToanKiem: { boi: nguoi, luc: bayGio(), ghiChu, traLai: true },
    });
    return;
  }
  const coDong = (d.loai === 'thanh_toan' || d.loai === 'giai_chi') && dong.length > 0;
  const thucChi = coDong ? dong.reduce((a, x) => a + (Number(x.soTien) || 0), 0) : Number(d.soTien) || 0;
  await updateDoc(doc(db, 'personalRequests', d.id), {
    trangThai: 'cho_duyet',
    ...(coDong ? { dong, soTien: thucChi } : {}),
    keToanKiem: {
      boi: nguoi, luc: bayGio(), ghiChu, thucChi,
      ...(d.loai === 'giai_chi' ? { chenh: thucChi - (Number(d.daUng) || 0) } : {}),
    },
  });
}

export async function duyetDeNghi(d: DeNghiCaNhan, dongY: boolean, nguoi: string, lyDo = '') {
  await updateDoc(doc(db, 'personalRequests', d.id), {
    trangThai: dongY ? 'da_duyet' : 'tu_choi', duyetBoi: nguoi, duyetLuc: bayGio(), ...(dongY ? {} : { lyDoTuChoi: lyDo }),
  });
}

const ghi = (x: Record<string, any>) => addDoc(collection(db, 'financeTransactions'), { ...x, cachNhap: 'thu_cong', createdAt: serverTimestamp() });

/** Kế toán chi tạm ứng / thanh toán, hoặc hạch toán giải chi. `dong` là các dòng kế toán đã rà lại mã. */
export async function hoanTatDeNghi(d: DeNghiCaNhan, taiKhoan: string, nguoi: string, dong: DongDeNghi[], tenDuAn: (c: string) => string,
  dsTamUng: DeNghiCaNhan[]) {
  const ngay = homNay();
  const chung = { ngay, taiKhoan, doiTac: d.thuHuong?.ten || d.nguoiTen, nguon: d.soPhieu, createdByName: nguoi };
  let soPhieu = '';
  if (d.loai === 'tam_ung') {
    soPhieu = `PC-${d.soPhieu}`;
    const pc = d.projectCode || 'VP';
    await ghi({ ...chung, soPhieu, loai: 'chi', khoanMuc: 'CTU', projectCode: pc, projectName: tenDuAn(pc), soTien: d.soTien,
      dienGiai: `Tạm ứng: ${d.lyDo} · ${d.nguoiTen}` });
  } else if (d.loai === 'thanh_toan') {
    soPhieu = `PC-${d.soPhieu}`;
    for (let i = 0; i < dong.length; i++) {
      const x = dong[i];
      const pc = noiHachToanDong(x, d.projectCode);
      await ghi({ ...chung, soPhieu, loai: 'chi', khoanMuc: x.khoanMuc, projectCode: pc, projectName: tenDuAn(pc), soTien: x.soTien,
        dienGiai: `${x.noiDung || d.lyDo} · ĐN ${d.nguoiTen}`, ...(dong.length > 1 ? { phieuGoc: soPhieu, dongSo: i + 1, soDong: dong.length } : {}) });
    }
  } else if (d.loai === 'giai_chi') {
    // Giải chi: đảo khoản tạm ứng (CTU âm) rồi ghi chi phí thực tế theo mã
    soPhieu = `GC-${d.soPhieu}`;
    const tu = dsTamUng.find(t => t.id === d.tamUngId);
    const daUng = d.daUng ?? (tu ? conLaiTamUng(tu) : 0);
    const pcTU = tu?.projectCode || 'VP';
    const tongDong = dong.length + 1;
    await ghi({ ...chung, soPhieu, loai: 'chi', khoanMuc: 'CTU', projectCode: pcTU, projectName: tenDuAn(pcTU), soTien: -daUng,
      dienGiai: `Giải chi tạm ứng ${d.soTamUng} — chuyển sang chi phí thực tế`, phieuGoc: soPhieu, dongSo: 1, soDong: tongDong });
    for (let i = 0; i < dong.length; i++) {
      const x = dong[i];
      const pc = noiHachToanDong(x, d.projectCode || tu?.projectCode);
      await ghi({ ...chung, soPhieu, loai: 'chi', khoanMuc: x.khoanMuc, projectCode: pc, projectName: tenDuAn(pc), soTien: x.soTien,
        dienGiai: `${x.noiDung} · giải chi ${d.soTamUng}`, phieuGoc: soPhieu, dongSo: i + 2, soDong: tongDong });
    }
    if (tu) await updateDoc(doc(db, 'personalRequests', tu.id), { giaiChi: { id: d.id, soPhieu: d.soPhieu, ngay } });
  }
  if (d.loai === 'hoan_ung') {
    // Hoàn ứng: nhân viên nộp lại tiền → giảm khoản tạm ứng (CTU âm), tiền về tài khoản kế toán chọn
    soPhieu = `HU-${d.soPhieu}`;
    const tu = dsTamUng.find(t => t.id === d.tamUngId);
    const pcTU = tu?.projectCode || d.projectCode || 'VP';
    await ghi({ ...chung, doiTac: d.nguoiTen, soPhieu, loai: 'chi', khoanMuc: 'CTU', projectCode: pcTU, projectName: tenDuAn(pcTU), soTien: -d.soTien,
      dienGiai: `Hoàn ứng ${d.soTamUng}: ${d.nguoiTen} nộp lại ${d.hinhThucNhan === 'TM' ? 'tiền mặt' : 'chuyển khoản'}` });
    if (tu) {
      const hoanUng = [...(tu.hoanUng || []), { id: d.id, soPhieu: d.soPhieu, soTien: d.soTien, ngay }];
      const conLai = (Number(tu.soTien) || 0) - hoanUng.reduce((a, x) => a + x.soTien, 0);
      await updateDoc(doc(db, 'personalRequests', tu.id), { hoanUng, ...(conLai <= 0 ? { giaiChi: { id: d.id, soPhieu: d.soPhieu, ngay } } : {}) });
    }
  }
  await updateDoc(doc(db, 'personalRequests', d.id), {
    trangThai: 'hoan_tat', chi: { soPhieu, ngay, taiKhoan, boi: nguoi },
    ...(d.loai === 'thanh_toan' || d.loai === 'giai_chi' ? { dong } : {}),
  });
  return soPhieu;
}

export function useDeNghiCaNhan() {
  const [ds, setDs] = useState<DeNghiCaNhan[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => onSnapshot(collection(db, 'personalRequests'), s => {
    setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) } as DeNghiCaNhan))
      .sort((a, b) => (b.soPhieu || '').localeCompare(a.soPhieu || '')));
    setLoading(false);
  }, err => { console.error('Lỗi tải đề nghị cá nhân:', err); setLoading(false); }), []);
  return { ds, loading };
}
