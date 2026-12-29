import React, { useState, useEffect, useRef } from 'react';
// createPortal removed - no longer needed
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Truck, User, Calendar, Trash2, QrCode, Plus, CheckCircle, Check, FileText, FileSpreadsheet, ListChecks, UploadCloud, ExternalLink, Info, Loader2, RefreshCw, Settings, MoreVertical, PackageCheck, Clock, Link2, Search } from 'lucide-react';
import {
  collection, query, where, onSnapshot, doc, setDoc, updateDoc, deleteDoc, addDoc, serverTimestamp, getDocs, getDoc
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType, cleanUndefinedFields } from '../../lib/firebase';
import { useAuth } from '../../lib/AuthContext';
import { useQuyen } from '../../lib/phanQuyen';
import { useAlert } from '../../lib/AlertContext';
import { useLanguage } from '../../lib/LanguageContext';
import { MultiImageUploader } from '../MultiImageUploader';
import { ScannerModal, ScannedResult } from '../ScannerModal';
import { LoadingExcelEditorModal } from './LoadingExcelEditorModal';
import { PKLOrder, LoadingHistory, ProjectEntry, PackingItem, type ScannedQrInfo } from '../../types';
import { formatProjectCode } from '../../lib/formatters';
import { PKLUploadModal } from './PKLUploadModal';
import { PKLPlanStatsModal } from './PKLPlanStatsModal';
import { computePlanStats, PKL_UPLOADS_COLLECTION, type PklUpload, type PlanLoadedEntry } from '../../lib/pklUpload';
import { syncItemLoadedStatus, syncInstanceLoadInfo } from '../../lib/syncLoadedStatus';
import { getPackingItemSize } from '../../lib/itemSize';
import * as XLSX from 'xlsx';
import { HANG_CONT, LOAI_CONT, anhCont, chuanHoaHangCont, chuanHoaLoaiCont, type HangCont, type LoaiCont } from '../../lib/pklContainer';
import { navigateInApp } from '../../lib/appNavigation';
import { parseCthtKienQr, parseEc1Qr } from '../../lib/qrParser';
import { parseKienQrJson } from '../../lib/kienQr';
import { parseScanInstance } from '../../lib/scanInstanceUtil';

// Chuẩn hóa rawQR khi xếp kiện lên hàng:
// Bỏ hậu tố "#X/Y" khỏi phần tên, giữ lại "|instanceIndex".
// Ví dụ: "CFS026_BQT #1/6|1" → "CFS026_BQT|1"; "CFS026_BQT #1/6" → "CFS026_BQT".
const normalizeLoadRawQR = (value: string | undefined | null): string => {
  // Bỏ junk "----EASYCABINET----" để giữ phần QR thực
  const raw = (value || '').trim().replace(/----.*----/, '').trim();
  if (!raw) return raw;
  const instMatch = raw.match(/\|(\d+)$/);
  // Chỉ lấy index từ "#X/Y" khi chuỗi không chứa "|" (bảo vệ format CTHT "id|name")
  const hashMatch = !raw.includes('|') ? raw.match(/#(\d+)\//) : null;
  const basePart = instMatch ? raw.slice(0, raw.length - instMatch[0].length) : raw;
  const baseCode = basePart.replace(/\s*#\d+\/\d+$/, '').trim();
  const idx = instMatch ? instMatch[1] : hashMatch ? hashMatch[1] : null;
  return idx ? `${baseCode}|${idx}` : baseCode;
};

// Ngày giờ hiển thị của kiện đã lên xe (Timestamp Firestore / Date / số / chuỗi ISO).
const formatLoadedTime = (value: any): string => {
  if (!value) return '';
  let date: Date | null = null;
  if (value instanceof Date) date = value;
  else if (typeof value?.toDate === 'function') { try { date = value.toDate(); } catch { date = null; } }
  else if (typeof value?.seconds === 'number') date = new Date(value.seconds * 1000);
  else if (typeof value === 'number') date = new Date(value);
  else if (typeof value === 'string') {
    const parsed = new Date(value);
    date = Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (!date || Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// Nhãn hiển thị cho loại kiện
const loadSubTypeLabel = (subType?: string): string => {
  if (subType === 'kienCTHT') return 'Kiện CTHT';
  if (subType === 'kienPhuKien') return 'Kiện Phụ kiện';
  if (subType === 'kienModule') return 'Kiện Module';
  return subType || '—';
};

// Quyết định tên kiện hiển thị khi xếp lên hàng:
// - Kiện module có "#X/Y" (vd "CFS026_BQT #1/6") hoặc kiện CTHT → giữ nguyên tên kiện packing.
// - QR dạng "prefix.product|N" → tên sản phẩm + số instance: "cfs026_light.pendant light|1" → "PENDANT LIGHT 1".
const resolveLoadDisplayName = (item: PackingItem, rawQrData?: string): string => {
  const itemName = (item?.name || '').trim();
  // Module có "#X/Y" → giữ nguyên tên kiện (không suy lại từ QR)
  if (/#\d+\/\d+/.test(itemName)) return itemName;
  // Kiện CTHT → giữ nguyên tên packing (tránh biến "ctht-xxx|FINISHED PANEL 2" thành tên khác)
  const isCtht = item?.subType === 'kienCTHT' || /^ctht-/i.test(itemName) || itemName.includes('|');
  if (isCtht) return itemName;
  // Tem chuẩn EC1 đã mang mã kiện → giữ nguyên tên kiện trong đóng gói
  if (parseEc1Qr(rawQrData || '')) return itemName || (parseEc1Qr(rawQrData || '') as any).code;
  // Còn lại → suy tên sản phẩm + instance từ QR (fallback về tên packing)
  return deriveLoadDisplayName(rawQrData || itemName) || itemName;
};

// Suy tên kiện hiển thị khi quét QR xếp lên hàng:
// - Tên đã có "#X/Y" (ví dụ "CFS026_BQT #1/6") → giữ nguyên tên.
// - QR "code|N" không có "#" → tên sản phẩm (phần sau dấu "." cuối, viết hoa) + số instance:
//   "cfs026_light.pendant light|1" → "PENDANT LIGHT 1".
// - Không có instance → trả về phần tên.
const deriveLoadDisplayName = (value: string): string => {
  const raw = (value || '').trim().replace(/----.*----/, '').trim();
  if (!raw) return raw;
  // Tem chuẩn EC1|DG|<dự án>|<loại>|<mã kiện>|<số> → dùng mã kiện, không cắt theo dấu chấm
  const ec1 = parseEc1Qr(raw);
  if (ec1) return ec1.instanceIndex ? `${ec1.code} #${ec1.instanceIndex}` : ec1.code;
  const instMatch = raw.match(/\|(\d+)$/);
  const namePart = instMatch ? raw.slice(0, raw.length - instMatch[0].length).trim() : raw;
  if (/#\d+\/\d+/.test(namePart)) return namePart;
  // Không có instance index → giữ nguyên chuỗi (bảo vệ CTHT "id|name")
  if (!instMatch) return namePart;
  const dotIdx = namePart.lastIndexOf('.');
  const productName = (dotIdx >= 0 ? namePart.substring(dotIdx + 1) : namePart).trim().toUpperCase();
  return `${productName} ${instMatch[1]}`;
};
interface PackingEntry {
  item: PackingItem;
  packingDocId: string;
  projectCode?: string;
  projectName?: string;
  /** Tên phiếu đóng gói (tiêu đề phiếu) — dùng để ưu tiên kiện thuộc đúng phiếu. */
  packingTitle?: string;
}

const isJsonQrText = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().startsWith('{');

// Kiện quét bằng tem thùng cũ có thể đã lưu nguyên chuỗi JSON vào name/rawQR.
// Đọc ra thông tin bên trong để hiển thị tên kiện / dự án / cụm thay vì chuỗi JSON.
const parseEntryQrJson = (entry: any) => {
  for (const value of [entry?.name, entry?.rawQR, entry?.qrInfo?.raw]) {
    if (!isJsonQrText(value)) continue;
    const info = parseKienQrJson(value as string);
    if (info) return info;
  }
  return null;
};

// Kiện CTHT / phụ kiện lưu dạng "ctht_<id>|LEN, FILLER 3/3" → tách id và tên đọc được
const CTHT_QR_RE = /^((?:ctht|acc|kien)[-_][^|]*)\|(.+)$/i;
const isCthtQrText = (value: unknown): boolean =>
  typeof value === 'string' && CTHT_QR_RE.test(value.trim());
const parseEntryCthtQr = (entry: any): { id: string; name: string } | null => {
  for (const value of [entry?.rawQR, entry?.name]) {
    if (!isCthtQrText(value)) continue;
    const m = (value as string).trim().match(CTHT_QR_RE);
    if (m) return { id: m[1].trim(), name: m[2].trim() };
  }
  return null;
};

// Id kiện nhúng trong tem QR: phần trước dấu "|" của tem "<id>|<tên kiện>"
// (ctht-…, ctht_…, acc-…, kien_ctht_…), hoặc chính chuỗi nếu nó là id kiện.
const temItemIdFromQr = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const raw = value.trim().replace(/----.*----/, '').trim();
  if (!raw) return '';
  const barIdx = raw.indexOf('|');
  if (barIdx > 0) {
    const id = raw.slice(0, barIdx).trim();
    return /^(?:ctht|acc|kien)[-_][^|]*$/i.test(id) ? id : '';
  }
  return /^(?:ctht|acc|kien)[-_][^|\s]+$/i.test(raw) ? raw : '';
};

// Cụm nằm trong id CTHT do trang Đóng gói sinh ra:
// `ctht-auto-<cụm>-<timestamp>-<số>` → "<cụm>"; id khác → chuỗi rỗng.
const clusterFromCthtId = (id: string): string => {
  const m = (id || '').trim().match(/^(?:ctht|acc|kien)[-_]auto-(.+)-(\d{10,})-(\d+)$/i);
  return m ? m[1].trim() : '';
};

// Tách mã kiện gốc + số cá thể từ tên/QR đã lưu.
// Ví dụ: "AUG_DIBE #6/6" → { code: "aug_dibe", index: 6 };
//        "AUG_DIBE|6" → { code: "aug_dibe", index: 6 };
//        "AUG_DIBE 6" (tên đã rút gọn) → { code: "aug_dibe", index: 6 }.
const tachMaKienVaSo = (value: unknown): { code: string; index: number | null } => {
  let raw = typeof value === 'string' ? value.trim().replace(/----.*----/, '').trim() : '';
  if (!raw) return { code: '', index: null };
  let index: number | null = null;
  const hash = raw.match(/#(\d+)\/\d+/);
  if (hash) index = parseInt(hash[1], 10);
  const bar = raw.match(/\|(\d+)$/);
  if (bar) {
    if (index == null) index = parseInt(bar[1], 10);
    raw = raw.slice(0, raw.length - bar[0].length);
  }
  raw = raw.replace(/\s*#\d+\/\d+$/, '').trim();
  // Tên đã suy từ QR dạng "<mã> <số>" (vd "AUG_DIBE 6")
  if (index == null) {
    const spaceNum = raw.match(/^(.*\S)\s+(\d+)$/);
    if (spaceNum) {
      index = parseInt(spaceNum[2], 10);
      raw = spaceNum[1].trim();
    }
  }
  return { code: raw.toLowerCase(), index };
};

// Kiện phải xác định được dự án hoặc cụm mới được hiển thị trên phiếu lên hàng.
const hasLocationInfo = (data: { projectCode?: string; cluster?: string }): boolean =>
  Boolean((data.projectCode || '').trim() || (data.cluster || '').trim());

// Chuẩn hoá thông tin hiển thị của 1 kiện đã lên xe:
// - Bóc JSON tem thùng (dữ liệu cũ) thành tên kiện / dự án / cụm.
// - Đối chiếu kiện đóng gói hiện tại để lấy tên kiện và kích thước đúng.
const resolveEntryDisplay = (entry: any, packing: PackingEntry[], projectEntries: ProjectEntry[] = []) => {
  const json = parseEntryQrJson(entry);
  const ctht = parseEntryCthtQr(entry);
  const nameIsJson = isJsonQrText(entry?.name);
  const rawIsJson = isJsonQrText(entry?.rawQR);
  const nameIsCtht = isCthtQrText(entry?.name);
  const rawIsCtht = isCthtQrText(entry?.rawQR);
  // Tem chuẩn EC1: EC1|DG|<mã dự án>|<loại>|<mã>|<index?> — tên đọc được lấy từ mã trên tem
  // Tem EC1 có thể nằm ở name (dữ liệu mới) hoặc chỉ ở rawQR (dữ liệu cũ đã lưu tên rút gọn)
  const ec1 = parseEc1Qr(String(entry?.name || '')) || parseEc1Qr(String(entry?.rawQR || ''));
  const tenEc1 = ec1 ? (ec1.instanceIndex ? `${ec1.code} #${ec1.instanceIndex}` : ec1.code) : '';

  const kien = normalizeLoadRawQR(
    ctht?.name
    || json?.kien
    || (!rawIsJson && !rawIsCtht && !ec1 ? entry?.rawQR || '' : ''),
  );
  const plainName = !nameIsJson && !nameIsCtht && !ec1 ? (entry?.name || '').trim() : '';

  const idTrenPhieu = String(entry?.id || '').trim();
  const idTrongTemCtht = String(ctht?.id || '').trim();
  const temId = [entry?.rawQR, entry?.qrInfo?.raw].map(temItemIdFromQr).find(Boolean) || '';
  const tenCumTem = (temId ? clusterFromCthtId(temId) : '').trim();
  const nhomKienTrungTen = (plainName || kien)
    ? packing.filter(p => (p.item?.name || '').trim().toLowerCase() === (plainName || kien).toLowerCase())
    : [];
  const cumCuaKien = (entry?.cluster || json?.cluster || tenCumTem || '').trim().toLowerCase();
  const maDuAnCuaKien = (entry?.projectCode || json?.project || ec1?.projectCode || '').trim().toLowerCase();
  const byId = [idTrenPhieu, idTrongTemCtht, temId]
    .filter(Boolean)
    .map(id => packing.find(p => String(p.item?.id || '').trim() === id))
    .find(Boolean);
  const byTemId = temId ? packing.find(p => String(p.item?.id || '').trim() === temId) : undefined;
  const byRawQR = kien
    ? packing.find(p => normalizeLoadRawQR(p.item?.rawQR || '').toLowerCase() === kien.toLowerCase())
    : undefined;
  // Khớp theo tên chỉ là phương án cuối: ưu tiên cùng cụm, rồi cùng dự án
  const byName = nhomKienTrungTen.find(p => cumCuaKien && (p.item?.cluster || '').trim().toLowerCase() === cumCuaKien)
    || nhomKienTrungTen.find(p => maDuAnCuaKien && (p.projectCode || '').trim().toLowerCase() === maDuAnCuaKien)
    || nhomKienTrungTen[0];
  // Tem EC1: khớp kiện đóng gói theo mã trên tem (kèm số cá thể nếu tem có ghi)
  const ungVienEc1 = ec1
    ? packing.filter(p => String(p.item?.name || '').trim().toLowerCase().replace(/\s*#\d+\/\d+$/, '').trim() === ec1.code.toLowerCase())
    : [];
  const byEc1 = ec1
    ? ungVienEc1.find(p => {
        if (ec1.instanceIndex == null) return true;
        const m = String(p.item?.name || '').match(/#(\d+)\//);
        return m ? parseInt(m[1], 10) === ec1.instanceIndex : true;
      })
      || ungVienEc1.find(p => (p.projectCode || '').trim().toLowerCase() === (ec1.projectCode || '').trim().toLowerCase())
      || ungVienEc1[0]
    : undefined;
  // Mã module gốc + số cá thể (dữ liệu cũ lưu tên đã rút gọn, vd "AUG_DIBE 6")
  const tach = ec1
    ? { code: ec1.code.trim().toLowerCase(), index: ec1.instanceIndex ?? null }
    : tachMaKienVaSo(plainName || kien || entry?.rawQR || '');
  // Dữ liệu dự án của module: cụm, kích thước, số cá thể (ưu tiên đúng dự án của kiện)
  const ungVienDuAn = tach.code
    ? projectEntries.filter(e => (e.moduleCode || '').trim().toLowerCase() === tach.code)
    : [];
  const duAnModule = ungVienDuAn.find(e => maDuAnCuaKien && (e.projectCode || '').trim().toLowerCase() === maDuAnCuaKien)
    || ungVienDuAn[0];
  const tongModule = Number(duAnModule?.quantity) || 1;
  // Tên theo đúng quy tắc trang Đóng gói: "<moduleCode> #<i>/<tổng>" khi module có nhiều cá thể
  const tenTheoDuAn = duAnModule
    ? (tongModule > 1 && tach.index
        ? `${String(duAnModule.moduleCode || '').trim()} #${tach.index}/${tongModule}`
        : String(duAnModule.moduleCode || '').trim())
    : '';
  const rawQRTheoDuAn = duAnModule
    ? (tongModule > 1 && tach.index
        ? `${String(duAnModule.moduleCode || '').trim()}|${tach.index}`
        : String(duAnModule.moduleCode || '').trim())
    : '';
  const ungVienMaKien = tach.code
    ? packing.filter(p => String(p.item?.name || '').trim().toLowerCase().replace(/\s*#\d+\/\d+$/, '').trim() === tach.code)
    : [];
  const byMaKien = ungVienMaKien.find(p => {
      if (tach.index == null) return true;
      const m = String(p.item?.name || '').match(/#(\d+)\//);
      return m ? parseInt(m[1], 10) === tach.index : true;
    })
    || ungVienMaKien.find(p => maDuAnCuaKien && (p.projectCode || '').trim().toLowerCase() === maDuAnCuaKien)
    || ungVienMaKien[0];
  const match = byId || byTemId || byRawQR || byEc1 || byName || byMaKien;

  // rawQR do người dùng sửa tay trong modal thông tin kiện → giữ nguyên, không lấy lại từ Đóng gói
  const rawQRThuCong = entry?.rawQREdited ? String(entry?.rawQR || '').trim() : '';
  // Kiện CTHT/phụ kiện: rawQR hiển thị đúng mã gốc "ctht_<id>|TÊN KIỆN"
  const cthtRaw = [match?.item?.rawQR, entry?.rawQR, entry?.name].find(isCthtQrText) as string | undefined;
  const rawQRGoc = rawQRThuCong || (ctht
    ? (cthtRaw || '').trim() || ctht.name
    : normalizeLoadRawQR(match?.item?.rawQR || rawQRTheoDuAn || kien || plainName || tenEc1));
  // Tem EC1: hiển thị mã kiện + số cá thể thay cho chuỗi tem dài
  const rawQR = !rawQRThuCong && !ctht && ec1 && parseEc1Qr(rawQRGoc)
    ? (ec1.instanceIndex ? `${ec1.code}|${ec1.instanceIndex}` : ec1.code)
    : rawQRGoc;
  const name = match?.item?.name
    || tenTheoDuAn
    || plainName
    || (ctht ? ctht.name : '')
    || tenEc1
    || deriveLoadDisplayName(kien || json?.kien || '')
    || kien;
  // Ưu tiên dữ liệu đóng gói hiện tại, rồi tới dữ liệu dự án, rồi thông tin trên tem
  const cluster = (match?.item?.cluster || duAnModule?.cluster || json?.cluster || tenCumTem || entry?.cluster || '').trim();
  // Kích thước: kiện đóng gói → module trong dự án
  const kichThuoc = (obj: any): string => {
    const w = Number(obj?.w ?? obj?.pWidth ?? 0);
    const d = Number(obj?.d ?? obj?.pDepth ?? 0);
    const h = Number(obj?.h ?? obj?.pHeight ?? 0);
    return w > 0 && d > 0 && h > 0 ? `${w}x${d}x${h}` : '';
  };
  const size = kichThuoc(match?.item) || kichThuoc(duAnModule);
  const projectCode = (match?.projectCode || json?.project || ec1?.projectCode || entry?.projectCode || '').trim();
  const projectName = (match?.projectName || entry?.projectName || '').trim();
  const subType = entry?.subType || match?.item?.subType || json?.type || (ctht ? 'kienCTHT' : 'kienModule');

  // Dòng thông tin tem QR: dữ liệu cũ chưa có qrInfo thì dựng lại từ JSON đã đọc
  const qrInfo: ScannedQrInfo | undefined = entry?.qrInfo || (json
    ? {
        raw: [entry?.name, entry?.rawQR].find(isJsonQrText) as string || '',
        project: (json.project || '').trim(),
        cluster: (json.cluster || '').trim(),
        kien: (json.kien || '').trim(),
        type: json.type || 'kienModule',
      }
    : undefined);

  return { id: entry?.id, name, cluster, rawQR, projectCode, projectName, subType, qrInfo, size };
};


interface PKLDetailScreenProps {
 pkl: PKLOrder;
 onBack: () => void;
 projectEntries: ProjectEntry[];
 isGuest?: boolean;
}

export function PKLDetailScreen({
 pkl,
 onBack,
 projectEntries,
 isGuest = false,
}: PKLDetailScreenProps) {
 const { user, userProfile, hasRole } = useAuth();
 const quyen = useQuyen();
 // Quyền up ảnh phương tiện của phiếu lên hàng (PKL): Admin, Phòng Kế hoạch hoặc vị trí được giao bước "Up ảnh phiếu lên hàng (PKL)"
 const laKeHoach = quyen.vaiTro.some(v => ['planning_manager', 'vt_truong_phong_ke_hoach', 'vt_nhan_vien_ke_hoach'].includes(v));
 const duocUpAnhPhuongTien = !isGuest && (quyen.laAdmin || laKeHoach || quyen.duocDuyet('up_anh_phieu_len_hang'));
  const { t } = useLanguage();
 const { showSuccess, showError, showWarning, showConfirm } = useAlert();

 // State
 const [currentPkl, setCurrentPkl] = useState<PKLOrder>(pkl);
  // Phiếu PKL (Excel đóng gói) đã up — đối chiếu kiện đã lên xe (port từ 1116)
  const [planUpload, setPlanUpload] = useState<PklUpload | null>(null);
  const [showPklUpload, setShowPklUpload] = useState(false);
  const [showPlanStats, setShowPlanStats] = useState(false);

  // Nạp phiếu PKL đã up: ưu tiên uploadedPklId của phiếu, nếu không có thì lấy bản mới nhất của dự án trong phiếu
  useEffect(() => {
    let cancelled = false;
    const napPhieuPkl = async () => {
      try {
        const uploadedId = (currentPkl as any).uploadedPklId;
        if (uploadedId) {
          const snap = await getDoc(doc(db, PKL_UPLOADS_COLLECTION, String(uploadedId)));
          if (!cancelled && snap.exists()) {
            setPlanUpload({ ...(snap.data() as any), id: snap.id } as PklUpload);
            return;
          }
        }
        const codes: string[] = [
          ...(((currentPkl as any).projectCodes as string[]) || []),
          (currentPkl as any).projectCode,
        ].filter(Boolean);
        if (!codes.length) return;
        for (const code of Array.from(new Set(codes))) {
          const snap = await getDocs(
            query(collection(db, PKL_UPLOADS_COLLECTION), where('projectCodes', 'array-contains', code))
          );
          if (cancelled) return;
          if (snap.empty) continue;
          const docs = snap.docs.slice().sort((a, b) => {
            const ta = (a.data() as any)?.createdAt?.toMillis?.() || 0;
            const tb = (b.data() as any)?.createdAt?.toMillis?.() || 0;
            return tb - ta;
          });
          if (docs[0]) {
            setPlanUpload({ ...(docs[0].data() as any), id: docs[0].id } as PklUpload);
            return;
          }
        }
      } catch (err) {
        console.warn('[Phiếu PKL] Không tải được phiếu đã up:', err);
      }
    };
    napPhieuPkl();
    return () => {
      cancelled = true;
    };
  }, [(currentPkl as any).uploadedPklId, (currentPkl as any).projectCode, JSON.stringify((currentPkl as any).projectCodes || [])]);
 const [allPackingItems, setAllPackingItems] = useState<{ item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string }[]>([]);
 const [loadingHistories, setLoadingHistories] = useState<LoadingHistory[]>([]);
 const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
 const [isReceiveScannerOpen, setIsReceiveScannerOpen] = useState(false);
 const [receivedKeys, setReceivedKeys] = useState<Set<string>>(new Set());
 const [showLoadingExcelEditor, setShowLoadingExcelEditor] = useState(false);
 const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
 const [selectedItemToVerify, setSelectedItemToVerify] = useState<{ item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string } | null>(null);
 const [verificationImages, setVerificationImages] = useState<string[]>([]);
 const [isSavingLoading, setIsSavingLoading] = useState(false);
  const [centeredToast, setCenteredToast] = useState<{ show: boolean; message: string }>({ show: false, message: '' });

 // Search state inside Modal chọn kiện
 const [selectSearchTerm, setSelectSearchTerm] = useState('');

  // Suy luận cụm cho kiện khi quét QR/thêm thủ công:
  // 1) Lấy từ kiện packing, 2) Tra projectEntries theo mã module (ưu tiên rawQrData chứa mã thật), 3) Tìm kiện khác cùng tên có cụm
  const resolveClusterForItem = (item: PackingItem, rawQrData?: string): string => {
    if (item?.cluster) return item.cluster;
    // rawQrData chứa mã module thật (vd "CFS026_BQT|1") nên ưu tiên trước tên hiển thị đã derive
    const candidates = [rawQrData, item?.name];
    for (const cand of candidates) {
      if (!cand) continue;
      const baseName = cand
        .replace(/\s*#\d+\/\d+$/, '')
        .replace(/\|\d+$/, '')
        .trim()
        .toLowerCase();
      if (!baseName) continue;
      // Tra cứu từ dữ liệu dự án (projectEntries) theo mã module
      const entry = projectEntries.find(e => (e.moduleCode || '').trim().toLowerCase() === baseName);
      if (entry?.cluster) return entry.cluster;
    }
    // Tìm kiện khác cùng tên trong đóng gói có cụm
    const sibling = allPackingItems.find(x => x.item?.cluster && (x.item.name || '').trim().toLowerCase() === (item?.name || '').trim().toLowerCase());
    if (sibling?.item?.cluster) return sibling.item.cluster;
    return '';
  };

  // Ghi thông tin phiếu lên hàng (PKL) vào ĐÚNG kiện trong phiếu đóng gói theo packingDocId + item.id
  const markPackingItemLoaded = async (packingDocId: string, itemId: string, displayLabel: string) => {
    if (!packingDocId || !itemId || !currentPkl.id) return;
    try {
      const packSnap = await getDoc(doc(db, 'packing', packingDocId));
      if (!packSnap.exists()) return;
      const packItems = (packSnap.data() as any)?.items || [];
      const pIdx = packItems.findIndex((it: any) => it.id === itemId);
      if (pIdx === -1) return;
      const updated = [...packItems];
      updated[pIdx] = {
        ...updated[pIdx],
        loaded: true,
        loadedBy: displayLabel,
        loadedPklCode: currentPkl.pklCode,
        loadedPklId: currentPkl.id,
      };
      await updateDoc(doc(db, 'packing', packingDocId), { items: updated });
    } catch (err) {
      console.error('[PKL] markPackingItemLoaded error:', err);
    }
  };

  // Bản gom theo packingDocId: mỗi phiếu đóng gói chỉ đọc/ghi 1 lần, tránh lost update khi xếp hàng loạt
  const markPackingItemsLoadedBatch = async (entries: { packingDocId: string; itemId: string }[], displayLabel: string) => {
    if (!currentPkl.id) return;
    const byDoc: Record<string, string[]> = {};
    entries.forEach(e => {
      if (!e.packingDocId || !e.itemId) return;
      if (!byDoc[e.packingDocId]) byDoc[e.packingDocId] = [];
      byDoc[e.packingDocId].push(e.itemId);
    });
    for (const [packingDocId, itemIds] of Object.entries(byDoc)) {
      try {
        const packSnap = await getDoc(doc(db, 'packing', packingDocId));
        if (!packSnap.exists()) continue;
        const packItems = (packSnap.data() as any)?.items || [];
        const updated = [...packItems];
        let changed = false;
        itemIds.forEach(itemId => {
          const pIdx = updated.findIndex((it: any) => it.id === itemId);
          if (pIdx === -1) return;
          updated[pIdx] = {
            ...updated[pIdx],
            loaded: true,
            loadedBy: displayLabel,
            loadedPklCode: currentPkl.pklCode,
            loadedPklId: currentPkl.id,
          };
          changed = true;
        });
        if (changed) {
          await updateDoc(doc(db, 'packing', packingDocId), { items: updated });
        }
      } catch (err) {
        console.error('[PKL] markPackingItemsLoadedBatch error:', err);
      }
    }
  };




 // Bulk loading states
 const [isBulkLoadModalOpen, setIsBulkLoadModalOpen] = useState(false);
 const [bulkItemsToLoad, setBulkItemsToLoad] = useState<{ item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string }[]>([]);
 const [bulkVerificationImages, setBulkVerificationImages] = useState<string[]>([]);

 // States for Editing PKL Info inside details view
 const [isEditModalOpen, setIsEditModalOpen] = useState(false);
 const [editVehicleInfo, setEditVehicleInfo] = useState('');
 // Loại + hãng container của phiếu (phiếu cũ chưa lưu → 40ft, cont thường)
 const [editContainerType, setEditContainerType] = useState<LoaiCont>('40ft');
 const [editContainerBrand, setEditContainerBrand] = useState<HangCont>('generic');
 const [editNote, setEditNote] = useState('');
 const [editProjectName, setEditProjectName] = useState('');
 const [editProjectCodes, setEditProjectCodes] = useState<string[]>([]);
 const [editProjectCodeInput, setEditProjectCodeInput] = useState('');

 // Print report state
 const handleExportExcel = () => {
 const dateStr = new Date().toLocaleDateString('vi-VN');
 const projName = currentPkl.projectName || currentPkl.projectId || 'N/A';
 const title = `PACKINGLIST ${projName} ${dateStr}`;

 // Tính toán trước rồi mới sort
 const computedRows = reportItems.map((item) => {
 const matchedPkg = allPackingItems.find(x => x.item.name === item.name);
 const pkg = matchedPkg?.item;

 const dVal = pkg?.d || item.dimensions?.split(' x ')[1] || '0';
 const wVal = pkg?.w || item.dimensions?.split(' x ')[0] || '0';
 const hVal = pkg?.h || item.dimensions?.split(' x ')[2] || '0';
 const weight = Number(pkg?.weight || item.weight || 0);

 const dNum = parseFloat(String(dVal)) || 0;
 const wNum = parseFloat(String(wVal)) || 0;
 const hNum = parseFloat(String(hVal)) || 0;
 const cbm = (dNum * wNum * hNum) / 1000000000;
 const qty = item.quantity || 1;

 let unit = item.unit || '-';
 const nameParts = item.name.split('_');
 if (nameParts.length > 0) {
 let raw = nameParts[0].toUpperCase().trim();
 raw = raw.replace(/ELMB/gi, 'BLDG').replace(/BLMB/gi, 'BLDG').replace(/ELM/gi, 'BLDG');
 unit = raw;
 }

 let cabinetType = item.name;
 const dotIdx = item.name.lastIndexOf('.');
 if (dotIdx >= 0) {
 cabinetType = item.name.substring(dotIdx + 1).trim().toUpperCase();
 } else if (nameParts.length > 1) {
 cabinetType = nameParts.slice(1).join('_').toUpperCase();
 }

 const projectCode = item.projectCode || '-';
 const project = item.projectName || projName;
 const area = item.cluster || '-';

 return { projectCode, project, unit, area, cabinetType, dNum, wNum, hNum, weight, qty, cbm };
 });

 // Sort: PROJECT > CỤM > TÊN
 computedRows.sort((a, b) => {
 const pA = a.project.toLowerCase();
 const pB = b.project.toLowerCase();
 if (pA !== pB) return pA.localeCompare(pB, 'vi');

 const aA = a.area.toLowerCase();
 const aB = b.area.toLowerCase();
 if (aA !== aB) return aA.localeCompare(aB, 'vi');

 const cA = a.cabinetType.toLowerCase();
 const cB = b.cabinetType.toLowerCase();
 return cA.localeCompare(cB, 'vi', { numeric: true });
 });

 let totalQty = 0;
 let totalWeight = 0;
 let totalCBM = 0;

 const rows: any[][] = [];
 rows.push(['', '', title, '', '', '', '', '', '', '', '', '', '']);
 rows.push([]);
 rows.push(['STT', 'PROJECT', 'UNIT', 'AREA', 'CABINET TYPE/\nPRODUCT NAME', 'DIMENSIONS', '', '', "Q'TY", 'GROSS WEIGHT\n(Kg)', 'CBM\n(M3)', 'NOTE', '']);
 rows.push(['', '', '', '', '', 'D', 'W', 'H', '', '', '', '', '']);

 computedRows.forEach((r, idx) => {
 totalQty += r.qty;
 totalWeight += r.weight * r.qty;
 totalCBM += r.cbm * r.qty;
 rows.push([
 idx + 1, r.project, r.unit, r.area, r.cabinetType,
 r.dNum || '', r.wNum || '', r.hNum || '', r.qty,
 r.weight || '', r.cbm > 0 ? Math.round(r.cbm * 10000) / 10000 : '', ''
 ]);
 });

 rows.push(['', '', '', '', '', '', 'TOTAL', '', totalQty, Math.round(totalWeight * 10) / 10, Math.round(totalCBM * 10000) / 10000, '', '']);

 const wb = XLSX.utils.book_new();
 const ws = XLSX.utils.aoa_to_sheet(rows);

 // Áp dụng màu sắc cho header (rows 2-3) - vàng cam FFC000
 const headerStyle = { patternType: 'solid' as const, fgColor: { rgb: 'FFC000' } };
 for (let c = 0; c <= 12; c++) {
 const addr2 = XLSX.utils.encode_cell({ r: 2, c });
 const addr3 = XLSX.utils.encode_cell({ r: 3, c });
 if (ws[addr2]) ws[addr2].s = headerStyle;
 if (ws[addr3]) ws[addr3].s = headerStyle;
 }

 // Màu cho TOTAL row - vàng sáng FFFF00
 const totalStyle = { patternType: 'solid' as const, fgColor: { rgb: 'FFFF00' } };
 const totalRowIdx = rows.length - 1;
 for (let c = 5; c <= 10; c++) {
 const addr = XLSX.utils.encode_cell({ r: totalRowIdx, c });
 if (ws[addr]) ws[addr].s = totalStyle;
 }

 ws['!merges'] = [
 { s: { r: 0, c: 2 }, e: { r: 0, c: 11 } },
 { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } },
 { s: { r: 2, c: 1 }, e: { r: 3, c: 1 } },
 { s: { r: 2, c: 2 }, e: { r: 3, c: 2 } },
 { s: { r: 2, c: 3 }, e: { r: 3, c: 3 } },
 { s: { r: 2, c: 4 }, e: { r: 3, c: 4 } },
 { s: { r: 2, c: 5 }, e: { r: 2, c: 7 } },
 { s: { r: 2, c: 8 }, e: { r: 3, c: 8 } },
 { s: { r: 2, c: 9 }, e: { r: 3, c: 9 } },
 { s: { r: 2, c: 10 }, e: { r: 3, c: 10 } },
 { s: { r: 2, c: 11 }, e: { r: 3, c: 11 } },
 { s: { r: totalRowIdx, c: 5 }, e: { r: totalRowIdx, c: 7 } },
 ];

 ws['!cols'] = [
 { wch: 5 }, { wch: 22 }, { wch: 10 }, { wch: 16 }, { wch: 22 },
 { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 6 }, { wch: 14 },
 { wch: 10 }, { wch: 12 }, { wch: 5 }
 ];

 XLSX.utils.book_append_sheet(wb, ws, 'Packing List');
 XLSX.writeFile(wb, `PKL_${currentPkl.pklCode || 'Report'}_${new Date().toISOString().slice(0, 10)}.xlsx`);
 showSuccess('Đã xuất file Excel thành công!');
 };

  const [isSyncing, setIsSyncing] = useState(false);
  // Thao tác khác trong chi tiết phiếu (menu 3 chấm)
  const [showDetailActions, setShowDetailActions] = useState(false);
  // Kiện đóng gói còn lại chưa lên xe
  const [showRemainingModal, setShowRemainingModal] = useState(false);
  // Thêm kiện thủ công từ danh sách kiện đóng gói chưa lên
  const [showThemKienModal, setShowThemKienModal] = useState(false);
  const [themKienSearch, setThemKienSearch] = useState('');
  // Kiện đã bốc đang xem thông tin đầy đủ
  const [loadedInfoRow, setLoadedInfoRow] = useState<any | null>(null);
 const [loadedNameFilter, setLoadedNameFilter] = useState('');
  // Sửa rawQR của kiện ngay trong modal thông tin kiện (null = không sửa)
  const [editRawQR, setEditRawQR] = useState<string | null>(null);
  const [isRefreshingData, setIsRefreshingData] = useState(false);
  const scanLockRef = useRef(false);

  const handleClearCthtRawQR = async () => {
  if (!user || !currentPkl.id) return;
  showConfirm({
  title: "XÓA RAWQR KIỆN CTHT",
  message: "Xóa rawQR của tất cả kiện CTHT (rawQR bắt đầu bằng 'ctht-') trong phiếu lên hàng?",
  onConfirm: async () => {
  setIsSyncing(true);
  try {
  const currentManual = [...((currentPkl as any).manualItems || [])];
  const currentScanQR = [...((currentPkl as any).scanQRItems || [])];
  let clearedCount = 0;

  for (let i = 0; i < currentManual.length; i++) {
    if ((currentManual[i].rawQR || '').toLowerCase().startsWith('ctht-')) {
    console.log(`[CTHT-QR] Xóa rawQR: "${currentManual[i].name}" "${currentManual[i].rawQR}"`);
    currentManual[i] = { ...currentManual[i], rawQR: '' };
    clearedCount++;
    }
  }
  for (let i = 0; i < currentScanQR.length; i++) {
    if ((currentScanQR[i].rawQR || '').toLowerCase().startsWith('ctht-')) {
    console.log(`[CTHT-QR] Xóa rawQR: "${currentScanQR[i].name}" "${currentScanQR[i].rawQR}"`);
    currentScanQR[i] = { ...currentScanQR[i], rawQR: '' };
    clearedCount++;
    }
  }

  if (clearedCount > 0) {
    await setDoc(doc(db, 'loading', currentPkl.id), {
    scanQRItems: currentScanQR,
    manualItems: currentManual,
    }, { merge: true });
    showSuccess(`Đã xóa rawQR cho ${clearedCount} kiện CTHT!`);
  } else {
    showSuccess('Không có kiện CTHT nào cần xóa rawQR.');
  }
  } catch (err: any) {
  console.error('[CTHT-QR] Clear error:', err);
  showError('Lỗi xóa rawQR: ' + err.message);
  } finally {
  setIsSyncing(false);
  }
  }
  });
  };

  // Đồng bộ rawQR: duyệt từng kiện trong danh sách kiện lên Hàng,
  // tìm cụm + kiện tương ứng bên đóng gói rồi cập nhật rawQR để đồng bộ với nhau.
  const handleSyncRawQR = async () => {
  if (!user || !currentPkl.id) return;
  showConfirm({
  title: "ĐỒNG BỘ RAWQR + THÔNG TIN PHIẾU LÊN HÀNG",
  message: "Duyệt từng kiện trong phiếu lên hàng: tìm kiện tương ứng bên đóng gói, lấy rawQR từ đóng gói (trừ kiện đã sửa tay — mã sửa tay sẽ được ghi ngược vào đóng gói) và ghi thông tin phiếu lên hàng vào kiện bên đóng gói (giống khi quét QR xếp kiện)?",
  onConfirm: async () => {
  setIsSyncing(true);
  try {
  const manualItems = [...((currentPkl as any).manualItems || [])];
  const scanQRItems = [...((currentPkl as any).scanQRItems || [])];
  let updatedCount = 0;
  let notFoundCount = 0;

  const normalize = (val: string) => (val || '').trim().toLowerCase();
  const displayLabel = userProfile?.ten_that
  ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
  : (user?.displayName || 'Anonymous');

  // Tìm kiện tương ứng bên đóng gói theo mã dự án + cụm + tên
  const findPackingMatch = (loadedItem: any): { item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string } | null => {
  // 1. Khớp theo rawQR là chính (mã QR thực tế hai bên phải trùng nhau)
  const loadedRawQR = normalizeLoadRawQR(loadedItem.rawQR || '').toLowerCase().trim();
  if (loadedRawQR) {
  const cungRawQR = allPackingItems.filter(x => normalizeLoadRawQR(x.item?.rawQR || '').toLowerCase().trim() === loadedRawQR);
  // Trùng rawQR (hiếm) → ưu tiên kiện cùng cụm
  const byRawQR = cungRawQR.find(x => normalize(x.item?.cluster || '') === normalize(loadedItem.cluster)) || cungRawQR[0];
  if (byRawQR) return byRawQR;
  }
  // 2. Khớp theo id kiện đóng gói
  if (loadedItem.id) {
  const byId = allPackingItems.find(x => x.item?.id === loadedItem.id);
  if (byId) return byId;
  }
  const loadedName = normalize(loadedItem.name);
  if (!loadedName) return null;
  const loadedCluster = normalize(loadedItem.cluster);
  const loadedProjectCode = normalize(loadedItem.projectCode) || normalize(currentPkl.projectId);
  // Khớp theo mã kiện gốc + số cá thể: lên hàng cũ lưu tên rút gọn "AUG_DIBE 6",
  // đóng gói lưu "AUG_DIBE #6/6" → so theo mã + số, không so nguyên tên.
  const tachLH = tachMaKienVaSo(loadedItem.rawQR || loadedItem.name);
  if (tachLH.code) {
  const ungVien = allPackingItems.filter(x => {
  const t = tachMaKienVaSo(x.item?.rawQR || x.item?.name || '');
  return t.code === tachLH.code;
  });
  const theoSo = ungVien.find(x => {
  if (tachLH.index == null) return true;
  const t = tachMaKienVaSo(x.item?.rawQR || x.item?.name || '');
  return t.index === tachLH.index;
  })
  || ungVien.find(x => loadedProjectCode && normalize(x.projectCode || '') === loadedProjectCode)
  || ungVien[0];
  if (theoSo) return theoSo;
  }
  // Ưu tiên 1: khớp chính xác mã dự án + cụm + tên
  if (loadedProjectCode) {
  const projClusterMatch = allPackingItems.find(x =>
  normalize(x.projectCode || '') === loadedProjectCode &&
  normalize(x.item?.name || '') === loadedName &&
  normalize(x.item?.cluster || '') === loadedCluster
  );
  if (projClusterMatch) return projClusterMatch;
  }
  // Ưu tiên 2: khớp cụm + tên (không cần mã dự án)
  const clusterMatch = allPackingItems.find(x =>
  normalize(x.item?.name || '') === loadedName &&
  normalize(x.item?.cluster || '') === loadedCluster
  );
  if (clusterMatch) return clusterMatch;
  // Ưu tiên 3: khớp mã dự án + tên
  if (loadedProjectCode) {
  const projNameMatch = allPackingItems.find(x =>
  normalize(x.projectCode || '') === loadedProjectCode &&
  normalize(x.item?.name || '') === loadedName
  );
  if (projNameMatch) return projNameMatch;
  }

  // Fallback an toàn: chỉ khớp tên khi kiện lên hàng không có cụm,
  // hoặc khi có đúng 1 kiện đóng gói trùng tên (tránh sync nhầm kiện).
  if (!loadedCluster) {
  const byName = allPackingItems.find(x => normalize(x.item?.name || '') === loadedName);
  if (byName) return byName;
  } else {
  const nameMatches = allPackingItems.filter(x => normalize(x.item?.name || '') === loadedName);
  if (nameMatches.length === 1) {
  return nameMatches[0];
  }
  }
  return null;
  };

  // Gom các kiện cần ghi thông tin phiếu lên hàng theo từng phiếu đóng gói,
  // ghi đúng kiện theo id (tránh sync nhầm kiện CTHT trùng tên ở các cụm khác nhau).
  const packingByDoc: Record<string, { itemId?: string; rawQR?: string }[]> = {};

  // Ghi trực tiếp thông tin phiếu lên hàng vào ĐÚNG kiện bên đóng gói theo id.
  // Mỗi phiếu đóng gói chỉ đọc/ghi 1 lần để tránh ghi đè lẫn nhau (lost update).
  const markPackingItemsLoaded = async () => {
  for (const [packingDocId, matches] of Object.entries(packingByDoc)) {
  const packSnap = await getDoc(doc(db, 'packing', packingDocId));
  if (!packSnap.exists()) continue;
  const packItems = (packSnap.data() as any)?.items || [];
  const updatedPackItems = [...packItems];
  let changed = false;
  for (const m of matches) {
  const pIdx = updatedPackItems.findIndex((it: any) => it.id === m.itemId);
  if (pIdx === -1) continue;
  updatedPackItems[pIdx] = {
  ...updatedPackItems[pIdx],
  loaded: true,
  loadedBy: displayLabel,
  loadedPklCode: currentPkl.pklCode,
  loadedPklId: currentPkl.id,
  // rawQR sửa tay trên phiếu lên hàng → ghi ngược lại vào kiện đóng gói
  // rawQR sửa tay trên phiếu lên hàng → ghi vào đóng gói kèm cờ để không bị tính lại
  ...(m.rawQR ? { rawQR: m.rawQR, rawQREdited: true } : {}),
  };
  changed = true;
  }
  if (changed) {
  await updateDoc(doc(db, 'packing', packingDocId), { items: updatedPackItems });
  }
  }
  };

  const syncPromises: Promise<void>[] = [];

  const syncItems = (arr: any[]) => {
  for (let i = 0; i < arr.length; i++) {
  const matched = findPackingMatch(arr[i]);
  // Không tìm thấy kiện tương ứng bên đóng gói → đếm vào notFound
  if (!matched) {
  notFoundCount++;
  continue;
  }
  const pkgProjectCode = matched.projectCode || arr[i].projectCode || currentPkl.projectId || '';
  const itemName = arr[i].name || matched.item.name || '';
  // 1. Đồng bộ rawQR từ đóng gói vào kiện lên hàng (nếu kiện đóng gói có rawQR)
  const pkgRawQR = matched.item?.rawQR || '';
  const ownRawQR = normalizeLoadRawQR(arr[i].rawQR || '');
  // Kiện đã sửa tay rawQR trong modal thông tin kiện → giữ mã này và ghi ngược vào đóng gói
  const manualRawQR = arr[i].rawQREdited && ownRawQR && ownRawQR !== pkgRawQR ? ownRawQR : '';
  if (manualRawQR) {
  if (arr[i].rawQR !== manualRawQR) arr[i] = { ...arr[i], rawQR: manualRawQR };
  updatedCount++;
  } else if (pkgRawQR && arr[i].rawQR !== pkgRawQR) {
  arr[i] = { ...arr[i], rawQR: normalizeLoadRawQR(pkgRawQR) };
  updatedCount++;
  }
  // 2. Gom kiện để ghi thông tin phiếu lên hàng vào ĐÚNG kiện bên đóng gói theo id
  if (matched.packingDocId) {
  if (!packingByDoc[matched.packingDocId]) packingByDoc[matched.packingDocId] = [];
  packingByDoc[matched.packingDocId].push({
  itemId: matched.item?.id,
  ...(manualRawQR && manualRawQR !== pkgRawQR ? { rawQR: manualRawQR } : {}),
  });
  }
  // 3. Ghi loadInfo vào instance tương ứng trong project config (giống khi quét QR)
  syncPromises.push(syncInstanceLoadInfo(itemName, matched.item.instanceIndex, pkgProjectCode, {
  pklId: currentPkl.id!,
  pklCode: currentPkl.pklCode,
  loadedAt: new Date(),
  loadedBy: displayLabel,
  vehicleInfo: currentPkl.vehicleInfo
  }, projectEntries));
  }
  };
  syncItems(manualItems);
  syncItems(scanQRItems);

  await markPackingItemsLoaded();
  await Promise.allSettled(syncPromises);

  if (updatedCount === 0 && notFoundCount === 0) {
  showSuccess('Tất cả kiện đã khớp rawQR và thông tin phiếu lên hàng đã được ghi vào đóng gói.');
  return;
  }
  if (updatedCount === 0 && notFoundCount > 0) {
  showWarning(`Không tìm thấy kiện đóng gói tương ứng cho ${notFoundCount} kiện. Kiểm tra lại cụm/tên kiện lên hàng.`);
  return;
  }

  await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields({
  manualItems,
  scanQRItems,
  }));

  showSuccess(notFoundCount > 0
  ? `Đã đồng bộ rawQR cho ${updatedCount} kiện và ghi thông tin phiếu vào đóng gói. ${notFoundCount} kiện chưa tìm thấy tương ứng bên đóng gói.`
  : `Đã đồng bộ rawQR và ghi thông tin phiếu lên hàng vào đóng gói cho ${updatedCount} kiện!`);
  } catch (err: any) {
  console.error('[SYNC-RAWQR] Error:', err);
  showError('Lỗi đồng bộ rawQR: ' + err.message);
  } finally {
  setIsSyncing(false);
  }
  }
  });
  };


 useEffect(() => {
 if (isEditModalOpen) {
 setEditVehicleInfo(currentPkl.vehicleInfo || '');
 setEditNote(currentPkl.note || '');
 setEditProjectName(currentPkl.projectName || '');
 setEditProjectCodes(currentPkl.projectCodes || []);
 setEditProjectCodeInput('');
 setEditContainerType(chuanHoaLoaiCont((currentPkl as any).containerType));
 setEditContainerBrand(chuanHoaHangCont((currentPkl as any).containerBrand));
 }
 }, [isEditModalOpen, currentPkl]);

 // Lưu cấu hình vào localStorage
 // Hàm bóc tách thông tin từ tên kiện gỗ
 const parseItemDimensionsAndInfo = (name: string) => {
 let w = "0";
 let d = "0";
 let h = "0";
 let unit = "BLDG1";
 let area = "KITCHEN";
 let cabinetType = "T1";

 const rPrefix = /W\s*(\d+)\s*D\s*(\d+)\s*H\s*(\d+)/i;
 const matchPrefix = (name || '').match(rPrefix);
 if (matchPrefix) {
 w = matchPrefix[1];
 d = matchPrefix[2];
 h = matchPrefix[3];
 } else {
 const rCross = /(\d+)\s*[xX*]\s*(\d+)\s*[xX*]\s*(\d+)/;
 const matchCross = (name || '').match(rCross);
 if (matchCross) {
 w = matchCross[1];
 d = matchCross[2];
 h = matchCross[3];
 }
 }

 const rType = /\b(T\d+|MC\d+|B\d+|U\d+|D\d+|A\d+)\b/i;
 const matchType = (name || '').match(rType);
 if (matchType) {
 cabinetType = matchType[1].toUpperCase();
 } else {
 const rTypeBeforeW = /\b([a-zA-Z]+\d+)\s+W\d+/i;
 const matchTypeW = (name || '').match(rTypeBeforeW);
 if (matchTypeW) {
 cabinetType = matchTypeW[1].toUpperCase();
 }
 }

 const upperName = (name || '').toUpperCase();
 let matchedArea = "";
 if (upperName.includes("PRIB")) {
 matchedArea = "PRIME BATH";
 } else if (upperName.includes("PRI")) {
 matchedArea = "PRIME VANITY";
 } else if (upperName.includes("BAT1")) {
 matchedArea = "BATH 1";
 } else if (upperName.includes("BAT2")) {
 matchedArea = "BATH 2";
 } else if (upperName.includes("COT")) {
 matchedArea = "COAT";
 } else if (upperName.includes("KIT")) {
 matchedArea = "KITCHEN";
 } else if (upperName.includes("ISL")) {
 matchedArea = "ISLAND";
 } else if (upperName.includes("LVR")) {
 matchedArea = "LIVING ROOM";
 } else if (upperName.includes("POWD")) {
 matchedArea = "POWDER ROOM";
 } else if (upperName.includes("LRB")) {
 matchedArea = "LR BAR";
 } else if (upperName.includes("ENP")) {
 matchedArea = "ENTRY PROFILE";
 }

 if (matchedArea) {
 area = matchedArea;
 } else {
 const rArea = /\b(KITCHEN|BEDROOM|LIVING|WC|TOILET|LPN|PK|PN|DINING|BẾP|KHÁCH|NGỦ)\b/i;
 const matchArea = (name || '').match(rArea);
 if (matchArea) {
 let areaVal = matchArea[1].toUpperCase();
 if (areaVal === 'BẾP') areaVal = 'KITCHEN';
 if (areaVal === 'NGỦ' || areaVal === 'LPN' || areaVal === 'PN') areaVal = 'BEDROOM';
 if (areaVal === 'KHÁCH' || areaVal === 'PK' || areaVal === 'LIVING') areaVal = 'LIVINGROOM';
 area = areaVal;
 }
 }

 const rUnit = /(BLDG\s*\d+|APARTMENT\s*\d+|ROOM\s*\d+|P\d{3}|L\d+|T\d+|BẦU|TẦNG\s*\d+)/i;
 const matchUnit = (name || '').match(rUnit);
 if (matchUnit) {
 unit = matchUnit[1].toUpperCase().replace(/\s+/g, '');
 }

 return { w, d, h, unit, area, cabinetType };
 };

 const handleDeletePkl = () => {
 if (!hasRole('admin')) {
 showError("Chỉ tài khoản Admin mới có quyền xóa phiếu lên hàng này.");
 return;
 }

 showConfirm({
 title: "XÓA PHIẾU LÊN HÀNG (PKL)",
 message: `Bạn có chắc chắn muốn xóa vĩnh viễn phiếu PKL "${currentPkl.pklCode}" không? Thao tác này sẽ dỡ bỏ toàn bộ tất cả kiện hàng trên xe.`,
 onConfirm: async () => {
 setIsSavingLoading(true);
 try {
 if (!currentPkl.id) return;
 const q = query(
 collection(db, 'loading_histories'),
 where('pklId', '==', currentPkl.id)
 );
 const snap = await getDocs(q);
 const deletePromises = snap.docs.map(historyDoc => deleteDoc(doc(db, 'loading_histories', historyDoc.id)));
 await Promise.all(deletePromises);

 await deleteDoc(doc(db, 'loading', currentPkl.id));

 const displayLabel = userProfile?.ten_that
 ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
 : (user?.displayName || 'Anonymous');

 await addDoc(collection(db, 'activities'), {
 userId: user?.uid || 'system',
 userName: displayLabel,
 userEmail: user?.email || '',
 action: 'Xóa phiếu PKL',
 details: `Xóa vĩnh viễn phiếu lên hàng PKL: ${currentPkl.pklCode} thuộc dự án ${currentPkl.projectId}`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });

 showSuccess(`Đã xóa thành công phiếu PKL ${currentPkl.pklCode}.`);
 onBack();
 } catch (error: any) {
 console.error(error);
 showError("Lỗi hệ thống khi xóa phiếu PKL: " + error.message);
 } finally {
 setIsSavingLoading(false);
 }
 }
 });
 };

  // Loại + hãng container của phiếu (phiếu cũ chưa lưu → 40ft, cont thường)
  const containerType = chuanHoaLoaiCont((currentPkl as any).containerType);
  const containerBrand = chuanHoaHangCont((currentPkl as any).containerBrand);

 const handleSaveEdit = async () => {
 if (!user || !currentPkl.id) return;
 setIsSavingLoading(true);
 try {
 await updateDoc(doc(db, 'loading', currentPkl.id), {
 vehicleInfo: editVehicleInfo,
 containerType: editContainerType,
 containerBrand: editContainerBrand,
 note: editNote,
 projectName: editProjectName || currentPkl.projectName || '',
 projectCodes: editProjectCodes,
 });

 const displayLabel = userProfile?.ten_that
 ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
 : (user.displayName || 'Anonymous');

 await addDoc(collection(db, 'activities'), {
 userId: user.uid,
 userName: displayLabel,
 userEmail: user.email,
 action: 'Cập nhật phiếu PKL',
 details: `Cập nhật PKL ${currentPkl.pklCode}: Sửa thông tin xe/tài xế trong chi tiết phiếu`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });

 setIsEditModalOpen(false);
 showSuccess("Đã cập nhật thông tin phiếu PKL thành công.");
 } catch (error) {
 handleFirestoreError(error, OperationType.UPDATE, 'loading');
 } finally {
 setIsSavingLoading(false);
 }
 };

 // 1. Đồng bộ thông tin PKL này trong realtime
 useEffect(() => {
 if (!pkl.id) return;
 const unsub = onSnapshot(doc(db, 'loading', pkl.id), (docSnap) => {
 if (docSnap.exists()) {
 setCurrentPkl({ id: docSnap.id, ...docSnap.data() } as PKLOrder);
 }
 });
 return unsub;
 }, [pkl.id]);

 // 2. Tải kiện đã đóng gói - loc theo gioi han du an cua phieu PKL
 useEffect(() => {
 const q = query(
 collection(db, 'packing')
 );
 const unsub = onSnapshot(q, (snapshot) => {
 const lists = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as any));
 const pklProjectCodes = (currentPkl.projectCodes || []).map(c => c.toLowerCase().trim());
 const hasProjectLimit = pklProjectCodes.length > 0 && !pklProjectCodes.includes('all');
 const allItems: { item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string }[] = [];
 lists.forEach(list => {
 const listPC = (list.projectCode || '').toLowerCase().trim();
 if (hasProjectLimit && listPC && !pklProjectCodes.includes(listPC)) {
 return;
 }
 // Phiếu lên hàng của xưởng đối tác: chỉ lấy kiện đóng gói của xưởng đó
 if ((currentPkl as any).xuongDoiTacId && list.xuongDoiTacId !== (currentPkl as any).xuongDoiTacId) return;
 if (list.items) {
 list.items.forEach((it: PackingItem) => {
 allItems.push({
 item: it,
 packingDocId: list.id,
 projectCode: list.projectCode || '',
 projectName: list.projectName || ''
 });
 });
 }
 });
 setAllPackingItems(allItems as any);
 }, (err) => handleFirestoreError(err, OperationType.GET, 'packing'));
 return unsub;
 }, [currentPkl.projectCodes, (currentPkl as any).xuongDoiTacId]);

 // 3. Tải lịch sử lên xe của PKL hiện tại
 useEffect(() => {
 if (!currentPkl.id) return;
 const q = query(
 collection(db, 'loading_histories'),
 where('pklId', '==', currentPkl.id)
 );
 const unsub = onSnapshot(q, (snapshot) => {
 const histories = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as LoadingHistory));
 setLoadingHistories(histories);
 }, (err) => handleFirestoreError(err, OperationType.GET, 'loading_histories'));
 return unsub;
 }, [currentPkl.id]);

 // Lấy ra danh sách các ID kiện đã được xếp trong PKL bất kỳ (để chặn bốc trùng)
 // Thực tế, để chính xác, ta sẽ truy vấn tất cả loading_histories
 const [allLoadedPackageIds, setAllLoadedPackageIds] = useState<string[]>([]);
 useEffect(() => {
 const unsub = onSnapshot(collection(db, 'loading_histories'), (snapshot) => {
 const ids = snapshot.docs.map(docSnap => docSnap.data().packageId as string);
 setAllLoadedPackageIds(ids);
 });
 return unsub;
 }, []);



 // Update ảnh tổng thể Overall Images của xe
 const handleOverallImagesChange = async (newImages: string[]) => {
 if (!currentPkl.id) return;
 if (!duocUpAnhPhuongTien) {
 showError(t('Bạn không có quyền up ảnh cho phiếu lên hàng. Cần quyền "Up ảnh phiếu lên hàng (PKL)".'));
 return;
 }
 try {
 await updateDoc(doc(db, 'loading', currentPkl.id), {
 overallImages: newImages
 });
 showSuccess("Đã cập nhật ảnh tổng thể phương tiện thành công.");
 } catch (err: any) {
 // Rules chỉ cho admin / đóng gói ghi `loading`: người được phân quyền khác (vd Kế hoạch) lưu qua máy chủ
 if (err?.code === 'permission-denied') {
 try {
 const token = await auth.currentUser?.getIdToken();
 if (!token) throw new Error(t('Phiên đăng nhập đã hết. Đăng nhập lại.'));
 const r = await fetch('/api/up-anh-pkl', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
 body: JSON.stringify({ pklId: currentPkl.id, images: newImages }),
 });
 const j = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => ({} as any)) : null;
 if (!j) throw new Error(t('Máy chủ chưa bật chức năng lưu ảnh phiếu lên hàng: cần chạy bản trên Vercel và khai báo biến FIREBASE_SERVICE_ACCOUNT.'));
 if (!r.ok || !j.ok) throw new Error(j.error || t('Không lưu được ảnh phương tiện.'));
 showSuccess("Đã cập nhật ảnh tổng thể phương tiện thành công.");
 return;
 } catch (e2: any) {
 showError(e2?.message || t('Có lỗi xảy ra khi lưu ảnh phương tiện.'));
 return;
 }
 }
 showError(`${t('Có lỗi xảy ra khi lưu ảnh phương tiện.')} (${err?.code || err?.message || ''})`);
 }
 };

 // Mở modal xác minh ảnh chụp khi xếp hàng



 // Xử lý logic xếp kiện lên xe (Lưu Lịch sử & Update mảng PKL)
 const handleConfirmLoadToVehicle = async () => {
 if (!user || !selectedItemToVerify || !currentPkl.id) return;

 const item = selectedItemToVerify.item;

 setIsSavingLoading(true);
 try {
 const displayLabel = userProfile?.ten_that
 ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
 : (user.displayName || 'Anonymous');

 const matchedPkgInfo = allPackingItems.find(x => x.item.id === item.id);
 const pkgProjectCode = (matchedPkgInfo as any)?.projectCode || currentPkl.projectId || '';
 const pkgProjectName = (matchedPkgInfo as any)?.projectName || currentPkl.projectName || '';
 const rawQrData = item.rawQR || '';

 await addDoc(collection(db, 'loading_histories'), {
 packageId: `${item.id}_${Date.now()}`,
 packageName: item.name,
 pklId: currentPkl.id,
 pklCode: currentPkl.pklCode,
 loadedBy: displayLabel,
 loadedAt: serverTimestamp(),
 verificationImages: verificationImages,
 projectCode: pkgProjectCode,
 projectName: pkgProjectName,
 rawQrData: normalizeLoadRawQR(rawQrData || item.name)
 });

  // Lưu metadata kiện vào manualItems
  const existingManual = (currentPkl as any).manualItems || [];
  if (!existingManual.some((m: any) => m.id === item.id)) {
    const currentProjectCodes = currentPkl.projectCodes || [];
    const manualEntry = {
      id: item.id,
      name: item.name,
      cluster: resolveClusterForItem(item, rawQrData),
      subType: item.subType || 'kienModule',
      rawQR: normalizeLoadRawQR(item.rawQR || rawQrData || item.name),
      projectCode: pkgProjectCode,
      projectName: pkgProjectName,
    };
    const updateData: any = {
      manualItems: [...existingManual, manualEntry]
    };
    if (pkgProjectCode && !currentProjectCodes.includes(pkgProjectCode)) {
      updateData.projectCodes = [...currentProjectCodes, pkgProjectCode];
    }
    await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields(updateData));

    syncItemLoadedStatus(item.name, true, displayLabel, pkgProjectCode, currentPkl.pklCode, currentPkl.id);
  }

 // Ghi thông tin phiếu lên hàng vào ĐÚNG kiện trong phiếu đóng gói (theo id)

 await markPackingItemLoaded(selectedItemToVerify.packingDocId, item.id, displayLabel);

 

 syncInstanceLoadInfo(item.name, item.instanceIndex, pkgProjectCode, {
   pklId: currentPkl.id!,
   pklCode: currentPkl.pklCode,
   loadedAt: new Date(),
   loadedBy: displayLabel,
   vehicleInfo: currentPkl.vehicleInfo,
 }, projectEntries);

 await addDoc(collection(db, 'activities'), {
 userId: user.uid,
 userName: displayLabel,
 userEmail: user.email,
 action: 'Xếp kiện lên xe',
 details: `PKL: ${currentPkl.pklCode} | Chất kiện: ${item.name} (${item.cluster || 'N/A'})`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });

 setCenteredToast({ show: true, message: `Đã xếp kiện "${item.name}" lên xe!` });
 setTimeout(() => setCenteredToast({ show: false, message: '' }), 2500);

 setIsVerifyModalOpen(false);
 setSelectedItemToVerify(null);
 setVerificationImages([]);
 } catch (err: any) {
 console.error(err);
 showError("Lỗi hệ thống khi bốc xếp lên xe: " + err.message);
 } finally {
 setIsSavingLoading(false);
 }
 };

 // Xử lý xếp HÀNG LOẠT nhiều kiện cùng tên lên xe
 const handleBulkConfirmLoad = async () => {
 if (!user || bulkItemsToLoad.length === 0 || !currentPkl.id) return;

 if (bulkVerificationImages.length === 0) {
 showWarning("Yêu cầu chụp/tải lên tối thiểu 1 ảnh xác minh trước khi xếp hàng loạt lên xe.");
 return;
 }

 setIsSavingLoading(true);
 try {
 const displayLabel = userProfile?.ten_that
 ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
 : (user.displayName || 'Anonymous');

 const loadedIds: string[] = [];
 const loadedNames: string[] = [];

  for (const entry of bulkItemsToLoad) {
  const pkgProjectCode = entry.projectCode || currentPkl.projectId || '';
  const pkgProjectName = entry.projectName || currentPkl.projectName || '';

  await addDoc(collection(db, 'loading_histories'), {
  packageId: entry.item.id,
  packageName: entry.item.name,
  pklId: currentPkl.id,
  pklCode: currentPkl.pklCode,
  loadedBy: displayLabel,
  loadedAt: serverTimestamp(),
  verificationImages: bulkVerificationImages,
  projectCode: pkgProjectCode,
  projectName: pkgProjectName,
    rawQrData: normalizeLoadRawQR(entry.item.rawQR || entry.item.name)
  });

  loadedIds.push(entry.item.id);

  loadedNames.push(entry.item.name);
  }

  // Ghi thông tin phiếu lên hàng vào ĐÚNG kiện trong phiếu đóng gói (theo id, gom theo phiếu đóng gói)
  await markPackingItemsLoadedBatch(bulkItemsToLoad.map(e => ({ packingDocId: e.packingDocId, itemId: e.item.id })), displayLabel);

  // Update manualItems trên PKL
  const existingManual = (currentPkl as any).manualItems || [];
  const newManualEntries = bulkItemsToLoad
    .filter(entry => !existingManual.some((m: any) => m.id === entry.item.id))
    .map(entry => ({
      id: entry.item.id,
      name: entry.item.name,
      cluster: resolveClusterForItem(entry.item),
      subType: entry.item.subType || 'kienModule',
      rawQR: normalizeLoadRawQR(entry.item.rawQR || entry.item.name),
      projectCode: entry.projectCode || currentPkl.projectId || '',
      projectName: entry.projectName || currentPkl.projectName || '',
    }));
  const bulkUpdateData: any = {};
  if (newManualEntries.length > 0) {
    bulkUpdateData.manualItems = [...existingManual, ...newManualEntries];
  }
  // Tự thêm projectCodes từ các kiện xếp hàng loạt
  const currentProjectCodes = currentPkl.projectCodes || [];
  const newProjectCodes = bulkItemsToLoad
    .map(e => e.projectCode || currentPkl.projectId || '')
    .filter(code => code && !currentProjectCodes.includes(code));
  if (newProjectCodes.length > 0) {
    bulkUpdateData.projectCodes = [...currentProjectCodes, ...newProjectCodes];
  }

  await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields(bulkUpdateData));

 // Đồng bộ trạng thái loaded sang phiếu vận đơn
 for (const entry of bulkItemsToLoad) {
  syncItemLoadedStatus(entry.item.name, true, displayLabel, entry.projectCode || currentPkl.projectId || '', currentPkl.pklCode, currentPkl.id);
 syncInstanceLoadInfo(entry.item.name, entry.item.instanceIndex, entry.projectCode || currentPkl.projectId || '', {
   pklId: currentPkl.id!,
   pklCode: currentPkl.pklCode,
   loadedAt: new Date(),
   loadedBy: displayLabel,
   vehicleInfo: currentPkl.vehicleInfo,
 }, projectEntries);
 }

 // Log activity
 const uniqueNames = [...new Set(loadedNames)];
 await addDoc(collection(db, 'activities'), {
 userId: user.uid,
 userName: displayLabel,
 userEmail: user.email,
 action: 'Xếp kiện lên xe (hàng loạt)',
 details: `PKL: ${currentPkl.pklCode} | Đã xếp ${loadedIds.length} kiện: ${uniqueNames.join(', ')}`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });

 showSuccess(`Đã xếp thành công ${loadedIds.length} kiện "${uniqueNames[0]}" lên xe!`);

 setIsBulkLoadModalOpen(false);
 setBulkItemsToLoad([]);
 setBulkVerificationImages([]);
 } catch (err: any) {
 console.error(err);
 showError("Lỗi hệ thống khi bốc xếp hàng loạt: " + err.message);
 } finally {
 setIsSavingLoading(false);
 }
 };

  // Xóa kiện khỏi PKL (Hủy bốc)
  const handleRemoveFromPkl = async (packageId: string, packageName: string) => {
  showConfirm({
  title: "HỦY BỐC KIỆN KHỎI XE",
  message: `Bạn có chắc chắn muốn dỡ kiện "${packageName}" khỏi vận xe và xóa khỏi danh sách PKL này không?`,
  onConfirm: async () => {
  try {
  if (!currentPkl.id) return;
  // 1. Tìm và xóa trong collection loading_histories
  // Query theo pklId rồi filter packageName client-side (tránh cần composite index)
  const q = query(
  collection(db, 'loading_histories'),
  where('pklId', '==', currentPkl.id)
  );
  const snap = await getDocs(q);
  const toDelete = snap.docs.filter(d => d.data().packageName === packageName);
  const deletePromises = toDelete.map(historyDoc => deleteDoc(doc(db, 'loading_histories', historyDoc.id)));
  await Promise.all(deletePromises);

 // 2. Xóa khỏi manualItems hoặc scanQRItems
 const existingManual = (currentPkl as any).manualItems || [];
 const existingScanQR = (currentPkl as any).scanQRItems || [];
 const removeUpdate: any = {};
 if (existingManual.some((m: any) => m.id === packageId)) {
   removeUpdate.manualItems = existingManual.filter((m: any) => m.id !== packageId);
 }
 if (existingScanQR.some((s: any) => s.id === packageId)) {
   removeUpdate.scanQRItems = existingScanQR.filter((s: any) => s.id !== packageId);
 }
 if (Object.keys(removeUpdate).length > 0) {
   await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields(removeUpdate));
 }

 // Đồng bộ trạng thái loaded sang phiếu vận đơn
  syncItemLoadedStatus(packageName, false, '', currentPkl.projectId || '', currentPkl.pklCode, currentPkl.id);
  syncInstanceLoadInfo(packageName, undefined, currentPkl.projectId || '', null, projectEntries);

 // 3. Log activity
 const displayLabel = userProfile?.ten_that
 ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
 : (user?.displayName || 'Anonymous');
 await addDoc(collection(db, 'activities'), {
 userId: user?.uid || 'system',
 userName: displayLabel,
 userEmail: user?.email || '',
 action: 'Hạ kiện khỏi xe',
 details: `Hạ kiện: ${packageName} khỏi PKL: ${currentPkl.pklCode}`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });

 showSuccess(`Đã dỡ kiện ${packageName} khỏi xe tải.`);
 } catch (err) {
 showError("Không thể hạ kiện khỏi xe: " + err);
 }
 }
 });
 };

 // Xử lý quét QR - hỗ trợ nhiều kiện cùng tên
  const loadItemDirectly = async (item: PackingItem, packingDocId: string, rawQrData?: string) => {
  if (!user || !currentPkl.id) return;

  setIsSavingLoading(true);
  try {
  const displayLabel = userProfile?.ten_that
  ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
  : (user.displayName || 'Anonymous');

  const matchedPkgInfo = allPackingItems.find(x => x.item.id === item.id);
  const pkgProjectCode = (matchedPkgInfo as any)?.projectCode || currentPkl.projectId || '';
  const pkgProjectName = (matchedPkgInfo as any)?.projectName || currentPkl.projectName || '';

  await addDoc(collection(db, 'loading_histories'), {
  packageId: `${item.id}_${Date.now()}`,
  packageName: resolveLoadDisplayName(item, rawQrData),
  pklId: currentPkl.id,
  pklCode: currentPkl.pklCode,
  loadedBy: displayLabel,
  loadedAt: serverTimestamp(),
  verificationImages: [],
  projectCode: pkgProjectCode,
  projectName: pkgProjectName,
  // rawQR luôn lấy tem của kiện trong Đóng gói để dữ liệu khớp bên Đóng gói
  rawQrData: normalizeLoadRawQR(item.rawQR || rawQrData || item.name)
  });

  const existingScanQR = (currentPkl as any).scanQRItems || [];
  if (!existingScanQR.some((s: any) => s.id === item.id)) {
  const currentProjectCodes = currentPkl.projectCodes || [];
  const scanEntry = {
    id: item.id,
    name: resolveLoadDisplayName(item, rawQrData),
    cluster: resolveClusterForItem(item, rawQrData),
    subType: item.subType || 'kienModule',
    rawQR: normalizeLoadRawQR(item.rawQR || rawQrData || item.name),
    projectCode: pkgProjectCode,
    projectName: pkgProjectName,
  };
  const updateData: any = {
    scanQRItems: [...existingScanQR, scanEntry]
  };
  if (pkgProjectCode && !currentProjectCodes.includes(pkgProjectCode)) {
    updateData.projectCodes = [...currentProjectCodes, pkgProjectCode];
  }
  await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields(updateData));
  }

  // Ghi thông tin phiếu lên hàng vào ĐÚNG kiện trong phiếu đóng gói (theo id)
  await markPackingItemLoaded(packingDocId, item.id, displayLabel);
  syncItemLoadedStatus(item.name, true, displayLabel, pkgProjectCode, currentPkl.pklCode, currentPkl.id);

  syncInstanceLoadInfo(item.name, item.instanceIndex, pkgProjectCode, {
    pklId: currentPkl.id!,
    pklCode: currentPkl.pklCode,
    loadedAt: new Date(),
    loadedBy: displayLabel,
    vehicleInfo: currentPkl.vehicleInfo,
  }, projectEntries);

 await addDoc(collection(db, 'activities'), {
 userId: user.uid,
 userName: displayLabel,
 userEmail: user.email,
 action: 'Xếp kiện lên xe',
 details: `PKL: ${currentPkl.pklCode} | Chất kiện: ${item.name} (${item.cluster || 'N/A'})`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });

 showSuccess(`Đã xếp kiện ${item.name} lên xe!`);
 } catch (err: any) {
 console.error(err);
 showError("Lỗi hệ thống khi bốc xếp lên xe: " + err.message);
 } finally {
 setIsSavingLoading(false);
 }
 };

  // Key lưu cục bộ (fallback khi rules quick_scan_lists chưa được deploy cho phép ghi)
  const getLocalReceiveKey = () => (user && currentPkl.id)
    ? `pkl_received_${user.uid}_${currentPkl.id}`
    : '';

  const loadLocalReceivedKeys = (): Set<string> => {
    const set = new Set<string>();
    const key = getLocalReceiveKey();
    if (!key) return set;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        JSON.parse(raw).forEach((k: string) => { if (k) set.add(k); });
      }
    } catch { /* ignore */ }
    return set;
  };

  const saveLocalReceivedKeys = (keys: Set<string>) => {
    const key = getLocalReceiveKey();
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify([...keys]));
    } catch { /* ignore */ }
  };

  // Nạp lịch sử quét QR nhận hàng của tài khoản hiện tại cho phiếu đang mở
  useEffect(() => {
    if (!user || !currentPkl.id) return;
    let active = true;
    // Khởi tạo từ localStorage trước (hoạt động ngay cả khi rules chưa deploy)
    const merged = loadLocalReceivedKeys();
    // Chỉ query 1 trường (uid) để tránh yêu cầu composite index trên collection này,
    // lọc type + pklId ở client.
    getDocs(query(
      collection(db, 'quick_scan_lists'),
      where('uid', '==', user.uid)
    )).then(snap => {
      if (!active) return;
      snap.docs.forEach(d => {
        const data = d.data();
        if (data.type !== 'customer_receive' || data.pklId !== currentPkl.id) return;
        const qr = ((data.rawQR || '') as string).toLowerCase().trim();
        if (qr) merged.add(qr);
      });
      setReceivedKeys(new Set(merged));
    }).catch(err => {
      // Rules chưa deploy / mất quyền đọc → dùng dữ liệu cục bộ
      console.warn('[PKL] load received scans (dùng localStorage):', err);
      if (active) setReceivedKeys(new Set(merged));
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, currentPkl.id]);

  // Quét QR Nhận Hàng: khớp kiện trong phiếu → tick xanh + lưu thông tin vào tài khoản khách
  const handleReceiveScan = async (result: ScannedResult) => {
    setIsReceiveScannerOpen(false);
    if (!user || !currentPkl.id) {
      console.warn('[GUEST-SCAN] Hủy scan — user hoặc pklId không hợp lệ:', { user: !!user, pklId: currentPkl.id });
      return;
    }
    const rawName = normalizeLoadRawQR(result.rawCode || result.moduleCode || '');
    if (!rawName) {
      console.warn('[GUEST-SCAN] QR không đọc được:', { rawCode: result.rawCode, moduleCode: result.moduleCode });
      showWarning(t('Không đọc được mã QR'));
      return;
    }
    const key = rawName.toLowerCase().trim();
    const savedManual = (currentPkl as any).manualItems || [];
    const savedScanQR = (currentPkl as any).scanQRItems || [];
    const pklItems = [...savedManual, ...savedScanQR];
    console.log('[GUEST-SCAN] Bắt đầu quét QR nhận hàng:', {
      rawQR: rawName,
      key,
      pklCode: currentPkl.pklCode,
      totalPklItems: pklItems.length,
      manualCount: savedManual.length,
      scanQRCount: savedScanQR.length,
      isGuest,
      user: user?.displayName || user?.email || 'unknown',
    });
    const matched = pklItems.find((it: any) => {
      const itQr = normalizeLoadRawQR(it.rawQR || '').toLowerCase().trim();
      if (itQr && itQr === key) return true;
      const itName = (it.name || '').toLowerCase().trim();
      const baseName = itName.replace(/\s*#\d+\/\d+$/, '').trim();
      const baseQr = key.replace(/\|\d+$/, '').trim();
      return itName === rawName.toLowerCase().trim() || itName === key || baseName === baseQr;
    });
    if (matched) {
      console.log('[GUEST-SCAN] Khớp kiện:', { name: matched.name, rawQR: matched.rawQR });
    } else {
      console.warn('[GUEST-SCAN] Không khớp kiện nào. Chi tiết so sánh:', {
        scannedKey: key,
        scannedRaw: rawName,
        pklItemNames: pklItems.map((it: any) => it.name),
        pklItemRawQRs: pklItems.map((it: any) => normalizeLoadRawQR(it.rawQR || '')),
      });
    }

    // ── Fallback FINISHED PANEL (chỉ áp dụng cho guest) ──
    // Nếu QR quét được (hoặc kiện trùng) có chứa "FINISHED PANEL":
    //  - Kiện trùng chưa tick → tick kiện đó.
    //  - Kiện trùng đã tick (quét trùng) → tìm kiện FINISHED PANEL khác chưa tick để tick.
    //  - Không tìm thấy kiện nào → tìm kiện FINISHED PANEL chưa tick bất kỳ.
    //  - Tất cả FINISHED PANEL đã tick → thông báo đã nhận hết.
    const scannedHasFinishedPanel = key.includes('finished panel');
    const matchedHasFinishedPanel = !!matched && (matched.name || '').toLowerCase().includes('finished panel');
    let target: any = matched;
    if (isGuest && (scannedHasFinishedPanel || matchedHasFinishedPanel)) {
      const fpItems = pklItems.filter((it: any) => (it.name || '').toLowerCase().includes('finished panel'));
      const getStoreKey = (it: any) =>
        (normalizeLoadRawQR(it.rawQR || '') || it.name || key).toLowerCase().trim();
      const untickedFp = fpItems.filter((it: any) => !receivedKeys.has(getStoreKey(it)));
      if (untickedFp.length > 0) {
        // Ưu tiên kiện khớp chính xác QR/tên chưa tick; còn lại lấy kiện FINISHED PANEL chưa tick đầu tiên
        target = untickedFp.find((it: any) =>
          getStoreKey(it) === key || (it.name || '').toLowerCase().trim() === key
        ) || untickedFp[0];
      } else if (fpItems.length > 0) {
        // Tất cả kiện FINISHED PANEL trong phiếu đã được nhận → thông báo
        showSuccess(t('Tất cả kiện FINISHED PANEL đã được nhận hàng'));
        return;
      }
    }

    if (!target) {
      console.warn('[GUEST-SCAN] Không tìm thấy kiện (sau fallback FINISHED PANEL):', {
        rawQR: rawName,
        key,
        isGuest,
        scannedHasFinishedPanel,
        matchedHasFinishedPanel,
        hasMatch: !!matched,
        matchedName: matched?.name,
        pklItemCount: pklItems.length,
        receivedCount: receivedKeys.size,
        pklCode: currentPkl.pklCode,
      });
      showWarning(t('Không tìm thấy kiện này trong phiếu lên hàng'));
      return;
    }
    // Key chuẩn theo rawQR lưu trên kiện (để tick xanh luôn khớp), fallback sang tên kiện/key quét được
    const storeKey = (normalizeLoadRawQR(target.rawQR || '') || target.name || key).toLowerCase().trim();
    if (receivedKeys.has(storeKey)) {
      console.log('[GUEST-SCAN] Kiện đã được nhận trước đó (quét trùng):', {
        name: target.name,
        storeKey,
      });
      showSuccess(t('Kiện đã được nhận hàng trước đó'));
      return;
    }
    const displayLabel = userProfile?.ten_that || userProfile?.name || user?.displayName || 'Khách hàng';
    // Luôn đánh dấu tick xanh cục bộ (kể cả khi rules chưa cho phép ghi Firestore)
    const nextKeys = new Set(receivedKeys).add(storeKey);
    setReceivedKeys(nextKeys);
    saveLocalReceivedKeys(nextKeys);
    setCenteredToast({ show: true, message: `${t('Đã nhận hàng')}: ${target.name || rawName}` });
    setTimeout(() => setCenteredToast({ show: false, message: '' }), 2500);
    try {
      // cleanUndefinedFields: loại bỏ field undefined (vd pklCode thiếu trên phiếu cũ)
      // — Firestore SDK throw lỗi nếu có field value = undefined.
      await addDoc(collection(db, 'quick_scan_lists'), cleanUndefinedFields({
        type: 'customer_receive',
        uid: user.uid,
        userName: displayLabel,
        userEmail: user.email || '',
        pklId: currentPkl.id,
        pklCode: currentPkl.pklCode,
        packageId: target.id || '',
        packageName: target.name || '',
        rawQR: storeKey,
        projectCode: target.projectCode || currentPkl.projectId || '',
        receivedAt: serverTimestamp(),
      }));
    } catch (err: any) {
      // Rules quick_scan_lists chưa được deploy trên server → ghi thất bại.
      // Dữ liệu vẫn đã lưu cục bộ (localStorage) và tick xanh hiển thị bình thường.
      console.warn('[GUEST-SCAN] Firestore save thất bại (rules chưa deploy?) — đã lưu cục bộ:', {
        error: err?.message || err,
        name: target.name,
        rawQR: storeKey,
        packageName: target.id || '',
      });
    }
  };

  const handleQRScan = (result: ScannedResult) => {
  if (scanLockRef.current) {
    console.warn('[LOAD-SCAN] Bị khóa — quét quá nhanh (1.5s cooldown):', { rawCode: result.rawCode });
    return;
  }
  scanLockRef.current = true;
  setTimeout(() => { scanLockRef.current = false; }, 1500);
  setIsQrScannerOpen(false);

  let rawName = (result.rawCode || result.moduleCode || '').trim();
  if (rawName.includes('----')) {
  rawName = rawName.split('----')[0].trim();
  }

  console.log('[LOAD-SCAN] Bắt đầu quét QR xếp lên xe:', {
    rawQR: rawName,
    pklCode: currentPkl.pklCode,
    totalPackingItems: allPackingItems.length,
  });

  // So khớp kiện theo cả tem thùng, tem tạm EC1, "Tên #X/Y" và "mã|N":
  // quy mọi dạng về (mã gốc + số cá thể) rồi so với rawQR / tên kiện đóng gói.
  const tachKhoaKien = (v: string) => {
    const p = parseScanInstance(v);
    return p
      ? { code: p.moduleCode.toLowerCase().trim(), index: p.index }
      : { code: String(v || '').toLowerCase().trim(), index: undefined as number | undefined };
  };
  const scanKeys = Array.from(new Set([
    rawName,
    result.moduleCode || '',
    result.rawCode || '',
    result.instanceId || '',
  ].map(v => String(v || '').trim()).filter(Boolean)));
  const khoaQuet = scanKeys.map(tachKhoaKien);
  const khopKien = (entry: { item: { name?: string; rawQR?: string } }): boolean => {
    const itemRaw = String((entry.item as any)?.rawQR || '').trim();
    const itemName = String(entry.item?.name || '').trim();
    const rawLower = itemRaw.toLowerCase();
    const normLower = normalizeLoadRawQR(itemRaw).toLowerCase().trim();
    if (rawLower && scanKeys.some(k => k.toLowerCase() === rawLower || k.toLowerCase() === normLower)) return true;
    const khoaKien = [itemRaw, itemName].filter(Boolean).map(tachKhoaKien);
    return khoaQuet.some(q => q.code && khoaKien.some(k => {
      if (k.code !== q.code) return false;
      if (q.index != null && k.index != null) return q.index === k.index;
      if (q.index != null && k.index == null) return false;
      return true;
    }));
  };

  // Bước 1: Match theo rawQR chính xác
  let allMatched = allPackingItems.filter(entry => {
  const itemRawQR = ((entry.item as any)?.rawQR || '').toLowerCase().trim();
  return itemRawQR && itemRawQR === rawName.toLowerCase().trim();
  });

  if (allMatched.length > 0) {
    console.log('[LOAD-SCAN] Khớp bước 1 (rawQR chính xác):', { name: allMatched[0].item.name, count: allMatched.length });
  } else {
    // Bước 2: Fallback theo tem tạm / "Tên #X/Y" / "mã|N" / mã gốc
    allMatched = allPackingItems.filter(khopKien);
    if (allMatched.length > 0) {
      console.log('[LOAD-SCAN] Khớp tem tạm / theo tên:', { name: allMatched[0].item.name, count: allMatched.length, scanKeys });
    } else {
      console.log('[LOAD-SCAN] Không khớp kiện đóng gói — thử lưu QR thô...');
    }
  }

  if (allMatched.length > 0) {
  const target = allMatched[0];
  loadItemDirectly(target.item, target.packingDocId, rawName);
  } else {
  console.warn('[LOAD-SCAN] Không khớp kiện đóng gói — lưu QR thô:', {
      scannedKey: rawName,
      cleanedKey: rawName.replace(/\|\d+$/, '').trim().toLowerCase(),
      totalPackingItems: allPackingItems.length,
      sampleItemNames: allPackingItems.slice(0, 5).map(x => x.item.name),
      sampleItemRawQRs: allPackingItems.slice(0, 5).map(x => ((x.item as any)?.rawQR || '')),
    });
  loadRawQrCode(rawName, result);
  }
  };

 // Xử lý quét QR không khớp kiện trong packing → lưu trực tiếp mã QR thô
 const loadRawQrCode = async (rawName: string, scanResult: ScannedResult) => {
 if (!user || !currentPkl.id) return;

 setIsSavingLoading(true);
 try {
 const displayLabel = userProfile?.ten_that
 ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
 : (user?.displayName || 'Anonymous');

 const displayName = deriveLoadDisplayName(rawName || scanResult.rawCode || scanResult.moduleCode || '');
 const rawQrData = normalizeLoadRawQR(scanResult.rawCode || rawName);

 const rawPkgId = `raw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

 await addDoc(collection(db, 'loading_histories'), {
 packageId: rawPkgId,
  packageName: displayName || 'QR KHONG XAC DINH',
 pklId: currentPkl.id,
 pklCode: currentPkl.pklCode,
 loadedBy: displayLabel,
 loadedAt: serverTimestamp(),
 verificationImages: [],
 projectCode: currentPkl.projectId || '',
 projectName: currentPkl.projectName || '',
 rawQrData: rawQrData,
 isRawQr: true
 });

  // Lưu metadata kiện thô vào scanQRItems
  const existingScanQR = (currentPkl as any).scanQRItems || [];
  // Suy luận cụm từ dữ liệu dự án khi quét QR thô không khớp kiện đóng gói
  const clusterGuess = resolveClusterForItem({ name: displayName || '' } as PackingItem, rawQrData);
  const scanEntry = {
  id: rawPkgId,
  name: displayName || 'QR KHONG XAC DINH',
  cluster: clusterGuess,
  subType: 'kienModule',
  rawQR: rawQrData,
  projectCode: currentPkl.projectId || '',
  projectName: currentPkl.projectName || '',
  };
  await updateDoc(doc(db, 'loading', currentPkl.id), {
  scanQRItems: [...existingScanQR, scanEntry]
  });

  await addDoc(collection(db, 'activities'), {
 userId: user.uid,
 userName: displayLabel,
 userEmail: user.email,
 action: 'Xếp kiện lên xe (QR thô)',
 details: `PKL: ${currentPkl.pklCode} | Quét QR thô: ${rawName}`,
 projectCode: currentPkl.projectId,
 timestamp: serverTimestamp()
 });  setCenteredToast({ show: true, message: `Đã thêm kiện "${displayName}" thành công!` });
 setTimeout(() => setCenteredToast({ show: false, message: '' }), 2500);
 } catch (err: any) {
 console.error('[LOAD-SCAN] Lỗi lưu QR thô:', { error: err?.message || err, rawQR: rawName });
 showError("Lỗi khi lưu mã QR: " + err.message);
 } finally {
 setIsSavingLoading(false);
 }
 };

  // Danh sách rawQR đã có trong phiếu lên hàng (dùng để ẩn kiện trùng)
 const loadedRawQRCodes = React.useMemo(() => {
   const set = new Set<string>();
   loadingHistories.forEach(h => {
     const raw = (h as any).rawQrData;
     if (raw) set.add(String(raw).toLowerCase().trim());
   });
   return set;
 }, [loadingHistories]);

 // Danh sách các kiện đã HOÀN TẤT đóng gói và còn số lượng để xếp lên xe
 const eligibleManualItems = (() => {
 const seen = new Set<string>();
 const allSavedItemIds = new Set([
   ...((currentPkl as any).manualItems || []).map((m: any) => m.id),
   ...((currentPkl as any).scanQRItems || []).map((s: any) => s.id)
 ]);
 return allPackingItems.filter(entry => {
 const name = (entry.item?.name || '').toLowerCase();
 if (seen.has(name)) return false;
 seen.add(name);
 // Ẩn nếu đã có trong manualItems hoặc scanQRItems
 if (allSavedItemIds.has(entry.item.id || '')) return false;
 // Ẩn nếu rawQR đã có trong loading_histories (trùng khi quét QR)
 if (entry.item?.rawQR && loadedRawQRCodes.has(entry.item.rawQR.toLowerCase().trim())) return false;
 return entry.item?.packed;
 });
 })();

 // Tìm kiếm kiện trong Modal thủ công
 const filteredEligibleItems = eligibleManualItems.filter(entry => {
 const search = selectSearchTerm.toLowerCase();
 return (entry.item?.name || '').toLowerCase().includes(search) ||
 (entry.item?.cluster || '').toLowerCase().includes(search) ||
 (entry.item?.rawQR || '').toLowerCase().includes(search);
 });

 const isPklProjectAll = !currentPkl.projectId || currentPkl.projectId === 'all';
 const totalToLoadCount = React.useMemo(() => {
 return allPackingItems
 .filter(i => i.item?.packed && (isPklProjectAll || i.projectCode === currentPkl.projectId))
 .reduce((sum, i) => sum + (i.item?.quantity || 1), 0);
 }, [allPackingItems, currentPkl.projectId, isPklProjectAll]);

  // Đếm kiện đã lên theo đúng khoá hiển thị của "Danh Sách Kiện Bốc Trên Xe":
  // cùng một kiện có thể bị ghi 2 lần vào manualItems và scanQRItems nên đếm thô sẽ sai.
  const loadedCount = React.useMemo(() => {
  const daGap = new Set<string>();
  return [...((currentPkl as any).manualItems || []), ...((currentPkl as any).scanQRItems || [])].filter((entry: any) => {
  const d = resolveEntryDisplay(entry, allPackingItems, projectEntries);
  if (!hasLocationInfo(d)) return false;
  const key = [d.id, d.name, d.cluster, d.projectCode].map(v => String(v || '').toLowerCase().trim()).join('|');
  if (key === '|||') return true;
  if (daGap.has(key)) return false;
  daGap.add(key);
  return true;
  }).length;
  }, [(currentPkl as any).manualItems, (currentPkl as any).scanQRItems, allPackingItems, projectEntries]);


 const reportItems = React.useMemo(() => {
 const grouped: Record<string, {
 projectCode: string;
 projectName: string;
 unit: string;
 cluster: string;
 name: string;
 quantity: number;
 dimensions: string;
 weight: number;
 isCtht: boolean;
 subItems: { name: string; quantity: number }[];
 }> = {};

 // Helper: populate grouped entry from a name + optional item
 const ensureGrouped = (nameKey: string, matchedPkg?: { item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string }) => {
 if (grouped[nameKey]) return;

 const item = matchedPkg?.item;

 const isCthtKien = item?.subType === 'kienCTHT';

 const matchedEntry = projectEntries ? projectEntries.find(e => {
 const cleanModuleCode = (e.moduleCode || '').trim().toLowerCase();
 const cleanItemName = (nameKey || '').trim().toLowerCase();
 return (item && e.id === item.id) ||
 cleanModuleCode === cleanItemName ||
 cleanItemName.includes(cleanModuleCode) ||
 cleanModuleCode.includes(cleanItemName);
 }) : null;

 let parsed = parseItemDimensionsAndInfo(nameKey);
 let defaultW = parsed.w;
 let defaultD = parsed.d;
 let defaultH = parsed.h;
 let defaultUnit = parsed.unit;
 let defaultArea = parsed.area;

 const w = matchedEntry ? (matchedEntry.pWidth || matchedEntry.width || matchedEntry.length || defaultW).toString() : defaultW;
 const d = matchedEntry ? (matchedEntry.pDepth || matchedEntry.depth || defaultD).toString() : defaultD;
 const h = matchedEntry ? (matchedEntry.pHeight || matchedEntry.height || defaultH).toString() : defaultH;

 const dimensions = `${w} x ${d} x ${h} mm`;
 const matchedParsed = matchedEntry ? parseItemDimensionsAndInfo(matchedEntry.moduleCode) : null;

 let displayUnit = matchedParsed?.unit || defaultUnit || "-";
 let displayArea = matchedParsed?.area || defaultArea || "-";
 const displayWeight = item && item.weight ? item.weight : 0;

 if (displayUnit.toUpperCase().includes('ELMB1') || displayUnit.toUpperCase().includes('BLDG1') || displayUnit.toUpperCase().includes('BLMB1') || nameKey.toUpperCase().includes('ELMB1') || nameKey.toUpperCase().includes('BLDG1')) {
 displayUnit = 'BLDG1';
 }

 const isCtht = isCthtKien ||
 displayArea.toLowerCase().includes('chi tiết hỗ trợ') ||
 displayArea.toLowerCase().includes('cấu kiện phụ') ||
 displayArea.toLowerCase().includes('ctht');

 const subItems: { name: string; quantity: number }[] = [];
 if (item?.accessories) {
 item.accessories.forEach(acc => {
 subItems.push({ name: acc.name, quantity: acc.quantity });
 });
 }

 const itemProjectName = (matchedPkg as any)?.projectName;
 const itemProjectCode = (matchedPkg as any)?.projectCode;
 const defaultProj = itemProjectName ? `${formatProjectCode(itemProjectCode)} - ${itemProjectName}` : (formatProjectCode(currentPkl.projectId) || currentPkl.projectName || "");
 let projectName = matchedEntry?.projectName || defaultProj;
 let projectCode = matchedEntry?.projectCode || itemProjectCode || currentPkl.projectId || '-';

 if (projectCode.toUpperCase().includes('ELM026') || projectName.includes('Nhiều Dự Án / Liên Kết') || projectName.includes('Nhiều Dự án')) {
 projectName = '1619 ELMHURST';
 }

 grouped[nameKey] = {
 projectCode,
 projectName,
 unit: displayUnit,
 cluster: displayArea,
 name: nameKey,
 quantity: 0,
 dimensions,
 weight: Number(displayWeight) || 0,
 isCtht,
 subItems
 };
 };

 // 1. Populate from ALL items in the PKL's manualItems + scanQRItems
 const allSavedReportItems = [...((currentPkl as any).manualItems || []), ...((currentPkl as any).scanQRItems || [])];
 allSavedReportItems.forEach(savedItem => {
 const matched = allPackingItems.find(x => x.item.id === savedItem.id) || allPackingItems.find(x => (x.item.name || '').toLowerCase() === (savedItem.name || '').toLowerCase());
 if (matched) {
 ensureGrouped(matched.item.name, matched);
 if (grouped[matched.item.name]) {
 grouped[matched.item.name].quantity += (matched.item.quantity || 1);
 }
 } else {
 ensureGrouped(savedItem.name);
 if (grouped[savedItem.name]) {
 grouped[savedItem.name].quantity += 1;
 }
 }
 });

 // 2. Include items from loading_histories that may not be in manualItems/scanQRItems (raw QR items)
 loadingHistories.forEach(history => {
 const pkgName = history.packageName;
 if (pkgName && !grouped[pkgName.toLowerCase()]) {
 ensureGrouped(pkgName, allPackingItems.find(x => x.item.name === pkgName));
 }
 });

 return Object.values(grouped).sort((a, b) => {
 const projA = (a.projectName || a.projectCode || '').toLowerCase();
 const projB = (b.projectName || b.projectCode || '').toLowerCase();
 if (projA !== projB) return projA.localeCompare(projB, 'vi');

 const unitA = (a.unit || '').toLowerCase();
 const unitB = (b.unit || '').toLowerCase();
 if (unitA !== unitB) return unitA.localeCompare(unitB, 'vi', { numeric: true });

 const areaA = (a.cluster || '').toLowerCase();
 const areaB = (b.cluster || '').toLowerCase();
 if (areaA !== areaB) return areaA.localeCompare(areaB, 'vi');

 const cabA = (a.name.lastIndexOf('.') >= 0 ? a.name.substring(a.name.lastIndexOf('.') + 1) : a.name).toLowerCase();
 const cabB = (b.name.lastIndexOf('.') >= 0 ? b.name.substring(b.name.lastIndexOf('.') + 1) : b.name).toLowerCase();
 return cabA.localeCompare(cabB, 'vi', { numeric: true });
 });
 }, [loadingHistories, allPackingItems, projectEntries, currentPkl]);

  // Kiện đã lên xe của phiếu này (để đối chiếu với phiếu PKL đã up)
  const planLoadedEntries = React.useMemo<PlanLoadedEntry[]>(() => {
    return allPackingItems
      .filter((e) => !!(e.item as any)?.loaded)
      .map((e) => ({
        id: (e.item as any)?.id,
        name: (e.item as any)?.name || '',
        cluster: (e.item as any)?.cluster,
        projectCode: e.projectCode || (e.item as any)?.projectCode,
        rawQR: (e.item as any)?.rawQR,
      }))
      .filter((e) => !!e.name) as PlanLoadedEntry[];
  }, [allPackingItems]);

  // Tiến độ đối chiếu với phiếu PKL đã up (đã lên / chưa lên / ngoài danh sách)
  const planStats = React.useMemo(
    () => (planUpload ? computePlanStats(planUpload.items, planLoadedEntries) : null),
    [planUpload, planLoadedEntries]
  );

  // Tiến độ lên hàng cho thùng container:
  // - Có phiếu PKL đã up → đối chiếu theo danh sách chuẩn của phiếu (đã lên / tổng kiện).
  // - Chưa up → dùng bộ đếm sẵn có: kiện đã bốc lên xe (manualItems + scanQRItems)
  //   trên tổng kiện đã đóng gói của dự án.
  const daLenPhieu = planStats ? planStats.loaded : loadedCount;
  const tongKienPhieu = planStats ? planStats.total : totalToLoadCount;

  // Chuẩn hoá tên kiện để so khớp: bỏ hậu tố thứ tự ("#2/2" hoặc " 2/2"), gộp khoảng trắng,
  // không phân biệt hoa thường — tên trên phiếu đóng gói và trên tem QR thường khác nhau đúng phần này.
  const chuanHoaTenKien = (v: any) => String(v || '')
    .replace(/\s*#\s*\d+\s*\/\s*\d+\s*$/, '')
    .replace(/\s+\d+\s*\/\s*\d+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  // rawQR của các kiện đã bốc lên xe thuộc phiếu này (đã chuẩn hoá)
  const loadedRawQRSet = React.useMemo(() => {
    const all = [...((currentPkl as any).manualItems || []), ...((currentPkl as any).scanQRItems || [])];
    const set = new Set<string>();
    all.forEach((e: any) => {
      const raw = normalizeLoadRawQR(e?.rawQR || '').toLowerCase().trim();
      if (raw) set.add(raw);
    });
    return set;
  }, [(currentPkl as any).manualItems, (currentPkl as any).scanQRItems]);

  /** Kiện đóng gói chưa lên xe (chưa đánh dấu loaded và chưa nằm trong danh sách đã bốc của phiếu này) */
  const remainingPackingItems = React.useMemo(() => {
    return allPackingItems
      .filter((e) => {
        const it: any = e.item;
        if (!it) return false;
        if (it.loaded === true || String(it.loadedPklId || '').trim() || String(it.loadedPklCode || '').trim()) return false;
        const raw = normalizeLoadRawQR(it.rawQR || '').toLowerCase().trim();
        if (raw && loadedRawQRSet.has(raw)) return false;
        return true;
      })
      .sort((a, b) => {
        const pa = String(a.projectCode || '').toLowerCase();
        const pb = String(b.projectCode || '').toLowerCase();
        if (pa !== pb) return pa.localeCompare(pb, 'vi');
        const ca = String(a.item.cluster || '').toLowerCase();
        const cb = String(b.item.cluster || '').toLowerCase();
        if (ca !== cb) return ca.localeCompare(cb, 'vi');
        return String(a.item.name || '').localeCompare(String(b.item.name || ''), 'vi', { numeric: true });
      });
  }, [allPackingItems, loadedRawQRSet]);

  /** Kiện chưa lên xe, lọc theo ô tìm của modal thêm kiện thủ công */
  const themKienOptions = React.useMemo(() => {
    const term = themKienSearch.trim().toLowerCase();
    if (!term) return remainingPackingItems;
    return remainingPackingItems.filter((e: any) => [
      e.item?.name, e.item?.cluster, e.projectCode, e.packingTitle, e.item?.rawQR,
    ].filter(Boolean).join(' ').toLowerCase().includes(term));
  }, [remainingPackingItems, themKienSearch]);

  // Tìm TẤT CẢ kiện trong các phiếu đóng gói khớp với một kiện của phiếu lên hàng.
  // Cùng một kiện có thể nằm ở nhiều phiếu (phiếu được sao chép → item dùng chung id,
  // hoặc trùng tên kiện), nên phải cập nhật mọi phiếu khớp để màn Đóng Gói nào cũng thấy.
  const cacKienDongGoiKhop = (q: { id?: string; name?: string; cluster?: string; projectCode?: string; rawQR?: string }): any[] => {
    const norm = (v: any) => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const id = String(q.id || '').trim();
    const idTem = String(q.rawQR || '').split('|')[0].trim();

    // 1. Trùng id kiện (id trên phiếu hoặc id nằm trong tem QR)
    const theoId = allPackingItems.filter((e: any) => {
      const idKien = String(e.item?.id || '').trim();
      const idTemKien = String(e.item?.rawQR || '').split('|')[0].trim();
      return (id && idKien === id) || (idTem && (idKien === idTem || idTemKien === idTem));
    });
    if (theoId.length > 0) return theoId;

    // 2. Trùng tên kiện (bỏ hậu tố thứ tự ở cả hai phía)
    const ten = chuanHoaTenKien(q.name);
    if (!ten) return [];
    let ds = allPackingItems.filter((e: any) => chuanHoaTenKien(e.item?.name) === ten);
    if (ds.length === 0) {
      // Tên đầy đủ chỉ nằm trong tem QR của kiện đóng gói
      ds = allPackingItems.filter((e: any) => chuanHoaTenKien(String(e.item?.rawQR || '').split('|')[1]) === ten);
    }
    if (ds.length <= 1) return ds;

    // Ưu tiên cùng cụm ghi trên kiện
    const cum = norm(q.cluster);
    const theoCum = cum ? ds.filter((e: any) => norm(e.item?.cluster) === cum) : [];
    if (theoCum.length > 0) ds = theoCum;
    if (ds.length <= 1) return ds;

    // Ưu tiên phiếu đóng gói trùng tên phiếu lên hàng / tên file PKL đã up (vd PO03 → PO03_ADDPANEL).
    const tenPhieu = [
      chuanHoaTenKien(currentPkl.projectName),
      chuanHoaTenKien(String((currentPkl as any).uploadedPklFileName || '').replace(/\.(xlsx|xls)$/i, '')),
    ].filter(Boolean);
    const theoTenPhieu = ds.filter((e: any) => {
      const tenP = chuanHoaTenKien(e.packingTitle);
      if (!tenP) return false;
      return tenPhieu.some((t) => tenP.includes(t) || t.includes(tenP));
    });
    if (theoTenPhieu.length > 0) ds = theoTenPhieu;
    if (ds.length <= 1) return ds;

    // Cuối cùng: ưu tiên cùng dự án
    const codes = [norm(q.projectCode), ...(currentPkl.projectCodes || []).map((c: string) => norm(c))].filter(Boolean);
    const theoDuAn = ds.filter((e: any) => codes.includes(norm(e.projectCode)));
    return theoDuAn.length > 0 ? theoDuAn : ds;
  };

  /**
   * Ghi thông tin phiếu lên hàng vào kiện đóng gói.
   * Một lần đọc/ghi cho mỗi phiếu đóng gói, tránh lost update.
   */
  const ghiPhieuVaoDongGoi = async (
    danhSach: { entry: any; qrInfo?: ScannedQrInfo }[],
    displayLabel: string,
  ): Promise<{ capNhat: number; daDung: number; khongTimThay: number; phieuCapNhat: string[]; loi: string[] }> => {
    const theoPhieu: Record<string, { itemId: string; entry: any; qrInfo?: ScannedQrInfo }[]> = {};
    const daGom = new Set<string>();
    let khongTimThay = 0;

    for (const { entry, qrInfo } of danhSach) {
      const candidates = cacKienDongGoiKhop({
        id: entry?.id,
        name: entry?.name,
        cluster: entry?.cluster,
        projectCode: entry?.projectCode,
        rawQR: entry?.rawQR,
      });
      if (candidates.length === 0) {
        khongTimThay++;
        continue;
      }
      for (const c of candidates) {
        const itemId = String(c.item?.id || '').trim();
        if (!c.packingDocId || !itemId) {
          khongTimThay++;
          continue;
        }
        const key = `${c.packingDocId}|${itemId}`;
        if (daGom.has(key)) continue;
        daGom.add(key);
        if (!theoPhieu[c.packingDocId]) theoPhieu[c.packingDocId] = [];
        theoPhieu[c.packingDocId].push({ itemId, entry, qrInfo });
      }
    }

    let capNhat = 0;
    let daDung = 0;
    const phieuCapNhat: string[] = [];
    const loi: string[] = [];
    for (const [packingDocId, rows] of Object.entries(theoPhieu)) {
      try {
        const packSnap = await getDoc(doc(db, 'packing', packingDocId));
        if (!packSnap.exists()) {
          loi.push(`không đọc được phiếu đóng gói ${packingDocId}`);
          continue;
        }
        const packData = (packSnap.data() as any) || {};
        const packItems = [...(packData.items || [])];
        let changed = false;
        for (const row of rows) {
          let pIdx = packItems.findIndex((it: any) => String(it.id || '').trim() === row.itemId);
          if (pIdx === -1) {
            // Dữ liệu trên màn hình có thể đã cũ (kiện bị tạo lại / đổi id): thử khớp lại theo tên trong chính phiếu này
            const tenCanTim = chuanHoaTenKien(row.entry?.name);
            if (tenCanTim) {
              pIdx = packItems.findIndex((it: any) => chuanHoaTenKien(it?.name) === tenCanTim);
            }
          }
          if (pIdx === -1) {
            khongTimThay++;
            continue;
          }
          const hienTai: any = packItems[pIdx];
          if (String(hienTai.loadedPklCode || '') === String(currentPkl.pklCode || '')
            && String(hienTai.loadedPklId || '') === String(currentPkl.id || '')) {
            daDung++;
            continue;
          }
          packItems[pIdx] = {
            ...hienTai,
            loaded: true,
            loadedBy: row.entry?.loadedBy || displayLabel,
            loadedAt: row.entry?.loadedAt || new Date(),
            loadedPklCode: currentPkl.pklCode,
            loadedPklId: currentPkl.id,
            loadedVehicleInfo: currentPkl.vehicleInfo || '',
            ...(row.qrInfo ? { loadedQrInfo: row.qrInfo } : {}),
          };
          changed = true;
          capNhat++;
        }
        if (changed) {
          await updateDoc(doc(db, 'packing', packingDocId), { items: packItems });
          const ten = String(packData.title || packData.packingCode || packData.projectName || packingDocId).trim();
          if (!phieuCapNhat.includes(ten)) phieuCapNhat.push(ten);
        }
      } catch (err: any) {
        // Không nuốt lỗi: ghi thất bại phải báo ra để không tưởng là đã đồng bộ
        console.error('[PKL] Lỗi ghi phiếu vào phiếu đóng gói:', packingDocId, err);
        loi.push(`${packingDocId}: ${err?.message || err}`);
      }
    }
    return { capNhat, daDung, khongTimThay, phieuCapNhat, loi };
  };

  // Đọc lại dữ liệu phiếu + đóng gói + phiếu PKL đã up rồi chuẩn hoá lại thông tin từng kiện:
  // tên kiện, dự án, cụm, mã QR được lấy theo dữ liệu hiện tại để các kiện quét từ trước
  // hiển thị đúng dù dữ liệu đóng gói đã đổi.
  const handleRefreshData = async () => {
    if (!user || !currentPkl.id) return;
    setIsRefreshingData(true);
    try {
      const [pklSnap, packingSnap] = await Promise.all([
        getDoc(doc(db, 'loading', currentPkl.id)),
        getDocs(query(collection(db, 'packing'))),
      ]);
      if (!pklSnap.exists()) {
        showError('Không tìm thấy phiếu lên hàng — có thể phiếu đã bị xoá.');
        return;
      }

      const freshPkl = { id: pklSnap.id, ...pklSnap.data() } as PKLOrder;

      // Dựng lại danh sách kiện đóng gói theo đúng giới hạn dự án của phiếu (như effect tải kiện)
      const lists = packingSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
      const pklProjectCodes = ((freshPkl.projectCodes || []) as string[]).map(c => c.toLowerCase().trim());
      const hasProjectLimit = pklProjectCodes.length > 0 && !pklProjectCodes.includes('all');
      const freshPacking: { item: PackingItem; packingDocId: string; projectCode?: string; projectName?: string }[] = [];
      lists.forEach(list => {
        const listPC = (list.projectCode || '').toLowerCase().trim();
        if (hasProjectLimit && listPC && !pklProjectCodes.includes(listPC)) return;
        (list.items || []).forEach((it: PackingItem) => freshPacking.push({
          item: it,
          packingDocId: list.id,
          projectCode: list.projectCode || '',
          projectName: list.projectName || '',
        }));
      });

      // Phiếu PKL đã up (nếu có) — nạp lại để các màn đối chiếu dùng dữ liệu mới
      let freshPlan: PklUpload | null = null;
      if ((freshPkl as any).uploadedPklId) {
        try {
          const planSnap = await getDoc(doc(db, PKL_UPLOADS_COLLECTION, (freshPkl as any).uploadedPklId));
          freshPlan = planSnap.exists()
            ? ({ id: planSnap.id, ...planSnap.data() } as unknown as PklUpload)
            : null;
        } catch (err) {
          console.warn('[PKL] Không đọc được phiếu PKL đã up khi cập nhật dữ liệu:', err);
        }
      }

      // Tra kiện đóng gói khớp với một dòng đã bốc: theo id (kể cả id trong tem) → rawQR → tên
      const findPacking = (entry: any) => {
        const id = String(entry?.id || '').trim();
        const rawQR = normalizeLoadRawQR(entry?.rawQR || '').toLowerCase().trim();
        const rawId = String(entry?.rawQR || '').split('|')[0].trim();
        if (id || rawId) {
          const byId = freshPacking.find(e => {
            const pid = String(e.item?.id || '').trim();
            const praw = String(e.item?.rawQR || '').split('|')[0].trim();
            return (id && pid === id) || (rawId && (pid === rawId || praw === rawId));
          });
          if (byId) return byId;
        }
        if (rawQR) {
          const byRaw = freshPacking.find(e => normalizeLoadRawQR(e.item?.rawQR || '').toLowerCase().trim() === rawQR);
          if (byRaw) return byRaw;
        }
        const ten = chuanHoaTenKien(entry?.name);
        if (ten) return freshPacking.find(e => chuanHoaTenKien(e.item?.name) === ten) || null;
        return null;
      };

      // Khoá kiện đã gặp — quét lại cùng một kiện sẽ không lưu 2 bản ghi
      const daCoKien = new Set<string>();
      const normalizeList = (list: any[]) => {
        let changed = 0;
        let removed = 0;
        const next = (list || []).reduce<any[]>((acc, entry) => {
          const pkg = findPacking(entry);
          const it: any = pkg?.item || {};
          const nextName = String(it.name || entry?.name || '').trim();
          const nextCluster = String(it.cluster || entry?.cluster || '').trim();
          const nextProjectCode = String(pkg?.projectCode || entry?.projectCode || freshPkl.projectId || '').trim();
          const nextProjectName = String(pkg?.projectName || entry?.projectName || freshPkl.projectName || '').trim();
          const nextSubType = it.subType || entry?.subType;
          // rawQR sửa tay trong modal thông tin kiện → giữ nguyên, không lấy lại từ Đóng gói
          const nextRawQR = entry?.rawQREdited
            ? String(entry?.rawQR || '').trim()
            : String(it.rawQR || entry?.rawQR || '').trim();

          // Thiếu cả dự án và cụm → bỏ khỏi phiếu (dữ liệu không xác định được chỗ xếp)
          if (!nextProjectCode && !nextCluster) {
            removed++;
            return acc;
          }
          const kienKey = normalizeLoadRawQR(nextRawQR || nextName).toLowerCase().trim();
          if (kienKey && daCoKien.has(kienKey)) {
            removed++;
            return acc;
          }
          if (kienKey) daCoKien.add(kienKey);

          const fixed: any = {
            ...entry,
            name: nextName,
            cluster: nextCluster,
            subType: nextSubType,
            rawQR: nextRawQR,
            projectCode: nextProjectCode,
            projectName: nextProjectName,
          };
          if (['name', 'cluster', 'subType', 'rawQR', 'projectCode', 'projectName']
            .some(f => (entry?.[f] ?? '') !== (fixed?.[f] ?? ''))) changed++;
          acc.push(fixed);
          return acc;
        }, []);
        return { next, changed, removed };
      };

      const scan = normalizeList((freshPkl as any).scanQRItems || []);
      const manual = normalizeList((freshPkl as any).manualItems || []);
      const totalCount = scan.next.length + manual.next.length;
      const changedCount = scan.changed + manual.changed;
      const removedCount = scan.removed + manual.removed;

      setAllPackingItems(freshPacking as any);
      setPlanUpload(freshPlan);

      if (changedCount > 0 || removedCount > 0) {
        await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields({
          scanQRItems: scan.next,
          manualItems: manual.next,
        }));
      }

      setCurrentPkl({
        ...freshPkl,
        scanQRItems: scan.next,
        manualItems: manual.next,
      } as PKLOrder);

      const removedNote = removedCount > 0
        ? ` Đã bỏ ${removedCount} kiện thiếu thông tin dự án/cụm.`
        : '';
      if (totalCount === 0) {
        showWarning('Phiếu chưa có kiện nào để cập nhật dữ liệu.' + removedNote);
      } else if (changedCount === 0) {
        showSuccess(`Đã đọc lại dữ liệu: ${totalCount} kiện đều đang hiển thị đúng.` + removedNote);
      } else {
        showSuccess(`Đã đọc lại dữ liệu: cập nhật ${changedCount}/${totalCount} kiện theo dữ liệu mới nhất.` + removedNote);
      }
    } catch (err: any) {
      console.error('[PKL] Lỗi cập nhật dữ liệu:', err);
      showError('Lỗi đọc lại dữ liệu phiếu: ' + (err?.message || err));
    } finally {
      setIsRefreshingData(false);
    }
  };

  /** Ghi mã phiếu lên hàng, người xếp, thời điểm và tem QR vào đúng kiện trong phiếu đóng gói */
  const handleCapNhatPhieuVaoDongGoi = async () => {
    if (!user || !currentPkl.id) return;
    const entries = [
      ...((currentPkl as any).manualItems || []),
      ...((currentPkl as any).scanQRItems || []),
    ];
    if (entries.length === 0) {
      showWarning('Phiếu chưa có kiện nào để cập nhật vào đóng gói.');
      return;
    }
    showConfirm({
      title: 'CẬP NHẬT PHIẾU LÊN HÀNG VÀO ĐÓNG GÓI',
      message: `Ghi mã phiếu ${currentPkl.pklCode}, người xếp, thời điểm và thông tin tem QR của ${entries.length} kiện vào đúng kiện trong phiếu đóng gói tương ứng?`,
      onConfirm: async () => {
        setIsSyncing(true);
        try {
          const displayLabel = userProfile?.ten_that
            ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
            : (user?.displayName || 'Anonymous');
          const danhSach = entries.map((entry: any) => {
            const cthtCuaKien = parseCthtKienQr(entry.rawQR || entry.name || '');
            const qrInfo: ScannedQrInfo = entry.qrInfo || {
              raw: String(entry.rawQR || entry.name || ''),
              project: entry.projectCode || '',
              cluster: entry.cluster || '',
              kien: cthtCuaKien?.name || entry.name || '',
              type: entry.subType || (cthtCuaKien ? 'kienCTHT' : 'kienModule'),
            };
            return { entry, qrInfo };
          });

          const { capNhat, daDung, khongTimThay, phieuCapNhat, loi } =
            await ghiPhieuVaoDongGoi(danhSach, displayLabel);

          await addDoc(collection(db, 'activities'), {
            userId: user.uid,
            userName: displayLabel,
            userEmail: user.email || '',
            action: 'Cập nhật phiếu lên hàng vào đóng gói',
            details: `PKL: ${currentPkl.pklCode} | Cập nhật ${capNhat} kiện, ${daDung} đã đúng, ${khongTimThay} không tìm thấy`
              + (phieuCapNhat.length ? ` | Phiếu: ${phieuCapNhat.join(', ')}` : '')
              + (loi.length ? ` | Lỗi: ${loi.join('; ')}` : ''),
            projectCode: currentPkl.projectId,
            timestamp: serverTimestamp(),
          });

          if (loi.length > 0) {
            showError(`Ghi vào phiếu đóng gói bị lỗi: ${loi.join('; ')}`);
          } else if (capNhat === 0 && khongTimThay > 0) {
            showWarning(`Không tìm thấy kiện đóng gói tương ứng cho ${khongTimThay}/${entries.length} kiện. Kiểm tra lại tên kiện/cụm.`);
          } else if (capNhat === 0) {
            showSuccess(`Tất cả ${daDung} kiện đã có đúng thông tin phiếu ${currentPkl.pklCode} trong đóng gói.`);
          } else {
            showSuccess(
              `Đã cập nhật phiếu ${currentPkl.pklCode} vào ${capNhat} kiện đóng gói`
              + (phieuCapNhat.length ? ` (phiếu: ${phieuCapNhat.join(', ')})` : '')
              + (daDung > 0 ? `, ${daDung} kiện đã đúng trước đó` : '')
              + (khongTimThay > 0 ? `, ${khongTimThay} kiện không tìm thấy` : '') + '.',
            );
          }
        } catch (err: any) {
          console.error('[PKL] Lỗi cập nhật phiếu vào đóng gói:', err);
          showError('Lỗi cập nhật phiếu vào đóng gói: ' + (err?.message || err));
        } finally {
          setIsSyncing(false);
        }
      },
    });
  };

  // Đóng phiếu: lấy số kiện đã lên xe làm tổng của phiếu (thay cho số kiện trong phiếu đóng gói)
  const handleDongPhieu = () => {
    if (!currentPkl.id) return;
    const soKien = daLenPhieu;
    if (soKien <= 0) {
      showWarning('Phiếu chưa có kiện nào lên xe nên chưa thể đóng phiếu.');
      return;
    }
    showConfirm({
      title: 'XÁC NHẬN ĐÓNG PHIẾU LÊN HÀNG',
      message: `Đóng phiếu ${currentPkl.pklCode}: lấy ${soKien} kiện đã lên xe làm tổng của phiếu (thay cho số kiện trong phiếu đóng gói)? Sau khi đóng phiếu sẽ không xếp thêm kiện được nữa.`,
      onConfirm: async () => {
        setIsSavingLoading(true);
        try {
          const displayLabel = userProfile?.ten_that
            ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
            : (user?.displayName || 'Anonymous');
          await updateDoc(doc(db, 'loading', currentPkl.id!), cleanUndefinedFields({
            status: 'closed',
            closedAt: serverTimestamp(),
            closedBy: user?.uid || '',
            closedByName: displayLabel,
            closedTotal: soKien,
          }));
          await addDoc(collection(db, 'activities'), {
            userId: user?.uid || 'system',
            userName: displayLabel,
            userEmail: user?.email || '',
            action: 'Đóng phiếu lên hàng',
            details: `Đóng phiếu ${currentPkl.pklCode} — tổng ${soKien} kiện đã lên xe`,
            projectCode: currentPkl.projectId,
            timestamp: serverTimestamp(),
          });
          setCurrentPkl(prev => ({ ...prev, status: 'closed', closedTotal: soKien } as PKLOrder));
          showSuccess(`Đã đóng phiếu ${currentPkl.pklCode} — tổng ${soKien} kiện đã lên xe.`);
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, 'loading');
        } finally {
          setIsSavingLoading(false);
        }
      },
    });
  };

  // Liên kết cứng tới phiếu lên hàng đang mở: /?nav=loading&pkl=<id> (hoặc pklCode)
  const handleCopyPklLink = async () => {
    const id = String(currentPkl.id || '').trim();
    const code = String(currentPkl.pklCode || '').trim();
    if (!id && !code) {
      showWarning(t('Chưa có mã phiếu để tạo liên kết'));
      return;
    }
    try {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('nav', 'loading');
      if (id) url.searchParams.set('pkl', id);
      else url.searchParams.set('pklCode', code);
      url.hash = '';
      const link = url.toString();
      try {
        await navigator.clipboard.writeText(link);
        showSuccess(t('Đã chép liên kết phiếu') + (code ? ` ${code}` : ''));
      } catch {
        showWarning(t('Không chép được liên kết') + ': ' + link);
      }
    } catch (err: any) {
      showError('Lỗi tạo liên kết: ' + (err?.message || err));
    }
  };

  // Lưu rawQR mới cho đúng kiện đang mở trong modal thông tin kiện
  const handleSaveRawQR = async () => {
    if (!currentPkl.id || !loadedInfoRow) return;
    const targetId = String(loadedInfoRow.item?.id || '').trim();
    const value = String(editRawQR ?? '').trim().replace(/----.*----/, '').trim();
    if (!targetId) {
      showWarning(t('Không xác định được kiện để cập nhật mã QR'));
      return;
    }
    setIsSyncing(true);
    try {
      let changed = 0;
      const capNhat = (arr: any[]) => arr.map(e => {
        if (String(e?.id || '').trim() !== targetId) return e;
        changed++;
        // Đánh dấu sửa tay để phần hiển thị giữ nguyên rawQR này
        return { ...e, rawQR: value, rawQREdited: true };
      });
      const nextManual = capNhat([...((currentPkl as any).manualItems || [])]);
      const nextScan = capNhat([...((currentPkl as any).scanQRItems || [])]);
      if (changed === 0) {
        showWarning(t('Không tìm thấy kiện này trong phiếu để cập nhật mã QR'));
        return;
      }
      await updateDoc(doc(db, 'loading', currentPkl.id), cleanUndefinedFields({
        manualItems: nextManual,
        scanQRItems: nextScan,
      }));
      setCurrentPkl(prev => ({ ...prev, manualItems: nextManual, scanQRItems: nextScan } as PKLOrder));
      setLoadedInfoRow((prev: any) => (prev ? { ...prev, item: { ...prev.item, rawQR: value, rawQREdited: true } } : prev));
      setEditRawQR(null);
      showSuccess(t('Đã cập nhật mã QR cho kiện'));
    } catch (err: any) {
      showError(t('Lỗi cập nhật mã QR') + ': ' + (err?.message || err));
    } finally {
      setIsSyncing(false);
    }
  };

 return (
 <div className="space-y-6 pb-24 font-sans">
 {/* Header Điều khiển */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
 <button
 onClick={onBack}
 className="flex items-center text-slate-600 hover:text-indigo-600 font-bold text-sm cursor-pointer transition-colors"
 >
 <ArrowLeft size={18} className="mr-1.5" />                    {t('QUAY LẠI DANH SÁCH')}
                    </button>

 <div className="flex items-center justify-end gap-2 ml-auto">
 {!isGuest && (
 <>
 {/* Gom các thao tác vào menu 3 chấm */}
 <div className="relative">
 <button
 onClick={() => setShowDetailActions(v => !v)}
 aria-label={t('Thao tác khác')}
 className="px-3 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-lg shadow cursor-pointer transition flex items-center"
 >
 <MoreVertical size={16} />
 </button>

 {showDetailActions && (
 <>
 <div className="fixed inset-0 z-20" onClick={() => setShowDetailActions(false)} />
 <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-100 rounded-lg shadow-xl z-30 py-1.5 font-sans">
 <button
 onClick={() => { setShowDetailActions(false); handleCopyPklLink(); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
 >
 <Link2 size={14} className="text-indigo-600" /> {t('Chép liên kết phiếu')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); setShowRemainingModal(true); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
 >
 <ListChecks size={14} className="text-emerald-600" /> {t('Check Kiện còn lại')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); handleCapNhatPhieuVaoDongGoi(); }}
 disabled={isSyncing}
 title={t('Ghi mã phiếu lên hàng, người xếp, thời điểm và thông tin tem QR vào đúng kiện trong phiếu đóng gói')}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <PackageCheck size={14} className="text-indigo-600" /> {t('CẬP NHẬT VÀO ĐÓNG GÓI')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); handleDongPhieu(); }}
 disabled={isSavingLoading || currentPkl.status === 'closed'}
 title={t('Chốt phiếu: lấy số kiện đã lên xe làm tổng của phiếu thay cho số kiện trong phiếu đóng gói')}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <CheckCircle size={14} className="text-emerald-600" /> {currentPkl.status === 'closed' ? t('Phiếu đã đóng') : t('XÁC NHẬN ĐÓNG PHIẾU')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); handleRefreshData(); }}
 disabled={isRefreshingData}
 title={t('Đọc lại dữ liệu phiếu và kiện đóng gói, cập nhật lại tên kiện / dự án / cụm đang hiển thị')}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <RefreshCw size={14} className={isRefreshingData ? 'animate-spin text-indigo-600' : 'text-indigo-600'} /> {t('CẬP NHẬT DATA')}
 </button>

 <div className="my-1 border-t border-slate-100" />

 <button
 onClick={() => { setShowDetailActions(false); setThemKienSearch(''); setShowThemKienModal(true); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
 >
 <Truck size={14} className="text-emerald-600" /> {t('Thêm kiện thủ công')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); setShowLoadingExcelEditor(true); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
 >
 <FileSpreadsheet size={14} className="text-emerald-600" /> {t('Bảng Excel Lên Xe')}
 </button>

 <div className="my-1 border-t border-slate-100" />

 <button
 onClick={() => { setShowDetailActions(false); setIsEditModalOpen(true); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
 >
 <Settings size={14} className="text-amber-600" /> {t('Chỉnh sửa phiếu')}
 </button>

 <div className="my-1 border-t border-slate-100" />

 <button
 onClick={() => { setShowDetailActions(false); handleExportExcel(); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
 >
 <FileText size={14} className="text-teal-600" /> {t('XUẤT EXCEL')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); handleSyncRawQR(); }}
 disabled={isSyncing}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <RefreshCw size={14} className={isSyncing ? 'animate-spin text-sky-600' : 'text-sky-600'} /> {t('ĐỒNG BỘ RAWQR')}
 </button>

 <button
 onClick={() => { setShowDetailActions(false); handleClearCthtRawQR(); }}
 disabled={isSyncing}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <Trash2 size={14} className="text-red-600" /> {t('XÓA RAWQR CTHT')}
 </button>

 {hasRole('admin') && (
 <>
 <div className="my-1 border-t border-slate-100" />
 <button
 onClick={() => { setShowDetailActions(false); handleDeletePkl(); }}
 className="w-full px-4 py-2.5 text-left text-xs font-bold text-rose-600 hover:bg-rose-100 flex items-center gap-2 cursor-pointer"
 >
 <Trash2 size={14} /> {t('Xóa phiếu lên hàng')}
 </button>
 </>
 )}
 </div>
 </>
 )}
 </div>

 </>
 )}
 </div>
 </div>

      {/* Phiếu PKL (Excel đóng gói) đã up — danh sách kiện chuẩn của phiếu lên hàng */}
      <div className="bg-white border border-slate-100 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-lg shrink-0">
            <FileSpreadsheet size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{t('Phiếu PKL đã up')}</p>
            <p className="text-xs font-bold text-slate-800 truncate">
              {planUpload?.fileName || (currentPkl as any).uploadedPklFileName || t('Chưa up phiếu PKL')}
            </p>
            <p className="text-[10px] font-bold text-slate-500 mt-0.5">
              {planUpload
                ? `${planUpload.totalItems} ${t('kiện')}`
                : t('Up file Excel đóng gói để đối chiếu kiện đã lên xe')}
              {planStats ? ` · ${t('đã lên')} ${planStats.loaded} · ${t('chưa lên')} ${planStats.remaining}` : ''}
              {planStats && planStats.extras.length > 0 ? ` · ${t('ngoài danh sách')} ${planStats.extras.length}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {planUpload?.fileUrl && (
            <a
              href={planUpload.fileUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 bg-white border border-slate-200 hover:border-indigo-200 hover:text-indigo-700 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 transition-colors flex items-center gap-1.5"
            >
              <ExternalLink size={13} /> {t('Xem file')}
            </a>
          )}
          <button
            onClick={() => setShowPlanStats(true)}
            disabled={!planUpload}
            className="px-3 py-2 bg-indigo-100 hover:bg-indigo-200 text-indigo-700 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ListChecks size={14} /> {t('Thống kê đã lên / chưa lên')}
          </button>
          {!isGuest && (
            <button
              onClick={() => setShowPklUpload(true)}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <UploadCloud size={14} /> {t('Up phiếu PKL')}
            </button>
          )}
        </div>
      </div>
 {/* Grid thông tin chung PKL */}
 <div className="bg-white border border-slate-100 rounded-xl p-6 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-6 relative overflow-hidden">
 <div className="space-y-3">
 <div className="flex items-center gap-1.5 text-indigo-600">
 <Truck size={20} />                <h3 className="text-base font-black uppercase tracking-tight">{t('Thông Tin Vận Đơn')}</h3>
 </div>
 <div className="space-y-2 text-sm text-slate-600">
 <div>                <span className="text-xs font-bold text-slate-400 block">{t('Mã PKL')}</span>
 <span className="font-mono font-extrabold text-slate-900 text-base">{currentPkl.pklCode}</span>
 </div>
 <div>                <span className="text-xs font-bold text-slate-400 block">{t('Dự án')}</span>
 {(() => {
 const codes = (currentPkl.projectCodes || []).filter(c => c !== 'all');
 if (codes.length > 0) {
 const badgeColors = [
 { bg: 'bg-indigo-100', text: 'text-indigo-800', border: 'border-indigo-200' },
 { bg: 'bg-emerald-100', text: 'text-emerald-800', border: 'border-emerald-200' },
 { bg: 'bg-amber-100', text: 'text-amber-800', border: 'border-amber-200' },
 { bg: 'bg-rose-100', text: 'text-rose-800', border: 'border-rose-200' },
 { bg: 'bg-cyan-100', text: 'text-cyan-800', border: 'border-cyan-200' },
 { bg: 'bg-violet-100', text: 'text-violet-800', border: 'border-violet-200' },
 { bg: 'bg-pink-100', text: 'text-pink-800', border: 'border-pink-200' },
 { bg: 'bg-teal-100', text: 'text-teal-800', border: 'border-teal-200' },
 ];
 return (
 <div className="flex flex-wrap gap-1 mt-0.5">
 {codes.map((code, idx) => {
 const c = badgeColors[idx % badgeColors.length];
 return (
 <button
 key={code}
 type="button"
 onClick={() => navigateInApp({ tab: 'project', projectCode: code })}
 title={t('Mở chi tiết dự án')}
 className={`px-2.5 py-1 text-xs font-black ${c.bg} ${c.text} rounded-lg border ${c.border} uppercase tracking-wider cursor-pointer hover:brightness-95 transition-all`}
 >
 {code}
 </button>
 );
 })}
 </div>
 );
 }
 const maDuAn = String(currentPkl.projectId || '').trim();
 if (!maDuAn || maDuAn === 'all') {
 return <span className="font-bold text-slate-800">{formatProjectCode(currentPkl.projectId)} - {currentPkl.projectName}</span>;
 }
 return (
 <button
 type="button"
 onClick={() => navigateInApp({ tab: 'project', projectCode: maDuAn })}
 title={t('Mở chi tiết dự án')}
 className="font-bold text-slate-800 hover:text-indigo-700 hover:underline cursor-pointer text-left"
 >
 {formatProjectCode(currentPkl.projectId)} - {currentPkl.projectName}
 </button>
 );
 })()}
 </div>
 </div>
 </div>

 <div className="space-y-3">
 <div className="flex items-center gap-1.5 text-indigo-600">
 <User size={20} />                <h3 className="text-base font-black uppercase tracking-tight">{t('Phương Tiện')}</h3>
 </div>
 <div className="space-y-2 text-sm text-slate-600">
 <div>                <span className="text-xs font-bold text-slate-400 block">{t('Thông tin xe')}</span>
 <span className="font-bold text-slate-900">{currentPkl.vehicleInfo || t('(Chưa có)')}</span>
 </div>
 <div>
 <span className="text-xs font-bold text-slate-400 block">{t('Container')}</span>
 <span className="font-bold text-slate-900 uppercase">
 {containerType}{containerBrand === 'one' ? ' · ONE' : ''}
 </span>
 </div>
 </div>
 </div>

 <div className="space-y-3">
 <div className="flex items-center gap-1.5 text-indigo-600">
 <Calendar size={20} />                <h3 className="text-base font-black uppercase tracking-tight">{t('Thông tin Phụ')}</h3>
 </div>
 <div className="space-y-2 text-sm text-slate-600">
 <div>                <span className="text-xs font-bold text-slate-400 block">{t('Ghi chú')}</span>
 <span className="font-medium text-slate-900">{currentPkl.note || t('Không có ghi chú')}</span>
 </div>
 <div>                <span className="text-xs font-bold text-slate-400 block">{t('Người lập phiếu')}</span>
 <span className="font-bold text-indigo-600">{currentPkl.createdBy}</span>
 </div>
 </div>

 {/* Thùng container: hình cont + thanh tiến độ lên hàng chạy từ trái sang */}
 <div className="pt-3 border-t border-slate-100">
  {(() => {
   const totalKien = tongKienPhieu;
   const daLen = daLenPhieu;
   const phanTram = totalKien > 0 ? Math.min(100, Math.round((daLen / totalKien) * 100)) : 0;
   return (
   <div className="relative w-full rounded-lg overflow-hidden bg-white border border-slate-200">
    <img
     src={anhCont(containerType, containerBrand)}
     alt={`Container ${containerType}${containerBrand === 'one' ? ' ONE' : ''}`}
     className={`block w-full h-auto select-none ${phanTram >= 100 ? 'opacity-100' : 'opacity-60'}`}
     draggable={false}
    />

    {/* Thanh tiến độ phủ full ảnh thùng, chạy từ trái sang; đạt 100% thì ẩn hẳn */}
    {phanTram < 100 && (
    <div className="absolute inset-0 bg-white/70 overflow-hidden pointer-events-none">
     <div
      className="h-full bg-indigo-500/60 transition-all duration-500"
      style={{ width: `${phanTram}%` }}
     />
    </div>
    )}

    {/* Loại container nằm trong ảnh thùng */}
    <span className="absolute bottom-[6%] left-[5%] px-2 py-0.5 rounded-lg bg-white/80 border border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-600 pointer-events-none">
     {containerType}{containerBrand === 'one' ? ' · ONE' : ''}
    </span>

    {/* Phần trăm bám ngay vị trí tiến độ (đầu mút thanh fill); ẩn khi đã 100% */}
    {phanTram < 100 && (
    <span
     className="absolute top-1/2 px-1.5 py-0.5 rounded-lg bg-white border border-indigo-200 text-[11px] font-black whitespace-nowrap text-indigo-700 pointer-events-none"
     style={{
      left: `${phanTram}%`,
      transform: `translate(${phanTram >= 12 ? '-100%' : '0'}, -50%)`,
      marginLeft: phanTram >= 12 ? '-4px' : '4px',
     }}
    >
     {phanTram}%
    </span>
    )}
   </div>
   );
  })()}
  <p className="mt-2 text-[10px] font-black uppercase tracking-wider text-slate-400 text-center">
   {t('Đã lên')} {daLenPhieu}/{tongKienPhieu || 0} · {t('kiện')}
  </p>
 </div>
 </div>
 </div>

 {/* Grid bốc hàng và Ảnh phương tiện */}
 <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
 {/* Hàng bên trái: Thao tác bốc hàng & Danh sách kiện đã xếp (2 phần 3) */}
 <div className="lg:col-span-2 space-y-6">

 {(currentPkl.status === 'open' || !currentPkl.status) && !isGuest && (
 <button
 onClick={() => setIsQrScannerOpen(true)}
 className="w-full px-4 py-3 bg-indigo-600 text-white rounded-xl text-sm font-black uppercase tracking-wider shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 flex items-center justify-center cursor-pointer transition active:scale-[0.98] gap-2"
 >
 <QrCode size={20} />                    {t('Quét QR Lên Xe')}
                    </button>
 )}

 {/* Nút Quét QR Nhận Hàng (chỉ hiện cho guest) */}
 {isGuest && (
 <button
 onClick={() => setIsReceiveScannerOpen(true)}
 className="w-full px-4 py-3 bg-emerald-600 text-white rounded-xl text-sm font-black uppercase tracking-wider shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 flex items-center justify-center cursor-pointer transition active:scale-[0.98] gap-2"
 >
 <QrCode size={20} />
 {t('Quét QR Nhận Hàng')}
 </button>
 )}

 <div className="bg-white border border-slate-100 rounded-xl p-6 shadow-xs space-y-6">
 <div>                <h3 className="text-base font-black uppercase tracking-tight text-slate-800">{t('Danh Sách Kiện Bốc Trên Xe')}</h3>                <p className="text-xs text-slate-400 font-bold">{t('Thao tác quét mã QR hoặc chọn thủ công các cấu kiện')}</p>
 </div>

 {/* Thống kê tiến độ bốc xếp */}
 <div className="p-4 bg-slate-100 rounded-lg border border-slate-100 flex items-center justify-between">
 <div>                <span className="text-xs font-bold text-slate-400">{t('Tiến độ lên hàng:')}</span>                <div className="text-sm font-bold text-slate-800 mt-0.5">{t('Đã bốc lên xe')}</div>
 </div>
 <div className="text-right">
 <span className="text-4xl font-black text-indigo-600 leading-none">{loadedCount}</span>                <span className="text-xs font-bold text-slate-400 block mt-1">{t('kiện')}</span>
 </div>
 </div>

 {/* List kien da boc - doc tu manualItems + scanQRItems */}
 {(() => {
 const savedManual = (currentPkl as any).manualItems || [];
 const savedScanQR = (currentPkl as any).scanQRItems || [];
const toLoadedRow = (entry: any) => {
        const d = resolveEntryDisplay(entry, allPackingItems, projectEntries);
        // Kiện thiếu cả dự án và cụm → không hiển thị trên phiếu
        if (!hasLocationInfo(d)) return null;
        const [sizeW, sizeD, sizeH] = (d.size || '').split('x');
        return {
          item: { id: d.id, name: d.name, quantity: 1, packed: true, subType: d.subType, cluster: d.cluster, rawQR: d.rawQR, qrInfo: d.qrInfo, w: sizeW, d: sizeD, h: sizeH } as any as PackingItem,
          packingDocId: '',
          projectCode: d.projectCode || currentPkl.projectId || '',
          projectName: d.projectName || currentPkl.projectName || ''
        };
      };
  const loadedManual = savedManual.map(toLoadedRow).filter(Boolean);
  const loadedScanQR = savedScanQR.map(toLoadedRow).filter(Boolean);

 // Khử trùng: cùng một kiện có thể nằm ở cả manualItems lẫn scanQRItems (dữ liệu cũ /
 // xếp bằng 2 đường khác nhau) → chỉ hiển thị một dòng.
 const daHienThi = new Set<string>();
 const loadedItems = [...loadedManual, ...loadedScanQR].filter((entry: any) => {
   if (!entry) return false;
   const key = [entry.item?.id, entry.item?.name, entry.item?.cluster, entry.projectCode]
     .map(v => String(v || '').toLowerCase().trim())
     .join('|');
   if (key === '|||') return true;
   if (daHienThi.has(key)) return false;
   daHienThi.add(key);
   return true;
 });

 const tuKhoaTen = loadedNameFilter.trim().toLowerCase();
 const hienThiItems = tuKhoaTen
   ? loadedItems.filter((entry: any) => String(entry?.item?.name || '').toLowerCase().includes(tuKhoaTen))
   : loadedItems;

 if (loadedItems.length === 0) {
 return (
 <div className="py-12 text-center rounded-lg border border-dashed border-slate-200">
 <FileText size={40} className="mx-auto mb-2 opacity-15 text-slate-400" />                <p className="text-xs text-slate-400 font-extrabold uppercase tracking-wide">{t('Chua co kien nao duoc boc len xe')}</p>
 {currentPkl.status === 'open' && (                <p className="text-[10px] text-slate-500 mt-1">{t('Su dung nut "Quet QR Len Xe" hoac "Bang Excel Len Xe" o tren de chat hang')}</p>
 )}
 </div>
 );
 }

 const projectColors: Record<string, { bg: string; text: string; border: string; bar: string }> = {};
 const colorPalette = [
 { bg: 'bg-indigo-100', text: 'text-indigo-800', border: 'border-indigo-200', bar: 'bg-indigo-500' },
 { bg: 'bg-emerald-100', text: 'text-emerald-800', border: 'border-emerald-200', bar: 'bg-emerald-500' },
 { bg: 'bg-amber-100', text: 'text-amber-800', border: 'border-amber-200', bar: 'bg-amber-500' },
 { bg: 'bg-rose-100', text: 'text-rose-800', border: 'border-rose-200', bar: 'bg-rose-500' },
 { bg: 'bg-cyan-100', text: 'text-cyan-800', border: 'border-cyan-200', bar: 'bg-cyan-500' },
 { bg: 'bg-violet-100', text: 'text-violet-800', border: 'border-violet-200', bar: 'bg-violet-500' },
 { bg: 'bg-pink-100', text: 'text-pink-800', border: 'border-pink-200', bar: 'bg-pink-500' },
 { bg: 'bg-teal-100', text: 'text-teal-800', border: 'border-teal-200', bar: 'bg-teal-500' },
 ];
 let colorIdx = 0;
 const getColor = (pc: string) => {
 if (!pc) return colorPalette[0];
 if (!projectColors[pc]) { projectColors[pc] = colorPalette[colorIdx % colorPalette.length]; colorIdx++; }
 return projectColors[pc];
 };

 return (
  <div className="space-y-3">
   <div className="relative">
    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
    <input
     type="text"
     value={loadedNameFilter}
     onChange={(e) => setLoadedNameFilter(e.target.value)}
     placeholder={t('Lọc theo tên kiện')}
     className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-800 placeholder:text-slate-400 placeholder:font-medium focus:outline-none focus:border-indigo-400"
    />
   </div>
   {hienThiItems.length === 0 && (
    <div className="py-6 text-center rounded-lg border border-dashed border-slate-200">
     <p className="text-xs text-slate-400 font-extrabold uppercase tracking-wide">{t('Không có kiện nào khớp tên lọc')}</p>
    </div>
   )}
  <div className="space-y-1.5">
  {hienThiItems.map((entry, idx) => {
  const pc = entry.projectCode || '';
  const colors = getColor(pc);
  const item = entry.item;

  // Kiểm tra rawQR có khớp với đóng gói không
  const itemRawQR = ((item as any).rawQR || '').replace(/----.*----/, '').trim().toLowerCase();
  const matchedPkg = itemRawQR ? allPackingItems.find(e => {
    const pkgRawQR = ((e.item as any)?.rawQR || '').replace(/----.*----/, '').trim().toLowerCase();
    return pkgRawQR && pkgRawQR === itemRawQR;
  }) : null;
  // Kiện đã được quét QR nhận hàng (lưu vào tài khoản khách) → tick xanh
  const itemReceiveKey = normalizeLoadRawQR((item as any).rawQR || '').toLowerCase().trim();
  const isReceived = !!itemReceiveKey && receivedKeys.has(itemReceiveKey);

  // Suy kích thước đóng gói (WxDxH): ưu tiên kiện đóng gói đã liên kết, kế đến tra cứu theo id/name
  const size = getPackingItemSize(matchedPkg?.item || item, allPackingItems);
  const sizeParts = size ? size.split('x') : [];
  const sizeW = sizeParts[0];
  const sizeD = sizeParts[1];
  const sizeH = sizeParts[2];
  const hasSize = !!size;

  return (
  <div key={item.id || idx} className="bg-white rounded-lg border border-slate-200 p-3 pl-4 relative overflow-hidden transition-all hover:bg-slate-100">
   <div className={`absolute left-0 top-0 bottom-0 w-1 ${colors.bar}`} />
   <div className="flex items-start gap-2.5">
    <span className="shrink-0 w-6 h-6 mt-0.5 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-black text-slate-500">{idx + 1}</span>
    <div className="min-w-0 flex-1">
     <div className="flex flex-wrap items-center gap-1.5">
      {pc && (
      <span className={`px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${colors.bg} ${colors.text} rounded-lg border ${colors.border}`}>
      {formatProjectCode(pc)}
      </span>
      )}
      {item.cluster && (
      <span className="max-w-full break-words px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 rounded-lg border border-slate-200" title={item.cluster}>
      {item.cluster}
      </span>
      )}
      {isReceived && (
      <span title={t('Đã nhận hàng')} className="shrink-0 w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
      <Check size={11} strokeWidth={3} />
      </span>
      )}
     </div>
     <div className="mt-1.5 text-sm font-black text-slate-800 uppercase tracking-tight break-words leading-snug">
      {(() => {
        const hashIdx = (item.name || '').lastIndexOf('#');
        if (hashIdx > 0) {
          return <>{item.name.substring(0, hashIdx)}<span className="text-indigo-500">{item.name.substring(hashIdx)}</span></>;
        }
        return item.name;
      })()}
     </div>
     {(item as any).rawQR && (
     <div className="mt-0.5 text-[10px] font-mono text-slate-400 break-all" title={(item as any).rawQR}>
     {((item as any).rawQR || '').replace(/----.*----/, '').trim()}
     </div>
     )}
     <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {hasSize ? (
      <span className="px-2 py-0.5 text-[10px] font-mono font-bold text-indigo-700 bg-indigo-100 border border-indigo-200 rounded-lg" title={t('Kích thước đóng gói (WxDxH)')}>
      {sizeW}x{sizeD}x{sizeH}
      </span>
      ) : (
      <span className="px-2 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-100 border border-slate-200 rounded-lg" title={t('Chưa có kích thước')}>—</span>
      )}
     </div>
    </div>
    <div className="shrink-0 flex items-center gap-1">
     <button
     onClick={() => setLoadedInfoRow(entry)}
     aria-label={t('Thông tin kiện')}
     title={t('Thông tin kiện')}
     className="shrink-0 p-1.5 bg-slate-100 hover:bg-indigo-100 text-slate-500 hover:text-indigo-700 rounded-lg transition-colors cursor-pointer"
     >
     <Info size={15} />
     </button>
     {(currentPkl.status === 'open' || !currentPkl.status) && !isGuest && (
     <button
     onClick={() => handleRemoveFromPkl(item.id || '', item.name)}
     className="shrink-0 p-1.5 bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
     title={t('Huy boc khoi xe')}
     >
     <Trash2 size={15} />
     </button>
     )}
    </div>
   </div>
  </div>
   );
 })}
 </div>
  </div>
 );
 })()}
 </div>
 </div>

 {/* Cột bên phải: Ảnh phương tiện & hàng hóa (1 phần 3) */}
 <div className="space-y-6">

 <div className="bg-white border border-slate-100 rounded-xl p-6 shadow-xs space-y-4">
 <div>                <h3 className="text-base font-black uppercase tracking-tight text-slate-800">{t('Ảnh Phương Tiện, Chằng Buộc')}</h3>                <p className="text-xs text-slate-400 font-bold">{t('Chụp toàn cảnh xe tải, container chứa hàng, chằng buộc hàng hóa để giám sát')}</p>
 </div>

 <MultiImageUploader
 images={currentPkl.overallImages || []}
 onChange={handleOverallImagesChange}
 label={t('Ảnh chụp xe tải và dây buộc')}
 disabled={!duocUpAnhPhuongTien}
 />
 {!duocUpAnhPhuongTien && !isGuest && (
 <p className="text-[11px] font-bold text-slate-400">{t('Chỉ người được phân quyền "Up ảnh phiếu lên hàng (PKL)" mới được thêm / xoá ảnh.')}</p>
 )}
 </div>
 </div>
  </div>

  {/* QR Scanner Modal (Bốc hàng) */}
 {isQrScannerOpen && (
 <ScannerModal
 onClose={() => setIsQrScannerOpen(false)}
 onScan={handleQRScan}
 projectEntries={projectEntries}
 />
 )}

 {/* QR Scanner Modal (Nhận hàng) */}
 {isReceiveScannerOpen && (
 <ScannerModal
 onClose={() => setIsReceiveScannerOpen(false)}
 onScan={handleReceiveScan}
 projectEntries={projectEntries}
 />
 )}



 {/* Verify Loading Modal (Yêu cầu ít nhất 1 ảnh xác minh) */}
 {isVerifyModalOpen && selectedItemToVerify && (
 <div className="fixed inset-0 z-100 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
 <div className="bg-white border border-slate-100 rounded-xl shadow-xl w-full max-w-xl overflow-hidden flex flex-col">
 <div className="px-6 py-4 border-b border-slate-200 bg-slate-100 flex justify-between items-center">
 <div className="flex items-center gap-2">
 <span className="text-base">📦</span>
 <div>                <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">{t('Xác Nhận Xếp Kiện Lên Xe')}</h3>
                <p className="text-xs text-slate-400 font-bold">{t('Xác minh tình trạng của kiện')} {selectedItemToVerify.item.name} {t('khi xếp hàng')}</p>
 </div>
 </div>
 <button
 onClick={() => setIsVerifyModalOpen(false)}
 className="text-slate-400 hover:text-slate-600 cursor-pointer"
 >
 <Plus size={20} className="rotate-45" />
 </button>
 </div>

 <div className="p-6 space-y-6">
 <div className="p-3.5 bg-blue-100 text-blue-700 border border-blue-100 rounded-lg text-xs flex gap-2">
 <Info className="w-5 h-5 shrink-0" />
 <div>            <span className="font-bold">{t('Hình ảnh xác minh (không bắt buộc):')}</span> {t('Bạn có thể chụp ảnh hiện trạng kiện gỗ nếu muốn giám sát, hoặc bỏ qua để xếp lên xe ngay.')}
 </div>
 </div>

 <div className="space-y-1.5">            <span className="text-xs font-bold text-slate-400">{t('Kiện gỗ:')}</span>
 <div className="text-sm font-black text-slate-900">            {selectedItemToVerify.item.name} ({selectedItemToVerify.item.cluster || t('No cluster')})
 </div>
 </div>

 {/* Multi image uploader for verification */}
 <MultiImageUploader
 images={verificationImages}
 onChange={setVerificationImages}
 maxImages={5}            label={t('Chụp ảnh xác minh kiện gỗ dập')}
 />
 </div>

 {/* Footer */}
 <div className="px-6 py-4 border-t border-slate-100 bg-slate-100 flex items-center justify-end gap-3">
 <button
 onClick={() => setIsVerifyModalOpen(false)}
 className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
 >
 {t('HỦY BỎ')}
 </button>

 <button
 onClick={handleConfirmLoadToVehicle}
 disabled={isSavingLoading}
 className="px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider text-white shadow transition flex items-center gap-1.5 cursor-pointer bg-indigo-600 hover:bg-indigo-700 active:scale-95 disabled:opacity-100"
 >
 {isSavingLoading ? (
 <>
 <Loader2 className="w-3.5 h-3.5 animate-spin" />    {t('ĐANG XẾP HÀNG...')}

 </>
 ) : (
 <>    <CheckCircle size={15} />
    {t('XÁC NHẬN LÊN XE')}
    </>
 )}
 </button>
 </div>
 </div>
 </div>
 )}

 {/* Bulk Load Modal - Xếp hàng loạt nhiều kiện cùng tên */}
 {isBulkLoadModalOpen && bulkItemsToLoad.length > 0 && (
 <div className="fixed inset-0 z-100 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
 <div className="bg-white border border-slate-100 rounded-xl shadow-xl w-full max-w-xl max-h-[85vh] overflow-hidden flex flex-col">
 <div className="px-6 py-4 border-b border-slate-100 bg-indigo-100 flex justify-between items-center">
 <div className="flex items-center gap-2">
 <CheckCircle size={20} className="text-indigo-600" />
 <div>
 <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">                    {t('Xếp Hàng Loạt')} {bulkItemsToLoad.length} {t('Kiện')}
                </h3>
 <p className="text-xs text-slate-400 font-bold">
 Tất cả kiện "{bulkItemsToLoad[0].item.name}" đã đóng gói sẽ được xếp lên xe
 </p>
 </div>
 </div>
 <button
 onClick={() => { setIsBulkLoadModalOpen(false); setBulkItemsToLoad([]); setBulkVerificationImages([]); }}
 className="text-slate-400 hover:text-slate-600 cursor-pointer"
 >
 <Plus size={20} className="rotate-45" />
 </button>
 </div>

 <div className="p-6 space-y-4 overflow-y-auto flex-1">
 <div className="p-3 bg-indigo-100 text-indigo-700 border border-indigo-100 rounded-lg text-xs flex gap-2">
 <Info className="w-5 h-5 shrink-0" />
 <span className="font-bold">                    {t('Phát hiện')} {bulkItemsToLoad.length} {t('kiện cùng tên từ bên đóng gói.')} {t('Tất cả kiện đã đóng gói và chưa lên xe sẽ được xếp cùng lúc.')}
                    </span>
 </div>

 <div className="space-y-2 max-h-[200px] overflow-y-auto">
 {bulkItemsToLoad.map((entry) => (
 <div key={entry.item.id} className="p-3 bg-slate-100 rounded-lg border border-slate-100 flex items-center justify-between">
 <div>
 <p className="text-sm font-black text-slate-800">{entry.item.name}</p>
 <p className="text-[10px] text-slate-400 font-bold mt-0.5">                    {t('Cụm:')} {entry.item.cluster || 'N/A'}
                    {entry.item.weight ? ` | ${t('Trọng lượng:')} ${entry.item.weight}kg` : ''}
 </p>
 </div>
 <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-emerald-100 text-emerald-700 rounded-lg border border-emerald-100">                    {t('SẴN SÀNG')}
                    </span>
 </div>
 ))}
 </div>

 <div className="pt-2">                    <span className="text-xs font-bold text-slate-400 block mb-1.5">{t('Ảnh xác minh (tối thiểu 1 ảnh):')}</span>
 <MultiImageUploader
 images={bulkVerificationImages}
 onChange={setBulkVerificationImages}
 maxImages={5}                    label={t('Chụp ảnh xác minh kiện gỗ')}
 />
 </div>
 </div>

 <div className="px-6 py-4 border-t border-slate-100 bg-slate-100 flex items-center justify-between">
 <span className="text-xs font-bold text-slate-400">                    {t('Tổng:')} {bulkItemsToLoad.length} {t('kiện')}
                    </span>
 <div className="flex items-center gap-3">
 <button
 onClick={() => { setIsBulkLoadModalOpen(false); setBulkItemsToLoad([]); setBulkVerificationImages([]); }}
 className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
 >
 {t('HỦY BỎ')}
 </button>
 <button
 onClick={handleBulkConfirmLoad}
 disabled={isSavingLoading || bulkVerificationImages.length === 0}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider text-white shadow transition flex items-center gap-1.5 cursor-pointer ${bulkVerificationImages.length === 0 ? 'bg-indigo-300 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 active:scale-95'
 }`}
 >
 {isSavingLoading ? (
 <>
 <Loader2 className="w-3.5 h-3.5 animate-spin" />    {t('ĐANG XẾP')} {bulkItemsToLoad.length} {t('KIỆN...')}

 </>
 ) : (
 <>    <CheckCircle size={15} />
    {t('XẾP TẤT CẢ')} {bulkItemsToLoad.length} {t('KIỆN LÊN XE')}
    </>
 )}
 </button>
 </div>
 </div>
 </div>
 </div>
 )}

 {showLoadingExcelEditor && (
 <LoadingExcelEditorModal
 pkl={currentPkl}
 allPackingItems={allPackingItems}
 projectEntries={projectEntries}
 onClose={() => setShowLoadingExcelEditor(false)}
 />
 )}

 {/* Modal Chỉnh Sửa PKL */}
 {isEditModalOpen && (
 <div className="fixed inset-0 z-100 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
 <div className="bg-white border border-slate-100 rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col font-sans">
 <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">    <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">{t('Sửa Thông Tin Phiếu Lên Hàng')}</h3>
 <button
 onClick={() => setIsEditModalOpen(false)}
 className="text-slate-400 hover:text-rose-500 cursor-pointer"
 >
 <Plus size={20} className="rotate-45" />
 </button>
 </div>

 <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
 <div className="space-y-1.5">    <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">{t('Mã PKL')}</label>
 <input
 type="text"
 value={currentPkl.pklCode}
 disabled
 className="w-full border border-slate-200 bg-slate-100 rounded-lg px-3.5 py-2.5 text-sm font-bold cursor-not-allowed uppercase"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Tên Đợt Hàng</label>
 <input
 type="text"
 placeholder="Tên đợt hàng"
 value={editProjectName}
 onChange={(e) => setEditProjectName(e.target.value)}
 className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">{t('Mã Dự Án Trong Phiếu')}</label>
 <div className="flex flex-wrap gap-1.5 mb-2">
 {editProjectCodes.map(code => (
 <span key={code} className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-1 bg-indigo-100 text-indigo-700 rounded-lg uppercase tracking-widest">
 {code}
 <button onClick={() => setEditProjectCodes(editProjectCodes.filter(c => c !== code))} className="hover:text-indigo-900 cursor-pointer">
 <Plus size={10} className="rotate-45" />
 </button>
 </span>
 ))}
 {editProjectCodes.length === 0 && (
 <span className="text-[10px] text-slate-300 italic">{t('Chưa có mã dự án')}</span>
 )}
 </div>
 <div className="flex gap-2">
 <input
 type="text"
 placeholder={t('Nhập mã dự án')}
 value={editProjectCodeInput}
 onChange={(e) => setEditProjectCodeInput(e.target.value)}
 onKeyDown={(e) => {
 if (e.key === 'Enter' && editProjectCodeInput.trim()) {
 if (!editProjectCodes.includes(editProjectCodeInput.trim())) {
 setEditProjectCodes([...editProjectCodes, editProjectCodeInput.trim()]);
 }
 setEditProjectCodeInput('');
 }
 }}
 className="flex-1 border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none uppercase"
 />
 <button
 type="button"
 onClick={() => {
 if (editProjectCodeInput.trim() && !editProjectCodes.includes(editProjectCodeInput.trim())) {
 setEditProjectCodes([...editProjectCodes, editProjectCodeInput.trim()]);
 setEditProjectCodeInput('');
 }
 }}
 className="px-3 py-2 bg-indigo-100 hover:bg-indigo-200 text-indigo-600 rounded-lg text-xs font-bold cursor-pointer"
 >
 {t('Thêm')}
 </button>
 </div>
 </div>

 <div className="space-y-1.5">
 <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">{t('Thông Tin Xe Vận Chuyển')}</label>
 <input
 type="text"
 placeholder={t('VD: Xe tải 5T - BKS 29C-123.45')}
 value={editVehicleInfo}
 onChange={(e) => setEditVehicleInfo(e.target.value)}
 className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
 />
 </div>

 <div className="space-y-1.5">
 <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">{t('Loại Container')}</label>
 <div className="grid grid-cols-2 gap-2">
 {LOAI_CONT.map((loai) => {
 const active = editContainerType === loai;
 return (
 <button
 key={loai}
 type="button"
 onClick={() => setEditContainerType(loai)}
 className={`rounded-lg border p-2 transition-all cursor-pointer ${active ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-200'}`}
 >
 <img src={anhCont(loai, editContainerBrand)} alt={loai} className="w-full h-10 object-contain" />
 <span className={`mt-1 block text-center text-[10px] font-black uppercase tracking-wider ${active ? 'text-indigo-700' : 'text-slate-500'}`}>
 {t(loai === '20ft' ? 'Cont 20ft' : 'Cont 40ft')}
 </span>
 </button>
 );
 })}
 </div>
 </div>

 <div className="space-y-1.5">
 <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">{t('Hãng Container')}</label>
 <div className="grid grid-cols-2 gap-2">
 {HANG_CONT.map((hang) => {
 const active = editContainerBrand === hang.ma;
 return (
 <button
 key={hang.ma}
 type="button"
 onClick={() => setEditContainerBrand(hang.ma)}
 className={`rounded-lg border p-2 transition-all cursor-pointer ${active ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-200'}`}
 >
 <img src={anhCont(editContainerType, hang.ma)} alt={hang.ten} className="w-full h-10 object-contain" />
 <span className={`mt-1 block text-center text-[10px] font-black uppercase tracking-wider ${active ? 'text-indigo-700' : 'text-slate-500'}`}>
 {t(hang.ten)}
 </span>
 </button>
 );
 })}
 </div>
 </div>

 <div className="space-y-1.5">
 <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">{t('Ghi Chú')}</label>
 <textarea
 placeholder={t('VD: Giao hàng đợt 1...')}
 value={editNote}
 onChange={(e) => setEditNote(e.target.value)}
 rows={2}
 className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
 />
 </div>
 </div>

 <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end gap-3">
 <button
 onClick={() => setIsEditModalOpen(false)}
 className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
 >
 {t('HỦY')}
 </button>
 <button
 onClick={handleSaveEdit}
 disabled={isSavingLoading}
 className="px-4 py-2 bg-indigo-600 hover:bg-indigo-800 text-white font-black uppercase tracking-wider text-xs rounded-lg shadow active:scale-95 disabled:opacity-100 flex items-center justify-center gap-1 cursor-pointer"
 >
 {isSavingLoading ? <Loader2 size={14} className="animate-spin" /> : t('CẬP NHẬT')}
 </button>
 </div>
 </div>
 </div>
 )}

      {showPklUpload && (
        <PKLUploadModal
          onClose={() => setShowPklUpload(false)}
          onUploaded={(upload) => {
            setPlanUpload(upload);
            setShowPklUpload(false);
          }}
        />
      )}

      {showPlanStats && planUpload && (
        <PKLPlanStatsModal
          upload={planUpload}
          loadedEntries={planLoadedEntries}
          pklCode={currentPkl.pklCode}
          onClose={() => setShowPlanStats(false)}
        />
      )}

  {/* Modal: thêm kiện thủ công — chọn từ kiện đóng gói chưa lên xe */}
  {showThemKienModal && (
  <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
  <div className="bg-white border border-slate-100 rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col font-sans">
  <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
  <div className="flex items-center gap-3">
  <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-lg">
  <Truck size={18} />
  </div>
  <div>
  <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">{t('Thêm kiện thủ công')}</h3>
  <p className="text-[11px] font-bold text-slate-500">
  {themKienOptions.length} / {remainingPackingItems.length} {t('kiện đóng gói chưa lên xe')}
  </p>
  </div>
  </div>
  <button
  onClick={() => setShowThemKienModal(false)}
  className="text-slate-400 hover:text-rose-500 cursor-pointer"
  aria-label={t('Đóng')}
  >
  <Plus size={20} className="rotate-45" />
  </button>
  </div>

  <div className="px-6 pt-4">
  <input
  value={themKienSearch}
  onChange={e => setThemKienSearch(e.target.value)}
  placeholder={t('Tìm theo tên kiện, cụm, dự án, mã QR...')}
  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 placeholder:text-slate-300"
  />
  </div>

  <div className="p-6 overflow-y-auto">
  {themKienOptions.length === 0 ? (
  <div className="py-10 text-center rounded-lg border border-dashed border-slate-200">
  <CheckCircle size={36} className="mx-auto mb-2 text-emerald-600" />
  <p className="text-xs font-black uppercase tracking-wide text-slate-500">
  {remainingPackingItems.length === 0 ? t('Tất cả kiện đóng gói đã được lên xe') : t('Không có kiện khớp từ khoá')}
  </p>
  </div>
  ) : (
  <div className="border border-slate-100 rounded-lg overflow-hidden">
  <table className="w-full text-left border-collapse">
  <thead>
  <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider">
  <th className="px-3 py-2 w-10">{t('STT')}</th>
  <th className="px-3 py-2">{t('Dự án')}</th>
  <th className="px-3 py-2">{t('Cụm')}</th>
  <th className="px-3 py-2">{t('Tên kiện')}</th>
  <th className="px-3 py-2 text-center">{t('Kích thước')}</th>
  <th className="px-3 py-2 text-center">{t('SL')}</th>
  <th className="px-3 py-2 text-center w-28">{t('Tác vụ')}</th>
  </tr>
  </thead>
  <tbody className="divide-y divide-slate-100">
  {themKienOptions.map((entry: any, idx: number) => {
  const size = getPackingItemSize(entry.item, allPackingItems);
  return (
  <tr key={`${entry.packingDocId}-${entry.item.id || idx}`} className="text-xs hover:bg-slate-100 transition-colors">
  <td className="px-3 py-2 font-mono text-[10px] text-slate-400">{idx + 1}</td>
  <td className="px-3 py-2">
  <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase tracking-wider">
  {entry.projectCode || currentPkl.projectId || '—'}
  </span>
  </td>
  <td className="px-3 py-2 font-bold text-slate-600">{entry.item.cluster || '—'}</td>
  <td className="px-3 py-2 font-bold text-slate-800">{entry.item.name}</td>
  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-500">{size || '—'}</td>
  <td className="px-3 py-2 text-center font-black text-slate-700">{entry.item.quantity || 1}</td>
  <td className="px-3 py-2 text-center">
  <button
  type="button"
  onClick={() => loadItemDirectly(entry.item, entry.packingDocId, entry.item.rawQR || entry.item.name)}
  disabled={isSavingLoading}
  title={t('Thêm kiện lên xe')}
  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-all disabled:opacity-40 cursor-pointer"
  >
  <Truck size={12} />
  {t('Thêm')}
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

  <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end">
  <button
  onClick={() => setShowThemKienModal(false)}
  className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
  >
  {t('ĐÓNG')}
  </button>
  </div>
  </div>
  </div>
  )}

  {/* Modal: kiện đóng gói còn lại chưa lên xe */}
  {showRemainingModal && (
  <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
  <div className="bg-white border border-slate-100 rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col font-sans">
  <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
  <div className="flex items-center gap-3">
  <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-lg">
  <ListChecks size={18} />
  </div>
  <div>
  <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">{t('Kiện còn lại chưa lên xe')}</h3>
  <p className="text-[11px] font-bold text-slate-500">
  {remainingPackingItems.length} / {tongKienPhieu} {t('kiện đóng gói chưa lên xe')}
  {' · '}{t('Đã lên')} {daLenPhieu}
  </p>
  </div>
  </div>
  <button
  onClick={() => setShowRemainingModal(false)}
  className="text-slate-400 hover:text-rose-500 cursor-pointer"
  aria-label={t('Đóng')}
  >
  <Plus size={20} className="rotate-45" />
  </button>
  </div>

  <div className="p-6 overflow-y-auto">
  {remainingPackingItems.length === 0 ? (
  <div className="py-10 text-center rounded-lg border border-dashed border-slate-200">
  <CheckCircle size={36} className="mx-auto mb-2 text-emerald-600" />
  <p className="text-xs font-black uppercase tracking-wide text-slate-500">{t('Tất cả kiện đóng gói đã được lên xe')}</p>
  </div>
  ) : (
  <div className="border border-slate-100 rounded-lg overflow-hidden">
  <table className="w-full text-left border-collapse">
  <thead>
  <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider">
  <th className="px-3 py-2 w-10">{t('STT')}</th>
  <th className="px-3 py-2">{t('Dự án')}</th>
  <th className="px-3 py-2">{t('Cụm')}</th>
  <th className="px-3 py-2">{t('Tên kiện')}</th>
  <th className="px-3 py-2 text-center">{t('Kích thước')}</th>
  <th className="px-3 py-2 text-center">{t('SL')}</th>
  {hasRole('admin') && <th className="px-3 py-2 text-center w-24">{t('Tác vụ')}</th>}
  </tr>
  </thead>
  <tbody className="divide-y divide-slate-100">
  {remainingPackingItems.map((entry: any, idx: number) => {
  const size = getPackingItemSize(entry.item, allPackingItems);
  return (
  <tr key={`${entry.packingDocId}-${entry.item.id || idx}`} className="text-xs group hover:bg-emerald-100 transition-colors">
  <td className="px-3 py-2 font-mono text-[10px] text-slate-400">{idx + 1}</td>
  <td className="px-3 py-2">
  <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase tracking-wider">
  {entry.projectCode || currentPkl.projectId || '—'}
  </span>
  </td>
  <td className="px-3 py-2 font-bold text-slate-600">{entry.item.cluster || '—'}</td>
  <td className="px-3 py-2 font-bold text-slate-800">{entry.item.name}</td>
  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-500">{size || '—'}</td>
  <td className="px-3 py-2 text-center font-black text-slate-700">{entry.item.quantity || 1}</td>
  {hasRole('admin') && (
  <td className="px-3 py-2 text-center">
  <button
  type="button"
  onClick={() => loadItemDirectly(entry.item, entry.packingDocId, entry.item.rawQR || entry.item.name)}
  disabled={isSavingLoading}
  title={t('Thêm kiện lên xe')}
  className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-all disabled:opacity-40 cursor-pointer"
  >
  <Truck size={12} />
  {t('Lên xe')}
  </button>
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

  <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end">
  <button
  onClick={() => setShowRemainingModal(false)}
  className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
  >
  {t('ĐÓNG')}
  </button>
  </div>
  </div>
  </div>
  )}

  {/* Modal: thông tin đầy đủ của kiện đã bốc */}
  {loadedInfoRow && (() => {
  const infoItem = loadedInfoRow.item || {};
  const infoSize = getPackingItemSize(infoItem, allPackingItems);
  const infoRaw = String((infoItem as any).rawQR || '').replace(/----.*----/, '').trim();
  const infoReceiveKey = normalizeLoadRawQR((infoItem as any).rawQR || '').toLowerCase().trim();
  const infoReceived = Boolean(infoReceiveKey) && receivedKeys.has(infoReceiveKey);
  const infoProject = (loadedInfoRow.projectCode || '').trim();
  const infoProjectName = (loadedInfoRow.projectName || '').trim();
  const infoRows: { label: string; value: string }[] = [
    { label: t('Tên kiện'), value: infoItem.name || '—' },
    { label: t('Dự án'), value: infoProject ? `${formatProjectCode(infoProject)}${infoProjectName ? ` · ${infoProjectName}` : ''}` : '—' },
    { label: t('Cụm'), value: infoItem.cluster || '—' },
    { label: t('Kích thước (WxDxH)'), value: infoSize || '—' },
    { label: t('Loại kiện'), value: loadSubTypeLabel(infoItem.subType) },
    { label: t('Ngày giờ quét'), value: formatLoadedTime(loadedInfoRow.loadedAt) || '—' },
    { label: t('Trạng thái'), value: infoReceived ? t('Đã nhận hàng') : t('Chưa nhận hàng') },
  ];
  return (
  <div className="fixed inset-0 z-[125] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
  <div className="bg-white border border-slate-100 rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col font-sans">
  <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
  <div className="flex items-center gap-3 min-w-0">
  <div className="p-2.5 bg-indigo-100 text-indigo-700 rounded-lg shrink-0">
  <Info size={18} />
  </div>
  <div className="min-w-0">
  <h3 className="text-sm font-black uppercase tracking-tight text-slate-900 truncate" title={infoItem.name}>{t('Thông tin kiện')}</h3>
  <p className="text-[11px] font-bold text-slate-500 truncate">{infoItem.name || '—'}</p>
  </div>
  </div>
  <button
  onClick={() => setLoadedInfoRow(null)}
  className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
  aria-label={t('Đóng')}
  >
  <Plus size={20} className="rotate-45" />
  </button>
  </div>
  <div className="p-6 overflow-y-auto">
  <div className="border border-slate-100 rounded-lg divide-y divide-slate-100">
  {infoRows.map(row => (
  <div key={row.label} className="flex items-start gap-3 px-3 py-2">
  <span className="w-36 shrink-0 text-[10px] font-black uppercase tracking-wider text-slate-400">{row.label}</span>
  <span className="min-w-0 flex-1 text-xs font-bold text-slate-800 break-words">{row.value}</span>
  </div>
  ))}
  {/* Mã QR: sửa được ngay trong modal */}
  <div className="flex items-start gap-3 px-3 py-2">
  <span className="w-36 shrink-0 text-[10px] font-black uppercase tracking-wider text-slate-400">{t('Mã QR')}</span>
  <div className="min-w-0 flex-1">
  {editRawQR === null ? (
  <div className="flex items-center gap-2">
  <span className="min-w-0 flex-1 text-xs font-bold text-slate-800 break-words font-mono">{infoRaw || '—'}</span>
  {!isGuest && (
  <button
  onClick={() => setEditRawQR(infoRaw)}
  className="shrink-0 px-2 py-1 bg-slate-100 hover:bg-indigo-100 text-slate-500 hover:text-indigo-700 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors"
  >
  {t('Sửa')}
  </button>
  )}
  </div>
  ) : (
  <div className="flex items-center gap-2">
  <input
  value={editRawQR}
  onChange={e => setEditRawQR(e.target.value)}
  placeholder={t('Nhập mã QR')}
  className="min-w-0 flex-1 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800 focus:border-indigo-500 focus:outline-none"
  />
  <button
  onClick={handleSaveRawQR}
  disabled={isSyncing}
  className="shrink-0 px-2 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors disabled:opacity-50"
  >
  {t('Lưu')}
  </button>
  <button
  onClick={() => setEditRawQR(null)}
  className="shrink-0 px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors"
  >
  {t('Hủy')}
  </button>
  </div>
  )}
  </div>
  </div>
  </div>
  </div>
  <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end">
  <button
  onClick={() => setLoadedInfoRow(null)}
  className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
  >
  {t('ĐÓNG')}
  </button>
  </div>
  </div>
  </div>
  );
  })()}

{/* Centered Toast for QR Scan */}
 <AnimatePresence>
 {centeredToast.show && (
 <motion.div
 initial={{ opacity: 0, scale: 0.85, y: 0 }}
 animate={{ opacity: 1, scale: 1, y: 0 }}
 exit={{ opacity: 0, scale: 0.85, y: 0 }}
 transition={{ type: 'spring', damping: 20, stiffness: 300 }}
 className="fixed inset-0 z-[200] flex items-center justify-center pointer-events-none"
 >
 <div className="bg-emerald-600 text-white px-8 py-5 rounded-xl shadow-2xl border border-emerald-500 flex items-center gap-3 max-w-sm">
 <CheckCircle size={28} className="shrink-0" />
 <span className="text-sm font-black uppercase tracking-wide leading-snug">{centeredToast.message}</span>
 </div>
 </motion.div>
 )}
 </AnimatePresence>
 </div>
 );
}
