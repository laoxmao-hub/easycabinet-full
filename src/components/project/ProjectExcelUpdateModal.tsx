import React from 'react';
import { X } from 'lucide-react';
import { ExcelImportScreen } from '../../screens/ExcelImportScreen';
import { ExcelImportScreenParts } from '../../screens/ExcelImportScreenParts';
import { useLanguage } from '../../lib/LanguageContext';

interface ProjectExcelUpdateModalProps {
    projectCode: string;
    projectName?: string;
    /** 'bom' = cập nhật Excel BOM (chức năng 4) · 'parts' = cập nhật Excel cấu kiện */
    kind?: 'bom' | 'parts';
    onClose: () => void;
}

/**
 * Cập nhật Excel dự án — dùng lại đúng luồng "Cập nhật Excel BOM" (chức năng 4) bên trang Mở rộng:
 * nhập Excel, xem trước thay đổi (thêm/cập nhật/xoá) rồi đồng bộ.
 * Khác với "Nhập Excel BOM" (chỉ tạo mới): ở đây chép đè module có sẵn và xoá module
 * không còn trong file (trừ các loại được bảo vệ như Cánh, Mặt HK, Đợt, CTHT…).
 *
 * kind='parts' dùng luồng cập nhật cấu kiện: so khớp theo tên + kích thước, giữ nguyên QC,
 * lịch sử và số thứ tự, không bao giờ xoá module Thùng.
 */
export function ProjectExcelUpdateModal({
    projectCode,
    projectName,
    kind = 'bom',
    onClose,
}: ProjectExcelUpdateModalProps) {
    const { t } = useLanguage();
    const laCauKien = kind === 'parts';

    return (
        <div className="fixed inset-0 z-[120] flex items-start justify-center p-3 sm:p-6 overflow-y-auto bg-slate-900/60">
            <div className="w-full max-w-7xl my-2 rounded-lg overflow-hidden bg-white border border-slate-200">
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
                    <div className="min-w-0">
                        <div className="text-sm font-black text-slate-800 uppercase tracking-tight truncate">
                            {laCauKien
                                ? t('Cập nhật Excel cấu kiện')
                                : t('Cập nhật Excel dự án')}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                            {laCauKien
                                ? t('Nhập Excel cấu kiện để đồng bộ lại chi tiết cấu kiện của dự án')
                                : t('Nhập Excel BOM để đồng bộ lại cấu kiện của dự án')}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        title={t('Đóng')}
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
                    >
                        <X size={18} />
                    </button>
                </div>
                <div className="p-4">
                    {laCauKien ? (
                        /* Cập nhật Excel cấu kiện: dùng đúng luồng parts_update bản 1116 (xem trước thêm/cập nhật/xoá, giữ QC) */
                        <ExcelImportScreenParts
                            key="parts"
                            embedded
                            initialProject={{ code: projectCode, name: projectName || '' }}
                            onlyImportTypes={['parts_update']}
                            autoQuickMerge={false}
                            onComplete={onClose}
                        />
                    ) : (
                        <ExcelImportScreen
                            key={kind}
                            duAnCoDinh={projectCode}
                            cheDoCapNhat={kind}
                            autoQuickMerge
                            onComplete={onClose}
                        />
                    )}
                </div>
            </div>
        </div>
    );
}
