/**
 * Email tài khoản quản trị gốc: đăng nhập lần đầu bằng email này được cấp vai trò admin ngay,
 * các tài khoản khác vào trạng thái "chờ phân quyền".
 * Đổi email ở đây thì phải đổi cùng giá trị trong firestore.rules (admin cập nhật thủ công).
 */
export const ADMIN_EMAIL = 'admin@easycabinet.com.vn';

export const laEmailAdmin = (email?: string | null) => String(email || '').trim().toLowerCase() === ADMIN_EMAIL;
