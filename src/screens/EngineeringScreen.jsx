import { useState, useEffect, useMemo, useRef, useCallback, createContext, useContext } from "react";
import { installEngineeringStorage, luuFileKyThuat } from "../lib/engineeringStorage";
import { loadProjectExtrasVaMoc, saveProjectExtras } from "../lib/engineeringProjectStore";
import { moTepHoSoDuAn, tepCoNoiDung } from "../lib/engineeringData";
import { docBangBom, gopTheoMa, soSanhBom, ghiBomChoCungUng, thongBaoCanDatThem, thongBaoDuTam, ganSoBomTam, thuongHieuBom, NHOM_GCN, TEN_NHOM_GCN } from "../lib/bomDuAn";
import { maVatTuHienThi } from '../lib/maVatTuHienThi';
import { maGCNChuan, chuanHoaMaGCN } from '../lib/giaCongNgoai';
import { duyetMaVatTu } from '../lib/danhMucVatTu';
import { readUrlParam, writeUrlParam } from '../lib/deepLink';

// Module gốc viết cho window.storage của môi trường artifact.
// Cài bản tương thích chạy trên Firestore trước khi bất kỳ hook nào gọi tới.
installEngineeringStorage();
import * as XLSX from "xlsx";
import { FormThemVatTu } from "../components/ChonVatTu";
import { OTimVatTu } from "../components/OTimVatTu";
import { locVatTuTheoBoLoc } from "../lib/locVatTu";
import { ThanhLocVatTu, useBoLocVatTu } from "../components/ThanhLocVatTu";
import { khoaVatTu, timTonKho, tachThuongHieu } from "../lib/thuongHieu";
import { useDaDNVT, useGiuTon, timDaDNVT, duDNVTChoDieuChinh, lienKetDieuChinhDNVT } from "../lib/daDeNghiVatTu";
import { moManLienKet } from "../lib/lienKet";
import { canCapNhatHoSo, thayDoiCanXuLy } from "../lib/boqNhaMayKT";
import {
  FolderKanban, Plus, X, Check, ChevronLeft, Search, CalendarDays, User,
  FileText, Boxes, ListChecks, Cpu, UploadCloud, Paperclip, Trash2,
  CheckCircle2, Circle, Clock, MessageSquare, ArrowRight, ShieldCheck,
  AlertCircle, Download, Layers, Send, PenSquare, Users, KeyRound,
  UserPlus, LogOut, Lock, Ban, RotateCcw, FileSpreadsheet, FileUp, Pencil, Eye, EyeOff, Link2,
} from "lucide-react";

/* ----------------------------------------------------------------------
   TOKENS
------------------------------------------------------------------------*/
// Dùng chung hệ màu và font của Draco ERP để module không lạc lõng
// so với các mục khác. Đổi ở đây là cả module đổi theo.
const COLOR = {
  paper: "#F4F4F6",        // nền nội dung — slate-100
  paperDeep: "#E6E6EA",    // nền chìm — slate-200
  ink: "#121218",          // chữ chính — slate-900
  inkSoft: "#6B6B77",      // chữ phụ — slate-500
  line: "#E6E6EA",         // đường kẻ — slate-200
  lineStrong: "#CBCBD3",   // đường kẻ đậm — slate-300
  blueprint: "#2249F5",    // cobalt — màu hành động chính
  blueprintSoft: "#DCE5FF",
  accent: "#2249F5",       // điểm nhấn dùng chung cobalt
  accentSoft: "#DCE5FF",
  success: "#06BC82",      // bạc hà
  successSoft: "#D2FBEC",
  danger: "#ED4522",       // san hô
  dangerSoft: "#FFE1D8",
  amber: "#D97706",        // nắng
  amberSoft: "#FFEFC9",
};

const FONT_DISPLAY = "'Be Vietnam Pro', sans-serif";
const FONT_HEAD = "'Be Vietnam Pro', sans-serif";
const FONT_BODY = "'Plus Jakarta Sans', sans-serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

// Kho lưu chia file lớn thành nhiều mảnh (engineeringStorage) nên giới hạn theo dung lượng thực tế cần dùng
const MAX_FILE_BYTES = 15 * 1024 * 1024;

/* ----------------------------------------------------------------------
   DOSSIER PART DEFINITIONS  (Bước 5 — Hồ sơ sản xuất chính thức)
------------------------------------------------------------------------*/
const DOSSIER_PARTS = [
  { key: "bom", label: "BOM", full: "Bảng kê vật tư (BOM)", icon: Boxes },
  { key: "checklist", label: "Checklist", full: "Checklist cấu kiện", icon: ListChecks },
  { key: "assembly", label: "Bản vẽ lắp ráp", full: "Bản vẽ hướng dẫn lắp ráp", icon: Layers },
  { key: "cnc", label: "File CNC", full: "File CNC nesting", icon: Cpu },
];

const STEP_LABELS = ["Dựng bản vẽ sản xuất (File 3D)", "Hồ sơ sản xuất chính thức"];
const STEP_LABELS_SHORT = ["Bản vẽ 3D", "Hồ sơ SX"];
// Bỏ bước Phát hành: hồ sơ được duyệt đủ 4/4 sẽ tự phát hành lên hệ thống
const STEP_NUMBERS = [4, 5];

/* ----------------------------------------------------------------------
   ROLES & PERMISSIONS
------------------------------------------------------------------------*/
const ROLE_META = {
  admin: { label: "Admin", bg: COLOR.ink, fg: "#fff" },
  leader: { label: "Trưởng KT", bg: COLOR.blueprintSoft, fg: COLOR.blueprint },
  ktv: { label: "NV kỹ thuật", bg: COLOR.paperDeep, fg: COLOR.inkSoft },
  xem: { label: "Chỉ xem", bg: COLOR.paperDeep, fg: COLOR.inkSoft },
};
/** Ai được tải file / sửa dữ liệu trong phân hệ: nhân viên kỹ thuật, trưởng kỹ thuật, admin */
const coTheTaiLen = (role) => role === "ktv" || role === "leader" || role === "admin";
/** Người chỉ được xem (phòng ban khác mở phân hệ Kỹ thuật): mọi ô tải lên / sửa bị khoá */
const QuyenKTContext = createContext({ chiXem: false, duyetVatTu: false, tenNguoiDuyet: "" });
/** Danh mục nhà cung cấp dùng cho cột Mã NCC của BOM */
const NCCContext = createContext([]);
const isLeaderRole = (role) => role === "leader" || role === "admin";
const isAdminRole = (role) => role === "admin";

// Ánh xạ vai trò từ user CRM (admin, mod_x1, mod_x2, mod_qc, member...) sang
// 3 cấp quyền nội bộ của module này (admin | leader | ktv). Chỉnh lại bảng này
// nếu CRM đổi tên vai trò.
const CRM_ROLE_MAP = { admin: "admin", mod_x1: "leader" };
const VAI_TRO_CU = ["admin", "mod_x1", "mod_x2", "mod_qc", "member", "pending", "qc", "guest"];
/**
 * Vai trò mới (Nhân sự & phân quyền): Trưởng kỹ thuật = leader (kiểm, duyệt từng tiêu chí),
 * NV kỹ thuật = ktv (tải bản vẽ, lập hồ sơ), CEO/Admin = admin; phòng ban khác chỉ xem.
 * Tài khoản chưa chuyển sang vai trò mới giữ cách ánh xạ cũ.
 */
function mapCrmRole(crmRole, roles, chucDanh) {
  const ds = Array.isArray(roles) ? roles : [];
  if (ds.includes("admin") || ds.includes("ceo")) return "admin";
  if (ds.includes("technical_manager")) return "leader";
  if (ds.includes("technical_staff")) return "ktv";
  const heMoi = ds.some((r) => !VAI_TRO_CU.includes(r));
  if (heMoi) {
    // Tài khoản đã chuyển sang hệ vai trò mới nhưng chưa có mã kỹ thuật (vd dùng mã vị trí
    // `vt_truong_phong_ky_thuat` hoặc chỉ có chức danh): trước đây rơi vào "Chỉ xem" nên
    // trưởng kỹ thuật không thêm/phát hành được BOM. Dùng chức danh/mã vị trí để nhận diện.
    const don = ds.map((r) => String(r || "").trim().toLowerCase().replace(/[\s-]+/g, "_"));
    const chuc = String(chucDanh || "").trim().toLowerCase();
    const kyThuat = don.some((r) => r.includes("ky_thuat") || r.includes("technical"))
      || chuc.includes("kỹ thuật") || chuc.includes("ky thuat");
    if (kyThuat) {
      const truong = don.some((r) => r.includes("truong") || r.includes("manager") || r.includes("leader"))
        || chuc.includes("trưởng") || chuc.includes("truong");
      return truong ? "leader" : "ktv";
    }
    return "xem";
  }
  return CRM_ROLE_MAP[crmRole] || "ktv";
}

function RoleBadge({ role }) {
  const m = ROLE_META[role] || ROLE_META.ktv;
  return <Pill bg={m.bg} fg={m.fg}>{m.label}</Pill>;
}

/* ----------------------------------------------------------------------
   AUTH — lightweight client-side accounts
   (No server: passwords are salted + SHA-256 hashed before storage, but
   this is a convenience gate for an internal tool, not production-grade security.)
------------------------------------------------------------------------*/
async function randomSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(salt + ":" + password));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function makeUser({ name, username, password, role, createdBy }) {
  const salt = await randomSalt();
  const passwordHash = await hashPassword(password, salt);
  return {
    id: "usr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
    name, username: username.trim().toLowerCase(), role, status: "active",
    salt, passwordHash, createdAt: today(), createdBy,
  };
}
/**
 * State gắn với kho lưu trữ, tối ưu cho tốc độ mở màn hình:
 * - enabled = false thì không đụng tới mạng (khi dữ liệu đã có sẵn từ CRM)
 * - chỉ đọc một lần, chặn hiệu ứng chạy hai lần của React
 * - chỉ ghi khi giá trị thực sự đổi, không ghi ngược ngay sau khi vừa đọc
 */
function usePersistedState(key, shared, taoMacDinh, enabled = true) {
  const [value, setValue] = useState(null);
  const daNapRef = useRef(false);
  const dangNapRef = useRef(false);
  const banLuuRef = useRef(null);

  useEffect(() => {
    if (!enabled) {
      setValue(taoMacDinh());
      daNapRef.current = true;
      return;
    }
    if (dangNapRef.current) return; // chặn lần chạy thứ hai của React
    dangNapRef.current = true;
    (async () => {
      let raw = null;
      try { raw = await window.storage.get(key, shared); } catch { raw = null; }
      const val = raw ? JSON.parse(raw.value) : taoMacDinh();
      banLuuRef.current = JSON.stringify(val);
      setValue(val);
      daNapRef.current = true;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, shared]);

  useEffect(() => {
    if (!enabled || !daNapRef.current || value === null) return;
    const chuoi = JSON.stringify(value);
    if (chuoi === banLuuRef.current) return; // không đổi thì không ghi
    banLuuRef.current = chuoi;
    window.storage.set(key, chuoi, shared).catch(() => {});
  }, [value, enabled, key, shared]);

  return [value, setValue];
}

function useUsers(enabled = true) {
  return usePersistedState("draco-users-v1", true, () => [], enabled);
}

function useSession(enabled = true) {
  const [phien, setPhien] = usePersistedState("draco-session", false, () => null, enabled);
  return [phien && phien.userId ? phien.userId : phien, (id) => setPhien(id ? { userId: id } : null)];
}

function useMaterialCatalog(enabled = true) {
  return usePersistedState("draco-material-catalog-v1", true, () => seedCatalog(), enabled);
}

/* ----------------------------------------------------------------------
   FACTORIES
------------------------------------------------------------------------*/
const blankDocState = () => ({
  assignee: "",
  files: [],
  items: [], // structured line items (used by the BOM dossier part)
  status: "not_started", // not_started | in_progress | approved | changes_requested
  comments: [],
});

const blankComponent = (code) => ({
  id: "cmp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
  code,
  name: "",
  materialGroup: "",
  materialCode: "",
  note: "",
  zone: "",
  length: "",
  width: "",
  height: "",
  createdAt: today(),
  drawing: blankDocState(),
  dossier: {
    bom: blankDocState(),
    checklist: blankDocState(),
    assembly: blankDocState(),
    cnc: blankDocState(),
  },
  released: { at: null, by: "" },
});

function today() {
  return new Date().toISOString().slice(0, 10);
}

/* ----------------------------------------------------------------------
   PROJECT CODE — built from customer + project name abbreviations
------------------------------------------------------------------------*/
function autoAbbrev(text) {
  const stripped = (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d");
  const words = stripped.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  return words.map((w) => w[0]).join("").toUpperCase().slice(0, 6);
}
function blankBomItem() {
  return { id: "bi_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), groupCode: "", materialCode: "", quantity: "", brandCode: "", brandName: "", note: "" };
}
/* Mục GIA CÔNG NGOÀI trên BOM: đặc thù thiết kế từng dự án — nhóm sản phẩm "Gia công ngoài" (GCN), nhập tay mã / tên / ĐVT,
   không tra danh mục vật tư, đính kèm bản vẽ / tài liệu (tepDinhKem) đi theo sang đề nghị gia công ngoài của xưởng. */
/** Mã tự đặt cho mục gia công ngoài: GCN-<mã dự án>-<2 ký tự đầu của 2 chữ đầu trong tên>.
 *  Chưa có tên thì GCN-<mã dự án>; trùng mã thì thêm số (-2, -3…). Sửa tay được. */
function maGCNMoi(items, projectCode, materialName, boQuaId) {
  const dsMa = (items || []).filter((i) => i.id !== boQuaId).map((i) => i.materialCode);
  return maGCNChuan(projectCode, materialName, dsMa);
}
/** Dòng gia công ngoài chưa đủ thông tin nhập tay để phát hành */
function dongGCNThieu(items) {
  return (items || []).filter((it) => it.giaCongNgoai && Number(it.quantity) > 0 && (!String(it.materialCode || "").trim() || !String(it.materialName || "").trim() || !String(it.unit || "").trim()));
}
/** Cột chuẩn của form BOM tạm / BOM chính — dùng chung cho xuất, form mẫu và bộ đọc */
const COT_BOM_KT = ["STT", "Mã nhóm sản phẩm", "Mã sản phẩm", "Tên sản phẩm", "ĐVT", "Số lượng", "Mã thương hiệu", "Tên thương hiệu", "Gia công ngoài", "Ghi chú"];
/** Mã / Tên thương hiệu của dòng BOM: dòng chưa ghi thì lấy theo danh mục (mã thương hiệu = mã màu / mã hàng của hãng) */
// Dòng cũ chỉ có brandCode (khi đó là tên hãng); dòng mới có brandCode = mã thương hiệu, brandName = tên thương hiệu
// Cột "Mã VL theo NCC" đã gộp vào Mã thương hiệu: dòng cũ còn ghi mã đó thì dùng làm mã thương hiệu
const maTHCua = (it, mat) => {
  const cu = maVLNCC(it);
  if (it.brandName !== undefined) return it.brandCode || cu || (it.brandName ? "" : (mat ? mat.maThuongHieu || "" : ""));
  return it.brandCode ? cu : (cu || (mat ? mat.maThuongHieu || "" : ""));
};
const tenTHCua = (it, mat) => (it.brandName !== undefined
  ? (it.brandCode || it.brandName ? it.brandName || "" : (mat ? mat.brand || "" : ""))
  : (it.brandCode || (mat ? mat.brand || "" : "")));
/** Dữ liệu cũ: mã vật liệu theo NCC (maVatTuNCC) — nay là Mã thương hiệu. supplierCode cũ là mã nhà cung cấp, không dùng */
function maVLNCC(it) { return (it && String(it.maVatTuNCC || "").trim()) || ""; }
const BE_RONG_BOM_KT = [{ wch: 5 }, { wch: 18 }, { wch: 18 }, { wch: 32 }, { wch: 8 }, { wch: 10 }, { wch: 16 }, { wch: 26 }, { wch: 14 }, { wch: 24 }];
function blankChecklistItem() {
  return { id: "ci_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), content: "", result: "", note: "" };
}
const CHECKLIST_TEMPLATE = [
  "Kích thước cấu kiện khớp với bản vẽ sản xuất đã duyệt",
  "Vật liệu, độ dày đúng theo BOM",
  "Quy cách gia công (khoan, phay, bo cạnh) đầy đủ, đúng yêu cầu",
  "Số lượng chi tiết khớp với BOM",
  "Phụ kiện đi kèm đầy đủ, đúng chủng loại",
  "Bề mặt hoàn thiện (sơn/PU/veneer) đạt yêu cầu",
  "Đóng gói, dán nhãn / mã cấu kiện đúng quy định",
];

/* ----------------------------------------------------------------------
   SEED DATA
------------------------------------------------------------------------*/
function seedCatalog() {
  return [
    { id: "mat_1", groupCode: "MG-MDF", groupName: "Ván MDF", materialCode: "MDF-MEL-18-TRANG", materialName: "MDF phủ Melamine 18mm - Trắng", unit: "Tấm", supplier: "An Cường" },
    { id: "mat_2", groupCode: "MG-MDF", groupName: "Ván MDF", materialCode: "MDF-MEL-18-VANGO", materialName: "MDF phủ Melamine 18mm - Vân gỗ", unit: "Tấm", supplier: "An Cường" },
    { id: "mat_3", groupCode: "MG-VENEER", groupName: "Veneer gỗ tự nhiên", materialCode: "VNR-SOI-TN", materialName: "Veneer Sồi tự nhiên", unit: "m²", supplier: "Minh Phát Veneer" },
    { id: "mat_4", groupCode: "MG-VENEER", groupName: "Veneer gỗ tự nhiên", materialCode: "VNR-ASH-TN", materialName: "Veneer Ash tự nhiên", unit: "m²", supplier: "Minh Phát Veneer" },
    { id: "mat_5", groupCode: "MG-PHUKIEN", groupName: "Phụ kiện", materialCode: "PK-BANLE-GIAMCHAN", materialName: "Bản lề giảm chấn", unit: "Cái", supplier: "Hafele" },
    { id: "mat_6", groupCode: "MG-PHUKIEN", groupName: "Phụ kiện", materialCode: "PK-RAY-BI", materialName: "Ray bi giảm chấn", unit: "Bộ", supplier: "Hafele" },
  ];
}


// Dữ liệu quy trình do module này quản lý (BOQ, shop drawings, BOM tạm, cấu kiện) —
// tách riêng khỏi thông tin gốc của dự án (mã, tên, khách hàng, leader, deadline)
// vì thông tin gốc có thể đến từ Danh Sách Dự Án của CRM khi tích hợp.
/** Tiêu chí kiểm bản vẽ sản xuất — phải đạt hết mới được phê duyệt */
const TIEU_CHI_BAN_VE = [
  { key: "kichthuoc", label: "Kích thước tổng thể khớp BOQ và shop drawing đã duyệt" },
  { key: "vattu", label: "Vật liệu, mã vật tư khớp danh mục và BOM tạm" },
  { key: "lienket", label: "Liên kết, bản lề, ray trượt đúng chủng loại và vị trí" },
  { key: "cnc", label: "Bản vẽ đủ thông tin để xuất file CNC (lỗ khoan, rãnh, cạnh)" },
  { key: "lapdat", label: "Thứ tự lắp ráp và dung sai lắp đặt hợp lý" },
  { key: "dinhdang", label: "Đúng định dạng, tỷ lệ và khung tên bản vẽ theo quy chuẩn" },
];

function blankBanVeSanXuat() {
  return {
    files: [],
    uploadedBy: "",
    uploadedAt: null,
    // Kết quả kiểm từng tiêu chí: null chưa kiểm, true đạt, false không đạt
    checklist: {},
    ghiChuKiem: "",
    approvedAt: null,
    approvedBy: "",
  };
}

function blankProjectExtras() {
  return {
    boq: { files: [], uploadedBy: "", uploadedAt: null },
    shopDrawings: { files: [], uploadedBy: "", uploadedAt: null },
    bomTam: { files: [], uploadedBy: "", uploadedAt: null, note: "", items: [] },
    banVeSanXuat: blankBanVeSanXuat(),
    components: [],
  };
}

/**
 * Bật/tắt dự án mẫu của riêng phân hệ Kỹ thuật (chỉ dùng khi chưa tích hợp với
 * Quản lý dự án). Để false thì phân hệ mở lên trống, tự khai báo từ đầu.
 */
const DU_LIEU_MAU_KY_THUAT = false;

/**
 * Màn Quản lý kỹ thuật mặc định ẩn dự án cũ: tạo trước mốc ngày này, hoặc cùng
 * đợt với dự án mốc — xem nút "Hiện toàn bộ" để mở lại.
 */
const TU_NGAY_DU_AN_KY_THUAT = "2026-11-01";
const MA_DU_AN_MOC_KY_THUAT = "BCO026_BOMA1";

function seedProjects() {
  const p1 = {
    id: "prj_seed_1",
    code: "RSV-NTB",
    customerName: "Riverside Villas",
    name: "Nội thất Villa Riverside - Khu B",
    leader: "Trần Long",
    createdAt: "2026-08-01",
    deadline: "2026-09-05",
    boq: {
      files: [fileMeta("BOQ_RiversideB_rev2.xlsx", 84200)], uploadedBy: "Trần Long", uploadedAt: "2026-08-01",
    },
    shopDrawings: {
      files: [fileMeta("ShopDrawing_RiversideB_approved.pdf", 2100000)], uploadedBy: "Trần Long", uploadedAt: "2026-08-01",
    },
    bomTam: {
      files: [fileMeta("BOM_tam_RiversideB.xlsx", 51200)], uploadedBy: "Trần Long", uploadedAt: "2026-08-02",
      note: "BOM tạm để đặt hàng ván MDF & phụ kiện trước.",
      items: [
        { id: "bi_seed_1", groupCode: "MG-MDF", materialCode: "MDF-MEL-18-TRANG", quantity: 40, note: "Đặt trước cho đợt 1" },
        { id: "bi_seed_2", groupCode: "MG-PHUKIEN", materialCode: "PK-BANLE-GIAMCHAN", quantity: 120, note: "" },
      ],
    },
    components: [],
  };

  const c1 = blankComponent("RSV-NTB-CK01");
  c1.name = "Tủ bếp dưới - module 1";
  c1.materialGroup = "MG-MDF";
  c1.materialCode = "MDF-MEL-18-TRANG";
  c1.note = "Ưu tiên sản xuất trước, giao đợt 1.";
  c1.zone = "Bếp";
  c1.length = 3200; c1.width = 600; c1.height = 850;
  c1.drawing = {
    assignee: "Ngọc Hân",
    files: [fileMeta("BV_SX_CK01_v02.dwg", 340000)],
    items: [],
    status: "approved",
    comments: [
      { author: "Ngọc Hân", text: "Đã dựng hình theo shop drawing, gửi Leader duyệt.", date: "2026-08-03", kind: "comment" },
      { author: "Trần Long", text: "Duyệt bản vẽ. Kích thước khớp BOQ.", date: "2026-08-04", kind: "approve" },
    ],
  };
  c1.dossier.bom = {
    assignee: "Ngọc Hân", files: [], status: "approved",
    items: [
      { id: "bi_seed_3", groupCode: "MG-MDF", materialCode: "MDF-MEL-18-TRANG", quantity: 6, note: "Thân tủ + cánh" },
      { id: "bi_seed_4", groupCode: "MG-PHUKIEN", materialCode: "PK-RAY-BI", quantity: 4, note: "Ngăn kéo" },
    ],
    comments: [{ author: "Trần Long", text: "BOM khớp bản vẽ, duyệt.", date: "2026-08-06", kind: "approve" }],
  };
  c1.dossier.checklist = { assignee: "Ngọc Hân", files: [], status: "approved",
    items: [
      { id: "ci_seed_1", content: CHECKLIST_TEMPLATE[0], result: "pass", note: "" },
      { id: "ci_seed_2", content: CHECKLIST_TEMPLATE[1], result: "pass", note: "" },
      { id: "ci_seed_3", content: CHECKLIST_TEMPLATE[3], result: "pass", note: "" },
    ],
    comments: [{ author: "Trần Long", text: "Đạt.", date: "2026-08-06", kind: "approve" }] };
  c1.dossier.assembly = { assignee: "Minh Đức", files: [fileMeta("HuongDanLapRap_CK01.pdf", 410000)], items: [], status: "in_progress",
    comments: [{ author: "Minh Đức", text: "Đã upload hướng dẫn lắp ráp, nhờ Leader xem giúp.", date: "2026-08-07", kind: "comment" }] };
  c1.dossier.cnc = { assignee: "Minh Đức", files: [], items: [], status: "changes_requested",
    comments: [
      { author: "Minh Đức", text: "Đã nộp file nesting v1.", date: "2026-08-06", kind: "comment" },
      { author: "Trần Long", text: "Chưa tính chiều vân gỗ, làm lại nesting.", date: "2026-08-07", kind: "reject" },
    ] };

  const c2 = blankComponent("RSV-NTB-CK02");
  c2.name = "Tủ áo phòng master";
  c2.materialGroup = "MG-VENEER";
  c2.materialCode = "VNR-SOI-TN";
  c2.zone = "Phòng ngủ master";
  c2.length = 2400; c2.width = 600; c2.height = 2400;
  c2.drawing = { assignee: "Ngọc Hân", files: [], items: [], status: "in_progress",
    comments: [{ author: "Ngọc Hân", text: "Đang dựng hình, dự kiến xong 10/08.", date: "2026-08-08", kind: "comment" }] };

  p1.components = [c1, c2];

  return [p1];
}

function fileMeta(name, size) {
  return { id: "f_" + Math.random().toString(36).slice(2, 9), name, size, type: guessType(name), uploadedAt: today() };
}
function guessType(name) {
  const ext = name.split(".").pop().toLowerCase();
  return ext;
}

/* ----------------------------------------------------------------------
   HELPERS
------------------------------------------------------------------------*/
function formatBytes(b) {
  if (!b && b !== 0) return "";
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + " KB";
  return (b / (1024 * 1024)).toFixed(1) + " MB";
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const d = new Date(dateStr); d.setHours(0, 0, 0, 0);
  return Math.round((d - t) / 86400000);
}

function genComponentCode(project) {
  const n = project.components.length + 1;
  return `${project.code}-CK${String(n).padStart(2, "0")}`;
}

function dossierAllApproved(dossier) {
  return DOSSIER_PARTS.every((p) => dossier[p.key].status === "approved");
}
function dossierAnyChangesRequested(dossier) {
  return DOSSIER_PARTS.some((p) => dossier[p.key].status === "changes_requested");
}
function dossierProgress(dossier) {
  return DOSSIER_PARTS.filter((p) => dossier[p.key].status === "approved").length;
}

function componentStep(cmp) {
  if (cmp.released.at) return 3;
  if (!( cmp.drawing.status === "approved")) return 0;
  if (!dossierAllApproved(cmp.dossier)) return 1;
  return 2;
}

const STATUS_META = {
  not_started: { label: "Chưa bắt đầu", bg: COLOR.paperDeep, fg: COLOR.inkSoft, icon: Circle },
  in_progress: { label: "Chờ duyệt", bg: COLOR.amberSoft, fg: COLOR.amber, icon: Clock },
  approved: { label: "Đã duyệt", bg: COLOR.successSoft, fg: COLOR.success, icon: CheckCircle2 },
  changes_requested: { label: "Yêu cầu sửa", bg: COLOR.dangerSoft, fg: COLOR.danger, icon: AlertCircle },
};

/* ----------------------------------------------------------------------
   SMALL UI PRIMITIVES
------------------------------------------------------------------------*/
function Pill({ children, bg, fg }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap" style={{ background: bg, color: fg, fontFamily: FONT_BODY }}>
      {children}
    </span>
  );
}
function StatusPill({ status }) {
  const m = STATUS_META[status];
  const Icon = m.icon;
  return <Pill bg={m.bg} fg={m.fg}><Icon size={11} />{m.label}</Pill>;
}
function IconBtn({ onClick, children, title }) {
  return (
    <button onClick={onClick} title={title} className="inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors" style={{ color: COLOR.inkSoft }}
      onMouseEnter={(e) => (e.currentTarget.style.background = COLOR.paperDeep)}
      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
      {children}
    </button>
  );
}
function TextField({ label, value, onChange, placeholder, mono, type = "text", disabled }) {
  return (
    <label className="flex flex-col gap-1">
      {label && <span className="text-xs uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>{label}</span>}
      <input type={type} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="px-3 py-2 rounded-lg outline-none text-sm"
        style={{ background: disabled ? COLOR.paperDeep : "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink, fontFamily: mono ? FONT_MONO : FONT_BODY }}
        onFocus={(e) => (e.currentTarget.style.borderColor = COLOR.blueprint)}
        onBlur={(e) => (e.currentTarget.style.borderColor = COLOR.line)} />
    </label>
  );
}
function TextArea({ label, value, onChange, placeholder, rows = 3 }) {
  return (
    <label className="flex flex-col gap-1">
      {label && <span className="text-xs uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>{label}</span>}
      <textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={rows}
        className="px-3 py-2 rounded-lg outline-none text-sm resize-none"
        style={{ background: "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink, fontFamily: FONT_BODY }}
        onFocus={(e) => (e.currentTarget.style.borderColor = COLOR.blueprint)}
        onBlur={(e) => (e.currentTarget.style.borderColor = COLOR.line)} />
    </label>
  );
}
function PrimaryButton({ children, onClick, disabled, icon: Icon, tone = "accent" }) {
  const bg = disabled ? COLOR.lineStrong : tone === "success" ? COLOR.success : tone === "danger" ? COLOR.danger : COLOR.accent;
  return (
    <button onClick={onClick} disabled={disabled} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
      style={{ background: bg, color: "#fff", fontFamily: FONT_BODY, opacity: disabled ? 0.6 : 1, cursor: disabled ? "not-allowed" : "pointer" }}>
      {Icon && <Icon size={15} />}{children}
    </button>
  );
}
function GhostButton({ children, onClick, icon: Icon, disabled }) {
  return (
    <button onClick={onClick} disabled={disabled} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
      style={{ background: "transparent", color: disabled ? COLOR.lineStrong : COLOR.ink, border: `1px solid ${COLOR.lineStrong}`, fontFamily: FONT_BODY, opacity: disabled ? 0.6 : 1, cursor: disabled ? "not-allowed" : "pointer" }}>
      {Icon && <Icon size={15} />}{children}
    </button>
  );
}
function LockNote({ children }) {
  return <p className="text-[11px] mt-1.5 flex items-center gap-1" style={{ color: COLOR.inkSoft }}><ShieldCheck size={11} />{children}</p>;
}

/* ----------------------------------------------------------------------
   FILE UPLOAD FIELD
------------------------------------------------------------------------*/
/* ----------------------------------------------------------------------
   FILE UPLOAD FIELD — files are uploaded to shared server storage
   (each file gets its own storage key so large files don't bloat project data)
------------------------------------------------------------------------*/
function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function FileUploadField({ files, onAdd, onRemove, disabled: khoa, label = "Đính kèm file", onRawFile }) {
  const { chiXem } = useContext(QuyenKTContext);
  const disabled = khoa || chiXem;
  const inputRef = useRef(null);
  const [pending, setPending] = useState([]); // names currently uploading
  const [error, setError] = useState("");

  async function handleFiles(fileList) {
    setError("");
    for (const f of Array.from(fileList)) {
      if (f.size > MAX_FILE_BYTES) {
        setError(`"${f.name}" vượt quá ${formatBytes(MAX_FILE_BYTES)} — vui lòng nén hoặc chia nhỏ file này.`);
        continue;
      }
      if (onRawFile) { try { onRawFile(f); } catch (e) {} }
      const id = "f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
      setPending((p) => [...p, f.name]);
      try {
        const dataUrl = await readAsDataURL(f);
        const res = await window.storage.set("draco-file:" + id, dataUrl, true);
        if (!res) throw new Error("upload failed");
        onAdd({ id, name: f.name, size: f.size, type: guessType(f.name), uploadedAt: today() });
      } catch (e) {
        const likelySize = f.size > MAX_FILE_BYTES * 0.6;
        setError(
          likelySize
            ? `Tải "${f.name}" (${formatBytes(f.size)}) lên server thất bại — file khá lớn, có thể vượt giới hạn khi mã hóa để lưu trữ. Hãy thử lưu lại file với dung lượng nhỏ hơn (bỏ bớt định dạng/ảnh không cần thiết trong Excel) rồi tải lại. Dữ liệu bảng phía trên (nếu đã đọc được) vẫn được giữ nguyên, không bị ảnh hưởng.`
            : `Tải "${f.name}" lên server thất bại. Vui lòng thử lại.`
        );
      } finally {
        setPending((p) => p.filter((n) => n !== f.name));
      }
    }
  }

  async function handleDownload(file) {
    setError("");
    try {
      // Đọc qua blob (ghép mảnh nếu file lớn) — data URL dài tải trực tiếp hay bị trình duyệt chặn
      await moTepHoSoDuAn({ name: file.name, fileId: file.id }, true);
    } catch (e) {
      setError(`Không tìm thấy "${file.name}" trên server.`);
    }
  }

  function remove(file) {
    window.storage.delete("draco-file:" + file.id, true).catch(() => {});
    onRemove(file.id);
  }

  return (
    <div>
      {label && <span className="text-xs uppercase tracking-wide block mb-1" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>{label}</span>}
      <div className="flex flex-col gap-1.5">
        {files.map((f) => (
          <div key={f.id} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
            <Paperclip size={12} style={{ color: COLOR.inkSoft, flexShrink: 0 }} />
            <span className="truncate flex-1" style={{ color: COLOR.ink, fontFamily: FONT_MONO }}>{f.name}</span>
            <span style={{ color: COLOR.inkSoft, flexShrink: 0 }}>{formatBytes(f.size)}</span>
            {/\.(pdf|png|jpe?g|gif|webp|txt)$/i.test(f.name || "") && (
              <button onClick={() => moTepHoSoDuAn({ name: f.name, fileId: f.id }, false).catch((e) => setError(e.message || "Không mở được file."))}
                title="Xem" style={{ color: COLOR.blueprint, flexShrink: 0 }}>
                <Eye size={13} />
              </button>
            )}
            <button onClick={() => handleDownload(f)} title="Tải xuống từ server" style={{ color: COLOR.blueprint, flexShrink: 0 }}>
              <Download size={13} />
            </button>
            {!disabled && (
              <button onClick={() => remove(f)} title="Gỡ file" style={{ color: COLOR.danger, flexShrink: 0 }}>
                <X size={13} />
              </button>
            )}
          </div>
        ))}
        {pending.map((name) => (
          <div key={name} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs" style={{ background: COLOR.amberSoft, border: `1px solid ${COLOR.line}` }}>
            <UploadCloud size={12} style={{ color: COLOR.amber, flexShrink: 0 }} className="animate-pulse" />
            <span className="truncate flex-1" style={{ color: COLOR.amber, fontFamily: FONT_MONO }}>{name}</span>
            <span style={{ color: COLOR.amber, flexShrink: 0 }}>Đang tải lên server...</span>
          </div>
        ))}
        {error && <p className="text-[11px]" style={{ color: COLOR.danger }}>{error}</p>}
        {!disabled && (
          <>
            <button onClick={() => inputRef.current && inputRef.current.click()}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-medium"
              style={{ border: `1px dashed ${COLOR.lineStrong}`, color: COLOR.inkSoft, background: "#fff" }}>
              <UploadCloud size={14} /> Tải file lên server
            </button>
            <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }} />
          </>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   MATERIAL CATALOG — picker + structured BOM line items
   (keeps mã nhóm vật tư / mã vật tư consistent everywhere they're used)
------------------------------------------------------------------------*/
/** Danh mục vật tư dạng tra cứu (gõ để tìm) cho OTimVatTu */
const choTraCuu = (ds) => ds.map((m) => ({ ...m, code: m.materialCode, name: m.materialName, category: m.groupName }));

function MaterialPicker({ catalog, groupCode, materialCode, onChange, disabled }) {
  const groups = useMemo(() => {
    const seen = new Map();
    catalog.forEach((c) => { if (!seen.has(c.groupCode)) seen.set(c.groupCode, c.groupName); });
    return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  }, [catalog]);
  const materialsInGroup = catalog.filter((c) => c.groupCode === groupCode);
  const traCuuCon = useMemo(() => choTraCuu(catalog.filter((c) => c.status !== "inactive")), [catalog]);
  const traCuu = useMemo(() => (groupCode ? choTraCuu(materialsInGroup) : traCuuCon), [catalog, groupCode, traCuuCon]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectClass = "px-3 py-2 rounded-lg outline-none text-sm w-full";
  const selectStyle = { background: disabled ? COLOR.paperDeep : "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink, fontFamily: FONT_MONO };

  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Mã nhóm vật tư</span>
        <select disabled={disabled} value={groupCode} onChange={(e) => onChange({ groupCode: e.target.value, materialCode: "" })} className={selectClass} style={selectStyle}>
          <option value="">— Chọn nhóm —</option>
          {groups.map((g) => <option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Mã vật tư</span>
        <OTimVatTu ds={traCuu} dsToanBo={traCuuCon} value={materialCode} disabled={disabled} hienTon={false}
          placeholder={groupCode ? `Gõ mã, tên… trong nhóm (${materialsInGroup.length} mã)` : "Gõ mã, tên, quy cách…"}
          onChange={(v) => onChange({ groupCode: v ? v.groupCode : groupCode, materialCode: v ? v.code : "" })} />
      </label>
    </div>
  );
}

/* ----------------------------------------------------------------------
   EXCEL EXPORT / IMPORT — standard BOM & checklist templates
   (keeps mã dự án / mã cấu kiện / mã nhóm sản phẩm / mã sản phẩm in sync
   between the app and the Excel files people actually work in)
------------------------------------------------------------------------*/
function triggerDownloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportBomExcel({ project, component, items, catalog, tieuDe }) {
  const rows = [];
  rows.push([tieuDe || (component ? "BOM CHÍNH THỨC" : "BOM TẠM")]);
  rows.push(["Mã dự án", project.code, "Tên dự án", project.name]);
  if (project.customerName) rows.push(["Khách hàng", project.customerName]);
  if (component) rows.push(["Mã cấu kiện", component.code, "Tên cấu kiện", component.name]);
  rows.push([]);
  rows.push(COT_BOM_KT);
  const src = items.length ? items : Array.from({ length: 6 }, blankBomItem);
  src.forEach((it, i) => {
    const mat = it.giaCongNgoai ? null : catalog.find((c) => c.materialCode === it.materialCode);
    rows.push([i + 1, it.groupCode || "", it.materialCode || "", mat ? mat.materialName : (it.materialName || ""), mat ? mat.unit : (it.unit || ""), it.quantity || "",
      maTHCua(it, mat), tenTHCua(it, mat), it.giaCongNgoai ? "x" : "", it.note || ""]);
  });
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = BE_RONG_BOM_KT;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BOM");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  triggerDownloadBlob(new Blob([out], { type: "application/octet-stream" }), `${project.code}${component ? "-" + component.code : ""}_BOM.xlsx`);
}

/**
 * Form mẫu BOM: file trống đúng cấu trúc, kèm sheet danh mục mã hợp lệ
 * để người điền tra cứu mà không gõ sai mã.
 */
function taiFormMauBom({ project, component, catalog, dsNCC = [], tieuDe, tenFile }) {
  const wb = XLSX.utils.book_new();

  const rows = [];
  rows.push([tieuDe || (component ? "BOM CHÍNH THỨC" : "BOM TẠM")]);
  rows.push(["Mã dự án", project.code, "Tên dự án", project.name]);
  if (project.customerName) rows.push(["Khách hàng", project.customerName]);
  if (component) rows.push(["Mã cấu kiện", component.code, "Tên cấu kiện", component.name]);
  rows.push([]);
  rows.push(COT_BOM_KT);
  // 15 dòng trống sẵn để điền
  for (let i = 1; i <= 15; i++) rows.push([i, "", "", "", "", "", "", "", "", ""]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = BE_RONG_BOM_KT;
  XLSX.utils.book_append_sheet(wb, ws, "BOM");

  // Sheet tra cứu: toàn bộ mã hợp lệ đang có trong hệ thống
  const dm = [["Mã nhóm sản phẩm", "Tên nhóm", "Mã sản phẩm", "Tên sản phẩm", "ĐVT", "Mã thương hiệu", "Tên thương hiệu", "Nhà cung cấp"]];
  catalog.forEach((c) => dm.push([c.groupCode, c.groupName, c.materialCode, c.materialName, c.unit || "", c.maThuongHieu || "", c.brand || "", c.supplier || ""]));
  const wsDm = XLSX.utils.aoa_to_sheet(dm);
  wsDm["!cols"] = [{ wch: 18 }, { wch: 20 }, { wch: 18 }, { wch: 32 }, { wch: 8 }, { wch: 16 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsDm, "Danh Mục Mã Hợp Lệ");


  const hd = XLSX.utils.aoa_to_sheet([
    ["HƯỚNG DẪN ĐIỀN BOM"],
    [],
    ["Cột bắt buộc", "Mã sản phẩm, Số lượng."],
    ["Lấy mã ở đâu", 'Mã sản phẩm xem sheet "Danh Mục Mã Hợp Lệ" — chép đúng mã, không tự đặt mã mới.'],
    ["Mã thương hiệu", "Mã hàng / mã màu của hãng, cũng là mã vật liệu trên báo giá NCC (VD: 250SH). Bỏ trống thì lấy theo danh mục. Mã đi theo vật tư qua đề nghị vật tư, mua hàng và đơn đặt hàng."],
    ["Tên thương hiệu", "Tên hãng (VD: MỘC PHÁT, AN CƯỜNG, BLUM). Bỏ trống thì lấy theo danh mục. Tồn kho đối chiếu theo đúng mã + tên thương hiệu."],
    ["Tên và ĐVT", "Không cần điền. Hệ thống tự lấy theo Mã sản phẩm để luôn khớp danh mục."],
    ["Gia công ngoài", 'Ghi "x" (hoặc Mã nhóm sản phẩm = GCN) cho mục đặt gia công ngoài theo thiết kế dự án (kính, sắt, đá…). Mục này tự nhập Mã / Tên / ĐVT, không cần có trong danh mục vật tư; bản vẽ / tài liệu đính kèm trên hệ thống sau khi nhập. Khi phát hành BOM, các mục này chuyển thủ kho kiêm mua hàng xưởng lập đề nghị gia công ngoài — không vào đề nghị vật tư / mua hàng của chuỗi cung ứng.'],
    ["Dòng bị bỏ qua", "Dòng không có Mã sản phẩm hoặc số lượng = 0 sẽ tự bỏ qua khi nhập."],
    [],
    ["Lưu ý", "Giữ hàng tiêu đề (STT, Mã sản phẩm, Số lượng…). Thêm cột hay đổi thứ tự cột vẫn đọc được vì hệ thống dò theo tên cột."],
  ]);
  hd["!cols"] = [{ wch: 20 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, hd, "Hướng Dẫn");

  const ten = tenFile || (component ? `Form-BOM-${project.code}-${component.code}` : `Form-BOM-tam-${project.code}`);
  XLSX.writeFile(wb, `${ten}.xlsx`);
}

/**
 * Đọc file BOM (BOM tạm, BOM chính, form BOM vật tư). Dò theo tên cột nên file có thêm cột hay đổi thứ tự
 * vẫn đọc được. Mã chưa có trong danh mục vẫn nhập (để không mất dòng), kèm cảnh báo cho người nhập sửa.
 * Trả về { items, canhBao }.
 */
async function importBomExcel(file, catalog, dsNCC = []) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  let kq = null, loi = null;
  for (const ten of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[ten], { header: 1, defval: "" });
    try { kq = docBangBom(rows); break; } catch (e) { loi = loi || e; }
  }
  if (!kq) throw loi || new Error("Không đọc được file.");
  const theoMa = new Map((catalog || []).map((c) => [String(c.materialCode).trim().toUpperCase(), c]));
  const items = kq.dong.map((d) => {
    // Mục gia công ngoài: giữ nguyên mã / tên / ĐVT trên file, không lấy theo danh mục
    if (d.giaCongNgoai) return {
      id: "bi_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      groupCode: NHOM_GCN, materialCode: d.materialCode, materialName: d.materialName || d.productName || "", unit: d.unit || "",
      quantity: String(d.quantity), brandCode: "", brandName: "", note: d.note, giaCongNgoai: true, tepDinhKem: [],
    };
    const mat = theoMa.get(d.materialCode);
    return {
      id: "bi_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      groupCode: mat ? mat.groupCode : d.groupCode,
      materialCode: d.materialCode,
      materialName: mat ? mat.materialName : d.materialName,
      unit: mat ? mat.unit : d.unit,
      quantity: String(d.quantity),
      // File mẫu cũ chỉ có cột "Mã thương hiệu" (ghi tên hãng); file mới có cả Mã và Tên thương hiệu
      brandCode: d.brandName === undefined ? "" : (d.brandCode || (d.brandName ? "" : (mat ? mat.maThuongHieu || "" : ""))),
      brandName: d.brandName === undefined ? (d.brandCode || (mat ? mat.brand || "" : "")) : (d.brandName || (d.brandCode ? "" : (mat ? mat.brand || "" : ""))),
      note: d.note,
      ...(d.productCode ? { productCode: d.productCode } : {}),
    };
  });
  const canhBao = [];
  if (catalog && catalog.length) {
    const maSai = [...new Set(items.filter((it) => !it.giaCongNgoai && !theoMa.has(it.materialCode)).map((it) => it.materialCode))];
    if (maSai.length) canhBao.push(`${maSai.length} mã chưa có trong danh mục vật tư: ${maSai.slice(0, 5).join(", ")}${maSai.length > 5 ? "…" : ""} — đã nhập, cần bổ sung danh mục.`);
  }
  if (kq.boQua) canhBao.push(`Bỏ qua ${kq.boQua} dòng thiếu mã hoặc số lượng.`);
  return { items, canhBao: canhBao.join(" ") };
}

function exportChecklistExcel({ project, component, items }) {
  const rows = [];
  rows.push(["CHECKLIST CẤU KIỆN"]);
  rows.push(["Mã dự án", project.code, "Tên dự án", project.name]);
  if (component) rows.push(["Mã cấu kiện", component.code, "Tên cấu kiện", component.name]);
  rows.push([]);
  rows.push(["STT", "Hạng mục kiểm tra", "Kết quả (Đạt / Không đạt)", "Ghi chú"]);
  const src = items.length ? items : CHECKLIST_TEMPLATE.map((c) => ({ content: c, result: "", note: "" }));
  src.forEach((it, i) => rows.push([i + 1, it.content || "", it.result === "pass" ? "Đạt" : it.result === "fail" ? "Không đạt" : "", it.note || ""]));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 5 }, { wch: 50 }, { wch: 22 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Checklist");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  triggerDownloadBlob(new Blob([out], { type: "application/octet-stream" }), `${project.code}${component ? "-" + component.code : ""}_Checklist.xlsx`);
}

async function importChecklistExcel(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const headerIdx = rows.findIndex((r) => String(r[0]).trim() === "STT");
  if (headerIdx === -1) throw new Error("Không tìm thấy hàng tiêu đề (STT) trong file — hãy dùng đúng file mẫu đã xuất từ hệ thống.");
  const dataRows = rows.slice(headerIdx + 1).filter((r) => r[1] && String(r[1]).trim());
  if (dataRows.length === 0) throw new Error("Không có dòng dữ liệu nào để nhập.");
  return dataRows.map((r) => {
    const raw = String(r[2] || "").trim().toLowerCase();
    const result = raw.includes("không") ? "fail" : raw.includes("đạt") ? "pass" : "";
    return { id: "ci_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), content: String(r[1] || "").trim(), result, note: String(r[3] || "").trim() };
  });
}

function exportCatalogExcel(catalog) {
  const rows = [
    ["DANH MỤC SẢN PHẨM / VẬT TƯ"],
    [],
    ["Mã nhóm sản phẩm", "Tên nhóm", "Mã sản phẩm", "Tên sản phẩm", "Nhà cung cấp", "ĐVT"],
  ];
  catalog.forEach((c) => rows.push([c.groupCode, c.groupName, c.materialCode, c.materialName, c.supplier || "", c.unit]));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 30 }, { wch: 18 }, { wch: 8 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "DanhMuc");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  triggerDownloadBlob(new Blob([out], { type: "application/octet-stream" }), "DanhMuc_SanPham_VatTu.xlsx");
}

async function importCatalogExcel(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const headerIdx = rows.findIndex((r) => String(r[0]).trim() === "Mã nhóm sản phẩm");
  if (headerIdx === -1) throw new Error("Không tìm thấy hàng tiêu đề trong file — hãy dùng đúng file mẫu đã xuất từ hệ thống.");
  const dataRows = rows.slice(headerIdx + 1).filter((r) => r[2] && String(r[2]).trim());
  if (dataRows.length === 0) throw new Error("Không có dòng dữ liệu nào để nhập.");
  return dataRows.map((r) => ({
    id: "mat_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    groupCode: String(r[0] || "").trim().toUpperCase(),
    groupName: String(r[1] || "").trim(),
    materialCode: String(r[2] || "").trim().toUpperCase(),
    materialName: String(r[3] || "").trim(),
    supplier: String(r[4] || "").trim(),
    unit: String(r[5] || "").trim() || "Cái",
  }));
}

function ExcelSyncBar({ onExport, onImport, onTemplate, disabled: khoa }) {
  const { chiXem } = useContext(QuyenKTContext);
  const disabled = khoa || chiXem;
  const inputRef = useRef(null);
  const [error, setError] = useState("");
  const [canhBao, setCanhBao] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleFile(file) {
    setError("");
    setCanhBao("");
    setBusy(true);
    try {
      const kq = await onImport(file);
      if (typeof kq === "string" && kq) setCanhBao(kq);
    } catch (e) {
      setError(e.message || "Không đọc được file.");
    }
    setBusy(false);
  }

  return (
    <div className="mb-2">
      <div className="flex items-center gap-2 flex-wrap">
        {onTemplate && (
          <button onClick={onTemplate} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
            style={{ border: `1px solid ${COLOR.accent}`, color: COLOR.accent, background: "#fff" }}>
            <Download size={13} /> Tải form mẫu
          </button>
        )}
        <button onClick={onExport} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
          style={{ border: `1px solid ${COLOR.line}`, color: COLOR.blueprint, background: "#fff" }}>
          <FileSpreadsheet size={13} /> Xuất dữ liệu hiện có
        </button>
        {!disabled && (
          <>
            <button onClick={() => inputRef.current && inputRef.current.click()} disabled={busy}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium"
              style={{ border: `1px solid ${COLOR.line}`, color: COLOR.inkSoft, background: "#fff" }}>
              <FileUp size={13} /> {busy ? "Đang đọc..." : "Nhập từ Excel"}
            </button>
            <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden"
              onChange={(e) => { const f = e.target.files[0]; if (f) handleFile(f); e.target.value = ""; }} />
          </>
        )}
      </div>
      {error && <p className="text-[11px] mt-1" style={{ color: COLOR.danger }}>{error}</p>}
      {canhBao && <p className="text-[11px] mt-1" style={{ color: COLOR.amber }}>{canhBao}</p>}
    </div>
  );
}

/* ----------------------------------------------------------------------
   SHARED SPREADSHEET STYLING — used by BOQ / BOM / Danh mục vật tư
   so every data grid in the app shares the same column formatting
------------------------------------------------------------------------*/
const GRID_TH = {
  background: COLOR.paperDeep, color: COLOR.inkSoft, fontSize: 10, textTransform: "uppercase",
  letterSpacing: "0.05em", padding: "7px 8px", textAlign: "left", borderBottom: `1px solid ${COLOR.line}`,
  whiteSpace: "nowrap", position: "sticky", top: 0,
};
const GRID_TD = { padding: "0", borderBottom: `1px solid ${COLOR.line}`, verticalAlign: "middle" };
const GRID_INPUT = { width: "100%", border: "none", background: "transparent", padding: "7px 8px", fontSize: 12, outline: "none", fontFamily: FONT_BODY, color: COLOR.ink };
const GRID_INPUT_MONO = { ...GRID_INPUT, fontFamily: FONT_MONO };
const GRID_INPUT_NUM = { ...GRID_INPUT_MONO, textAlign: "right" };
const GRID_SELECT = { ...GRID_INPUT_MONO, cursor: "pointer" };

function GridInput({ value, onChange, disabled, mono, align, placeholder }) {
  return (
    <input
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      style={{ ...(mono ? GRID_INPUT_MONO : GRID_INPUT), textAlign: align || (mono ? "right" : "left"), background: disabled ? COLOR.paperDeep : "transparent" }}
    />
  );
}

/** Ô lọc tự thêm vật tư vào BOM (giống ô thêm vật tư ở phiếu yêu cầu xuất): gõ mã / tên / quy cách,
 *  Enter hoặc bấm dòng gợi ý để thêm ngay một dòng vào bảng. */
function ThemVatTuBom({ ds, daCo, onAdd, onThemMoi }) {
  const [tim, setTim] = useState("");
  const [mo, setMo] = useState(false);
  const [sang, setSang] = useState(0);
  const oRef = useRef(null);
  const inRef = useRef(null);
  const { boLoc, setBoLoc } = useBoLocVatTu(ds);
  const conLai = useMemo(() => { const co = new Set(daCo); return ds.filter((m) => !co.has(m.__khoa)); }, [ds, daCo]);
  const loc = useMemo(() => locVatTuTheoBoLoc(conLai, { ...boLoc, tim }).slice(0, 50), [conLai, boLoc, tim]);
  useEffect(() => { setSang(0); }, [tim, boLoc]);
  useEffect(() => {
    const f = (e) => { if (oRef.current && !oRef.current.contains(e.target)) setMo(false); };
    document.addEventListener("mousedown", f);
    return () => document.removeEventListener("mousedown", f);
  }, []);
  const them = (m) => { onAdd(m); setTim(""); setMo(false); setSang(0); inRef.current?.focus(); };
  const phim = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setMo(true); setSang((h) => Math.min(h + 1, Math.max(loc.length - 1, 0))); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSang((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (mo && loc[sang]) them(loc[sang]); }
    else if (e.key === "Escape") { if (mo) e.preventDefault(); setMo(false); }
  };
  const doiBoLoc = (b) => { setBoLoc(b); setMo(true); requestAnimationFrame(() => inRef.current?.focus({ preventScroll: true })); };
  return (
    <div ref={oRef} className="relative mb-2" data-them-vat-tu-bom>
      <div className="flex items-center gap-2 mb-1.5">
        <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: COLOR.inkSoft }}>Thêm vật tư vào BOM</label>
        {onThemMoi && (
          <button type="button" onClick={onThemMoi} className="ml-auto flex items-center gap-1 text-[11px] font-bold" style={{ color: COLOR.blueprint }}>
            <Plus size={12} /> Chưa có mã? Thêm vật tư mới vào danh mục
          </button>
        )}
      </div>
      <div className="relative">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: COLOR.inkSoft }} />
        <input ref={inRef} value={tim} onChange={(e) => { setTim(e.target.value); setMo(true); }} onFocus={() => setMo(true)} onKeyDown={phim}
          placeholder="Gõ mã, tên, quy cách, thương hiệu… rồi Enter để thêm vào BOM"
          className="w-full pl-8 pr-3 py-2 rounded-lg text-xs outline-none" data-o-tim-them-bom
          style={{ background: "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink }} />
      </div>
      {mo && (
        <div className="absolute z-30 mt-1 w-full bg-white rounded-lg shadow-lg max-h-80 overflow-y-auto" style={{ border: `1px solid ${COLOR.line}` }}>
          <div className="p-2 sticky top-0 z-10" style={{ background: COLOR.paper, borderBottom: `1px solid ${COLOR.line}` }}>
            <ThanhLocVatTu nho ds={ds} boLoc={boLoc} onChange={doiBoLoc} />
          </div>
          {loc.length > 0 ? loc.map((m, i) => (
            <button key={m.__khoa || m.code} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => them(m)} onMouseEnter={() => setSang(i)}
              className="w-full text-left px-3 py-2 text-xs flex items-center gap-2 border-b border-slate-100 last:border-0 cursor-pointer"
              style={{ background: i === sang ? COLOR.blueprintSoft : "#fff" }}>
              <span className="font-mono font-black shrink-0" style={{ color: COLOR.blueprint }}>{maVatTuHienThi(m.code)}</span>
              <span className="flex-1 font-bold truncate" style={{ color: COLOR.ink }}>{m.name}</span>
              {(m.maThuongHieu || m.brand) && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-lg shrink-0" style={{ color: COLOR.amber, background: COLOR.amberSoft || COLOR.paperDeep }}>{[m.maThuongHieu, m.brand].filter(Boolean).join(" ")}</span>}
              {m.category && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-lg shrink-0" style={{ color: COLOR.inkSoft, background: COLOR.paperDeep }}>{m.category}</span>}
              <span className="text-[10px] shrink-0 whitespace-nowrap" style={{ color: COLOR.inkSoft }}>{m.unit || ""}</span>
            </button>
          )) : (
            <div className="px-3 py-2 text-xs font-semibold" style={{ color: COLOR.inkSoft }}>
              {conLai.length === 0 ? "Tất cả vật tư đã có trong BOM" : "Không tìm thấy vật tư khớp"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Thủ kho / admin: bấm badge "Chờ thủ kho duyệt" để chỉnh tên (và thông tin) vật tư mới rồi duyệt */
function DuyetVatTuMoiModal({ v, nguoi, onClose }) {
  const [f, setF] = useState({
    code: v?.materialCode || v?.code || "",
    name: v?.materialName || v?.name || "",
    unit: v?.unit || "",
    category: v?.category || v?.groupName || "",
    maNhom: v?.maNhom || "",
    phanNhom: v?.phanNhom || "",
    quyCach: v?.quyCach || "",
    maThuongHieu: v?.maThuongHieu || "",
    brand: v?.brand || "",
    linkSanPham: v?.linkSanPham || "",
  });
  const [loi, setLoi] = useState("");
  const [dang, setDang] = useState(false);
  const dat = (patch) => setF((x) => ({ ...x, ...patch }));
  async function luuDuyet() {
    if (!String(f.code).trim() || !String(f.name).trim() || !String(f.unit).trim()) {
      setLoi("Nhập đủ mã, tên và đơn vị tính."); return;
    }
    setDang(true); setLoi("");
    try { await duyetMaVatTu(v.id, nguoi || "", f); onClose(); }
    catch { setLoi("Không cập nhật được. Vui lòng thử lại."); }
    finally { setDang(false); }
  }
  return (
    <div className="fixed inset-0 z-[300] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose} data-duyet-vat-tu-modal>
      <div className="bg-white rounded-lg border border-slate-200 shadow-2xl w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">Chỉnh sửa và duyệt vật tư mới</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">Sửa mã, tên cho đúng rồi bấm "Lưu & duyệt". BOM các dự án dùng mã này sẽ tự cập nhật theo.</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-100 cursor-pointer" title="Đóng"><X size={18} /></button>
        </div>
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <TextField label="Mã vật tư *" value={f.code} mono onChange={(x) => dat({ code: String(x).toUpperCase() })} />
          </div>
          <div>
            <TextField label="Đơn vị tính *" value={f.unit} onChange={(x) => dat({ unit: x })} />
          </div>
          <div className="sm:col-span-2">
            <TextField label="Tên vật tư *" value={f.name} onChange={(x) => dat({ name: x })} />
          </div>
          <div>
            <TextField label="Nhóm vật tư" value={f.category} onChange={(x) => dat({ category: x })} />
          </div>
          <div>
            <TextField label="Mã nhóm" value={f.maNhom} mono onChange={(x) => dat({ maNhom: String(x).toUpperCase() })} />
          </div>
          <div>
            <TextField label="Phân nhóm" value={f.phanNhom} onChange={(x) => dat({ phanNhom: x })} />
          </div>
          <div>
            <TextField label="Quy cách" value={f.quyCach} onChange={(x) => dat({ quyCach: x })} />
          </div>
          <div>
            <TextField label="Mã thương hiệu" value={f.maThuongHieu} mono onChange={(x) => dat({ maThuongHieu: x })} />
          </div>
          <div>
            <TextField label="Tên thương hiệu" value={f.brand} onChange={(x) => dat({ brand: x })} />
          </div>
          <div className="sm:col-span-2">
            <TextField label="Link sản phẩm (kho / mua hàng kiểm tra)" value={f.linkSanPham} onChange={(x) => dat({ linkSanPham: x })} />
            {/^https?:\/\//i.test(String(f.linkSanPham || "")) && (
              <a href={f.linkSanPham} target="_blank" rel="noreferrer" className="text-[11px] font-bold hover:underline" style={{ color: COLOR.blueprint }} data-mo-link-san-pham>Mở link sản phẩm ↗</a>
            )}
          </div>
          {loi && <p className="sm:col-span-2 text-[11px] font-bold" style={{ color: COLOR.danger }}>{loi}</p>}
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <GhostButton onClick={onClose} disabled={dang}>Huỷ</GhostButton>
          <PrimaryButton tone="success" icon={Check} onClick={luuDuyet} disabled={dang}>{dang ? "Đang lưu…" : "Lưu & duyệt"}</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function BomItemsEditor({ items, onChange, catalog, disabled, project, component, tieuDe, tenFile, dsGoc }) {
  /** BOM chính đã phát hành: khoá toàn bộ chi tiết, chỉ còn sửa bản vẽ / tài liệu đính kèm của mục gia công ngoài */
  const suaTep = !disabled;
  const dsNCC = useContext(NCCContext);
  const { duyetVatTu, tenNguoiDuyet } = useContext(QuyenKTContext);
  const [vtDuyet, setVtDuyet] = useState(null);
  /* Nhập BOM chính thủ công: dsGoc = BOM tạm đã phát hành → hiện SL BOM tạm · SL BOM chính · SL điều chỉnh theo mã + thương hiệu */
  const soSanh = !!dsGoc;
  /** Bản vẽ đã tải ở Bước 4 (Dựng bản vẽ sản xuất) — chọn để đính vào dòng gia công ngoài, không phải tải lại */
  const dsBanVeBuoc4 = (project && project.banVeSanXuat && project.banVeSanXuat.files) || [];
  const khoaDong = (it) => khoaVatTu(String(it.materialCode || "").trim().toUpperCase(), thuongHieuBom(it));
  const gTam = useMemo(() => (soSanh ? gopTheoMa(dsGoc) : new Map()), [soSanh, dsGoc]);
  const gChinh = useMemo(() => (soSanh ? gopTheoMa(items) : new Map()), [soSanh, items]);
  const slTamCua = (it) => (it.materialCode ? Number(gTam.get(khoaDong(it))?.quantity) || 0 : 0);
  const dieuChinhCua = (it) => (it.materialCode ? Math.round(((Number(gChinh.get(khoaDong(it))?.quantity) || 0) - slTamCua(it)) * 1000) / 1000 : 0);
  /** Mã của BOM tạm đã bỏ khỏi bản nhập (điều chỉnh âm hết số lượng) */
  const daBo = soSanh ? [...gTam.entries()].filter(([k]) => !gChinh.has(k)).map(([, v]) => v) : [];
  // SL vật tư chỉ hiển thị 1 chữ số thập phân (1.5), số nguyên thì bỏ phần thập phân
  const soN = (n) => {
    const v = Math.round((Number(n) || 0) * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  };
  function updateItem(id, patch) { onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it))); }
  function addItem() { onChange([...items, blankBomItem()]); }
  const maDuAnGCN = String(project?.code || "").trim();
  // Dòng GCN còn mã tự sinh kiểu cũ (GCN-01…) → hiện và lưu lại mã chuẩn GCN-<mã DA>-<2 ký tự đầu>
  const { items: itemsHienGCN, doiMa: doiMaGCN } = useMemo(
    () => chuanHoaMaGCN(items, maDuAnGCN, (it) => it?.giaCongNgoai === true && !!it.materialCode),
    [items, maDuAnGCN],
  );
  useEffect(() => {
    if (!disabled && doiMaGCN.size > 0) onChange(itemsHienGCN);
  }, [disabled, doiMaGCN, itemsHienGCN, onChange]);
  function addItemGCN() { onChange([...items, { ...blankBomItem(), groupCode: NHOM_GCN, materialCode: maGCNMoi(items, maDuAnGCN, ""), materialName: "", unit: "bộ", giaCongNgoai: true, tepDinhKem: [] }]); }
  /** Bật / tắt phân loại Gia công ngoài: bật thì chuyển nhóm GCN, nhập tay (giữ mã / tên đang có làm gợi ý), bỏ thương hiệu */
  function datGCN(it, bat, groupCode = "") {
    if (bat) {
      const mat = findMat(it.materialCode);
      const ten = it.materialName || (mat ? mat.materialName : "");
      updateItem(it.id, { giaCongNgoai: true, groupCode: NHOM_GCN, materialCode: it.materialCode || maGCNMoi(items, maDuAnGCN, ten, it.id),
        materialName: ten, unit: it.unit || (mat ? mat.unit : ""), brandCode: "", brandName: "", tepDinhKem: it.tepDinhKem || [] });
    } else updateItem(it.id, { giaCongNgoai: false, groupCode, ...(groupCode ? { materialCode: "" } : {}) });
  }
  const [dangTaiTep, setDangTaiTep] = useState({}); // id dòng → số file đang tải
  const [loiTep, setLoiTep] = useState("");
  /** Đính bản vẽ có sẵn ở Bước 4 vào dòng gia công ngoài (link theo id file, không tải lại) */
  function themBanVeBuoc4(it, fileId) {
    const f = dsBanVeBuoc4.find((x) => x.id === fileId);
    if (!f) return;
    const ds = it.tepDinhKem || [];
    if (ds.some((x) => x.id === f.id)) { setLoiTep(`"${f.name}" đã đính vào dòng này.`); return; }
    setLoiTep("");
    updateItem(it.id, { tepDinhKem: [...ds, { id: f.id, name: f.name, size: f.size, uploadedAt: f.uploadedAt }] });
  }
  async function taiTepGCN(it, fileList) {
    setLoiTep("");
    const ds = Array.from(fileList || []);
    let them = [];
    for (const f of ds) {
      if (f.size > MAX_FILE_BYTES) { setLoiTep(`"${f.name}" vượt quá ${formatBytes(MAX_FILE_BYTES)} — nén hoặc chia nhỏ file.`); continue; }
      setDangTaiTep((m) => ({ ...m, [it.id]: (m[it.id] || 0) + 1 }));
      try { const r = await luuFileKyThuat(f); them = [...them, { id: r.id, name: r.name, size: r.size, type: guessType(r.name), uploadedAt: r.uploadedAt }]; }
      catch { setLoiTep(`Tải "${f.name}" lên server thất bại. Vui lòng thử lại.`); }
      finally { setDangTaiTep((m) => ({ ...m, [it.id]: Math.max(0, (m[it.id] || 1) - 1) })); }
    }
    if (them.length) onChangeRef.current((itemsRef.current || []).map((x) => (x.id === it.id ? { ...x, tepDinhKem: [...(x.tepDinhKem || []), ...them] } : x)));
  }
  // Tải file xong mới ghi: dùng bản items / onChange mới nhất (người dùng có thể đã sửa dòng khác trong lúc tải)
  const itemsRef = useRef(items); itemsRef.current = items;
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;
  function removeItem(id) { onChange(items.filter((it) => it.id !== id)); }
  function findMat(materialCode) { return catalog.find((c) => c.materialCode === materialCode); }
  const groups = useMemo(() => {
    const seen = new Map();
    catalog.forEach((c) => { if (!seen.has(c.groupCode)) seen.set(c.groupCode, c.groupName); });
    return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
  }, [catalog]);
  const dsThuongHieu = useMemo(() => [...new Set(catalog.map((c) => String(c.brand || "").trim()).filter(Boolean))].sort(), [catalog]);
  // Danh mục theo cấu trúc chung (Nhóm → Phân nhóm → Vật tư) cho form thêm vật tư mới
  const dsDM = useMemo(() => catalog.filter((c) => c.status !== "inactive").map((c) => ({
    id: c.id, code: String(c.materialCode || "").toUpperCase(), name: c.materialName || "", unit: c.unit || "", brand: c.brand || "", maThuongHieu: c.maThuongHieu || "",
    category: c.groupName || c.groupCode || "Khác", maNhom: c.maNhom || "", phanNhom: c.phanNhom || "", quyCach: c.quyCach || "",
    linkSanPham: c.linkSanPham || "",
    beMat: "", khoKichThuoc: "", loaiKho: "bom", currentStock: 0,
  })), [catalog]);
  const [themVT, setThemVT] = useState(null); // { dongId, goiY }
  function moThemVT(it) {
    const g = it && groups.find((x) => x.code === it.groupCode);
    const mau = g && catalog.find((c) => c.groupCode === g.code && c.maNhom);
    setThemVT({ dongId: it ? it.id : null, goiY: it ? {
      category: g ? g.name : "", maNhom: mau ? mau.maNhom : "",
      code: it.materialCode && !findMat(it.materialCode) ? String(it.materialCode).toUpperCase() : "",
      name: it.materialName || "", unit: it.unit || "", brand: tenTHCua(it, null), maThuongHieu: maTHCua(it, null),
    } : {} });
  }
  function xongThemVT(v) {
    const groupCode = String(v.category || "KHAC").trim().toUpperCase().replace(/\s+/g, "_");
    const dong = { groupCode, materialCode: v.code, brandCode: v.maThuongHieu || "", brandName: v.brand || "", materialName: v.name, unit: v.unit };
    if (themVT && themVT.dongId) onChange(items.map((it) => (it.id === themVT.dongId ? { ...it, ...dong } : it)));
    else onChange([...items, { ...blankBomItem(), ...dong }]);
    setThemVT(null);
  }
  const maDatalist = useMemo(() => "dl_" + Math.random().toString(36).slice(2, 8), []);

  function handleGroupChange(it, groupCode) {
    if (groupCode === NHOM_GCN) return datGCN(it, true);
    if (it.giaCongNgoai) return datGCN(it, false, groupCode);
    updateItem(it.id, { groupCode });
  }
  /** Bộ lọc tự thêm vật tư: thêm ngay một dòng BOM từ vật tư chọn */
  const themTuLoc = (m) => {
    onChange([...items, { ...blankBomItem(),
      groupCode: m.groupCode || "", materialCode: m.materialCode || m.code || "",
      materialName: m.materialName || m.name || "", unit: m.unit || "",
      brandCode: m.maThuongHieu || "", brandName: m.brand || "" }]);
  };
  const traCuuAll = useMemo(() => choTraCuu(catalog), [catalog]);
  const traCuuCon = useMemo(() => traCuuAll.filter((m) => m.status !== "inactive"), [traCuuAll]);
  const dsThemBom = useMemo(() => traCuuCon.map((m) => ({ ...m,
    __khoa: khoaVatTu(String(m.materialCode || m.code || "").toUpperCase(), thuongHieuBom({ brandCode: m.maThuongHieu || "", brandName: m.brand || "" })) })), [traCuuCon]);
  const daCoBom = useMemo(() => items.filter((it) => it.materialCode && !it.giaCongNgoai).map(khoaDong), [items]);
  /** Tồn kho khả dụng của dòng (đúng mã + thương hiệu) — dòng gia công ngoài không có tồn */
  const tonCua = (it, mat) => {
    if (!it.materialCode || it.giaCongNgoai) return 0;
    const kq = timTonKho(traCuuAll, { materialCode: it.materialCode, maThuongHieu: maTHCua(it, mat), brand: tenTHCua(it, mat) });
    return Number(kq.ton) || 0;
  };
  /** SL cần mua = SL nhập − tồn kho khả dụng (không âm) */
  const canMuaCua = (it, mat) => Math.max(0, Math.round(((Number(it.quantity) || 0) - tonCua(it, mat)) * 1000) / 1000);

  return (
    <div>
      <ExcelSyncBar
        disabled={disabled}
        onTemplate={() => taiFormMauBom({ project, component, catalog, dsNCC, tieuDe, tenFile })}
        onExport={() => exportBomExcel({ project, component, items, catalog, tieuDe })}
        onImport={async (file) => { const kq = await importBomExcel(file, catalog, dsNCC); onChange(kq.items); return kq.canhBao; }}
      />
      <div className="flex items-center gap-3 mb-2 text-[11px]" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>
        <span>Mã dự án: <b>{project.code}</b></span>
        {component && <span>· Mã cấu kiện: <b>{component.code}</b></span>}
      </div>
      <datalist id={maDatalist + "_th"}>{dsThuongHieu.map((t) => <option key={t} value={t} />)}</datalist>
      {!disabled && <ThemVatTuBom ds={dsThemBom} daCo={daCoBom} onAdd={themTuLoc} onThemMoi={() => moThemVT(null)} />}
      <div className="overflow-x-auto rounded-lg" style={{ border: `1px solid ${COLOR.line}` }}>
        <table className="w-full" style={{ borderCollapse: "collapse", minWidth: 1400 }}>
          <thead>
            <tr>
              <th style={{ ...GRID_TH, width: 34 }}>STT</th>
              <th style={{ ...GRID_TH, width: 150 }}>Mã nhóm SP</th>
              <th style={{ ...GRID_TH, width: 200 }}>Mã sản phẩm</th>
              <th style={{ ...GRID_TH, minWidth: 170 }}>Tên sản phẩm</th>
              <th style={{ ...GRID_TH, width: 56 }}>ĐVT</th>
              {soSanh ? (
                <>
                  <th style={{ ...GRID_TH, width: 84, textAlign: "right" }}>SL BOM tạm</th>
                  <th style={{ ...GRID_TH, width: 90 }}>SL BOM chính</th>
                  <th style={{ ...GRID_TH, width: 90, textAlign: "right" }}>SL điều chỉnh</th>
                </>
              ) : (
                <>
                  <th style={{ ...GRID_TH, width: 74 }}>SL</th>
                  <th style={{ ...GRID_TH, width: 88, textAlign: "right" }} title="Tồn kho khả dụng theo đúng mã + thương hiệu">SL tồn kho</th>
                  <th style={{ ...GRID_TH, width: 88, textAlign: "right" }} title="SL cần mua = SL BOM − tồn kho khả dụng">SL cần mua</th>
                </>
              )}
              <th style={{ ...GRID_TH, width: 110 }}>Mã thương hiệu</th>
              <th style={{ ...GRID_TH, width: 130 }}>Tên thương hiệu</th>
              <th style={{ ...GRID_TH, width: 78, textAlign: "center" }} title="Phân loại Gia công ngoài — khi phát hành BOM, mục này chuyển xưởng lập đề nghị gia công ngoài">Gia công ngoài</th>
              <th style={{ ...GRID_TH, minWidth: 130 }}>Ghi chú</th>
              {!disabled && <th style={{ ...GRID_TH, width: 36 }}></th>}
            </tr>
          </thead>
          <tbody style={{ background: "#fff" }}>
            {itemsHienGCN.map((it, idx) => {
              const gcn = !!it.giaCongNgoai;
              const mat = gcn ? null : findMat(it.materialCode);
              const laMaLa = !gcn && it.materialCode && !mat;
              return (
                <tr key={it.id} style={it.giaCongNgoai ? { background: COLOR.amberSoft || COLOR.paperDeep } : undefined} {...(it.giaCongNgoai ? { "data-dong-gcn": it.materialCode || "" } : {})}>
                  <td style={{ ...GRID_TD, padding: "7px 8px", color: COLOR.inkSoft, fontFamily: FONT_MONO, fontSize: 12 }}>{idx + 1}</td>
                  <td style={{ ...GRID_TD, padding: "7px 8px", color: COLOR.inkSoft, fontSize: 12 }} data-nhom-sp-bom>
                    {(() => {
                      if (it.giaCongNgoai && it.groupCode === NHOM_GCN) return `${NHOM_GCN} · ${TEN_NHOM_GCN}`;
                      const g = groups.find((x) => x.code === it.groupCode);
                      if (!g) return it.groupCode || "—";
                      const mn = (catalog.find((c) => c.groupCode === g.code && c.maNhom) || {}).maNhom;
                      return `${mn ? `${mn} · ` : ""}${g.name || g.code}`;
                    })()}
                  </td>
                  <td style={GRID_TD}>
                    {gcn ? (
                      <input value={it.materialCode || ""} disabled={disabled} placeholder="Mã tự đặt" data-ma-gcn-bom title="Mã mục gia công ngoài — tự đặt theo dự án, không cần có trong danh mục"
                        onChange={(e) => updateItem(it.id, { materialCode: e.target.value.toUpperCase() })}
                        style={{ ...GRID_INPUT_MONO, background: disabled ? COLOR.paperDeep : "transparent" }} />
                    ) : (
                    <span className="font-mono text-xs font-bold" style={{ color: COLOR.ink }}>{maVatTuHienThi(it.materialCode || "")}</span>
                    )}
                    {mat && mat.canRaSoat && (
                      <div className="mt-1" data-cho-thu-kho-duyet>
                        {duyetVatTu ? (
                          <button type="button" onClick={() => setVtDuyet(mat)} data-bam-duyet-vat-tu
                            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap cursor-pointer hover:underline"
                            style={{ background: COLOR.amberSoft || COLOR.paperDeep, color: COLOR.amber, border: `1px solid ${COLOR.amber}` }}
                            title={`Mã mới do ${mat.taoTu === "ky_thuat" ? "kỹ thuật" : "người khác"} tạo — bấm để chỉnh tên và duyệt`}>
                            Chờ thủ kho duyệt · bấm để duyệt
                          </button>
                        ) : (
                          <span className="inline-block rounded-lg px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap"
                            style={{ background: COLOR.amberSoft || COLOR.paperDeep, color: COLOR.amber, border: `1px solid ${COLOR.amber}` }}
                            title={`Mã mới do ${mat.taoTu === "ky_thuat" ? "kỹ thuật" : "người khác"} tạo — chờ thủ kho duyệt mã và tên trước khi ghi vào kho`}>
                            Chờ thủ kho duyệt
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  {gcn ? (
                  <td style={GRID_TD} data-o-ten-gcn-bom>
                    <input value={it.materialName || ""} disabled={disabled} placeholder="Tên / quy cách theo thiết kế" data-ten-gcn-bom
                      onChange={(e) => {
                        const ten = e.target.value;
                        const maCu = String(it.materialCode || "").trim().toUpperCase();
                        // Mã đang trống / đang là mã tự sinh theo tên cũ (hoặc mã cũ GCN-01…) → cập nhật mã theo tên mới; mã sửa tay thì giữ nguyên
                        const maCuTuDong = maGCNMoi(items, maDuAnGCN, it.materialName || "", it.id).toUpperCase();
                        const tuCapNhat = !maCu || maCu === maCuTuDong || /^GCN-\d+$/i.test(maCu);
                        updateItem(it.id, tuCapNhat ? { materialName: ten, materialCode: maGCNMoi(items, maDuAnGCN, ten, it.id) } : { materialName: ten });
                      }}
                      style={{ ...GRID_INPUT, background: disabled ? COLOR.paperDeep : "transparent" }} />
                    <div className="flex flex-wrap items-center gap-1" style={{ padding: "0 6px 5px" }}>
                      {(it.tepDinhKem || []).map((f) => (
                        <span key={f.id} className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5" style={{ fontSize: 10, border: `1px solid ${COLOR.line}`, background: "#fff" }} data-tep-gcn-bom={f.name}>
                          <button type="button" onClick={() => moTepHoSoDuAn({ name: f.name, fileId: f.id }, false).catch((e) => setLoiTep(e.message || "Không mở được file."))}
                            className="inline-flex items-center gap-1" style={{ color: COLOR.blueprint, maxWidth: 150 }} title={f.name}>
                            <Paperclip size={10} /><span className="truncate">{f.name}</span>
                          </button>
                          {suaTep && <button type="button" onClick={() => updateItem(it.id, { tepDinhKem: (it.tepDinhKem || []).filter((x) => x.id !== f.id) })} style={{ color: COLOR.danger }}><X size={10} /></button>}
                        </span>
                      ))}
                      {suaTep && dsBanVeBuoc4.length > 0 && (
                        <select value="" data-chon-ban-ve-gcn title="Đính bản vẽ đã tải ở Bước 4 · Dựng bản vẽ sản xuất"
                          onChange={(e) => { if (e.target.value) themBanVeBuoc4(it, e.target.value); }}
                          className="rounded-lg" style={{ fontSize: 10, fontWeight: 700, color: COLOR.blueprint, border: `1px dashed ${COLOR.lineStrong}`, background: "#fff", padding: "1px 4px", maxWidth: 170 }}>
                          <option value="">+ Bản vẽ bước 4</option>
                          {dsBanVeBuoc4.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                      )}
                      {suaTep && (
                        <label className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 cursor-pointer" style={{ fontSize: 10, fontWeight: 700, color: COLOR.blueprint, border: `1px dashed ${COLOR.lineStrong}` }}>
                          <Paperclip size={10} /> {dangTaiTep[it.id] ? "Đang tải…" : "Bản vẽ / tài liệu"}
                          <input type="file" multiple className="hidden" data-tai-tep-gcn-bom onChange={(e) => { const f = e.target.files; if (f && f.length) taiTepGCN(it, f); e.target.value = ""; }} />
                        </label>
                      )}
                      {!suaTep && !(it.tepDinhKem || []).length && <span style={{ fontSize: 10, color: COLOR.inkSoft }}>Chưa có bản vẽ / tài liệu</span>}
                    </div>
                  </td>
                  ) : (
                  <td style={{ ...GRID_TD, padding: "7px 8px", color: laMaLa ? COLOR.danger : COLOR.inkSoft, fontSize: 12 }}>
                    {mat ? mat.materialName : laMaLa ? `${it.materialName || ""} (chưa có trong danh mục)` : "—"}
                    {mat && mat.linkSanPham && (() => {
                      const link = /^https?:\/\//i.test(String(mat.linkSanPham).trim()) ? String(mat.linkSanPham).trim() : `https://${String(mat.linkSanPham).trim()}`;
                      return (
                        <div className="mt-0.5" data-link-sp-bom>
                          <a href={link} target="_blank" rel="noreferrer" className="text-[10px] font-bold hover:underline"
                            style={{ color: COLOR.blueprint }} title={`Mở link sản phẩm: ${link}`}>Link sản phẩm ↗</a>
                        </div>
                      );
                    })()}
                    {laMaLa && !disabled && (
                      <button type="button" onClick={() => moThemVT(it)} className="ml-1 rounded-lg px-1.5 py-0.5 text-[10px] font-bold"
                        style={{ color: COLOR.blueprint, border: `1px solid ${COLOR.line}` }}>+ Thêm vào danh mục</button>
                    )}
                  </td>
                  )}
                  {gcn ? (
                    <td style={GRID_TD}><input value={it.unit || ""} disabled={disabled} placeholder="ĐVT" data-dvt-gcn-bom onChange={(e) => updateItem(it.id, { unit: e.target.value })}
                      style={{ ...GRID_INPUT_MONO, background: disabled ? COLOR.paperDeep : "transparent" }} /></td>
                  ) : (
                  <td style={{ ...GRID_TD, padding: "7px 8px", color: COLOR.inkSoft, fontSize: 12, fontFamily: FONT_MONO }}>{mat ? mat.unit : (it.unit || "—")}</td>
                  )}
                  {soSanh && (
                    <td style={{ ...GRID_TD, padding: "7px 8px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.inkSoft }} data-sl-tam>
                      {it.materialCode ? soN(slTamCua(it)) : "—"}
                    </td>
                  )}
                  <td style={GRID_TD} {...(soSanh ? { "data-sl-chinh": "" } : {})}><GridInput value={it.quantity} disabled={disabled} onChange={(v) => updateItem(it.id, { quantity: v })} mono /></td>
                  {!soSanh && (gcn ? (
                    <><td style={{ ...GRID_TD, padding: "7px 8px", textAlign: "right", fontSize: 12, color: COLOR.inkSoft }}>—</td>
                    <td style={{ ...GRID_TD, padding: "7px 8px", textAlign: "right", fontSize: 12, color: COLOR.inkSoft }}>—</td></>
                  ) : (
                    <>
                      <td style={{ ...GRID_TD, padding: "7px 8px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.inkSoft }} data-ton-bom-tam>
                        {it.materialCode ? soN(tonCua(it, mat)) : "—"}
                      </td>
                      <td style={{ ...GRID_TD, padding: "7px 8px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 12, fontWeight: 600,
                        color: !it.materialCode ? COLOR.inkSoft : canMuaCua(it, mat) > 0 ? COLOR.danger : COLOR.success }} data-can-mua-bom-tam>
                        {it.materialCode ? soN(canMuaCua(it, mat)) : "—"}
                      </td>
                    </>
                  ))}
                  {soSanh && (() => {
                    const dc = dieuChinhCua(it);
                    return (
                      <td style={{ ...GRID_TD, padding: "7px 8px", textAlign: "right", fontFamily: FONT_MONO, fontSize: 12, fontWeight: 600,
                        color: !it.materialCode ? COLOR.inkSoft : dc > 0 ? COLOR.danger : dc < 0 ? COLOR.amber : COLOR.success }} data-sl-dieu-chinh
                        title={dc > 0 ? "Tăng so với BOM tạm — cần đặt thêm" : dc < 0 ? "Giảm so với BOM tạm — BOM tạm dư" : "Khớp BOM tạm"}>
                        {!it.materialCode ? "—" : dc > 0 ? `+${soN(dc)}` : dc < 0 ? soN(dc) : "0"}
                      </td>
                    );
                  })()}
                  {gcn ? (
                    <td colSpan={2} style={{ ...GRID_TD, padding: "7px 8px", fontSize: 11, color: COLOR.inkSoft }}>Gia công theo bản vẽ dự án — không theo danh mục / thương hiệu</td>
                  ) : <>
                  <td style={GRID_TD}>
                    <input value={maTHCua(it, mat)} disabled={disabled} placeholder="—" title="Mã thương hiệu — mã màu / mã hàng của hãng"
                      onChange={(e) => updateItem(it.id, { brandCode: e.target.value, brandName: tenTHCua(it, mat), maVatTuNCC: undefined, supplierCode: undefined })}
                      style={{ ...GRID_INPUT_MONO, background: disabled ? COLOR.paperDeep : "transparent" }} />
                  </td>
                  <td style={GRID_TD}>
                    <input list={maDatalist + "_th"} value={tenTHCua(it, mat)} disabled={disabled} placeholder="—" title="Tên thương hiệu"
                      onChange={(e) => updateItem(it.id, { brandCode: maTHCua(it, mat), brandName: e.target.value, maVatTuNCC: undefined, supplierCode: undefined })}
                      style={{ ...GRID_INPUT, background: disabled ? COLOR.paperDeep : "transparent" }} />
                    {(() => {
                      if (!it.materialCode) return null;
                      const kq = timTonKho(traCuuAll, { materialCode: it.materialCode, maThuongHieu: maTHCua(it, mat), brand: tenTHCua(it, mat) });
                      if (kq.trangThai !== "khac_thuong_hieu") return null;
                      return <div style={{ fontSize: 10, padding: "0 6px 3px", color: COLOR.danger }}>
                        {`Kho: ${kq.khoCo} · khác TH`}
                      </div>;
                    })()}
                  </td>
                  </>}
                  <td style={{ ...GRID_TD, textAlign: "center" }}>
                    <label className="inline-flex items-center gap-1 cursor-pointer" style={{ fontSize: 10, fontWeight: 700, color: it.giaCongNgoai ? COLOR.amber : COLOR.inkSoft }}>
                      <input type="checkbox" data-chon-gcn-bom checked={!!it.giaCongNgoai} disabled={disabled}
                        onChange={(e) => datGCN(it, e.target.checked)} />
                      {it.giaCongNgoai ? "GCN" : ""}
                    </label>
                  </td>
                  <td style={GRID_TD}><GridInput value={it.note} disabled={disabled} onChange={(v) => updateItem(it.id, { note: v })} align="left" /></td>
                  {!disabled && (
                    <td style={{ ...GRID_TD, textAlign: "center" }}>
                      <button onClick={() => removeItem(it.id)} style={{ color: COLOR.danger }}><Trash2 size={12} /></button>
                    </td>
                  )}
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr><td colSpan={(disabled ? 9 : 10) + (soSanh ? 2 : 0) + (soSanh ? 0 : 2)} style={{ padding: "16px", textAlign: "center", fontSize: 12, color: COLOR.inkSoft }}>Chưa có dòng sản phẩm nào.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {items.some((it) => it.giaCongNgoai) && (
        <div className="mt-2 rounded-lg px-3 py-2 text-[11px]" style={{ background: COLOR.amberSoft || COLOR.paperDeep, color: COLOR.amber, border: `1px solid ${COLOR.amber}` }} data-tom-tat-gcn-bom>
          {`${items.filter((it) => it.giaCongNgoai).length} mục phân loại Gia công ngoài (nhóm GCN, nhập tay, không tra danh mục vật tư) — khi phát hành BOM sẽ thông báo thủ kho kiêm mua hàng xưởng lập đề nghị gia công ngoài, kèm bản vẽ / tài liệu đính kèm; không vào đề nghị vật tư của chuỗi cung ứng.`}
          {dongGCNThieu(items).length > 0 && <div style={{ color: COLOR.danger, marginTop: 2 }} data-gcn-thieu>{`Cần nhập đủ mã, tên, ĐVT cho: ${dongGCNThieu(items).map((it) => it.materialCode || "(chưa có mã)").join(", ")}.`}</div>}
        </div>
      )}
      {loiTep && <p className="mt-1 text-[11px]" style={{ color: COLOR.danger }}>{loiTep}</p>}
      {soSanh && daBo.length > 0 && (
        <div className="mt-2 rounded-lg px-3 py-2 text-[11px]" style={{ background: COLOR.amberSoft || COLOR.paperDeep, color: COLOR.amber, border: `1px solid ${COLOR.amber}` }} data-bom-tam-da-bo>
          {`Đã bỏ ${daBo.length} mã có trong BOM tạm (điều chỉnh về 0): `}
          {daBo.map((d) => `${maVatTuHienThi(d.materialCode)}${thuongHieuBom(d) ? ` · ${thuongHieuBom(d)}` : ""} (−${soN(d.quantity)})`).join(", ")}
        </div>
      )}
      {!disabled && (
        <button onClick={addItemGCN} data-them-dong-gcn-bom className="mt-1.5 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium w-full"
          style={{ border: `1px dashed ${COLOR.amber}`, color: COLOR.amber, background: "#fff" }}>
          <Plus size={13} /> Thêm mục gia công ngoài (nhập tay, đính kèm bản vẽ)
        </button>
      )}
      {!disabled && (
        <div className="mt-1.5 text-[11px]" style={{ color: COLOR.inkSoft }}>
          Chọn theo cấu trúc Danh mục vật tư: Nhóm · Phân nhóm · Thương hiệu — gõ ở ô "Thêm vật tư vào BOM" để thêm dòng.
        </div>
      )}
      {themVT && <FormThemVatTu ds={dsDM} goiY={themVT.goiY} taoTu="ky_thuat" duAnTao={project ? { code: project.code, name: project.name } : undefined} onClose={() => setThemVT(null)} onXong={xongThemVT} />}
      {vtDuyet && <DuyetVatTuMoiModal v={vtDuyet} nguoi={tenNguoiDuyet} onClose={() => setVtDuyet(null)} />}
    </div>
  );
}

/* ----------------------------------------------------------------------
   CHECKLIST ITEMS EDITOR — structured Đạt / Không đạt checklist
------------------------------------------------------------------------*/
function ChecklistItemsEditor({ items, onChange, disabled, project, component }) {
  function updateItem(id, patch) { onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it))); }
  function addItem() { onChange([...items, blankChecklistItem()]); }
  function removeItem(id) { onChange(items.filter((it) => it.id !== id)); }
  function useTemplate() { onChange(CHECKLIST_TEMPLATE.map((c) => ({ ...blankChecklistItem(), content: c }))); }

  return (
    <div>
      <ExcelSyncBar
        disabled={disabled}
        onExport={() => exportChecklistExcel({ project, component, items })}
        onImport={async (file) => onChange(await importChecklistExcel(file))}
      />
      <div className="flex items-center gap-3 mb-2 text-[11px]" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>
        <span>Mã dự án: <b>{project.code}</b></span>
        {component && <span>· Mã cấu kiện: <b>{component.code}</b></span>}
      </div>
      {items.length === 0 && !disabled && (
        <button onClick={useTemplate} className="mb-2 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium w-full"
          style={{ border: `1px dashed ${COLOR.lineStrong}`, color: COLOR.blueprint, background: "#fff" }}>
          <ListChecks size={13} /> Dùng mẫu checklist chuẩn ({CHECKLIST_TEMPLATE.length} mục)
        </button>
      )}
      <div className="flex flex-col gap-2">
        {items.map((it) => (
          <div key={it.id} className="rounded-lg p-2.5" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
            <TextField label="Hạng mục kiểm tra" value={it.content} disabled={disabled} onChange={(v) => updateItem(it.id, { content: v })} />
            <div className="mt-2 flex items-center gap-2">
              {[["pass", "Đạt", COLOR.success], ["fail", "Không đạt", COLOR.danger]].map(([v, l, color]) => (
                <button key={v} disabled={disabled} onClick={() => updateItem(it.id, { result: it.result === v ? "" : v })}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium"
                  style={{ background: it.result === v ? color : "#fff", color: it.result === v ? "#fff" : COLOR.inkSoft, border: `1px solid ${it.result === v ? color : COLOR.line}` }}>
                  {l}
                </button>
              ))}
            </div>
            <div className="mt-2">
              <TextField label="Ghi chú" value={it.note} disabled={disabled} onChange={(v) => updateItem(it.id, { note: v })} />
            </div>
            {!disabled && (
              <button onClick={() => removeItem(it.id)} className="text-[11px] mt-2 flex items-center gap-1" style={{ color: COLOR.danger }}>
                <Trash2 size={11} /> Xóa mục
              </button>
            )}
          </div>
        ))}
      </div>
      {!disabled && (
        <button onClick={addItem} className="mt-2 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium w-full"
          style={{ border: `1px dashed ${COLOR.lineStrong}`, color: COLOR.inkSoft, background: "#fff" }}>
          <Plus size={13} /> Thêm hạng mục
        </button>
      )}
      {items.length === 0 && disabled && <p className="text-[11px]" style={{ color: COLOR.inkSoft }}>Chưa có hạng mục kiểm tra nào.</p>}
    </div>
  );
}

/* ----------------------------------------------------------------------
   COMMENT THREAD
------------------------------------------------------------------------*/
function CommentThread({ comments, onAdd, person }) {
  const [text, setText] = useState("");
  const KIND_META = {
    comment: { icon: MessageSquare, fg: COLOR.inkSoft },
    approve: { icon: CheckCircle2, fg: COLOR.success },
    reject: { icon: AlertCircle, fg: COLOR.danger },
  };
  return (
    <div>
      {comments.length > 0 && (
        <div className="flex flex-col gap-2 mb-2 max-h-44 overflow-y-auto pr-1">
          {comments.map((c, i) => {
            const meta = KIND_META[c.kind] || KIND_META.comment;
            const Icon = meta.icon;
            return (
              <div key={i} className="text-xs flex gap-2">
                <Icon size={13} style={{ color: meta.fg, marginTop: 2, flexShrink: 0 }} />
                <div>
                  <span className="font-medium" style={{ color: COLOR.ink }}>{c.author || "Ẩn danh"}</span>
                  <span className="ml-1.5" style={{ color: COLOR.inkSoft, fontFamily: FONT_MONO, fontSize: 10 }}>{c.date}</span>
                  <div style={{ color: COLOR.ink }}>{c.text}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Viết nhận xét..."
          className="flex-1 px-2.5 py-1.5 rounded-lg text-xs outline-none"
          style={{ background: "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink }} />
        <button
          onClick={() => { if (!text.trim()) return; onAdd({ author: person.name || "Ẩn danh", text: text.trim(), date: today(), kind: "comment" }); setText(""); }}
          className="px-2.5 rounded-lg text-xs font-medium" style={{ background: COLOR.ink, color: "#fff" }}>
          Gửi
        </button>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   DOCUMENT CARD (used for drawing stage + each dossier part)
------------------------------------------------------------------------*/
function DocumentCard({ icon: Icon, title, help, doc, onChange, person, allowSubmit = true, bomProps = null, checklistProps = null, fileLabel = null }) {
  const isLeader = isLeaderRole(person.role);
  // Chỉ nhân viên kỹ thuật lập / nộp hồ sơ; trưởng kỹ thuật duyệt; phòng ban khác chỉ xem
  const canEdit = person.role === "ktv" && doc.status !== "approved";
  /** BOM chính của dự án đã phát hành: khoá chi tiết BOM cấu kiện, chỉ còn sửa bản vẽ / tài liệu đính kèm */
  const khoaChiTiet = !!(bomProps && bomProps.khoaChiTiet);

  function patch(p) {
    onChange({ ...doc, ...p });
  }
  function addFile(f) {
    patch({ files: [...doc.files, f] });
  }
  function removeFile(id) {
    patch({ files: doc.files.filter((f) => f.id !== id) });
  }
  function addComment(c) {
    patch({ comments: [...doc.comments, c] });
  }
  function submit() {
    patch({ status: "in_progress", comments: [...doc.comments, { author: person.name || "KTV", text: "Đã nộp để duyệt.", date: today(), kind: "comment" }] });
  }
  function approve() {
    patch({ status: "approved", comments: [...doc.comments, { author: person.name || "Leader", text: "Đã phê duyệt.", date: today(), kind: "approve" }] });
  }
  function requestChanges() {
    patch({ status: "changes_requested", comments: [...doc.comments, { author: person.name || "Leader", text: "Yêu cầu chỉnh sửa lại.", date: today(), kind: "reject" }] });
  }

  const hasContent = bomProps
    ? doc.items.some((it) => it.groupCode && it.materialCode)
    : checklistProps
    ? doc.items.some((it) => it.content && it.content.trim())
    : doc.files.length > 0;
  const canSubmit = canEdit && hasContent && doc.status !== "in_progress";
  const structured = bomProps || checklistProps;

  return (
    <div className="rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon size={15} style={{ color: COLOR.accent }} />
          <h4 className="text-sm font-semibold" style={{ color: COLOR.ink }}>{title}</h4>
        </div>
        <StatusPill status={doc.status} />
      </div>
      {help && <p className="text-[11px] mt-1" style={{ color: COLOR.inkSoft }}>{help}</p>}

      <div className="mt-3">
        <TextField label="Người thực hiện (KTV)" value={doc.assignee} disabled={!canEdit} onChange={(v) => patch({ assignee: v })} placeholder="Tên KTV phụ trách" />
      </div>

      {bomProps && (
        <div className="mt-3">
          <BomItemsEditor
            items={doc.items}
            onChange={(items) => patch({ items })}
            catalog={bomProps.catalog}
            project={bomProps.project}
            component={bomProps.component}
            disabled={!canEdit || khoaChiTiet}
          />
        </div>
      )}

      {checklistProps && (
        <div className="mt-3">
          <ChecklistItemsEditor
            items={doc.items}
            onChange={(items) => patch({ items })}
            project={checklistProps.project}
            component={checklistProps.component}
            disabled={!canEdit}
          />
        </div>
      )}

      <div className="mt-3">
        <FileUploadField label={fileLabel || (structured ? "File đính kèm (tùy chọn)" : "Đính kèm file")} files={doc.files} onAdd={addFile} onRemove={removeFile} disabled={!canEdit} />
      </div>

      <div className="mt-3 flex items-center gap-2 flex-wrap">
        {allowSubmit && canEdit && (
          <PrimaryButton icon={Send} disabled={!canSubmit} onClick={submit}>
            {doc.status === "changes_requested" ? "Nộp lại để duyệt" : "Nộp để duyệt"}
          </PrimaryButton>
        )}
        {isLeader && doc.status === "in_progress" && (
          <>
            <PrimaryButton tone="success" icon={CheckCircle2} onClick={approve}>Phê duyệt</PrimaryButton>
            <GhostButton icon={AlertCircle} onClick={requestChanges}>Yêu cầu sửa</GhostButton>
          </>
        )}
      </div>
      {isLeader && doc.status !== "in_progress" && doc.status !== "approved" && (
        <LockNote>Chỉ có thể duyệt sau khi KTV nộp hồ sơ.</LockNote>
      )}

      <div className="mt-3 pt-3" style={{ borderTop: `1px solid ${COLOR.line}` }}>
        <CommentThread comments={doc.comments} onAdd={addComment} person={person} />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   STEP TRACKER (dimension-line signature)
------------------------------------------------------------------------*/
function StepTracker({ step }) {
  return (
    <div className="flex items-center" style={{ fontFamily: FONT_MONO }}>
      {STEP_LABELS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <div key={label} className="flex items-center">
            <div className="flex flex-col items-center gap-1.5" style={{ minWidth: 100 }}>
              <span className="flex items-center justify-center rounded-full" style={{
                width: 30, height: 30,
                background: done ? COLOR.success : active ? COLOR.accent : "#fff",
                border: `1.5px solid ${done ? COLOR.success : active ? COLOR.accent : COLOR.lineStrong}`,
                color: done || active ? "#fff" : COLOR.inkSoft,
              }}>
                {done ? <Check size={14} /> : String(STEP_NUMBERS[i]).padStart(2, "0")}
              </span>
              <span className="text-[10px] text-center leading-tight" style={{ color: active ? COLOR.accent : done ? COLOR.success : COLOR.inkSoft, fontWeight: active ? 600 : 400, maxWidth: 96 }}>
                {label}
              </span>
            </div>
            {i < STEP_LABELS.length - 1 && <div style={{ width: 36, height: 1, background: i < step ? COLOR.success : COLOR.line, marginTop: -18 }} />}
          </div>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------------
   COMPONENT DETAIL (slide-over)
------------------------------------------------------------------------*/
function ComponentDetail({ project, component, person, catalog, onClose, onUpdate, onDelete }) {
  const step = componentStep(component);
  const isLeader = isLeaderRole(person.role);

  function updateField(patch) {
    onUpdate({ ...component, ...patch });
  }
  function updateDrawing(doc) {
    onUpdate({ ...component, drawing: doc });
  }
  function updateDossierPart(key, doc) {
    onUpdate({ ...component, dossier: { ...component.dossier, [key]: doc } });
  }
  const allApproved = dossierAllApproved(component.dossier);
  const progress = dossierProgress(component.dossier);

  // Đủ 4/4 hồ sơ được duyệt là tự phát hành lên hệ thống cho khâu sản xuất,
  // không cần thao tác thủ công ở một bước riêng nữa.
  useEffect(() => {
    if (allApproved && !component.released.at) {
      onUpdate({
        ...component,
        released: { at: today(), by: person.name || "Hệ thống" },
      });
    }
  }, [allApproved, component, person, onUpdate]);

  return (
    <div className="fixed inset-0 z-30 flex justify-end" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.35)" }} onClick={onClose} />
      <div className="relative w-full sm:w-[620px] h-full overflow-y-auto" style={{ background: COLOR.paper }}>
        <div className="sticky top-0 z-10 px-5 pt-5 pb-4" style={{ background: COLOR.paper, borderBottom: `1px solid ${COLOR.line}` }}>
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{component.code}</div>
              <h2 className="text-xl mt-0.5" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>{component.name || "(Chưa đặt tên cấu kiện)"}</h2>
            </div>
            <div className="flex items-center gap-1">
              <IconBtn onClick={() => onDelete(component.id)} title="Xóa cấu kiện"><Trash2 size={15} /></IconBtn>
              <IconBtn onClick={onClose} title="Đóng"><X size={17} /></IconBtn>
            </div>
          </div>

          <div className="mt-3">
            <MaterialPicker
              catalog={catalog}
              groupCode={component.materialGroup}
              materialCode={component.materialCode}
              disabled={isLeader}
              onChange={(patch) => updateField({ materialGroup: patch.groupCode, materialCode: patch.materialCode })}
            />
          </div>
          <div className="mt-3">
            <TextField label="Tên cấu kiện" value={component.name} disabled={isLeader} onChange={(v) => updateField({ name: v })} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <TextField label="Khu vực" value={component.zone} disabled={isLeader} onChange={(v) => updateField({ zone: v })} placeholder="VD: Bếp" />
            <div className="grid grid-cols-3 gap-1.5">
              <TextField label="Dài" value={component.length} disabled={isLeader} onChange={(v) => updateField({ length: v })} mono />
              <TextField label="Rộng" value={component.width} disabled={isLeader} onChange={(v) => updateField({ width: v })} mono />
              <TextField label="Cao" value={component.height} disabled={isLeader} onChange={(v) => updateField({ height: v })} mono />
            </div>
          </div>
          <div className="mt-3">
            <TextArea label="Ghi chú" value={component.note} onChange={(v) => updateField({ note: v })} rows={2} />
          </div>

          <div className="mt-4 overflow-x-auto">
            <StepTracker step={step} />
          </div>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* Step 4 */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: COLOR.inkSoft, letterSpacing: "0.08em" }}>
              Bước 4 · Dựng bản vẽ sản xuất (File 3D)
            </h3>
            <DocumentCard
              icon={PenSquare}
              title="File 3D bản vẽ sản xuất"
              help="KTV dựng hình 3D theo shop drawing đã duyệt và upload lên hệ thống. Leader tải file xuống để kiểm tra mô hình 3D trước khi phê duyệt."
              doc={component.drawing}
              onChange={updateDrawing}
              person={person}
              fileLabel="File 3D (SKP / STEP / RVT / 3DS...) — Upload / Tải xuống"
            />
          </section>

          {/* Step 5 */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.08em" }}>
                Bước 5 · Hồ sơ sản xuất chính thức
              </h3>
              <span className="text-[11px]" style={{ color: COLOR.inkSoft, fontFamily: FONT_MONO }}>{progress}/4 đã duyệt</span>
            </div>
            {component.drawing.status !== "approved" ? (
              <div className="rounded-lg p-4 text-xs" style={{ background: COLOR.paperDeep, border: `1px dashed ${COLOR.lineStrong}`, color: COLOR.inkSoft }}>
                Cần phê duyệt file 3D bản vẽ sản xuất ở Bước 4 trước khi trình hồ sơ chính thức.
              </div>
            ) : (
              <>
                <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>
                  Trình theo form chuẩn sản xuất — mã dự án, mã cấu kiện (ở đầu trang), mã nhóm vật liệu, mã vật liệu và ghi chú đã khai báo ở trên. Mỗi hồ sơ dưới đây có thể do một KTV khác nhau thực hiện; Leader review, để lại nhận xét và phê duyệt riêng từng phần.
                </p>
                <div className="flex flex-col gap-3">
                  {DOSSIER_PARTS.map((part) => (
                    <DocumentCard
                      key={part.key}
                      icon={part.icon}
                      title={part.full}
                      doc={component.dossier[part.key]}
                      onChange={(doc) => updateDossierPart(part.key, doc)}
                      person={person}
                      bomProps={part.key === "bom" ? { catalog, project, component, khoaChiTiet: !!(project.bomTam && project.bomTam.bomChinh && project.bomTam.bomChinh.luc) } : null}
                      checklistProps={part.key === "checklist" ? { project, component } : null}
                    />
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Phát hành: tự động khi đủ 4/4 hồ sơ được duyệt */}
          <section>
            {component.released.at ? (
              <div className="rounded-lg p-4 text-center" style={{ background: COLOR.successSoft, border: `1px solid ${COLOR.success}` }}>
                <CheckCircle2 className="mx-auto mb-1" size={20} style={{ color: COLOR.success }} />
                <div className="text-sm font-medium" style={{ color: COLOR.success }}>
                  Đã tự phát hành lên hệ thống ngày {component.released.at}
                </div>
                <div className="text-xs mt-0.5" style={{ color: COLOR.inkSoft }}>
                  Khâu sản xuất tiếp theo đã nhận được hồ sơ cấu kiện này.
                </div>
              </div>
            ) : (
              <div className="rounded-lg p-4 text-center" style={{ background: "#fff", border: `1px dashed ${COLOR.line}` }}>
                <div className="text-xs" style={{ color: COLOR.inkSoft }}>
                  Còn {4 - progress} hồ sơ chưa được duyệt. Duyệt đủ 4/4 là hệ thống tự phát hành cho khâu sau.
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   COMPONENT ROW (table)
------------------------------------------------------------------------*/
function DossierChips({ dossier }) {
  return (
    <>
      {DOSSIER_PARTS.map((part) => {
        const st = dossier[part.key].status;
        const meta = STATUS_META[st];
        return (
          <span key={part.key} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px]" style={{ background: meta.bg, color: meta.fg }}>
            <part.icon size={9} />{part.label}
          </span>
        );
      })}
    </>
  );
}

/* ----------------------------------------------------------------------
   FOCUS BLOCKS — status content shown per step, for every component
   in the project's cấu kiện checklist (Bước 4/5/6 apply to the whole list)
------------------------------------------------------------------------*/
function DrawingStatusBlock({ component }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <StatusPill status={component.drawing.status} />
      {component.drawing.assignee && <span className="text-[11px]" style={{ color: COLOR.inkSoft }}>KTV: {component.drawing.assignee}</span>}
    </div>
  );
}
function DossierStatusBlock({ component }) {
  const ready = component.drawing.status === "approved";
  if (!ready) return <span className="text-[11px]" style={{ color: COLOR.inkSoft }}>Chưa tới bước này — cần duyệt File 3D ở Bước 4 trước</span>;
  const progress = dossierProgress(component.dossier);
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <DossierChips dossier={component.dossier} />
      <span className="text-[10px]" style={{ color: COLOR.inkSoft, fontFamily: FONT_MONO }}>{progress}/4</span>
    </div>
  );
}
function ReleaseStatusBlock({ component }) {
  if (component.released.at) return <Pill bg={COLOR.successSoft} fg={COLOR.success}><CheckCircle2 size={11} />Đã phát hành {component.released.at}</Pill>;
  if (!dossierAllApproved(component.dossier)) return <span className="text-[11px]" style={{ color: COLOR.inkSoft }}>Chưa đủ điều kiện — cần hoàn tất Bước 5</span>;
  return <Pill bg={COLOR.amberSoft} fg={COLOR.amber}><Clock size={11} />Sẵn sàng phát hành</Pill>;
}
function FocusBlock({ focus, component }) {
  if (focus === "drawing") return <DrawingStatusBlock component={component} />;
  if (focus === "dossier") return <DossierStatusBlock component={component} />;
  return <ReleaseStatusBlock component={component} />;
}

const FOCUS_COLUMN_LABEL = { drawing: "Trạng thái File 3D", dossier: "Hồ sơ (4 phần)", release: "Trạng thái phát hành" };

/* Mobile — stacked card */
function ComponentFocusCard({ component, onOpen, focus }) {
  return (
    <button onClick={() => onOpen(component.id)} className="w-full text-left px-3 py-3 transition-colors"
      style={{ background: "#fff" }}
      onMouseEnter={(e) => (e.currentTarget.style.background = COLOR.paperDeep)}
      onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}>
      <div className="min-w-0">
        <div className="text-xs" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{component.code}</div>
        <div className="text-sm font-medium truncate" style={{ color: COLOR.ink }}>{component.name || "(chưa đặt tên)"}</div>
        {(component.zone || component.length) && (
          <div className="text-[11px] mt-0.5" style={{ color: COLOR.inkSoft }}>
            {component.zone || "—"}{(component.length || component.width || component.height) ? ` · ${component.length || "?"}×${component.width || "?"}×${component.height || "?"} mm` : ""}
          </div>
        )}
      </div>
      <div className="mt-2">
        <FocusBlock focus={focus} component={component} />
      </div>
    </button>
  );
}

/* Web / desktop — table row */
function ComponentFocusRow({ component, onOpen, focus }) {
  return (
    <tr onClick={() => onOpen(component.id)} className="cursor-pointer transition-colors"
      onMouseEnter={(e) => (e.currentTarget.style.background = COLOR.paperDeep)}
      onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}>
      <td style={{ ...GRID_TD, padding: "10px 12px", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.blueprint, whiteSpace: "nowrap" }}>{component.code}</td>
      <td style={{ ...GRID_TD, padding: "10px 12px", fontSize: 13, color: COLOR.ink }}>
        <div>{component.name || "(chưa đặt tên)"}</div>
        {(component.zone || component.length) && (
          <div className="text-[11px] mt-0.5" style={{ color: COLOR.inkSoft, fontWeight: 400 }}>
            {component.zone || "—"}{(component.length || component.width || component.height) ? ` · ${component.length || "?"}×${component.width || "?"}×${component.height || "?"} mm` : ""}
          </div>
        )}
      </td>
      <td style={{ ...GRID_TD, padding: "10px 12px" }}><FocusBlock focus={focus} component={component} /></td>
    </tr>
  );
}

function ComponentListSection({ id, icon: Icon, title, help, components, onOpenComponent, focus, action }) {
  return (
    <section id={id} className="mt-4" style={{ scrollMarginTop: 16 }}>
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h3 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: COLOR.ink }}>
          <Icon size={14} style={{ color: COLOR.accent }} /> {title}
        </h3>
        {action}
      </div>
      {help && <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>{help}</p>}

      {components.length === 0 ? (
        <div className="rounded-lg p-6 text-center" style={{ background: "#fff", border: `1px dashed ${COLOR.lineStrong}` }}>
          <p className="text-xs" style={{ color: COLOR.inkSoft }}>Chưa có cấu kiện nào trong dự án. Thêm cấu kiện để bắt đầu.</p>
        </div>
      ) : (
        <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${COLOR.line}` }}>
          {/* Mobile: stacked cards */}
          <div className="sm:hidden">
            <div className="flex flex-col">
              {components.map((c) => (
                <div key={c.id} style={{ borderTop: `1px solid ${COLOR.line}` }}>
                  <ComponentFocusCard component={c} onOpen={onOpenComponent} focus={focus} />
                </div>
              ))}
            </div>
          </div>
          {/* Web / desktop: table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full" style={{ borderCollapse: "collapse", minWidth: 600 }}>
              <thead>
                <tr>
                  <th style={{ ...GRID_TH, width: "20%" }}>Mã cấu kiện</th>
                  <th style={{ ...GRID_TH, width: "34%" }}>Tên cấu kiện</th>
                  <th style={{ ...GRID_TH, width: "46%" }}>{FOCUS_COLUMN_LABEL[focus]}</th>
                </tr>
              </thead>
              <tbody style={{ background: "#fff" }}>
                {components.map((c) => <ComponentFocusRow key={c.id} component={c} onOpen={onOpenComponent} focus={focus} />)}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

/* ----------------------------------------------------------------------
   NEW COMPONENT MODAL
------------------------------------------------------------------------*/
function NewComponentModal({ project, catalog, onClose, onCreate }) {
  const [form, setForm] = useState({ code: genComponentCode(project), name: "", materialGroup: "", materialCode: "", note: "", zone: "", length: "", width: "", height: "" });
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const canCreate = form.code.trim() && form.name.trim();

  function submit() {
    if (!canCreate) return;
    const cmp = blankComponent(form.code.trim());
    cmp.name = form.name.trim();
    cmp.materialGroup = form.materialGroup;
    cmp.materialCode = form.materialCode;
    cmp.note = form.note.trim();
    cmp.zone = form.zone;
    cmp.length = form.length;
    cmp.width = form.width;
    cmp.height = form.height;
    onCreate(cmp);
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.4)" }} onClick={onClose} />
      <div className="relative w-full max-w-md rounded-lg p-5 max-h-[90vh] overflow-y-auto" style={{ background: COLOR.paper, border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>Thêm cấu kiện</h2>
          <IconBtn onClick={onClose}><X size={17} /></IconBtn>
        </div>
        <div className="flex flex-col gap-3">
          <TextField label="Mã cấu kiện" value={form.code} onChange={set("code")} mono />
          <TextField label="Tên cấu kiện" value={form.name} onChange={set("name")} placeholder="VD: Tủ bếp dưới - module 1" />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Khu vực" value={form.zone} onChange={set("zone")} placeholder="VD: Bếp" />
            <div className="grid grid-cols-3 gap-1.5">
              <TextField label="Dài" value={form.length} onChange={set("length")} mono />
              <TextField label="Rộng" value={form.width} onChange={set("width")} mono />
              <TextField label="Cao" value={form.height} onChange={set("height")} mono />
            </div>
          </div>
          <MaterialPicker
            catalog={catalog}
            groupCode={form.materialGroup}
            materialCode={form.materialCode}
            onChange={(patch) => setForm((f) => ({ ...f, materialGroup: patch.groupCode, materialCode: patch.materialCode }))}
          />
          <TextArea label="Ghi chú" value={form.note} onChange={set("note")} rows={2} />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={!canCreate} onClick={submit} icon={Plus}>Thêm cấu kiện</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   CONFIRM MODAL — reused for destructive actions like deleting a project
------------------------------------------------------------------------*/
function ConfirmModal({ title, message, confirmLabel = "Xóa", onCancel, onConfirm }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.45)" }} onClick={onCancel} />
      <div className="relative w-full max-w-sm rounded-lg p-5" style={{ background: COLOR.paper, border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center gap-2 mb-2">
          <AlertCircle size={18} style={{ color: COLOR.danger }} />
          <h2 className="text-lg" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>{title}</h2>
        </div>
        <p className="text-xs" style={{ color: COLOR.inkSoft }}>{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <GhostButton onClick={onCancel}>Hủy</GhostButton>
          <PrimaryButton tone="danger" icon={Trash2} onClick={onConfirm}>{confirmLabel}</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   NEW PROJECT MODAL
------------------------------------------------------------------------*/
function NewProjectModal({ existing, onClose, onCreate, person }) {
  const [form, setForm] = useState({ customerName: "", projectName: "", custAbbr: "", projAbbr: "", leader: person.name || "", deadline: "" });
  const [touched, setTouched] = useState({ cust: false, proj: false });
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  function setCustomerName(v) {
    setForm((f) => ({ ...f, customerName: v, custAbbr: touched.cust ? f.custAbbr : autoAbbrev(v) }));
  }
  function setProjectName(v) {
    setForm((f) => ({ ...f, projectName: v, projAbbr: touched.proj ? f.projAbbr : autoAbbrev(v) }));
  }
  function setCustAbbr(v) {
    setTouched((t) => ({ ...t, cust: true }));
    setForm((f) => ({ ...f, custAbbr: v.toUpperCase() }));
  }
  function setProjAbbr(v) {
    setTouched((t) => ({ ...t, proj: true }));
    setForm((f) => ({ ...f, projAbbr: v.toUpperCase() }));
  }

  const code = [form.custAbbr, form.projAbbr].filter(Boolean).join("-");
  const duplicate = code && existing.some((p) => p.code.toUpperCase() === code.toUpperCase());
  const canCreate = form.customerName.trim() && form.projectName.trim() && form.custAbbr.trim() && form.projAbbr.trim() && !duplicate;

  function submit() {
    if (!canCreate) return;
    onCreate({
      id: "prj_" + Date.now(),
      code,
      customerName: form.customerName.trim(),
      name: form.projectName.trim(),
      leader: form.leader.trim(),
      createdAt: today(),
      deadline: form.deadline,
      boq: { files: [], uploadedBy: "", uploadedAt: null },
      shopDrawings: { files: [], uploadedBy: "", uploadedAt: null },
      bomTam: { files: [], uploadedBy: "", uploadedAt: null, note: "", items: [] },
      components: [],
    });
  }
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.4)" }} onClick={onClose} />
      <div className="relative w-full max-w-md rounded-lg p-5 max-h-[90vh] overflow-y-auto" style={{ background: COLOR.paper, border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>Dự án mới</h2>
          <IconBtn onClick={onClose}><X size={17} /></IconBtn>
        </div>
        <div className="flex flex-col gap-3">
          <TextField label="Tên khách hàng" value={form.customerName} onChange={setCustomerName} placeholder="VD: Riverside Villas" />
          <TextField label="Tên dự án" value={form.projectName} onChange={setProjectName} placeholder="VD: Nội thất Villa - Khu B" />
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Viết tắt khách hàng" value={form.custAbbr} onChange={setCustAbbr} mono placeholder="RSV" />
            <TextField label="Viết tắt dự án" value={form.projAbbr} onChange={setProjAbbr} mono placeholder="NTB" />
          </div>
          <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
            <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Mã dự án</div>
            <div className="text-sm" style={{ fontFamily: FONT_MONO, color: duplicate ? COLOR.danger : COLOR.blueprint }}>{code || "—"}</div>
            {duplicate && <div className="text-[11px] mt-0.5" style={{ color: COLOR.danger }}>Mã này đã tồn tại — chỉnh lại viết tắt để phân biệt.</div>}
          </div>
          <TextField label="Leader phụ trách" value={form.leader} onChange={set("leader")} />
          <TextField label="Deadline phát hành cho sản xuất" type="date" value={form.deadline} onChange={set("deadline")} mono />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={!canCreate} onClick={submit} icon={Plus}>Tạo dự án</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   EDIT PROJECT MODAL — only reachable from the Dự án list, Leader/Admin only.
   Mã dự án is fixed (flows through every downstream step) — not editable here.
------------------------------------------------------------------------*/
function EditProjectModal({ project, onClose, onSave }) {
  const [form, setForm] = useState({
    customerName: project.customerName || "",
    name: project.name,
    leader: project.leader || "",
    deadline: project.deadline || "",
  });
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const canSave = form.customerName.trim() && form.name.trim();

  function submit() {
    if (!canSave) return;
    onSave({
      ...project,
      customerName: form.customerName.trim(),
      name: form.name.trim(),
      leader: form.leader.trim(),
      deadline: form.deadline,
    });
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.4)" }} onClick={onClose} />
      <div className="relative w-full max-w-md rounded-lg p-5 max-h-[90vh] overflow-y-auto" style={{ background: COLOR.paper, border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>Chỉnh sửa thông tin dự án</h2>
          <IconBtn onClick={onClose}><X size={17} /></IconBtn>
        </div>
        <div className="flex flex-col gap-3">
          <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
            <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Mã dự án (cố định)</div>
            <div className="text-sm" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{project.code}</div>
          </div>
          <TextField label="Khách hàng" value={form.customerName} onChange={set("customerName")} />
          <TextField label="Tên dự án" value={form.name} onChange={set("name")} />
          <TextField label="Leader phụ trách" value={form.leader} onChange={set("leader")} />
          <TextField label="Deadline phát hành cho sản xuất" type="date" value={form.deadline} onChange={set("deadline")} mono />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={!canSave} onClick={submit} icon={Check}>Lưu thay đổi</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   PROJECT DETAIL
------------------------------------------------------------------------*/
/* ----------------------------------------------------------------------
   DỮ LIỆU DỰ ÁN TỪ QUẢN LÝ DỰ ÁN — kỹ thuật mở xem và tải về được
------------------------------------------------------------------------*/
const TEN_LOAI_TAI_LIEU = { design: "Bản vẽ thiết kế", shop: "Shop drawings", spec: "Spec vật liệu" };

function taiBoqKhoiLuong(project, dong, phienBan) {
  const la = dong.filter((d) => !d.laNhom);
  const rows = [
    ["BOQ NHÀ MÁY — KHỐI LƯỢNG (không kèm đơn giá)"],
    ["Mã dự án", project.code, "Tên dự án", project.name],
    ["Phiên bản", phienBan ? `Bản ${phienBan}` : "—", "Số đầu mục", la.length],
    ["Chỉ gồm đầu mục phân bổ Nhà máy; mục Công trường không thuộc hồ sơ kỹ thuật."],
    [],
    ["STT", "Mã WBS", "Tên đầu mục", "ĐVT", "Khối lượng", "Ghi chú"],
  ];
  let stt = 0;
  dong.forEach((d) => rows.push(d.laNhom ? ["", d.code, d.name.toUpperCase()] : [++stt, d.code, d.name, d.unit, d.quantity, d.ghiChu]));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 5 }, { wch: 14 }, { wch: 44 }, { wch: 8 }, { wch: 12 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "BOQ Nha may");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  triggerDownloadBlob(new Blob([out], { type: "application/octet-stream" }), `${project.code}_BOQ_nha_may${phienBan ? `_ban${phienBan}` : ""}.xlsx`);
}

const sl3 = (n) => (Number(n) || 0).toLocaleString("vi-VN", { maximumFractionDigits: 3 });
const TEN_TRUONG_BOQ = { name: "Tên", unit: "ĐVT", quantity: "KL", ghiChu: "Ghi chú" };
const giaTriTruong = (k, v) => (k === "quantity" ? sl3(v) : (v || "—"));

/** Thay đổi BOQ Nhà máy sau lần cập nhật WBS gần nhất — Kỹ thuật rà, bổ sung hồ sơ rồi xác nhận */
function ThayDoiBOQKT({ td, daXem, coQuyen, onXacNhan }) {
  const [ghiChu, setGhiChu] = useState("");
  const conPhai = canCapNhatHoSo(td, daXem);
  if (!td) return null;
  if (!conPhai) {
    if (!daXem || !daXem.phienBan) return null;
    return (
      <div className="text-[11px] flex items-center gap-1.5" style={{ color: COLOR.inkSoft }} data-boq-da-xac-nhan>
        <CheckCircle2 size={12} style={{ color: COLOR.success }} />
        BOQ Nhà máy bản {daXem.phienBan}: đã cập nhật hồ sơ kỹ thuật · {daXem.boi} · {daXem.luc}{daXem.ghiChu ? ` · ${daXem.ghiChu}` : ""}
      </div>
    );
  }
  const dongTom = (d) => (
    <span><span style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{d.code}</span> {d.name} <span style={{ color: COLOR.inkSoft }}>· {sl3(d.quantity)} {d.unit}</span></span>
  );
  return (
    <div className="rounded-lg p-3 flex flex-col gap-2" style={{ background: COLOR.amberSoft, border: `1px solid ${COLOR.amber}` }} data-boq-thay-doi>
      <div className="flex items-start gap-2 text-xs" style={{ color: COLOR.ink }}>
        <AlertCircle size={15} style={{ color: COLOR.amber, flexShrink: 0, marginTop: 1 }} />
        <div>
          <b>BOQ Nhà máy đã thay đổi — bản {td.phienBan}</b>{td.tuBan ? <span> (gộp thay đổi từ bản {td.tuBan})</span> : null}
          <span style={{ color: COLOR.inkSoft }}> · cập nhật WBS {td.luc} · {td.boi}</span>
          <div className="mt-0.5">Rà và bổ sung hồ sơ kỹ thuật liên quan (shop drawings, cấu kiện, BOM, bản vẽ sản xuất), rồi xác nhận đã cập nhật.</div>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 text-[11px]">
        {[
          { ten: "Thêm mới", ds: td.them, mau: COLOR.success, hien: dongTom },
          { ten: "Thay đổi", ds: td.doi, mau: COLOR.amber, hien: (d) => (
            <span><span style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{d.code}</span> {d.name}
              {Object.keys(d.sau).map((k) => (
                <span key={k} className="block pl-3" style={{ color: COLOR.inkSoft }}>{TEN_TRUONG_BOQ[k] || k}: <s>{giaTriTruong(k, d.truoc[k])}</s> → <b style={{ color: COLOR.ink }}>{giaTriTruong(k, d.sau[k])}</b></span>
              ))}
            </span>) },
          { ten: "Bỏ khỏi Nhà máy", ds: td.bo, mau: COLOR.danger, hien: dongTom },
        ].map((n) => (
          <div key={n.ten} className="rounded-lg p-2" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
            <div className="text-[10px] uppercase font-semibold mb-1" style={{ color: n.mau, letterSpacing: "0.06em" }}>{n.ten} ({n.ds.length})</div>
            {n.ds.length === 0 ? <div style={{ color: COLOR.inkSoft }}>—</div> : (
              <div className="flex flex-col gap-1">{n.ds.map((d) => <div key={d.code}>{n.hien(d)}</div>)}</div>
            )}
          </div>
        ))}
      </div>
      {coQuyen ? (
        <div className="flex items-center gap-2 flex-wrap">
          <input value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Ghi chú hồ sơ đã bổ sung (không bắt buộc)"
            className="flex-1 min-w-[240px] px-2.5 py-1.5 rounded-lg text-xs outline-none" style={{ border: `1px solid ${COLOR.line}`, background: "#fff" }} data-ghi-chu-boq />
          <button onClick={() => onXacNhan(ghiChu.trim())} data-xac-nhan-boq
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white" style={{ background: COLOR.blueprint }}>
            <Check size={13} /> Đã cập nhật hồ sơ kỹ thuật
          </button>
        </div>
      ) : (
        <div className="text-[11px]" style={{ color: COLOR.inkSoft }}>Trưởng kỹ thuật xác nhận sau khi bổ sung hồ sơ.</div>
      )}
    </div>
  );
}

function TaiLieuDuAnKT({ du, project, coQuyen, onXacNhanBOQ }) {
  const [loi, setLoi] = useState("");
  const [dang, setDang] = useState("");
  const [moBang, setMoBang] = useState(true);
  const taiLieu = du.taiLieu || [];
  const boq = du.boqKhoiLuong || [];
  const soLa = boq.filter((d) => !d.laNhom).length;
  const daXem = (project.boq && project.boq.daXemThayDoi) || null;
  const td = thayDoiCanXuLy(du.boqThayDoi, du.boqNhaMayLS, daXem && daXem.phienBan);
  const danhDau = {};
  if (canCapNhatHoSo(td, daXem)) {
    td.them.forEach((d) => { danhDau[d.code] = { nhan: "Mới", mau: COLOR.success, nen: COLOR.successSoft }; });
    td.doi.forEach((d) => { danhDau[d.code] = { nhan: "Đổi", mau: COLOR.amber, nen: COLOR.amberSoft }; });
  }
  async function mo(f, taiVe) {
    setLoi("");
    setDang(f.name + (taiVe ? ":tai" : ":xem"));
    try { await moTepHoSoDuAn(f, taiVe); }
    catch (e) { setLoi(e && e.message ? e.message : `Không mở được "${f.name}".`); }
    setDang("");
  }
  const nut = { border: `1px solid ${COLOR.line}`, background: "#fff" };
  return (
    <div className="mt-3 space-y-3">
      <ThayDoiBOQKT td={td} daXem={daXem} coQuyen={coQuyen} onXacNhan={onXacNhanBOQ} />
      <div className="rounded-lg" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }} data-boq-nha-may>
        <div className="flex items-center justify-between gap-2 flex-wrap px-3 py-2">
          <button onClick={() => setMoBang(!moBang)} className="text-xs text-left" style={{ color: COLOR.ink }}>
            <b>BOQ Nhà máy</b> <span style={{ color: COLOR.inkSoft }}>· {soLa} đầu mục{du.boqPhienBan ? ` · bản ${du.boqPhienBan}` : ""} · chỉ mục phân bổ Nhà máy, không kèm đơn giá</span>
            <span className="ml-1.5" style={{ color: COLOR.blueprint }}>{moBang ? "Thu gọn" : "Xem danh sách"}</span>
          </button>
          <button disabled={soLa === 0} onClick={() => taiBoqKhoiLuong(project, boq, du.boqPhienBan)} data-tai-boq-nm
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-40" style={{ ...nut, color: COLOR.blueprint }}>
            <Download size={13} /> Tải BOQ Nhà máy (Excel)
          </button>
        </div>
        {moBang && (
          soLa === 0 ? (
            <div className="px-3 pb-3 text-[11px]" style={{ color: COLOR.inkSoft }}>Dự án chưa có đầu mục phân bổ Nhà máy trong BOQ.</div>
          ) : (
            <div className="overflow-x-auto" style={{ borderTop: `1px solid ${COLOR.line}` }}>
              <table className="w-full text-xs min-w-[640px]">
                <thead>
                  <tr style={{ background: COLOR.paper, color: COLOR.inkSoft }} className="text-[10px] uppercase">
                    <th className="text-left px-3 py-1.5 font-semibold w-28">Mã WBS</th>
                    <th className="text-left px-3 py-1.5 font-semibold">Tên đầu mục</th>
                    <th className="text-left px-3 py-1.5 font-semibold w-16">ĐVT</th>
                    <th className="text-right px-3 py-1.5 font-semibold w-24">Khối lượng</th>
                    <th className="text-left px-3 py-1.5 font-semibold">Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {boq.map((d) => {
                    const dd = danhDau[d.code];
                    return d.laNhom ? (
                      <tr key={d.code} style={{ background: COLOR.paper, borderTop: `1px solid ${COLOR.line}` }}>
                        <td className="px-3 py-1.5 font-semibold" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{d.code}</td>
                        <td className="px-3 py-1.5 font-semibold" colSpan={4} style={{ color: COLOR.ink }}>{d.name}</td>
                      </tr>
                    ) : (
                      <tr key={d.code} data-dong-boq-nm={d.code} style={{ borderTop: `1px solid ${COLOR.line}`, background: dd ? dd.nen : "#fff" }}>
                        <td className="px-3 py-1.5" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{d.code}</td>
                        <td className="px-3 py-1.5" style={{ color: COLOR.ink }}>
                          {d.name}
                          {dd && <span className="ml-1.5 text-[9px] font-semibold px-1.5 py-0.5 rounded-lg text-white" style={{ background: dd.mau }}>{dd.nhan}</span>}
                        </td>
                        <td className="px-3 py-1.5" style={{ color: COLOR.inkSoft }}>{d.unit}</td>
                        <td className="px-3 py-1.5 text-right" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{sl3(d.quantity)}</td>
                        <td className="px-3 py-1.5" style={{ color: COLOR.inkSoft }}>{d.ghiChu}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
      {["design", "shop", "spec"].map((loai) => {
        const ds = taiLieu.filter((t) => t.loai === loai);
        if (ds.length === 0) return null;
        return (
          <div key={loai}>
            <div className="text-[10px] uppercase tracking-wide mb-1" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>{TEN_LOAI_TAI_LIEU[loai]} ({ds.length})</div>
            <div className="space-y-1">
              {ds.map((t) => (
                <div key={loai + t.code} className="rounded-lg px-3 py-2" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-xs" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{t.code}</span>
                      <span className="text-xs ml-2" style={{ color: COLOR.ink }}>{t.name}</span>
                      {(t.vatLieu || t.thuongHieu) && <span className="text-[11px] ml-2" style={{ color: COLOR.inkSoft }}>{[t.vatLieu, t.thuongHieu].filter(Boolean).join(" · ")}</span>}
                    </div>
                    {t.phienBan && <span className="text-[10px] shrink-0" style={{ fontFamily: FONT_MONO, color: COLOR.inkSoft }}>{t.phienBan}</span>}
                  </div>
                  {(t.files || []).length === 0 ? (
                    <div className="text-[11px] mt-1" style={{ color: COLOR.amber }}>Chưa có file đính kèm.</div>
                  ) : (
                    <div className="mt-1.5 flex flex-col gap-1">
                      {t.files.map((f, i) => {
                        const coND = tepCoNoiDung(f);
                        return (
                          <div key={i} className="flex items-center gap-2 px-2 py-1 rounded-lg text-xs" style={{ background: COLOR.paperDeep }}>
                            <Paperclip size={12} style={{ color: COLOR.inkSoft, flexShrink: 0 }} />
                            <span className="truncate flex-1" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{f.name}</span>
                            <span style={{ color: COLOR.inkSoft, flexShrink: 0 }}>{formatBytes(f.size)}</span>
                            {coND ? (
                              <>
                                <button onClick={() => mo(f, false)} title="Xem" className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px]" style={{ ...nut, color: COLOR.blueprint }}>
                                  <Eye size={12} /> {dang === f.name + ":xem" ? "Đang mở…" : "Xem"}
                                </button>
                                <button onClick={() => mo(f, true)} title="Tải về máy" className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px]" style={{ ...nut, color: COLOR.blueprint }}>
                                  <Download size={12} /> {dang === f.name + ":tai" ? "Đang tải…" : "Tải"}
                                </button>
                              </>
                            ) : (
                              <span className="text-[10px]" style={{ color: COLOR.amber, flexShrink: 0 }} title="Bản ghi cũ chỉ lưu tên file">Chưa có nội dung — nhờ QLDA tải lại</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {taiLieu.length === 0 && (
        <div className="text-[11px]" style={{ color: COLOR.inkSoft }}>Dự án này chưa khai báo bản vẽ hay spec ở Quản lý dự án.</div>
      )}
      {loi && <p className="text-[11px]" style={{ color: COLOR.danger }}>{loi}</p>}
    </div>
  );
}

/* ----------------------------------------------------------------------
   BƯỚC 3 — BOM TẠM (đặt hàng trước) và BOM CHÍNH (ghi đè BOM tạm, báo phần cần đặt thêm)
------------------------------------------------------------------------*/
const soVN = (n) => (Math.round((Number(n) || 0) * 1000) / 1000).toLocaleString("vi-VN");

function sangDongBom(itemsNhap, catalog, projectCode) {
  // Mục GCN còn mã tự sinh kiểu cũ (GCN-01…) → đổi sang mã chuẩn trước khi phát hành
  const { items } = chuanHoaMaGCN(itemsNhap, projectCode || "", (it) => it?.giaCongNgoai === true && !!it.materialCode);
  return (items || []).filter((it) => it.materialCode && Number(it.quantity) > 0).map((it) => {
    // Mục gia công ngoài: giữ mã / tên / ĐVT nhập tay, mang theo bản vẽ / tài liệu đính kèm
    if (it.giaCongNgoai) return {
      groupCode: NHOM_GCN, materialCode: String(it.materialCode).trim().toUpperCase(), materialName: it.materialName || "", unit: it.unit || "",
      quantity: Number(it.quantity) || 0, brandCode: "", brandName: "", note: it.note || "", giaCongNgoai: true, tepDinhKem: it.tepDinhKem || [],
    };
    const mat = catalog.find((c) => c.materialCode === it.materialCode);
    return {
      groupCode: it.groupCode || (mat ? mat.groupCode : ""), materialCode: it.materialCode,
      materialName: mat ? mat.materialName : (it.materialName || ""), unit: mat ? mat.unit : (it.unit || ""),
      quantity: Number(it.quantity) || 0,
      brandCode: maTHCua(it, mat), brandName: tenTHCua(it, mat), note: it.note || "",
      ...(it.productCode ? { productCode: it.productCode } : {}),
    };
  });
}

function xuatCanDatThem(project, ds, loai = "can") {
  const du = loai === "du";
  const rows = [[du ? "BOM TẠM DƯ — KHÔNG LẬP ĐNVT, GHI CHÚ NHẬP KHO PHẦN CHÊNH LỆCH" : "CÁC MỤC CẦN ĐẶT HÀNG THÊM — BOM CHÍNH SO VỚI BOM TẠM"], ["Mã dự án", project.code, "Tên dự án", project.name], [],
    ["STT", "Mã sản phẩm", "Tên sản phẩm", "Thương hiệu", "ĐVT", "SL BOM tạm", "SL BOM chính", du ? "Nhập kho phần dư" : "Cần đặt thêm"],
    ...ds.map((d, i) => [i + 1, d.materialCode, d.materialName, d.thuongHieu || "", d.unit, d.slTam, d.slChinh, du ? -d.chenh : d.chenh])];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 5 }, { wch: 18 }, { wch: 34 }, { wch: 20 }, { wch: 8 }, { wch: 12 }, { wch: 13 }, { wch: 13 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Can dat them");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  triggerDownloadBlob(new Blob([out], { type: "application/octet-stream" }), `${project.code}_${du ? "bom_tam_du" : "can_dat_them"}.xlsx`);
}

function BangChenhLech({ ds, chiCanDat }) {
  const hien = chiCanDat ? ds.filter((d) => d.chenh > 0) : ds;
  return (
    <div className="overflow-x-auto rounded-lg" style={{ border: `1px solid ${COLOR.line}` }}>
      <table className="w-full" style={{ borderCollapse: "collapse", minWidth: 640 }}>
        <thead><tr>
          <th style={GRID_TH}>Mã sản phẩm</th><th style={GRID_TH}>Tên sản phẩm</th><th style={GRID_TH}>ĐVT</th>
          <th style={{ ...GRID_TH, textAlign: "right" }}>BOM tạm</th><th style={{ ...GRID_TH, textAlign: "right" }}>BOM chính</th>
          <th style={{ ...GRID_TH, textAlign: "right" }}>Chênh lệch</th>
        </tr></thead>
        <tbody style={{ background: "#fff" }}>
          {hien.map((d) => (
            <tr key={`${d.materialCode}|${d.thuongHieu || ""}`}>
              <td style={{ ...GRID_TD, padding: "6px 8px", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.ink }}>{maVatTuHienThi(d.materialCode)}</td>
              <td style={{ ...GRID_TD, padding: "6px 8px", fontSize: 12, color: COLOR.ink }}>{d.giaCongNgoai && <span className="rounded-lg px-1.5 py-0.5 mr-1 text-[10px] font-bold" style={{ color: COLOR.amber, border: `1px solid ${COLOR.amber}` }}>GCN · xưởng</span>}{d.materialName || "—"}{d.thuongHieu ? <span style={{ color: COLOR.inkSoft }}> · {d.thuongHieu}</span> : null}</td>
              <td style={{ ...GRID_TD, padding: "6px 8px", fontSize: 12, color: COLOR.inkSoft }}>{d.unit || "—"}</td>
              <td style={{ ...GRID_TD, padding: "6px 8px", fontSize: 12, textAlign: "right", fontFamily: FONT_MONO }}>{soVN(d.slTam)}</td>
              <td style={{ ...GRID_TD, padding: "6px 8px", fontSize: 12, textAlign: "right", fontFamily: FONT_MONO }}>{soVN(d.slChinh)}</td>
              <td style={{ ...GRID_TD, padding: "6px 8px", fontSize: 12, textAlign: "right", fontFamily: FONT_MONO, fontWeight: 600,
                color: d.chenh > 0 ? COLOR.danger : d.chenh < 0 ? COLOR.inkSoft : COLOR.success }}>
                {d.giaCongNgoai ? (d.chenh > 0 ? `+${soVN(d.chenh)} xưởng đề nghị` : d.chenh < 0 ? `${soVN(d.chenh)}` : "Khớp") : d.chenh > 0 ? `+${soVN(d.chenh)} cần đặt` : d.chenh < 0 ? `${soVN(d.chenh)} dư` : "Khớp"}
              </td>
            </tr>
          ))}
          {hien.length === 0 && <tr><td colSpan={6} style={{ padding: 14, textAlign: "center", fontSize: 12, color: COLOR.inkSoft }}>Không có mục nào.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Bước 3 = chỉ BOM tạm; cuối Bước 5 (Hồ sơ SX chính thức — bước cuối của Kỹ thuật) = phát hành BOM chính ghi đè BOM tạm */
function BomTamVaBomChinh({ project, person, catalog, isLeader, patchBom, phan = "tam", onSelectStep }) {
  const dsNCC = useContext(NCCContext);
  /** ĐNVT đã lập của dự án (mọi phiếu chưa từ chối, kể cả chờ duyệt) — trừ ra khỏi phần báo đề nghị */
  const daDNVT = useDaDNVT(project.code);
  const bomTam = project.bomTam || {};
  const coBomChinh = !!(bomTam.bomChinh && bomTam.bomChinh.luc);
  /** BOM tạm gốc (đã đặt trước) — mốc so sánh cho mọi lần phát hành BOM chính, kể cả phát hành lại */
  const tamGoc = coBomChinh ? (bomTam.banTamCu || bomTam.items || []) : (bomTam.items || []);
  const [xemTruoc, setXemTruoc] = useState(null);
  const [loi, setLoi] = useState("");
  const [dang, setDang] = useState("");
  const inputRef = useRef(null);
  const tenMa = (ma) => { const m = catalog.find((c) => c.materialCode === ma); return { name: m ? m.materialName : "", unit: m ? m.unit : "" }; };

  async function phatHanhTam() {
    setLoi(""); setDang("tam");
    try {
      const thieuGCN = dongGCNThieu(bomTam.items);
      if (thieuGCN.length) throw new Error(`Mục gia công ngoài chưa đủ mã / tên / ĐVT: ${thieuGCN.map((it) => it.materialCode || "(chưa có mã)").join(", ")}.`);
      const dong = sangDongBom(bomTam.items, catalog, project.code);
      if (dong.length === 0) throw new Error("BOM tạm chưa có dòng nào có mã và số lượng.");
      const kq = await ghiBomChoCungUng(project.code, project.customerCode || "", dong, "tam", person.name || "");
      if (kq.boQua) throw new Error("Dự án đã có BOM chính nên BOM tạm không phát hành nữa.");
      patchBom({ phatHanhLuc: new Date().toLocaleString("vi-VN"), phatHanhBoi: person.name || "", phatHanhGCN: kq.soGCN || 0 });
    } catch (e) { setLoi(e.message || "Không phát hành được."); }
    setDang("");
  }

  async function docFileChinh(file) {
    setLoi(""); setDang("doc");
    try {
      const kq = await importBomExcel(file, catalog, dsNCC);
      setXemTruoc({ nguon: "file", tenFile: file.name, items: kq.items, canhBao: kq.canhBao,
        chenh: soSanhBom(tamGoc, kq.items, tenMa) });
    } catch (e) { setLoi(e.message || "Không đọc được file BOM chính."); }
    setDang("");
  }

  /* Nhập BOM chính thủ công trên cơ sở BOM tạm đã phát hành: chép BOM tạm thành bản nháp, sửa số lượng / thêm / bớt dòng.
     Bản nháp lưu ở bomTam.nhapChinh để không mất khi rời màn hình. */
  const banNhap = bomTam.nhapChinh || null;
  const daPhatHanhTam = !!bomTam.phatHanhLuc;
  function batDauThuCong() {
    setLoi("");
    if (!daPhatHanhTam && !coBomChinh) { setLoi("BOM tạm chưa phát hành — phát hành BOM tạm ở Bước 3 trước, rồi nhập BOM chính dựa trên đó."); return; }
    const goc = (bomTam.items || []).map((it) => ({ ...it, id: "bi_" + Math.random().toString(36).slice(2, 9) }));
    patchBom({ nhapChinh: { items: goc, tu: coBomChinh ? "BOM chính hiện hành" : `BOM tạm phát hành ${bomTam.phatHanhLuc}`, luc: new Date().toLocaleString("vi-VN"), boi: person.name || "" } });
    setXemTruoc(null);
  }
  function xemChenhThuCong() {
    setLoi("");
    const items = (banNhap?.items || []).filter((it) => it.materialCode);
    const thieuSL = items.filter((it) => !(Number(it.quantity) > 0));
    if (!items.length) { setLoi("Bản nhập tay chưa có dòng nào có mã vật tư."); return; }
    setXemTruoc({ nguon: "thu_cong", tenFile: `Nhập thủ công từ ${banNhap.tu}`, items,
      canhBao: thieuSL.length ? `${thieuSL.length} dòng số lượng 0 sẽ bị bỏ khi ghi.` : "",
      chenh: soSanhBom(tamGoc, items, tenMa) });
  }
  function huyThuCong() { patchBom({ nhapChinh: null }); setXemTruoc(null); }

  function gopTuCauKien() {
    setLoi("");
    const cks = (project.components || []).filter((c) => (c.dossier?.bom?.items || []).length > 0);
    if (cks.length === 0) { setLoi("Chưa có cấu kiện nào lập BOM ở Bước 5 · Hồ sơ SX chính thức."); return; }
    const gop = gopTheoMa(cks.flatMap((c) => c.dossier.bom.items.map((it) => ({ ...it, quantity: Number(it.quantity) || 0 }))));
    const nguonGCN = new Set(cks.flatMap((c) => c.dossier.bom.items.filter((it) => it.giaCongNgoai).map((it) => khoaVatTu(String(it.materialCode || "").trim().toUpperCase(), thuongHieuBom(it)))));
    const items = [...gop.values()].map((it) => ({ ...it, id: "bi_" + Math.random().toString(36).slice(2, 9), quantity: String(it.quantity),
      ...(nguonGCN.has(khoaVatTu(String(it.materialCode || "").trim().toUpperCase(), thuongHieuBom(it))) ? { giaCongNgoai: true } : {}) }));
    const daDuyet = cks.filter((c) => c.dossier.bom.status === "approved").length;
    setXemTruoc({ nguon: "cau_kien", tenFile: `Gộp BOM ${cks.length} cấu kiện (${daDuyet} đã duyệt)`, items, canhBao: daDuyet < cks.length ? `${cks.length - daDuyet} cấu kiện chưa duyệt BOM.` : "",
      chenh: soSanhBom(tamGoc, items, tenMa) });
  }

  async function ghiDe() {
    if (!xemTruoc) return;
    setLoi("");
    const thieuGCN = dongGCNThieu(xemTruoc.items);
    if (thieuGCN.length) { setLoi(`Mục gia công ngoài chưa đủ mã / tên / ĐVT: ${thieuGCN.map((it) => it.materialCode || "(chưa có mã)").join(", ")}.`); return; }
    setDang("ghi");
    try {
      // BOM tạm đã đặt trước: dòng BOM chính mang theo SL BOM tạm → ĐNVT chỉ lập phần thiếu; BOM tạm dư thì báo kho nhập phần dư
      const dong = ganSoBomTam(sangDongBom(xemTruoc.items, catalog, project.code), bomTam.phatHanhLuc ? tamGoc : []);
      // Phần cần đặt thêm: chỉ tính phần BOM chính vượt BOM tạm mà CHƯA đề nghị đủ (đã đề nghị rồi thì không báo lại)
      const demMa = new Map();
      xemTruoc.items.forEach((it) => { const ma = String(it.materialCode || "").trim().toUpperCase(); if (ma) demMa.set(ma, (demMa.get(ma) || 0) + 1); });
      const canDatThem = xemTruoc.chenh
        .filter((d) => d.chenh > 0 && !d.giaCongNgoai)
        .map((d) => {
          const da = timDaDNVT(daDNVT, d.materialCode, d.thuongHieu || "", demMa.get(d.materialCode) === 1);
          return { ...d, chenh: Math.round((d.slChinh - (da?.sl || 0)) * 1000) / 1000 };
        })
        .filter((d) => d.chenh > 0);
      const duThua = xemTruoc.chenh.filter((d) => d.chenh < 0);
      // Đã đề nghị vật tư dư so với BOM chính (phiếu chờ duyệt) → báo điều chỉnh giảm; phiếu đã duyệt thì không báo
      const duDN = duDNVTChoDieuChinh(
        xemTruoc.items.map((it) => ({ ...it, materialCode: String(it.materialCode || "").trim().toUpperCase(), thuongHieu: thuongHieuBom(it), slChinh: Number(it.quantity) || 0, giaCongNgoai: it.giaCongNgoai === true })),
        daDNVT,
      );
      const kqGhi = await ghiBomChoCungUng(project.code, project.customerCode || "", dong, "chinh", person.name || "");
      await thongBaoCanDatThem(project.code, xemTruoc.chenh, person.name || "");
      await thongBaoDuTam(project.code, duDN, person.name || "");
      patchBom({
        banTamCu: tamGoc,
        items: xemTruoc.items,
        bomChinh: { luc: new Date().toLocaleString("vi-VN"), boi: person.name || "", nguon: xemTruoc.nguon, tenFile: xemTruoc.tenFile, soMa: dong.length, soGCN: kqGhi.soGCN || 0 },
        canDatThem, duThua,
        nhapChinh: null,
      });
      setXemTruoc(null);
    } catch (e) { setLoi(e.message || "Không ghi đè được BOM tạm."); }
    setDang("");
  }

  const canDat = bomTam.canDatThem || [];
  const nut = (mau) => ({ border: `1px solid ${mau || COLOR.line}`, background: "#fff", color: mau || COLOR.blueprint });
  // Mức sẵn sàng cho BOM chính: hồ sơ SX chính thức (Bước 5) của các cấu kiện đã phát hành chưa
  const cks = project.components || [];
  const ckPhatHanh = cks.filter((c) => c.released && c.released.at).length;
  const ckCoBom = cks.filter((c) => (c.dossier?.bom?.items || []).length > 0).length;
  const hoSoDu = cks.length > 0 && ckPhatHanh === cks.length;

  return (
    <div className="mt-6 space-y-4">
      {phan === "tam" && (
      <section className="rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-start justify-between gap-2 flex-wrap mb-1">
          <h3 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: COLOR.ink }}>
            <Boxes size={14} style={{ color: COLOR.accent }} /> Bước 3 · BOM tạm
          </h3>
          {coBomChinh ? <Pill bg={COLOR.successSoft} fg={COLOR.success}>Đã thay bằng BOM chính</Pill>
            : bomTam.phatHanhLuc ? <Pill bg={COLOR.blueprintSoft} fg={COLOR.blueprint}>Đã phát hành {bomTam.phatHanhLuc}</Pill> : null}
        </div>
        <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>
          BOM tạm để mua hàng đặt trước. Form mẫu có cột Mã thương hiệu (mã hàng / mã màu của hãng) và Tên thương hiệu. Phát hành để chuỗi cung ứng và kho thấy nhu cầu của dự án.
          BOM chính phát hành ở Bước 5 cùng hồ sơ sản xuất chính thức, và sẽ ghi đè BOM tạm.
        </p>
        <BomItemsEditor
          items={bomTam.items || []}
          onChange={(items) => { patchBom({ items }); }}
          catalog={catalog}
          project={project}
          disabled={!isLeader || coBomChinh}
          tieuDe="BOM TẠM"
        />
        <div className="mt-3">
          <FileUploadField label="File đính kèm (tùy chọn)" files={bomTam.files || []} disabled={!isLeader}
            onAdd={(f) => patchBom({ files: [...(bomTam.files || []), f] })}
            onRemove={(id) => patchBom({ files: (bomTam.files || []).filter((x) => x.id !== id) })} />
        </div>
        <div className="mt-3">
          <TextArea label="Ghi chú" value={bomTam.note || ""} onChange={(v) => isLeader && patchBom({ note: v })} rows={2} />
        </div>
        {isLeader && !coBomChinh && (
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <PrimaryButton icon={Send} disabled={dang === "tam" || !(bomTam.items || []).length} onClick={phatHanhTam}>
              {dang === "tam" ? "Đang phát hành…" : bomTam.phatHanhLuc ? "Phát hành lại BOM tạm" : "Phát hành BOM tạm cho cung ứng"}
            </PrimaryButton>
            {bomTam.phatHanhLuc && <span className="text-[11px]" style={{ color: COLOR.inkSoft }} data-da-phat-hanh-tam>
              {`Đã phát hành ${bomTam.phatHanhLuc}${bomTam.phatHanhBoi ? ` · ${bomTam.phatHanhBoi}` : ""}${bomTam.phatHanhGCN ? ` · đã báo xưởng ${bomTam.phatHanhGCN} mục gia công ngoài` : ""}`}
            </span>}
          </div>
        )}
        {loi && <p className="text-[11px] mt-2" style={{ color: COLOR.danger }} data-loi-bom-tam>{loi}</p>}
        {!isLeader && <LockNote>Chỉ trưởng kỹ thuật / admin phát hành BOM tạm.</LockNote>}
        {coBomChinh && onSelectStep && (
          <button onClick={() => onSelectStep("pstep-5")} className="mt-3 text-[11px] font-medium underline" style={{ color: COLOR.blueprint }}>
            BOM chính đã phát hành {bomTam.bomChinh.luc} — xem ở Bước 5
          </button>
        )}
      </section>
      )}

      {phan === "chinh" && (
      <section className="rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }} data-buoc-bom-chinh>
        <div className="flex items-start justify-between gap-2 flex-wrap mb-1">
          <h3 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: COLOR.ink }}>
            <FileSpreadsheet size={14} style={{ color: COLOR.accent }} /> Phát hành BOM chính · ghi đè BOM tạm
          </h3>
          {coBomChinh && <Pill bg={COLOR.successSoft} fg={COLOR.success}>Đã phát hành {bomTam.bomChinh.luc}</Pill>}
        </div>
        <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>
          Việc cuối của Quản lý kỹ thuật: khi hồ sơ sản xuất chính thức của các cấu kiện ở trên đã phát hành, nhập file BOM chính
          (dò theo tên cột — thêm cột, đổi thứ tự vẫn đọc được), gộp từ BOM của các cấu kiện, hoặc nhập thủ công trên cơ sở BOM tạm đã phát hành.
          Hệ thống so với BOM tạm, báo các mục cần đặt hàng thêm, rồi ghi đè BOM tạm và gửi thông báo cho mua hàng.
        </p>
        <div className="rounded-lg px-3 py-2 mb-3 text-[11px] flex items-center justify-between gap-2 flex-wrap" data-san-sang-bom-chinh
          style={{ background: hoSoDu ? COLOR.successSoft : COLOR.amberSoft || COLOR.paperDeep, color: hoSoDu ? COLOR.success : COLOR.amber, border: `1px solid ${hoSoDu ? COLOR.success : COLOR.amber}` }}>
          <span>
            Hồ sơ SX chính thức: <b>{ckPhatHanh}/{cks.length}</b> cấu kiện đã phát hành · {ckCoBom} cấu kiện có BOM.
            {hoSoDu ? " Đủ căn cứ phát hành BOM chính." : " Nên phát hành đủ hồ sơ các cấu kiện trước khi phát hành BOM chính."}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap mb-3 text-[11px]" style={{ color: COLOR.inkSoft }}>
          BOM tạm hiện có: <b style={{ color: COLOR.ink }}>{(bomTam.items || []).length} dòng</b>
          {bomTam.phatHanhLuc ? ` · phát hành ${bomTam.phatHanhLuc}` : " · chưa phát hành"}
          {onSelectStep && <button onClick={() => onSelectStep("pstep-3")} className="underline" style={{ color: COLOR.blueprint }}>xem Bước 3</button>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => taiFormMauBom({ project, catalog, dsNCC, tieuDe: "BOM CHÍNH", tenFile: `Form-BOM-chinh-${project.code}` })}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium" style={nut(COLOR.accent)}>
            <Download size={13} /> Tải form BOM chính
          </button>
          {isLeader && (
            <>
              <button onClick={() => inputRef.current && inputRef.current.click()} disabled={dang === "doc"}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium" style={nut()}>
                <FileUp size={13} /> {dang === "doc" ? "Đang đọc…" : "Nhập file BOM chính"}
              </button>
              <input ref={inputRef} type="file" accept=".xlsx,.xls,.xlsm,.csv" className="hidden"
                onChange={(e) => { const f = e.target.files[0]; if (f) docFileChinh(f); e.target.value = ""; }} />
              <button onClick={gopTuCauKien} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium" style={nut()}>
                <Layers size={13} /> Gộp từ BOM cấu kiện
              </button>
              {!coBomChinh && (
                <button onClick={batDauThuCong} disabled={!!banNhap} data-nhap-tay-bom-chinh
                  title={daPhatHanhTam ? "Chép BOM tạm đã phát hành thành bản nháp rồi sửa tay" : "Phát hành BOM tạm ở Bước 3 trước"}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50" style={nut(COLOR.accent)}>
                  <Pencil size={13} /> {banNhap ? "Đang nhập thủ công" : "Nhập thủ công từ BOM tạm"}
                </button>
              )}
            </>
          )}
        </div>
        {loi && <p className="text-[11px] mt-2" style={{ color: COLOR.danger }}>{loi}</p>}

        {banNhap && !xemTruoc && (
          <div className="mt-3 rounded-lg p-3 space-y-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.accent}` }} data-ban-nhap-bom-chinh>
            <div className="text-xs flex items-center justify-between gap-2 flex-wrap" style={{ color: COLOR.ink }}>
              <span>
                <b>Bản nhập thủ công</b>{` · dựa trên ${banNhap.tu} · ${(banNhap.items || []).length} dòng`}
                <span style={{ color: COLOR.inkSoft }}> — {coBomChinh
                  ? "đang chỉnh sửa BOM chính đã phát hành: sửa xong bấm phát hành lại để ghi đè và báo lại Kế hoạch / Mua hàng / Kho"
                  : "sửa số lượng, thêm / bớt dòng; bản nháp tự lưu nhưng CHƯA gửi sang Kế hoạch / Mua hàng / Kho"}</span>
              </span>
              <span className="text-[11px]" style={{ color: COLOR.inkSoft }}>Bắt đầu {banNhap.luc}{banNhap.boi ? ` · ${banNhap.boi}` : ""}</span>
            </div>
            {!coBomChinh && (
              <div className="rounded-lg px-3 py-2 text-[11px] font-medium" data-nhap-chinh-chua-phat-hanh
                style={{ background: COLOR.amberSoft || COLOR.paperDeep, color: COLOR.amber, border: `1px solid ${COLOR.amber}` }}>
                Bản nháp chưa phát hành: Kế hoạch, Mua hàng và Kho chưa nhận được BOM này. Bấm "So với BOM tạm & xem trước" rồi "Ghi đè BOM tạm & báo mua hàng" để đẩy sang quy trình tiếp theo.
              </div>
            )}
            <BomItemsEditor
              items={banNhap.items || []}
              onChange={(items) => patchBom({ nhapChinh: { ...banNhap, items } })}
              dsGoc={tamGoc}
              catalog={catalog}
              project={project}
              disabled={!isLeader}
              tieuDe="BOM CHÍNH"
              tenFile={`BOM-chinh-${project.code}`}
            />
            {isLeader && (
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <PrimaryButton icon={Check} onClick={xemChenhThuCong}>So với BOM tạm & xem trước</PrimaryButton>
                <GhostButton icon={X} onClick={huyThuCong}>{coBomChinh ? "Huỷ chỉnh sửa" : "Bỏ bản nhập tay"}</GhostButton>
              </div>
            )}
          </div>
        )}

        {xemTruoc && (() => {
          const can = xemTruoc.chenh.filter((d) => d.chenh > 0);
          const du = xemTruoc.chenh.filter((d) => d.chenh < 0);
          return (
            <div className="mt-3 rounded-lg p-3 space-y-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-xs" style={{ color: COLOR.ink }}>
                <b>{xemTruoc.tenFile}</b> · {xemTruoc.items.length} mã · <span style={{ color: COLOR.danger }}>{can.filter((d) => !d.giaCongNgoai).length} mục cần đặt thêm</span> · {du.filter((d) => !d.giaCongNgoai).length} mục BOM tạm dư
                {xemTruoc.items.some((it) => it.giaCongNgoai) && <span style={{ color: COLOR.amber }} data-xem-truoc-gcn> · {xemTruoc.items.filter((it) => it.giaCongNgoai).length} mục gia công ngoài → báo xưởng</span>}
              </div>
              {xemTruoc.canhBao && <p className="text-[11px]" style={{ color: COLOR.amber }}>{xemTruoc.canhBao}</p>}
              <BangChenhLech ds={xemTruoc.chenh} />
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <PrimaryButton tone="success" icon={Check} disabled={dang === "ghi"} onClick={ghiDe}>
                  {dang === "ghi" ? "Đang ghi…" : coBomChinh ? "Phát hành lại BOM chính & báo mua hàng" : "Ghi đè BOM tạm & báo mua hàng"}
                </PrimaryButton>
                <GhostButton icon={X} onClick={() => setXemTruoc(null)}>{xemTruoc.nguon === "thu_cong" ? "Sửa tiếp bản nhập tay" : "Huỷ"}</GhostButton>
              </div>
            </div>
          );
        })()}

        {coBomChinh && !xemTruoc && !banNhap && (
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px]" style={{ color: COLOR.inkSoft }}>
                BOM chính đã phát hành — chi tiết và bản vẽ / tài liệu đính kèm của mục gia công ngoài được khoá.
              </p>
              {isLeader && (
                <button onClick={batDauThuCong} data-sua-bom-chinh
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium" style={nut(COLOR.accent)}>
                  <Pencil size={13} /> Chỉnh sửa BOM chính
                </button>
              )}
            </div>
            <BomItemsEditor
              items={bomTam.items || []}
              onChange={(items) => { patchBom({ items }); }}
              dsGoc={tamGoc}
              catalog={catalog}
              project={project}
              disabled
              tieuDe="BOM CHÍNH"
              tenFile={`BOM-chinh-${project.code}`}
            />
            <div className="text-[11px]" style={{ color: COLOR.inkSoft }}>
              {bomTam.bomChinh.boi} cập nhật từ <b style={{ color: COLOR.ink }}>{bomTam.bomChinh.tenFile}</b> · {bomTam.bomChinh.soMa} mã{bomTam.bomChinh.soGCN ? ` (đã báo xưởng ${bomTam.bomChinh.soGCN} mục gia công ngoài)` : ""} — BOM tạm phía trên đã được ghi đè.
            </div>
            {canDat.length > 0 ? (
              <>
                <div className="rounded-lg px-3 py-2 flex items-center justify-between gap-2 flex-wrap" style={{ background: COLOR.dangerSoft, border: `1px solid ${COLOR.danger}` }}>
                  <span className="text-xs" style={{ color: COLOR.danger }}><b>{canDat.length} mục cần đặt hàng thêm</b> — đề nghị vật tư chỉ lập phần thiếu so với BOM tạm. Đã gửi thông báo cho mua hàng, kế hoạch và kho.</span>
                  <button onClick={() => xuatCanDatThem(project, canDat)} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium" style={nut(COLOR.danger)}>
                    <Download size={12} /> Xuất Excel
                  </button>
                </div>
                <BangChenhLech ds={canDat} chiCanDat />
              </>
            ) : (
              <div className="rounded-lg px-3 py-2 text-xs" style={{ background: COLOR.successSoft, color: COLOR.success }}>BOM chính không vượt BOM tạm — không phải đặt thêm.</div>
            )}
            {(bomTam.duThua || []).length > 0 && (
              <>
                <div className="rounded-lg px-3 py-2 flex items-center justify-between gap-2 flex-wrap" data-bom-tam-du
                  style={{ background: COLOR.amberSoft || COLOR.paperDeep, border: `1px solid ${COLOR.amber}` }}>
                  <span className="text-xs" style={{ color: COLOR.amber }}>
                    <b>{`${bomTam.duThua.length} mục BOM tạm dư`}</b> — không lập đề nghị vật tư; hàng đã đặt theo BOM tạm về thì ghi chú nhập kho phần chênh lệch. Đã báo kho, kế hoạch và mua hàng.
                  </span>
                  <button onClick={() => xuatCanDatThem(project, bomTam.duThua, "du")} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium" style={nut(COLOR.amber)}>
                    <Download size={12} /> Xuất Excel
                  </button>
                </div>
                <BangChenhLech ds={bomTam.duThua} />
              </>
            )}
          </div>
        )}
      </section>
      )}
    </div>
  );
}

function ProjectDetail({ project, person, catalog, activeStep, onSelectStep, onBack, onUpdate, onOpenComponent, onDeleteComponent, congCuDuLieu }) {
  const [showNewComponent, setShowNewComponent] = useState(false);
  const isLeader = isLeaderRole(person.role);
  // Thông tin và hồ sơ đọc từ Quản lý dự án — khâu trước kỹ thuật.
  // Không đọc từ đơn hàng sản xuất: đơn hàng nằm sau, nhận dữ liệu sản xuất từ đây.
  const du = project.duAn || null;
  const d = daysUntil(project.deadline);
  const deadlineBadge = d === null ? null : d < 0
    ? { text: `Trễ ${Math.abs(d)} ngày`, bg: COLOR.dangerSoft, fg: COLOR.danger }
    : d <= 5 ? { text: `Còn ${d} ngày`, bg: COLOR.amberSoft, fg: COLOR.amber }
    : { text: `Còn ${d} ngày`, bg: COLOR.blueprintSoft, fg: COLOR.blueprint };
  const step = activeStep === "pstep-6" ? "pstep-5" : (activeStep || "pstep-1");

  // Link chia sẻ tới đúng dự án và bước đang mở (đường dẫn đã được App ghi ?nav=engineering&kythuat=…&buoc=…)
  const [daChep, setDaChep] = useState(false);
  useEffect(() => {
    if (!daChep) return;
    const t = setTimeout(() => setDaChep(false), 2000);
    return () => clearTimeout(t);
  }, [daChep]);
  function chepLienKet() {
    const url = window.location.href;
    const xong = () => setDaChep(true);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(xong).catch(() => window.prompt("Sao chép liên kết:", url));
    else window.prompt("Sao chép liên kết:", url);
  }

  function patchBoq(patch) {
    onUpdate({ ...project, boq: { ...project.boq, ...patch, uploadedBy: person.name || project.boq.uploadedBy, uploadedAt: today() } });
  }
  function patchShop(patch) {
    onUpdate({ ...project, shopDrawings: { ...project.shopDrawings, ...patch, uploadedBy: person.name || project.shopDrawings.uploadedBy, uploadedAt: today() } });
  }
  function patchBom(patch) {
    onUpdate({ ...project, bomTam: { ...project.bomTam, ...patch, uploadedBy: person.name || project.bomTam.uploadedBy, uploadedAt: today() } });
  }

  return (
    <div className="p-4 sm:p-6 w-full">
      <button onClick={onBack} className="sm:hidden flex items-center gap-1 text-xs mb-4" style={{ color: COLOR.inkSoft }}>
        <ChevronLeft size={14} /> Danh sách dự án
      </button>

      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <div className="text-xs" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{project.code}</div>
          <h1 className="text-2xl mt-0.5" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>{project.name}</h1>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={chepLienKet} title="Chép liên kết tới dự án và bước đang mở"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium"
            style={{ border: `1px solid ${COLOR.lineStrong}`, color: daChep ? COLOR.success : COLOR.blueprint, background: "#fff" }}>
            {daChep ? <Check size={13} /> : <Link2 size={13} />}
            {daChep ? "Đã chép liên kết" : "Chép liên kết"}
          </button>
          {deadlineBadge && (
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.08em" }}>Deadline phát hành SX</div>
              <div className="text-sm mt-0.5" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{project.deadline || "—"}</div>
              <Pill bg={deadlineBadge.bg} fg={deadlineBadge.fg}>{deadlineBadge.text}</Pill>
            </div>
          )}
        </div>
      </div>

      {/* Mobile step switcher — sidebar tương đương trên web, thanh chọn bước ngang trên mobile */}
      <div className="sm:hidden mt-4 -mx-5 px-5 overflow-x-auto">
        <div className="flex items-center gap-1.5 pb-1" style={{ width: "max-content" }}>
          {PROJECT_STEP_NAV.map((s) => {
            const active = step === s.id;
            const Icon = s.icon;
            return (
              <button key={s.id} onClick={() => onSelectStep(s.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap"
                style={{ background: active ? COLOR.ink : "#fff", color: active ? "#fff" : COLOR.inkSoft, border: `1px solid ${active ? COLOR.ink : COLOR.line}` }}>
                <Icon size={12} /> {s.num} · {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {step === "pstep-1" && (
        <section className="mt-6 rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
          <h3 className="text-sm font-semibold mb-1 flex items-center gap-1.5" style={{ color: COLOR.ink }}>
            <FolderKanban size={14} style={{ color: COLOR.accent }} /> Bước 1 · Thông tin dự án
          </h3>
          <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>
            Trích xuất từ Quản lý dự án — không khai báo lại ở đây. Mã dự án đi xuyên suốt các bước sau (BOQ, BOM, cấu kiện, hồ sơ sản xuất).
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Mã dự án</div>
              <div className="text-sm" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{project.code}</div>
            </div>
            <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Ngày tạo</div>
              <div className="text-sm" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{project.createdAt}</div>
            </div>
            <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Khách hàng</div>
              <div className="text-sm" style={{ color: COLOR.ink }}>{project.customerName || "—"}</div>
            </div>
            <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Tên dự án</div>
              <div className="text-sm" style={{ color: COLOR.ink }}>{project.name}</div>
            </div>
            <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Leader phụ trách</div>
              <div className="text-sm" style={{ color: COLOR.ink }}>{project.leader || "—"}</div>
            </div>
            <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Deadline phát hành cho sản xuất</div>
              <div className="text-sm" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{project.deadline || "—"}</div>
            </div>
            {du && (
              <>
                <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
                  <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Địa điểm thi công</div>
                  <div className="text-sm" style={{ color: COLOR.ink }}>{du.diaDiem || "—"}</div>
                </div>
                <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
                  <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Thời gian dự án</div>
                  <div className="text-sm" style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>
                    {du.ngayBatDau || "—"} → {du.ngayKetThuc || "—"}
                  </div>
                </div>
                <div className="rounded-lg px-3 py-2" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
                  <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Chốt WBS</div>
                  <div className="text-sm" style={{ color: COLOR.ink }}>
                    {du.wbsChotLuc ? `${du.wbsChotLuc}${du.wbsChotBoi ? ` · ${du.wbsChotBoi}` : ""}` : "Chưa chốt"}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {step === "pstep-2" && (
        <section className="mt-6 rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
          <h3 className="text-sm font-semibold mb-1 flex items-center gap-1.5" style={{ color: COLOR.ink }}>
            <FileText size={14} style={{ color: COLOR.accent }} /> Bước 2 · Dữ liệu dự án
          </h3>
          <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>
            Hồ sơ dưới đây trích từ Quản lý dự án — BOQ, bản vẽ thiết kế, shop drawings và spec vật liệu đã khai báo khi lập dự án.
            Phần tải lên bên dưới chỉ dùng cho file bổ sung của kỹ thuật.
          </p>
          {du && (
            <div className="mb-4 rounded-lg p-3" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}` }}>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { ten: "Đầu mục BOQ Nhà máy", so: (du.boqKhoiLuong || []).filter((x) => !x.laNhom).length },
                  { ten: "Bản vẽ thiết kế", so: (du.taiLieu || []).filter((t) => t.loai === "design").length },
                  { ten: "Shop drawings", so: (du.taiLieu || []).filter((t) => t.loai === "shop").length },
                  { ten: "Spec vật liệu", so: (du.taiLieu || []).filter((t) => t.loai === "spec").length },
                ].map((x) => (
                  <div key={x.ten} className="rounded-lg px-3 py-2" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
                    <div className="text-[10px] uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>{x.ten}</div>
                    <div className="text-lg" style={{ fontFamily: FONT_HEAD, color: x.so > 0 ? COLOR.ink : COLOR.inkSoft }}>{x.so}</div>
                  </div>
                ))}
              </div>
              {du.soMoc > 0 && (
                <div className="text-[11px] mt-2" style={{ color: COLOR.inkSoft }}>
                  Timeline dự án: <span style={{ fontFamily: FONT_MONO, color: COLOR.ink }}>{du.soMoc} mốc</span>
                </div>
              )}
              <TaiLieuDuAnKT du={du} project={project} coQuyen={isLeader}
                onXacNhanBOQ={(ghiChu) => onUpdate({ ...project, boq: { ...project.boq, daXemThayDoi: { phienBan: (du.boqThayDoi && du.boqThayDoi.phienBan) || du.boqPhienBan || 0, boi: person.name || "", luc: new Date().toLocaleString("vi-VN"), ghiChu } } })} />
            </div>
          )}
          <FileUploadField label="File BOQ" files={project.boq.files || []} disabled={!isLeader}
            onAdd={(f) => patchBoq({ files: [...(project.boq.files || []), f] })}
            onRemove={(id) => patchBoq({ files: (project.boq.files || []).filter((x) => x.id !== id) })} />
          <div className="mt-4 pt-4" style={{ borderTop: `1px solid ${COLOR.line}` }}>
            <FileUploadField label="Shop drawings đã duyệt" files={project.shopDrawings.files || []} disabled={!isLeader}
              onAdd={(f) => patchShop({ files: [...(project.shopDrawings.files || []), f] })}
              onRemove={(id) => patchShop({ files: (project.shopDrawings.files || []).filter((x) => x.id !== id) })} />
          </div>
          {!isLeader && <LockNote>Chỉ Leader/Admin mới có quyền cập nhật dữ liệu dự án.</LockNote>}
        </section>
      )}

      {step === "pstep-3" && (
        <BomTamVaBomChinh project={project} person={person} catalog={catalog} isLeader={isLeader} patchBom={patchBom} phan="tam" onSelectStep={onSelectStep} />
      )}


      {step === "pstep-4" && (() => {
        const bv = { ...blankBanVeSanXuat(), ...(project.banVeSanXuat || {}) };
        const nhatKy = (viec) => [...(bv.lichSu || []), { luc: new Date().toLocaleString("vi-VN"), boi: person.name || "", viec }];
        const patchBanVe = (patch, viec) => onUpdate({ ...project, banVeSanXuat: { ...bv, ...patch, ...(viec ? { lichSu: nhatKy(viec) } : {}) } });
        const kiem = bv.kiemChiTiet || {};
        const daKiem = TIEU_CHI_BAN_VE.filter((t) => bv.checklist[t.key] === true).length;
        const khongDat = TIEU_CHI_BAN_VE.filter((t) => bv.checklist[t.key] === false);
        const dayDu = daKiem === TIEU_CHI_BAN_VE.length;
        const coFile = (bv.files || []).length > 0;
        const daDuyet = !!bv.approvedAt;
        // Trạng thái: chua_co → dang_dung (KTV tải bản vẽ) → cho_kiem (gửi quản lý) → can_sua | da_duyet
        const trangThai = daDuyet ? "da_duyet" : (bv.trangThai || (coFile ? "dang_dung" : "chua_co"));
        const taiDuoc = coTheTaiLen(person.role) && (trangThai === "chua_co" || trangThai === "dang_dung" || trangThai === "can_sua");
        const kiemDuoc = isLeader && trangThai === "cho_kiem";
        const TT = {
          chua_co: { ten: "Chưa có bản vẽ", bg: COLOR.paperDeep, fg: COLOR.inkSoft },
          dang_dung: { ten: "KTV đang dựng", bg: COLOR.blueprintSoft, fg: COLOR.blueprint },
          cho_kiem: { ten: "Chờ quản lý kiểm", bg: COLOR.amberSoft, fg: COLOR.amber },
          can_sua: { ten: "Yêu cầu dựng lại", bg: COLOR.dangerSoft, fg: COLOR.danger },
          da_duyet: { ten: "Đã phê duyệt", bg: COLOR.successSoft, fg: COLOR.success },
        }[trangThai];
        const danhGia = (key, v) => patchBanVe({
          checklist: { ...bv.checklist, [key]: v },
          kiemChiTiet: { ...kiem, [key]: v === null ? { ...(kiem[key] || {}), boi: "", luc: "" } : { ...(kiem[key] || {}), boi: person.name || "", luc: new Date().toLocaleString("vi-VN") } },
        });
        const ghiChuTieuChi = (key, ghiChu) => patchBanVe({ kiemChiTiet: { ...kiem, [key]: { ...(kiem[key] || {}), ghiChu } } });
        const guiKiem = () => {
          // Gửi lại sau khi dựng lại: bỏ kết quả các tiêu chí không đạt để quản lý kiểm lại
          const ck = { ...bv.checklist };
          TIEU_CHI_BAN_VE.forEach((t) => { if (ck[t.key] === false) ck[t.key] = null; });
          patchBanVe({ trangThai: "cho_kiem", checklist: ck, guiKiemBoi: person.name || "", guiKiemLuc: new Date().toLocaleString("vi-VN") },
            trangThai === "can_sua" ? "Gửi lại bản vẽ đã dựng lại để kiểm" : "Gửi bản vẽ cho quản lý kiểm");
        };

        return (
        <section className="mt-6 rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
          <div className="flex items-start justify-between gap-3 flex-wrap mb-1">
            <h3 className="text-sm font-semibold flex items-center gap-1.5" style={{ color: COLOR.ink }}>
              <PenSquare size={14} style={{ color: COLOR.accent }} /> Bước 4 · Dựng bản vẽ sản xuất (File 3D)
            </h3>
            <Pill bg={TT.bg} fg={TT.fg}>{TT.ten}</Pill>
          </div>
          <p className="text-[11px] mb-3" style={{ color: COLOR.inkSoft }}>
            Nhân viên kỹ thuật tải bản vẽ lên rồi gửi kiểm. Trưởng kỹ thuật kiểm từng tiêu chí (Đạt / Không đạt, ghi chú);
            có tiêu chí không đạt thì yêu cầu dựng lại, đạt hết mới phê duyệt và mở khoá cho sản xuất.
          </p>

          {daDuyet ? (
            <div className="rounded-lg p-3 mb-4 flex items-center gap-2" style={{ background: COLOR.successSoft, border: `1px solid ${COLOR.success}` }}>
              <ShieldCheck size={16} style={{ color: COLOR.success }} />
              <div className="text-xs" style={{ color: COLOR.success }}>
                <b>Đã phê duyệt</b> ngày {bv.approvedAt} bởi {bv.approvedBy} — bản vẽ đã mở khoá cho sản xuất.
              </div>
            </div>
          ) : (
            <div className="rounded-lg p-3 mb-4 text-xs" style={{ background: COLOR.paperDeep, border: `1px solid ${COLOR.line}`, color: COLOR.inkSoft }}>
              Đạt {daKiem}/{TIEU_CHI_BAN_VE.length} tiêu chí
              {!coFile && " · Chưa có file bản vẽ"}
              {bv.guiKiemLuc && trangThai === "cho_kiem" && ` · ${bv.guiKiemBoi} gửi kiểm lúc ${bv.guiKiemLuc}`}
              {trangThai === "can_sua" && ` · ${khongDat.length} tiêu chí không đạt, KTV dựng lại rồi gửi kiểm lại`}
            </div>
          )}

          <FileUploadField
            label="File bản vẽ sản xuất (3D / PDF)"
            files={bv.files || []}
            disabled={!taiDuoc}
            onAdd={(f) => patchBanVe({ files: [...(bv.files || []), f], uploadedBy: person.name || bv.uploadedBy, uploadedAt: today(), ...(trangThai === "chua_co" ? { trangThai: "dang_dung" } : {}) }, `Tải lên ${f.name}`)}
            onRemove={(id) => patchBanVe({ files: (bv.files || []).filter((x) => x.id !== id) }, "Gỡ một file bản vẽ")}
          />
          {!coTheTaiLen(person.role) && <LockNote>Chỉ nhân viên kỹ thuật, trưởng kỹ thuật và admin được tải bản vẽ lên.</LockNote>}
          {coTheTaiLen(person.role) && trangThai === "cho_kiem" && <LockNote>Bản vẽ đang chờ quản lý kiểm nên khoá tải lên. Rút lại nếu cần sửa.</LockNote>}
          {daDuyet && <LockNote>Bản vẽ đã phê duyệt nên khoá chỉnh sửa. Bỏ phê duyệt nếu cần thay bản vẽ.</LockNote>}

          {coTheTaiLen(person.role) && (trangThai === "dang_dung" || trangThai === "can_sua") && (
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              <PrimaryButton icon={Send} disabled={!coFile} onClick={guiKiem}>
                {trangThai === "can_sua" ? "Gửi kiểm lại" : "Gửi quản lý kiểm"}
              </PrimaryButton>
              {!coFile && <LockNote>Tải bản vẽ lên trước khi gửi kiểm.</LockNote>}
            </div>
          )}
          {coTheTaiLen(person.role) && !isLeader && trangThai === "cho_kiem" && (
            <div className="mt-3">
              <GhostButton icon={RotateCcw} onClick={() => patchBanVe({ trangThai: "dang_dung" }, "Rút bản vẽ về để sửa")}>Rút lại để sửa</GhostButton>
            </div>
          )}

          <div className="mt-5 pt-4" style={{ borderTop: `1px solid ${COLOR.line}` }}>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.08em" }}>
                Check list kiểm bản vẽ sản xuất
              </h4>
              <span className="text-[11px]" style={{ fontFamily: FONT_MONO, color: dayDu ? COLOR.success : COLOR.inkSoft }}>
                {daKiem}/{TIEU_CHI_BAN_VE.length}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              {TIEU_CHI_BAN_VE.map((t, i) => {
                const kq = bv.checklist[t.key];
                const ct = kiem[t.key] || {};
                return (
                  <div key={t.key} className="rounded-lg px-3 py-2"
                    style={{ background: kq === false ? COLOR.dangerSoft : kq === true ? COLOR.successSoft : "#fff", border: `1px solid ${COLOR.line}` }}>
                    <div className="flex items-start gap-3">
                      <span className="shrink-0 mt-0.5 text-[10px]" style={{ fontFamily: FONT_MONO, color: COLOR.inkSoft }}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs" style={{ color: COLOR.ink }}>{t.label}</div>
                        {(ct.boi || ct.ghiChu) && kq !== null && kq !== undefined && (
                          <div className="text-[10px] mt-0.5" style={{ color: COLOR.inkSoft }}>
                            {ct.boi && `Kiểm bởi ${ct.boi} · ${ct.luc}`}{ct.ghiChu && !kiemDuoc ? ` · ${ct.ghiChu}` : ""}
                          </div>
                        )}
                      </div>
                      {kiemDuoc ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => danhGia(t.key, kq === true ? null : true)} title="Đạt"
                            className="px-2 py-1 rounded-lg text-[10px] font-semibold"
                            style={{ border: `1px solid ${kq === true ? COLOR.success : COLOR.line}`, background: kq === true ? COLOR.success : "#fff", color: kq === true ? "#fff" : COLOR.inkSoft }}>
                            Đạt
                          </button>
                          <button onClick={() => danhGia(t.key, kq === false ? null : false)} title="Không đạt"
                            className="px-2 py-1 rounded-lg text-[10px] font-semibold"
                            style={{ border: `1px solid ${kq === false ? COLOR.danger : COLOR.line}`, background: kq === false ? COLOR.danger : "#fff", color: kq === false ? "#fff" : COLOR.inkSoft }}>
                            Không đạt
                          </button>
                        </div>
                      ) : (
                        <span className="shrink-0 text-[10px] font-semibold px-2 py-1 rounded-lg"
                          style={{ color: kq === true ? COLOR.success : kq === false ? COLOR.danger : COLOR.inkSoft }}>
                          {kq === true ? "Đạt" : kq === false ? "Không đạt" : "Chưa kiểm"}
                        </span>
                      )}
                    </div>
                    {kiemDuoc && kq === false && (
                      <input value={ct.ghiChu || ""} onChange={(e) => ghiChuTieuChi(t.key, e.target.value)}
                        placeholder="Lỗi cần sửa ở tiêu chí này…"
                        className="w-full mt-1.5 px-2 py-1 rounded-lg text-[11px] outline-none"
                        style={{ background: "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink }} />
                    )}
                  </div>
                );
              })}
            </div>

            {kiemDuoc && (
              <textarea
                value={bv.ghiChuKiem || ""}
                onChange={(e) => patchBanVe({ ghiChuKiem: e.target.value })}
                placeholder="Nhận xét chung của người kiểm (nếu có)…"
                rows={2}
                className="w-full mt-2 px-3 py-2 rounded-lg text-xs outline-none"
                style={{ background: "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink }}
              />
            )}
            {!kiemDuoc && bv.ghiChuKiem && <p className="text-[11px] mt-2" style={{ color: COLOR.inkSoft }}>Nhận xét: {bv.ghiChuKiem}</p>}
            {!isLeader && <LockNote>Chỉ trưởng kỹ thuật (hoặc admin) kiểm từng tiêu chí và phê duyệt bản vẽ.</LockNote>}
            {isLeader && !daDuyet && trangThai !== "cho_kiem" && <LockNote>Chờ nhân viên kỹ thuật gửi bản vẽ để kiểm.</LockNote>}
          </div>

          <div className="mt-4 pt-4 flex flex-wrap items-center gap-2" style={{ borderTop: `1px solid ${COLOR.line}` }}>
            {daDuyet ? (
              isLeader && (
                <GhostButton icon={RotateCcw} onClick={() => patchBanVe({ approvedAt: null, approvedBy: "", trangThai: "dang_dung" }, "Bỏ phê duyệt bản vẽ")}>
                  Bỏ phê duyệt
                </GhostButton>
              )
            ) : kiemDuoc && (
              <>
                <PrimaryButton tone="success" icon={ShieldCheck} disabled={!dayDu || !coFile}
                  onClick={() => patchBanVe({ approvedAt: today(), approvedBy: person.name || "Trưởng KT", trangThai: "da_duyet" }, "Phê duyệt bản vẽ — đạt đủ tiêu chí")}>
                  Phê duyệt bản vẽ
                </PrimaryButton>
                <GhostButton icon={AlertCircle} disabled={khongDat.length === 0}
                  onClick={() => patchBanVe({ trangThai: "can_sua" }, `Yêu cầu dựng lại: ${khongDat.map((t) => t.label.split(" ").slice(0, 4).join(" ")).join("; ")}`)}>
                  Yêu cầu dựng lại ({khongDat.length})
                </GhostButton>
                {!dayDu && <LockNote>Còn {TIEU_CHI_BAN_VE.length - daKiem} tiêu chí chưa đạt.</LockNote>}
              </>
            )}
          </div>

          {(bv.lichSu || []).length > 0 && (
            <div className="mt-4 pt-3" style={{ borderTop: `1px solid ${COLOR.line}` }}>
              <div className="text-[10px] uppercase tracking-wide mb-1" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Lịch sử</div>
              <div className="flex flex-col gap-0.5">
                {[...bv.lichSu].reverse().slice(0, 12).map((x, i) => (
                  <div key={i} className="text-[11px]" style={{ color: COLOR.inkSoft }}>
                    <span style={{ fontFamily: FONT_MONO }}>{x.luc}</span> · <b style={{ color: COLOR.ink }}>{x.boi}</b> · {x.viec}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
        );
      })()}

      {step === "pstep-5" && (
        <div className="mt-6">
          <ComponentListSection
            icon={ListChecks}
            title="Bước 5 · Hồ sơ sản xuất chính thức"
            help="Áp dụng cho toàn bộ danh sách cấu kiện. BOM, Checklist cấu kiện, Bản vẽ hướng dẫn lắp ráp, File CNC nesting — mỗi phần do một KTV phụ trách, Leader review/duyệt riêng từng phần. Hồ sơ phát hành xong thì phát hành BOM chính ở cuối bước này."
            components={project.components}
            onOpenComponent={onOpenComponent}
            focus="dossier"
          />

          {/* Phát hành BOM chính — việc cuối của Bước 5, sau khi hồ sơ các cấu kiện đã phát hành */}
          <BomTamVaBomChinh project={project} person={person} catalog={catalog} isLeader={isLeader} patchBom={patchBom} phan="chinh" onSelectStep={onSelectStep} />

          {/* Công cụ dữ liệu dự án (nạp file, tra cứu dữ liệu thô, lọc hàng) — ẩn ở Bước 5 BOM chính */}
        </div>
      )}


      {showNewComponent && (
        <NewComponentModal project={project} catalog={catalog} onClose={() => setShowNewComponent(false)}
          onCreate={(cmp) => { onUpdate({ ...project, components: [...project.components, cmp] }); setShowNewComponent(false); onOpenComponent(cmp.id); }} />
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------
   PROJECT CARD + LIST
------------------------------------------------------------------------*/
function ProjectCard({ project, onOpen, onDelete, onEdit, canManage, soModuleTheoDuAn }) {
  const d = daysUntil(project.deadline);
  const badge = project.isCompleted
    ? { text: "Hoàn tất", bg: COLOR.successSoft, fg: COLOR.success }
    : d === null ? null : d < 0
    ? { text: `Trễ ${Math.abs(d)} ngày`, bg: COLOR.dangerSoft, fg: COLOR.danger }
    : d <= 5 ? { text: `Còn ${d} ngày`, bg: COLOR.amberSoft, fg: COLOR.amber }
    : { text: `Còn ${d} ngày`, bg: COLOR.blueprintSoft, fg: COLOR.blueprint };

  return (
    <div role="button" tabIndex={0} onClick={() => onOpen(project.id)}
      onKeyDown={(e) => { if (e.key === "Enter") onOpen(project.id); }}
      className="text-left rounded-lg p-4 transition-shadow cursor-pointer" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}
      onMouseEnter={(e) => (e.currentTarget.style.boxShadow = "0 2px 10px rgba(28,33,40,0.08)")}
      onMouseLeave={(e) => (e.currentTarget.style.boxShadow = "none")}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{project.code}</span>
        <div className="flex items-center gap-1">
          {badge && <Pill bg={badge.bg} fg={badge.fg}>{badge.text}</Pill>}
          {canManage && (
            <>
              <button title="Sửa thông tin dự án" onClick={(e) => { e.stopPropagation(); onEdit(project); }}
                className="w-6 h-6 flex items-center justify-center rounded-full" style={{ color: COLOR.inkSoft }}
                onMouseEnter={(e) => { e.currentTarget.style.background = COLOR.paperDeep; e.currentTarget.style.color = COLOR.blueprint; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = COLOR.inkSoft; }}>
                <Pencil size={13} />
              </button>
              <button title="Xóa dự án" onClick={(e) => { e.stopPropagation(); onDelete(project); }}
                className="w-6 h-6 flex items-center justify-center rounded-full" style={{ color: COLOR.inkSoft }}
                onMouseEnter={(e) => { e.currentTarget.style.background = COLOR.dangerSoft; e.currentTarget.style.color = COLOR.danger; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = COLOR.inkSoft; }}>
                <Trash2 size={13} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="mt-1.5 text-base font-medium" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>{project.name}</div>
      <div className="mt-1 text-xs" style={{ color: COLOR.inkSoft }}>{project.customerName ? `${project.customerName} · ` : ""}Leader: {project.leader || "—"}</div>
      {project.duAn && (project.duAn.diaDiem || project.duAn.wbsChotLuc) && (
        <div className="mt-1 text-[11px]" style={{ color: COLOR.inkSoft }}>
          {project.duAn.diaDiem ? project.duAn.diaDiem : ""}
          {project.duAn.diaDiem && project.duAn.wbsChotLuc ? " · " : ""}
          {project.duAn.wbsChotLuc ? `WBS chốt ${project.duAn.wbsChotLuc}` : ""}
        </div>
      )}
      {project.duAn && canCapNhatHoSo(thayDoiCanXuLy(project.duAn.boqThayDoi, project.duAn.boqNhaMayLS, project.boq && project.boq.daXemThayDoi && project.boq.daXemThayDoi.phienBan), project.boq && project.boq.daXemThayDoi) && (
        <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-lg" style={{ background: COLOR.amberSoft, color: COLOR.amber }} data-the-boq-doi>
          <AlertCircle size={11} /> BOQ Nhà máy đổi · bản {project.duAn.boqThayDoi.phienBan} · cần bổ sung hồ sơ
        </div>
      )}
      <div className="mt-3 grid grid-cols-3 gap-1">
        {projectStepStats(project, soModuleTheoDuAn).map((s) => <StepStatCell key={s.num} step={s} />)}
      </div>
    </div>
  );
}

function ProjectsHome({ projects, person, onOpen, onNew, onDeleteProject, onUpdateProject, projectsIntegrated, soModuleTheoDuAn }) {
  const [query, setQuery] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [editingProject, setEditingProject] = useState(null);
  // Mặc định ẩn dự án đã hoàn tất và dự án cũ; nút "Hiện dự án đã ẩn" bật lại chúng.
  const [hienTatCa, setHienTatCa] = useState(false);
  const ngayTao = (p) => String(p.createdAt || "").slice(0, 10);
  const mocAn = useMemo(() => {
    const m = projects.find((p) => String(p.code || "").trim().toUpperCase() === MA_DU_AN_MOC_KY_THUAT);
    return m ? ngayTao(m) : "";
  }, [projects]);
  const laDuAnAn = useCallback((p) => {
    if (p.isCompleted) return true;
    if (String(p.code || "").trim().toUpperCase() === MA_DU_AN_MOC_KY_THUAT) return true;
    const d = ngayTao(p);
    if (!d) return false;
    if (d < TU_NGAY_DU_AN_KY_THUAT) return true;
    if (mocAn && d <= mocAn) return true;
    return false;
  }, [mocAn]);
  const dsHien = useMemo(() => {
    if (hienTatCa) return projects;
    return projects.filter((p) => !laDuAnAn(p));
  }, [projects, hienTatCa, laDuAnAn]);
  const soAn = projects.length - dsHien.length;
  const filtered = dsHien.filter((p) => (p.code + " " + p.name + " " + p.leader + " " + (p.customerName || "")).toLowerCase().includes(query.toLowerCase()));
  const totalComponents = dsHien.reduce((s, p) => s + p.components.length, 0);
  const pendingReview = dsHien.reduce((s, p) => s + p.components.filter((c) =>
    c.drawing.status === "in_progress" || Object.values(c.dossier).some((d) => d.status === "in_progress")).length, 0);
  const overdue = dsHien.filter((p) => daysUntil(p.deadline) !== null && daysUntil(p.deadline) < 0).length;
  const canManage = isLeaderRole(person.role) && !projectsIntegrated;

  return (
    <div className="p-4 sm:p-6 w-full">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Dự án", value: dsHien.length, color: COLOR.blueprint },
          { label: "Cấu kiện", value: totalComponents, color: COLOR.ink },
          { label: "Chờ Leader duyệt", value: pendingReview, color: COLOR.amber },
          { label: "Dự án trễ hạn", value: overdue, color: COLOR.danger },
        ].map((s) => (
          <div key={s.label} className="rounded-lg p-4" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
            <div className="text-3xl" style={{ fontFamily: FONT_HEAD, color: s.color }}>{s.value}</div>
            <div className="text-xs mt-1" style={{ color: COLOR.inkSoft }}>{s.label}</div>
          </div>
        ))}
      </div>

      {projectsIntegrated && (
        <p className="text-[11px] mb-4 px-2.5 py-1.5 rounded-lg inline-block" style={{ background: COLOR.blueprintSoft, color: COLOR.blueprint }}>
          Danh sách và hồ sơ lấy từ Quản lý dự án. Tạo, sửa, xoá dự án và khai báo BOQ, bản vẽ, spec ở bên đó — thay đổi tự phản ánh sang đây.
        </p>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: COLOR.inkSoft }} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm theo mã, khách hàng, tên dự án, leader..."
            className="w-full pl-9 pr-3 py-2 rounded-lg text-sm outline-none"
            style={{ background: "#fff", border: `1px solid ${COLOR.line}`, color: COLOR.ink }} />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(soAn > 0 || hienTatCa) && (
            <GhostButton
              icon={hienTatCa ? EyeOff : Eye}
              onClick={() => setHienTatCa((v) => !v)}
            >
              {hienTatCa
                ? `Ẩn dự án đã ẩn${soAn > 0 ? ` (${soAn})` : ""}`
                : `Hiện dự án đã ẩn${soAn > 0 ? ` (${soAn})` : ""}`}
            </GhostButton>
          )}
          {!projectsIntegrated && (
            isLeaderRole(person.role) ? (
              <PrimaryButton icon={Plus} onClick={onNew}>Dự án mới</PrimaryButton>
            ) : (
              <GhostButton icon={Plus} disabled>Chỉ Leader/Admin mới tạo được dự án</GhostButton>
            )
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg p-10 text-center" style={{ background: "#fff", border: `1px dashed ${COLOR.lineStrong}` }}>
          <FolderKanban className="mx-auto mb-2" size={22} style={{ color: COLOR.inkSoft }} />
          <p className="text-sm" style={{ color: COLOR.inkSoft }}>Chưa có dự án nào phù hợp.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => (
            <ProjectCard key={p.id} project={p} onOpen={onOpen} onDelete={setPendingDelete} onEdit={setEditingProject} canManage={canManage} soModuleTheoDuAn={soModuleTheoDuAn} />
          ))}
        </div>
      )}

      {pendingDelete && (
        <ConfirmModal
          title="Xóa dự án này?"
          message={`Toàn bộ dữ liệu của "${pendingDelete.name}" (${pendingDelete.code}) — BOQ, BOM, danh sách cấu kiện và hồ sơ sản xuất — sẽ bị xóa vĩnh viễn khỏi hệ thống. Hành động này không thể hoàn tác.`}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => { onDeleteProject(pendingDelete.id); setPendingDelete(null); }}
        />
      )}
      {editingProject && (
        <EditProjectModal
          project={editingProject}
          onClose={() => setEditingProject(null)}
          onSave={(updated) => { onUpdateProject(updated); setEditingProject(null); }}
        />
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------
   IMPLEMENTATION STATS — tiến độ triển khai 6 bước của từng dự án
------------------------------------------------------------------------*/
function projectStepStats(project, soModuleTheoDuAn) {
  const total = project.components.length;
  const dossierDone = project.components.filter((c) => dossierAllApproved(c.dossier)).length;
  // Bước 5 lấy thêm dữ liệu từ Lệnh sản xuất (module của dự án): có module và BOM chính đã phát hành thì xanh
  const soModule = Number(project.soModule || (soModuleTheoDuAn && soModuleTheoDuAn[project.code]) || 0) || 0;
  const coBomChinh = !!(project.bomTam && project.bomTam.bomChinh && project.bomTam.bomChinh.luc);
  const buoc5Xong = soModule > 0 && coBomChinh;

  const hasBoq = (project.boq.files || []).length > 0;
  const hasShop = (project.shopDrawings.files || []).length > 0;
  const hasBom = (project.bomTam.items || []).length > 0;

  // Bước 4 nay tính theo bản vẽ của cả đơn hàng, không theo từng cấu kiện
  const bv = project.banVeSanXuat || {};
  const bvCoFile = (bv.files || []).length > 0;
  const bvDuyet = !!bv.approvedAt;
  const bvDaKiem = TIEU_CHI_BAN_VE.filter((t) => (bv.checklist || {})[t.key] === true).length;

  function ratioStatus(done, tot) {
    if (tot === 0) return "empty";
    if (done === tot) return "done";
    if (done > 0) return "partial";
    return "pending";
  }

  // Dự án đã chốt hoàn tất bên Dự Án thì mọi bước kỹ thuật coi như đã xong —
  // không thể có chuyện dự án đóng mà hồ sơ kỹ thuật vẫn treo dở dang.
  if (project.isCompleted) {
    return [
      { num: "01", label: "Thông tin dự án", short: "TT dự án", status: "done", detail: "Dự án đã hoàn tất" },
      { num: "02", label: "Dữ liệu dự án", short: "Dữ liệu DA", status: "done", detail: "Dự án đã hoàn tất" },
      { num: "03", label: "BOM tạm", short: "BOM tạm", status: "done", detail: "Dự án đã hoàn tất" },
      { num: "04", label: "Bản vẽ 3D", short: "Bản vẽ 3D", status: "done", detail: "Dự án đã hoàn tất" },
      { num: "05", label: "Hồ sơ SX", short: "Hồ sơ SX", status: "done", detail: "Dự án đã hoàn tất" },
    ];
  }

  return [
    { num: "01", label: "Thông tin dự án", short: "TT dự án", status: "done", detail: "Đã tạo" },
    { num: "02", label: "Dữ liệu dự án", short: "Dữ liệu DA", status: hasBoq && hasShop ? "done" : (hasBoq || hasShop) ? "partial" : "pending", detail: hasBoq && hasShop ? "Đủ BOQ + shop drawing" : hasBoq ? "Thiếu shop drawing" : hasShop ? "Thiếu BOQ" : "Chưa có dữ liệu" },
    { num: "03", label: "BOM tạm", short: "BOM tạm", status: hasBom ? "done" : "pending", detail: hasBom ? "Đã phát hành" : "Chưa có" },
    { num: "04", label: "Bản vẽ 3D", short: "Bản vẽ 3D", status: bvDuyet ? "done" : bvCoFile ? "partial" : "pending", detail: bvDuyet ? "Đã phê duyệt" : bvCoFile ? `Đạt ${bvDaKiem}/${TIEU_CHI_BAN_VE.length} tiêu chí` : "Chưa có bản vẽ" },
    { num: "05", label: "Hồ sơ SX", short: "Hồ sơ SX", status: buoc5Xong ? "done" : ratioStatus(dossierDone, total), detail: buoc5Xong ? `${soModule} module · BOM chính đã phát hành` : total === 0 ? (coBomChinh ? "Chưa có module ở Lệnh sản xuất" : "Chưa có cấu kiện") : `${dossierDone}/${total} cấu kiện` },
  ];
}

const STAT_STATUS_META = {
  done: { bg: COLOR.success, border: COLOR.success, fg: "#fff" },
  partial: { bg: COLOR.amberSoft, border: COLOR.amber, fg: COLOR.amber },
  pending: { bg: "#fff", border: COLOR.line, fg: COLOR.inkSoft },
  empty: { bg: COLOR.paperDeep, border: COLOR.line, fg: COLOR.inkSoft },
};

function StepStatCell({ step }) {
  const m = STAT_STATUS_META[step.status];
  return (
    <div title={`${step.label}: ${step.detail}`} className="rounded-lg px-1 py-1.5 flex flex-col items-center gap-0.5"
      style={{ background: step.status === "done" ? m.bg : (step.status === "partial" ? m.bg : COLOR.paperDeep), border: `1px solid ${m.border}` }}>
      <span style={{ fontSize: 9, fontFamily: FONT_MONO, fontWeight: 700, color: step.status === "done" ? "#fff" : m.fg }}>{step.num}</span>
      <span className="text-center leading-tight" style={{ fontSize: 8, color: step.status === "done" ? "#fff" : m.fg }}>{step.short}</span>
    </div>
  );
}

/* ----------------------------------------------------------------------
   AUTH SCREENS — first-run admin setup + login
------------------------------------------------------------------------*/
function AuthShell({ children, subtitle }) {
  return (
    <div className="w-full min-h-screen flex items-center justify-center p-4" style={{ background: COLOR.paper, fontFamily: FONT_BODY }}>
      <style>{`
        /* Font đã được nạp sẵn ở index.css của app */
      `}</style>
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-6">
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 30, letterSpacing: "0.14em", color: COLOR.ink, fontWeight: 600 }}>DRACO</span>
          <span style={{ fontSize: 10, letterSpacing: "0.2em", color: COLOR.inkSoft, textTransform: "uppercase" }}>Design &amp; Build</span>
          {subtitle && <span className="text-xs mt-2" style={{ color: COLOR.inkSoft }}>{subtitle}</span>}
        </div>
        <div className="rounded-lg p-6" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function FirstRunSetup({ onCreated }) {
  const [form, setForm] = useState({ name: "", username: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    setError("");
    if (!form.name.trim() || !form.username.trim() || !form.password) { setError("Vui lòng điền đầy đủ thông tin."); return; }
    if (form.password.length < 6) { setError("Mật khẩu cần tối thiểu 6 ký tự."); return; }
    if (form.password !== form.confirm) { setError("Mật khẩu nhập lại không khớp."); return; }
    setBusy(true);
    const user = await makeUser({ name: form.name.trim(), username: form.username, password: form.password, role: "admin", createdBy: "system" });
    setBusy(false);
    onCreated(user);
  }

  return (
    <AuthShell subtitle="Thiết lập tài khoản Admin đầu tiên">
      <div className="flex flex-col gap-3">
        <TextField label="Họ tên" value={form.name} onChange={set("name")} placeholder="VD: Trần Long" />
        <TextField label="Tên đăng nhập" value={form.username} onChange={set("username")} mono placeholder="admin" />
        <TextField label="Mật khẩu" type="password" value={form.password} onChange={set("password")} />
        <TextField label="Nhập lại mật khẩu" type="password" value={form.confirm} onChange={set("confirm")} />
        {error && <p className="text-xs" style={{ color: COLOR.danger }}>{error}</p>}
        <PrimaryButton icon={ShieldCheck} disabled={busy} onClick={submit}>
          {busy ? "Đang tạo..." : "Tạo tài khoản Admin"}
        </PrimaryButton>
        <p className="text-[11px] mt-1" style={{ color: COLOR.inkSoft }}>
          Tài khoản này sẽ có toàn quyền quản trị: tạo người dùng khác và phân quyền Leader / KTV.
        </p>
      </div>
    </AuthShell>
  );
}

function LoginForm({ users, onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError("");
    const u = users.find((x) => x.username === username.trim().toLowerCase());
    if (!u || u.status !== "active") { setError("Sai tên đăng nhập hoặc mật khẩu."); return; }
    setBusy(true);
    const hash = await hashPassword(password, u.salt);
    setBusy(false);
    if (hash !== u.passwordHash) { setError("Sai tên đăng nhập hoặc mật khẩu."); return; }
    onLogin(u.id);
  }

  return (
    <AuthShell subtitle="Đăng nhập để tiếp tục">
      <div className="flex flex-col gap-3">
        <TextField label="Tên đăng nhập" value={username} onChange={setUsername} mono />
        <TextField label="Mật khẩu" type="password" value={password} onChange={setPassword} />
        {error && <p className="text-xs" style={{ color: COLOR.danger }}>{error}</p>}
        <PrimaryButton icon={Lock} disabled={busy} onClick={submit}>{busy ? "Đang kiểm tra..." : "Đăng nhập"}</PrimaryButton>
        <p className="text-[11px] mt-1" style={{ color: COLOR.inkSoft }}>
          Chưa có tài khoản? Liên hệ Admin của dự án để được cấp quyền truy cập.
        </p>
      </div>
    </AuthShell>
  );
}

/* ----------------------------------------------------------------------
   USER MANAGEMENT (Admin only)
------------------------------------------------------------------------*/
function NewUserModal({ currentUser, onClose, onCreate }) {
  const [form, setForm] = useState({ name: "", username: "", password: "", role: "ktv" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    setError("");
    if (!form.name.trim() || !form.username.trim() || !form.password) { setError("Vui lòng điền đầy đủ thông tin."); return; }
    if (form.password.length < 6) { setError("Mật khẩu cần tối thiểu 6 ký tự."); return; }
    setBusy(true);
    const user = await makeUser({ name: form.name.trim(), username: form.username, password: form.password, role: form.role, createdBy: currentUser.name });
    setBusy(false);
    onCreate(user);
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.4)" }} onClick={onClose} />
      <div className="relative w-full max-w-md rounded-lg p-5 max-h-[90vh] overflow-y-auto" style={{ background: COLOR.paper, border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>Thêm người dùng</h2>
          <IconBtn onClick={onClose}><X size={17} /></IconBtn>
        </div>
        <div className="flex flex-col gap-3">
          <TextField label="Họ tên" value={form.name} onChange={set("name")} />
          <TextField label="Tên đăng nhập" value={form.username} onChange={set("username")} mono />
          <TextField label="Mật khẩu tạm thời" type="password" value={form.password} onChange={set("password")} />
          <label className="flex flex-col gap-1">
            <span className="text-xs uppercase tracking-wide" style={{ color: COLOR.inkSoft, letterSpacing: "0.06em" }}>Vai trò</span>
            <div className="flex gap-2">
              {["admin", "leader", "ktv"].map((r) => (
                <button key={r} onClick={() => set("role")(r)} className="px-3 py-1.5 rounded-lg text-xs font-medium"
                  style={{ background: form.role === r ? COLOR.ink : "#fff", color: form.role === r ? "#fff" : COLOR.inkSoft, border: `1px solid ${form.role === r ? COLOR.ink : COLOR.line}` }}>
                  {ROLE_META[r].label}
                </button>
              ))}
            </div>
          </label>
          {error && <p className="text-xs" style={{ color: COLOR.danger }}>{error}</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={busy} onClick={submit} icon={UserPlus}>{busy ? "Đang tạo..." : "Tạo người dùng"}</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function ResetPasswordModal({ user, onClose, onReset }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError("");
    if (password.length < 6) { setError("Mật khẩu cần tối thiểu 6 ký tự."); return; }
    setBusy(true);
    const salt = await randomSalt();
    const passwordHash = await hashPassword(password, salt);
    setBusy(false);
    onReset(user.id, salt, passwordHash);
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" style={{ fontFamily: FONT_BODY }}>
      <div className="absolute inset-0" style={{ background: "rgba(28,33,40,0.4)" }} onClick={onClose} />
      <div className="relative w-full max-w-sm rounded-lg p-5" style={{ background: COLOR.paper, border: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>Đặt lại mật khẩu</h2>
          <IconBtn onClick={onClose}><X size={17} /></IconBtn>
        </div>
        <p className="text-xs mb-3" style={{ color: COLOR.inkSoft }}>Cho tài khoản <b style={{ color: COLOR.ink }}>{user.username}</b> ({user.name})</p>
        <TextField label="Mật khẩu mới" type="password" value={password} onChange={setPassword} />
        {error && <p className="text-xs mt-2" style={{ color: COLOR.danger }}>{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <GhostButton onClick={onClose}>Hủy</GhostButton>
          <PrimaryButton disabled={busy} onClick={submit} icon={KeyRound}>{busy ? "Đang lưu..." : "Đặt lại"}</PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function UserManagement({ users, setUsers, currentUser }) {
  const [showNew, setShowNew] = useState(false);
  const [resetUser, setResetUser] = useState(null);
  const [notice, setNotice] = useState(null);

  const adminCount = users.filter((u) => u.role === "admin" && u.status === "active").length;

  function flash(text) {
    setNotice(text);
    setTimeout(() => setNotice(null), 3500);
  }

  function changeRole(user, role) {
    if (user.role === "admin" && role !== "admin" && adminCount <= 1) { flash("Không thể đổi vai trò của Admin cuối cùng."); return; }
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role } : u)));
  }
  function toggleStatus(user) {
    if (user.role === "admin" && user.status === "active" && adminCount <= 1) { flash("Không thể khóa Admin cuối cùng."); return; }
    if (user.id === currentUser.id && user.status === "active") { flash("Không thể tự khóa tài khoản đang đăng nhập."); return; }
    setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: u.status === "active" ? "disabled" : "active" } : u)));
  }
  function removeUser(user) {
    if (user.role === "admin" && adminCount <= 1) { flash("Không thể xóa Admin cuối cùng."); return; }
    if (user.id === currentUser.id) { flash("Không thể tự xóa tài khoản đang đăng nhập."); return; }
    setUsers((prev) => prev.filter((u) => u.id !== user.id));
  }
  function resetPassword(id, salt, passwordHash) {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, salt, passwordHash } : u)));
    setResetUser(null);
    flash("Đã đặt lại mật khẩu.");
  }

  return (
    <div className="p-4 sm:p-6 w-full">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-lg flex items-center gap-2" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>
          <Users size={18} style={{ color: COLOR.accent }} /> Quản trị người dùng
        </h2>
        <PrimaryButton icon={UserPlus} onClick={() => setShowNew(true)}>Thêm người dùng</PrimaryButton>
      </div>
      <p className="text-xs mb-5" style={{ color: COLOR.inkSoft }}>
        Admin có toàn quyền như Leader, đồng thời quản lý tài khoản và phân quyền. Không thể khóa/xóa/đổi vai trò của Admin cuối cùng trong hệ thống.
      </p>

      {notice && (
        <div className="mb-3 px-3 py-2 rounded-lg text-xs" style={{ background: COLOR.dangerSoft, color: COLOR.danger }}>{notice}</div>
      )}

      <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${COLOR.line}` }}>
        <div className="grid grid-cols-12 gap-2 px-3 py-2 text-[10px] uppercase tracking-wide" style={{ background: COLOR.paperDeep, color: COLOR.inkSoft, letterSpacing: "0.06em" }}>
          <div className="col-span-3">Họ tên</div>
          <div className="col-span-2">Tên đăng nhập</div>
          <div className="col-span-2">Vai trò</div>
          <div className="col-span-2">Trạng thái</div>
          <div className="col-span-3 text-right">Hành động</div>
        </div>
        <div className="flex flex-col">
          {users.map((u) => (
            <div key={u.id} className="grid grid-cols-12 gap-2 items-center px-3 py-2.5 text-sm" style={{ borderTop: `1px solid ${COLOR.line}`, background: "#fff" }}>
              <div className="col-span-3 truncate" style={{ color: COLOR.ink }}>
                {u.name} {u.id === currentUser.id && <span className="text-[10px]" style={{ color: COLOR.inkSoft }}>(bạn)</span>}
              </div>
              <div className="col-span-2 text-xs truncate" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{u.username}</div>
              <div className="col-span-2">
                <select value={u.role} onChange={(e) => changeRole(u, e.target.value)}
                  className="text-xs rounded-lg px-2 py-1 outline-none" style={{ border: `1px solid ${COLOR.line}`, background: "#fff", color: COLOR.ink }}>
                  {["admin", "leader", "ktv"].map((r) => <option key={r} value={r}>{ROLE_META[r].label}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <Pill bg={u.status === "active" ? COLOR.successSoft : COLOR.dangerSoft} fg={u.status === "active" ? COLOR.success : COLOR.danger}>
                  {u.status === "active" ? "Hoạt động" : "Đã khóa"}
                </Pill>
              </div>
              <div className="col-span-3 flex items-center justify-end gap-1">
                <IconBtn title="Đặt lại mật khẩu" onClick={() => setResetUser(u)}><KeyRound size={14} /></IconBtn>
                <IconBtn title={u.status === "active" ? "Khóa tài khoản" : "Mở khóa"} onClick={() => toggleStatus(u)}>
                  {u.status === "active" ? <Ban size={14} /> : <RotateCcw size={14} />}
                </IconBtn>
                <IconBtn title="Xóa" onClick={() => removeUser(u)}><Trash2 size={14} /></IconBtn>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showNew && (
        <NewUserModal currentUser={currentUser} onClose={() => setShowNew(false)}
          onCreate={(u) => { setUsers((prev) => [...prev, u]); setShowNew(false); flash("Đã tạo người dùng " + u.username + "."); }} />
      )}
      {resetUser && <ResetPasswordModal user={resetUser} onClose={() => setResetUser(null)} onReset={resetPassword} />}
    </div>
  );
}

/* ----------------------------------------------------------------------
   MATERIAL CATALOG (Leader/Admin) — mã nhóm vật tư & mã vật tư dùng chung
   cho toàn bộ form BOM (BOM tạm, BOM chính thức, thông tin cấu kiện)
------------------------------------------------------------------------*/
function MaterialCatalogAdmin({ catalog, setCatalog, readOnly = false }) {
  const [form, setForm] = useState({ groupCode: "", groupName: "", materialCode: "", materialName: "", unit: "", supplier: "" });
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const canAdd = form.groupCode.trim() && form.groupName.trim() && form.materialCode.trim() && form.materialName.trim();

  function addEntry() {
    if (!canAdd) return;
    setCatalog((prev) => [...prev, {
      id: "mat_" + Date.now(),
      groupCode: form.groupCode.trim().toUpperCase(),
      groupName: form.groupName.trim(),
      materialCode: form.materialCode.trim().toUpperCase(),
      materialName: form.materialName.trim(),
      unit: form.unit.trim() || "Cái",
      supplier: form.supplier.trim(),
    }]);
    setForm({ groupCode: form.groupCode, groupName: form.groupName, materialCode: "", materialName: "", unit: "", supplier: form.supplier });
  }
  function removeEntry(id) {
    setCatalog((prev) => prev.filter((c) => c.id !== id));
  }
  function mergeImported(imported) {
    setCatalog((prev) => {
      const next = [...prev];
      imported.forEach((row) => {
        const i = next.findIndex((c) => c.groupCode === row.groupCode && c.materialCode === row.materialCode);
        if (i >= 0) next[i] = { ...next[i], ...row, id: next[i].id };
        else next.push(row);
      });
      return next;
    });
  }

  return (
    <div className="p-4 sm:p-6 w-full">
      <h2 className="text-lg flex items-center gap-2 mb-1" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>
        <Boxes size={18} style={{ color: COLOR.accent }} /> Danh mục sản phẩm / vật tư
      </h2>
      <p className="text-xs mb-1" style={{ color: COLOR.inkSoft }}>
        Mã nhóm sản phẩm và mã sản phẩm ở đây là nguồn dữ liệu duy nhất — BOM tạm, BOM chính thức và thông tin cấu kiện đều chọn từ danh mục này để đảm bảo đồng bộ dữ liệu.
      </p>
      {readOnly && (
        <p className="text-[11px] mb-4 px-2.5 py-1.5 rounded-lg inline-block" style={{ background: COLOR.blueprintSoft, color: COLOR.blueprint }}>
          Danh mục này đang đồng bộ từ CRM (dùng chung cơ sở dữ liệu). Thêm/sửa vật tư ở "Danh Mục Vật Tư" bên CRM — thay đổi sẽ tự phản ánh sang đây.
        </p>
      )}
      <div className="mb-5">
        <ExcelSyncBar onExport={() => exportCatalogExcel(catalog)} onImport={readOnly ? undefined : async (file) => mergeImported(await importCatalogExcel(file))} disabled={readOnly} />
      </div>

      {!readOnly && (
        <div className="rounded-lg p-4 mb-5" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
          <h3 className="text-sm font-semibold mb-3" style={{ color: COLOR.ink }}>Thêm sản phẩm mới</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <TextField label="Mã nhóm sản phẩm" value={form.groupCode} onChange={set("groupCode")} mono placeholder="MG-MDF" />
            <TextField label="Tên nhóm" value={form.groupName} onChange={set("groupName")} placeholder="Ván MDF" />
            <TextField label="Mã sản phẩm" value={form.materialCode} onChange={set("materialCode")} mono placeholder="MDF-MEL-18-TRANG" />
            <TextField label="Tên sản phẩm" value={form.materialName} onChange={set("materialName")} placeholder="MDF phủ Melamine 18mm - Trắng" />
            <TextField label="Đơn vị tính" value={form.unit} onChange={set("unit")} placeholder="Tấm / m² / Cái..." />
            <TextField label="Nhà cung cấp" value={form.supplier} onChange={set("supplier")} placeholder="VD: An Cường" />
          </div>
          <div className="mt-3">
            <PrimaryButton icon={Plus} disabled={!canAdd} onClick={addEntry}>Thêm vào danh mục</PrimaryButton>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg" style={{ border: `1px solid ${COLOR.line}` }}>
        <table className="w-full" style={{ borderCollapse: "collapse", minWidth: 720 }}>
          <thead>
            <tr>
              <th style={{ ...GRID_TH, width: "14%" }}>Mã nhóm</th>
              <th style={{ ...GRID_TH, width: "18%" }}>Tên nhóm</th>
              <th style={{ ...GRID_TH, width: "16%" }}>Mã sản phẩm</th>
              <th style={{ ...GRID_TH, width: "20%" }}>Tên sản phẩm</th>
              <th style={{ ...GRID_TH, width: "16%" }}>Nhà cung cấp</th>
              <th style={{ ...GRID_TH, width: "8%" }}>ĐVT</th>
              {!readOnly && <th style={{ ...GRID_TH, width: "8%" }}></th>}
            </tr>
          </thead>
          <tbody style={{ background: "#fff" }}>
            {catalog.length === 0 ? (
              <tr><td colSpan={readOnly ? 6 : 7} style={{ padding: "16px", textAlign: "center", fontSize: 12, color: COLOR.inkSoft }}>Danh mục trống.</td></tr>
            ) : catalog.map((c) => (
              <tr key={c.id}>
                <td style={{ ...GRID_TD, padding: "7px 8px", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.blueprint }}>{c.groupCode}</td>
                <td style={{ ...GRID_TD, padding: "7px 8px", fontSize: 12, color: COLOR.ink }}>{c.groupName}</td>
                <td style={{ ...GRID_TD, padding: "7px 8px", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.blueprint }}>{maVatTuHienThi(c.materialCode)}</td>
                <td style={{ ...GRID_TD, padding: "7px 8px", fontSize: 12, color: COLOR.ink }}>{c.materialName}</td>
                <td style={{ ...GRID_TD, padding: "7px 8px", fontSize: 12, color: COLOR.inkSoft }}>{c.supplier || "—"}</td>
                <td style={{ ...GRID_TD, padding: "7px 8px", fontFamily: FONT_MONO, fontSize: 12, color: COLOR.inkSoft }}>{c.unit}</td>
                {!readOnly && (
                  <td style={{ ...GRID_TD, textAlign: "center" }}>
                    <button onClick={() => removeEntry(c.id)} style={{ color: COLOR.danger }}><Trash2 size={12} /></button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------
   PROJECT STEP NAV — used by the left sidebar when a project is open
------------------------------------------------------------------------*/
const PROJECT_STEP_NAV = [
  { id: "pstep-1", num: "01", label: "Thông tin dự án", icon: FolderKanban },
  { id: "pstep-2", num: "02", label: "Dữ liệu dự án", icon: FileText },
  { id: "pstep-3", num: "03", label: "BOM tạm", icon: Boxes },
  { id: "pstep-4", num: "04", label: "Dựng bản vẽ SX (File 3D)", icon: PenSquare },
  { id: "pstep-5", num: "05", label: "Hồ sơ SX chính thức & BOM chính", icon: ListChecks },
];

/* ----------------------------------------------------------------------
   SIDEBAR — persistent left menu on web; steps become menu items
   whenever a project is open. Selecting a step swaps the main content
   to show only that step (not a scroll-to-anchor).
------------------------------------------------------------------------*/
function Sidebar({ currentUser, onLogout, view, setView, project, onBackToProjects, activeStep, onSelectStep, showAdminNav = true, hideOwnNav = false }) {
  const PRIMARY_NAV = [
    { key: "projects", label: "Dự án", icon: FolderKanban },
    // Danh mục vật tư dùng chung ở Quản Trị Hệ Thống, không lặp lại ở đây khi đã tích hợp
    ...(!hideOwnNav && isLeaderRole(currentUser.role) ? [{ key: "materials", label: "Vật tư", icon: Boxes }] : []),
    ...(showAdminNav && isAdminRole(currentUser.role) ? [{ key: "admin", label: "Quản trị", icon: Users }] : []),
  ];

  return (
    <aside className="hidden sm:flex flex-col shrink-0 w-64 h-screen sticky top-0" style={{ background: "#fff", borderRight: `1px solid ${COLOR.line}` }}>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {project ? (
          <>
            <button onClick={onBackToProjects} className="flex items-center gap-1.5 px-2 py-2 text-xs w-full rounded-lg" style={{ color: COLOR.inkSoft }}>
              <ChevronLeft size={14} /> Danh sách dự án
            </button>
            <div className="mt-2 mb-3 px-2">
              <div className="text-[10px]" style={{ fontFamily: FONT_MONO, color: COLOR.blueprint }}>{project.code}</div>
              <div className="text-sm font-medium truncate" style={{ fontFamily: FONT_HEAD, color: COLOR.ink }}>{project.name}</div>
            </div>
            <div className="text-[10px] uppercase tracking-wide px-2 mb-1.5" style={{ color: COLOR.inkSoft, letterSpacing: "0.08em" }}>Các bước</div>
            <div className="flex flex-col gap-0.5">
              {PROJECT_STEP_NAV.map((s) => {
                const active = activeStep === s.id;
                const Icon = s.icon;
                return (
                  <button key={s.id} onClick={() => onSelectStep(s.id)}
                    className="flex items-center gap-2.5 px-2 py-2 rounded-lg text-sm text-left transition-colors"
                    style={{ background: active ? COLOR.paperDeep : "transparent", color: active ? COLOR.ink : COLOR.inkSoft }}>
                    <span className="flex items-center justify-center rounded-full shrink-0" style={{
                      width: 24, height: 24, fontSize: 9, fontFamily: FONT_MONO,
                      background: active ? COLOR.accent : COLOR.paperDeep,
                      color: active ? "#fff" : COLOR.inkSoft,
                      border: `1px solid ${active ? COLOR.accent : COLOR.line}`,
                    }}>
                      {s.num}
                    </span>
                    <span className="truncate" style={{ fontWeight: active ? 600 : 400 }}>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="text-[10px] uppercase tracking-wide px-2 mb-1.5 mt-1" style={{ color: COLOR.inkSoft, letterSpacing: "0.08em" }}>Menu</div>
            <div className="flex flex-col gap-0.5">
              {PRIMARY_NAV.map((n) => {
                const active = view === n.key;
                const Icon = n.icon;
                return (
                  <button key={n.key} onClick={() => setView(n.key)}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-left transition-colors"
                    style={{ background: active ? COLOR.ink : "transparent", color: active ? "#fff" : COLOR.inkSoft }}>
                    <Icon size={15} />
                    <span>{n.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </nav>

      <div className="px-3 py-4" style={{ borderTop: `1px solid ${COLOR.line}` }}>
        <div className="flex items-center gap-2 px-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium truncate" style={{ color: COLOR.ink }}>{currentUser.name}</div>
            {currentUser.username && <div className="text-[10px] truncate" style={{ color: COLOR.inkSoft, fontFamily: FONT_MONO }}>@{currentUser.username}</div>}
          </div>
          <RoleBadge role={currentUser.role} />
          {onLogout && <IconBtn title="Đăng xuất" onClick={onLogout}><LogOut size={15} /></IconBtn>}
        </div>
      </div>
    </aside>
  );
}

/* ----------------------------------------------------------------------
   HEADER
------------------------------------------------------------------------*/
function AppHeader({ currentUser, onLogout, view, setView, showAdminNav = true }) {
  return (
    <header className="sm:hidden sticky top-0 z-20 px-5 py-3.5 flex items-center justify-between flex-wrap gap-2" style={{ background: COLOR.paper, borderBottom: `1px solid ${COLOR.line}` }}>
      <div className="flex items-center gap-3">
        <div className="flex flex-col leading-none">
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 22, letterSpacing: "0.12em", color: COLOR.ink, fontWeight: 600 }}>DRACO</span>
          <span style={{ fontSize: 9, letterSpacing: "0.18em", color: COLOR.inkSoft, textTransform: "uppercase" }}>Design &amp; Build</span>
        </div>

        {isLeaderRole(currentUser.role) && (
          <nav className="flex items-center gap-1 rounded-full p-1 ml-2" style={{ background: "#fff", border: `1px solid ${COLOR.line}` }}>
            {[
              ["projects", "Dự án", FolderKanban],
              ["materials", "Vật tư", Boxes],
              ...(showAdminNav && isAdminRole(currentUser.role) ? [["admin", "Quản trị", Users]] : []),
            ].map(([v, l, Icon]) => (
              <button key={v} onClick={() => setView(v)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium"
                style={{ background: view === v ? COLOR.ink : "transparent", color: view === v ? "#fff" : COLOR.inkSoft }}>
                <Icon size={13} /><span className="hidden sm:inline">{l}</span>
              </button>
            ))}
          </nav>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <RoleBadge role={currentUser.role} />
        {onLogout && <IconBtn title="Đăng xuất" onClick={onLogout}><LogOut size={15} /></IconBtn>}
      </div>
    </header>
  );
}

/* ----------------------------------------------------------------------
   APP ROOT
------------------------------------------------------------------------*/
export default function App({ currentUser: externalUser, projects: externalProjects, materialCatalog: externalCatalog,
  view: externalView, hideOwnSidebar = false, congCuDuLieu = null, suppliers: externalSuppliers = null, moDuAn = null, soModuleTheoDuAn = null } = {}) {
  // Khi menu chính điều khiển: dùng view từ ngoài và ẩn khung menu riêng của module
  // ---- Tích hợp CRM: 3 nguồn dữ liệu có thể đến từ bên ngoài (props) ----
  // Không truyền gì -> module chạy độc lập (đăng nhập/danh mục/dự án riêng, như trước).
  // Truyền props -> dùng chung dữ liệu CRM, 6 bước quy trình bên dưới giữ nguyên không đổi.
  const authIntegrated = !!externalUser;
  const projectsIntegrated = !!(externalProjects && externalProjects.length);
  const catalogIntegrated = !!(externalCatalog && externalCatalog.length);

  // Đã có tài khoản và danh mục từ CRM thì không tải bản riêng của module —
  // đây là 3 lượt đọc Firestore thừa mỗi lần mở màn hình.
  const [localUsers, setLocalUsers] = useUsers(!authIntegrated);
  const [localSessionUserId, setLocalSessionUserId] = useSession(!authIntegrated);
  const [localCatalog, setLocalCatalog] = useMaterialCatalog(!catalogIntegrated);

  // ---- Dự án: nếu tích hợp, chỉ mã/tên/khách hàng/leader/deadline đến từ CRM;
  // BOQ, shop drawings, BOM tạm, cấu kiện vẫn là dữ liệu riêng của module này.
  const [localProjects, setLocalProjects] = useState([]);
  const [projectExtras, setProjectExtras] = useState(null);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const projectsLoadedRef = useRef(false);

  const [innerView, setInnerView] = useState("projects");
  const view = externalView || innerView;
  const setView = externalView ? () => {} : setInnerView;
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [selectedComponentId, setSelectedComponentId] = useState(null);
  const [showNewProject, setShowNewProject] = useState(false);
  const [activeStep, setActiveStep] = useState("pstep-1");
  /** Bước đang mở đọc từ link (?buoc=pstep-5) — chỉ áp dụng cho lần mở dự án đầu tiên */
  const buocTuUrlRef = useRef(readUrlParam("buoc"));

  useEffect(() => {
    if (!selectedProjectId) return;
    if (buocTuUrlRef.current) { setActiveStep(buocTuUrlRef.current); buocTuUrlRef.current = null; return; }
    setActiveStep("pstep-1");
  }, [selectedProjectId]);

  // Được gọi từ màn khác với một mã dự án: mở thẳng màn kỹ thuật của dự án đó
  useEffect(() => {
    if (moDuAn?.ma) { setSelectedProjectId(moDuAn.ma); setSelectedComponentId(null); }
  }, [moDuAn?.ma, moDuAn?.lan]);

  // Link cứng tới dự án đang mở: ?nav=engineering&kythuat=<mã dự án>&buoc=<bước>
  useEffect(() => {
    const ma = readUrlParam("kythuat");
    if (ma) { setSelectedProjectId(ma); setSelectedComponentId(null); }
  }, []);

  // Mỗi lần đổi dự án hoặc bước thì cập nhật đường dẫn — chép trên thanh địa chỉ là thành link chia sẻ
  useEffect(() => {
    writeUrlParam("kythuat", selectedProjectId || null);
    writeUrlParam("buoc", selectedProjectId ? activeStep : null);
  }, [selectedProjectId, activeStep]);

  // Rời màn kỹ thuật thì bỏ hai tham số này, không để dính sang màn khác
  useEffect(() => () => { writeUrlParam("kythuat", null); writeUrlParam("buoc", null); }, []);

  // Chặn hiệu ứng chạy hai lần của React và nhớ bản vừa đọc để khỏi ghi ngược
  const dangNapDuAnRef = useRef(false);
  const banLuuDuAnRef = useRef(null);

  useEffect(() => {
    if (dangNapDuAnRef.current) return;
    dangNapDuAnRef.current = true;
    // Dự án tích hợp nạp ở effect bên dưới, theo danh sách mã dự án của CRM
    if (projectsIntegrated) return;
    (async () => {
      let p = null;
      try { p = await window.storage.get("draco-projects-v2", true); } catch (err) { p = null; }
      const val = p ? JSON.parse(p.value) : (DU_LIEU_MAU_KY_THUAT ? seedProjects() : []);
      banLuuDuAnRef.current = JSON.stringify(val);
      setLocalProjects(val);
      projectsLoadedRef.current = true;
      setProjectsLoaded(true);
    })();
  }, [projectsIntegrated]);

  /**
   * Dự án tích hợp: mỗi dự án lưu một document riêng
   * (`draco-project-extras-v2:<mã dự án>`). Document gộp cũ (v1) chỉ còn là nguồn
   * dự phòng cho dự án chưa có document riêng — nhờ vậy BOM tạm, hồ sơ đã nhập
   * vẫn hiện đủ, và không ghi đè dữ liệu của dự án khác.
   */
  const maDuAnDaNapRef = useRef("");
  useEffect(() => {
    if (!projectsIntegrated) return;
    const codes = (externalProjects || []).map((p) => p.code).filter(Boolean);
    const khoa = codes.join("|");
    if (!khoa || khoa === maDuAnDaNapRef.current) return;
    maDuAnDaNapRef.current = khoa;
    (async () => {
      let extras = {};
      try { extras = (await loadProjectExtrasVaMoc(codes)).extras || {}; } catch (err) { extras = {}; }
      banLuuDuAnRef.current = JSON.stringify(extras);
      setProjectExtras(extras);
      projectsLoadedRef.current = true;
      setProjectsLoaded(true);
    })();
  }, [projectsIntegrated, externalProjects]);

  useEffect(() => {
    if (!projectsLoadedRef.current) return;
    if (projectsIntegrated) {
      if (projectExtras === null) return;
      let truoc = {};
      try { truoc = JSON.parse(banLuuDuAnRef.current || "{}") || {}; } catch (err) { truoc = {}; }
      const thayDoi = Object.keys(projectExtras).filter((code) => JSON.stringify(projectExtras[code]) !== JSON.stringify(truoc[code]));
      if (thayDoi.length === 0) return; // không đổi thì không ghi
      banLuuDuAnRef.current = JSON.stringify(projectExtras);
      // Chỉ ghi document của dự án vừa đổi — không ghi đè dữ liệu dự án khác
      thayDoi.forEach((code) => { saveProjectExtras(code, projectExtras[code]).catch(() => {}); });
    } else {
      const chuoi = JSON.stringify(localProjects);
      if (chuoi === banLuuDuAnRef.current) return;
      banLuuDuAnRef.current = chuoi;
      window.storage.set("draco-projects-v2", chuoi, true).catch(() => {});
    }
  }, [localProjects, projectExtras, projectsIntegrated]);

  // Hiện danh sách ngay từ dữ liệu CRM đã có sẵn, không chờ đọc xong phần bổ sung.
  // Trước đây chờ projectExtras mới render nên màn hình trống vài trăm ms, tưởng là treo.
  const projects = projectsIntegrated
    ? externalProjects.map((p) => ({
        ...blankProjectExtras(),
        id: p.code,
        createdAt: p.createdAt || today(),
        ...p,
        ...((projectExtras || {})[p.code] || {}),
      }))
    : localProjects;

  const catalog = catalogIntegrated ? externalCatalog : localCatalog;
  const setCatalog = catalogIntegrated ? () => {} : setLocalCatalog;

  const currentUser = authIntegrated
    ? {
        id: "crm-" + (externalUser.id || externalUser.username || "user"),
        name: externalUser.name || "",
        username: externalUser.username || "",
        role: mapCrmRole(externalUser.role, externalUser.roles, externalUser.chucDanh),
        status: "active",
      }
    : (localUsers || []).find((u) => u.id === localSessionUserId && u.status === "active") || null;

  const selectedProject = useMemo(() => projects.find((p) => p.id === selectedProjectId) || null, [projects, selectedProjectId]);
  const selectedComponent = useMemo(
    () => (selectedProject ? selectedProject.components.find((c) => c.id === selectedComponentId) || null : null),
    [selectedProject, selectedComponentId]
  );

  function updateProject(updated) {
    if (projectsIntegrated) {
      const { code, boq, shopDrawings, bomTam, banVeSanXuat, components } = updated;
      setProjectExtras((prev) => ({ ...(prev || {}), [code]: { boq, shopDrawings, bomTam, banVeSanXuat, components } }));
    } else {
      setLocalProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    }
  }
  function updateComponent(updated) {
    if (!selectedProject) return;
    updateProject({ ...selectedProject, components: selectedProject.components.map((c) => (c.id === updated.id ? updated : c)) });
  }
  function deleteComponent(id) {
    if (!selectedProject) return;
    updateProject({ ...selectedProject, components: selectedProject.components.filter((c) => c.id !== id) });
    setSelectedComponentId(null);
  }
  function createProject(project) {
    if (projectsIntegrated) return; // dự án được tạo bên CRM, không tạo ở đây
    setLocalProjects((prev) => [project, ...prev]);
    setShowNewProject(false);
    setSelectedProjectId(project.id);
  }
  function deleteProject(id) {
    if (projectsIntegrated) return; // dự án được xóa bên CRM, không xóa ở đây
    setLocalProjects((prev) => prev.filter((p) => p.id !== id));
    setSelectedProjectId(null);
  }
  function logout() {
    if (authIntegrated) return; // phiên đăng nhập do CRM quản lý
    setLocalSessionUserId(null);
  }

  // ---- Loading ----
  const stillLoadingAuth = !authIntegrated && (localUsers === null || localSessionUserId === undefined);
  // Khi chạy tích hợp, dữ liệu dự án và danh mục đã có sẵn từ CRM nên hiện được ngay;
  // phần bổ sung đọc từ kho lưu trữ sẽ tự nhập vào sau, không cần chặn màn hình.
  const choDuLieuRieng = !projectsIntegrated ? !projectsLoaded : false;
  if (stillLoadingAuth || choDuLieuRieng || catalog === null) {
    return (
      <div className="w-full h-full min-h-screen flex items-center justify-center" style={{ background: COLOR.paper }}>
        <div className="text-sm" style={{ color: COLOR.inkSoft, fontFamily: FONT_BODY }}>Đang tải dữ liệu…</div>
      </div>
    );
  }

  // ---- Auth gate (chỉ áp dụng khi chạy độc lập, chưa tích hợp CRM) ----
  if (!authIntegrated) {
    if (localUsers.length === 0) {
      return <FirstRunSetup onCreated={(user) => { setLocalUsers([user]); setLocalSessionUserId(user.id); }} />;
    }
    if (!currentUser) {
      return <LoginForm users={localUsers} onLogin={setLocalSessionUserId} />;
    }
  }
  if (!currentUser) {
    return (
      <div className="w-full h-full min-h-screen flex items-center justify-center p-6 text-center" style={{ background: COLOR.paper }}>
        <p className="text-sm" style={{ color: COLOR.inkSoft, fontFamily: FONT_BODY }}>Thiếu thông tin người dùng từ CRM (prop currentUser). Vui lòng kiểm tra lại tích hợp đăng nhập.</p>
      </div>
    );
  }

  const person = { name: currentUser.name, role: currentUser.role };

  // Thủ kho / admin: được bấm badge "Chờ thủ kho duyệt" trong BOM để chỉnh và duyệt vật tư mới
  const dsVaiTro = [externalUser?.role, ...(externalUser?.roles || [])].filter(Boolean).map((r) => String(r).trim().toLowerCase().replace(/[\s-]+/g, "_"));
  const chucDanh = String(externalUser?.chucDanh || "").toLowerCase();
  const duyetVatTu = currentUser.role === "admin"
    || dsVaiTro.some((r) => ["admin", "ceo", "warehouse_manager", "vt_nhan_vien_kho", "thu_kho"].includes(r) || r.includes("warehouse") || r.includes("thu_kho"))
    || /thủ kho|thu kho|nhân viên kho|nhan vien kho|warehouse/.test(chucDanh);

  return (
    <QuyenKTContext.Provider value={{ chiXem: currentUser.role === "xem", duyetVatTu, tenNguoiDuyet: currentUser.name || "" }}>
    <NCCContext.Provider value={externalSuppliers || []}>
    <div className="w-full min-h-screen flex" style={{ background: COLOR.paper, fontFamily: FONT_BODY }}>
      <style>{`
        /* Font đã được nạp sẵn ở index.css của app */
      `}</style>

      {/* Khi menu chính điều khiển, chỉ giữ khung menu lúc vào chi tiết dự án
          (lúc đó nó là thanh 6 bước quy trình, không phải menu Dự án/Vật tư) */}
      {!(hideOwnSidebar && !selectedProject) && (
      <Sidebar
        currentUser={currentUser}
        onLogout={authIntegrated ? null : logout}
        view={view}
        setView={(v) => { setView(v); setSelectedProjectId(null); }}
        project={selectedProject}
        onBackToProjects={() => setSelectedProjectId(null)}
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        showAdminNav={!authIntegrated}
      />
      )}

      <div className="flex-1 min-w-0">
        <AppHeader currentUser={currentUser} onLogout={authIntegrated ? null : logout} view={view} setView={(v) => { setView(v); setSelectedProjectId(null); }} showAdminNav={!authIntegrated} />

        <main>
          {view === "admin" && !authIntegrated && isAdminRole(currentUser.role) ? (
            <UserManagement users={localUsers} setUsers={setLocalUsers} currentUser={currentUser} />
          ) : view === "materials" && isLeaderRole(currentUser.role) ? (
            <MaterialCatalogAdmin catalog={catalog} setCatalog={setCatalog} readOnly={catalogIntegrated} />
          ) : !selectedProject ? (
            <ProjectsHome projects={projects} person={person} onOpen={setSelectedProjectId} onNew={() => setShowNewProject(true)} onDeleteProject={deleteProject} onUpdateProject={updateProject} projectsIntegrated={projectsIntegrated} soModuleTheoDuAn={soModuleTheoDuAn} />
          ) : (
            <ProjectDetail
              project={selectedProject}
              person={person}
              catalog={catalog}
              activeStep={activeStep}
              onSelectStep={setActiveStep}
              onBack={() => setSelectedProjectId(null)}
              onUpdate={updateProject}
              onOpenComponent={setSelectedComponentId}
              onDeleteComponent={deleteComponent}
              congCuDuLieu={congCuDuLieu}
            />
          )}
        </main>
      </div>

      {selectedComponent && view !== "admin" && view !== "materials" && (
        <ComponentDetail
          project={selectedProject}
          component={selectedComponent}
          person={person}
          catalog={catalog}
          onClose={() => setSelectedComponentId(null)}
          onUpdate={updateComponent}
          onDelete={deleteComponent}
        />
      )}
      {showNewProject && !projectsIntegrated && (
        <NewProjectModal existing={projects} person={person} onClose={() => setShowNewProject(false)} onCreate={createProject} />
      )}
    </div>
    </NCCContext.Provider>
    </QuyenKTContext.Provider>
  );
}
