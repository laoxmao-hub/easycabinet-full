/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { canLenhSX, khongCanLenh, useMucNhaMayTheoDuAn } from '../lib/canLenhSX';
import { navigateInApp } from '../lib/appNavigation';
import { chonFile3DChuaCauKien, dsFile3D, tenTimCauKien } from '../lib/timFile3D';
import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Table as TableIcon, ChevronRight, ChevronLeft, Trash2, Package, Boxes, Loader2, Pencil, X, Save, Plus, CheckCircle, Eye, EyeOff, FileSearch, Check, CreditCard, ClipboardCheck, GripVertical, GitMerge, Cuboid, MoreVertical, Image as ImageIcon, Code, Factory, ShieldCheck, MessageSquareWarning, BellRing, Gem, ListChecks, RefreshCw, Search, Truck } from "lucide-react";
import AddProjectPanelModal from "../components/project/AddProjectPanelModal";
import { SyncAccessoryMaterialsModal } from "../components/project/SyncAccessoryMaterialsModal";
import { useBangQuyDoiMaVatTu } from "../lib/maVatTuHienThi";
import { taiTatCaVatTu } from "../lib/materialSources";
import { doc, setDoc, getDoc, writeBatch, query, collection, where, getDocs, addDoc, serverTimestamp, updateDoc, onSnapshot } from "firebase/firestore";
import { useAlert } from "../lib/AlertContext";
import { useAuth } from "../lib/AuthContext";
import { laMoHinh3D, layFileKyThuat, moFileKyThuat, useDuLieuSanXuat, PHAN_HO_SO } from "../lib/engineeringData";
import HoSoKyThuatXDT from "../components/HoSoKyThuatXDT";
import { useLanguage } from "../lib/LanguageContext";
import { db, handleFirestoreError, OperationType, onCustomersSnapshot } from "../lib/firebase";
import { batchUpdateProjectModules, batchDeleteProjectModules, deleteProjectConfigAndModules, findProjectConfigId, markProjectCompleted } from "../lib/dualWrite";
import { ProjectEntry, ManagementScreenProps, getModuleQcAggregate, getModuleInstances, apDungCongDoan, laCKDoiTac } from "../types";
import { formatProjectName, getProjectGroupColor } from "../lib/formatters";
import { useWideScreen } from "../lib/useWideScreen";
import { laMaDuAnCu, MOC_DU_AN_CU, thoiDiemTaoDuAn, useAnDuAnCu } from "../lib/duAnCu";
import NutHienDuAnCu from "../components/NutHienDuAnCu";

/** Nhớ trạng thái nút "Hiện dự án cũ" và ô lọc tên dự án khi mở chi tiết rồi trở về danh sách */
let nhoHienDuAnCu = false;
let nhoLocTenDuAn = "";

// Import sub-components
import { DrawingViewerModal } from "../components/project/DrawingViewerModal";
import { DrawingEditorModal } from "../components/project/DrawingEditorModal";
import { NativeModelViewerModal } from "../components/project/NativeModelViewerModal";
import { FileViewerModal } from "../components/project/FileViewerModal";
import { NutTaiAnh } from "../components/KhungXemTep";
import { NativeModelEditorModal } from "../components/project/NativeModelEditorModal";
import { DeleteConfirmationModal } from "../components/project/DeleteConfirmationModal";
import { StatusUpdateModal } from "../components/project/StatusUpdateModal";
import { ModuleDetailModal } from "../components/project/ModuleDetailModal";
import { PackingLoadingLinks } from "../components/project/PackingLoadingLinks";
import { AccessoryUpdateModal } from "../components/project/AccessoryUpdateModal";
import { AddProjectAccessoryModal } from "../components/project/AddProjectAccessoryModal";
import { ExportProposalModal } from "../components/project/ExportProposalModal";
import { BulkDeleteConfirmationModal } from "../components/project/BulkDeleteConfirmationModal";
import { TempLabelsModal } from "../components/project/TempLabelsModal";
import { ProjectHeaderActionsMenu } from "../components/project/ProjectHeaderActionsMenu";
import { ProjectExcelUpdateModal } from "../components/project/ProjectExcelUpdateModal";
import { TaoTemDaModal } from "../components/project/TaoTemDaModal";
import { InDanhSachKienModal } from "../components/project/InDanhSachKienModal";
import { ExcelEditorModal } from "../components/project/ExcelEditorModal";
import { ReceivedStatusModal } from "../components/project/ReceivedStatusModal";
import { QuickMergeModal } from "../components/project/QuickMergeModal";
import { EditProjectInfoModal } from "../components/project/EditProjectInfoModal";
import { AllPhotosByClusterModal } from "../components/project/AllPhotosByClusterModal";
import { MoHinhCauKien3D } from "../components/project/MoHinhCauKien3D";
import { ModuleEditPanel } from "../components/project/ModuleEditPanel";
import { useGLTF } from "@react-three/drei";
import { useDanhSachKhachHang } from "../lib/khachHang";
import { useQuyen } from "../lib/phanQuyen";

export const getEntryTypeClassification = (
    entry: any,
):
    | "Thùng"
    | "Cánh"
    | "Đợt"
    | "Đợt di động"
    | "Mặt HK"
    | "CTHT"
    | "Len, Filler" => {
    const code = entry.moduleCode || "";
    const name = entry.moduleName || entry.name || "";
    const codeLower = code.toLowerCase();
    const nameLower = name.toLowerCase();

    if (
        codeLower.includes("len") ||
        codeLower.includes("filler") ||
        codeLower.includes("fillter") ||
        codeLower.includes("thanh treo") ||
        codeLower.includes("thanh_treo") ||
        nameLower.includes("len") ||
        nameLower.includes("filler") ||
        nameLower.includes("fillter") ||
        nameLower.includes("thanh treo")
    ) {
        return "Len, Filler";
    }

    // Kiểm tra nếu gốc là "Thùng" (nếu cũ không phải Cánh/Mặt HK và không phải CTHT)
    const isOriginalCanhMatHK =
        codeLower.includes("mặt học kéo") ||
        codeLower.includes("mat hoc keo") ||
        codeLower.includes("cửa") ||
        codeLower.includes("cua");
    const isOriginalCTHT =
        codeLower.includes("tấm hoàn thiện") ||
        codeLower.includes("tam hoan thien") ||
        codeLower.includes("hoàn thiện") ||
        codeLower.includes("hoan thien") ||
        codeLower.includes("ctht") ||
        code.split("_").length >= 3;

    if (!isOriginalCanhMatHK && !isOriginalCTHT) {
        return "Thùng";
    }

    // 1. Module nào có "Cánh" hoặc "Cửa" trong tên -> "Cánh"
    if (
        codeLower.includes("cánh") ||
        codeLower.includes("canh") ||
        codeLower.includes("cửa") ||
        codeLower.includes("cua")
    ) {
        return "Cánh";
    }

    // 2. có "Đợt" trong tên -> "Đợt di động"
    if (codeLower.includes("đợt") || codeLower.includes("dot")) {
        return "Đợt di động";
    }

    // 3. có "Mặt" trong tên -> "Mặt HK"
    if (codeLower.includes("mặt") || codeLower.includes("mat")) {
        return "Mặt HK";
    }

    // 4. còn lại -> "CTHT"
    return "CTHT";
};

export const getEntryType = (
    entry: any,
):
    | "Thùng"
    | "Cánh"
    | "Đợt"
    | "Đợt di động"
    | "Mặt HK"
    | "CTHT"
    | "Đá"
    | "Gia công ngoài"
    | "Gia Công Ngoài"
    | "Len, Filler" => {
    const code = entry.moduleCode || "";
    const name = entry.moduleName || entry.name || "";
    const codeLower = code.toLowerCase();
    const nameLower = name.toLowerCase();

    if (
        codeLower.includes("len") ||
        codeLower.includes("filler") ||
        codeLower.includes("fillter") ||
        codeLower.includes("thanh treo") ||
        codeLower.includes("thanh_treo") ||
        nameLower.includes("len") ||
        nameLower.includes("filler") ||
        nameLower.includes("fillter") ||
        nameLower.includes("thanh treo")
    ) {
        return "Len, Filler";
    }

    if (entry.classification) {
        if (
            entry.classification === "Gia Công Ngoài" ||
            entry.classification === "Gia công ngoài"
        ) {
            return "Gia công ngoài";
        }
        if (entry.classification === "Len, Filler") {
            return "Len, Filler";
        }
        return entry.classification;
    }
    return getEntryTypeClassification(entry);
};

export function getParentCodeCandidate(moduleCode: string): string {
    const parts = moduleCode.split("_");
    if (parts.length < 3) return moduleCode;

    const filteredParts = parts.filter((part) => {
        const pLower = part.toLowerCase();
        const isDescriptor =
            pLower.includes("cửa") ||
            pLower.includes("cua") ||
            pLower.includes("mặt học kéo") ||
            pLower.includes("mat hoc keo") ||
            pLower.includes("tấm hoàn thiện") ||
            pLower.includes("tam hoan thien") ||
            pLower.includes("hoàn thiện") ||
            pLower.includes("hoan thien") ||
            pLower.includes("hông") ||
            pLower.includes("hong") ||
            pLower.includes("nóc") ||
            pLower.includes("noc") ||
            pLower.includes("đáy") ||
            pLower.includes("day");
        return !isDescriptor;
    });

    if (filteredParts.length >= 2 && filteredParts.length < parts.length) {
        return filteredParts.join("_");
    }

    return `${parts[0]}_${parts[parts.length - 1]}`;
}

export function buildAndSortTree(filteredList: ProjectEntry[]) {
    const result: (ProjectEntry & { parentId?: string; isChild?: boolean })[] =
        [];

    const allEntriesMap = new Map<string, ProjectEntry>();
    filteredList.forEach((e) => {
        allEntriesMap.set(e.id, e);
    });

    const parents = filteredList.filter((e) => {
        if (e.parentId) return false;
        return getEntryType(e) === "Thùng";
    });

    const parentCodeMap = new Map<string, ProjectEntry>();
    parents.forEach((p) => {
        if (p.moduleCode) parentCodeMap.set(p.moduleCode.toLowerCase(), p);
    });

    const childrenMap = new Map<string, ProjectEntry[]>(); // keyed by parent ID
    const independents: ProjectEntry[] = [];

    filteredList.forEach((e) => {
        if (getEntryType(e) === "Thùng" && !e.parentId) return;

        let parentObj: ProjectEntry | undefined;

        // 1. Check direct database parentId first
        if (e.parentId) {
            parentObj = allEntriesMap.get(e.parentId);
        }

        // 2. Check direct database parentModuleCode next
        if (!parentObj && e.parentModuleCode) {
            parentObj = parents.find(
                (p) =>
                    p.moduleCode &&
                    p.moduleCode.toLowerCase() ===
                        e.parentModuleCode!.toLowerCase(),
            );
        }

        if (parentObj) {
            const targetParentId = parentObj.id;
            if (!childrenMap.has(targetParentId)) {
                childrenMap.set(targetParentId, []);
            }
            childrenMap.get(targetParentId)!.push(e);
        } else {
            independents.push(e);
        }
    });

    // Lấy danh sách các cụm (cluster) có mặt theo thứ tự xuất hiện ban đầu
    const clusterOrder: string[] = [];
    filteredList.forEach((e) => {
        const c = e.cluster || "";
        if (!clusterOrder.includes(c)) {
            clusterOrder.push(c);
        }
    });

    // Nhóm theo Cụm
    clusterOrder.forEach((currentCluster) => {
        // Lấy các Thùng thuộc cụm này
        const clusterParents = parents.filter(
            (p) => (p.cluster || "") === currentCluster,
        );

        clusterParents.forEach((p) => {
            result.push(p);
            const children = childrenMap.get(p.id) || [];
            // Sắp xếp các con thực sự của Thùng: Đợt -> Cánh -> Mặt HK -> CTHT
            const sortedChildren = [...children].sort((a, b) => {
                const typeA = getEntryType(a);
                const typeB = getEntryType(b);

                const order: Record<string, number> = {
                    Đợt: 1,
                    Cánh: 2,
                    "Mặt HK": 3,
                    CTHT: 4,
                    Thùng: 5,
                };
                const valA = order[typeA] || 99;
                const valB = order[typeB] || 99;

                return valA - valB;
            });

            sortedChildren.forEach((c) => {
                result.push({
                    ...c,
                    parentId: p.id,
                    isChild: true,
                });
            });
        });

        // Lấy các phần tử độc lập thuộc cụm này (không có cha Thùng phù hợp từ Code)
        const clusterIndependents = independents.filter(
            (i) => (i.cluster || "") === currentCluster,
        );
        // Sắp xếp các phần tử độc lập: Đợt -> Cánh -> Mặt HK -> CTHT
        const sortedIndependents = [...clusterIndependents].sort((a, b) => {
            const typeA = getEntryType(a);
            const typeB = getEntryType(b);

            const order: Record<string, number> = {
                Đợt: 1,
                Cánh: 2,
                "Mặt HK": 3,
                CTHT: 4,
                Thùng: 5,
            };
            const valA = order[typeA] || 99;
            const valB = order[typeB] || 99;

            return valA - valB;
        });

        sortedIndependents.forEach((i) => {
            result.push({
                ...i,
                isChild: false, // Đứng độc lập ngang hàng với Thùng dưới danh sách của cụm
            });
        });
    });

    // Phòng hờ phần độc lập bị sót
    independents.forEach((i) => {
        if (!result.some((r) => r.id === i.id)) {
            result.push({
                ...i,
                isChild: false,
            });
        }
    });

    // Phòng hờ Thùng bị sót
    parents.forEach((p) => {
        if (!result.some((r) => r.id === p.id)) {
            result.push(p);
            const children = childrenMap.get(p.id) || [];
            children.forEach((c) => {
                result.push({
                    ...c,
                    parentId: p.id,
                    isChild: true,
                });
            });
        }
    });

    return result;
}

const makeShelfModuleCode = (parentCode: string): string => {
    if (!parentCode) return "";
    const bldgRegex = /^(MED026_BLDG\d|BLDG\d)_(.+)$/i;
    const match = parentCode.match(bldgRegex);
    if (match) {
        return `${match[1]}_Đợt di động_${match[2]}`;
    }
    const firstUnderscore = parentCode.indexOf("_");
    if (firstUnderscore !== -1) {
        return (
            parentCode.substring(0, firstUnderscore) +
            "_Đợt di động" +
            parentCode.substring(firstUnderscore)
        );
    }
    return `Đợt di động_${parentCode}`;
};

export function ManagementScreen({
    items,
    projectEntries,
    setProjectEntries,
    selectedProject,
    setSelectedProject,
    loading,
    isSelectMode,
    setIsSelectMode,
    selectedModuleIds,
    setSelectedModuleIds,
    showBulkModal,
    setShowBulkModal,
    setHeaderContent,
    qcTickets = [],
    cheDo = 'duAn',
    onNavigateToTab,
}: ManagementScreenProps) {
    const { user, role, roles, userProfile, hasRole, isGuest, guestProjectCodes, guestProjectListCodes } = useAuth();
    const { showSuccess, showError, showConfirm } = useAlert();
    const { t } = useLanguage();
    const isAdmin = hasRole("admin");
    const quyen = useQuyen();
    // Thủ kho / nhân viên kho được thêm, sửa, xoá vật tư dự án — giống bản 1116
    const canAddVatTu =
        isAdmin ||
        hasRole("warehouse_manager") ||
        userProfile?.chuc_danh?.toLowerCase().includes("kho") === true;
    const quyenBatDauSX = quyen.duocDuyet("bat_dau_sx");
    const quyenSXThieuHoSo = quyen.duocDuyet("bat_dau_sx_thieu_ho_so");
    const quyenTaoDonHang = quyen.heMoi ? quyen.duocDuyet("tao_don_hang_sx") : isAdmin;
    const quyenTaoDuAn = quyen.heMoi ? quyen.duocVaoTab("project-registry") : isAdmin;
    const canReorderProjects =
        isAdmin ||
        hasRole("mod_x1") ||
        hasRole("mod_x2") ||
        hasRole("mod_qc");
    // Xưởng đối tác in tem cấu kiện của xưởng mình như xưởng mình
    const canPrintLabel = isAdmin || hasRole("mod_x1") || hasRole("mod_x2") || hasRole("xuong_doi_tac") || quyen.duocDuyet("in_tem_tam");
    const laXDT = cheDo === 'xuongDoiTac';
    /** Quản lý sản xuất xưởng đối tác: chỉ cấu kiện có phân loại Xưởng đối tác hoặc gắn thẻ đơn xưởng (con đi theo mẹ) */
    const nguonEntries = useMemo(() => {
        if (!laXDT) return projectEntries;
        const me = new Set(projectEntries.filter(laCKDoiTac).map(e => e.id));
        return projectEntries.filter(e => laCKDoiTac(e) || (!!e.parentId && me.has(e.parentId)));
    }, [projectEntries, laXDT]);

    // Load customers for project group mapping
    const [customerProjectMap, setCustomerProjectMap] = useState<Record<string, string>>({});

    // Tên khách hàng tra theo mã, để bảng dự án hiển thị tên đầy đủ
    const [customerNameByCode, setCustomerNameByCode] = useState<Record<string, string>>({});

    // Khai báo dự án mới ngay tại Danh sách dự án
    const [showTaoDuAn, setShowTaoDuAn] = useState(false);
    const [dangTaoDuAn, setDangTaoDuAn] = useState(false);
    /** Tạo đơn hàng sản xuất thủ công: đơn không qua BOQ/WBS, lên đơn ngay */
    const [showTaoDonHang, setShowTaoDonHang] = useState(false);
    const [dangTaoDonHang, setDangTaoDonHang] = useState(false);
    const [formDonHang, setFormDonHang] = useState({
        customerCode: '', projectName: '', projectCode: '', diaDiem: '', ghiChu: '' });
    /** Hồ sơ dự án: trạng thái chốt WBS và đã lên đơn hàng sản xuất hay chưa */
    const [hoSoDuAn, setHoSoDuAn] = useState<any[]>([]);

    useEffect(() => {
        // Khách / công trường: chỉ tải hồ sơ của dự án thuộc tài khoản, không tải toàn bộ hệ thống
        if (isGuest && guestProjectCodes.length === 0) {
            setHoSoDuAn([]);
            return;
        }
        const nguon: any = (isGuest && guestProjectCodes.length > 0)
            ? query(collection(db, 'projectConfigs'), where('projectCode', 'in', guestProjectCodes.slice(0, 30)))
            : collection(db, 'projectConfigs');
        const unsub = onSnapshot(
            nguon,
            snap => setHoSoDuAn(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))),
            err => console.error('Lỗi tải hồ sơ dự án:', err)
        );
        return () => unsub();
    }, [isGuest, guestProjectCodes]);

    /** Hồ sơ dự án đính kèm theo đơn hàng: BOQ, bản vẽ, shop drawing, spec, timeline */
    const [soBOQ, setSoBOQ] = useState<Record<string, number>>({});
    const [soTaiLieu, setSoTaiLieu] = useState<Record<string, Record<string, number>>>({});
    const [soMoc, setSoMoc] = useState<Record<string, number>>({});

    useEffect(() => {
        const dem = (kho: string, dat: (m: Record<string, number>) => void) => onSnapshot(
            collection(db, kho),
            snap => {
                const m: Record<string, number> = {};
                snap.docs.forEach(d => {
                    const ma = (d.data() as any).projectCode;
                    if (ma) m[ma] = (m[ma] || 0) + 1;
                });
                dat(m);
            },
            err => console.error(`Lỗi đếm ${kho}:`, err)
        );
        const u1 = dem('projectBOQ', setSoBOQ);
        const u3 = dem('projectTimeline', setSoMoc);
        const u2 = onSnapshot(collection(db, 'projectDocs'), snap => {
            const m: Record<string, Record<string, number>> = {};
            snap.docs.forEach(d => {
                const x = d.data() as any;
                if (!x.projectCode) return;
                m[x.projectCode] = m[x.projectCode] || {};
                m[x.projectCode][x.loai] = (m[x.projectCode][x.loai] || 0) + 1;
            });
            setSoTaiLieu(m);
        }, err => console.error('Lỗi đếm hồ sơ:', err));
        return () => { u1(); u2(); u3(); };
    }, []);

    /** Các nhãn hồ sơ hiện trên dòng đơn hàng */
    const hoSoKem = (ma: string) => [
        { ten: 'BOQ', so: soBOQ[ma] || 0 },
        { ten: 'Bản vẽ TK', so: soTaiLieu[ma]?.design || 0 },
        { ten: 'Shop DW', so: soTaiLieu[ma]?.shop || 0 },
        { ten: 'Spec', so: soTaiLieu[ma]?.spec || 0 },
        { ten: 'Timeline', so: soMoc[ma] || 0 },
    ].filter(x => x.so > 0);

    /** Dữ liệu sản xuất: hồ sơ sản xuất đã phát hành bên phân hệ Kỹ thuật */
    const { cuaDuAn: duLieuSXCua } = useDuLieuSanXuat();

    /** Mở mô hình 3D bằng trình xem sẵn có trong app */
    const moMoHinh3DSX = async (f: any, cum: string[], ds: ProjectEntry[]) => {
        try {
            const { url } = await layFileKyThuat(f);
            setShowNativeViewer({ url, drawingUrl: "", clusters: cum, entries: ds });
        } catch (err) {
            console.error('Lỗi mở mô hình 3D:', err);
            showError(`Không mở được mô hình "${f?.name || 'file'}". File có thể chưa được tải lên server bên Quản lý kỹ thuật.`);
        }
    };

    /**
     * Mở file hồ sơ sản xuất do kỹ thuật phát hành.
     * PDF, ảnh và văn bản xem ngay trong app; định dạng khác thì tải xuống.
     */
    const moFileSX = async (f: any, nhan = 'Hồ sơ sản xuất') => {
        try {
            const { url, type } = await layFileKyThuat(f);
            if (/^(application\/pdf|image\/|text\/)/.test(type)) {
                setXemFileSX(prev => {
                    if (prev) URL.revokeObjectURL(prev.url);
                    return { ten: f.name, url, nhan };
                });
                return;
            }
            URL.revokeObjectURL(url);
            await moFileKyThuat(f);
        } catch (err) {
            console.error('Lỗi mở file hồ sơ sản xuất:', err);
            showError(`Không mở được "${f?.name || 'file'}". File có thể chưa được tải lên server bên Quản lý kỹ thuật.`);
        }
    };

    /**
     * Lệnh sản xuất: Kế hoạch tạo thủ công → Kỹ thuật cập nhật / phát hành hồ sơ sản xuất
     * → người có quyền "Phê duyệt lệnh sản xuất" bấm duyệt thủ công thì các khâu sản xuất mới mở.
     * Duyệt lệnh ghi ở sanXuatBatDauLuc (giữ tên trường cũ để các phân hệ khác vẫn đọc được).
     */
    const daBatDauSX = (ma: string) => !!hoSoDuAn.find(h => h.projectCode === ma)?.sanXuatBatDauLuc;

    const batDauSanXuat = async (ma: string) => {
        const hs = hoSoDuAn.find(h => h.projectCode === ma);
        if (!hs) return showError('Không tìm thấy hồ sơ dự án.');
        const dl = duLieuSXCua(ma);
        if (!quyenBatDauSX) {
            return showError('Bạn chưa được phân quyền bước "Phê duyệt lệnh sản xuất". Liên hệ admin hoặc CEO.', 'Không có quyền');
        }
        const nguoi = userProfile?.ten_that || user?.displayName || '';
        const chay = async () => {
            try {
                await updateDoc(doc(db, 'projectConfigs', hs.id), {
                    sanXuatBatDauLuc: new Date().toLocaleDateString('vi-VN'),
                    sanXuatBatDauBoi: nguoi,
                    sanXuatThieuHoSo: dl.daPhatHanh === 0,
                    'lenhSX.duyetLuc': new Date().toLocaleString('vi-VN'),
                    'lenhSX.duyetBoi': nguoi,
                    'lenhSX.hoSoKhiDuyet': `${dl.daPhatHanh}/${dl.tong}`,
                });
                showSuccess(`Đã phê duyệt lệnh sản xuất ${ma}. Các khâu sản xuất đã mở cho nhà máy.`);
            } catch (err) {
                console.error('Lỗi bắt đầu sản xuất:', err);
                showError('Không ghi nhận được. Vui lòng thử lại.');
            }
        };
        if (dl.daPhatHanh === 0) {
            if (!quyenSXThieuHoSo) {
                return showError(
                    'Kỹ thuật chưa cập nhật hồ sơ sản xuất: chưa có cấu kiện nào phát hành bên Quản lý kỹ thuật. Chờ KT hoàn tất BOM, Checklist, Bản vẽ lắp ráp và File CNC rồi duyệt lệnh.',
                    'Chưa có hồ sơ kỹ thuật'
                );
            }
            return showConfirm({
                title: 'Duyệt lệnh khi chưa có hồ sơ kỹ thuật',
                message: `Lệnh sản xuất ${ma} chưa có cấu kiện nào phát hành hồ sơ. Bạn đang dùng quyền vượt chốt chặn, hệ thống sẽ ghi nhận là sản xuất thiếu hồ sơ. Vẫn duyệt?`,
                onConfirm: chay,
            });
        }
        showConfirm({
            title: 'Phê duyệt lệnh sản xuất',
            message: `Lệnh ${ma}: Kỹ thuật đã phát hành hồ sơ ${dl.daPhatHanh}/${dl.tong} cấu kiện. Duyệt lệnh và mở các khâu sản xuất cho nhà máy?`,
            onConfirm: chay,
        });
    };

    /** Người duyệt trả lệnh về Kỹ thuật để cập nhật hồ sơ — gửi thông báo cho phòng kỹ thuật */
    const [yeuCauKT, setYeuCauKT] = useState<{ ma: string; noiDung: string } | null>(null);
    const guiYeuCauKT = async () => {
        if (!yeuCauKT) return;
        const hs = hoSoDuAn.find(h => h.projectCode === yeuCauKT.ma);
        const nd = yeuCauKT.noiDung.trim();
        if (!hs || !nd) return showError('Nhập nội dung cần Kỹ thuật cập nhật.', 'Thiếu nội dung');
        const nguoi = userProfile?.ten_that || user?.displayName || '';
        try {
            await updateDoc(doc(db, 'projectConfigs', hs.id), {
                'lenhSX.yeuCauKT': { noiDung: nd, luc: new Date().toLocaleString('vi-VN'), boi: nguoi },
            });
            await addDoc(collection(db, 'notifications'), {
                title: `Lệnh SX ${yeuCauKT.ma}: cần cập nhật hồ sơ kỹ thuật`,
                content: `${nguoi}: ${nd}`,
                type: 'warning',
                targetRoles: ['technical_manager', 'technical_staff', 'mod_x1', 'admin'],
                targetUsers: [], readBy: [], linkTo: 'engineering',
                createdAt: serverTimestamp(),
            });
            showSuccess('Đã gửi yêu cầu cập nhật hồ sơ cho Kỹ thuật.');
            setYeuCauKT(null);
        } catch (err) {
            console.error('Lỗi gửi yêu cầu KT:', err);
            showError('Không gửi được yêu cầu.');
        }
    };

    /* ---------- Kế hoạch tạo lệnh sản xuất thủ công từ dự án đã chốt WBS ---------- */
    const [showTaoLenh, setShowTaoLenh] = useState(false);
    const [dangTaoLenh, setDangTaoLenh] = useState(false);
    const [formLenh, setFormLenh] = useState({ projectCode: '', hanHoanThanh: '', uuTien: 'binh_thuong', ghiChu: '' });
    /**
     * Dự án đã nhận thông báo từ bước trước (QLDA chốt WBS có đầu mục Nhà máy → hệ thống báo Kế hoạch).
     * Chỉ dự án này mới được Kế hoạch lập lệnh — lệnh luôn lập tay, không tự sinh.
     */
    const mucNhaMayDA = useMucNhaMayTheoDuAn();
    const daNhanThongBao = (h: any) => canLenhSX(h, mucNhaMayDA);
    // Dự án đã có nhãn hoàn tất thì không nhắc lập lệnh nữa
    const duAnChoLenh = useMemo(() => hoSoDuAn
        .filter(h => h.projectCode && !h.donHangSXLuc && !h.isCompleted)
        .sort((a, b) => String(a.projectCode).localeCompare(String(b.projectCode))), [hoSoDuAn]);
    /** Ô chọn khi lập lệnh: vẫn có dự án đã mang nhãn hoàn tất, phòng khi cần lập lệnh lại */
    const duAnChonLenh = useMemo(() => hoSoDuAn
        .filter(h => h.projectCode && !h.donHangSXLuc)
        .sort((a, b) => String(a.projectCode).localeCompare(String(b.projectCode))), [hoSoDuAn]);
    const moTaoLenh = () => {
        const dau = duAnChoLenh.find(daNhanThongBao);
        setFormLenh({ projectCode: dau?.projectCode || '', hanHoanThanh: dau?.ngayKetThuc || '', uuTien: 'binh_thuong', ghiChu: '' });
        setShowTaoLenh(true);
    };
    /** Ghi lệnh sản xuất cho một dự án — dùng cho cả lập đủ căn cứ và lập thủ công */
    const taoLenhSX = async (hs: any) => {
        setDangTaoLenh(true);
        const nguoi = userProfile?.ten_that || user?.displayName || '';
        const homNay = new Date().toLocaleDateString('vi-VN');
        try {
            await updateDoc(doc(db, 'projectConfigs', hs.id), {
                donHangSXLuc: homNay,
                donHangSXBoi: nguoi,
                donHangSXNguon: 'ke_hoach',
                lenhSX: {
                    so: `LSX-${hs.projectCode}`,
                    hanHoanThanh: formLenh.hanHoanThanh,
                    canCu: hs.thongBaoLenhSX ? `Thông báo chốt WBS ${hs.thongBaoLenhSX.luc} · ${hs.thongBaoLenhSX.boi}` : `Chốt WBS ${hs.wbsChotLuc || ''} · ${hs.wbsChotBoi}`,
                    uuTien: formLenh.uuTien,
                    ghiChu: formLenh.ghiChu.trim(),
                    taoBoi: nguoi,
                    taoLuc: new Date().toLocaleString('vi-VN'),
                },
            });
            await addDoc(collection(db, 'notifications'), {
                title: `Lệnh sản xuất LSX-${hs.projectCode} đã tạo`,
                content: `${nguoi} tạo lệnh sản xuất cho ${hs.projectName || hs.projectCode}. Kỹ thuật cập nhật hồ sơ sản xuất để lệnh được phê duyệt.`,
                type: 'info',
                targetRoles: ['technical_manager', 'technical_staff', 'production_director', 'mod_x1', 'admin'],
                targetUsers: [], readBy: [], linkTo: 'engineering',
                createdAt: serverTimestamp(),
            });
            showSuccess(`Đã tạo lệnh sản xuất LSX-${hs.projectCode}. Chờ Kỹ thuật cập nhật hồ sơ để phê duyệt.`);
            setShowTaoLenh(false);
        } catch (err) {
            console.error('Lỗi tạo lệnh sản xuất:', err);
            showError('Không tạo được lệnh sản xuất. Vui lòng thử lại.');
        } finally {
            setDangTaoLenh(false);
        }
    };

    /**
     * Kế hoạch lập lệnh: dự án đã có căn cứ (chốt WBS + thông báo) thì lập ngay.
     * Dự án chưa có căn cứ vẫn lập được, nhưng hỏi lại trước khi ghi.
     */
    const luuLenhSX = async () => {
        const hs = hoSoDuAn.find(h => h.projectCode === formLenh.projectCode);
        if (!hs) return showError('Chọn dự án để tạo lệnh sản xuất.', 'Chưa chọn dự án');
        if (hs.donHangSXLuc) return showError(`Dự án ${hs.projectCode} đã có lệnh sản xuất.`, 'Đã có lệnh');
        if (daNhanThongBao(hs)) return taoLenhSX(hs);
        const lyDo = khongCanLenh(hs, mucNhaMayDA)
            ? 'Dự án chưa chốt WBS và không có đầu mục Nhà máy'
            : 'Dự án chưa chốt WBS hoặc chưa nhận thông báo từ QLDA';
        showConfirm({
            title: 'Lập lệnh thủ công',
            message: `${lyDo}. Hệ thống vẫn lập lệnh sản xuất cho ${hs.projectCode}?`,
            onConfirm: () => taoLenhSX(hs),
        });
    };

    const laDonHang = (ma: string) => !!hoSoDuAn.find(h => h.projectCode === ma)?.donHangSXLuc;

    const [maDuAnTuSua, setMaDuAnTuSua] = useState(false);

    /** Danh sách khách hàng để chọn khi khai báo dự án */
    // Lấy từ Dữ Liệu Khách Hàng, không suy ra từ dự án đã có: chưa có dự án
    // nào thì vẫn phải chọn được khách hàng để tạo dự án đầu tiên.
    const canhSachKhachHang = useDanhSachKhachHang();

    /** Mã dự án ghép từ mã khách hàng và chữ cái đầu của tên dự án */
    const buildProjectCode = (maKH: string, ten: string) => {
        const bo = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');
        const tat = bo(ten).toUpperCase().split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 4);
        return maKH && tat ? `${maKH}_${tat}` : '';
    };

    const moFormTaoDuAn = () => {
        setMaDuAnTuSua(false);
        setFormDuAn({
            customerCode: '', projectName: '', projectCode: '',
            drawingUrl: '', assemblyDrawingUrl: '', glbUrl: '',
            diaDiem: '', giaTriHopDong: 0, ngayBatDau: '', ngayKetThuc: '',
        });
        setShowTaoDuAn(true);
    };

    const [formDuAn, setFormDuAn] = useState({
        customerCode: '', projectName: '', projectCode: '',
        drawingUrl: '', assemblyDrawingUrl: '', glbUrl: '',
        diaDiem: '', giaTriHopDong: 0, ngayBatDau: '', ngayKetThuc: '',
    });

    const luuDuAnMoi = async () => {
        const ma = formDuAn.projectCode.trim().toUpperCase();
        if (!formDuAn.customerCode) return showError('Vui lòng chọn khách hàng. Mã dự án được ghép từ mã khách hàng.', 'Thiếu khách hàng');
        if (!formDuAn.projectName.trim()) return showError('Vui lòng nhập tên dự án.', 'Thiếu thông tin');
        if (!ma) return showError('Mã dự án không được để trống.', 'Thiếu thông tin');
        if (projects.some(p => p.code.toUpperCase() === ma)) {
            return showError(`Mã dự án "${ma}" đã tồn tại. Vui lòng đổi tên dự án hoặc sửa mã.`, 'Mã bị trùng');
        }

        setDangTaoDuAn(true);
        try {
            await setDoc(doc(db, 'projectConfigs', ma), {
                projectName: formDuAn.projectName.trim(),
                projectCode: ma,
                customerCode: formDuAn.customerCode,
                projectOrder: projects.length + 1,
                isCompleted: false,
                drawingUrl: formDuAn.drawingUrl.trim(),
                assemblyDrawingUrl: formDuAn.assemblyDrawingUrl.trim(),
                glbUrl: formDuAn.glbUrl.trim(),
                createdAt: serverTimestamp(),
                createdBy: user?.uid || '',
                _lastModuleUpdate: serverTimestamp(),
            });
            showSuccess(cheDo === 'donHang'
                ? `Đã tạo đơn hàng sản xuất ${ma}. Vào Dữ Liệu Dự Án để nạp file cấu kiện.`
                : `Đã tạo dự án ${ma}. Vào Dữ Liệu Dự Án để nạp file cấu kiện.`);
            setShowTaoDuAn(false);
        } catch (err) {
            console.error('Lỗi tạo dự án:', err);
            showError('Không tạo được dự án. Vui lòng thử lại.');
        } finally {
            setDangTaoDuAn(false);
        }
    };


    /** Mã đơn ghép từ mã khách hàng (không bắt buộc) và chữ cái đầu của tên đơn */
    const buildMaDonHang = (maKH: string, ten: string) => {
        const bo = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd');
        const tat = bo(ten).toUpperCase().split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 4);
        return tat ? (maKH ? `${maKH}_${tat}` : tat) : '';
    };

    const moTaoDonHang = () => {
        setFormDonHang({ customerCode: '', projectName: '', projectCode: '', diaDiem: '', ghiChu: '' });
        setShowTaoDonHang(true);
    };

    /** Đổi tên đơn thì mã tự sinh lại, chỉ khi người dùng chưa gõ mã riêng */
    const doiTenDonHang = (ten: string) => {
        setFormDonHang(prev => ({
            ...prev,
            projectName: ten,
            projectCode: !prev.projectCode || prev.projectCode === buildMaDonHang(prev.customerCode, prev.projectName)
                ? buildMaDonHang(prev.customerCode, ten)
                : prev.projectCode,
        }));
    };

    const luuDonHangThuCong = async () => {
        const ma = formDonHang.projectCode.trim().toUpperCase();
        if (!formDonHang.projectName.trim()) return showError('Nhập tên đơn hàng.', 'Thiếu tên');
        if (!ma) return showError('Mã đơn hàng không được để trống.', 'Thiếu mã');
        if (projects.some(p => p.code.toUpperCase() === ma) || hoSoDuAn.some(h => String(h.projectCode || '').toUpperCase() === ma)) {
            return showError(`Mã "${ma}" đã tồn tại.`, 'Trùng mã');
        }
        const nguoi = userProfile?.ten_that || user?.displayName || '';
        setDangTaoDonHang(true);
        try {
            await setDoc(doc(db, 'projectConfigs', ma), {
                projectCode: ma,
                projectName: formDonHang.projectName.trim(),
                customerCode: formDonHang.customerCode,
                diaDiem: formDonHang.diaDiem.trim(),
                ghiChu: formDonHang.ghiChu.trim(),
                projectOrder: projects.length + 1,
                isCompleted: false,
                createdAt: serverTimestamp(),
                createdBy: user?.uid || '',
                createdByName: nguoi,
                _lastModuleUpdate: serverTimestamp(),
                // Đơn lập thủ công: lên đơn ngay, không qua BOQ nên không có WBS
                donHangSXLuc: new Date().toLocaleDateString('vi-VN'),
                donHangSXBoi: nguoi,
                donHangSXNguon: 'thu_cong',
            });
            showSuccess(`Đã tạo đơn hàng sản xuất ${ma}. Vào Dữ Liệu Dự Án để nạp file cấu kiện.`);
            setShowTaoDonHang(false);
        } catch (err) {
            console.error('Lỗi tạo đơn hàng thủ công:', err);
            showError('Không tạo được đơn hàng. Vui lòng thử lại.');
        } finally {
            setDangTaoDonHang(false);
        }
    };

    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                const snap = await getDocs(collection(db, 'customerProfiles'));
                const map: Record<string, string> = {};
                snap.docs.forEach(d => {
                    const data = d.data() as any;
                    const code = String(data?.customerCode || '').toUpperCase();
                    if (code) map[code] = data?.name || '';
                });
                if (alive) setCustomerNameByCode(map);
            } catch {
                // Chưa có dữ liệu khách hàng — bảng sẽ hiện dấu gạch
            }
        })();
        return () => { alive = false; };
    }, []);


    // --- localStorage cache cho customerProjectMap (dùng chung key với PackingScreen) ---
    const CUSTOMER_MAP_CACHE_KEY = 'easycabinet_customer_project_map_cache';
    const CUSTOMER_MAP_TS_KEY = 'easycabinet_customer_project_map_ts';
    const CACHE_MAX_AGE_MS = 10 * 60 * 1000;

    // Load từ cache ngay lập tức
    useEffect(() => {
      try {
        const ts = Number(localStorage.getItem(CUSTOMER_MAP_TS_KEY) || 0);
        if (Date.now() - ts <= CACHE_MAX_AGE_MS) {
          const raw = localStorage.getItem(CUSTOMER_MAP_CACHE_KEY);
          if (raw) {
            const cached = JSON.parse(raw);
            if (cached && typeof cached === 'object' && Object.keys(cached).length > 0) {
              setCustomerProjectMap(cached);
            }
          }
        }
      } catch {}
    }, []);

    // Real-time listener
    useEffect(() => {
        const unsub = onCustomersSnapshot((data: any[]) => {
            const map: Record<string, string> = {};
            data.forEach((c) => {
                const projects = c.projects || c.projectCodes?.map((code: string) => ({ code, subCodes: [] })) || [];
                projects.forEach((p: any) => {
                    (p.subCodes || []).forEach((sub: string) => {
                        map[sub.toUpperCase()] = p.code;
                    });
                });
            });
            setCustomerProjectMap(map);
            try {
              localStorage.setItem(CUSTOMER_MAP_CACHE_KEY, JSON.stringify(map));
              localStorage.setItem(CUSTOMER_MAP_TS_KEY, String(Date.now()));
            } catch {}
        });
        return () => unsub();
    }, []);

    const isModuleInTicket = (
        moduleId: string,
        moduleCode: string,
        stageId: string,
    ) => {
        return qcTickets.some(
            (t) =>
                t.stage === stageId &&
                t.status === "pending" &&
                (t.modules || []).some(
                    (m: any) =>
                        (m.id === moduleId || m.moduleCode === moduleCode) &&
                        m.status !== "pass" &&
                        m.status !== "fail",
                ),
        );
    };
    const isPrivileged = isAdmin;
    const canSendQC = hasRole("admin") || hasRole("mod_x1");
    const canUploadClusterPhotos = hasRole("admin") || hasRole("mod_qc");


    const [selectedModuleId, setSelectedModuleId] = useState<string | null>(
        null,
    );
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [xoaDuAnCode, setXoaDuAnCode] = useState<string | null>(null);
    const [completingProject, setCompletingProject] = useState(false);
    // Cập nhật Excel dự án (BOM / cấu kiện) — port từ 1116
    const [excelUpdateKind, setExcelUpdateKind] = useState<'bom' | 'parts' | null>(null);
    const [clusterFilter, setClusterFilter] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [moduleSearchQuery, setModuleSearchQuery] = useState('');
    const [moduleTab, setModuleTab] = useState<
        "thung" | "ctht" | "da" | "lenFiller" | "phukien"
    >("thung");
    const [showChildren, setShowChildren] = useState<boolean>(!isGuest);
    const [selectedAccForUpdate, setSelectedAccForUpdate] = useState<{
        name: string;
        total: number;
        issued: number;
        status: string;
    } | null>(null);
    const [showAddAccModal, setShowAddAccModal] = useState(false);
    const [showExportProposalModal, setShowExportProposalModal] =
        useState(false);
    const [showDrawingViewer, setShowDrawingViewer] = useState<string | null>(
        null,
    );
    const [showDrawingEditor, setShowDrawingEditor] = useState(false);
    const [showNativeViewer, setShowNativeViewer] = useState<{
        url: string;
        drawingUrl: string;
        clusters: string[];
        entries: ProjectEntry[];
        viewMode?: "3d" | "pdf";
    } | null>(null);
    /** File hồ sơ sản xuất đang xem trong app */
    const [xemFileSX, setXemFileSX] = useState<{ ten: string; url: string; nhan: string } | null>(null);
    /** Hộp chọn file khi một nhóm hồ sơ có nhiều cấu kiện */
    const [chonFileSX, setChonFileSX] = useState<{ nhan: string; ds: Array<{ ma: string; ten: string; file: any }> } | null>(null);
    const [showNativeEditor, setShowNativeEditor] = useState(false);
    const [showEditProjectInfoModal, setShowEditProjectInfoModal] =
        useState(false);
    const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
    const [showTempLabels, setShowTempLabels] = useState(false);
    const [showTaoTemDa, setShowTaoTemDa] = useState(false);
    const [showInDanhSachKien, setShowInDanhSachKien] = useState(false);
    const [showAllPhotosModal, setShowAllPhotosModal] = useState(false);
    const [showExcelEditorModal, setShowExcelEditorModal] = useState(false);
    const [showQuickMergeModal, setShowQuickMergeModal] = useState(false);
    const [showModuleMenu, setShowModuleMenu] = useState(false);
    const [lightboxImages, setLightboxImages] = useState<string[]>([]);
    const [lightboxStartIndex, setLightboxStartIndex] = useState(0);
    const moduleMenuRef = useRef<HTMLDivElement>(null);
    const [showReceivedStatusModal, setShowReceivedStatusModal] = useState<
        "received" | "unreceived" | null
    >(null);
    const [selectedModuleDetail, setSelectedModuleDetail] =
        useState<ProjectEntry | null>(null);
    const [showModuleRawData, setShowModuleRawData] = useState(false);
    /** Tab của khung Chi tiết cấu kiện: mô hình 3D · ảnh · vật tư */
    const [detailTab, setDetailTab] = useState<"model" | "photos" | "materials">("model");
    const [showCustomNamesModal, setShowCustomNamesModal] = useState(false);
    const [detailPackingPhotos, setDetailPackingPhotos] = useState<
        { url: string; instanceIndex?: number }[]
    >([]);
    /** Phiếu đóng gói + phiếu lên hàng chứa cấu kiện đang xem (hiện dưới ảnh đóng gói) */
    const [detailPackingInfo, setDetailPackingInfo] = useState<
        Array<{
            key: string; listId: string; title: string; itemName: string; itemId?: string; instanceIndex?: number;
            packedAt?: any; packedBy?: string; loaded?: boolean; loadedPklId?: string; loadedPklCode?: string; loadedBy?: string;
        }>
    >([]);
    const [detailMatchLogs, setDetailMatchLogs] = useState<
        { name: string; displayName?: string; state: 'clear' | 'faded' | 'hidden'; matchedKey?: string }[]
    >([]);
    useEffect(() => {
        if (!selectedModuleDetail) {
            setDetailPackingPhotos([]);
            setDetailPackingInfo([]);
            setDetailMatchLogs([]);
            setDetailTab("model");
            return;
        }
        const cleanCode = selectedModuleDetail.moduleCode
            .replace(/\s*#\d+\/\d+$/, "")
            .trim()
            .toLowerCase();
        const moduleId = selectedModuleDetail.id || '';
        const projectCode = selectedModuleDetail.projectCode || '';
        const laCtht = String((selectedModuleDetail as any).classification || '').trim().toUpperCase() === 'CTHT';
        // Query packing theo projectCode để lấy đúng phiếu đóng gói của dự án
        const q = projectCode
            ? query(collection(db, "packing"), where("projectCode", "==", projectCode))
            : query(collection(db, "packing"));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const photos: { url: string; instanceIndex?: number }[] = [];
                const infos: Array<{
                    key: string; listId: string; title: string; itemName: string; itemId?: string; instanceIndex?: number;
                    packedAt?: any; packedBy?: string; loaded?: boolean; loadedPklId?: string; loadedPklCode?: string; loadedBy?: string;
                }> = [];
                const seenInfos = new Set<string>();
                const seenUrls = new Set<string>();
                snap.docs.forEach((d) => {
                    const list = d.data() as any;
                    (list.items || []).forEach((item: any) => {
                        const itemName = (item.name || "").toLowerCase().trim();
                        const itemCode = itemName
                            .replace(/\s*#\d+\/\d+$/, "")
                            .trim();
                        const itemId = item.id || '';
                        const matchesByName =
                            itemCode === cleanCode;
                        const matchesById = moduleId && itemId.startsWith(moduleId);
                        // CTHT được xếp vào kiện CTHT trong mảng accessories (entryId/id/name)
                        const laKienChuaCtht = laCtht && (item.accessories || []).some((acc: any) => {
                            const accId = String(acc?.entryId || acc?.id || '');
                            const accName = String(acc?.name || '')
                                .replace(/\s*#\d+\/\d+$/, '')
                                .trim()
                                .toLowerCase();
                            return (moduleId && accId === moduleId) || (cleanCode && accName === cleanCode);
                        });
                        if (matchesByName || matchesById || laKienChuaCtht) {
                            const instIdx = item.instanceIndex;
                            if (item.photos?.length) {
                                item.photos
                                    .filter(Boolean)
                                    .forEach((p: string) => {
                                        if (!seenUrls.has(p)) {
                                            seenUrls.add(p);
                                            photos.push({
                                                url: p,
                                                instanceIndex: instIdx,
                                            });
                                        }
                                    });
                            }
                            if (
                                item.productImageUrl &&
                                !seenUrls.has(item.productImageUrl)
                            ) {
                                seenUrls.add(item.productImageUrl);
                                photos.push({
                                    url: item.productImageUrl,
                                    instanceIndex: instIdx,
                                });
                            }
                            if (
                                item.packingImageUrl &&
                                !seenUrls.has(item.packingImageUrl)
                            ) {
                                seenUrls.add(item.packingImageUrl);
                                photos.push({
                                    url: item.packingImageUrl,
                                    instanceIndex: instIdx,
                                });
                            }
                            // Phiếu chứa kiện này: phiếu đóng gói + phiếu lên hàng đã ghi vào kiện
                            // (CTHT chỉ lấy ảnh của kiện chứa nó, không ghi phiếu kiện CTHT vào cấu kiện)
                            const infoKey = `${d.id}|${itemId || itemCode}|${instIdx ?? ''}`;
                            if (!laKienChuaCtht && !seenInfos.has(infoKey)) {
                                seenInfos.add(infoKey);
                                infos.push({
                                    key: infoKey,
                                    listId: d.id,
                                    title: list.title || list.pklCode || d.id,
                                    itemName: item.name || itemCode,
                                    itemId,
                                    instanceIndex: instIdx,
                                    packedAt: item.packedAt,
                                    packedBy: item.packedBy || '',
                                    loaded: !!item.loaded,
                                    loadedPklId: item.loadedPklId || '',
                                    loadedPklCode: item.loadedPklCode || '',
                                    loadedBy: item.loadedBy || '',
                                });
                            }
                        }
                    });
                });
                infos.sort((a, b) => (a.instanceIndex ?? 0) - (b.instanceIndex ?? 0));
                setDetailPackingPhotos(photos);
                setDetailPackingInfo(infos);
            },
            () => { setDetailPackingPhotos([]); setDetailPackingInfo([]); },
        );
        return unsub;
    }, [selectedModuleDetail?.id]);

    const [isPC, setIsPC] = useState(() => window.innerWidth >= 1024);
    const isWideView = useWideScreen();
    useEffect(() => {
        const mq = window.matchMedia("(min-width: 1024px)");
        const handler = (e: MediaQueryListEvent) => setIsPC(e.matches);
        mq.addEventListener("change", handler);
        return () => mq.removeEventListener("change", handler);
    }, []);
    const [showShelfCheckModal, setShowShelfCheckModal] = useState(false);
    const [checkedShelfIds, setCheckedShelfIds] = useState<{
        [id: string]: boolean;
    }>({});
    const [savingShelfCheck, setSavingShelfCheck] = useState(false);
    const isEligibleForShelfCheck =
        hasRole("admin") || userProfile?.ten_that?.trim() === "Nguyễn Hoàng";

    const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
    const suppressClickRef = useRef(false);
    const [isUpdatingOrder, setIsUpdatingOrder] = useState(false);
    const [localProjectOrder, setLocalProjectOrder] = useState<
        Record<string, number>
    >({});

    const handleDragStart = (e: React.DragEvent, index: number) => {
        setDraggedIdx(index);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", index.toString());
    };

    const handleDragOver = (e: React.DragEvent, index: number) => {
        e.preventDefault();
    };

    const handleDrop = async (e: React.DragEvent, targetIndex: number) => {
        e.preventDefault();
        if (draggedIdx === null || draggedIdx === targetIndex) {
            setDraggedIdx(null);
            return;
        }

        const sourceIndex = draggedIdx;
        setDraggedIdx(null);
        suppressClickRef.current = true;
        setTimeout(() => {
            suppressClickRef.current = false;
        }, 50);

        const reordered = [...projects];
        const [removed] = reordered.splice(sourceIndex, 1);
        reordered.splice(targetIndex, 0, removed);

        const newOrder: Record<string, number> = {};
        reordered.forEach((proj, idx) => {
            newOrder[proj.code] = idx;
        });
        setLocalProjectOrder(newOrder);

        try {
            setIsUpdatingOrder(true);
            const tasks: Promise<void>[] = [];
            reordered.forEach((proj, idxOrder) => {
                const task = findProjectConfigId(proj.code).then((configId) => {
                    if (configId) {
                        return updateDoc(doc(db, "projectConfigs", configId), {
                            projectOrder: idxOrder,
                        }).catch(() => {});
                    }
                });
                tasks.push(task);
            });

            await Promise.all(tasks);
        } catch (err) {
            console.error("Lỗi cập nhật thứ tự dự án:", err);
            alert(
                t("Không thể cập nhật thứ tự dự án") + ": " +
                    (err instanceof Error ? err.message : String(err)),
            );
        } finally {
            setIsUpdatingOrder(false);
        }
    };

    const handleDragEnd = () => {
        setDraggedIdx(null);
        suppressClickRef.current = true;
        setTimeout(() => {
            suppressClickRef.current = false;
        }, 50);
    };

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (
                moduleMenuRef.current &&
                !moduleMenuRef.current.contains(e.target as Node)
            ) {
                setShowModuleMenu(false);
            }
        };
        if (showModuleMenu) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () =>
            document.removeEventListener("mousedown", handleClickOutside);
    }, [showModuleMenu]);

    useEffect(() => {
        setClusterFilter(null);
        setStatusFilter(null);
        setModuleSearchQuery('');
    }, [selectedProject]);

    // Xoá được cả từ màn chi tiết lẫn từ dòng trong Danh sách dự án
    const handleDeleteProject = async (codeArg?: string) => {
        // Chỉ nhận mã dự án là chuỗi — tránh nhận nhầm event click từ nút xác nhận
        const target = typeof codeArg === 'string' && codeArg.trim() ? codeArg : selectedProject;
        if (!target || typeof target !== 'string') return;
        try {
            const entriesToDelete = projectEntries.filter(
                (p) => p.projectCode === target,
            );

            // ---- SAO LƯU TRƯỚC KHI XOÁ ----
            // Toàn bộ dữ liệu được chép sang kho 'deletedProjects' rồi mới xoá bản gốc,
            // để còn phục hồi được nếu xoá nhầm.
            const maLuuTru = `${target}__${Date.now()}`;
            // Sao lưu là tối đa: rules có thể không cho ghi deletedProjects.
            // Không được để lỗi sao lưu chặn việc xoá dự án.
            try {
            const chepSangKhoLuuTru = async (
                path: string,
                field: string,
                toanTu: "==" | "array-contains",
                tenNhom: string,
            ) => {
                try {
                    const snap = await getDocs(
                        query(collection(db, path), where(field, toanTu as any, target)),
                    );
                    if (snap.empty) return 0;
                    for (let i = 0; i < snap.docs.length; i += 400) {
                        const b = writeBatch(db);
                        snap.docs.slice(i, i + 400).forEach((d) => {
                            b.set(
                                doc(db, "deletedProjects", maLuuTru, tenNhom, d.id),
                                d.data(),
                            );
                        });
                        await b.commit();
                    }
                    return snap.size;
                } catch (err) {
                    console.error(`Lỗi sao lưu ${path} của dự án ${target}:`, err);
                    return 0;
                }
            };

            // Cấu hình dự án và toàn bộ cấu kiện
            let soCauKienLuu = 0;
            const configId = await findProjectConfigId(target);
            if (configId) {
                const cfgSnap = await getDoc(doc(db, "projectConfigs", configId));
                const modSnap = await getDocs(
                    collection(db, "projectConfigs", configId, "modules"),
                );
                soCauKienLuu = modSnap.size;
                for (let i = 0; i < modSnap.docs.length; i += 400) {
                    const b = writeBatch(db);
                    modSnap.docs.slice(i, i + 400).forEach((d) => {
                        b.set(
                            doc(db, "deletedProjects", maLuuTru, "modules", d.id),
                            d.data(),
                        );
                    });
                    await b.commit();
                }
                if (cfgSnap.exists()) {
                    await setDoc(
                        doc(db, "deletedProjects", maLuuTru, "config", configId),
                        cfgSnap.data(),
                    );
                }
            }

            const daLuu = {
                modules: soCauKienLuu,
                packing: await chepSangKhoLuuTru("packing", "projectCode", "==", "packing"),
                loading: await chepSangKhoLuuTru("loading", "projectCodes", "array-contains", "loading"),
                shipping: await chepSangKhoLuuTru("shipping_orders", "projectCode", "==", "shipping_orders"),
                qc: await chepSangKhoLuuTru("qc_tickets", "projectCode", "==", "qc_tickets"),
                bom: await chepSangKhoLuuTru("materialBOM", "projectCode", "==", "materialBOM"),
                supply: await chepSangKhoLuuTru("supplyRequests", "projectCode", "==", "supplyRequests"),
                purchase: await chepSangKhoLuuTru("purchaseRequests", "projectCode", "==", "purchaseRequests"),
                receipt: await chepSangKhoLuuTru("goodsReceipts", "projectCode", "==", "goodsReceipts"),
                activities: await chepSangKhoLuuTru("activities", "projectCode", "==", "activities"),
            };

            const duAnDangXoa = projects.find((pr) => pr.code === target);
            await setDoc(doc(db, "deletedProjects", maLuuTru), {
                projectCode: target,
                projectName: duAnDangXoa?.name || "",
                customerCode: (duAnDangXoa as any)?.customerCode || "",
                deletedAt: serverTimestamp(),
                deletedBy: user?.uid || "",
                deletedByName:
                    userProfile?.ten_that || user?.displayName || "",
                counts: daLuu,
                totalDocs: Object.values(daLuu).reduce((a, b) => a + b, 0),
            });
            console.log(
                `[Sao lưu ${maLuuTru}] Đã lưu trữ: ` + JSON.stringify(daLuu),
            );
            } catch (err) {
                console.warn(`Không sao lưu được dự án ${target} vào deletedProjects:`, err);
            }
            // Dọn nhật ký hoạt động là tối đa: rules có thể không cho xoá activities,
            // không được để lỗi này chặn việc xoá dự án.
            try {
                const activityQuery = query(
                    collection(db, "activities"),
                    where("projectCode", "==", target),
                );
                const activitySnap = await getDocs(activityQuery);

                const batch = writeBatch(db);
                activitySnap.docs.forEach((doc) => {
                    batch.delete(doc.ref);
                });
                await batch.commit();
            } catch (err) {
                console.warn(`Không xoá được nhật ký activities của dự án ${target}:`, err);
            }

            await batchDeleteProjectModules(
                entriesToDelete.map((e) => e.id),
                target,
            );
            await deleteProjectConfigAndModules(target);

            // Dọn toàn bộ chứng từ của dự án ở các phân hệ khác.
            // Không dọn thì Đóng Gói, Lên Hàng, Kiểm Hàng... vẫn còn dữ liệu mồ côi.
            const donTheoTruong = async (
                path: string,
                field: string,
                toanTu: "==" | "array-contains",
            ) => {
                try {
                    const snap = await getDocs(
                        query(collection(db, path), where(field, toanTu as any, target)),
                    );
                    if (snap.empty) return 0;
                    // Firestore giới hạn 500 thao tác mỗi batch
                    for (let i = 0; i < snap.docs.length; i += 400) {
                        const b = writeBatch(db);
                        snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
                        await b.commit();
                    }
                    return snap.size;
                } catch (err) {
                    console.error(`Lỗi dọn ${path} của dự án ${target}:`, err);
                    return 0;
                }
            };

            const daDon = {
                packing: await donTheoTruong("packing", "projectCode", "=="),
                loading: await donTheoTruong("loading", "projectCodes", "array-contains"),
                shipping: await donTheoTruong("shipping_orders", "projectCode", "=="),
                qc: await donTheoTruong("qc_tickets", "projectCode", "=="),
                bom: await donTheoTruong("materialBOM", "projectCode", "=="),
                supply: await donTheoTruong("supplyRequests", "projectCode", "=="),
                purchase: await donTheoTruong("purchaseRequests", "projectCode", "=="),
                receipt: await donTheoTruong("goodsReceipts", "projectCode", "=="),
            };
            console.log(`[Xoá dự án ${target}] Đã dọn chứng từ liên quan: ` + JSON.stringify(daDon));

            const displayLabel = userProfile?.ten_that
                ? `${userProfile.ten_that} (${userProfile.chuc_danh || "NV"})`
                : user?.displayName || "Anonymous";

            try {
                await addDoc(collection(db, "activities"), {
                    userId: user?.uid,
                    userName: displayLabel,
                    userEmail: user?.email || "",
                    action: "Xóa dự án",
                    details: `Xóa dự án mã: ${target} — dọn ${Object.values(daDon).reduce((a, b) => a + b, 0)} chứng từ. Bản sao lưu: ${maLuuTru}`,
                    timestamp: serverTimestamp(),
                });
            } catch (err) {
                console.warn('Không ghi được nhật ký xoá dự án:', err);
            }

            setSelectedProject(null);
        } catch (error) {
            handleFirestoreError(
                error,
                OperationType.DELETE,
                "projects/activities",
            );
        }
    };

    const handleCompleteProject = async () => {
        if (!selectedProject) return;
        const proj = projects.find((p) => p.code === selectedProject);
        const isCurrentlyCompleted = proj?.isCompleted;

        if (
            !window.confirm(
                isCurrentlyCompleted
                    ? `${t("Bỏ đánh dấu hoàn tất dự án")} "${selectedProject}"? ${t("Dự án sẽ quay lại danh sách hoạt động.")}`
                    : `${t("Đánh dấu dự án")} "${selectedProject}" ${t("là")} ${t("HOÀN TẤT")}? ${t("Dự án sẽ được ẩn khỏi thống kê và xếp xuống cuối danh sách.")}`,
            )
        )
            return;

        try {
            setCompletingProject(true);
            await markProjectCompleted(selectedProject, !isCurrentlyCompleted);

            // Cập nhật local state ngay lập tức
            setProjectEntries((prev) =>
                prev.map((e) =>
                    e.projectCode === selectedProject
                        ? {
                              ...e,
                              isCompleted: !isCurrentlyCompleted,
                              completedAt: !isCurrentlyCompleted
                                  ? new Date()
                                  : null,
                          }
                        : e,
                ),
            );
        } catch (err) {
            console.error("Lỗi đánh dấu hoàn tất:", err);
            alert(t("Không thể cập nhật trạng thái dự án. Vui lòng thử lại."));
        } finally {
            setCompletingProject(false);
        }
    };

    const handleBulkDeleteModules = async () => {
        if (selectedModuleIds.length === 0 || !selectedProject) return;
        try {
            const deletedModulesCodes: string[] = [];

            selectedModuleIds.forEach((id) => {
                const entry = projectEntries.find((p) => p.id === id);
                if (entry) {
                    deletedModulesCodes.push(entry.moduleCode);
                }
            });

            await batchDeleteProjectModules(selectedModuleIds, selectedProject);

            const displayLabel = userProfile?.ten_that
                ? `${userProfile.ten_that} (${userProfile.chuc_danh || "NV"})`
                : user?.displayName || "Anonymous";

            await addDoc(collection(db, "activities"), {
                userId: user?.uid,
                userName: displayLabel,
                userEmail: user?.email || "",
                action: "Xóa nhiều module",
                details: `Xóa danh sách các module: ${deletedModulesCodes.join(", ")} từ dự án: ${selectedProject}`,
                projectCode: selectedProject,
                timestamp: serverTimestamp(),
            });

            setSelectedModuleIds([]);
            setIsSelectMode(false);
            setShowBulkDeleteConfirm(false);
        } catch (error) {
            handleFirestoreError(
                error,
                OperationType.DELETE,
                "projects/activities",
            );
        }
    };

    const handleShelfCheckComplete = async () => {
        try {
            setSavingShelfCheck(true);
            const displayLabel = userProfile?.ten_that
                ? `${userProfile.ten_that}`
                : user?.displayName || user?.email || "Unknown";

            const shelfUpdates: {
                moduleId: string;
                data: any;
                projectCode?: string;
            }[] = [];

            for (const { shelf } of thungWithShelves) {
                const isChecked = !!checkedShelfIds[shelf.id];
                const newStatus = isChecked
                    ? "Giao Nhận - Đã nhận"
                    : "Kiểm lại";
                const newReceivedQty = isChecked ? shelf.quantity || 1 : 0;

                const history = [...(shelf.statusHistory || [])];
                const lastInHistory =
                    history.length > 0
                        ? history[history.length - 1].split("|")[0]
                        : "";

                if (
                    shelf.status !== newStatus ||
                    shelf.receivedQuantity !== newReceivedQty
                ) {
                    const updateData: any = {
                        status: newStatus,
                        receivedQuantity: newReceivedQty,
                    };

                    if (lastInHistory !== newStatus) {
                        history.push(`${newStatus}|${Date.now()}`);
                        updateData.statusHistory = history;
                    }

                    shelfUpdates.push({
                        moduleId: shelf.id,
                        data: updateData,
                        projectCode: shelf.projectCode,
                    });
                }
            }

            await batchUpdateProjectModules(shelfUpdates);

            await addDoc(collection(db, "activities"), {
                userId: user?.uid,
                userName: displayLabel,
                userEmail: user?.email || "",
                action: "Kiểm Đợt di động",
                details: `Cập nhật trạng thái đợt di động cho dự án ${selectedProject}.`,
                projectCode: selectedProject,
                timestamp: serverTimestamp(),
            });

            setShowShelfCheckModal(false);
        } catch (err) {
            console.error(err);
            alert(
                t("Lỗi lưu kết quả kiểm đợt di động") + ": " +
                    (err instanceof Error ? err.message : String(err)),
            );
        } finally {
            setSavingShelfCheck(false);
        }
    };

    const projects = useMemo(() => {
        // Khách: danh sách chỉ gồm đúng các dự án bộ đếm đang đếm
        const maKhach = isGuest ? new Set(guestProjectListCodes) : null;
        const duocXem = (ma?: string | null) => !maKhach || (!!ma && maKhach.has(ma));
        // Gộp cả dự án chỉ có hồ sơ trong projectConfigs (chưa có cấu kiện nào) để không mất khỏi danh sách
        const maDuAn = [
            ...nguonEntries.map((p) => p.projectCode),
            // Xưởng đối tác: chỉ hiện dự án có ít nhất một module phân loại Xưởng đối tác
            ...(laXDT ? [] : hoSoDuAn.map((h) => h.projectCode)),
        ].filter((ma): ma is string => !!ma && duocXem(ma));
        const list = Array.from(new Set(maDuAn)).map((code) => {
            const entries = nguonEntries.filter(
                (p) => p.projectCode === code,
            );
            /** Dự án chưa có cấu kiện: lấy tên, khách hàng, ngày tạo từ hồ sơ dự án */
            const hoSo: any = entries.length ? undefined : hoSoDuAn.find((h) => h.projectCode === code);
            const entry: any = entries[0] || hoSo;

            const statusSummary = entries.reduce((acc: any, curr) => {
                const status = curr.status || t("Chưa nhận");
                const lastPart = status.split(" - ").pop() || t("Chưa nhận");
                acc[lastPart] =
                    (acc[lastPart] || 0) + (Number(curr.quantity) || 0);
                return acc;
            }, {});

            // Sắp xếp trạng thái mới nhất dựa trên statusHistory của tất cả các cấu kiện trong dự án
            let absoluteLatestStatus = t("Chưa nhận");
            let maxTimestamp = 0;

            entries.forEach((e) => {
                if (
                    e.status &&
                    (absoluteLatestStatus === t("Chưa nhận") ||
                        absoluteLatestStatus === t("Chưa có trạng thái"))
                ) {
                    absoluteLatestStatus = e.status;
                }

                if (e.statusHistory && e.statusHistory.length > 0) {
                    e.statusHistory.forEach((h) => {
                        const parts = h.split("|");
                        const statusValue = parts[0]?.trim();
                        const timeStr = parts[1];
                        const ts = timeStr ? parseInt(timeStr, 10) : 0;
                        if (ts > maxTimestamp && statusValue) {
                            maxTimestamp = ts;
                            absoluteLatestStatus = statusValue;
                        }
                    });
                }
            });

            const totalAccessories = entries.reduce((acc, curr) => {
                return (
                    acc +
                    (curr.accessories?.reduce((a, c) => a + c.quantity, 0) || 0)
                );
            }, 0);

            // Differentiation logic
            const constructionEntries = entries.filter((e) => {
                if (
                    (e.classification as string) === "Phụ kiện" ||
                    e.moduleCode?.startsWith("PK-")
                ) {
                    return false;
                }
                return true;
            });

            const moduleEntries = constructionEntries.filter(
                (e) => !!(e.pWidth || e.pDepth || e.pHeight),
            );
            const detailEntries = constructionEntries.filter(
                (e) => !(e.pWidth || e.pDepth || e.pHeight),
            );

            const moduleCount = moduleEntries.reduce(
                (acc, curr) => acc + (Number(curr.quantity) || 0),
                0,
            );
            const detailCount = detailEntries.reduce(
                (acc, curr) => acc + (Number(curr.quantity) || 0),
                0,
            );
            const receivedModuleCount = moduleEntries.reduce(
                (acc, curr) =>
                    acc +
                    Math.min(
                        Number(curr.quantity) || 0,
                        curr.receivedQuantity || 0,
                    ),
                0,
            );
            const receivedDetailCount = detailEntries.reduce(
                (acc, curr) =>
                    acc +
                    Math.min(
                        Number(curr.quantity) || 0,
                        curr.receivedQuantity || 0,
                    ),
                0,
            );

            const totalCount = moduleCount + detailCount;
            const receivedTotalCount =
                receivedModuleCount + receivedDetailCount;
            const allReceived =
                totalCount > 0 && receivedTotalCount >= totalCount;
            const displayPercent = allReceived
                ? 100
                : totalCount > 0
                  ? Math.round((receivedTotalCount / totalCount) * 100)
                  : 0;

            // Simple count across ALL entries (matching project detail view logic)
            const totalAllEntries = entries.reduce(
                (acc, curr) => acc + (Number(curr.quantity) || 0),
                0,
            );
            const receivedAllEntries = entries.reduce(
                (acc, curr) => acc + (Number(curr.receivedQuantity) || 0),
                0,
            );
            const detailDisplayPercent =
                totalAllEntries > 0
                    ? receivedAllEntries >= totalAllEntries
                        ? 100
                        : Math.round(
                              (receivedAllEntries / totalAllEntries) * 100,
                          )
                    : 0;

            return {
                code,
                customerCode: String((entry as any)?.customerCode || '').toUpperCase(),
                drawingUrl: entry?.drawingUrl,
                assemblyDrawingUrl: entry?.assemblyDrawingUrl,
                glbUrl: entry?.glbUrl,
                name: formatProjectName(entry?.projectName) || t("Không tên"),
                totalCount,
                moduleCount,
                detailCount,
                receivedModuleCount,
                receivedDetailCount,
                receivedTotalCount,
                displayPercent,
                detailDisplayPercent,
                totalAllEntries,
                receivedAllEntries,
                totalAccessories,
                statusSummary,
                latestStatus: absoluteLatestStatus,
                createdAt: entry?.projectCreatedAt ?? entry?.createdAt,
                projectOrder: entries.find((e) => e.projectOrder !== undefined)
                    ?.projectOrder,
                isCompleted: entries.some((e) => e.isCompleted) || !!hoSo?.isCompleted,
                completedAt: entries.find((e) => e.completedAt)?.completedAt,
            };
        });

        // Sắp xếp: dự án đang hoạt động lên trên, dự án hoàn tất xuống dưới;
        // trong mỗi nhóm thì xếp theo ngày tạo dự án (mới nhất lên trước).
        return list.sort((a, b) => {
            if (a.isCompleted !== b.isCompleted) {
                return a.isCompleted ? 1 : -1;
            }

            const timeA = thoiDiemTaoDuAn({ createdAt: a.createdAt });
            const timeB = thoiDiemTaoDuAn({ createdAt: b.createdAt });

            if (timeA !== timeB) {
                if (!timeA) return 1;
                if (!timeB) return -1;
                return timeB - timeA;
            }

            return a.code.localeCompare(b.code, "vi", { numeric: true });
        });
    }, [nguonEntries, localProjectOrder, hoSoDuAn, laXDT]);

    /** Bộ lọc theo tên dự án ở trang Lệnh sản xuất (nhớ khi mở chi tiết rồi trở về danh sách) */
    const [locTenDuAn, setLocTenDuAnState] = useState(nhoLocTenDuAn);
    const setLocTenDuAn = (v: string) => { nhoLocTenDuAn = v; setLocTenDuAnState(v); };
    const dangLocTenDuAn = locTenDuAn.trim().length > 0;

    /**
     * Dự án cũ: có ngày tạo trước 25/10/2026, hoặc mã nằm trong danh sách cũ.
     * Không có ngày tạo thì coi là đang hoạt động, để không bị giấu nhầm.
     */
    const laDuAnCuThatSu = (p: any) =>
        laMaDuAnCu(p?.code) ||
        !!p?.isCompleted ||
        (thoiDiemTaoDuAn(p) > 0 && thoiDiemTaoDuAn(p) < MOC_DU_AN_CU);

    /** Hiện mọi dự án trong projectConfigs: chỉ tách dự án cũ (kể cả dự án đã hoàn tất) ra sau nút "Hiện dự án cũ" */
    const duAnHoatDong = useMemo(
        () => projects.filter(p => !laDuAnCuThatSu(p)),
        [projects]
    );
    const duAnCuAn = useMemo(
        () => projects.filter(p => laDuAnCuThatSu(p)),
        [projects]
    );
    // Khách: hiện sẵn mọi dự án của tài khoản để danh sách khớp bộ đếm
    const { hienDuAnCu, setHienDuAnCu: setHienDuAnCuGoc, soDuAnCu, dsHienThi: duAnCuHienThi } = useAnDuAnCu(duAnCuAn, isGuest || nhoHienDuAnCu);
    const setHienDuAnCu = (v: boolean | ((p: boolean) => boolean)) => {
        setHienDuAnCuGoc(prev => {
            const next = typeof v === 'function' ? v(prev) : v;
            nhoHienDuAnCu = next;
            return next;
        });
    };
    // Mở một dự án cũ (kể cả khi tìm qua ô lọc) → trở về danh sách vẫn hiện dự án cũ
    useEffect(() => {
        if (!selectedProject) return;
        const p = projects.find(x => x.code === selectedProject);
        if (p && (laMaDuAnCu(p.code) || !!p.isCompleted || (thoiDiemTaoDuAn(p) > 0 && thoiDiemTaoDuAn(p) < MOC_DU_AN_CU))) nhoHienDuAnCu = true;
    }, [selectedProject, projects]);

    const projectsHienThi = useMemo(
        () => [...duAnHoatDong, ...duAnCuHienThi],
        [duAnHoatDong, duAnCuHienThi]
    );

    /** Lọc danh sách theo tên dự án (không phân biệt hoa thường, có/không dấu) */
    const projectsSauLoc = useMemo(() => {
        const chuanHoa = (s: any) =>
            String(s || "")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/đ/g, "d")
                .toLowerCase()
                .trim();
        const tuKhoa = chuanHoa(locTenDuAn);
        if (!tuKhoa) return projectsHienThi;
        const khop = (p: any) =>
            chuanHoa(p.name).includes(tuKhoa) || chuanHoa(p.code).includes(tuKhoa);
        const daCo = new Set(projectsHienThi.map((p) => p.code));
        // Dự án cũ (đang ẩn sau nút "Hiện dự án cũ") vẫn hiện khi khớp từ khóa
        const duAnCuKhop = duAnCuAn.filter((p) => !daCo.has(p.code) && khop(p));
        return [...projectsHienThi.filter(khop), ...duAnCuKhop];
    }, [projectsHienThi, duAnCuAn, locTenDuAn]);

    const toggleSelection = (id: string) => {
        setSelectedModuleIds((prev) => {
            const next = prev.includes(id)
                ? prev.filter((i) => i !== id)
                : [...prev, id];
            return next;
        });
    };

    const handleRowClick = (entry: ProjectEntry) => {
        if (isSelectMode) {
            toggleSelection(entry.id);
        } else if (isPC) {
            setSelectedModuleDetail(entry);
        } else {
            setSelectedModuleId(entry.id);
        }
    };

    /** File 3D đang dùng cho cấu kiện mở xem (tự chọn file có chứa cấu kiện) */
    const rawEntries = useMemo(() => {
        if (!selectedProject) return [];
        return nguonEntries
            .filter((p) => p.projectCode === selectedProject)
            .sort((a, b) => (a.sortIndex || 0) - (b.sortIndex || 0));
    }, [nguonEntries, selectedProject]);

    // All packing photos for the entire project (for "Ảnh hoàn thiện" modal)
    const [allProjectPackingPhotos, setAllProjectPackingPhotos] = useState<
        { url: string; moduleCode: string; cluster: string; instanceIndex?: number; source: string }[]
    >([]);
    useEffect(() => {
        if (!selectedProject) {
            setAllProjectPackingPhotos([]);
            return;
        }
        // Query packing theo projectCode để lấy đúng phiếu đóng gói của dự án
        const q = query(collection(db, "packing"), where("projectCode", "==", selectedProject));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const moduleEntries = rawEntries.map((e) => ({
                    id: e.id || "",
                    code: (e.moduleCode || "")
                        .replace(/\s*#\d+\/\d+$/, "")
                        .trim()
                        .toLowerCase(),
                    cluster: e.cluster || "",
                }));
                const photos: {
                    url: string;
                    moduleCode: string;
                    cluster: string;
                    instanceIndex?: number;
                    source: string;
                }[] = [];
                const seenUrls = new Set<string>();
                snap.docs.forEach((d) => {
                    const list = d.data() as any;
                    (list.items || []).forEach((item: any) => {
                        const itemName = (item.name || "").toLowerCase().trim();
                        const itemCode = itemName
                            .replace(/\s*#\d+\/\d+$/, "")
                            .trim();
                        const itemId = item.id || "";
                        const matchedEntry = moduleEntries.find(
                            (e) =>
                                e.code === itemCode ||
                                itemName.includes(e.code) ||
                                e.code.includes(itemCode) ||
                                (itemId && e.id && itemId.startsWith(e.id)),
                        );
                        if (!matchedEntry) return;
                        const instIdx = item.instanceIndex;
                        const cluster =
                            matchedEntry.cluster || t("Chưa phân cụm");
                        const moduleName = item.name || itemCode;
                        const clusterPhotoSet = new Set(item.clusterPhotos || []);
                        const addUrl = (url: string, source: string) => {
                            if (url && !seenUrls.has(url)) {
                                seenUrls.add(url);
                                photos.push({
                                    url,
                                    moduleCode: moduleName,
                                    cluster,
                                    instanceIndex: instIdx,
                                    source,
                                });
                            }
                        };
                        (item.photos || [])
                            .filter(Boolean)
                            .forEach((p: string) => {
                                const src = clusterPhotoSet.has(p) ? "cluster" : "packing";
                                addUrl(p, src);
                            });
                        if (item.productImageUrl)
                            addUrl(item.productImageUrl, "packing");
                        if (item.packingImageUrl)
                            addUrl(item.packingImageUrl, "packing");
                    });
                });
                setAllProjectPackingPhotos(photos);
            },
            () => setAllProjectPackingPhotos([]),
        );
        return unsub;
    }, [selectedProject, rawEntries]);

    // All photos grouped by cluster (QC + Packing)
    const photosByCluster = useMemo(() => {
        const grouped: Record<
            string,
            { url: string; label: string; moduleCode: string; source: string }[]
        > = {};

        const addPhoto = (
            cluster: string,
            url: string,
            label: string,
            moduleCode: string,
            source: string,
        ) => {
            if (!grouped[cluster]) grouped[cluster] = [];
            if (!grouped[cluster].some((p) => p.url === url)) {
                grouped[cluster].push({ url, label, moduleCode, source });
            }
        };

        const qcStages = [
            { field: "qcWhite", short: t("Trắng") },
            { field: "qcPaint", short: t("Sơn") },
            { field: "qcFinish", short: "HT" },
            { field: "qcPack", short: t("Gói") },
        ];

        rawEntries.forEach((entry) => {
            const cluster = entry.cluster || t("Chưa phân cụm");
            const instances = getModuleInstances(entry);

            instances.forEach((inst) => {
                const idx = (inst as any).instanceIndex || 0;
                qcStages.forEach(({ field, short }) => {
                    const qcData = (inst as any)[field];
                    if (
                        qcData &&
                        qcData.status !== "fail" &&
                        qcData.photos?.length
                    ) {
                        qcData.photos.forEach((p: string) =>
                            addPhoto(
                                cluster,
                                p,
                                `#${idx} QC ${short}`,
                                entry.moduleCode || "",
                                "qc",
                            ),
                        );
                    }
                });
            });

            // Module-level QC fallback
            if (
                instances.length === 0 ||
                !instances.some((inst) =>
                    qcStages.some(
                        (s) =>
                            (inst as any)[s.field]?.photos?.length > 0 &&
                            (inst as any)[s.field]?.status !== "fail",
                    ),
                )
            ) {
                qcStages.forEach(({ field, short }) => {
                    const stageKey = field.replace("qc", "").toLowerCase() as any;
                    const data = getModuleQcAggregate(entry, stageKey);
                    if (
                        data &&
                        data.status !== "fail" &&
                        data.photos?.length
                    ) {
                        data.photos.forEach((p: string) =>
                            addPhoto(
                                cluster,
                                p,
                                `QC ${short}`,
                                entry.moduleCode || "",
                                "qc",
                            ),
                        );
                    }
                });
            }
        });

        // Packing photos
        allProjectPackingPhotos.forEach((p) => {
            addPhoto(
                p.cluster || t("Chưa phân cụm"),
                p.url,
                t("Đóng gói"),
                p.moduleCode,
                p.source || "packing",
            );
        });

        return grouped;
    }, [rawEntries, allProjectPackingPhotos]);

    const totalProjectPhotos = useMemo(() => {
        return Object.values(photosByCluster).reduce(
            (sum, photos) => sum + photos.length,
            0,
        );
    }, [photosByCluster]);

    // Đồng bộ selectedModuleDetail khi danh sách rawEntries thay đổi (ví dụ khi sửa bằng Excel)
    useEffect(() => {
        if (selectedModuleDetail) {
            const updated = rawEntries.find(
                (e) => e.id === selectedModuleDetail.id,
            );
            if (updated) {
                setSelectedModuleDetail(updated);
            } else {
                setSelectedModuleDetail(null);
            }
        }
    }, [rawEntries]);

    // Khi chuyển sang cấu kiện khác → xóa match log cũ
    useEffect(() => {
        setDetailMatchLogs([]);
    }, [selectedModuleDetail?.id]);

    const clusters = useMemo(() => {
        return Array.from(new Set(rawEntries.map((e) => e.cluster)))
            .filter((v): v is string => !!v)
            .sort();
    }, [rawEntries]);


    const thungWithShelves = useMemo(() => {
        if (!selectedProject || !rawEntries) return [];
        // 1. Lọc ra các module Thùng
        const thungModules = rawEntries.filter(
            (e) => getEntryType(e) === "Thùng",
        );

        // 2. Ánh xạ từng Thùng với "Đợt di động" tương ứng
        const list: { thung: any; shelf: any }[] = [];
        thungModules.forEach((thung) => {
            const shelfCode = makeShelfModuleCode(thung.moduleCode);
            const shelfModule = rawEntries.find(
                (e) =>
                    e.moduleCode === shelfCode &&
                    getEntryType(e) === "Đợt di động",
            );
            if (shelfModule) {
                list.push({ thung, shelf: shelfModule });
            }
        });
        return list;
    }, [rawEntries, selectedProject]);

    useEffect(() => {
        if (showShelfCheckModal) {
            const initialChecked: { [id: string]: boolean } = {};
            thungWithShelves.forEach(({ shelf }) => {
                initialChecked[shelf.id] =
                    shelf.status?.includes("Đã nhận") || false;
            });
            setCheckedShelfIds(initialChecked);
        }
    }, [showShelfCheckModal, thungWithShelves]);

    useEffect(() => {
        if (selectedProject && setHeaderContent) {
            setHeaderContent({
                backButton: (
                    <button
                        type="button"
                        onClick={() => setSelectedProject(null)}
                        className="p-2.5 bg-slate-100 border border-slate-200 text-slate-500 hover:text-indigo-700 rounded-lg transition-all active:scale-95 shadow-none cursor-pointer flex items-center justify-center shrink-0"
                    >
                        <ArrowLeft size={16} />
                    </button>
                ),
                title: (
                    <div className="flex flex-col min-w-0">
                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest truncate leading-none mb-0.5">
                            {rawEntries[0]?.projectCode || selectedProject}
                        </span>
                        <h1 className="text-xs lg:text-sm font-black text-slate-900 uppercase tracking-tight truncate leading-none">
                            {formatProjectName(rawEntries[0]?.projectName) ||
                                t("Chi Tiết Dự Án")}
                        </h1>
                    </div>
                ),
                actions: (
                    <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-hide shrink-0 animate-none">
                        {clusterFilter && (
                            <button
                                type="button"
                                onClick={() => setClusterFilter(null)}
                                className="shrink-0 flex items-center space-x-1 px-2 py-1 bg-indigo-100 text-indigo-600 rounded-lg text-[9px] font-black border border-indigo-100 cursor-pointer"
                            >
                                <span>
                                    {t("CỤM")}: {clusterFilter}
                                </span>
                                <X size={10} />
                            </button>
                        )}
                        {statusFilter && (
                            <button
                                type="button"
                                onClick={() => setStatusFilter(null)}
                                className="shrink-0 flex items-center space-x-1 px-2 py-1 bg-emerald-100 text-emerald-600 rounded-lg text-[9px] font-black border border-emerald-100 cursor-pointer"
                            >
                                <span>
                                    {t("TRẠNG THÁI")}: {statusFilter}
                                </span>
                                <X size={10} />
                            </button>
                        )}

                        {/* HIỂN THỊ CÁC NÚT ĐƯỢC CHUYỂN HOÀN TOÀN LÊN HEADER ĐỂ TIN GỌN */}
                        {rawEntries[0]?.glbUrl &&
                            rawEntries[0].glbUrl.trim() !== "" && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowNativeViewer({
                                            url: rawEntries[0].glbUrl,
                                            drawingUrl:
                                                rawEntries[0].drawingUrl || "",
                                            clusters,
                                            entries: rawEntries,
                                        })
                                    }
                                    className="shrink-0 flex items-center space-x-1 px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer shadow-none active:scale-95"
                                >
                                    <Boxes
                                        size={11}
                                        className="mr-0.5 shrink-0"
                                    />
                                    <span>{t("Mô hình 3D")}</span>
                                </button>
                            )}
                        {rawEntries[0]?.drawingUrl &&
                            rawEntries[0].drawingUrl.trim() !== "" && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowNativeViewer({
                                            url: rawEntries[0].glbUrl || "",
                                            drawingUrl:
                                                rawEntries[0].drawingUrl || "",
                                            clusters,
                                            entries: rawEntries,
                                            viewMode: "pdf",
                                        })
                                    }
                                    className="shrink-0 flex items-center space-x-1 px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer active:scale-95"
                                >
                                    <FileSearch
                                        size={11}
                                        className="mr-0.5 shrink-0"
                                    />
                                    <span>{t("Bản vẽ PDF")}</span>
                                </button>
                            )}
                        {canPrintLabel && (
                            <button
                                type="button"
                                onClick={() => setShowTempLabels(true)}
                                className="flex shrink-0 items-center space-x-1 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-none cursor-pointer"
                                title={t("In tem tạm cho toàn bộ hệ tem của dự án đang mở")}
                            >
                                <CreditCard
                                    size={11}
                                    className="mr-1 shrink-0"
                                />
                                <span>{t("In Tem Tạm")}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowTaoTemDa(true)}
                            className="hidden lg:flex shrink-0 items-center space-x-1 px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-none cursor-pointer"
                            title={t("Tạo tem đá cho dự án đang mở")}
                        >
                            <Gem size={11} className="mr-1 shrink-0" />
                            <span>{t("Tạo Tem Đá")}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowInDanhSachKien(true)}
                            className="hidden lg:flex shrink-0 items-center space-x-1 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-none cursor-pointer"
                            title={t("In danh sách kiện để check giao nhận")}
                        >
                            <ListChecks size={11} className="mr-1 shrink-0" />
                            <span>{t("In DS Kiện")}</span>
                        </button>
                        {/* <button
  type="button"
  onClick={() => setShowShelfCheckModal(true)}
  className="shrink-0 flex items-center space-x-1 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-none cursor-pointer"
  title="Khớp đủ hoặc bắt lỗi các đợt di động cho các thùng trong dự án"
  >
  <CheckSquare
  size={11}
  className="mr-1 shrink-0"
  />
  <span>Check Đợt Di Động</span>
  </button> */}
                        {isAdmin && (
                            <>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowExcelEditorModal(true)
                                    }
                                    className="hidden lg:flex shrink-0 flex items-center space-x-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[9px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-none cursor-pointer"
                                    title={t(
                                        "Chỉnh sửa chi tiết module dự án dưới dạng bảng Excel",
                                    )}
                                >
                                    <TableIcon
                                        size={11}
                                        className="mr-1 shrink-0"
                                    />
                                    <span>{t("Chỉnh Excel")}</span>
                                </button>
                                <div className="ml-auto shrink-0">
                                    <ProjectHeaderActionsMenu
                                        isCompleted={!!projects.find((p) => p.code === selectedProject)?.isCompleted}
                                        completing={completingProject}
                                        onEdit={() => setShowEditProjectInfoModal(true)}
                                        onUpdateExcel={() => setExcelUpdateKind('bom')}
                                        onUpdateExcelParts={() => setExcelUpdateKind('parts')}
                                        onToggleComplete={handleCompleteProject}
                                        onDelete={() => setShowDeleteModal(true)}
                                    />
                                </div>
                            </>
                        )}
                    </div>
                ),
            });
        }

        return () => {
            if (setHeaderContent) {
                setHeaderContent(null);
            }
        };
    }, [
        selectedProject,
        rawEntries,
        clusterFilter,
        statusFilter,
        isEligibleForShelfCheck,
        isAdmin,
        canPrintLabel,
        completingProject,
        projects,
        setHeaderContent,
        setSelectedProject,
        setShowNativeViewer,
        setShowEditProjectInfoModal,
        setShowShelfCheckModal,
        setShowExcelEditorModal,
        setShowTempLabels,
        setShowDeleteModal,
    ]);

    const entries = useMemo(() => {
        const matchesClusterAndStatus = (e: any) => {
            const matchesCluster = clusterFilter
                ? e.cluster === clusterFilter
                : true;
            const currentStatus = e.status
                ? e.status.split(" - ").pop()
                : "N/A";
            const matchesStatus = statusFilter
                ? currentStatus === statusFilter
                : true;
            // Lọc theo tên kiện (moduleCode, tên tùy chỉnh hoặc tên hiển thị)
            const q = moduleSearchQuery.trim().toLowerCase();
            const matchesSearch = !q || 
                (e.moduleCode || '').toLowerCase().includes(q) ||
                (e.moduleName || e.name || '').toLowerCase().includes(q) ||
                (e.displayName || '').toLowerCase().includes(q);
            return matchesCluster && matchesStatus && matchesSearch;
        };

        if (moduleTab === "thung") {
            const list = rawEntries.filter((e) => {
                if (
                    (e.classification as string) === "Phụ kiện" ||
                    e.moduleCode?.startsWith("PK-")
                ) {
                    return false;
                }
                const type = getEntryType(e);
                if (
                    type === "Len, Filler" ||
                    type === "CTHT" ||
                    type === "Đá"
                ) {
                    return false;
                }
                return matchesClusterAndStatus(e);
            });

            const tree = buildAndSortTree(list);

            if (!showChildren) {
                return tree.filter((t) => !t.isChild);
            }
            return tree;
        } else if (moduleTab === "ctht") {
            const list = rawEntries.filter((e) => {
                if (
                    (e.classification as string) === "Phụ kiện" ||
                    e.moduleCode?.startsWith("PK-")
                ) {
                    return false;
                }
                const type = getEntryType(e);
                if (type !== "CTHT") {
                    return false;
                }
                return matchesClusterAndStatus(e);
            });

            return buildAndSortTree(list);
        } else if (moduleTab === "da") {
            // Đá: chỉ gồm cấu kiện được phân loại "Đá" trong Bảng Excel dự án
            return rawEntries.filter((e) => {
                if (
                    (e.classification as string) === "Phụ kiện" ||
                    e.moduleCode?.startsWith("PK-")
                ) {
                    return false;
                }
                if (e.classification !== "Đá") return false;
                return matchesClusterAndStatus(e);
            });
        } else if (moduleTab === "lenFiller") {
            const list = rawEntries.filter((e) => {
                if (
                    (e.classification as string) === "Phụ kiện" ||
                    e.moduleCode?.startsWith("PK-")
                ) {
                    return false;
                }
                const type = getEntryType(e);
                if (type !== "Len, Filler") {
                    return false;
                }
                return matchesClusterAndStatus(e);
            });

            return buildAndSortTree(list);
        } else if (moduleTab === "phukien") {
            return rawEntries.filter((e) => {
                const isAcc =
                    (e.classification as string) === "Phụ kiện" ||
                    e.moduleCode?.startsWith("PK-");
                const matchesCluster = clusterFilter
                    ? e.cluster === clusterFilter
                    : true;
                const currentStatus = e.status
                    ? e.status.split(" - ").pop()
                    : "N/A";
                const matchesStatus = statusFilter
                    ? currentStatus === statusFilter
                    : true;

                return isAcc && matchesCluster && matchesStatus;
            });
        }

        return [];
    }, [rawEntries, clusterFilter, statusFilter, moduleTab, showChildren, moduleSearchQuery]);

    const thungCount = useMemo(() => {
        return rawEntries.filter((e) => {
            if (
                (e.classification as string) === "Phụ kiện" ||
                e.moduleCode?.startsWith("PK-")
            ) {
                return false;
            }
            const type = getEntryType(e);
            if (
                type === "Len, Filler" ||
                type === "CTHT" ||
                type === "Đá"
            ) {
                return false;
            }
            return true;
        }).length;
    }, [rawEntries]);

    const cthtCount = useMemo(() => {
        return rawEntries.filter((e) => {
            if (
                (e.classification as string) === "Phụ kiện" ||
                e.moduleCode?.startsWith("PK-")
            ) {
                return false;
            }
            return getEntryType(e) === "CTHT";
        }).length;
    }, [rawEntries]);

    /** Tem đá: cấu kiện phân loại "Đá" do nút Tạo Tem Đá sinh ra */
    const daCount = useMemo(() => {
        return rawEntries.filter((e) => {
            if (
                (e.classification as string) === "Phụ kiện" ||
                e.moduleCode?.startsWith("PK-")
            ) {
                return false;
            }
            return e.classification === "Đá";
        }).length;
    }, [rawEntries]);

    const lenFillerEntries = useMemo(() => {
        return rawEntries.filter((e) => {
            if (
                (e.classification as string) === "Phụ kiện" ||
                e.moduleCode?.startsWith("PK-")
            ) {
                return false;
            }
            return getEntryType(e) === "Len, Filler";
        });
    }, [rawEntries]);


    const allClusters = useMemo(() => {
        const set = new Set<string>();
        rawEntries.forEach((e) => {
            if (
                (e.classification as string) === "Phụ kiện" ||
                e.moduleCode?.startsWith("PK-")
            ) {
                return;
            }
            if (e.cluster) {
                set.add(e.cluster.trim());
            }
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
    }, [rawEntries]);


    const projectAccessories = useMemo(() => {
        return Array.from(
            new Set(
                rawEntries
                    .flatMap((e) => e.accessories || [])
                    .map((a) => a.name),
            ),
        );
    }, [rawEntries]);

    const accessorySummary = useMemo(() => {
        const accMap = rawEntries.reduce((acc: any, entry) => {
            entry.accessories?.forEach((a) => {
                if (!acc[a.name])
                    acc[a.name] = { total: 0, issued: 0, status: "" };
                acc[a.name].total += a.quantity;
                acc[a.name].issued += a.issuedQuantity || 0;
                if (a.status) acc[a.name].status = a.status;
                // Giữ mã/tên/đơn vị vật tư kho đã đồng bộ để tab Vật tư BOM
                // hiện đúng vật tư đã chọn và modal Đồng bộ không khớp lại theo tên.
                if (a.materialCode) acc[a.name].materialCode = a.materialCode;
                if (a.materialName) acc[a.name].materialName = a.materialName;
                if (a.materialUnit) acc[a.name].materialUnit = a.materialUnit;
            });
            return acc;
        }, {});

        return Object.entries(accMap).sort(([nameA], [nameB]) => {
            const lowerA = String(nameA).toLowerCase();
            const lowerB = String(nameB).toLowerCase();
            const isShelfA =
                lowerA.includes("đợt di động") && !lowerA.includes("chốt");
            const isShelfB =
                lowerB.includes("đợt di động") && !lowerB.includes("chốt");
            const isPinA = lowerA.includes("chốt đợt");
            const isPinB = lowerB.includes("chốt đợt");

            if (isShelfA && !isShelfB) return -1;
            if (!isShelfA && isShelfB) return 1;
            if (isPinA && !isPinB) return -1;
            if (!isPinA && isPinB) return 1;
            return lowerA.localeCompare(lowerB);
        });
    }, [rawEntries]);

    /* ===== TAB VẬT TƯ BOM (giống 1116) =====
       Gộp phụ kiện của module + vật tư cấp dự án (projectConfigs.projectPanels).
       Số "đã xuất" lấy từ issuedQuantity đã đồng bộ bên Kho. */
    const [projectPanels, setProjectPanels] = useState<any[]>([]);
    const [showAddVatTuModal, setShowAddVatTuModal] = useState(false);
    const [showSyncAccModal, setShowSyncAccModal] = useState(false);
    const [editingVatTuName, setEditingVatTuName] = useState<string | null>(null);
    const [editingVatTuQty, setEditingVatTuQty] = useState(0);
    const [savingVatTuQty, setSavingVatTuQty] = useState(false);

    const hoSoCuaDuAn = hoSoDuAn.find((h: any) => h.projectCode === selectedProject);

    useEffect(() => {
        setProjectPanels(Array.isArray(hoSoCuaDuAn?.projectPanels) ? hoSoCuaDuAn.projectPanels : []);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hoSoCuaDuAn?.id, hoSoCuaDuAn?.projectPanels]);

    /** Tổng hợp vật tư cấp dự án: gộp theo tên */
    const panelSummary = useMemo(() => {
        const m = new Map<string, any>();
        projectPanels.forEach((p: any) => {
            const name = String(p?.name || '').trim();
            if (!name) return;
            const key = name.toUpperCase();
            const prev = m.get(key) || { name, total: 0, issued: 0, materialCode: '', materialName: '', materialUnit: '' };
            prev.total = Math.round((prev.total + (Number(p.quantity) || 0)) * 10) / 10;
            prev.issued = Math.round((prev.issued + (Number(p.issued) || 0)) * 10) / 10;
            if (!prev.materialCode && p.materialCode) prev.materialCode = p.materialCode;
            if (!prev.materialName && p.materialName) prev.materialName = p.materialName;
            if (!prev.materialUnit && p.materialUnit) prev.materialUnit = p.materialUnit;
            m.set(key, prev);
        });
        return m;
    }, [projectPanels]);

    /* ===== MÃ MỚI + SỐ ĐÃ XUẤT THẬT TỪ SỔ KHO (giống 1116) =====
       Mã hiển thị luôn là mã chuẩn mới (bảng quy đổi kh_meta/maVatTu).
       Số đã xuất lấy từ giao dịch kho của dự án, không tin issuedQuantity trên module. */
    const { maHienThi: hienThiMaVatTu, bangQuyDoi } = useBangQuyDoiMaVatTu();

    /** Mã mới → mã gốc: phiếu xuất cũ chỉ ghi mã mới vẫn tra được theo mã gốc */
    const maGocTuMaHienThi = useMemo(() => {
        const rev: Record<string, string> = {};
        Object.entries(bangQuyDoi || {}).forEach(([cu, moi]) => {
            const m = String(moi || "").trim().toUpperCase();
            if (m) rev[m] = String(cu || "").trim().toUpperCase();
        });
        return rev;
    }, [bangQuyDoi]);

    /** Tên vật tư so khớp: bỏ dấu, gộp khoảng trắng */
    const chuanTenVatTu = (s: any) =>
        String(s || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/g, "d")
            .replace(/Đ/g, "D")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ");

    const [txKho, setTxKho] = useState<any[]>([]);
    const [txCu, setTxCu] = useState<any[]>([]);
    const [txIssuedLoaded, setTxIssuedLoaded] = useState(false);
    useEffect(() => {
        if (!selectedProject) {
            setTxKho([]);
            setTxCu([]);
            setTxIssuedLoaded(false);
            return;
        }
        let active = true;
        const ds = (snap: any) => snap.docs.map((d: any) => d.data());
        // Xuất kho cho dự án nằm ở MỘT TRONG HAI sổ: kh_stockTransactions (bản 1116)
        // hoặc stockTransactions (bản này) — phải đọc cả hai.
        const qKho = query(
            collection(db, "kh_stockTransactions"),
            where("projectId", "==", selectedProject),
        );
        const qCu = query(
            collection(db, "stockTransactions"),
            where("projectId", "==", selectedProject),
        );
        const unsubKho = onSnapshot(
            qKho,
            (snap) => {
                if (!active) return;
                setTxKho(ds(snap));
                setTxIssuedLoaded(true);
            },
            () => {
                getDocs(qKho)
                    .then((snap) => {
                        if (!active) return;
                        setTxKho(ds(snap));
                        setTxIssuedLoaded(true);
                    })
                    .catch(() => {
                        if (active) setTxIssuedLoaded(true);
                    });
            },
        );
        const unsubCu = onSnapshot(
            qCu,
            (snap) => {
                if (!active) return;
                setTxCu(ds(snap));
                setTxIssuedLoaded(true);
            },
            () => {
                getDocs(qCu)
                    .then((snap) => {
                        if (active) setTxCu(ds(snap));
                    })
                    .catch(() => {});
            },
        );
        return () => {
            active = false;
            unsubKho();
            unsubCu();
        };
    }, [selectedProject]);

    /** Bảng SL đã xuất: gom theo cả mã gốc và mã hiển thị, kèm tên bỏ dấu */
    const { txIssuedByCode, txIssuedByName } = useMemo(() => {
        const byCode: Record<string, number> = {};
        const byName: Record<string, number> = {};
        const cong = (map: Record<string, number>, k: string, qty: number) => {
            if (!k) return;
            map[k] = Math.round(((map[k] || 0) + qty) * 100) / 100;
        };
        [...txKho, ...txCu].forEach((tx: any) => {
            if (tx.type !== "EXPORT" && tx.type !== "EXPORT_REQUEST") return;
            const qty = Number(tx.quantity) || 0;
            if (!qty) return;
            const maHienThi = String(tx.materialCode || "").trim().toUpperCase();
            const maGoc = String(tx.materialCodeGoc || "").trim().toUpperCase();
            // Gom khoá trong Set rồi mới cộng: mã hiển thị thường TRÙNG mã gốc.
            const khoa = new Set<string>();
            if (maHienThi) khoa.add(maHienThi);
            if (maGoc) khoa.add(maGoc);
            const maGocSuyRa = maHienThi ? maGocTuMaHienThi[maHienThi] || "" : "";
            if (maGocSuyRa) khoa.add(maGocSuyRa);
            khoa.forEach((k) => cong(byCode, k, qty));
            cong(byName, chuanTenVatTu(tx.materialName), qty);
        });
        return { txIssuedByCode: byCode, txIssuedByName: byName };
    }, [txKho, txCu, maGocTuMaHienThi]);

    /** SL đã xuất thật của 1 dòng: theo mã (gốc → hiển thị) → theo tên → fallback */
    const getRealIssued = (name: string, materialCode?: string, fallback = 0): number => {
        if (!txIssuedLoaded) return fallback;
        const code = String(materialCode || "").trim().toUpperCase();
        const candidates = [
            code,
            code ? String(hienThiMaVatTu(code) || "").trim().toUpperCase() : "",
            code ? maGocTuMaHienThi[code] || "" : "",
        ];
        for (const c of candidates) {
            if (c && txIssuedByCode[c] != null) return txIssuedByCode[c];
        }
        const nm = chuanTenVatTu(name);
        if (nm && txIssuedByName[nm] != null) return txIssuedByName[nm];
        return fallback;
    };

    /* ===== TỰ ĐỒNG BỘ PHỤ KIỆN TỪ KHO (giống 1116) =====
       Phụ kiện trên module chỉ có tên → tra `kh_inventory` theo tên (bỏ dấu),
       ghi mã/tên/đơn vị còn thiếu vào module. Số đã xuất lấy từ sổ kho của dự án.
       Trước đây tab không có bước này nên phụ kiện đã đồng bộ bên Kho vẫn trống. */
    const accSyncRunning = useRef(false);
    useEffect(() => {
        if (accSyncRunning.current) return;
        if (!rawEntries.length || !selectedProject) return;
        accSyncRunning.current = true;

        const syncAccessories = async () => {
            try {
                const docTheoDuAn = async (tenColl: string) => {
                    try {
                        const snap = await getDocs(
                            query(
                                collection(db, tenColl),
                                where("projectId", "==", selectedProject),
                            ),
                        );
                        return snap.docs.map((d) => d.data() as any);
                    } catch {
                        return [];
                    }
                };
                const [matsAll, txKho, txCu] = await Promise.all([
                    taiTatCaVatTu(),
                    docTheoDuAn("kh_stockTransactions"),
                    docTheoDuAn("stockTransactions"),
                ]);
                // Gộp cả 3 nguồn vật tư (kh_inventory, kh_materials, materials)
                const mats = matsAll as any[];
                const txs = [...txKho, ...txCu];

                // SL đã xuất theo mã (gộp EXPORT + EXPORT_REQUEST, cả mã gốc)
                const issuedMap = new Map<string, number>();
                txs.forEach((tx: any) => {
                    if (tx.type !== "EXPORT" && tx.type !== "EXPORT_REQUEST") return;
                    const codes = [
                        ...new Set(
                            [tx.materialCode, tx.materialCodeGoc]
                                .map((c) => String(c || "").trim().toUpperCase())
                                .filter(Boolean),
                        ),
                    ];
                    if (!codes.length) return;
                    codes.forEach((code) =>
                        issuedMap.set(code, (issuedMap.get(code) || 0) + (Number(tx.quantity) || 0)),
                    );
                });

                // Tìm vật tư kho khớp tên phụ kiện: đúng tên → chứa tên (bỏ dấu)
                const boDau = (s: any) =>
                    String(s || "")
                        .trim()
                        .toLowerCase()
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "")
                        .replace(/đ/g, "d");
                const findBest = (accName: string) => {
                    const norm = boDau(accName);
                    const exact = mats.find((m: any) => boDau(m.name) === boDau(accName));
                    if (exact) return exact;
                    return mats.find((m: any) => {
                        const mn = boDau(m.name);
                        return mn.includes(norm) || norm.includes(mn);
                    }) || null;
                };

                const configId =
                    hoSoCuaDuAn?.id || (await findProjectConfigId(selectedProject));
                if (!configId) return;

                for (const entry of rawEntries) {
                    if (!entry.id || !entry.accessories?.length) continue;
                    let hasChange = false;
                    const updated = entry.accessories.map((acc: any) => {
                        const accCode = String(acc.materialCode || "").trim().toUpperCase();
                        let matchedMat = accCode
                            ? mats.find((m: any) => String(m.code || "").toUpperCase() === accCode)
                            : null;
                        if (!matchedMat) matchedMat = findBest(acc.name);

                        const patch: any = {};
                        if (matchedMat) {
                            if (!acc.materialCode && matchedMat.code)
                                patch.materialCode = matchedMat.code;
                            if (!acc.materialName && matchedMat.name)
                                patch.materialName = matchedMat.name;
                            if (!acc.materialUnit && matchedMat.unit)
                                patch.materialUnit = matchedMat.unit;
                        }
                        const lookupCode = String(
                            patch.materialCode || acc.materialCode || matchedMat?.code || "",
                        )
                            .trim()
                            .toUpperCase();
                        const txQty = lookupCode ? issuedMap.get(lookupCode) || 0 : 0;
                        if (txQty > 0 && (acc.issuedQuantity || 0) !== txQty) {
                            patch.issuedQuantity = txQty;
                        }
                        if (Object.keys(patch).length === 0) return acc;
                        hasChange = true;
                        return { ...acc, ...patch };
                    });
                    if (!hasChange) continue;
                    await updateDoc(
                        doc(db, "projectConfigs", configId, "modules", entry.id),
                        { accessories: updated },
                    );
                    // Cập nhật ngay danh sách đang hiển thị (App chỉ tải module 1 lần)
                    setProjectEntries((prev) =>
                        prev.map((e) =>
                            e.id === entry.id ? { ...e, accessories: updated } : e,
                        ),
                    );
                }
            } catch (e) {
                console.warn("[Acc Sync] Lỗi:", e);
            }
            accSyncRunning.current = false;
        };

        syncAccessories();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rawEntries, selectedProject, hoSoCuaDuAn?.id]);

    /** Tải lại phụ kiện của dự án sau khi đồng bộ — để tab hiện ngay mã/tên/đơn vị */
    const taiLaiPhuKienDuAn = async () => {
        if (!selectedProject) return;
        try {
            const configId =
                hoSoCuaDuAn?.id || (await findProjectConfigId(selectedProject));
            if (!configId) return;
            const snap = await getDocs(
                collection(db, "projectConfigs", configId, "modules"),
            );
            const theoId = new Map<string, any>(
                snap.docs.map((d) => [d.id, d.data() as any]),
            );
            setProjectEntries((prev) =>
                prev.map((e) => {
                    if (e.projectCode !== selectedProject) return e;
                    const duLieuMoi = theoId.get(e.id || "");
                    return duLieuMoi ? { ...e, ...duLieuMoi, id: e.id } : e;
                }),
            );
        } catch (err) {
            console.warn("[Vật tư] Không tải lại được phụ kiện dự án:", err);
        }
    };

    /** Bảng gộp: phụ kiện module + vật tư dự án + vật tư chính khai trong file BOM */
    const vatTuSummary = useMemo(() => {
        const map: Record<string, any> = {};
        const add = (name: string, data: any) => {
            const key = String(name || '').trim();
            if (!key) return;
            if (!map[key]) map[key] = { total: 0, issued: 0, status: '', sources: new Set<string>() };
            map[key].total = Math.round((map[key].total + (data.total || 0)) * 10) / 10;
            map[key].issued = Math.round((map[key].issued + (data.issued || 0)) * 10) / 10;
            if (data.status) map[key].status = data.status;
            if (data.materialCode) map[key].materialCode = data.materialCode;
            if (data.materialName) map[key].materialName = data.materialName;
            if (data.materialUnit) map[key].materialUnit = data.materialUnit;
            if (data.source) map[key].sources.add(data.source);
        };
        accessorySummary.forEach(([name, data]: [string, any]) => add(name, { ...data, source: 'phukien' }));
        panelSummary.forEach((data: any) => add(data.name, { ...data, source: 'van' }));
        rawEntries.forEach((entry: any) => {
            const bomPanels = entry?.panelMaterials;
            if (!Array.isArray(bomPanels)) return;
            bomPanels.forEach((p: any) => {
                const name = String(p?.name || '').trim();
                if (!name) return;
                const daCo = !!panelSummary.get(name.toUpperCase());
                add(name, { total: daCo ? 0 : Number(p?.quantity) || 0, issued: 0, source: 'vanBom' });
            });
        });
        const rows = Object.entries(map).map(([name, row]: [string, any]) => {
            const total = row.total || 0;
            const issued = Math.round(getRealIssued(name, row.materialCode, row.issued || 0) * 10) / 10;
            const stored = row.status || '';
            const status = total > 0 && issued >= total
                ? 'Đã xuất đủ'
                : issued > 0
                    ? (stored && stored !== 'Chưa xuất kho' && stored !== 'Đã xuất đủ' ? stored : 'Đang xuất hàng')
                    : 'Chưa xuất kho';
            // Mã hiển thị luôn là MÃ MỚI; mã gốc giữ trong materialCode để tra sổ kho.
            const materialCodeHienThi = hienThiMaVatTu(row.materialCode) || row.materialCode || '';
            return [name, { ...row, total, issued, status, materialCodeHienThi }] as [string, any];
        });
        const chiVan = (row: any) => row.sources.has('van') || row.sources.has('vanBom') ? !row.sources.has('phukien') : false;
        return rows.sort(([nameA, rowA]: [string, any], [nameB, rowB]: [string, any]) => {
            const vanA = chiVan(rowA);
            const vanB = chiVan(rowB);
            if (vanA !== vanB) return vanA ? 1 : -1;
            return String(nameA).localeCompare(String(nameB), 'vi');
        });
    }, [accessorySummary, panelSummary, rawEntries, getRealIssued, hienThiMaVatTu]);

    /** Lưu số lượng vật tư cấp dự án (sửa tại chỗ trong bảng) */
    const luuSoLuongVatTu = async (name: string) => {
        if (!hoSoCuaDuAn) return;
        setSavingVatTuQty(true);
        try {
            const next = projectPanels.map((p: any) =>
                String(p.name || '').trim().toUpperCase() === name.trim().toUpperCase()
                    ? { ...p, quantity: editingVatTuQty }
                    : p);
            await updateDoc(doc(db, 'projectConfigs', hoSoCuaDuAn.id), { projectPanels: next });
            setProjectPanels(next);
            setEditingVatTuName(null);
            showSuccess(`Đã lưu số lượng ${name}.`);
        } catch (err) {
            console.error('Lỗi lưu số lượng vật tư:', err);
            showError('Không lưu được số lượng vật tư.');
        } finally {
            setSavingVatTuQty(false);
        }
    };

    /** Xoá vật tư (ván và/hoặc phụ kiện) khỏi dự án — giống bản 1116 */
    const xoaVatTuDuAn = (
        name: string,
        source: 'phukien' | 'van' | 'both' = 'van',
    ) => {
        if (!selectedProject || !canAddVatTu) return;
        const projectCode = selectedProject;
        showConfirm({
            title: t('Xóa vật tư'),
            message: `${t('Xóa vật tư')} "${name}" ${t('khỏi dự án')} ${projectCode}? ${t('Thao tác không thể hoàn tác.')}`,
            confirmLabel: t('Xóa'),
            onConfirm: async () => {
                try {
                    const configId = hoSoCuaDuAn?.id || (await findProjectConfigId(projectCode));
                    if (!configId) {
                        showError(t('Không tìm thấy cấu trúc dữ liệu của dự án.'));
                        return;
                    }
                    if (source === 'van' || source === 'both') {
                        const cfgSnap = await getDoc(doc(db, 'projectConfigs', configId));
                        if (cfgSnap.exists()) {
                            const panels = ((cfgSnap.data() as any).projectPanels || []) as any[];
                            const updated = panels.filter(
                                (p: any) => String(p.name) !== name,
                            );
                            if (updated.length !== panels.length) {
                                await updateDoc(doc(db, 'projectConfigs', configId), {
                                    projectPanels: updated,
                                    _lastModuleUpdate: serverTimestamp(),
                                });
                                setProjectPanels(updated);
                            }
                        }
                    }
                    if (source === 'phukien' || source === 'both') {
                        const modulesSnap = await getDocs(
                            collection(db, 'projectConfigs', configId, 'modules'),
                        );
                        const batch = writeBatch(db);
                        const daXoa = new Set<string>();
                        modulesSnap.docs.forEach((modDoc) => {
                            const data = modDoc.data() as any;
                            const accs = data.accessories;
                            if (!Array.isArray(accs) || !accs.some((a: any) => a.name === name)) return;
                            const updated = accs.filter((a: any) => a.name !== name);
                            const isStandaloneAcc =
                                data.classification === 'Phụ kiện' ||
                                String(data.moduleCode || '').startsWith('PK-');
                            if (updated.length === 0 && isStandaloneAcc) {
                                batch.delete(modDoc.ref);
                                daXoa.add(modDoc.id);
                            } else {
                                batch.update(modDoc.ref, { accessories: updated });
                            }
                        });
                        await batch.commit();
                        setProjectEntries((prev) =>
                            prev
                                .filter((e) => !daXoa.has(e.id || ''))
                                .map((e) => {
                                    const accs = e.accessories;
                                    if (!Array.isArray(accs) || !accs.some((a: any) => a.name === name)) return e;
                                    return {
                                        ...e,
                                        accessories: accs.filter((a: any) => a.name !== name),
                                    };
                                }),
                        );
                    }
                    setEditingVatTuName(null);
                    showSuccess(`Đã xoá ${name} khỏi dự án.`);
                } catch (err) {
                    console.error('Lỗi xoá vật tư:', err);
                    showError('Không xoá được vật tư.');
                }
            },
        });
    };

    // Thêm hàm này vào trước khối "if (selectedProject) {"

    // Preload GLB khi vào chi tiết dự án
    useEffect(() => {
        if (!selectedProject || rawEntries.length === 0) return;
        const glbUrl =
            rawEntries.find((e) => e.glbUrl?.trim())?.glbUrl?.trim() ||
            projectEntries
                .find((p) => p.projectCode === selectedProject && p.glbUrl)
                ?.glbUrl?.trim();
        if (glbUrl) {
            useGLTF.preload(glbUrl);
        }
    }, [selectedProject, rawEntries, projectEntries]);

    if (selectedProject) {
        const currentModule = selectedModuleId
            ? rawEntries.find((e) => e.id === selectedModuleId)
            : null;

        const isCompletedProject = projects.find(
            (p) => p.code === selectedProject,
        )?.isCompleted;

        /* DỮ LIỆU SẢN XUẤT — hồ sơ sản xuất phát hành từ phân hệ Quản Lý Kỹ Thuật.
           Nhà máy chỉ mở các khâu sản xuất khi dữ liệu này đã có. */
        const duLieuSX = duLieuSXCua(selectedProject);
        const sanXuatDaChay = laXDT || daBatDauSX(selectedProject);
        /**
         * Số cấu kiện module đã có trong Quản lý dự án.
         * Có cấu kiện module rồi thì không bày màn chờ phê duyệt lệnh nữa mà mở thẳng danh sách module (như bản 1116).
         */
        const soCauKienModule = rawEntries.filter(e => !!(e.moduleCode || '').trim()).length;
        const hsDuAn = hoSoDuAn.find(h => h.projectCode === selectedProject);

        /* DẢI NÚT MỞ HỒ SƠ SẢN XUẤT
           Chỉ là nút mở file, không bày lại số liệu của phân hệ Kỹ thuật.
           Nhóm nào có nhiều cấu kiện thì bấm vào hiện danh sách để chọn. */
        // Xưởng đối tác: chỉ hồ sơ cấu kiện giao xưởng (không lộ hồ sơ cấu kiện xưởng mình); hồ sơ chung của đơn ở khung riêng
        const maCKXuong = new Set(rawEntries.map(e => String(e.moduleCode || '').toUpperCase()));
        const gomFile = (khoa: string) => duLieuSX.cauKien
            .filter(ck => !laXDT || maCKXuong.has(String(ck.code || '').toUpperCase()))
            .flatMap(ck => (ck.file?.[khoa] || []).map(f => ({ ma: ck.code, ten: ck.name, file: f })));

        const NHOM_HO_SO_MO: Array<{ nhan: string; ds: Array<{ ma: string; ten: string; file: any }>; cls: string; ba3D?: boolean }> = [
            {
                nhan: 'Mô hình 3D', ba3D: true, cls: 'bg-violet-600 hover:bg-violet-700',
                ds: laXDT ? [] : duLieuSX.moHinh3D.map(f => ({ ma: selectedProject, ten: 'Mô hình đơn hàng', file: f })),
            },
            {
                nhan: 'Shop drawings', cls: 'bg-sky-600 hover:bg-sky-700',
                ds: laXDT ? [] : duLieuSX.shopDrawings.map(f => ({ ma: selectedProject, ten: 'Shop drawings đơn hàng', file: f })),
            },
            { nhan: 'Bản vẽ lắp ráp', ds: gomFile('assembly'), cls: 'bg-indigo-600 hover:bg-indigo-700' },
            { nhan: 'Danh sách cấu kiện', ds: gomFile('checklist'), cls: 'bg-emerald-600 hover:bg-emerald-700' },
            { nhan: 'Chi tiết và phụ kiện', ds: gomFile('bom'), cls: 'bg-amber-600 hover:bg-amber-700' },
            { nhan: 'File CNC', ds: gomFile('cnc'), cls: 'bg-slate-600 hover:bg-slate-700' },
        ].filter(x => x.ds.length > 0);

        const moNhomHoSo = (nhom: typeof NHOM_HO_SO_MO[number]) => {
            if (nhom.ds.length === 1) {
                const m = nhom.ds[0];
                if (nhom.ba3D && laMoHinh3D(m.file)) return moMoHinh3DSX(m.file, clusters, rawEntries);
                return moFileSX(m.file, nhom.nhan);
            }
            setChonFileSX({ nhan: nhom.nhan, ds: nhom.ds });
        };

        const daiNutHoSo = NHOM_HO_SO_MO.length > 0 ? (
            <div className="bg-white rounded-lg border border-slate-200 px-3 py-2.5 flex items-center gap-2 flex-wrap">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest mr-1">Hồ sơ sản xuất</span>
                {NHOM_HO_SO_MO.map(nhom => (
                    <button key={nhom.nhan} type="button" onClick={() => moNhomHoSo(nhom)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-[10px] font-black uppercase tracking-widest cursor-pointer transition-colors ${nhom.cls}`}>
                        {nhom.ba3D ? <Cuboid size={12} /> : <FileSearch size={12} />}
                        {nhom.nhan}
                        {nhom.ds.length > 1 && <span className="opacity-70">({nhom.ds.length})</span>}
                    </button>
                ))}
            </div>
        ) : null;

        const khungXemFile = (
            <>
                {xemFileSX && (
                    <FileViewerModal
                        ten={xemFileSX.ten}
                        url={xemFileSX.url}
                        nhan={xemFileSX.nhan}
                        onClose={() => {
                            URL.revokeObjectURL(xemFileSX.url);
                            setXemFileSX(null);
                        }}
                    />
                )}
                {chonFileSX && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[104] flex items-center justify-center p-4"
                        onClick={() => setChonFileSX(null)}>
                        <div className="bg-white w-full max-w-lg rounded-lg border border-slate-200 shadow-2xl overflow-hidden"
                            onClick={e => e.stopPropagation()}>
                            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                                <div>
                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Chọn cấu kiện</p>
                                    <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">{chonFileSX.nhan}</h3>
                                </div>
                                <button type="button" onClick={() => setChonFileSX(null)}
                                    className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer">
                                    <X size={18} />
                                </button>
                            </div>
                            <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
                                {chonFileSX.ds.map(m => (
                                    <button key={`${m.ma}-${m.file.id}`} type="button"
                                        onClick={() => { const n = chonFileSX.nhan; setChonFileSX(null); moFileSX(m.file, `${n} · ${m.ma}`); }}
                                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-100 text-left cursor-pointer">
                                        <div className="min-w-0">
                                            <p className="text-xs font-black text-slate-800">{m.ma}</p>
                                            <p className="text-[11px] text-slate-500 truncate">{m.ten}</p>
                                        </div>
                                        <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest shrink-0">Mở file</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </>
        );

        /* Lệnh chưa được phê duyệt thì chưa mở các khâu quản lý sản xuất phía sau */
        if (!sanXuatDaChay && soCauKienModule === 0) {
            const lenh = hsDuAn?.lenhSX || {};
            const coHoSo = duLieuSX.daPhatHanh > 0;
            const buoc = [
                { ten: 'Kế hoạch tạo lệnh', xong: !!hsDuAn?.donHangSXLuc, chiTiet: hsDuAn?.donHangSXLuc ? `${lenh.taoBoi || hsDuAn?.donHangSXBoi || ''} · ${hsDuAn?.donHangSXLuc}` : 'Chưa tạo' },
                { ten: 'Kỹ thuật cập nhật hồ sơ', xong: coHoSo, chiTiet: duLieuSX.tong === 0 ? 'Chưa khai báo cấu kiện' : `${duLieuSX.daPhatHanh}/${duLieuSX.tong} cấu kiện đã phát hành` },
                { ten: 'Phê duyệt lệnh', xong: false, chiTiet: coHoSo ? 'Chờ người có quyền duyệt' : 'Chờ hồ sơ kỹ thuật' },
            ];
            return (
                <div className="space-y-3 animate-in fade-in slide-in-from-bottom-4 duration-500">
                    {daiNutHoSo}
                    {khungXemFile}
                    <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Lệnh sản xuất</p>
                                <h3 className="text-lg font-black text-slate-900 tracking-tight">{lenh.so || `LSX-${selectedProject}`}</h3>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    {lenh.hanHoanThanh ? `Hạn hoàn thành ${lenh.hanHoanThanh.split('-').reverse().join('/')}` : 'Chưa đặt hạn hoàn thành'}
                                    {lenh.uuTien === 'gap' && <span className="ml-2 text-[10px] font-black text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded uppercase">Gấp</span>}
                                </p>
                                {lenh.ghiChu && <p className="text-xs text-slate-700 mt-2">{lenh.ghiChu}</p>}
                            </div>
                            <span className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase tracking-widest w-fit ${coHoSo ? 'text-indigo-700 bg-indigo-100' : 'text-amber-700 bg-amber-100'}`}>
                                {coHoSo ? 'Chờ phê duyệt lệnh' : 'Chờ KT cập nhật hồ sơ'}
                            </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {buoc.map((b, i) => (
                                <div key={b.ten} className={`rounded-lg border px-3 py-2 ${b.xong ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200 bg-slate-100'}`}>
                                    <p className={`text-[10px] font-black uppercase tracking-widest ${b.xong ? 'text-emerald-700' : 'text-slate-500'}`}>{i + 1}. {b.ten}</p>
                                    <p className="text-xs text-slate-700 mt-0.5">{b.chiTiet}</p>
                                </div>
                            ))}
                        </div>

                        <div>
                            <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Hồ sơ kỹ thuật theo phần</p>
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                {[{ ten: 'Bản vẽ 3D', so: duLieuSX.moHinh3D.length > 0 ? 1 : 0, tong: 1 },
                                  ...PHAN_HO_SO.map(ph => ({ ten: ph.ten, so: duLieuSX.theoPhan[ph.key] || 0, tong: duLieuSX.tong }))].map(x => (
                                    <div key={x.ten} className="rounded-lg border border-slate-200 px-3 py-2">
                                        <p className="text-[10px] text-slate-500">{x.ten}</p>
                                        <p className={`text-sm font-black ${x.tong > 0 && x.so >= x.tong ? 'text-emerald-700' : 'text-slate-700'}`}>{x.so}/{x.tong || 0}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {lenh.yeuCauKT && (
                            <div className="rounded-lg border border-amber-200 bg-amber-100 px-3 py-2 text-xs text-amber-800">
                                <b>Đã yêu cầu KT cập nhật</b> ({lenh.yeuCauKT.boi} · {lenh.yeuCauKT.luc}): {lenh.yeuCauKT.noiDung}
                            </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button type="button" onClick={() => onNavigateToTab && onNavigateToTab('engineering', selectedProject || undefined)}
                                className="px-3 py-2 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer">
                                Mở quản lý kỹ thuật
                            </button>
                            {quyenBatDauSX && (
                                <button type="button" onClick={() => setYeuCauKT({ ma: selectedProject, noiDung: '' })}
                                    className="px-3 py-2 rounded-lg border border-amber-300 text-[10px] font-black uppercase tracking-widest text-amber-700 hover:bg-amber-100 cursor-pointer flex items-center gap-1.5">
                                    <MessageSquareWarning size={13} /> Yêu cầu KT cập nhật hồ sơ
                                </button>
                            )}
                            <button type="button" onClick={() => batDauSanXuat(selectedProject)}
                                disabled={!quyenBatDauSX || (!coHoSo && !quyenSXThieuHoSo)}
                                title={!quyenBatDauSX ? 'Chưa được phân quyền "Phê duyệt lệnh sản xuất"' : !coHoSo ? 'Chờ Kỹ thuật phát hành hồ sơ sản xuất' : ''}
                                className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed flex items-center gap-1.5">
                                <ShieldCheck size={13} /> Phê duyệt lệnh sản xuất
                            </button>
                        </div>
                        {!quyenBatDauSX && <p className="text-[11px] text-slate-500">Bạn chỉ xem được. Phê duyệt lệnh thuộc bước "Phê duyệt lệnh sản xuất" trong ma trận phê duyệt.</p>}
                    </div>

                    {/* Dự án chưa có cấu kiện return sớm ở trên, nên các khung mở từ menu header
                        phải đặt cả ở đây, nếu không bấm menu 3 chấm sẽ không có gì xảy ra. */}
                    {excelUpdateKind && (
                        <ProjectExcelUpdateModal
                            projectCode={selectedProject}
                            projectName={
                                (projects.find((p) => p.code === selectedProject) as any)?.name ||
                                (projects.find((p) => p.code === selectedProject) as any)?.projectName ||
                                ''
                            }
                            kind={excelUpdateKind}
                            onClose={() => setExcelUpdateKind(null)}
                        />
                    )}
                    {showEditProjectInfoModal && (
                        <EditProjectInfoModal
                            projectCode={selectedProject || ""}
                            projectEntries={rawEntries}
                            onClose={() => setShowEditProjectInfoModal(false)}
                            onSaved={() => {}}
                        />
                    )}
                    {showDeleteModal && (
                        <DeleteConfirmationModal
                            projectCode={selectedProject}
                            onConfirm={() => handleDeleteProject(selectedProject || undefined)}
                            onClose={() => setShowDeleteModal(false)}
                        />
                    )}

                    {yeuCauKT && (
                        <div className="fixed inset-0 bg-black/60 z-[130] flex items-center justify-center p-4" onClick={() => setYeuCauKT(null)}>
                            <div className="bg-white w-full max-w-md rounded-lg border border-slate-200 p-5 space-y-3" onClick={e => e.stopPropagation()}>
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">Yêu cầu Kỹ thuật cập nhật hồ sơ</h3>
                                <p className="text-xs text-slate-500">Lệnh {yeuCauKT.ma} — phòng kỹ thuật nhận thông báo.</p>
                                <textarea value={yeuCauKT.noiDung} onChange={e => setYeuCauKT({ ...yeuCauKT, noiDung: e.target.value })} rows={4}
                                    placeholder="VD: Bổ sung file CNC cụm bếp, sửa BOM tủ áo PN1"
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                <div className="flex justify-end gap-2">
                                    <button onClick={() => setYeuCauKT(null)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
                                    <button onClick={guiYeuCauKT} className="px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-black uppercase hover:bg-amber-700 cursor-pointer">Gửi yêu cầu</button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            );
        }

        return (
            <div className="space-y-3 animate-in fade-in slide-in-from-bottom-4 duration-500 lg:h-full lg:flex lg:flex-col lg:min-h-0">
                {laXDT && (
                    <HoSoKyThuatXDT projectCode={selectedProject}
                        donIds={[...new Set(rawEntries.map(e => (e as any).xuongDoiTac?.donId).filter(Boolean))] as string[]}
                        onMo={(f, nhan, la3D) => la3D ? moMoHinh3DSX(f, clusters, rawEntries) : moFileSX(f, nhan)} />
                )}
                {daiNutHoSo}
                {khungXemFile}
                {/* HÀNG THỐNG KÊ (STATS CARDS) SIÊU TIN GỌN */}
                <div
                    className={`${showCustomNamesModal && selectedModuleDetail ? 'hidden' : 'grid'} grid-cols-2 md:grid-cols-4 gap-3`}
                >
                    {/* Ảnh hoàn thiện */}
                    <button
                        type="button"
                        onClick={() => setShowAllPhotosModal(true)}
                        className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-100 active:scale-[0.98] transition-all text-left outline-none"
                    >
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-violet-100 flex items-center justify-center shrink-0">
                                <ImageIcon size={16} className="text-violet-600" />
                            </div>
                            <div className="space-y-0.5 text-left">
                                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                                    {t("Ảnh hoàn thiện")}
                                </p>
                                <h3 className="text-lg font-black text-violet-700 leading-none">
                                    {totalProjectPhotos}
                                </h3>
                            </div>
                        </div>
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-lg bg-violet-100 text-violet-600">
                            {Object.keys(photosByCluster).length} {t("cụm")}
                        </span>
                    </button>

                    {/* {t("Tổng số Module")} */}
                    <div className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between">
                        <div className="space-y-0.5 text-left">
                            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                                {t("Tổng số Module")}
                            </p>
                            <h3 className="text-lg font-black text-indigo-600 leading-none">
                                {entries.reduce(
                                    (acc, curr) =>
                                        acc + (Number(curr.quantity) || 0),
                                    0,
                                )}
                            </h3>
                        </div>
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-lg bg-indigo-100 text-indigo-600">
                            {entries.length} {t("loại")}
                        </span>
                    </div>

                    {/* Đã nhận */}
                    <button
                        type="button"
                        onClick={() => setShowReceivedStatusModal("received")}
                        className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-100 active:scale-[0.98] transition-all text-left outline-none"
                    >
                        <div className="space-y-0.5">
                            <p className="text-[9px] font-black text-emerald-500 uppercase tracking-widest">
                                {t("Đã nhận")}
                            </p>
                            <h3 className="text-lg font-black text-emerald-600 leading-none">
                                {entries.reduce(
                                    (acc, curr) =>
                                        acc +
                                        (Number(curr.receivedQuantity) || 0),
                                    0,
                                )}
                            </h3>
                        </div>
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-700">
                            {(() => {
                                const tot = entries.reduce(
                                    (acc, curr) =>
                                        acc + (Number(curr.quantity) || 0),
                                    0,
                                );
                                const rec = entries.reduce(
                                    (acc, curr) =>
                                        acc +
                                        (Number(curr.receivedQuantity) || 0),
                                    0,
                                );
                                return tot > 0
                                    ? `${Math.round((rec / tot) * 100)}%`
                                    : "0%";
                            })()}
                        </span>
                    </button>

                    {/* Chưa nhận */}
                    <button
                        type="button"
                        onClick={() => setShowReceivedStatusModal("unreceived")}
                        className="bg-white p-3 rounded-lg border border-slate-200 flex items-center justify-between cursor-pointer hover:bg-slate-100 active:scale-[0.98] transition-all text-left outline-none"
                    >
                        <div className="space-y-0.5">
                            <p className="text-[9px] font-black text-rose-500 uppercase tracking-widest">
                                {t("Chưa nhận")}
                            </p>
                            <h3 className="text-lg font-black text-rose-600">
                                {(() => {
                                    const filtered = entries.filter((e) => {
                                        const codeLower = (
                                            e.moduleCode || ""
                                        ).toLowerCase();
                                        return (
                                            !codeLower.includes("len") &&
                                            !codeLower.includes("fil")
                                        );
                                    });
                                    const tot = filtered.reduce(
                                        (acc, curr) =>
                                            acc + (Number(curr.quantity) || 0),
                                        0,
                                    );
                                    const rec = filtered.reduce(
                                        (acc, curr) =>
                                            acc +
                                            (Number(curr.receivedQuantity) ||
                                                0),
                                        0,
                                    );
                                    return Math.max(0, tot - rec);
                                })()}
                            </h3>
                        </div>
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-lg bg-rose-100 text-rose-700">
                            {(() => {
                                const filtered = entries.filter((e) => {
                                    const codeLower = (
                                        e.moduleCode || ""
                                    ).toLowerCase();
                                    return (
                                        !codeLower.includes("len") &&
                                        !codeLower.includes("fil")
                                    );
                                });
                                const tot = filtered.reduce(
                                    (acc, curr) =>
                                        acc + (Number(curr.quantity) || 0),
                                    0,
                                );
                                const rec = filtered.reduce(
                                    (acc, curr) =>
                                        acc +
                                        (Number(curr.receivedQuantity) || 0),
                                    0,
                                );
                                const unrec = Math.max(0, tot - rec);
                                return tot > 0
                                    ? `${Math.round((unrec / tot) * 100)}%`
                                    : "0%";
                            })()}
                        </span>
                    </button>

                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:min-h-[320px] lg:h-[calc(100vh-214px)] lg:-mb-[26px]">
                    {/* Main Table Card */}
                    <div
                        id="module-section"
                        className={`${showCustomNamesModal && selectedModuleDetail ? 'lg:col-span-4' : 'lg:col-span-8'} bg-white rounded-lg shadow-none border border-slate-200 overflow-hidden transition-all lg:flex lg:flex-col lg:min-h-0`}
                    >
                        <div className="px-6 py-4 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <h3 className="text-sm font-black text-slate-700 uppercase tracking-widest flex items-center">
                                <TableIcon
                                    size={18}
                                    className="mr-3 text-indigo-600"
                                />
                                {t("Danh sách Module")}
                                {isSelectMode && (
                                    <span className="ml-2 text-orange-500">
                                        ({t("Đã chọn")}{" "}
                                        {selectedModuleIds.length})
                                    </span>
                                )}
                            </h3>
                            <div
                                className={`${showCustomNamesModal && selectedModuleDetail ? 'hidden' : 'flex'} flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2`}
                            >
                                    {/* Bộ lọc theo tên kiện */}
                                    <div className="flex items-center bg-slate-100 border border-slate-100 rounded-xl animate-fade-in px-2.5 py-1 h-8 w-full sm:w-auto">
                                        <FileSearch
                                            size={14}
                                            className="text-slate-400 mr-1.5 shrink-0"
                                        />
                                        <input
                                            type="text"
                                            placeholder={t("Tìm tên kiện")}
                                            value={moduleSearchQuery}
                                            onChange={(e) => setModuleSearchQuery(e.target.value)}
                                            className="text-[10px] font-black text-slate-600 bg-transparent outline-none uppercase tracking-widest w-full sm:w-[120px] placeholder:text-slate-300"
                                        />
                                        {moduleSearchQuery && (
                                            <button
                                                onClick={() => setModuleSearchQuery('')}
                                                className="ml-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                                            >
                                                <X size={12} />
                                            </button>
                                        )}
                                    </div>

                                    {/* Bộ lọc theo Cụm */}
                                    <div className="flex items-center bg-slate-100 border border-slate-100 rounded-xl animate-fade-in px-2.5 py-1 h-8 w-full sm:w-auto">
                                        <Boxes
                                            size={14}
                                            className="text-slate-400 mr-1.5 shrink-0"
                                        />
                                        <select
                                            value={clusterFilter || ""}
                                            onChange={(e) =>
                                                setClusterFilter(
                                                    e.target.value || null,
                                                )
                                            }
                                            className="text-[10px] font-black text-slate-600 bg-transparent outline-none uppercase tracking-widest cursor-pointer w-full sm:w-auto sm:max-w-[130px]"
                                        >
                                            <option value="">
                                                {t("Toàn bộ Cụm")}
                                            </option>
                                            {allClusters.map((cluster) => (
                                                <option
                                                    key={cluster}
                                                    value={cluster}
                                                >
                                                    {cluster}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    {/* Nút Ẩn/Hiện Cấu kiện con */}
                                    {moduleTab === "thung" && (
                                        <button
                                            onClick={() =>
                                                setShowChildren(!showChildren)
                                            }
                                            className={`flex items-center space-x-1.5 px-2.5 py-1 select-none border rounded-xl h-8 text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 cursor-pointer w-full sm:w-auto ${
                                                showChildren
                                                    ? "bg-indigo-100 border-indigo-100 text-indigo-600 hover:bg-indigo-100/50"
                                                    : "bg-amber-100 border-amber-100 text-amber-600 hover:bg-amber-100/50"
                                            }`}
                                            title={
                                                showChildren
                                                    ? t(
                                                          "Ẩn bớt các cấu kiện con",
                                                      )
                                                    : t(
                                                          "Hiện tất cả cấu kiện con",
                                                      )
                                            }
                                        >
                                            {showChildren ? (
                                                <Eye
                                                    size={14}
                                                    className="shrink-0 text-indigo-500"
                                                />
                                            ) : (
                                                <EyeOff
                                                    size={14}
                                                    className="shrink-0 text-amber-500"
                                                />
                                            )}
                                            <span>
                                                {showChildren
                                                    ? t("Cấu kiện con: Hiện")
                                                    : t("Cấu kiện con: Ẩn")}
                                            </span>
                                        </button>
                                    )}
                                {isAdmin && (
                                    <div
                                        className="relative"
                                        ref={moduleMenuRef}
                                    >
                                        <button
                                            onClick={() =>
                                                setShowModuleMenu(
                                                    !showModuleMenu,
                                                )
                                            }
                                            className="hidden sm:flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-all active:scale-95 cursor-pointer"
                                        >
                                            <MoreVertical size={16} />
                                        </button>
                                        {showModuleMenu && (
                                            <div className="absolute right-0 top-full mt-1 z-100 w-52 bg-white border border-slate-200 rounded-lg shadow-lg py-1 animate-fade-in">
                                                <button
                                                    onClick={() => {
                                                        setShowQuickMergeModal(
                                                            true,
                                                        );
                                                        setShowModuleMenu(
                                                            false,
                                                        );
                                                    }}
                                                    className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-indigo-600 hover:bg-slate-100 transition-colors cursor-pointer"
                                                >
                                                    <GitMerge
                                                        size={14}
                                                        className="shrink-0"
                                                    />
                                                    <span>
                                                        {t("Ghép Nhanh")}
                                                    </span>
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setIsSelectMode(
                                                            !isSelectMode,
                                                        );
                                                        setSelectedModuleIds(
                                                            [],
                                                        );
                                                        setShowModuleMenu(
                                                            false,
                                                        );
                                                    }}
                                                    className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold transition-colors cursor-pointer hover:bg-slate-100"
                                                >
                                                    <Trash2
                                                        size={14}
                                                        className={`shrink-0 ${
                                                            isSelectMode
                                                                ? "text-rose-500"
                                                                : "text-indigo-600"
                                                        }`}
                                                    />
                                                    <span
                                                        className={
                                                            isSelectMode
                                                                ? "text-rose-600"
                                                                : "text-slate-700"
                                                        }
                                                    >
                                                        {isSelectMode
                                                            ? t("Hủy chọn")
                                                            : t("Chọn xóa")}
                                                    </span>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Tab phân loại Module */}
                        <div className="flex border-b border-slate-200 bg-slate-100/50 overflow-x-auto scrollbar-hide">
                            {[
                                {
                                    key: "thung" as const,
                                    label: t("Thùng & Cấu kiện con"),
                                    count: thungCount,
                                },
                                {
                                    key: "ctht" as const,
                                    label: t("CTHT"),
                                    count: cthtCount,
                                },
                                {
                                    key: "da" as const,
                                    label: t("Đá"),
                                    count: daCount,
                                },
                                {
                                    key: "lenFiller" as const,
                                    label: t("Len, Filler, Filter"),
                                    count: lenFillerEntries.length,
                                },
                                {
                                    key: "phukien" as const,
                                    label: t("Vật tư BOM"),
                                    count: vatTuSummary.length,
                                },
                            ].map((tab) => (
                                <button
                                    key={tab.key}
                                    onClick={() => setModuleTab(tab.key)}
                                    className={`flex-none px-4 sm:px-6 py-3 text-[10px] font-black uppercase tracking-widest border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                                        moduleTab === tab.key
                                            ? "border-indigo-600 text-indigo-600 bg-white"
                                            : "border-transparent text-slate-500 hover:text-slate-800"
                                    }`}
                                >
                                    {tab.label} ({tab.count})
                                </button>
                            ))}
                        </div>

                        <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto custom-scrollbar">
                        {moduleTab === "phukien" ? (
                            <div className="p-4 space-y-4">
                                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 flex-wrap">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center">
                                        <Boxes
                                            size={14}
                                            className="mr-1.5 text-orange-500"
                                        />
                                        {t("Tổng hợp Vật tư BOM")} (
                                        {vatTuSummary.length})
                                    </p>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        {roles &&
                                            roles.some(
                                                (r) =>
                                                    r !== "viewer" &&
                                                    r !== "pending",
                                            ) && (
                                                <button
                                                    onClick={() =>
                                                        setShowExportProposalModal(
                                                            true,
                                                        )
                                                    }
                                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-100 hover:bg-orange-200 text-orange-600 rounded-lg border border-orange-200 transition-all text-[9px] font-black uppercase tracking-widest cursor-pointer shadow-sm"
                                                    title={t(
                                                        "Đề nghị xuất hàng phụ kiện",
                                                    )}
                                                >
                                                    <ClipboardCheck size={12} />
                                                    <span>
                                                        {t("Đề nghị xuất")}
                                                    </span>
                                                </button>
                                            )}
                                        {roles &&
                                            roles.some(
                                                (r) =>
                                                    r !== "viewer" &&
                                                    r !== "pending",
                                            ) && (
                                                <button
                                                    onClick={() =>
                                                        setShowSyncAccModal(true)
                                                    }
                                                    className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 transition-all flex items-center justify-center cursor-pointer shadow-sm"
                                                    title={t(
                                                        "Đồng bộ vật tư kho",
                                                    )}
                                                >
                                                    <RefreshCw size={14} />
                                                </button>
                                            )}
                                        {canAddVatTu && (
                                            <button
                                                onClick={() =>
                                                    setShowAddVatTuModal(true)
                                                }
                                                className="p-1.5 bg-orange-100 hover:bg-orange-200 text-orange-600 rounded-lg border border-orange-200 transition-all flex items-center justify-center cursor-pointer shadow-sm"
                                                title={t("Thêm vật tư mới")}
                                            >
                                                <Plus size={14} />
                                            </button>
                                        )}
                                        {isAdmin && (
                                            <button
                                                onClick={() =>
                                                    setShowAddAccModal(true)
                                                }
                                                className="p-1.5 bg-orange-100 hover:bg-orange-200 text-orange-600 rounded-lg border border-orange-200 transition-all flex items-center justify-center cursor-pointer shadow-sm"
                                                title={t("Thêm phụ kiện mới")}
                                            >
                                                <Package size={14} />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="overflow-x-auto scrollbar-hide">
                                    <table className="hidden md:table w-full text-left border-collapse table-fixed min-w-[600px]">
                                        <thead className="sticky top-0 z-10 bg-slate-100 text-slate-400 text-[10px] font-black uppercase tracking-[0.15em] border-b border-slate-200">
                                            <tr>
                                                <th className="pl-6 py-4 w-12 text-center">
                                                    #
                                                </th>
                                                <th className="py-4 pl-2">
                                                    {t("Tên vật tư")}
                                                </th>
                                                <th className="py-4 w-36 text-center">
                                                    {t("Trạng thái")}
                                                </th>
                                                <th className="py-4 w-32 text-center">
                                                    {t("Đã Xuất / Tổng")}
                                                </th>
                                                {canAddVatTu && (
                                                    <th className="py-4 w-24 text-center"></th>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {vatTuSummary.length > 0 ? (
                                                vatTuSummary.map(
                                                    (
                                                        [name, data]: [
                                                            string,
                                                            any,
                                                        ],
                                                        idx,
                                                    ) => {
                                                        const isComplete =
                                                            data.issued >=
                                                                data.total &&
                                                            data.total > 0;
                                                        const laPhuKien = (
                                                            data.sources as Set<string>
                                                        ).has("phukien");
                                                        const laVan =
                                                            (
                                                                data.sources as Set<string>
                                                            ).has("van") ||
                                                            (
                                                                data.sources as Set<string>
                                                            ).has("vanBom");
                                                        const nhanNguon = laPhuKien
                                                            ? laVan
                                                                ? "Phụ kiện · Ván"
                                                                : "Phụ kiện"
                                                            : laVan
                                                              ? "Ván"
                                                              : "";
                                                        return (
                                                            <tr
                                                                key={name}
                                                                className="hover:bg-slate-100 transition-colors group"
                                                            >
                                                                <td className="pl-6 py-4 text-[10px] font-black text-slate-300 text-center">
                                                                    {idx + 1}
                                                                </td>
                                                                <td className="py-4 pl-2">
                                                                    <div className="flex items-center gap-1.5 min-w-0">
                                                                        <span className="min-w-0 text-xs font-black text-slate-800 leading-tight truncate uppercase">
                                                                            {name}
                                                                        </span>
                                                                        {nhanNguon && (
                                                                            <span className="shrink-0 text-[8px] font-black px-1.5 py-0.5 rounded-lg border uppercase tracking-wider text-slate-600 bg-slate-100 border-slate-200">
                                                                                {nhanNguon}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className="flex items-center gap-1 mt-1 flex-wrap">
                                                                        {data.materialCodeHienThi && (
                                                                            <span className="text-[10px] font-medium text-indigo-700 bg-indigo-100 px-[5px] py-[1px] rounded-lg border border-indigo-200 uppercase">
                                                                                {data.materialCodeHienThi}
                                                                            </span>
                                                                        )}
                                                                        {data.materialName && (
                                                                            <span className="text-[10px] font-semibold text-slate-500 leading-tight break-words">
                                                                                {data.materialName}
                                                                                {data.materialUnit
                                                                                    ? ` (${data.materialUnit})`
                                                                                    : ""}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    <span
                                                                        className={`text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg border ${
                                                                            data.status ===
                                                                            "Đã xuất đủ"
                                                                                ? "text-emerald-600 bg-emerald-100 border-emerald-200"
                                                                                : data.status ===
                                                                                    "Chưa xuất kho"
                                                                                  ? "text-rose-600 bg-rose-100 border-rose-200"
                                                                                  : "text-slate-500 bg-slate-100 border-slate-200"
                                                                        }`}
                                                                    >
                                                                        {data.status ===
                                                                        "Chưa xuất kho"
                                                                            ? t(
                                                                                  "Chưa xuất kho",
                                                                              )
                                                                            : data.status}
                                                                    </span>
                                                                </td>
                                                                <td className="py-4 text-center">
                                                                    {editingVatTuName ===
                                                                    name ? (
                                                                        <div className="flex items-center justify-center gap-1">
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                autoFocus
                                                                                value={
                                                                                    editingVatTuQty
                                                                                }
                                                                                onChange={(
                                                                                    e,
                                                                                ) =>
                                                                                    setEditingVatTuQty(
                                                                                        Number(
                                                                                            e
                                                                                                .target
                                                                                                .value,
                                                                                        ),
                                                                                    )
                                                                                }
                                                                                onKeyDown={(
                                                                                    e,
                                                                                ) => {
                                                                                    if (
                                                                                        e.key ===
                                                                                        "Enter"
                                                                                    )
                                                                                        luuSoLuongVatTu(
                                                                                            name,
                                                                                        );
                                                                                    if (
                                                                                        e.key ===
                                                                                        "Escape"
                                                                                    )
                                                                                        setEditingVatTuName(
                                                                                            null,
                                                                                        );
                                                                                }}
                                                                                className="w-16 px-2 py-1 border border-indigo-300 rounded-lg text-[10px] font-black text-indigo-600 outline-none focus:border-indigo-600 font-mono"
                                                                            />
                                                                            <button
                                                                                onClick={() =>
                                                                                    luuSoLuongVatTu(
                                                                                        name,
                                                                                    )
                                                                                }
                                                                                disabled={
                                                                                    savingVatTuQty
                                                                                }
                                                                                className="p-1.5 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                                                                                title={t("Lưu")}
                                                                            >
                                                                                <Save
                                                                                    size={
                                                                                        13
                                                                                    }
                                                                                />
                                                                            </button>
                                                                            <button
                                                                                onClick={() =>
                                                                                    setEditingVatTuName(
                                                                                        null,
                                                                                    )
                                                                                }
                                                                                className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                                                                title={t("Huỷ")}
                                                                            >
                                                                                <X
                                                                                    size={
                                                                                        13
                                                                                    }
                                                                                />
                                                                            </button>
                                                                        </div>
                                                                    ) : (
                                                                        <span
                                                                            className={`text-[10px] font-black px-2 py-1 rounded-lg border leading-normal ${
                                                                                isComplete
                                                                                    ? "bg-blue-105 text-blue-600 border-blue-200"
                                                                                    : "bg-slate-100 text-slate-500 border-slate-200"
                                                                            }`}
                                                                        >
                                                                            {
                                                                                data.issued
                                                                            }{" "}
                                                                            /{" "}
                                                                            {
                                                                                data.total
                                                                            }
                                                                        </span>
                                                                    )}
                                                                </td>
                                                                {canAddVatTu && (
                                                                    <td className="py-4 text-center whitespace-nowrap">
                                                                        <div className="inline-flex items-center gap-1">
                                                                            {laVan && (
                                                                                <button
                                                                                    onClick={() => {
                                                                                        setEditingVatTuName(
                                                                                            name,
                                                                                        );
                                                                                        setEditingVatTuQty(
                                                                                            data.total,
                                                                                        );
                                                                                    }}
                                                                                    className="p-1.5 text-indigo-600 bg-indigo-100 hover:bg-indigo-200 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
                                                                                    title={`${t("Chỉnh")} ${name}`}
                                                                                >
                                                                                    <Pencil
                                                                                        size={
                                                                                            13
                                                                                        }
                                                                                    />
                                                                                </button>
                                                                            )}
                                                                            {laPhuKien &&
                                                                                !laVan && (
                                                                                    <button
                                                                                        onClick={() =>
                                                                                            setSelectedAccForUpdate(
                                                                                                {
                                                                                                    name,
                                                                                                    total: data.total,
                                                                                                    issued: data.issued,
                                                                                                    status: data.status,
                                                                                                },
                                                                                            )
                                                                                        }
                                                                                        className="p-1.5 text-indigo-600 bg-indigo-100 hover:bg-indigo-200 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
                                                                                        title={`${t("Chỉnh")} ${name}`}
                                                                                    >
                                                                                        <Pencil
                                                                                            size={
                                                                                                13
                                                                                            }
                                                                                        />
                                                                                    </button>
                                                                                )}
                                                                            {(laVan || laPhuKien) && (
                                                                                <button
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        xoaVatTuDuAn(
                                                                                            name,
                                                                                            laVan &&
                                                                                                laPhuKien
                                                                                                ? "both"
                                                                                                : laVan
                                                                                                  ? "van"
                                                                                                  : "phukien",
                                                                                        );
                                                                                    }}
                                                                                    className="p-1.5 text-rose-500 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                                                                                    title={`${t("Xóa vật tư")} ${name}`}
                                                                                >
                                                                                    <Trash2
                                                                                        size={
                                                                                            14
                                                                                        }
                                                                                    />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                )}
                                                            </tr>
                                                        );
                                                    },
                                                )
                                            ) : (
                                                <tr>
                                                    <td
                                                        colSpan={canAddVatTu ? 5 : 4}
                                                        className="px-6 py-12 text-center text-slate-400 text-xs uppercase tracking-widest font-black"
                                                    >
                                                        {t(
                                                            "Không có vật tư nào trong dự án",
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>

                                    {/* Mobile List View */}
                                    <div className="md:hidden divide-y divide-slate-100 space-y-2">
                                        {vatTuSummary.length > 0 ? (
                                            vatTuSummary.map(
                                                (
                                                    [name, data]: [
                                                        string,
                                                        any,
                                                    ],
                                                    idx,
                                                ) => {
                                                    const isComplete =
                                                        data.issued >=
                                                            data.total &&
                                                        data.total > 0;
                                                    return (
                                                        <div
                                                            key={name}
                                                            className="p-3 bg-slate-100/50 rounded-lg border border-slate-200/50 flex flex-col gap-2"
                                                        >
                                                            <div className="flex items-start justify-between gap-2">
                                                                <span className="text-xs font-black text-slate-800 uppercase break-all">
                                                                    {idx + 1}.{" "}
                                                                    {name}
                                                                </span>
                                                                <span
                                                                    className={`text-[10px] font-black px-2 py-0.5 rounded-lg border leading-normal shrink-0 ${
                                                                        isComplete
                                                                            ? "bg-blue-100 text-blue-600 border-blue-100"
                                                                            : "bg-slate-100 text-slate-500 border-slate-200"
                                                                    }`}
                                                                >
                                                                    {
                                                                        data.issued
                                                                    }
                                                                    /{data.total}
                                                                </span>
                                                            </div>
                                                            {data.materialCodeHienThi && (
                                                                <span className="text-[10px] font-medium text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-lg border border-indigo-200 self-start uppercase">
                                                                    {
                                                                        data.materialCodeHienThi
                                                                    }
                                                                </span>
                                                            )}
                                                            {data.materialName && (
                                                                <span className="text-[10px] font-semibold text-slate-500 leading-tight break-words">
                                                                    {data.materialName}
                                                                    {data.materialUnit
                                                                        ? ` (${data.materialUnit})`
                                                                        : ""}
                                                                </span>
                                                            )}
                                                            <div className="flex items-center justify-between border-t border-dashed border-slate-100 pt-2">
                                                                <span className="text-[8px] font-black text-slate-400 uppercase tracking-wider">
                                                                    {t(
                                                                        "Trạng thái",
                                                                    )}
                                                                </span>
                                                                <span
                                                                    className={`text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-lg border ${
                                                                        data.status ===
                                                                        "Đã xuất đủ"
                                                                            ? "text-emerald-600 bg-emerald-100 border-emerald-200"
                                                                            : data.status ===
                                                                                "Chưa xuất kho"
                                                                              ? "text-rose-500 bg-rose-100 border-rose-200"
                                                                              : "text-slate-500 bg-slate-100 border-slate-200"
                                                                    }`}
                                                                >
                                                                    {
                                                                        data.status
                                                                    }
                                                                </span>
                                                            </div>
                                                        </div>
                                                    );
                                                },
                                            )
                                        ) : (
                                            <p className="px-4 py-10 text-center text-slate-400 text-xs uppercase tracking-widest font-black">
                                                {t(
                                                    "Không có vật tư nào trong dự án",
                                                )}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ) : showCustomNamesModal && selectedModuleDetail ? (
                            /* Chế độ chỉnh sửa module: chỉ hiện cột Mã Module */
                            <div className="divide-y divide-slate-100">
                                {entries.map((entry, idx) => (
                                    <div
                                        key={`${entry.id}-${idx}`}
                                        onClick={() => handleRowClick(entry)}
                                        className={`px-4 py-2 cursor-pointer transition-colors hover:bg-slate-200 ${selectedModuleDetail?.id === entry.id ? "bg-indigo-100 border-l-2 border-l-indigo-500" : ""}`}
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-[9px] font-black text-slate-400 uppercase truncate w-16 shrink-0">
                                                {entry.cluster || "—"}
                                            </span>
                                            <span
                                                className={`text-sm font-black text-slate-900 uppercase tracking-tight truncate flex-1 ${(entry as any).isChild ? "text-[13px] text-slate-500 font-medium ml-3" : ""}`}
                                                title={entry.displayName ? entry.moduleCode : undefined}
                                            >
                                                {
                                                    entry.displayName ||
                                                        entry.moduleCode
                                                }
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="overflow-x-auto scrollbar-hide">
                                {/* Desktop Table View */}
                                <table className="hidden md:table w-full text-left border-collapse table-auto min-w-[500px] [&_th]:px-4 [&_td]:px-4">
                                    <thead className="sticky top-0 z-10 bg-slate-100 text-slate-400 text-[10px] font-black uppercase tracking-[0.15em] border-b border-slate-200">
                                        <tr>
                                            {isSelectMode && (
                                                <th className="w-12 py-4 text-center"></th>
                                            )}
                                            <th className="w-12 pl-4 py-4 text-center">
                                                #
                                            </th>
                                            <th className="w-[1%] pl-4 py-4 whitespace-nowrap">
                                                {t("Cụm")}
                                            </th>
                                            <th className="pl-4 py-4">
                                                Mã Module
                                            </th>
                                            <th className="w-24 py-4 text-center">
                                                {t("Nhận X2")}
                                            </th>
                                            <th className="w-20 py-4 text-center">
                                                {t("SL")}
                                            </th>
                                            <th className="py-4 w-32 text-center">
                                                {t("QC Pass")}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {entries.map((entry, idx) => {
                                            const isSelected =
                                                selectedModuleIds.includes(
                                                    entry.id,
                                                );
                                            const lastStatus = entry.status
                                                ? entry.status
                                                      .split(" - ")
                                                      .pop() || ""
                                                : "";

                                            const entryType =
                                                getEntryType(entry);
                                            const isChild = (entry as any)
                                                .isChild;

                                            return (
                                                <tr
                                                    key={`${entry.id}-${idx}`}
                                                    className={`hover:bg-slate-200 transition-colors cursor-pointer group ${
                                                        isChild
                                                            ? "bg-slate-100/10"
                                                            : ""
                                                    } ${isSelected ? "bg-indigo-100/30" : ""} ${selectedModuleDetail?.id === entry.id ? "bg-indigo-100 border-l-2 border-l-indigo-500" : ""}`}
                                                    onClick={() =>
                                                        handleRowClick(entry)
                                                    }
                                                >
                                                    {isSelectMode && (
                                                        <td className="py-2 text-center">
                                                            <div
                                                                className={`w-5 h-5 mx-auto rounded-lg border flex items-center justify-center transition-all ${isSelected ? "bg-indigo-600 border-indigo-600" : "border-slate-200 bg-white"}`}
                                                            >
                                                                {isSelected && (
                                                                    <Check
                                                                        size={
                                                                            12
                                                                        }
                                                                        className="text-white"
                                                                    />
                                                                )}
                                                            </div>
                                                        </td>
                                                    )}
                                                    <td className="pl-4 py-1 text-[10px] font-black text-slate-300 text-center">
                                                        {idx + 1}
                                                    </td>
                                                    <td className="pl-4 py-1">
                                                        <span className="text-[10px] text-slate-400 font-black uppercase whitespace-nowrap block">
                                                            {entry.cluster ||
                                                                "—"}
                                                        </span>
                                                    </td>
                                                    <td className="pl-4 py-1 w-full max-w-0">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            {isChild && (
                                                                <span className="text-slate-300 font-mono select-none text-[11px] ml-3 shrink-0">
                                                                    └──
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`text-sm font-black text-slate-900 uppercase tracking-tight truncate ${isChild ? "text-[13px] text-slate-500 font-medium" : ""}`}
                                                                title={
                                                                    entry.displayName
                                                                        ? entry.moduleCode
                                                                        : undefined
                                                                }
                                                            >
                                                                {" "}
                                                                {
                                                                    entry.displayName ||
                                                                        entry.moduleCode
                                                                }{" "}
                                                            </span>
                                                            <span
                                                                className={`text-[7px] font-black px-1.5 py-0.5 rounded-lg border whitespace-nowrap uppercase tracking-widest ${
                                                                    entryType ===
                                                                        "Thùng" ||
                                                                    entryType ===
                                                                        "Đợt di động"
                                                                        ? "bg-indigo-100/50 text-indigo-600 border-indigo-100"
                                                                        : "bg-amber-100/50 text-amber-600 border-amber-100"
                                                                }`}
                                                            >
                                                                {entryType}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="py-1 text-center">
                                                        {(() => {
                                                            const recQty =
                                                                entry.receivedQuantity ||
                                                                0;
                                                            const totQty =
                                                                entry.quantity ||
                                                                0;
                                                            let iconColor =
                                                                "text-slate-300";
                                                            let iconTitle =
                                                                t("Chưa nhận");

                                                            if (
                                                                recQty > 0 &&
                                                                recQty < totQty
                                                            ) {
                                                                iconColor =
                                                                    "text-amber-500";
                                                                iconTitle =
                                                                    t(
                                                                        "Đang nhận chưa đủ",
                                                                    );
                                                            } else if (
                                                                recQty >=
                                                                    totQty &&
                                                                totQty > 0
                                                            ) {
                                                                iconColor =
                                                                    "text-emerald-500";
                                                                iconTitle =
                                                                    t(
                                                                        "Đã nhận đủ",
                                                                    );
                                                            }
                                                            return (
                                                                <div
                                                                    className="flex items-center justify-center"
                                                                    title={`${iconTitle}: ${recQty}/${totQty}`}
                                                                >
                                                                    <CheckCircle
                                                                        size={
                                                                            18
                                                                        }
                                                                        className={`${iconColor}`}
                                                                    />
                                                                </div>
                                                            );
                                                        })()}
                                                    </td>
                                                    <td className="py-1 text-center text-sm font-black text-slate-900">
                                                        {(entry.receivedQuantity ||
                                                            0) < entry.quantity
                                                            ? `${entry.receivedQuantity || 0}/${entry.quantity}`
                                                            : entry.quantity}
                                                    </td>
                                                    <td className="py-1">
                                                        <div className="flex items-center justify-center gap-1 opacity-[0.95]">
                                                            {[
                                                                {
                                                                    id: "white",
                                                                    label: "T",
                                                                    stage: "white",
                                                                },
                                                                {
                                                                    id: "paint",
                                                                    label: "S",
                                                                    stage: "paint",
                                                                },
                                                                {
                                                                    id: "finish",
                                                                    label: "H",
                                                                    stage: "finish",
                                                                },
                                                                {
                                                                    id: "pack",
                                                                    label: "Đ",
                                                                    stage: "pack",
                                                                },
                                                            ].filter((s) => apDungCongDoan(entry, s.stage)).map((s, idx) => {
                                                                const qcData =
                                                                    getModuleQcAggregate(
                                                                        entry,
                                                                        s.stage as any,
                                                                    );
                                                                const inTicket =
                                                                    isModuleInTicket(
                                                                        entry.id,
                                                                        entry.moduleCode,
                                                                        s.stage,
                                                                    );
                                                                const effectiveStatus =
                                                                    qcData?.status ||
                                                                    (inTicket
                                                                        ? "pending"
                                                                        : "none");
                                                                return (
                                                                    <div
                                                                        key={
                                                                            idx
                                                                        }
                                                                        className={`w-6 h-6 rounded-lg flex items-center justify-center border transition-all ${
                                                                            effectiveStatus ===
                                                                            "pass"
                                                                                ? "bg-emerald-500 border-emerald-600 text-white shadow-lg shadow-emerald-500/20"
                                                                                : effectiveStatus ===
                                                                                    "pending"
                                                                                  ? "bg-amber-500 border-amber-600 text-white shadow-lg shadow-amber-500/20"
                                                                                  : effectiveStatus ===
                                                                                      "fail"
                                                                                    ? "bg-red-500 border-red-600 text-white shadow-lg shadow-red-500/20"
                                                                                    : "bg-slate-100 border-slate-100 text-slate-300 font-bold"
                                                                        }`}
                                                                        title={`QC ${s.label}`}
                                                                    >
                                                                        <span className="text-[10px] font-black leading-none">
                                                                            {
                                                                                s.label
                                                                            }
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>

                                {/* Mobile Card View */}
                                <div className="md:hidden divide-y divide-slate-100">
                                    {entries.map((entry, idx) => {
                                        const isSelected =
                                            selectedModuleIds.includes(
                                                entry.id,
                                            );
                                        const lastStatus = entry.status
                                            ? entry.status.split(" - ").pop() ||
                                              ""
                                            : "";

                                        const entryType = getEntryType(entry);
                                        const isChild = (entry as any).isChild;

                                        return (
                                            <div
                                                key={`${entry.id}-${idx}`}
                                                onClick={() =>
                                                    handleRowClick(entry)
                                                }
                                                className={`p-2.5 flex items-center justify-between gap-2 transition-colors active:bg-slate-100 ${
                                                    isChild
                                                        ? "pl-6 bg-slate-100/10"
                                                        : ""
                                                } ${isSelected ? "bg-indigo-100/50" : ""}`}
                                            >
                                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                                    {isChild && (
                                                        <span className="text-slate-300 font-mono select-none text-xs shrink-0">
                                                            └─
                                                        </span>
                                                    )}
                                                    <span
                                                        className={`text-[8px] font-black px-1.5 py-0.2 rounded-lg border uppercase tracking-widest leading-normal shrink-0 ${
                                                            entryType ===
                                                                "Thùng" ||
                                                            entryType ===
                                                                "Đợt di động"
                                                                ? "bg-indigo-100 text-indigo-600 border-indigo-100"
                                                                : "bg-amber-100 text-amber-600 border-amber-100"
                                                        }`}
                                                    >
                                                        {entryType === "Thùng"
                                                            ? "T"
                                                            : entryType ===
                                                                "Đợt di động"
                                                              ? "Đ"
                                                              : entryType ===
                                                                  "Cánh"
                                                                ? "C"
                                                                : entryType ===
                                                                    "Mặt HK"
                                                                  ? "M"
                                                                  : "K"}
                                                    </span>
                                                    {entry.cluster && (
                                                        <span
                                                            className="text-[7px] font-black px-1.5 py-0.5 rounded-lg bg-slate-100 text-slate-500 uppercase tracking-wider shrink-0 max-w-[64px] truncate border border-slate-200/60 leading-normal"
                                                            title={entry.cluster}
                                                        >
                                                            {entry.cluster}
                                                        </span>
                                                    )}
                                                    <span
                                                        className={`text-[12px] font-black text-slate-900 uppercase truncate ${isChild ? "font-medium text-slate-500" : ""}`}
                                                        title={entry.displayName ? entry.moduleCode : undefined}
                                                    >
                                                        {entry.displayName || entry.moduleCode}
                                                    </span>
                                                    {(() => {
                                                        const recQty =
                                                            entry.receivedQuantity ||
                                                            0;
                                                        const totQty =
                                                            entry.quantity || 0;
                                                        let iconColor =
                                                            "text-slate-300";
                                                        if (
                                                            recQty > 0 &&
                                                            recQty < totQty
                                                        ) {
                                                            iconColor =
                                                                "text-amber-500";
                                                        } else if (
                                                            recQty >= totQty &&
                                                            totQty > 0
                                                        ) {
                                                            iconColor =
                                                                "text-emerald-500";
                                                        }
                                                        return (
                                                            <CheckCircle
                                                                size={13}
                                                                className={`${iconColor} shrink-0`}
                                                            />
                                                        );
                                                    })()}
                                                </div>

                                                <div className="flex items-center gap-2 shrink-0">
                                                    {/* Thông tin phụ gom lại phía sau một hàng dọc/ngang cực nhỏ gọn */}
                                                    <span className="text-[11px] font-black text-slate-600 shrink-0">
                                                        {(entry.receivedQuantity ||
                                                            0) < entry.quantity
                                                            ? `x${entry.receivedQuantity || 0}/${entry.quantity}`
                                                            : `x${entry.quantity}`}
                                                    </span>

                                                    <span className="flex items-center gap-0.5 shrink-0">
                                                        {[
                                                            {
                                                                id: "white",
                                                                label: "T",
                                                                stage: "white",
                                                            },
                                                            {
                                                                id: "paint",
                                                                label: "S",
                                                                stage: "paint",
                                                            },
                                                            {
                                                                id: "finish",
                                                                label: "H",
                                                                stage: "finish",
                                                            },
                                                            {
                                                                id: "pack",
                                                                label: "Đ",
                                                                stage: "pack",
                                                            },
                                                        ].filter((s) => apDungCongDoan(entry, s.stage)).map((s, idx) => {
                                                            const qcData =
                                                                getModuleQcAggregate(
                                                                    entry,
                                                                    s.stage as any,
                                                                );
                                                            const inTicket =
                                                                isModuleInTicket(
                                                                    entry.id,
                                                                    entry.moduleCode,
                                                                    s.stage,
                                                                );
                                                            const effectiveStatus =
                                                                qcData?.status ||
                                                                (inTicket
                                                                    ? "pending"
                                                                    : "none");
                                                            return (
                                                                <span
                                                                    key={idx}
                                                                    className={`w-3 h-3 rounded-full flex items-center justify-center border transition-all ${
                                                                        effectiveStatus ===
                                                                        "pass"
                                                                            ? "bg-emerald-500 border-emerald-600 shadow-lg shadow-emerald-500/20"
                                                                            : effectiveStatus ===
                                                                                "pending"
                                                                              ? "bg-amber-500 border-amber-600 shadow-lg shadow-amber-500/20"
                                                                              : effectiveStatus ===
                                                                                  "fail"
                                                                                ? "bg-red-500 border-red-700 shadow-lg shadow-red-500/20"
                                                                                : "bg-slate-100 border-slate-100 text-slate-300 font-bold"
                                                                    }`}
                                                                ></span>
                                                            );
                                                        })}
                                                    </span>
                                                    <ChevronRight
                                                        size={14}
                                                        className="text-slate-300 shrink-0"
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                        </div>
                    </div>

                    {/* RIGHT COLUMN: Chi tiết cấu kiện (always) + Accessories */}
                    <div className="space-y-4 lg:col-span-4 lg:min-h-0 lg:h-full lg:overflow-y-auto custom-scrollbar transition-all">
                    
                        {/* Chi tiết cấu kiện - always visible */}
                        <div className="bg-white rounded-lg shadow-none border border-slate-200">
                            <div className="px-4 py-3 bg-indigo-600 text-white flex items-center justify-between">
                                <h3 className="text-[10px] font-black uppercase tracking-widest flex items-center gap-2">
                                    <Cuboid size={14} />
                                    {t("Chi tiết cấu kiện")}
                                </h3>
                                {selectedModuleDetail && (
                                    <>
                                    {(isAdmin || hasRole("mod_thongke")) && (
                                        <button
                                            onClick={() => setShowCustomNamesModal(true)}
                                            className="p-1 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                                            title={t("Chỉnh tên hiển thị & tên object 3D")}
                                        >
                                            <Pencil size={14} />
                                        </button>
                                    )}
                                    <button
                                        onClick={() => setShowModuleRawData(true)}
                                        className="p-1 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                                        title={t("Xem Raw Data")}
                                    >
                                        <Code size={14} />
                                    </button>
                                    <button
                                        onClick={() =>
                                            setSelectedModuleDetail(null)
                                        }
                                        className="p-1 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                                    >
                                        <X size={14} />
                                    </button>
                                    </>
                                )}
                            </div>

                            {selectedModuleDetail && (
                                <div className="px-4 pt-3">
                                    <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
                                        {([
                                            { id: "model" as const, label: t("Mô hình 3D"), icon: <Cuboid size={11} /> },
                                            { id: "photos" as const, label: t("Ảnh"), icon: <ImageIcon size={11} /> },
                                            { id: "materials" as const, label: t("Vật tư"), icon: <Package size={11} /> },
                                        ]).map((tab) => (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setDetailTab(tab.id)}
                                                className={`flex-1 flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[9px] font-black uppercase tracking-wide transition-colors cursor-pointer ${detailTab === tab.id ? "bg-indigo-600 text-white" : "text-slate-500 hover:bg-slate-200"}`}
                                            >
                                                {tab.icon}
                                                <span className="truncate">{tab.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {selectedModuleDetail ? (
                                <>
                                    <div>
                                    {(() => {
                                        if (detailTab !== "model") return null;
                                        // ẩn 3D view khi modal mở để tránh WebGL Context Lost
                                        if (showNativeViewer) return null;
                                        // Toàn bộ file 3D của dự án: chọn đúng file chứa cấu kiện
                                        const ds3D = dsFile3D(selectedModuleDetail).length
                                            ? dsFile3D(selectedModuleDetail)
                                            : dsFile3D(
                                                projectEntries.find(
                                                    (p) => p.projectCode === selectedModuleDetail.projectCode,
                                                ),
                                            );
                                        if (!ds3D.length) return null;
                                        const tenCauKien =
                                            selectedModuleDetail.objectName ||
                                            selectedModuleDetail.moduleCode;
                                        return (
                                            <div className="p-4 border-b border-slate-200">
                                                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">
                                                    {t(
                                                        "Mô hình 3D (CAD ISO View)",
                                                    )}
                                                </p>
                                                <div className="rounded-lg overflow-hidden border border-slate-200/60">
                                                     <MoHinhCauKien3D
                                                         key={selectedModuleDetail.id}
                                                         urls={ds3D}
                                                         tenTim={tenTimCauKien(selectedModuleDetail)}
                                                         tenHienThi={tenCauKien}
                                                         moduleName={tenCauKien}
                                                         cameraAngle={
                                                             selectedModuleDetail.cameraAngle
                                                         }
                                                         stateOverrides={
                                                             selectedModuleDetail.objectStateOverrides
                                                         }
                                                         onMatchLog={setDetailMatchLogs}
                                                         customFadedKeys={
                                                             (selectedModuleDetail.objectClusterName || '')
                                                                 .split(/[\n,]/)
                                                                 .map((s: string) => s.trim())
                                                                 .filter(Boolean)
                                                         }
                                                         customClearKeys={
                                                             (selectedModuleDetail.objectName || '')
                                                                 .split(/[\n,]/)
                                                                 .map((s: string) => s.trim())
                                                                 .filter(Boolean)
                                                         }
                                                         clearKeyExcludes={
                                                             (selectedModuleDetail.clearKeyExcludes || '')
                                                                 .split(/[\n,]/)
                                                                 .map((s: string) => s.trim())
                                                                 .filter(Boolean)
                                                         }
                                                         fadedKeyExcludes={
                                                             (selectedModuleDetail.fadedKeyExcludes || '')
                                                                 .split(/[\n,]/)
                                                                 .map((s: string) => s.trim())
                                                                 .filter(Boolean)
                                                         }
                                                     />
                                                </div>
                                            </div>
                                        );
                                    })()}

                                    <div className="px-4 py-3 space-y-2">
                                        {detailTab === "model" && (<>
                                        <div className="flex items-center gap-2 px-2 py-1.5 bg-slate-100 rounded-lg">
                                            <span className="text-[7px] font-black text-slate-400 uppercase tracking-widest shrink-0">
                                                {t("Mã")}
                                            </span>
                                            <span className="text-[11px] font-black text-slate-900 font-mono break-all uppercase">
                                                {
                                                    selectedModuleDetail.moduleCode
                                                }
                                            </span>
                                        </div>
                                        {(() => {
                                            const _s = selectedModuleDetail;
                                            const field = (
                                                label: string,
                                                value: React.ReactNode,
                                                cls?: string,
                                            ) => (
                                                <span
                                                    className="truncate"
                                                    title={String(value)}
                                                >
                                                    <span className="text-[7px] font-black text-slate-400 uppercase tracking-widest">
                                                        {label}
                                                    </span>
                                                    <span
                                                        className={`text-[10px] font-black ml-1 ${cls || "text-slate-800"}`}
                                                    >
                                                        {value}
                                                    </span>
                                                </span>
                                            );
                                            return (
                                                <>
                                                    <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                                                        <div className="bg-slate-100 rounded-lg px-2 py-1.5">
                                                            {field(
                                                                t("Cụm"),
                                                                _s.cluster ||
                                                                    "—",
                                                            )}
                                                        </div>
                                                        <div className="bg-slate-100 rounded-lg px-2 py-1.5">
                                                            {field(
                                                                t("Loại"),
                                                                getEntryType(
                                                                    _s,
                                                                ),
                                                            )}
                                                        </div>
                                                        <div className="bg-slate-100 rounded-lg px-2 py-1.5">
                                                            {field(
                                                                t("SL"),
                                                                _s.quantity ||
                                                                    1,
                                                            )}
                                                        </div>
                                                        <div className="bg-slate-100 rounded-lg px-2 py-1.5">
                                                            {field(
                                                                t("Nhận"),
                                                                <span
                                                                    className={
                                                                        (_s.receivedQuantity ||
                                                                            0) >=
                                                                        (_s.quantity ||
                                                                            0)
                                                                            ? "text-emerald-600"
                                                                            : "text-rose-500"
                                                                    }
                                                                >
                                                                    {_s.receivedQuantity ||
                                                                        0}
                                                                    /
                                                                    {_s.quantity ||
                                                                        1}
                                                                </span>,
                                                            )}
                                                        </div>
                                                        {_s.width !== 0 && _s.depth !== 0 && _s.height !== 0 && _s.pWidth !== 0 && _s.pDepth !== 0 && _s.pHeight !== 0 && (
                                                        <div className="bg-slate-100 rounded-lg px-2 py-1.5 col-span-2">
                                                            {field(
                                                                t("D×R×C"),
                                                                `${_s.pWidth ?? _s.width ?? 0}×${_s.pDepth ?? _s.depth ?? 0}×${_s.pHeight ?? _s.height ?? 0}`,
                                                                "text-slate-700 font-mono",
                                                            )}
                                                        </div>
                                                        )}
                                                        {_s.material && (
                                                            <div className="bg-slate-100 rounded-lg px-2 py-1.5 col-span-3">
                                                                {field(
                                                                    t(
                                                                        "Vật liệu",
                                                                    ),
                                                                    _s.material,
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </>
                                            );
                                        })()}
                                        </>)}

                                        {detailTab === "photos" && (() => {
                                            const _s = selectedModuleDetail;
                                            const instances = getModuleInstances(_s);
                                            const allPhotos: { url: string; label: string; instIdx: number }[] = [];
                                            const seenUrls = new Set<string>();
                                            const addPhoto = (url: string, label: string, instIdx: number) => {
                                                if (url && !seenUrls.has(url)) {
                                                    seenUrls.add(url);
                                                    allPhotos.push({ url, label, instIdx });
                                                }
                                            };

                                            // QC photos from each instance
                                            const qcStages = [
                                                { field: "qcWhite", short: t("Trắng") },
                                                { field: "qcPaint", short: t("Sơn") },
                                                { field: "qcFinish", short: "HT" },
                                                { field: "qcPack", short: t("Gói") },
                                            ];
                                            instances.forEach((inst) => {
                                                const idx = (inst as any).instanceIndex || 0;
                                                qcStages.forEach(({ field, short }) => {
                                                    const qcData = (inst as any)[field];
                                                    if (qcData && qcData.status !== "fail" && qcData.photos?.length) {
                                                        qcData.photos.forEach((p: string) => addPhoto(p, `#${idx} - QC ${short}`, idx));
                                                    }
                                                });
                                            });

                                            // Module-level QC photos fallback
                                            if (allPhotos.filter(p => p.label.startsWith("QC")).length === 0) {
                                                qcStages.forEach(({ field, short }) => {
                                                    const data = getModuleQcAggregate(_s, field.replace("qc", "").toLowerCase() as any);
                                                    if (data && data.status !== "fail" && data.photos?.length) {
                                                        data.photos.forEach((p) => addPhoto(p, `QC ${short}`, 0));
                                                    }
                                                });
                                            }

                                            // Packing photos
                                            if (detailPackingPhotos.length) {
                                                detailPackingPhotos.forEach((p) => {
                                                    const idx = p.instanceIndex ?? 0;
                                                    addPhoto(p.url, `#${idx} - Đóng gói`, idx);
                                                });
                                            }

                                            if (!allPhotos.length) {
                                                return (
                                                    <p className="pt-2 border-t border-slate-200 text-[10px] font-bold text-slate-400">
                                                        {t("Chưa có ảnh")}
                                                    </p>
                                                );
                                            }
                                            // Chế độ chỉnh sửa module: ẩn phần ảnh
                                            if (showCustomNamesModal && selectedModuleDetail) return null;
                                            const urls = allPhotos.map((p) => p.url);
                                            return (
                                                <div className="pt-2 border-t border-slate-200">
                                                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center">
                                                        <ImageIcon
                                                            size={10}
                                                            className="mr-1"
                                                        />{" "}
                                                        {t("Ảnh")} (
                                                        {allPhotos.length})
                                                    </p>
                                                    <div className="grid grid-cols-5 gap-1.5">
                                                        {allPhotos.map(
                                                            (img, i) => (
                                                                <button
                                                                    key={i}
                                                                    type="button"
                                                                    className="relative rounded-lg overflow-hidden border border-slate-200 focus:outline-none block w-full cursor-pointer"
                                                                    onClick={() => {
                                                                        setLightboxImages(
                                                                            urls,
                                                                        );
                                                                        setLightboxStartIndex(
                                                                            i,
                                                                        );
                                                                        (
                                                                            document.getElementById(
                                                                                "photo-dialog",
                                                                            ) as HTMLDialogElement
                                                                        )?.showModal();
                                                                    }}
                                                                >
                                                                    <img
                                                                        src={
                                                                            img.url
                                                                        }
                                                                        alt={
                                                                            img.label
                                                                        }
                                                                        className="w-full h-20 object-cover"
                                                                        loading="lazy"
                                                                        onError={(
                                                                            e,
                                                                        ) => {
                                                                            (
                                                                                e.target as HTMLImageElement
                                                                            ).style.display =
                                                                                "none";
                                                                        }}
                                                                    />
                                                                    <span className="absolute bottom-0 left-0 right-0 text-[7px] font-bold text-white bg-black/60 text-center py-0.5 uppercase">
                                                                        {
                                                                            img.label
                                                                        }
                                                                    </span>
                                                                </button>
                                                            ),
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                        {detailTab === "model" && (<>
                                        {/* Phiếu đóng gói & phiếu lên hàng của cấu kiện đang xem — mỗi kiện 2 cột */}
                                        {detailPackingInfo.length > 0 && (
                                            <div className="pt-2 border-t border-slate-200">
                                                <PackingLoadingLinks infos={detailPackingInfo} compact />
                                            </div>
                                        )}

                                        {(() => {
                                            const _s = selectedModuleDetail;
                                            const instances =
                                                getModuleInstances(_s);
                                            if (instances.length === 0)
                                                return null;
                                            // Chế độ chỉnh sửa module: ẩn QC từng kiện
                                            if (
                                                showCustomNamesModal &&
                                                selectedModuleDetail
                                            )
                                                return null;
                                            const stageFields = [
                                                {
                                                    field: "qcWhite",
                                                    short: "T",
                                                },
                                                {
                                                    field: "qcPaint",
                                                    short: "S",
                                                },
                                                {
                                                    field: "qcFinish",
                                                    short: "H",
                                                },
                                                { field: "qcPack", short: "Đ" },
                                            ].filter((s) => apDungCongDoan(_s, s.field));
                                            return (
                                                <div className="pt-2 border-t border-slate-200">
                                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                                                        {t("QC từng kiện")} (
                                                        {instances.length})
                                                    </p>
                                                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                                                        <table className="w-full text-center min-w-[280px]">
                                                            <thead>
                                                                <tr className="bg-slate-100 border-b border-slate-200">
                                                                    <th className="px-1.5 py-1 text-[10px] font-black text-slate-500 uppercase tracking-wider text-left">
                                                                        {t(
                                                                            "Kiện",
                                                                        )}
                                                                    </th>
                                                                    {stageFields.map(
                                                                        (s) => (
                                                                            <th
                                                                                key={
                                                                                    s.field
                                                                                }
                                                                                className="px-1.5 py-1 text-[10px] font-black text-slate-500 uppercase tracking-wider"
                                                                            >
                                                                                {
                                                                                    s.short
                                                                                }
                                                                            </th>
                                                                        ),
                                                                    )}
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100">
                                                                {instances.map(
                                                                    (inst) => {
                                                                        const recQty =
                                                                            _s.receivedQuantity ||
                                                                            0;
                                                                        const isDelivered =
                                                                            recQty >=
                                                                            (inst.instanceIndex ||
                                                                                0);
                                                                        return (
                                                                            <tr
                                                                                key={
                                                                                    inst.instanceIndex
                                                                                }
                                                                                className={`${isDelivered ? "bg-emerald-100/30" : "bg-white"} hover:bg-indigo-100/30 transition-colors`}
                                                                            >
                                                                                <td className="px-1.5 py-1 text-left">
                                                                                    <span className="text-[9px] font-black text-slate-700">
                                                                                        #
                                                                                        {
                                                                                            inst.instanceIndex
                                                                                        }
                                                                                    </span>
                                                                                    <span
                                                                                        className={`ml-1 text-[6px] font-bold px-1 py-0.5 rounded-lg ${isDelivered ? "bg-emerald-100 text-emerald-600" : "bg-slate-100 text-slate-400"}`}
                                                                                    >
                                                                                        {isDelivered
                                                                                            ? t(
                                                                                                  "Đã nhận",
                                                                                              )
                                                                                            : t(
                                                                                                  "Chưa nhận",
                                                                                              )}
                                                                                    </span>
                                                                                </td>
                                                                                {stageFields.map(
                                                                                    (
                                                                                        s,
                                                                                    ) => {
                                                                                        const qcData =
                                                                                            (
                                                                                                inst as any
                                                                                            )[
                                                                                                s
                                                                                                    .field
                                                                                            ];
                                                                                        const status =
                                                                                            qcData?.status ||
                                                                                            "none";
                                                                                        const bg =
                                                                                            status ===
                                                                                            "pass"
                                                                                                ? "bg-emerald-100 text-emerald-700"
                                                                                                : status ===
                                                                                                    "fail"
                                                                                                  ? "bg-rose-100 text-rose-700"
                                                                                                  : status ===
                                                                                                      "pending"
                                                                                                    ? "bg-amber-100 text-amber-700"
                                                                                                    : "bg-slate-100 text-slate-400";
                                                                                        const label =
                                                                                            status ===
                                                                                            "pass"
                                                                                                ? "✓"
                                                                                                : status ===
                                                                                                    "fail"
                                                                                                  ? "✗"
                                                                                                  : status ===
                                                                                                      "pending"
                                                                                                    ? "…"
                                                                                                    : "—";
                                                                                        return (
                                                                                            <td
                                                                                                key={
                                                                                                    s.field
                                                                                                }
                                                                                                className="px-1.5 py-1"
                                                                                            >
                                                                                                <span
                                                                                                    className={`inline-flex items-center justify-center w-5 h-5 rounded text-[8px] font-black ${bg}`}
                                                                                                    title={
                                                                                                        qcData?.by
                                                                                                            ? `${status.toUpperCase()} by ${qcData.by}`
                                                                                                            : status
                                                                                                    }
                                                                                                >
                                                                                                    {
                                                                                                        label
                                                                                                    }
                                                                                                </span>
                                                                                            </td>
                                                                                        );
                                                                                    },
                                                                                )}
                                                                            </tr>
                                                                        );
                                                                    },
                                                                )}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                        </>)}

                                        {detailTab === "materials" && !(selectedModuleDetail.accessories && selectedModuleDetail.accessories.length > 0) && (
                                            <p className="pt-2 border-t border-slate-200 text-[10px] font-bold text-slate-400">
                                                {t("Chưa có vật tư")}
                                            </p>
                                        )}
                                        {detailTab === "materials" && !(showCustomNamesModal && selectedModuleDetail) &&
                                            selectedModuleDetail.accessories &&
                                            selectedModuleDetail.accessories
                                                .length > 0 && (
                                                <div className="pt-2 border-t border-slate-200">
                                                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center">
                                                        <Package
                                                            size={10}
                                                            className="mr-1"
                                                        />{" "}
                                                        {t("Vật tư phụ")} (
                                                        {
                                                            selectedModuleDetail
                                                                .accessories
                                                                .length
                                                        }
                                                        )
                                                    </p>
                                                    <div className="space-y-1 max-h-[160px] overflow-y-auto pr-1 custom-scrollbar">
                                                        {selectedModuleDetail.accessories.map(
                                                            (
                                                                acc: any,
                                                                i: number,
                                                            ) => (
                                                                <div
                                                                    key={i}
                                                                    className="flex items-center justify-between px-2 py-1 bg-slate-100 rounded-lg"
                                                                >
                                                                    <span
                                                                        className="text-[10px] font-bold text-slate-700 truncate max-w-[140px]"
                                                                        title={
                                                                            acc.name
                                                                        }
                                                                    >
                                                                        {
                                                                            acc.name
                                                                        }
                                                                    </span>
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="text-[10px] font-mono font-black text-indigo-600">
                                                                            {
                                                                                acc.quantity
                                                                            }
                                                                        </span>
                                                                        {acc.issuedQuantity >
                                                                            0 && (
                                                                            <span className="text-[8px] font-bold text-emerald-500">
                                                                                ✓{" "}
                                                                                {
                                                                                    acc.issuedQuantity
                                                                                }
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            ),
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        {/* {selectedModuleDetail.statusHistory &&
                                            selectedModuleDetail.statusHistory
                                                .length > 0 && (
                                                <div className="pt-2 border-t border-slate-200">
                                                    <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mb-1.5 flex items-center">
                                                        <History
                                                            size={10}
                                                            className="mr-1"
                                                        />{" "}
                                                        {t("Nhật ký")}
                                                    </p>
                                                    <div className="space-y-1.5 max-h-[120px] overflow-y-auto pr-1 custom-scrollbar">
                                                        {selectedModuleDetail.statusHistory
                                                            .slice()
                                                            .reverse()
                                                            .slice(0, 5)
                                                            .map((h, i) => {
                                                                const p =
                                                                    h.split(
                                                                        "|",
                                                                    );
                                                                const ts = p[1]
                                                                    ? Number(
                                                                          p[1],
                                                                      )
                                                                    : null;
                                                                return (
                                                                    <div
                                                                        key={i}
                                                                        className="flex items-start gap-1.5"
                                                                    >
                                                                        <span
                                                                            className={`w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${(p[0] || "").toLowerCase().includes("pass") || (p[0] || "").toLowerCase().includes("đạt") ? "bg-emerald-500" : (p[0] || "").toLowerCase().includes("fail") ? "bg-rose-500" : "bg-slate-300"}`}
                                                                        />
                                                                        <div>
                                                                            <p className="text-[8px] font-bold text-slate-700 uppercase leading-tight">
                                                                                {
                                                                                    p[0]
                                                                                }
                                                                            </p>
                                                                            <p className="text-[7px] text-slate-400 font-mono">
                                                                                {ts
                                                                                    ? new Date(
                                                                                          ts,
                                                                                      ).toLocaleString(
                                                                                          "vi-VN",
                                                                                          {
                                                                                              day: "2-digit",
                                                                                              month: "2-digit",
                                                                                              hour: "2-digit",
                                                                                              minute: "2-digit",
                                                                                          },
                                                                                      )
                                                                                    : ""}
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            )} */}
                                    </div>
                                    </div>
                                </>
                            ) : (
                                <div className="p-8 flex flex-col items-center justify-center text-center">
                                    <Cuboid
                                        size={32}
                                        className="text-slate-200 mb-2"
                                    />
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                        {t("Chọn cấu kiện")}
                                    </p>
                                    <p className="text-[9px] text-slate-300 mt-0.5">
                                        {t("bên trái để xem thông tin")}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* EDIT PANEL: Inline edit module */}
                    {showCustomNamesModal && selectedModuleDetail && (
                        <div className="lg:col-span-4 lg:min-h-0 lg:h-full lg:flex lg:flex-col">
                            <ModuleEditPanel
                                key={selectedModuleDetail.id}
                                entry={selectedModuleDetail}
                                onClose={() => {
                                    setShowCustomNamesModal(false);
                                }}
                                onSaved={() => {
                                    // State tự đồng bộ qua Firestore onSnapshot
                                }}
                                matchLogs={detailMatchLogs}
                            />
                        </div>
                    )}
                </div>

                {/* Floating Bulk Actions for Mobile only or sticky for PC */}
                {isSelectMode && selectedModuleIds.length > 0 && (
                    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 lg:bottom-10 lg:translate-x-0 lg:left-auto lg:right-10 z-100 flex items-center gap-3 bg-white p-2 rounded-full border border-slate-200 shadow-2xl">
                        <motion.button
                            initial={{ y: 20, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            onClick={() => setShowBulkModal(true)}
                            className="bg-[#28a745] hover:bg-[#218838] text-white px-5 py-2.5 rounded-full flex items-center space-x-2 font-black uppercase tracking-widest text-[9px] transition-all"
                        >
                            <Save size={14} />
                            <span>
                                {t("Cập nhật")} ({selectedModuleIds.length})
                            </span>
                        </motion.button>
                        {isAdmin && (
                            <motion.button
                                initial={{ y: 20, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                onClick={() => setShowBulkDeleteConfirm(true)}
                                className="bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 rounded-full flex items-center space-x-2 font-black uppercase tracking-widest text-[9px] transition-all"
                            >
                                <Trash2 size={14} />
                                <span>
                                    {t("Xóa")} ({selectedModuleIds.length})
                                </span>
                            </motion.button>
                        )}
                    </div>
                )}

                {showDeleteModal && (
                    <DeleteConfirmationModal
                        projectCode={selectedProject}
                        onConfirm={() => handleDeleteProject(selectedProject || undefined)}
                        onClose={() => setShowDeleteModal(false)}
                    />
                )}
                {showBulkDeleteConfirm && (
                    <BulkDeleteConfirmationModal
                        count={selectedModuleIds.length}
                        onConfirm={handleBulkDeleteModules}
                        onClose={() => setShowBulkDeleteConfirm(false)}
                    />
                )}
                {showBulkModal && (
                    <StatusUpdateModal
                        onClose={() => {
                            setShowBulkModal(false);
                            setSelectedModuleIds([]);
                            setIsSelectMode(false);
                        }}
                        entries={entries}
                        preSelectedIds={selectedModuleIds}
                    />
                )}
                {currentModule && (
                    <ModuleDetailModal
                        key={selectedModuleId}
                        module={currentModule}
                        onClose={() => setSelectedModuleId(null)}
                        projectAccessories={projectAccessories}
                        allEntries={rawEntries}
                        onOpenModule={(m) => setSelectedModuleId(m.id)}
                    />
                )}
                {selectedAccForUpdate && (
                    <AccessoryUpdateModal
                        accessoryName={selectedAccForUpdate.name}
                        totalRequired={selectedAccForUpdate.total}
                        currentIssued={selectedAccForUpdate.issued}
                        currentStatus={selectedAccForUpdate.status}
                        projectCode={selectedProject}
                        onClose={() => setSelectedAccForUpdate(null)}
                    />
                )}
                {showAddAccModal && (
                    <AddProjectAccessoryModal
                        projectCode={selectedProject}
                        projectEntries={projectEntries}
                        onClose={() => setShowAddAccModal(false)}
                    />
                )}
                {showExportProposalModal && (
                    <ExportProposalModal
                        isOpen={showExportProposalModal}
                        onClose={() => setShowExportProposalModal(false)}
                        projectCode={selectedProject || ""}
                        projectName={
                            projectEntries.find(
                                (p) => p.projectCode === selectedProject,
                            )?.projectName ||
                            selectedProject ||
                            ""
                        }
                        projectEntries={projectEntries}
                        role={role}
                        roles={roles}
                        userProfile={userProfile}
                        onSuccess={(msg) => {
                            setShowExportProposalModal(false);
                            alert(msg);
                        }}
                    />
                )}
                {showDrawingViewer && (
                    <DrawingViewerModal
                        url={showDrawingViewer}
                        onClose={() => setShowDrawingViewer(null)}
                        onEdit={() => {
                            setShowDrawingViewer(null);
                            setShowDrawingEditor(true);
                        }}
                        isAdmin={isPrivileged}
                    />
                )}
                {showDrawingEditor && (
                    <DrawingEditorModal
                        projectCode={selectedProject}
                        projectEntries={rawEntries}
                        onClose={() => setShowDrawingEditor(false)}
                    />
                )}
                {showNativeViewer && (
                    <NativeModelViewerModal
                        url={showNativeViewer.url}
                        drawingUrl={showNativeViewer.drawingUrl}
                        clusters={showNativeViewer.clusters}
                        projectEntries={showNativeViewer.entries}
                        initialViewMode={showNativeViewer.viewMode || "3d"}
                        onClose={() => setShowNativeViewer(null)}
                    />
                )}
                {showNativeEditor && (
                    <NativeModelEditorModal
                        projectCode={selectedProject}
                        projectEntries={rawEntries}
                        onClose={() => setShowNativeEditor(false)}
                    />
                )}
                {showEditProjectInfoModal && (
                    <EditProjectInfoModal
                        projectCode={selectedProject || ""}
                        projectEntries={rawEntries}
                        onClose={() => setShowEditProjectInfoModal(false)}
                        onSaved={() => {
                            // State và Firebase sync tự động cập nhật
                        }}
                    />
                )}
                {showTempLabels && (
                    <TempLabelsModal
                        onClose={() => setShowTempLabels(false)}
                        modules={rawEntries}
                        projectCode={selectedProject}
                    />
                )}
                {showTaoTemDa && (
                    <TaoTemDaModal
                        projectCode={selectedProject || ""}
                        projectName={rawEntries[0]?.projectName || ""}
                        onClose={() => setShowTaoTemDa(false)}
                    />
                )}
                {showInDanhSachKien && (
                    <InDanhSachKienModal
                        projectCode={selectedProject || ""}
                        projectName={rawEntries[0]?.projectName || ""}
                        modules={rawEntries}
                        onClose={() => setShowInDanhSachKien(false)}
                    />
                )}
                {/* Cập nhật Excel dự án: phải nằm trong nhánh xem chi tiết dự án, vì
                    khi mở dự án component trả về nhánh này (không phải danh sách) */}
                {excelUpdateKind && (
                    <ProjectExcelUpdateModal
                        projectCode={selectedProject}
                        projectName={
                            rawEntries[0]?.projectName ||
                            (projects.find((p) => p.code === selectedProject) as any)?.name ||
                            ''
                        }
                        kind={excelUpdateKind}
                        onClose={() => setExcelUpdateKind(null)}
                    />
                )}
                {/* Vật tư BOM: thêm vật tư dự án + đồng bộ vật tư kho (giống 1116) */}
                {showAddVatTuModal && (
                    <AddProjectPanelModal
                        projectCode={selectedProject}
                        projectEntries={rawEntries}
                        onClose={() => setShowAddVatTuModal(false)}
                    />
                )}
                {showSyncAccModal && (
                    <SyncAccessoryMaterialsModal
                        isOpen
                        onClose={() => setShowSyncAccModal(false)}
                        projectCode={selectedProject}
                        projectName={rawEntries[0]?.projectName || ""}
                        accessories={accessorySummary.map(([name, d]: [string, any]) => ({
                            name,
                            total: d.total,
                            materialCode: d.materialCode,
                            materialName: d.materialName,
                            materialUnit: d.materialUnit,
                        }))}
                        panels={Array.from(panelSummary.values()).map((d: any) => ({
                            name: d.name,
                            total: d.total,
                            materialCode: d.materialCode,
                            materialName: d.materialName,
                            materialUnit: d.materialUnit,
                        }))}
                        onSuccess={(msg: string) => {
                            showSuccess(msg);
                            void taiLaiPhuKienDuAn();
                        }}
                    />
                )}
                {showExcelEditorModal && (
                    <ExcelEditorModal
                        projectCode={selectedProject}
                        projectName={rawEntries[0]?.projectName || ""}
                        projectEntries={rawEntries}
                        onClose={() => setShowExcelEditorModal(false)}
                        setProjectEntries={setProjectEntries}
                    />
                )}
                {showReceivedStatusModal && (
                    <ReceivedStatusModal
                        projectCode={selectedProject}
                        projectName={rawEntries[0]?.projectName || ""}
                        projectEntries={rawEntries}
                        type={showReceivedStatusModal}
                        onClose={() => setShowReceivedStatusModal(null)}
                    />
                )}
                {showQuickMergeModal && (
                    <QuickMergeModal
                        projectCode={selectedProject}
                        projectEntries={rawEntries}
                        onClose={() => setShowQuickMergeModal(false)}
                    />
                )}

                {showShelfCheckModal && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ scale: 0.95, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="bg-white w-full rounded-lg shadow-2xl overflow-hidden border border-slate-200 flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon"
                        >
                            {/* Modal Header */}
                            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                                <div>
                                    <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                                        {t("Check Đợt di động")}
                                    </h3>
                                    <p className="text-[10px] text-sky-500 font-extrabold uppercase mt-0.5">
                                        {t("Dự án:")}
                                        {formatProjectName(
                                            rawEntries[0]?.projectName ||
                                                selectedProject,
                                        )}
                                    </p>
                                </div>
                                <button
                                    onClick={() =>
                                        setShowShelfCheckModal(false)
                                    }
                                    className="p-1 px-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                                >
                                    <X size={16} />
                                </button>
                            </div>

                            {/* Informative description */}
                            <div className="bg-sky-100/50 px-5 py-3 border-b border-slate-100 text-[11px] text-slate-600">
                                📌{" "}
                                {t(
                                    "Đánh dấu các đợt di động có đủ số lượng của module thùng tương ứng.",
                                )}{" "}
                                {t("Khi bấm")} <strong>{t("Kiểm xong")}</strong>, {t("những đợt được check sẽ chuyển sang trạng thái")}{" "}
                                <span className="text-blue-600 font-bold">
                                    {t("Đã nhận")}
                                </span>{" "}
                                {t("và ghi nhận đủ số lượng. Đợt không được check sẽ đổi thành trạng thái")}{" "}
                                <span className="text-rose-700 font-bold">
                                    {t("Kiểm lại")}
                                </span>
                                .
                            </div>

                            {/* Scrollable list of cabinets and their shelves */}
                            <div className="flex-1 overflow-y-auto p-5 space-y-3 min-h-[300px] max-h-[50vh]">
                                {thungWithShelves.length === 0 ? (
                                    <div className="py-16 text-center text-slate-400 text-xs">
                                        {t("Không tìm thấy đợt di động nào tương ứng với các module thùng của dự án này.")}
                                    </div>
                                ) : (
                                    thungWithShelves.map(({ thung, shelf }) => {
                                        const isChecked =
                                            !!checkedShelfIds[shelf.id];
                                        return (
                                            <div
                                                key={`${shelf.id}-${thung.id}`}
                                                className={`flex items-center justify-between border p-4 rounded-lg transition-all gap-4 ${
                                                    isChecked
                                                        ? "bg-slate-100/20 border-emerald-500/30"
                                                        : "bg-white border-slate-100"
                                                }`}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                                        <span className="text-[9px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-lg font-black uppercase tracking-wider">
                                                            {t("Thùng:")}{" "}
                                                            {thung.moduleCode}
                                                        </span>
                                                        <span className="text-[9px] bg-sky-100 text-sky-600 px-1.5 py-0.5 rounded-lg font-black uppercase tracking-wider">
                                                            {t("Đợt:")}{" "}
                                                            {shelf.moduleCode}
                                                        </span>
                                                        {shelf.status && (
                                                            <span
                                                                className={`text-[8px] px-1.5 py-0.5 rounded-lg font-bold uppercase ${
                                                                    shelf.status.includes(
                                                                        "Đã nhận",
                                                                    )
                                                                        ? "bg-blue-100 text-blue-600"
                                                                        : shelf.status.includes(
                                                                                "Kiểm lại",
                                                                            )
                                                                          ? "bg-rose-100 text-rose-600"
                                                                          : "bg-slate-100 text-slate-500"
                                                                }`}
                                                            >
                                                                {t("Hiện tại:")}{" "}
                                                                {shelf.status
                                                                    .split(
                                                                        " - ",
                                                                    )
                                                                    .pop()}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <h5 className="text-xs font-black text-slate-800 uppercase tracking-tight truncate">
                                                        {t("Số lượng đợt:")}{" "}
                                                        <span className="text-indigo-600 text-sm font-extrabold">
                                                            {shelf.quantity ||
                                                                1}
                                                        </span>
                                                    </h5>
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setCheckedShelfIds(
                                                            (prev) => ({
                                                                ...prev,
                                                                [shelf.id]:
                                                                    !prev[
                                                                        shelf.id
                                                                    ],
                                                            }),
                                                        );
                                                    }}
                                                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors select-none cursor-pointer shrink-0 ${
                                                        isChecked
                                                            ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                                            : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                                                    }`}
                                                >
                                                    {isChecked ? (
                                                        <>
                                                            <Check
                                                                size={12}
                                                                strokeWidth={3}
                                                            />
                                                            {t("Nhận đủ")}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <div className="w-3 h-3 border-2 border-slate-400 rounded-lg shrink-0" />
                                                            {t("Chưa nhận")}
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Modal Footer */}
                            <div className="p-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowShelfCheckModal(false)
                                    }
                                    disabled={savingShelfCheck}
                                    className="px-4 py-2.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-widest rounded-lg transition-colors active:scale-95 disabled:opacity-100"
                                >
                                    {t("Bỏ qua")}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleShelfCheckComplete}
                                    disabled={savingShelfCheck}
                                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black uppercase tracking-widest rounded-lg transition-colors active:scale-95 shadow-lg shadow-indigo-600/10 flex items-center gap-2 disabled:opacity-100"
                                >
                                    {savingShelfCheck ? (
                                        <>
                                            <Loader2
                                                size={12}
                                                className="animate-spin"
                                            />
                                            {t("Đang xử lý...")}
                                        </>
                                    ) : (
                                        <>
                                            <CheckCircle
                                                size={12}
                                                strokeWidth={2.5}
                                            />
                                            {t("Kiểm xong")}
                                        </>
                                    )}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}

                {/* Raw Data Modal for Module Detail */}
                {showModuleRawData && selectedModuleDetail && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg w-full flex flex-col shadow-2xl border border-gray-200 max-h-[calc(100dvh-2rem)] cua-so-lon">
                            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-100 rounded-t-lg">
                                <div className="flex items-center gap-2">
                                    <Code size={16} className="text-indigo-600" />
                                    <h3 className="text-sm font-black text-gray-800 uppercase tracking-tight">Raw Data — {selectedModuleDetail.moduleCode}</h3>
                                </div>
                                <button onClick={() => setShowModuleRawData(false)} className="p-1.5 hover:bg-gray-200 rounded-lg transition-all">
                                    <X size={16} className="text-gray-500" />
                                </button>
                            </div>
                            <div className="flex-1 overflow-auto p-4">
                                <pre className="text-[11px] font-mono text-gray-700 whitespace-pre-wrap break-all bg-gray-100 rounded-lg p-4 border border-gray-200">
                                    {JSON.stringify(selectedModuleDetail, null, 2)}
                                </pre>
                            </div>
                            <div className="px-4 py-3 border-t border-gray-200 flex justify-end">
                                <button
                                    onClick={() => {
                                        navigator.clipboard.writeText(JSON.stringify(selectedModuleDetail, null, 2));
                                    }}
                                    className="px-4 py-2 bg-indigo-600 text-white text-xs font-black uppercase tracking-wider rounded-lg hover:bg-indigo-700 transition-all flex items-center gap-2"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                                    Copy
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ===================== MODAL: ẢNH HOÀN THIỆN ===================== */}
                {showAllPhotosModal && (
                    <AllPhotosByClusterModal
                        photosByCluster={photosByCluster}
                        rawEntries={rawEntries}
                        selectedProject={selectedProject || ""}
                        canUpload={canUploadClusterPhotos}
                        onClose={() => setShowAllPhotosModal(false)}
                        onPhotoAdded={() => {
                            // Packing photos are auto-refreshed via onSnapshot
                        }}
                    />
                )}

                <dialog
                    id="photo-dialog"
                    className="m-auto bg-transparent p-0 backdrop:bg-black/90 backdrop:backdrop-blur-md rounded-lg max-w-4xl w-full outline-none"
                    onClick={(e) => {
                        if (e.target === e.currentTarget)
                            (e.target as HTMLDialogElement).close();
                    }}
                >
                    <div className="flex flex-col items-center">
                        <div className="w-full flex items-center justify-between text-white p-2">
                            <span className="text-xs font-black uppercase tracking-wider font-mono">
                                {lightboxStartIndex + 1} /{" "}
                                {lightboxImages.length}
                            </span>
                            <NutTaiAnh url={lightboxImages[lightboxStartIndex]} ten={`anh-${lightboxStartIndex + 1}.jpg`} className="ml-auto mr-2" />
                            <button
                                onClick={() =>
                                    (
                                        document.getElementById(
                                            "photo-dialog",
                                        ) as HTMLDialogElement
                                    )?.close()
                                }
                                className="p-2 hover:bg-white/10 rounded-full transition-all text-gray-300 hover:text-white cursor-pointer"
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <div className="relative w-full flex items-center justify-center p-2">
                            {lightboxImages.length > 1 && (
                                <button
                                    onClick={() =>
                                        setLightboxStartIndex(
                                            (prev) =>
                                                (prev -
                                                    1 +
                                                    lightboxImages.length) %
                                                lightboxImages.length,
                                        )
                                    }
                                    className="absolute left-2 p-3 bg-black/50 hover:bg-black/70 text-white rounded-full transition-all border border-white/10 z-20 cursor-pointer"
                                >
                                    <ChevronLeft size={28} />
                                </button>
                            )}
                            {lightboxImages[lightboxStartIndex] && (
                                <img
                                    key={lightboxStartIndex}
                                    src={lightboxImages[lightboxStartIndex]}
                                    alt={`Ảnh ${lightboxStartIndex + 1}`}
                                    className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl"
                                />
                            )}
                            {lightboxImages.length > 1 && (
                                <button
                                    onClick={() =>
                                        setLightboxStartIndex(
                                            (prev) =>
                                                (prev + 1) %
                                                lightboxImages.length,
                                        )
                                    }
                                    className="absolute right-2 p-3 bg-black/50 hover:bg-black/70 text-white rounded-full transition-all border border-white/10 z-20 cursor-pointer"
                                >
                                    <ChevronRight size={28} />
                                </button>
                            )}
                        </div>
                        {lightboxImages.length > 1 && (
                            <div className="flex gap-2 max-w-[85vw] overflow-x-auto py-2 px-4 bg-black/40 backdrop-blur-sm rounded-full border border-white/5 custom-scrollbar">
                                {lightboxImages.map((img, i) => (
                                    <img
                                        key={i}
                                        src={img}
                                        alt={`Ảnh ${i + 1}`}
                                        className={`w-9 h-9 object-cover rounded-lg cursor-pointer border transition-all ${i === lightboxStartIndex ? "border-indigo-500 scale-105 ring-2 ring-indigo-500/30" : "border-white/10 opacity-60 hover:opacity-100"}`}
                                        onClick={() => setLightboxStartIndex(i)}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </dialog>
            </div>
        );
    }

    return (
        <>
            <div
                className="space-y-10 pb-32 animate-in fade-in duration-700"
                id="management-view"
            >
                <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex flex-col">
                        <h1 className="text-3xl font-black text-slate-900 uppercase tracking-tight">
                            {cheDo === 'donHang' ? 'Lệnh Sản Xuất' : laXDT ? 'Quản Lý Sản Xuất Xưởng Đối Tác' : t("Dự Án Sản Xuất")}
                        </h1>
                        {laXDT && (
                            <p className="text-xs text-slate-500 mt-1">
                                Cấu kiện giao xưởng đối tác theo đơn — quản lý như xưởng mình (hồ sơ kỹ thuật, tem QR, 3D, QC, đóng gói, lên hàng, quét QR), bỏ QC công đoạn: chỉ QC lắp ráp hoàn thiện và đóng gói
                            </p>
                        )}
                        {cheDo === 'donHang' && (
                            <p className="text-xs text-slate-500 mt-1">
                                QLDA chốt WBS → hệ thống thông báo Kế hoạch → Kế hoạch lập lệnh thủ công · Kỹ thuật cập nhật hồ sơ sản xuất · người có quyền phê duyệt lệnh thì nhà máy mới bắt đầu
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-3">
                        {quyenTaoDonHang && cheDo === 'donHang' && (
                            <button
                                onClick={moTaoDonHang}
                                className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 transition-colors flex items-center gap-2 cursor-pointer"
                            >
                                <Plus size={16} /> Tạo đơn hàng thủ công
                            </button>
                        )}
                        {quyenTaoDonHang && cheDo === 'donHang' && (
                            <button
                                onClick={moTaoLenh}
                                className="px-5 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest transition-all hover:bg-indigo-700 flex items-center gap-2 cursor-pointer"
                            >
                                <Plus size={16} /> Tạo lệnh sản xuất
                            </button>
                        )}
                        {quyenTaoDuAn && cheDo === 'duAn' && (
                            <button
                                onClick={moFormTaoDuAn}
                                className="px-5 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest transition-all hover:bg-indigo-700 flex items-center gap-2 cursor-pointer"
                            >
                                <Plus size={16} /> {t("Tạo dự án")}
                            </button>
                        )}
                        <div className="bg-white px-5 py-2 rounded-lg border border-slate-100 flex items-center space-x-3 shadow-none">
                            <Package size={18} className="text-indigo-600" />
                            <span className="text-xs font-black text-slate-900 uppercase tracking-[0.2em]">
                                {projectsHienThi.length} {cheDo === 'donHang' ? 'LỆNH SX' : t("Dự Án")}
                            </span>
                        </div>
                    </div>
                </header>

                {xoaDuAnCode && (
                    <DeleteConfirmationModal
                        projectCode={xoaDuAnCode}
                        onConfirm={async () => { const ma = xoaDuAnCode; setXoaDuAnCode(null); await handleDeleteProject(ma); }}
                        onClose={() => setXoaDuAnCode(null)}
                    />
                )}

                {/* Khai báo dự án mới */}
                {showTaoDuAn && (
                    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
                        <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowTaoDuAn(false)} />
                        <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
                            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                                        {cheDo === 'donHang' ? 'Tạo đơn hàng sản xuất thủ công' : t("Tạo dự án")}
                                    </h2>
                                    <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                                        {cheDo === 'donHang'
                                            ? 'Khai báo đầy đủ như một dự án, không cần phân bổ WBS vì đơn hàng nằm ở khâu sản xuất'
                                            : 'Sau khi tạo, vào Dữ Liệu Dự Án để nạp file cấu kiện và BOM vật tư'}
                                    </p>
                                </div>
                                <button onClick={() => setShowTaoDuAn(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer">
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Khách hàng *</label>
                                        <select
                                            value={formDuAn.customerCode}
                                            onChange={e => {
                                                const kh = e.target.value;
                                                setFormDuAn(prev => ({
                                                    ...prev,
                                                    customerCode: kh,
                                                    projectCode: maDuAnTuSua ? prev.projectCode : buildProjectCode(kh, prev.projectName),
                                                }));
                                            }}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600"
                                        >
                                            <option value="">-- CHỌN KHÁCH HÀNG --</option>
                                            {canhSachKhachHang.map(c => (
                                                <option key={c.code} value={c.code}>{c.code} — {c.name}{c.ngung ? ' (ngừng)' : ''}</option>
                                            ))}
                                        </select>
                                        {canhSachKhachHang.length === 0 && (
                                            <p className="text-[10px] text-amber-600 font-bold mt-1">
                                                Chưa có khách hàng. Vào Quản Lý Kinh Doanh → Dữ Liệu Khách Hàng để tạo trước.
                                            </p>
                                        )}
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên dự án *</label>
                                        <input
                                            value={formDuAn.projectName}
                                            onChange={e => {
                                                const ten = e.target.value;
                                                setFormDuAn(prev => ({
                                                    ...prev,
                                                    projectName: ten,
                                                    projectCode: maDuAnTuSua ? prev.projectCode : buildProjectCode(prev.customerCode, ten),
                                                }));
                                            }}
                                            placeholder="VD: Biệt thự Thảo Điền"
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600"
                                        />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã dự án *</label>
                                    <input
                                        value={formDuAn.projectCode}
                                        onChange={e => { setMaDuAnTuSua(true); setFormDuAn(prev => ({ ...prev, projectCode: e.target.value.toUpperCase().replace(/\s/g, '') })); }}
                                        placeholder="VD: NTHG_BTTD"
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-black tracking-widest text-slate-700 outline-none focus:border-indigo-600"
                                    />
                                    <p className="text-[10px] text-slate-400 mt-1">
                                        Tự ghép theo cấu trúc <span className="font-black text-slate-500">Mã khách hàng + Tên dự án viết tắt</span>. Sửa lại được nếu cần.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Địa điểm thi công</label>
                                        <input value={formDuAn.diaDiem} onChange={e => setFormDuAn(p => ({ ...p, diaDiem: e.target.value }))} placeholder="Quận 2, TP.HCM" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ngày bắt đầu</label>
                                        <input type="date" value={formDuAn.ngayBatDau} onChange={e => setFormDuAn(p => ({ ...p, ngayBatDau: e.target.value }))} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ngày kết thúc dự kiến</label>
                                        <input type="date" value={formDuAn.ngayKetThuc} onChange={e => setFormDuAn(p => ({ ...p, ngayKetThuc: e.target.value }))} className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tài liệu chi tiết (link PDF)</label>
                                        <input value={formDuAn.drawingUrl} onChange={e => setFormDuAn(prev => ({ ...prev, drawingUrl: e.target.value }))}
                                            placeholder="https://cloud.com/module.pdf"
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tài liệu lắp ráp (link PDF)</label>
                                        <input value={formDuAn.assemblyDrawingUrl} onChange={e => setFormDuAn(prev => ({ ...prev, assemblyDrawingUrl: e.target.value }))}
                                            placeholder="https://cloud.com/assembly.pdf"
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mô hình 3D (.glb link)</label>
                                    <input value={formDuAn.glbUrl} onChange={e => setFormDuAn(prev => ({ ...prev, glbUrl: e.target.value }))}
                                        placeholder="https://cloud.com/model.glb"
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                </div>
                            </div>

                            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2">
                                <button onClick={() => setShowTaoDuAn(false)}
                                    className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer">
                                    Huỷ
                                </button>
                                <button onClick={luuDuAnMoi} disabled={dangTaoDuAn}
                                    className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                                    {dangTaoDuAn && <Loader2 size={14} className="animate-spin" />}
                                    {cheDo === 'donHang' ? 'Tạo đơn hàng' : 'Tạo dự án'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}


                {isUpdatingOrder && (
                    <div className="fixed inset-0 bg-black/40 backdrop-blur-xs z-[999] flex flex-col items-center justify-center text-white font-sans gap-3">
                        <Loader2 className="animate-spin text-white w-10 h-10" />
                        <p className="text-xs font-black uppercase tracking-widest bg-slate-900/85 px-4 py-2 rounded">
                            {t("Đang sắp xếp lại thứ tự dự án...")}
                        </p>
                    </div>
                )}

                {/* Dự án chưa có lệnh: đã chốt WBS thì chờ Kế hoạch tạo lệnh, chưa chốt thì chờ QLDA */}
                {cheDo === 'donHang' && (() => {
                    const choLenh = duAnChoLenh.filter(daNhanThongBao);
                    const choWbs = duAnChoLenh.filter(h => !daNhanThongBao(h));
                    if (choLenh.length === 0 && choWbs.length === 0) return null;
                    return (
                        <div className="space-y-2">
                            {choLenh.length > 0 && (
                                <div className="px-4 py-3 rounded-lg bg-sky-100 border border-sky-200 text-[11px] text-sky-800 space-y-2" data-cho-lap-lenh>
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <span>
                                            <span className="font-black uppercase tracking-widest">Đã nhận thông báo · chờ Kế hoạch lập lệnh</span>
                                            <span className="ml-2">{choLenh.length} dự án</span>
                                        </span>
                                        {quyenTaoDonHang && (
                                            <button onClick={moTaoLenh} className="shrink-0 px-3 py-1.5 rounded-lg bg-sky-700 text-white text-[10px] font-black uppercase tracking-widest hover:bg-sky-800 cursor-pointer">
                                                Tạo lệnh sản xuất
                                            </button>
                                        )}
                                    </div>
                                    {choLenh.map(h => (
                                        <div key={h.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-white border border-sky-200 rounded-lg px-3 py-1.5">
                                            <BellRing size={12} className="text-sky-700" />
                                            <span className="font-black text-sky-900">{h.projectCode}</span>
                                            <span className="text-slate-600">{h.projectName || ''}</span>
                                            <span className="text-slate-500">· {h.thongBaoLenhSX
                                                ? `chốt WBS ${h.thongBaoLenhSX.luc} bởi ${h.thongBaoLenhSX.boi} · ${h.thongBaoLenhSX.soDauMuc} đầu mục Nhà máy`
                                                : `chốt WBS ${h.wbsChotLuc || ''} bởi ${h.wbsChotBoi}`}</span>
                                            {quyenTaoDonHang && (
                                                <button onClick={() => { setFormLenh({ projectCode: h.projectCode, hanHoanThanh: h.ngayKetThuc || '', uuTien: 'binh_thuong', ghiChu: '' }); setShowTaoLenh(true); }}
                                                    className="ml-auto px-2 py-0.5 rounded-lg text-[10px] font-black text-sky-700 hover:bg-sky-100 cursor-pointer">Lập lệnh</button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                            {choWbs.length > 0 && (
                                <div className="px-4 py-3 rounded-lg bg-amber-100 border border-amber-200 text-[11px] text-amber-800">
                                    <span className="font-black uppercase tracking-widest">Chưa có căn cứ · lập lệnh thủ công được</span>
                                    <span className="ml-2">
                                        {choWbs.length} dự án chưa chốt WBS hoặc chưa có đầu mục Nhà máy: <span className="font-black">{choWbs.map(h => h.projectCode).join(', ')}</span>. Bấm "Tạo lệnh sản xuất" để lập thủ công, hệ thống sẽ hỏi lại.
                                    </span>
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* Tạo đơn hàng sản xuất thủ công: đơn không qua BOQ/WBS */}
                {showTaoDonHang && (
                    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
                        <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowTaoDonHang(false)} />
                        <div className="relative bg-white rounded-lg w-full sm:max-w-xl max-h-full overflow-y-auto">
                            <div className="border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3 sticky top-0 bg-white z-10">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Tạo đơn hàng sản xuất thủ công</h2>
                                    <p className="text-[10px] text-slate-500 mt-0.5 font-bold">
                                        Khai báo đơn nằm ở khâu sản xuất, không cần phân bổ WBS. Sau khi tạo, vào Dữ Liệu Dự Án để nạp file cấu kiện.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowTaoDonHang(false)}
                                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
                                >
                                    <X size={18} />
                                </button>
                            </div>

                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Khách hàng</label>
                                    <select
                                        value={formDonHang.customerCode}
                                        onChange={e => {
                                            const maKH = e.target.value;
                                            setFormDonHang(prev => ({
                                                ...prev,
                                                customerCode: maKH,
                                                projectCode: buildMaDonHang(maKH, prev.projectName),
                                            }));
                                        }}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600"
                                    >
                                        <option value="">-- Không chọn khách hàng --</option>
                                        {canhSachKhachHang.map(c => (
                                            <option key={c.code} value={c.code}>{c.code} — {c.name}{c.ngung ? ' (ngừng)' : ''}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên đơn hàng *</label>
                                    <input
                                        value={formDonHang.projectName}
                                        onChange={e => doiTenDonHang(e.target.value)}
                                        placeholder="Ví dụ: Phát sinh sửa tủ bếp"
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã đơn hàng *</label>
                                    <input
                                        value={formDonHang.projectCode}
                                        onChange={e => setFormDonHang(prev => ({ ...prev, projectCode: e.target.value.toUpperCase() }))}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono text-slate-700 outline-none focus:border-indigo-600"
                                    />
                                    <p className="text-[10px] text-slate-400 mt-1">Tự ghép từ mã khách hàng + chữ cái đầu của tên đơn. Sửa lại được nếu cần.</p>
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Địa điểm</label>
                                    <input
                                        value={formDonHang.diaDiem}
                                        onChange={e => setFormDonHang(prev => ({ ...prev, diaDiem: e.target.value }))}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                                    <textarea
                                        value={formDonHang.ghiChu}
                                        onChange={e => setFormDonHang(prev => ({ ...prev, ghiChu: e.target.value }))}
                                        rows={2}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600"
                                    />
                                </div>
                            </div>

                            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowTaoDonHang(false)}
                                    className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                    Huỷ
                                </button>
                                <button
                                    type="button"
                                    onClick={luuDonHangThuCong}
                                    disabled={dangTaoDonHang}
                                    className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {dangTaoDonHang && <Loader2 size={14} className="animate-spin" />}
                                    Tạo đơn hàng
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {showTaoLenh && (
                    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
                        <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowTaoLenh(false)} />
                        <div className="relative bg-white rounded-lg w-full sm:max-w-xl max-h-full overflow-y-auto">
                            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
                                <div>
                                    <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2"><Factory size={18} className="text-indigo-600" /> Tạo lệnh sản xuất</h2>
                                    <p className="text-[10px] text-slate-500 mt-0.5 font-bold">Kế hoạch lập lệnh sau khi nhận thông báo chốt WBS, hoặc lập thủ công cho dự án chưa có căn cứ · lệnh được phê duyệt sau khi Kỹ thuật cập nhật hồ sơ sản xuất</p>
                                </div>
                                <button onClick={() => setShowTaoLenh(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
                            </div>
                            <div className="p-5 space-y-4">
                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Dự án *</label>
                                    <select value={formLenh.projectCode}
                                        onChange={e => { const ma = e.target.value; const h = hoSoDuAn.find(x => x.projectCode === ma); setFormLenh(p => ({ ...p, projectCode: ma, hanHoanThanh: p.hanHoanThanh || h?.ngayKetThuc || '' })); }}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600">
                                        <option value="">— Chọn dự án chưa có lệnh —</option>
                                        {duAnChonLenh.map(h => (
                                            <option key={h.id} value={h.projectCode}>
                                                {h.projectCode} — {h.projectName || ''}{daNhanThongBao(h) ? '' : ' (chưa có thông báo chốt WBS — lập thủ công)'}{h.isCompleted ? ' (đã hoàn tất)' : ''}
                                            </option>
                                        ))}
                                    </select>
                                    {(() => {
                                        const h = hoSoDuAn.find(x => x.projectCode === formLenh.projectCode);
                                        if (!h || !daNhanThongBao(h)) return null;
                                        return (
                                            <p className="text-[11px] text-sky-800 bg-sky-100 border border-sky-200 rounded-lg px-3 py-2 mt-2 flex items-center gap-1.5">
                                                <BellRing size={12} /> Căn cứ: {h.thongBaoLenhSX
                                                    ? `thông báo chốt WBS ${h.thongBaoLenhSX.luc} bởi ${h.thongBaoLenhSX.boi} · ${h.thongBaoLenhSX.soDauMuc} đầu mục Nhà máy · ${(h.thongBaoLenhSX.giaTri || 0).toLocaleString('vi-VN')} đ`
                                                    : `chốt WBS ${h.wbsChotLuc || ''} bởi ${h.wbsChotBoi}`}
                                            </p>
                                        );
                                    })()}
                                    {duAnChoLenh.filter(daNhanThongBao).length === 0 && (
                                        <p className="text-[10px] text-amber-700 font-bold mt-1">Chưa có thông báo nào: chọn dự án và bấm lưu, hệ thống hỏi lại rồi vẫn lập lệnh thủ công được.</p>
                                    )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Hạn hoàn thành sản xuất</label>
                                        <input type="date" value={formLenh.hanHoanThanh} onChange={e => setFormLenh(p => ({ ...p, hanHoanThanh: e.target.value }))}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mức ưu tiên</label>
                                        <select value={formLenh.uuTien} onChange={e => setFormLenh(p => ({ ...p, uuTien: e.target.value }))}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600">
                                            <option value="binh_thuong">Bình thường</option>
                                            <option value="gap">Gấp</option>
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú cho nhà máy / kỹ thuật</label>
                                    <textarea value={formLenh.ghiChu} onChange={e => setFormLenh(p => ({ ...p, ghiChu: e.target.value }))} rows={3}
                                        placeholder="VD: Ưu tiên khu bếp, giao đợt 1 trước 30/11"
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600" />
                                </div>
                            </div>
                            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2">
                                <button onClick={() => setShowTaoLenh(false)} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
                                <button onClick={luuLenhSX} disabled={dangTaoLenh || !formLenh.projectCode}
                                    className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2">
                                    {dangTaoLenh && <Loader2 size={14} className="animate-spin" />} Tạo lệnh
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {(soDuAnCu > 0 || hienDuAnCu) && (
                    <div className="flex justify-end">
                        <NutHienDuAnCu
                            soDuAnCu={soDuAnCu}
                            dangHien={hienDuAnCu}
                            onToggle={() => setHienDuAnCu(v => !v)}
                        />
                    </div>
                )}

                {cheDo === 'donHang' && (
                    <div className="bg-white rounded-lg border border-gray-100 px-4 py-3 flex items-center gap-3">
                        <Search size={16} className="text-slate-400 shrink-0" />
                        <input
                            value={locTenDuAn}
                            onChange={(e) => setLocTenDuAn(e.target.value)}
                            placeholder="Lọc theo tên dự án..."
                            className="flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
                        />
                        {dangLocTenDuAn && (
                            <button
                                onClick={() => setLocTenDuAn("")}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
                                title="Xoá lọc"
                            >
                                <X size={14} />
                            </button>
                        )}
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 shrink-0">
                            {projectsSauLoc.length}/{projectsHienThi.length}
                        </span>
                    </div>
                )}

                {/* Mobile: card list (ẩn khi màn hình rộng hoặc mobile xoay ngang — hiển thị bảng như PC) */}
                <div className={isWideView ? "hidden" : "space-y-3"}>
                    {projectsSauLoc.length > 0 ? (
                        projectsSauLoc.map((p, idx) => {
                            const groupCode = customerProjectMap[p.code.toUpperCase()] || '';
                            const color = getProjectGroupColor(groupCode);
                            return (
                            <div
                                key={p.code}
                                draggable={canReorderProjects && !dangLocTenDuAn}
                                onDragStart={(e) => handleDragStart(e, idx)}
                                onDragOver={(e) => handleDragOver(e, idx)}
                                onDrop={(e) => handleDrop(e, idx)}
                                onDragEnd={handleDragEnd}
                                onClick={() => {
                                        if (suppressClickRef.current) return;
                                        setSelectedProject(p.code);
                                    }}
                                className={`bg-white rounded-xl border border-gray-200 active:bg-gray-100 transition-all flex overflow-hidden ${draggedIdx === idx ? "opacity-50 border-indigo-300" : ""} ${canReorderProjects ? "cursor-grab active:cursor-grabbing" : ""}`}
                            >
                                {groupCode ? (
                                    <div className={`w-10 shrink-0 flex items-center justify-center ${color.bg} ${color.text}`}>
                                        <span className="text-[10px] font-black uppercase" style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}>
                                            {groupCode}
                                        </span>
                                    </div>
                                ) : null}
                                <div className="flex-1 p-4 flex items-center justify-between">
                                    <div className="flex items-start space-x-3 min-w-0">
                                        <div className="min-w-0">
                                            <h4 className="text-sm font-black text-gray-900 truncate">{p.code}</h4>
                                            <div className="flex items-center space-x-2 mt-1">
                                                <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded uppercase truncate max-w-[180px] transition-all duration-300">
                                                    {p.name}
                                                </span>
                                                <span className={`text-[9px] font-black uppercase transition-all duration-300 ${p.isCompleted ? "text-emerald-500" : "text-blue-500"}`}>
                                                    {p.totalCount} {t("MODULE")}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <ChevronRight size={18} className="text-gray-300 ml-2 shrink-0" />
                                </div>
                            </div>
                            );
                        })
                    ) : (
                        <div className="py-12 text-center bg-white rounded-xl border border-dashed border-gray-200">
                            {loading ? (
                                <div className="flex flex-col items-center gap-2">
                                    <Loader2 size={32} className="animate-spin text-indigo-500" />
                                    <p className="text-[10px] font-black uppercase text-gray-400">{t("Đang tải dự án")}</p>
                                </div>
                            ) : dangLocTenDuAn ? (
                                <>
                                    <Search size={40} className="mx-auto mb-2 opacity-10" />
                                    <p className="text-[10px] font-black uppercase text-gray-300">Không có dự án khớp tên lọc</p>
                                </>
                            ) : (
                                <>
                                    <Package size={40} className="mx-auto mb-2 opacity-10" />
                                    <p className="text-[10px] font-black uppercase text-gray-300">{t("Chưa có dự án nào")}</p>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* Desktop: table view (hiển thị cả khi mobile xoay ngang để giống giao diện PC, kèm cột Tên nhóm) */}
                <div className={`${isWideView ? "block" : "hidden"} bg-white rounded shadow-sm border-t-4 border-primary`}>
                    <div className="px-4 py-3 border-b border-gray-100">
                        <h3 className="text-sm font-bold uppercase text-gray-700">{t("Danh sách Dự Án")} ({projectsSauLoc.length})</h3>
                        {canReorderProjects && (
                            <p className="text-[10px] text-slate-400 font-medium mt-0.5 normal-case">
                                {t("Kéo thả để đổi thứ tự hiển thị dự án")}
                            </p>
                        )}
                    </div>
                    <div className="p-0 overflow-x-auto">
                        {projectsSauLoc.length > 0 ? (
                            <table className="w-full text-left border-collapse min-w-[620px]">
                                <thead>
                                    <tr className="bg-gray-100 text-gray-500 text-[10px] font-bold uppercase tracking-wider border-b border-gray-100">
                                        {canReorderProjects && <th className="px-2 py-3 w-8 text-center">{t("Kéo")}</th>}
                                        <th className="px-4 py-3">{t("Mã dự án")}</th>
                                        <th className="px-4 py-3">{t("Tên dự án")}</th>
                                        <th className="px-4 py-3">{t("Khách hàng")}</th>
                                        {cheDo === 'donHang' && <th className="px-4 py-3 w-64">Hồ sơ dự án</th>}
                                        {cheDo === 'donHang' && <th className="px-4 py-3 w-56">Hồ sơ KT · Duyệt lệnh</th>}
                                        {laXDT && <th className="px-4 py-3">Xưởng · đơn</th>}
                                        <th className="px-4 py-3">{t("Trạng thái")}</th>
                                        {hasRole('admin') && !laXDT && <th className="px-4 py-3 w-16 text-center">{t("Xoá")}</th>}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {projectsSauLoc.map((p, idx) => (
                                        <tr
                                            key={p.code}
                                            draggable={canReorderProjects && !dangLocTenDuAn}
                                            onDragStart={(e) => handleDragStart(e, idx)}
                                            onDragOver={(e) => handleDragOver(e, idx)}
                                            onDrop={(e) => handleDrop(e, idx)}
                                            onDragEnd={handleDragEnd}
                                            onClick={() => {
                                        if (suppressClickRef.current) return;
                                        setSelectedProject(p.code);
                                    }}
                                            className={`hover:bg-blue-100/30 transition-all duration-300 group cursor-pointer ${draggedIdx === idx ? "opacity-50" : ""}`}
                                        >
                                            {canReorderProjects && (
                                                <td className="px-2 py-3 text-center border-r border-gray-100">
                                                    <GripVertical size={14} className="mx-auto text-slate-300 group-hover:text-indigo-500" />
                                                </td>
                                            )}
                                            <td className="px-4 py-3">
                                                <span className="text-sm font-black text-gray-900">{p.code}</span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="text-sm font-medium text-slate-800">{p.name}</span>
                                            </td>
                                            <td className="px-4 py-3">
                                                {p.customerCode ? (
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg shrink-0">
                                                            {p.customerCode}
                                                        </span>
                                                        <span className="text-xs text-gray-600 truncate">
                                                            {customerNameByCode[p.customerCode] || ''}
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <span className="text-[10px] text-slate-300">—</span>
                                                )}
                                            </td>
                                            {laXDT && (
                                                <td className="px-4 py-3">
                                                    <div className="flex flex-wrap gap-1">
                                                        {[...new Set(projectEntries.filter(e => e.projectCode === p.code && (e as any).xuongDoiTac).map(e => `${(e as any).xuongDoiTac.ten} · ${(e as any).xuongDoiTac.soDon}`))].map(x => (
                                                            <span key={x} className="text-[9px] font-black text-lime-700 bg-lime-100 px-1.5 py-0.5 rounded-lg">{x}</span>
                                                        ))}
                                                    </div>
                                                </td>
                                            )}
                                            {cheDo === 'donHang' && (
                                                <td className="px-4 py-3">
                                                    {hoSoKem(p.code).length === 0 ? (
                                                        <span className="text-[10px] text-slate-300">Chưa có hồ sơ</span>
                                                    ) : (
                                                        <div className="flex flex-wrap gap-1">
                                                            {hoSoKem(p.code).map(x => (
                                                                <span key={x.ten} className="text-[9px] font-black text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded uppercase tracking-tight">
                                                                    {x.ten} {x.so}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </td>
                                            )}
                                            {cheDo === 'donHang' && (() => {
                                                const dl = duLieuSXCua(p.code);
                                                const chay = daBatDauSX(p.code);
                                                return (
                                                    <td className="px-4 py-3">
                                                        {dl.tong === 0 ? (
                                                            <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded uppercase tracking-tight">
                                                                Chờ KT lập hồ sơ
                                                            </span>
                                                        ) : (
                                                            <div className="flex flex-col gap-1">
                                                                <span className={`text-[10px] font-black px-2 py-0.5 rounded uppercase tracking-tight w-fit ${
                                                                    chay ? 'text-emerald-700 bg-emerald-100'
                                                                        : dl.daPhatHanh > 0 ? 'text-indigo-700 bg-indigo-100'
                                                                        : 'text-amber-700 bg-amber-100'}`}>
                                                                    {chay ? 'Đã duyệt · đang SX' : dl.daPhatHanh > 0 ? 'Chờ phê duyệt lệnh' : 'Chờ KT cập nhật hồ sơ'}
                                                                </span>
                                                                <span className="text-[10px] text-slate-500">
                                                                    {dl.daPhatHanh}/{dl.tong} cấu kiện có hồ sơ
                                                                </span>
                                                            </div>
                                                        )}
                                                    </td>
                                                );
                                            })()}
                                            <td className="px-4 py-3">
                                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase border truncate max-w-[120px] inline-block transition-all duration-300 ${p.isCompleted ? "bg-emerald-100 text-emerald-600 border-emerald-100" : "bg-blue-100 text-blue-600 border-blue-100"}`}>
                                                    {p.isCompleted ? t("Hoàn tất") : p.latestStatus}
                                                </span>
                                            </td>
                                            {hasRole('admin') && !laXDT && (
                                                <td className="px-4 py-3 text-center">
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); setXoaDuAnCode(p.code); }}
                                                        title={`${t("Xóa dự án")} ${p.code}`}
                                                        className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : (
                            <div className="py-16 text-center text-gray-400">
                                {loading ? (
                                    <div className="flex flex-col items-center gap-3">
                                        <Loader2 size={40} className="animate-spin text-indigo-500" />
                                        <p className="text-xs font-black uppercase tracking-widest text-gray-400">{t("Đang tải dự án")}</p>
                                    </div>
                                ) : (
                                    <>
                                        <Package size={48} className="mx-auto mb-4 opacity-10" />
                                        <p className="text-sm font-bold uppercase tracking-widest opacity-30">{t("Chưa có Dự Án")}</p>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
            <dialog
                id="photo-dialog"
                className="m-auto bg-transparent p-0 backdrop:bg-black/90 backdrop:backdrop-blur-md rounded-lg max-w-4xl w-full outline-none"
                onClick={(e) => {
                    if (e.target === e.currentTarget)
                        (e.target as HTMLDialogElement).close();
                }}
            >
                <div className="flex flex-col items-center">
                    <div className="w-full flex items-center justify-between text-white p-2">
                        <span className="text-xs font-black uppercase tracking-wider font-mono">
                            {lightboxStartIndex + 1} / {lightboxImages.length}
                        </span>
                        <button
                            onClick={() =>
                                (
                                    document.getElementById(
                                        "photo-dialog",
                                    ) as HTMLDialogElement
                                )?.close()
                            }
                            className="p-2 hover:bg-white/10 rounded-full transition-all text-gray-300 hover:text-white cursor-pointer"
                        >
                            <X size={24} />
                        </button>
                    </div>
                    <div className="relative w-full flex items-center justify-center p-2">
                        {lightboxImages.length > 1 && (
                            <button
                                onClick={() =>
                                    setLightboxStartIndex(
                                        (prev) =>
                                            (prev - 1 + lightboxImages.length) %
                                            lightboxImages.length,
                                    )
                                }
                                className="absolute left-2 p-3 bg-black/50 hover:bg-black/70 text-white rounded-full transition-all border border-white/10 z-20 cursor-pointer"
                            >
                                <ChevronLeft size={28} />
                            </button>
                        )}
                        {lightboxImages[lightboxStartIndex] && (
                            <img
                                key={lightboxStartIndex}
                                src={lightboxImages[lightboxStartIndex]}
                                alt={`Ảnh ${lightboxStartIndex + 1}`}
                                className="max-w-full max-h-[80vh] object-contain rounded-lg shadow-2xl"
                            />
                        )}
                        {lightboxImages.length > 1 && (
                            <button
                                onClick={() =>
                                    setLightboxStartIndex(
                                        (prev) =>
                                            (prev + 1) % lightboxImages.length,
                                    )
                                }
                                className="absolute right-2 p-3 bg-black/50 hover:bg-black/70 text-white rounded-full transition-all border border-white/10 z-20 cursor-pointer"
                            >
                                <ChevronRight size={28} />
                            </button>
                        )}
                    </div>
                    {lightboxImages.length > 1 && (
                        <div className="flex gap-2 max-w-[85vw] overflow-x-auto py-2 px-4 bg-black/40 backdrop-blur-sm rounded-full border border-white/5 custom-scrollbar">
                            {lightboxImages.map((img, i) => (
                                <img
                                    key={i}
                                    src={img}
                                    alt={`Ảnh ${i + 1}`}
                                    className={`w-9 h-9 object-cover rounded-lg cursor-pointer border transition-all ${i === lightboxStartIndex ? "border-indigo-500 scale-105 ring-2 ring-indigo-500/30" : "border-white/10 opacity-60 hover:opacity-100"}`}
                                    onClick={() => setLightboxStartIndex(i)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </dialog>
        </>
    );
}
