/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * CHI TIẾT VÀ THỐNG KÊ MỘT PHIẾU GIAO/NHẬN — dùng chung cho danh sách phiếu
 * và trang chi tiết phiếu.
 *
 * Quy tắc nghiệp vụ (người dùng xác nhận): dòng phiếu KHÔNG cộng dồn khi trùng
 * tên/mã. Một dòng lưu `quantity = 2` phải hiện thành 2 dòng riêng:
 *   BAT.T1 #1/2
 *   BAT.T1 #2/2
 * Riêng nhóm cộng dồn số lượng (Len / Filler / Thanh treo) vẫn là một dòng mang
 * SL, vì đó là số lượng vật tư chứ không phải các cá thể #X/Y.
 *
 * Nhờ vậy "số kiện" = số dòng hiển thị, và danh sách phiếu với chi tiết phiếu
 * luôn ra cùng một con số (trước đây danh sách cộng `quantity` còn chi tiết đếm
 * số dòng nên lệch nhau).
 */

import {
    formatInstanceLabel,
    isQtyAccumulatedItem,
    tachNhanCauKien,
    type ModuleLabelSource,
    type OrderItemLabelSource,
} from './instanceLabel';
import { parseScanInstance } from './scanInstanceUtil';

export interface DongChiTietPhieu<T extends OrderItemLabelSource = OrderItemLabelSource> {
    /** Dòng gốc trong `items` của phiếu (dùng cho thao tác xoá/sửa) */
    sourceIndex: number;
    item: T;
    /** Nhãn hiển thị: "BAT.T1 #1/2" hoặc "Len" với dòng cộng dồn */
    label: string;
    /** Dòng cộng dồn số lượng (Len / Filler / Thanh treo) */
    isAccumulated: boolean;
    /** Cá thể này đã được quét/nhận chưa */
    daNhan: boolean;
    /** SL của dòng — chỉ có ý nghĩa với dòng cộng dồn */
    soLuong: number;
    /** Chỉ dòng đầu tiên của mỗi dòng gốc mới hiện nút xoá (tránh lặp nút) */
    showDelete: boolean;
}

/**
 * Kiện/cá thể của một dòng đã được nhận chưa.
 *
 * Dữ liệu thực tế có 2 nguồn: `checkedQty` (bộ đếm) và `scannedInstanceIds`
 * (cá thể đã quét). Hai nguồn có thể lệch nhau (dòng thêm thủ công chỉ có cá thể,
 * dòng cũ chỉ có bộ đếm) — coi là đã nhận khi MỘT trong hai nguồn xác nhận, nếu
 * không danh sách và chi tiết phiếu sẽ ra hai con số khác nhau.
 */
function daNhanCaThe(
    item: OrderItemLabelSource,
    index: number,
    checkedQty: number,
): boolean {
    if (index <= checkedQty) return true;
    const scanned = item.scannedInstanceIds || [];
    return scanned.some(
        (sid) => (parseScanInstance(String(sid))?.index ?? -1) === index,
    );
}

/** Tách `items` của phiếu thành các dòng hiển thị (mỗi cá thể một dòng) */
export function chiTietPhieu<T extends OrderItemLabelSource>(
    items?: T[] | null,
    modules?: ModuleLabelSource[] | null,
): DongChiTietPhieu<T>[] {
    const rows: DongChiTietPhieu<T>[] = [];

    (items || []).forEach((item: T, sourceIndex) => {
        // Dòng thiếu cả mã lẫn tên vẫn phải hiện (không được bỏ sót làm lệch số kiện)
        const nhan = tachNhanCauKien(item, modules) ?? {
            base: (String(item.name || item.moduleCode || '').trim() || '—'),
        };

        const soLuong = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const checkedQty = Math.max(0, Number((item as any).checkedQty) || 0);

        // Nhóm cộng dồn số lượng: giữ nguyên một dòng, hiện SL
        if (isQtyAccumulatedItem(item, modules)) {
            rows.push({
                sourceIndex,
                item,
                label: nhan.base,
                isAccumulated: true,
                daNhan: checkedQty >= soLuong,
                soLuong,
                showDelete: true,
            });
            return;
        }

        // Mã đã gắn sẵn cá thể ("BAT.T1|2", "BAT.T1 #2/3") → chỉ một dòng
        const dsIndex =
            nhan.index !== undefined
                ? [nhan.index]
                : Array.from({ length: soLuong }, (_, i) => i + 1);
        const total = Math.max(nhan.total ?? soLuong, ...dsIndex);

        dsIndex.forEach((index, viTri) => {
            rows.push({
                sourceIndex,
                item,
                label: formatInstanceLabel(nhan.base, index, total),
                isAccumulated: false,
                daNhan: daNhanCaThe(item, index, checkedQty),
                soLuong: 1,
                showDelete: viTri === 0,
            });
        });
    });

    return rows;
}

export interface ThongKePhieu {
    /** Số kiện = số dòng hiển thị (đã tách cá thể) */
    soKien: number;
    /** Tổng số lượng của các dòng (dòng cộng dồn giữ nguyên SL) */
    tongSoLuong: number;
}

export function thongKePhieu<T extends OrderItemLabelSource>(
    items?: T[] | null,
    modules?: ModuleLabelSource[] | null,
): ThongKePhieu {
    const ds = items || [];
    return {
        soKien: chiTietPhieu(ds, modules).length,
        tongSoLuong: ds.reduce(
            (sum, item) => sum + (Number(item?.quantity) || 0),
            0,
        ),
    };
}

/**
 * Một dòng phiếu giao đã nhận đủ chưa: số đã kiểm (`checkedQty`) đạt số lượng của dòng.
 * Dùng chung để quyết định tự chuyển phiếu giao sang HOÀN TẤT.
 */
export function isShipLineFullyReceived(
    item?: { quantity?: number | null; checkedQty?: number | null } | null,
): boolean {
    const qty = Number(item?.quantity) || 0;
    return qty > 0 && (Number(item?.checkedQty) || 0) >= qty;
}

/**
 * Phiếu giao đã nhận đủ toàn bộ kiện → phải tự chuyển trạng thái Hoàn tất.
 * Phiếu không có dòng nào thì không coi là nhận đủ.
 */
export function isShipOrderFullyReceived(
    items?: { quantity?: number | null; checkedQty?: number | null }[] | null,
): boolean {
    const ds = items || [];
    return ds.length > 0 && ds.every(isShipLineFullyReceived);
}

/** Số kiện đã nhận / tổng kiện của một phiếu (dùng cho bộ đếm ở danh sách phiếu) */
export function demKienDaNhan<T extends OrderItemLabelSource>(
    items?: T[] | null,
    modules?: ModuleLabelSource[] | null,
): { daNhan: number; tong: number } {
    const rows = chiTietPhieu(items, modules);
    return {
        daNhan: rows.filter((row) => row.daNhan).length,
        tong: rows.length,
    };
}
