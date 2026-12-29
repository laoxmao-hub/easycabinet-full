/** Đường dẫn ảnh minh hoạ của một bước hướng dẫn quy trình: ảnh nhúng (bản demo) hoặc file trong public/quy-trinh */
import ANH_NHUNG from './anhQuyTrinhNhung';

const BASE = (import.meta as any).env?.BASE_URL ?? '/';
export const urlAnhQuyTrinh = (ten: string) => ANH_NHUNG[ten] || `${BASE}quy-trinh/${ten}.jpg`;
