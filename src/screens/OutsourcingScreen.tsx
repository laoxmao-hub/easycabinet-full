/**
 * ĐỀ NGHỊ VẬT TƯ - GIA CÔNG NGOÀI (menu Sản xuất) — mua hàng riêng của xưởng:
 *   · vật tư sử dụng chung cho xưởng (chọn từ Danh mục vật tư loại "VT sản xuất chung" / CCDC) — kho nhận, cộng tồn
 *   · các món gia công ngoài theo BOM phát hành của dự án — xưởng nhận
 * Thủ kho lập phiếu theo BOM → Kế hoạch kiểm → Mua hàng lập ĐNMH → CEO duyệt → Mua hàng phát hành đơn đặt gia công →
 * gửi NCC / NCC xác nhận → thanh toán theo quy trình chung (Hợp đồng NCC, Thanh toán) → xưởng nhận hàng.
 * Quy trình chi tiết: lib/giaCongNgoai.ts
 */
import NhanCanGiao from '../components/NhanCanGiao';
import { giaoTreHon, homNayISO, ngayVN } from '../lib/ngayCanGiao';
import { collection, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  Ban, Boxes, CheckCircle2, Paperclip, ShoppingCart, ChevronRight, ClipboardCheck, Factory, FileText, Loader2, PackageCheck, Pencil, Plus, RefreshCw, Search, Send, Truck, Undo2, Upload, Trash2, Wallet, X, XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { timTheoMaTrongThongBao } from '../lib/moTheoThongBao';
import type { HopDong } from '../lib/hopDong';
import { useQuyen } from '../lib/phanQuyen';
import { khopTuKhoa } from '../lib/formatters';
import { laBanDemo } from '../lib/banDemo';
import { napMauGCN, xoaMauGCN } from '../lib/mauGiaCongNgoai';
import { loaiKhoCua } from '../lib/loaiKho';
import ContractScreen from './ContractScreen';
import { canLapHopDong, poDaThanhToan, trangThaiPO } from '../lib/trangThaiMuaHang';
import { chuanHoaChiPhi, giaTriNCC, giaTriPhieu, idMoi, MUC_VAT, VAT_MAC_DINH, vatCua, type ChiPhiKhac } from '../lib/giaTriDonMua';
import { docTepChungTu, luuChungTu, xoaChungTu, type TepChungTu } from '../lib/chungTuKho';
import { DsTepXem } from '../components/TepDinhKem';
import { useLienKet } from '../lib/lienKet';
import { maPhieuKho } from '../lib/soKho';
import { luuChungTu as luuChungTuKho, type TepChoLuu } from '../lib/chungTuKho';
import { ONhapChungTu } from '../components/ChungTuNhapKho';
import { nhanTrangThaiDN, useDeNghiCaNhan } from '../lib/deNghiCaNhan';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { getProjectExtras } from '../lib/engineeringProjectStore';
import type { TepGCN } from '../lib/bomDuAn';
import {
  buocPhieuXuong, ceoTraLaiPhieuVT, laVTTuMua, HAN_MUC_TU_MUA, chuyenLuongMuaHangVT, ghiMuaQuyTK, giaiChiCuaPhieu, tienMuaQuy, HUY_DUOC_GCN, huyPhieuGCN, ceoTraLaiDNMH, giaTriXuong, lapDNMHXuong, luuFileBaoGiaXuong, soDNMHXuong, vatNCCXuong,
  BUOC_XUONG, MA_XUONG, NHAN_GCN, TEN_LOAI_PHIEU, TEN_XUONG, ceoDuyetGCN, daDeNghiTheoMuc, keHoachKiemGCN, laDongBomKTGCN, laMucGCN, laPhieuGCN, loaiPhieuXuong, mucGCNChoDeNghi,
  luuPhieuGCN, nhanHangGCN, phatHanhDonGCN, quyCachMuc, tenMucBomKT, mucGCNTrongExtras, tongTienGCN, khoaMucBomKT, type DongGCN, type LoaiPhieuXuong, type TrangThaiGCN,
} from '../lib/giaCongNgoai';
import { maHienThiCuaVatTu, maVatTuHienThi } from '../lib/maVatTuHienThi';
import { tenVatTuCoPipe } from '../lib/tenVatTu';
import { useDanhMucVatTu } from '../lib/danhMucVatTu';
import MaVatTuCopy from '../components/MaVatTuCopy';
import { ThanhLocVatTu, useBoLocVatTu } from '../components/ThanhLocVatTu';
import { useTonKhoVatTu } from '../lib/tonKhoVatTu';

const tien = (n: any) => (Number(n) || 0).toLocaleString('vi-VN');
const ngayGio = (v: any) => {
  const d = v ? (typeof v?.toDate === 'function' ? v.toDate() : new Date(v)) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleString('vi-VN') : '';
};
const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-500';

interface NCC { code: string; name: string; email?: string; phone?: string }
interface DuAnCH { id: string; projectCode: string; projectName: string; isCompleted?: boolean }

export const OutsourcingScreen: React.FC = () => {
  const { user, userProfile, roles, hasRole } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const quyen = useQuyen();
  const ten = userProfile?.ten_that || user?.displayName || 'Người dùng';
  /** Thủ kho kiêm mua hàng: người lập phiếu, phát hành đơn, theo dõi NCC, nhận hàng — giao theo vị trí ở quyền "Lập đề nghị vật tư xưởng / gia công ngoài" */
  // Lập phiếu đề nghị xưởng / gia công ngoài: theo ma trận phê duyệt ở bước "lap_dnvt_xuong" (mặc định thủ kho)
  const laNguoiLap = quyen.laAdmin || quyen.duocDuyet('lap_dnvt_xuong');
  // Lập ĐNMH, sửa ĐNMH, phát hành đơn và theo dõi NCC: bước "lap_dnmh_xuong" (mặc định Mua hàng)
  const laNguoiDNMH = quyen.laAdmin || quyen.duocDuyet('lap_dnmh_xuong');
  // Gửi NCC: theo bước "Gửi NCC" (chia sẻ cho nhân sự) hoặc người lập ĐNMH
  const duocGuiNCC = laNguoiDNMH || quyen.duocDuyet('gui_ncc');
  const kiemDuoc = quyen.duocDuyet('gcn_ke_hoach_kiem');
  const ceoDuoc = quyen.duocDuyet('gcn_ceo_duyet');

  const [tab, setTab] = useState<'phieu' | 'don' | 'hd' | 'quy'>('phieu');
  const [muaQuy, setMuaQuy] = useState<any | null>(null);
  /** Giải chi (đề nghị cá nhân) — đối chiếu khoản mua nhỏ lẻ bằng quỹ thủ kho */
  const { ds: dsDeNghiCN } = useDeNghiCaNhan();
  const [dsPhieu, setDsPhieu] = useState<any[]>([]);
  const [dsPO, setDsPO] = useState<any[]>([]);
  const [dsDNMHXuong, setDsDNMHXuong] = useState<any[]>([]);
  /** ĐNMH đã lập từ ĐNVT của phiếu vật tư xưởng (dòng ghi số phiếu đề nghị nguồn) */
  const dnmhCua = (soDNVT?: string) => !soDNVT ? [] : dsDNMHXuong.filter(x => (x.items || []).some((i: any) => String(i.soPhieuDN || '').split(', ').includes(soDNVT)));
  const [dntt, setDntt] = useState<any[]>([]);
  const [hopDongs, setHopDongs] = useState<HopDong[]>([]);
  const [duAn, setDuAn] = useState<DuAnCH[]>([]);
  const [ncc, setNcc] = useState<NCC[]>([]);
  const [dangTai, setDangTai] = useState(true);
  const [loc, setLoc] = useState<'' | TrangThaiGCN>('');
  const [tim, setTim] = useState('');
  const [mo, setMo] = useState<string | null>(null);
  // Đến từ "Công việc của tôi": mở đúng phiếu gia công ngoài
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('purchaseRequests');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (dsPhieu.some(d => d.id === moPhieuYC)) { setLoc(''); setTim(''); setTab('phieu'); setMo(moPhieuYC); xongMoPhieuYC(); }
  }, [moPhieuYC, dsPhieu, xongMoPhieuYC]);
  const [form, setForm] = useState<null | { id?: string; loai: LoaiPhieuXuong; projectCode?: string; items?: DongGCN[]; ngayCan?: string; ghiChu?: string; chonSan?: boolean; thuKhoTuMua?: boolean }>(null);
  // Thông báo "BOM có mục gia công ngoài" → mở form đề nghị gia công ngoài của dự án đó, chọn sẵn các mục còn chờ
  const [choTbOutsourcing, setChoTbOutsourcing] = useState<{ t?: string; c?: string } | null>(null);
  useEffect(() => {
    if (!choTbOutsourcing || !dsPhieu.length) return;
    const d = timTheoMaTrongThongBao(dsPhieu, choTbOutsourcing.t, choTbOutsourcing.c, x => [x.soPhieu, x.dnmh?.soPhieu, x.soDNMH, x.soDNVT]);
    if (d) { setLoc(''); setTim(''); setTab('phieu'); setMo(d.id); }
    setChoTbOutsourcing(null);
  }, [choTbOutsourcing, dsPhieu]);
  useLienKet('outsourcing', ts => {
    if (ts.lap === 'gia_cong') { setTab('phieu'); setForm({ loai: 'gia_cong', projectCode: ts.pc || '', chonSan: true }); return; }
    if (ts._tbTitle || ts._tbContent) setChoTbOutsourcing({ t: ts._tbTitle, c: ts._tbContent });
  });
  /** Dòng BOM Kỹ thuật phân loại Gia công ngoài (đã phát hành) */
  const [bomGCN, setBomGCN] = useState<any[]>([]);
  const [locLoai, setLocLoai] = useState<'' | LoaiPhieuXuong>('');
  const [lyDo, setLyDo] = useState<null | { d: any; loai: 'tra_lai' | 'tu_choi' | 'tra_lai_dnmh' | 'tra_lai_vt' | 'huy' }>(null);
  const [lapDNMH, setLapDNMH] = useState<any | null>(null);
  const [lyDoText, setLyDoText] = useState('');
  const [phatHanh, setPhatHanh] = useState<any | null>(null);
  const [ngayGiao, setNgayGiao] = useState('');
  const [nhan, setNhan] = useState<any | null>(null);
  const [dangLuu, setDangLuu] = useState(false);
  const [dangNapMau, setDangNapMau] = useState(false);
  /** Làm mới: đọc lại BOM phát hành + phiếu để soát mục gia công ngoài còn sót chưa lập đề nghị */
  const [dangLamMoi, setDangLamMoi] = useState(false);
  const lamMoi = async () => {
    setDangLamMoi(true);
    try {
      const [bomSnap, prSnap] = await Promise.all([
        getDocs(query(collection(db, 'materialBOM'), where('giaCongNgoai', '==', true))),
        getDocs(collection(db, 'purchaseRequests')),
      ]);
      const bom = bomSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      const phieu = prSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(laPhieuGCN);
      setBomGCN(bom);
      setDsPhieu(phieu);
      const con = mucGCNChoDeNghi(bom, phieu);
      const soMuc = con.reduce((a, x) => a + x.muc.length, 0);
      if (soMuc > 0) showSuccess(`Đã kiểm lại: còn ${soMuc} mục gia công ngoài ở ${con.length} dự án chưa lập đề nghị. Xem khối vàng bên dưới.`);
      else showSuccess('Đã kiểm lại BOM phát hành: không còn mục gia công ngoài nào sót — mọi mục đều đã có phiếu đề nghị.');
    } catch (e) {
      console.error(e);
      showError('Không kiểm lại được dữ liệu BOM.');
    } finally { setDangLamMoi(false); }
  };
  const coMau = dsPhieu.some(d => String(d.id).startsWith('mau_gcn_'));
  /** Bản demo: nạp / xoá bộ dữ liệu mẫu để chạy thử toàn bộ quy trình */
  const napMau = async () => {
    setDangNapMau(true);
    try {
      await napMauGCN();
      setLoc(''); setTim(''); setTab('phieu');
      showSuccess('Đã nạp dữ liệu mẫu: dự án MAU-GCN, 4 NCC, 9 phiếu gia công ở đủ các bước, 2 phiếu đề nghị vật tư xưởng (1 đã chuyển Mua hàng thành ĐNVT DNCC-XUONG-001), 5 đơn đặt gia công, 3 hợp đồng và 2 ĐNTT đã chi.');
    } catch (e) { console.error(e); showError('Không nạp được dữ liệu mẫu.'); }
    finally { setDangNapMau(false); }
  };
  const xoaMau = () => showConfirm({
    title: 'Xoá dữ liệu mẫu đề nghị vật tư - gia công ngoài',
    message: 'Xoá dự án MAU-GCN, vật tư xưởng mẫu cùng các phiếu, đơn, hợp đồng, ĐNTT mẫu? Phiếu bạn tự lập thêm trên dự án mẫu (nếu có) vẫn giữ lại.',
    onConfirm: async () => {
      try { await xoaMauGCN(); showSuccess('Đã xoá dữ liệu mẫu gia công ngoài.'); }
      catch (e) { console.error(e); showError('Không xoá được dữ liệu mẫu.'); }
    },
  });

  useEffect(() => {
    const loi = (c: string) => (e: any) => console.error(`Lỗi tải ${c}:`, e);
    const us = [
      onSnapshot(collection(db, 'purchaseRequests'), s => {
        const tatCa = s.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
        setDsPhieu(tatCa.filter(laPhieuGCN));
        // ĐNMH của Mua hàng cho trung tâm XUONG — để lần theo phiếu vật tư xưởng đã chuyển Mua hàng
        setDsDNMHXuong(tatCa.filter(d => !laPhieuGCN(d) && d.projectCode === MA_XUONG));
        setDangTai(false);
      }, loi('purchaseRequests')),
      onSnapshot(collection(db, 'purchaseOrders'), s => setDsPO(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(laPhieuGCN)), loi('purchaseOrders')),
      onSnapshot(collection(db, 'paymentRequests'), s => setDntt(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi('paymentRequests')),
      onSnapshot(collection(db, 'contracts'), s => setHopDongs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as HopDong[]), loi('contracts')),
      onSnapshot(collection(db, 'projectConfigs'), s => setDuAn(s.docs.map(d => {
        const x = d.data() as any;
        return { id: d.id, projectCode: x.projectCode || d.id, projectName: x.projectName || x.name || '', isCompleted: !!x.isCompleted };
      })), loi('projectConfigs')),
    ];
    us.push(onSnapshot(query(collection(db, 'materialBOM'), where('giaCongNgoai', '==', true)), s => setBomGCN(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi('materialBOM')));
    us.push(onSnapshot(collection(db, 'suppliers'), s => setNcc(s.docs.map(d => {
      const x = d.data() as any;
      return { code: x.supplierCode || d.id, name: x.name || '', email: x.email || '', phone: x.phone || '' };
    }).filter(n => n.code)), loi('suppliers')));
    return () => us.forEach(u => u());
  }, []);

  const sapXep = (a: any, b: any) => String(b.soPhieu || b.soPO || '').localeCompare(String(a.soPhieu || a.soPO || ''));
  const dsLoc = useMemo(() => dsPhieu
    .filter(d => !locLoai || loaiPhieuXuong(d) === locLoai)
    .filter(d => !loc || d.gcnTrangThai === loc)
    .filter(d => !tim.trim() || khopTuKhoa([d.soPhieu, d.projectCode, d.projectName, d.createdByName, ...(d.items || []).flatMap((i: any) => [i.materialCode, i.materialName, i.tenNCC, i.chonNCC])].filter(Boolean), tim))
    .sort(sapXep), [dsPhieu, loc, tim, locLoai]);
  const dem = (t: TrangThaiGCN) => dsPhieu.filter(d => d.gcnTrangThai === t).length;
  /** Mục gia công ngoài từ BOM phát hành còn chưa lập đề nghị — theo dự án */
  const choDeNghi = useMemo(() => mucGCNChoDeNghi(bomGCN, dsPhieu).map(x => ({ ...x, projectName: duAn.find(d => d.projectCode === x.projectCode)?.projectName || '' })), [bomGCN, dsPhieu, duAn]);
  const viecCuaToi = dsPhieu.filter(d => (d.gcnTrangThai === 'cho_ke_hoach' && kiemDuoc) || (d.gcnTrangThai === 'cho_ceo' && ceoDuoc) || (['cho_dnmh', 'da_duyet'].includes(d.gcnTrangThai) && laNguoiDNMH)).length
    + (laNguoiLap ? choDeNghi.length : 0);

  /* ── Hành động trên phiếu ── */
  const kiem = (d: any) => showConfirm({
    title: `Kế hoạch kiểm phiếu ${loaiPhieuXuong(d) === 'vat_tu' ? 'đề nghị vật tư xưởng' : 'gia công ngoài'}`,
    message: `Xác nhận ${d.soPhieu} (${(d.items || []).length} mục) ${loaiPhieuXuong(d) === 'vat_tu' ? 'đúng nhu cầu sử dụng và tồn kho' : 'đúng số lượng BOM và tiến độ'}? ${loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) ? 'Phiếu trình CEO duyệt, duyệt xong chuyển Mua hàng lập ĐNMH.' : 'Thủ kho kiêm mua hàng xưởng lập đề nghị mua hàng trình CEO.'}`,
    onConfirm: async () => {
      try { await keHoachKiemGCN(d, true, ten); showSuccess(`${d.soPhieu}: Kế hoạch đã kiểm — ${loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) ? 'chờ CEO duyệt' : 'chờ thủ kho lập ĐNMH'}.`); }
      catch (e) { console.error(e); showError('Không cập nhật được phiếu.'); }
    },
  });
  const duyet = (d: any) => {
    // Vật tư dùng chung xưởng (quy trình mới): CEO duyệt ĐNVT → chuyển Mua hàng lập ĐNMH theo quy trình chung
    if (loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) && !d.dnmh) return showConfirm({
      title: 'CEO duyệt đề nghị vật tư dùng chung xưởng',
      message: `Duyệt ${d.soPhieu} — ${(d.items || []).length} mã: ${(d.items || []).slice(0, 4).map((i: any) => `${i.materialCode} ${i.quantity} ${i.unit}`).join(', ')}${(d.items || []).length > 4 ? '…' : ''}? Duyệt xong phiếu chuyển Mua hàng (Quản lý chuỗi cung ứng) lập ĐNMH theo quy trình chung.`,
      onConfirm: async () => {
        try { await ceoDuyetGCN(d, true, ten); showSuccess(`Đã duyệt ${d.soPhieu} — đã báo Mua hàng lập ĐNMH.`); }
        catch (e) { console.error(e); showError('Không cập nhật được phiếu.'); }
      },
    });
    const g = giaTriXuong(d);
    const so = d.dnmh?.soPhieu || d.soPhieu;
    showConfirm({
      title: 'CEO duyệt đề nghị mua hàng xưởng',
      message: `Duyệt ${so} (từ ${d.soPhieu}${loaiPhieuXuong(d) === 'vat_tu' ? ', vật tư dùng chung xưởng' : `, dự án ${d.projectCode}`}) — tổng ${tien(g.tong)} đ, gồm VAT ${tien(g.tienVAT)} đ? Duyệt xong phát hành đơn đặt hàng cho NCC.`,
      onConfirm: async () => {
        try {
          await ceoDuyetGCN(d, true, ten);
          showSuccess(`Đã duyệt ${so} — ${laVTTuMua(d) ? 'thủ kho mua bằng quỹ thủ kho' : 'chờ thủ kho phát hành đơn đặt hàng'}.`);
        }
        catch (e) { console.error(e); showError('Không cập nhật được phiếu.'); }
      },
    });
  };
  const xacNhanLyDo = async () => {
    if (!lyDo || !lyDoText.trim()) return;
    try {
      if (lyDo.loai === 'tra_lai') await keHoachKiemGCN(lyDo.d, false, ten, lyDoText.trim());
      else if (lyDo.loai === 'tra_lai_dnmh') await ceoTraLaiDNMH(lyDo.d, ten, lyDoText.trim());
      else if (lyDo.loai === 'huy') await huyPhieuGCN(lyDo.d, ten, lyDoText.trim());
      else if (lyDo.loai === 'tra_lai_vt') await ceoTraLaiPhieuVT(lyDo.d, ten, lyDoText.trim());
      else await ceoDuyetGCN(lyDo.d, false, ten, lyDoText.trim());
                showSuccess(lyDo.loai === 'huy' ? `Đã huỷ ${lyDo.d.soPhieu}.` : lyDo.loai === 'tu_choi' ? `Đã từ chối ${lyDo.d.soPhieu}.` : `Đã trả lại ${lyDo.loai === 'tra_lai_dnmh' ? (lyDo.d.dnmh?.soPhieu || lyDo.d.soPhieu) : lyDo.d.soPhieu} cho người lập.`);
      setLyDo(null);
    } catch (e) { console.error(e); showError('Không cập nhật được phiếu.'); }
  };
  const thucHienPhatHanh = async () => {
    if (!phatHanh) return;
    setDangLuu(true);
    try {
      const so = await phatHanhDonGCN(phatHanh, ncc, ten, ngayGiao);
      showSuccess(`Đã phát hành ${so.length} đơn đặt hàng: ${so.join(', ')}.`);
      setPhatHanh(null); setTab('don');
    } catch (e) { console.error(e); showError('Không phát hành được đơn. Vui lòng thử lại.'); }
    finally { setDangLuu(false); }
  };
  const doiTTDon = (p: any, moi: 'sent' | 'confirmed', nhanTT: string) => showConfirm({
    title: nhanTT,
    message: moi === 'confirmed' && p.status === 'issued'
      ? `${p.soPO} — ${p.supplierName}. Gửi NCC đơn gia công ngoài (mặc định NCC đã xác nhận) — chuyển thẳng sang hợp đồng / thanh toán?`
      : `${p.soPO} — ${p.supplierName}. Xác nhận chuyển trạng thái?`,
    onConfirm: async () => {
      try {
        await updateDoc(doc(db, 'purchaseOrders', p.id), {
          status: moi, capNhatLuc: serverTimestamp(),
          ...(moi === 'sent' || p.status === 'issued' ? { ngayGuiNCC: serverTimestamp(), nguoiGui: ten } : {}),
        });
        showSuccess(`${p.soPO}: ${nhanTT}.${moi === 'confirmed' ? ' Lập hợp đồng / ĐNTT theo quy trình thanh toán chung.' : ''}`);
      } catch (e) { console.error(e); showError('Không cập nhật được đơn.'); }
    },
  });

  return (
    <div className="w-full px-4 py-6 space-y-5" data-gia-cong-ngoai>
      <div className="bg-white rounded-lg border border-slate-200 shadow-sm p-5 flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-lg font-black text-slate-800 flex items-center gap-2"><Factory size={20} className="text-violet-600" /> Đề nghị Vật tư - Gia công ngoài</h1>
          <div className="text-xs text-slate-500 mt-1 space-y-0.5" data-luong-xuong>
            <p><b className="text-violet-700">Vật tư dùng chung:</b> thủ kho lập ĐNVT → Kế hoạch kiểm → CEO duyệt → Mua hàng lập ĐNMH theo quy trình chung, kho nhận cộng tồn.</p>
            <p><b className="text-amber-700">Vật tư nhỏ lẻ dưới 3 triệu:</b> thủ kho lập ĐNVT → Kế hoạch kiểm → thủ kho lập ĐNMH → CEO duyệt → thủ kho mua bằng quỹ riêng, nhập kho → giải chi (đối chiếu ở tab Quỹ thủ kho).</p>
            <p><b className="text-slate-700">Gia công ngoài:</b> thủ kho lập đề nghị → Kế hoạch kiểm → thủ kho lập ĐNMH → CEO duyệt → thủ kho phát hành đơn → gửi NCC (mặc định NCC đã xác nhận) → hợp đồng / thanh toán chung, xưởng nhận hàng.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {laBanDemo() && (
            <button onClick={napMau} disabled={dangNapMau} data-nap-mau-gcn title="Chỉ có ở bản demo"
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-violet-300 bg-violet-100 text-violet-700 text-[11px] font-black uppercase tracking-widest hover:bg-violet-200 disabled:opacity-50 cursor-pointer">
              {dangNapMau ? <Loader2 size={14} className="animate-spin" /> : <ClipboardCheck size={14} />} {coMau ? 'Nạp lại dữ liệu mẫu' : 'Nạp dữ liệu mẫu'}
            </button>
          )}
          {laBanDemo() && coMau && (
            <button onClick={xoaMau} data-xoa-mau-gcn className="px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-500 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer">Xoá mẫu</button>
          )}
          <button onClick={lamMoi} disabled={dangLamMoi} data-lam-moi-gcn title="Đọc lại BOM phát hành và phiếu để tìm mục còn sót cần lập đề nghị"
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 disabled:opacity-50 cursor-pointer">
            {dangLamMoi ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Làm mới
          </button>
          {viecCuaToi > 0 && <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-black">{`${viecCuaToi} việc chờ bạn xử lý`}</span>}
          {laNguoiLap && (
            <>
              <button onClick={() => setForm({ loai: 'vat_tu', thuKhoTuMua: true })} data-lap-phieu-vt-le title="Vật tư nhỏ lẻ dưới 3 triệu: thủ kho trình duyệt, tự lập ĐNMH, mua và thanh toán bằng quỹ thủ kho, giải chi sau"
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-amber-500 bg-white text-amber-700 text-[11px] font-black uppercase tracking-widest hover:bg-amber-100 cursor-pointer">
                <ShoppingCart size={14} /> Vật tư nhỏ lẻ · tự mua
              </button>
              <button onClick={() => setForm({ loai: 'vat_tu' })} data-lap-phieu-vt className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-violet-600 bg-white text-violet-700 text-[11px] font-black uppercase tracking-widest hover:bg-violet-100 cursor-pointer">
                <Boxes size={14} /> Đề nghị vật tư xưởng
              </button>
              <button onClick={() => setForm({ loai: 'gia_cong' })} data-lap-phieu-gcn className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-violet-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-violet-700 cursor-pointer">
                <Plus size={14} /> Đề nghị gia công ngoài
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="bg-white rounded-lg border border-slate-200 p-1 flex gap-1">
          <button onClick={() => setTab('phieu')} className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${tab === 'phieu' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{`Phiếu đề nghị (${dsPhieu.length})`}</button>
          <button onClick={() => setTab('don')} className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${tab === 'don' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{`Đơn đặt hàng (${dsPO.length})`}</button>
          <button onClick={() => setTab('quy')} data-tab-quy-tk className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${tab === 'quy' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{`Quỹ thủ kho · đối chiếu (${dsPhieu.filter(x => laVTTuMua(x) && x.muaQuy).length})`}</button>
          <button onClick={() => setTab('hd')} data-tab-hd-gcn className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${tab === 'hd' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{`Hợp đồng NCC (${hopDongs.filter(h => (h as any).loai === 'ncc' && h.boPhan === 'xuong_gcn').length})`}</button>
        </div>
        {tab !== 'hd' && tab !== 'quy' && <div className="relative flex-1 min-w-[220px] max-w-md ml-auto">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm số phiếu, dự án, mã vật tư / BOM, NCC" className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-400" />
        </div>}
      </div>

      {tab === 'phieu' && (
        <>
          {choDeNghi.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-100 p-3 space-y-2" data-gcn-cho-de-nghi>
              <div className="flex items-center gap-2 text-amber-800">
                <Factory size={15} />
                <span className="text-xs font-black uppercase tracking-widest">{`Gia công ngoài từ BOM phát hành · chờ lập đề nghị · ${choDeNghi.length} dự án, ${choDeNghi.reduce((a, x) => a + x.muc.length, 0)} mục`}</span>
              </div>
              {choDeNghi.map(x => (
                <div key={x.projectCode} className="rounded-lg border border-amber-200 bg-white px-3 py-2 flex flex-wrap items-start justify-between gap-2" data-gcn-cho-du-an={x.projectCode}>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs">
                      <span className="font-mono font-black text-indigo-700">{x.projectCode}</span>
                      {x.projectName && <span className="text-slate-600">{` · ${x.projectName}`}</span>}
                      <span className="ml-2 px-1.5 py-0.5 rounded-lg bg-sky-100 text-sky-700 text-[10px] font-black">{x.bomLoai === 'chinh' ? 'BOM chính' : 'BOM tạm'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {x.muc.map(m => (
                        <span key={m.materialCode} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-100 text-[11px] text-slate-700" title={m.tepDinhKem.map(f => f.name).join(', ')}>
                          <b className="font-mono">{m.materialCode}</b>{m.materialName ? ` ${m.materialName}` : ''}
                          <span className="font-black text-amber-700">{` · còn ${m.conLai} ${m.unit}`}</span>
                          {m.tepDinhKem.length > 0 && (
                            <button type="button" data-mo-ban-ve-gcn={m.materialCode}
                              onClick={() => moTepHoSoDuAn({ name: m.tepDinhKem[0].name, fileId: m.tepDinhKem[0].id }).catch((e: any) => showError(e?.message || `Không mở được "${m.tepDinhKem[0].name}".`))}
                              title={`Mở bản vẽ: ${m.tepDinhKem.map(f => f.name).join(', ')}`}
                              className="inline-flex items-center gap-0.5 text-sky-700 hover:text-sky-800 hover:underline cursor-pointer"><Paperclip size={10} />{m.tepDinhKem.length}</button>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                  {laNguoiLap && (
                    <button onClick={() => setForm({ loai: 'gia_cong', projectCode: x.projectCode, chonSan: true })} data-lap-tu-bom-gcn={x.projectCode}
                      className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-black hover:bg-violet-700 cursor-pointer">
                      <Plus size={12} /> Lập đề nghị gia công ngoài
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5" data-loc-loai-phieu>
            {([['', 'Mọi loại phiếu'], ['vat_tu', TEN_LOAI_PHIEU.vat_tu], ['gia_cong', TEN_LOAI_PHIEU.gia_cong]] as const).map(([k, n]) => (
              <button key={k || 'all'} onClick={() => setLocLoai(k)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black border cursor-pointer ${locLoai === k ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                {`${n} (${k ? dsPhieu.filter(d => loaiPhieuXuong(d) === k).length : dsPhieu.length})`}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([['', 'Tất cả', dsPhieu.length], ['cho_ke_hoach', 'Chờ Kế hoạch kiểm', dem('cho_ke_hoach')], ['cho_dnmh', 'Chờ lập ĐNMH', dem('cho_dnmh')], ['cho_ceo', 'Chờ CEO duyệt', dem('cho_ceo')], ['da_duyet', 'Chờ phát hành đơn', dem('da_duyet')], ['da_dat', 'Đã đặt hàng', dem('da_dat')], ['chuyen_mua_hang', 'Đã chuyển Mua hàng', dem('chuyen_mua_hang')], ['da_mua_quy', 'Đã mua quỹ thủ kho', dem('da_mua_quy')], ['tra_lai', 'Trả lại', dem('tra_lai')], ['tu_choi', 'Từ chối', dem('tu_choi')], ['da_huy', 'Đã huỷ', dem('da_huy')]] as const).map(([k, n, c]) => (
              <button key={k || 'all'} onClick={() => setLoc(k)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black border cursor-pointer ${loc === k ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>{`${n} (${c})`}</button>
            ))}
          </div>
          <div className="bg-white rounded-lg border border-slate-200 shadow-sm divide-y divide-slate-100">
            {dangTai ? <p className="py-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> Đang tải…</p>
              : dsLoc.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">{laNguoiLap ? 'Chưa có phiếu nào. Bấm «Đề nghị vật tư xưởng» hoặc «Đề nghị gia công ngoài» để lập phiếu.' : 'Chưa có phiếu nào.'}</p>
              : dsLoc.map(d => {
                const ttGoc = NHAN_GCN[d.gcnTrangThai as TrangThaiGCN] || NHAN_GCN.cho_ke_hoach;
                // Vật tư dùng chung xưởng: CEO duyệt chính phiếu ĐNVT (chưa có ĐNMH)
                const tt = loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) && !d.dnmh && d.gcnTrangThai === 'cho_ceo' ? { ...ttGoc, text: 'Kế hoạch đã kiểm · chờ CEO duyệt' } : ttGoc;
                const dangMo = mo === d.id;
                const { buoc: dsBuoc, hienTai: buocHT } = buocPhieuXuong(d, laVTTuMua(d) ? giaiChiCuaPhieu(d, dsDeNghiCN)?.gc.trangThai === 'hoan_tat' : dnmhCua(d.soDNVT).length > 0);
                return (
                  <div key={d.id} data-phieu-gcn={d.soPhieu}>
                    <div className="px-4 py-3 space-y-2">
                    <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                      <button type="button" onClick={() => setMo(dangMo ? null : d.id)} className="flex-1 min-w-0 flex items-start gap-2 text-left cursor-pointer">
                        <ChevronRight size={15} className={`mt-0.5 text-slate-400 transition-transform ${dangMo ? 'rotate-90' : ''}`} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-slate-800 font-mono">{d.soPhieu}</span>
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${loaiPhieuXuong(d) === 'vat_tu' ? 'bg-amber-100 text-amber-800' : 'bg-violet-100 text-violet-700'}`} data-loai-phieu={loaiPhieuXuong(d)}>{TEN_LOAI_PHIEU[loaiPhieuXuong(d)]}</span>
                            {laVTTuMua(d) && <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-200 text-amber-900" data-vt-tu-mua={d.soPhieu}>Nhỏ lẻ · thủ kho tự mua</span>}
                            <span className="text-[11px] font-black text-indigo-700">{d.projectCode}</span>
                            {d.projectName && <span className="text-[11px] text-slate-500">{d.projectName}</span>}
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${tt.cls}`} data-trang-thai-gcn={d.gcnTrangThai}>{tt.text}</span>
                            {!['tu_choi', 'da_huy'].includes(d.gcnTrangThai) && <NhanCanGiao ngay={d.ngayCanGiao || d.ngayCan} />}
                          </div>
                          {d.gcnTrangThai === 'da_mua_quy' && d.muaQuy && (() => {
                            const gc = giaiChiCuaPhieu(d, dsDeNghiCN);
                            return <p className="text-[11px] font-bold mt-0.5 text-emerald-700" data-mua-quy-info={d.soPhieu}>
                              {`Mua ${ngayVN(d.muaQuy.ngayMua)} · ${d.muaQuy.ncc || '—'} · ${tien(d.muaQuy.soTien)} đ (quỹ thủ kho)${d.muaQuy.maPN ? ` · nhập kho ${d.muaQuy.maPN}` : ''} · `}
                              <span className={gc ? (gc.gc.trangThai === 'hoan_tat' ? 'text-emerald-700' : 'text-sky-700') : 'text-amber-700'}>{gc ? `giải chi ${gc.gc.soPhieu} · ${nhanTrangThaiDN(gc.gc)[0]}` : 'chưa giải chi'}</span>
                            </p>;
                          })()}
                          {d.gcnTrangThai === 'da_dat' && (() => {
                            // Phiếu vật tư xưởng: kho nhận theo từng đơn; phiếu gia công: xưởng nhận theo đơn
                            const don = dsPO.filter(x => x.nguonDeNghi === d.soPhieu);
                            const nhanDu = don.length > 0 && don.every(x => x.status === 'received');
                            const coNhan = don.some(x => x.status === 'received' || (x.dongNhan || []).some((n: any) => Number(n.slNhan) > 0));
                            if (!coNhan) return null;
                            const ai = loaiPhieuXuong(d) === 'vat_tu' ? 'Kho' : 'Xưởng';
                            return <p className={`text-[11px] font-bold mt-0.5 ${nhanDu ? 'text-emerald-700' : 'text-amber-700'}`} data-da-nhan-gcn={d.soPhieu}>
                              {nhanDu ? `${ai} đã nhận đủ hàng${loaiPhieuXuong(d) === 'vat_tu' ? ' · đã cộng tồn' : ''}` : `${ai} đã nhận một phần · ${don.filter(x => x.status === 'received').length}/${don.length} đơn đủ`}
                            </p>;
                          })()}
                          {d.dnmh && <p className="text-[11px] font-bold text-violet-700 mt-0.5" data-so-dnmh-xuong={d.dnmh.soPhieu}>{`ĐNMH ${d.dnmh.soPhieu} · ${tien(giaTriXuong(d).tong)} đ (gồm VAT) · ${d.dnmh.boi}`}</p>}
                          {d.gcnTrangThai === 'cho_dnmh' && d.lyDoTraLaiDNMH && <p className="text-[11px] font-bold text-rose-600 mt-0.5">{`ĐNMH bị trả lại — ${d.lyDoTraLaiDNMH}`}</p>}
                          <p className="text-[11px] text-slate-500 mt-0.5">{`${(d.items || []).length} mục${!d.dnmh && Number(d.tongTien) > 0 ? ` · ${tien(d.tongTien)} đ` : ''} · lập bởi ${d.createdByName || '—'} ${ngayGio(d.createdAt)}${(d.ngayCanGiao || d.ngayCan) ? ` · cần giao ${ngayVN(d.ngayCanGiao || d.ngayCan)}` : ''}`}</p>
                          {(d.lyDoTraLai || d.lyDoTuChoi) && ['tra_lai', 'tu_choi'].includes(d.gcnTrangThai) && <p className="text-[11px] font-bold text-rose-600 mt-0.5">{`Lý do: ${d.lyDoTraLai || d.lyDoTuChoi}`}</p>}
                          {d.gcnTrangThai === 'da_huy' && <p className="text-[11px] font-bold text-slate-600 mt-0.5" data-ly-do-huy={d.soPhieu}>{`Huỷ bởi ${d.huy?.boi || ''}${d.huy?.luc ? ` · ${ngayGio(d.huy.luc)}` : ''} — ${d.lyDoHuy || ''}`}</p>}
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {d.gcnTrangThai === 'cho_ke_hoach' && kiemDuoc && <>
                          <button onClick={() => { setLyDoText(''); setLyDo({ d, loai: 'tra_lai' }); }} className="px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-100 text-orange-700 text-[11px] font-black hover:bg-orange-200 flex items-center gap-1 cursor-pointer"><Undo2 size={12} /> Trả lại</button>
                          <button onClick={() => kiem(d)} data-kh-kiem={d.soPhieu} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-black hover:bg-amber-700 flex items-center gap-1 cursor-pointer"><ClipboardCheck size={12} /> Kế hoạch kiểm · đạt</button>
                        </>}
                        {d.gcnTrangThai === 'cho_dnmh' && laNguoiLap && laVTTuMua(d) && (
                          <button onClick={() => showConfirm({ title: 'Chuyển luồng Mua hàng', message: `Chuyển ${d.soPhieu} sang luồng Mua hàng (giá trị từ ${tien(HAN_MUC_TU_MUA)} đ hoặc không tự mua được)? Phiếu trình CEO duyệt, duyệt xong Mua hàng lập ĐNMH.`,
                            onConfirm: async () => { try { await chuyenLuongMuaHangVT(d, ten); showSuccess(`${d.soPhieu} đã chuyển luồng Mua hàng — chờ CEO duyệt.`); } catch (e) { console.error(e); showError('Không chuyển được.'); } } })}
                            data-chuyen-luong={d.soPhieu} className="px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white text-violet-700 text-[11px] font-black hover:bg-violet-100 flex items-center gap-1 cursor-pointer"><ShoppingCart size={12} /> Chuyển Mua hàng</button>
                        )}
                        {d.gcnTrangThai === 'cho_dnmh' && laNguoiLap && (
                          <button onClick={() => setLapDNMH({ ...d }) } data-lap-dnmh-xuong={d.soPhieu} className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-black hover:bg-violet-700 flex items-center gap-1 cursor-pointer"><ShoppingCart size={12} /> {d.dnmh ? 'Sửa ĐNMH' : 'Lập ĐNMH'}</button>
                        )}
                        {d.gcnTrangThai === 'cho_ceo' && ceoDuoc && loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) && !d.dnmh && <>
                          <button onClick={() => { setLyDoText(''); setLyDo({ d, loai: 'tra_lai_vt' }); }} data-ceo-tra-lai-vt={d.soPhieu} className="px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-100 text-orange-700 text-[11px] font-black hover:bg-orange-200 flex items-center gap-1 cursor-pointer"><Undo2 size={12} /> Trả lại</button>
                          <button onClick={() => { setLyDoText(''); setLyDo({ d, loai: 'tu_choi' }); }} className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-100 text-rose-600 text-[11px] font-black hover:bg-rose-200 flex items-center gap-1 cursor-pointer"><XCircle size={12} /> Từ chối</button>
                          <button onClick={() => duyet(d)} data-ceo-duyet={d.soPhieu} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"><CheckCircle2 size={12} /> CEO duyệt · chuyển Mua hàng</button>
                        </>}
                        {d.gcnTrangThai === 'cho_ceo' && ceoDuoc && !(loaiPhieuXuong(d) === 'vat_tu' && !laVTTuMua(d) && !d.dnmh) && <>
                          <button onClick={() => { setLyDoText(''); setLyDo({ d, loai: 'tra_lai_dnmh' }); }} data-ceo-tra-lai-dnmh={d.soPhieu} className="px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-100 text-orange-700 text-[11px] font-black hover:bg-orange-200 flex items-center gap-1 cursor-pointer"><Undo2 size={12} /> Trả lại ĐNMH</button>
                          <button onClick={() => { setLyDoText(''); setLyDo({ d, loai: 'tu_choi' }); }} className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-100 text-rose-600 text-[11px] font-black hover:bg-rose-200 flex items-center gap-1 cursor-pointer"><XCircle size={12} /> Từ chối</button>
                          <button onClick={() => duyet(d)} data-ceo-duyet={d.soPhieu} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"><CheckCircle2 size={12} /> CEO duyệt ĐNMH</button>
                        </>}
                        {d.gcnTrangThai === 'da_duyet' && laNguoiLap && laVTTuMua(d) && (
                          <button onClick={() => setMuaQuy(d)} data-mua-quy={d.soPhieu} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"><Wallet size={12} /> Ghi mua · quỹ thủ kho · nhập kho</button>
                        )}
                        {d.gcnTrangThai === 'da_duyet' && laNguoiLap && !laVTTuMua(d) && (
                          <button onClick={() => { setNgayGiao(d.ngayCan || ''); setPhatHanh(d); }} data-phat-hanh-gcn={d.soPhieu} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"><Send size={12} /> Phát hành đơn đặt hàng</button>
                        )}
                        {d.gcnTrangThai === 'tra_lai' && laNguoiLap && (
                          <button onClick={() => setForm({ id: d.id, loai: loaiPhieuXuong(d), projectCode: d.projectCode, items: d.items, ngayCan: d.ngayCan, ghiChu: d.ghiChu, thuKhoTuMua: !!d.thuKhoTuMua })} className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-black hover:bg-violet-700 flex items-center gap-1 cursor-pointer"><Pencil size={12} /> Sửa & gửi lại</button>
                        )}
                        {HUY_DUOC_GCN.includes(d.gcnTrangThai) && (laNguoiLap || d.createdBy === user?.uid) && (
                          <button onClick={() => { setLyDoText(''); setLyDo({ d, loai: 'huy' }); }} data-huy-gcn={d.soPhieu} title="Huỷ phiếu (chưa phát hành đơn đặt hàng)"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-black hover:bg-slate-100 flex items-center gap-1 cursor-pointer"><Ban size={12} /> Huỷ phiếu</button>
                        )}
                        {d.gcnTrangThai === 'chuyen_mua_hang' && (() => {
                          const dn = dnmhCua(d.soDNVT);
                          return (
                            <span className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 text-[11px] font-black flex items-center gap-1" data-chuyen-mua-hang={d.soDNVT}>
                              <ShoppingCart size={12} /> {dn.length ? `${d.soDNVT} → ${dn.map(x => x.soDonHang || x.soPhieu).join(', ')}` : `${d.soDNVT} · chờ Mua hàng lập ĐNMH`}
                            </span>
                          );
                        })()}
                        {d.gcnTrangThai === 'da_dat' && (d.soPO || []).length > 0 && (
                          <button onClick={() => { setTab('don'); setTim(d.soPhieu); }} className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 text-[11px] font-black hover:bg-emerald-100 flex items-center gap-1 cursor-pointer"><Truck size={12} /> {(d.soPO || []).join(', ')}</button>
                        )}
                      </div>
                    </div>
                    {/* Giai đoạn xử lý phiếu — xuống dòng riêng để không choán chỗ khối thông tin */}
                    <div className="flex flex-wrap items-center gap-1.5" data-buoc-gcn>
                      {dsBuoc.map((b, i) => (
                        <span key={b} className={`px-2 py-1 rounded-lg text-[10px] font-black border ${d.gcnTrangThai === 'da_huy' ? 'border-slate-200 bg-white text-slate-300 line-through' : buocHT < 0 ? 'border-rose-200 bg-white text-rose-400' : i < buocHT || (i === dsBuoc.length - 1 && buocHT >= dsBuoc.length) ? 'border-emerald-200 bg-emerald-100 text-emerald-700' : i === buocHT ? 'border-amber-300 bg-amber-100 text-amber-800' : 'border-slate-200 bg-white text-slate-400'}`}
                          title={i === 1 && d.keHoachKiem ? `${d.keHoachKiem.boi} · ${ngayGio(d.keHoachKiem.luc)}` : dsBuoc.length === 4 && i === 2 && d.ceoDuyet ? `${d.ceoDuyet.boi} · ${ngayGio(d.ceoDuyet.luc)}` : i === 2 && d.dnmh ? `${d.dnmh.boi} · ${ngayGio(d.dnmh.luc)}` : i === 3 && d.ceoDuyet ? `${d.ceoDuyet.boi} · ${ngayGio(d.ceoDuyet.luc)}` : ''}>
                          {`${i + 1}. ${b}`}
                        </span>
                      ))}
                    </div>
                    </div>
                    {dangMo && (
                      <div className="px-4 pb-4 overflow-x-auto">
                        <BangDong items={d.items} coGia={!!d.dnmh || Number(d.tongTien) > 0} />
                        {d.dnmh && <TomTatDNMH d={d} ncc={ncc} />}
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                          {d.keHoachKiem && <span>{`Kế hoạch kiểm: ${d.keHoachKiem.boi} · ${ngayGio(d.keHoachKiem.luc)}`}</span>}
                          {d.dnmh && <span>{`Lập ĐNMH ${d.dnmh.soPhieu}: ${d.dnmh.boi} · ${ngayGio(d.dnmh.luc)}`}</span>}
                          {d.ceoDuyet && !d.ceoDuyet.tuChoi && <span>{`CEO duyệt: ${d.ceoDuyet.boi} · ${ngayGio(d.ceoDuyet.luc)}`}</span>}
                          {d.phatHanhBoi && <span>{`Phát hành đơn: ${d.phatHanhBoi} · ${ngayGio(d.ngayPhatHanh)}`}</span>}
                          {d.soDNVT && <span>{`Đã chuyển Mua hàng: ĐNVT ${d.soDNVT}`}</span>}
                          {dnmhCua(d.soDNVT).map(x => <span key={x.id}>{`ĐNMH ${x.soDonHang || x.soPhieu}: ${x.status === 'pending' ? 'chờ duyệt' : x.status === 'approved' ? 'đã duyệt' : x.status === 'ordered' ? 'đã đặt hàng' : x.status === 'received' ? 'đã nhận hàng' : x.status === 'rejected' ? 'bị từ chối' : x.status}`}</span>)}
                          {d.ghiChu && <span>{`Ghi chú: ${d.ghiChu}`}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </>
      )}

      {tab === 'don' && (
        <div className="bg-white rounded-lg border border-slate-200 shadow-sm divide-y divide-slate-100">
          {dsPO.filter(p => !tim.trim() || khopTuKhoa([p.soPO, p.nguonDNMH, p.projectCode, p.supplierName, p.supplierCode, ...(p.items || []).map((i: any) => i.materialCode)].filter(Boolean), tim)).sort(sapXep).map(p => {
            const ttGoc = trangThaiPO(p, hopDongs, dntt);
            // Hàng gia công về xưởng (không nhập kho vật tư)
            const tt = loaiPhieuXuong(p) === 'vat_tu' ? ttGoc : { ...ttGoc, text: ttGoc.text.replace(/^Kho đã nhận/, 'Xưởng đã nhận').replace(/kho nhận hàng/, 'xưởng nhận hàng') };
            const daTT = dntt.filter(x => x.poId === p.id && x.status === 'paid').reduce((a, x) => a + (Number(x.soTien) || 0), 0);
            const dangTT = dntt.filter(x => x.poId === p.id && !['paid', 'rejected'].includes(x.status));
            const nhanDuoc = p.status === 'confirmed' && poDaThanhToan(p, dntt);
            return (
              <div key={p.id} className="px-4 py-3 space-y-2" data-don-gcn={p.soPO}>
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-slate-800 font-mono">{p.soPO}</span>
                      <span className="text-[11px] font-bold text-slate-700">{p.supplierName}</span>
                      <span className="text-[11px] font-black text-indigo-700">{p.projectCode}</span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${tt.cls}`} data-trang-thai-don-gcn>{tt.text}</span>
                      {!['received', 'cancelled'].includes(p.status) && <NhanCanGiao ngay={p.ngayCanGiao} />}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{`Theo ${p.nguonDNMH || '—'} · ${(p.items || []).length} mục · ${tien(p.tongTien)} đ${Number(p.tienVAT) > 0 ? ` (gồm VAT ${tien(p.tienVAT)} đ)` : ''}${Number(p.tienChiPhi) > 0 ? ` · chi phí khác ${tien(p.tienChiPhi)} đ` : ''}${p.ngayGiaoDuKien ? ` · NCC hẹn giao ${ngayVN(p.ngayGiaoDuKien)}` : ''}${tt.phu ? ` · ${tt.phu}` : ''}`}</p>
                    {giaoTreHon(p.ngayGiaoDuKien, p.ngayCanGiao) && <p className="text-[11px] font-bold text-rose-600">{`NCC hẹn giao sau ngày cần giao ${ngayVN(p.ngayCanGiao)}`}</p>}
                    {canLapHopDong(p, hopDongs) && p.status !== 'issued' && p.status !== 'sent' && (
                      <button type="button" onClick={() => setTab('hd')} className="text-[11px] font-black text-violet-700 hover:underline cursor-pointer">Lập hợp đồng ở tab «Hợp đồng NCC» (xưởng quản lý) →</button>
                    )}
                    <p className="text-[11px] text-slate-500 flex items-center gap-1"><Wallet size={11} />{`Thanh toán (quy trình chung): đã chi ${tien(daTT)} / ${tien(p.tongTien)} đ${dangTT.length ? ` · ${dangTT.map(x => x.soPhieu).join(', ')} đang duyệt` : ''}`}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {duocGuiNCC && p.status === 'issued' && (loaiPhieuXuong(p) === 'vat_tu'
                      ? <button onClick={() => doiTTDon(p, 'sent', 'Đã gửi NCC')} className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"><Send size={12} /> Gửi NCC</button>
                      : <button onClick={() => doiTTDon(p, 'confirmed', 'Đã gửi NCC · NCC đã xác nhận')} data-gui-ncc-gcn={p.soPO}
                          title="Gia công ngoài: gửi NCC xong mặc định NCC đã xác nhận, chuyển sang hợp đồng / thanh toán"
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"><Send size={12} /> Gửi NCC</button>)}
                    {laNguoiDNMH && p.status === 'sent' && loaiPhieuXuong(p) === 'vat_tu' && <button onClick={() => doiTTDon(p, 'confirmed', 'NCC đã xác nhận')} data-ncc-xac-nhan={p.soPO} className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[11px] font-black hover:bg-violet-700 flex items-center gap-1 cursor-pointer"><CheckCircle2 size={12} /> NCC đã xác nhận</button>}
                    {laNguoiLap && p.status === 'confirmed' && loaiPhieuXuong(p) === 'vat_tu' && (
                      <span className="px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-[11px] font-black flex items-center gap-1" data-kho-nhan-vt={p.soPO}><PackageCheck size={12} /> Kho nhận hàng ở Giao Nhận Hàng Hoá · cộng tồn</span>
                    )}
                    {laNguoiLap && p.status === 'confirmed' && loaiPhieuXuong(p) !== 'vat_tu' && (
                      <button onClick={() => nhanDuoc && setNhan(p)} disabled={!nhanDuoc} data-nhan-gcn={p.soPO}
                        title={nhanDuoc ? '' : 'Như quy trình mua hàng chung: nhận hàng sau khi ĐNTT được chi (tạm ứng / toàn bộ)'}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-black hover:bg-emerald-700 disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"><PackageCheck size={12} /> Xưởng nhận hàng</button>
                    )}
                  </div>
                </div>
                <BangDong items={p.items} dongNhan={p.dongNhan} />
                {(p.lanNhan || []).length > 0 && <p className="text-[11px] text-slate-500">{`Nhận hàng: ${(p.lanNhan || []).map((l: any) => `${l.boi} ${ngayGio(l.luc)}`).join(' · ')}`}</p>}
              </div>
            );
          })}
          {dsPO.length === 0 && <p className="py-12 text-center text-sm text-slate-500">Chưa có đơn đặt hàng. Người lập phát hành đơn từ ĐNMH xưởng đã được CEO duyệt; phiếu cũ đã chuyển Mua hàng thì phòng Mua hàng đặt theo quy trình chung.</p>}
        </div>
      )}

      {tab === 'hd' && <ContractScreen loai="ncc" boPhan="xuong_gcn" />}
      {tab === 'quy' && <DoiChieuQuyTK dsPhieu={dsPhieu.filter(x => laVTTuMua(x) && x.muaQuy)} dsGiaiChi={dsDeNghiCN} />}
      {muaQuy && <FormMuaQuyTK d={muaQuy} ten={ten} uid={user?.uid || ''} email={user?.email || ''} onClose={() => setMuaQuy(null)} onXong={showSuccess} onLoi={showError} />}

      {form && form.loai === 'vat_tu' && <FormVatTuXuong key={form.thuKhoTuMua ? 'le' : 'chung'} khoiTao={form} ncc={ncc} ten={ten} uid={user?.uid || ''} onClose={() => setForm(null)} onXong={showSuccess} onLoi={showError} />}
      {form && form.loai !== 'vat_tu' && <FormPhieuGCN khoiTao={form} duAn={duAn} ncc={ncc} dsPhieu={dsPhieu} ten={ten} uid={user?.uid || ''} onClose={() => setForm(null)} onXong={showSuccess} onLoi={showError} />}

      {lyDo && (
        <HopThoai tieuDe={lyDo.loai === 'tra_lai_vt' ? `CEO trả lại ${lyDo.d.soPhieu}` : lyDo.loai === 'huy' ? `Huỷ phiếu ${lyDo.d.soPhieu}` : lyDo.loai === 'tra_lai' ? `Kế hoạch trả lại ${lyDo.d.soPhieu}` : lyDo.loai === 'tra_lai_dnmh' ? `CEO trả lại ĐNMH ${lyDo.d.dnmh?.soPhieu || lyDo.d.soPhieu}` : `CEO từ chối ${lyDo.d.soPhieu}`} onClose={() => setLyDo(null)}>
          <textarea autoFocus rows={3} value={lyDoText} onChange={e => setLyDoText(e.target.value)} placeholder={lyDo.loai === 'tra_lai_vt' ? 'Cần sửa gì (mã vật tư, số lượng, ngày cần giao…)' : lyDo.loai === 'huy' ? 'Lý do huỷ (không cần nữa, lập nhầm, gộp vào phiếu khác…)' : lyDo.loai === 'tra_lai' ? 'Cần sửa gì (số lượng, mục đề nghị, tiến độ…)' : lyDo.loai === 'tra_lai_dnmh' ? 'Cần sửa gì ở ĐNMH (NCC, đơn giá, VAT, chi phí khác…)' : 'Lý do từ chối'} className={inputCls} data-ly-do-gcn />
          {lyDo.loai === 'huy' && <p className="text-[11px] text-slate-500 mt-2">{`Phiếu chuyển sang Đã huỷ, không xử lý tiếp. ${loaiPhieuXuong(lyDo.d) === 'gia_cong' ? 'Số lượng đã đề nghị trả lại cho mục BOM để lập đề nghị mới. ' : ''}${lyDo.d.gcnTrangThai === 'cho_ke_hoach' ? 'Kế hoạch được báo.' : lyDo.d.gcnTrangThai === 'cho_ceo' ? 'CEO được báo.' : ''}`}</p>}
          <div className="flex justify-end gap-2 mt-3">
            <button onClick={() => setLyDo(null)} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">{lyDo.loai === 'huy' ? 'Thôi' : 'Huỷ'}</button>
            <button onClick={xacNhanLyDo} disabled={!lyDoText.trim()} data-xac-nhan-ly-do className="px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-black hover:bg-rose-700 disabled:opacity-50 cursor-pointer">{lyDo.loai === 'huy' ? 'Huỷ phiếu' : lyDo.loai === 'tu_choi' ? 'Từ chối phiếu' : 'Trả lại thủ kho'}</button>
          </div>
        </HopThoai>
      )}

      {phatHanh && (
        <HopThoai tieuDe={`Phát hành đơn đặt hàng · ${phatHanh.soPhieu}`} onClose={() => setPhatHanh(null)}>
          <p className="text-xs text-slate-600">{`Theo ${phatHanh.dnmh?.soPhieu || phatHanh.soPhieu} — tách ${new Set((phatHanh.items || []).map((i: any) => i.chonNCC)).size} đơn theo nhà cung cấp: ${[...new Set((phatHanh.items || []).map((i: any) => i.tenNCC || i.chonNCC))].join(', ')} · tổng ${tien(giaTriXuong(phatHanh).tong)} đ${giaTriXuong(phatHanh).tienVAT > 0 ? ` (gồm VAT ${tien(giaTriXuong(phatHanh).tienVAT)} đ)` : ''}.`}</p>
          <label className="block mt-3">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ngày giao dự kiến</span>
            <input type="date" value={ngayGiao} onChange={e => setNgayGiao(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          {(phatHanh.ngayCanGiao || phatHanh.ngayCan) && (
            <p className={`text-[11px] mt-1 ${giaoTreHon(ngayGiao, phatHanh.ngayCanGiao || phatHanh.ngayCan) ? 'font-bold text-rose-600' : 'text-slate-500'}`}>
              {giaoTreHon(ngayGiao, phatHanh.ngayCanGiao || phatHanh.ngayCan)
                ? `NCC giao sau ngày cần giao ${ngayVN(phatHanh.ngayCanGiao || phatHanh.ngayCan)} — báo xưởng / Kế hoạch điều chỉnh tiến độ.`
                : `Ngày cần giao: ${ngayVN(phatHanh.ngayCanGiao || phatHanh.ngayCan)}`}
            </p>
          )}
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={() => setPhatHanh(null)} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            <button onClick={thucHienPhatHanh} disabled={dangLuu} data-xac-nhan-phat-hanh className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-black hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">{dangLuu ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Phát hành</button>
          </div>
        </HopThoai>
      )}

      {lapDNMH && <FormDNMHXuong d={lapDNMH} ncc={ncc} ten={ten} onClose={() => setLapDNMH(null)} onXong={showSuccess} onLoi={showError} />}

      {nhan && <NhanHangGCN po={nhan} ten={ten} onClose={() => setNhan(null)} onXong={showSuccess} onLoi={showError} />}
    </div>
  );
};

/* ── Bảng dòng gia công (phiếu / đơn) ── */
/** dongNhan có nghĩa là bảng của đơn đặt gia công: NCC nằm ở đầu đơn nên ẩn cột NCC */
const BangDong: React.FC<{ items: any[]; dongNhan?: any[]; coGia?: boolean }> = ({ items, dongNhan, coGia = true }) => {
  const { showError } = useAlert();
  /** Mở bản vẽ / tài liệu Kỹ thuật đã link cho mục gia công ngoài */
  const moFile = (f: any) => moTepHoSoDuAn({ name: f.name, fileId: f.id })
    .catch((e: any) => showError?.(e?.message || `Không mở được "${f.name}".`));
  return (
  <table className="w-full text-left border-collapse min-w-[900px] text-xs">
    <thead>
      <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
        <th className="px-2 py-1.5 rounded-tl-lg">Mã</th>
        <th className="px-2 py-1.5">Tên / cụm</th>
        <th className="px-2 py-1.5">Quy cách</th>
        <th className="px-2 py-1.5">Vật liệu</th>
        <th className="px-2 py-1.5 text-right">SL</th>
        {!dongNhan && coGia && <th className="px-2 py-1.5">NCC</th>}
        {coGia && <th className="px-2 py-1.5 text-right">{dongNhan ? 'Đơn giá' : 'Đơn giá dự kiến'}</th>}
        {coGia && <th className="px-2 py-1.5 text-right">Thành tiền</th>}
        {dongNhan && <th className="px-2 py-1.5 text-right">Đã nhận</th>}
        <th className="px-2 py-1.5 rounded-tr-lg">Ghi chú</th>
      </tr>
    </thead>
    <tbody className="divide-y divide-slate-100">
      {items.map((i, k) => (
        <tr key={k}>
          <td className="px-2 py-1.5 font-mono font-bold text-slate-800">{i.materialCode}</td>
          <td className="px-2 py-1.5 text-slate-700">
            {(i.tepDinhKem || []).length > 0 ? (
              <>
                <button type="button" onClick={() => moFile(i.tepDinhKem[0])} data-mo-ban-ve-gcn={i.materialCode}
                  title={`Mở bản vẽ: ${i.tepDinhKem.map((f: any) => f.name).join(', ')}`}
                  className="text-left font-bold text-indigo-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                  <Paperclip size={11} /> {i.materialName || '—'}
                </button>
                {i.tepDinhKem.length > 1 && (
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {i.tepDinhKem.slice(1).map((f: any) => (
                      <button key={f.id} type="button" onClick={() => moFile(f)}
                        className="px-1.5 py-0.5 rounded-lg border border-slate-200 bg-white text-[10px] text-indigo-700 hover:bg-slate-100 cursor-pointer max-w-[170px] truncate">{f.name}</button>
                    ))}
                  </div>
                )}
              </>
            ) : (i.materialName || '—')}
          </td>
          <td className="px-2 py-1.5 text-slate-600">{i.quyCach || '—'}</td>
          <td className="px-2 py-1.5 text-slate-600">{i.vatLieu || '—'}</td>
          <td className="px-2 py-1.5 text-right font-black">{`${i.quantity} ${i.unit || ''}`}</td>
          {!dongNhan && coGia && <td className="px-2 py-1.5 text-slate-700">{i.tenNCC || i.chonNCC || '—'}</td>}
          {coGia && <td className="px-2 py-1.5 text-right font-mono">{tien(i.donGia)}</td>}
          {coGia && <td className="px-2 py-1.5 text-right font-mono font-bold">{tien((Number(i.donGia) || 0) * (Number(i.quantity) || 0))}</td>}
          {dongNhan && <td className="px-2 py-1.5 text-right font-black text-emerald-700">{Number(dongNhan[k]?.slNhan) || 0}</td>}
          <td className="px-2 py-1.5 text-slate-500">{i.ghiChu || '—'}</td>
        </tr>
              ))}
    </tbody>
  </table>
  );
};

const HopThoai: React.FC<{ tieuDe: string; onClose: () => void; children: React.ReactNode; rong?: string }> = ({ tieuDe, onClose, children, rong = 'max-w-lg' }) => (
  <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
    <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
    <div className={`relative bg-white w-full ${rong} max-h-[92vh] overflow-auto rounded-lg border border-slate-200 shadow-2xl p-5`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <h3 className="text-sm font-black uppercase tracking-wider text-slate-800">{tieuDe}</h3>
        <button onClick={onClose} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
      </div>
      {children}
    </div>
  </div>
);

/* ── Form lập phiếu từ BOM ── */
const FormPhieuGCN: React.FC<{
  khoiTao: { id?: string; loai?: LoaiPhieuXuong; projectCode?: string; items?: DongGCN[]; ngayCan?: string; ghiChu?: string; chonSan?: boolean };
  duAn: DuAnCH[]; ncc: NCC[]; dsPhieu: any[]; ten: string; uid: string;
  onClose: () => void; onXong: (m: string) => void; onLoi: (m: string, t?: string) => void;
}> = ({ khoiTao, duAn, ncc, dsPhieu, ten, uid, onClose, onXong, onLoi }) => {
  const [pc, setPc] = useState(khoiTao.projectCode || '');
  const [bom, setBom] = useState<any[]>([]);
  const [dangTai, setDangTai] = useState(false);
  const [chon, setChon] = useState<Record<string, DongGCN>>(() => Object.fromEntries((khoiTao.items || []).map(i => [i.entryId || i.materialCode, i])));
  const daChonSan = useRef(false);
  const [ngayCan, setNgayCan] = useState(khoiTao.ngayCan || '');
  const [ghiChu, setGhiChu] = useState(khoiTao.ghiChu || '');
  const [dangLuu, setDangLuu] = useState(false);
  const da = duAn.find(d => d.projectCode === pc);

  useEffect(() => {
    if (!da) { setBom([]); return; }
    setDangTai(true);
    Promise.all([
      getDocs(collection(db, 'projectConfigs', da.id, 'modules')),
      getDocs(query(collection(db, 'materialBOM'), where('projectCode', '==', da.projectCode))),
      // BOM Kỹ thuật của dự án (engineeringStore) — nơi nhập tên / bản vẽ các mục GCN
      getProjectExtras(da.projectCode).catch(() => ({ extras: null as any, updatedAt: 0 })),
    ])
      .then(([s, kt, ex]) => {
        // Chỉ lấy món gia công ngoài từ BOM. Cấu kiện sản xuất (danh sách tủ) không liệt kê, trừ dòng đã có sẵn trong phiếu cũ đang sửa
        const trongPhieu = new Set((khoiTao.items || []).map(i => i.entryId));
        const sx = s.docs.map(d => ({ id: d.id, nguon: 'bom_sx', ...(d.data() as any) })).filter(e => laMucGCN(e) && trongPhieu.has(e.id));
        const bomKTExtras = mucGCNTrongExtras(ex.extras, da.projectCode).map((it, i) => ({ id: `kt_ext_${it.materialCode}_${i}`, nguon: 'bom_kt',
          moduleCode: it.materialCode, cluster: it.materialName, area: 'BOM kỹ thuật',
          material: '', unit: it.unit || '', quantity: it.quantity, tepDinhKem: it.tepDinhKem || [], gcnBom: true }));
        // Có mục GCN trong BOM Kỹ thuật thì lấy đúng các mục đó; chưa có mới đọc dòng GCN trên materialBOM
        const bomKT = bomKTExtras.length ? [] : kt.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(laDongBomKTGCN)
          // Mục GCN đã phân loại: dùng đúng tên (materialName), không nối thêm ghi chú / thương hiệu.
          // Dòng khác: ghép mã thương hiệu (chưa khai thì ghi chú) để phân biệt, không ghép "BOM chính/tạm".
          .map(r => ({ id: `kt_${r.id}`, nguon: 'bom_kt', moduleCode: r.materialCode,
            cluster: tenMucBomKT(r),
            area: r.bomLoai === 'chinh' ? 'BOM chính' : 'BOM tạm',
            // Có mã thương hiệu thì tên đã mang thương hiệu, cột "Quy cách · vật liệu" giữ ghi chú
            material: (r.brandCode || r.brandName) ? (r.note || '') : '',
            unit: r.unit, quantity: Number(r.norm) || 0, tepDinhKem: r.tepDinhKem || [], gcnBom: r.giaCongNgoai === true }));
        setBom([...sx, ...bomKTExtras, ...bomKT].sort((a, b) => String(a.moduleCode || '').localeCompare(String(b.moduleCode || ''))));
      })
      .catch(e => { console.error('Lỗi tải BOM:', e); setBom([]); })
      .finally(() => setDangTai(false));
  }, [da?.id]);

  const daDN = useMemo(() => daDeNghiTheoMuc(dsPhieu, pc, khoiTao.id), [dsPhieu, pc, khoiTao.id]);
  /** Khoá nhận diện dòng để đối chiếu đã đề nghị: BOM kỹ thuật theo mã + tên phân biệt (id đổi khi BOM chính cập nhật) */
  const khoaDaDeNghi = (e: any) => e.nguon === 'bom_kt'
    ? (daDN.get(khoaMucBomKT(e.moduleCode, e.cluster)) || 0)
    : (daDN.get(e.id) || daDN.get(e.moduleCode) || 0);
  const dong = (e: any): DongGCN => {
    const k = e.id;
    const slBom = Number(e.quantity) || 0;
    const da = khoaDaDeNghi(e);
    return chon[k] || {
      // Dòng BOM Kỹ thuật: tên đã ghép mã thương hiệu, không ghép thêm "BOM chính/tạm"
      entryId: k, materialCode: e.moduleCode || '',
      materialName: e.nguon === 'bom_kt' ? (e.cluster || '') : [e.cluster, e.area].filter(Boolean).join(' · '),
      quyCach: quyCachMuc(e), vatLieu: e.material || '', unit: e.unit || 'cái', slBom, slDaDeNghi: da,
      quantity: Math.max(0, slBom - da), chonNCC: '', donGia: 0, ghiChu: '', nguon: e.nguon, tepDinhKem: e.tepDinhKem || [],
    };
  };
  /** Mở bản vẽ / tài liệu đính kèm của mục BOM (file kỹ thuật chọn ở Bước 4 hoặc tải riêng) */
  const moBanVe = async (f: { id: string; name: string }) => {
    try { await moTepHoSoDuAn({ name: f.name, fileId: f.id }); }
    catch (e: any) { onLoi(e?.message || `Không mở được "${f.name}".`, 'Không mở được bản vẽ'); }
  };
  const sua = (e: any, patch: Partial<DongGCN>) => setChon(c => ({ ...c, [e.id]: { ...dong(e), ...patch } }));
  // Mở từ khối "chờ lập đề nghị" / thông báo: chọn sẵn các mục BOM phân loại Gia công ngoài còn số lượng chưa đề nghị
  useEffect(() => {
    if (!khoiTao.chonSan || daChonSan.current || khoiTao.id || !bom.length) return;
    daChonSan.current = true;
    const moi = bom.filter(e => e.gcnBom).map(dong).filter(d => d.quantity > 0);
    if (moi.length) setChon(c => ({ ...c, ...Object.fromEntries(moi.map(d => [d.entryId, d])) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bom, daDN]);
  const boChon = (k: string) => setChon(c => { const m = { ...c }; delete m[k]; return m; });
  // Tải xong danh sách phiếu đã lập: bỏ khỏi lựa chọn các mục đã đề nghị đủ (tránh trùng nếu lỡ tick trước khi tải xong)
  useEffect(() => {
    if (khoiTao.id || !bom.length || !dsPhieu.length) return;
    setChon(c => {
      let doi = false;
      const m = { ...c };
      for (const e of bom) {
        if (!m[e.id]) continue;
        const da = khoaDaDeNghi(e);
        if ((Number(e.quantity) || 0) - da <= 0) { delete m[e.id]; doi = true; }
      }
      return doi ? m : c;
    });
  }, [daDN, bom, dsPhieu, khoiTao.id]);
  const dsChon = Object.values(chon);

  const luu = async () => {
    if (!da) return onLoi('Chọn dự án.', 'Thiếu thông tin');
    if (!dsChon.length) return onLoi('Chọn ít nhất một mục gia công ngoài từ BOM.', 'Chưa chọn mục');
    if (!ngayCan) return onLoi('Nhập ngày cần giao — ngày này đi theo phiếu sang đơn đặt hàng và xưởng nhận hàng.', 'Thiếu ngày cần giao');
    const loi = dsChon.find(i => !(i.quantity > 0) || !i.chonNCC || !(i.donGia > 0));
    if (loi) return onLoi(`Mục ${loi.materialCode}: cần số lượng, nhà cung cấp gia công và đơn giá dự kiến.`, 'Thiếu dữ liệu');
    setDangLuu(true);
    try {
      const so = await luuPhieuGCN({
        id: khoiTao.id, loai: 'gia_cong', projectCode: da.projectCode, projectName: da.projectName, ngayCan, ghiChu,
        items: dsChon.map(({ nhapNCC, ...i }) => ({ ...i, tenNCC: ncc.find(n => n.code === i.chonNCC)?.name || i.tenNCC || i.chonNCC })),
        nguoi: { uid, ten },
      });
      onXong(khoiTao.id ? 'Đã sửa và gửi lại phiếu — chờ Kế hoạch kiểm.' : `Đã lập ${so} — chờ Kế hoạch kiểm.`);
      onClose();
    } catch (e) { console.error(e); onLoi('Không lưu được phiếu. Vui lòng thử lại.'); }
    finally { setDangLuu(false); }
  };

  const o = 'px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-500';
  return (
    <HopThoai tieuDe={khoiTao.id ? 'Sửa phiếu gia công ngoài' : 'Đề nghị gia công ngoài theo BOM phát hành'} onClose={onClose} rong="max-w-7xl">
      <DsNCC ncc={ncc} />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-form-gcn>
        <label className="block">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Dự án</span>
          <select value={pc} disabled={!!khoiTao.id} onChange={e => { setPc(e.target.value); setChon({}); }} className={`${inputCls} mt-1`} data-chon-du-an-gcn>
            <option value="">— Chọn dự án —</option>
            {duAn.filter(d => !d.isCompleted).map(d => <option key={d.id} value={d.projectCode}>{`${d.projectCode}${d.projectName ? ` · ${d.projectName}` : ''}`}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ngày cần giao *</span>
          <input type="date" value={ngayCan} min={homNayISO()} onChange={e => setNgayCan(e.target.value)} className={`${inputCls} mt-1`} data-ngay-can-giao />
        </label>
        <label className="block">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ghi chú</span>
          <input value={ghiChu} onChange={e => setGhiChu(e.target.value)} placeholder="Yêu cầu chung cho NCC gia công" className={`${inputCls} mt-1`} />
        </label>
      </div>
      <div className="mt-4 border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1100px] text-xs">
          <thead className="bg-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-2 py-2 w-8"></th>
              <th className="px-2 py-2">Mã GCN</th>
              <th className="px-2 py-2">Tên / cụm</th>
              <th className="px-2 py-2">Quy cách · vật liệu</th>
              <th className="px-2 py-2 text-right">SL BOM</th>
              <th className="px-2 py-2 text-right">Đã đề nghị</th>
              <th className="px-2 py-2 text-right w-24">SL đề nghị</th>
              <th className="px-2 py-2 w-48">NCC gia công</th>
              <th className="px-2 py-2 text-right w-32">Đơn giá dự kiến</th>
              <th className="px-2 py-2 text-right">Thành tiền</th>
              <th className="px-2 py-2 w-40">Ghi chú</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!pc ? <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-500">Chọn dự án để lấy các mục gia công ngoài trong BOM phát hành.</td></tr>
              : dangTai ? <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-500"><Loader2 size={14} className="inline animate-spin mr-1" /> Đang tải BOM…</td></tr>
              : bom.length === 0 ? <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-500">BOM phát hành của dự án chưa có mục gia công ngoài (dòng BOM nhóm GCN).</td></tr>
              : bom.map(e => {
                const d = dong(e);
                const daChon = !!chon[e.id];
                const con = Math.max(0, d.slBom - d.slDaDeNghi);
                /** Đã lập đủ đề nghị — khóa luôn, không cho chọn lại để tránh trùng */
                const het = con <= 0;
                const khoa = het && !daChon;
                return (
                  <tr key={e.id} className={daChon ? 'bg-violet-100/40' : khoa ? 'bg-slate-100 text-slate-500' : ''} data-dong-bom-gcn={e.moduleCode} data-da-lap-du-gcn={khoa ? '1' : undefined}>
                    <td className="px-2 py-1.5"><input type="checkbox" checked={daChon} disabled={khoa}
                      title={khoa ? 'Mục này đã lập đủ đề nghị gia công ngoài — không chọn lại được' : undefined}
                      className={khoa ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
                      onChange={x => { if (!x.target.checked) boChon(e.id); else if (!khoa) sua(e, {}); }} /></td>
                    <td className="px-2 py-1.5 font-mono font-bold text-slate-800">{e.moduleCode}{e.nguon === 'bom_kt' && <span className="ml-1 px-1.5 py-0.5 rounded-lg bg-sky-100 text-sky-700 text-[9px] font-black">BOM KT</span>}</td>
                    <td className="px-2 py-1.5 text-slate-700">
                      {(e.tepDinhKem || []).length > 0 ? (
                        <>
                          <button type="button" onClick={() => moBanVe(e.tepDinhKem[0])} data-mo-ban-ve-gcn={e.moduleCode}
                            title={`Mở bản vẽ: ${(e.tepDinhKem || []).map((f: any) => f.name).join(', ')}`}
                            className="text-left font-bold text-indigo-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                            <Paperclip size={11} /> {d.materialName || '—'}
                          </button>
                          {(e.tepDinhKem || []).length > 1 && (
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {e.tepDinhKem.slice(1).map((f: any) => (
                                <button key={f.id} type="button" onClick={() => moBanVe(f)}
                                  className="px-1.5 py-0.5 rounded-lg border border-slate-200 bg-white text-[10px] text-indigo-700 hover:bg-slate-100 cursor-pointer max-w-[170px] truncate">{f.name}</button>
                              ))}
                            </div>
                          )}
                        </>
                      ) : (d.materialName || '—')}
                    </td>
                    <td className="px-2 py-1.5 text-slate-600">{[d.quyCach, d.vatLieu].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="px-2 py-1.5 text-right font-bold">{`${d.slBom} ${d.unit}`}</td>
                    <td className={`px-2 py-1.5 text-right ${d.slDaDeNghi >= d.slBom && d.slBom > 0 ? 'text-emerald-700 font-black' : 'text-slate-500'}`}>
                      {d.slDaDeNghi || '—'}
                      {khoa && <span className="block text-[9px] font-black text-slate-400 uppercase tracking-tight">Đã lập đủ</span>}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <input type="number" min={0} step="1" disabled={!daChon} value={d.quantity} onChange={x => sua(e, { quantity: Math.max(0, Number(x.target.value) || 0) })} className={`${o} w-20 text-right`} />
                      {daChon && d.quantity > con && <span className="block text-[10px] font-bold text-rose-600">{`vượt BOM ${d.quantity - con}`}</span>}
                    </td>
                    <td className="px-2 py-1.5">
                      <ONhapNCC d={d} ncc={ncc} disabled={!daChon} cls={o} dataAttr="data-ncc-gcn" onChange={p => sua(e, p)} />
                    </td>
                    <td className="px-2 py-1.5 text-right"><input type="number" min={0} disabled={!daChon} value={d.donGia || ''} onChange={x => sua(e, { donGia: Math.max(0, Number(x.target.value) || 0) })} className={`${o} w-28 text-right`} data-don-gia-gcn /></td>
                    <td className="px-2 py-1.5 text-right font-mono font-bold">{daChon ? tien(d.donGia * d.quantity) : '—'}</td>
                    <td className="px-2 py-1.5"><input disabled={!daChon} value={d.ghiChu} onChange={x => sua(e, { ghiChu: x.target.value })} className={`${o} w-full`} /></td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-600">{`${dsChon.length} mục · tổng ${tien(tongTienGCN(dsChon))} đ · gửi Kế hoạch kiểm → CEO duyệt`}</span>
        <div className="flex gap-2">
          <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu} data-luu-phieu-gcn className="px-4 py-2 bg-violet-600 text-white rounded-lg text-xs font-black hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
            {dangLuu ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />} {khoiTao.id ? 'Gửi lại Kế hoạch kiểm' : 'Lập phiếu · gửi Kế hoạch kiểm'}
          </button>
        </div>
      </div>
    </HopThoai>
  );
};


/* ── Ô nhà cung cấp: chọn trong danh mục hoặc gõ thêm NCC mới ── */
const hienNCC = (d: DongGCN, ncc: NCC[]) => d.nhapNCC ?? (d.chonNCC ? (ncc.find(n => n.code === d.chonNCC) ? `${d.chonNCC} · ${ncc.find(n => n.code === d.chonNCC)!.name}` : (d.tenNCC || d.chonNCC)) : '');
const doiNCC = (text: string, ncc: NCC[]): Partial<DongGCN> => {
  const t = text.trim();
  const n = ncc.find(x => `${x.code} · ${x.name}` === t || x.code.toLowerCase() === t.toLowerCase() || x.name.toLowerCase() === t.toLowerCase());
  return n ? { nhapNCC: text, chonNCC: n.code, tenNCC: n.name, nccMoi: false } : { nhapNCC: text, chonNCC: t, tenNCC: t, nccMoi: !!t };
};
const ONhapNCC: React.FC<{ d: DongGCN; ncc: NCC[]; disabled?: boolean; onChange: (p: Partial<DongGCN>) => void; cls: string; dataAttr?: string; goiY?: string }> = ({ d, ncc, disabled, onChange, cls, dataAttr, goiY }) => (
  <>
    <input list="ds-ncc-xuong" disabled={disabled} value={hienNCC(d, ncc)} onChange={e => onChange(doiNCC(e.target.value, ncc))}
      placeholder={goiY || 'Chọn hoặc gõ NCC mới'} className={`${cls} w-full min-w-[210px]`} {...(dataAttr ? { [dataAttr]: true } : {})} />
    {d.nccMoi && <span className="block text-[10px] font-bold text-amber-700">NCC mới — thêm vào danh mục NCC trước khi lập hợp đồng</span>}
  </>
);
const DsNCC: React.FC<{ ncc: NCC[] }> = ({ ncc }) => (
  <datalist id="ds-ncc-xuong">{ncc.map(n => <option key={n.code} value={`${n.code} · ${n.name}`} />)}</datalist>
);

/* ── Form đề nghị vật tư dùng chung xưởng: gõ tìm trong danh mục hoặc thêm vật tư tùy chỉnh ── */
const FormVatTuXuong: React.FC<{
  khoiTao: { id?: string; items?: DongGCN[]; ngayCan?: string; ghiChu?: string; thuKhoTuMua?: boolean };
  ncc: NCC[]; ten: string; uid: string;
  onClose: () => void; onXong: (m: string) => void; onLoi: (m: string, t?: string) => void;
}> = ({ khoiTao, ncc, ten, uid, onClose, onXong, onLoi }) => {
  /** Danh mục dùng chung: gộp kh_inventory > kh_materials > materials, đúng như màn Danh Mục Vật Tư */
  const { ds: dm } = useDanhMucVatTu();
  /** Bộ lọc dùng chung lấy từ Danh Mục Vật Tư trung tâm: tìm + Nhóm + Phân nhóm + Loại kho + Thương hiệu */
  const { boLoc, setBoLoc, dsLoc } = useBoLocVatTu(dm);
  /** Các dòng đã chọn, theo thứ tự thêm */
  const [dsChon, setDsChon] = useState<DongGCN[]>(() => khoiTao.items || []);
  /** Tồn kho thật theo mã (sổ kho kh_inventory) — thay cho currentStock cũ trong materials */
  const { tonCua } = useTonKhoVatTu();
  const [ngayCan, setNgayCan] = useState(khoiTao.ngayCan || '');
  const [ghiChu, setGhiChu] = useState(khoiTao.ghiChu || '');
  const [dangLuu, setDangLuu] = useState(false);
  /** Vật tư nhỏ lẻ: thủ kho trình duyệt rồi tự lập ĐNMH, đặt hàng — không chuyển Mua hàng */
  const [tuMua, setTuMua] = useState(!!khoiTao.thuKhoTuMua);
  /** Ước tính theo đơn giá danh mục (chưa VAT) — để biết có vượt hạn mức tự mua không */
  const uocTinh = dsChon.reduce((a, i) => a + (Number((dm.find(v => v.id === i.entryId) as any)?.donGia) || 0) * (Number(i.quantity) || 0), 0);

  const thieu = (v: any) => (Number(v.minStock) || 0) > 0 && tonCua(v.code) < (Number(v.minStock) || 0);
  const daChon = new Set(dsChon.map(i => i.entryId));
  /** Vật tư theo bộ lọc dùng chung, bỏ các mã đã chọn (tối đa 50 dòng) */
  const dsKhaDung = dsLoc.filter(v => !daChon.has(v.id));
  const ketQua = dsKhaDung.slice(0, 50);
  const soKhop = dsKhaDung.length;

  const them = (v: any) => setDsChon(ds => [...ds, {
    entryId: v.id, materialCode: String(v.code), materialName: tenVatTuCoPipe(v), quyCach: v.quyCach || v.specification || '', vatLieu: v.brand || '',
    unit: v.unit || 'cái', slBom: 0, slDaDeNghi: 0, tonKho: tonCua(v.code), tonToiThieu: Number(v.minStock) || 0,
    quantity: Math.max(1, (Number(v.minStock) || 0) - tonCua(v.code)), chonNCC: '', donGia: 0, ghiChu: '', mucDich: '',
  }]);
  const themTuyChinh = () => setDsChon(ds => [...ds, {
    entryId: `tc_${Date.now().toString(36)}`, tuyChinh: true, materialCode: '', materialName: boLoc.tim.trim(), quyCach: '', vatLieu: '', unit: 'cái',
    slBom: 0, slDaDeNghi: 0, quantity: 1, chonNCC: '', donGia: 0, ghiChu: '', mucDich: '',
  }]);
  const sua = (k: string, patch: Partial<DongGCN>) => setDsChon(ds => ds.map(i => i.entryId === k ? { ...i, ...patch } : i));
  const bo = (k: string) => setDsChon(ds => ds.filter(i => i.entryId !== k));

  const luu = async () => {
    if (!dsChon.length) return onLoi('Chọn ít nhất một vật tư.', 'Chưa chọn vật tư');
    if (!ngayCan) return onLoi('Nhập ngày cần giao — ngày này đi theo phiếu sang Mua hàng, đơn đặt hàng và kho nhận.', 'Thiếu ngày cần giao');
    const thieuTen = dsChon.find(i => i.tuyChinh && !i.materialName.trim());
    if (thieuTen) return onLoi('Vật tư tùy chỉnh cần có tên.', 'Thiếu dữ liệu');
    const loi = dsChon.find(i => !(i.quantity > 0));
    if (loi) return onLoi(`Vật tư ${loi.materialCode || loi.materialName}: cần số lượng đề nghị lớn hơn 0.`, 'Thiếu dữ liệu');
    setDangLuu(true);
    try {
      let stt = 0;
      const items = dsChon.map(({ nhapNCC, ...i }) => ({
        ...i,
        materialCode: i.materialCode.trim() || `VT-TUY-CHINH-${++stt}`,
        tenNCC: ncc.find(n => n.code === i.chonNCC)?.name || i.tenNCC || i.chonNCC,
      }));
      const so = await luuPhieuGCN({ id: khoiTao.id, loai: 'vat_tu', thuKhoTuMua: tuMua, projectCode: MA_XUONG, projectName: TEN_XUONG, ngayCan, ghiChu, items, nguoi: { uid, ten } });
      onXong(khoiTao.id ? 'Đã sửa và gửi lại phiếu — chờ Kế hoạch kiểm.' : `Đã lập ${so} — chờ Kế hoạch kiểm.`);
      onClose();
    } catch (e) { console.error(e); onLoi('Không lưu được phiếu. Vui lòng thử lại.'); }
    finally { setDangLuu(false); }
  };

  const o = 'px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-500';
  return (
    <HopThoai tieuDe={khoiTao.id ? 'Sửa phiếu đề nghị vật tư xưởng' : tuMua ? 'Đề nghị vật tư nhỏ lẻ cho xưởng · thủ kho tự mua' : 'Đề nghị vật tư sử dụng chung cho xưởng'} onClose={onClose} rong="max-w-7xl">
      <div className="mb-3 grid grid-cols-1 md:grid-cols-2 gap-2" data-cach-mua-vt>
        {([[false, 'Chuyển Mua hàng', 'Thủ kho lập ĐNVT → Kế hoạch kiểm → CEO duyệt → Mua hàng (Quản lý chuỗi cung ứng) lập ĐNMH, đặt hàng theo quy trình chung'],
          [true, 'Vật tư nhỏ lẻ · thủ kho tự mua (dưới 3 triệu)', 'Thủ kho lập ĐNVT → Kế hoạch kiểm → thủ kho lập ĐNMH dưới 3 triệu → CEO duyệt → thủ kho mua, tự thanh toán bằng quỹ, nhập kho → giải chi']] as const).map(([v, t, m]) => (
          <button key={t} type="button" onClick={() => setTuMua(v)} data-cach-mua={v ? 'tu_mua' : 'mua_hang'}
            className={`text-left px-3 py-2 rounded-lg border-2 cursor-pointer ${tuMua === v ? (v ? 'border-amber-500 bg-amber-100' : 'border-violet-600 bg-violet-100') : 'border-slate-200 bg-white hover:bg-slate-100'}`}>
            <div className={`text-xs font-black ${tuMua === v ? (v ? 'text-amber-800' : 'text-violet-700') : 'text-slate-600'}`}>{t}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{m}</div>
          </button>
        ))}
      </div>
      {tuMua && dsChon.length > 0 && (
        <p className={`mb-3 text-xs font-bold rounded-lg px-3 py-2 border ${uocTinh >= HAN_MUC_TU_MUA ? 'bg-rose-100 border-rose-200 text-rose-700' : 'bg-amber-100 border-amber-200 text-amber-800'}`} data-uoc-tinh-tu-mua>
          {`Ước tính theo đơn giá danh mục: ${tien(uocTinh)} đ (chưa VAT) · hạn mức tự mua dưới ${tien(HAN_MUC_TU_MUA)} đ${uocTinh >= HAN_MUC_TU_MUA ? ' — vượt, nên chọn Chuyển Mua hàng' : ''}`}
        </p>
      )}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3" data-form-vt-xuong>
        <label className="block">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ngày cần giao *</span>
          <input type="date" value={ngayCan} min={homNayISO()} onChange={e => setNgayCan(e.target.value)} className={`${inputCls} mt-1`} data-ngay-can-giao />
        </label>
        <label className="block md:col-span-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ghi chú</span>
          <input value={ghiChu} onChange={e => setGhiChu(e.target.value)} placeholder="Lý do đề nghị, khu vực sử dụng…" className={`${inputCls} mt-1`} />
        </label>
      </div>

      {/* Các vật tư đã chọn */}
      <div className="mt-4 border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[1280px] text-xs">
          <thead className="bg-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-2 py-2 w-40">Mã vật tư</th>
              <th className="px-2 py-2">Tên · quy cách</th>
              <th className="px-2 py-2 w-20">ĐVT</th>
              <th className="px-2 py-2 text-right">Tồn / tối thiểu</th>
              <th className="px-2 py-2 text-right w-24">SL đề nghị</th>
              <th className="px-2 py-2 w-56">Nhà cung cấp (không bắt buộc)</th>
              <th className="px-2 py-2 text-right w-32">Đơn giá dự kiến (không bắt buộc)</th>
              <th className="px-2 py-2 text-right">Thành tiền dự kiến</th>
              <th className="px-2 py-2 w-44">Dùng cho</th>
              <th className="px-2 py-2 w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100" data-ds-chon-vt>
            {dsChon.length === 0 ? (
              <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-500">Chưa có vật tư. Gõ mã / tên ở ô tìm phía dưới để thêm, hoặc thêm vật tư tùy chỉnh.</td></tr>
            ) : dsChon.map(d => (
              <tr key={d.entryId} data-dong-vt-chon={d.materialCode || d.entryId}>
                <td className="px-2 py-1.5">
                  {d.tuyChinh
                    ? <input value={d.materialCode} onChange={e => sua(d.entryId, { materialCode: e.target.value })} placeholder="Mã (tuỳ chọn)" className={`${o} w-full font-mono`} />
                    : <MaVatTuCopy ma={maVatTuHienThi(d.materialCode)} className="font-mono font-bold text-slate-800" iconSize={11} />}
                  {d.tuyChinh && <span className="block text-[10px] font-bold text-amber-700">Tùy chỉnh · ngoài danh mục</span>}
                </td>
                <td className="px-2 py-1.5 text-slate-700">
                  {d.tuyChinh ? (
                    <div className="flex gap-1">
                      <input value={d.materialName} onChange={e => sua(d.entryId, { materialName: e.target.value })} placeholder="Tên vật tư" className={`${o} flex-1 min-w-0`} data-ten-vt-tc />
                      <input value={d.quyCach} onChange={e => sua(d.entryId, { quyCach: e.target.value })} placeholder="Quy cách" className={`${o} w-36`} />
                    </div>
                  ) : [tenVatTuCoPipe({ name: d.materialName, quyCach: d.quyCach }), d.vatLieu].filter(Boolean).join(' · ')}
                </td>
                <td className="px-2 py-1.5">{d.tuyChinh ? <input value={d.unit} onChange={e => sua(d.entryId, { unit: e.target.value })} className={`${o} w-16`} /> : d.unit}</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">
                  {d.tuyChinh ? '—' : <span className={(d.tonToiThieu || 0) > 0 && (d.tonKho || 0) < (d.tonToiThieu || 0) ? 'font-black text-rose-600' : 'text-slate-700'}>{`${d.tonKho || 0} / ${d.tonToiThieu || 0}`}</span>}
                </td>
                <td className="px-2 py-1.5 text-right"><input type="number" min={0} value={d.quantity} onChange={e => sua(d.entryId, { quantity: Math.max(0, Number(e.target.value) || 0) })} className={`${o} w-20 text-right`} /></td>
                <td className="px-2 py-1.5"><ONhapNCC d={d} ncc={ncc} cls={o} dataAttr="data-ncc-vt-xuong" goiY="Chọn hoặc gõ NCC (không bắt buộc)" onChange={p => sua(d.entryId, p)} /></td>
                <td className="px-2 py-1.5 text-right"><input type="number" min={0} value={d.donGia || ''} onChange={e => sua(d.entryId, { donGia: Math.max(0, Number(e.target.value) || 0) })} className={`${o} w-28 text-right`} data-don-gia-vt-xuong /></td>
                <td className="px-2 py-1.5 text-right font-mono font-bold">{tien(d.donGia * d.quantity)}</td>
                <td className="px-2 py-1.5"><input value={d.mucDich || ''} onChange={e => sua(d.entryId, { mucDich: e.target.value, ghiChu: e.target.value })} placeholder="Khu vực / máy / công đoạn" className={`${o} w-full min-w-[170px]`} /></td>
                <td className="px-2 py-1.5"><button onClick={() => bo(d.entryId)} title="Bỏ dòng" className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100 cursor-pointer"><X size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Tìm thêm vật tư — dùng chung bộ lọc với Danh Mục Vật Tư trung tâm */}
      <div className="mt-4 space-y-2">
        <div className="flex flex-col md:flex-row md:items-center gap-2">
          <div className="relative flex-1">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={boLoc.tim} onChange={e => setBoLoc({ ...boLoc, tim: e.target.value })} placeholder="Gõ mã, tên, quy cách, nhóm để tìm vật tư trong danh mục…" className={`${inputCls} pl-8`} data-tim-vt-xuong />
          </div>
          <button onClick={themTuyChinh} data-them-vt-tc className="px-3 py-2 rounded-lg border border-violet-300 bg-white text-violet-700 text-xs font-black hover:bg-violet-100 flex items-center gap-1.5 cursor-pointer shrink-0">
            <Plus size={13} /> Thêm vật tư tùy chỉnh
          </button>
        </div>
        <ThanhLocVatTu ds={dm} boLoc={boLoc} onChange={setBoLoc} />
        <div className="border border-slate-200 rounded-lg max-h-64 overflow-auto divide-y divide-slate-100" data-ket-qua-vt>
          {ketQua.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-slate-500">Không thấy vật tư khớp bộ lọc. Bấm «Thêm vật tư tùy chỉnh» để ghi vật tư ngoài danh mục.</p>
          ) : ketQua.map(v => (
            <button key={v.nguonKho ? `${v.nguonKho}:${v.id}` : v.id} onClick={() => them(v)} data-dong-vt-xuong={v.code}
              className="w-full px-3 py-2 flex items-center gap-3 text-left text-xs hover:bg-violet-100 cursor-pointer">
              <Plus size={13} className="text-violet-600 shrink-0" />
              <MaVatTuCopy ma={maHienThiCuaVatTu(v)} className="font-mono font-bold text-slate-800 w-44 shrink-0 truncate" iconSize={11} />
              <span className="flex-1 min-w-0 truncate text-slate-700">{[tenVatTuCoPipe(v), v.brand].filter(Boolean).join(' · ')}</span>
              <span className={`shrink-0 ${thieu(v) ? 'font-black text-rose-600' : 'text-slate-500'}`}>{`Tồn ${tonCua(v.code)} / ${Number(v.minStock) || 0} ${v.unit || ''}`}{thieu(v) ? ' · dưới tối thiểu' : ''}</span>
            </button>
          ))}
          {soKhop > ketQua.length && <p className="px-3 py-2 text-[11px] text-slate-500">{`Còn ${soKhop - ketQua.length} vật tư khớp — gõ cụ thể hơn để thu hẹp.`}</p>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-600">{`${dsChon.length} vật tư · tổng dự kiến ${tien(tongTienGCN(dsChon))} đ · trung tâm chi phí ${MA_XUONG} · gửi Kế hoạch kiểm → CEO duyệt`}</span>
        <div className="flex gap-2">
          <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu} data-luu-phieu-vt className="px-4 py-2 bg-violet-600 text-white rounded-lg text-xs font-black hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
            {dangLuu ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />} {khoiTao.id ? 'Gửi lại Kế hoạch kiểm' : 'Lập phiếu · gửi Kế hoạch kiểm'}
          </button>
        </div>
      </div>
    </HopThoai>
  );
};

/* ── Tóm tắt ĐNMH xưởng (theo NCC: tiền hàng, chi phí khác, VAT) ── */
const TomTatDNMH: React.FC<{ d: any; ncc: NCC[] }> = ({ d, ncc }) => {
  const vatNCC = vatNCCXuong(d);
  const dsMa = [...new Set([...(d.items || []).map((i: any) => i.chonNCC || ''), ...(d.chiPhiKhac || []).map((c: ChiPhiKhac) => c.supplierCode || '')])].filter(Boolean) as string[];
  const tenNCC = (ma: string) => ncc.find(n => n.code === ma)?.name || (d.items || []).find((i: any) => i.chonNCC === ma)?.tenNCC || ma;
  const g = giaTriXuong(d);
  return (
    <div className="mt-3 p-3 rounded-lg border border-violet-200 bg-violet-100 space-y-2" data-tom-tat-dnmh-xuong>
      <div className="text-[10px] font-black uppercase tracking-widest text-violet-800">{`Đề nghị mua hàng ${d.dnmh?.soPhieu || ''} · người lập ${d.dnmh?.boi || ''}`}</div>
      <table className="w-full text-xs">
        <thead><tr className="text-[10px] font-black uppercase text-slate-500"><th className="text-left py-1">Nhà cung cấp</th><th className="text-right">VAT</th><th className="text-right">Tiền hàng</th><th className="text-right">Chi phí khác</th><th className="text-right">Tiền VAT</th><th className="text-right">Tổng</th></tr></thead>
        <tbody className="divide-y divide-violet-200">
          {dsMa.map(ma => { const x = giaTriNCC(d.items || [], d.chiPhiKhac, vatNCC, ma); return (
            <tr key={ma}><td className="py-1 font-bold text-slate-700">{tenNCC(ma)}</td><td className="text-right">{`${vatCua(vatNCC, ma)}%`}</td><td className="text-right font-mono">{tien(x.tienHang)}</td><td className="text-right font-mono">{tien(x.tienChiPhi)}</td><td className="text-right font-mono">{tien(x.tienVAT)}</td><td className="text-right font-mono font-black">{tien(x.tong)}</td></tr>
          ); })}
          <tr className="font-black"><td className="py-1">Cộng</td><td /><td className="text-right font-mono">{tien(g.tienHang)}</td><td className="text-right font-mono">{tien(g.tienChiPhi)}</td><td className="text-right font-mono">{tien(g.tienVAT)}</td><td className="text-right font-mono text-violet-800">{tien(g.tong)}</td></tr>
        </tbody>
      </table>
      {(d.chiPhiKhac || []).length > 0 && <p className="text-[11px] text-slate-600">{`Chi phí khác: ${(d.chiPhiKhac || []).map((c: ChiPhiKhac) => `${c.noiDung} (${tenNCC(c.supplierCode)}) ${tien(c.soTien)} đ, VAT ${c.vat}%`).join(' · ')}`}</p>}
      {(d.fileBaoGia || []).length > 0 && <div className="flex items-start gap-2 flex-wrap"><span className="text-[10px] font-black text-slate-500 mt-1">File báo giá:</span><DsTepXem ds={d.fileBaoGia} nho /></div>}
    </div>
  );
};

/* ── Mua hàng lập đề nghị mua hàng (ĐNMH) từ phiếu đã được Kế hoạch kiểm ── */
type TepBaoGia = TepChungTu & { supplierCode?: string; supplierName?: string };
const FormDNMHXuong: React.FC<{ d: any; ncc: NCC[]; ten: string; onClose: () => void; onXong: (m: string) => void; onLoi: (m: string, t?: string) => void }> = ({ d, ncc, ten, onClose, onXong, onLoi }) => {
  const soDNMH = d.dnmh?.soPhieu || soDNMHXuong(d.soPhieu);
  const [items, setItems] = useState<DongGCN[]>(() => (d.items || []).map((i: DongGCN) => ({ ...i, chonNCC: i.chonNCC || '', donGia: Number(i.donGia) || 0 })));
  const [vatNCC, setVatNCC] = useState<Record<string, number>>(() => ({ ...(d.vatNCC || {}) }));
  const [chiPhi, setChiPhi] = useState<ChiPhiKhac[]>(() => (d.chiPhiKhac || []).map(chuanHoaChiPhi));
  const [files, setFiles] = useState<TepBaoGia[]>(() => d.fileBaoGia || []);
  const [nccFile, setNccFile] = useState('');
  const [dangTaiFile, setDangTaiFile] = useState(false);
  const [dangLuu, setDangLuu] = useState(false);
  const dsMa = [...new Set(items.map(i => i.chonNCC).filter(Boolean))];
  const tenNCC = (ma: string) => ncc.find(n => n.code === ma)?.name || items.find(i => i.chonNCC === ma)?.tenNCC || ma;
  const sua = (k: number, patch: Partial<DongGCN>) => setItems(ds => ds.map((i, j) => j === k ? { ...i, ...patch } : i));
  const suaCP = (id: string, patch: Partial<ChiPhiKhac>) => setChiPhi(ds => ds.map(c => {
    if (c.id !== id) return c;
    const next = { ...c, ...patch };
    if ('soLuong' in patch || 'donGia' in patch) next.soTien = Math.round((Number(next.soLuong) || 0) * (Number(next.donGia) || 0));
    return next;
  }));
  const g = giaTriPhieu(items, chiPhi, vatNCC);

  const taiFile = async (fl: FileList) => {
    setDangTaiFile(true);
    try {
      const { moi, loi } = await docTepChungTu(fl, { nhom: 'bao_gia', moiLoai: true });
      if (loi.length) onLoi(loi.join('\n'), 'Có tệp không nhận');
      if (!moi.length) return;
      const tep = await luuChungTu(moi, { maPhieu: soDNMH, projectCode: d.projectCode, nguoi: ten });
      const ds = [...files, ...tep.map(t => ({ ...t, supplierCode: nccFile, supplierName: nccFile ? tenNCC(nccFile) : '' }))];
      await luuFileBaoGiaXuong(d, ds);
      setFiles(ds);
    } catch (e) { console.error(e); onLoi('Không lưu được file báo giá.'); }
    finally { setDangTaiFile(false); }
  };
  const goFile = async (t: TepChungTu) => {
    const ds = files.filter(x => x.id !== t.id);
    try { await luuFileBaoGiaXuong(d, ds); await xoaChungTu([t]); setFiles(ds); } catch (e) { console.error(e); onLoi('Không gỡ được file.'); }
  };

  const tuMua = laVTTuMua(d);
  const luu = async () => {
    if (tuMua && g.tong >= HAN_MUC_TU_MUA) return onLoi(`Vật tư nhỏ lẻ thủ kho tự mua phải dưới ${tien(HAN_MUC_TU_MUA)} đ (gồm VAT, chi phí khác). ĐNMH đang ${tien(g.tong)} đ — giảm số lượng hoặc chuyển luồng Mua hàng.`, 'Vượt hạn mức tự mua');
    const thieu = items.find(i => !String(i.chonNCC || '').trim() || !(Number(i.donGia) > 0));
    if (thieu) return onLoi(`Dòng ${thieu.materialCode || thieu.materialName}: chọn nhà cung cấp và nhập đơn giá.`, 'Thiếu dữ liệu ĐNMH');
    const cpLoi = chiPhi.find(c => (Number(c.soTien) || 0) !== 0 && (!c.noiDung.trim() || !dsMa.includes(c.supplierCode)));
    if (cpLoi) return onLoi('Mỗi dòng chi phí khác cần nội dung và NCC (một trong các NCC của đơn).', 'Thiếu dữ liệu chi phí');
    setDangLuu(true);
    try {
      const so = await lapDNMHXuong(d, {
        items: items.map(i => ({ ...i, tenNCC: ncc.find(n => n.code === i.chonNCC)?.name || i.tenNCC || i.chonNCC })),
        vatNCC: Object.fromEntries(dsMa.map(ma => [ma, vatCua(vatNCC, ma)])),
        chiPhiKhac: chiPhi, ten,
      });
      onXong(`Đã lập ${so} — trình CEO duyệt.`);
      onClose();
    } catch (e: any) { console.error(e); onLoi(String(e?.message || '').includes('dưới') ? e.message : 'Không lưu được ĐNMH. Vui lòng thử lại.'); }
    finally { setDangLuu(false); }
  };

  const o = 'px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-500';
  return (
    <HopThoai tieuDe={`${d.dnmh ? 'Sửa' : 'Lập'} đề nghị mua hàng ${soDNMH}`} onClose={onClose} rong="max-w-7xl">
      <DsNCC ncc={ncc} />
      <div className="space-y-4" data-form-dnmh-xuong>
        <p className="text-xs text-slate-600">{`Từ ${d.soPhieu} · ${loaiPhieuXuong(d) === 'vat_tu' ? 'vật tư dùng chung xưởng' : `gia công ngoài dự án ${d.projectCode}`} · Kế hoạch đã kiểm${d.keHoachKiem?.boi ? ` (${d.keHoachKiem.boi})` : ''}${(d.ngayCanGiao || d.ngayCan) ? ` · cần giao ${ngayVN(d.ngayCanGiao || d.ngayCan)}` : ''}. Chọn NCC, nhập đơn giá theo báo giá rồi trình CEO.`}</p>
        {d.lyDoTraLaiDNMH && <p className="text-xs font-bold text-rose-600">{`CEO trả lại: ${d.lyDoTraLaiDNMH}`}</p>}
        {tuMua && <p className="text-xs font-bold text-amber-800 bg-amber-100 border border-amber-200 rounded-lg px-3 py-2" data-han-muc-tu-mua>{`Vật tư nhỏ lẻ thủ kho tự mua: tổng ĐNMH (gồm VAT, chi phí khác) phải dưới ${tien(HAN_MUC_TU_MUA)} đ. CEO duyệt xong thủ kho mua, tự thanh toán bằng quỹ thủ kho, nhập kho rồi giải chi.`}</p>}

        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1000px] text-xs">
            <thead className="bg-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-2 py-2">Mã</th><th className="px-2 py-2">Tên · quy cách</th><th className="px-2 py-2 text-right">SL đã kiểm</th>
                <th className="px-2 py-2 w-60">Nhà cung cấp *</th><th className="px-2 py-2 text-right w-32">Đơn giá (chưa VAT) *</th><th className="px-2 py-2 text-right">Thành tiền</th><th className="px-2 py-2 w-44">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i, k) => (
                <tr key={i.entryId || k} data-dong-dnmh-xuong={i.materialCode}>
                  <td className="px-2 py-1.5 font-mono font-bold text-slate-800">{i.materialCode}</td>
                  <td className="px-2 py-1.5 text-slate-700">{[i.materialName, i.quyCach, i.vatLieu].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-2 py-1.5 text-right font-black whitespace-nowrap">{`${i.quantity} ${i.unit || ''}`}</td>
                  <td className="px-2 py-1.5"><ONhapNCC d={i} ncc={ncc} cls={o} dataAttr="data-ncc-dnmh-xuong" onChange={p => sua(k, p)} /></td>
                  <td className="px-2 py-1.5 text-right"><input type="number" min={0} value={i.donGia || ''} onChange={e => sua(k, { donGia: Math.max(0, Number(e.target.value) || 0) })} className={`${o} w-28 text-right`} data-don-gia-dnmh-xuong /></td>
                  <td className="px-2 py-1.5 text-right font-mono font-bold">{tien((Number(i.donGia) || 0) * (Number(i.quantity) || 0))}</td>
                  <td className="px-2 py-1.5"><input value={i.ghiChu || ''} onChange={e => sua(k, { ghiChu: e.target.value })} className={`${o} w-full`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-3 rounded-lg border border-slate-200 space-y-2" data-vat-dnmh-xuong>
            <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">VAT theo nhà cung cấp</div>
            {dsMa.length === 0 ? <p className="text-xs text-slate-500">Chọn NCC cho các dòng để nhập VAT.</p> : dsMa.map(ma => {
              const x = giaTriNCC(items, chiPhi, vatNCC, ma);
              return (
                <div key={ma} className="flex items-center gap-2 text-xs">
                  <span className="flex-1 min-w-0 truncate font-bold text-slate-700">{tenNCC(ma)}</span>
                  <select value={vatCua(vatNCC, ma)} onChange={e => setVatNCC(v => ({ ...v, [ma]: Number(e.target.value) }))} className={o} data-vat-ncc-xuong={ma}>
                    {MUC_VAT.map(v => <option key={v} value={v}>{v === 0 ? 'Không VAT / 0%' : `${v}%`}</option>)}
                  </select>
                  <span className="w-32 text-right font-mono font-black">{tien(x.tong)}</span>
                </div>
              );
            })}
          </div>

          <div className="p-3 rounded-lg border border-slate-200 space-y-2" data-chi-phi-dnmh-xuong>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">{`Chi phí khác liên quan đơn hàng · ${chiPhi.length} dòng`}</span>
              <button type="button" onClick={() => setChiPhi(ds => [...ds, { id: idMoi(), noiDung: '', supplierCode: dsMa[0] || '', soLuong: 1, donViTinh: '', donGia: 0, soTien: 0, vat: VAT_MAC_DINH }])} data-them-chi-phi-xuong
                className="px-2 py-1 rounded-lg border border-violet-300 text-violet-700 text-[10px] font-black hover:bg-violet-100 flex items-center gap-1 cursor-pointer"><Plus size={11} /> Thêm chi phí</button>
            </div>
            {chiPhi.length === 0 ? <p className="text-xs text-slate-500">Vận chuyển, bốc xếp, lắp đặt… (nếu có) — tính vào đơn của NCC tương ứng.</p> : chiPhi.map(c => (
              <div key={c.id} className="flex flex-wrap items-center gap-1.5">
                <input value={c.noiDung} onChange={e => suaCP(c.id, { noiDung: e.target.value })} placeholder="Nội dung" className={`${o} flex-1 min-w-[140px]`} data-noi-dung-cp-xuong />
                <select value={c.supplierCode} onChange={e => suaCP(c.id, { supplierCode: e.target.value })} className={`${o} w-40`}>
                  <option value="">— NCC —</option>
                  {dsMa.map(ma => <option key={ma} value={ma}>{tenNCC(ma)}</option>)}
                </select>
                <input type="number" min={0} value={Number(c.soLuong) > 0 ? Number(c.soLuong) : 1} onChange={e => suaCP(c.id, { soLuong: Math.max(0, Number(e.target.value) || 0) })} placeholder="SL" title="Số lượng" className={`${o} w-16 text-right`} data-so-luong-cp-xuong />
                <input value={c.donViTinh || ''} onChange={e => suaCP(c.id, { donViTinh: e.target.value })} placeholder="ĐVT" title="Đơn vị tính" className={`${o} w-20`} data-dvt-cp-xuong />
                <input type="number" min={0} value={c.donGia != null ? (Number(c.donGia) || '') : c.soTien || ''} onChange={e => suaCP(c.id, { donGia: Math.max(0, Number(e.target.value) || 0) })} placeholder="Đơn giá" title="Đơn giá (chưa VAT)" className={`${o} w-28 text-right`} data-don-gia-cp-xuong />
                <span className="w-24 text-right text-xs font-mono font-bold text-slate-800" title="Thành tiền (chưa VAT)">{`${tien(c.soTien)} đ`}</span>
                <select value={c.vat} onChange={e => suaCP(c.id, { vat: Number(e.target.value) })} className={o}>{MUC_VAT.map(v => <option key={v} value={v}>{`${v}%`}</option>)}</select>
                <button type="button" onClick={() => setChiPhi(ds => ds.filter(x => x.id !== c.id))} className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100 cursor-pointer"><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        </div>

        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 space-y-2" data-file-bao-gia-xuong>
          <div className="text-[10px] font-black uppercase tracking-widest text-emerald-800">File báo giá nhà cung cấp · lưu trữ</div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select value={nccFile} onChange={e => setNccFile(e.target.value)} className={`${inputCls} flex-1`}>
              <option value="">-- Nhà cung cấp gửi báo giá (không bắt buộc) --</option>
              {[...new Set([...dsMa, ...ncc.map(n => n.code)])].map(ma => <option key={ma} value={ma}>{tenNCC(ma)}</option>)}
            </select>
            <label className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[11px] font-black uppercase shrink-0 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer">
              {dangTaiFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Tải file báo giá
              <input type="file" multiple className="hidden" data-tai-bao-gia-xuong onChange={e => { const f = e.target.files; if (f?.length) taiFile(f); e.target.value = ''; }} />
            </label>
          </div>
          {files.length > 0 && <DsTepXem ds={files} onXoa={goFile} />}
          <p className="text-[10px] text-emerald-700">File chỉ lưu để tra cứu, đi kèm sang đơn đặt hàng của NCC đó. Đơn giá nhập tay ở bảng trên.</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-700" data-tong-dnmh-xuong>{`Tiền hàng ${tien(g.tienHang)} · chi phí khác ${tien(g.tienChiPhi)} · VAT ${tien(g.tienVAT)} · `}<b>{`Tổng ${tien(g.tong)} đ`}</b>
            {tuMua && g.tong >= HAN_MUC_TU_MUA && <b className="ml-2 text-rose-600" data-vuot-han-muc>{`Vượt hạn mức tự mua ${tien(HAN_MUC_TU_MUA)} đ`}</b>}</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
            {tuMua && g.tong >= HAN_MUC_TU_MUA && (
              <button onClick={async () => { try { await chuyenLuongMuaHangVT(d, ten); onXong(`${d.soPhieu} đã chuyển luồng Mua hàng — chờ CEO duyệt.`); onClose(); } catch (e) { console.error(e); onLoi('Không chuyển được.'); } }}
                data-chuyen-luong-form className="px-4 py-2 border border-violet-300 text-violet-700 rounded-lg text-xs font-black hover:bg-violet-100 cursor-pointer">Chuyển luồng Mua hàng</button>
            )}
            <button onClick={luu} disabled={dangLuu || (tuMua && g.tong >= HAN_MUC_TU_MUA)} data-luu-dnmh-xuong className="px-4 py-2 bg-violet-600 text-white rounded-lg text-xs font-black hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
              {dangLuu ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Trình CEO duyệt
            </button>
          </div>
        </div>
      </div>
    </HopThoai>
  );
};
/* ── Vật tư nhỏ lẻ: thủ kho mua, tự thanh toán bằng quỹ, nhập kho ── */
const FormMuaQuyTK: React.FC<{ d: any; ten: string; uid: string; email: string; onClose: () => void; onXong: (m: string) => void; onLoi: (m: string, t?: string) => void }> = ({ d, ten, uid, email, onClose, onXong, onLoi }) => {
  const duyet = Number(d.tongTien) || 0;
  const [ngayMua, setNgayMua] = useState(homNayISO());
  const [ncc, setNcc] = useState([...new Set((d.items || []).map((i: any) => i.tenNCC || i.chonNCC).filter(Boolean))].join(', '));
  const [soTien, setSoTien] = useState(duyet);
  const [ghiChu, setGhiChu] = useState('');
  const [slNhan, setSlNhan] = useState<number[]>((d.items || []).map((i: any) => Number(i.quantity) || 0));
  const [chungTu, setChungTu] = useState<TepChoLuu[]>([]);
  const [dangLuu, setDangLuu] = useState(false);
  const canGhiChu = soTien > duyet || soTien >= HAN_MUC_TU_MUA;
  const luu = async () => {
    if (!(soTien > 0)) return onLoi('Nhập số tiền thực trả.', 'Thiếu dữ liệu');
    if (!ncc.trim()) return onLoi('Ghi nơi mua / nhà cung cấp.', 'Thiếu dữ liệu');
    if (!chungTu.length) return onLoi('Đính kèm hoá đơn / phiếu thu của nơi bán để đối chiếu khi giải chi.', 'Thiếu chứng từ');
    if (canGhiChu && !ghiChu.trim()) return onLoi(soTien >= HAN_MUC_TU_MUA ? `Thực trả từ ${tien(HAN_MUC_TU_MUA)} đ — vượt hạn mức tự mua, ghi lý do.` : 'Thực trả cao hơn giá trị CEO duyệt — ghi lý do.', 'Cần ghi chú');
    if (slNhan.every(x => !(x > 0))) return onLoi('Nhập số lượng nhập kho.', 'Thiếu dữ liệu');
    setDangLuu(true);
    try {
      const maPN = maPhieuKho('PN');
      const tep = await luuChungTuKho(chungTu, { maPhieu: maPN, soDon: d.soPhieu, projectCode: d.projectCode, nguoi: ten });
      const kq = await ghiMuaQuyTK(d, { ngayMua, soTien, ncc: ncc.trim(), ghiChu: ghiChu.trim(), tep, slNhan, maPN }, { ten, uid, email });
      onXong(`Đã ghi mua ${d.soPhieu}: ${tien(soTien)} đ bằng quỹ thủ kho${kq.maPN ? `, nhập kho ${kq.maPN}` : ''}. Đưa vào giải chi tạm ứng quỹ ở Đề nghị cá nhân.`);
      onClose();
    } catch (e) { console.error(e); onLoi('Không ghi được. Vui lòng thử lại.'); }
    finally { setDangLuu(false); }
  };
  return (
    <HopThoai tieuDe={`Mua bằng quỹ thủ kho · ${d.soPhieu}`} onClose={onClose} rong="max-w-4xl">
      <div className="space-y-3" data-form-mua-quy>
        <p className="text-xs text-slate-600">{`CEO đã duyệt ${d.dnmh?.soPhieu || d.soPhieu}: ${tien(duyet)} đ (gồm VAT). Thủ kho mua, tự thanh toán bằng quỹ riêng; ghi nhận ở đây để nhập kho và đối chiếu khi giải chi.`}</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block"><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Ngày mua *</span>
            <input type="date" value={ngayMua} max={homNayISO()} onChange={e => setNgayMua(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="block"><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Nơi mua / NCC *</span>
            <input value={ncc} onChange={e => setNcc(e.target.value)} className={`${inputCls} mt-1`} /></label>
          <label className="block"><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Số tiền thực trả (đ) *</span>
            <input type="number" value={soTien || ''} onChange={e => setSoTien(Number(e.target.value) || 0)} className={`${inputCls} mt-1`} data-so-tien-mua /></label>
        </div>
        {soTien >= HAN_MUC_TU_MUA && <p className="text-xs font-bold text-rose-600">{`Thực trả từ ${tien(HAN_MUC_TU_MUA)} đ — vượt hạn mức tự mua, CEO và kế toán được báo.`}</p>}
        {soTien > duyet && soTien < HAN_MUC_TU_MUA && <p className="text-xs font-bold text-amber-700">{`Cao hơn giá trị CEO duyệt ${tien(soTien - duyet)} đ — ghi lý do.`}</p>}
        <table className="w-full text-xs border border-slate-200 rounded-lg">
          <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest"><tr><th className="px-2 py-1.5 text-left">Vật tư</th><th className="px-2 py-1.5 text-right">Duyệt</th><th className="px-2 py-1.5 text-right">Nhập kho</th></tr></thead>
          <tbody>{(d.items || []).map((i: any, k: number) => (
            <tr key={k} className="border-t border-slate-100">
              <td className="px-2 py-1.5"><b className="font-mono">{i.materialCode}</b> {i.materialName}</td>
              <td className="px-2 py-1.5 text-right">{`${i.quantity} ${i.unit}`}</td>
              <td className="px-2 py-1.5 text-right"><input type="number" value={slNhan[k] ?? 0} onChange={e => setSlNhan(s => s.map((x, j) => j === k ? Number(e.target.value) || 0 : x))} className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right" /></td>
            </tr>
          ))}</tbody>
        </table>
        <div><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Hoá đơn / phiếu thu nơi bán *</span>
          <ONhapChungTu ds={chungTu} onChange={setChungTu} disabled={dangLuu} onLoi={loi => onLoi(loi.join('\n'), 'Có tệp chưa thêm được')} /></div>
        <label className="block"><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">{`Ghi chú${canGhiChu ? ' *' : ''}`}</span>
          <input value={ghiChu} onChange={e => setGhiChu(e.target.value)} className={`${inputCls} mt-1`} data-ghi-chu-mua /></label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu} data-luu-mua-quy className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-black hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">
            {dangLuu ? <Loader2 size={13} className="animate-spin" /> : <PackageCheck size={13} />} Ghi mua & nhập kho
          </button>
        </div>
      </div>
    </HopThoai>
  );
};

/* ── Đối chiếu chi phí mua nhỏ lẻ bằng quỹ thủ kho với giải chi ── */
const DoiChieuQuyTK: React.FC<{ dsPhieu: any[]; dsGiaiChi: any[] }> = ({ dsPhieu, dsGiaiChi }) => {
  const [thang, setThang] = useState('');
  const [loc, setLoc] = useState<'' | 'chua' | 'dang' | 'xong' | 'lech'>('');
  const dong = dsPhieu.map(d => {
    const gc = giaiChiCuaPhieu(d, dsGiaiChi);
    const tt: 'chua' | 'dang' | 'xong' = !gc ? 'chua' : gc.gc.trangThai === 'hoan_tat' ? 'xong' : 'dang';
    return { d, gc, tt, mua: tienMuaQuy(d), lech: gc ? gc.soTien - tienMuaQuy(d) : 0 };
  }).sort((a, b) => String(b.d.muaQuy.ngayMua).localeCompare(String(a.d.muaQuy.ngayMua)));
  const dsThang = [...new Set(dong.map(x => String(x.d.muaQuy.ngayMua || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const theoThang = dong.filter(x => !thang || String(x.d.muaQuy.ngayMua).startsWith(thang));
  const hien = theoThang.filter(x => !loc || (loc === 'lech' ? x.lech !== 0 : x.tt === loc));
  const cong = (f: (x: typeof dong[number]) => boolean) => theoThang.filter(f).reduce((a, x) => a + x.mua, 0);
  const O = ({ nhan, gt, cls = 'text-slate-800', k }: { nhan: string; gt: string; cls?: string; k: typeof loc }) => (
    <button onClick={() => setLoc(loc === k ? '' : k)} className={`text-left bg-white border rounded-lg p-3 cursor-pointer ${loc === k && k ? 'border-indigo-600' : 'border-slate-200 hover:bg-slate-100'}`}>
      <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">{nhan}</div><div className={`text-lg font-black mt-0.5 ${cls}`}>{gt}</div>
    </button>
  );
  return (
    <div className="space-y-3" data-doi-chieu-quy>
      <p className="text-xs text-slate-600">Vật tư nhỏ lẻ (dưới 3 triệu) thủ kho tự mua, tự thanh toán bằng quỹ riêng. Mỗi khoản mua đối chiếu với dòng giải chi tạm ứng quỹ của thủ kho (Đề nghị cá nhân › Giải chi, chọn khoản mua nhỏ lẻ xưởng).</p>
      <div className="flex flex-wrap items-center gap-2">
        <select value={thang} onChange={e => setThang(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white" data-thang-quy>
          <option value="">Mọi tháng</option>{dsThang.map(t => <option key={t} value={t}>{`Tháng ${t.slice(5)}/${t.slice(0, 4)}`}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        <O nhan={`Đã mua · ${theoThang.length} khoản`} gt={`${tien(cong(() => true))} đ`} k="" />
        <O nhan="Chưa giải chi" gt={`${tien(cong(x => x.tt === 'chua'))} đ`} cls="text-amber-700" k="chua" />
        <O nhan="Đang giải chi" gt={`${tien(cong(x => x.tt === 'dang'))} đ`} cls="text-sky-700" k="dang" />
        <O nhan="Đã hạch toán" gt={`${tien(cong(x => x.tt === 'xong'))} đ`} cls="text-emerald-700" k="xong" />
        <O nhan="Lệch số tiền" gt={`${theoThang.filter(x => x.lech !== 0).length} khoản`} cls={theoThang.some(x => x.lech !== 0) ? 'text-rose-600' : 'text-slate-800'} k="lech" />
      </div>
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs min-w-[1000px]">
          <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
            <tr><th className="px-3 py-2 text-left">Ngày mua</th><th className="px-3 py-2 text-left">Phiếu</th><th className="px-3 py-2 text-left">Nơi mua</th><th className="px-3 py-2 text-left">Thủ kho</th>
              <th className="px-3 py-2 text-right">CEO duyệt</th><th className="px-3 py-2 text-right">Thực trả</th><th className="px-3 py-2 text-left">Giải chi</th><th className="px-3 py-2 text-right">Số giải chi</th><th className="px-3 py-2 text-right">Lệch</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!hien.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-400">Chưa có khoản mua nào.</td></tr>}
            {hien.map(({ d, gc, tt, mua, lech }) => (
              <tr key={d.id} data-dong-quy={d.soPhieu} className="text-slate-700">
                <td className="px-3 py-2">{ngayVN(d.muaQuy.ngayMua)}</td>
                <td className="px-3 py-2"><div className="font-mono font-black">{d.soPhieu}</div><div className="text-[10px] text-slate-500">{(d.items || []).map((i: any) => i.materialCode).join(', ')}{d.muaQuy.maPN ? ` · ${d.muaQuy.maPN}` : ''}</div></td>
                <td className="px-3 py-2">{d.muaQuy.ncc}{(d.muaQuy.tep || []).length > 0 && <div><DsTepXem ds={d.muaQuy.tep} /></div>}</td>
                <td className="px-3 py-2">{d.muaQuy.boi}</td>
                <td className="px-3 py-2 text-right">{tien(d.tongTien)}</td>
                <td className={`px-3 py-2 text-right font-black ${d.muaQuy.vuotHanMuc || d.muaQuy.vuotDuyet ? 'text-rose-600' : ''}`}>{tien(mua)}{d.muaQuy.ghiChu && <div className="text-[10px] font-normal text-slate-500">{d.muaQuy.ghiChu}</div>}</td>
                <td className="px-3 py-2">{gc ? <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${nhanTrangThaiDN(gc.gc)[1]}`}>{`${gc.gc.soPhieu} · ${nhanTrangThaiDN(gc.gc)[0]}`}</span>
                  : <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-100 text-amber-700">Chưa giải chi</span>}</td>
                <td className="px-3 py-2 text-right">{gc ? tien(gc.soTien) : '—'}</td>
                <td className={`px-3 py-2 text-right font-black ${lech ? 'text-rose-600' : 'text-slate-400'}`}>{gc ? (lech ? `${lech > 0 ? '+' : ''}${tien(lech)}` : '0') : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ── Xưởng nhận hàng gia công ── */
const NhanHangGCN: React.FC<{ po: any; ten: string; onClose: () => void; onXong: (m: string) => void; onLoi: (m: string) => void }> = ({ po, ten, onClose, onXong, onLoi }) => {
  const conLai = (k: number) => Math.max(0, (Number(po.items[k]?.quantity) || 0) - (Number((po.dongNhan || [])[k]?.slNhan) || 0));
  const [sl, setSl] = useState<Record<number, number>>(() => Object.fromEntries((po.items || []).map((_: any, k: number) => [k, conLai(k)])));
  const [ghiChu, setGhiChu] = useState('');
  const [dangLuu, setDangLuu] = useState(false);
  const luu = async () => {
    if (!Object.values(sl).some(v => v > 0)) return onLoi('Nhập số lượng nhận.');
    setDangLuu(true);
    try {
      const du = await nhanHangGCN(po, sl, ten, ghiChu);
      onXong(du ? `${po.soPO}: xưởng đã nhận đủ hàng gia công.` : `${po.soPO}: đã ghi nhận một phần — còn thiếu.`);
      onClose();
    } catch (e) { console.error(e); onLoi('Không ghi nhận được.'); }
    finally { setDangLuu(false); }
  };
  return (
    <HopThoai tieuDe={`Xưởng nhận hàng gia công · ${po.soPO}`} onClose={onClose} rong="max-w-3xl">
      <p className="text-xs text-slate-500 mb-3">{`${po.supplierName} · dự án ${po.projectCode}`}</p>
      <table className="w-full text-left text-xs border-collapse">
        <thead className="bg-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-500">
          <tr><th className="px-2 py-1.5">Mã BOM</th><th className="px-2 py-1.5">Tên</th><th className="px-2 py-1.5 text-right">Đặt</th><th className="px-2 py-1.5 text-right">Đã nhận</th><th className="px-2 py-1.5 text-right w-28">Nhận lần này</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {(po.items || []).map((i: any, k: number) => (
            <tr key={k}>
              <td className="px-2 py-1.5 font-mono font-bold">{i.materialCode}</td>
              <td className="px-2 py-1.5">{i.materialName || '—'}</td>
              <td className="px-2 py-1.5 text-right">{`${i.quantity} ${i.unit || ''}`}</td>
              <td className="px-2 py-1.5 text-right">{Number((po.dongNhan || [])[k]?.slNhan) || 0}</td>
              <td className="px-2 py-1.5 text-right"><input type="number" min={0} max={conLai(k)} value={sl[k] ?? 0} onChange={e => setSl(s => ({ ...s, [k]: Math.min(conLai(k), Math.max(0, Number(e.target.value) || 0)) }))} className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <input value={ghiChu} onChange={e => setGhiChu(e.target.value)} placeholder="Ghi chú nhận hàng (chất lượng, thiếu, lỗi…)" className={`${inputCls} mt-3`} />
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
        <button onClick={luu} disabled={dangLuu} data-xac-nhan-nhan-gcn className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-xs font-black hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer">{dangLuu ? <Loader2 size={13} className="animate-spin" /> : <PackageCheck size={13} />} Xác nhận nhận hàng</button>
      </div>
    </HopThoai>
  );
};

export default OutsourcingScreen;
