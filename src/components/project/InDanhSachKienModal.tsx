/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * In danh sách cấu kiện của một dự án (Thùng, Cánh, CTHT, Mặt HK, Đợt…)
 * để check giao nhận thủ công. Bản in có ô vuông trống để tick tay và cột
 * ghi chú.
 */
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, ListChecks, X } from 'lucide-react';
import { useLanguage } from '../../lib/LanguageContext';
import type { ProjectEntry } from '../../types';
import {
  danhSachGiaoNhan,
  danhSachCumDuAn,
  danhSachLoaiCauKien,
  laPhanLoaiCongDon,
  type DongGiaoNhan,
} from '../../lib/danhSachGiaoNhan';
import { getEntryType } from '../../screens/ProjectManagementScreen';

interface InDanhSachKienModalProps {
  projectCode: string;
  projectName?: string;
  /** Module của dự án — chính danh sách đang hiển thị trong chi tiết dự án */
  modules: ProjectEntry[];
  onClose: () => void;
}

export function InDanhSachKienModal({
  projectCode,
  projectName,
  modules,
  onClose,
}: InDanhSachKienModalProps) {
  const { t } = useLanguage();

  const [cum, setCum] = useState<'all' | string>('all');
  const [loai, setLoai] = useState<'all' | string>('all');
  const [tuKhoa, setTuKhoa] = useState('');

  const tatCaDong = useMemo(
    () => danhSachGiaoNhan(modules, getEntryType),
    [modules],
  );
  const dsCum = useMemo(() => danhSachCumDuAn(modules), [modules]);
  const dsLoai = useMemo(() => danhSachLoaiCauKien(tatCaDong), [tatCaDong]);

  const dongHienThi = useMemo(() => {
    const q = tuKhoa.trim().toLowerCase();
    return tatCaDong.filter((r) => {
      if (cum !== 'all' && r.cluster !== cum) return false;
      if (loai !== 'all' && r.loai !== loai) return false;
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.cluster.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [tatCaDong, cum, loai, tuKhoa]);

  const ngayIn = useMemo(
    () =>
      new Date().toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [],
  );

  const inDanhSach = () => {
    setTimeout(() => window.print(), 150);
  };

  const selectClass =
    'px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-400 cursor-pointer';

  const bangIn = (
    <table className="w-full border-collapse text-[10px] table-auto text-black">
      <thead>
        <tr className="bg-slate-100">
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap">
            STT
          </th>
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap">
            {t('Cụm')}
          </th>
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap">
            {t('Phân loại')}
          </th>
          <th className="border border-slate-400 px-1 py-1 text-left whitespace-nowrap">
            {t('Tên kiện')}
          </th>
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap">
            {t('SL')}
          </th>
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap">
            {t('Kích thước')}
          </th>
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap">
            {t('Check')}
          </th>
          <th className="border border-slate-400 px-1 py-1 whitespace-nowrap min-w-[110px]">
            {t('Ghi chú')}
          </th>
        </tr>
      </thead>
      <tbody>
        {dongHienThi.map((r, idx) => (
          <tr key={r.key}>
            <td className="border border-slate-400 px-1 py-1 text-center whitespace-nowrap">
              {idx + 1}
            </td>
            <td className="border border-slate-400 px-1 py-1 whitespace-nowrap">
              {r.cluster}
            </td>
            <td className="border border-slate-400 px-1 py-1 whitespace-nowrap">
              {r.loai}
            </td>
            <td className="border border-slate-400 px-1 py-1 whitespace-nowrap">
              {r.name}
            </td>
            <td className="border border-slate-400 px-1 py-1 text-center whitespace-nowrap">
              {r.quantity || ''}
            </td>
            <td className="border border-slate-400 px-1 py-1 text-center whitespace-nowrap">
              {r.size}
            </td>
            <td className="border border-slate-400 px-1 py-1 h-6 whitespace-nowrap">
              <div className="flex items-center justify-center gap-0.5">
                {!laPhanLoaiCongDon(r.loai) &&
                  Array.from({ length: Math.max(1, r.quantity) }).map((_, i) => (
                    <span
                      key={i}
                      data-check-box
                      className="inline-block w-3 h-3 border border-slate-500 rounded-lg"
                    />
                  ))}
              </div>
            </td>
            <td className="border border-slate-400 px-1 py-1" />
          </tr>
        ))}
        {dongHienThi.length === 0 && (
          <tr>
            <td
              colSpan={8}
              className="border border-slate-400 px-2 py-3 text-center text-black"
            >
              {t('Không có cấu kiện nào')}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  return (
    <>
      <div className="fixed inset-0 z-100 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-lg shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-lg shrink-0">
                <ListChecks size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight truncate">
                  {t('In danh sách kiện')}
                </h3>
                <p className="text-[11px] font-bold text-slate-500 truncate">
                  {projectCode}
                  {projectName ? ` · ${projectName}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
              aria-label={t('Đóng')}
            >
              <X size={20} />
            </button>
          </div>

          <div className="px-6 py-3 border-b border-slate-200 bg-slate-100 flex flex-wrap items-center gap-2">
            <select
              value={cum}
              onChange={(e) => setCum(e.target.value)}
              className={selectClass}
              aria-label={t('Cụm')}
            >
              <option value="all">{t('Tất cả cụm')}</option>
              {dsCum.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={loai}
              onChange={(e) => setLoai(e.target.value)}
              className={selectClass}
              aria-label={t('Loại kiện')}
            >
              <option value="all">{t('Tất cả loại kiện')}</option>
              {dsLoai.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={tuKhoa}
              onChange={(e) => setTuKhoa(e.target.value)}
              placeholder={t('Lọc theo tên kiện...')}
              className="px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg outline-none focus:border-indigo-400 min-w-[180px] flex-1"
            />

            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              {dongHienThi.length}/{tatCaDong.length} {t('cấu kiện')}
            </span>
          </div>

          <div className="p-6 overflow-y-auto flex-1">
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              {bangIn}
            </div>
          </div>

          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
            <p className="text-[11px] font-bold text-slate-500">
              {t(
                'Bản in có ô trống để tick tay khi giao / nhận và cột ghi chú.',
              )}
            </p>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-xs uppercase transition-all cursor-pointer"
              >
                {t('Đóng')}
              </button>
              <button
                type="button"
                disabled={dongHienThi.length === 0}
                onClick={inDanhSach}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white rounded-lg font-black text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Printer size={14} />
                {t('In danh sách')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {createPortal(
        <div id="packing-list-print-area">
          <style
            dangerouslySetInnerHTML={{
              __html: `
@page { size: A4 portrait; margin: 10mm; }
@media screen {
  #packing-list-print-area { display: none !important; }
}
@media print {
  html, body {
    background: #ffffff !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  body > *:not(#packing-list-print-area) { display: none !important; }
  #packing-list-print-area {
    display: block !important;
    position: absolute !important;
    left: 0; top: 0;
    width: 100% !important;
    background: white !important;
    color: #0f172a !important;
    padding: 0 !important;
    margin: 0 !important;
    overflow: visible !important;
    min-height: 100vh !important;
  }
  #packing-list-print-area table { width: auto !important; min-width: 100% !important; table-layout: auto !important; border-collapse: collapse !important; }
  #packing-list-print-area th, #packing-list-print-area td { white-space: nowrap !important; }
  /* Bản in chỉ dùng thang xám: không màu nhấn */
  #packing-list-print-area {
    filter: grayscale(100%) !important;
  }
  #packing-list-print-area thead { display: table-header-group !important; }
  #packing-list-print-area tr { page-break-inside: avoid !important; break-inside: avoid !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}
`,
            }}
          />
          <div className="flex items-start justify-between gap-4 border-b border-slate-400 pb-2 mb-3">
            <div>
              <h1 className="text-[15px] font-black uppercase tracking-tight text-black">
                {t('Danh sách kiện giao nhận')}
              </h1>
              <p className="text-[11px] font-bold text-black">
                {t('Dự án')}: {projectCode}
                {projectName ? ` · ${projectName}` : ''}
              </p>
            </div>
            <div className="text-right text-[10px] font-bold text-black">
              <p>
                {t('Ngày in')}: {ngayIn}
              </p>
              <p>
                {t('Tổng số kiện')}: {dongHienThi.length}
              </p>
            </div>
          </div>

          {bangIn}

          <div className="mt-6 grid grid-cols-2 gap-8 text-[11px] font-bold text-black">
            <div className="text-center">
              <p className="uppercase tracking-wider">{t('Người giao hàng')}</p>
              <p className="text-[9px] font-normal italic text-black">
                ({t('Ký, ghi rõ họ tên')})
              </p>
              <div className="h-16" />
            </div>
            <div className="text-center">
              <p className="uppercase tracking-wider">{t('Người nhận hàng')}</p>
              <p className="text-[9px] font-normal italic text-black">
                ({t('Ký, ghi rõ họ tên')})
              </p>
              <div className="h-16" />
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
