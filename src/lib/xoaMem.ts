/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * XOÁ MỀM DỰ ÁN (xoá ở Lệnh sản xuất)
 *
 * Xoá dự án KHÔNG xoá dữ liệu Firestore. Toàn bộ hồ sơ, cấu kiện, phiếu đóng gói,
 * phiếu lên hàng, phiếu QC vẫn nằm nguyên; mỗi bản ghi chỉ được gắn dấu `daXoa`
 * kèm người/ngày xoá. App bỏ qua các bản ghi có dấu này khi tải, nên với người
 * dùng dự án "biến mất" nhưng vẫn khôi phục được.
 */

import {
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    updateDoc,
    where,
    writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { findProjectConfigId } from './dualWrite';

/** Bản ghi (hoặc tài liệu) đã bị đánh dấu xoá mềm hay chưa */
export const laDaXoa = (x: any) => !!x?.daXoa;

/** Bỏ mọi bản ghi đã xoá mềm khỏi danh sách trước khi hiển thị */
export const locBoDaXoa = <T,>(ds: readonly T[]): T[] =>
    ds.filter((x) => !laDaXoa(x));

/**
 * Chứng từ của dự án được tải độc lập với danh sách dự án (màn Đóng Gói, Lên
 * Hàng, Kiểm Hàng) nên phải đánh dấu riêng, nếu không chúng vẫn hiện lên.
 */
const KHO_CHUNG_TU: Array<{
    kho: string;
    truong: string;
    kieu: '==' | 'array-contains';
}> = [
    { kho: 'packing', truong: 'projectCode', kieu: '==' },
    { kho: 'loading', truong: 'projectCodes', kieu: 'array-contains' },
    { kho: 'loading', truong: 'projectId', kieu: '==' },
    { kho: 'qc_tickets', truong: 'projectCode', kieu: '==' },
];

/** Giới hạn 500 thao tác mỗi batch của Firestore */
const BATCH_SIZE = 400;

const dauXoa = (boi: string, nguon: string) => ({
    daXoa: true,
    daXoaLuc: serverTimestamp(),
    daXoaBoi: boi || '',
    daXoaTu: nguon,
});

const dauKhoiPhuc = (boi: string) => ({
    daXoa: false,
    khoiPhucLuc: serverTimestamp(),
    khoiPhucBoi: boi || '',
});

async function danhDauMotKho(
    projectCode: string,
    kho: string,
    truong: string,
    kieu: '==' | 'array-contains',
    payload: Record<string, any>,
): Promise<number> {
    try {
        const snap = await getDocs(
            query(collection(db, kho), where(truong, kieu as any, projectCode)),
        );
        if (snap.empty) return 0;
        for (let i = 0; i < snap.docs.length; i += BATCH_SIZE) {
            const batch = writeBatch(db);
            snap.docs.slice(i, i + BATCH_SIZE).forEach((d) => {
                batch.update(d.ref, payload);
            });
            await batch.commit();
        }
        return snap.size;
    } catch (err) {
        console.error(`[xoaMem] Lỗi đánh dấu ${kho}.${truong}:`, err);
        return 0;
    }
}

export interface KetQuaXoaMem {
    configId: string | null;
    /** Số bản ghi được đánh dấu theo từng kho */
    theoKho: Record<string, number>;
    tong: number;
}

/**
 * Đánh dấu dự án đã xoá: hồ sơ dự án + chứng từ đóng gói / lên hàng / QC.
 * Không xoá bất kỳ document nào.
 */
export async function danhDauXoaMemDuAn(opts: {
    projectCode: string;
    configId?: string | null;
    boi?: string;
    nguon?: string;
}): Promise<KetQuaXoaMem> {
    const { projectCode } = opts;
    const nguon = opts.nguon || 'donHang';
    const payload = dauXoa(opts.boi || '', nguon);

    let configId = opts.configId || null;
    if (!configId) {
        try {
            configId = await findProjectConfigId(projectCode);
        } catch (err) {
            console.error('[xoaMem] Không tìm được hồ sơ dự án:', err);
        }
    }
    if (configId) {
        try {
            const cfgRef = doc(db, 'projectConfigs', configId);
            let boSung: Record<string, any> = {};
            // Xoá ĐƠN HÀNG SẢN XUẤT: gỡ luôn dấu "đã lên đơn" trên hồ sơ dự án, nếu không
            // hồ sơ sẽ mãi bị khoá với thông báo "đã lên đơn hàng sản xuất" ở màn Dự án.
            // Giá trị cũ được lưu lại để khôi phục đơn khi bỏ dấu xoá.
            if (nguon === 'donHang') {
                const snap = await getDoc(cfgRef);
                const data: any = snap.exists() ? snap.data() : null;
                if (data?.donHangSXLuc) {
                    boSung = {
                        donHangSXTruocXoa: {
                            luc: data.donHangSXLuc || '',
                            boi: data.donHangSXBoi || '',
                            nguon: data.donHangSXNguon || '',
                        },
                        donHangSXLuc: '',
                        donHangSXBoi: '',
                        donHangSXNguon: '',
                    };
                }
            }
            await updateDoc(cfgRef, { ...payload, ...boSung });
        } catch (err) {
            console.error('[xoaMem] Không đánh dấu được hồ sơ dự án:', err);
        }
    }

    const theoKho: Record<string, number> = {};
    for (const { kho, truong, kieu } of KHO_CHUNG_TU) {
        const so = await danhDauMotKho(
            projectCode,
            kho,
            truong,
            kieu,
            payload,
        );
        const key = `${kho}.${truong}`;
        theoKho[key] = Math.max(theoKho[key] || 0, so);
    }

    return {
        configId,
        theoKho,
        tong: Object.values(theoKho).reduce((a, b) => a + b, 0),
    };
}

/** Bỏ dấu xoá: dự án hiện lại trong app với nguyên dữ liệu cũ */
export async function khoiPhucXoaMemDuAn(opts: {
    projectCode: string;
    configId?: string | null;
    boi?: string;
}): Promise<string | null> {
    const { projectCode } = opts;
    const payload = dauKhoiPhuc(opts.boi || '');

    let configId = opts.configId || null;
    if (!configId) {
        try {
            configId = await findProjectConfigId(projectCode);
        } catch (err) {
            console.error('[xoaMem] Không tìm được hồ sơ dự án:', err);
        }
    }
    if (!configId) return null;

    const cfgRef = doc(db, 'projectConfigs', configId);
    let boSung: Record<string, any> = {};
    try {
        const snap = await getDoc(cfgRef);
        const bk: any = snap.exists() ? (snap.data() as any)?.donHangSXTruocXoa : null;
        if (bk?.luc) {
            boSung = {
                donHangSXLuc: bk.luc,
                donHangSXBoi: bk.boi || '',
                donHangSXNguon: bk.nguon || '',
                donHangSXTruocXoa: '',
            };
        }
    } catch (err) {
        console.error('[xoaMem] Không đọc được dấu đơn hàng đã lưu:', err);
    }

    await updateDoc(cfgRef, { ...payload, ...boSung });

    for (const { kho, truong, kieu } of KHO_CHUNG_TU) {
        await danhDauMotKho(projectCode, kho, truong, kieu, payload);
    }
    return configId;
}
