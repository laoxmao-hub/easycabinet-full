/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import {
    Inbox,
    Truck,
    X,
    PlusCircle,
    ChevronRight,
    Loader2,
    Search,
    UploadCloud,
    FileSpreadsheet,
    ExternalLink,
} from "lucide-react";
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp } from "firebase/firestore";
import { useAuth } from "../lib/AuthContext";
import { useLanguage } from "../lib/LanguageContext";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { ProjectEntry, PKLOrder } from "../types";
import { formatProjectName } from "../lib/formatters";
import { sapXepMaDuAnTheoNgayTao } from "../lib/duAnCu";
import { locPhieuLenHangTheoKhach } from "../lib/phamViKhach";
import { useQuyen } from "../lib/phanQuyen";
import { PKLDetailScreen } from "../components/project/PKLDetailScreen";
import { PKLUploadModal } from "../components/project/PKLUploadModal";
import { PKL_UPLOADS_COLLECTION, type PklUpload } from "../lib/pklUpload";
import { HANG_CONT, LOAI_CONT, anhCont, type HangCont } from "../lib/pklContainer";
import { trongPhamViXuong, type PhamViXuong } from "../lib/xuongDoiTac";

interface LoadingScreenProps {
    projectEntries: ProjectEntry[];
    isGuest?: boolean;
    guestProjectCodes?: string[];
    /** Mở thẳng một phiếu lên hàng (điều hướng nội bộ từ chi tiết cấu kiện) */
    focusPklId?: string | null;
    /** Mã phiếu (PKL-…) khi bản ghi lịch sử thiếu pklId */
    focusPklCode?: string | null;
    /** Báo lên App mỗi lần mở/đóng phiếu — để đường dẫn có link phiếu (?nav=loading&pkl=…) */
    onPklOpenChange?: (id: string | null) => void;
    /** Tài khoản xưởng đối tác: chỉ phiếu lên hàng của xưởng mình */
    phamViXuong?: PhamViXuong | null;
}

export function LoadingScreen({ projectEntries, isGuest = false, guestProjectCodes = [], focusPklId = null, focusPklCode = null, onPklOpenChange, phamViXuong = null }: LoadingScreenProps) {
    const { user, userProfile } = useAuth();
    const { t } = useLanguage();
    const quyen = useQuyen();
    // Quyền tạo phiếu lên hàng (PKL): Admin, Phòng Kế hoạch hoặc vị trí được giao bước "Tạo phiếu lên hàng (PKL)"
    const laKeHoach = quyen.vaiTro.some(v => ['planning_manager', 'vt_truong_phong_ke_hoach', 'vt_nhan_vien_ke_hoach'].includes(v));
    const duocTaoPkl = !isGuest && (quyen.laAdmin || laKeHoach || quyen.duocDuyet('tao_phieu_len_hang'));
    const [pklLists, setPklLists] = useState<PKLOrder[]>([]);
    const [selectedPklId, setSelectedPklId] = useState<string | null>(null);
    const [showPklCreateModal, setShowPklCreateModal] = useState(false);

    // Mở/đóng phiếu: đổi state và báo lên App để đường dẫn luôn có link phiếu
    const moPhieuPkl = (id: string | null) => {
        setSelectedPklId(id);
        onPklOpenChange?.(id);
    };

    // Điều hướng nội bộ mở thẳng một phiếu: ưu tiên id, rồi tới mã phiếu
    useEffect(() => {
        if (focusPklId) { setSelectedPklId(focusPklId); return; }
        const ma = String(focusPklCode || "").trim();
        if (!ma) return;
        const tim = pklLists.find((p: any) => String(p.pklCode || "").trim() === ma || p.id === ma);
        if (tim?.id) setSelectedPklId(tim.id);
    }, [focusPklId, focusPklCode, pklLists]);
    const [loading, setLoading] = useState(false);

    const [pklProjectCodes, setPklProjectCodes] = useState<string[]>([]);
    const [pklBatchName, setPklBatchName] = useState("");
    const [pklVehicleInfo, setPklVehicleInfo] = useState("");
    const [pklNote, setPklNote] = useState("");
    // Loại + hãng container của phiếu lên hàng — dùng để vẽ hình cont + thanh tiến độ fill thùng
    const [pklContainerType, setPklContainerType] = useState<'20ft' | '40ft'>('40ft');
    const [pklContainerBrand, setPklContainerBrand] = useState<HangCont>('generic');

    // Phiếu PKL (Excel đóng gói) đã up — danh sách kiện chuẩn cho phiếu lên hàng
    const [pklUploads, setPklUploads] = useState<PklUpload[]>([]);
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [pklUploadId, setPklUploadId] = useState("");

    // Danh sách phiếu PKL đã up chỉ là tuỳ chọn: nếu collection chưa được cấp quyền
    // trên Firestore (hoặc mất mạng) thì coi như chưa có file nào. KHÔNG được ném lỗi
    // ở đây, vì lỗi đó làm hỏng cả trang Lên hàng và không tạo được phiếu mới.
    const [pklUploadError, setPklUploadError] = useState(false);

    // Tìm kiếm module theo tên
    const [moduleSearchTerm, setModuleSearchTerm] = useState("");
    const [allLoadingHistories, setAllLoadingHistories] = useState<any[]>([]);

    // Phiếu PKL đã up: nghe theo thời gian up mới nhất; lỗi quyền chỉ cảnh báo
    useEffect(() => {
        const unsub = onSnapshot(
            query(collection(db, PKL_UPLOADS_COLLECTION), orderBy("uploadedAt", "desc")),
            (snap) => {
                setPklUploadError(false);
                setPklUploads(snap.docs.map((d) => ({ id: d.id, ...d.data() } as PklUpload)));
            },
            (err) => {
                console.warn("[LÊN HÀNG] Không đọc được danh sách phiếu PKL đã up:", err);
                setPklUploads([]);
                setPklUploadError(true);
            },
        );
        return unsub;
    }, []);

    const selectedUpload = pklUploads.find((u) => u.id === pklUploadId) || null;

    useEffect(() => {
        const unsub = onSnapshot(collection(db, "loading_histories"), (snap) => {
            setAllLoadingHistories(
                snap.docs.map((d) => ({ id: d.id, ...d.data() } as any)),
            );
        });
        return unsub;
    }, []);

    const moduleSearchResults = useMemo(() => {
        if (!moduleSearchTerm.trim()) return [];
        const term = moduleSearchTerm.toLowerCase().trim();
        return allLoadingHistories
            .filter(
                (h) =>
                    h.packageName &&
                    h.packageName.toLowerCase().includes(term),
            )
            .sort((a: any, b: any) => {
                const tA = a.loadedAt?.seconds || 0;
                const tB = b.loadedAt?.seconds || 0;
                return tB - tA;
            });
    }, [moduleSearchTerm, allLoadingHistories]);

    useEffect(() => {
        if (!user) return;
        const q = query(
            collection(db, "loading"),
            orderBy("createdAt", "desc"),
        );
        const unsub = onSnapshot(
            q,
            (snapshot) => {
                let lists = snapshot.docs.map(
                    (docSnap) =>
                        ({ id: docSnap.id, ...docSnap.data() }) as PKLOrder,
                );
                // Guest: chỉ hiện phiếu lên hàng có chứa dự án được giao cho guest
                // (dùng chung hàm lọc với badge menu để hai nơi ra cùng số)
                if (isGuest) {
                    lists = locPhieuLenHangTheoKhach(lists, guestProjectCodes);
                }
                if (phamViXuong) lists = lists.filter(p => trongPhamViXuong(p, phamViXuong));
                setPklLists(lists);
            },
            (err) =>
                handleFirestoreError(err, OperationType.GET, "loading"),
        );
        return unsub;
    }, [user, isGuest, guestProjectCodes, phamViXuong]);

    const projects = sapXepMaDuAnTheoNgayTao(projectEntries).map((code) => {
        const entry = projectEntries.find((p) => p.projectCode === code);
        return {
            code,
            name: formatProjectName(entry?.projectName) || "Không tên",
        };
    });

    const selectedPkl = pklLists.find((p) => p.id === selectedPklId);
    if (selectedPkl) {
        return (
            <PKLDetailScreen
                pkl={selectedPkl}
                onBack={() => moPhieuPkl(null)}
                projectEntries={projectEntries}
                isGuest={isGuest}
            />
        );
    }

    const handleCreatePkl = async () => {
        if (!user || !duocTaoPkl) return;
        setLoading(true);
        try {
            const selectedProjList = projects.filter((p) =>
                pklProjectCodes.includes(p.code),
            );
            const projName =
                pklBatchName.trim() ||
                (selectedProjList.length === 1
                    ? selectedProjList[0].name
                    : "Nhiều Dự Án / Liên Kết");
            const finalProjectId =
                pklProjectCodes.length === 1
                    ? pklProjectCodes[0]
                    : "all";

            const dateStr = new Date()
                .toISOString()
                .slice(0, 10)
                .replace(/-/g, "");
            const randHex = Math.floor(1000 + Math.random() * 9000);
            const generatedCode = `PKL-${dateStr}-${randHex}`;

            const displayLabel = userProfile?.ten_that
                ? `${userProfile.ten_that} (${userProfile.chuc_danh || "NV"})`
                : user?.displayName || "Anonymous";

            const docRef = await addDoc(collection(db, "loading"), {
                pklCode: generatedCode,
                projectId: finalProjectId,
                projectCodes: pklProjectCodes.length > 0 ? pklProjectCodes : [],
                projectName: projName,
                vehicleInfo: pklVehicleInfo,
                containerType: pklContainerType,
                containerBrand: pklContainerBrand,
                note: pklNote,
                status: 'open',
                createdBy: displayLabel,
                createdById: user.uid,
                createdByEmail: user.email || "",
                ...(phamViXuong?.ids[0] ? { xuongDoiTacId: phamViXuong.ids[0] } : {}),
                createdAt: serverTimestamp(),
                packageIds: [],
                overallImages: [],
                uploadedPklId: selectedUpload?.id || "",
                uploadedPklFileName: selectedUpload?.fileName || "",
                uploadedPklTotalItems: selectedUpload?.totalItems || 0,
            });

            await addDoc(collection(db, "activities"), {
                userId: user.uid,
                userName: displayLabel,
                userEmail: user.email,
                action: "Tạo phiếu PKL",
                details: `Tạo phiếu PKL: ${generatedCode} xe ${pklVehicleInfo}`,
                projectCode: finalProjectId,
                timestamp: serverTimestamp(),
            });

            setShowPklCreateModal(false);
            setPklProjectCodes([]);
            setPklBatchName("");
            setPklVehicleInfo("");
            setPklNote("");
            setPklContainerType('40ft');
            setPklContainerBrand('generic');
            setPklUploadId("");
            moPhieuPkl(docRef.id);
        } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, "loading");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="space-y-6 py-4 lg:pb-8">
            {/* Header */}
            <div className="w-full flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-black text-slate-900 uppercase tracking-tight">
                        {t("Lên Hàng")}
                    </h1>
                    <p className="text-sm font-bold text-slate-400 uppercase tracking-widest mt-1">
                        {t("Quản lý phiếu xếp hàng (PKL)")}
                    </p>
                </div>
                    {!isGuest && (
                <div className="flex items-center gap-2">
                {duocTaoPkl && (
                <button
                    onClick={() => {
                        setPklProjectCodes([]);
                        setPklBatchName("");
                        setPklVehicleInfo("");
                        setPklNote("");
                        setPklUploadId("");
                        setPklContainerType('40ft');
                        setPklContainerBrand('generic');
                        setShowPklCreateModal(true);
                    }}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider shadow transition-all flex items-center cursor-pointer gap-1"
                >
                    <PlusCircle size={16} />
                    {t("Tạo PKL Mới")}
                </button>
                )}
                <button
                    onClick={() => setShowUploadModal(true)}
                    className="px-4 py-2 bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-black uppercase tracking-wider shadow-xs transition-all flex items-center cursor-pointer gap-1"
                >
                    <UploadCloud size={16} />
                    {t("Up PKL")}
                </button>
                </div>
                    )}
            </div>

            {/* Phiếu PKL (Excel đóng gói) đã up — danh sách kiện chuẩn cho phiếu lên hàng */}
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-xs">
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <FileSpreadsheet size={16} className="text-indigo-600" />
                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-600">
                            {t("Phiếu PKL đã up")}
                        </h3>
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-black">
                            {pklUploads.length}
                        </span>
                    </div>
                    {!isGuest && (
                        <button
                            onClick={() => setShowUploadModal(true)}
                            className="px-3 py-1.5 bg-white border border-slate-200 hover:border-indigo-200 hover:text-indigo-700 rounded-lg text-[10px] font-black uppercase tracking-wider text-slate-600 transition-colors cursor-pointer flex items-center gap-1"
                        >
                            <UploadCloud size={13} />
                            {t("Up PKL")}
                        </button>
                    )}
                </div>

                {pklUploads.length === 0 ? (
                    <p className="mt-3 text-[11px] font-bold text-slate-400">
                        {pklUploadError
                            ? t('Chưa đọc được danh sách phiếu PKL đã up (Firestore chưa cấp quyền cho collection pkl_uploads — nhờ quản trị bổ sung). Không chọn vẫn tạo được phiếu lên hàng.')
                            : t('Chưa có phiếu PKL nào được up. Bấm "Up PKL" để tải file Excel đóng gói lên.')}
                    </p>
                ) : (
                    <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                        {pklUploads.map((upload) => (
                            <div
                                key={upload.id}
                                className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-100 border border-slate-100"
                            >
                                <div className="min-w-0">
                                    <p className="text-xs font-black text-slate-800 truncate" title={upload.fileName}>
                                        {upload.fileName}
                                    </p>
                                    <p className="text-[10px] font-bold text-slate-500 mt-0.5 truncate">
                                        {upload.totalItems} {t("kiện")} · {(upload.projectCodes || []).join(", ") || t("Không rõ dự án")}
                                        {upload.uploadedBy ? ` · ${upload.uploadedBy}` : ""}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                {upload.fileUrl && (
                                    <a
                                        href={upload.fileUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-600 hover:text-indigo-700 hover:border-indigo-200 transition-colors"
                                    >
                                        <ExternalLink size={12} />
                                        {t("Xem file")}
                                    </a>
                                )}
                                {duocTaoPkl && (
                                <button
                                    onClick={() => {
                                        setPklUploadId(upload.id || "");
                                        const matched = (upload.projectCodes || [])
                                            .map((code) => projects.find((p) => p.code.toLowerCase().trim() === code.toLowerCase().trim())?.code)
                                            .filter(Boolean) as string[];
                                        if (matched.length > 0) setPklProjectCodes((prev) => Array.from(new Set([...prev, ...matched])));
                                        setShowPklCreateModal(true);
                                    }}
                                    className="px-2.5 py-1.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-700 text-[10px] font-black uppercase rounded-lg border border-indigo-200 transition-colors cursor-pointer shrink-0"
                                >
                                    {t("Dùng cho PKL")}
                                </button>
                                )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Ô tìm kiếm module */}
            <div className="bg-white border border-slate-100 rounded-xl p-4 shadow-xs">
                <div className="flex items-center gap-2">
                    <Search size={16} className="text-slate-400 shrink-0" />
                    <input
                        type="text"
                        placeholder={t("Tìm module theo tên để biết đang ở xe nào...")}
                        value={moduleSearchTerm}
                        onChange={(e) => setModuleSearchTerm(e.target.value)}
                        className="w-full bg-transparent text-sm font-bold text-slate-700 outline-none placeholder:text-slate-300"
                    />
                    {moduleSearchTerm && (
                        <button
                            onClick={() => setModuleSearchTerm("")}
                            className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                {moduleSearchTerm.trim() && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                        {moduleSearchResults.length === 0 ? (
                            <p className="text-xs text-slate-400 font-bold text-center py-4">
                                {t('Không tìm thấy module')} "{moduleSearchTerm}" {t('trong lịch sử lên xe')}
                            </p>
                        ) : (
                            <div className="space-y-2 max-h-[300px] overflow-y-auto">
                                <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t('Tìm thấy')} {moduleSearchResults.length} {t('kết quả')}
                                </p>
                                {moduleSearchResults.map((h: any) => (
                                    <div
                                        key={h.id}
                                        className="flex items-center justify-between p-3 bg-slate-100 rounded-lg border border-slate-100"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <p className="text-xs font-black text-slate-800 truncate">
                                                {h.packageName}
                                            </p>
                                            <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                                                {h.loadedAt
                                                    ? new Date(h.loadedAt.seconds * 1000).toLocaleString("vi-VN")
                                                    : ""}
                                            </p>
                                        </div>
                                        <button
                                            onClick={() => {
                                                const pkl = pklLists.find((p) => p.id === h.pklId);
                                                if (pkl) moPhieuPkl(pkl.id || null);
                                            }}
                                            className="ml-3 px-2.5 py-1 bg-indigo-100 hover:bg-indigo-200 text-indigo-700 text-[10px] font-black uppercase rounded-lg border border-indigo-200 transition-colors cursor-pointer shrink-0"
                                        >
                                            {t('Xe:')} {h.pklCode || "N/A"}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Mobile PKL List */}
            <div className="md:hidden space-y-3 font-sans">
                {pklLists.length > 0 ? (
                    pklLists.map((item) => (
                        <div
                            key={item.id}
                            onClick={() => moPhieuPkl(item.id || null)}
                            className="bg-white p-4 rounded-xl shadow-xs border border-slate-100 active:bg-gray-100 transition-all flex justify-between items-center cursor-pointer"
                        >
                            <div className="flex items-start space-x-3 min-w-0">
                                <div className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center bg-indigo-100 text-indigo-600">
                                    <Truck size={20} />
                                </div>
                                <div className="min-w-0">
                                    <h4 className="text-sm font-black text-slate-900 truncate">
                                        {item.projectName}
                                    </h4>
                                    <p className="text-xs text-slate-500 font-bold mt-0.5 truncate">
                                        {item.pklCode}
                                    </p>
                                    <div className="flex items-center space-x-2 mt-1">
                                        <span className="text-[9px] font-mono text-gray-500 bg-slate-100 px-1.5 py-0.5 rounded uppercase">
                                            {t('Xe:')} {item.vehicleInfo || "N/A"}
                                        </span>
                                        <span className="text-[9px] text-slate-400 font-black">
                                            {((item as any).manualItems || []).length + ((item as any).scanQRItems || []).length} {t('Kiện')}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <ChevronRight
                                size={18}
                                className="text-gray-300 ml-2 shrink-0"
                            />
                        </div>
                    ))
                ) : (
                    <div className="py-12 text-center bg-white rounded-xl border border-dashed border-gray-200">
                        <Inbox
                            size={40}
                            className="mx-auto mb-2 opacity-15 text-slate-400"
                        />
                        <p className="text-[10px] font-black uppercase text-slate-400">
                            {t("Chưa có phiếu PKL nào")}
                        </p>
                    </div>
                )}
            </div>

            {/* Desktop PKL List */}
            <div className="hidden md:block bg-white rounded-xl border border-slate-100 shadow-xs overflow-hidden font-sans">
                <div className="px-5 py-4 border-b border-slate-100 bg-slate-100/50">
                    <h3 className="text-xs font-black uppercase text-slate-500 tracking-wider">
                        {t("Danh Sách Packing List (PKL)")}
                    </h3>
                </div>

                <div className="p-0 overflow-x-auto">
                    {pklLists.length > 0 ? (
                        <table className="w-full text-left border-collapse min-w-[750px] font-sans">
                            <thead>
                                <tr className="bg-slate-100/30 border-b border-slate-100 text-[11px] font-black uppercase text-slate-400 tracking-wider">
                                    <th className="px-5 py-3">{t("Tên Đợt Hàng")}</th>
                                    <th className="px-5 py-3">{t("Mã PKL")}</th>
                                    <th className="px-5 py-3">{t("Phương Tiện")}</th>
                                    <th className="px-5 py-3">{t("Số lượng bốc")}</th>
                                    <th className="px-5 py-3">{t("Người lập")}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-sm">
                                {pklLists.map((item) => (
                                    <tr
                                        key={item.id}
                                        className="hover:bg-slate-100/50 transition-colors cursor-pointer"
                                        onClick={() =>
                                            moPhieuPkl(item.id || null)
                                        }
                                    >
                                        <td className="px-5 py-4 font-bold text-slate-800">
                                            {item.projectName}
                                        </td>
                                        <td className="px-5 py-4 font-mono text-xs text-slate-400">
                                            {item.pklCode}
                                        </td>
                                        <td className="px-5 py-4 font-medium text-slate-700">
                                            {item.vehicleInfo || `-${t("Chưa rõ")}`}
                                        </td>
                                        <td className="px-5 py-4 font-black text-slate-900">
                                            {((item as any).manualItems || []).length + ((item as any).scanQRItems || []).length} {t("Kiện")}
                                        </td>
                                        <td className="px-5 py-4 text-xs font-bold text-slate-500">
                                            {item.createdBy}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <div className="py-16 text-center text-slate-500 bg-white font-sans">
                            <Inbox
                                size={48}
                                className="mx-auto mb-3 opacity-15 text-slate-400"
                            />
                            <p className="text-xs font-extrabold uppercase tracking-widest text-slate-400">
                                {t("Không tìm thấy phiếu PKL nào")}
                            </p>
                            <p className="text-[10px] text-slate-400 font-bold mt-1.5">
                                {t('Bấm nút "Tạo PKL Mới" ở góc phải để bắt đầu xếp hàng')}
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal Tạo Mới PKL */}
            {duocTaoPkl && showPklCreateModal && (
                <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white border border-slate-105 rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col font-sans">
                        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">
                                {t("Tạo Phiếu Lên Hàng (PKL)")}
                            </h3>
                            <button
                                onClick={() => setShowPklCreateModal(false)}
                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Chọn Dự Án (1 hoặc nhiều)")}
                                </label>
                                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1 max-h-48 overflow-y-auto">
                                    {projects.map((proj) => {
                                        const isChecked = pklProjectCodes.includes(proj.code);
                                        return (
                                            <label key={proj.code} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={isChecked}
                                                    onChange={(e) => {
                                                        if (e.target.checked) {
                                                            setPklProjectCodes((prev) => [...prev, proj.code]);
                                                        } else {
                                                            setPklProjectCodes((prev) => prev.filter((c) => c !== proj.code));
                                                        }
                                                    }}
                                                    className="w-4 h-4 accent-indigo-600"
                                                />
                                                <span className="text-sm font-bold text-slate-700 uppercase">
                                                    {proj.code} - {proj.name}
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                                <p className="text-[10px] text-slate-400 font-medium">
                                    {t("Khi chọn 1 hoặc nhiều dự án, quét QR / thêm thủ công sẽ chỉ truy xuất kiện thuộc các dự án này.")}
                                </p>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Loại Container")}
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    {LOAI_CONT.map((loai) => {
                                        const active = pklContainerType === loai;
                                        return (
                                            <button
                                                key={loai}
                                                type="button"
                                                onClick={() => setPklContainerType(loai)}
                                                className={`rounded-lg border p-2 transition-all cursor-pointer ${active ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-200'}`}
                                            >
                                                <img src={anhCont(loai, pklContainerBrand)} alt={loai} className="w-full h-12 object-contain" />
                                                <span className={`mt-1 block text-center text-[10px] font-black uppercase tracking-wider ${active ? 'text-indigo-700' : 'text-slate-500'}`}>
                                                    {t(loai === '20ft' ? 'Cont 20ft' : 'Cont 40ft')}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Hãng Container")}
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    {HANG_CONT.map((hang) => {
                                        const active = pklContainerBrand === hang.ma;
                                        return (
                                            <button
                                                key={hang.ma}
                                                type="button"
                                                onClick={() => setPklContainerBrand(hang.ma)}
                                                className={`rounded-lg border p-2 transition-all cursor-pointer ${active ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-indigo-200'}`}
                                            >
                                                <img src={anhCont(pklContainerType, hang.ma)} alt={hang.ten} className="w-full h-12 object-contain" />
                                                <span className={`mt-1 block text-center text-[10px] font-black uppercase tracking-wider ${active ? 'text-indigo-700' : 'text-slate-500'}`}>
                                                    {t(hang.ten)}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Phiếu PKL đã up (không bắt buộc)")}
                                </label>
                                <select
                                    value={pklUploadId}
                                    onChange={(e) => {
                                        const value = e.target.value;
                                        setPklUploadId(value);
                                        const upload = pklUploads.find((u) => u.id === value);
                                        if (upload?.projectCodes?.length) {
                                            const matched = upload.projectCodes
                                                .map((code) => projects.find((p) => p.code.toLowerCase().trim() === code.toLowerCase().trim())?.code)
                                                .filter(Boolean) as string[];
                                            if (matched.length > 0) {
                                                setPklProjectCodes((prev) => Array.from(new Set([...prev, ...matched])));
                                            }
                                        }
                                    }}
                                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none cursor-pointer"
                                >
                                    <option value="">{t("— Chọn phiếu PKL đã up —")}</option>
                                    {pklUploads.map((upload) => (
                                        <option key={upload.id} value={upload.id}>
                                            {upload.fileName} · {upload.totalItems} {t("kiện")}
                                            {upload.projectCodes && upload.projectCodes.length > 0 ? ` · ${upload.projectCodes.join(", ")}` : ""}
                                        </option>
                                    ))}
                                </select>
                                {pklUploads.length === 0 ? (
                                    <p className="text-[10px] font-bold text-slate-500">
                                        {pklUploadError
                                            ? t('Chưa đọc được danh sách phiếu PKL đã up (Firestore chưa cấp quyền cho collection pkl_uploads — nhờ quản trị bổ sung). Không chọn vẫn tạo được phiếu lên hàng.')
                                            : t('Chưa có phiếu PKL nào được up. Vẫn tạo phiếu bình thường được — khi đó quét QR chỉ ghi nhận kiện lên xe, không đối chiếu danh sách chuẩn.')}
                                    </p>
                                ) : !selectedUpload ? (
                                    <p className="text-[10px] font-bold text-slate-500">
                                        {t("Không chọn phiếu PKL vẫn tạo được phiếu lên hàng. Chọn phiếu PKL đã up nếu muốn đối chiếu danh sách kiện chuẩn khi quét QR.")}
                                    </p>
                                ) : (
                                    <p className="text-[10px] font-medium text-slate-500">
                                        {t("Danh sách chuẩn")}: {selectedUpload.totalItems} {t("kiện")} — {t("quét QR sẽ đối chiếu với file này")}.
                                    </p>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Tên Đợt Hàng")}
                                </label>
                                <input
                                    type="text"
                                    placeholder={t("Để trống sẽ lấy tên dự án")}
                                    value={pklBatchName}
                                    onChange={(e) =>
                                        setPklBatchName(e.target.value)
                                    }
                                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Thông Tin Xe Vận Chuyển")}
                                </label>
                                <input
                                    type="text"
                                    placeholder={t("VD: Xe tải 5T - BKS 29C-123.45")}
                                    value={pklVehicleInfo}
                                    onChange={(e) =>
                                        setPklVehicleInfo(e.target.value)
                                    }
                                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-bold focus:ring-2 focus:ring-indigo-500 focus:outline-none font-sans"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-slate-400 tracking-wider">
                                    {t("Ghi Chú")}
                                </label>
                                <textarea
                                    placeholder={t("VD: Giao hàng đợt 1...")}
                                    value={pklNote}
                                    onChange={(e) => setPklNote(e.target.value)}
                                    rows={2}
                                    className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                />
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex flex-col gap-2">
                            {(() => {
                                const thieu = [
                                    pklProjectCodes.length === 0 ? t('chọn ít nhất 1 dự án') : '',
                                    !pklVehicleInfo.trim() ? t('thông tin xe vận chuyển') : '',
                                ].filter(Boolean);
                                if (thieu.length === 0) return null;
                                return (
                                    <p className="text-[10px] font-bold text-amber-700 text-right">
                                        {t('Còn thiếu:')} {thieu.join(', ')}
                                    </p>
                                );
                            })()}
                            <div className="flex items-center justify-end gap-3">
                            <button
                                onClick={() => setShowPklCreateModal(false)}
                                className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                                {t("HỦY")}
                            </button>
                            <button
                                onClick={handleCreatePkl}
                                disabled={loading || !pklVehicleInfo.trim() || pklProjectCodes.length === 0}
                                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs rounded-lg shadow active:scale-95 disabled:opacity-100 flex items-center justify-center gap-1 cursor-pointer"
                            >
                                {loading ? (
                                    <Loader2
                                        size={14}
                                        className="animate-spin"
                                    />
                                ) : (
                                    t("XÁC NHẬN")
                                )}
                            </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showUploadModal && (
                <PKLUploadModal
                    onClose={() => setShowUploadModal(false)}
                    onUploaded={(upload) => {
                        if (upload.id) setPklUploadId(upload.id);
                    }}
                />
            )}
        </div>
    );
}
