/**
 * THÔNG BÁO ĐẨY (FCM) — phía trình duyệt
 *
 * Hai việc:
 *  1. Lấy FCM token của thiết bị này rồi gửi lên server lưu vào hồ sơ người dùng
 *     (`users/{uid}/fcmTokens/...`) — không ghi trực tiếp vào Firestore vì
 *     `firestore.rules` không cho sửa field đó của `users/{uid}`.
 *  2. Khi app thấy thông báo mới, gọi server gửi push để máy người nhận rung/hiện
 *     thông báo kể cả khi họ đã đóng app.
 *
 * Biến môi trường (Vercel → Settings → Environment Variables, hoặc .env.local):
 *   VITE_FCM_VAPID_KEY = Web Push certificate key pair
 *   (Firebase Console → Project settings → Cloud Messaging → Web Push certificates)
 *
 * Thiếu biến này thì app vẫn chạy bình thường, chỉ là không đăng ký nhận push nền.
 */
import { getApp } from 'firebase/app';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { auth } from './firebase';

const VAPID_KEY = ((import.meta.env.VITE_FCM_VAPID_KEY as string | undefined) || '').trim();
const DA_DANG_KY = 'easycabinet_fcm_token';

/** Đã cấu hình khóa VAPID chưa (dùng để biết có bật push nền được không) */
export function coFcm(): boolean {
  return !!VAPID_KEY;
}

async function guiTokenLenServer(token: string, action: 'register' | 'remove'): Promise<boolean> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (!idToken) return false;
  const res = await fetch('/api/thong-bao', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ action, token, ua: navigator.userAgent }),
  }).catch(() => null);
  if (!res) return false;
  if (res.status === 501) {
    console.info('[FCM] Server chưa có FIREBASE_SERVICE_ACCOUNT nên chưa lưu được token push.');
    return false;
  }
  return res.ok;
}

/** Lấy token của thiết bị hiện tại và lưu vào hồ sơ người dùng (idempotent) */
export async function dangKyFcmToken(): Promise<boolean> {
  if (!VAPID_KEY) return false;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;

  try {
    if (!(await isSupported())) return false;
    // Dùng chung Service Worker /sw.js (đã nhúng firebase-messaging) với thông báo thường
    const reg = await navigator.serviceWorker.ready.catch(() => null);
    if (!reg) return false;

    const token = await getToken(getMessaging(getApp()), {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: reg,
    });
    if (!token) return false;

    const ok = await guiTokenLenServer(token, 'register');
    if (ok) {
      try {
        localStorage.setItem(DA_DANG_KY, token);
      } catch {
        /* trình duyệt chặn localStorage thì bỏ qua */
      }
    }
    return ok;
  } catch (err: any) {
    // Thiếu/hết hạn khóa VAPID hoặc trình duyệt chặn push
    console.warn('[FCM] Không đăng ký được token:', err?.code || err?.message || err);
    return false;
  }
}

/** Gỡ token của thiết bị này khỏi hồ sơ (dùng khi đăng xuất) */
export async function huyFcmToken(): Promise<void> {
  let token = '';
  try {
    token = localStorage.getItem(DA_DANG_KY) || '';
  } catch {
    token = '';
  }
  if (!token) return;
  await guiTokenLenServer(token, 'remove');
  try {
    localStorage.removeItem(DA_DANG_KY);
  } catch {
    /* bỏ qua */
  }
}

/** Nhờ server gửi push cho thông báo vừa tạo (server tự lọc người nhận và chống trùng) */
export async function guiPushThongBao(notificationId: string): Promise<void> {
  const idToken = await auth.currentUser?.getIdToken().catch(() => '');
  if (!idToken) return;
  await fetch('/api/thong-bao', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ action: 'send', notificationId }),
  }).catch(() => null);
}
