/**
 * Công tắc bật/tắt quy trình sản xuất.
 *
 * `lenDonSanXuat` đang BẬT: mục "Lệnh Sản Xuất" hiện trong nhóm Quản Lý Sản Xuất
 * (trước đây tắt nên cả menu lẫn màn đơn hàng bị ẩn). Muốn tắt lại: đổi true → false
 * rồi tải lại app.
 */
export const TINH_NANG = {
  /** Lệnh sản xuất + chốt WBS/lên đơn */
  lenDonSanXuat: true,
  /** Quản lý kỹ thuật + hồ sơ sản xuất */
  hoSoSanXuat: true,
} as const;
