/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc, writeBatch,
} from 'firebase/firestore';
import { Boxes, Check, Copy, Download, Loader2, Package, Pencil, Plus, Scissors, Search, Trash2, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { diemTuKhoa } from '../lib/formatters';
import { rutGonVatTu, tenVatTuCoPipe } from '../lib/tenVatTu';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { LOAI_KHO, loaiKhoCua, thongTinLoaiKho } from '../lib/loaiKho';
import { xuatBangExcel } from '../lib/xuatDanhMuc';
import { dichNgamDoc } from '../lib/tuDongDich';
import { dsMaCu, maHienThiCuaVatTu, maVatTuHienThi } from '../lib/maVatTuHienThi';
import MaVatTuCopy from '../components/MaVatTuCopy';
import { BO_LOC_VAT_TU_RONG, dsHangVatTu, dsNhomVatTu, dsPhanNhomVatTu, locVatTuTheoBoLoc } from '../lib/locVatTu';
import { KHO_TAO_MOI, khoCuaVatTu } from '../lib/materialSources';
import { FORM_VAT_TU_RONG, duyetMaVatTu, ghiBangQuyDoiMa, goiYMaVatTu, loiVatTuMoi, nhomCua, themVatTu, type VatTuDM } from '../lib/danhMucVatTu';
import { useTonKhoVatTu } from '../lib/tonKhoVatTu';

interface VatTu {
  id: string;
  code: string;
  canRaSoat?: boolean;
  taoTu?: string;
  createdBy?: string;
  name: string;
  brand?: string;         // tên thương hiệu
  /** Mã thương hiệu: mã màu / mã hàng của hãng (VD 250SH) — dùng đối chiếu tồn kho với đề nghị vật tư công trường */
  maThuongHieu?: string;
  /** Link sản phẩm — kỹ thuật gửi kèm khi tạo vật tư mới để kho và mua hàng kiểm tra */
  linkSanPham?: string;
  maNhom?: string;        // mã nhóm: VCN, PK, VTP…
  category?: string;      // tên nhóm
  phanNhom?: string;
  tenLoai?: string;
  quyCach?: string;
  beMat?: string;
  khoKichThuoc?: string;
  dienTich?: number;
  unit?: string;
  specification?: string;
  currentStock?: number;
  minStock?: number;
  note?: string;
  status?: 'active' | 'inactive';
  /** Loại kho: ccdc | chung | bom — xem lib/loaiKho.ts */
  loaiKho?: string;
  /** Mã mới ghi ngay trên bản ghi (nếu có) — ưu tiên hiển thị */
  maMoi?: string;
  maCu?: string;
  /** Collection đang chứa bản ghi: kh_inventory | kh_materials | materials */
  nguonKho?: string;
}

const RONG: Omit<VatTu, 'id'> = {
  code: '', name: '', brand: '', maThuongHieu: '', linkSanPham: '', maNhom: '', category: '', phanNhom: '', tenLoai: '',
  quyCach: '', beMat: '', khoKichThuoc: '', unit: '',
  specification: '', currentStock: 0, minStock: 0, note: '', status: 'active', loaiKho: 'bom',
  maMoi: '', maCu: '',
};

const MaterialCatalogScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const { tonCua } = useTonKhoVatTu();

  const canEdit = roles.some(r => ['admin', 'mod_x2', 'warehouse_manager', 'vt_nhan_vien_kho'].includes(r));
  const canDelete = roles.includes('admin');

  const [ds, setDs] = useState<VatTu[]>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');
  const [locNhom, setLocNhom] = useState('');
  const [locHang, setLocHang] = useState('');
  const [locLoai, setLocLoai] = useState('');
  const [locPhanNhom, setLocPhanNhom] = useState('');
  const [trang, setTrang] = useState(1);
  const MOI_TRANG = 50;

  const [showForm, setShowForm] = useState(false);
  const [dangSua, setDangSua] = useState<VatTu | null>(null);
  const [form, setForm] = useState({ ...RONG });
  const [dangLuu, setDangLuu] = useState(false);

  /** Mã hiển thị: mã mới ghi trên bản ghi, không có thì tra bảng quy đổi — không hiện MAT-xxxxx */
  const maHienThi = (v: VatTu) => maHienThiCuaVatTu(v);
  /** Tên theo form chuẩn có "|" */
  const tenHienThi = (v: VatTu) => tenVatTuCoPipe(v);
  const [maVuaChep, setMaVuaChep] = useState('');
  const chepMaVatTu = (ma: string) => {
    if (!ma) return;
    // Hiện dấu ✓ ngay khi bấm (trình duyệt có thể chặn clipboard mà không báo)
    setMaVuaChep(ma);
    setTimeout(() => setMaVuaChep(''), 1500);
    navigator.clipboard?.writeText(ma).catch(() => { /* bỏ qua */ });
  };

  // Đọc đủ 3 nguồn như màn Kho (kho nội bộ → danh mục chuẩn → danh mục cũ) và
  // gộp theo MÃ HIỂN THỊ: mỗi mã chỉ 1 dòng, ưu tiên bản ghi có tồn kho thật.
  useEffect(() => {
    const theoKho: Record<string, VatTu[]> = { kh_inventory: [], kh_materials: [], materials: [] };
    const phat = () => {
      const daCo = new Set<string>();
      const ket: VatTu[] = [];
      (['kh_inventory', 'kh_materials', 'materials'] as const).forEach(kho => {
        theoKho[kho].forEach(v => {
          const khoa = String(v.maMoi || maVatTuHienThi(v.code) || v.id).toUpperCase();
          if (!khoa || daCo.has(khoa)) return;
          daCo.add(khoa);
          ket.push({ ...v, nguonKho: kho });
        });
      });
      setDs(ket);
      setLoading(false);
    };
    const unsubs = (['kh_inventory', 'kh_materials', 'materials'] as const).map(kho => onSnapshot(
      query(collection(db, kho)),
      snap => { theoKho[kho] = snap.docs.map(d => ({ id: d.id, ...(d.data() as any), nguonKho: kho })); phat(); },
      err => { console.error(`Lỗi tải danh mục vật tư (${kho}):`, err); setLoading(false); }
    ));
    return () => unsubs.forEach(u => u());
  }, []);

  const nhomList = useMemo(() => dsNhomVatTu(ds), [ds]);
  const hangList = useMemo(() => dsHangVatTu(ds), [ds]);

  // Bộ lọc gốc dùng chung toàn app (lib/locVatTu.ts) — mọi ô chọn vật tư khác lấy theo bộ lọc này
  const dsLoc = useMemo(() => locVatTuTheoBoLoc(ds, {
    ...BO_LOC_VAT_TU_RONG, tim, nhom: locNhom, phanNhom: locPhanNhom, loai: locLoai, hang: locHang,
  }), [ds, tim, locNhom, locPhanNhom, locLoai, locHang]);

  const soTrang = Math.max(1, Math.ceil(dsLoc.length / MOI_TRANG));
  const dsTrang = useMemo(
    () => dsLoc.slice((trang - 1) * MOI_TRANG, trang * MOI_TRANG),
    [dsLoc, trang]
  );
  useEffect(() => { setTrang(1); }, [tim, locNhom, locPhanNhom, locHang, locLoai]);

  /** Phân nhóm khả dụng theo nhóm đang lọc */
  const phanNhomList = useMemo(() => dsPhanNhomVatTu(ds, locNhom), [ds, locNhom]);

  const moThem = () => { setDangSua(null); setForm({ ...RONG }); setShowForm(true); };
  const moSua = (v: VatTu) => {
    setDangSua(v);
    // Mã vật tư hiển thị = mã mới (maMoi) nếu có; mã cũ là danh sách các mã đã đổi
    setForm({ ...RONG, ...v, code: maHienThiCuaVatTu(v), maMoi: v.maMoi || '', maCu: dsMaCu(v.maCu).join(', ') });
    setShowForm(true);
  };

  // Khai báo mã vật tư thủ công — mã tự sinh theo đúng form mã vật tư mới (mã nhóm + tên / quy cách)
  const dsDM = useMemo<VatTuDM[]>(() => ds.map(v => ({
    id: v.id, code: String(v.code || ''), name: String(v.name || ''), unit: String(v.unit || ''),
    brand: String(v.brand || ''), maThuongHieu: String(v.maThuongHieu || ''), linkSanPham: String(v.linkSanPham || ''), category: String(v.category || ''),
    maNhom: String(v.maNhom || ''), phanNhom: String(v.phanNhom || ''), quyCach: String(v.quyCach || ''),
    beMat: String(v.beMat || ''), khoKichThuoc: String(v.khoKichThuoc || ''), loaiKho: String(v.loaiKho || ''),
    currentStock: Number(v.currentStock) || 0, status: v.status,
  })), [ds]);
  const nhomDM = useMemo(() => nhomCua(dsDM), [dsDM]);
  const donViDM = useMemo(() => [...new Set(dsDM.map(v => v.unit).filter(Boolean))].sort(), [dsDM]);
  const thuongHieuDM = useMemo(() => [...new Set(dsDM.map(v => v.brand).filter(Boolean))].sort(), [dsDM]);

  const [showKhaiBao, setShowKhaiBao] = useState(false);
  const [kb, setKb] = useState({ ...FORM_VAT_TU_RONG, initialStock: 0, minStock: 5 });
  const [nhomMoi, setNhomMoi] = useState(false);
  const [suaMa, setSuaMa] = useState(false);
  const [dangKhaiBao, setDangKhaiBao] = useState(false);

  const moKhaiBao = () => {
    setKb({ ...FORM_VAT_TU_RONG, initialStock: 0, minStock: 5 });
    setNhomMoi(false);
    setSuaMa(false);
    setShowKhaiBao(true);
  };

  const datKb = (p: Partial<typeof kb>) => setKb(x => {
    const y = { ...x, ...p };
    if (!suaMa && (p.name !== undefined || p.quyCach !== undefined || p.maNhom !== undefined || p.category !== undefined)) {
      y.code = y.name ? goiYMaVatTu(y.maNhom, y.name, y.quyCach, dsDM) : '';
    }
    return y;
  });

  const khaiBaoMaThuCong = async () => {
    const loi = loiVatTuMoi(kb, dsDM);
    if (loi.length) return showError(loi.join('\n'), 'Chưa đúng cấu trúc danh mục');

    setDangKhaiBao(true);
    try {
      const nguoiTao = userProfile?.ten_that || user?.displayName || '';
      const v = await themVatTu(kb, nguoiTao, 'khac');
      const ton = Math.max(0, Number(kb.initialStock) || 0);
      const mucToiThieu = Math.max(0, Number(kb.minStock) || 0);
      // Ghi tồn ban sơ + mức tối thiểu; mã do quản trị danh mục khai báo nên không cần rà soát
      await updateDoc(doc(db, KHO_TAO_MOI, v.id), { currentStock: ton, minStock: mucToiThieu, canRaSoat: false });

      // Tồn ban sơ → sinh giao dịch IMPORT_INITIAL để sổ kho và tồn khớp nhau
      if (ton > 0) {
        await addDoc(collection(db, 'stockTransactions'), {
          materialId: v.id,
          materialName: v.name,
          materialCode: v.code,
          unit: v.unit,
          type: 'IMPORT_INITIAL',
          quantity: ton,
          stockBefore: 0,
          stockAfter: ton,
          createdBy: nguoiTao || 'Thủ kho',
          createdByEmail: userProfile?.email || user?.email || '',
          createdAt: new Date().toISOString(),
        });
      }

      showSuccess(`Đã tạo mã ${v.code} — ${v.name}.`);
      setShowKhaiBao(false);
    } catch (err) {
      console.error('Lỗi khai báo mã vật tư thủ công:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangKhaiBao(false);
    }
  };

  const luu = async () => {
    const ma = String(form.code || '').trim().toUpperCase();
    if (!ma) return showError('Mã vật tư không được để trống.', 'Thiếu thông tin');
    if (!/^[A-Z0-9_-]+$/.test(ma)) return showError('Mã chỉ gồm chữ in hoa, số, gạch ngang và gạch dưới.', 'Mã không hợp lệ');
    if (!form.name.trim()) return showError('Vui lòng nhập tên vật tư.', 'Thiếu thông tin');
    if (!String(form.category || '').trim()) return showError('Vui lòng nhập nhóm vật tư.', 'Thiếu nhóm');
    if (!String(form.unit || '').trim()) return showError('Vui lòng nhập đơn vị tính.', 'Thiếu ĐVT');

    const trung = ds.find(v => v.id !== dangSua?.id && (
      String(v.code || '').toUpperCase() === ma || maHienThiCuaVatTu(v).toUpperCase() === ma || dsMaCu(v.maCu).includes(ma)));
    if (trung) return showError(`Mã "${ma}" đã dùng cho ${trung.name}.`, 'Mã bị trùng');

    setDangLuu(true);
    try {
      // Không ghi lại id, danh sách CCDC đang cấp phát và số tồn: tồn kho chỉ đổi qua
      // phiếu nhập / xuất / kiểm kê ở Kho Hàng để sổ cái luôn khớp với số tồn.
      const { id: _id, dangCapPhat: _cp, currentStock: _ton, nguonKho: _nk, ...conLai } = form as any;
      const duLieu: any = {
        ...conLai,
        code: ma,
        name: form.name.trim(),
        brand: String(form.brand || '').trim(),
        maThuongHieu: String(form.maThuongHieu || '').trim(),
        category: String(form.category || '').trim(),
        unit: String(form.unit || '').trim(),
        ...(dangSua ? {} : { currentStock: 0 }),
        loaiKho: loaiKhoCua(form) || 'bom',
        minStock: Number(form.minStock) || 0,
        updatedAt: serverTimestamp(),
        updatedBy: userProfile?.ten_that || user?.displayName || '',
      };
      if (dangSua) {
        // Mã vật tư gồm 2 phần: mã mới (maMoi — hiển thị) và mã cũ (maCu — danh sách mã đã đổi,
        // dùng đối chiếu phiếu cũ). `code` gốc giữ nguyên làm khoá dữ liệu (tồn kho, phiếu cũ).
        const maHienTai = maHienThiCuaVatTu(dangSua).toUpperCase();
        const maGoc = String(dangSua.code || '').toUpperCase();
        const dsCu = new Set<string>([...dsMaCu(dangSua.maCu), ...dsMaCu(form.maCu)]);
        if (ma !== maHienTai) {
          if (maHienTai) dsCu.add(maHienTai);
          if (maGoc && maGoc !== ma) dsCu.add(maGoc);
        }
        dsCu.delete(ma);
        duLieu.code = dangSua.code;
        duLieu.maMoi = ma;
        duLieu.maCu = [...dsCu].join(', ');
        const quyDoi: Record<string, string> = {};
        [...dsCu, maHienTai, maGoc].filter(Boolean).forEach(m => { quyDoi[m] = ma; });
        await ghiBangQuyDoiMa(quyDoi).catch(() => {});
        // Sửa / lưu lại ở danh mục = đã rà soát vật tư thêm mới từ công trường / kỹ thuật
        await updateDoc(doc(db, khoCuaVatTu(dangSua), dangSua.id), { ...duLieu, canRaSoat: false });
        dichNgamDoc('materials', duLieu);
        showSuccess(`Đã cập nhật ${ma}${ma !== maHienTai ? ` (mã cũ: ${maHienTai})` : ''}.`);
      } else {
        await addDoc(collection(db, KHO_TAO_MOI), { ...duLieu, createdAt: serverTimestamp() });
        dichNgamDoc('materials', duLieu);
        showSuccess(`Đã thêm vật tư ${ma}.`);
      }
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu vật tư:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /** Xoá: chặn nếu mã đang dùng ở BOM, đề nghị vật tư hoặc đơn mua */
  const xoa = async (v: VatTu) => {
    try {
      const [bomSnap, dnSnap, poSnap] = await Promise.all([
        getDocs(collection(db, 'materialBOM')),
        getDocs(collection(db, 'supplyRequests')),
        getDocs(collection(db, 'purchaseRequests')),
      ]);
      const oBom = bomSnap.docs.filter(d => String((d.data() as any).materialCode || '').toUpperCase() === v.code).length;
      const oDN = dnSnap.docs.filter(d => ((d.data() as any).items || []).some((i: any) => i.materialCode === v.code)).length;
      const oPO = poSnap.docs.filter(d => ((d.data() as any).items || []).some((i: any) => i.materialCode === v.code)).length;

      if (oBom + oDN + oPO > 0) {
        return showError(
          `${v.code} đang được dùng ở ${oBom} dòng BOM, ${oDN} đề nghị vật tư và ${oPO} đơn mua nên không xoá được. ` +
          `Chuyển sang trạng thái Ngừng dùng nếu không còn sử dụng.`,
          'Không thể xoá'
        );
      }
    } catch (err) {
      console.error('Lỗi kiểm tra ràng buộc:', err);
    }

    showConfirm({
      title: 'Xoá vật tư',
      message: `Xoá ${v.code} — ${v.name}? Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, khoCuaVatTu(v), v.id));
          showSuccess(`Đã xoá ${v.code}.`);
        } catch (err) {
          console.error('Lỗi xoá:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const thieuHang = ds.filter(v => !String(v.brand || '').trim()).length;

  /** Xuất đúng danh sách đang lọc trên màn hình (không lọc gì thì là toàn bộ danh mục) */
  /** Vật tư còn chữ "phủ" trong tên / bề mặt — rút gọn một lần cho cả danh mục */
  const canRutGon = useMemo(() => ds.map(v => ({ v, doi: rutGonVatTu(v) })).filter(x => x.doi), [ds]);
  const [dangRutGon, setDangRutGon] = useState(false);
  const rutGonTen = () => showConfirm({
    title: 'Rút gọn tên vật tư',
    message: `Bỏ chữ "phủ" trong tên và bề mặt của ${canRutGon.length} vật tư? VD "${canRutGon[0]?.v.name}" → "${canRutGon[0]?.doi?.name || canRutGon[0]?.v.name}". Tên nhóm / phân nhóm giữ nguyên.`,
    onConfirm: async () => {
      setDangRutGon(true);
      try {
        for (let i = 0; i < canRutGon.length; i += 400) {
          const b = writeBatch(db);
          canRutGon.slice(i, i + 400).forEach(({ v, doi }) => b.update(doc(db, khoCuaVatTu(v), v.id), { ...doi, updatedAt: serverTimestamp() }));
          await b.commit();
        }
        showSuccess(`Đã rút gọn tên ${canRutGon.length} vật tư.`);
      } catch (e) { console.error('Lỗi rút gọn tên vật tư:', e); showError('Không rút gọn được. Vui lòng thử lại.'); }
      finally { setDangRutGon(false); }
    },
  });

  const xuatExcel = () => {
    if (!dsLoc.length) return showError('Không có vật tư nào để xuất.');
    try {
      const loc = [locNhom && `nhóm ${locNhom}`, locPhanNhom && `phân nhóm ${locPhanNhom}`, locHang && `thương hiệu ${locHang}`,
        locLoai && `loại kho ${locLoai === 'chua' ? 'chưa phân loại' : thongTinLoaiKho(locLoai as any)?.ten || locLoai}`, tim.trim() && `tìm "${tim.trim()}"`].filter(Boolean);
      xuatBangExcel({
        tieuDe: 'DANH MỤC VẬT TƯ',
        tenSheet: 'Danh mục vật tư',
        tenFile: `Danh-muc-vat-tu-${new Date().toISOString().slice(0, 10)}.xlsx`,
        phamVi: loc.length ? `Lọc: ${loc.join(', ')}` : 'Toàn bộ danh mục',
        nguoiLap: userProfile?.ten_that || user?.displayName || '',
        cot: ['STT', 'Mã vật tư', 'Tên vật tư', 'Mã nhóm', 'Nhóm', 'Phân nhóm', 'Tên loại', 'Tên thương hiệu', 'Mã thương hiệu', 'Quy cách', 'Bề mặt', 'Khổ kích thước',
          'Diện tích (m²)', 'ĐVT', 'Loại kho', 'Tồn hiện tại', 'Tồn tối thiểu', 'Thông số', 'Ghi chú', 'Trạng thái'],
        dong: [...dsLoc].sort((a, b) => (a.code || '').localeCompare(b.code || '')).map((v, i) => [
          i + 1, (v as any).maMoi || maVatTuHienThi(v.code), v.name, v.maNhom || '', v.category || '', v.phanNhom || '', v.tenLoai || '', v.brand || '', v.maThuongHieu || '', v.quyCach || '', v.beMat || '',
          v.khoKichThuoc || '', v.dienTich ?? '', v.unit || '', loaiKhoCua(v) ? (thongTinLoaiKho(loaiKhoCua(v) as any)?.ten || loaiKhoCua(v)) : '',
          tonCua(v.code), Number(v.minStock) || 0, v.specification || '', v.note || '', v.status === 'inactive' ? 'Ngừng dùng' : 'Đang dùng',
        ]),
      });
      showSuccess(`Đã xuất ${dsLoc.length} mã vật tư ra Excel.`);
    } catch (err) {
      console.error('Lỗi xuất Excel:', err);
      showError('Không xuất được file Excel.');
    }
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Boxes className="text-indigo-600" size={24} /> Danh Mục Vật Tư
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bộ mã vật tư trung tâm — mọi phân hệ khác chọn từ danh mục này
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={xuatExcel} disabled={!dsLoc.length} title="Xuất danh sách đang hiển thị (theo bộ lọc) ra Excel"
            className="flex items-center justify-center gap-2 px-4 py-2.5 border border-emerald-600 text-emerald-700 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-emerald-100 transition-colors cursor-pointer shrink-0 disabled:border-slate-300 disabled:text-slate-400">
            <Download size={16} /> Xuất Excel ({dsLoc.length})
          </button>
          {canEdit && canRutGon.length > 0 && (
            <button onClick={rutGonTen} disabled={dangRutGon} data-rut-gon-phu title='Bỏ chữ "phủ" trong tên và bề mặt vật tư cho gọn'
              className="flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 text-slate-700 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-slate-100 transition-colors cursor-pointer shrink-0 disabled:opacity-50">
              {dangRutGon ? <Loader2 size={16} className="animate-spin" /> : <Scissors size={16} />} Rút gọn tên ({canRutGon.length})
            </button>
          )}
          {canEdit && (
            <button onClick={moKhaiBao}
              className="flex items-center justify-center gap-2 px-4 py-2.5 border border-indigo-600 text-indigo-700 rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-100 transition-colors cursor-pointer shrink-0">
              <Package size={16} /> Khai báo mã thủ công
            </button>
          )}
          {canEdit && (
            <button onClick={moThem}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer shrink-0">
              <Plus size={16} /> Thêm vật tư
            </button>
          )}
        </div>
      </div>

      {/* Tổng quan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { nhan: 'Tổng mã vật tư', so: ds.length, mau: 'text-slate-800' },
          { nhan: 'Nhóm vật tư', so: nhomList.length, mau: 'text-indigo-600' },
          { nhan: 'Thương hiệu', so: hangList.length, mau: 'text-emerald-600' },
          { nhan: 'Chưa khai thương hiệu', so: thieuHang, mau: thieuHang > 0 ? 'text-amber-600' : 'text-slate-400' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-2xl font-black mt-1 ${x.mau}`}>{x.so}</div>
          </div>
        ))}
      </div>

      {/* Bộ lọc */}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo mã, tên hoặc thương hiệu…" className={`${inputCls} pl-9`} />
        </div>
        <select value={locNhom} onChange={e => { setLocNhom(e.target.value); setLocPhanNhom(''); }} className={`${inputCls} sm:w-44`}>
          <option value="">Tất cả nhóm</option>
          {nhomList.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <select value={locPhanNhom} onChange={e => setLocPhanNhom(e.target.value)} className={`${inputCls} sm:w-44`}>
          <option value="">Tất cả phân nhóm</option>
          {phanNhomList.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <select value={locLoai} onChange={e => setLocLoai(e.target.value)} className={`${inputCls} sm:w-44`}>
          <option value="">Tất cả loại kho</option>
          {LOAI_KHO.map(l => <option key={l.ma} value={l.ma}>{l.tenNgan}</option>)}
          <option value="chua">Chưa phân loại</option>
        </select>
        <select value={locHang} onChange={e => setLocHang(e.target.value)} className={`${inputCls} sm:w-44`}>
          <option value="">Tất cả thương hiệu</option>
          {hangList.map(h => <option key={h} value={h}>{h}</option>)}
        </select>
      </div>

      {/* Bảng */}
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : dsLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Package size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {ds.length === 0 ? 'Chưa có vật tư nào' : 'Không tìm thấy'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {ds.length === 0 ? 'Bấm "Thêm vật tư" để khai báo.' : 'Thử đổi từ khoá hoặc bỏ bộ lọc.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1280px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-3 w-28">Mã vật tư</th>
                  <th className="px-4 py-3">Tên vật tư</th>
                  <th className="px-4 py-3 w-24">Mã nhóm</th>
                  <th className="px-4 py-3 w-32">Nhóm · phân nhóm</th>
                  <th className="px-4 py-3 w-32">Loại kho</th>
                  <th className="px-4 py-3 w-36">Quy cách · bề mặt</th>
                  <th className="px-4 py-3 w-28">Mã thương hiệu</th>
                  <th className="px-4 py-3 w-28">Tên thương hiệu</th>
                  <th className="px-4 py-3 w-16 text-center">ĐVT</th>
                  <th className="px-4 py-3 w-24 text-right">Tồn kho</th>
                  <th className="px-4 py-3 w-24 text-right">Tồn tối thiểu</th>
                  <th className="px-4 py-3 w-24">Trạng thái</th>
                  {canEdit && <th className="px-4 py-3 w-24 text-center">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {dsTrang.map(v => {
                  const duoiMuc = tonCua(v.code) < (Number(v.minStock) || 0);
                  return (
                    <tr key={v.id} className="group border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors">
                      <td className="px-4 py-3">
                        <MaVatTuCopy ma={maHienThi(v)} className="text-[11px] font-black text-indigo-700 bg-indigo-100 px-2 py-1 rounded-lg" iconSize={12} />
                        {dsMaCu(v.maCu).length > 0 && (
                          <div className="mt-1 text-[10px] text-slate-400 font-mono" title="Mã cũ — dùng đối chiếu phiếu cũ" data-ma-cu-vat-tu>
                            Mã cũ: {dsMaCu(v.maCu).join(', ')}
                          </div>
                        )}
                        {v.canRaSoat && (
                          <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-lg whitespace-nowrap"
                              title={`Thêm bởi ${v.createdBy || '—'}`}>
                              {v.taoTu === 'ky_thuat' ? 'Kỹ thuật tạo mã mới · chờ thủ kho duyệt' : `Mới từ ${v.taoTu === 'cong_truong' ? 'công trường' : 'nơi khác'} · cần rà soát`}
                            </span>
                            {canEdit && (
                              <button onClick={() => duyetMaVatTu(v.id, userProfile?.ten_that || user?.displayName || '')
                                .then(() => showSuccess(`Đã duyệt mã ${v.code}.`)).catch(() => showError('Không cập nhật được.'))}
                                className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer">Duyệt mã</button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-sm text-slate-800">{tenHienThi(v)}</div>
                        {v.specification && <div className="text-[11px] text-slate-500">{v.specification}</div>}
                        {v.linkSanPham && (
                          <a href={v.linkSanPham} target="_blank" rel="noreferrer" data-link-san-pham
                            className="text-[11px] font-bold text-indigo-600 hover:underline">Link sản phẩm ↗</a>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {v.maNhom
                          ? <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-1 rounded">{v.maNhom}</span>
                          : <span className="text-[11px] text-slate-400">—</span>}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {v.category || '—'}
                        {v.phanNhom && <div className="text-[10px] text-slate-400">{v.phanNhom}</div>}
                      </td>
                      <td className="px-4 py-3">
                        {thongTinLoaiKho(loaiKhoCua(v))
                          ? <span className={`text-[10px] font-black px-2 py-1 rounded-lg border whitespace-nowrap ${thongTinLoaiKho(loaiKhoCua(v))!.nhan}`}>{thongTinLoaiKho(loaiKhoCua(v))!.tenNgan}</span>
                          : <span className="text-[10px] font-black px-2 py-1 rounded-lg border bg-rose-100 text-rose-700 border-rose-200 whitespace-nowrap">Chưa phân loại</span>}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        {v.quyCach || '—'}
                        {v.beMat && <div className="text-[10px] text-slate-400 truncate">{v.beMat}</div>}
                      </td>
                      <td className="px-4 py-3">
                        {String(v.maThuongHieu || '').trim()
                          ? <span className="text-[11px] font-mono font-bold text-slate-700">{v.maThuongHieu}</span>
                          : <span className="text-[10px] text-slate-400">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {String(v.brand || '').trim() ? (
                          <span className="text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded-lg">{v.brand}</span>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-center text-slate-500">{v.unit || '—'}</td>
                      <td className={`px-4 py-3 text-xs text-right font-bold ${duoiMuc ? 'text-rose-600' : 'text-slate-700'}`}>
                        {tonCua(v.code)}
                      </td>
                      <td className="px-4 py-3 text-xs text-right text-slate-500">{v.minStock ?? 0}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-lg ${
                          v.status === 'inactive' ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-700'}`}>
                          {v.status === 'inactive' ? 'Ngừng dùng' : 'Đang dùng'}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1">
                            <button onClick={() => moSua(v)} title="Sửa"
                              className="p-2 rounded-lg text-slate-400 hover:bg-indigo-100 hover:text-indigo-600 transition-colors cursor-pointer">
                              <Pencil size={14} />
                            </button>
                            {canDelete && (
                              <button onClick={() => xoa(v)} title="Xoá"
                                className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer">
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {dsLoc.length > MOI_TRANG && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] text-slate-500">
              Hiện {(trang - 1) * MOI_TRANG + 1}–{Math.min(trang * MOI_TRANG, dsLoc.length)} trên {dsLoc.length} mã
            </span>
            <div className="flex items-center gap-1">
              <button onClick={() => setTrang(t => Math.max(1, t - 1))} disabled={trang === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                Trước
              </button>
              <span className="text-[11px] font-black text-slate-700 px-2">Trang {trang}/{soTrang}</span>
              <button onClick={() => setTrang(t => Math.min(soTrang, t + 1))} disabled={trang === soTrang}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Biểu mẫu */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">
                {dangSua ? `Sửa ${maHienThi(dangSua)}` : 'Thêm vật tư'}
              </h2>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã vật tư (mã mới — hiển thị) *</label>
                  <input value={form.code}
                    onChange={e => setForm(p => ({ ...p, code: e.target.value.toUpperCase().replace(/\s/g, '') }))}
                    placeholder="VT-001" className={`${inputCls} font-black tracking-widest`} data-ma-vat-tu-moi />
                  {dangSua && <p className="text-[10px] text-slate-400 mt-1">Đổi mã ở đây: mã cũ được giữ lại để đối chiếu phiếu cũ, mã mới dùng hiển thị.</p>}
                </div>
                {dangSua && (
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã cũ (đối chiếu phiếu cũ)</label>
                    <input value={form.maCu || ''}
                      onChange={e => setForm(p => ({ ...p, maCu: e.target.value.toUpperCase() }))}
                      placeholder="VD: MAT-00416, VT-CU-01" className={`${inputCls} font-mono`} data-ma-vat-tu-cu />
                    <p className="text-[10px] text-slate-400 mt-1">Danh sách mã đã đổi, cách nhau dấu phẩy. Tự thêm khi đổi mã.</p>
                  </div>
                )}
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên vật tư *</label>
                  <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                    placeholder="Ván MDF chống ẩm 18mm" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên thương hiệu</label>
                  <input value={form.brand} onChange={e => setForm(p => ({ ...p, brand: e.target.value }))}
                    placeholder="An Cường, Mộc Phát, Blum…" className={inputCls} list="ds-thuong-hieu" />
                  <datalist id="ds-thuong-hieu">
                    {hangList.map(h => <option key={h} value={h} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã thương hiệu</label>
                  <input value={form.maThuongHieu || ''} onChange={e => setForm(p => ({ ...p, maThuongHieu: e.target.value }))}
                    placeholder="Mã màu / mã hàng của hãng, VD 250SH" className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Link sản phẩm</label>
                  <input value={form.linkSanPham || ''} onChange={e => setForm(p => ({ ...p, linkSanPham: e.target.value }))}
                    placeholder="https://…" className={inputCls} data-link-san-pham-form />
                  {/^https?:\/\//i.test(String(form.linkSanPham || '')) && (
                    <a href={form.linkSanPham} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-indigo-600 hover:underline">Mở link sản phẩm ↗</a>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Nhóm vật tư *</label>
                  <input value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                    placeholder="Ván, Sơn, Phụ kiện…" className={inputCls} list="ds-nhom" />
                  <datalist id="ds-nhom">
                    {nhomList.map(n => <option key={n} value={n} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Đơn vị tính *</label>
                  <input value={form.unit} onChange={e => setForm(p => ({ ...p, unit: e.target.value }))}
                    placeholder="Tấm, Cái, Mét…" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã nhóm</label>
                  <input value={form.maNhom} onChange={e => setForm(p => ({ ...p, maNhom: e.target.value.toUpperCase() }))}
                    placeholder="VCN, PK, VTP…" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Phân nhóm</label>
                  <input value={form.phanNhom} onChange={e => setForm(p => ({ ...p, phanNhom: e.target.value }))}
                    placeholder="Cốt gỗ, Ray trượt…" className={inputCls} list="ds-phan-nhom" />
                  <datalist id="ds-phan-nhom">
                    {phanNhomList.map(n => <option key={n} value={n} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Quy cách</label>
                  <input value={form.quyCach} onChange={e => setForm(p => ({ ...p, quyCach: e.target.value }))}
                    placeholder="Dày 18 mm" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bề mặt / vật liệu</label>
                  <input value={form.beMat} onChange={e => setForm(p => ({ ...p, beMat: e.target.value }))}
                    placeholder="Melamine (MFC) – 2 mặt" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Khổ / kích thước</label>
                  <input value={form.khoKichThuoc} onChange={e => setForm(p => ({ ...p, khoKichThuoc: e.target.value }))}
                    placeholder="1220 x 2440" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tồn kho hiện tại</label>
                  <input type="number" value={form.currentStock} disabled className={`${inputCls} bg-slate-100 text-slate-500 cursor-not-allowed`} />
                  <p className="text-[10px] text-slate-400 mt-1">Đổi qua phiếu nhập / xuất / kiểm kê ở Kho Hàng</p>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Loại kho *</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {LOAI_KHO.map(l => (
                      <button key={l.ma} type="button" onClick={() => setForm(p => ({ ...p, loaiKho: l.ma }))}
                        className={`text-left p-2.5 rounded-lg border-2 cursor-pointer ${loaiKhoCua(form) === l.ma ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                        <span className={`inline-block px-1.5 py-0.5 rounded-lg border text-[10px] font-black ${l.nhan}`}>{l.tenNgan}</span>
                        <span className="block text-[10px] text-slate-500 mt-1 leading-snug">{l.quyTacXuat}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tồn tối thiểu</label>
                  <input type="number" value={form.minStock}
                    onChange={e => setForm(p => ({ ...p, minStock: Number(e.target.value) }))} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Trạng thái</label>
                  <select value={form.status} onChange={e => setForm(p => ({ ...p, status: e.target.value as any }))} className={inputCls}>
                    <option value="active">Đang dùng</option>
                    <option value="inactive">Ngừng dùng</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                  <input value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} className={inputCls} />
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} {dangSua ? 'Lưu thay đổi' : 'Thêm mới'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal khai báo mã vật tư thủ công — tự sinh mã, có tồn ban sơ (kiểu 1116) */}
      {showKhaiBao && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowKhaiBao(false)} />
          <div className="relative bg-white rounded-lg w-full sm:max-w-2xl max-h-full overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between z-10">
              <div>
                <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Khai Báo Mã Vật Tư Mới</h2>
                <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
                  Mã tự sinh theo mã nhóm + tên / quy cách — thêm vào Danh Mục Vật Tư dùng chung.
                </p>
              </div>
              <button onClick={() => setShowKhaiBao(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Nhóm vật tư *</label>
                  {nhomMoi ? (
                    <div className="flex gap-2">
                      <input value={kb.category} onChange={e => datKb({ category: e.target.value })}
                        placeholder="Tên nhóm mới" className={inputCls} />
                      <button type="button" onClick={() => { setNhomMoi(false); datKb({ category: '', maNhom: '', phanNhom: '' }); }}
                        className="shrink-0 px-3 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Chọn có sẵn</button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <select value={kb.category}
                        onChange={e => { const x = nhomDM.find(n => n.ten === e.target.value); datKb({ category: e.target.value, maNhom: x?.maNhom || '', phanNhom: '' }); }}
                        className={inputCls}>
                        <option value="">— Chọn nhóm —</option>
                        {nhomDM.map(n => <option key={n.ten} value={n.ten}>{n.maNhom ? `${n.maNhom} · ` : ''}{n.ten}</option>)}
                      </select>
                      <button type="button" onClick={() => { setNhomMoi(true); datKb({ category: '', maNhom: '', phanNhom: '' }); }}
                        className="shrink-0 px-3 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Nhóm mới</button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã nhóm</label>
                  <input value={kb.maNhom}
                    disabled={!nhomMoi && !!nhomDM.find(n => n.ten === kb.category)?.maNhom}
                    onChange={e => datKb({ maNhom: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                    placeholder="VD: VCN, PK" className={`${inputCls} font-mono disabled:bg-slate-100`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Phân nhóm</label>
                  <input list="kb-ds-phan-nhom" value={kb.phanNhom} onChange={e => datKb({ phanNhom: e.target.value })}
                    placeholder="Chọn hoặc nhập" className={inputCls} />
                  <datalist id="kb-ds-phan-nhom">
                    {(nhomDM.find(n => n.ten === kb.category)?.phanNhom || []).map(p => <option key={p} value={p} />)}
                  </datalist>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên vật tư *</label>
                  <input value={kb.name} onChange={e => datKb({ name: e.target.value })}
                    placeholder="VD: Ván dăm 18mm phủ Laminate 2 mặt" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Quy cách</label>
                  <input value={kb.quyCach} onChange={e => datKb({ quyCach: e.target.value })}
                    placeholder="VD: 1220×2440×18" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bề mặt / vật liệu</label>
                  <input value={kb.beMat} onChange={e => datKb({ beMat: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Khổ / kích thước</label>
                  <input value={kb.khoKichThuoc} onChange={e => datKb({ khoKichThuoc: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Đơn vị tính *</label>
                  <input list="kb-ds-dvt" value={kb.unit} onChange={e => datKb({ unit: e.target.value })}
                    placeholder="Tấm, m², Cái…" className={inputCls} />
                  <datalist id="kb-ds-dvt">{donViDM.map(p => <option key={p} value={p} />)}</datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Tên thương hiệu</label>
                  <input list="kb-ds-thuong-hieu" value={kb.brand} onChange={e => datKb({ brand: e.target.value })}
                    placeholder="Mộc Phát, An Cường…" className={inputCls} />
                  <datalist id="kb-ds-thuong-hieu">{thuongHieuDM.map(p => <option key={p} value={p} />)}</datalist>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã thương hiệu</label>
                  <input value={kb.maThuongHieu} onChange={e => datKb({ maThuongHieu: e.target.value })}
                    placeholder="Mã màu / mã hàng, VD 250SH" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã vật tư *</label>
                  <input value={kb.code} onChange={e => { setSuaMa(true); setKb(x => ({ ...x, code: e.target.value.toUpperCase().replace(/\s/g, '') })); }}
                    className={`${inputCls} font-mono font-black`} />
                  <p className="text-[10px] text-slate-400 mt-1">Tự sinh theo mã nhóm + tên / quy cách; sửa được.</p>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Link sản phẩm</label>
                  <input value={kb.linkSanPham || ''} onChange={e => datKb({ linkSanPham: e.target.value })}
                    placeholder="https://…" className={inputCls} data-link-san-pham-kb />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Loại kho</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {LOAI_KHO.map(l => (
                    <button key={l.ma} type="button" onClick={() => setKb(p => ({ ...p, loaiKho: l.ma }))}
                      className={`text-left p-2.5 rounded-lg border-2 cursor-pointer ${kb.loaiKho === l.ma ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                      <span className={`inline-block px-1.5 py-0.5 rounded-lg border text-[10px] font-black ${l.nhan}`}>{l.tenNgan}</span>
                      <span className="block text-[10px] text-slate-500 mt-1 leading-snug">{l.quyTacXuat}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Nhập tồn ban sơ</label>
                  <input type="number" min="0" value={kb.initialStock}
                    onChange={e => setKb(p => ({ ...p, initialStock: Math.max(0, Number(e.target.value) || 0) }))}
                    className={`${inputCls} font-mono font-black`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mức tối thiểu (cảnh báo)</label>
                  <input type="number" min="0" value={kb.minStock}
                    onChange={e => setKb(p => ({ ...p, minStock: Math.max(0, Number(e.target.value) || 0) }))}
                    className={`${inputCls} font-mono font-black`} />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mô tả thêm / Định biên kĩ thuật</label>
                <textarea rows={2} value={kb.note} onChange={e => setKb(p => ({ ...p, note: e.target.value }))}
                  placeholder="Ghi nhận thông số định biên hoặc chỉ số NCC mẫu…" className={inputCls} />
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowKhaiBao(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Bỏ qua</button>
              <button onClick={khaiBaoMaThuCong} disabled={dangKhaiBao}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangKhaiBao && <Loader2 size={14} className="animate-spin" />} Cam kết lưu trữ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MaterialCatalogScreen;
