/**
 * Dò đúng phiếu trong danh sách đã tải theo nội dung thông báo.
 * Dùng cho các thông báo cũ chưa lưu refCollection/refId: tiêu đề/nội dung thông báo
 * luôn chứa số phiếu (hoặc mã dự án) nên màn đích tự tìm ra phiếu để mở.
 */
export function timTheoMaTrongThongBao<T>(
  ds: T[],
  tieuDe?: string,
  noiDung?: string,
  layMa?: (x: T) => Array<string | null | undefined>,
): T | null {
  if (!ds?.length || !layMa) return null;
  const td = String(tieuDe || '').toUpperCase();
  const nd = String(noiDung || '').toUpperCase();
  const khop = (maRaw: string | null | undefined, vanBan: string) => {
    const ma = String(maRaw || '').trim().toUpperCase();
    if (ma.length < 3) return false;
    const esc = ma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^A-Z0-9_-])${esc}($|[^A-Z0-9_-])`).test(vanBan);
  };
  const theoTieuDe = ds.find(x => layMa(x).some(m => khop(m, td)));
  if (theoTieuDe) return theoTieuDe;
  return ds.find(x => layMa(x).some(m => khop(m, nd))) || null;
}
