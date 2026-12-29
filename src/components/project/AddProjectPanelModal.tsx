import { guardFirestore, guardFirestoreSilent } from '../../lib/firebaseSafe';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Loader2, Plus, Save, Search, Trash2 } from "lucide-react";
import {
    addDoc,
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    updateDoc,
    where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../../lib/firebase";
import { findProjectConfigId } from "../../lib/dualWrite";
import { useAuth } from "../../lib/AuthContext";
import { useBangQuyDoiMaVatTu } from "../../lib/maVatTuHienThi";
import { locVatTuTheoBoLoc } from "../../lib/locVatTu";
import { taiTatCaVatTu } from "../../lib/materialSources";
import MaVatTuCopy from "../MaVatTuCopy";
import { ThanhLocVatTu, useBoLocVatTu } from "../ThanhLocVatTu";
import {
    matchSearchText,
    normalizeSearchText,
    rankSearchMatches,
    round1,
    fmt1,
} from "../../lib/formatters";

/**
 * Modal THÊM VẬT TƯ DỰ ÁN (tab Vật Tư) — dạng form nhập hàng LOẠT theo mẫu
 * phiếu nhập kho bên Kho Hàng: ô tìm kiếm vật tư (Enter/↑/↓ để thêm dòng),
 * bảng danh sách vật tư với số lượng riêng từng dòng, lưu một lần vào
 * projectPanels[] trên document projectConfigs/{configId}.
 *
 * - Chọn vật tư BẤT KỲ từ kho hàng kh_inventory (không giới hạn nhóm Ván).
 * - Dòng trùng tên vật tư đã có trong dự án → cộng dồn số lượng.
 * - Số "Đã xuất" tự đồng bộ khi thủ kho xuất hàng bên Kho Hàng.
 */

type Row = {
    key: string;
    name: string;
    quantity: number;
    code?: string;
    materialName?: string;
    materialUnit?: string;
};

export default function AddProjectPanelModal({
    projectCode,
    projectEntries,
    onClose,
}: {
    projectCode: string;
    projectEntries: any[];
    onClose: () => void;
}) {
    const { user, userProfile } = useAuth();
    const { maHienThi } = useBangQuyDoiMaVatTu();
    const [rows, setRows] = useState<Row[]>([]);
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [highlight, setHighlight] = useState(0);
    const searchRef = useRef<HTMLDivElement>(null);
    const locRef = useRef<HTMLDivElement>(null);

    // Danh mục vật tư từ kho hàng (kh_inventory)
    const [inventoryItems, setInventoryItems] = useState<
        { name: string; code: string; unit: string; currentStock?: number; category?: string; phanNhom?: string; brand?: string; maThuongHieu?: string; quyCach?: string; beMat?: string; loaiKho?: string; maMoi?: string; maCu?: string }[]
    >([]);
    // Bộ lọc dùng chung lấy từ Danh Mục Vật Tư trung tâm
    const { boLoc, setBoLoc } = useBoLocVatTu(inventoryItems);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                // Lấy TOÀN BỘ vật tư trong kho (không lọc status — một số vật tư như ván
                // không có field status hoặc status khác 'active')
                // Gộp cả 3 nguồn: kh_inventory + kh_materials + materials
                const listAll = await taiTatCaVatTu();
                if (cancelled) return;
                const items: {
                    name: string;
                    code: string;
                    unit: string;
                    currentStock?: number;
                    category?: string;
                    phanNhom?: string;
                    brand?: string;
                    maThuongHieu?: string;
                    quyCach?: string;
                    beMat?: string;
                    loaiKho?: string;
                    maMoi?: string;
                    maCu?: string;
                }[] = [];
                listAll.forEach((m: any) => {
                    const nm = String(m.name || "").trim();
                    // Loại vật tư đã ngưng sử dụng (nếu có field status)
                    if (m.status === "inactive" || m.status === "disabled")
                        return;
                    if (nm) {
                        items.push({
                            name: nm.toUpperCase(),
                            code: String(m.code || m.id || "").toUpperCase(),
                            unit: String(m.unit || ""),
                            currentStock: Number(m.currentStock) || 0,
                            category: String(m.category || "").trim(),
                            phanNhom: String(m.phanNhom || "").trim(),
                            brand: String(m.brand || "").trim(),
                            maThuongHieu: String(m.maThuongHieu || "").trim(),
                            quyCach: String(m.quyCach || "").trim(),
                            beMat: String(m.beMat || "").trim(),
                            loaiKho: String(m.loaiKho || "").trim(),
                            maMoi: String(m.maMoi || "").trim(),
                            maCu: String(m.maCu || "").trim(),
                        });
                    }
                });
                setInventoryItems(items);
            } catch {
                /* bỏ qua — autocomplete vẫn hoạt động với nguồn khác */
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    // Thông tin vật tư đang gõ (từ kho) — hiển thị mã + đơn vị tính dưới ô tìm kiếm
    // Ưu tiên khớp ĐÚNG KEY (giữ dấu) trước, rồi mới fallback không dấu
    const matchedInventoryItem = useMemo(() => {
        if (!query.trim()) return null;
        const exact = inventoryItems.find(
            (i) => matchSearchText(i.name, query) === "exact",
        );
        if (exact) return exact;
        return (
            inventoryItems.find(
                (i) => matchSearchText(i.name, query) === "contains",
            ) || null
        );
    }, [query, inventoryItems]);

    // Gợi ý: gõ tìm kiếm → dùng phím ↑/↓ chọn → Enter để thêm vật tư vào phiếu
    // Ưu tiên khớp ĐÚNG KEY (giữ dấu) trước, sau đó mới đến kết quả khớp không dấu
    // Gợi ý theo bộ lọc vật tư dùng chung (logic giống màn Danh Mục Vật Tư)
    const filteredSuggestions = useMemo(() => {
        const addedNames = new Set(rows.map((r) => r.name));
        const pool = inventoryItems.filter((i) => !addedNames.has(i.name));
        return locVatTuTheoBoLoc(pool, { ...boLoc, tim: query })
            .slice(0, 30)
            .map((i) => ({ name: i.name, code: i.code }));
    }, [inventoryItems, boLoc, query, rows]);

    useEffect(() => {
        setHighlight(0);
    }, [query, boLoc]);

    // Chọn bộ lọc xong: giữ danh sách mở và trả con trỏ về ô tìm để ↑/↓/Enter hoạt động ngay
    const doiBoLoc = (b: typeof boLoc) => {
        setBoLoc(b);
        setOpen(true);
        requestAnimationFrame(() => searchRef.current?.querySelector("input")?.focus({ preventScroll: true }));
    };

    // Đóng dropdown khi click ra ngoài — không đóng khi đang thao tác ô lọc
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            const t = e.target as Node | null;
            const trongLoc = !!t && !!locRef.current?.contains(t);
            // Ô <select> mở bảng chọn hệ thống: target có thể nằm ngoài, nhưng focus vẫn trong ô lọc
            const ae = document.activeElement as Node | null;
            const focusTrongLoc = !!ae && !!locRef.current?.contains(ae);
            if (
                (!!searchRef.current && !!t && searchRef.current.contains(t)) ||
                trongLoc ||
                focusTrongLoc
            ) {
                return;
            }
            setOpen(false);
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, []);

    const addItem = (name: string, code: string) => {
        setRows((prev) => [
            ...prev,
            {
                key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                name,
                quantity: 1,
                code: code || undefined,
            },
        ]);
        setQuery("");
        setOpen(false);
        setHighlight(0);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setHighlight((h) =>
                Math.min(h + 1, Math.max(filteredSuggestions.length - 1, 0)),
            );
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            if (open && filteredSuggestions[highlight]) {
                const s = filteredSuggestions[highlight];
                addItem(s.name, s.code);
            } else if (query.trim() && matchedInventoryItem) {
                // Gõ tên khớp vật tư kho nhưng không chọn từ dropdown → thêm luôn
                addItem(matchedInventoryItem.name, matchedInventoryItem.code);
            }
        } else if (e.key === "Escape") {
            setOpen(false);
        }
    };

    const updateRow = (key: string, patch: Partial<Row>) => {
        setRows((prev) =>
            prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
        );
    };

    const removeRow = (key: string) => {
        setRows((prev) => prev.filter((r) => r.key !== key));
        // Gỡ vật tư khỏi danh sách "đã thêm" để có thể chọn lại — key của
        // suggestion pool dựa trên rows nên tự động cập nhật.
    };

    const totalItems = rows.length;
    const totalQty = round1(rows.reduce((s, r) => s + (r.quantity || 0), 0));

    const handleAdd = async () => {
        if (!user || !projectCode || rows.length === 0) return;
        const invalid = rows.find(
            (r) => !r.name.trim() || !r.quantity || r.quantity <= 0,
        );
        if (invalid) {
            alert(
                "Vui lòng nhập tên vật tư và số lượng > 0 cho tất cả các dòng.",
            );
            return;
        }
        setLoading(true);
        try {
            // Vật tư là vật tư của dự án — lưu vào projectPanels[] trên document
            // projectConfigs/{configId}, KHÔNG tạo module mới trong subcollection modules.
            const configId = await findProjectConfigId(projectCode);
            if (!configId) {
                alert(
                    `Không tìm thấy projectConfig của dự án ${projectCode}. Vui lòng thử lại.`,
                );
                return;
            }

            const cfgSnap = await guardFirestore(getDoc(doc(db, "projectConfigs", configId)), { operation: 'getDoc', path: 'projectConfigs' });
            const existing: any[] =
                (cfgSnap.exists()
                    ? (cfgSnap.data() as any).projectPanels
                    : null) || [];

            // Gộp dòng trùng tên trong phiếu (nếu người dùng thêm 2 lần cùng vật tư)
            const merged = new Map<string, Row>();
            rows.forEach((r) => {
                const nm = r.name.toUpperCase().trim();
                if (merged.has(nm)) {
                    const cur = merged.get(nm)!;
                    merged.set(nm, {
                        ...cur,
                        quantity: round1(cur.quantity + (r.quantity || 0)),
                    });
                } else {
                    merged.set(nm, { ...r, name: nm, quantity: round1(r.quantity) });
                }
            });

            let addedCount = 0;
            let mergedCount = 0;
            const details: string[] = [];

            const next = [...existing];
            merged.forEach((row, cleanName) => {
                // Gán materialCode/Name/Unit nếu khớp vật tư trong kho
                const invMatch = inventoryItems.find(
                    (i) => i.name === cleanName,
                );
                const withMeta = {
                    ...row,
                    ...(invMatch?.code ? { materialCode: invMatch.code } : {}),
                    ...(invMatch?.name
                        ? { materialName: invMatch.name }
                        : {}),
                    ...(invMatch?.unit ? { materialUnit: invMatch.unit } : {}),
                };

                // Trùng tên vật tư ĐÃ CÓ trong dự án → cộng dồn số lượng,
                // giữ nguyên số đã xuất
                const dupIdx = next.findIndex(
                    (p) =>
                        String(p.name || "").toUpperCase().trim() ===
                        cleanName,
                );
                if (dupIdx >= 0) {
                    next[dupIdx] = {
                        ...next[dupIdx],
                        quantity: round1(
                            (next[dupIdx].quantity || 0) + row.quantity,
                        ),
                        status: next[dupIdx].status || "Chưa xuất kho",
                    };
                    mergedCount++;
                } else {
                    next.push({
                        name: cleanName,
                        quantity: withMeta.quantity,
                        issuedQuantity: 0,
                        status: "Chưa xuất kho",
                        ...(withMeta.code
                            ? { materialCode: withMeta.code }
                            : {}),
                        ...(withMeta.materialName
                            ? { materialName: withMeta.materialName }
                            : {}),
                        ...(withMeta.materialUnit
                            ? { materialUnit: withMeta.materialUnit }
                            : {}),
                    });
                    addedCount++;
                }
                details.push(`${cleanName} (SL ${fmt1(row.quantity)})`);
            });

            await guardFirestore(updateDoc(doc(db, "projectConfigs", configId), {
                projectPanels: next,
                _lastModuleUpdate: serverTimestamp(),
            }), { operation: 'updateDoc', path: 'projectConfigs' });

            await guardFirestore(addDoc(collection(db, "activities"), {
                userId: user.uid,
                userName: userProfile?.ten_that || "Anonymous",
                userEmail: user.email,
                action: "Thêm vật tư dự án",
                details: `Thêm ${addedCount} vật tư, gộp ${mergedCount} vật tư có sẵn (Tổng số lượng ${totalQty}) vào dự án ${projectCode}: ${details.join("; ")}`,
                projectCode,
                timestamp: serverTimestamp(),
            }), { operation: 'addDoc', path: 'activities' });
            onClose();
        } catch (e: any) {
            handleFirestoreError(e, OperationType.UPDATE, "projects");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[110] p-4 backdrop-blur-sm">
            <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="bg-white w-full max-w-4xl max-h-[90vh] flex flex-col rounded-lg shadow-2xl overflow-hidden border border-slate-200"
            >
                <div className="p-4 border-b border-slate-100 bg-white flex items-center justify-between shrink-0">
                    <div>
                        <h3 className="text-base font-black text-slate-800 uppercase tracking-tight">
                            Thêm Vật Tư Dự Án{" "}
                            {projectCode && (
                                <span className="text-indigo-600">
                                    — {projectCode}
                                </span>
                            )}
                        </h3>
                        <p className="text-[10px] text-slate-400 font-semibold uppercase mt-0.5">
                            Nhập hàng loạt vật tư — số "Đã xuất" tự đồng bộ khi
                            thủ kho xuất hàng bên Kho Hàng
                        </p>
                    </div>
                    {(totalItems > 0 || totalQty > 0) && (
                        <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2.5 py-1 rounded-lg border border-indigo-200 uppercase tracking-wider">
                                {totalItems} vật tư
                            </span>
                            <span className="text-[10px] font-black text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 uppercase tracking-wider">
                                Tổng SL {totalQty}
                            </span>
                        </div>
                    )}
                </div>

                <div className="p-6 space-y-5 overflow-y-auto">
                    <div className="bg-indigo-100 p-3 rounded-lg border border-indigo-100">
                        <p className="text-[11px] text-indigo-800 font-bold uppercase tracking-tight leading-relaxed italic">
                            Chọn vật tư từ kho hàng (mọi nhóm vật tư, không chỉ
                            ván). Gõ tìm kiếm → Enter/↑/↓ để thêm vật tư vào
                            phiếu, nhập số lượng từng dòng rồi bấm "Thêm tất cả
                            vào dự án".
                        </p>
                    </div>

                    {/* Bộ lọc vật tư dùng chung lấy từ Danh Mục Vật Tư trung tâm */}
                    <div ref={locRef}>
                        <ThanhLocVatTu ds={inventoryItems} boLoc={boLoc} onChange={doiBoLoc} />
                    </div>
                    {/* Ô tìm kiếm thêm vật tư — như form nhập kho */}
                    <div className="space-y-2" ref={searchRef}>
                        <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">
                                Thêm Vật Tư Vào Phiếu
                            </label>
                        </div>
                        <div className="relative">
                            <input
                                className="w-full border border-slate-200 bg-slate-100 rounded-lg px-4 py-3 pr-10 text-sm font-black text-slate-900 focus:border-indigo-600 outline-none transition-all uppercase placeholder:italic placeholder:font-semibold placeholder:text-slate-400"
                                value={query}
                                onChange={(e) => {
                                    setQuery(e.target.value);
                                    setOpen(true);
                                }}
                                onFocus={() => setOpen(true)}
                                onKeyDown={handleKeyDown}
                                placeholder="Gõ tên/mã vật tư, Enter để thêm vào phiếu..."
                            />
                            <Search
                                size={14}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                            />
                        </div>
                        {matchedInventoryItem && query.trim() && (
                            <div className="flex items-center gap-2">
                                <MaVatTuCopy ma={maHienThi(matchedInventoryItem.code)} className="text-[9px] font-black text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-lg border border-indigo-200 uppercase tracking-wider" iconSize={10} />
                                {matchedInventoryItem.unit && (
                                    <span className="text-[9px] font-black text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-lg border border-slate-200 uppercase tracking-wider">
                                        {matchedInventoryItem.unit}
                                    </span>
                                )}
                                <span className="text-[9px] font-bold text-slate-400 uppercase">
                                    Tồn: {matchedInventoryItem.currentStock ?? 0}{" "}
                                    {matchedInventoryItem.unit || ""}
                                </span>
                            </div>
                        )}
                        {open && filteredSuggestions.length > 0 && (
                            <div className="absolute z-30 mt-1 w-full max-w-2xl bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
                                {filteredSuggestions.map((s, i) => (
                                    <button
                                        key={s.name}
                                        type="button"
                                        onMouseDown={(e) =>
                                            e.preventDefault()
                                        }
                                        onMouseEnter={() => setHighlight(i)}
                                        onClick={() =>
                                            addItem(s.name, s.code)
                                        }
                                        className={`w-full text-left px-4 py-2.5 text-xs flex items-center gap-2 border-b border-slate-100 last:border-0 transition-colors ${
                                            i === highlight
                                                ? "bg-indigo-100"
                                                : "hover:bg-slate-100"
                                        }`}
                                    >
                                        {s.code && (
                                            <MaVatTuCopy ma={maHienThi(s.code)} className="font-mono font-black text-indigo-700 shrink-0" iconSize={11} />
                                        )}
                                        <span className="flex-1 font-bold text-slate-800 truncate uppercase">
                                            {s.name}
                                        </span>
                                        <Plus
                                            size={12}
                                            className="text-indigo-500 shrink-0"
                                        />
                                    </button>
                                ))}
                            </div>
                        )}
                        {open &&
                            query.trim() &&
                            filteredSuggestions.length === 0 && (
                                <div className="absolute z-30 mt-1 w-full max-w-2xl bg-white border border-slate-200 rounded-lg shadow-lg px-4 py-3 text-xs font-bold text-slate-400 uppercase">
                                    Không tìm thấy vật tư khớp trong kho
                                </div>
                            )}
                        <p className="text-[9px] text-slate-400 italic font-medium">
                            Gõ tìm kiếm → dùng phím ↑/↓ chọn → Enter để thêm
                            vật tư vào danh sách bên dưới.
                        </p>
                    </div>

                    {/* Bảng danh sách vật tư trong phiếu */}
                    {rows.length === 0 ? (
                        <div className="text-center py-8 bg-slate-100 border border-dashed border-slate-200 rounded-lg text-[10px] font-bold uppercase tracking-widest text-slate-400">
                            Chưa có vật tư nào trong phiếu
                        </div>
                    ) : (
                        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
                            <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead className="sticky top-0 z-10">
                                        <tr className="bg-slate-100 text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-gray-100 select-none">
                                            <th className="px-3 py-2.5">
                                                Mã Vật Tư
                                            </th>
                                            <th className="px-3 py-2.5">
                                                Tên Vật Tư
                                            </th>
                                            <th className="px-3 py-2.5 text-center">
                                                Tồn Kho
                                            </th>
                                            <th className="px-3 py-2.5 text-center">
                                                Số Lượng Cho Dự Án
                                            </th>
                                            <th className="px-3 py-2.5 text-center">
                                                Xóa
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-xs font-semibold uppercase">
                                        {rows.map((row) => {
                                            const inv = inventoryItems.find(
                                                (i) => i.name === row.name,
                                            );
                                            return (
                                                <tr
                                                    key={row.key}
                                                    className="hover:bg-slate-100/50"
                                                >
                                                    <td className="px-3 py-2.5 font-mono font-black text-indigo-700 whitespace-nowrap">
                                                        {maHienThi(row.code || inv?.code || "")
                                                            ? <MaVatTuCopy ma={maHienThi(row.code || inv?.code || "")} iconSize={11} />
                                                            : "N/A"}
                                                    </td>
                                                    <td className="px-3 py-2.5 font-bold text-slate-800 leading-snug min-w-[200px]">
                                                        {row.name}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center font-mono font-black text-slate-600 whitespace-nowrap">
                                                        {inv?.currentStock ?? 0}{" "}
                                                        {inv?.unit || ""}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center">
                                                        <input
                                                            type="number"
                                                            min="1"
                                                            placeholder="SL"
                                                            value={
                                                                row.quantity
                                                            }
                                                            onChange={(e) =>
                                                                updateRow(
                                                                    row.key,
                                                                    {
                                                                        quantity:
                                                                            Number(
                                                                                e
                                                                                    .target
                                                                                    .value,
                                                                            ) ||
                                                                            0,
                                                                    },
                                                                )
                                                            }
                                                            className="w-24 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-black text-center text-indigo-600 outline-none focus:border-indigo-500"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2.5 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                removeRow(
                                                                    row.key,
                                                                )
                                                            }
                                                            className="p-1.5 text-rose-500 hover:bg-rose-100 rounded-lg transition-all"
                                                        >
                                                            <Trash2
                                                                size={14}
                                                            />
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

                <div className="flex bg-slate-100 border-t border-slate-100 p-4 space-x-3 shrink-0">
                    <button
                        onClick={onClose}
                        className="px-6 py-2.5 bg-white text-slate-600 rounded-lg text-[11px] font-black uppercase tracking-widest border border-slate-200 hover:bg-slate-100 transition-all"
                    >
                        Huỷ
                    </button>
                    <button
                        disabled={loading || rows.length === 0}
                        onClick={handleAdd}
                        className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-black uppercase tracking-widest transition-all shadow-xl shadow-indigo-100 disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none flex items-center justify-center space-x-2"
                    >
                        {loading ? (
                            <Loader2 size={16} className="animate-spin" />
                        ) : (
                            <Save size={14} />
                        )}
                        <span>
                            {rows.length > 1
                                ? `Thêm tất cả (${rows.length} vật tư)`
                                : "Xác nhận thiết lập"}
                        </span>
                    </button>
                </div>
            </motion.div>
        </div>
    );
}
