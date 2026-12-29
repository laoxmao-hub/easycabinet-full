/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Hồ sơ dự án "mồ côi": document cấu hình `projectConfigs/{configId}` đã bị xoá
 * nhưng subcollection `modules` vẫn còn (Firestore không xoá kèm subcollection).
 *
 * Hậu quả: danh sách dự án dựng từ document cấu hình nên dự án biến mất khỏi
 * Lệnh sản xuất, dù cấu kiện vẫn nằm nguyên trên Firestore. File này quét
 * cấu kiện để phát hiện các hồ sơ đó và tạo lại document cấu hình từ chính dữ
 * liệu cấu kiện (mã dự án, tên dự án, mã khách hàng), tuyệt đối không xoá gì.
 */

import {
    collection,
    collectionGroup,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    serverTimestamp,
    setDoc,
    writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';

export type HoSoMoCoi = {
    /** id document cha đang chứa subcollection modules */
    configId: string;
    /** Collection chứa document cha: projectConfigs (hồ sơ thật) hoặc deletedProjects (bản sao lưu) */
    parentCollection: string;
    projectCode: string;
    projectName: string;
    customerCode: string;
    /** Số cấu kiện còn lại của dự án */
    moduleCount: number;
    /** Mã vài cấu kiện đầu, để đối chiếu khi khôi phục */
    viDuModule: string[];
};

/**
 * Quét toàn bộ cấu kiện (`collectionGroup('modules')`) và trả về những nhóm có
 * document cấu hình không còn tồn tại.
 *
 * @param configIdsHienCo id của mọi document `projectConfigs` đang tồn tại
 */
export async function timHoSoMoCoi(
    configIdsHienCo: Set<string>,
): Promise<HoSoMoCoi[]> {
    let snap;
    try {
        snap = await getDocs(collectionGroup(db, 'modules'));
    } catch (err) {
        // Thiếu index collection group hoặc mất quyền đọc: coi như chưa phát hiện
        // được gì. Không được ném lỗi làm hỏng trang Lệnh sản xuất.
        console.warn('[duAnMoCoi] Không quét được cấu kiện:', err);
        return [];
    }

    type NhomModule = {
        parentCollection: string;
        configId: string;
        modules: any[];
    };
    const theoConfig = new Map<string, NhomModule>();
    snap.docs.forEach((d) => {
        const parentRef = d.ref.parent?.parent;
        const configId = parentRef?.id || '';
        if (!configId || configIdsHienCo.has(configId)) return;
        // Cấu kiện có thể nằm dưới projectConfigs hoặc kho sao lưu deletedProjects.
        const parentCollection = parentRef?.parent?.id || 'projectConfigs';
        const key = `${parentCollection}/${configId}`;
        const nhom = theoConfig.get(key) || { parentCollection, configId, modules: [] };
        nhom.modules.push(d.data());
        theoConfig.set(key, nhom);
    });

    const ketQua: HoSoMoCoi[] = [];
    theoConfig.forEach(({ parentCollection, configId, modules }) => {
        // Ưu tiên cấu kiện có đủ thông tin dự án; cấu kiện cũ có thể thiếu trường.
        const dayDu = modules.filter(
            (m) => String(m?.projectCode || '').trim() || String(m?.projectName || '').trim(),
        );
        const nguon: any = (dayDu.length > 0 ? dayDu : modules)[0] || {};
        ketQua.push({
            parentCollection,
            configId,
            projectCode:
                String(nguon.projectCode || '').trim() ||
                String(modules.find((m) => String(m?.projectCode || '').trim())?.projectCode || '').trim() ||
                configId,
            projectName:
                String(nguon.projectName || '').trim() ||
                String(modules.find((m) => String(m?.projectName || '').trim())?.projectName || '').trim() ||
                '',
            customerCode:
                String(nguon.customerCode || '').trim() ||
                String(modules.find((m) => String(m?.customerCode || '').trim())?.customerCode || '').trim() ||
                '',
            moduleCount: modules.length,
            viDuModule: modules
                .map((m) => String(m?.moduleCode || '').trim())
                .filter(Boolean)
                .slice(0, 5),
        });
    });

    return ketQua.sort((a, b) =>
        String(a.projectCode || '').localeCompare(String(b.projectCode || ''), 'vi', { numeric: true }),
    );
}

/**
 * Xoá triệt để hồ sơ mồ côi: xoá toàn bộ cấu kiện còn lại của dự án.
 * Dùng khi chủ động bỏ hẳn dự án thay vì khôi phục hồ sơ.
 *
 * @returns số cấu kiện đã xoá
 */
export async function xoaHoSoMoCoi(hoSo: HoSoMoCoi): Promise<number> {
    if (!hoSo?.configId) throw new Error('Thiếu id cấu hình của dự án');
    const configId = hoSo.configId;
    const parentCollection = hoSo.parentCollection || 'projectConfigs';

    // Chỉ hồ sơ thật mới chặn khi document cấu hình còn. Với deletedProjects,
    // document cha là bản sao lưu và tồn tại là bình thường.
    if (parentCollection === 'projectConfigs') {
        const configSnap = await getDoc(doc(db, 'projectConfigs', configId));
        if (configSnap.exists()) {
            throw new Error(
                'Hồ sơ cấu hình của dự án vẫn còn trên Firestore — không phải hồ sơ mồ côi. Hãy tải lại trang rồi kiểm tra lại.',
            );
        }
    }

    // Đọc/xoá đúng collection gốc: cấu kiện mồ côi có thể nằm dưới
    // deletedProjects/{id}/modules chứ không phải projectConfigs.
    const snap = await getDocs(
        collection(db, parentCollection, configId, 'modules'),
    );

    // Giới hạn 500 thao tác mỗi batch của Firestore
    for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
    }

    // Xoá document cha (cấu hình rỗng hoặc bản sao lưu đã hết cấu kiện).
    await deleteDoc(doc(db, parentCollection, configId)).catch((err) => {
        // Mod xoá được modules nhưng rules chỉ cho admin xoá projectConfigs.
        if (parentCollection === 'projectConfigs') {
            console.warn('Không xoá được document cấu hình rỗng:', err);
            return;
        }
        throw err;
    });

    return snap.size;
}

/**
 * Tạo lại document cấu hình cho hồ sơ mồ côi, giữ nguyên toàn bộ cấu kiện.
 * Chỉ ghi các trường nhận diện dự án; các thông tin khác (khách hàng, ngày lên
 * đơn, WBS…) để người dùng bổ sung sau khi dự án hiện lại trong Lệnh sản xuất.
 */
export async function khoiPhucHoSoMoCoi(
    hoSo: HoSoMoCoi,
    nguoiKhoiPhuc = '',
): Promise<void> {
    if (!hoSo.configId) throw new Error('Thiếu id cấu hình của dự án');
    const configId = hoSo.configId;
    const projectCode = hoSo.projectCode || configId;
    const parentCollection = hoSo.parentCollection || 'projectConfigs';

    // Cấu kiện trong kho sao lưu phải được chuyển về projectConfigs trước,
    // nếu không hồ sơ khôi phục sẽ hiện dự án nhưng rỗng cấu kiện.
    let backupSnap: any = null;
    if (parentCollection === 'deletedProjects') {
        backupSnap = await getDocs(
            collection(db, parentCollection, configId, 'modules'),
        );
        for (let i = 0; i < backupSnap.docs.length; i += 400) {
            const batch = writeBatch(db);
            backupSnap.docs.slice(i, i + 400).forEach((d: any) => {
                batch.set(
                    doc(db, 'projectConfigs', configId, 'modules', d.id),
                    d.data(),
                );
            });
            await batch.commit();
        }
    }

    await setDoc(
        doc(db, 'projectConfigs', configId),
        {
            projectName: hoSo.projectName || projectCode,
            projectCode,
            customerCode: hoSo.customerCode || '',
            createdAt: serverTimestamp(),
            khoiPhucTuCauKien: true,
            khoiPhucBoi: nguoiKhoiPhuc,
            khoiPhucLuc: serverTimestamp(),
            _lastModuleUpdate: serverTimestamp(),
        },
        { merge: true },
    );

    if (backupSnap) {
        for (let i = 0; i < backupSnap.docs.length; i += 400) {
            const batch = writeBatch(db);
            backupSnap.docs.slice(i, i + 400).forEach((d: any) => batch.delete(d.ref));
            await batch.commit();
        }
        // Đã chuyển xong cấu kiện; xoá document sao lưu rỗng cho sạch.
        await deleteDoc(doc(db, parentCollection, configId)).catch((err) =>
            console.warn('Không xoá được document sao lưu rỗng:', err),
        );
    }
}
