import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';

/**
 * deepLink.ts — Đường dẫn cứng cho các màn chi tiết.
 *
 * Mỗi màn chi tiết (phiếu QC, phiếu kho, đề nghị vật tư, thanh toán…) giữ một id
 * đang mở trong state. Hook này đồng bộ id đó với query string của URL hiện tại:
 *
 *   /qc?ticket=abc123        → mở đúng phiếu kiểm abc123
 *   /inventory?ticket=xyz    → mở đúng phiếu kho xyz
 *
 * Nhờ vậy có thể copy đường dẫn trên thanh địa chỉ và mở lại đúng nội dung, kể cả
 * khi dán sang tab/cửa sổ khác. Back/forward của trình duyệt cũng được áp dụng lại.
 *
 * Lưu ý: dùng `replaceState` để đổi query, không tạo thêm bước history cho từng
 * lần mở/đóng chi tiết (nút Back vẫn quay về trang trước đó).
 */
function readParam(key: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

function writeParam(key: string, value: string | null) {
  try {
    const url = new URL(window.location.href);
    const current = url.searchParams.get(key);
    if (value) {
      if (current === value) return;
      url.searchParams.set(key, value);
    } else {
      if (current === null) return;
      url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* URL không hợp lệ — bỏ qua, chỉ ảnh hưởng tới việc copy link */
  }
}

/** Đọc giá trị của một query param (không theo dõi thay đổi). */
export function readUrlParam(key: string): string | null {
  return readParam(key);
}

/** Ghi/xoá một query param (không tạo bước history mới). */
export function writeUrlParam(key: string, value: string | null): void {
  writeParam(key, value);
}

/**
 * Đồng bộ state `value` của màn chi tiết với query param `key`.
 * - Mount: URL có sẵn `?key=` → mở đúng chi tiết đó.
 * - state đổi → cập nhật URL.
 * - back/forward → đọc lại URL và setState.
 */
export function useUrlState(
  key: string,
  value: string | null,
  setValue: (next: string | null) => void,
) {
  const setterRef = useRef(setValue);
  setterRef.current = setValue;

  /**
   * Id đọc từ đường dẫn nhưng state CHƯA mở được (thường vì danh sách dữ liệu
   * chưa tải xong lúc mount). Giữ lại để KHÔNG xoá `?key=` khỏi URL khi state
   * còn null — nếu xoá, link dán vào sẽ mất tham số và không mở đúng chi tiết.
   */
  const pendingRef = useRef<string | null>(readParam(key));

  // URL → state (lúc mount và khi back/forward)
  useEffect(() => {
    const apply = () => {
      const next = readParam(key);
      pendingRef.current = next && next.length > 0 ? next : null;
      setterRef.current(next && next.length > 0 ? next : null);
    };
    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
  }, [key]);

  // state → URL
  useEffect(() => {
    const pending = pendingRef.current;
    if (pending) {
      if (!value) return; // dữ liệu chưa sẵn sàng → giữ nguyên tham số trên URL
      // State đã mở đúng id này (hoặc người dùng đã chọn bản ghi khác) → hết chờ.
      pendingRef.current = null;
    }
    writeParam(key, value);
  }, [key, value]);
}

/**
 * Như `useUrlState` nhưng dành cho state giữ cả object chi tiết: chỉ lưu id lên
 * URL, còn danh sách dữ liệu vẫn do màn hình tự tìm lại theo id.
 */
export function useUrlStateFor<T>(
  key: string,
  item: T | null,
  getId: (item: T) => string | null | undefined,
  setItem: Dispatch<SetStateAction<T | null>>,
  items: T[],
) {
  const value = item ? getId(item) || null : null;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const getIdRef = useRef(getId);
  getIdRef.current = getId;

  useEffect(() => {
    const apply = () => {
      const id = readParam(key);
      if (!id) {
        setItem(null);
        return;
      }
      const found = itemsRef.current.find(it => getIdRef.current(it) === id);
      // Danh sách chưa tải xong thì giữ nguyên để lần render sau tự khớp lại
      if (found) setItem(found);
    };
    apply();
    window.addEventListener('popstate', apply);
    return () => window.removeEventListener('popstate', apply);
    // `items` nằm trong deps để khi danh sách tải xong (sau khi đọc ?id=) vẫn mở đúng bản ghi
  }, [key, setItem, items]);

  // state → URL — bỏ qua lần chạy đầu để không xoá ?key= vừa đọc từ đường dẫn cứng
  const firstWriteRef = useRef(true);
  useEffect(() => {
    if (firstWriteRef.current) {
      firstWriteRef.current = false;
      return;
    }
    writeParam(key, value);
  }, [key, value]);
}
