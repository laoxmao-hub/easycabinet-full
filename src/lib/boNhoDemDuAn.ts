/**
 * Bộ nhớ đệm danh sách cấu kiện dự án (projectEntries) trên máy người dùng.
 *
 * Lưu ở IndexedDB thay cho localStorage: localStorage chỉ ~5 MB nên dữ liệu các dự án đang chạy
 * thường vượt hạn mức → ghi lỗi âm thầm, lần mở sau lại phải chờ tải toàn bộ từ Firestore.
 * Dữ liệu vẫn lưu dạng chuỗi JSON (giống bản cũ) để cách đọc lại ngày / Timestamp không đổi.
 *
 * Cách dùng: mở app hiện ngay bản đệm, rồi tải mới từ Firestore ở nền và ghi đè.
 */
import type { ProjectEntry } from '../types';

const TEN_DB = 'draco-bo-nho-dem';
const KHO = 'kv';
const KHOA = 'projectEntries';
/** Bản đệm cũ hơn mức này thì bỏ (vẫn tải mới ở nền nên chỉ để tránh hiện dữ liệu quá cũ) */
export const HAN_BO_NHO_DEM_MS = 7 * 24 * 60 * 60 * 1000;
/** Khoá localStorage của bản cũ — đọc một lần để chuyển sang rồi xoá cho nhẹ localStorage */
const KHOA_CU = 'easycabinet_project_entries_cache';
const KHOA_CU_TS = 'easycabinet_project_entries_ts';
/** Dấu thời gian lần ghi gần nhất — giữ ở localStorage để đọc đồng bộ lúc khởi động */
const KHOA_TS = 'draco_du_an_dem_ts';

let moDB: Promise<IDBDatabase | null> | null = null;
const db = (): Promise<IDBDatabase | null> => {
  if (moDB) return moDB;
  moDB = new Promise(resolve => {
    try {
      const req = indexedDB.open(TEN_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(KHO);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return moDB;
};

const docIDB = async (khoa: string): Promise<any> => {
  const d = await db();
  if (!d) return undefined;
  return new Promise(resolve => {
    try {
      const r = d.transaction(KHO, 'readonly').objectStore(KHO).get(khoa);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
};

const ghiIDB = async (khoa: string, giaTri: any): Promise<boolean> => {
  const d = await db();
  if (!d) return false;
  return new Promise(resolve => {
    try {
      const tx = d.transaction(KHO, 'readwrite');
      tx.objectStore(KHO).put(giaTri, khoa);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch { resolve(false); }
  });
};

const xoaIDB = async (khoa: string) => {
  const d = await db();
  if (!d) return;
  try { d.transaction(KHO, 'readwrite').objectStore(KHO).delete(khoa); } catch { /* bỏ qua */ }
};

const docSo = (k: string) => { try { return Number(localStorage.getItem(k) || 0); } catch { return 0; } };

/** Có bản đệm còn hạn không (đọc đồng bộ — dùng cho trạng thái ban đầu) */
export const coBoNhoDem = () => Date.now() - Math.max(docSo(KHOA_TS), docSo(KHOA_CU_TS)) <= HAN_BO_NHO_DEM_MS;

const hoiSinh = (raw: string): ProjectEntry[] | null => {
  try {
    const v = JSON.parse(raw, (_k, val) =>
      typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val) ? new Date(val) : val);
    return Array.isArray(v) ? v : null;
  } catch { return null; }
};

/** Đọc bản đệm (null nếu không có hoặc đã quá hạn) */
export async function docBoNhoDem(): Promise<ProjectEntry[] | null> {
  // Bản cũ trong localStorage: chuyển sang IndexedDB một lần rồi xoá
  try {
    const cu = localStorage.getItem(KHOA_CU);
    if (cu) {
      const ts = docSo(KHOA_CU_TS);
      localStorage.removeItem(KHOA_CU);
      localStorage.removeItem(KHOA_CU_TS);
      if (Date.now() - ts <= HAN_BO_NHO_DEM_MS) {
        await ghiIDB(KHOA, cu);
        try { localStorage.setItem(KHOA_TS, String(ts)); } catch { /* bỏ qua */ }
        return hoiSinh(cu);
      }
    }
  } catch { /* localStorage bị chặn */ }
  if (Date.now() - docSo(KHOA_TS) > HAN_BO_NHO_DEM_MS) return null;
  const raw = await docIDB(KHOA);
  return typeof raw === 'string' ? hoiSinh(raw) : null;
}

let henGhi: ReturnType<typeof setTimeout> | null = null;
let choGhi: ProjectEntry[] | null = null;
/** Ghi bản đệm — gộp các lần ghi liên tiếp trong 2 giây thành một để không chặn giao diện */
export function ghiBoNhoDem(entries: ProjectEntry[]) {
  choGhi = entries;
  if (henGhi) return;
  henGhi = setTimeout(async () => {
    henGhi = null;
    const ds = choGhi; choGhi = null;
    if (!ds) return;
    try {
      if (await ghiIDB(KHOA, JSON.stringify(ds))) localStorage.setItem(KHOA_TS, String(Date.now()));
    } catch { /* đầy bộ nhớ: bỏ qua */ }
  }, 2000);
}

/** Xoá bản đệm (máy chủ không còn dự án nào) */
export function xoaBoNhoDem() {
  choGhi = null;
  try { localStorage.removeItem(KHOA_TS); localStorage.removeItem(KHOA_CU); localStorage.removeItem(KHOA_CU_TS); } catch { /* bỏ qua */ }
  void xoaIDB(KHOA);
}
