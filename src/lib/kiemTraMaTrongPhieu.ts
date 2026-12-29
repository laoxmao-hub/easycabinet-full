/**
 * CHECK MÃ VẬT TƯ ĐÃ DÙNG / CÒN LƯU Ở ĐÂU TRONG DỮ LIỆU
 *
 * Dùng cho menu chuột phải trên mã vật tư → "Check đã dùng trong dự án".
 * Chỉ dò các collection dự án / mua hàng / đóng gói / giao hàng (KHÔNG dò kho:
 * không đọc kh_inventory, kh_materials, materials, sổ kho, phiếu xuất / nhập).
 * Dò mọi field (chuỗi) trong document, cả doc id. Chỉ đọc, không ghi gì.
 */
import { collection, collectionGroup, getDocs } from 'firebase/firestore';
import { db } from './firebase';

/** Các collection trong app — dò hết để không sót nơi đang lưu mã vật tư. */
const COLLECTIONS: { collection: string; nhan: string }[] = [
  // Dự án / BOM
  { collection: 'materialBOM', nhan: 'BOM vật tư' },
  { collection: 'projectBOQ', nhan: 'BOQ dự án' },
  { collection: 'projectConfigs', nhan: 'Cấu hình dự án (BOM, WBS…)' },
  // Mua hàng (theo đề nghị / đơn của dự án)
  { collection: 'supplyRequests', nhan: 'Đề nghị vật tư' },
  { collection: 'purchaseRequests', nhan: 'Đề nghị mua hàng' },
  { collection: 'rfqRequests', nhan: 'Yêu cầu báo giá' },
  { collection: 'purchaseOrders', nhan: 'Đơn đặt hàng NCC' },
  { collection: 'goodsReceipts', nhan: 'Phiếu nhận hàng' },
  { collection: 'paymentRequests', nhan: 'Đề nghị thanh toán' },
  // Đóng gói / lên hàng / giao hàng
  { collection: 'projects', nhan: 'Dự án' },
  { collection: 'packing', nhan: 'Đóng gói' },
  { collection: 'packing_lists', nhan: 'Danh sách đóng gói' },
  { collection: 'loading', nhan: 'Lên hàng' },
  { collection: 'loading_histories', nhan: 'Lịch sử lên hàng' },
  { collection: 'shipping_orders', nhan: 'Lệnh giao hàng' },
  { collection: 'siteDeliveries', nhan: 'Giao hàng công trường' },
];

/** Các subcollection vật tư cần dò thêm (modules của projectConfigs có thể chứa mã BOM). */
const COLLECTION_GROUPS: { group: string; nhan: string }[] = [
  { group: 'modules', nhan: 'Module dự án (projectConfigs/modules)' },
];

const CHUOI_MA = (v: any) => String(v ?? '').trim().toUpperCase();

/** Dò đệ quy mọi giá trị chuỗi trong document; trả về đường dẫn field khớp (tối đa 4). */
function timTruongKhớp(o: any, ma: string, duong = '', ketQua: string[] = [], sau = 0): string[] {
  if (sau > 10 || o === null || o === undefined || ketQua.length >= 4) return ketQua;
  if (Array.isArray(o)) {
    for (let i = 0; i < o.length && ketQua.length < 4; i++) {
      timTruongKhớp(o[i], ma, `${duong}[${i}]`, ketQua, sau + 1);
    }
    return ketQua;
  }
  if (typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) {
      if (ketQua.length >= 4) break;
      const d = duong ? `${duong}.${k}` : k;
      if (typeof v === 'string') {
        if (CHUOI_MA(v).includes(ma)) ketQua.push(d);
      } else if (v && typeof v === 'object') {
        timTruongKhớp(v, ma, d, ketQua, sau + 1);
      }
    }
    return ketQua;
  }
  return ketQua;
}

/** Tên / số hiệu dễ đọc của document. */
const KHOA_NHAN = [
  'soPhieu', 'soPO', 'poNumber', 'poCode', 'soDon', 'ticketCode', 'receiptCode', 'issueCode',
  'requestCode', 'proposalCode', 'maPhieu', 'soChungTu', 'soDH', 'soDN', 'receiptCode', 'orderCode',
  'name', 'title', 'ten', 'hoTen', 'projectName', 'projectCode', 'supplierName', 'customerName', 'code',
];

function nhanCua(d: any, docId: string): string {
  for (const k of KHOA_NHAN) {
    const v = d?.[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return docId;
}

export interface NoiLuuMa {
  collection: string;
  nhan: string;
  so: number;
  /** Vài document tiêu biểu: tên / số phiếu, đường dẫn field khớp */
  viDu: { doc: string; truong: string[] }[];
}

export interface KetQuaCheckMa {
  ma: string;
  /** Thời gian chạy (mili giây) */
  thoiGianMs: number;
  /** Tổng số document có chứa mã */
  tongDoc: number;
  /** Nhóm theo collection (chỉ nhóm có >= 1 document) */
  theoNguon: NoiLuuMa[];
  /** Collection không đọc được (quyền / mạng) */
  loiDoc: string[];
}

/** Tiến độ quét: báo mỗi khi một collection quét xong (kèm kết quả ngay nếu có). */
export interface TienDoCheck {
  xong: number;
  tong: number;
  /** Kết quả của nguồn vừa quét xong (nếu có mã) */
  nguon?: NoiLuuMa;
  /** Tên collection không đọc được (nếu lỗi quyền / mạng) */
  loi?: string;
}

/**
 * Dò mã vật tư trong các collection dự án / mua hàng / đóng gói (xem COLLECTIONS).
 * `dsMaPhu` cho phép truyền thêm mã cũ / mã mới của cùng vật tư.
 * `onTienDo` được gọi ngay khi từng collection quét xong để hiện kết quả dần.
 */
export async function kiemTraMaTrongPhieu(
  ma: string,
  dsMaPhu: string[] = [],
  onTienDo?: (t: TienDoCheck) => void,
): Promise<KetQuaCheckMa> {
  const dsMa = Array.from(new Set([ma, ...dsMaPhu].map(CHUOI_MA).filter(Boolean)));
  const ketQua: KetQuaCheckMa = { ma: CHUOI_MA(ma), thoiGianMs: 0, tongDoc: 0, theoNguon: [], loiDoc: [] };
  if (dsMa.length === 0) return ketQua;
  const batDau = (typeof performance !== 'undefined' ? performance.now() : Date.now());

  const docMotNguon = async (col: string, nhan: string, layDocs: () => Promise<{ id: string; data: () => any; ref?: any }[]>) => {
    try {
      const docs = await layDocs();
      const viDu: { doc: string; truong: string[] }[] = [];
      let so = 0;
      for (const d of docs) {
        const data = d.data() as any;
        let truong: string[] = [];
        const idKhop = dsMa.some((m) => CHUOI_MA(d.id).includes(m));
        if (idKhop) truong.push('(doc id)');
        for (const m of dsMa) timTruongKhớp(data, m, '', truong);
        truong = Array.from(new Set(truong));
        if (truong.length === 0) continue;
        so++;
        if (viDu.length < 10) viDu.push({ doc: nhanCua(data, d.id), truong: truong.slice(0, 3) });
      }
      return { collection: col, nhan, so, viDu };
    } catch (err) {
      console.warn(`[kiemTraMaTrongPhieu] Không đọc được ${col}:`, err);
      return { collection: col, nhan, so: -1, viDu: [] };
    }
  };

  type Viec = { col: string; nhan: string; lay: () => Promise<{ id: string; data: () => any; ref?: any }[]> };
  const viec: Viec[] = [
    ...COLLECTIONS.map(({ collection: col, nhan }) => ({
      col, nhan, lay: async () => (await getDocs(collection(db, col))).docs as any,
    })),
    ...COLLECTION_GROUPS.map(({ group, nhan }) => ({
      col: `(sub)${group}`, nhan, lay: async () => (await getDocs(collectionGroup(db, group))).docs as any,
    })),
  ];
  const tong = viec.length;
  let xong = 0;
  const ketQuaTheoThuTu: ({ collection: string; nhan: string; so: number; viDu: { doc: string; truong: string[] }[] } | null)[] =
    new Array(tong).fill(null);

  await Promise.all(viec.map(async (v, i) => {
    const n = await docMotNguon(v.col, v.nhan, v.lay);
    ketQuaTheoThuTu[i] = n;
    xong++;
    if (n.so < 0) {
      ketQua.loiDoc.push(n.collection.replace('(sub)', ''));
      onTienDo?.({ xong, tong, loi: n.collection.replace('(sub)', '') });
    } else if (n.so > 0) {
      onTienDo?.({ xong, tong, nguon: { collection: n.collection, nhan: n.nhan, so: n.so, viDu: n.viDu } });
    } else {
      onTienDo?.({ xong, tong });
    }
  }));

  for (const n of ketQuaTheoThuTu) {
    if (!n || n.so <= 0) continue;
    ketQua.theoNguon.push({ collection: n.collection, nhan: n.nhan, so: n.so, viDu: n.viDu });
    ketQua.tongDoc += n.so;
  }
  const ketThuc = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  ketQua.thoiGianMs = Math.round(ketThuc - batDau);
  return ketQua;
}
