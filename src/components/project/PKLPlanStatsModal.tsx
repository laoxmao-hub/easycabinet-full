/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { X, FileSpreadsheet, PackageCheck, PackageX, PackagePlus, ListChecks } from 'lucide-react';
import { useLanguage } from '../../lib/LanguageContext';
import {
  computePlanStats,
  type PlanLoadedEntry,
  type PklUpload,
} from '../../lib/pklUpload';

interface PKLPlanStatsModalProps {
  upload: PklUpload;
  loadedEntries: PlanLoadedEntry[];
  pklCode?: string;
  onClose: () => void;
}

type FilterKey = 'all' | 'loaded' | 'pending' | 'extra';

export function PKLPlanStatsModal({ upload, loadedEntries, pklCode, onClose }: PKLPlanStatsModalProps) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<FilterKey>('all');

  const stats = useMemo(
    () => computePlanStats(upload.items, loadedEntries),
    [upload.items, loadedEntries],
  );

  const visibleRows = stats.rows.filter((row) => {
    if (filter === 'all') return true;
    return row.status === filter;
  });

  const progress = stats.total > 0 ? Math.round((stats.loaded / stats.total) * 100) : 0;

  const filterButtons: { key: FilterKey; label: string; count: number; tone: string }[] = [
    { key: 'all', label: t('Tất cả'), count: stats.rows.length, tone: 'bg-slate-100 text-slate-700 border-slate-200' },
    {
      key: 'loaded',
      label: t('Đã lên xe'),
      count: stats.loaded,
      tone: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    },
    { key: 'pending', label: t('Chưa lên'), count: stats.remaining, tone: 'bg-amber-100 text-amber-700 border-amber-200' },
    {
      key: 'extra',
      label: t('Ngoài danh sách'),
      count: stats.extras.length,
      tone: 'bg-rose-100 text-rose-700 border-rose-200',
    },
  ];

  return (
    <div className="fixed inset-0 z-[130] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-100 rounded-xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden font-sans">
        <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-lg shrink-0">
              <ListChecks size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight truncate">
                {t('Thống kê lên hàng theo phiếu PKL')}
              </h3>
              <p className="text-[11px] font-bold text-slate-400 truncate flex items-center gap-1.5">
                <FileSpreadsheet size={12} /> {upload.fileName}
                {pklCode ? ` · ${pklCode}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
            aria-label={t('Đóng')}
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-slate-100 border border-slate-100">
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{t('Tổng trong file')}</p>
              <p className="text-2xl font-black text-slate-800 leading-tight">{stats.total}</p>
            </div>
            <div className="p-4 rounded-lg bg-emerald-100 border border-emerald-200">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                <PackageCheck size={12} /> {t('Đã lên xe')}
              </p>
              <p className="text-2xl font-black text-emerald-700 leading-tight">{stats.loaded}</p>
            </div>
            <div className="p-4 rounded-lg bg-amber-100 border border-amber-200">
              <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 flex items-center gap-1">
                <PackageX size={12} /> {t('Chưa lên')}
              </p>
              <p className="text-2xl font-black text-amber-700 leading-tight">{stats.remaining}</p>
            </div>
            <div className="p-4 rounded-lg bg-rose-100 border border-rose-200">
              <p className="text-[10px] font-black uppercase tracking-wider text-rose-700 flex items-center gap-1">
                <PackagePlus size={12} /> {t('Ngoài danh sách')}
              </p>
              <p className="text-2xl font-black text-rose-700 leading-tight">{stats.extras.length}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-500">
              <span>{t('Tiến độ theo file')}</span>
              <span className="text-indigo-700">
                {stats.loaded}/{stats.total} · {progress}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-lg bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-lg bg-emerald-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filterButtons.map((btn) => (
              <button
                key={btn.key}
                onClick={() => setFilter(btn.key)}
                className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                  filter === btn.key ? btn.tone : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {btn.label} ({btn.count})
              </button>
            ))}
          </div>

          <div className="border border-slate-100 rounded-lg overflow-hidden">
            <div className="max-h-[46vh] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="px-3 py-2.5 w-12">{t('STT')}</th>
                    <th className="px-3 py-2.5 w-28">{t('Dự án')}</th>
                    <th className="px-3 py-2.5 w-36">{t('Cụm')}</th>
                    <th className="px-3 py-2.5">{t('Tên kiện')}</th>
                    <th className="px-3 py-2.5 w-32 text-center">{t('D×W×H')}</th>
                    <th className="px-3 py-2.5 w-32 text-center">{t('Trạng thái')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-12 text-center text-xs font-bold text-slate-400">
                        {t('Không có kiện nào ở nhóm này')}
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row, idx) => (
                      <tr key={row.key} className="text-xs hover:bg-slate-100">
                        <td className="px-3 py-2 font-mono text-[10px] text-slate-400">{idx + 1}</td>
                        <td className="px-3 py-2 font-bold text-slate-600">{row.projectCode || '—'}</td>
                        <td className="px-3 py-2 font-bold text-slate-600 truncate">{row.cluster || '—'}</td>
                        <td className="px-3 py-2 font-bold text-slate-800">{row.name}</td>
                        <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-500">
                          {row.dimensions || '—'}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {row.status === 'loaded' && (
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase tracking-wider">
                              {t('Đã lên xe')}
                            </span>
                          )}
                          {row.status === 'pending' && (
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 text-[10px] font-black uppercase tracking-wider">
                              {t('Chưa lên')}
                            </span>
                          )}
                          {row.status === 'extra' && (
                            <span className="inline-block px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[10px] font-black uppercase tracking-wider">
                              {t('Ngoài danh sách')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {t('ĐÓNG')}
          </button>
        </div>
      </div>
    </div>
  );
}
