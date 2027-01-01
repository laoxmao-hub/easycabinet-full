import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, RefreshCw, Plus, Scale, Trash2, Loader2, Truck, QrCode } from 'lucide-react';
import { useLanguage } from '../../lib/LanguageContext';

interface PackingHeaderActionsMenuProps {
    /** Đang xử lý đồng bộ / cập nhật dữ liệu phiếu */
    loading?: boolean;
    onSync: () => void;
    onUpdate: () => void;
    onRecalcWeight: () => void;
    /** Tính và lưu lại rawQR cho toàn bộ kiện của phiếu */
    onSaveRawQR: () => void;
    /** Kiểm tra kiện đã lên xe nào và bổ sung thông tin lên xe còn thiếu */
    onCheckLoad: () => void;
    onDelete: () => void;
}

const MENU_WIDTH = 192; // w-48
const MENU_HEIGHT = 254;

/**
 * Menu 3 chấm ở trang chi tiết phiếu đóng gói: Đồng bộ, Cập nhật, Cân nặng, Xoá phiếu.
 *
 * Menu render qua portal với position: fixed vì khối chứa các nút nằm trong card có
 * overflow riêng — dropdown absolute bên trong sẽ bị cắt.
 */
export function PackingHeaderActionsMenu({
    loading = false,
    onSync,
    onUpdate,
    onRecalcWeight,
    onSaveRawQR,
    onCheckLoad,
    onDelete,
}: PackingHeaderActionsMenuProps) {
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

    const run = (fn: () => void) => {
        setOpen(false);
        fn();
    };

    const itemClass =
        'w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer rounded-lg disabled:opacity-60 disabled:cursor-not-allowed';

    return (
        <div className="flex justify-end">
            <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((v) => !v)}
                className={`shrink-0 flex items-center justify-center w-9 h-9 rounded-lg border transition-all active:scale-95 cursor-pointer ${
                    open
                        ? 'bg-slate-200 border-slate-300 text-slate-700'
                        : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                }`}
                title={t('Tác vụ phiếu đóng gói')}
                aria-label={t('Tác vụ phiếu đóng gói')}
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
                        className="z-[9999] bg-white border border-slate-200 rounded-lg shadow-lg py-1"
                    >
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onSync)}
                            disabled={loading}
                            className={itemClass}
                        >
                            {loading ? (
                                <Loader2 size={14} className="shrink-0 text-indigo-600 animate-spin" />
                            ) : (
                                <RefreshCw size={14} className="shrink-0 text-indigo-600" />
                            )}
                            <span>{t('Đồng bộ')}</span>
                        </button>

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onUpdate)}
                            disabled={loading}
                            className={itemClass}
                        >
                            <Plus size={14} className="shrink-0 text-violet-600" />
                            <span>{t('Cập nhật')}</span>
                        </button>

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onRecalcWeight)}
                            disabled={loading}
                            className={itemClass}
                        >
                            <Scale size={14} className="shrink-0 text-emerald-600" />
                            <span>{t('Cân nặng')}</span>
                        </button>

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onSaveRawQR)}
                            disabled={loading}
                            className={itemClass}
                        >
                            <QrCode size={14} className="shrink-0 text-indigo-600" />
                            <span>{t('Lưu rawQR')}</span>
                        </button>

                        <div className="my-1 border-t border-slate-100" />

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onCheckLoad)}
                            disabled={loading}
                            className={itemClass}
                        >
                            <Truck size={14} className="shrink-0 text-emerald-600" />
                            <span>{t('Kiểm tra lên xe')}</span>
                        </button>

                        <div className="my-1 border-t border-slate-100" />

                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => run(onDelete)}
                            className="w-full flex items-center space-x-2 px-3 py-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer rounded-lg"
                        >
                            <Trash2 size={14} className="shrink-0" />
                            <span>{t('Xoá phiếu')}</span>
                        </button>
                    </div>,
                    document.body,
                )}
        </div>
    );
}
