import type { ProjectEntry } from '../types';

/** Trọng lượng tối đa của 1 kiện CTHT (kg). */
export const MAX_KIEN_CTHT_KG = 60;

/** Trọng lượng 1 tấm ván 18mm (mm, mm) → kg. */
export const calcPanelWeightKg = (w: number, d: number, thickness: number): number => {
  if (w <= 0 || d <= 0 || thickness <= 0) return 0;
  return ((w * d * thickness) / 1000000000) * 750 * 0.7;
};

export interface CthtChunk {
  entries: ProjectEntry[];
  quantities: number[];
}

/**
 * Chia CTHT thành các kiện ≤ maxWeight kg (greedy).
 *
 * Mỗi vòng lặp luôn lấy ít nhất 1 tấm nên không bao giờ treo.
 * Tấm nặng hơn maxWeight không chia được → đi riêng 1 kiện.
 */
export function chiaKienCthtTheoTrongLuong(
  cthts: ProjectEntry[],
  maxWeight: number = MAX_KIEN_CTHT_KG,
): CthtChunk[] {
  const chunks: CthtChunk[] = [];
  let currentChunk: ProjectEntry[] = [];
  let currentQtys: number[] = [];
  let currentWeight = 0;

  const flush = () => {
    if (currentChunk.length === 0) return;
    chunks.push({ entries: currentChunk, quantities: currentQtys });
    currentChunk = [];
    currentQtys = [];
    currentWeight = 0;
  };

  for (const entry of cthts) {
    const pw = parseFloat(String(entry.pWidth || entry.width || entry.length || 0)) || 0;
    const pd = parseFloat(String(entry.pDepth || entry.depth || 0)) || 0;
    const qty = entry.quantity || 1;
    const unitWeight = (pw > 0 && pd > 0)
      ? Math.round(calcPanelWeightKg(pw, pd, 18) * 10) / 10
      : 0;

    // Không có kích thước → không tính được trọng lượng, gom vào kiện hiện tại
    if (unitWeight <= 0) {
      currentChunk.push(entry);
      currentQtys.push(qty);
      continue;
    }

    let remaining = qty;
    while (remaining > 0) {
      // Tấm nặng hơn giới hạn: mỗi tấm 1 kiện, luôn giảm remaining
      if (unitWeight > maxWeight) {
        flush();
        chunks.push({ entries: [entry], quantities: [1] });
        remaining -= 1;
        continue;
      }

      // Kiện hiện tại không còn chỗ → đóng kiện, mở kiện mới
      if (currentWeight + unitWeight > maxWeight) {
        flush();
        continue;
      }

      const spaceLeft = maxWeight - currentWeight;
      const take = Math.min(remaining, Math.max(1, Math.floor(spaceLeft / unitWeight)));
      currentChunk.push(entry);
      currentQtys.push(take);
      currentWeight += unitWeight * take;
      remaining -= take;
    }
  }

  flush();
  return chunks;
}
