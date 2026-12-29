/**
 * BOM DỰ ÁN — đọc file BOM (BOM tạm / BOM chính), so sánh, ghi sang materialBOM cho chuỗi cung ứng.
 *
 * Bộ đọc dò theo TÊN CỘT, không theo vị trí: file thêm cột (Mã / Tên thương hiệu), đổi thứ tự cột,
 * có dòng tiêu đề phía trên, hay dùng form BOM vật tư (Mã sản phẩm + Mã vật tư + Định mức) đều đọc được.
 * Mã không có trong danh mục không làm hỏng cả file — vẫn đọc, chỉ báo lại để người nhập sửa.
 *
 * BOM chính ghi đè BOM tạm: trước khi ghi đè, so số lượng từng mã — mã có BOM chính lớn hơn BOM tạm
 * (hoặc chưa có trong BOM tạm) là phần CẦN ĐẶT HÀNG THÊM, được gửi thông báo cho mua hàng.
 *
 * Phân loại GIA CÔNG NGOÀI ngay từ khi phát hành BOM: dòng đánh dấu giaCongNgoai do thủ kho kiêm mua hàng xưởng
 * đề nghị ở "Đề nghị vật tư - Gia công ngoài" (xưởng nhận thông báo), không đi vào ĐNVT / mua hàng / kho của chuỗi cung ứng.
 */
import * as XLSX from 'xlsx';
import { khoaVatTu, nhanThuongHieu } from './thuongHieu';
import { addDoc, collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { nguoiNhanBuoc } from './nguoiNhanBuoc';
import { vaiTroTheoTen } from './vaiTro';
import { chuanHoaMaGCN, khoaMucBomKT, laPhieuGCN } from './giaCongNgoai';
import { gomDaDNVT, timDaDNVT, type DaDeNghi } from './daDeNghiVatTu';

/** Mã vị trí theo tên/mã — gồm cả vị trí admin tự tạo (vd vt_truong_phong_ke_hoach) */
const vaiTroKeHoach = () => vaiTroTheoTen(/ke_hoach|kế hoạch|planning/i);
const vaiTroMuaHang = () => vaiTroTheoTen(/mua_hang|mua hàng|purchas/i);
const vaiTroKho = () => vaiTroTheoTen(/\bkho\b|warehouse/i);
const gopVaiTro = (...ds: string[][]) => [...new Set(ds.flat())];

export interface DongBom {
  groupCode: string;
  materialCode: string;
  materialName: string;
  unit: string;
  quantity: number;
  /** Mã thương hiệu: mã màu / mã hàng của hãng (VD 250SH) — cũng là mã vật liệu trên báo giá NCC (file cũ: cột "Mã VL theo NCC") */
  brandCode: string;
  /** Tên thương hiệu (VD Mộc Phát). Không có cột này (file mẫu cũ) thì brandCode là tên hãng */
  brandName?: string;
  note: string;
  productCode?: string;
  productName?: string;
  category?: string;
  /** BOM chính: số lượng BOM tạm cùng mã + thương hiệu (đã đặt trước) — ĐNVT chỉ lập phần BOM chính vượt BOM tạm */
  normTam?: number;
  /** Phân loại Gia công ngoài: xưởng đề nghị gia công ngoài, không qua ĐNVT / mua hàng của chuỗi cung ứng */
  giaCongNgoai?: boolean;
  /** Bản vẽ / tài liệu của mục gia công ngoài (file kỹ thuật: id = khoá trong kho file) */
  tepDinhKem?: TepGCN[];
}

/** File đính kèm của mục gia công ngoài — lưu ở kho file kỹ thuật (mở bằng moTepHoSoDuAn({ name, fileId: id })) */
export interface TepGCN { id: string; name: string; size?: number; type?: string; uploadedAt?: string }

/**
 * Nhóm sản phẩm "Gia công ngoài": mục đặc thù theo thiết kế từng dự án — nhập tay mã / tên / ĐVT,
 * không tra danh mục vật tư, đính kèm bản vẽ / tài liệu.
 */
export const NHOM_GCN = 'GCN';
export const TEN_NHOM_GCN = 'Gia công ngoài';
/** Mã nhóm / tên nhóm trên file là nhóm Gia công ngoài */
export const laNhomGCN = (v: any): boolean => ['gcn', 'gia cong ngoai', 'gc ngoai'].includes(boDau(v));
/** Dòng BOM (materialBOM / dòng nhập) phân loại Gia công ngoài */
export const laDongGCN = (r: any): boolean => r?.giaCongNgoai === true;
/** Giá trị ô "Gia công ngoài" trong file Excel: x, có, GCN, 1, yes… là có */
export const docCoGCN = (v: any): boolean => /^(x|v|co|gcn|1|yes|y|true|gia cong ngoai|gc ngoai|✓|✔)$/.test(boDau(v));

const boDau = (t: any) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/[*:()]/g, ' ').replace(/\s+/g, ' ').trim();

/** Tên cột chấp nhận cho từng trường (đã bỏ dấu, chữ thường) */
const BI_DANH: Record<string, string[]> = {
  stt: ['stt', 'tt', 'so tt'],
  groupCode: ['ma nhom san pham', 'ma nhom sp', 'ma nhom vat tu', 'ma nhom vt', 'ma nhom', 'nhom'],
  productCode: ['ma san pham', 'ma sp', 'ma module', 'ma cau kien'],
  productName: ['ten san pham', 'ten sp', 'ten module', 'ten cau kien'],
  materialCode: ['ma vat tu', 'ma vt', 'ma hang', 'ma'],
  materialName: ['ten vat tu', 'ten vt', 'ten hang', 'ten'],
  unit: ['dvt', 'don vi tinh', 'don vi'],
  quantity: ['so luong', 'sl', 'khoi luong', 'kl', 'so luong dat'],
  norm: ['dinh muc'],
  maVatTuNCC: ['ma vl theo ncc', 'ma vat lieu theo ncc', 'ma vat lieu ncc', 'ma vl ncc', 'ma vat tu theo ncc', 'ma vat tu ncc', 'ma hang ncc', 'ma theo ncc', 'ma ncc'],
  brandCode: ['ma thuong hieu', 'ma th', 'ma mau', 'ma hang sx'],
  brandName: ['ten thuong hieu', 'ten th', 'thuong hieu', 'ten hang', 'hang', 'brand'],
  note: ['ghi chu', 'note'],
  category: ['chung loai vat tu', 'chung loai', 'loai vat tu'],
  giaCongNgoai: ['gia cong ngoai', 'gc ngoai', 'gcn', 'phan loai gia cong ngoai'],
};

function timCot(header: any[]): Record<string, number> {
  const ten = header.map(boDau);
  const cot: Record<string, number> = {};
  Object.entries(BI_DANH).forEach(([k, ds]) => {
    for (const b of ds) {
      const i = ten.findIndex((t, idx) => t === b && !Object.values(cot).includes(idx));
      if (i >= 0) { cot[k] = i; break; }
    }
  });
  return cot;
}

const laHangTieuDe = (r: any[]) => {
  const ten = r.map(boDau);
  return ten.some(t => ['ma vat tu', 'ma san pham', 'ma vt', 'ma sp'].includes(t));
};

/** Đọc mảng hàng (sheet_to_json header:1) thành dòng BOM */
export function docBangBom(rows: any[][]): { dong: DongBom[]; boQua: number } {
  const hIdx = rows.findIndex(r => Array.isArray(r) && laHangTieuDe(r));
  if (hIdx === -1) throw new Error('Không tìm thấy hàng tiêu đề có cột "Mã sản phẩm" hoặc "Mã vật tư". Dùng form mẫu tải từ hệ thống.');
  const cot = timCot(rows[hIdx]);
  // Form BOM vật tư: có cả Mã sản phẩm (module) và Mã vật tư → mã vật tư là khoá; ngược lại Mã sản phẩm là mã vật tư
  const coMaVT = cot.materialCode !== undefined && boDau(rows[hIdx][cot.materialCode]) !== 'ma';
  const cotMa = coMaVT ? cot.materialCode : cot.productCode;
  const cotTen = coMaVT ? (cot.materialName ?? cot.productName) : (cot.productName ?? cot.materialName);
  if (cotMa === undefined) throw new Error('File thiếu cột mã vật tư / mã sản phẩm.');
  const cotSL = cot.quantity ?? cot.norm;
  if (cotSL === undefined) throw new Error('File thiếu cột "Số lượng" (hoặc "Định mức").');

  const lay = (r: any[], i?: number) => (i === undefined ? '' : String(r[i] ?? '').trim());
  const dong: DongBom[] = [];
  let boQua = 0;
  rows.slice(hIdx + 1).forEach(r => {
    if (!Array.isArray(r)) return;
    const ma = lay(r, cotMa).toUpperCase();
    if (!ma) { if (r.some(x => String(x ?? '').trim())) boQua++; return; }
    if (laHangTieuDe(r)) return;
    const sl = Number(String(r[cotSL] ?? '').toString().replace(',', '.'));
    if (!(sl > 0)) { boQua++; return; }
    dong.push({
      groupCode: lay(r, cot.groupCode).toUpperCase(),
      materialCode: ma,
      materialName: lay(r, cotTen),
      unit: lay(r, cot.unit),
      quantity: Math.round(sl * 1000) / 1000,
      // File cũ có cột "Mã VL theo NCC": nay gộp vào Mã thương hiệu. File cũ chưa có cột Tên thương hiệu thì cột Mã thương hiệu là tên hãng
      ...(cot.brandName !== undefined
        ? { brandCode: lay(r, cot.brandCode) || lay(r, cot.maVatTuNCC), brandName: lay(r, cot.brandName) }
        : cot.maVatTuNCC !== undefined
          ? { brandCode: lay(r, cot.maVatTuNCC), brandName: lay(r, cot.brandCode) }
          : { brandCode: lay(r, cot.brandCode) }),
      note: lay(r, cot.note),
      category: lay(r, cot.category),
      ...(coMaVT && cot.productCode !== undefined ? { productCode: lay(r, cot.productCode), productName: lay(r, cot.productName) } : {}),
      ...((cot.giaCongNgoai !== undefined && docCoGCN(r[cot.giaCongNgoai])) || laNhomGCN(lay(r, cot.groupCode)) ? { giaCongNgoai: true } : {}),
    });
  });
  if (dong.length === 0) throw new Error('Không có dòng dữ liệu hợp lệ nào (cần mã và số lượng > 0).');
  return { dong, boQua };
}

/** Đọc file Excel BOM — dò sheet đầu tiên có hàng tiêu đề hợp lệ */
export async function docFileBom(file: File): Promise<{ dong: DongBom[]; boQua: number; sheet: string }> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  let loiDau: any = null;
  for (const ten of wb.SheetNames) {
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[ten], { header: 1, defval: '' });
    try { return { ...docBangBom(rows), sheet: ten }; } catch (e) { loiDau = loiDau || e; }
  }
  throw loiDau || new Error('Không đọc được file.');
}

/** Chuỗi thương hiệu của dòng BOM (dòng cũ chỉ có brandCode = tên hãng) */
export const thuongHieuBom = (d: any) => nhanThuongHieu(d?.brandName !== undefined ? d?.brandCode : '', d?.brandName !== undefined ? d?.brandName : d?.brandCode);

/** Cộng dồn số lượng theo mã vật tư + thương hiệu (cùng mã khác mã màu / hãng là hai dòng) */
export function gopTheoMa<T extends { materialCode: string; quantity: any }>(ds: T[]): Map<string, T & { quantity: number }> {
  const m = new Map<string, T & { quantity: number }>();
  ds.forEach(d => {
    const ma = String(d.materialCode || '').trim().toUpperCase();
    if (!ma) return;
    const k = khoaVatTu(ma, thuongHieuBom(d));
    const sl = Number(d.quantity) || 0;
    const cu = m.get(k);
    if (cu) cu.quantity = Math.round((cu.quantity + sl) * 1000) / 1000;
    else m.set(k, { ...d, materialCode: ma, quantity: sl });
  });
  return m;
}

interface DongChenhLech {
  materialCode: string;
  materialName: string;
  unit: string;
  /** Thương hiệu (mã · tên) */
  thuongHieu?: string;
  slTam: number;
  slChinh: number;
  /** Dòng gia công ngoài — xưởng đề nghị, không báo mua hàng / kho */
  giaCongNgoai?: boolean;
  /** > 0: cần đặt thêm; < 0: BOM tạm dư */
  chenh: number;
}

/** So BOM tạm với BOM chính theo mã vật tư */
export function soSanhBom(tam: Array<{ materialCode: string; quantity: any }>, chinh: Array<{ materialCode: string; quantity: any; materialName?: string; unit?: string }>,
  tenMa: (ma: string) => { name: string; unit: string } = () => ({ name: '', unit: '' })): DongChenhLech[] {
  const gT = gopTheoMa(tam);
  const gC = gopTheoMa(chinh);
  const ma = new Set([...gT.keys(), ...gC.keys()]);
  return [...ma].map(m => {
    const c = gC.get(m) as any;
    const t = gT.get(m) as any;
    const slTam = t?.quantity || 0;
    const slChinh = c?.quantity || 0;
    const goc = c || t;
    const tt = tenMa(goc.materialCode);
    return {
      materialCode: goc.materialCode,
      thuongHieu: thuongHieuBom(goc),
      materialName: c?.materialName || t?.materialName || tt.name || '',
      unit: c?.unit || t?.unit || tt.unit || '',
      slTam, slChinh, chenh: Math.round((slChinh - slTam) * 1000) / 1000,
      ...(laDongGCN(c || t) ? { giaCongNgoai: true } : {}),
    };
  }).sort((a, b) => b.chenh - a.chenh || a.materialCode.localeCompare(b.materialCode));
}

/**
 * Ghi BOM của dự án sang materialBOM (nguồn nhu cầu của Đề nghị vật tư, Mua hàng, tab Vật tư BOM ở Kho).
 *  - 'tam'  : thay các dòng BOM tạm cũ; dự án đã có BOM chính thì không ghi (BOM chính đã thay thế).
 *  - 'chinh': ghi đè toàn bộ BOM của dự án.
 */
export async function ghiBomChoCungUng(projectCode: string, customerCode: string, dongNhap: DongBom[], loai: 'tam' | 'chinh', nguoi: string) {
  // Mục GCN còn mang mã tự sinh kiểu cũ (GCN-01…) → đổi sang mã chuẩn GCN-<mã DA>-<2 ký tự đầu> khi ghi BOM
  const { items: dong } = chuanHoaMaGCN(dongNhap, projectCode, (r: any) => r?.giaCongNgoai === true && !!r.materialCode);
  const snap = await getDocs(query(collection(db, 'materialBOM'), where('projectCode', '==', projectCode)));
  if (loai === 'tam' && snap.docs.some(d => (d.data() as any).bomLoai === 'chinh')) return { boQua: true, soDong: 0 };
  // BOM tạm cũ (lần phát hành trước) — để so phần tăng khi phát hành lại
  const cuTam = loai === 'tam'
    ? snap.docs.filter(d => (d.data() as any).bomLoai === 'tam').map(d => {
      const x = d.data() as any;
      return { ...x, quantity: Number(x.norm ?? x.quantity) || 0 };
    })
    : [];
  const batch = writeBatch(db);
  snap.docs.forEach(d => {
    const x = d.data() as any;
    if (loai === 'chinh' || x.bomLoai === 'tam') batch.delete(d.ref);
  });
  dong.forEach((r, i) => {
    const id = `${projectCode}__${loai}__${r.materialCode}__${i}`.replace(/[/\\.#$[\]]/g, '_');
    batch.set(doc(db, 'materialBOM', id), {
      customerCode: customerCode || '',
      projectCode,
      productGroupCode: r.groupCode || '',
      productCode: r.productCode || (loai === 'tam' ? 'BOM-TAM' : 'BOM-CHINH'),
      productName: r.productName || (loai === 'tam' ? 'BOM tạm (kỹ thuật)' : 'BOM chính (kỹ thuật)'),
      materialCode: r.materialCode,
      materialName: r.materialName || '',
      materialCategory: r.groupCode || '',
      unit: r.unit || '',
      norm: r.quantity,
      brandCode: r.brandCode || '',
      ...(r.brandName !== undefined ? { brandName: r.brandName || '' } : {}),
      note: r.note || '',
      bomLoai: loai,
      giaCongNgoai: !!r.giaCongNgoai,
      ...(r.giaCongNgoai ? { materialCategory: TEN_NHOM_GCN, productGroupCode: NHOM_GCN, tepDinhKem: r.tepDinhKem || [] } : {}),
      ...(loai === 'chinh' && r.normTam != null ? { normTam: Number(r.normTam) || 0, chenhTam: Math.round(((Number(r.quantity) || 0) - (Number(r.normTam) || 0)) * 1000) / 1000 } : {}),
      nguon: 'ky_thuat',
      createdAt: serverTimestamp(),
      createdBy: nguoi,
    });
  });
  await batch.commit();
  // Báo Kế hoạch: Kỹ thuật đã phát hành BOM — căn cứ lập đề nghị vật tư (phần vật tư, không gồm gia công ngoài)
  const gcn = dong.filter(laDongGCN);
  const tenBom = loai === 'tam' ? 'BOM tạm' : 'BOM chính';
  const phatHanhLai = loai === 'chinh' && snap.docs.some(d => (d.data() as any).bomLoai === 'chinh');
  await addDoc(collection(db, 'notifications'), {
    title: `${phatHanhLai ? 'Kỹ thuật cập nhật lại' : 'Kỹ thuật phát hành'} ${tenBom} dự án ${projectCode}`,
    content: `${nguoi || 'Kỹ thuật'} đã ${phatHanhLai ? 'cập nhật lại BOM chính' : `phát hành ${loai === 'tam' ? 'BOM tạm' : 'BOM chính (ghi đè BOM tạm)'}`} gồm ${dong.length - gcn.length} dòng vật tư${gcn.length ? ` (và ${gcn.length} mục gia công ngoài chuyển xưởng)` : ''}. Kế hoạch lập đề nghị vật tư theo BOM này — vật tư đã đề nghị (kể cả phiếu chờ duyệt) được trừ tự động, không lập trùng.`,
    type: 'info', targetRoles: gopVaiTro(['planning_manager', 'production_director', 'admin', 'mod_x1'], vaiTroKeHoach()), targetUsers: [], readBy: [],
    linkTo: 'supply-request', projectCode, createdAt: serverTimestamp(),
  }).catch(() => {});
  if (gcn.length) await thongBaoGCNXuong(projectCode, gcn, tenBom, nguoi);
  // Phát hành lại BOM tạm: mã tăng so với lần trước → báo Kế hoạch / Mua hàng / Kho đặt thêm
  if (loai === 'tam' && cuTam.length) {
    const chenh = soSanhBom(cuTam, dong);
    if (chenh.some(d => d.chenh > 0)) await thongBaoCanDatThem(projectCode, chenh, nguoi, 'tam').catch(() => {});
  }
  return { boQua: false, soDong: dong.length, soGCN: gcn.length };
}

/**
 * Sau khi BOM chính đã phát hành: người dùng chỉ được sửa bản vẽ / tài liệu đính kèm (tepDinhKem)
 * của các mục gia công ngoài. Ghi lại tepDinhKem sang đúng các dòng BOM chính trên materialBOM
 * để đề nghị gia công ngoài của xưởng nhận bản vẽ mới.
 */
export async function capNhatTepGCN(projectCode: string, items: any[]) {
  if (!projectCode) return;
  const gcnGoc = (items || []).filter((it) => it.giaCongNgoai && it.materialCode);
  if (!gcnGoc.length) return;
  const { items: gcn, doiMa } = chuanHoaMaGCN(gcnGoc, projectCode, (r: any) => r?.giaCongNgoai === true && !!r.materialCode);
  const theoMa = new Map<string, any[]>();
  gcn.forEach((it) => {
    const ma = String(it.materialCode).trim().toUpperCase();
    if (!theoMa.has(ma)) theoMa.set(ma, it.tepDinhKem || []);
  });
  doiMa.forEach((moi, cu) => { if (!theoMa.has(moi)) theoMa.set(moi, theoMa.get(cu) || []); });
  const snap = await getDocs(query(collection(db, 'materialBOM'), where('projectCode', '==', projectCode)));
  const batch = writeBatch(db);
  let doi = 0;
  snap.docs.forEach((d) => {
    const x: any = d.data();
    if (x.bomLoai !== 'chinh' || x.giaCongNgoai !== true) return;
    const ma = String(x.materialCode || '').trim().toUpperCase();
    const maMoi = chuanHoaMaGCN([x], projectCode, (r: any) => r?.giaCongNgoai === true && !!r.materialCode).items[0]?.materialCode || ma;
    const khoa = [ma, String(maMoi).trim().toUpperCase(), ...[...doiMa.entries()].filter(([, m]) => m === maMoi).map(([c]) => c)].find((k) => theoMa.has(k));
    if (!khoa) return;
    const tep = theoMa.get(khoa) || [];
    const capNhat: any = { tepDinhKem: tep };
    if (maMoi !== ma) capNhat.materialCode = maMoi;
    batch.update(d.ref, capNhat);
    doi += 1;
  });
  if (doi) await batch.commit();
}

/** Báo thủ kho kiêm mua hàng xưởng: BOM phát hành có mục gia công ngoài → lập đề nghị gia công ngoài cho dự án */
async function thongBaoGCNXuong(projectCode: string, gcn: DongBom[], tenBom: string, nguoi: string) {
  // Đã đề nghị gia công ngoài (phiếu xưởng chưa từ chối / huỷ) thì không báo lập lại — chỉ báo phần còn thiếu
  const daGCN = new Map<string, number>();
  try {
    const snap = await getDocs(query(collection(db, 'purchaseRequests'), where('projectCode', '==', projectCode)));
    snap.docs.forEach(s => {
      const x = s.data() as any;
      if (!laPhieuGCN(x) || x.gcnTrangThai === 'tu_choi' || x.gcnTrangThai === 'da_huy') return;
      (x.items || []).forEach((i: any) => {
        const k = khoaMucBomKT(i.materialCode, i.materialName);
        daGCN.set(k, (daGCN.get(k) || 0) + (Number(i.quantity) || 0));
      });
    });
  } catch { /* không đọc được phiếu xưởng thì giữ danh sách gốc */ }
  const conLai = gcn.map(d => ({
    ...d,
    quantity: Math.round(((Number(d.quantity) || 0) - (daGCN.get(khoaMucBomKT(d.materialCode, d.materialName)) || 0)) * 1000) / 1000,
  })).filter(d => d.quantity > 0);
  if (conLai.length === 0) return;
  const tom = conLai.slice(0, 6).map(d => `${d.materialCode}${d.materialName ? ` ${d.materialName}` : ''} ×${d.quantity}${d.unit ? ' ' + d.unit : ''}`).join(', ');
  await addDoc(collection(db, 'notifications'), {
    title: `${tenBom} ${projectCode}: ${conLai.length} mục gia công ngoài — lập đề nghị gia công ngoài`,
    content: `${nguoi || 'Kỹ thuật'} phát hành ${tenBom} dự án ${projectCode} có ${conLai.length} mục phân loại Gia công ngoài chưa đề nghị đủ: ${tom}${conLai.length > 6 ? '…' : ''}. Thủ kho kiêm mua hàng xưởng lập đề nghị gia công ngoài (Kế hoạch kiểm → ĐNMH → CEO duyệt).`,
    type: 'warning', ...(await nguoiNhanBuoc('lap_dnvt_xuong', ['admin'])), readBy: [],
    linkTo: `outsourcing?lap=gia_cong&pc=${encodeURIComponent(projectCode)}`,
    giaCongNgoai: conLai.map(d => ({ materialCode: d.materialCode, materialName: d.materialName || '', quantity: d.quantity, unit: d.unit || '' })),
    projectCode, createdAt: serverTimestamp(),
  }).catch(() => {});
}

/**
 * Gắn số lượng BOM tạm vào các dòng BOM chính (theo mã + thương hiệu). Nhiều dòng cùng khoá thì dòng đầu nhận
 * toàn bộ số BOM tạm, các dòng sau 0 — tổng theo khoá vẫn đúng.
 */
export function ganSoBomTam(dong: DongBom[], tam: Array<{ materialCode: string; quantity: any }>): DongBom[] {
  const gT = gopTheoMa(tam);
  const daGan = new Set<string>();
  return dong.map(r => {
    const k = khoaVatTu(String(r.materialCode || '').trim().toUpperCase(), thuongHieuBom(r));
    if (daGan.has(k)) return { ...r, normTam: 0 };
    daGan.add(k);
    return { ...r, normTam: Number(gT.get(k)?.quantity) || 0 };
  });
}

/**
 * Đã ĐNVT (theo BOM tạm) dư so với BOM chính mà phiếu còn chờ duyệt: báo người lập và người duyệt ĐNVT,
 * liên kết thẳng tới phiếu để điều chỉnh giảm trước khi duyệt. Phiếu đã duyệt thì không thông báo.
 */
export async function thongBaoDuTam(
  projectCode: string,
  du: Array<DongChenhLech & { du: number; phieuCho: Array<{ so: string; id?: string; boi?: string }> }>,
  nguoi: string,
) {
  if (du.length === 0) return;
  const tom = du.slice(0, 6).map(d => `${d.materialCode}${d.thuongHieu ? ` (${d.thuongHieu})` : ''} dư ${d.du}${d.unit ? ' ' + d.unit : ''}`).join(', ');
  const phieu = [...new Map(du.flatMap(d => d.phieuCho).map(p => [p.so, p])).values()];
  await addDoc(collection(db, 'notifications'), {
    title: `BOM chính ${projectCode}: ${du.length} mục đã đề nghị vật tư dư — điều chỉnh ${phieu.map(p => p.so).join(', ')}`,
    content: `${nguoi} đã phát hành BOM chính thấp hơn số đã đề nghị theo BOM tạm: ${tom}${du.length > 6 ? '…' : ''}. Phiếu chưa duyệt — điều chỉnh giảm số lượng trước khi duyệt.`,
    type: 'warning',
    targetRoles: gopVaiTro(['planning_manager', 'mod_x2', 'admin'], vaiTroKeHoach()),
    targetUsers: [...new Set(phieu.map(p => p.boi).filter(Boolean))], readBy: [],
    linkTo: phieu[0]?.id ? `supply-request?id=${encodeURIComponent(phieu[0].id)}&dieuChinh=1` : 'supply-request',
    duThua: du.map(({ phieuCho, ...d }) => ({ ...d, phieu: phieuCho.map(p => p.so) })),
    projectCode,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

/** Thông báo cho mua hàng / kế hoạch các mã cần đặt thêm sau khi BOM chính ghi đè BOM tạm */
export async function thongBaoCanDatThem(projectCode: string, ds: DongChenhLech[], nguoi: string, loai: 'tam' | 'chinh' = 'chinh') {
  const goc = ds.filter(d => d.chenh > 0 && !d.giaCongNgoai);
  if (goc.length === 0) return;
  // Đã đề nghị vật tư (mọi phiếu chưa bị từ chối, kể cả đang chờ duyệt) → chỉ báo phần còn thiếu,
  // vật tư đã đề nghị đủ thì không báo đề nghị lại khi Kỹ thuật cập nhật / phát hành lại BOM
  let daDN = new Map<string, DaDeNghi>();
  try {
    const snap = await getDocs(query(collection(db, 'supplyRequests'), where('projectCode', '==', projectCode)));
    daDN = gomDaDNVT(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })), projectCode);
  } catch { /* không đọc được phiếu thì giữ danh sách gốc */ }
  const demMa = new Map<string, number>();
  ds.forEach(d => demMa.set(d.materialCode, (demMa.get(d.materialCode) || 0) + 1));
  const can = goc
    .map(d => {
      const da = timDaDNVT(daDN, d.materialCode, d.thuongHieu || '', demMa.get(d.materialCode) === 1);
      const con = Math.round(((Number(d.slChinh) || 0) - (da?.sl || 0)) * 1000) / 1000;
      return { ...d, chenh: con, ...(da?.sl ? { daDeNghi: da.sl } : {}) };
    })
    .filter(d => d.chenh > 0);
  if (can.length === 0) return;
  const tom = can.slice(0, 6).map(d => `${d.materialCode}${d.thuongHieu ? ` (${d.thuongHieu})` : ''} +${d.chenh}${d.unit ? ' ' + d.unit : ''}`).join(', ');
  const tenBom = loai === 'tam' ? 'BOM tạm' : 'BOM chính';
  await addDoc(collection(db, 'notifications'), {
    title: `${tenBom} ${projectCode}${loai === 'tam' ? ' cập nhật' : ''}: ${can.length} mục cần đặt hàng thêm`,
    content: loai === 'tam'
      ? `${nguoi} đã cập nhật, phát hành lại BOM tạm. Còn phải đề nghị (đã trừ phần đã đề nghị): ${tom}${can.length > 6 ? '…' : ''}. Vật tư đã đề nghị đủ không báo lại.`
      : `${nguoi} đã cập nhật BOM chính, ghi đè BOM tạm. Còn phải đề nghị (đã trừ phần đã đề nghị, kể cả phiếu chờ duyệt): ${tom}${can.length > 6 ? '…' : ''}. Vật tư đã đề nghị đủ không báo lại — ĐNVT tự trừ số đã đề nghị để không lập trùng.`,
    type: 'warning',
    targetRoles: gopVaiTro(['purchasing_manager', 'purchasing_staff', 'planning_manager', 'warehouse_manager', 'mod_x2', 'admin', 'ceo'], vaiTroKeHoach(), vaiTroMuaHang(), vaiTroKho()),
    targetUsers: [], readBy: [], linkTo: 'supply-request',
    canDatThem: can,
    projectCode,
    createdAt: serverTimestamp(),
  });
}
