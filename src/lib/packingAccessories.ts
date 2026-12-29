/**
 * packingAccessories.ts — Chia phụ kiện kèm theo của module cho từng instance.
 *
 * Một module có N instance (kiện #1/N … #N/N) thì phụ kiện của module cũng phải
 * chia cho N kiện. Ví dụ module 3 instance có 12 "Bản lề A" → mỗi kiện 4 cái.
 * Phần dư được chia cho các kiện đầu để tổng luôn khớp với số lượng của module
 * (10 cái cho 3 kiện → 4 / 3 / 3).
 */

export interface PackingAccessoryLike {
  name: string;
  quantity?: number | string;
}

/** Số lượng phụ kiện của MỘT instance (instanceIndex tính từ 1). */
export function splitAccessoryQuantity(
  totalQty: number,
  totalInstances: number,
  instanceIndex: number,
): number {
  const total = Math.max(0, Number(totalQty) || 0);
  const n = Math.max(1, Math.floor(Number(totalInstances) || 1));
  if (n <= 1) return total;
  const base = Math.floor(total / n);
  const remainder = total - base * n;
  const index = Math.max(1, Math.min(Math.floor(Number(instanceIndex) || 1), n));
  return base + (index <= remainder ? 1 : 0);
}

/** Số đợt di động của MỘT instance: 4 chốt đợt → 1 đợt, theo số chốt đã chia cho instance. */
export function shelfQuantityForInstance(
  accessories: PackingAccessoryLike[] | undefined,
  totalInstances: number,
  instanceIndex: number,
): number {
  const chotDotAcc = (accessories || []).find(a => {
    const n = String(a.name).toLowerCase();
    return n.includes('chốt đợt di động') ||
      n.includes('chot dot di dong') ||
      n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').includes('chot dot di dong');
  });
  if (!chotDotAcc) return 0;
  const perInstancePins = splitAccessoryQuantity(Number(chotDotAcc.quantity), totalInstances, instanceIndex);
  return Math.floor(perInstancePins / 4);
}
