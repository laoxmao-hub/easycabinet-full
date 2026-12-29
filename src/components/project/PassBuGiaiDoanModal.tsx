import React from 'react';
import { CheckSquare, Loader2, X } from 'lucide-react';
import { useLanguage } from '../../lib/LanguageContext';
import {
    QC_STAGE_LABEL,
    type PassBuPlan,
    type QcStageId,
} from '../../lib/qcPassBuInstance';

const STAGE_CHIP: Record<QcStageId, string> = {
    white: 'bg-slate-200 text-slate-700',
    paint: 'bg-sky-100 text-sky-700',
    finish: 'bg-emerald-100 text-emerald-700',
    pack: 'bg-violet-100 text-violet-700',
};

interface PassBuGiaiDoanModalProps {
    plan: PassBuPlan;
    /** Đang ghi dữ liệu */
    loading?: boolean;
    onClose: () => void;
    onConfirm: () => void | Promise<void>;
}

/**
 * Xem trước pass bù: liệt kê từng kiện và đúng các giai đoạn sẽ được pass bù.
 * Chỉ ghi dữ liệu khi người dùng bấm "Pass bù".
 */
export function PassBuGiaiDoanModal({
    plan,
    loading = false,
    onClose,
    onConfirm,
}: PassBuGiaiDoanModalProps) {
    const { t } = useLanguage();

    const soKien = plan.items.length;
    const soDongGoi = plan.soPack;
    const soTheoPhieu = plan.soSheet;

    return (
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="bg-white w-[min(720px,94vw)] max-h-[88vh] rounded-lg border border-gray-100 shadow-xl flex flex-col overflow-hidden"
            >
                <div className="px-4 py-3 border-b border-gray-100 bg-slate-100 flex items-start justify-between gap-3 shrink-0">
                    <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <CheckSquare size={18} />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">
                                {t('Pass bù giai đoạn')}
                            </h3>
                            <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                                {t('Kiện đã đóng gói hoặc đã qua bước sau nhưng thiếu dữ liệu pass ở bước trước')}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                        title={t('Đóng')}
                    >
                        <X size={16} />
                    </button>
                </div>

                <div className="px-4 py-3 flex flex-wrap items-center gap-2 shrink-0 border-b border-gray-100">
                    <span className="text-[11px] font-black text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-2 py-1">
                        {soKien} {t('kiện')}
                    </span>
                    {soDongGoi > 0 && (
                        <span className="text-[11px] font-black text-violet-700 bg-violet-100 border border-violet-200 rounded-lg px-2 py-1">
                            {soDongGoi} {t('kiện pass bù Đóng Gói')}
                        </span>
                    )}
                    {soTheoPhieu > 0 && (
                        <span className="text-[11px] font-black text-amber-700 bg-amber-100 border border-amber-200 rounded-lg px-2 py-1">
                            {soTheoPhieu}{' '}
                            {t('kiện đã đóng gói theo phiếu, module chưa có dữ liệu QC')}
                        </span>
                    )}
                </div>

                <div className="overflow-y-auto flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 z-10 bg-white">
                            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                                <th className="px-4 py-2 border-b border-gray-100">
                                    {t('Tên kiện')}
                                </th>
                                <th className="px-4 py-2 border-b border-gray-100">
                                    {t('Giai đoạn pass bù')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {plan.items.map((item, idx) => (
                                <tr
                                    key={`${item.moduleId}-${item.instanceLabel || 'm'}-${idx}`}
                                    className="border-b border-gray-100 last:border-b-0 hover:bg-slate-100"
                                >
                                    <td className="px-4 py-2 align-top">
                                        <div className="text-xs font-bold text-slate-800 break-words">
                                            {item.moduleCode}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                            {item.instanceLabel && (
                                                <span className="text-[10px] font-black text-slate-500">
                                                    {item.instanceLabel}
                                                </span>
                                            )}
                                            {item.packed && (
                                                <span className="text-[10px] font-black text-violet-700 bg-violet-100 rounded-lg px-1.5">
                                                    {t('Đã đóng gói')}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-4 py-2 align-top">
                                        <div className="flex flex-wrap gap-1">
                                            {item.stages.map((stage) => (
                                                <span
                                                    key={stage}
                                                    className={`text-[10px] font-black uppercase tracking-wide rounded-lg px-2 py-0.5 border border-transparent ${STAGE_CHIP[stage]}`}
                                                >
                                                    {t(QC_STAGE_LABEL[stage])}
                                                </span>
                                            ))}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="px-4 py-3 border-t border-gray-100 bg-white flex items-center justify-end gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {t('Hủy')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={loading}
                        className="px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                        {loading ? (
                            <Loader2 size={13} className="animate-spin" />
                        ) : (
                            <CheckSquare size={13} />
                        )}
                        {t('Pass bù')}
                    </button>
                </div>
            </div>
        </div>
    );
}
