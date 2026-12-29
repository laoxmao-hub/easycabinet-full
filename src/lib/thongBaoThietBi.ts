/**
 * THÔNG BÁO THIẾT BỊ (điện thoại + PC)
 *
 * `new Notification()` bị chặn trên Chrome Android nên phải đẩy qua Service Worker
 * (`registration.showNotification`) để hiện trên thanh thông báo của điện thoại và PC.
 */
const ICON = 'https://res.cloudinary.com/dj7w4kp5m/image/upload/v1782285783/logo_app_va9ksb.png';

/** Trình duyệt/thiết bị có hỗ trợ thông báo không */
export function coThongBaoThietBi(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function quyenThongBao(): NotificationPermission {
  return coThongBaoThietBi() ? Notification.permission : 'denied';
}

/** Xin quyền — nên gọi trong một thao tác của người dùng (click/chạm) */
export async function xinQuyenThongBao(): Promise<NotificationPermission> {
  if (!coThongBaoThietBi()) return 'denied';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return quyenThongBao();
  }
}

async function layServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>(resolve => setTimeout(() => resolve(null), 2500)),
    ]);
    return reg || null;
  } catch {
    return null;
  }
}

/** Hiện một thông báo trên thanh thông báo của thiết bị; trả về true nếu đã hiện */
export async function hienThongBaoThietBi(
  tieuDe: string,
  noiDung: string,
  linkTo?: string,
  ma?: string,
): Promise<boolean> {
  if (quyenThongBao() !== 'granted') return false;

  const duLieu = {
    linkTo: linkTo || '',
    url: linkTo ? `${window.location.origin}/?tab=${encodeURIComponent(linkTo)}` : window.location.origin,
  };
  const luaChon: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: noiDung,
    icon: ICON,
    badge: ICON,
    vibrate: [120, 60, 120],
    tag: ma ? `easycabinet-${ma}` : 'easycabinet',
    renotify: true,
    data: duLieu,
  };

  const reg = await layServiceWorker();
  if (reg) {
    try {
      await reg.showNotification(tieuDe, luaChon);
      return true;
    } catch {
      /* rơi xuống cách cũ bên dưới */
    }
  }

  try {
    const notif = new Notification(tieuDe, luaChon);
    notif.onclick = () => {
      window.focus();
      if (duLieu.linkTo) window.location.href = duLieu.url;
    };
    return true;
  } catch {
    return false;
  }
}
