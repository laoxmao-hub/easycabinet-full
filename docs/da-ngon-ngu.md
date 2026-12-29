# Giao diện tiếng Anh (chọn English)

- Chọn **English** ở góc trái dưới thì **toàn bộ giao diện** đổi sang tiếng Anh (menu, tiêu đề, nút, nhãn, bảng, ô gợi ý,
  thông báo, hộp thoại xác nhận, công việc của tôi…). Chọn lại **Tiếng Việt** thì trả về nguyên bản.
- Cách làm: `src/lib/dichGiaoDien.ts` theo dõi giao diện và đổi chữ hiển thị theo từ điển `src/lib/i18n/enDict.ts`
  (≈6.000 câu cố định + ≈1.100 mẫu câu có phần động). Chỉ đổi phần **hiển thị** — dữ liệu lưu Firestore, mã trạng thái,
  giá trị ô nhập không bị đụng tới. Từ điển được tải riêng chỉ khi chọn English.
- **Dữ liệu người dùng nhập giữ nguyên** (tên dự án, khách hàng, nhà cung cấp, vật tư, nhóm vật tư, ghi chú…).
  File Excel / bản in xuất ra vẫn theo mẫu tiếng Việt.
- Thêm màn hình / chuỗi mới: chạy `node scripts/i18n/kiem-tra-thieu.cjs` để liệt kê chuỗi tiếng Việt chưa có bản dịch,
  rồi bổ sung vào `DICT` (câu cố định) hoặc `TPL` (mẫu có `{}`) trong `enDict.ts`.
- Phần tử không muốn dịch: gắn thuộc tính `data-no-translate`.

## Tự động dịch dữ liệu người dùng nhập

- Khi thêm / sửa vật tư, cấu kiện (nhập Excel, thêm module), hạng mục BOQ, dự án, dự án kinh doanh, hồ sơ nhân viên (chức vụ, phòng ban, tổ),
  hệ thống tự gửi các trường chữ cho AI (Gemini ở máy chủ, `POST /api/dich-du-lieu`) dịch sang tiếng Anh và lưu vào kho chung `banDich`.
- Màn hình English gặp chữ tiếng Việt chưa có bản dịch cũng tự đưa vào hàng đợi dịch — dịch xong màn hình tự cập nhật.
- AI dịch theo bảng thuật ngữ ngành (`THUAT_NGU` trong `src/lib/banDichDuLieu.ts`), giữ nguyên tên người, tên công ty, mã, kích thước.
- **Quản trị hệ thống → Bản Dịch Dữ Liệu** (chỉ Admin, CEO): xem bản AI dịch, sửa tay, duyệt, dịch lại, xoá; nút "Dịch dữ liệu hiện có" quét toàn bộ
  dữ liệu đang có để dịch một lần. Bản đã sửa tay không bị AI ghi đè.
- Mỗi chuỗi chỉ dịch một lần (lưu lại), nên số lượt gọi AI rất ít. Bản demo dùng dịch mô phỏng theo từ điển, không gọi AI.
