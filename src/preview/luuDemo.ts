/**
 * GIỮ DỮ LIỆU BẢN DEMO TRÊN MÁY NGƯỜI DÙNG
 *
 * Kho dữ liệu của bản demo nằm trong bộ nhớ, tải lại trang là mất. Module này lưu từng
 * collection đã thay đổi vào IndexedDB của trình duyệt (tự động, sau mỗi lần ghi ~1 giây),
 * và nạp lại trước khi app hiển thị — tải lại trang hay mở phiên bản demo mới (cùng link)
 * vẫn còn dữ liệu đã nhập. Collection chưa từng sửa vẫn lấy từ dữ liệu nền của bản demo.
 *
 * Kèm bảng "Dữ liệu demo" (bấm nhãn phiên bản ở góc màn hình): xuất file .json để chuyển
 * sang máy khác / gửi làm dữ liệu mẫu, nhập file, xoá để về dữ liệu trống.
 * Chỉ dùng cho bản demo (được nạp qua vite.preview.config.ts → mockFirestore → seed).
 */
import { datHookGhi, notify, store, ts, type DocData } from './store';
import { laViTriGoc } from '../lib/vaiTro';
import { rutGonVatTu } from '../lib/tenVatTu';

const TEN_DB = 'easysystem-demo';
const BANG = 'kho';
const PHIEN_BAN_FILE = 1;

let dbHua: Promise<IDBDatabase | null> | null = null;
function moDB(): Promise<IDBDatabase | null> {
  if (dbHua) return dbHua;
  dbHua = new Promise(res => {
    try {
      if (typeof indexedDB === 'undefined') return res(null);
      const rq = indexedDB.open(TEN_DB, 1);
      rq.onupgradeneeded = () => { if (!rq.result.objectStoreNames.contains(BANG)) rq.result.createObjectStore(BANG); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
      rq.onblocked = () => res(null);
    } catch { res(null); }
  });
  return dbHua;
}

/* Timestamp giả lập có hàm toDate… nên đổi sang dạng thuần trước khi lưu, đọc lên thì dựng lại */
const thay = (_k: string, v: any) => (v && typeof v === 'object' && v.isPreviewTimestamp ? { __ts: v.toMillis() } : v);
const hoi = (_k: string, v: any) => (v && typeof v === 'object' && typeof v.__ts === 'number' && Object.keys(v).length === 1 ? ts(v.__ts) : v);
const maHoa = (c: Map<string, DocData>) => JSON.stringify(Object.fromEntries(c), thay);
const giaiMa = (s: string) => new Map<string, DocData>(Object.entries(JSON.parse(s, hoi)));

/** Đường dẫn collection của một lần ghi (doc path → bỏ id cuối) */
const duongColl = (p: string) => { const s = p.split('/').filter(Boolean); return (s.length % 2 === 0 ? s.slice(0, -1) : s).join('/'); };

let daHienThi = false;
let trangThai: { daLuu: boolean; soColl: number; luc: number } = { daLuu: false, soColl: 0, luc: 0 };
const ban = new Set<string>();
let hen: any = null;

async function ghiNgay() {
  hen = null;
  if (!ban.size) return;
  const ds = [...ban]; ban.clear();
  const db = await moDB();
  if (!db) return;
  try {
    const tx = db.transaction(BANG, 'readwrite');
    const bang = tx.objectStore(BANG);
    ds.forEach(p => bang.put(maHoa(store.get(p) || new Map()), p));
    bang.put(Date.now(), '__luc');
    await new Promise<void>((ok, loi) => { tx.oncomplete = () => ok(); tx.onerror = () => loi(tx.error); tx.onabort = () => loi(tx.error); });
    trangThai = { daLuu: true, soColl: Math.max(trangThai.soColl, ds.length), luc: Date.now() };
    capNhatNhan();
  } catch (e) { console.warn('[demo] không lưu được dữ liệu', e); ds.forEach(p => ban.add(p)); }
}

function danhDau(path: string) {
  const c = duongColl(path);
  if (!c) return;
  ban.add(c);
  if (!hen) hen = setTimeout(ghiNgay, 1000);
}

/** Nạp dữ liệu đã lưu đè lên dữ liệu nền — chạy trước khi app hiển thị */
async function napDaLuu() {
  const db = await moDB();
  if (!db) return;
  try {
    const tx = db.transaction(BANG, 'readonly');
    const bang = tx.objectStore(BANG);
    const [khoa, giaTri] = await Promise.all([
      new Promise<IDBValidKey[]>((ok, loi) => { const r = bang.getAllKeys(); r.onsuccess = () => ok(r.result); r.onerror = () => loi(r.error); }),
      new Promise<any[]>((ok, loi) => { const r = bang.getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => loi(r.error); }),
    ]);
    let so = 0; let luc = 0;
    const da: string[] = [];
    khoa.forEach((k, i) => {
      if (k === '__luc') { luc = Number(giaTri[i]) || 0; return; }
      if (k === '__xoaDuAn' || k === '__xoaCoCau' || k === '__xoaNCCMau' || k === '__rutGonPhu' || k === '__mauBomChinh') return;
      try { store.set(String(k), giaiMa(giaTri[i])); so += 1; da.push(String(k)); } catch { /* bỏ qua collection hỏng */ }
    });
    // Nạp chậm hơn lúc app đã hiện: báo cho các màn đang nghe để cập nhật
    if (daHienThi) da.forEach(p => notify(p));
    trangThai = { daLuu: so > 0, soColl: so, luc };
  } catch (e) { console.warn('[demo] không đọc được dữ liệu đã lưu', e); }
  try { await xoaDuAnMotLan(db); if (daHienThi) store.forEach((_c, p) => notify(p)); } catch (e) { console.warn('[demo] không xoá được dữ liệu dự án', e); }
  try { await xoaCoCauMotLan(db); if (daHienThi) store.forEach((_c, p) => notify(p)); } catch (e) { console.warn('[demo] không xoá được cơ cấu', e); }
  try { await xoaNCCMauMotLan(db); if (daHienThi) notify('suppliers'); } catch (e) { console.warn('[demo] không xoá được nhà cung cấp mẫu', e); }
  try { await rutGonTenMotLan(db); if (daHienThi) notify('materials'); } catch (e) { console.warn('[demo] không rút gọn được tên vật tư', e); }
  try { await xoaHoSoNhanSuMotLan(db); if (daHienThi) { notify('hrEmployees'); notify('users'); } } catch (e) { console.warn('[demo] không xoá được hồ sơ nhân sự', e); }
  try { await napMauBomChinhMotLan(db); } catch (e) { console.warn('[demo] không nạp được mẫu BOM tạm → BOM chính', e); }
}

/* ── Xuất / nhập / xoá ── */

function anhChup() {
  const kho: Record<string, Record<string, DocData>> = {};
  store.forEach((c, p) => { if (c.size) kho[p] = JSON.parse(maHoa(c)); });
  return { ung_dung: 'EASYSYSTEM demo', phien_ban: PHIEN_BAN_FILE, xuat_luc: new Date().toISOString(), kho };
}

async function luuFile(ten: string, blob: Blob) {
  const c = (window as any).claude;
  const dl = c?.use ? await c.use('downloads').catch(() => null) : null;
  if (dl) { await dl.save({ filename: ten, data: blob }); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = ten;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

async function xuatFile() {
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0');
  const ten = `easysystem-demo-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.json`;
  await luuFile(ten, new Blob([JSON.stringify(anhChup())], { type: 'application/json' }));
}

async function ghiToanBo(kho: Record<string, Record<string, DocData>>) {
  const db = await moDB();
  if (!db) throw new Error('Trình duyệt không cho lưu dữ liệu');
  const tx = db.transaction(BANG, 'readwrite');
  const bang = tx.objectStore(BANG);
  bang.clear();
  Object.entries(kho).forEach(([p, docs]) => bang.put(JSON.stringify(docs), p));
  bang.put(Date.now(), '__luc');
  await new Promise<void>((ok, loi) => { tx.oncomplete = () => ok(); tx.onerror = () => loi(tx.error); });
}

async function nhapFile(f: File) {
  const d = JSON.parse(await f.text());
  if (!d || typeof d.kho !== 'object') throw new Error('File không đúng định dạng dữ liệu demo EASYSYSTEM');
  await ghiToanBo(d.kho);
  location.reload();
}

/* ── Xoá dữ liệu dự án (giữ dữ liệu nền: tài khoản, nhân sự, vật tư, NCC, khách hàng, cấu hình) ── */

/** Collection thuần dự án / chứng từ theo dự án — xoá toàn bộ */
const COLL_DU_AN = [
  'projectConfigs', 'projectBOQ', 'projectDocs', 'projectTimeline', 'project_stt_tracker', 'projects', 'salesProjects', 'kh_bomProjects',
  'materialBOM', 'engineeringStore', 'supplyRequests', 'purchaseRequests', 'purchaseOrders', 'rfqRequests', 'contracts', 'contractFiles',
  'paymentRequests', 'subcontractRequests', 'goodsReceipts', 'stockReceipts', 'stockIssues', 'stockTransactions',
  'packing', 'packing_lists', 'loading', 'loading_histories', 'shipping_orders', 'siteDeliveries', 'export_proposals', 'print_jobs', 'quick_scan_lists', 'saved_labels', 'items',
  'qc_tickets', 'customer_qc_tickets', 'qcEvents', 'qualityRecords', 'qualityFiles',
  'constructionLogs', 'constructionPhotos', 'constructionProgress', 'constructionTeam', 'scopeLines', 'notifications', 'activities',
];
/** Dữ liệu nền — giữ nguyên */
const COLL_NEN = /^(users|materials|suppliers|customers|customerProfiles|hr[A-Z]\w*|configs|qcKpiSettings|banDich|messages|private_messages|calendar_notes|test)$/;
const gocColl = (p: string) => p.split('/')[0];
const coDuAn = (d: DocData) => !!(d && (d.projectCode || d.projectId || d.maDuAn || d.duAn || d.dnttId || d.paymentRequestId));

/** Xoá dữ liệu dự án trong kho đang chạy và ghi xuống trình duyệt; trả về số chứng từ đã xoá */
function locDuLieuDuAn(): number {
  let so = 0;
  store.forEach((c, p) => {
    const goc = gocColl(p);
    if (COLL_NEN.test(goc)) return;
    if (COLL_DU_AN.includes(goc)) { if (c.size) { so += c.size; c.clear(); ban.add(p); } return; }
    // Collection dùng chung (thu chi, ngân sách, công việc…): chỉ xoá chứng từ gắn dự án
    [...c.entries()].forEach(([id, d]) => { if (coDuAn(d)) { c.delete(id); so += 1; ban.add(p); } });
  });
  return so;
}

async function xoaDuLieuDuAn() {
  locDuLieuDuAn();
  await ghiNgay();
  location.reload();
}

/** Lần xoá dữ liệu dự án tự động theo yêu cầu (chạy một lần trên mỗi trình duyệt khi mở bản này) */
const MA_XOA_DU_AN = 'xoa-du-an-2026-11-13';
async function xoaDuAnMotLan(db: IDBDatabase) {
  if ((globalThis as any).__TEST_SEED__) return; // chạy kiểm thử với dữ liệu nạp sẵn
  const da = await new Promise<any>(ok => { try { const r = db.transaction(BANG, 'readonly').objectStore(BANG).get('__xoaDuAn'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  if (da === MA_XOA_DU_AN) return;
  const so = locDuLieuDuAn();
  await ghiNgay();
  try {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).put(MA_XOA_DU_AN, '__xoaDuAn');
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* bỏ qua */ }
  if (so) console.info(`[demo] đã xoá ${so} chứng từ dự án mẫu`);
}

/**
 * Lần xoá cơ cấu tổ chức / phân quyền tự động (một lần trên mỗi trình duyệt): danh mục bộ phận + chức vụ,
 * vị trí hệ thống tạo thêm và các mã vị trí không còn trong phần mềm khỏi ma trận phê duyệt — để tạo thủ công lại.
 */
const MA_XOA_CO_CAU = 'xoa-co-cau-2026-11-17';
async function xoaCoCauMotLan(db: IDBDatabase) {
  if ((globalThis as any).__TEST_SEED__) return;
  const da = await new Promise<any>(ok => { try { const r = db.transaction(BANG, 'readonly').objectStore(BANG).get('__xoaCoCau'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  if (da === MA_XOA_CO_CAU) return;
  const hr = store.get('hrSettings');
  if (hr) {
    hr.delete('danhMuc');
    const chung = hr.get('chung');
    if (chung) hr.set('chung', { ...chung, phongBan: [] });
    ban.add('hrSettings');
  }
  const cf = store.get('configs');
  if (cf) {
    cf.delete('viTriHeThong');
    const mt = cf.get('phanQuyenDuyet') as any;
    if (mt?.buoc) {
      const buoc = Object.fromEntries(Object.entries(mt.buoc).map(([k, v]: [string, any]) => [k, { ...v, vaiTro: (v.vaiTro || []).filter((r: string) => laViTriGoc(r)) }]));
      cf.set('phanQuyenDuyet', { ...mt, buoc });
    }
    ban.add('configs');
  }
  await ghiNgay();
  try {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).put(MA_XOA_CO_CAU, '__xoaCoCau');
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* bỏ qua */ }
  console.info('[demo] đã xoá cơ cấu tổ chức / phân quyền để tạo lại');
}

/* ── Xoá 6 nhà cung cấp mẫu (sup_1…sup_6) một lần trên máy đã lưu dữ liệu demo cũ ──
 * Nhà cung cấp do người dùng tự thêm vẫn giữ nguyên.
 */
const MA_XOA_NCC_MAU = 'xoa-ncc-mau-2026-11-18';
async function xoaNCCMauMotLan(db: IDBDatabase) {
  if ((globalThis as any).__TEST_SEED__) return;
  const da = await new Promise<any>(ok => { try { const r = db.transaction(BANG, 'readonly').objectStore(BANG).get('__xoaNCCMau'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  if (da === MA_XOA_NCC_MAU) return;
  const ncc = store.get('suppliers');
  if (ncc) {
    ['sup_1', 'sup_2', 'sup_3', 'sup_4', 'sup_5', 'sup_6'].forEach(id => ncc.delete(id));
    ban.add('suppliers');
    await ghiNgay();
  }
  try {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).put(MA_XOA_NCC_MAU, '__xoaNCCMau');
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* bỏ qua */ }
}

/* ── Bỏ chữ "phủ" trong tên / bề mặt vật tư đã lưu trên máy (một lần) ── */
const MA_RUT_GON_PHU = 'rut-gon-phu-2026-11-18';
async function rutGonTenMotLan(db: IDBDatabase) {
  if ((globalThis as any).__TEST_SEED__) return;
  const da = await new Promise<any>(ok => { try { const r = db.transaction(BANG, 'readonly').objectStore(BANG).get('__rutGonPhu'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  if (da === MA_RUT_GON_PHU) return;
  const vt = store.get('materials');
  if (vt) {
    let n = 0;
    vt.forEach((d, id) => { const doi = rutGonVatTu(d as any); if (doi) { vt.set(id, { ...d, ...doi }); n++; } });
    if (n) { ban.add('materials'); await ghiNgay(); }
  }
  try {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).put(MA_RUT_GON_PHU, '__rutGonPhu');
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* bỏ qua */ }
}

async function xoaDaLuu() {
  const db = await moDB();
  if (db) {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).clear();
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  }
  location.reload();
}

/* ── Nhãn phiên bản + bảng điều khiển nhỏ ── */

function nhanTrangThai() {
  return 'TỰ LƯU TRÊN MÁY';
}

function capNhatNhan() {
  const el = document.getElementById('demo-phienban');
  if (el) el.textContent = (el.textContent || '').replace(/·.*$/, `· ${nhanTrangThai()}`);
  const tt = document.getElementById('demo-dl-tt');
  if (tt) tt.textContent = moTaTrangThai();
}

function moTaTrangThai() {
  if (!trangThai.daLuu) return 'Chưa có dữ liệu lưu trên máy này. Mọi thay đổi sẽ tự lưu.';
  const luc = trangThai.luc ? new Date(trangThai.luc).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '';
  return `Dữ liệu đang lưu trên trình duyệt này${luc ? ` · lần lưu gần nhất ${luc}` : ''}. Tải lại trang hay mở phiên bản mới (cùng link) vẫn còn.`;
}

function moMenu() {
  if (document.getElementById('demo-dl')) { document.getElementById('demo-dl')!.remove(); return; }
  const hop = document.createElement('div');
  hop.id = 'demo-dl';
  hop.setAttribute('style', 'position:fixed;right:12px;bottom:44px;z-index:2147483647;width:300px;max-width:calc(100vw - 24px);background:#fff;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 10px 30px rgba(15,23,42,.18);padding:14px;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#0f172a');
  const nut = 'display:block;width:100%;text-align:left;margin-top:6px;padding:8px 10px;border-radius:8px;border:1px solid #e2e8f0;background:#fff;color:#334155;font-weight:700;font-size:12px;cursor:pointer';
  hop.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <b style="font-size:12px;letter-spacing:.5px;text-transform:uppercase">Dữ liệu demo</b>
      <button id="demo-dl-dong" style="border:0;background:none;font-size:16px;cursor:pointer;color:#64748b">×</button>
    </div>
    <div id="demo-dl-tt" style="font-size:12px;color:#475569"></div>
    <button id="demo-dl-mau" style="${nut};color:#047857;border-color:#a7f3d0;background:#ecfdf5">Nạp dữ liệu mẫu cho tất cả phân hệ</button>
    <button id="demo-dl-xoamau" style="${nut}">Xoá dữ liệu mẫu (giữ dữ liệu tự nhập)</button>
    <button id="demo-dl-xuat" style="${nut}">Xuất file dữ liệu (.json)</button>
    <button id="demo-dl-nhap" style="${nut}">Nhập file dữ liệu…</button>
    <button id="demo-dl-xoada" style="${nut};color:#be123c;border-color:#fecdd3">Xoá dữ liệu dự án (giữ nhân sự, vật tư, NCC…)</button>
    <button id="demo-dl-xoa" style="${nut};color:#be123c;border-color:#fecdd3">Xoá toàn bộ dữ liệu đã lưu</button>
    <div id="demo-dl-tb" style="font-size:11px;color:#64748b;margin-top:8px">Dữ liệu chỉ nằm trên trình duyệt này. Muốn dùng ở máy khác hoặc gửi làm dữ liệu mẫu cho bản demo, hãy xuất file.</div>
    <input id="demo-dl-file" type="file" accept=".json,application/json" style="display:none">`;
  document.body.appendChild(hop);
  const tb = (s: string, loi = false) => { const e = document.getElementById('demo-dl-tb')!; e.textContent = s; e.style.color = loi ? '#be123c' : '#047857'; };
  capNhatNhan();
  document.getElementById('demo-dl-dong')!.onclick = () => hop.remove();
  // Dữ liệu mẫu toàn hệ thống: Kinh doanh, Dự án, Sản xuất, Cung ứng, Tài chính, HCNS (lib/mauToanHeThong.ts)
  document.getElementById('demo-dl-mau')!.onclick = async () => {
    try {
      tb('Đang nạp dữ liệu mẫu…');
      const { napMauToanHeThong } = await import('./mauToanHeThong');
      const so = await napMauToanHeThong();
      const { napMauTaiChinh } = await import('../taiChinh/mauTC');
      await napMauTaiChinh(); // khoản vay, hợp đồng có đợt TT, dự trù dòng tiền
      await ghiNgay();
      tb(`Đã nạp ${so} chứng từ mẫu — đang tải lại…`);
      setTimeout(() => location.reload(), 600);
    } catch (e) { console.error(e); tb('Không nạp được dữ liệu mẫu.', true); }
  };
  let xacNhanMau = false;
  const nutXoaMau = document.getElementById('demo-dl-xoamau') as HTMLButtonElement;
  nutXoaMau.onclick = async () => {
    if (!xacNhanMau) { xacNhanMau = true; nutXoaMau.textContent = 'Bấm lần nữa để xoá dữ liệu mẫu'; return; }
    try {
      tb('Đang xoá dữ liệu mẫu…');
      const { xoaMauToanHeThong } = await import('./mauToanHeThong');
      await xoaMauToanHeThong();
      const { xoaMauTaiChinh } = await import('../taiChinh/mauTC');
      await xoaMauTaiChinh();
      await ghiNgay();
      tb('Đã xoá dữ liệu mẫu — đang tải lại…');
      setTimeout(() => location.reload(), 600);
    } catch (e) { console.error(e); tb('Không xoá được dữ liệu mẫu.', true); }
  };
  document.getElementById('demo-dl-xuat')!.onclick = async () => {
    try { await ghiNgay(); await xuatFile(); tb('Đã xuất file dữ liệu.'); }
    catch (e: any) { tb(e?.code === 'declined' ? 'Đã huỷ lưu file.' : 'Không xuất được file trong khung xem này.', e?.code !== 'declined'); }
  };
  const inp = document.getElementById('demo-dl-file') as HTMLInputElement;
  document.getElementById('demo-dl-nhap')!.onclick = () => inp.click();
  inp.onchange = async () => {
    const f = inp.files?.[0]; if (!f) return;
    try { tb('Đang nhập…'); await nhapFile(f); } catch (e: any) { tb(e?.message || 'Không nhập được file.', true); }
  };
  let xacNhanDA = false;
  const nutXoaDA = document.getElementById('demo-dl-xoada') as HTMLButtonElement;
  nutXoaDA.onclick = async () => {
    if (!xacNhanDA) { xacNhanDA = true; nutXoaDA.textContent = 'Bấm lần nữa để xoá dữ liệu dự án — không hoàn tác được'; return; }
    await xoaDuLieuDuAn();
  };
  let xacNhan = false;
  const nutXoa = document.getElementById('demo-dl-xoa') as HTMLButtonElement;
  nutXoa.onclick = async () => {
    if (!xacNhan) { xacNhan = true; nutXoa.textContent = 'Bấm lần nữa để xoá — không hoàn tác được'; return; }
    await xoaDaLuu();
  };
}

/**
 * Trong khung xem Artifact, trình duyệt không tự tải file qua thẻ <a download>.
 * Bắt các lần tải đó (xuất Excel, PDF…) và chuyển qua quyền "downloads" của khung xem.
 */
function chuyenTaiFile() {
  const c = (window as any).claude;
  if (!c?.use) return;
  const blobTheoUrl = new Map<string, Blob>();
  const taoUrl = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (o: any) => { const u = taoUrl(o); if (o instanceof Blob) blobTheoUrl.set(u, o); return u; };
  const goc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    const href = this.href || '';
    if (!this.download || !(href.startsWith('blob:') || href.startsWith('data:'))) return goc.call(this);
    const ten = this.download; const blob = blobTheoUrl.get(href);
    (async () => {
      const dl = await c.use('downloads').catch(() => null);
      if (!dl) return goc.call(this);
      const data = blob || await (await fetch(href)).blob();
      await dl.save({ filename: ten, data }).catch((e: any) => console.warn('[demo] tải file', e?.code));
    })();
  };
}

export function batLuuDemo(): Promise<void> {
  datHookGhi(danhDau);
  try { chuyenTaiFile(); } catch { /* bỏ qua */ }
  (window as any).__moMenuDemo = moMenu;
  addEventListener('pagehide', () => { ghiNgay(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ghiNgay(); });
  const xong = napDaLuu();
  const gioiHan = new Promise<void>(ok => setTimeout(ok, 4000));
  return Promise.race([xong, gioiHan]).then(() => {
    daHienThi = true;
    const capNhat = () => capNhatNhan();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', capNhat); else capNhat();
    setTimeout(capNhat, 500);
  });
}

/* ── Xoá toàn bộ hồ sơ nhân sự (hrEmployees) một lần trên máy đã lưu dữ liệu demo cũ ──
 * Tài khoản đăng nhập giữ nguyên, chỉ bỏ liên kết tới hồ sơ đã xoá. Hồ sơ nhập sau lần xoá không bị ảnh hưởng.
 */
const MA_XOA_HO_SO_NS = 'xoa-ho-so-ns-2026-11-25';
async function xoaHoSoNhanSuMotLan(db: IDBDatabase) {
  if ((globalThis as any).__TEST_SEED__) return;
  const da = await new Promise<any>(ok => { try { const r = db.transaction(BANG, 'readonly').objectStore(BANG).get('__xoaHoSoNS'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  if (da === MA_XOA_HO_SO_NS) return;
  const nv = store.get('hrEmployees');
  const so = nv ? nv.size : 0;
  if (nv) { nv.clear(); ban.add('hrEmployees'); }
  const us = store.get('users');
  if (us) {
    us.forEach((u: any, id: string) => { if (u?.nhanVienId || u?.maNV) us.set(id, { ...u, nhanVienId: '', maNV: '' }); });
    ban.add('users');
  }
  await ghiNgay();
  try {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).put(MA_XOA_HO_SO_NS, '__xoaHoSoNS');
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* bỏ qua */ }
  if (so) console.info(`[demo] đã xoá ${so} hồ sơ nhân sự`);
}

/* ── Bổ sung / cập nhật dự án mẫu MAU-BOMCHINH (BOM tạm → BOM chính → ĐNVT) một lần cho máy đã nạp dữ liệu mẫu từ trước ──
 * Máy chưa nạp dữ liệu mẫu thì không thêm gì; bấm «Nạp dữ liệu mẫu» sẽ có luôn dự án này.
 */
const MA_MAU_BOM_CHINH = 'mau-bom-chinh-2026-12-17-xdt-qc2'; // đổi mã khi bộ mẫu thay đổi để máy đã nạp bản cũ được ghi lại
async function napMauBomChinhMotLan(db: IDBDatabase) {
  if ((globalThis as any).__TEST_SEED__) return;
  const da = await new Promise<any>(ok => { try { const r = db.transaction(BANG, 'readonly').objectStore(BANG).get('__mauBomChinh'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
  if (da === MA_MAU_BOM_CHINH) return;
  const pc = store.get('projectConfigs') as Map<string, any> | undefined;
  const coMau = !!pc && (pc.has('MAU-CANHO') || pc.has('MAU-VILLA') || pc.has('MAU-BOMCHINH'));
  if (coMau) {
    const { napMauBomChinh } = await import('./mauBomChinh');
    await napMauBomChinh();
    if (pc!.has('MAU-VILLA')) { const { napMauNganSach } = await import('./mauNganSach'); await napMauNganSach(); const { napMauXuongDoiTac } = await import('./mauXuongDoiTac'); await napMauXuongDoiTac(); }
    await ghiNgay();
    console.info('[demo] đã bổ sung dự án mẫu MAU-BOMCHINH');
  }
  try {
    const tx = db.transaction(BANG, 'readwrite');
    tx.objectStore(BANG).put(MA_MAU_BOM_CHINH, '__mauBomChinh');
    await new Promise<void>(ok => { tx.oncomplete = () => ok(); tx.onerror = () => ok(); });
  } catch { /* bỏ qua */ }
}
