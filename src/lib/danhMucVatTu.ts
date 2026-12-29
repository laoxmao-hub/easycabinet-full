/**
 * DANH MỤC VẬT TƯ DÙNG CHUNG — cấu trúc:
 *   Nhóm vật tư (category + mã nhóm maNhom) → Phân nhóm (phanNhom) → Vật tư (code, tên, ĐVT, thương hiệu, quy cách…)
 *
 * Mọi nơi chọn vật tư (đề nghị vật tư công trường, BOM tạm / BOM của kỹ thuật) chọn theo đúng cấu trúc này.
 * Chưa có vật tư thì thêm mới ngay tại chỗ — cũng theo đúng cấu trúc và kiểm tra như màn Danh Mục Vật Tư
 * (mã duy nhất, chỉ chữ in hoa / số / - / _, bắt buộc nhóm, tên, ĐVT), ghi lại nơi tạo để kho / mua hàng rà soát.
 */
import { addDoc, collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { db } from './firebase';
import { dichNgamDoc } from './tuDongDich';
import { KHO_TAO_MOI, KHO_VAT_TU, gopVatTuTheoMa } from './materialSources';
import { dsMaCu, maVatTuHienThi } from './maVatTuHienThi';
import { vaiTroTheoTen } from './vaiTro';

export interface VatTuDM {
  id: string;
  code: string;
  name: string;
  unit: string;
  brand: string;
  /** Mã thương hiệu: mã màu / mã hàng của hãng (VD 250SH) — cùng Tên thương hiệu (brand) để đối chiếu tồn kho */
  maThuongHieu: string;
  /** Link sản phẩm — kỹ thuật gửi kèm khi tạo vật tư mới để kho và mua hàng kiểm tra */
  linkSanPham?: string;
  category: string;
  maNhom: string;
  phanNhom: string;
  quyCach: string;
  beMat: string;
  khoKichThuoc: string;
  loaiKho: string;
  currentStock: number;
  status?: string;
  taoTu?: string;
  /** Mã mới do kỹ thuật / công trường tạo — chờ thủ kho duyệt mã và tên trước khi ghi vào kho */
  canRaSoat?: boolean;
  createdBy?: string;
  /** Người duyệt mã mới (thủ kho) */
  duyetKhoBoi?: string;
  /** Mã mới ghi ngay trên bản ghi (nếu có) — ưu tiên hiển thị, giống màn Danh Mục Vật Tư */
  maMoi?: string;
  /** Mã cũ trước khi đổi mã */
  maCu?: string;
  minStock?: number;
  specification?: string;
  /** Collection chứa bản ghi: kh_inventory | kh_materials | materials */
  nguonKho?: string;
}

export interface NhomVatTu { ten: string; maNhom: string; phanNhom: string[]; soMa: number }

const s = (v: any) => String(v ?? '').trim();

export function useDanhMucVatTu() {
  const [ds, setDs] = useState<VatTuDM[]>([]);
  const [dangTai, setDangTai] = useState(true);
  useEffect(() => {
    // Đọc đủ 3 nguồn như màn Kho / Danh mục: mã tạo mới nằm ở kh_inventory, danh mục
    // chuẩn ở kh_materials, danh mục cũ ở materials. Gộp theo mã, ưu tiên kh_inventory.
    const theoKho: Record<string, VatTuDM[]> = {};
    const phat = () => {
      // Gộp theo MÃ HIỂN THỊ giống màn Danh Mục Vật Tư: mỗi mã chỉ 1 dòng, ưu tiên kh_inventory
      // (kh_inventory → kh_materials → materials), bù field còn trống từ bản trùng
      setDs(gopVatTuTheoMa<VatTuDM>(theoKho).filter(v => v.status !== 'inactive').sort((a, b) => maVatTuHienThi(a.code).localeCompare(maVatTuHienThi(b.code))));
      setDangTai(false);
    };
    const unsubs = KHO_VAT_TU.map(kho => onSnapshot(collection(db, kho), snap => {
      theoKho[kho] = snap.docs.map(d => {
        const m = d.data() as any;
        return {
          id: d.id, code: (s(m.code) || d.id).toUpperCase(), name: s(m.name), unit: s(m.unit), brand: s(m.brand), maThuongHieu: s(m.maThuongHieu),
          category: s(m.category) || 'Khác', maNhom: s(m.maNhom).toUpperCase(), phanNhom: s(m.phanNhom),
          quyCach: s(m.quyCach), beMat: s(m.beMat), khoKichThuoc: s(m.khoKichThuoc), loaiKho: s(m.loaiKho) || 'bom', linkSanPham: s(m.linkSanPham),
          currentStock: Number(m.currentStock ?? m.ton ?? 0) || 0, status: m.status, taoTu: m.taoTu,
          canRaSoat: !!m.canRaSoat, createdBy: s(m.createdBy), duyetKhoBoi: s(m.duyetKhoBoi),
          maMoi: s(m.maMoi), maCu: s(m.maCu), minStock: Number(m.minStock) || 0, specification: s(m.specification), nguonKho: kho,
        } as VatTuDM;
      }).filter(v => v.code);
      phat();
    }, () => setDangTai(false)));
    return () => unsubs.forEach(u => u());
  }, []);
  const nhom = useMemo(() => nhomCua(ds), [ds]);
  return { ds, nhom, dangTai };
}

/** Gom nhóm vật tư (theo tên nhóm), kèm mã nhóm và các phân nhóm */
export function nhomCua(ds: VatTuDM[]): NhomVatTu[] {
  const m = new Map<string, NhomVatTu>();
  ds.forEach(v => {
    const g = m.get(v.category) || { ten: v.category, maNhom: '', phanNhom: [], soMa: 0 };
    g.soMa++;
    if (!g.maNhom && v.maNhom) g.maNhom = v.maNhom;
    if (v.phanNhom && !g.phanNhom.includes(v.phanNhom)) g.phanNhom.push(v.phanNhom);
    m.set(v.category, g);
  });
  return [...m.values()].map(g => ({ ...g, phanNhom: g.phanNhom.sort() })).sort((a, b) => a.ten.localeCompare(b.ten));
}

const boDau = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd');

/** Gợi ý mã vật tư theo cấu trúc: <MÃ NHÓM>-<viết tắt tên / quy cách>, tránh trùng */
export function goiYMaVatTu(maNhom: string, ten: string, quyCach: string, ds: VatTuDM[]): string {
  const dau = (maNhom || 'VT').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'VT';
  const tat = boDau(`${ten} ${quyCach}`).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    .map(w => (/^\d/.test(w) ? w : w[0])).join('').slice(0, 10) || 'MOI';
  let ma = `${dau}-${tat}`;
  const co = new Set(ds.map(v => v.code));
  let n = 2;
  while (co.has(ma)) ma = `${dau}-${tat}-${n++}`;
  return ma;
}

export interface FormVatTuMoi {
  code: string; name: string; unit: string; brand: string; maThuongHieu?: string; category: string; maNhom: string; phanNhom: string;
  quyCach: string; beMat: string; khoKichThuoc: string; loaiKho: string; note: string;
  /** Link sản phẩm — bắt buộc khi kỹ thuật thêm vật tư mới từ BOM để kho và mua hàng kiểm tra */
  linkSanPham?: string;
  /** Dự án tạo mã vật tư (kỹ thuật tạo từ BOM dự án) */
  duAnTao?: { code: string; name?: string };
}
export const FORM_VAT_TU_RONG: FormVatTuMoi = {
  code: '', name: '', unit: '', brand: '', maThuongHieu: '', category: '', maNhom: '', phanNhom: '', quyCach: '', beMat: '', khoKichThuoc: '', loaiKho: 'bom', note: '', linkSanPham: '',
};

/** Chuẩn hoá link sản phẩm: tự thêm https:// nếu người dùng chỉ dán tên miền */
export function chuanHoaLinkSanPham(link: any): string {
  const t = s(link);
  if (!t) return '';
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

/** Kiểm tra như màn Danh Mục Vật Tư: trả về danh sách lỗi */
export function loiVatTuMoi(f: FormVatTuMoi, ds: VatTuDM[], opts?: { batBuocLink?: boolean }): string[] {
  const l: string[] = [];
  const ma = s(f.code).toUpperCase();
  if (!s(f.category)) l.push('Chọn hoặc nhập nhóm vật tư');
  if (!s(f.name)) l.push('Nhập tên vật tư');
  if (!s(f.unit)) l.push('Nhập đơn vị tính');
  if (opts?.batBuocLink) {
    if (!s(f.linkSanPham)) l.push('Dán link sản phẩm để kho và mua hàng kiểm tra');
    else if (!/^[^\s]+\.[^\s]+$/.test(s(f.linkSanPham))) l.push('Link sản phẩm không hợp lệ (VD: https://shopee.vn/...)');
  } else if (s(f.linkSanPham) && !/^[^\s]+\.[^\s]+$/.test(s(f.linkSanPham))) l.push('Link sản phẩm không hợp lệ (VD: https://shopee.vn/...)');
  if (!ma) l.push('Mã vật tư không được để trống');
  else if (!/^[A-Z0-9_-]+$/.test(ma)) l.push('Mã chỉ gồm chữ in hoa, số, gạch ngang và gạch dưới');
  else { const t = ds.find(v => v.code === ma); if (t) l.push(`Mã "${ma}" đã dùng cho ${t.name}`); }
  const trungTen = ds.find(v => v.category === s(f.category) && boDau(v.name).toLowerCase() === boDau(s(f.name)).toLowerCase()
    && s(v.quyCach) === s(f.quyCach) && s(v.brand).toLowerCase() === s(f.brand).toLowerCase()
    && s(v.maThuongHieu).toLowerCase() === s(f.maThuongHieu).toLowerCase());
  if (trungTen) l.push(`Đã có vật tư cùng tên, quy cách, thương hiệu: ${trungTen.code} — chọn mã này thay vì tạo mới`);
  return l;
}

/** Thêm vật tư vào danh mục chung — ghi vào kh_inventory (kho duy nhất nhận mã mới); trả về bản ghi đã tạo */
export async function themVatTu(f: FormVatTuMoi, nguoi: string, taoTu: 'cong_truong' | 'ky_thuat' | 'khac'): Promise<VatTuDM> {
  const du = {
    code: s(f.code).toUpperCase(), name: s(f.name), unit: s(f.unit), brand: s(f.brand), maThuongHieu: s(f.maThuongHieu),
    category: s(f.category), maNhom: s(f.maNhom).toUpperCase(), phanNhom: s(f.phanNhom),
    quyCach: s(f.quyCach), beMat: s(f.beMat), khoKichThuoc: s(f.khoKichThuoc), loaiKho: f.loaiKho || 'bom',
    linkSanPham: chuanHoaLinkSanPham(f.linkSanPham),
    note: s(f.note), specification: '', currentStock: 0, minStock: 0, status: 'active',
    ...(f.duAnTao?.code ? { duAnTao: { code: s(f.duAnTao.code), name: s(f.duAnTao.name) } } : {}),
    taoTu, canRaSoat: true, createdAt: serverTimestamp(), createdBy: nguoi, updatedBy: nguoi,
  };
  const r = await addDoc(collection(db, KHO_TAO_MOI), du);
  dichNgamDoc('materials', du);
  // Kỹ thuật tạo mã vật tư mới: báo thủ kho duyệt mã và tên trước khi ghi vào kho
  if (taoTu === 'ky_thuat') await thongBaoChoDuyetMa(du.code, du.name, du.unit, du.category, du.phanNhom, nguoi, r.id, du.linkSanPham);
  return { id: r.id, ...du, currentStock: 0 } as any;
}

/**
 * MÃ VẬT TƯ GỒM 2 PHẦN:
 *  - Mã mới (`maMoi`): mã dùng để hiển thị (mới nhất).
 *  - Mã cũ (`maCu`): danh sách các mã đã đổi trước đây (cách nhau dấu phẩy), dùng để đối chiếu
 *    với các phiếu / chứng từ cũ để không mất dữ liệu.
 * `code` gốc trên bản ghi giữ nguyên làm khoá dữ liệu (tồn kho, phiếu cũ).
 */
/** Tính mã mới + danh sách mã cũ khi đổi mã vật tư */
export function tinhDoiMaVatTu(v: { code?: string; maMoi?: string; maCu?: any }, maNhap: string, maCuNguoiDung?: any): { maMoi: string; maCu: string } {
  const ma = s(maNhap).toUpperCase();
  const hienTai = s(v.maMoi).toUpperCase() || s(v.code).toUpperCase();
  const cu = new Set<string>(dsMaCu(v.maCu));
  if (maCuNguoiDung !== undefined) dsMaCu(maCuNguoiDung).forEach(x => cu.add(x));
  if (v.code) cu.add(s(v.code).toUpperCase());
  if (hienTai) cu.add(hienTai);
  cu.delete(ma);
  return { maMoi: ma, maCu: [...cu].join(', ') };
}

/** Ghi bảng quy đổi mã cũ → mã mới (kh_meta/maVatTu, dùng chung toàn app) */
export async function ghiBangQuyDoiMa(capNhat: Record<string, string>): Promise<void> {
  const map: Record<string, string> = {};
  Object.entries(capNhat).forEach(([k, v]) => { const a = s(k).toUpperCase(), b = s(v).toUpperCase(); if (a && b && a !== b) map[a] = b; });
  if (Object.keys(map).length === 0) return;
  await setDoc(doc(db, 'kh_meta', 'maVatTu'), { map }, { merge: true });
}

/** Thủ kho duyệt mã vật tư mới do kỹ thuật tạo — sau khi duyệt mã mới được ghi chính thức vào kho */
export interface SuaMaVatTuMoi {
  code?: string; name?: string; unit?: string; category?: string; maNhom?: string; phanNhom?: string; quyCach?: string; brand?: string; maThuongHieu?: string; linkSanPham?: string;
}
export async function duyetMaVatTu(id: string, nguoi: string, sua?: SuaMaVatTuMoi): Promise<void> {
  const ref = doc(db, KHO_TAO_MOI, id);
  const truoc = await getDoc(ref);
  const cu: any = truoc.exists() ? truoc.data() : null;
  const patch: Record<string, any> = {};
  if (sua) {
    if (sua.name !== undefined) patch.name = s(sua.name);
    if (sua.unit !== undefined) patch.unit = s(sua.unit);
    if (sua.category !== undefined) patch.category = s(sua.category);
    if (sua.maNhom !== undefined) patch.maNhom = s(sua.maNhom).toUpperCase();
    if (sua.phanNhom !== undefined) patch.phanNhom = s(sua.phanNhom);
    if (sua.quyCach !== undefined) patch.quyCach = s(sua.quyCach);
    if (sua.brand !== undefined) patch.brand = s(sua.brand);
    if (sua.maThuongHieu !== undefined) patch.maThuongHieu = s(sua.maThuongHieu);
    if (sua.linkSanPham !== undefined) patch.linkSanPham = chuanHoaLinkSanPham(sua.linkSanPham);
  }
  const maNhap = sua?.code !== undefined ? s(sua.code).toUpperCase() : '';
  const maHienTai = s(cu?.maMoi).toUpperCase() || s(cu?.code).toUpperCase();
  let maQuyDoi: Record<string, string> | null = null;
  if (cu && maNhap && maNhap !== maHienTai) {
    const doi = tinhDoiMaVatTu(cu, maNhap);
    patch.maMoi = doi.maMoi;
    patch.maCu = doi.maCu;
    maQuyDoi = {};
    [s(cu.code), s(cu.maMoi), ...dsMaCu(cu.maCu)].filter(Boolean).forEach(m => { maQuyDoi![m.toUpperCase()] = maNhap; });
  }
  await updateDoc(ref, {
    ...patch,
    canRaSoat: false, raSoatBoi: nguoi, raSoatLuc: serverTimestamp(), duyetKhoBoi: nguoi, duyetKhoLuc: serverTimestamp(),
    updatedBy: nguoi, updatedAt: serverTimestamp(),
  });
  if (maQuyDoi) await ghiBangQuyDoiMa(maQuyDoi).catch(() => {});
  if (cu) {
    const moi = { ...cu, ...patch, code: cu.code };
    const maHienThiMoi = s(moi.maMoi).toUpperCase() || s(moi.code).toUpperCase();
    const coDoi = maHienThiMoi !== maHienTai || ['name', 'unit', 'category', 'brand', 'maThuongHieu'].some(k => String(moi[k] ?? '') !== String(cu[k] ?? ''));
    if (coDoi) {
      try {
        const so = await capNhatBomTheoMaVatTu(cu, moi);
        if (so > 0) await addDoc(collection(db, 'notifications'), {
          title: `Đã cập nhật BOM theo mã vật tư ${maHienThiMoi}`,
          content: `${nguoi} đã chỉnh sửa và duyệt mã vật tư ${maHienTai} → ${maHienThiMoi} (${moi.name} · ${moi.unit}). Đã tự cập nhật ${so} dòng trong BOM các dự án cho khớp; mã cũ ${maHienTai} vẫn dùng để đối chiếu phiếu cũ.`,
          type: 'info', targetRoles: [...new Set(['technical_manager', 'technical_staff', 'planning_manager', 'warehouse_manager', 'admin', 'mod_x1', 'mod_x2', ...vaiTroTheoTen(/ky_thuat|kỹ thuật|planning|ke_hoach|kế hoạch|\bkho\b|warehouse/i)])],
          targetUsers: [], readBy: [], linkTo: 'engineering', createdAt: serverTimestamp(),
        }).catch(() => {});
      } catch (e) { console.error('Lỗi cập nhật BOM theo mã vật tư:', e); }
    }
  }
}

/**
 * Cập nhật thông tin vật tư (tên, ĐVT, thương hiệu, nhóm) trong BOM các dự án
 * (BOM tạm, bản nháp BOM chính, BOM chính, BOM cấu kiện hồ sơ kỹ thuật) và các dòng materialBOM.
 * Mã trong BOM giữ nguyên mã gốc để khớp tồn kho / phiếu cũ; mã hiển thị mới lấy qua bảng quy đổi (maVatTuHienThi).
 * Trả về số dòng đã cập nhật.
 */
export async function capNhatBomTheoMaVatTu(cu: any, moi: any): Promise<number> {
  const maTap = new Set<string>([s(cu.code), s(cu.maMoi), ...dsMaCu(cu.maCu)].map(x => x.toUpperCase()).filter(Boolean));
  if (maTap.size === 0) return 0;
  const hangCu = s(cu.brand), maThCu = s(cu.maThuongHieu), nhomCu = s(cu.category);
  const groupCu = nhomCu.toUpperCase().replace(/\s+/g, '_');
  const groupMoi = s(moi.category).toUpperCase().replace(/\s+/g, '_');
  let soDong = 0;
  const bienDoi = (node: any): any => {
    if (Array.isArray(node)) {
      let doi = false;
      const arr = node.map(x => { const y = bienDoi(x); if (y !== x) doi = true; return y; });
      return doi ? arr : node;
    }
    if (!node || typeof node !== 'object') return node;
    let doi = false;
    let res: any = node;
    if (!node.giaCongNgoai && maTap.has(s(node.materialCode).toUpperCase())) {
      res = { ...node, materialName: s(moi.name), unit: s(moi.unit) };
      if (node.groupCode !== undefined && groupMoi) res.groupCode = groupMoi;
      if (node.brandCode !== undefined) res.brandCode = (!s(node.brandCode) || s(node.brandCode) === maThCu) ? s(moi.maThuongHieu) : node.brandCode;
      if (node.brandName !== undefined) res.brandName = (!s(node.brandName) || s(node.brandName) === hangCu) ? s(moi.brand) : node.brandName;
      doi = true;
      soDong++;
    }
    const keys = Object.keys(node);
    for (const k of keys) {
      if (k === 'materialCode' || k === 'materialName' || k === 'unit' || k === 'brandCode' || k === 'brandName' || k === 'groupCode') continue;
      const y = bienDoi((node as any)[k]);
      if (y !== (node as any)[k]) {
        if (!doi) { res = { ...node }; doi = true; }
        res[k] = y;
      }
    }
    return doi ? res : node;
  };
  // 1) Phần kỹ thuật các dự án (engineeringStore/draco-project-extras-v2:<mã dự án>)
  try {
    const snap = await getDocs(collection(db, 'engineeringStore'));
    const tienTo = 'draco-project-extras-v2%3A';
    for (const d of snap.docs) {
      if (!d.id.startsWith(tienTo)) continue;
      const data: any = d.data() || {};
      if (Number(data.soManh) > 0) continue;
      const raw = String(data.value || '');
      if (!raw) continue;
      let extras: any;
      try { extras = JSON.parse(raw); } catch { continue; }
      const truoc = JSON.stringify(extras);
      const sau = bienDoi(extras);
      if (JSON.stringify(sau) === truoc) continue;
      await updateDoc(d.ref, { value: JSON.stringify(sau), updatedAt: Date.now() });
    }
  } catch (e) { console.error('Lỗi cập nhật BOM kỹ thuật:', e); }
  // 2) Bảng materialBOM (nguồn nhu cầu của ĐNVT / mua hàng / kho) — khớp theo mã gốc / mã mới / mã cũ
  try {
    const dsMa = [...maTap].slice(0, 10);
    const mSnap = dsMa.length === 1
      ? await getDocs(query(collection(db, 'materialBOM'), where('materialCode', '==', dsMa[0])))
      : await getDocs(query(collection(db, 'materialBOM'), where('materialCode', 'in', dsMa)));
    for (const d of mSnap.docs) {
      const m: any = d.data() || {};
      if (m.giaCongNgoai) continue;
      const thay: any = { materialName: s(moi.name), unit: s(moi.unit) };
      if (m.productGroupCode !== undefined && groupMoi && (s(m.productGroupCode) === groupCu || !s(m.productGroupCode))) thay.productGroupCode = groupMoi;
      if (m.materialCategory !== undefined && groupMoi && (s(m.materialCategory) === groupCu || !s(m.materialCategory))) thay.materialCategory = groupMoi;
      if (m.brandCode !== undefined) thay.brandCode = (!s(m.brandCode) || s(m.brandCode) === maThCu) ? s(moi.maThuongHieu) : m.brandCode;
      if (m.brandName !== undefined) thay.brandName = (!s(m.brandName) || s(m.brandName) === hangCu) ? s(moi.brand) : m.brandName;
      await updateDoc(d.ref, thay);
      soDong++;
    }
  } catch (e) { console.error('Lỗi cập nhật materialBOM:', e); }
  return soDong;
}

/** Báo thủ kho: có mã vật tư mới do kỹ thuật tạo cần kiểm duyệt mã và tên */
async function thongBaoChoDuyetMa(code: string, name: string, unit: string, category: string, phanNhom: string, nguoi: string, id: string, linkSanPham?: string) {
  const targetRoles = [...new Set(['warehouse_manager', 'admin', 'mod_x2', ...vaiTroTheoTen(/\bkho\b|warehouse/i)])];
  await addDoc(collection(db, 'notifications'), {
    title: `Mã vật tư mới ${code} chờ thủ kho duyệt`,
    content: `${nguoi} (Kỹ thuật) đã tạo mã vật tư mới ${code} — ${name} · ${unit || '—'} · ${category}${phanNhom ? ` › ${phanNhom}` : ''}.${linkSanPham ? ` Link sản phẩm: ${linkSanPham}.` : ''} Kiểm tra mã, tên và link sản phẩm, duyệt trước khi ghi vào kho.`,
    type: 'warning',
    targetRoles, targetUsers: [], readBy: [],
    linkTo: 'materials-catalog',
    maVatTu: { id, code, name, linkSanPham: linkSanPham || '' },
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

