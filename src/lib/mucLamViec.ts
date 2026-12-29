/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';

/**
 * MỤC LÀM VIỆC (checklist cá nhân)
 *
 * Mỗi mục là một danh sách việc cần làm để khỏi quên, gắn với một dự án — một cụm
 * và (không bắt buộc) một tủ trong cụm đó. Chỉ người tạo thấy mục của mình.
 *
 * Lưu chung collection `personalTasks` (rules cho phép người đăng nhập đọc/ghi) và
 * đánh dấu bằng `loai: 'checklist'` để không lẫn với việc được giao tay.
 */

export const LOAI_CHECKLIST = 'checklist';

export interface ViecTrongMuc {
  id: string;
  noiDung: string;
  xong: boolean;
  xongLuc?: string;
}

export interface MucLamViec {
  id: string;
  tieuDe: string;
  projectCode: string;
  projectName?: string;
  cluster: string;
  moduleCode?: string;
  moduleName?: string;
  nguoiTaoUid: string;
  nguoiTaoTen?: string;
  items: ViecTrongMuc[];
  createdAt?: any;
  updatedAt?: any;
}

const COL = 'personalTasks';

/** Id ngắn cho từng dòng việc trong mục */
const maDong = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Các mục làm việc của chính người đang đăng nhập, mới cập nhật lên trước */
export function useMucLamViec(uid?: string) {
  const [ds, setDs] = useState<MucLamViec[]>([]);
  const [dangTai, setDangTai] = useState(true);

  useEffect(() => {
    if (!uid) { setDs([]); setDangTai(false); return; }
    const q = query(collection(db, COL), where('nguoiTaoUid', '==', uid), where('loai', '==', LOAI_CHECKLIST));
    const unsub = onSnapshot(q,
      snap => {
        const dsMuc = snap.docs.map(d => {
          const data = d.data() as any;
          return {
            id: d.id,
            tieuDe: String(data?.tieuDe || 'Mục làm việc'),
            projectCode: String(data?.projectCode || ''),
            projectName: String(data?.projectName || ''),
            cluster: String(data?.cluster || ''),
            moduleCode: String(data?.moduleCode || ''),
            moduleName: String(data?.moduleName || ''),
            nguoiTaoUid: String(data?.nguoiTaoUid || ''),
            nguoiTaoTen: String(data?.nguoiTaoTen || ''),
            items: Array.isArray(data?.items)
              ? data.items.map((i: any) => ({
                id: String(i?.id || ''),
                noiDung: String(i?.noiDung || ''),
                xong: !!i?.xong,
                xongLuc: i?.xongLuc ? String(i.xongLuc) : '',
              })).filter((i: ViecTrongMuc) => i.id && i.noiDung)
              : [],
            createdAt: data?.createdAt,
            updatedAt: data?.updatedAt,
          } as MucLamViec;
        });
        dsMuc.sort((a, b) => {
          const ta = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
          const tb = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
          return tb - ta;
        });
        setDs(dsMuc);
        setDangTai(false);
      },
      err => {
        console.error('Lỗi tải mục làm việc:', err);
        setDs([]);
        setDangTai(false);
      });
    return () => unsub();
  }, [uid]);

  return { ds, dangTai };
}

export interface ThamSoTaoMuc {
  tieuDe: string;
  projectCode: string;
  projectName?: string;
  cluster: string;
  moduleCode?: string;
  moduleName?: string;
  nguoiTaoUid: string;
  nguoiTaoTen?: string;
  viecDauTien?: string;
}

export async function taoMucLamViec(t: ThamSoTaoMuc): Promise<string> {
  const items: ViecTrongMuc[] = t.viecDauTien && t.viecDauTien.trim()
    ? [{ id: maDong(), noiDung: t.viecDauTien.trim(), xong: false }]
    : [];
  const ref = await addDoc(collection(db, COL), {
    loai: LOAI_CHECKLIST,
    tieuDe: t.tieuDe.trim(),
    projectCode: t.projectCode,
    projectName: t.projectName || '',
    cluster: t.cluster,
    moduleCode: t.moduleCode || '',
    moduleName: t.moduleName || '',
    nguoiTaoUid: t.nguoiTaoUid,
    nguoiTaoTen: t.nguoiTaoTen || '',
    items,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

/** Ghi lại toàn bộ danh sách dòng việc của một mục */
async function ghiDong(id: string, items: ViecTrongMuc[]) {
  await updateDoc(doc(db, COL, id), { items, updatedAt: serverTimestamp() });
}

export async function themViecVaoMuc(muc: MucLamViec, noiDung: string) {
  const text = noiDung.trim();
  if (!text) return;
  await ghiDong(muc.id, [...(muc.items || []), { id: maDong(), noiDung: text, xong: false }]);
}

export async function doiXongViec(muc: MucLamViec, itemId: string, xong: boolean) {
  await ghiDong(muc.id, (muc.items || []).map(i => i.id === itemId
    ? { ...i, xong, xongLuc: xong ? new Date().toLocaleString('vi-VN') : '' }
    : i));
}

export async function xoaViecTrongMuc(muc: MucLamViec, itemId: string) {
  await ghiDong(muc.id, (muc.items || []).filter(i => i.id !== itemId));
}

export async function xoaMucLamViec(mucId: string) {
  await deleteDoc(doc(db, COL, mucId));
}
