/**
 * CHỨNG TỪ PHIẾU NHẬP KHO — hình ảnh hàng về, hoá đơn, phiếu giao hàng / biên bản giao nhận của NCC.
 *
 * Mỗi tệp lưu một document riêng trong `stockReceiptFiles` (ảnh nén ≤ 1800px, PDF ≤ 950 KB) để phiếu nhập
 * và sổ kho không phình to. Phiếu nhập (stockReceipts), phiếu giao nhận (goodsReceipts) và đơn đặt hàng NCC
 * (purchaseOrders) chỉ giữ danh sách { id, ten, type, nhom } để mở lại.
 */
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { xemTep } from './xemTep';
import { nenAnh } from './docAnhChuyenKhoan';

export const COL_CHUNG_TU = 'stockReceiptFiles';
const PDF_TOI_DA = 950 * 1024;

export const NHOM_CHUNG_TU = [
  { ma: 'anh_hang', ten: 'Ảnh hàng nhận' },
  { ma: 'phieu_giao', ten: 'Phiếu giao hàng / BB giao nhận' },
  { ma: 'hoa_don', ten: 'Hoá đơn' },
  { ma: 'khac', ten: 'Chứng từ khác' },
] as const;
/** Tệp đính kèm ngoài kho dùng chung nơi lưu: file báo giá NCC (chỉ lưu trữ), bản vẽ / hình ảnh vật tư yêu cầu */
export const NHOM_DINH_KEM = [
  { ma: 'bao_gia', ten: 'Báo giá NCC' },
  { ma: 'ban_ve', ten: 'Bản vẽ' },
  { ma: 'hinh_anh', ten: 'Hình ảnh' },
] as const;
export type NhomChungTu = typeof NHOM_CHUNG_TU[number]['ma'] | typeof NHOM_DINH_KEM[number]['ma'];
export const tenNhomChungTu = (ma?: string) => [...NHOM_CHUNG_TU, ...NHOM_DINH_KEM].find(n => n.ma === ma)?.ten || 'Chứng từ khác';

/** Tệp đã lưu, gắn vào phiếu */
export interface TepChungTu { id: string; ten: string; type: string; nhom: NhomChungTu; kichThuoc?: number }
/** Tệp vừa chọn, chưa lưu */
export interface TepChoLuu { ten: string; type: string; nhom: NhomChungTu; dataUrl: string; kichThuoc: number }

const laAnh = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name);
const laPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/**
 * Đọc tệp người dùng chọn: ảnh nén lại, PDF giữ nguyên (giới hạn dung lượng). Ảnh mặc định nhóm "Ảnh hàng", PDF nhóm "Hoá đơn".
 * tuyChon.nhom: ép nhóm cho mọi tệp; tuyChon.moiLoai: nhận cả Excel / Word / bản vẽ… (≤ 950 KB).
 */
export async function docTepChungTu(files: FileList | File[] | null, tuyChon: { nhom?: NhomChungTu; nhomAnh?: NhomChungTu; moiLoai?: boolean } = {}): Promise<{ moi: TepChoLuu[]; loi: string[] }> {
  const moi: TepChoLuu[] = [];
  const loi: string[] = [];
  for (const f of Array.from(files || [])) {
    try {
      if (laAnh(f)) {
        const a = await nenAnh(f, 1800, 0.8);
        moi.push({ ten: f.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', nhom: tuyChon.nhomAnh || tuyChon.nhom || 'anh_hang', dataUrl: a.dataUrl, kichThuoc: Math.round(a.base64.length * 0.75) });
      } else if (laPdf(f)) {
        if (f.size > PDF_TOI_DA) { loi.push(`${f.name}: PDF lớn hơn 950 KB — chụp ảnh từng trang hoặc nén PDF rồi tải lại`); continue; }
        const dataUrl = await new Promise<string>((ok, hong) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = hong; r.readAsDataURL(f); });
        moi.push({ ten: f.name, type: 'application/pdf', nhom: tuyChon.nhom || 'hoa_don', dataUrl, kichThuoc: f.size });
      } else if (tuyChon.moiLoai) {
        if (f.size > PDF_TOI_DA) { loi.push(`${f.name}: tệp lớn hơn 950 KB — nén lại hoặc xuất PDF rồi tải lại`); continue; }
        const dataUrl = await new Promise<string>((ok, hong) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = hong; r.readAsDataURL(f); });
        moi.push({ ten: f.name, type: f.type || 'application/octet-stream', nhom: tuyChon.nhom || 'khac', dataUrl, kichThuoc: f.size });
      } else {
        loi.push(`${f.name}: chỉ nhận ảnh hoặc PDF`);
      }
    } catch {
      loi.push(`${f.name}: không đọc được`);
    }
  }
  return { moi, loi };
}

/** Lưu các tệp vào kho chứng từ, gắn với số phiếu nhập (và số đơn NCC nếu có) */
export async function luuChungTu(ds: TepChoLuu[], gan: { maPhieu: string; soDon?: string; projectCode?: string; nguoi: string }): Promise<TepChungTu[]> {
  const ra: TepChungTu[] = [];
  try {
    for (const t of ds) {
      const r = await addDoc(collection(db, COL_CHUNG_TU), {
        dataUrl: t.dataUrl, ten: t.ten, type: t.type, nhom: t.nhom, kichThuoc: t.kichThuoc,
        maPhieu: gan.maPhieu, soDon: gan.soDon || '', projectCode: gan.projectCode || '',
        createdBy: gan.nguoi, createdAt: serverTimestamp(),
      });
      ra.push({ id: r.id, ten: t.ten, type: t.type, nhom: t.nhom, kichThuoc: t.kichThuoc });
    }
  } catch (e) {
    await xoaChungTu(ra);
    throw e;
  }
  return ra;
}

/** Gắn chứng từ đã lưu sang số phiếu chính thức (khi phát hành phiếu từ bản nháp) */
export async function ganLaiMaChungTu(ds: TepChungTu[], maPhieu: string) {
  for (const t of ds) await updateDoc(doc(db, COL_CHUNG_TU, t.id), { maPhieu }).catch(() => {});
}

/** Xoá tệp đã lưu (khi phiếu không ghi được) */
export async function xoaChungTu(ds: TepChungTu[]) {
  for (const t of ds) await deleteDoc(doc(db, COL_CHUNG_TU, t.id)).catch(() => {});
}

/** Tải chứng từ của một phiếu nhập (kèm nội dung để xem) */
export async function taiChungTu(maPhieu: string): Promise<Array<TepChungTu & { dataUrl: string }>> {
  const s = await getDocs(query(collection(db, COL_CHUNG_TU), where('maPhieu', '==', maPhieu)));
  return s.docs.map(d => {
    const x: any = d.data();
    return { id: d.id, ten: x.ten || 'tep', type: x.type || '', nhom: x.nhom || 'khac', kichThuoc: x.kichThuoc, dataUrl: x.dataUrl || '' };
  });
}

/** Mở tệp trong cửa sổ xem chung (xem + tải về) */
export function moTepChungTu(dataUrl: string, ten = 'tep') {
  xemTep({ ten, url: dataUrl });
}

/** Mở một tệp đã lưu theo id (tệp gắn trên phiếu chỉ giữ { id, ten, type }) — xem trong app, có nút tải về */
export async function moTepTheoId(id: string, ten = 'tep') {
  const s = await getDoc(doc(db, COL_CHUNG_TU, id));
  const x = s.data() as any;
  const url = String(x?.dataUrl || '');
  if (!url) throw new Error('Không tìm thấy tệp');
  xemTep({ ten: x?.ten || ten, url, type: x?.type, nhan: x?.nhom ? tenNhomChungTu(x.nhom) : undefined });
}
