/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * MÃ KIỆN có tô màu phần cá thể "#X/Y".
 *
 * Một kiện nhiều cá thể hiển thị "BAT.T1 #1/2" — phần "#1/2" được tô màu khác
 * để đọc nhanh đang xem kiện thứ mấy trên tổng bao nhiêu, không bị lẫn vào mã.
 */

interface KienCodeProps {
    label?: string | null;
    /** Class áp cho cả mã (màu/kích thước chữ) */
    className?: string;
    /** Class riêng cho phần "#X/Y" (mặc định indigo) */
    suffixClassName?: string;
}

const SUFFIX_RE = /^(.*?)(\s*#\s*\d+\s*\/\s*\d+)\s*$/;

export function KienCode({
    label,
    className,
    suffixClassName = 'text-indigo-600',
}: KienCodeProps) {
    const text = String(label ?? '');
    const match = text.match(SUFFIX_RE);
    if (!match) return <span className={className}>{text}</span>;

    return (
        <span className={className}>
            {match[1]}
            <span className={suffixClassName}>{match[2]}</span>
        </span>
    );
}
