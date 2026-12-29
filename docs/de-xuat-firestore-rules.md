# Đề xuất cập nhật Firestore Rules — dành cho admin

> Tài liệu này **không** sửa `firestore.rules`. Theo quy định dự án, rules chỉ được admin
> cập nhật thủ công. Các đoạn dưới đây là đề xuất để admin rà lại rồi tự đưa vào.

## 1. Vì sao cần

Đối chiếu mã nguồn với `firestore.rules` hiện tại: app đang đọc/ghi **28 collection chưa có
rule nào**. Rules có lưới chặn cuối `match /{document=**} { allow read, write: if false; }`
nên trên Firebase thật các collection này **bị từ chối toàn bộ**. Bản demo không bị vì demo
chạy dữ liệu trong bộ nhớ, không qua rules.

Collection chưa có rule:

```
budgets, constructionLogs, constructionPhotos, constructionProgress, constructionTeam,
customerProfiles, customers, engineeringStore, export_proposals, financeTransactions,
goodsReceipts, materialBOM, messages, packing_lists, paymentRequests, personalTasks,
private_messages, projectBOQ, projectDocs, projectTimeline, project_stt_tracker,
purchaseOrders, purchaseRequests, rfqRequests, suppliers, supplyRequests, test
```

> Nếu rules đang chạy trên Firebase khác với file trong mã nguồn, admin đối chiếu với bản
> đang deploy trước.

## 2. Phân quyền mới chạy thế nào với rules hiện tại

- Hồ sơ người dùng vẫn lưu `role` là vai trò cũ (`admin`, `mod_x1`, `mod_x2`, `mod_qc`,
  `member`, `pending`) nên `isValidUser` vẫn chấp nhận.
- `roles` chứa thêm mã vai trò mới (`ceo`, `project_manager`, `accountant`…). Rules cũ chỉ
  kiểm tra vai trò cũ nên không bị ảnh hưởng; dùng được `hasUserRole('accountant')` nếu cần.
- Ma trận phê duyệt lưu ở `configs/phanQuyenDuyet` — rule `configs` hiện cho admin ghi,
  mọi người đăng nhập đọc → **chạy được ngay, không cần sửa**.
- CEO mang vai trò cũ `admin` nên ghi được ma trận và hồ sơ người dùng.

**Chưa chạy được trên Firebase thật nếu chưa sửa rules:**

| Chức năng | Vì sao bị chặn |
|---|---|
| Trưởng bộ phận thêm/bớt, gán vai trò nhân viên | `users` chỉ cho admin sửa hồ sơ người khác |
| Trưởng bộ phận tạo lời mời (`configs/loiMoiNhanSu`) | `configs` chỉ cho admin ghi |

Admin và CEO làm được tất cả ngay.

## 3. Đoạn rules đề xuất

### 3.1 Hàm phụ — thêm vào khối function

```
function isTruongBoPhan() {
  return isSignedIn() && (
    hasUserRole('sale_manager') || hasUserRole('technical_manager') ||
    hasUserRole('production_manager') || hasUserRole('qc_manager') || hasUserRole('office_admin') ||
    hasUserRole('purchasing_manager') || hasUserRole('accountant')
  );
}
```

### 3.2 `users` — cho trưởng bộ phận gán vai trò nhân viên

Thêm một nhánh vào `allow update` của `match /users/{userId}`:

```
|| (
  isTruongBoPhan()
  && !isOwner(userId)
  && incoming().diff(existing()).affectedKeys()
       .hasOnly(['role', 'roles', 'quanLyBoi', 'quyenThem', 'ten_that', 'chuc_danh'])
  && incoming().role in ['member', 'mod_x2', 'mod_qc', 'pending']
  && !('admin' in incoming().roles) && !('ceo' in incoming().roles)
  && incoming().createdAt == existing().createdAt
)
```

Ý nghĩa: trưởng bộ phận chỉ sửa được các trường phân quyền, không tự nâng ai lên admin/CEO,
không sửa chính mình. Giới hạn đúng từng bộ phận (ví dụ trưởng kinh doanh chỉ gán
`sale_staff`) được app kiểm soát; muốn chặn cả ở rules thì admin bổ sung theo từng vai trò.

### 3.3 `configs` — cho trưởng bộ phận ghi lời mời

```
match /configs/{configId} {
  allow read: if isSignedIn();
  allow write: if isAdmin() || (configId == 'loiMoiNhanSu' && isTruongBoPhan());
}
```

### 3.4 Collection nghiệp vụ chưa có rule — mức tối thiểu

Đề xuất tạm, admin siết lại theo nhu cầu:

```
function laCollNghiepVu(c) {
  return c in [
    'budgets','constructionLogs','constructionPhotos','constructionProgress','constructionTeam',
    'customerProfiles','engineeringStore','financeTransactions','goodsReceipts','materialBOM',
    'paymentRequests','personalTasks','projectBOQ','projectDocs','projectTimeline',
    'purchaseOrders','purchaseRequests','rfqRequests','suppliers','supplyRequests',
    'hrEmployees','hrAttendance','hrLeave','hrPayroll','hrSettings','hrAssets','hrStationery','hrDocuments',
    'hrEquipmentRequests','qcKpiSettings'
  ];
}

match /{coll}/{id} {
  allow read: if isSignedIn() && laCollNghiepVu(coll);
  allow write: if isPrivileged() && laCollNghiepVu(coll);
}
```

`personalTasks` nên cho mọi người đăng nhập ghi việc của chính mình — admin quyết định mức
chặt.

### 3.5 Hành chính nhân sự — cần chặt hơn mức tối thiểu

- `hrPayroll` và các trường lương trong `hrEmployees` là thông tin bảo mật: chỉ nên cho
  `hr_manager`, `accountant`, `ceo`, `admin` đọc/ghi. Hiện app đã ẩn lương với người khác,
  nhưng chặn ở rules mới là chặn thật.
- `hrLeave`: mọi người đăng nhập được **tạo** đơn của chính mình (để tự xin nghỉ phép từ
  "Công việc của tôi"); chỉ người duyệt được **sửa** trạng thái.

```
match /hrLeave/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && incoming().trangThai == 'cho_duyet' && incoming().taoUid == request.auth.uid;
  allow update: if isAdmin() || existing().quanLyUid == request.auth.uid
    || hasUserRole('office_admin') || hasUserRole('hr_manager');
  allow delete: if isAdmin() || hasUserRole('hr_manager');
}
// Đơn nghỉ phép, đề nghị thiết bị: ai cũng tạo đơn của mình; người duyệt là quản lý trực tiếp
// ghi trong đơn (quanLyUid) — kiểm tra ở rules để không ai duyệt hộ được.
match /hrEquipmentRequests/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && incoming().taoUid == request.auth.uid && incoming().trangThai == 'cho_quan_ly';
  allow update: if isAdmin() || existing().quanLyUid == request.auth.uid
    || hasUserRole('office_admin') || hasUserRole('hr_manager') || hasUserRole('hr_staff');
}
// Nhật ký kiểm định cho KPI chất lượng: chỉ ghi thêm, không ai được sửa hay xoá
match /qcEvents/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && (isPrivileged() || isQC());
  allow update, delete: if false;
}
match /hrPayroll/{id} {
  allow read, write: if isAdmin() || hasUserRole('hr_manager') || hasUserRole('accountant') || hasUserRole('ceo');
}
```

### 3.6 Phân hệ Kho (gộp module Kho hàng ngày 23/10/2026)

Kho dùng chung collection với phần còn lại của app — **không** thêm collection mới:
`materials` (tồn kho), `stockTransactions` (sổ cái), `stockReceipts` (phiếu nhập),
`stockIssues` (phiếu xuất), `export_proposals` (đề nghị xuất), `materialBOM` (đọc nhu cầu).

Rules hiện tại đã cho đọc/tạo các collection này. Ba chỗ cần admin quyết định:

| Chức năng trong Kho | Rules hiện tại | Hệ quả trên Firebase thật |
|---|---|---|
| Thu hồi phiếu, điều chỉnh phiếu đã lập | `stockTransactions`: `update, delete: if false` | Bị từ chối — sổ cái không sửa được |
| Đổi tên vật tư → tự sửa tên trên sổ cái và chứng từ | như trên | Đổi tên trong Danh mục được, tên cũ còn trên sổ cái |
| Duyệt đề nghị xuất kho | `export_proposals` chưa có rule (mục 1) | Bị từ chối toàn bộ |

Đề xuất: giữ sổ cái chỉ-ghi-thêm cho mọi người, chỉ mở sửa/xoá cho admin và thủ kho
(app cũng chỉ hiện nút thu hồi/điều chỉnh cho đúng các vai trò này).

```
match /stockTransactions/{txId} {
  allow read: if isSignedIn();
  allow create: if isSignedIn();
  allow update, delete: if isAdmin() || hasUserRole('warehouse_manager');
}
match /export_proposals/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && incoming().status == 'pending';
  allow update: if isAdmin() || hasUserRole('warehouse_manager') || existing().createdByEmail == request.auth.token.email;
  allow delete: if isAdmin() || hasUserRole('warehouse_manager');
}
```

`materials` hiện cho mọi người đăng nhập ghi (`allow write: if isSignedIn()`), nghĩa là ai
cũng sửa được số tồn qua API. App chỉ cho thủ kho/admin thao tác, nhưng muốn chặn thật thì
nên giới hạn ghi cho `isPrivileged() || hasUserRole('warehouse_manager') || hasUserRole('purchasing_manager')`.

**Phân loại kho (23/10/2026):** loại kho (`loaiKho`: `ccdc` / `chung` / `bom`) và danh sách
máy móc-CCDC đang cấp phát (`dangCapPhat`) là **trường trên `materials`**, không thêm
collection. Rules hiện tại đã cho ghi `materials`, nên chạy được ngay. Phiếu thu hồi CCDC
ghi vào `stockTransactions` và `stockReceipts` như phiếu nhập thường.

### 3.7 Hồ sơ chất lượng dự án (thêm ngày 24/10/2026)

Mục **Quản lý dự án → Hồ Sơ Chất Lượng** dùng hai collection mới, rules hiện tại chưa có
nên trên Firebase thật sẽ bị từ chối cho tới khi admin thêm:

| Collection | Nội dung | Ai ghi trong app |
|---|---|---|
| `qualityRecords` | Một collection, phân biệt bằng `loai`: `shop` (trình duyệt shop drawing, mỗi bản vẽ một phiếu), `mau` (phiếu trình duyệt mẫu, giữ lịch sử từng Rev), `vat_lieu` (nghiệm thu vật liệu + CO/CQ), `nghiem_thu` (phiếu nghiệm thu công trường), `ncr` (phiếu không phù hợp), `ban_giao` (tài liệu bàn giao), `chot` (chốt bộ hồ sơ) | QLDA, Trưởng/NV QC, GĐ sản xuất, admin/CEO. Mua hàng và thủ kho chỉ ghi `vat_lieu`. Người được giao NCR cập nhật NCR của mình |
| `qualityFiles` | File scan PDF/ảnh dạng data URL, mỗi file một document (≤ 1MB) | Cùng người ghi bản ghi đi kèm |

Đề xuất mức tối thiểu, khớp cách app đang phân quyền:

```
match /qualityRecords/{id} {
  allow read: if isSignedIn();
  allow create, update: if isSignedIn();
  // Chốt / mở khoá hồ sơ và xoá phiếu: chỉ quản lý
  allow delete: if isPrivileged() || hasUserRole('project_manager') || hasUserRole('qc_manager');
}
match /qualityFiles/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && request.resource.size < 1048576;
  allow update: if false;
  allow delete: if isSignedIn();
}
```

Muốn chặt hơn: chỉ cho `update` bản ghi `loai == 'chot'` với `isPrivileged() || hasUserRole('project_manager')`,
và chỉ cho đổi `trangThai` của NCR sang `da_dong` với `hasUserRole('qc_manager') || hasUserRole('project_manager')`
(app đã chặn nút theo bước phê duyệt **dong_ncr** và **chot_ho_so_cl** trong ma trận phê duyệt).

### 3.8 Thu chi theo mã KQKD và đọc ảnh chuyển khoản (thêm ngày 08/11/2026)

**Quản Lý Thu Chi** ghi thêm trường vào `financeTransactions` (collection cũ) và dùng một collection mới:

| Collection | Thay đổi | Ai ghi trong app |
|---|---|---|
| `financeTransactions` | Thêm `taiKhoan` (TM/TCB/SCB/GNSCB), `nccCode`, `noiDungCK`, `maGiaoDich`, `anhId`, `phieuGoc` / `dongSo` / `soDong` (phiếu phân bổ nhiều dự án), `tongPhieu`, `cachNhap`. `khoanMuc` dùng mã cây KQKD (DTTN, CPNVLNC, CPVH1…); `projectCode` có thể là trung tâm `XUONG`, `VP`, `CTY` | Kế toán trưởng, NV kế toán, CEO, admin |
| `financeFiles` (mới) | Ảnh chứng từ / ảnh chuyển khoản đã nén và PDF chứng từ phiếu thu (hợp đồng, báo có, hoá đơn…), dạng data URL, mỗi tệp một document (≤ 1MB). Phiếu lưu danh sách tại `tepDinhKem` | Cùng người ghi phiếu |
| `suppliers` | Thêm `tenVietTat`, `soTaiKhoan`, `nganHang` để dò NCC khi đọc ảnh | Như hiện tại |

```
match /financeFiles/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && request.resource.size < 1048576;
  allow update: if false;
  allow delete: if isPrivileged() || hasUserRole('accountant');
}
```

Đọc ảnh bằng AI cần biến môi trường `GEMINI_API_KEY` ở máy chủ (Vercel → Settings → Environment Variables,
hoặc file `.env` khi chạy `server.ts`). Không có khoá thì app tự chuyển sang OCR chạy trong trình duyệt.

### 3.9 Hợp đồng khách hàng và nhà cung cấp (thêm ngày 08/11/2026)

| Collection | Nội dung | Ai ghi trong app |
|---|---|---|
| `contracts` (mới) | Một collection, `loai`: `khach` / `ncc`. Số HĐ, đối tác, dự án (HĐ khách bắt buộc; HĐ NCC theo dự án hoặc `phamVi: 'nguyen_tac'`), giá trị trước thuế / VAT, `phuLuc[]`, `dotTT[]` (đợt thanh toán), `baoLanh[]`, bảo hành, `trangThai` (nhap / hieu_luc / thanh_ly / huy), `tep[]` | HĐ khách: CEO, Trưởng kinh doanh, Kế toán trưởng, admin. HĐ NCC: CEO, Trưởng mua hàng, Kế toán trưởng, admin |
| `contractFiles` (mới) | Bản scan hợp đồng, phụ lục, thư bảo lãnh — data URL, mỗi tệp một document (≤ 1MB) | Cùng người ghi hợp đồng |
| `projectConfigs` | App ghi thêm `giaTriHopDong` (tổng giá trị hiện hành các HĐ khách của dự án), `soHopDongKH`, `giaTriTuHopDong` khi lưu HĐ khách | Người lưu HĐ khách — rule `update` của projectConfigs cần cho các vai trò trên |
| `financeTransactions`, `paymentRequests` | Thêm `hopDongId`, `soHopDong` | Như hiện tại |

```
match /contracts/{id} {
  allow read: if isSignedIn();
  allow create, update: if isPrivileged() || hasUserRole('ceo') || hasUserRole('accountant')
    || (resource == null ? request.resource.data.loai : resource.data.loai) == 'khach' && hasUserRole('sale_manager')
    || (resource == null ? request.resource.data.loai : resource.data.loai) == 'ncc' && hasUserRole('purchasing_manager');
  allow delete: if isPrivileged() || hasUserRole('ceo');
}
match /contractFiles/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && request.resource.size < 1048576;
  allow update: if false;
  allow delete: if isSignedIn();
}
```

### 3.10 Đề nghị công tác (thêm ngày 09/11/2026)

| Collection | Nội dung | Ai ghi trong app |
|---|---|---|
| `hrBusinessTrips` (mới) | Phiếu công tác: người đi, người đi cùng, nơi đến, dự án, mục đích, thời gian, phương tiện, `duToan[]`, `tamUng`, `trangThai` (cho_duyet / da_duyet / da_tam_ung / cho_quyet_toan / da_quyet_toan / tu_choi / huy), `quanLyUid`, `chiTamUng`, `quyetToan` | Tạo: mọi nhân viên đã đăng nhập (cho mình) và HCNS. Duyệt: quản lý trực tiếp (`quanLyUid`) hoặc bước `duyet_cong_tac`. Chi tạm ứng, duyệt quyết toán: bước `chi_tam_ung_cong_tac` (kế toán) |
| `financeTransactions` | Chi tạm ứng ghi phiếu chi mã CTU; quyết toán ghi phiếu chi CPBH4 (chi thêm) hoặc phiếu thu HU (hoàn ứng), `nguon` = số phiếu công tác | Kế toán |

```
match /hrBusinessTrips/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && request.resource.data.trangThai == 'cho_duyet';
  allow update: if isSignedIn() && (
    resource.data.quanLyUid == request.auth.uid
    || resource.data.taoUid == request.auth.uid || resource.data.nvUid == request.auth.uid
    || isPrivileged() || hasUserRole('hr_manager') || hasUserRole('office_admin')
    || hasUserRole('accountant') || hasUserRole('accountant_staff'));
  allow delete: if isPrivileged();
}
```

### 3.11 Tạm ứng, thanh toán, giải chi cá nhân (thêm ngày 09/11/2026)

| Collection | Nội dung | Ai ghi trong app |
|---|---|---|
| `personalRequests` (mới) | `loai`: tam_ung / thanh_toan / giai_chi. Người đề nghị (`nguoiUid`), số tiền, dòng chi phí theo mã CP + dự án, thụ hưởng, `tamUngId` (giải chi), `giaiChi` (trên phiếu tạm ứng), `trangThai` (cho_duyet / da_duyet / hoan_tat / tu_choi / huy), `quanLyUid`, `chi` | Tạo: chính nhân viên. Duyệt: quản lý trực tiếp hoặc bước `duyet_de_nghi_ca_nhan`. Chi / hạch toán: bước `chi_tam_ung_cong_tac` (kế toán) |
| `financeFiles` | Thêm hoá đơn, chứng từ của đề nghị | Người lập đề nghị |
| `financeTransactions` | Tạm ứng: chi CTU. Thanh toán: chi theo từng mã CP. Giải chi / quyết toán công tác: dòng CTU **số âm** (đảo tạm ứng) + các dòng chi phí thực tế | Kế toán |

```
match /personalRequests/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && request.resource.data.nguoiUid == request.auth.uid && request.resource.data.trangThai == 'cho_duyet';
  allow update: if isSignedIn() && (
    resource.data.quanLyUid == request.auth.uid || resource.data.nguoiUid == request.auth.uid
    || isPrivileged() || hasUserRole('ceo') || hasUserRole('accountant') || hasUserRole('accountant_staff'));
  allow delete: if isPrivileged();
}
```

Lưu ý: từ bản này, quyết toán công tác (mục 3.10) cũng ghi theo cách đảo CTU âm + CPBH4 thay vì phiếu thu HU.

### 3.12 Đồng bộ tài khoản app với hồ sơ nhân viên (thêm ngày 09/11/2026)

- `users/{uid}` thêm `nhanVienId`, `maNV`, `phongBan`, `sdt`, `nghiViec`. Khi lưu hồ sơ nhân viên đã liên kết, người lưu (HCNS) ghi
  `ten_that`, `displayName`, `chuc_danh`, `phongBan`, `sdt`, `maNV`, `nhanVienId`, `quanLyBoi` sang tài khoản; khi chuyển nghỉ việc và đồng ý thu hồi,
  ghi `role: 'pending'`, `roles: ['pending']`, `quyenThem: []`, `nghiViec: true`.
- `hrEmployees/{id}`: Quản lý người dùng ghi ngược `hoTen`, `chucVu` khi sửa họ tên / chức danh; xoá tài khoản thì ghi `uid: ''`.
- Quy trình tạo người dùng (cập nhật 09/11/2026): HCNS tạo hồ sơ trước → Hệ thống → Nhân sự → "Thêm người dùng" chọn hồ sơ.
  Lời mời trong `configs/loiMoiNhanSu` có thêm `nhanVienId`, `maNV`; nếu hồ sơ chưa có email thì ghi `email` vào hồ sơ.
  Khi người được mời đăng nhập lần đầu, app ghi `hrEmployees/{id}.uid` và các trường đồng bộ ở `users/{uid}`.
  Màn Hồ sơ nhân viên cần đọc `configs/loiMoiNhanSu` để hiện "Đã mời · chờ đăng nhập" (HCNS không đọc được thì chỉ ẩn trạng thái này).

```
match /users/{uid} {
  // giữ rule hiện có, bổ sung: HCNS được sửa các trường đồng bộ từ hồ sơ
  allow update: if (hasUserRole('hr_manager') || hasUserRole('office_admin') || hasUserRole('hr_staff'))
    && request.resource.data.diff(resource.data).affectedKeys()
       .hasOnly(['ten_that', 'displayName', 'chuc_danh', 'phongBan', 'sdt', 'maNV', 'nhanVienId', 'quanLyBoi',
                 'role', 'roles', 'quyenThem', 'nghiViec'])
    && !('admin' in resource.data.roles);
}
match /hrEmployees/{id} {
  // bổ sung: người quản trị tài khoản được ghi hoTen, chucVu, uid, email
  allow update: if (isPrivileged() || hasUserRole('ceo') || hasUserRole('office_admin'))
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['hoTen', 'chucVu', 'uid', 'email']);
}
```

### 3.13 Lệnh sản xuất, kho nhận hàng, BOM chính, file hồ sơ dự án (thêm ngày 11/11/2026)

**Lệnh sản xuất** — `projectConfigs/{id}`: chốt WBS không còn tự lên lệnh. Kế hoạch (`planning_manager`,
bước "Tạo lệnh sản xuất") ghi `donHangSXLuc`, `donHangSXBoi`, `donHangSXNguon: 'ke_hoach'`, `lenhSX{…}`.
Người duyệt lệnh (`production_director`, bước "Phê duyệt lệnh sản xuất") ghi `sanXuatBatDauLuc`,
`sanXuatBatDauBoi`, `sanXuatThieuHoSo`, `lenhSX.duyetLuc/duyetBoi/hoSoKhiDuyet`, `lenhSX.yeuCauKT`.
Rule `projectConfigs` hiện chỉ cho `isPrivileged()` sửa → thêm nhánh:

```
allow update: if isPrivileged() || (
  (hasUserRole('planning_manager') || hasUserRole('production_director') || hasUserRole('ceo'))
  && incoming().diff(existing()).affectedKeys().hasOnly([
       'donHangSXLuc','donHangSXBoi','donHangSXNguon','lenhSX',
       'sanXuatBatDauLuc','sanXuatBatDauBoi','sanXuatThieuHoSo'])
);
```

**Kho nhận hàng** — mua hàng không bấm nhận hàng nữa. Kho (`warehouse_manager`, bước "Kho xác nhận nhận
hàng") ghi: `purchaseOrders/{id}` (`status: 'received'`, `khoNhanBoi`, `khoNhanLuc`, `dongNhan`, `nhanThieu`),
`purchaseRequests/{id}` (`items[].daNhan`, `status`, `ngayVeKho`), `materials.currentStock`,
`stockTransactions`, `stockReceipts`, `goodsReceipts`. Nếu muốn chặn mua hàng tự đổi trạng thái nhận hàng:
`purchaseOrders` chỉ cho `warehouse_manager`/admin ghi `status == 'received'`.

**BOM chính ghi đè BOM tạm** — `materialBOM`: kỹ thuật (`technical_manager`) xoá dòng cũ của dự án và ghi
dòng mới (`bomLoai: 'tam' | 'chinh'`, `nguon: 'ky_thuat'`, thêm `supplierCode`, `brandCode`). Thông báo
"cần đặt hàng thêm" ghi vào `notifications` (rule hiện có cho người đăng nhập tạo — kiểm tra lại bản deploy).

**File hồ sơ dự án** — `projectDocs.files[].fileId`: nội dung file lưu ở `engineeringStore` khoá
`draco-file:<id>`; file lớn hơn ~700KB chia mảnh `draco-file:<id>#1`, `#2`… (document chính có `soManh`).
Người lập hồ sơ dự án (QLDA, kinh doanh) cần quyền **ghi** `engineeringStore` cho khoá bắt đầu bằng
`draco-file:`; kỹ thuật và sản xuất cần quyền **đọc**.

### 3.14 Đổi email quản trị gốc (thêm ngày 11/11/2026)

App đã đổi email quản trị gốc sang **`admin@easycabinet.com.vn`** (`src/lib/adminEmail.ts`).
`firestore.rules` còn ghi email cũ ở 2 chỗ — admin thay thủ công:

```
// function isAdmin()
request.auth.token.email == 'admin@easycabinet.com.vn' ||

// match /users/{userId} — allow create
&& (isAdmin() || incoming().email == 'admin@easycabinet.com.vn' || (
```

Tài khoản `nguyenkimqza@gmail.com` đã có vai trò `admin` lưu trong `users` vẫn giữ quyền theo vai trò;
muốn thu hồi thì đổi vai trò ở Hệ thống → Nhân Sự sau khi tài khoản mới đã đăng nhập.

### 3.15 Tạo tài khoản bằng email + mật khẩu (thêm ngày 11/11/2026)

1. **Firebase Console → Authentication → Sign-in method → bật "Email/Password".** Chưa bật thì nút
   "Tạo tài khoản" báo lỗi `auth/operation-not-allowed`.
2. Cách app tạo: tài khoản được tạo trên một Firebase App phụ (người tạo không bị đăng xuất). Chính tài khoản
   mới ghi `users/{uid}` với `role: 'pending'`, `createdAt == request.time` → **khớp rule `create` hiện có**.
   Sau đó người tạo (admin / trưởng bộ phận) ghi `role`, `roles`, `quanLyBoi`, `nhanVienId`, `maNV`, `phongBan`, `sdt`.
3. **Cần sửa `isValidUser`:** giới hạn `data.keys().size() <= 15` đã chật — hồ sơ người dùng giờ có thêm
   `roles`, `quanLyBoi`, `quyenThem`, `nhanVienId`, `maNV`, `phongBan`, `sdt`, `nghiViec`, `lastActive`.
   Đề xuất nâng lên `<= 30`, nếu không lệnh cập nhật tài khoản sẽ bị từ chối khi liên kết hồ sơ nhân viên.
4. Đặt lại mật khẩu dùng email của Firebase (`sendPasswordResetEmail`) — mẫu email sửa ở
   Authentication → Templates. Admin không xem được mật khẩu của người khác.

### 3.16 Chỉ huy trưởng, Giám sát, Giao nhận công trường (thêm ngày 12/11/2026)

- Vai trò mới `site_commander` (Chỉ huy trưởng) và `site_supervisor` (Giám sát), thuộc `project_manager`.
  Vai trò cũ tương ứng là `member`, nên rule nào đang kiểm `mod_x1` / `mod_x2` sẽ **không** tự cho 2 vai trò này.
- **Chỉ huy trưởng lập / sửa WBS:** `projectBOQ` cần cho `hasUserRole('site_commander')` create/update/delete
  khi dự án chưa chốt WBS. Chốt WBS vẫn là bước `chot_wbs` (QLDA, CEO).
- **Chỉ huy trưởng lập đề nghị vật tư:** `supplyRequests` create cho `site_commander`, `project_manager`.
- **Collection mới `siteDeliveries`** (phiếu giao nhận tại công trường):
  - create: `admin`, `project_manager`, `site_commander`, `site_supervisor` (và `mod_x1`, `mod_x2` hệ cũ);
  - update `trangThai: 'cho_qlda' → 'cho_ceo'` + `duyetQLDA`: `project_manager` (bước "Duyệt giao nhận ngoài WBS — QLDA");
  - update `'cho_ceo' → 'da_duyet'` + `duyetCEO`: `ceo` (bước "Duyệt giao nhận ngoài WBS — CEO");
  - update `trangThai: 'tu_choi'` + `tuChoi`: người duyệt của bước đang chờ;
  - read: người đăng nhập thuộc dự án / các vai trò trên.

```
match /siteDeliveries/{id} {
  allow read: if isSignedIn();
  allow create: if isSignedIn() && (isPrivileged() || hasUserRole('project_manager')
    || hasUserRole('site_commander') || hasUserRole('site_supervisor'));
  allow update: if isSignedIn() && (isPrivileged() || hasUserRole('ceo') || hasUserRole('project_manager'))
    && incoming().diff(existing()).affectedKeys().hasOnly(['trangThai', 'duyetQLDA', 'duyetCEO', 'tuChoi']);
}
```

### 3.17 Quản lý dự án (cấp trung) và phân bổ nhân sự dự án (thêm ngày 12/11/2026)

- Vai trò mới `project_lead` (Quản lý dự án), cấp "Quản lý cấp trung": dưới `project_manager` (đổi tên hiển thị
  thành **Trưởng bộ phận dự án**, mã giữ nguyên) và trên `site_commander` / `site_supervisor`. Vai trò cũ tương ứng: `mod_x1`.
- **Tạo / sửa dự án:** `projectConfigs` create/update cần cho `project_lead` (đã có qua `mod_x1`; nếu rule kiểm vai trò mới thì thêm `hasUserRole('project_lead')`).
- **Trường mới trong `projectConfigs`:** `qldaUid`, `qldaTen`, `chtUid`, `chtTen`, `gsUid`, `gsTen`.
  Nếu rule giới hạn danh sách khoá của `projectConfigs` thì bổ sung 6 khoá này.
- `siteDeliveries`: trường mới `qldaUid`, `qldaTen` (chép từ dự án lúc lập phiếu). Bước "QLDA duyệt" nên cho
  `project_manager`, hoặc `project_lead` khi `resource.data.qldaUid == request.auth.uid`:

```
allow update: if isSignedIn() && (
  isPrivileged() || hasUserRole('ceo') || hasUserRole('project_manager')
  || (hasUserRole('project_lead') && resource.data.qldaUid == request.auth.uid)
) && incoming().diff(existing()).affectedKeys().hasOnly(['trangThai', 'duyetQLDA', 'duyetCEO', 'tuChoi']);
```

- `projectBOQ`, `supplyRequests`, `qualityDossier`: thêm `project_lead` cạnh `project_manager` ở các rule ghi.
- Người chỉ mang vai trò cấp dự án (QLDA, CHT, GS) chỉ thấy dự án được phân bổ — hiện lọc ở giao diện;
  muốn chặn ở tầng dữ liệu thì rule đọc `projectConfigs` kiểm `request.auth.uid in [resource.data.qldaUid, resource.data.chtUid, resource.data.gsUid, resource.data.createdBy]`.

### 3.18 Dự án kinh doanh — Sale gửi BOQ, bản vẽ tham khảo cho QLDA (thêm ngày 12/11/2026)

- **Collection mới `salesProjects`**: `maKD`, `customerCode`, `customerName`, `tenDuAn`, `diaDiem`, `ghiChu`,
  `boq[]`, `banVe[]` (mỗi mục `{id, name, size, fileId?, url?, luc}` — `fileId`: file tải lên kho file kỹ thuật dùng chung;
  `url`: link tải về cho file quá 25MB như Google Drive / OneDrive / WeTransfer),
  `trangThai` (`cho_qlda` | `da_tao`), `projectCode`, `daTaoBoi`, `daTaoLuc`, `taoBoi`, `taoUid`, `taoLuc`, `createdAt`.
  - read: người đăng nhập;
  - create: `admin`, `ceo`, `mod_x2`, `sale_manager`, `sale_staff`;
  - update nội dung (`tenDuAn`, `diaDiem`, `ghiChu`, `boq`, `banVe`): người tạo (`resource.data.taoUid == request.auth.uid`) hoặc `mod_x2` / admin — **mọi lúc**, kể cả sau khi đã triển khai (dự án là bản ghi của Kinh doanh);
  - delete: người tạo hoặc `mod_x2` / admin, chỉ khi `trangThai == 'cho_qlda'` (chưa có dự án triển khai liên kết);
  - update `trangThai → 'da_tao'` + `projectCode`, `daTaoBoi`, `daTaoLuc`: `project_manager`, `project_lead`, `ceo`, admin.
- `projectConfigs`: trường mới `duAnKDId` (liên kết dự án kinh doanh).
- Kho file kỹ thuật dùng chung: `sale_staff` cần quyền ghi file để tải BOQ / bản vẽ.

### 3.19 Hợp đồng ↔ kinh doanh, PO → hợp đồng, ĐNTT nới hồ sơ (thêm ngày 12/11/2026)

- `contracts` (HĐ khách): trường mới `duAnKDId`, `maKD`. `projectCode` có thể trống khi hợp đồng ký theo dự án kinh doanh
  chưa triển khai. Khi QLDA tạo dự án từ dự án kinh doanh, app cập nhật `projectCode`, `projectName` của các hợp đồng đó
  → người có quyền tạo dự án (`project_manager`, `project_lead`) cần quyền update 2 trường này trên `contracts`
  và các trường `giaTriHopDong`, `soHopDongKH`, `giaTriTuHopDong` trên `projectConfigs`.
- `contracts` (HĐ NCC): trường mới `poIds`, `soPOs`. HĐ nguyên tắc cho phép `giaTri == 0`.
  `purchasing_staff` được tạo / sửa HĐ NCC.
- `purchaseOrders`: lưu HĐ lập từ PO sẽ ghi `hopDongId`, `soHopDong` lên PO → người sửa hợp đồng NCC cần update 2 trường này.
- `notifications`: thêm thông báo "Kỹ thuật phát hành BOM" (người ghi BOM tạo) và "PO hoàn tất · cần lập hợp đồng"
  (người xác nhận PO tạo) — cần quyền create `notifications` cho các vai trò này (thường đã có).
- `paymentRequests`: không đổi cấu trúc; chỉ nới kiểm tra hồ sơ ở giao diện (tạm ứng không cần hoá đơn; file ĐNTT không bắt buộc;
  NCC có HĐ nguyên tắc không phải đính lại hợp đồng).

### 3.20 Thầu phụ / đội nhóm, luồng PO → HĐ → thanh toán → kho, phiếu chi theo ĐNTT, hoàn ứng (thêm ngày 12/11/2026)

- **Collection mới `subcontractRequests`** (đề nghị cung cấp thầu phụ / đội nhóm, lập từ Scope thi công):
  `soPhieu`, `projectCode`, `projectName`, `loai` (`thau_phu` | `doi_nhom`), `hanCan`, `yeuCau`, `items[]`
  (`maBOQ`, `wbsCode`, `name`, `unit`, `quantity`, `baoGia[{nhaThau, donGia}]`, `chonNT`, `donGia`, `ghiChu`), `nhaThau[]`,
  `status` (`cho_bao_gia` | `da_duyet` | `da_giao` | `tu_choi`), `duyetBoi`, `duyetLuc`, `lyDoTuChoi`, `giaoThau[]`, `giaoBoi`, `giaoLuc`,
  `createdBy`, `createdByName`, `taoLuc`, `createdAt`.
  - create / update báo giá: `admin`, `ceo`, `project_manager`, `project_lead`, `site_commander` (và `mod_x1`, `mod_x2`);
  - update `status` → `da_duyet` / `tu_choi`: bước `duyet_dntp` (mặc định `project_manager`, `ceo`);
  - update `status` → `da_giao` + `giaoThau`: người lập.
- **Mã vật liệu theo NCC**: trường mới `maVatTuNCC` trên `materialBOM`, item của `supplyRequests`, `purchaseRequests`, `purchaseOrders`
  (thay cho cột "Mã NCC" cũ ghi vào `supplierCode`). Rule nào giới hạn khoá item cần thêm `maVatTuNCC`.
- **Phiếu chi theo ĐNTT** (`financeTransactions`): trường mới `dnttId`. Lưu phiếu chi xong, kế toán cập nhật `paymentRequests`:
  `status: 'paid'`, `ngayThanhToan`, `ketToanBoi`, `khoanMuc`, `daHachToan`, `phieuChi`, `taiKhoanChi` → người lập phiếu chi
  (`accountant`, `accountant_staff`) cần quyền update các trường này. Xoá phiếu chi thì ĐNTT về lại `scheduled` / `ceo_ok`.
  Màn Thanh toán không còn ghi phiếu chi.
- **Kho nhận hàng** chỉ thấy PO đã có ĐNTT `paid` (không đổi cấu trúc dữ liệu).
- **Hoàn ứng**: `personalRequests.loai` thêm `'hoan_ung'` (`tamUngId`, `soTamUng`, `daUng`, `hinhThucNhan`).
  Kế toán xác nhận thu → ghi `financeTransactions` (CTU số âm) và cập nhật phiếu tạm ứng gốc trường `hoanUng[]`
  (và `giaiChi` khi đã hoàn hết) → kế toán cần quyền update 2 trường này trên phiếu tạm ứng của người khác.

### 3.21 Bước "ĐNTT — Lập đề nghị thanh toán" (thêm ngày 12/11/2026)

- Ma trận phê duyệt có bước mới `lap_dntt` (mặc định `purchasing_manager`, `purchasing_staff`; vai trò cũ `admin`, `mod_x2`).
  Màn Thanh toán dùng bước này để cho phép lập ĐNTT. Rule create `paymentRequests` nên cho các vai trò trên
  (và người được gán thêm trong ma trận — kiểm ở `configs/phanQuyenDuyet.buoc.lap_dntt`).

### 3.22 Giá trị hợp đồng đọc từ BOQ và tự đồng bộ (thêm ngày 12/11/2026)

- `salesProjects`: trường mới `giaTriBOQ` (số VNĐ, trước VAT) và `giaTriBOQTu` (`tenFile`, `cach`, `ghiChu`, `sheet`, `tienTe`, `soGoc`, `tyGia`) — đọc từ hàng **TOTAL** của file BOQ Sale tải lên; BOQ bằng USD quy ra VNĐ theo tỷ giá Sale nhập.
- `projectConfigs`: trường mới `giaTriNguon` (`hop_dong` | `boq_du_an` | `boq_kd` | `nhap_tay`). App tự ghi `giaTriHopDong`,
  `giaTriNguon`, `giaTriTuHopDong`, `soHopDongKH` theo thứ tự: hợp đồng khách (gồm VAT) → BOQ chính thức của dự án
  (KL × đơn giá hạng mục lá, trước VAT) → BOQ Kinh doanh (trước VAT).
  Việc ghi xảy ra khi: tạo dự án, lưu / đổi trạng thái / xoá hợp đồng khách, Sale sửa giá trị BOQ, và khi người có quyền sửa dự án
  mở màn Dự án mà BOQ chính thức đã đổi → các vai trò này (`project_manager`, `project_lead`, `sale_*`, `accountant`, `ceo`) cần quyền
  update 4 trường trên của `projectConfigs`.

### 3.23 Nghiệm thu · quyết toán thầu phụ / đội nhóm (thêm ngày 12/11/2026)

- `subcontractRequests.giaoThau[].quyetToan`: `giaTri`, `ngayNghiemThu`, `nghiemThuBoi` (CHT / Giám sát), `daiDienNT` (đại diện thầu phụ / đội),
  `ghiChu`, `tep[]` (ảnh / PDF biên bản nghiệm thu có ký — lưu ở kho file kỹ thuật), `boi`, `luc`.
- Người ghi quyết toán: `site_commander`, `site_supervisor`, `project_lead`, `project_manager`, `ceo`, admin → cần quyền update trường `giaoThau`
  của `subcontractRequests` khi `status == 'da_giao'`; `site_supervisor` cần quyền ghi file vào kho file kỹ thuật.
- Vai trò `site_supervisor` được thêm màn `construction-scope` (Scope thi công) để nghiệm thu.

### 3.24 Thêm vật tư vào danh mục từ công trường / kỹ thuật (thêm ngày 12/11/2026)

- Ô chọn vật tư ở **Scope thi công → Lập đề nghị vật tư** và **Kỹ thuật → BOM tạm / BOM** chọn theo cấu trúc Danh mục vật tư
  (Nhóm `category` + `maNhom` → Phân nhóm `phanNhom` → Vật tư). Chưa có mã thì thêm mới ngay tại chỗ, đúng cấu trúc và kiểm tra như màn Danh Mục Vật Tư.
- `materials` — **create** cần mở cho: `site_commander`, `site_supervisor`, `project_lead`, `project_manager` (công trường) và các vai trò kỹ thuật
  được lập BOM, với điều kiện:
  `request.resource.data.taoTu in ['cong_truong','ky_thuat']`, `request.resource.data.canRaSoat == true`, `currentStock == 0`, `status == 'active'`,
  `code` khớp `^[A-Z0-9_-]+$`. Các vai trò này **không** được update / delete `materials`.
- `materials` — **update** trường `canRaSoat` (→ `false`), `raSoatBoi`, `raSoatLuc`: người có quyền sửa Danh mục vật tư (kho / mua hàng / admin)
  khi bấm "Đã rà soát" hoặc lưu lại vật tư.
- Phân hệ Kỹ thuật chuyển sang **onSnapshot** `materials` (trước đây getDocs một lần) — cần quyền read `materials` như hiện tại.

### 3.25 Kho bản dịch dữ liệu `banDich` — tự động dịch sang tiếng Anh (thêm ngày 12/11/2026)

- Doc `banDich/{id}` (id = băm câu tiếng Việt đã chuẩn hoá): `vi`, `en`, `nguon` ('ai' | 'mo_phong' | 'tay'), `trangThai` ('cho_duyet' | 'da_duyet'),
  `loai` ('vat_tu' | 'cau_kien' | 'boq' | 'du_an' | 'nhan_su' | 'khac'), `noiPhatSinh`, `taoLuc`, `suaBoi`, `suaLuc`, `duyetBoi`, `duyetLuc`.
- **read**: mọi tài khoản đã đăng nhập (màn hình English cần tra bản dịch).
- **create**: mọi tài khoản đã đăng nhập, với điều kiện `request.resource.data.nguon in ['ai','mo_phong']`, `trangThai == 'cho_duyet'`,
  `vi` là chuỗi ≤ 300 ký tự, `en` là chuỗi ≤ 600 ký tự (AI dịch ngầm khi người dùng lưu dữ liệu hoặc khi màn hình English gặp chữ chưa dịch).
- **update / delete**: chỉ `admin` và `ceo` (trang Quản trị hệ thống → Bản Dịch Dữ Liệu: sửa tay → `nguon = 'tay'`, duyệt → `trangThai = 'da_duyet'`).
  Người dùng thường **không** được ghi đè doc đã tồn tại (đặc biệt doc `nguon == 'tay'`).
- Máy chủ: endpoint `POST /api/dich-du-lieu` (Vercel `api/dich-du-lieu.ts`, `server.ts`) dùng biến môi trường `GEMINI_API_KEY` — cùng khoá với đọc ảnh chuyển khoản.

### 3.26 ĐNVT từ đầu mục WBS phân bổ cho Mua hàng (thêm ngày 12/11/2026)

- Đầu mục BOQ (lá) `boPhan == 'mua_hang'` hiện thông báo ở **Đề nghị vật tư** cho tới khi có ĐNVT (không bị từ chối) gắn đầu mục đó.
  Quản lý dự án (`project_lead`, chỉ dự án được phân bổ), Chỉ huy trưởng (`site_commander`, chỉ dự án được phân bổ), `project_manager`, `ceo`, admin bấm **Tạo ĐNVT**.
- `supplyRequests` — **create** cần cho phép `project_manager`, `project_lead`, `site_commander` (như phiếu từ Scope thi công), với `status == 'pending'`,
  `nguon in ['thi_cong','wbs_mua_hang']`; trường mới: `wbsIds` (id đầu mục BOQ), `items[].wbsId`, `items[].wbsCode`. Duyệt / mua hàng giữ nguyên quy trình.
- Các vai trò trên cần **read** `projectBOQ`, `projectConfigs`, `supplyRequests` (đã có ở màn Đề nghị vật tư).

- (bổ sung 12/11/2026) `giaoThau[].quyetToan.dong[]`: `maBOQ`, `wbsCode`, `name`, `unit`, `klGiao`, `donGiaGiao`, `klThucTe`, `donGiaThucTe`, `giaTriThucTe`;
  `giaoThau[].quyetToan.dieuChinh` (± điều chỉnh khác). `giaTri` = Σ `giaTriThucTe` + `dieuChinh`. Cùng quyền ghi như mục 3.23.

### 3.27 Scope chỉ phân bổ Công trường / Nhà máy (thêm ngày 12/11/2026)

- `projectBOQ.boPhan` chỉ còn `cong_truong` | `nha_may`. Doc cũ `boPhan == 'mua_hang'` được app tự hiểu là `cong_truong` (không cần sửa dữ liệu);
  rules nếu có kiểm tra giá trị `boPhan` thì vẫn nên chấp nhận `mua_hang` cho dữ liệu cũ.
- Thông báo "Tạo ĐNVT" ở Đề nghị vật tư (mục 3.26) áp dụng cho đầu mục **Công trường**; `supplyRequests.nguon` mới: `wbs_cong_truong`.

### 3.28 ĐNVT công trường 2 loại · QLDA → CEO duyệt (thêm ngày 12/11/2026)

- `supplyRequests` lập từ WBS công trường / Scope thi công có thêm:
  - `loaiDN`: `cong_truong_mua` (công trường trực tiếp mua) | `chuyen_mua_hang` (chuyển bộ phận Mua hàng).
  - `status` mới: `cho_qlda` → `cho_ceo` → `approved` | `rejected` (phiếu cũ vẫn `pending`).
  - `qldaBoi`, `qldaUid`, `qldaLuc`, `ceoBoi`, `ceoLuc`, `tongTien`; phiếu tự mua khi CEO duyệt ghi `tuMua: true`, `soDNTT[]`.
  - Dòng `items[]`: `loaiDong` (`vat_tu` | `cung_ung`), `laCungUng`, `quyCach`, `nccTen`, `nccSDT`, `donGia`, `thanhTien`. Dòng cung ứng có mã tạm `CU-<dự án>-<stt>-<nn>`, không ghi vào `materials`.
- Đề xuất rules:
  - `update` sang `cho_ceo` (kèm `qldaBoi/qldaUid/qldaLuc`): vai trò `project_lead` (đúng `projectConfigs.qldaUid` của dự án), `project_manager`, `admin`, `mod_x1` — theo bước `dnvt_ct_qlda` của ma trận phê duyệt.
  - `update` từ `cho_ceo` sang `approved` (kèm `ceoBoi/ceoLuc`): `ceo`, `admin` — bước `dnvt_ct_ceo`.
  - Không cho người lập tự đổi `status` khác `cho_qlda` khi tạo.
- `paymentRequests` do CEO duyệt phiếu tự mua sinh tự động (mỗi NCC một phiếu): `status: 'ceo_ok'`, `nguon: 'cong_truong_mua'`, `supplyRequestId`, `soDNVT`, `poId: ''`, `dong[]`, `supplierPhone`.
  Rules `create` của `paymentRequests` cần cho phép `ceo`/`admin` tạo phiếu với `status == 'ceo_ok'` khi `nguon == 'cong_truong_mua'` (các nguồn khác vẫn bắt buộc `draft`).
- `notifications`: thông báo cho `project_lead/project_manager` (chờ QLDA), `ceo` (chờ CEO), `purchasing_manager/purchasing_staff/mod_x2` (chuyển Mua hàng), `accountant/accountant_staff` (chờ chi).

### 3.29 Khoá đầu mục WBS đã có đề nghị · ghi chú, bản vẽ theo dòng (thêm ngày 12/11/2026)

- Đầu mục WBS đã có `supplyRequests` (status ≠ `rejected`) hoặc `subcontractRequests` (status ≠ `tu_choi`) thì app không cho lập đề nghị mới; muốn lập lại phải xoá phiếu cũ.
- Quyền xoá app đang áp dụng (đề xuất rules `delete` tương ứng):
  - `supplyRequests`: `admin` mọi lúc; người lập (`createdBy == request.auth.uid`) khi `status in ['pending','cho_qlda']`.
  - `subcontractRequests`: `admin` mọi lúc; người lập khi `status == 'cho_bao_gia'`.
- Dòng `supplyRequests.items[]` có thêm `ghiChu` (chuỗi) và `tep[]` (`{id, name, size, fileId}` — file lưu ở `engineeringStore` như các hồ sơ kỹ thuật khác).
- Số phiếu DNCC / DNTP nay lấy số lớn nhất đã có + 1 (không trùng số sau khi xoá).

### 3.30 Ý kiến duyệt / lý do từ chối ĐNVT công trường (thêm ngày 12/11/2026)

- Khung duyệt dùng chung (Đề nghị vật tư và Scope thi công) ghi thêm vào `supplyRequests`:
  - Bước QLDA: `qldaYKien` (chuỗi, có thể rỗng) cùng `qldaBoi/qldaUid/qldaLuc`.
  - Bước CEO: `ceoYKien` cùng `ceoBoi/ceoLuc`.
  - Từ chối: `status: 'rejected'`, `lyDoTuChoi` (bắt buộc), `tuChoi: {buoc: 'qlda'|'ceo', boi, luc, lyDo}`.
- Rules `update` của 2 bước (mục 3.28) cần cho phép thêm các trường trên; từ chối ở bước nào thì theo quyền của bước đó.
- `notifications` gửi thêm cho người lập phiếu (`targetUsers: [createdBy]`) khi được duyệt / bị từ chối.

### 3.31 Đề nghị thầu phụ / đội nhóm duyệt 2 bước QLDA → CEO (thêm ngày 12/11/2026)

- `subcontractRequests.status` mới: `cho_bao_gia` → (người lập trình) `cho_qlda` → `cho_ceo` → `da_duyet` → `da_giao` | `tu_choi`.
  Bước duyệt cũ `duyet_dntp` thay bằng `dntp_qlda` (QLDA / Trưởng BP dự án) và `dntp_ceo` (CEO) trong ma trận phê duyệt.
- Trường mới: `trinhBoi`, `trinhLuc`; `qldaBoi/qldaUid/qldaLuc/qldaYKien`; `ceoBoi/ceoLuc/ceoYKien`;
  `tuChoi {buoc, boi, luc, lyDo}`; `traLai {buoc, boi, luc, lyDo}` (trả về `cho_bao_gia`, xoá trắng các trường qlda*/ceo*).
- Đề xuất rules `update`:
  - `cho_bao_gia → cho_qlda`: người lập / vai trò lập phiếu (`admin, mod_x1, mod_x2, ceo, project_manager, project_lead, site_commander`).
  - `cho_qlda → cho_ceo | cho_bao_gia | tu_choi`: `project_lead` (đúng `projectConfigs.qldaUid`), `project_manager`, `admin`, `mod_x1`.
  - `cho_ceo → da_duyet | cho_bao_gia | tu_choi`: `ceo`, `admin`.
  - Khi `status in ['cho_qlda','cho_ceo']` không cho sửa `items` / `nhaThau` (khoá báo giá đã trình).

### 3.32 Người duyệt bước 1 là Trưởng BP dự án; QLDA / CHT là người lập (thêm ngày 12/11/2026)

Áp dụng cho ĐNVT / cung ứng công trường (mục 3.28, 3.30) và đề nghị thầu phụ / đội nhóm (mục 3.31):
- **Người lập / trình**: `project_lead` (QLDA), `site_commander` (CHT), cùng `admin`, `mod_x1`, `mod_x2`. `project_manager` và `ceo` không lập phiếu.
- **Bước 1 duyệt**: `project_manager` (Trưởng bộ phận dự án) — mọi dự án, cùng `admin`, `mod_x1`. `project_lead` KHÔNG duyệt.
  Mã bước trong ma trận: `dnvt_ct_qlda`, `dntp_qlda`. Mã trạng thái `cho_qlda` và các trường `qldaBoi/qldaUid/qldaLuc/qldaYKien`
  giữ tên cũ (không đổi dữ liệu), nhưng nay là của Trưởng BP dự án.
- **Bước 2 duyệt**: `ceo`, `admin` (không đổi).
- Thay cho phần quyền bước 1 ghi ở mục 3.28 và 3.31 (trước đây ghi `project_lead` theo `qldaUid`).

### 3.33 Điều khoản thanh toán, thời gian thực hiện của thầu phụ / đội nhóm (thêm ngày 13/11/2026)

- `subcontractRequests.dieuKhoanNT`: map theo tên đơn vị báo giá → `{tamUng: số %, thanhToan: chuỗi, soNgay: số, batDau: 'yyyy-mm-dd', ketThuc: 'yyyy-mm-dd'}`.
  Ghi cùng lúc lưu / trình báo giá (`cho_bao_gia`); đơn vị được chọn bắt buộc có `thanhToan` và `soNgay > 0` mới trình được.
- `giaoThau[].dieuKhoan` (chép từ `dieuKhoanNT` khi giao thầu) và `giaoThau[].dkSuaBoi` (khi người lập sửa điều khoản phiếu giao khoán trước nghiệm thu).
- Rules: các trường trên theo quyền cập nhật hiện có của `subcontractRequests` (người lập khi `cho_bao_gia`; người lập sửa `giaoThau` khi `da_giao`).

### 3.34 Đề nghị thanh toán thầu phụ / đội nhóm lập thủ công ở Scope thi công (thêm ngày 13/11/2026)

- `paymentRequests` tạo từ phiếu giao khoán: `nguon: 'thau_phu'`, `subcontractRequestId`, `soDNTP`, `soGK` (cũng ghi vào `soPO`),
  `loaiTTTP: 'tam_ung' | 'dot' | 'quyet_toan'` (kèm `loaiTT`: `tam_ung` / `dot` / `con_lai`), `soTien`, `tongPO` (giá trị quyết toán nếu có, không thì giá trị giao khoán),
  `hanThanhToan`, `nhanTien {stk, nganHang, chuTK}`, `tep[]`, `status: 'ceo_ok'` (giá trị giao khoán đã qua Trưởng BP dự án + CEO).
- Đề xuất rules `create`: `project_lead`, `site_commander`, `admin`, `mod_x1`, `mod_x2` được tạo khi `nguon == 'thau_phu'` và `status == 'ceo_ok'`
  (các nguồn khác vẫn bắt buộc `draft`). `delete`: người lập khi `status != 'paid'` và chưa hạch toán; `admin` mọi lúc.
- Kế toán chi ở Quản lý Thu Chi (phiếu chi có `dnttId`) → ĐNTT `status: 'paid'` như ĐNTT NCC hiện có. Thông báo gửi `accountant`, `accountant_staff`, `mod_x2`.

### 3.35 ĐNTT thầu phụ / đội duyệt Trưởng BP dự án → CEO trước khi tới Kế toán (thêm ngày 13/11/2026)

Thay phần trạng thái của mục 3.34:
- ĐNTT `nguon: 'thau_phu'` tạo với `status: 'cho_qlda'` → Trưởng BP dự án duyệt → `cho_ceo` → CEO duyệt → `ceo_ok` (Kế toán thấy ở Quản lý Thu Chi) → phiếu chi → `paid`.
  Từ chối ở bước nào: `status: 'rejected'`, `lyDoTuChoi`, `tuChoi {buoc, boi, luc, lyDo}`.
- Trường duyệt: `qldaBoi/qldaUid/qldaLuc/qldaYKien` (Trưởng BP dự án), `ceoBoi/ceoLuc/ceoYKien`, kèm `nsBoi/nsLuc` cho màn Thanh toán.
- Bước trong ma trận phê duyệt: `tttp_tbp` (mặc định `project_manager`), `tttp_ceo` (mặc định `ceo`).
- Đề xuất rules:
  - `create` khi `nguon == 'thau_phu'`: `status == 'cho_qlda'` (bỏ cho phép `ceo_ok` lúc tạo ở mục 3.34).
  - `cho_qlda → cho_ceo | rejected`: `project_manager`, `admin`, `mod_x1`.
  - `cho_ceo → ceo_ok | rejected`: `ceo`, `admin`.
  - `delete`: người lập khi `status in ['cho_qlda','rejected']`; `admin` khi chưa `paid`.

### 3.36 ĐNVT công trường tự mua: đặt hàng theo NCC, thanh toán, giao nhận hàng hoá (thêm ngày 13/11/2026)

Cùng khuôn với đề nghị thầu phụ (mục 3.31–3.35), thay "nghiệm thu · quyết toán" bằng "giao nhận hàng hoá":
- `supplyRequests.dieuKhoanNCC`: map tên NCC → `{tamUng, thanhToan, soNgay (giao trong n ngày), batDau (ngày đặt), ketThuc (giao dự kiến)}` — ghi lúc lập phiếu tự mua (bắt buộc).
- CEO duyệt phiếu tự mua: `status: 'approved'`, `tuMua: true` — KHÔNG còn tự sinh `paymentRequests` (phiếu cũ có `soDNTT` giữ nguyên).
- Đặt hàng: `donHang[] {soDH, nccTen, nccSDT, tong, soDong, dieuKhoan, dkSuaBoi?, giaoNhan?}`, `datHangBoi`, `datHangLuc` — QLDA / CHT (`project_lead`, `site_commander`, `admin`, `mod_x1`, `mod_x2`).
- Giao nhận: `donHang[].giaoNhan {ngay, dong[{materialCode, materialName, unit, wbsCode, slDat, slNhan, donGia, thanhTien}], giaTri, nguoiNhan, nguoiGiao, ghiChu, tep[], boi, luc}` — thêm `site_supervisor`.
- ĐNTT của đơn: `paymentRequests` `nguon: 'cong_truong_mua'`, `supplyRequestId`, `soDNVT`, `soGK` (= số đơn `DH-…`), `loaiTTTP`, `status: 'cho_qlda'` → `cho_ceo` → `ceo_ok` → `paid` — quyền như mục 3.35 (bước `tttp_tbp`, `tttp_ceo`, nay áp dụng cả thầu phụ và tự mua).

### 3.37 Nội dung chuyển khoản chuẩn trên ĐNTT công trường (thêm ngày 13/11/2026)

- `paymentRequests.noiDungCK` (chuỗi) soạn sẵn khi lập ĐNTT thầu phụ / tự mua ở Scope thi công theo cấu trúc chuẩn
  `MÃ DỰ ÁN - ĐƠN VỊ - MÃ CP + loại (TU / TT DOT / TT QT / TT CL) + số chứng từ`; `supplierCode` ghi theo NCC khớp tên trong Danh mục NCC (nếu có).
- Không cần đổi rules ngoài việc cho phép 2 trường này khi `create` (theo mục 3.35).

### 3.38 Công trường tự mua không qua Mua hàng — ĐNTT chuyển thẳng Kế toán (thêm ngày 13/11/2026)

- Phiếu `supplyRequests` có `loaiDN == 'cong_truong_mua'` không hiện ở màn Đề nghị vật tư (Chuỗi cung ứng) và không vào Đề nghị mua hàng; theo dõi ở Scope thi công.
- ĐNTT của đơn đặt hàng tự mua (`nguon: 'cong_truong_mua'`, có `soGK`) tạo với `status: 'ceo_ok'` (NCC, đơn giá, điều khoản đã qua Trưởng BP + CEO ở ĐNVT), báo Kế toán lập phiếu chi.
  Thay phần "ĐNTT của đơn" ở mục 3.36: rules `create` cho phép `ceo_ok` khi `nguon == 'cong_truong_mua'` và `supplyRequestId` trỏ tới phiếu `status == 'approved'`; tổng `soTien` không vượt giá trị đơn (app kiểm tra).
- ĐNTT thầu phụ / đội (`nguon: 'thau_phu'`) vẫn duyệt Trưởng BP → CEO như mục 3.35.

### 3.39 Chỉ xoá phiếu khi chưa tạm ứng / thanh toán (thêm ngày 13/11/2026)

- App chặn xoá `subcontractRequests` / `supplyRequests` khi đã có `paymentRequests` (theo `subcontractRequestId` / `supplyRequestId`) còn hiệu lực:
  - đã chi (`status == 'paid'` hoặc `daHachToan`) → không xoá được;
  - đang chờ duyệt / chờ chi → phải huỷ ĐNTT trước.
- Đề xuất rules `delete` (cần đọc chéo, có thể dùng cờ): khi lập / huỷ ĐNTT, app có thể ghi đếm `soDNTT` lên phiếu gốc để rules chặn `delete` khi `resource.data.soDNTTConHieuLuc > 0`. Hiện app kiểm tra phía client.

### 3.40 Đề nghị cung ứng theo quy trình đề nghị thầu phụ (thêm ngày 13/11/2026)

- Lập ở Scope thi công (nút "Cung ứng"), lưu cùng collection `subcontractRequests` với `loai: 'cung_ung'`, số phiếu `DNCU-<dự án>-NNN`.
  Quy trình, trạng thái và quyền giống DNTP (mục 3.31–3.34): `cho_bao_gia` → `cho_qlda` (Trưởng BP, bước `dntp_qlda`) → `cho_ceo` (bước `dntp_ceo`) → `da_duyet` → `da_giao` | `tu_choi`.
- Khác nội dung bước cuối: "giao thầu" = **đặt hàng** (`giaoThau[]` là đơn đặt hàng theo NCC, `soGK = DHCU-…`);
  "nghiệm thu · quyết toán" = **giao nhận hàng hoá** (dùng lại `giaoThau[].quyetToan`: `dong[].klThucTe` = SL thực nhận, `nghiemThuBoi` = người nhận, `daiDienNT` = người giao NCC, `tep` = ảnh phiếu giao hàng).
- ĐNTT của đơn đặt hàng cung ứng: `paymentRequests` `nguon: 'thau_phu'`, `loaiTP: 'cung_ung'`, `subcontractRequestId`, `soDNTP`, `soGK` — duyệt Trưởng BP → CEO → Kế toán như mục 3.35. Rules cần cho phép thêm trường `loaiTP` khi `create`.
- Dòng "Cung ứng" trong form ĐNVT công trường bỏ (phiếu cũ có `laCungUng` vẫn hiển thị bình thường); không đổi rules.

### 3.41 Phân rã WBS công trường thành Vật tư · Nhân công · Đồ gia công · Giao khoán (thêm ngày 13/11/2026)

- Collection mới **`scopeLines`** (dòng phân rã đầu mục Scope thi công):
  `{projectCode, wbsId (projectBOQ), wbsCode, maBOQ, congViec, nhom: 'vat_tu' | 'nhan_cong' | 'gia_cong' | 'giao_khoan', ma (<maBOQ>-VT01 / -NC01 / -GC01 / -GK01), ten, dvt, khoiLuong, ghiChu, materialCode?, createdBy, createdByName, createdAt, suaBoi?, suaLuc?}`.
  - read: người đăng nhập; create / update / delete: `admin`, `mod_x1`, `mod_x2`, `project_lead`, `site_commander`.
  - App chặn sửa / xoá dòng đã có phiếu còn hiệu lực (kiểm tra phía client).
- Đề nghị lập theo dòng (nút "Đề nghị cung ứng" chọn 1 trong 3 nhóm, các dòng cùng nhóm, cùng dự án):
  - Vật tư, Đồ gia công → `supplyRequests` như ĐNVT công trường (mục 3.28–3.38), thêm `nhomCU: 'vat_tu' | 'gia_cong'`, `scopeLineIds[]`, `items[].scopeLineId`, `items[].maDong`; đồ gia công ghi `items[].laGiaCong: true`, mã tạm `GC-…`.
  - Nhân công (`loai: 'doi_nhom' | 'cong_nhat'`), Giao khoán (`loai: 'thau_phu'`) → `subcontractRequests` như DNTP (mục 3.31–3.35), thêm `nhomCU: 'nhan_cong' | 'giao_khoan'`, `scopeLineIds[]`, `items[].scopeLineId`, `items[].wbsId`, `items[].congViec`.
- Rules cần cho phép các trường mới trên khi `create`. Không đổi quy trình duyệt.

### 3.42 Phiếu thu chi đồng bộ khách hàng / NCC — dự án — hợp đồng (thêm ngày 13/11/2026)

- Phiếu thu ghi thêm `financeTransactions.khachCode` (mã khách hàng trong `customerProfiles`), `doiTac` là tên khách.
- Màn Quản lý Thu Chi đọc thêm `customerProfiles` (danh sách khách) và `projectConfigs.customerCode` — cần quyền read cho Kế toán (`accountant`, `accountant_staff`, `mod_x2`).
- Rules `create` của `financeTransactions` cho phép thêm trường `khachCode`.

### 3.43 Thực hiện hợp đồng thay bước Giao thầu / Đặt hàng (thêm ngày 13/11/2026)

- Đề nghị nhân công / giao khoán (`subcontractRequests`) và ĐNVT / gia công công trường tự mua (`supplyRequests`): sau khi CEO duyệt,
  người lập (`admin`, `mod_x1`, `mod_x2`, `project_lead`, `site_commander`) bấm "Thực hiện hợp đồng":
  - tạo `contracts` (loai `ncc`, `trangThai: 'nhap'`, `soHD` tự tạo `<stt>/<năm>/<HĐGK|HĐNC|HĐMB|HĐGC>/DRACO-<dự án>`, `loaiHDCT`, `nguonScope {collection, id, soPhieu, soDon}`, giá trị, đối tác, dự án);
  - ghi `giaoThau[].hopDong` / `donHang[].hopDong` = `{so, contractId, ten, hieuLuc: false, tep: []}`.
- Upload bản đã ký: `hopDong.hieuLuc = true`, `tep[]`, `ngayKy`, `kyBoi`, `kyLuc`; `contracts/{contractId}` → `trangThai: 'hieu_luc'`, `ngayKy`, `tepScope`, `kyBoi`.
  ⇒ Rules cần cho nhóm người lập trên được `create` contracts (chỉ loai `ncc` có `nguonScope`) và `update` 4 trường này.
- Đề nghị thanh toán (`paymentRequests`) theo đơn chỉ lập được khi hợp đồng có hiệu lực (app chặn); ghi thêm `soHopDong`, `hopDongId`.
  Đề xuất rules `create` paymentRequests có `soGK` kiểm tra hợp đồng `contracts/{hopDongId}.trangThai == 'hieu_luc'`.
- Xoá phiếu nguồn → hợp đồng liên quan chuyển `trangThai: 'huy'`.

### 3.44 Báo giá nhiều NCC trên ĐNVT / gia công công trường tự mua (thêm ngày 13/11/2026)

- `supplyRequests.baoGiaNCC[] {ten, sdt}` (NCC báo giá) và `items[].baoGia[] {nccTen, donGia}`; `items[].nccTen / nccSDT / donGia` là NCC được chọn.
- Chỉ thêm trường khi `create`, không đổi quy trình duyệt.

### 3.45 Nhập hàng loạt hồ sơ nhân viên từ Excel (thêm ngày 16/11/2026)

- Màn Hồ sơ nhân viên: tải mẫu Excel và nhập nhiều hồ sơ một lần (`writeBatch`, lô 400 doc) vào `hrEmployees`.
  - Hồ sơ mới: thêm trường `nhapTuExcel` (ISO time); trùng Mã NV: `update` các cột có giá trị + `capNhatTuExcel`.
- Rules hiện có cho `hrEmployees` (HCNS / admin được ghi) vẫn áp dụng; cần cho phép 2 trường mới `nhapTuExcel`, `capNhatTuExcel`.

### 3.46 Danh mục tổ chức HCNS — thư mục phòng ban, chức vụ (thêm ngày 17/11/2026)

- Doc mới `hrSettings/danhMuc` `{phongBan: [{id, ten, ma?, moTa?, thuTu}], chucVu: [{id, ten, phongBanId, viTri, moTa?, thuTu}], capNhatBoi, capNhatLuc}`.
  - Read: mọi user đã đăng nhập (form hồ sơ nhân viên, mẫu Excel đọc danh mục).
  - Write: `admin`, `hr_manager`, `office_admin` (người có tab `hr-catalog`).
- Khi lưu danh mục, app `setDoc(merge)` `hrSettings/chung.phongBan` = danh sách tên phòng ban — cùng nhóm quyền ghi trên.
- Đổi tên phòng ban / chức vụ, đổi vị trí hệ thống của chức vụ: app `writeBatch` cập nhật `hrEmployees.phongBan`, `chucVu`, `viTri` của các hồ sơ liên quan
  ⇒ rules `update` hrEmployees cho nhóm HCNS / admin cần cho phép 3 trường này (hiện đã có quyền ghi hồ sơ).
- `hrEmployees.viTri` ảnh hưởng phân quyền: đề xuất chỉ `admin`, `hr_manager` được đổi `viTri`.

### 3.47 Quản lý vị trí hệ thống — tạo, sửa, xoá (thêm ngày 17/11/2026)

- Doc mới `configs/viTriHeThong` `{them: VaiTro[], sua: {<mã>: {ten, tenViet, moTa, cap, tabs, quanLy, giaoQuyen, thuoc, mau}}, xoa: string[], capNhatBoi, capNhatLuc}`.
  - Rules hiện có của `configs/{configId}` (read: đã đăng nhập; write: `isAdmin()`) đã đủ — CEO mang vai trò cũ `admin` nên ghi được.
- Vị trí tạo thêm có mã `vt_…` và `vaiTroCu` chỉ nhận `member | mod_x1 | mod_x2 | mod_qc` (app chặn `admin`). Khi gán cho người dùng,
  `users.role / roles` vẫn theo vai trò cũ đó ⇒ rules hiện tại vẫn đúng, **không cần sửa**.
  - Đề xuất thêm (tuỳ admin): rules `users` update chặn ghi `roles` chứa `'admin'` trừ khi người ghi là admin — tránh ai đó tự gán.
- Vị trí có sẵn: không đổi được `vaiTroCu`; Admin, CEO không xoá được. Xoá vị trí có sẵn chỉ ẩn (khôi phục được).
- Bước phê duyệt của vị trí ghi vào `configs/phanQuyenDuyet.buoc[*].vaiTro` (merge) — cùng quyền ghi như ma trận phê duyệt.
- App chặn xoá vị trí còn tài khoản (`users.roles`), hồ sơ (`hrEmployees.viTri`) hoặc chức vụ (`hrSettings/danhMuc.chucVu[].viTri`) đang dùng.

### 3.48 Cơ cấu tổ chức nhiều tầng + phân quyền theo chức vụ (thêm ngày 17/11/2026)

- `hrSettings/danhMuc.phongBan[]` thêm trường `chaId` (bộ phận cha — Khối → Phòng → …). Không đổi quyền ghi (HCNS / admin như mục 3.46).
- Chức vụ vẫn gắn `viTri`; nhiều chức vụ có thể dùng chung một vị trí. "Tách quyền riêng" (Admin / CEO):
  - tạo vị trí `vt_…` trong `configs/viTriHeThong` (mục 3.47), sao chép bước duyệt vào `configs/phanQuyenDuyet`;
  - `hrSettings/danhMuc.chucVu[].viTri` = mã mới; `hrEmployees.viTri` của người giữ chức vụ = mã mới;
  - `users/{uid}.role / roles` của tài khoản liên kết: thay mã cũ bằng mã mới (vai trò cũ đi kèm theo nhóm quyền dữ liệu, không bao giờ `admin`).
  ⇒ Rules hiện tại đủ (admin ghi được `users`, `configs`); đề xuất giữ chặn ghi `roles` chứa `'admin'` bởi người không phải admin (mục 3.47).
- Vị trí có sẵn mới: `design_manager`, `design_staff`, `project_tech_manager`, `project_tech_staff`, `qs_manager`, `qs_staff`, `marketing_staff`,
  `production_team_lead` — vai trò cũ tương ứng `mod_x1` (trưởng BP) / `member` (nhân viên, tổ trưởng), không cần sửa rules.

### 3.49 Chức vụ = vị trí hệ thống (thêm ngày 17/11/2026)

- Mỗi chức vụ trong `hrSettings/danhMuc.chucVu[]` có `viTri` riêng (1-1). Thêm chức vụ ⇒ tạo vị trí trong `configs/viTriHeThong.them`;
  đổi tên chức vụ ⇒ đổi `tenViet` của vị trí; xoá chức vụ ⇒ xoá vị trí (vị trí có sẵn: thêm vào `xoa`) và gỡ khỏi `configs/phanQuyenDuyet`.
- Vì thêm / đổi tên / xoá chức vụ ghi `configs/*`, chỉ Admin / CEO làm được (rules `configs` hiện tại: `isAdmin()` — đủ, không cần sửa).
  HCNS (không phải admin) vẫn thêm / sửa / xoá bộ phận (`hrSettings/danhMuc`) như mục 3.46.
- Vị trí có sẵn mới cho cơ cấu DRACO (vai trò cũ `member`): `team_lead_gc2`, `team_lead_pu`, `team_lead_lrht`, `team_lead_dg`, `deputy_lead_dg`,
  `worker_l2`, `worker_l3`, `helper`, `laborer`. Không cần sửa rules.

### 3.50 BOQ — hàng bù / sửa lỗi (thêm ngày 17/11/2026)

- `projectBOQ` thêm 2 trường: `hangBu: boolean`, `lyDoBu: string`. Dòng hàng bù luôn có `unitPrice = 0` (không tính giá),
  chốt WBS bỏ qua đơn giá nhưng vẫn cần khối lượng + bộ phận.
- Ghi bởi cùng nhóm đang lập BOQ (QLDA / Chỉ huy trưởng / admin) — rules `projectBOQ` hiện tại đủ, nếu rules có whitelist trường thì thêm `hangBu`, `lyDoBu`.

### 3.51 Xoá cơ cấu mẫu DRACO — tạo cơ cấu thủ công (thêm ngày 17/11/2026)

- Bỏ cơ cấu mẫu DRACO và các vị trí DRACO thêm ở 3.48 / 3.49 (`design_*`, `project_tech_*`, `qs_*`, `marketing_staff`, `production_team_lead`,
  `team_lead_*`, `deputy_lead_dg`, `worker_l2/l3`, `helper`, `laborer`) khỏi mã nguồn. Danh mục tổ chức mặc định trống.
- Nút "Xoá toàn bộ cơ cấu" (Admin / CEO): `hrSettings/danhMuc` = {phongBan: [], chucVu: []}, `hrSettings/chung.phongBan` = [],
  `configs/viTriHeThong` = {them: [], sua: {}, xoa: []}, gỡ mã vị trí tạo thêm khỏi `configs/phanQuyenDuyet.buoc[*].vaiTro`.
  Hồ sơ nhân viên và tài khoản giữ nguyên. Rules hiện tại đủ (configs: admin; hrSettings: HCNS / admin).
- Chức vụ mới có thể gắn vị trí có sẵn của phần mềm (CEO, Kế toán trưởng… giữ quy trình duyệt mặc định) hoặc tạo vị trí riêng.

### 3.52 Cơ cấu phân quyền mặc định của app (thêm ngày 17/11/2026)

- `src/lib/coCauMacDinh.ts`: cơ cấu mặc định (19 bộ phận, 30 chức vụ, 24 vị trí tạo thêm + chỉnh 5 vị trí có sẵn, bước duyệt).
  Chỉ dùng khi chưa có `hrSettings/danhMuc` / `configs/viTriHeThong` / bước tương ứng trong `configs/phanQuyenDuyet` — không ghi gì vào Firestore khi đọc.
- Vị trí tạo thêm mặc định (`vt_…`) có vai trò cũ `member`. Tài khoản gán các vị trí này nhận `roles` = ['member', 'vt_…'] — rules hiện tại đủ.
- Nút "Khôi phục cơ cấu mặc định" (Admin / CEO) ghi lại 3 doc trên theo bản mặc định — rules `configs` (admin) và `hrSettings` (HCNS / admin) đủ.

### 3.53 Xoá tài khoản rồi tạo lại cùng email (thêm ngày 17/11/2026)

- Trình duyệt (Firebase client SDK) **không xoá được tài khoản đăng nhập Firebase Auth của người khác** — "Xoá tài khoản" chỉ xoá `users/{uid}`
  (vai trò, quyền) và gỡ liên kết hồ sơ. Tạo lại tài khoản mật khẩu cho email đó sẽ gặp `auth/email-already-in-use`.
- App xử lý: lưu vai trò đã chọn vào `configs/loiMoiNhanSu` (lời mời) + gửi email đặt lại mật khẩu (`sendPasswordResetEmail`).
  Người đó đặt mật khẩu mới, đăng nhập → `users/{uid}` tạo lại ở trạng thái chờ → lời mời tự áp vai trò. Rules hiện tại đủ.
- Muốn xoá hẳn tài khoản Auth (email dùng lại với mật khẩu tự đặt ngay): cần Cloud Function dùng Admin SDK (`admin.auth().deleteUser(uid)`),
  gọi khi admin xoá — yêu cầu gói Blaze. Có thể bổ sung khi cần; hoặc admin xoá thủ công ở Firebase Console → Authentication → Users.

### 3.54 Phiếu lên hàng (PKL) — Phòng Kế hoạch tạo phiếu, up ảnh, chỉnh sửa thông tin phiếu (thêm ngày 19/12/2026)

App đã cho Phòng Kế hoạch (`planning_manager`, `vt_truong_phong_ke_hoach`, `vt_nhan_vien_ke_hoach`)
tạo phiếu lên hàng, up ảnh phương tiện (`overallImages`) và chỉnh sửa thông tin phiếu (`vehicleInfo`,
`containerType`, `containerBrand`, `note`, `projectName`, `projectCodes`). Hai vị trí Phòng Kế hoạch
(`vt_truong_phong_ke_hoach`, `vt_nhan_vien_ke_hoach`) đã đổi vai trò cũ sang `mod_x1` (giống `planning_manager`)
nên rules hiện tại đã cho ghi `loading` sau khi gán lại vị trí cho tài khoản. Tài khoản còn giữ vai trò cũ
`member` (chưa lưu lại vị trí) cần thêm rule sau, hoặc admin gán lại vị trí cho tài khoản đó:

```
    function laKeHoach() {
      return isSignedIn() && (
        hasUserRole('planning_manager') || hasUserRole('vt_truong_phong_ke_hoach') ||
        hasUserRole('vt_nhan_vien_ke_hoach')
      );
    }
    match /loading/{listId} {
      allow create: if isPrivileged() || isDGLeader() || laKeHoach();
      allow update: if isPrivileged() || isDGLeader() || laKeHoach();
    }
```

## 4. Phân hệ Xưởng đối tác (tài khoản bên ngoài)

Tài khoản xưởng đối tác (vai trò mới `xuong_doi_tac`, vai trò cũ `member`) là **người ngoài công ty**.
App đã giới hạn giao diện (chỉ màn Đơn hàng xưởng đối tác, chỉ đơn của xưởng mình) và truy vấn đúng
phạm vi, nhưng **dữ liệu chỉ thật sự an toàn khi rules chặn ở máy chủ**. Admin cần thêm:

```
    function laDoiTac() {
      return isSignedIn() && hasUserRole('xuong_doi_tac') && !isAdmin();
    }
    function laNoiBo() {
      return isSignedIn() && !laDoiTac();
    }
    function xuongCuaToi(xuongId) {
      return request.auth.uid in get(/databases/$(database)/documents/xuongDoiTac/$(xuongId)).data.get('uids', []);
    }

    // Danh mục xưởng: nội bộ đọc hết; xưởng chỉ đọc xưởng có uid của mình (app truy vấn array-contains uids)
    match /xuongDoiTac/{id} {
      allow read: if laNoiBo() || (laDoiTac() && request.auth.uid in resource.data.get('uids', []));
      allow write: if laNoiBo() && (isAdmin() || isMod());
    }

    // Đơn xưởng: nội bộ đọc/ghi; xưởng chỉ đọc đơn đã gửi xưởng mình (guiXuong == true)
    // và chỉ được sửa các trường của phía xưởng (nhận / từ chối đơn, nhật ký).
    // Kết quả nhận hàng (nhanCK, bienBanNhan) chỉ bên mình ghi.
    match /donXuongDoiTac/{id} {
      allow read: if laNoiBo()
        || (laDoiTac() && resource.data.get('guiXuong', false) == true && xuongCuaToi(resource.data.xuongId));
      allow create: if laNoiBo();
      allow update: if laNoiBo()
        || (laDoiTac() && resource.data.get('guiXuong', false) == true && xuongCuaToi(resource.data.xuongId)
            && request.resource.data.xuongId == resource.data.xuongId
            && request.resource.data.diff(resource.data).affectedKeys()
                 .hasOnly(['trangThai', 'xuongNhan', 'lyDoTuChoi', 'nhatKy']));
      allow delete: if isAdmin();
    }

    // Thông tin ngân sách nội bộ khi duyệt đơn (vượt ngân sách BOQ) — xưởng không được đọc
    match /nhatKyNoiBo/{id} {
      allow read, create: if laNoiBo();
    }
```

Đồng thời **thêm `laNoiBo()` vào điều kiện đọc của các collection nội bộ** (projectBOQ, projectConfigs,
customerProfiles, purchaseOrders, financeTransactions, …) thay cho `isSignedIn()` — nếu không, tài khoản
xưởng vẫn đọc được giá bán, khách hàng, công nợ của DRACO bằng cách gọi thẳng Firestore. Xưởng cần đọc thêm:
`notifications` (thông báo gửi tới uid của mình), `users/{uid}` của chính mình, `configs` (ma trận phê duyệt),
và kho tệp kỹ thuật (bản vẽ đính kèm đơn — `engineeringStore`, khoá `draco-file:*`).

**Cấu kiện, đóng gói, lên hàng của xưởng.** Xưởng dùng chung màn Lệnh sản xuất / Đóng gói / Lên hàng / Quét QR,
chỉ với cấu kiện bên mình gán cho xưởng (`modules.xuongDoiTac.id`). Cần thêm:

```
    // Cấu kiện: xưởng đọc và cập nhật (in tem, đóng gói, lên hàng) cấu kiện gán cho xưởng mình,
    // không được đổi thẻ gán xưởng
    match /projectConfigs/{pc}/modules/{mid} {
      allow read: if laNoiBo()
        || (laDoiTac() && xuongCuaToi(resource.data.get('xuongDoiTac', {}).get('id', '_')));
      allow update: if laNoiBo()
        || (laDoiTac() && xuongCuaToi(resource.data.get('xuongDoiTac', {}).get('id', '_'))
            && request.resource.data.xuongDoiTac == resource.data.xuongDoiTac
            && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['instances', 'updatedAt', 'labelPrinted']));
    }
    // Cấu hình dự án: xưởng chỉ đọc (app cần mã / tên dự án); không đọc giá trị hợp đồng nếu tách ra sau
    match /projectConfigs/{pc} {
      allow read: if laNoiBo() || laDoiTac();
    }
    // Phiếu đóng gói / lên hàng: xưởng chỉ đọc-ghi phiếu gắn xưởng mình
    match /packing/{id} {
      allow read, update: if laNoiBo() || (laDoiTac() && xuongCuaToi(resource.data.get('xuongDoiTacId', '_')));
      allow create: if laNoiBo() || (laDoiTac() && xuongCuaToi(request.resource.data.get('xuongDoiTacId', '_')));
    }
    match /loading/{id} {
      allow read, update: if laNoiBo() || (laDoiTac() && xuongCuaToi(resource.data.get('xuongDoiTacId', '_')));
      allow create: if laNoiBo() || (laDoiTac() && xuongCuaToi(request.resource.data.get('xuongDoiTacId', '_')));
    }
```

Lưu ý: app đọc `projectConfigs/*/modules` theo từng dự án rồi lọc ở máy khách. Khi bật rule trên, truy vấn của
tài khoản xưởng phải thêm `where('xuongDoiTac.id', 'in', [xưởng của mình])` (Firestore từ chối truy vấn có thể trả
về tài liệu không được đọc). `loading_histories` (lịch sử quét lên hàng) cũng cần cho xưởng tạo / đọc bản ghi của phiếu mình.
