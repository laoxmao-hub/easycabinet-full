/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { haiCotThuongHieu, TdThuongHieu, ThThuongHieu } from '../components/CotThuongHieu';
import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { Building2, CheckCircle2, ClipboardList, Download, FileText, Loader2, MessageSquare, Plus, Search, Send, ShoppingCart, Trash2, Upload, X, XCircle } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { BangTongHopDuAn, LuoiDuAn, ThanhCheDo, type CheDoXem, type TheDuAn } from '../components/TheoDuAn';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { db } from '../lib/firebase';
import { taiTatCaVatTu } from '../lib/materialSources';
import MaVatTuCopy from '../components/MaVatTuCopy';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { timTheoMaTrongThongBao } from '../lib/moTheoThongBao';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { laChoBaoGia, laChoDuyetBG, theoDoiDauMuc, trangThaiDNMH } from '../lib/trangThaiMuaHang';
import type { HopDong } from '../lib/hopDong';
import { OTimVatTu } from '../components/OTimVatTu';
import { khoaVatTu, thuongHieuDong, timTonKho } from '../lib/thuongHieu';
import { khopTuKhoa } from '../lib/formatters';
import { MA_XUONG, TEN_XUONG, laPhieuGCN } from '../lib/giaCongNgoai';
import NhanCanGiao from '../components/NhanCanGiao';
import { DsTepXem } from '../components/TepDinhKem';
import { docTepChungTu, luuChungTu, xoaChungTu, type TepChungTu } from '../lib/chungTuKho';
import { chuanHoaChiPhi, giaTriNCC, giaTriPhieu, idMoi, MUC_VAT, VAT_MAC_DINH, vatCua, type ChiPhiKhac } from '../lib/giaTriDonMua';
import { giaoTreHon, ngaySomNhat, ngayVN } from '../lib/ngayCanGiao';
import { maVatTuHienThi } from '../lib/maVatTuHienThi';
import { useTonKhoVatTu } from '../lib/tonKhoVatTu';
import { CanhBaoVuotNS } from '../components/BangNganSachWBS';
import { useLienKet } from '../lib/lienKet';
import { giaTriDNMH, kiemTraVuot, useNganSachWBS } from '../lib/nganSachWBS';

/* ---------- Kiểu dữ liệu ---------- */

interface BaoGia {
  supplierCode: string;
  supplierName: string;
  donGia: number;
}

interface DongMua {
  materialCode: string;
  materialName: string;
  brand?: string;          // thương hiệu: theo phiếu đề nghị vật tư (BOM tạm / BOM chính), không có thì Danh Mục Vật Tư
  maVatTuNCC?: string;     // mã vật liệu theo nhà cung cấp (từ BOM → ĐNVT), đi tiếp sang RFQ và PO
  unit: string;
  quantity: number;        // khối lượng đặt hàng
  klBom?: number;          // khối lượng theo BOM
  klDeNghi?: number;       // khối lượng đã đề nghị từ phiếu vật tư
  soPhieuDN?: string;      // mã phiếu Đề Nghị Vật Tư tham chiếu
  ghiChu?: string;
  baoGia?: BaoGia[];        // các báo giá thu thập được
  chonNCC?: string;         // mã nhà cung cấp được chọn
  donGia?: number;          // đơn giá chốt
  daNhan?: number;          // số lượng đã về kho
  ngayCanGiao?: string;     // ngày cần giao theo phiếu Đề Nghị Vật Tư (YYYY-MM-DD)
  moTaYC?: string;          // mô tả yêu cầu từ ĐNVT
  tepDinhKem?: TepChungTu[]; // bản vẽ / hình ảnh từ ĐNVT
}

interface DonMua {
  id: string;
  soPhieu: string;
  soDonHang?: string;
  projectCode: string;
  projectName: string;
  items: DongMua[];
  status: 'pending' | 'approved' | 'rejected' | 'ordered' | 'received';
  duyetBoi?: string;
  duyetLuc?: any;
  lyDoTuChoi?: string;
  nguonPhieu?: string;
  rfqSoPhieu?: string;      // phiếu yêu cầu báo giá đã gửi
  rfqSoNCC?: number;        // số nhà cung cấp đã gửi tới
  ngayGiaoDuKien?: string;
  ngayCanGiao?: string;     // sớm nhất trong các dòng
  /** Thuế GTGT % theo nhà cung cấp; không có = phiếu cũ, không tính VAT */
  vatNCC?: Record<string, number>;
  /** Chi phí khác liên quan đơn hàng (vận chuyển, bốc xếp…), nhập tay, gán theo NCC */
  chiPhiKhac?: ChiPhiKhac[];
  /** File báo giá NCC gửi — chỉ lưu trữ để tra cứu, đơn giá nhập tay */
  fileBaoGia?: Array<TepChungTu & { supplierCode?: string; supplierName?: string }>;
  createdAt?: any;
  createdByName?: string;
}


const tien = (n: number) => (n || 0).toLocaleString('vi-VN');

const PurchaseRequestScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  const canEdit = roles.some(r => ['admin', 'mod_x2'].includes(r));
  /** Chỉ người có quyền duyệt mới cho phiếu đi tiếp sang bước báo giá */
  const quyen = useQuyen();
  const canApprove = quyen.duocDuyet('duyet_dnmh');
  const { tonCua } = useTonKhoVatTu();

  const [dsDon, setDsDon] = useState<DonMua[]>([]);
  /** Các khâu sau ĐNMH — để trạng thái phiếu và từng đầu mục đồng bộ: PO, hợp đồng NCC, đề nghị thanh toán */
  const [dsPO, setDsPO] = useState<any[]>([]);
  const [dsHD, setDsHD] = useState<HopDong[]>([]);
  const [dsTT, setDsTT] = useState<any[]>([]);
  useEffect(() => {
    const us = [
      onSnapshot(collection(db, 'purchaseOrders'), s => setDsPO(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(d => !laPhieuGCN(d))), () => {}),
      onSnapshot(collection(db, 'contracts'), s => setDsHD(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter((h: any) => h.loai === 'ncc')), () => {}),
      onSnapshot(collection(db, 'paymentRequests'), s => setDsTT(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {}),
    ];
    return () => us.forEach(u => u());
  }, []);
  const [loading, setLoading] = useState(true);
  const [ncc, setNcc] = useState<Array<{ code: string; name: string; email: string; phone: string; nhomHang: string; status?: string }>>([]);

  /** Bảng tổng hợp vật tư đã đề nghị cung cấp, hiện ngay trên màn chính */
  const [tongHop, setTongHop] = useState<Array<{
    projectCode: string; groupCode: string; materialCode: string; materialName: string;
    brand: string; unit: string; tonKho: number; phaiMua: number; soPhieuDN: string; phieuId: string; maVatTuNCC?: string;
    ngayCanGiao?: string;
  }>>([]);
  const [locDuAnTH, setLocDuAnTH] = useState('');
  // Quản lý theo từng dự án, kèm trang tổng hợp mọi dự án
  const [cheDo, setCheDo] = useState<CheDoXem>('du_an');
  const [duAnXem, setDuAnXem] = useState('');
  /** Dự án đang lọc: trong một dự án thì cố định, ở tổng hợp thì theo ô chọn */
  const locDuAn = cheDo === 'du_an' && duAnXem ? duAnXem : locDuAnTH;
  const [xemPhieu, setXemPhieu] = useState<any | null>(null);

  const [chiTiet, setChiTiet] = useState<DonMua | null>(null);
  const [dongSua, setDongSua] = useState<DongMua[]>([]);
  /** Ngày cần giao của phiếu đang mở: theo phiếu, không có thì sớm nhất trong các dòng */
  const canGiaoCT = chiTiet ? (chiTiet.ngayCanGiao || ngaySomNhat(dongSua.map(d => d.ngayCanGiao || ''))) : '';
  const [ngayGiao, setNgayGiao] = useState('');
  /** Ngày giao dự kiến riêng cho từng nhà cung cấp */
  const [ngayGiaoNCC, setNgayGiaoNCC] = useState<Record<string, string>>({});
  const [dangLuu, setDangLuu] = useState(false);
  /** File báo giá: chọn NCC trước khi tải (chỉ lưu trữ) */
  const [nccNhapFile, setNccNhapFile] = useState('');
  const [dangTaiBG, setDangTaiBG] = useState(false);
  /** VAT % theo NCC (null = phiếu cũ không tính VAT) và chi phí khác của phiếu đang mở */
  const [vatNCC, setVatNCC] = useState<Record<string, number> | null>({});
  const [chiPhi, setChiPhi] = useState<ChiPhiKhac[]>([]);

  // Biểu mẫu tạo đơn mua thủ công
  const [showTao, setShowTao] = useState(false);
  const [maDuAn, setMaDuAn] = useState('');
  const [soPhieuMoi, setSoPhieuMoi] = useState('');
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [danhMuc, setDanhMuc] = useState<Array<{ code: string; name: string; brand: string; unit: string }>>([]);
  /** Số liệu tham chiếu theo mã vật tư: khối lượng BOM và khối lượng đã đề nghị */
  const [thamChieu, setThamChieu] = useState<Record<string, { klBom: number; klDeNghi: number; unit: string; name: string }>>({});
  /** Danh sách vật tư đã đề nghị ở các phiếu Đề Nghị Vật Tư, để bấm thêm vào đơn */
  const [nguonDeNghi, setNguonDeNghi] = useState<Array<{
    projectCode: string; groupCode: string; materialCode: string; materialName: string;
    brand: string; unit: string; soPhieuDN: string; klBom: number; klDeNghi: number; maVatTuNCC?: string;
    /** Đơn giá dự kiến / NCC đề xuất ghi trên ĐNVT (phiếu vật tư xưởng) */
    donGiaDuKien?: number; nccDeXuat?: string; ghiChuDN?: string;
    ngayCanGiao?: string; moTaYC?: string; tepDinhKem?: TepChungTu[];
  }>>([]);
  const [dongMoi, setDongMoi] = useState<DongMua[]>([]);
  const [dangNap, setDangNap] = useState(false);

  // Phiếu yêu cầu báo giá
  const [showRFQ, setShowRFQ] = useState(false);
  const [rfqDuAn, setRfqDuAn] = useState('');
  const [rfqSoPhieu, setRfqSoPhieu] = useState('');
  const [rfqHanBaoGia, setRfqHanBaoGia] = useState('');
  const [rfqNCC, setRfqNCC] = useState<string[]>([]);
  const [rfqTimVT, setRfqTimVT] = useState('');
  const [rfqNhom, setRfqNhom] = useState('');
  const [rfqChon, setRfqChon] = useState<Record<string, number>>({});
  const [rfqEmail, setRfqEmail] = useState<Record<string, string>>({});
  const [rfqSdt, setRfqSdt] = useState<Record<string, string>>({});
  /** Nội dung Zalo hiện ra khi trình duyệt không cho chép tự động */
  const [noiDungZalo, setNoiDungZalo] = useState('');
  /** Vật tư lấy từ các phiếu Đề Nghị Vật Tư đã duyệt, kèm mã dự án và nhóm */
  const [dsVatTu, setDsVatTu] = useState<Array<{
    code: string; name: string; brand: string; unit: string; nhom: string;
    projectCode: string; soPhieuDN: string; klDeNghi: number; maVatTuNCC?: string;
  }>>([]);

  /* ---------- Nạp dữ liệu ---------- */
  useEffect(() => {
    const q = query(collection(db, 'purchaseRequests'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      // Phiếu gia công ngoài của xưởng có màn riêng (Sản xuất › Gia công ngoài)
      snap => { setDsDon(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(d => !laPhieuGCN(d))); setLoading(false); },
      err => { console.error('Lỗi tải đơn mua:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'suppliers'));
        setNcc(snap.docs.map(d => {
          const s = d.data() as any;
          return {
            code: s.supplierCode || d.id,
            name: s.name || '',
            email: s.email || '',
            phone: s.phone || '',
            nhomHang: s.nhomHang || '',
            status: s.status || 'active',
          };
        }));
      } catch (err) {
        console.error('Lỗi tải nhà cung cấp:', err);
      }
    })();
  }, []);

  /* ---------- Bảng vật tư đã đề nghị cung cấp ---------- */

  useEffect(() => {
    (async () => {
      try {
        const [dsMatNguon, dnSnap] = await Promise.all([
          taiTatCaVatTu(),
          getDocs(query(collection(db, 'supplyRequests'), where('status', '==', 'approved'))),
        ]);

        const theoMa = new Map<string, any>();
        const dsMat: any[] = [];
        dsMatNguon.forEach((m: any) => {
          const ma = String(m.code || '').toUpperCase();
          if (ma) { theoMa.set(ma, m); dsMat.push({ ...m, code: ma }); }
        });

        const rows: typeof tongHop = [];
        dnSnap.docs.forEach(d => {
          const r = d.data() as any;
          if (r.tuMua || r.loaiDN === 'cong_truong_mua') return; // công trường tự mua: đi thẳng Thanh toán
          (r.items || []).forEach((i: any) => {
            const ma = String(i.materialCode || '').toUpperCase();
            if (!ma || !i.phaiMua) return;
            const mat = theoMa.get(ma) || {};
            rows.push({
              projectCode: r.projectCode || '',
              groupCode: String(mat.category || '').trim() || '—',
              materialCode: ma,
              materialName: i.materialName || mat.name || '',
              // Mã thương hiệu (mã màu / mã hàng) đi kèm tên thương hiệu để Mua hàng đặt đúng hàng
              brand: thuongHieuDong(i, mat) || '—',
              maVatTuNCC: i.maVatTuNCC || '',
              unit: i.unit || mat.unit || '',
              // Tồn kho đọc tại thời điểm xem, không lấy số cũ trong phiếu
              tonKho: timTonKho(dsMat, i.brand || i.maThuongHieu ? i : { ...i, brand: mat.brand, maThuongHieu: mat.maThuongHieu }).ton,
              phaiMua: Math.round((Number(i.phaiMua) || 0) * 100) / 100,
              soPhieuDN: r.soPhieu || '',
              phieuId: d.id,
              ngayCanGiao: i.ngayCanGiao || r.ngayCanGiao || '',
            });
          });
        });
        setTongHop(rows.sort((a, b) => a.projectCode.localeCompare(b.projectCode) || a.materialCode.localeCompare(b.materialCode)));
      } catch (err) {
        console.error('Lỗi tải vật tư đã đề nghị:', err);
      }
    })();
  }, [dsDon]);

  /**
   * Vật tư đã nằm trong một phiếu ĐNMH nào đó, tra theo dự án + mã vật tư.
   * Dùng để đánh dấu trạng thái và loại khỏi phiếu lập mới, tránh đặt trùng.
   */
  const daLapDNMH = useMemo(() => {
    const m = new Map<string, string[]>();
    dsDon.filter(d => d.status !== 'rejected').forEach(d => {
      (d.items || []).forEach(i => {
        if (!i.materialCode) return;
        const khoa = `${d.projectCode}|${i.materialCode}`;
        const so = d.soDonHang || d.soPhieu;
        m.set(khoa, [...new Set([...(m.get(khoa) || []), so])]);
      });
    });
    return m;
  }, [dsDon]);

  /** Vật tư đã đề nghị nhưng chưa nằm trong phiếu ĐNMH nào — mới được chọn */
  const nguonKhaDung = useMemo(
    () => nguonDeNghi.filter(n => !daLapDNMH.has(`${n.projectCode}|${n.materialCode}`)),
    [nguonDeNghi, daLapDNMH]
  );

  /**
   * Hộp chi tiết giữ bản sao của phiếu, nên khi phiếu đổi ở kho dữ liệu
   * (duyệt, từ chối, phát hành) phải đồng bộ lại để nút mở khoá đúng lúc.
   */
  useEffect(() => {
    if (!chiTiet) return;
    const moi = dsDon.find(d => d.id === chiTiet.id);
    if (!moi) return;
    if (moi.status !== chiTiet.status || moi.duyetBoi !== chiTiet.duyetBoi) {
      setChiTiet(prev => prev ? { ...prev, status: moi.status, duyetBoi: moi.duyetBoi } : prev);
    }
  }, [dsDon, chiTiet]);

  const tongHopLoc = useMemo(
    () => tongHop.filter(t => !locDuAn || t.projectCode === locDuAn),
    [tongHop, locDuAn]
  );

  /** Mở phiếu Đề Nghị Vật Tư gốc để xem lại dữ liệu bước trước */
  const moPhieuGoc = async (phieuId: string) => {
    try {
      const snap = await getDocs(query(collection(db, 'supplyRequests'), where('status', '==', 'approved')));
      const d = snap.docs.find(x => x.id === phieuId);
      if (!d) return showError('Không tìm thấy phiếu đề nghị gốc.', 'Không tìm thấy');
      setXemPhieu({ id: d.id, ...(d.data() as any) });
    } catch (err) {
      console.error('Lỗi mở phiếu gốc:', err);
      showError('Không mở được phiếu gốc.');
    }
  };

  /* ---------- Tạo đơn mua thủ công ---------- */

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        // Dự án đã hoàn tất thì không nhận thêm đơn mua nên loại khỏi danh sách chọn
        setDuAn([
          ...snap.docs
            .map(d => d.data() as any)
            .filter(d => d.projectCode && !d.isCompleted)
            .map(d => ({ code: d.projectCode as string, name: d.projectName as string })),
          // Vật tư dùng chung xưởng: ĐNVT sinh từ phiếu đề nghị vật tư xưởng đã được CEO duyệt
          { code: MA_XUONG, name: TEN_XUONG },
        ]);
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  /**
   * Chọn dự án: sinh số phiếu, nạp danh mục vật tư,
   * và gom số liệu tham chiếu — khối lượng BOM và khối lượng đã đề nghị.
   */
  const chonDuAn = async (code: string) => {
    setMaDuAn(code);
    setDongMoi([]);
    setThamChieu({});
    setSoPhieuMoi('');
    if (!code) return;

    setDangNap(true);
    try {
      const [matSnap, bomSnap, dnSnap, daCoSnap, cfgSnap] = await Promise.all([
        taiTatCaVatTu(),
        getDocs(query(collection(db, 'materialBOM'), where('projectCode', '==', code))),
        getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', code))),
        getDocs(query(collection(db, 'purchaseRequests'), where('projectCode', '==', code))),
        getDocs(collection(db, 'projectConfigs')),
      ]);

      setSoPhieuMoi(`DNMH-${code}-${String(daCoSnap.docs.filter(d => !laPhieuGCN(d.data())).length + 1).padStart(3, '0')}`);
      const nhomTheoMa = new Map<string, { nhom: string; brand: string }>();
      setDanhMuc((matSnap as any[]).map(m => {
        const ma = String(m.code || '').toUpperCase();
        if (ma) nhomTheoMa.set(ma, { nhom: String(m.category || '').trim(), brand: thuongHieuDong(null, m) });
        return { code: ma, name: m.name || '', brand: thuongHieuDong(null, m), unit: m.unit || '' };
      }).filter(m => m.code).sort((a, b) => a.code.localeCompare(b.code)));

      // Số lượng sản phẩm, để quy định mức BOM ra khối lượng thật
      const cfg = cfgSnap.docs.find(d => (d.data() as any).projectCode === code);
      const soLuongSP = new Map<string, number>();
      if (cfg) {
        const modSnap = await getDocs(collection(db, 'projectConfigs', cfg.id, 'modules'));
        modSnap.docs.forEach(d => {
          const m = d.data() as any;
          if (m.moduleCode) soLuongSP.set(String(m.moduleCode).toUpperCase(), Number(m.quantity) || 0);
        });
      }

      const tc: Record<string, { klBom: number; klDeNghi: number; unit: string; name: string }> = {};
      bomSnap.docs.forEach(d => {
        const b = d.data() as any;
        const ma = String(b.materialCode || '').toUpperCase();
        if (!ma) return;
        const sl = soLuongSP.get(String(b.productCode || '').toUpperCase()) ?? 1;
        const can = (Number(b.norm) || 0) * sl;
        if (!tc[ma]) tc[ma] = { klBom: 0, klDeNghi: 0, unit: b.unit || '', name: b.materialName || '' };
        tc[ma].klBom += can;
      });

      // Khối lượng đã đề nghị mua từ các phiếu Đề Nghị Vật Tư đã duyệt
      dnSnap.docs.forEach(d => {
        const r = d.data() as any;
        if (r.status !== 'approved' || r.tuMua || r.loaiDN === 'cong_truong_mua') return;
        (r.items || []).forEach((i: any) => {
          const ma = String(i.materialCode || '').toUpperCase();
          if (!ma || !i.phaiMua) return;
          if (!tc[ma]) tc[ma] = { klBom: 0, klDeNghi: 0, unit: i.unit || '', name: i.materialName || '' };
          tc[ma].klDeNghi += Number(i.phaiMua) || 0;
        });
      });

      Object.keys(tc).forEach(k => {
        tc[k].klBom = Math.round(tc[k].klBom * 100) / 100;
        tc[k].klDeNghi = Math.round(tc[k].klDeNghi * 100) / 100;
      });
      setThamChieu(tc);

      // Dựng danh sách nguồn: mỗi dòng là một mã vật tư trong một phiếu đề nghị
      const nguon: typeof nguonDeNghi = [];
      dnSnap.docs.forEach(d => {
        const r = d.data() as any;
        if (r.status !== 'approved' || r.tuMua || r.loaiDN === 'cong_truong_mua') return;
        (r.items || []).forEach((i: any) => {
          const ma = String(i.materialCode || '').toUpperCase();
          if (!ma || !i.phaiMua) return;
          nguon.push({
            projectCode: code,
            groupCode: nhomTheoMa.get(ma)?.nhom || '—',
            materialCode: ma,
            materialName: i.materialName || '',
            // Thương hiệu (mã · tên) theo phiếu đề nghị (lấy từ BOM / phân rã), không có thì theo danh mục
            brand: thuongHieuDong(i) || nhomTheoMa.get(ma)?.brand || '',
            maVatTuNCC: i.maVatTuNCC || '',
            unit: i.unit || '',
            soPhieuDN: r.soPhieu || '',
            klBom: tc[ma]?.klBom || 0,
            klDeNghi: Math.round((Number(i.phaiMua) || 0) * 100) / 100,
            ...(i.donGiaDuKien ? { donGiaDuKien: Number(i.donGiaDuKien) || 0 } : {}),
            ...(i.ngayCanGiao || r.ngayCanGiao ? { ngayCanGiao: i.ngayCanGiao || r.ngayCanGiao } : {}),
            ...(i.nccDeXuat || i.ghiChu ? { nccDeXuat: i.nccDeXuat || '', ghiChuDN: i.ghiChu || '' } : {}),
            ...(i.moTaYC ? { moTaYC: String(i.moTaYC) } : {}),
            ...(i.tepDinhKem?.length ? { tepDinhKem: i.tepDinhKem } : {}),
          });
        });
      });
      setNguonDeNghi(nguon.sort((a, b) => a.materialCode.localeCompare(b.materialCode)));
      return nguon;
    } catch (err) {
      console.error('Lỗi chuẩn bị đơn mua:', err);
      showError('Không chuẩn bị được đơn. Vui lòng thử lại.');
    } finally {
      setDangNap(false);
    }
  };

  /** Gộp mô tả yêu cầu + bản vẽ / hình ảnh của nhiều phiếu ĐNVT cùng mã */
  const gopYC = (cu: { moTaYC?: string; tepDinhKem?: TepChungTu[] }, n: { moTaYC?: string; tepDinhKem?: TepChungTu[] }) => {
    const moTa = [...new Set([cu.moTaYC || '', n.moTaYC || ''].map(x => x.trim()).filter(Boolean))].join('\n');
    const tep = [...(cu.tepDinhKem || []), ...(n.tepDinhKem || []).filter(t => !(cu.tepDinhKem || []).some(x => x.id === t.id))];
    return { ...(moTa ? { moTaYC: moTa } : {}), ...(tep.length ? { tepDinhKem: tep } : {}) };
  };

  /** Thêm một dòng từ bảng vật tư đã đề nghị vào phiếu mua hàng */
  const themTuNguon = (n: typeof nguonDeNghi[number]) => {
    setDongMoi(prev => {
      // Cùng mã khác thương hiệu là hai dòng
      const daCo = prev.findIndex(d => khoaVatTu(d.materialCode, d.brand) === khoaVatTu(n.materialCode, n.brand));
      if (daCo >= 0) {
        // Mã đã có: cộng dồn khối lượng, ghi thêm số phiếu nguồn
        return prev.map((d, i) => i !== daCo ? d : {
          ...d,
          quantity: Math.round(((d.quantity || 0) + n.klDeNghi) * 100) / 100,
          soPhieuDN: [...new Set([...(d.soPhieuDN || '').split(', ').filter(Boolean), n.soPhieuDN])].join(', '),
          // Nhiều phiếu cùng mã: giữ ngày cần giao sớm nhất
          ngayCanGiao: ngaySomNhat([d.ngayCanGiao || '', n.ngayCanGiao || '']),
          ...gopYC(d, n),
        });
      }
      return [...prev, {
        materialCode: n.materialCode,
        materialName: n.materialName,
        brand: n.brand,
        maVatTuNCC: n.maVatTuNCC || '',
        unit: n.unit,
        quantity: n.klDeNghi,
        klBom: n.klBom,
        klDeNghi: n.klDeNghi,
        soPhieuDN: n.soPhieuDN,
        // Đơn giá dự kiến, NCC đề xuất mang từ phiếu đề nghị vật tư xưởng (nếu có)
        ...(n.donGiaDuKien ? { donGia: n.donGiaDuKien } : {}),
        ...(n.ngayCanGiao ? { ngayCanGiao: n.ngayCanGiao } : {}),
        ...gopYC({}, n),
        ghiChu: [n.nccDeXuat ? `NCC đề xuất: ${n.nccDeXuat}` : '', n.ghiChuDN || ''].filter(Boolean).join(' · '),
        baoGia: [],
        daNhan: 0,
      }];
    });
  };

  /**
   * Chỉ những vật tư đã được đề nghị cung cấp cho dự án này mới được chọn.
   * Gộp theo mã, cộng dồn khối lượng và nối các số phiếu tham chiếu.
   */
  const vatTuDaDeNghi = useMemo(() => {
    const gom = new Map<string, { code: string; khoa: string; name: string; brand: string; unit: string; klDeNghi: number; soPhieuDN: string[] }>();
    nguonDeNghi.forEach(n => {
      const k = khoaVatTu(n.materialCode, n.brand);
      const cu = gom.get(k);
      if (cu) {
        cu.klDeNghi = Math.round((cu.klDeNghi + n.klDeNghi) * 100) / 100;
        if (!cu.soPhieuDN.includes(n.soPhieuDN)) cu.soPhieuDN.push(n.soPhieuDN);
      } else {
        gom.set(k, {
          code: n.materialCode, khoa: k, name: n.materialName, brand: n.brand,
          unit: n.unit, klDeNghi: n.klDeNghi, soPhieuDN: [n.soPhieuDN],
        });
      }
    });
    return Array.from(gom.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [nguonDeNghi]);

  /** Thêm hết các mã trong bảng nguồn chưa có trong phiếu */
  const themTatCaNguon = () => {
    setDongMoi(prev => {
      const daCo = new Set(prev.filter(d => d.materialCode).map(d => khoaVatTu(d.materialCode, d.brand)));
      const gom = new Map<string, DongMua>();
      nguonDeNghi.forEach(n => {
        const k = khoaVatTu(n.materialCode, n.brand);
        if (daCo.has(k)) return;
        const cu = gom.get(k);
        if (cu) {
          cu.quantity = Math.round(((cu.quantity || 0) + n.klDeNghi) * 100) / 100;
          cu.klDeNghi = cu.quantity;
          cu.soPhieuDN = [...new Set([...(cu.soPhieuDN || '').split(', ').filter(Boolean), n.soPhieuDN])].join(', ');
          cu.ngayCanGiao = ngaySomNhat([cu.ngayCanGiao || '', n.ngayCanGiao || '']);
          Object.assign(cu, gopYC(cu, n));
        } else {
          gom.set(k, {
            materialCode: n.materialCode, materialName: n.materialName, brand: n.brand, maVatTuNCC: n.maVatTuNCC || '',
            unit: n.unit, quantity: n.klDeNghi, klBom: n.klBom, klDeNghi: n.klDeNghi,
            soPhieuDN: n.soPhieuDN, ghiChu: '', baoGia: [], daNhan: 0,
            ...(n.ngayCanGiao ? { ngayCanGiao: n.ngayCanGiao } : {}),
            ...gopYC({}, n),
          });
        }
      });
      return [...prev.filter(d => d.materialCode), ...Array.from(gom.values())];
    });
  };

  const boTatCaNguon = () => setDongMoi([]);

  const themDongMoi = () => setDongMoi(prev => [
    ...prev,
    { materialCode: '', materialName: '', brand: '', unit: '', quantity: 0, klBom: 0, klDeNghi: 0, soPhieuDN: '', ghiChu: '', baoGia: [], daNhan: 0 },
  ]);

  const xoaDongMoi = (i: number) => setDongMoi(prev => prev.filter((_, idx) => idx !== i));

  /** Chọn mã vật tư: điền tên, ĐVT, khối lượng BOM và khối lượng đã đề nghị */
  const suaDongMoi = (i: number, patch: Partial<DongMua>) => {
    setDongMoi(prev => prev.map((d, idx) => {
      if (idx !== i) return d;
      let moi = { ...d, ...patch };
      if (patch.materialCode !== undefined) {
        const dn = vatTuDaDeNghi.find(m => m.code === patch.materialCode && (patch.brand === undefined || m.brand === patch.brand));
        const tc = thamChieu[patch.materialCode || ''];
        moi = {
          ...moi,
          materialName: dn?.name || tc?.name || '',
          brand: dn?.brand || '',
          unit: dn?.unit || tc?.unit || '',
          klBom: tc?.klBom || 0,
          klDeNghi: dn?.klDeNghi || 0,
          soPhieuDN: dn ? dn.soPhieuDN.join(', ') : '',
          // Mặc định lấy khối lượng đã đề nghị
          quantity: dn?.klDeNghi || tc?.klBom || 0,
        };
      }
      return moi;
    }));
  };

  const luuDonMoi = async () => {
    if (!maDuAn) return showError('Vui lòng chọn dự án.', 'Thiếu thông tin');
    const hopLe = dongMoi.filter(d => d.materialCode && (d.quantity || 0) > 0);
    if (hopLe.length === 0) return showError('Chưa có dòng nào hợp lệ. Mỗi dòng cần chọn mã và nhập khối lượng đặt hàng.', 'Thiếu dữ liệu');
    const trung = hopLe.map(d => d.materialCode).filter((v, i, a) => a.indexOf(v) !== i);
    if (trung.length > 0) return showError(`Mã vật tư bị lặp: ${[...new Set(trung)].join(', ')}.`, 'Trùng mã');

    setDangLuu(true);
    try {
      const da = duAn.find(p => p.code === maDuAn);
      await addDoc(collection(db, 'purchaseRequests'), {
        soPhieu: soPhieuMoi || `DNMH-${maDuAn}-001`,
        projectCode: maDuAn,
        projectName: da?.name || '',
        items: hopLe,
        ngayCanGiao: ngaySomNhat(hopLe.map(d => d.ngayCanGiao || '')),
        status: 'pending',
        ...(rfqChoDon ? {
          rfqSoPhieu: rfqChoDon.soPhieu,
          rfqSoNCC: rfqChoDon.soNCC,
          rfqNgayGui: serverTimestamp(),
        } : {}),
        createdAt: serverTimestamp(),
        createdBy: user?.uid || '',
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess(
        `Đã tạo phiếu ${soPhieuMoi} với ${hopLe.length} mã vật tư.` +
        (rfqChoDon ? ` Đã gắn phiếu báo giá ${rfqChoDon.soPhieu}.` : '')
      );
      setShowTao(false);
      setMaDuAn('');
      setDongMoi([]);
      setRfqChoDon(null);
    } catch (err) {
      console.error('Lỗi tạo đơn mua:', err);
      showError('Không tạo được đơn. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /* ---------- Phiếu yêu cầu báo giá ---------- */

  /** Mở phiếu yêu cầu báo giá. Truyền đơn mua để điền sẵn vật tư của đơn đó. */
  const moRFQ = async (don?: DonMua) => {
    setShowRFQ(true);
    setRfqNCC([]); setRfqChon({}); setRfqTimVT(''); setRfqNhom('');
    setRfqDuAn(don?.projectCode || ''); setRfqHanBaoGia(''); setRfqEmail({}); setRfqSdt({}); setNoiDungZalo(''); setRfqDaTao(false); setRfqId(''); setRfqDonId(don?.id || '');
    try {
      const [matSnap, rfqSnap, dnSnap] = await Promise.all([
        taiTatCaVatTu(),
        getDocs(collection(db, 'rfqRequests')),
        getDocs(query(collection(db, 'supplyRequests'), where('status', '==', 'approved'))),
      ]);

      const ttTheoMa = new Map<string, { nhom: string; brand: string }>();
      (matSnap as any[]).forEach(m => {
        const ma = String(m.code || '').toUpperCase();
        if (ma) ttTheoMa.set(ma, { nhom: String(m.category || '').trim(), brand: thuongHieuDong(null, m) });
      });

      // Chỉ lấy vật tư đã được đề nghị, không lấy toàn bộ danh mục
      const nguon: typeof dsVatTu = [];
      dnSnap.docs.forEach(d => {
        const r = d.data() as any;
        if (r.tuMua || r.loaiDN === 'cong_truong_mua') return;
        (r.items || []).forEach((i: any) => {
          const ma = String(i.materialCode || '').toUpperCase();
          if (!ma || !i.phaiMua) return;
          nguon.push({
            code: ma,
            name: i.materialName || '',
            brand: thuongHieuDong(i) || ttTheoMa.get(ma)?.brand || '',
            maVatTuNCC: i.maVatTuNCC || '',
            unit: i.unit || '',
            nhom: ttTheoMa.get(ma)?.nhom || '—',
            projectCode: r.projectCode || '',
            soPhieuDN: r.soPhieu || '',
            klDeNghi: Math.round((Number(i.phaiMua) || 0) * 100) / 100,
          });
        });
      });
      if (don) {
        // Mở từ một đơn mua: chỉ lấy đúng vật tư của đơn và tick sẵn
        const tuDon = (don.items || []).map(i => ({
          code: i.materialCode,
          name: i.materialName || '',
          brand: i.brand || ttTheoMa.get(i.materialCode)?.brand || '',
          maVatTuNCC: i.maVatTuNCC || '',
          unit: i.unit || '',
          nhom: ttTheoMa.get(i.materialCode)?.nhom || '—',
          projectCode: don.projectCode,
          soPhieuDN: i.soPhieuDN || don.soPhieu || '',
          klDeNghi: i.quantity || 0,
        }));
        setDsVatTu(tuDon);
        const tick: Record<string, number> = {};
        tuDon.forEach(v => { tick[`${v.soPhieuDN}|${v.code}`] = v.klDeNghi; });
        setRfqChon(tick);
      } else {
        setDsVatTu(nguon.sort((a, b) => a.code.localeCompare(b.code)));
      }
      setRfqSoPhieu(`YCBG-${new Date().getFullYear()}-${String(rfqSnap.size + 1).padStart(3, '0')}`);
    } catch (err) {
      console.error('Lỗi mở phiếu báo giá:', err);
      showError('Không tải được dữ liệu vật tư đã đề nghị.');
    }
  };

  /** Danh sách nhóm vật tư, dùng cho bộ lọc */
  const nhomVatTu = useMemo(
    () => [...new Set(dsVatTu.map(v => v.nhom).filter(Boolean))].sort(),
    [dsVatTu]
  );

  const vatTuLoc = useMemo(() => {
    const tu = rfqTimVT.trim().toLowerCase();
    return dsVatTu.filter(v =>
      (!rfqNhom || v.nhom === rfqNhom) &&
      (!rfqDuAn || v.projectCode === rfqDuAn) &&
      khopTuKhoa([v.code, v.name, v.brand], tu)
    );
  }, [dsVatTu, rfqTimVT, rfqNhom, rfqDuAn]);

  const soVTChon = Object.keys(rfqChon).length;

  /**
   * Lọc nhà cung cấp theo nhóm hàng khai báo ở Quản Trị Hệ Thống → Nhà Cung Cấp.
   * Chỉ hiện đơn vị cung ứng đúng nhóm vật tư đang cần báo giá.
   */
  /** Các nhóm vật tư đang có trong phiếu, dùng để xổ nhà cung cấp theo nhóm */
  const nhomTrongPhieu = useMemo(() => {
    const nguon = soVTChon > 0
      ? dsVatTu.filter(v => rfqChon[`${v.soPhieuDN}|${v.code}`] !== undefined)
      : vatTuLoc;
    return [...new Set(nguon.map(v => v.nhom).filter(x => x && x !== '—'))].sort();
  }, [dsVatTu, rfqChon, vatTuLoc, soVTChon]);

  /** Nhà cung cấp xếp theo từng nhóm vật tư — một đơn vị có thể nằm ở nhiều nhóm */
  const nccTheoNhom = useMemo(() => {
    const dangDung = ncc.filter(n => (n as any).status !== 'inactive');
    return nhomTrongPhieu.map(nhom => ({
      nhom,
      ds: dangDung.filter(n =>
        String(n.nhomHang || '').split(',').map(x => x.trim()).includes(nhom)
      ),
    })).filter(g => g.ds.length > 0);
  }, [ncc, nhomTrongPhieu]);



  /** Xuất Excel: mỗi nhà cung cấp một sheet, gửi đi là điền đơn giá vào */
  /** Xuất Excel. Truyền mã nhà cung cấp để ra file riêng cho đơn vị đó. */
  const xuatExcelRFQ = (chiMotNCC?: string) => {
    if (soVTChon === 0) return showError('Chọn ít nhất một vật tư để yêu cầu báo giá.', 'Chưa chọn vật tư');
    const danhSach = chiMotNCC ? [chiMotNCC] : rfqNCC;
    if (danhSach.length === 0) return showError('Chọn ít nhất một nhà cung cấp.', 'Chưa chọn nhà cung cấp');

    const wb = XLSX.utils.book_new();
    const duAnChon = duAn.find(p => p.code === rfqDuAn);

    danhSach.forEach(maNCC => {
      const nhaCC = ncc.find(n => n.code === maNCC);
      const rows: any[][] = [
        ['PHIẾU YÊU CẦU BÁO GIÁ'],
        ['Số phiếu', rfqSoPhieu],
        ['Kính gửi', nhaCC?.name || maNCC],
        ...(rfqDuAn ? [['Dự án', `${rfqDuAn} — ${duAnChon?.name || ''}`]] : []),
        ...(rfqHanBaoGia ? [['Hạn báo giá', rfqHanBaoGia]] : []),
        ['Ngày lập', new Date().toLocaleDateString('vi-VN')],
        [],
        ['Đề nghị Quý công ty báo giá các hạng mục sau. Vui lòng điền cột Đơn giá và Thời gian giao hàng.'],
        [],
        ['STT', 'Mã dự án', 'Mã nhóm vật tư', 'Mã vật tư', 'Tên vật tư', 'Mã thương hiệu', 'Tên thương hiệu', 'ĐVT', 'Số lượng', 'Đơn giá', 'Thành tiền', 'Thời gian giao', 'Ghi chú'],
      ];

      Object.entries(rfqChon).forEach(([khoa, sl], i) => {
        const vt = dsVatTu.find(v => `${v.soPhieuDN}|${v.code}` === khoa);
        rows.push([i + 1, vt?.projectCode || '', vt?.nhom || '', vt?.code || khoa, vt?.name || '', haiCotThuongHieu(vt).ma, haiCotThuongHieu(vt).ten, vt?.unit || '', sl, '', '', '', '']);
      });

      rows.push([]);
      rows.push(['', '', '', '', '', '', '', '', '', 'Tổng cộng', '', '', '']);
      rows.push([]);
      rows.push(['Người lập', userProfile?.ten_that || user?.displayName || '', '', '', '', '', '', '', '', 'Đại diện nhà cung cấp', '', '', '']);

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = [
        { wch: 5 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 34 }, { wch: 16 }, { wch: 20 },
        { wch: 8 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 18 },
      ];
      // Tên sheet tối đa 31 ký tự
      XLSX.utils.book_append_sheet(wb, ws, (nhaCC?.name || maNCC).slice(0, 28));
    });

    XLSX.writeFile(wb, chiMotNCC ? `${rfqSoPhieu}-${chiMotNCC}.xlsx` : `${rfqSoPhieu}.xlsx`);
  };

  const [rfqDaTao, setRfqDaTao] = useState(false);
  const [rfqId, setRfqId] = useState('');
  /** Id đơn mua đã mở phiếu này, để ghi nhận đã gửi yêu cầu báo giá */
  const [rfqDonId, setRfqDonId] = useState('');
  /** Phiếu báo giá đã gửi khi đơn chưa được tạo — gắn vào đơn lúc bấm Tạo đơn */
  const [rfqChoDon, setRfqChoDon] = useState<{ soPhieu: string; soNCC: number } | null>(null);

  /** Hoàn tất: lưu phiếu, tự xuất Excel và mở phần gửi email */
  const hoanTatRFQ = async () => {
    if (soVTChon === 0) return showError('Chọn ít nhất một vật tư.', 'Chưa chọn vật tư');
    await luuRFQ(true);
    setRfqDaTao(true);
  };

  /** Mở ứng dụng email với nội dung soạn sẵn */
  /** Chuẩn hoá số điện thoại Việt Nam về dạng quốc tế cho liên kết Zalo */
  const chuanHoaSdt = (sdt: string) => {
    const so = String(sdt || '').replace(/[^0-9+]/g, '');
    if (so.startsWith('+84')) return so.slice(1);
    if (so.startsWith('84')) return so;
    if (so.startsWith('0')) return `84${so.slice(1)}`;
    return so;
  };

  /** Mở Zalo với tin nhắn soạn sẵn tóm tắt phiếu yêu cầu báo giá */
  const guiZalo = (maNCC: string) => {
    const nhaCC = ncc.find(n => n.code === maNCC);
    const sdt = chuanHoaSdt(rfqSdt[maNCC] ?? nhaCC?.phone ?? '');
    if (!sdt || sdt.length < 9) {
      return showError(
        'Chưa có số điện thoại hợp lệ cho nhà cung cấp này. Nhập vào ô bên cạnh hoặc bổ sung ở Quản Trị Hệ Thống → Nhà Cung Cấp.',
        'Thiếu số điện thoại'
      );
    }

    const duAnChon = duAn.find(p => p.code === rfqDuAn);
    const dong = Object.entries(rfqChon).slice(0, 8).map(([khoa, sl], i) => {
      const vt = dsVatTu.find(v => `${v.soPhieuDN}|${v.code}` === khoa);
      return `${i + 1}. ${maVatTuHienThi(vt?.code)} - ${vt?.name}${vt?.brand ? ` (${vt.brand})` : ''} - ${sl} ${vt?.unit}`;
    }).join('\n');
    const conLai = soVTChon > 8 ? `\n… và ${soVTChon - 8} mã khác trong file đính kèm.` : '';

    const noiDung =
      `Kính gửi ${nhaCC?.name || maNCC},\n\n` +
      `Chúng tôi gửi yêu cầu báo giá số ${rfqSoPhieu}` +
      `${duAnChon ? ` cho dự án ${rfqDuAn} - ${duAnChon.name}` : ''}.\n` +
      `${rfqHanBaoGia ? `Hạn nhận báo giá: ${rfqHanBaoGia}.\n` : ''}` +
      `\nDanh mục cần báo giá (${soVTChon} mã):\n${dong}${conLai}\n\n` +
      `File Excel chi tiết sẽ gửi qua email. Mong Quý công ty phản hồi sớm.\n\n` +
      `Trân trọng,\n${userProfile?.ten_that || user?.displayName || ''}`;

    // Chép nội dung để dán vào khung chat, rồi mở Zalo tới đúng số
    window.open(`https://zalo.me/${sdt}`, '_blank');
    const chep = navigator.clipboard?.writeText(noiDung);
    if (chep) {
      chep
        .then(() => showSuccess('Đã mở Zalo và chép sẵn nội dung. Dán vào khung chat để gửi.'))
        .catch(() => setNoiDungZalo(noiDung));
    } else {
      setNoiDungZalo(noiDung);
    }
  };

  const guiEmail = (maNCC: string) => {
    const nhaCC = ncc.find(n => n.code === maNCC);
    const diaChi = (rfqEmail[maNCC] ?? nhaCC?.email ?? '').trim();
    if (!diaChi) return showError('Chưa có địa chỉ email cho nhà cung cấp này. Nhập vào ô bên cạnh.', 'Thiếu email');

    const duAnChon = duAn.find(p => p.code === rfqDuAn);
    const dong = Object.entries(rfqChon).map(([khoa, sl], i) => {
      const vt = dsVatTu.find(v => `${v.soPhieuDN}|${v.code}` === khoa);
      return `${i + 1}. ${maVatTuHienThi(vt?.code)} - ${vt?.name}${vt?.brand ? ` (${vt.brand})` : ''} - ${sl} ${vt?.unit}`;
    }).join('\n');

    const tieuDe = `[${rfqSoPhieu}] Yêu cầu báo giá vật tư${rfqDuAn ? ` - Dự án ${rfqDuAn}` : ''}`;
    const noiDung =
      `Kính gửi ${nhaCC?.name || maNCC},\n\n` +
      `Chúng tôi gửi phiếu yêu cầu báo giá số ${rfqSoPhieu}` +
      `${duAnChon ? ` cho dự án ${rfqDuAn} - ${duAnChon.name}` : ''}.\n` +
      `${rfqHanBaoGia ? `Hạn nhận báo giá: ${rfqHanBaoGia}.\n` : ''}` +
      `\nDanh mục cần báo giá:\n${dong}\n\n` +
      `Chi tiết đầy đủ trong file Excel đính kèm. Vui lòng điền đơn giá và thời gian giao hàng.\n\n` +
      `Trân trọng,\n${userProfile?.ten_that || user?.displayName || ''}`;

    window.open(`mailto:${encodeURIComponent(diaChi)}?subject=${encodeURIComponent(tieuDe)}&body=${encodeURIComponent(noiDung)}`);

    // Ghi vết đã gửi cho đơn vị nào, để sau này tra lại
    if (rfqId) {
      updateDoc(doc(db, 'rfqRequests', rfqId), {
        suppliers: rfqNCC.map(m => ({
          code: m,
          name: ncc.find(n => n.code === m)?.name || m,
          email: rfqEmail[m] ?? ncc.find(n => n.code === m)?.email ?? '',
          daGui: m === maNCC ? true : undefined,
        })),
      }).catch(err => console.error('Lỗi ghi danh sách gửi:', err));
    }
  };

  /** Ghi nhận đã gửi phiếu đi: chốt danh sách nhà cung cấp và đánh dấu bước hoàn thành */
  const hoanTatGuiDi = async () => {
    if (rfqNCC.length === 0) {
      return showError('Chọn ít nhất một nhà cung cấp rồi mới ghi nhận đã gửi.', 'Chưa chọn nhà cung cấp');
    }
    setDangLuu(true);
    try {
      const dsNCC = rfqNCC.map(m => ({
        code: m,
        name: ncc.find(n => n.code === m)?.name || m,
        email: rfqEmail[m] ?? ncc.find(n => n.code === m)?.email ?? '',
      }));

      if (rfqId) {
        await updateDoc(doc(db, 'rfqRequests', rfqId), {
          suppliers: dsNCC,
          status: 'sent',
          ngayGui: serverTimestamp(),
          nguoiGui: userProfile?.ten_that || user?.displayName || '',
        });
      }
      // Đánh dấu đơn mua đã hoàn thành bước yêu cầu báo giá
      if (rfqDonId) {
        await updateDoc(doc(db, 'purchaseRequests', rfqDonId), {
          rfqSoPhieu: rfqSoPhieu,
          rfqNgayGui: serverTimestamp(),
          rfqSoNCC: dsNCC.length,
        });
        setChiTiet(prev => prev ? { ...prev, rfqSoPhieu, rfqSoNCC: dsNCC.length } as DonMua : prev);
      } else {
        // Gửi từ màn Tạo đơn: đơn chưa tồn tại nên giữ lại, gắn vào lúc Tạo đơn
        setRfqChoDon({ soPhieu: rfqSoPhieu, soNCC: dsNCC.length });
      }

      showSuccess(`Đã ghi nhận gửi ${rfqSoPhieu} tới ${dsNCC.length} nhà cung cấp.`);
      setShowRFQ(false);
      setRfqDaTao(false);
    } catch (err) {
      console.error('Lỗi ghi nhận gửi phiếu:', err);
      showError('Không ghi nhận được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const luuRFQ = async (imLang = false) => {
    if (soVTChon === 0) return showError('Chọn ít nhất một vật tư.', 'Chưa chọn vật tư');
    setDangLuu(true);
    try {
      const ref = await addDoc(collection(db, 'rfqRequests'), {
        soPhieu: rfqSoPhieu,
        projectCode: rfqDuAn || '',
        hanBaoGia: rfqHanBaoGia,
        suppliers: [],
        items: Object.entries(rfqChon).map(([khoa, sl]) => {
          const vt = dsVatTu.find(v => `${v.soPhieuDN}|${v.code}` === khoa);
          return {
            materialCode: vt?.code || khoa, materialName: vt?.name || '', unit: vt?.unit || '',
            nhom: vt?.nhom || '', projectCode: vt?.projectCode || '', soPhieuDN: vt?.soPhieuDN || '',
            quantity: sl,
          };
        }),
        status: 'sent',
        createdAt: serverTimestamp(),
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      setRfqId(ref.id);
      if (!imLang) { showSuccess(`Đã lưu phiếu ${rfqSoPhieu}.`); setShowRFQ(false); }
    } catch (err) {
      console.error('Lỗi lưu phiếu báo giá:', err);
      showError('Không lưu được phiếu. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /* ---------- Báo giá và phát hành đơn ---------- */
  // Liên kết sâu (Công việc của tôi / thông báo): mở đúng phiếu khi danh sách đã tải
  const [choMoId, setChoMoId] = useState('');
  const [choTbPR, setChoTbPR] = useState<{ t?: string; c?: string } | null>(null);
  useLienKet('purchase-request', ts => {
    if (ts.id) { setChoMoId(ts.id); return; }
    if (ts._tbTitle || ts._tbContent) setChoTbPR({ t: ts._tbTitle, c: ts._tbContent });
  });
  useEffect(() => {
    if (!choTbPR || !dsDon.length) return;
    const d = timTheoMaTrongThongBao(dsDon, choTbPR.t, choTbPR.c, x => [x.soPhieu, (x as any).soDNMH, (x as any).soDNVT, (x as any).dnmh?.soPhieu]);
    if (d) moChiTiet(d);
    setChoTbPR(null);
  }, [choTbPR, dsDon]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!choMoId) return;
    const d = dsDon.find(x => x.id === choMoId);
    if (d) { setChoMoId(''); moChiTiet(d); }
  }, [choMoId, dsDon]); // eslint-disable-line react-hooks/exhaustive-deps
  const moChiTiet = (d: DonMua) => {
    setChiTiet(d);
    setDongSua((d.items || []).map(i => ({ ...i, baoGia: i.baoGia || [] })));
    setNgayGiao(d.ngayGiaoDuKien || '');
    setNgayGiaoNCC((d as any).ngayGiaoNCC || {});
    setVatNCC(d.vatNCC || (['pending', 'approved'].includes(d.status) ? {} : null));
    setChiPhi((d.chiPhiKhac || []).map(chuanHoaChiPhi));
    setNccNhapFile('');
  };
  // Đến từ "Công việc của tôi": mở đúng phiếu ĐNMH
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('purchaseRequests');
  useEffect(() => {
    if (!moPhieuYC) return;
    const d = dsDon.find(x => x.id === moPhieuYC);
    if (d) { moChiTiet(d); xongMoPhieuYC(); }
  }, [moPhieuYC, dsDon, xongMoPhieuYC]);
  /** VAT, chi phí khác lưu cùng báo giá */
  const giaTriLuu = () => ({ vatNCC: vatNCC || {}, chiPhiKhac: chiPhi.map(c => ({ ...c, noiDung: c.noiDung.trim(), donViTinh: (c.donViTinh || '').trim(), soTien: Number(c.soTien) || 0, vat: Number(c.vat) || 0 })) });

  const themBaoGia = (idx: number, supplierCode: string) => {
    if (!supplierCode) return;
    setDongSua(prev => prev.map((d, i) => {
      if (i !== idx) return d;
      if ((d.baoGia || []).some(b => b.supplierCode === supplierCode)) return d;
      const nhaCC = ncc.find(n => n.code === supplierCode);
      return { ...d, baoGia: [...(d.baoGia || []), { supplierCode, supplierName: nhaCC?.name || supplierCode, donGia: 0 }] };
    }));
  };

  const suaGia = (idx: number, supplierCode: string, gia: number) => {
    setDongSua(prev => prev.map((d, i) => i !== idx ? d : {
      ...d,
      baoGia: (d.baoGia || []).map(b => b.supplierCode === supplierCode ? { ...b, donGia: gia } : b),
    }));
  };

  const chonNhaCC = (idx: number, supplierCode: string) => {
    setDongSua(prev => prev.map((d, i) => {
      if (i !== idx) return d;
      const bg = (d.baoGia || []).find(b => b.supplierCode === supplierCode);
      return { ...d, chonNCC: supplierCode, donGia: bg?.donGia || 0 };
    }));
  };

  /** File báo giá NCC: chỉ lưu trữ để tra cứu (PDF, ảnh, Excel…); đơn giá nhập tay ở bảng so sánh */
  const taiFileBaoGia = async (files: FileList) => {
    if (!chiTiet) return;
    setDangTaiBG(true);
    try {
      const { moi, loi } = await docTepChungTu(files, { nhom: 'bao_gia', moiLoai: true });
      if (loi.length) showError(loi.join('\n'), 'Có tệp không nhận');
      if (!moi.length) return;
      const nhaCC = ncc.find(n => n.code === nccNhapFile);
      const tep = await luuChungTu(moi, { maPhieu: chiTiet.soPhieu, projectCode: chiTiet.projectCode, nguoi: userProfile?.ten_that || user?.displayName || '' });
      const ds = [...(chiTiet.fileBaoGia || []), ...tep.map(t => ({ ...t, supplierCode: nccNhapFile, supplierName: nhaCC?.name || '' }))];
      await updateDoc(doc(db, 'purchaseRequests', chiTiet.id), { fileBaoGia: ds });
      setChiTiet(prev => prev ? { ...prev, fileBaoGia: ds } : prev);
      showSuccess(`Đã lưu ${tep.length} file báo giá${nhaCC ? ` của ${nhaCC.name}` : ''}. Nhập đơn giá ở bảng so sánh.`);
    } catch (err) {
      console.error('Lỗi lưu file báo giá:', err);
      showError('Không lưu được file báo giá. Vui lòng thử lại.');
    } finally {
      setDangTaiBG(false);
    }
  };
  const goFileBaoGia = (t: TepChungTu) => {
    if (!chiTiet) return;
    showConfirm({
      title: 'Gỡ file báo giá', message: `Gỡ "${t.ten}" khỏi phiếu ${chiTiet.soPhieu}?`, confirmLabel: 'Gỡ file',
      onConfirm: async () => {
        const ds = (chiTiet.fileBaoGia || []).filter(x => x.id !== t.id);
        await updateDoc(doc(db, 'purchaseRequests', chiTiet.id), { fileBaoGia: ds });
        await xoaChungTu([t]);
        setChiTiet(prev => prev ? { ...prev, fileBaoGia: ds } : prev);
      },
    });
  };

  /** Nhóm vật tư của một mã, lấy từ bảng tổng hợp hoặc danh mục */
  const nhomCuaMa = (ma: string) =>
    tongHop.find(t => t.materialCode === ma)?.groupCode ||
    nguonDeNghi.find(n => n.materialCode === ma)?.groupCode || '—';

  /**
   * Nhập giá tay cho một dòng: ghi thẳng vào báo giá của nhà cung cấp đang chọn
   * và chốt luôn nhà cung cấp đó, để phát hành đơn được ngay.
   */
  /** Bỏ một nhà cung cấp khỏi bảng so sánh: xoá báo giá và bỏ chốt nếu đang chọn */
  const xoaCotNCC = (supplierCode: string) => {
    const nhaCC = ncc.find(n => n.code === supplierCode);
    const soDongChot = dongSua.filter(d => d.chonNCC === supplierCode).length;
    const boCot = () => setDongSua(prev => prev.map(d => ({
      ...d,
      baoGia: (d.baoGia || []).filter(b => b.supplierCode !== supplierCode),
      ...(d.chonNCC === supplierCode ? { chonNCC: '', donGia: 0 } : {}),
    })));

    if (soDongChot > 0) {
      showConfirm({
        title: 'Bỏ nhà cung cấp khỏi bảng',
        message: `${nhaCC?.name || supplierCode} đang được chốt ở ${soDongChot} dòng. Bỏ cột sẽ xoá báo giá và huỷ chốt các dòng đó. Tiếp tục?`,
        onConfirm: async () => boCot(),
      });
      return;
    }
    boCot();
  };

  const nhapGiaTay = (idx: number, supplierCode: string, gia: number) => {
    setDongSua(prev => prev.map((d, i) => {
      if (i !== idx) return d;
      if (!supplierCode) return { ...d, chonNCC: '', donGia: 0 };
      const nhaCC = ncc.find(n => n.code === supplierCode);
      const conLai = (d.baoGia || []).filter(b => b.supplierCode !== supplierCode);
      return {
        ...d,
        baoGia: [...conLai, { supplierCode, supplierName: nhaCC?.name || supplierCode, donGia: gia }],
        chonNCC: supplierCode,
        donGia: gia,
      };
    }));
  };

  const luuBaoGia = async () => {
    if (!chiTiet) return;
    setDangLuu(true);
    try {
      await updateDoc(doc(db, 'purchaseRequests', chiTiet.id), { items: dongSua, ngayGiaoDuKien: ngayGiao, ngayGiaoNCC, ...giaTriLuu() });
      showSuccess('Đã lưu báo giá.');
      setChiTiet(null);
    } catch (err) {
      console.error('Lỗi lưu báo giá:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const phatHanhDon = async () => {
    if (!chiTiet) return;
    // Chỉ phát hành đơn khi mọi dòng đã có báo giá và đã chốt nhà cung cấp
    const chuaCoBaoGia = dongSua.filter(d => !(d.baoGia || []).some(b => b.donGia > 0));
    if (chuaCoBaoGia.length > 0) {
      return showError(
        `Còn ${chuaCoBaoGia.length} dòng chưa có báo giá nhà cung cấp: ${chuaCoBaoGia.slice(0, 3).map(d => d.materialCode).join(', ')}. ` +
        `Gửi yêu cầu báo giá hoặc nhập giá trước khi phát hành đơn.`,
        'Chưa có báo giá'
      );
    }
    const chuaChon = dongSua.filter(d => !d.chonNCC);
    if (chuaChon.length > 0) {
      return showError(`Còn ${chuaChon.length} dòng chưa chọn nhà cung cấp: ${chuaChon.slice(0, 3).map(d => d.materialCode).join(', ')}.`, 'Chưa chọn nhà cung cấp');
    }
    // Chi phí khác phải thuộc một NCC có trong đơn (đi vào đơn đặt hàng của NCC đó)
    const nccDaChot = new Set(dongSua.map(d => d.chonNCC));
    const cpLoi = chiPhi.filter(c => (Number(c.soTien) || 0) !== 0 && (!c.noiDung.trim() || !nccDaChot.has(c.supplierCode)));
    if (cpLoi.length) {
      return showError(`Có ${cpLoi.length} dòng chi phí khác chưa ghi nội dung hoặc chưa gán nhà cung cấp đã chốt trong đơn.`, 'Chi phí khác chưa đủ');
    }
    const gt = giaTriLuu();
    setDangLuu(true);
    try {
      // Tách thành đơn đặt hàng riêng cho từng nhà cung cấp
      const theoNCC = new Map<string, DongMua[]>();
      dongSua.forEach(d => {
        const ma = d.chonNCC || '';
        theoNCC.set(ma, [...(theoNCC.get(ma) || []), d]);
      });

      const daCo = await getDocs(query(collection(db, 'purchaseOrders'), where('projectCode', '==', chiTiet.projectCode)));
      let stt = daCo.size;
      const batch = writeBatch(db);
      const dsPO: string[] = [];

      theoNCC.forEach((dong, maNCC) => {
        stt += 1;
        const nhaCC = ncc.find(n => n.code === maNCC);
        const soPO = `PO-${chiTiet.projectCode}-${maNCC}-${String(stt).padStart(2, '0')}`;
        dsPO.push(soPO);
        batch.set(doc(collection(db, 'purchaseOrders')), {
          soPO,
          projectCode: chiTiet.projectCode,
          projectName: chiTiet.projectName,
          supplierCode: maNCC,
          supplierName: nhaCC?.name || maNCC,
          supplierEmail: nhaCC?.email || '',
          supplierPhone: nhaCC?.phone || '',
          items: dong.map(d => ({
            materialCode: d.materialCode, materialName: d.materialName, brand: d.brand || '', maVatTuNCC: d.maVatTuNCC || '',
            unit: d.unit, quantity: d.quantity, donGia: d.donGia || 0,
            thanhTien: (d.donGia || 0) * (d.quantity || 0), soPhieuDN: d.soPhieuDN || '',
            ...(d.ngayCanGiao ? { ngayCanGiao: d.ngayCanGiao } : {}),
            ...(d.moTaYC ? { moTaYC: d.moTaYC } : {}),
            ...(d.tepDinhKem?.length ? { tepDinhKem: d.tepDinhKem } : {}),
          })),
          // Giá trị: tiền hàng + chi phí khác + VAT; tongTien là số phải trả NCC
          vat: vatCua(gt.vatNCC, maNCC),
          chiPhiKhac: gt.chiPhiKhac.filter(c => c.supplierCode === maNCC && (Number(c.soTien) || 0) !== 0),
          ...(() => { const g = giaTriNCC(dong, gt.chiPhiKhac, gt.vatNCC, maNCC); return { tienHang: g.tienHang, tienChiPhi: g.tienChiPhi, tienVAT: g.tienVAT }; })(),
          fileBaoGia: (chiTiet.fileBaoGia || []).filter(f => !f.supplierCode || f.supplierCode === maNCC),
          ngayCanGiao: ngaySomNhat(dong.map(d => d.ngayCanGiao || '')) || chiTiet.ngayCanGiao || '',
          tongTien: giaTriNCC(dong, gt.chiPhiKhac, gt.vatNCC, maNCC).tong,
          ngayGiaoDuKien: ngayGiaoNCC[maNCC] || ngayGiao || '',
          nguonDNMH: chiTiet.soPhieu,
          status: 'issued',
          createdAt: serverTimestamp(),
          createdByName: userProfile?.ten_that || user?.displayName || '',
        });
      });

      batch.update(doc(db, 'purchaseRequests', chiTiet.id), {
        items: dongSua,
        ...gt,
        status: 'ordered',
        soDonHang: dsPO.join(', '),
        soPO: dsPO,
        ngayGiaoDuKien: ngayGiao,
        ngayGiaoNCC,
        ngayPhatHanh: serverTimestamp(),
        phatHanhBoi: userProfile?.ten_that || user?.displayName || '',
      });

      await batch.commit();
      showSuccess(
        `Đã phát hành ${dsPO.length} đơn đặt hàng cho ${dsPO.length} nhà cung cấp: ${dsPO.join(', ')}.`
      );
      setChiTiet(null);
    } catch (err) {
      console.error('Lỗi phát hành đơn:', err);
      showError('Không phát hành được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /** Xoá đơn mua. Đơn đã nhập kho thì không cho xoá vì tồn đã thay đổi. */
  /** Duyệt phiếu ĐNMH: cho phép sang bước yêu cầu báo giá */
  /** Duyệt từ trong màn báo giá: lưu giá đang nhập trước rồi mới duyệt */
  const duyetTrongPhieu = async () => {
    if (!chiTiet) return;
    setDangLuu(true);
    try {
      await updateDoc(doc(db, 'purchaseRequests', chiTiet.id), {
        items: dongSua, ngayGiaoDuKien: ngayGiao, ngayGiaoNCC, ...giaTriLuu(),
      });
      setChiTiet(prev => prev ? { ...prev, items: dongSua, ...giaTriLuu() } : prev);
      duyetPhieu({ ...chiTiet, items: dongSua, ...giaTriLuu() });
    } catch (err) {
      console.error('Lỗi lưu báo giá trước khi duyệt:', err);
      showError('Không lưu được báo giá. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  const nccTrongPhieu = (items: DongMua[]) =>
    new Set(items.map(i => i.chonNCC).filter(Boolean)).size;

  const duyetPhieu = (d: DonMua) => {
    const items = d.items || [];
    const thieuGia = items.filter(i => !i.donGia || !i.chonNCC).length;
    if (thieuGia > 0) {
      return showError(
        `Còn ${thieuGia} dòng chưa có đơn giá hoặc chưa chốt nhà cung cấp. Phiếu chưa hoàn chỉnh nên chưa duyệt được.`,
        'Phiếu chưa hoàn chỉnh'
      );
    }
    const tong = giaTriPhieu(items, d.chiPhiKhac, d.vatNCC || (['pending', 'approved'].includes(d.status) ? {} : null)).tong;
    showConfirm({
      title: 'Duyệt đề nghị mua hàng',
      message:
        `Duyệt phiếu ${d.soPhieu} — dự án ${d.projectCode}?\n` +
        `${items.length} mã vật tư · ${nccTrongPhieu(items)} nhà cung cấp · tổng thanh toán (gồm VAT, chi phí khác) ${tien(tong)} đ.\n` +
        `Ghi nhận phê duyệt của cấp quản lý cho phiếu này.` +
        (vuotNS.length ? `\n⚠ Vượt ngân sách BOQ: ${vuotNS.map(v => `${v.code === 'NHA_MAY' ? 'Nhà máy (tổng)' : v.code} vượt ${tien(v.vuot)} đ`).join('; ')}.` : ''),
      onConfirm: async () => {
        try {
          const nguoiDuyet = userProfile?.ten_that || user?.displayName || '';
          await updateDoc(doc(db, 'purchaseRequests', d.id), {
            // Phiếu đã phát hành thì giữ nguyên trạng thái, chỉ ghi nhận đã duyệt
            ...(d.status === 'pending' ? { status: 'approved' } : {}),
            ...(vuotNS.length ? { vuotNS } : {}),
            duyetBoi: nguoiDuyet,
            duyetLuc: serverTimestamp(),
          });

          // Mở khoá bước sau cho các đơn đặt hàng đã tách từ phiếu này
          try {
            const poSnap = await getDocs(query(collection(db, 'purchaseOrders'), where('nguonDNMH', '==', d.soPhieu)));
            if (!poSnap.empty) {
              const b = writeBatch(db);
              poSnap.docs.forEach(x => b.update(x.ref, { dnmhDuyetBoi: nguoiDuyet }));
              await b.commit();
            }
          } catch (err) {
            console.error('Lỗi cập nhật đơn đặt hàng:', err);
          }
          showSuccess(`Đã duyệt ĐNMH ${d.soPhieu}. Đơn đã chuyển sang bước Đơn Đặt Hàng NCC.`);
        } catch (err) {
          console.error('Lỗi duyệt phiếu:', err);
          showError('Không duyệt được. Vui lòng thử lại.');
        }
      },
    });
  };

  const tuChoiPhieu = (d: DonMua) => {
    showConfirm({
      title: 'Từ chối đề nghị mua hàng',
      message: `Từ chối phiếu ${d.soPhieu}? Phiếu giữ lại để tra cứu, các vật tư sẽ mở lại cho lần lập sau.`,
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'purchaseRequests', d.id), {
            ...(d.status === 'pending' ? { status: 'rejected' } : {}),
            duyetBoi: userProfile?.ten_that || user?.displayName || '',
            duyetLuc: serverTimestamp(),
            biTuChoi: true,
          });
          showSuccess(`Đã từ chối ${d.soPhieu}.`);
        } catch (err) {
          console.error('Lỗi từ chối phiếu:', err);
          showError('Không thực hiện được. Vui lòng thử lại.');
        }
      },
    });
  };

  const xoaDon = (d: DonMua) => {
    if (d.status === 'received') {
      return showError(
        `Đơn ${d.soDonHang || d.soPhieu} đã nhập kho nên không xoá được. Tồn kho và phiếu nhập đã ghi nhận — xoá đơn sẽ làm lệch sổ sách.`,
        'Không thể xoá'
      );
    }
    showConfirm({
      title: 'Xoá đề nghị mua hàng',
      message: d.status === 'ordered'
        ? `Đơn ${d.soDonHang || d.soPhieu} ĐÃ PHÁT HÀNH cho nhà cung cấp. Xoá đơn không huỷ được đơn đã gửi đi. Vẫn xoá?`
        : `Xoá đơn ${d.soPhieu}? Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'purchaseRequests', d.id));
          showSuccess(`Đã xoá đơn ${d.soDonHang || d.soPhieu}.`);
        } catch (err) {
          console.error('Lỗi xoá đơn mua:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  /** Phiếu đang hiển thị: trong một dự án, hoặc toàn bộ ở trang tổng hợp */
  const dsLoc = useMemo(
    () => (cheDo === 'du_an' && duAnXem ? dsDon.filter(d => d.projectCode === duAnXem) : dsDon),
    [dsDon, cheDo, duAnXem]
  );

  const thongKe = useMemo(() => ({
    // Phiếu duyệt sau khi phát hành vẫn giữ trạng thái 'ordered',
    // nên đếm theo dấu đã duyệt chứ không theo trạng thái
    choDuyet: dsLoc.filter(laChoDuyetBG).length,
    cho: dsLoc.filter(laChoBaoGia).length,
    daDat: dsLoc.filter(d => d.status === 'ordered' && d.duyetBoi).length,
    veKho: dsLoc.filter(d => d.status === 'received').length,
  }), [dsLoc]);

  /** Thẻ dự án: dự án đang chạy, dự án còn đơn mua hoặc còn vật tư chờ mua */
  const theDuAn = useMemo<TheDuAn[]>(() => {
    const ten = new Map<string, string>();
    duAn.forEach(d => ten.set(d.code, d.name));
    dsDon.forEach(d => { if (d.projectCode && !ten.has(d.projectCode)) ten.set(d.projectCode, (d as any).projectName || ''); });
    tongHop.forEach(t => { if (t.projectCode && !ten.has(t.projectCode)) ten.set(t.projectCode, ''); });
    return Array.from(ten.entries()).map(([code, name]) => {
      const ds = dsDon.filter(d => d.projectCode === code);
      const choBaoGia = ds.filter(laChoBaoGia).length;
      const choDuyetDon = ds.filter(laChoDuyetBG).length;
      const vtChuaLap = tongHop.filter(t => t.projectCode === code && !daLapDNMH.get(`${t.projectCode}|${t.materialCode}`)).length;
      return {
        code, name, dangCho: choBaoGia + choDuyetDon + vtChuaLap,
        chiSo: [
          { nhan: 'Phiếu ĐNMH', so: ds.length },
          { nhan: 'Vật tư chưa lập ĐNMH', so: vtChuaLap, mau: 'text-rose-600' },
          { nhan: 'Chờ báo giá', so: choBaoGia, mau: 'text-amber-600' },
          { nhan: 'Chờ duyệt báo giá', so: choDuyetDon, mau: 'text-orange-600' },
          { nhan: 'Đã đặt hàng', so: ds.filter(d => d.status === 'ordered' && d.duyetBoi).length, mau: 'text-indigo-600' },
          { nhan: 'Đã về kho', so: ds.filter(d => d.status === 'received').length, mau: 'text-emerald-600' },
        ],
      };
    });
  }, [duAn, dsDon, tongHop, daLapDNMH]);

  const duAnDangXem = duAnXem ? { code: duAnXem, name: theDuAn.find(t => t.code === duAnXem)?.name || '' } : null;

  /** Lập ĐNMH ngay từ một dòng vật tư của phiếu đề nghị vật tư: mở phiếu mới, chọn sẵn dự án và dòng đó */
  const lapDNMHTuDong = async (t: { projectCode: string; materialCode: string; soPhieuDN: string }) => {
    if (!duAn.some(d => d.code === t.projectCode)) {
      return showError(`Dự án ${t.projectCode} đã hoàn tất hoặc chưa khai báo nên không lập thêm ĐNMH được.`, 'Không lập được');
    }
    setShowTao(true); setMaDuAn(''); setDongMoi([]); setThamChieu({}); setSoPhieuMoi(''); setRfqChoDon(null);
    const nguon = await chonDuAn(t.projectCode);
    const dong = (nguon || []).filter(n => n.materialCode === t.materialCode && n.soPhieuDN === t.soPhieuDN);
    (dong.length ? dong : (nguon || []).filter(n => n.materialCode === t.materialCode)).forEach(themTuNguon);
  };

  const moTaoMoi = () => {
    setShowTao(true); setMaDuAn(''); setDongMoi([]); setThamChieu({}); setSoPhieuMoi(''); setRfqChoDon(null);
    // Đang ở trong một dự án thì chọn sẵn dự án đó
    if (cheDo === 'du_an' && duAnXem && duAn.some(d => d.code === duAnXem)) chonDuAn(duAnXem);
  };

  const tongTien = (items: DongMua[]) =>
    items.reduce((a, b) => a + (b.donGia || 0) * (b.quantity || 0), 0);
  /** Tổng thanh toán của một phiếu (hàng + chi phí khác + VAT) */
  const tongThanhToan = (d: DonMua) =>
    giaTriPhieu(d.items || [], d.chiPhiKhac, d.vatNCC || (['pending', 'approved'].includes(d.status) ? {} : null)).tong;
  /** Phiếu đang mở */
  const gtCT = giaTriPhieu(dongSua, chiPhi, vatNCC);
  /** Ngân sách BOQ: dòng từ ĐNVT công trường kiểm theo mục WBS, còn lại theo tổng ngân sách Nhà máy (giá trước VAT) */
  const { kq: nsKq, dnvt: nsDnvt } = useNganSachWBS(chiTiet?.projectCode);
  const vuotNS = useMemo(() => (chiTiet && nsKq
    ? kiemTraVuot(nsKq, { ...giaTriDNMH(chiTiet.projectCode, nsKq, { ...chiTiet, items: dongSua }, nsDnvt), boQua: chiTiet.id })
    : []), [chiTiet, nsKq, nsDnvt, dongSua]);

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <ShoppingCart className="text-indigo-600" size={24} /> Đề Nghị Mua Hàng
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gom nhu cầu, so sánh báo giá, phát hành đơn và theo dõi trạng thái đơn — kho xác nhận nhận hàng
          </p>
        </div>
        {canEdit && (
          <div className="flex items-center gap-2 shrink-0">
          <button onClick={moTaoMoi}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0">
            <Plus size={16} /> Tạo mới
          </button>
          </div>
        )}
      </div>

      <ThanhCheDo cheDo={cheDo} doiCheDo={c => { setCheDo(c); setDuAnXem(''); }}
        soDuAn={theDuAn.length} duAnDangXem={duAnDangXem} boChon={() => setDuAnXem('')} />

      {cheDo === 'du_an' && !duAnXem ? (
        <LuoiDuAn ds={theDuAn} onChon={setDuAnXem}
          rong={<p className="text-sm text-slate-500">Chưa có dự án. Khai báo dự án ở Quản lý dự án trước.</p>} />
      ) : (<>
      {cheDo === 'tong_hop' && (
        <BangTongHopDuAn tieuDe="Tổng hợp mua hàng theo dự án"
          cot={['Phiếu ĐNMH', 'VT chưa lập ĐNMH', 'Chờ báo giá', 'Chờ duyệt báo giá', 'Đã đặt hàng', 'Đã về kho']}
          ds={theDuAn.filter(t => t.chiSo.some(c => (c.so as number) > 0))}
          onChon={code => { setCheDo('du_an'); setDuAnXem(code); }} />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { nhan: 'Bước 1 · Chờ báo giá', so: thongKe.cho, mau: 'text-amber-600' },
          { nhan: 'Bước 2 · Chờ duyệt báo giá', so: thongKe.choDuyet, mau: 'text-orange-600' },
          { nhan: 'Đã đặt hàng', so: thongKe.daDat, mau: 'text-indigo-600' },
          { nhan: 'Đã về kho', so: thongKe.veKho, mau: 'text-emerald-600' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-2xl font-black mt-1 ${x.mau}`}>{x.so}</div>
          </div>
        ))}
      </div>

      {/* Vật tư đã đề nghị cung cấp — dữ liệu từ bước trước */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-100 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList size={14} className="text-slate-500" />
            <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
              Vật tư đã đề nghị cung cấp ({tongHopLoc.length} dòng)
            </span>
          </div>
          {cheDo === 'tong_hop' && (
          <select value={locDuAnTH} onChange={e => setLocDuAnTH(e.target.value)}
            className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600">
            <option value="">Tất cả dự án</option>
            {[...new Set(tongHop.map(t => t.projectCode))].map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          )}
        </div>

        {tongHopLoc.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            Chưa có vật tư nào cần mua. Duyệt phiếu ở Đề Nghị Vật Tư để dữ liệu hiện tại đây.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1000px]">
              <thead className="bg-white border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-3 w-28">Mã dự án</th>
                  <th className="px-4 py-3 w-28">Mã nhóm SP</th>
                  <th className="px-4 py-3 w-24">Mã sản phẩm</th>
                  <th className="px-4 py-3">Tên sản phẩm</th>
                  <ThThuongHieu className="px-4 py-3 w-28" />
                  <th className="px-4 py-3 w-16 text-center">ĐVT</th>
                  <th className="px-4 py-3 w-24 text-right">Tồn kho</th>
                  <th className="px-4 py-3 w-24 text-right">Phải mua</th>
                  <th className="px-4 py-3 w-40">Số ĐNCC</th>
                  <th className="px-4 py-3 w-36">Ngày cần giao</th>
                  <th className="px-4 py-3 w-56">Trạng thái mua hàng</th>
                </tr>
              </thead>
              <tbody>
                {tongHopLoc.map((t, i) => (
                  <tr key={`${t.soPhieuDN}-${t.materialCode}-${i}`}
                    className="border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors">
                    <td className="px-4 py-2.5 text-[11px] font-black text-indigo-700">{t.projectCode}</td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-600">{t.groupCode}</td>
                    <td className="px-4 py-2.5 text-[11px] font-black text-slate-700"><MaVatTuCopy ma={maVatTuHienThi(t.materialCode)} iconSize={11} /></td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{t.materialName}</td>
                    <TdThuongHieu dong={t} className="px-4 py-2.5 text-[11px] text-slate-600" />
                    <td className="px-4 py-2.5 text-[11px] text-center text-slate-500">{t.unit}</td>
                    <td className={`px-4 py-2.5 text-xs text-right font-bold ${tonCua(t.materialCode) > 0 ? 'text-slate-700' : 'text-rose-600'}`}>
                      {tonCua(t.materialCode)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-right font-bold text-amber-700">{t.phaiMua}</td>
                    <td className="px-4 py-2.5">
                      <button onClick={() => moPhieuGoc(t.phieuId)}
                        title="Mở phiếu đề nghị vật tư gốc"
                        className="flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer">
                        <ClipboardList size={11} /> {t.soPhieuDN}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      {t.ngayCanGiao ? <NhanCanGiao ngay={t.ngayCanGiao} /> : <span className="text-[10px] text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      {(() => {
                        const so = daLapDNMH.get(`${t.projectCode}|${t.materialCode}`);
                        const td = so ? theoDoiDauMuc(t.projectCode, t.materialCode, dsDon, dsPO, dsHD, dsTT) : null;
                        return so && td ? (
                          <div className="space-y-1" title={`Đã có trong ${so.join(', ')}`}>
                            <span className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-1 rounded-lg whitespace-nowrap ${td.tt.cls}`}>
                              {td.tt.buoc === 6 && <CheckCircle2 size={11} />} {td.tt.text}
                            </span>
                            <div className="text-[10px] text-slate-500 leading-snug">
                              {td.soDNMH}{td.soPO ? ` → ${td.soPO}` : ''}
                              {td.slDat ? <span> · nhận {td.slNhan}/{td.slDat}</span> : null}
                            </div>
                            {td.soPO && (
                              <div className="text-[10px] leading-snug">
                                <span className={td.hopDong ? 'text-indigo-700' : 'text-rose-600'}>{td.hopDong ? `HĐ ${td.hopDong}${td.nguyenTac ? ' (NT)' : ''}` : 'Chưa có HĐ'}</span>
                                <span className={td.ptTT ? 'text-emerald-700' : 'text-slate-400'}> · TT {td.ptTT || 0}%</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-1 rounded-lg uppercase tracking-widest whitespace-nowrap">
                              Chưa lập ĐNMH
                            </span>
                            {canEdit && (
                              <button onClick={() => lapDNMHTuDong(t)} title={`Lập đề nghị mua hàng cho ${t.materialCode} theo ${t.soPhieuDN}`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer whitespace-nowrap">
                                <Plus size={11} /> Lập ĐNMH
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : dsLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <ShoppingCart size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {duAnXem ? `Dự án ${duAnXem} chưa có đơn mua nào` : 'Chưa có đơn mua nào'}
            </p>
            <p className="text-xs text-slate-500 mt-1">Duyệt đề nghị vật tư hoặc bấm "Gom đề nghị" để tạo đơn.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dsLoc.map(d => {
              const n = trangThaiDNMH(d, dsPO);
              const soMa = d.items?.length || 0;
              const tong = tongThanhToan(d);
              return (
                <div key={d.id} onClick={() => moChiTiet(d)}
                  title="Bấm để xem chi tiết phiếu"
                  className="p-4 hover:bg-slate-100 transition-colors flex flex-col lg:flex-row lg:items-center gap-3 cursor-pointer">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-slate-800">{d.soDonHang || d.soPhieu}</span>
                      <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{d.projectCode}</span>
                      <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${n.cls}`}>{n.text}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {soMa} mã vật tư
                      {tong > 0 && <span className="font-bold text-slate-700"> · {tien(tong)} đ</span>}
                      {n.phu && <span className={n.buoc === 1 ? 'text-amber-700 font-bold' : 'text-slate-600 font-bold'}> · {n.phu}</span>}
                      {d.duyetBoi && !(d as any).biTuChoi && <span className="text-emerald-700"> · duyệt bởi {d.duyetBoi}</span>}
                      {d.ngayGiaoDuKien && <span className={giaoTreHon(d.ngayGiaoDuKien, d.ngayCanGiao) ? 'text-rose-600 font-bold' : ''}> · giao dự kiến {ngayVN(d.ngayGiaoDuKien)}</span>}
                    </div>
                    {(d.ngayCanGiao || ngaySomNhat((d.items || []).map(x => x.ngayCanGiao || ''))) && d.status !== 'received' && (
                      <div className="mt-1"><NhanCanGiao ngay={d.ngayCanGiao || ngaySomNhat((d.items || []).map(x => x.ngayCanGiao || ''))} /></div>
                    )}
                    {d.nguonPhieu && (
                      <div className="text-[10px] text-slate-400 mt-1">Gom từ: {d.nguonPhieu}</div>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-2 shrink-0">
                      {d.status !== 'received' && (
                        <button onClick={e => { e.stopPropagation(); moChiTiet(d); }}
                          className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 text-slate-600 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-slate-100 transition-colors cursor-pointer">
                          <ClipboardList size={14} /> {d.status === 'pending' || d.status === 'approved' ? 'Báo giá' : 'Xem phiếu'}
                        </button>
                      )}
                      {d.status === 'received' && (
                        <span className="flex items-center gap-1.5 text-[11px] font-black text-emerald-700 uppercase tracking-tight">
                          <CheckCircle2 size={14} /> Đã nhập kho
                        </span>
                      )}
                      {roles.includes('admin') && d.status !== 'received' && (
                        <button onClick={e => { e.stopPropagation(); xoaDon(d); }} title="Xoá đơn"
                          className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      </>)}

      {/* Xem phiếu Đề Nghị Vật Tư gốc */}
      {xemPhieu && (
        <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setXemPhieu(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">{xemPhieu.soPhieu}</h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Đề nghị vật tư · {xemPhieu.projectCode} · người lập {xemPhieu.createdByName || '—'}
                  {xemPhieu.approvedByName && ` · duyệt bởi ${xemPhieu.approvedByName}`}
                </p>
              </div>
              <button onClick={() => setXemPhieu(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5">
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      <th className="px-3 py-2">Mã vật tư</th>
                      <th className="px-3 py-2">Tên</th>
                      <th className="px-3 py-2 w-24 text-right">SL theo BOM</th>
                      <th className="px-3 py-2 w-24 text-right">SL đặt hàng</th>
                      <th className="px-3 py-2 w-20 text-right">Tồn lúc lập</th>
                      <th className="px-3 py-2 w-20 text-right">Cấp kho</th>
                      <th className="px-3 py-2 w-20 text-right">Phải mua</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(xemPhieu.items || []).map((i: any) => (
                      <tr key={i.materialCode} className="border-b border-slate-200 last:border-0">
                        <td className="px-3 py-2 text-xs font-black text-slate-700"><MaVatTuCopy ma={maVatTuHienThi(i.materialCode)} iconSize={11} /></td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {i.materialName}
                          {(i.quyCach || i.laCungUng) && <div className="text-[10px] text-slate-400">{i.laCungUng ? 'Cung ứng · ' : ''}{i.quyCach || ''}{i.nccTen ? ` · NCC gợi ý ${i.nccTen}` : ''}</div>}
                          {i.ghiChu && <div className="text-[11px] text-slate-600">Ghi chú: {i.ghiChu}</div>}
                          {(i.tep || []).length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {(i.tep as Array<{ id: string; name: string; fileId: string }>).map(t => (
                                <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
                                  className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer max-w-[220px] truncate">{t.name}</button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-xs text-right text-slate-500">{i.slBom ? `${i.slBom} ${i.unit}` : '—'}</td>
                        <td className="px-3 py-2 text-xs text-right font-bold text-slate-700">{i.nhuCau} {i.unit}</td>
                        <td className="px-3 py-2 text-xs text-right text-slate-500">{i.tonKho}</td>
                        <td className="px-3 py-2 text-xs text-right font-bold text-emerald-700">{i.capTuKho || '—'}</td>
                        <td className="px-3 py-2 text-xs text-right font-bold text-amber-700">{i.phaiMua || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end">
              <button onClick={() => setXemPhieu(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* Phiếu yêu cầu báo giá */}
      {showRFQ && (
        <div className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowRFQ(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Phiếu yêu cầu báo giá</h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Chọn nhà cung cấp và vật tư · xuất Excel gửi đi để họ điền đơn giá
                </p>
              </div>
              <button onClick={() => setShowRFQ(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Số phiếu</label>
                  <input value={rfqSoPhieu} readOnly className={`${inputCls} font-black tracking-widest bg-slate-100`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Dự án (tuỳ chọn)</label>
                  <select value={rfqDuAn} onChange={e => setRfqDuAn(e.target.value)} className={inputCls}>
                    <option value="">-- Không gắn dự án --</option>
                    {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Hạn báo giá</label>
                  <input type="date" value={rfqHanBaoGia} onChange={e => setRfqHanBaoGia(e.target.value)} className={inputCls} />
                </div>
              </div>

              {/* Bộ lọc vật tư */}
              <div>
                <div className="flex flex-col sm:flex-row gap-2 mb-2">
                  <div className="relative flex-1">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={rfqTimVT} onChange={e => setRfqTimVT(e.target.value)}
                      placeholder="Tìm theo mã hoặc tên vật tư…"
                      className={`${inputCls} pl-9`} />
                  </div>
                  <select value={rfqNhom} onChange={e => setRfqNhom(e.target.value)} className={`${inputCls} sm:w-52`}>
                    <option value="">Tất cả nhóm vật tư</option>
                    {nhomVatTu.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                      Vật tư đã đề nghị ({vatTuLoc.length} dòng · {soVTChon} đã chọn)
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-left border-collapse min-w-[900px]">
                      <thead className="bg-white border-b border-slate-200 sticky top-0">
                        <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                          <th className="px-3 py-2 w-12 text-center">Chọn</th>
                          <th className="px-3 py-2 w-24">Mã dự án</th>
                          <th className="px-3 py-2 w-28">Mã nhóm VT</th>
                          <th className="px-3 py-2 w-24">Mã vật tư</th>
                          <th className="px-3 py-2">Tên vật tư</th>
                          <ThThuongHieu className="px-3 py-2 w-28" />
                          <th className="px-3 py-2 w-32">Số phiếu ĐNVT</th>
                          <th className="px-3 py-2 w-16 text-center">ĐVT</th>
                          <th className="px-3 py-2 w-28 text-right">Số lượng</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vatTuLoc.map((v, i) => {
                          const khoa = `${v.soPhieuDN}|${v.code}`;
                          const chon = rfqChon[khoa] !== undefined;
                          return (
                            <tr key={`${khoa}-${i}`} className="border-b border-slate-200 last:border-0 hover:bg-slate-100">
                              <td className="px-3 py-1.5 text-center">
                                <input type="checkbox" checked={chon} className="w-4 h-4 accent-indigo-600"
                                  onChange={() => setRfqChon(prev => {
                                    const moi = { ...prev };
                                    if (chon) delete moi[khoa]; else moi[khoa] = v.klDeNghi || 1;
                                    return moi;
                                  })} />
                              </td>
                              <td className="px-3 py-1.5 text-[11px] font-black text-indigo-700">{v.projectCode}</td>
                              <td className="px-3 py-1.5 text-[11px] text-slate-600">{v.nhom || '—'}</td>
                              <td className="px-3 py-1.5 text-[11px] font-black text-slate-700"><MaVatTuCopy ma={maVatTuHienThi(v.code)} iconSize={11} /></td>
                              <td className="px-3 py-1.5 text-xs text-slate-600">{v.name}</td>
                              <TdThuongHieu dong={v} className="px-3 py-1.5 text-[11px] text-slate-600" />
                              <td className="px-3 py-1.5 text-[11px] text-slate-500">{v.soPhieuDN}</td>
                              <td className="px-3 py-1.5 text-[11px] text-center text-slate-500">{v.unit}</td>
                              <td className="px-2 py-1.5">
                                <input type="number" min={0} step="0.01" disabled={!chon}
                                  value={chon ? rfqChon[khoa] : ''}
                                  onChange={e => setRfqChon(prev => ({ ...prev, [khoa]: Number(e.target.value) }))}
                                  className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs text-right outline-none focus:border-indigo-600 disabled:bg-slate-100" />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            {/* Sau khi hoàn tất: chọn nhà cung cấp trên hệ thống rồi gửi đi */}
            {rfqDaTao && (
              <div className="mx-5 mb-4 space-y-3">
                <div className="p-3 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-700 shrink-0" />
                  <span className="text-xs font-black text-emerald-800 uppercase tracking-widest">
                    Đã tạo phiếu {rfqSoPhieu} · {soVTChon} mã vật tư
                  </span>
                </div>

                <div className="p-4 rounded-lg border border-slate-200">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    Gửi tới nhà cung cấp ({rfqNCC.length}) — chọn từ dữ liệu hệ thống
                  </label>
                  <select value="" className={inputCls}
                    onChange={e => { const v = e.target.value; if (v && !rfqNCC.includes(v)) setRfqNCC(prev => [...prev, v]); e.target.value = ''; }}>
                    <option value="">-- Chọn nhà cung cấp để gửi --</option>
                    {nccTheoNhom.map(g => {
                      const conLai = g.ds.filter(n => !rfqNCC.includes(n.code));
                      if (conLai.length === 0) return null;
                      return (
                        <optgroup key={g.nhom} label={`Nhóm ${g.nhom}`}>
                          {conLai.map(n => (
                            <option key={`${g.nhom}-${n.code}`} value={n.code}>{n.name} · {n.code}</option>
                          ))}
                        </optgroup>
                      );
                    })}
                    {/* Đơn vị không khai nhóm nào khớp, vẫn cho chọn khi cần */}
                    {(() => {
                      const khac = ncc.filter(n =>
                        (n as any).status !== 'inactive' &&
                        !rfqNCC.includes(n.code) &&
                        !nccTheoNhom.some(g => g.ds.some(x => x.code === n.code))
                      );
                      if (khac.length === 0) return null;
                      return (
                        <optgroup label="Nhóm hàng khác">
                          {khac.map(n => (
                            <option key={`khac-${n.code}`} value={n.code}>{n.name} · {n.code}</option>
                          ))}
                        </optgroup>
                      );
                    })()}
                  </select>

                  {/* Nhóm vật tư trong phiếu và số nhà cung cấp tương ứng */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    {nccTheoNhom.map(g => (
                      <span key={g.nhom} className="text-[10px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                        {g.nhom}: {g.ds.length} NCC
                      </span>
                    ))}
                    {nhomTrongPhieu.length > nccTheoNhom.length && (
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded">
                        {nhomTrongPhieu.filter(n => !nccTheoNhom.some(g => g.nhom === n)).join(', ')}: chưa có NCC
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Xổ theo nhóm vật tư trong phiếu, nhóm hàng khai ở Quản Trị Hệ Thống → Nhà Cung Cấp.
                    Thêm được nhiều đơn vị, mỗi đơn vị nhận file riêng và gửi được qua email hoặc Zalo.
                  </p>

                  {rfqNCC.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      Chưa chọn nhà cung cấp nào. Chọn ở ô trên để tải file, gửi email hoặc nhắn Zalo.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {rfqNCC.map(ma => {
                        const n = ncc.find(x => x.code === ma);
                        return (
                          <div key={ma} className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg border border-slate-200">
                            <Building2 size={14} className="text-slate-400 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-700 truncate">{n?.name || ma}</div>
                              <div className="text-[10px] text-slate-400">{ma}{n?.phone ? ` · ${n.phone}` : ''}</div>
                            </div>
                            <input
                              value={rfqEmail[ma] ?? n?.email ?? ''}
                              onChange={e => setRfqEmail(prev => ({ ...prev, [ma]: e.target.value }))}
                              placeholder="Email nhận báo giá"
                              className="w-44 px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" />
                            <input
                              value={rfqSdt[ma] ?? n?.phone ?? ''}
                              onChange={e => setRfqSdt(prev => ({ ...prev, [ma]: e.target.value }))}
                              placeholder="Số Zalo"
                              className="w-32 px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" />
                            <button onClick={() => xuatExcelRFQ(ma)} title="Tải file Excel cho đơn vị này"
                              className="flex items-center gap-1.5 px-3 py-1.5 border border-emerald-600 text-emerald-700 rounded-lg text-[10px] font-black uppercase tracking-tight hover:bg-emerald-100 cursor-pointer shrink-0">
                              <Download size={12} /> Excel
                            </button>
                            <button onClick={() => guiEmail(ma)}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-[10px] font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer shrink-0">
                              <Send size={12} /> Email
                            </button>
                            <button onClick={() => guiZalo(ma)}
                              title="Mở Zalo và chép sẵn nội dung tin nhắn"
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 text-white rounded-lg text-[10px] font-black uppercase tracking-tight hover:bg-sky-700 cursor-pointer shrink-0">
                              <MessageSquare size={12} /> Zalo
                            </button>
                            <button onClick={() => setRfqNCC(prev => prev.filter(x => x !== ma))}
                              className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer shrink-0">
                              <X size={13} />
                            </button>
                          </div>
                        );
                      })}

                      {noiDungZalo && (
                        <div className="p-3 rounded-lg border border-sky-200 bg-sky-100">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[10px] font-black text-sky-800 uppercase tracking-widest">
                              Nội dung tin nhắn — chọn hết rồi chép thủ công
                            </span>
                            <button onClick={() => setNoiDungZalo('')}
                              className="p-1 rounded text-sky-700 hover:bg-sky-100 cursor-pointer"><X size={12} /></button>
                          </div>
                          <textarea readOnly value={noiDungZalo} rows={7}
                            onFocus={e => e.currentTarget.select()}
                            className="w-full px-2 py-1.5 border border-sky-200 rounded-lg text-[11px] text-slate-700 outline-none bg-white" />
                        </div>
                      )}

                      <button onClick={() => xuatExcelRFQ()}
                        className="flex items-center gap-1.5 text-[11px] font-black text-slate-600 uppercase tracking-tight hover:underline cursor-pointer">
                        <Download size={12} /> Tải một file gộp tất cả nhà cung cấp
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              {!rfqDaTao ? (
                <>
                  <button onClick={() => { setShowRFQ(false); setRfqDaTao(false); }}
                    className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
                  <button onClick={hoanTatRFQ} disabled={dangLuu}
                    className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                    {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Tạo phiếu
                  </button>
                </>
              ) : (
                <>
                  {rfqNCC.length === 0 && (
                    <span className="text-[11px] text-amber-700 self-center mr-1">
                      Chọn nhà cung cấp rồi ghi nhận đã gửi
                    </span>
                  )}
                  <button onClick={hoanTatGuiDi} disabled={dangLuu || rfqNCC.length === 0}
                    title={rfqNCC.length === 0 ? 'Cần chọn ít nhất một nhà cung cấp' : 'Ghi nhận đã gửi phiếu đi'}
                    className="px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                    {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Hoàn tất gửi đi
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tạo đơn mua thủ công */}
      {showTao && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowTao(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Tạo đề nghị mua hàng</h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  Thêm mục cần mua theo dữ liệu các đề nghị vật tư đã duyệt · số phiếu sinh theo mã dự án
                </p>
              </div>
              <button onClick={() => setShowTao(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Dự án *</label>
                  <select value={maDuAn} onChange={e => chonDuAn(e.target.value)} className={inputCls}>
                    <option value="">-- CHỌN DỰ ÁN --</option>
                    {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Số phiếu</label>
                  <input value={soPhieuMoi} readOnly placeholder="Chọn dự án để sinh số phiếu"
                    className={`${inputCls} font-black tracking-widest bg-slate-100`} />
                </div>
              </div>

              {dangNap && (
                <div className="flex items-center justify-center py-6 text-slate-400">
                  <Loader2 className="animate-spin mr-2" size={18} /> Đang gom số liệu từ BOM và đề nghị vật tư…
                </div>
              )}

              {/* Vật tư đã đề nghị ở các phiếu Đề Nghị Vật Tư */}
              {maDuAn && !dangNap && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <ClipboardList size={13} className="text-slate-500" />
                      <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                        Vật tư chưa lập ĐNMH ({nguonKhaDung.length} dòng) — bấm dấu cộng để thêm vào phiếu
                      </span>
                    </div>
                    {nguonDeNghi.length > 0 && (() => {
                      const daCo = new Set(dongMoi.filter(d => d.materialCode).map(d => d.materialCode));
                      const dayDu = nguonDeNghi.every(n => daCo.has(n.materialCode));
                      return (
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={dayDu} className="w-4 h-4 accent-indigo-600"
                            onChange={() => dayDu ? boTatCaNguon() : themTatCaNguon()} />
                          <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">
                            {dayDu ? 'Bỏ chọn hết' : 'Chọn hết'}
                          </span>
                        </label>
                      );
                    })()}
                  </div>
                  {nguonKhaDung.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      {nguonDeNghi.length === 0
                        ? 'Dự án chưa có phiếu Đề Nghị Vật Tư nào đã duyệt còn phần phải mua.'
                        : `Cả ${nguonDeNghi.length} vật tư đã đề nghị đều đã có phiếu ĐNMH. Không còn mã nào để lập thêm.`}
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto">
                      <table className="w-full text-left border-collapse min-w-[900px]">
                        <thead className="bg-white border-b border-slate-200 sticky top-0">
                          <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                            <th className="px-3 py-2 w-24">Mã dự án</th>
                            <th className="px-3 py-2 w-28">Nhóm vật tư</th>
                            <th className="px-3 py-2 w-24">Mã vật tư</th>
                            <th className="px-3 py-2">Tên vật tư</th>
                            <ThThuongHieu className="px-3 py-2 w-28" />
                            <th className="px-3 py-2 w-16 text-center">ĐVT</th>
                            <th className="px-3 py-2 w-36">Số phiếu ĐNVT</th>
                            <th className="px-3 py-2 w-20 text-right">KL BOM</th>
                            <th className="px-3 py-2 w-24 text-right">KL đề nghị</th>
                            <th className="px-3 py-2 w-14 text-center">Thêm</th>
                          </tr>
                        </thead>
                        <tbody>
                          {nguonKhaDung.map((n, i) => {
                            const daThem = dongMoi.some(d => d.materialCode === n.materialCode);
                            return (
                              <tr key={`${n.soPhieuDN}-${n.materialCode}-${i}`}
                                className="border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors">
                                <td className="px-3 py-1.5 text-[11px] font-black text-indigo-700">{n.projectCode}</td>
                                <td className="px-3 py-1.5 text-[11px] text-slate-600">{n.groupCode}</td>
                                <td className="px-3 py-1.5 text-[11px] font-black text-slate-700">{n.materialCode}</td>
                                <td className="px-3 py-1.5 text-xs text-slate-600">{n.materialName}</td>
                                <TdThuongHieu dong={n} className="px-3 py-1.5 text-[11px] text-slate-600" />
                                <td className="px-3 py-1.5 text-[11px] text-center text-slate-500">{n.unit}</td>
                                <td className="px-3 py-1.5 text-[11px] text-slate-500">{n.soPhieuDN}</td>
                                <td className="px-3 py-1.5 text-[11px] text-right text-slate-500">{n.klBom || '—'}</td>
                                <td className="px-3 py-1.5 text-[11px] text-right font-bold text-amber-700">{n.klDeNghi}</td>
                                <td className="px-3 py-1.5 text-center">
                                  <button type="button" onClick={() => themTuNguon(n)}
                                    title={daThem ? 'Cộng dồn vào dòng đã có' : 'Thêm vào phiếu mua hàng'}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${daThem
                                      ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                      : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
                                    {daThem ? <CheckCircle2 size={13} /> : <Plus size={13} />}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {maDuAn && !dangNap && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                      Mục cần mua ({dongMoi.length}) · chọn từ {vatTuDaDeNghi.length} vật tư đã đề nghị
                    </span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={themDongMoi}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">
                        <Plus size={12} /> Thêm mục
                      </button>
                      {rfqChoDon && (
                        <span className="flex items-center gap-1 text-[10px] font-black text-emerald-700 uppercase tracking-widest">
                          <CheckCircle2 size={12} /> Đã gửi {rfqChoDon.soPhieu} · {rfqChoDon.soNCC} NCC
                        </span>
                      )}
                      <button type="button"
                        disabled={dongMoi.filter(d => d.materialCode).length === 0}
                        onClick={() => moRFQ({
                          id: '', soPhieu: soPhieuMoi, projectCode: maDuAn,
                          projectName: duAn.find(p => p.code === maDuAn)?.name || '',
                          items: dongMoi.filter(d => d.materialCode), status: 'pending',
                        } as DonMua)}
                        title="Lập phiếu yêu cầu báo giá cho các mục đang có"
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed">
                        <FileText size={12} /> Yêu cầu báo giá
                      </button>
                    </div>
                  </div>

                  {dongMoi.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-lg py-8 text-center">
                      <p className="text-xs text-slate-500">Chưa có mục nào. Bấm "Thêm mục" để nhập vật tư cần mua.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse min-w-[980px]">
                        <thead className="bg-slate-100 border-b border-slate-200">
                          <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                            <th className="px-3 py-2 w-28">Mã dự án</th>
                            <th className="px-3 py-2 w-56">Mã vật tư</th>
                            <th className="px-3 py-2">Tên vật tư</th>
                            <ThThuongHieu className="px-3 py-2 w-28" />
                            <th className="px-3 py-2 w-16 text-center">ĐVT</th>
                            <th className="px-3 py-2 w-24 text-right">KL BOM</th>
                            <th className="px-3 py-2 w-28 text-right">KL đã đề nghị</th>
                            <th className="px-3 py-2 w-32 text-right">KL đặt hàng</th>
                            <th className="px-3 py-2 w-32 text-right">Đơn giá dự kiến</th>
                            <th className="px-3 py-2 w-32 text-right">Tạm tính</th>
                            <th className="px-3 py-2 w-36">Mã ĐNVT</th>
                            <th className="px-3 py-2 w-36">Ghi chú</th>
                            <th className="px-3 py-2 w-12" />
                          </tr>
                        </thead>
                        <tbody>
                          {dongMoi.map((d, i) => (
                            <tr key={i} className="border-b border-slate-200 last:border-0">
                              <td className="px-3 py-1.5 text-[11px] font-black text-indigo-700">{maDuAn}</td>
                              <td className="px-2 py-1.5">
                                <OTimVatTu ds={vatTuDaDeNghi} value={d.materialCode ? khoaVatTu(d.materialCode, d.brand) : ''} khoaCua={v => v.khoa} nho hienTon={false} placeholder="Gõ mã, tên vật tư đã đề nghị…"
                                  onChange={v => suaDongMoi(i, { materialCode: v?.code || '', brand: v?.brand || '' })} />
                              </td>
                              <td className="px-3 py-1.5 text-xs text-slate-600">
                                {d.materialName || '—'}
                                {d.ngayCanGiao && <div className="mt-0.5"><NhanCanGiao ngay={d.ngayCanGiao} className="!text-[9px]" /></div>}
                              </td>
                              <TdThuongHieu dong={d} className="px-3 py-1.5 text-[11px] text-slate-600" />
                              <td className="px-3 py-1.5 text-xs text-center text-slate-500">{d.unit || '—'}</td>
                              <td className="px-3 py-1.5 text-xs text-right text-slate-500">{d.klBom ? d.klBom : '—'}</td>
                              <td className="px-3 py-1.5 text-xs text-right font-bold text-amber-700">{d.klDeNghi ? d.klDeNghi : '—'}</td>
                              <td className="px-2 py-1.5">
                                <input type="number" min={0} step="0.01" value={d.quantity || ''}
                                  onChange={e => suaDongMoi(i, { quantity: Number(e.target.value) })}
                                  className={`w-full px-2 py-1.5 border rounded-lg text-xs text-right outline-none focus:border-indigo-600 ${
                                    d.klDeNghi && d.quantity !== d.klDeNghi ? 'border-amber-400 bg-amber-100' : 'border-slate-200'}`} />
                                {!!d.klDeNghi && d.quantity !== d.klDeNghi && (
                                  <div className="text-[9px] font-bold text-amber-700 text-right mt-0.5">
                                    {d.quantity > d.klDeNghi ? '+' : ''}{Math.round((d.quantity - d.klDeNghi) * 100) / 100} so với đề nghị
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                <input type="number" min={0} step="1000" value={d.donGia || ''}
                                  onChange={e => suaDongMoi(i, { donGia: Number(e.target.value) })}
                                  placeholder="0"
                                  className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right outline-none focus:border-indigo-600" />
                              </td>
                              <td className="px-3 py-1.5 text-xs text-right font-bold text-slate-800">
                                {(d.donGia || 0) > 0 ? `${tien((d.donGia || 0) * (d.quantity || 0))} đ` : '—'}
                              </td>
                              <td className="px-3 py-1.5 text-[11px] text-indigo-700 font-bold">{d.soPhieuDN || '—'}</td>
                              <td className="px-2 py-1.5">
                                <input value={d.ghiChu || ''} onChange={e => suaDongMoi(i, { ghiChu: e.target.value })}
                                  placeholder="…"
                                  className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" />
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <button type="button" onClick={() => xoaDongMoi(i)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                                  <X size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-100 border-t border-slate-200">
                            <td colSpan={9} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                              Tổng tạm tính
                            </td>
                            <td className="px-3 py-2 text-sm text-right font-black text-slate-800">
                              {tien(dongMoi.reduce((a, b) => a + (b.donGia || 0) * (b.quantity || 0), 0))} đ
                            </td>
                            <td colSpan={3} />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}

                  <p className="text-[10px] text-slate-400 mt-2">
                    Ô chọn mã chỉ hiện {vatTuDaDeNghi.length} vật tư đã được đề nghị cung cấp cho dự án này.
                    Cột Mã ĐNVT cho biết dòng đó tham chiếu từ phiếu đề nghị nào. Đơn giá ở đây chỉ là dự kiến để ước lượng ngân sách. Lập phiếu yêu cầu báo giá ngay tại đây; giá chính thức lấy từ báo giá nhà cung cấp trước khi phát hành đơn.
                  </p>
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowTao(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luuDonMoi} disabled={dangLuu || dongMoi.length === 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} Tạo đơn
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Báo giá và phát hành */}
      {chiTiet && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setChiTiet(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                  {chiTiet.soDonHang || chiTiet.soPhieu}
                </h2>
                <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                  {chiTiet.projectCode} · {chiTiet.projectName}
                  {chiTiet.createdByName && ` · người lập ${chiTiet.createdByName}`}
                  {chiTiet.ngayGiaoDuKien && ` · giao dự kiến ${ngayVN(chiTiet.ngayGiaoDuKien)}`}
                  {chiTiet.nguonPhieu && ` · gom từ ${chiTiet.nguonPhieu}`}
                </p>
                {canGiaoCT && <div className="mt-1.5"><NhanCanGiao ngay={canGiaoCT} /></div>}
              </div>
              <button onClick={() => setChiTiet(null)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              {/* Luồng công việc: chỉ phát hành đơn khi đã có báo giá và chốt nhà cung cấp */}
              {(() => {
                const coBaoGia = dongSua.filter(d => (d.baoGia || []).some(b => b.donGia > 0)).length;
                const poCua = dsPO.filter(p => p.nguonDNMH === chiTiet.soPhieu);
                const daChon = dongSua.filter(d => d.chonNCC).length;
                const tong = dongSua.length;
                const buoc = [
                  { so: '1', ten: 'Lập phiếu', xong: true, chiTiet: `${tong} vật tư` },
                  { so: '2', ten: 'Chờ báo giá', xong: coBaoGia === tong && tong > 0 && daChon === tong,
                    chiTiet: `${chiTiet.rfqSoPhieu ? `${chiTiet.rfqSoPhieu} · ` : ''}giá ${coBaoGia}/${tong} · chốt NCC ${daChon}/${tong}` },
                  { so: '3', ten: 'Chờ duyệt báo giá',
                    xong: !!chiTiet.duyetBoi && !(chiTiet as any).biTuChoi,
                    chiTiet: (chiTiet as any).biTuChoi || chiTiet.status === 'rejected' ? 'bị từ chối'
                      : chiTiet.duyetBoi ? `duyệt bởi ${chiTiet.duyetBoi}`
                      : coBaoGia === tong && daChon === tong && tong > 0 ? 'đủ giá · chờ duyệt' : 'chưa đủ báo giá' },
                  { so: '4', ten: 'Phát hành đơn',
                    xong: chiTiet.status === 'ordered' || chiTiet.status === 'received',
                    chiTiet: chiTiet.status === 'ordered' || chiTiet.status === 'received'
                      ? `${poCua.length} PO` : 'chưa phát hành' },
                  { so: '5', ten: 'NCC xác nhận · kho nhận',
                    xong: poCua.length > 0 && poCua.every(p => p.status === 'received'),
                    chiTiet: poCua.length === 0 ? '—'
                      : `xác nhận ${poCua.filter(p => p.status === 'confirmed' || p.status === 'received').length}/${poCua.length} · nhận ${poCua.filter(p => p.status === 'received').length}/${poCua.length}` },
                ];
                return (
                  <div className="flex flex-wrap gap-2">
                    {buoc.map((b, i) => (
                      <div key={i} className={`flex-1 min-w-[140px] px-3 py-2 rounded-lg border ${
                        b.xong ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200 bg-white'}`}>
                        <div className="flex items-center gap-1.5">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black ${
                            b.xong ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}`}>{b.so}</span>
                          <span className={`text-[10px] font-black uppercase tracking-tight ${
                            b.xong ? 'text-emerald-800' : 'text-slate-600'}`}>{b.ten}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 pl-5.5">{b.chiTiet}</div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    Ngày giao chung (tuỳ chọn)
                  </label>
                  <input type="date" value={ngayGiao} onChange={e => setNgayGiao(e.target.value)}
                    disabled={chiTiet.status === 'ordered'} className={inputCls} data-ngay-giao-chung />
                  {canGiaoCT && giaoTreHon(ngayGiao, canGiaoCT) ? (
                    <p className="text-[10px] text-rose-600 font-bold mt-1" data-canh-bao-tre>
                      {`Trễ hơn ngày cần giao ${ngayVN(canGiaoCT)} của phiếu đề nghị vật tư.`}
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-400 mt-1">
                      Đặt riêng cho từng nhà cung cấp ở cuối bảng so sánh.
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <div className="w-full p-3 rounded-lg bg-slate-100 border border-slate-200">
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Tổng thanh toán (gồm VAT)</span>
                    <div className="text-lg font-black text-slate-800">{tien(gtCT.tong)} đ</div>
                  </div>
                </div>
              </div>

              {chiTiet.status !== 'rejected' && <CanhBaoVuotNS vuot={vuotNS} />}

              {/* Gửi yêu cầu báo giá cho nhà cung cấp trước khi nhập đơn giá */}
              {chiTiet.status === 'pending' && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-black text-slate-700 uppercase tracking-widest">
                      Chưa có báo giá?
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Lập phiếu yêu cầu báo giá gửi nhà cung cấp, hoặc nhập giá tay ngay ở từng dòng bên dưới.
                    </p>
                  </div>
                  <button onClick={() => moRFQ(chiTiet)}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-white border border-indigo-600 text-indigo-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-indigo-100 transition-colors cursor-pointer shrink-0">
                    <FileText size={14} /> Yêu cầu báo giá
                  </button>
                </div>
              )}

              {/* Đơn đã tách theo từng nhà cung cấp */}
              {chiTiet.status === 'ordered' && Array.isArray((chiTiet as any).soPO) && (
                <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-100">
                  <div className="text-[11px] font-black text-indigo-800 uppercase tracking-widest mb-2">
                    Đã tách {(chiTiet as any).soPO.length} đơn đặt hàng theo nhà cung cấp
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(chiTiet as any).soPO.map((so: string) => (
                      <span key={so} className="text-[10px] font-black text-indigo-700 bg-white border border-indigo-200 px-2 py-1 rounded-lg">
                        {so}
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-indigo-700 mt-2">
                    Duyệt ĐNMH xong, các đơn này chuyển sang bước Đơn Đặt Hàng NCC để xử lý tiếp.
                  </p>
                </div>
              )}

              {/* Đã có báo giá đầy đủ — duyệt ĐNMH ngay tại đây */}
              {chiTiet.status === 'ordered' && !chiTiet.duyetBoi && (
                <div className="p-4 rounded-lg border border-amber-200 bg-amber-100">
                  <div className="text-xs font-black text-amber-800 uppercase tracking-widest mb-2">
                    Đơn đã phát hành — chờ duyệt ĐNMH
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      ['Số phiếu', chiTiet.soPhieu],
                      ['Số mã vật tư', `${dongSua.length} mã`],
                      ['Nhà cung cấp', `${nccTrongPhieu(dongSua)} đơn vị`],
                      ['Tổng thanh toán (gồm VAT)', `${tien(gtCT.tong)} đ`],
                    ].map(([nhan, giaTri], i) => (
                      <div key={i}>
                        <div className="text-[9px] font-black text-amber-700 uppercase tracking-widest">{nhan}</div>
                        <div className="text-xs font-bold text-amber-900 mt-0.5">{giaTri}</div>
                      </div>
                    ))}
                  </div>
                  {canApprove ? (
                    <div className="flex items-center gap-2 mt-3">
                      <button onClick={duyetTrongPhieu}
                        className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-700 cursor-pointer">
                        <CheckCircle2 size={14} /> Duyệt ĐNMH
                      </button>
                      <button onClick={() => tuChoiPhieu(chiTiet)}
                        className="flex items-center gap-1.5 px-4 py-2 border border-amber-300 text-amber-800 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-amber-200 cursor-pointer">
                        <XCircle size={14} /> Từ chối
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-800 mt-2">
                      Chờ người có quyền duyệt phiếu này trước khi chuyển sang bước Đơn Đặt Hàng NCC.
                    </p>
                  )}
                </div>
              )}

              {/* Trạng thái duyệt ĐNMH */}
              {(chiTiet.duyetBoi || chiTiet.status === 'rejected') && (
                <div className={`p-3 rounded-lg border ${chiTiet.status === 'rejected'
                  ? 'border-rose-200 bg-rose-100' : 'border-emerald-200 bg-emerald-100'}`}>
                  <div className={`text-xs font-black uppercase tracking-widest ${chiTiet.status === 'rejected' ? 'text-rose-800' : 'text-emerald-800'}`}>
                    {chiTiet.status === 'rejected' ? 'Phiếu bị từ chối' : 'ĐNMH đã được duyệt'}
                  </div>
                  <p className={`text-[11px] mt-1 ${chiTiet.status === 'rejected' ? 'text-rose-800' : 'text-emerald-800'}`}>
                    {chiTiet.status === 'rejected'
                      ? `Người duyệt: ${chiTiet.duyetBoi || '—'}. Vật tư trong phiếu đã mở lại để lập phiếu khác.`
                      : `Người duyệt: ${chiTiet.duyetBoi || '—'}. Đơn đã chuyển sang bước Đơn Đặt Hàng NCC.`}
                  </p>
                </div>
              )}

              {/* File báo giá NCC: chỉ lưu trữ để tra cứu — đơn giá nhập tay ở bảng so sánh */}
              {(['pending', 'approved'].includes(chiTiet.status) || (chiTiet.fileBaoGia || []).length > 0) && (
                <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100" data-file-bao-gia>
                  <div className="text-[11px] font-black text-emerald-800 uppercase tracking-widest mb-2">
                    File báo giá nhà cung cấp · lưu trữ
                  </div>
                  {['pending', 'approved'].includes(chiTiet.status) && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select value={nccNhapFile} onChange={e => setNccNhapFile(e.target.value)}
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600">
                        <option value="">-- Nhà cung cấp gửi báo giá (không bắt buộc) --</option>
                        {ncc.map(n => <option key={n.code} value={n.code}>{n.code} — {n.name}</option>)}
                      </select>
                      <label className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight shrink-0 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer">
                        {dangTaiBG ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Tải file báo giá
                        <input type="file" multiple className="hidden" data-tai-bao-gia
                          onChange={e => { const f = e.target.files; if (f?.length) taiFileBaoGia(f); e.target.value = ''; }} />
                      </label>
                    </div>
                  )}
                  {(chiTiet.fileBaoGia || []).length > 0 && (
                    <div className="mt-2 space-y-1">
                      {[...new Set((chiTiet.fileBaoGia || []).map(f => f.supplierCode || ''))].map(ma => (
                        <div key={ma} className="flex items-start gap-2 flex-wrap">
                          <span className="text-[10px] font-black text-emerald-800 shrink-0 mt-1 w-36 truncate">{ma ? (ncc.find(n => n.code === ma)?.name || ma) : 'Chung'}</span>
                          <DsTepXem ds={(chiTiet.fileBaoGia || []).filter(f => (f.supplierCode || '') === ma)}
                            onXoa={['pending', 'approved'].includes(chiTiet.status) ? goFileBaoGia : undefined} />
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-[10px] text-emerald-700 mt-1">
                    File chỉ lưu để tra cứu, đi kèm sang đơn đặt hàng của NCC đó. Đơn giá nhập tay ở bảng so sánh bên dưới.
                  </p>
                </div>
              )}

              {/* Đơn đã phát hành: bảng chi tiết đầy đủ, chỉ đọc */}
              {chiTiet.status !== 'pending' && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse min-w-[1040px]">
                    <thead className="bg-slate-100 border-b border-slate-200">
                      <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        <th className="px-3 py-2 w-24">Mã dự án</th>
                        <th className="px-3 py-2 w-24">Mã nhóm VT</th>
                        <th className="px-3 py-2 w-24">Mã vật tư</th>
                        <th className="px-3 py-2">Tên vật tư</th>
                        <ThThuongHieu className="px-3 py-2 w-28" />
                        <th className="px-3 py-2 w-14 text-center">ĐVT</th>
                        <th className="px-3 py-2 w-20 text-right">Số lượng</th>
                        <th className="px-3 py-2 w-28 text-right">Đơn giá</th>
                        <th className="px-3 py-2 w-28 text-right">Thành tiền</th>
                        <th className="px-3 py-2 w-40">Nhà cung cấp</th>
                        <th className="px-3 py-2 w-36">Mã ĐNVT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dongSua.map(d => {
                        const nhaCC = ncc.find(n => n.code === d.chonNCC);
                        return (
                          <tr key={d.materialCode} className="border-b border-slate-200 last:border-0">
                            <td className="px-3 py-2 text-[11px] font-black text-indigo-700">{chiTiet.projectCode}</td>
                            <td className="px-3 py-2 text-[11px] text-slate-600">{nhomCuaMa(d.materialCode)}</td>
                            <td className="px-3 py-2 text-[11px] font-black text-slate-700">{d.materialCode}</td>
                            <td className="px-3 py-2 text-xs text-slate-600">
                              {d.materialName}
                              {d.ngayCanGiao && <div className="mt-0.5"><NhanCanGiao ngay={d.ngayCanGiao} className="!text-[9px]" /></div>}
                              {d.moTaYC && <div className="text-[10px] text-slate-500 mt-0.5 whitespace-pre-line">{d.moTaYC}</div>}
                              <DsTepXem ds={d.tepDinhKem} nho className="mt-1" />
                            </td>
                            <TdThuongHieu dong={d} className="px-3 py-2 text-[11px] text-slate-600" />
                            <td className="px-3 py-2 text-[11px] text-center text-slate-500">{d.unit}</td>
                            <td className="px-3 py-2 text-xs text-right font-bold text-slate-700">{d.quantity}</td>
                            <td className="px-3 py-2 text-xs text-right text-slate-700">{d.donGia ? `${tien(d.donGia)} đ` : '—'}</td>
                            <td className="px-3 py-2 text-xs text-right font-bold text-slate-800">
                              {d.donGia ? `${tien(d.donGia * d.quantity)} đ` : '—'}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-slate-600">{nhaCC?.name || d.chonNCC || '—'}</td>
                            <td className="px-3 py-2 text-[11px] text-indigo-700 font-bold">{d.soPhieuDN || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t border-slate-200">
                        <td colSpan={9} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                          Tiền hàng
                        </td>
                        <td className="px-3 py-2 text-sm text-right font-black text-slate-800">{tien(gtCT.tienHang)} đ</td>
                        <td colSpan={2} />
                      </tr>
                      <tr className="bg-slate-100">
                        <td colSpan={9} className="px-3 py-1.5 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                          Chi phí khác · Thuế VAT
                        </td>
                        <td className="px-3 py-1.5 text-xs text-right font-bold text-slate-700">{tien(gtCT.tienChiPhi)} đ · {tien(gtCT.tienVAT)} đ</td>
                        <td colSpan={2} />
                      </tr>
                      <tr className="bg-indigo-100 border-t border-indigo-200">
                        <td colSpan={9} className="px-3 py-2 text-[10px] font-black text-indigo-800 uppercase tracking-widest text-right">
                          Tổng thanh toán (gồm VAT)
                        </td>
                        <td className="px-3 py-2 text-sm text-right font-black text-indigo-800">{tien(gtCT.tong)} đ</td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {chiTiet.status === 'pending' && (() => {
                // Mỗi nhà cung cấp một cột, mỗi vật tư một dòng — dễ so sánh khi đơn nhiều mã
                const cotNCC = [...new Set(dongSua.flatMap(d => (d.baoGia || []).map(b => b.supplierCode)))];
                const tongTheoNCC = (ma: string) =>
                  dongSua.reduce((a, d) => {
                    const bg = (d.baoGia || []).find(b => b.supplierCode === ma);
                    return a + (bg?.donGia || 0) * (d.quantity || 0);
                  }, 0);
                const daChotDong = dongSua.filter(d => d.chonNCC).length;
                // Chênh lệch giữa mua trọn gói rẻ nhất và cách chọn từng dòng
                const tongTronGoi = cotNCC.map(tongTheoNCC).filter(x => x > 0);
                const tronGoiReNhat = tongTronGoi.length > 0 ? Math.min(...tongTronGoi) : 0;
                const tietKiem = daChotDong === dongSua.length && tronGoiReNhat > 0
                  ? Math.max(0, tronGoiReNhat - tongTien(dongSua))
                  : 0;

                const reNhatCuaDong = (d: DongMua) => {
                  const co = (d.baoGia || []).filter(b => b.donGia > 0).sort((x, y) => x.donGia - y.donGia);
                  return co[0]?.supplierCode;
                };

                return (
                  <div>
                    <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        Bảng so sánh báo giá · {dongSua.length} vật tư × {cotNCC.length} nhà cung cấp
                      </span>
                      <select value="" onChange={e => {
                          const v = e.target.value;
                          if (v) dongSua.forEach((_, i) => themBaoGia(i, v));
                          e.target.value = '';
                        }}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600">
                        <option value="">+ Thêm cột nhà cung cấp…</option>
                        {ncc.filter(n => !cotNCC.includes(n.code)).map(n => (
                          <option key={n.code} value={n.code}>{n.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse" style={{ minWidth: 820 + cotNCC.length * 170 }}>
                        <thead className="bg-slate-100 border-b border-slate-200">
                          <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                            <th className="px-3 py-2 w-24">Mã dự án</th>
                            <th className="px-3 py-2 w-24">Mã nhóm VT</th>
                            <th className="px-3 py-2 w-24">Mã vật tư</th>
                            <th className="px-3 py-2 min-w-[180px]">Tên vật tư</th>
                            <ThThuongHieu className="px-3 py-2 w-24" />
                            <th className="px-3 py-2 w-14 text-center">ĐVT</th>
                            <th className="px-3 py-2 w-20 text-right">Số lượng</th>
                            {cotNCC.map(ma => (
                              <th key={ma} className="px-3 py-2 text-center border-l border-slate-200 relative"
                                style={{ minWidth: 170 }}>
                                {chiTiet.status === 'pending' && (
                                  <button type="button" onClick={() => xoaCotNCC(ma)}
                                    title="Bỏ nhà cung cấp này khỏi bảng so sánh"
                                    className="absolute top-1 right-1 p-1 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer">
                                    <X size={12} />
                                  </button>
                                )}
                                <div className="truncate text-slate-700 pr-4">{ncc.find(n => n.code === ma)?.name || ma}</div>
                                <div className="text-[9px] font-bold text-slate-400 normal-case tracking-normal">
                                  đơn giá · thành tiền
                                </div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {dongSua.map((d, idx) => {
                            const reNhat = reNhatCuaDong(d);
                            return (
                              <tr key={d.materialCode} className="border-b border-slate-200 last:border-0">
                                <td className="px-3 py-2 text-[11px] font-black text-indigo-700">{chiTiet.projectCode}</td>
                                <td className="px-3 py-2 text-[11px] text-slate-600">{nhomCuaMa(d.materialCode)}</td>
                                <td className="px-3 py-2 text-[11px] font-black text-slate-700">{d.materialCode}</td>
                                <td className="px-3 py-2 text-xs text-slate-600">
                                  {d.materialName}
                                  {d.soPhieuDN && <div className="text-[9px] text-slate-400">ĐNVT: {d.soPhieuDN}</div>}
                                  {d.ngayCanGiao && <div className="mt-0.5"><NhanCanGiao ngay={d.ngayCanGiao} className="!text-[9px]" /></div>}
                                  {d.moTaYC && <div className="text-[10px] text-slate-500 mt-0.5 whitespace-pre-line">{d.moTaYC}</div>}
                                  <DsTepXem ds={d.tepDinhKem} nho className="mt-1" />
                                </td>
                                <TdThuongHieu dong={d} className="px-3 py-2 text-[11px] text-slate-600" />
                                <td className="px-3 py-2 text-[11px] text-center text-slate-500">{d.unit}</td>
                                <td className="px-3 py-2 text-xs text-right font-bold text-slate-700">{d.quantity}</td>

                                {cotNCC.map(ma => {
                                  const bg = (d.baoGia || []).find(b => b.supplierCode === ma);
                                  const daChon = d.chonNCC === ma;
                                  const laReNhat = ma === reNhat && (bg?.donGia || 0) > 0;
                                  return (
                                    <td key={ma}
                                      className={`px-2 py-2 border-l border-slate-200 ${daChon ? 'bg-indigo-100' : laReNhat ? 'bg-emerald-100' : ''}`}>
                                      <div className="flex items-center gap-1.5">
                                        <input type="radio" name={`ncc-${idx}`} checked={daChon}
                                          onChange={() => chonNhaCC(idx, ma)}
                                          disabled={!(bg?.donGia || 0)}
                                          title={bg?.donGia ? 'Chọn nhà cung cấp này' : 'Nhập đơn giá trước khi chọn'}
                                          className="w-3.5 h-3.5 accent-indigo-600 shrink-0 disabled:opacity-40" />
                                        <input type="number" min={0} step="1000"
                                          value={bg?.donGia || ''}
                                          onChange={e => {
                                            const gia = Number(e.target.value);
                                            if (!bg) themBaoGia(idx, ma);
                                            suaGia(idx, ma, gia);
                                            if (daChon) nhapGiaTay(idx, ma, gia);
                                          }}
                                          placeholder="Đơn giá"
                                          className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs text-right outline-none focus:border-indigo-600" />
                                      </div>
                                      <div className="text-[10px] text-right mt-1 text-slate-500">
                                        {(bg?.donGia || 0) > 0 ? `${tien((bg?.donGia || 0) * d.quantity)} đ` : '—'}
                                        {laReNhat && <span className="ml-1 text-emerald-700 font-black">rẻ nhất</span>}
                                      </div>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                        {cotNCC.length > 0 && (
                          <tfoot>
                            <tr className="bg-slate-100 border-t border-slate-200">
                              <td colSpan={8} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                                Tổng nếu mua trọn gói
                              </td>
                              {cotNCC.map(ma => {
                                const t = tongTheoNCC(ma);
                                const reNhatTong = Math.min(...cotNCC.map(tongTheoNCC).filter(x => x > 0));
                                return (
                                  <td key={ma} className={`px-3 py-2 text-xs text-right font-black border-l border-slate-200 ${
                                    t > 0 && t === reNhatTong ? 'text-emerald-700' : 'text-slate-700'}`}>
                                    {t > 0 ? `${tien(t)} đ` : '—'}
                                  </td>
                                );
                              })}
                            </tr>

                            {/* Ngày giao dự kiến riêng cho từng nhà cung cấp */}
                            <tr className="bg-white border-t border-slate-200">
                              <td colSpan={8} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                                Ngày giao dự kiến
                              </td>
                              {cotNCC.map(ma => (
                                <td key={ma} className="px-2 py-2 border-l border-slate-200">
                                  <input type="date"
                                    value={ngayGiaoNCC[ma] || ''}
                                    onChange={e => setNgayGiaoNCC(prev => ({ ...prev, [ma]: e.target.value }))}
                                    title={canGiaoCT ? `Cần giao ${ngayVN(canGiaoCT)}` : undefined}
                                    className={`w-full px-2 py-1 border rounded-lg text-[11px] outline-none focus:border-indigo-600 ${giaoTreHon(ngayGiaoNCC[ma], canGiaoCT) ? 'border-rose-400 text-rose-700' : 'border-slate-200'}`} />
                                  {giaoTreHon(ngayGiaoNCC[ma], canGiaoCT) && <div className="text-[9px] font-bold text-rose-600 mt-0.5">Trễ hơn ngày cần giao</div>}
                                </td>
                              ))}
                            </tr>

                            {/* Thuế GTGT theo nhà cung cấp */}
                            <tr className="bg-white border-t border-slate-200">
                              <td colSpan={8} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                                Thuế VAT
                              </td>
                              {cotNCC.map(ma => (
                                <td key={ma} className="px-2 py-2 border-l border-slate-200">
                                  <select value={vatCua(vatNCC, ma)} data-vat-ncc={ma}
                                    onChange={e => setVatNCC(prev => ({ ...(prev || {}), [ma]: Number(e.target.value) }))}
                                    className="w-full px-2 py-1 border border-slate-200 rounded-lg text-[11px] outline-none focus:border-indigo-600">
                                    {MUC_VAT.map(v => <option key={v} value={v}>{v === 0 ? 'Không VAT / 0%' : `${v}%`}</option>)}
                                  </select>
                                </td>
                              ))}
                            </tr>

                            {/* Tổng theo lựa chọn từng dòng — cái thực sự phải trả */}
                            <tr className="bg-indigo-100 border-t-2 border-indigo-200">
                              <td colSpan={8} className="px-3 py-2.5 text-[10px] font-black text-indigo-800 uppercase tracking-widest text-right">
                                Tổng theo lựa chọn từng dòng
                                <span className="ml-2 text-slate-500 normal-case tracking-normal font-bold">
                                  ({daChotDong}/{dongSua.length} dòng đã chốt)
                                </span>
                              </td>
                              {cotNCC.map((ma, i) => {
                                const soDong = dongSua.filter(d => d.chonNCC === ma).length;
                                const tienNCC = dongSua
                                  .filter(d => d.chonNCC === ma)
                                  .reduce((a, d) => a + (d.donGia || 0) * (d.quantity || 0), 0);
                                return (
                                  <td key={ma} className="px-3 py-2.5 text-right border-l border-indigo-200">
                                    {soDong > 0 ? (() => {
                                      const g = giaTriNCC(dongSua, chiPhi, vatNCC, ma);
                                      return (
                                        <>
                                          <div className="text-xs font-black text-indigo-800">{tien(tienNCC)} đ</div>
                                          <div className="text-[9px] font-bold text-slate-500">{soDong} dòng</div>
                                          <div className="text-[9px] font-bold text-indigo-700 mt-0.5" data-tong-ncc={ma}>
                                            {g.tienChiPhi ? `+ CP ${tien(g.tienChiPhi)} ` : ''}+ VAT {tien(g.tienVAT)} = {tien(g.tong)} đ
                                          </div>
                                        </>
                                      );
                                    })() : <span className="text-xs text-slate-400">—</span>}
                                    {i === cotNCC.length - 1 && null}
                                  </td>
                                );
                              })}
                            </tr>

                            <tr className="bg-indigo-600">
                              <td colSpan={8} className="px-3 py-3 text-[11px] font-black text-white uppercase tracking-widest text-right">
                                Tổng thanh toán (gồm VAT) <span className="ml-2 text-base font-black text-white normal-case tracking-normal" data-tong-thanh-toan>{tien(gtCT.tong)} đ</span>
                                <div className="text-[10px] font-bold text-indigo-100 normal-case tracking-normal mt-0.5">
                                  {`Tiền hàng ${tien(gtCT.tienHang)} đ · Chi phí khác ${tien(gtCT.tienChiPhi)} đ · VAT ${tien(gtCT.tienVAT)} đ`}
                                </div>
                              </td>
                              <td colSpan={cotNCC.length} className="px-3 py-3 text-right">
                                <span className="text-xs font-black text-white">{tien(gtCT.tong)} đ</span>
                                {tietKiem > 0 && (
                                  <span className="ml-2 text-[10px] font-bold text-indigo-100">
                                    tiết kiệm {tien(tietKiem)} đ so với mua trọn gói rẻ nhất
                                  </span>
                                )}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>

                    {cotNCC.length === 0 && (
                      <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-300 rounded-lg mt-2">
                        Chưa có nhà cung cấp nào. Bấm "Thêm cột nhà cung cấp" rồi nhập đơn giá cho từng vật tư.
                      </p>
                    )}
                    <p className="text-[10px] text-slate-400 mt-2">
                      Mỗi nhà cung cấp một cột. Nhập đơn giá rồi tích chọn ô tròn để chốt nhà cung cấp cho từng vật tư —
                      chọn được khác nhau giữa các dòng.
                    </p>
                  </div>
                );
              })()}

              {/* Chi phí khác liên quan đơn hàng: nhập tay, gán NCC để đi vào đúng đơn đặt hàng */}
              {(chiTiet.status === 'pending' || chiPhi.length > 0) && (() => {
                const sua = chiTiet.status === 'pending';
                const dsNCC = [...new Set([...dongSua.map(d => d.chonNCC || ''), ...dongSua.flatMap(d => (d.baoGia || []).map(b => b.supplierCode))].filter(Boolean))];
                const doi = (id: string, patch: Partial<ChiPhiKhac>) => setChiPhi(prev => prev.map(c => {
                  if (c.id !== id) return c;
                  const next = { ...c, ...patch };
                  if ('soLuong' in patch || 'donGia' in patch) next.soTien = Math.round((Number(next.soLuong) || 0) * (Number(next.donGia) || 0));
                  return next;
                }));
                return (
                  <div className="border border-slate-200 rounded-lg" data-chi-phi-khac>
                    <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-100 border-b border-slate-200">
                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{`Chi phí khác liên quan đơn hàng · ${chiPhi.length} dòng`}</span>
                      {sua && (
                        <button type="button" data-them-chi-phi
                          onClick={() => setChiPhi(prev => [...prev, { id: idMoi(), noiDung: '', supplierCode: dsNCC.length === 1 ? dsNCC[0] : '', soLuong: 1, donViTinh: '', donGia: 0, soTien: 0, vat: VAT_MAC_DINH }])}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-600 text-indigo-700 text-[11px] font-black hover:bg-indigo-100 cursor-pointer">
                          <Plus size={12} /> Thêm chi phí
                        </button>
                      )}
                    </div>
                    {chiPhi.length === 0 ? (
                      <p className="text-[11px] text-slate-400 px-3 py-3">Vận chuyển, bốc xếp, lắp đặt, phí gia công… bấm "Thêm chi phí" để nhập tay.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[820px]">
                          <thead>
                            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest border-b border-slate-200">
                              <th className="px-3 py-2">Nội dung</th>
                              <th className="px-3 py-2 w-56">Nhà cung cấp</th>
                              <th className="px-3 py-2 w-24 text-right">Số lượng</th>
                              <th className="px-3 py-2 w-24">Đơn vị tính</th>
                              <th className="px-3 py-2 w-32 text-right">Đơn giá (chưa VAT)</th>
                              <th className="px-3 py-2 w-36 text-right">Thành tiền (chưa VAT)</th>
                              <th className="px-3 py-2 w-24">VAT</th>
                              <th className="px-3 py-2 w-36 text-right">Gồm VAT</th>
                              {sua && <th className="px-3 py-2 w-10" />}
                            </tr>
                          </thead>
                          <tbody>
                            {chiPhi.map(c => {
                              const gom = Math.round((Number(c.soTien) || 0) * (1 + (Number(c.vat) || 0) / 100));
                              const sl = Number(c.soLuong) > 0 ? Number(c.soLuong) : 1;
                              const dg = c.donGia != null ? Number(c.donGia) || 0 : (Number(c.soTien) || 0) / sl;
                              return (
                                <tr key={c.id} className="border-b border-slate-200 last:border-0">
                                  <td className="px-2 py-1.5">
                                    {sua ? <input value={c.noiDung} onChange={e => doi(c.id, { noiDung: e.target.value })} placeholder="VD: Phí vận chuyển đến công trình"
                                      className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" data-cp-noi-dung /> : <span className="text-xs text-slate-700 px-1">{c.noiDung}</span>}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    {sua ? (
                                      <select value={c.supplierCode} onChange={e => doi(c.id, { supplierCode: e.target.value })} data-cp-ncc
                                        className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600">
                                        <option value="">-- Chọn NCC --</option>
                                        {dsNCC.map(m => <option key={m} value={m}>{ncc.find(n => n.code === m)?.name || m}</option>)}
                                      </select>
                                    ) : <span className="text-xs text-slate-600 px-1">{ncc.find(n => n.code === c.supplierCode)?.name || c.supplierCode || '—'}</span>}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    {sua ? <input type="number" min={0} step="1" value={sl} onChange={e => doi(c.id, { soLuong: Math.max(0, Number(e.target.value) || 0) })} data-cp-so-luong
                                      className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs text-right outline-none focus:border-indigo-600" /> : <div className="text-xs text-right text-slate-700">{sl.toLocaleString('vi-VN')}</div>}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    {sua ? <input value={c.donViTinh || ''} onChange={e => doi(c.id, { donViTinh: e.target.value })} placeholder="VD: chuyến, cái" data-cp-dvt
                                      className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600" /> : <span className="text-xs text-slate-700 px-1">{c.donViTinh || '—'}</span>}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    {sua ? <input type="number" min={0} step="1000" value={dg || ''} onChange={e => doi(c.id, { donGia: Math.max(0, Number(e.target.value) || 0) })} data-cp-don-gia
                                      className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs text-right outline-none focus:border-indigo-600" /> : <div className="text-xs text-right text-slate-700">{tien(dg)} đ</div>}
                                  </td>
                                  <td className="px-3 py-1.5 text-xs text-right font-bold text-slate-800">{tien(c.soTien)} đ</td>
                                  <td className="px-2 py-1.5">
                                    {sua ? (
                                      <select value={c.vat} onChange={e => doi(c.id, { vat: Number(e.target.value) })}
                                        className="w-full px-2 py-1 border border-slate-200 rounded-lg text-xs outline-none focus:border-indigo-600">
                                        {MUC_VAT.map(v => <option key={v} value={v}>{v}%</option>)}
                                      </select>
                                    ) : <span className="text-xs text-slate-600 px-1">{c.vat}%</span>}
                                  </td>
                                  <td className="px-3 py-1.5 text-xs text-right font-bold text-slate-800">{tien(gom)} đ</td>
                                  {sua && (
                                    <td className="px-2 py-1.5 text-center">
                                      <button type="button" onClick={() => setChiPhi(prev => prev.filter(x => x.id !== c.id))}
                                        className="p-1 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer"><X size={12} /></button>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setChiTiet(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
              {['pending', 'approved'].includes(chiTiet.status) && (
                <>
                  <button onClick={luuBaoGia} disabled={dangLuu}
                    className="px-4 py-2.5 rounded-lg border border-indigo-600 text-indigo-700 text-sm font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer disabled:opacity-60">
                    Lưu báo giá
                  </button>
                  {(() => {
                    const thieuGia = dongSua.filter(d => !(d.baoGia || []).some(b => b.donGia > 0)).length;
                    const thieuNCC = dongSua.filter(d => !d.chonNCC).length;
                    const khoa = dangLuu || thieuGia > 0 || thieuNCC > 0 || dongSua.length === 0;
                    return (
                      <>
                        {thieuGia > 0 && (
                          <span className="text-[11px] text-amber-700 self-center mr-1">Còn {thieuGia} dòng chưa có báo giá</span>
                        )}
                        {thieuGia === 0 && thieuNCC > 0 && (
                          <span className="text-[11px] text-amber-700 self-center mr-1">Còn {thieuNCC} dòng chưa chốt nhà cung cấp</span>
                        )}

                        <button onClick={phatHanhDon} disabled={khoa}
                          title={khoa ? 'Cần đủ báo giá và chốt nhà cung cấp cho mọi dòng' : 'Phát hành đơn đặt hàng'}
                          className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                          {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Phát hành đơn
                        </button>
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default PurchaseRequestScreen;
