/**
 * Dữ liệu nạp vào kho in-memory khi chạy bản demo (preview).
 * Chỉ gồm dữ liệu nền dùng cho vận hành: tài khoản quản trị, danh mục vật tư
 * và bộ dữ liệu mặc định do người dùng lưu (duLieuMacDinh.json).
 * Dự án, nhà cung cấp, chứng từ… được khai báo trực tiếp trên app.
 */
import DANH_MUC_VAT_TU from '../data/materialsCatalog.json';
import DU_LIEU_MAC_DINH from './duLieuMacDinh.json';
import { goiYLoaiKho } from '../lib/loaiKho';
import { daysAgo, seedDoc, ts } from './store';
import { PREVIEW_UID } from './mockAuth';

/* ── Tài khoản quản trị đăng nhập bản demo ── */
seedDoc('users', PREVIEW_UID, {
  uid: PREVIEW_UID,
  displayName: 'Nguyễn Văn An',
  ten_that: 'Nguyễn Văn An',
  chuc_danh: 'Quản trị hệ thống',
  quanLyBoi: '',
  nhanVienId: '',
  maNV: '',
  email: 'admin@easycabinet.com.vn',
  photoURL: null,
  role: 'admin',
  roles: ['admin'],
  createdAt: daysAgo(400),
  lastActive: ts(),
});

/* ── Danh mục vật tư (file DANH_MỤC_VẬT_TƯ_VER1, mảng rút gọn theo thứ tự cột) ── */
(DANH_MUC_VAT_TU as any[]).forEach((x, i) => {
  const [code, name, maNhom, category, phanNhom, tenLoai, quyCach, beMat, unit, kho, dienTich, brand] = x;
  seedDoc('materials', `vt_${i}`, {
    code, name, maNhom, category, phanNhom, tenLoai, quyCach, beMat, unit,
    loaiKho: goiYLoaiKho({ code, category }),
    khoKichThuoc: kho, dienTich,
    brand: brand || '',
    currentStock: 0, minStock: 0,
    status: 'active', createdAt: daysAgo(200),
  });
});

/* ── Dọn cache cũ trên máy khi mở một bản dữ liệu mới ──
 * App lưu danh sách dự án và badge vào localStorage để mở nhanh. Khi đổi bộ dữ
 * liệu, máy đã từng mở bản cũ sẽ hiện lại dữ liệu cũ, nên dọn đúng một lần theo
 * mã phiên bản bên dưới. Đổi bộ dữ liệu thì đổi luôn mã này.
 */
const PHIEN_BAN_DU_LIEU = '2026-11-09-xoa-nhan-su-mau';
try {
  if (typeof localStorage !== 'undefined' && localStorage.getItem('draco-phien-ban-du-lieu') !== PHIEN_BAN_DU_LIEU) {
    for (const khoa of Object.keys(localStorage)) {
      if (khoa.startsWith('easycabinet_') || khoa.startsWith('draco-')) localStorage.removeItem(khoa);
    }
    localStorage.setItem('draco-phien-ban-du-lieu', PHIEN_BAN_DU_LIEU);
  }
} catch { /* trình duyệt chặn localStorage */ }

/* ── Dữ liệu nền mặc định của bản demo (lưu ngày 17/11/2026) ──
 * Tài khoản, hồ sơ nhân viên, lời mời chờ đăng nhập và từ điển dịch do người dùng nhập trên demo rồi xuất file.
 * Trình duyệt chưa lưu dữ liệu riêng sẽ thấy bộ này; sửa trên app vẫn lưu riêng trên máy như bình thường.
 * Cập nhật: xuất file ở bảng "Dữ liệu demo" → thay src/preview/duLieuMacDinh.json.
 */
{
  const tsTho = (v: any): any => {
    if (Array.isArray(v)) return v.map(tsTho);
    if (v && typeof v === 'object') {
      if (typeof v.__ts === 'number' && Object.keys(v).length === 1) return ts(v.__ts);
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tsTho(x)]));
    }
    return v;
  };
  Object.entries(DU_LIEU_MAC_DINH as Record<string, Record<string, any>>).forEach(([coll, docs]) =>
    Object.entries(docs).forEach(([id, data]) => seedDoc(coll, id, tsTho(data))));
}
