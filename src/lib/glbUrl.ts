/**
 * Chuẩn hoá link mô hình 3D (.glb) trước khi tải.
 *
 * Link dạng `https://github.com/<owner>/<repo>/raw/<ref>/<file>.glb` và
 * `.../blob/<ref>/<file>.glb?raw=true` trả về 302 sang raw.githubusercontent.com.
 * Phản hồi 302 của github.com có header `Access-Control-Allow-Origin` RỖNG
 * → trình duyệt coi là CORS không hợp lệ và chặn luôn (không đi tiếp sang
 * raw.githubusercontent.com nơi header là `*`). Vì vậy mô hình không tải được
 * dù mở link trực tiếp vẫn thấy file.
 *
 * Hàm này đổi sẵn sang URL raw.githubusercontent.com để tải trực tiếp, không
 * qua redirect — link cũ đã lưu trong dự án vẫn dùng được, không cần sửa tay.
 */
export function normalizeGlbUrl(url: string): string {
  const raw = (url || '').trim();
  if (!raw) return '';

  // github.com/<owner>/<repo>/raw/<ref>/<path> → raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>
  const rawMatch = raw.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/raw\/(.+)$/i);
  if (rawMatch) {
    return `https://raw.githubusercontent.com/${rawMatch[1]}/${rawMatch[2]}/${rawMatch[3]}`;
  }

  // github.com/<owner>/<repo>/blob/<ref>/<path>[?raw=true] → raw.githubusercontent.com
  const blobMatch = raw.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/blob\/([^?#]+)(?:\?.*)?$/i);
  if (blobMatch) {
    return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
  }

  return raw;
}
