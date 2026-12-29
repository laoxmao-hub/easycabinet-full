import { guardFirestore, guardFirestoreSilent } from '../../lib/firebaseSafe';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
    X,
    RefreshCw,
    Loader2,
    Search,
    AlertCircle,
    Package,
} from "lucide-react";
import {
    collection,
    getDocs,
    getDoc,
    writeBatch,
    doc,
    updateDoc,
    serverTimestamp,
    addDoc,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../../lib/firebase";
import { tenVatTu } from "../../lib/tenVatTu";
import { taiTatCaVatTu } from "../../lib/materialSources";
import { findProjectConfigId } from "../../lib/dualWrite";
import { useAuth } from "../../lib/AuthContext";

interface WarehouseMaterial {
    id?: string;
    code: string;
    name: string;
    unit: string;
    category: string;
    currentStock: number;
}

export interface SyncAccessoryItem {
    name: string;
    total: number;
    materialCode?: string;
    materialName?: string;
    materialUnit?: string;
}

interface SyncAccessoryMaterialsModalProps {
    isOpen: boolean;
    onClose: () => void;
    projectCode: string;
    projectName: string;
    accessories: SyncAccessoryItem[];
    /** Vật tư ván (projectPanels / panels trên module) — xử lý như phụ kiện */
    panels?: SyncAccessoryItem[];
    onSuccess: (msg: string) => void;
}

interface SyncRow {
    name: string;
    total: number;
    code: string;
    materialName: string;
    unit: string;
    source: "existing" | "auto" | "manual" | "empty";
}

// Chuẩn hóa tên để so khớp: bỏ dấu, lowercase, gộp khoảng trắng, bỏ ký tự đặc biệt
const normalize = (s: string) =>
    (s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

// Tự động tìm vật tư kho khớp theo tên phụ kiện (ưu tiên nhóm "Phụ kiện")
function findBestMaterial(
    accName: string,
    materials: WarehouseMaterial[],
): WarehouseMaterial | null {
    const target = normalize(accName);
    if (!target || materials.length === 0) return null;

    const candidates = materials.filter((m) => {
        const mn = normalize(m.name);
        if (!mn) return false;
        return (
            mn === target ||
            (target.length >= 3 && (mn.includes(target) || target.includes(mn)))
        );
    });
    if (candidates.length === 0) return null;

    return [...candidates].sort((a, b) => {
        const aPk = normalize(a.category).includes("phu kien") ? 0 : 1;
        const bPk = normalize(b.category).includes("phu kien") ? 0 : 1;
        if (aPk !== bPk) return aPk - bPk;
        const aExact = normalize(a.name) === target ? 0 : 1;
        const bExact = normalize(b.name) === target ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return normalize(a.name).length - normalize(b.name).length;
    })[0];
}

function buildRows(
    accessories: SyncAccessoryItem[],
    materials: WarehouseMaterial[],
): SyncRow[] {
    return accessories.map((a) => {
        const existingCode = (a.materialCode || "").trim().toUpperCase();
        if (existingCode) {
            const found = materials.find(
                (m) => m.code.toUpperCase() === existingCode,
            );
            return {
                name: a.name,
                total: a.total,
                code: existingCode,
                materialName: a.materialName || found?.name || "",
                unit: a.materialUnit || found?.unit || "",
                source: "existing",
            };
        }
        const match = findBestMaterial(a.name, materials);
        if (match) {
            return {
                name: a.name,
                total: a.total,
                code: match.code,
                materialName: match.name,
                unit: match.unit,
                source: "auto",
            };
        }
        return {
            name: a.name,
            total: a.total,
            code: "",
            materialName: "",
            unit: "",
            source: "empty",
        };
    });
}

export function SyncAccessoryMaterialsModal({
    isOpen,
    onClose,
    projectCode,
    projectName,
    accessories,
    panels,
    onSuccess,
}: SyncAccessoryMaterialsModalProps) {
    const { user, userProfile } = useAuth();
    const [materials, setMaterials] = useState<WarehouseMaterial[]>([]);
    const [loadingMaterials, setLoadingMaterials] = useState(false);
    const [rows, setRows] = useState<SyncRow[]>([]);
    const [openRow, setOpenRow] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [errorText, setErrorText] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setLoadingMaterials(true);
        setErrorText(null);
        setOpenRow(null);
        // Gộp cả 3 nguồn: kh_inventory + kh_materials + materials
        taiTatCaVatTu<WarehouseMaterial>()
            .then((list) => {
                if (cancelled) return;
                setMaterials(list as WarehouseMaterial[]);
                // Gộp phụ kiện + vật tư ván (bỏ trùng theo tên — mapping ghi theo tên)
                const merged: SyncAccessoryItem[] = [...accessories];
                const seen = new Set(accessories.map((a) => a.name));
                (panels || []).forEach((p) => {
                    if (!p?.name || seen.has(p.name)) return;
                    seen.add(p.name);
                    merged.push(p);
                });
                setRows(buildRows(merged, list));
            })
            .catch((err) => {
                console.error("Lỗi khi tải danh mục vật tư kho:", err);
                if (!cancelled)
                    setErrorText(
                        "Không thể tải danh mục vật tư kho. Vui lòng thử lại.",
                    );
            })
            .finally(() => {
                if (!cancelled) setLoadingMaterials(false);
            });
        // Chỉ build lại rows khi mở modal — không làm mất thao tác nhập tay của user
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    const updateRow = (name: string, patch: Partial<SyncRow>) => {
        setRows((prev) =>
            prev.map((r) => (r.name === name ? { ...r, ...patch } : r)),
        );
    };

    const handleCodeChange = (row: SyncRow, value: string) => {
        const code = value.toUpperCase();
        const found = materials.find(
            (m) => m.code.toUpperCase() === code.toUpperCase(),
        );
        if (found) {
            updateRow(row.name, {
                code: found.code,
                materialName: found.name,
                unit: found.unit,
                source: "manual",
            });
        } else {
            updateRow(row.name, {
                code,
                materialName: "",
                unit: "",
                source: code.trim() ? "manual" : "empty",
            });
        }
    };

    const suggestions = useMemo(() => {
        const open = rows.find((r) => r.name === openRow);
        if (!open) return [];
        const q = normalize(open.code);
        const filtered = materials.filter((m) => {
            if (!q) return true;
            return (
                m.code.toLowerCase().includes(q) ||
                normalize(m.name).includes(q)
            );
        });
        return [...filtered]
            .sort((a, b) => {
                const aPk = normalize(a.category).includes("phu kien") ? 0 : 1;
                const bPk = normalize(b.category).includes("phu kien") ? 0 : 1;
                if (aPk !== bPk) return aPk - bPk;
                return String(normalize(a.name) || '').localeCompare(String(normalize(b.name) || ''));
            })
            .slice(0, 6);
    }, [openRow, rows, materials]);

    const autoCount = rows.filter(
        (r) => r.source === "auto" || r.source === "existing",
    ).length;
    const manualCount = rows.filter((r) => r.source === "manual").length;
    const emptyCount = rows.filter((r) => r.source === "empty").length;

    const handleSave = async () => {
        const mapping = new Map<
            string,
            { code: string; name: string; unit: string }
        >();
        // Key chuẩn hóa HOA để khớp tên ván/phụ kiện không phân biệt hoa thường
        rows.forEach((r) => {
            const code = r.code.trim().toUpperCase();
            if (!code) return;
            mapping.set(String(r.name || "").trim().toUpperCase(), {
                code,
                name: r.materialName.trim(),
                unit: r.unit.trim(),
            });
        });
        if (mapping.size === 0) {
            setErrorText(
                "Vui lòng nhập ít nhất một mã vật tư để đồng bộ.",
            );
            return;
        }
        setSaving(true);
        try {
            const configId =
                (await findProjectConfigId(projectCode)) || projectCode;
            const snap = await guardFirestore(getDocs(
                collection(db, "projectConfigs", configId, "modules"),
            ), { operation: 'getDocs', path: 'projectConfigs' });
            const batch = writeBatch(db);
            snap.docs.forEach((docSnap) => {
                const data = docSnap.data();
                const accessoriesArr: any[] = data.accessories || [];
                let changed = false;
                const next = accessoriesArr.map((a: any) => {
                    const m = mapping.get(String(a?.name || "").trim().toUpperCase());
                    if (m) {
                        changed = true;
                        return {
                            ...a,
                            materialCode: m.code,
                            materialName: m.name,
                            materialUnit: m.unit,
                        };
                    }
                    return a;
                });
                const updatePayload: Record<string, any> = {};
                if (changed) updatePayload.accessories = next;

                // VẬT TƯ VÁN (panels legacy trên module) — xử lý như phụ kiện
                const panelsArr: any[] = data.panels || [];
                let panelsChanged = false;
                const nextPanels = panelsArr.map((p: any) => {
                    const m = mapping.get(String(p?.name || "").trim().toUpperCase());
                    if (m) {
                        panelsChanged = true;
                        return {
                            ...p,
                            materialCode: m.code,
                            materialName: m.name,
                            materialUnit: m.unit,
                        };
                    }
                    return p;
                });
                if (panelsChanged) updatePayload.panels = nextPanels;

                // VÁN THEO BOM (panelMaterials trên module) — cùng xử lý
                const bomPanelsArr: any[] = data.panelMaterials || [];
                let bomPanelsChanged = false;
                const nextBomPanels = bomPanelsArr.map((p: any) => {
                    const m = mapping.get(String(p?.name || "").trim().toUpperCase());
                    if (m) {
                        bomPanelsChanged = true;
                        return {
                            ...p,
                            materialCode: m.code,
                            materialName: m.name,
                            materialUnit: m.unit,
                        };
                    }
                    return p;
                });
                if (bomPanelsChanged) updatePayload.panelMaterials = nextBomPanels;

                if (Object.keys(updatePayload).length > 0) {
                    batch.update(docSnap.ref, updatePayload);
                }
            });
            await batch.commit();

            // VÁN CẤP DỰ ÁN (projectPanels trên projectConfig) — ghi mã kho như phụ kiện
            try {
                const cfgRef = doc(db, "projectConfigs", configId);
                const cfgSnap = await guardFirestore(getDoc(cfgRef), {
                    operation: "getDoc",
                    path: "projectConfigs",
                });
                const cfgPanels: any[] = cfgSnap.exists()
                    ? (cfgSnap.data() as any).projectPanels || []
                    : [];
                let cfgChanged = false;
                const nextCfgPanels = cfgPanels.map((p: any) => {
                    const m = mapping.get(String(p?.name || "").trim().toUpperCase());
                    if (m) {
                        cfgChanged = true;
                        return {
                            ...p,
                            materialCode: m.code,
                            materialName: m.name,
                            materialUnit: m.unit,
                        };
                    }
                    return p;
                });
                await updateDoc(cfgRef, {
                    ...(cfgChanged ? { projectPanels: nextCfgPanels } : {}),
                    _lastModuleUpdate: serverTimestamp(),
                });
            } catch {
                // projectPanels là dữ liệu cũ (dự án chưa có) — bỏ qua, không chặn đồng bộ
            }
            await guardFirestore(addDoc(collection(db, "activities"), {
                userId: user?.uid || "",
                userName: userProfile?.ten_that || "Anonymous",
                userEmail: user?.email || "",
                action: "Đồng bộ vật tư kho phụ kiện & ván",
                details: `Đồng bộ ${mapping.size} loại vật tư (phụ kiện + ván) → vật tư kho (kh_inventory) cho dự án ${projectCode}`,
                projectCode,
                timestamp: serverTimestamp(),
            }), { operation: 'addDoc', path: 'activities' });
            onSuccess(
                `Đã đồng bộ vật tư kho cho ${mapping.size} loại vật tư (phụ kiện + ván) của dự án ${projectCode}.`,
            );
            onClose();
        } catch (e: any) {
            console.error("Lỗi khi đồng bộ vật tư kho:", e);
            handleFirestoreError(e, OperationType.UPDATE, "projects");
        } finally {
            setSaving(false);
        }
    };

    const statusChip = (row: SyncRow) => {
        if (row.source === "auto")
            return (
                <span className="text-[8px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-100 px-2 py-1 rounded-lg border border-emerald-200">
                    Tự khớp
                </span>
            );
        if (row.source === "existing")
            return (
                <span className="text-[8px] font-black uppercase tracking-widest text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg border border-indigo-200">
                    Đã đồng bộ
                </span>
            );
        if (row.source === "manual")
            return (
                <span className="text-[8px] font-black uppercase tracking-widest text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg border border-indigo-200">
                    Nhập tay
                </span>
            );
        return (
            <span className="text-[8px] font-black uppercase tracking-widest text-amber-700 bg-amber-100 px-2 py-1 rounded-lg border border-amber-200">
                Chưa khớp
            </span>
        );
    };

    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
                <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 10 }}
                    className="w-full max-w-2xl bg-white rounded-lg border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
                >
                    {/* Header */}
                    <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-100">
                        <div className="flex items-center gap-2.5">
                            <RefreshCw size={18} className="text-indigo-600" />
                            <div>
                                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                                    Đồng bộ vật tư kho
                                </h3>
                                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                                    Dự án: {projectName} ({projectCode})
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-1.5 text-slate-500 hover:text-slate-700 bg-white hover:bg-slate-200 rounded-lg transition-all"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                        {errorText && (
                            <div className="p-3 bg-rose-100 border border-rose-200 text-rose-700 rounded-lg flex items-start gap-2.5 text-xs font-bold">
                                <AlertCircle
                                    size={15}
                                    className="mt-0.5 shrink-0"
                                />
                                <span>{errorText}</span>
                            </div>
                        )}

                        <div className="p-3.5 bg-indigo-100 border border-indigo-200 rounded-lg text-[10.5px] leading-relaxed text-slate-700">
                            <p className="font-extrabold uppercase text-indigo-700 flex items-center gap-1.5 tracking-wider mb-1">
                                <Package size={13} /> HƯỚNG DẪN ĐỒNG BỘ
                            </p>
                            <p>
                                Hệ thống tự động tìm vật tư trong kho (
                                <span className="font-mono">kh_inventory</span>)
                                khớp theo tên phụ kiện. Nếu không tìm thấy, ô mã
                                vật tư sẽ để trống — vui lòng nhập mã vật tư (
                                <span className="font-mono">MAT-XXXXX</span>)
                                thủ công hoặc gõ tên vật tư để chọn từ danh sách
                                gợi ý.
                            </p>
                        </div>

                        {loadingMaterials ? (
                            <div className="flex items-center justify-center gap-2 py-10 text-slate-500 text-xs font-black uppercase tracking-widest">
                                <Loader2 size={16} className="animate-spin" />
                                Đang tải vật tư kho...
                            </div>
                        ) : rows.length === 0 ? (
                            <div className="p-8 text-center rounded-lg border border-dashed border-slate-200 text-slate-500 italic text-xs uppercase tracking-widest font-black">
                                Không có phụ kiện nào để đồng bộ
                            </div>
                        ) : (
                            <>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                                        Kết quả:
                                    </span>
                                    <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-100 px-2 py-1 rounded-lg border border-emerald-200">
                                        {autoCount} tự động
                                    </span>
                                    {manualCount > 0 && (
                                        <span className="text-[9px] font-black uppercase tracking-widest text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg border border-indigo-200">
                                            {manualCount} nhập tay
                                        </span>
                                    )}
                                    {emptyCount > 0 && (
                                        <span className="text-[9px] font-black uppercase tracking-widest text-amber-700 bg-amber-100 px-2 py-1 rounded-lg border border-amber-200">
                                            {emptyCount} chưa khớp
                                        </span>
                                    )}
                                </div>

                                <div className="space-y-3">
                                    {rows.map((row) => (
                                        <div
                                            key={row.name}
                                            className="border border-slate-200 rounded-lg p-3 bg-white"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-[12px] font-black text-slate-800 uppercase tracking-tight leading-tight break-words">
                                                        {row.name}
                                                    </p>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider mt-0.5">
                                                        SL cần:{" "}
                                                        <span className="text-slate-700">
                                                            {row.total}
                                                        </span>
                                                    </p>
                                                </div>
                                                {statusChip(row)}
                                            </div>
                                            <div className="mt-2.5 relative">
                                                <div className="flex items-center gap-2">
                                                    <div className="relative flex-1">
                                                        <Search
                                                            size={13}
                                                            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                                                        />
                                                        <input
                                                            value={row.code}
                                                            onChange={(e) =>
                                                                handleCodeChange(
                                                                    row,
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            onFocus={() =>
                                                                setOpenRow(
                                                                    row.name,
                                                                )
                                                            }
                                                            placeholder="MAT-XXXXX (nhập thủ công)"
                                                            className="w-full bg-slate-100 border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-xs font-black text-slate-900 font-mono outline-none focus:border-indigo-600 transition-all placeholder:italic placeholder:text-slate-400 placeholder:font-sans"
                                                        />
                                                    </div>
                                                    {tenVatTu(row.code, row.materialName) && (
                                                        <span className="text-[9px] font-black text-slate-500 truncate max-w-[160px]">
                                                            {tenVatTu(row.code, row.materialName)}
                                                            {row.unit
                                                                ? ` (${row.unit})`
                                                                : ""}
                                                        </span>
                                                    )}
                                                </div>
                                                {openRow === row.name &&
                                                    suggestions.length > 0 && (
                                                        <>
                                                            <div
                                                                className="fixed inset-0 z-10"
                                                                onClick={() =>
                                                                    setOpenRow(
                                                                        null,
                                                                    )
                                                                }
                                                            />
                                                            <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
                                                                {suggestions.map(
                                                                    (m) => (
                                                                        <button
                                                                            key={
                                                                                m.code
                                                                            }
                                                                            type="button"
                                                                            onClick={() => {
                                                                                updateRow(
                                                                                    row.name,
                                                                                    {
                                                                                        code: m.code,
                                                                                        materialName:
                                                                                            m.name,
                                                                                        unit: m.unit,
                                                                                        source: "manual",
                                                                                    },
                                                                                );
                                                                                setOpenRow(
                                                                                    null,
                                                                                );
                                                                            }}
                                                                            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100 transition-colors border-b border-slate-100 last:border-b-0 cursor-pointer"
                                                                        >
                                                                            <span className="min-w-0">
                                                                                <span className="block text-[10px] font-black text-slate-800 font-mono truncate">
                                                                                    {
                                                                                        m.code
                                                                                    }
                                                                                </span>
                                                                                <span className="block text-[9px] font-bold text-slate-500 truncate">
                                                                                    {
                                                                                        m.name
                                                                                    }
                                                                                </span>
                                                                            </span>
                                                                            <span className="flex items-center gap-1.5 shrink-0">
                                                                                <span className="text-[9px] font-black text-slate-400">
                                                                                    Tồn:{" "}
                                                                                    {
                                                                                        m.currentStock
                                                                                    }
                                                                                </span>
                                                                                <span className="text-[8px] font-black uppercase text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-lg border border-slate-200">
                                                                                    {
                                                                                        m.unit
                                                                                    }
                                                                                </span>
                                                                            </span>
                                                                        </button>
                                                                    ),
                                                                )}
                                                            </div>
                                                        </>
                                                    )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>

                    {/* Footer */}
                    <div className="px-6 py-4 border-t border-slate-200 bg-slate-100 flex justify-end gap-3 shrink-0">
                        <button
                            onClick={onClose}
                            disabled={saving}
                            className="px-4 py-2 text-xs font-black text-slate-500 hover:text-slate-800 transition-all uppercase tracking-widest cursor-pointer disabled:opacity-60"
                        >
                            Hủy bỏ
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={saving || rows.length === 0}
                            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                        >
                            {saving ? (
                                <>
                                    <Loader2
                                        size={14}
                                        className="animate-spin"
                                    />
                                    Đang lưu...
                                </>
                            ) : (
                                <>
                                    <RefreshCw size={14} />
                                    Lưu đồng bộ
                                </>
                            )}
                        </button>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
