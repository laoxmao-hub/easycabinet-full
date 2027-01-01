/** Đường dẫn ảnh minh hoạ của một bước hướng dẫn quy trình (file trong public/quy-trinh) */
const BASE = (import.meta as any).env?.BASE_URL ?? '/';
export const urlAnhQuyTrinh = (ten: string) => `${BASE}quy-trinh/${ten}.jpg`;
