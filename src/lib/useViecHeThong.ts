/**
 * VIỆC HỆ THỐNG TRONG "CÔNG VIỆC CỦA TÔI"
 *
 * Trước đây phần này nằm gọn trong màn Công Việc Của Tôi. Tách thành hook để
 * App dùng lại đúng danh sách việc chờ duyệt đó cho bộ nhắc lại mỗi 1 giờ —
 * hai nơi luôn tính việc giống nhau, không lệch logic.
 */
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import {
  Briefcase, CalendarClock, CalendarPlus, HandCoins, Laptop, ReceiptText, Undo2, UserCircle2, Wallet, CheckCircle2, ClipboardList, Inbox, Loader2, Plus, Send, Trash2, UserPlus, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { timVaiTro, useQuyen } from '../lib/phanQuyen';
import { useDuLieuSanXuat } from '../lib/engineeringData';
import { dsChoNhan } from '../lib/nhanHang';
import { canLenhSX, demMucNhaMay } from '../lib/canLenhSX';
import { chiDuAnPhuTrach } from '../lib/nhanSuDuAn';
import { useDuAnKinhDoanh } from '../lib/duAnKinhDoanh';
import { laChoBaoGia, laChoDuyetBG, mienHopDong, trangThaiPO } from '../lib/trangThaiMuaHang';
import { trangThaiTP, useDeNghiThauPhu } from '../components/DeNghiThauPhu';
import { useGiaoNhanCongTruong } from '../lib/giaoNhanCongTruong';
import {
  NHAN_DNTB, ngayISO, ngayVN, useCauHinhHCNS, xuLyDeNghiTB, xuLyDonNghi, type DeNghiThietBi, type DonNghi, type NhanVien,
} from '../lib/hcns';
/** Duyệt phiếu công tác — nạp động để màn HCNS (nặng) không nằm trong bundle khởi động */
const duyetCongTac = async (p: any, dongY: boolean, ten: string, lyDo?: string) => {
  const m = await import('../screens/HrBusinessTripScreen');
  return m.duyetCongTac(p, dongY, ten, lyDo);
};
import { NHAN_TT_CT, useCongTac, type PhieuCongTac } from '../lib/congTac';
import { TEN_LOAI_DN, TEN_NGAN_DN, conLaiTamUng, duyetDeNghi, nhanTrangThaiDN, tamUngChuaGiaiChi, useDeNghiCaNhan, type LoaiDeNghi } from '../lib/deNghiCaNhan';
/** Hợp đồng mới nhất của nhân viên (bản sao nhỏ, không kéo màn HCNS nặng vào bundle chính) */
const hopDongHienTai = (nv: NhanVien) => [...(nv.hopDong || [])].sort((a, b) => b.tuNgay.localeCompare(a.tuNgay))[0];
import { daThanhToan as daTTHD, ganGiaoDich, hopDongCuaPO, laHDXuong, ngayCua, soNgayConLai, tienDoDot, NHAN_BAO_LANH, type HopDong } from '../lib/hopDong';
import { duocLapDNVTWBS, wbsMuaHangChoLap } from '../lib/wbsMuaHang';
import { chuanBoPhan } from '../lib/projectCodes';


export interface ViecHeThong {
  id: string;
  tieuDe: string;
  mota: string;
  phanHe: string;
  tab: string;
  mucDo: 'cao' | 'vua' | 'thap';
  /** Việc duyệt được ngay tại đây (đơn của nhân viên) — không cần vào màn khác */
  duyet?: () => void;
  tuChoi?: () => void;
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

const NHAN_HD_NGAN: Record<string, string> = { thu_viec: 'HĐ thử việc', xac_dinh: 'HĐ xác định thời hạn' };

export interface DuLieuViec {
  viecHeThong: ViecHeThong[];
  loading: boolean;
  dnvt: any[];
  dnmh: any[];
  po: any[];
  dntt: any[];
  duAn: any[];
  boq: any[];
  nhatKy: any[];
  hoSoCL: any[];
  hopDongs: HopDong[];
  thuChi: any[];
  viecGiao: ViecGiao[];
  nguoiDung: any[];
  donNghi: DonNghi[];
  bangLuong: any[];
  nhanVien: NhanVien[];
  deNghiTB: DeNghiThietBi[];
  dsCongTac: PhieuCongTac[];
  dsDeNghiCN: any[];
  dsGNCT: any[];
  dsDuAnKD: any[];
  dsThauPhu: any[];
  chHCNS: any;
}

export function useViecHeThong(): DuLieuViec {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const quyen = useQuyen();
  const [loading, setLoading] = useState(true);
  const [dnvt, setDnvt] = useState<any[]>([]);
  const [dnmh, setDnmh] = useState<any[]>([]);
  /** Phiếu đề nghị gia công ngoài của xưởng (Sản xuất › Gia công ngoài) */
  const [gcn, setGcn] = useState<any[]>([]);
  const [po, setPo] = useState<any[]>([]);
  const [dntt, setDntt] = useState<any[]>([]);
  const [duAn, setDuAn] = useState<any[]>([]);
  const [boq, setBoq] = useState<any[]>([]);
  const [nhatKy, setNhatKy] = useState<any[]>([]);
  const [hoSoCL, setHoSoCL] = useState<any[]>([]);
  const [hopDongs, setHopDongs] = useState<HopDong[]>([]);
  const [thuChi, setThuChi] = useState<any[]>([]);
  const [viecGiao, setViecGiao] = useState<ViecGiao[]>([]);
  const [nguoiDung, setNguoiDung] = useState<any[]>([]);
  const [donNghi, setDonNghi] = useState<DonNghi[]>([]);
  const [bangLuong, setBangLuong] = useState<any[]>([]);
  const [nhanVien, setNhanVien] = useState<NhanVien[]>([]);
  const [deNghiTB, setDeNghiTB] = useState<DeNghiThietBi[]>([]);
  const { ds: dsCongTac } = useCongTac();
  const { ds: dsDeNghiCN } = useDeNghiCaNhan();
  const chHCNS = useCauHinhHCNS();

  useEffect(() => {
    const loi = (ten: string) => (e: any) => console.error(`Lỗi tải ${ten}:`, e);
    const doc1 = (c: string, dat: (v: any[]) => void) =>
      onSnapshot(collection(db, c), s => dat(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi(c));

    const us = [
      doc1('supplyRequests', setDnvt),
      // Phiếu gia công ngoài của xưởng tách riêng (việc riêng bên dưới)
      doc1('purchaseRequests', v => { setDnmh(v.filter(d => d.phamVi !== 'xuong_gcn')); setGcn(v.filter(d => d.phamVi === 'xuong_gcn')); }),
      doc1('purchaseOrders', setPo),
      doc1('paymentRequests', setDntt),
      doc1('projectConfigs', v => { setDuAn(v); setLoading(false); }),
      doc1('projectBOQ', setBoq),
      doc1('constructionLogs', setNhatKy),
      doc1('qualityRecords', setHoSoCL),
      doc1('contracts', v => setHopDongs(v as HopDong[])),
      doc1('financeTransactions', setThuChi),
      // Bỏ mục làm việc (checklist cá nhân) — chỉ người tạo thấy, không phải việc được giao
      doc1('personalTasks', v => setViecGiao(v.filter((x: any) => x.loai !== 'checklist') as ViecGiao[])),
      doc1('users', setNguoiDung),
      doc1('hrLeave', v => setDonNghi(v as DonNghi[])),
      doc1('hrPayroll', setBangLuong),
      doc1('hrEquipmentRequests', v => setDeNghiTB(v as DeNghiThietBi[])),
      doc1('hrEmployees', v => setNhanVien(v.map(x => ({ hopDong: [], ...x })) as NhanVien[])),
    ];
    return () => us.forEach(u => u());
  }, []);

  const { cuaDuAn: hoSoKT, theoDuAn: hoSoKTTheoDuAn } = useDuLieuSanXuat();
  const { ds: dsGNCT } = useGiaoNhanCongTruong();
  const dsDuAnKD = useDuAnKinhDoanh();
  const dsThauPhu = useDeNghiThauPhu();

  const vieHeThong = useMemo<ViecHeThong[]>(() => {
    const ds: ViecHeThong[] = [];
    const them = (v: ViecHeThong) => ds.push(v);
    const homNay = new Date().toISOString().slice(0, 10);
    const vao = (tab: string, cu: string[]) => quyen.duocVaoTab(tab, cu);

    if (quyen.duocDuyet('duyet_dncc')) {
      dnvt.filter(d => d.status === 'pending').forEach(d => them({
        id: `dnvt_${d.id}`, tieuDe: `Duyệt đề nghị cung ứng ${d.soPhieu || ''}`.trim(),
        mota: `${d.projectCode || ''} · ${(d.items || []).length} mã vật tư`,
        phanHe: 'Chuỗi cung ứng', tab: 'supply-request', mucDo: 'cao',
      }));
    }
    if (vao('purchase-request', ['admin', 'mod_x2'])) {
      dnmh.filter(laChoBaoGia).forEach(d => them({
        id: `dnmh_bg_${d.id}`, tieuDe: `Chờ báo giá · ${d.soPhieu || 'ĐNMH'}`,
        mota: `${d.projectCode || ''} · ${(d.items || []).length} dòng vật tư`,
        phanHe: 'Chuỗi cung ứng', tab: 'purchase-request', mucDo: 'vua',
      }));
    }
    if (quyen.duocDuyet('duyet_dnmh')) {
      dnmh.filter(laChoDuyetBG).forEach(d => them({
        id: `dnmh_duyet_${d.id}`, tieuDe: `Duyệt báo giá ${d.soPhieu || 'ĐNMH'}`,
        mota: `${d.projectCode || ''} · đủ báo giá và NCC, chờ duyệt để phát hành đơn đặt hàng`,
        phanHe: 'Chuỗi cung ứng', tab: 'purchase-request', mucDo: 'cao',
      }));
    }
    if (vao('supplier-orders', ['admin', 'mod_x2'])) {
      po.filter(d => d.status === 'issued' && d.dnmhDuyetBoi && d.phamVi !== 'xuong_gcn').forEach(d => them({
        id: `po_gui_${d.id}`, tieuDe: `Gửi đơn ${d.soPO || ''} cho ${d.supplierName || 'NCC'}`,
        mota: `${d.projectCode || ''} · đơn đã duyệt, chưa gửi nhà cung cấp`,
        phanHe: 'Chuỗi cung ứng', tab: 'supplier-orders', mucDo: 'vua',
      }));
    }
    // Đề nghị cung cấp thầu phụ / đội nhóm: duyệt báo giá, giao thầu
    dsThauPhu.forEach(p => {
      const t = trangThaiTP(p);
      // Duyệt 2 bước: Trưởng BP dự án → CEO
      const buocTP = p.status === 'cho_qlda' ? 'dntp_qlda' : p.status === 'cho_ceo' ? 'dntp_ceo' : '';
      if (buocTP && quyen.duocDuyet(buocTP)) them({
        id: `dntp_duyet_${p.id}`, tieuDe: `${buocTP === 'dntp_qlda' ? 'Trưởng BP dự án' : 'CEO'} duyệt ${p.loai === 'cung_ung' ? 'cung ứng' : (p as any).nhomCU === 'giao_khoan' ? 'giao khoán (thầu phụ)' : (p as any).nhomCU === 'nhan_cong' ? `nhân công (${p.loai === 'cong_nhat' ? 'công nhật' : 'đội nhóm'})` : 'thầu phụ / đội'} ${p.soPhieu}`,
        mota: `${p.projectCode} · ${p.items.length} đầu mục · ${(p.items.reduce((a, d) => a + (d.donGia || 0) * d.quantity, 0)).toLocaleString('vi-VN')} đ`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
      });
      if ((t.buoc === 1 || t.buoc === 3 || t.buoc === 4) && p.createdBy === user?.uid) them({
        id: `dntp_${p.id}`, tieuDe: `${t.buoc === 1 ? (t.duGia ? 'Trình duyệt' : 'Thu báo giá') : t.buoc === 3 ? 'Thực hiện hợp đồng' : t.hdDu === false ? 'Upload hợp đồng đã ký' : (p.loai === 'cung_ung' ? 'Giao nhận hàng hoá' : 'Nghiệm thu · quyết toán')} ${p.soPhieu}`,
        mota: `${p.projectCode} · ${t.phu || t.text}`, phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
      });
    });
    // Kinh doanh gửi dự án (BOQ, bản vẽ tham khảo): Quản lý dự án tạo dự án chính thức
    if (roles.some(r => ['project_manager', 'project_lead'].includes(r)) || quyen.laCeo) {
      dsDuAnKD.filter(k => k.trangThai === 'cho_qlda').forEach(k => them({
        id: `duankd_${k.id}`, tieuDe: `Tạo dự án từ ${k.maKD} — ${k.tenDuAn}`,
        mota: `${k.customerCode} · Sale ${k.taoBoi} · ${(k.boq || []).length} BOQ tham khảo, ${(k.banVe || []).length} bản vẽ`,
        phanHe: 'Dự án', tab: 'project-registry', mucDo: 'vua',
      }));
    }
    // Giao nhận công trường có mục ngoài WBS / vượt WBS: QLDA duyệt rồi CEO duyệt
    dsGNCT.forEach(p => {
      const buoc = p.trangThai === 'cho_qlda' ? 'gnct_ngoai_wbs_qlda' : p.trangThai === 'cho_ceo' ? 'gnct_ngoai_wbs_ceo' : '';
      // Quản lý dự án (cấp dự án) chỉ duyệt phiếu của dự án mình phụ trách
      const khongPhaiDuAnToi = buoc === 'gnct_ngoai_wbs_qlda' && chiDuAnPhuTrach(roles) && !!p.qldaUid && p.qldaUid !== user?.uid;
      if (buoc && !khongPhaiDuAnToi && quyen.duocDuyet(buoc)) them({
        id: `gnct_${p.id}`, tieuDe: `${p.trangThai === 'cho_qlda' ? 'QLDA' : 'CEO'} duyệt giao nhận ${p.soPhieu}`,
        mota: `${p.projectCode} · ${p.taoBoi} · ${(p.canDuyet || []).join('; ')}`,
        phanHe: 'Dự án', tab: 'site-receipt', mucDo: 'vua',
      });
    });
    // ĐNVT / cung ứng công trường (từ WBS): Trưởng BP dự án duyệt rồi CEO duyệt, sau đó mới sang Mua hàng / Thanh toán
    dnvt.forEach(d => {
      const buoc = d.status === 'cho_qlda' ? 'dnvt_ct_qlda' : d.status === 'cho_ceo' ? 'dnvt_ct_ceo' : '';
      if (!buoc || !quyen.duocDuyet(buoc)) return;
      const tuMua = d.loaiDN === 'cong_truong_mua';
      them({
        id: `dnvt_ct_${d.id}`, tieuDe: `${buoc === 'dnvt_ct_qlda' ? 'Trưởng BP dự án' : 'CEO'} duyệt ${d.nhomCU === 'gia_cong' ? 'đề nghị gia công' : 'ĐNVT công trường'} ${d.soPhieu}`,
        mota: `${d.projectCode} · ${tuMua ? `Công trường tự mua ${(Number(d.tongTien) || 0).toLocaleString('vi-VN')} đ` : 'Chuyển Mua hàng xử lý'} · ${(d.items || []).length} dòng · ${d.createdByName || ''}`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'vua',
      });
    });
    // Hàng về do KHO xác nhận nhận hàng — mua hàng chỉ theo dõi trạng thái đơn
    if (quyen.duocDuyet('kho_nhan_hang')) {
      dsChoNhan(po, dnmh, dntt).forEach(d => them({
        id: `kho_nhan_${d.nguon}_${d.id}`, tieuDe: `Nhận hàng đơn ${d.soDon}`,
        mota: `${d.projectCode} · ${d.supplierName || ''} · ${d.dong.length} mã · kho kiểm và xác nhận số lượng thực nhận${d.ngayGiaoDuKien ? ` · giao dự kiến ${d.ngayGiaoDuKien}` : ''}`,
        phanHe: 'Kho', tab: 'goods-receipt', mucDo: d.ngayGiaoDuKien && d.ngayGiaoDuKien <= homNay ? 'cao' : 'vua',
      }));
    }

    // ĐNTT thầu phụ / đội (lập ở Scope thi công): Trưởng BP dự án → CEO duyệt trước khi tới Kế toán
    dntt.filter(d => (d.nguon === 'thau_phu' || d.nguon === 'cong_truong_mua') && (d.status === 'cho_qlda' || d.status === 'cho_ceo')).forEach(d => {
      const b = d.status === 'cho_qlda' ? 'tttp_tbp' : 'tttp_ceo';
      if (!quyen.duocDuyet(b)) return;
      them({
        id: `tttp_${d.id}`, tieuDe: `${b === 'tttp_tbp' ? 'Trưởng BP dự án' : 'CEO'} duyệt thanh toán ${d.soPhieu || ''} · ${d.nguon === 'thau_phu' ? (d.loaiTP === 'cung_ung' ? 'cung ứng' : 'thầu phụ / đội') : 'công trường tự mua'}`,
        mota: `${d.projectCode} · ${d.supplierName || ''} · ${d.soGK || ''} · ${(Number(d.soTien) || 0).toLocaleString('vi-VN')} đ`,
        phanHe: 'Dự án', tab: 'construction-scope', mucDo: 'cao',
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
        them({
          id: `tt_${buoc}_${d.id}`, tieuDe: tp ? `Lập phiếu chi ${d.soPhieu || ''} · ${d.nguon === 'thau_phu' ? (d.loaiTP === 'cung_ung' ? 'cung ứng' : 'thầu phụ / đội') : 'công trường tự mua'}` : `${ten} ${d.soPhieu || ''}`.trim(),
          mota: tp ? `${d.projectCode} · ${d.supplierName || ''} · ${d.soGK || ''} · ${(Number(d.soTien) || 0).toLocaleString('vi-VN')} đ${d.hanThanhToan ? ` · hạn ${String(d.hanThanhToan).split('-').reverse().join('/')}` : ''}` : mota(d),
          phanHe: 'Thanh toán', tab: tp ? 'finance-transactions' : 'payment',
          mucDo: tp && d.hanThanhToan && d.hanThanhToan <= new Date().toISOString().slice(0, 10) ? 'cao' : md,
        });
      });
    });

    // WBS phân bổ cho Công trường chưa có ĐNVT → QLDA / CHT tạo đề nghị vật tư
    wbsMuaHangChoLap(boq, dnvt, duAn, dsThauPhu).forEach(n => {
      if (!n.choLap.length || !duocLapDNVTWBS(roles, duAn.find(p => p.projectCode === n.projectCode), user?.uid)) return;
      them({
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
      if (chotWbs && coBOQ && !d.wbsChotBoi) them({
        id: `wbs_${d.id}`, tieuDe: `Chốt WBS dự án ${d.projectCode}`,
        mota: `${d.projectName || ''} · chốt xong hệ thống mới thông báo Kế hoạch lập lệnh sản xuất`,
        phanHe: 'Quản lý dự án', tab: 'project-registry', mucDo: 'vua',
      });
      // Lệnh sản xuất: Kế hoạch tạo tay → KT cập nhật hồ sơ → duyệt lệnh thủ công
      if (taoLenhSX && canLenhSX(d, mucNhaMayDA) && !d.donHangSXLuc) them({
        id: `lsx_tao_${d.id}`, tieuDe: `Lập lệnh sản xuất ${d.projectCode}`,
        mota: `${d.projectName || ''} · đã nhận thông báo chốt WBS ${d.thongBaoLenhSX?.luc || d.wbsChotLuc || ''}${d.thongBaoLenhSX?.soDauMuc ? ` · ${d.thongBaoLenhSX.soDauMuc} đầu mục Nhà máy` : ''}, chờ Kế hoạch lập lệnh`,
        phanHe: 'Sản xuất', tab: 'production-orders', mucDo: 'vua',
      });
      const hs = hoSoKT(d.projectCode);
      if (laKyThuat && d.donHangSXLuc && !d.sanXuatBatDauLuc && (hs.daPhatHanh === 0 || d.lenhSX?.yeuCauKT)) them({
        id: `lsx_kt_${d.id}`, tieuDe: `Cập nhật hồ sơ sản xuất ${d.projectCode}`,
        mota: d.lenhSX?.yeuCauKT ? `Yêu cầu từ ${d.lenhSX.yeuCauKT.boi}: ${d.lenhSX.yeuCauKT.noiDung}` : `Lệnh ${d.lenhSX?.so || ''} đã tạo · ${hs.daPhatHanh}/${hs.tong} cấu kiện có hồ sơ`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: d.lenhSX?.uuTien === 'gap' ? 'cao' : 'vua',
      });
      // Bản vẽ sản xuất: trưởng KT kiểm từng tiêu chí, NV KT dựng lại khi bị trả
      if (laTruongKT && hs.banVe.trangThai === 'cho_kiem') them({
        id: `bv_kiem_${d.id}`, tieuDe: `Kiểm bản vẽ sản xuất ${d.projectCode}`,
        mota: `${hs.banVe.guiKiemBoi || 'KTV'} đã gửi kiểm · đạt ${hs.banVe.daDat}/6 tiêu chí`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: 'vua',
      });
      if (laNVKT && hs.banVe.trangThai === 'can_sua') them({
        id: `bv_sua_${d.id}`, tieuDe: `Dựng lại bản vẽ sản xuất ${d.projectCode}`,
        mota: `${hs.banVe.khongDat} tiêu chí không đạt — sửa rồi gửi kiểm lại`,
        phanHe: 'Kỹ thuật', tab: 'engineering', mucDo: 'cao',
      });
      if (batDauSX && d.donHangSXLuc && !d.sanXuatBatDauLuc && hs.daPhatHanh > 0) them({
        id: `sx_${d.id}`, tieuDe: `Phê duyệt lệnh sản xuất ${d.projectCode}`,
        mota: `${d.projectName || ''} · KT đã phát hành hồ sơ ${hs.daPhatHanh}/${hs.tong} cấu kiện`,
        phanHe: 'Sản xuất', tab: 'production-orders', mucDo: d.lenhSX?.uuTien === 'gap' ? 'cao' : 'vua',
      });
      const coCongTruong = boq.some(b => b.projectCode === d.projectCode && chuanBoPhan(b.boPhan) === 'cong_truong');
      if (ghiNhatKy && coCongTruong && !nhatKy.some(n => n.projectCode === d.projectCode && n.ngay === homNay)) them({
        id: `nk_${d.id}`, tieuDe: `Ghi nhật ký thi công ${d.projectCode}`,
        mota: `${d.projectName || ''} · chưa có nhật ký cho hôm nay`,
        phanHe: 'Thi công', tab: 'construction-log', mucDo: 'vua',
      });
    });

    // ── Hồ sơ chất lượng ──
    const vaoHSCL = vao('quality-dossier', ['admin', 'mod_x1', 'mod_x2', 'mod_qc']);
    hoSoCL.filter(r => r.loai === 'ncr').forEach(r => {
      const quaHan = !!r.hanXuLy && r.hanXuLy < homNay;
      if ((r.trangThai === 'mo' || r.trangThai === 'dang_xu_ly') && user?.uid && r.phuTrachUid === user.uid) them({
        id: `ncr_kp_${r.id}`, tieuDe: `Khắc phục ${r.soPhieu}`,
        mota: `${r.projectCode} · ${r.doiTuong}${r.hanXuLy ? ` · hạn ${ngayVN(r.hanXuLy)}${quaHan ? ' (quá hạn)' : ''}` : ''}`,
        phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: quaHan || r.mucDo === 'nghiem_trong' ? 'cao' : 'vua',
      });
      if (r.trangThai === 'cho_xac_nhan' && vaoHSCL && quyen.duocDuyet('dong_ncr')) them({
        id: `ncr_dong_${r.id}`, tieuDe: `Xác nhận đóng ${r.soPhieu}`,
        mota: `${r.projectCode} · ${r.doiTuong} · ${r.phuTrachTen || ''} đã báo khắc phục xong`,
        phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: 'vua',
      });
    });
    if (vaoHSCL && quyen.duocDuyet('chot_ho_so_cl')) {
      hoSoCL.filter(r => r.loai === 'mau' || r.loai === 'shop').forEach(r => {
        const laShop = r.loai === 'shop';
        const lanTrinh = laShop ? `lần ${r.lan || 1}` : `Rev.${String(r.lan || 1).padStart(2, '0')}`;
        const doiTuong = laShop ? `shop drawing ${r.maBanVe || r.soPhieu}` : `mẫu ${r.soPhieu}`;
        if (r.trangThai === 'da_trinh' && r.hanPhanHoi && r.hanPhanHoi < homNay) them({
          id: `mau_dd_${r.id}`, tieuDe: `Đôn đốc phản hồi ${doiTuong}`,
          mota: `${r.projectCode} · ${r.tenMau} ${lanTrinh} · ${r.benDuyet || ''} quá hạn ${ngayVN(r.hanPhanHoi)}`,
          phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: 'cao',
        });
        if (r.trangThai === 'khong_duyet') them({
          id: `mau_tl_${r.id}`, tieuDe: `Trình lại ${doiTuong}`,
          mota: `${r.projectCode} · ${r.tenMau} · ${lanTrinh} không được duyệt`,
          phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: 'vua',
        });
      });
      hoSoCL.filter(r => r.loai === 'nghiem_thu' && r.trangThai === 'cho_nghiem_thu' && r.ngayNghiemThu && r.ngayNghiemThu <= homNay).forEach(r => them({
        id: `nt_${r.id}`, tieuDe: `Nghiệm thu ${r.soPhieu}`,
        mota: `${r.projectCode} · ${r.maWBS} ${r.tenCongViec || ''} · hẹn ${ngayVN(r.ngayNghiemThu)}`,
        phanHe: 'Hồ sơ chất lượng', tab: 'quality-dossier', mucDo: r.ngayNghiemThu < homNay ? 'cao' : 'vua',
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

    donNghi.filter(d => d.trangThai === 'cho_duyet' && laNguoiDuyet((d as any).nvUid || d.taoUid)).forEach(d => them({
      id: `nghi_${d.id}`, tieuDe: `Duyệt đơn nghỉ của ${d.hoTen}`,
      mota: `${d.phongBan} · ${ngayVN(d.tuNgay)}${d.denNgay !== d.tuNgay ? ` → ${ngayVN(d.denNgay)}` : ''} · ${d.soNgay} ngày · ${d.lyDo}`,
      phanHe: 'Nghỉ phép', tab: 'hr-attendance', mucDo: 'vua',
      duyet: () => xuLyDonNghi(d.id, true, tenToi).then(() => showSuccess(`Đã duyệt đơn nghỉ của ${d.hoTen}.`)).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) xuLyDonNghi(d.id, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    deNghiTB.filter(d => d.trangThai === 'cho_quan_ly' && laNguoiDuyet(d.taoUid)).forEach(d => them({
      id: `tb_${d.id}`, tieuDe: `Duyệt đề nghị thiết bị của ${d.hoTen}`,
      mota: `${d.tenThietBi}${d.soLuong > 1 ? ` × ${d.soLuong}` : ''} · ${d.lyDo}${d.canTruoc ? ` · cần trước ${ngayVN(d.canTruoc)}` : ''}`,
      phanHe: 'Thiết bị', tab: 'hr-office', mucDo: 'vua',
      duyet: () => xuLyDeNghiTB(d.id, true, tenToi).then(() => showSuccess('Đã duyệt, chuyển hành chính cấp phát.')).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) xuLyDeNghiTB(d.id, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    // Đề nghị công tác: CEO duyệt, kế toán chi tạm ứng / duyệt quyết toán, người đi gửi quyết toán
    dsCongTac.filter(p => p.trangThai === 'cho_duyet' && laNguoiDuyet(p.nvUid || p.taoUid)).forEach(p => them({
      id: `ct_${p.id}`, tieuDe: `Duyệt đề nghị công tác của ${p.hoTen}`,
      mota: `${p.soPhieu} · ${p.noiDen}${p.projectCode ? ` (${p.projectCode})` : ''} · ${ngayVN(p.tuNgay)}${p.denNgay !== p.tuNgay ? ` → ${ngayVN(p.denNgay)}` : ''} · dự toán ${p.tongDuToan.toLocaleString('vi-VN')} đ${p.tamUng ? ` · tạm ứng ${p.tamUng.toLocaleString('vi-VN')} đ` : ''}`,
      phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: p.tuNgay <= homNay ? 'cao' : 'vua',
      duyet: () => duyetCongTac(p, true, tenToi).then(() => showSuccess(`Đã duyệt ${p.soPhieu}.`)).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) duyetCongTac(p, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    if (quyen.duocDuyet('chi_tam_ung_cong_tac')) {
      dsCongTac.filter(p => p.trangThai === 'da_duyet' && p.tamUng > 0).forEach(p => them({
        id: `cttu_${p.id}`, tieuDe: `Chi tạm ứng công tác cho ${p.hoTen}`,
        mota: `${p.soPhieu} · ${p.tamUng.toLocaleString('vi-VN')} đ · đi ${ngayVN(p.tuNgay)} · ${p.noiDen}`,
        phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: p.tuNgay <= homNay ? 'cao' : 'vua',
      }));
      dsCongTac.filter(p => p.trangThai === 'cho_quyet_toan').forEach(p => them({
        id: `ctqt_${p.id}`, tieuDe: `Duyệt quyết toán công tác của ${p.hoTen}`,
        mota: `${p.soPhieu} · thực chi ${(p.quyetToan?.tongThucChi || 0).toLocaleString('vi-VN')} đ · đã tạm ứng ${(p.chiTamUng ? p.tamUng : 0).toLocaleString('vi-VN')} đ`,
        phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: 'vua',
      }));
    }
    dsCongTac.filter(p => (p.trangThai === 'da_tam_ung' || (p.trangThai === 'da_duyet' && !p.tamUng)) && p.denNgay < homNay
      && (p.nvUid === user?.uid || p.taoUid === user?.uid)).forEach(p => them({
      id: `ctgui_${p.id}`, tieuDe: `Gửi quyết toán công tác ${p.soPhieu}`,
      mota: `${p.noiDen} · về ${ngayVN(p.denNgay)} · nộp chi phí thực tế và kết quả công tác`,
      phanHe: 'Công tác', tab: 'hr-business-trip', mucDo: 'vua',
    }));

    // Tạm ứng / thanh toán / giải chi cá nhân
    dsDeNghiCN.filter(d => d.trangThai === 'cho_duyet' && laNguoiDuyet(d.nguoiUid)).forEach(d => them({
      id: `dn_${d.id}`, tieuDe: `Duyệt ${TEN_LOAI_DN[d.loai].toLowerCase()} của ${d.nguoiTen}`,
      mota: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ · ${d.lyDo}${d.projectCode ? ` · ${d.projectCode}` : ''}`,
      phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'personal-requests', mucDo: d.ngayCan && d.ngayCan <= homNay ? 'cao' : 'vua',
      duyet: () => duyetDeNghi(d, true, tenToi).then(() => showSuccess(`Đã duyệt ${d.soPhieu}.`)).catch(() => showError('Không duyệt được.')),
      tuChoi: () => { const l = hoiLyDo(); if (l) duyetDeNghi(d, false, tenToi, l).then(() => showSuccess('Đã từ chối.')).catch(() => showError('Không cập nhật được.')); },
    }));
    // Kế toán kiểm tra trước khi trình CEO: tạm ứng / thanh toán / giải chi
    if (quyen.duocDuyet('chi_tam_ung_cong_tac')) {
      dsDeNghiCN.filter(d => d.trangThai === 'cho_ke_toan').forEach(d => them({
        id: `dnkt_${d.id}`, tieuDe: `Kiểm tra ${TEN_LOAI_DN[d.loai].toLowerCase()} của ${d.nguoiTen}`,
        mota: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ · ${d.lyDo}${d.projectCode ? ` · ${d.projectCode}` : ''} — rà chứng từ, mã chi phí rồi trình CEO`,
        phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'personal-requests', mucDo: 'vua',
      }));
    }
    if (quyen.duocDuyet('chi_tam_ung_cong_tac')) {
      dsDeNghiCN.filter(d => d.trangThai === 'da_duyet').forEach(d => them({
        id: `dnchi_${d.id}`, tieuDe: `${d.loai === 'giai_chi' ? 'Hạch toán giải chi' : d.loai === 'tam_ung' ? 'Chi tạm ứng' : d.loai === 'hoan_ung' ? 'Xác nhận thu hoàn ứng' : 'Chi thanh toán'} ${d.loai === 'hoan_ung' ? 'của' : 'cho'} ${d.nguoiTen}`,
        mota: `${d.soPhieu} · ${d.soTien.toLocaleString('vi-VN')} đ · ${d.lyDo}`,
        phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'personal-requests', mucDo: d.ngayCan && d.ngayCan <= homNay ? 'cao' : 'vua',
      }));
    }
    dsDeNghiCN.filter(d => tamUngChuaGiaiChi(d) && d.nguoiUid === user?.uid && d.hanGiaiChi && d.hanGiaiChi <= homNay
      && !dsDeNghiCN.some(g => (g.loai === 'giai_chi' || g.loai === 'hoan_ung') && g.tamUngId === d.id && ['cho_duyet', 'da_duyet'].includes(g.trangThai))).forEach(d => them({
      id: `dngc_${d.id}`, tieuDe: `Giải chi / hoàn ứng tạm ứng ${d.soPhieu}`,
      mota: `${conLaiTamUng(d).toLocaleString('vi-VN')} đ · ${d.lyDo} · hạn ${ngayVN(d.hanGiaiChi!)}`,
      phanHe: 'Tạm ứng · thanh toán · giải chi · hoàn ứng', tab: 'my-tasks', mucDo: d.hanGiaiChi! < homNay ? 'cao' : 'vua',
    }));

    if (quyen.duocDuyet('cap_thiet_bi') && vao('hr-office', ['admin'])) {
      deNghiTB.filter(d => d.trangThai === 'cho_cap_phat').forEach(d => them({
        id: `captb_${d.id}`, tieuDe: `Cấp thiết bị cho ${d.hoTen}`,
        mota: `${d.tenThietBi}${d.soLuong > 1 ? ` × ${d.soLuong}` : ''} · CEO đã duyệt${d.canTruoc ? ` · cần trước ${ngayVN(d.canTruoc)}` : ''}`,
        phanHe: 'Thiết bị', tab: 'hr-office', mucDo: d.canTruoc && d.canTruoc <= homNay ? 'cao' : 'vua',
      }));
    }
    if (quyen.duocDuyet('duyet_bang_luong')) {
      bangLuong.filter(b => b.trangThai === 'cho_duyet').forEach(b => them({
        id: `luong_${b.id}`, tieuDe: `Duyệt bảng lương tháng ${String(b.thang).slice(5)}/${String(b.thang).slice(0, 4)}`,
        mota: `Lập bởi ${b.lapBoi || '—'} · ${b.guiLuc || ''}`, phanHe: 'Nhân sự', tab: 'hr-payroll', mucDo: 'cao',
      }));
    }
    if (vao('hr-employees', ['admin'])) {
      const sau30 = (() => { const d = new Date(); d.setDate(d.getDate() + 30); return ngayISO(d); })();
      nhanVien.filter(n => n.trangThai !== 'nghi_viec').forEach(n => {
        const hd = hopDongHienTai(n);
        if (hd && hd.loai !== 'khong_xac_dinh' && hd.denNgay && hd.denNgay <= sau30) them({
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
      tienDoDot(h, daTTHD(h, theoHD.get(h.id) || [])).filter(d => d.quaHan || d.sapDen).forEach(d => them({
        id: `hdtt_${h.id}_${d.id}`,
        tieuDe: `${khach ? 'Đôn đốc thu' : 'Đến hạn trả NCC'} · ${d.ten}`,
        mota: `${h.soHD} · ${h.doiTacTen}${h.projectCode ? ` · ${h.projectCode}` : ''} · còn ${d.conLai.toLocaleString('vi-VN')} đ · ${d.quaHan ? `quá hạn từ ${ngayVN(d.han)}` : `hạn ${ngayVN(d.han)}`}`,
        phanHe, tab, mucDo: d.quaHan ? 'cao' : 'vua',
      }));
      if (h.ngayHetHan && soNgayConLai(h.ngayHetHan) <= 30) them({
        id: `hdhh_${h.id}`, tieuDe: `Hợp đồng ${h.soHD} ${soNgayConLai(h.ngayHetHan) < 0 ? 'đã quá hạn' : 'sắp hết hạn'}`,
        mota: `${h.doiTacTen} · hết hạn ${ngayVN(h.ngayHetHan)} — gia hạn bằng phụ lục hoặc thanh lý`, phanHe, tab, mucDo: 'vua',
      });
      (h.baoLanh || []).filter(b => b.hetHan && soNgayConLai(b.hetHan) <= 30).forEach(b => them({
        id: `hdbl_${h.id}_${b.id}`, tieuDe: `${NHAN_BAO_LANH[b.loai]} ${soNgayConLai(b.hetHan) < 0 ? 'đã hết hạn' : 'sắp hết hạn'}`,
        mota: `${h.soHD} · ${b.so || ''} ${b.nganHang || ''} · hết hạn ${ngayVN(b.hetHan)}`, phanHe, tab, mucDo: soNgayConLai(b.hetHan) < 0 ? 'cao' : 'vua',
      }));
    });

    // PO đã có hợp đồng, chưa có ĐNTT: người lập ĐNTT (ma trận phê duyệt) lập theo từng PO
    if (quyen.duocDuyet('lap_dntt')) {
      const hdNCC = hopDongs.filter(h => h.loai === 'ncc');
      po.filter(p => p.status === 'confirmed' && trangThaiPO(p, hdNCC, dntt).buoc === 5 && !dntt.some(x => x.poId === p.id && x.status !== 'rejected')).forEach(p => them({
        id: `lapdntt_${p.id}`, tieuDe: `Lập ĐNTT cho ${p.soPO}`,
        mota: `${p.supplierName} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ · ${trangThaiPO(p, hdNCC, dntt).hd ? 'đã có hợp đồng' : 'dưới 20 triệu, không cần hợp đồng'}, chờ thanh toán`,
        phanHe: 'Thanh toán', tab: 'payment', mucDo: 'vua',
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
      }));
    }
    // Đơn gia công ngoài đã hoàn tất chưa có hợp đồng: xưởng xử lý ở Hợp đồng gia công
    if (vao('outsourcing-contracts', ['admin', 'mod_x1', 'mod_x2'])) {
      const hdNCC = hopDongs.filter(h => h.loai === 'ncc');
      po.filter(p => p.phamVi === 'xuong_gcn').forEach(p => {
        const mt = `${p.supplierName} · ${p.projectCode} · ${(Number(p.tongTien) || 0).toLocaleString('vi-VN')} đ`;
        if (['confirmed', 'received'].includes(p.status) && !mienHopDong(p) && !hdNCC.some(h => (h.poIds || []).includes(p.id))
          && !hopDongCuaPO(hdNCC, { ...p, ngay: ngayCua(p.createdAt) || homNay }))
          them({ id: `pohd_${p.id}`, tieuDe: `Lập hợp đồng gia công cho ${p.soPO}`, mota: `${mt} · NCC đã xác nhận đơn`, phanHe: 'Hợp đồng gia công', tab: 'outsourcing-contracts', mucDo: 'vua' });
      });
    }

    // Gia công ngoài (xưởng): thủ kho lập phiếu → Kế hoạch kiểm → CEO duyệt → Mua hàng lập ĐNMH / phát hành đơn
    const laNguoiLapGCN = quyen.laAdmin || quyen.duocDuyet('lap_dnvt_xuong');
    const laNguoiDNMHGCN = quyen.laAdmin || quyen.duocDuyet('lap_dnmh_xuong');
    gcn.forEach(d => {
      const mt = `${d.projectCode} · ${(d.items || []).length} mục · ${(Number(d.tongTien) || 0).toLocaleString('vi-VN')} đ`;
      const lp = d.loaiPhieu === 'vat_tu' ? 'đề nghị vật tư xưởng' : 'gia công ngoài';
      const ph = d.loaiPhieu === 'vat_tu' ? 'Đề nghị vật tư xưởng' : 'Gia công ngoài';
      if (d.gcnTrangThai === 'cho_ke_hoach' && quyen.duocDuyet('gcn_ke_hoach_kiem')) them({ id: `gcn_kh_${d.id}`, tieuDe: `Kế hoạch kiểm phiếu ${lp} ${d.soPhieu}`, mota: `${mt} — lập bởi ${d.createdByName || ''}`, phanHe: ph, tab: 'outsourcing', mucDo: 'vua' });
      if (d.gcnTrangThai === 'cho_dnmh' && laNguoiDNMHGCN) them({ id: `gcn_dnmh_${d.id}`, tieuDe: `Lập ĐNMH xưởng ${d.dnmh?.soPhieu || d.soPhieu}`, mota: `${mt} — Kế hoạch ${d.keHoachKiem?.boi || ''} đã kiểm${d.lyDoTraLaiDNMH ? ` · CEO trả lại: ${d.lyDoTraLaiDNMH}` : ''}`, phanHe: ph, tab: 'outsourcing', mucDo: 'cao' });
      if (d.gcnTrangThai === 'cho_ceo' && quyen.duocDuyet('gcn_ceo_duyet')) them({ id: `gcn_ceo_${d.id}`, tieuDe: `CEO duyệt phiếu ${lp} ${d.soPhieu}`, mota: `${mt} — Kế hoạch ${d.keHoachKiem?.boi || ''} đã kiểm`, phanHe: ph, tab: 'outsourcing', mucDo: 'cao' });
      if (d.gcnTrangThai === 'da_duyet' && laNguoiDNMHGCN) them({ id: `gcn_ph_${d.id}`, tieuDe: `Phát hành đơn đặt hàng ${d.soPhieu}`, mota: `${mt} — CEO đã duyệt`, phanHe: ph, tab: 'outsourcing', mucDo: 'vua' });
      if (d.gcnTrangThai === 'tra_lai' && (d.createdBy === user?.uid || laNguoiLapGCN)) them({ id: `gcn_sua_${d.id}`, tieuDe: `Sửa phiếu ${lp} bị trả ${d.soPhieu}`, mota: `${d.lyDoTraLai || ''}`, phanHe: ph, tab: 'outsourcing', mucDo: 'vua' });
    });

    const thuTu = { cao: 0, vua: 1, thap: 2 } as Record<string, number>;
    return ds.sort((a, b) => thuTu[a.mucDo] - thuTu[b.mucDo]);
  }, [gcn, dnvt, dnmh, po, dntt, duAn, boq, nhatKy, hoSoCL, quyen, donNghi, bangLuong, nhanVien, deNghiTB, user, userProfile, hopDongs, thuChi, dsCongTac, dsDeNghiCN, hoSoKTTheoDuAn, dsGNCT, roles, dsDuAnKD, dsThauPhu]);

  return {
    viecHeThong: vieHeThong, loading, dnvt, dnmh, po, dntt, duAn, boq, nhatKy, hoSoCL, hopDongs, thuChi,
    viecGiao, nguoiDung, donNghi, bangLuong, nhanVien, deNghiTB, dsCongTac, dsDeNghiCN,
    dsGNCT, dsDuAnKD, dsThauPhu, chHCNS,
  };
}
