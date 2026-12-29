/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

/**
 * DANH SÁCH KHÁCH HÀNG DÙNG ĐỂ CHỌN
 *
 * Nguồn duy nhất là Quản Lý Kinh Doanh → Dữ Liệu Khách Hàng (customerProfiles).
 * Mọi form cần chọn khách hàng đều đọc từ đây, không suy ra từ dự án đã có và
 * không đọc collection `customers` (đó là tài khoản đăng nhập của khách).
 *
 * Nghe realtime: vừa thêm khách hàng ở màn kia là form tạo dự án thấy ngay.
 */

export interface KhachHangChon {
  code: string;
  name: string;
  /** Khách hàng đã ngừng vẫn trả về để dự án cũ hiển thị đúng, form tự ghi chú */
  ngung: boolean;
}

export function useDanhSachKhachHang(): KhachHangChon[] {
  const [ds, setDs] = useState<KhachHangChon[]>([]);

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'customerProfiles'),
      snap => {
        const list = snap.docs
          .map(d => d.data() as any)
          .map(c => ({
            code: String(c.customerCode || '').trim().toUpperCase(),
            name: String(c.name || ''),
            ngung: c.status === 'inactive',
          }))
          .filter(c => c.code)
          .sort((a, b) => a.code.localeCompare(b.code));
        setDs(list);
      },
      err => console.error('Lỗi tải danh sách khách hàng:', err)
    );
    return () => unsub();
  }, []);

  return ds;
}
