/**
 * Kho dữ liệu trong bộ nhớ dùng cho chế độ preview.
 * Không dùng trong bản production — chỉ được nạp qua vite.preview.config.ts.
 */

export type DocData = Record<string, any>;

// path collection -> (id -> data)
export const store = new Map<string, Map<string, DocData>>();

export function coll(path: string): Map<string, DocData> {
  let c = store.get(path);
  if (!c) {
    c = new Map();
    store.set(path, c);
  }
  return c;
}

export function seedDoc(path: string, id: string, data: DocData) {
  coll(path).set(id, { ...data });
}

/* ── Timestamp giả lập, đủ API cho các màn hình đang dùng ── */
export function ts(d: Date | number = new Date()) {
  const date = typeof d === 'number' ? new Date(d) : d;
  return {
    toDate: () => date,
    toMillis: () => date.getTime(),
    seconds: Math.floor(date.getTime() / 1000),
    nanoseconds: 0,
    isPreviewTimestamp: true,
  };
}

export function daysAgo(n: number) {
  return ts(Date.now() - n * 86400000);
}

/* ── Bộ lắng nghe onSnapshot ── */
type Listener = { path: string; fn: () => void };
const listeners: Listener[] = [];

export function subscribe(path: string, fn: () => void) {
  const l = { path, fn };
  listeners.push(l);
  return () => {
    const i = listeners.indexOf(l);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/** Bản demo lưu dữ liệu xuống trình duyệt sau mỗi lần ghi (xem luuDemo.ts) */
let hookGhi: ((path: string) => void) | null = null;
export function datHookGhi(f: (path: string) => void) { hookGhi = f; }

export function notify(path: string) {
  try { hookGhi?.(path); } catch { /* bỏ qua */ }
  for (const l of listeners) {
    // Thông báo cho chính collection đó và cho listener ở cấp document
    if (l.path === path || path.startsWith(l.path + '/') || l.path.startsWith(path + '/')) {
      try {
        l.fn();
      } catch (e) {
        console.warn('[preview] listener error', e);
      }
    }
  }
}
