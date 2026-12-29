import { useEffect, useState } from "react";

/**
 * Trả về `true` khi viewport đủ rộng để hiển thị giao diện kiểu PC (dạng bảng):
 * - Width >= 768px (breakpoint `md` — máy tính, tablet)
 * - HOẶC thiết bị mobile đang XOAY NGANG (landscape: width > height)
 *
 * Nhờ đó, khi xoay ngang điện thoại, danh sách dự án / đóng gói sẽ hiển thị
 * dạng bảng giống giao diện PC (kèm cột "Tên nhóm") thay vì dạng thẻ gọn.
 */
export function useWideScreen(): boolean {
  const [isWide, setIsWide] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.innerWidth >= 768 || window.innerWidth > window.innerHeight;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const compute = () => {
      setIsWide(
        window.innerWidth >= 768 || window.innerWidth > window.innerHeight,
      );
    };
    const mq = window.matchMedia("(orientation: landscape)");
    mq.addEventListener("change", compute);
    window.addEventListener("resize", compute);
    return () => {
      mq.removeEventListener("change", compute);
      window.removeEventListener("resize", compute);
    };
  }, []);

  return isWide;
}
