# Custom Instructions

- Luôn giao tiếp với người dùng bằng tiếng Việt.
- Ưu tiên sự ngắn gọn, tập trung vào kết quả công việc.

## Design Guidelines (Flat Dashboard Style)
- **Color Palette**: Use a clean, professional palette (e.g., Indigo/Slate for primary, Emerald for success). Tuyệt đối không dùng mã màu lẻ kết thúc bằng 50 mang tính chất lai như `slate-150`, `slate-250`, `slate-450`... Phải sử dụng phân cấp chuẩn của Tailwind CSS (ví dụ `slate-100`, `slate-200`, `slate-300`, ...).
- **Color Shades**: Tuyệt đối KHÔNG dùng shade `-50` (ví dụ `bg-slate-50`, `text-emerald-50`). Luôn dùng từ `-100` trở lên. Ví dụ: `bg-slate-50` → `bg-slate-100`, `bg-emerald-50` → `bg-emerald-100`. Không dùng shade lẻ `-150`, `-250`, `-350`, `-450`... chỉ dùng số chẵn: 100, 200, 300, 400, 500, 600, 700, 800, 900.
- **No Dark Mode**: Tuyệt đối KHÔNG dùng `dark:` prefix. Toàn bộ app chỉ có giao diện sáng (light mode). Bỏ mọi class `dark:bg-*`, `dark:text-*`, `dark:border-*`, `dark:hover:*`, `dark:shadow-*`...
- **Typography**: Use standard web fonts (Inter for body, Outfit/Space Grotesk for headings).
- **Layout**: Flat cards with subtle borders (`border-gray-100`), no heavy shadows, consistent padding (standard `p-4` or `p-6`).
- **Icons**: Lucide-React consistently.
- **Controls**: Tất cả các khung, nút, nhãn (label) và phần tử giao diện đều dùng bo góc tối thiểu là `rounded-lg` (rounded border nhỏ nhất là `lg`, tuyệt đối không dùng `rounded-sm` hay `rounded-md`).
- **PC optimization**: Ensure readable font sizes (14px-16px for body) and clean spacing on wider screens.

## QC Inspection & Storage Rules
- **Lưu trữ dữ liệu QC**: Tất cả các thông tin kiểm định QC (như trạng thái kiểm định, ghi chú, ảnh chụp, người kiểm, ngày kiểm, tiêu chí đạt/lỗi) phải được lưu trực tiếp vào từng instance cụ thể thuộc mảng `instances` của module, tuyệt đối không lưu hoặc ghi đè trực tiếp lên các trường thuộc tính QC ở cấp độ module (root module level) khi module có instances.
- **Không dùng tương thích ngược**: Tuyệt đối không sử dụng cơ chế fallback (tương thích ngược) về cấp độ module khi hiển thị thông tin QC ở trang chi tiết. Toàn bộ thông tin QC phải được truy xuất trực tiếp và hiển thị theo từng instance cụ thể.

## Item Classification Rules (Packing & Loading)
- **Phân loại kiện CHỈ dùng subType**: Kiện Module = `kienModule`, Kiện CTHT = `kienCTHT`, Kiện Phụ kiện = `kienPhuKien`.
- **Tuyệt đối KHÔNG** dùng tên kiện (name pattern như `'Kiện CTHT'`, `'FINISHED PANEL'`), cluster (`'Chi tiết hỗ trợ'`), hay bất kỳ tiêu chí nào khác khi lọc, lưu, hoặc đếm kiện theo loại.
- Helper functions (`isCthtItem`, `isPhuKienItem`, `isCthtKien`) **PHẢI** check `subType` field, không được check name hay cluster.
- **Applies to**: PackingScreen, LoadingExcelEditorModal, LoadingScreen, PKLDetailScreen, PackingExcelEditorModal — mọi nơi phân loại kiện theo loại.

## Security Rules
- **Không được update rules firestore**: Tuyệt đối không sửa đổi file `firestore.rules`. Mọi thay đổi quyền truy cập Firestore phải được thực hiện thủ công bởi admin.

## Cửa sổ / màn hình mở mới
- Cửa sổ lớn (chi tiết phiếu, form lập, bảng): **tràn màn hình** — panel dùng `w-full ... cua-so-lon`, không đặt `max-w-*`; chiều cao tối đa `max-h-[calc(100dvh-2rem)]` (hoặc `max-h-full` trong lớp phủ có padding). Chỉ hộp thoại nhỏ (xác nhận, đăng nhập, form vài ô) mới giữ `max-w-sm/md/lg/xl`.
- Màn hình chính không giới hạn bề rộng (`max-w-* mx-auto`), dùng `w-full`.

## Phân hệ Xưởng đối tác
- Nghiệp vụ ở `src/lib/xuongDoiTac.ts`, màn ở `src/screens/PartnerOrderScreen.tsx` (tab `partner-orders`, `partner-factories`).
- Tài khoản xưởng: vai trò `xuong_doi_tac`, gắn vào xưởng ở `xuongDoiTac.taiKhoan` / `uids`. Hook `useDonXuong` / `useXuongDoiTac` tự truy vấn đúng phạm vi cho tài khoản xưởng (khớp rules đề xuất ở `docs/de-xuat-firestore-rules.md` mục 4) — màn mới cho xưởng phải dùng các hook này, không đọc cả collection.
- Thông tin nội bộ (ngân sách, giá bán) không ghi vào đơn sau khi gửi xưởng.
- Không quản lý công đoạn của xưởng. Cấu kiện (module dự án) do bên mình quản lý, gắn thẻ `xuongDoiTac {id, ten, donId, soDon, dongId}` bằng `ganCauKien`; xưởng dùng chính các màn Lệnh sản xuất, Đóng gói, Lên hàng, Quét QR. App lọc `projectEntries` qua `locCauKienXuong(…, usePhamViXuong())`, phiếu đóng gói / lên hàng qua `trongPhamViXuong` (phiếu tạo bởi xưởng gắn `xuongDoiTacId`).
- Tiến độ / nghiệm thu / công nợ đơn tính từ trạng thái từng cấu kiện (`cauKienDon`, `thongKeDong`, `tienDo`, `congNo`): đóng gói = `packStatus` done, lên hàng = `loadInfo`, nhận = `don.nhanCK["moduleId|instanceIndex"]` ghi bằng `nhanHangCK`. Không thêm trường tiến độ nhập tay.
- Quản lý sản xuất xưởng đối tác (tab `partner-production`, menu đứng sau Đơn hàng xưởng đối tác; hồ sơ kỹ thuật theo phần của đơn ở `don.hoSoKT` qua `components/HoSoKyThuatXDT.tsx`) dùng chính `ManagementScreen` với `cheDo='xuongDoiTac'` và chỉ cấu kiện `laCKDoiTac` (App `ckXuongDoiTac`) — giữ mọi chức năng như xưởng mình. Cấu kiện xưởng đối tác bỏ QC công đoạn: chỉ QC `finish` + `pack` (`congDoanQCCua` / `apDungCongDoan` trong types.ts). Mọi chỗ liệt kê / kiểm tra / pass bù 4 công đoạn phải lọc qua `apDungCongDoan`.
- BOQ trong Quản lý kỹ thuật chỉ gồm đầu mục phân bổ Nhà máy (`hienBOQNhaMay`, lib/boqNhaMayKT.ts). Mỗi lần chốt WBS `chupBOQKhiChotWBS` chụp bản BOQ Nhà máy (`projectConfigs.boqNhaMay`, lịch sử `boqNhaMayLS`), đổi thì ghi `boqThayDoi` + báo technical_manager/technical_staff; Kỹ thuật xác nhận ở `project.boq.daXemThayDoi` (kho engineering). Cảnh báo gộp từ bản đã xác nhận qua `thayDoiCanXuLy`.
- Năm tài chính (`lib/namTaiChinh.ts`, `configs/namTaiChinh.ds[năm]`): số dư tiền đầu kỳ theo TAI_KHOAN_TIEN nhập tay, "Tạo năm tiếp nối" = năm lớn nhất + 1 và chép thuế suất / tỷ lệ KH&CN sang `thueTNDN_<năm>`. Số dư cuối năm trước chỉ là gợi ý, không tự ghi. Ghi `ds` luôn gửi cả map (mock setDoc merge không gộp sâu).
- Excel đơn đặt xưởng đối tác (`lib/xuatDonXuong.ts`): form mẫu / xuất đơn / nhập lại. Nhập khớp theo cột `Mã WBS`, chỉ đọc `SL đặt`, `Đơn giá đặt`, `Ghi chú` — đổi tên tiêu đề cột thì phải sửa `docFileDon`.

## Module Quản lý tài chính (đã ráp vào menu Quản Lý Tài Chính)
- Menu: `finance-transactions` Sổ thu chi · `finance-receipts` Thu theo HĐ · `finance-payments` Chi theo HĐ (thay Công nợ; tab cũ `debts` mở màn này, quyền `debts` tự mở các màn mới ở `phanQuyen`) · `finance-loans` Khoản vay · `cash-flow` Dòng tiền · `financial-report` Báo cáo tài chính. Màn app bọc qua `taiChinh/ManTaiChinhApp.tsx` (năm tài chính chung lưu localStorage `draco-tc-nam`).
- Code ở `src/taiChinh/`, bố cục theo file "DRACO - Finance Management 2027": Sổ thu chi (dùng lại `FinanceTransactionScreen`, giữ đọc ảnh chuyển khoản), Thu / Chi theo hợp đồng (thay màn Công nợ khi ráp), Khoản vay, Dòng tiền (tháng thực tế + 48 tuần W1–W4), Danh mục.
- Cây khoản mục quản trị `taiChinh/khoanMucQT.ts`: giữ mã DT/CP hiện có, mỗi mã gắn một dòng của cây (mã chi chưa có dòng → dòng riêng 2.8.x). Báo cáo thuế KQKD 01–60 không đổi.
- Dữ liệu thêm: `contracts.duTruTuan / duTruMoc / khoanMucTC`, `financeTransactions.soHoaDon / khoanVayId`, `configs/khoanVay`, `configs/duTruDongTien`. Ghi map trong configs luôn gửi cả map (mock setDoc merge không gộp sâu).

## Hiệu năng tải app
- Màn hình trong `App.tsx` nạp bằng `React.lazy` (mỗi màn một gói JS, khung chờ `KhungChoMan`). Màn mới cũng khai báo lazy; không import tĩnh màn hình (`screens/*`) từ App hay từ component luôn hiển thị (VD `TroLyQuyTrinh`), nếu không cả màn và thư viện nặng (xlsx, docx, three) bị kéo vào gói khởi động.
- Firestore dùng `experimentalAutoDetectLongPolling` (lib/firebase.ts) — không ép long-polling.
- Bộ nhớ đệm cấu kiện dự án ở IndexedDB (`lib/boNhoDemDuAn.ts`, hạn 7 ngày): mở app hiện ngay bản đệm rồi tải mới ở nền. Không lưu dữ liệu lớn vào localStorage (giới hạn ~5 MB).
- Danh mục vật tư cho Quản lý kỹ thuật (3 kho `KHO_VAT_TU`) chỉ nạp khi mở tab `engineering` lần đầu; màn Kỹ thuật chờ đủ 3 kho mới dựng.
- Không mở listener / truy vấn cả collection cho state không dùng tới; chạy `npx tsc --noEmit --noUnusedLocals -p .` phải sạch.

## Phím ESC và nút Quay lại
- Dùng chung ở `lib/thoatVaLui.ts`, gắn một lần trong App (`ganPhimEsc`, nút `data-nut-lui-chung` trên header). ESC: đóng cửa sổ trên cùng (lớp phủ `fixed` toàn màn hình) → đang gõ thì thôi gõ → quay lại màn trước.
- Cửa sổ mới: nút đóng nên gắn `data-dong` (hoặc dùng icon `X` / nhãn "Đóng", "Hủy"). Nút lùi trong màn nên gắn `data-nut-lui` (hoặc icon `ArrowLeft` / chữ "Quay lại").
- Component tự xử lý ESC (đóng gợi ý, huỷ sửa ô, đóng menu) phải gọi `e.preventDefault()` khi đã xử lý, để ESC không đi tiếp.
- Đổi tab thêm một bước lịch sử (`dayUrl`); ghi URL không thêm bước dùng `thayUrl` — không gọi `history.replaceState({}, …)` (làm mất số bước lịch sử).
