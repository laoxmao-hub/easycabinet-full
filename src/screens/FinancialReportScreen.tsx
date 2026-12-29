/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * BÁO CÁO TÀI CHÍNH — theo mẫu "Báo cáo kết quả kinh doanh":
 *   Thông số · I. Kết quả kinh doanh theo quý · III. Thuế TNDN · IV. Chỉ số quản lý
 * và bảng KHAI THUẾ HÀNG QUÝ (TNDN tạm tính + GTGT khấu trừ). Mọi số cộng từ sổ thu chi qua lib/kqkd,
 * nên bảng khai thuế luôn khớp mục III và mã 51 của KQKD. Kèm kết quả từng dự án và lưu chuyển theo tài khoản.
 */

import { collection, doc, getDoc, getDocs, onSnapshot, query, setDoc } from 'firebase/firestore';
import { AlertTriangle, BarChart3, CalendarPlus, CheckCircle2, ChevronDown, ChevronRight, Download, FileSpreadsheet, Landmark, Loader2, Save, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import {
  KHOAN_MUC, MAU_KQKD, TAI_KHOAN_TIEN, TRUNG_TAM, laButToan, laTrungTam, maChuan,
  tenThang, thangCua, tienVN, timKhoanMuc,
} from '../lib/financeCodes';
import {
  DIEU_CHINH, THONG_SO_MAC_DINH, baoCaoNam, chiSoQuanLy, hanNopQuy, ngayCua, phieuMaLa, so, thueSuatGoiY, tienChuaThue,
  type BaoCaoNam, type KetQuaTNDN, type KhoaDieuChinh, type ThongSoThue,
} from '../lib/kqkd';
import { DOC_NAM_TC, kyNam, namMoi, soDuCuoiNam, thuanTheoTK, tongSoDu, type NamTaiChinh } from '../lib/namTaiChinh';

interface GiaoDich {
  id: string;
  soPhieu?: string;
  ngay: string;
  loai: 'thu' | 'chi';
  khoanMuc: string;
  projectCode: string;
  projectName: string;
  soTien: number;
  thueGTGT?: number;
  thueSuatGTGT?: number | null;
  kyThue?: string;
  taiKhoan?: string;
  dienGiai?: string;
  doiTac?: string;
  chungTu?: string;
  noiDungCK?: string;
}

type Tab = 'kqkd' | 'tndn' | 'thue' | 'duan' | 'luuchuyen';
const QUY = [1, 2, 3, 4];
const phanTram = (v: number | null) => (v === null || !isFinite(v) ? '—' : `${(v * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`);
const maCuaDong = (id: string) => KHOAN_MUC.filter(k => k.dong === id).map(k => k.code);

/** Dòng mục III: [mục, chỉ tiêu, hàm lấy giá trị, kiểu] */
type DongIII = [string, string, (t: KetQuaTNDN) => number, ('tien' | 'pt' | 'dam')?];
const DONG_III: DongIII[] = [
  ['A', 'Tổng lợi nhuận kế toán trước thuế (mã 50)', t => t.A, 'dam'],
  ['B1', 'Điều chỉnh tăng: chi phúc lợi vượt trần 1 tháng lương', t => t.B1],
  ['B2', 'Điều chỉnh tăng: chi phí không được trừ khác', t => t.B2, 'dam'],
  ['', '– Phạt vi phạm hành chính, tiền chậm nộp thuế (mã CKH4)', t => t.b2PhatHC],
  ['', '– Chi không có hóa đơn hợp lệ; chi từ 5 triệu trả bằng tiền mặt', t => t.b2.b2_hoaDon],
  ['', '– Chi cho chủ sở hữu (lương, vé máy bay, chi tiêu cá nhân)', t => t.b2.b2_chuSoHuu],
  ['', '– Khấu hao ô tô dưới 9 chỗ phần nguyên giá vượt 1,6 tỷ', t => t.b2.b2_oTo],
  ['', '– Chi phí không được trừ khác', t => t.b2.b2_khac],
  ['B3', 'Điều chỉnh giảm (R&D trừ thêm, thu nhập miễn thuế, lỗ được chuyển)', t => t.B3, 'dam'],
  ['', '– Phần chi R&D được trừ thêm', t => t.b3.b3_rd],
  ['', '– Thu nhập được miễn thuế', t => t.b3.b3_mien],
  ['', '– Lỗ các năm trước được chuyển (tối đa 5 năm)', t => t.b3.b3_lo],
  ['B4', 'Điều chỉnh tăng: trích Quỹ KH&CN đã hạch toán vào chi phí (mã QL28)', t => t.B4],
  ['C', 'Thu nhập chịu thuế (C = A + B1 + B2 + B4 – B3)', t => t.C, 'dam'],
  ['D', 'Trích Quỹ phát triển KH&CN được trừ (≤ tỷ lệ × C)', t => t.D],
  ['E', 'Thu nhập tính thuế (E = C – D)', t => t.E, 'dam'],
  ['F', 'Thuế suất', t => t.F, 'pt'],
  ['G', 'Thuế TNDN phải nộp (G = E × F)', t => t.G, 'dam'],
];

/** namMacDinh: năm tài chính chọn ở thanh trên của Quản lý tài chính (đổi thì báo cáo đổi theo) */
const FinancialReportScreen: React.FC<{ namMacDinh?: number }> = ({ namMacDinh }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();

  const [ds, setDs] = useState<GiaoDich[]>([]);
  const [loading, setLoading] = useState(true);
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string; giaTriHD: number }>>([]);

  const [tab, setTab] = useState<Tab>('kqkd');
  const [nam, setNam] = useState(namMacDinh || new Date().getFullYear());
  useEffect(() => { if (namMacDinh) setNam(namMacDinh); }, [namMacDinh]);
  const [tuNgay, setTuNgay] = useState('');
  const [denNgay, setDenNgay] = useState('');
  const [locDuAn, setLocDuAn] = useState('');
  const [locTK, setLocTK] = useState('');
  /* Năm tài chính: cấu hình + bản nháp số dư đầu kỳ của năm đang chọn */
  const [cauHinhNam, setCauHinhNam] = useState<Record<string, NamTaiChinh>>({});
  const [moNamTC, setMoNamTC] = useState(false);
  const [nhapSoDu, setNhapSoDu] = useState<Record<string, number | null>>({});
  const [nhapGTGT, setNhapGTGT] = useState<number | null>(null);
  const [tsTruoc, setTsTruoc] = useState<ThongSoThue>(THONG_SO_MAC_DINH);
  const [dangLuuNam, setDangLuuNam] = useState(false);
  const [thuGon, setThuGon] = useState<Record<string, boolean>>({});
  const [moDuAn, setMoDuAn] = useState<Record<string, boolean>>({});
  const [ts, setTs] = useState<ThongSoThue>(THONG_SO_MAC_DINH);
  const [nhap, setNhap] = useState<ThongSoThue>(THONG_SO_MAC_DINH);
  const [dangLuu, setDangLuu] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'financeTransactions')),
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải số liệu:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        setDuAn(snap.docs.map(d => d.data() as any).filter(d => d.projectCode)
          .map(d => ({ code: d.projectCode, name: d.projectName || '', giaTriHD: Number(d.giaTriHopDong) || 0 })));
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  // Thông số thuế theo năm: configs/thueTNDN_<năm>
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'configs', `thueTNDN_${nam}`), s => {
      const v = { ...THONG_SO_MAC_DINH, ...((s.exists() ? s.data() : {}) as any) } as ThongSoThue;
      v.dieuChinh = { ...(v.dieuChinh || {}) };
      setTs(v); setNhap(v);
    }, () => { setTs(THONG_SO_MAC_DINH); setNhap(THONG_SO_MAC_DINH); });
    return () => unsub();
  }, [nam]);

  // Năm tài chính (configs/namTaiChinh) và thông số thuế năm trước (gợi ý GTGT chuyển sang)
  useEffect(() => onSnapshot(doc(db, 'configs', DOC_NAM_TC),
    s => setCauHinhNam(((s.exists() ? (s.data() as any).ds : null) || {}) as Record<string, NamTaiChinh>),
    () => setCauHinhNam({})), []);
  useEffect(() => onSnapshot(doc(db, 'configs', `thueTNDN_${nam - 1}`),
    s => setTsTruoc({ ...THONG_SO_MAC_DINH, ...((s.exists() ? s.data() : {}) as any) }),
    () => setTsTruoc(THONG_SO_MAC_DINH)), [nam]);
  const cfgNam = cauHinhNam[String(nam)];
  /** Đã lưu số dư đầu kỳ (năm mới tạo tiếp nối chưa tính là đã nhập) */
  const daNhapSoDu = (c?: NamTaiChinh) => !!c?.capNhatLuc;
  useEffect(() => {
    const m: Record<string, number | null> = {};
    TAI_KHOAN_TIEN.forEach(t => { const v = cfgNam?.soDuDau?.[t.code]; m[t.code] = v === undefined ? null : v; });
    setNhapSoDu(m);
  }, [cfgNam, nam]);
  useEffect(() => { setNhapGTGT(ts.gtgtDauKy ? so(ts.gtgtDauKy) : null); }, [ts]);

  const luuThongSo = async () => {
    setDangLuu(true);
    try {
      await setDoc(doc(db, 'configs', `thueTNDN_${nam}`), {
        ...nhap, capNhatBoi: userProfile?.ten_that || user?.displayName || '', capNhatLuc: new Date().toLocaleString('vi-VN'),
      });
      showSuccess(`Đã lưu thông số thuế năm ${nam}.`);
    } catch (e) {
      console.error(e);
      showError('Không lưu được thông số (cần quyền quản trị).');
    } finally { setDangLuu(false); }
  };
  const doiNhap = nhap !== ts && JSON.stringify(nhap) !== JSON.stringify(ts);

  const tenDuAn = (c: string) => TRUNG_TAM.find(t => t.code === c)?.name || duAn.find(p => p.code === c)?.name || '';

  const dsNam = useMemo(() => {
    const s = new Set<number>([new Date().getFullYear()]);
    ds.forEach(g => { const d = ngayCua(g.ngay); if (d) s.add(d.getFullYear()); });
    Object.keys(cauHinhNam).forEach(n => { if (Number(n)) s.add(Number(n)); });
    return [...s].sort((a, b) => b - a);
  }, [ds, cauHinhNam]);

  /* ------------------------------ năm tài chính · số dư đầu kỳ ------------------------------ */
  const nguoiDung = userProfile?.ten_that || user?.displayName || '';
  const coNamTruoc = !!cauHinhNam[String(nam - 1)] || ds.some(g => (g.ngay || '').startsWith(`${nam - 1}-`));
  const cuoiNamTruoc = useMemo(() => soDuCuoiNam(ds, cauHinhNam, nam - 1), [ds, cauHinhNam, nam]);
  const gtgtNamTruoc = useMemo(() => (coNamTruoc ? baoCaoNam(ds, nam - 1, tsTruoc).gtgt[3]?.chuyenKySau || 0 : 0), [ds, nam, tsTruoc, coNamTruoc]);
  const thuanNam = useMemo(() => { const k = kyNam(nam); return thuanTheoTK(ds, k.tuNgay, k.denNgay); }, [ds, nam]);
  const soDuDauNam = cfgNam?.soDuDau || {};
  const doiSoDu = TAI_KHOAN_TIEN.some(t => so(nhapSoDu[t.code]) !== so(soDuDauNam[t.code]) || (nhapSoDu[t.code] === null) !== (soDuDauNam[t.code] === undefined))
    || so(nhapGTGT) !== so(ts.gtgtDauKy);

  /** Tạo năm sau năm lớn nhất, nối tiếp năm đó; chép thuế suất + tỷ lệ Quỹ KH&CN của năm trước */
  const taoNamTiepNoi = async () => {
    const truoc = Math.max(...dsNam);
    const moi = truoc + 1;
    setDangLuuNam(true);
    try {
      const tsCu = await getDoc(doc(db, 'configs', `thueTNDN_${truoc}`)).then(s => (s.exists() ? (s.data() as any) : {})).catch(() => ({}));
      const daCo = await getDoc(doc(db, 'configs', `thueTNDN_${moi}`)).then(s => s.exists()).catch(() => false);
      await setDoc(doc(db, 'configs', DOC_NAM_TC), { ds: { ...cauHinhNam, [String(moi)]: namMoi(moi, truoc, nguoiDung) } }, { merge: true });
      if (!daCo) await setDoc(doc(db, 'configs', `thueTNDN_${moi}`), {
        ...THONG_SO_MAC_DINH, thueSuat: tsCu.thueSuat ?? null, tyLeKHCN: tsCu.tyLeKHCN ?? THONG_SO_MAC_DINH.tyLeKHCN,
        capNhatBoi: nguoiDung, capNhatLuc: new Date().toLocaleString('vi-VN'),
      });
      setNam(moi); setMoNamTC(true);
      showSuccess(`Đã tạo năm tài chính ${moi} tiếp nối năm ${truoc}. Nhập số dư đầu kỳ rồi bấm Lưu.`);
    } catch (e) {
      console.error(e);
      showError('Không tạo được năm tài chính (cần quyền quản trị / kế toán trưởng).');
    } finally { setDangLuuNam(false); }
  };

  const luuSoDuDau = async () => {
    setDangLuuNam(true);
    try {
      const soDu: Record<string, number> = {};
      TAI_KHOAN_TIEN.forEach(t => { soDu[t.code] = so(nhapSoDu[t.code]); });
      const goc = cfgNam || namMoi(nam, null, nguoiDung);
      await setDoc(doc(db, 'configs', DOC_NAM_TC), { ds: { ...cauHinhNam, [String(nam)]: {
        ...goc, soDuDau: soDu, capNhatBoi: nguoiDung, capNhatLuc: new Date().toLocaleString('vi-VN'),
      } } }, { merge: true });
      if (so(nhapGTGT) !== so(ts.gtgtDauKy)) await setDoc(doc(db, 'configs', `thueTNDN_${nam}`), { gtgtDauKy: so(nhapGTGT) }, { merge: true });
      showSuccess(`Đã lưu số dư đầu kỳ năm ${nam}: tiền ${tienVN(tongSoDu(soDu))} đ.`);
    } catch (e) {
      console.error(e);
      showError('Không lưu được số dư đầu kỳ (cần quyền quản trị / kế toán trưởng).');
    } finally { setDangLuuNam(false); }
  };
  const layTheoNamTruoc = () => {
    const m: Record<string, number | null> = {};
    TAI_KHOAN_TIEN.forEach(t => { m[t.code] = Math.round(so(cuoiNamTruoc[t.code])); });
    setNhapSoDu(m);
    setNhapGTGT(Math.round(gtgtNamTruoc) || null);
  };

  /* ------------------------------ KQKD + thuế (toàn công ty, theo năm) ------------------------------ */
  const bc: BaoCaoNam = useMemo(() => baoCaoNam(ds, nam, nhap), [ds, nam, nhap]);
  const ca = bc.ca;
  const t3 = bc.tndn;
  const maLa = useMemo(() => phieuMaLa(ds.filter(g => ngayCua(g.ngay)?.getFullYear() === nam)), [ds, nam]);
  const chiSo = chiSoQuanLy(ca, t3);
  const tongTamNop = bc.keKhai.reduce((a, b) => a + b, 0);
  const dongBo = Math.abs(bc.thue51.reduce((a, b) => a + b, 0) - t3.G) < 1 && Math.abs(ca.ms['51'] - t3.G) < 1;

  /* ------------------------------ theo dự án / lưu chuyển (lọc theo kỳ) ------------------------------ */
  const gd = useMemo(() => ds.filter(g =>
    (!locDuAn || g.projectCode === locDuAn) &&
    (!locTK || g.taiKhoan === locTK) &&
    (!tuNgay || (g.ngay || '') >= tuNgay) &&
    (!denNgay || (g.ngay || '') <= denNgay)
  ), [ds, locDuAn, locTK, tuNgay, denNgay]);

  const theoDuAn = useMemo(() => {
    const m = new Map<string, { code: string; name: string; dt: number; nvl: number; khac: number; ma: Map<string, number> }>();
    gd.forEach(g => {
      const km = timKhoanMuc(g.khoanMuc);
      if (!km || !km.maSo) return;
      const code = g.projectCode || '(chưa gán)';
      if (!m.has(code)) m.set(code, { code, name: g.projectName || tenDuAn(code), dt: 0, nvl: 0, khac: 0, ma: new Map() });
      const x = m.get(code)!;
      const v = (g.loai === km.loai ? 1 : -1) * tienChuaThue(g);
      if (km.khoi === 'doanh_thu') x.dt += v;
      else if (km.code === 'CPNVLNC') x.nvl += v;
      else if (km.maSo === '02') x.dt -= v;
      else x.khac += v;
      x.ma.set(km.code, (x.ma.get(km.code) || 0) + v);
    });
    const rows = [...m.values()].map(x => {
      const ln = x.dt - x.nvl - x.khac;
      return { ...x, ln, tyLe: x.dt > 0 ? (ln / x.dt) * 100 : 0 };
    });
    return {
      duAn: rows.filter(r => !laTrungTam(r.code) && r.code !== '(chưa gán)').sort((a, b) => b.dt - a.dt),
      chung: rows.filter(r => laTrungTam(r.code) || r.code === '(chưa gán)').sort((a, b) => a.code.localeCompare(b.code)),
    };
  }, [gd, duAn]);
  const tongDuAn = [...theoDuAn.duAn, ...theoDuAn.chung].reduce((a, b) => ({ dt: a.dt + b.dt, nvl: a.nvl + b.nvl, khac: a.khac + b.khac }), { dt: 0, nvl: 0, khac: 0 });

  /** Lưu chuyển: trong năm tài chính đang chọn (và khoảng ngày nếu có) */
  const kyLC = kyNam(nam);
  const tuLC = tuNgay && tuNgay > kyLC.tuNgay ? tuNgay : kyLC.tuNgay;
  const denLC = denNgay && denNgay < kyLC.denNgay ? denNgay : kyLC.denNgay;
  const gdLC = useMemo(() => gd.filter(g => (g.ngay || '') >= tuLC && (g.ngay || '') <= denLC), [gd, tuLC, denLC]);
  /** Số dư đầu kỳ theo TK = số dư đầu năm (nhập tay) + phát sinh từ 01/01 tới trước ngày bắt đầu kỳ */
  const dauKyTK = useMemo(() => {
    const m: Record<string, number> = {};
    if (locDuAn) return m; // lọc theo dự án thì không có số dư tiền
    const truoc = tuLC > kyLC.tuNgay ? thuanTheoTK(ds, kyLC.tuNgay, new Date(new Date(tuLC).getTime() - 864e5).toISOString().slice(0, 10)) : {};
    new Set([...Object.keys(soDuDauNam), ...Object.keys(truoc)]).forEach(k => { if (!locTK || k === locTK) m[k] = so(soDuDauNam[k]) + so(truoc[k]); });
    return m;
  }, [ds, soDuDauNam, tuLC, kyLC.tuNgay, locTK, locDuAn]);
  const soDuDau = tongSoDu(dauKyTK);

  const luuChuyen = useMemo(() => {
    const m = new Map<string, { thang: string; thu: number; chi: number; tk: Record<string, number> }>();
    gdLC.forEach(g => {
      if (laButToan(g)) return; // bút toán không dùng tiền
      const t = thangCua(g.ngay);
      if (!t) return;
      if (!m.has(t)) m.set(t, { thang: t, thu: 0, chi: 0, tk: {} });
      const x = m.get(t)!;
      const v = g.loai === 'thu' ? g.soTien || 0 : -(g.soTien || 0);
      if (timKhoanMuc(g.khoanMuc)?.khoi !== 'noi_bo') { if (g.loai === 'thu') x.thu += g.soTien || 0; else x.chi += g.soTien || 0; }
      const k = g.taiKhoan || '?';
      x.tk[k] = (x.tk[k] || 0) + v;
    });
    let luyKe = soDuDau;
    return [...m.values()].sort((a, b) => a.thang.localeCompare(b.thang)).map(x => {
      const thuan = x.thu - x.chi;
      luyKe += thuan;
      return { ...x, thuan, luyKe };
    });
  }, [gdLC, soDuDau]);
  const cuoiKyTK = (k: string) => so(dauKyTK[k]) + luuChuyen.reduce((a, t) => a + so(t.tk[k]), 0);
  const coTKTrong = luuChuyen.some(x => x.tk['?']);
  /** Dòng tiền ngoài KQKD trong kỳ (góp vốn, tài sản, ký quỹ, vay, nộp thuế) */
  const ngoaiKQKD = useMemo(() => {
    const m = new Map<string, number>();
    gdLC.forEach(g => {
      const km = timKhoanMuc(g.khoanMuc);
      if (!km || km.maSo || km.khoi === 'noi_bo') return;
      m.set(km.code, (m.get(km.code) || 0) + (g.loai === 'thu' ? 1 : -1) * so(g.soTien));
    });
    return [...m.entries()].map(([c, v]) => ({ km: timKhoanMuc(c)!, v })).sort((a, b) => a.km.nhom.localeCompare(b.km.nhom) || a.km.code.localeCompare(b.km.code));
  }, [gdLC]);

  const kyBaoCao = tuNgay || denNgay ? `${tuNgay || '…'} đến ${denNgay || '…'}` : 'Toàn bộ số liệu';

  /* ------------------------------ xuất Excel ------------------------------ */
  const xuatExcel = () => {
    const wb = XLSX.utils.book_new();
    const nguoi = userProfile?.ten_that || user?.displayName || '';
    const dau = (ten: string, ky: string) => ([
      [ten], ['Tên đơn vị', 'CÔNG TY TNHH DRACO DESIGN & BUILD'], ['Kỳ báo cáo', ky], ['Người lập', nguoi], ['Ngày lập', new Date().toLocaleDateString('vi-VN')], [],
    ]);

    // Sheet KQKD đúng bố cục file mẫu: Thông số · I · II · III · IV
    const r: any[][] = [...dau(`BÁO CÁO KẾT QUẢ KINH DOANH NĂM ${nam}`, `Năm ${nam}`)];
    r.push(['THÔNG SỐ']);
    r.push(['', 'Quỹ lương thực hiện cả năm', t3.quyLuong]);
    r.push(['', 'Thuế suất TNDN', t3.F]);
    r.push(['', 'Tỷ lệ trích Quỹ KH&CN', nhap.tyLeKHCN]);
    r.push(['', 'Trần chi phúc lợi (1 tháng lương bình quân)', t3.tranPhucLoi]);
    r.push(['', 'Chi phúc lợi đã chi 9 tháng đầu năm', bc.tndnLk[2].phucLoi]);
    r.push([]);
    r.push(['I. KẾT QUẢ KINH DOANH']);
    r.push(['Mã số', 'Chỉ tiêu', 'Mã DT/CP', 'Quý 1', 'Quý 2', 'Quý 3', 'Quý 4', 'Cả năm']);
    MAU_KQKD.forEach(c => {
      r.push([c.maSo, `${c.ten}${c.congThuc ? ` (${c.congThuc})` : ''}`, '', ...bc.quy.map(q => q.ms[c.maSo] || 0), ca.ms[c.maSo] || 0]);
      (c.dong || []).forEach(d => r.push([d.id, `– ${d.ten}`, maCuaDong(d.id).join(', '), ...bc.quy.map(q => q.dong[d.id] || 0), ca.dong[d.id] || 0]));
    });
    r.push([]);
    r.push([`III. XÁC ĐỊNH THUẾ TNDN PHẢI NỘP (CẢ NĂM ${nam})`]);
    r.push(['Mục', 'Chỉ tiêu', 'Luỹ kế Q1', 'Luỹ kế Q2', 'Luỹ kế Q3', 'Cả năm']);
    DONG_III.forEach(([m, ten, f]) => r.push([m, ten, ...bc.tndnLk.map(f)]));
    r.push([]);
    r.push([`IV. CHỈ SỐ QUẢN LÝ (CẢ NĂM ${nam})`]);
    r.push(['', 'Chỉ số', 'Giá trị', 'Cách tính']);
    chiSo.forEach(c => r.push(['', c.ten, c.v === null ? '' : Math.round(c.v * 10000) / 100 + '%', c.ct]));
    const ws = XLSX.utils.aoa_to_sheet(r);
    ws['!cols'] = [{ wch: 8 }, { wch: 62 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, 'KQKD');

    const k: any[][] = [...dau(`BẢNG KHAI THUẾ HÀNG QUÝ NĂM ${nam}`, `Năm ${nam}`)];
    k.push(['A. THUẾ TNDN TẠM TÍNH (luỹ kế, khớp mục III)']);
    k.push(['', 'Chỉ tiêu', 'Quý 1', 'Quý 2', 'Quý 3', 'Quý 4', 'Cả năm']);
    dongTNDNQuy().forEach(d => k.push(['', d.ten, ...d.q, d.ca ?? '']));
    k.push([]);
    k.push(['B. THUẾ GTGT KHẤU TRỪ (mẫu 01/GTGT)']);
    k.push(['Chỉ tiêu', 'Nội dung', 'Quý 1', 'Quý 2', 'Quý 3', 'Quý 4', 'Cả năm']);
    dongGTGT().forEach(d => k.push([d.ct, d.ten, ...d.q, d.ca ?? '']));
    const wk = XLSX.utils.aoa_to_sheet(k);
    wk['!cols'] = [{ wch: 8 }, { wch: 58 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wk, 'Khai thuế quý');

    const r2: any[][] = [...dau('KẾT QUẢ THEO DỰ ÁN', kyBaoCao),
      ['Mã dự án', 'Tên dự án', 'Doanh thu (chưa VAT)', 'CP NVL trực tiếp', 'CP khác của dự án', 'Lợi nhuận gộp', 'Tỷ suất', 'Chi tiết theo mã']];
    [...theoDuAn.duAn, ...theoDuAn.chung].forEach(x => r2.push([
      x.code, x.name, x.dt, x.nvl, x.khac, x.ln, `${x.tyLe.toFixed(1)}%`,
      [...x.ma.entries()].map(([c, v]) => `${c}: ${tienVN(v)}`).join(' · '),
    ]));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r2), 'Theo dự án');

    const r3: any[][] = [...dau('LƯU CHUYỂN TIỀN THEO TÀI KHOẢN', `Năm ${nam}: ${tuLC} đến ${denLC}`),
      ['Tháng', 'Tiền thu vào', 'Tiền chi ra', 'Lưu chuyển thuần', ...TAI_KHOAN_TIEN.map(t => `Thuần ${t.code}`), 'Số dư luỹ kế']];
    r3.push(['Số dư đầu kỳ', '', '', '', ...TAI_KHOAN_TIEN.map(x => dauKyTK[x.code] || 0), soDuDau]);
    luuChuyen.forEach(t => r3.push([tenThang(t.thang), t.thu, t.chi, t.thuan, ...TAI_KHOAN_TIEN.map(x => t.tk[x.code] || 0), t.luyKe]));
    r3.push(['Số dư cuối kỳ', '', '', '', ...TAI_KHOAN_TIEN.map(x => cuoiKyTK(x.code)), luuChuyen.length ? luuChuyen[luuChuyen.length - 1].luyKe : soDuDau]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r3), 'Lưu chuyển');

    const r5: any[][] = [...dau(`SỐ DƯ ĐẦU KỲ NĂM TÀI CHÍNH ${nam}`, `01/01/${nam} – 31/12/${nam}`),
      ['Tài khoản', 'Tên', 'Số dư đầu kỳ', `Phát sinh thuần ${nam}`, 'Số dư cuối kỳ (tạm tính)']];
    TAI_KHOAN_TIEN.forEach(t => r5.push([t.code, t.name, so(soDuDauNam[t.code]), so(thuanNam[t.code]), so(soDuDauNam[t.code]) + so(thuanNam[t.code])]));
    r5.push(['', 'Cộng tiền', tongSoDu(soDuDauNam), tongSoDu(thuanNam), tongSoDu(soDuDauNam) + tongSoDu(thuanNam)]);
    r5.push([], ['', 'Thuế GTGT còn được khấu trừ đầu năm', so(ts.gtgtDauKy)]);
    r5.push([], ['', daNhapSoDu(cfgNam) ? `Cập nhật: ${cfgNam!.capNhatBoi || ''} · ${cfgNam!.capNhatLuc || ''}` : 'Chưa khai báo số dư đầu kỳ']);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r5), 'So du dau ky');

    const r4: any[][] = [['Ngày CT', 'Tháng', 'Số phiếu', 'Số HĐ', 'Mã DT/CP', 'Dòng KQKD', 'Dự án', 'Diễn giải', 'Thu', 'Chi', 'Thuế GTGT', 'Chưa thuế', 'MTK', 'Đối tác', 'Nội dung giao dịch ngân hàng']];
    [...ds].sort((a, b) => (a.ngay || '').localeCompare(b.ngay || '')).forEach(g => {
      const t = thangCua(g.ngay);
      const km = timKhoanMuc(g.khoanMuc);
      r4.push([g.ngay, t ? `Tháng ${t.slice(5)}` : '', g.soPhieu || '', g.chungTu || '', maChuan(g.khoanMuc), km?.dong || '', g.projectCode, g.dienGiai || '',
        g.loai === 'thu' ? g.soTien : '', g.loai === 'chi' ? g.soTien : '', so(g.thueGTGT) || '', tienChuaThue(g), g.taiKhoan || '', g.doiTac || '', g.noiDungCK || '']);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r4), 'TRANSACTION');

    XLSX.writeFile(wb, `Bao-cao-KQKD-${nam}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  /* ------------------------------ bảng khai thuế ------------------------------ */
  function dongTNDNQuy(): Array<{ ten: string; q: Array<number | string>; ca?: number | string; dam?: boolean; pt?: boolean }> {
    const lk = bc.tndnLk;
    return [
      { ten: 'Doanh thu thuần trong quý (mã 10)', q: bc.quy.map(q => q.ms['10']), ca: ca.ms['10'] },
      { ten: 'Lợi nhuận kế toán trước thuế trong quý (mã 50)', q: bc.quy.map(q => q.ms['50']), ca: ca.ms['50'] },
      { ten: 'Lợi nhuận trước thuế luỹ kế (A)', q: lk.map(t => t.A), ca: t3.A, dam: true },
      { ten: 'Cộng: phúc lợi vượt trần (B1)', q: lk.map(t => t.B1), ca: t3.B1 },
      { ten: 'Cộng: chi phí không được trừ (B2)', q: lk.map(t => t.B2), ca: t3.B2 },
      { ten: 'Cộng: trích Quỹ KH&CN đã hạch toán (B4)', q: lk.map(t => t.B4), ca: t3.B4 },
      { ten: 'Trừ: điều chỉnh giảm (B3)', q: lk.map(t => t.B3), ca: t3.B3 },
      { ten: 'Thu nhập chịu thuế luỹ kế (C)', q: lk.map(t => t.C), ca: t3.C, dam: true },
      { ten: 'Trừ: trích Quỹ KH&CN (D)', q: lk.map(t => t.D), ca: t3.D },
      { ten: 'Thu nhập tính thuế luỹ kế (E)', q: lk.map(t => t.E), ca: t3.E, dam: true },
      { ten: 'Thuế suất (F)', q: lk.map(t => phanTram(t.F)), ca: phanTram(t3.F), pt: true },
      { ten: 'Thuế TNDN phải nộp luỹ kế (G)', q: lk.map(t => t.G), ca: t3.G, dam: true },
      { ten: 'Chi phí thuế TNDN trong quý — mã 51 mục I', q: bc.thue51, ca: ca.ms['51'] },
      { ten: 'Số thuế TNDN phải tạm nộp của quý', q: bc.keKhai, ca: tongTamNop, dam: true },
      { ten: 'Hạn nộp', q: QUY.map(q => hanNopQuy(nam, q)), ca: `Quyết toán: 31/03/${nam + 1}` },
      { ten: 'Đã nộp (mã NOPTNDN)', q: bc.daNopTNDN, ca: bc.daNopTNDN.reduce((a, b) => a + b, 0) },
      { ten: 'Còn phải nộp luỹ kế (+) / nộp thừa (−)', q: QUY.map((_, i) => bc.keKhai.slice(0, i + 1).reduce((a, b) => a + b, 0) - bc.daNopTNDN.slice(0, i + 1).reduce((a, b) => a + b, 0)), ca: tongTamNop - bc.daNopTNDN.reduce((a, b) => a + b, 0), dam: true },
    ];
  }
  function dongGTGT(): Array<{ ct: string; ten: string; q: number[]; ca?: number | string; dam?: boolean }> {
    const g = bc.gtgt;
    const c = (f: (x: typeof g[number]) => number) => g.reduce((a, x) => a + f(x), 0);
    return [
      { ct: '[22]', ten: 'Thuế GTGT còn được khấu trừ kỳ trước chuyển sang', q: g.map(x => x.dauKy), ca: g[0].dauKy },
      { ct: '[23]', ten: 'Giá trị hàng hoá, dịch vụ mua vào (chưa thuế, có hoá đơn GTGT)', q: g.map(x => x.muaVao), ca: c(x => x.muaVao) },
      { ct: '[25]', ten: 'Thuế GTGT của hàng hoá, dịch vụ mua vào được khấu trừ', q: g.map(x => x.thueMuaVao), ca: c(x => x.thueMuaVao), dam: true },
      { ct: '[26]', ten: 'Bán ra không chịu thuế / không có hoá đơn GTGT', q: g.map(x => x.khongChiuThue), ca: c(x => x.khongChiuThue) },
      { ct: '[29]', ten: 'Bán ra thuế suất 0%', q: g.map(x => x.theoSuat['0'].dt), ca: c(x => x.theoSuat['0'].dt) },
      { ct: '[30]', ten: 'Bán ra thuế suất 5% — doanh thu', q: g.map(x => x.theoSuat['5'].dt), ca: c(x => x.theoSuat['5'].dt) },
      { ct: '[31]', ten: 'Bán ra thuế suất 5% — thuế', q: g.map(x => x.theoSuat['5'].thue), ca: c(x => x.theoSuat['5'].thue) },
      { ct: '[32a]', ten: 'Bán ra thuế suất 8% (giảm thuế) — doanh thu', q: g.map(x => x.theoSuat['8'].dt), ca: c(x => x.theoSuat['8'].dt) },
      { ct: '[33a]', ten: 'Bán ra thuế suất 8% (giảm thuế) — thuế', q: g.map(x => x.theoSuat['8'].thue), ca: c(x => x.theoSuat['8'].thue) },
      { ct: '[32]', ten: 'Bán ra thuế suất 10% — doanh thu', q: g.map(x => x.theoSuat['10'].dt), ca: c(x => x.theoSuat['10'].dt) },
      { ct: '[33]', ten: 'Bán ra thuế suất 10% — thuế', q: g.map(x => x.theoSuat['10'].thue), ca: c(x => x.theoSuat['10'].thue) },
      { ct: '[34]', ten: 'Tổng doanh thu bán ra', q: g.map(x => x.tongDT), ca: c(x => x.tongDT), dam: true },
      { ct: '[35]', ten: 'Tổng thuế GTGT đầu ra', q: g.map(x => x.tongThueRa), ca: c(x => x.tongThueRa), dam: true },
      { ct: '[36]', ten: 'Thuế GTGT phát sinh trong kỳ ([35] − [25])', q: g.map(x => x.phatSinh), ca: c(x => x.phatSinh) },
      { ct: '[40a]', ten: 'Thuế GTGT phải nộp', q: g.map(x => x.phaiNop), ca: c(x => x.phaiNop), dam: true },
      { ct: '[43]', ten: 'Thuế GTGT còn được khấu trừ chuyển kỳ sau', q: g.map(x => x.chuyenKySau), ca: g[3].chuyenKySau },
      { ct: '', ten: 'Đã nộp (mã NOPGTGT)', q: g.map(x => x.daNop), ca: c(x => x.daNop) },
      { ct: '', ten: 'Còn phải nộp (+) / nộp thừa (−)', q: g.map(x => x.phaiNop - x.daNop), ca: c(x => x.phaiNop - x.daNop), dam: true },
    ];
  }

  /* ------------------------------ giao diện ------------------------------ */
  const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const oSo = (v: number, dam = false) => (
    <span className={`${v < 0 ? 'text-rose-700' : v === 0 ? 'text-slate-300' : dam ? 'text-slate-800' : 'text-slate-700'}`}>
      {v === 0 ? '—' : tienVN(Math.round(v))}
    </span>
  );
  const oGiaTri = (v: number | string) => typeof v === 'number' ? oSo(v) : <span className="text-slate-600">{v}</span>;
  const th = 'px-3 py-2 text-right whitespace-nowrap';
  const tieuDe = (t: string, phu?: string) => (
    <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
      <span className="text-[10px] font-black text-slate-700 uppercase tracking-widest">{t}</span>
      {phu && <span className="text-[10px] font-bold text-slate-500">{phu}</span>}
    </div>
  );
  const the = 'bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden';

  const bangI = (
    <div className={the} data-kqkd-muc-i>
      {tieuDe('I. Kết quả kinh doanh', `Năm ${nam} · toàn công ty · số chưa thuế GTGT`)}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1000px]">
          <thead className="bg-white border-b border-slate-200">
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <th className="px-3 py-2 w-16">Mã số</th>
              <th className="px-3 py-2">Chỉ tiêu</th>
              <th className="px-3 py-2 w-40">Mã khai báo thu chi</th>
              {QUY.map(q => <th key={q} className={th}>Quý {q}</th>)}
              <th className={th}>Cả năm</th>
            </tr>
          </thead>
          <tbody>
            {MAU_KQKD.map(c => {
              const coCon = !!c.dong?.length;
              const dong = coCon && !thuGon[c.maSo];
              const tinh = !!c.congThuc;
              return (
                <React.Fragment key={c.maSo}>
                  <tr className={`border-b border-slate-200 ${tinh ? 'bg-slate-100' : 'hover:bg-slate-100'}`}>
                    <td className="px-3 py-2 text-[11px] font-black text-slate-700">{c.maSo}</td>
                    <td className="px-3 py-2 text-xs">
                      <button disabled={!coCon} onClick={() => setThuGon(x => ({ ...x, [c.maSo]: !x[c.maSo] }))}
                        className={`inline-flex items-center gap-1 font-black text-slate-800 ${coCon ? 'cursor-pointer' : 'cursor-default'} ${tinh ? 'uppercase tracking-tight' : ''}`}>
                        {coCon ? (dong ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span className="w-[13px]" />}
                        {c.ten}
                        {c.congThuc && <span className="text-[10px] normal-case font-bold text-slate-500 tracking-normal">({c.congThuc})</span>}
                      </button>
                    </td>
                    <td />
                    {bc.quy.map((q, i) => <td key={i} className="px-3 py-2 text-xs text-right font-bold whitespace-nowrap">{oSo(q.ms[c.maSo] || 0, true)}</td>)}
                    <td className={`px-3 py-2 text-xs text-right font-black whitespace-nowrap ${['20', '30', '50', '60'].includes(c.maSo) ? 'text-indigo-700' : ''}`}>{oSo(ca.ms[c.maSo] || 0, true)}</td>
                  </tr>
                  {dong && c.dong!.map(d => (
                    <tr key={d.id} className="border-b border-slate-200 hover:bg-slate-100">
                      <td className="px-3 py-1.5 text-[10px] text-slate-500 pl-5">{d.id}</td>
                      <td className="px-3 py-1.5 text-xs text-slate-700 pl-8">
                        – {d.ten}{d.id === '22.1' && <b className="text-slate-500"> · mã 23</b>}
                        {d.ghiChu && <span className="ml-2 text-[9px] font-black uppercase tracking-widest text-amber-700 bg-amber-100 rounded-lg px-1.5 py-0.5" title={d.ghiChu}>Đã chỉnh</span>}
                      </td>
                      <td className="px-3 py-1.5 text-[10px] font-black text-slate-500">{maCuaDong(d.id).join(', ')}</td>
                      {bc.quy.map((q, i) => <td key={i} className="px-3 py-1.5 text-xs text-right whitespace-nowrap">{oSo(q.dong[d.id] || 0)}</td>)}
                      <td className="px-3 py-1.5 text-xs text-right whitespace-nowrap font-bold">{oSo(ca.dong[d.id] || 0)}</td>
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  const oNhapTien = (v: number | null | undefined, onChange: (n: number | null) => void, ph = '', w = 'w-full') => (
    <input type="number" value={v ?? ''} placeholder={ph} onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))}
      className={`${w} px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right font-bold outline-none focus:border-indigo-600`} />
  );

  const banThongSo = (
    <div className={the} data-thong-so-thue>
      {tieuDe(`Thông số năm ${nam}`, 'Để trống ô nào thì hệ thống tự tính từ sổ thu chi')}
      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Quỹ lương thực hiện cả năm</label>
          {oNhapTien(nhap.quyLuong, v => setNhap(x => ({ ...x, quyLuong: v })), `Tự tính: ${tienVN(ca.luong)}`)}
          <p className="text-[10px] text-slate-500 mt-1">Mã lương: CPVH7, BHG4, CPL1, TNCN, QL03</p>
        </div>
        <div>
          <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Thuế suất TNDN</label>
          <select value={nhap.thueSuat ?? ''} onChange={e => setNhap(x => ({ ...x, thueSuat: e.target.value === '' ? null : Number(e.target.value) }))}
            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-indigo-600">
            <option value="">Tự gợi ý: {phanTram(thueSuatGoiY(ca.ms['01']))}</option>
            {[0.15, 0.17, 0.2].map(x => <option key={x} value={x}>{phanTram(x)}</option>)}
          </select>
          <p className="text-[10px] text-slate-500 mt-1">DT ≤ 3 tỷ: 15% · ≤ 50 tỷ: 17% · còn lại 20%</p>
        </div>
        <div>
          <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Tỷ lệ trích Quỹ KH&CN tối đa</label>
          <div className="flex items-center gap-1">
            {oNhapTien(Math.round((nhap.tyLeKHCN || 0) * 1000) / 10, v => setNhap(x => ({ ...x, tyLeKHCN: (v || 0) / 100 })))}<span className="text-xs text-slate-500">%</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Trần chi phúc lợi (1 tháng lương BQ)</div>
          <div className="text-sm font-black text-slate-800 mt-1.5">{tienVN(Math.round(t3.tranPhucLoi))} đ</div>
        </div>
        <div>
          <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Phúc lợi đã chi 9 tháng đầu năm</div>
          <div className={`text-sm font-black mt-1.5 ${bc.tndnLk[2].phucLoi > t3.tranPhucLoi ? 'text-rose-700' : 'text-slate-800'}`}>{tienVN(bc.tndnLk[2].phucLoi)} đ</div>
          <p className="text-[10px] text-slate-500 mt-1">Cả năm {tienVN(t3.phucLoi)} đ (mã QL02)</p>
        </div>
      </div>
      {doiNhap && (
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-end gap-3 bg-white">
          <span className="text-[11px] text-amber-700 font-bold">Báo cáo đang tính theo thông số vừa sửa — bấm lưu để giữ cho năm {nam}.</span>
          <button onClick={() => setNhap(ts)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Bỏ sửa</button>
          <button onClick={luuThongSo} disabled={dangLuu}
            className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer flex items-center gap-1.5 disabled:opacity-60">
            {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Lưu thông số
          </button>
        </div>
      )}
    </div>
  );

  const bangIII = (
    <div className={the} data-kqkd-muc-iii>
      {tieuDe(`III. Xác định thuế TNDN phải nộp (cả năm ${nam})`, 'Các quý tính luỹ kế từ đầu năm')}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[860px]">
          <thead className="bg-white border-b border-slate-200">
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <th className="px-3 py-2 w-14">Mục</th><th className="px-3 py-2">Chỉ tiêu</th>
              {[1, 2, 3].map(q => <th key={q} className={th}>Luỹ kế Q{q}</th>)}<th className={th}>Cả năm</th>
            </tr>
          </thead>
          <tbody>
            {DONG_III.map(([m, ten, f, kieu], i) => (
              <tr key={i} className={`border-b border-slate-200 last:border-0 ${kieu === 'dam' ? 'bg-slate-100' : ''}`}>
                <td className="px-3 py-2 text-[11px] font-black text-slate-600">{m}</td>
                <td className={`px-3 py-2 text-xs ${m ? 'font-bold text-slate-800' : 'pl-8 text-slate-600'}`}>{ten}</td>
                {bc.tndnLk.map((t, k) => (
                  <td key={k} className={`px-3 py-2 text-xs text-right whitespace-nowrap ${k === 3 ? 'font-black' : ''} ${m === 'G' && k === 3 ? 'text-indigo-700' : ''}`}>
                    {kieu === 'pt' ? phanTram(f(t)) : oSo(f(t), kieu === 'dam')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(t3.vuotTranKHCN || t3.B1 > 0) && (
        <div className="px-4 py-3 border-t border-slate-200 text-[11px] text-amber-800 bg-amber-100 space-y-1">
          {t3.B1 > 0 && <div>• Chi phúc lợi {tienVN(t3.phucLoi)} đ vượt trần {tienVN(Math.round(t3.tranPhucLoi))} đ → {tienVN(Math.round(t3.B1))} đ bị loại (B1).</div>}
          {t3.vuotTranKHCN && <div>• Trích Quỹ KH&CN đã hạch toán {tienVN(t3.B4)} đ vượt mức tối đa {tienVN(Math.round(t3.tranKHCN))} đ — chỉ được trừ {tienVN(Math.round(t3.D))} đ (D).</div>}
        </div>
      )}
    </div>
  );

  const bangIV = (
    <div className={the} data-kqkd-muc-iv>
      {tieuDe(`IV. Chỉ số quản lý (cả năm ${nam})`)}
      <table className="w-full text-left border-collapse">
        <tbody>
          {chiSo.map(c => (
            <tr key={c.ten} className="border-b border-slate-200 last:border-0">
              <td className="px-4 py-2 text-xs text-slate-800">{c.ten}</td>
              <td className="px-4 py-2 text-[10px] text-slate-500 w-32">{c.ct}</td>
              <td className={`px-4 py-2 text-xs text-right font-black w-28 ${c.ct === 'phúc lợi / trần' && (c.v || 0) > 1 ? 'text-rose-700' : 'text-slate-800'}`}>{phanTram(c.v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const bangKhai = (rows: Array<{ ct?: string; ten: string; q: Array<number | string>; ca?: number | string; dam?: boolean }>, cotCT: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[900px]">
        <thead className="bg-white border-b border-slate-200">
          <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
            {cotCT && <th className="px-3 py-2 w-16">Chỉ tiêu</th>}
            <th className="px-3 py-2">Nội dung</th>
            {QUY.map(q => <th key={q} className={th}>Quý {q}/{nam}</th>)}
            <th className={th}>Cả năm</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d, i) => (
            <tr key={i} className={`border-b border-slate-200 last:border-0 ${d.dam ? 'bg-slate-100' : ''}`}>
              {cotCT && <td className="px-3 py-2 text-[11px] font-black text-slate-600">{d.ct}</td>}
              <td className={`px-3 py-2 text-xs ${d.dam ? 'font-black text-slate-800' : 'text-slate-700'}`}>{d.ten}</td>
              {d.q.map((v, k) => <td key={k} className={`px-3 py-2 text-xs text-right whitespace-nowrap ${d.dam ? 'font-black' : ''}`}>{oGiaTri(v)}</td>)}
              <td className="px-3 py-2 text-xs text-right whitespace-nowrap font-black">{d.ca === undefined ? '' : oGiaTri(d.ca)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  /* ------------------------------ khung năm tài chính ------------------------------ */
  const namTiep = Math.max(...dsNam) + 1;
  const nutNamTC = (
    <button onClick={() => setMoNamTC(v => !v)} data-mo-nam-tc
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border cursor-pointer ${
        moNamTC ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-indigo-700 border-indigo-600 hover:bg-indigo-100'}`}>
      <Landmark size={14} /> Số dư đầu kỳ{daNhapSoDu(cfgNam) ? '' : ' · chưa nhập'}
    </button>
  );
  const oLech = (nhapV: number | null | undefined, goiY: number) => nhapV !== null && nhapV !== undefined && coNamTruoc && Math.abs(so(nhapV) - goiY) >= 1;
  const tkLa = Object.keys(thuanNam).filter(k => !TAI_KHOAN_TIEN.some(t => t.code === k));
  const banNamTC = moNamTC && (
    <div className={the} data-nam-tc>
      <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex items-center gap-2 flex-wrap">
        <span className="text-[10px] font-black text-slate-700 uppercase tracking-widest">Năm tài chính · số dư đầu kỳ</span>
        <div className="flex gap-1.5 flex-wrap" data-ds-nam-tc>
          {[...dsNam].sort((a, b) => a - b).map(n => {
            const c = cauHinhNam[String(n)];
            return (
              <button key={n} onClick={() => setNam(n)} data-chon-nam-tc={n}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer ${n === nam ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-200'}`}>
                {n}<span className={`ml-1 text-[9px] font-bold ${daNhapSoDu(c) ? 'text-emerald-700' : 'text-amber-700'}`}>{daNhapSoDu(c) ? '· đã nhập' : '· chưa nhập'}</span>
              </button>
            );
          })}
        </div>
        <button onClick={taoNamTiepNoi} disabled={dangLuuNam} data-tao-nam-tiep
          className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-tight bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50">
          <CalendarPlus size={14} /> Tạo năm {namTiep} tiếp nối
        </button>
        <button onClick={() => setMoNamTC(false)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer" title="Đóng"><X size={14} /></button>
      </div>
      <div className="px-4 py-2.5 text-[11px] text-slate-600 border-b border-slate-200 flex flex-wrap gap-x-4 gap-y-1">
        <span>Năm <b>{nam}</b>: 01/01/{nam} – 31/12/{nam}</span>
        {cfgNam?.tiepNoi ? <span>Tiếp nối năm <b>{cfgNam.tiepNoi}</b></span> : null}
        {cfgNam?.taoBoi && <span>Tạo: {cfgNam.taoBoi} · {cfgNam.taoLuc}</span>}
        {daNhapSoDu(cfgNam) ? <span>Cập nhật số dư: {cfgNam!.capNhatBoi} · {cfgNam!.capNhatLuc}</span> : <span className="text-amber-700 font-bold">Chưa khai báo số dư đầu kỳ — lưu chuyển tiền đang tính từ 0</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[900px]">
          <thead className="bg-white border-b border-slate-200">
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <th className="px-4 py-2">Tài khoản tiền</th>
              <th className="px-4 py-2 w-48 text-right">Số dư đầu kỳ (nhập tay)</th>
              <th className="px-4 py-2 w-44 text-right">Cuối năm {nam - 1} · đối chiếu</th>
              <th className="px-4 py-2 w-40 text-right">Phát sinh thuần {nam}</th>
              <th className="px-4 py-2 w-44 text-right">Số dư cuối kỳ (tạm tính)</th>
            </tr>
          </thead>
          <tbody>
            {TAI_KHOAN_TIEN.map(t => {
              const goiY = so(cuoiNamTruoc[t.code]);
              const lech = oLech(nhapSoDu[t.code], goiY);
              return (
                <tr key={t.code} className="border-b border-slate-200" data-so-du-tk={t.code}>
                  <td className="px-4 py-1.5 text-xs"><b className="text-slate-800">{t.code}</b> <span className="text-slate-600">— {t.name}</span></td>
                  <td className="px-4 py-1.5">
                    {oNhapTien(nhapSoDu[t.code], v => setNhapSoDu(x => ({ ...x, [t.code]: v })), '0')}
                    {lech && <div className="text-[10px] text-amber-700 text-right mt-0.5">Lệch {tienVN(Math.round(so(nhapSoDu[t.code]) - goiY))} so với cuối năm {nam - 1}</div>}
                  </td>
                  <td className="px-4 py-1.5 text-xs text-right">{coNamTruoc ? oSo(goiY) : <span className="text-slate-400">—</span>}</td>
                  <td className="px-4 py-1.5 text-xs text-right">{oSo(so(thuanNam[t.code]))}</td>
                  <td className="px-4 py-1.5 text-xs text-right font-black">{oSo(so(nhapSoDu[t.code]) + so(thuanNam[t.code]), true)}</td>
                </tr>
              );
            })}
            {tkLa.map(k => (
              <tr key={k} className="border-b border-slate-200 bg-amber-100">
                <td className="px-4 py-1.5 text-xs text-amber-800">{k === '?' ? 'Chưa gắn tài khoản' : k} — phiếu thu chi cần gắn tài khoản</td>
                <td /><td /><td className="px-4 py-1.5 text-xs text-right">{oSo(so(thuanNam[k]))}</td><td />
              </tr>
            ))}
            <tr className="bg-slate-100 border-b border-slate-200">
              <td className="px-4 py-2 text-[10px] font-black text-slate-600 uppercase tracking-widest">Cộng tiền</td>
              <td className="px-4 py-2 text-sm text-right font-black text-slate-800" data-tong-so-du-dau>{tienVN(Math.round(TAI_KHOAN_TIEN.reduce((a, t) => a + so(nhapSoDu[t.code]), 0)))}</td>
              <td className="px-4 py-2 text-xs text-right font-bold">{coNamTruoc ? tienVN(Math.round(TAI_KHOAN_TIEN.reduce((a, t) => a + so(cuoiNamTruoc[t.code]), 0))) : '—'}</td>
              <td className="px-4 py-2 text-xs text-right font-bold">{tienVN(Math.round(tongSoDu(thuanNam)))}</td>
              <td className="px-4 py-2 text-sm text-right font-black text-indigo-700">{tienVN(Math.round(TAI_KHOAN_TIEN.reduce((a, t) => a + so(nhapSoDu[t.code]), 0) + tongSoDu(thuanNam)))}</td>
            </tr>
            <tr className="border-b border-slate-200" data-gtgt-dau-nam>
              <td className="px-4 py-1.5 text-xs text-slate-700">Thuế GTGT còn được khấu trừ đầu năm <span className="text-[10px] text-slate-500">· chỉ tiêu [22] Quý 1</span></td>
              <td className="px-4 py-1.5">
                {oNhapTien(nhapGTGT, setNhapGTGT, '0')}
                {oLech(nhapGTGT, gtgtNamTruoc) && <div className="text-[10px] text-amber-700 text-right mt-0.5">Khác [43] Quý 4/{nam - 1}</div>}
              </td>
              <td className="px-4 py-1.5 text-xs text-right">{coNamTruoc ? <>{oSo(gtgtNamTruoc)}<div className="text-[10px] text-slate-500">[43] Quý 4/{nam - 1}</div></> : <span className="text-slate-400">—</span>}</td>
              <td colSpan={2} />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="px-4 py-3 flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-slate-500 flex-1 min-w-[260px]">
          Nhập theo sổ phụ ngân hàng / biên bản kiểm quỹ ngày 01/01/{nam}. Cột cuối năm {nam - 1} = số dư đầu năm {nam - 1} + phát sinh thuần trong sổ thu chi, chỉ để đối chiếu.
        </span>
        {coNamTruoc && (
          <button onClick={layTheoNamTruoc} data-lay-cuoi-nam-truoc
            className="px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer">
            Điền theo cuối năm {nam - 1}
          </button>
        )}
        <button onClick={luuSoDuDau} disabled={dangLuuNam || (!doiSoDu && daNhapSoDu(cfgNam))} data-luu-so-du
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-40">
          {dangLuuNam ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Lưu số dư đầu kỳ {nam}
        </button>
      </div>
    </div>
  );

  const suaDieuChinh = (k: KhoaDieuChinh, q: number, v: number | null) => setNhap(x => {
    const cu = [...(x.dieuChinh[k] || [0, 0, 0, 0])];
    cu[q] = v || 0;
    return { ...x, dieuChinh: { ...x.dieuChinh, [k]: cu } };
  });

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <BarChart3 className="text-indigo-600" size={24} /> Báo Cáo Tài Chính
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kết quả kinh doanh theo mẫu mã số 01–60, thuế TNDN, khai thuế quý, kết quả từng dự án và lưu chuyển tiền
          </p>
        </div>
        <button onClick={xuatExcel}
          className="flex items-center justify-center gap-2 px-4 py-2.5 border border-emerald-600 text-emerald-700 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-emerald-100 transition-colors cursor-pointer shrink-0">
          <Download size={16} /> Xuất Excel
        </button>
      </div>

      <div className="flex gap-2 flex-wrap">
        {([
          ['kqkd', 'Kết quả kinh doanh'],
          ['tndn', 'Thuế TNDN & chỉ số'],
          ['thue', 'Khai thuế hàng quý'],
          ['duan', 'Kết quả theo dự án'],
          ['luuchuyen', 'Lưu chuyển theo tài khoản'],
        ] as Array<[Tab, string]>).map(([k, ten]) => (
          <button key={k} onClick={() => setTab(k)} data-tab-bctc={k}
            className={`px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight cursor-pointer border transition-colors ${
              tab === k ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
            {ten}
          </button>
        ))}
      </div>

      {banNamTC}

      {(tab === 'kqkd' || tab === 'tndn' || tab === 'thue') ? (
        <>
          <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3 sm:items-center flex-wrap">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest shrink-0">Năm tài chính</span>
            <select value={nam} onChange={e => setNam(Number(e.target.value))} className={`${inputCls} sm:w-32`}>
              {dsNam.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            {nutNamTC}
            <span className="text-[11px] text-slate-500">Toàn công ty · số tiền chưa thuế GTGT · bút toán (BT) khấu hao, dự phòng, trích quỹ có tính vào KQKD</span>
            <span className={`sm:ml-auto inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${dongBo ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`} data-dong-bo>
              {dongBo ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />} {dongBo ? 'Khai thuế khớp KQKD' : 'Lệch số'}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { nhan: '10 · Doanh thu thuần', v: ca.ms['10'], mau: 'text-emerald-700' },
              { nhan: '20 · Lợi nhuận gộp', v: ca.ms['20'], mau: 'text-slate-800' },
              { nhan: '50 · LN trước thuế', v: ca.ms['50'], mau: ca.ms['50'] >= 0 ? 'text-indigo-700' : 'text-rose-700' },
              { nhan: '51 · Thuế TNDN', v: ca.ms['51'], mau: 'text-rose-700' },
              { nhan: '60 · LN sau thuế', v: ca.ms['60'], mau: ca.ms['60'] >= 0 ? 'text-indigo-700' : 'text-rose-700' },
            ].map(x => (
              <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
                <div className={`text-lg font-black mt-1 ${x.mau}`}>{tienVN(Math.round(x.v))} đ</div>
              </div>
            ))}
          </div>

          {maLa.size > 0 && (
            <div className="bg-amber-100 text-amber-800 rounded-lg px-4 py-3 text-xs flex gap-2">
              <AlertTriangle size={16} className="shrink-0" />
              <div>
                <b>{[...maLa.values()].reduce((a, b) => a + b.so, 0)} dòng</b> mang mã không có trong hệ thống nên chưa vào báo cáo:{' '}
                {[...maLa.entries()].map(([c, v]) => `${c} (${v.so} dòng · ${tienVN(v.tien)} đ)`).join(', ')}. Sửa mã trong Sổ Thu Chi.
              </div>
            </div>
          )}

          {loading ? (
            <div className={`${the} flex items-center justify-center py-16 text-slate-400`}><Loader2 className="animate-spin mr-2" size={18} /> Đang tải…</div>
          ) : tab === 'kqkd' ? (
            <>
              {bangI}
              {bangIV}
            </>
          ) : tab === 'tndn' ? (
            <>
              {banThongSo}
              {bangIII}
              {bangIV}
            </>
          ) : (
            <>
              {banThongSo}
              <div className={the} data-khai-tndn>
                {tieuDe(`A. Thuế TNDN tạm tính hàng quý — năm ${nam}`, 'Tính luỹ kế: tổng các quý = mục III = mã 51')}
                {bangKhai(dongTNDNQuy(), false)}
                <div className={`px-4 py-3 border-t border-slate-200 text-[11px] ${tongTamNop >= 0.8 * t3.G ? 'text-emerald-800 bg-emerald-100' : 'text-rose-800 bg-rose-100'}`}>
                  Tổng tạm nộp 4 quý {tienVN(tongTamNop)} đ / số quyết toán {tienVN(t3.G)} đ ={' '}
                  <b>{t3.G ? phanTram(tongTamNop / t3.G) : '—'}</b>. Quy định: tổng 4 quý tạm nộp không thấp hơn 80% số quyết toán năm, thiếu phần nào thì tính tiền chậm nộp phần đó.
                </div>
              </div>

              <div className={the} data-dieu-chinh-quy>
                {tieuDe('Điều chỉnh thuế TNDN nhập tay theo quý', 'Phát sinh trong quý — hệ thống cộng luỹ kế')}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[860px]">
                    <thead className="bg-white border-b border-slate-200">
                      <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        <th className="px-3 py-2 w-14">Mục</th><th className="px-3 py-2">Khoản điều chỉnh</th>
                        {QUY.map(q => <th key={q} className={`${th} w-36`}>Quý {q}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {DIEU_CHINH.map(d => (
                        <tr key={d.k} className="border-b border-slate-200 last:border-0">
                          <td className="px-3 py-1.5 text-[11px] font-black text-slate-600">{d.muc}</td>
                          <td className="px-3 py-1.5 text-xs text-slate-700">
                            {d.ten}
                            {d.k === 'b3_rd' && <span className="text-[10px] text-slate-500"> · chi R&D đã hạch toán (QL26): {tienVN(ca.rd)} đ — trần trừ thêm</span>}
                          </td>
                          {QUY.map((q, i) => <td key={q} className="px-3 py-1.5">{oNhapTien((nhap.dieuChinh[d.k] || [])[i] || null, v => suaDieuChinh(d.k, i, v), '0')}</td>)}
                        </tr>
                      ))}
                      <tr className="bg-slate-100">
                        <td className="px-3 py-2 text-[11px] font-black text-slate-600">Tự động</td>
                        <td className="px-3 py-2 text-[11px] text-slate-600" colSpan={5}>
                          B1 phúc lợi vượt trần, B2 phạt hành chính (CKH4), B4 trích Quỹ KH&CN (QL28) lấy thẳng từ sổ thu chi.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className={the} data-khai-gtgt>
                {tieuDe(`B. Thuế GTGT theo phương pháp khấu trừ (mẫu 01/GTGT) — năm ${nam}`, `Hạn nộp: ${QUY.map(q => `Q${q} ${hanNopQuy(nam, q)}`).join(' · ')}`)}
                <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3 flex-wrap text-xs">
                  <span className="text-slate-600">Thuế GTGT còn được khấu trừ chuyển từ năm trước sang Quý 1:</span>
                  {oNhapTien(nhap.gtgtDauKy || null, v => setNhap(x => ({ ...x, gtgtDauKy: v || 0 })), '0', 'w-44')}
                </div>
                {bangKhai(dongGTGT(), true)}
                <div className="px-4 py-3 border-t border-slate-200 text-[11px] text-slate-600">
                  Thuế GTGT lấy từ ô "Hoá đơn GTGT" của từng phiếu thu chi. Đầu ra: phiếu thu mã 01 / 31 trừ giảm trừ (02). Đầu vào: phiếu chi có thuế GTGT.
                  Khai theo quý khi doanh thu năm trước không quá 50 tỷ đồng.
                </div>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row gap-3 lg:items-center flex-wrap">
            {tab === 'luuchuyen' && (
              <>
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest shrink-0">Năm tài chính</span>
                <select value={nam} onChange={e => setNam(Number(e.target.value))} className={`${inputCls} lg:w-28`} data-nam-lc>
                  {dsNam.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                {nutNamTC}
              </>
            )}
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest shrink-0">Kỳ báo cáo</span>
            <input type="date" value={tuNgay} onChange={e => setTuNgay(e.target.value)} className={inputCls} />
            <span className="text-xs text-slate-400">đến</span>
            <input type="date" value={denNgay} onChange={e => setDenNgay(e.target.value)} className={inputCls} />
            <select value={locTK} onChange={e => setLocTK(e.target.value)} className={`${inputCls} lg:w-44`}>
              <option value="">Mọi tài khoản</option>
              {TAI_KHOAN_TIEN.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
            </select>
            <select value={locDuAn} onChange={e => setLocDuAn(e.target.value)} className={`${inputCls} lg:ml-auto lg:w-60`}>
              <option value="">Toàn công ty</option>
              <optgroup label="Trung tâm chi phí">
                {TRUNG_TAM.map(t => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
              </optgroup>
              <optgroup label="Dự án">
                {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
              </optgroup>
            </select>
          </div>

          {loading ? (
            <div className={`${the} flex items-center justify-center py-16 text-slate-400`}><Loader2 className="animate-spin mr-2" size={18} /> Đang tải…</div>
          ) : (tab === 'duan' ? gd.length === 0 : gdLC.length === 0 && !soDuDau) ? (
            <div className={`${the} flex flex-col items-center justify-center py-16 text-center px-4`}>
              <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4"><FileSpreadsheet size={24} /></div>
              <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có số liệu trong kỳ</p>
              <p className="text-xs text-slate-500 mt-1">Ghi nhận thu chi hoặc mở rộng khoảng thời gian báo cáo.</p>
            </div>
          ) : tab === 'duan' ? (
            <div className={the}>
              {tieuDe('Kết quả theo từng dự án', `Kỳ: ${kyBaoCao} · ${locDuAn || 'Toàn công ty'} · số chưa thuế GTGT`)}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[900px]">
                  <thead className="bg-white border-b border-slate-200">
                    <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      <th className="px-4 py-2 w-8" />
                      <th className="px-4 py-2 w-32">Mã</th>
                      <th className="px-4 py-2">Tên</th>
                      <th className="px-4 py-2 w-32 text-right">Giá trị HĐ</th>
                      <th className="px-4 py-2 w-32 text-right">Doanh thu</th>
                      <th className="px-4 py-2 w-32 text-right">CP NVL trực tiếp</th>
                      <th className="px-4 py-2 w-32 text-right">CP khác</th>
                      <th className="px-4 py-2 w-32 text-right">Lợi nhuận gộp</th>
                      <th className="px-4 py-2 w-20 text-right">Tỷ suất</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...theoDuAn.duAn, ...(theoDuAn.chung.length ? [null] : []), ...theoDuAn.chung].map((x, i) => {
                      if (!x) return (
                        <tr key="ngan" className="bg-slate-100 border-b border-slate-200">
                          <td colSpan={9} className="px-4 py-2 text-[10px] font-black text-slate-600 uppercase tracking-widest">Trung tâm chi phí chung — chưa phân bổ vào dự án</td>
                        </tr>
                      );
                      const mo = !!moDuAn[x.code];
                      return (
                        <React.Fragment key={x.code + i}>
                          <tr className="border-b border-slate-200 hover:bg-slate-100 cursor-pointer" onClick={() => setMoDuAn(m => ({ ...m, [x.code]: !mo }))}>
                            <td className="px-4 py-2.5 text-slate-400">{mo ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                            <td className={`px-4 py-2.5 text-[11px] font-black ${laTrungTam(x.code) ? 'text-slate-600' : 'text-indigo-700'}`}>{x.code}</td>
                            <td className="px-4 py-2.5 text-xs text-slate-600">{x.name}</td>
                            <td className="px-4 py-2.5 text-xs text-right text-slate-700">
                              {(() => { const g = duAn.find(p => p.code === x.code)?.giaTriHD || 0; return g ? <>{tienVN(g)}<div className="text-[10px] text-slate-500">còn thu {tienVN(Math.max(0, g - x.dt))}</div></> : '—'; })()}
                            </td>
                            <td className="px-4 py-2.5 text-xs text-right font-bold text-emerald-700">{tienVN(x.dt)}</td>
                            <td className="px-4 py-2.5 text-xs text-right text-slate-700">{tienVN(x.nvl)}</td>
                            <td className="px-4 py-2.5 text-xs text-right text-slate-700">{tienVN(x.khac)}</td>
                            <td className={`px-4 py-2.5 text-xs text-right font-black ${x.ln >= 0 ? 'text-indigo-700' : 'text-rose-700'}`}>{tienVN(x.ln)}</td>
                            <td className="px-4 py-2.5 text-xs text-right font-black text-slate-700">{x.dt > 0 ? `${x.tyLe.toFixed(1)}%` : '—'}</td>
                          </tr>
                          {mo && (
                            <tr className="bg-slate-100 border-b border-slate-200">
                              <td />
                              <td colSpan={8} className="px-4 py-2">
                                <div className="flex flex-wrap gap-1.5">
                                  {[...x.ma.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => {
                                    const km = timKhoanMuc(c);
                                    return (
                                      <span key={c} className={`text-[10px] bg-white rounded-lg px-2 py-1 ${km?.loai === 'thu' ? 'text-emerald-700' : 'text-slate-700'}`}>
                                        <b>{c}</b> {km?.name} · {tienVN(v)} đ
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-200">
                      <td colSpan={3} className="px-4 py-3 text-[10px] font-black text-slate-600 uppercase tracking-widest">Cộng (chỉ khoản vào KQKD)</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-slate-800">{tienVN(theoDuAn.duAn.reduce((a, x) => a + (duAn.find(p => p.code === x.code)?.giaTriHD || 0), 0))}</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-emerald-700">{tienVN(tongDuAn.dt)}</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-slate-800">{tienVN(tongDuAn.nvl)}</td>
                      <td className="px-4 py-3 text-sm text-right font-black text-slate-800">{tienVN(tongDuAn.khac)}</td>
                      <td className={`px-4 py-3 text-sm text-right font-black ${tongDuAn.dt - tongDuAn.nvl - tongDuAn.khac >= 0 ? 'text-indigo-700' : 'text-rose-700'}`}>{tienVN(tongDuAn.dt - tongDuAn.nvl - tongDuAn.khac)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : (
            <>
              <div className={the}>
                {tieuDe('Lưu chuyển tiền theo tài khoản', `Năm ${nam} · ${tuLC.split('-').reverse().join('/')} – ${denLC.split('-').reverse().join('/')} · không gồm bút toán BT`)}
                <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-3 text-xs flex-wrap" data-so-du-dau-lc>
                  <span className="text-slate-600">Số dư tiền đầu kỳ{locTK ? ` (${locTK})` : ''}</span>
                  <b className="text-slate-800">{tienVN(Math.round(soDuDau))} đ</b>
                  <span className="text-[11px] text-slate-500">
                    {locDuAn ? 'Đang lọc theo dự án — không tính số dư tiền.'
                      : daNhapSoDu(cfgNam) ? `= số dư đầu năm ${nam} nhập tay${tuLC > kyLC.tuNgay ? ` + phát sinh từ 01/01 tới trước ${tuLC.split('-').reverse().join('/')}` : ''}`
                      : `Năm ${nam} chưa khai báo số dư đầu kỳ.`}
                  </span>
                  {!locDuAn && <button onClick={() => setMoNamTC(true)} className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer">{daNhapSoDu(cfgNam) ? 'Sửa số dư đầu kỳ' : 'Nhập số dư đầu kỳ'}</button>}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[900px]">
                    <thead className="bg-white border-b border-slate-200">
                      <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        <th className="px-4 py-2 w-32">Tháng</th>
                        <th className="px-4 py-2 text-right">Thu vào</th>
                        <th className="px-4 py-2 text-right">Chi ra</th>
                        <th className="px-4 py-2 text-right">Thuần</th>
                        {TAI_KHOAN_TIEN.map(t => <th key={t.code} className="px-4 py-2 text-right">{t.code}</th>)}
                        {coTKTrong && <th className="px-4 py-2 text-right">Chưa gắn TK</th>}
                        <th className="px-4 py-2 text-right">Số dư luỹ kế</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-slate-200 bg-slate-100" data-dong-dau-ky>
                        <td className="px-4 py-2 text-[10px] font-black text-slate-600 uppercase tracking-widest" colSpan={4}>Số dư đầu kỳ</td>
                        {TAI_KHOAN_TIEN.map(k => <td key={k.code} className="px-4 py-2 text-xs text-right font-bold">{oSo(so(dauKyTK[k.code]), true)}</td>)}
                        {coTKTrong && <td />}
                        <td className="px-4 py-2 text-xs text-right font-black text-slate-800">{tienVN(Math.round(soDuDau))}</td>
                      </tr>
                      {luuChuyen.map(t => (
                        <tr key={t.thang} className="border-b border-slate-200 last:border-0 hover:bg-slate-100">
                          <td className="px-4 py-2.5 text-xs font-bold text-slate-700">{tenThang(t.thang)}</td>
                          <td className="px-4 py-2.5 text-xs text-right font-bold text-emerald-700">{tienVN(t.thu)}</td>
                          <td className="px-4 py-2.5 text-xs text-right font-bold text-rose-700">{tienVN(t.chi)}</td>
                          <td className={`px-4 py-2.5 text-xs text-right font-black ${t.thuan >= 0 ? 'text-indigo-700' : 'text-rose-700'}`}>{tienVN(t.thuan)}</td>
                          {TAI_KHOAN_TIEN.map(k => <td key={k.code} className="px-4 py-2.5 text-xs text-right">{oSo(t.tk[k.code] || 0)}</td>)}
                          {coTKTrong && <td className="px-4 py-2.5 text-xs text-right">{oSo(t.tk['?'] || 0)}</td>}
                          <td className={`px-4 py-2.5 text-xs text-right font-black ${t.luyKe >= 0 ? 'text-slate-800' : 'text-rose-700'}`}>{tienVN(t.luyKe)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-200" data-dong-cuoi-ky>
                        <td className="px-4 py-3 text-[10px] font-black text-slate-600 uppercase tracking-widest" colSpan={4}>Số dư cuối kỳ</td>
                        {TAI_KHOAN_TIEN.map(k => <td key={k.code} className="px-4 py-3 text-xs text-right font-black">{oSo(cuoiKyTK(k.code), true)}</td>)}
                        {coTKTrong && <td className="px-4 py-3 text-xs text-right">{oSo(cuoiKyTK('?'))}</td>}
                        <td className="px-4 py-3 text-sm text-right font-black text-indigo-700">{tienVN(Math.round(luuChuyen.length ? luuChuyen[luuChuyen.length - 1].luyKe : soDuDau))}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
              {ngoaiKQKD.length > 0 && (
                <div className={the}>
                  {tieuDe('Dòng tiền ngoài KQKD trong kỳ', 'Góp vốn, mua TSCĐ, ký quỹ, tạm ứng, vay, nộp thuế')}
                  <table className="w-full text-left border-collapse">
                    <tbody>
                      {ngoaiKQKD.map(({ km, v }) => (
                        <tr key={km.code} className="border-b border-slate-200 last:border-0">
                          <td className="px-4 py-2 text-[11px] font-black text-slate-600 w-24">{km.code}</td>
                          <td className="px-4 py-2 text-xs text-slate-700">{km.name}<span className="text-[10px] text-slate-500"> · {km.nhom}</span></td>
                          <td className="px-4 py-2 text-xs text-right font-bold w-40">{oSo(v)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}

      <p className="text-[10px] text-slate-400">
        Số liệu cộng từ Sổ Thu Chi theo {KHOAN_MUC.filter(k => k.maSo).length} mã vào KQKD và {KHOAN_MUC.filter(k => !k.maSo).length} mã dòng tiền ngoài KQKD.
        Mua TSCĐ không vào chi phí — chi phí là khấu hao (SX06, QL13) ghi bằng bút toán BT. Thông số thuế lưu theo năm; các quy định thuế cần kế toán xác nhận trước khi nộp tờ khai.
      </p>
    </div>
  );
};

export default FinancialReportScreen;
