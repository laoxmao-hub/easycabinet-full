import { useEffect, useState } from 'react';
import {
    collection,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    query,
    where,
} from 'firebase/firestore';
import { db } from './firebase';

/**
 * Lấy "Phương tiện" HIỆN TẠI của phiếu lên xe (collection `loading`).
 *
 * `instance.loadInfo.vehicleInfo` chỉ là bản chụp lúc đánh dấu lên xe, nên khi
 * người dùng sửa phương tiện trong phiếu PKL thì chi tiết module vẫn hiển thị
 * tên xe cũ. Hook này đọc trực tiếp phiếu PKL (đọc 1 lần cho hiển thị đầu +
 * lắng nghe thay đổi) để luôn khớp với phiếu.
 */
export function usePklVehicleInfo(
    pklId?: string,
    pklCode?: string,
): string | null {
    const [vehicle, setVehicle] = useState<string | null>(null);

    useEffect(() => {
        setVehicle(null);
        let alive = true;

        const apply = (data: any) => {
            if (!alive) return;
            setVehicle(
                typeof data?.vehicleInfo === 'string' ? data.vehicleInfo : null,
            );
        };

        // Đọc 1 lần để có giá trị sớm (không chờ listener kịp kết nối)
        (async () => {
            try {
                if (pklId) {
                    const snap = await getDoc(doc(db, 'loading', pklId));
                    if (snap.exists()) apply(snap.data());
                } else if (pklCode) {
                    const snap = await getDocs(
                        query(
                            collection(db, 'loading'),
                            where('pklCode', '==', pklCode),
                        ),
                    );
                    apply(snap.docs[0]?.data());
                }
            } catch {
                /* không đọc được thì giữ giá trị cũ */
            }
        })();

        const unsub = pklId
            ? onSnapshot(
                  doc(db, 'loading', pklId),
                  (snap) => apply(snap.data()),
                  () => {
                      /* lỗi quyền/mạng: bỏ qua */
                  },
              )
            : pklCode
              ? onSnapshot(
                    query(
                        collection(db, 'loading'),
                        where('pklCode', '==', pklCode),
                    ),
                    (snap) => apply(snap.docs[0]?.data()),
                    () => {
                        /* lỗi quyền/mạng: bỏ qua */
                    },
                )
              : null;

        return () => {
            alive = false;
            if (unsub) unsub();
        };
    }, [pklId, pklCode]);

    return vehicle;
}
