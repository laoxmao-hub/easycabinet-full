/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import NhanCanGiao from '../components/NhanCanGiao';
import { homNayISO, ngayVN } from '../lib/ngayCanGiao';
import { TdThuongHieu, ThThuongHieu } from '../components/CotThuongHieu';
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { AlertTriangle, BellRing, CheckCircle2, ClipboardList, FolderKanban, Link2, Loader2, Paperclip, Plus, ShoppingCart, Trash2, Warehouse, X, XCircle } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { BangTongHopDuAn, LuoiDuAn, ThanhCheDo, type CheDoXem, type TheDuAn } from '../components/TheoDuAn';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { TEN_LOAI_DN, type LoaiDNCongTruong } from '../components/FormDNVTTheoWBS';
import { taiTatCaVatTu } from '../lib/materialSources';
import MaVatTuCopy from '../components/MaVatTuCopy';
import { tienVN } from '../lib/projectCodes';
import { lyDoKhongXoaVi, soPhieuTiep } from '../lib/trangThaiWbs';
import { useDeNghiThauPhu } from '../components/DeNghiThauPhu';
import { ChiTietDNVTCongTruong, ghiDuyetKho as ghiDuyetKhoChung } from '../components/DuyetDNVTCongTruong';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { useLienKet } from '../lib/lienKet';
import { timTheoMaTrongThongBao } from '../lib/moTheoThongBao';
import { NGUON_XUAT_XUONG, traVePhieuCongTruong } from '../lib/xuatKhoXuong';
import { KeHoachDuyetCapKho } from '../components/KeHoachDuyetCapKho';
import { OTimVatTu } from '../components/OTimVatTu';
import { khoaVatTu, nhanThuongHieu, timTonKho } from '../lib/thuongHieu';
import { ChonTep, DsTepXem } from '../components/TepDinhKem';
import { luuChungTu, xoaChungTu, type TepChoLuu, type TepChungTu } from '../lib/chungTuKho';
import { maVatTuHienThi } from '../lib/maVatTuHienThi';
import { useTonKhoVatTu } from '../lib/tonKhoVatTu';
import { gomDaDNVT, gomGiuTon, timDaDNVT } from '../lib/daDeNghiVatTu';

/** Mốc thời gian (ms) từ Timestamp / chuỗi / số */
const moc = (v: any): number => {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') { const t = Date.parse(v); return isNaN(t) ? 0 : t; }
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return 0;
};
const ngayGio = (ms: number) => ms ? new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

/** Dòng vật tư của BOM đã phát hành — để tính vật tư còn phải đề nghị */
interface DongPhatHanhBom { ma: string; th: string; sl: number; gcn: boolean }
/** Một lần Kỹ thuật phát hành BOM của dự án (gom từ materialBOM) */
interface PhatHanhBom { projectCode: string; loai: 'tam' | 'chinh'; soMa: number; luc: number; boi: string; dsMa?: string[]; dsDong?: DongPhatHanhBom[] }

/* ---------- Kiểu dữ liệu ---------- */

interface DongVatTu {
  materialCode: string;
  materialName: string;
  /** Mã thương hiệu (mã màu / mã hàng của hãng) — cùng Tên thương hiệu (brand) để đối chiếu tồn kho đúng hàng */
  maThuongHieu?: string;
  /** Mã vật tư trong kho khớp thương hiệu (biến thể) — kho xuất theo mã này */
  maKho?: string;
  brand?: string;      // tên thương hiệu: theo BOM tạm / BOM chính (Mã thương hiệu), BOM không ghi thì lấy Danh Mục Vật Tư
  maVatTuNCC?: string; // Dữ liệu cũ: mã VL theo NCC — nay là mã thương hiệu
  unit: string;
  slBom: number;       // số lượng theo BOM đã phát hành, chỉ để đối chiếu
  nhuCau: number;      // số lượng đề nghị, mặc định bằng BOM nhưng sửa được
  tonKho: number;      // tồn tại thời điểm lập
  capTuKho: number;    // phần cấp được từ kho
  phaiMua: number;     // phần còn thiếu, phải mua
  /** Số lượng đã có ĐNVT (kể cả phiếu đang chờ duyệt) cho cùng mã + thương hiệu */
  slDaDNVT?: number;
  // ĐNVT công trường (từ WBS / scope thi công)
  loaiDong?: 'vat_tu' | 'cung_ung'; // vật tư theo danh mục chung, hay cung ứng (chỉ thông tin sản phẩm + NCC)
  laCungUng?: boolean;
  quyCach?: string;
  nccTen?: string;
  nccSDT?: string;
  donGia?: number;
  thanhTien?: number;
  maBOQ?: string;
  wbsCode?: string;
  congViec?: string;
  /** Thông tin yêu cầu của vật tư: mô tả quy cách, bản vẽ, hình ảnh — đi theo sang ĐNMH và đơn đặt hàng */
  moTaYC?: string;
  tepDinhKem?: TepChungTu[];
  /** Tệp vừa chọn trong form, lưu khi gửi phiếu */
  tepCho?: TepChoLuu[];
}

interface DeNghi {
  id: string;
  soPhieu: string;
  projectCode: string;
  projectName: string;
  items: DongVatTu[];
  status: 'pending' | 'cho_qlda' | 'cho_ceo' | 'cho_xuat_kho' | 'approved' | 'rejected';
  /** ĐNVT công trường: tự mua (→ Thanh toán) hay chuyển Mua hàng */
  loaiDN?: LoaiDNCongTruong;
  nguon?: string;
  tongTien?: number;
  qldaBoi?: string;
  ceoBoi?: string;
  tuMua?: boolean;
  soDNTT?: string[];
  createdAt?: any;
  createdByName?: string;
  approvedByName?: string;
  approvedAt?: any;
  lyDoTuChoi?: string;
  xuatKhoId?: string;
  muaHangId?: string;
  /** Ngày cần hàng về (YYYY-MM-DD) — đi theo phiếu sang ĐNMH, đơn đặt hàng, kho nhận */
  ngayCanGiao?: string;
}

const NHAN_TRANG_THAI: Record<string, { text: string; cls: string }> = {
  pending: { text: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-700' },
  cho_qlda: { text: 'Chờ Trưởng BP duyệt', cls: 'bg-amber-100 text-amber-700' },
  cho_ceo: { text: 'Chờ CEO duyệt', cls: 'bg-orange-100 text-orange-700' },
  cho_xuat_kho: { text: 'Kế hoạch đã duyệt · chờ kho xuất', cls: 'bg-teal-100 text-teal-700' },
  approved: { text: 'Đã duyệt', cls: 'bg-emerald-100 text-emerald-700' },
  rejected: { text: 'Từ chối', cls: 'bg-rose-100 text-rose-700' },
};

/** Phiếu đang chờ duyệt ở bất kỳ bước nào */
const dangChoDuyet = (s: string) => s === 'pending' || s === 'cho_qlda' || s === 'cho_ceo';

const SupplyRequestScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { tonCua } = useTonKhoVatTu();

  // Lập đề nghị: tổ sản xuất, kế hoạch, QLDA và Chỉ huy trưởng. Duyệt theo ma trận phê duyệt
  const quyenLap = useQuyen();
  /** Quyền lập phiếu giao theo vị trí: "Lập đề nghị vật tư dự án / công trình" */
  const canCreate = quyenLap.laAdmin || quyenLap.duocDuyet('lap_dnvt_du_an');
  const quyen = useQuyen();
  const canApprove = quyen.duocDuyet('duyet_dncc');

  /** Toàn bộ ĐNVT (kể cả công trường tự mua) — dùng để biết đầu mục WBS nào đã có đề nghị */
  const [dsTatCa, setDsDeNghi] = useState<DeNghi[]>([]);
  /** Màn này chỉ hiện ĐNVT của Xưởng (lập theo BOM). ĐNVT / gia công từ Scope công trường (tự mua hoặc chuyển Mua hàng)
   *  lập, duyệt, theo dõi ở Scope thi công; phần chuyển Mua hàng vẫn đi tiếp sang Đề nghị mua hàng như cũ. */
  const laCongTruong = (d: any) => !!d.loaiDN || d.nguon === 'thi_cong' || d.nguon === 'wbs_cong_truong';
  const dsDeNghi = useMemo(() => dsTatCa.filter(d => !laCongTruong(d)), [dsTatCa]);
  /** Khoá "mã dự án|mã vật tư" đã nằm trong một ĐNMH chưa bị từ chối */
  const [daLapDNMH, setDaLapDNMH] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [chiTiet, setChiTiet] = useState<DeNghi | null>(null);
  // Đến từ "Công việc của tôi" — bấm Đến trang phiếu: mở đúng phiếu này
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('supplyRequests');
  useEffect(() => {
    if (!moPhieuYC) return;
    const d = dsTatCa.find(x => x.id === moPhieuYC);
    if (d) { setChiTiet(d); xongMoPhieuYC(); }
  }, [moPhieuYC, dsTatCa, xongMoPhieuYC]);
  // Bấm thông báo / liên kết: mở đúng phiếu đề nghị vật tư
  const [choMoSR, setChoMoSR] = useState<{ id?: string; t?: string; c?: string } | null>(null);
  useLienKet('supply-request', ts => {
    if (ts.id) { setChoMoSR({ id: ts.id }); return; }
    if (ts._tbTitle || ts._tbContent) setChoMoSR({ t: ts._tbTitle, c: ts._tbContent });
  });
  useEffect(() => {
    if (!choMoSR || !dsTatCa.length) return;
    if (choMoSR.id) {
      const d = dsTatCa.find(x => x.id === choMoSR.id);
      if (d) setChiTiet(d);
    } else {
      const d = timTheoMaTrongThongBao(dsTatCa, choMoSR.t, choMoSR.c, x => [(x as any).soPhieu, (x as any).soPhieuGoc]);
      if (d) setChiTiet(d);
    }
    setChoMoSR(null);
  }, [choMoSR, dsTatCa]);
  /** Phiếu công trường xin Kế hoạch cấp từ kho đang được Kế hoạch duyệt */
  const [khDuyet, setKhDuyet] = useState<DeNghi | null>(null);
  // Quản lý theo từng dự án, kèm trang tổng hợp mọi dự án
  const [cheDo, setCheDo] = useState<CheDoXem>('du_an');
  const [duAnXem, setDuAnXem] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [dangTao, setDangTao] = useState(false);

  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [maDuAn, setMaDuAn] = useState('');
  const [dongVT, setDongVT] = useState<DongVatTu[]>([]);
  /** Dòng đang mở phần thông tin yêu cầu (mô tả, bản vẽ, hình ảnh) */
  const [moYC, setMoYC] = useState<number | null>(null);
  const [soPhieu, setSoPhieu] = useState('');
  const [ngayCanGiao, setNgayCanGiao] = useState('');
  const [danhMuc, setDanhMuc] = useState<Array<{ code: string; name: string; brand: string; maThuongHieu: string; quyCach: string; unit: string; ton: number; currentStock: number }>>([]);
  /** Danh mục cho ô tra cứu vật tư (gõ để tìm) */
  const dsTraCuu = useMemo(() => danhMuc.map(m => ({ ...m, currentStock: m.ton })), [danhMuc]);
  const [bomThamChieu, setBomThamChieu] = useState<Array<{ code: string; khoa: string; name: string; unit: string; dinhMuc: number; soSP: number; nhuCau: number; brand: string; maThuongHieu: string; coTam?: boolean; slChinh?: number; slTam?: number; duTam?: number }>>([]);
  const [dangTinh, setDangTinh] = useState(false);
  const [canhBao, setCanhBao] = useState('');

  /** ĐNVT theo BOM của dự án đang chọn: mọi phiếu chưa bị từ chối, kể cả đang chờ duyệt / chưa nhập kho */
  const daDNVT = useMemo(() => gomDaDNVT(dsDeNghi, maDuAn), [dsDeNghi, maDuAn]);
  /** Tồn đã được phiếu đang chờ duyệt (chưa xuất kho) dự kiến cấp — trừ ra để hai phiếu không cùng trông vào một lượng tồn */
  const giuTon = useMemo(() => gomGiuTon(dsTatCa), [dsTatCa]);

  /* ---------- Nạp danh sách đề nghị ---------- */
  useEffect(() => {
    const q = query(collection(db, 'supplyRequests'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      snap => {
        setDsDeNghi(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
        setLoading(false);
      },
      err => {
        console.error('Lỗi tải đề nghị cung cấp:', err);
        setLoading(false);
      }
    );
    // ĐNMH để biết vật tư phải mua của phiếu nào đã được lập đề nghị mua hàng
    const unsubDNMH = onSnapshot(collection(db, 'purchaseRequests'), snap => {
      const m = new Set<string>();
      snap.docs.forEach(d => {
        const x = d.data() as any;
        if (x.status === 'rejected') return;
        (x.items || []).forEach((i: any) => i.materialCode && m.add(`${x.projectCode}|${i.materialCode}`));
      });
      setDaLapDNMH(m);
    }, err => console.error('Lỗi tải đề nghị mua hàng:', err));
    return () => { unsub(); unsubDNMH(); };
  }, []);

  /* ---------- Đầu mục WBS phân bổ cho Mua hàng → QLDA / CHT tạo ĐNVT ---------- */
  const [boqMH, setBoqMH] = useState<any[]>([]);
  const [cfgDuAn, setCfgDuAn] = useState<any[]>([]);
  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'projectBOQ'), s2 => setBoqMH(s2.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => setBoqMH([]));
    const u2 = onSnapshot(collection(db, 'projectConfigs'), s2 => setCfgDuAn(s2.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => setCfgDuAn([]));
    return () => { u1(); u2(); };
  }, []);

  // Chỉ hiện dự án còn đầu mục chưa lập ĐNVT
  const dsThauPhu = useDeNghiThauPhu();
  const klWbsMH = useMemo(() => new Map(boqMH.map(b => [b.id, { kl: Number(b.quantity) || 0, unit: b.unit }])), [boqMH]);

  /* ---------- Thông báo Kỹ thuật đã phát hành BOM tạm / BOM chính ---------- */
  const [phatHanhBom, setPhatHanhBom] = useState<PhatHanhBom[]>([]);
  useEffect(() => onSnapshot(collection(db, 'materialBOM'), snap => {
    const m = new Map<string, PhatHanhBom>();
    snap.docs.forEach(d => {
      const x = d.data() as any;
      if (!x.projectCode || (x.bomLoai !== 'tam' && x.bomLoai !== 'chinh')) return;
      const k = `${x.projectCode}|${x.bomLoai}`;
      const cu = m.get(k) || { projectCode: x.projectCode, loai: x.bomLoai, soMa: 0, luc: 0, boi: '', dsMa: [], dsDong: [] };
      cu.soMa += 1;
      // Giữ danh sách mã vật tư để biết BOM này đã được đề nghị nào phủ hết chưa
      const maBom = String(x.materialCode || '').trim().toUpperCase();
      if (maBom) cu.dsMa = [...(cu.dsMa || []), maBom];
      if (maBom) {
        const coTen = x.brandName !== undefined;
        const maTH = (coTen ? String(x.brandCode || '').trim() : '') || String(x.maVatTuNCC || '').trim();
        const tenTH = String(coTen ? x.brandName : (x.brandCode || x.brand || '')).trim();
        cu.dsDong = [...(cu.dsDong || []), { ma: maBom, th: nhanThuongHieu(maTH, tenTH), sl: Number(x.norm) || 0, gcn: x.giaCongNgoai === true }];
      }
      const t = moc(x.createdAt);
      if (t >= cu.luc) { cu.luc = t; cu.boi = x.createdBy || cu.boi; }
      m.set(k, cu);
    });
    // Dự án đã có BOM chính thì BOM chính thay BOM tạm
    const ds = [...m.values()].filter(b => b.loai === 'chinh' || !m.has(`${b.projectCode}|chinh`));
    setPhatHanhBom(ds.sort((a, b) => b.luc - a.luc));
  }, () => setPhatHanhBom([])), []);

  /* ---------- Nạp danh sách dự án ---------- */
  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        // Dự án đã hoàn tất không nhận thêm đề nghị nên loại khỏi danh sách chọn
        setDuAn(snap.docs
          .map(d => d.data() as any)
          .filter(d => d.projectCode && !d.isCompleted)
          .map(d => ({ code: d.projectCode as string, name: d.projectName as string })));
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  /* ---------- Nhập tay theo BOM đã phát hành ---------- */

  /** Sinh số phiếu theo mã dự án: DNCC-<MÃ DỰ ÁN>-<số thứ tự 3 chữ số> */
  const sinhSoPhieu = async (code: string) => {
    try {
      const snap = await getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', code)));
      return `DNCC-${code}-${soPhieuTiep(snap.docs.map(d => d.data()), `DNCC-${code}-`)}`;
    } catch {
      return `DNCC-${code}-001`;
    }
  };

  /**
   * Chọn dự án: sinh số phiếu, nạp danh mục vật tư để chọn,
   * và nạp BOM đã phát hành của dự án làm căn cứ cho người lập nhìn vào nhập.
   */
  const chonDuAn = async (code: string) => {
    setMaDuAn(code);
    setDongVT([]);
    setCanhBao('');
    setSoPhieu('');
    setBomThamChieu([]);
    if (!code) return;

    setDangTinh(true);
    try {
      const [dsMatNguon, bomSnap, soPhieuMoi] = await Promise.all([
        taiTatCaVatTu(),
        getDocs(query(collection(db, 'materialBOM'), where('projectCode', '==', code))),
        sinhSoPhieu(code),
      ]);

      setSoPhieu(soPhieuMoi);
      setDanhMuc(
        dsMatNguon
          .map((m: any) => m as any)
          .filter(m => m.code && m.status !== 'inactive')
          .map(m => ({
            code: String(m.code).toUpperCase(),
            name: m.name || '',
            brand: m.brand || '',
            maThuongHieu: m.maThuongHieu || '',
            quyCach: m.quyCach || '',
            unit: m.unit || '',
            ton: tonCua(m.code),
            currentStock: tonCua(m.code),
          }))
          .sort((a, b) => a.code.localeCompare(b.code))
      );

      // Số lượng từng sản phẩm, để quy định mức ra nhu cầu thật
      const cfgSnap = await getDocs(collection(db, 'projectConfigs'));
      const cfg = cfgSnap.docs.find(d => (d.data() as any).projectCode === code);
      const soLuongSP = new Map<string, number>();
      if (cfg) {
        const modSnap = await getDocs(collection(db, 'projectConfigs', cfg.id, 'modules'));
        modSnap.docs.forEach(d => {
          const m = d.data() as any;
          if (m.moduleCode) soLuongSP.set(String(m.moduleCode).toUpperCase(), Number(m.quantity) || 0);
        });
      }

      // BOM đã phát hành — tham chiếu, kèm nhu cầu tính sẵn để gợi ý số lượng
      // Gộp theo mã + thương hiệu: cùng mã khác thương hiệu (mã màu / hãng) là hai nhu cầu khác nhau
      const gom = new Map<string, { code: string; khoa: string; name: string; unit: string; dinhMuc: number; soSP: number; nhuCau: number; brand: string; maThuongHieu: string; coTam?: boolean; slChinh?: number; slTam?: number; duTam?: number }>();
      bomSnap.docs.forEach(d => {
        const b = d.data() as any;
        const ma = String(b.materialCode || '').toUpperCase();
        if (!ma) return;
        // Mục gia công ngoài: xưởng lập đề nghị gia công ngoài riêng (đã trừ phần đã đề nghị) — không đưa vào ĐNVT vật tư
        if (b.giaCongNgoai === true) return;
        const dm = Number(b.norm) || 0;
        const sl = soLuongSP.get(String(b.productCode || '').toUpperCase()) ?? 1;
        const can = dm * sl;
        // BOM mới: brandCode = mã thương hiệu, brandName = tên thương hiệu; BOM cũ chỉ có brandCode (thường là tên hãng)
        const coTen = b.brandName !== undefined;
        // BOM cũ còn cột "Mã VL theo NCC" (maVatTuNCC) — nay là mã thương hiệu
        const maTH = (coTen ? String(b.brandCode || '').trim() : '') || String(b.maVatTuNCC || '').trim();
        const tenTH = String(coTen ? b.brandName : (b.brandCode || b.brand || '')).trim();
        const k = khoaVatTu(ma, nhanThuongHieu(maTH, tenTH));
        // BOM chính có SL BOM tạm (đã đặt trước): chỉ đề nghị phần BOM chính vượt BOM tạm
        const coTam = b.bomLoai === 'chinh' && b.normTam != null;
        const tam = coTam ? (Number(b.normTam) || 0) * sl : 0;
        const cu = gom.get(k);
        if (cu) { cu.dinhMuc += dm; cu.soSP += 1; cu.slChinh = (cu.slChinh || 0) + can; cu.slTam = (cu.slTam || 0) + tam; cu.coTam = cu.coTam || coTam; }
        else gom.set(k, { code: ma, khoa: k, name: b.materialName || '', unit: b.unit || '', dinhMuc: dm, soSP: 1, nhuCau: can, brand: tenTH, maThuongHieu: maTH, coTam, slChinh: can, slTam: tam });
      });
      gom.forEach(g => {
        const chinh = g.slChinh || 0, tam = g.slTam || 0;
        g.nhuCau = g.coTam ? Math.max(0, Math.round((chinh - tam) * 1000) / 1000) : chinh;
        g.duTam = g.coTam ? Math.max(0, Math.round((tam - chinh) * 1000) / 1000) : 0;
      });
      setBomThamChieu(Array.from(gom.values()).sort((a, b) => a.code.localeCompare(b.code)));
      if (gom.size === 0) {
        setCanhBao('Dự án chưa có BOM phát hành. Vẫn lập được phiếu, nhưng nên phát hành BOM trước để có căn cứ.');
      }
    } catch (err) {
      console.error('Lỗi chuẩn bị phiếu:', err);
      showError('Không chuẩn bị được phiếu. Vui lòng thử lại.');
    } finally {
      setDangTinh(false);
    }
  };

  /** Tồn kho theo đúng mã + thương hiệu của dòng (kho có biến thể thương hiệu thì xuất theo mã biến thể) */
  const tonDung = (ma: string, maThuongHieu: string, brand: string) => {
    const kq = timTonKho(danhMuc, { materialCode: ma, maThuongHieu, brand });
    const giu = giuTon.get(String(kq.vt?.code || ma).toUpperCase()) || 0;
    return { tonKho: Math.max(0, Math.round((kq.ton - giu) * 1000) / 1000), maKho: kq.vt && kq.vt.code !== ma ? kq.vt.code : '', giu };
  };

  /**
   * BOM hiện hành đối chiếu với ĐNVT đã lập: cần đề nghị thêm = SL BOM − đã ĐNVT.
   * Phần còn thiếu lấy tồn khả dụng trước, thiếu nữa mới đặt mua.
   */
  const bomHT = useMemo(() => {
    const demMa = new Map<string, number>();
    bomThamChieu.forEach(b => demMa.set(b.code, (demMa.get(b.code) || 0) + 1));
    return bomThamChieu.map(b => {
      const da = timDaDNVT(daDNVT, b.code, nhanThuongHieu(b.maThuongHieu, b.brand), demMa.get(b.code) === 1);
      const slBom = b.slChinh || 0;
      const daDN = da?.sl || 0;
      const t = tonDung(b.code, b.maThuongHieu, b.brand);
      const con = Math.max(0, Math.round((slBom - daDN) * 1000) / 1000);
      return {
        ...b,
        nhuCau: con,
        duTam: Math.max(0, Math.round((daDN - slBom) * 1000) / 1000),
        daDN,
        daCapKho: da?.capKho || 0,
        daMua: da?.mua || 0,
        ton: t.tonKho,
        giu: t.giu,
        capKho: Math.min(con, t.tonKho),
        datMua: Math.max(0, Math.round((con - t.tonKho) * 1000) / 1000),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bomThamChieu, daDNVT, danhMuc, giuTon]);

  /** BOM chỉ còn các dòng thực sự cần đề nghị thêm — bỏ dòng đã đề nghị đủ / đủ theo BOM tạm cho gọn */
  const bomCanLap = useMemo(() => bomHT.filter(b => b.nhuCau > 0), [bomHT]);

  /**
   * Tồn kho TÍNH LẠI ngay lúc xem phiếu — không dùng số đã ghi cứng khi lập phiếu.
   * Nhờ vậy khi vật tư đã được xuất cho phiếu khác, người xem thấy đúng lượng còn lại
   * thay vì con số cũ tại thời điểm tạo phiếu.
   */
  const tonLucXem = (i: DongVatTu) => tonCua(i.maKho || i.materialCode);
  const hienTon = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

  /** Dựng một dòng đề nghị từ dòng BOM (mã + thương hiệu), tự lấy tồn kho và tách cấp kho / phải mua */
  const dungDong = (khoa: string, slBom: number, soLuong: number): DongVatTu => {
    const theoBom = bomThamChieu.find(x => x.khoa === khoa);
    const ma = theoBom?.code || khoa.split('|')[0];
    const vt = danhMuc.find(m => m.code === ma);
    const nhuCau = Math.round((soLuong || 0) * 100) / 100;
    const brand = theoBom ? theoBom.brand : (vt?.brand || '');
    const maThuongHieu = theoBom ? theoBom.maThuongHieu : (vt?.maThuongHieu || '');
    const { tonKho, maKho } = tonDung(ma, maThuongHieu, brand);
    const capTuKho = Math.min(nhuCau, tonKho);
    return {
      materialCode: ma,
      materialName: vt?.name || theoBom?.name || '',
      brand: brand || vt?.brand || '',
      maThuongHieu: maThuongHieu || (brand ? '' : vt?.maThuongHieu || ''),
      ...(maKho ? { maKho } : {}),
      unit: vt?.unit || theoBom?.unit || '',
      slBom: Math.round(slBom * 100) / 100,
      nhuCau,
      tonKho,
      capTuKho,
      phaiMua: Math.round((nhuCau - capTuKho) * 100) / 100,
      ...(() => { const da = bomHT.find(x => x.khoa === khoa)?.daDN || 0; return da > 0 ? { slDaDNVT: da } : {}; })(),
    };
  };

  /** Thêm một mã từ bảng BOM vào danh sách đề nghị; đã có thì cộng dồn */
  const khoaDong = (d: DongVatTu) => khoaVatTu(d.materialCode, nhanThuongHieu(d.maThuongHieu, d.brand));
  const themTuBom = (b: { khoa: string; nhuCau: number }) => {
    setDongVT(prev => {
      const i = prev.findIndex(d => khoaDong(d) === b.khoa);
      if (i >= 0) {
        // Đã có trong phiếu: đặt lại đúng số cần đề nghị thêm (không cộng dồn để khỏi đề nghị trùng)
        const moi = { ...prev[i], ...dungDong(b.khoa, b.nhuCau, b.nhuCau) };
        return prev.map((d, k) => k === i ? moi : d);
      }
      return [...prev, dungDong(b.khoa, b.nhuCau, b.nhuCau)];
    });
  };

  /** Thêm hết các mã trong BOM chưa có trong phiếu */
  const themTatCaBom = () => {
    setDongVT(prev => {
      const daCo = new Set(prev.filter(d => d.materialCode).map(khoaDong));
      const them = bomHT
        .filter(b => !daCo.has(b.khoa) && b.nhuCau > 0)
        .map(b => dungDong(b.khoa, b.nhuCau, b.nhuCau));
      return [...prev.filter(d => d.materialCode), ...them];
    });
  };

  const boTatCaBom = () => setDongVT([]);

  const themDong = () => setDongVT(prev => [
    ...prev,
    { materialCode: '', materialName: '', brand: '', unit: '', slBom: 0, nhuCau: 0, tonKho: 0, capTuKho: 0, phaiMua: 0 },
  ]);

  const xoaDong = (i: number) => setDongVT(prev => prev.filter((_, idx) => idx !== i));

  /** Đổi mã vật tư hoặc số lượng: tự lấy tên, ĐVT, tồn và tách cấp kho / phải mua */
  const suaDong = (i: number, patch: Partial<DongVatTu>) => {
    setDongVT(prev => prev.map((d, idx) => {
      if (idx !== i) return d;
      let moi = { ...d, ...patch };
      if (patch.materialCode !== undefined) {
        const vt = danhMuc.find(m => m.code === patch.materialCode);
        // Chọn từ danh mục: thương hiệu theo vật tư đã chọn; số lượng mặc định theo BOM cùng mã + thương hiệu
        const brand = vt?.brand || '';
        const maThuongHieu = vt?.maThuongHieu || '';
        const theoBom = bomHT.find(x => x.khoa === khoaVatTu(patch.materialCode || '', nhanThuongHieu(maThuongHieu, brand)))
          || bomHT.find(x => x.code === patch.materialCode);
        const slBom = theoBom ? Math.round(theoBom.nhuCau * 100) / 100 : 0;
        moi = {
          ...moi,
          materialName: vt?.name || theoBom?.name || '',
          brand, maThuongHieu,
          unit: vt?.unit || theoBom?.unit || '',
          slBom,
          nhuCau: slBom || moi.nhuCau,
        };
      }
      if (patch.materialCode !== undefined || patch.brand !== undefined || patch.maThuongHieu !== undefined) {
        const t = tonDung(moi.materialCode, moi.maThuongHieu || '', moi.brand || '');
        moi = { ...moi, tonKho: t.tonKho, maKho: t.maKho || undefined };
      }
      const nhuCau = Math.round((Number(moi.nhuCau) || 0) * 100) / 100;
      const capTuKho = Math.min(nhuCau, moi.tonKho);
      return { ...moi, nhuCau, capTuKho, phaiMua: Math.round((nhuCau - capTuKho) * 100) / 100 };
    }));
  };

  const tongCapKho = dongVT.reduce((a, b) => a + b.capTuKho, 0);
  const tongPhaiMua = dongVT.reduce((a, b) => a + b.phaiMua, 0);

  const luuDeNghi = async () => {
    if (!maDuAn) return showError('Vui lòng chọn dự án.', 'Thiếu thông tin');
    if (!ngayCanGiao) return showError('Nhập ngày cần giao — ngày này đi theo phiếu sang Mua hàng, đơn đặt hàng và kho nhận.', 'Thiếu ngày cần giao');
    if (ngayCanGiao < homNayISO()) return showError('Ngày cần giao không được trước hôm nay.', 'Ngày cần giao chưa đúng');
    const hopLe = dongVT.filter(d => d.materialCode && d.nhuCau > 0);
    if (hopLe.length === 0) return showError('Chưa có dòng vật tư hợp lệ. Mỗi dòng cần chọn mã và nhập số lượng lớn hơn 0.', 'Thiếu dữ liệu');
    // Cùng mã khác thương hiệu là hai dòng hợp lệ; trùng cả mã lẫn thương hiệu mới phải gộp
    const trung = hopLe.map(khoaDong).filter((v, i, a) => a.indexOf(v) !== i);
    if (trung.length > 0) return showError(`Vật tư bị lặp (cùng mã, cùng thương hiệu): ${[...new Set(trung.map(k => k.split('|')[0]))].join(', ')}. Gộp lại thành một dòng.`, 'Trùng mã');
    // Mã đã có ĐNVT (kể cả đang chờ duyệt, chưa nhập kho): chỉ được đề nghị thêm phần còn thiếu theo BOM
    const vuot = hopLe
      .map(d => ({ d, b: bomHT.find(x => x.khoa === khoaDong(d)) }))
      .filter(({ d, b }) => b && b.daDN > 0 && d.nhuCau > b.nhuCau + 0.0001);
    if (vuot.length > 0) {
      return showError(
        `${vuot.map(({ d, b }) => `${d.materialCode}: đã đề nghị ${hienTon(b!.daDN)}, chỉ còn cần ${hienTon(b!.nhuCau)} ${d.unit}`).join('; ')}. Sửa số lượng theo cột Kho cấp + Cần đặt mua để không lập trùng ĐNVT.`,
        'Trùng đề nghị vật tư'
      );
    }
    if (dongVT.length === 0) return showError('Không có dòng vật tư nào để đề nghị.', 'Không có dữ liệu');

    setDangTao(true);
    const daLuu: TepChungTu[] = [];
    try {
      const duAnChon = duAn.find(p => p.code === maDuAn);
      const so = soPhieu || `DNCC-${maDuAn}-001`;
      // Bản vẽ / hình ảnh của từng vật tư: lưu vào kho tệp, dòng chỉ giữ tham chiếu
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      const items: DongVatTu[] = [];
      for (const i of hopLe) {
        const { tepCho, ...con } = i;
        const tep = tepCho?.length ? await luuChungTu(tepCho, { maPhieu: so, projectCode: maDuAn, nguoi }) : [];
        daLuu.push(...tep);
        items.push({ ...con, moTaYC: (con.moTaYC || '').trim(), tepDinhKem: [...(con.tepDinhKem || []), ...tep], ngayCanGiao } as any);
      }
      await addDoc(collection(db, 'supplyRequests'), {
        soPhieu: so,
        projectCode: maDuAn,
        projectName: duAnChon?.name || '',
        items,
        ngayCanGiao,
        status: 'pending',
        createdAt: serverTimestamp(),
        createdBy: user?.uid || '',
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess('Đã gửi đề nghị cung cấp, đang chờ duyệt.');
      setShowForm(false);
      setMaDuAn('');
      setDongVT([]);
      setNgayCanGiao('');
      setMoYC(null);
    } catch (err) {
      console.error('Lỗi lưu đề nghị:', err);
      await xoaChungTu(daLuu);
      showError('Không lưu được đề nghị. Vui lòng thử lại.');
    } finally {
      setDangTao(false);
    }
  };

  /**
   * Duyệt: sinh phiếu xuất kho cho phần cấp từ kho và trừ tồn,
   * đồng thời sinh đề nghị mua hàng cho phần còn thiếu.
   */
  const ghiDuyetKho = (dn: DeNghi, them: Record<string, any> = {}) => ghiDuyetKhoChung(dn, userProfile?.ten_that || user?.displayName || '', user?.email || '', them);

  /** Phiếu Kế hoạch xưởng xuất kho cho đề nghị vật tư công trường (vật tư ngoài BOM, kho còn tồn) */
  const laXuatXuong = (dn: any) => dn?.nguon === NGUON_XUAT_XUONG;
  const duyet = (dn: DeNghi) => {
    const xx = laXuatXuong(dn);
    // Phiếu xin Kế hoạch cấp từ kho: Kế hoạch duyệt số cho xuất (kể cả phần giữ cho dự án khác) → đề nghị xuất kho gửi thủ kho
    if (xx) { setKhDuyet(dn); return; }
    showConfirm({
      title: xx ? 'Duyệt xuất kho xưởng cho công trường' : 'Duyệt đề nghị cung cấp',
      message: xx
        ? `Duyệt phiếu ${dn.soPhieu}? Kho xuất cho công trường (${(dn as any).tuDNVTSo}). Số kho không đủ xuất được trả lại phần phải mua của phiếu công trường.`
        : `Duyệt phiếu ${dn.soPhieu}? Hệ thống xuất kho phần có sẵn. Phần còn thiếu sẽ chờ lập đề nghị mua hàng thủ công.`,
      onConfirm: async () => {
        try {
          const kq = await ghiDuyetKho(dn);
          if (xx) {
            const tra = await traVePhieuCongTruong(dn, kq.xuat);
            const goc = dsTatCa.find(d => d.id === (dn as any).tuDNVTId) as any;
            if (goc?.createdBy) addDoc(collection(db, 'notifications'), {
              type: 'info', title: `${dn.soPhieu}: kho xưởng đã xuất`, content: `Kế hoạch xưởng đã duyệt xuất kho ${kq.cap} mã cho ${goc.soPhieu}.`,
              targetRoles: [], targetUsers: [goc.createdBy], readBy: [], linkTo: 'construction-scope', createdAt: serverTimestamp(),
            }).catch(() => {});
            showSuccess(`Đã duyệt ${dn.soPhieu}. Kho xuất ${kq.cap} mã cho công trường.` + (tra ? ` ${tra} dòng kho không đủ — trả lại phần phải mua của ${(dn as any).tuDNVTSo}.` : ''));
            return;
          }
          showSuccess(`Đã duyệt ${dn.soPhieu}. Xuất kho ${kq.cap} mã.` + (kq.mua > 0 ? ` Còn ${kq.mua} mã cần mua — sang Đề Nghị Mua Hàng để lập phiếu.` : ''));
        } catch (err) {
          console.error('Lỗi duyệt đề nghị:', err);
          showError('Không duyệt được đề nghị. Vui lòng thử lại.');
        }
      },
    });
  };

  const tuChoi = (dn: DeNghi) => {
    showConfirm({
      title: 'Từ chối đề nghị',
      message: laXuatXuong(dn)
        ? `Từ chối phiếu ${dn.soPhieu}? Số lượng được trả lại phần phải mua của phiếu công trường ${(dn as any).tuDNVTSo}.`
        : `Từ chối phiếu ${dn.soPhieu}? Phiếu sẽ được giữ lại để tra cứu.`,
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'supplyRequests', dn.id), {
            status: 'rejected',
            approvedAt: serverTimestamp(),
            approvedByName: userProfile?.ten_that || user?.displayName || '',
          });
          if (laXuatXuong(dn)) await traVePhieuCongTruong(dn, new Map(), 'Kế hoạch xưởng từ chối');
          showSuccess(`Đã từ chối ${dn.soPhieu}.`);
        } catch (err) {
          console.error('Lỗi từ chối:', err);
          showError('Không thực hiện được. Vui lòng thử lại.');
        }
      },
    });
  };

  /** Xoá: admin mọi lúc; người lập khi phiếu còn chờ duyệt bước đầu. Xoá xong đầu mục WBS được mở lại để lập đề nghị mới. */
  const xoaDuoc = (dn: DeNghi) => roles.includes('admin') || ((dn.status === 'pending' || dn.status === 'cho_qlda') && !!user?.uid && (dn as any).createdBy === user.uid);
  /** Xoá phiếu đề nghị. Phiếu đã duyệt đã sinh chứng từ nên cảnh báo rõ trước khi xoá. */
  const xoaPhieu = async (dn: DeNghi) => {
    // Chỉ xoá được khi chưa tạm ứng / thanh toán (phiếu công trường tự mua có ĐNTT theo đơn đặt hàng)
    const chan = await lyDoKhongXoaVi('supplyRequestId', dn.id, dn.soPhieu).catch(() => '');
    if (chan) return showError(chan, 'Không xoá được phiếu');
    const daDuyet = dn.status === 'approved';
    showConfirm({
      title: 'Xoá đề nghị vật tư',
      message: daDuyet
        ? (dn.tuMua
          ? `Phiếu ${dn.soPhieu} ĐÃ DUYỆT — công trường tự mua, đã lập đề nghị thanh toán ${(dn.soDNTT || []).join(', ')}. Xoá phiếu KHÔNG xoá các đề nghị thanh toán đó (xử lý riêng ở Thanh toán). Đầu mục WBS được mở lại để lập đề nghị mới. Vẫn xoá?`
          : `Phiếu ${dn.soPhieu} ĐÃ DUYỆT — đã xuất kho và có thể đã sinh đề nghị mua hàng / đặt hàng. Xoá phiếu KHÔNG hoàn lại tồn kho và không xoá các chứng từ đã sinh. Đầu mục WBS được mở lại để lập đề nghị mới. Vẫn xoá?`)
        : `Xoá phiếu ${dn.soPhieu}? Đầu mục WBS (nếu có) được mở lại để lập đề nghị mới. Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          if (laXuatXuong(dn) && !daDuyet && dn.status !== 'rejected') await traVePhieuCongTruong(dn, new Map(), 'phiếu đã xoá');
          await deleteDoc(doc(db, 'supplyRequests', dn.id));
          showSuccess(`Đã xoá phiếu ${dn.soPhieu}.`);
        } catch (err) {
          console.error('Lỗi xoá đề nghị:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  /** Số mã phải mua của phiếu đã duyệt mà chưa có trong ĐNMH nào — cùng cách đếm với màn Đề nghị mua hàng */
  const conChoLapDNMH = (d: DeNghi) =>
    d.status === 'approved'
      ? (d.items || []).filter(i => i.phaiMua > 0 && !daLapDNMH.has(`${d.projectCode}|${i.materialCode}`)).length
      : 0;

  /** Phiếu đang hiển thị: trong một dự án, hoặc toàn bộ ở trang tổng hợp */
  const dsLoc = useMemo(
    () => (cheDo === 'du_an' && duAnXem ? dsDeNghi.filter(d => d.projectCode === duAnXem) : dsDeNghi),
    [dsDeNghi, cheDo, duAnXem]
  );

  /** Thẻ dự án: mọi dự án đang chạy và cả dự án cũ còn phiếu */
  const theDuAn = useMemo<TheDuAn[]>(() => {
    const ten = new Map<string, string>();
    duAn.forEach(d => ten.set(d.code, d.name));
    dsDeNghi.forEach(d => { if (d.projectCode && !ten.has(d.projectCode)) ten.set(d.projectCode, d.projectName || ''); });
    return Array.from(ten.entries()).map(([code, name]) => {
      const ds = dsDeNghi.filter(d => d.projectCode === code);
      const choDuyet = ds.filter(d => dangChoDuyet(d.status)).length;
      const choLapDNMH = ds.filter(d => conChoLapDNMH(d) > 0).length;
      return {
        code, name, dangCho: choDuyet,
        chiSo: [
          { nhan: 'Phiếu', so: ds.length },
          { nhan: 'Chờ duyệt', so: choDuyet, mau: 'text-amber-600' },
          { nhan: 'Đã duyệt', so: ds.filter(d => d.status === 'approved').length, mau: 'text-emerald-600' },
          { nhan: 'Chờ lập ĐNMH', so: choLapDNMH, mau: 'text-indigo-600' },
        ],
      };
    });
  }, [duAn, dsDeNghi, daLapDNMH]);

  const duAnDangXem = duAnXem ? { code: duAnXem, name: theDuAn.find(t => t.code === duAnXem)?.name || '' } : null;

  /** Gom phiếu theo dự án để dễ kiểm soát khi có nhiều dự án cùng chạy */
  const nhomTheoDuAn = useMemo(() => {
    const m = new Map<string, { projectCode: string; projectName: string; ds: DeNghi[]; choDuyet: number }>();
    dsLoc.forEach(d => {
      const ma = d.projectCode || '(chưa gán dự án)';
      if (!m.has(ma)) m.set(ma, { projectCode: ma, projectName: d.projectName || '', ds: [], choDuyet: 0 });
      const g = m.get(ma)!;
      g.ds.push(d);
      if (dangChoDuyet(d.status)) g.choDuyet += 1;
    });
    return Array.from(m.values()).sort((a, b) => a.projectCode.localeCompare(b.projectCode));
  }, [dsLoc]);

  const thongKe = useMemo(() => ({
    choDuyet: dsLoc.filter(d => dangChoDuyet(d.status)).length,
    daDuyet: dsLoc.filter(d => d.status === 'approved').length,
    tuChoi: dsLoc.filter(d => d.status === 'rejected').length,
  }), [dsLoc]);

  /** BOM đã phát hành kèm tình trạng lập ĐNVT sau mốc phát hành */
  const thongBaoBom = useMemo(() => phatHanhBom
    .filter(b => !(cheDo === 'du_an' && duAnXem) || b.projectCode === duAnXem)
    .map(b => {
      const sau = dsDeNghi.filter(d => d.projectCode === b.projectCode && moc((d as any).createdAt) >= b.luc - 1000);
      // Mọi mã vật tư của BOM đã nằm trong một đề nghị chưa bị từ chối → đã lập đủ, không nhắc nữa
      // (không phụ thuộc thời điểm lập phiếu so với mốc phát hành BOM).
      const maDaLam = new Set<string>();
      dsDeNghi.forEach(d => {
        if (d.projectCode !== b.projectCode) return;
        if (String(d.status || '') === 'rejected') return;
        ((d.items || []) as any[]).forEach(i => {
          const ma = String(i?.materialCode || '').trim().toUpperCase();
          if (ma) maDaLam.add(ma);
        });
      });
      const dsMa = b.dsMa || [];
      // Vật tư còn phải đề nghị = BOM − đã ĐNVT (kể cả phiếu chờ duyệt); bỏ mục gia công ngoài (xưởng lập riêng)
      const dsDong = b.dsDong || [];
      const daDN = gomDaDNVT(dsDeNghi, b.projectCode);
      const demMa = new Map<string, number>();
      dsDong.forEach(r => demMa.set(r.ma, (demMa.get(r.ma) || 0) + 1));
      const conThieu = dsDong.filter(r => {
        if (r.gcn) return false;
        const da = timDaDNVT(daDN, r.ma, r.th, demMa.get(r.ma) === 1);
        return Math.round((r.sl - (da?.sl || 0)) * 1000) / 1000 > 0;
      });
      const duMa = dsDong.length > 0
        ? conThieu.length === 0
        : dsMa.length > 0 && dsMa.every(ma => maDaLam.has(ma));
      return { ...b, soDNVTSau: sau.length, canBoSung: conThieu.length, daLap: sau.length > 0 || duMa, duMa };
    }), [phatHanhBom, dsDeNghi, cheDo, duAnXem]);

  /** Chỉ nhắc những BOM mà vật tư CHƯA được đề nghị (chờ duyệt / đã duyệt) phủ hết */
  const thongBaoBomHien = useMemo(() => thongBaoBom.filter(b => !b.duMa), [thongBaoBom]);
  const lapTuBom = (code: string) => {
    if (!duAn.some(d => d.code === code)) return showError(`Dự án ${code} đã hoàn tất hoặc chưa khai báo.`, 'Không lập được');
    setShowForm(true); setMaDuAn(''); setDongVT([]); setCanhBao('');
    chonDuAn(code);
  };

  const moLapDeNghi = () => {
    setShowForm(true); setMaDuAn(''); setDongVT([]); setCanhBao('');
    // Đang ở trong một dự án thì chọn sẵn dự án đó
    if (cheDo === 'du_an' && duAnXem && duAn.some(d => d.code === duAnXem)) chonDuAn(duAnXem);
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Tiêu đề */}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Link2 className="text-indigo-600" size={24} /> Đề Nghị Vật Tư
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Lập tay theo BOM đã phát hành, đối chiếu tồn kho, tách phần cấp từ kho và phần phải mua
          </p>
        </div>
        {canCreate && (
          <button
            onClick={moLapDeNghi}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0"
          >
            <Plus size={16} /> Lập đề nghị
          </button>
        )}
      </div>

      <ThanhCheDo cheDo={cheDo} doiCheDo={c => { setCheDo(c); setDuAnXem(''); }}
        soDuAn={theDuAn.length} duAnDangXem={duAnDangXem} boChon={() => setDuAnXem('')} />

      {/* Đầu mục WBS công trường lập đề nghị ở Scope thi công (phân rã Vật tư / Nhân công / Gia công / Giao khoán).
          Màn này chỉ hiện ĐNVT của Xưởng và ĐNVT công trường chuyển Mua hàng xử lý — phiếu công trường tự mua theo dõi ở Scope. */}
      {/* Kỹ thuật đã xuất BOM tạm / BOM — Kế hoạch nắm để lập ĐNVT */}
      {thongBaoBomHien.length > 0 && (
        <div className="bg-white rounded-lg border border-indigo-200 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 bg-indigo-100 border-b border-indigo-200 flex items-center gap-2">
            <BellRing size={14} className="text-indigo-700" />
            <span className="text-[11px] font-black text-indigo-800 uppercase tracking-widest">Kỹ thuật đã phát hành BOM · căn cứ lập đề nghị vật tư</span>
            <span className="ml-auto text-[10px] font-black text-indigo-700">{thongBaoBomHien.filter(b => !b.daLap).length} chưa lập ĐNVT</span>
          </div>
          <div className="divide-y divide-slate-200">
            {thongBaoBomHien.map(b => (
              <div key={`${b.projectCode}-${b.loai}`} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex-1 min-w-0 text-xs flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{b.projectCode}</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${b.loai === 'chinh' ? 'bg-violet-100 text-violet-700' : 'bg-sky-100 text-sky-700'}`}>{b.loai === 'chinh' ? 'BOM chính' : 'BOM tạm'}</span>
                  <span className="text-slate-700"><b>{b.soMa}</b> mã vật tư</span>
                  {b.canBoSung > 0 && (
                    <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg" data-bom-can-bo-sung>
                      còn {b.canBoSung} mã cần bổ sung
                    </span>
                  )}
                  <span className="text-slate-500">phát hành {ngayGio(b.luc)}{b.boi ? ` · ${b.boi}` : ''}</span>
                  {b.loai === 'chinh' && <span className="text-[10px] text-slate-500">(đã ghi đè BOM tạm — lập ĐNVT cho phần chênh lệch)</span>}
                </div>
                {b.daLap ? (
                  <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-1 rounded-lg">
                    <CheckCircle2 size={11} /> Đã lập {b.soDNVTSau} ĐNVT sau phát hành
                  </span>
                ) : (
                  <div className="shrink-0 flex items-center gap-2">
                    <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-1 rounded-lg uppercase tracking-widest">Chưa lập ĐNVT</span>
                    {canCreate && (
                      <button onClick={() => lapTuBom(b.projectCode)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                        <Plus size={11} /> Lập ĐNVT
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}


      {cheDo === 'du_an' && !duAnXem ? (
        <LuoiDuAn ds={theDuAn} onChon={setDuAnXem}
          rong={<p className="text-sm text-slate-500">Chưa có dự án. Khai báo dự án ở Quản lý dự án trước.</p>} />
      ) : (<>
      {cheDo === 'tong_hop' && (
        <BangTongHopDuAn tieuDe="Tổng hợp đề nghị vật tư theo dự án"
          cot={['Phiếu', 'Chờ duyệt', 'Đã duyệt', 'Chờ lập ĐNMH']}
          ds={theDuAn.filter(t => (t.chiSo[0].so as number) > 0)}
          onChon={code => { setCheDo('du_an'); setDuAnXem(code); }} />
      )}

      {/* Tổng quan */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { nhan: 'Chờ duyệt', so: thongKe.choDuyet, mau: 'text-amber-600' },
          { nhan: 'Đã duyệt', so: thongKe.daDuyet, mau: 'text-emerald-600' },
          { nhan: 'Từ chối', so: thongKe.tuChoi, mau: 'text-rose-600' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-2xl font-black mt-1 ${x.mau}`}>{x.so}</div>
          </div>
        ))}
      </div>

      {/* Danh sách phiếu */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : dsLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <ClipboardList size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {duAnXem ? `Dự án ${duAnXem} chưa có đề nghị nào` : 'Chưa có đề nghị nào'}
            </p>
            <p className="text-xs text-slate-500 mt-1">Bấm "Lập đề nghị" để tạo phiếu đầu tiên.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {nhomTheoDuAn.map(nhom => (
              <div key={nhom.projectCode}>
                {/* Tiêu đề dự án */}
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <FolderKanban size={13} className="text-slate-500" />
                    <span className="text-[11px] font-black text-indigo-700">{nhom.projectCode}</span>
                    <span className="text-[11px] text-slate-600">{nhom.projectName}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest">
                    <span className="text-slate-500">{nhom.ds.length} phiếu</span>
                    {nhom.choDuyet > 0 && (
                      <span className="text-amber-700 bg-amber-100 px-2 py-0.5 rounded">{nhom.choDuyet} chờ duyệt</span>
                    )}
                  </div>
                </div>

                {nhom.ds.map(dn => {
                  const nhan = NHAN_TRANG_THAI[dn.status] || NHAN_TRANG_THAI.pending;
                  const soCapKho = dn.items?.filter(i => i.capTuKho > 0).length || 0;
                  const soPhaiMua = dn.items?.filter(i => i.phaiMua > 0).length || 0;
                  return (
                    <div key={dn.id} onClick={() => setChiTiet(dn)}
                      title="Bấm để xem chi tiết phiếu"
                      className="px-4 py-3 hover:bg-slate-100 transition-colors flex flex-col lg:flex-row lg:items-center gap-3 border-b border-slate-200 last:border-0 cursor-pointer">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-slate-800">{dn.soPhieu}</span>
                          <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${nhan.cls}`}>{nhan.text}</span>
                          <NhanCanGiao ngay={dn.ngayCanGiao} />
                          {(dn.status === 'cho_qlda' || dn.status === 'cho_ceo') && (
                            <span className="text-[10px] font-bold text-slate-500" title="Người đang được chờ duyệt">
                              → {dn.status === 'cho_qlda' ? 'Trưởng BP dự án' : 'CEO'}
                            </span>
                          )}
                          {dn.loaiDN && <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${dn.loaiDN === 'cong_truong_mua' ? 'bg-sky-100 text-sky-700' : 'bg-indigo-100 text-indigo-700'}`}>{TEN_LOAI_DN[dn.loaiDN]}</span>}
                          {laXuatXuong(dn) && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-teal-100 text-teal-700" data-nhan-xuat-xuong>{`Xin Kế hoạch cấp từ kho · công trường ${(dn as any).tuDNVTSo || ''}`}</span>}
                          {(dn as any).loai === 'bu_vat_tu' && <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-violet-100 text-violet-700" data-nhan-bu-vat-tu>{`ĐNVT bù · đã cho ${(dn as any).buTuDuAn || '?'} dùng (${(dn as any).tuPhieuXuat || ''})`}</span>}
                          {dn.tuMua && (dn.soDNTT || []).length > 0 && <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">{(dn.soDNTT || []).join(', ')}</span>}
                          {dn.tuMua && !(dn.soDNTT || []).length && (
                            ((dn as any).donHang || []).length
                              ? <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">{((dn as any).donHang || []).length} đơn · giao nhận {((dn as any).donHang || []).filter((d: any) => d.giaoNhan).length}/{((dn as any).donHang || []).length}</span>
                              : <span className="text-[10px] font-black text-sky-700 bg-sky-100 px-2 py-0.5 rounded-lg">Chờ đặt hàng</span>
                          )}
                          {dn.status === 'approved' && !dn.tuMua && soPhaiMua > 0 && (
                            conChoLapDNMH(dn) > 0 ? (
                              <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg uppercase tracking-widest"
                                title="Còn vật tư phải mua chưa nằm trong đề nghị mua hàng nào">
                                Chờ lập ĐNMH · {conChoLapDNMH(dn)} mã
                              </span>
                            ) : (
                              <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg uppercase tracking-widest">
                                Đã lập ĐNMH
                              </span>
                            )
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-1">
                          {dn.loaiDN === 'cong_truong_mua' ? (<>
                            {dn.items?.length || 0} dòng · <span className="text-sky-700 font-bold">công trường tự mua {tienVN(dn.tongTien || 0)} đ</span>
                          </>) : (<>
                            {dn.items?.length || 0} mã vật tư ·
                            <span className="text-emerald-700 font-bold"> {soCapKho} cấp từ kho</span> ·
                            <span className="text-amber-700 font-bold"> {soPhaiMua} phải mua</span>
                          </>)}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Người lập: {dn.createdByName || '—'}
                          {dn.qldaBoi && ` · Trưởng BP: ${dn.qldaBoi}`}
                          {dn.approvedByName && ` · Người duyệt: ${dn.approvedByName}`}
                        </div>
                      </div>

                      {xoaDuoc(dn) && (
                        <button onClick={e => { e.stopPropagation(); xoaPhieu(dn); }} title="Xoá phiếu"
                          className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer shrink-0">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      </>)}

      {khDuyet && <KeHoachDuyetCapKho dn={dsTatCa.find(d => d.id === khDuyet.id) || khDuyet} onClose={() => setKhDuyet(null)} />}

      {/* Chi tiết phiếu — xem vật tư và duyệt tại đây */}
      {chiTiet && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setChiTiet(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">{chiTiet.soPhieu}
                  {['wbs_cong_truong', 'wbs_mua_hang'].includes((chiTiet as any).nguon) && <span className="text-[10px] font-black normal-case tracking-normal text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-lg">Từ WBS công trường</span>}
                  {chiTiet.loaiDN && <span className={`text-[10px] font-black normal-case tracking-normal px-2 py-0.5 rounded-lg ${chiTiet.loaiDN === 'cong_truong_mua' ? 'bg-sky-100 text-sky-700' : 'bg-indigo-100 text-indigo-700'}`}>{TEN_LOAI_DN[chiTiet.loaiDN]}</span>}
                  {laXuatXuong(chiTiet) && <span className="text-[10px] font-black normal-case tracking-normal text-teal-700 bg-teal-100 px-2 py-0.5 rounded-lg">{`Xin Kế hoạch cấp từ kho · công trường ${(chiTiet as any).tuDNVTSo || ''}`}</span>}
                  {(chiTiet as any).loai === 'bu_vat_tu' && <span className="text-[10px] font-black normal-case tracking-normal text-violet-700 bg-violet-100 px-2 py-0.5 rounded-lg">{`ĐNVT bù · đã cho ${(chiTiet as any).buTuDuAn || '?'} dùng`}</span>}
                  {(chiTiet as any).nguon === 'thi_cong' && <span className="text-[10px] font-black normal-case tracking-normal text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg">Từ scope thi công</span>}
                  <NhanCanGiao ngay={chiTiet.ngayCanGiao} className="normal-case tracking-normal" />
                </h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  {chiTiet.projectCode} · {chiTiet.projectName} · người lập {chiTiet.createdByName || '—'}
                  {chiTiet.approvedByName && ` · người duyệt ${chiTiet.approvedByName}`}
                </p>
              </div>
              <button onClick={() => setChiTiet(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              {/* ĐNVT công trường: Trưởng BP dự án → CEO duyệt rồi mới chuyển Mua hàng / Thanh toán — khung duyệt dùng chung */}
              {chiTiet.loaiDN && (
                <ChiTietDNVTCongTruong dn={dsTatCa.find(d => d.id === chiTiet.id) || chiTiet} klWbs={klWbsMH} />
              )}

              {/* Chờ duyệt: duyệt ngay tại đây */}
              {chiTiet.status === 'pending' && (
                <div className="p-4 rounded-lg border border-amber-200 bg-amber-100">
                  <div className="text-xs font-black text-amber-800 uppercase tracking-widest mb-2">
                    Phiếu chờ duyệt
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    {[
                      ['Số mã vật tư', `${(chiTiet.items || []).length} mã`],
                      ['Cấp từ kho', `${(chiTiet.items || []).filter(i => i.capTuKho > 0).length} mã`],
                      ['Phải mua', `${(chiTiet.items || []).filter(i => i.phaiMua > 0).length} mã`],
                      ['Người lập', chiTiet.createdByName || '—'],
                      ['Ngày cần giao', chiTiet.ngayCanGiao ? ngayVN(chiTiet.ngayCanGiao) : '—'],
                    ].map(([nhan, giaTri], i) => (
                      <div key={i}>
                        <div className="text-[9px] font-black text-amber-700 uppercase tracking-widest">{nhan}</div>
                        <div className="text-xs font-bold text-amber-900 mt-0.5">{giaTri}</div>
                      </div>
                    ))}
                  </div>
                  {canApprove ? (
                    <div className="flex items-center gap-2 mt-3">
                      <button onClick={() => { duyet(chiTiet); setChiTiet(null); }}
                        className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                        <CheckCircle2 size={14} /> {laXuatXuong(chiTiet) ? 'Kế hoạch duyệt · đề nghị xuất kho' : 'Duyệt phiếu'}
                      </button>
                      <button onClick={() => { tuChoi(chiTiet); setChiTiet(null); }}
                        className="flex items-center gap-1.5 px-4 py-2 border border-amber-300 text-amber-800 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-amber-200 cursor-pointer">
                        <XCircle size={14} /> Từ chối
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-800 mt-2">Chờ người có quyền duyệt phiếu này.</p>
                  )}
                </div>
              )}

              {chiTiet.status === 'cho_xuat_kho' && (
                <div className="p-3 rounded-lg border border-teal-200 bg-teal-100 text-[11px] text-teal-800" data-cho-xuat-kho>
                  <b>Kế hoạch đã duyệt</b>{` bởi ${(chiTiet as any).keHoachDuyetBoi || chiTiet.approvedByName || '—'} — đã lập phiếu yêu cầu xuất: Giám đốc nhà máy duyệt, thủ kho lập phiếu xuất (Kho hàng › Xuất kho). `}
                  {(chiTiet.items || []).some((i: any) => (i.dungPhanGiu || []).length) && <span className="font-bold text-violet-800">{`Có dùng phần tồn giữ cho ${[...new Set((chiTiet.items || []).flatMap((i: any) => (i.dungPhanGiu || []).map((g: any) => g.projectCode)))].join(', ')} — kho xuất xong hệ thống lập ĐNVT bù.`}</span>}
                </div>
              )}
              {(chiTiet as any).ghiChu && ((chiTiet as any).loai === 'bu_vat_tu' || laXuatXuong(chiTiet)) && (
                <p className="text-[11px] text-slate-600">{(chiTiet as any).ghiChu}</p>
              )}
              {chiTiet.status === 'approved' && !chiTiet.loaiDN && (
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 text-[11px] text-emerald-800">
                  <b>Đã duyệt</b> bởi {chiTiet.approvedByName || '—'}. Phần cấp từ kho đã xuất;
                  phần phải mua chờ lập Đề Nghị Mua Hàng.
                </div>
              )}

              {chiTiet.loaiDN ? null : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      <th className="px-3 py-2 w-24">Mã vật tư</th>
                      <th className="px-3 py-2">Tên vật tư</th>
                      <ThThuongHieu className="px-3 py-2 w-28" />
                      <th className="px-3 py-2 w-24 text-right">SL theo BOM</th>
                      <th className="px-3 py-2 w-24 text-right">SL đặt hàng</th>
                      <th className="px-3 py-2 w-20 text-right" title="Tồn kho thật tại thời điểm xem phiếu">Tồn kho hiện tại</th>
                      <th className="px-3 py-2 w-24 text-right">Cấp từ kho</th>
                      <th className="px-3 py-2 w-20 text-right">Phải mua</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(chiTiet.items || []).map((i, k) => (
                      <tr key={k} className="border-b border-slate-200 last:border-0">
                        <td className="px-3 py-2 text-xs font-black text-slate-700">{i.materialCode}</td>
                        <td className="px-3 py-2 text-xs text-slate-600">{i.materialName}{(i as any).hangMuc && <div className="text-[10px] text-slate-400">Hạng mục {(i as any).hangMuc}</div>}
                          {i.moTaYC && <div className="text-[10px] text-slate-500 mt-0.5 whitespace-pre-line">{i.moTaYC}</div>}
                          <DsTepXem ds={i.tepDinhKem} nho className="mt-1" />
                        </td>
                        <TdThuongHieu dong={i as any} />
                        <td className="px-3 py-2 text-xs text-right text-slate-500">{i.slBom ? `${i.slBom} ${i.unit}` : '—'}</td>
                        <td className="px-3 py-2 text-xs text-right font-bold text-slate-700">{i.nhuCau} {i.unit}</td>
                        <td className={`px-3 py-2 text-xs text-right font-bold ${i.materialCode && tonLucXem(i) < (i.capTuKho || 0) ? 'text-rose-600' : 'text-slate-500'}`}
                          title={i.materialCode ? `Tồn hiện tại${i.tonKho !== tonLucXem(i) ? ` · lúc lập phiếu: ${hienTon(i.tonKho)}` : ''}` : undefined}>
                          {i.materialCode ? hienTon(tonLucXem(i)) : '—'}
                        </td>
                        <td className="px-3 py-2 text-xs text-right font-bold text-emerald-700">{i.capTuKho || '—'}</td>
                        <td className="px-3 py-2 text-xs text-right font-bold text-amber-700">{i.phaiMua || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              {xoaDuoc(chiTiet) && (
                <button onClick={() => { const x = chiTiet; setChiTiet(null); xoaPhieu(x); }}
                  className="mr-auto flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-rose-200 text-rose-600 text-sm font-black uppercase tracking-tight hover:bg-rose-100 cursor-pointer"><Trash2 size={14} /> Xoá phiếu</button>
              )}
              <button onClick={() => setChiTiet(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* Biểu mẫu lập đề nghị */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Lập đề nghị vật tư</h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Nhập tay theo BOM đã phát hành · số phiếu sinh theo mã dự án
                </p>
              </div>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Dự án *</label>
                  <select value={maDuAn} onChange={e => chonDuAn(e.target.value)} className={inputCls}>
                    <option value="">-- CHỌN DỰ ÁN --</option>
                    {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ngày cần giao *</label>
                  <input type="date" value={ngayCanGiao} min={homNayISO()} onChange={e => setNgayCanGiao(e.target.value)} className={inputCls} data-ngay-can-giao />
                  <p className="text-[10px] text-slate-400 mt-1">Đi theo phiếu sang ĐNMH, đơn đặt hàng NCC và kho nhận.</p>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Số phiếu</label>
                  <input value={soPhieu} readOnly placeholder="Chọn dự án để sinh số phiếu"
                    className={`${inputCls} font-black tracking-widest bg-slate-100`} />
                  <p className="text-[10px] text-slate-400 mt-1">Sinh theo mã dự án, tăng dần theo số phiếu đã lập.</p>
                </div>
              </div>

              {canhBao && (
                <div className="flex gap-2 p-3 rounded-lg bg-amber-100 border border-amber-200">
                  <AlertTriangle size={14} className="text-amber-700 shrink-0 mt-0.5" />
                  <span className="text-xs text-amber-800">{canhBao}</span>
                </div>
              )}

              {dangTinh && (
                <div className="flex items-center justify-center py-6 text-slate-400">
                  <Loader2 className="animate-spin mr-2" size={18} /> Đang chuẩn bị phiếu…
                </div>
              )}

              {/* BOM đã phát hành — căn cứ để người lập nhập tay */}
              {maDuAn && bomHT.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <ClipboardList size={13} className="text-slate-500" />
                      <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                        BOM đã phát hành ({bomCanLap.length} mã cần đề nghị) — đã trừ phần đã đề nghị, bấm dấu cộng để thêm vào phiếu
                      </span>
                    </div>
                    {(() => {
                      const daCo = new Set(dongVT.filter(d => d.materialCode).map(khoaDong));
                      const dayDu = bomHT.some(b => b.nhuCau > 0) && bomHT.filter(b => b.nhuCau > 0).every(b => daCo.has(b.khoa));
                      return (
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={dayDu} className="w-4 h-4 accent-indigo-600"
                            onChange={() => dayDu ? boTatCaBom() : themTatCaBom()} />
                          <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                            {dayDu ? 'Bỏ chọn hết' : 'Chọn hết'}
                          </span>
                        </label>
                      );
                    })()}
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <tbody>
                        {bomCanLap.map(b => (
                          <tr key={b.khoa} className="border-b border-slate-200 last:border-0">
                            <td className="px-3 py-1.5 text-[11px] font-black text-slate-600 w-24"><MaVatTuCopy ma={maVatTuHienThi(b.code)} iconSize={11} /></td>
                            <td className="px-3 py-1.5 text-[11px] text-slate-600">
                              {b.name}
                              {(b.brand || b.maThuongHieu) && <span className="ml-1 text-[10px] font-black text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-lg">{nhanThuongHieu(b.maThuongHieu, b.brand)}</span>}
                            </td>
                            <td className="px-3 py-1.5 text-[11px] text-slate-500 text-right w-44" data-bom-sl={b.khoa}>
                              {b.coTam
                                ? `BOM chính ${Math.round((b.slChinh || 0) * 100) / 100} · BOM tạm ${Math.round((b.slTam || 0) * 100) / 100} ${b.unit}`
                                : `định mức ${Math.round(b.dinhMuc * 100) / 100} ${b.unit} · ${b.soSP} sản phẩm`}
                              {b.daDN > 0 && <span className="block text-[10px] font-bold text-violet-700">đã đề nghị {Math.round(b.daDN * 100) / 100} {b.unit}</span>}
                            </td>
                            <td className={`px-3 py-1.5 text-[11px] text-right font-black w-48 ${b.nhuCau > 0 ? 'text-indigo-700' : b.duTam ? 'text-amber-700' : 'text-emerald-700'}`} data-bom-can={b.khoa}>
                              {b.nhuCau > 0
                                ? (b.coTam ? `cần thêm ${Math.round(b.nhuCau * 100) / 100} ${b.unit}` : `cần ${Math.round(b.nhuCau * 100) / 100} ${b.unit}`)
                                : b.duTam
                                  ? <>{`BOM tạm dư ${Math.round(b.duTam * 100) / 100} ${b.unit}`}<div className="text-[10px] font-bold">Không lập ĐNVT · nhập kho phần dư</div></>
                                  : 'Đủ theo BOM tạm · không lập ĐNVT'}
                            </td>
                            <td className="px-3 py-1.5 text-center w-14">
                              {b.nhuCau <= 0 ? <span className="text-[10px] text-slate-400">—</span> : (() => {
                                const daThem = dongVT.some(d => khoaDong(d) === b.khoa);
                                return (
                                  <button type="button" onClick={() => themTuBom(b)}
                                    title={daThem ? 'Cộng dồn vào dòng đã có' : 'Thêm vào phiếu đề nghị'}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${daThem
                                      ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                      : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
                                    {daThem ? <CheckCircle2 size={13} /> : <Plus size={13} />}
                                  </button>
                                );
                              })()}
                            </td>
                          </tr>
                        ))}
                        {bomCanLap.length === 0 && (
                          <tr><td className="px-3 py-4 text-center text-[11px] text-slate-500">Đã đề nghị đủ theo BOM — không còn vật tư nào cần lập thêm.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Bảng nhập tay */}
              {maDuAn && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      Dòng vật tư đề nghị ({dongVT.length})
                    </span>
                    <button type="button" onClick={themDong}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer">
                      <Plus size={12} /> Thêm dòng
                    </button>
                  </div>

                  {dongVT.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-lg py-8 text-center">
                      <p className="text-xs text-slate-500">Chưa có dòng nào. Bấm "Thêm dòng" và nhập theo BOM ở trên.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse min-w-[640px]">
                        <thead className="bg-slate-100 border-b border-slate-200">
                          <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                            <th className="px-3 py-2 w-56">Mã vật tư</th>
                            <th className="px-3 py-2">Tên · ĐVT</th>
                            <ThThuongHieu className="px-3 py-2 w-28" />
                            <th className="px-3 py-2 w-28 text-right">SL theo BOM</th>
                            <th className="px-3 py-2 w-32 text-right">SL đặt hàng</th>
                            <th className="px-3 py-2 w-20 text-right">Tồn</th>
                            <th className="px-3 py-2 w-24 text-right">Cấp kho</th>
                            <th className="px-3 py-2 w-24 text-right">Phải mua</th>
                            <th className="px-3 py-2 w-20 text-center" title="Mô tả yêu cầu, bản vẽ, hình ảnh của vật tư">Yêu cầu kèm</th>
                            <th className="px-3 py-2 w-12" />
                          </tr>
                        </thead>
                        <tbody>
                          {dongVT.map((d, i) => (
                            <React.Fragment key={i}>
                            <tr className="border-b border-slate-200 last:border-0">
                              <td className="px-2 py-1.5">
                                <OTimVatTu ds={dsTraCuu} value={d.materialCode} nho onChange={v => suaDong(i, { materialCode: v?.code || '' })} />
                              </td>
                              <td className="px-3 py-1.5 text-xs text-slate-600">
                                {d.materialName || '—'} {d.unit && <span className="text-slate-400">· {d.unit}</span>}
                              </td>
                              <td className="px-3 py-1.5 text-[11px] text-slate-600">
                                {d.materialCode ? (
                                  <div className="flex flex-col gap-1">
                                    <input value={d.maThuongHieu || ''} onChange={e => suaDong(i, { maThuongHieu: e.target.value })} placeholder="Mã TH" title="Mã thương hiệu — mã màu / mã hàng của hãng"
                                      className="w-full px-2 py-1 border border-slate-200 rounded-lg text-[11px] font-mono outline-none focus:border-indigo-600" />
                                    {d.maKho && <span className="text-[10px] font-mono text-slate-500">kho: {d.maKho}</span>}
                                  </div>
                                ) : '—'}
                              </td>
                              <td className="px-3 py-1.5 text-[11px] text-slate-600">
                                {d.materialCode ? (
                                  <input value={d.brand || ''} onChange={e => suaDong(i, { brand: e.target.value })} placeholder="Tên TH" title="Tên thương hiệu"
                                    className="w-full px-2 py-1 border border-slate-200 rounded-lg text-[11px] outline-none focus:border-indigo-600" />
                                ) : '—'}
                              </td>
                              <td className="px-3 py-1.5 text-xs text-right text-slate-500">
                                {d.materialCode ? (d.slBom > 0 ? `${d.slBom} ${d.unit}` : bomThamChieu.some(x => x.code === d.materialCode && x.coTam) ? 'Đủ theo BOM tạm' : 'Ngoài BOM') : '—'}
                              </td>
                              <td className="px-2 py-1.5">
                                <input type="number" min={0} step="0.01" value={d.nhuCau || ''}
                                  onChange={e => suaDong(i, { nhuCau: Number(e.target.value) })}
                                  className={`w-full px-2 py-1.5 border rounded-lg text-xs text-right outline-none focus:border-indigo-600 ${
                                    d.slBom > 0 && d.nhuCau !== d.slBom ? 'border-amber-400 bg-amber-100' : 'border-slate-200'
                                  }`} />
                                {d.slBom > 0 && d.nhuCau !== d.slBom && (
                                  <div className="text-[9px] font-bold text-amber-700 text-right mt-0.5">
                                    {d.nhuCau > d.slBom ? '+' : ''}{Math.round((d.nhuCau - d.slBom) * 100) / 100} so với BOM
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-1.5 text-xs text-right text-slate-500">{d.materialCode ? d.tonKho : '—'}</td>
                              <td className="px-3 py-1.5 text-xs text-right font-bold text-emerald-700">{d.capTuKho || '—'}</td>
                              <td className="px-3 py-1.5 text-xs text-right font-bold text-amber-700">{d.phaiMua || '—'}</td>
                              <td className="px-2 py-1.5 text-center">
                                {(() => {
                                  const so = (d.tepCho?.length || 0) + (d.tepDinhKem?.length || 0);
                                  const co = so > 0 || !!(d.moTaYC || '').trim();
                                  return (
                                    <button type="button" onClick={() => setMoYC(moYC === i ? null : i)} data-mo-yc={i}
                                      title="Mô tả yêu cầu, bản vẽ, hình ảnh"
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${co ? 'border-indigo-600 text-indigo-700 bg-indigo-100' : 'border-slate-200 text-slate-500 hover:bg-slate-100'}`}>
                                      <Paperclip size={12} />{so > 0 ? so : ''}
                                    </button>
                                  );
                                })()}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <button type="button" onClick={() => { xoaDong(i); setMoYC(null); }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer">
                                  <X size={13} />
                                </button>
                              </td>
                            </tr>
                            {moYC === i && (
                              <tr className="border-b border-slate-200 bg-slate-100" data-yc-dong={i}>
                                <td colSpan={11} className="px-3 py-2.5">
                                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Mô tả yêu cầu · quy cách · lưu ý</label>
                                      <textarea rows={2} value={d.moTaYC || ''} onChange={e => setDongVT(prev => prev.map((x, k) => k === i ? { ...x, moTaYC: e.target.value } : x))}
                                        placeholder="VD: Cắt theo bản vẽ đính kèm, cạnh dán chỉ 1mm cùng màu…" data-mo-ta-yc
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Bản vẽ · hình ảnh</label>
                                      <ChonTep ds={d.tepCho || []} nhom="ban_ve" nhomAnh="hinh_anh" moiLoai nhan="Thêm bản vẽ / ảnh" data={String(i)}
                                        onDoi={v => setDongVT(prev => prev.map((x, k) => k === i ? { ...x, tepCho: v } : x))} />
                                      <p className="text-[10px] text-slate-400 mt-1">Ảnh tự nén; PDF, Excel, bản vẽ ≤ 950 KB. Đi kèm vật tư sang Mua hàng và đơn đặt hàng NCC.</p>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {dongVT.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 mt-3">
                      <div className="p-3 rounded-lg bg-emerald-100 border border-emerald-200">
                        <div className="flex items-center gap-1.5 text-[10px] font-black text-emerald-700 uppercase tracking-widest">
                          <Warehouse size={12} /> Cấp từ kho
                        </div>
                        <div className="text-lg font-black text-emerald-800 mt-1">{dongVT.filter(i => i.capTuKho > 0).length} mã</div>
                      </div>
                      <div className="p-3 rounded-lg bg-amber-100 border border-amber-200">
                        <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-700 uppercase tracking-widest">
                          <ShoppingCart size={12} /> Phải mua thêm
                        </div>
                        <div className="text-lg font-black text-amber-800 mt-1">{dongVT.filter(i => i.phaiMua > 0).length} mã</div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer">
                Huỷ
              </button>
              <button onClick={luuDeNghi} disabled={dangTao || dongVT.length === 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                {dangTao && <Loader2 size={14} className="animate-spin" />} Gửi duyệt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SupplyRequestScreen;
