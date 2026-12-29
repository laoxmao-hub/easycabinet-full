/**
 * Giả lập firebase/firestore cho chế độ preview.
 * Chỉ hiện thực đúng phần API mà source đang dùng.
 */
import { coll, notify, store, subscribe, ts } from './store';
import './seed';
import { batLuuDemo } from './luuDemo';

export const DELETE_FIELD = Symbol('deleteField');

/* ── Tham chiếu ── */
interface Ref {
  __type: 'doc' | 'collection';
  path: string;
  id: string;
  parentPath: string;
}

function makeRef(path: string): Ref {
  const parts = path.split('/');
  const isDoc = parts.length % 2 === 0;
  return {
    __type: isDoc ? 'doc' : 'collection',
    path,
    id: parts[parts.length - 1],
    parentPath: parts.slice(0, -1).join('/'),
  };
}

function resolvePath(first: any, segments: any[]): string {
  const base = first && first.__type ? first.path : '';
  const rest = segments.filter((s) => typeof s === 'string' && s.length > 0);
  return [base, ...rest].filter(Boolean).join('/');
}

export function collection(dbOrRef: any, ...segments: string[]) {
  return makeRef(resolvePath(dbOrRef, segments));
}

/** Gom mọi subcollection cùng tên ở mọi cấp — đủ dùng cho preview. */
export function collectionGroup(_db: any, groupId: string) {
  return { __type: 'collectionGroup', path: `__group__/${groupId}`, groupId, id: groupId, parentPath: '' };
}

export function doc(dbOrRef: any, ...segments: string[]) {
  if (dbOrRef && dbOrRef.__type === 'collection' && segments.length === 0) {
    return makeRef(`${dbOrRef.path}/auto_${Math.random().toString(36).slice(2, 10)}`);
  }
  return makeRef(resolvePath(dbOrRef, segments));
}

/* ── Ràng buộc truy vấn ── */
export const where = (field: string, op: string, value: any) => ({ kind: 'where', field, op, value });
export const orderBy = (field: string, dir: 'asc' | 'desc' = 'asc') => ({ kind: 'orderBy', field, dir });
export const limit = (n: number) => ({ kind: 'limit', n });
/** Phân trang theo con trỏ: nhận ảnh chụp tài liệu (cách phân hệ Kho dùng) */
export const startAfter = (snap: any) => ({ kind: 'startAfter', id: snap?.id });

export function query(ref: any, ...constraints: any[]) {
  return { __type: 'query', ref: ref.__type ? ref : ref.ref, constraints: [...(ref.constraints || []), ...constraints] };
}

function getField(data: any, field: string) {
  return field.split('.').reduce((o, k) => (o == null ? undefined : o[k]), data);
}

function matches(data: any, c: any): boolean {
  const v = getField(data, c.field);
  switch (c.op) {
    case '==': return v === c.value;
    case '!=': return v !== c.value;
    case '>': return v > c.value;
    case '>=': return v >= c.value;
    case '<': return v < c.value;
    case '<=': return v <= c.value;
    case 'in': return Array.isArray(c.value) && c.value.includes(v);
    case 'not-in': return Array.isArray(c.value) && !c.value.includes(v);
    case 'array-contains': return Array.isArray(v) && v.includes(c.value);
    case 'array-contains-any': return Array.isArray(v) && c.value.some((x: any) => v.includes(x));
    default: return true;
  }
}

/* ── Ảnh chụp dữ liệu ── */
function docSnap(path: string, id: string, data: DocDataOrNull) {
  return {
    id,
    ref: makeRef(path),
    exists: () => data != null,
    data: () => (data ? { ...data } : undefined),
    get: (f: string) => (data ? getField(data, f) : undefined),
  };
}
type DocDataOrNull = Record<string, any> | null | undefined;

function runQuery(q: any) {
  const ref = q.__type === 'query' ? q.ref : q;
  const constraints = q.__type === 'query' ? q.constraints : [];
  let rows: Array<{ id: string; data: any; path: string }> = [];
  if (ref.__type === 'collectionGroup') {
    for (const [path, c] of store.entries()) {
      if (path === ref.groupId || path.endsWith(`/${ref.groupId}`)) {
        for (const [id, data] of c.entries()) rows.push({ id, data, path });
      }
    }
  } else {
    for (const [id, data] of coll(ref.path).entries()) rows.push({ id, data, path: ref.path });
  }

  for (const con of constraints.filter((x: any) => x.kind === 'where')) {
    rows = rows.filter((r) => matches(r.data, con));
  }
  const ob = constraints.find((x: any) => x.kind === 'orderBy');
  if (ob) {
    rows.sort((a, b) => {
      const av = getField(a.data, ob.field);
      const bv = getField(b.data, ob.field);
      // Ngày lưu dạng Timestamp hoặc chuỗi ISO đều quy về mili-giây để so được với nhau
      const veSo = (v: any) => (v?.toMillis ? v.toMillis() : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? Date.parse(v) : v);
      const an = veSo(av);
      const bn = veSo(bv);
      if (an === bn) return 0;
      const r = an > bn ? 1 : -1;
      return ob.dir === 'desc' ? -r : r;
    });
  }
  const sa = constraints.find((x: any) => x.kind === 'startAfter');
  if (sa) {
    const i = rows.findIndex((r) => r.id === sa.id);
    rows = i >= 0 ? rows.slice(i + 1) : [];
  }
  const lim = constraints.find((x: any) => x.kind === 'limit');
  if (lim) rows = rows.slice(0, lim.n);

  const docs = rows.map((r) => docSnap(`${r.path}/${r.id}`, r.id, r.data));
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    forEach: (fn: any) => docs.forEach(fn),
    docChanges: () => docs.map((d) => ({ type: 'added', doc: d })),
    __ids: docs.map((d) => d.id),
    metadata: { fromCache: false, hasPendingWrites: false },
  };
}

/* ── Đọc ── */
export async function getDocs(q: any) {
  await tick();
  return runQuery(q);
}

export async function getDoc(ref: any) {
  await tick();
  const data = coll(ref.parentPath).get(ref.id);
  return docSnap(ref.path, ref.id, data);
}

export const getDocFromServer = getDoc;
/** Đếm số tài liệu khớp truy vấn (phân hệ Kho dùng để tính số trang sổ cái) */
export async function getCountFromServer(q: any) {
  await tick();
  const n = runQuery(q).size;
  return { data: () => ({ count: n }) };
}

/* ── Ghi ── */
function applyUpdate(target: Record<string, any>, patch: Record<string, any>) {
  for (const [k, v] of Object.entries(patch)) {
    if (v === DELETE_FIELD) {
      delete target[k];
      continue;
    }
    if (v && typeof v === 'object' && '__arrayUnion' in v) {
      const cur = Array.isArray(target[k]) ? target[k] : [];
      target[k] = [...cur, ...v.__arrayUnion.filter((x: any) => !cur.includes(x))];
      continue;
    }
    if (v && typeof v === 'object' && '__arrayRemove' in v) {
      const cur = Array.isArray(target[k]) ? target[k] : [];
      target[k] = cur.filter((x: any) => !v.__arrayRemove.includes(x));
      continue;
    }
    if (v && typeof v === 'object' && '__increment' in v) {
      target[k] = (Number(target[k]) || 0) + v.__increment;
      continue;
    }
    if (k.includes('.')) {
      const parts = k.split('.');
      let cur = target;
      for (const p of parts.slice(0, -1)) {
        if (typeof cur[p] !== 'object' || cur[p] == null) cur[p] = {};
        cur = cur[p];
      }
      cur[parts[parts.length - 1]] = v;
      continue;
    }
    target[k] = v;
  }
}

export async function setDoc(ref: any, data: any, options?: { merge?: boolean }) {
  await tick();
  const c = coll(ref.parentPath);
  if (options?.merge) {
    const cur = { ...(c.get(ref.id) || {}) };
    applyUpdate(cur, data);
    c.set(ref.id, cur);
  } else {
    c.set(ref.id, { ...data });
  }
  notify(ref.parentPath);
}

export async function updateDoc(ref: any, data: any) {
  await tick();
  const c = coll(ref.parentPath);
  const cur = { ...(c.get(ref.id) || {}) };
  applyUpdate(cur, data);
  c.set(ref.id, cur);
  notify(ref.parentPath);
}

export async function addDoc(ref: any, data: any) {
  await tick();
  const id = `gen_${Math.random().toString(36).slice(2, 11)}`;
  coll(ref.path).set(id, { ...data });
  notify(ref.path);
  return makeRef(`${ref.path}/${id}`);
}

export async function deleteDoc(ref: any) {
  await tick();
  coll(ref.parentPath).delete(ref.id);
  notify(ref.parentPath);
}

export function writeBatch(_db?: any) {
  const ops: Array<() => void> = [];
  const touched = new Set<string>();
  return {
    set(ref: any, data: any, options?: any) {
      touched.add(ref.parentPath);
      ops.push(() => {
        const c = coll(ref.parentPath);
        if (options?.merge) {
          const cur = { ...(c.get(ref.id) || {}) };
          applyUpdate(cur, data);
          c.set(ref.id, cur);
        } else c.set(ref.id, { ...data });
      });
      return this;
    },
    update(ref: any, data: any) {
      touched.add(ref.parentPath);
      ops.push(() => {
        const c = coll(ref.parentPath);
        const cur = { ...(c.get(ref.id) || {}) };
        applyUpdate(cur, data);
        c.set(ref.id, cur);
      });
      return this;
    },
    delete(ref: any) {
      touched.add(ref.parentPath);
      ops.push(() => coll(ref.parentPath).delete(ref.id));
      return this;
    },
    async commit() {
      await tick();
      ops.forEach((op) => op());
      touched.forEach((p) => notify(p));
    },
  };
}

/* ── Lắng nghe ── */
export function onSnapshot(target: any, ...rest: any[]) {
  const cb = rest.find((r) => typeof r === 'function');
  const errCb = rest.filter((r) => typeof r === 'function')[1];
  const ref = target.__type === 'query' ? target.ref : target;

  // Giữ danh sách id lần trước để suy ra added / modified / removed
  let idsTruoc: string[] | null = null;

  const emit = () => {
    try {
      if (ref.__type === 'doc') {
        cb(docSnap(ref.path, ref.id, coll(ref.parentPath).get(ref.id)));
      } else {
        const snap: any = runQuery(target);
        const idsSau: string[] = snap.__ids || [];
        const truoc = idsTruoc;
        snap.docChanges = () => {
          if (truoc === null) return idsSau.map(id => ({ type: 'added', doc: snap.docs.find((d: any) => d.id === id) }));
          const them = idsSau.filter(id => !truoc.includes(id));
          const bo = truoc.filter(id => !idsSau.includes(id));
          const giu = idsSau.filter(id => truoc.includes(id));
          return [
            ...them.map(id => ({ type: 'added', doc: snap.docs.find((d: any) => d.id === id) })),
            ...giu.map(id => ({ type: 'modified', doc: snap.docs.find((d: any) => d.id === id) })),
            ...bo.map(id => ({ type: 'removed', doc: { id, data: () => ({}), exists: () => false } })),
          ];
        };
        idsTruoc = idsSau;
        cb(snap);
      }
    } catch (e) {
      if (errCb) errCb(e);
      else console.warn('[preview] onSnapshot handler error', e);
    }
  };

  const listenPath = ref.__type === 'doc' ? ref.parentPath : ref.path;
  const unsub = subscribe(listenPath, emit);
  setTimeout(emit, 0);
  return unsub;
}

/* ── Sentinel & khởi tạo ── */
export const serverTimestamp = () => ts();
export const deleteField = () => DELETE_FIELD;
export const arrayUnion = (...items: any[]) => ({ __arrayUnion: items });
export const arrayRemove = (...items: any[]) => ({ __arrayRemove: items });
export const increment = (n: number) => ({ __increment: n });

export const Timestamp = {
  now: () => ts(),
  fromDate: (d: Date) => ts(d),
  fromMillis: (m: number) => ts(m),
};

export const initializeFirestore = () => ({ __type: 'db', path: '' });
export const getFirestore = () => ({ __type: 'db', path: '' });
export const persistentLocalCache = () => ({});
export const persistentMultipleTabManager = () => ({});
export const enableIndexedDbPersistence = async () => {};
export const connectFirestoreEmulator = () => {};

function tick() {
  return new Promise((r) => setTimeout(r, 0));
}

export { store };

// Phơi kho dữ liệu ra window để script kiểm thử đếm được bản ghi
if (typeof window !== 'undefined') { (window as any).__store = store; (window as any).__notify = notify; }

/* Bản demo: nạp dữ liệu đã lưu trên trình duyệt trước khi app hiển thị (main.tsx chờ __demoSanSang) */
(globalThis as any).__demoSanSang = batLuuDemo();
