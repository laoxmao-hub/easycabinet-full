/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * PHÂN BỔ WBS → PHÂN RÃ TỰ ĐỘNG (Scope thi công)
 *
 * Cột "Phân bổ" trên BOQ: VT (Vật tư) · NC (Nhân công) · DGC (Đồ gia công) · GK (Giao khoán), chọn được nhiều.
 * Với mục lá phân bổ Công trường, mỗi nhóm đã chọn sinh một dòng phân rã (scopeLines) "theo BOQ":
 *   - id cố định  pb_<id dòng BOQ>_<nhóm>  → nhiều máy cùng đồng bộ không sinh trùng
 *   - tên / ĐVT / khối lượng / ghi chú lấy theo BOQ, sửa BOQ thì dòng phân rã cập nhật theo
 *   - bỏ nhóm khỏi phân bổ, đổi sang Nhà máy, tách thành mục cha, xoá mục → xoá dòng tự động
 * Không đụng tới:
 *   - dòng đã có phiếu đề nghị còn hiệu lực (khoá) — báo lại để xử lý tay
 *   - dòng người dùng đã sửa tên / ĐVT / khối lượng ở Scope thi công (suaTay) — coi như dòng nhập tay
 *   - dòng phân rã nhập tay
 */
import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { chuanBoPhan, maBOQDayDu, maChaCua, vietTatCongViec } from './projectCodes';
import { maDongTiep, NHOM_SCOPE, type DongScope, type NhomScope } from './scopeLines';
import { phieuGiuDauMuc } from './trangThaiWbs';

/** Nhãn ngắn trên cột Phân bổ */
export const NHAN_PHAN_BO: Record<NhomScope, string> = { vat_tu: 'VT', nhan_cong: 'NC', gia_cong: 'DGC', giao_khoan: 'GK' };
export const TEN_PHAN_BO: Record<NhomScope, string> = { vat_tu: 'Vật tư', nhan_cong: 'Nhân công', gia_cong: 'Đồ gia công', giao_khoan: 'Giao khoán' };
export const MAU_PHAN_BO: Record<NhomScope, string> = {
  vat_tu: 'bg-indigo-600 text-white border-indigo-600', nhan_cong: 'bg-amber-500 text-white border-amber-500',
  gia_cong: 'bg-violet-600 text-white border-violet-600', giao_khoan: 'bg-sky-600 text-white border-sky-600',
};

/** Giữ thứ tự VT · NC · DGC · GK, bỏ giá trị lạ */
export const chuanPhanBo = (ds?: any): NhomScope[] =>
  NHOM_SCOPE.filter(n => Array.isArray(ds) && ds.includes(n));

/** Đọc "VT, NC" / "Vật tư; Giao khoán" / "DGC" trong file Excel */
export function docPhanBo(s: any): NhomScope[] {
  const t = String(s ?? '').toLowerCase();
  if (!t.trim()) return [];
  const co = new Set<NhomScope>();
  t.split(/[,;/+|\n]+/).map(x => x.trim()).filter(Boolean).forEach(x => {
    if (/^(vt|vật tư|vat tu)$/.test(x)) co.add('vat_tu');
    else if (/^(nc|nhân công|nhan cong)$/.test(x)) co.add('nhan_cong');
    else if (/^(dgc|gc|đgc|đồ gia công|do gia cong|gia công|gia cong)$/.test(x)) co.add('gia_cong');
    else if (/^(gk|giao khoán|giao khoan|khoán|khoan)$/.test(x)) co.add('giao_khoan');
  });
  return NHOM_SCOPE.filter(n => co.has(n));
}

export const ghiPhanBo = (ds?: NhomScope[]) => chuanPhanBo(ds).map(n => NHAN_PHAN_BO[n]).join(', ');

/** Id cố định của dòng phân rã sinh từ phân bổ */
export const idDongPhanBo = (boqId: string, nhom: NhomScope) => `pb_${boqId}_${nhom}`;

interface DongBOQ {
  id: string; code: string; name: string; unit?: string; quantity?: number; ghiChu?: string; tat?: string;
  boPhan?: string; phanBo?: NhomScope[];
}

/** Nội dung dòng phân rã theo BOQ (cùng cách đặt tên như khi thêm tay) */
export function noiDungTheoBOQ(d: DongBOQ, nhom: NhomScope) {
  const ten = nhom === 'nhan_cong' ? `Nhân công ${d.name}` : nhom === 'giao_khoan' ? `Giao khoán ${d.name}` : d.name;
  return { ten: ten.trim(), dvt: (d.unit || '').trim(), khoiLuong: Number(d.quantity) || 0, ghiChu: (d.ghiChu || '').trim() };
}

/** Dòng phân rã có còn theo BOQ không (đã sửa tay thì thôi) */
export const laDongTheoBOQ = (l: Partial<DongScope> & { tuDongBOQ?: boolean; suaTay?: boolean }) => !!l.tuDongBOQ && !l.suaTay;

export interface KetQuaDongBo { them: number; sua: number; xoa: number; khoa: string[] }

/**
 * Đồng bộ dòng phân rã theo cột Phân bổ của cả dự án. Đọc mới từ máy chủ, chỉ ghi phần khác.
 * nguoi: tên người thao tác, ghi vào dòng tạo mới.
 */
export async function dongBoPhanRa(maDuAn: string, nguoi: { uid?: string; ten?: string } = {}): Promise<KetQuaDongBo> {
  const theoDuAn = async (kho: string) =>
    (await getDocs(query(collection(db, kho), where('projectCode', '==', maDuAn)))).docs.map(d => ({ id: d.id, ...(d.data() as any) }));
  const [boq, dong, dnvt, dntp] = await Promise.all([
    theoDuAn('projectBOQ') as Promise<DongBOQ[]>,
    theoDuAn('scopeLines') as Promise<Array<DongScope & { tuDongBOQ?: boolean; suaTay?: boolean }>>,
    theoDuAn('supplyRequests').catch(() => []),
    theoDuAn('subcontractRequests').catch(() => []),
  ]);

  const coCon = new Set(boq.map(d => maChaCua(d.code)).filter(Boolean));
  const theoId = new Map(dong.map(l => [l.id, l]));
  const kq: KetQuaDongBo = { them: 0, sua: 0, xoa: 0, khoa: [] };
  const khoa = (l: DongScope) => phieuGiuDauMuc({ maBOQ: l.ma, lineId: l.id }, dnvt, dntp);
  const ghi: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
  const daCo = [...dong];

  // 1) Dòng cần có theo phân bổ
  const canCo = new Set<string>();
  boq.forEach(d => {
    const nhoms = !coCon.has(d.code) && chuanBoPhan(d.boPhan) === 'cong_truong' ? chuanPhanBo(d.phanBo) : [];
    if (!nhoms.length || !String(d.name || '').trim()) return;
    const maBOQ = maBOQDayDu(maDuAn, d.code, d.tat || vietTatCongViec(d.name));
    nhoms.forEach(nhom => {
      const id = idDongPhanBo(d.id, nhom);
      canCo.add(id);
      const nd = noiDungTheoBOQ(d, nhom);
      const cu = theoId.get(id);
      if (!cu) {
        const ma = maDongTiep(maBOQ, nhom, daCo);
        const moi = {
          ...nd, materialCode: '', maThuongHieu: '', tenThuongHieu: '', quyCach: '',
          projectCode: maDuAn, wbsId: d.id, wbsCode: d.code, maBOQ, congViec: d.name, nhom, ma,
          tuDongBOQ: true, createdBy: nguoi.uid || '', createdByName: nguoi.ten || 'Theo phân bổ BOQ', createdAt: serverTimestamp(),
        };
        daCo.push({ id, ...(moi as any) });
        ghi.push(b => b.set(doc(db, 'scopeLines', id), moi));
        kq.them++;
        return;
      }
      if (!laDongTheoBOQ(cu)) return; // đã sửa tay: không đụng
      const doi: Record<string, any> = {};
      if (cu.ten !== nd.ten) doi.ten = nd.ten;
      if ((cu.dvt || '') !== nd.dvt) doi.dvt = nd.dvt;
      if ((Number(cu.khoiLuong) || 0) !== nd.khoiLuong) doi.khoiLuong = nd.khoiLuong;
      if ((cu.ghiChu || '') !== nd.ghiChu) doi.ghiChu = nd.ghiChu;
      if (cu.wbsCode !== d.code) doi.wbsCode = d.code;
      if (cu.congViec !== d.name) doi.congViec = d.name;
      if (!Object.keys(doi).length) return;
      const giu = khoa(cu);
      if (giu.length) { kq.khoa.push(`${cu.ma} (${giu.join(', ')})`); return; }
      ghi.push(b => b.update(doc(db, 'scopeLines', id), { ...doi, suaLuc: serverTimestamp() }));
      kq.sua++;
    });
  });

  // 2) Dòng tự động không còn trong phân bổ
  dong.filter(l => laDongTheoBOQ(l) && !canCo.has(l.id)).forEach(l => {
    const giu = khoa(l);
    if (giu.length) { kq.khoa.push(`${l.ma} (${giu.join(', ')})`); return; }
    ghi.push(b => b.delete(doc(db, 'scopeLines', l.id)));
    kq.xoa++;
  });

  for (let i = 0; i < ghi.length; i += 400) {
    const b = writeBatch(db);
    ghi.slice(i, i + 400).forEach(f => f(b));
    await b.commit();
  }
  return kq;
}
