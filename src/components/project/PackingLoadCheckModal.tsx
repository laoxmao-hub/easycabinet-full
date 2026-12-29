import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle, Download, Loader2, RefreshCw, Truck, X } from 'lucide-react';
import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { cleanUndefinedFields, db } from '../../lib/firebase';
import { useAlert } from '../../lib/AlertContext';
import { useLanguage } from '../../lib/LanguageContext';
import type { PackingItem } from '../../types';
import {
  applyLoadInfoToItems,
  buildLoadCheckReport,
  collectLoadEntries,
  type LoadCheckReport,
} from '../../lib/packingLoadReconcile';

interface PackingLoadCheckModalProps {
  packingListId: string;
  packingCode?: string;
  projectCode?: string;
  /** Kiện hiện tại của phiếu đóng gói */
  items: PackingItem[];
  onClose: () => void;
  /** Trả về danh sách kiện sau khi bổ sung thông tin lên xe */
  onApplied: (updatedItems: PackingItem[], updatedCount: number) => void;
}

const formatLoadedAt = (value: any): string => {
  if (!value) return '—';
  try {
    const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('vi-VN', { hour12: false });
  } catch {
    return '—';
  }
};

const itemKey = (item: PackingItem): string => item.id || item.name || '';

/**
 * Menu 3 chấm → "Kiểm tra lên xe":
 * đối chiếu kiện của phiếu đóng gói với các phiếu lên hàng / lịch sử xếp kiện,
 * báo cáo kiện nào đã lên xe mà phiếu đóng gói chưa ghi, và bổ sung lại.
 */
export function PackingLoadCheckModal({
  packingListId,
  packingCode,
  projectCode,
  items,
  onClose,
  onApplied,
}: PackingLoadCheckModalProps) {
  const { t } = useLanguage();
  const { showError, showWarning } = useAlert();
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [report, setReport] = useState<LoadCheckReport<PackingItem> | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const load = async () => {
    setLoading(true);
    try {
      const [loadingSnap, historySnap] = await Promise.all([
        getDocs(collection(db, 'loading')),
        getDocs(collection(db, 'loading_histories')),
      ]);
      const loadings = loadingSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      const histories = historySnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      const entries = collectLoadEntries(loadings, histories);
      const next = buildLoadCheckReport(items, entries, projectCode);
      setReport(next);
      setSelected(
        new Set(
          next.rows
            .filter((row) => row.status === 'missing')
            .map((row) => itemKey(row.item)),
        ),
      );
    } catch (error: any) {
      showError('Không đọc được dữ liệu lên xe: ' + (error?.message || ''));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const missingRows = useMemo(
    () => (report?.rows || []).filter((row) => row.status === 'missing'),
    [report],
  );
  const notLoadedRows = useMemo(
    () => (report?.rows || []).filter((row) => row.status === 'not-loaded'),
    [report],
  );

  const toggleOne = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) =>
      prev.size === missingRows.length
        ? new Set()
        : new Set(missingRows.map((row) => itemKey(row.item))),
    );
  };

  const handleApply = async () => {
    if (!report || selected.size === 0) return;
    setApplying(true);
    try {
      const { items: updatedItems, updated } = applyLoadInfoToItems(
        items,
        report.rows,
        selected,
        { pklCode: packingCode },
      );
      if (updated === 0) {
        showWarning('Không có kiện nào cần bổ sung.');
        return;
      }
      await updateDoc(doc(db, 'packing', packingListId), {
        items: cleanUndefinedFields(updatedItems as any),
      });
      onApplied(updatedItems as PackingItem[], updated);
    } catch (error: any) {
      showError('Không bổ sung được thông tin lên xe: ' + (error?.message || ''));
    } finally {
      setApplying(false);
    }
  };

  const handleExport = () => {
    if (!report) return;
    const rows = report.rows.map((row, idx) => ({
      STT: idx + 1,
      'Kiện': row.item.name || '',
      'Cụm': row.item.cluster || '',
      'SL': row.item.quantity || 1,
      'Trạng thái':
        row.status === 'synced'
          ? 'Đã có thông tin lên xe'
          : row.status === 'missing'
            ? 'Thiếu thông tin lên xe'
            : 'Chưa lên xe',
      'Phiếu lên xe': row.matched?.pklCode || '',
      'Người xếp': row.matched?.loadedBy || '',
      'Thời điểm lên xe': row.matched ? formatLoadedAt(row.matched.loadedAt) : '',
    }));
    const sheet = XLSX.utils.json_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'KiemTraLenXe');
    const safeCode = (packingCode || packingListId || 'phieu-dong-goi').replace(/[^\w.-]+/g, '_');
    XLSX.writeFile(book, `KiemTraLenXe_${safeCode}.xlsx`);
  };

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-100 rounded-xl shadow-xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-lg">
              <Truck size={18} />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-tight text-slate-900">
                {t('Kiểm tra thông tin lên xe')}
              </h3>
              <p className="text-[11px] font-bold text-slate-500">
                {t('Đối chiếu kiện của phiếu đóng gói với các phiếu lên hàng đã xếp')}
                {packingCode ? ` · ${packingCode}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-rose-500 cursor-pointer"
            aria-label={t('Đóng')}
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-3 text-slate-500">
              <Loader2 size={28} className="animate-spin text-indigo-600" />
              <p className="text-xs font-bold uppercase tracking-wider">{t('Đang đối chiếu dữ liệu lên xe')}…</p>
            </div>
          ) : !report ? (
            <div className="py-10 text-center text-sm font-bold text-slate-500">
              {t('Không có dữ liệu để kiểm tra')}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg border border-slate-100 bg-slate-100">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{t('Tổng kiện')}</p>
                  <p className="text-lg font-black text-slate-800">{report.total}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-100 bg-emerald-100">
                  <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">{t('Đã có thông tin')}</p>
                  <p className="text-lg font-black text-emerald-700">{report.synced}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-100 bg-amber-100">
                  <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">{t('Thiếu thông tin lên xe')}</p>
                  <p className="text-lg font-black text-amber-700">{report.missing}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-100 bg-slate-100">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{t('Chưa lên xe')}</p>
                  <p className="text-lg font-black text-slate-800">{report.notLoaded}</p>
                </div>
              </div>

              {report.missing === 0 ? (
                <div className="py-6 text-center rounded-lg border border-dashed border-slate-200">
                  <CheckCircle size={30} className="mx-auto mb-2 text-emerald-600" />
                  <p className="text-xs font-black uppercase tracking-wide text-slate-600">
                    {t('Không có kiện nào thiếu thông tin lên xe')}
                  </p>
                  <p className="text-[11px] font-bold text-slate-400 mt-1">
                    {t('Mọi kiện đã xếp lên xe đều được ghi nhận đầy đủ vào phiếu đóng gói')}.
                  </p>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 overflow-hidden">
                  <div className="px-3 py-2 bg-amber-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={14} className="text-amber-700" />
                      <p className="text-[11px] font-black uppercase tracking-wider text-amber-800">
                        {t('Đã lên xe nhưng phiếu đóng gói thiếu thông tin')} ({missingRows.length})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={toggleAll}
                      className="text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-200 cursor-pointer"
                    >
                      {selected.size === missingRows.length ? t('Bỏ chọn hết') : t('Chọn hết')}
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto bg-white">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-500 tracking-wider">
                          <th className="px-3 py-2 w-8"> </th>
                          <th className="px-3 py-2">{t('Tên kiện')}</th>
                          <th className="px-3 py-2">{t('Cụm')}</th>
                          <th className="px-3 py-2">{t('Phiếu lên xe')}</th>
                          <th className="px-3 py-2">{t('Người xếp')}</th>
                          <th className="px-3 py-2">{t('Thời điểm')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {missingRows.map((row) => {
                          const key = itemKey(row.item);
                          return (
                            <tr key={key} className="text-xs">
                              <td className="px-3 py-2">
                                <input
                                  type="checkbox"
                                  checked={selected.has(key)}
                                  onChange={() => toggleOne(key)}
                                  className="w-4 h-4 accent-emerald-600 cursor-pointer"
                                  aria-label={`${t('Chọn')} ${row.item.name || ''}`}
                                />
                              </td>
                              <td className="px-3 py-2 font-bold text-slate-800">{row.item.name || '—'}</td>
                              <td className="px-3 py-2 text-slate-600">{row.item.cluster || '—'}</td>
                              <td className="px-3 py-2">
                                <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 text-[10px] font-black uppercase tracking-wider">
                                  {row.matched?.pklCode || '—'}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-slate-600">{row.matched?.loadedBy || '—'}</td>
                              <td className="px-3 py-2 font-mono text-[10px] text-slate-500">
                                {formatLoadedAt(row.matched?.loadedAt)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {notLoadedRows.length > 0 && (
                <div className="rounded-lg border border-slate-200 overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                      {t('Chưa lên xe')} ({notLoadedRows.length})
                    </p>
                  </div>
                  <div className="max-h-40 overflow-y-auto bg-white divide-y divide-slate-100">
                    {notLoadedRows.map((row) => (
                      <div key={itemKey(row.item)} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                        <span className="font-bold text-slate-700 truncate">{row.item.name}</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                          {row.item.cluster || '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={!report || loading}
            className="px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download size={13} />
            {t('Xuất báo cáo Excel')}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || applying}
              className="px-3 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              {t('Kiểm tra lại')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all cursor-pointer"
            >
              {t('Đóng')}
            </button>
            <button
              type="button"
              onClick={() => void handleApply()}
              disabled={applying || loading || selected.size === 0}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {applying ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle size={13} />}
              {t('Bổ sung thông tin lên xe')} ({selected.size})
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
