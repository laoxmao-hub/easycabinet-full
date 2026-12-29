/**
 * Đọc dữ liệu Firestore bằng service account (bỏ qua firestore.rules).
 *
 * Cách dùng:
 *   node scripts/checkFirestore.mjs                 → bảng tóm tắt toàn bộ projectConfigs
 *   node scripts/checkFirestore.mjs MEN026          → in đủ trường của dự án MEN026 + số cấu kiện
 *   node scripts/checkFirestore.mjs MEN026 --modules → in thêm 5 cấu kiện đầu của dự án
 *
 * Cần file khoá: scripts/service-account.json (tải ở Firebase Console → Project settings → Service accounts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const KEY_FILE = 'scripts/service-account.json';
const CONFIG_FILE = 'firebase-applet-config.json';

if (!existsSync(KEY_FILE)) {
  console.error(`Không thấy ${KEY_FILE}.`);
  console.error('Vào Firebase Console → Project settings → Service accounts → Generate new private key,');
  console.error(`rồi lưu file JSON thành ${KEY_FILE}.`);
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

/** Mốc dự án cũ, giống src/lib/duAnCu.ts */
const MOC_DU_AN_CU = new Date(2026, 9, 25, 0, 0, 0, 0).getTime();
const MA_DU_AN_CU = ['SHR026', '3HB1914'];

const thoiDiemTao = (d) => {
  const v = d?.createdAt;
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return 0;
};

const laCu = (d) => {
  const ma = String(d?.projectCode || '').trim().toUpperCase();
  if (MA_DU_AN_CU.includes(ma)) return true;
  const t = thoiDiemTao(d);
  return t > 0 && t < MOC_DU_AN_CU;
};

const ngay = (v) => {
  const t = thoiDiemTao({ createdAt: v });
  if (!t) return '—';
  return new Date(t).toLocaleString('vi-VN');
};

const [maCanTim, ...co] = process.argv.slice(2);
const inCauKien = co.includes('--modules');

const snap = await db.collection('projectConfigs').get();
const ds = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
ds.sort((a, b) => String(a.projectCode || '').localeCompare(String(b.projectCode || '')));

if (!maCanTim) {
  console.log(`Tổng ${ds.length} dự án trong projectConfigs (database ${databaseId || '(default)'})`);
  console.log('MÃ'.padEnd(22), 'CŨ', '  HOÀN TẤT', ' ĐÃ LÊN ĐƠN', ' CREATEDAT');
  for (const d of ds) {
    console.log(
      String(d.projectCode || '(trống)').padEnd(22),
      laCu(d) ? 'cũ ' : 'mới',
      ` ${d.isCompleted ? ' có      ' : ' không   '}`,
      ` ${d.donHangSXLuc ? String(d.donHangSXLuc).padEnd(12) : '—           '}`,
      ngay(d.createdAt),
    );
  }
  const soCu = ds.filter(laCu).length;
  console.log(`\nCũ: ${soCu} · Đang hoạt động (theo app): ${ds.length - soCu}`);
  console.log('Ghi chú: dự án không có createdAt bị app coi là cũ.');
  process.exit(0);
}

const d = ds.find((x) => String(x.projectCode || '').toUpperCase() === String(maCanTim).toUpperCase())
  || ds.find((x) => x.id === maCanTim);
if (!d) {
  console.error(`Không có dự án ${maCanTim} trong projectConfigs.`);
  process.exit(1);
}

const modSnap = await db.collection('projectConfigs').doc(d.id).collection('modules').get();
console.log(`Dự án ${d.projectCode} (doc id ${d.id})`);
console.log(`  tên: ${d.projectName || '—'}`);
console.log(`  khách hàng: ${d.customerCode || '—'}`);
console.log(`  createdAt: ${ngay(d.createdAt)} → ${laCu(d) ? 'CŨ (bị ẩn sau nút "Hiện dự án cũ")' : 'ĐANG HOẠT ĐỘNG'}`);
console.log(`  isCompleted: ${d.isCompleted ? 'có' : 'không'}`);
console.log(`  wbsChotBoi: ${d.wbsChotBoi || '—'} · wbsChotLuc: ${d.wbsChotLuc || '—'}`);
console.log(`  donHangSXLuc: ${d.donHangSXLuc || '—'} · nguồn: ${d.donHangSXNguon || '—'}`);
console.log(`  số cấu kiện (modules): ${modSnap.size}`);
console.log('  các trường:', Object.keys(d).sort().join(', '));

if (inCauKien) {
  console.log('\n5 cấu kiện đầu:');
  modSnap.docs.slice(0, 5).forEach((m) => console.log(' -', m.id, JSON.stringify(m.data()).slice(0, 200)));
}
