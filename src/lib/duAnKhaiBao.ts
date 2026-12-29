/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { db } from './firebase';
import { sapXepDuAnTheoNgayTao } from './duAnCu';
import { hienBOQNhaMay, type BanBOQNhaMay, type ThayDoiBOQ } from './boqNhaMayKT';

/**
 * QUẢN LÝ DỰ ÁN LÀ NGUỒN THÔNG TIN DỰ ÁN
 *
 * Dự án được khai báo một lần ở Quản Lý Dự Án: thông tin hợp đồng, BOQ,
 * bản vẽ thiết kế, shop drawings, spec vật liệu, timeline. Các phân hệ phía sau
 * đọc lại từ đây chứ không khai báo lại, để một dự án chỉ có một bản gốc.
 *
 * Chiều dữ liệu đi một chiều, không đọc ngược:
 *   Quản lý dự án → Quản lý kỹ thuật → Đơn hàng sản xuất → các khâu sản xuất
 */

export interface TaiLieuDuAn {
  code: string;
  name: string;
  loai: string;
  phienBan?: string;
  vatLieu?: string;
  thuongHieu?: string;
  /** File đính kèm: fileId / qualityFileId là nơi lưu nội dung để mở và tải về */
  files: Array<{ name: string; size: number; fileId?: string; qualityFileId?: string; uploadedAt?: string }>;
}

/** Dòng BOQ chỉ có khối lượng — không kèm đơn giá để giá trị dự án không lộ sang phân hệ khác. laNhom: mục cha làm tiêu đề */
interface DongBOQKhoiLuong { code: string; name: string; unit: string; quantity: number; ghiChu: string; laNhom: boolean }

export interface DuAnKhaiBao {
  id: string;
  code: string;
  name: string;
  customerCode: string;
  customerName: string;
  diaDiem: string;
  giaTriHopDong: number;
  ngayBatDau: string;
  ngayKetThuc: string;
  isCompleted: boolean;
  /** Ngày tạo dự án — dùng để xếp thứ tự danh sách dự án trong toàn app */
  createdAt?: any;
  wbsChotLuc: string;
  wbsChotBoi: string;
  /** Hồ sơ đã khai báo của dự án */
  soBOQ: number;
  giaTriBOQ: number;
  soMoc: number;
  taiLieu: TaiLieuDuAn[];
  /** Chỉ đầu mục phân bổ Nhà máy (kèm mục cha làm tiêu đề) — Kỹ thuật không làm hồ sơ cho mục Công trường */
  boqKhoiLuong: DongBOQKhoiLuong[];
  /** Phiên bản BOQ Nhà máy chụp khi chốt WBS, và thay đổi so với lần chốt trước (lib/boqNhaMayKT) */
  boqPhienBan: number;
  boqThayDoi: ThayDoiBOQ | null;
  boqNhaMayLS: BanBOQNhaMay[];
}

const chuoi = (v: any) => (v === undefined || v === null ? '' : String(v));

/** Theo dõi các dự án đã khai báo kèm thông tin hợp đồng và hồ sơ */
export function useDuAnKhaiBao() {
  const [cauHinh, setCauHinh] = useState<any[]>([]);
  const [khach, setKhach] = useState<Record<string, string>>({});
  const [boq, setBoq] = useState<any[]>([]);
  const [taiLieu, setTaiLieu] = useState<any[]>([]);
  const [moc, setMoc] = useState<Record<string, number>>({});

  useEffect(() => {
    const loi = (ten: string) => (err: any) => console.error(`Lỗi tải ${ten}:`, err);
    const u1 = onSnapshot(collection(db, 'projectConfigs'),
      s => setCauHinh(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), loi('dự án'));
    const u2 = onSnapshot(collection(db, 'customerProfiles'), s => {
      const m: Record<string, string> = {};
      s.docs.forEach(d => {
        const x = d.data() as any;
        if (x.customerCode) m[x.customerCode] = x.name || '';
      });
      setKhach(m);
    }, loi('khách hàng'));
    const u3 = onSnapshot(collection(db, 'projectBOQ'),
      s => setBoq(s.docs.map(d => d.data() as any)), loi('BOQ'));
    const u4 = onSnapshot(collection(db, 'projectDocs'),
      s => setTaiLieu(s.docs.map(d => d.data() as any)), loi('hồ sơ'));
    const u5 = onSnapshot(collection(db, 'projectTimeline'), s => {
      const m: Record<string, number> = {};
      s.docs.forEach(d => {
        const ma = (d.data() as any).projectCode;
        if (ma) m[ma] = (m[ma] || 0) + 1;
      });
      setMoc(m);
    }, loi('timeline'));
    return () => { u1(); u2(); u3(); u4(); u5(); };
  }, []);

  const duAn: DuAnKhaiBao[] = useMemo(() => cauHinh
    .filter(c => c.projectCode)
    .map(c => {
      const ma = c.projectCode;
      const dongBOQ = boq.filter(b => b.projectCode === ma);
      return {
        id: c.id,
        code: ma,
        name: c.projectName || ma,
        customerCode: chuoi(c.customerCode),
        customerName: khach[c.customerCode] || chuoi(c.customerCode),
        diaDiem: chuoi(c.diaDiem),
        giaTriHopDong: Number(c.giaTriHopDong) || 0,
        ngayBatDau: chuoi(c.ngayBatDau),
        ngayKetThuc: chuoi(c.ngayKetThuc),
        isCompleted: !!c.isCompleted,
        createdAt: c.createdAt,
        wbsChotLuc: chuoi(c.wbsChotLuc),
        wbsChotBoi: chuoi(c.wbsChotBoi),
        soBOQ: dongBOQ.length,
        giaTriBOQ: dongBOQ.reduce((a, b) => a + (Number(b.quantity) || 0) * (Number(b.unitPrice) || 0), 0),
        soMoc: moc[ma] || 0,
        taiLieu: taiLieu
          .filter(t => t.projectCode === ma)
          .map(t => ({
            code: chuoi(t.code), name: chuoi(t.name), loai: chuoi(t.loai),
            phienBan: chuoi(t.phienBan), vatLieu: chuoi(t.vatLieu), thuongHieu: chuoi(t.thuongHieu),
            files: (Array.isArray(t.files) ? t.files : []).map((f: any) => ({
              name: chuoi(f?.name), size: Number(f?.size) || 0,
              ...(f?.fileId ? { fileId: String(f.fileId) } : {}),
              ...(f?.qualityFileId ? { qualityFileId: String(f.qualityFileId) } : {}),
              uploadedAt: chuoi(f?.uploadedAt),
            })),
          })),
        boqKhoiLuong: hienBOQNhaMay(dongBOQ),
        boqPhienBan: Number(c.boqNhaMay?.phienBan) || 0,
        boqThayDoi: c.boqThayDoi && Array.isArray(c.boqThayDoi.them) ? c.boqThayDoi : null,
        boqNhaMayLS: Array.isArray(c.boqNhaMayLS) ? c.boqNhaMayLS : [],
      };
    }),
  [cauHinh, khach, boq, taiLieu, moc]);

  /** Thứ tự danh sách dự án: theo ngày tạo, cũ trước mới sau */
  const duAnTheoNgayTao = useMemo(() => sapXepDuAnTheoNgayTao(duAn), [duAn]);

  return duAnTheoNgayTao;
}
