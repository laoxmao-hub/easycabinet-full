import React from 'react';
import { useLanguage } from '../../lib/LanguageContext';
import { navigateInApp } from '../../lib/appNavigation';

export type PackingLoadingInfo = {
  key: string;
  listId: string;
  title: string;
  itemName: string;
  itemId?: string;
  instanceIndex?: number;
  loadedPklId?: string;
  loadedPklCode?: string;
};

type Props = {
  infos: PackingLoadingInfo[];
  /** Dùng trong bảng Chi tiết cấu kiện của màn Dự án (chữ nhỏ hơn) */
  compact?: boolean;
};

/**
 * Phiếu đóng gói + phiếu lên hàng của cấu kiện dạng bảng (giống bảng QC từng kiện):
 * mỗi dòng là một kiện, cột trái là kiện, giữa là phiếu đóng gói, phải là phiếu lên hàng.
 */
export function PackingLoadingLinks({ infos, compact = false }: Props) {
  const { t } = useLanguage();
  if (infos.length === 0) return null;

  const rows = new Map<string, PackingLoadingInfo[]>();
  infos.forEach((p) => {
    const k = p.instanceIndex == null ? 'module' : `#${p.instanceIndex}`;
    const arr = rows.get(k);
    if (arr) arr.push(p);
    else rows.set(k, [p]);
  });

  const th = compact
    ? 'px-1.5 py-1 text-[10px] font-black text-slate-500 uppercase tracking-wider'
    : 'px-2 py-1.5 text-[9px] font-black text-slate-500 uppercase tracking-wider';
  const td = compact ? 'px-1.5 py-1' : 'px-2 py-1.5';
  // Mã phiếu dài → cho xuống dòng để đọc đủ mã trong khung hẹp; chỉ dùng màu chữ, không nền
  const chip = compact
    ? 'block w-full text-[10px] font-mono font-bold text-left break-words leading-tight'
    : 'block w-full text-[11px] font-mono font-bold text-left break-words leading-tight';

  return (
    <div className="overflow-x-auto border border-slate-200 rounded-lg">
      <table className={`w-full table-fixed ${compact ? 'min-w-[300px]' : 'min-w-[360px]'}`}>
        <thead>
          <tr className="bg-slate-100 border-b border-slate-200">
            <th className={`${th} text-left w-12`}>{t('Kiện')}</th>
            <th className={th}>{t('Phiếu đóng gói')}</th>
            <th className={th}>{t('Phiếu lên hàng')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {Array.from(rows.entries()).map(([k, list]) => {
            const kien = list[0].instanceIndex;

            // Phiếu lên hàng: bỏ trùng theo mã phiếu
            const seen = new Set<string>();
            const lenHang = list.filter((p) => {
              const id = p.loadedPklId || p.loadedPklCode;
              if (!id || seen.has(id)) return false;
              seen.add(id);
              return true;
            });

            return (
              <tr key={k} className="bg-white align-top hover:bg-indigo-100/30 transition-colors">
                <td className={`${td} text-left`}>
                  <span className={`font-black text-slate-700 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
                    {kien != null ? `#${kien}` : '—'}
                  </span>
                </td>

                <td className={`${td} space-y-1`}>
                  {list.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => navigateInApp({ tab: 'packing', packingListId: p.listId, moduleName: p.itemName, instanceIndex: p.instanceIndex, itemId: p.itemId })}
                      className={`${chip} cursor-pointer text-indigo-700 hover:underline`}
                      title={p.title}
                    >
                      {p.title}
                    </button>
                  ))}
                </td>

                <td className={`${td} space-y-1`}>
                  {lenHang.length === 0 ? (
                    <span className={`block font-bold text-slate-400 ${compact ? 'text-[10px]' : 'text-[11px]'}`}>
                      {t('Chưa lên hàng')}
                    </span>
                  ) : (
                    lenHang.map((p) => {
                      const code = p.loadedPklCode || p.loadedPklId || '';
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => navigateInApp({ tab: 'loading', pklId: p.loadedPklId || undefined, pklCode: p.loadedPklId ? undefined : (p.loadedPklCode || undefined) })}
                          className={`${chip} cursor-pointer text-emerald-700 hover:underline`}
                          title={code}
                        >
                          {code}
                        </button>
                      );
                    })
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
