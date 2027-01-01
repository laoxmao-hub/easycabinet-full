/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Package, LogOut, Menu, X, ArrowLeft, Layers, Clock, BarChart3, Boxes, Users, User, Truck, ScanQrCode, ClipboardCheck, Bell, ListTodo, ClipboardList, Printer, Loader2, Globe, ChevronDown, ChevronRight, Factory, Settings, Receipt, TrendingUp, Target, Link2, ShoppingCart, Wallet, Contact, Briefcase, ShieldCheck, Building2, Database, Ruler, FolderKanban, HardHat, NotebookPen, Activity, CalendarCheck, Gauge, FileSignature, FileSpreadsheet, HandCoins, Languages, FolderTree, Pin, PinOff, SlidersHorizontal, Workflow, ArrowDownLeft, ArrowUpRight, Landmark } from 'lucide-react';
import TroLyQuyTrinh from './components/TroLyQuyTrinh';
import KhungXemTep from './components/KhungXemTep';
import { collection, query, orderBy, onSnapshot, doc, writeBatch, getDocs, where, limit, updateDoc } from 'firebase/firestore';
import { useAuth, AuthProvider } from './lib/AuthContext';
import { APP_NAV_EVENT, AppNavTarget } from './lib/appNavigation';
import { writeUrlParam } from './lib/deepLink';
import { guiLienKet, SU_KIEN_MO_MAN } from './lib/lienKet';
import { yeuCauMoPhieu } from './lib/moPhieuLienKet';
import { locPhieuLenHangTheoKhach } from './lib/phamViKhach';
import { useLanguage } from './lib/LanguageContext';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { setProjectEntriesCache } from './lib/dualWrite';
import { coBoNhoDem, docBoNhoDem, ghiBoNhoDem, xoaBoNhoDem } from './lib/boNhoDemDuAn';
import { dayUrl, thayUrl, ganPhimEsc, luiLai, luiDuoc, theoDoiLichSu } from './lib/thoatVaLui';

// Types
import { Tab, StockItem, ProjectEntry, UserProfile, BusinessNotification, getModuleQcAggregate, laCKDoiTac, laPhanLoaiXDT } from './types';

// Screens
import { LoginScreen } from './screens/LoginScreen';
import ChoPhepPlugin from './components/ChoPhepPlugin';
import { docYeuCauPlugin, xoaYeuCauPlugin } from './lib/ketNoiPlugin';
import { locCauKienXuong, usePhamViXuong } from './lib/xuongDoiTac';
import { timVaiTro, useQuyen } from './lib/phanQuyen';
import { useDuAnKhaiBao } from './lib/duAnKhaiBao';
import { datBangQuyDoiToanCuc } from './lib/maVatTuHienThi';
import { gopVatTuTheoMa, KHO_VAT_TU } from './lib/materialSources';
// Phân hệ Kỹ thuật là màn nặng nhất — tách gói riêng, tải khi cần
// Các màn hình tải theo nhu cầu (mỗi màn một gói JS riêng) — lần đầu mở app chỉ tải khung + màn đang xem
/** Khung chờ trong lúc tải gói JS của một màn */
const KhungChoMan = () => (
  <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm" data-khung-cho-man>
    <Loader2 size={18} className="animate-spin" /> Đang mở màn hình…
  </div>
);
const PackingScreen = React.lazy(() => import('./screens/PackingScreen').then(m => ({ default: m.PackingScreen })));
const LoadingScreen = React.lazy(() => import('./screens/LoadingScreen').then(m => ({ default: m.LoadingScreen })));
const ManagementScreen = React.lazy(() => import('./screens/ProjectManagementScreen').then(m => ({ default: m.ManagementScreen })));
const DeliveryReceiptScreen = React.lazy(() => import('./screens/DeliveryReceiptScreen').then(m => ({ default: m.DeliveryReceiptScreen })));
const InventoryScreen = React.lazy(() => import('./screens/InventoryScreen').then(m => ({ default: m.InventoryScreen })));
const OutsourcingScreen = React.lazy(() => import('./screens/OutsourcingScreen').then(m => ({ default: m.OutsourcingScreen })));
const PartnerOrderScreen = React.lazy(() => import('./screens/PartnerOrderScreen'));
const PartnerFactoryScreen = React.lazy(() => import('./screens/PartnerOrderScreen').then(m => ({ default: m.PartnerFactoryScreen })));
const UserManagementScreen = React.lazy(() => import('./screens/UserManagementScreen').then(m => ({ default: m.UserManagementScreen })));
const CustomersScreen = React.lazy(() => import('./screens/CustomersScreen').then(m => ({ default: m.CustomersScreen })));
const QuickScannerScreen = React.lazy(() => import('./screens/QuickScannerScreen').then(m => ({ default: m.QuickScannerScreen })));
const QCInspectionScreen = React.lazy(() => import('./screens/QCInspectionScreen').then(m => ({ default: m.QCInspectionScreen })));
const ExtensionsScreen = React.lazy(() => import('./screens/ExtensionsScreen').then(m => ({ default: m.ExtensionsScreen })));
const ModuleFilterScreen = React.lazy(() => import('./screens/ModuleFilterScreen').then(m => ({ default: m.ModuleFilterScreen })));
const StatsScreen = React.lazy(() => import('./screens/StatsScreen').then(m => ({ default: m.StatsScreen })));
const PlanningScreen = React.lazy(() => import('./screens/PlanningScreen').then(m => ({ default: m.PlanningScreen })));
const ModuleScaffoldScreen = React.lazy(() => import('./screens/ModuleScaffoldScreen'));
const CustomerDataScreen = React.lazy(() => import('./screens/CustomerDataScreen'));
const DataIntegrityScreen = React.lazy(() => import('./screens/DataIntegrityScreen'));
const DataTranslationScreen = React.lazy(() => import('./screens/DataTranslationScreen'));
const SupplyRequestScreen = React.lazy(() => import('./screens/SupplyRequestScreen'));
const PurchaseRequestScreen = React.lazy(() => import('./screens/PurchaseRequestScreen'));
const SupplierScreen = React.lazy(() => import('./screens/SupplierScreen'));
const SupplierOrderScreen = React.lazy(() => import('./screens/SupplierOrderScreen'));
const GoodsReceiptScreen = React.lazy(() => import('./screens/GoodsReceiptScreen'));
const QualityDossierScreen = React.lazy(() => import('./screens/QualityDossierScreen'));
const ContractScreen = React.lazy(() => import('./screens/ContractScreen'));
const ExportSummaryScreen = React.lazy(() => import('./screens/ExportSummaryScreen'));
const HrBusinessTripScreen = React.lazy(() => import('./screens/HrBusinessTripScreen'));
const PersonalRequestScreen = React.lazy(() => import('./screens/PersonalRequestScreen'));
const PaymentScreen = React.lazy(() => import('./screens/PaymentScreen'));
const FinanceTransactionScreen = React.lazy(() => import('./screens/FinanceTransactionScreen'));
const ManTaiChinhApp = React.lazy(() => import('./taiChinh/ManTaiChinhApp'));
const BudgetScreen = React.lazy(() => import('./screens/BudgetScreen'));
const ProjectRegistryScreen = React.lazy(() => import('./screens/ProjectRegistryScreen'));
const MaterialCatalogScreen = React.lazy(() => import('./screens/MaterialCatalogScreen'));
const ConstructionScopeScreen = React.lazy(() => import('./screens/ConstructionScopeScreen'));
const ConstructionLogScreen = React.lazy(() => import('./screens/ConstructionLogScreen'));
const SiteReceiptScreen = React.lazy(() => import('./screens/SiteReceiptScreen'));
const MyTasksScreen = React.lazy(() => import('./screens/MyTasksScreen'));
const QcKpiScreen = React.lazy(() => import('./screens/QcKpiScreen'));
const HrEmployeeScreen = React.lazy(() => import('./screens/HrEmployeeScreen'));
const HrAttendanceScreen = React.lazy(() => import('./screens/HrAttendanceScreen'));
const HrPayrollScreen = React.lazy(() => import('./screens/HrPayrollScreen'));
const HrOfficeScreen = React.lazy(() => import('./screens/HrOfficeScreen'));
const HrCatalogScreen = React.lazy(() => import('./screens/HrCatalogScreen'));
const ConstructionProgressScreen = React.lazy(() => import('./screens/ConstructionProgressScreen'));
const EngineeringScreenRaw = React.lazy(() => import('./screens/EngineeringScreen'));
// Hướng dẫn quy trình: màn nặng (dữ liệu + ảnh) — tách gói riêng
const ProcessGuideScreen = React.lazy(() => import('./screens/ProcessGuideScreen'));

// Module Quy Trình Sản Xuất viết bằng JSX thuần, khai báo lại kiểu props để dùng an toàn
const EngineeringScreen = EngineeringScreenRaw as unknown as React.FC<{
  currentUser?: { id: string; name: string; username: string; role: string; roles?: string[]; chucDanh?: string };
  projects?: Array<{
    code: string; name: string; customerName?: string; customerCode?: string;
    isCompleted?: boolean; leader?: string; deadline?: string; createdAt?: string;
    /** Thông tin và hồ sơ khai báo ở Quản lý dự án */
    duAn?: Record<string, any>;
  }>;
  /** Số module (Lệnh sản xuất) theo mã dự án — trạng thái Bước 5 */
  soModuleTheoDuAn?: Record<string, number> | null;
  materialCatalog?: Array<{ id: string; groupCode: string; groupName: string; materialCode: string; materialName: string; supplier?: string; unit?: string; brand?: string }>;
  /** Danh mục nhà cung cấp — cột Mã NCC trong BOM tạm / BOM chính */
  suppliers?: Array<{ code: string; name: string }>;
  congCuDuLieu?: React.ReactNode | ((maDuAn: string) => React.ReactNode);
  view?: 'projects' | 'materials';
  hideOwnSidebar?: boolean;
  /** Mở thẳng dự án này (mã dự án) — `lan` đổi mỗi lần bấm để mở lại */
  moDuAn?: { ma: string; lan: number } | null;
}>;
import { PrinterStationScreen } from './screens/PrinterStationScreen';

// Components
import { UserProfileModal } from './components/UserProfileModal';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import { GuestSettingsModal } from './components/GuestSettingsModal';

/** Trang đang mở lấy từ đường dẫn (?nav=) — F5 hoặc dán link vẫn ở đúng màn */
function docNavTuUrl(): Tab | null {
  try {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('nav');
    if (t && t.trim()) return t as Tab;
    // Link kiểu /inventory?tab=history (không kèm ?nav=) → vẫn mở đúng màn kho
    if (p.get('tab')) return 'inventory' as Tab;
    return null;
  } catch {
    return null;
  }
}

/** Mã dự án đang mở chi tiết lấy từ đường dẫn (?duan=) */
function docDuAnTuUrl(): string | null {
  try {
    const p = new URLSearchParams(window.location.search).get('duan');
    return p && p.trim() ? p : null;
  } catch {
    return null;
  }
}

/** Phiếu lên hàng đang mở lấy từ đường dẫn (?pkl=<id> hoặc ?pklCode=<mã>) */
function docPklTuUrl(): { id: string | null; code: string | null } {
  try {
    const p = new URLSearchParams(window.location.search);
    const id = (p.get('pkl') || '').trim();
    const code = (p.get('pklCode') || '').trim();
    return { id: id || null, code: id ? null : code || null };
  } catch {
    return { id: null, code: null };
  }
}

/** Phiếu giao nhận đang mở lấy từ đường dẫn (?orderId=) */
function docOrderIdTuUrl(): string | null {
  try {
    const o = new URLSearchParams(window.location.search).get('orderId');
    return o && o.trim() ? o : null;
  } catch {
    return null;
  }
}

function MainScreen() {
  const { user, role, roles, isGuest, guestProjectCodes, guestProjectCount, userProfile, xemThu, thoatXemThu } = useAuth();

  /**
   * Tài khoản công trường = tài khoản khách có customers.type === 'worksite'.
   * Công trường chỉ xem mục Dự Án (tương đương Lệnh sản xuất của xưởng),
   * chỉ thấy dự án được giao cho chính tài khoản đó, không thấy Quản Lý Sản Xuất.
   */
  const laCongTruong = isGuest && (userProfile as any)?.type === 'worksite';
  const { lang, setLang, t } = useLanguage();
  const quyen = useQuyen();
  const duocVao = (item: any) => !!item && quyen.duocVaoTab(item.id, item.roles || []);
  const [activeTab, setActiveTab] = useState<Tab>(() => docNavTuUrl() || (docOrderIdTuUrl() ? 'delivery' : 'stats'));
  /** Dự án cần mở sẵn khi chuyển sang màn Dự Án từ màn khác (ví dụ Dữ Liệu Khách Hàng) */
  const [duAnCanMo, setDuAnCanMo] = useState('');
  /** Dự án cần mở thẳng trong Quản lý kỹ thuật (từ trang lệnh sản xuất) */
  const [duAnKyThuatMo, setDuAnKyThuatMo] = useState<{ ma: string; lan: number } | null>(null);
  // Rời Quản lý kỹ thuật thì quên dự án mở sẵn — vào lại từ menu sẽ thấy danh sách
  useEffect(() => { if (activeTab !== 'engineering' && duAnKyThuatMo) setDuAnKyThuatMo(null); }, [activeTab]);
  const [selectedProject, setSelectedProject] = useState<string | null>(() => docDuAnTuUrl());
  const [selectedPackingId, setSelectedPackingId] = useState<string | null>(null);
  const [focusModuleName, setFocusModuleName] = useState<string | null>(null);
  const [focusInstanceIndex, setFocusInstanceIndex] = useState<number | null>(null);
  // Phiếu lên hàng cần mở thẳng khi điều hướng nội bộ từ chi tiết cấu kiện
  const [selectedLoadingPklId, setSelectedLoadingPklId] = useState<string | null>(() => docPklTuUrl().id);
  /** id PKL của lần ghi URL trước — dùng để biết lần mở phiếu mới (push history) */
  const pklUrlPrevRef = React.useRef<string | null>(docPklTuUrl().id);
  /** Phiếu đóng gói cần mở ngay sau khi đổi tab (effect đổi tab thường xoá lựa chọn) */
  const moPackingRef = React.useRef<string | null>(null);
  const [selectedLoadingPklCode, setSelectedLoadingPklCode] = useState<string | null>(() => docPklTuUrl().code);
  const [projectEntriesGoc, setProjectEntries] = useState<ProjectEntry[]>([]);
  // Tài khoản xưởng đối tác: chỉ thấy cấu kiện gắn xưởng mình (đóng gói, lên hàng, quét QR như xưởng mình)
  const phamViXuong = usePhamViXuong();
  const projectEntries = useMemo(() => locCauKienXuong(projectEntriesGoc, phamViXuong), [projectEntriesGoc, phamViXuong]);
  const modulesLoadedRef = useRef(false);
  const completedModulesLoadedRef = useRef<Set<string>>(new Set());
  const [items, setItems] = useState<StockItem[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [isSyncingData, setIsSyncingData] = useState(true);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(() => docOrderIdTuUrl());
  const [isBackgroundLoadingProjects, setIsBackgroundLoadingProjects] = useState(() => {
    // Nếu có cache → không cần chờ load → QR button hoạt động ngay
    return !coBoNhoDem();
  });

  // Real-time navigation badges state
  const [qcTickets, setQcTickets] = useState<any[]>([]);
  // qcPendingCount is now computed via useMemo below
  const [packingPendingCount, setPackingPendingCount] = useState<number>(0);
  /** Khách: số phiếu lên hàng (xe) thuộc dự án của tài khoản — badge mục "Lên Hàng" */
  const [pklPendingCount, setPklPendingCount] = useState<number>(0);
  const [deliveryShipPendingCount, setDeliveryShipPendingCount] = useState<number>(0);
  const [exportPendingCount, setExportPendingCount] = useState<number>(0);

  // Real-time general notification states
  const [notifications, setNotifications] = useState<BusinessNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0);

  const [notifyDropdownOpen, setNotifyDropdownOpen] = useState(false);

  // --- localStorage cache cho badge counts ---
  const BADGE_CACHE_KEY = 'easycabinet_badge_counts';
  const BADGE_TS_KEY = 'easycabinet_badge_ts';
  const BADGE_CACHE_MAX_AGE = 30 * 60 * 1000;

  // Ref luôn giữ giá trị mới nhất — tránh stale closure khi ghi cache
  const badgeRef = useRef({
    packingPendingCount: 0,
    pklPendingCount: 0,
    deliveryShipPendingCount: 0,
    exportPendingCount: 0,
    qcTickets: [] as any[],
    notifications: [] as BusinessNotification[],
  });

  const readBadgeCache = () => {
    try {
      const ts = Number(localStorage.getItem(BADGE_TS_KEY) || 0);
      if (Date.now() - ts > BADGE_CACHE_MAX_AGE) return null;
      const raw = localStorage.getItem(BADGE_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  };

  const flushBadgeCache = () => {
    try {
      localStorage.setItem(BADGE_CACHE_KEY, JSON.stringify(badgeRef.current));
      localStorage.setItem(BADGE_TS_KEY, String(Date.now()));
    } catch {}
  };

  // Load badge counts từ cache + packing cache ngay lập tức
  useEffect(() => {
    // 1. Badge counts cache
    const cached = readBadgeCache();
    if (cached) {
      if (cached.packingPendingCount != null) setPackingPendingCount(cached.packingPendingCount);
      if (cached.pklPendingCount != null) setPklPendingCount(cached.pklPendingCount);
      if (cached.deliveryShipPendingCount != null) setDeliveryShipPendingCount(cached.deliveryShipPendingCount);
      if (cached.exportPendingCount != null) setExportPendingCount(cached.exportPendingCount);
      if (cached.qcTickets) setQcTickets(cached.qcTickets);
      if (cached.notifications) setNotifications(cached.notifications);
      badgeRef.current = { ...badgeRef.current, ...cached };
    }
    // 2. Packing cache — compute pending count từ danh sách đã cache
    try {
      const pTs = Number(localStorage.getItem('easycabinet_packing_lists_ts') || 0);
      if (Date.now() - pTs <= BADGE_CACHE_MAX_AGE) {
        const raw = localStorage.getItem('easycabinet_packing_lists_cache');
        if (raw) {
          const lists = JSON.parse(raw);
          const pendingCount = lists.filter((p: any) => !p.isCompleted).length;
          if (pendingCount > 0) {
            setPackingPendingCount(pendingCount);
            badgeRef.current.packingPendingCount = pendingCount;
          }
        }
      }
    } catch {}
  }, []);

  // Khách: badge "Lên Hàng" = số phiếu lên hàng (xe) thuộc dự án của tài khoản,
  // giống đúng danh sách phiếu mà trang Lên Hàng hiển thị.
  useEffect(() => {
    if (!isGuest || guestProjectCodes.length === 0) {
      setPklPendingCount(0);
      badgeRef.current.pklPendingCount = 0;
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'loading'), orderBy('createdAt', 'desc')),
      (snap) => {
        const ds = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
        const dem = locPhieuLenHangTheoKhach(ds, guestProjectCodes).length;
        setPklPendingCount(dem);
        badgeRef.current.pklPendingCount = dem;
        flushBadgeCache();
      },
      (error) => console.warn('Lỗi đồng bộ loading (badge):', error)
    );
    return () => unsub();
  }, [isGuest, guestProjectCodes]);

  // Navigation states
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showExtraMenu, setShowExtraMenu] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGuestSettings, setShowGuestSettings] = useState(false);
  /** Menu chọn ngôn ngữ trên đầu trang mobile (bấm để mở, không dùng hover) */
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  // Set default language based on guest/user on first load
  useEffect(() => {
    const saved = localStorage.getItem('app_language');
    if (isGuest) {
      localStorage.removeItem('app_language');
      setLang('en');
    } else if (!saved) {
      setLang('vi');
    }
  }, [isGuest]);

  // UI Selection states for Bulk Edits
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedModuleIds, setSelectedModuleIds] = useState<string[]>([]);
  const [showBulkModal, setShowBulkModal] = useState(false);

  // Remount/reset state for tabs on re-click
  const [resetKeys, setResetKeys] = useState<{ [key in Tab]?: number }>({});
  const [pendingQCAction, setPendingQCAction] = useState<{ moduleId: string; stageId: string } | null>(null);
  const [headerContent, setHeaderContent] = useState<{
    backButton?: React.ReactNode;
    title?: React.ReactNode;
    actions?: React.ReactNode;
  } | null>(null);

  const handleTabClick = (tabId: Tab) => {
    if (tabId === ('printer-station' as any)) {
      window.open(`${window.location.pathname}?printer_station=true`, '_blank');
      return;
    }
    if (activeTab === tabId) {
      setResetKeys(prev => ({
        ...prev,
        [tabId]: (prev[tabId] || 0) + 1
      }));
      setSelectedProject(null);
      setSelectedPackingId(null);
      setSelectedOrderId(null);
    } else {
      setActiveTab(tabId);
      setSelectedProject(null);
    }
  };


  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.setItem('theme', 'light');
  }, []);

  // Lắng nghe sự kiện focus-packing-module từ QuickScannerScreen
  useEffect(() => {
    const handler = async (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail?.moduleName) return;
      try {
        const snap = await getDocs(collection(db, 'packing'));
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          const items = data.items || [];
          const found = items.some((i: any) =>
            (i.name || '').toLowerCase().includes(detail.moduleName.toLowerCase()) ||
            (i.id || '').toLowerCase().includes(detail.moduleName.toLowerCase())
          );
          if (found) {
            // Set cả 3 state cùng lúc để React render 1 lần
            moPackingRef.current = docSnap.id;
            setSelectedPackingId(docSnap.id);
            setFocusModuleName(detail.moduleName);
            setFocusInstanceIndex(detail.instanceIndex ?? null);
            setActiveTab('packing');
            return;
          }
        }
        alert('Không tìm thấy phiếu đóng gói chứa module này!');
      } catch (err) {
        console.error('Error finding packing list:', err);
      }
    };
    window.addEventListener('focus-packing-module', handler);
    return () => window.removeEventListener('focus-packing-module', handler);
  }, []);

  // Điều hướng nội bộ từ link trong chi tiết cấu kiện (phiếu đóng gói / phiếu lên hàng / dự án)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<AppNavTarget>).detail;
      if (!detail) return;
      if (detail.tab === 'packing') {
        if (!detail.packingListId) return;
        moPackingRef.current = detail.packingListId;
        setSelectedPackingId(detail.packingListId);
        setFocusModuleName(detail.moduleName ?? null);
        setFocusInstanceIndex(detail.instanceIndex ?? null);
        setActiveTab('packing');
        return;
      }
      if (detail.tab === 'loading') {
        if (!detail.pklId && !detail.pklCode) return;
        setSelectedLoadingPklId(detail.pklId || null);
        setSelectedLoadingPklCode(detail.pklId ? null : (detail.pklCode || null));
        setActiveTab('loading');
        return;
      }
      if (detail.tab === 'project') {
        const maDA = String(detail.projectCode || '').trim();
        if (!maDA) return;
        // Khách hàng xem ở tab Dự Án, nhân sự xem ở Lệnh Sản Xuất
        const tabDuAn = isGuest ? 'management' : 'production-orders';
        setActiveTab(tabDuAn as Tab);
        setSelectedProject(maDA);
        setOpenMenuGroups(g => (g.includes('production') ? g : [...g, 'production']));
        // Thêm bước history để Back / vuốt về mở lại đúng phiếu vừa xem
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('nav', tabDuAn);
          url.searchParams.set('duan', maDA);
          url.searchParams.delete('pkl');
          url.searchParams.delete('pklCode');
          dayUrl(`${url.pathname}${url.search}${url.hash}`);
        } catch { /* URL không hợp lệ — bỏ qua */ }
      }
    };
    window.addEventListener(APP_NAV_EVENT, handler as EventListener);
    return () => window.removeEventListener(APP_NAV_EVENT, handler as EventListener);
  }, [isGuest]);

  useEffect(() => {
    if (!user) return;
    // Các listener phụ (badge, thông báo, items...) được trì hoãn ~1.5s
    // để dành toàn bộ băng thông cho luồng load modules chính lúc khởi động.
    const unsubs: (() => void)[] = [];
    const deferTimer = setTimeout(() => {
      // Tải danh sách user 1 lần duy nhất để hạn chế quota Firestore reads
      getDocs(collection(db, 'users')).then((snapshot) => {
        setAllUsers(snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile)));
      }).catch((err) => {
        console.error("Error fetching users list:", err);
        handleFirestoreError(err, OperationType.LIST, 'users');
      });

      const qItems = query(collection(db, 'items'), orderBy('createdAt', 'desc'), limit(500));
      const unsubItems = onSnapshot(qItems, (snapshot) => {
        setItems(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StockItem)));
      }, (err) => {
        handleFirestoreError(err, OperationType.GET, 'items');
      });
      unsubs.push(unsubItems);

      const sixtyDaysAgo = new Date();
      sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

      const qQcTickets = query(
        collection(db, 'qc_tickets'),
        where('createdAt', '>=', sixtyDaysAgo)
      );
      const unsubQcTickets = onSnapshot(qQcTickets, (snapshot) => {
        const tickets = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setQcTickets(tickets);
        badgeRef.current.qcTickets = tickets;
        flushBadgeCache();
      }, (error) => {
        console.warn("Lỗi đồng bộ qc_tickets:", error);
      });
      unsubs.push(unsubQcTickets);

      const qPacking = query(collection(db, 'packing'), where('isCompleted', '==', false));
      const unsubPacking = onSnapshot(qPacking, (snapshot) => {
        const count = isGuest && guestProjectCount > 0
          ? guestProjectCount
          : snapshot.size;
        setPackingPendingCount(count);
        badgeRef.current.packingPendingCount = count;
        flushBadgeCache();
      }, (error) => {
        console.warn("Lỗi đồng bộ packing:", error);
      });
      unsubs.push(unsubPacking);

      const qShipping = query(
        collection(db, 'shipping_orders'),
        where('type', '==', 'ship')
      );
      const unsubShipping = onSnapshot(qShipping, (snapshot) => {
        const pendingCount = snapshot.docs.filter(d => d.data().status !== 'completed').length;
        setDeliveryShipPendingCount(pendingCount);
        badgeRef.current.deliveryShipPendingCount = pendingCount;
        flushBadgeCache();
      }, (error) => {
        console.warn("Lỗi đồng bộ shipping_orders:", error);
      });
      unsubs.push(unsubShipping);

      const qProposals = query(collection(db, 'export_proposals'), where('status', '==', 'pending'));
      const unsubProposals = onSnapshot(qProposals, (snapshot) => {
        setExportPendingCount(snapshot.size);
        badgeRef.current.exportPendingCount = snapshot.size;
        flushBadgeCache();
      }, (error) => {
        console.warn("Lỗi đồng bộ export_proposals:", error);
      });
      unsubs.push(unsubProposals);

      // Lắng nghe thông báo nghiệp vụ (giới hạn 150 thông báo mới nhất)
      const qNotif = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(150));
      const unsubNotif = onSnapshot(qNotif, (snapshot) => {
        const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as BusinessNotification));
        setNotifications(list);
        badgeRef.current.notifications = list;
        flushBadgeCache();
      }, (error) => {
        console.warn("Lỗi đồng bộ notifications:", error);
      });
      unsubs.push(unsubNotif);
    }, 1500);

    return () => {
      clearTimeout(deferTimer);
      unsubs.forEach(u => u());
    };
  }, [user]);

  // === projectConfigs: load modules on-demand ===
  const tabsWithoutModules: Tab[] = ['users'];

  // Bộ nhớ đệm cấu kiện trên máy (IndexedDB, lib/boNhoDemDuAn): mở app hiện ngay, tải mới ở nền
  const writeCache = ghiBoNhoDem;

  useEffect(() => {
    // Guest: chờ auth xác định guestProjectCodes xong mới load
    if (isGuest && guestProjectCodes.length === 0) {
      return;
    }

    if (modulesLoadedRef.current || tabsWithoutModules.includes(activeTab)) {
      if (modulesLoadedRef.current) {
        setIsSyncingData(false);
        setLoading(false);
      }
      return;
    }

    // ─── LUỒNG GUEST: load configs trước → hiện danh sách → load modules dần ───
    if (isGuest && guestProjectCodes.length > 0) {
      const loadGuest = async () => {
        modulesLoadedRef.current = true;
        try {
          const codes = guestProjectCodes.slice(0, 30);
          const configsSnap = await getDocs(
            query(collection(db, 'projectConfigs'), where('projectCode', 'in', codes))
          );
          if (configsSnap.empty) { setIsSyncingData(false); setLoading(false); return; }

          // Bước 1: Tạo placeholder từ configs — hiển thị danh sách ngay lập tức
          const placeholders: ProjectEntry[] = configsSnap.docs.map(configDoc => {
            const config = configDoc.data();
            return {
              id: `placeholder-${configDoc.id}`,
              configId: configDoc.id,
              projectName: config.projectName || '',
              projectCode: config.projectCode || '',
          customerCode: config.customerCode || '',
              projectOrder: config.projectOrder,
              cluster: '',
              moduleCode: '',
              quantity: 0,
              ownerId: '',
              createdAt: config.createdAt,
              isCompleted: config.isCompleted || false,
              completedAt: config.completedAt,
              glbUrl: config.glbUrl || '',
              glbUrls: Array.isArray(config.glbUrls) ? config.glbUrls : [],
              drawingUrl: config.drawingUrl || '',
              assemblyDrawingUrl: config.assemblyDrawingUrl || '',
            } as ProjectEntry;
          });

          setProjectEntries(placeholders);
          setProjectEntriesCache(placeholders);
          setIsSyncingData(false);
          setLoading(false);
          setIsBackgroundLoadingProjects(true);

          // Bước 2: Load modules từng project ở nền, cập nhật dần
          let currentEntries = [...placeholders];
          for (const configDoc of configsSnap.docs) {
            const config = configDoc.data();
            const configId = configDoc.id;
            try {
              const modulesSnap = await getDocs(collection(db, 'projectConfigs', configId, 'modules'));
              const moduleEntries: ProjectEntry[] = modulesSnap.docs.map(modDoc => ({
                ...modDoc.data(),
                id: modDoc.id,
                configId,
                projectName: config.projectName || '',
                projectCode: config.projectCode || '',
                customerCode: config.customerCode || '',
                projectOrder: config.projectOrder,
                glbUrl: config.glbUrl || '',
                glbUrls: Array.isArray(config.glbUrls) ? config.glbUrls : [],
                drawingUrl: config.drawingUrl || '',
                assemblyDrawingUrl: config.assemblyDrawingUrl || '',
                isCompleted: config.isCompleted || false,
                completedAt: config.completedAt,
              } as ProjectEntry));

              // Cập nhật: thay placeholder bằng modules thật
              currentEntries = [...currentEntries.filter(e => e.configId !== configId), ...moduleEntries];
              setProjectEntries(currentEntries);
              setProjectEntriesCache(currentEntries);
            } catch {
              // Load modules fail — giữ nguyên placeholder
            }
          }

          setIsBackgroundLoadingProjects(false);
        } catch (err) {
          console.error('[App] Guest load failed:', err);
          setIsSyncingData(false);
          setLoading(false);
        }
      };
      loadGuest();
      return;
    }

    // ─── LUỒNG USER: cache-first → background refresh ───
    const doLoad = async () => {
      modulesLoadedRef.current = true;

      // Tải danh sách dự án song song với lúc đọc bộ nhớ đệm
      const configsPromise = getDocs(collection(db, 'projectConfigs'));
      configsPromise.catch(() => { /* xử lý ở dưới */ });
      // Bước 1: Hiển thị từ cache ngay lập tức (nếu có)
      const cached = await docBoNhoDem();
      if (cached && cached.length > 0) {
        setProjectEntries(cached);
        setProjectEntriesCache(cached);
        setIsSyncingData(false);
        setLoading(false);
      }

      try {

        // Bước 2: Fetch fresh data từ Firestore
        // Chỉ tải configs trước — KHÔNG tải toàn bộ modules (kể cả modules của
        // projects hoàn tất) như trước đây. Modules của projects hoàn tất được load
        // on-demand khi người dùng mở project đó → giảm ~40% payload khởi động.
        const configsSnap = await configsPromise;
        if (configsSnap.empty) {
          // Không còn dự án nào trên máy chủ: phải dọn luôn cache cũ. Nếu chỉ bỏ qua,
          // máy đã từng mở app sẽ hiện mãi danh sách dự án cũ cho tới khi cache hết hạn.
          setProjectEntries([]);
          setProjectEntriesCache([]);
          xoaBoNhoDem();
          setIsSyncingData(false);
          setLoading(false);
          // Phải tắt cả vòng quay của nút quét QR, nếu không app trống thì nút quay mãi
          setIsBackgroundLoadingProjects(false);
          return;
        }

        // Build config lookup
        const configMap = new Map<string, any>();
        const activeConfigs: { doc: any; data: any }[] = [];
        const completedConfigs: { doc: any; data: any }[] = [];

        configsSnap.docs.forEach(configDoc => {
          const config = configDoc.data();
          configMap.set(configDoc.id, config);
          if (config.isCompleted) {
            completedConfigs.push({ doc: configDoc, data: config });
          } else {
            activeConfigs.push({ doc: configDoc, data: config });
          }
        });

        // Fetch modules cho ACTIVE projects — song song theo batch để tránh quá tải kết nối.
        // Không tải modules của projects hoàn tất (load on-demand khi mở project đó).
        const MODULE_BATCH_SIZE = 10;
        const allResults: { status: 'fulfilled'; value: ProjectEntry[] }[] = [];
        for (let i = 0; i < activeConfigs.length; i += MODULE_BATCH_SIZE) {
          const batch = activeConfigs.slice(i, i + MODULE_BATCH_SIZE);
          const batchResults = await Promise.allSettled(
            batch.map(async ({ doc: configDoc, data: config }) => {
              const configId = configDoc.id;
              const modulesSnap = await getDocs(collection(db, 'projectConfigs', configId, 'modules'));
              const mods = modulesSnap.docs.map(modDoc => ({
                ...modDoc.data(),
                id: modDoc.id,
                configId,
                projectName: config.projectName || '',
                projectCode: config.projectCode || '',
                customerCode: config.customerCode || '',
                projectOrder: config.projectOrder,
                // Ngày tạo dự án: mọi danh sách dự án trong app xếp theo mốc này
                projectCreatedAt: config.createdAt,
                glbUrl: config.glbUrl || '',
                glbUrls: Array.isArray(config.glbUrls) ? config.glbUrls : [],
                drawingUrl: config.drawingUrl || '',
                assemblyDrawingUrl: config.assemblyDrawingUrl || '',
                isCompleted: false,
              } as ProjectEntry));
              return mods.length > 0 ? mods : [taoBanGhiGiuCho(configId, config)];
            })
          );
          batchResults.forEach((r, idx) => {
            if (r.status === 'fulfilled') { allResults.push(r); return; }
            // Tải modules lỗi thì vẫn giữ bản ghi giữ chỗ, không làm mất dự án khỏi danh sách
            const { doc: configDoc, data: config } = batch[idx];
            allResults.push({ status: 'fulfilled', value: [taoBanGhiGiuCho(configDoc.id, config)] });
          });
        }
        const activeModules: ProjectEntry[] = allResults.flatMap(r => r.value);

        // Projects hoàn tất: tạo metadata placeholder
        const completedModules: ProjectEntry[] = completedConfigs.map(({ doc: configDoc, data: config }) => ({
          id: `completed-${configDoc.id}`,
          configId: configDoc.id,
          projectName: config.projectName || '',
          projectCode: config.projectCode || '',
          customerCode: config.customerCode || '',
          projectOrder: config.projectOrder,
          projectCreatedAt: config.createdAt,
          cluster: '',
          moduleCode: '',
          quantity: 0,
          ownerId: '',
          createdAt: config.createdAt,
          isCompleted: true,
          completedAt: config.completedAt,
          glbUrl: config.glbUrl || '',
          glbUrls: Array.isArray(config.glbUrls) ? config.glbUrls : [],
          drawingUrl: config.drawingUrl || '',
          assemblyDrawingUrl: config.assemblyDrawingUrl || '',
        } as ProjectEntry));

        const allModules = [...activeModules, ...completedModules];
        setProjectEntries(allModules);
        setProjectEntriesCache(allModules);
        writeCache(allModules);
        setIsSyncingData(false);
        setLoading(false);

        // Projects hoàn tất: giữ placeholder (metadata từ configs) — không tải modules ngay.
        // Modules thật được load on-demand khi người dùng mở project hoàn tất
        // (xem effect `On-demand: load modules của project hoàn tất` phía dưới).
        setIsBackgroundLoadingProjects(false);
      } catch (err) {
        console.error('[App] Failed to load modules:', err);
        // Lỗi tải thì vẫn tắt mọi trạng thái chờ, kể cả nút quét QR,
        // để người dùng thao tác tiếp thay vì kẹt ở vòng quay
        setIsSyncingData(false);
        setLoading(false);
        setIsBackgroundLoadingProjects(false);
      }
    };
    doLoad();
  }, [activeTab, isGuest, guestProjectCodes]);

  // === On-demand: load modules của project hoàn tất khi người dùng mở nó ===
  const loadCompletedProject = useCallback(async (configId: string, fallback: ProjectEntry) => {
    if (completedModulesLoadedRef.current.has(configId)) return;
    completedModulesLoadedRef.current.add(configId);
    try {
      const modulesSnap = await getDocs(collection(db, 'projectConfigs', configId, 'modules'));
      const moduleEntries: ProjectEntry[] = modulesSnap.docs.map(modDoc => ({
        ...modDoc.data(),
        id: modDoc.id,
        configId,
        projectName: fallback.projectName || '',
        projectCode: fallback.projectCode || '',
        customerCode: (fallback as any).customerCode || '',
        projectOrder: fallback.projectOrder,
        // Giữ ngày tạo dự án từ bản ghi giữ chỗ (projectConfigs.createdAt) — thiếu trường này dự án cũ bị coi là mới và mất khỏi nhóm dự án cũ
        projectCreatedAt: (fallback as any).projectCreatedAt ?? (fallback as any).createdAt,
        glbUrl: fallback.glbUrl || '',
        glbUrls: Array.isArray(fallback.glbUrls) ? fallback.glbUrls : [],
        drawingUrl: fallback.drawingUrl || '',
        assemblyDrawingUrl: fallback.assemblyDrawingUrl || '',
        isCompleted: true,
        completedAt: fallback.completedAt,
      } as ProjectEntry));

      if (moduleEntries.length === 0) return;

      // Functional updater — tránh ghi đè state mới hơn khi có fetch khác xen vào
      setProjectEntries(prev => {
        const merged = [...prev.filter(e => e.id !== `completed-${configId}`), ...moduleEntries];
        writeCache(merged);
        setProjectEntriesCache(merged);
        return merged;
      });
    } catch (err) {
      console.warn('[App] On-demand load completed project modules failed:', err);
      completedModulesLoadedRef.current.delete(configId); // cho phép thử lại lần sau
    }
  }, []);

  // Dùng chung cho các screen (Management, Packing, ...) khi user mở project hoàn tất
  const handleOpenCompletedProject = useCallback((projectCode: string) => {
    const placeholder = projectEntries.find(
      e => e.isCompleted && e.projectCode === projectCode && e.id.startsWith('completed-')
    );
    if (placeholder?.configId) {
      loadCompletedProject(placeholder.configId, placeholder);
    }
  }, [projectEntries, loadCompletedProject]);

  // App-level: mở project hoàn tất từ tab Dự Án (Management)
  useEffect(() => {
    if (selectedProject) {
      handleOpenCompletedProject(selectedProject);
    }
  }, [selectedProject, handleOpenCompletedProject]);

  // Dự án vừa khai báo chưa có cấu kiện nào sẽ không sinh ra bản ghi nào,
  // nên phải tạo một bản ghi giữ chỗ thì mới hiện được trong Danh Sách Dự Án.
  const taoBanGhiGiuCho = useCallback((configId: string, config: any): ProjectEntry => ({
    id: `empty-${configId}`,
    configId,
    projectName: config.projectName || '',
    projectCode: config.projectCode || '',
    customerCode: config.customerCode || '',
    projectOrder: config.projectOrder,
    projectCreatedAt: config.createdAt,
    cluster: '',
    moduleCode: '',
    quantity: 0,
    ownerId: '',
    createdAt: config.createdAt,
    isCompleted: false,
    glbUrl: config.glbUrl || '',
    glbUrls: Array.isArray(config.glbUrls) ? config.glbUrls : [],
    drawingUrl: config.drawingUrl || '',
    assemblyDrawingUrl: config.assemblyDrawingUrl || '',
  } as ProjectEntry), []);

  // === Real-time sync: onSnapshot projectConfigs ===
  const skipInitialSnapshotRef = useRef(true);
  const pendingConfigUpdatesRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // Bản mới nhất của projectEntries để callback onSnapshot đọc được (effect không phụ thuộc projectEntries)
  const projectEntriesRef = useRef<ProjectEntry[]>([]);
  useEffect(() => {
    projectEntriesRef.current = projectEntries;
  }, [projectEntries]);

  useEffect(() => {
    // Guest: chỉ listen thay đổi cho projects của mình
    const configsRef = (isGuest && guestProjectCodes.length > 0)
      ? query(collection(db, 'projectConfigs'), where('projectCode', 'in', guestProjectCodes.slice(0, 30)))
      : collection(db, 'projectConfigs');

    const unsubscribe = onSnapshot(
      configsRef,
      (snapshot) => {
        // Skip initial snapshot — đã load bằng getDocs ở trên
        if (skipInitialSnapshotRef.current) {
          skipInitialSnapshotRef.current = false;
          return;
        }

        snapshot.docChanges().forEach((change) => {
          const configId = change.doc.id;

          // Dự án bị xoá: gỡ toàn bộ cấu kiện của nó khỏi state,
          // nếu không hàng vẫn nằm trên bảng cho tới khi tải lại trang
          if (change.type === 'removed') {
            const pending = pendingConfigUpdatesRef.current.get(configId);
            if (pending) {
              clearTimeout(pending);
              pendingConfigUpdatesRef.current.delete(configId);
            }
            setProjectEntries(prev => {
              const filtered = prev.filter(
                e => e.configId !== configId && e.id !== `completed-${configId}`
              );
              writeCache(filtered);
              return filtered;
            });
            return;
          }

          // 'added' để dự án vừa tạo hiện ngay, không phải F5
          if (change.type !== 'modified' && change.type !== 'added') return;

          const configData = change.doc.data();
          const laDuAnHoanTat = !!configData.isCompleted;

          // Dự án hoàn tất: modules chỉ tải on-demand. Chỉ tải lại khi dự án đang mở
          // (đã có modules thật trong state) — ví dụ vừa lưu góc camera / chỉnh tên module.
          if (laDuAnHoanTat) {
            const dangMo = completedModulesLoadedRef.current.has(configId) ||
              projectEntriesRef.current.some(
                e => e.configId === configId &&
                  !e.id.startsWith('completed-') &&
                  !e.id.startsWith('placeholder-') &&
                  !e.id.startsWith('empty-')
              );
            if (!dangMo) return;
          }

          // Debounce 300ms — gộp nhiều thay đổi liên tiếp
          const existing = pendingConfigUpdatesRef.current.get(configId);
          if (existing) clearTimeout(existing);

          pendingConfigUpdatesRef.current.set(configId, setTimeout(async () => {
            pendingConfigUpdatesRef.current.delete(configId);
            try {
              const modulesSnap = await getDocs(
                collection(db, 'projectConfigs', configId, 'modules')
              );
              const modules = modulesSnap.docs.map(modDoc => ({
                ...modDoc.data(),
                id: modDoc.id,
                configId,
                projectName: configData.projectName || '',
                projectCode: configData.projectCode || '',
                customerCode: configData.customerCode || '',
                projectOrder: configData.projectOrder,
                projectCreatedAt: configData.createdAt,
                glbUrl: configData.glbUrl || '',
                glbUrls: Array.isArray(configData.glbUrls) ? configData.glbUrls : [],
                drawingUrl: configData.drawingUrl || '',
                assemblyDrawingUrl: configData.assemblyDrawingUrl || '',
                isCompleted: laDuAnHoanTat,
                completedAt: laDuAnHoanTat ? configData.completedAt : undefined,
              } as ProjectEntry));
              const ketQua = modules.length > 0 ? modules : [taoBanGhiGiuCho(configId, configData)];

              setProjectEntries(prev => {
                const filtered = prev.filter(e => e.configId !== configId && e.id !== `completed-${configId}`);
                const merged = [...filtered, ...ketQua];
                writeCache(merged);
                setProjectEntriesCache(merged);
                return merged;
              });
            } catch (err) {
              console.warn('[App] Real-time sync failed for config:', configId, err);
            }
          }, 300));
        });
      },
      (error) => {
        console.warn('[App] projectConfigs onSnapshot error:', error);
      }
    );

    return () => unsubscribe();
  }, [isGuest, guestProjectCodes]);

  // Danh sách projects đang hoạt động (loại bỏ projects hoàn tất) cho các screen xử lý data
  const activeProjectEntries = useMemo(() => {
    let entries = projectEntries.filter(pe => !pe.isCompleted);
    // Guest: chỉ xem projects được giao
    if (isGuest && guestProjectCodes.length > 0) {
      entries = entries.filter(pe => guestProjectCodes.includes(pe.projectCode));
    }
    return entries;
  }, [projectEntries, isGuest, guestProjectCodes]);

  // Guest: filter projectEntries theo projectCodes
  const filteredProjectEntries = useMemo(() => {
    // Công trường: chỉ dự án trong tài khoản (chưa giao dự án nào → danh sách rỗng)
    if (laCongTruong) {
      return projectEntries.filter(pe => guestProjectCodes.includes(pe.projectCode));
    }
    if (isGuest && guestProjectCodes.length > 0) {
      return projectEntries.filter(pe => guestProjectCodes.includes(pe.projectCode));
    }
    return projectEntries;
  }, [projectEntries, isGuest, guestProjectCodes, laCongTruong]);
  /** Cấu kiện giao xưởng đối tác (con đi theo mẹ) — màn Quản lý sản xuất xưởng đối tác */
  const ckXuongDoiTac = useMemo(() => {
    const me = new Set(filteredProjectEntries.filter(laCKDoiTac).map(e => e.id));
    return filteredProjectEntries.filter(e => me.has(e.id) || (!!e.parentId && me.has(e.parentId)));
  }, [filteredProjectEntries]);
  /** Dự án sản xuất / lệnh sản xuất: tách các module phân loại Xưởng đối tác sang màn Quản lý sản xuất xưởng đối tác */
  const entriesSanXuat = useMemo(() => {
    const xdt = new Set(filteredProjectEntries.filter(laPhanLoaiXDT).map(e => e.id));
    if (xdt.size === 0) return filteredProjectEntries;
    return filteredProjectEntries.filter(e => !laPhanLoaiXDT(e) && !(!!e.parentId && xdt.has(e.parentId)));
  }, [filteredProjectEntries]);

  // Cập nhật trạng thái hoạt động định kỳ của người dùng để hiển thị online/offline
  useEffect(() => {
    // Guest (anonymous) không có doc trong users/{uid} → bỏ qua để tránh lỗi permission
    if (!user || isGuest) return;

    const updateUserActiveStatus = async () => {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          lastActive: new Date()
        });
      } catch (e) {
        console.warn("Lỗi cập nhật trạng thái hoạt động:", e);
      }
    };

    // Cập nhật ngay khi mở app
    updateUserActiveStatus();

    // Cập nhật mỗi 60 giây một lần để đảm bảo báo hiệu online trung thực
    const intervalRef = setInterval(updateUserActiveStatus, 60000);

    return () => clearInterval(intervalRef);
  }, [user, isGuest]);

  // Bộ lọc thông báo của riêng tôi
  const myNotifications = notifications.filter(n => {
    if (!user) return false;
    // Bỏ thông báo của màn Trao đổi (chat) do app khác ghi vào cùng Firestore: bản này không có màn
    // "exchange" nên bấm vào không mở được, và nội dung chỉ là "X đã nhắc đến bạn".
    const laChat = n.type === 'mention' || n.type === 'private_chat' || String(n.linkTo || '').startsWith('exchange');
    if (laChat) return false;
    const matchUser = n.targetUsers && n.targetUsers.includes(user.uid);
    const matchRole = n.targetRoles && (
      roles.some(r => n.targetRoles!.includes(r)) ||
      n.targetRoles.includes(userProfile?.chuc_danh || '')
    );
    const isGeneral = (!n.targetUsers || n.targetUsers.length === 0) && (!n.targetRoles || n.targetRoles.length === 0);
    return matchUser || matchRole || isGeneral;
  });

  const unreadNotifications = myNotifications.filter(n => !n.readBy || !n.readBy.includes(user?.uid || ''));

  // Bộ đếm thông báo chưa đọc
  useEffect(() => {
    if (!user) return;
    const count = unreadNotifications.length;
    if (unreadNotificationCount !== count) {
      setUnreadNotificationCount(count);
    }
  }, [notifications, user, userProfile, unreadNotificationCount, unreadNotifications.length]);

  // Yêu cầu quyền Notification của trình duyệt để có thể hiển thị thông báo nổi bất cứ lúc nào
  useEffect(() => {
    if (!user) return;
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, [user]);

  // Lắng nghe thông báo mới để gửi thông báo nổi trực tiếp trên PC/Mobile
  const lastNotifCountRef = useRef<number>(-1);
  useEffect(() => {
    if (!user || myNotifications.length === 0) return;

    // Khởi tạo số lượng ban đầu lần đầu load để tránh đẩy thông báo dồn dập của quá khứ
    if (lastNotifCountRef.current === -1) {
      lastNotifCountRef.current = myNotifications.length;
      return;
    }

    if (myNotifications.length > lastNotifCountRef.current) {
      const latestNotif = myNotifications[0]; // thông báo mới nhất do orderBy desc

      if ('Notification' in window && Notification.permission === 'granted') {
        const notif = new Notification(latestNotif.title, {
          body: latestNotif.content,
          icon: 'https://res.cloudinary.com/dj7w4kp5m/image/upload/v1782285783/logo_app_va9ksb.png',
        });
        notif.onclick = () => {
          window.focus();
        };
      }
    }
    lastNotifCountRef.current = myNotifications.length;
  }, [myNotifications, user]);

  const qcPendingCount = useMemo(() => {
    const STAGES = [
      { id: 'white', field: 'qcWhite' },
      { id: 'paint', field: 'qcPaint' },
      { id: 'finish', field: 'qcFinish' },
      { id: 'pack', field: 'qcPack' },
    ] as const;

    // Build Map for O(1) lookup thay vì .find() O(N)
    const moduleMap = new Map<string, ProjectEntry>();
    projectEntries.forEach(pe => {
      moduleMap.set(pe.id, pe);
      if (pe.moduleCode) moduleMap.set(pe.moduleCode, pe);
    });

    let pendingCount = 0;

    qcTickets.forEach(ticket => {
      const stage = STAGES.find(s => s.id === ticket.stage);
      if (!stage) return;

      const seenIds = new Set<string>();
      const resolvedModules: any[] = [];

      (ticket.modules || []).forEach((m: any) => {
        if (!m?.id || seenIds.has(m.id)) return;
        seenIds.add(m.id);

        const projectModule = moduleMap.get(m.id) || moduleMap.get(m.moduleCode);
        if (!projectModule) return;

        const qcAgg = getModuleQcAggregate(projectModule, stage.id as any);
        const currentRealStatus = qcAgg?.status || 'pending';

        resolvedModules.push({
          ...m,
          status: currentRealStatus,
          quantity: projectModule.quantity || m.quantity || 1,
          passedQty: currentRealStatus === 'pass' ? (projectModule.quantity || 1) : (m.passedQty || 0),
        });
      });

      if (resolvedModules.length === 0) return;

      const totalModules = resolvedModules.reduce((sum: number, m: any) => sum + (m.quantity || 1), 0);
      const passModules = resolvedModules.reduce((sum: number, m: any) => {
        if (m.status === 'pass') return sum + (m.quantity || 1);
        return sum + (m.passedQty || 0);
      }, 0);
      const failModules = resolvedModules.filter((m: any) => m.status === 'fail').reduce((sum: number, m: any) => sum + (m.quantity || 1), 0);
      const inspectedCount = passModules + failModules;

      const hasPendingModules = resolvedModules.some((m: any) => m.status === 'pending' || m.status === 'none');
      const isTicketCompleted = ticket.status === 'completed' || (!hasPendingModules && inspectedCount === totalModules);

      if (!isTicketCompleted) {
        pendingCount++;
      }
    });

    return pendingCount;
  }, [qcTickets, projectEntries]);

  // ── Đường dẫn cứng: giữ trang/chi tiết đang mở trên URL để F5, copy link và
  // back/forward đều mở lại đúng nội dung (đối chiếu bản 1116) ──
  // Đổi màn → thêm một bước lịch sử (nút Quay lại / Back / vuốt lùi về được màn trước).
  // Lần đầu mở app chỉ ghi lại URL; Back/Forward thì URL đã đúng sẵn nên không thêm bước.
  const navDaGhiRef = useRef(false);
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('nav') !== (activeTab as string)) {
        const daCo = url.searchParams.has('nav');
        url.searchParams.set('nav', activeTab as string);
        const moi = `${url.pathname}${url.search}${url.hash}`;
        if (navDaGhiRef.current && daCo) dayUrl(moi); else thayUrl(moi);
      }
    } catch { /* URL không hợp lệ — bỏ qua */ }
    navDaGhiRef.current = true;
  }, [activeTab]);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const dangMo = selectedProject || null;
      if ((url.searchParams.get('duan') || null) !== dangMo) {
        if (dangMo) url.searchParams.set('duan', dangMo);
        else url.searchParams.delete('duan');
        thayUrl(`${url.pathname}${url.search}${url.hash}`);
      }
    } catch { /* URL không hợp lệ — bỏ qua */ }
  }, [selectedProject]);

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const dangMo = selectedOrderId || null;
      if ((url.searchParams.get('orderId') || null) !== dangMo) {
        if (dangMo) url.searchParams.set('orderId', dangMo);
        else url.searchParams.delete('orderId');
        thayUrl(`${url.pathname}${url.search}${url.hash}`);
      }
    } catch { /* URL không hợp lệ — bỏ qua */ }
  }, [selectedOrderId]);

  // Phiếu lên hàng: mở phiếu mới thì thêm bước history để Back/vuốt về mở lại danh sách
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const id = selectedLoadingPklId || null;
      const code = id ? null : (selectedLoadingPklCode || null);
      if ((url.searchParams.get('pkl') || null) !== id || (url.searchParams.get('pklCode') || null) !== code) {
        const truocDo = pklUrlPrevRef.current;
        pklUrlPrevRef.current = id;
        if (id) url.searchParams.set('pkl', id); else url.searchParams.delete('pkl');
        if (code) url.searchParams.set('pklCode', code); else url.searchParams.delete('pklCode');
        if (!truocDo && id) dayUrl(`${url.pathname}${url.search}${url.hash}`);
        else thayUrl(`${url.pathname}${url.search}${url.hash}`);
      }
    } catch { /* URL không hợp lệ — bỏ qua */ }
  }, [selectedLoadingPklId, selectedLoadingPklCode]);

  // Back/forward của trình duyệt → mở lại đúng trang, đúng dự án, đúng phiếu
  useEffect(() => {
    const onPop = () => {
      setActiveTab(docNavTuUrl() || 'stats');
      setSelectedProject(docDuAnTuUrl());
      const pkl = docPklTuUrl();
      setSelectedLoadingPklId(pkl.id);
      setSelectedLoadingPklCode(pkl.code);
      setSelectedOrderId(docOrderIdTuUrl());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Phím ESC: đóng cửa sổ trên cùng, không có cửa sổ thì quay lại màn trước (lib/thoatVaLui)
  useEffect(() => ganPhimEsc(), []);
  // Nút Quay lại chung: sáng khi màn đang xem có nút lùi hoặc còn bước lịch sử trong app
  const [coTheLui, setCoTheLui] = useState(false);
  useEffect(() => {
    let hen: ReturnType<typeof setTimeout> | null = null;
    const tinh = () => { if (hen) return; hen = setTimeout(() => { hen = null; setCoTheLui(luiDuoc()); }, 250); };
    tinh();
    const bo = theoDoiLichSu(tinh);
    const quan = new MutationObserver(tinh);
    const gan = () => ['app-header', 'app-content'].forEach(id => {
      const el = document.getElementById(id);
      if (el) quan.observe(el, { childList: true, subtree: true });
    });
    gan();
    const lai = setTimeout(gan, 1500); // vùng nội dung có thể dựng sau lần render đầu
    return () => { bo(); quan.disconnect(); clearTimeout(lai); if (hen) clearTimeout(hen); };
  }, [user]);

  useEffect(() => {
    setIsSelectMode(false);
    setSelectedModuleIds([]);
    // Vừa mở một phiếu đóng gói từ chi tiết cấu kiện → giữ phiếu đó, không xoá
    if (moPackingRef.current) {
      const canMo = moPackingRef.current;
      moPackingRef.current = null;
      setSelectedPackingId(canMo);
    } else {
      setSelectedPackingId(null);
    }
    if (activeTab !== 'delivery') {
      setSelectedOrderId(null);
    }
  }, [selectedProject, activeTab]);


  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('printer_station') === 'true') {
      setActiveTab('printer-station' as any);
    }
  }, []);

  // Màn khác mở một màn kèm tham số (Hướng dẫn quy trình, thông báo → form gia công ngoài…)
  useEffect(() => {
    const nghe = (e: Event) => {
      const linkTo = String((e as CustomEvent).detail || '');
      const [man, chuoi = ''] = linkTo.split('?');
      if (!man) return;
      const qs = new URLSearchParams(chuoi);
      qs.forEach((v, k) => writeUrlParam(k, v));
      setActiveTab(man as Tab);
      guiLienKet(man, Object.fromEntries(qs));
    };
    window.addEventListener(SU_KIEN_MO_MAN, nghe);
    return () => window.removeEventListener(SU_KIEN_MO_MAN, nghe);
  }, []);

  const menuItems = useMemo(() => [
    { id: 'my-tasks', labelKey: 'Công Việc Của Tôi', icon: <ClipboardList size={20} />, color: 'bg-indigo-600', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'stats', labelKey: 'Thống Kê', icon: <BarChart3 size={20} />, color: 'bg-indigo-600', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'planning', labelKey: 'Kế Hoạch', icon: <ListTodo size={20} />, color: 'bg-emerald-600', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'management', labelKey: 'Dự Án', icon: <Layers size={20} />, color: 'bg-blue-500', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'production-orders', labelKey: 'Lệnh Sản Xuất', icon: <Factory size={20} />, color: 'bg-blue-500', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'delivery', labelKey: 'Giao Nhận Chuyển Bước', icon: <Truck size={20} />, color: 'bg-amber-500', roles: ['admin', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'qc', labelKey: 'Kiểm Hàng', icon: <ClipboardCheck size={20} />, color: 'bg-indigo-600', roles: ['admin', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'qc-kpi', labelKey: 'KPI Chất Lượng', icon: <Gauge size={20} />, color: 'bg-indigo-600', roles: ['admin', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'scanner', labelKey: 'Quét QR', icon: <ScanQrCode size={20} />, color: 'bg-cyan-500', mobileOnly: true, roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'packing', labelKey: 'Đóng Gói', icon: <Package size={20} />, color: 'bg-purple-500', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'loading', labelKey: 'Lên Hàng', icon: <Truck size={20} />, color: 'bg-purple-500', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'inventory', labelKey: 'Kho Hàng', icon: <Boxes size={20} />, color: 'bg-orange-500', roles: ['admin', 'mod_x2'] },
    { id: 'outsourcing', labelKey: 'Đề Nghị Vật Tư - Gia Công Ngoài', icon: <Factory size={20} />, color: 'bg-violet-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'outsourcing-contracts', labelKey: 'Hợp Đồng Gia Công', icon: <FileSignature size={20} />, color: 'bg-violet-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'partner-orders', labelKey: 'Đơn Hàng Xưởng Đối Tác', icon: <Truck size={20} />, color: 'bg-lime-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'partner-production', labelKey: 'Quản Lý Sản Xuất Xưởng Đối Tác', icon: <Factory size={20} />, color: 'bg-lime-600', roles: ['admin', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'partner-factories', labelKey: 'Danh Mục Xưởng Đối Tác', icon: <Building2 size={20} />, color: 'bg-lime-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'users', labelKey: 'Nhân Sự', icon: <Users size={20} />, color: 'bg-red-500', roles: ['admin'] },
    { id: 'customers', labelKey: 'Tài Khoản', icon: <Users size={20} />, color: 'bg-cyan-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'project-registry', labelKey: 'Dự Án', icon: <FolderKanban size={20} />, color: 'bg-blue-500', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'construction-scope', labelKey: 'Scope Thi Công', icon: <HardHat size={20} />, color: 'bg-amber-500', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'construction-log', labelKey: 'Nhật Ký Thi Công', icon: <NotebookPen size={20} />, color: 'bg-amber-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'construction-progress', labelKey: 'Tiến Độ Thi Công', icon: <Activity size={20} />, color: 'bg-amber-700', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'site-receipt', labelKey: 'Giao Nhận Công Trường', icon: <Truck size={20} />, color: 'bg-amber-800', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'quality-dossier', labelKey: 'Hồ Sơ Chất Lượng', icon: <ShieldCheck size={20} />, color: 'bg-emerald-700', roles: ['admin', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'finance-transactions', labelKey: 'Sổ Thu Chi', icon: <Receipt size={20} />, color: 'bg-emerald-600', roles: ['admin', 'mod_x2'] },
    { id: 'finance-receipts', labelKey: 'Thu Theo Hợp Đồng', icon: <ArrowDownLeft size={20} />, color: 'bg-emerald-600', roles: ['admin', 'mod_x2'] },
    { id: 'finance-payments', labelKey: 'Chi Theo Hợp Đồng', icon: <ArrowUpRight size={20} />, color: 'bg-rose-600', roles: ['admin', 'mod_x2'] },
    { id: 'finance-loans', labelKey: 'Khoản Vay', icon: <Landmark size={20} />, color: 'bg-indigo-600', roles: ['admin', 'mod_x2'] },
    { id: 'cash-flow', labelKey: 'Dòng Tiền', icon: <TrendingUp size={20} />, color: 'bg-sky-600', roles: ['admin', 'mod_x2'] },
    { id: 'budget', labelKey: 'Quản Lý Ngân Sách', icon: <Target size={20} />, color: 'bg-violet-600', roles: ['admin', 'mod_x2'] },
    { id: 'financial-report', labelKey: 'Báo Cáo Tài Chính', icon: <BarChart3 size={20} />, color: 'bg-indigo-600', roles: ['admin', 'mod_x2'] },
    { id: 'personal-requests', labelKey: 'Tạm Ứng · Thanh Toán · Giải Chi · Hoàn Ứng', icon: <HandCoins size={20} />, color: 'bg-indigo-600', roles: ['admin', 'mod_x2'] },
    { id: 'finance-export', labelKey: 'Xuất Excel Tổng Hợp', icon: <FileSpreadsheet size={20} />, color: 'bg-emerald-600', roles: ['admin', 'mod_x2'] },
    { id: 'supply-export', labelKey: 'Xuất Excel Tổng Hợp', icon: <FileSpreadsheet size={20} />, color: 'bg-emerald-600', roles: ['admin', 'mod_x2'] },
    { id: 'printer-station', labelKey: 'Trạm In', icon: <Printer size={20} />, color: 'bg-emerald-500', roles: ['admin'] },

    // ── Phân hệ Chuỗi cung ứng ──
    { id: 'supply-request', labelKey: 'Đề Nghị Vật Tư', icon: <Link2 size={20} />, color: 'bg-sky-600', roles: ['admin', 'mod_x1', 'mod_x2'] },
    { id: 'purchase-request', labelKey: 'Đề Nghị Mua Hàng', icon: <ShoppingCart size={20} />, color: 'bg-sky-600', roles: ['admin', 'mod_x2'] },
    { id: 'supplier-orders', labelKey: 'Đơn Đặt Hàng NCC', icon: <Truck size={20} />, color: 'bg-cyan-600', roles: ['admin', 'mod_x2'] },
    { id: 'contracts-supplier', labelKey: 'Hợp Đồng NCC', icon: <FileSignature size={20} />, color: 'bg-cyan-600', roles: ['admin', 'mod_x2'] },
    { id: 'payment', labelKey: 'Thanh Toán', icon: <Wallet size={20} />, color: 'bg-teal-600', roles: ['admin'] },
    { id: 'goods-receipt', labelKey: 'Giao Nhận Hàng Hoá', icon: <Truck size={20} />, color: 'bg-sky-600', roles: ['admin', 'mod_x2'] },

    // ── Phân hệ quản trị doanh nghiệp ──
    { id: 'engineering', labelKey: 'Quản Lý Kỹ Thuật', icon: <Ruler size={20} />, color: 'bg-violet-600', roles: ['admin', 'mod_x1'] },
    { id: 'hr-employees', labelKey: 'Hồ Sơ Nhân Viên', icon: <Users size={20} />, color: 'bg-rose-500', roles: ['admin'] },
    { id: 'hr-attendance', labelKey: 'Chấm Công & Nghỉ Phép', icon: <CalendarCheck size={20} />, color: 'bg-rose-500', roles: ['admin'] },
    { id: 'hr-business-trip', labelKey: 'Đề Nghị Công Tác', icon: <Briefcase size={20} />, color: 'bg-rose-500', roles: ['admin', 'mod_x2'] },
    { id: 'hr-payroll', labelKey: 'Bảng Lương', icon: <Wallet size={20} />, color: 'bg-rose-500', roles: ['admin'] },
    { id: 'hr-office', labelKey: 'Hành Chính Văn Phòng', icon: <Building2 size={20} />, color: 'bg-rose-500', roles: ['admin'] },
    { id: 'hr-catalog', labelKey: 'Danh Mục Tổ Chức', icon: <FolderTree size={20} />, color: 'bg-rose-500', roles: ['admin'] },
    { id: 'sales', labelKey: 'Tổng Quan Kinh Doanh', icon: <BarChart3 size={20} />, color: 'bg-amber-600', roles: ['admin'] },
    { id: 'crm-customers', labelKey: 'Dữ Liệu Khách Hàng', icon: <Contact size={20} />, color: 'bg-amber-600', roles: ['admin', 'mod_x2'] },
    { id: 'contracts-customer', labelKey: 'Hợp Đồng Khách Hàng', icon: <FileSignature size={20} />, color: 'bg-amber-600', roles: ['admin', 'mod_x2'] },

    // ── Quản trị hệ thống: dữ liệu nền ──
    { id: 'materials-catalog', labelKey: 'Danh Mục Vật Tư', icon: <Database size={20} />, color: 'bg-orange-500', roles: ['admin', 'mod_x2'] },
    { id: 'suppliers', labelKey: 'Nhà Cung Cấp', icon: <Building2 size={20} />, color: 'bg-cyan-600', roles: ['admin', 'mod_x2'] },
    { id: 'data-integrity', labelKey: 'Kiểm Tra Đồng Bộ', icon: <ShieldCheck size={20} />, color: 'bg-slate-600', roles: ['admin'] },
    { id: 'process-guide', labelKey: 'Hướng Dẫn Quy Trình', icon: <Workflow size={20} />, color: 'bg-indigo-600', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
    { id: 'data-translation', labelKey: 'Bản Dịch Dữ Liệu', icon: <Languages size={20} />, color: 'bg-indigo-600', roles: ['admin'] },
    { id: 'loc-hang', labelKey: 'Lọc Hàng', icon: <SlidersHorizontal size={20} />, color: 'bg-indigo-600', roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'] },
  ], []);

  // Nhóm menu: gom các tab cùng thuộc luồng sản xuất vào một mục cha có thể thu/mở.
  // Muốn thêm nhóm mới thì thêm phần tử vào mảng này, không cần sửa phần render.
  // Cấu hình các phân hệ mới. Tất cả dùng chung bộ dữ liệu nền, liên kết qua Mã Dự Án.
  const scaffoldModules = useMemo(() => ({
    hr: {
      title: 'Quản Lý Hành Chính Nhân Sự',
      subtitle: 'Hồ sơ nhân sự, chấm công và năng suất theo tổ sản xuất',
      icon: Briefcase,
      features: [
        'Hồ sơ nhân sự, hợp đồng, bằng cấp và lịch sử công tác',
        'Chấm công, tăng ca, nghỉ phép theo tổ',
        'Gắn năng suất QC và sản lượng đóng gói vào đánh giá nhân sự',
        'Bảng lương theo sản phẩm hoặc theo công',
      ],
      sharedData: ['projects'] as const,
    },
    sales: {
      title: 'Quản Lý Kinh Doanh',
      subtitle: 'Báo giá, hợp đồng và doanh thu theo dự án',
      icon: BarChart3,
      features: [
        'Lập báo giá từ BOQ, tự tính giá vốn theo BOM',
        'Quản lý hợp đồng, phụ lục và tiến độ thanh toán của khách',
        'Theo dõi doanh thu, giá vốn và lợi nhuận theo từng Mã Dự Án',
        'Chuyển hợp đồng đã ký thành dự án sản xuất',
      ],
      sharedData: ['projects', 'boq', 'bom'] as const,
    },
  }), []);

  // Dữ liệu dùng chung truyền sang phân hệ Quản Lý Kỹ Thuật.
  // Mã dự án và mã vật tư lấy từ hệ thống, module không tự tạo bộ mã riêng.
  /**
   * Phân hệ Kỹ thuật không khai báo dự án riêng: thông tin và hồ sơ đọc từ
   * Quản Lý Dự Án — khâu trước nó. Kỹ thuật không đọc ngược từ đơn hàng sản xuất,
   * vì đơn hàng nằm sau và chính nó mới là bên nhận dữ liệu sản xuất của kỹ thuật.
   */
  const duAnKhaiBao = useDuAnKhaiBao();
  const engineeringProjects = useMemo(() => duAnKhaiBao.map(d => ({
    code: d.code,
    name: d.name,
    customerName: d.customerName,
    customerCode: d.customerCode,
    isCompleted: d.isCompleted,
    leader: '',
    // Ngày kết thúc dự kiến trong hợp đồng là mốc kỹ thuật phải phát hành hồ sơ
    deadline: d.ngayKetThuc,
    createdAt: d.ngayBatDau,
    // Không truyền giá trị hợp đồng và giá trị BOQ sang phân hệ khác:
    // giá trị dự án chỉ hiện trong menu Quản Lý Dự Án
    duAn: {
      diaDiem: d.diaDiem,
      ngayBatDau: d.ngayBatDau,
      ngayKetThuc: d.ngayKetThuc,
      wbsChotLuc: d.wbsChotLuc,
      wbsChotBoi: d.wbsChotBoi,
      soBOQ: d.soBOQ,
      soMoc: d.soMoc,
      taiLieu: d.taiLieu,
      boqKhoiLuong: d.boqKhoiLuong,
      boqPhienBan: d.boqPhienBan,
      boqThayDoi: d.boqThayDoi,
      boqNhaMayLS: d.boqNhaMayLS,
    },
  })), [duAnKhaiBao]);

  /** Số module (Lệnh sản xuất) theo mã dự án — dùng cho trạng thái Bước 5 ở Quản lý Kỹ thuật */
  const soModuleTheoDuAn = useMemo(() => {
    const dem: Record<string, number> = {};
    projectEntries.forEach((e: any) => {
      if (!e || !e.projectCode || !e.moduleCode) return;
      dem[e.projectCode] = (dem[e.projectCode] || 0) + 1;
    });
    return dem;
  }, [projectEntries]);

  /** Dự án khai báo ở Quản lý dự án — kho dùng chung danh sách này */
  const duAnHeThongKho = useMemo(() => duAnKhaiBao.map(d => ({ code: d.code, name: d.name, isCompleted: d.isCompleted })), [duAnKhaiBao]);

  // Bảng quy đổi mã vật tư cũ (MAT-xxxxx) → mã chuẩn mới: nạp sớm để mọi màn hiển thị đúng mã mới
  useEffect(() => {
    if (!user) return;
    const huy = onSnapshot(
      doc(db, 'kh_meta', 'maVatTu'),
      (snap) => {
        const m = snap.data()?.map;
        datBangQuyDoiToanCuc(m && typeof m === 'object' ? (m as Record<string, string>) : null);
      },
      // Mất quyền đọc bảng quy đổi vẫn phải hiện mã mới theo bảng tĩnh
      () => datBangQuyDoiToanCuc(null),
    );
    return () => huy();
  }, [user]);

  const [engineeringCatalog, setEngineeringCatalog] = useState<any[]>([]);
  const [engineeringNCC, setEngineeringNCC] = useState<Array<{ code: string; name: string }>>([]);

  // Danh mục vật tư trung tâm cho phân hệ Kỹ thuật — theo dõi trực tiếp (onSnapshot) để vật tư vừa thêm
  // (từ BOM, công trường hay màn Danh Mục Vật Tư) hiện ngay trong ô chọn của BOM tạm / BOM.
  // Chỉ nạp khi mở Quản lý kỹ thuật lần đầu (3 kho vật tư đầy đủ khá nặng — không tải lúc khởi động cho mọi người).
  // Màn Kỹ thuật chờ đủ 3 kho rồi mới dựng: dựng khi danh mục còn rỗng thì nó tưởng chưa tích hợp và tự tải bản riêng.
  const [canDanhMucKT, setCanDanhMucKT] = useState(false);
  const [danhMucKTSan, setDanhMucKTSan] = useState(false);
  useEffect(() => { if (activeTab === 'engineering') setCanDanhMucKT(true); }, [activeTab]);
  useEffect(() => {
    if (!user || !canDanhMucKT) return;
    // Gộp cả 3 nguồn vật tư (kh_inventory, kh_materials, materials) để ô chọn BOM có đủ mọi mã.
    const theoKho: Record<string, any[]> = { kh_inventory: [], kh_materials: [], materials: [] };
    const phat = () => {
      // Ánh xạ sang đúng tên trường module Kỹ thuật đang dùng. Nhóm vật tư (category) đóng vai trò nhóm sản phẩm;
      // giữ cách tạo groupCode cũ để các dòng BOM đã lưu vẫn khớp nhóm.
      const list = gopVatTuTheoMa(theoKho).map((m: any) => {
        const nhom = String(m.category || 'KHAC').trim();
        return {
          id: m.id,
          groupCode: nhom.toUpperCase().replace(/\s+/g, '_'),
          groupName: nhom,
          maNhom: String(m.maNhom || '').toUpperCase(),
          phanNhom: String(m.phanNhom || ''),
          quyCach: String(m.quyCach || ''),
          materialCode: m.code || '',
          materialName: m.name || '',
          supplier: m.supplier || '',
          unit: m.unit || '',
          brand: m.brand || '',
          maThuongHieu: m.maThuongHieu || '',
          linkSanPham: m.linkSanPham || '',
          currentStock: Number(m.currentStock) || 0,
          status: m.status || 'active',
          canRaSoat: !!m.canRaSoat,
          taoTu: m.taoTu || '',
          createdBy: m.createdBy || '',
        };
      }).filter(m => m.materialCode);
      setEngineeringCatalog(list);
    };
    const daNhan = new Set<string>();
    const xongKho = (kho: string) => { daNhan.add(kho); if (daNhan.size >= KHO_VAT_TU.length) setDanhMucKTSan(true); };
    const unsubs = KHO_VAT_TU.map(kho => onSnapshot(collection(db, kho),
      snap => { theoKho[kho] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any), nguonKho: kho })); phat(); xongKho(kho); },
      err => {
        console.error(`Lỗi tải danh mục vật tư (${kho}) cho phân hệ Kỹ thuật:`, err);
        phat(); xongKho(kho);
      },
    ));
    const huy = () => unsubs.forEach(u => u());
    // Danh mục NCC cho cột Mã NCC của BOM tạm / BOM chính
    getDocs(collection(db, 'suppliers')).then(nccSnap => setEngineeringNCC(nccSnap.docs.map(d => d.data() as any)
      .filter(n => n.supplierCode).map(n => ({ code: String(n.supplierCode).toUpperCase(), name: n.name || '' }))
      .sort((a, b) => a.code.localeCompare(b.code)))).catch(err => console.error('Lỗi tải NCC:', err));
    return huy;
  }, [user, canDanhMucKT]);

  const menuGroups = useMemo(() => [
    {
      id: 'project-mgmt',
      maNgan: 'DA',
      mauNgan: 'bg-sky-100 text-sky-700',
      labelKey: 'Quản Lý Dự Án',
      icon: <FolderKanban size={20} />,
      childrenIds: ['project-registry', 'construction-scope', 'construction-log', 'construction-progress', 'site-receipt', 'quality-dossier'],
    },
    {
      id: 'production',
      maNgan: 'SX',
      mauNgan: 'bg-violet-100 text-violet-700',
      labelKey: 'Quản Lý Sản Xuất',
      icon: <Factory size={20} />,
      // Khách / công trường: Dự án (management) nằm trong nhóm sản xuất, xếp trước Đóng gói và Lên hàng
      childrenIds: [
        'production-orders', 'stats', 'engineering', 'planning', 'delivery', 'qc', 'qc-kpi',
        ...(isGuest ? ['management'] : []),
        'packing', 'loading', 'outsourcing', 'outsourcing-contracts',
      ],
    },
    {
      id: 'partner',
      maNgan: 'XĐT',
      mauNgan: 'bg-lime-100 text-lime-700',
      labelKey: 'Xưởng Đối Tác',
      icon: <Building2 size={20} />,
      childrenIds: ['partner-orders', 'partner-production', 'partner-factories'],
    },
    {
      id: 'supply-chain',
      maNgan: 'CU',
      mauNgan: 'bg-teal-100 text-teal-700',
      labelKey: 'Quản Lý Chuỗi Cung Ứng',
      icon: <Link2 size={20} />,
      childrenIds: ['supply-request', 'purchase-request', 'supplier-orders', 'contracts-supplier', 'payment', 'goods-receipt', 'inventory', 'supply-export'],
    },
    {
      id: 'finance',
      maNgan: 'TC',
      mauNgan: 'bg-emerald-100 text-emerald-700',
      labelKey: 'Quản Lý Tài Chính',
      icon: <Wallet size={20} />,
      // Bố cục theo file DRACO - Finance Management 2027 (module src/taiChinh)
      childrenIds: ['finance-transactions', 'finance-receipts', 'finance-payments', 'finance-loans', 'cash-flow', 'financial-report', 'personal-requests', 'budget', 'finance-export'],
    },
    {
      id: 'sales-group',
      maNgan: 'KD',
      mauNgan: 'bg-amber-100 text-amber-800',
      labelKey: 'Quản Lý Kinh Doanh',
      icon: <BarChart3 size={20} />,
      childrenIds: ['sales', 'crm-customers', 'contracts-customer'],
    },
    {
      id: 'hr-group',
      maNgan: 'NS',
      mauNgan: 'bg-rose-100 text-rose-700',
      labelKey: 'Quản Lý HCNS',
      icon: <Briefcase size={20} />,
      childrenIds: ['hr-employees', 'hr-catalog', 'hr-attendance', 'hr-business-trip', 'hr-payroll', 'hr-office'],
    },
    {
      id: 'system',
      maNgan: 'HT',
      mauNgan: 'bg-slate-200 text-slate-700',
      labelKey: 'Quản Trị Hệ Thống',
      icon: <ShieldCheck size={20} />,
      childrenIds: ['process-guide', 'customers', 'materials-catalog', 'suppliers', 'users', 'printer-station', 'data-integrity', 'data-translation', 'loc-hang'],
    },
  ], [isGuest]);

  // Thứ tự hiển thị trên sidebar. Trộn chung id của nhóm và id của mục độc lập.
  // Mục nào không có trong danh sách này sẽ được đẩy xuống cuối.
  const menuOrder = useMemo(() => [
    'my-tasks',
    'sales-group',
    'hr-group',
    'project-mgmt',
    'production',
    'partner',
    'supply-chain',
    'finance',
    'system',
  ], []);

  const findMenuGroup = useCallback(
    (tabId: string) => menuGroups.find(g => g.childrenIds.includes(tabId)),
    [menuGroups]
  );

  // Nhóm nào đang mở trong sidebar. Mặc định bung hết để thấy ngay toàn bộ mục con;
  // người dùng vẫn thu gọn được từng nhóm bằng cách bấm vào tiêu đề nhóm.
  const [openMenuGroups, setOpenMenuGroups] = useState<string[]>(() => menuGroups.map(g => g.id));

  // GHIM MỤC MENU (chuột phải): mục đã ghim hiện ngay dưới "Công Việc Của Tôi"; lưu localStorage
  const [pinnedMenuIds, setPinnedMenuIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('easycabinet_pinned_menu');
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x: any) => typeof x === 'string') : [];
    } catch { return []; }
  });
  useEffect(() => {
    try { localStorage.setItem('easycabinet_pinned_menu', JSON.stringify(pinnedMenuIds)); } catch { /* bỏ qua */ }
  }, [pinnedMenuIds]);
  // Menu ngữ cảnh chuột phải: vị trí chuột + mục được bấm
  const [menuContext, setMenuContext] = useState<{ id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menuContext) return;
    const dong = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setMenuContext(null); } };
    window.addEventListener('keydown', dong);
    return () => window.removeEventListener('keydown', dong);
  }, [menuContext]);

  // Tự mở nhóm chứa tab đang xem, để người dùng luôn thấy mình đang ở đâu
  useEffect(() => {
    const g = findMenuGroup(activeTab as string);
    if (g) {
      setOpenMenuGroups(prev => (prev.includes(g.id) ? prev : [...prev, g.id]));
    }
  }, [activeTab, findMenuGroup]);

  // Lọc theo phân quyền: người có vai trò mới đi theo bảng vai trò, người cũ giữ quy tắc cũ
  const filteredMenuItems0 = menuItems.filter(duocVao);

  // Guest: chỉ cho phép xem Dự án, Đóng gói, Lên hàng.
  // Công trường: chỉ Dự án → nhóm Quản Lý Sản Xuất (Đóng gói, Lên hàng, Lệnh sản xuất…) không còn mục con nên tự ẩn.
  const guestAllowedTabs = laCongTruong ? ['management'] : ['management', 'packing', 'loading'];
  const guestFilteredMenuItems = isGuest
    ? menuItems.filter(item => guestAllowedTabs.includes(item.id))
    : filteredMenuItems0;

  // Người được vào sổ dự án (Quản Lý Dự Án > Dự Án) thì trên máy tính dùng mục đó thay cho 'management'
  const coSoDuAn = !isGuest && guestFilteredMenuItems.some(i => i.id === 'project-registry');
  const trangDuAn = (): Tab => (coSoDuAn && window.innerWidth >= 1024 ? 'project-registry' : 'management') as Tab;

  // Default redirect if current tab is not allowed
  useEffect(() => {
    // Trên máy tính, mục 'management' không còn ở thanh bên: chuyển sang sổ dự án
    if (!loading && activeTab === 'management' && coSoDuAn && window.innerWidth >= 1024) {
      setActiveTab('project-registry' as Tab);
      return;
    }

    const menuItem = menuItems.find(i => i.id === activeTab) as any;
    const currentRoles = menuItem?.roles;
    const isMobileOnly = menuItem?.mobileOnly;
    const isPC = window.innerWidth >= 1024;

    // Guest: chỉ check tabs trong guestAllowedTabs
    if (isGuest && guestAllowedTabs.includes(activeTab as string)) {
      return;
    }

    if (!loading && role && (
      (currentRoles && !quyen.duocVaoTab(activeTab as string, currentRoles)) ||
      (isMobileOnly && isPC)
    )) {
      // Khách / công trường: chỉ có mục Dự Án
      if (isGuest) {
        setActiveTab('management');
        return;
      }
      // Về Dự án nếu được vào; tài khoản xưởng đối tác về Đơn hàng xưởng; còn lại về Công việc của tôi (ai cũng có)
      setActiveTab(quyen.duocVaoTab('management', menuItems.find(i => i.id === 'management')?.roles || []) ? 'management'
        : roles.includes('xuong_doi_tac') && quyen.duocVaoTab('partner-orders') ? 'partner-orders' : 'my-tasks');
    }
  }, [role, roles, loading, activeTab, quyen, coSoDuAn, isGuest]);

  useEffect(() => {
    // Auto collapse sidebar on mobile
    const handleResize = () => {
      if (window.innerWidth < 1024) setSidebarOpen(false);
      else setSidebarOpen(true);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const getBadgeCount = (id: string) => {
    if (id === 'management') return isGuest ? guestProjectCount : 0;
    if (id === 'qc') return qcPendingCount;
    if (id === 'packing') return packingPendingCount;
    if (id === 'loading') return isGuest ? pklPendingCount : 0;
    if (id === 'delivery') return deliveryShipPendingCount;
    if (id === 'inventory') return exportPendingCount;
    return 0;
  };

  return (
    <div className="h-screen flex flex-col lg:flex-row font-sans overflow-hidden" id="main-screen">
      {/* PC Sidebar */}
      <aside
        className={`${sidebarOpen ? 'w-64' : 'w-0 lg:w-20'} bg-slate-900 text-slate-400 transition-all duration-300 ease-in-out flex-col hidden lg:flex h-screen sticky top-0 z-100 border-r border-slate-800`}
        id="pc-sidebar"
      >
        <div className="h-16 flex items-center px-4 border-b border-slate-800 overflow-hidden shrink-0">
          <div className="flex items-center gap-3 min-w-0 cursor-pointer" onClick={() => handleTabClick(trangDuAn())}>
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0 logo-app">
              <span className="text-white text-sm font-black tracking-tight">E</span>
            </div>
            {sidebarOpen && (
              <span className="text-base font-black text-white uppercase giu-hoa tracking-[0.16em] whitespace-nowrap leading-none">
                <span className="ten-app">Easy</span><span className="ten-app-nhan">System</span>
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 scrollbar-hide">
          {/* Sidebar Profiler */}
          <div
            onClick={() => setShowProfileModal(true)}
            className={`px-4 mb-6 border-b border-slate-800 pb-6 flex items-center hover:bg-slate-800/50 transition-colors cursor-pointer ${sidebarOpen ? 'space-x-3' : 'justify-center'}`}
          >
            <div className="relative shrink-0">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="User" className="w-8 h-8 rounded-full border border-slate-700" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-400 border border-slate-700">
                  <User size={16} />
                </div>
              )}
            </div>
            {sidebarOpen && (
              <div className="flex flex-col min-w-0">
                <span className="text-sm font-bold text-slate-200 truncate">{isGuest ? (userProfile?.name || t('Khách')) : (userProfile?.ten_that || user?.displayName)}</span>
                <span className="text-[10px] text-slate-500 uppercase tracking-widest font-black">{isGuest ? t('Khách hàng') : (userProfile?.chuc_danh || 'Admin')}</span>
              </div>
            )}
          </div>

          <nav className="px-2 space-y-1">
            {(() => {
              // "Dự Án" (management) là lối vào màn dự án của thanh dưới điện thoại. Trên máy tính,
              // ai đã có mục Dự Án trong nhóm Quản Lý Dự Án thì không hiện thêm mục trùng ở cuối.
              const visibleItems = guestFilteredMenuItems.filter(item =>
                !(item as any).mobileOnly && !(item.id === 'management' && coSoDuAn));

              // Nút menu lá (dùng cho cả mục độc lập lẫn mục con trong nhóm)
              const renderLeaf = (item: any, isChild: boolean, isPinned = false) => {
                const badgeCount = getBadgeCount(item.id);
                const isActive = activeTab === item.id;
                const daGhim = pinnedMenuIds.includes(item.id);
                return (
                  <button
                    key={`${item.id}${isPinned ? '-ghim' : ''}`}
                    onClick={() => handleTabClick(item.id as Tab)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setMenuContext({ id: item.id, x: e.clientX, y: e.clientY });
                    }}
                    className={`w-full flex items-center rounded-lg transition-all group ${isChild ? 'space-x-2 pl-2 pr-2 py-2' : 'space-x-3 px-3 py-2.5'} ${isActive
                      ? 'bg-indigo-600 text-white'
                      : 'hover:bg-slate-800 text-slate-100 hover:text-slate-200'
                      }`}
                    title={`${t(item.labelKey)} — chuột phải để ${daGhim ? 'bỏ ghim' : 'ghim'}`}
                  >
                    <div className={`${sidebarOpen ? '' : 'mx-auto relative'} shrink-0`}>
                      {item.icon}
                      {!sidebarOpen && badgeCount > 0 && (
                        <span className={`absolute -top-1.5 -right-1.5 text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-slate-900 ${isGuest ? 'bg-slate-500 text-white' : 'bg-rose-500 text-white animate-pulse'}`}>
                          {badgeCount}
                        </span>
                      )}
                    </div>
                    {sidebarOpen && (
                      <div className="flex items-center justify-between flex-1 min-w-0">
                        <span className={`text-left leading-tight ${isChild
                          ? 'text-[13px] font-medium normal-case tracking-normal'
                          : 'text-sm font-semibold uppercase tracking-tight'}`}>{t(item.labelKey)}</span>
                        {badgeCount > 0 && (
                          <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg leading-none shrink-0 ml-1 ${isGuest ? 'bg-slate-600 text-slate-300' : 'bg-rose-500 text-white'}`}>
                            {badgeCount}
                          </span>
                        )}
                        {daGhim && (
                          <Pin size={11} className="text-indigo-400 shrink-0 ml-1" />
                        )}
                      </div>
                    )}
                  </button>
                );
              };

              const rendered: Array<{ key: string; node: React.ReactNode }> = [];
              const doneGroups = new Set<string>();

              // Mục đã ghim được vẽ ở khối riêng ngay dưới "Công Việc Của Tôi"
              const pinnedItems = pinnedMenuIds
                .map(id => visibleItems.find(x => x.id === id))
                .filter(Boolean) as typeof visibleItems;

              visibleItems.forEach((item) => {
                if (pinnedMenuIds.includes(item.id)) return;
                const group = findMenuGroup(item.id);

                // Mục không thuộc nhóm nào: giữ nguyên như cũ
                if (!group) {
                  rendered.push({ key: item.id, node: renderLeaf(item, false) });
                  return;
                }

                // Nhóm được vẽ một lần, tại vị trí của mục con đầu tiên
                if (doneGroups.has(group.id)) return;
                doneGroups.add(group.id);

                const children = group.childrenIds
                  .map(cid => visibleItems.find(x => x.id === cid))
                  .filter(Boolean) as typeof visibleItems;
                if (children.length === 0) return;

                const isOpen = openMenuGroups.includes(group.id);
                const hasActiveChild = children.some(c => activeTab === c.id);
                const groupBadge = children.reduce((sum, c) => sum + getBadgeCount(c.id), 0);

                rendered.push({ key: group.id, node: (
                  <div key={group.id} className="space-y-1">
                    <button
                      onClick={() => {
                        // Sidebar đang thu gọn: mở sidebar ra rồi bung nhóm
                        if (!sidebarOpen) {
                          setSidebarOpen(true);
                          setOpenMenuGroups(prev => prev.includes(group.id) ? prev : [...prev, group.id]);
                          return;
                        }
                        setOpenMenuGroups(prev =>
                          prev.includes(group.id) ? prev.filter(g => g !== group.id) : [...prev, group.id]
                        );
                      }}
                      className={`w-full flex items-center space-x-2 px-3 py-2.5 rounded-lg transition-all ${hasActiveChild && !isOpen
                        ? 'bg-slate-800 text-white'
                        : 'hover:bg-slate-800 text-slate-100 hover:text-slate-200'
                        }`}
                      title={t(group.labelKey)}
                    >
                      <div className={`${sidebarOpen ? '' : 'mx-auto relative'} shrink-0`}>
                        {/* Ô chữ viết tắt phân hệ (kiểu Expert ERP) */}
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold ma-phan-he ${(group as any).mauNgan || 'bg-slate-200 text-slate-700'}`}>
                          {(group as any).maNgan || group.labelKey.slice(0, 2)}
                        </span>
                        {!sidebarOpen && groupBadge > 0 && (
                          <span className={`absolute -top-1.5 -right-1.5 text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-slate-900 ${isGuest ? 'bg-slate-500 text-white' : 'bg-rose-500 text-white animate-pulse'}`}>
                            {groupBadge}
                          </span>
                        )}
                      </div>
                      {sidebarOpen && (
                        <div className="flex items-center justify-between flex-1 min-w-0">
                          <span className="text-[13px] font-medium uppercase giu-hoa nhom-phan-he text-left leading-tight">{t(group.labelKey)}</span>
                          <div className="flex items-center gap-1 shrink-0 ml-1">
                            {/* Nhóm đang đóng thì gộp badge của các mục con lên đây */}
                            {!isOpen && groupBadge > 0 && (
                              <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-lg leading-none ${isGuest ? 'bg-slate-600 text-slate-300' : 'bg-rose-500 text-white'}`}>
                                {groupBadge}
                              </span>
                            )}
                            {isOpen ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
                          </div>
                        </div>
                      )}
                    </button>

                    {sidebarOpen && isOpen && (
                      <div className="ml-4 pl-2 border-l border-slate-800 space-y-1">
                        {children.map(child => renderLeaf(child, true))}
                      </div>
                    )}
                  </div>
                ) });
              });

              // Sắp xếp theo menuOrder; mục lạ đẩy xuống cuối nhưng giữ nguyên thứ tự tương đối
              const sorted = rendered
                .map((entry, i) => ({ ...entry, i }))
                .sort((a, b) => {
                  const ia = menuOrder.indexOf(a.key);
                  const ib = menuOrder.indexOf(b.key);
                  const ra = ia === -1 ? menuOrder.length + a.i : ia;
                  const rb = ib === -1 ? menuOrder.length + b.i : ib;
                  return ra - rb;
                });

              // Khối "Đã ghim" chen ngay sau mục "Công Việc Của Tôi"
              if (pinnedItems.length > 0) {
                const viTriGhim = sorted.findIndex(x => x.key === 'my-tasks');
                sorted.splice(viTriGhim === -1 ? 0 : viTriGhim + 1, 0, {
                  key: '__da_ghim__',
                  i: -1,
                  node: (
                    <div key="__da_ghim__" className="space-y-1 pb-1 mb-1 border-b border-slate-800">
                      {sidebarOpen && (
                        <div className="px-3 pt-1 pb-0.5 text-[9px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1">
                          <Pin size={10} /> {t('Đã ghim')}
                        </div>
                      )}
                      {pinnedItems.map(item => renderLeaf(item, false, true))}
                    </div>
                  ),
                });
              }

              return sorted.flatMap((entry, i, arr) => {
                  // Nhãn "Phân hệ" đứng trước nhóm phân hệ đầu tiên
                  const laNhomDau = sidebarOpen && menuGroups.some(g => g.id === entry.key) &&
                    !arr.slice(0, i).some(x => menuGroups.some(g => g.id === x.key));
                  return laNhomDau
                    ? [<div key="nhan-phan-he" className="nhan-muc-menu px-3 pt-3 pb-1 text-[11px] font-semibold uppercase giu-hoa">Phân hệ</div>, entry.node]
                    : [entry.node];
                });
            })()}
          </nav>
        </div>

          {/* Language Switcher */}
          <div className="px-3 pb-4 shrink-0">
            <div className="relative group">
              <button className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-all cursor-pointer">
                <Globe size={16} />
                {sidebarOpen && (
                  <>
                    <span className="text-xs font-black uppercase tracking-widest flex-1 text-left">{lang === 'en' ? 'English' : 'Tiếng Việt'}</span>
                    <ChevronDown size={12} />
                  </>
                )}
              </button>
              <div className="absolute left-0 bottom-full mb-1 bg-white rounded-lg border border-slate-200 shadow-xl z-50 overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all min-w-[120px]">
                <button
                  onClick={() => setLang('en')}
                  className={`w-full px-3 py-2 text-[10px] font-black uppercase tracking-widest text-left transition-colors cursor-pointer flex items-center gap-2 ${lang === 'en' ? 'bg-indigo-100 text-indigo-600' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  🇬🇧 English
                </button>
                <button
                  onClick={() => setLang('vi')} data-no-translate
                  className={`w-full px-3 py-2 text-[10px] font-black uppercase tracking-widest text-left transition-colors cursor-pointer flex items-center gap-2 ${lang === 'vi' ? 'bg-indigo-100 text-indigo-600' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  🇻🇳 Tiếng Việt
                </button>
              </div>
            </div>
          </div>
      </aside>

      {/* Menu ngữ cảnh chuột phải của sidebar: Ghim / Bỏ ghim trang */}
      {menuContext && (() => {
        const item = menuItems.find(i => i.id === menuContext.id);
        if (!item) return null;
        const daGhim = pinnedMenuIds.includes(item.id);
        const bo = () => setPinnedMenuIds(prev => daGhim ? prev.filter(x => x !== item.id) : [...prev, item.id]);
        return (
          <>
            <div
              className="fixed inset-0 z-[190]"
              onClick={() => setMenuContext(null)}
              onContextMenu={(e) => { e.preventDefault(); setMenuContext(null); }}
            />
            <div
              className="fixed z-[191] min-w-[190px] bg-white border border-slate-200 rounded-lg shadow-xl py-1"
              style={{
                left: Math.min(menuContext.x, Math.max(0, window.innerWidth - 210)),
                top: Math.min(menuContext.y, Math.max(0, window.innerHeight - 90)),
              }}
            >
              <p className="px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400 truncate max-w-[190px] normal-case">
                {t(item.labelKey)}
              </p>
              <button
                onClick={() => { bo(); setMenuContext(null); }}
                className="w-full flex items-center gap-2 px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer text-left"
              >
                {daGhim ? <PinOff size={13} className="text-rose-500" /> : <Pin size={13} className="text-indigo-600" />}
                {daGhim ? 'Bỏ ghim khỏi menu' : 'Ghim dưới Công Việc Của Tôi'}
              </button>
            </div>
          </>
        );
      })()}

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative bg-slate-100 transition-colors duration-300">
        {/* Thanh loading mỏng trên cùng màn hình */}
        {isSyncingData && (
          <div className="fixed top-0 left-0 right-0 h-[3px] z-[60] pointer-events-none">
            <div className="h-full w-full relative overflow-hidden">
              <div className="absolute top-0 left-0 h-full w-[40%] bg-indigo-500 loading-bar-slide" />
            </div>
          </div>
        )}
        <header
          className="bg-slate-800 md:bg-white border-b border-slate-200 h-16 flex items-center justify-between px-4 sticky top-0 z-[40] shrink-0 relative"
          id="app-header"
        >
          {(activeTab === 'management' || activeTab === 'production-orders') && selectedProject && headerContent ? (
            <div className="flex items-center justify-between w-full gap-2">
              <div className="flex items-center space-x-3 min-w-0 flex-1">
                {headerContent.backButton}
                {headerContent.title}
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                {headerContent.actions}
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center space-x-3">
                {/* Sidebar toggle for PC */}
                <button
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  className="p-2 text-slate-400 hover:bg-slate-100 rounded-xl transition-all hidden lg:block"
                  title="Toggle sidebar"
                >
                  <Menu size={20} />
                </button>

                {/* Quay lại màn trước (cũng là phím Esc khi không có cửa sổ nào mở) */}
                <button
                  type="button"
                  data-nut-lui-chung
                  onClick={() => { luiLai(); }}
                  disabled={!coTheLui}
                  className="p-2 rounded-lg transition-all flex items-center gap-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-default"
                  title="Quay lại màn trước (Esc)"
                  aria-label="Quay lại màn trước"
                >
                  <ArrowLeft size={20} />
                  <span className="hidden xl:inline text-xs font-bold">Quay lại</span>
                </button>

                {/* Mobile Brand */}
                <div
                  onClick={() => handleTabClick('management')}
                  className="flex lg:hidden items-center space-x-2 cursor-pointer p-4"
                >
                  <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0 logo-app">
                    <span className="text-white text-sm font-black tracking-tight">E</span>
                  </div>
                  <h1 className="text-lg font-black text-slate-100 uppercase giu-hoa leading-none tracking-[0.14em]">
                    <span className="ten-app">Easy</span><span className="ten-app-nhan">System</span>
                  </h1>
                </div>

                <div className="hidden lg:flex items-center px-2">
                  <span className="text-sm font-black text-slate-900 uppercase tracking-widest flex items-center gap-2">
                    {menuItems.find(item => item.id === activeTab)?.labelKey || 'Bảng Điều Khiển'}
                    {isSyncingData && (
                      <span className="text-[10px] text-indigo-600 font-black uppercase tracking-widest animate-pulse flex items-center gap-1 bg-indigo-100 px-2 py-0.5 rounded-lg">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-ping inline-block" />
                        Đang đồng bộ...
                      </span>
                    )}
                  </span>
                </div>
              </div>
              {/* Mobile Profile */}
              <div
                onClick={() => setShowProfileModal(true)}
                className="flex md:hidden items-center hover:bg-slate-200 transition-colors py-1.5 px-2.5 rounded-xl cursor-pointer"
              >
                <div className="relative shrink-0">
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt="User" className="w-10 h-10 rounded-full border border-slate-700" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-slate-400 border border-slate-700">
                      <User size={16} />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center space-x-3 shrink-0">
                {/* 🔔 Dropdown Thông báo */}
                <div className="relative" id="notification-dropdown-container">
                  <button
                    onClick={() => {
                      setNotifyDropdownOpen(!notifyDropdownOpen);
                    }}
                    className="p-2 bg-slate-100 hover:bg-rose-100 hover:text-rose-600 rounded-lg text-slate-600 relative transition-transform active:scale-95 cursor-pointer flex items-center justify-center"
                    title="Thông báo hệ thống"
                  >
                    <Bell size={18} />
                    {unreadNotificationCount > 0 && (
                      <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[9px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white animate-pulse">
                        {unreadNotificationCount}
                      </span>
                    )}
                  </button>

                  <AnimatePresence>
                    {notifyDropdownOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute right-0 mt-2.5 w-80 bg-white border border-slate-200 rounded-lg shadow-2xl z-100 overflow-hidden"
                      >
                        <div className="p-3 bg-slate-900 text-white flex items-center justify-between border-b border-rose-100/10">
                          <span className="text-xs font-black uppercase tracking-wider text-rose-400">Thông báo của tôi ({myNotifications.length})</span>
                          {unreadNotifications.length > 0 && (
                            <button
                              onClick={async () => {
                                if (!user) return;
                                const batch = writeBatch(db);
                                unreadNotifications.forEach((n) => {
                                  if (!n.id) return;
                                  const readBy = n.readBy || [];
                                  if (!readBy.includes(user.uid)) {
                                    batch.update(doc(db, 'notifications', n.id), {
                                      readBy: [...readBy, user.uid]
                                    });
                                  }
                                });
                                await batch.commit();
                              }}
                              className="text-[9px] bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 font-black px-2 py-1 rounded-lg uppercase tracking-wide transition-all cursor-pointer"
                            >
                              {t("Đọc tất cả")}
                            </button>
                          )}
                        </div>

                        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 p-1">
                          {myNotifications.length === 0 ? (
                            <div className="p-6 text-center text-slate-400 text-xs uppercase tracking-wide">
                              {t("Không có thông báo nào dành cho bạn")}
                            </div>
                          ) : (
                            myNotifications.slice(0, 8).map((n) => {
                              const isUnread = !n.readBy || !n.readBy.includes(user?.uid || '');
                              return (
                                <div
                                  key={n.id}
                                  onClick={async () => {
                                    if (!user || !n.id) return;
                                    const readBy = n.readBy || [];
                                    if (!readBy.includes(user.uid)) {
                                      await updateDoc(doc(db, 'notifications', n.id), {
                                        readBy: [...readBy, user.uid]
                                      });
                                    }

                                    if (n.linkTo) {
                                      // Link có thể kèm tab con: "inventory?tab=requests".
                                      const [manGoc, query] = n.linkTo.split('?');
                                      const qs = new URLSearchParams(query || '');
                                      const ordId = qs.get('orderId');
                                      const refCollection = String((n as any).refCollection || '');
                                      const refId = String((n as any).refId || '');
                                      // Phiếu ĐNVT công trường / xưởng chuyển Mua hàng: mở Đề Nghị Vật Tư đúng phiếu
                                      const chuyenSangDeNghiVatTu = manGoc === 'purchase-request' && (
                                        refCollection === 'supplyRequests' || /^ĐNVT\s.*\(vật tư xưởng\)/i.test(n.title || '')
                                      );
                                      const man = chuyenSangDeNghiVatTu ? 'supply-request' : manGoc;
                                      if (manGoc === 'delivery' && ordId) {
                                        setSelectedOrderId(ordId);
                                        setActiveTab('delivery');
                                      } else {
                                        // Ghi tham số trước khi mở màn để màn đọc được lúc mount
                                        qs.forEach((v, k) => writeUrlParam(k, v));
                                        // Màn đang mở sẵn → báo đổi tab con (VD Kho Hàng › Yêu cầu xuất)
                                        if (man === 'inventory' && qs.get('tab')) {
                                          window.dispatchEvent(new CustomEvent('kho-mo-tab', { detail: qs.get('tab') }));
                                        }
                                        // Thông báo nghiệp vụ khác: mở đúng màn (lệnh SX, kỹ thuật, đề nghị vật tư…)
                                        const dsCollTheoMan: Record<string, string> = {
                                          'supply-request': 'supplyRequests', 'purchase-request': 'purchaseRequests',
                                          inventory: 'export_proposals', qc: 'qc_tickets', 'construction-scope': 'supplyRequests',
                                          'site-receipt': 'siteDeliveries', 'contracts-supplier': 'contracts',
                                          'supplier-orders': 'purchaseOrders', payment: 'paymentRequests',
                                          'goods-receipt': 'purchaseOrders', 'project-registry': 'salesProjects',
                                        };
                                        const collMo = refCollection || (qs.get('id') ? (dsCollTheoMan[man] || '') : '');
                                        const idMo = refId || qs.get('id') || '';
                                        if (collMo && idMo) {
                                          yeuCauMoPhieu(collMo, idMo);
                                        }
                                        setActiveTab(man as Tab);
                                        const ts: Record<string, string> = Object.fromEntries(qs);
                                        // Thông báo cũ chưa có refId: chuyển tiêu đề/nội dung để màn đích tự dò đúng phiếu
                                        if (!(collMo && idMo)) {
                                          if (n.title) ts._tbTitle = n.title;
                                          if (n.content) ts._tbContent = n.content;
                                          const luc: any = (n as any).createdAt;
                                          const ms = typeof luc?.toMillis === 'function' ? luc.toMillis()
                                            : luc instanceof Date ? luc.getTime()
                                              : typeof luc === 'number' ? luc
                                                : luc?.seconds ? luc.seconds * 1000 : 0;
                                          if (ms) ts._tbLuc = String(ms);
                                        }
                                        guiLienKet(man, ts);
                                      }
                                    }
                                    setNotifyDropdownOpen(false);
                                  }}
                                  className={`p-2.5 hover:bg-slate-100 transition-colors cursor-pointer rounded flex gap-2.5 items-start ${isUnread ? 'bg-rose-100/20' : ''}`}
                                >
                                  <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${isUnread ? 'bg-rose-500' : 'bg-slate-300'}`} />
                                  <div className="flex-1 min-w-0">
                                    <span className="text-xs font-bold text-slate-800 block truncate">{n.title}</span>
                                    <p className="text-xs text-slate-500 line-clamp-2 mt-0.5 leading-normal">{n.content}</p>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* Language Switcher - Mobile: bấm để mở (touch không có hover) */}
              <div className="relative md:hidden">
                <button
                  type="button"
                  onClick={() => setLangMenuOpen(v => !v)}
                  className="p-2.5 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  aria-label="Chọn ngôn ngữ"
                  aria-expanded={langMenuOpen}
                >
                  <Globe size={18} className="text-slate-500" />
                </button>
                {langMenuOpen && (
                  <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} />
                )}
                <div className={`absolute right-0 top-full mt-1 bg-white rounded-lg border border-slate-200 shadow-xl z-50 overflow-hidden transition-all min-w-[120px] ${langMenuOpen ? 'opacity-100 visible' : 'opacity-0 invisible'}`}>
                  <button
                    type="button"
                    onClick={() => { setLang('en'); setLangMenuOpen(false); }}
                    className={`w-full px-3 py-2 text-[10px] font-black uppercase tracking-widest text-left transition-colors cursor-pointer flex items-center gap-2 ${lang === 'en' ? 'bg-indigo-100 text-indigo-600' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    🇬🇧 English
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLang('vi'); setLangMenuOpen(false); }}
                    data-no-translate
                    className={`w-full px-3 py-2 text-[10px] font-black uppercase tracking-widest text-left transition-colors cursor-pointer flex items-center gap-2 ${lang === 'vi' ? 'bg-indigo-100 text-indigo-600' : 'text-slate-600 hover:bg-slate-100'}`}
                  >
                    🇻🇳 Tiếng Việt
                  </button>
                </div>
              </div>
            </>
          )}
        </header>

        {xemThu && (
          <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 flex items-center justify-between gap-3">
            <span className="text-[11px] font-black text-amber-800 uppercase tracking-widest">
              {`Đang xem thử với quyền: ${xemThu.map(v => timVaiTro(v)?.ten || v).join(', ')}`}
            </span>
            <button onClick={() => { thoatXemThu(); setActiveTab('users' as any); }}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-amber-700 cursor-pointer">
              Thoát xem thử
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 lg:p-6 scroll-smooth" id="app-content">
          <div className="min-h-full flex flex-col relative">
            <div
              key={activeTab + (selectedProject || '') + (resetKeys[activeTab] || 0)}
              className="flex-1"
            >
              {isSyncingData && projectEntries.length === 0 && (activeTab === 'management' || activeTab === 'production-orders' || activeTab === 'partner-production' || activeTab === 'qc' || activeTab === 'packing') ? (
                <div className="flex flex-col items-center justify-center py-24 text-slate-400 space-y-4 font-sans">
                  <div className="w-10 h-15 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-700 animate-pulse">Đang đồng bộ dữ liệu EASYSYSTEM...</p>
                  <p className="text-[9px] text-slate-400 uppercase tracking-wider font-bold text-center">Bố cục ứng dụng đã sẵn sàng. Dữ liệu mộc & hoàn thiện đang được tải ngầm...</p>
                </div>
              ) : (
                <React.Suspense fallback={<KhungChoMan />}>
                  {activeTab === 'stats' && (
                    <StatsScreen
                      key={`stats-${resetKeys['stats'] || 0}`}
                      projectEntries={projectEntries}
                      qcTickets={qcTickets}
                      items={items}
                    />
                  )}
                  {(activeTab === 'management' || activeTab === 'production-orders' || activeTab === 'partner-production') && (
                    <ManagementScreen
                      // Quản lý sản xuất xưởng đối tác: cùng màn quản lý như xưởng mình, chỉ cấu kiện giao xưởng đối tác
                      cheDo={activeTab === 'partner-production' ? 'xuongDoiTac' : activeTab === 'production-orders' ? 'donHang' : 'duAn'}
                      onNavigateToTab={(tab, maDuAn) => { if (tab === 'engineering') setDuAnKyThuatMo(maDuAn ? { ma: maDuAn, lan: Date.now() } : null); setActiveTab(tab as any); }}
                      key={`management-${resetKeys['management'] || 0}-${selectedProject || ''}`}
                      items={items}
                      projectEntries={activeTab === 'partner-production' ? ckXuongDoiTac : (activeTab === 'management' || activeTab === 'production-orders') ? entriesSanXuat : filteredProjectEntries}
                      setProjectEntries={setProjectEntries}
                      selectedProject={selectedProject}
                      setSelectedProject={setSelectedProject}
                      loading={loading}
                      isSelectMode={isSelectMode}
                      setIsSelectMode={setIsSelectMode}
                      selectedModuleIds={selectedModuleIds}
                      setSelectedModuleIds={setSelectedModuleIds}
                      showBulkModal={showBulkModal}
                      setShowBulkModal={setShowBulkModal}
                      setHeaderContent={setHeaderContent}
                      qcTickets={qcTickets}
                    />
                  )}
                  {activeTab === 'packing' && (
                    <PackingScreen
                      key={`packing-${resetKeys['packing'] || 0}-${selectedPackingId || ''}`}
                      projectEntries={projectEntries}
                      selectedPackingId={selectedPackingId}
                      setSelectedPackingId={setSelectedPackingId}
                      focusModuleName={focusModuleName}
                      focusInstanceIndex={focusInstanceIndex}
                      clearFocusModuleName={() => { setFocusModuleName(null); setFocusInstanceIndex(null); }}
                      isGuest={isGuest}
                      guestProjectCodes={guestProjectCodes}
                      phamViXuong={phamViXuong}
                      onOpenCompletedProject={handleOpenCompletedProject}
                    />
                  )}
                  {activeTab === 'loading' && (
                    <LoadingScreen
                      key={`loading-${resetKeys['loading'] || 0}-${selectedLoadingPklId || selectedLoadingPklCode || ''}`}
                      projectEntries={activeProjectEntries}
                      isGuest={isGuest}
                      guestProjectCodes={guestProjectCodes}
                      focusPklId={selectedLoadingPklId}
                      focusPklCode={selectedLoadingPklCode}
                      // Đồng bộ phiếu đang mở lên đường dẫn: ?nav=loading&pkl=<id>
                      onPklOpenChange={(id) => {
                        setSelectedLoadingPklId(id);
                        setSelectedLoadingPklCode(null);
                      }}
                      phamViXuong={phamViXuong}
                    />
                  )}
                  {activeTab === 'delivery' && (
                    <DeliveryReceiptScreen
                      key={`delivery-${resetKeys['delivery'] || 0}-${selectedOrderId || ''}`}
                      projectEntries={activeProjectEntries}
                      onComplete={() => { }}
                      initialOrderId={selectedOrderId}
                      onNavigatePacking={(moduleCode) => {
                        setSelectedPackingId(moduleCode);
                        setActiveTab('packing');
                      }}
                    />
                  )}
                  {activeTab === 'outsourcing' && <OutsourcingScreen key={`outsourcing-${resetKeys['outsourcing'] || 0}`} />}
                  {activeTab === 'partner-orders' && <PartnerOrderScreen key={`partner-orders-${resetKeys['partner-orders'] || 0}`} projectEntries={projectEntries} />}
                  {activeTab === 'partner-factories' && <PartnerFactoryScreen key={`partner-factories-${resetKeys['partner-factories'] || 0}`} projectEntries={projectEntries} />}
                  {activeTab === 'inventory' && (
                    <InventoryScreen
                      key={`inventory-${resetKeys['inventory'] || 0}`}
                      items={items}
                      projectEntries={activeProjectEntries}
                      loading={loading}
                      duAnHeThong={duAnHeThongKho}
                    />
                  )}
                  {activeTab === 'users' && (
                    <UserManagementScreen
                      key={`users-${resetKeys['users'] || 0}`}
                      allUsers={allUsers}
                      onNavigateToTab={(tab) => setActiveTab(tab as any)}
                    />
                  )}
                  {activeTab === 'customers' && (
                    <CustomersScreen
                      key={`customers-${resetKeys['customers'] || 0}`}
                      projectEntries={projectEntries}
                    />
                  )}
                  {activeTab === 'scanner' && (
                    <QuickScannerScreen setPendingQCAction={setPendingQCAction} setParentActiveTab={setActiveTab}
                      key={`scanner-${resetKeys['scanner'] || 0}`}
                      projectEntries={projectEntries}
                      setProjectEntries={setProjectEntries}
                    />
                  )}
                  {activeTab === 'qc' && (
                    <QCInspectionScreen pendingQCAction={pendingQCAction} clearPendingQCAction={() => setPendingQCAction(null)}
                      key={`qc-${resetKeys['qc'] || 0}`}
                      projectEntries={activeProjectEntries}
                      setProjectEntries={setProjectEntries}
                    />
                  )}
                  {activeTab === ('printer-station' as any) && (
                    <PrinterStationScreen />
                  )}
                  {activeTab === 'planning' && (
                    <PlanningScreen
                      key={`planning-${resetKeys['planning'] || 0}`}
                    />
                  )}
                  {activeTab === 'crm-customers' && (
                    <CustomerDataScreen key={`crm-customers-${resetKeys['crm-customers'] || 0}`}
                      onMoDuAn={quyen.duocVaoTab('project-registry', ['admin', 'mod_x1', 'mod_x2'])
                        ? (maDA: string) => { setDuAnCanMo(maDA); setActiveTab('project-registry' as Tab); setOpenMenuGroups(g => g.includes('project-mgmt') ? g : [...g, 'project-mgmt']); }
                        : undefined} />
                  )}
                  {activeTab === 'contracts-customer' && (
                    <ContractScreen key={`contracts-customer-${resetKeys['contracts-customer'] || 0}`} loai="khach"
                      onMoDuAn={quyen.duocVaoTab('project-registry', ['admin', 'mod_x1', 'mod_x2'])
                        ? (maDA: string) => { setDuAnCanMo(maDA); setActiveTab('project-registry' as Tab); setOpenMenuGroups(g => g.includes('project-mgmt') ? g : [...g, 'project-mgmt']); }
                        : undefined} />
                  )}
                  {activeTab === 'personal-requests' && <PersonalRequestScreen key={`personal-requests-${resetKeys['personal-requests'] || 0}`} />}
                  {activeTab === 'hr-business-trip' && <HrBusinessTripScreen key={`hr-business-trip-${resetKeys['hr-business-trip'] || 0}`} />}
                  {activeTab === 'supply-export' && <ExportSummaryScreen key="supply-export" phanHe="cung_ung" />}
                  {activeTab === 'finance-export' && <ExportSummaryScreen key="finance-export" phanHe="tai_chinh" />}
                  {activeTab === 'outsourcing-contracts' && (
                    <ContractScreen key={`outsourcing-contracts-${resetKeys['outsourcing-contracts'] || 0}`} loai="ncc" boPhan="xuong_gcn" />
                  )}
                  {activeTab === 'contracts-supplier' && (
                    <ContractScreen key={`contracts-supplier-${resetKeys['contracts-supplier'] || 0}`} loai="ncc" />
                  )}
                  {activeTab === 'process-guide' && <React.Suspense fallback={<div className="p-6 text-sm text-slate-400">…</div>}><ProcessGuideScreen /></React.Suspense>}
                  {activeTab === 'data-translation' && <DataTranslationScreen key="data-translation" />}
                  {activeTab === 'loc-hang' && <ModuleFilterScreen projectEntries={activeProjectEntries} />}
                  {activeTab === 'data-integrity' && (
                    <DataIntegrityScreen key={`data-integrity-${resetKeys['data-integrity'] || 0}`} />
                  )}
                  {activeTab === 'supply-request' && (
                    <SupplyRequestScreen key={`supply-request-${resetKeys['supply-request'] || 0}`} />
                  )}
                  {activeTab === 'purchase-request' && (
                    <PurchaseRequestScreen key={`purchase-request-${resetKeys['purchase-request'] || 0}`} />
                  )}
                  {activeTab === 'supplier-orders' && (
                    <SupplierOrderScreen key={`supplier-orders-${resetKeys['supplier-orders'] || 0}`} />
                  )}
                  {activeTab === 'goods-receipt' && (
                    <GoodsReceiptScreen key={`goods-receipt-${resetKeys['goods-receipt'] || 0}`} />
                  )}
                  {activeTab === 'payment' && (
                    <PaymentScreen key={`payment-${resetKeys['payment'] || 0}`} />
                  )}
                  {activeTab === 'finance-transactions' && (
                    <FinanceTransactionScreen key={`finance-transactions-${resetKeys['finance-transactions'] || 0}`} />
                  )}
                  {activeTab === 'finance-receipts' && <ManTaiChinhApp man="thu" key={`finance-receipts-${resetKeys['finance-receipts'] || 0}`} />}
                  {/* 'debts' (Công nợ cũ) mở Chi theo hợp đồng */}
                  {(activeTab === 'finance-payments' || activeTab === 'debts') && <ManTaiChinhApp man="chi" key={`finance-payments-${resetKeys['finance-payments'] || 0}`} />}
                  {activeTab === 'finance-loans' && <ManTaiChinhApp man="vay" key={`finance-loans-${resetKeys['finance-loans'] || 0}`} />}
                  {activeTab === 'cash-flow' && <ManTaiChinhApp man="dong_tien" key={`cash-flow-${resetKeys['cash-flow'] || 0}`} />}
                  {activeTab === 'budget' && (
                    <BudgetScreen key={`budget-${resetKeys['budget'] || 0}`} />
                  )}
                  {activeTab === 'financial-report' && <ManTaiChinhApp man="bao_cao" key={`financial-report-${resetKeys['financial-report'] || 0}`} />}
                  {activeTab === 'hr-employees' && <HrEmployeeScreen key={`hr-employees-${resetKeys['hr-employees'] || 0}`} onNavigateToTab={(tab) => setActiveTab(tab as any)} />}
                  {activeTab === 'hr-attendance' && <HrAttendanceScreen key={`hr-attendance-${resetKeys['hr-attendance'] || 0}`} />}
                  {activeTab === 'hr-payroll' && <HrPayrollScreen key={`hr-payroll-${resetKeys['hr-payroll'] || 0}`} />}
                  {activeTab === 'hr-office' && <HrOfficeScreen key={`hr-office-${resetKeys['hr-office'] || 0}`} />}
                  {activeTab === 'hr-catalog' && <HrCatalogScreen key={`hr-catalog-${resetKeys['hr-catalog'] || 0}`} />}
                  {activeTab === 'qc-kpi' && <QcKpiScreen key={`qc-kpi-${resetKeys['qc-kpi'] || 0}`} projectEntries={projectEntries} />}
                  {activeTab === 'my-tasks' && (
                    <MyTasksScreen
                      key={`my-tasks-${resetKeys['my-tasks'] || 0}`}
                      onNavigateToTab={(tab) => setActiveTab(tab as any)}
                      projectEntries={projectEntries}
                    />
                  )}
                  {activeTab === 'construction-scope' && (
                    <ConstructionScopeScreen key={`construction-scope-${resetKeys['construction-scope'] || 0}`} />
                  )}
                  {activeTab === 'site-receipt' && (
                    <SiteReceiptScreen key={`site-receipt-${resetKeys['site-receipt'] || 0}`} />
                  )}
                  {activeTab === 'construction-log' && (
                    <ConstructionLogScreen key={`construction-log-${resetKeys['construction-log'] || 0}`} />
                  )}
                  {activeTab === 'construction-progress' && (
                    <ConstructionProgressScreen
                      key={`construction-progress-${resetKeys['construction-progress'] || 0}`}
                      projectEntries={projectEntries}
                    />
                  )}
                  {activeTab === 'quality-dossier' && (
                    <QualityDossierScreen key={`quality-dossier-${resetKeys['quality-dossier'] || 0}`} projectEntries={projectEntries} />
                  )}
                  {activeTab === 'project-registry' && (
                    <ProjectRegistryScreen key={`project-registry-${resetKeys['project-registry'] || 0}`}
                      moMaDuAn={duAnCanMo} onDaMo={() => setDuAnCanMo('')}
                      onXemDonHang={quyen.duocVaoTab('production-orders', ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'])
                        ? (maDA: string) => { setActiveTab('production-orders' as Tab); setSelectedProject(maDA); setOpenMenuGroups(g => g.includes('production') ? g : [...g, 'production']); }
                        : undefined} />
                  )}
                  {activeTab === 'suppliers' && (
                    <SupplierScreen key={`suppliers-${resetKeys['suppliers'] || 0}`} />
                  )}
                  {activeTab === 'materials-catalog' && (
                    <MaterialCatalogScreen key={`materials-catalog-${resetKeys['materials-catalog'] || 0}`} />
                  )}
                  {activeTab === 'engineering' && !danhMucKTSan && <KhungChoKyThuat />}
                  {activeTab === 'engineering' && danhMucKTSan && (
                    <React.Suspense fallback={<KhungChoKyThuat />}>
                    <EngineeringScreen
                      key={`engineering-${resetKeys['engineering'] || 0}`}
                      currentUser={{
                        id: user?.uid || '',
                        name: userProfile?.ten_that || user?.displayName || '',
                        username: user?.email || '',
                        role,
                        roles,
                        // Chức danh: nhận diện trưởng/nhân viên kỹ thuật khi tài khoản dùng mã vai trò mới
                        chucDanh: userProfile?.chuc_danh || '',
                      }}
                      projects={engineeringProjects}
                      soModuleTheoDuAn={soModuleTheoDuAn}
                      materialCatalog={engineeringCatalog}
                      suppliers={engineeringNCC}
                      view="projects"
                      moDuAn={duAnKyThuatMo}
                      hideOwnSidebar
                      congCuDuLieu={(maDuAn: string) => (
                        <ExtensionsScreen
                          projectEntries={activeProjectEntries}
                          allUsers={allUsers}
                          role={role}
                          onNavigateToTab={setActiveTab}
                          duAnCoDinh={maDuAn}
                        />
                      )}
                    />
                    </React.Suspense>
                  )}
                  {/* Các phân hệ mới dùng chung khung ModuleScaffoldScreen */}
                  {(scaffoldModules as any)[activeTab as string] && (() => {
                    const cfg = (scaffoldModules as any)[activeTab as string];
                    return (
                      <ModuleScaffoldScreen
                        key={`scaffold-${activeTab}`}
                        moduleId={activeTab as string}
                        title={cfg.title}
                        subtitle={cfg.subtitle}
                        icon={cfg.icon}
                        features={cfg.features}
                        sharedData={cfg.sharedData as any}
                      />
                    );
                  })()}
                </React.Suspense>
              )}
            </div>
          </div>
        </main>
        {/* Xem / tải tệp đính kèm dùng chung cho mọi màn (xemTep ở lib/xemTep) */}
        <KhungXemTep />
        {/* Trợ lý quy trình: nút nổi ở mọi màn (khách không có) */}
        {!isGuest && !(roles.includes('xuong_doi_tac') && !quyen.toanBo) && (
          <TroLyQuyTrinh
            tabDuoc={menuItems.filter(duocVao).map(i => i.id)}
            tenTab={Object.fromEntries(menuItems.map(i => [i.id, t(i.labelKey)]))}
            manHienTai={activeTab}
          />
        )}

        {/* Bottom Menu Navigation Bar for Mobile */}
        <nav className="bg-white border-t border-slate-200 fixed bottom-0 left-0 right-0 z-100 flex lg:hidden min-h-[60px] pb-safe shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.1)]" id="bottom-nav">
          <div className="mx-auto w-full max-w-lg flex items-center justify-around h-14 relative">

            {/* 5 FIXED SLOTS — QR centered, hidden buttons keep empty space */}
            {/* Slot 1: Dự Án */}
            <div className="flex-1 flex justify-center">
              <button
                onClick={() => {
                  handleTabClick('management');
                  setShowExtraMenu(false);
                }}
                className={`h-14 flex flex-col items-center justify-center space-y-0.5 transition-colors cursor-pointer ${activeTab === 'management' && !showExtraMenu ? 'text-indigo-600 font-extrabold' : 'text-slate-400'
                  }`}
              >
                <Layers size={18} />
                <span className="text-[9px] font-black uppercase tracking-tight">{t("Dự Án")}</span>
              </button>
            </div>

            {/* Slot 2: Kiểm Hàng (non-guest) / Lên Hàng (guest) */}
            <div className="flex-1 flex justify-center">
              {!isGuest ? (
              <button
                onClick={() => {
                  const item = menuItems.find(i => i.id === 'qc');
                  const allowed = duocVao(item);
                  if (allowed) {
                    handleTabClick('qc');
                    setShowExtraMenu(false);
                  } else {
                    alert('Tài khoản của bạn không được phân quyền Kiểm Hàng (Quản lý/QC)!');
                  }
                }}
                className={`h-14 flex flex-col items-center justify-center space-y-0.5 transition-colors relative cursor-pointer ${activeTab === 'qc' && !showExtraMenu ? 'text-indigo-600 font-extrabold' : 'text-slate-400'}`}
              >
                <div className="relative">
                  <ClipboardCheck size={18} />
                  {qcPendingCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-white animate-pulse">
                      {qcPendingCount}
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-black uppercase tracking-tight">{t("Kiểm Hàng")}</span>
              </button>
              ) : laCongTruong ? null : (
              <button
                onClick={() => {
                  handleTabClick('loading');
                  setShowExtraMenu(false);
                }}
                className={`h-14 flex flex-col items-center justify-center space-y-0.5 transition-colors relative cursor-pointer ${activeTab === 'loading' && !showExtraMenu ? 'text-indigo-600 font-extrabold' : 'text-slate-400'}`}
              >
                <div className="relative">
                  <Truck size={18} />
                  {guestProjectCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-white bg-slate-500 text-white">
                      {guestProjectCount}
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-black uppercase tracking-tight">{t("Lên Hàng")}</span>
              </button>
              )}
            </div>

            {/* Slot 3: Quét QR (Floating — centered) — công trường không có mục này */}
            <div className={laCongTruong ? 'hidden' : 'flex-1 flex justify-center relative'}>
              <button
                onClick={() => {
                  handleTabClick('scanner');
                  setShowExtraMenu(false);
                }}
                className={`absolute -top-12 w-[54px] h-[54px] rounded-full flex flex-col items-center justify-center transition-all shadow-lg active:scale-90 cursor-pointer border-4 border-white z-100 ${activeTab === 'scanner' && !showExtraMenu
                    ? 'bg-indigo-600 text-white shadow-indigo-300 shadow-md ring-2 ring-indigo-600/20'
                    : 'bg-indigo-500 hover:bg-indigo-600 text-white shadow-slate-300'
                  }`}
                disabled={isBackgroundLoadingProjects}
              >
                {isBackgroundLoadingProjects ? (
                  <Loader2 size={30} className="animate-spin" />
                ) : (
                  <ScanQrCode size={30} className="animate-pulse" />
                )}
              </button>
            </div>

            {/* Slot 4: Đóng Gói — công trường không có mục này */}
            <div className={laCongTruong ? 'hidden' : 'flex-1 flex justify-center'}>
              <button
                onClick={() => {
                  handleTabClick('packing');
                  setShowExtraMenu(false);
                }}
                className={`h-14 flex flex-col items-center justify-center space-y-0.5 transition-colors relative cursor-pointer ${activeTab === 'packing' && !showExtraMenu ? 'text-indigo-600 font-extrabold' : 'text-slate-400'
                  }`}
              >
                <div className="relative">
                  <Package size={18} />
                  {packingPendingCount > 0 && (
                    <span className={`absolute -top-1.5 -right-1.5 text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-white ${isGuest ? 'bg-slate-500 text-white' : 'bg-rose-500 text-white animate-pulse'}`}>
                      {packingPendingCount}
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-black uppercase tracking-tight">{t("Đóng Gói")}</span>
              </button>
            </div>

            {/* Slot 5: Thêm — menu mở rộng (khách/công trường có thêm ô Cài đặt bên trong) */}
            <div className="flex-1 flex justify-center">
              <button
                onClick={() => setShowExtraMenu(!showExtraMenu)}
                className={`h-14 flex flex-col items-center justify-center space-y-0.5 transition-colors relative cursor-pointer ${showExtraMenu ? 'text-indigo-600 font-extrabold' : 'text-slate-400'
                  }`}
              >
                <div className="relative">
                  <Menu size={18} />
                  {(() => {
                    const extraMenuBadgeCount = guestFilteredMenuItems
                      .filter(item => !['management', 'qc', 'scanner', 'packing'].includes(item.id))
                      .reduce((sum, item) => sum + getBadgeCount(item.id), 0);
                    return extraMenuBadgeCount > 0 ? (
                      <span className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-white animate-pulse">
                        {extraMenuBadgeCount}
                      </span>
                    ) : null;
                  })()}
                </div>
                <span className="text-[9px] font-black uppercase tracking-tight">{t("Thêm")}</span>
              </button>
            </div>

          </div>

          {/* Panel danh mục mở rộng bento Flat của showExtraMenu */}
          {showExtraMenu && (
            <>
              <div
                className="fixed inset-0 z-[45] bg-slate-900/40 backdrop-blur-xs transition-opacity"
                onClick={() => setShowExtraMenu(false)}
              />
              <div
                className="fixed bottom-[68px] left-4 right-4 bg-white rounded-lg border border-slate-200 shadow-2xl z-[50] overflow-hidden max-w-md mx-auto animate-in slide-in-from-bottom-4 duration-200"
              >
                <div className="bg-slate-900 px-4 py-3 flex items-center justify-between">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest font-sans">Danh mục mở rộng</span>
                  <button
                    onClick={() => setShowExtraMenu(false)}
                    className="text-slate-400 hover:text-white transition-colors cursor-pointer rounded-lg p-0.5"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="p-4 space-y-4 bg-slate-100 max-h-[60vh] overflow-y-auto">
                  {(() => {
                    // Dùng chung cấu trúc nhóm với sidebar để hai bản không lệch nhau
                    const anTrenThanhDuoi = ['management', 'qc', 'scanner', 'packing'];
                    const conLai = guestFilteredMenuItems.filter(item => !anTrenThanhDuoi.includes(item.id));

                    if (conLai.length === 0 && !isGuest) {
                      return (
                        <div className="text-center py-6 text-xs text-slate-400 uppercase font-black font-sans tracking-wide">
                          Không có chức năng mở rộng khả dụng
                        </div>
                      );
                    }

                    const veNut = (item: any) => {
                      const badgeCount = getBadgeCount(item.id);
                      return (
                        <button
                          key={item.id}
                          onClick={() => { handleTabClick(item.id as Tab); setShowExtraMenu(false); }}
                          className={`flex flex-col items-center justify-center p-3 rounded-lg bg-white border cursor-pointer transition-all active:scale-95 ${activeTab === item.id
                              ? 'border-indigo-600 ring-1 ring-indigo-600/10 shadow-xs'
                              : 'border-slate-200 hover:bg-slate-100'
                            }`}
                        >
                          <div className="relative mb-1.5 font-sans">
                            <div className={`p-2.5 rounded-lg ${item.color || 'bg-slate-500'} text-white`}>
                              {item.icon}
                            </div>
                            {badgeCount > 0 && (
                              <span className={`absolute -top-1.5 -right-1.5 text-[8px] font-black w-4.5 h-4.5 rounded-full flex items-center justify-center border border-white ${isGuest ? 'bg-slate-500 text-white' : 'bg-rose-500 text-white animate-pulse'}`}>
                                {badgeCount}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-black text-slate-700 uppercase tracking-tight text-center leading-tight font-sans">
                            {t(item.labelKey)}
                          </span>
                        </button>
                      );
                    };

                    // Gom theo nhóm, giữ đúng thứ tự menuOrder của sidebar
                    const khoi: React.ReactNode[] = [];
                    const daVe = new Set<string>();

                    // Khách / công trường: ô Cài đặt tài khoản nằm trong menu mở rộng
                    if (isGuest) {
                      khoi.push(
                        <div key="__cai-dat" className="grid grid-cols-3 gap-3">
                          <button
                            type="button"
                            onClick={() => { setShowGuestSettings(true); setShowExtraMenu(false); }}
                            className="flex flex-col items-center justify-center p-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer transition-all active:scale-95"
                          >
                            <div className="mb-1.5 p-2.5 rounded-lg bg-slate-600 text-white">
                              <Settings size={18} />
                            </div>
                            <span className="text-[10px] font-black text-slate-700 uppercase tracking-tight text-center leading-tight font-sans">
                              {t('Cài đặt')}
                            </span>
                          </button>
                        </div>
                      );
                    }

                    menuOrder.forEach(key => {
                      const group = menuGroups.find(g => g.id === key);
                      if (group) {
                        const con = group.childrenIds
                          .map(cid => conLai.find(x => x.id === cid))
                          .filter(Boolean) as typeof conLai;
                        if (con.length === 0) return;
                        con.forEach(c => daVe.add(c.id));
                        khoi.push(
                          <div key={group.id}>
                            <div className="flex items-center gap-2 mb-2 px-0.5">
                              <span className="text-slate-500">{group.icon}</span>
                              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest font-sans">
                                {t(group.labelKey)}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-3">{con.map(veNut)}</div>
                          </div>
                        );
                        return;
                      }
                      const item = conLai.find(x => x.id === key);
                      if (item && !daVe.has(item.id)) {
                        daVe.add(item.id);
                        // Mục đứng riêng: kẻ vạch phân cách để không bị hiểu nhầm là con của nhóm phía trên
                        khoi.push(
                          <div
                            key={item.id}
                            className={`grid grid-cols-3 gap-3 ${khoi.length > 0 ? 'pt-4 border-t border-slate-200' : ''}`}
                          >
                            {veNut(item)}
                          </div>
                        );
                      }
                    });

                    // Mục nào chưa nằm trong menuOrder thì dồn xuống cuối
                    const conThua = conLai.filter(x => !daVe.has(x.id));
                    if (conThua.length > 0) {
                      khoi.push(<div key="__khac" className="grid grid-cols-3 gap-3">{conThua.map(veNut)}</div>);
                    }

                    return khoi;
                  })()}
                </div>
              </div>
            </>
          )}
        </nav>

        {showProfileModal && (
          <UserProfileModal
            profile={userProfile || { uid: user?.uid || '', displayName: '', email: '' } as any}
            isGuest={isGuest}
            onClose={() => setShowProfileModal(false)}
          />
        )}
        {isGuest && (
          <GuestSettingsModal
            isOpen={showGuestSettings}
            onClose={() => setShowGuestSettings(false)}
          />
        )}

        {/* Nút nổi di động để chuyển nhanh giữa Thống Kê và Kế Hoạch */}
        {(activeTab === 'stats' || activeTab === 'planning') && (
          <div className="fixed bottom-20 right-4 z-[110] lg:hidden" id="mobile-toggle-fab-container">
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => {
                if (activeTab === 'stats') {
                  handleTabClick('planning');
                } else {
                  handleTabClick('stats');
                }
              }}
              className={`w-12 h-12 rounded-xl flex items-center justify-center text-white shadow-lg transition-all border border-transparent cursor-pointer ${activeTab === 'stats'
                  ? 'bg-emerald-600 shadow-emerald-600/20 active:bg-emerald-700'
                  : 'bg-indigo-600 shadow-indigo-600/20 active:bg-indigo-700'
                }`}
              title={activeTab === 'stats' ? "Chuyển sang Kế Hoạch" : "Chuyển sang Thống Kê"}
            >
              {activeTab === 'stats' ? <ListTodo size={20} /> : <BarChart3 size={20} />}
            </motion.button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Khung chờ của phân hệ Kỹ thuật — hiện ngay lập tức khi bấm vào menu */
function KhungChoKyThuat() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="bg-white border border-gray-100 rounded-lg p-4 h-24" />
        ))}
      </div>
      <div className="h-10 bg-white border border-gray-100 rounded-lg" />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map(i => (
          <div key={i} className="bg-white border border-gray-100 rounded-lg h-44" />
        ))}
      </div>
    </div>
  );
}

function AppContent() {
  const { user, login, loading, logout, role, roles, isGuest } = useAuth();
  const [yeuCauPlugin, setYeuCauPlugin] = useState(docYeuCauPlugin);
  const [isQuickScanPage, setIsQuickScanPage] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname;
    if (path === '/nhapnhanh' || params.get('page') === 'nhapnhanh') {
      setIsQuickScanPage(true);
    }
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center space-y-4" id="loading-screen">
        <motion.div
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
          className="w-20 h-20 flex items-center justify-center"
          id="loading-logo"
        >
          <div className="w-20 h-20 rounded-lg bg-indigo-600 flex items-center justify-center">
            <span className="text-white text-3xl font-black tracking-tight">D</span>
          </div>
        </motion.div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 animate-pulse">EASYSYSTEM LOADING</p>
      </div>
    );
  }

  if (isQuickScanPage) {
    if (!user) {
      return (
        <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-lg shadow-sm p-8 space-y-6">
            <div className="flex flex-col items-center space-y-3">
              <div className="bg-indigo-100 text-indigo-600 border border-indigo-100 p-3 rounded-lg flex items-center justify-center">
                <ScanQrCode size={28} />
              </div>
              <div className="text-center">
                <h1 className="text-lg font-black text-slate-800 uppercase tracking-tight font-sans">Quét Mã Đối Chiếu</h1>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1">Đăng nhập để sử dụng tính năng Lưu & Đối Chiếu</p>
              </div>
            </div>
            <div className="h-px bg-slate-100"></div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Hệ thống quản lý EASYSYSTEM. Vui lòng sử dụng tài khoản Google của bạn để truy cập tính năng Quét QR Nhập Nhanh & Đối Chiếu Cấu Kiện.
            </p>
            <button
              onClick={login}
              type="button"
              className="w-full bg-indigo-600 hover:bg-slate-900 text-white font-black py-4 px-4 rounded-lg flex items-center justify-center space-x-3 transition-colors active:scale-[0.98] uppercase text-[11px] tracking-widest cursor-pointer"
            >
              <LogOut size={16} className="rotate-180" />
              <span>Đăng nhập với Google</span>
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-slate-100 transition-colors duration-300">
        <React.Suspense fallback={<KhungChoMan />}>
          <QuickScannerScreen
            onBack={() => {
              setIsQuickScanPage(false);
              window.history.replaceState({}, '', '/');
            }}
          />
        </React.Suspense>
      </div>
    );
  }

  // Check for admin/pending - kiểm tra cả role (string) và roles (array)
  const hasApprovedRole = (role && role !== 'pending') || (roles && roles.some(r => r !== 'pending'));
  if (user && !hasApprovedRole) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-6 text-center space-y-8">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 25, ease: "linear" }}
          className="w-24 h-24 bg-white rounded-3xl shadow-none flex items-center justify-center text-indigo-600 border border-slate-200"
        >
          <Clock size={48} />
        </motion.div>
        <div className="space-y-4 max-w-sm w-full">
          <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">Đang Chờ Phê Duyệt</h2>
          <div className="p-6 bg-white rounded-3xl border border-slate-200 space-y-6">
            <div>
              <p className="text-sm text-slate-900 font-black uppercase tracking-tight mb-1">
                {user.displayName}
              </p>
              <p className="text-[11px] text-slate-400 font-bold uppercase tracking-widest">
                {user.email}
              </p>
            </div>
            <div className="h-px bg-slate-100"></div>
            <p className="text-[11px] text-orange-500 font-black uppercase leading-relaxed tracking-wide">
              Tài khoản bạn chưa được kích hoạt.<br />Vui lòng liên hệ Admin.
            </p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex items-center space-x-2 text-slate-400 hover:text-red-500 transition-colors font-black uppercase text-[10px] tracking-widest bg-white px-6 py-3 rounded-full border border-slate-100 shadow-none"
        >
          <LogOut size={16} />
          <span>Đăng xuất tài khoản</span>
        </button>
      </div>
    );
  }

  // Plugin EasyCabinet xin dùng tài khoản đang mở (chỉ tài khoản nhân viên, không áp dụng khách hàng)
  if (user && yeuCauPlugin && !isGuest && !user.isAnonymous) {
    return <ChoPhepPlugin yeuCau={yeuCauPlugin} onDong={() => { xoaYeuCauPlugin(); setYeuCauPlugin(null); }} />;
  }

  return user ? <MainScreen /> : <LoginScreen />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
      <PwaInstallPrompt />
    </AuthProvider>
  );
}
