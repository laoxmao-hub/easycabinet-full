/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import NhanCanGiao from '../components/NhanCanGiao';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { createPortal } from 'react-dom';
import { Boxes, Plus, Search, Trash2, Package, Loader2, Save, X, BarChart3, ArrowDownLeft, ArrowUpRight, History, Download, User, CheckCircle2, AlertTriangle, Building, FileText, Info, Tag, RefreshCw, FileSpreadsheet, Upload, CheckSquare, Edit3, Power, Pencil, RotateCcw, ChevronRight, Lock, Unlock, Send, Zap, ClipboardCheck, MessageSquare, Truck, Paperclip, ImageIcon, Printer, Copy, Check, Eye, EyeOff } from 'lucide-react';
import { 
 collection, addDoc, serverTimestamp, deleteDoc, doc, updateDoc, getDoc, setDoc, 
 onSnapshot, query, orderBy, limit, getDocs, writeBatch, where, getCountFromServer, startAfter 
} from 'firebase/firestore';
import type { QueryDocumentSnapshot, QuerySnapshot } from 'firebase/firestore';
import { useAuth } from '../lib/AuthContext';
import { useAlert } from '../lib/AlertContext';
import { noiDungYeuCauXuat, VAI_TRO_NHAN_YEU_CAU_XUAT } from '../lib/thongBaoKho';
import { useUrlState, useUrlStateFor } from '../lib/deepLink';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { useLienKet } from '../lib/lienKet';
import { maNhapPhieu, usePhieuNhapCuaToi, xoaBanNhap } from '../lib/phieuNhapKho';
import { useQuyen } from '../lib/phanQuyen';
import { db } from '../lib/firebase';
import { ProjectEntry, Accessory } from '../types';
import { batchUpdateProjectModules, findProjectConfigId } from '../lib/dualWrite';
import { diemTuKhoa, khopTuKhoa, normalizeSearchText, round1, fmt1, rankSearchMatches, matchSearchText } from '../lib/formatters';
import { normalizeMaterialName } from '../lib/materialMatch';

import { uploadToCloudinary, cloudinaryPublicIdFromName } from '../lib/cloudinary';
import { KHO_VAT_TU, KhoVatTu, gopVatTuTheoMa, khoCuaVatTu, mocThoiGian, nhanKho, sapXepMoiNhat } from '../lib/materialSources';
import { boSungDuocChoGoc, haiCotThuongHieu, khopChuoiThuongHieu, khoaVatTu, nhanThuongHieu, timBienThe, timTonKho } from '../lib/thuongHieu';
import { thuongHieuBom } from '../lib/bomDuAn';
import { syncMaterialNameToDocuments, syncMaterialCatalogName, syncMaterialCatalogGroup } from '../lib/syncMaterialName';
import { maPhieuKho } from '../lib/soKho';
import { inHTML } from '../lib/hcns';
import { dsChoNhan, khoXacNhanNhanHang, type DongNhanHang, type PhieuChoNhan } from '../lib/nhanHang';
import { tinhPhanBo, useTonPhanBo } from '../lib/tonPhanBo';
import { boPhanCuaPhieu, boPhanLapTu, mauBoPhanLap } from '../lib/boPhanDeNghiXuat';
import { capNhatPhieuCapSauKho, chiaPhanGiu, taoDeNghiBuLai } from '../lib/capKhoKeHoach';
import { luuChungTu, xoaChungTu, ganLaiMaChungTu, type TepChoLuu } from '../lib/chungTuKho';
import { ONhapChungTu, XemChungTu } from '../components/ChungTuNhapKho';
import { LOAI_KHO, LoaiKho, MA_XUONG, laMaXuong, loaiKhoCua, goiYLoaiKho, thongTinLoaiKho, khoaNguoiNhan, dsCapPhat, DongCapPhat } from '../lib/loaiKho';
import { SyncBomMaterialsModal, BomSyncItem } from '../components/inventory/SyncBomMaterialsModal';
import KhaiBaoMaVatTuModal from '../components/KhaiBaoMaVatTuModal';
import {
  locVatTuDoiChieu,
  taoDongXuatDoiChieu,
  docDongDoiChieuTuExcel,
  tinhDoiChieu,
  dongCanDieuChinh,
  sapXepBangDoiChieu,
  maNhomChuanCuaVatTu,
  lamSachTenVatTu,
  COT_DOI_CHIEU,
  DO_RONG_COT_DOI_CHIEU,
} from '../lib/stocktakeDoiChieu';
import type { KetQuaDoiChieu } from '../lib/stocktakeDoiChieu';
import * as XLSX from 'xlsx';
import { laMaVatTuCu, maHienThiCuaVatTu, maVatTuHienThi } from '../lib/maVatTuHienThi';
import MaVatTuCopy from '../components/MaVatTuCopy';
import { datDanhMucTenVatTu, tenDongSoKho, tenVatTuCoPipe } from '../lib/tenVatTu';
import { diemVatTu, locVatTuTheoBoLoc } from '../lib/locVatTu';
import { ThanhLocVatTu, useBoLocVatTu } from '../components/ThanhLocVatTu';

function MaterialSearchAdder({
 materials,
 onAdd,
 placeholder,
 excludeIds = []
}: {
 materials: Material[];
 onAdd: (material: Material) => void;
 placeholder?: string;
 excludeIds?: string[];
}) {
 const [query, setQuery] = useState('');
 const [open, setOpen] = useState(false);
 const [highlight, setHighlight] = useState(0);
 const containerRef = useRef<HTMLDivElement>(null);
 const inRef = useRef<HTMLInputElement>(null);
 // Bộ lọc dùng chung lấy từ Danh Mục Vật Tư trung tâm
 const { boLoc, setBoLoc } = useBoLocVatTu(materials);
 /** Chọn bộ lọc xong: giữ danh sách mở và trả con trỏ về ô tìm để ↑/↓/Enter hoạt động ngay */
 const doiBoLoc = (b: typeof boLoc) => { setBoLoc(b); setOpen(true); requestAnimationFrame(() => inRef.current?.focus({ preventScroll: true })); };

 // Loại bỏ các vật tư đã có trong phiếu
 const available = React.useMemo(() => {
 const excluded = new Set(excludeIds);
 return materials.filter(m => !excluded.has(m.id || ''));
 }, [materials, excludeIds]);

 const filtered = React.useMemo(() =>
  locVatTuTheoBoLoc(available, { ...boLoc, tim: query }).slice(0, 50)
 , [available, boLoc, query]);

 React.useEffect(() => { setHighlight(0); }, [query, boLoc]);

 React.useEffect(() => {
 const handler = (e: MouseEvent) => {
 if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
 setOpen(false);
 }
 };
 document.addEventListener('mousedown', handler);
 return () => document.removeEventListener('mousedown', handler);
 }, []);

 const addItem = (m: Material) => {
 onAdd(m);
 setQuery('');
 setOpen(false);
 setHighlight(0);
 };

 const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
 if (e.key === 'ArrowDown') {
 e.preventDefault();
 setOpen(true);
 setHighlight(h => Math.min(h + 1, Math.max(filtered.length - 1, 0)));
 } else if (e.key === 'ArrowUp') {
 e.preventDefault();
 setHighlight(h => Math.max(h - 1, 0));
 } else if (e.key === 'Enter') {
 e.preventDefault();
 if (open && filtered[highlight]) {
 addItem(filtered[highlight]);
 }
 } else if (e.key === 'Escape') {
 setOpen(false);
 }
 };

 return (
 <div ref={containerRef} className="relative">
 <input
 ref={inRef}
 type="text"
 value={query}
 onChange={e => { setQuery(e.target.value); setOpen(true); }}
 onFocus={() => setOpen(true)}
 onKeyDown={handleKeyDown}
 placeholder={placeholder || 'Gõ tên/mã vật tư, Enter để thêm vào phiếu...'}
 className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
 />

 {open && (
 <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-80 overflow-y-auto">
 <div className="p-2 border-b border-slate-200 bg-slate-100 sticky top-0 z-10">
 <ThanhLocVatTu nho ds={materials} boLoc={boLoc} onChange={doiBoLoc} />
 </div>
 {filtered.length > 0 ? (
 filtered.map((m, i) => (
 <button
 key={m.id}
 type="button"
 onClick={() => addItem(m)}
 onMouseEnter={() => setHighlight(i)}
 className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 border-b border-slate-100 last:border-b-0 cursor-pointer transition-colors ${i === highlight ? 'bg-indigo-100' : 'hover:bg-slate-100'}`}
 >
 <MaVatTuCopy ma={maHienThiCuaVatTu(m)} className="font-mono font-black text-indigo-700 shrink-0" iconSize={11} />
 <span className="flex-1 font-bold text-slate-800 truncate normal-case">{m.name}</span>
 {(m.maThuongHieu || m.brand) && <span className="text-[9px] font-black text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-lg shrink-0 normal-case">{nhanThuongHieu(m.maThuongHieu, m.brand)}</span>}
 {m.category && <span className="text-[8px] font-black text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-lg shrink-0">{m.category}</span>}
 <span className="text-[9px] text-slate-400 shrink-0 whitespace-nowrap">Tồn: {fmt1(m.currentStock)} {m.unit}</span>
 </button>
 ))
 ) : (
 <div className="px-3 py-2 text-xs font-semibold text-slate-400">
 {materials.length === 0 ? 'Không có vật tư nào để chọn (phiếu xuất chỉ hiện vật tư còn tồn)' : available.length === 0 ? 'Tất cả vật tư đã có trong phiếu' : 'Không tìm thấy vật tư khớp'}
 </div>
 )}
 </div>
 )}
 </div>
 );
}


function QtyInput({ value, onValueChange, className, min, max, step, placeholder }: {
 value: number;
 onValueChange: (v: number) => void;
 className?: string;
 min?: number | string;
 max?: number | string;
 step?: number | string;
 placeholder?: string;
}) {
 // Hiển thị giá trị đã làm tròn 1 chữ số thập phân để dữ liệu cũ lưu
 // số thực (15.999999999999998) không hiện nguyên văn trong ô nhập.
 const display = (v: number) => {
  if (!v) return '';
  return String(round1(v));
 };
 const [raw, setRaw] = useState<string>(() => display(value));
 const isFocused = useRef(false);
 // Đồng bộ khi giá trị thay đổi từ bên ngoài (kẹp BOM, reset phiếu...) khi KHÔNG đang gõ
 useEffect(() => {
  if (!isFocused.current) setRaw(display(value));
 }, [value]);
 return (
  <input
   type="number"
   inputMode="decimal"
   min={min ?? 0}
   step={step ?? 0.5}
   max={max}
   placeholder={placeholder ?? 'SL'}
   className={className}
   value={raw}
   onFocus={e => { isFocused.current = true; e.currentTarget.select(); }}
   onBlur={() => {
    isFocused.current = false;
    const v = round1(Number(raw) || 0);
    setRaw(v ? String(v) : '');
    onValueChange(v);
   }}
   onChange={e => {
    const t = e.target.value;
    setRaw(t);
    onValueChange(round1(Number(t) || 0));
   }}
  />
 );
}
/**
 * Ô chọn vật tư có dropdown gợi ý (↑/↓ di chuyển, Enter chọn) — port từ app cũ
 * (tab Kho Hàng › Kiểm kê) để thủ kho gõ tên/mã thay vì cuộn danh sách dài.
 */
function MaterialSearchSelect({
 materials,
 value,
 onSelect,
 placeholder
}: {
 materials: Material[];
 value: string;
 onSelect: (id: string) => void;
 placeholder?: string;
}) {
 const [query, setQuery] = useState('');
 const [open, setOpen] = useState(false);
 const [highlight, setHighlight] = useState(0);
 const containerRef = useRef<HTMLDivElement>(null);
 const inRef = useRef<HTMLInputElement>(null);
 // Bộ lọc dùng chung lấy từ Danh Mục Vật Tư trung tâm
 const { boLoc, setBoLoc } = useBoLocVatTu(materials);
 /** Chọn bộ lọc xong: giữ danh sách mở và trả con trỏ về ô tìm để ↑/↓/Enter hoạt động ngay */
 const doiBoLoc = (b: typeof boLoc) => { setBoLoc(b); setOpen(true); requestAnimationFrame(() => inRef.current?.focus({ preventScroll: true })); };

 const selectedMat = materials.find(m => m.id === value);

 const filtered = React.useMemo(() =>
  locVatTuTheoBoLoc(materials, { ...boLoc, tim: query }).slice(0, 50)
 , [materials, boLoc, query]);

 // Reset highlight mỗi khi bộ lọc thay đổi
 React.useEffect(() => { setHighlight(0); }, [query, boLoc]);

 // Đóng dropdown khi click ra ngoài
 React.useEffect(() => {
  const handler = (e: MouseEvent) => {
   if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
    setOpen(false);
   }
  };
  document.addEventListener('mousedown', handler);
  return () => document.removeEventListener('mousedown', handler);
 }, []);

 const selectItem = (m: Material) => {
  onSelect(m.id || '');
  setOpen(false);
  setQuery('');
 };

 const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'ArrowDown') {
   e.preventDefault();
   setOpen(true);
   setHighlight(h => Math.min(h + 1, Math.max(filtered.length - 1, 0)));
  } else if (e.key === 'ArrowUp') {
   e.preventDefault();
   setHighlight(h => Math.max(h - 1, 0));
  } else if (e.key === 'Enter') {
   e.preventDefault();
   if (open && filtered[highlight]) {
    selectItem(filtered[highlight]);
   }
  } else if (e.key === 'Escape') {
   setOpen(false);
  }
 };

 return (
  <div ref={containerRef} className="relative">
   <input
    ref={inRef}
    type="text"
    value={query}
    onChange={e => { setQuery(e.target.value); setOpen(true); }}
    onFocus={() => setOpen(true)}
    onKeyDown={handleKeyDown}
    placeholder={placeholder || (selectedMat ? `${maHienThiCuaVatTu(selectedMat)} - ${selectedMat.name}` : 'Gõ tên/mã vật tư...')}
    className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
   />

   {open && (
    <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-80 overflow-y-auto">
     <div className="p-2 border-b border-slate-200 bg-slate-100 sticky top-0 z-10">
      <ThanhLocVatTu nho ds={materials} boLoc={boLoc} onChange={doiBoLoc} />
     </div>
     {filtered.length > 0 ? (
      filtered.map((m, i) => (
       <button
        key={m.id}
        type="button"
        onClick={() => selectItem(m)}
        onMouseEnter={() => setHighlight(i)}
        className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 border-b border-slate-100 last:border-b-0 cursor-pointer transition-colors ${i === highlight ? 'bg-indigo-100' : 'hover:bg-slate-100'}`}
       >
        <MaVatTuCopy ma={maHienThiCuaVatTu(m)} className="font-mono font-black text-indigo-700 shrink-0" iconSize={11} />
        <span className="flex-1 font-bold text-slate-800 truncate normal-case">{m.name}</span>
 {(m.maThuongHieu || m.brand) && <span className="text-[9px] font-black text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-lg shrink-0 normal-case">{nhanThuongHieu(m.maThuongHieu, m.brand)}</span>}
        {m.category && <span className="text-[8px] font-black text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-lg shrink-0">{m.category}</span>}
        <span className="text-[9px] text-slate-400 shrink-0 whitespace-nowrap">Tồn: {fmt1(m.currentStock)} {m.unit}</span>
       </button>
      ))
     ) : (
      <div className="px-3 py-2 text-xs font-semibold text-slate-400">
       Không tìm thấy vật tư khớp
      </div>
     )}
    </div>
   )}
  </div>
 );
}

// Định nghĩa types cho Module Quản Lý Kho
export interface Material {
 id?: string;
 /** Collection chứa vật tư (kh_inventory / kh_materials / materials) */
 nguonKho?: KhoVatTu;
 code: string;
 name: string;
 unit: string;
 category: string;
 /** Tên thương hiệu và Mã thương hiệu (mã màu / mã hàng của hãng) — phân biệt vật tư cùng loại khác hãng */
 brand?: string;
 maThuongHieu?: string;
 currentStock: number;
 minStock: number;
 note?: string;
 status: 'active' | 'inactive';
 // Số lượng chừa cho BOM khi vật tư bị khoá (bản cũ)
 bomLockQty?: number;
 /** Phân loại kho: máy móc-CCDC / vật tư sản xuất chung / vật tư theo đơn hàng (BOM) */
 loaiKho?: LoaiKho;
 /** CCDC đang cấp phát: khoá người nhận → số lượng đang giữ */
 dangCapPhat?: Record<string, DongCapPhat>;
 createdAt: any;
}

export interface StockTransaction {
 id?: string;
 materialId: string;
 materialName: string;
 materialCode: string;
 unit: string;
 type: 'IMPORT' | 'EXPORT' | 'IMPORT_INITIAL' | 'STOCK_TAKE' | 'EXPORT_REQUEST';
 quantity: number; // Có thể âm/dương tùy giao dịch
 stockBefore: number;
 stockAfter: number;
 projectId?: string;
 projectName?: string;
 // Các trường bản cũ thêm (giữ optional để dữ liệu mới chưa có vẫn chạy)
 projectIds?: string[];
 projectNames?: string[];
 ticketCode?: string;
 ticketNote?: string;
 issuedToUserId?: string | null;
 issuedToName?: string | null;
 note?: string;
 createdBy: string;
 createdByEmail: string;
 createdAt: any;
}

export interface StockReceipt {
 id?: string;
 receiptCode: string;
 supplier: string;
 items: {
 materialId: string;
 materialName: string;
 materialCode: string;
 quantity: number;
 unit: string;
 }[];
 createdBy: string;
 createdAt: any;
}

export interface StockIssue {
 id?: string;
 issueCode: string;
 projectId: string;
 items: {
 materialId: string;
 materialName: string;
 materialCode: string;
 quantity: number;
 unit: string;
 }[];
 createdBy: string;
 createdAt: any;
}

interface InventoryScreenProps {
 items: any[]; // Giữ nguyên prop của App.tsx để tránh lỗi biên dịch
 projectEntries: ProjectEntry[];
 // Vật tư ván cấp dự án (projectConfigs.projectPanels) — cùng nguồn với tab "Vật tư BOM"
 projectPanelsByCode?: Record<string, any[]>;
 loading: boolean;
 /**
  * Danh sách dự án khai báo ở Quản lý dự án (kể cả dự án chưa nạp cấu kiện):
  * kho chọn dự án, lọc sổ cái và gắn mã dự án theo đúng danh sách này để đồng bộ với dự án.
  */
 duAnHeThong?: { code: string; name: string; isCompleted?: boolean }[];
}

const MATERIAL_CATEGORIES = [
 'Ván',
 'Laminate',
 'Chỉ PVC',
 'Phụ kiện',
 'Keo',
 'Thiết bị điện',
 'Khác'
];

// Sinh danh sách số trang cho phân trang (dấu ... khi quá nhiều trang)
function getPageNumbers(total: number, current: number): (number | '...')[] {
 if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
 const pages: (number | '...')[] = [1];
 const start = Math.max(2, current - 1);
 const end = Math.min(total - 1, current + 1);
 if (start > 2) pages.push('...');
 for (let i = start; i <= end; i++) pages.push(i);
 if (end < total - 1) pages.push('...');
 pages.push(total);
 return pages;
}

// ─── PHIẾU XUẤT NHẬP: gom giao dịch theo phiếu (ticketCode) ───
// Tìm mã phiếu từ note — hỗ trợ dữ liệu cũ chưa có trường ticketCode
function parseTicketFromNote(note?: string): string | null {
 if (!note) return null;
 const m = note.match(/(PN|PX)-\d{8}-\d{4,}/);
 return m ? m[0] : null;
}

/**
 * Tách phần GHI CHÚ TỪNG VẬT TƯ ra khỏi `note`.
 * - Dữ liệu cũ: app ghép sẵn "Nhập kho theo phiếu PN-xxx — <ghi chú>" hoặc
 *   "Xuất dự án <code> theo phiếu PX-xxx" → bỏ tiền tố/hậu tố tự sinh.
 * - Dữ liệu mới: `note` CHÍNH LÀ ghi chú thô người dùng nhập (mã phiếu nằm ở
 *   `ticketCode`, ghi chú phiếu ở `ticketNote`) → giữ nguyên.
 */
function extractItemNote(note?: string): string {
 const raw = String(note || '').trim();
 if (!raw) return '';
 // Ghi chú tự sinh của các luồng phiếu cũ (không phải người dùng nhập) → không hiển thị
 const laTienToTuSinh = (s: string) =>
  s.startsWith('Nhập kho theo phiếu') ||
  s.startsWith('Xuất cho dự án') ||
  s.startsWith('Xuất dự án') ||
  s.startsWith('Kho nhận hàng theo đơn') ||
  s.startsWith('Cấp theo đề nghị vật tư') ||
  s.includes('Duyệt xuất tự động theo yêu cầu');
 // Ghi chú thô người dùng nhập → hiển thị và sửa trực tiếp
 if (!laTienToTuSinh(raw)) return raw;
 const m = raw.match(/^(.*?)\s+—\s+(.+)$/s);
 if (!m || !laTienToTuSinh(m[1])) return '';
 return m[2].split(/\s+—\s+Dự án:/)[0].trim();
}

/**
 * Sổ kho nằm ở HAI tên collection: bản 1116 ghi `kh_stockTransactions` /
 * `kh_exportproposals`, bản này ghi `stockTransactions` / `export_proposals`.
 * Màn kho ĐỌC GỘP cả hai (không đổi chỗ ghi) để lịch sử cũ vẫn hiện đủ;
 * bỏ trùng theo id nên dòng nào có ở cả hai nơi cũng chỉ hiện một lần.
 */
const COLL_SO_KHO = ['kh_stockTransactions', 'stockTransactions'] as const;
const COLL_DE_NGHI_XUAT = ['kh_exportproposals', 'export_proposals'] as const;

/** Gộp danh sách bản ghi từ nhiều collection, bỏ trùng theo id (giữ bản gặp trước). */
function gopTheoId<T extends { id?: string }>(...ds: Array<T[] | undefined>): T[] {
  const map = new Map<string, T>();
  ds.forEach(list => (list || []).forEach((row, i) => {
    if (!row) return;
    // Dòng đã xoá khỏi phiếu (bản ghi đánh dấu daXoa trong kh_stockTransactions) → ẩn
    if ((row as any).daXoa === true) return;
    const key = row.id || `khong-id-${map.size}-${i}`;
    if (!map.has(key)) map.set(key, row);
  }));
  return Array.from(map.values());
}

/**
 * Gom giao dịch sổ kho thành phiếu NHẬP hoặc phiếu XUẤT, mới nhất trước.
 * Dùng cho khối "Lịch sử Nhập kho" / "Lịch sử Xuất kho" ngay trong tab lập phiếu.
 */
function nhomPhieuTheoLoai(rows: any[], loai: 'NHAP' | 'XUAT') {
  const map = new Map<string, { ticketCode: string; items: any[] }>();
  for (const tx of rows || []) {
    const laNhap = tx?.type === 'IMPORT' || tx?.type === 'IMPORT_INITIAL';
    if (loai === 'NHAP' ? !laNhap : tx?.type !== 'EXPORT') continue;
    const code = tx.ticketCode || parseTicketFromNote(tx.note) || tx.id || '—';
    let grp = map.get(code);
    if (!grp) { grp = { ticketCode: code, items: [] }; map.set(code, grp); }
    grp.items.push(tx);
  }
  return Array.from(map.values()).sort((a, b) =>
    Math.max(...b.items.map((i: any) => mocThoiGian(i.createdAt))) - Math.max(...a.items.map((i: any) => mocThoiGian(i.createdAt)))
  );
}

/** Gộp + sắp xếp mới nhất trước theo `createdAt` — dùng cho sổ kho và phiếu xuất. */
function gopMoiNhat<T extends { id?: string; createdAt?: any }>(...ds: Array<T[] | undefined>): T[] {
  return gopTheoId(...ds).sort((a, b) => mocThoiGian(b.createdAt) - mocThoiGian(a.createdAt));
}

/**
 * Dòng sổ kho được đọc từ collection nào thì sửa/xoá phải trỏ về đúng collection đó
 * (`__coll` do bước đọc gộp gắn vào). Dữ liệu cũ nằm ở kh_stockTransactions.
 */
function collCuaDong(tx?: { __coll?: string } | null): string {
  return (tx && tx.__coll) || 'stockTransactions';
}

/** Phiếu đề nghị xuất đọc gộp từ 2 collection → duyệt/sửa/xoá ở đúng nơi chứa nó. */
function collCuaDeNghi(req?: { __coll?: string } | null): string {
 return (req && req.__coll) || 'export_proposals';
}

/**
 * Tìm bản ghi phiếu gốc (`stockReceipts` / `stockIssues`) theo số phiếu kho (mã PN/PX).
 * Thử lần lượt các tên trường có thể có (receiptCode/issueCode, ticketCode, maPhieu,
 * maPN/maPX, soPhieu). Lỗi truy vấn hoặc không thấy thì quét collection và so khớp
 * ở client — để phiếu gốc (kể cả phiếu nhập tạo từ nhận hàng theo đơn PO) luôn
 * được cập nhật, không bị lệch với sổ kho.
 */
async function timPhieuGocTheoMaPhieu(isImport: boolean, ticketCode: string): Promise<{ refs: any[]; loi: boolean }> {
 const coll = isImport ? 'stockReceipts' : 'stockIssues';
 const truongs = isImport
  ? ['receiptCode', 'ticketCode', 'maPhieu', 'maPN', 'soPhieu']
  : ['issueCode', 'ticketCode', 'maPhieu', 'maPX', 'soPhieu'];
 const maSo = Array.from(new Set([String(ticketCode || '').trim(), String(ticketCode || '').trim().toUpperCase()].filter(Boolean)));
 const thay = new Map<string, any>();
 let loi = false;
 for (const truong of truongs) {
  for (const ma of maSo) {
   try {
    const snaps = await getDocs(query(collection(db, coll), where(truong, '==', ma)));
    snaps.docs.forEach(d => thay.set(d.id, d.ref));
   } catch (err) {
    loi = true;
    console.warn(`[Kho] Không truy vấn được ${coll}.${truong}:`, err);
   }
  }
 }
 if (thay.size === 0) {
  try {
   const snap = await getDocs(collection(db, coll));
   snap.docs.forEach(d => {
    const x: any = d.data() || {};
    const khop = truongs.some(f => {
     const v = String(x?.[f] || '').trim().toUpperCase();
     return !!v && maSo.includes(v);
    });
    if (khop) thay.set(d.id, d.ref);
   });
  } catch (err) {
   loi = true;
   console.warn(`[Kho] Không quét được ${coll} để tìm phiếu gốc:`, err);
  }
 }
 return { refs: [...thay.values()], loi };
}

interface ReceiptGroup {
 ticketCode: string;
 type: 'IMPORT' | 'EXPORT';
 items: StockTransaction[];
}

// Dòng vật tư vượt SL BOM của dự án khi duyệt phiếu yêu cầu xuất
interface OverBomRow {
 materialCode: string;
 materialName: string;
 projectCode: string;
 bomQty: number;
 issuedQty: number;
 requestQty: number;
 totalQty: number;
 overQty: number;
}

/** Phiếu yêu cầu xuất đã được duyệt vượt BOM (dùng cho bộ lọc "Vượt BOM"). */
function laPhieuVuotBom(r: any): boolean {
 return r?.overBom === true || (Array.isArray(r?.overBomItems) && r.overBomItems.length > 0);
}

// Dòng vật tư trong modal Điều chỉnh phiếu (txId rỗng = dòng mới thêm)
interface EditTicketItem {
 txId?: string;
 materialId: string;
 materialName: string;
 materialCode: string;
 unit: string;
 quantity: number;
 note?: string;
 projectId?: string;
 projectName?: string;
 projectIds?: string[];
 projectNames?: string[];
}

/** Thời gian hiển thị trong bảng lịch sử biến động (Timestamp / Date / ISO / number). */
function thoiGianKho(v: any): string {
 const d = v && typeof v.toDate === 'function' ? v.toDate() : (v ? new Date(v) : null);
 if (!d || isNaN(d.getTime())) return '—';
 return `${d.toLocaleDateString('vi-VN')} ${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
}

// Component phân trang dùng chung (giống bản cũ: Trước / số trang / Sau)
function PaginationBar({ pageCount, current, onPageChange, label }: {
 pageCount: number;
 current: number;
 onPageChange: (p: number) => void;
 label: string;
}) {
 if (pageCount <= 1) return null;
 return (
  <div className="flex items-center justify-between gap-3 px-1 py-1.5">
   <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
    Trang {current} / {pageCount} — {label}
   </span>
   <div className="flex items-center gap-1.5">
    <button
     type="button"
     disabled={current <= 1}
     onClick={() => onPageChange(Math.max(1, current - 1))}
     className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
    >
     Trước
    </button>
    {getPageNumbers(pageCount, current).map((p, idx) =>
     p === '...' ? (
      <span key={`e-${idx}`} className="px-1 text-[10px] font-black text-slate-400">…</span>
     ) : (
      <button
       key={p}
       type="button"
       onClick={() => onPageChange(p)}
       className={`w-8 h-8 rounded-lg text-[10px] font-black transition-colors ${
        p === current
         ? 'bg-indigo-600 text-white shadow'
         : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
       }`}
      >
       {p}
      </button>
     )
    )}
    <button
     type="button"
     disabled={current >= pageCount}
     onClick={() => onPageChange(Math.min(pageCount, current + 1))}
     className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
    >
     Sau
    </button>
   </div>
  </div>
 );
}

// Ô lọc dự án có tìm kiếm không dấu + dropdown portal (bản cũ) — dùng ở tab Sổ cái
function ProjectSearchInput({ value, onChange, options, placeholder = 'Gõ mã dự án...', className = '' }: {
 value: string;
 onChange: (val: string) => void;
 options: { code: string; name: string; isCompleted?: boolean }[];
 placeholder?: string;
 className?: string;
}) {
 const [search, setSearch] = React.useState(value);
 const [focused, setFocused] = React.useState(false);
 const [selected, setSelected] = React.useState(!!value);
 const [dropdownPos, setDropdownPos] = React.useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 0 });
 const ref = React.useRef<HTMLDivElement>(null);

 React.useEffect(() => { setSearch(value); }, [value]);
 React.useEffect(() => {
  const handleClickOutside = (e: MouseEvent) => {
   if (ref.current && !ref.current.contains(e.target as Node)) setFocused(false);
  };
  document.addEventListener('mousedown', handleClickOutside);
  return () => document.removeEventListener('mousedown', handleClickOutside);
 }, []);

 const updatePosition = React.useCallback(() => {
  if (ref.current) {
   const rect = ref.current.getBoundingClientRect();
   setDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
  }
 }, []);

 // Ưu tiên khớp ĐÚNG KEY (giữ dấu) trước, rồi mới fallback không dấu
 const results = search.trim()
  ? rankSearchMatches(options, search, po => [po.code, po.name]).slice(0, 10)
  : options.slice(0, 20);

 return (
  <div ref={ref} className={`relative ${className}`}>
   <input
    type="text"
    value={search}
    onChange={e => { setSearch(e.target.value); setSelected(false); onChange(e.target.value); }}
    onFocus={() => { setFocused(true); updatePosition(); if (selected) { setSelected(false); setSearch(''); } }}
    onBlur={() => setTimeout(() => setFocused(false), 150)}
    placeholder={placeholder}
    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 placeholder:text-slate-400"
   />
   {focused && !selected && results.length > 0 && createPortal(
    <div style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, width: Math.max(dropdownPos.width, 320), zIndex: 99999 }}
     className="bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
     {results.map(po => (
      <button key={po.code} type="button" onMouseDown={e => { e.preventDefault(); setSearch(po.code); setSelected(true); onChange(po.code); setFocused(false); }}
       className="w-full text-left px-3 py-2 text-sm font-bold text-slate-700 hover:bg-indigo-100 transition-colors flex items-center justify-between gap-2 border-b border-slate-100 last:border-0">
       <span className="truncate">{po.code}</span>
       <span className="text-xs text-slate-400 truncate flex items-center gap-1">
        {po.name}
        {po.isCompleted && <span className="px-1 py-0.5 rounded-lg bg-emerald-100 text-emerald-600 text-[10px] font-black">HT</span>}
       </span>
      </button>
     ))}
    </div>,
    document.body
   )}
  </div>
);
 }

// --- Component lọc dự án có autocomplete cho tab Lịch sử ---

function ProjectFilterSelect({ value, onChange, options, placeholder = 'Gõ mã/tên dự án...' }: {
  value: string;
  onChange: (val: string) => void;
  options: { code: string; name: string }[];
  placeholder?: string;
}) {
  const [search, setSearch] = React.useState(value === 'all' ? '' : value);
  const [focused, setFocused] = React.useState(false);
  const [dropdownPos, setDropdownPos] = React.useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 0 });
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (value !== 'all' && value !== search) setSearch(value);
  }, [value]);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setFocused(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const updatePosition = React.useCallback(() => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setDropdownPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    }
  }, []);

  // Ưu tiên khớp ĐÚNG KEY (giữ dấu) trước, rồi mới fallback không dấu
  const results = search.trim()
    ? rankSearchMatches(options, search, po => [po.code, po.name]).slice(0, 15)
    : options.slice(0, 15);

  const handleSelect = (code: string) => {
    setSearch(code);
    setFocused(false);
    onChange(code);
  };

  const handleClear = () => {
    setSearch('');
    setFocused(false);
    onChange('all');
  };

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Building size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={e => { setSearch(e.target.value); setFocused(true); }}
          onFocus={() => { setFocused(true); updatePosition(); }}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder={placeholder}
          className="w-full bg-white border border-slate-200 rounded-lg pl-9 pr-10 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500 placeholder:text-slate-300"
        />
        {value !== 'all' && (
          <button type="button" onClick={handleClear} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-500 transition-colors">
            <X size={14} />
          </button>
        )}
      </div>
      {focused && results.length > 0 && createPortal(
        <div style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, width: Math.max(dropdownPos.width, 300), zIndex: 99999 }}
          className="bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          <button
            type="button"
            // onMouseDown + preventDefault: chặn blur của input trước khi click kịp chạy
            // (onClick sẽ bị dropdown unmount do onBlur → bộ lọc không bao giờ được áp dụng)
            onMouseDown={e => { e.preventDefault(); handleClear(); }}
            className={`w-full text-left px-3 py-2 text-sm font-bold border-b border-slate-100 transition-colors ${value === 'all' ? 'bg-indigo-100 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            <span className="flex items-center gap-2">
              <span className={`w-4 h-4 rounded-lg border flex items-center justify-center ${value === 'all' ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
                {value === 'all' && <CheckSquare size={11} />}
              </span>
              <span>Tất cả dự án</span>
            </span>
          </button>
          {results.map(po => (
            <button
              key={po.code}
              type="button"
              onMouseDown={e => { e.preventDefault(); handleSelect(po.code); }}
              className={`w-full text-left px-3 py-2 text-sm font-bold border-b border-slate-100 last:border-0 transition-colors ${value === po.code ? 'bg-indigo-100 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              <span className="flex items-center gap-2">
                <span className={`w-4 h-4 rounded-lg border flex items-center justify-center ${value === po.code ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300 bg-white'}`}>
                  {value === po.code && <CheckSquare size={11} />}
                </span>
                <MaVatTuCopy ma={maVatTuHienThi(po.code)} className="font-mono font-black text-indigo-700 shrink-0" iconSize={11} />
                <span className="flex-1 text-slate-800 truncate normal-case">{po.name}</span>
              </span>
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}

const DRACO_ORANGE = '#F26522';

// Form phiếu nhập/xuất chuẩn — mẫu DRACO DESIGN & BUILD (lấy từ app easycabinet):
// tiêu đề + số phiếu/ngày lập, metadata 3 cột, bảng hàng header đen, TỔNG, GHI CHÚ + THỦ KHO.
function PhieuXuatNhapCard({ group, thuKhoName, materials = [], tenDuAn }: { group: ReceiptGroup; thuKhoName?: string; materials?: any[]; tenDuAn?: (pc: string) => string }) {
 // Mã / Tên thương hiệu của từng dòng: ghi trên giao dịch, phiếu cũ thì lấy theo vật tư trong danh mục
 const thCua = (tx: any) => {
  const m = materials.find(x => x.id === tx.materialId) || materials.find(x => String(x.code || '').toUpperCase() === String(tx.materialCode || '').toUpperCase());
  return haiCotThuongHieu({ maThuongHieu: tx.maThuongHieu || m?.maThuongHieu, brand: tx.brand || m?.brand });
 };
 const isImport = group.type === 'IMPORT';
 const items = [...group.items].sort((a, b) => mocThoiGian(a.createdAt) - mocThoiGian(b.createdAt));
 const totalQty = round1(items.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0));
 const dateObj = items[0]?.createdAt ? new Date(mocThoiGian(items[0].createdAt)) : new Date();
 const projectId = items.find(t => t.projectId)?.projectId || '';
 const createdBy = items[0]?.createdBy || '';
 const ticketNote = items[0]?.ticketNote || '';
 const issuedToName = items[0]?.issuedToName || items[0]?.createdBy || '';
 const nhaCungCap = String((items[0] as any)?.nhaCungCap || '').trim();
 const theoDon = (items[0] as any)?.refType === 'purchaseRequest' ? String((items[0] as any)?.refCode || '') : '';
 // Dự án gắn với phiếu (nhập: có thể nhiều dự án; xuất: 1 dự án)
 const groupProjectNames = Array.from(new Set(items.flatMap(t =>
  t.projectNames && t.projectNames.length ? t.projectNames : (t.projectName ? [t.projectName] : [])
 )));
 const dd = dateObj.getDate();
 const mm = dateObj.getMonth() + 1;
 const yyyy = dateObj.getFullYear();

 return (
  <div className="bg-white border border-slate-300 overflow-hidden shadow-sm">
   {/* ─── Tiêu đề + Số phiếu / Ngày lập ─── */}
   <div className="px-6 pt-6 pb-5 flex flex-wrap items-end justify-between gap-3">
    <div>
     <h4 className="text-3xl font-black uppercase tracking-tight text-slate-900">
      {isImport ? 'PHIẾU NHẬP KHO' : 'PHIẾU XUẤT KHO'}
     </h4>
     <div className="h-1 w-16 mt-1.5" style={{ backgroundColor: DRACO_ORANGE }} />
    </div>
    <div className="flex">
     <div className="border border-slate-300 px-4 py-2 min-w-[190px]">
      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Số Phiếu</p>
      <p className="text-base font-black" style={{ color: DRACO_ORANGE }}>{group.ticketCode}</p>
     </div>
     <div className="border border-slate-300 border-l-0 px-4 py-2 min-w-[140px]">
      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Ngày Lập</p>
      <p className="text-base font-black text-slate-800">{dd < 10 ? '0' + dd : dd}/{mm < 10 ? '0' + mm : mm}/{yyyy}</p>
     </div>
    </div>
   </div>

   {/* ─── Metadata 3 cột ─── */}
   <div className="mx-6 mb-5 border border-slate-300 grid grid-cols-3 divide-x divide-slate-300">
    <div className="px-4 py-2.5">
     <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">{isImport ? 'Nhà Cung Cấp' : 'Xuất Cho Dự Án'}</p>
     {isImport ? (
      nhaCungCap ? (
       <>
        <p className="text-sm font-bold text-slate-800">{nhaCungCap}</p>
        {theoDon && <p className="text-[10px] font-mono text-slate-500 mt-0.5">Theo đơn {theoDon}</p>}
       </>
      ) : (
       <p className="text-sm text-slate-500 tracking-tighter select-none">..................................................</p>
      )
     ) : (
      <>
       <p className="text-sm font-bold text-slate-800">{projectId || '—'}</p>
       {projectId && tenDuAn?.(projectId) && <p className="text-[11px] text-slate-500 mt-0.5">{tenDuAn(projectId)}</p>}
      </>
     )}
    </div>
    <div className="px-4 py-2.5">
     <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">{isImport ? 'Nhập Tại Kho' : 'Xuất Tại Kho'}</p>
     <p className="text-sm font-bold text-slate-800">Kho trung tâm</p>
    </div>
    <div className="px-4 py-2.5">
     <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">{isImport ? 'Người Nhận' : 'Người Duyệt'}</p>
     <p className="text-sm font-bold text-slate-800">{createdBy}</p>
    </div>
   </div>

   {/* ─── Bảng hàng ─── */}
   <div className="mx-6 mb-5 border border-slate-300 overflow-hidden">
    <table className="w-full text-left border-collapse">
     <thead>
      <tr className="bg-black text-white text-xs font-black uppercase tracking-widest">
       <th className="px-4 py-2.5 w-12 text-center">STT</th>
       <th className="px-4 py-2.5">Tên Hàng</th>
       <th className="px-4 py-2.5 w-28">Mã TH</th>
       <th className="px-4 py-2.5 w-36">Thương hiệu</th>
       <th className="px-4 py-2.5 w-20 text-center">Đvt</th>
       <th className="px-4 py-2.5 w-16 text-center">SL</th>
       <th className="px-4 py-2.5">Ghi Chú Vật Tư</th>
      </tr>
     </thead>
     <tbody className="text-sm">
      {items.map((tx, i) => (
       <tr key={tx.id || i} className={i % 2 === 1 ? 'bg-slate-100/70' : 'bg-white'}>
        <td className="px-4 py-3 text-center border-r border-slate-200">{i + 1}</td>
        <td className="px-4 py-3 border-r border-slate-200 font-bold text-slate-800">
         {tenDongSoKho(tx)}
         <span className="text-xs font-mono font-bold" style={{ color: DRACO_ORANGE }}> (<MaVatTuCopy ma={maVatTuHienThi(tx.materialCode)} iconSize={10} />)</span>
        </td>
        <td className="px-4 py-3 border-r border-slate-200 text-xs font-mono font-bold text-slate-700" data-ma-th-phieu>{thCua(tx).ma || '—'}</td>
        <td className="px-4 py-3 border-r border-slate-200 text-xs font-bold text-slate-700" data-ten-th-phieu>{thCua(tx).ten || '—'}</td>
        <td className="px-4 py-3 text-center border-r border-slate-200">{tx.unit}</td>
        <td className="px-4 py-3 text-center border-r border-slate-200 font-black text-slate-900">{fmt1(tx.quantity)}</td>
        <td className="px-4 py-3 text-xs text-slate-500 normal-case leading-tight">{extractItemNote(tx.note)}</td>
       </tr>
      ))}
     </tbody>
    </table>
   </div>

   {/* ─── Tổng ─── */}
   <div className="mx-6 mb-5 flex flex-wrap items-center justify-between gap-2 text-sm">
    <p className="font-black uppercase tracking-widest text-slate-800">
     Tổng: <span style={{ color: DRACO_ORANGE }}>{items.length}</span> loại / <span style={{ color: DRACO_ORANGE }}>{fmt1(totalQty)}</span> sản phẩm
    </p>
   </div>

   {/* ─── Footer: Ghi chú + Thủ kho ─── */}
   <div className="mx-6 mb-6 border border-slate-300 bg-slate-100 flex">
    <div className="flex-1 px-5 py-4 border-r border-slate-300">
     <p className="text-xs font-black uppercase tracking-widest flex items-center gap-2 mb-3" style={{ color: DRACO_ORANGE }}>
      <MessageSquare size={14} /> Ghi Chú Phiếu
     </p>
     {groupProjectNames.length > 0 && (
      <p className="text-sm font-black text-slate-800 normal-case mb-3">
       Dự án: {groupProjectNames.join(', ')}
      </p>
     )}
     {!isImport && issuedToName && (
      <p className="text-sm font-black text-slate-800 normal-case mb-3">
       Người nhận: {issuedToName}
      </p>
     )}
     {ticketNote ? (
      <p className="text-sm font-semibold text-slate-700 normal-case leading-relaxed">{ticketNote}</p>
     ) : (
      <div className="space-y-2.5">
       <div className="border-b border-dotted border-slate-400 h-4" />
       <div className="border-b border-dotted border-slate-400 h-4" />
       <div className="border-b border-dotted border-slate-400 h-4" />
      </div>
     )}
    </div>
    <div className="w-52 px-5 py-4 text-center shrink-0 border-r border-slate-300">
     <p className="text-sm font-black uppercase tracking-widest text-slate-800">Người nhận</p>
     <div className="h-1 w-12 mx-auto mt-1" style={{ backgroundColor: DRACO_ORANGE }} />
     <div className="mt-10 flex flex-col items-center">
      <span className="text-sm font-black text-slate-800 normal-case">{!isImport ? issuedToName : ''}</span>
      <div className="border-b border-slate-400 w-full mt-1.5" />
     </div>
     <p className="text-[11px] text-slate-400 mt-1.5">(Ký, họ tên)</p>
    </div>
    <div className="w-52 px-5 py-4 text-center shrink-0">
     <p className="text-sm font-black uppercase tracking-widest text-slate-800">Thủ kho</p>
     <div className="h-1 w-12 mx-auto mt-1" style={{ backgroundColor: DRACO_ORANGE }} />
     <div className="mt-10 flex flex-col items-center">
      <span className="text-sm font-black text-slate-800 normal-case">{thuKhoName || createdBy || ''}</span>
      <div className="border-b border-slate-400 w-full mt-1.5" />
     </div>
     <p className="text-[11px] text-slate-400 mt-1.5">(Ký, họ tên)</p>
    </div>
   </div>
  </div>
 );
}

/**
 * In phiếu nhập/xuất kho khổ A4 dọc (Portrait).
 * Nội dung giống thẻ phiếu trên màn hình: tiêu đề, số phiếu, metadata 3 cột,
 * bảng hàng, tổng, ghi chú và ô ký thủ kho.
 */
function phieuXuatNhapHTML({ group, thuKhoName, materials = [], tenDuAn }: { group: ReceiptGroup; thuKhoName?: string; materials?: any[]; tenDuAn?: (pc: string) => string }) {
 const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
 const thCua = (tx: any) => {
  const m = materials.find(x => x.id === tx.materialId) || materials.find(x => String(x.code || '').toUpperCase() === String(tx.materialCode || '').toUpperCase());
  return haiCotThuongHieu({ maThuongHieu: tx.maThuongHieu || m?.maThuongHieu, brand: tx.brand || m?.brand });
 };
 const isImport = group.type === 'IMPORT';
 const items = [...group.items].sort((a, b) => mocThoiGian(a.createdAt) - mocThoiGian(b.createdAt));
 const totalQty = round1(items.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0));
 const dateObj = items[0]?.createdAt ? new Date(mocThoiGian(items[0].createdAt)) : new Date();
 const projectId = items.find(t => t.projectId)?.projectId || '';
 const createdBy = items[0]?.createdBy || '';
 const ticketNote = items[0]?.ticketNote || '';
 const issuedToName = items[0]?.issuedToName || items[0]?.createdBy || '';
 const nhaCungCap = String((items[0] as any)?.nhaCungCap || '').trim();
 const theoDon = (items[0] as any)?.refType === 'purchaseRequest' ? String((items[0] as any)?.refCode || '') : '';
 const groupProjectNames = Array.from(new Set(items.flatMap(t =>
  t.projectNames && t.projectNames.length ? t.projectNames : (t.projectName ? [t.projectName] : [])
 )));
 const dd = String(dateObj.getDate()).padStart(2, '0');
 const mm = String(dateObj.getMonth() + 1).padStart(2, '0');

 const rows = items.map((tx, i) => `
  <tr>
   <td class="c">${i + 1}</td>
   <td><b>${esc(tenDongSoKho(tx))}</b><div class="ma">${esc(maVatTuHienThi(tx.materialCode))}</div></td>
   <td class="c">${esc(thCua(tx).ma || '—')}</td>
   <td>${esc(thCua(tx).ten || '—')}</td>
   <td class="c">${esc(tx.unit)}</td>
   <td class="c sl">${fmt1(tx.quantity)}</td>
   <td class="gc">${esc(extractItemNote(tx.note))}</td>
  </tr>`).join('');

 const ghiChu = [
  groupProjectNames.length ? `<p class="dam">Dự án: ${esc(groupProjectNames.join(', '))}</p>` : '',
  !isImport && issuedToName ? `<p class="dam">Người nhận: ${esc(issuedToName)}</p>` : '',
  ticketNote ? `<p class="ghi">${esc(ticketNote)}</p>` : '<div class="cham"></div><div class="cham"></div><div class="cham"></div>',
 ].join('');

 return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title></title><style>
  /* Lề 0 để Chrome bỏ dòng ngày giờ / số phiếu ở đầu trang in */
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 13mm 12mm; font-family: 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 11px; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  h1 { margin: 0; font-size: 24px; font-weight: 900; letter-spacing: -0.5px; text-transform: uppercase; }
  .gach { width: 56px; height: 4px; background: ${DRACO_ORANGE}; margin-top: 5px; }
  .hop { display: flex; }
  .hop > div { border: 1px solid #94a3b8; padding: 6px 12px; min-width: 130px; }
  .hop > div + div { border-left: 0; }
  .hop .lb { margin: 0; font-size: 8px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #94a3b8; }
  .hop b { display: block; margin-top: 2px; font-size: 13px; }
  .or { color: ${DRACO_ORANGE}; }
  .meta { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #94a3b8; margin-top: 14px; }
  .meta > div { padding: 8px 12px; border-right: 1px solid #94a3b8; }
  .meta > div:last-child { border-right: 0; }
  .meta .lb { font-size: 8px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #94a3b8; }
  .meta b { display: block; margin-top: 2px; font-size: 12px; }
  .meta .phu { font-size: 10px; color: #64748b; margin-top: 1px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { background: #000; color: #fff; border: 1px solid #000; padding: 7px 8px; font-size: 9px; font-weight: 900; letter-spacing: 0.6px; text-transform: uppercase; text-align: left; }
  td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f2f4f7; }
  .c { text-align: center; }
  .sl { font-weight: 900; }
  .gc { font-size: 10px; color: #64748b; }
  .ma { margin-top: 2px; color: ${DRACO_ORANGE}; font-family: 'Courier New', monospace; font-size: 10px; font-weight: 700; }
  .tong { margin-top: 12px; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.6px; }
  .foot { display: flex; border: 1px solid #94a3b8; background: #f1f5f9; margin-top: 14px; page-break-inside: avoid; }
  .foot .note { flex: 1; padding: 10px 14px; border-right: 1px solid #94a3b8; }
  .foot .ky { width: 165px; padding: 10px 14px; text-align: center; }
  .foot .ky + .ky { border-left: 1px solid #94a3b8; }
  .chu { margin: 0 0 8px; color: ${DRACO_ORANGE}; font-size: 10px; font-weight: 900; letter-spacing: 0.8px; text-transform: uppercase; }
  .dam { margin: 0 0 8px; font-weight: 900; font-size: 11px; }
  .ghi { margin: 0; font-weight: 600; font-size: 11px; line-height: 1.5; }
  .cham { height: 16px; border-bottom: 1px dotted #94a3b8; }
  .ky .ten { margin-top: 34px; padding-bottom: 2px; border-bottom: 1px solid #64748b; font-weight: 900; font-size: 12px; }
  .ky .phu { margin: 3px 0 0; font-size: 9px; color: #94a3b8; }
 </style></head><body>
  <div class="head">
   <div>
    <h1>${isImport ? 'PHIẾU NHẬP KHO' : 'PHIẾU XUẤT KHO'}</h1>
    <div class="gach"></div>
   </div>
   <div class="hop">
    <div><p class="lb">Số phiếu</p><b class="or">${esc(group.ticketCode)}</b></div>
    <div><p class="lb">Ngày lập</p><b>${dd}/${mm}/${dateObj.getFullYear()}</b></div>
   </div>
  </div>
  <div class="meta">
   <div>
    <span class="lb">${isImport ? 'Nhà cung cấp' : 'Xuất cho dự án'}</span>
    ${isImport
      ? (nhaCungCap ? `<b>${esc(nhaCungCap)}</b>${theoDon ? `<div class="phu">Theo đơn ${esc(theoDon)}</div>` : ''}` : '<b>—</b>')
      : `<b>${esc(projectId || '—')}</b>${projectId && tenDuAn?.(projectId) ? `<div class="phu">${esc(tenDuAn(projectId))}</div>` : ''}`}
   </div>
   <div><span class="lb">${isImport ? 'Nhập tại kho' : 'Xuất tại kho'}</span><b>Kho trung tâm</b></div>
   <div><span class="lb">${isImport ? 'Người nhận' : 'Người duyệt'}</span><b>${esc(createdBy)}</b></div>
  </div>
  <table>
   <thead><tr>
    <th style="width:34px" class="c">STT</th>
    <th>Tên hàng</th>
    <th style="width:78px">Mã TH</th>
    <th style="width:104px">Thương hiệu</th>
    <th style="width:52px" class="c">ĐVT</th>
    <th style="width:48px" class="c">SL</th>
    <th style="width:96px">Ghi chú vật tư</th>
   </tr></thead>
   <tbody>${rows}</tbody>
  </table>
  <p class="tong">Tổng: <span class="or">${items.length}</span> loại / <span class="or">${fmt1(totalQty)}</span> sản phẩm</p>
  <div class="foot">
   <div class="note"><p class="chu">Ghi chú phiếu</p>${ghiChu}</div>
   <div class="ky">
    <p class="chu">Người nhận</p>
    <div class="ten">${!isImport ? esc(issuedToName) : ''}</div>
    <p class="phu">(Ký, họ tên)</p>
   </div>
   <div class="ky">
    <p class="chu">Thủ kho</p>
    <div class="ten">${esc(thuKhoName || createdBy || '')}</div>
    <p class="phu">(Ký, họ tên)</p>
   </div>
  </div>
 </body></html>`;
}

export /** Các tab con của màn kho — dùng để chặn giá trị `?tab=` không hợp lệ */
const TAB_KHO = ['dashboard', 'materials', 'import', 'export', 'requests', 'stocktake', 'history', 'bom', 'ccdc'];

export function InventoryScreen({ projectEntries, projectPanelsByCode, loading: parentLoading, duAnHeThong = [] }: InventoryScreenProps) {
 /** Tên dự án theo mã — ưu tiên tên khai báo ở Quản lý dự án */
 const tenDuAnHeThong = React.useMemo(() => new Map(duAnHeThong.map(d => [d.code, d.name])), [duAnHeThong]);
 const { user, role, roles, userProfile, hasRole } = useAuth();
 const { showConfirm } = useAlert();
 // Từ chối đề nghị xuất kho: hộp nhập lý do trong trang (không dùng prompt của trình duyệt)
 const [tuChoiReq, setTuChoiReq] = useState<any | null>(null);
 const [reqTim, setReqTim] = useState('');
 const [lyDoTuChoiReq, setLyDoTuChoiReq] = useState('');
 
 // Kiểm tra quyền hạn — theo vai trò của Draco ERP (Nhân sự › Vai trò).
 // Người chưa gán vai trò mới vẫn dùng quy tắc cũ (vai trò cũ + chức danh).
 const chucDanh = String(userProfile?.chuc_danh || '').toLowerCase();
 const coVaiTroMoi = roles.some(r => !['admin', 'mod_x1', 'mod_x2', 'mod_qc', 'member', 'pending'].includes(r));

 const quyen = useQuyen();
 // Thủ kho: theo bước phê duyệt "kho_nhan_hang" trong ma trận (giống màn Giao Nhận Hàng Hoá).
 // Admin luôn có quyền; tài khoản chưa gán vị trí mới giữ quy tắc cũ theo chức danh.
 const isKeeper = hasRole('admin') || quyen.duocDuyet('kho_nhan_hang') ||
 (!coVaiTroMoi && chucDanh.includes('thủ kho'));
 // Giám đốc nhà máy duyệt phiếu yêu cầu xuất (bước "duyet_yeu_cau_xuat" trong ma trận phê duyệt); thủ kho lập phiếu xuất kho sau đó
 const duyetYCX = quyen.duocDuyet('duyet_yeu_cau_xuat');

 // Sản xuất: xem tồn, lập đề nghị xuất kho, xem nhu cầu BOM
 const isProduction = !isKeeper && (
 ['production_director', 'planning_manager', 'production_manager', 'production_staff', 'project_manager'].some(r => hasRole(r)) ||
 (!coVaiTroMoi && (hasRole('mod_x1') || chucDanh.includes('sản xuất'))));

 // Bộ phận lập đề nghị xuất kho: Tổ trưởng các tổ sản xuất hoặc Kế hoạch
 const boPhanLapDeNghi = boPhanLapTu(roles, String(userProfile?.chuc_danh || ''), isProduction);

 // Kế toán: xem tồn, giá trị và Sổ cái giao dịch
 const isAccountant = !isKeeper && !isProduction && (
 hasRole('accountant') || hasRole('accountant_staff') ||
 (!coVaiTroMoi && (hasRole('manager') || chucDanh.includes('kế toán'))));

 // Kế hoạch (trưởng phòng / nhân viên kế hoạch): được XEM lịch sử Nhập kho / Xuất kho /
 // Sổ cái giao dịch (không lập phiếu kho). Nhận cả vị trí tự tạo mã vt_*_ke_hoach và
 // chức danh có chữ "kế hoạch", không chỉ mã planning_manager gốc.
 const laKeHoach = roles.some(r => /ke_hoach|planning/.test(r)) || chucDanh.includes('kế hoạch');
 const xemLichSuKho = isKeeper || isAccountant || laKeHoach;

 // Quản lý tab
 const [activeTab, setActiveTab] = useState<'dashboard' | 'materials' | 'import' | 'export' | 'requests' | 'stocktake' | 'history' | 'bom' | 'ccdc'>('dashboard');
 // Đường dẫn cứng: /inventory?tab=history mở đúng tab con của màn kho
 useUrlState('tab', activeTab, next => setActiveTab((TAB_KHO.includes(next as any) ? next : 'dashboard') as typeof activeTab));

 // Thủ kho bấm thông báo "phiếu yêu cầu xuất đã duyệt" → mở thẳng tab Yêu cầu xuất
 // (khi màn Kho đang mở sẵn, URL không đổi nên phải nghe sự kiện).
 useEffect(() => {
  const moTab = (e: Event) => {
   const t = (e as CustomEvent<string>).detail;
   if (TAB_KHO.includes(t)) setActiveTab(t as typeof activeTab);
  };
  window.addEventListener('kho-mo-tab', moTab);
  return () => window.removeEventListener('kho-mo-tab', moTab);
 }, []);

 // States cho tab Vật tư BOM
 const [bomSearchTerm, setBomSearchTerm] = useState('');
 const [bomStatusFilter, setBomStatusFilter] = useState<'all' | 'insufficient' | 'sufficient'>('all');

 // BOM: lọc theo dự án + phân trang + xem phiếu xuất theo vật tư (bản cũ)
 const [bomProjectFilter, setBomProjectFilter] = useState('');
 const [bomPage, setBomPage] = useState(1);
 const [selectedBomMat, setSelectedBomMat] = useState<{ code: string; name: string; projectCode: string } | null>(null);
 // BOM dự án chung (kh_bomProjects) — bản cũ
 const [bomProjects, setBomProjects] = useState<any[]>([]);
 // Modal Thêm BOM Dự Án (bản cũ)
 const [showAddBomModal, setShowAddBomModal] = useState(false);
 const [addBomItems, setAddBomItems] = useState<{ materialId: string; quantity: number }[]>([]);
 const [addBomProject, setAddBomProject] = useState('');
 const [addBomSaving, setAddBomSaving] = useState(false);
 const [addBomProjectSearch, setAddBomProjectSearch] = useState('');
 const [addBomProjectSelected, setAddBomProjectSelected] = useState(false);
 const [addBomProjectFocused, setAddBomProjectFocused] = useState(false);
 const [addBomBackfill, setAddBomBackfill] = useState(false);

 const [showSyncBomModal, setShowSyncBomModal] = useState(false);

 // Real-time Collections States
 const [materials, setMaterials] = useState<Material[]>([]);
 // Nhóm vật tư lấy từ chính Danh Mục Vật Tư (Ván công nghiệp, Phụ kiện, Vật tư phụ…),
 // bộ nhóm cố định của gói gốc chỉ dùng khi danh mục còn trống.
 const nhomVatTu = React.useMemo(() => {
 const dem = new Map<string, number>();
 materials.forEach(m => { const c = String(m.category || '').trim(); if (c) dem.set(c, (dem.get(c) || 0) + 1); });
 if (dem.size === 0) return MATERIAL_CATEGORIES;
 const ds = Array.from(dem.entries()).sort((x, y) => y[1] - x[1]).map(([c]) => c);
 return ds.includes('Khác') ? ds : [...ds, 'Khác'];
 }, [materials]);
 const [loadingMaterials, setLoadingMaterials] = useState(true);
 // Nhóm bản ghi vật tư khác nhau nhưng cùng mã hiển thị sau quy đổi — cảnh báo thủ kho
 
 const [transactions, setTransactions] = useState<StockTransaction[]>([]);
 const [loadingTransactions, setLoadingTransactions] = useState(true);
 const [stockRequests, setStockRequests] = useState<any[]>([]);
 const [loadingRequests, setLoadingRequests] = useState(true);
 // Tab Xuất kho: đề nghị xuất kho của tổ trưởng — đang mở chi tiết / đang xem nhóm nào
 const [dnxMo, setDnxMo] = useState<string | null>(null);
 const [dnxXem, setDnxXem] = useState<'cho' | 'da_xu_ly'>('cho');
 const [dnxBoPhan, setDnxBoPhan] = useState<'' | 'to_truong' | 'ke_hoach'>('');

 // States tìm kiếm/lọc
 const [searchTerm, setSearchTerm] = useState('');
 const [categoryFilter, setCategoryFilter] = useState<string>('all');
 const [historySearch, setHistorySearch] = useState('');
 const [historyTypeFilter, setHistoryTypeFilter] = useState<string>('all');
 // Bộ lọc lịch sử nâng cao (bản cũ): khoảng thời gian, người nhận, dự án
 const [reqTimeFrom, setReqTimeFrom] = useState('');
 const [reqTimeTo, setReqTimeTo] = useState('');
 const [issuedToFilter, setIssuedToFilter] = useState('');
 const [historyProjectFilter, setHistoryProjectFilter] = useState<string>('all');

 // Phân trang SERVER-SIDE cho tab "Lịch sử biến động vật tư" (bản cũ):
 // load từng trang từ Firestore bằng cursor startAfter, không tải toàn bộ collection.
 const TX_PAGE_SIZE = 50;
 const [otherPage, setOtherPage] = useState(1);
 const [txPageRows, setTxPageRows] = useState<StockTransaction[]>([]);
 const [allTxRows, setAllTxRows] = useState<StockTransaction[]>([]);
 const [allTxLoaded, setAllTxLoaded] = useState(false);
 const [loadingLedger, setLoadingLedger] = useState(false);
 const [txTotal, setTxTotal] = useState(0);
 // Khoá cache: `${collection}#${số trang}` — sổ kho đọc gộp 2 collection nên cursor phải theo từng collection.
 const txPageCursors = useRef<Map<string, QueryDocumentSnapshot>>(new Map());

 // Phân trang bảng vật tư (20 dòng/trang) — như bản cũ
 const [materialPage, setMaterialPage] = useState(1);

 // --- Nhóm phiếu xuất nhập (bản cũ): sub-tab Lịch sử, xem/sửa/hoàn tác phiếu ---
 const [historySubTab, setHistorySubTab] = useState<'tickets' | 'details'>('tickets');
 const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
 // Đường dẫn cứng: /inventory?tab=history&ticket=<mã phiếu> mở đúng chi tiết phiếu kho
 useUrlState('ticket', expandedTicket, setExpandedTicket);
 const [editingTicket, setEditingTicket] = useState<ReceiptGroup | null>(null);
 const [editTicketItems, setEditTicketItems] = useState<EditTicketItem[]>([]);
 const [editTicketNote, setEditTicketNote] = useState('');
 const [editIssuedUserId, setEditIssuedUserId] = useState('');
 const [editIssuedUserName, setEditIssuedUserName] = useState('');
 const [editIssuedUserSearch, setEditIssuedUserSearch] = useState('');
 const [isSavingTicket, setIsSavingTicket] = useState(false);
 const [undoTicket, setUndoTicket] = useState<ReceiptGroup | null>(null);
 const [undoLoading, setUndoLoading] = useState(false);
 const [ticketPage, setTicketPage] = useState(1);

 // --- Phiếu YÊU CẦU xuất (chờ Thủ kho duyệt) — bản cũ ---
 const [showExportRequestModal, setShowExportRequestModal] = useState(false);
 const [reqItems, setReqItems] = useState<{ materialId: string; quantity: number; note?: string; projectCode?: string }[]>([]);
 const [reqNote, setReqNote] = useState('');
 const [isSubmittingReq, setIsSubmittingReq] = useState(false);
 const [reqQuickProject, setReqQuickProject] = useState('');
 // Trang danh sách yêu cầu xuất
 const [reqPersonFilter, setReqPersonFilter] = useState('');
 // Lọc phiếu vượt BOM (sau khi duyệt vượt SL BOM của dự án)
 const [reqBomFilter, setReqBomFilter] = useState<'all' | 'over'>('all');
 // Bảng thông báo vượt BOM trước khi xác nhận duyệt
 const [overBomConfirm, setOverBomConfirm] = useState<{ req: any; rows: OverBomRow[] } | null>(null);
 const [overBomLoading, setOverBomLoading] = useState(false);
 // Trang phân nhóm danh sách yêu cầu xuất (Chờ duyệt / Đã xử lý / Từ chối)
 const [reqPendingPage, setReqPendingPage] = useState(1);
 const [reqDonePage, setReqDonePage] = useState(1);
 const [reqRejectedPage, setReqRejectedPage] = useState(1);
 // Danh sách yêu cầu xuất bị từ chối mặc định ẩn, bấm "Hiện" để xem
 const [hienTuChoi, setHienTuChoi] = useState(false);
 // Trang của "Lịch sử Nhập kho" / "Lịch sử Xuất kho" — 20 phiếu/trang, chỉ vẽ trang đang mở
 const [trangLichSuNhap, setTrangLichSuNhap] = useState(1);
 const [trangLichSuXuat, setTrangLichSuXuat] = useState(1);
 const [savingEditReq, setSavingEditReq] = useState(false);
 // Mở đúng phiếu yêu cầu xuất khi bấm dòng thông báo / "Công việc của tôi"
 const [choMoYCX, setChoMoYCX] = useState('');
 const [choTbYCX, setChoTbYCX] = useState<{ t?: string; c?: string; luc?: number } | null>(null);
 const [diemNhanYCX, setDiemNhanYCX] = useState('');
 const [moYcxExport, xongYcxExport] = useMoPhieu('export_proposals');
 const [moYcxKh, xongYcxKh] = useMoPhieu('kh_exportproposals');
 const [moYcxReq, xongYcxReq] = useMoPhieu('exportRequests');
 useEffect(() => { if (moYcxExport) { setChoMoYCX(moYcxExport); xongYcxExport(); } }, [moYcxExport, xongYcxExport]);
 useEffect(() => { if (moYcxKh) { setChoMoYCX(moYcxKh); xongYcxKh(); } }, [moYcxKh, xongYcxKh]);
 useEffect(() => { if (moYcxReq) { setChoMoYCX(moYcxReq); xongYcxReq(); } }, [moYcxReq, xongYcxReq]);
 useLienKet('inventory', ts => {
  if (ts.tab && TAB_KHO.includes(ts.tab)) setActiveTab(ts.tab as typeof activeTab);
  if (ts.id) { setChoMoYCX(ts.id); return; }
  if (ts._tbTitle || ts._tbContent) {
   setChoTbYCX({ t: ts._tbTitle, c: ts._tbContent, luc: Number(ts._tbLuc || 0) || 0 });
  }
 });
 // Chỉnh sửa phiếu yêu cầu (chỉ người tạo)
 const [editingReq, setEditingReq] = useState<any>(null);
 const [editReqItems, setEditReqItems] = useState<{ materialId: string; materialName?: string; materialCode?: string; unit?: string; quantity: number; note?: string; projectCode?: string }[]>([]);
 const [editReqNote, setEditReqNote] = useState('');

 // States Form Thêm/Sửa vật tư
 const [showMaterialModal, setShowMaterialModal] = useState(false);
 // Khai báo mã vật tư thủ công — mã tự sinh theo form mã vật tư mới (mã nhóm + tên / quy cách)
 const [showKhaiBaoMa, setShowKhaiBaoMa] = useState(false);
 const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
 const [matName, setMatName] = useState('');
 /** Mã thương hiệu (mã màu / mã hàng của hãng) và Tên thương hiệu — phân biệt tồn kho từng hãng */
 const [matMaThuongHieu, setMatMaThuongHieu] = useState('');
 const [matBrand, setMatBrand] = useState('');
 const [matUnit, setMatUnit] = useState('Khung');
 const [matCategory, setMatCategory] = useState('Ván');
 const [matLoaiKho, setMatLoaiKho] = useState<LoaiKho>('bom');
 // Bộ lọc loại kho ở tab Vật tư: 'all' | loại | 'chua' (chưa phân loại)
 const [loaiKhoFilter, setLoaiKhoFilter] = useState<string>('all');
 // Bộ lọc Vật tư trung tâm: theo dự án (BOM / giao dịch của dự án) và theo tình trạng tồn kho
 const [duAnLoc, setDuAnLoc] = useState<string>('all');
 // Kho chỉ hiện vật tư CÒN TỒN (danh mục đầy đủ xem ở Danh mục vật tư); cảnh báo: dưới ngưỡng tối thiểu
 const [tonLoc, setTonLoc] = useState<'con_ton' | 'duoi_nguong'>('con_ton');
 /** Tồn đang giữ cho BOM từng dự án (BOM đã phát hành − đã xuất cho dự án) và phiếu xin xưởng cấp chờ duyệt */
 const daTaiPhanBo = useTonPhanBo();
 /** Tên dự án theo mã (hệ thống / sản xuất) — hiển thị cạnh mã dự án */
 const tenDuAnCua = (pc: string) => tenDuAnHeThong.get(pc) || projectEntries.find(p => p.projectCode === pc)?.projectName || '';

 // Nạp danh mục tên vật tư (tên chuẩn có "|") để sổ kho / phiếu in hiện tên mới
 // thay vì tên cũ chép trên chứng từ.
 useEffect(() => {
  datDanhMucTenVatTu(materials.map(v => ({
   code: v.code,
   name: tenVatTuCoPipe(v),
   maMoi: (v as any).maMoi,
   maCu: (v as any).maCu,
  })));
 }, [materials]);
 // Thu hồi CCDC: dòng đang mở hộp thu hồi
 const [thuHoi, setThuHoi] = useState<{ matId: string; khoa: string; soLuong: number; ghiChu: string } | null>(null);
 const [matMinStock, setMatMinStock] = useState<number>(5);
 const [matNote, setMatNote] = useState('');
 // Ảnh vật tư: tải lên Cloudinary (Home/Kho), tên ảnh = mã vật tư
 const [matImageUrl, setMatImageUrl] = useState('');
 const [dangTaiAnhVatTu, setDangTaiAnhVatTu] = useState(false);
 const [matInitialStock, setMatInitialStock] = useState<number>(0);

 // Modal chi tiết vật tư: bấm vào 1 dòng vật tư trung tâm → xem toàn bộ biến động của vật tư đó (bản cũ)
 const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
 // Đường dẫn cứng: /inventory?material=<id> mở đúng lịch sử biến động của vật tư
 useUrlStateFor('material', selectedMaterial, m => m.id, setSelectedMaterial, materials);
 const [materialTxRows, setMaterialTxRows] = useState<StockTransaction[]>([]);
 const [loadingMaterialTx, setLoadingMaterialTx] = useState(false);
 const [materialTxPage, setMaterialTxPage] = useState(1);
 const MATERIAL_TX_PAGE_SIZE = 30;
 const [materialTxTypeFilter, setMaterialTxTypeFilter] = useState<string>('all');

 // States Lập phiếu Nhập kho (Multi-item) — port logic app cũ:
 // - Dòng vật tư có GHI CHÚ RIÊNG + dự án riêng (bỏ trống = nhập chung)
 // - Phiếu có ghi chú chung + ngày nhập
 const [receiptSupplier, setReceiptSupplier] = useState('');
 const [receiptItems, setReceiptItems] = useState<{ materialId: string; quantity: number; note?: string; projectId?: string; maThuongHieu?: string; brand?: string }[]>([]);
 const [receiptNote, setReceiptNote] = useState('');
 const [receiptDate, setReceiptDate] = useState(new Date().toISOString().slice(0, 10));
 // Nguồn phiếu nhập: theo đơn đặt hàng NCC (đồng bộ đơn, ĐNMH, phiếu giao nhận) hoặc nhập ngoài đơn
 const [nguonNhap, setNguonNhap] = useState<'po' | 'ngoai'>('po');
 const [poKho, setPoKho] = useState<any[]>([]);
 const [dnmhKho, setDnmhKho] = useState<any[]>([]);
 const [dnttKho, setDnttKho] = useState<any[]>([]);
 const [donNhan, setDonNhan] = useState<PhieuChoNhan | null>(null);
 const [dongDonNhan, setDongDonNhan] = useState<DongNhanHang[]>([]);
 const [timDonNhan, setTimDonNhan] = useState('');
 // Hình ảnh / chứng từ đính kèm phiếu nhập (chưa lưu)
 const [chungTuNhap, setChungTuNhap] = useState<TepChoLuu[]>([]);
 // Chứng từ đã đẩy lên kho chứng từ của bản nháp (gắn vào phiếu khi phát hành)
 const [chungTuNhapDaLuu, setChungTuNhapDaLuu] = useState<any[]>([]);

 // Phiếu nháp PN / PX: lưu trước, chỉ người tạo thấy, chưa cộng/trừ tồn kho
 const [nhapNhapId, setNhapNhapId] = useState<string | null>(null);
 const [maNhapNhap, setMaNhapNhap] = useState('');
 const [nhapXuatId, setNhapXuatId] = useState<string | null>(null);
 const [maNhapXuat, setMaNhapXuat] = useState('');
 const dsNhapNhap = usePhieuNhapCuaToi('stockReceipts', userProfile?.uid || user?.uid);
 const dsNhapXuat = usePhieuNhapCuaToi('stockIssues', userProfile?.uid || user?.uid);

 // States Lập phiếu Xuất kho (Multi-item) — port logic app cũ:
 // - Dự án chọn theo TỪNG DÒNG (1 phiếu xuất được nhiều dự án) + ghi chú riêng
 // - Chọn người nhận ("Xuất cho"), ghi chú phiếu + ngày xuất
 const [issueItems, setIssueItems] = useState<{ materialId: string; quantity: number; note?: string; projectCode?: string }[]>([]);
 const [issueNote, setIssueNote] = useState('');
 const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
 const [issueUserId, setIssueUserId] = useState('');
 const [issueUserName, setIssueUserName] = useState('');
 const [issueUserSearch, setIssueUserSearch] = useState('');

 // Danh sách user để chọn người nhận khi xuất kho (từ app cũ)
 const [allUsers, setAllUsers] = useState<{ id?: string; uid?: string; email?: string; ten_that?: string }[]>([]);
 useEffect(() => {
 let cancelled = false;
 getDocs(collection(db, 'users'))
 .then(snap => {
 if (cancelled) return;
 setAllUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
 })
 .catch(() => {});
 return () => { cancelled = true; };
 }, []);

 // Tên Thủ kho in ở ô ký tên trên phiếu xuất nhập (ưu tiên user đang đăng nhập nếu là thủ kho)
 const thuKhoName = React.useMemo(() => {
  const isTK = (c?: string) => {
   const s = (c || '').toLowerCase();
   return s.includes('thủ kho') || s.includes('thu kho');
  };
  if (isTK((userProfile as any)?.chuc_danh)) return userProfile?.ten_that || userProfile?.displayName || '';
  const tk = allUsers.find((u: any) => isTK(u.chuc_danh) && (u.ten_that || u.displayName)) as any;
  return tk?.ten_that || tk?.displayName || '';
 }, [allUsers, userProfile]);

 // Bộ lọc tên người (theo ten_that / email) — ưu tiên khớp ĐÚNG KEY (giữ dấu) trước
 const filteredUsers = React.useMemo(() => {
 if (!issueUserSearch.trim()) return [];
 const level = (u: any) =>
 matchSearchText(u.ten_that, issueUserSearch) === 'exact' ||
 matchSearchText(u.email, issueUserSearch) === 'exact' ? 0 : 1;
 return allUsers
 .filter(u => matchSearchText(u.ten_that, issueUserSearch) !== null || matchSearchText(u.email, issueUserSearch) !== null)
 .sort((a, b) => {
 const la = level(a), lb = level(b);
 if (la !== lb) return la - lb;
 return (a.ten_that || '').localeCompare(b.ten_that || '', 'vi');
 })
 .slice(0, 20);
 }, [allUsers, issueUserSearch]);

 // Chọn người nhận khi điều chỉnh phiếu xuất kho
 const editFilteredUsers = React.useMemo(() => {
  if (!editIssuedUserSearch.trim()) return [];
  const level = (u: any) =>
   matchSearchText(u.ten_that, editIssuedUserSearch) === 'exact' ||
   matchSearchText(u.email, editIssuedUserSearch) === 'exact' ? 0 : 1;
  return allUsers
   .filter(u => matchSearchText(u.ten_that, editIssuedUserSearch) !== null || matchSearchText(u.email, editIssuedUserSearch) !== null)
   .sort((a, b) => {
    const la = level(a), lb = level(b);
    if (la !== lb) return la - lb;
    return (a.ten_that || '').localeCompare(b.ten_that || '', 'vi');
   })
   .slice(0, 20);
 }, [allUsers, editIssuedUserSearch]);

 // States Kiểm Kê Kho (Stock-take)
 const [selectedStockTakeMatId, setSelectedStockTakeMatId] = useState('');
 const [actualStockInput, setActualStockInput] = useState<number>(0);
 const [stockTakeNote, setStockTakeNote] = useState('');
 // Tab Kiểm kê: các tab nhỏ (Kiểm kê cân đối / Đối chiếu / Xóa vật tư) — port từ app cũ
 const [stocktakeSubTab, setStocktakeSubTab] = useState<'stocktake' | 'reconcile' | 'delete'>('stocktake');
 const [stocktakeCategoryFilter, setStocktakeCategoryFilter] = useState('');
 const [deleteMatId, setDeleteMatId] = useState('');

 // Đối chiếu: bộ lọc danh sách vật tư + kết quả đọc từ file Excel đã chỉnh sửa
 const [reconcileCategoryFilter, setReconcileCategoryFilter] = useState('all');
 const [reconcileSearch, setReconcileSearch] = useState('');
 const [reconcilePage, setReconcilePage] = useState(1);
 const [reconcileFileName, setReconcileFileName] = useState('');
 const [ketQuaDoiChieu, setKetQuaDoiChieu] = useState<KetQuaDoiChieu | null>(null);
 const [doiChieuNote, setDoiChieuNote] = useState('');
 const [dangGhiDoiChieu, setDangGhiDoiChieu] = useState(false);
 const reconcileFileInputRef = useRef<HTMLInputElement>(null);

 // States Import Excel trực tiếp
 const [excelImportFile, setExcelImportFile] = useState<File | null>(null);
 const excelFileInputRef = useRef<HTMLInputElement>(null);
 const [excelImportResult, setExcelImportResult] = useState<{
 total: number;
 success: number;
 fail: number;
 errors: string[];
 } | null>(null);

 // Mã vật tư vừa sao chép — đổi biểu tượng thành dấu ✓ trong 1,5 giây
 const [maVuaChep, setMaVuaChep] = useState<string>('');
 const henXoaMaVuaChep = useRef<ReturnType<typeof setTimeout> | null>(null);
 // Cập nhật mã mới cho vật tư còn mã cũ MAT-xxxxx mà bảng quy đổi chưa có
 const [suaMa, setSuaMa] = useState<{ ma: string; moi: string } | null>(null);
 const [dangLuuMa, setDangLuuMa] = useState(false);
 /** Mã cũ mà chưa tra được mã mới */
 const canCapNhatMa = (code?: string) => laMaVatTuCu(code) && maVatTuHienThi(code) === String(code || '').trim().toUpperCase();

 const luuMaMoi = async () => {
 if (!suaMa) return;
 const ma = suaMa.ma;
 const moi = suaMa.moi.trim().toUpperCase();
 if (!moi) { triggerFeedback(false, 'Nhập mã mới trước khi lưu.'); return; }
 if (!/^[A-Z0-9_-]+$/.test(moi)) { triggerFeedback(false, 'Mã mới chỉ gồm chữ in hoa, số, gạch ngang và gạch dưới.'); return; }
 setDangLuuMa(true);
 try {
 // Bảng quy đổi dùng chung — App đang nghe sẵn nên mọi màn đổi mã ngay
 await setDoc(doc(db, 'kh_meta', 'maVatTu'), { map: { [ma]: moi } }, { merge: true });
 const vatTu = materials.find(m => String(m.code || '').toUpperCase() === ma);
 if (vatTu?.id) {
 try { await updateDoc(doc(db, khoCuaVatTu(vatTu), vatTu.id), { maMoi: moi }); }
 catch (e) { console.warn('Không ghi được mã mới lên vật tư:', e); }
 }
 triggerFeedback(true, `Đã cập nhật mã mới cho ${ma}: ${moi}.`);
 setSuaMa(null);
 } catch (e: any) {
 console.error('Lỗi lưu mã mới:', e);
 triggerFeedback(false, 'Không lưu được mã mới: ' + (e?.message || ''));
 } finally { setDangLuuMa(false); }
 };

 const chepMaVatTu = (ma: string) => {
 if (!ma) return;
 // Hiện dấu ✓ ngay khi bấm (trình duyệt có thể chặn clipboard mà không báo)
 setMaVuaChep(ma);
 if (henXoaMaVuaChep.current) clearTimeout(henXoaMaVuaChep.current);
 henXoaMaVuaChep.current = setTimeout(() => setMaVuaChep(''), 1500);
 navigator.clipboard?.writeText(ma).catch(() => {});
 };

 // Phản hồi người dùng
 const [feedback, setFeedback] = useState<{ success: boolean; msg: string } | null>(null);
 const [isSubmitting, setIsSubmitting] = useState(false);

 const triggerFeedback = (success: boolean, msg: string) => {
 setFeedback({ success, msg });
 setTimeout(() => setFeedback(null), 5000);
 };

 // 1. Tải danh mục vật tư real-time — GỘP cả 3 nguồn `kh_inventory` (nơi giữ tồn kho thật),
 // `kh_materials` (danh mục chuẩn) và `materials` (danh mục cũ) để tra cứu đủ mọi mã.
 // Gộp theo mã hiển thị, ưu tiên kh_inventory → kh_materials → materials (bỏ dòng trùng).
 useEffect(() => {
 setLoadingMaterials(true);
 const listTheoKho: Record<KhoVatTu, Material[]> = { kh_inventory: [], kh_materials: [], materials: [] };
 const phatDanhSach = () => {
 setMaterials(sapXepMoiNhat(gopVatTuTheoMa(listTheoKho)));
 };
 const unsubscribes = KHO_VAT_TU.map((kho) =>
 onSnapshot(
 // KHÔNG dùng orderBy ở server: doc thiếu createdAt sẽ bị loại khỏi kết quả.
 // Sắp xếp mới nhất trước được làm ở client bằng sapXepMoiNhat.
 query(collection(db, kho)),
 (snapshot) => {
 listTheoKho[kho] = snapshot.docs.map(d => ({ id: d.id, ...d.data(), nguonKho: kho }) as unknown as Material);
 phatDanhSach();
 setLoadingMaterials(false);
 },
 (err) => {
 console.error(`Lỗi khi tải danh mục vật tư (${kho}):`, err);
 setLoadingMaterials(false);
 }
 )
 );
 return () => unsubscribes.forEach(u => u());
 }, []);

 // 2. Tải lịch sử giao dịch real-time — ĐỌC GỘP kh_stockTransactions + stockTransactions
 // (bản 1116 ghi collection có tiền tố kh_, bản này ghi không tiền tố). Chỉ đọc, không đổi chỗ ghi.
 useEffect(() => {
 setLoadingTransactions(true);
 const theoColl: Record<string, StockTransaction[]> = {};
 const phat = () => {
 const list = gopMoiNhat(...COLL_SO_KHO.map(c => theoColl[c]));
 setTransactions(list.slice(0, 150));
 setLoadingTransactions(false);
 };
 const unsubs = COLL_SO_KHO.map(coll => onSnapshot(
 query(collection(db, coll), orderBy('createdAt', 'desc'), limit(150)),
 (snapshot) => {
 theoColl[coll] = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any), __coll: coll } as StockTransaction));
 phat();
 },
 (err) => {
 console.error(`Lỗi khi tải lịch sử giao dịch (${coll}):`, err);
 setLoadingTransactions(false);
 }
 ));
 return () => unsubs.forEach(u => u());
 }, []);

 // 2a. Phân trang SERVER-SIDE cho "Lịch sử biến động vật tư" — mỗi trang load trực tiếp
 // từ Firestore (cursor startAfter). Firestore không nhảy offset lớn được nên cache
 // doc-cuối-của-từng-trang trong txPageCursors, nhảy trang xa thì fetch tuần tự.
 // Sổ kho có 2 tên collection (kh_stockTransactions của bản 1116 + stockTransactions)
 // nên mỗi trang đọc CẢ HAI rồi gộp/bỏ trùng — lúc đang tải cũng không hụt dòng cũ.
 // Đã tải xong toàn bộ sổ cái (tab Sổ cái đang mở) → phân trang trên client, bỏ qua.
 useEffect(() => {
  if (allTxLoaded) return;
  let cancelled = false;

  // Đọc 1 trang của MỘT collection, bắt đầu từ cursor gần nhất đã cache trước trang đích.
  const docTrang = async (coll: string, safePage: number): Promise<StockTransaction[]> => {
   const moTa = query(collection(db, coll), orderBy('createdAt', 'desc'));
   // Tìm cursor đã cache gần nhất trước trang đích (bắt đầu fetch từ đó)
   let curPage = safePage;
   let startAfterDoc: QueryDocumentSnapshot | null = null;
   while (curPage > 1) {
    const c = txPageCursors.current.get(`${coll}#${curPage - 1}`);
    if (c) { startAfterDoc = c; break; }
    curPage--;
   }
   let snap: QuerySnapshot = startAfterDoc
    ? await getDocs(query(moTa, startAfter(startAfterDoc), limit(TX_PAGE_SIZE)))
    : await getDocs(query(moTa, limit(TX_PAGE_SIZE)));
   let rows = snap.docs;
   // Đi tiếp tới trang đích nếu nhảy xa, lưu cursor các trang đi ngang qua
   let walked = curPage;
   while (rows.length > 0 && walked < safePage) {
    txPageCursors.current.set(`${coll}#${walked}`, rows[rows.length - 1]);
    snap = await getDocs(query(moTa, startAfter(rows[rows.length - 1]), limit(TX_PAGE_SIZE)));
    rows = snap.docs;
    walked++;
   }
   if (rows.length > 0) txPageCursors.current.set(`${coll}#${walked}`, rows[rows.length - 1]);
   return rows.map(d => ({ id: d.id, ...(d.data() as any), __coll: coll } as StockTransaction));
  };

  const run = async () => {
   setLoadingTransactions(true);
   try {
    // Trang đang xem — dùng làm dự phỏng khi không đếm được tổng.
    const safePageGuess = Math.max(1, otherPage);
    // ĐẾM tổng CẢ HAI collection (chỉ để biết có mấy trang) — lỗi đếm không được làm hỏng trang dữ liệu.
    let total: number;
    try {
     const counts = await Promise.all(COLL_SO_KHO.map(c => getCountFromServer(
      query(collection(db, c), orderBy('createdAt', 'desc'))
     )));
     total = counts.reduce((s, r) => s + r.data().count, 0);
    } catch (countErr) {
     console.warn('[Kho] không đếm được tổng số giao dịch, tạm dùng số trang xấp xỉ:', countErr);
     total = safePageGuess * TX_PAGE_SIZE;
    }
    const pageCount = Math.max(1, Math.ceil(total / TX_PAGE_SIZE));
    const safePage = Math.min(Math.max(1, otherPage), pageCount);
    const rows = gopMoiNhat(...(await Promise.all(COLL_SO_KHO.map(c => docTrang(c, safePage)))));
    if (cancelled) return;
    setTxTotal(total);
    setTxPageRows(rows);
   } catch (err) {
    console.error("Lỗi khi tải trang lịch sử biến động sổ kho:", err);
   } finally {
    if (!cancelled) setLoadingTransactions(false);
   }
  };
  run();
  return () => { cancelled = true; };
 }, [otherPage, allTxLoaded]);

 // 3. Tải danh sách yêu cầu xuất phụ kiện dự án — ĐỌC GỘP kh_exportproposals + export_proposals
 useEffect(() => {
 setLoadingRequests(true);
 const theoColl: Record<string, any[]> = {};
 const phat = () => {
 const list = gopMoiNhat(...COLL_DE_NGHI_XUAT.map(c => theoColl[c]));
 setStockRequests(list);
 setLoadingRequests(false);
 };
 const unsubs = COLL_DE_NGHI_XUAT.map(coll => onSnapshot(
 query(collection(db, coll), orderBy('createdAt', 'desc')),
 (snapshot) => {
 theoColl[coll] = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any), __coll: coll }));
 phat();
 },
 (err) => {
 console.error(`Lỗi khi tải yêu cầu xuất phụ kiện (${coll}):`, err);
 setLoadingRequests(false);
 }
 ));
 return () => unsubs.forEach(u => u());
 }, []);

 // Sync tab restriction based on role
 useEffect(() => {
 // Admin toàn quyền: không giới hạn tab. Trước đây admin có chức danh chứa
 // "sản xuất"/"kế toán" (vd "Quản đốc sản xuất") vẫn bị đẩy khỏi tab Kiểm kê dù
 // nút tab hiện ra — bấm vào là bị trả về, không dùng được nghiệp vụ kiểm kê.
 if (hasRole('admin')) return;
 // Trưởng phòng kế hoạch (isProduction) vẫn được mở 3 tab chỉ-để-xem: lịch sử nhập/xuất + sổ cái
 const tabChiXem = xemLichSuKho && ['import', 'export', 'history'].includes(activeTab);
 if (isProduction && !tabChiXem && activeTab !== 'dashboard' && activeTab !== 'materials' && activeTab !== 'requests' && activeTab !== 'bom' && activeTab !== 'ccdc') {
 setActiveTab('materials');
 }
 if (isAccountant && activeTab !== 'dashboard' && activeTab !== 'materials' && activeTab !== 'history' && activeTab !== 'bom' && activeTab !== 'ccdc') {
 setActiveTab('dashboard');
 }
 }, [role, isProduction, isAccountant, activeTab]);

 // Tạo mã phiếu ngẫu nhiên/theo cấu trúc thời gian
 // Dùng chung bộ sinh mã với Đề nghị mua hàng / Đề nghị vật tư (PN|PX-YYYYMMDD-HHMMSS).
 // Bản gốc chỉ ghép giờ + giây nên hai phiếu cách nhau đúng 1 phút bị trùng mã.
 const generateTicketCode = (prefix: 'PN' | 'PX') => maPhieuKho(prefix);

  // BOM vật tư do Quản Lý Kỹ Thuật phát hành (collection `materialBOM`, mỗi dòng là
 // định mức 1 vật tư cho 1 sản phẩm). Quy về nhu cầu theo dự án:
 // nhu cầu = định mức × số lượng sản phẩm của đơn hàng; chưa có số lượng thì tính 1.
 const [bomDinhMuc, setBomDinhMuc] = useState<any[]>([]);

 // ===== PHÂN LOẠI KHO =====
 // Mã vật tư có trong BOM đã phát hành — dùng để GỢI Ý loại "theo đơn hàng"
 const maTrongBom = React.useMemo(
 () => new Set(bomDinhMuc.map(b => String(b.materialCode || '').toUpperCase()).filter(Boolean)),
 [bomDinhMuc]
 );
 const vatTuChuaPhanLoai = React.useMemo(() => materials.filter(m => !loaiKhoCua(m)), [materials]);
 const thongKeLoaiKho = React.useMemo(() => LOAI_KHO.map(l => {
 const ds = materials.filter(m => loaiKhoCua(m) === l.ma);
 return {
 ...l,
 soMa: ds.length,
 conTon: ds.filter(m => (Number(m.currentStock) || 0) > 0).length,
 tongTon: round1(ds.reduce((t, m) => t + (Number(m.currentStock) || 0), 0)),
 duoiMuc: ds.filter(m => m.status === 'active' && (Number(m.minStock) || 0) > 0 && (Number(m.currentStock) || 0) <= (Number(m.minStock) || 0)).length,
 dangCap: round1(ds.reduce((t, m) => t + dsCapPhat(m).reduce((x, d) => x + (Number(d.soLuong) || 0), 0), 0)),
 };
 }), [materials]);

 // Gán loại kho theo gợi ý cho toàn bộ vật tư chưa phân loại (ghi theo lô 400 bản ghi)
 const [dangPhanLoai, setDangPhanLoai] = useState(false);
 const handlePhanLoaiTheoGoiY = async () => {
 if (!isKeeper) { alert('Chỉ thủ kho được phân loại vật tư.'); return; }
 const ds = vatTuChuaPhanLoai;
 if (ds.length === 0) return;
 const dem: Record<LoaiKho, number> = { ccdc: 0, chung: 0, bom: 0 };
 ds.forEach(m => { dem[goiYLoaiKho(m, maTrongBom)]++; });
 if (!confirm(`Phân loại ${ds.length} vật tư chưa có loại kho theo gợi ý?\n\n• Máy móc · CCDC: ${dem.ccdc}\n• Vật tư sản xuất chung: ${dem.chung}\n• Vật tư theo đơn hàng (BOM): ${dem.bom}\n\nGợi ý dựa trên BOM đã phát hành và nhóm vật tư. Sửa lại từng mã được ở nút Sửa.`)) return;
 setDangPhanLoai(true);
 try {
 for (let i = 0; i < ds.length; i += 400) {
 const batch = writeBatch(db);
 ds.slice(i, i + 400).forEach(m => batch.update(doc(db, khoCuaVatTu(m), m.id!), { loaiKho: goiYLoaiKho(m, maTrongBom) }));
 await batch.commit();
 }
 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.ten_that || 'Thủ kho',
 action: 'Phân loại kho vật tư',
 details: `Gán loại kho theo gợi ý cho ${ds.length} vật tư: ${dem.ccdc} máy móc-CCDC, ${dem.chung} vật tư chung, ${dem.bom} vật tư theo đơn hàng.`,
 timestamp: serverTimestamp(),
 });
 triggerFeedback(true, `Đã phân loại ${ds.length} vật tư.`);
 } catch (err: any) {
 triggerFeedback(false, 'Phân loại thất bại: ' + err.message);
 } finally {
 setDangPhanLoai(false);
 }
 };

 // CCDC đang cấp phát: mỗi dòng là một (vật tư, người giữ)
 const dongCapPhatCCDC = React.useMemo(() => materials
 .filter(m => loaiKhoCua(m) === 'ccdc')
 .flatMap(m => dsCapPhat(m).map(d => ({ mat: m, ...d })))
 .sort((a, b) => a.ten.localeCompare(b.ten, 'vi') || a.mat.name.localeCompare(b.mat.name, 'vi')),
 [materials]);

 // Thu hồi CCDC về kho: cộng tồn, trừ số đang giữ, ghi phiếu nhập PN-… đánh dấu thu hồi
 const handleThuHoiCCDC = async () => {
 if (!thuHoi || !isKeeper) return;
 const mat = materials.find(m => m.id === thuHoi.matId);
 const dong = mat ? dsCapPhat(mat).find(d => d.khoa === thuHoi.khoa) : undefined;
 if (!mat || !dong) { setThuHoi(null); return; }
 const sl = round1(thuHoi.soLuong);
 if (!(sl > 0) || sl > round1(dong.soLuong)) {
 alert(`Số lượng thu hồi phải từ 0 đến ${fmt1(dong.soLuong)} ${mat.unit}.`);
 return;
 }
 setIsSubmitting(true);
 try {
 const ticketCode = generateTicketCode('PN');
 const truoc = round1(mat.currentStock);
 const conGiu = round1(dong.soLuong - sl);
 const nguoiGhi = userProfile?.ten_that || userProfile?.displayName || 'Thủ kho';
 const batch = writeBatch(db);
 batch.update(doc(db, khoCuaVatTu(mat), mat.id!), {
 currentStock: round1(truoc + sl),
 [`dangCapPhat.${dong.khoa}`]: { ten: dong.ten, uid: dong.uid || '', soLuong: conGiu, lanCuoi: new Date().toISOString(), maPhieu: ticketCode },
 });
 batch.set(doc(collection(db, 'stockTransactions')), {
 materialId: mat.id, materialName: mat.name, materialCode: mat.code, unit: mat.unit,
 type: 'IMPORT', thuHoi: true, loaiKho: 'ccdc', ticketCode,
 quantity: sl, stockBefore: truoc, stockAfter: round1(truoc + sl),
 note: thuHoi.ghiChu.trim(),
 issuedToUserId: dong.uid || null, issuedToName: dong.ten,
 createdBy: nguoiGhi, createdByEmail: userProfile?.email || '',
 createdAt: new Date().toISOString(),
 });
 batch.set(doc(collection(db, 'stockReceipts')), {
 receiptCode: ticketCode,
 supplier: `Thu hồi CCDC từ ${dong.ten}`,
 thuHoi: true,
 items: [{ materialId: mat.id, materialName: mat.name, materialCode: mat.code, quantity: sl, unit: mat.unit }],
 createdBy: nguoiGhi,
 createdAt: new Date().toISOString(),
 });
 await batch.commit();
 triggerFeedback(true, `Đã thu hồi ${fmt1(sl)} ${mat.unit} "${mat.name}" từ ${dong.ten} (phiếu ${ticketCode}).`);
 setThuHoi(null);
 } catch (err: any) {
 triggerFeedback(false, 'Thu hồi thất bại: ' + err.message);
 } finally {
 setIsSubmitting(false);
 }
 };
 useEffect(() => {
 const unsub = onSnapshot(collection(db, 'materialBOM'), (snap) => {
 setBomDinhMuc(snap.docs.map(d => ({ id: d.id, ...d.data() })));
 }, (err) => console.error('Lỗi tải BOM vật tư:', err));
 return () => unsub();
 }, []);
 useEffect(() => {
 const soLuongSP = new Map<string, number>();
 projectEntries.forEach(e => {
 if (e.projectCode && e.moduleCode) soLuongSP.set(`${e.projectCode}||${String(e.moduleCode).toUpperCase()}`, Number(e.quantity) || 0);
 });
 const theoDuAn = new Map<string, Map<string, any>>();
 bomDinhMuc.forEach(b => {
 const pc = String(b.projectCode || '');
 const ma = String(b.materialCode || '').toUpperCase();
 if (!pc || !ma) return;
 const sl = soLuongSP.get(`${pc}||${String(b.productCode || '').toUpperCase()}`) ?? 1;
 const can = (Number(b.norm) || 0) * (sl || 1);
 if (!theoDuAn.has(pc)) theoDuAn.set(pc, new Map());
 const g = theoDuAn.get(pc)!;
 // Cùng mã khác thương hiệu (mã màu / hãng) là hai nhu cầu riêng
 const th = thuongHieuBom(b);
 const k = khoaVatTu(ma, th);
 const cu = g.get(k);
 if (cu) cu.quantity = round1(cu.quantity + can);
 else g.set(k, { materialCode: ma, thuongHieu: th, name: b.materialName || ma, materialName: b.materialName || ma, unit: b.unit || '', quantity: round1(can) });
 });
 setBomProjects(Array.from(theoDuAn.entries()).map(([pc, g]) => ({ id: pc, projectCode: pc, projectBomItems: Array.from(g.values()), nguon: 'materialBOM' })));
 }, [bomDinhMuc, projectEntries]);

// --- THÊM HOẶC CẬP NHẬT VẬT TƯ ---
 const handleSaveMaterial = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!isKeeper) {
 alert("Bạn không có quyền quản lý vật tư!");
 return;
 }

 if (!matName.trim()) {
 alert("Tên vật tư không được để trống!");
 return;
 }

 // Kiểm tra trùng tên vật tư
 // Cùng tên nhưng khác thương hiệu (mã / tên) là hai vật tư khác nhau
 const existingSameName = materials.find(m => 
 m.name.trim().toLowerCase() === matName.trim().toLowerCase() && 
 String(m.maThuongHieu || '').trim().toLowerCase() === matMaThuongHieu.trim().toLowerCase() &&
 String(m.brand || '').trim().toLowerCase() === matBrand.trim().toLowerCase() &&
 (!editingMaterial || m.id !== editingMaterial.id)
 );
 if (existingSameName) {
   alert(`Vật tư cùng tên và cùng thương hiệu đã có trong danh mục trung tâm: ${maHienThiCuaVatTu(existingSameName as any)}`);
 return;
 }

 setIsSubmitting(true);
 try {
 if (editingMaterial) {
 // CẬP NHẬT
 const newName = matName.trim();
 const nameChanged = String(editingMaterial.name || '').trim() !== newName;
 await updateDoc(doc(db, khoCuaVatTu(editingMaterial), editingMaterial.id!), {
 name: newName,
 unit: matUnit,
 category: matCategory,
 loaiKho: matLoaiKho,
 imageUrl: matImageUrl.trim(),
 maThuongHieu: matMaThuongHieu.trim(),
 brand: matBrand.trim(),
 minStock: Number(matMinStock) || 0,
 note: matNote.trim()
 });

 // Đổi tên → cập nhật luôn tên trong sổ cái & các phiếu đã phát hành (theo mã vật tư)
 if (nameChanged) {
  // Đồng bộ tên sang bản ghi song sinh ở collection vật tư khác (kh_inventory /
  // kh_materials / materials) — nếu không, ô tìm kiếm đọc bản khác vẫn ra tên cũ.
  let soBanDanhMuc = 0;
  try {
   soBanDanhMuc = await syncMaterialCatalogName(
    [editingMaterial.code, (editingMaterial as any).maMoi],
    newName,
    { kho: khoCuaVatTu(editingMaterial), id: editingMaterial.id },
   );
  } catch (err) {
   console.warn('[CẬP NHẬT TÊN VẬT TƯ] Không đồng bộ được danh mục song sinh:', err);
  }
  const synced = await syncMaterialNameToDocuments(
   { id: editingMaterial.id, code: editingMaterial.code },
   newName,
  );
  triggerFeedback(
   true,
   `Cập nhật vật tư thành công! Đã đồng bộ tên mới vào ${synced.transactions} giao dịch, ${synced.tickets} phiếu và ${soBanDanhMuc} bản ghi danh mục liên quan.`,
  );
 } else {
  triggerFeedback(true, "Cập nhật thông tin vật tư thành công!");
 }
 }

 // Đóng modal & dọn dẹp
 setShowMaterialModal(false);
 setEditingMaterial(null);
 setMatName('');
 setMatMaThuongHieu('');
 setMatBrand('');
 setMatUnit('Khung');
 setMatCategory('Ván');
 setMatMinStock(5);
 setMatNote('');
 setMatImageUrl('');
 setMatInitialStock(0);
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, "Thao tác thất bại: " + err.message);
 } finally {
 setIsSubmitting(false);
 }
 };

 const handleEditMaterialClick = (mat: Material) => {
 setEditingMaterial(mat);
 setMatName(mat.name);
 setMatMaThuongHieu(mat.maThuongHieu || '');
 setMatBrand(mat.brand || '');
 setMatUnit(mat.unit);
 setMatCategory(mat.category);
 setMatLoaiKho(loaiKhoCua(mat) || goiYLoaiKho(mat, maTrongBom));
 setMatMinStock(mat.minStock);
 setMatNote(mat.note || '');
 setMatImageUrl((mat as any).imageUrl || '');
 setMatInitialStock(mat.currentStock);
 setShowMaterialModal(true);
 };

 /** Tải ảnh vật tư lên Cloudinary: thư mục Home/Kho, tên ảnh (public_id) = mã vật tư */
 const handleUploadAnhVatTu = async (file: File) => {
 if (!editingMaterial) return;
 setDangTaiAnhVatTu(true);
 try {
 const url = await uploadToCloudinary(
 file,
 'Home/Kho',
 cloudinaryPublicIdFromName(editingMaterial.code),
 );
 setMatImageUrl(url);
 triggerFeedback(true, `Đã tải ảnh ${editingMaterial.code} lên Cloudinary (Home/Kho).`);
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, err?.message || 'Không tải được ảnh vật tư.');
 } finally {
 setDangTaiAnhVatTu(false);
 }
 };

 const toggleMaterialStatus = async (mat: Material) => {
 if (!isKeeper) {
 alert("Bạn không có quyền ngừng sử dụng vật tư!");
 return;
 }
 const nextStatus = mat.status === 'active' ? 'inactive' : 'active';
 const statusLabel = nextStatus === 'active' ? 'kích hoạt lại' : 'ngừng sử dụng';
 if (!confirm(`Xác nhận ${statusLabel} vật tư "${mat.name}"?`)) return;

 try {
 await updateDoc(doc(db, khoCuaVatTu(mat), mat.id!), {
 status: nextStatus
 });
 triggerFeedback(true, `Đã thay đổi trạng thái vật tư thành "${nextStatus}" thành công!`);
 } catch (e: any) {
 alert("Lỗi: " + e.message);
 }
 };

 // --- THỰC HIỆN NHẬP KHO (PHIẾU NHẬP) ---
 const handleReceiptItemChange = (idx: number, field: 'materialId' | 'quantity' | 'note' | 'projectId' | 'maThuongHieu' | 'brand', value: any) => {
 const list = [...receiptItems];
 if (field === 'quantity') {
 // Cho phép số lẻ (VD: 0.5); trong lúc gõ cho phép ô trống/xóa để nhập lại, validate khi lưu phiếu
 const raw = String(value ?? '').trim();
 list[idx] = { ...list[idx], quantity: raw === '' ? 0 : round1(Number(raw) || 0) };
 } else if (field === 'note') {
 list[idx] = { ...list[idx], note: String(value || '') };
 } else if (field === 'projectId') {
 list[idx] = { ...list[idx], projectId: String(value || '') };
 } else if (field === 'maThuongHieu' || field === 'brand') {
 list[idx] = { ...list[idx], [field]: String(value ?? '') };
 } else {
 list[idx] = { ...list[idx], materialId: value };
 }
 setReceiptItems(list);
 };

 // Đơn đặt hàng NCC chờ kho nhận — chỉ tải khi mở tab Nhập kho
 useEffect(() => {
 if (activeTab !== 'import') return;
 const u1 = onSnapshot(collection(db, 'purchaseOrders'), sn => setPoKho(sn.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
 const u2 = onSnapshot(collection(db, 'purchaseRequests'), sn => setDnmhKho(sn.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
 const u3 = onSnapshot(collection(db, 'paymentRequests'), sn => setDnttKho(sn.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {});
 return () => { u1(); u2(); u3(); };
 }, [activeTab]);
 const donChoNhan = React.useMemo(() => dsChoNhan(poKho, dnmhKho, dnttKho), [poKho, dnmhKho, dnttKho]);
 const donChoThanhToan = React.useMemo(() => poKho.filter(d => d.status === 'confirmed' && d.dnmhDuyetBoi && !dnttKho.some(x => x.poId === d.id && x.status === 'paid')).length, [poKho, dnttKho]);
 const donChoNhanLoc = React.useMemo(() => {
 const q = timDonNhan.trim();
 if (!q) return donChoNhan;
 return donChoNhan.filter(d => diemTuKhoa([d.soDon, d.supplierName, d.supplierCode, d.projectCode, d.projectName, d.nguonDNMH, ...d.dong.map(x => `${x.materialCode} ${x.materialName}`)], q) >= 0);
 }, [donChoNhan, timDonNhan]);
 // Đơn đang chọn đã được nhận ở nơi khác (Giao nhận hàng hoá) thì bỏ chọn
 useEffect(() => {
 if (donNhan && poKho.length && !donChoNhan.some(d => d.id === donNhan.id)) { setDonNhan(null); setDongDonNhan([]); }
 }, [donChoNhan]); // eslint-disable-line react-hooks/exhaustive-deps
 const chonDonNhan = (d: PhieuChoNhan | null) => {
 setDonNhan(d);
 setDongDonNhan(d ? d.dong.map(x => ({ ...x })) : []);
 if (d) setReceiptSupplier(d.supplierName || d.supplierCode || '');
 };
 const xoaTrangPhieuNhap = () => {
 setReceiptItems([]); setReceiptNote(''); setReceiptSupplier('');
 setDonNhan(null); setDongDonNhan([]); setChungTuNhap([]);
 setChungTuNhapDaLuu([]); setNhapNhapId(null); setMaNhapNhap('');
 };

 const xoaTrangPhieuXuat = () => {
 setIssueItems([]); setIssueNote(''); setIssueUserId(''); setIssueUserName(''); setIssueUserSearch('');
 setNhapXuatId(null); setMaNhapXuat('');
 };

 // ==== PHIẾU NHÁP NHẬP / XUẤT KHO — lưu trước, chỉ người tạo thấy, chưa động vào tồn kho ====
 const nguoiTaoPhieu = userProfile?.ten_that || userProfile?.displayName || 'Thủ kho';
 const uidCuaToi = userProfile?.uid || user?.uid || '';

 const luuNhapPhieuNhap = async () => {
 if (!isKeeper) return;
 if (!receiptSupplier.trim() && receiptItems.length === 0 && !receiptNote.trim() && !chungTuNhap.length && !chungTuNhapDaLuu.length) {
 alert('Chưa có nội dung nào để lưu nháp.');
 return;
 }
 setIsSubmitting(true);
 try {
 const maNhap = maNhapNhap || maNhapPhieu('PN');
 let chungTu = chungTuNhapDaLuu;
 if (chungTuNhap.length) {
 const moi = await luuChungTu(chungTuNhap, { maPhieu: maNhap, nguoi: nguoiTaoPhieu });
 chungTu = [...chungTu, ...moi];
 setChungTuNhapDaLuu(chungTu);
 setChungTuNhap([]);
 }
 const ref = nhapNhapId ? doc(db, 'stockReceipts', nhapNhapId) : doc(collection(db, 'stockReceipts'));
 await setDoc(ref, {
 isDraft: true,
 maNhap,
 supplier: receiptSupplier.trim(),
 items: receiptItems.map(i => ({ materialId: i.materialId, quantity: round1(i.quantity), note: i.note || '', projectId: i.projectId || '' })),
 note: receiptNote.trim(),
 receiptDate,
 chungTu,
 createdBy: nguoiTaoPhieu,
 createdByUid: uidCuaToi,
 createdByEmail: userProfile?.email || '',
 updatedAt: serverTimestamp(),
 createdAt: serverTimestamp(),
 }, { merge: true });
 setNhapNhapId(ref.id);
 setMaNhapNhap(maNhap);
 triggerFeedback(true, `Đã lưu nháp phiếu nhập ${maNhap}. Phiếu nháp chỉ mình bạn thấy và chưa cộng tồn kho.`);
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, 'Lỗi lưu nháp: ' + (err?.message || ''));
 } finally {
 setIsSubmitting(false);
 }
 };

 const moPhieuNhapNhap = (d: any) => {
 setNhapNhapId(d.id);
 setMaNhapNhap(d.maNhap || '');
 setReceiptSupplier(d.supplier || '');
 setReceiptNote(d.note || '');
 if (d.receiptDate) setReceiptDate(d.receiptDate);
 setReceiptItems((Array.isArray(d.items) ? d.items : []).map((i: any) => ({
 materialId: i.materialId || '',
 quantity: Number(i.quantity) || 0,
 note: i.note || '',
 projectId: i.projectId || '',
 })));
 setChungTuNhapDaLuu(Array.isArray(d.chungTu) ? d.chungTu : []);
 setChungTuNhap([]);
 setDonNhan(null); setDongDonNhan([]);
 setNguonNhap('ngoai');
 setActiveTab('import');
 triggerFeedback(true, `Đang mở phiếu nháp ${d.maNhap || ''}. Bấm "Phát hành" khi đã đủ thông tin để ghi kho.`);
 };

 const xoaPhieuNhapNhap = async (d: any) => {
 if (!confirm(`Xoá phiếu nháp ${d.maNhap || ''}?`)) return;
 try {
 await xoaBanNhap('stockReceipts', d);
 if (nhapNhapId === d.id) xoaTrangPhieuNhap();
 triggerFeedback(true, 'Đã xoá phiếu nháp.');
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, 'Không xoá được phiếu nháp: ' + (err?.message || ''));
 }
 };

 const luuNhapPhieuXuat = async () => {
 if (!isKeeper) return;
 if (issueItems.length === 0 && !issueNote.trim() && !issueUserId) {
 alert('Chưa có nội dung nào để lưu nháp.');
 return;
 }
 setIsSubmitting(true);
 try {
 const maNhap = maNhapXuat || maNhapPhieu('PX');
 const ref = nhapXuatId ? doc(db, 'stockIssues', nhapXuatId) : doc(collection(db, 'stockIssues'));
 await setDoc(ref, {
 isDraft: true,
 maNhap,
 items: issueItems.map(i => ({ materialId: i.materialId, quantity: round1(i.quantity), note: i.note || '', projectCode: i.projectCode || '' })),
 note: issueNote.trim(),
 issueDate,
 issuedToUserId: issueUserId || null,
 issuedToName: issueUserName || '',
 createdBy: nguoiTaoPhieu,
 createdByUid: uidCuaToi,
 createdByEmail: userProfile?.email || '',
 updatedAt: serverTimestamp(),
 createdAt: serverTimestamp(),
 }, { merge: true });
 setNhapXuatId(ref.id);
 setMaNhapXuat(maNhap);
 triggerFeedback(true, `Đã lưu nháp phiếu xuất ${maNhap}. Phiếu nháp chỉ mình bạn thấy và chưa trừ tồn kho.`);
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, 'Lỗi lưu nháp: ' + (err?.message || ''));
 } finally {
 setIsSubmitting(false);
 }
 };

 const moPhieuNhapXuat = (d: any) => {
 setNhapXuatId(d.id);
 setMaNhapXuat(d.maNhap || '');
 setIssueNote(d.note || '');
 if (d.issueDate) setIssueDate(d.issueDate);
 setIssueUserId(d.issuedToUserId || '');
 setIssueUserName(d.issuedToName || '');
 setIssueUserSearch('');
 setIssueItems((Array.isArray(d.items) ? d.items : []).map((i: any) => ({
 materialId: i.materialId || '',
 quantity: Number(i.quantity) || 0,
 note: i.note || '',
 projectCode: i.projectCode || '',
 })));
 setActiveTab('export');
 triggerFeedback(true, `Đang mở phiếu nháp ${d.maNhap || ''}. Bấm "Xuất kho" khi đã đủ thông tin để trừ tồn.`);
 };

 const xoaPhieuNhapXuat = async (d: any) => {
 if (!confirm(`Xoá phiếu nháp ${d.maNhap || ''}?`)) return;
 try {
 await xoaBanNhap('stockIssues', d);
 if (nhapXuatId === d.id) xoaTrangPhieuXuat();
 triggerFeedback(true, 'Đã xoá phiếu nháp.');
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, 'Không xoá được phiếu nháp: ' + (err?.message || ''));
 }
 };

 /** Phát hành phiếu nhập theo đơn đặt hàng NCC: cộng tồn, phiếu nhập + phiếu giao nhận, đơn chuyển "Đã nhận hàng", ĐNMH cập nhật */
 const handleNhanTheoDon = async () => {
 if (!isKeeper || !donNhan) return;
 if (dongDonNhan.every(d => !(d.slNhan > 0))) { alert('Nhập số lượng thực nhận cho ít nhất một mã.'); return; }
 const nguoi = userProfile?.ten_that || userProfile?.displayName || 'Thủ kho';
 const maPN = generateTicketCode('PN');
 setIsSubmitting(true);
 let daLuu: Awaited<ReturnType<typeof luuChungTu>> = [];
 try {
 if (chungTuNhap.length) daLuu = await luuChungTu(chungTuNhap, { maPhieu: maPN, soDon: donNhan.soDon, projectCode: donNhan.projectCode, nguoi });
 const kq = await khoXacNhanNhanHang(donNhan, dongDonNhan, nguoi, userProfile?.email || '', receiptNote.trim(), { maPN, chungTu: daLuu, ngayNhap: receiptDate });
 const them = kq.khongCoMa.length ? ` ${kq.khongCoMa.length} mã chưa có trong Danh mục vật tư nên chưa cộng tồn: ${kq.khongCoMa.slice(0, 4).join(', ')}.` : '';
 const th = kq.khongCoMa.length ? ' Nhập kho không tự sinh mã — khai báo mã mới ở Vật tư trung tâm nếu cần.' : '';
 triggerFeedback(true, `Đã nhận hàng đơn ${donNhan.soDon}${kq.maPN ? ` — phiếu nhập ${kq.maPN}` : ''}${kq.thieu ? ` · ${kq.thieu} mã nhận thiếu` : ''}${daLuu.length ? ` · ${daLuu.length} chứng từ` : ''}.${them}${th}`);
 xoaTrangPhieuNhap();
 } catch (err: any) {
 console.error(err);
 await xoaChungTu(daLuu);
 triggerFeedback(false, 'Lỗi nhận hàng: ' + (err?.message || err));
 } finally {
 setIsSubmitting(false);
 }
 };

 const handleCreateReceipt = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!isKeeper) return;

 if (!receiptSupplier.trim()) {
 alert("Vui lòng cung cấp tên Nhà cung cấp!");
 return;
 }

 if (receiptItems.length === 0) {
 alert("Chưa có vật tư nào trong phiếu! Hãy tìm kiếm và Enter để thêm vật tư.");
 return;
 } if (receiptItems.some(i => !i.materialId)) {
 alert("Chưa chọn vật tư cần nhập ở một số dòng!");
 return;
 }

 if (receiptItems.some(i => !(i.quantity > 0))) {
 alert("Số lượng nhập phải lớn hơn 0 (có thể là số lẻ như 0.5)!");
 return;
 }

 // Nhập kho KHÔNG tự sinh mã: dòng ghi thương hiệu khác mã gốc phải khớp biến thể đã khai báo trong danh mục.
 // Chưa có mã cho thương hiệu đó → chặn và báo khai báo mã mới ở Vật tư trung tâm.
 const dsKiem: any[] = materials.map(m => ({ ...m }));
 const daKiem = new Set<string>();
 const thieuMaTH: string[] = [];
 for (const rItem of receiptItems) {
 const goc = dsKiem.find(m => m.id === rItem.materialId);
 if (!goc) continue;
 const maTH = String(rItem.maThuongHieu || '').trim();
 const tenTH = String(rItem.brand || '').trim();
 const chuoiTH = nhanThuongHieu(maTH, tenTH);
 if (chuoiTH && !khopChuoiThuongHieu(goc, chuoiTH) && !timBienThe(dsKiem, goc, goc.code, chuoiTH)) {
 if (boSungDuocChoGoc(goc, maTH, tenTH) && !daKiem.has(goc.id)) {
 Object.assign(goc, { brand: tenTH || goc.brand || '', maThuongHieu: maTH || goc.maThuongHieu || '' });
 } else {
 thieuMaTH.push(`${maHienThiCuaVatTu(goc)} (${chuoiTH})`);
 }
 }
 daKiem.add(goc.id);
 }
 if (thieuMaTH.length) {
 alert(`Chưa có mã cho thương hiệu: ${Array.from(new Set(thieuMaTH)).join('; ')}.\nNhập kho không tự sinh mã — hãy khai báo mã mới ở Vật tư trung tâm rồi nhập lại.`);
 return;
 }

 setIsSubmitting(true);
 let chungTuDaLuu: Awaited<ReturnType<typeof luuChungTu>> = [];
 try {
 const ticketCode = generateTicketCode('PN');
 if (chungTuNhap.length) chungTuDaLuu = await luuChungTu(chungTuNhap, { maPhieu: ticketCode, nguoi: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho' });
 // Chứng từ đã đính kèm trong bản nháp phải đi theo phiếu phát hành
 if (chungTuNhapDaLuu.length) chungTuDaLuu = [...chungTuNhapDaLuu, ...chungTuDaLuu];
 // Tệp chứng từ đã lưu dưới mã nháp → gắn lại sang số phiếu chính thức vừa phát hành
 if (chungTuNhapDaLuu.length) await ganLaiMaChungTu(chungTuNhapDaLuu, ticketCode);
 const batch = writeBatch(db);
 const invoiceItems: any[] = [];

 // Tự động lấy danh sách dự án từ các dòng vật tư
 const receiptProjectCodes = Array.from(new Set(receiptItems.map(i => (i.projectId || '').trim()).filter(Boolean)));
 const projectNameOf = (code: string) => tenDuAnHeThong.get(code) || projectEntries.find(p => p.projectCode === code)?.projectName || code;

 // Tồn chạy theo vật tư: phiếu có NHIỀU DÒNG cùng vật tư (nhập cho dự án khác nhau) thì
 // dòng sau phải tính trên tồn đã cộng của dòng trước, tránh ghi đè mất tác động của dòng trước
 const runningStock = new Map<string, number>();
 // Đúng thương hiệu: dòng ghi Mã/Tên thương hiệu khác vật tư đã chọn thì nhập vào biến thể của thương hiệu đó
 // (có sẵn thì dùng; mã gốc chưa ghi thương hiệu và chưa có tồn thì ghi thương hiệu cho mã gốc; còn lại đã chặn ở bước kiểm tra)
 const dsTim: any[] = materials.map(m => ({ ...m }));

 for (const rItem of receiptItems) {
 const goc = dsTim.find(m => m.id === rItem.materialId);
 if (!goc) continue;
 const maTH = String(rItem.maThuongHieu || '').trim();
 const tenTH = String(rItem.brand || '').trim();
 const chuoiTH = nhanThuongHieu(maTH, tenTH);
 let mat: any = goc;
 if (chuoiTH && !khopChuoiThuongHieu(goc, chuoiTH)) {
 const bt = timBienThe(dsTim, goc, goc.code, chuoiTH);
 if (bt) mat = bt;
 else if (boSungDuocChoGoc(goc, maTH, tenTH) && !runningStock.has(goc.id)) {
 const bs = { brand: tenTH || goc.brand || '', maThuongHieu: maTH || goc.maThuongHieu || '' };
 batch.update(doc(db, khoCuaVatTu(goc), goc.id), bs);
 Object.assign(goc, bs);
 } else {
 // Nhập kho không tự sinh mã — đã chặn ở bước kiểm tra trước khi lưu
 continue;
 }
 }

 const stockBefore = runningStock.has(mat.id!) ? runningStock.get(mat.id!)! : round1(mat.currentStock || 0);
 const stockAfter = round1(stockBefore + rItem.quantity);
 runningStock.set(mat.id!, stockAfter);

 // Dự án của dòng vật tư: ưu tiên dự án riêng từng dòng, nếu không có thì dùng các dự án đã chọn của phiếu;
 // không có gì → nhập chung (không gắn dự án)
 const itemProjectCodes = rItem.projectId ? [rItem.projectId] : receiptProjectCodes;
 const itemProjectNames = itemProjectCodes.map(projectNameOf);

 // 1. Cập nhật số tồn (ghi về đúng collection của vật tư)
 batch.update(doc(db, khoCuaVatTu(mat), mat.id!), {
 currentStock: stockAfter
 });

 invoiceItems.push({
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 brand: mat.brand || '',
 maThuongHieu: mat.maThuongHieu || '',
 quantity: round1(rItem.quantity),
 unit: mat.unit,
 // Ghi chú vật tư — lưu đúng chỗ người dùng nhập
 note: rItem.note?.trim() || ''
 });

 // 2. Ghi lịch sử giao dịch vào collection kh_stockTransactions
 const txRef = doc(collection(db, 'stockTransactions'));
 batch.set(txRef, {
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 unit: mat.unit,
 type: 'IMPORT',
 loaiKho: loaiKhoCua(mat) || null,
 ticketCode,
 ticketNote: receiptNote.trim(),
 ...(chungTuDaLuu.length ? { soChungTu: chungTuDaLuu.length } : {}),
 nhaCungCap: receiptSupplier.trim(),
 quantity: round1(rItem.quantity),
 stockBefore,
 stockAfter,
 // `note` chỉ chứa GHI CHÚ của người dùng — mã phiếu đã có ở `ticketCode`,
 // dự án đã có ở `projectId`/`projectIds` (giống app cũ). Không có ghi chú → rỗng.
 note: rItem.note?.trim() || '',
 ...(itemProjectCodes.length > 0 ? {
 projectIds: itemProjectCodes,
 projectNames: itemProjectNames
 } : {}),
 ...(rItem.projectId ? {
 projectId: rItem.projectId,
 projectName: projectNameOf(rItem.projectId)
 } : (receiptProjectCodes.length === 1 ? { projectId: receiptProjectCodes[0], projectName: projectNameOf(receiptProjectCodes[0]) } : {})),
 createdBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 createdByEmail: userProfile?.email || 'admin@vattu.com',
 createdAt: receiptDate ? `${receiptDate}T${new Date().toTimeString().slice(0, 8)}` : new Date().toISOString()
 });
 }

 // 3. Tạo phiếu nhập trong stockReceipts (metadata NCC — giữ tính năng riêng của app mới)
 const receiptRef = doc(collection(db, 'stockReceipts'));
 batch.set(receiptRef, {
 receiptCode: ticketCode,
 supplier: receiptSupplier.trim(),
 items: invoiceItems,
 refType: 'ngoai_don',
 ...(receiptNote.trim() ? { ghiChu: receiptNote.trim() } : {}),
 ngayNhap: receiptDate,
 chungTu: chungTuDaLuu,
 createdBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 createdAt: new Date().toISOString()
 });

 // Commit toàn bộ
 await batch.commit();

 // Phiếu nháp đã phát hành → xoá bản nháp (giữ chứng từ đã gắn vào phiếu chính thức)
 if (nhapNhapId) {
 try { await deleteDoc(doc(db, 'stockReceipts', nhapNhapId)); setNhapNhapId(null); setMaNhapNhap(''); }
 catch (e) { console.warn('Không xoá được phiếu nháp nhập kho:', e); }
 }

 // Log hoạt động chung
 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 userEmail: userProfile?.email || 'admin@vattu.com',
 action: 'Lập phiếu nhập kho',
 details: `Đã lập thành công phiếu nhập kho ${ticketCode} từ NCC: ${receiptSupplier}. Tổng loại vật tư: ${invoiceItems.length}${receiptProjectCodes.length > 0 ? `, cho dự án: ${receiptProjectCodes.map(projectNameOf).join(', ')}` : ''}`,
 projectCode: 'KHO_VATTU',
 timestamp: serverTimestamp()
 });

 triggerFeedback(true, `Lập phiếu nhập kho ${ticketCode} thành công! Tồn kho đã tăng tương ứng.${chungTuDaLuu.length ? ` Đã gắn ${chungTuDaLuu.length} chứng từ.` : ''}`);
 
 // Reset form (theo app cũ)
 xoaTrangPhieuNhap();
 } catch (err: any) {
 console.error(err);
 await xoaChungTu(chungTuDaLuu);
 triggerFeedback(false, "Lỗi nhập kho: " + err.message);
 } finally {
 setIsSubmitting(false);
 }
 };

 // --- THỰC HIỆN XUẤT KHO (PHIẾU XUẤT) ---
 const handleIssueItemChange = (idx: number, field: 'materialId' | 'quantity' | 'note' | 'projectCode', value: any) => {
 const list = [...issueItems];
 if (field === 'quantity') {
 // Cho phép số lẻ (VD: 0.5); trong lúc gõ cho phép ô trống, validate khi lưu phiếu
 const raw = String(value ?? '').trim();
 list[idx] = { ...list[idx], quantity: raw === '' ? 0 : round1(Number(raw) || 0) };
 } else if (field === 'note') {
 list[idx] = { ...list[idx], note: String(value || '') };
 } else if (field === 'projectCode') {
 list[idx] = { ...list[idx], projectCode: String(value || '') };
 } else {
 list[idx] = { ...list[idx], materialId: value };
 }
 setIssueItems(list);
 };

 const handleCreateIssue = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!isKeeper) return;

 if (issueItems.length === 0) {
 alert("Chưa có vật tư nào trong phiếu! Hãy tìm kiếm và Enter để thêm vật tư.");
 return;
 }

 if (issueItems.some(i => !i.materialId)) {
 alert("Chưa lựa chọn vật tư ở một chỉnh dòng!");
 return;
 }

 // Quy tắc xuất theo loại kho
 const loaiCuaDong = (i: { materialId: string }) => {
 const m = materials.find(x => x.id === i.materialId);
 return m ? (loaiKhoCua(m) || goiYLoaiKho(m, maTrongBom)) : 'bom';
 };
 const chuaPhanLoai = issueItems
 .map(i => materials.find(x => x.id === i.materialId))
 .filter(m => m && !loaiKhoCua(m)) as Material[];
 if (chuaPhanLoai.length > 0) {
     alert(`Vật tư chưa được phân loại kho: ${chuaPhanLoai.map(m => maHienThiCuaVatTu(m)).join(', ')}.\nVào tab Vật tư trung tâm để phân loại (Máy móc · CCDC / Vật tư sản xuất chung / Vật tư theo đơn hàng) rồi xuất lại.`);
 return;
 }
 const bomKhongDuAn = issueItems.filter(i => loaiCuaDong(i) === 'bom' && (!i.projectCode || i.projectCode === MA_XUONG));
 if (bomKhongDuAn.length > 0) {
     alert(`Vật tư theo đơn hàng (BOM) phải xuất cho một dự án / đơn hàng cụ thể, không xuất về xưởng chung:\n${bomKhongDuAn.map(i => maHienThiCuaVatTu(materials.find(m => m.id === i.materialId))).join(', ')}`);
 return;
 }
 if (issueItems.some(i => loaiCuaDong(i) === 'ccdc') && !issueUserId) {
 alert('Phiếu có máy móc / công cụ dụng cụ: phải chọn NGƯỜI NHẬN ở ô "Xuất cho (user)" để theo dõi người đang giữ và thu hồi sau này.');
 return;
 }
 // Vật tư chung và CCDC không chọn dự án → xuất về xưởng
 issueItems.forEach(i => { if (!i.projectCode && loaiCuaDong(i) !== 'bom') i.projectCode = MA_XUONG; });

 if (issueItems.some(i => !i.projectCode)) {
 alert("Vui lòng chọn dự án cho từng vật tư!");
 return;
 }

 if (issueItems.some(i => !(i.quantity > 0))) {
 alert("Số lượng xuất phải lớn hơn 0 (có thể là số lẻ như 0.5)!");
 return;
 }

 // Kiểm tra tính đầy đủ của số tồn kho
 for (const iItem of issueItems) {
 const mat = materials.find(m => m.id === iItem.materialId);
 if (!mat) continue;
 if (round1(mat.currentStock) < round1(iItem.quantity)) {
 alert(`Kho không đủ vật tư "${mat.name}". Hiện tại chỉ còn ${fmt1(mat.currentStock)} ${mat.unit}, yêu cầu xuất là ${fmt1(iItem.quantity)}. Vui lòng kiểm tra lại.`);
 return;
 }
 }
 // Kiểm tra xem đã chọn dự án cho tất cả vật tư chưa
 const hasAllProjectCodes = issueItems.every(i => i.projectCode && i.projectCode.trim());
 if (!hasAllProjectCodes) {
 alert('Vui lòng chọn dự án cho từng vật tư trong phiếu xuất trước khi xuất kho.');
 return;
 }

 // KHOÁ VẬT TƯ BOM: xuất trực tiếp — dự án khác (không chủ BOM) chỉ được dùng phần vượt quá lượng chừa
 for (const iItem of issueItems) {
 const mat = materials.find(m => m.id === iItem.materialId);
 if (!mat || !isMatLocked(mat) || isReqItemBomOwner(iItem)) continue;
 const avail = getMatAvailableForOthers(mat);
 if (round1(iItem.quantity) > avail) {
 alert(`Vật tư "${mat.name}" đã KHOÁ theo BOM — chỉ xuất được tối đa ${fmt1(avail)} ${mat.unit} cho dự án khác (đã chừa ${fmt1(getMatLockedReserve(mat.code))} ${mat.unit} cho BOM). Vui lòng giảm số lượng.`);
 return;
 }
 }

 setIsSubmitting(true);
 try {
 const ticketCode = generateTicketCode('PX');
 const batch = writeBatch(db);
 const detailsList: any[] = [];

 const projectCodes = Array.from(new Set(issueItems.map(i => (i.projectCode || '').trim()).filter(Boolean)));
 const mainProject = projectCodes[0] || '';
 const projectNameOf = (code: string) => tenDuAnHeThong.get(code) || projectEntries.find(p => p.projectCode === code)?.projectName || '';

 // Tồn chạy theo vật tư: nhiều dòng cùng vật tư trong 1 phiếu (khác dự án) — dòng sau
 // tính trên tồn đã trừ của dòng trước, tránh ghi đè mất tác động của dòng trước
 const runningStock = new Map<string, number>();
 const capPhatMoi = new Map<string, number>();

 for (const iItem of issueItems) {
 const mat = materials.find(m => m.id === iItem.materialId);
 if (!mat) continue;

 const stockBefore = runningStock.has(mat.id!) ? runningStock.get(mat.id!)! : round1(mat.currentStock);
 const stockAfter = Math.max(0, round1(stockBefore - iItem.quantity));
 runningStock.set(mat.id!, stockAfter);
 const itemProject = iItem.projectCode || mainProject;

 // 1. Trừ số tồn (ghi về đúng collection của vật tư)
 batch.update(doc(db, khoCuaVatTu(mat), mat.id!), {
 currentStock: stockAfter
 });

 detailsList.push({
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 quantity: round1(iItem.quantity),
 unit: mat.unit,
 // Ghi chú vật tư — lưu đúng chỗ người dùng nhập
 note: iItem.note?.trim() || ''
 });

 // 2. Ghi lịch sử giao dịch vào collection kh_stockTransactions
 const txRef = doc(collection(db, 'stockTransactions'));
 batch.set(txRef, {
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 unit: mat.unit,
 type: 'EXPORT',
 loaiKho: loaiCuaDong(iItem),
 ticketCode,
 ticketNote: issueNote.trim(),
 quantity: round1(iItem.quantity),
 stockBefore,
 stockAfter,
 // Chỉ lưu ghi chú người dùng — xem giải thích ở nhánh tạo phiếu nhập
 note: iItem.note?.trim() || '',
 projectId: itemProject,
 projectIds: [itemProject],
 projectName: projectNameOf(itemProject),
 issuedToUserId: issueUserId || null,
 issuedToName: issueUserName || null,
 createdBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 createdByEmail: userProfile?.email || 'admin@vattu.com',
 createdAt: issueDate ? `${issueDate}T${new Date().toTimeString().slice(0, 8)}` : new Date().toISOString()
 });
 if (loaiCuaDong(iItem) === 'ccdc') capPhatMoi.set(mat.id!, round1((capPhatMoi.get(mat.id!) || 0) + iItem.quantity));
 }

 // CCDC: cộng số đang giữ của người nhận trên chính vật tư (để thu hồi sau này)
 const khoaNguoi = khoaNguoiNhan(issueUserId, issueUserName);
 capPhatMoi.forEach((sl, matId) => {
 const mat = materials.find(m => m.id === matId);
 if (!mat) return;
 const cu = mat.dangCapPhat?.[khoaNguoi];
 batch.update(doc(db, khoCuaVatTu(mat), matId), {
 [`dangCapPhat.${khoaNguoi}`]: {
 ten: issueUserName || 'Không rõ', uid: issueUserId || '',
 soLuong: round1((Number(cu?.soLuong) || 0) + sl),
 lanCuoi: new Date().toISOString(), maPhieu: ticketCode,
 },
 });
 });

 // 3. Tạo phiếu xuất (stockIssues — giữ metadata riêng của app mới, mở rộng cho nhiều dự án + người nhận)
 const issueRef = doc(collection(db, 'stockIssues'));
 batch.set(issueRef, {
 issueCode: ticketCode,
 projectId: mainProject,
 projectCodes,
 items: detailsList,
 issuedToUserId: issueUserId || null,
 issuedToName: issueUserName || null,
 // Ghi chú phiếu xuất (thủ công)
 ghiChu: issueNote.trim(),
 createdBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 createdAt: new Date().toISOString()
 });

 // Commit toàn bộ
 await batch.commit();

 // Phiếu nháp đã phát hành → xoá bản nháp
 if (nhapXuatId) {
 try { await deleteDoc(doc(db, 'stockIssues', nhapXuatId)); setNhapXuatId(null); setMaNhapXuat(''); }
 catch (e) { console.warn('Không xoá được phiếu nháp xuất kho:', e); }
 }

 // Đồng bộ issuedQuantity vào phụ kiện dự án (từ app cũ)
 try {
 const syncByProject = new Map<string, { matName: string; matCode: string; qty: number }[]>();
 for (const iItem of issueItems) {
 const itemProject = iItem.projectCode || mainProject;
 if (!itemProject || laMaXuong(itemProject)) continue;
 const mat = materials.find(m => m.id === iItem.materialId);
 if (!mat) continue;
 if (!syncByProject.has(itemProject)) syncByProject.set(itemProject, []);
 syncByProject.get(itemProject)!.push({ matName: mat.name, matCode: mat.code, qty: iItem.quantity });
 }

 for (const [pCode, exports] of syncByProject) {
 const configId = await findProjectConfigId(pCode);
 if (!configId) continue;
 const modulesSnap = await getDocs(collection(db, 'projectConfigs', configId, 'modules'));
 for (const modDoc of modulesSnap.docs) {
 const entry = modDoc.data() as ProjectEntry;
 if (!entry.accessories || !Array.isArray(entry.accessories)) continue;
 let hasChange = false;
 const updatedAccessories = entry.accessories.map(acc => {
 const accNorm = acc.name.trim().toLowerCase();
 const matchExport = exports.find(ex =>
 ex.matName.trim().toLowerCase() === accNorm ||
 (ex.matCode && acc.materialCode && ex.matCode.toUpperCase() === acc.materialCode.toUpperCase())
 );
 if (matchExport) {
 hasChange = true;
 return { ...acc, issuedQuantity: (acc.issuedQuantity || 0) + matchExport.qty };
 }
 return acc;
 });
 if (hasChange) {
 await updateDoc(doc(db, 'projectConfigs', configId, 'modules', modDoc.id), { accessories: updatedAccessories });
 }
 }
 }
 } catch (e) {
 console.error('Lỗi đồng bộ issuedQuantity vào phụ kiện dự án:', e);
 }

 // Log hoạt động chung
 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 userEmail: userProfile?.email || 'admin@vattu.com',
 action: 'Lập phiếu xuất kho',
 details: `Đã hoàn tất xuất kho phiếu ${ticketCode} cho dự án ${projectCodes.join(', ')}. Số lượng các loại vật tư: ${detailsList.length}`,
 projectCode: mainProject,
 timestamp: serverTimestamp()
 });

 triggerFeedback(true, `Phát hành phiếu xuất kho ${ticketCode} hoàn tất. Tồn kho đã trừ tương ứng.`);
 
 // Reset form (theo app cũ)
 xoaTrangPhieuXuat();
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, "Lỗi khi xuất kho: " + err.message);
 } finally {
 setIsSubmitting(false);
 }
 };


 // --- DUYỆT YÊU CẦU XUẤT KHO PHỤ KIỆN (FROM PRODUCTION SQUAD) ---
 /** Các dòng của phiếu có SL duyệt (đã xuất + phiếu này) vượt SL BOM của dự án. */
 function buildOverBomRows(req: any): OverBomRow[] {
  const rows: OverBomRow[] = [];
  const sessionIssuedMap: { [key: string]: number } = {}; // chống trùng dòng cùng mã + dự án trong 1 phiếu
  for (const reqItem of (req.items || [])) {
   const itemName = reqItem.name || reqItem.materialName || '';
   const mat = materials.find(m => m.name.trim().toLowerCase() === String(itemName).trim().toLowerCase());
   const code = (reqItem.materialCode || mat?.code || '').trim().toUpperCase();
   const pCode = (reqItem.projectCode || req.projectCode || req.projectId || '').trim();
       if (!code || !pCode || laMaXuong(pCode)) continue;
   const bomTotal = bomNeededByCodeProject[`${code}||${pCode}`] || 0;
   if (bomTotal <= 0) continue;
   const issuedTotal = round1(getIssuedForProject(code, pCode));
   const sessionQty = sessionIssuedMap[`${code}||${pCode}`] || 0;
   const ticketQty = round1(sessionQty + (reqItem.quantity || 0));
   const wantedTotal = round1(issuedTotal + ticketQty);
   if (wantedTotal > bomTotal) {
    rows.push({
     materialCode: code,
     materialName: itemName,
     projectCode: pCode,
     bomQty: round1(bomTotal),
     issuedQty: issuedTotal,
     requestQty: round1(reqItem.quantity || 0),
     totalQty: wantedTotal,
     overQty: round1(wantedTotal - bomTotal),
    });
    continue;
   }
   sessionIssuedMap[`${code}||${pCode}`] = ticketQty;
  }
  return rows;
 }

 // Danh mục chuẩn hoá tên MỘT lần (không chuẩn hoá lại cho từng dòng)
 const tenVatTuChuanHoa = React.useMemo(
  () => materials.map(m => ({ m, ten: normalizeMaterialName(m.name) })),
  [materials]
 );
 const cacheTimVatTuTheoTen = useRef(new Map<string, Material | undefined>());
 useEffect(() => { cacheTimVatTuTheoTen.current.clear(); }, [materials]);

 // Tìm vật tư của một dòng đề nghị xuất: ưu tiên theo mã, không có mã thì theo tên.
 // Đề nghị lập từ màn Dự án chỉ có tên phụ kiện (có thể lệch dấu/cách viết so với
 // danh mục) nên phải khớp tên không dấu và chứa nhau, tránh ra tồn kho = 0 oan.
 const timVatTuCuaDong = (it: any): Material | undefined => {
 const ma = String(it?.materialCode || '').trim().toUpperCase();
 if (ma) {
 const theoMa = materials.find(m => String(m.code || '').toUpperCase() === ma);
 if (theoMa) return theoMa;
 }
 const ten = String(it?.name || it?.materialName || '').trim();
 if (!ten) return undefined;
 const khoa = ten.toLowerCase();
 if (cacheTimVatTuTheoTen.current.has(khoa)) return cacheTimVatTuTheoTen.current.get(khoa);
 const chuan = normalizeMaterialName(ten);
 let ungVien = chuan ? tenVatTuChuanHoa.filter(x => x.ten && x.ten === chuan) : [];
 if (ungVien.length === 0 && chuan.length >= 3) {
  ungVien = tenVatTuChuanHoa.filter(x => x.ten && (x.ten.includes(chuan) || chuan.includes(x.ten)));
 }
 // Cùng tên khác thương hiệu → chọn bản ghi còn tồn nhiều nhất (kho thật sự có hàng)
 const kq = ungVien.length > 0
  ? [...ungVien].sort((a, b) => (Number(b.m.currentStock) || 0) - (Number(a.m.currentStock) || 0))[0].m
  : undefined;
 cacheTimVatTuTheoTen.current.set(khoa, kq);
 return kq;
 };

 /** BƯỚC 1 — Giám đốc nhà máy duyệt phiếu yêu cầu xuất (chưa trừ kho). Duyệt xong chuyển thủ kho lập phiếu xuất kho. */
 const handleGdDuyetYeuCau = (req: any) => {
  if (!duyetYCX) {
   triggerFeedback(false, 'Chỉ Giám đốc nhà máy (hoặc người được giao trong ma trận phê duyệt) được duyệt phiếu yêu cầu xuất.');
   return;
  }
  const thieu = (req.items || []).filter((it: any) => { const m = timVatTuCuaDong(it); return !m || (Number(m.currentStock) || 0) < (Number(it.quantity) || 0); }).map((it: any) => it.name || it.materialName);
  const vuot = buildOverBomRows(req);
  const ten = userProfile?.ten_that || userProfile?.displayName || 'Giám đốc nhà máy';
  showConfirm({
   title: 'Giám đốc nhà máy duyệt phiếu yêu cầu xuất',
   message: `Duyệt yêu cầu xuất ${(req.items || []).length} dòng vật tư cho ${req.projectCode || req.projectName || 'dự án'}${req.createdByName ? ` (đề nghị của ${req.createdByName})` : ''}?${vuot.length ? ` Phiếu VƯỢT BOM ${vuot.length} dòng — duyệt là đồng ý xuất vượt.` : ''}${thieu.length ? ` Lưu ý: kho hiện thiếu ${thieu.join(', ')} — thủ kho chỉ lập phiếu xuất được khi đủ tồn.` : ''} Duyệt xong chuyển thủ kho lập phiếu xuất kho.`,
   onConfirm: async () => {
    try {
     await updateDoc(doc(db, collCuaDeNghi(req), req.id), {
      status: 'cho_xuat', gdDuyetBoi: ten, gdDuyetLuc: new Date().toISOString(),
      ...(vuot.length ? { gdDuyetVuotBom: true } : {}),
     });
     await addDoc(collection(db, 'notifications'), {
      title: 'Phiếu yêu cầu xuất đã duyệt · Thủ kho lập phiếu xuất kho',
      content: `${ten} (Giám đốc nhà máy) đã duyệt yêu cầu xuất ${(req.items || []).length} loại vật tư cho ${req.projectCode || ''}${req.createdByName ? ` của ${req.createdByName}` : ''}. Bấm để mở tab Yêu cầu xuất và lập phiếu xuất kho.`,
      type: 'export_request', createdAt: serverTimestamp(), targetUsers: [], readBy: [],
      targetRoles: VAI_TRO_NHAN_YEU_CAU_XUAT, linkTo: 'inventory?tab=requests',
      refCollection: collCuaDeNghi(req), refId: req.id,
     }).catch(() => {});
     triggerFeedback(true, `Đã duyệt phiếu yêu cầu xuất ${req.projectCode || ''} — chuyển thủ kho lập phiếu xuất kho.`);
    } catch (e: any) {
     console.error('Lỗi duyệt phiếu yêu cầu xuất:', e);
     triggerFeedback(false, `Không duyệt được phiếu: ${e?.message || e}`);
    }
   },
  });
 };

 /** BƯỚC 2 — Thủ kho lập phiếu xuất kho cho phiếu yêu cầu đã được Giám đốc nhà máy duyệt (trừ tồn, sinh PX) */
 const handleApproveStockRequest = async (req: any, opts?: { forceOverBom?: boolean; daXacNhan?: boolean }) => {
 if (!isKeeper) {
 triggerFeedback(false, "Chỉ thủ kho được lập phiếu xuất kho!");
 return;
 }
 if (req.status !== 'cho_xuat') {
 triggerFeedback(false, 'Phiếu yêu cầu chưa được Giám đốc nhà máy duyệt — chưa lập phiếu xuất kho được.');
 return;
 }
 if (isSubmitting) return;

 // Kiểm tra tồn kho trước khi duyệt
 const insufficientList: string[] = [];
 for (const reqItem of req.items) {
 const itemName = reqItem.name || reqItem.materialName;
 const mat = timVatTuCuaDong(reqItem);
 if (!mat || mat.currentStock < reqItem.quantity) {
 insufficientList.push(itemName);
 }
 } if (insufficientList.length > 0) {
  triggerFeedback(false, `Không thể duyệt xuất! Kho tổng thiếu các vật tư: ${insufficientList.join(', ')}. Xin kiểm kho hoặc bổ sung hàng trước.`);
  return;
 }

 // KHOÁ VẬT TƯ BOM: duyệt xuất — dự án khác (không chủ BOM) không được dùng phần đã chừa cho BOM
 const lockOverList: string[] = [];
 for (const reqItem of req.items) {
  const itemName = reqItem.name || reqItem.materialName;
  const mat = timVatTuCuaDong(reqItem);
  if (!mat || !isMatLocked(mat)) continue;
  const code = (reqItem.materialCode || mat.code || '').trim().toUpperCase();
  const pCode = (reqItem.projectCode || req.projectCode || req.projectId || '').trim();
  const isOwner = pCode && !laMaXuong(pCode) && (bomLockByCode[code]?.projects[pCode] || 0) > 0;
  if (isOwner) continue;
  // Kế hoạch đã cho dùng phần giữ cho dự án khác (kèm ĐNVT bù) — không chặn khoá BOM
  if (req.boPhanLap === 'ke_hoach') continue;
  const avail = getMatAvailableForOthers(mat);
  if (round1(reqItem.quantity || 0) > avail) {
   lockOverList.push(`${itemName} — dự án ${pCode || '?'}: yêu cầu ${fmt1(reqItem.quantity)} > khả dụng ${fmt1(avail)} (đã chừa ${fmt1(getMatLockedReserve(mat.code))} cho BOM)`);
  }
 }
 if (lockOverList.length > 0) {
  triggerFeedback(false, `Không thể duyệt xuất — các vật tư đã KHOÁ theo BOM, dự án khác không được dùng phần đã chừa: ${lockOverList.join('; ')}`);
  return;
 }

 // VƯỢT BOM: SL duyệt (đã xuất + SL phiếu này) vượt SL BOM của dự án → KHÔNG chặn nữa.
 // Lần đầu bấm duyệt sẽ mở bảng thông báo chi tiết; Thủ kho bấm xác nhận mới duyệt thật
 // và phiếu được đánh dấu "Vượt BOM" để lọc về sau.
 const overBomRows = buildOverBomRows(req);
 // Giám đốc nhà máy đã duyệt vượt BOM ở bước 1 → không hỏi lại
 if (overBomRows.length > 0 && !opts?.forceOverBom && !req.gdDuyetVuotBom) {
  setOverBomConfirm({ req, rows: overBomRows });
  return;
 }
 const isOverBom = overBomRows.length > 0;

 // Hộp xác nhận trong trang (hộp confirm của trình duyệt bị chặn ở khung nhúng → nút như không bấm được)
 if (!isOverBom && !opts?.daXacNhan) {
  const tongDong = (req.items || []).length;
  showConfirm({
   title: 'Lập phiếu xuất kho',
   message: `Lập phiếu xuất kho ${tongDong} dòng vật tư cho ${req.projectCode || req.projectName || 'dự án'}${req.createdByName ? ` (đề nghị của ${req.createdByName})` : ''}${req.gdDuyetBoi ? `, Giám đốc nhà máy ${req.gdDuyetBoi} đã duyệt` : ''}? Hệ thống trừ tồn kho trung tâm.`,
   onConfirm: () => { handleApproveStockRequest(req, { ...opts, daXacNhan: true }); },
  });
  return;
 }

 setIsSubmitting(true);
 try {
 const batch = writeBatch(db);
 const accProjectUpdates: { moduleId: string; data: Record<string, any>; projectCode?: string }[] = [];
 const ticketCode = generateTicketCode('PX');
 const invoiceItems: any[] = [];
 const transList: any[] = [];

 // Tồn chạy theo vật tư: nhiều dòng cùng vật tư (khác dự án) — dòng sau tính trên tồn đã trừ của dòng trước
 const runningStock = new Map<string, number>();

 // 1. Duyệt trừ tồn kho kh_inventory và tạo transactions
 for (const reqItem of req.items) {
 const mat = timVatTuCuaDong(reqItem)!;
 const stockBefore = runningStock.has(mat.id!) ? runningStock.get(mat.id!)! : round1(mat.currentStock);
 const stockAfter = Math.max(0, round1(stockBefore - reqItem.quantity));
 runningStock.set(mat.id!, stockAfter);

 batch.update(doc(db, khoCuaVatTu(mat), mat.id!), {
 currentStock: stockAfter
 });

 invoiceItems.push({
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 quantity: round1(reqItem.quantity),
 unit: mat.unit,
 note: String((reqItem as any).note || '').trim()
 });

 transList.push({
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 unit: mat.unit,
 type: 'EXPORT_REQUEST',
 loaiKho: loaiKhoCua(mat) || null,
 maThuongHieu: (mat as any).maThuongHieu || reqItem.maThuongHieu || '',
 brand: mat.brand || reqItem.brand || '',
 ticketCode,
 deNghiXuatId: req.id,
 quantity: round1(reqItem.quantity),
 stockBefore,
 stockAfter,
 // Ghi chú vật tư: chỉ nhận ghi chú thủ công từ dòng yêu cầu — không tự sinh
 note: String((reqItem as any).note || '').trim(),
 projectId: reqItem.projectCode || req.projectCode || req.projectId,
 issuedToUserId: req.issuedToUserId || req.createdByUserId || null,
 issuedToName: req.issuedToName || req.createdByName || null,
 createdBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 createdByEmail: userProfile?.email || 'admin@vattu.com',
 createdAt: new Date().toISOString()
 });
 }

 // 2. Tạo phiếu xuất chứng từ
 const issueRef = doc(collection(db, 'stockIssues'));
 batch.set(issueRef, {
 issueCode: ticketCode,
 projectId: req.projectCode || req.projectId,
 items: invoiceItems,
 ...(isOverBom ? { overBom: true } : {}),
 createdBy: userProfile?.displayName || userProfile?.ten_that || 'Thủ kho',
 createdAt: new Date().toISOString()
 });

 // CCDC duyệt qua đề nghị xuất: ghi người đang giữ là người đề nghị
 const nguoiNhanDN = khoaNguoiNhan(req.issuedToUserId || req.createdByUid, req.issuedToName || req.createdByName);
 const capPhatDN = new Map<string, number>();
 transList.forEach(tx => {
 const m = materials.find(x => x.id === tx.materialId);
 if (m && loaiKhoCua(m) === 'ccdc') capPhatDN.set(m.id!, round1((capPhatDN.get(m.id!) || 0) + (Number(tx.quantity) || 0)));
 });
 capPhatDN.forEach((sl, matId) => {
 const m = materials.find(x => x.id === matId)!;
 const cu = m.dangCapPhat?.[nguoiNhanDN];
 batch.update(doc(db, khoCuaVatTu(m), matId), {
 [`dangCapPhat.${nguoiNhanDN}`]: {
 ten: req.issuedToName || req.createdByName || 'Không rõ', uid: req.issuedToUserId || req.createdByUid || '',
 soLuong: round1((Number(cu?.soLuong) || 0) + sl), lanCuoi: new Date().toISOString(), maPhieu: ticketCode,
 },
 });
 });

 // 3. Thêm transactions
 transList.forEach(tx => {
 const txRef = doc(collection(db, 'stockTransactions'));
 batch.set(txRef, tx);
 });

 // 4. Đồng bộ cập nhật trạng thái kh_exportproposals
 // Phiếu duyệt vượt BOM được ghi chú + gắn cờ để lọc lại về sau (bộ lọc "Vượt BOM")
 const overBomNote = isOverBom
  ? `[Vượt BOM] ${overBomRows.length} dòng vượt SL BOM — ${overBomRows.map(r => `${maVatTuHienThi(r.materialCode)}/${r.projectCode} +${fmt1(r.overQty)}`).join('; ')}`
  : '';
 batch.update(doc(db, collCuaDeNghi(req), req.id), {
 status: 'approved',
 maPhieuXuat: ticketCode,
 approvedBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 approvedAt: new Date().toISOString(),
 ...(isOverBom ? {
  overBom: true,
  overBomBy: userProfile?.displayName || userProfile?.ten_that || 'Thủ kho',
 overBomAt: new Date().toISOString(),
  overBomItems: overBomRows,
  overBomNote,
  notes: [req.notes, overBomNote].filter(Boolean).join('\n')
 } : {})
 });

 // 5. Tìm các module dự án trong projects để phân phối số lượng đã xuất lắp đặt
 // Gom items theo projectCode để sync đúng module từng dự án
 try {
  const itemsByProject = new Map<string, any[]>();
  for (const reqItem of req.items) {
   const pCode = reqItem.projectCode || req.projectCode || req.projectId;
   if (!pCode) continue;
   if (!itemsByProject.has(pCode)) itemsByProject.set(pCode, []);
   itemsByProject.get(pCode)!.push(reqItem);
  }

  for (const [pCode, pItems] of itemsByProject) {
   const projQuery = collection(db, 'projectConfigs', pCode, 'modules');
   const projSnap = await getDocs(projQuery);
   for (const projDoc of projSnap.docs) {
    const entry = projDoc.data() as ProjectEntry;
    const currentAccessories = entry.accessories || [];
    let hasChange = false;

    const updatedAccessories = currentAccessories.map(acc => {
     const matchReqItem = pItems.find((ri: any) => (ri.name || ri.materialName).trim().toLowerCase() === acc.name.trim().toLowerCase());
     if (matchReqItem) {
      const prevIssued = acc.issuedQuantity || 0;
      const newIssued = prevIssued + matchReqItem.quantity;
      hasChange = true;
      return {
       ...acc,
       issuedQuantity: newIssued,
       status: newIssued >= (acc.quantity || 0) ? 'Xuất kho lắp ráp' : 'Đang xử lý xuất hàng'
      };
     }
     return acc;
    });

    if (hasChange) {
     accProjectUpdates.push({ moduleId: projDoc.id, data: { accessories: updatedAccessories, updatedAt: serverTimestamp() }, projectCode: pCode });
    }
   }
  }
 } catch (e) {
 console.error("Lỗi đồng bộ phân phối accessories dự án:", e);
 }

 await batch.commit();
 if (accProjectUpdates.length > 0) {
 await batchUpdateProjectModules(accProjectUpdates);
 }

 // Log hoạt động chung
 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.displayName || 'Thủ kho',
 userEmail: userProfile?.email || 'admin@vattu.com',
 action: 'Duyệt yêu cầu phụ kiện',
 details: `Đã phê duyệt và xuất kho ${ticketCode} cho yêu cầu phụ kiện của ${req.createdByName || req.requestedBy} lắp ráp tại dự án ${req.projectCode || req.projectId}`,
 projectCode: req.projectCode || req.projectId,
 timestamp: serverTimestamp()
 });

 // Đề nghị của Kế hoạch: cập nhật phiếu xin cấp của công trường; dòng dùng phần giữ cho dự án khác → lập ĐNVT bù
 let soBu: string[] = [];
 try {
  const nguoiKho = userProfile?.ten_that || userProfile?.displayName || 'Thủ kho';
  if (req.tuDNCCId) await capNhatPhieuCapSauKho(req, 'approved', nguoiKho, '', ticketCode);
  if ((req.items || []).some((it: any) => (it.dungPhanGiu || []).length)) {
   soBu = await taoDeNghiBuLai(req, ticketCode);
   await updateDoc(doc(db, collCuaDeNghi(req), req.id), { buLai: soBu, maPhieuXuat: ticketCode });
  } else if (req.tuDNCCId) await updateDoc(doc(db, collCuaDeNghi(req), req.id), { maPhieuXuat: ticketCode });
 } catch (e) { console.error('Lỗi cập nhật phiếu Kế hoạch / ĐNVT bù:', e); }
 triggerFeedback(true, `Đã lập phiếu xuất kho ${ticketCode}${isOverBom ? ` — phiếu được đánh dấu VƯỢT BOM (${overBomRows.length} dòng)` : ''}${soBu.length ? ` — đã lập ĐNVT bù ${soBu.join(', ')}` : ''}`);
  if (isOverBom) setOverBomConfirm(null);
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, "Lỗi phê duyệt: " + err.message);
 } finally {
 setIsSubmitting(false);
 }
 };

 // Thủ kho bấm xác nhận trong bảng thông báo vượt BOM → duyệt thật (đã có cờ forceOverBom)
 const handleConfirmOverBomApprove = async () => {
  if (!overBomConfirm || overBomLoading) return;
  const targetReq = overBomConfirm.req;
  setOverBomLoading(true);
  try {
   await handleApproveStockRequest(targetReq, { forceOverBom: true });
  } finally {
   setOverBomLoading(false);
   setOverBomConfirm(null);
  }
 };

 const handleRejectStockRequest = (req: any) => {
 // Giám đốc nhà máy từ chối phiếu chờ duyệt; thủ kho từ chối phiếu đã duyệt nhưng không xuất được
 if (!(req.status === 'pending' ? duyetYCX : isKeeper)) return;
 setLyDoTuChoiReq('');
 setTuChoiReq(req);
 };
 const thucHienTuChoiReq = async (req: any, notes: string) => {
 setTuChoiReq(null);

 try {
 await updateDoc(doc(db, collCuaDeNghi(req), req.id), {
 status: 'rejected',
 rejectReason: notes.trim() || 'Thủ kho từ chối cung cấp',
 approvedBy: userProfile?.ten_that || userProfile?.displayName || 'Thủ kho',
 approvedAt: new Date().toISOString()
 });
 if (req.tuDNCCId) await capNhatPhieuCapSauKho(req, 'rejected', userProfile?.ten_that || userProfile?.displayName || 'Thủ kho', notes.trim() || 'Thủ kho từ chối cung cấp').catch(e => console.error(e));

 triggerFeedback(true, "Đã từ chối phiếu yêu cầu.");
 } catch (err: any) {
 alert("Lỗi: " + err.message);
 }
 };

 // --- THAO TÁC KIỂM KÊ KHO HÀNG ---
 const handleConfirmStockTake = async (e: React.FormEvent) => {
 e.preventDefault();
 if (!isKeeper) return;

 if (!selectedStockTakeMatId) {
 alert("Vui lòng lựa chọn vật tư đối chiếu!");
 return;
 }

 const mat = materials.find(m => m.id === selectedStockTakeMatId);
 if (!mat) return;

 const stockBefore = mat.currentStock || 0;
 const stockAfter = Number(actualStockInput) || 0;
 const diff = stockAfter - stockBefore;

 if (diff === 0) {
 alert("Số lượng kiểm thực tế bằng số tồn hiện hành trên máy! Không thấy có sự chênh lệch cần điều chỉnh.");
 return;
 }

 if (!confirm(`Xác nhận ĐIỀU CHỈNH KHO vật tư "${mat.name}"?\n- Tồn máy tính: ${stockBefore} ${mat.unit}\n- Tồn thực tế: ${stockAfter} ${mat.unit}\n- Lượng điều chỉnh: ${diff > 0 ? '+' : ''}${diff} ${mat.unit}`)) {
 return;
 }

 setIsSubmitting(true);
 try {
 const batch = writeBatch(db);

 // 1. Cập nhật số tồn về tồn thực tế (ghi về đúng collection của vật tư)
 batch.update(doc(db, khoCuaVatTu(mat), mat.id!), {
 currentStock: stockAfter
 });

 // 2. Ghi biến động loại STOCK_TAKE
 const txRef = doc(collection(db, 'stockTransactions'));
 batch.set(txRef, {
 materialId: mat.id,
 materialName: mat.name,
 materialCode: mat.code,
 unit: mat.unit,
 type: 'STOCK_TAKE',
 quantity: diff,
 stockBefore,
 stockAfter,
 // Ghi chú thủ công của ô kiểm kê — chỉ lưu đúng nội dung người dùng nhập
 note: stockTakeNote.trim(),
 createdBy: userProfile?.displayName || userProfile?.ten_that || 'Thủ kho',
 createdByEmail: userProfile?.email || 'admin@vattu.com',
 createdAt: new Date().toISOString()
 });

 await batch.commit();

 // Log hoạt động chung
 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.displayName || 'Thủ kho',
 userEmail: userProfile?.email || 'admin@vattu.com',
 action: 'Kiểm kê và cân đối kho',
 details: `Cân đối kho hàng cho mã ${maHienThiCuaVatTu(mat)} - ${mat.name}. Cập nhật từ ${stockBefore} sang tồn thực tế ${stockAfter} ${mat.unit}.`,
 projectCode: 'KHO_VATTU',
 timestamp: serverTimestamp()
 });

 triggerFeedback(true, `Điều chỉnh cân đối vật tư "${mat.name}" về đúng ${stockAfter} ${mat.unit} thành công!`);
 
 // Reset
 setSelectedStockTakeMatId('');
 setActualStockInput(0);
 setStockTakeNote('');
 } catch (err: any) {
 console.error(err);
 triggerFeedback(false, "Có lỗi xảy ra: " + err.message);
 } finally {
 setIsSubmitting(false);
 }
 };

 // --- ĐỐI CHIẾU KHO BẰNG EXCEL (tab Kiểm kê › Đối chiếu) ---

 /** Danh sách vật tư theo bộ lọc nhóm + tên/mã (dùng chung cho bảng hiển thị & xuất Excel). */
 const vatTuDoiChieu = React.useMemo(
  () => locVatTuDoiChieu(materials, {
   nhom: reconcileCategoryFilter === 'all' ? '' : reconcileCategoryFilter,
   tuKhoa: reconcileSearch,
  }),
  [materials, reconcileCategoryFilter, reconcileSearch]
 );

 // Về trang 1 khi đổi bộ lọc
 useEffect(() => { setReconcilePage(1); }, [reconcileCategoryFilter, reconcileSearch]);

 // Phân trang bảng vật tư đối chiếu (20 dòng/trang — như bảng Vật tư trung tâm)
 const RECONCILE_PAGE_SIZE = 20;
 const reconcilePageCount = Math.max(1, Math.ceil(vatTuDoiChieu.length / RECONCILE_PAGE_SIZE));
 const currentReconcilePage = Math.min(reconcilePage, reconcilePageCount);
 const paginatedDoiChieu = vatTuDoiChieu.slice(
  (currentReconcilePage - 1) * RECONCILE_PAGE_SIZE,
  currentReconcilePage * RECONCILE_PAGE_SIZE
 );

 // Lịch sử biến động do kiểm kê / đối chiếu sinh ra (mới nhất trước)
 const lichSuDoiChieu = React.useMemo(
  () => sapXepMoiNhat(transactions.filter(t => t.type === 'STOCK_TAKE')).slice(0, 20),
  [transactions]
 );

 /** Xuất Excel đúng danh sách vật tư SAU KHI LỌC để thủ kho mang đi kiểm thực tế. */
 const handleXuatExcelDoiChieu = () => {
  const rows = taoDongXuatDoiChieu(vatTuDoiChieu);
  if (rows.length === 0) {
   triggerFeedback(false, 'Không có vật tư nào khớp bộ lọc để xuất Excel.');
   return;
  }
  try {
   const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [
     COT_DOI_CHIEU.stt, COT_DOI_CHIEU.ma, COT_DOI_CHIEU.ten, COT_DOI_CHIEU.nhom,
     COT_DOI_CHIEU.dvt, COT_DOI_CHIEU.tonMayTinh, COT_DOI_CHIEU.tonKiem, COT_DOI_CHIEU.ghiChu,
    ],
   });
   worksheet['!cols'] = DO_RONG_COT_DOI_CHIEU;
   const workbook = XLSX.utils.book_new();
   XLSX.utils.book_append_sheet(workbook, worksheet, 'DOI CHIEU KHO');
   const loc = reconcileCategoryFilter === 'all' ? 'TatCaNhom' : reconcileCategoryFilter;
   XLSX.writeFile(workbook, `Doi_Chieu_Kho_${loc}_${new Date().toISOString().split('T')[0]}.xlsx`);
   triggerFeedback(true, `Đã xuất ${rows.length} vật tư ra file Excel đối chiếu. Điền cột "${COT_DOI_CHIEU.tonKiem}" rồi nhập lại để rà soát chênh lệch.`);
  } catch (e: any) {
   console.error('Lỗi xuất Excel đối chiếu:', e);
   triggerFeedback(false, `Lỗi xuất file Excel đối chiếu: ${e.message || String(e)}`);
  }
 };

 /** Nhập file Excel đã chỉnh sửa → đối chiếu chênh lệch (chưa ghi tồn). */
 const handleChonFileDoiChieu = (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  if (!file) return;
  setReconcileFileName(file.name);
 const reader = new FileReader();
 reader.onload = (evt) => {
  try {
   const buf = evt.target?.result as ArrayBuffer;
   const workbook = XLSX.read(new Uint8Array(buf), { type: 'array' });
   const sheetName = workbook.SheetNames[0];
   const worksheet = workbook.Sheets[sheetName];
   const rawData = XLSX.utils.sheet_to_json(worksheet) as any[];
   const parsed = docDongDoiChieuTuExcel(rawData);
    const kq = tinhDoiChieu(materials, parsed);
    setKetQuaDoiChieu(kq);
    triggerFeedback(
     true,
     `Đã đối chiếu ${kq.tongHop.soDongExcel} dòng: ${kq.tongHop.soThayDoi} vật tư lệch tồn (${kq.tongHop.thua} thừa, ${kq.tongHop.thieu} thiếu). Rà soát rồi bấm xác nhận.`
    );
   } catch (err: any) {
    setKetQuaDoiChieu(null);
    triggerFeedback(false, 'Lỗi đọc file đối chiếu: ' + (err.message || String(err)));
   }
  };
  reader.onerror = () => {
   setKetQuaDoiChieu(null);
   triggerFeedback(false, 'Không đọc được file Excel vừa chọn.');
  };
  reader.readAsArrayBuffer(file);
  e.target.value = ''; // cho phép chọn lại đúng file đó ở lần sau
 };

 /** Hủy kết quả đọc file, không ghi gì vào kho. */
 const handleHuyKetQuaDoiChieu = () => {
  setKetQuaDoiChieu(null);
  setReconcileFileName('');
  setDoiChieuNote('');
 };

 /**
  * Xác nhận đối chiếu: ghi tồn thực tế cho các vật tư lệch + sinh lịch sử biến động
  * (kh_stockTransactions type STOCK_TAKE) và log hoạt động.
  */
 const handleXacNhanDoiChieu = async () => {
  if (!isKeeper || !ketQuaDoiChieu) return;
  const rows = dongCanDieuChinh(ketQuaDoiChieu);
  if (rows.length === 0) {
   triggerFeedback(false, 'Không có vật tư nào lệch tồn để điều chỉnh.');
   return;
  }
  if (!confirm(`Xác nhận ĐIỀU CHỈNH TỒN KHO cho ${rows.length} vật tư theo file đối chiếu?\nThao tác này ghi tồn mới và lưu lịch sử biến động.`)) {
   return;
  }

  setDangGhiDoiChieu(true);
  try {
   const nguoiThucHien = userProfile?.displayName || userProfile?.ten_that || 'Thủ kho';
   const emailThucHien = userProfile?.email || 'admin@vattu.com';
   const thoiDiem = new Date().toISOString();
   const soLuong = rows.length;

   // Firestore giới hạn 500 thao tác / batch → chia lô 200 dòng (1 dòng = 2 thao tác).
   for (let i = 0; i < soLuong; i += 200) {
    const lo = rows.slice(i, i + 200);
    const batch = writeBatch(db);
    lo.forEach(row => {
     batch.update(doc(db, khoCuaVatTu({ nguonKho: row.nguonKho }), row.materialId!), {
      currentStock: row.stockAfter,
     });
     const txRef = doc(collection(db, 'stockTransactions'));
     batch.set(txRef, {
      materialId: row.materialId,
      materialName: row.name,
      materialCode: row.code,
      unit: row.unit,
      type: 'STOCK_TAKE',
      quantity: row.diff,
      stockBefore: row.stockBefore,
      stockAfter: row.stockAfter,
      // Ghi chú thủ công: ghi chú dòng (từ Excel) hoặc ghi chú phiếu đối chiếu
      note: [row.note.trim(), doiChieuNote.trim()].filter(Boolean).join(' — '),
      createdBy: nguoiThucHien,
      createdByEmail: emailThucHien,
      createdAt: thoiDiem,
     });
    });
    await batch.commit();
   }

   await addDoc(collection(db, 'activities'), {
    userId: userProfile?.uid || 'system',
    userName: nguoiThucHien,
    userEmail: emailThucHien,
    action: 'Đối chiếu kho bằng Excel',
    details: `Đối chiếu ${ketQuaDoiChieu.tongHop.soDongExcel} dòng từ file ${reconcileFileName || '(không tên)'}: điều chỉnh ${soLuong} vật tư (thừa ${ketQuaDoiChieu.tongHop.tongThua}, thiếu ${ketQuaDoiChieu.tongHop.tongThieu}).`,
    projectCode: 'KHO_VATTU',
    timestamp: serverTimestamp(),
   });

   triggerFeedback(true, `Đã ghi điều chỉnh ${soLuong} vật tư và lưu lịch sử biến động (${ketQuaDoiChieu.tongHop.thua} thừa, ${ketQuaDoiChieu.tongHop.thieu} thiếu).`);
   handleHuyKetQuaDoiChieu();
  } catch (err: any) {
   console.error('Lỗi ghi đối chiếu kho:', err);
   triggerFeedback(false, 'Lỗi ghi điều chỉnh đối chiếu: ' + (err.message || String(err)));
  } finally {
   setDangGhiDoiChieu(false);
  }
 };

 /** Xóa vĩnh viễn một vật tư khỏi danh mục kho (tab Kiểm kê › Xóa vật tư — port từ app cũ). */
 const handleXoaVatTuKho = async (mat: Material) => {
  if (!isKeeper || !mat?.id) return;
  if (!confirm(`Xác nhận XÓA VĨNH VIỄN vật tư "${mat.name}" (${maHienThiCuaVatTu(mat)})? Thao tác không thể hoàn tác.`)) return;
  try {
   await deleteDoc(doc(db, khoCuaVatTu(mat), mat.id));
   await addDoc(collection(db, 'activities'), {
    userId: userProfile?.uid || 'system',
    userName: userProfile?.displayName || userProfile?.ten_that || 'Thủ kho',
    userEmail: userProfile?.email || '',
    action: 'Xóa vật tư kho',
    details: `Đã xóa vật tư ${maHienThiCuaVatTu(mat)} - ${mat.name} (tồn: ${fmt1(mat.currentStock)} ${mat.unit}) khỏi ${khoCuaVatTu(mat)}`,
    projectCode: 'KHO_VATTU',
    timestamp: serverTimestamp(),
   });
   triggerFeedback(true, `Đã xóa vật tư "${mat.name}" thành công.`);
   setDeleteMatId('');
  } catch (err: any) {
   console.error('Lỗi xóa vật tư:', err);
   triggerFeedback(false, 'Lỗi xóa vật tư: ' + (err.message || String(err)));
  }
 };

 // --- IMPORT DANH MỤC VẬT TƯ EXCEL TRỰC TIẾP ---
 const handleExcelImportSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
 const file = e.target.files?.[0];
 if (file) {
 setExcelImportFile(file);
 setExcelImportResult(null);
 }
 };

 const runExcelWarehouseImport = async () => {
 if (!excelImportFile) return;
 setIsSubmitting(true);
 setExcelImportResult(null);

 const reader = new FileReader();
 reader.onload = async (evt) => {
 try {
 const bstr = evt.target?.result;
 const workbook = XLSX.read(bstr, { type: 'binary' });
 const sheetName = workbook.SheetNames[0];
 const worksheet = workbook.Sheets[sheetName];
 const rawData = XLSX.utils.sheet_to_json(worksheet) as any[];

 if (!rawData || rawData.length === 0) {
 throw new Error("Tệp Excel trống không có dòng dữ liệu!");
 }

 let success = 0;
 let fail = 0;
 const errors: string[] = [];

 // Chuẩn hoá mã để khớp: bỏ khoảng trắng, không phân biệt hoa thường
 const chuanMa = (x: any) => String(x ?? '').trim().toUpperCase();
 const theMa = new Map<string, Material>();
 materials.forEach(m => {
 [m.code, (m as any).maMoi, (m as any).maCu, maHienThiCuaVatTu(m)].forEach(x => {
  const k = chuanMa(x);
  if (k && !theMa.has(k)) theMa.set(k, m);
 });
 });

 // Đọc ô theo tên cột (không phân biệt hoa thường / khoảng trắng thừa)
 const docCot = (row: any, dsTen: string[]) => {
  for (const k of Object.keys(row)) {
   const ten = String(k).trim().toLowerCase();
   if (dsTen.includes(ten)) return String(row[k] ?? '').trim();
  }
  return '';
 };

 for (let i = 0; i < rawData.length; i++) {
 const row = rawData[i];
 const rowNum = i + 2;

 const maRaw = docCot(row, ['mã vật tư', 'ma vat tu', 'mã vt', 'code']);
 // Bỏ đoạn "Không áp dụng" / "Phổ thông" trong tên (không giúp phân biệt vật tư)
 const tenMoi = lamSachTenVatTu(docCot(row, ['tên vật tư', 'ten vat tu', 'tên mới', 'tên vật tư mới', 'materialname']));
 const nhomMoi = docCot(row, ['nhóm vật tư', 'nhom vat tu', 'nhóm', 'nhóm mới', 'category']);

 if (!maRaw) {
  fail++;
  errors.push(`Dòng ${rowNum}: Thiếu Mã vật tư.`);
  continue;
 }
 const mat = theMa.get(chuanMa(maRaw));
 if (!mat || !mat.id) {
  fail++;
  errors.push(`Dòng ${rowNum}: Không tìm thấy mã vật tư "${maRaw}" trong kho.`);
  continue;
 }
 if (!tenMoi && !nhomMoi) {
  fail++;
  errors.push(`Dòng ${rowNum} (${maRaw}): Không có Tên vật tư hay Nhóm vật tư để cập nhật.`);
  continue;
 }

 try {
  const kho = khoCuaVatTu(mat);
  const tenCu = String(mat.name || '').trim();
  const nhomCu = String(mat.category || '').trim();
  const doiTen = !!tenMoi && tenMoi !== tenCu;
  const doiNhom = !!nhomMoi && nhomMoi !== nhomCu;

  if (doiTen) {
   await updateDoc(doc(db, kho, mat.id), { name: tenMoi });
   let soBanDanhMuc = 0;
   try {
    soBanDanhMuc = await syncMaterialCatalogName(
     [mat.code, (mat as any).maMoi, maHienThiCuaVatTu(mat)],
     tenMoi,
     { kho, id: mat.id },
    );
   } catch (err) {
    console.warn('[ĐỒNG BỘ EXCEL] Không đồng bộ được danh mục song sinh:', err);
   }
   const synced = await syncMaterialNameToDocuments({ id: mat.id, code: mat.code }, tenMoi);
   console.log(`[ĐỒNG BỘ EXCEL] ${maRaw}: đổi tên "${tenCu}" → "${tenMoi}" (${synced.transactions} giao dịch, ${synced.tickets} phiếu, ${soBanDanhMuc} bản danh mục).`);
   mat.name = tenMoi;
  }
  if (doiNhom) {
   // Mã nhóm chuẩn lấy theo tên vật tư (VD "VCN MDF…" → VCN), không theo nhóm cũ
   const maNhomChuan = maNhomChuanCuaVatTu({ name: mat.name, code: mat.code, maNhom: (mat as any).maNhom });
   const patchNhom: Record<string, any> = { category: nhomMoi };
   if (maNhomChuan) patchNhom.maNhom = maNhomChuan;
   await updateDoc(doc(db, kho, mat.id), patchNhom);
   // Đồng bộ nhóm (category + maNhom) sang các bản danh mục song sinh, giống cách đồng bộ tên
   try {
    await syncMaterialCatalogGroup(
     [mat.code, (mat as any).maMoi, (mat as any).maCu, maHienThiCuaVatTu(mat)],
     { category: nhomMoi, maNhom: maNhomChuan },
     { kho, id: mat.id },
    );
   } catch (err) {
    console.warn('[ĐỒNG BỘ EXCEL] Không đồng bộ được nhóm sang danh mục song sinh:', err);
   }
   mat.category = nhomMoi;
   (mat as any).maNhom = maNhomChuan;
  }
  success++;
 } catch (err: any) {
  fail++;
  errors.push(`Dòng ${rowNum} (${maRaw}): ${err?.message || String(err)}`);
 }
 }

 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.displayName || userProfile?.ten_that || 'Thủ kho',
 userEmail: userProfile?.email || 'admin@vattu.com',
 action: 'Đồng bộ tên / nhóm vật tư từ Excel',
 details: `Đồng bộ tệp "${excelImportFile.name}" theo Mã vật tư: cập nhật Tên / Nhóm vật tư ${success} dòng, lỗi ${fail} dòng. Không thay đổi số lượng tồn kho.`,
 projectCode: 'KHO_VATTU',
 timestamp: serverTimestamp()
 });

 // Chỉ cập nhật Tên và Nhóm vật tư: không ghi currentStock, không sinh giao dịch kho.
 setExcelImportResult({
 total: rawData.length,
 success,
 fail,
 errors
 });

 triggerFeedback(true, `Đã đồng bộ tên / nhóm vật tư từ tệp Excel (không thay đổi số lượng tồn kho)!`);
 setExcelImportFile(null);
 if (excelFileInputRef.current) excelFileInputRef.current.value = '';
 } catch (e: any) {
 alert("Lỗi đọc Excel: " + e.message);
 } finally {
 setIsSubmitting(false);
 }
 };
 reader.readAsBinaryString(excelImportFile);
 };

 // --- DỮ LIỆU ĐO ĐẠC VÀ LỌC ---
 // --- TÍNH TOÁN BẢNG BOM VÀ LỌC LƯỢNG THIẾU ĐỦ ---
 // ─── NHÓM PHIẾU: XEM / ĐIỀU CHỈNH / HOÀN TÁC PHIẾU XUẤT NHẬP (bản cũ) ───
 // Mở modal điều chỉnh phiếu.
 // NẠP LẠI toàn bộ giao dịch của phiếu từ Firestore, KHÔNG dùng g.items:
 // g.items đến từ receiptGroups ← filteredTransactions (đã qua bộ lọc tìm kiếm),
 // thiếu dòng thì delta tồn kho sẽ sai khi lưu.
 const openEditTicket = async (g: ReceiptGroup) => {
  if (!isKeeper) return;
  let items: StockTransaction[] = g.items;
  try {
   // Phiếu có thể nằm ở kh_stockTransactions (bản 1116) hoặc stockTransactions → đọc gộp.
   const snaps = await Promise.all(COLL_SO_KHO.map(async c => {
    const s = await getDocs(query(collection(db, c), where('ticketCode', '==', g.ticketCode)));
    return s.docs.map(d => ({ id: d.id, ...(d.data() as any), __coll: c } as StockTransaction));
   }));
   const gopPhieu = gopTheoId(...snaps);
   if (gopPhieu.length > 0) items = gopPhieu;
  } catch (err) {
   console.warn('[Kho] không tải lại đủ giao dịch của phiếu, dùng bản đang lọc:', err);
  }
  const fullGroup: ReceiptGroup = { ...g, items };
  setEditTicketNote(items[0]?.ticketNote || '');
  setEditIssuedUserId(items[0]?.issuedToUserId || '');
  setEditIssuedUserName(items[0]?.issuedToName || '');
  setEditIssuedUserSearch('');
  setEditTicketItems(items.map(t => ({
   txId: t.id,
   materialId: t.materialId,
   materialName: t.materialName,
   materialCode: t.materialCode,
   unit: t.unit,
   quantity: Math.max(0, Number(t.quantity) || 0),
   // TÁCH phần ghi chú người dùng ra khỏi tiền tố do app tự sinh
   note: extractItemNote(t.note),
   projectId: t.projectId,
   projectName: t.projectName,
   projectIds: t.projectIds,
   projectNames: t.projectNames
  })));
  setEditingTicket(fullGroup);
 };

 const handleUndoTicket = async (g: ReceiptGroup) => {
  if (!user || !hasRole('admin')) return;
  setUndoLoading(true);
  try {
   const batch = writeBatch(db);

   // 1. Hoàn lại tồn kho cho từng vật tư
   // Phiếu có nhiều dòng cùng vật tư: chỉ hoàn 1 lần dựa trên stockBefore của dòng ĐẦU TIÊN.
   const undoSeenMat = new Set<string>();
   for (const tx of g.items) {
    if (undoSeenMat.has(tx.materialId)) continue;
    undoSeenMat.add(tx.materialId);
    const firstTx = g.items.filter(t => t.materialId === tx.materialId)
     .sort((a, b) => (new Date(a.createdAt).getTime() || 0) - (new Date(b.createdAt).getTime() || 0))[0];
    // Vật tư có thể thuộc kh_inventory hoặc kh_materials → hoàn tồn về đúng nguồn
    const matCuaGiaoDich = materials.find(m => m.id === tx.materialId);
    const invRef = doc(db, khoCuaVatTu(matCuaGiaoDich), tx.materialId);
    const totalQty = round1(g.items.filter(t => t.materialId === tx.materialId)
     .reduce((s, t) => s + (Number(t.quantity) || 0), 0));
    const delta = g.type === 'IMPORT' ? -totalQty : totalQty;
    batch.update(invRef, { currentStock: Math.max(0, round1((firstTx.stockBefore || 0) + delta)) });
   }

   // 2. Xóa tất cả giao dịch trong phiếu
   for (const tx of g.items) {
    if (!tx.id) continue;
    // Luôn đánh dấu đã xoá bằng bản ghi CÙNG ID ở kh_stockTransactions: sổ cũ stockTransactions
    // không xoá được (rules) và bản ghi kh_ thắng khi đọc gộp theo id.
    const { id: _id, __coll: _coll, ...du } = tx as any;
    batch.set(doc(db, 'kh_stockTransactions', tx.id), { ...du, daXoa: true });
   }

   await batch.commit();

   // 3. Log activity
   await addDoc(collection(db, 'activities'), {
    userId: user.uid,
    userName: userProfile?.ten_that || 'Admin',
    userEmail: user.email,
    action: 'Hoàn tác phiếu xuất nhập',
    details: `Đã thu hồi phiếu ${g.ticketCode} (${g.type === 'IMPORT' ? 'nhập' : 'xuất'} kho): ${g.items.length} vật tư`,
    timestamp: serverTimestamp(),
   });

   setUndoTicket(null);
   alert(`Đã thu hồi phiếu ${g.ticketCode} và hoàn lại ${g.items.length} vật tư.`);
  } catch (err: any) {
   console.error('[UNDO] Error:', err);
   alert('Lỗi hoàn tác: ' + err.message);
  } finally {
   setUndoLoading(false);
  }
 };

 // Cập nhật số lượng dòng vật tư trong modal điều chỉnh
 const editTicketItemQty = (idx: number, qty: number) => {
  setEditTicketItems(prev => prev.map((it, i) => i === idx ? { ...it, quantity: Math.max(0, Number(qty) || 0) } : it));
 };

 // Xóa dòng vật tư khỏi phiếu (hoàn lại tồn kho khi lưu)
 const removeEditTicketItem = (idx: number) => {
  setEditTicketItems(prev => prev.filter((_, i) => i !== idx));
 };

 // Thêm dòng vật tư mới vào phiếu
 const addEditTicketItem = (m: Material) => {
  setEditTicketItems(prev => [...prev, {
   materialId: m.id || '',
   materialName: m.name,
   materialCode: m.code,
   unit: m.unit,
   quantity: 1
  }]);
 };

 // Lưu điều chỉnh phiếu — cập nhật tồn kho + toàn bộ giao dịch cùng ticketCode
 const handleSaveTicketEdit = async () => {
  if (!editingTicket) return;
  const g = editingTicket;
  const isImport = g.type === 'IMPORT';
  const sign = isImport ? 1 : -1; // nhập tăng, xuất giảm
  // Tên dự án theo mã — dùng khi lưu dự án cho từng dòng vật tư
  const projectNameOf = (code: string) => tenDuAnHeThong.get(code) || projectEntries.find(p => p.projectCode === code)?.projectName || code;

  // Xoá dòng cuối cùng = xoá cả phiếu (hoàn lại tồn kho, xoá sổ kho và bản ghi phiếu gốc)
  const xoaCaPhieu = editTicketItems.length === 0;
  if (xoaCaPhieu) {
   if (!confirm(`Bạn đã xoá hết vật tư của phiếu ${g.ticketCode}.\nLưu lại sẽ XOÁ CẢ PHIẾU ${isImport ? 'nhập' : 'xuất'} kho này, xoá các dòng sổ kho và hoàn lại tồn kho. Tiếp tục?`)) return;
  }
  if (!xoaCaPhieu && editTicketItems.some(it => !it.materialId)) {
   alert('Có dòng chưa chọn vật tư!');
   return;
  }
  if (!xoaCaPhieu && editTicketItems.some(it => it.quantity <= 0)) {
   alert('Số lượng phải lớn hơn 0 ở tất cả các dòng!');
   return;
  }

  // Gom theo vật tư: tổng SL cũ của CẢ phiếu (kể cả dòng sắp xoá) và tổng SL mới
  const oldById = new Map(g.items.filter(t => t.id).map(t => [t.id, t]));
  const oldTotalByMat = new Map<string, number>();
  for (const t of g.items) {
   if (!t.id || !t.materialId) continue;
   oldTotalByMat.set(t.materialId, (oldTotalByMat.get(t.materialId) || 0) + (Number(t.quantity) || 0));
  }
  const byMat = new Map<string, { mat?: Material; oldTotal: number; newTotal: number }>();
  for (const it of editTicketItems) {
   let rec = byMat.get(it.materialId);
   if (!rec) {
    rec = { mat: materials.find(m => m.id === it.materialId), oldTotal: 0, newTotal: 0 };
    byMat.set(it.materialId, rec);
   }
   rec.newTotal += it.quantity;
  }
  // Vật tư bị xoá khỏi phiếu: newTotal = 0, vẫn phải trừ tồn kho theo SL gốc
  for (const [mid, oldTotal] of oldTotalByMat) {
   let rec = byMat.get(mid);
   if (!rec) {
    rec = { mat: materials.find(m => m.id === mid), oldTotal: 0, newTotal: 0 };
    byMat.set(mid, rec);
   }
   rec.oldTotal = oldTotal;
  }

  // Vật tư chỉ có giao dịch trong CHÍNH phiếu này (không phát sinh xuất/nhập ở
  // phiếu khác) → xoá dòng vẫn được dù tồn hiện tại nhỏ hơn SL gốc; tồn đưa về 0.
  const txIdsPhieu = new Set(g.items.map(t => t.id).filter(Boolean) as string[]);
  const gdKhacCache = new Map<string, boolean>();
  const coGiaoDichKhac = async (mid: string): Promise<boolean> => {
   if (gdKhacCache.has(mid)) return gdKhacCache.get(mid)!;
   let co = false;
   try {
    for (const coll of COLL_SO_KHO) {
     const snap = await getDocs(query(collection(db, coll), where('materialId', '==', mid)));
     if (snap.docs.some(d => !txIdsPhieu.has(d.id))) { co = true; break; }
    }
   } catch (err) {
    // Không đọc được sổ kho → giữ kiểm tra chặt (coi như có giao dịch khác)
    console.warn('[Kho] Không kiểm tra được giao dịch khác của vật tư:', err);
    co = true;
   }
   gdKhacCache.set(mid, co);
   return co;
  };

  // Chặn nếu tồn kho sau điều chỉnh bị âm
  for (const [mid, rec] of byMat) {
   const delta = sign * (rec.newTotal - rec.oldTotal);
   const cur = rec.mat?.currentStock ?? 0;
   if (cur + delta < 0) {
    if (rec.newTotal === 0) {
     const coGdKhac = await coGiaoDichKhac(mid);
     if (!coGdKhac) {
      // Không phát sinh xuất/nhập ngoài phiếu này → cho xoá dòng, tồn cập nhật về 0
      continue;
     }
     alert(`Không thể xoá dòng "${rec.mat?.name || 'N/A'}" khỏi phiếu: tồn hiện tại ${fmt1(cur)} ${rec.mat?.unit || ''}, cần trừ lại ${fmt1(rec.oldTotal)} ${rec.mat?.unit || ''}. Vật tư đã được xuất hoặc sử dụng.`);
    } else {
     alert(`Kho không đủ cho vật tư "${rec.mat?.name || 'N/A'}". Tồn hiện tại ${cur} ${rec.mat?.unit || ''}, sau điều chỉnh còn ${cur + delta}. Vui lòng giảm số lượng.`);
    }
    return;
   }
  }

  setIsSavingTicket(true);
  try {
   const ticketCode = g.ticketCode;
   const baseTx = (g.items[0] || {}) as any;

   // Bản ghi phiếu gốc (stockReceipts / stockIssues) — tìm trước để cập nhật/xoá CÙNG batch.
   // Hàm tự thử nhiều tên trường và quét dự phòng nếu lỗi / không thấy (gồm phiếu nhập từ PO).
   const { refs: phieuGocRefs, loi: loiPhieuGoc } = await timPhieuGocTheoMaPhieu(isImport, ticketCode);

   // Dựng batch lưu. coGhiPhieuGoc = false dùng khi tài khoản không đủ quyền sửa/xoá bản ghi
   // phiếu gốc (Firestore Rules chỉ cho admin/mod sửa stockReceipts/stockIssues) — vẫn lưu
   // sổ kho và tồn kho bình thường.
   const dungBatch = (coGhiPhieuGoc: boolean) => {
   const batch = writeBatch(db);

   // 1. Xóa các giao dịch cũ bị bỏ dòng
   const keptTxIds = new Set(editTicketItems.filter(it => it.txId).map(it => it.txId as string));
   for (const t of g.items) {
    if (t.id && !keptTxIds.has(t.id)) {
     // Sổ cũ stockTransactions không xoá được (rules) → ghi bản ghi cùng id vào kh_stockTransactions
     // đánh dấu đã xoá; đọc gộp ưu tiên kh_ theo id nên dòng bị ẩn.
     const { id: _id, __coll: _coll, ...du } = t as any;
     batch.set(doc(db, 'kh_stockTransactions', t.id), { ...du, daXoa: true });
    }
   }

   // 2. Cập nhật tồn kho theo delta tổng từng vật tư
   for (const [, rec] of byMat) {
    const delta = sign * (rec.newTotal - rec.oldTotal);
    if (delta !== 0 && rec.mat?.id) {
     batch.update(doc(db, khoCuaVatTu(rec.mat), rec.mat.id), {
      currentStock: Math.max(0, round1((rec.mat.currentStock ?? 0) + delta))
     });
    }
   }

   // 3. Tính lại stockBefore/stockAfter theo thứ tự gốc của phiếu.
   // Mốc đầu = stockBefore của dòng ĐẦU TIÊN của vật tư trong phiếu (kể cả dòng bị xoá
   // — đó là tồn ngay trước phiếu). Dòng còn lại và dòng mới thêm của cùng vật tư
   // được cộng/trừ nối tiếp từ mốc này nên stockBefore/stockAfter luôn khớp nhau.
   const baseByMat = new Map<string, number>();
   for (const t of g.items) {
    if (!baseByMat.has(t.materialId)) baseByMat.set(t.materialId, Number(t.stockBefore) || 0);
   }
   const running = new Map<string, number>();
   for (const [mid, rec] of byMat) {
    running.set(mid, baseByMat.has(mid) ? baseByMat.get(mid)! : (rec.mat?.currentStock ?? 0));
   }

   // Dòng giữ lại xếp theo thứ tự gốc trước, dòng mới thêm sau
   const originalOrder = new Map(g.items.map((t, i) => [t.id, i]));
   const orderedLines = [...editTicketItems].sort((a, b) => {
    const ia = a.txId && originalOrder.has(a.txId) ? originalOrder.get(a.txId)! : Number.MAX_SAFE_INTEGER;
    const ib = b.txId && originalOrder.has(b.txId) ? originalOrder.get(b.txId)! : Number.MAX_SAFE_INTEGER;
    return ia - ib;
   });

       const nowIso = new Date().toISOString();
    // Dự án của phiếu nhập (dòng mới kế thừa từ dòng cũ đầu tiên)
   const firstOld = editTicketItems.find(x => x.txId);
   const importPIds = firstOld?.projectIds?.length ? firstOld.projectIds : (firstOld?.projectId ? [firstOld.projectId] : []);
   const importPNames = firstOld?.projectNames?.length ? firstOld.projectNames : importPIds.map(code => projectNameOf(code));

   // Dòng cũ có thể nằm ở kh_stockTransactions → cập nhật đúng collection gốc
   const collTheoTxId = new Map<string, string>(g.items.map(t => [t.id || '', collCuaDong(t as any)]));

   // 4. Ghi / cập nhật từng giao dịch
   for (const it of orderedLines) {
    const sb = running.get(it.materialId)!;
    const sa = round1(Math.max(0, sb + sign * it.quantity));
    running.set(it.materialId, sa);

    if (it.txId && oldById.has(it.txId)) {
     // Dòng cũ: cập nhật số liệu + thông tin phiếu + GHI CHÚ TỪNG VẬT TƯ
     const ref = doc(db, collTheoTxId.get(it.txId) || 'stockTransactions', it.txId);
     const patch: Record<string, unknown> = {
      quantity: it.quantity,
      stockBefore: sb,
      stockAfter: sa,
      ticketNote: editTicketNote.trim(),
      note: it.note?.trim() || '',
     };
     // Đổi dự án của dòng: phải ghi CẢ projectIds/projectNames, nếu không danh sách
     // phiếu (đọc projectIds trước) vẫn hiện dự án cũ.
     const oldTx = oldById.get(it.txId);
     const pidCu = String((oldTx as any)?.projectId || '');
     const pidMoi = String(it.projectId || '');
     if (oldTx && pidMoi !== pidCu) {
      const tenMoi = pidMoi ? projectNameOf(pidMoi) : '';
      patch.projectId = pidMoi;
      patch.projectName = tenMoi;
      patch.projectIds = pidMoi ? [pidMoi] : [];
      patch.projectNames = pidMoi ? [tenMoi] : [];
     }
     if (g.type === 'EXPORT') {
      patch.issuedToUserId = editIssuedUserId || null;
      patch.issuedToName = editIssuedUserName || null;
     }
     if ((collTheoTxId.get(it.txId) || 'stockTransactions') === 'stockTransactions') {
      // Sổ cũ chỉ-ghi-thêm (rules: update, delete = false): ghi bản thay thế CÙNG ID vào kh_stockTransactions.
      // Đọc gộp ưu tiên kh_stockTransactions nên bản mới thắng bản cũ.
      const { id: _id, __coll: _coll, ...du } = (oldTx || {}) as any;
      batch.set(doc(db, 'kh_stockTransactions', it.txId), { ...du, ...patch, thayThe: true });
     } else {
      batch.update(ref, patch);
     }
    } else {
     // Dòng mới: tạo giao dịch mới cùng ticketCode
     const txRef = doc(collection(db, 'stockTransactions'));
     const docData: Record<string, unknown> = {
      materialId: it.materialId,
      materialName: it.materialName,
      materialCode: it.materialCode,
      unit: it.unit,
      type: isImport ? 'IMPORT' : 'EXPORT',
      ticketCode,
      ticketNote: editTicketNote.trim(),
      quantity: it.quantity,
      stockBefore: sb,
      stockAfter: sa,
      note: it.note?.trim() || '',
      createdBy: userProfile?.displayName || userProfile?.ten_that || baseTx.createdBy || 'Thủ kho',
      createdByEmail: userProfile?.email || baseTx.createdByEmail || '',
      createdAt: nowIso
     };
     if (isImport) {
      const itemPId = it.projectId || '';
      const itemPName = itemPId ? projectNameOf(itemPId) : '';
      if (itemPId) {
       docData.projectId = itemPId;
       docData.projectName = itemPName;
       docData.projectIds = [itemPId];
       docData.projectNames = [itemPName];
      } else if (importPIds.length > 0) {
       docData.projectIds = importPIds;
       docData.projectNames = importPNames;
       if (importPIds.length === 1) {
        docData.projectId = importPIds[0];
        docData.projectName = importPNames[0];
       }
      }
     } else {
      docData.projectId = baseTx.projectId || '';
      docData.issuedToUserId = editIssuedUserId || null;
      docData.issuedToName = editIssuedUserName || null;
     }
     batch.set(txRef, docData);
    }
   }

   // 5. Cập nhật / xoá bản ghi phiếu gốc cho khớp danh sách dòng mới.
   // Không tìm thấy bản ghi gốc (dữ liệu cũ chưa có) → tạo mới để số liệu không lệch.
   let daTaoPhieuGoc = false;
   if (!xoaCaPhieu) {
    const itemsPhieuGoc = orderedLines.map(it => {
     const m = materials.find(x => x.id === it.materialId);
     if (isImport) {
      return {
       materialId: it.materialId,
       materialName: m?.name || it.materialName,
       materialCode: m?.code || it.materialCode,
       brand: m?.brand || '',
       maThuongHieu: m?.maThuongHieu || '',
       quantity: round1(it.quantity),
       unit: it.unit || m?.unit || '',
       note: it.note?.trim() || '',
      };
     }
     return {
      materialId: it.materialId,
      materialName: m?.name || it.materialName,
      materialCode: m?.code || it.materialCode,
      quantity: round1(it.quantity),
      unit: it.unit || m?.unit || '',
      note: it.note?.trim() || '',
     };
    });
    // Ghi chú phiếu (thủ công) lưu vào bản ghi phiếu — tách khỏi ghi chú vật tư
    const ghiChuPhieu = editTicketNote.trim();
    if (phieuGocRefs.length) {
     if (coGhiPhieuGoc) {
      const patchPhieuGoc: Record<string, unknown> = { items: itemsPhieuGoc, ghiChu: ghiChuPhieu };
      if (!isImport) {
       patchPhieuGoc.issuedToUserId = editIssuedUserId || null;
       patchPhieuGoc.issuedToName = editIssuedUserName || null;
      }
      phieuGocRefs.forEach(ref => batch.update(ref, patchPhieuGoc));
     }
    } else {
     const mocTao = mocThoiGian(baseTx.createdAt);
     const ngayNhap = mocTao > 0 ? new Date(mocTao).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
     if (isImport) {
      batch.set(doc(collection(db, 'stockReceipts')), {
       receiptCode: ticketCode,
       supplier: baseTx.nhaCungCap || baseTx.supplier || '',
       items: itemsPhieuGoc,
       refType: baseTx.refType || 'ngoai_don',
       ...(baseTx.refCode ? { refCode: baseTx.refCode } : {}),
       ...(baseTx.projectId ? { projectCode: baseTx.projectId } : {}),
       ghiChu: editTicketNote.trim(),
       ngayNhap,
       ...(baseTx.soChungTu ? { soChungTu: baseTx.soChungTu } : {}),
       createdBy: baseTx.createdBy || userProfile?.ten_that || 'Thủ kho',
       createdAt: new Date().toISOString(),
      });
     } else {
      batch.set(doc(collection(db, 'stockIssues')), {
       issueCode: ticketCode,
       projectId: baseTx.projectId || '',
       projectCodes: baseTx.projectId ? [baseTx.projectId] : [],
       items: itemsPhieuGoc,
       issuedToUserId: editIssuedUserId || null,
       issuedToName: editIssuedUserName || null,
       ghiChu: editTicketNote.trim(),
       createdBy: baseTx.createdBy || userProfile?.ten_that || 'Thủ kho',
       createdAt: new Date().toISOString(),
      });
     }
     daTaoPhieuGoc = true;
    }
   } else if (phieuGocRefs.length && coGhiPhieuGoc) {
    phieuGocRefs.forEach(ref => batch.delete(ref));
   }
   return { batch, daTaoPhieuGoc };
   }; // hết dungBatch

   // Lưu: thử đủ trước; nếu bị từ chối quyền ở bản ghi phiếu gốc thì lưu lại không kèm phiếu gốc.
   const laLoiQuyen = (e: any) => e?.code === 'permission-denied' || /permission|insufficient/i.test(String(e?.message || ''));
   let daTaoPhieuGoc = false;
   let boQuaPhieuGoc = false;
   try {
    const r = dungBatch(true);
    await r.batch.commit();
    daTaoPhieuGoc = r.daTaoPhieuGoc;
   } catch (e) {
    if (!laLoiQuyen(e) || !phieuGocRefs.length) throw e;
    const r = dungBatch(false);
    await r.batch.commit();
    daTaoPhieuGoc = r.daTaoPhieuGoc;
    boQuaPhieuGoc = true;
   }

   // Log hoạt động
   await addDoc(collection(db, 'activities'), {
    userId: userProfile?.uid || 'system',
    userName: userProfile?.ten_that || 'Thủ kho',
    userEmail: userProfile?.email || 'admin@vattu.com',
    action: xoaCaPhieu ? 'Xoá phiếu kho' : 'Điều chỉnh thông tin phiếu kho',
    details: xoaCaPhieu
     ? `Đã xoá phiếu ${ticketCode} (${isImport ? 'nhập' : 'xuất'} kho) vì xoá hết dòng vật tư: ${g.items.length} dòng sổ kho và hoàn lại tồn kho.`
     : `Đã điều chỉnh phiếu ${ticketCode} (${isImport ? 'nhập' : 'xuất'} kho): ${editTicketItems.length} loại vật tư, tổng ${fmt1(editTicketItems.reduce((s, it) => s + it.quantity, 0))} sản phẩm.`,
    projectCode: baseTx.projectId || 'KHO_VATTU',
    timestamp: serverTimestamp()
   });

   const themGoc = daTaoPhieuGoc ? ' Đã bổ sung bản ghi phiếu gốc còn thiếu.' : '';
   const canhBaoQuyen = boQuaPhieuGoc
    ? ' Lưu ý: tài khoản thiếu quyền sửa/xoá bản ghi phiếu gốc (stockReceipts/stockIssues) nên phiếu gốc giữ nguyên — nhờ admin mở quyền trong Firestore Rules.'
    : '';
   const canhBaoGoc = loiPhieuGoc && phieuGocRefs.length === 0 && !daTaoPhieuGoc
    ? ' Chưa đọc được bản ghi phiếu gốc (lỗi truy cập) — kiểm tra lại danh sách vật tư trên phiếu gốc.'
    : (loiPhieuGoc && !daTaoPhieuGoc ? ' (Có lỗi khi dò phiếu gốc, đã dùng bản tìm được.)' : '');
   triggerFeedback(true, (xoaCaPhieu ? `Đã xoá phiếu ${ticketCode} và hoàn lại tồn kho` : `Đã lưu điều chỉnh phiếu ${ticketCode}`) + themGoc + canhBaoQuyen + canhBaoGoc);
   setEditingTicket(null);
  } catch (err: any) {
   console.error('Lỗi lưu điều chỉnh phiếu:', err);
   const thieuQuyen = err?.code === 'permission-denied' || /permission|insufficient/i.test(String(err?.message || ''));
   triggerFeedback(false, thieuQuyen
    ? 'Không lưu được điều chỉnh: tài khoản thiếu quyền sửa/xoá sổ kho (stockTransactions) hoặc phiếu gốc (stockReceipts/stockIssues). Nhờ admin mở quyền trong Firebase Rules.'
    : 'Lỗi khi lưu điều chỉnh phiếu — vui lòng thử lại');
  } finally {
   setIsSavingTicket(false);
  }
 };

 const bomItems = React.useMemo(() => {
 interface BomItemMap {
 [materialKey: string]: {
 materialName: string;
 materialCode: string;
 unit: string;
 currentStock: number;
 projects: {
 [projectCode: string]: {
 projectName: string;
 neededQty: number; // Tổng lượng cần
 issuedQty: number; // Tổng lượng đã xuất
 }
 };
 totalNeeded: number;
 totalIssued: number;
 sources?: string[];
 }
 }

 const map: BomItemMap = {};

 // Dự án đã xác nhận hoàn tất: không đưa vào bảng Vật tư BOM
 // (không sinh dòng, không tính nhu cầu, không tính cảnh báo thiếu hụt)
 const duAnHoanTat = new Set(
  projectEntries.filter(e => e.isCompleted).map(e => (e.projectCode || '').trim()).filter(Boolean)
 );

 // Tra cứu vật tư O(1) thay vì quét cả danh mục cho TỪNG dòng BOM/phụ kiện.
 // Trước đây mỗi dòng gọi materials.find + findBestMaterial (chuẩn hoá tên toàn bộ
 // danh mục) nên với vài nghìn mã và hàng nghìn dòng, trang Kho bị treo khi mở.
 const matByCode = new Map<string, Material>();
 materials.forEach(m => {
  const c = String(m.code || '').trim().toUpperCase();
  if (c && !matByCode.has(c)) matByCode.set(c, m);
 });
 const timTheoMa = (code: string): Material | undefined => {
  const c = String(code || '').trim().toUpperCase();
  return c ? matByCode.get(c) : undefined;
 };
 // Chuẩn hoá tên danh mục MỘT lần (không lặp lại cho từng dòng)
 const tenChuanHoa = materials.map(m => ({
  m,
  ten: normalizeMaterialName(m.name),
  laPhuKien: normalizeMaterialName(m.category).includes('phu kien'),
 }));
 const cacheTheoTen = new Map<string, Material | null>();
 const timTheoTen = (name: string): Material | null => {
  const k = normalizeMaterialName(name);
  if (!k) return null;
  if (cacheTheoTen.has(k)) return cacheTheoTen.get(k) || null;
  const ungVien = tenChuanHoa.filter(x => x.ten && (x.ten === k || (k.length >= 3 && (x.ten.includes(k) || k.includes(x.ten)))));
  let kq: Material | null = null;
  if (ungVien.length > 0) {
   kq = [...ungVien].sort((a, b) =>
    (a.laPhuKien ? 0 : 1) - (b.laPhuKien ? 0 : 1) ||
    (a.ten === k ? 0 : 1) - (b.ten === k ? 0 : 1) ||
    a.ten.length - b.ten.length
   )[0].m;
  }
  cacheTheoTen.set(k, kq);
  return kq;
 };
 const tenDuAnTheoMa = new Map<string, string>();
 projectEntries.forEach(e => {
  const ma = String(e.projectCode || '').trim();
  if (ma && !tenDuAnTheoMa.has(ma)) tenDuAnTheoMa.set(ma, e.projectName || ma);
 });

 // Tính tổng đã xuất theo materialCode + projectId từ transactions (EXPORT + EXPORT_REQUEST)
 const issuedByCodeProject: { [key: string]: number } = {};
 transactions.forEach(tx => {
 if (tx.type === 'EXPORT' || tx.type === 'EXPORT_REQUEST') {
 const code = (tx.materialCode || '').trim().toUpperCase();
 if (!code) return;
 const pid = tx.projectId || '';
   if (!pid || laMaXuong(pid)) return;
 const key = `${code}||${pid}`;
 issuedByCodeProject[key] = (issuedByCodeProject[key] || 0) + (tx.quantity || 0);
 }
 });

 // Các dự án bị bỏ qua khi tính BOM Vật tư (bản cũ)
 const EXCLUDED_BOM_PROJECTS = new Set([
 'BLU026', 'JIN026_JINB1', 'JIN026_JINB2', 'JIN026_JINB3', 'MOR026', 'CFS026'
 ]);

 
 projectEntries.forEach(entry => {
 if (entry.isCompleted) return; // dự án đã hoàn tất
 if (!entry.accessories || !Array.isArray(entry.accessories)) return;

 // Bỏ qua các dự án bị loại khỏi BOM (bản cũ)
 if (entry.projectCode && EXCLUDED_BOM_PROJECTS.has(entry.projectCode)) return;
 
 const pCode = entry.projectCode;
 const pName = entry.projectName || pCode;
 
 entry.accessories.forEach((acc: Accessory) => {
 if (!acc.name) return;
 const accNameTrimmed = acc.name.trim();
 const key = accNameTrimmed.toLowerCase();
 
 // Tồn kho tính theo MÃ VẬT TƯ: ưu tiên mã đã đồng bộ lưu trên phụ kiện, fallback khớp tên (bản cũ)
 const storedCode = (acc.materialCode || '').trim().toUpperCase();
 const byStoredCode = timTheoMa(storedCode);
 const matchedMat = byStoredCode || timTheoTen(acc.name) || undefined;
 const matCode = matchedMat ? matchedMat.code : (storedCode || 'N/A');
 const matUnit = matchedMat ? matchedMat.unit : (storedCode && acc.materialUnit ? acc.materialUnit : (acc.name.toLowerCase().includes('ray') || acc.name.toLowerCase().includes('bản lề') ? 'Bộ' : 'Cái'));
 const currentStock = matchedMat ? matchedMat.currentStock : 0;

 
 if (!map[key]) {
 map[key] = {
 materialName: accNameTrimmed,
 materialCode: matCode,
 unit: matUnit,
 currentStock: currentStock,
 projects: {},
 totalNeeded: 0,
 totalIssued: 0,
 };
 }
 
 if (!map[key].sources) map[key].sources = [];
 if (!map[key].sources.includes('entry')) map[key].sources.push('entry');

 if (!map[key].projects[pCode]) {

 map[key].projects[pCode] = {
 projectName: pName,
 neededQty: 0,
 issuedQty: 0,
 };
 }
 
 // Cộng dồn nhu cầu — issuedQty tính từ transactions thực tế (bản cũ)
 const needed = acc.quantity || 0;
 const resolvedCode = (matchedMat?.code || storedCode || '').trim().toUpperCase();
 const txKey = resolvedCode ? `${resolvedCode}||${pCode}` : '';
 const txIssued = txKey ? (issuedByCodeProject[txKey] || 0) : 0;

 
 map[key].projects[pCode].neededQty += needed;
 if (map[key].projects[pCode].issuedQty === 0 && txIssued > 0) {
 map[key].projects[pCode].issuedQty = txIssued;
 }
 map[key].totalNeeded += needed;

 });
 });
 
 // VẬT TƯ VÁN / VẬT TƯ CHÍNH của BOM dự án — cùng nguồn với tab "Vật tư BOM" ở trang
// chi tiết dự án: projectPanels (cấp dự án), panels[] trên module và panelMaterials
// (cột "VẬT TƯ CHÍNH" của file BOM). Thiếu nguồn này thì vật tư tấm luôn hiện "—"
// ở cột SL BOM / SL Đã Xuất của phiếu yêu cầu xuất.
const addPanelRow = (pCode: string, pName: string, row: any) => {
 if (!pCode || duAnHoanTat.has(pCode) || !row) return; // bỏ dự án đã hoàn tất
 const rowName = String(row.name || row.materialName || '').trim();
 if (!rowName) return;
 const key = rowName.toLowerCase();
 const storedCode = String(row.materialCode || '').trim().toUpperCase();
 const byStoredCode = timTheoMa(storedCode);
 const matchedMat = byStoredCode || timTheoTen(rowName) || undefined;
 const rowCode = matchedMat ? matchedMat.code : (storedCode || 'N/A');
 const rowUnit = matchedMat ? matchedMat.unit : (row.materialUnit || row.unit || 'Tấm');
 const qty = round1(Number(row.quantity) || 0);

 if (!map[key]) {
  map[key] = {
   materialName: rowName,
   materialCode: rowCode,
   unit: rowUnit,
   currentStock: matchedMat ? matchedMat.currentStock : 0,
   projects: {},
   totalNeeded: 0,
   totalIssued: 0,
   sources: [],
  };
 }
 if (map[key].materialCode === 'N/A' && rowCode !== 'N/A') map[key].materialCode = rowCode;
 if (!map[key].sources) map[key].sources = [];
 if (!map[key].sources.includes('van')) map[key].sources.push('van');

 if (!map[key].projects[pCode]) {
  map[key].projects[pCode] = { projectName: pName || pCode, neededQty: 0, issuedQty: 0 };
 }

 // SL đã xuất: theo giao dịch kho thật của mã vật tư × dự án
 const resolvedCode = (map[key].materialCode || '').trim().toUpperCase();
 const txKey = resolvedCode && resolvedCode !== 'N/A' ? `${resolvedCode}||${pCode}` : '';
 const txIssued = txKey ? (issuedByCodeProject[txKey] || 0) : 0;
 map[key].projects[pCode].neededQty = round1(map[key].projects[pCode].neededQty + qty);
 if (map[key].projects[pCode].issuedQty === 0 && txIssued > 0) {
  map[key].projects[pCode].issuedQty = txIssued;
 }
 map[key].totalNeeded = round1(map[key].totalNeeded + qty);
};

// Tên ván đã khai trong projectPanels/panels — panelMaterials cùng tên chỉ để tham
// chiếu, không cộng trùng.
const panelNamesSeen = new Set<string>();

// Chỉ xét dự án đang triển khai (cùng phạm vi với phụ kiện trên module)
const activeProjectCodes = new Set(projectEntries.map(e => (e.projectCode || '').trim()).filter(Boolean));

Object.entries(projectPanelsByCode || {}).forEach(([pCode, rows]) => {
 if (!Array.isArray(rows)) return;
 if (activeProjectCodes.size > 0 && !activeProjectCodes.has(pCode)) return;
 const pName = tenDuAnTheoMa.get(pCode) || pCode;
 rows.forEach((row: any) => {
  const nm = String(row?.name || row?.materialName || '').trim().toLowerCase();
  if (nm) panelNamesSeen.add(`${pCode}||${nm}`);
  addPanelRow(pCode, pName, row);
 });
});

projectEntries.forEach(entry => {
 const pCode = (entry.projectCode || '').trim();
 if (!pCode) return;
 const pName = entry.projectName || pCode;
 const rows = (entry as any).panels;
 if (Array.isArray(rows)) {
  rows.forEach((row: any) => {
   const nm = String(row?.name || row?.materialName || '').trim().toLowerCase();
   if (nm) panelNamesSeen.add(`${pCode}||${nm}`);
   addPanelRow(pCode, pName, row);
  });
 }
});

projectEntries.forEach(entry => {
 const pCode = (entry.projectCode || '').trim();
 if (!pCode) return;
 const pName = entry.projectName || pCode;
 const rows = (entry as any).panelMaterials;
 if (!Array.isArray(rows)) return;
 rows.forEach((row: any) => {
  const nm = String(row?.name || row?.materialName || '').trim().toLowerCase();
  if (!nm || panelNamesSeen.has(`${pCode}||${nm}`)) return;
  addPanelRow(pCode, pName, row);
 });
});

// BOM dự án chung (kh_bomProjects) — chỉ hiện khi dự án con chưa hoàn tất (bản cũ)
 bomProjects.forEach(bp => {
 const bpCode = bp.id || bp.projectCode;
 if (!bpCode || duAnHoanTat.has(bpCode)) return;
 const childPrefix = bpCode + '_';
 const childEntries = projectEntries.filter(e => (e.projectCode || '').startsWith(childPrefix));
 if (childEntries.length > 0) {
 const allChildrenDone = childEntries.every(e => {
 const lastStatus = (e.statusHistory || []).slice(-1)[0] || '';
 return lastStatus.includes('Giao Nhận - Đã nhận') || lastStatus.includes('completed');
 });
 if (allChildrenDone) return; // Tất cả con đã hoàn tất → ẩn BOM chung
 }

 const sharedItems = [...(bp.projectBomItems || []), ...(bp.projectPaintItems || [])];
 sharedItems.forEach((item: any) => {
 if (!item.name && !item.materialName) return;
 const th = String(item.thuongHieu || '').trim();
 const accName = `${(item.name || item.materialName || '').trim()}${th ? ` · ${th}` : ''}`;
 const key = accName.toLowerCase();
 const sCode = (item.materialCode || '').trim().toUpperCase();
 const sGoc = timTheoMa(sCode) || null;
 // Tồn theo đúng thương hiệu: mã gốc khớp thì dùng mã gốc, không thì tìm biến thể thương hiệu trong kho
 const sMat = (sGoc && th ? (timBienThe(materials, sGoc, sCode, th) || null) : sGoc) || (th && sGoc ? null : timTheoTen(accName));
 const sMatCode = sMat ? sMat.code : (sCode || 'N/A');
 const sMatUnit = sMat ? sMat.unit : (item.unit || item.materialUnit || 'Cái');
 const sStock = sMat ? sMat.currentStock : 0;

 if (!map[key]) {
 map[key] = {
 materialName: accName,
 materialCode: sMatCode,
 unit: sMatUnit,
 currentStock: sStock,
 projects: {},
 totalNeeded: 0,
 totalIssued: 0,
 sources: [],
 };
 }
 if (!map[key].sources) map[key].sources = [];
 if (!map[key].sources!.includes('bomProject')) map[key].sources!.push('bomProject');

 if (!map[key].projects[bpCode]) {
 map[key].projects[bpCode] = {
 projectName: bpCode,
 neededQty: 0,
 issuedQty: 0,
 };
 }
 const needed = item.quantity || 0;
 const sKey = sMatCode ? `${sMatCode.toUpperCase()}||${bpCode}` : '';
 const sTxIssued = sKey ? (issuedByCodeProject[sKey] || 0) : 0;
 map[key].projects[bpCode].neededQty += needed;
 if (map[key].projects[bpCode].issuedQty === 0 && sTxIssued > 0) {
 map[key].projects[bpCode].issuedQty = sTxIssued;
 }
 map[key].totalNeeded += needed;
 });
 });

 return Object.values(map);
 }, [projectEntries, materials, bomProjects, transactions, projectPanelsByCode]
);
 // Dự án đã xác nhận hoàn tất: không tính vào cảnh báo thiếu hụt vật tư của tab Vật tư BOM
 const completedProjectCodes = React.useMemo(() => {
  const s = new Set<string>();
  projectEntries.forEach(p => { if (p.isCompleted && p.projectCode) s.add(p.projectCode); });
  duAnHeThong.forEach(d => { if (d.isCompleted && d.code) s.add(d.code); });
  return s;
 }, [projectEntries, duAnHeThong]);
 const laDuAnHoanTat = (code: string): boolean => !!code && completedProjectCodes.has(code);

 // Lượng BOM còn phải cấp của 1 vật tư — chỉ xét dự án đang lọc (nếu có),
 // để bảng BOM sau khi lọc dự án chỉ phản ánh nhu cầu của chính dự án đó.
 // Dự án đã hoàn tất không tính vào nhu cầu cảnh báo.
 const missingQtyInScope = (item: (typeof bomItems)[number], projCode = bomProjectFilter): number => {
  const conThieu = (code: string, p: { neededQty?: number; issuedQty?: number }): number =>
   laDuAnHoanTat(code) ? 0 : Math.max(0, (p.neededQty || 0) - (p.issuedQty || 0));
  if (projCode) {
   const proj = item.projects[projCode];
   return proj ? round1(conThieu(projCode, proj)) : 0;
  }
  return round1(Object.entries(item.projects).reduce((sum, [code, p]) => sum + conThieu(code, p), 0));
 };

 // Chỉ các vật tư thuộc dự án đang lọc (dùng cho thẻ thống kê + banner của tab BOM)
 const bomItemsInScope = React.useMemo(() => (
  bomProjectFilter
   ? bomItems.filter(item => Object.prototype.hasOwnProperty.call(item.projects, bomProjectFilter))
   : bomItems
 ), [bomItems, bomProjectFilter]);

 // ===== KHOÁ VẬT TƯ BOM: chừa lượng BOM còn thiếu cho dự án có nhu cầu =====
 // Map mã vật tư → tổng lượng cần chừa + phân bổ theo từng dự án (chỉ tính phần CHƯA cấp).
 const bomLockByCode = React.useMemo(() => {
  const map: { [code: string]: { total: number; projects: { [p: string]: number } } } = {};
  bomItems.forEach(item => {
   const code = (item.materialCode || '').trim().toUpperCase();
   if (!code || code === 'N/A') return;
   Object.entries(item.projects).forEach(([pCode, p]) => {
    const reserve = round1(Math.max(0, (p.neededQty || 0) - (p.issuedQty || 0)));
    if (reserve <= 0) return;
    if (!map[code]) map[code] = { total: 0, projects: {} };
    map[code].total = round1(map[code].total + reserve);
    map[code].projects[pCode] = round1((map[code].projects[pCode] || 0) + reserve);
   });
  });
  return map;
 }, [bomItems]);

 // Vật tư có đang bị KHOÁ BOM?
 const isMatLocked = (mat?: Material | null): boolean => !!mat && (mat.bomLockQty ?? 0) > 0;

 // Tổng lượng đã chừa cho BOM của 1 mã vật tư
 const getMatLockedReserve = (code: string): number => {
  const c = (code || '').trim().toUpperCase();
  return c ? (bomLockByCode[c]?.total || 0) : 0;
 };

 // Tồn khả dụng cho DỰ ÁN KHÁC (không phải chủ BOM) khi vật tư bị khoá
 const getMatAvailableForOthers = (mat?: Material | null): number => {
  if (!mat) return 0;
  if (!isMatLocked(mat)) return round1(mat.currentStock);
  return round1(Math.max(0, round1(mat.currentStock) - getMatLockedReserve(mat.code)));
 };

 // KHOÁ/MỞ KHOÁ vật tư theo BOM — chỉ admin/thủ kho
 const handleToggleBomLock = async (mat: Material) => {
  if (!isKeeper && !hasRole('admin')) return;
  const locking = !isMatLocked(mat);
  if (locking) {
   const reserve = getMatLockedReserve(mat.code);
   if (reserve <= 0) {
    alert(`Vật tư "${mat.name}" hiện chưa có nhu cầu BOM còn thiếu nào của dự án nên không cần khoá.`);
    return;
   }
   const avail = getMatAvailableForOthers(mat);
   if (!confirm(`KHOÁ vật tư "${mat.name}" theo BOM?\n- Tồn kho: ${fmt1(mat.currentStock)} ${mat.unit}\n- Chừa lại cho BOM dự án: ${fmt1(reserve)} ${mat.unit}\n- Các dự án khác chỉ xuất được tối đa: ${fmt1(avail)} ${mat.unit}`)) return;
  } else {
   if (!confirm(`MỞ KHOÁ vật tư "${mat.name}"? Các dự án khác sẽ dùng được toàn bộ tồn kho.`)) return;
  }
  try {
   await updateDoc(doc(db, khoCuaVatTu(mat), mat.id!), { bomLockQty: locking ? getMatLockedReserve(mat.code) : 0 });
   triggerFeedback(true, locking ? `Đã khoá "${mat.name}" — chừa ${fmt1(getMatLockedReserve(mat.code))} ${mat.unit} cho BOM dự án.` : `Đã mở khoá "${mat.name}".`);
  } catch (err: any) {
   triggerFeedback(false, 'Lỗi: ' + err.message);
  }
 };

 // ===== BOM theo vật tư × dự án: chặn số lượng yêu cầu xuất không vượt nhu cầu BOM =====
 // Key: `${code}||${projectCode}`
 const bomNeededByCodeProject = React.useMemo(() => {
  const map: { [key: string]: number } = {};
  bomItems.forEach(item => {
   const code = (item.materialCode || '').trim().toUpperCase();
   if (!code) return;
   Object.entries(item.projects).forEach(([pCode, p]) => {
    const key = `${code}||${pCode}`;
    map[key] = round1((map[key] || 0) + (p.neededQty || 0));
   });
  });
  return map;
 }, [bomItems]);

 const issuedQtyByCodeProject = React.useMemo(() => {
  const map: { [key: string]: number } = {};
  bomItems.forEach(item => {
   const code = (item.materialCode || '').trim().toUpperCase();
   if (!code) return;
   Object.entries(item.projects).forEach(([pCode, p]) => {
    const key = `${code}||${pCode}`;
    map[key] = round1((map[key] || 0) + (p.issuedQty || 0));
   });
  });
  return map;
 }, [bomItems]);

 // ===== SL ĐÃ XUẤT THẬT THEO TỪNG DỰ ÁN =====
 // `transactions` chỉ giữ 150 giao dịch mới nhất nên SL đã xuất của dự án cũ bị
 // thiếu → dễ cho xuất lố BOM. Các dự án đang hiển thị (phiếu chờ duyệt + phiếu
 // đang lập) được đọc riêng toàn bộ giao dịch xuất của chính dự án đó.
 const [bomIssuedByProject, setBomIssuedByProject] = useState<{ [pCode: string]: { [code: string]: number } }>({});

 const bomIssuedProjectCodes = React.useMemo(() => {
  const set = new Set<string>();
  const add = (code?: string) => {
   const c = String(code || '').trim();
       if (!c || laMaXuong(c)) return;
   set.add(c);
  };
  stockRequests.forEach(r => {
   if (r.status !== 'pending') return;
   (r.items || []).forEach((it: any) => add(it.projectCode || r.projectCode || r.projectId));
  });
  reqItems.forEach(i => add(i.projectCode));
  add(reqQuickProject);
  editReqItems.forEach(i => add(i.projectCode));
  (editingReq?.items || []).forEach((it: any) => add(it.projectCode || editingReq.projectCode));
  return Array.from(set).sort();
 }, [stockRequests, reqItems, reqQuickProject, editReqItems, editingReq]);
 const bomIssuedProjectKey = bomIssuedProjectCodes.join('|');

 React.useEffect(() => {
  const codes = bomIssuedProjectKey ? bomIssuedProjectKey.split('|') : [];
  if (codes.length === 0) return;
  // SL đã xuất phải cộng từ cả hai collection sổ kho → giữ riêng từng nguồn rồi gộp khi tính.
  const unsubs: Array<() => void> = [];
  const theoColl: Record<string, Record<string, any[]>> = {};
  codes.forEach(code => {
   theoColl[code] = {};
   COLL_SO_KHO.forEach(coll => {
    unsubs.push(onSnapshot(
     query(collection(db, coll), where('projectId', '==', code)),
     (snap) => {
      theoColl[code][coll] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      const byCode: { [code: string]: number } = {};
      // Bản ghi kh_stockTransactions cùng id là bản thay thế/đánh dấu đã xoá → không cộng trùng bản cũ
      const idsKh = new Set((theoColl[code]['kh_stockTransactions'] || []).map((x: any) => x.id));
      COLL_SO_KHO.forEach(nguon => (theoColl[code][nguon] || []).forEach((tx: any) => {
       if (tx.daXoa) return;
       if (nguon === 'stockTransactions' && idsKh.has(tx.id)) return;
       if (tx.type !== 'EXPORT' && tx.type !== 'EXPORT_REQUEST') return;
       const ma = String(tx.materialCode || '').trim().toUpperCase();
       if (!ma) return;
       byCode[ma] = round1((byCode[ma] || 0) + (Number(tx.quantity) || 0));
      }));
      setBomIssuedByProject(prev => ({ ...prev, [code]: byCode }));
     },
     () => {}
    ));
   });
  });
  return () => unsubs.forEach(u => u());
 }, [bomIssuedProjectKey]);

 // SL đã xuất của 1 mã vật tư trong 1 dự án — ưu tiên số liệu đọc đủ theo dự án
 const getIssuedForProject = (code: string, pCode: string): number => {
  const c = (code || '').trim().toUpperCase();
  const p = (pCode || '').trim();
  if (!c || !p || laMaXuong(p)) return 0;
  const fetched = bomIssuedByProject[p];
  if (fetched) return round1(fetched[c] || 0);
  return round1(issuedQtyByCodeProject[`${c}||${p}`] || 0);
 };

 // Tra cứu vật tư theo MÃ (O(1)) — dùng cho thêm nhanh vật tư dự án
 const materialsByCode = React.useMemo(() => {
  const map = new Map<string, Material>();
  materials.forEach(m => {
   const c = (m.code || '').trim().toUpperCase();
   if (c && !map.has(c)) map.set(c, m);
  });
  return map;
 }, [materials]);

 // SL BOM TỔNG / SL ĐÃ XUẤT / SL BOM CÒN LẠI của 1 dòng yêu cầu xuất
 const getReqItemBomTotal = (item: { materialId: string; materialCode?: string; projectCode?: string }): number => {
  const mat = materials.find(m => m.id === item.materialId || m.code === (item.materialCode || item.materialId));
  const code = (mat?.code || '').trim().toUpperCase();
  const pCode = (item.projectCode || '').trim();
  if (!code || !pCode || laMaXuong(pCode)) return 0;
  return bomNeededByCodeProject[`${code}||${pCode}`] || 0;
 };

 const getReqItemIssuedQty = (item: { materialId: string; materialCode?: string; projectCode?: string }): number => {
  const mat = materials.find(m => m.id === item.materialId || m.code === (item.materialCode || item.materialId));
  const code = (mat?.code || '').trim().toUpperCase();
  const pCode = (item.projectCode || '').trim();
  if (!code || !pCode || laMaXuong(pCode)) return 0;
  return getIssuedForProject(code, pCode);
 };

 // SL BOM CÒN LẠI của dòng yêu cầu xuất = SL BOM − SL đã xuất thật của dự án
 const getReqItemBomQty = (item: { materialId: string; materialCode?: string; projectCode?: string }): number => {
  const bomTotal = getReqItemBomTotal(item);
  if (bomTotal <= 0) return 0;
  return round1(Math.max(0, bomTotal - getReqItemIssuedQty(item)));
 };

 // Dòng này đã xuất đủ SL BOM chưa? (issued >= needed > 0)
 const isReqItemFullyIssued = (item: { materialId: string; materialCode?: string; projectCode?: string }): boolean => {
  const bomTotal = getReqItemBomTotal(item);
  return bomTotal > 0 && round1(getReqItemIssuedQty(item)) >= round1(bomTotal);
 };

 // Dòng xuất có phải dự án CHỦ BOM của vật tư bị khoá?
 const isReqItemBomOwner = (item: { materialId: string; materialCode?: string; projectCode?: string }): boolean => {
  const mat = materials.find(m => m.id === item.materialId || m.code === (item.materialCode || item.materialId));
  if (!mat || !isMatLocked(mat)) return false;
  const code = (mat.code || '').trim().toUpperCase();
  const pCode = (item.projectCode || '').trim();
  if (!code || !pCode || laMaXuong(pCode)) return false;
  return (bomLockByCode[code]?.projects[pCode] || 0) > 0;
 };

 // Tồn khả dụng cho 1 dòng yêu cầu xuất
 const getReqItemAvailableStock = (item: { materialId: string; materialCode?: string; projectCode?: string }): number => {
  const mat = materials.find(m => m.id === item.materialId || m.code === (item.materialCode || item.materialId));
  if (!mat) return 0;
  if (!isMatLocked(mat) || isReqItemBomOwner(item)) return round1(mat.currentStock);
  return getMatAvailableForOthers(mat);
 };

 // Thay đổi 1 dòng yêu cầu xuất — KHÔNG kẹp theo BOM (cho ghi vượt BOM), chỉ kẹp theo tồn khả dụng khi vật tư bị khoá BOM
 const handleReqItemChange = (idx: number, field: 'quantity' | 'note' | 'projectCode', value: any) => {
  const list = [...reqItems];
  if (field === 'quantity') {
   const raw = String(value ?? '').trim();
   let qty = raw === '' ? 0 : round1(Number(raw) || 0);
   if (qty > 0) {
    const avail = getReqItemAvailableStock(list[idx]);
    if (avail >= 0 && qty > avail) qty = Math.max(1, Math.min(qty, avail));
   }
   list[idx].quantity = round1(qty);
  } else {
   (list[idx] as any)[field] = String(value || '');
   if (field === 'projectCode') {
    const avail = getReqItemAvailableStock(list[idx]);
    if (avail >= 0 && list[idx].quantity > avail) list[idx].quantity = round1(Math.max(1, avail));
   }
  }
  setReqItems(list);
 };

 // Nút MAX: điền SL = SL BOM CÒN LẠI của dự án đã chọn
 const handleReqItemMax = (idx: number) => {
  const item = reqItems[idx];
  if (!item) return;
  const bomQty = getReqItemBomQty(item);
  if (bomQty <= 0) return;
  handleReqItemChange(idx, 'quantity', bomQty);
 };

 // Thống kê nhanh cho dự án đang chọn (hiển thị ở nhãn nút / cảnh báo)
 const reqQuickProjectStats = React.useMemo(() => {
  const typed = (reqQuickProject || '').trim();
  if (!typed) return null;
  const pCode = typed.toUpperCase();
  const isKnown = bomItems.some(bi => bi.projects[pCode]);
  const stats = { pCode, matched: isKnown, total: 0, pending: 0, full: 0, unmatched: 0, duplicated: 0 };
  const seen = new Set(reqItems.filter(r => (r.projectCode || '') === pCode).map(r => r.materialId));
  bomItems.forEach(bi => {
   if (!bi.projects[pCode]) return;
   stats.total++;
   const code = (bi.materialCode || '').trim().toUpperCase();
   const mat = code && code !== 'N/A' ? materialsByCode.get(code) : undefined;
   if (!mat) { stats.unmatched++; return; }
   const remaining = round1(Math.max(0, (bi.projects[pCode].neededQty || 0) - getIssuedForProject(code, pCode)));
   if (remaining <= 0) { stats.full++; return; }
   if (seen.has(mat.id || '')) { stats.duplicated++; return; }
   stats.pending++;
  });
  return stats;
 }, [reqQuickProject, reqItems, bomItems, materialsByCode, bomIssuedByProject]);

 // ─── THÊM NHANH VẬT TƯ THEO DỰ ÁN (phiếu yêu cầu xuất) ───
 const handleQuickAddProjectMaterials = () => {
  const typed = (reqQuickProject || '').trim();
  if (!typed) {
   alert('Vui lòng chọn dự án trước khi thêm nhanh vật tư!');
   return;
  }
  const pCode = typed.toUpperCase();
  if (!bomItems.some(bi => bi.projects[pCode])) {
   alert(`Dự án "${typed}" không có vật tư / BOM nào trong hệ thống.\nVui lòng kiểm tra lại dự án hoặc thêm vật tư thủ công.`);
   return;
  }
  const seen = new Set(reqItems.filter(r => (r.projectCode || '') === pCode).map(r => `${r.materialId}||${pCode}`));
  const added: typeof reqItems = [];
  let fullCount = 0, unmatchedCount = 0, dupCount = 0;
  bomItems.forEach(bi => {
   const p = bi.projects[pCode];
   if (!p) return;
   const code = (bi.materialCode || '').trim().toUpperCase();
   const mat = code && code !== 'N/A' ? materialsByCode.get(code) : undefined;
   if (!mat) { unmatchedCount++; return; }
   // SL còn lại của BOM = nhu cầu BOM − SL đã xuất thật của dự án (không cho xuất lố)
   const remaining = round1(Math.max(0, (p.neededQty || 0) - getIssuedForProject(code, pCode)));
   if (remaining <= 0) { fullCount++; return; }
   const dedupeKey = `${mat.id || ''}||${pCode}`;
   if (seen.has(dedupeKey)) { dupCount++; return; }
   seen.add(dedupeKey);
   const isOwner = (bomLockByCode[code]?.projects[pCode] || 0) > 0;
   const avail = (isMatLocked(mat) && !isOwner)
    ? getMatAvailableForOthers(mat)
    : round1(mat.currentStock || 0);
   const qty = (avail > 0 && remaining > avail) ? avail : remaining;
   added.push({ materialId: mat.id || '', quantity: round1(qty), projectCode: pCode });
  });

  if (added.length === 0) {
   const lines = [
    `- Đã có sẵn trong phiếu: ${dupCount}`,
    `- Đã xuất đủ SL BOM: ${fullCount}`,
    unmatchedCount > 0 ? `- Chưa khớp mã vật tư kho: ${unmatchedCount}` : ''
   ].filter(Boolean).join('\n');
   alert(`Không thêm được vật tư nào cho dự án ${pCode}.\n${lines}`);
   return;
  }
  setReqItems(prev => [...prev, ...added]);
  triggerFeedback(true, `Đã thêm ${added.length} vật tư của dự án ${pCode} — chỉnh sửa số lượng hoặc xóa dòng nếu cần.`);
 };

 // ─── TẠO PHIẾU YÊU CẦU XUẤT (ghi vào kh_exportproposals, chờ Thủ kho duyệt) ───
 const handleCreateExportRequest = async (e: React.FormEvent) => {
  e.preventDefault();
  if (reqItems.length === 0) {
   alert("Chưa có vật tư nào trong phiếu yêu cầu!");
   return;
  }
  if (reqItems.some(i => !i.materialId)) {
   alert("Chưa lựa chọn vật tư ở một dòng!");
   return;
  }
  if (reqItems.some(i => !i.projectCode)) {
   alert("Vui lòng chọn dự án cho từng vật tư!");
   return;
  }
  if (reqItems.some(i => !(i.quantity > 0))) {
   alert("Số lượng yêu cầu xuất phải lớn hơn 0 (có thể là số lẻ như 0.5)!");
   return;
  }
  // Vượt BOM: KHÔNG chặn — chỉ xác nhận. SL duyệt (đã xuất + phiếu này) > SL BOM của dự án.
  // Giám đốc nhà máy vẫn thấy cảnh báo vượt BOM khi duyệt và phiếu được đánh dấu "Vượt BOM".
  const overBomRows = reqItems.filter(i => {
   const bomTotal = getReqItemBomTotal(i);
   return bomTotal > 0 && round1(getReqItemIssuedQty(i) + i.quantity) > round1(bomTotal) + 1e-9;
  });
  if (overBomRows.length > 0) {
   const detail = overBomRows.map(i => {
    const mat = materials.find(m => m.id === i.materialId);
    const bomTotal = getReqItemBomTotal(i);
    const issued = getReqItemIssuedQty(i);
    return `• ${maHienThiCuaVatTu(mat) || ''} ${mat?.name || ''} — dự án ${i.projectCode}: BOM ${fmt1(bomTotal)}, đã xuất ${fmt1(issued)}, phiếu này ${fmt1(round1(i.quantity))} → vượt ${fmt1(round1(issued + i.quantity - bomTotal))} ${mat?.unit || ''}`;
   }).join('\n');
   if (!confirm(`Phiếu yêu cầu xuất VƯỢT SL BOM ở ${overBomRows.length} dòng:\n${detail}\n\nVẫn gửi phiếu? Giám đốc nhà máy sẽ thấy cảnh báo vượt BOM khi duyệt.`)) return;
  }
  // Chặn: vật tư KHOÁ BOM, dự án khác không dùng phần đã chừa
  const lockOverItems = reqItems.filter(i => {
   const mat = materials.find(m => m.id === i.materialId);
   return isMatLocked(mat) && !isReqItemBomOwner(i) && i.quantity > getMatAvailableForOthers(mat);
  });
  // Kế hoạch được quyền cho xuất phần tồn đang giữ cho dự án khác — bắt buộc đề nghị vật tư bù (tự lập khi kho xuất)
  const laKeHoach = boPhanLapDeNghi.ma === 'ke_hoach';
  const phanGiuKH = new Map<number, Array<{ projectCode: string; sl: number }>>();
  if (laKeHoach) {
   reqItems.forEach((i, k) => {
    const mat = materials.find(m => m.id === i.materialId);
    if (!mat || !i.projectCode) return;
    const pb = tinhPhanBo(materials, { materialCode: mat.code, maThuongHieu: (mat as any).maThuongHieu, brand: mat.brand } as any, i.projectCode);
    const g = chiaPhanGiu(pb, round1(i.quantity), pb.khaDung, i.projectCode);
    if (g.length) phanGiuKH.set(k, g);
   });
   if (phanGiuKH.size > 0) {
    const ds = [...phanGiuKH.entries()].map(([k, g]) => {
     const mat = materials.find(m => m.id === reqItems[k].materialId);
     return `• ${mat?.name || ''} cho ${reqItems[k].projectCode}: lấy ${g.map(x => `${x.projectCode} ${fmt1(x.sl)}`).join(', ')}`;
    }).join('\n');
    if (!confirm(`Kế hoạch cho xuất phần tồn đang GIỮ cho dự án khác:\n${ds}\n\nKhi thủ kho xuất, hệ thống tự lập ĐNVT bù lại cho các dự án trên. Tiếp tục?`)) return;
   }
  }
  if (lockOverItems.length > 0 && !laKeHoach) {
   const detail = lockOverItems.map(i => {
    const mat = materials.find(m => m.id === i.materialId);
    return `${mat?.name || i.materialId} — dự án ${i.projectCode}: yêu cầu ${fmt1(i.quantity)} > khả dụng ${fmt1(getMatAvailableForOthers(mat))} (đã chừa ${fmt1(getMatLockedReserve(mat?.code || ''))} cho BOM)`;
   }).join('\n');
   alert(`Không thể gửi phiếu — vật tư đã KHOÁ theo BOM, dự án khác không được dùng phần đã chừa:\n${detail}\nVui lòng giảm số lượng.`);
   return;
  }

  setIsSubmittingReq(true);
  try {
   const items = reqItems.map((i, k) => {
    const mat = materials.find(m => m.id === i.materialId);
    return {
     name: mat?.name || '',
     materialName: mat?.name || '',
     materialCode: mat?.code || '',
     unit: mat?.unit || 'Cái',
     quantity: round1(i.quantity),
     note: i.note?.trim() || '',
     projectCode: i.projectCode || '',
     projectName: projectEntries.find(p => p.projectCode === i.projectCode)?.projectName || '',
     ...(phanGiuKH.has(k) ? { dungPhanGiu: phanGiuKH.get(k) } : {}),
    };
   });

   const projectCodes = Array.from(new Set(items.map(i => i.projectCode).filter(Boolean)));
   const mainProject = projectCodes[0] || '';

   const refPhieuYeuCau = await addDoc(collection(db, 'export_proposals'), {
    projectCode: mainProject,
    projectName: projectEntries.find(p => p.projectCode === mainProject)?.projectName || '',
    projectCodes,
    items,
    notes: reqNote.trim(),
    issuedToUserId: userProfile?.uid || null,
    issuedToName: userProfile?.ten_that || userProfile?.email || null,
    status: 'pending',
    boPhanLap: boPhanLapDeNghi.ma,
    boPhanLapTen: boPhanLapDeNghi.ten,
    requestedBy: userProfile?.ten_that || userProfile?.email || 'Thành viên',
    createdByName: userProfile?.ten_that || userProfile?.email || 'Thành viên',
    createdByEmail: userProfile?.email || '',
    createdAt: serverTimestamp()
   });

   // Nội dung thông báo dựng từ chính phiếu yêu cầu xuất (lib dùng chung với 1116)
   const tbYeuCauXuat = noiDungYeuCauXuat({
    projectCode: mainProject,
    projectName: projectEntries.find(p => p.projectCode === mainProject)?.projectName || "",
    projectCodes,
    items,
    requestedBy: userProfile?.ten_that || userProfile?.email || 'Thành viên',
   });

   await addDoc(collection(db, 'notifications'), {
    title: tbYeuCauXuat.title,
    content: tbYeuCauXuat.content,
    type: 'export_request',
    createdAt: serverTimestamp(),
    targetUsers: [],
    targetRoles: [...VAI_TRO_NHAN_YEU_CAU_XUAT, 'ceo', 'production_director'],
    readBy: [],
    linkTo: 'inventory?tab=requests',
    refCollection: 'export_proposals', refId: refPhieuYeuCau.id
   });

   await addDoc(collection(db, 'activities'), {
    userId: userProfile?.uid || 'system',
    userName: userProfile?.ten_that || 'Thành viên',
    userEmail: userProfile?.email || '',
    action: 'Tạo phiếu yêu cầu xuất kho',
    details: `Tạo phiếu yêu cầu xuất ${items.length} loại vật tư cho dự án ${projectCodes.join(', ')}, chờ thủ kho duyệt.`,
    projectCode: mainProject,
    timestamp: serverTimestamp()
   });

   triggerFeedback(true, "Đã gửi phiếu yêu cầu xuất kho! Đang chờ Thủ kho duyệt.");
   setShowExportRequestModal(false);
   setReqItems([]);
   setReqNote('');
   setReqQuickProject('');
  } catch (err: any) {
   console.error(err);
   triggerFeedback(false, "Lỗi tạo phiếu yêu cầu: " + err.message);
  } finally {
   setIsSubmittingReq(false);
  }
 };

 // ─── SỬA / XOÁ phiếu yêu cầu (chỉ người tạo, khi còn pending) ───
 const openEditRequest = (req: any) => {
  setEditingReq(req);
  setEditReqNote(req.notes || '');
  setEditReqItems((req.items || []).map((it: any) => ({
   materialId: it.materialId || materials.find(m => m.name.trim().toLowerCase() === (it.name || it.materialName || '').trim().toLowerCase())?.id || '',
   materialName: it.materialName || it.name || '',
   materialCode: it.materialCode || '',
   unit: it.unit || 'Cái',
   quantity: Number(it.quantity) || 0,
   note: it.note || '',
   projectCode: it.projectCode || req.projectCode || ''
  })));
 };

 const handleSaveEditRequest = async () => {
  if (!editingReq) return;
  if (editReqItems.length === 0 || editReqItems.some(i => !i.materialId || !(i.quantity > 0))) {
   alert('Phiếu phải có ít nhất 1 vật tư và mọi dòng phải có vật tư + số lượng > 0!');
   return;
  }
  // Vượt BOM khi lưu chỉnh sửa: không chặn, chỉ xác nhận
  const overEditItems = editReqItems.filter(it => {
   const bomTotal = getReqItemBomTotal(it);
   return bomTotal > 0 && round1(getReqItemIssuedQty(it) + it.quantity) > round1(bomTotal) + 1e-9;
  });
  if (overEditItems.length > 0) {
   const detail = overEditItems.map(it => {
    const bomTotal = getReqItemBomTotal(it);
    const issued = getReqItemIssuedQty(it);
    return `• ${maVatTuHienThi(it.materialCode) || it.materialName || ''} — dự án ${it.projectCode || '?'}: BOM ${fmt1(bomTotal)}, đã xuất ${fmt1(issued)}, phiếu này ${fmt1(round1(it.quantity))}`;
   }).join('\n');
   if (!confirm(`Phiếu yêu cầu xuất VƯỢT SL BOM ở ${overEditItems.length} dòng:\n${detail}\n\nVẫn lưu?`)) return;
  }
  setSavingEditReq(true);
  try {
   const items = editReqItems.map(i => {
    const mat = materials.find(m => m.id === i.materialId);
    return {
     name: mat?.name || '',
     materialName: mat?.name || '',
     materialCode: mat?.code || '',
     unit: mat?.unit || 'Cái',
     quantity: round1(i.quantity),
     note: i.note?.trim() || '',
     projectCode: i.projectCode || '',
     projectName: projectEntries.find(p => p.projectCode === i.projectCode)?.projectName || ''
    };
   });
   const projectCodes = Array.from(new Set(items.map(i => i.projectCode).filter(Boolean)));
   await updateDoc(doc(db, collCuaDeNghi(editingReq), editingReq.id), {
    items,
    notes: editReqNote.trim(),
    projectCode: projectCodes[0] || editingReq.projectCode || '',
    projectCodes
   });
   triggerFeedback(true, 'Đã lưu chỉnh sửa phiếu yêu cầu xuất.');
   setEditingReq(null);
  } catch (err: any) {
   console.error(err);
   triggerFeedback(false, 'Lỗi lưu phiếu yêu cầu: ' + err.message);
  } finally {
   setSavingEditReq(false);
  }
 };

 const handleDeleteStockRequest = async (req: any) => {
  if (req.status !== 'pending') {
   alert('Chỉ xóa được phiếu yêu cầu còn CHỜ DUYỆT.');
   return;
  }
  // Chỉ NGƯỜI TẠO phiếu được xóa — kể cả admin/thủ kho cũng không xóa phiếu của người khác
  if ((req.createdByEmail || '') !== (userProfile?.email || '')) {
   alert('Chỉ người tạo phiếu mới được quyền xóa phiếu yêu cầu này!');
   return;
  }
  if (!confirm(`Xác nhận XÓA phiếu yêu cầu xuất cho dự án ${req.projectCode || req.projectName || req.projectId}?`)) return;
  try {
   await deleteDoc(doc(db, collCuaDeNghi(req), req.id));
   triggerFeedback(true, 'Đã xóa phiếu yêu cầu xuất.');
  } catch (err: any) {
   console.error(err);
   triggerFeedback(false, 'Lỗi xóa phiếu yêu cầu: ' + err.message);
  }
 };

 const filteredBomItems = React.useMemo(() => {
 return bomItems.filter(item => {
 const matchSearch = khopTuKhoa([item.materialName, item.materialCode], bomSearchTerm);
 const matchProject = !bomProjectFilter || Object.prototype.hasOwnProperty.call(item.projects, bomProjectFilter);

 const missingTotalInProjects = missingQtyInScope(item);
 const isSufficient = round1(item.currentStock) >= missingTotalInProjects;

 if (bomStatusFilter === 'insufficient') return matchSearch && matchProject && !isSufficient;
 if (bomStatusFilter === 'sufficient') return matchSearch && matchProject && isSufficient;
 return matchSearch && matchProject;
 });
 }, [bomItems, bomSearchTerm, bomStatusFilter, bomProjectFilter]);

 // Mã dự án có trong BOM (cho bộ lọc dự án)
 const bomProjectCodes = React.useMemo(() => {
 const set = new Set<string>();
 bomItems.forEach(item => Object.keys(item.projects).forEach(c => { if (c) set.add(c); }));
 return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
 }, [bomItems]);

 // Bảng BOM hiển thị 1 dòng = 1 vật tư × 1 dự án — thiếu hụt lên trên, đủ xuống dưới (bản cũ)
 const filteredBomRows = React.useMemo(() => {
 const rows: { item: (typeof bomItems)[number]; projCode: string; proj: (typeof bomItems)[number]['projects'][string]; order: number }[] = [];
 let globalIdx = 0;
 for (const item of filteredBomItems) {
 for (const [projCode, proj] of Object.entries(item.projects)) {
 // Lọc dự án: chỉ dựng dòng cho đúng dự án đang chọn (không kéo theo dòng của dự án khác)
 if (bomProjectFilter && projCode !== bomProjectFilter) continue;
 rows.push({ item, projCode, proj, order: globalIdx });
 globalIdx++;
 }
 }
 rows.sort((a, b) => {
 const aRemain = Math.max(0, a.proj.neededQty - a.proj.issuedQty);
 const bRemain = Math.max(0, b.proj.neededQty - b.proj.issuedQty);
 // 1. Thiếu hụt lên trên
 if (aRemain > 0 && bRemain <= 0) return -1;
 if (aRemain <= 0 && bRemain > 0) return 1;
 // 2. Cùng trạng thái → theo mã dự án
 const codeCmp = a.projCode.localeCompare(b.projCode, 'vi');
 if (codeCmp !== 0) return codeCmp;
 // 3. Cùng dự án → thiếu nhiều hơn lên trên
 if (aRemain > 0 && bRemain > 0) return bRemain - aRemain;
 // 4. Giữ nguyên thứ tự
 return a.order - b.order;
 });
 return rows;
 }, [filteredBomItems, bomProjectFilter]);

 // Phân trang BOM — 20 dòng/trang
 const BOM_PAGE_SIZE = 20;
 const bomPageCount = Math.max(1, Math.ceil(filteredBomRows.length / BOM_PAGE_SIZE));
 const currentBomPage = Math.min(bomPage, bomPageCount);
 const paginatedBomRows = filteredBomRows.slice((currentBomPage - 1) * BOM_PAGE_SIZE, currentBomPage * BOM_PAGE_SIZE);

 // Danh sách dự án cho autocomplete chọn dự án BOM (gồm cả dự án đã hoàn tất)
 const allProjectOptions = React.useMemo(() => {
 const seen = new Set<string>();
 const list: { code: string; name: string; isCompleted?: boolean }[] = [];
 // Dự án khai báo ở Quản lý dự án đứng trước — kho dùng chung một danh sách với dự án
 for (const d of duAnHeThong) {
 if (!d.code || seen.has(d.code)) continue;
 seen.add(d.code);
 list.push({ code: d.code, name: d.name || d.code, isCompleted: d.isCompleted });
 }
 for (const p of projectEntries) {
 if (!p.projectCode || seen.has(p.projectCode)) continue;
 seen.add(p.projectCode);
 list.push({ code: p.projectCode, name: p.projectName || p.projectCode, isCompleted: p.isCompleted });
 }
 return list;
 }, [projectEntries, duAnHeThong]);

 // SL đã xuất theo mã vật tư + dự án (từ giao dịch EXPORT + EXPORT_REQUEST) — dùng cho NHẬP BÙ BOM
 const getIssuedByCodeProject = (code: string, pCode: string): number => {
 const c = (code || '').trim().toUpperCase();
 const p = (pCode || '').trim();
 if (!c || !p || p === 'GENERAL_XUONG') return 0;
 return round1(transactions
 .filter(tx => (tx.type === 'EXPORT' || tx.type === 'EXPORT_REQUEST')
 && (tx.materialCode || '').trim().toUpperCase() === c
 && (tx.projectId || '') === p)
 .reduce((s, tx) => s + (tx.quantity || 0), 0));
 };

 // ─── THÊM BOM DỰ ÁN: ghi vào projectConfigs (fallback kh_bomProjects) — bản cũ ───
 const handleConfirmAddBom = async () => {
 if (!addBomProject) { alert('Vui lòng chọn dự án!'); return; }
 if (addBomItems.length === 0) { alert('Chưa có vật tư nào!'); return; }
 if (addBomItems.some(it => !(it.quantity > 0))) { alert('Số lượng phải lớn hơn 0 (có thể là số lẻ như 0.5)!'); return; }
 setAddBomSaving(true);
 try {
 const configId = await findProjectConfigId(addBomProject);
 let added = 0;
 let skipped = 0;
 let backfilled = 0;
 // Số vật tư ĐÃ CÓ trong BOM được cập nhật issuedQuantity khi bật nhập bù
 let updatedBackfill = 0;

 const bomItemsToAdd: any[] = [];
 const paintItemsToAdd: any[] = [];

 for (const item of addBomItems) {
 const mat = materials.find(m => m.id === item.materialId);
 if (!mat) { skipped++; continue; }
 // NHẬP BÙ: tự tính số ĐÃ XUẤT trước đó của dự án này cho vật tư (kẹp tối đa bằng SL BOM)
   const backfillQty = (addBomBackfill && addBomProject && !laMaXuong(addBomProject))
 ? Math.min(getIssuedByCodeProject(mat.code, addBomProject), item.quantity || 0)
 : 0;
 if (backfillQty > 0) backfilled++;
 const newItem = {
 materialCode: mat.code,
 materialName: mat.name,
 name: mat.name,
 quantity: item.quantity,
 unit: mat.unit || 'Cái',
 materialUnit: mat.unit || 'Cái',
 ...(backfillQty > 0 ? { issuedQuantity: backfillQty } : {}),
 };
 const isPaint = mat.name.trim().toLowerCase().includes('sơn') || mat.category === 'Sơn';
 if (isPaint) paintItemsToAdd.push(newItem);
 else bomItemsToAdd.push(newItem);
 }

 const mergeDup = (existing: any[], items: any[]): any[] => {
 const merged = [...existing];
 for (const ni of items) {
 const dupIdx = merged.findIndex((a: any) => (a.materialCode || '').toUpperCase() === ni.materialCode.toUpperCase());
 if (dupIdx === -1) {
 merged.push(ni); added++;
 } else {
 // Đã có trong BOM — nếu bật nhập bù và số đã xuất mới lớn hơn thì cập nhật lại issuedQuantity
 const ex = merged[dupIdx];
 if ((ni.issuedQuantity || 0) > (ex.issuedQuantity || 0)) {
 merged[dupIdx] = { ...ex, issuedQuantity: ni.issuedQuantity };
 updatedBackfill++;
 }
 skipped++;
 }
 }
 return merged;
 };

 if (configId) {
 const configSnap = await getDoc(doc(db, 'projectConfigs', configId));
 const configData = configSnap.exists() ? configSnap.data() as any : {};
 const updateData: any = {};
 if (bomItemsToAdd.length > 0) updateData.projectBomItems = mergeDup(configData.projectBomItems || [], bomItemsToAdd);
 if (paintItemsToAdd.length > 0) updateData.projectPaintItems = mergeDup(configData.projectPaintItems || [], paintItemsToAdd);
 if (Object.keys(updateData).length > 0) {
 await updateDoc(doc(db, 'projectConfigs', configId), updateData);
 }
 } else {
 const bomRef = doc(db, 'kh_bomProjects', addBomProject);
 const bomSnap = await getDoc(bomRef);
 const bomData = bomSnap.exists() ? bomSnap.data() as any : {};
 const updateData: any = { projectCode: addBomProject, updatedAt: new Date().toISOString() };
 if (bomItemsToAdd.length > 0) updateData.projectBomItems = mergeDup(bomData.projectBomItems || [], bomItemsToAdd);
 if (paintItemsToAdd.length > 0) updateData.projectPaintItems = mergeDup(bomData.projectPaintItems || [], paintItemsToAdd);
 await setDoc(bomRef, updateData, { merge: true });
 }

 await addDoc(collection(db, 'activities'), {
 userId: userProfile?.uid || 'system',
 userName: userProfile?.ten_that || 'Thủ kho',
 userEmail: userProfile?.email || '',
 action: 'Thêm BOM dự án',
 details: `Thêm ${added} vật tư BOM vào dự án ${addBomProject}${skipped ? `, ${skipped} trùng bỏ qua` : ''}${backfilled ? `, nhập bù ${backfilled} vật tư có xuất trước đó` : ''}${updatedBackfill ? `, cập nhật nhập bù ${updatedBackfill} vật tư đã có` : ''}`,
 projectCode: addBomProject,
 timestamp: serverTimestamp()
 });

 triggerFeedback(true, added > 0
 ? `Đã thêm ${added} vật tư vào BOM dự án ${addBomProject}!${skipped ? ` (${skipped} trùng bỏ qua)` : ''}${updatedBackfill ? ` — cập nhật nhập bù ${updatedBackfill} vật tư đã có` : ''}`
 : updatedBackfill > 0
 ? `Các vật tư đã có trong BOM dự án ${addBomProject} — đã cập nhật nhập bù cho ${updatedBackfill} vật tư.`
 : `Không thêm được vật tư nào — tất cả ${skipped} vật tư đã có trong BOM dự án ${addBomProject}.`);
 setShowAddBomModal(false);
 setAddBomItems([]);
 setAddBomProject('');
 setAddBomProjectSearch('');
 setAddBomProjectSelected(false);
 setAddBomBackfill(false);
 } catch (err: any) {
 triggerFeedback(false, 'Lỗi: ' + err.message);
 } finally {
 setAddBomSaving(false);
 }
 };

 // ─── XÓA VẬT TƯ KHỎI BOM DỰ ÁN CHUNG (kh_bomProjects) — admin/keeper ───
 const handleDeleteBomShared = async (item: { materialCode: string; materialName: string }) => {
 if (!confirm(`Xóa vật tư "${item.materialName}" khỏi BOM dự án chung?`)) return;
 try {
 // Tìm tất cả bomProject chứa vật tư này → xóa
 for (const bp of bomProjects) {
 const bpCode = bp.id || bp.projectCode;
 const allItems = [...(bp.projectBomItems || []), ...(bp.projectPaintItems || [])];
 const matchItem = allItems.find((bi: any) => (bi.materialCode || '').toUpperCase() === item.materialCode.toUpperCase()
 || (bi.name || bi.materialName || '').trim().toLowerCase() === item.materialName.trim().toLowerCase());
 if (!matchItem) continue;
 const isPaint = (matchItem.name || matchItem.materialName || '').toLowerCase().includes('sơn') || matchItem.materialCode?.toUpperCase().includes('SON');
 const fieldName = isPaint ? 'projectPaintItems' : 'projectBomItems';
 const updated = (bp[fieldName] || []).filter((bi: any) => (bi.materialCode || '').toUpperCase() !== item.materialCode.toUpperCase());
 await updateDoc(doc(db, 'kh_bomProjects', bpCode), { [fieldName]: updated, updatedAt: new Date().toISOString() });
 }
 triggerFeedback(true, `Đã xóa "${item.materialName}" khỏi BOM dự án chung.`);
 } catch (err: any) {
 triggerFeedback(false, 'Lỗi: ' + err.message);
 }
 };
 const deficientBomItems = React.useMemo(() => {
  return bomItems.filter(item => {
   const missingTotalInProjects = Object.values(item.projects).reduce((sum, p) => sum + Math.max(0, p.neededQty - p.issuedQty), 0);
   return item.currentStock < missingTotalInProjects;
  });
 }, [bomItems]);

 // Phụ kiện chưa khớp mã vật tư kho (materialCode === 'N/A') → đưa vào modal đồng bộ
 const bomSyncItems = React.useMemo<BomSyncItem[]>(() => {
  return bomItems
   .filter(item => item.materialCode === 'N/A')
   .map(item => ({
    name: item.materialName,
    total: round1(item.totalNeeded),
    materialCode: '',
    materialName: item.materialName,
    materialUnit: item.unit,
    projects: Object.entries(item.projects).map(([code, p]) => ({ code, name: p.projectName })),
   }));
 }, [bomItems]);

 const handleExportBomExcel = () => {
 try {
 const dataToExport = bomItems.map(item => {
 const missingTotalInProjects = Object.values(item.projects).reduce((sum, p) => sum + Math.max(0, p.neededQty - p.issuedQty), 0);
 const diff = item.currentStock - missingTotalInProjects;
 const status = diff >= 0 ? 'Đủ dùng trong kho' : `Thiếu hụt (${Math.abs(diff)})`;
 
 const projectDesc = Object.entries(item.projects)
 .map(([code, p]) => `${code} (${p.projectName}): cần ${p.neededQty}, đã xuất ${p.issuedQty} (cần cấp tiếp: ${Math.max(0, p.neededQty - p.issuedQty)})`)
 .join(' | ');

 return {
 'Mã Vật Tư': maVatTuHienThi(item.materialCode),
 'Tên Vật Tư': item.materialName,
 'Đơn Vị Tính': item.unit,
 'Tồn Kho Thực Tế': item.currentStock,
 'Tổng Nhu Cầu Thiết Kế BOM': item.totalNeeded,
 'Tổng Số Lượng Đã Duyệt Xuất': item.totalIssued,
 'Lượng Thực Tế Còn Thiếu Cần Cấp': missingTotalInProjects,
 'Thiếu Hụt / Thừa Dư': diff,
 'Đánh Giá Khả Năng Đáp Ứng': status,
 'Dự Án Chi Tiết Đang Cần': projectDesc
 };
 });

 const worksheet = XLSX.utils.json_to_sheet(dataToExport);
 const workbook = XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(workbook, worksheet, 'BOM VẬT TƯ');
 
 worksheet['!cols'] = [
 { wch: 15 }, 
 { wch: 30 }, 
 { wch: 10 }, 
 { wch: 15 }, 
 { wch: 20 }, 
 { wch: 20 }, 
 { wch: 22 }, 
 { wch: 18 }, 
 { wch: 20 }, 
 { wch: 60 }, 
 ];

 XLSX.writeFile(workbook, `Bang_Ke_BOM_Yeu_Cau_Mua_Hang_${new Date().toISOString().split('T')[0]}.xlsx`);
 triggerFeedback(true, "Mã hóa và trích xuất thành công bảng vẽ BOM Vật tư chi tiết!");
 } catch (e: any) {
 console.error("Lỗi xuất Excel BOM:", e);
 triggerFeedback(false, `Lỗi khởi tạo file xuất Excel: ${e.message || String(e)}`);
 }
 };

 // Theo dự án: nhu cầu BOM + nhập / xuất trong sổ kho gắn dự án đó (theo mã vật tư)
 const theoDuAnLoc = React.useMemo(() => {
  if (duAnLoc === 'all') return null;
  const m = new Map<string, { bom: number; nhap: number; xuat: number }>();
  const lay = (k: string) => { if (!m.has(k)) m.set(k, { bom: 0, nhap: 0, xuat: 0 }); return m.get(k)!; };
  (bomProjects.find((b: any) => b.projectCode === duAnLoc)?.projectBomItems || []).forEach((i: any) => {
   const k = String(i.materialCode || '').toUpperCase();
   if (k) lay(k).bom = round1(lay(k).bom + (Number(i.quantity) || 0));
  });
  (allTxLoaded ? allTxRows : transactions).forEach(tx => {
   if (!(tx.projectId === duAnLoc || (tx.projectIds || []).includes(duAnLoc))) return;
   const k = String(tx.materialCode || '').toUpperCase();
   if (!k) return;
   const g = lay(k);
   if (tx.type === 'IMPORT') g.nhap = round1(g.nhap + (Number(tx.quantity) || 0));
   else if (tx.type === 'EXPORT') g.xuat = round1(g.xuat + (Number(tx.quantity) || 0));
  });
  return m;
 }, [duAnLoc, bomProjects, allTxLoaded, allTxRows, transactions]);
 const khopTon = (m: Material) => {
  const ton = Number(m.currentStock) || 0;
  if (tonLoc === 'duoi_nguong') return (Number(m.minStock) || 0) > 0 && ton < (Number(m.minStock) || 0);
  return ton > 0;
 };
 const demTon = React.useMemo(() => ({
  con_ton: materials.filter(m => (Number(m.currentStock) || 0) > 0).length,
  duoi_nguong: materials.filter(m => (Number(m.minStock) || 0) > 0 && (Number(m.currentStock) || 0) < (Number(m.minStock) || 0)).length,
 }), [materials]);
 /** Vật tư theo tình trạng tồn đang chọn — đếm cho các nút loại kho */
 const dsTheoTon = React.useMemo(() => materials.filter(khopTon), [materials, tonLoc]); // eslint-disable-line react-hooks/exhaustive-deps

 const filteredMaterials = React.useMemo(() => {
  // Tìm kiếm KHÔNG dấu + sắp xếp A-Z (không phân biệt hoa thường), sau đó theo mã — như bản cũ
  const term = normalizeSearchText(searchTerm);
  // Tìm theo từng từ (như ô tra cứu vật tư ở Đề nghị vật tư): mã, tên, quy cách, mã / tên thương hiệu, nhóm.
  // Khớp đúng cụm gõ vào (VD "2 mặt") đứng trước, sau đó A→Z.
  const diem = new Map<any, number>();
  return materials
   .filter(m => {
    // Tìm cả MÃ HIỂN THỊ (mã chuẩn mới): bảng in ra mã mới nên gõ mã mới phải ra dòng.
    const d = diemVatTu(m, term);
    diem.set(m, d);
    const matchCat = categoryFilter === 'all' || m.category === categoryFilter;
    const lk = loaiKhoCua(m);
    const matchLoai = loaiKhoFilter === 'all' || (loaiKhoFilter === 'chua' ? !lk : lk === loaiKhoFilter);
    const matchDuAn = !theoDuAnLoc || theoDuAnLoc.has(String(m.code || '').toUpperCase());
    // Đang gõ tìm → không ẩn vật tư hết tồn (nếu không, tìm đúng mã vẫn ra bảng rỗng).
    const matchTon = term.trim() !== '' || khopTon(m);
    return d >= 0 && matchCat && matchLoai && matchDuAn && matchTon;
   })
   .sort((a, b) => {
    const dCmp = (diem.get(b) || 0) - (diem.get(a) || 0);
    if (dCmp !== 0) return dCmp;
    const nameCmp = a.name.localeCompare(b.name, 'vi', { sensitivity: 'base' });
    if (nameCmp !== 0) return nameCmp;
    return a.code.localeCompare(b.code);
   });
 }, [materials, searchTerm, categoryFilter, loaiKhoFilter, theoDuAnLoc, tonLoc]); // eslint-disable-line react-hooks/exhaustive-deps

 // Phân trang bảng "Vật tư trung tâm" — 20 dòng/trang
 const MATERIAL_PAGE_SIZE = 20;
 const materialPageCount = Math.max(1, Math.ceil(filteredMaterials.length / MATERIAL_PAGE_SIZE));
 const currentMaterialPage = Math.min(materialPage, materialPageCount);
 const paginatedMaterials = filteredMaterials.slice(
  (currentMaterialPage - 1) * MATERIAL_PAGE_SIZE,
  currentMaterialPage * MATERIAL_PAGE_SIZE
 );

 // Về trang 1 khi tìm kiếm/lọc dữ liệu thay đổi
 useEffect(() => {
  setMaterialPage(1);
 }, [searchTerm, categoryFilter, loaiKhoFilter, duAnLoc, tonLoc]);

 // Nguồn dữ liệu sổ cái: ưu tiên bản đầy đủ (mở tab là tải), chưa xong thì dùng
 // 150 giao dịch mới nhất để bảng không trống.
 const ledgerSource = React.useMemo(
  () => (allTxLoaded ? allTxRows : transactions),
  [allTxLoaded, allTxRows, transactions]
 );

 const filteredTransactions = React.useMemo(() => {
  const term = normalizeSearchText(historySearch);
  return ledgerSource.filter(tx => {
   const projectStr = normalizeSearchText([
    ...(tx.projectIds || []),
    ...(tx.projectNames || []),
    tx.projectId || '',
    tx.projectName || ''
   ].filter(Boolean).join(' '));
   const matchSearch = khopTuKhoa([tenDongSoKho(tx), tx.materialName, tx.materialCode, maVatTuHienThi(tx.materialCode), tx.ticketCode, tx.projectId, tx.note, tx.issuedToName, projectStr], term);
   const matchType = historyTypeFilter === 'all' || tx.type === historyTypeFilter;
   const matchIssuedTo = !issuedToFilter || (tx.issuedToName || '') === issuedToFilter;
   const matchProject = historyProjectFilter === 'all' ||
    tx.projectId === historyProjectFilter ||
    (tx.projectIds || []).includes(historyProjectFilter);
   let matchTime = true;
   if (reqTimeFrom || reqTimeTo) {
    const txDate = tx.createdAt ? (typeof tx.createdAt === 'string' ? new Date(tx.createdAt) : tx.createdAt?.toDate?.() || null) : null;
    if (txDate) {
     if (reqTimeFrom && txDate < new Date(reqTimeFrom)) matchTime = false;
     if (reqTimeTo && txDate > new Date(reqTimeTo + 'T23:59:59')) matchTime = false;
    }
   }
   return matchSearch && matchType && matchIssuedTo && matchProject && matchTime;
  });
 }, [ledgerSource, historySearch, historyTypeFilter, issuedToFilter, historyProjectFilter, reqTimeFrom, reqTimeTo]);

 // Nhóm giao dịch nhập/xuất kho theo phiếu (ticketCode) → danh sách phiếu (bản cũ)
 const receiptGroups = React.useMemo<ReceiptGroup[]>(() => {
  const map = new Map<string, ReceiptGroup>();
  for (const tx of filteredTransactions) {
   if (tx.type !== 'IMPORT' && tx.type !== 'EXPORT' && tx.type !== 'EXPORT_REQUEST') continue;
   const code = tx.ticketCode || parseTicketFromNote(tx.note) || tx.id || `TỰ-${tx.id || 'KHÁC'}`;
   let grp = map.get(code);
   if (!grp) {
    grp = { ticketCode: code, type: tx.type === 'IMPORT' ? 'IMPORT' : 'EXPORT', items: [] };
    map.set(code, grp);
   }
   grp.items.push(tx);
  }
  const groups = Array.from(map.values());
  groups.sort((a, b) => {
   const tA = Math.max(...a.items.map(i => mocThoiGian(i.createdAt)));
   const tB = Math.max(...b.items.map(i => mocThoiGian(i.createdAt)));
   return tB - tA;
  });
  return groups;
 }, [filteredTransactions]);

 // Phân trang cho danh sách phiếu — 20 phiếu/trang
 const TICKET_PAGE_SIZE = 20;
 const ticketPageCount = Math.max(1, Math.ceil(receiptGroups.length / TICKET_PAGE_SIZE));
 const currentTicketPage = Math.min(ticketPage, ticketPageCount);
 const paginatedTickets = receiptGroups.slice(
  (currentTicketPage - 1) * TICKET_PAGE_SIZE,
  currentTicketPage * TICKET_PAGE_SIZE
 );

 // ── Khối "Lịch sử Nhập kho" / "Lịch sử Xuất kho" ngay trong tab lập phiếu ──
 const phieuNhapKho = React.useMemo(() => nhomPhieuTheoLoai(ledgerSource, 'NHAP'), [ledgerSource]);
 const phieuXuatKho = React.useMemo(() => nhomPhieuTheoLoai(ledgerSource, 'XUAT'), [ledgerSource]);
 const hienLichSuPhieu = (tieuDe: string, icon: React.ReactNode, ds: any[], trang: number, doiTrang: (n: number) => void, coXuatCho: boolean, maKhoi: string) => {
  const SO_PHIEU_MOI_TRANG = 20;
  const soTrang = Math.max(1, Math.ceil(ds.length / SO_PHIEU_MOI_TRANG));
  const trangHien = Math.min(Math.max(1, trang), soTrang);
  const hienThi = ds.slice((trangHien - 1) * SO_PHIEU_MOI_TRANG, trangHien * SO_PHIEU_MOI_TRANG);
  return (
   <div className="bg-white rounded-lg border border-gray-100 shadow-sm mt-6" data-lich-su-phieu={maKhoi}>
    <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
     <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">{icon}{tieuDe}</h3>
     <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{ds.length} phiếu · mới nhất trước</span>
    </div>
    {loadingLedger && !allTxLoaded ? (
     <div className="py-10 text-center"><Loader2 size={22} className="animate-spin text-indigo-600 mx-auto" /></div>
    ) : ds.length === 0 ? (
     <div className="py-10 text-center text-[11px] font-bold uppercase tracking-widest text-slate-400">Chưa có phiếu nào</div>
    ) : (
     <>
      <div className="overflow-x-auto">
       <table className="w-full text-left border-collapse">
        <thead>
         <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100">
          <th className="px-4 py-3">Số phiếu</th>
          <th className="px-4 py-3">Ngày lập</th>
          <th className="px-4 py-3">Người lập</th>
          <th className="px-4 py-3">Dự án</th>
          <th className="px-4 py-3 text-center">Số loại</th>
          <th className="px-4 py-3 text-center">Tổng SL</th>
          {coXuatCho && <th className="px-4 py-3">Xuất cho</th>}
          <th className="px-4 py-3 text-center w-10"></th>
         </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-xs font-semibold">
         {hienThi.map((g: any) => {
          const first = g.items[0] || {};
          const moc = first.createdAt ? mocThoiGian(first.createdAt) : 0;
          const ngay = moc ? new Date(moc) : null;
          const tong = g.items.reduce((s: number, t: any) => s + (Number(t.quantity) || 0), 0);
          const duAns = Array.from(new Set(g.items.flatMap((t: any) => (t.projectId ? [t.projectId] : (t.projectIds || [])))
           .map((c: any) => String(c).trim()).filter(Boolean))) as string[];
          return (
           <tr key={g.ticketCode} onClick={() => setExpandedTicket(g.ticketCode)} className="cursor-pointer hover:bg-slate-100 transition-colors">
            <td className="px-4 py-3 font-mono font-black text-indigo-700 whitespace-nowrap">{g.ticketCode}</td>
            <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{ngay && !isNaN(ngay.getTime()) ? ngay.toLocaleString('vi-VN') : '—'}</td>
            <td className="px-4 py-3 text-slate-700">{first.createdBy || '—'}</td>
            <td className="px-4 py-3">
             {duAns.length > 0 ? (
              <span className="inline-flex flex-wrap gap-1">
               {duAns.slice(0, 3).map((c: string) => (
                <span key={c} title={laMaXuong(c) ? 'Xưởng (chung)' : tenDuAnCua(c) || c}
                 className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase ${laMaXuong(c) ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'}`}>
                 {laMaXuong(c) ? 'Xưởng (chung)' : c}
                </span>
               ))}
               {duAns.length > 3 && <span className="text-[9px] font-black text-slate-400">+{duAns.length - 3}</span>}
              </span>
             ) : <span className="text-slate-300">—</span>}
            </td>
            <td className="px-4 py-3 text-center font-black text-slate-800">{g.items.length}</td>
            <td className="px-4 py-3 text-center font-black text-slate-800">{fmt1(tong)}</td>
            {coXuatCho && (
             <td className="px-4 py-3">
              <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[9px] font-black uppercase inline-flex items-center gap-1">
               <User size={10} />{first.issuedToName || first.createdBy || '—'}
              </span>
             </td>
            )}
            <td className="px-4 py-3 text-center"><ChevronRight size={14} className="text-slate-400 inline" /></td>
           </tr>
          );
         })}
        </tbody>
       </table>
      </div>
      {soTrang > 1 && (
       <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-100">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
         Trang {trangHien} / {soTrang} — {ds.length} phiếu · 20 phiếu/trang
        </span>
        <div className="flex items-center gap-1.5">
         <button type="button" disabled={trangHien <= 1} onClick={() => doiTrang(trangHien - 1)}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">Trước</button>
         {getPageNumbers(soTrang, trangHien).map((p, idx) => typeof p === 'string' ? (
          <span key={`ls-${maKhoi}-${idx}`} className="px-1 text-slate-400 text-[10px]">...</span>
         ) : (
          <button key={p} type="button" onClick={() => doiTrang(p)}
           className={`min-w-[28px] h-7 rounded-lg text-[10px] font-black transition-colors cursor-pointer ${p === trangHien ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}>{p}</button>
         ))}
         <button type="button" disabled={trangHien >= soTrang} onClick={() => doiTrang(trangHien + 1)}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer">Sau</button>
        </div>
       </div>
      )}
     </>
    )}
   </div>
  );
 };

 // Về trang 1 khi tìm kiếm/lọc dữ liệu thay đổi
 useEffect(() => {
  setTicketPage(1);
 }, [historySearch, historyTypeFilter, issuedToFilter, historyProjectFilter, reqTimeFrom, reqTimeTo, transactions]);

 // Có đang bật bộ lọc/tìm kiếm cho lịch sử biến động không
 const isTxFiltersActive = React.useMemo(() =>
  !!(normalizeSearchText(historySearch) || historyTypeFilter !== 'all' || issuedToFilter || historyProjectFilter !== 'all' || reqTimeFrom || reqTimeTo),
  [historySearch, historyTypeFilter, issuedToFilter, historyProjectFilter, reqTimeFrom, reqTimeTo]
 );

 // Mở tab Sổ cái giao dịch: tải TOÀN BỘ kh_stockTransactions.
 // Trước đây danh sách phiếu chỉ lọc trên 150 giao dịch mới nhất (listener realtime)
 // nên lọc "Nhập kho" chỉ ra vài chục phiếu thay vì toàn bộ. KHÔNG dùng orderBy ở
 // server (doc thiếu createdAt sẽ bị loại) — sắp xếp mới nhất trước ở client.
 // `transactions` (150 dòng mới nhất) đổi → tải lại để số liệu không cũ.
 const canSoCaiDayDu = activeTab === 'history' || activeTab === 'import' || activeTab === 'export' || (activeTab === 'materials' && duAnLoc !== 'all');
 useEffect(() => {
  if (!canSoCaiDayDu || !xemLichSuKho) return;
  let cancelled = false;
  setLoadingLedger(true);
  (async () => {
   try {
    const snaps = await Promise.all(COLL_SO_KHO.map(async c => {
      const s = await getDocs(collection(db, c));
      return s.docs.map(d => ({ id: d.id, ...(d.data() as any), __coll: c } as StockTransaction));
    }));
    if (cancelled) return;
    const gop = gopTheoId(...snaps);
    setAllTxRows(sapXepMoiNhat(gop));
    setAllTxLoaded(true);
   } catch (err) {
    console.error('Lỗi khi tải toàn bộ sổ cái giao dịch:', err);
    if (!cancelled) setAllTxRows([]);
   } finally {
    if (!cancelled) setLoadingLedger(false);
   }
  })();
  return () => { cancelled = true; };
 }, [canSoCaiDayDu, isKeeper, isAccountant, transactions]);

 // Bảng biến động từng vật tư: phân trang SERVER-SIDE khi không lọc (effect 2a).
 // Khi CÓ tìm kiếm/bộ lọc: lọc trên toàn bộ dữ liệu đã tải (allTxRows) rồi phân trang client-side.
 const otherTransactions = React.useMemo(() => {
  // Chưa tải xong toàn bộ sổ và không lọc → dùng trang đã đọc từ server (txPageRows).
  const rows = allTxLoaded || isTxFiltersActive ? ledgerSource : txPageRows;
  const term = normalizeSearchText(historySearch);
  if (!term && historyTypeFilter === 'all' && !issuedToFilter && historyProjectFilter === 'all' && !reqTimeFrom && !reqTimeTo) return rows;
  return rows.filter(tx => {
   const projectStr = normalizeSearchText([
    ...(tx.projectIds || []),
    ...(tx.projectNames || []),
    tx.projectId || '',
    tx.projectName || ''
   ].filter(Boolean).join(' '));
   const matchSearch = khopTuKhoa([tenDongSoKho(tx), tx.materialName, tx.materialCode, maVatTuHienThi(tx.materialCode), tx.ticketCode, tx.projectId, tx.note, tx.issuedToName, projectStr], term);
   const matchType = historyTypeFilter === 'all' || tx.type === historyTypeFilter;
   const matchIssuedTo = !issuedToFilter || (tx.issuedToName || '') === issuedToFilter;
   const matchProject = historyProjectFilter === 'all' ||
    tx.projectId === historyProjectFilter ||
    (tx.projectIds || []).includes(historyProjectFilter);
   let matchTime = true;
   if (reqTimeFrom || reqTimeTo) {
    const txDate = tx.createdAt ? (typeof tx.createdAt === 'string' ? new Date(tx.createdAt) : tx.createdAt?.toDate?.() || null) : null;
    if (txDate) {
     if (reqTimeFrom && txDate < new Date(reqTimeFrom)) matchTime = false;
     if (reqTimeTo && txDate > new Date(reqTimeTo + 'T23:59:59')) matchTime = false;
    }
   }
   return matchSearch && matchType && matchIssuedTo && matchProject && matchTime;
  });
 }, [ledgerSource, allTxLoaded, isTxFiltersActive, txPageRows, historySearch, historyTypeFilter, issuedToFilter, historyProjectFilter, reqTimeFrom, reqTimeTo]);

 // Trang hiện tại: không lọc → đã load đúng 1 trang từ Firestore (TX_PAGE_SIZE dòng);
 // có lọc → phân trang client-side trên KẾT QUẢ LỌC GỘP
 const txFilteredTotal = otherTransactions.length;
 const txShowingFullSet = allTxLoaded || isTxFiltersActive;
 const txPageCount = Math.max(1, Math.ceil((txShowingFullSet ? txFilteredTotal : txTotal) / TX_PAGE_SIZE));
 const currentOtherPage = Math.min(otherPage, txPageCount);
 const txDisplayRows = otherTransactions.slice(
  (currentOtherPage - 1) * TX_PAGE_SIZE,
  currentOtherPage * TX_PAGE_SIZE
 );

 // Về trang 1 khi tìm kiếm/lọc lịch sử biến động thay đổi
 useEffect(() => {
  setOtherPage(1);
 }, [historySearch, historyTypeFilter, issuedToFilter, historyProjectFilter, reqTimeFrom, reqTimeTo]);

 // Danh sách dự án duy nhất từ projectEntries — dùng cho ô lọc dự án ở Sổ cái
 const projectOptions = React.useMemo(() => {
  const seen = new Set<string>();
  const list: { code: string; name: string }[] = [];
  for (const d of duAnHeThong) {
   if (!d.code || seen.has(d.code)) continue;
   seen.add(d.code);
   list.push({ code: d.code, name: d.name || d.code });
  }
  for (const p of projectEntries) {
   if (!p.projectCode || seen.has(p.projectCode)) continue;
   seen.add(p.projectCode);
   list.push({ code: p.projectCode, name: p.projectName || p.projectCode });
  }
  // Tự tạo dự án cha: nếu có ABC_B1, ABC_B2 → thêm ABC
  const parentCandidates = new Map<string, Set<string>>();
  for (const code of seen) {
   const underscoreIdx = code.indexOf('_');
   if (underscoreIdx > 0) {
    const parent = code.substring(0, underscoreIdx);
    if (!parentCandidates.has(parent)) parentCandidates.set(parent, new Set());
    parentCandidates.get(parent)!.add(code);
   }
  }
  for (const [parent, children] of parentCandidates) {
   if (children.size >= 2 && !seen.has(parent)) {
    seen.add(parent);
    list.push({ code: parent, name: `${parent} (tổng ${children.size} dự án)` });
   }
  }
  list.sort((a, b) => a.code.localeCompare(b.code, 'vi'));
  return list;
 }, [projectEntries, duAnHeThong]);

 // Thống kê hỗ trợ vẽ biểu đồ SVG
 const categoryStats = React.useMemo(() => {
 const stats: Record<string, { count: number; stock: number }> = {};
 nhomVatTu.forEach(cat => {
 stats[cat] = { count: 0, stock: 0 };
 });
 stats['Khác'] = { count: 0, stock: 0 };

 materials.forEach(m => {
 const cat = nhomVatTu.includes(m.category) ? m.category : 'Khác';
 if (!stats[cat]) stats[cat] = { count: 0, stock: 0 };
 stats[cat].count++;
 stats[cat].stock += m.currentStock || 0;
 });

 return Object.entries(stats).map(([category, val]) => ({
 category,
 ...val
 })).filter(v => v.count > 0);
 }, [materials]);

 const lowStockAlerts = React.useMemo(() => {
 // Chỉ cảnh báo vật tư đã đặt mức tồn tối thiểu; danh mục có hàng nghìn mã chưa đặt
 // mức (minStock = 0) nên không tính, tránh báo động giả.
 return materials.filter(m => m.status === 'active' && (Number(m.minStock) || 0) > 0 && (Number(m.currentStock) || 0) <= (Number(m.minStock) || 0));
 }, [materials]);

 // Lọc danh sách yêu cầu xuất theo người + thời gian + vượt BOM
 /** Mã phiếu xuất kho của một đề nghị đã duyệt — lưu trên đề nghị; phiếu cũ thì dò giao dịch xuất theo đề nghị / thời điểm duyệt */
 const maPhieuXuatCua = (r: any): string => {
  if (r?.maPhieuXuat) return r.maPhieuXuat;
  if (r?.status !== 'approved') return '';
  const t = transactions.find(x => (x as any).deNghiXuatId === r.id);
  if (t?.ticketCode) return t.ticketCode;
  const moc = r.approvedAt ? new Date(r.approvedAt).getTime() : NaN;
  if (isNaN(moc)) return '';
  const duAn = new Set<string>([r.projectCode, ...(r.items || []).map((i: any) => i.projectCode)].filter(Boolean));
  const gan = transactions.find(x => x.type === 'EXPORT_REQUEST' && x.ticketCode && duAn.has(String(x.projectId || ''))
   && Math.abs(mocThoiGian(x.createdAt) - moc) < 120000);
  return gan?.ticketCode || '';
 };
 const filteredStockRequests = stockRequests.filter(r => {
  if (reqBomFilter === 'over' && !laPhieuVuotBom(r)) return false;
  if (reqTim.trim()) {
   const chuoi = [maPhieuXuatCua(r), r.projectCode, r.projectName, r.createdByName, r.requestedBy, r.issuedToName, r.notes, r.tuDNCCSo, r.tuDNVTSo,
    ...(r.items || []).flatMap((i: any) => [i.name, i.materialName, i.materialCode, i.projectCode])].filter(Boolean);
   if (!khopTuKhoa(chuoi, reqTim)) return false;
  }
  if (reqPersonFilter) {
   const rp = r.createdByName || r.requestedBy || '';
   if (rp !== reqPersonFilter) return false;
  }
  if (reqTimeFrom || reqTimeTo) {
   const rd = r.createdAt ? (typeof r.createdAt.toDate === 'function' ? r.createdAt.toDate() : new Date(r.createdAt)) : null;
   if (!rd) return false;
   if (reqTimeFrom) {
    const from = new Date(reqTimeFrom);
    if (rd < from) return false;
   }
   if (reqTimeTo) {
    const to = new Date(reqTimeTo + 'T23:59:59');
    if (rd > to) return false;
   }
  }
  return true;
 });

 // Phân trang cho danh sách yêu cầu xuất
 const REQ_PAGE_SIZE = 20;
 // Đang xử lý: chờ Giám đốc nhà máy duyệt + đã duyệt chờ thủ kho lập phiếu xuất
 const dangXuLyYCX = (r: any) => r.status === 'pending' || r.status === 'cho_xuat';
 const reqPendingFiltered = filteredStockRequests.filter(dangXuLyYCX);
 const reqDoneFiltered = filteredStockRequests.filter(r => r.status === 'approved');
 const reqRejectedFiltered = filteredStockRequests.filter(r => r.status === 'rejected');
 const reqPendingPageCount = Math.max(1, Math.ceil(reqPendingFiltered.length / REQ_PAGE_SIZE));
 const reqDonePageCount = Math.max(1, Math.ceil(reqDoneFiltered.length / REQ_PAGE_SIZE));
 const reqRejectedPageCount = Math.max(1, Math.ceil(reqRejectedFiltered.length / REQ_PAGE_SIZE));
 const paginatedReqPending = reqPendingFiltered.slice((reqPendingPage - 1) * REQ_PAGE_SIZE, reqPendingPage * REQ_PAGE_SIZE);
 const paginatedReqDone = reqDoneFiltered.slice((reqDonePage - 1) * REQ_PAGE_SIZE, reqDonePage * REQ_PAGE_SIZE);
 const paginatedReqRejected = reqRejectedFiltered.slice((reqRejectedPage - 1) * REQ_PAGE_SIZE, reqRejectedPage * REQ_PAGE_SIZE);
 useEffect(() => {
  setReqPendingPage(1);
  setReqDonePage(1);
  setReqRejectedPage(1);
 }, [stockRequests, reqPersonFilter, reqTimeFrom, reqTimeTo, reqBomFilter]);

 // Dò phiếu yêu cầu xuất theo nội dung thông báo cũ (chưa lưu refId)
 function timYeuCauXuatTheoThongBao(title: string, content: string, luc: number) {
  const ds = stockRequests;
  if (!ds.length) return null;
  const tieuDe = title.trim();
  const noiDung = content.trim();
  const layMoc = (r: any) => {
   const v = r.gdDuyetLuc || r.approvedAt || r.createdAt;
   if (!v) return 0;
   if (typeof v?.toDate === 'function') return v.toDate().getTime();
   if (typeof v === 'string') { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
   if (v instanceof Date) return v.getTime();
   return Number(v) || 0;
  };
  const layMocTao = (r: any) => {
   const v = r.createdAt;
   if (!v) return 0;
   if (typeof v?.toDate === 'function') return v.toDate().getTime();
   if (typeof v === 'string') { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
   if (v instanceof Date) return v.getTime();
   return Number(v) || 0;
  };
  const chonGanNhat = (ung: any[], lay: (r: any) => number = layMoc) => {
   if (!ung.length) return null;
   if (!luc) return ung[0];
   return [...ung].sort((a, b) => Math.abs((lay(a) || 0) - luc) - Math.abs((lay(b) || 0) - luc))[0];
  };
  const khopNguoi = (r: any, ten: string) => {
   if (!ten) return true;
   return [r.createdByName, r.requestedBy].filter(Boolean).map((x: any) => String(x).trim())
    .some(x => x === ten || x.includes(ten) || ten.includes(x));
  };
  const chuan = (s: any) => String(s || '').trim();
  const khopDuAn = (r: any, ma: string) => {
   const maChuan = chuan(ma);
   if (!maChuan) return true;
   return chuan(r.projectCode) === maChuan || (r.projectCodes || []).some((x: any) => chuan(x) === maChuan)
    || (r.items || []).some((i: any) => chuan(i.projectCode) === maChuan);
  };
  if (/Phiếu yêu cầu xuất đã duyệt/i.test(tieuDe)) {
   const m = noiDung.match(/xuất\s+(\d+)\s+loại vật tư\s+cho\s+(.+?)(?:\s+của\s+([^.]+?))?\./i);
   const soDong = m ? Number(m[1]) : 0;
   const maDuAn = m ? m[2] : '';
   const nguoi = m && m[3] ? m[3].trim() : '';
   let ung = ds.filter(r => r.status === 'cho_xuat' && (!soDong || (r.items || []).length === soDong) && khopDuAn(r, maDuAn) && khopNguoi(r, nguoi));
   if (!ung.length) ung = ds.filter(r => r.status === 'cho_xuat' && khopDuAn(r, maDuAn) && khopNguoi(r, nguoi));
   if (!ung.length) ung = ds.filter(r => r.status === 'cho_xuat' && khopDuAn(r, maDuAn));
   if (!ung.length) {
    // Phiếu đã xử lý xong (đã cấp phát / từ chối): vẫn mở đúng phiếu trong lịch sử
    ung = ds.filter(r => (!soDong || (r.items || []).length === soDong) && khopDuAn(r, maDuAn) && khopNguoi(r, nguoi));
    if (!ung.length) ung = ds.filter(r => (r.items || []).length === soDong && khopNguoi(r, nguoi));
    if (!ung.length) ung = ds.filter(r => khopDuAn(r, maDuAn));
   }
   return chonGanNhat(ung);
  }
  if (/Kế hoạch đề nghị xuất kho/i.test(tieuDe)) {
   const m = noiDung.match(/duyệt\s+([A-Z0-9_-]+)\s+—\s+đề nghị xuất\s+(\d+)\s+mã/i);
   const soDP = m ? m[1] : '';
   const soDong = m ? Number(m[2]) : 0;
   const maDuAn = tieuDe.replace(/^.*?cho\s+/i, '').trim();
   let ung = ds.filter(r => r.boPhanLap === 'ke_hoach' && (!soDong || (r.items || []).length === soDong)
    && khopDuAn(r, maDuAn) && (!soDP || r.tuDNCCSo === soDP || r.tuDNVTSo === soDP || String(r.notes || '').includes(soDP)));
   if (!ung.length) ung = ds.filter(r => r.boPhanLap === 'ke_hoach' && khopDuAn(r, maDuAn));
   if (!ung.length) {
    ung = ds.filter(r => !soDong || (r.items || []).length === soDong);
   }
   return chonGanNhat(ung, layMocTao);
  }
  const mt = tieuDe.match(/^Phiếu yêu cầu xuất\s+(\d+)\s+mã vật tư\s+·\s+(.+)$/i);
  if (mt) {
   const soDong = Number(mt[1]);
   const duAn = mt[2].trim();
   const nhieuDuAn = /^\d+\s+dự án$/i.test(duAn);
   const mn = noiDung.match(/^(.+?)\s+yêu cầu xuất/i);
   const nguoi = mn ? mn[1].trim() : '';
   const maVatTu = Array.from(noiDung.matchAll(/([A-Z0-9][A-Z0-9_-]{2,})\s*×/g)).map(x => x[1].toUpperCase());
   const loc = (them: (r: any) => boolean) => ds.filter(r => (r.status === 'pending' || r.status === 'cho_xuat')
    && (r.items || []).length === soDong && khopNguoi(r, nguoi) && them(r));
   const locTatCa = (them: (r: any) => boolean) => ds.filter(r => (r.items || []).length === soDong && khopNguoi(r, nguoi) && them(r));
   const khopMa = (r: any) => maVatTu.length === 0 || maVatTu.every(ma => (r.items || []).some((i: any) => String(i.materialCode || '').toUpperCase() === ma));
   let ung = loc(r => !nhieuDuAn && khopDuAn(r, duAn) && khopMa(r));
   if (!ung.length) ung = loc(r => !nhieuDuAn && khopDuAn(r, duAn));
   if (!ung.length) ung = loc(() => true);
   // Phiếu đã xử lý xong: vẫn mở đúng phiếu theo dự án + người + mã vật tư + thời điểm tạo
   if (!ung.length) ung = locTatCa(r => !nhieuDuAn && khopDuAn(r, duAn) && khopMa(r));
   if (!ung.length) ung = locTatCa(() => true);
   if (!ung.length) ung = ds.filter(r => khopNguoi(r, nguoi) && (r.items || []).length === soDong);
   return chonGanNhat(ung, layMocTao);
  }
  return null;
 }

 // Thông báo cũ: chờ danh sách yêu cầu xuất tải xong để dò đúng phiếu
 useEffect(() => {
  if (!choTbYCX || loadingRequests) return;
  const r = timYeuCauXuatTheoThongBao(choTbYCX.t || '', choTbYCX.c || '', choTbYCX.luc || 0);
  if (r?.id) setChoMoYCX(String(r.id));
  setChoTbYCX(null);
 }, [choTbYCX, loadingRequests, stockRequests]);

 // Mở tab Yêu cầu xuất và nhảy tới đúng phiếu cần xử lý
 useEffect(() => {
  if (!choMoYCX) return;
  if (loadingRequests) return;
  const r = stockRequests.find(x => x.id === choMoYCX);
  if (!r) { setChoMoYCX(''); return; }
  setActiveTab('requests');
  setReqTim(''); setReqPersonFilter(''); setReqTimeFrom(''); setReqTimeTo(''); setReqBomFilter('all');
  if (r.status === 'approved') {
   const i = stockRequests.filter(x => x.status === 'approved').findIndex(x => x.id === r.id);
   setReqDonePage(Math.max(1, Math.floor(i / 20) + 1));
  } else if (r.status === 'rejected') {
   const i = stockRequests.filter(x => x.status === 'rejected').findIndex(x => x.id === r.id);
   setReqRejectedPage(Math.max(1, Math.floor(i / 20) + 1));
   setHienTuChoi(true);
  } else {
   const i = stockRequests.filter(x => x.status === 'pending' || x.status === 'cho_xuat').findIndex(x => x.id === r.id);
   setReqPendingPage(Math.max(1, Math.floor(i / 20) + 1));
  }
  setDiemNhanYCX(r.id);
  setChoMoYCX('');
 }, [choMoYCX, loadingRequests, stockRequests]);
 useEffect(() => {
  if (!diemNhanYCX) return;
  const t = setTimeout(() => {
   const el = document.querySelector(`[data-yeu-cau-xuat="${String(diemNhanYCX).replace(/"/g, '\\"')}"]`);
   if (el && typeof (el as HTMLElement).scrollIntoView === 'function') (el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 220);
  return () => clearTimeout(t);
 }, [diemNhanYCX, activeTab, reqPendingPage, reqDonePage, reqRejectedPage, stockRequests]);
 useEffect(() => {
  if (!diemNhanYCX) return;
  const t = setTimeout(() => setDiemNhanYCX(''), 5000);
  return () => clearTimeout(t);
 }, [diemNhanYCX]);

 // ─── Modal chi tiết vật tư: nạp TOÀN BỘ biến động của vật tư khi mở (bản cũ) ───
 useEffect(() => {
  if (!selectedMaterial) { setMaterialTxRows([]); setMaterialTxPage(1); setMaterialTxTypeFilter('all'); return; }
  let cancelled = false;
  setLoadingMaterialTx(true);
  (async () => {
   try {
    const snaps = await Promise.all(COLL_SO_KHO.map(c => getDocs(query(
     collection(db, c),
     where('materialId', '==', selectedMaterial.id),
     orderBy('createdAt', 'desc')
    ))));
    if (cancelled) return;
    setMaterialTxRows(gopMoiNhat(...snaps.map(s => s.docs.map(d => ({ id: d.id, ...d.data() } as StockTransaction)))));
   } catch (err) {
    console.error('Lỗi khi tải biến động của vật tư:', err);
    if (!cancelled) setMaterialTxRows([]);
   } finally {
    if (!cancelled) setLoadingMaterialTx(false);
   }
  })();
  return () => { cancelled = true; };
 }, [selectedMaterial?.id]);

 const materialTxFiltered = React.useMemo(() =>
  materialTxTypeFilter === 'all'
   ? materialTxRows
   : materialTxRows.filter(tx => tx.type === materialTxTypeFilter),
  [materialTxRows, materialTxTypeFilter]
 );
 const materialTxPageCount = Math.max(1, Math.ceil(materialTxFiltered.length / MATERIAL_TX_PAGE_SIZE));
 const materialTxCurrentPage = Math.min(materialTxPage, materialTxPageCount);
 const materialTxDisplay = materialTxFiltered.slice(
  (materialTxCurrentPage - 1) * MATERIAL_TX_PAGE_SIZE,
  materialTxCurrentPage * MATERIAL_TX_PAGE_SIZE
 );
 // Phân loại vào/ra: dữ liệu thực tế có thể chứa type ngoài enum (IN, OUT_PROJECT, OUT_OTHER...)
 const txIsInType = (t: string) => t === 'IMPORT' || t === 'IMPORT_INITIAL' || t === 'IN' || t.startsWith('IMPORT');
 const txIsOutType = (t: string) => t === 'EXPORT' || t === 'EXPORT_REQUEST' || t === 'OUT_PROJECT' || t === 'OUT_OTHER' || t.startsWith('OUT');
 const materialTxIn = materialTxFiltered.reduce((s, tx) => s + (txIsInType(String(tx.type)) ? Number(tx.quantity) || 0 : 0), 0);
 const materialTxOut = materialTxFiltered.reduce((s, tx) => s + (txIsOutType(String(tx.type)) ? Number(tx.quantity) || 0 : 0), 0);

 return (
 <div className="space-y-6 pb-24 lg:pb-8">
 {/* Khung tiêu đề đầu trang */}
 <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-4 rounded-xl border border-gray-100 shadow-sm">
 <div>
 <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
 <Boxes className="text-indigo-600 animate-pulse font-bold" size={24} />  Hệ Thống Quản Lý Kho
 </h1>
 <p className="text-xs text-slate-500 mt-0.5">
 Quản lý tập trung tệp vật tư, xuất nhập chứng từ, phê duyệt yêu cầu phụ kiện xưởng và kiểm kê chênh lệch
 </p>
 </div>

 {/* Navigation Tabs - Phân quyền */}
 <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start lg:self-center flex-wrap gap-1">
 <button 
 onClick={() => setActiveTab('dashboard')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'dashboard' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <BarChart3 size={14} />
 Tổng quan
 </button>

 <button 
 onClick={() => setActiveTab('materials')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'materials' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <Tag size={14} />
 Vật tư trung tâm
 </button>

 <button 
 onClick={() => setActiveTab('bom')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'bom' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <Boxes size={14} />
 Vật tư BOM
 </button>

 <button 
 onClick={() => setActiveTab('requests')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 relative ${activeTab === 'requests' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <FileText size={14} />
 Yêu cầu xuất
 {stockRequests.some(r => (r.status === 'pending' && duyetYCX) || (r.status === 'cho_xuat' && isKeeper)) && (
 <span className="absolute top-1 right-1 w-2 h-2 bg-rose-500 rounded-full animate-ping" />
 )}
 </button>

 <button 
 onClick={() => setActiveTab('ccdc')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'ccdc' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <User size={14} />
 Cấp phát CCDC
 {dongCapPhatCCDC.length > 0 && <span className={`px-1.5 rounded-lg text-[9px] font-mono ${activeTab === 'ccdc' ? 'bg-white/20' : 'bg-violet-100 text-violet-700'}`}>{dongCapPhatCCDC.length}</span>}
 </button>

 {xemLichSuKho && (
 <>
 <button 
 onClick={() => setActiveTab('import')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'import' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <ArrowDownLeft size={14} />
 Nhập kho
 </button>

 <button 
 onClick={() => setActiveTab('export')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'export' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <ArrowUpRight size={14} />
 Xuất kho
 </button>
 </>
 )}
 {isKeeper && (
 <button 
 onClick={() => setActiveTab('stocktake')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'stocktake' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'}`}
 >
 <CheckSquare size={14} />
 Kiểm kê
 </button>
 )}

 {xemLichSuKho && (
 <button 
 onClick={() => setActiveTab('history')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'history' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 hover:bg-indigo-200'}`}
 >
 <History size={14} />
 Sổ cái giao dịch
 </button>
 )}
 </div>
 </div>

 {feedback && (
 <div className={`p-4 rounded-lg flex items-center gap-3 animate-in fade-in zoom-in-95 text-xs font-bold uppercase tracking-tight shadow-sm border ${
 feedback.success ? 'bg-emerald-100 border-emerald-200 text-emerald-800' : 'bg-rose-100 border-rose-200 text-rose-800'
 }`}>
 {feedback.success ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-rose-600" />}
 <span>{feedback.msg}</span>
 </div>
 )}

 {/* HIỂN THỊ NỘI DUNG TỪNG TAB */}
 <AnimatePresence mode="wait">
 <motion.div
 key={activeTab}
 initial={{ opacity: 0, y: 10 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: -10 }}
 transition={{ duration: 0.15 }}
 className="text-slate-800"
 >
 {/******************************** TAB 1: DASHBOARD OVERVIEW ********************************/}
 {activeTab === 'dashboard' && (
 <div className="space-y-6">
 {/* Thẻ đếm vắn tắt */}
 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
 <div className="bg-white p-5 rounded-lg border border-gray-100 flex items-center gap-4 shadow-sm">
 <div className="p-3 bg-indigo-100 text-indigo-700 rounded-lg">
 <Boxes size={22} />
 </div>
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">Mã Vật Tư</span>
 <span className="text-xl font-black text-slate-800 leading-none">{materials.length} loại</span>
 <span className="text-[10px] font-bold text-slate-500 block mt-1">
 {materials.filter(m => m.status !== 'inactive').length} đang dùng · {materials.filter(m => (Number(m.currentStock) || 0) > 0).length} còn tồn
 </span>
 </div>
 </div>

 <div className="bg-white p-5 rounded-lg border border-gray-100 flex items-center gap-4 shadow-sm">
 <div className="p-3 bg-emerald-100 text-emerald-700 rounded-lg">
 <Package size={22} />
 </div>
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">Tổng Số Lượng Tồn</span>
 <span className="text-xl font-black text-emerald-600 leading-none">
 {materials.reduce((sum, item) => sum + (item.currentStock || 0), 0).toLocaleString()} DVT
 </span>
 </div>
 </div>

 <div className="bg-white p-5 rounded-lg border border-gray-100 flex items-center gap-4 shadow-sm">
 <div className="p-3 bg-amber-100 text-amber-700 rounded-lg">
 <AlertTriangle size={22} className="text-amber-600" />
 </div>
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">Tồn Dưới Mức An Toàn</span>
 <span className="text-xl font-black text-amber-600 leading-none">{lowStockAlerts.length} dòng</span>
 </div>
 </div>

 <div className="bg-white p-5 rounded-lg border border-gray-100 flex items-center gap-4 shadow-sm">
 <div className="p-3 bg-slate-100 text-slate-700 rounded-lg">
 <History size={22} />
 </div>
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">Giao Dịch (150 Phiếu Gần Nhất)</span>
 <span className="text-xl font-black text-slate-800 leading-none">{transactions.length} lệnh</span>
 </div>
 </div>
 </div>

 {/* Tồn kho theo 3 loại kho */}
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 {thongKeLoaiKho.map(l => (
 <button key={l.ma} type="button" onClick={() => { setLoaiKhoFilter(l.ma); setActiveTab(l.ma === 'ccdc' && l.dangCap > 0 ? 'ccdc' : 'materials'); }}
 className={`text-left bg-white p-5 rounded-lg border border-gray-100 border-l-4 ${l.vien} shadow-sm hover:border-gray-200 transition-all cursor-pointer`}>
 <span className={`inline-block px-2 py-0.5 rounded-lg border text-[9px] font-black uppercase ${l.nhan}`}>{l.ten}</span>
 <div className="mt-3 flex items-end gap-6">
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">Mã vật tư</span>
 <span className="text-xl font-black text-slate-800 leading-none">{l.soMa}</span>
 </div>
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">Còn tồn</span>
 <span className="text-xl font-black text-emerald-600 leading-none">{l.conTon}</span>
 </div>
 <div>
 <span className="text-[10px] text-gray-400 font-extrabold uppercase block leading-none mb-1">{l.ma === 'ccdc' ? 'Đang cấp phát' : 'Dưới mức'}</span>
 <span className={`text-xl font-black leading-none ${l.ma === 'ccdc' ? 'text-violet-700' : 'text-amber-600'}`}>{l.ma === 'ccdc' ? fmt1(l.dangCap) : l.duoiMuc}</span>
 </div>
 </div>
 <p className="text-[10px] font-semibold text-slate-500 mt-3 leading-snug">{l.quyTacXuat}</p>
 </button>
 ))}
 </div>
 {vatTuChuaPhanLoai.length > 0 && (
 <div className="bg-rose-100 border border-rose-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <p className="text-xs font-bold text-rose-800">
 <AlertTriangle size={14} className="inline -mt-0.5 mr-1.5" />
 {vatTuChuaPhanLoai.length} vật tư chưa được phân loại kho — chưa xuất được cho tới khi gán loại.
 </p>
 {isKeeper && (
 <button type="button" onClick={handlePhanLoaiTheoGoiY} disabled={dangPhanLoai}
 className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0">
 {dangPhanLoai ? <Loader2 size={12} className="animate-spin" /> : <Tag size={12} />} Phân loại theo gợi ý
 </button>
 )}
 </div>
 )}

 {/* Layout lưới chính */}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
 
 {/* Biểu đồ phân lượng vật tư SVG */}
 <div className="lg:col-span-4 bg-white p-6 rounded-lg border border-gray-100 shadow-sm select-none">
 <h3 className="text-xs font-black uppercase text-indigo-900 tracking-wider mb-4">Cơ cấu tồn kho theo loại vật tư</h3>
 
 {categoryStats.length > 0 ? (
 <div className="flex flex-col items-center">
 {/* Biểu đồ tròn SVG thủ công */}
 <svg width="180" height="180" viewBox="0 0 100 100" className="transform -rotate-90">
 {(() => {
 let accumulatedPercent = 0;
 const totalStock = categoryStats.reduce((s, c) => s + c.stock, 0) || 1;
 const colors = ['#2249F5', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#64748b'];

 return categoryStats.map((stat, idx) => {
 const percent = (stat.stock / totalStock) * 100;
 const startAngle = (accumulatedPercent * 360) / 100;
 const endAngle = ((accumulatedPercent + percent) * 360) / 100;
 accumulatedPercent += percent;

 // Chuyển sang radian
 const radX1 = Math.cos((startAngle * Math.PI) / 180) * 40 + 50;
 const radY1 = Math.sin((startAngle * Math.PI) / 180) * 40 + 50;
 const radX2 = Math.cos((endAngle * Math.PI) / 180) * 40 + 50;
 const radY2 = Math.sin((endAngle * Math.PI) / 180) * 40 + 50;

 const largeArcFlag = percent > 50 ? 1 : 0;

 if (percent >= 100) {
 return <circle key={idx} cx="50" cy="50" r="40" fill="none" stroke={colors[idx % colors.length]} strokeWidth="16" />;
 }

 return (
 <path
 key={idx}
 d={`M 50 50 L ${radX1} ${radY1} A 40 40 0 ${largeArcFlag} 1 ${radX2} ${radY2} Z`}
 fill={colors[idx % colors.length]}
 className="transition-all hover:scale-105 origin-center cursor-pointer"
 />
 );
 });
 })()}
 {/* Ring rỗng ở ruột tạo biểu đồ doughnut */}
 <circle cx="50" cy="50" r="24" fill="#ffffff" />
 </svg>

 {/* Chú giải thông số */}
 <div className="w-full mt-6 space-y-2 text-xs font-semibold uppercase text-slate-600">
 {categoryStats.map((stat, idx) => {
 const totalStock = categoryStats.reduce((s, c) => s + c.stock, 0) || 1;
 const colors = ['#2249F5', '#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#64748b'];
 return (
 <div key={idx} className="flex items-center justify-between">
 <div className="flex items-center gap-1.5">
 <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: colors[idx % colors.length] }} />
 <span>{stat.category}</span>
 </div>
 <span className="font-mono text-slate-800 font-extrabold">
 {stat.stock.toLocaleString()} ({((stat.stock / totalStock) * 100).toFixed(1)}%)
 </span>
 </div>
 );
 })}
 </div>
 </div>
 ) : (
 <div className="py-20 text-center text-slate-300 font-bold uppercase tracking-wider text-[11px]">Chưa phát sinh tồn kho để đo đạc</div>
 )}
 </div>

 {/* Bổ sung bù BOM (Hiện danh sách vật tư thiếu hụt từ Bom dự án) */}
 <div className="lg:col-span-8 bg-white p-6 rounded-lg border border-gray-100 shadow-sm flex flex-col h-[400px]">
 <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4 shrink-0">
 <h3 className="text-xs font-black uppercase text-indigo-900 tracking-wider flex items-center gap-2">
 <AlertTriangle className="text-rose-500 animate-bounce" size={15} />
 Bổ sung bù BOM (Vật tư thiếu hụt từ BOM dự án)
 </h3>
 <span className="px-2.5 py-0.5 bg-rose-100 text-rose-600 rounded-lg text-[10px] font-black uppercase leading-none">
 {deficientBomItems.length} Mã Cần Nhập Thêm
 </span>
 </div>

 <div className="flex-1 overflow-y-auto divide-y divide-slate-100 pr-2">
 {deficientBomItems.length > 0 ? (
 deficientBomItems.map((item, idx) => {
 const missingTotalInProjects = Object.values(item.projects).reduce((sum, p) => sum + Math.max(0, p.neededQty - p.issuedQty), 0);
 const deficit = missingTotalInProjects - item.currentStock;
 
 // Lấy danh sách các dự án đang thiếu
 const deficitProjects = Object.entries(item.projects)
 .filter(([_, p]) => p.neededQty > p.issuedQty)
 .map(([code]) => code)
 .join(', ');

 return (
 <div key={idx} className="py-3 flex items-center justify-between text-xs font-semibold uppercase">
 <div>
 <p className="font-extrabold text-slate-800 tracking-tight leading-none mb-1">{item.materialName}</p>
 <p className="text-[9px] font-mono font-normal text-slate-400">
 Mã: <MaVatTuCopy ma={maVatTuHienThi(item.materialCode)} iconSize={10} /> | Dự án: <span className="font-black text-indigo-600">{deficitProjects || 'N/A'}</span>
 </p>
 </div>
 
 <div className="text-right flex items-center gap-4">
 <div>
 <p className="text-[9px] text-gray-400 font-normal">Nhu cầu BOM chưa cấp: <span className="font-black text-slate-600">{fmt1(missingTotalInProjects)} {item.unit}</span></p>
 <p className="text-[10px] font-black text-rose-600">Hiện có: {fmt1(item.currentStock)} {item.unit}</p>
 </div>
 <span className="px-2.5 py-1 text-[10px] font-black bg-rose-100 text-rose-600 rounded-lg tracking-wider">
 THIẾU {fmt1(deficit)} {item.unit}
 </span>
 </div>
 </div>
 );
 })
 ) : (
 <div className="h-full flex flex-col items-center justify-center text-slate-400 p-8 space-y-2">
 <CheckCircle2 size={36} className="text-emerald-500" />
 <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Tất cả vật tư thiết kế BOM đều đáp ứng đủ nhu cầu!</span>
 </div>
 )}
 </div>
 </div>
 </div>
 </div>
 )}

 {/******************************** TAB 2: DANH MỤC VẬT TƯ TRUNG TÂM ********************************/}
 {activeTab === 'materials' && (
 <div className="space-y-6">
 <div className="bg-white p-4 rounded-lg border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
 
 {/* Lọc & Tìm kiếm */}
 <div className="flex items-center gap-3 flex-1 flex-wrap">
 <div className="relative w-full max-w-sm">
 <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
 <input 
 type="text"
 placeholder="Tìm mã hoặc tên vật tư..."
 className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-indigo-500 bg-slate-100/50"
 value={searchTerm}
 onChange={e => setSearchTerm(e.target.value)}
 />
 </div>

 <select
 value={categoryFilter}
 onChange={e => setCategoryFilter(e.target.value)}
 className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none cursor-pointer"
 >
 <option value="all">Tất cả Nhóm vật tư</option>
 {nhomVatTu.map(cat => <option key={cat} value={cat}>{cat}</option>)}
 </select>

 <div className="w-56" data-loc-du-an>
 <ProjectFilterSelect value={duAnLoc} onChange={v => setDuAnLoc(v || 'all')} options={allProjectOptions} placeholder="Lọc theo dự án…" />
 </div>

 <select
 value={tonLoc}
 onChange={e => setTonLoc(e.target.value as any)}
 data-loc-ton
 className={`border rounded-lg px-3 py-2 text-xs font-bold outline-none cursor-pointer ${tonLoc === 'con_ton' ? 'bg-white border-slate-200 text-slate-700' : 'bg-amber-100 border-amber-300 text-amber-800'}`}
 >
 <option value="con_ton">{`Vật tư còn tồn kho (${demTon.con_ton})`}</option>
 <option value="duoi_nguong">{`Dưới ngưỡng tối thiểu (${demTon.duoi_nguong})`}</option>
 </select>
 {(duAnLoc !== 'all' || tonLoc !== 'con_ton') && (
 <button type="button" onClick={() => { setDuAnLoc('all'); setTonLoc('con_ton'); }} className="text-[11px] font-black text-rose-600 hover:underline cursor-pointer">Bỏ lọc</button>
 )}
 </div>

 {/* Hành vi thêm mới & Import Excel */}
 {isKeeper && (
 <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
 <button
 onClick={() => setShowKhaiBaoMa(true)}
 title="Tự sinh mã theo mã nhóm + tên / quy cách, có tồn ban sơ"
 className="px-4 py-2 bg-white border border-indigo-600 text-indigo-700 hover:bg-indigo-50 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
 >
 <Package size={15} />
 Thêm mã vật tư
 </button>

 {/* Import Excel */}
 <div className="relative flex items-center gap-1.5">
 <label title="Excel cần các cột: Mã vật tư, Tên vật tư, Nhóm vật tư. Khớp theo mã vật tư, cập nhật tên / nhóm mới; không thay đổi số lượng tồn kho." className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all">
 <FileSpreadsheet size={15} className="text-emerald-600" />
 <span>Đồng bộ Excel danh mục</span>
 <input 
 type="file"
 accept=".xlsx, .xls"
 ref={excelFileInputRef}
 onChange={handleExcelImportSelection}
 className="hidden"
 />
 </label>
 </div>
 </div>
 )}
 </div>

 {/* Excel Import Modal Preview */}
 {excelImportFile && (
 <div className="bg-amber-100 border border-amber-200 p-4 rounded-lg flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-bold shadow-sm">
 <div className="flex items-center gap-2">
 <CheckSquare size={16} className="text-amber-600 animate-bounce" />
 <span>File được chọn: <code className="bg-white px-2 py-1 rounded-lg text-indigo-700 font-mono font-black">{excelImportFile.name}</code></span>
 </div>
 <div className="flex items-center gap-2 shrink-0">
 <button
 onClick={() => {
 setExcelImportFile(null);
 if (excelFileInputRef.current) excelFileInputRef.current.value = '';
 }}
 className="px-3 py-1.5 bg-slate-200 text-slate-700 rounded-lg hover:bg-slate-300 pointer-events-auto"
 >
 Huỷ bỏ
 </button>
 <button
 onClick={runExcelWarehouseImport}
 disabled={isSubmitting}
 className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-black flex items-center gap-1 shadow cursor-pointer"
 >
 {isSubmitting ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
 BẮT ĐẦU ĐỒNG BỘ KHO
 </button>
 </div>
 </div>
 )}

 {excelImportResult && (
 <div className="p-4 bg-slate-100 border border-gray-100 rounded-lg text-xs space-y-3">
 <h4 className="font-black uppercase tracking-wide text-indigo-900 flex items-center gap-1.5">
 <CheckCircle2 size={15} className="text-emerald-500" />
 Kết quả đồng bộ tệp Excel gần nhất
 </h4>
 <div className="grid grid-cols-3 gap-4 bg-white p-3 border border-gray-100 rounded-lg text-center font-bold">
 <div>
 <p className="text-[10px] text-gray-400 uppercase">Tổng số dòng</p>
 <p className="text-base font-black text-indigo-900">{excelImportResult.total}</p>
 </div>
 <div>
 <p className="text-[10px] text-emerald-500 uppercase">Đồng bộ thành công</p>
 <p className="text-base font-black text-emerald-600">{excelImportResult.success}</p>
 </div>
 <div>
 <p className="text-[10px] text-rose-500 uppercase">Dòng Lỗi / Bỏ qua</p>
 <p className="text-base font-black text-rose-600">{excelImportResult.fail}</p>
 </div>
 </div>

 {excelImportResult.errors.length > 0 && (
 <div className="space-y-1">
 <p className="font-extrabold text-rose-600 uppercase text-[9px]">Chi tiết lỗi tệp:</p>
 <div className="max-h-24 overflow-y-auto bg-rose-100 p-2 text-[10px] font-mono text-rose-800 rounded-lg leading-relaxed">
 {excelImportResult.errors.map((e, i) => <p key={i}>• {e}</p>)}
 </div>
 </div>
 )}
 </div>
 )}

 {/* Lọc theo loại kho */}
 <div className="flex flex-wrap items-center gap-2">
 {[{ ma: 'all', ten: 'Tất cả', so: dsTheoTon.length, nhan: 'bg-slate-100 text-slate-700 border-slate-200' },
 ...thongKeLoaiKho.map(l => ({ ma: l.ma, ten: l.tenNgan, so: dsTheoTon.filter(m => loaiKhoCua(m) === l.ma).length, nhan: l.nhan })),
 ...(dsTheoTon.some(m => !loaiKhoCua(m)) ? [{ ma: 'chua', ten: 'Chưa phân loại', so: dsTheoTon.filter(m => !loaiKhoCua(m)).length, nhan: 'bg-rose-100 text-rose-700 border-rose-200' }] : []),
 ].map(c => (
 <button key={c.ma} type="button" onClick={() => setLoaiKhoFilter(c.ma)} data-chip-loai-kho
 className={`px-3 py-1.5 rounded-lg border text-[11px] font-black uppercase tracking-wide transition-all cursor-pointer ${c.nhan} ${loaiKhoFilter === c.ma ? 'ring-2 ring-indigo-500 ring-offset-1' : 'opacity-80 hover:opacity-100'}`}>
 {c.ten} <span className="font-mono ml-1">{c.so}</span>
 </button>
 ))}
 <span className="text-[11px] text-slate-400">{tonLoc === 'con_ton' ? `Chỉ hiện vật tư còn tồn trong kho — toàn bộ ${materials.length} mã xem ở Danh mục vật tư.` : 'Vật tư có ngưỡng tối thiểu mà tồn đang thấp hơn — cần nhập bổ sung.'}</span>
 {isKeeper && vatTuChuaPhanLoai.length > 0 && (
 <button type="button" onClick={handlePhanLoaiTheoGoiY} disabled={dangPhanLoai}
 className="ml-auto px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
 {dangPhanLoai ? <Loader2 size={12} className="animate-spin" /> : <Tag size={12} />} Phân loại theo gợi ý ({vatTuChuaPhanLoai.length})
 </button>
 )}
 </div>

 {theoDuAnLoc && (
 <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 rounded-lg bg-indigo-100 border border-indigo-200 text-xs text-indigo-900" data-tom-tat-du-an>
 <span className="font-black">Dự án {duAnLoc}{allProjectOptions.find(o => o.code === duAnLoc)?.name ? ` — ${allProjectOptions.find(o => o.code === duAnLoc)!.name}` : ''}</span>
 <span>{filteredMaterials.length} mã vật tư</span>
 <span>Có trong BOM: <b>{[...theoDuAnLoc.values()].filter(g => g.bom > 0).length}</b></span>
 <span>Đã nhập cho dự án: <b>{[...theoDuAnLoc.values()].filter(g => g.nhap > 0).length}</b></span>
 <span>Đã xuất cho dự án: <b>{[...theoDuAnLoc.values()].filter(g => g.xuat > 0).length}</b></span>
 {loadingLedger && !allTxLoaded && <span className="flex items-center gap-1 text-indigo-700"><Loader2 size={12} className="animate-spin" /> Đang tải sổ kho…</span>}
 </div>
 )}

 {/* Bảng Danh mục chính */}
 <div className="bg-white rounded-lg border border-gray-100 overflow-hidden shadow-sm">
 <div className="overflow-x-auto">
 <table className="w-full text-left border-collapse">
 <thead>
 <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100 select-none">
 <th className="px-6 py-4">Mã Vật Tư</th>
 <th className="px-6 py-4">Tên Vật Tư</th>
 <th className="px-6 py-4">Mã Thương Hiệu</th>
 <th className="px-6 py-4">Tên Thương Hiệu</th>
 <th className="px-6 py-4">DVT</th>
 <th className="px-6 py-4">Nhóm Vật Tư</th>
 <th className="px-6 py-4">Loại Kho</th>
 <th className="px-6 py-4 text-center">Tồn Hiện Tại</th>
 <th className="px-4 py-4 min-w-[170px]" title="Phần tồn đang giữ cho từng dự án — hàng nhập riêng cho dự án và nhu cầu BOM đã phát hành, trừ số đã xuất cho dự án — phần chờ Kế hoạch cấp và phần còn tự do">Dùng cho dự án</th>
 {theoDuAnLoc && <th className="px-4 py-4 text-center whitespace-nowrap" title="Nhu cầu BOM · đã nhập · đã xuất cho dự án đang lọc">Theo dự án {duAnLoc}</th>}
 <th className="px-6 py-4 text-center">Ngưỡng Tối Thiểu</th>
 <th className="px-6 py-4 text-center">Trạng Thái</th>
 {isKeeper && <th className="px-6 py-4 text-center">Thao Tác</th>}
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
 {loadingMaterials ? (
 <tr>
 <td colSpan={theoDuAnLoc ? 13 : 12} className="py-20 text-center"><Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" /></td>
 </tr>
 ) : filteredMaterials.length > 0 ? (
 paginatedMaterials.map((mat, index) => {
 const isLow = mat.status === 'active' && mat.currentStock <= mat.minStock;
 return (
  <tr key={mat.id || index} title="Chuột phải vào mã vật tư để xem lịch sử biến động" className={`hover:bg-slate-100/50 ${mat.status === 'inactive' ? 'opacity-100 line-through bg-slate-100/20' : ''}`}>
 <td className="px-6 py-4 font-mono font-black text-indigo-700">
                 <MaVatTuCopy ma={maHienThiCuaVatTu(mat)} iconSize={12} onLichSu={() => setSelectedMaterial(mat)} />
 </td>
  <td className="px-6 py-4 font-extrabold text-slate-900 tracking-tight leading-normal max-w-xs">
 <div className="flex items-center gap-2.5">
 {(mat as any).imageUrl ? (
 <img
 src={(mat as any).imageUrl}
 alt={maHienThiCuaVatTu(mat)}
 className="w-9 h-9 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
 />
 ) : (
 <div className="w-9 h-9 rounded-lg border border-dashed border-slate-200 bg-slate-100 flex items-center justify-center text-slate-300 shrink-0">
 <ImageIcon size={14} />
 </div>
 )}
                   <span className="min-w-0">{tenVatTuCoPipe(mat)}</span>
 </div>
 </td>
 <td className="px-6 py-4 font-mono font-black text-violet-700 whitespace-nowrap normal-case" data-cot-ma-th>{mat.maThuongHieu || <span className="text-slate-300">—</span>}</td>
 <td className="px-6 py-4 font-bold text-slate-700 normal-case" data-cot-ten-th>{mat.brand || <span className="text-slate-300">—</span>}</td>
 <td className="px-6 py-4 text-slate-500 font-bold">{mat.unit}</td>
 <td className="px-6 py-4">
 <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] rounded-lg">
 {mat.category}
 </span>
 </td>
 <td className="px-6 py-4 whitespace-nowrap">
 {(() => { const l = thongTinLoaiKho(loaiKhoCua(mat)); return l
 ? <span className={`px-2 py-0.5 rounded-lg border text-[9px] font-black ${l.nhan}`}>{l.tenNgan}</span>
 : <span className="px-2 py-0.5 rounded-lg border text-[9px] font-black bg-rose-100 text-rose-700 border-rose-200">Chưa phân loại</span>; })()}
 {loaiKhoCua(mat) === 'ccdc' && dsCapPhat(mat).length > 0 && (
 <span className="block text-[9px] font-bold text-violet-700 mt-1 normal-case">Đang cấp: {fmt1(dsCapPhat(mat).reduce((t, d) => t + d.soLuong, 0))} {mat.unit}</span>
 )}
 </td>
 <td className="px-6 py-4 text-center">
 <span className={`px-2.5 py-1 rounded-lg font-mono font-black text-[11px] ${isLow ? 'bg-rose-100 text-rose-600 animate-pulse' : 'bg-emerald-100 text-emerald-700'}`}>
 {mat.currentStock?.toLocaleString() || 0}
 </span>
 </td>
 {(() => {
 // Chưa tải xong dữ liệu phân bổ thì chưa tính — tránh tính nặng cho từng dòng
 if (!daTaiPhanBo) return <td className="px-4 py-3 text-[10px] text-slate-400">…</td>;
 const pb = tinhPhanBo(materials, { materialCode: mat.code, maThuongHieu: mat.maThuongHieu, brand: mat.brand });
 return (
 <td className="px-4 py-3 text-[11px] normal-case" data-dung-cho-du-an>
 {pb.giu.length === 0 && pb.tongChoCap === 0 ? (
 <span className="text-slate-400">Tồn chung · chưa phân bổ dự án</span>
 ) : (
 <div className="space-y-0.5">
 {pb.giu.slice(0, 4).map(g => (
 <button key={g.projectCode} type="button" onClick={() => setDuAnLoc(g.projectCode)} title={`Lọc theo dự án ${g.projectCode}`}
 className="flex items-center gap-1.5 w-full text-left cursor-pointer group">
 <span className="px-1.5 py-0.5 rounded-lg bg-violet-100 text-violet-800 font-black text-[10px] group-hover:bg-violet-200" title={tenDuAnCua(g.projectCode)}>{g.projectCode}</span>
 <span className="font-mono font-bold text-slate-700">{fmt1(g.sl)}</span>
 <span className="text-[9px] text-slate-400">{g.nguon === 'nhap' ? 'nhập riêng' : g.nguon === 'ca_hai' ? 'BOM · nhập riêng' : 'theo BOM'}{tenDuAnCua(g.projectCode) && tenDuAnCua(g.projectCode) !== g.projectCode ? ` · ${tenDuAnCua(g.projectCode)}` : ''}</span>
 </button>
 ))}
 {pb.giu.length > 4 && <div className="text-[10px] text-slate-400">{`+${pb.giu.length - 4} dự án khác`}</div>}
 {pb.tongChoCap > 0 && <div className="text-[10px] font-bold text-indigo-700" title={pb.choCap.map(c => `${c.soPhieu}: ${c.sl}`).join(', ')}>{`Chờ Kế hoạch cấp ${fmt1(pb.tongChoCap)}`}</div>}
 <div className={`text-[10px] font-black ${pb.khaDung > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{`Tự do ${fmt1(pb.khaDung)}`}</div>
 </div>
 )}
 </td>
 );
 })()}
 {theoDuAnLoc && (() => {
 const g = theoDuAnLoc.get(String(mat.code || '').toUpperCase()) || { bom: 0, nhap: 0, xuat: 0 };
 const thieu = g.bom > 0 ? round1(g.bom - g.xuat) : 0;
 return (
 <td className="px-4 py-3 text-[10px] font-bold text-slate-600 whitespace-nowrap normal-case">
 {g.bom > 0 && <div>BOM <span className="font-mono font-black text-slate-800">{fmt1(g.bom)}</span></div>}
 <div>Nhập <span className="font-mono font-black text-emerald-700">{fmt1(g.nhap)}</span> · Xuất <span className="font-mono font-black text-rose-600">{fmt1(g.xuat)}</span></div>
 {g.bom > 0 && <div className={thieu > 0 ? 'text-amber-700' : 'text-emerald-700'}>{thieu > 0 ? `Còn cần xuất ${fmt1(thieu)}` : 'Đã xuất đủ BOM'}</div>}
 </td>
 );
 })()}
 <td className="px-6 py-4 text-center font-mono text-slate-500">{mat.minStock}</td>
 <td className="px-6 py-4 text-center">
 <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase ${mat.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
 {mat.status === 'active' ? 'Sử dụng' : 'Tạm Ngưng'}
 </span>
 </td>
 {isKeeper && (
 <td className="px-6 py-4">
 <div className="flex items-center justify-center gap-2.5 pointer-events-auto">
 <button
 onClick={() => handleEditMaterialClick(mat)}
 className="p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-indigo-100 hover:text-indigo-600 transition-all cursor-pointer"
 title="Sửa thông tin"
 >
 <Edit3 size={13} />
 </button>
 <button
 onClick={() => toggleMaterialStatus(mat)}
 className={`p-1.5 rounded-lg transition-all cursor-pointer ${
 mat.status === 'active' 
 ? 'bg-rose-100 text-rose-600 hover:bg-rose-100' 
 : 'bg-emerald-100 text-emerald-600 hover:bg-emerald-100'
 }`}
 title={mat.status === 'active' ? 'Ngừng sử dụng' : 'Kích hoạt lại'}
 >
 <Power size={13} />
 </button>
 <button
 onClick={() => handleToggleBomLock(mat)}
 className={`p-1.5 rounded-lg transition-all cursor-pointer ${
 isMatLocked(mat)
 ? 'bg-amber-100 text-amber-600 hover:bg-amber-200'
 : 'bg-slate-100 text-slate-400 hover:bg-amber-100 hover:text-amber-600'
 }`}
 title={isMatLocked(mat) ? `Đang khoá BOM (chừa ${fmt1(getMatLockedReserve(mat.code))} ${mat.unit}) — bấm để mở khoá` : 'Khoá vật tư theo BOM (chừa phần còn thiếu cho dự án)'}
 >
 <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
  <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
  <path d={isMatLocked(mat) ? 'M7 11V7a5 5 0 0 1 10 0v4' : 'M7 11V7a5 5 0 0 1 9.9-1'} />
 </svg>
 </button>
 </div>
 </td>
 )}
 </tr>
 );
 })
 ) : (
 <tr>
 <td colSpan={theoDuAnLoc ? 13 : 12} className="py-20 text-center text-slate-400 font-bold uppercase tracking-widest">{tonLoc === 'duoi_nguong' ? 'Không có vật tư nào dưới ngưỡng tối thiểu' : searchTerm.trim() || theoDuAnLoc ? 'Không có vật tư còn tồn khớp bộ lọc' : 'Kho chưa có vật tư nào còn tồn'}</td>
 </tr>
 )}
 </tbody>
 </table>
 </div>

 {/* Phân trang 20 dòng/trang */}
 <PaginationBar
  pageCount={materialPageCount}
  current={currentMaterialPage}
  onPageChange={setMaterialPage}
  label={`${filteredMaterials.length} vật tư`}
 />
 </div>
 </div>
 )}

 {/******************************** TAB 3: PHIẾU NHẬP KHO CHỨNG TỪ ********************************/}
 {activeTab === 'import' && isKeeper && (
 <div className="bg-white rounded-lg border border-gray-100 shadow-sm" data-phieu-nhap>
 {/* Tiêu đề */}
 <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
 <div className="min-w-0">
 <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
 <ArrowDownLeft size={18} className="text-indigo-600" />
 Lập phiếu nhập kho
 </h3>
 <p className="text-xs text-slate-500 mt-1">Phát hành phiếu sẽ cộng tồn kho trung tâm, sinh chứng từ không sửa xoá và ghi lịch sử biến động theo người lập.</p>
 </div>
 <span className="text-xs font-mono font-black border border-slate-200 bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg">
 {generateTicketCode('PN')}
 </span>
 </div>


 {/* Phiếu nháp nhập kho — chỉ người tạo thấy, chưa cộng tồn */}
 {(nhapNhapId || dsNhapNhap.length > 0) && (
 <div className="px-6 pt-5 space-y-3">
 {nhapNhapId && (
 <div className="flex items-center justify-between gap-2 bg-amber-100 border border-amber-200 rounded-lg px-3 py-2">
 <p className="text-[10px] font-black uppercase tracking-wider text-amber-800">Đang sửa phiếu nháp {maNhapNhap}</p>
 <button type="button" onClick={xoaTrangPhieuNhap} className="text-[10px] font-black uppercase text-amber-800 hover:underline cursor-pointer">Tạo phiếu mới</button>
 </div>
 )}
 {dsNhapNhap.length > 0 && (
 <div className="border border-amber-200 bg-amber-100 rounded-lg p-3 space-y-2">
 <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
 <FileText size={12} /> Phiếu nháp của tôi ({dsNhapNhap.length})
 </p>
 {dsNhapNhap.map(d => (
 <div key={d.id} className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded-lg px-3 py-2">
 <div className="min-w-0">
 <p className="text-xs font-black text-slate-800 truncate">
 {d.maNhap || 'Phiếu nháp'}{d.supplier ? ` · ${d.supplier}` : ''}
 </p>
 <p className="text-[10px] font-semibold text-slate-500 truncate">
 {(d.items || []).length} dòng · {d.receiptDate || ''}{d.note ? ` · ${d.note}` : ''}
 </p>
 </div>
 <div className="flex items-center gap-1.5 shrink-0">
 <button type="button" onClick={() => moPhieuNhapNhap(d)} className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer">Mở</button>
 <button type="button" onClick={() => xoaPhieuNhapNhap(d)} title="Xoá phiếu nháp" className="p-1.5 text-rose-600 hover:bg-rose-100 rounded-lg cursor-pointer"><Trash2 size={13} /></button>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 )}

 <form onSubmit={e => { e.preventDefault(); if (nguonNhap === 'po') handleNhanTheoDon(); else handleCreateReceipt(e); }} className="p-6 space-y-6">
 {/* Nguồn phiếu nhập */}
 <div className="flex flex-col sm:flex-row gap-2" data-nguon-nhap>
 {([
 { ma: 'po' as const, ten: 'Theo đơn đặt hàng NCC', mo: 'Đồng bộ đơn đặt hàng, ĐNMH và phiếu giao nhận', Icon: Truck, so: donChoNhan.length },
 { ma: 'ngoai' as const, ten: 'Nhập ngoài đơn', mo: 'Hàng lẻ, trả lại, điều chuyển… không có đơn NCC', Icon: Package, so: 0 },
 ]).map(o => (
 <button key={o.ma} type="button" onClick={() => { if (nguonNhap !== o.ma) { setNguonNhap(o.ma); if (o.ma === 'ngoai') { setDonNhan(null); setDongDonNhan([]); setReceiptSupplier(''); } else { setReceiptItems([]); setReceiptSupplier(''); } } }}
 className={`flex-1 flex items-center gap-3 px-4 py-3 rounded-lg border text-left cursor-pointer transition-colors ${nguonNhap === o.ma ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:bg-slate-100'}`}>
 <o.Icon size={20} className={nguonNhap === o.ma ? 'text-indigo-600' : 'text-slate-400'} />
 <span className="flex-1 min-w-0">
 <span className={`block text-sm font-black ${nguonNhap === o.ma ? 'text-indigo-800' : 'text-slate-700'}`}>{o.ten}</span>
 <span className="block text-xs text-slate-500">{o.mo}</span>
 </span>
 {o.ma === 'po' && <span className={`px-2 py-0.5 rounded-lg text-xs font-black ${o.so ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-500'}`}>{o.so} đơn chờ nhận</span>}
 </button>
 ))}
 </div>

 {/* Theo đơn đặt hàng NCC: chọn đơn */}
 {nguonNhap === 'po' && !donNhan && (
 <div data-chon-don>
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Chọn đơn đặt hàng NCC chờ kho nhận</label>
 <div className="relative">
 <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
 <input type="text" value={timDonNhan} onChange={e => setTimDonNhan(e.target.value)}
 placeholder="Tìm theo số đơn, nhà cung cấp, dự án, mã / tên vật tư…"
 className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500" />
 </div>
 {donChoNhanLoc.length === 0 ? (
 <div className="mt-3 text-center py-8 bg-slate-100 border border-dashed border-slate-300 rounded-lg">
 <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{donChoNhan.length ? 'Không có đơn khớp từ khoá' : 'Không có đơn nào chờ kho nhận'}</p>
 {donChoThanhToan > 0 && <p className="text-xs text-amber-700 mt-2">{donChoThanhToan} đơn NCC đã xác nhận đang chờ thanh toán — kho nhận sau khi kế toán chi.</p>}
 <button type="button" onClick={() => setNguonNhap('ngoai')} className="mt-3 text-xs font-black text-indigo-700 hover:underline cursor-pointer">Nhập ngoài đơn →</button>
 </div>
 ) : (
 <div className="mt-3 rounded-lg border border-slate-200 overflow-hidden">
 <div className="overflow-x-auto max-h-[50vh] overflow-y-auto">
 <table className="w-full text-left border-collapse min-w-[760px]">
 <thead className="sticky top-0 z-10">
 <tr className="bg-slate-100 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200">
 <th className="px-3 py-2.5">Số đơn</th>
 <th className="px-3 py-2.5">Nhà cung cấp</th>
 <th className="px-3 py-2.5">Dự án</th>
 <th className="px-3 py-2.5 text-center">Số mã</th>
 <th className="px-3 py-2.5">Cần giao</th>
 <th className="px-3 py-2.5">Giao dự kiến</th>
 <th className="px-3 py-2.5 w-24"></th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200 text-sm">
 {donChoNhanLoc.map(d => {
 const tre = d.ngayGiaoDuKien && d.ngayGiaoDuKien < new Date().toISOString().slice(0, 10);
 return (
 <tr key={`${d.nguon}-${d.id}`} onClick={() => chonDonNhan(d)} className="hover:bg-indigo-100 cursor-pointer">
 <td className="px-3 py-2.5">
 <span className="font-mono text-xs font-black text-indigo-700">{d.soDon}</span>
 {d.nguonDNMH && d.nguonDNMH !== d.soDon && <span className="block text-[10px] text-slate-400">ĐNMH {d.nguonDNMH}</span>}
 </td>
 <td className="px-3 py-2.5 font-semibold text-slate-800">{d.supplierName || d.supplierCode || '—'}</td>
 <td className="px-3 py-2.5 text-xs"><span className="font-black text-slate-700">{d.projectCode || '—'}</span>{d.projectName && <span className="block text-slate-400 truncate max-w-[200px]">{d.projectName}</span>}</td>
 <td className="px-3 py-2.5 text-center font-black text-slate-700">{d.dong.length}</td>
 <td className="px-3 py-2.5">{d.ngayCanGiao ? <NhanCanGiao ngay={d.ngayCanGiao} /> : <span className="text-xs text-slate-400">—</span>}</td>
 <td className={`px-3 py-2.5 text-xs whitespace-nowrap ${tre ? 'font-black text-rose-600' : 'text-slate-600'}`}>{d.ngayGiaoDuKien ? new Date(d.ngayGiaoDuKien).toLocaleDateString('vi-VN') : '—'}{tre ? ' · trễ' : ''}</td>
 <td className="px-3 py-2.5 text-right">
 <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-wider">Nhận <ChevronRight size={12} /></span>
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 </div>
 )}
 {donChoThanhToan > 0 && donChoNhanLoc.length > 0 && <p className="mt-1.5 text-xs text-amber-700">{donChoThanhToan} đơn NCC khác đã xác nhận đang chờ thanh toán — kho nhận sau khi kế toán chi.</p>}
 </div>
 )}

 {/* Theo đơn: đơn đã chọn */}
 {nguonNhap === 'po' && donNhan && (
 <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 py-3 rounded-lg bg-indigo-100 border border-indigo-200 text-sm" data-don-da-chon>
 <span className="flex items-center gap-2"><Truck size={16} className="text-indigo-600" /><span className="font-mono font-black text-indigo-800">{donNhan.soDon}</span></span>
 <span className="text-slate-700"><span className="text-slate-500 text-xs">NCC </span><span className="font-black">{donNhan.supplierName || donNhan.supplierCode || '—'}</span></span>
 <span className="text-slate-700"><span className="text-slate-500 text-xs">Dự án </span><span className="font-black">{donNhan.projectCode || '—'}</span></span>
 {donNhan.nguonDNMH && <span className="text-slate-700"><span className="text-slate-500 text-xs">ĐNMH </span><span className="font-mono font-bold">{donNhan.nguonDNMH}</span></span>}
 {donNhan.ngayCanGiao && <NhanCanGiao ngay={donNhan.ngayCanGiao} />}
 {donNhan.ngayGiaoDuKien && <span className="text-slate-700"><span className="text-slate-500 text-xs">Giao dự kiến </span><span className="font-bold">{new Date(donNhan.ngayGiaoDuKien).toLocaleDateString('vi-VN')}</span></span>}
 <button type="button" onClick={() => chonDonNhan(null)} className="ml-auto px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs font-black uppercase tracking-wider text-indigo-700 hover:bg-indigo-200 cursor-pointer">Đổi đơn</button>
 </div>
 )}

 {(nguonNhap === 'ngoai' || donNhan) && (<>
 {/* Thông tin phiếu — một hàng */}
 <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
 <div className="md:col-span-5">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Nhà cung cấp / xuất xứ</label>
 <input
 type="text"
 placeholder="VD: Công ty Gỗ An Cường, NPP phụ kiện Hafele…"
 className={`w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500 ${nguonNhap === 'po' ? 'bg-slate-100' : 'bg-white'}`}
 value={receiptSupplier}
 readOnly={nguonNhap === 'po'}
 title={nguonNhap === 'po' ? 'Theo đơn đặt hàng' : undefined}
 onChange={e => setReceiptSupplier(e.target.value)}
 />
 </div>
 <div className="md:col-span-2">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Ngày nhập</label>
 <input
 type="date"
 value={receiptDate}
 onChange={e => setReceiptDate(e.target.value)}
 className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
 />
 </div>
 <div className="md:col-span-5">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Ghi chú phiếu</label>
 <input
 type="text"
 placeholder="Tuỳ chọn — số hoá đơn, biển số xe giao…"
 value={receiptNote}
 onChange={e => setReceiptNote(e.target.value)}
 className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
 />
 </div>
 </div>


 {/* Theo đơn: số lượng thực nhận từng dòng */}
 {nguonNhap === 'po' && donNhan && (
 <div>
 <div className="flex items-center justify-between gap-3 mb-1.5">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Số lượng thực nhận</label>
 <button type="button" onClick={() => setDongDonNhan(ds => ds.map(x => ({ ...x, slNhan: x.slDat })))} className="text-xs font-black text-indigo-700 hover:underline cursor-pointer">Nhận đủ theo đơn</button>
 </div>
 <div className="rounded-lg border border-slate-200 overflow-hidden">
 <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
 <table className="w-full text-left border-collapse min-w-[860px]">
 <thead className="sticky top-0 z-10">
 <tr className="bg-slate-100 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200 select-none">
 <th className="px-2 py-3 w-8 text-center">#</th>
 <th className="px-3 py-3">Vật tư</th>
 <th className="px-2 py-3 w-28">Mã thương hiệu</th>
 <th className="px-2 py-3 w-36">Tên thương hiệu</th>
 <th className="px-2 py-3 w-24 text-right">SL đặt</th>
 <th className="px-2 py-3 w-32 text-center">SL thực nhận</th>
 <th className="px-2 py-3 w-48">Ghi chú vật tư</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200 text-sm">
 {dongDonNhan.map((d, idx) => {
 const th = haiCotThuongHieu({ brand: d.brand });
 const thieu = d.slNhan < d.slDat;
 const du = d.slNhan > d.slDat;
 return (
 <tr key={idx} className={`align-middle ${thieu ? 'bg-amber-100' : 'hover:bg-slate-100'}`}>
 <td className="px-2 py-3 text-center text-xs font-bold text-slate-400">{idx + 1}</td>
 <td className="px-3 py-3 min-w-[220px]">
 <MaVatTuCopy ma={maVatTuHienThi(d.materialCode)} className="font-mono text-xs font-black text-indigo-700" iconSize={11} />
 <div className="font-semibold text-slate-800 leading-snug mt-0.5">{d.materialName || '—'}</div>
 </td>
 <td className="px-2 py-3 font-mono text-xs text-slate-700 break-all">{th.ma || '—'}</td>
 <td className="px-2 py-3 text-xs text-slate-700">{th.ten || '—'}</td>
 <td className="px-2 py-3 text-right font-mono text-sm font-bold text-slate-600 whitespace-nowrap">{fmt1(d.slDat)} <span className="text-[11px] font-normal text-slate-400">{d.unit}</span></td>
 <td className="px-2 py-3">
 <div className="flex items-center gap-1.5 justify-center">
 <QtyInput
 value={d.slNhan}
 onValueChange={v => setDongDonNhan(ds => ds.map((x, k) => (k === idx ? { ...x, slNhan: v } : x)))}
 className={`w-[4.5rem] bg-white border rounded-lg px-2 py-2 text-sm font-mono font-black text-center outline-none focus:border-indigo-500 ${thieu ? 'border-amber-500 text-amber-800' : 'border-slate-300'}`}
 />
 <span className="text-[11px] text-slate-400 w-8 truncate">{d.unit}</span>
 </div>
 {(thieu || du) && <div className={`text-[10px] font-bold text-center mt-1 ${thieu ? 'text-amber-700' : 'text-indigo-700'}`}>{thieu ? `Thiếu ${fmt1(d.slDat - d.slNhan)}` : `Dư ${fmt1(d.slNhan - d.slDat)}`}</div>}
 </td>
 <td className="px-2 py-3">
 <input type="text" placeholder={thieu ? 'Lý do thiếu…' : 'Tuỳ chọn'} value={d.ghiChu || ''}
 onChange={e => setDongDonNhan(ds => ds.map((x, k) => (k === idx ? { ...x, ghiChu: e.target.value } : x)))}
 className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-indigo-500" />
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 </div>
 </div>
 )}

 {nguonNhap === 'ngoai' && (<>
 {/* Thêm vật tư */}
 <div>
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Thêm vật tư vào phiếu</label>
 <div className="flex flex-col sm:flex-row gap-2">
 <div className="flex-1 min-w-0">
 <MaterialSearchAdder
 materials={materials.filter(m => m.status === 'active')}
 onAdd={(mat) => setReceiptItems(prev => [...prev, { materialId: mat.id || '', quantity: 1, maThuongHieu: mat.maThuongHieu || '', brand: mat.brand || '' }])}
 placeholder="Gõ từ khoá bất kỳ trong mã, tên, quy cách, thương hiệu… rồi Enter"
 />
 </div>
 </div>
 <p className="mt-1.5 text-xs text-slate-400">↑/↓ để chọn, Enter để thêm. Mỗi dòng chọn được dự án riêng — bỏ trống là nhập chung kho trung tâm. Chưa có mã vật tư? Khai báo mã mới ở Vật tư trung tâm rồi nhập.</p>
 </div>

 {/* Danh sách vật tư */}
 {receiptItems.length === 0 ? (
 <div className="text-center py-10 bg-slate-100 border border-dashed border-slate-300 rounded-lg text-xs font-bold uppercase tracking-widest text-slate-400">
 Chưa có vật tư nào trong phiếu
 </div>
 ) : (
 <div className="rounded-lg border border-slate-200 overflow-hidden">
 <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
 <table className="w-full text-left border-collapse min-w-[860px]">
 <thead className="sticky top-0 z-10">
 <tr className="bg-slate-100 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200 select-none">
 <th className="px-2 py-3 w-8 text-center">#</th>
 <th className="px-3 py-3">Vật tư</th>
 <th className="px-2 py-3 w-28">Mã thương hiệu</th>
 <th className="px-2 py-3 w-36">Tên thương hiệu</th>
 <th className="px-2 py-3 w-32 text-center">SL nhập · tồn</th>
 <th className="px-2 py-3 w-40">Dự án</th>
 <th className="px-2 py-3 w-36">Ghi chú vật tư</th>
 <th className="px-1 py-3 w-10"></th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200 text-sm">
 {receiptItems.map((item, idx) => {
 const sel = materials.find(m => m.id === item.materialId);
 const lk = thongTinLoaiKho(loaiKhoCua(sel));
 // Đối chiếu tồn theo đúng Mã + Tên thương hiệu của dòng
 const dc = sel ? timTonKho(materials, { materialCode: sel.code, maThuongHieu: item.maThuongHieu, brand: item.brand }) : null;
 const coTH = !!(String(item.maThuongHieu || '').trim() || String(item.brand || '').trim());
 const ghiChoGoc = !!sel && dc?.trangThai === 'khac_thuong_hieu' && boSungDuocChoGoc(sel, item.maThuongHieu, item.brand);
 return (
 <tr key={idx} className="hover:bg-slate-100 align-middle">
 <td className="px-2 py-3 text-center text-xs font-bold text-slate-400">{idx + 1}</td>
 <td className="px-3 py-3 min-w-[220px]">
 <div className="flex items-center gap-2 flex-wrap">
 <span className="font-mono text-xs font-black text-indigo-700">{maHienThiCuaVatTu(sel) || 'N/A'}</span>
 {lk && <span className={`px-1.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${lk.nhan}`}>{lk.tenNgan}</span>}
 </div>
 <div className="font-semibold text-slate-800 leading-snug mt-0.5">{sel?.name || 'Vật tư không xác định'}</div>
 {sel && coTH && dc && (
 dc.trangThai === 'khop'
 ? (dc.vt && dc.vt.code !== sel.code && <div className="text-[10px] font-bold text-emerald-700 mt-1"> Đúng thương hiệu ở mã {maHienThiCuaVatTu(dc.vt)} — nhập vào mã này</div>)
 : <div className="text-[10px] font-bold text-amber-700 mt-1">{ghiChoGoc ? `${maHienThiCuaVatTu(sel)} chưa có tồn — sẽ bổ sung Mã/Tên thương hiệu này cho mã` : `Kho đang có: ${dc.khoCo} — chưa có mã riêng cho thương hiệu này, hãy khai báo mã mới ở Vật tư trung tâm`}</div>
 )}
 </td>
 <td className="px-2 py-3">
 <input value={item.maThuongHieu || ''} onChange={e => handleReceiptItemChange(idx, 'maThuongHieu', e.target.value)} placeholder="VD 250SH" title="Mã thương hiệu — mã màu / mã hàng của hãng"
 className="w-full bg-white border border-slate-200 rounded-lg px-2 py-2 text-xs font-mono font-semibold outline-none focus:border-indigo-500" />
 </td>
 <td className="px-2 py-3">
 <input list="ds-thuong-hieu-nhap" value={item.brand || ''} onChange={e => handleReceiptItemChange(idx, 'brand', e.target.value)} placeholder="VD Mộc Phát" title="Tên thương hiệu"
 className="w-full bg-white border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold outline-none focus:border-indigo-500" />
 </td>
 <td className="px-2 py-3">
 <div className="flex items-center gap-1.5 justify-center">
 <QtyInput
 value={item.quantity}
 onValueChange={v => handleReceiptItemChange(idx, 'quantity', v)}
 className="w-[4.5rem] bg-white border border-slate-300 rounded-lg px-2 py-2 text-sm font-mono font-black text-center outline-none focus:border-indigo-500"
 />
 <span className="text-[11px] text-slate-400 w-8 truncate">{sel?.unit || ''}</span>
 </div>
 <div className="text-[10px] text-slate-400 text-center mt-1 whitespace-nowrap">Tồn {fmt1(dc?.ton ?? 0)}</div>
 </td>
 <td className="px-2 py-3">
 <ProjectSearchInput
 value={item.projectId || ''}
 onChange={val => handleReceiptItemChange(idx, 'projectId', val)}
 options={allProjectOptions}
 placeholder="Kho chung"
 />
 </td>
 <td className="px-2 py-3">
 <input
 type="text"
 placeholder="Tuỳ chọn"
 value={item.note || ''}
 onChange={e => handleReceiptItemChange(idx, 'note', e.target.value)}
 className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-indigo-500"
 />
 </td>
 <td className="px-1 py-3 text-center">
 <button
 type="button"
 title="Bỏ dòng này"
 onClick={() => setReceiptItems(receiptItems.filter((_, i) => i !== idx))}
 className="p-2 text-rose-500 hover:bg-rose-100 rounded-lg transition-all cursor-pointer"
 >
 <Trash2 size={15} />
 </button>
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 </div>
 )}

 </>)}

 <datalist id="ds-thuong-hieu-nhap">
 {[...new Set(materials.map(m => String(m.brand || '').trim()).filter(Boolean))].sort().map(h => <option key={h} value={h} />)}
 </datalist>

 {/* Hình ảnh · chứng từ */}
 <div>
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Hình ảnh · chứng từ {chungTuNhap.length > 0 && <span className="text-indigo-600">({chungTuNhap.length})</span>}</label>
 <ONhapChungTu ds={chungTuNhap} onChange={setChungTuNhap} disabled={isSubmitting} onLoi={loi => alert(loi.join('\n'))} />
 </div>
 </>)}

 {/* Thanh thao tác */}
 <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <p className="text-xs text-slate-500">
 {nguonNhap === 'po'
 ? (donNhan
 ? <><span className="font-black text-slate-800">{dongDonNhan.filter(d => d.slNhan > 0).length}/{dongDonNhan.length}</span> mã nhận{dongDonNhan.some(d => d.slNhan < d.slDat) && <span className="text-amber-700 font-bold"> · {dongDonNhan.filter(d => d.slNhan < d.slDat).length} mã thiếu</span>}{chungTuNhap.length > 0 && <> · {chungTuNhap.length} chứng từ</>}</>
 : 'Chọn đơn đặt hàng NCC cần nhận.')
 : (receiptItems.length > 0
 ? <><span className="font-black text-slate-800">{receiptItems.length}</span> dòng · <span className="font-black text-slate-800">{new Set(receiptItems.map(i => i.materialId)).size}</span> mã vật tư{chungTuNhap.length > 0 && <> · {chungTuNhap.length} chứng từ</>}</>
 : 'Thêm ít nhất một vật tư để phát hành phiếu.')}
 </p>
 <div className="flex gap-2">
 <button
 type="button"
 onClick={xoaTrangPhieuNhap}
 className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer"
 >
 Xoá trắng
 </button>
 <button
 type="button"
 onClick={luuNhapPhieuNhap}
 disabled={isSubmitting}
 className="px-4 py-2.5 bg-amber-100 border border-amber-200 text-amber-800 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
 >
 {nhapNhapId ? <Save size={14} /> : <FileText size={14} />}
 {nhapNhapId ? 'Cập nhật nháp' : 'Lưu nháp'}
 </button>
 <button
 type="submit"
 disabled={isSubmitting || (nguonNhap === 'po' ? !donNhan || dongDonNhan.every(d => !(d.slNhan > 0)) : receiptItems.length === 0)}
 className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:bg-slate-300 cursor-pointer"
 >
 {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
 {nguonNhap === 'po' ? 'Xác nhận nhận hàng & nhập kho' : 'Phát hành phiếu nhập kho'}
 </button>
 </div>
 </div>
 </form>
 </div>
 )}

 {/* ── HỘP TỪ CHỐI ĐỀ NGHỊ XUẤT KHO (nhập lý do) ── */}
 {tuChoiReq && (
  <div className="fixed inset-0 z-[140] flex items-center justify-center p-4" data-hop-tu-choi>
   <div className="absolute inset-0 bg-slate-900/60" onClick={() => setTuChoiReq(null)} />
   <div className="relative bg-white w-full max-w-md rounded-lg border border-slate-200 shadow-2xl p-5 space-y-3">
    <h3 className="text-sm font-black uppercase tracking-wider text-rose-700">Từ chối đề nghị xuất kho</h3>
    <p className="text-xs text-slate-600">{`${tuChoiReq.projectCode || tuChoiReq.projectName || ''} · ${tuChoiReq.createdByName || tuChoiReq.requestedBy || ''} · ${(tuChoiReq.items || []).length} dòng vật tư`}</p>
    <textarea autoFocus value={lyDoTuChoiReq} onChange={e => setLyDoTuChoiReq(e.target.value)} rows={3} placeholder="Lý do từ chối (VD: kho hết hàng, sai mã vật tư…)"
     className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-rose-400" data-ly-do-tu-choi />
    <div className="flex justify-end gap-2">
     <button type="button" onClick={() => setTuChoiReq(null)} className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-black text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
     <button type="button" onClick={() => thucHienTuChoiReq(tuChoiReq, lyDoTuChoiReq)} className="px-4 py-2 bg-rose-600 text-white rounded-lg text-xs font-black hover:bg-rose-700 cursor-pointer" data-xac-nhan-tu-choi>Từ chối phiếu</button>
    </div>
   </div>
  </div>
 )}

   {/* ── BẢNG THÔNG BÁO VƯỢT BOM TRƯỚC KHI DUYỆT (dùng chung tab Xuất kho & Yêu cầu xuất) ── */}
   {overBomConfirm && (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
     <div className="bg-white w-full rounded-lg border border-slate-200 shadow-xl overflow-hidden cua-so-lon">
      <div className="flex items-start gap-3 p-5 border-b border-slate-200 bg-rose-100">
       <div className="w-9 h-9 rounded-lg bg-white border border-rose-200 flex items-center justify-center shrink-0">
        <AlertTriangle size={18} className="text-rose-600" />
       </div>
       <div className="flex-1 min-w-0">
        <h3 className="text-sm font-black uppercase tracking-wide text-rose-700">Cảnh báo: phiếu xuất vượt BOM</h3>
        <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
         Phiếu của <span className="font-black text-slate-800">{overBomConfirm.req.createdByName || overBomConfirm.req.requestedBy || 'Thành viên'}</span>
         {' '}cho dự án <span className="font-black text-slate-800">
          {(() => {
           const codes = Array.from(new Set((overBomConfirm.req.items || []).map((x: any) => x.projectCode).filter(Boolean)));
           return codes.length > 0 ? codes.join(', ') : (overBomConfirm.req.projectCode || '—');
          })()}
         </span> có <span className="font-black text-rose-700">{overBomConfirm.rows.length}</span> dòng vượt SL BOM. Xem lại số lượng rồi bấm Xác nhận để duyệt.
        </p>
       </div>
       <button type="button" onClick={() => { if (!overBomLoading) setOverBomConfirm(null); }}
        className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-800 transition-colors cursor-pointer" title="Đóng">
        <X size={16} />
       </button>
      </div>

      <div className="p-5 max-h-[55vh] overflow-y-auto">
       <table className="w-full text-left border-collapse">
        <thead>
         <tr className="bg-slate-100 text-[9px] font-black uppercase tracking-widest text-slate-500 border-b border-slate-200">
          <th className="px-3 py-2 rounded-tl-lg w-8">STT</th>
          <th className="px-3 py-2">Vật tư</th>
          <th className="px-3 py-2">Dự án</th>
          <th className="px-3 py-2 text-center">SL BOM</th>
          <th className="px-3 py-2 text-center">Đã xuất</th>
          <th className="px-3 py-2 text-center">Phiếu này</th>
          <th className="px-3 py-2 text-center">Cộng dồn</th>
          <th className="px-3 py-2 text-center rounded-tr-lg">Vượt</th>
         </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
         {overBomConfirm.rows.map((row, i) => (
          <tr key={`${row.materialCode}-${row.projectCode}-${i}`} className="text-[11px] font-semibold text-slate-700">
           <td className="px-3 py-2 font-mono text-[10px] text-slate-400">{i + 1}</td>
           <td className="px-3 py-2">
            <p className="font-black text-slate-800 uppercase">{row.materialName}</p>
            <MaVatTuCopy ma={maVatTuHienThi(row.materialCode)} className="text-[9px] font-mono text-slate-400 mt-0.5" iconSize={10} />
           </td>
           <td className="px-3 py-2 font-bold text-indigo-600">{row.projectCode}</td>
           <td className="px-3 py-2 text-center font-mono font-black text-slate-600">{fmt1(row.bomQty)}</td>
           <td className="px-3 py-2 text-center font-mono font-black text-amber-700">{fmt1(row.issuedQty)}</td>
           <td className="px-3 py-2 text-center font-mono font-black text-slate-900">{fmt1(row.requestQty)}</td>
           <td className="px-3 py-2 text-center font-mono font-black text-slate-800">{fmt1(row.totalQty)}</td>
           <td className="px-3 py-2 text-center">
            <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 font-mono font-black">+{fmt1(row.overQty)}</span>
           </td>
          </tr>
         ))}
        </tbody>
       </table>
      </div>

      <div className="px-5 py-4 border-t border-slate-200 bg-slate-100 flex flex-wrap items-center justify-between gap-3">
       <p className="text-[10px] font-bold text-slate-500 max-w-xl leading-relaxed">
        Phiếu sau khi duyệt sẽ được ghi chú <span className="text-rose-700 font-black">Vượt BOM</span> và lọc lại được ở nút “Vượt BOM” phía trên danh sách.
       </p>
       <div className="flex items-center gap-2">
        <button type="button" disabled={overBomLoading} onClick={() => setOverBomConfirm(null)}
         className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer">
         Hủy
        </button>
        <button type="button" disabled={overBomLoading} onClick={handleConfirmOverBomApprove}
         className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 disabled:opacity-60 cursor-pointer">
         {overBomLoading ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
         Xác nhận duyệt (vượt BOM)
        </button>
       </div>
      </div>
     </div>
    </div>
   )}
 {/* LỊCH SỬ NHẬP KHO — ngay dưới form lập phiếu nhập */}
 {activeTab === 'import' && xemLichSuKho && (
  hienLichSuPhieu('Lịch sử Nhập kho', <ArrowDownLeft size={18} className="text-emerald-600" />, phieuNhapKho, trangLichSuNhap, setTrangLichSuNhap, false, 'nhap')
 )}
 {/******************************** TAB 4: PHIẾU XUẤT KHO DỰ ÁN ********************************/}
 {activeTab === 'export' && isKeeper && (
 <div className="bg-white rounded-lg border border-gray-100 shadow-sm" data-phieu-xuat>
 {/* Tiêu đề */}
 <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
 <div className="min-w-0">
 <h3 className="text-sm font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
 <ArrowUpRight size={18} className="text-rose-600" />
 Lập phiếu xuất kho
 </h3>
 <p className="text-xs text-slate-500 mt-1">Không xuất vượt tồn hiện hành. Phát hành phiếu trừ tồn kho ngay và ghi sổ cái không sửa xoá.</p>
 </div>
 <span className="text-xs font-mono font-black border border-slate-200 bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg">
 {generateTicketCode('PX')}
 </span>
 </div>

 {/* ĐỀ NGHỊ XUẤT KHO — do tổ trưởng lập ở tab "Yêu cầu xuất", thủ kho duyệt & xuất ngay tại đây */}
 {(() => {
  const ngayCua = (v: any) => { const d = v ? (typeof v.toDate === 'function' ? v.toDate() : new Date(v)) : null; return d && !isNaN(d.getTime()) ? d : null; };
  // Đang xử lý: đã duyệt chờ thủ kho lập phiếu (lên trước) + chờ Giám đốc nhà máy duyệt
  const choDuyet = [...stockRequests.filter(r => r.status === 'cho_xuat'), ...stockRequests.filter(r => (r.status || 'pending') === 'pending')];
  const soChoLap = stockRequests.filter(r => r.status === 'cho_xuat').length;
  const daXuLy = stockRequests.filter(r => r.status === 'approved' || r.status === 'rejected').slice(0, 20);
  const nhomCua = (r: any): string => boPhanCuaPhieu(r)?.ma || '';
  const ds = (dnxXem === 'cho' ? choDuyet : daXuLy).filter(r => !dnxBoPhan || nhomCua(r) === dnxBoPhan);
  const demCho = (n: string) => choDuyet.filter(r => nhomCua(r) === n).length;
  const duAnCuaPhieu = (r: any) => {
   const set = new Set<string>();
   (r.projectCodes || []).forEach((c: string) => c && set.add(c));
   (r.items || []).forEach((it: any) => it.projectCode && set.add(it.projectCode));
   if (!set.size && r.projectCode) set.add(r.projectCode);
   return Array.from(set);
  };
  const tinhDong = (r: any) => (r.items || []).map((it: any) => {
   const m = timVatTuCuaDong(it);
   const ton = Number(m?.currentStock) || 0;
   const sl = Number(it.quantity) || 0;
   return { it, m, ton, sl, du: round1(ton) >= round1(sl) };
  });
  return (
  <div className="px-6 pt-5" data-de-nghi-xuat>
   <div className="rounded-lg border border-amber-200 bg-amber-100/40">
    <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200">
     <div className="min-w-0">
      <p className="text-xs font-black uppercase tracking-wider text-amber-800 flex items-center gap-2">
       <ClipboardCheck size={15} /> Đề nghị xuất kho · Tổ trưởng & Kế hoạch
       {soChoLap > 0 && <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px]">{`${soChoLap} chờ lập phiếu xuất`}</span>}
       {choDuyet.length - soChoLap > 0 && <span className="px-2 py-0.5 rounded-lg bg-amber-600 text-white text-[10px]">{`${choDuyet.length - soChoLap} chờ GĐ nhà máy duyệt`}</span>}
      </p>
      <p className="text-[11px] text-amber-700 mt-0.5">Tổ trưởng và Kế hoạch lập ở tab «Yêu cầu xuất» → Giám đốc nhà máy duyệt → thủ kho lập phiếu xuất kho tại đây và trừ tồn.</p>
     </div>
     <div className="flex flex-wrap items-center gap-2">
     <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg p-0.5" data-loc-bo-phan>
      {([['', 'Tất cả'], ['to_truong', 'Tổ trưởng'], ['ke_hoach', 'Kế hoạch']] as const).map(([k, nhan]) => (
       <button key={k || 'all'} type="button" onClick={() => setDnxBoPhan(k)} className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${dnxBoPhan === k ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
        {k ? `${nhan} (${demCho(k)})` : nhan}
       </button>
      ))}
     </div>
     <div className="flex items-center gap-1 bg-white border border-amber-200 rounded-lg p-0.5">
      <button type="button" onClick={() => setDnxXem('cho')} className={`px-3 py-1 rounded-lg text-[11px] font-black ${dnxXem === 'cho' ? 'bg-amber-600 text-white' : 'text-amber-700 hover:bg-amber-100'}`}>{`Đang xử lý (${choDuyet.length})`}</button>
      <button type="button" onClick={() => setDnxXem('da_xu_ly')} className={`px-3 py-1 rounded-lg text-[11px] font-black ${dnxXem === 'da_xu_ly' ? 'bg-amber-600 text-white' : 'text-amber-700 hover:bg-amber-100'}`}>Đã xử lý gần đây</button>
     </div>
     </div>
    </div>
    {loadingRequests ? (
     <p className="px-4 py-4 text-xs text-slate-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Đang tải đề nghị…</p>
    ) : ds.length === 0 ? (
     <p className="px-4 py-4 text-xs text-slate-500">{dnxXem === 'cho' ? 'Không có đề nghị xuất kho nào đang chờ duyệt.' : 'Chưa có đề nghị nào được xử lý.'}</p>
    ) : (
     <div className="divide-y divide-amber-200">
      {ds.map(r => {
       const mo = dnxMo === r.id;
       const dong = tinhDong(r);
       const thieu = dong.filter((d: any) => !d.du).length;
       const duAn = duAnCuaPhieu(r);
       const ngay = ngayCua(r.createdAt);
       const dangXL = r.status === 'pending' || r.status === 'cho_xuat';
       const vuotBom = dangXL && buildOverBomRows(r).length > 0;
       return (
        <div key={r.id} className="bg-white/70" data-de-nghi-xuat-dong={r.id}>
         <div className="px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => setDnxMo(mo ? null : r.id)} className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer">
           <ChevronRight size={14} className={`text-amber-600 shrink-0 transition-transform ${mo ? 'rotate-90' : ''}`} />
           <div className="min-w-0">
            <p className="text-sm font-black text-slate-800 flex items-center gap-1.5 flex-wrap">
             <User size={13} className="text-slate-400" />{r.createdByName || r.requestedBy || 'Thành viên'}
             {(() => { const bp = boPhanCuaPhieu(r); return bp?.ten ? <span className={`px-1.5 py-0.5 rounded-lg text-[10px] font-black ${mauBoPhanLap(bp.ma)}`}>{bp.ten}</span> : null; })()}
             {r.issuedToName && r.issuedToName !== (r.createdByName || r.requestedBy) && <span className="text-[11px] font-semibold text-slate-500">{`· nhận: ${r.issuedToName}`}</span>}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
             {`${ngay ? ngay.toLocaleString('vi-VN') : 'Vừa xong'} · ${dong.length} loại vật tư`}
             {r.notes ? ` · ${r.notes}` : ''}
            </p>
            {(r.items || []).some((it: any) => (it.dungPhanGiu || []).length) && (
             <p className="text-[11px] font-bold text-violet-700 mt-0.5" data-dung-phan-giu>
              {`Kế hoạch cho dùng phần giữ của ${[...new Set((r.items || []).flatMap((it: any) => (it.dungPhanGiu || []).map((g: any) => g.projectCode)))].join(', ')}`}
              {(r.buLai || []).length ? ` · đã lập ĐNVT bù ${(r.buLai || []).join(', ')}` : ' · kho xuất xong tự lập ĐNVT bù'}
             </p>
            )}
           </div>
          </button>
          <div className="flex flex-wrap items-center gap-1">
           {duAn.slice(0, 3).map(pc => (
            <span key={pc} className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-black" title={tenDuAnCua(pc)}>
             {pc}{tenDuAnCua(pc) ? <span className="font-semibold">{` · ${tenDuAnCua(pc)}`}</span> : null}
            </span>
           ))}
           {duAn.length > 3 && <span className="text-[10px] font-black text-indigo-600">{`+${duAn.length - 3}`}</span>}
          </div>
          <div className="flex items-center gap-1.5">
           {dangXL && (r.status === 'cho_xuat'
            ? <span className="px-2 py-0.5 rounded-lg bg-teal-100 text-teal-700 text-[10px] font-black">{`GĐ đã duyệt${r.gdDuyetBoi ? ` · ${r.gdDuyetBoi}` : ''}`}</span>
            : <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 text-[10px] font-black">Chờ GĐ nhà máy duyệt</span>)}
           {dangXL ? (
            thieu > 0
             ? <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-600 text-[10px] font-black flex items-center gap-1"><AlertTriangle size={10} />{`Thiếu tồn ${thieu} dòng`}</span>
             : <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black">Đủ tồn</span>
           ) : r.status === 'approved' ? (
<>
            <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black">{`Đã xuất${r.gdDuyetBoi ? ` · GĐ duyệt ${r.gdDuyetBoi}` : ''}${r.approvedBy ? ` · thủ kho ${r.approvedBy}` : ''}`}</span>
            {maPhieuXuatCua(r) && <button type="button" onClick={() => setExpandedTicket(maPhieuXuatCua(r))} className="px-2 py-0.5 rounded-lg border border-indigo-200 bg-white text-indigo-700 text-[10px] font-black hover:bg-indigo-100 flex items-center gap-1 cursor-pointer" data-xem-phieu-xuat={maPhieuXuatCua(r)}><FileText size={10} />{maPhieuXuatCua(r)}</button>}
            </>
           ) : (
            <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-black" title={r.rejectReason || ''}>{`Từ chối${r.rejectReason ? ` · ${r.rejectReason}` : ''}`}</span>
           )}
           {vuotBom && <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-600 text-[10px] font-black">Vượt BOM</span>}
          </div>
          {dangXL && (r.status === 'pending' ? duyetYCX : isKeeper) && (
           <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => handleRejectStockRequest(r)} className="px-2.5 py-1 text-[11px] font-black border border-rose-200 bg-rose-100 text-rose-600 rounded-lg hover:bg-rose-200 cursor-pointer">Từ chối</button>
            {r.status === 'pending'
             ? <button type="button" onClick={() => handleGdDuyetYeuCau(r)} data-gd-duyet={r.id} className="px-3 py-1 text-[11px] font-black border border-indigo-600 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-1 cursor-pointer"><CheckCircle2 size={12} /> GĐ nhà máy duyệt</button>
             : <button type="button" onClick={() => handleApproveStockRequest(r)} data-duyet-xuat={r.id} className="px-3 py-1 text-[11px] font-black border border-emerald-600 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"><FileText size={12} /> Lập phiếu xuất kho</button>}
           </div>
          )}
         </div>
         {mo && (
          <div className="px-4 pb-3 overflow-x-auto">
           <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
             <tr className="bg-amber-100 text-[10px] font-black uppercase tracking-wider text-amber-800">
              <th className="px-2 py-1.5 w-8 rounded-tl-lg">#</th>
              <th className="px-2 py-1.5">Vật tư</th>
              <th className="px-2 py-1.5">Mã TH</th>
              <th className="px-2 py-1.5">Tên TH</th>
              <th className="px-2 py-1.5 text-right">SL đề nghị</th>
              <th className="px-2 py-1.5 text-right">Tồn kho</th>
              <th className="px-2 py-1.5">Dự án</th>
              <th className="px-2 py-1.5 rounded-tr-lg">Ghi chú vật tư</th>
             </tr>
            </thead>
            <tbody className="divide-y divide-amber-100">
             {dong.map(({ it, m, ton, sl, du }: any, i: number) => {
              const th = haiCotThuongHieu({ maThuongHieu: it.maThuongHieu || m?.maThuongHieu, brand: it.brand || m?.brand });
              const pc = it.projectCode || r.projectCode || '';
              return (
               <tr key={i} className="bg-white">
                <td className="px-2 py-1.5 text-[11px] font-mono text-slate-400">{i + 1}</td>
                <td className="px-2 py-1.5">
                 <p className="text-xs font-black text-slate-800">{it.name || it.materialName || m?.name}</p>
                 <p className="text-[10px] font-mono text-slate-400">{maHienThiCuaVatTu(m) || maVatTuHienThi(it.materialCode) || '—'}</p>
                </td>
                <td className="px-2 py-1.5 text-[11px] font-mono text-slate-600">{th.ma || '—'}</td>
                <td className="px-2 py-1.5 text-[11px] text-slate-600">{th.ten || '—'}</td>
                <td className="px-2 py-1.5 text-right text-xs font-black font-mono text-slate-800">{`${fmt1(sl)} ${it.unit || m?.unit || ''}`}</td>
                <td className={`px-2 py-1.5 text-right text-xs font-black font-mono ${du ? 'text-emerald-700' : 'text-rose-600'}`}>{fmt1(ton)}{!du && dangXL ? <span className="block text-[10px] font-semibold">{`thiếu ${fmt1(sl - ton)}`}</span> : null}</td>
                <td className="px-2 py-1.5 text-[11px] text-slate-600">{pc ? <><span className="font-black text-indigo-700">{pc}</span>{tenDuAnCua(pc) ? ` · ${tenDuAnCua(pc)}` : ''}</> : '—'}</td>
                <td className="px-2 py-1.5 text-[11px] text-slate-500">
                 {it.note || ((it.dungPhanGiu || []).length ? '' : '—')}
                 {(it.dungPhanGiu || []).length > 0 && <span className="block font-bold text-violet-700">{`Lấy phần giữ: ${(it.dungPhanGiu || []).map((g: any) => `${g.projectCode} ${fmt1(g.sl)}`).join(', ')}`}</span>}
                </td>
               </tr>
              );
             })}
            </tbody>
           </table>
           <button type="button" onClick={() => setActiveTab('requests')} className="mt-2 text-[11px] font-black text-indigo-600 hover:underline cursor-pointer">Mở trong tab «Yêu cầu xuất» để chỉnh sửa →</button>
          </div>
         )}
        </div>
       );
      })}
     </div>
    )}
   </div>
   <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mt-5">Hoặc lập phiếu xuất trực tiếp</p>
  </div>
  );
 })()}

 {/* Phiếu nháp xuất kho — chỉ người tạo thấy, chưa trừ tồn */}
 {(nhapXuatId || dsNhapXuat.length > 0) && (
 <div className="px-6 pt-5 space-y-3">
 {nhapXuatId && (
 <div className="flex items-center justify-between gap-2 bg-amber-100 border border-amber-200 rounded-lg px-3 py-2">
 <p className="text-[10px] font-black uppercase tracking-wider text-amber-800">Đang sửa phiếu nháp {maNhapXuat}</p>
 <button type="button" onClick={xoaTrangPhieuXuat} className="text-[10px] font-black uppercase text-amber-800 hover:underline cursor-pointer">Tạo phiếu mới</button>
 </div>
 )}
 {dsNhapXuat.length > 0 && (
 <div className="border border-amber-200 bg-amber-100 rounded-lg p-3 space-y-2">
 <p className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
 <FileText size={12} /> Phiếu nháp của tôi ({dsNhapXuat.length})
 </p>
 {dsNhapXuat.map(d => (
 <div key={d.id} className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded-lg px-3 py-2">
 <div className="min-w-0">
 <p className="text-xs font-black text-slate-800 truncate">
 {d.maNhap || 'Phiếu nháp'}{d.issuedToName ? ` · ${d.issuedToName}` : ''}
 </p>
 <p className="text-[10px] font-semibold text-slate-500 truncate">
 {(d.items || []).length} dòng · {d.issueDate || ''}{d.note ? ` · ${d.note}` : ''}
 </p>
 </div>
 <div className="flex items-center gap-1.5 shrink-0">
 <button type="button" onClick={() => moPhieuNhapXuat(d)} className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer">Mở</button>
 <button type="button" onClick={() => xoaPhieuNhapXuat(d)} title="Xoá phiếu nháp" className="p-1.5 text-rose-600 hover:bg-rose-100 rounded-lg cursor-pointer"><Trash2 size={13} /></button>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 )}

 <form onSubmit={handleCreateIssue} className="p-6 space-y-6">
 {/* Thông tin phiếu — một hàng */}
 <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
 <div className="md:col-span-5">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Người nhận vật tư</label>
 {issueUserId ? (
 <div className="flex items-center justify-between gap-2 bg-indigo-100 border border-indigo-200 rounded-lg px-3.5 py-2">
 <span className="text-sm font-black text-indigo-800">
 <User size={14} className="inline mr-1.5 -mt-0.5" />{issueUserName}
 </span>
 <button
 type="button"
 onClick={() => { setIssueUserId(''); setIssueUserName(''); setIssueUserSearch(''); }}
 className="p-1 text-rose-500 hover:bg-rose-100 rounded-lg transition-all cursor-pointer"
 title="Bỏ chọn người nhận"
 >
 <X size={14} />
 </button>
 </div>
 ) : (
 <div className="relative">
 <input
 type="text"
 placeholder="Gõ tên người nhận để lọc…"
 value={issueUserSearch}
 onChange={e => setIssueUserSearch(e.target.value)}
 className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
 />
 {issueUserSearch && filteredUsers.length > 0 && (
 <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
 {filteredUsers.map(u => (
 <button
 type="button"
 key={u.id || u.uid || u.email || u.ten_that || 'x'}
 onClick={() => { setIssueUserId(u.uid || u.id || u.email || ''); setIssueUserName(u.ten_that || u.email || ''); setIssueUserSearch(''); }}
 className="w-full text-left px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-indigo-100 transition-colors flex items-center justify-between gap-2 border-b border-slate-100 last:border-0"
 >
 <span className="flex items-center gap-2">
 <User size={13} className="text-slate-400" />
 {u.ten_that || 'Không tên'}
 </span>
 <span className="text-[10px] font-mono font-normal text-slate-400 truncate max-w-[180px]">{u.email}</span>
 </button>
 ))}
 </div>
 )}
 {issueUserSearch && filteredUsers.length === 0 && (
 <p className="text-xs text-slate-400 mt-1">Không tìm thấy người dùng nào khớp tên "{issueUserSearch}".</p>
 )}
 </div>
 )}
 </div>
 <div className="md:col-span-2">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Ngày xuất</label>
 <input
 type="date"
 value={issueDate}
 onChange={e => setIssueDate(e.target.value)}
 className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
 />
 </div>
 <div className="md:col-span-5">
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Ghi chú phiếu</label>
 <input
 type="text"
 placeholder="Tuỳ chọn"
 value={issueNote}
 onChange={e => setIssueNote(e.target.value)}
 className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500"
 />
 </div>
 </div>

 {/* Thêm vật tư */}
 <div>
 <label className="text-[11px] font-black uppercase tracking-wider text-slate-500 block mb-1.5">Thêm vật tư xuất</label>
 <MaterialSearchAdder
 materials={materials.filter(m => m.status === 'active' && m.currentStock > 0)}
 onAdd={(mat) => setIssueItems(prev => [...prev, { materialId: mat.id || '', quantity: 1, projectCode: '' }])}
 placeholder="Gõ từ khoá bất kỳ trong mã, tên, quy cách, thương hiệu… rồi Enter (chỉ hiện vật tư còn tồn)"
 />
 <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
 <span className="text-slate-400">↑/↓ để chọn, Enter để thêm. Dự án chọn theo từng dòng:</span>
 {LOAI_KHO.map(l => (
 <span key={l.ma} className="inline-flex items-center gap-1.5" title={l.quyTacXuat}>
 <span className={`px-1.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${l.nhan}`}>{l.tenNgan}</span>
 <span className="text-slate-500">{l.quyTacXuat}</span>
 </span>
 ))}
 </div>
 </div>

 {/* Danh sách vật tư */}
 {issueItems.length === 0 ? (
 <div className="text-center py-10 bg-slate-100 border border-dashed border-slate-300 rounded-lg text-xs font-bold uppercase tracking-widest text-slate-400">
 Chưa có vật tư nào trong phiếu
 </div>
 ) : (
 <div className="rounded-lg border border-slate-200 overflow-hidden">
 <div className="overflow-x-auto max-h-[60vh] overflow-y-auto">
 <table className="w-full text-left border-collapse min-w-[860px]">
 <thead className="sticky top-0 z-10">
 <tr className="bg-slate-100 text-[11px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200 select-none">
 <th className="px-2 py-3 w-8 text-center">#</th>
 <th className="px-3 py-3">Vật tư</th>
 <th className="px-2 py-3 w-28">Mã thương hiệu</th>
 <th className="px-2 py-3 w-36">Tên thương hiệu</th>
 <th className="px-2 py-3 w-32 text-center">SL xuất · tồn</th>
 <th className="px-2 py-3 w-40">Dự án</th>
 <th className="px-2 py-3 w-36">Ghi chú vật tư</th>
 <th className="px-1 py-3 w-10"></th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200 text-sm">
 {issueItems.map((item, idx) => {
 const sel = materials.find(m => m.id === item.materialId);
 const lk = thongTinLoaiKho(loaiKhoCua(sel));
 const vuotTon = (Number(item.quantity) || 0) > (Number(sel?.currentStock) || 0);
 return (
 <tr key={idx} className="hover:bg-slate-100 align-middle">
 <td className="px-2 py-3 text-center text-xs font-bold text-slate-400">{idx + 1}</td>
 <td className="px-3 py-3 min-w-[220px]">
 <div className="flex items-center gap-2 flex-wrap">
 <span className="font-mono text-xs font-black text-indigo-700">{maHienThiCuaVatTu(sel) || 'N/A'}</span>
 <span className={`px-1.5 py-0.5 rounded-lg border text-[10px] font-black uppercase ${lk ? lk.nhan : 'bg-rose-100 text-rose-700 border-rose-200'}`}>
 {lk ? lk.tenNgan : 'Chưa phân loại — chưa xuất được'}
 </span>
 </div>
 <div className="font-semibold text-slate-800 leading-snug mt-0.5">{sel?.name || 'Vật tư không xác định'}</div>
 </td>
 <td className="px-2 py-3 font-mono text-xs text-slate-700 break-all">{sel?.maThuongHieu || '—'}</td>
 <td className="px-2 py-3 text-xs text-slate-700">{sel?.brand || '—'}</td>
 <td className="px-2 py-3">
 <div className="flex items-center gap-1.5 justify-center">
 <QtyInput
 value={item.quantity}
 onValueChange={v => handleIssueItemChange(idx, 'quantity', v)}
 className={`w-[4.5rem] bg-white border rounded-lg px-2 py-2 text-sm font-mono font-black text-center outline-none focus:border-indigo-500 ${vuotTon ? 'border-rose-400 text-rose-700' : 'border-slate-300'}`}
 />
 <span className="text-[11px] text-slate-400 w-8 truncate">{sel?.unit || ''}</span>
 </div>
 <div className={`text-[10px] text-center mt-1 whitespace-nowrap ${vuotTon ? 'font-bold text-rose-600' : 'text-slate-400'}`}>Tồn {fmt1(sel?.currentStock)}{vuotTon ? ' — vượt tồn' : ''}</div>
 </td>
 <td className="px-2 py-3">
 <ProjectSearchInput
 value={item.projectCode || ''}
 onChange={val => handleIssueItemChange(idx, 'projectCode', val)}
 options={loaiKhoCua(sel) === 'bom' ? allProjectOptions : [...allProjectOptions, { code: MA_XUONG, name: 'XƯỞNG' }]}
 placeholder={loaiKhoCua(sel) === 'bom' ? 'Bắt buộc chọn' : 'Về xưởng'}
 />
 </td>
 <td className="px-2 py-3">
 <input
 type="text"
 placeholder="Tuỳ chọn"
 value={item.note || ''}
 onChange={e => handleIssueItemChange(idx, 'note', e.target.value)}
 className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-indigo-500"
 />
 </td>
 <td className="px-1 py-3 text-center">
 <button
 type="button"
 title="Bỏ dòng này"
 onClick={() => setIssueItems(issueItems.filter((_, i) => i !== idx))}
 className="p-2 text-rose-500 hover:bg-rose-100 rounded-lg transition-all cursor-pointer"
 >
 <Trash2 size={15} />
 </button>
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 </div>
 )}

 {/* Thanh thao tác */}
 <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
 <p className="text-xs text-slate-500">
 {issueItems.length > 0
 ? <><span className="font-black text-slate-800">{issueItems.length}</span> dòng · <span className="font-black text-slate-800">{new Set(issueItems.map(i => i.materialId)).size}</span> mã vật tư</>
 : 'Thêm ít nhất một vật tư để xuất kho.'}
 </p>
 <div className="flex gap-2">
 <button
 type="button" onClick={xoaTrangPhieuXuat}
 className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer"
 >
 Xoá trắng
 </button>
 <button
 type="button"
 onClick={luuNhapPhieuXuat}
 disabled={isSubmitting}
 className="px-4 py-2.5 bg-amber-100 border border-amber-200 text-amber-800 rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
 >
 {nhapXuatId ? <Save size={14} /> : <FileText size={14} />}
 {nhapXuatId ? 'Cập nhật nháp' : 'Lưu nháp'}
 </button>
 <button
 type="submit"
 disabled={isSubmitting || issueItems.length === 0}
 className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:bg-slate-300 cursor-pointer"
 >
 {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
 Xuất kho
 </button>
 </div>
 </div>
 </form>
 </div>
 )}

 {/******************************** TAB: MÁY MÓC · CCDC ĐANG CẤP PHÁT ********************************/}
 {activeTab === 'ccdc' && (
 <div className="space-y-4">
 <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
 <div>
 <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
 <User size={15} className="text-violet-600" /> Máy móc, thiết bị, CCDC đang cấp phát
 </h3>
 <p className="text-[11px] text-slate-500 mt-1">Cấp phát qua phiếu Xuất kho (bắt buộc chọn người nhận). Thu hồi ở đây: tồn kho tăng lại và có phiếu nhập PN-… ghi "Thu hồi CCDC".</p>
 </div>
 <div className="flex gap-4 text-center shrink-0">
 <div><span className="block text-[10px] font-extrabold uppercase text-gray-400">Người đang giữ</span><span className="text-lg font-black text-slate-800">{new Set(dongCapPhatCCDC.map(d => d.khoa)).size}</span></div>
 <div><span className="block text-[10px] font-extrabold uppercase text-gray-400">Mã CCDC</span><span className="text-lg font-black text-slate-800">{new Set(dongCapPhatCCDC.map(d => d.mat.id)).size}</span></div>
 <div><span className="block text-[10px] font-extrabold uppercase text-gray-400">Trong kho</span><span className="text-lg font-black text-emerald-600">{fmt1(materials.filter(m => loaiKhoCua(m) === 'ccdc').reduce((t, m) => t + (Number(m.currentStock) || 0), 0))}</span></div>
 </div>
 </div>
 <div className="bg-white rounded-lg border border-gray-100 overflow-hidden shadow-sm">
 <div className="overflow-x-auto">
 <table className="w-full text-left border-collapse">
 <thead>
 <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-gray-100">
 <th className="px-4 py-3">Người đang giữ</th>
 <th className="px-4 py-3">Mã</th>
 <th className="px-4 py-3">Máy móc / CCDC</th>
 <th className="px-4 py-3 text-right">Đang giữ</th>
 <th className="px-4 py-3">Cấp lần cuối</th>
 {isKeeper && <th className="px-4 py-3 text-center">Thu hồi</th>}
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 text-xs font-semibold">
 {dongCapPhatCCDC.length === 0 ? (
 <tr><td colSpan={6} className="py-16 text-center text-slate-400 font-bold uppercase tracking-widest text-[11px]">Chưa có máy móc / CCDC nào đang cấp phát</td></tr>
 ) : dongCapPhatCCDC.map(d => {
 const dangMo = thuHoi && thuHoi.matId === d.mat.id && thuHoi.khoa === d.khoa;
 return (
 <React.Fragment key={`${d.mat.id}-${d.khoa}`}>
 <tr className="hover:bg-slate-100/50">
 <td className="px-4 py-3 font-black text-slate-800"><User size={12} className="inline mr-1.5 -mt-0.5 text-slate-400" />{d.ten}</td>
 <td className="px-4 py-3 font-mono font-black text-indigo-700"><MaVatTuCopy ma={maVatTuHienThi(d.mat.code)} iconSize={11} /></td>
 <td className="px-4 py-3 text-slate-800">{d.mat.name}</td>
 <td className="px-4 py-3 text-right font-mono font-black text-violet-700 whitespace-nowrap">{fmt1(d.soLuong)} {d.mat.unit}</td>
 <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{d.lanCuoi ? new Date(d.lanCuoi).toLocaleDateString('vi-VN') : '—'}{d.maPhieu && <span className="block font-mono text-[10px] text-slate-400">{d.maPhieu}</span>}</td>
 {isKeeper && (
 <td className="px-4 py-3 text-center">
 <button type="button" onClick={() => setThuHoi(dangMo ? null : { matId: d.mat.id!, khoa: d.khoa, soLuong: d.soLuong, ghiChu: '' })}
 className="px-3 py-1.5 rounded-lg border border-violet-200 bg-violet-100 text-violet-700 hover:bg-violet-200 text-[10px] font-black uppercase cursor-pointer">
 <RotateCcw size={12} className="inline mr-1 -mt-0.5" />Thu hồi
 </button>
 </td>
 )}
 </tr>
 {dangMo && thuHoi && (
 <tr className="bg-violet-100/60">
 <td colSpan={6} className="px-4 py-3">
 <div className="flex flex-wrap items-end gap-3">
 <label className="text-[10px] font-black uppercase text-slate-600">Số lượng thu hồi
 <input type="number" min={0} max={d.soLuong} step="any" value={thuHoi.soLuong}
 onChange={e => setThuHoi({ ...thuHoi, soLuong: Number(e.target.value) })}
 className="block mt-1 w-28 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-black outline-none focus:border-indigo-500" />
 </label>
 <label className="text-[10px] font-black uppercase text-slate-600 flex-1 min-w-[200px]">Tình trạng / ghi chú
 <input type="text" value={thuHoi.ghiChu} placeholder="VD: còn tốt, hỏng lưỡi cắt…"
 onChange={e => setThuHoi({ ...thuHoi, ghiChu: e.target.value })}
 className="block mt-1 w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-indigo-500" />
 </label>
 <button type="button" onClick={handleThuHoiCCDC} disabled={isSubmitting}
 className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-black uppercase cursor-pointer disabled:opacity-60">
 {isSubmitting ? <Loader2 size={12} className="inline animate-spin" /> : 'Xác nhận thu hồi'}
 </button>
 <button type="button" onClick={() => setThuHoi(null)} className="px-3 py-2 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-black uppercase cursor-pointer">Huỷ</button>
 </div>
 </td>
 </tr>
 )}
 </React.Fragment>
 );
 })}
 </tbody>
 </table>
 </div>
 </div>
 </div>
 )}

 {/* LỊCH SỬ XUẤT KHO — ngay dưới form lập phiếu xuất */}
 {activeTab === 'export' && xemLichSuKho && (
  hienLichSuPhieu('Lịch sử Xuất kho', <ArrowUpRight size={18} className="text-rose-600" />, phieuXuatKho, trangLichSuXuat, setTrangLichSuXuat, true, 'xuat')
 )}
 {/******************************** TAB 5: DANH SÁCH ĐỀ NGHỊ XUẤT PHỤ KIỆN DỰ ÁN ********************************/}
 {activeTab === 'requests' && (
  <div className="space-y-6">
 <div className="space-y-6">
 <div className="bg-white p-6 rounded-lg border border-gray-100 shadow-sm">
 <div className="border-b border-gray-100 pb-3 mb-5 flex items-center justify-between">
 <div>
 <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
 Danh sách yêu cầu xuất kho phụ kiện lắp ráp dự án
 </h3>
 <p className="text-[10px] text-gray-400 mt-1 uppercase font-semibold">Tạo phiếu tại đây hoặc đồng bộ từ đề nghị xuất phụ kiện — chờ Thủ kho duyệt</p>
 </div>
 <div className="flex items-center gap-2">
  <button
   onClick={() => setShowExportRequestModal(true)}
   className="px-3 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider shadow-md flex items-center gap-1.5 active:scale-95 transition-all"
  >
   <Plus size={13} />
   Tạo Phiếu Yêu Cầu Xuất
  </button>
   </div>

   {/* Bộ lọc người + thời gian — ẩn trên mobile (< lg), chỉ hiện trên PC bên phải nút Tạo phiếu */}
   {(() => {
    const reqPersons = Array.from(new Set(stockRequests.map(r => r.createdByName || r.requestedBy).filter(Boolean)));
    return (
     <div className="hidden lg:block space-y-2">
      {/* Lọc thời gian: từ ngày → đến ngày */}
      <div className="flex flex-wrap items-center gap-2">
       <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest">Thời gian:</span>
       <input type="date" value={reqTimeFrom} onChange={e => setReqTimeFrom(e.target.value)}
        className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500" />
       <span className="text-[9px] font-bold text-slate-400">đến</span>
       <input type="date" value={reqTimeTo} onChange={e => setReqTimeTo(e.target.value)}
        className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500" />
       {(reqTimeFrom || reqTimeTo) && (
        <button type="button" onClick={() => { setReqTimeFrom(''); setReqTimeTo(''); }}
         className="px-2 py-1 rounded-lg text-[9px] font-black uppercase text-rose-500 hover:bg-rose-100 cursor-pointer">
         Xóa lọc
        </button>
       )}
      </div>
      {/* Lọc người: dropdown */}
      {reqPersons.length > 1 && (
       <div className="flex flex-wrap items-center gap-2">
        <span className="text-[9px] font-black uppercase text-slate-400 tracking-widest">Người:</span>
        <select value={reqPersonFilter} onChange={e => setReqPersonFilter(e.target.value)}
         className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500">
         <option value="">Tất cả ({reqPersons.length})</option>
         {reqPersons.map(p => (
          <option key={p} value={p}>{p}</option>
         ))}
        </select>
       </div>
      )}
     </div>
    );
   })()}
   </div>

    {/* Lọc nhanh phiếu đã duyệt VƯỢT BOM — hiện trên mọi màn hình */}
    <div className="flex flex-wrap items-center gap-2">
     <button type="button"
      onClick={() => setReqBomFilter(f => (f === 'over' ? 'all' : 'over'))}
      className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-colors flex items-center gap-1.5 cursor-pointer ${reqBomFilter === 'over' ? 'bg-rose-100 border-rose-200 text-rose-700' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100'}`}
      title="Chỉ hiện các phiếu đã được duyệt vượt SL BOM của dự án">
      <AlertTriangle size={12} />
      Vượt BOM
      {reqBomFilter !== 'over' && stockRequests.some(laPhieuVuotBom) && (
       <span className="px-1.5 py-0.5 rounded-lg bg-rose-100 text-rose-600 text-[9px] font-black">{stockRequests.filter(laPhieuVuotBom).length}</span>
      )}
     </button>
     {reqBomFilter === 'over' && (
      <span className="text-[10px] font-bold text-slate-400">Đang chỉ hiện phiếu đã duyệt vượt SL BOM — bấm lại để xem tất cả</span>
     )}
     <div className="relative flex-1 min-w-[240px] max-w-md ml-auto">
      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input value={reqTim} onChange={e => setReqTim(e.target.value)} placeholder="Tra cứu: mã phiếu xuất PX-…, dự án, người đề nghị, vật tư"
       className="w-full pl-8 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold outline-none focus:border-indigo-400" data-tra-cuu-phieu-xuat />
      {reqTim && <button type="button" onClick={() => setReqTim('')} className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"><X size={13} /></button>}
     </div>
    </div>
    <div className="space-y-4">
 {loadingRequests ? (
   <div className="py-20 text-center"><Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" /></div>
   ) : filteredStockRequests.length > 0 ? (
   <>
    {/* ── CHỜ DUYỆT ── */}
    {filteredStockRequests.some(dangXuLyYCX) && (
    <div>
     <div className="flex items-center gap-2 mb-3">
      <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
       <h4 className="text-[11px] font-black uppercase tracking-widest text-amber-700">{`Đang xử lý (${reqPendingFiltered.length}) · chờ GĐ nhà máy duyệt ${reqPendingFiltered.filter(r => r.status === 'pending').length} · chờ thủ kho lập phiếu xuất ${reqPendingFiltered.filter(r => r.status === 'cho_xuat').length}`}</h4>
      <div className="flex-1 h-px bg-amber-200" />
     </div>
     <div className="space-y-3">
      {paginatedReqPending.map((req, idx) => {
      return (
       <div key={req.id || idx} data-yeu-cau-xuat={req.id || ''} className={`border border-amber-200 rounded-lg bg-amber-100/30 overflow-hidden font-semibold text-xs text-slate-700 transition-shadow ${diemNhanYCX === req.id ? 'ring-2 ring-indigo-500 ring-offset-2' : ''}`}>
        {/* Header yêu cầu */}
        <div className="p-4 bg-amber-100 flex flex-wrap items-center justify-between gap-3 border-b border-amber-100">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
         <p className="font-extrabold text-slate-900 text-xs sm:text-base uppercase tracking-tight leading-tight">Dự án: {(() => { const codes = Array.from(new Set(req.items?.map((x: any) => x.projectCode).filter(Boolean) || [])); return codes.length > 1 ? codes.join(', ') : (codes.length === 1 ? codes[0] : (req.projectCode || req.projectName || req.projectId)); })()}</p>
         <span className="block sm:inline-flex text-slate-300 self-center mt-1">|</span>
         <p className="text-[11px] font-bold text-slate-700">Người đề nghị: <span className="text-slate-900">{req.createdByName || req.createdByEmail || 'Thành viên'}</span>{(() => { const bp = boPhanCuaPhieu(req); return bp?.ten ? <span className={`ml-1.5 px-1.5 py-0.5 rounded-lg text-[9px] font-black ${mauBoPhanLap(bp.ma)}`}>{bp.ten}</span> : null; })()}</p>
         <span className="block sm:inline-flex text-slate-300 self-center mt-1">|</span>
         <p className="text-[9px] font-mono text-slate-400">
          {req.issuedToName ? `Xuất cho: ${req.issuedToName} | ` : ''}Ngày: {req.createdAt ? (typeof req.createdAt.toDate === 'function' ? req.createdAt.toDate().toLocaleString('vi-VN') : new Date(req.createdAt).toLocaleString('vi-VN')) : 'Vừa xong'}
         </p>
         {req.exportLabel && (<>
          <span className="text-slate-300">|</span>
          <p className="text-[9.5px] font-bold text-indigo-600 uppercase">Nhãn xuất: {req.exportLabel}</p>
         </>)}
         {req.notes && (<>
          <span className="text-slate-300">|</span>
          <p className="text-[9.5px] text-slate-500 normal-case font-medium">Ghi chú: {req.notes}</p>
         </>)}
        </div>
       <div className="flex flex-wrap items-center gap-3">
        {req.status === 'cho_xuat' ? (
         <span className="px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase bg-teal-100 text-teal-700 border border-teal-200" data-trang-thai-ycx="cho_xuat">
          {`GĐ nhà máy đã duyệt${req.gdDuyetBoi ? ` · ${req.gdDuyetBoi}` : ''} · chờ thủ kho lập phiếu xuất`}
         </span>
        ) : (
         <span className="px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase bg-amber-100 text-amber-700 border border-amber-100 animate-pulse" data-trang-thai-ycx="pending">
          Chờ Giám đốc nhà máy duyệt
         </span>
        )}
        {buildOverBomRows(req).length > 0 && (
         <span className="px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase bg-rose-100 text-rose-600 border border-rose-200 flex items-center gap-1" title="Duyệt phiếu này sẽ vượt SL BOM của dự án">
          <AlertTriangle size={10} /> Vượt BOM
         </span>
        )}
          {req.status === 'pending' && (hasRole('admin') || isKeeper || req.createdByEmail === user?.email) && (
         <button onClick={() => openEditRequest(req)} type="button"
          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-100/60 transition-colors cursor-pointer" title="Chỉnh sửa phiếu yêu cầu">
          <Pencil size={13} />
         </button>
         )}
        {req.status === 'pending' && req.createdByEmail === user?.email && (
         <button onClick={() => handleDeleteStockRequest(req)} type="button"
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100/60 transition-colors cursor-pointer" title="Xóa phiếu yêu cầu (chỉ người tạo)">
          <Trash2 size={13} />
         </button>
        )}
        {(req.status === 'pending' ? duyetYCX : isKeeper) && (
        <div className="flex items-center gap-2 pointer-events-auto">
         <button onClick={() => handleRejectStockRequest(req)} type="button"
          className="px-2.5 py-1 text-[10px] font-black uppercase border border-rose-200 bg-rose-100 text-rose-600 rounded-lg hover:bg-rose-100 active:scale-95 transition-all cursor-pointer">
          Từ chối
         </button>
         {req.status === 'pending' ? (
          <button onClick={() => handleGdDuyetYeuCau(req)} type="button" data-gd-duyet={req.id}
           className="px-3 py-1 text-[10px] font-black uppercase border border-indigo-200 bg-indigo-100 text-indigo-700 rounded-lg hover:bg-indigo-200 active:scale-95 transition-all flex items-center gap-1 cursor-pointer">
           <CheckCircle2 size={11} /> GĐ nhà máy duyệt
          </button>
         ) : (
          <button onClick={() => handleApproveStockRequest(req)} type="button" data-lap-phieu-xuat={req.id}
           className="px-3 py-1 text-[10px] font-black uppercase border border-emerald-200 bg-emerald-100 text-emerald-700 rounded-lg hover:bg-emerald-200 active:scale-95 transition-all flex items-center gap-1 cursor-pointer">
           <FileText size={11} /> Lập phiếu xuất kho
          </button>
         )}
        </div>
        )}
       </div>
       </div>
        {/* Danh sách vật tư — bảng rõ ràng */}
        <div className="p-4">
         <table className="w-full text-left border-collapse">
          <thead>
           <tr className="bg-amber-100/50 text-[9px] font-black uppercase tracking-widest text-amber-700 border-b border-amber-200">
            <th className="px-3 py-2 rounded-tl-lg w-8">STT</th>
            <th className="px-3 py-2">Tên vật tư</th>
            <th className="hidden md:table-cell px-3 py-2 text-center">SL BOM</th>
            <th className="hidden md:table-cell px-3 py-2 text-center">SL Đã Xuất</th>
            <th className="px-3 py-2 text-center">SL Xuất</th>
            <th className="px-3 py-2">ĐVT</th>
            <th className="px-3 py-2">Tồn kho</th>
            <th className="px-3 py-2 rounded-tr-lg">Dự án</th>
           </tr>
          </thead>
          <tbody className="divide-y divide-amber-100">
           {req.items?.map((it: any, i: number) => {
            const itemName = it.name || it.materialName;
            const mItem = timVatTuCuaDong(it);
            const currentStock = mItem?.currentStock || 0;
            const isSufficient = round1(currentStock) >= round1(it.quantity);
            const reqProjectCode = (it.projectCode || req.projectCode || '').trim();
            const reqMatCode = (it.materialCode || mItem?.code || '').trim().toUpperCase();
            const reqBomTotal = (reqProjectCode && reqProjectCode !== 'GENERAL_XUONG' && reqMatCode)
              ? (bomNeededByCodeProject[`${reqMatCode}||${reqProjectCode}`] || 0)
              : 0;
            const reqIssuedQty = (reqProjectCode && reqProjectCode !== 'GENERAL_XUONG' && reqMatCode)
              ? getIssuedForProject(reqMatCode, reqProjectCode)
              : 0;
            const reqFullyIssued = reqBomTotal > 0 && round1(reqIssuedQty) >= round1(reqBomTotal);
            return (
             <tr key={i} className="bg-white/60">
              <td className="px-3 py-2 text-[10px] font-mono text-slate-400">{i + 1}</td>
              <td className="px-3 py-2">
               <p className="text-[11px] font-black text-slate-800 uppercase">{itemName}</p>
               {(() => {
                const maDong = maVatTuHienThi(it.materialCode || mItem?.code);
                if (!maDong) return null;
                return (
                 <div className="flex items-center gap-1 mt-0.5">
                  <MaVatTuCopy ma={maDong} className="text-[9px] font-mono text-slate-400" textClassName="" iconSize={11}><span data-ma-vat-tu-ycx>{maDong}</span></MaVatTuCopy>
                  {mItem && (
                   <button type="button" onClick={() => setSelectedMaterial(mItem)}
                    title="Lịch sử biến động vật tư"
                    className="p-0.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-100 cursor-pointer transition-colors">
                    <History size={11} />
                   </button>
                  )}
                 </div>
                );
               })()}
              </td>
              <td className="hidden md:table-cell px-3 py-2 text-center">
               {reqBomTotal > 0 ? (
                <span className="text-[11px] font-black font-mono text-indigo-700">{fmt1(reqBomTotal)}</span>
               ) : (
                <span className="text-[10px] text-slate-400 italic">—</span>
               )}
              </td>
              <td className="hidden md:table-cell px-3 py-2 text-center">
               {reqBomTotal > 0 ? (
                <span className={`text-[11px] font-black font-mono px-2 py-0.5 rounded-lg ${reqFullyIssued ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{fmt1(reqIssuedQty)}</span>
               ) : (
                <span className="text-[10px] text-slate-400 italic">—</span>
               )}
              </td>
              <td className="px-3 py-2 text-center">
               {reqFullyIssued ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase tracking-wider whitespace-nowrap" title={`Đã xuất đủ ${reqIssuedQty}/${reqBomTotal} — không cho xuất nữa`}>
                 <CheckCircle2 size={11} /> XUẤT ĐỦ
                </span>
               ) : (
                <span className="text-sm font-black text-amber-700">{fmt1(it.quantity)}</span>
               )}
              </td>
              <td className="px-3 py-2 text-[10px] font-bold text-slate-500 uppercase">{it.unit || 'Cái'}</td>
              <td className="px-3 py-2">
               <span className={`text-[10px] font-black font-mono px-2 py-0.5 rounded-lg ${isSufficient ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'}`}>
                {fmt1(currentStock)}
               </span>
              </td>
              <td className="px-3 py-2 text-[10px] font-bold text-indigo-600">{it.projectCode || req.projectCode || req.projectName || '—'}</td>
             </tr>
            );
           })}
          </tbody>
         </table>
        </div>
       {laPhieuVuotBom(req) && req.overBomNote && (
        <div className="px-4 pb-4 text-[10px] font-bold text-rose-700 flex items-start gap-1.5">
         <AlertTriangle size={11} className="mt-0.5 shrink-0" />
         <span>{req.overBomNote}{req.overBomBy ? ` — duyệt bởi ${req.overBomBy}` : ''}</span>
        </div>
       )}
       {req.rejectReason && (
        <div className="px-4 pb-4 font-mono text-[10px] text-rose-700">* Lý do từ chối: {req.rejectReason}</div>
       )}
      </div>
      );
     })}
      </div>
      {/* Phân trang chờ duyệt */}
      {reqPendingPageCount > 1 && (
       <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-amber-100">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
         Trang {reqPendingPage} / {reqPendingPageCount} — {reqPendingFiltered.length} phiếu
        </span>
        <div className="flex items-center gap-1.5">
         <button type="button" disabled={reqPendingPage <= 1} onClick={() => setReqPendingPage(p => Math.max(1, p - 1))}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed">Trước</button>
         {getPageNumbers(reqPendingPageCount, reqPendingPage).map((p, idx) => typeof p === 'string' ? (
          <span key={`ep-${idx}`} className="px-1 text-slate-400 text-[10px]">...</span>
         ) : (
          <button key={p} type="button" onClick={() => setReqPendingPage(p)}
           className={`min-w-[28px] h-7 rounded-lg text-[10px] font-black transition-colors ${p === reqPendingPage ? 'bg-amber-500 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}>{p}</button>
         ))}
         <button type="button" disabled={reqPendingPage >= reqPendingPageCount} onClick={() => setReqPendingPage(p => Math.min(reqPendingPageCount, p + 1))}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed">Sau</button>
        </div>
       </div>
      )}
     </div>
     )}

     {/* ── ĐÃ DUYỆT ── */}
    {reqDoneFiltered.length > 0 && (
    <div>
     <div className="flex items-center gap-2 mb-3">
      <div className="w-2 h-2 rounded-full bg-emerald-500" />
       <h4 className="text-[11px] font-black uppercase tracking-widest text-emerald-700">Đã xử lý ({reqDoneFiltered.length})</h4>
      <div className="flex-1 h-px bg-emerald-200" />
     </div>
     <div className="space-y-3">
      {paginatedReqDone.map((req, idx) => {
      return (
      <div key={req.id || idx} data-yeu-cau-xuat={req.id || ''} className={`border border-emerald-200 rounded-lg overflow-hidden font-semibold text-xs text-slate-700 bg-emerald-100/30 transition-shadow ${diemNhanYCX === req.id ? 'ring-2 ring-indigo-500 ring-offset-2' : ''}`}>
       {/* Header yêu cầu */}
       <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b bg-emerald-100 border-emerald-100">
       <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
         <div className="flex flex-col items-start gap-1">
          <p className="font-extrabold text-slate-900 text-base sm:text-xl uppercase tracking-tight leading-tight">Dự án: {(() => { const codes = Array.from(new Set(req.items?.map((x: any) => x.projectCode).filter(Boolean) || [])); return codes.length > 1 ? codes.join(', ') : (codes.length === 1 ? codes[0] : (req.projectCode || req.projectName || req.projectId)); })()}</p>
          <span className="px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase bg-emerald-100 text-emerald-700 border border-emerald-200">Đã cấp phát</span>
         </div>
         <span className="text-slate-300 self-center mt-1">|</span>
         <p className="text-[11px] font-bold text-slate-700">Người đề nghị: <span className="text-slate-900">{req.createdByName || req.createdByEmail || 'Thành viên'}</span>{(() => { const bp = boPhanCuaPhieu(req); return bp?.ten ? <span className={`ml-1.5 px-1.5 py-0.5 rounded-lg text-[9px] font-black ${mauBoPhanLap(bp.ma)}`}>{bp.ten}</span> : null; })()}</p>
         <span className="text-slate-300 self-center mt-1">|</span>
         <p className="text-[9px] font-mono text-slate-400">
          {req.issuedToName ? `Xuất cho: ${req.issuedToName} | ` : ''}Ngày: {req.createdAt ? (typeof req.createdAt.toDate === 'function' ? req.createdAt.toDate().toLocaleString('vi-VN') : new Date(req.createdAt).toLocaleString('vi-VN')) : 'Vừa xong'}
         </p>
        {req.exportLabel && (<>
         <span className="text-slate-300">|</span>
         <p className="text-[9.5px] font-bold text-indigo-600 uppercase">Nhãn xuất: {req.exportLabel}</p>
        </>)}
        {req.notes && (<>
         <span className="text-slate-300">|</span>
         <p className="text-[9.5px] text-slate-500 normal-case font-medium">Ghi chú: {req.notes}</p>
        </>)}
       </div>
       <div className="flex items-center gap-3">
        {maPhieuXuatCua(req) ? (
         <button type="button" onClick={() => setExpandedTicket(maPhieuXuatCua(req))} data-xem-phieu-xuat={maPhieuXuatCua(req)}
          className="px-2.5 py-1 rounded-lg text-[10px] font-black border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100 flex items-center gap-1 cursor-pointer">
          <FileText size={11} /> {`Phiếu xuất ${maPhieuXuatCua(req)}`}
         </button>
        ) : <span className="text-[10px] font-semibold text-slate-400">Chưa dò được mã phiếu xuất</span>}
        {req.gdDuyetBoi && <span className="text-[10px] font-semibold text-slate-500">{`GĐ nhà máy duyệt: ${req.gdDuyetBoi}${req.gdDuyetLuc ? ` · ${new Date(req.gdDuyetLuc).toLocaleString('vi-VN')}` : ''}`}</span>}
        {req.approvedBy && <span className="text-[10px] font-semibold text-slate-500">{`Thủ kho lập phiếu: ${req.approvedBy}${req.approvedAt ? ` · ${new Date(req.approvedAt).toLocaleString('vi-VN')}` : ''}`}</span>}
        {laPhieuVuotBom(req) && (
         <span className="px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase bg-rose-100 text-rose-600 border border-rose-200 flex items-center gap-1" title={req.overBomNote || 'Phiếu được duyệt vượt SL BOM của dự án'}>
          <AlertTriangle size={10} /> Vượt BOM
         </span>
        )}
       </div>
       </div>
       <div className="px-4 py-3 flex flex-wrap gap-1.5">
        {req.items?.map((it: any, i: number) => {
         const itemName = it.name || it.materialName;
         const mItem = timVatTuCuaDong(it);
         return (
          <span key={i} className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-[10px] font-bold">
           <span className="text-slate-800 uppercase">{itemName}</span>
           <span className="font-black text-emerald-600">x{fmt1(it.quantity)}</span>
          </span>
         );
        })}
       </div>
       {laPhieuVuotBom(req) && req.overBomNote && (
        <div className="px-4 pb-4 text-[10px] font-bold text-rose-700 flex items-start gap-1.5">
         <AlertTriangle size={11} className="mt-0.5 shrink-0" />
         <span>{req.overBomNote}{req.overBomBy ? ` — duyệt bởi ${req.overBomBy}` : ''}</span>
        </div>
       )}
       {req.rejectReason && (
        <div className="px-4 pb-4 font-mono text-[10px] text-rose-700">* Lý do từ chối: {req.rejectReason}</div>
       )}
      </div>
      );
     })}
      </div>
      {/* Phân trang đã xử lý */}
      {reqDonePageCount > 1 && (
       <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-100">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
         Trang {reqDonePage} / {reqDonePageCount} — {reqDoneFiltered.length} phiếu
        </span>
        <div className="flex items-center gap-1.5">
         <button type="button" disabled={reqDonePage <= 1} onClick={() => setReqDonePage(p => Math.max(1, p - 1))}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed">Trước</button>
         {getPageNumbers(reqDonePageCount, reqDonePage).map((p, idx) => typeof p === 'string' ? (
          <span key={`ed-${idx}`} className="px-1 text-slate-400 text-[10px]">...</span>
         ) : (
          <button key={p} type="button" onClick={() => setReqDonePage(p)}
           className={`min-w-[28px] h-7 rounded-lg text-[10px] font-black transition-colors ${p === reqDonePage ? 'bg-emerald-500 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}>{p}</button>
         ))}
         <button type="button" disabled={reqDonePage >= reqDonePageCount} onClick={() => setReqDonePage(p => Math.min(reqDonePageCount, p + 1))}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed">Sau</button>
        </div>
       </div>
      )}
     </div>
     )}

     {/* ── TỪ CHỐI ── */}
    {reqRejectedFiltered.length > 0 && (
    <div>
     <div className="flex items-center gap-2 mb-3">
      <div className="w-2 h-2 rounded-full bg-rose-500" />
       <h4 className="text-[11px] font-black uppercase tracking-widest text-rose-700">Từ chối ({reqRejectedFiltered.length})</h4>
      <div className="flex-1 h-px bg-rose-200" />
      <button type="button" onClick={() => setHienTuChoi(v => !v)} data-hien-tu-choi={hienTuChoi ? 'mo' : 'dong'}
       className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border border-rose-200 bg-white text-rose-700 hover:bg-rose-100 flex items-center gap-1 cursor-pointer">
       {hienTuChoi ? <EyeOff size={11} /> : <Eye size={11} />} {hienTuChoi ? 'Ẩn' : 'Hiện'}
      </button>
     </div>
     {hienTuChoi && (<>
     <div className="space-y-3">
      {paginatedReqRejected.map((req, idx) => {
      return (
      <div key={req.id || idx} data-yeu-cau-xuat={req.id || ''} className={`border border-rose-200 rounded-lg overflow-hidden font-semibold text-xs text-slate-700 bg-rose-100/30 transition-shadow ${diemNhanYCX === req.id ? 'ring-2 ring-indigo-500 ring-offset-2' : ''}`}>
       {/* Header yêu cầu */}
       <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b bg-rose-100 border-rose-100">
       <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
         <p className="font-extrabold text-slate-900 text-base sm:text-xl uppercase tracking-tight leading-tight">Dự án: {(() => { const codes = Array.from(new Set(req.items?.map((x: any) => x.projectCode).filter(Boolean) || [])); return codes.length > 1 ? codes.join(', ') : (codes.length === 1 ? codes[0] : (req.projectCode || req.projectName || req.projectId)); })()}</p>
         <span className="text-slate-300 self-center mt-1">|</span>
         <p className="text-[11px] font-bold text-slate-700">Người đề nghị: <span className="text-slate-900">{req.createdByName || req.createdByEmail || 'Thành viên'}</span>{(() => { const bp = boPhanCuaPhieu(req); return bp?.ten ? <span className={`ml-1.5 px-1.5 py-0.5 rounded-lg text-[9px] font-black ${mauBoPhanLap(bp.ma)}`}>{bp.ten}</span> : null; })()}</p>
         <span className="text-slate-300 self-center mt-1">|</span>
         <p className="text-[9px] font-mono text-slate-400">
          {req.issuedToName ? `Xuất cho: ${req.issuedToName} | ` : ''}Ngày: {req.createdAt ? (typeof req.createdAt.toDate === 'function' ? req.createdAt.toDate().toLocaleString('vi-VN') : new Date(req.createdAt).toLocaleString('vi-VN')) : 'Vừa xong'}
         </p>
        {req.approvedBy && (<>
         <span className="text-slate-300">|</span>
         <p className="text-[9.5px] font-bold text-slate-600 uppercase">Người từ chối: {req.approvedBy}</p>
        </>)}
       </div>
       <div className="flex items-center gap-3">
        <span className="px-2.5 py-0.5 rounded-lg text-[9px] font-black uppercase bg-rose-100 text-rose-600 border border-rose-100">
         Từ chối
        </span>
       </div>
       </div>
       <div className="px-4 py-3 flex flex-wrap gap-1.5">
        {req.items?.map((it: any, i: number) => {
         const itemName = it.name || it.materialName;
         return (
          <span key={i} className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-[10px] font-bold">
           <span className="text-slate-800 uppercase">{itemName}</span>
           <span className="font-black text-rose-500">x{fmt1(it.quantity)}</span>
          </span>
         );
        })}
       </div>
       {req.rejectReason && (
        <div className="px-4 pb-4 font-mono text-[10px] text-rose-700">* Lý do từ chối: {req.rejectReason}</div>
       )}
      </div>
      );
     })}
      </div>
      {/* Phân trang từ chối */}
      {reqRejectedPageCount > 1 && (
       <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-rose-100">
        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
         Trang {reqRejectedPage} / {reqRejectedPageCount} — {reqRejectedFiltered.length} phiếu
        </span>
        <div className="flex items-center gap-1.5">
         <button type="button" disabled={reqRejectedPage <= 1} onClick={() => setReqRejectedPage(p => Math.max(1, p - 1))}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed">Trước</button>
         {getPageNumbers(reqRejectedPageCount, reqRejectedPage).map((p, idx) => typeof p === 'string' ? (
          <span key={`er-${idx}`} className="px-1 text-slate-400 text-[10px]">...</span>
         ) : (
          <button key={p} type="button" onClick={() => setReqRejectedPage(p)}
           className={`min-w-[28px] h-7 rounded-lg text-[10px] font-black transition-colors ${p === reqRejectedPage ? 'bg-rose-500 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'}`}>{p}</button>
         ))}
         <button type="button" disabled={reqRejectedPage >= reqRejectedPageCount} onClick={() => setReqRejectedPage(p => Math.min(reqRejectedPageCount, p + 1))}
          className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed">Sau</button>
        </div>
       </div>
      )}
     </>) }
     </div>
     )}
    </>
   ) : (
   <div className="py-20 text-center text-slate-400 font-bold uppercase tracking-widest text-xs">
    Không có yêu cầu xuất phụ kiện nào đang ghi nhận tại xưởng.
   </div>
  )}
     </div>
    </div>

   </div>
  </div>
  )}

 {/******************************** TAB 6: KIỂM KÊ KHO SẢN XUẤT ********************************/}
 {activeTab === 'stocktake' && isKeeper && (
 <div className="space-y-6">

 {/* Tab nhỏ trong Kiểm kê: Kiểm kê cân đối / Đối chiếu / Xóa vật tư (logic app cũ + chức năng mới) */}
 <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 w-fit flex-wrap">
 <button
 type="button"
 onClick={() => setStocktakeSubTab('stocktake')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
 stocktakeSubTab === 'stocktake'
 ? 'bg-white text-indigo-700 shadow-sm border border-gray-100'
 : 'text-slate-500 hover:text-slate-700'
 }`}
 >
 <RefreshCw size={13} className="inline mr-1.5 -mt-0.5" />
 Kiểm kê cân đối
 </button>
 <button
 type="button"
 onClick={() => setStocktakeSubTab('reconcile')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
 stocktakeSubTab === 'reconcile'
 ? 'bg-white text-emerald-700 shadow-sm border border-gray-100'
 : 'text-slate-500 hover:text-slate-700'
 }`}
 >
 <ClipboardCheck size={13} className="inline mr-1.5 -mt-0.5" />
 Đối chiếu
 </button>
 <button
 type="button"
 onClick={() => setStocktakeSubTab('delete')}
 className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
 stocktakeSubTab === 'delete'
 ? 'bg-white text-rose-700 shadow-sm border border-gray-100'
 : 'text-slate-500 hover:text-slate-700'
 }`}
 >
 <Trash2 size={13} className="inline mr-1.5 -mt-0.5" />
 Xóa vật tư
 </button>
 </div>

 {/*************** TAB NHỎ 1: KIỂM KÊ CÂN ĐỐI ***************/}
 {stocktakeSubTab === 'stocktake' && (
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

 {/* Form nạp tồn thực tế */}
 <div className="lg:col-span-8 bg-white p-6 rounded-lg border border-gray-100 shadow-sm">
 <div className="border-b border-gray-100 pb-3 mb-5">
 <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
 Cân đối và kiểm kê chênh lệch số lượng
 </h3>
 <p className="text-[10px] text-gray-400 mt-1 uppercase font-semibold">Thủ kho tiến hành đối chiếu tồn máy tính và nhập tồn thực tế rà soát chênh lệch</p>
 </div>

 <form onSubmit={handleConfirmStockTake} className="space-y-6">

 {/* Lọc nhóm vật tư */}
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Nhóm vật tư:</label>
 <select
 value={stocktakeCategoryFilter}
 onChange={e => { setStocktakeCategoryFilter(e.target.value); setSelectedStockTakeMatId(''); }}
 className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold outline-none focus:border-indigo-500"
 >
 <option value="">Tất cả nhóm</option>
 {nhomVatTu.map(cat => <option key={cat} value={cat}>{cat}</option>)}
 </select>
 </div>

 {/* Chọn vật tư */}
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Vật tư kiểm kê:</label>
 <MaterialSearchSelect
 materials={materials.filter(m => m.status === 'active' && (!stocktakeCategoryFilter || m.category === stocktakeCategoryFilter))}
 value={selectedStockTakeMatId}
 onSelect={(id) => {
 setSelectedStockTakeMatId(id);
 const mat = materials.find(m => m.id === id);
 setActualStockInput(mat ? mat.currentStock : 0);
 }}
 placeholder="Gõ tên/mã vật tư cần đối soát..."
 />
 {selectedStockTakeMatId && (() => {
 const sel = materials.find(m => m.id === selectedStockTakeMatId);
 return sel ? (
 <p className="mt-1 text-[9px] font-bold text-indigo-600 uppercase tracking-wide">
 ✓ Đã chọn: {maHienThiCuaVatTu(sel)} - {sel.name} (Tồn máy tính: {fmt1(sel.currentStock)} {sel.unit})
 </p>
 ) : null;
 })()}
 </div>

 {selectedStockTakeMatId && (() => {
 const mat = materials.find(m => m.id === selectedStockTakeMatId)!;
 const bVal = round1(mat.currentStock || 0);
 const aVal = round1(Number(actualStockInput) || 0);
 const diff = round1(aVal - bVal);

 return (
 <div className="p-4 bg-slate-100 rounded-lg border border-slate-200 text-xs font-bold space-y-4">
 <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-center">
 <div className="bg-white p-3 rounded-lg border border-slate-100">
 <p className="text-[10px] text-gray-400 uppercase">Tồn máy tính</p>
 <p className="text-base font-black text-slate-700 font-mono mt-1">{fmt1(bVal)} {mat.unit}</p>
 </div>

 <div className="bg-white p-3 rounded-lg border border-indigo-200">
 <p className="text-[10px] text-indigo-600 uppercase">Nhập Tồn thực tế</p>
 <input
 type="number"
 min="0"
 value={actualStockInput}
 onChange={e => setActualStockInput(Math.max(0, Number(e.target.value) || 0))}
 className="w-full bg-slate-100 text-center font-black font-mono text-base border-0 focus:ring-0 p-1 mt-1 font-bold rounded-lg"
 />
 </div>

 <div className={`col-span-2 md:col-span-1 p-3 rounded-lg border flex flex-col justify-center items-center ${
 diff === 0
 ? 'bg-slate-100 border-slate-200 text-slate-600'
 : diff > 0
 ? 'bg-emerald-100 border-emerald-200 text-emerald-700'
 : 'bg-rose-100 border-rose-200 text-rose-700'
 }`}>
 <p className="text-[10px] uppercase">Chênh lệch</p>
 <p className="text-base font-black mt-1 font-mono">
 {diff === 0 ? 'Khớp tồn (0)' : `${diff > 0 ? 'Thừa +' : 'Thiếu '}${fmt1(Math.abs(diff))}`}
 </p>
 </div>
 </div>

 {/* Ghi chú */}
 <div className="space-y-1 font-bold text-xs uppercase text-slate-700">
 <p>Giải trình gãy lỗi / Lý do chênh lệch:</p>
 <textarea
 rows={3}
 placeholder="Ví dụ: Thao tác nhầm lẫn phiếu xuất, hỏng hóc hao hụt ván, v.v..."
 className="bg-white w-full border border-slate-200 rounded-lg font-normal p-3 outline-none focus:border-indigo-500 text-xs/relaxed"
 value={stockTakeNote}
 onChange={e => setStockTakeNote(e.target.value)}
 />
 </div>

 <div className="pt-2">
 <button
 type="button"
 onClick={handleConfirmStockTake}
 disabled={isSubmitting || diff === 0}
 className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg uppercase tracking-wider font-black flex items-center justify-center gap-1.5 shadow disabled:bg-gray-200 cursor-pointer"
 >
 {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
 Xác nhận điều chỉnh cân đối cơ sở dữ liệu
 </button>
 </div>
 </div>
 );
 })()}
 </form>
 </div>

 {/* Tôn trọng sổ sách */}
 <div className="lg:col-span-4 bg-slate-100 p-6 rounded-lg border border-slate-200/50 space-y-4">
 <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1">
 <Info size={14} className="text-indigo-600" />
 Luật Kiểm Kê Kho Hàng
 </h4>
 <div className="text-[11px] font-semibold text-slate-600 space-y-2 uppercase leading-relaxed text-justify">
 <p className="normal-case font-normal text-slate-500">Mục tiêu là phản ánh đúng thực tế lắp ráp tại xưởng:</p>
 <p>• Số lượng thừa hay thiếu hụt đều bắt buộc giải trình cụ thể.</p>
 <p>• Việc khớp tồn sẽ đồng bộ số lượng hiện thời tức thời về đúng Tồn thực tế vừa kiểm tra.</p>
 <p>• Phải ghi đầy đủ Sổ cái giao dịch để phòng hờ thanh tra tài chính.</p>
 </div>
 </div>
 </div>
 )}

 {/*************** TAB NHỎ 2: ĐỐI CHIẾU (lọc danh sách → xuất Excel → nhập Excel → chênh lệch → lịch sử biến động) ***************/}
 {stocktakeSubTab === 'reconcile' && (
 <div className="space-y-6">

 {/* Bộ lọc danh sách + xuất / nhập Excel */}
 <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col xl:flex-row xl:items-end justify-between gap-4">
 <div className="flex items-end gap-3 flex-wrap flex-1">
 <div className="space-y-1 w-full sm:w-56">
 <label className="text-[10px] font-black uppercase text-slate-600 block">Nhóm vật tư</label>
 <select
 value={reconcileCategoryFilter}
 onChange={e => setReconcileCategoryFilter(e.target.value)}
 className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none cursor-pointer"
 >
 <option value="all">Tất cả nhóm</option>
 {nhomVatTu.map(cat => <option key={cat} value={cat}>{cat}</option>)}
 </select>
 </div>

 <div className="space-y-1 w-full sm:w-80">
 <label className="text-[10px] font-black uppercase text-slate-600 block">Lọc theo tên / mã vật tư</label>
 <div className="relative">
 <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
 <input
 type="text"
 placeholder="Tìm mã hoặc tên vật tư..."
 value={reconcileSearch}
 onChange={e => setReconcileSearch(e.target.value)}
 className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-indigo-500 bg-slate-100/50"
 />
 </div>
 </div>

 <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 pb-2.5">
 {vatTuDoiChieu.length} vật tư khớp bộ lọc
 </span>
 </div>

 <div className="flex items-center gap-2 flex-wrap">
 <button
 type="button"
 onClick={handleXuatExcelDoiChieu}
 className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer"
 >
 <Download size={15} />
 Xuất Excel đối chiếu
 </button>
 <label className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md cursor-pointer active:scale-95 transition-all">
 <Upload size={15} />
 Nhập Excel đã kiểm
 <input
 ref={reconcileFileInputRef}
 type="file"
 accept=".xlsx, .xls"
 className="hidden"
 onChange={handleChonFileDoiChieu}
 />
 </label>
 </div>
 </div>

 {/* Danh sách vật tư theo bộ lọc */}
 <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
 <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
 <div>
 <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
 <ClipboardCheck size={15} className="text-emerald-600" />
 Danh sách vật tư theo bộ lọc
 </h3>
 <p className="text-[10px] text-gray-400 mt-1 uppercase font-semibold">
 Xuất Excel để lấy đúng danh sách đang xem, kiểm thực tế rồi điền cột "{COT_DOI_CHIEU.tonKiem}" và nhập lại
 </p>
 </div>
 <span className="text-[10px] font-mono font-black text-slate-500 bg-slate-100 border border-slate-200 px-3 py-1 rounded-lg">
 Trang {currentReconcilePage}/{reconcilePageCount} • {vatTuDoiChieu.length} dòng
 </span>
 </div>

 <div className="overflow-x-auto">
 <table className="w-full text-left text-xs">
 <thead className="bg-slate-100 text-slate-500 uppercase text-[10px] font-black">
 <tr>
 <th className="px-4 py-3 w-14">STT</th>
 <th className="px-4 py-3">Mã vật tư</th>
 <th className="px-4 py-3">Tên vật tư</th>
 <th className="px-4 py-3">Nhóm</th>
 <th className="px-4 py-3 w-16">ĐVT</th>
 <th className="px-4 py-3 text-right">Tồn máy tính</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-gray-100 font-bold text-slate-700">
 {paginatedDoiChieu.map((m, idx) => (
 <tr key={m.id || m.code} className="hover:bg-slate-100">
 <td className="px-4 py-2.5 text-slate-400 font-mono">{(currentReconcilePage - 1) * RECONCILE_PAGE_SIZE + idx + 1}</td>
 <td className="px-4 py-2.5 font-mono text-indigo-700"><MaVatTuCopy ma={maHienThiCuaVatTu(m)} iconSize={12} /></td>
 <td className="px-4 py-2.5 normal-case">{tenVatTuCoPipe(m)}</td>
 <td className="px-4 py-2.5 normal-case text-slate-500">{m.category || '—'}</td>
 <td className="px-4 py-2.5 text-slate-500">{m.unit}</td>
 <td className="px-4 py-2.5 text-right font-mono">{fmt1(m.currentStock)}</td>
 </tr>
 ))}
 {paginatedDoiChieu.length === 0 && (
 <tr>
 <td colSpan={7} className="px-4 py-10 text-center text-slate-400 text-[11px] font-black uppercase tracking-widest">
 Không có vật tư nào khớp bộ lọc
 </td>
 </tr>
 )}
 </tbody>
 </table>
 </div>

 <div className="px-4 pb-3">
 <PaginationBar
 pageCount={reconcilePageCount}
 current={currentReconcilePage}
 onPageChange={setReconcilePage}
 label="danh sách đối chiếu"
 />
 </div>
 </div>

 {/* Kết quả đối chiếu chênh lệch sau khi nhập file */}
 {ketQuaDoiChieu && (
 <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
 <div className="px-5 py-3 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
 <div>
 <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
 <FileSpreadsheet size={15} className="text-indigo-600" />
 Kết quả đối chiếu chênh lệch
 </h3>
 <p className="text-[10px] text-gray-400 mt-1 uppercase font-semibold">
 File: {reconcileFileName || '(không tên)'} • {ketQuaDoiChieu.tongHop.soDongExcel} dòng • {ketQuaDoiChieu.tongHop.khop} khớp tồn • {ketQuaDoiChieu.tongHop.khongThay} không tìm thấy
 </p>
 </div>
 <div className="flex items-center gap-2 flex-wrap">
 <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase border border-emerald-200">
 Thừa {ketQuaDoiChieu.tongHop.thua} dòng/+{fmt1(ketQuaDoiChieu.tongHop.tongThua)}
 </span>
 <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 text-[10px] font-black uppercase border border-rose-200">
 Thiếu {ketQuaDoiChieu.tongHop.thieu} dòng/-{fmt1(ketQuaDoiChieu.tongHop.tongThieu)}
 </span>
 <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-black uppercase border border-slate-200">
 Bỏ qua {ketQuaDoiChieu.tongHop.boQua}
 </span>
 </div>
 </div>

 <div className="max-h-[420px] overflow-auto">
 <table className="w-full text-left text-xs">
 <thead className="bg-slate-100 text-slate-500 uppercase text-[10px] font-black sticky top-0">
 <tr>
 <th className="px-4 py-3 w-16">Dòng</th>
 <th className="px-4 py-3">Mã vật tư</th>
 <th className="px-4 py-3">Tên vật tư</th>
 <th className="px-4 py-3 w-16">ĐVT</th>
 <th className="px-4 py-3 text-right">Tồn máy tính</th>
 <th className="px-4 py-3 text-right">Tồn kiểm</th>
 <th className="px-4 py-3 text-right">Chênh lệch</th>
 <th className="px-4 py-3 w-28">Trạng thái</th>
 <th className="px-4 py-3">Ghi chú</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-gray-100 font-bold text-slate-700">
 {sapXepBangDoiChieu(ketQuaDoiChieu.rows).map((r, i) => (
 <tr key={`${r.dongExcel}-${i}`} className={r.trangThai === 'thừa' || r.trangThai === 'thiếu' ? 'bg-amber-100/60' : ''}>
 <td className="px-4 py-2.5 font-mono text-slate-400">{r.dongExcel}</td>
 <td className="px-4 py-2.5 font-mono text-indigo-700">{r.code ? maVatTuHienThi(r.code) : '—'}</td>
 <td className="px-4 py-2.5 normal-case">{r.name || '—'}</td>
 <td className="px-4 py-2.5 text-slate-500">{r.unit || '—'}</td>
 <td className="px-4 py-2.5 text-right font-mono">{fmt1(r.stockBefore)}</td>
 <td className="px-4 py-2.5 text-right font-mono">
 {r.trangThai === 'thừa' || r.trangThai === 'thiếu' || r.trangThai === 'khớp' ? fmt1(r.stockAfter) : '—'}
 </td>
 <td className={`px-4 py-2.5 text-right font-mono ${
 r.diff === 0 ? 'text-slate-500' : r.diff > 0 ? 'text-emerald-700' : 'text-rose-700'
 }`}>
 {r.trangThai === 'thừa' ? `+${fmt1(r.diff)}` : r.trangThai === 'thiếu' ? fmt1(r.diff) : '0'}
 </td>
 <td className="px-4 py-2.5">
 <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase border ${
 r.trangThai === 'thừa'
 ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
 : r.trangThai === 'thiếu'
 ? 'bg-rose-100 text-rose-700 border-rose-200'
 : r.trangThai === 'khớp'
 ? 'bg-slate-100 text-slate-600 border-slate-200'
 : 'bg-amber-100 text-amber-700 border-amber-200'
 }`}>
 {r.trangThai}
 </span>
 </td>
 <td className="px-4 py-2.5 normal-case text-slate-500">{r.note || '—'}</td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>

 <div className="p-4 border-t border-gray-100 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
 <div className="flex-1 w-full">
 <label className="text-[10px] font-black uppercase text-slate-600 block mb-1">
 Giải trình / lý do chênh lệch (lưu vào lịch sử biến động)
 </label>
 <textarea
 rows={2}
 value={doiChieuNote}
 onChange={e => setDoiChieuNote(e.target.value)}
 placeholder="Ví dụ: Kiểm kê kho đợt 2 — lệch do xuất thiếu phiếu và hao hụt ván..."
 className="w-full bg-white border border-slate-200 rounded-lg p-3 text-xs font-semibold outline-none focus:border-indigo-500"
 />
 </div>
 <div className="flex items-center gap-2 flex-wrap">
 <button
 type="button"
 onClick={handleHuyKetQuaDoiChieu}
 className="px-4 py-2.5 bg-slate-200 text-slate-700 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer"
 >
 Hủy kết quả
 </button>
 <button
 type="button"
 onClick={handleXacNhanDoiChieu}
 disabled={dangGhiDoiChieu || ketQuaDoiChieu.tongHop.soThayDoi === 0}
 className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md disabled:bg-gray-200 cursor-pointer"
 >
 {dangGhiDoiChieu ? <Loader2 size={14} className="animate-spin" /> : <CheckSquare size={14} />}
 Xác nhận điều chỉnh {ketQuaDoiChieu.tongHop.soThayDoi} vật tư
 </button>
 </div>
 </div>
 </div>
 )}

 {/* Lịch sử biến động do kiểm kê / đối chiếu sinh ra */}
 <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
 <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
 <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
 <History size={15} className="text-indigo-600" />
 Lịch sử biến động đối chiếu (STOCK_TAKE)
 </h3>
 <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
 {lichSuDoiChieu.length} bản ghi gần nhất
 </span>
 </div>

 <div className="overflow-x-auto">
 <table className="w-full text-left text-xs">
 <thead className="bg-slate-100 text-slate-500 uppercase text-[10px] font-black">
 <tr>
 <th className="px-4 py-3">Mã vật tư</th>
 <th className="px-4 py-3">Tên vật tư</th>
 <th className="px-4 py-3 w-16">ĐVT</th>
 <th className="px-4 py-3 text-right">Tồn trước</th>
 <th className="px-4 py-3 text-right">Tồn sau</th>
 <th className="px-4 py-3 text-right">Lệch</th>
 <th className="px-4 py-3">Ghi chú</th>
 <th className="px-4 py-3">Người ghi</th>
 <th className="px-4 py-3 w-36">Thời gian</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-gray-100 font-bold text-slate-700">
 {lichSuDoiChieu.map(tx => (
 <tr key={tx.id} className="hover:bg-slate-100">
 <td className="px-4 py-2.5 font-mono text-indigo-700">{tx.materialCode ? maVatTuHienThi(tx.materialCode) : '—'}</td>
   <td className="px-4 py-2.5 normal-case">{tenDongSoKho(tx) || '—'}</td>
 <td className="px-4 py-2.5 text-slate-500">{tx.unit || '—'}</td>
 <td className="px-4 py-2.5 text-right font-mono">{tx.stockBefore != null ? fmt1(tx.stockBefore) : '—'}</td>
 <td className="px-4 py-2.5 text-right font-mono">{tx.stockAfter != null ? fmt1(tx.stockAfter) : '—'}</td>
 <td className={`px-4 py-2.5 text-right font-mono ${(tx.quantity || 0) > 0 ? 'text-emerald-700' : (tx.quantity || 0) < 0 ? 'text-rose-700' : 'text-slate-500'}`}>
 {(tx.quantity || 0) > 0 ? `+${fmt1(tx.quantity)}` : fmt1(tx.quantity)}
 </td>
 <td className="px-4 py-2.5 normal-case text-slate-500 max-w-md">{tx.note || '—'}</td>
 <td className="px-4 py-2.5 normal-case text-slate-500">{tx.createdBy || '—'}</td>
 <td className="px-4 py-2.5 text-slate-500 font-mono text-[10px]">{thoiGianKho(tx.createdAt)}</td>
 </tr>
 ))}
 {lichSuDoiChieu.length === 0 && (
 <tr>
 <td colSpan={9} className="px-4 py-10 text-center text-slate-400 text-[11px] font-black uppercase tracking-widest">
 Chưa có lần kiểm kê / đối chiếu nào được ghi
 </td>
 </tr>
 )}
 </tbody>
 </table>
 </div>
 </div>
 </div>
 )}

 {/*************** TAB NHỎ 3: XÓA VẬT TƯ ***************/}
 {stocktakeSubTab === 'delete' && (
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
 <div className="lg:col-span-8 bg-white p-6 rounded-lg border border-gray-100 shadow-sm">
 <div className="border-b border-gray-100 pb-3 mb-5">
 <h3 className="text-xs font-black uppercase tracking-wider text-rose-700 flex items-center gap-2">
 <Trash2 size={14} />
 Xóa vật tư khỏi danh mục
 </h3>
 <p className="text-[10px] text-gray-400 mt-1 uppercase font-semibold">Chọn vật tư cần xóa. Thao tác không thể hoàn tác.</p>
 </div>
 <div className="space-y-4">
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Tìm vật tư cần xóa:</label>
 <MaterialSearchSelect
 materials={materials.filter(m => m.status === 'active')}
 value={deleteMatId}
 onSelect={(id) => setDeleteMatId(id)}
 placeholder="Gõ tên/mã vật tư cần xóa..."
 />
 </div>
 {deleteMatId && (() => {
 const sel = materials.find(m => m.id === deleteMatId);
 if (!sel) return null;
 return (
 <div className="p-4 bg-rose-100 rounded-lg border border-rose-200 space-y-3">
 <div className="flex items-center justify-between gap-3">
 <div>
 <p className="text-xs font-black text-slate-800 normal-case">{maHienThiCuaVatTu(sel)} — {sel.name}{(sel.maThuongHieu || sel.brand) ? ` · ${nhanThuongHieu(sel.maThuongHieu, sel.brand)}` : ''}</p>
 <p className="text-[10px] text-slate-500 mt-0.5">Tồn hiện tại: <span className="font-mono font-black">{fmt1(sel.currentStock)}</span> {sel.unit} • Nhóm: {sel.category || '—'} • Nguồn: {nhanKho(khoCuaVatTu(sel))}</p>
 </div>
 {sel.currentStock > 0 && (
 <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 text-[9px] font-black uppercase border border-amber-200">Còn tồn</span>
 )}
 </div>
 <button
 type="button"
 onClick={() => handleXoaVatTuKho(sel)}
 className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg uppercase tracking-wider font-black flex items-center justify-center gap-1.5 shadow text-xs cursor-pointer"
 >
 <Trash2 size={14} />
 Xác nhận xóa vật tư này
 </button>
 </div>
 );
 })()}
 </div>
 </div>

 <div className="lg:col-span-4 bg-slate-100 p-6 rounded-lg border border-slate-200/50 space-y-4">
 <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1">
 <Info size={14} className="text-rose-600" />
 Lưu ý khi xóa
 </h4>
 <div className="text-[11px] font-semibold text-slate-600 space-y-2 uppercase leading-relaxed">
 <p>• Vật tư bị xóa khỏi Danh Mục Vật Tư dùng chung, không hiện lại ở Kho, Đề nghị vật tư hay Mua hàng.</p>
 <p>• Lịch sử giao dịch đã có vẫn được giữ nguyên.</p>
 <p>• Thao tác không thể hoàn tác — nên xuất Excel đối chiếu để lưu lại số liệu trước khi xóa.</p>
 </div>
 </div>
 </div>
 )}

 </div>
 )}

 {/******************************** TAB 7: LỊCH SỬ GIAO DỊCH (SỔ CÁI HOẠT ĐỘNG) ********************************/}
 {activeTab === 'history' && xemLichSuKho && (
 <div className="space-y-6">
 <div className="bg-white p-4 rounded-lg border border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm text-xs font-bold text-slate-700">
 <div className="flex items-center gap-3 flex-wrap flex-1">
 <div className="relative w-full max-w-sm">
 <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
 <input 
 type="text"
 placeholder="Tìm mã, loại hoạt động, mô tả, dự án..."
 className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-indigo-500 bg-slate-100/50"
 value={historySearch}
 onChange={e => setHistorySearch(e.target.value)}
 />
 </div>

 <select
 value={historyTypeFilter}
 onChange={e => setHistoryTypeFilter(e.target.value)}
 className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs outline-none cursor-pointer text-slate-800"
 >
 <option value="all">Mọi Hoạt động</option>
 <option value="IMPORT">NHẬP KHO (IMPORT)</option>
 <option value="EXPORT">XUẤT KHO (EXPORT)</option>
 <option value="IMPORT_INITIAL">NHẬP MỚI EXCEL (IMPORT_INITIAL)</option>
 <option value="STOCK_TAKE">KIỂM KÊ (STOCK_TAKE)</option>
 <option value="STOCK_ADJUSTMENT">ĐIỀU CHỈNH TỒN (STOCK_ADJUSTMENT)</option>
 <option value="EXPORT_REQUEST">DUYỆT YÊU CẦU (EXPORT_REQUEST)</option>
 </select>
 <div className="flex items-center gap-1.5">
  <input type="date" value={reqTimeFrom} onChange={e => setReqTimeFrom(e.target.value)}
   className="border border-slate-200 rounded-lg px-2 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500" />
  <span className="text-[9px] font-bold text-slate-400">đến</span>
  <input type="date" value={reqTimeTo} onChange={e => setReqTimeTo(e.target.value)}
   className="border border-slate-200 rounded-lg px-2 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500" />
  <select value={issuedToFilter} onChange={e => setIssuedToFilter(e.target.value)}
   className="border border-slate-200 rounded-lg px-2 py-1.5 text-[10px] font-bold text-slate-700 outline-none focus:border-indigo-500">
   <option value="">Xuất cho: Tất cả</option>
   {[...new Set(transactions.filter(t => t.issuedToName).map(t => t.issuedToName as string))].map(name => (
    <option key={name} value={name}>{name}</option>
   ))}
  </select>
  <ProjectFilterSelect
   value={historyProjectFilter}
   onChange={setHistoryProjectFilter}
   options={projectOptions}
   placeholder="Gõ mã/tên dự án..."
  />
  {(reqTimeFrom || reqTimeTo || issuedToFilter || historyProjectFilter !== 'all') && (
   <button type="button" onClick={() => { setReqTimeFrom(''); setReqTimeTo(''); setIssuedToFilter(''); setHistoryProjectFilter('all'); }}
    className="px-2 py-1 rounded-lg text-[9px] font-black uppercase text-rose-500 hover:bg-rose-100 cursor-pointer">
    Xóa lọc
   </button>
  )}
 </div>
 </div>
 </div>

 {/* Sub-tab: Danh sách phiếu / Lịch sử biến động (bản cũ) */}
 <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 w-fit">
  <button
   type="button"
   onClick={() => setHistorySubTab('tickets')}
   className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
    historySubTab === 'tickets'
     ? 'bg-white text-indigo-700 shadow-sm border border-gray-100'
     : 'text-slate-500 hover:text-slate-700'
   }`}
  >
   <FileText size={13} className="inline mr-1.5 -mt-0.5" />
   Danh sách phiếu xuất nhập
   {receiptGroups.length > 0 && <span className="ml-1 text-slate-400">({receiptGroups.length})</span>}
  </button>
  <button
   type="button"
   onClick={() => setHistorySubTab('details')}
   className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
    historySubTab === 'details'
     ? 'bg-white text-indigo-700 shadow-sm border border-gray-100'
     : 'text-slate-500 hover:text-slate-700'
   }`}
  >
   <History size={13} className="inline mr-1.5 -mt-0.5" />
   Lịch sử biến động vật tư
   {(txShowingFullSet ? txFilteredTotal : txTotal) > 0 && <span className="ml-1 text-slate-400">({txShowingFullSet ? txFilteredTotal : txTotal})</span>}
  </button>
 </div>

 {/* Đang tải toàn bộ sổ cái — số liệu/tìm kiếm chỉ chính xác sau khi tải xong */}
 {loadingLedger && (
  <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-400 px-1">
   <Loader2 size={12} className="animate-spin text-indigo-500" />
   Đang tải toàn bộ sổ cái giao dịch để lọc chính xác...
  </div>
 )}

 {/* Danh sách phiếu xuất nhập (gom theo ticketCode) */}
 {historySubTab === 'tickets' && (
  <div className="space-y-4">
   {loadingTransactions ? (
    <div className="py-20 text-center bg-white border border-gray-100 rounded-lg"><Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" /></div>
   ) : receiptGroups.length > 0 ? (
    <div className="bg-white border border-gray-100 rounded-lg overflow-hidden shadow-sm">
     <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
       <thead>
        <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100 select-none">
         <th className="px-4 py-3">Số Phiếu</th>
         <th className="px-4 py-3">Loại</th>
         <th className="px-4 py-3">Dự Án</th>
         <th className="px-4 py-3 text-center">Số Loại</th>
         <th className="px-4 py-3 text-center">Tổng SL</th>
         <th className="px-4 py-3">Người Lập</th>
         <th className="px-4 py-3">Xuất Cho</th>
         <th className="px-4 py-3">Ngày Lập</th>
         <th className="px-4 py-3 text-center w-10"></th>
        </tr>
       </thead>
       <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
        {paginatedTickets.map(g => {
         const dateObj = g.items[0]?.createdAt ? new Date(mocThoiGian(g.items[0].createdAt)) : new Date();
         const totalQty = g.items.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0);
         const createdBy = g.items[0]?.createdBy || '';
         const issuedToName = g.items[0]?.issuedToName || g.items[0]?.createdBy || '';
         // Dự án của phiếu = dự án ghi trên TỪNG dòng vật tư.
         // Dòng có dự án riêng (projectId) thì lấy đúng dự án đó, không lấy danh sách
         // projectIds của phiếu; dòng không có dự án riêng mới dùng projectIds của dòng.
         const groupProjects = Array.from(new Map(
          g.items.flatMap(t => (
           t.projectId ? [t.projectId] : ((t.projectIds || []) as string[])
          )).map(c => String(c).trim()).filter(Boolean)
           .map(c => [c.toUpperCase(), c] as [string, string])
         ).values());
         return (
          <tr
           key={g.ticketCode}
           onClick={() => setExpandedTicket(g.ticketCode)}
           className="cursor-pointer hover:bg-slate-100/50 transition-colors"
          >
           <td className="px-4 py-3 font-mono font-black text-indigo-700 whitespace-nowrap">
            {g.ticketCode}
            {Number((g.items[0] as any)?.soChungTu) > 0 && (
             <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-black align-middle" title="Số hình ảnh / chứng từ đính kèm">
              <Paperclip size={10} />{(g.items[0] as any).soChungTu}
             </span>
            )}
           </td>
           <td className="px-4 py-3">
            <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-tight ${
             g.type === 'IMPORT' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-600'
            }`}>
             {g.type === 'IMPORT' ? ((g.items[0] as any)?.thuHoi ? 'Thu hồi CCDC' : 'Nhập kho') : 'Xuất kho'}
            </span>
           </td>
           <td className="px-4 py-3">
            {groupProjects.length > 0 ? (
             <span className="inline-flex flex-wrap gap-1">
              {groupProjects.map(code => {
               const tenDuAn = laMaXuong(code) ? '' : tenDuAnCua(code);
               return (
                <span key={code} title={tenDuAn ? `${code} — ${tenDuAn}` : code}
                 className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-tight ${laMaXuong(code) ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'}`}>
                 {laMaXuong(code) ? 'Xưởng (chung)' : code}
                 {tenDuAn && <span className="ml-1 normal-case font-bold text-indigo-500">{tenDuAn}</span>}
                </span>
               );
              })}

             </span>
            ) : (
             <span className="text-slate-300">—</span>
            )}
           </td>
           <td className="px-4 py-3 text-center font-black text-slate-800">{g.items.length}</td>
           <td className="px-4 py-3 text-center font-black text-slate-800">{fmt1(totalQty)}</td>
           <td className="px-4 py-3 font-bold text-slate-700">{createdBy}</td>
           <td className="px-4 py-3">
            {issuedToName ? (
             <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[9px] font-black uppercase tracking-tight inline-flex items-center gap-1">
              <User size={10} />{issuedToName}
             </span>
            ) : (
             <span className="text-slate-300">—</span>
            )}
           </td>
           <td className="px-4 py-3 font-mono text-slate-500 font-normal whitespace-nowrap">
            {dateObj.toLocaleDateString('vi-VN')} {dateObj.toLocaleTimeString('vi-VN')}
           </td>
           <td className="px-4 py-3 text-center text-slate-400">
            <div className="flex items-center justify-end gap-1.5">
             {isKeeper && (
              <button
               type="button"
               onClick={(e) => { e.stopPropagation(); openEditTicket(g); }}
               className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-100/60 transition-colors"
               title="Điều chỉnh thông tin phiếu"
              >
               <Pencil size={14} />
              </button>
             )}
             {hasRole('admin') && (
              <button
               type="button"
               onClick={(e) => { e.stopPropagation(); setUndoTicket(g); }}
               className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-100/60 transition-colors"
               title="Hoàn tác phiếu"
              >
               <RotateCcw size={14} />
              </button>
             )}
             <ChevronRight size={16} />
            </div>
           </td>
          </tr>
         );
        })}
       </tbody>
      </table>
     </div>

     {/* Phân trang phiếu xuất nhập — 20 phiếu/trang */}
     <PaginationBar
      pageCount={ticketPageCount}
      current={currentTicketPage}
      onPageChange={setTicketPage}
      label={`${receiptGroups.length} phiếu`}
     />
    </div>
   ) : (
    <div className="text-center py-16 bg-white border border-gray-100 rounded-lg text-slate-400 font-bold uppercase tracking-widest text-xs">
     Chưa có phiếu xuất nhập nào
    </div>
   )}
  </div>
 )}

 {/* Bảng sổ cái bất biến */}
 {historySubTab === 'details' && (
 <div className="bg-white border border-gray-100 rounded-lg overflow-hidden shadow-sm">
 <div className="overflow-x-auto">
 <table className="w-full text-left border-collapse">
 <thead>
 <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100 select-none">
 <th className="px-6 py-4">Thời gian</th>
 <th className="px-6 py-4">Mã Vật Tư</th>
 <th className="px-6 py-4">Vật Tư</th>
 <th className="px-6 py-4 text-center">Nghiệp Vụ</th>
 <th className="px-6 py-4 text-center">Số Lượng Biến Động</th>
 <th className="px-6 py-4 text-center">Tồn Trước/Sau</th>
 <th className="px-6 py-4">Thành viên phụ trách</th>
 <th className="px-6 py-4">Giải trình/Chứng từ</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
 {loadingTransactions ? (
 <tr>
 <td colSpan={8} className="py-20 text-center"><Loader2 size={30} className="animate-spin text-indigo-600 mx-auto" /></td>
 </tr> ) : txDisplayRows.length > 0 ? (
  txDisplayRows.map((tx, index) => {
   const dateObj = tx.createdAt ? new Date(mocThoiGian(tx.createdAt)) : new Date();
   // Biến động thực = tồn sau - tồn trước (đúng dấu cho cả nhập/xuất);
   // dữ liệu cũ thiếu stockBefore/stockAfter thì fallback về quantity
   const hasBefore = typeof tx.stockBefore === 'number';
   const hasAfter = typeof tx.stockAfter === 'number';
   const variation = hasBefore && hasAfter
    ? round1(tx.stockAfter - tx.stockBefore)
    : round1(Number(tx.quantity || 0));
   return (
    <tr key={tx.id || index} className="hover:bg-slate-100/30">
     <td className="px-6 py-4 font-mono text-slate-400 font-normal leading-tight">
      {dateObj.toLocaleDateString('vi-VN')}<br/>{dateObj.toLocaleTimeString('vi-VN')}
     </td>
 <td className="px-6 py-4 font-mono font-black text-indigo-700">
 <div className="flex items-center gap-1.5">
  <MaVatTuCopy ma={maVatTuHienThi(tx.materialCode)} iconSize={11} />
  {canCapNhatMa(tx.materialCode) && (
   <button type="button" onClick={() => setSuaMa({ ma: String(tx.materialCode).trim().toUpperCase(), moi: '' })}
    title="Chưa có mã mới — bấm để cập nhật"
    className="px-1.5 py-0.5 rounded-lg border border-amber-300 bg-amber-100 text-amber-800 text-[9px] font-black uppercase tracking-tight hover:bg-amber-200 cursor-pointer">
    Cập nhật mã mới
   </button>
  )}
 </div>
 </td>
   <td className="px-6 py-4 font-extrabold text-slate-800 tracking-tight leading-normal max-w-xs">{tenDongSoKho(tx)}</td>
 <td className="px-6 py-4 text-center">
 <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-tight ${
 tx.type === 'IMPORT' || tx.type === 'IMPORT_INITIAL'
 ? 'bg-emerald-100 text-emerald-700'
 : tx.type === 'STOCK_TAKE'
 ? 'bg-amber-100 text-amber-700'
 : 'bg-rose-100 text-rose-600'
 }`}>
 {tx.type}
 </span>
 </td>     <td className="px-6 py-4 text-center font-mono font-black">
      <span className={variation >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
       {variation >= 0 ? '+' : ''}{fmt1(variation)} {tx.unit}
      </span>
     </td>
     <td className="px-6 py-4 text-center whitespace-nowrap">
      <span className="inline-flex items-center gap-1.5 font-mono">
       <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-black text-xs leading-none">{fmt1(tx.stockBefore)}</span>
       <span className="text-slate-400 font-black text-xs">➔</span>
       <span className={`px-2 py-1 rounded-lg font-black text-xs leading-none ${variation >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{fmt1(tx.stockAfter)}</span>
      </span>
     </td>
 <td className="px-6 py-4 leading-tight">
 <span className="font-extrabold text-slate-700 tracking-tight block">{tx.createdBy}</span>
 <span className="text-[9px] font-mono font-normal text-slate-400">{tx.createdByEmail}</span>
 </td>
 <td className="px-6 py-4 leading-normal text-slate-500 normal-case font-medium max-w-xs break-words">      {extractItemNote(tx.note) || <span className="italic text-slate-400">Không ghi chi chú</span>}
 </td>
 </tr>
 );
 }) ) : (
  <tr>
   <td colSpan={8} className="py-20 text-center text-slate-400 font-bold uppercase tracking-widest text-xs">
    {isTxFiltersActive ? 'Không có biến động nào khớp tìm kiếm/bộ lọc' : txTotal > 0 ? 'Không có dòng khớp bộ lọc ở trang này' : 'Chưa có biến động vật tư nào'}
   </td>
  </tr>
 )}
 </tbody>
 </table>
 </div>
 <PaginationBar
  pageCount={txPageCount}
  current={currentOtherPage}
  onPageChange={setOtherPage}
  label={txShowingFullSet ? `${txFilteredTotal} dòng` : `${txTotal} dòng`}
 />
 </div>
 )}
 </div>
 )}

 {/* Modal cập nhật mã mới cho vật tư còn mã cũ MAT-xxxxx */}
 {suaMa && (
 <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[120] p-4">
 <div className="bg-white w-full max-w-md rounded-lg border border-gray-100 overflow-hidden shadow-xl">
 <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
 <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Cập nhật mã mới</h3>
 <button onClick={() => setSuaMa(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
 </div>
 <div className="p-5 space-y-3">
 <p className="text-xs text-slate-500 leading-relaxed">
 Mã cũ <b className="font-mono text-slate-700">{suaMa.ma}</b> chưa có mã chuẩn mới. Nhập mã mới để mọi màn hiển thị theo mã này.
 </p>
 <input autoFocus value={suaMa.moi}
 onChange={e => setSuaMa(p => (p ? { ...p, moi: e.target.value.toUpperCase().replace(/\s/g, '') } : p))}
 placeholder="VD: VCN-MDF-17-MEL-2M-250SH-MEL"
 className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono text-slate-800 outline-none focus:border-indigo-600" />
 </div>
 <div className="px-5 py-3 border-t border-gray-100 flex justify-end gap-2">
 <button onClick={() => setSuaMa(null)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
 <button onClick={luuMaMoi} disabled={dangLuuMa}
 className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-black uppercase hover:bg-indigo-700 disabled:bg-slate-300 flex items-center gap-1.5 cursor-pointer">
 {dangLuuMa && <Loader2 size={12} className="animate-spin" />} Lưu mã mới
 </button>
 </div>
 </div>
 </div>
 )}

 {/* ─── MODAL CHI TIẾT VẬT TƯ: lịch sử biến động của vật tư được bấm ─── */}
 {selectedMaterial && (() => {
  const matIsLow = selectedMaterial.status === 'active' && selectedMaterial.currentStock <= selectedMaterial.minStock;
  const txTypeLabels: Record<string, string> = {
   IMPORT: 'Nhập kho', IMPORT_INITIAL: 'Tồn đầu kỳ', IN: 'Nhập',
   OUT_PROJECT: 'Xuất dự án', OUT_OTHER: 'Xuất khác', STOCK_ADJUSTMENT: 'Kiểm kê', STOCK_TAKE: 'Kiểm kê',
   EXPORT: 'Xuất kho', EXPORT_REQUEST: 'Yêu cầu xuất'
  };
  return (
  <div
   className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none"
   onClick={() => setSelectedMaterial(null)}
  >
   <motion.div
    initial={{ opacity: 0, scale: 0.95 }}
    animate={{ opacity: 1, scale: 1 }}
    exit={{ opacity: 0, scale: 0.95 }}
    onClick={(e) => e.stopPropagation()}
    className="w-full bg-white rounded-lg overflow-hidden border border-gray-100 shadow-xl font-semibold text-xs text-slate-700 text-left flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon"
   >
    {/* Header: thông tin vật tư */}
    <div className="p-4 border-b border-gray-100 bg-slate-100 flex items-start justify-between gap-4">
     <div>
      <h3 className="font-black text-slate-800 uppercase tracking-wide text-sm flex items-center gap-2">
       <History size={16} className="text-indigo-600" />
       Lịch sử biến động — {selectedMaterial.name}{(selectedMaterial.maThuongHieu || selectedMaterial.brand) ? ` · ${nhanThuongHieu(selectedMaterial.maThuongHieu, selectedMaterial.brand)}` : ''}
      </h3>
      <div className="mt-2 flex flex-wrap items-center gap-2">
       <MaVatTuCopy ma={maVatTuHienThi(selectedMaterial.code)} className="px-2 py-1 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-mono font-black" iconSize={11} />
       <span className="px-2 py-1 rounded-lg bg-slate-200 text-slate-600 text-[10px] font-black uppercase">{selectedMaterial.category}</span>
       <span className={`px-2 py-1 rounded-lg font-mono font-black text-[11px] ${matIsLow ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-700'}`}>
        Tồn: {fmt1(selectedMaterial.currentStock)} {selectedMaterial.unit}
       </span>
       <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold">Ngưỡng tối thiểu: {fmt1(selectedMaterial.minStock)}</span>
       {!loadingMaterialTx && (
        <>
         <span className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black">+{fmt1(materialTxIn)} vào</span>
         <span className="px-2 py-1 rounded-lg bg-rose-100 text-rose-600 text-[10px] font-black">-{fmt1(materialTxOut)} ra</span>
         <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-bold">{materialTxFiltered.length} biến động</span>
        </>
       )}
      </div>
     </div>
     <div className="flex items-center gap-2">
      <select
       value={materialTxTypeFilter}
       onChange={(e) => { setMaterialTxTypeFilter(e.target.value); setMaterialTxPage(1); }}
       className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-slate-700 outline-none cursor-pointer"
      >
       <option value="all">Tất cả nghiệp vụ</option>
       {Array.from(new Set(materialTxRows.map(tx => tx.type))).map(t => (
        <option key={t} value={t}>{txTypeLabels[t] || t}</option>
       ))}
      </select>
      <button
       onClick={() => setSelectedMaterial(null)}
       className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
      >
       <X size={18} />
      </button>
     </div>
    </div>

    {/* Body: bảng biến động */}
    <div className="flex-1 overflow-y-auto">
     {loadingMaterialTx ? (
      <div className="py-16 text-center"><Loader2 size={28} className="animate-spin text-indigo-600 mx-auto" /><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-3">Đang tải biến động...</p></div>
     ) : materialTxDisplay.length === 0 ? (
      <div className="py-16 text-center text-slate-400 font-bold uppercase tracking-widest">
       {materialTxRows.length === 0 ? 'Vật tư chưa có biến động nào' : 'Không có biến động khớp bộ lọc'}
      </div>
     ) : (
      <table className="w-full text-left border-collapse">
       <thead className="sticky top-0">
        <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100 select-none">
         <th className="px-4 py-2">Thời gian</th>
         <th className="px-4 py-2 text-center">Nghiệp Vụ</th>
         <th className="px-4 py-2 text-center">SL Biến Động</th>
         <th className="px-4 py-2 text-center">Tồn Trước/Sau</th>
         <th className="px-4 py-2">Dự Án</th>
         <th className="px-4 py-2">Người Lập</th>
         <th className="px-4 py-2">Ghi Chú</th>
        </tr>
       </thead>
       <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
        {materialTxDisplay.map((tx, i) => {
         const dateObj = tx.createdAt ? new Date(mocThoiGian(tx.createdAt)) : new Date();
         const hasBefore = typeof tx.stockBefore === 'number';
         const hasAfter = typeof tx.stockAfter === 'number';
         const variation = hasBefore && hasAfter
          ? round1(tx.stockAfter - tx.stockBefore)
          : round1(Number(tx.quantity || 0));
         return (
          <tr key={tx.id || i} className="hover:bg-slate-100/30">
           <td className="px-4 py-1.5 font-mono text-slate-400 font-normal leading-tight whitespace-nowrap">
            {dateObj.toLocaleDateString('vi-VN')}<br/>{dateObj.toLocaleTimeString('vi-VN')}
           </td>
           <td className="px-4 py-1.5 text-center">
            <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase tracking-tight ${
             txIsInType(String(tx.type))
              ? 'bg-emerald-100 text-emerald-700'
              : String(tx.type) === 'STOCK_ADJUSTMENT' || String(tx.type) === 'STOCK_TAKE'
              ? 'bg-amber-100 text-amber-700'
              : 'bg-rose-100 text-rose-600'
            }`}>
             {txTypeLabels[String(tx.type)] || tx.type}
            </span>
           </td>
           <td className="px-4 py-1.5 text-center font-mono font-black whitespace-nowrap">
            <span className={variation >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
             {variation >= 0 ? '+' : ''}{fmt1(variation)} {tx.unit || selectedMaterial.unit}
            </span>
           </td>
           <td className="px-4 py-1.5 text-center whitespace-nowrap font-mono">
            <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-black text-xs leading-none">{fmt1(tx.stockBefore)}</span>
            <span className="text-slate-400 font-black text-xs">➔</span>
            <span className={`px-2 py-1 rounded-lg font-black text-xs leading-none ${variation >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{fmt1(tx.stockAfter)}</span>
           </td>
           <td className="px-4 py-1.5 text-slate-600">
            {(() => {
             // Cùng nguồn với cột "Dùng cho dự án": projectIds (nhiều dự án) → projectId / projectCode
             const dsDA = [...new Set<string>(((tx.projectIds && tx.projectIds.length) ? tx.projectIds : [(tx as any).projectCode || tx.projectId]).map((x: any) => String(x || '').trim()).filter(Boolean))];
             return dsDA.length ? dsDA.map(pc => (
              <span key={pc} className="block leading-tight">
               <span className="font-black text-slate-700">{pc}</span>
               {tenDuAnCua(pc) && tenDuAnCua(pc) !== pc && <span className="block text-[10px] text-slate-400">{tenDuAnCua(pc)}</span>}
              </span>
             )) : <span className="text-slate-300">—</span>;
            })()}
           </td>
           <td className="px-4 py-1.5 leading-tight">
            <span className="font-extrabold text-slate-700 tracking-tight block">{tx.createdBy}</span>
            <span className="text-[9px] font-mono font-normal text-slate-400">{tx.createdByEmail}</span>
           </td>
           <td className="px-4 py-1.5 leading-normal text-slate-500 normal-case font-medium max-w-xs break-words">
            {extractItemNote(tx.note) || <span className="italic text-slate-400">—</span>}
           </td>
          </tr>
         );
        })}
       </tbody>
      </table>
     )}
    </div>

    {/* Footer phân trang */}
    {!loadingMaterialTx && (
     <div className="border-t border-gray-100 px-4 py-2">
      <PaginationBar
       pageCount={materialTxPageCount}
       current={materialTxCurrentPage}
       onPageChange={setMaterialTxPage}
       label={`${materialTxFiltered.length} biến động`}
      />
     </div>
    )}
   </motion.div>
  </div>
  );
 })()}

 {/* ─── MODAL THÊM BOM DỰ ÁN ─── */}
 {showAddBomModal && (
 <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none" onClick={() => !addBomSaving && setShowAddBomModal(false)}>
 <div className="bg-white w-full max-w-2xl max-h-[85vh] rounded-lg overflow-hidden border border-gray-100 shadow-xl flex flex-col" onClick={e => e.stopPropagation()}>
 <div className="p-4 border-b border-gray-100 bg-indigo-100 flex items-center justify-between shrink-0">
 <h3 className="font-black text-indigo-800 uppercase tracking-wide text-sm flex items-center gap-2">
 <Plus size={16} className="text-indigo-600" />
 Thêm BOM Dự Án ({addBomItems.length} vật tư)
 </h3>
 <button onClick={() => !addBomSaving && setShowAddBomModal(false)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"><X size={18} /></button>
 </div>
 <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
 {/* Dự án */}
 <div className="space-y-1">
 <label className="text-[10px] font-black uppercase text-slate-600">Dự án <span className="text-rose-500">*</span></label>
 <div className="relative">
 <input type="text" value={addBomProjectSearch} onChange={e => {
 setAddBomProjectSearch(e.target.value);
 setAddBomProject(e.target.value);
 setAddBomProjectSelected(false);
 }} onFocus={() => { setAddBomProjectFocused(true); if (addBomProjectSelected) setAddBomProjectSelected(false); }}
 onBlur={() => { setTimeout(() => setAddBomProjectFocused(false), 200); }}
 placeholder="Gõ mã dự án..."
 className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold outline-none focus:border-indigo-500" />
 {addBomProjectFocused && !addBomProjectSelected && (() => {
 // Ưu tiên khớp ĐÚNG KEY (giữ dấu) trước, rồi mới fallback không dấu
 const results = addBomProjectSearch.trim()
 ? rankSearchMatches(allProjectOptions, addBomProjectSearch, po => [po.code, po.name]).slice(0, 10)
 : allProjectOptions.slice(0, 20);
 if (!results.length) return null;
 return (
 <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
 {results.map(po => (
 <button key={po.code} type="button" onClick={() => {
 setAddBomProject(po.code);
 setAddBomProjectSearch(po.code);
 setAddBomProjectSelected(true);
 }} className="w-full text-left px-3 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-100 transition-colors flex items-center justify-between gap-2 border-b border-slate-100 last:border-0">
 <span className="truncate">{po.code}</span>
 <span className="text-[9px] text-slate-400 truncate flex items-center gap-1">
 {po.name}
 {po.isCompleted && <span className="px-1 py-0.5 rounded-lg bg-emerald-100 text-emerald-600 text-[8px] font-black">HT</span>}
 </span>
 </button>
 ))}
 </div>
 );
 })()}
 </div>
 </div>
 {/* NHẬP BÙ — tự tính số đã xuất trước đó của dự án vào vật tư BOM mới */}
 <label className="flex items-start gap-2.5 p-3 bg-amber-100 border border-amber-200 rounded-lg cursor-pointer select-none">
 <input type="checkbox" checked={addBomBackfill} onChange={e => setAddBomBackfill(e.target.checked)}
 className="mt-0.5 w-4 h-4 accent-amber-600 cursor-pointer" />
 <span>
 <span className="block text-[11px] font-black uppercase text-amber-800 tracking-wide">Nhập bù — tự check vật tư đã xuất</span>
 <span className="block text-[10px] text-amber-700/80 normal-case font-semibold mt-0.5">
 {addBomProject && addBomProject !== 'GENERAL_XUONG'
 ? 'Khi lưu, hệ thống tự tính số lượng ĐÃ XUẤT trước đó của dự án này (từ phiếu xuất/duyệt xuất) và ghi vào từng vật tư BOM mới.'
 : 'Chọn dự án trước để hệ thống tính số đã xuất của từng vật tư.'}
 </span>
 </span>
 </label>
 {/* Tìm kiếm vật tư */}
 <div>
 <label className="text-[10px] font-black uppercase text-slate-600 block mb-1">Tìm & thêm vật tư:</label>
 <MaterialSearchAdder
 materials={materials.filter(m => m.status === 'active')}
 excludeIds={addBomItems.map(i => i.materialId)}
 onAdd={(mat) => setAddBomItems(prev => [...prev, { materialId: mat.id || '', quantity: 1 }])}
 placeholder="Gõ tên/mã vật tư, Enter để thêm..."
 />
 </div>
 {/* Danh sách vật tư đã thêm */}
 {addBomItems.length > 0 ? (
 <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
 <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
 <table className="w-full text-left border-collapse">
 <thead className="sticky top-0 z-10">
 <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-gray-100 select-none">
 <th className="px-4 py-2.5">Mã</th>
 <th className="px-4 py-2.5">Tên Vật Tư</th>
 <th className="px-4 py-2.5">Nhóm</th>
 <th className="px-4 py-2.5 text-center">SL</th>
 <th className="px-4 py-2.5 text-center">Đã Xuất</th>
 <th className="px-4 py-2.5 text-center">Xóa</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
 {addBomItems.map((item, idx) => {
 const mat = materials.find(m => m.id === item.materialId);
 const backfillQty = (addBomBackfill && mat && addBomProject && addBomProject !== 'GENERAL_XUONG')
 ? Math.min(getIssuedByCodeProject(mat.code, addBomProject), item.quantity || 0)
 : 0;
 return (
 <tr key={idx} className="hover:bg-slate-100/50">
 <td className="px-4 py-2.5 font-mono font-black text-indigo-700">{maHienThiCuaVatTu(mat) || 'N/A'}</td>
 <td className="px-4 py-2.5 font-bold text-slate-800 normal-case">{mat?.name || '—'}{(mat?.maThuongHieu || mat?.brand) && <span className="block text-[10px] font-black text-violet-700 normal-case">{nhanThuongHieu(mat?.maThuongHieu, mat?.brand)}</span>}</td>
 <td className="px-4 py-2.5 text-slate-500">{mat?.category || '—'}</td>
 <td className="px-4 py-2.5 text-center">
 <QtyInput value={item.quantity}
 onValueChange={v => setAddBomItems(prev => prev.map((it, i) => i === idx ? { ...it, quantity: v } : it))}
 className="w-16 bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-mono font-black text-center outline-none focus:border-indigo-500" />
 </td>
 <td className="px-4 py-2.5 text-center">
 {backfillQty > 0 ? (
 <span className="font-mono font-black px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 text-[11px]" title={`Đã xuất ${fmt1(backfillQty)}/${fmt1(item.quantity)} cho dự án ${addBomProject} (nhập bù)`}>{fmt1(backfillQty)}</span>
 ) : (
 <span className="text-[9px] text-slate-400 italic">—</span>
 )}
 </td>
 <td className="px-4 py-2.5 text-center">
 <button type="button" onClick={() => setAddBomItems(prev => prev.filter((_, i) => i !== idx))}
 className="p-1 text-rose-500 hover:bg-rose-100 rounded-lg cursor-pointer"><Trash2 size={13} /></button>
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 </div>
 ) : (
 <div className="text-center py-8 bg-slate-100 border border-dashed border-slate-200 rounded-lg text-[10px] font-bold uppercase tracking-widest text-slate-400">
 Chưa có vật tư nào — gõ tìm kiếm ở trên để thêm
 </div>
 )}
 </div>
 {/* Footer */}
 <div className="p-4 border-t border-gray-100 flex gap-3 shrink-0">
 <button type="button" onClick={() => setShowAddBomModal(false)} disabled={addBomSaving}
 className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-black uppercase tracking-wider text-xs cursor-pointer">Hủy</button>
 <button type="button" disabled={addBomSaving || !addBomProject || addBomItems.length === 0}
 onClick={handleConfirmAddBom}
 className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-black uppercase tracking-wider text-xs shadow flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
 {addBomSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
 Lưu BOM
 </button>
 </div>
 </div>
 </div>
 )}

 {/* ─── MODAL PHIẾU XUẤT THEO VẬT TƯ × DỰ ÁN (bấm dòng BOM) ─── */}
 {selectedBomMat && (() => {
 const matCode = selectedBomMat.code.toUpperCase();
 const projCode = selectedBomMat.projectCode;
 const txs = transactions.filter(tx =>
 (tx.materialCode || '').toUpperCase() === matCode &&
 (tx.type === 'EXPORT' || tx.type === 'EXPORT_REQUEST') &&
 (tx.projectId || '') === projCode
 ).sort((a, b) => {
 const da = a.createdAt ? (typeof a.createdAt === 'string' ? new Date(a.createdAt) : a.createdAt.toDate?.() || new Date(0)) : new Date(0);
 const db_ = b.createdAt ? (typeof b.createdAt === 'string' ? new Date(b.createdAt) : b.createdAt.toDate?.() || new Date(0)) : new Date(0);
 return db_.getTime() - da.getTime();
 });
 const totalExported = txs.reduce((s, t) => s + (t.quantity || 0), 0);

 return (
 <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none" onClick={() => setSelectedBomMat(null)}>
 <div className="bg-white w-full rounded-lg shadow-2xl flex flex-col overflow-hidden border border-slate-200 max-h-[calc(100dvh-2rem)] cua-so-lon" onClick={e => e.stopPropagation()}>
 <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
 <div>
 <h3 className="text-sm font-black text-slate-800 uppercase">Phiếu xuất — {selectedBomMat.name}</h3>
 <p className="text-[10px] text-slate-400 font-bold mt-0.5">
 <span className="font-mono text-indigo-600">{maVatTuHienThi(selectedBomMat.code)}</span> — Dự án: <span className="font-mono">{projCode}</span>
 {' '}— Tổng đã xuất: <span className="font-mono font-black text-emerald-600">{fmt1(totalExported)}</span>
 </p>
 </div>
 <button onClick={() => setSelectedBomMat(null)} className="text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"><X size={20} /></button>
 </div>
 <div className="flex-1 min-h-0 overflow-y-auto">
 {txs.length === 0 ? (
 <div className="py-16 text-center text-slate-400 font-bold uppercase tracking-widest text-xs">
 Chưa có phiếu xuất nào cho vật tư này
 </div>
 ) : (
 <table className="w-full text-left border-collapse">
 <thead className="sticky top-0 z-10">
 <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100 select-none">
 <th className="px-4 py-2.5">Số Phiếu</th>
 <th className="px-4 py-2.5">Loại</th>
 <th className="px-4 py-2.5 text-center">Số Lượng</th>
 <th className="px-4 py-2.5">Xuất Cho</th>
 <th className="px-4 py-2.5">Ghi Chú</th>
 <th className="px-4 py-2.5">Ngày</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
 {txs.map((tx, idx) => {
 const d = tx.createdAt ? (typeof tx.createdAt === 'string' ? new Date(tx.createdAt) : tx.createdAt.toDate?.() || null) : null;
 return (
 <tr key={tx.id || idx} className="hover:bg-slate-100 cursor-pointer"
 onClick={() => {
 if (tx.ticketCode) {
 setSelectedBomMat(null);
 setHistorySubTab('tickets');
 setTimeout(() => setExpandedTicket(tx.ticketCode!), 100);
 }
 }}
 >
 <td className="px-4 py-2.5 font-mono font-black text-indigo-700">{tx.ticketCode || '—'}</td>
 <td className="px-4 py-2.5">
 <span className={`px-2 py-0.5 rounded-lg text-[9px] font-black uppercase ${tx.type === 'EXPORT' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'}`}>
 {tx.type === 'EXPORT' ? 'Xuất kho' : 'Duyệt yêu cầu'}
 </span>
 </td>
 <td className="px-4 py-2.5 text-center font-mono font-black text-rose-600">{fmt1(tx.quantity)} {tx.unit}</td>
 <td className="px-4 py-2.5 text-[11px] text-slate-600">{tx.issuedToName || '—'}</td>
 <td className="px-4 py-2.5 text-[10px] text-slate-500 normal-case max-w-[200px] truncate" title={extractItemNote(tx.note) || ''}>{extractItemNote(tx.note) || '—'}</td>
 <td className="px-4 py-2.5 text-[10px] text-slate-400 font-mono whitespace-nowrap">
 {d ? d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—'}
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 )}
 </div>
 </div>
 </div>
 );
 })()}

{/******************************** TAB 8: VẬT TƯ BOM ********************************/}
 {activeTab === 'bom' && (
 <div className="space-y-6">
 {/* Thanh bộ lọc và hành động */}
 <div className="bg-white p-4 rounded-xl border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
 <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
 <div className="relative w-full max-w-sm">
 <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
 <input 
 type="text"
 placeholder="Tìm vật tư BOM, phụ kiện..."
 className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs font-bold outline-none focus:border-indigo-500 bg-slate-100/50"
 value={bomSearchTerm}
 onChange={e => setBomSearchTerm(e.target.value)}
 />
 </div>

 <select
 value={bomStatusFilter}
 onChange={e => setBomStatusFilter(e.target.value as any)}
 className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold outline-none cursor-pointer text-slate-700 min-w-[150px]"
 >
 <option value="all">Tất cả Trạng thái</option>
 <option value="insufficient">Thiếu hụt trong kho</option>
 <option value="sufficient">Đủ dùng lắp ráp</option>
 </select>

 <select
 value={bomProjectFilter}
 onChange={e => { setBomProjectFilter(e.target.value); setBomPage(1); }}
 className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold outline-none cursor-pointer text-slate-700 min-w-[150px] max-w-[220px] truncate"
 >
 <option value="">Tất cả Dự án</option>
 {bomProjectCodes.map(code => (
 <option key={code} value={code}>{code}</option>
 ))}
 </select>

 </div>

{/* "Thêm BOM Dự Án" của gói gốc ghi thẳng vào dữ liệu dự án. Trong Draco ERP BOM do
 Quản Lý Kỹ Thuật phát hành (dữ liệu đi một chiều) nên Kho chỉ đọc. */}
 {false && (
 <button
 type="button"
 onClick={() => setShowAddBomModal(true)}
 className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors self-start md:self-center"
 title="Thêm vật tư BOM cho dự án"
 >
 <Plus size={14} />
 Thêm BOM Dự Án
 </button>
 )}
 <button
 type="button"
 onClick={handleExportBomExcel}

 className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors self-start md:self-center"
 >
 <FileSpreadsheet size={14} />
 Xuất Excel BOM
 </button>

 <button
 type="button"
 onClick={() => setShowSyncBomModal(true)}
 className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors self-start md:self-center"
 >
 <RefreshCw size={14} />
 Đồng bộ BOM → Kho
 </button>
 </div>

 {/* Thẻ thống kê nhanh BOM */}
 {(() => {
 const matchedCount = bomItemsInScope.filter(i => i.materialCode !== 'N/A').length;
 const deficientCount = bomItemsInScope.filter(i => round1(i.currentStock) < missingQtyInScope(i)).length;
 const sufficientCount = bomItemsInScope.length - deficientCount;
 return (
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
 <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-3">
 <div>
 <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Tổng loại vật tư BOM</p>
 <p className="text-2xl font-black text-slate-900 mt-1">{bomItemsInScope.length}</p>
 <p className="text-[9px] font-bold text-slate-400 mt-0.5 normal-case">{bomProjectFilter ? `phụ kiện của dự án ${bomProjectFilter}` : 'phụ kiện từ các dự án đang triển khai'}</p>
 </div>
 <Package size={22} className="text-indigo-600 shrink-0" />
 </div>
 <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-3">
 <div>
 <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Đã khớp mã vật tư</p>
 <p className="text-2xl font-black text-emerald-600 mt-1">{matchedCount}</p>
 <p className="text-[9px] font-bold text-slate-400 mt-0.5 normal-case">có mã trong danh mục kho trung tâm</p>
 </div>
 <CheckCircle2 size={22} className="text-emerald-500 shrink-0" />
 </div>
 <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-3">
 <div>
 <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Thiếu mã vật tư</p>
 <p className="text-2xl font-black text-amber-600 mt-1">{bomSyncItems.length}</p>
 <p className="text-[9px] font-bold text-slate-400 mt-0.5 normal-case">danh sách mở trong nút Đồng bộ vật tư</p>
 </div>
 <button
 type="button"
 onClick={() => setShowSyncBomModal(true)}
 className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-700 rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
 >
 <RefreshCw size={12} /> Đồng bộ
 </button>
 </div>
 <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center justify-between gap-3">
 <div>
 <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Đang thiếu hụt</p>
 <p className="text-2xl font-black text-rose-600 mt-1">{deficientCount}</p>
 <p className="text-[9px] font-bold text-slate-400 mt-0.5 normal-case">{sufficientCount} loại đủ dùng lắp ráp</p>
 </div>
 <button
 type="button"
 onClick={() => setActiveTab('import')}
 className="px-3 py-1.5 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
 >
 <ArrowDownLeft size={12} /> Nhập hàng
 </button>
 </div>
 </div>
 );
 })()}


 {/* Banner cảnh báo nhập hàng */}
 {bomItemsInScope.some(item => round1(item.currentStock) < missingQtyInScope(item)) && (
 <div className="p-4 bg-amber-100 border border-amber-200 rounded-xl flex items-start gap-3">
 <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={18} />
 <div className="space-y-1">
 <h4 className="text-xs font-black uppercase text-amber-800 tracking-wide">
 Cảnh báo thiếu hụt vật tư lắp ráp
 </h4>
 <p className="text-slate-600 font-semibold text-[11px] leading-relaxed normal-case">
 Hệ thống phát hiện một số phụ kiện, vật tư thiết kế (BOM) có số lượng tồn kho tổng hiện tại ít hơn tổng lượng nhu cầu còn lại chưa được cấp phát của các dự án đang triển khai. Vui lòng lập phiếu nhập kho thêm các mặt hàng màu đỏ dưới đây để đảm bảo đúng tiến độ xưởng sản xuất bàn giao.
 </p>
 </div>
 </div>
 )}

 {/* Bảng danh sách vật tư BOM chi tiết */}
 <div className="bg-white border border-slate-100 rounded-xl overflow-hidden shadow-sm">
 <div className="overflow-x-auto">
 <table className="w-full text-left border-collapse">
 <thead>
 <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-400 border-b border-gray-100 select-none">
 <th className="px-4 py-3 text-center w-12">STT</th>
 <th className="px-4 py-3">Mã Dự Án</th>
 <th className="px-4 py-3">Vật Tư / Phụ Kiện</th>
 <th className="px-4 py-3">Mã Vật Tư</th>
 <th className="px-4 py-3 text-center">Nhu Cầu</th>
 <th className="px-4 py-3 text-center">Đã Cấp</th>
 <th className="px-4 py-3 text-center">Cần Cấp Tiếp</th>
 <th className="px-4 py-3 text-center">Tồn Kho</th>
 <th className="px-4 py-3 text-center">Trạng Thái</th>
 {(hasRole('admin') || isKeeper) && <th className="px-4 py-3 text-center w-10"></th>}
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
 {paginatedBomRows.length > 0 ? (
 paginatedBomRows.map(({ item, projCode, proj }, index) => {
 // Tổng lượng cần thiết thực tế còn thiếu chưa cấp phát của tất cả dự án
 // Khi lọc theo dự án: trạng thái thiếu/đủ chỉ xét nhu cầu của dự án đó
 const missingTotalInProjects = missingQtyInScope(item);
 const remainingStockAfterBOM = round1(item.currentStock - missingTotalInProjects);
 const hasDeficit = remainingStockAfterBOM < 0;
 const projRemaining = Math.max(0, proj.neededQty - proj.issuedQty);

 return (
 <tr key={`${index}-${projCode}`} className={`group hover:bg-slate-100/20 cursor-pointer ${hasDeficit ? 'bg-rose-100/40' : ''}`}
 onClick={() => setSelectedBomMat({ code: item.materialCode, name: item.materialName, projectCode: projCode })}>
 {/* STT */}
 <td className="px-4 py-3 text-center font-mono font-black text-slate-400">{index + 1}</td>

 {/* Mã dự án */}
 <td className="px-4 py-3">
 <span className="font-mono font-black text-slate-700">{projCode}</span>
 <span className="block text-[9px] font-bold text-slate-400 normal-case truncate max-w-[160px]" title={proj.projectName}>{proj.projectName}</span>
 </td>

 {/* Vật tư */}
 <td className="px-4 py-3">
 <div className="space-y-1 uppercase font-extrabold text-slate-800 tracking-tight leading-normal">
 <div className="flex items-center gap-1.5">
 <span className="inline-flex items-center gap-1.5">{item.materialCode !== 'N/A' && isMatLocked(materials.find(m => m.code === item.materialCode)) && (
 <Lock size={11} className="text-amber-600 shrink-0" />
 )}{item.materialName}</span>
 {/* Nút khoá/mở khoá theo BOM — nằm sau tên vật tư */}
 {(hasRole('admin') || isKeeper) && item.materialCode !== 'N/A' && (() => {
 const lockMat = materials.find(m => m.code === item.materialCode);
 if (!lockMat) return null;
 const locked = isMatLocked(lockMat);
 return (
 <button type="button" onClick={(e) => { e.stopPropagation(); handleToggleBomLock(lockMat); }}
 className={`p-1 rounded-lg shrink-0 transition-colors cursor-pointer ${locked ? 'text-amber-600 bg-amber-100 hover:bg-amber-200' : 'text-slate-400 hover:bg-slate-200 hover:text-amber-600'}`}
 title={locked ? `Mở khoá "${item.materialName}"` : `Khoá theo BOM — chừa lượng BOM còn thiếu cho dự án`}>
 {locked ? <Lock size={13} /> : <Unlock size={13} />}
 </button>
 );
 })()}
 </div>
 {item.materialCode !== 'N/A' && isMatLocked(materials.find(m => m.code === item.materialCode)) && (
 <span className="text-[9px] font-mono uppercase font-black tracking-tight px-1.5 py-0.5 rounded-lg block w-max bg-amber-100 text-amber-700" title={`Đã chừa ${fmt1(getMatLockedReserve(item.materialCode))} ${item.unit} cho BOM dự án`}>
 🔒 Khoá BOM — chừa {fmt1(getMatLockedReserve(item.materialCode))} {item.unit}
 </span>
 )}
 {item.materialCode !== 'N/A' && (() => {
 const matchedMat = materials.find(m => m.code === item.materialCode);
 const namesDiffer = matchedMat && matchedMat.name.trim().toLowerCase() !== item.materialName.trim().toLowerCase();
 return namesDiffer ? (
 <span className="text-[9px] font-mono uppercase font-black tracking-tight px-1.5 py-0.5 rounded-lg block w-max bg-emerald-100 text-emerald-700">
 Kho: {matchedMat.name}
 </span>
 ) : (
 <span className="text-[9px] font-mono uppercase font-black tracking-tight px-1.5 py-0.5 rounded-lg block w-max bg-indigo-100 text-indigo-700">
 Đã khớp danh mục kho
 </span>
 );
 })()}
 {item.materialCode === 'N/A' && (
 <span className="text-[9px] font-mono uppercase font-black tracking-tight px-1.5 py-0.5 rounded-lg block w-max bg-amber-100 text-amber-700">
 Chưa có mã vật tư
 </span>
 )}
 </div>
 </td>

 {/* Mã vật tư */}
 <td className="px-4 py-3">
 <span className="font-mono font-black text-indigo-700">{maVatTuHienThi(item.materialCode)}</span>
 </td>

 {/* Nhu cầu của dự án này */}
 <td className="px-4 py-3 text-center font-mono font-black text-slate-800">{fmt1(proj.neededQty)}</td>

 {/* Đã cấp cho dự án */}
 <td className="px-4 py-3 text-center font-mono font-black text-emerald-600">{fmt1(proj.issuedQty)}</td>

 {/* Cần cấp tiếp */}
 <td className="px-4 py-3 text-center font-mono font-black">
 {projRemaining > 0 ? (
 <span className="text-rose-600">{fmt1(projRemaining)}</span>
 ) : (
 <span className="text-slate-300">0</span>
 )}
 </td>

 {/* Tồn kho thực tế */}
 <td className="px-4 py-3 text-center font-mono font-black text-slate-700 whitespace-nowrap">
 {fmt1(item.currentStock)} <span className="text-[9px] text-slate-400 font-bold">{item.unit}</span>
 </td>

 {/* Trạng thái */}
 <td className="px-4 py-3 text-center">
 {hasDeficit ? (
 <span className="px-2.5 py-1 bg-rose-100 text-rose-600 border border-rose-100 rounded-lg text-[9px] font-black tracking-tight uppercase inline-flex items-center gap-1">
 <AlertTriangle size={12} />
 Thiếu hụt
 </span>
 ) : (
 <span className="px-2.5 py-1 bg-emerald-100 text-emerald-600 border border-emerald-100 rounded-lg text-[9px] font-black tracking-tight uppercase inline-flex items-center gap-1">
 <CheckCircle2 size={12} />
 Sẵn sàng
 </span>
 )}
 </td>
 {/* Xóa BOM chung — chỉ admin/keeper, chỉ item có source bomProject; CHỈ HIỆN KHI HOVER DÒNG */}
 {(hasRole('admin') || isKeeper) && (
 <td className="px-4 py-3 text-center">
 <div className="flex items-center justify-center gap-1">
 {/* BOM do Quản Lý Kỹ Thuật phát hành — sửa/xoá ở phân hệ Kỹ thuật, không xoá từ Kho */}
 {false && item.sources?.includes('bomProject') && (
 <button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteBomShared(item); }}
 className="p-1.5 text-rose-500 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer opacity-0 group-hover:opacity-100" title="Xóa BOM chung">
 <Trash2 size={14} />
 </button>
 )}
 </div>
 </td>
 )}
 </tr>
 );
 })
 ) : (
 <tr>
 <td colSpan={10} className="py-20 text-center text-slate-400 font-bold uppercase tracking-widest text-xs">
 Không tìm thấy dữ liệu BOM ăn khớp hoặc lọc tương tự
 </td>
 </tr>
 )}
 </tbody>
 </table>

 </div>
 </div>

 {/* Phân trang BOM */}
 <div className="bg-white border border-gray-100 rounded-xl px-4 py-2">
 <PaginationBar
 pageCount={bomPageCount}
 current={currentBomPage}
 onPageChange={setBomPage}
 label={`${filteredBomRows.length} dòng`}
 />
 </div>
 </div>
 )}
 </motion.div>
 </AnimatePresence>

 {/* --- MODAL THÊM/SỬA MÃ VẬT TƯ TRUNG TÂM --- */}
 {showMaterialModal && (
 <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
 <motion.div 
 initial={{ opacity: 0, scale: 0.95 }}
 animate={{ opacity: 1, scale: 1 }}
 exit={{ opacity: 0, scale: 0.95 }}
 className="bg-white w-full max-w-md rounded-lg overflow-hidden border border-gray-100 shadow-xl font-semibold text-xs text-slate-700 text-left"
 >
 <div className="p-5 border-b border-gray-100 bg-slate-100 flex items-center justify-between">
 <div>
 <h3 className="font-black text-slate-800 uppercase tracking-wide text-sm">
 {editingMaterial ? 'Cập nhật Vật Tư Trung Tâm' : 'Khai Báo Mã Vật Tư Mới'}
 </h3>
 {!editingMaterial && (
 <p className="text-[10px] font-bold text-emerald-700 mt-0.5 normal-case">
 Mã mới được thêm vào Danh Mục Vật Tư dùng chung của toàn hệ thống.
 </p>
 )}
 </div>
 <button 
 onClick={() => setShowMaterialModal(false)}
 className="p-1 text-slate-400 hover:text-slate-600 rounded-lg pointer-events-auto"
 >
 <X size={18} />
 </button>
 </div>

 <form onSubmit={handleSaveMaterial} className="p-5 space-y-4">
 
 {/* Tên vật tư */}
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Tên vật tư trung tâm <span className="text-rose-500">*</span>:</label>
 <input 
 type="text"
 placeholder="Ví dụ: Ván MDF 18mm chống ẩm chống trầy..."
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-bold outline-none focus:border-indigo-500"
 value={matName}
 onChange={e => setMatName(e.target.value)}
 required
 />
 </div>

 {/* Mã & Tên thương hiệu */}
 <div className="grid grid-cols-2 gap-4">
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Mã thương hiệu:</label>
 <input type="text" placeholder="Mã màu / mã hàng của hãng, VD 250SH" data-kho-ma-th
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-bold outline-none focus:border-indigo-500"
 value={matMaThuongHieu} onChange={e => setMatMaThuongHieu(e.target.value)} />
 </div>
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Tên thương hiệu:</label>
 <input type="text" placeholder="VD Mộc Phát, An Cường" list="kho-ds-thuong-hieu" data-kho-ten-th
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-bold outline-none focus:border-indigo-500"
 value={matBrand} onChange={e => setMatBrand(e.target.value)} />
 <datalist id="kho-ds-thuong-hieu">{[...new Set(materials.map(m => String(m.brand || '').trim()).filter(Boolean))].sort().map(t => <option key={t} value={t} />)}</datalist>
 </div>
 </div>

 {/* DVT & Nhóm */}
 <div className="grid grid-cols-2 gap-4">
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Đơn Vị Tính (DVT):</label>
 <input 
 type="text"
 placeholder="Ví dụ: Tấm, Mét, Cái, Cuộn..."
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-bold outline-none focus:border-indigo-500 uppercase"
 value={matUnit}
 onChange={e => setMatUnit(e.target.value)}
 required
 />
 </div>

 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Nhóm Vật Tư:</label>
 <select
 value={matCategory}
 onChange={e => setMatCategory(e.target.value)}
 className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 font-bold text-slate-800 outline-none cursor-pointer"
 >
 {nhomVatTu.map(cat => <option key={cat} value={cat}>{cat}</option>)}
 </select>
 </div>
 </div>

 {/* Loại kho — quyết định cách xuất của vật tư */}
 <div className="space-y-1.5">
 <label className="text-xs font-black uppercase text-slate-700 block">Loại Kho:</label>
 <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
 {LOAI_KHO.map(l => (
 <button key={l.ma} type="button" onClick={() => setMatLoaiKho(l.ma)}
 className={`text-left p-2.5 rounded-lg border-2 transition-all cursor-pointer ${matLoaiKho === l.ma ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
 <span className={`inline-block px-1.5 py-0.5 rounded-lg border text-[9px] font-black uppercase ${l.nhan}`}>{l.tenNgan}</span>
 <span className="block text-[10px] font-semibold text-slate-500 mt-1 normal-case leading-snug">{l.quyTacXuat}</span>
 </button>
 ))}
 </div>
 </div>

 {/* Tồn ban sơ & Ngưỡng tối thiểu */}
 <div className="grid grid-cols-2 gap-4">
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Nhập Tồn Ban Sơ:</label>
 <input 
 type="number"
 min="0"
 placeholder="Chọn tồn khởi tạo"
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-mono font-black outline-none disabled:bg-gray-100 disabled:text-gray-400"
 value={matInitialStock}
 onChange={e => setMatInitialStock(Math.max(0, Number(e.target.value) || 0))}
 disabled={!!editingMaterial} // Không cho phép chỉnh tồn trực tiếp ở sửa, sửa tồn phải qua Import/Xuất/Kiểm kê
 />
 {editingMaterial && <p className="text-[9px] text-gray-400 uppercase italic font-normal">* Thay đổi tồn vui lòng lập phiếu</p>}
 </div>

 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Mức Tối Thiểu (Cảnh báo):</label>
 <input 
 type="number"
 min="0"
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-mono font-black outline-none"
 value={matMinStock}
 onChange={e => setMatMinStock(Math.max(0, Number(e.target.value) || 0))}
 required
 />
 </div>
 </div>

 {/* Mô tả giải trình */}
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Mô tả thêm / Định biên kĩ thuật:</label>
 <textarea 
 rows={2}
 placeholder="Ghi nhận thông số định biên hoặc chi số NCC mẫu..."
 className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg font-normal p-3 outline-none focus:border-indigo-500 normal-case"
 value={matNote}
 onChange={e => setMatNote(e.target.value)}
 />
 </div>

 {/* Ảnh vật tư — Cloudinary Home/Kho, tên ảnh = mã vật tư (chỉ khi sửa mã đã có) */}
 {editingMaterial && (
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Ảnh vật tư:</label>
 <div className="flex items-center gap-3">
 {matImageUrl ? (
 <img
 src={matImageUrl}
                         alt={maHienThiCuaVatTu(editingMaterial as any)}
 className="w-20 h-20 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
 />
 ) : (
 <div className="w-20 h-20 rounded-lg border border-dashed border-slate-300 bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
 <ImageIcon size={20} />
 </div>
 )}
 <div className="flex-1 space-y-1 min-w-0">
 <label
 className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider ${dangTaiAnhVatTu ? 'bg-slate-200 text-slate-400 cursor-wait' : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200 cursor-pointer'}`}
 >
 <Upload size={13} /> {dangTaiAnhVatTu ? 'Đang tải ảnh...' : matImageUrl ? 'Thay ảnh' : 'Chọn ảnh'}
 <input
 type="file"
 accept="image/*"
 className="hidden"
 disabled={dangTaiAnhVatTu}
 onChange={(e) => {
 const f = e.target.files?.[0];
 e.target.value = '';
 if (f) void handleUploadAnhVatTu(f);
 }}
 />
 </label>
 {matImageUrl && (
 <button
 type="button"
 onClick={() => setMatImageUrl('')}
 className="block text-[10px] font-black uppercase tracking-wider text-rose-600 hover:text-rose-700"
 >
 Gỡ ảnh
 </button>
 )}
 <p className="text-[9px] font-bold text-slate-400 normal-case break-all">Cloudinary: Home/Kho/{editingMaterial.code}</p>
 </div>
 </div>
 </div>
 )}

 {/* Nút bấm */}
 <div className="pt-3 flex gap-3">
 <button
 type="button"
 onClick={() => setShowMaterialModal(false)}
 className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-black uppercase tracking-wider text-center"
 >
 Bỏ qua
 </button>
 <button
 type="submit"
 disabled={isSubmitting}
 className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-black uppercase tracking-wider shadow"
 >
 {isSubmitting ? 'Đóng băng ghi...' : 'Cam kết lưu trữ'}
 </button>
 </div>
 </form>
 </motion.div>
 </div>
 )}

 {/* Modal khai báo mã vật tư thủ công (dùng chung với Danh Mục Vật Tư) */}
 {showKhaiBaoMa && (
 <KhaiBaoMaVatTuModal
 ds={materials.map(m => ({
 id: m.id || '', code: String(m.code || ''), name: String(m.name || ''), unit: String(m.unit || ''),
 brand: String(m.brand || ''), maThuongHieu: String(m.maThuongHieu || ''), category: String(m.category || ''),
 maNhom: String((m as any).maNhom || ''), phanNhom: String((m as any).phanNhom || ''),
 quyCach: String((m as any).quyCach || ''), beMat: String((m as any).beMat || ''),
 khoKichThuoc: String((m as any).khoKichThuoc || ''), loaiKho: String(m.loaiKho || ''),
 currentStock: Number(m.currentStock) || 0, status: m.status,
 }))}
   onClose={() => setShowKhaiBaoMa(false)}
  onXong={(v) => {
    // Hiện ngay mã vừa tạo: bỏ lọc nhóm / loại kho / dự án và tìm đúng mã
    // (mã tồn 0 vẫn hiện vì đang gõ tìm kiếm).
    setCategoryFilter('all');
    setLoaiKhoFilter('all');
    setDuAnLoc('all');
    setTonLoc('con_ton');
    setSearchTerm(v.code);
  }}
 />
 )}

 {/* Modal Đồng bộ vật tư BOM */}
 <SyncBomMaterialsModal
 isOpen={showSyncBomModal}
 onClose={() => setShowSyncBomModal(false)}
 items={bomSyncItems}
 onSuccess={(msg) => triggerFeedback(true, msg)}
 />

   {/* MODAL TẠO PHIẾU YÊU CẦU XUẤT — giao diện giống phiếu xuất kho, chờ Thủ kho duyệt */}
 {showExportRequestModal && (
 <div
 className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none"
 onClick={() => { if (!isSubmittingReq) setShowExportRequestModal(false); }}
 >
 <motion.div
 initial={{ opacity: 0, scale: 0.95 }}
 animate={{ opacity: 1, scale: 1 }}
 exit={{ opacity: 0, scale: 0.95 }}
 onClick={(e) => e.stopPropagation()}
 className="bg-white w-full rounded-lg overflow-hidden border border-gray-100 shadow-xl font-semibold text-xs text-slate-700 text-left overflow-y-auto max-h-[calc(100dvh-2rem)] cua-so-lon"
 >
 <div className="p-4 border-b border-gray-100 bg-slate-100 flex items-center justify-between sticky top-0 z-10">
 <h3 className="font-black text-slate-800 uppercase tracking-wide text-sm flex items-center gap-2">
 <ClipboardCheck size={16} className="text-indigo-600" />
 Tạo Phiếu Yêu Cầu Xuất Kho
 </h3>
 <button
 onClick={() => setShowExportRequestModal(false)}
 className="p-1 text-slate-400 hover:text-slate-600 rounded-lg pointer-events-auto"
 >
 <X size={18} />
 </button>
 </div>

 <form onSubmit={handleCreateExportRequest} className="p-5 space-y-5">

 {/* THÊM NHANH VẬT TƯ THEO DỰ ÁN */}
 <div className="p-4 bg-indigo-100 border border-indigo-200 rounded-lg space-y-2">
  <label className="text-xs font-black uppercase text-slate-700 block">Thêm nhanh vật tư theo dự án:</label>
  <div className="flex flex-wrap items-center gap-2">
   <div className="flex-1 min-w-[220px]">
    <ProjectSearchInput
     value={reqQuickProject}
     onChange={val => setReqQuickProject(val)}
     options={allProjectOptions}
     placeholder="Chọn dự án cần lấy vật tư..."
    />
   </div>
   <button
    type="button"
    onClick={handleQuickAddProjectMaterials}
    disabled={!reqQuickProject}
    className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-black uppercase tracking-wider shadow-sm transition-all active:scale-95 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed"
   >
    <Zap size={14} /> Thêm nhanh vật tư dự án
   </button>
  </div>
  <p className="text-[10px] font-bold text-indigo-700 uppercase tracking-wide">
   {reqQuickProjectStats
    ? reqQuickProjectStats.matched
      ? `Dự án ${reqQuickProjectStats.pCode}: ${reqQuickProjectStats.pending} vật tư chưa xuất (đã xuất đủ: ${reqQuickProjectStats.full}${reqQuickProjectStats.duplicated > 0 ? `, đã có trong phiếu: ${reqQuickProjectStats.duplicated}` : ''}${reqQuickProjectStats.unmatched > 0 ? `, chưa khớp mã kho: ${reqQuickProjectStats.unmatched}` : ''})`
      : `Gõ để chọn dự án từ danh sách gợi ý ("${reqQuickProject}")`
    : 'Tự đọc toàn bộ vật tư/BOM của dự án đã chọn — SL mặc định = SL BOM còn lại. Bạn có thể sửa số lượng hoặc xóa dòng sau khi thêm.'}
  </p>
 </div>

 {/* Vật tư yêu cầu xuất */}
 <div className="space-y-4">
 <div>
 <label className="text-xs font-black uppercase text-slate-700 block mb-2">Vật tư yêu cầu xuất:</label>
 <MaterialSearchAdder
  materials={materials.filter(m => m.status === 'active' && m.currentStock > 0)}
   onAdd={(mat) => setReqItems(prev => [...prev, { materialId: mat.id || '', quantity: 1, projectCode: '' }])}
   placeholder="Gõ tên/mã vật tư, Enter để thêm vào phiếu..."
 />
 </div>

 {reqItems.length === 0 ? (
  <div className="text-center py-6 bg-slate-100 border border-dashed border-slate-200 rounded-lg text-[10px] font-bold uppercase tracking-widest text-slate-400">
   Chưa có vật tư nào trong phiếu
  </div>
 ) : (
  <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
   <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
    <table className="w-full text-left border-collapse">
     <thead className="sticky top-0 z-10">
       <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-gray-100 select-none">
         <th className="px-4 py-2.5">Mã Vật Tư</th>
         <th className="px-4 py-2.5">Tên Vật Tư</th>
         <th className="px-4 py-2.5 text-center">Tồn Hiện Tại</th>
         <th className="px-4 py-2.5 text-center">SL BOM</th>
         <th className="px-4 py-2.5 text-center">SL Đã Xuất</th>
         <th className="px-4 py-2.5 text-center">Số Lượng Yêu Cầu</th>
         <th className="px-4 py-2.5">Dự Án</th>
         <th className="px-4 py-2.5">Ghi Chú Riêng</th>
         <th className="px-4 py-2.5 text-center">Xóa</th>
       </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
       {reqItems.map((item, idx) => {
        const sel = materials.find(m => m.id === item.materialId);
        const rowBomQty = getReqItemBomQty(item);
        const overBom = rowBomQty > 0 && item.quantity > rowBomQty;
        const rowBomTotal = getReqItemBomTotal(item);
        const rowIssuedQty = getReqItemIssuedQty(item);
        const fullyIssued = isReqItemFullyIssued(item);
        return (
         <tr key={idx} className={`hover:bg-slate-100/50 ${fullyIssued ? 'bg-slate-100' : ''}`}>
                     <td className="px-4 py-2.5 font-mono font-black text-indigo-700 whitespace-nowrap">{maHienThiCuaVatTu(sel) || 'N/A'}</td>
          <td className="px-4 py-2.5 font-bold text-slate-800 leading-snug normal-case min-w-[200px]">{sel?.name || 'Vật tư không xác định'}{(sel?.maThuongHieu || sel?.brand) && <span className="block text-[10px] font-black text-violet-700 normal-case">{nhanThuongHieu(sel?.maThuongHieu, sel?.brand)}</span>}</td>
          <td className="px-4 py-2.5 text-center font-mono font-black text-slate-600 whitespace-nowrap">{fmt1(sel?.currentStock ?? 0)} {sel?.unit || ''}</td>
          <td className="px-4 py-2.5 text-center">
           {rowBomTotal > 0 ? (
            <span className="font-mono font-black px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700">{fmt1(rowBomTotal)}</span>
           ) : (
            <span className="text-[9px] text-slate-400 italic">—</span>
           )}
          </td>
          <td className="px-4 py-2.5 text-center">
           {rowBomTotal > 0 ? (
            <span className={`font-mono font-black px-2 py-0.5 rounded-lg ${fullyIssued ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{fmt1(rowIssuedQty)}</span>
           ) : (
            <span className="text-[9px] text-slate-400 italic">—</span>
           )}
          </td>
          <td className="px-4 py-2.5 text-center">
           <div className="inline-flex items-center gap-1">
            <QtyInput
             value={item.quantity}
             onValueChange={v => handleReqItemChange(idx, 'quantity', v)}
             className={`w-24 bg-white border rounded-lg px-2.5 py-1.5 text-xs font-mono font-black text-center outline-none focus:border-indigo-500 ${overBom ? 'border-rose-300 bg-rose-100 text-rose-600' : 'border-slate-200'}`}
            />
            {rowBomQty > 0 && (
             <button
              type="button"
              onClick={() => handleReqItemMax(idx)}
              title={`Điền số lượng = SL BOM còn lại của dự án ${item.projectCode}: ${fmt1(rowBomQty)}`}
              className="px-2 py-1.5 rounded-lg border border-indigo-200 bg-indigo-100 text-indigo-600 hover:bg-indigo-100 hover:border-indigo-300 text-[10px] font-black uppercase tracking-wider transition-all active:scale-95"
             >
              Max
             </button>
            )}
           </div>
           {overBom && (
            <div className="text-[10px] font-black text-rose-600 mt-0.5 whitespace-nowrap">Vượt BOM {fmt1(round1(item.quantity - rowBomQty))}</div>
           )}
           {!overBom && fullyIssued && (
            <div className="text-[10px] font-black text-emerald-700 mt-0.5 whitespace-nowrap inline-flex items-center gap-1"><CheckCircle2 size={10} /> Đã xuất đủ BOM</div>
           )}
          </td>
  <td className="px-4 py-2.5 min-w-[160px]">
   <ProjectSearchInput
    value={item.projectCode || ''}
    onChange={val => handleReqItemChange(idx, 'projectCode', val)}
    options={[...allProjectOptions, { code: 'GENERAL_XUONG', name: 'XƯỞNG' }]}
    placeholder="Gõ mã dự án..."
   />
  </td>
 <td className="px-4 py-2.5">
  <input
   type="text"
   placeholder="Ghi chú cho vật tư này (tùy chọn)..."
   value={item.note || ''}
   onChange={e => handleReqItemChange(idx, 'note', e.target.value)}
   className="w-full min-w-[160px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold normal-case outline-none focus:border-indigo-500"
  />
 </td>
         <td className="px-4 py-2.5 text-center">
          <button
           type="button"
           onClick={() => setReqItems(reqItems.filter((_, i) => i !== idx))}
           className="p-1.5 text-rose-500 hover:bg-rose-100 rounded-lg transition-all"
          >
           <Trash2 size={14} />
          </button>
         </td>
        </tr>
       );
      })}
     </tbody>
    </table>
   </div>
  </div>
 )}
 </div>

 {/* Ghi chú phiếu */}
 <div className="space-y-1">
 <label className="text-xs font-black uppercase text-slate-700 block">Ghi Chú Phiếu Yêu Cầu:</label>
 <input
  type="text"
  placeholder="Nhập ghi chú cho phiếu yêu cầu (tùy chọn)..."
  value={reqNote}
  onChange={e => setReqNote(e.target.value)}
  className="w-full bg-slate-100/50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
 />
 </div>

 {/* Người yêu cầu tự lưu */}
 <div className="p-3 bg-slate-100 rounded-lg border border-slate-200 text-[10px] font-bold uppercase tracking-wide text-slate-500 flex items-center gap-2">
 <User size={13} className="text-indigo-600 shrink-0" />
 Người yêu cầu / nhận: <span className="text-indigo-700 normal-case">{userProfile?.ten_that || userProfile?.email || 'Thành viên'}</span>
 <span className="text-slate-400 font-semibold">— Phiếu chờ Thủ kho duyệt, chưa trừ tồn kho.</span>
 </div>

 <div className="pt-2 flex gap-3">
 <button
  type="button"
  onClick={() => { if (!isSubmittingReq) setShowExportRequestModal(false); }}
  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg text-xs font-black uppercase tracking-wider"
 >
  Hủy
 </button>
 <button
  type="submit"
  disabled={isSubmittingReq}
  className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-1.5 disabled:bg-gray-200"
 >
  {isSubmittingReq ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
  GỬI YÊU CẦU XUẤT
 </button>
 </div>
 </form>
 </motion.div>
 </div>
 )}

   {/* MODAL CHỈNH SỬA PHIẾU YÊU CẦU XUẤT */}
   {editingReq && (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => !savingEditReq && setEditingReq(null)}>
     <div className="bg-white rounded-xl shadow-2xl w-full flex flex-col overflow-hidden max-h-[calc(100dvh-2rem)] cua-so-lon" onClick={e => e.stopPropagation()}>
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
       <div>
        <h3 className="text-sm font-black text-slate-800 uppercase">Chỉnh sửa yêu cầu xuất</h3>
        <p className="text-[10px] text-slate-400 font-bold mt-0.5">{editingReq.projectCode || editingReq.projectId} — {editingReq.status === 'pending' ? 'Đang chờ duyệt' : editingReq.status}</p>
       </div>
       <button onClick={() => !savingEditReq && setEditingReq(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X size={20} /></button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
       <div>
        <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider block mb-2">Ghi chú phiếu</label>
        <textarea
         value={editReqNote}
         onChange={e => setEditReqNote(e.target.value)}
         rows={2}
         className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-500 resize-none"
         placeholder="Ghi chú..."
        />
       </div>
        <div>
         <div className="flex items-center justify-between mb-2">
          <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Vật tư ({editReqItems.length})</label>
         </div>
         <div className="mb-2">
          <MaterialSearchAdder
           materials={materials.filter(m => m.status === 'active')}
           excludeIds={editReqItems.map(i => i.materialId).filter(Boolean)}
            onAdd={(mat) => setEditReqItems(prev => [...prev, { materialId: mat.id || '', materialName: mat.name || '', materialCode: mat.code || '', unit: mat.unit || 'Cái', quantity: 1, note: '', projectCode: '' }])}
           placeholder="Gõ tên/mã vật tư, Enter để thêm vào phiếu..."
          />
         </div>
         <div className="space-y-2">
          {editReqItems.map((it, idx) => (
           <div key={idx} className="flex items-center gap-2 p-2 bg-slate-100 rounded-lg border border-slate-200">
            <div className="flex-1 min-w-0">
             <span className="text-[11px] font-bold text-slate-800">{it.materialName || 'Vật tư không xác định'}</span>
             <span className="ml-2 text-[9px] font-mono text-indigo-600">{maHienThiCuaVatTu(materials.find(m => m.id === it.materialId)) || maVatTuHienThi(it.materialCode)}</span>
            </div>
            {(() => {
             const bomTotal = getReqItemBomTotal(it);
             const issuedQty = getReqItemIssuedQty(it);
             if (bomTotal <= 0) return null;
             return (
              <span title={`SL BOM: ${fmt1(bomTotal)} — SL đã xuất: ${fmt1(issuedQty)}`} className={`shrink-0 text-[9px] font-black font-mono px-1.5 py-0.5 rounded-lg ${issuedQty >= bomTotal ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
               {fmt1(issuedQty)}/{fmt1(bomTotal)}
              </span>
             );
            })()}
             <ProjectSearchInput
              value={it.projectCode || ''}
              onChange={val => setEditReqItems(prev => prev.map((item, i) => i === idx ? { ...item, projectCode: val } : item))}
              options={[...allProjectOptions, { code: 'GENERAL_XUONG', name: 'XƯỞNG' }]}
              placeholder="Dự án..."
              className="w-28"
             />
            <div className="inline-flex items-center gap-1 shrink-0">
             <QtyInput
              value={it.quantity}
              onValueChange={v => setEditReqItems(prev => prev.map((item, i) => i === idx ? { ...item, quantity: v } : item))}
              className="w-16 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 outline-none focus:border-indigo-500 text-center"
             />
             {getReqItemBomQty(it) > 0 && (
              <button
               type="button"
               onClick={() => setEditReqItems(prev => prev.map((item, i) => i === idx ? { ...item, quantity: getReqItemBomQty(it) } : item))}
               title={`Điền số lượng = SL BOM còn lại của dự án ${it.projectCode}: ${fmt1(getReqItemBomQty(it))}`}
               className="shrink-0 px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-100 text-indigo-600 hover:bg-indigo-100 hover:border-indigo-300 text-[10px] font-black uppercase tracking-wider transition-all active:scale-95"
              >
               Max
              </button>
             )}
            </div>
            <span className="text-[10px] text-slate-400 font-bold w-8">{it.unit}</span>
            <button
             onClick={() => setEditReqItems(prev => prev.filter((_, i) => i !== idx))}
             className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
            >
             <Trash2 size={12} />
            </button>
           </div>
          ))}
         </div>
        </div>
      </div>
      <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 shrink-0">
       <button onClick={() => !savingEditReq && setEditingReq(null)} className="px-4 py-2 text-slate-500 font-black text-[10px] uppercase tracking-widest hover:text-slate-700 cursor-pointer">Hủy</button>
       <button
        onClick={handleSaveEditRequest}
        disabled={savingEditReq || editReqItems.length === 0}
        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-all shadow flex items-center gap-2 cursor-pointer"
       >
        {savingEditReq ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
        Lưu thay đổi
       </button>
      </div>
     </div>
    </div>
   )}


 {/******************************** MODAL XEM PHIẾU XUẤT NHẬP (bấm dòng trong danh sách phiếu) ********************************/}
 {expandedTicket && (() => {
  // Tìm trong danh sách đang lọc; không có (lọc theo ngày / từ khoá) thì dựng lại từ toàn bộ giao dịch
  const g = receiptGroups.find(x => x.ticketCode === expandedTicket) || (() => {
   const ds = transactions.filter(t => t.ticketCode === expandedTicket);
   return ds.length ? { ticketCode: expandedTicket, type: ds[0].type === 'IMPORT' ? 'IMPORT' : 'EXPORT', items: ds } as ReceiptGroup : null;
  })();
  if (!g) return null;
  return (
   <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none" onClick={() => setExpandedTicket(null)}>
    <div
     onClick={(e) => e.stopPropagation()}
     className="bg-white w-[60vw] max-h-[90vh] rounded-lg overflow-hidden border border-gray-100 shadow-xl font-semibold text-xs text-slate-700 text-left"
    >
     <div className="p-4 border-b border-gray-100 bg-slate-100 flex items-center justify-between sticky top-0 z-10">
      <h3 className="font-black text-slate-800 uppercase tracking-wide text-sm">
       {g.type === 'IMPORT' ? 'Phiếu Nhập Kho' : 'Phiếu Xuất Kho'}
      </h3>
      <div className="flex items-center gap-2">
       <button
        onClick={() => inHTML(phieuXuatNhapHTML({ group: g, thuKhoName, materials, tenDuAn: tenDuAnCua }))}
        className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 transition-colors flex items-center gap-1.5 cursor-pointer"
        title="In phiếu khổ A4 dọc (Portrait)"
       >
        <Printer size={14} /> In phiếu
       </button>
       <button onClick={() => setExpandedTicket(null)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg" title="Đóng">
        <X size={18} />
       </button>
      </div>
     </div>
     <div className="p-5 overflow-y-auto max-h-[75vh]">
      <PhieuXuatNhapCard group={g} thuKhoName={thuKhoName} materials={materials} tenDuAn={tenDuAnCua} />
      {g.type === 'IMPORT' && <XemChungTu maPhieu={g.ticketCode} className="mt-5 pt-4 border-t border-gray-100" />}
     </div>
    </div>
   </div>
  );
 })()}

 {/******************************** MODAL ĐIỀU CHỈNH THÔNG TIN PHIẾU (bút chì — Thủ kho/Admin) ********************************/}
 {editingTicket && (() => {
  const g = editingTicket;
  const isImport = g.type === 'IMPORT';
  const dateObj = g.items[0]?.createdAt ? new Date(mocThoiGian(g.items[0].createdAt)) : new Date();
  const totalQty = editTicketItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  return (
   <div
    className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
    onClick={() => setEditingTicket(null)}
   >
    <motion.div
     initial={{ opacity: 0, scale: 0.95 }}
     animate={{ opacity: 1, scale: 1 }}
     exit={{ opacity: 0, scale: 0.95 }}
     onClick={(e) => e.stopPropagation()}
     className="bg-white w-[60vw] rounded-lg overflow-hidden border border-gray-100 shadow-xl font-semibold text-xs text-slate-700 text-left"
    >
     <div className="p-4 border-b border-gray-100 bg-slate-100 flex items-center justify-between sticky top-0 z-10">
      <h3 className="font-black text-slate-800 uppercase tracking-wide text-sm flex items-center gap-2">
       <Pencil size={15} className="text-indigo-600" />
       Điều chỉnh thông tin phiếu
      </h3>
      <button
       onClick={() => setEditingTicket(null)}
       className="p-1 text-slate-400 hover:text-slate-600 rounded-lg pointer-events-auto"
      >
       <X size={18} />
      </button>
     </div>
     <div className="p-5 max-h-[75vh] overflow-y-auto space-y-5">
      {/* Thông tin tóm tắt phiếu */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
       <div className="bg-slate-100 rounded-lg px-3 py-2.5">
        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-0.5">Số Phiếu</p>
        <p className="font-mono font-black text-indigo-700">{g.ticketCode}</p>
       </div>
       <div className="bg-slate-100 rounded-lg px-3 py-2.5">
        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-0.5">Loại</p>
        <p className="font-black text-slate-800">{isImport ? 'Nhập kho' : 'Xuất kho'}</p>
       </div>
       <div className="bg-slate-100 rounded-lg px-3 py-2.5">
        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-0.5">Ngày Lập</p>
        <p className="font-mono font-bold text-slate-700">{dateObj.toLocaleDateString('vi-VN')}</p>
       </div>
       <div className="bg-slate-100 rounded-lg px-3 py-2.5">
        <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-0.5">Tổng SL</p>
        <p className="font-black text-slate-800">{fmt1(totalQty)}</p>
       </div>
      </div>

      {/* Danh sách vật tư — chỉnh số lượng / ghi chú / dự án / xóa / thêm mới */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
       <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 bg-slate-100 border-b border-slate-200">
        <label className="text-[10px] font-black uppercase tracking-widest text-slate-600 flex items-center gap-1.5">
         <Boxes size={12} className="text-indigo-600" />
         Danh sách vật tư
         <span className="text-slate-400">({editTicketItems.length})</span>
        </label>
        <span className="text-[9px] text-slate-400 font-semibold uppercase tracking-wider shrink-0">
         Tổng: {fmt1(editTicketItems.reduce((s, it) => s + it.quantity, 0))}
        </span>
       </div>
       <div className="px-3 py-2.5 border-b border-slate-200">
        <MaterialSearchAdder
         materials={materials.filter(m => m.status === 'active' && (isImport || m.currentStock > 0))}
         onAdd={addEditTicketItem}
         placeholder="Gõ tên/mã vật tư, Enter để thêm vào phiếu..."
        />
       </div>
       {editTicketItems.length === 0 ? (
        <div className="text-center py-5 px-3 bg-amber-100 border-t border-amber-200 text-[11px] font-bold text-amber-800 leading-relaxed">
         Đã xoá hết vật tư của phiếu. Nếu bấm "Xoá cả phiếu", hệ thống sẽ xoá phiếu {g.ticketCode}, xoá các dòng sổ kho và hoàn lại tồn kho. Thêm vật tư ở ô tìm kiếm bên trên nếu muốn giữ phiếu.
        </div>
       ) : (
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
         <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10">
           <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-gray-100 select-none">
            <th className="px-3 py-2">Mã</th>
            <th className="px-3 py-2">Tên Vật Tư</th>
            <th className="px-3 py-2 text-center w-24">Số Lượng</th>
            <th className="px-3 py-2">Ghi chú vật tư</th>
            <th className="px-3 py-2">Dự Án</th>
            <th className="px-3 py-2 text-center w-10"></th>
           </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
           {editTicketItems.map((it, idx) => (
            <tr key={it.txId || `new-${idx}`} className="hover:bg-slate-100">
             <td className="px-3 py-2 font-mono font-black text-indigo-700 whitespace-nowrap">
                             {maVatTuHienThi(it.materialCode)}
               {!it.txId && <span className="ml-1.5 px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-700 text-[9px] font-black uppercase">Mới</span>}
             </td>
             <td className="px-3 py-2 font-extrabold text-slate-800 tracking-tight max-w-[220px] truncate normal-case">{it.materialName}</td>
             <td className="px-3 py-2 text-center">
              <QtyInput
               value={it.quantity}
               onValueChange={v => editTicketItemQty(idx, v)}
               className="w-20 text-center bg-slate-100 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-black outline-none focus:border-indigo-500"
              />
             </td>
             <td className="px-3 py-2">
              <input
               type="text"
               value={it.note || ''}
               onChange={e => {
                const v = e.target.value;
                setEditTicketItems(prev => prev.map((item, i) => i === idx ? { ...item, note: v } : item));
               }}
               placeholder="Ghi chú vật tư..."
               className="w-full min-w-[140px] bg-slate-100 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold normal-case outline-none focus:border-indigo-500"
              />
             </td>
             <td className="px-3 py-2">
              <ProjectSearchInput
               value={it.projectId || ''}
               onChange={val => {
                setEditTicketItems(prev => prev.map((item, i) => i === idx ? { ...item, projectId: val || undefined } : item));
               }}
               options={allProjectOptions}
               placeholder="Nhập chung"
              />
             </td>
             <td className="px-3 py-2 text-center">
              <button
               type="button"
               onClick={() => removeEditTicketItem(idx)}
               className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-100 transition-colors"
               title="Xóa dòng vật tư"
              >
               <Trash2 size={14} />
              </button>
             </td>
            </tr>
           ))}
          </tbody>
         </table>
        </div>
       )}
      </div>

      {/* Phiếu xuất: Xuất cho user nhận vật tư */}
      {!isImport && (
       <div className="space-y-1.5">
        <label className="text-[10px] font-black uppercase tracking-widest text-slate-600 flex items-center gap-1.5">
         <User size={12} className="text-indigo-600" />
         Xuất Cho (User) Nhận Vật Tư
        </label>
        {editIssuedUserId || editIssuedUserName ? (
         <div className="flex items-center justify-between gap-2 bg-indigo-100 border border-indigo-200 rounded-lg px-3.5 py-2.5">
          <span className="text-xs font-black text-indigo-800 uppercase tracking-tight">
           <User size={13} className="inline mr-1.5 -mt-0.5" />{editIssuedUserName}
          </span>
          <button
           type="button"
           onClick={() => { setEditIssuedUserId(''); setEditIssuedUserName(''); setEditIssuedUserSearch(''); }}
           className="p-1 text-rose-500 hover:bg-rose-100 rounded-lg transition-all"
           title="Bỏ chọn người nhận"
          >
           <X size={14} />
          </button>
         </div>
        ) : (
         <div className="relative">
          <input
           type="text"
           placeholder="Gõ tên người nhận để lọc..."
           value={editIssuedUserSearch}
           onChange={e => setEditIssuedUserSearch(e.target.value)}
           className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs font-bold outline-none focus:border-indigo-500"
          />
          {editIssuedUserSearch && editFilteredUsers.length > 0 && (
           <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
            {editFilteredUsers.map(u => (
             <button
              type="button"
              key={u.id || u.uid || u.email || u.ten_that || 'x'}
              onClick={() => { setEditIssuedUserId(u.uid || u.id || u.email || ''); setEditIssuedUserName(u.ten_that || u.email || ''); setEditIssuedUserSearch(''); }}
              className="w-full text-left px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-100 transition-colors flex items-center justify-between gap-2 border-b border-slate-100 last:border-0"
             >
              <span className="flex items-center gap-2">
               <User size={13} className="text-slate-400" />
               {u.ten_that || 'Không tên'}
              </span>
              <span className="text-[9px] font-mono font-normal text-slate-400 truncate max-w-[180px]">{u.email}</span>
             </button>
            ))}
           </div>
          )}
          {editIssuedUserSearch && editFilteredUsers.length === 0 && (
           <p className="text-[9px] text-slate-400 italic font-medium mt-1">
            Không tìm thấy người dùng nào khớp tên &quot;{editIssuedUserSearch}&quot;.
           </p>
          )}
         </div>
        )}
       </div>
      )}

      {/* Ghi chú phiếu */}
      <div className="space-y-1.5">
       <label className="text-[10px] font-black uppercase tracking-widest text-slate-600 flex items-center gap-1.5">
        <MessageSquare size={12} className="text-indigo-600" />
        Ghi chú phiếu
       </label>
       <textarea
        value={editTicketNote}
        onChange={e => setEditTicketNote(e.target.value)}
        rows={3}
        placeholder="Nhập ghi chú cho phiếu..."
        className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-indigo-500 resize-none"
       />
      </div>

      {/* Hành động */}
      <div className="flex items-center justify-end gap-2 pt-1 border-t border-gray-100">
       <button
        type="button"
        onClick={() => setEditingTicket(null)}
        className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-black uppercase tracking-wider text-slate-600 hover:bg-slate-100 transition-colors"
       >
        Hủy
       </button>
       <button
        type="button"
        onClick={handleSaveTicketEdit}
        disabled={isSavingTicket}
        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
       >
        {isSavingTicket ? <Loader2 size={14} className="animate-spin" /> : (editTicketItems.length === 0 ? <Trash2 size={14} /> : <Save size={14} />)}
        {editTicketItems.length === 0 ? 'Xoá cả phiếu' : 'Lưu điều chỉnh'}
       </button>
      </div>
     </div>
    </motion.div>
   </div>
  );
 })()}

 {/******************************** MODAL XÁC NHẬN HOÀN TÁC PHIẾU ********************************/}
 {undoTicket && (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
   <div className="bg-white w-full max-w-md rounded-lg border border-gray-100 shadow-xl p-6 text-center">
    <div className="w-12 h-12 mx-auto mb-3 rounded-lg bg-rose-100 flex items-center justify-center">
     <RotateCcw size={22} className="text-rose-600" />
    </div>
    <h3 className="font-black text-slate-800 uppercase tracking-wide text-sm mb-2">Hoàn tác phiếu {undoTicket.ticketCode}?</h3>
    <p className="text-xs text-slate-500 normal-case leading-relaxed">
     Toàn bộ <b>{undoTicket.items.length} dòng giao dịch</b> của phiếu sẽ bị xóa và tồn kho được hoàn lại về giá trị trước phiếu
     ({undoTicket.type === 'IMPORT' ? 'nhập' : 'xuất'} kho). Hành động này chỉ dành cho Admin.
    </p>
    <div className="flex gap-2 mt-5">
     <button
      type="button"
      onClick={() => setUndoTicket(null)}
      className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-black uppercase tracking-wider text-xs"
     >
      Giữ lại
     </button>
     <button
      type="button"
      disabled={undoLoading}
      onClick={() => handleUndoTicket(undoTicket)}
      className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2"
     >
      {undoLoading && <Loader2 size={13} className="animate-spin" />}
      Xác nhận hoàn tác
     </button>
    </div>
   </div>
  </div>
 )}
 </div>
 );
}
