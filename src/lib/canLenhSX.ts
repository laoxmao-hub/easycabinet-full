/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * DỰ ÁN CÓ CẦN LỆNH SẢN XUẤT KHÔNG — chỉ khi BOQ đã chốt có đầu mục lá phân bổ Nhà máy.
 *
 * Chốt WBS mới ghi sẵn `thongBaoLenhSX.soDauMuc` (có mục Nhà máy) hoặc `khongCanLenhSX: true` (toàn Công trường).
 * Dự án chốt từ bản cũ không có hai trường này → đếm thẳng đầu mục Nhà máy trong projectBOQ, để không báo
 * Kế hoạch lập lệnh cho dự án toàn bộ phân bổ Công trường.
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from './firebase';
import { chuanBoPhan, maChaCua } from './projectCodes';

/** Đếm đầu mục lá phân bổ Nhà máy theo mã dự án từ các dòng projectBOQ */
export function demMucNhaMay(dongBOQ: any[]): Map<string, number> {
  const theoDA = new Map<string, Array<{ code: string; boPhan?: string }>>();
  dongBOQ.forEach(x => {
    if (!x?.projectCode) return;
    if (!theoDA.has(x.projectCode)) theoDA.set(x.projectCode, []);
    theoDA.get(x.projectCode)!.push({ code: String(x.code || ''), boPhan: x.boPhan });
  });
  const kq = new Map<string, number>();
  theoDA.forEach((ds, pc) => {
    const cha = new Set(ds.map(x => maChaCua(x.code)).filter(Boolean));
    kq.set(pc, ds.filter(x => !cha.has(x.code) && chuanBoPhan(x.boPhan) === 'nha_may').length);
  });
  return kq;
}

/** Số đầu mục lá phân bổ Nhà máy theo mã dự án (null khi chưa tải xong) */
export function useMucNhaMayTheoDuAn(): Map<string, number> | null {
  const [m, setM] = useState<Map<string, number> | null>(null);
  useEffect(() => onSnapshot(collection(db, 'projectBOQ'), s => setM(demMucNhaMay(s.docs.map(d => d.data()))), () => setM(new Map())), []);
  return m;
}

/** Dự án đã chốt WBS và cần Kế hoạch lập lệnh sản xuất */
export function canLenhSX(h: any, mucNhaMay: Map<string, number> | null): boolean {
  if (!h?.wbsChotBoi || h?.khongCanLenhSX) return false;
  if (Number(h?.thongBaoLenhSX?.soDauMuc) > 0) return true;
  // Chốt từ bản cũ: đếm đầu mục Nhà máy trong BOQ (chưa tải xong thì chưa báo)
  return (mucNhaMay?.get(h.projectCode) || 0) > 0;
}

/** Dự án đã chốt WBS nhưng toàn bộ phân bổ Công trường → không cần lệnh */
export function khongCanLenh(h: any, mucNhaMay: Map<string, number> | null): boolean {
  if (h?.khongCanLenhSX) return true;
  if (!h?.wbsChotBoi || Number(h?.thongBaoLenhSX?.soDauMuc) > 0 || !mucNhaMay) return false;
  return (mucNhaMay.get(h.projectCode) || 0) === 0;
}
