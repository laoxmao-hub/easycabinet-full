import React, { useMemo, useState } from 'react';
import { Search, X, Code } from 'lucide-react';
import { PackingItem, PackingList } from '../../types';
import { useLanguage } from '../../lib/LanguageContext';
import { useAlert } from '../../lib/AlertContext';

interface PackingLookupModalProps {
    open: boolean;
    onClose: () => void;
    /** Toàn bộ phiếu đóng gói để tra cứu */
    lists: PackingList[];
}

/**
 * Tra cứu kiện đóng gói: nhập tên kiện, xem toàn bộ dữ liệu của kiện dạng JSON.
 * Dùng ở màn danh sách phiếu đóng gói (màn chi tiết có bản riêng cùng hành vi).
 */
export function PackingLookupModal({ open, onClose, lists }: PackingLookupModalProps) {
    const { t } = useLanguage();
    const { showSuccess } = useAlert();
    const [query, setQuery] = useState('');
    const [key, setKey] = useState<string | null>(null);

    const matches = useMemo(() => {
        const q = (query || '').trim().toLowerCase();
        if (!q) return [] as { key: string; item: PackingItem; list: PackingList }[];
        const out: { key: string; item: PackingItem; list: PackingList }[] = [];
        lists.forEach(list => {
            (list.items || []).forEach((item, index) => {
                const hay = `${item.name || ''} ${item.cluster || ''} ${item.subType || ''}`.toLowerCase();
                if (hay.includes(q)) out.push({ key: `${list.id}::${index}`, item, list });
            });
        });
        return out.slice(0, 50);
    }, [query, lists]);

    const selected = useMemo(
        () => matches.find(m => m.key === key) || matches[0] || null,
        [matches, key],
    );

    const json = useMemo(() => {
        if (!selected) return '';
        const { item, list } = selected;
        const createdAt = (list as any).createdAt;
        const createdIso = createdAt && typeof createdAt?.toDate === 'function'
            ? createdAt.toDate().toISOString()
            : (createdAt instanceof Date ? createdAt.toISOString() : createdAt);
        return JSON.stringify({
            packingList: {
                id: list.id,
                title: list.title,
                projectCode: list.projectCode || '',
                isCompleted: !!list.isCompleted,
                createdAt: createdIso,
            },
            item,
        }, null, 2);
    }, [selected]);

    if (!open) return null;

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-3xl max-h-[88vh] rounded-lg border border-gray-100 shadow-2xl flex flex-col overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-slate-100">
                    <div className="flex items-center gap-2">
                        <Search size={18} className="text-indigo-600" />
                        <div>
                            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wide">
                                {t("Tra cứu kiện đóng gói")}
                            </h3>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                Nhập tên kiện để xem toàn bộ dữ liệu (JSON)
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-all cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="p-4 border-b border-gray-100 space-y-2">
                    <input
                        autoFocus
                        value={query}
                        onChange={e => { setQuery(e.target.value); setKey(null); }}
                        placeholder="Nhập tên / mã kiện đóng gói (VD: TN_TD01_01)..."
                        className="w-full bg-slate-100 border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
                    />
                    {query.trim() && (
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                            {matches.length} kiện khớp
                        </p>
                    )}
                    {matches.length > 1 && (
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                            {matches.map(m => (
                                <button
                                    key={m.key}
                                    onClick={() => setKey(m.key)}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wide border transition-all cursor-pointer ${selected?.key === m.key
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-400'
                                        }`}
                                >
                                    {m.item.name}{m.list.projectCode ? ` · ${m.list.projectCode}` : ''}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex-1 min-h-0 overflow-auto bg-slate-100 p-4">
                    {json ? (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Dữ liệu kiện</span>
                                <button
                                    onClick={() => {
                                        navigator.clipboard?.writeText(json);
                                        showSuccess('Đã copy JSON');
                                    }}
                                    className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-slate-100 transition-all cursor-pointer"
                                >
                                    Copy JSON
                                </button>
                            </div>
                            <pre className="bg-white border border-slate-200 rounded-lg p-4 text-[11px] leading-relaxed font-mono text-slate-700 overflow-auto max-h-[52vh] whitespace-pre">
                                {json}
                            </pre>
                        </div>
                    ) : (
                        <div className="py-14 text-center text-slate-400 space-y-1">
                            <Code size={32} className="mx-auto text-slate-300" />
                            <p className="text-xs font-black uppercase tracking-widest">
                                {query.trim() ? 'Không tìm thấy kiện phù hợp' : 'Chưa nhập tên kiện'}
                            </p>
                        </div>
                    )}
                </div>

                <div className="px-5 py-3 border-t border-gray-100 flex justify-end bg-slate-100">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-slate-100 transition-all cursor-pointer"
                    >
                        Đóng
                    </button>
                </div>
            </div>
        </div>
    );
}
