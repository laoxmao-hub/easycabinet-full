/**
 * CHỈ ĐỌC — kiểm tra 2 bản ghi vật tư trùng mã hiển thị (mặc định MAT-00441 và PK-TOIN-NA-KEM).
 *
 * Cách dùng:
 *   node scripts/kiemTraVatTuTrung.mjs
 *   node scripts/kiemTraVatTuTrung.mjs MAT-00441 PK-TOIN-NA-KEM
 *
 * Cần file khoá: scripts/service-account.json (đã nằm trong .gitignore).
 */
import { existsSync, readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const KEY_FILE = 'scripts/service-account.json';
const CONFIG_FILE = 'firebase-applet-config.json';

if (!existsSync(KEY_FILE)) {
  console.error(`Không thấy ${KEY_FILE}.`);
  process.exit(1);
}

const config = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
const databaseId = config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)'
  ? config.firestoreDatabaseId
  : undefined;

const app = initializeApp({
  credential: cert(JSON.parse(readFileSync(KEY_FILE, 'utf8'))),
  projectId: config.projectId,
});
const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);

const maCanTim = process.argv.slice(2).length
  ? process.argv.slice(2).map((m) => m.trim().toUpperCase())
  : ['MAT-00441', 'PK-TOIN-NA-KEM'];

const COLL_VAT_TU = ['kh_inventory', 'kh_materials', 'materials'];

const inGon = (v) => {
  if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
  return v;
};

console.log(`Mã cần kiểm tra: ${maCanTim.join(', ')} (database ${databaseId || '(default)'})\n`);

const vatTu = [];
for (const coll of COLL_VAT_TU) {
  const snap = await db.collection(coll).get();
  for (const d of snap.docs) {
    const x = d.data();
    const code = String(x.code || '').trim().toUpperCase();
    const maMoi = String(x.maMoi || '').trim().toUpperCase();
    const maCu = String(x.maCu || '').trim().toUpperCase();
    if (maCanTim.includes(code) || maCanTim.includes(maMoi) || maCanTim.includes(d.id.toUpperCase())
      || maCanTim.some((m) => maCu.split(/[,;\n]+/).map((s) => s.trim()).includes(m))) {
      vatTu.push({ coll, id: d.id, ...x });
    }
  }
}

console.log(`=== BẢN GHI VẬT TƯ (${vatTu.length}) ===`);
for (const v of vatTu) {
  const { coll, id, ...du } = v;
  const gon = {};
  for (const [k, val] of Object.entries(du)) {
    if (val !== undefined && val !== null && String(val).trim() !== '' && !(Array.isArray(val) && !val.length)) gon[k] = inGon(val);
  }
  console.log(`\n[${coll}/${id}]`);
  console.log(JSON.stringify(gon, null, 2));
}

console.log(`\n=== GIAO DỊCH KHO LIÊN QUAN ===`);
const COLL_TX = ['stockTransactions', 'kh_stockTransactions'];
let soTx = 0;
for (const coll of COLL_TX) {
  let snap;
  try { snap = await db.collection(coll).get(); } catch (e) { console.log(`  (không đọc được ${coll}: ${e.message})`); continue; }
  for (const d of snap.docs) {
    const x = d.data();
    const code = String(x.materialCode || '').trim().toUpperCase();
    const id = String(x.materialId || '').trim().toUpperCase();
    if (maCanTim.includes(code) || maCanTim.includes(id) || vatTu.some((v) => v.id.toUpperCase() === id)) {
      soTx++;
      console.log(` [${coll}/${d.id}] ${inGon(x.createdAt)} | ${x.type} | ${x.materialCode} | ${x.unit} | SL ${x.quantity} | ${x.stockBefore} → ${x.stockAfter} | phiếu ${x.ticketCode || '—'} | ${x.createdBy || '—'}`);
    }
  }
}
if (!soTx) console.log('  (không có)');

console.log(`\n=== THAM CHIẾU Ở COLLECTION KHÁC ===`);
const ids = new Set(vatTu.map((v) => v.id));
const codes = new Set(vatTu.map((v) => String(v.code || '').toUpperCase()));
const COLL_KHAC = ['stockReceipts', 'stockIssues', 'materialBOM', 'exportRequests', 'kh_exportproposals', 'export_proposals', 'purchaseRequests', 'purchaseOrders', 'kh_inventoryLogs', 'projectConfigs'];
for (const coll of COLL_KHAC) {
  let snap;
  try { snap = await db.collection(coll).get(); } catch (e) { console.log(`  (không đọc được ${coll}: ${e.message})`); continue; }
  let dem = 0;
  for (const d of snap.docs) {
    const chuoi = JSON.stringify(d.data());
    const coMa = [...ids].some((i) => chuoi.includes(`"${i}"`)) || [...codes].some((c) => chuoi.toUpperCase().includes(c));
    if (coMa) {
      dem++;
      if (dem <= 10) console.log(`  [${coll}/${d.id}] có tham chiếu`);
    }
  }
  if (dem) console.log(`  → ${coll}: ${dem} doc\n`);
  else console.log(`  → ${coll}: 0`);
}

console.log('\nXong (chỉ đọc, không ghi gì).');
process.exit(0);
