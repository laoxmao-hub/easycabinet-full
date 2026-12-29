/**
 * packingLoadReconcile.ts — Đối chiếu kiện trong phiếu đóng gói với thông tin lên xe.
 *
 * Mục đích: tìm các kiện đã được xếp lên xe (nằm trong scanQRItems / manualItems của
 * phiếu lên hàng hoặc trong lịch sử xếp kiện) nhưng phiếu đóng gói CHƯA ghi thông tin
 * lên xe (`loaded`, `loadedPklId`, `loadedPklCode`) → báo cáo và bổ sung lại.
 */

export interface PackingLoadItem {
  id?: string;
  name?: string;
  rawQR?: string;
  cluster?: string;
  quantity?: number;
  instanceIndex?: number;
  loaded?: boolean;
  loadedBy?: string;
  loadedPklCode?: string;
  loadedPklId?: string;
}

/** Một kiện đã lên xe (nguồn: phiếu lên hàng hoặc lịch sử xếp kiện). */
export interface LoadEntryRef {
  id?: string;
  name?: string;
  rawQR?: string;
  pklId?: string;
  pklCode?: string;
  loadedBy?: string;
  loadedAt?: any;
  projectCode?: string;
}

export type LoadCheckStatus = 'synced' | 'missing' | 'not-loaded';
export type LoadMatchKey = 'id' | 'rawQR' | 'name';

export interface LoadCheckRow<T extends PackingLoadItem = PackingLoadItem> {
  item: T;
  /** synced: phiếu đóng gói đã có thông tin lên xe; missing: lên xe nhưng thiếu thông tin; not-loaded: chưa lên xe */
  status: LoadCheckStatus;
  matched?: LoadEntryRef;
  matchedBy?: LoadMatchKey;
}

export interface LoadCheckReport<T extends PackingLoadItem = PackingLoadItem> {
  rows: LoadCheckRow<T>[];
  total: number;
  synced: number;
  missing: number;
  notLoaded: number;
}

/** Bỏ hậu tố tem + chuẩn hoá rawQR: "ABC #1/6|1" → "abc|1". */
export function normalizeQrKey(value: string | undefined | null): string {
  const raw = String(value || '').trim().replace(/----.*----/, '').trim();
  if (!raw) return '';
  const instMatch = raw.match(/\|(\d+)$/);
  const basePart = instMatch ? raw.slice(0, raw.length - instMatch[0].length) : raw;
  const baseCode = basePart.replace(/\s*#\d+\/\d+$/, '').trim();
  const idx = instMatch ? instMatch[1] : (raw.includes('|') ? null : (raw.match(/#(\d+)\//)?.[1] ?? null));
  return (idx ? `${baseCode}|${idx}` : baseCode).toLowerCase();
}

/** Chuẩn hoá tên kiện để so khớp: bỏ khoảng trắng thừa, viết thường. */
export function normalizeNameKey(value: string | undefined | null): string {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Phiếu đóng gói đã có thông tin lên xe chưa? */
export function hasLoadInfo(item: PackingLoadItem | null | undefined): boolean {
  if (!item) return false;
  if (item.loaded === true) return true;
  return Boolean(String(item.loadedPklId || '').trim() || String(item.loadedPklCode || '').trim());
}

/**
 * Gộp nguồn kiện đã lên xe từ:
 *  - docs `loading` (scanQRItems + manualItems),
 *  - docs `loading_histories` (mỗi lần xếp kiện).
 */
export function collectLoadEntries(
  loadings: any[] | null | undefined,
  histories: any[] | null | undefined,
): LoadEntryRef[] {
  const entries: LoadEntryRef[] = [];
  (loadings || []).forEach((pkl: any) => {
    const push = (entry: any) => {
      if (!entry) return;
      entries.push({
        id: entry.id,
        name: entry.name,
        rawQR: entry.rawQR || entry.rawQrData || entry.rawQRCode,
        pklId: pkl?.id,
        pklCode: pkl?.pklCode,
        loadedBy: entry.loadedBy,
        loadedAt: entry.loadedAt,
        projectCode: entry.projectCode || pkl?.projectId,
      });
    };
    (pkl?.scanQRItems || []).forEach(push);
    (pkl?.manualItems || []).forEach(push);
  });
  (histories || []).forEach((h: any) => {
    if (!h) return;
    entries.push({
      id: h.packageId,
      name: h.packageName,
      rawQR: h.rawQrData,
      pklId: h.pklId,
      pklCode: h.pklCode,
      loadedBy: h.loadedBy,
      loadedAt: h.loadedAt,
      projectCode: h.projectCode,
    });
  });
  return entries;
}

/**
 * Lập báo cáo: kiện đóng gói nào đã có thông tin lên xe, kiện nào đã lên xe nhưng
 * thiếu thông tin (tìm thấy trong phiếu lên xe), kiện nào chưa lên xe.
 *
 * Khớp 1-1 (mạnh → yếu: id, rawQR, tên) để một lần xếp kiện không "phủ" nhiều kiện
 * trùng tên trong phiếu đóng gói.
 */
export function buildLoadCheckReport<T extends PackingLoadItem>(
  items: T[] | null | undefined,
  entries: LoadEntryRef[] | null | undefined,
  projectCode?: string,
): LoadCheckReport<T> {
  const list = items || [];
  const pool = (entries || []).filter(
    (e) => !projectCode || !e.projectCode || e.projectCode === projectCode,
  );

  const byId = new Map<string, LoadEntryRef>();
  const byRaw = new Map<string, LoadEntryRef>();
  const byName = new Map<string, LoadEntryRef>();
  pool.forEach((e) => {
    if (e.id) {
      const key = String(e.id);
      if (!byId.has(key)) byId.set(key, e);
    }
    const raw = normalizeQrKey(e.rawQR);
    if (raw && !byRaw.has(raw)) byRaw.set(raw, e);
    const name = normalizeNameKey(e.name);
    if (name && !byName.has(name)) byName.set(name, e);
  });

  const claimed = new Set<LoadEntryRef>();
  const rows: LoadCheckRow<T>[] = list.map((item) => {
    if (hasLoadInfo(item)) return { item, status: 'synced' };

    const idKey = item.id ? String(item.id) : '';
    const rawKey = normalizeQrKey(item.rawQR);
    const nameKey = normalizeNameKey(item.name);

    const candidates: Array<{ entry?: LoadEntryRef; key: LoadMatchKey }> = [
      { entry: idKey ? byId.get(idKey) : undefined, key: 'id' },
      { entry: rawKey ? byRaw.get(rawKey) : undefined, key: 'rawQR' },
      { entry: nameKey ? byName.get(nameKey) : undefined, key: 'name' },
    ];
    for (const candidate of candidates) {
      if (!candidate.entry || claimed.has(candidate.entry)) continue;
      claimed.add(candidate.entry);
      return { item, status: 'missing', matched: candidate.entry, matchedBy: candidate.key };
    }
    return { item, status: 'not-loaded' };
  });

  return {
    rows,
    total: rows.length,
    synced: rows.filter((r) => r.status === 'synced').length,
    missing: rows.filter((r) => r.status === 'missing').length,
    notLoaded: rows.filter((r) => r.status === 'not-loaded').length,
  };
}

/**
 * Bổ sung thông tin lên xe vào các kiện được chọn.
 * Trả về mảng items mới; kiện không có trong `selectedItemKeys` giữ nguyên.
 */
export function applyLoadInfoToItems<T extends PackingLoadItem>(
  items: T[],
  rows: LoadCheckRow<T>[],
  selectedItemKeys: Set<string>,
  defaults?: { loadedBy?: string; pklCode?: string; pklId?: string },
): { items: T[]; updated: number } {
  const infoByKey = new Map<string, { pklCode: string; pklId: string; loadedBy?: string }>();
  rows.forEach((row) => {
    if (row.status !== 'missing') return;
    const key = row.item.id || row.item.name || '';
    if (!key || !selectedItemKeys.has(key)) return;
    infoByKey.set(key, {
      pklCode: row.matched?.pklCode || defaults?.pklCode || '',
      pklId: row.matched?.pklId || defaults?.pklId || '',
      loadedBy: row.matched?.loadedBy || defaults?.loadedBy,
    });
  });

  let updated = 0;
  const next = items.map((item) => {
    const key = item.id || item.name || '';
    const info = infoByKey.get(key);
    if (!info) return item;
    updated += 1;
    return {
      ...item,
      loaded: true,
      loadedBy: info.loadedBy || item.loadedBy || '',
      loadedPklCode: info.pklCode || item.loadedPklCode || '',
      loadedPklId: info.pklId || item.loadedPklId || '',
    };
  });
  return { items: next, updated };
}
