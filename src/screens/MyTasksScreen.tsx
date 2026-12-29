/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { canLenhSX, demMucNhaMay } from '../lib/canLenhSX';
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import {
  Briefcase, CalendarClock, CalendarPlus, HandCoins, Laptop, ReceiptText, Undo2, UserCircle2, Wallet, CheckCircle2, ChevronRight, ClipboardList, Inbox, ListChecks, Loader2, Plus, Send, Trash2, UserPlus, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { timVaiTro, useQuyen } from '../lib/phanQuyen';
import { useDuLieuSanXuat } from '../lib/engineeringData';
import { canCapNhatHoSo } from '../lib/boqNhaMayKT';
import { dsChoNhan } from '../lib/nhanHang';
import { chiDuAnPhuTrach } from '../lib/nhanSuDuAn';
import { useDuAnKinhDoanh } from '../lib/duAnKinhDoanh';
import { choDuyetHaiBen, laChoBaoGia, laChoDuyetBG, mienHopDong, trangThaiPO } from '../lib/trangThaiMuaHang';
import { trangThaiTP, useDeNghiThauPhu } from '../components/DeNghiThauPhu';
import { useGiaoNhanCongTruong } from '../lib/giaoNhanCongTruong';
import {
  NHAN_DNTB, ngayISO, ngayVN, useCauHinhHCNS, xuLyDeNghiTB, xuLyDonNghi, type DeNghiThietBi, type DonNghi, type NhanVien,
} from '../lib/hcns';
import { FormDonNghi, tinhPhepCon } from './HrAttendanceScreen';
import { FormCongTac, FormQuyetToanCT, duyetCongTac } from './HrBusinessTripScreen';
import { NHAN_TT_CT, useCongTac, type PhieuCongTac } from '../lib/congTac';
import { FormDeNghiCaNhan } from './PersonalRequestScreen';
import { TEN_LOAI_DN, TEN_NGAN_DN, conLaiTamUng, duyetDeNghi, nhanTrangThaiDN, tamUngChuaGiaiChi, useDeNghiCaNhan, type LoaiDeNghi } from '../lib/deNghiCaNhan';
import { FormDeNghiThietBi } from './HrOfficeScreen';
import { hopDongHienTai } from './HrEmployeeScreen';
import { daThanhToan as daTTHD, ganGiaoDich, hopDongCuaPO, laHDXuong, ngayCua, soNgayConLai, tienDoDot, NHAN_BAO_LANH, type HopDong } from '../lib/hopDong';
import { duocLapDNVTWBS, wbsMuaHangChoLap } from '../lib/wbsMuaHang';
import { chuanBoPhan } from '../lib/projectCodes';
import { hanCanGiao, ngaySomNhat, ngayVN as ngayVNGiao } from '../lib/ngayCanGiao';
import { taoMucLamViec, useMucLamViec } from '../lib/mucLamViec';
import { mucGCNChoDeNghi } from '../lib/giaCongNgoai';
import MucLamViecScreen from './MucLamViecScreen';
import PhieuChiTietModal, { type PhieuRef } from '../components/PhieuChiTietModal';
import { yeuCauMoPhieu } from '../lib/moPhieuLienKet';
import type { ProjectEntry } from '../types';
import { giaiChiCuaPhieu } from '../lib/giaCongNgoai';
import { buocCK, cauKienDon, choNhanTheoPKL, treHan as treHanDXT, useDonXuong, useXuongDoiTac } from '../lib/xuongDoiTac';
import { CuaSoViec, NoiDungChungTu, NoiDungViecGiao, NutViecHeThong } from '../components/ChiTietViec';
import { guiLienKet } from '../lib/lienKet';
import { duyetMaVatTu } from '../lib/danhMucVatTu';

/**
 * CÔNG VIỆC CÁ NHÂN
 *
 * Hai nguồn việc trong cùng một màn:
 *  1. Việc hệ thống — sinh ra từ các chứng từ đang chờ xử lý, chỉ hiện với người
 *     có quyền làm bước đó, bấm là nhảy thẳng sang màn tương ứng.
 *  2. Việc được giao — người quản lý giao tay cho một người cụ thể, có hạn chót
 *     và trạng thái riêng.
 */

interface ViecHeThong {
  id: string;
  tieuDe: string;
  mota: string;
  phanHe: string;
  tab: string;
  mucDo: 'cao' | 'vua' | 'thap';
  /** Phiếu thật của việc này — bấm vào việc mở phiếu chỉ xem */
  phieu?: PhieuRef;
  /** Việc duyệt được ngay tại đây (đơn của nhân viên) — không cần vào màn khác */
  duyet?: () => void;
  tuChoi?: () => void;
  /** Chứng từ / dữ liệu gốc của việc — hiện nội dung khi bấm vào việc */
  nguon?: any;
  /** Dự án liên quan (hiện trên thẻ việc khi có) */
  duAn?: string;
}

interface ViecGiao {
  id: string;
  tieuDe: string;
  mota?: string;
  nguoiNhanUid: string;
  nguoiNhanTen: string;
  nguoiGiaoUid?: string;
  nguoiGiaoTen?: string;
  duAn?: string;
  hanChot?: string;
  mucDo: 'cao' | 'vua' | 'thap';
  trangThai: 'moi' | 'dang_lam' | 'xong';
  createdAt?: any;
}

const NHAN_MUC_DO: Record<string, { text: string; cls: string }> = {
  cao: { text: 'Gấp', cls: 'bg-rose-100 text-rose-700' },
  vua: { text: 'Bình thường', cls: 'bg-amber-100 text-amber-700' },
  thap: { text: 'Thong thả', cls: 'bg-slate-200 text-slate-600' },
};

const NHAN_TT: Record<string, { text: string; cls: string }> = {
  moi: { text: 'Mới giao', cls: 'bg-slate-200 text-slate-700' },
  dang_lam: { text: 'Đang làm', cls: 'bg-indigo-100 text-indigo-700' },
  xong: { text: 'Hoàn thành', cls: 'bg-emerald-100 text-emerald-700' },
};

/** Việc chưa xong lên trước, trong cùng nhóm thì hạn gần hơn lên trước */
const xepViec = (a: ViecGiao, b: ViecGiao) => {
  const xong = (v: ViecGiao) => (v.trangThai === 'xong' ? 1 : 0);
  if (xong(a) !== xong(b)) return xong(a) - xong(b);
  return (a.hanChot || '9999').localeCompare(b.hanChot || '9999');
};

const NHAN_HD_NGAN: Record<string, string> = { thu_viec: 'HĐ thử việc', xac_dinh: 'HĐ xác định thời hạn' };

/** Việc rút gọn cho trợ lý quy trình */
export interface ViecRutGon { tieuDe: string; mota?: string; phanHe?: string; tab?: string; mucDo?: string; hanChot?: string }

const MyTasksScreen: React.FC<{
  onNavigateToTab?: (tab: string) => void;
  /** Chế độ chỉ lấy danh sách việc (trợ lý quy trình): không vẽ giao diện, gọi lại mỗi khi danh sách đổi */
  chiLayViec?: (ds: ViecRutGon[]) => void;
  /** Cấu kiện dự án (để biết cấu kiện xưởng đối tác đã lên hàng chờ nhận) */
  projectEntries?: ProjectEntry[];
}> = ({ onNavigateToTab, chiLayViec, projectEntries = [] }) => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  // Mục làm việc (checklist cá nhân) — port từ 1116
  const { ds: dsMuc, dangTai: dangTaiMuc } = useMucLamViec(user?.uid);
  const [moTaoMuc, setMoTaoMuc] = useState(false);
  const [mucDangMo, setMucDangMo] = useState('');
  const [dangLuuMuc, setDangLuuMuc] = useState(false);
  const mucFormRong = { tieuDe: '', projectCode: '', cluster: '', moduleCode: '', viecDauTien: '' };
  const [formMuc, setFormMuc] = useState<any>(mucFormRong);
  const quyen = useQuyen();
  // Giao việc: admin/CEO, trưởng bộ phận (vai trò mới) hoặc điều phối (hệ cũ)
  const quyenGiaoViec = quyen.toanBo || quyen.vaiTro.some(v => timVaiTro(v)?.cap !== 'nhan_vien')
    || (!quyen.heMoi && roles.some(r => ['admin', 'mod_x1', 'mod_x2'].includes(r)));

  const [tab, setTab] = useState<'he_thong' | 'duoc_giao' | 'toi_giao'>('he_thong');
  /** Việc đang xem nội dung (bấm vào thẻ việc) */
  const [loading, setLoading] = useState(true);

  const [dnvt, setDnvt] = useState<any[]>([]);
  const [dnmh, setDnmh] = useState<any[]>([]);
  const [po, setPo] = useState<any[]>([]);
  const [yeuCauXuat, setYeuCauXuat] = useState<any[]>([]);
  const [gcn, setGcn] = useState<any[]>([]);
  /** Dòng BOM Kỹ thuật phân loại Gia công ngoài — việc lập đề nghị gia công ngoài của thủ kho xưởng */
  const [bomGCN, setBomGCN] = useState<any[]>([]);
  /** Mã vật tư mới do kỹ thuật tạo — chờ thủ kho duyệt mã và tên */
  const [vatTuMoi, setVatTuMoi] = useState<any[]>([]);
  /** Dòng BOM kỹ thuật — để biết mã vật tư mới thuộc dự án nào */
  const [bomKt, setBomKt] = useState<any[]>([]);
  const [dntt, setDntt] = useState<any[]>([]);
  const [duAn, setDuAn] = useState<any[]>([]);
  const [boq, setBoq] = useState<any[]>([]);
  const [nhatKy, setNhatKy] = useState<any[]>([]);
  const [hoSoCL, setHoSoCL] = useState<any[]>([]);
  const [hopDongs, setHopDongs] = useState<HopDong[]>([]);
  const [thuChi, setThuChi] = useState<any[]>([]);
  const [viecGiao, setViecGiao] = useState<ViecGiao[]>([]);
  const [nguoiDung, setNguoiDung] = useState<any[]>([]);
  // Hành chính nhân sự
  const [donNghi, setDonNghi] = useState<DonNghi[]>([]);
  const [bangLuong, setBangLuong] = useState<any[]>([]);
  const [nhanVien, setNhanVien] = useState<NhanVien[]>([]);
  const [xinNghi, setXinNghi] = useState(false);
  const [deNghiTB, setDeNghiTB] = useState<DeNghiThietBi[]>([]);
  const [moDeNghiTB, setMoDeNghiTB] = useState(false);
  const [moCongTac, setMoCongTac] = useState(false);
  const [qtCongTac, setQtCongTac] = useState<PhieuCongTac | null>(null);
  const { ds: dsCongTac } = useCongTac();
  const { ds: dsDeNghiCN } = useDeNghiCaNhan();
  const [moDeNghiCN, setMoDeNghiCN] = useState<LoaiDeNghi | null>(null);
  const [xemHetDon, setXemHetDon] = useState(false);
  const chHCNS = useCauHinhHCNS();

  const [showGiao, setShowGiao] = useState(false);
  /** Việc đang mở chi tiết (bấm vào thẻ việc để xem nội dung) */
  const [chiTiet, setChiTiet] = useState<
    | { loai: 'he_thong'; v: ViecHeThong }
    | { loai: 'giao'; v: ViecGiao; choToi: boolean }
    | null
  >(null);
  const [dangLuu, setDangLuu] = useState(false);
  /** Thông tin vật tư mới đang chỉnh sửa trước khi thủ kho duyệt */
  const [suaVT, setSuaVT] = useState<any>(null);
  useEffect(() => {
    if (chiTiet && chiTiet.loai === 'he_thong' && chiTiet.v.id.startsWith('vtduyet_')) {
      const m = chiTiet.v.nguon || {};
      setSuaVT({ code: m.code || '', name: m.name || '', unit: m.unit || '', category: m.category || '', maNhom: m.maNhom || '', phanNhom: m.phanNhom || '', quyCach: m.quyCach || '', maThuongHieu: m.maThuongHieu || '', brand: m.brand || '', linkSanPham: m.linkSanPham || '' });
    } else setSuaVT(null);
  }, [chiTiet]);
  const luuVaDuyetVT = async (v: ViecHeThong) => {
    const id = v.nguon?.id;
    if (!id) return;
    if (!String(suaVT?.code || '').trim() || !String(suaVT?.name || '').trim() || !String(suaVT?.unit || '').trim())
      return showError('Nhập đủ mã, tên và đơn vị tính.', 'Thiếu thông tin');
    try {
      await duyetMaVatTu(id, userProfile?.ten_that || user?.displayName || '', suaVT);
      showSuccess(`Đã lưu và duyệt mã ${String(suaVT.code).toUpperCase()}.`);
      setChiTiet(null);
    } catch { showError('Không cập nhật được.'); }
  };
  const formRong = { tieuDe: '', mota: '', nguoiNhanUid: '', duAn: '', hanChot: '', mucDo: 'vua' as const };
  const [form, setForm] = useState<any>(formRong);

  useEffect(() => {
    const loi = (ten: string) => (e: any) => console.error(`Lỗi tải ${ten}:`, e);
    const doc1 = (c: string, dat: (v: any[]) => void) =>
      onSnapshot(collection(db, c), s => dat(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi(c));

    const us = [
      doc1('supplyRequests', setDnvt),
      // Phiếu gia công ngoài của xưởng tách riêng (việc riêng bên dưới)
      doc1('purchaseRequests', v => { setDnmh(v.filter(d => d.phamVi !== 'xuong_gcn')); setGcn(v.filter(d => d.phamVi === 'xuong_gcn')); }),
      doc1('purchaseOrders', setPo),
      onSnapshot(query(collection(db, 'materialBOM'), where('giaCongNgoai', '==', true)), s => setBomGCN(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi('materialBOM')),
      doc1('materialBOM', setBomKt),
      onSnapshot(query(collection(db, 'kh_inventory'), where('canRaSoat', '==', true)), s => setVatTuMoi(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi('kh_inventory')),
      doc1('export_proposals', setYeuCauXuat),
      doc1('paymentRequests', setDntt),
      doc1('projectConfigs', v => { setDuAn(v); setLoading(false); }),
      doc1('projectBOQ', setBoq),
      doc1('constructionLogs', setNhatKy),
      doc1('qualityRecords', setHoSoCL),
      doc1('contracts', v => setHopDongs(v as HopDong[])),
      doc1('financeTransactions', setThuChi),
      doc1('personalTasks', v => setViecGiao(v as ViecGiao[])),
      doc1('users', setNguoiDung),
      doc1('hrLeave', v => setDonNghi(v as DonNghi[])),
      doc1('hrPayroll', setBangLuong),
      doc1('hrEquipmentRequests', v => setDeNghiTB(v as DeNghiThietBi[])),
      doc1('hrEmployees', v => setNhanVien(v.map(x => ({ hopDong: [], ...x })) as NhanVien[])),
    ];
    return () => us.forEach(u => u());
  }, []);

  /**
   * Việc hệ thống: chỉ sinh việc ở những bước mà người đang đăng nhập được làm —
   * bước phê duyệt theo ma trận ở Nhân sự & phân quyền, việc thao tác theo màn hình
   * được vào. Đổi phân quyền là danh sách việc của từng người đổi theo.
   */
  const { cuaDuAn: hoSoKT, theoDuAn: hoSoKTTheoDuAn } = useDuLieuSanXuat();
  const { ds: dsGNCT } = useGiaoNhanCongTruong();
  const dsDuAnKD = useDuAnKinhDoanh();
  const dsThauPhu = useDeNghiThauPhu();
  const { ds: dsDonXuong } = useDonXuong();
  const dsXuongDT = useXuongDoiTac();
  const vieHeThong = useMemo<ViecHeThong[]>(() => {
    const ds: ViecHeThong[] = [];
    const them = (v: ViecHeThong) => ds.push(v);
    const homNay = new Date().toISOString().slice(0, 10);
    const vao = (tab: string, cu: string[]) => quyen.duocVaoTab(tab, cu);
    /** Ngày cần giao của phiếu (theo phiếu, không có thì sớm nhất trong các dòng) */
    const canGiao = (d: any): string => d?.ngayCanGiao || ngaySomNhat((d?.items || d?.dong || []).map((i: any) => i.ngayCanGiao));
    const ghiCanGiao = (d: any) => { const n = canGiao(d); return n ? ` · cần giao ${ngayVNGiao(n)}` : ''; };
    /** Cần giao trong ≤ 3 ngày / đã trễ → việc ưu tiên cao */
    const gapGiao = (d: any) => !!hanCanGiao(canGiao(d))?.gap;

    if (quyen.duocDuyet('duyet_dncc')) {
      dnvt.filter(d => d.status === 'pending').forEach(d => them({ nguon: d,
        id: `dnvt_${d.id}`, tieuDe: `Duyệt đề nghị cung ứng ${d.soPhieu || ''}`.trim(),
        mota: `${d.projectCode || ''} · ${(d.items || []).length} mã vật tư${ghiCanGiao(d)}`,
        phanHe: 'Chuỗi cung ứng', tab: 'supply-request', mucDo: 'cao',
        phieu: { collection: 'supplyRequests', id: d.id },
      }));
    }
    // ĐNVT đã duyệt còn vật tư phải mua mà chưa có ĐNMH: Mua hàng lập ĐNMH, ưu tiên theo ngày cần giao
    if (vao('purchase-request', ['admin', 'mod_x2'])) {
      // Giống bảng "Vật tư đã đề nghị": mã (theo dự án) đã nằm trong một ĐNMH là đã lập
      const daCoDNMH = new Set<string>();
      dnmh.filter(m => m.status !== 'rejected').forEach(m => (m.items || []).forEach((i: any) => daCoDNMH.add(`${m.projectCode}|${String(i.materialCode || '').toUpperCase()}`)));
      dnvt.filter(d => d.status === 'approved' && !d.tuMua && d.loaiDN !== 'cong_truong_mua' && d.soPhieu
        && (d.items || []).some((i: any) => Number(i.phaiMua) > 0 && !daCoDNMH.has(`${d.projectCode}|${String(i.materialCode || '').toUpperCase()}`))).forEach(d => them({ nguon: d,
        id: `dnvt_dnmh_${d.id}`, tieuDe: `Lập ĐNMH cho ${d.soPhieu}`,
        mota: `${d.projectCode || ''} · ${(d.items || []).filter((i: any) => Number(i.phaiMua) > 0).length} mã phải mua${ghiCanGiao(d)}`,
        phanHe: 'Chuỗi cung ứng', tab: 'purchase-request', mucDo: gapGiao(d) ? 'cao' : 'vua',
        phieu: { collection: 'supplyRequests', id: d.id },
      }));
    }
    if (vao('purchase-request', ['admin', 'mod_x2'])) {
      dnmh.filter(laChoBaoGia).forEach(d => them({ nguon: d,
        id: `dnmh_bg_${d.id}`, tieuDe: `Chờ báo giá · ${d.soPhieu || 'ĐNMH'}`,
        mota: `${d.projectCode || ''} · ${(d.items || []).length} dòng vật tư${ghiCanGiao(d)}`,
        phanHe: 'Chuỗi cung ứng', tab: 'purchase-request', mucDo: gapGiao(d) ? 'cao' : 'vua',
        phieu: { collection: 'purchaseRequests', id: d.id },
      }));
    }
    if (quyen.duocDuyet('duyet_dnmh')) {
      dnmh.filter(laChoDuyetBG).forEach(d => them({ nguon: d,
        id: `dnmh_duyet_${d.id}`, tieuDe: `Duyệt báo giá ${d.soPhieu || 'ĐNMH'}`,
        mota: `${d.projectCode || ''} · đủ báo giá và NCC, chờ duyệt để phát hành đơn đặt hàng${ghiCanGiao(d)}`,
        phanHe: 'Chuỗi cung ứng', tab: 'purchase-request', mucDo: 'cao',
        phieu: { collection: 'purchaseRequests', id: d.id },
      }));
    }
    if (vao('supplier-orders', ['admin', 'mod_x2'])) {
      po.filter(d => d.status === 'issued' && d.dnmhDuyetBoi && d.phamVi !== 'xuong_gcn').forEach(d => them({ nguon: d,
        id: `po_gui_${d.id}`, tieuDe: `Gửi đơn ${d.soPO || ''} cho ${d.supplierName || 'NCC'}`,
        mota: `${d.projectCode || ''} · đơn đã duyệt, chưa gửi nhà cung cấp${ghiCanGiao(d)}`,
        phanHe: 'Chuỗi cung ứng', tab: 'supplier-orders', mucDo: gapGiao(d) ? 'cao' : 'vua',
        phieu: { collection: 'purchaseOrders', id: d.id },
      }));
    }
    // Đề nghị cung cấp thầu phụ / đội nhóm: duyệt báo giá, giao thầu
    dsThauPhu.forEach(p => {
      const t = trangThaiTP(p);
      // Duyệt 2 bước: Trưởng BP dự án → CEO
      const buocTP = p.status === 'cho_qlda' ? 'dntp_qlda' : p.status === 'cho_ceo' ? 'dntp_ceo' : '';
      if (buocTP && quyen.duocDuyet(buocTP)) them({ nguon: p,
        id: `dntp_duyet_${p.id}`, tieuDe: `${buocTP === 'dntp_qlda' ? 'Trưởng BP dự án' : 'CEO'} duyệt ${p.loai === 'cung_ung' ? 'cung ứng' : (p as any).nhomCU === 'giao_khoan' ? 'giao khoán (thầu phụ)' : (p as any).nhomCU === 'nhan_cong' ? `nhân công (${p.loai === 'cong_nhat' ? 'công nhật' : 'đội nhóm'})` : 'thầu phụ / đội'} ${p.soPhieu}`,
        mota: `${p.projectCode} · ${p.items.length} đầu mục · ${(p.items.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0)).toLocaleString('vi-VN')} đ`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
        phieu: { collection: 'subcontractRequests', id: p.id },
      });
      if ((t.buoc === 1 || t.buoc === 3 || t.buoc === 4) && p.createdBy === user?.uid) them({ nguon: p,
        id: `dntp_${p.id}`, tieuDe: `${t.buoc === 1 ? (t.duGia ? 'Trình duyệt' : 'Thu báo giá') : t.buoc === 3 ? 'Thực hiện hợp đồng' : t.hdDu === false ? 'Upload hợp đồng đã ký' : (p.loai === 'cung_ung' ? 'Giao nhận hàng hoá' : 'Nghiệm thu · quyết toán')} ${p.soPhieu}`,
        mota: `${p.projectCode} · ${t.phu || t.text}`, phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
        phieu: { collection: 'subcontractRequests', id: p.id },
      });
    });
    // Kinh doanh gửi dự án (BOQ, bản vẽ tham khảo): Quản lý dự án tạo dự án chính thức
    if (roles.some(r => ['project_manager', 'project_lead'].includes(r)) || quyen.laCeo) {
      dsDuAnKD.filter(k => k.trangThai === 'cho_qlda').forEach(k => them({ nguon: k,
        id: `duankd_${k.id}`, tieuDe: `Tạo dự án từ ${k.maKD} — ${k.tenDuAn}`,
        mota: `${k.customerCode} · Sale ${k.taoBoi} · ${(k.boq || []).length} BOQ tham khảo, ${(k.banVe || []).length} bản vẽ`,
        phanHe: 'Dự án', tab: 'project-registry', mucDo: 'vua',
        phieu: { collection: 'salesProjects', id: k.id },
      }));
    }
    // Giao nhận công trường có mục ngoài WBS / vượt WBS: QLDA duyệt rồi CEO duyệt
    dsGNCT.forEach(p => {
      const buoc = p.trangThai === 'cho_qlda' ? 'gnct_ngoai_wbs_qlda' : p.trangThai === 'cho_ceo' ? 'gnct_ngoai_wbs_ceo' : '';
      // Quản lý dự án (cấp dự án) chỉ duyệt phiếu của dự án mình phụ trách
      const khongPhaiDuAnToi = buoc === 'gnct_ngoai_wbs_qlda' && chiDuAnPhuTrach(roles) && !!p.qldaUid && p.qldaUid !== user?.uid;
      if (buoc && !khongPhaiDuAnToi && quyen.duocDuyet(buoc)) them({ nguon: p,
        id: `gnct_${p.id}`, tieuDe: `${p.trangThai === 'cho_qlda' ? 'QLDA' : 'CEO'} duyệt giao nhận ${p.soPhieu}`,
        mota: `${p.projectCode} · ${p.taoBoi} · ${(p.canDuyet || []).join('; ')}`,
        phanHe: 'Dự án', tab: 'site-receipt', mucDo: 'vua',
        phieu: { collection: 'siteDeliveries', id: p.id },
      });
    });
    // ĐNVT / cung ứng công trường (từ WBS): Trưởng BP dự án duyệt rồi CEO duyệt, sau đó mới sang Mua hàng / Thanh toán
    dnvt.forEach(d => {
      const buoc = d.status === 'cho_qlda' ? 'dnvt_ct_qlda' : d.status === 'cho_ceo' ? 'dnvt_ct_ceo' : '';
      if (!buoc || !quyen.duocDuyet(buoc)) return;
      const tuMua = d.loaiDN === 'cong_truong_mua';
      them({ nguon: d,
        id: `dnvt_ct_${d.id}`, tieuDe: `${buoc === 'dnvt_ct_qlda' ? 'Trưởng BP dự án' : 'CEO'} duyệt ${d.nhomCU === 'gia_cong' ? 'đề nghị gia công' : 'ĐNVT công trường'} ${d.soPhieu}`,
        mota: `${d.projectCode} · ${tuMua ? `Công trường tự mua ${(Number(d.tongTien) || 0).toLocaleString('vi-VN')} đ` : 'Chuyển Mua hàng xử lý'} · ${(d.items || []).length} dòng · ${d.createdByName || ''}${ghiCanGiao(d)}`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
        phieu: { collection: 'supplyRequests', id: d.id },
      });
    });
    // Hàng về do KHO xác nhận nhận hàng — mua hàng chỉ theo dõi trạng thái đơn
    if (quyen.duocDuyet('kho_nhan_hang')) {
      dsChoNhan(po, dnmh, dntt).forEach(d => them({ nguon: d,
        id: `kho_nhan_${d.nguon}_${d.id}`, tieuDe: `Nhận hàng đơn ${d.soDon}`,
        mota: `${d.projectCode} · ${d.supplierName || ''} · ${d.dong.length} mã · kho kiểm và xác nhận số lượng thực nhận${ghiCanGiao(d)}${d.ngayGiaoDuKien ? ` · giao dự kiến ${ngayVNGiao(d.ngayGiaoDuKien)}` : ''}`,
        phanHe: 'Kho', tab: 'goods-receipt', mucDo: (d.ngayGiaoDuKien && d.ngayGiaoDuKien <= homNay) || gapGiao(d) ? 'cao' : 'vua',
        phieu: { collection: d.nguon === 'po' ? 'purchaseOrders' : 'purchaseRequests', id: d.id },
      }));
    }

    // ĐNTT thầu phụ / đội (lập ở Scope thi công): Trưởng BP dự án → CEO duyệt trước khi tới Kế toán
    dntt.filter(d => (d.nguon === 'thau_phu' || d.nguon === 'cong_truong_mua') && (d.status === 'cho_qlda' || d.status === 'cho_ceo')).forEach(d => {
      const b = d.status === 'cho_qlda' ? 'tttp_tbp' : 'tttp_ceo';
      if (!quyen.duocDuyet(b)) return;
      them({ nguon: d,
        id: `tttp_${d.id}`, tieuDe: `${b === 'tttp_tbp' ? 'Trưởng BP dự án' : 'CEO'} duyệt thanh toán ${d.soPhieu || ''} · ${d.nguon === 'thau_phu' ? (d.loaiTP === 'cung_ung' ? 'cung ứng' : 'thầu phụ / đội') : 'công trường tự mua'}`,
        mota: `${d.projectCode} · ${d.supplierName || ''} · ${d.soGK || ''} · ${(Number(d.soTien) || 0).toLocaleString('vi-VN')} đ`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'cao',
        phieu: { collection: 'paymentRequests', id: d.id },
      });
    });
    const buocTT: [string, string, (d: any) => string, string, ViecHeThong['mucDo']][] = [
      ['draft', 'dntt_ngan_sach', d => `${d.supplierName || ''} · ${(Number(d.soTien) || 0).toLocaleString('vi-VN')} đ`, 'Kiểm soát ngân sách', 'cao'],
      ['ns_ok', 'dntt_ceo', d => `${d.supplierName || ''} · ${(Number(d.soTien) || 0).toLocaleString('vi-VN')} đ`, 'CEO duyệt', 'cao'],
      ['ceo_ok', 'dntt_ke_hoach', d => `${d.supplierName || ''} · đã qua CEO`, 'Lên kế hoạch chi', 'vua'],
      ['scheduled', 'dntt_chi_tien', d => `${d.supplierName || ''} · kế hoạch ${d.ngayKeHoach || ''}`, 'Chi tiền', 'cao'],
    ];
    buocTT.forEach(([tt, buoc, mota, ten, md]) => {
      if (!quyen.duocDuyet(buoc)) return;
      dntt.filter(d => d.status === tt).forEach(d => {
        // ĐNTT thầu phụ / đội lập ở Scope thi công: Kế toán lập phiếu chi ngay ở Quản lý Thu Chi
        const tp = (d.nguon === 'thau_phu' || (d.nguon === 'cong_truong_mua' && !!d.soGK)) && tt === 'ceo_ok';
        them({ nguon: d,
          id: `tt_${buoc}_${d.id}`, tieuDe: tp ? `Lập phiếu chi ${d.soPhieu || ''} · ${d.nguon === 'thau_phu' ? (d.loaiTP === 'cung_ung' ? 'cung ứng' : 'thầu phụ / đội') : 'công trường tự mua'}` : `${ten} ${d.soPhieu || ''}`.trim(),
          mota: tp ? `${d.projectCode} · ${d.supplierName || ''} · ${d.soGK || ''} · ${(Number(d.soTien) || 0).toLocaleString('vi-VN')} đ${d.hanThanhToan ? ` · hạn ${String(d.hanThanhToan).split('-').reverse().join('/')}` : ''}` : mota(d),
          phanHe: 'Thanh toán', tab: tp ? 'finance-transactions' : 'payment',
          mucDo: tp && d.hanThanhToan && d.hanThanhToan <= new Date().toISOString().slice(0, 10) ? 'cao' : md,
          phieu: { collection: 'paymentRequests', id: d.id },
        });
      });
    });

    // WBS phân bổ cho Công trường chưa có ĐNVT → QLDA / CHT tạo đề nghị vật tư
    wbsMuaHangChoLap(boq, dnvt, duAn, dsThauPhu).forEach(n => {
      if (!n.choLap.length || !duocLapDNVTWBS(roles, duAn.find(p => p.projectCode === n.projectCode), user?.uid)) return;
      them({ nguon: n,
        id: `wbsmh_${n.projectCode}`, tieuDe: `Lập đề nghị cung ứng cho WBS công trường ${n.projectCode}`,
        mota: `${n.projectName} · ${n.choLap.length} đầu mục phân bổ Công trường chưa phân rã / lập đề nghị cung ứng ở Scope thi công${n.daChotWBS ? '' : ' · WBS chưa chốt'}`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
      });
    });

    const chotWbs = quyen.duocDuyet('chot_wbs');
    const batDauSX = quyen.duocDuyet('bat_dau_sx') && vao('production-orders', ['admin', 'mod_x1', 'mod_x2', 'mod_qc', 'member']);
    const taoLenhSX = quyen.duocDuyet('tao_don_hang_sx') && vao('production-orders', ['admin']);
    const mucNhaMayDA = demMucNhaMay(boq);
    const laKyThuat = vao('engineering', ['admin', 'mod_x1']);
    const vtCuaToi = userProfile?.roles || [];
    const laTruongKT = vtCuaToi.includes('technical_manager') || vtCuaToi.includes('admin') || vtCuaToi.includes('mod_x1');
    const laNVKT = vtCuaToi.includes('technical_staff');
    const ghiNhatKy = vao('construction-log', ['admin', 'mod_x1', 'mod_x2']);
    duAn.filter(d => d.projectCode && !d.isCompleted).forEach(d => {
      const coBOQ = boq.some(b => b.projectCode === d.projectCode);
      if (chotWbs && coBOQ && !d.wbsChotBoi) them({ nguon: d,
        id: `wbs_${d.id}`, tieuDe: `Chốt WBS dự án ${d.projectCode}`,
        mota: `${d.projectName || ''} · chốt xong hệ thống mới thông báo Kế hoạch lập lệnh sản xuất`,
        phanHe: 'Quản lý dự án', tab: 'project-registry', mucDo: 'vua',
      });
      // Lệnh sản xuất: Kế hoạch tạo tay → KT cập nhật hồ sơ → duyệt lệnh thủ công
      if (taoLenhSX && canLenhSX(d, mucNhaMayDA) && !d.donHangSXLuc) them({ nguon: d,
        id: `lsx_tao_${d.id}`, tieuDe: `Lập lệnh sản xuất ${d.projectCode}`,
        mota: `${d.projectName || ''} · đã nhận thông báo chốt WBS ${d.thongBaoLenhSX?.luc || d.wbsChotLuc || ''}${d.thongBaoLenhSX?.soDauMuc ? ` · ${d.thongBaoLenhSX.soDauMuc} đầu mục Nhà máy` : ''}, chờ Kế hoạch lập lệnh`,
        phanHe: 'Sản xuất', tab: 'production-orders', mucDo: 'vua',
      });
      const hs = hoSoKT(d.projectCode);
      // WBS cập nhật làm đổi BOQ Nhà máy → Kỹ thuật bổ sung hồ sơ liên quan rồi xác nhận
      if ((laTruongKT || laNVKT) && canCapNhatHoSo(d.boqThayDoi, { phienBan: hs.boqDaXemPB })) them({ nguon: d,
        id: `boq_doi_${d.id}_${d.boqThayDoi.phienBan}`, tieuDe: `BOQ Nhà máy ${d.projectCode} đã thay đổi — bổ sung hồ sơ kỹ thuật`,
        mota: `${d.projectName || ''} · bản ${d.boqThayDoi.phienBan} (${d.boqThayDoi.luc} · ${d.boqThayDoi.boi}): thêm ${d.boqThayDoi.them.length}, bỏ ${d.boqThayDoi.bo.length}, đổi ${d.boqThayDoi.doi.length} đầu mục`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: 'cao',
      });
      if (laKyThuat && d.donHangSXLuc && !d.sanXuatBatDauLuc && (hs.daPhatHanh === 0 || d.lenhSX?.yeuCauKT)) them({ nguon: d,
        id: `lsx_kt_${d.id}`, tieuDe: `Cập nhật hồ sơ sản xuất ${d.projectCode}`,
        mota: d.lenhSX?.yeuCauKT ? `Yêu cầu từ ${d.lenhSX.yeuCauKT.boi}: ${d.lenhSX.yeuCauKT.noiDung}` : `Lệnh ${d.lenhSX?.so || ''} đã tạo · ${hs.daPhatHanh}/${hs.tong} cấu kiện có hồ sơ`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: d.lenhSX?.uuTien === 'gap' ? 'cao' : 'vua',
      });
      // Bản vẽ sản xuất: trưởng KT kiểm từng tiêu chí, NV KT dựng lại khi bị trả
      if (laTruongKT && hs.banVe.trangThai === 'cho_kiem') them({ nguon: d,
        id: `bv_kiem_${d.id}`, tieuDe: `Kiểm bản vẽ sản xuất ${d.projectCode}`,
        mota: `${hs.banVe.guiKiemBoi || 'KTV'} đã gửi kiểm · đạt ${hs.banVe.daDat}/6 tiêu chí`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: 'vua',
      });
      if (laNVKT && hs.banVe.trangThai === 'can_sua') them({ nguon: d,
        id: `bv_sua_${d.id}`, tieuDe: `Dựng lại bản vẽ sản xuất ${d.projectCode}`,
        mota: `${hs.banVe.khongDat} tiêu chí không đạt — sửa rồi gửi kiểm lại`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: 'cao',
      });
      if (batDauSX && d.donHangSXLuc && !d.sanXuatBatDauLuc && hs.daPhatHanh > 0) them({ nguon: d,
        id: `sx_${d.id}`, tieuDe: `Phê duyệt lệnh sản xuất ${d.projectCode}`,
        mota: `${d.projectName || ''} · KT đã phát hành hồ sơ ${hs.daPhatHanh}/${hs.tong} cấu kiện`,
        phanHe: 'Sản xuất', tab: 'production-orders', mucDo: d.lenhSX?.uuTien === 'gap' ? 'cao' : 'vua',
      });
      const coCongTruong = boq.some(b => b.projectCode === d.projectCode && chuanBoPhan(b.boPhan) === 'cong_truong');
      if (ghiNhatKy && coCongTruong && !nhatKy.some(n => n.projectCode === d.projectCode && n.ngay === homNay)) them({ nguon: d,
        id: `nk_${d.id}`, tieuDe: `Ghi nhật ký thi công ${d.projectCode}`,
        mota: `${d.projectName || ''} · chưa có nhật ký cho hôm nay`,
        phanHe: 'Thi công', tab: 'construction-log', mucDo: 'vua',
      });
    });

    // ── Hồ sơ chất lượng ──
    const vaoHSCL = vao('quality-dossier', ['admin', 'mod_x1', 'mod_x2', 'mod_qc']);
    hoSoCL.filter(r => r.loai === 'ncr').forEach(r => {
      const quaHan = !!r.hanXuLy && r.hanXuLy < homNay;
      if ((r.trangThai === 'mo' || r.trangThai === 'dang_xu_ly') && user?.uid && r.phuTrachUid === user.uid) them({ nguon: r,
        id: `ncr_kp_${r.id}`, tieuDe: `Khắc phục ${r.soPhieu}`,
        mota: `${r.projectCode} · ${r.doiTuong}${r.hanXuLy ? ` · hạn ${ngayVN(r.hanXuLy)}${quaHan ? ' (quá hạn)' : ''}` : ''}`,
        phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: quaHan || r.mucDo === 'nghiem_trong' ? 'cao' : 'vua',
        phieu: { collection: 'qualityRecords', id: r.id },
      });
      if (r.trangThai === 'cho_xac_nhan' && vaoHSCL && quyen.duocDuyet('dong_ncr')) them({ nguon: r,
        id: `ncr_dong_${r.id}`, tieuDe: `Xác nhận đóng ${r.soPhieu}`,
        mota: `${r.projectCode} · ${r.doiTuong} · ${r.phuTrachTen || ''} đã báo khắc phục xong`,
        phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: 'vua',
        phieu: { collection: 'qualityRecords', id: r.id },
      });
    });
    if (vaoHSCL && quyen.duocDuyet('chot_ho_so_cl')) {
      hoSoCL.filter(r => r.loai === 'mau' || r.loai === 'shop').forEach(r => {
        const laShop = r.loai === 'shop';
        const lanTrinh = laShop ? `lần ${r.lan || 1}` : `Rev.${String(r.lan || 1).padStart(2, '0')}`;
        const doiTuong = laShop ? `shop drawing ${r.maBanVe || r.soPhieu}` : `mẫu ${r.soPhieu}`;
        if (r.trangThai === 'da_trinh' && r.hanPhanHoi && r.hanPhanHoi < homNay) them({ nguon: r,
          id: `mau_dd_${r.id}`, tieuDe: `Đôn đốc phản hồi ${doiTuong}`,
          mota: `${r.projectCode} · ${r.tenMau} ${lanTrinh} · ${r.benDuyet || ''} quá hạn ${ngayVN(r.hanPhanHoi)}`,
          phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: 'cao',
          phieu: { collection: 'qualityRecords', id: r.id },
        });
        if (r.trangThai === 'khong_duyet') them({ nguon: r,
          id: `mau_tl_${r.id}`, tieuDe: `Trình lại ${doiTuong}`,
          mota: `${r.projectCode} · ${r.tenMau} · ${lanTrinh} không được duyệt`,
          phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: 'vua',
          phieu: { collection: 'qualityRecords', id: r.id },
        });
      });
      hoSoCL.filter(r => r.loai === 'nghiem_thu' && r.trangThai === 'cho_nghiem_thu' && r.ngayNghiemThu && r.ngayNghiemThu <= homNay).forEach(r => them({ nguon: r,
        id: `nt_${r.id}`, tieuDe: `Nghiệm thu ${r.soPhieu}`,
        mota: `${r.projectCode} · ${r.maWBS} ${r.tenCongViec || ''} · hẹn ${ngayVN(r.ngayNghiemThu)}`,
        phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: r.ngayNghiemThu < homNay ? 'cao' : 'vua',
        phieu: { collection: 'qualityRecords', id: r.id },
      }));
    }

    // ── Hành chính nhân sự ──
    /**
     * Phiếu cá nhân (nghỉ phép, vật tư thiết bị, công tác, tạm ứng, thanh toán, giải chi):
     * CEO duyệt trước (hoặc người CEO uỷ quyền ở bước "ceo_duyet_ca_nhan"), duyệt xong mới
     * hiện việc cho phòng ban xử lý (HCNS, hành chính, kế toán).
     */
    const laNguoiDuyet = (nguoiLam: string | undefined) => !!user?.uid && quyen.coTheDuyetCaNhan({ taoUid: nguoiLam });
    const hoiLyDo = () => (window.prompt('Lý do từ chối:') || '').trim();
    const tenToi = userProfile?.ten_that || user?.displayName || '';

    donNghi.filter(d => d.trangThai === 'cho_duyet' && laNguoiDuyet((d as any).nvUid || d.taoUid)).forEach(d => them({ nguon: d,
      id: `nghi_${d.id}`, tieuDe: `Duyệt đơn nghỉ của ${d.hoTen}`,
      mota: `${d.phongBan} · ${ngayVN(d.tuNgay)}${d.denNgay !== d.tuNgay ? ` → ${ngayVN(d.denNgay)}` : ''} · ${d.soNgay} ngày · ${d.lyDo}`,
      phanHe: 'Nghỉ phép', tab: 'hr-attendance', mucDo: 'vua',
      phieu: { collection: 'hrLeave', id: d.id },
      duyet: () => xuLyDonNghi(d.id, true, tenToi).then(() => showSuccess(`Đã duyệt đơn nghỉ của ${d.hoTen}.`)).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) xuLyDonNghi(d.id, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    deNghiTB.filter(d => d.trangThai === 'cho_quan_ly' && laNguoiDuyet(d.taoUid)).forEach(d => them({ nguon: d,
      id: `tb_${d.id}`, tieuDe: `Duyệt đề nghị thiết bị của ${d.hoTen}`,
      mota: `${d.tenThietBi}${d.soLuong > 1 ? ` × ${d.soLuong}` : ''} · ${d.lyDo}${d.canTruoc ? ` · cần trước ${ngayVN(d.canTruoc)}` : ''}`,
      phanHe: 'Thiết bị', tab: 'hr-office', mucDo: 'vua',
      phieu: { collection: 'hrEquipmentRequests', id: d.id },
      duyet: () => xuLyDeNghiTB(d.id, true, tenToi).then(() => showSuccess('Đã duyệt, chuyển hành chính cấp phát.')).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) xuLyDeNghiTB(d.id, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    // Đề nghị công tác: CEO duyệt, kế toán chi tạm ứng / duyệt quyết toán, người đi gửi quyết toán
    dsCongTac.filter(p => p.trangThai === 'cho_duyet' && laNguoiDuyet(p.nvUid || p.taoUid)).forEach(p => them({ nguon: p,
      id: `ct_${p.id}`, tieuDe: `Duyệt đề nghị công tác của ${p.hoTen}`,
      mota: `${p.soPhieu} · ${p.noiDen}${p.projectCode ? ` (${p.projectCode})` : ''} · ${ngayVN(p.tuNgay)}${p.denNgay !== p.tuNgay ? ` → ${ngayVN(p.denNgay)}` : ''} · dự toán ${p.tongDuToan.toLocaleString('vi-VN')} đ${p.tamUng ? ` · tạm ứng ${p.tamUng.toLocaleString('vi-VN')} đ` : ''}`,
      phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: p.tuNgay <= homNay ? 'cao' : 'vua',
      phieu: { collection: 'hrBusinessTrips', id: p.id },
      duyet: () => duyetCongTac(p, true, tenToi).then(() => showSuccess(`Đã duyệt ${p.soPhieu}.`)).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) duyetCongTac(p, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    if (quyen.duocDuyet('chi_tam_ung_cong_tac')) {
      dsCongTac.filter(p => p.trangThai === 'da_duyet' && p.tamUng > 0).forEach(p => them({ nguon: p,
        id: `cttu_${p.id}`, tieuDe: `Chi tạm ứng công tác cho ${p.hoTen}`,
        mota: `${p.soPhieu} · ${p.tamUng.toLocaleString('vi-VN')} đ · đi ${ngayVN(p.tuNgay)} · ${p.noiDen}`,
        phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: p.tuNgay <= homNay ? 'cao' : 'vua',
        phieu: { collection: 'hrBusinessTrips', id: p.id },
      }));
      dsCongTac.filter(p => p.trangThai === 'cho_quyet_toan').forEach(p => them({ nguon: p,
        id: `ctqt_${p.id}`, tieuDe: `Duyệt quyết toán công tác của ${p.hoTen}`,
        mota: `${p.soPhieu} · thực chi ${(p.quyetToan?.tongThucChi || 0).toLocaleString('vi-VN')} đ · đã tạm ứng ${(p.chiTamUng ? p.tamUng : 0).toLocaleString('vi-VN')} đ`,
        phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: 'vua',
        phieu: { collection: 'hrBusinessTrips', id: p.id },
      }));
    }
    dsCongTac.filter(p => (p.trangThai === 'da_tam_ung' || (p.trangThai === 'da_duyet' && !p.tamUng)) && p.denNgay < homNay
      && (p.nvUid === user?.uid || p.taoUid === user?.uid)).forEach(p => them({ nguon: p,
      id: `ctgui_${p.id}`, tieuDe: `Gửi quyết toán công tác ${p.soPhieu}`,
      mota: `${p.noiDen} · về ${ngayVN(p.denNgay)} · nộp chi phí thực tế và kết quả công tác`,
      phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: 'vua',
      phieu: { collection: 'hrBusinessTrips', id: p.id },
    }));

    // Tạm ứng / thanh toán / giải chi cá nhân
    dsDeNghiCN.filter(d => d.trangThai === 'cho_duyet' && laNguoiDuyet(d.nguoiUid)).forEach(d => them({ nguon: d,
      id: `dn_${d.id}`, tieuDe: `Duyệt ${TEN_LOAI_DN[d.loai].toLowerCase()} của ${d.nguoiTen}`,
      mota: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ · ${d.lyDo}${d.projectCode ? ` · ${d.projectCode}` : ''}`,
      phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'personal-requests', mucDo: d.ngayCan && d.ngayCan <= homNay ? 'cao' : 'vua',
      phieu: { collection: 'personalRequests', id: d.id },
      duyet: () => duyetDeNghi(d, true, tenToi).then(() => showSuccess(`Đã duyệt ${d.soPhieu}.`)).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) duyetDeNghi(d, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    // Kế toán kiểm tra trước khi trình CEO: tạm ứng / thanh toán / giải chi
    if (quyen.duocDuyet('chi_tam_ung_cong_tac')) {
      dsDeNghiCN.filter(d => d.trangThai === 'cho_ke_toan').forEach(d => them({
        id: `dnkt_${d.id}`, tieuDe: `Kiểm tra ${TEN_LOAI_DN[d.loai].toLowerCase()} của ${d.nguoiTen}`,
        mota: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ · ${d.lyDo}${d.projectCode ? ` · ${d.projectCode}` : ''} — rà chứng từ, mã chi phí rồi trình CEO`,
        phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'personal-requests', mucDo: 'vua',
        phieu: { collection: 'personalRequests', id: d.id },
      }));
    }
    if (quyen.duocDuyet('chi_tam_ung_cong_tac')) {
      dsDeNghiCN.filter(d => d.trangThai === 'da_duyet').forEach(d => them({
        id: `dnchi_${d.id}`, tieuDe: `${d.loai === 'giai_chi' ? 'Hạch toán giải chi' : d.loai === 'tam_ung' ? 'Chi tạm ứng' : d.loai === 'hoan_ung' ? 'Xác nhận thu hoàn ứng' : 'Chi thanh toán'} ${d.loai === 'hoan_ung' ? 'của' : 'cho'} ${d.nguoiTen}`,
        mota: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ · ${d.lyDo}`,
        phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'personal-requests', mucDo: d.ngayCan && d.ngayCan <= homNay ? 'cao' : 'vua',
        phieu: { collection: 'personalRequests', id: d.id },
      }));
    }
    dsDeNghiCN.filter(d => tamUngChuaGiaiChi(d) && d.nguoiUid === user?.uid && d.hanGiaiChi && d.hanGiaiChi <= homNay
      && !dsDeNghiCN.some(g => (g.loai === 'giai_chi' || g.loai === 'hoan_ung') && g.tamUngId === d.id && ['cho_duyet', 'da_duyet'].includes(g.trangThai))).forEach(d => them({
      id: `dngc_${d.id}`, tieuDe: `Giải chi / hoàn ứng tạm ứng ${d.soPhieu}`,
      mota: `${conLaiTamUng(d).toLocaleString('vi-VN')} đ · ${d.lyDo} · hạn ${ngayVN(d.hanGiaiChi!)}`,
      phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'my-tasks', mucDo: d.hanGiaiChi! < homNay ? 'cao' : 'vua',
      phieu: { collection: 'personalRequests', id: d.id },
    }));

    if (quyen.duocDuyet('cap_thiet_bi') && vao('hr-office', ['admin'])) {
      deNghiTB.filter(d => d.trangThai === 'cho_cap_phat').forEach(d => them({ nguon: d,
        id: `captb_${d.id}`, tieuDe: `Cấp thiết bị cho ${d.hoTen}`,
        mota: `${d.tenThietBi}${d.soLuong > 1 ? ` × ${d.soLuong}` : ''} · CEO đã duyệt${d.canTruoc ? ` · cần trước ${ngayVN(d.canTruoc)}` : ''}`,
        phanHe: 'Thiết bị', tab: 'hr-office', mucDo: d.canTruoc && d.canTruoc <= homNay ? 'cao' : 'vua',
        phieu: { collection: 'hrEquipmentRequests', id: d.id },
      }));
    }
    if (quyen.duocDuyet('duyet_bang_luong')) {
      bangLuong.filter(b => b.trangThai === 'cho_duyet').forEach(b => them({ nguon: b,
        id: `luong_${b.id}`, tieuDe: `Duyệt bảng lương tháng ${String(b.thang).slice(5)}/${String(b.thang).slice(0, 4)}`,
        mota: `Lập bởi ${b.lapBoi || '—'} · ${b.guiLuc || ''}`, phanHe: 'Nhân sự', tab: 'hr-payroll', mucDo: 'cao',
        phieu: { collection: 'hrPayroll', id: b.id },
      }));
    }
    if (vao('hr-employees', ['admin'])) {
      const sau30 = (() => { const d = new Date(); d.setDate(d.getDate() + 30); return ngayISO(d); })();
      nhanVien.filter(n => n.trangThai !== 'nghi_viec').forEach(n => {
        const hd = hopDongHienTai(n);
        if (hd && hd.loai !== 'khong_xac_dinh' && hd.denNgay && hd.denNgay <= sau30) them({ nguon: n,
          id: `hd_${n.id}`, tieuDe: `Gia hạn hợp đồng ${n.hoTen}`,
          mota: `${NHAN_HD_NGAN[hd.loai] || ''} ${hd.denNgay < homNay ? 'đã hết hạn' : 'hết hạn'} ${ngayVN(hd.denNgay)}`,
          phanHe: 'Nhân sự', tab: 'hr-employees', mucDo: hd.denNgay < homNay ? 'cao' : 'vua',
        });
      });
    }

    // Hợp đồng khách hàng / NCC: đợt thanh toán đến hạn, hợp đồng và bảo lãnh sắp hết hạn
    const theoHD = ganGiaoDich(hopDongs, thuChi);
    // HĐ gia công ngoài do xưởng quản lý: việc về màn Hợp đồng gia công, không về phòng mua hàng
    const poGcnIds = new Set<string>(po.filter(p => p.phamVi === 'xuong_gcn').map(p => p.id));
    hopDongs.filter(h => h.trangThai === 'hieu_luc').forEach(h => {
      const khach = h.loai === 'khach';
      const xuong = !khach && laHDXuong(h, poGcnIds);
      const tab = khach ? 'contracts-customer' : xuong ? 'outsourcing-contracts' : 'contracts-supplier';
      if (!vao(tab, ['admin', 'mod_x2'])) return;
      const phanHe = khach ? 'Hợp đồng khách hàng' : xuong ? 'Hợp đồng gia công' : 'Hợp đồng NCC';
      tienDoDot(h, daTTHD(h, theoHD.get(h.id) || [])).filter(d => d.quaHan || d.sapDen).forEach(d => them({ nguon: h,
        id: `hdtt_${h.id}_${d.id}`,
        tieuDe: `${khach ? 'Đôn đốc thu' : 'Đến hạn trả NCC'} · ${d.ten}`,
        mota: `${h.soHD} · ${h.doiTacTen}${h.projectCode ? ` · ${h.projectCode}` : ''} · còn ${d.conLai.toLocaleString('vi-VN')} đ · ${d.quaHan ? `quá hạn từ ${ngayVN(d.han)}` : `hạn ${ngayVN(d.han)}`}`,
        phanHe, tab, mucDo: d.quaHan ? 'cao' : 'vua',
        phieu: { collection: 'contracts', id: h.id },
      }));
      if (h.ngayHetHan && soNgayConLai(h.ngayHetHan) <= 30) them({ nguon: h,
        id: `hdhh_${h.id}`, tieuDe: `Hợp đồng ${h.soHD} ${soNgayConLai(h.ngayHetHan) < 0 ? 'đã quá hạn' : 'sắp hết hạn'}`,
        mota: `${h.doiTacTen} · hết hạn ${ngayVN(h.ngayHetHan)} — gia hạn bằng phụ lục hoặc thanh lý`, phanHe, tab, mucDo: 'vua',
        phieu: { collection: 'contracts', id: h.id },
      });
      (h.baoLanh || []).filter(b => b.hetHan && soNgayConLai(b.hetHan) <= 30).forEach(b => them({ nguon: h,
        id: `hdbl_${h.id}_${b.id}`, tieuDe: `${NHAN_BAO_LANH[b.loai]} ${soNgayConLai(b.hetHan) < 0 ? 'đã hết hạn' : 'sắp hết hạn'}`,
        mota: `${h.soHD} · ${b.so || ''} ${b.nganHang || ''} · hết hạn ${ngayVN(b.hetHan)}`, phanHe, tab, mucDo: soNgayConLai(b.hetHan) < 0 ? 'cao' : 'vua',
        phieu: { collection: 'contracts', id: h.id },
      }));
    });

    // PO đã có hợp đồng, chưa có ĐNTT: người lập ĐNTT (ma trận phê duyệt) lập theo từng PO
    if (quyen.duocDuyet('lap_dntt')) {
      const hdNCC = hopDongs.filter(h => h.loai === 'ncc');
      po.filter(p => p.status === 'confirmed' && trangThaiPO(p, hdNCC, dntt).buoc === 5 && !dntt.some(x => x.poId === p.id && x.status !== 'rejected')).forEach(p => them({ nguon: p,
        id: `lapdntt_${p.id}`, tieuDe: `Lập ĐNTT cho ${p.soPO}`,
        mota: `${p.supplierName} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ · ${trangThaiPO(p, hdNCC, dntt).hd ? 'đã có hợp đồng' : 'dưới 20 triệu, không cần hợp đồng'}, chờ thanh toán`,
        phanHe: 'Thanh toán', tab: 'payment', mucDo: 'vua',
        phieu: { collection: 'purchaseOrders', id: p.id },
      }));
    }
    // Đơn đặt hàng NCC đã hoàn tất nhưng chưa có hợp đồng: khâu Hợp đồng lập và theo dõi
    if (vao('contracts-supplier', ['admin', 'mod_x2']) && roles.some(r => ['admin', 'ceo', 'purchasing_manager', 'accountant', 'mod_x2'].includes(r))) {
      const hdNCC = hopDongs.filter(h => h.loai === 'ncc');
      po.filter(p => p.phamVi !== 'xuong_gcn' && ['confirmed', 'received'].includes(p.status) && !mienHopDong(p) && !hdNCC.some(h => (h.poIds || []).includes(p.id))
        && !hopDongCuaPO(hdNCC, { ...p, ngay: ngayCua(p.createdAt) || homNay })).forEach(p => them({
        id: `pohd_${p.id}`, tieuDe: `Lập hợp đồng NCC cho ${p.soPO}`,
        mota: `${p.supplierName} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ · NCC đã xác nhận đơn`,
        phanHe: 'Hợp đồng NCC', tab: 'contracts-supplier', mucDo: 'vua',
        phieu: { collection: 'purchaseOrders', id: p.id },
      }));
    }

    // NCC có hợp đồng nguyên tắc: PO / báo giá chờ duyệt 2 bên (bên mua duyệt + NCC xác nhận) trước khi lập ĐNTT
    if (roles.some(r => ['admin', 'ceo', 'purchasing_manager', 'purchasing_staff', 'mod_x2'].includes(r)) || quyen.vaiTro.some(v => ['ceo', 'purchasing_manager', 'purchasing_staff'].includes(v))) {
      const hdNCC = hopDongs.filter(h => h.loai === 'ncc');
      const laBenMua = roles.some(r => ['admin', 'ceo', 'purchasing_manager'].includes(r)) || quyen.vaiTro.some(v => ['ceo', 'purchasing_manager'].includes(v));
      po.filter(p => p.phamVi !== 'xuong_gcn' && ['sent', 'confirmed', 'received'].includes(p.status) && choDuyetHaiBen(p, hdNCC))
        .filter(p => laBenMua ? true : !(p.duyet2Ben?.ncc))
        .forEach(p => them({ nguon: p,
          id: `po2ben_${p.id}`, tieuDe: `Duyệt PO/báo giá 2 bên: ${p.soPO}`,
          mota: `${p.supplierName} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ · HĐ nguyên tắc — ${!p.duyet2Ben?.benMua ? 'chờ bên mua duyệt' : 'chờ ghi nhận NCC xác nhận'}`,
          phanHe: 'Hợp đồng NCC', tab: 'contracts-supplier', mucDo: 'vua',
          phieu: { collection: 'purchaseOrders', id: p.id },
        }));
    }

    // Đơn gia công ngoài đã hoàn tất chưa có hợp đồng / chờ duyệt 2 bên: xưởng xử lý ở Hợp đồng gia công
    if (vao('outsourcing-contracts', ['admin', 'mod_x1', 'mod_x2'])) {
      const hdNCC = hopDongs.filter(h => h.loai === 'ncc');
      po.filter(p => p.phamVi === 'xuong_gcn').forEach(p => {
        const mt = `${p.supplierName} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ`;
        if (['confirmed', 'received'].includes(p.status) && !mienHopDong(p) && !hdNCC.some(h => (h.poIds || []).includes(p.id)) && !hopDongCuaPO(hdNCC, { ...p, ngay: ngayCua(p.createdAt) || homNay }))
          them({ nguon: p, id: `pohd_${p.id}`, tieuDe: `Lập hợp đồng ${p.loaiPhieu === 'vat_tu' ? 'vật tư xưởng' : 'gia công'} cho ${p.soPO}`, mota: `${mt} · NCC đã xác nhận đơn`, phanHe: 'Hợp đồng gia công', tab: 'outsourcing-contracts', mucDo: 'vua', phieu: { collection: 'purchaseOrders', id: p.id } });
        if (['sent', 'confirmed', 'received'].includes(p.status) && choDuyetHaiBen(p, hdNCC))
          them({ id: `po2ben_${p.id}`, tieuDe: `Duyệt PO/báo giá gia công 2 bên: ${p.soPO}`, mota: `${mt} · HĐ nguyên tắc gia công`, phanHe: 'Hợp đồng gia công', tab: 'outsourcing-contracts', mucDo: 'vua', phieu: { collection: 'purchaseOrders', id: p.id } });
      });
    }

    // Gia công ngoài (xưởng): thủ kho lập phiếu → Kế hoạch kiểm → CEO duyệt → Mua hàng lập ĐNMH / phát hành đơn
    const laNguoiLapGCN = quyen.laAdmin || quyen.duocDuyet('lap_dnvt_xuong');
    const laNguoiDNMHGCN = quyen.laAdmin || quyen.duocDuyet('lap_dnmh_xuong');
    // BOM phát hành có mục Gia công ngoài chưa lập đề nghị
    if (laNguoiLapGCN) mucGCNChoDeNghi(bomGCN, gcn).forEach(x => them({ nguon: x,
      id: `gcn_bom_${x.projectCode}`, tieuDe: `Lập đề nghị gia công ngoài dự án ${x.projectCode}`,
      mota: `${x.bomLoai === 'chinh' ? 'BOM chính' : 'BOM tạm'} có ${x.muc.length} mục gia công ngoài chưa đề nghị: ${x.muc.slice(0, 4).map(m => `${m.materialCode} còn ${m.conLai} ${m.unit}`).join(', ')}${x.muc.length > 4 ? '…' : ''}`,
      phanHe: 'Gia công ngoài', tab: `outsourcing?lap=gia_cong&pc=${encodeURIComponent(x.projectCode)}`, mucDo: 'vua',
    }));
    // Đơn đặt hàng của xưởng: vật tư dùng chung — thủ kho gửi NCC rồi ghi NCC xác nhận;
    // gia công ngoài — gửi NCC xong mặc định NCC đã xác nhận, không còn việc Ghi NCC xác nhận
    if (laNguoiLapGCN) po.filter(p => p.phamVi === 'xuong_gcn' && (p.status === 'issued' || (p.status === 'sent' && p.loaiPhieu === 'vat_tu'))).forEach(p => {
      const loai = p.loaiPhieu === 'vat_tu' ? 'Đề nghị vật tư xưởng' : 'Gia công ngoài';
      const mt = `${p.supplierName || ''} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ · theo ${p.nguonDNMH || ''}`;
      them({ nguon: p, id: `gcnpo_${p.status}_${p.id}`, tieuDe: p.status === 'issued' ? `Gửi NCC đơn ${p.soPO}` : `Ghi NCC xác nhận đơn ${p.soPO}`,
        mota: mt, phanHe: loai, tab: 'outsourcing', mucDo: 'vua' });
    });
    // Khoản mua nhỏ lẻ bằng quỹ thủ kho chưa đưa vào giải chi (của chính thủ kho)
    const muaChuaGC = gcn.filter(d => d.gcnTrangThai === 'da_mua_quy' && d.muaQuy?.boiUid === user?.uid && !giaiChiCuaPhieu(d, dsDeNghiCN));
    if (muaChuaGC.length) them({ nguon: muaChuaGC[0], id: 'gcn_quy_gc', tieuDe: `Giải chi quỹ thủ kho: ${muaChuaGC.length} khoản mua vật tư nhỏ lẻ`,
      mota: `${muaChuaGC.reduce((a, d) => a + (Number(d.muaQuy?.soTien) || 0), 0).toLocaleString('vi-VN')} đ chưa giải chi — lập Giải chi tạm ứng, chọn các khoản mua nhỏ lẻ xưởng`,
      phanHe: 'Đề nghị vật tư xưởng', tab: 'my-tasks', mucDo: 'vua' });
    gcn.forEach(d => {
      const mt = `${d.projectCode} · ${(d.items || []).length} mục · ${(Number(d.tongTien) || 0).toLocaleString('vi-VN')} đ${ghiCanGiao(d)}`;
      const lp = d.loaiPhieu === 'vat_tu' ? 'đề nghị vật tư xưởng' : 'gia công ngoài';
      const ph = d.loaiPhieu === 'vat_tu' ? 'Đề nghị vật tư xưởng' : 'Gia công ngoài';
      if (d.gcnTrangThai === 'cho_ke_hoach' && quyen.duocDuyet('gcn_ke_hoach_kiem')) them({ nguon: d, id: `gcn_kh_${d.id}`, tieuDe: `Kế hoạch kiểm phiếu ${lp} ${d.soPhieu}`, mota: `${mt} — lập bởi ${d.createdByName || ''}`, phanHe: ph, tab: 'outsourcing', mucDo: 'vua', phieu: { collection: 'purchaseRequests', id: d.id } });
      if (d.gcnTrangThai === 'cho_dnmh' && laNguoiLapGCN) them({ nguon: d, id: `gcn_dnmh_${d.id}`, tieuDe: `Lập ĐNMH xưởng cho ${d.soPhieu}`, mota: `${mt} — Kế hoạch ${d.keHoachKiem?.boi || ''} đã kiểm${d.lyDoTraLaiDNMH ? ` · ${d.lyDoTraLaiDNMH}` : ''}`, phanHe: ph, tab: 'outsourcing', mucDo: gapGiao(d) ? 'cao' : 'vua', phieu: { collection: 'purchaseRequests', id: d.id } });
      if (d.gcnTrangThai === 'cho_ceo' && quyen.duocDuyet('gcn_ceo_duyet')) them({ nguon: d, id: `gcn_ceo_${d.id}`,
        tieuDe: d.loaiPhieu === 'vat_tu' && !d.dnmh ? `CEO duyệt đề nghị vật tư xưởng ${d.soPhieu}` : `CEO duyệt ĐNMH xưởng ${d.dnmh?.soPhieu || d.soPhieu}`,
        mota: d.loaiPhieu === 'vat_tu' && !d.dnmh ? `${(d.items || []).length} mã — thủ kho ${d.createdByName || ''} lập, Kế hoạch ${d.keHoachKiem?.boi || ''} đã kiểm; duyệt xong chuyển Mua hàng lập ĐNMH` : `${mt} — thủ kho ${d.dnmh?.boi || ''} lập, ${(Number(d.tongTien) || 0).toLocaleString('vi-VN')} đ`, phanHe: ph, tab: 'outsourcing', mucDo: 'cao', phieu: { collection: 'purchaseRequests', id: d.id } });
      if (d.gcnTrangThai === 'da_duyet' && laNguoiLapGCN) them({ nguon: d, id: `gcn_ph_${d.id}`,
        tieuDe: d.thuKhoTuMua ? `Mua vật tư nhỏ lẻ bằng quỹ thủ kho ${d.soPhieu}` : `Phát hành đơn đặt hàng ${d.soPhieu}`,
        mota: d.thuKhoTuMua ? `${(d.items || []).length} mã · CEO duyệt ${(Number(d.tongTien) || 0).toLocaleString('vi-VN')} đ — mua, ghi mua & nhập kho, rồi giải chi` : `${mt} — CEO đã duyệt`, phanHe: ph, tab: 'outsourcing', mucDo: gapGiao(d) ? 'cao' : 'vua', phieu: { collection: 'purchaseRequests', id: d.id } });
      if (d.gcnTrangThai === 'tra_lai' && (d.createdBy === user?.uid || laNguoiLapGCN)) them({ nguon: d, id: `gcn_sua_${d.id}`, tieuDe: `Sửa phiếu ${lp} bị trả ${d.soPhieu}`, mota: `${d.lyDoTraLai || ''}`, phanHe: ph, tab: 'outsourcing', mucDo: 'vua', phieu: { collection: 'purchaseRequests', id: d.id } });
    });

    // Xưởng đối tác: CEO duyệt → xưởng nhận / sản xuất / xuất hàng → bên mình nhận hàng; người lập sửa đơn bị trả / từ chối
    const xuongCuaToi = new Set(dsXuongDT.filter(x => (x.taiKhoan || []).some(t => t.uid === user?.uid)).map(x => x.id));
    dsDonXuong.forEach(d => {
      const mt = `${d.xuongTen} · ${d.projectCode} · ${d.dong.length} mục · hạn ${d.xuongNhan?.hanCamKet || d.hanGiao}`;
      const tab = `partner-orders?id=${d.id}`;
      if (d.trangThai === 'cho_duyet' && quyen.duocDuyet('duyet_don_xdt')) them({ nguon: d, id: `dxt_ceo_${d.id}`, tieuDe: `Duyệt đơn xưởng đối tác ${d.soDon}`, mota: `${mt} — lập bởi ${d.lapBoi}`, phanHe: 'Xưởng đối tác', tab, mucDo: 'cao' });
      if (['tra_lai', 'xuong_tu_choi'].includes(d.trangThai) && (d.lapUid === user?.uid || quyen.duocDuyet('lap_don_xdt')))
        them({ nguon: d, id: `dxt_sua_${d.id}`, tieuDe: `${d.trangThai === 'tra_lai' ? 'Sửa đơn bị trả lại' : 'Xử lý đơn xưởng từ chối'} ${d.soDon}`, mota: d.lyDoTraLai || d.lyDoTuChoi || mt, phanHe: 'Xưởng đối tác', tab, mucDo: 'vua' });
      if (xuongCuaToi.has(d.xuongId)) {
        if (d.trangThai === 'cho_xuong') them({ nguon: d, id: `dxt_nhan_${d.id}`, tieuDe: `Đơn mới chờ nhận ${d.soDon}`, mota: mt, phanHe: 'Xưởng đối tác', tab, mucDo: 'cao' });
        if (d.trangThai === 'dang_sx' && treHanDXT(d)) them({ nguon: d, id: `dxt_tre_${d.id}`, tieuDe: `Đơn trễ hạn giao ${d.soDon}`, mota: mt, phanHe: 'Xưởng đối tác', tab, mucDo: 'cao' });
      }
      // Quản lý sản xuất xưởng đối tác: cấu kiện QC hoàn thiện lỗi cần xưởng làm lại
      if (['dang_sx', 'cho_xuong'].includes(d.trangThai)) {
        const cks = cauKienDon(d, projectEntries);
        const qcLoi = cks.filter(c => buocCK(c) === 'qc_loi').length;
        if (qcLoi && xuongCuaToi.has(d.xuongId)) them({ nguon: d, id: `dxt_qcloi_${d.id}`, tieuDe: `Làm lại ${qcLoi} cấu kiện QC hoàn thiện lỗi · ${d.soDon}`,
          mota: `Xem lỗi ở Quản lý sản xuất xưởng đối tác / phiếu QC, làm lại rồi yêu cầu QC lại`, phanHe: 'Xưởng đối tác', tab: 'partner-production', mucDo: 'cao' });
      }
      if (quyen.duocDuyet('nhan_hang_xdt') && ['dang_sx', 'cho_xuong'].includes(d.trangThai))
        choNhanTheoPKL(cauKienDon(d, projectEntries)).forEach((ck, pkl) => them({ nguon: d,
          id: `dxt_nh_${d.id}_${pkl}`, tieuDe: `Nhận hàng ${pkl} · ${d.soDon}`,
          mota: `${d.xuongTen} lên hàng ${ck.length} cấu kiện${ck[0]?.xe ? ` · xe ${ck[0].xe}` : ''} — giao ${d.noiGiao === 'kho' ? 'kho' : 'công trường'} dự án ${d.projectCode}`,
          phanHe: 'Xưởng đối tác', tab, mucDo: 'cao',
        }));
    });

    // Phiếu yêu cầu xuất kho: Giám đốc nhà máy duyệt → thủ kho lập phiếu xuất kho
    const laThuKho = roles.some(r => ['admin', 'warehouse_manager'].includes(r)) || quyen.vaiTro.includes('warehouse_manager');
    yeuCauXuat.forEach(r => {
      const pc = r.projectCode || (r.projectCodes || []).join(', ');
      const n = (r.items || []).length;
      if (r.status === 'pending' && quyen.duocDuyet('duyet_yeu_cau_xuat')) them({ nguon: r,
        id: `ycx_gd_${r.id}`, tieuDe: `Duyệt phiếu yêu cầu xuất kho: ${pc}`,
        mota: `${r.createdByName || r.requestedBy || ''}${r.boPhanLapTen ? ` (${r.boPhanLapTen})` : ''} · ${n} loại vật tư — Giám đốc nhà máy duyệt`,
        phanHe: 'Kho hàng', tab: 'inventory', mucDo: 'vua',
        phieu: { collection: 'export_proposals', id: r.id },
      });
      if (r.status === 'cho_xuat' && laThuKho) them({ nguon: r,
        id: `ycx_kho_${r.id}`, tieuDe: `Lập phiếu xuất kho: ${pc}`,
        mota: `${n} loại vật tư · GĐ nhà máy ${r.gdDuyetBoi || ''} đã duyệt — thủ kho lập phiếu xuất`,
        phanHe: 'Kho hàng', tab: 'inventory', mucDo: 'cao',
        phieu: { collection: 'export_proposals', id: r.id },
      });
    });

    // Mã vật tư mới do Kỹ thuật tạo: thủ kho kiểm duyệt mã và tên trước khi ghi vào kho
    if (vao('materials-catalog', ['admin', 'mod_x2', 'warehouse_manager']) || quyen.vaiTro.some(v => /\bkho\b|warehouse/i.test(v))) {
      // Dự án của từng mã: dự án lưu khi tạo mã + dự án có dòng BOM nhắc mã đó
      const duAnTheoMa = new Map<string, string[]>();
      const themDuAn = (ma: string, code: string) => {
        const m = String(ma || '').trim().toUpperCase(); const c = String(code || '').trim();
        if (!m || !c) return;
        const ds = duAnTheoMa.get(m) || [];
        if (!ds.includes(c)) ds.push(c);
        duAnTheoMa.set(m, ds);
      };
      for (const r of bomKt) themDuAn(r.materialCode, r.projectCode);
      vatTuMoi.filter(v => v.taoTu === 'ky_thuat' && v.canRaSoat).forEach(v => {
        const ma = String(v.code || '').trim().toUpperCase();
        const dsc = [...new Set([...(v.duAnTao?.code ? [String(v.duAnTao.code)] : []), ...(duAnTheoMa.get(ma) || [])])];
        const tenDuAn = (code: string) => {
          if (v.duAnTao?.code === code && v.duAnTao?.name) return v.duAnTao.name;
          return duAn.find(d => d.projectCode === code)?.projectName || '';
        };
        const duAnText = dsc.length ? dsc.map(c => tenDuAn(c) ? `${c} — ${tenDuAn(c)}` : c).join(', ') : 'chưa gắn dự án / BOM';
        them({ nguon: v, duAn: dsc.join(', '),
          id: `vtduyet_${v.id}`, tieuDe: `Duyệt mã vật tư mới ${v.code}`,
          mota: `${v.createdBy || '—'} (Kỹ thuật) tạo mã mới — Dự án: ${duAnText} — ${v.name} · ${v.unit || '—'} · ${v.category || '—'}${v.phanNhom ? ` › ${v.phanNhom}` : ''}.${v.linkSanPham ? ` Link sản phẩm: ${v.linkSanPham}.` : ' (chưa có link sản phẩm).'} Kiểm tra mã, tên và link sản phẩm, duyệt trước khi ghi vào kho.`,
          phanHe: 'Kho hàng', tab: 'materials-catalog', mucDo: 'cao',
          duyet: () => duyetMaVatTu(v.id, tenToi).then(() => showSuccess(`Đã duyệt mã ${v.code}.`)).catch(() => showError('Không duyệt được.')),
        });
      });
    }

    const thuTu = { cao: 0, vua: 1, thap: 2 } as Record<string, number>;
    return ds.sort((a, b) => thuTu[a.mucDo] - thuTu[b.mucDo]);
  }, [gcn, bomGCN, bomKt, vatTuMoi, yeuCauXuat, dnvt, dnmh, po, dntt, duAn, boq, nhatKy, hoSoCL, quyen, donNghi, bangLuong, nhanVien, deNghiTB, user, userProfile, hopDongs, thuChi, dsCongTac, dsDeNghiCN, hoSoKTTheoDuAn, dsGNCT, roles, dsDuAnKD, dsThauPhu, dsDonXuong, dsXuongDT, projectEntries]);

  /** Hồ sơ nhân viên gắn với tài khoản đang đăng nhập — để tự xin nghỉ phép */
  const hoSoCuaToi = nhanVien.find(n => n.uid && n.uid === user?.uid && n.trangThai !== 'nghi_viec');
  const donCuaToi = hoSoCuaToi ? donNghi.filter(d => d.nvId === hoSoCuaToi.id) : [];
  const deNghiCuaToi = deNghiTB.filter(d => d.taoUid === user?.uid).sort((a, b) => String(b.taoLuc).localeCompare(String(a.taoLuc)));
  const congTacCuaToi = dsCongTac.filter(p => (p.nvUid && p.nvUid === user?.uid) || p.taoUid === user?.uid);
  const deNghiCNCuaToi = dsDeNghiCN.filter(d => d.nguoiUid === user?.uid);
  const tamUngToiTon = deNghiCNCuaToi.filter(d => tamUngChuaGiaiChi(d)
    && !dsDeNghiCN.some(g => (g.loai === 'giai_chi' || g.loai === 'hoan_ung') && g.tamUngId === d.id && ['cho_duyet', 'da_duyet'].includes(g.trangThai))).reduce((a, d) => a + conLaiTamUng(d), 0);

  /** Gộp mọi đơn của tôi thành một danh sách, mới nhất trước */
  const donToi = useMemo(() => {
    const mau = (tt: string) => tt.startsWith('Chờ') || tt.startsWith('chờ') ? 'bg-amber-100 text-amber-700'
      : /Từ chối|từ chối/.test(tt) ? 'bg-rose-100 text-rose-700' : /huỷ/i.test(tt) ? 'bg-slate-200 text-slate-500' : 'bg-emerald-100 text-emerald-700';
    const ds: Array<{ key: string; sx: string; loai: string; tieuDe: string; phu?: string; trangThai: string; cls: string; hanhDong?: React.ReactNode }> = [];
    donCuaToi.forEach(d => {
      const tt = d.trangThai === 'da_duyet' ? 'Đã duyệt' : d.trangThai === 'tu_choi' ? 'Từ chối' : 'Chờ CEO duyệt';
      ds.push({ key: `n${d.id}`, sx: d.tuNgay, loai: 'Nghỉ phép', tieuDe: `${ngayVN(d.tuNgay)}${d.denNgay !== d.tuNgay ? `–${ngayVN(d.denNgay)}` : ''} · ${d.soNgay} ngày`, phu: d.lyDoTuChoi || d.lyDo, trangThai: tt, cls: mau(tt) });
    });
    deNghiCuaToi.forEach(d => {
      const tt = d.trangThai === 'cho_quan_ly' ? 'Chờ CEO duyệt' : d.trangThai === 'tu_choi' ? 'Từ chối' : NHAN_DNTB[d.trangThai][0];
      ds.push({ key: `t${d.id}`, sx: String(d.taoLuc || ''), loai: 'Vật tư, thiết bị', tieuDe: `${d.tenThietBi}${d.soLuong > 1 ? ` × ${d.soLuong}` : ''}`, phu: d.trangThai === 'da_cap' && d.taiSan?.length ? d.taiSan.join(', ') : d.lyDoTuChoi, trangThai: tt, cls: mau(tt) });
    });
    congTacCuaToi.forEach(p => {
      const tt = p.trangThai === 'cho_duyet' ? 'Chờ CEO duyệt' : NHAN_TT_CT[p.trangThai][0];
      ds.push({ key: `c${p.id}`, sx: p.tuNgay, loai: 'Công tác', tieuDe: `${p.noiDen} · ${ngayVN(p.tuNgay)}${p.denNgay !== p.tuNgay ? `–${ngayVN(p.denNgay)}` : ''}`, phu: p.lyDoTuChoi || p.soPhieu, trangThai: tt, cls: mau(tt),
        hanhDong: (p.trangThai === 'da_tam_ung' || (p.trangThai === 'da_duyet' && !p.tamUng))
          ? <button onClick={() => setQtCongTac(p)} className="text-[10px] font-black text-indigo-700 underline cursor-pointer shrink-0">Gửi quyết toán</button> : undefined });
    });
    deNghiCNCuaToi.forEach(d => {
      const [tt] = nhanTrangThaiDN(d);
      ds.push({ key: `d${d.id}`, sx: d.soPhieu, loai: TEN_NGAN_DN[d.loai],
        tieuDe: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ`, phu: d.lyDoTuChoi || d.lyDo, trangThai: tt, cls: mau(tt),
        hanhDong: tamUngChuaGiaiChi(d) && tamUngToiTon > 0
          ? <span className="flex items-center gap-2 shrink-0">
              <button onClick={() => setMoDeNghiCN('giai_chi')} className="text-[10px] font-black text-indigo-700 underline cursor-pointer">Giải chi</button>
              <button onClick={() => setMoDeNghiCN('hoan_ung')} className="text-[10px] font-black text-emerald-700 underline cursor-pointer">Hoàn ứng</button>
            </span> : undefined });
    });
    return ds.sort((a, b) => b.sx.localeCompare(a.sx));
  }, [donCuaToi, deNghiCuaToi, congTacCuaToi, deNghiCNCuaToi, tamUngToiTon]);

  const vieCuaToi = useMemo(
    () => viecGiao.filter(v => v.nguoiNhanUid === user?.uid).sort(xepViec),
    [viecGiao, user]
  );
  const vieToiGiao = useMemo(
    () => viecGiao.filter(v => v.nguoiGiaoUid === user?.uid).sort(xepViec),
    [viecGiao, user]
  );

  const chuaXong = vieCuaToi.filter(v => v.trangThai !== 'xong').length;
  const treHan = vieCuaToi.filter(v =>
    v.trangThai !== 'xong' && v.hanChot && v.hanChot < new Date().toISOString().slice(0, 10)).length;

  const giaoViec = async () => {
    if (!form.tieuDe.trim()) return showError('Nhập tên công việc.', 'Thiếu thông tin');
    if (!form.nguoiNhanUid) return showError('Chọn người nhận việc.', 'Thiếu người nhận');
    const nhan = nguoiDung.find(u => u.uid === form.nguoiNhanUid || u.id === form.nguoiNhanUid);
    setDangLuu(true);
    try {
      await addDoc(collection(db, 'personalTasks'), {
        tieuDe: form.tieuDe.trim(),
        mota: form.mota.trim(),
        nguoiNhanUid: form.nguoiNhanUid,
        nguoiNhanTen: nhan?.ten_that || nhan?.displayName || '',
        nguoiGiaoUid: user?.uid || '',
        nguoiGiaoTen: userProfile?.ten_that || user?.displayName || '',
        duAn: form.duAn || '',
        hanChot: form.hanChot || '',
        mucDo: form.mucDo,
        trangThai: 'moi',
        createdAt: serverTimestamp(),
      });
      showSuccess(`Đã giao việc cho ${nhan?.ten_that || 'người nhận'}.`);
      setShowGiao(false);
      setForm(formRong);
    } catch (err) {
      console.error('Lỗi giao việc:', err);
      showError('Không giao được việc.');
    } finally {
      setDangLuu(false);
    }
  };

  const doiTrangThai = async (v: ViecGiao, moi: ViecGiao['trangThai']) => {
    try {
      await updateDoc(doc(db, 'personalTasks', v.id), {
        trangThai: moi,
        ...(moi === 'xong' ? { xongLuc: new Date().toISOString().slice(0, 10) } : {}),
      });
      showSuccess(moi === 'xong' ? 'Đã đánh dấu hoàn thành.' : 'Đã cập nhật trạng thái.');
    } catch (err) {
      console.error('Lỗi cập nhật công việc:', err);
      showError('Không cập nhật được.');
    }
  };

  const xoaViec = (v: ViecGiao) => showConfirm({
    title: 'Xoá công việc',
    message: `Xoá "${v.tieuDe}"?`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, 'personalTasks', v.id));
        showSuccess('Đã xoá.');
      } catch (err) {
        console.error('Lỗi xoá công việc:', err);
        showError('Không xoá được.');
      }
    },
  });

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

  /** Mở màn xử lý của việc hệ thống; màn hỗ trợ liên kết sâu thì mở luôn đúng chứng từ */
  const moXuLy = (v: ViecHeThong) => {
    setChiTiet(null);
    // Giải chi quỹ thủ kho: mở luôn form Giải chi tạm ứng (chọn khoản mua nhỏ lẻ xưởng)
    if (v.id === 'gcn_quy_gc') { setMoDeNghiCN('giai_chi'); return; }
    const id = v.nguon?.id ? String(v.nguon.id) : '';
    if (id && ['supply-request', 'purchase-request', 'partner-orders', 'partner-production'].includes(v.tab)) guiLienKet(v.tab, { id });
    else if (id && v.tab === 'construction-scope') guiLienKet(v.tab, v.id.startsWith('dntp') ? { tp: id } : v.id.startsWith('dnvt_ct') ? { dnvt: id } : {});
    onNavigateToTab?.(v.tab);
  };

  const theViec = (v: ViecGiao, choToi: boolean) => {
    const tre = v.trangThai !== 'xong' && v.hanChot && v.hanChot < new Date().toISOString().slice(0, 10);
    const md = NHAN_MUC_DO[v.mucDo] || NHAN_MUC_DO.vua;
    const tt = NHAN_TT[v.trangThai] || NHAN_TT.moi;
    return (
      <div key={v.id} onClick={() => setChiTiet({ loai: 'giao', v, choToi })}
        className="bg-white rounded-lg border border-gray-100 shadow-sm px-4 py-3 cursor-pointer hover:bg-slate-100 transition-colors">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-black text-slate-800">{v.tieuDe}</span>
              <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${md.cls}`}>{md.text}</span>
              <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${tt.cls}`}>{tt.text}</span>
              {tre && (
                <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">Trễ hạn</span>
              )}
            </div>
            {v.mota && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{v.mota}</p>}
            <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
              {v.duAn && <span className="font-bold text-indigo-600">{v.duAn}</span>}
              {v.hanChot && <span className="flex items-center gap-1"><CalendarClock size={11} /> hạn {v.hanChot}</span>}
              <span>{choToi ? `Giao bởi ${v.nguoiGiaoTen || '—'}` : `Giao cho ${v.nguoiNhanTen || '—'}`}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
            {choToi && v.trangThai === 'moi' && (
              <button onClick={() => doiTrangThai(v, 'dang_lam')}
                className="px-3 py-2 rounded-lg border border-indigo-600 text-indigo-700 text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
                Nhận làm
              </button>
            )}
            {choToi && v.trangThai !== 'xong' && (
              <button onClick={() => doiTrangThai(v, 'xong')}
                className="flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer">
                <CheckCircle2 size={12} /> Xong
              </button>
            )}
            {!choToi && (
              <button onClick={() => xoaViec(v)} title="Xoá công việc"
                className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const taoMuc = async () => {
    if (!user?.uid) return;
    if (!formMuc.tieuDe.trim()) return showError('Nhập tên mục làm việc.', 'Thiếu thông tin');
    if (!formMuc.projectCode) return showError('Chọn dự án cho mục làm việc.', 'Thiếu dự án');
    if (!formMuc.cluster.trim()) return showError('Nhập cụm cần làm.', 'Thiếu cụm');
    const cauHinh = duAn.find((d: any) => d.projectCode === formMuc.projectCode || d.id === formMuc.projectCode);
    setDangLuuMuc(true);
    try {
      const id = await taoMucLamViec({
        tieuDe: formMuc.tieuDe.trim(),
        projectCode: formMuc.projectCode,
        projectName: cauHinh?.projectName || '',
        cluster: formMuc.cluster.trim(),
        moduleCode: formMuc.moduleCode.trim(),
        moduleName: '',
        nguoiTaoUid: user.uid,
        nguoiTaoTen: userProfile?.ten_that || user?.displayName || '',
        viecDauTien: formMuc.viecDauTien,
      });
      showSuccess('Đã tạo mục làm việc.');
      setMoTaoMuc(false);
      setFormMuc(mucFormRong);
      setMucDangMo(id);
    } catch (err) {
      console.error('Lỗi tạo mục làm việc:', err);
      showError('Không tạo được mục làm việc.');
    } finally {
      setDangLuuMuc(false);
    }
  };

  /** Mở một mục làm việc = mở trang riêng của mục đó */
  const mucCuaToi = dsMuc.find(m => m.id === mucDangMo);
  if (mucCuaToi) return <MucLamViecScreen muc={mucCuaToi} onBack={() => setMucDangMo('')} />;
  useEffect(() => {
    if (!chiLayViec || loading) return;
    chiLayViec([
      ...vieHeThong.map(v => ({ tieuDe: v.tieuDe, mota: v.mota, phanHe: v.phanHe, tab: v.tab, mucDo: v.mucDo })),
      ...vieCuaToi.filter(v => v.trangThai !== 'xong').map(v => ({ tieuDe: v.tieuDe, mota: [v.nguoiGiaoTen, v.duAn, v.mota].filter(Boolean).join(' · '), hanChot: v.hanChot, mucDo: v.mucDo, tab: 'my-tasks' })),
    ]);
  }, [chiLayViec, loading, vieHeThong, vieCuaToi]);
  if (chiLayViec) return null;

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <ClipboardList className="text-indigo-600" size={24} /> Công Việc Của Tôi
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {userProfile?.ten_that || user?.displayName || ''} · việc hệ thống sinh theo quyền của anh chị, kèm việc được giao tay
          </p>
        </div>
        {quyenGiaoViec && (
          <button onClick={() => { setForm(formRong); setShowGiao(true); }}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer w-fit">
            <UserPlus size={14} /> Giao việc
          </button>
        )}
      </div>

      {/* ── MỤC LÀM VIỆC: checklist riêng của từng người, gắn dự án — cụm — tủ ── */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest flex items-center gap-1.5">
            <ListChecks size={14} className="text-indigo-600" /> Mục làm việc
            {dsMuc.length > 0 && <span className="text-slate-400">({dsMuc.length})</span>}
          </span>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[10px] text-slate-500">Chỉ anh chị thấy — checklist việc cần làm để khỏi quên</span>
            <button onClick={() => { setFormMuc(mucFormRong); setMoTaoMuc(true); }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
              <Plus size={13} /> Tạo mục
            </button>
          </div>
        </div>
        {dangTaiMuc ? (
          <div className="py-8 text-center text-slate-400 text-xs"><Loader2 className="animate-spin inline mr-2" size={14} /> Đang tải…</div>
        ) : dsMuc.length === 0 ? (
          <div className="py-8 text-center px-4">
            <ListChecks size={32} className="mx-auto mb-2 text-slate-200" />
            <p className="text-xs text-slate-500">Chưa có mục nào. Bấm “Tạo mục” để lập checklist việc cần làm theo dự án — cụm — tủ.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dsMuc.map(m => {
              const soXong = m.items.filter(i => i.xong).length;
              return (
                <button key={m.id} onClick={() => setMucDangMo(m.id || '')}
                  className="w-full text-left px-4 py-3 hover:bg-slate-100 cursor-pointer flex items-center gap-3">
                  <ListChecks size={16} className="text-indigo-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-800">{m.tieuDe}</span>
                      <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
                        {soXong}/{m.items.length} việc
                      </span>
                      {m.items.length > 0 && soXong === m.items.length && (
                        <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700">Xong hết</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-indigo-600">{m.projectCode || '—'}</span>
                      <span>Cụm: {m.cluster || '—'}</span>
                      <span>{m.moduleCode ? `Tủ: ${m.moduleName || m.moduleCode}` : 'Cả cụm'}</span>
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal tạo mục làm việc */}
      {moTaoMuc && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-100 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                <ListChecks size={16} className="text-indigo-600" /> Tạo mục làm việc
              </h3>
              <button onClick={() => setMoTaoMuc(false)} className="text-slate-400 hover:text-rose-500 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Tên mục</span>
                <input value={formMuc.tieuDe} onChange={e => setFormMuc({ ...formMuc, tieuDe: e.target.value })}
                  placeholder="VD: Kiểm tra tủ bếp căn A"
                  className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-400" />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Dự án</span>
                  <select value={formMuc.projectCode} onChange={e => setFormMuc({ ...formMuc, projectCode: e.target.value })}
                    className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-400">
                    <option value="">— Chọn dự án —</option>
                    {duAn.map((d: any) => (
                      <option key={d.id || d.projectCode} value={d.projectCode}>
                        {d.projectCode}{d.projectName ? ` · ${d.projectName}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Cụm</span>
                  <input value={formMuc.cluster} onChange={e => setFormMuc({ ...formMuc, cluster: e.target.value })}
                    placeholder="VD: Bếp trên"
                    className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-400" />
                </label>
              </div>
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Tủ (không bắt buộc)</span>
                <input value={formMuc.moduleCode} onChange={e => setFormMuc({ ...formMuc, moduleCode: e.target.value })}
                  placeholder="Mã tủ, VD: CFS026_BQT"
                  className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-400" />
              </label>
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Việc đầu tiên (không bắt buộc)</span>
                <input value={formMuc.viecDauTien} onChange={e => setFormMuc({ ...formMuc, viecDauTien: e.target.value })}
                  placeholder="VD: Đo lại kích thước"
                  className="mt-1 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-400" />
              </label>
            </div>
            <div className="px-5 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end gap-3">
              <button onClick={() => setMoTaoMuc(false)}
                className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer">
                HỦY
              </button>
              <button onClick={taoMuc} disabled={dangLuuMuc}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs rounded-lg shadow cursor-pointer disabled:opacity-50 flex items-center gap-1.5">
                {dangLuuMuc ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Tạo mục
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── QUẢN LÝ CÁ NHÂN: mọi đơn từ, đề nghị của nhân viên ── */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest flex items-center gap-1.5"><UserCircle2 size={14} className="text-indigo-600" /> Quản lý cá nhân</span>
          <span className="text-[11px] text-slate-500">
            {hoSoCuaToi ? <>Quỹ phép năm còn <b className="text-emerald-700">{tinhPhepCon(hoSoCuaToi, donNghi, chHCNS).con}</b> ngày</> : 'Tài khoản chưa gắn hồ sơ nhân viên — nhờ HCNS gắn để xin nghỉ phép, đề nghị công tác'}
            {tamUngToiTon > 0 && <> · tạm ứng chưa giải chi <b className="text-indigo-700">{tamUngToiTon.toLocaleString('vi-VN')} đ</b></>}
          </span>
        </div>
        <div className="p-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {([
            { ten: 'Xin nghỉ phép', moTa: 'Phép năm, việc riêng, ốm…', Icon: CalendarPlus, mo: () => setXinNghi(true), can: !!hoSoCuaToi },
            { ten: 'Đề nghị vật tư, thiết bị', moTa: 'Cấp máy, dụng cụ, VPP', Icon: Laptop, mo: () => setMoDeNghiTB(true), can: true },
            { ten: 'Đề nghị công tác', moTa: 'Đi công trình, tỉnh, nước ngoài', Icon: Briefcase, mo: () => setMoCongTac(true), can: !!hoSoCuaToi },
            { ten: 'Đề nghị tạm ứng', moTa: 'Ứng tiền trước để chi', Icon: HandCoins, mo: () => setMoDeNghiCN('tam_ung'), can: true },
            { ten: 'Đề nghị thanh toán', moTa: 'Hoàn tiền, trả chi phí ngoài PO', Icon: ReceiptText, mo: () => setMoDeNghiCN('thanh_toan'), can: true },
            { ten: 'Giải chi', moTa: tamUngToiTon > 0 ? 'Quyết toán khoản đã ứng' : 'Chưa có khoản ứng cần giải chi', Icon: Wallet, mo: () => setMoDeNghiCN('giai_chi'), can: tamUngToiTon > 0 },
            { ten: 'Hoàn ứng', moTa: tamUngToiTon > 0 ? 'Nộp lại tiền ứng chưa dùng' : 'Chưa có khoản ứng để hoàn', Icon: Undo2, mo: () => setMoDeNghiCN('hoan_ung'), can: tamUngToiTon > 0 },
          ] as const).map(x => (
            <button key={x.ten} onClick={x.mo} disabled={!x.can}
              className="text-left p-3 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-white disabled:hover:border-slate-200 transition-colors">
              <x.Icon size={18} className="text-indigo-600" />
              <div className="text-xs font-black text-slate-800 mt-1.5">{x.ten}</div>
              <div className="text-[10px] text-slate-500 leading-tight mt-0.5">{x.moTa}</div>
            </button>
          ))}
        </div>
        {donToi.length > 0 && (
          <div className="border-t border-slate-200">
            <div className="px-4 pt-3 pb-1 text-[10px] font-black text-slate-500 uppercase tracking-widest">Đơn của tôi ({donToi.length})</div>
            <div className="divide-y divide-slate-100">
              {donToi.slice(0, xemHetDon ? 50 : 6).map(d => (
                <div key={d.key} className="px-4 py-2 flex items-center gap-3 text-xs">
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 uppercase tracking-widest shrink-0 w-28 text-center">{d.loai}</span>
                  <span className="flex-1 min-w-0 truncate text-slate-700"><b>{d.tieuDe}</b>{d.phu && <span className="text-slate-500"> · {d.phu}</span>}</span>
                  {d.hanhDong}
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg shrink-0 ${d.cls}`}>{d.trangThai}</span>
                </div>
              ))}
            </div>
            {donToi.length > 6 && (
              <button onClick={() => setXemHetDon(v => !v)} className="w-full py-2 text-[11px] font-black text-indigo-700 cursor-pointer border-t border-slate-100">
                {xemHetDon ? 'Thu gọn' : `Xem tất cả ${donToi.length} đơn`}
              </button>
            )}
          </div>
        )}
      </div>
      {moDeNghiCN && <FormDeNghiCaNhan loai={moDeNghiCN} hoSo={hoSoCuaToi} dsDeNghi={dsDeNghiCN} onClose={() => setMoDeNghiCN(null)} />}
      {moDeNghiTB && <FormDeNghiThietBi onClose={() => setMoDeNghiTB(false)} />}
      {moCongTac && hoSoCuaToi && <FormCongTac dsNV={nhanVien} nvCoDinh={hoSoCuaToi} dsPhieu={dsCongTac} onClose={() => setMoCongTac(false)} />}
      {qtCongTac && <FormQuyetToanCT p={qtCongTac} onClose={() => setQtCongTac(null)} />}
      {xinNghi && hoSoCuaToi && (
        <FormDonNghi dsNV={nhanVien} ch={chHCNS} nvCoDinh={hoSoCuaToi} onClose={() => setXinNghi(false)}
          quyPhepCon={nv => tinhPhepCon(nv, donNghi, chHCNS).con} />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ['Việc hệ thống', String(vieHeThong.length), 'text-indigo-600'],
          ['Được giao, chưa xong', String(chuaXong), 'text-slate-800'],
          ['Trễ hạn', String(treHan), treHan > 0 ? 'text-rose-600' : 'text-slate-400'],
          ['Tôi giao, chưa xong', String(vieToiGiao.filter(v => v.trangThai !== 'xong').length), 'text-amber-600'],
        ].map(([nhan, so, mau], i) => (
          <div key={i} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
            <div className={`text-xl font-black mt-1 ${mau}`}>{so}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit">
        {([
          ['he_thong', `Việc cần xử lý (${vieHeThong.length})`],
          ['duoc_giao', `Việc được giao (${chuaXong})`],
          ['toi_giao', `Việc tôi giao (${vieToiGiao.length})`],
        ] as const).map(([k, nhan]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer transition-colors ${
              tab === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
            {nhan}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
        </div>
      ) : tab === 'he_thong' ? (
        vieHeThong.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
            <CheckCircle2 size={40} className="mx-auto mb-3 text-emerald-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Không còn việc chờ xử lý</p>
            <p className="text-xs text-slate-500 mt-1">Mọi chứng từ thuộc quyền của anh chị đã được xử lý xong.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {vieHeThong.map(v => {
              const md = NHAN_MUC_DO[v.mucDo];
              return (
                <div key={v.id} onClick={() => setChiTiet({ loai: 'he_thong', v })}
                  className="bg-white rounded-lg border border-gray-100 shadow-sm px-4 py-3 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-100 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-800">{v.tieuDe}</span>
                      <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${md.cls}`}>{md.text}</span>
                      <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">{v.phanHe}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{v.mota}</p>
                    {v.duAn && <p className="text-[11px] font-bold text-indigo-600 mt-1">Dự án: {v.duAn}</p>}
                  </div>
                  {v.duyet ? (
                    <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                      {v.tuChoi && (
                        <button onClick={v.tuChoi}
                          className="px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[10px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer">
                          Từ chối
                        </button>
                      )}
                      <button onClick={v.duyet}
                        className="flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer">
                        <CheckCircle2 size={12} /> Duyệt
                      </button>
                    </div>
                  ) : (
                    <button onClick={e => { e.stopPropagation(); onNavigateToTab && onNavigateToTab(v.tab); }}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer shrink-0">
                      <Send size={12} /> Xử lý
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'duoc_giao' ? (
        vieCuaToi.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
            <Inbox size={40} className="mx-auto mb-3 text-slate-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có việc được giao</p>
          </div>
        ) : (
          <div className="space-y-3">{vieCuaToi.map(v => theViec(v, true))}</div>
        )
      ) : (
        vieToiGiao.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
            <UserPlus size={40} className="mx-auto mb-3 text-slate-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa giao việc cho ai</p>
            <p className="text-xs text-slate-500 mt-1">Bấm "Giao việc" để giao đầu việc cho người trong nhóm.</p>
          </div>
        ) : (
          <div className="space-y-3">{vieToiGiao.map(v => theViec(v, false))}</div>
        )
      )}

      {chiTiet && chiTiet.loai === 'he_thong' && chiTiet.v.phieu ? (
        <PhieuChiTietModal phieu={chiTiet.v.phieu} onClose={() => setChiTiet(null)}
          hanhDong={<>
            <button onClick={() => {
              const p = chiTiet.v.phieu; const t = chiTiet.v.tab;
              setChiTiet(null);
              if (p) yeuCauMoPhieu(p.collection, p.id);
              onNavigateToTab && onNavigateToTab(t.split('?')[0]);
            }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-indigo-600 text-indigo-700 text-sm font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer mr-auto">
              <ChevronRight size={14} /> Đến trang phiếu
            </button>
            {chiTiet.v.duyet ? (
            <>
              {chiTiet.v.tuChoi && (
                <button onClick={() => { const f = chiTiet.v.tuChoi; setChiTiet(null); f && f(); }}
                  className="px-4 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-sm font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer">
                  Từ chối
                </button>
              )}
              <button onClick={() => { const f = chiTiet.v.duyet; setChiTiet(null); f && f(); }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                <CheckCircle2 size={14} /> Duyệt
              </button>
            </>
          ) : (
            <button onClick={() => { const t = chiTiet.v.tab; setChiTiet(null); onNavigateToTab && onNavigateToTab(t); }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer">
              <Send size={14} /> Xử lý
            </button>
          )}
          </>} />
      ) : chiTiet && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setChiTiet(null)} />
          <div className="relative bg-white w-full max-w-xl rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-base font-black text-slate-900 tracking-tight">{chiTiet.v.tieuDe}</h3>
              <button onClick={() => setChiTiet(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0">
                <X size={18} />
              </button>
            </div>
            <div className="px-5 py-4 space-y-3 overflow-y-auto">
              <div className="flex items-center gap-2 flex-wrap">
                {(() => { const md = NHAN_MUC_DO[chiTiet.v.mucDo] || NHAN_MUC_DO.vua; return (
                  <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${md.cls}`}>{md.text}</span>
                ); })()}
                {chiTiet.loai === 'he_thong' ? (
                  <span className="text-[10px] font-black text-slate-500 bg-slate-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">{chiTiet.v.phanHe}</span>
                ) : (() => { const tt = NHAN_TT[chiTiet.v.trangThai] || NHAN_TT.moi; return (
                  <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${tt.cls}`}>{tt.text}</span>
                ); })()}
                {chiTiet.loai === 'giao' && chiTiet.v.trangThai !== 'xong' && chiTiet.v.hanChot && chiTiet.v.hanChot < new Date().toISOString().slice(0, 10) && (
                  <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700">Trễ hạn</span>
                )}
              </div>
              {chiTiet.loai === 'he_thong' && chiTiet.v.duAn && (
                <div>
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Dự án</div>
                  <p className="text-sm font-bold text-indigo-700">{chiTiet.v.duAn}</p>
                </div>
              )}
              <div>
                <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Nội dung công việc</div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{chiTiet.v.mota || 'Không có mô tả.'}</p>
              </div>
              {chiTiet.loai === 'he_thong' && chiTiet.v.id.startsWith('vtduyet_') && suaVT && (
                <div data-sua-vat-tu-duyet className="rounded-lg border border-slate-200 p-3 space-y-3">
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Chỉnh sửa thông tin vật tư trước khi duyệt</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={nhanCls}>Mã vật tư *</label>
                      <input value={suaVT.code} onChange={e => setSuaVT({ ...suaVT, code: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} data-sua-ma-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Đơn vị tính *</label>
                      <input value={suaVT.unit} onChange={e => setSuaVT({ ...suaVT, unit: e.target.value })} className={inputCls} data-sua-dvt-vt />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={nhanCls}>Tên vật tư *</label>
                      <input value={suaVT.name} onChange={e => setSuaVT({ ...suaVT, name: e.target.value })} className={inputCls} data-sua-ten-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Nhóm vật tư</label>
                      <input value={suaVT.category} onChange={e => setSuaVT({ ...suaVT, category: e.target.value })} className={inputCls} data-sua-nhom-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Mã nhóm</label>
                      <input value={suaVT.maNhom} onChange={e => setSuaVT({ ...suaVT, maNhom: e.target.value.toUpperCase() })} className={`${inputCls} font-mono`} data-sua-ma-nhom-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Phân nhóm</label>
                      <input value={suaVT.phanNhom} onChange={e => setSuaVT({ ...suaVT, phanNhom: e.target.value })} className={inputCls} data-sua-phan-nhom-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Quy cách</label>
                      <input value={suaVT.quyCach} onChange={e => setSuaVT({ ...suaVT, quyCach: e.target.value })} className={inputCls} data-sua-quy-cach-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Mã thương hiệu</label>
                      <input value={suaVT.maThuongHieu} onChange={e => setSuaVT({ ...suaVT, maThuongHieu: e.target.value })} className={`${inputCls} font-mono`} data-sua-ma-th-vt />
                    </div>
                    <div>
                      <label className={nhanCls}>Tên thương hiệu</label>
                      <input value={suaVT.brand} onChange={e => setSuaVT({ ...suaVT, brand: e.target.value })} className={inputCls} data-sua-ten-th-vt />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={nhanCls}>Link sản phẩm (kho / mua hàng kiểm tra)</label>
                      <input value={suaVT.linkSanPham || ''} onChange={e => setSuaVT({ ...suaVT, linkSanPham: e.target.value })} placeholder="https://…" className={inputCls} data-sua-link-sp-vt />
                      {/^https?:\/\//i.test(String(suaVT.linkSanPham || '')) && (
                        <a href={suaVT.linkSanPham} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-indigo-600 hover:underline">Mở link sản phẩm ↗</a>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">Sửa mã / tên cho đúng rồi bấm "Lưu & duyệt". Nếu đổi mã, báo Kỹ thuật cập nhật mã trong BOM cho khớp.</p>
                </div>
              )}
              {chiTiet.loai === 'giao' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                  {chiTiet.v.duAn && <div><span className="font-black text-slate-500 uppercase tracking-widest text-[10px]">Dự án</span><div className="font-bold text-indigo-600">{chiTiet.v.duAn}</div></div>}
                  {chiTiet.v.hanChot && <div><span className="font-black text-slate-500 uppercase tracking-widest text-[10px]">Hạn chót</span><div className="flex items-center gap-1"><CalendarClock size={11} /> {chiTiet.v.hanChot}</div></div>}
                  <div><span className="font-black text-slate-500 uppercase tracking-widest text-[10px]">{chiTiet.choToi ? 'Người giao' : 'Người nhận'}</span><div>{chiTiet.choToi ? (chiTiet.v.nguoiGiaoTen || '—') : (chiTiet.v.nguoiNhanTen || '—')}</div></div>
                </div>
              )}
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-end gap-2 flex-wrap">
              <button onClick={() => setChiTiet(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
                Đóng
              </button>
              {chiTiet.loai === 'he_thong' && (chiTiet.v.duyet ? (
                <>
                  {chiTiet.v.tuChoi && (
                    <button onClick={() => { const f = chiTiet.v.tuChoi; setChiTiet(null); f && f(); }}
                      className="px-4 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-sm font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer">
                      Từ chối
                    </button>
                  )}
                  {chiTiet.v.id.startsWith('vtduyet_') ? (
                    <button onClick={() => { void luuVaDuyetVT(chiTiet.v); }}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                      <CheckCircle2 size={14} /> Lưu & duyệt
                    </button>
                  ) : (
                    <button onClick={() => { const f = chiTiet.v.duyet; setChiTiet(null); f && f(); }}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                      <CheckCircle2 size={14} /> Duyệt
                    </button>
                  )}
                </>
              ) : (
                <button onClick={() => { const t = chiTiet.v.tab; setChiTiet(null); onNavigateToTab && onNavigateToTab(t); }}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer">
                  <Send size={14} /> Xử lý
                </button>
              ))}
              {chiTiet.loai === 'giao' && chiTiet.choToi && chiTiet.v.trangThai === 'moi' && (
                <button onClick={() => { const v = chiTiet.v; setChiTiet(null); doiTrangThai(v, 'dang_lam'); }}
                  className="px-4 py-2.5 rounded-lg border border-indigo-600 text-indigo-700 text-sm font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer">
                  Nhận làm
                </button>
              )}
              {chiTiet.loai === 'giao' && chiTiet.choToi && chiTiet.v.trangThai !== 'xong' && (
                <button onClick={() => { const v = chiTiet.v; setChiTiet(null); doiTrangThai(v, 'xong'); }}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                  <CheckCircle2 size={14} /> Xong
                </button>
              )}
              {chiTiet.loai === 'giao' && !chiTiet.choToi && (
                <button onClick={() => { const v = chiTiet.v; setChiTiet(null); xoaViec(v); }}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-sm font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer">
                  <Trash2 size={14} /> Xoá
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showGiao && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowGiao(false)} />
          <div className="relative bg-white w-full max-w-xl rounded-lg border border-slate-200 shadow-2xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Giao việc</h3>
              <button onClick={() => setShowGiao(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="px-5 py-4 space-y-4">
              <div>
                <label className={nhanCls}>Tên công việc *</label>
                <input value={form.tieuDe} onChange={e => setForm((p: any) => ({ ...p, tieuDe: e.target.value }))}
                  placeholder="Kiểm tra kích thước tủ bếp trục A" className={inputCls} />
              </div>
              <div>
                <label className={nhanCls}>Mô tả</label>
                <textarea rows={3} value={form.mota} onChange={e => setForm((p: any) => ({ ...p, mota: e.target.value }))}
                  placeholder="Nội dung cần làm, yêu cầu cụ thể" className={inputCls} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={nhanCls}>Người nhận *</label>
                  <select value={form.nguoiNhanUid} onChange={e => setForm((p: any) => ({ ...p, nguoiNhanUid: e.target.value }))} className={inputCls}>
                    <option value="">— Chọn người —</option>
                    {nguoiDung.filter(u => u.role !== 'pending').map(u => (
                      <option key={u.id} value={u.uid || u.id}>
                        {u.ten_that || u.displayName} {u.chuc_danh ? `· ${u.chuc_danh}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={nhanCls}>Dự án</label>
                  <select value={form.duAn} onChange={e => setForm((p: any) => ({ ...p, duAn: e.target.value }))} className={inputCls}>
                    <option value="">— Không gắn dự án —</option>
                    {duAn.filter(d => d.projectCode).map(d => (
                      <option key={d.id} value={d.projectCode}>{d.projectCode} — {d.projectName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={nhanCls}>Hạn chót</label>
                  <input type="date" value={form.hanChot} onChange={e => setForm((p: any) => ({ ...p, hanChot: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className={nhanCls}>Mức độ</label>
                  <select value={form.mucDo} onChange={e => setForm((p: any) => ({ ...p, mucDo: e.target.value }))} className={inputCls}>
                    <option value="cao">Gấp</option>
                    <option value="vua">Bình thường</option>
                    <option value="thap">Thong thả</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-end gap-2">
              <button onClick={() => setShowGiao(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
                Huỷ
              </button>
              <button onClick={giaoViec} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Giao việc
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyTasksScreen;
