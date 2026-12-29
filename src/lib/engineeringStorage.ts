/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { deleteDoc, doc, getDoc, getDocs, collection, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { auth } from './firebase';

/**
 * Lớp lưu trữ khoá-giá trị chạy trên Firestore.
 *
 * Module Quy Trình Sản Xuất được viết cho `window.storage` của môi trường artifact.
 * Thay vì sửa hàng chục chỗ gọi trong module, ta cài một bản tương thích cùng API
 * lên `window.storage`, nhưng dữ liệu nằm trong Firestore để nhiều máy dùng chung.
 *
 * - shared = true  -> collection 'engineeringStore', mọi người dùng thấy như nhau
 * - shared = false -> collection 'engineeringStore_users/{uid}/items', riêng từng người
 *
 * Firestore không cho phép '/' trong id document nên khoá được mã hoá lại.
 */

const SHARED_PATH = 'engineeringStore';
const USER_ROOT = 'engineeringStoreUsers';

/** Đổi khoá thành id hợp lệ của Firestore */
export function encodeKey(key: string): string {
  return encodeURIComponent(key).replace(/\./g, '%2E');
}

function pathFor(key: string, shared: boolean): { col: string; id: string } {
  if (shared) return { col: SHARED_PATH, id: encodeKey(key) };
  const uid = auth?.currentUser?.uid || 'anonymous';
  return { col: `${USER_ROOT}/${uid}/items`, id: encodeKey(key) };
}

/**
 * Firestore giới hạn 1MB mỗi document. Giá trị dài (file bản vẽ, PDF, Excel ở dạng data URL)
 * được chia thành nhiều mảnh: document chính giữ { soManh }, các mảnh nằm ở khoá `<khoá>#1`, `#2`…
 * Đọc thì ghép lại — nơi gọi không cần biết file có bị chia hay không.
 */
const CO_MANH = 700_000;
const khoaManh = (key: string, i: number) => `${key}#${i}`;

async function get(key: string, shared = false) {
  const { col, id } = pathFor(key, shared);
  const snap = await getDoc(doc(db, col, id));
  if (!snap.exists()) throw new Error(`Không tìm thấy khoá: ${key}`);
  const d = (snap.data() as any) || {};
  const soManh = Number(d.soManh) || 0;
  if (soManh > 0) {
    const manh = await Promise.all(Array.from({ length: soManh }, (_, i) => {
      const p = pathFor(khoaManh(key, i + 1), shared);
      return getDoc(doc(db, p.col, p.id)).then(x => String((x.data() as any)?.value ?? ''));
    }));
    return { key, value: manh.join(''), shared };
  }
  return { key, value: d.value ?? '', shared };
}

async function set(key: string, value: string, shared = false) {
  const { col, id } = pathFor(key, shared);
  const chuoi = String(value ?? '');
  if (chuoi.length > CO_MANH) {
    const soManh = Math.ceil(chuoi.length / CO_MANH);
    for (let i = 0; i < soManh; i++) {
      const p = pathFor(khoaManh(key, i + 1), shared);
      await setDoc(doc(db, p.col, p.id), { key: khoaManh(key, i + 1), value: chuoi.slice(i * CO_MANH, (i + 1) * CO_MANH), shared, manhCua: key, updatedAt: Date.now() });
    }
    await setDoc(doc(db, col, id), { key, value: '', soManh, doDai: chuoi.length, shared, updatedAt: Date.now() });
    return { key, value, shared };
  }
  await setDoc(doc(db, col, id), { key, value: chuoi, shared, updatedAt: Date.now() });
  return { key, value, shared };
}

async function del(key: string, shared = false) {
  const { col, id } = pathFor(key, shared);
  try {
    const snap = await getDoc(doc(db, col, id));
    const soManh = Number((snap.data() as any)?.soManh) || 0;
    for (let i = 0; i < soManh; i++) {
      const p = pathFor(khoaManh(key, i + 1), shared);
      await deleteDoc(doc(db, p.col, p.id)).catch(() => {});
    }
  } catch { /* không đọc được thì chỉ xoá document chính */ }
  await deleteDoc(doc(db, col, id));
  return { key, deleted: true, shared };
}

/** Đọc một file kỹ thuật (data URL) theo id, ghép mảnh nếu file lớn */
export async function docFileKyThuat(fileId: string): Promise<string> {
  const r = await get(`draco-file:${fileId}`, true);
  return String(r.value || '');
}

/** Lưu một file vào kho kỹ thuật dùng chung, trả về id để gắn vào hồ sơ */
export async function luuFileKyThuat(file: File): Promise<{ id: string; name: string; size: number; type: string; uploadedAt: string }> {
  const dataUrl: string = await new Promise((ok, loi) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result || ''));
    r.onerror = () => loi(r.error);
    r.readAsDataURL(file);
  });
  const id = 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  await set(`draco-file:${id}`, dataUrl, true);
  return { id, name: file.name, size: file.size, type: file.type || '', uploadedAt: new Date().toISOString().slice(0, 10) };
}

async function list(prefix = '', shared = false) {
  const { col } = pathFor('x', shared);
  const snap = await getDocs(collection(db, col));
  const keys = snap.docs
    .map(d => String((d.data() as any)?.key || ''))
    .filter(k => k && k.startsWith(prefix) && !/#\d+$/.test(k));
  return { keys, prefix, shared };
}

export const engineeringStorage = { get, set, delete: del, list };

/** Cài bản tương thích lên window.storage nếu môi trường chưa có sẵn. */
export function installEngineeringStorage() {
  if (typeof window === 'undefined') return;
  if ((window as any).storage) return; // môi trường đã cung cấp sẵn
  (window as any).storage = engineeringStorage;
}
