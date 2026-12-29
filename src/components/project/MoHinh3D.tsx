/**
 * KHUNG 3D TẢI LƯỢT (three.js ~1 MB chỉ tải khi thực sự mở mô hình)
 *
 * `ModuleThreeViewer` kéo theo three + @react-three/fiber. Nếu import tĩnh từ màn danh sách
 * thì ai mở danh sách dự án cũng phải tải cả thư viện 3D dù không xem mô hình.
 * Wrapper này giữ phần import nặng ở chunk riêng, tự bọc Suspense nên chỗ dùng chỉ cần
 * thay `<ModuleThreeViewer …>` bằng `<MoHinh3D …>`.
 */
import React, { Suspense } from 'react';

const Viewer = React.lazy(() => import('./ModuleThreeViewer').then(m => ({ default: m.ModuleThreeViewer })));

export const MoHinh3D: React.FC<any> = (props) => (
  <Suspense fallback={<div className="flex items-center justify-center py-10 text-[10px] font-black uppercase tracking-widest text-slate-400">Đang tải mô hình 3D…</div>}>
    <Viewer {...props} />
  </Suspense>
);
