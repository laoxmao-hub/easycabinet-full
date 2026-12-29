/**
 * Bẻ chữ cho tem in vẽ bằng canvas.
 *
 * Vì sao cần: mã cấu kiện thường là một chuỗi dài không có khoảng trắng
 * (vd "BOU026_B1_KITCHEN_FINISHED_PANEL"), cách bẻ theo dấu cách cũ để nguyên
 * cả chuỗi trên một dòng nên chữ chạy ra ngoài khung tem và mất thông tin.
 *
 * Quy tắc:
 *  - Xuống dòng ưu tiên tại khoảng trắng và các dấu phân cách mã: _ - . /
 *  - Một mẩu vẫn dài hơn khung thì cắt theo từng ký tự
 *  - Giới hạn số dòng; dòng cuối bị cắt sẽ thêm "…"
 */

/** Tách chuỗi thành các mẩu có thể xuống dòng, giữ lại dấu phân cách ở cuối mẩu. */
const splitSegments = (text: string): string[] =>
  (text || '').match(/[^_\-.\\/\s]+[_\-.\\/]?\s*|\s+/g) || [];

/** Cắt một mẩu quá dài thành nhiều phần vừa maxWidth (theo ký tự). */
const splitByChar = (
  ctx: CanvasRenderingContext2D,
  piece: string,
  maxWidth: number
): string[] => {
  const parts: string[] = [];
  let buffer = '';
  for (const ch of piece) {
    const test = buffer + ch;
    if (buffer && ctx.measureText(test).width > maxWidth) {
      parts.push(buffer);
      buffer = ch;
    } else {
      buffer = test;
    }
  }
  if (buffer) parts.push(buffer);
  return parts;
};

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number = 3
): string[] {
  const segments = splitSegments(text);
  const lines: string[] = [];
  let line = '';

  const flush = () => {
    const value = line.trim();
    if (value) lines.push(value);
    line = '';
  };

  for (const segment of segments) {
    if (ctx.measureText((line + segment).trim()).width <= maxWidth) {
      line += segment;
      continue;
    }

    if (line.trim()) flush();

    const piece = segment.trim();
    if (!piece) continue;

    if (ctx.measureText(piece).width <= maxWidth) {
      line = piece;
      continue;
    }

    const parts = splitByChar(ctx, piece, maxWidth);
    // Phần cuối còn lại có thể ghép tiếp với mẩu kế tiếp
    const rest = parts.pop() || '';
    lines.push(...parts);
    line = rest;
  }
  flush();

  const visible = lines.slice(0, Math.max(1, maxLines));
  if (lines.length > maxLines) {
    let last = visible[visible.length - 1] || '';
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    visible[visible.length - 1] = `${last}…`;
  }

  visible.forEach((value, index) => ctx.fillText(value, x, y + index * lineHeight));
  return visible;
}

/**
 * Chọn cỡ chữ + khoảng dòng cho mã cấu kiện theo độ dài chuỗi,
 * để mã ngắn vẫn in to và mã dài tự nhỏ lại thay vì tràn khung.
 */
export const getCodeFontSize = (text: string): { fontSize: number; lineHeight: number } => {
  const length = (text || '').length;
  if (length > 28) return { fontSize: 22, lineHeight: 21 };
  if (length > 15) return { fontSize: 28, lineHeight: 27 };
  return { fontSize: 36, lineHeight: 32 };
};
