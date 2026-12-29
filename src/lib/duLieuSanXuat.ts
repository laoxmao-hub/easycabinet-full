/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * DỮ LIỆU SẢN XUẤT LẤY TỪ PHÂN HỆ KỸ THUẬT
 *
 * Quản Lý Kỹ Thuật lưu phần dữ liệu của từng dự án (BOQ, shop drawing, BOM tạm,
 * bản vẽ 3D, cấu kiện + hồ sơ) trong kho `engineeringStore`, mỗi dự án một
 * document khoá `draco-project-extras-v2:<mã dự án>` (xem engineeringProjectStore).
 *
 * Mỗi cấu kiện có bốn phần hồ sơ (BOM, Checklist, Bản vẽ lắp ráp, File CNC).
 * Đủ cả bốn phần được duyệt thì hồ sơ tự phát hành (`released.at` có ngày) —
 * đó là lúc nhà máy có dữ liệu để bắt đầu sản xuất.
 */

import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { EXTRAS_LEGACY_KEY, EXTRAS_PROJECT_PREFIX } from './engineeringProjectStore';

export const PHAN_HO_SO = [
    { key: 'bom', ten: 'BOM' },
    { key: 'checklist', ten: 'Checklist' },
    { key: 'assembly', ten: 'Bản vẽ lắp ráp' },
    { key: 'cnc', ten: 'File CNC' },
] as const;

export interface FileKyThuat {
    id: string;
    name: string;
    size?: number;
    uploadedAt?: string;
}

export interface CauKienSX {
    code: string;
    name: string;
    zone?: string;
    phatHanhLuc: string | null;
    phatHanhBoi: string;
    /** Trạng thái từng phần hồ sơ: not_started | in_progress | approved | changes_requested */
    phan: Record<string, string>;
    /** Số phần hồ sơ đã được duyệt của cấu kiện */
    soDuyet: number;
}

export interface DuLieuSX {
    tong: number;
    daPhatHanh: number;
    /** Số cấu kiện đã được duyệt cho từng phần hồ sơ */
    theoPhan: Record<string, number>;
    cauKien: CauKienSX[];
    /** Có đủ dữ liệu để nhà máy bắt đầu sản xuất hay chưa */
    sanSang: boolean;
}

export const duLieuSXRong = (): DuLieuSX => ({
    tong: 0,
    daPhatHanh: 0,
    theoPhan: Object.fromEntries(PHAN_HO_SO.map((p) => [p.key, 0])),
    cauKien: [],
    sanSang: false,
});

/** Đọc phần dữ liệu sản xuất của MỘT dự án từ extras đã lưu bên Quản Lý Kỹ Thuật */
function docMotDuAn(phan: any): DuLieuSX {
    const m = duLieuSXRong();
    const ds: any[] = Array.isArray(phan?.components) ? phan.components : [];
    m.tong = ds.length;
    m.cauKien = ds.map((c: any) => {
        const trangThai: Record<string, string> = {};
        let soDuyet = 0;
        PHAN_HO_SO.forEach((p) => {
            const st = c?.dossier?.[p.key]?.status || 'not_started';
            trangThai[p.key] = st;
            if (st === 'approved') {
                soDuyet += 1;
                m.theoPhan[p.key] += 1;
            }
        });
        const luc = c?.released?.at || null;
        if (luc) m.daPhatHanh += 1;
        return {
            code: c?.code || '',
            name: c?.name || '',
            zone: c?.zone || '',
            phatHanhLuc: luc,
            phatHanhBoi: c?.released?.by || '',
            phan: trangThai,
            soDuyet,
        };
    });
    m.sanSang = m.daPhatHanh > 0;
    return m;
}

/**
 * Theo dõi dữ liệu sản xuất của mọi dự án, cập nhật ngay khi Quản Lý Kỹ Thuật đổi.
 * Document gộp kiểu cũ (`draco-project-extras-v1`) vẫn được đọc làm nguồn dự phòng
 * cho dự án chưa có document riêng.
 */
export function useDuLieuSanXuat() {
    const [theoDuAn, setTheoDuAn] = useState<Record<string, DuLieuSX>>({});

    useEffect(() => {
        const unsub = onSnapshot(
            collection(db, 'engineeringStore'),
            (snap) => {
                const ket: Record<string, DuLieuSX> = {};
                let gop: any = null;
                snap.docs.forEach((d) => {
                    const data = d.data() as any;
                    const key = String(data?.key || '');
                    const value = typeof data?.value === 'string' ? data.value : '';
                    if (!value) return;
                    let parsed: any;
                    try {
                        parsed = JSON.parse(value);
                    } catch {
                        return; // dữ liệu hỏng thì bỏ qua dòng đó, không làm treo màn hình
                    }
                    if (key === EXTRAS_LEGACY_KEY) {
                        gop = parsed;
                        return;
                    }
                    if (!key.startsWith(EXTRAS_PROJECT_PREFIX)) return;
                    const code = key.slice(EXTRAS_PROJECT_PREFIX.length);
                    if (code) ket[code] = docMotDuAn(parsed);
                });
                if (gop && typeof gop === 'object') {
                    Object.entries(gop).forEach(([code, phan]) => {
                        if (code && !ket[code]) ket[code] = docMotDuAn(phan);
                    });
                }
                setTheoDuAn(ket);
            },
            (err) => console.error('Lỗi tải dữ liệu sản xuất:', err),
        );
        return () => unsub();
    }, []);

    const cuaDuAn = (ma: string): DuLieuSX => theoDuAn[ma] || duLieuSXRong();
    return { theoDuAn, cuaDuAn };
}
