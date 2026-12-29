/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { addDoc, collection, doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import type { ProjectEntry } from '../types';
import { db } from './firebase';
import { getEntryType, getQCCriteria } from './qcCriteria';

/**
 * KPI CHẤT LƯỢNG THEO KHÂU SẢN XUẤT
 *
 * Nguồn số liệu:
 *  1. Nhật ký kiểm định (qcEvents) — mỗi lần bấm lưu kết quả QC ghi thêm một dòng,
 *     không bao giờ sửa hay xoá. Giữ được cả lỗi đã sửa xong và lần kiểm đầu tiên.
 *  2. Trạng thái QC hiện tại trên từng cấu kiện (instance) — chỉ dùng cho cấu kiện
 *     chưa có dòng nhật ký nào (dữ liệu trước khi bật nhật ký). Bỏ qua các lượt
 *     "pass bù" do hệ thống tự điền vì không có ai kiểm thật.
 *
 * Chỉ tiêu mỗi khâu:
 *  - Tỷ lệ lỗi  = số lỗi ÷ số lượt kiểm trong kỳ (tính cả kiểm lại).
 *  - Đạt lần đầu (FPY) = đạt ngay lần kiểm đầu ÷ số cấu kiện kiểm lần đầu.
 *  - Lỗi tồn    = cấu kiện đang ở trạng thái lỗi, chưa kiểm lại đạt.
 *  - Điểm KPI   = 100 khi tỷ lệ lỗi ≤ mục tiêu, giảm tuyến tính về 0 tại ngưỡng tối đa.
 */

export type MaKhau = 'white' | 'paint' | 'finish' | 'pack';

export const KHAU: { ma: MaKhau; ten: string; truong: string; mau: string }[] = [
  // Màu nhận diện theo thứ tự cố định của bảng màu danh mục (đã kiểm tra mù màu)
  { ma: 'white', ten: 'Hàng trắng', truong: 'qcWhite', mau: '#2a78d6' },
  { ma: 'paint', ten: 'Hàng sơn', truong: 'qcPaint', mau: '#eb6834' },
  { ma: 'finish', ten: 'Hoàn thiện', truong: 'qcFinish', mau: '#1baf7a' },
  { ma: 'pack', ten: 'Đóng gói', truong: 'qcPack', mau: '#eda100' },
];

/* ------------------------------------------------------------------
   CẤU HÌNH MỤC TIÊU
   ------------------------------------------------------------------ */

export interface CaiDatKhau { mucTieu: number; toiDa: number; toPhuTrach: string; nguoiPhuTrach: string }
export interface CaiDatKpiQC {
  khau: Record<MaKhau, CaiDatKhau>;
  /** Điểm tối thiểu cho từng xếp loại */
  xepLoai: { A: number; B: number; C: number };
}

export const CAI_DAT_MAC_DINH: CaiDatKpiQC = {
  khau: {
    white: { mucTieu: 3, toiDa: 9, toPhuTrach: 'Tổ mộc', nguoiPhuTrach: '' },
    paint: { mucTieu: 5, toiDa: 15, toPhuTrach: 'Tổ sơn', nguoiPhuTrach: '' },
    finish: { mucTieu: 3, toiDa: 9, toPhuTrach: 'Tổ lắp ráp hoàn thiện', nguoiPhuTrach: '' },
    pack: { mucTieu: 1, toiDa: 4, toPhuTrach: 'Tổ đóng gói', nguoiPhuTrach: '' },
  },
  xepLoai: { A: 90, B: 75, C: 50 },
};

export function useCaiDatKpiQC(): CaiDatKpiQC {
  const [cd, setCd] = useState(CAI_DAT_MAC_DINH);
  useEffect(() => onSnapshot(doc(db, 'qcKpiSettings', 'chung'), s => {
    const d = (s.data() || {}) as Partial<CaiDatKpiQC>;
    setCd({
      khau: Object.fromEntries(KHAU.map(k => [k.ma, { ...CAI_DAT_MAC_DINH.khau[k.ma], ...(d.khau?.[k.ma] || {}) }])) as any,
      xepLoai: { ...CAI_DAT_MAC_DINH.xepLoai, ...(d.xepLoai || {}) },
    });
  }, err => console.error('Lỗi tải cấu hình KPI QC:', err)), []);
  return cd;
}

/** Điểm KPI 0–100 theo tỷ lệ lỗi (%) so với mục tiêu và ngưỡng tối đa */
export function diemKPI(tyLe: number, c: CaiDatKhau) {
  if (tyLe <= c.mucTieu) return 100;
  if (tyLe >= c.toiDa || c.toiDa <= c.mucTieu) return 0;
  return Math.round(100 * (c.toiDa - tyLe) / (c.toiDa - c.mucTieu));
}

export function xepLoai(diem: number, cd: CaiDatKpiQC): 'A' | 'B' | 'C' | 'D' {
  return diem >= cd.xepLoai.A ? 'A' : diem >= cd.xepLoai.B ? 'B' : diem >= cd.xepLoai.C ? 'C' : 'D';
}

/* ------------------------------------------------------------------
   GHI NHẬT KÝ KIỂM ĐỊNH (gọi từ màn Kiểm hàng)
   ------------------------------------------------------------------ */

export interface NhatKyKiemDinh {
  projectCode: string;
  moduleId: string;
  moduleCode: string;
  loai: string;
  stage: MaKhau;
  soKiem: number;
  soDat: number;
  soLoi: number;
  soKiemLanDau: number;
  soDatLanDau: number;
  instanceIds: string[];
  loiTieuChi: string[];
  nguoiKiem: string;
  ngay: string;
  luc: string;
}

const laPassBu = (f: any) => {
  const n = String(f?.notes || '').toLowerCase();
  return n.includes('pass bù') || n.includes('tự động') || f?.by === 'Hệ Thống';
};
/** Cấu kiện đã có một lần kiểm thật (đạt hoặc lỗi) ở khâu này chưa */
export const daKiemThat = (f: any) => !!f && (f.status === 'pass' || f.status === 'fail') && !laPassBu(f);

/** Tiêu chí bị đánh lỗi = tiêu chí của loại cấu kiện ở khâu đó mà người kiểm không tích đạt */
export function tieuChiLoi(entry: any, stage: MaKhau, checked: Record<string, boolean> | undefined): string[] {
  try {
    const ds = getQCCriteria(getEntryType(entry), stage) as Array<{ id: string; category: string; text: string }>;
    return ds.filter(c => !checked?.[c.id]).map(c => `${c.category}: ${String(c.text).replace(/\.$/, '')}`);
  } catch {
    return [];
  }
}

const ngayCua = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Ghi một dòng nhật ký. Không chặn việc lưu kết quả QC: lỗi ghi nhật ký chỉ báo ở console.
 */
export function ghiNhatKyKiemDinh(nk: Omit<NhatKyKiemDinh, 'ngay' | 'luc'>) {
  if (nk.soKiem <= 0) return;
  const bay = new Date();
  addDoc(collection(db, 'qcEvents'), { ...nk, ngay: ngayCua(bay), luc: bay.toISOString() })
    .catch(err => console.error('Không ghi được nhật ký kiểm định:', err));
}

/* ------------------------------------------------------------------
   GOM LƯỢT KIỂM TỪ HAI NGUỒN
   ------------------------------------------------------------------ */

export interface LuotKiem {
  stage: MaKhau; ngay: string; projectCode: string; loai: string; moduleCode: string;
  soKiem: number; soDat: number; soLoi: number; soKiemLanDau: number; soDatLanDau: number;
  loiTieuChi: string[]; nguoiKiem: string; nguon: 'nhat_ky' | 'trang_thai';
}

const docNgay = (v: any): string => {
  if (!v) return '';
  const d = typeof v?.toDate === 'function' ? v.toDate() : v?.seconds ? new Date(v.seconds * 1000) : new Date(v);
  return isNaN(d.getTime()) ? '' : ngayCua(d);
};

export function gomLuotKiem(nhatKy: NhatKyKiemDinh[], projectEntries: ProjectEntry[]) {
  const daCo = new Set<string>();
  const ds: LuotKiem[] = nhatKy.map(n => {
    n.instanceIds?.forEach(id => daCo.add(`${id}|${n.stage}`));
    return { ...n, loiTieuChi: n.loiTieuChi || [], nguon: 'nhat_ky' as const };
  });

  /** Lỗi đang tồn: cấu kiện có trạng thái lỗi ở khâu đó tại thời điểm hiện tại */
  const loiTon: Record<MaKhau, Array<{ projectCode: string; moduleCode: string; instanceId: string; ngay: string; by: string }>> =
    { white: [], paint: [], finish: [], pack: [] };

  for (const e of projectEntries as any[]) {
    const insts: any[] = Array.isArray(e.instances) ? e.instances : [];
    for (const inst of insts) {
      const id = inst.instanceId || inst.id;
      for (const k of KHAU) {
        const f = inst[k.truong];
        if (!daKiemThat(f)) continue;
        if (f.status === 'fail') loiTon[k.ma].push({ projectCode: e.projectCode, moduleCode: e.moduleCode, instanceId: id, ngay: docNgay(f.date), by: f.by || '' });
        if (daCo.has(`${id}|${k.ma}`)) continue;
        const ngay = docNgay(f.date);
        if (!ngay) continue;
        const loi = f.status === 'fail';
        ds.push({
          stage: k.ma, ngay, projectCode: e.projectCode || '', loai: getEntryType(e), moduleCode: e.moduleCode || '',
          soKiem: 1, soDat: loi ? 0 : 1, soLoi: loi ? 1 : 0, soKiemLanDau: 1, soDatLanDau: loi ? 0 : 1,
          loiTieuChi: loi ? tieuChiLoi(e, k.ma, f.checkedCriteria) : [], nguoiKiem: f.by || '', nguon: 'trang_thai',
        });
      }
    }
  }
  return { ds, loiTon };
}

/* ------------------------------------------------------------------
   TÍNH CHỈ TIÊU THEO KỲ
   ------------------------------------------------------------------ */

export interface ChiTieu {
  soKiem: number; soLoi: number; tyLe: number;
  soKiemLanDau: number; soDatLanDau: number; fpy: number | null;
}

export function tinhChiTieu(ds: LuotKiem[]): ChiTieu {
  const soKiem = ds.reduce((t, x) => t + x.soKiem, 0);
  const soLoi = ds.reduce((t, x) => t + x.soLoi, 0);
  const soKiemLanDau = ds.reduce((t, x) => t + x.soKiemLanDau, 0);
  const soDatLanDau = ds.reduce((t, x) => t + x.soDatLanDau, 0);
  return {
    soKiem, soLoi, tyLe: soKiem ? (100 * soLoi) / soKiem : 0,
    soKiemLanDau, soDatLanDau, fpy: soKiemLanDau ? (100 * soDatLanDau) / soKiemLanDau : null,
  };
}

/** Tháng 'YYYY-MM' lùi n tháng */
export const luiThang = (thang: string, n: number) => {
  const [y, m] = thang.split('-').map(Number);
  const d = new Date(y, m - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const tenThang = (thang: string) => `${thang.slice(5)}/${thang.slice(0, 4)}`;
