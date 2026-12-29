/**
 * Điều hướng nội bộ giữa các tab qua CustomEvent.
 *
 * Không dùng `useNavigate` vì các component chi tiết (Chi tiết cấu kiện) còn được
 * render độc lập (unit test, modal) nơi không có Router bao ngoài. App lắng nghe
 * event này để đổi tab + mở đúng phiếu, rồi tự đồng bộ URL (deep-link).
 */
export const APP_NAV_EVENT = "easycabinet:navigate";

export type AppNavTarget =
    | {
          tab: "packing";
          packingListId: string;
          /** Tên kiện trong phiếu — để màn Đóng Gói tự mở modal của đúng kiện */
          moduleName?: string;
          /** Instance của kiện (tên kiện có dạng "…#2/3") */
          instanceIndex?: number;
          /** id của kiện trong phiếu — khớp chính xác, không phụ thuộc tên hiển thị */
          itemId?: string;
      }
    | {
          tab: "loading";
          /** id phiếu lên hàng — có thì mở thẳng */
          pklId?: string;
          /** mã phiếu (PKL-…) — dùng khi bản ghi lịch sử lên xe thiếu pklId */
          pklCode?: string;
      }
    | {
          tab: "project";
          /** mã dự án cần mở trang chi tiết */
          projectCode: string;
      };

export function navigateInApp(target: AppNavTarget) {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent<AppNavTarget>(APP_NAV_EVENT, { detail: target }));
}
