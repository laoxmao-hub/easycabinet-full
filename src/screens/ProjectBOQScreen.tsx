/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Download, Layers, Loader2, LockKeyhole, Plus, Sigma, Trash2, Upload, Wallet, Wrench, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { db } from '../lib/firebase';
import { BO_PHAN, capCuaMa, chuanBoPhan, maBOQDayDu, maChaCua, maWbsKeTiep, sapXepWbs, tienVN, timBoPhan, vietTatCongViec } from '../lib/projectCodes';
import { dichNgamDoc } from '../lib/tuDongDich';
import { chupBOQKhiChotWBS, vaiTroNhanBOQKeHoach } from '../lib/boqNhaMayKT';
import { chuanPhanBo, docPhanBo, dongBoPhanRa, ghiPhanBo, MAU_PHAN_BO, NHAN_PHAN_BO, TEN_PHAN_BO, type KetQuaDongBo } from '../lib/phanBoWBS';
import { NHOM_SCOPE, type NhomScope } from '../lib/scopeLines';
import BangNganSachWBS from '../components/BangNganSachWBS';
import { boTinhBOQ, chuanHoaNhap, docSo, dongCanCapNhat, hienCT, raExcel, tuExcel, type TruongCT } from '../lib/congThucBOQ';

interface DongBOQ {
  id: string;
  projectCode: string;
  code: string;          // mã WBS: 01, 01.01, 01.01.01
  name: string;
  /** Nhóm công việc (VD Tủ bếp, Phụ kiện) — nhập tự do, dùng để gom và lọc */
  nhom?: string;
  /** Bộ môn (VD Mộc, Sơn, Lắp đặt) — nhập tự do, dùng để gom và lọc */
  boMon?: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
  tat?: string;          // viết tắt nội dung công việc trong mã hạng mục
  boPhan?: string;       // bộ phận chịu trách nhiệm
  ghiChu?: string;
  createdByName?: string;
  /** Hàng bù / sửa lỗi: không tính giá (đơn giá 0, không cộng vào giá trị BOQ), vẫn cần khối lượng + bộ phận để chốt WBS */
  hangBu?: boolean;
  lyDoBu?: string;
  /** Công thức Excel của ô Khối lượng / Đơn giá (không có "="), tham chiếu dòng khác dạng {01.02.KL} */
  ctKL?: string;
  ctDG?: string;
  /** Phân bổ: VT · NC · DGC · GK — mục Công trường tự sinh dòng phân rã ở Scope thi công */
  phanBo?: NhomScope[];
}

/** Cột Khối lượng / Đơn giá / Thành tiền trong file xuất và form mẫu (G, H, I) */
const COT_CT: Record<TruongCT, number> = { KL: 6, DG: 7, TT: 8 };

/** Chọn phân bổ VT · NC · DGC · GK (chọn nhiều) */
const OPhanBo: React.FC<{ ds?: NhomScope[]; congTruong: boolean; disabled?: boolean; ma: string; lon?: boolean; onDoi: (v: NhomScope[]) => void }> = ({ ds, congTruong, disabled, ma, lon, onDoi }) => {
  const dang = chuanPhanBo(ds);
  return (
    <div className="flex flex-wrap gap-1" data-phan-bo={ma}
      title={congTruong ? 'Mỗi nhóm chọn tự sinh một dòng phân rã ở Scope thi công' : 'Phân rã tự động chỉ áp dụng cho mục phân bổ Công trường'}>
      {NHOM_SCOPE.map(n => {
        const bat = dang.includes(n);
        return (
          <button key={n} type="button" disabled={disabled} data-pb={n} aria-pressed={bat} title={TEN_PHAN_BO[n]}
            onClick={() => onDoi(bat ? dang.filter(x => x !== n) : chuanPhanBo([...dang, n]))}
            className={`${lon ? 'px-3 py-2 text-[11px]' : 'px-1.5 py-0.5 text-[10px]'} rounded-lg font-black border cursor-pointer disabled:cursor-not-allowed transition-colors ${
              bat ? (congTruong ? MAU_PHAN_BO[n] : 'bg-slate-300 text-slate-600 border-slate-300') : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-100'}`}>
            {NHAN_PHAN_BO[n]}
          </button>
        );
      })}
    </div>
  );
};

/** Ô số nhận cả công thức: gõ "=2,4*0,6*12" hoặc "={01.01.KL}*2"; đang có công thức thì hiện biểu tượng Σ */
const OSoCT: React.FC<{ so?: number; ct?: string; disabled?: boolean; loi?: string; onLuu: (nhap: string) => void; ten: string; ma: string }> = ({ so, ct, disabled, loi, onLuu, ten, ma }) => {
  const [sua, setSua] = useState<string | null>(null);
  const hien = so ? so.toLocaleString('vi-VN', { maximumFractionDigits: 6 }) : '';
  const goiY = ct ? `Công thức: ${hienCT(ct)}${loi ? ` — ${loi}` : ''}` : 'Gõ số, hoặc công thức bắt đầu bằng "=" (VD =2,4*0,6*12; tham chiếu dòng khác: {01.01.KL})';
  return (
    <div className="relative flex items-center">
      {ct && sua === null && (
        <Sigma size={10} className={`absolute left-1 shrink-0 ${loi ? 'text-rose-600' : 'text-violet-600'}`} aria-label="Có công thức" />
      )}
      <input value={sua ?? hien} disabled={disabled} title={goiY} data-o-ct={`${ma}:${ten}`} data-ct={ct || ''}
        onFocus={() => setSua(ct ? hienCT(ct) : so ? String(so) : '')}
        onChange={e => setSua(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { e.preventDefault(); setSua(null); (e.target as HTMLInputElement).blur(); } }}
        onBlur={() => { const v = sua; setSua(null); if (v !== null) onLuu(v); }}
        className={`w-full px-2 py-1 border border-transparent hover:border-slate-200 focus:border-indigo-600 rounded text-xs outline-none bg-transparent text-right ${ct ? 'pl-4 text-violet-700 font-bold' : 'text-slate-700'} ${loi ? 'text-rose-700' : ''}`} />
    </div>
  );
};

/** Tiêu đề cột Excel BOQ — dùng chung cho xuất file và form mẫu */
const TIEU_DE_BOQ = ['Mã WBS', 'Mã hạng mục', 'Nhóm', 'Bộ môn', 'Tên công việc', 'ĐVT', 'Khối lượng', 'Đơn giá', 'Thành tiền', 'Bộ phận', 'Phân bổ', 'Ghi chú', 'Hàng bù/sửa lỗi'];

/** Tìm vị trí từng cột theo tên tiêu đề (không phân biệt hoa thường), -1 nếu file không có cột đó */
function viTriCotBOQ(tieuDe: any[]) {
  const t = tieuDe.map(c => String(c || '').trim().toLowerCase());
  const tim = (re: RegExp) => t.findIndex(c => re.test(c));
  return {
    code: tim(/^mã wbs/),
    maHM: tim(/^mã hạng mục/),
    nhom: tim(/^nhóm/),
    boMon: tim(/^bộ môn/),
    name: tim(/^tên công việc/),
    unit: tim(/^đvt/),
    quantity: tim(/^khối lượng/),
    unitPrice: tim(/^đơn giá/),
    thanhTien: tim(/^thành tiền/),
    boPhan: tim(/^bộ phận/),
    phanBo: tim(/^phân bổ/),
    ghiChu: tim(/^ghi chú/),
    hangBu: tim(/^hàng bù/),
  };
}

const ProjectBOQScreen: React.FC<{ duAnCoDinh?: string }> = ({ duAnCoDinh }) => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  // Lập / sửa WBS: QLDA (hệ cũ mod_x1, mod_x2), admin và Chỉ huy trưởng
  const quyenSua = roles.some(r => ['admin', 'mod_x1', 'mod_x2', 'project_manager', 'project_lead', 'site_commander'].includes(r));
  const quyen = useQuyen();
  // Chốt theo ma trận phê duyệt; mở khoá với người hệ cũ vẫn chỉ admin như trước
  const quyenChot = quyen.duocDuyet('chot_wbs');
  const canApprove = quyen.heMoi ? quyenChot : roles.includes('admin');

  const [ds, setDs] = useState<DongBOQ[]>([]);
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [maDuAn, setMaDuAn] = useState('');
  const [loading, setLoading] = useState(true);
  const [dong, setDong] = useState<Set<string>>(new Set());
  const [locBoPhan, setLocBoPhan] = useState('');
  /** Xem BOQ dạng kiểm soát ngân sách theo mục WBS */
  const [xemNS, setXemNS] = useState(false);
  /** Dự án đã chốt WBS thì khoá bảng, không cho sửa thêm */
  const [daChot, setDaChot] = useState<{ boi: string; luc: string } | null>(null);
  const canEdit = quyenSua && !daChot;

  const [showForm, setShowForm] = useState(false);
  const [maCha, setMaCha] = useState('');
  const [form, setForm] = useState({ nhom: '', boMon: '', name: '', unit: '', klTxt: '', dgTxt: '', boPhan: '', phanBo: [] as NhomScope[], ghiChu: '', hangBu: false, lyDoBu: '' });
  const [dangLuu, setDangLuu] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        const dsDA = snap.docs.map(d => d.data() as any).filter(d => d.projectCode)
          .map(d => ({ code: d.projectCode, name: d.projectName || '' }));
        setDuAn(dsDA);
        setMaDuAn(prev => duAnCoDinh || prev || dsDA[0]?.code || '');
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  /** Theo dõi trạng thái chốt WBS lưu trên hồ sơ dự án */
  useEffect(() => {
    if (!maDuAn) { setDaChot(null); return; }
    const unsub = onSnapshot(
      query(collection(db, 'projectConfigs'), where('projectCode', '==', maDuAn)),
      snap => {
        const d = snap.docs[0]?.data() as any;
        setDaChot(d?.wbsChotBoi ? { boi: d.wbsChotBoi, luc: d.wbsChotLuc || '' } : null);
      },
      err => console.error('Lỗi tải trạng thái WBS:', err)
    );
    return () => unsub();
  }, [maDuAn]);

  useEffect(() => {
    if (!maDuAn) { setDs([]); setLoading(false); return; }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'projectBOQ'), where('projectCode', '==', maDuAn)),
      snap => { setDs(snap.docs.map(d => { const x = d.data() as any; return { id: d.id, ...x, boPhan: chuanBoPhan(x.boPhan) }; })); setLoading(false); },
      err => { console.error('Lỗi tải BOQ:', err); setLoading(false); }
    );
    return () => unsub();
  }, [maDuAn]);

  const dsSapXep = useMemo(() => sapXepWbs(ds), [ds]);

  /** Các nhóm đã dùng trong BOQ, gợi ý khi nhập để tránh gõ lệch tên */
  const dsNhom = useMemo(
    () => Array.from(new Set(ds.map(d => (d.nhom || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi')),
    [ds]
  );
  const dsBoMon = useMemo(
    () => Array.from(new Set(ds.map(d => (d.boMon || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi')),
    [ds]
  );

  /** Mã nào có con thì mới cho thu gọn */
  const coCon = useMemo(() => {
    const s = new Set<string>();
    ds.forEach(d => { const cha = maChaCua(d.code); if (cha) s.add(cha); });
    return s;
  }, [ds]);

  /** Ẩn dòng nếu một trong các cấp cha đang thu gọn */
  const bidAn = (code: string) => {
    let cha = maChaCua(code);
    while (cha) {
      if (dong.has(cha)) return true;
      cha = maChaCua(cha);
    }
    return false;
  };

  const dsHienThi = useMemo(
    () => dsSapXep.filter(d => !bidAn(d.code) && (!locBoPhan || d.boPhan === locBoPhan)),
    [dsSapXep, dong, locBoPhan]
  );

  /**
   * Thành tiền của một mục: mục cha lấy tổng các mục con,
   * mục lá lấy khối lượng nhân đơn giá.
   */
  const thanhTien = (d: DongBOQ): number => {
    const con = ds.filter(x => maChaCua(x.code) === d.code);
    if (con.length > 0) return con.reduce((a, b) => a + thanhTien(b), 0);
    return d.hangBu ? 0 : (d.quantity || 0) * (d.unitPrice || 0);
  };

  const tongBOQ = useMemo(
    () => ds.filter(d => capCuaMa(d.code) === 1).reduce((a, b) => a + thanhTien(b), 0),
    [ds]
  );

  /** Giá trị phân bổ theo từng bộ phận, chỉ tính mục lá để không cộng trùng */
  const theoBoPhan = useMemo(() => {
    const m = new Map<string, number>();
    ds.forEach(d => {
      const laLa = !ds.some(x => maChaCua(x.code) === d.code);
      if (!laLa || !d.boPhan || d.hangBu) return;
      m.set(d.boPhan, (m.get(d.boPhan) || 0) + (d.quantity || 0) * (d.unitPrice || 0));
    });
    return m;
  }, [ds]);

  /** Các mục lá còn thiếu thông tin thì chưa chốt WBS được */
  const thieuSot = useMemo(() => {
    const la = ds.filter(d => !ds.some(x => maChaCua(x.code) === d.code));
    // Hàng bù / sửa lỗi bỏ qua đơn giá
    return la.filter(d => !d.boPhan || !(d.quantity > 0) || (!d.hangBu && !(d.unitPrice > 0)));
  }, [ds]);
  /**
   * Hàng bù / sửa lỗi: đếm mục lá và biết mục nào (lá hoặc cha) có toàn mục lá là hàng bù.
   * Gom một lượt theo tiền tố mã WBS, dùng chung cho cả bảng thay vì quét lại ở mỗi dòng.
   */
  const { soHangBu, laHangBu } = useMemo(() => {
    const maCoCon = new Set(ds.map(d => maChaCua(d.code)));
    const dem = new Map<string, { tong: number; bu: number }>();
    let so = 0;
    ds.forEach(d => {
      if (maCoCon.has(d.code)) return; // mục cha: tính qua các mục lá bên dưới
      if (d.hangBu) so++;
      const phan = d.code.split('.');
      for (let i = 1; i <= phan.length; i++) {
        const ma = phan.slice(0, i).join('.');
        const o = dem.get(ma) || { tong: 0, bu: 0 };
        o.tong++;
        if (d.hangBu) o.bu++;
        dem.set(ma, o);
      }
    });
    return {
      soHangBu: so,
      laHangBu: (ma: string) => {
        const o = dem.get(ma);
        return !!o && o.bu === o.tong;
      },
    };
  }, [ds]);

  /** Đầu mục lá phân bổ Nhà máy — căn cứ để Kế hoạch lập lệnh sản xuất */
  const mucNhaMay = useMemo(() => ds.filter(d => chuanBoPhan(d.boPhan) === 'nha_may' && !ds.some(x => maChaCua(x.code) === d.code)), [ds]);
  const soMucNhaMay = mucNhaMay.length;
  const giaTriNhaMay = theoBoPhan.get('nha_may') || 0;

  const chotWbs = async () => {
    if (ds.length === 0) return showError('Chưa có đầu mục nào trong BOQ.', 'BOQ rỗng');
    if (thieuSot.length > 0) {
      return showError(
        `Còn ${thieuSot.length} mục chưa đủ khối lượng, đơn giá hoặc bộ phận: ${thieuSot.slice(0, 5).map(d => d.code).join(', ')}` +
        `${thieuSot.length > 5 ? '…' : ''}. Bổ sung xong mới chốt được (mục hàng bù / sửa lỗi không cần đơn giá).`,
        'WBS chưa hoàn tất'
      );
    }
    showConfirm({
      title: 'Chốt WBS dự án',
      message:
        `Chốt WBS cho ${maDuAn} với ${ds.length} đầu mục, tổng ${tienVN(tongBOQ)} đ?` +
        `${soHangBu ? ` Trong đó ${soHangBu} mục hàng bù / sửa lỗi không tính giá.` : ''}\n` +
        (soMucNhaMay
          ? `Chốt xong BOQ bị khoá và hệ thống gửi thông báo cho Kế hoạch: ${soMucNhaMay} đầu mục Nhà máy cần lập lệnh sản xuất. Kế hoạch lập lệnh thủ công sau khi nhận thông báo.`
          : 'Chốt xong BOQ bị khoá. Dự án không có đầu mục Nhà máy nên không cần lệnh sản xuất.'),
      onConfirm: async () => {
        try {
          const snap = await getDocs(query(collection(db, 'projectConfigs'), where('projectCode', '==', maDuAn)));
          if (snap.empty) return showError('Không tìm thấy hồ sơ dự án.', 'Thiếu dữ liệu');
          const nguoi = userProfile?.ten_that || user?.displayName || '';
          const homNay = new Date().toLocaleDateString('vi-VN');
          // Chốt WBS không tự lên lệnh sản xuất: gửi thông báo cho Kế hoạch, Kế hoạch lập lệnh thủ công ở Lệnh Sản Xuất
          const hs = snap.docs[0].data() as any;
          const thongBao = soMucNhaMay ? { luc: new Date().toLocaleString('vi-VN'), boi: nguoi, soDauMuc: soMucNhaMay, giaTri: giaTriNhaMay } : null;
          await updateDoc(snap.docs[0].ref, { wbsChotBoi: nguoi, wbsChotLuc: homNay, thongBaoLenhSX: thongBao, khongCanLenhSX: !soMucNhaMay });
          // BOQ Nhà máy cho Kỹ thuật: so với lần chốt trước, đổi thì báo Kỹ thuật bổ sung hồ sơ
          const soDoiKT = await chupBOQKhiChotWBS(snap.docs[0].ref, hs, maDuAn, ds, nguoi).catch(e => { console.error('Lỗi ghi BOQ cho Kỹ thuật:', e); return 0; });
          if (thongBao) {
            const daCoLenh = !!hs.donHangSXLuc;
            await addDoc(collection(db, 'notifications'), {
              type: daCoLenh && soDoiKT ? 'warning' : 'info',
              title: daCoLenh ? `${maDuAn} đã cập nhật BOQ Nhà máy — rà lại lệnh sản xuất` : `${maDuAn} đã chốt WBS — lập lệnh sản xuất`,
              content: `${nguoi} ${daCoLenh ? 'cập nhật lại' : 'đã chốt'} WBS dự án ${maDuAn}${hs.projectName ? ` (${hs.projectName})` : ''}: ${soMucNhaMay} đầu mục Nhà máy, giá trị ${tienVN(giaTriNhaMay)} đ.`
                + (soDoiKT ? ` BOQ Nhà máy thay đổi ${soDoiKT} đầu mục so với bản trước.` : '')
                + (daCoLenh ? ' Kế hoạch rà lại lệnh sản xuất đã tạo ở Lệnh Sản Xuất.' : ' Kế hoạch lập lệnh sản xuất thủ công ở Lệnh Sản Xuất.'),
              targetRoles: vaiTroNhanBOQKeHoach(), targetUsers: [], readBy: [],
              linkTo: 'production-orders', createdAt: serverTimestamp(),
            }).catch(() => {});
          }
          showSuccess((soMucNhaMay
            ? `Đã chốt WBS cho ${maDuAn} và gửi thông báo cho Kế hoạch lập lệnh sản xuất.`
            : `Đã chốt WBS cho ${maDuAn}. Không có đầu mục Nhà máy nên không cần lệnh sản xuất.`)
            + (soDoiKT ? ` BOQ Nhà máy thay đổi ${soDoiKT} đầu mục — đã báo Kỹ thuật bổ sung hồ sơ.` : ''));
        } catch (err) {
          console.error('Lỗi chốt WBS:', err);
          showError('Không chốt được. Vui lòng thử lại.');
        }
      },
    });
  };

  const moChot = () => showConfirm({
    title: 'Mở khoá WBS',
    message: `Mở lại BOQ của ${maDuAn} để chỉnh sửa? Lệnh sản xuất đã tạo không bị ảnh hưởng. Nếu chưa có lệnh, thông báo gửi Kế hoạch được rút lại cho tới khi chốt WBS lần nữa. Chốt lại xong, đầu mục Nhà máy nào thay đổi sẽ được báo Kỹ thuật để bổ sung hồ sơ.`,
    onConfirm: async () => {
      try {
        const snap = await getDocs(query(collection(db, 'projectConfigs'), where('projectCode', '==', maDuAn)));
        if (snap.empty) return;
        // Chưa có lệnh thì rút thông báo: chốt lại sẽ gửi thông báo mới cho Kế hoạch
        const daCoLenh = !!(snap.docs[0].data() as any).donHangSXLuc;
        await updateDoc(snap.docs[0].ref, { wbsChotBoi: '', wbsChotLuc: '', ...(daCoLenh ? {} : { thongBaoLenhSX: null, khongCanLenhSX: false }) });
        showSuccess(`Đã mở khoá BOQ của ${maDuAn}.`);
      } catch (err) {
        console.error('Lỗi mở khoá:', err);
        showError('Không mở khoá được.');
      }
    },
  });

  /** Thêm mục; mục con của mục hàng bù mặc định cũng là hàng bù */
  const moThem = (cha: string, hangBu?: boolean) => {
    setMaCha(cha);
    const mucCha = cha ? ds.find(d => d.code === cha) : undefined;
    setForm({ nhom: mucCha?.nhom || '', boMon: mucCha?.boMon || '', name: '', unit: '', klTxt: '', dgTxt: '', boPhan: '', phanBo: [], ghiChu: '', hangBu: hangBu ?? (!!cha && laHangBu(cha)), lyDoBu: '' });
    setShowForm(true);
  };
  /** Bật / tắt hàng bù cho một mục — mục cha áp cho toàn bộ mục con, bật thì xoá đơn giá */
  const doiHangBu = (d: DongBOQ) => {
    const bat = !laHangBu(d.code);
    const ds2 = ds.filter(x => x.code === d.code || x.code.startsWith(`${d.code}.`));
    const ghi = async () => {
      try {
        const b = writeBatch(db);
        ds2.forEach(x => b.update(doc(db, 'projectBOQ', x.id), bat ? { hangBu: true, unitPrice: 0, ctDG: '' } : { hangBu: false }));
        await b.commit();
        showSuccess(bat
          ? `Đã đánh dấu ${d.code} là hàng bù / sửa lỗi${ds2.length > 1 ? ` (${ds2.length} mục)` : ''} — không cần đơn giá khi chốt WBS.`
          : `Đã bỏ đánh dấu hàng bù cho ${d.code} — cần nhập đơn giá trước khi chốt WBS.`);
      } catch (err) {
        console.error('Lỗi cập nhật hàng bù:', err);
        showError('Không lưu được thay đổi.');
      }
    };
    // Bật cho mục cha đang có mục con tính giá sẽ xoá đơn giá của cả cụm → hỏi trước
    if (bat && ds2.length > 1 && ds2.some(x => !x.hangBu && (x.unitPrice || 0) > 0)) {
      return showConfirm({
        title: 'Đánh dấu hàng bù / sửa lỗi',
        message: `${d.code} gồm ${ds2.length} mục, trong đó có mục đang tính giá. Đánh dấu hàng bù sẽ xoá đơn giá của cả ${ds2.length} mục và không cộng vào giá trị BOQ. Tiếp tục?`,
        onConfirm: ghi,
      });
    }
    ghi();
  };

  const luu = async () => {
    if (!form.name.trim()) return showError('Nhập tên đầu mục công việc.', 'Thiếu tên');
    const kl = docNhap(form.klTxt);
    const dg = form.hangBu ? { so: 0, ct: '' } : docNhap(form.dgTxt);
    if ('loi' in kl) return showError(`Khối lượng: ${kl.loi}`, 'Công thức chưa đúng');
    if ('loi' in dg) return showError(`Đơn giá: ${dg.loi}`, 'Công thức chưa đúng');
    setDangLuu(true);
    try {
      const ma = maWbsKeTiep(maCha, ds.map(d => d.code));
      dichNgamDoc('projectBOQ', { nhom: form.nhom.trim(), boMon: form.boMon.trim(), name: form.name.trim(), unit: (form as any).unit });
      await addDoc(collection(db, 'projectBOQ'), {
        projectCode: maDuAn,
        code: ma,
        nhom: form.nhom.trim(),
        boMon: form.boMon.trim(),
        name: form.name.trim(),
        tat: vietTatCongViec(form.name.trim()),
        unit: form.unit.trim(),
        quantity: kl.so,
        unitPrice: form.hangBu ? 0 : dg.so,
        ctKL: kl.ct,
        ctDG: form.hangBu ? '' : dg.ct,
        boPhan: form.boPhan,
        phanBo: chuanPhanBo(form.phanBo),
        ghiChu: form.ghiChu.trim(),
        hangBu: form.hangBu,
        lyDoBu: form.hangBu ? form.lyDoBu.trim() : '',
        createdAt: serverTimestamp(),
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess(`Đã thêm ${form.hangBu ? 'mục hàng bù / sửa lỗi' : 'mục'} ${ma} — ${form.name.trim()}.`);
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu BOQ:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /** Đọc ô Khối lượng / Đơn giá: số, hoặc công thức "=..." tính trên nền bảng hiện tại */
  const docNhap = (nhap: string, dsNen: DongBOQ[] = ds): { so: number; ct: string } | { loi: string } => {
    const t = String(nhap || '').trim();
    if (!t.startsWith('=')) {
      const so = docSo(t);
      return Number.isFinite(so) ? { so, ct: '' } : { loi: `"${t}" không phải số` };
    }
    const ct = chuanHoaNhap(t);
    if (!ct) return { so: 0, ct: '' };
    try { return { so: boTinhBOQ(dsNen).tinh(ct), ct }; } catch (e: any) { return { loi: e?.message || 'Công thức sai' }; }
  };

  /** Lưu ô Khối lượng / Đơn giá trên bảng, rồi tính lại các dòng có công thức tham chiếu tới dòng này */
  const luuSo = async (d: DongBOQ, truong: 'quantity' | 'unitPrice', nhap: string) => {
    const kCT = truong === 'quantity' ? 'ctKL' : 'ctDG';
    const kq = docNhap(nhap);
    if ('loi' in kq) return showError(`${d.code} — ${kq.loi}. Công thức giữ như cũ.`, 'Công thức chưa đúng');
    if (kq.so === (Number(d[truong]) || 0) && kq.ct === (d[kCT] || '')) return;
    const dsMoi = ds.map(x => (x.id === d.id ? { ...x, [truong]: kq.so, [kCT]: kq.ct } : x));
    // Công thức tự tham chiếu / vòng lặp
    const thu = boTinhBOQ(dsMoi).ketQua().get(d.id);
    const loi = truong === 'quantity' ? thu?.loiKL : thu?.loiDG;
    if (loi) return showError(`${d.code} — ${loi}.`, 'Công thức chưa đúng');
    try {
      const b = writeBatch(db);
      b.update(doc(db, 'projectBOQ', d.id), { [truong]: kq.so, [kCT]: kq.ct });
      const lai = dongCanCapNhat(dsMoi).filter(x => x.d.id !== d.id);
      lai.forEach(x => b.update(doc(db, 'projectBOQ', x.d.id!), { quantity: x.quantity, unitPrice: x.unitPrice }));
      await b.commit();
      if (lai.length) showSuccess(`Đã tính lại ${lai.length} mục có công thức tham chiếu tới ${d.code}.`);
    } catch (err) {
      console.error('Lỗi cập nhật:', err);
      showError('Không lưu được thay đổi.');
    }
  };

  /** Kết quả công thức từng dòng (để báo lỗi tham chiếu, VD dòng được tham chiếu đã xoá) */
  const ketQuaCT = useMemo(() => (ds.some(d => d.ctKL || d.ctDG) ? boTinhBOQ(ds).ketQua() : new Map()), [ds]);

  /** Sửa nhanh ngay trên bảng */
  const suaO = async (d: DongBOQ, truong: string, giaTri: any) => {
    try {
      // Đổi tên công việc thì mã viết tắt sinh lại theo, trừ khi người dùng tự đặt
      const kem = truong === 'name' && (!d.tat || d.tat === vietTatCongViec(d.name))
        ? { tat: vietTatCongViec(String(giaTri)) } : {};
      await updateDoc(doc(db, 'projectBOQ', d.id), { [truong]: giaTri, ...kem });
      dichNgamDoc('projectBOQ', { [truong]: giaTri });
    } catch (err) {
      console.error('Lỗi cập nhật:', err);
      showError('Không lưu được thay đổi.');
    }
  };

  /** Phân bổ không đổi giá / khối lượng nên sửa được cả khi WBS đã chốt */
  const suaPhanBo = async (d: DongBOQ, v: NhomScope[]) => {
    try { await updateDoc(doc(db, 'projectBOQ', d.id), { phanBo: chuanPhanBo(v) }); }
    catch (err) { console.error('Lỗi cập nhật phân bổ:', err); showError('Không lưu được phân bổ.'); }
  };

  /* Đồng bộ phân rã Scope thi công theo cột Phân bổ: chạy sau mỗi lần BOQ đổi (tên, ĐVT, KL, bộ phận, phân bổ…) */
  const [kqPhanRa, setKqPhanRa] = useState<(KetQuaDongBo & { luc: string }) | null>(null);
  const daDongBo = useRef('');
  const chuKyPB = useMemo(() => JSON.stringify(sapXepWbs(ds).map(d => [
    d.id, d.code, d.name, d.unit || '', Number(d.quantity) || 0, d.ghiChu || '', d.tat || '', d.boPhan || '', chuanPhanBo(d.phanBo),
  ])), [ds]);
  useEffect(() => {
    if (!maDuAn || loading || !quyenSua) return;
    const khoa = `${maDuAn}|${chuKyPB}`;
    if (daDongBo.current === khoa) return;
    // Lần đầu mở: chỉ đồng bộ khi dự án có dùng phân bổ
    if (!daDongBo.current.startsWith(`${maDuAn}|`) && !ds.some(d => chuanPhanBo(d.phanBo).length)) { daDongBo.current = khoa; return; }
    const t = setTimeout(async () => {
      daDongBo.current = khoa;
      try {
        const kq = await dongBoPhanRa(maDuAn, { uid: user?.uid, ten: userProfile?.ten_that || user?.displayName || '' });
        if (kq.them || kq.sua || kq.xoa || kq.khoa.length)
          setKqPhanRa({ ...kq, luc: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) });
      } catch (err) { console.error('Lỗi đồng bộ phân rã:', err); }
    }, 800);
    return () => clearTimeout(t);
  }, [maDuAn, chuKyPB, loading, quyenSua]); // eslint-disable-line react-hooks/exhaustive-deps

  const xoa = (d: DongBOQ) => {
    const con = ds.filter(x => x.code.startsWith(`${d.code}.`));
    showConfirm({
      title: 'Xoá đầu mục công việc',
      message: con.length > 0
        ? `Mục ${d.code} còn ${con.length} mục con bên dưới. Xoá mục này sẽ xoá luôn toàn bộ mục con. Tiếp tục?`
        : `Xoá mục ${d.code} — ${d.name}?`,
      onConfirm: async () => {
        try {
          const b = writeBatch(db);
          [d, ...con].forEach(x => b.delete(doc(db, 'projectBOQ', x.id)));
          await b.commit();
          showSuccess(`Đã xoá ${1 + con.length} mục.`);
        } catch (err) {
          console.error('Lỗi xoá:', err);
          showError('Không xoá được.');
        }
      },
    });
  };

  /** Xoá toàn bộ đầu mục BOQ của dự án — chỉ khi WBS chưa chốt. Chia lô vì mỗi batch Firestore tối đa 500 thao tác */
  const xoaTatCa = () => {
    if (ds.length === 0) return;
    showConfirm({
      title: 'Xoá tất cả đầu mục WBS',
      message:
        `Xoá toàn bộ ${ds.length} đầu mục BOQ của ${maDuAn} (tổng ${tienVN(tongBOQ)} đ)? ` +
        'Thao tác này không hoàn tác được. Nên bấm "Xuất Excel" để lưu bản sao trước khi xoá.',
      confirmLabel: 'Xoá tất cả',
      onConfirm: async () => {
        try {
          const LO = 450;
          for (let i = 0; i < ds.length; i += LO) {
            const b = writeBatch(db);
            ds.slice(i, i + LO).forEach(d => b.delete(doc(db, 'projectBOQ', d.id)));
            await b.commit();
          }
          setDong(new Set());
          showSuccess(`Đã xoá ${ds.length} đầu mục BOQ của ${maDuAn}.`);
        } catch (err) {
          console.error('Lỗi xoá tất cả BOQ:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  const xuatExcel = () => {
    const rows: any[][] = [
      ['BẢNG KHỐI LƯỢNG (BOQ)'],
      ['Dự án', `${maDuAn} — ${duAn.find(p => p.code === maDuAn)?.name || ''}`],
      ['Ngày xuất', new Date().toLocaleDateString('vi-VN')],
      [],
      TIEU_DE_BOQ,
      ...dsSapXep.map(d => [
        d.code,
        maBOQDayDu(maDuAn, d.code, d.tat || vietTatCongViec(d.name)),
        d.nhom || '',
        d.boMon || '',
        `${'    '.repeat(capCuaMa(d.code) - 1)}${d.name}`,
        d.unit || '',
        d.quantity || '',
        d.unitPrice || '',
        thanhTien(d),
        timBoPhan(d.boPhan)?.ten || '',
        ghiPhanBo(d.phanBo),
        d.ghiChu || '',
        d.hangBu ? `x${d.lyDoBu ? ` — ${d.lyDoBu}` : ''}` : '',
      ]),
      [],
      ['TỔNG CỘNG', '', '', '', '', '', '', '', tongBOQ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    // Giữ công thức: KL / ĐG theo công thức đã lưu, Thành tiền = KL × ĐG, mục cha = SUM mục con, tổng = SUM cấp 1
    const HANG_DAU = 6; // dòng Excel của mục đầu tiên (sau 4 dòng tiêu đề + hàng tên cột)
    const hangCua = new Map(dsSapXep.map((d, i) => [d.code, HANG_DAU + i]));
    const o = (cot: TruongCT, h: number) => `${'GHI'[COT_CT[cot] - 6]}${h}`;
    dsSapXep.forEach((d, i) => {
      const h = HANG_DAU + i;
      const con = dsSapXep.filter(x => maChaCua(x.code) === d.code);
      ([['KL', d.ctKL, d.quantity], ['DG', d.hangBu ? '' : d.ctDG, d.unitPrice]] as Array<[TruongCT, string | undefined, number | undefined]>).forEach(([t, ct, v]) => {
        if (!ct || con.length) return;
        const f = raExcel(ct, ma => hangCua.get(ma) ?? null, COT_CT);
        if (f) ws[o(t, h)] = { t: 'n', v: Number(v) || 0, f };
      });
      const tt = thanhTien(d);
      if (con.length) ws[o('TT', h)] = { t: 'n', v: tt, f: `SUM(${con.map(x => o('TT', hangCua.get(x.code)!)).join(',')})` };
      else if (!d.hangBu) ws[o('TT', h)] = { t: 'n', v: tt, f: `${o('KL', h)}*${o('DG', h)}` };
    });
    const hangTong = HANG_DAU + dsSapXep.length + 1;
    const cap1 = dsSapXep.filter(d => capCuaMa(d.code) === 1);
    if (cap1.length) ws[o('TT', hangTong)] = { t: 'n', v: tongBOQ, f: `SUM(${cap1.map(d => o('TT', hangCua.get(d.code)!)).join(',')})` };
    ws['!cols'] = [{ wch: 12 }, { wch: 26 }, { wch: 18 }, { wch: 16 }, { wch: 46 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 24 }, { wch: 22 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BOQ');
    XLSX.writeFile(wb, `BOQ-${maDuAn}.xlsx`);
  };

  /** Nhập BOQ từ file Excel: cột Mã WBS quyết định cấp, không cần nhập theo thứ tự */
  const nhapExcel = async (file: File | null) => {
    if (!file || !maDuAn) return;
    try {
      // Đọc kèm công thức (cellFormula) để giữ diễn giải khối lượng / đơn giá
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellFormula: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const vung = XLSX.utils.decode_range(ws['!ref'] || 'A1');
      const oCua = (sheet: any, h: number, c: number) => sheet?.[XLSX.utils.encode_cell({ r: h, c })];
      // Mỗi hàng giữ số hàng thật trong Excel (h) để dịch ô tham chiếu
      const rows: Array<any[] & { h?: number }> = [];
      for (let h = vung.s.r; h <= vung.e.r; h++) {
        const r: any[] & { h?: number } = [];
        for (let c = 0; c <= vung.e.c; c++) { const o = oCua(ws, h, c); r[c] = o && o.v != null ? o.v : ''; }
        r.h = h;
        rows.push(r);
      }
      const iTieuDe = rows.findIndex(r => r.some(c => /mã wbs/i.test(String(c))));
      if (iTieuDe < 0) return showError('Không thấy cột "Mã WBS" trong file. Tải form mẫu để đúng định dạng.', 'Sai định dạng');

      // "Mua hàng" (file cũ) → Công trường; scope chỉ còn Công trường và Nhà máy
      const tenBoPhan = (t: string) => (/^mua\s*hàng$/i.test(String(t).trim()) ? 'cong_truong' : BO_PHAN.find(b => b.ten.toLowerCase() === String(t).trim().toLowerCase())?.code || '');
      // Dò cột theo tên tiêu đề: file cũ chưa có cột Nhóm vẫn nhập đúng
      const cot = viTriCotBOQ(rows[iTieuDe]);
      if (cot.code < 0 || cot.name < 0) return showError('File thiếu cột "Mã WBS" hoặc "Tên công việc". Tải form mẫu để đúng định dạng.', 'Sai định dạng');
      const o = (r: any[], k: keyof typeof cot) => (cot[k] >= 0 ? r[cot[k]] : '');
      const dongDL = rows.slice(iTieuDe + 1)
        .filter(r => String(o(r, 'code') || '').trim() && String(o(r, 'name') || '').trim());

      // Công thức: ô G12 (Khối lượng của dòng WBS 01.02) → {01.02.KL}; ô ngoài bảng / sheet khác → lấy giá trị
      const maTheoHang = new Map<number, string>(dongDL.map(r => [r.h!, String(o(r, 'code')).trim()]));
      const truongTheoCot = new Map<number, TruongCT>();
      if (cot.quantity >= 0) truongTheoCot.set(cot.quantity, 'KL');
      if (cot.unitPrice >= 0) truongTheoCot.set(cot.unitPrice, 'DG');
      if (cot.thanhTien >= 0) truongTheoCot.set(cot.thanhTien, 'TT');
      const soCua = (v: any) => (typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : docSo(String(v ?? '')) || 0);
      const nc = {
        oBOQ: (h: number, c: number) => (maTheoHang.has(h) && truongTheoCot.has(c) ? { ma: maTheoHang.get(h)!, t: truongTheoCot.get(c)! } : null),
        giaTri: (sheet: string | null, h: number, c: number) => soCua(oCua(sheet ? wb.Sheets[sheet] : ws, h, c)?.v),
      };
      let soCT = 0, boCT = 0;
      const ctCua = (r: any[] & { h?: number }, k: 'quantity' | 'unitPrice') => {
        const f = cot[k] >= 0 ? oCua(ws, r.h!, cot[k])?.f : '';
        if (!f) return '';
        const ct = tuExcel(String(f), nc);
        if (ct) { soCT++; return ct; }
        boCT++;
        return '';
      };

      const moi = dongDL
        .map(r => {
          const name = String(o(r, 'name')).trim();
          // Cột Mã hạng mục có thể để trống, hệ thống tự sinh viết tắt từ tên
          const tat = String(o(r, 'maHM') || '').trim().split('-').pop() || '';
          // Cột "Hàng bù/sửa lỗi": x / có / 1 (sau dấu — là lý do)
          const buRaw = String(o(r, 'hangBu') || '').trim();
          const hangBu = /^(x|có|co|1|yes|true|hàng bù|sửa lỗi)/i.test(buRaw);
          return {
            code: String(o(r, 'code')).trim(),
            nhom: String(o(r, 'nhom') || '').trim(),
            boMon: String(o(r, 'boMon') || '').trim(),
            name,
            tat: /^[A-Za-z0-9]+$/.test(tat) ? tat.toUpperCase() : vietTatCongViec(name),
            unit: String(o(r, 'unit') || '').trim(),
            quantity: soCua(o(r, 'quantity')),
            unitPrice: hangBu ? 0 : soCua(o(r, 'unitPrice')),
            ctKL: ctCua(r, 'quantity'),
            ctDG: hangBu ? '' : ctCua(r, 'unitPrice'),
            boPhan: tenBoPhan(o(r, 'boPhan')),
            phanBo: docPhanBo(o(r, 'phanBo')),
            ghiChu: String(o(r, 'ghiChu') || '').trim(),
            hangBu,
            // "x — Cánh trầy khi vận chuyển" → lý do là phần sau dấu gạch
            lyDoBu: hangBu ? (buRaw.split(/\s[—–-]\s/).slice(1).join(' - ').trim()) : '',
          };
        });
      if (moi.length === 0) return showError('File không có dòng dữ liệu nào.', 'File rỗng');
      // Kiểm công thức trên toàn bảng: hàm chưa hỗ trợ / tham chiếu vòng → bỏ công thức, giữ giá trị trong file
      const kqCT = boTinhBOQ(moi).ketQua();
      moi.forEach(m => {
        const k = kqCT.get(m.code);
        if (m.ctKL) { if (k?.loiKL) { m.ctKL = ''; soCT--; boCT++; } else m.quantity = k!.quantity; }
        if (m.ctDG) { if (k?.loiDG) { m.ctDG = ''; soCT--; boCT++; } else m.unitPrice = k!.unitPrice; }
      });

      const b = writeBatch(db);
      ds.forEach(d => b.delete(doc(db, 'projectBOQ', d.id)));
      moi.forEach(m => b.set(doc(collection(db, 'projectBOQ')), {
        ...m, projectCode: maDuAn, createdAt: serverTimestamp(),
        createdByName: userProfile?.ten_that || user?.displayName || '',
      }));
      await b.commit();
      moi.forEach(m => dichNgamDoc('projectBOQ', m));
      showSuccess(`Đã nhập ${moi.length} đầu mục, thay cho BOQ cũ của ${maDuAn}.`
        + (soCT ? ` Giữ ${soCT} công thức khối lượng / đơn giá.` : '')
        + (boCT ? ` ${boCT} công thức dùng hàm chưa hỗ trợ — lấy giá trị đã tính trong file.` : ''));
    } catch (err) {
      console.error('Lỗi nhập BOQ:', err);
      showError('Không đọc được file. Kiểm tra lại định dạng.');
    }
  };

  const taiFormMau = () => {
    const ma = maDuAn || 'MÃ_DỰ_ÁN';
    const rows = [
      TIEU_DE_BOQ,
      ['01', `${ma}-01-TBD`, 'Tủ bếp', 'Mộc', 'Tủ bếp dưới', '', '', '', '', '', '', 'Mục cha, để trống khối lượng — Thành tiền = SUM mục con'],
      ['01.01', `${ma}-01.01-SXTT`, 'Tủ bếp', 'Mộc', 'Sản xuất thùng tủ', 'Bộ', 12, 2500000, '', 'Nhà máy', '', 'Khối lượng nhập công thức được (=2*6), hệ thống giữ công thức'],
      ['01.02', `${ma}-01.02-LDTCT`, 'Lắp đặt', 'Lắp đặt', 'Lắp đặt tại công trình', 'Bộ', 12, 350000, '', 'Công trường', 'NC', 'Phân bổ VT / NC / DGC / GK — mục Công trường tự sinh phân rã ở Scope thi công'],
      ['02', '', 'Phụ kiện', 'Kim khí', 'Phụ kiện nhập khẩu', 'Bộ', 24, 850000, '', 'Công trường', 'VT, NC', 'Để trống cột mã, hệ thống tự sinh · KL =G3*2 (tham chiếu dòng 01.01)'],
      ['03', '', 'Hàng bù', 'Sơn', 'Làm lại cánh tủ bị trầy', 'Cánh', 2, '', '', 'Nhà máy', '', 'Hàng bù: đánh x, không cần đơn giá', 'x — Cánh trầy khi vận chuyển'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    // Công thức mẫu: diễn giải khối lượng, tham chiếu dòng khác, Thành tiền = KL × ĐG, mục cha = SUM
    ws.G3 = { t: 'n', v: 12, f: '2*6' };
    ws.G5 = { t: 'n', v: 24, f: 'G3*2' };
    ws.I2 = { t: 'n', v: 12 * 2500000 + 12 * 350000, f: 'SUM(I3:I4)' };
    ws.I3 = { t: 'n', v: 12 * 2500000, f: 'G3*H3' };
    ws.I4 = { t: 'n', v: 12 * 350000, f: 'G4*H4' };
    ws.I5 = { t: 'n', v: 24 * 850000, f: 'G5*H5' };
    ws['!cols'] = [{ wch: 12 }, { wch: 26 }, { wch: 18 }, { wch: 16 }, { wch: 40 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 32 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BOQ');
    XLSX.writeFile(wb, 'Form-mau-BOQ.xlsx');
  };

  const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const oNho = 'w-full px-2 py-1 border border-transparent hover:border-slate-200 focus:border-indigo-600 rounded text-xs outline-none bg-transparent';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className={duAnCoDinh ? "hidden lg:block" : ""}>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Layers className="text-indigo-600" size={24} /> BOQ — Bảng Khối Lượng
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Đầu mục công việc mã hoá theo WBS, tách mục con và phân bổ cho công trường, nhà máy
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {maDuAn && ds.length > 0 && (
            <button onClick={() => setXemNS(v => !v)} data-xem-ngan-sach
              className={`flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-[11px] font-black uppercase tracking-tight cursor-pointer ${xemNS ? 'bg-violet-600 text-white hover:bg-violet-700' : 'border border-violet-600 text-violet-700 hover:bg-violet-100'}`}>
              <Wallet size={14} /> {xemNS ? 'Bảng khối lượng' : 'Kiểm soát ngân sách'}
            </button>
          )}
          <button onClick={taiFormMau}
            className="flex items-center gap-1.5 px-3 py-2.5 border border-slate-200 text-slate-600 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-slate-100 cursor-pointer">
            <Download size={14} /> Form mẫu
          </button>
          {canEdit && (
            <label className="flex items-center gap-1.5 px-3 py-2.5 border border-indigo-600 text-indigo-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer">
              <Upload size={14} /> Nhập Excel
              <input type="file" accept=".xlsx,.xls" className="hidden"
                onChange={e => { nhapExcel(e.target.files?.[0] || null); e.target.value = ''; }} />
            </label>
          )}
          <button onClick={xuatExcel} disabled={ds.length === 0}
            className="flex items-center gap-1.5 px-3 py-2.5 border border-emerald-600 text-emerald-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-100 cursor-pointer disabled:opacity-40">
            <Download size={14} /> Xuất Excel
          </button>
          {quyenChot && maDuAn && (
            daChot ? (
              canApprove && (
                <button onClick={moChot}
                  className="flex items-center gap-1.5 px-3 py-2.5 border border-amber-300 text-amber-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-amber-100 cursor-pointer">
                  <LockKeyhole size={14} /> Mở khoá WBS
                </button>
              )
            ) : (
              <button onClick={chotWbs} disabled={ds.length === 0}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300">
                <CheckCircle2 size={14} /> Chốt WBS
              </button>
            )
          )}
          {canEdit && ds.length > 0 && (
            <button onClick={xoaTatCa} title="Xoá toàn bộ đầu mục BOQ của dự án"
              className="flex items-center gap-1.5 px-3 py-2.5 border border-rose-300 text-rose-600 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer">
              <Trash2 size={14} /> Xoá tất cả
            </button>
          )}
          {canEdit && (
            <button onClick={() => moThem('', true)} data-them-hang-bu
              className="flex items-center gap-1.5 px-3 py-2.5 border border-orange-300 text-orange-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-orange-100 cursor-pointer">
              <Wrench size={14} /> Hàng bù / sửa lỗi
            </button>
          )}
          {canEdit && (
            <button onClick={() => moThem('')}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer">
              <Plus size={14} /> Thêm đầu mục
            </button>
          )}
        </div>
      </div>

      {!duAnCoDinh && (
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
          <select value={maDuAn} onChange={e => setMaDuAn(e.target.value)} className={`${inputCls} sm:w-80`}>
            <option value="">-- Chọn dự án --</option>
            {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
          </select>
          <select value={locBoPhan} onChange={e => setLocBoPhan(e.target.value)} className={`${inputCls} sm:w-52`}>
            <option value="">Tất cả bộ phận</option>
            {BO_PHAN.map(b => <option key={b.code} value={b.code}>{b.ten}</option>)}
          </select>
        </div>
      )}
      {duAnCoDinh && (
        <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
          <select value={locBoPhan} onChange={e => setLocBoPhan(e.target.value)} className={`${inputCls} w-full sm:w-52`}>
            <option value="">Tất cả bộ phận</option>
            {BO_PHAN.map(b => <option key={b.code} value={b.code}>{b.ten}</option>)}
          </select>
        </div>
      )}

      {maDuAn && (
        daChot ? (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 flex items-start gap-2">
            <CheckCircle2 size={14} className="text-emerald-700 shrink-0 mt-0.5" />
            <span className="text-xs text-emerald-800">
              <b>WBS đã chốt</b> bởi {daChot.boi}{daChot.luc ? ` ngày ${daChot.luc}` : ''}. Bảng khối lượng đã khoá.{' '}
              {soMucNhaMay
                ? `Đã báo Kế hoạch: ${soMucNhaMay} đầu mục Nhà máy cần lập lệnh sản xuất ở Quản Lý Sản Xuất → Lệnh Sản Xuất.`
                : 'Toàn bộ đầu mục phân bổ Công trường nên không cần lệnh sản xuất — công trường lập đề nghị cung ứng ở Scope Thi Công.'}
            </span>
          </div>
        ) : ds.length > 0 && (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-100 flex items-start gap-2">
            <AlertTriangle size={14} className="text-amber-700 shrink-0 mt-0.5" />
            <span className="text-xs text-amber-800">
              <b>WBS chưa chốt.</b> {thieuSot.length > 0
                ? `Còn ${thieuSot.length} mục thiếu khối lượng, đơn giá hoặc bộ phận: ${thieuSot.slice(0, 6).map(d => d.code).join(', ')}${thieuSot.length > 6 ? '…' : ''}.`
                : 'Mọi đầu mục đã đủ thông tin, bấm "Chốt WBS" để khoá bảng.'}{soHangBu ? ` ${soHangBu} mục hàng bù / sửa lỗi không cần đơn giá.` : ''} Chưa chốt thì Kế hoạch chưa tạo được lệnh sản xuất cho dự án này.
            </span>
          </div>
        )
      )}

      {xemNS && maDuAn && ds.length > 0 ? <BangNganSachWBS projectCode={maDuAn} /> : <>
      {/* Phân bổ theo bộ phận */}
      {ds.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {BO_PHAN.map(b => (
            <div key={b.code} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{b.ten}</div>
              <div className="text-lg font-black text-slate-800 mt-1">{tienVN(theoBoPhan.get(b.code) || 0)} đ</div>
            </div>
          ))}
          <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Tổng giá trị BOQ</div>
            <div className="text-lg font-black text-indigo-700 mt-1">{tienVN(tongBOQ)} đ</div>
          </div>
          {soHangBu > 0 && (
            <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
              <div className="text-[10px] font-black text-orange-600 uppercase tracking-widest flex items-center gap-1"><Wrench size={11} /> Hàng bù / sửa lỗi</div>
              <div className="text-lg font-black text-slate-800 mt-1">{soHangBu} mục</div>
              <div className="text-[10px] text-slate-500">Không tính giá</div>
            </div>
          )}
        </div>
      )}

      {kqPhanRa && (
        <div className={`p-3 rounded-lg border flex items-start gap-2 ${kqPhanRa.khoa.length ? 'border-amber-200 bg-amber-100' : 'border-indigo-200 bg-indigo-100'}`} data-kq-phan-ra>
          <Layers size={14} className={`shrink-0 mt-0.5 ${kqPhanRa.khoa.length ? 'text-amber-700' : 'text-indigo-700'}`} />
          <span className={`text-xs flex-1 ${kqPhanRa.khoa.length ? 'text-amber-800' : 'text-indigo-800'}`}>
            {`Phân rã Scope thi công theo cột Phân bổ (${kqPhanRa.luc}): thêm ${kqPhanRa.them} · cập nhật ${kqPhanRa.sua} · xoá ${kqPhanRa.xoa} dòng.`}
            {kqPhanRa.khoa.length > 0 && <span className="block font-bold">{`Không tự đổi ${kqPhanRa.khoa.length} dòng đã có phiếu đề nghị: ${kqPhanRa.khoa.join(', ')} — xử lý phiếu ở Scope thi công.`}</span>}
          </span>
          <button onClick={() => setKqPhanRa(null)} className="p-1 rounded-lg text-slate-500 hover:bg-white cursor-pointer" title="Đóng"><X size={13} /></button>
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : !maDuAn ? (
          <p className="text-xs text-slate-500 py-16 text-center">Chọn dự án để xem bảng khối lượng.</p>
        ) : ds.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Layers size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có BOQ cho dự án này</p>
            <p className="text-xs text-slate-500 mt-1">Thêm từng đầu mục hoặc nhập từ file Excel theo form mẫu.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1500px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-3 py-2.5 w-28">Mã WBS</th>
                  <th className="px-3 py-2.5 w-52">Mã hạng mục</th>
                  <th className="px-3 py-2.5 w-32">Nhóm</th>
                  <th className="px-3 py-2.5 w-32">Bộ môn</th>
                  <th className="px-3 py-2.5 min-w-[280px]">Tên công việc</th>
                  <th className="px-3 py-2.5 w-20">ĐVT</th>
                  <th className="px-3 py-2.5 w-24 text-right">Khối lượng</th>
                  <th className="px-3 py-2.5 w-32 text-right">Đơn giá</th>
                  <th className="px-3 py-2.5 w-32 text-right">Thành tiền</th>
                  <th className="px-3 py-2.5 w-40">Bộ phận</th>
                  <th className="px-3 py-2.5 w-44" title="VT Vật tư · NC Nhân công · DGC Đồ gia công · GK Giao khoán — mục Công trường tự sinh dòng phân rã ở Scope thi công">Phân bổ</th>
                  {canEdit && <th className="px-3 py-2.5 w-28" />}
                </tr>
              </thead>
              <tbody>
                {dsHienThi.map(d => {
                  const cap = capCuaMa(d.code);
                  const laCha = coCon.has(d.code);
                  const bu = laHangBu(d.code);
                  return (
                    <tr key={d.id} data-boq={d.code} className={`border-b border-slate-200 last:border-0 hover:bg-slate-100 ${bu ? 'bg-orange-100/60' : cap === 1 ? 'bg-slate-100/60' : ''}`}>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1" style={{ paddingLeft: (cap - 1) * 14 }}>
                          {laCha ? (
                            <button onClick={() => setDong(p => {
                              const s = new Set(p);
                              s.has(d.code) ? s.delete(d.code) : s.add(d.code);
                              return s;
                            })} className="p-0.5 rounded text-slate-500 hover:bg-slate-200 cursor-pointer shrink-0">
                              {dong.has(d.code) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                            </button>
                          ) : <span className="w-[18px] shrink-0" />}
                          <span className={`text-[11px] ${cap === 1 ? 'font-black text-slate-800' : 'font-bold text-slate-600'}`}>
                            {d.code}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] font-black text-slate-500">{maDuAn}-{d.code}-</span>
                          <input defaultValue={d.tat || vietTatCongViec(d.name)} disabled={!canEdit}
                            title="Viết tắt nội dung công việc, sửa được"
                            onBlur={e => {
                              const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                              if (v !== (d.tat || '')) suaO(d, 'tat', v);
                            }}
                            className="w-20 px-1 py-0.5 border border-transparent hover:border-slate-200 focus:border-indigo-600 rounded text-[10px] font-black text-indigo-700 outline-none bg-transparent uppercase" />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <input defaultValue={d.nhom || ''} disabled={!canEdit} list="boq-ds-nhom"
                          placeholder={canEdit ? '—' : ''}
                          onBlur={e => e.target.value.trim() !== (d.nhom || '') && suaO(d, 'nhom', e.target.value.trim())}
                          className={`${oNho} ${cap === 1 ? 'font-black text-slate-800' : 'text-slate-600'}`} />
                      </td>
                      <td className="px-3 py-2">
                        <input defaultValue={d.boMon || ''} disabled={!canEdit} list="boq-ds-bo-mon"
                          placeholder={canEdit ? '—' : ''}
                          onBlur={e => e.target.value.trim() !== (d.boMon || '') && suaO(d, 'boMon', e.target.value.trim())}
                          className={`${oNho} ${cap === 1 ? 'font-black text-slate-800' : 'text-slate-600'}`} />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          {bu && (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-lg bg-orange-200 text-orange-800"
                              title={d.lyDoBu ? `Lý do: ${d.lyDoBu}` : 'Hàng bù / sửa lỗi — không tính giá'}>
                              <Wrench size={10} /> Hàng bù
                            </span>
                          )}
                          <input defaultValue={d.name} disabled={!canEdit}
                            onBlur={e => e.target.value !== d.name && suaO(d, 'name', e.target.value)}
                            className={`${oNho} ${cap === 1 ? 'font-black text-slate-800' : 'text-slate-700'}`} />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <input defaultValue={d.unit || ''} disabled={!canEdit || laCha}
                          onBlur={e => e.target.value !== (d.unit || '') && suaO(d, 'unit', e.target.value)}
                          className={`${oNho} text-slate-600`} />
                      </td>
                      <td className="px-3 py-2">
                        {laCha ? <div className="text-xs text-right text-slate-400">—</div> : (
                          <OSoCT so={d.quantity} ct={d.ctKL} disabled={!canEdit} ten="KL" ma={d.code} loi={ketQuaCT.get(d.id)?.loiKL}
                            onLuu={v => luuSo(d, 'quantity', v)} />
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {laCha ? <div className="text-xs text-right text-slate-400">—</div> : d.hangBu ? (
                          <div className="text-[10px] text-right font-bold text-orange-600" title="Hàng bù / sửa lỗi không cần đơn giá">Không tính giá</div>
                        ) : (
                          <OSoCT so={d.unitPrice} ct={d.ctDG} disabled={!canEdit} ten="DG" ma={d.code} loi={ketQuaCT.get(d.id)?.loiDG}
                            onLuu={v => luuSo(d, 'unitPrice', v)} />
                        )}
                      </td>
                      <td className={`px-3 py-2 text-xs text-right ${cap === 1 ? 'font-black text-indigo-700' : 'font-bold text-slate-700'}`}>
                        {bu ? <span className="text-slate-400">—</span> : tienVN(thanhTien(d))}
                      </td>
                      <td className="px-3 py-2">
                        {laCha ? <span className="text-[10px] text-slate-400">theo mục con</span> : (
                          <select value={d.boPhan || ''} disabled={!canEdit}
                            onChange={e => suaO(d, 'boPhan', e.target.value)}
                            className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg cursor-pointer outline-none border-0 ${
                              timBoPhan(d.boPhan)?.cls || 'bg-slate-100 text-slate-500'}`}>
                            <option value="">Chưa phân bổ</option>
                            {BO_PHAN.map(b => <option key={b.code} value={b.code}>{b.ten}</option>)}
                          </select>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {laCha ? <span className="text-[10px] text-slate-400">—</span> : (
                          <OPhanBo ds={d.phanBo} congTruong={d.boPhan === 'cong_truong'} disabled={!quyenSua} ma={d.code}
                            onDoi={v => suaPhanBo(d, v)} />
                        )}
                      </td>
                      {canEdit && (
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-0.5">
                            <button onClick={() => moThem(d.code)} title="Thêm mục con"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer">
                              <Plus size={13} />
                            </button>
                            <button onClick={() => doiHangBu(d)} title={bu ? 'Bỏ đánh dấu hàng bù / sửa lỗi' : 'Đánh dấu hàng bù / sửa lỗi (không cần đơn giá)'} data-doi-bu={d.code}
                              className={`p-1.5 rounded-lg cursor-pointer ${bu ? 'text-orange-600 bg-orange-100 hover:bg-orange-200' : 'text-slate-400 hover:bg-orange-100 hover:text-orange-600'}`}>
                              <Wrench size={13} />
                            </button>
                            <button onClick={() => xoa(d)} title="Xoá mục"
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-200">
                  <td colSpan={8} className="px-3 py-3 text-[10px] font-black text-slate-600 uppercase tracking-widest">
                    Tổng giá trị BOQ
                  </td>
                  <td className="px-3 py-3 text-sm text-right font-black text-indigo-700">{tienVN(tongBOQ)} đ</td>
                  <td colSpan={canEdit ? 3 : 2} />
                </tr>
              </tfoot>
            </table>
            <datalist id="boq-ds-nhom">
              {dsNhom.map(n => <option key={n} value={n} />)}
            </datalist>
            <datalist id="boq-ds-bo-mon">
              {dsBoMon.map(n => <option key={n} value={n} />)}
            </datalist>
          </div>
        )}
      </div>
      </>}

      <p className="text-[10px] text-slate-400">
        Mã hạng mục theo cấu trúc: mã dự án — WBS — viết tắt nội dung, phần viết tắt sinh từ tên công việc và sửa được. Mục cha tự cộng thành tiền từ các mục con nên không nhập khối lượng.
        Mục <b>hàng bù / sửa lỗi</b> (nút cờ lê) không tính giá: bỏ qua đơn giá khi chốt WBS, chỉ cần khối lượng và bộ phận. Bấm dấu cộng trên một dòng để tách mục đó
        thành mục con, mã WBS sinh tự động theo cấp.
      </p>
      <p className="text-[10px] text-slate-400 -mt-4">
        {'Khối lượng / đơn giá nhận công thức: gõ bắt đầu bằng "=" (VD =2,4*0,6*12), tham chiếu dòng khác dạng {01.01.KL}. Nhập Excel giữ công thức, xuất Excel trả lại công thức.'}
      </p>

      {/* Biểu mẫu thêm đầu mục */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                  {maCha ? `Thêm mục con của ${maCha}` : form.hangBu ? 'Thêm hàng bù / sửa lỗi' : 'Thêm đầu mục công việc'}
                </h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Mã WBS sẽ là {maWbsKeTiep(maCha, ds.map(d => d.code))}
                </p>
              </div>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <label className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer ${form.hangBu ? 'border-orange-300 bg-orange-100' : 'border-slate-200'}`}>
                <input type="checkbox" checked={form.hangBu} onChange={e => setForm(p => ({ ...p, hangBu: e.target.checked }))} className="mt-0.5 w-4 h-4 accent-orange-600" data-o-hang-bu />
                <span>
                  <span className="text-sm font-black text-slate-800 flex items-center gap-1.5"><Wrench size={14} className="text-orange-600" /> Hàng bù / sửa lỗi</span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">Làm lại, bù hàng thiếu, sửa lỗi — không tính giá, không cần nhập đơn giá. Vẫn cần khối lượng và bộ phận để chốt WBS.</span>
                </span>
              </label>
              {form.hangBu && (
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Lý do bù / sửa</label>
                  <input value={form.lyDoBu} onChange={e => setForm(p => ({ ...p, lyDoBu: e.target.value }))}
                    placeholder="VD Cánh tủ trầy khi vận chuyển, bù thiếu 2 tay nắm" className={`${inputCls} w-full`} />
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Nhóm</label>
                  <input value={form.nhom} onChange={e => setForm(p => ({ ...p, nhom: e.target.value }))} list="boq-ds-nhom-form"
                    placeholder="VD Tủ bếp, Phụ kiện, Lắp đặt" className={`${inputCls} w-full`} />
                  <datalist id="boq-ds-nhom-form">
                    {dsNhom.map(n => <option key={n} value={n} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bộ môn</label>
                  <input value={form.boMon} onChange={e => setForm(p => ({ ...p, boMon: e.target.value }))} list="boq-ds-bo-mon-form"
                    placeholder="VD Mộc, Sơn, Lắp đặt" className={`${inputCls} w-full`} />
                  <datalist id="boq-ds-bo-mon-form">
                    {dsBoMon.map(n => <option key={n} value={n} />)}
                  </datalist>
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên công việc *</label>
                <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="Sản xuất thùng tủ bếp dưới" className={`${inputCls} w-full`} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">ĐVT</label>
                  <input value={form.unit} onChange={e => setForm(p => ({ ...p, unit: e.target.value }))} className={`${inputCls} w-full`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Khối lượng</label>
                  <input value={form.klTxt} placeholder="12 hoặc =2*6" title='Gõ số, hoặc công thức bắt đầu bằng "=" (tham chiếu dòng khác: {01.01.KL})'
                    onChange={e => setForm(p => ({ ...p, klTxt: e.target.value }))} className={`${inputCls} w-full text-right`} data-form-kl />
                </div>
                <div className="col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Đơn giá</label>
                  {form.hangBu ? (
                    <div className={`${inputCls} w-full text-right text-orange-600 font-bold bg-slate-100`}>Không tính giá</div>
                  ) : (
                    <input value={form.dgTxt} placeholder="2500000 hoặc =2300000*1,08" title='Gõ số, hoặc công thức bắt đầu bằng "="'
                      onChange={e => setForm(p => ({ ...p, dgTxt: e.target.value }))} className={`${inputCls} w-full text-right font-black`} data-form-dg />
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bộ phận chịu trách nhiệm</label>
                <div className="flex gap-2 flex-wrap">
                  {BO_PHAN.map(b => (
                    <button key={b.code} onClick={() => setForm(p => ({ ...p, boPhan: p.boPhan === b.code ? '' : b.code }))}
                      className={`px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border cursor-pointer transition-colors ${
                        form.boPhan === b.code ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                      {b.ten}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Phân bổ</label>
                <OPhanBo ds={form.phanBo} congTruong={form.boPhan === 'cong_truong'} ma="form" lon
                  onDoi={v => setForm(p => ({ ...p, phanBo: v }))} />
                <p className="text-[10px] text-slate-400 mt-1">Mục Công trường: mỗi nhóm chọn tự sinh một dòng phân rã ở Scope thi công, sửa BOQ thì dòng phân rã cập nhật theo.</p>
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                <input value={form.ghiChu} onChange={e => setForm(p => ({ ...p, ghiChu: e.target.value }))} className={`${inputCls} w-full`} />
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} Thêm mục
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectBOQScreen;
