/**
 * Bản demo (build vite.preview.config.ts đặt VITE_BAN_DEMO = '1').
 * Tạm thời cho duyệt / xác nhận không bắt buộc upload file, ảnh (hợp đồng đã ký, biên bản nghiệm thu,
 * phiếu giao nhận, hồ sơ thanh toán) để chạy thử quy trình nhanh. Bản thật vẫn bắt buộc.
 */
export const laBanDemo = () => (import.meta as any).env?.VITE_BAN_DEMO === '1';
/** Bắt buộc đính kèm file / ảnh? (bản demo: không) */
export const batBuocTep = () => !laBanDemo();
export const GHI_CHU_DEMO_TEP = 'Bản demo: không bắt buộc upload file / ảnh.';

/**
 * Hồ sơ chứng từ của ĐỀ NGHỊ THANH TOÁN (NCC và thầu phụ / giao khoán): TẠM THỜI KHÔNG BẮT BUỘC.
 * Vẫn upload được và vẫn hiện mục nào theo quy định cần có; khi chốt lại quy định, đổi về true.
 */
export const BAT_BUOC_HO_SO_DNTT = false;
export const batBuocHoSoDNTT = () => BAT_BUOC_HO_SO_DNTT && batBuocTep();
