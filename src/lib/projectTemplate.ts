/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';

/**
 * Tạo file Excel mẫu cho chức năng Khởi Tạo Dự Án.
 *
 * Cấu trúc bám đúng bộ đọc trong ExcelImportScreen:
 * - Sheet "Kích Thước": dòng 1 là tiêu đề nhóm, dòng 2 là tiêu đề con (Rộng/Sâu/Cao),
 *   dữ liệu bắt đầu từ dòng 3.
 * - Sheet "Phụ Kiện": dòng 1 là tiêu đề nhóm, dòng 2 là tên từng phụ kiện,
 *   mỗi ô dữ liệu là số lượng phụ kiện đó dùng cho module tương ứng.
 * Không đổi tên hai cột "Cụm" và "Module" — bộ đọc dò theo đúng chữ này.
 */

const HD_SHEET = 'Hướng Dẫn';
const DIM_SHEET = 'Kích Thước';
const ACC_SHEET = 'Phụ Kiện';
const CHK_SHEET = 'Check List Cấu Kiện';

function taoSheetHuongDan(): XLSX.WorkSheet {
  const rows = [
    ['FORM MẪU CHECK LIST CẤU KIỆN CHÍNH — EASYSYSTEM'],
    [],
    ['Cách dùng'],
    ['1', 'Điền dữ liệu vào 2 sheet "Kích Thước" và "Phụ Kiện". Giữ nguyên tên sheet và tên cột.'],
    ['2', 'Xoá các dòng ví dụ màu xám trước khi nhập dữ liệu thật.'],
    ['3', 'Vào Dữ Liệu Dự Án → Khởi Tạo Dự Án, chọn khách hàng rồi tải file này lên.'],
    [],
    ['Sheet "Kích Thước" — bắt buộc'],
    ['Cột "Cụm"', 'Khu vực lắp đặt. VD: Bếp, Phòng ngủ 1, Chi tiết hỗ trợ.'],
    ['Cột "Module"', 'Mã hiệu cấu kiện, không trùng nhau. VD: BEP-T01.'],
    ['Cột "Tổng số lượng"', 'Số lượng cấu kiện cần sản xuất.'],
    ['Cột "Kích thước tổng"', 'Kích thước thiết kế, đơn vị mm, gồm ba giá trị chiều ngang, chiều sâu và chiều đứng.'],
    ['Cột "Kích thước đóng gói"', 'Kích thước bao ngoài khi đóng kiện, đơn vị mm. Bỏ trống nếu chưa có.'],
    ['Cột "Vật tư"', 'Loại ván, chất liệu bề mặt.'],
    [],
    ['Sheet "Phụ Kiện" — không bắt buộc'],
    ['Hai cột đầu', 'Điền giống sheet Kích Thước để hệ thống ghép đúng cấu kiện.'],
    ['Nhóm cột phụ kiện', 'Dòng 2 là tên từng loại. Ô dữ liệu điền SỐ LƯỢNG dùng cho cấu kiện đó.'],
    ['', 'Thêm cột mới nếu cần thêm loại phụ kiện. Để trống hoặc điền 0 nếu không dùng.'],
    ['Cột cuối', 'Cột này đánh dấu hết vùng phụ kiện. Giữ lại, đừng xoá.'],
    [],
    ['Lưu ý'],
    ['', 'Mã cấu kiện là khoá ghép giữa 2 sheet — phải viết giống hệt nhau.'],
    ['', 'Kích thước điền số, không kèm đơn vị. Hệ thống mặc định là mm.'],
    ['', 'Mã dự án sẽ tự sinh theo Mã khách hàng + Tên dự án viết tắt khi khởi tạo.'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 22 }, { wch: 88 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 1 } }];
  return ws;
}

function taoSheetKichThuoc(): XLSX.WorkSheet {
  const header = ['Cụm', 'Module', 'Tổng số lượng', 'Kích thước tổng', '', '', 'Kích thước đóng gói', '', '', 'Vật tư'];
  const sub = ['', '', '', 'Rộng', 'Sâu', 'Cao', 'Rộng', 'Sâu', 'Cao', ''];

  const viDu = [
    ['Bếp', 'BEP-T01', 2, 900, 560, 720, 950, 600, 760, 'MDF chống ẩm phủ Melamine'],
    ['Bếp', 'BEP-T02', 3, 600, 560, 720, 650, 600, 760, 'MDF chống ẩm phủ Melamine'],
    ['Bếp', 'BEP-C01', 6, 397, 18, 720, 420, 40, 740, 'MDF phủ Acrylic'],
    ['Phòng ngủ 1', 'PN-T01', 2, 1000, 600, 2400, 1050, 640, 2440, 'MDF chống ẩm phủ Melamine'],
    ['Chi tiết hỗ trợ', 'CTHT-01', 2, 2400, 18, 600, 2450, 40, 620, 'Tấm hoàn thiện phủ Laminate'],
  ];

  const ws = XLSX.utils.aoa_to_sheet([header, sub, ...viDu]);
  ws['!cols'] = [
    { wch: 18 }, { wch: 16 }, { wch: 14 },
    { wch: 9 }, { wch: 9 }, { wch: 9 },
    { wch: 9 }, { wch: 9 }, { wch: 9 },
    { wch: 32 },
  ];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } },
    { s: { r: 0, c: 3 }, e: { r: 0, c: 5 } },
    { s: { r: 0, c: 6 }, e: { r: 0, c: 8 } },
    { s: { r: 0, c: 9 }, e: { r: 1, c: 9 } },
  ];
  return ws;
}

function taoSheetPhuKien(): XLSX.WorkSheet {
  const header = ['Cụm', 'Module', 'Phụ kiện, vật tư phụ', '', '', '', 'Ghi chú'];
  const sub = ['', '', 'Bản lề giảm chấn', 'Ray trượt âm 450mm', 'Tay nắm âm', 'Chân tủ nhựa', ''];

  const viDu = [
    ['Bếp', 'BEP-T01', 4, 2, 1, 4, ''],
    ['Bếp', 'BEP-T02', 6, 3, 1, 4, ''],
    ['Bếp', 'BEP-C01', 2, 0, 1, 0, ''],
    ['Phòng ngủ 1', 'PN-T01', 8, 0, 2, 4, ''],
  ];

  const ws = XLSX.utils.aoa_to_sheet([header, sub, ...viDu]);
  ws['!cols'] = [
    { wch: 18 }, { wch: 16 },
    { wch: 20 }, { wch: 20 }, { wch: 16 }, { wch: 16 },
    { wch: 24 },
  ];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 0, c: 5 } },
    { s: { r: 0, c: 6 }, e: { r: 1, c: 6 } },
  ];
  return ws;
}


function taoSheetCheckList(): XLSX.WorkSheet {
  // Bộ đọc lấy sheet đầu tiên của file và đọc theo THỨ TỰ CỘT CỐ ĐỊNH:
  // Dài(0) · Rộng(1) · Dày(2) · Số lượng(3) · Vật liệu(4) · Tên cấu kiện(5)
  // Dòng tiêu đề tự bị bỏ qua vì 4 cột đầu không phải số.
  const header = ['Dài (mm)', 'Rộng (mm)', 'Dày (mm)', 'Số lượng', 'Vật liệu', 'Tên cấu kiện'];

  const viDu = [
    [720, 397, 18, 6, 'MDF phủ Acrylic', 'Cánh tủ bếp dưới'],
    [900, 447, 18, 4, 'MDF phủ Acrylic', 'Cánh tủ bếp trên'],
    [140, 596, 18, 5, 'MDF phủ Melamine', 'Mặt hộc kéo'],
    [500, 560, 18, 8, 'MDF chống ẩm', 'Đợt di động'],
    [2380, 497, 18, 4, 'MDF phủ Laminate', 'Cánh tủ áo'],
  ];

  const ws = XLSX.utils.aoa_to_sheet([header, ...viDu]);
  ws['!cols'] = [{ wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 26 }, { wch: 30 }];
  return ws;
}

/** Form mẫu số 1 — Check list cấu kiện chính (Kích thước + Phụ kiện). */
export function taiFormMauBOM(): void {
  const wb = XLSX.utils.book_new();
  // Sheet dữ liệu phải đứng trước: bộ đọc quét sheet theo thứ tự và lấy sheet khớp đầu tiên
  XLSX.utils.book_append_sheet(wb, taoSheetKichThuoc(), DIM_SHEET);
  XLSX.utils.book_append_sheet(wb, taoSheetPhuKien(), ACC_SHEET);
  XLSX.utils.book_append_sheet(wb, taoSheetHuongDan(), HD_SHEET);

  const ngay = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Form-mau-1-Check-list-cau-kien-chinh-${ngay}.xlsx`);
}

/**
 * Form mẫu số 2 — Check list cấu kiện.
 * Phải là file riêng: bộ đọc chỉ lấy sheet ĐẦU TIÊN của file,
 * nên không thể gộp chung vào file BOM.
 */
export function taiFormMauCheckList(): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, taoSheetCheckList(), CHK_SHEET);

  const hd = XLSX.utils.aoa_to_sheet([
    ['FORM MẪU CHECK LIST CẤU KIỆN — EASYSYSTEM'],
    [],
    ['Thứ tự cột cố định', 'Dài · Rộng · Dày · Số lượng · Vật liệu · Tên cấu kiện.'],
    ['', 'Không đổi thứ tự, không chèn thêm cột vào giữa.'],
    ['Tên cấu kiện', 'Hệ thống tự phân loại theo tên: Cánh, Mặt HK, Đợt di động…'],
    ['Dòng bị bỏ qua', 'Dòng tiêu đề, dòng thiếu số hoặc thiếu tên đều tự động bỏ qua.'],
    [],
    ['Lưu ý', 'Giữ sheet "Check List Cấu Kiện" ở vị trí đầu tiên của file.'],
    ['', 'Nộp file này ở ô "Check list cấu kiện" khi khởi tạo dự án.'],
  ]);
  hd['!cols'] = [{ wch: 22 }, { wch: 76 }];
  XLSX.utils.book_append_sheet(wb, hd, 'Hướng Dẫn');

  const ngay = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Form-mau-2-Check-list-cau-kien-${ngay}.xlsx`);
}


/**
 * Form mẫu số 3 — Excel cấu kiện mới (chức năng 3).
 * Bộ đọc ánh xạ theo VỊ TRÍ CỘT TUYỆT ĐỐI, mỗi dòng phải có tối thiểu 13 cột:
 *   C(index 2) = Dài · D(3) = Rộng · G(6) = Dày · I(8) = Vật liệu · M(12) = Tên cấu kiện
 * Các cột còn lại để trống, không được xoá, vì xoá sẽ làm lệch vị trí.
 * Số lượng không nhập: hệ thống tự cộng dồn mỗi dòng trùng tên và trùng kích thước.
 */
export function taiFormMauCauKienMoi(): void {
  const wb = XLSX.utils.book_new();

  const header = [
    'A (bỏ trống)', 'B (bỏ trống)', 'C — Dài (mm)', 'D — Rộng (mm)',
    'E (bỏ trống)', 'F (bỏ trống)', 'G — Dày (mm)', 'H (bỏ trống)',
    'I — Vật liệu', 'J (bỏ trống)', 'K (bỏ trống)', 'L (bỏ trống)',
    'M — Tên cấu kiện',
  ];

  // Mỗi dòng là MỘT tấm. Hai dòng đầu trùng tên và kích thước nên sẽ gộp thành số lượng 2.
  const viDu = [
    ['', '', 720, 397, '', '', 18, '', 'MDF phủ Acrylic', '', '', '', 'Cánh tủ bếp dưới'],
    ['', '', 720, 397, '', '', 18, '', 'MDF phủ Acrylic', '', '', '', 'Cánh tủ bếp dưới'],
    ['', '', 900, 447, '', '', 18, '', 'MDF phủ Acrylic', '', '', '', 'Cánh tủ bếp trên'],
    ['', '', 140, 596, '', '', 18, '', 'MDF phủ Melamine', '', '', '', 'Mặt hộc kéo'],
    ['', '', 500, 560, '', '', 18, '', 'MDF chống ẩm', '', '', '', 'Đợt di động'],
  ];

  const ws = XLSX.utils.aoa_to_sheet([header, ...viDu]);
  ws['!cols'] = [
    { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 15 },
    { wch: 13 }, { wch: 13 }, { wch: 14 }, { wch: 13 },
    { wch: 22 }, { wch: 13 }, { wch: 13 }, { wch: 13 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Cấu Kiện Mới');

  const hd = XLSX.utils.aoa_to_sheet([
    ['FORM MẪU CẤU KIỆN MỚI — EASYSYSTEM'],
    [],
    ['Vị trí cột cố định', 'C = Dài · D = Rộng · G = Dày · I = Vật liệu · M = Tên cấu kiện.'],
    ['', 'Các cột A, B, E, F, H, J, K, L để trống nhưng KHÔNG được xoá.'],
    ['', 'Xoá cột sẽ làm lệch vị trí và hệ thống đọc sai dữ liệu.'],
    ['Số lượng', 'Không có cột số lượng. Mỗi dòng là một tấm.'],
    ['', 'Dòng trùng tên và trùng cả ba kích thước sẽ tự cộng dồn thành số lượng.'],
    ['Dòng bị bỏ qua', 'Dòng tiêu đề, dòng thiếu số, thiếu tên, hoặc là tấm khung đều tự bỏ qua.'],
    [],
    ['Lưu ý', 'Giữ sheet "Cấu Kiện Mới" ở vị trí đầu tiên của file.'],
    ['', 'Chọn dự án gốc cần cập nhật trước khi nộp file này.'],
  ]);
  hd['!cols'] = [{ wch: 20 }, { wch: 78 }];
  XLSX.utils.book_append_sheet(wb, hd, 'Hướng Dẫn');

  const ngay = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Form-mau-3-Cau-kien-moi-${ngay}.xlsx`);
}


/**
 * Cột chuẩn của BOM vật tư. Dùng chung cho cả bộ sinh form mẫu và bộ đọc file,
 * để form và parser không bao giờ lệch nhau.
 * Bốn cột đầu là khoá liên kết sang Xuất nhập tồn và các phân hệ khác.
 */
export const COT_BOM_VAT_TU = [
  'Mã khách hàng',
  'Mã dự án',
  'Mã nhóm sản phẩm',
  'Mã sản phẩm',
  'Tên sản phẩm',
  'Mã vật tư',
  'Tên vật tư',
  'Chủng loại vật tư',
  'ĐVT',
  'Định mức',
  'Mã thương hiệu',
  'Tên thương hiệu',
  'Ghi chú',
] as const;

/** Form mẫu số 4 — BOM vật tư. */
export function taiFormMauBOMVatTu(): void {
  const wb = XLSX.utils.book_new();

  const viDu = [
    ['NTHG', 'NTHG_BTTD', 'BEP', 'BEP-T01', 'Tủ bếp dưới góc L', 'VT-001', 'Ván MDF chống ẩm 18mm', 'Ván', 'Tấm', 1.8, '250SH', 'AN CUONG', ''],
    ['NTHG', 'NTHG_BTTD', 'BEP', 'BEP-T01', 'Tủ bếp dưới góc L', 'VT-003', 'Bản lề giảm chấn Blum', 'Phụ kiện', 'Cái', 4, '71B3550', 'BLUM', ''],
    ['NTHG', 'NTHG_BTTD', 'BEP', 'BEP-T01', 'Tủ bếp dưới góc L', 'VT-005', 'Chỉ nhựa PVC 1mm', 'Chỉ', 'Mét', 6.4, '', '', ''],
    ['NTHG', 'NTHG_BTTD', 'BEP', 'BEP-C01', 'Cánh tủ bếp dưới', 'VT-001', 'Ván MDF chống ẩm 18mm', 'Ván', 'Tấm', 0.3, '250SH', 'AN CUONG', ''],
    ['NTHG', 'NTHG_BTTD', 'BEP', 'BEP-C01', 'Cánh tủ bếp dưới', 'VT-002', 'Sơn lót PU trắng', 'Sơn', 'Lít', 0.25, '', '', 'Sơn 2 mặt'],
    ['NTHG', 'NTHG_BTTD', 'PN1', 'PN-T01', 'Tủ áo phòng ngủ 1', 'VT-001', 'Ván MDF chống ẩm 18mm', 'Ván', 'Tấm', 3.2, '250SH', 'AN CUONG', ''],
    ['NTHG', 'NTHG_BTTD', 'PN1', 'PN-T01', 'Tủ áo phòng ngủ 1', 'VT-004', 'Ray trượt âm 450mm', 'Phụ kiện', 'Bộ', 2, '433.03.022', 'HAFELE', ''],
  ];

  const ws = XLSX.utils.aoa_to_sheet([[...COT_BOM_VAT_TU], ...viDu]);
  ws['!cols'] = [
    { wch: 15 }, { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 26 },
    { wch: 12 }, { wch: 28 }, { wch: 18 }, { wch: 8 }, { wch: 11 }, { wch: 16 }, { wch: 18 }, { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'BOM Vật Tư');

  const hd = XLSX.utils.aoa_to_sheet([
    ['FORM MẪU BOM VẬT TƯ — EASYSYSTEM'],
    [],
    ['Bốn cột khoá liên kết — bắt buộc điền đúng'],
    ['Mã khách hàng', 'Lấy từ Quản Lý Kinh Doanh → Dữ Liệu Khách Hàng. VD: NTHG.'],
    ['Mã dự án', 'Ghép từ Mã khách hàng + Tên dự án viết tắt. VD: NTHG_BTTD.'],
    ['Mã nhóm sản phẩm', 'Mã cụm khu vực. VD: BEP, PN1, WC2.'],
    ['Mã sản phẩm', 'Mã module, phải trùng với mã trong Check list cấu kiện chính.'],
    [],
    ['Các cột vật tư'],
    ['Mã vật tư', 'Phải trùng mã trong Quản Trị Hệ Thống → Danh Mục Vật Tư. VD: VT-001.'],
    ['Tên vật tư', 'Điền để đối chiếu. Hệ thống lấy tên chuẩn theo Mã vật tư.'],
    ['Chủng loại vật tư', 'Ván, Sơn, Phụ kiện, Chỉ, Keo…'],
    ['ĐVT', 'Đơn vị tính, phải khớp đơn vị trong Danh Mục Vật Tư.'],
    ['Định mức', 'Lượng vật tư cho MỘT sản phẩm. Chấp nhận số lẻ, VD 1.8 tấm.'],
    ['Mã thương hiệu', 'Mã hàng / mã màu của hãng, cũng là mã vật liệu trên báo giá NCC. VD: 250SH. Mã đi theo vật tư tới đề nghị vật tư, mua hàng, đơn đặt hàng.'],
    ['Tên thương hiệu', 'Thương hiệu / hãng của vật tư. VD: AN CUONG, BLUM, HAFELE.'],
    [],
    ['Vì sao phải đồng nhất mã'],
    ['', 'Bốn cột khoá cho phép Xuất nhập tồn tính đúng nhu cầu vật tư theo từng dự án.'],
    ['', 'Sai mã sẽ làm lệch số liệu tồn kho và đề nghị mua hàng.'],
    ['', 'Dòng có Mã vật tư không tồn tại trong Danh Mục Vật Tư sẽ bị báo lỗi khi nhập.'],
    [],
    ['Lưu ý', 'Giữ hàng tiêu đề. Hệ thống dò theo tên cột nên thêm cột hay đổi thứ tự vẫn đọc được.'],
    ['Ghi đè', 'Nhập lại BOM cho dự án đã có BOM (kể cả BOM tạm) sẽ GHI ĐÈ BOM cũ; các mã vượt BOM cũ được báo "cần đặt hàng thêm" cho mua hàng.'],
  ]);
  hd['!cols'] = [{ wch: 20 }, { wch: 82 }];
  XLSX.utils.book_append_sheet(wb, hd, 'Hướng Dẫn');

  const ngay = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Form-mau-4-BOM-vat-tu-${ngay}.xlsx`);
}
