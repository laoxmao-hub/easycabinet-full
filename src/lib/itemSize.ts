import { PackingItem } from '../types';

// Trả về chuỗi kích thước đóng gói "WxDxH" của kiện nếu có dữ liệu (w/d/h khác 0), ngược lại trả về ''.
// Ưu tiên dữ liệu trực tiếp của item; nếu thiếu, tra cứu từ danh sách kiện đóng gói theo id/name.
export const getPackingItemSize = (
  item: PackingItem | undefined,
  candidates: { item: PackingItem }[] = []
): string => {
  const it = item as any;
  const direct = [it?.w, it?.d, it?.h];
  if (direct.every(v => v && String(v) !== '0')) return `${direct[0]}x${direct[1]}x${direct[2]}`;
  if (!item) return '';
  const pkg = candidates.find(e => e.item.id && item.id && e.item.id === item.id)
    || candidates.find(e => e.item.name === item.name);
  if (pkg) {
    const p = pkg.item as any;
    const pw = p?.w, pd = p?.d, ph = p?.h;
    if (pw && pd && ph && String(pw) !== '0' && String(pd) !== '0' && String(ph) !== '0') return `${pw}x${pd}x${ph}`;
  }
  return '';
};
