import { guardFirestore } from '../../lib/firebaseSafe';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  RefreshCw,
  Loader2,
  Search,
  AlertCircle,
  Package,
} from 'lucide-react';
import {
  collection,
  getDocs,
  writeBatch,
  serverTimestamp,
  addDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../../lib/AuthContext';
import { findBestMaterial, MatchMaterial } from '../../lib/materialMatch';
import { diemTuKhoa, fmt1 } from '../../lib/formatters';
import { maVatTuHienThi } from '../../lib/maVatTuHienThi';
import { useTonKhoVatTu } from '../../lib/tonKhoVatTu';
import { taiTatCaVatTu } from '../../lib/materialSources';
import MaVatTuCopy from '../MaVatTuCopy';

export interface BomSyncItem {
  name: string;
  total: number;
  materialCode?: string;
  materialName?: string;
  materialUnit?: string;
  projects?: { code: string; name: string }[];
}

interface SyncBomMaterialsModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: BomSyncItem[];
  onSuccess: (msg: string) => void;
}

interface SyncRow {
  name: string;
  total: number;
  code: string;
  materialName: string;
  unit: string;
  source: 'existing' | 'auto' | 'manual' | 'empty';
  projects?: { code: string; name: string }[];
}

function buildRows(
  accessories: BomSyncItem[],
  materials: MatchMaterial[]
): SyncRow[] {
  return accessories.map((a) => {
    const existingCode = (a.materialCode || '').trim().toUpperCase();
    if (existingCode) {
      const found = materials.find(
        (m) => m.code.toUpperCase() === existingCode
      );
      return {
        name: a.name,
        total: a.total,
        code: existingCode,
        materialName: a.materialName || found?.name || '',
        unit: a.materialUnit || found?.unit || '',
        source: 'existing',
        projects: a.projects,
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
        source: 'auto',
        projects: a.projects,
      };
    }
    return {
      name: a.name,
      total: a.total,
      code: '',
      materialName: '',
      unit: '',
      source: 'empty',
      projects: a.projects,
    };
  });
}

// Commit danh sách update theo từng batch (Firestore giới hạn 500 write/batch)
async function commitChunked(updates: { ref: any; data: any }[]) {
  for (let i = 0; i < updates.length; i += 400) {
    const chunk = updates.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((u) => batch.update(u.ref, u.data));
    await batch.commit();
  }
}

export function SyncBomMaterialsModal({
  isOpen,
  onClose,
  items,
  onSuccess,
}: SyncBomMaterialsModalProps) {
  const { user, userProfile } = useAuth();
  const [materials, setMaterials] = useState<MatchMaterial[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [rows, setRows] = useState<SyncRow[]>([]);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const { tonCua } = useTonKhoVatTu();

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingMaterials(true);
    setErrorText(null);
    setOpenRow(null);
    taiTatCaVatTu<MatchMaterial>()
      .then((list) => {
        if (cancelled) return;
        setMaterials(list as MatchMaterial[]);
        setRows(buildRows(items, list));
      })
      .catch((err) => {
        console.error('Lỗi khi tải danh mục vật tư kho:', err);
        if (!cancelled)
          setErrorText('Không thể tải danh mục vật tư kho. Vui lòng thử lại.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMaterials(false);
      });
    // Chỉ build lại rows khi mở modal — không làm mất thao tác nhập tay của user
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const updateRow = (name: string, patch: Partial<SyncRow>) => {
    setRows((prev) => prev.map((r) => (r.name === name ? { ...r, ...patch } : r)));
  };

  const handleCodeChange = (row: SyncRow, value: string) => {
    const code = value.toUpperCase();
    const found = materials.find((m) => m.code.toUpperCase() === code.toUpperCase());
    if (found) {
      updateRow(row.name, {
        code: found.code,
        materialName: found.name,
        unit: found.unit,
        source: 'manual',
      });
    } else {
      updateRow(row.name, {
        code,
        materialName: '',
        unit: '',
        source: code.trim() ? 'manual' : 'empty',
      });
    }
  };

  const suggestions = useMemo(() => {
    const open = rows.find((r) => r.name === openRow);
    if (!open) return [];
    // Gõ từ bất kỳ, không cần đúng thứ tự
    const filtered = materials.filter((m) => diemTuKhoa([m.code, m.name, (m as any).quyCach, (m as any).brand, (m as any).maThuongHieu], open.code) >= 0);
    return [...filtered]
      .sort((a, b) => {
        const aPk = a.category.toLowerCase().includes('phụ kiện') ? 0 : 1;
        const bPk = b.category.toLowerCase().includes('phụ kiện') ? 0 : 1;
        if (aPk !== bPk) return aPk - bPk;
        return a.name.localeCompare(b.name, 'vi');
      })
      .slice(0, 6);
  }, [openRow, rows, materials]);

  const autoCount = rows.filter((r) => r.source === 'auto' || r.source === 'existing').length;
  const manualCount = rows.filter((r) => r.source === 'manual').length;
  const emptyCount = rows.filter((r) => r.source === 'empty').length;

  const handleSave = async () => {
    const mapping = new Map<string, { code: string; name: string; unit: string }>();
    rows.forEach((r) => {
      const code = r.code.trim().toUpperCase();
      if (!code) return;
      mapping.set(r.name, {
        code,
        name: r.materialName.trim(),
        unit: r.unit.trim(),
      });
    });
    if (mapping.size === 0) {
      setErrorText('Vui lòng nhập ít nhất một mã vật tư để đồng bộ cho phụ kiện.');
      return;
    }
    setSaving(true);
    try {
      // Quét MỌI dự án (projectConfigs) → từng module → ghi materialCode vào từng phụ kiện khớp tên
      const configSnap = await guardFirestore(getDocs(collection(db, 'projectConfigs')), { operation: 'getDocs', path: 'projectConfigs' });
      const updates: { ref: any; data: any }[] = [];
      let configsTouched = 0;
      let totalMapped = 0;

      for (const configDoc of configSnap.docs) {
        const modulesSnap = await guardFirestore(getDocs(
          collection(db, 'projectConfigs', configDoc.id, 'modules')
        ), { operation: 'getDocs', path: 'projectConfigs' });
        let configChanged = false;
        for (const modDoc of modulesSnap.docs) {
          const accessories: any[] = modDoc.data().accessories || [];
          let changed = false;
          const next = accessories.map((a: any) => {
            const m = mapping.get(a.name);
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
          if (changed) {
            updates.push({ ref: modDoc.ref, data: { accessories: next } });
            configChanged = true;
            totalMapped++;
          }
        }
        if (configChanged) {
          updates.push({
            ref: configDoc.ref,
            data: { _lastModuleUpdate: serverTimestamp() },
          });
          configsTouched++;
        }
      }

      await commitChunked(updates);

      await guardFirestore(addDoc(collection(db, 'activities'), {
        userId: user?.uid || '',
        userName: userProfile?.ten_that || 'Thủ kho',
        userEmail: user?.email || '',
        action: 'Đồng bộ vật tư kho phụ kiện (BOM)',
        details: `Đồng bộ ${mapping.size} loại phụ kiện → vật tư kho (kh_inventory) trên ${configsTouched} dự án, cập nhật ${totalMapped} module.`,
        projectCode: 'KHO_VATTU',
        timestamp: serverTimestamp(),
      }), { operation: 'addDoc', path: 'activities' });

      onSuccess(
        `Đã đồng bộ ${mapping.size} loại phụ kiện → vật tư kho trên ${configsTouched} dự án.`
      );
      onClose();
    } catch (e: any) {
      console.error('Lỗi khi đồng bộ vật tư kho:', e);
      handleFirestoreError(e, OperationType.UPDATE, 'projects');
    } finally {
      setSaving(false);
    }
  };

  const statusChip = (row: SyncRow) => {
    if (row.source === 'auto')
      return (
        <span className="text-[8px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-100 px-2 py-1 rounded-lg border border-emerald-200">
          Tự khớp
        </span>
      );
    if (row.source === 'existing')
      return (
        <span className="text-[8px] font-black uppercase tracking-widest text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg border border-indigo-200">
          Đã đồng bộ
        </span>
      );
    if (row.source === 'manual')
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
          className="w-full bg-white rounded-lg border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-100">
            <div className="flex items-center gap-2.5">
              <RefreshCw size={18} className="text-indigo-600" />
              <div>
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider">
                  Đồng bộ vật tư BOM
                </h3>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Chỉ các vật tư đang thiếu mã — phụ kiện từ dự án → kho trung tâm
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
                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                <span>{errorText}</span>
              </div>
            )}

            <div className="p-3.5 bg-indigo-100 border border-indigo-200 rounded-lg text-[10.5px] leading-relaxed text-slate-700">
              <p className="font-extrabold uppercase text-indigo-700 flex items-center gap-1.5 tracking-wider mb-1">
                <Package size={13} /> HƯỚNG DẪN ĐỒNG BỘ
              </p>
              <p>
                Hệ thống tự động tìm vật tư trong kho (
                <span className="font-mono">kh_inventory</span>) khớp theo tên
                phụ kiện. Nếu không tìm thấy, ô mã vật tư sẽ để trống — vui lòng
                nhập mã vật tư (<span className="font-mono">MAT-XXXXX</span>)
                thủ công hoặc gõ tên vật tư để chọn từ danh sách gợi ý. Khi lưu,
                mã vật tư được ghi vào từng phụ kiện của mọi module thuộc mọi dự
                án.
              </p>
            </div>

            {loadingMaterials ? (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500 text-xs font-black uppercase tracking-widest">
                <Loader2 size={16} className="animate-spin" />
                Đang tải vật tư kho...
              </div>
            ) : rows.length === 0 ? (
              <div className="p-8 text-center rounded-lg border border-dashed border-slate-200 text-slate-500 italic text-xs uppercase tracking-widest font-black">
                Tất cả vật tư đã có mã — không cần đồng bộ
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
                    <div key={row.name} className="border border-slate-200 rounded-lg p-3 bg-white">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-black text-slate-800 uppercase tracking-tight leading-tight break-words">
                            {row.name}
                          </p>
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mt-1">
                            SL cần: <span className="text-slate-700">{row.total}</span>
                          </p>
                          {row.projects && row.projects.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                Dự án dùng:
                              </span>
                              {row.projects.map((p) => (
                                <span
                                  key={p.code}
                                  title={p.name}
                                  className="inline-flex items-center gap-1.5 text-[10px] font-black text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-2 py-1"
                                >
                                  <span className="font-mono text-indigo-700">{p.code}</span>
                                  <span className="normal-case font-bold text-slate-600">{p.name}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        {statusChip(row)}
                      </div>
                      <div className="mt-3 relative">
                        <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5">
                          Mã Vật Tư Trong Kho <span className="text-slate-400 normal-case font-bold">(MAT-XXXXX — gõ để lọc, chọn từ gợi ý)</span>
                        </label>
                        <div className="flex items-start gap-2.5">
                          <div className="relative flex-1">
                            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              value={row.code}
                              onChange={(e) => handleCodeChange(row, e.target.value)}
                              onFocus={() => setOpenRow(row.name)}
                              placeholder="MAT-XXXXX (nhập thủ công)"
                              className="w-full bg-white border border-slate-300 rounded-lg pl-10 pr-3.5 py-2.5 text-sm font-black text-slate-900 font-mono outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200 transition-all placeholder:italic placeholder:text-slate-400 placeholder:font-sans placeholder:text-xs"
                            />
                          </div>
                          {row.materialName && (
                            <span className="shrink-0 text-[11px] font-black text-slate-600 truncate max-w-[200px] pt-1 leading-snug" title={row.materialName}>
                              <span className="block truncate">{row.materialName}</span>
                              {row.unit && (
                                <span className="inline-block mt-1 text-[10px] font-black uppercase text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg border border-indigo-200">
                                  {row.unit}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                        {openRow === row.name && suggestions.length > 0 && (
                          <>
                            <div className="fixed inset-0 z-10" onClick={() => setOpenRow(null)} />
                            <div className="absolute left-0 right-0 top-full mt-1.5 z-20 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden max-h-72 overflow-y-auto">
                              {suggestions.map((m) => (
                                <button
                                  key={m.code}
                                  type="button"
                                  onClick={() => {
                                    updateRow(row.name, {
                                      code: m.code,
                                      materialName: m.name,
                                      unit: m.unit,
                                      source: 'manual',
                                    });
                                    setOpenRow(null);
                                  }}
                                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-indigo-100/50 transition-colors border-b border-slate-100 last:border-b-0 cursor-pointer"
                                >
                                  <span className="min-w-0">
                                    <span className="block text-sm font-normal uppercase text-slate-800 truncate">{m.name}</span>
                                    <MaVatTuCopy ma={maVatTuHienThi(m.code)} className="block text-[11px] font-black text-indigo-700 font-mono truncate mt-0.5" iconSize={11} />
                                  </span>
                                  <span className="flex items-center gap-2 shrink-0">
                                    <span className="text-[10px] font-black text-slate-500">Tồn: <span className="text-slate-800">{fmt1(tonCua(m.code))}</span></span>
                                    <span className="text-[9px] font-black uppercase text-slate-500 bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">{m.unit}</span>
                                  </span>
                                </button>
                              ))}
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
                  <Loader2 size={14} className="animate-spin" />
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
