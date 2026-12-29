import { collection, doc, getDoc, getDocs, query, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { KHO_VAT_TU } from './materialSources';

/**
 * ĐỒNG BỘ TÊN VẬT TƯ SANG CHỨNG TỪ ĐÃ PHÁT HÀNH
 *
 * Các phiếu/giao dịch lưu BẢN SAO tên vật tư tại thời điểm lập phiếu, nên khi đổi
 * tên trong "Vật tư trung tâm" thì chứng từ cũ vẫn giữ tên cũ. Hàm này cập nhật
 * lại tên theo MÃ VẬT TƯ (materialCode) — hoặc materialId khi chứng từ cũ không
 * lưu mã — cho:
 *   - kh_stockTransactions : sổ cái giao dịch kho (materialName ở cấp document)
 *   - kh_exportproposals   : phiếu yêu cầu xuất
 *   - stockIssues          : phiếu xuất kho
 *   - stockReceipts        : phiếu nhập kho
 *   - supplyRequests       : đề nghị vật tư
 *   - purchaseRequests     : đề nghị mua hàng
 *   - rfqRequests          : yêu cầu báo giá NCC
 *   - purchaseOrders       : đơn đặt hàng NCC
 *
 * Chỉ khớp theo mã/id (không khớp theo tên) để tránh sửa nhầm vật tư khác tên.
 */

/** Các collection chứa chứng từ với danh sách vật tư lồng trong field mảng. */
const DOC_COLLECTIONS = [
  'export_proposals',
  'stockIssues',
  'stockReceipts',
  'supplyRequests',
  'purchaseRequests',
  'rfqRequests',
  'purchaseOrders',
] as const;

export interface MaterialNameSyncResult {
  transactions: number; // số giao dịch sổ cái đã sửa
  tickets: number; // số chứng từ đã sửa
}

const normCode = (v: any) => String(v || '').trim().toUpperCase();

function matchesMaterial(item: any, code: string, id: string): boolean {
  if (!item || typeof item !== 'object') return false;
  const itemCode = normCode(item.materialCode);
  if (code && itemCode && itemCode === code) return true;
  const itemId = String(item.materialId || '').trim();
  if (id && itemId && itemId === id) return true;
  return false;
}

/** Sửa tên trong 1 document; trả về field mảng đã đổi (rỗng nếu không đổi). */
function patchDoc(data: Record<string, any>, code: string, id: string, newName: string): Record<string, any> {
  const patch: Record<string, any> = {};

  // Field tên ở cấp document (kh_stockTransactions, materialBOM...)
  if (matchesMaterial(data, code, id)) {
    if (data.materialName !== undefined && data.materialName !== newName) patch.materialName = newName;
    if (data.name !== undefined && data.name !== newName) patch.name = newName;
  }

  // Mảng vật tư lồng trong chứng từ (items, lines, vật tư...)
  for (const [key, value] of Object.entries(data)) {
    if (!Array.isArray(value)) continue;
    let changed = false;
    const next = value.map((row: any) => {
      if (!matchesMaterial(row, code, id)) return row;
      let nextRow = row;
      if (row.materialName !== undefined && row.materialName !== newName) {
        nextRow = { ...nextRow, materialName: newName };
      }
      // `name` trong phiếu yêu cầu xuất chính là tên vật tư
      if (row.name !== undefined && typeof row.name === 'string' && row.name !== newName) {
        nextRow = { ...nextRow, name: newName };
      }
      if (nextRow !== row) changed = true;
      return nextRow;
    });
    if (changed) patch[key] = next;
  }

  return patch;
}

export async function syncMaterialNameToDocuments(
  material: { id?: string | null; code?: string | null },
  newName: string,
): Promise<MaterialNameSyncResult> {
  const code = normCode(material?.code);
  const id = String(material?.id || '').trim();
  const name = String(newName || '').trim();
  const result: MaterialNameSyncResult = { transactions: 0, tickets: 0 };
  if (!name || (!code && !id)) return result;

  // 1. Sổ cái giao dịch — lọc theo materialCode ngay trên server
  const ledgerDocs: { ref: any; patch: Record<string, any> }[] = [];
  if (code) {
    const snap = await getDocs(query(collection(db, 'stockTransactions'), where('materialCode', '==', code)));
    snap.docs.forEach(d => {
      if (d.data().materialName === name) return;
      ledgerDocs.push({ ref: d.ref, patch: { materialName: name } });
    });
  }

  // 2. Chứng từ: danh sách vật tư nằm trong mảng nên phải đọc document rồi so mã
  const ticketDocs: { ref: any; patch: Record<string, any> }[] = [];
  for (const colName of DOC_COLLECTIONS) {
    let snap;
    try {
      snap = await getDocs(collection(db, colName));
    } catch (err) {
      console.warn(`[syncMaterialName] Không đọc được ${colName}:`, err);
      continue;
    }
    snap.docs.forEach(d => {
      const patch = patchDoc(d.data() as Record<string, any>, code, id, name);
      if (Object.keys(patch).length > 0) ticketDocs.push({ ref: d.ref, patch });
    });
  }

  // 3. Ghi theo lô 400 thao tác
  const all = [...ledgerDocs, ...ticketDocs];
  for (let i = 0; i < all.length; i += 400) {
    const batch = writeBatch(db);
    all.slice(i, i + 400).forEach(({ ref, patch }) => batch.update(ref, patch));
    await batch.commit();
  }

  result.transactions = ledgerDocs.length;
  result.tickets = ticketDocs.length;
  return result;
}
/**
 * ĐỒNG BỘ TÊN SANG BẢN GHI DANH MỤC CÙNG VẬT TƯ Ở CÁC COLLECTION KHÁC
 *
 * Một vật tư có thể tồn tại ở `kh_inventory`, `kh_materials` và `materials` với cùng
 * mã hiển thị (mã cũ → mã mới). Mỗi màn lại đọc/ưu tiên một collection khác nhau, nên
 * sửa tên ở "Vật tư trung tâm" mà bản ghi song sinh không đổi thì ô tìm kiếm xổ ra vẫn
 * là tên cũ. Hàm này cập nhật tên cho mọi bản ghi cùng vật tư (theo mã gốc hoặc mã mới).
 */
export async function syncMaterialCatalogName(
  codes: (string | null | undefined)[],
  newName: string,
  boQua?: { kho?: string | null; id?: string | null },
): Promise<number> {
  const name = String(newName || '').trim();
  const dsMa = Array.from(new Set(codes.map(normCode).filter(Boolean)));
  if (!name || dsMa.length === 0) return 0;

  const canSua = new Map<string, { ref: any; patch: Record<string, any> }>();
  const xet = (ref: any, data: any) => {
    if (!data) return;
    if (boQua?.id && ref.id === boQua.id && (!boQua.kho || ref.parent?.id === boQua.kho)) return;
    const tenCu = String(data.name ?? '').trim();
    const tenCuKhac = data.materialName !== undefined ? String(data.materialName ?? '').trim() : tenCu;
    if (tenCu === name && tenCuKhac === name) return;
    const patch: Record<string, any> = { name };
    if (data.materialName !== undefined) patch.materialName = name;
    canSua.set(ref.path, { ref, patch });
  };

  for (const kho of KHO_VAT_TU) {
    try {
      const snap = await getDocs(query(collection(db, kho), where('code', 'in', dsMa.slice(0, 10))));
      snap.docs.forEach(d => xet(d.ref, d.data()));
    } catch (err) {
      console.warn(`[syncMaterialName] Không đọc được ${kho}:`, err);
    }
    // Danh mục chuẩn dùng doc ID = mã vật tư
    for (const ma of dsMa) {
      try {
        const ref = doc(db, kho, ma);
        const snap = await getDoc(ref);
        if (snap.exists()) xet(ref, snap.data());
      } catch { /* mã không dùng làm doc ID */ }
    }
  }

  const all = [...canSua.values()];
  for (let i = 0; i < all.length; i += 400) {
    const batch = writeBatch(db);
    all.slice(i, i + 400).forEach(({ ref, patch }) => batch.update(ref, patch));
    await batch.commit();
  }
  return all.length;
}

/**
 * ĐỒNG BỘ NHÓM VẬT TƯ (category + maNhom) SANG BẢN GHI DANH MỤC CÙNG VẬT TƯ Ở CÁC
 * COLLECTION KHÁC (`kh_inventory`, `kh_materials`, `materials`…), theo mã vật tư —
 * cùng cách với `syncMaterialCatalogName`. Chỉ ghi field nào có thay đổi.
 */
export async function syncMaterialCatalogGroup(
  codes: (string | null | undefined)[],
  nhomMoi: { category?: string; maNhom?: string },
  boQua?: { kho?: string | null; id?: string | null },
): Promise<number> {
  const category = String(nhomMoi?.category ?? '').trim();
  const maNhom = String(nhomMoi?.maNhom ?? '').trim().toUpperCase();
  const dsMa = Array.from(new Set(codes.map(normCode).filter(Boolean)));
  if ((!category && !maNhom) || dsMa.length === 0) return 0;

  const canSua = new Map<string, { ref: any; patch: Record<string, any> }>();
  const xet = (ref: any, data: any) => {
    if (!data) return;
    if (boQua?.id && ref.id === boQua.id && (!boQua.kho || ref.parent?.id === boQua.kho)) return;
    const patch: Record<string, any> = {};
    if (category && String(data.category ?? '').trim() !== category) patch.category = category;
    if (maNhom && String(data.maNhom ?? '').trim().toUpperCase() !== maNhom) patch.maNhom = maNhom;
    if (Object.keys(patch).length === 0) return;
    canSua.set(ref.path, { ref, patch });
  };

  for (const kho of KHO_VAT_TU) {
    try {
      const snap = await getDocs(query(collection(db, kho), where('code', 'in', dsMa.slice(0, 10))));
      snap.docs.forEach(d => xet(d.ref, d.data()));
    } catch (err) {
      console.warn(`[syncMaterialGroup] Không đọc được ${kho}:`, err);
    }
    // Danh mục chuẩn dùng doc ID = mã vật tư
    for (const ma of dsMa) {
      try {
        const ref = doc(db, kho, ma);
        const snap = await getDoc(ref);
        if (snap.exists()) xet(ref, snap.data());
      } catch { /* mã không dùng làm doc ID */ }
    }
  }

  const all = [...canSua.values()];
  for (let i = 0; i < all.length; i += 400) {
    const batch = writeBatch(db);
    all.slice(i, i + 400).forEach(({ ref, patch }) => batch.update(ref, patch));
    await batch.commit();
  }
  return all.length;
}
