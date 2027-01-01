import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, FileEdit, CheckCircle, RotateCcw, Trash2, Loader2, RefreshCw, CheckSquare, Eraser } from 'lucide-react';
import { useLanguage } from '../../lib/LanguageContext';

interface ProjectHeaderActionsMenuProps {
    /** Dự án đã được đánh dấu hoàn tất chưa */
    isCompleted: boolean;
    /** Đang xử lý hoàn tất / bỏ hoàn tất */
    completing?: boolean;
    onEdit: () => void;
    /** Mở luồng cập nhật lại dự án từ Excel (đồng bộ cấu kiện + BOM) */
    onUpdateExcel: () => void;
    /** Mở luồng cập nhật Excel cấu kiện (chi tiết cấu kiện theo tên + kích thước) */
    onUpdateExcelParts?: () => void;
    onToggleComplete: () => void;
    onDelete: () => void;
    /** Pass bù giai đoạn QC cho các kiện đã pass Hoàn Thiện nhưng thiếu bước trước */
    onPassBuGiaiDoan?: () => void;
    /** Đang chạy pass bù */
    passBuLoading?: boolean;
    /** Gỡ trạng thái chờ kiểm của các kiện không nằm trong phiếu QC (giữ pass/fail) */
    onXoaPendingNgoaiPhieu?: () => void;
    /** Đang gỡ pending */
    xoaPendingLoading?: boolean;
}

const MENU_WIDTH = 208; // w-52
const MENU_HEIGHT = 306;

/**
 * Menu 3 chấm ở header trang chi tiết dự án: Sửa dự án, Hoàn tất, Xoá dự án.
 *
 * Menu được render qua portal với position: fixed vì khối header chứa các nút
 * có overflow-x-auto (dropdown absolute bên trong sẽ bị cắt, không hiển thị gì).
 */
export function ProjectHeaderActionsMenu({
    isCompleted,
    completing = false,
    onEdit,
    onUpdateExcel,
    onUpdateExcelParts,
    onToggleComplete,
    onDelete,
    onPassBuGiaiDoan,
    passBuLoading = false,
    onXoaPendingNgoaiPhieu,
    xoaPendingLoading = false,
}: ProjectHeaderActionsMenuProps) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
    const buttonRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);

    const updatePosition = () => {
        const btn = buttonRef.current;
        if (!btn) return;
        const rect = btn.getBoundingClientRect();
        const openUp = rect.bottom + MENU_HEIGHT + 8 > window.innerHeight;
        setPos({
            top: openUp ? Math.max(8, rect.top - MENU_HEIGHT - 4) : rect.bottom + 4,
            left: Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8)),
        });
    };

    useLayoutEffect(() => {
        if (open) updatePosition();
    }, [open]);

    // Đóng menu khi bấm ra ngoài, nhấn Esc, hoặc khi trang cuộn/đổi kích thước
    useEffect(() => {
        if (!open) return;
        const handlePointer = (e: MouseEvent | TouchEvent) => {
            const target = e.target as Node;
            if (menuRef.current?.contains(target)) return;
            if (buttonRef.current?.contains(target)) return;
            setOpen(false);
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
        };
        const handleViewport = () => setOpen(false);
        document.addEventListener('mousedown', handlePointer);
        document.addEventListener('touchstart', handlePointer);
        document.addEventListener('keydown', handleKey);
        window.addEventListener('resize', handleViewport);
        window.addEventListener('scroll', handleViewport, true);
        return () => {
            document.removeEventListener('mousedown', handlePointer);
            document.removeEventListener('touchstart', handlePointer);
            document.removeEventListener('keydown', handleKey);
            window.removeEventListener('resize', handleViewport);
            window.removeEventListener('scroll', handleViewport, true);
        };
    }, [open]);

    // Đổi trạng thái hoàn tất (dữ liệu đổi) → đóng menu để không dính trạng thái cũ
    useEffect(() => {
        setOpen(false);
    }, [isCompleted]);

    const run = (fn: () => void) => {
        setOpen(false);
        fn();
    };

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((v) => !v)}
                className={`hidden lg:flex shrink-0 items-center justify-center w-8 h-8 rounded-lg border transition-all active:scale-95 cursor-pointer shadow-none ${
                    open
                        ? 'bg-slate-200 border-slate-300 text-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                }`}
                title={t('Tác vụ dự án')}
                aria-label={t('Tác vụ dự án')}
                aria-expanded={open}
                aria-haspopup="menu"
            >
                <MoreVertical size={16} />
            </button>

            {open &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="menu"
                        style={{ position: 'fixed', top: pos.top, left: pos.left, width: MENU_WIDTH }}
                        className="z-[9999] bg-white border border-slate-200 rounded-lg shadow-lg py-1 animate-fade-in"
                    >
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onEdit)}
                            className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg"
                        >
                            <FileEdit size={14} className="shrink-0 text-emerald-600" />
                            <span>{t('Sửa Dự Án')}</span>
                        </button>

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onUpdateExcel)}
                            className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg"
                        >
                            <RefreshCw size={14} className="shrink-0 text-indigo-600" />
                            <span>{t('Cập nhật Excel dự án')}</span>
                        </button>

                        {onUpdateExcelParts && (
                            <button
                                type="button"
                                role="menuitem"
                                onClick={() => run(onUpdateExcelParts)}
                                className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg"
                            >
                                <RefreshCw size={14} className="shrink-0 text-blue-600" />
                                <span>{t('Cập nhật Excel cấu kiện')}</span>
                            </button>
                        )}

                        {onPassBuGiaiDoan && (
                            <button
                                type="button"
                                role="menuitem"
                                onClick={() => run(onPassBuGiaiDoan)}
                                disabled={passBuLoading}
                                title={t(
                                    'Pass bù công đoạn: kiện đã đóng gói hoặc đã pass Hoàn Thiện mà các bước trước chưa pass sẽ được pass bù',
                                )}
                                className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {passBuLoading ? (
                                    <Loader2 size={14} className="shrink-0 text-amber-500 animate-spin" />
                                ) : (
                                    <CheckSquare size={14} className="shrink-0 text-amber-600" />
                                )}
                                <span>{t('Pass bù')}</span>
                            </button>
                        )}

                        {onXoaPendingNgoaiPhieu && (
                            <button
                                type="button"
                                role="menuitem"
                                onClick={() => run(onXoaPendingNgoaiPhieu)}
                                disabled={xoaPendingLoading}
                                title={t(
                                    'Gỡ trạng thái Chờ kiểm của các kiện không nằm trong phiếu QC; trạng thái pass/fail giữ nguyên',
                                )}
                                className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {xoaPendingLoading ? (
                                    <Loader2 size={14} className="shrink-0 text-rose-500 animate-spin" />
                                ) : (
                                    <Eraser size={14} className="shrink-0 text-rose-600" />
                                )}
                                <span>{t('Xoá pending ngoài phiếu')}</span>
                            </button>
                        )}

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onToggleComplete)}
                            disabled={completing}
                            className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {completing ? (
                                <Loader2 size={14} className="shrink-0 text-amber-500 animate-spin" />
                            ) : isCompleted ? (
                                <RotateCcw size={14} className="shrink-0 text-amber-500" />
                            ) : (
                                <CheckCircle size={14} className="shrink-0 text-emerald-600" />
                            )}
                            <span>
                                {isCompleted
                                    ? t('Bỏ đánh dấu hoàn tất')
                                    : t('Đánh dấu hoàn tất')}
                            </span>
                        </button>

                        <div className="my-1 border-t border-slate-100" />

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onDelete)}
                            className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer rounded-lg"
                        >
                            <Trash2 size={14} className="shrink-0" />
                            <span>{t('Xóa dự án')}</span>
                        </button>
                    </div>,
                    document.body,
                )}
        </>
    );
}
