/**
 * Liên kết sâu từ thông báo tới đúng tab con / chứng từ trong một màn.
 * linkTo dạng: "inventory?sub=requests&id=abc" → màn "inventory", tham số { sub, id }.
 * Màn đích gọi useLienKet(tenMan, cb): nhận liên kết đang chờ khi vừa mở, hoặc qua sự kiện khi đang mở sẵn.
 */
import { useEffect, useRef } from 'react';

export type ThamSoLienKet = Record<string, string>;

const SU_KIEN = 'lien-ket-man';
let dangCho: { man: string; ts: ThamSoLienKet } | null = null;

export function tachLienKet(linkTo: string): { man: string; ts: ThamSoLienKet } {
  const [man, chuoi = ''] = linkTo.split('?');
  const ts: ThamSoLienKet = {};
  new URLSearchParams(chuoi).forEach((v, k) => { ts[k] = v; });
  return { man, ts };
}

export function taoLienKet(man: string, ts: ThamSoLienKet): string {
  const q = new URLSearchParams(Object.entries(ts).filter(([, v]) => v)).toString();
  return q ? `${man}?${q}` : man;
}

/** Ghi nhận liên kết cho màn đích (màn có thể chưa mount — sẽ nhận khi mount). */
export function guiLienKet(man: string, ts: ThamSoLienKet) {
  if (!Object.keys(ts).length) return;
  dangCho = { man, ts };
  window.dispatchEvent(new CustomEvent(SU_KIEN, { detail: dangCho }));
}

export function useLienKet(man: string, cb: (ts: ThamSoLienKet) => void) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    const nhan = () => {
      if (dangCho && dangCho.man === man) { const ts = dangCho.ts; dangCho = null; ref.current(ts); }
    };
    nhan();
    window.addEventListener(SU_KIEN, nhan);
    return () => window.removeEventListener(SU_KIEN, nhan);
  }, [man]);
}

/** Mở một màn (kèm tham số) từ bên trong màn khác — App nghe sự kiện này và chuyển tab như khi bấm thông báo */
export const SU_KIEN_MO_MAN = 'mo-man-lien-ket';
export function moManLienKet(linkTo: string) {
  window.dispatchEvent(new CustomEvent(SU_KIEN_MO_MAN, { detail: linkTo }));
}

/** Thông báo đã đọc lưu cục bộ (dự phòng khi Firestore không cho ghi readBy). */
const khoaDaDoc = (uid: string) => `tb_da_doc_${uid}`;
export function dsDaDocCucBo(uid: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(khoaDaDoc(uid)) || '[]')); } catch { return new Set(); }
}
export function ghiDaDocCucBo(uid: string, ids: string[]) {
  try {
    const s = dsDaDocCucBo(uid); ids.forEach(i => s.add(i));
    localStorage.setItem(khoaDaDoc(uid), JSON.stringify([...s].slice(-500)));
  } catch { /* bỏ qua */ }
}
