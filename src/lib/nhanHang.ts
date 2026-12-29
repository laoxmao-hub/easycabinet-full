/**
 * KHO NHẬN HÀNG NHÀ CUNG CẤP
 *
 * Quy trình: mua hàng phát hành đơn (purchaseOrders, mỗi NCC một đơn) → gửi NCC → NCC xác nhận.
 * Hàng về thì KHO kiểm, nhập số lượng thực nhận và bấm xác nhận — mua hàng không bấm nhận hàng,
 * chỉ thấy trạng thái đơn. Xác nhận ở kho làm cùng lúc:
 *  - cộng tồn từng mã vật tư, ghi sổ kho (stockTransactions) + phiếu nhập PN-… (stockReceipts)
 *  - phiếu giao nhận hàng hoá (goodsReceipts) để đối chiếu
 *  - đơn đặt hàng chuyển "Đã nhận hàng" (kho xác nhận)
 *  - khi mọi đơn tách từ một ĐNMH đã nhận đủ thì ĐNMH chuyển "Đã về kho"
 */
import { ngaySomNhat } from './ngayCanGiao';
import { collection, doc, getDocs, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { dongSoKho, maPhieuKho } from './soKho';
import { khopChuoiThuongHieu, tachThuongHieu, timBienThe } from './thuongHieu';
import type { TepChungTu } from './chungTuKho';
import { taiTatCaVatTu, khoCuaVatTu } from './materialSources';

export interface DongNhanHang {
  materialCode: string;
  materialName: string;
  /** Thương hiệu gộp "Mã · Tên" theo đơn đặt hàng — kho nhập đúng vật tư của thương hiệu đó */
  brand?: string;
  unit: string;
  slDat: number;
  slNhan: number;
  supplierCode?: string;
  donGia?: number;
  ghiChu?: string;
}

export interface PhieuChoNhan {
  /** 'po' = đơn đặt hàng NCC; 'dnmh' = ĐNMH cũ chưa tách đơn */
  nguon: 'po' | 'dnmh';
  id: string;
  soDon: string;
  projectCode: string;
  projectName?: string;
  supplierCode?: string;
  supplierName?: string;
  nguonDNMH?: string;
  ngayGiaoDuKien?: string;
  /** Ngày cần giao theo phiếu Đề Nghị Vật Tư */
  ngayCanGiao?: string;
  trangThai: string;
  dong: DongNhanHang[];
}

const so = (n: any) => Math.round((Number(n) || 0) * 1000) / 1000;

/**
 * Đơn đặt hàng chờ kho nhận: NCC đã xác nhận và đã thanh toán (có ĐNTT được chi qua phiếu chi) — theo quy trình
 * xác nhận → hợp đồng → thanh toán → kho nhận hàng. Không truyền dntt thì giữ cách cũ (đơn đã duyệt ĐNMH, chưa nhận).
 */
export function dsChoNhan(po: any[], dnmh: any[], dntt?: any[]): PhieuChoNhan[] {
  // Đơn gia công ngoài: xưởng nhận ở Sản xuất › Đề nghị vật tư - Gia công ngoài, không nhập kho.
  // Đơn vật tư dùng chung xưởng (loaiPhieu 'vat_tu') thì kho nhận và cộng tồn như đơn mua thường.
  const tuPO: PhieuChoNhan[] = po
    .filter(d => d.phamVi !== 'xuong_gcn' || d.loaiPhieu === 'vat_tu')
    .filter(d => d.status !== 'received' && d.dnmhDuyetBoi
      && (!dntt || (d.status === 'confirmed' && dntt.some(x => x.poId === d.id && x.status === 'paid'))))
    .map(d => ({
      nguon: 'po' as const, id: d.id, soDon: d.soPO || d.id,
      projectCode: d.projectCode || '', projectName: d.projectName || '',
      supplierCode: d.supplierCode || '', supplierName: d.supplierName || d.supplierCode || '',
      nguonDNMH: d.nguonDNMH || '', ngayGiaoDuKien: d.ngayGiaoDuKien || '', trangThai: d.status,
      ngayCanGiao: d.ngayCanGiao || ngaySomNhat((d.items || []).map((i: any) => i.ngayCanGiao)),
      dong: (d.items || []).map((i: any) => ({
        materialCode: i.materialCode, materialName: i.materialName || '', brand: i.brand && i.brand !== '—' ? i.brand : '', unit: i.unit || '',
        slDat: so(i.quantity), slNhan: so(i.quantity), supplierCode: d.supplierCode || '', donGia: Number(i.donGia) || 0,
      })),
    }));
  // ĐNMH đã đặt hàng nhưng không có đơn NCC nào (dữ liệu trước khi tách đơn theo NCC)
  const coPO = new Set(po.map(d => d.nguonDNMH).filter(Boolean));
  const tuDNMH: PhieuChoNhan[] = dnmh
    .filter(d => d.phamVi !== 'xuong_gcn' && d.status === 'ordered' && d.duyetBoi && !coPO.has(d.soPhieu))
    .map(d => ({
      nguon: 'dnmh' as const, id: d.id, soDon: d.soDonHang || d.soPhieu,
      projectCode: d.projectCode || '', projectName: d.projectName || '',
      nguonDNMH: d.soPhieu, ngayGiaoDuKien: d.ngayGiaoDuKien || '', trangThai: 'ordered',
      ngayCanGiao: d.ngayCanGiao || ngaySomNhat((d.items || []).map((i: any) => i.ngayCanGiao)),
      supplierName: [...new Set((d.items || []).map((i: any) => i.chonNCC).filter(Boolean))].join(', '),
      dong: (d.items || []).map((i: any) => ({
        materialCode: i.materialCode, materialName: i.materialName || '', brand: i.brand && i.brand !== '—' ? i.brand : '', unit: i.unit || '',
        slDat: so(i.quantity), slNhan: so(i.quantity), supplierCode: i.chonNCC || '', donGia: Number(i.donGia) || 0,
      })),
    }));
  // Ưu tiên ngày cần giao (gấp lên trước), không có thì theo ngày NCC hẹn giao
  return [...tuPO, ...tuDNMH].sort((a, b) =>
    (a.ngayCanGiao || a.ngayGiaoDuKien || '9').localeCompare(b.ngayCanGiao || b.ngayGiaoDuKien || '9'));
}

/** Tuỳ chọn khi nhận hàng từ màn Nhập kho: số phiếu đặt trước (để gắn chứng từ), chứng từ đã tải lên, ngày nhập */
export interface TuyChonNhanHang { maPN?: string; chungTu?: TepChungTu[]; ngayNhap?: string }

/** Kho xác nhận đã nhận hàng. Trả về danh sách mã không có trong Danh mục vật tư (không cộng tồn được). */
export async function khoXacNhanNhanHang(p: PhieuChoNhan, dong: DongNhanHang[], nguoi: string, email: string, ghiChu = '', tuyChon: TuyChonNhanHang = {}) {
  // Gộp cả 3 nguồn vật tư (kh_inventory, kh_materials, materials)
  const dsMat: any[] = [];
  const theoMa = new Map<string, any>();
  (await taiTatCaVatTu()).forEach((m: any) => {
    if (m.code) { const v = { ...m, code: String(m.code).toUpperCase() }; theoMa.set(v.code, v); dsMat.push(v); }
  });

  const batch = writeBatch(db);
  const maPN = tuyChon.maPN || maPhieuKho('PN');
  const chungTu = tuyChon.chungTu || [];
  // Ngày nhập chọn trên phiếu (giờ lấy theo lúc phát hành) — sổ kho sắp theo createdAt
  const lucNhap = tuyChon.ngayNhap ? `${tuyChon.ngayNhap}T${new Date().toTimeString().slice(0, 8)}` : '';
  const dongPhieu: any[] = [];
  const khongCoMa: string[] = [];
  const daCong = new Map<string, number>();
  /** Collection thật của từng bản ghi được cộng tồn */
  const daCongKho = new Map<string, string>();
  dong.forEach(i => {
    if (!(i.slNhan > 0)) return;
    const goc = theoMa.get(String(i.materialCode || '').toUpperCase());
    if (!goc) { khongCoMa.push(i.materialCode); return; }
    // Nhập đúng vật tư của thương hiệu trên đơn: mã gốc khớp thì dùng mã gốc, có biến thể thì dùng biến thể,
    // mã gốc chưa ghi thương hiệu và chưa có tồn thì ghi thương hiệu cho mã gốc. Không tự sinh mã mới —
    // chưa có mã cho thương hiệu thì báo thiếu (khongCoMa) và không cộng tồn.
    let mat = goc;
    if (i.brand && !khopChuoiThuongHieu(goc, i.brand)) {
      const bt = timBienThe(dsMat, goc, goc.code, i.brand);
      const th = tachThuongHieu(i.brand);
      if (bt) mat = bt;
      else if (!goc.brand && !goc.maThuongHieu && !(Number(goc.currentStock) > 0) && !daCong.has(goc.id)) {
        batch.update(doc(db, khoCuaVatTu(goc), goc.id), { brand: th.brand, maThuongHieu: th.maThuongHieu });
        Object.assign(goc, th);
      } else {
        // Không tự sinh mã: chưa có mã cho thương hiệu này trong danh mục → báo thiếu, không cộng tồn
        khongCoMa.push(`${goc.code}${i.brand ? ` (${i.brand})` : ''}`);
        return;
      }
    }
    // Một mã xuất hiện nhiều dòng thì cộng nối tiếp để tồn trước/sau đúng
    const truoc = daCong.has(mat.id) ? daCong.get(mat.id)! : (Number(mat.currentStock) || 0);
    const sau = so(truoc + i.slNhan);
    daCong.set(mat.id, sau);
    daCongKho.set(mat.id, khoCuaVatTu(mat));
    batch.set(doc(collection(db, 'stockTransactions')), { ...dongSoKho({
      type: 'IMPORT', materialId: mat.id, materialCode: mat.code || i.materialCode,
      materialName: i.materialName || mat.name || '', unit: i.unit || mat.unit || '',
      quantity: i.slNhan, stockBefore: truoc, stockAfter: sau, ticketCode: maPN,
      projectCode: p.projectCode, projectName: p.projectName,
      refType: 'purchaseRequest', refCode: p.soDon, supplierCode: i.supplierCode || p.supplierCode || '',
      donGia: i.donGia || 0, createdBy: nguoi, createdByEmail: email,
    }), ...(lucNhap ? { createdAt: lucNhap } : {}), ...(ghiChu ? { ticketNote: ghiChu } : {}), ...(chungTu.length ? { soChungTu: chungTu.length } : {}),
      nhaCungCap: p.supplierName || p.supplierCode || '',
      ...(mat.loaiKho ? { loaiKho: mat.loaiKho } : {}) });
    dongPhieu.push({ materialId: mat.id, materialCode: mat.code || i.materialCode, materialName: i.materialName || mat.name || '', brand: i.brand || '', quantity: i.slNhan, unit: i.unit || mat.unit || '' });
  });
  daCong.forEach((sau, id) => batch.update(doc(db, daCongKho.get(id) || 'materials', id), { currentStock: sau }));

  if (dongPhieu.length > 0) {
    batch.set(doc(collection(db, 'stockReceipts')), {
      receiptCode: maPN, supplier: p.supplierName || p.supplierCode || '', items: dongPhieu,
      projectCode: p.projectCode, refType: 'purchaseRequest', refCode: p.soDon,
      ...(ghiChu ? { ghiChu } : {}), ...(tuyChon.ngayNhap ? { ngayNhap: tuyChon.ngayNhap } : {}), chungTu,
      createdBy: nguoi, createdAt: new Date().toISOString(),
    });
  }

  const thieu = dong.filter(i => i.slNhan < i.slDat);
  batch.set(doc(collection(db, 'goodsReceipts')), {
    soPhieu: `GNHH-${p.projectCode}-${Date.now().toString().slice(-5)}`,
    projectCode: p.projectCode, projectName: p.projectName || '',
    donHang: p.soDon, soPO: p.nguon === 'po' ? p.soDon : '', nguonDNMH: p.nguonDNMH || '',
    phieuNhapKho: dongPhieu.length > 0 ? maPN : '',
    items: dong.map(i => ({
      materialCode: i.materialCode, materialName: i.materialName, brand: i.brand || '', unit: i.unit,
      quantity: i.slNhan, slDat: i.slDat, supplierCode: i.supplierCode || p.supplierCode || '', ghiChu: i.ghiChu || '',
    })),
    status: thieu.length > 0 ? 'thieu' : 'completed',
    ghiChu, chungTu,
    createdAt: serverTimestamp(),
    createdByName: nguoi,
  });

  const dongNhan = dong.map(i => ({ materialCode: i.materialCode, slDat: i.slDat, slNhan: i.slNhan }));
  if (p.nguon === 'po') {
    batch.update(doc(db, 'purchaseOrders', p.id), {
      status: 'received', khoNhanBoi: nguoi, khoNhanLuc: new Date().toLocaleString('vi-VN'),
      dongNhan, nhanThieu: thieu.length > 0, ...(ghiChu ? { khoGhiChu: ghiChu } : {}),
      phieuNhapKho: dongPhieu.length > 0 ? maPN : '', ...(chungTu.length ? { chungTuNhan: chungTu } : {}),
    });
  }
  await batch.commit();

  // Cập nhật ĐNMH gốc: nhận đủ mọi đơn tách ra thì chuyển "Đã về kho"
  if (p.nguonDNMH) {
    try {
      const [poSnap, prSnap] = await Promise.all([
        getDocs(query(collection(db, 'purchaseOrders'), where('nguonDNMH', '==', p.nguonDNMH))),
        getDocs(query(collection(db, 'purchaseRequests'), where('soPhieu', '==', p.nguonDNMH))),
      ]);
      // Phiếu đề nghị vật tư dùng chung xưởng: số phiếu là DNVT-…, số ĐNMH xưởng nằm ở trường soDNMH
      const pr = prSnap.docs[0]
        || (await getDocs(query(collection(db, 'purchaseRequests'), where('soDNMH', '==', p.nguonDNMH)))).docs[0];
      if (pr) {
        const dsPO = poSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
        const xong = p.nguon === 'dnmh' || dsPO.every(d => d.status === 'received');
        const daNhan = new Map<string, number>();
        const cong = (ma: string, sl: number) => daNhan.set(ma, so((daNhan.get(ma) || 0) + sl));
        if (p.nguon === 'dnmh') dong.forEach(i => cong(i.materialCode, i.slNhan));
        else dsPO.forEach(d => (d.dongNhan || []).forEach((x: any) => cong(x.materialCode, Number(x.slNhan) || 0)));
        const items = ((pr.data() as any).items || []).map((i: any) => ({ ...i, daNhan: daNhan.get(i.materialCode) ?? i.daNhan ?? 0 }));
        const b2 = writeBatch(db);
        b2.update(pr.ref, {
          items,
          ...(xong ? { status: 'received', ngayVeKho: serverTimestamp(), khoNhanBoi: nguoi } : {}),
        });
        await b2.commit();
      }
    } catch (err) {
      console.error('Lỗi cập nhật ĐNMH sau khi kho nhận hàng:', err);
    }
  }
  return { khongCoMa, maPN: dongPhieu.length > 0 ? maPN : '', thieu: thieu.length };
}
