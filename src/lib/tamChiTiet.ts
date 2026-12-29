/**
 * TẤM CHI TIẾT (hông, đáy, nóc, hậu, giằng, ván hộc…) — tra từ tem QR do plugin EasyCabinet (SketchUp) in.
 *
 * Các tấm này nằm trong thùng nên KHÔNG phải cấu kiện (module): không QC, đóng gói hay giao nhận riêng.
 * Dữ liệu ở `projectConfigs/{dự án}.rawPartsData`, tem dạng `EC1|DG|<mã dự án>|C|<mã tấm>|<số>`.
 */
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { findProjectConfigId } from './dualWrite';
import { dsFile3D } from './timFile3D';
import { CTHT_KIEN_ID_PREFIX, Ec1QrPayload } from './qrParser';

export interface TamChiTiet {
  ma: string;
  dai: number;
  rong: number;
  day: number;
  soLuong: number;
  vatLieu: string;
  tenDuAn: string;
  maDuAn: string;
  /** Thùng chứa tấm */
  maThung: string;
  cum: string;
  /** Link .glb của dự án */
  file3D: string[];
}

const gon = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().normalize('NFC').toLowerCase();

/** Tem loại C mang tên tấm. Tem kiện CTHT cùng loại C nhưng mã là id (ctht-, acc-, kien-) thì đi luồng cũ. */
export function laTemTamChiTiet(ec1: Ec1QrPayload): boolean {
  return ec1.type === 'C' && !!ec1.projectCode && ec1.code.includes('_') && !CTHT_KIEN_ID_PREFIX.test(ec1.code);
}

/** Tìm tấm trong danh sách chi tiết của dự án. Không có dự án hoặc không có tấm → null. */
export async function traTamChiTiet(maDuAn: string, maTam: string): Promise<TamChiTiet | null> {
  const id = await findProjectConfigId(maDuAn);
  if (!id) return null;
  const snap = await getDoc(doc(db, 'projectConfigs', id));
  const d = snap.data() as any;
  const tam = (Array.isArray(d?.rawPartsData) ? d.rawPartsData : []).find((p: any) => gon(p?.name) === gon(maTam));
  if (!tam) return null;
  // Mã thùng là phần đầu của mã tấm ("DAI_KIT_T1_Hông trái" → DAI_KIT_T1). Tra thẳng trong dự án vì
  // danh sách màn gọi truyền vào có thể đã lọc bớt (ví dụ chỉ còn kiện chưa QC).
  const maThung = String(tam.name).slice(0, String(tam.name).lastIndexOf('_'));
  const thung = await getDocs(query(collection(db, 'projectConfigs', id, 'modules'), where('moduleCode', '==', maThung))).catch(() => null);
  return {
    maThung,
    cum: String((thung?.docs[0]?.data() as any)?.cluster || ''),
    ma: String(tam.name),
    dai: Number(tam.width) || 0,
    rong: Number(tam.depth) || 0,
    day: Number(tam.height) || 0,
    soLuong: Number(tam.quantity) || 1,
    vatLieu: String(tam.material || ''),
    tenDuAn: String(d.projectName || ''),
    maDuAn: String(d.projectCode || maDuAn),
    file3D: dsFile3D(d),
  };
}
