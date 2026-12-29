/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * QUYỀN XEM GIÁ TRỊ DỰ ÁN
 *
 * Giá trị dự án — giá trị hợp đồng và giá trị bảng khối lượng — chỉ hiện trong
 * menu Quản Lý Dự Án và chỉ với người được phân quyền. Các khâu sau (kỹ thuật,
 * đơn hàng sản xuất, nhà máy) làm việc trên khối lượng và hồ sơ, không cần
 * và không được thấy tiền của dự án.
 *
 * Sửa danh sách vai trò ở đây là đổi cho toàn hệ thống.
 */
import { vaiTroMoiCua } from './vaiTro';

/** Người còn dùng vai trò hệ cũ */
export const VAI_TRO_XEM_GIA_TRI = ['admin', 'mod_x1', 'mod_x2'];

/** Người đã gán vai trò mới: chỉ những vai trò cần biết tiền của dự án */
export const VAI_TRO_MOI_XEM_GIA_TRI = ['ceo', 'project_manager', 'sale_manager', 'accountant'];

export const duocXemGiaTri = (roles: string[] = []) => {
  const moi = vaiTroMoiCua(roles);
  if (roles.includes('admin') && !moi.includes('ceo') && moi.length === 0) return true;
  if (moi.length) return moi.some(r => VAI_TRO_MOI_XEM_GIA_TRI.includes(r));
  return roles.some(r => VAI_TRO_XEM_GIA_TRI.includes(r));
};
