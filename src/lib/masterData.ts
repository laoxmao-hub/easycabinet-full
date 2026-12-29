/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';

/**
 * DỮ LIỆU NỀN DÙNG CHUNG
 *
 * Mỗi mã trong hệ thống chỉ được sinh ra ở đúng một nơi, các phân hệ khác
 * chỉ tham chiếu tới. File này khai báo rõ nơi sinh và nơi tham chiếu của
 * từng loại mã, kèm bộ kiểm tra để phát hiện mã mồ côi.
 */

/* ------------------------------------------------------------------
   1. NƠI SINH MÃ — nguồn sự thật duy nhất
   ------------------------------------------------------------------ */
export const NGUON_MA = {
  customerCode: {
    ten: 'Mã khách hàng',
    collection: 'customerProfiles',
    field: 'customerCode',
    manHinh: 'Quản Lý Kinh Doanh → Dữ Liệu Khách Hàng',
  },
  projectCode: {
    ten: 'Mã dự án',
    collection: 'projectConfigs',
    field: 'projectCode',
    manHinh: 'Dự Án',
  },
  materialCode: {
    ten: 'Mã vật tư',
    collection: 'materials',
    field: 'code',
    manHinh: 'Quản Trị Hệ Thống → Danh Mục Vật Tư',
  },
  materialGroup: {
    ten: 'Mã nhóm vật tư',
    collection: 'materials',
    field: 'category',
    manHinh: 'Quản Trị Hệ Thống → Danh Mục Vật Tư',
  },
} as const;

export type LoaiMa = keyof typeof NGUON_MA;

/* ------------------------------------------------------------------
   2. NƠI THAM CHIẾU — phải khớp với nơi sinh
   ------------------------------------------------------------------ */
interface ThamChieu {
  collection: string;
  field: string;
  loaiMa: LoaiMa;
  /** Mã nằm trong mảng thay vì chuỗi đơn */
  laMang?: boolean;
  moTa: string;
}

export const THAM_CHIEU: ThamChieu[] = [
  // Mã khách hàng
  { collection: 'projectConfigs', field: 'customerCode', loaiMa: 'customerCode', moTa: 'Dự án gắn khách hàng' },
  { collection: 'materialBOM', field: 'customerCode', loaiMa: 'customerCode', moTa: 'BOM vật tư' },

  // Mã dự án
  { collection: 'packing', field: 'projectCode', loaiMa: 'projectCode', moTa: 'Phiếu đóng gói' },
  { collection: 'loading', field: 'projectCodes', loaiMa: 'projectCode', laMang: true, moTa: 'Phiếu lên hàng' },
  { collection: 'shipping_orders', field: 'projectCode', loaiMa: 'projectCode', moTa: 'Phiếu giao nhận' },
  { collection: 'qc_tickets', field: 'projectCode', loaiMa: 'projectCode', moTa: 'Phiếu kiểm QC' },
  { collection: 'materialBOM', field: 'projectCode', loaiMa: 'projectCode', moTa: 'BOM vật tư' },
  { collection: 'supplyRequests', field: 'projectCode', loaiMa: 'projectCode', moTa: 'Đề nghị cung cấp' },
  { collection: 'purchaseRequests', field: 'projectCode', loaiMa: 'projectCode', moTa: 'Đề nghị mua hàng' },
  { collection: 'goodsReceipts', field: 'projectCode', loaiMa: 'projectCode', moTa: 'Giao nhận hàng hoá' },

  // Mã vật tư
  { collection: 'materialBOM', field: 'materialCode', loaiMa: 'materialCode', moTa: 'BOM vật tư' },
  { collection: 'stockTransactions', field: 'materialCode', loaiMa: 'materialCode', moTa: 'Giao dịch kho' },
];

/* ------------------------------------------------------------------
   3. KẾT QUẢ KIỂM TRA
   ------------------------------------------------------------------ */
export interface LoiDongBo {
  loaiMa: LoaiMa;
  tenLoaiMa: string;
  maSai: string;
  collection: string;
  moTa: string;
  soBanGhi: number;
  nguonMa: string;
}

export interface KetQuaKiemTra {
  tongMa: Record<string, number>;
  loi: LoiDongBo[];
  soBanGhiDaQuet: number;
  thoiDiem: Date;
}

function chuanHoa(v: any): string {
  return String(v ?? '').trim().toUpperCase();
}

/** Nạp tập mã hợp lệ của từng loại từ nơi sinh mã */
async function napTapMaHopLe(): Promise<Record<LoaiMa, Set<string>>> {
  const ket = {} as Record<LoaiMa, Set<string>>;
  for (const key of Object.keys(NGUON_MA) as LoaiMa[]) {
    const nguon = NGUON_MA[key];
    const tap = new Set<string>();
    try {
      const snap = await getDocs(collection(db, nguon.collection));
      snap.docs.forEach(d => {
        const v = chuanHoa((d.data() as any)?.[nguon.field]);
        if (v) tap.add(v);
      });
    } catch (err) {
      console.error(`Không đọc được ${nguon.collection}:`, err);
    }
    ket[key] = tap;
  }
  return ket;
}

/**
 * Quét toàn hệ thống, tìm mã đang được tham chiếu nhưng không tồn tại ở nơi sinh.
 * Bỏ qua bản ghi để trống mã — đó là dữ liệu cũ chưa gán, không phải mã sai.
 */
export async function kiemTraDongBo(): Promise<KetQuaKiemTra> {
  const tapHopLe = await napTapMaHopLe();

  const tongMa: Record<string, number> = {};
  (Object.keys(NGUON_MA) as LoaiMa[]).forEach(k => {
    tongMa[NGUON_MA[k].ten] = tapHopLe[k].size;
  });

  // Gom lỗi theo (loại mã + mã sai + collection) để không lặp từng bản ghi
  const gom = new Map<string, LoiDongBo>();
  let soBanGhi = 0;

  for (const tc of THAM_CHIEU) {
    let snap;
    try {
      snap = await getDocs(collection(db, tc.collection));
    } catch {
      continue; // collection chưa tồn tại
    }

    snap.docs.forEach(d => {
      soBanGhi += 1;
      const data = d.data() as any;
      const giaTri = data?.[tc.field];
      const danhSach: string[] = tc.laMang
        ? (Array.isArray(giaTri) ? giaTri : [])
        : [giaTri];

      danhSach.forEach(raw => {
        const ma = chuanHoa(raw);
        if (!ma) return; // chưa gán mã, không tính là sai
        if (tapHopLe[tc.loaiMa].has(ma)) return;

        const khoa = `${tc.loaiMa}|${ma}|${tc.collection}`;
        const cu = gom.get(khoa);
        if (cu) {
          cu.soBanGhi += 1;
        } else {
          gom.set(khoa, {
            loaiMa: tc.loaiMa,
            tenLoaiMa: NGUON_MA[tc.loaiMa].ten,
            maSai: ma,
            collection: tc.collection,
            moTa: tc.moTa,
            soBanGhi: 1,
            nguonMa: NGUON_MA[tc.loaiMa].manHinh,
          });
        }
      });
    });
  }

  return {
    tongMa,
    loi: Array.from(gom.values()).sort((a, b) => b.soBanGhi - a.soBanGhi),
    soBanGhiDaQuet: soBanGhi,
    thoiDiem: new Date(),
  };
}

/* ------------------------------------------------------------------
   4. QUY TẮC SINH MÃ — dùng chung khi tạo mới
   ------------------------------------------------------------------ */
