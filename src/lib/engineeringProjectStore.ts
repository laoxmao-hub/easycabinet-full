/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Lưu phần dữ liệu kỹ thuật của dự án (BOQ, shop drawing, BOM tạm, bản vẽ 3D,
 * cấu kiện + hồ sơ) lên Firestore.
 *
 * Trước đây toàn bộ dự án nằm trong MỘT document `draco-project-extras-v1`.
 * Mỗi lần lưu là ghi đè cả document, nên máy/tab đang mở dữ liệu cũ (hoặc hai
 * người sửa hai dự án khác nhau) sẽ xoá mất phần vừa nhập ở nơi khác.
 *
 * Nay mỗi dự án một document riêng: `draco-project-extras-v2:<mã dự án>`.
 * Document cũ vẫn được đọc làm nguồn dự phòng để không mất dữ liệu đã nhập.
 */

import { doc, getDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { db } from './firebase';
import { encodeKey, engineeringStorage } from './engineeringStorage';

export const EXTRAS_LEGACY_KEY = 'draco-project-extras-v1';
export const EXTRAS_PROJECT_PREFIX = 'draco-project-extras-v2:';

export type ProjectExtras = Record<string, any>;

type Store = {
  get: (key: string, shared?: boolean) => Promise<{ key: string; value: string }>;
  set: (key: string, value: string, shared?: boolean) => Promise<unknown>;
};

export function projectExtrasKey(code: string): string {
  return EXTRAS_PROJECT_PREFIX + code;
}

function parseJson(raw: unknown): any {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Document cũ chứa tất cả dự án — chỉ còn dùng để đọc lại dữ liệu đã nhập trước đây. */
async function loadLegacy(store: Store): Promise<ProjectExtras> {
  try {
    const res = await store.get(EXTRAS_LEGACY_KEY, true);
    return parseJson(res?.value) || {};
  } catch {
    return {};
  }
}

/**
 * Đọc dữ liệu kỹ thuật của các dự án đang có.
 * Mỗi dự án đọc một document riêng; dự án chưa có document riêng thì lấy từ bản cũ.
 * Lỗi đọc được coi như "chưa có" để màn hình vẫn mở được, không xoá gì trên Firestore.
 */
export async function loadProjectExtras(codes: string[], store: Store = engineeringStorage as unknown as Store): Promise<ProjectExtras> {
  const legacy = await loadLegacy(store);
  const entries = await Promise.all(
    codes.map(async (code): Promise<[string, any]> => {
      if (!code) return [code, null];
      try {
        const res = await store.get(projectExtrasKey(code), true);
        const rieng = parseJson(res?.value);
        return [code, rieng ?? legacy[code] ?? null];
      } catch {
        return [code, legacy[code] ?? null];
      }
    })
  );

  const map: ProjectExtras = {};
  entries.forEach(([code, value]) => {
    if (code && value) map[code] = value;
  });
  return map;
}

/**
 * Ghi phần của MỘT dự án. Không đụng tới document của dự án khác nên không thể
 * ghi đè dữ liệu người khác vừa nhập. Lỗi được ném ra cho màn hình báo lại,
 * tuyệt đối không nuốt lặng lẽ.
 */
export async function saveProjectExtras(code: string, extras: any, store: Store = engineeringStorage as unknown as Store): Promise<void> {
  if (!code) throw new Error('Thiếu mã dự án nên không lưu được');
  await store.set(projectExtrasKey(code), JSON.stringify(extras ?? {}), true);
}

/* ------------------------------------------------------------------
   ĐỒNG BỘ REALTIME + CHỐNG GHI ĐÈ

   Mỗi dự án một document `engineeringStore/draco-project-extras-v2:<mã dự án>`
   (id mã hoá như engineeringStorage). Document có `updatedAt` (ms) làm mốc phiên bản:
   người đọc giữ mốc đã đọc, khi ghi phải gửi kèm mốc đó — nếu document đã bị người khác
   ghi sau mốc ấy thì transaction KHÔNG ghi và báo xung đột, tránh mất dữ liệu.
   ------------------------------------------------------------------ */

function docRef(code: string) {
  return doc(db, 'engineeringStore', encodeKey(projectExtrasKey(code)));
}

export interface ProjectExtrasDoc {
  /** null: dự án chưa có document riêng */
  extras: any | null;
  /** mốc cập nhật (ms) của document — 0 khi chưa có */
  updatedAt: number;
}

/** Đọc document của MỘT dự án kèm mốc cập nhật. */
export async function getProjectExtras(code: string): Promise<ProjectExtrasDoc> {
  const snap = await getDoc(docRef(code));
  if (!snap.exists()) return { extras: null, updatedAt: 0 };
  const d: any = snap.data() || {};
  return { extras: parseJson(d.value), updatedAt: Number(d.updatedAt) || 0 };
}

/**
 * Đọc dữ liệu kỹ thuật của nhiều dự án + mốc cập nhật từng document.
 * Dự án chưa có document riêng thì lấy từ document gộp cũ (v1) — chỉ đọc.
 */
export async function loadProjectExtrasVaMoc(codes: string[], store: Store = engineeringStorage as unknown as Store): Promise<{ extras: ProjectExtras; moc: Record<string, number> }> {
  const legacy = await loadLegacy(store);
  const extras: ProjectExtras = {};
  const moc: Record<string, number> = {};
  await Promise.all(codes.filter(Boolean).map(async (code) => {
    try {
      const r = await getProjectExtras(code);
      moc[code] = r.updatedAt;
      const gt = r.extras ?? legacy[code] ?? null;
      if (gt) extras[code] = gt;
    } catch {
      moc[code] = 0;
      if (legacy[code]) extras[code] = legacy[code];
    }
  }));
  return { extras, moc };
}

/**
 * Nghe realtime document của MỘT dự án — người khác lưu là máy này thấy ngay.
 * Trả về hàm huỷ đăng ký.
 */
export function watchProjectExtras(
  code: string,
  onData: (extras: any | null, updatedAt: number) => void,
  onError?: (e: any) => void,
): () => void {
  if (!code) return () => {};
  return onSnapshot(
    docRef(code),
    (snap) => {
      if (!snap.exists()) { onData(null, 0); return; }
      const d: any = snap.data() || {};
      onData(parseJson(d.value), Number(d.updatedAt) || 0);
    },
    (e) => onError?.(e),
  );
}

/**
 * Ghi phần dữ liệu của MỘT dự án trong transaction.
 * `moLucDaDoc` là `updatedAt` của document tại lúc người dùng đọc dữ liệu.
 * Nếu document hiện tại đã khác mốc đó (người khác vừa lưu) → ném lỗi `code = 'xung_dot'`
 * và KHÔNG ghi gì, để nơi gọi nạp lại bản mới thay vì xoá thay đổi của người khác.
 * Trả về mốc cập nhật mới.
 */
export async function saveProjectExtrasSafe(code: string, extras: any, moLucDaDoc = 0): Promise<number> {
  if (!code) throw new Error('Thiếu mã dự án nên không lưu được');
  const ref = docRef(code);
  const chuoi = JSON.stringify(extras ?? {});
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const hienTai = snap.exists() ? Number((snap.data() as any)?.updatedAt) || 0 : 0;
    if (hienTai !== (Number(moLucDaDoc) || 0)) {
      const loi: any = new Error('Dữ liệu dự án vừa bị người khác cập nhật');
      loi.code = 'xung_dot';
      loi.capNhatMoi = hienTai;
      throw loi;
    }
    const moi = Date.now();
    tx.set(ref, { key: projectExtrasKey(code), value: chuoi, shared: true, updatedAt: moi });
    return moi;
  });
}
