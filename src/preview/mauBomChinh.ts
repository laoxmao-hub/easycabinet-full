/**
 * DỮ LIỆU MẪU — BOM TẠM → BOM CHÍNH → ĐỀ NGHỊ VẬT TƯ (chỉ bản demo)
 *
 * Dự án MAU-BOMCHINH: Kỹ thuật đã phát hành BOM tạm, Kế hoạch đã lập 2 ĐNVT theo BOM tạm
 * (DNCC-…-001 đã duyệt — kho đã xuất phần cấp từ kho, DNCC-…-002 còn chờ duyệt), rồi Kỹ thuật phát hành BOM chính ghi đè BOM tạm.
 * Vật tư mẫu riêng (MAU-BC-…) để số tồn khớp đúng câu chuyện, không lẫn với dự án mẫu khác.
 *
 * Quy tắc: BOM tạm → ĐNVT = BOM tạm, trong đó cấp từ kho = tồn, phần thiếu mới đặt mua.
 *          BOM chính → cần đề nghị thêm = BOM chính − đã ĐNVT; cấp từ kho phần tồn còn lại; cần đặt mua = phần thiếu.
 *
 *   Mã         BOM tạm  Tồn lúc ĐNVT  ĐNVT trước (cấp kho · mua)   Tồn nay  BOM chính  Cần đề nghị thêm  Cấp kho  Cần đặt mua
 *   MDF 18     40       42            40 (40 · 0)   001 đã duyệt   2        48         8                 2        6
 *   Ray 500    30       10            30 (10 · 20)  002 chờ duyệt  10 giữ   36         6                 0        6
 *   Sơn PU     60       20            60 (20 · 40)  001 đã duyệt   0        50         dư 10 · phiếu đã duyệt → không lập thêm, không thông báo
 *   Bản lề     120      —             chưa lập                     240      140        140               140      0
 *   Tay nắm    —        —             (mã mới ở BOM chính)         4        32         32                4        28
 *   Acrylic    10       8             10 (8 · 2)    002 chờ duyệt  8 giữ    6          dư 4 · phiếu chờ duyệt → nút Điều chỉnh 002 (10 → 6)
 *   MDF 9      20       12            12 (12 · 0)   001 đã duyệt   0        20         8                 0        8
 *
 * Kỹ thuật › MAU-BOMCHINH › Bước 05 hiện bảng so BOM tạm – BOM chính kèm Tồn kho, Đã ĐNVT, Cần đề nghị thêm, Cần đặt mua.
 * Id cố định (mau_bc_…) nên nạp lại không trùng; xoaMauBomChinh() xoá trọn bộ.
 */
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { nhanThuongHieu } from '../lib/thuongHieu';

const PC = 'MAU-BOMCHINH';
const TEN_DA = 'Dự án mẫu · BOM tạm → BOM chính';
const KHOA_KT = 'draco-project-extras-v1'; // phần bổ sung dự án của màn Kỹ thuật (engineeringStore, dùng chung)
const ngay = (lech: number) => new Date(Date.now() + lech * 864e5).toISOString().slice(0, 10);
const luc = (truoc: number) => new Date(Date.now() - truoc * 864e5).toISOString();
const vn = (truoc: number) => new Date(Date.now() - truoc * 864e5).toLocaleString('vi-VN');

/** [mã, tên, ĐVT, nhóm, mã TH, tên TH, quy cách, đơn giá, tồn hiện tại, SL BOM tạm, SL BOM chính] */
const DONG: Array<[string, string, string, string, string, string, string, number, number, number, number]> = [
  ['MAU-BC-MDF18', 'MDF chống ẩm 18mm Melamine trắng', 'Tấm', 'VCN', 'MS-101', 'An Cường', '1220×2440×18 · Melamine trắng', 690000, 2, 40, 48],
  ['MAU-BC-RAY500', 'Ray bi giảm chấn 500mm tủ áo', 'Bộ', 'PK', '433.32.551', 'Hafele', 'L500 · tải 30kg', 265000, 10, 30, 36],
  ['MAU-BC-SONPU', 'Sơn PU lót trắng gốc dầu', 'Lít', 'SON', 'PU-W02', 'Inchem', 'Thùng 18L', 118000, 0, 60, 50],
  ['MAU-BC-BLGC', 'Bản lề giảm chấn trùm nửa', 'Cái', 'PK', '311.02.500', 'Hafele', '110° · trùm nửa', 46000, 240, 120, 140],
  ['MAU-BC-TN160', 'Tay nắm nhôm âm 160mm đen mờ', 'Cái', 'PK', 'TN-160B', 'Hafele', 'L160 · đen mờ', 72000, 4, 0, 32],
  ['MAU-BC-ACR18', 'MDF 18mm phủ Acrylic trắng bóng', 'Tấm', 'VCN', 'AC-201', 'An Cường', '1220×2440×18 · Acrylic', 1680000, 8, 10, 6],
  ['MAU-BC-MDF9', 'MDF chống ẩm 9mm Melamine trắng', 'Tấm', 'VCN', 'MS-101', 'An Cường', '1220×2440×9 · Melamine trắng', 455000, 0, 20, 20],
];
const NHOM_TEN: Record<string, string> = { VCN: 'Ván công nghiệp', PK: 'Phụ kiện', SON: 'Sơn' };
const dong = (ma: string) => DONG.find(d => d[0] === ma)!;

/** Dòng ĐNVT như màn Đề nghị vật tư ghi: số đề nghị, tồn lúc lập, tách cấp kho / phải mua */
const dongDN = (ma: string, sl: number, tonLucLap: number) => {
  const [code, ten, dvt, , maTH, tenTH] = dong(ma);
  const cap = Math.min(sl, tonLucLap);
  return { materialCode: code, materialName: ten, brand: tenTH, maThuongHieu: maTH, unit: dvt, slBom: sl, nhuCau: sl, tonKho: tonLucLap, capTuKho: cap, phaiMua: sl - cap, ngayCanGiao: ngay(12) };
};

const PHIEU: Array<[string, Record<string, any>]> = [
  ['mau_bc_dn1', {
    soPhieu: `DNCC-${PC}-001`, projectCode: PC, projectName: TEN_DA, ngayCanGiao: ngay(5),
    items: [dongDN('MAU-BC-MDF18', 40, 42), dongDN('MAU-BC-SONPU', 60, 20), dongDN('MAU-BC-MDF9', 12, 12)],
    status: 'approved', approvedByName: 'Nguyễn Thành Đạt', approvedAt: luc(9), createdAt: luc(12), createdBy: '', createdByName: 'Lê Thị Kế Hoạch',
  }],
  ['mau_bc_dn2', {
    soPhieu: `DNCC-${PC}-002`, projectCode: PC, projectName: TEN_DA, ngayCanGiao: ngay(8),
    items: [dongDN('MAU-BC-RAY500', 30, 10), dongDN('MAU-BC-ACR18', 10, 8)],
    status: 'pending', createdAt: luc(3), createdBy: '', createdByName: 'Lê Thị Kế Hoạch',
  }],
];

/** Dòng BOM chính đã ghi đè BOM tạm (mang theo SL BOM tạm) — như Kỹ thuật bấm «Ghi đè BOM tạm» */
const dsBom = () => DONG.map(([ma, ten, dvt, nhom, maTH, tenTH, , , , tam, chinh], i) => [`mau_bc_bom${i + 1}`, {
  customerCode: 'MAU-KH03', projectCode: PC, productGroupCode: nhom, productCode: 'BOM-CHINH', productName: 'BOM chính (kỹ thuật)',
  materialCode: ma, materialName: ten, materialCategory: nhom, unit: dvt, norm: chinh, brandCode: maTH, brandName: tenTH, note: '',
  bomLoai: 'chinh', giaCongNgoai: false, normTam: tam, chenhTam: chinh - tam, nguon: 'ky_thuat', createdAt: luc(1), createdBy: 'Trưởng phòng Kỹ thuật',
}] as [string, Record<string, any>]);

/** Phần bổ sung của màn Kỹ thuật: BOM tạm đã phát hành, rồi BOM chính ghi đè */
function bomKyThuat() {
  const item = (ma: string, sl: number, i: number) => {
    const [code, ten, dvt, nhom, maTH, tenTH] = dong(ma);
    return { id: `mau_bc_it${i}`, groupCode: nhom, materialCode: code, materialName: ten, unit: dvt, quantity: sl, brandCode: maTH, brandName: tenTH, note: '' };
  };
  const chenh = DONG.map(([ma, ten, dvt, , maTH, tenTH, , , , tam, chinh]) => ({
    materialCode: ma, materialName: ten, unit: dvt, thuongHieu: nhanThuongHieu(maTH, tenTH), slTam: tam, slChinh: chinh, giaCongNgoai: false, chenh: chinh - tam,
  }));
  return {
    files: [], note: '', uploadedBy: 'Trưởng phòng Kỹ thuật', uploadedAt: ngay(-1),
    items: DONG.map(([ma, , , , , , , , , , chinh], i) => item(ma, chinh, i + 1)),
    banTamCu: DONG.filter(d => d[9] > 0).map(([ma, , , , , , , , , tam], i) => item(ma, tam, i + 101)),
    phatHanhLuc: vn(14), phatHanhBoi: 'Nhân viên Kỹ thuật', phatHanhGCN: 0,
    bomChinh: { luc: vn(1), boi: 'Trưởng phòng Kỹ thuật', nguon: 'file', tenFile: `BOM-chinh-${PC}.xlsx`, soMa: DONG.length, soGCN: 0 },
    canDatThem: chenh.filter(d => d.chenh > 0),
    duThua: chenh.filter(d => d.chenh < 0),
    nhapChinh: null,
  };
}

async function suaPhanKyThuat(sua: (m: Record<string, any>) => void) {
  const ref = doc(db, 'engineeringStore', encodeURIComponent(KHOA_KT).replace(/\./g, '%2E'));
  const snap = await getDoc(ref).catch(() => null);
  let m: Record<string, any> = {};
  try { m = JSON.parse(String((snap?.data() as any)?.value || '{}')) || {}; } catch { m = {}; }
  sua(m);
  await setDoc(ref, { value: JSON.stringify(m) });
}

/** Nạp (hoặc nạp lại) bộ mẫu BOM tạm → BOM chính */
export async function napMauBomChinh() {
  await setDoc(doc(db, 'projectConfigs', PC), {
    projectCode: PC, projectName: TEN_DA, customerCode: 'MAU-KH03', diaDiem: 'Trần Phú, Nha Trang', giaTriHopDong: 1250000000,
    ngayBatDau: ngay(-20), ngayKetThuc: ngay(40), ghiChu: 'Dự án mẫu: BOM tạm đã lập ĐNVT, rồi phát hành BOM chính', qldaTen: 'Phạm Quốc Dự',
    projectOrder: -990, isCompleted: false, createdAt: luc(20), createdByName: 'Dữ liệu mẫu',
  });
  for (const [i, [code, name, unit, nhom, maTH, tenTH, quyCach, gia, ton]] of DONG.entries()) {
    await setDoc(doc(db, 'materials', `mau_bc_vt${i + 1}`), {
      code, name, category: NHOM_TEN[nhom] || nhom, unit, currentStock: ton, minStock: 0, donGia: gia, maThuongHieu: maTH, brand: tenTH, quyCach, loaiKho: 'bom', status: 'active', createdAt: luc(60),
    });
  }
  for (const [id, d] of dsBom()) await setDoc(doc(db, 'materialBOM', id), d);
  for (const [id, d] of PHIEU) await setDoc(doc(db, 'supplyRequests', id), d);
  await suaPhanKyThuat(m => { m[PC] = { ...(m[PC] || {}), bomTam: bomKyThuat() }; });
}

/** Xoá bộ mẫu BOM tạm → BOM chính */
export async function xoaMauBomChinh() {
  const xoa = (c: string, id: string) => deleteDoc(doc(db, c, id)).catch(() => {});
  await xoa('projectConfigs', PC);
  for (const [id] of dsBom()) await xoa('materialBOM', id);
  for (let i = 1; i <= DONG.length; i++) await xoa('materials', `mau_bc_vt${i}`);
  for (const [id] of PHIEU) await xoa('supplyRequests', id);
  await suaPhanKyThuat(m => { delete m[PC]; }).catch(() => {});
}
