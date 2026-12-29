/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { xemTep } from './xemTep';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { docFileKyThuat } from './engineeringStorage';

/**
 * DỮ LIỆU SẢN XUẤT LẤY TỪ PHÂN HỆ KỸ THUẬT
 *
 * Phân hệ Quản Lý Kỹ Thuật lưu hồ sơ sản xuất của từng cấu kiện trong một
 * document khoá-giá trị của kho engineeringStore: 'draco-project-extras-v1'.
 * Giá trị là chuỗi JSON dạng { [mã dự án]: { components: [...] , ... } }.
 *
 * Mỗi cấu kiện có bốn phần hồ sơ (BOM, Checklist, Bản vẽ lắp ráp, File CNC).
 * Đủ cả bốn phần được duyệt thì hồ sơ tự phát hành (released.at có ngày),
 * đó là lúc nhà máy có dữ liệu để bắt đầu sản xuất.
 */

export const PHAN_HO_SO = [
  { key: 'bom', ten: 'BOM' },
  { key: 'checklist', ten: 'Checklist' },
  { key: 'assembly', ten: 'Bản vẽ lắp ráp' },
  { key: 'cnc', ten: 'File CNC' },
] as const;

const KHOA_HO_SO = 'draco-project-extras-v1';

export interface FileKyThuat {
  id: string;
  name: string;
  size?: number;
  uploadedAt?: string;
}

export interface CauKienSX {
  code: string;
  name: string;
  zone?: string;
  phatHanhLuc: string | null;
  phatHanhBoi: string;
  /** Trạng thái từng phần hồ sơ: not_started | in_progress | approved | changes_requested */
  phan: Record<string, string>;
  /** File đính kèm của từng phần hồ sơ: bom | checklist | assembly | cnc */
  file: Record<string, FileKyThuat[]>;
  soDuyet: number;
}

export interface DuLieuSX {
  tong: number;
  daPhatHanh: number;
  /** Số cấu kiện đã được duyệt cho từng phần hồ sơ */
  theoPhan: Record<string, number>;
  cauKien: CauKienSX[];
  /** File mô hình 3D của cả đơn hàng — Bước 4 bên kỹ thuật */
  moHinh3D: FileKyThuat[];
  /** Shop drawings đã duyệt do kỹ thuật phát hành */
  shopDrawings: FileKyThuat[];
  /** Có đủ dữ liệu để nhà máy bắt đầu sản xuất hay chưa */
  sanSang: boolean;
  /** Bước 4 — bản vẽ sản xuất: chua_co | dang_dung | cho_kiem | can_sua | da_duyet */
  banVe: { trangThai: string; daDat: number; khongDat: number; guiKiemBoi: string };
  /** BOM chính thức đã ghi đè BOM tạm: các mã cần đặt hàng thêm */
  canDatThem: Array<{ materialCode: string; materialName: string; unit: string; slTam: number; slChinh: number; chenh: number }>;
  bomChinhLuc: string;
  /** Phiên bản BOQ Nhà máy kỹ thuật đã xác nhận cập nhật hồ sơ (project.boq.daXemThayDoi) */
  boqDaXemPB: number;
}

export const duLieuSXRong = (): DuLieuSX => ({
  tong: 0, daPhatHanh: 0,
  theoPhan: Object.fromEntries(PHAN_HO_SO.map(p => [p.key, 0])),
  cauKien: [], moHinh3D: [], shopDrawings: [], sanSang: false,
  banVe: { trangThai: 'chua_co', daDat: 0, khongDat: 0, guiKiemBoi: '' },
  canDatThem: [], bomChinhLuc: '', boqDaXemPB: 0,
});

const docFile = (ds: any): FileKyThuat[] => (Array.isArray(ds) ? ds : [])
  .filter((f: any) => f && f.id)
  .map((f: any) => ({ id: String(f.id), name: String(f.name || f.id), size: Number(f.size) || 0, uploadedAt: f.uploadedAt || '' }));

function docDuLieu(raw: any): Record<string, DuLieuSX> {
  const ket: Record<string, DuLieuSX> = {};
  Object.entries(raw || {}).forEach(([maDuAn, phan]: [string, any]) => {
    const ds: any[] = Array.isArray(phan?.components) ? phan.components : [];
    const bv = phan?.banVeSanXuat || {};
    const coBanVe = (bv.files || []).length > 0 || !!bv.trangThai;
    const canDatThem = Array.isArray(phan?.bomTam?.canDatThem) ? phan.bomTam.canDatThem : [];
    const daXemPB = Number(phan?.boq?.daXemThayDoi?.phienBan) || 0;
    if (ds.length === 0 && !coBanVe && canDatThem.length === 0 && !daXemPB) return;
    const m = duLieuSXRong();
    m.boqDaXemPB = daXemPB;
    const ck = bv.checklist || {};
    m.banVe = {
      trangThai: bv.approvedAt ? 'da_duyet' : (bv.trangThai || ((bv.files || []).length ? 'dang_dung' : 'chua_co')),
      daDat: Object.values(ck).filter(v => v === true).length,
      khongDat: Object.values(ck).filter(v => v === false).length,
      guiKiemBoi: String(bv.guiKiemBoi || ''),
    };
    m.canDatThem = canDatThem;
    m.bomChinhLuc = String(phan?.bomTam?.bomChinh?.luc || '');
    m.tong = ds.length;
    m.cauKien = ds.map((c: any) => {
      const trangThai: Record<string, string> = {};
      const fileTheoPhan: Record<string, FileKyThuat[]> = {};
      let soDuyet = 0;
      PHAN_HO_SO.forEach(p => {
        const st = c?.dossier?.[p.key]?.status || 'not_started';
        trangThai[p.key] = st;
        fileTheoPhan[p.key] = docFile(c?.dossier?.[p.key]?.files);
        if (st === 'approved') { soDuyet += 1; m.theoPhan[p.key] += 1; }
      });
      const luc = c?.released?.at || null;
      if (luc) m.daPhatHanh += 1;
      return {
        code: c?.code || '',
        name: c?.name || '',
        zone: c?.zone || '',
        phatHanhLuc: luc,
        phatHanhBoi: c?.released?.by || '',
        phan: trangThai,
        file: fileTheoPhan,
        soDuyet,
      };
    });
    m.moHinh3D = docFile(phan?.banVeSanXuat?.files);
    m.shopDrawings = docFile(phan?.shopDrawings?.files);
    m.sanSang = m.daPhatHanh > 0;
    ket[maDuAn] = m;
  });
  return ket;
}

/** Theo dõi hồ sơ sản xuất của mọi dự án, cập nhật ngay khi phân hệ Kỹ thuật đổi */
export function useDuLieuSanXuat() {
  const [theoDuAn, setTheoDuAn] = useState<Record<string, DuLieuSX>>({});
  const [dangTai, setDangTai] = useState(true);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'engineeringStore', KHOA_HO_SO),
      snap => {
        try {
          const chuoi = (snap.data() as any)?.value;
          setTheoDuAn(chuoi ? docDuLieu(JSON.parse(chuoi)) : {});
        } catch (err) {
          console.error('Lỗi đọc hồ sơ sản xuất:', err);
          setTheoDuAn({});
        }
        setDangTai(false);
      },
      err => { console.error('Lỗi tải hồ sơ sản xuất:', err); setDangTai(false); }
    );
    return () => unsub();
  }, []);

  const cuaDuAn = (ma: string): DuLieuSX => theoDuAn[ma] || duLieuSXRong();
  return { theoDuAn, cuaDuAn, dangTai };
}

/** Đổi data URL thành Blob: trình duyệt chặn mở thẳng data: ở tab mới */
function dataUrlRaBlob(dataUrl: string): Blob {
  const [dau, phanDuoi] = dataUrl.split(',', 2);
  const kieu = (dau.match(/^data:([^;,]+)/) || [])[1] || 'application/octet-stream';
  if (!/;base64/i.test(dau)) {
    return new Blob([decodeURIComponent(phanDuoi || '')], { type: kieu });
  }
  const nhiPhan = atob(phanDuoi || '');
  const byte = new Uint8Array(nhiPhan.length);
  for (let i = 0; i < nhiPhan.length; i++) byte[i] = nhiPhan.charCodeAt(i);
  return new Blob([byte], { type: kieu });
}

/** Đọc nội dung file kỹ thuật và trả về địa chỉ blob tạm để xem trong app */
export async function layFileKyThuat(f: FileKyThuat): Promise<{ url: string; type: string }> {
  const duLieu = await docFileKyThuat(f.id).catch(() => '');
  if (!duLieu || typeof duLieu !== 'string') throw new Error(`Không tìm thấy file ${f.name} trên server.`);
  const blob = dataUrlRaBlob(duLieu);
  return { url: URL.createObjectURL(blob), type: blob.type };
}

/** File mô hình ba chiều thì mở bằng trình xem trong app, không tải xuống */
export const laMoHinh3D = (f: FileKyThuat) => /\.(glb|gltf)$/i.test(f?.name || '');

/**
 * Mở một file do phân hệ Kỹ thuật tải lên.
 *
 * File nằm trong kho engineeringStore dưới khoá 'draco-file:<id>', nội dung là
 * data URL. Mở trong cửa sổ xem chung: PDF, ảnh, văn bản xem ngay; mọi loại đều tải về được.
 */
export async function moFileKyThuat(f: FileKyThuat): Promise<void> {
  const duLieu: any = await docFileKyThuat(f.id);
  if (!duLieu || typeof duLieu !== 'string') throw new Error(`Không tìm thấy file ${f.name} trên server.`);
  // Xem trong cửa sổ chung (ảnh, PDF, văn bản xem ngay; loại khác có nút tải về)
  xemTep({ ten: f.name, url: duLieu });
}

/** File đính kèm của hồ sơ Quản lý dự án: nội dung nằm ở kho kỹ thuật (fileId) hoặc Hồ sơ chất lượng (qualityFileId) */
export interface TepHoSoDuAn {
  name: string;
  size?: number;
  fileId?: string;
  qualityFileId?: string;
}

export const tepCoNoiDung = (f: TepHoSoDuAn) => !!(f.fileId || f.qualityFileId);

async function docTepHoSoDuAn(f: TepHoSoDuAn): Promise<string> {
  if (f.fileId) return docFileKyThuat(f.fileId);
  if (f.qualityFileId) {
    const snap = await getDoc(doc(db, 'qualityFiles', f.qualityFileId));
    return String((snap.data() as any)?.value || '');
  }
  throw new Error(`"${f.name}" chỉ có tên, chưa có nội dung — người lập hồ sơ cần tải lại file ở Quản lý dự án.`);
}

/**
 * Mở (xem) hoặc tải về một file hồ sơ dự án — dùng ở phân hệ Kỹ thuật, Bước 2 Dữ liệu dự án.
 * Xem: cửa sổ xem chung (PDF, ảnh, văn bản xem ngay; loại khác có nút tải về).
 */
export async function moTepHoSoDuAn(f: TepHoSoDuAn, taiVe = false): Promise<void> {
  const duLieu = await docTepHoSoDuAn(f);
  if (!duLieu) throw new Error(`Không tìm thấy nội dung "${f.name}" trên server.`);
  if (!taiVe) { xemTep({ ten: f.name, url: duLieu }); return; }
  const diaChi = URL.createObjectURL(dataUrlRaBlob(duLieu));
  const a = document.createElement('a');
  a.href = diaChi; a.download = f.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(diaChi), 60000);
}
