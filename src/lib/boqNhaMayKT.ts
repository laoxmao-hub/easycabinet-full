/**
 * BOQ NHÀ MÁY CHO QUẢN LÝ KỸ THUẬT
 *
 * Kỹ thuật chỉ làm hồ sơ cho đầu mục phân bổ Nhà máy. Mỗi lần chốt WBS (Quản lý dự án → BOQ) hệ thống
 * chụp lại danh sách đầu mục lá Nhà máy vào projectConfigs.boqNhaMay (phiên bản tăng dần) và so với bản
 * trước: có thêm / bỏ / đổi thì ghi projectConfigs.boqThayDoi và báo Trưởng kỹ thuật + NV kỹ thuật bổ sung
 * hồ sơ kỹ thuật liên quan. Kỹ thuật xác nhận đã cập nhật hồ sơ trên dự án kỹ thuật (project.boqDaXem).
 */
import { addDoc, collection, serverTimestamp, updateDoc, type DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import { chuanBoPhan, maChaCua } from './projectCodes';
import { vaiTroTheoTen } from './vaiTro';

/** Vị trí Kỹ thuật nhận thông báo BOQ Nhà máy (gồm cả vị trí admin tự tạo có chữ Kỹ thuật) */
export const vaiTroNhanBOQKyThuat = (): string[] =>
  Array.from(new Set(['technical_manager', 'technical_staff', ...vaiTroTheoTen(/ky_thuat|kỹ thuật|technical/i)]));

/** Vị trí Kế hoạch + Giám đốc sản xuất nhận thông báo chốt WBS / BOQ Nhà máy */
export const vaiTroNhanBOQKeHoach = (): string[] =>
  Array.from(new Set(['planning_manager', 'production_director', ...vaiTroTheoTen(/ke_hoach|kế hoạch|planning/i)]));

export interface DongBOQNM { code: string; name: string; unit: string; quantity: number; ghiChu: string }
/** Dòng hiển thị: đầu mục lá Nhà máy, kèm các mục cha làm tiêu đề nhóm */
export interface DongHienBOQNM extends DongBOQNM { laNhom: boolean }
export interface DoiBOQ { code: string; name: string; truoc: Partial<DongBOQNM>; sau: Partial<DongBOQNM> }
export interface ThayDoiBOQ {
  phienBan: number; luc: string; boi: string;
  /** So với bản nào (gộp nhiều lần cập nhật kể từ bản Kỹ thuật xác nhận gần nhất) */
  tuBan?: number;
  them: DongBOQNM[]; bo: DongBOQNM[]; doi: DoiBOQ[];
}
export interface BanBOQNhaMay { phienBan: number; luc: string; boi: string; dong: DongBOQNM[] }

const chuoi = (v: any) => (v === undefined || v === null ? '' : String(v));
const sapXep = <T extends { code: string }>(ds: T[]) => [...ds].sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
const gon = (b: any): DongBOQNM => ({ code: chuoi(b.code), name: chuoi(b.name), unit: chuoi(b.unit), quantity: Number(b.quantity) || 0, ghiChu: chuoi(b.ghiChu) });

/** Đầu mục lá phân bổ Nhà máy (mục cha không tính — khối lượng nằm ở mục lá) */
export function laNhaMay(boq: any[]): DongBOQNM[] {
  const coCon = new Set(boq.map(b => maChaCua(chuoi(b.code))).filter(Boolean));
  return sapXep(boq.filter(b => b.code && !coCon.has(chuoi(b.code)) && chuanBoPhan(b.boPhan) === 'nha_may').map(gon));
}

/** Danh sách hiển thị cho Kỹ thuật: mục lá Nhà máy + mục cha của chúng (tiêu đề nhóm) */
export function hienBOQNhaMay(boq: any[]): DongHienBOQNM[] {
  const la = laNhaMay(boq);
  const theoMa = new Map(boq.map(b => [chuoi(b.code), b]));
  const cha = new Set<string>();
  la.forEach(d => { let m = maChaCua(d.code); while (m) { cha.add(m); m = maChaCua(m); } });
  const nhom = [...cha].map(m => ({ ...gon(theoMa.get(m) || { code: m }), laNhom: true }));
  return sapXep([...la.map(d => ({ ...d, laNhom: false })), ...nhom]);
}

/** So hai bản BOQ Nhà máy theo mã WBS */
export function soSanhBOQNhaMay(cu: DongBOQNM[], moi: DongBOQNM[]): Pick<ThayDoiBOQ, 'them' | 'bo' | 'doi'> {
  const mCu = new Map(cu.map(d => [d.code, d])), mMoi = new Map(moi.map(d => [d.code, d]));
  const them = moi.filter(d => !mCu.has(d.code));
  const bo = cu.filter(d => !mMoi.has(d.code));
  const doi: DoiBOQ[] = [];
  moi.forEach(d => {
    const c = mCu.get(d.code); if (!c) return;
    const truoc: Partial<DongBOQNM> = {}, sau: Partial<DongBOQNM> = {};
    (['name', 'unit', 'quantity', 'ghiChu'] as const).forEach(k => {
      const khac = k === 'quantity' ? Math.abs(c.quantity - d.quantity) > 1e-9 : c[k].trim() !== d[k].trim();
      if (khac) { (truoc as any)[k] = c[k]; (sau as any)[k] = d[k]; }
    });
    if (Object.keys(sau).length) doi.push({ code: d.code, name: d.name, truoc, sau });
  });
  return { them, bo, doi };
}

export const soThayDoi = (t?: Pick<ThayDoiBOQ, 'them' | 'bo' | 'doi'> | null) => (t ? t.them.length + t.bo.length + t.doi.length : 0);

/** Kỹ thuật còn phải xử lý thay đổi BOQ chưa (bản thay đổi mới hơn bản đã xác nhận) */
export const canCapNhatHoSo = (thayDoi?: ThayDoiBOQ | null, daXem?: { phienBan?: number } | null) =>
  !!thayDoi && soThayDoi(thayDoi) > 0 && (Number(daXem?.phienBan) || 0) < thayDoi.phienBan;

/** Số bản chụp BOQ Nhà máy giữ lại trên projectConfigs.boqNhaMayLS */
const GIU_BAN = 10;

/**
 * Thay đổi Kỹ thuật cần xử lý: gộp từ bản đã xác nhận (chưa xác nhận lần nào thì từ bản 1) tới bản mới nhất,
 * để WBS cập nhật nhiều lần liền không làm mất thay đổi của lần trước. Không có bản chụp gốc thì dùng thay đổi lần cuối.
 */
export function thayDoiCanXuLy(td: ThayDoiBOQ | null | undefined, ls: BanBOQNhaMay[] | undefined, daXemPB?: number): ThayDoiBOQ | null {
  if (!td) return null;
  const tu = Number(daXemPB) || 1;
  const goc = (ls || []).find(v => v.phienBan === tu);
  const moi = (ls || []).find(v => v.phienBan === td.phienBan);
  if (!goc || !moi || goc.phienBan >= moi.phienBan || goc.phienBan === td.phienBan - 1) return td;
  return { phienBan: td.phienBan, luc: td.luc, boi: td.boi, tuBan: goc.phienBan, ...soSanhBOQNhaMay(goc.dong, moi.dong) };
}

/**
 * Gọi khi chốt WBS: chụp BOQ Nhà máy, so với bản chụp trước, ghi thay đổi và báo Kỹ thuật.
 * Lần chốt đầu: chỉ báo Kỹ thuật có BOQ Nhà máy để bóc tách. Trả về số thay đổi (0 nếu không đổi / lần đầu).
 */
export async function chupBOQKhiChotWBS(ref: DocumentReference, hs: any, maDuAn: string, boq: any[], nguoi: string): Promise<number> {
  const dong = laNhaMay(boq);
  const truoc: BanBOQNhaMay | undefined = hs?.boqNhaMay?.dong ? hs.boqNhaMay : undefined;
  const luc = new Date().toLocaleString('vi-VN');
  const tenDA = `${maDuAn}${hs?.projectName ? ` (${hs.projectName})` : ''}`;
  if (!truoc) {
    const ban = { phienBan: 1, luc, boi: nguoi, dong };
    await updateDoc(ref, { boqNhaMay: ban, boqNhaMayLS: [ban] });
    if (dong.length) await addDoc(collection(db, 'notifications'), {
      type: 'info', title: `${maDuAn} đã chốt WBS — BOQ Nhà máy cho Kỹ thuật`,
      content: `${nguoi} đã chốt WBS dự án ${tenDA}: ${dong.length} đầu mục phân bổ Nhà máy. Xem ở Quản lý kỹ thuật → Dữ liệu dự án để bóc tách, lập hồ sơ kỹ thuật.`,
      targetRoles: vaiTroNhanBOQKyThuat(), targetUsers: [], readBy: [], linkTo: 'engineering', createdAt: serverTimestamp(),
    }).catch(() => {});
    return 0;
  }
  const ss = soSanhBOQNhaMay(truoc.dong, dong);
  const so = soThayDoi(ss);
  if (!so) return 0; // chốt lại nhưng BOQ Nhà máy không đổi: giữ bản chụp cũ
  const phienBan = (Number(truoc.phienBan) || 1) + 1;
  const thayDoi: ThayDoiBOQ = { phienBan, luc, boi: nguoi, ...ss };
  const ban = { phienBan, luc, boi: nguoi, dong };
  const ls: BanBOQNhaMay[] = Array.isArray(hs?.boqNhaMayLS) && hs.boqNhaMayLS.length ? hs.boqNhaMayLS : [truoc];
  await updateDoc(ref, { boqNhaMay: ban, boqNhaMayLS: [...ls, ban].slice(-GIU_BAN), boqThayDoi: thayDoi });
  const tom = [ss.them.length && `thêm ${ss.them.length}`, ss.bo.length && `bỏ ${ss.bo.length}`, ss.doi.length && `đổi ${ss.doi.length}`].filter(Boolean).join(', ');
  const ma = [...ss.them, ...ss.doi, ...ss.bo].slice(0, 6).map(d => d.code).join(', ');
  await addDoc(collection(db, 'notifications'), {
    type: 'warning', title: `${maDuAn}: BOQ Nhà máy đã thay đổi — bổ sung hồ sơ kỹ thuật`,
    content: `${nguoi} cập nhật WBS dự án ${tenDA} (BOQ Nhà máy bản ${phienBan}): ${tom} đầu mục (${ma}${so > 6 ? '…' : ''}). `
      + 'Kỹ thuật rà và bổ sung hồ sơ liên quan: shop drawings, cấu kiện, BOM, bản vẽ sản xuất — rồi xác nhận đã cập nhật ở Quản lý kỹ thuật.',
    targetRoles: vaiTroNhanBOQKyThuat(), targetUsers: [], readBy: [], linkTo: 'engineering', createdAt: serverTimestamp(),
  }).catch(() => {});
  return so;
}
