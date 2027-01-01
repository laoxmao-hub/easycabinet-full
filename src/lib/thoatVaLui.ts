/**
 * Phím ESC và nút "Quay lại" dùng chung cho toàn app.
 *
 * App có hàng trăm cửa sổ / hộp thoại tự viết (lớp phủ `fixed inset-0`), nên không gắn ESC cho từng cái mà
 * dò trên giao diện: cửa sổ nằm TRÊN CÙNG (theo điểm thấy được giữa màn hình) → bấm nút đóng của nó
 * (ưu tiên `data-dong`, nút có nhãn/tooltip "Đóng", nút ✕ trên cùng, rồi nút Hủy / Đóng / Bỏ qua),
 * không có nút thì bấm vào nền mờ như người dùng bấm ra ngoài.
 *
 * Không có cửa sổ nào mở → ESC = Quay lại: bấm nút lùi của màn đang xem (nút mũi tên ←, "Quay lại"…)
 * hoặc về màn trước theo lịch sử duyệt trong app.
 *
 * Component tự xử lý ESC (đóng ô gợi ý, huỷ sửa ô…) phải gọi `e.preventDefault()` để ESC không đi tiếp.
 * Nút đóng / nút lùi mới nên gắn `data-dong` / `data-nut-lui` cho chắc chắn.
 */

/* ---------------- Lịch sử điều hướng trong app ---------------- */
const SU_KIEN_LS = 'draco:lich-su';

/** Số bước đã đi trong app ở tab này (0 = màn mở đầu, không lùi được nữa) */
export const doSauLichSu = (): number => {
  try { return Number((window.history.state as any)?.drIdx) || 0; } catch { return 0; }
};

/** Ghi URL mới vào lịch sử (thêm một bước — nút Quay lại / Back của trình duyệt về được bước này) */
export function dayUrl(url: string) {
  try {
    window.history.pushState({ ...(window.history.state || {}), drIdx: doSauLichSu() + 1 }, '', url);
    window.dispatchEvent(new Event(SU_KIEN_LS));
  } catch { /* bỏ qua */ }
}

/** Thay URL hiện tại (không thêm bước), giữ nguyên số bước lịch sử */
export function thayUrl(url: string) {
  try { window.history.replaceState(window.history.state, '', url); } catch { /* bỏ qua */ }
}

/** Theo dõi số bước lịch sử (đổi khi điều hướng hoặc Back / Forward) */
export function theoDoiLichSu(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(SU_KIEN_LS, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(SU_KIEN_LS, cb); };
}

/* ---------------- Dò giao diện ---------------- */
const thayDuoc = (el: Element): boolean => {
  const r = (el as HTMLElement).getBoundingClientRect?.();
  if (!r || r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
};

/** Lớp phủ toàn màn hình (cửa sổ / hộp thoại / menu mở đè) — không phải khung chính của app */
const laLopPhu = (el: Element): boolean => {
  if (!(el instanceof HTMLElement)) return false;
  const cs = getComputedStyle(el);
  if (cs.position !== 'fixed' || cs.pointerEvents === 'none') return false;
  const r = el.getBoundingClientRect();
  if (r.width < window.innerWidth * 0.8 || r.height < window.innerHeight * 0.8) return false;
  // khung chính của app (chứa header / vùng nội dung) không tính
  if (el.querySelector('#app-header, #app-content')) return false;
  return true;
};

/** Cửa sổ đang nằm trên cùng (null nếu không có) */
export function lopPhuTrenCung(): HTMLElement | null {
  const w = window.innerWidth, h = window.innerHeight;
  const diem: Array<[number, number]> = [[w / 2, h / 2], [w / 2, h * 0.25], [w * 0.85, h / 2], [w * 0.15, h / 2], [w / 2, h * 0.75]];
  for (const [x, y] of diem) {
    let el: Element | null = document.elementFromPoint(x, y);
    while (el && el !== document.body) {
      if (laLopPhu(el)) return el as HTMLElement;
      el = el.parentElement;
    }
  }
  return null;
}

const chu = (el: Element) => ((el as HTMLElement).innerText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
const NHAN_DONG = /(^|\b)(đóng|close)(\b|$)/i;
const CHU_HUY = new Set(['hủy', 'huỷ', 'hủy bỏ', 'huỷ bỏ', 'đóng', 'bỏ qua', 'thoát', 'không', 'để sau',
  'cancel', 'close', 'skip', 'no', 'not now', 'later']);

const nutDungDuoc = (root: Element, sel: string): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(sel)].filter(b => !(b as HTMLButtonElement).disabled && thayDuoc(b));

/** Nút đóng của một cửa sổ */
function nutDong(lop: HTMLElement): HTMLElement | null {
  const a = nutDungDuoc(lop, '[data-dong]');
  if (a.length) return a[a.length - 1];
  const nhan = nutDungDuoc(lop, 'button[aria-label], button[title], [role="button"][aria-label]')
    .filter(b => NHAN_DONG.test(b.getAttribute('aria-label') || '') || NHAN_DONG.test(b.getAttribute('title') || ''));
  if (nhan.length) return nhan[0];
  // nút ✕ nằm cao nhất (góc đầu cửa sổ); bỏ nút ✕ nhỏ nằm trong ô nhập / thẻ (xoá từ khoá…)
  const x = nutDungDuoc(lop, 'button:has(> svg.lucide-x), button:has(> svg.lucide-circle-x), button:has(> svg.lucide-x-circle)')
    .filter(b => !b.closest('input, label, [data-khong-dong]') && chu(b).length <= 12)
    .sort((p, q) => {
      const rp = p.getBoundingClientRect(), rq = q.getBoundingClientRect();
      return Math.round(rp.top - rq.top) || Math.round(rq.right - rp.right);
    });
  if (x.length) return x[0];
  const huy = nutDungDuoc(lop, 'button').filter(b => CHU_HUY.has(chu(b)));
  if (huy.length) return huy[0];
  return null;
}

/** Đóng cửa sổ trên cùng. Trả về true nếu có cửa sổ để đóng. */
export function dongCuaSoTrenCung(): boolean {
  const lop = lopPhuTrenCung();
  if (!lop) return false;
  const nut = nutDong(lop);
  if (nut) { nut.click(); return true; }
  // không có nút đóng: bấm vào nền mờ (lớp phủ hoặc nền tuyệt đối bên trong) như bấm ra ngoài
  const nen = [...lop.children].find(c => {
    const cs = getComputedStyle(c);
    return cs.position === 'absolute' && (c as HTMLElement).getBoundingClientRect().width >= lop.getBoundingClientRect().width * 0.95;
  }) as HTMLElement | undefined;
  (nen || lop).click();
  return true;
}

const RE_LUI = /^(←\s*)?(quay lại|trở về|trở lại|quay về|back)\b/i;

/** Nút lùi của màn đang xem (trong header hoặc vùng nội dung), không kể nút Quay lại chung */
export function nutLuiTrongMan(): HTMLElement | null {
  const vung = [document.getElementById('app-header'), document.getElementById('app-content')].filter(Boolean) as HTMLElement[];
  const ds: HTMLElement[] = [];
  for (const v of vung) {
    for (const b of v.querySelectorAll<HTMLElement>('[data-nut-lui], button, a[role="button"]')) {
      if (b.hasAttribute('data-nut-lui-chung')) continue;
      const hop = b.hasAttribute('data-nut-lui') || !!b.querySelector(':scope > svg.lucide-arrow-left')
        || RE_LUI.test((b.textContent || '').replace(/\s+/g, ' ').trim());
      if (hop && !(b as HTMLButtonElement).disabled && thayDuoc(b)) ds.push(b);
    }
  }
  const uuTien = ds.filter(b => b.hasAttribute('data-nut-lui'));
  const chon = (uuTien.length ? uuTien : ds).sort((p, q) => {
    const rp = p.getBoundingClientRect(), rq = q.getBoundingClientRect();
    return Math.round(rp.top - rq.top) || Math.round(rp.left - rq.left);
  });
  return chon[0] || null;
}

/** Có lùi được không (nút lùi trong màn, hoặc còn bước lịch sử trong app) */
export const luiDuoc = () => !!nutLuiTrongMan() || doSauLichSu() > 0;

/** Quay lại màn trước. Trả về true nếu đã lùi. */
export function luiLai(): boolean {
  const nut = nutLuiTrongMan();
  if (nut) { nut.click(); return true; }
  if (doSauLichSu() > 0) { window.history.back(); return true; }
  return false;
}

const dangNhap = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

/**
 * Gắn phím ESC cho cả app. ESC: đóng cửa sổ trên cùng → đang gõ thì thôi gõ → quay lại màn trước.
 * Xử lý sau khi mọi trình nghe khác chạy xong; bỏ qua nếu đã có nơi gọi preventDefault.
 */
export function ganPhimEsc(): () => void {
  const nghe = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing || e.repeat) return;
    setTimeout(() => {
      if (e.defaultPrevented) return;
      if (dongCuaSoTrenCung()) return;
      const dang = document.activeElement;
      if (dangNhap(dang)) { (dang as HTMLElement).blur(); return; }
      luiLai();
    }, 0);
  };
  window.addEventListener('keydown', nghe);
  return () => window.removeEventListener('keydown', nghe);
}
