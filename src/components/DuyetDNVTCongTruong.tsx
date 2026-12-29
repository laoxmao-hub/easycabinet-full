/**
 * DUYỆT ĐỀ NGHỊ VẬT TƯ / CUNG ỨNG CÔNG TRƯỜNG — QLDA / CHT lập → Trưởng BP dự án → CEO duyệt
 *
 * Dùng chung cho màn Đề nghị vật tư và Scope thi công (bấm vào trạng thái của đầu mục WBS).
 *  - Thanh 3 bước: QLDA / CHT lập → Trưởng BP dự án duyệt → CEO duyệt (người, thời điểm, ý kiến).
 *  - Khung "Việc của bạn": ai đang được chờ duyệt, cần kiểm tra gì, duyệt xong hệ thống làm gì,
 *    ô ý kiến (bắt buộc khi từ chối) và nút duyệt / từ chối — chỉ hiện cho người có quyền ở bước đó.
 *  - Bảng dòng vật tư / cung ứng, đối chiếu số lượng với khối lượng WBS.
 */
import { addDoc, collection, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore';
import { AlertTriangle, Link2, Loader2, Warehouse } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useDanhMucVatTu } from '../lib/danhMucVatTu';
import { dongXuatXuong, maTrongBom, nhuCauGocCua, taoPhieuXuatXuong } from '../lib/xuatKhoXuong';
import { moTaGiu, tinhPhanBo, useTonPhanBo } from '../lib/tonPhanBo';
import { nhanThuongHieu } from '../lib/thuongHieu';
import { moTepHoSoDuAn } from '../lib/engineeringData';
import { db } from '../lib/firebase';
import { useQuyen } from '../lib/phanQuyen';
import { tienVN } from '../lib/projectCodes';
import { dongSoKho, maPhieuKho } from '../lib/soKho';
import { taiTatCaVatTu, khoCuaVatTu } from '../lib/materialSources';
import { TEN_LOAI_DN } from './FormDNVTTheoWBS';
import { DonHangCongTruong } from './DonHangCongTruong';
import { buocQLDACEO, KhungDuyet2Buoc, lucCua, ThanhBuocDuyet } from './KhungDuyet2Buoc';
import { CanhBaoVuotNS } from './BangNganSachWBS';
import { useNganSachWBS, vuotTheoDong } from '../lib/nganSachWBS';

/**
 * Duyệt phần kho của một ĐNVT: xuất kho phần có sẵn (trừ tồn, ghi sổ kho, phiếu xuất PX-…),
 * ghi phiếu đã duyệt; phần còn thiếu chờ Mua hàng lập ĐNMH.
 */
export async function ghiDuyetKho(dn: any, nguoi: string, email: string, them: Record<string, any> = {}) {
  const capKho = (dn.items || []).filter((i: any) => i.capTuKho > 0);
  const phaiMua = (dn.items || []).filter((i: any) => i.phaiMua > 0);
  // Gộp cả 3 nguồn vật tư (kh_inventory, kh_materials, materials)
  const dsMat = await taiTatCaVatTu();
  const theoMa = new Map<string, any>();
  dsMat.forEach((m: any) => { if (m.code) theoMa.set(String(m.code).toUpperCase(), m); });
  const batch = writeBatch(db);
  const maPX = maPhieuKho('PX');
  const dongPhieu: any[] = [];
  const xuatTheoMa = new Map<string, number>();
  capKho.forEach((i: any) => {
    // Dòng có biến thể thương hiệu trong kho (maKho) thì xuất đúng mã biến thể đó
    const mat = theoMa.get(String(i.maKho || i.materialCode || '').toUpperCase());
    if (!mat) return;
    const truoc = Number(mat.currentStock) || 0;
    const xuat = Math.min(i.capTuKho, truoc);
    if (xuat <= 0) return;
    batch.update(doc(db, khoCuaVatTu(mat), mat.id), { currentStock: truoc - xuat });
    batch.set(doc(collection(db, 'stockTransactions')), dongSoKho({
      type: 'EXPORT', materialId: mat.id, materialCode: mat.code || i.materialCode, materialName: i.materialName || mat.name || '',
      unit: i.unit || mat.unit || '', quantity: xuat, stockBefore: truoc, stockAfter: truoc - xuat, ticketCode: maPX,
      projectCode: dn.projectCode, projectName: dn.projectName,
      refType: 'supplyRequest', refCode: dn.soPhieu, createdBy: nguoi, createdByEmail: email,
    }));
    const maX = String(i.maKho || i.materialCode || '').toUpperCase();
    xuatTheoMa.set(maX, (xuatTheoMa.get(maX) || 0) + xuat);
    // Cùng mã nhiều dòng: trừ dần tồn trong batch
    mat.currentStock = truoc - xuat;
    dongPhieu.push({ materialId: mat.id, materialCode: mat.code || i.materialCode, materialName: i.materialName || mat.name || '', quantity: xuat, unit: i.unit || mat.unit || '' });
  });
  if (dongPhieu.length > 0) {
    batch.set(doc(collection(db, 'stockIssues')), {
      issueCode: maPX, projectId: dn.projectCode, projectCodes: [dn.projectCode], items: dongPhieu,
      refType: 'supplyRequest', refCode: dn.soPhieu, createdBy: nguoi, createdAt: new Date().toISOString(),
    });
  }
  batch.update(doc(db, 'supplyRequests', dn.id), {
    status: 'approved', approvedAt: serverTimestamp(), approvedByName: nguoi, soMaPhaiMua: phaiMua.length, ...them,
  });
  await batch.commit();
  return { cap: dongPhieu.length, mua: phaiMua.length, xuat: xuatTheoMa };
}

const thongBao = (d: Record<string, any>) => addDoc(collection(db, 'notifications'), {
  type: 'info', targetRoles: [], targetUsers: [], readBy: [], createdAt: serverTimestamp(), ...d,
}).catch(() => {});

const dsNCC = (dn: any) => {
  const m = new Map<string, any[]>();
  // Dòng kho xưởng đã xuất hết không còn phải mua → không thuộc NCC nào
  (dn.items || []).filter((i: any) => Number(i.nhuCau) > 0).forEach((i: any) => { const k = (i.nccTen || '').trim() || '(chưa ghi NCC)'; m.set(k, [...(m.get(k) || []), i]); });
  return m;
};

export const ChiTietDNVTCongTruong: React.FC<{
  dn: any;
  /** Khối lượng WBS theo wbsId để người duyệt đối chiếu */
  klWbs?: Map<string, { kl: number; unit?: string }>;
  onXong?: () => void;
}> = ({ dn, klWbs, onXong }) => {
  const { user, userProfile, roles } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const quyen = useQuyen();
  const [cfg, setCfg] = useState<any>(null);
  const [dangGhi, setDangGhi] = useState(false);
  /** ĐNMH của dự án — tiến độ Mua hàng xử lý / kho nhận hàng cho phiếu chuyển Mua hàng */
  const [dnmh, setDnmh] = useState<any[]>([]);
  useEffect(() => onSnapshot(query(collection(db, 'purchaseRequests'), where('projectCode', '==', dn.projectCode)),
    s => setDnmh(s.docs.map(d => d.data())), () => setDnmh([])), [dn.projectCode]);
  useEffect(() => onSnapshot(query(collection(db, 'projectConfigs'), where('projectCode', '==', dn.projectCode)),
    s => setCfg(s.docs[0]?.data() || null), () => setCfg(null)), [dn.projectCode]);

  /* ── Đối chiếu tồn kho xưởng: phần tồn KHẢ DỤNG (ngoài phần giữ cho BOM các dự án) → phiếu đề nghị gửi Kế hoạch xưởng xuất kho ── */
  const { ds: danhMuc } = useDanhMucVatTu();
  /** Tồn kho xưởng theo đúng mã + Mã / Tên thương hiệu của dòng; chỉ phần KHẢ DỤNG (tồn − phần giữ cho BOM các dự án) mới xin xưởng cấp được */
  const daTaiPB = useTonPhanBo();
  const timTon = useMemo(() => (i: any) => {
    const pb = tinhPhanBo(danhMuc, i, dn.projectCode);
    return { ton: pb.khaDung, maKho: pb.vt?.code, khacThuongHieu: pb.trangThai === 'khac_thuong_hieu', khoCo: pb.khoCo };
  }, [danhMuc, daTaiPB]); // eslint-disable-line react-hooks/exhaustive-deps
  const [bom, setBom] = useState<Set<string> | null>(null);
  useEffect(() => { let huy = false; maTrongBom(dn.projectCode).then(b => !huy && setBom(b)).catch(() => !huy && setBom(new Set())); return () => { huy = true; }; }, [dn.projectCode]);
  /** Phiếu kho xưởng đã tách từ phiếu này */
  const [phieuXuong, setPhieuXuong] = useState<any[]>([]);
  useEffect(() => onSnapshot(query(collection(db, 'supplyRequests'), where('tuDNVTId', '==', dn.id)),
    s => setPhieuXuong(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => setPhieuXuong([])), [dn.id]);
  // Phần giữ cho BOM (của dự án này và các dự án khác) đã trừ trong khả dụng — không chặn thêm theo BOM
  const doiChieu = useMemo(() => dongXuatXuong(dn.items || [], timTon, new Set()), [dn.items, timTon]);
  const dsTach = bom && daTaiPB ? doiChieu.filter(x => x.sl > 0) : [];
  /** Trạng thái cấp từ kho của từng dòng (theo phiếu xin Kế hoạch cấp đã tách): đã xuất / chờ kho xuất / chờ Kế hoạch duyệt */
  const capKhoDong = useMemo(() => {
    const m = new Map<number, { sl: number; daXuat: number; trangThai: 'approved' | 'cho_xuat_kho' | 'pending' | 'rejected'; soPhieu: string; maPX: string }>();
    phieuXuong.forEach(p => (p.items || []).forEach((x: any) => {
      if (typeof x.dongGoc !== 'number') return;
      const sl = Number(p.status === 'pending' ? x.nhuCau : (x.slKeHoachDuyet ?? x.nhuCau)) || 0;
      const cu = m.get(x.dongGoc);
      // ưu tiên phiếu đã xuất, rồi chờ kho, rồi chờ Kế hoạch
      const hang = (t: string) => ({ approved: 3, cho_xuat_kho: 2, pending: 1 } as any)[t] || 0;
      if (cu && hang(cu.trangThai) > hang(p.status)) return;
      m.set(x.dongGoc, { sl, daXuat: p.status === 'approved' ? sl : 0, trangThai: p.status, soPhieu: p.soPhieu || '', maPX: p.maPhieuXuat || '' });
    }));
    return m;
  }, [phieuXuong]);

  const ten = userProfile?.ten_that || user?.displayName || '';
  const tuMua = dn.loaiDN === 'cong_truong_mua';
  const ncc = dsNCC(dn);
  const buoc: 'qlda' | 'ceo' | null = dn.status === 'cho_qlda' ? 'qlda' : dn.status === 'cho_ceo' ? 'ceo' : null;
  /** Công trường tự mua: ngân sách BOQ theo mục WBS (bỏ chính phiếu này khỏi phần đã cam kết) */
  const { kq: nsKq } = useNganSachWBS(buoc && tuMua ? dn.projectCode : undefined);
  const vuotNS = useMemo(() => vuotTheoDong(nsKq, dn.projectCode, (dn.items || []).map((i: any) => ({ d: i, tien: Number(i.thanhTien) || (Number(i.donGia) || 0) * (Number(i.nhuCau) || 0) })), dn.id), [nsKq, dn]);
  // Quyền ở bước hiện tại theo ma trận phê duyệt: bước 1 Trưởng BP dự án (mã dnvt_ct_qlda), bước 2 CEO
  const duocDuyet = buoc === 'qlda' ? quyen.duocDuyet('dnvt_ct_qlda') : buoc === 'ceo' ? quyen.duocDuyet('dnvt_ct_ceo') : false;
  /** Tách kho xưởng trước khi duyệt xong: người lập, người duyệt bước hiện tại, admin */
  const duocTach = !!buoc && (duocDuyet || (!!user?.uid && dn.createdBy === user.uid) || roles.includes('admin'));
  const [dangTach, setDangTach] = useState(false);
  const tachKhoXuong = () => showConfirm({
    title: 'Đề nghị Kế hoạch cấp từ kho',
    message: `Tạo phiếu đề nghị Kế hoạch cấp ${dsTach.length} mã từ tồn khả dụng (đã trừ phần giữ cho các dự án):\n${dsTach.map(x => `• ${x.maKho}${nhanThuongHieu(dn.items[x.k]?.maThuongHieu, dn.items[x.k]?.brand) ? ` (${nhanThuongHieu(dn.items[x.k]?.maThuongHieu, dn.items[x.k]?.brand)})` : ''}: ${x.sl} ${(dn.items[x.k]?.unit) || ''} (khả dụng ${x.ton})`).join('\n')}\n\nPhần còn lại phải mua của ${dn.soPhieu} giảm tương ứng và đi tiếp quy trình duyệt hiện tại.`,
    onConfirm: async () => {
      setDangTach(true);
      try {
        const so = await taoPhieuXuatXuong(dn, dsTach, { uid: user?.uid || '', ten });
        showSuccess(`Đã tạo ${so} gửi Kế hoạch — Kế hoạch duyệt rồi đề nghị kho xuất.`);
      } catch (e: any) { console.error('Lỗi tạo phiếu xuất kho xưởng:', e); showError(e?.message || 'Không tạo được phiếu. Vui lòng thử lại.'); }
      finally { setDangTach(false); }
    },
  });
  const lyDoKhongDuoc = buoc === 'qlda' ? 'Bạn không có quyền duyệt bước Trưởng BP dự án.' : 'Bạn không có quyền duyệt bước CEO.';

  // Số lượng vượt khối lượng WBS (gộp các dòng cùng đầu mục, chỉ so khi cùng ĐVT với WBS)
  const vuot = new Map<string, { sl: number; kl: number; unit?: string }>();
  if (klWbs) (dn.items || []).forEach((i: any) => {
    const k = i.scopeLineId || i.wbsId; // dòng phân rã Scope: so với khối lượng của dòng
    const w = klWbs.get(k); if (!w || !w.kl || (w.unit && i.unit && w.unit !== i.unit)) return;
    const x = vuot.get(k) || { sl: 0, kl: w.kl, unit: w.unit }; x.sl += nhuCauGocCua(i); vuot.set(k, x);
  });
  const dsVuot = [...vuot.entries()].filter(([, x]) => x.sl > x.kl + 1e-9);

  const duyet = (yKien: string) => {
    const ketQua = buoc === 'qlda'
      ? 'Phiếu chuyển CEO duyệt.'
      : tuMua ? `Phiếu sang "Đã duyệt · chờ thực hiện hợp đồng": QLDA / CHT lập ${ncc.size} hợp đồng theo NCC (số tự tạo), ký và upload bản đã ký, rồi đề nghị thanh toán và giao nhận hàng hoá trên từng đơn.`
        : 'Phần phải mua chuyển bộ phận Mua hàng lập Đề nghị mua hàng.';
    showConfirm({
      title: buoc === 'qlda' ? 'Trưởng BP dự án duyệt' : 'CEO duyệt',
      message: `Duyệt ${dn.soPhieu}? ${ketQua}${yKien.trim() ? `\nÝ kiến: ${yKien.trim()}` : ''}`,
      onConfirm: async () => {
        setDangGhi(true);
        try {
          const yk = yKien.trim();
          if (buoc === 'qlda') {
            await updateDoc(doc(db, 'supplyRequests', dn.id), { status: 'cho_ceo', qldaBoi: ten, qldaUid: user?.uid || '', qldaLuc: serverTimestamp(), qldaYKien: yk });
            await thongBao({
              title: `ĐNVT công trường ${dn.soPhieu} chờ CEO duyệt`,
              content: `Trưởng BP dự án ${ten} đã duyệt ${dn.soPhieu} (${TEN_LOAI_DN[dn.loaiDN as keyof typeof TEN_LOAI_DN] || ''}) — dự án ${dn.projectCode}.${yk ? ` Ý kiến: ${yk}` : ''}`,
              targetRoles: ['ceo'], linkTo: 'construction-scope',
              refCollection: 'supplyRequests', refId: dn.id,
            });
            showSuccess(`Trưởng BP dự án đã duyệt ${dn.soPhieu}, chuyển CEO duyệt.`);
          } else if (!tuMua) {
            const kq = await ghiDuyetKho(dn, ten, user?.email || '', { ceoBoi: ten, ceoLuc: serverTimestamp(), ceoYKien: yk });
            await thongBao({
              title: `${dn.soPhieu} đã duyệt — chuyển Mua hàng`,
              content: `Trưởng BP dự án và CEO đã duyệt ${dn.soPhieu} (${dn.projectCode}). ${kq.mua} mã cần mua — lập Đề nghị mua hàng.`,
              targetRoles: ['purchasing_manager', 'purchasing_staff', 'mod_x2'], linkTo: 'purchase-request',
            });
            showSuccess(`Đã duyệt ${dn.soPhieu}. Xuất kho ${kq.cap} mã.` + (kq.mua > 0 ? ` ${kq.mua} mã chuyển Mua hàng lập ĐNMH.` : ''));
          } else {
            // Công trường tự mua: duyệt xong → QLDA / CHT đặt hàng theo NCC, đề nghị thanh toán, giao nhận hàng hoá
            await updateDoc(doc(db, 'supplyRequests', dn.id), {
              status: 'approved', tuMua: true, soMaPhaiMua: 0, approvedAt: serverTimestamp(), approvedByName: ten,
              ceoBoi: ten, ceoLuc: serverTimestamp(), ceoYKien: yk,
            });
            showSuccess(`CEO đã duyệt ${dn.soPhieu} — chờ thực hiện hợp đồng.`);
          }
          if (dn.createdBy) thongBao({ title: `${dn.soPhieu}: ${buoc === 'qlda' ? 'Trưởng BP dự án' : 'CEO'} đã duyệt`, content: `${ten} đã duyệt ${dn.soPhieu}.${buoc === 'ceo' && tuMua ? ' Vào phiếu để thực hiện hợp đồng theo NCC.' : ''}${yk ? ` Ý kiến: ${yk}` : ''}`, targetUsers: [dn.createdBy], linkTo: 'construction-scope', refCollection: 'supplyRequests', refId: dn.id });
          onXong?.();
        } catch (err) {
          console.error('Lỗi duyệt ĐNVT công trường:', err);
          showError('Không duyệt được. Vui lòng thử lại.');
        } finally { setDangGhi(false); }
      },
    });
  };

  const tuChoi = (lyDo: string) => {
    showConfirm({
      title: 'Từ chối đề nghị',
      message: `Từ chối ${dn.soPhieu} ở bước ${buoc === 'qlda' ? 'Trưởng BP dự án' : 'CEO'}?\nLý do: ${lyDo}\nPhiếu giữ lại để tra cứu; đầu mục WBS được mở lại để công trường lập phiếu mới.`,
      onConfirm: async () => {
        setDangGhi(true);
        try {
          await updateDoc(doc(db, 'supplyRequests', dn.id), {
            status: 'rejected', lyDoTuChoi: lyDo, approvedAt: serverTimestamp(), approvedByName: ten,
            tuChoi: { buoc, boi: ten, luc: new Date().toISOString(), lyDo },
          });
          if (dn.createdBy) await thongBao({ title: `${dn.soPhieu} bị từ chối`, content: `${ten} (${buoc === 'qlda' ? 'Trưởng BP dự án' : 'CEO'}) từ chối ${dn.soPhieu}: ${lyDo}`, type: 'warning', targetUsers: [dn.createdBy], linkTo: 'construction-scope', refCollection: 'supplyRequests', refId: dn.id });
          showSuccess(`Đã từ chối ${dn.soPhieu}.`);
          onXong?.();
        } catch { showError('Không thực hiện được. Vui lòng thử lại.'); }
        finally { setDangGhi(false); }
      },
    });
  };

  /* Thanh 3 bước */
  const tc = dn.status === 'rejected' ? (dn.tuChoi || { buoc: dn.qldaBoi ? 'ceo' : 'qlda', boi: dn.approvedByName, lyDo: dn.lyDoTuChoi }) : null;
  const cacBuoc = [
    { ten: 'QLDA / CHT lập', trang: 'xong' as const, nhanXong: 'Đã lập', nguoi: dn.createdByName || '—', luc: lucCua(dn.createdAt) },
    ...buocQLDACEO(dn, { dangQLDA: buoc === 'qlda', dangCEO: buoc === 'ceo', biTuChoi: dn.status === 'rejected' }),
  ];

  // Thanh tiến trình như Đề nghị thầu phụ: … → Đặt hàng / Mua hàng xử lý → Giao nhận hàng hoá
  const donHang: any[] = dn.donHang || [];
  const maMua = (dn.items || []).filter((i: any) => Number(i.phaiMua) > 0).map((i: any) => String(i.materialCode || '').toUpperCase());
  const mucMH = (ma: string) => Math.max(0, ...dnmh.filter(x => x.status !== 'rejected' && (x.items || []).some((i: any) => String(i.materialCode || '').toUpperCase() === ma))
    .map(x => ['pending', 'approved', 'ordered', 'received'].indexOf(x.status) + 1));
  const daDuyet = dn.status === 'approved';
  const tienTrinh: Array<[string, boolean]> = [
    ['Lập · trình duyệt', true],
    ['Trưởng BP duyệt', !!dn.qldaBoi],
    ['CEO duyệt', !!dn.ceoBoi || daDuyet],
    tuMua ? ['Thực hiện hợp đồng', donHang.length > 0 && donHang.every((d: any) => d.hopDong?.hieuLuc)] : ['Mua hàng xử lý', daDuyet && (maMua.length === 0 || maMua.every((m: string) => mucMH(m) >= 3))],
    ['Giao nhận hàng hoá', tuMua ? donHang.length > 0 && donHang.every(d => d.giaoNhan) : daDuyet && (maMua.length === 0 || maMua.every((m: string) => mucMH(m) >= 4))],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tienTrinh.map(([t, xong], k) => (
          <div key={t} className={`flex-1 min-w-[140px] px-3 py-2 rounded-lg border ${xong ? 'border-emerald-200 bg-emerald-100' : 'border-slate-200'}`}>
            <span className={`text-[10px] font-black uppercase ${xong ? 'text-emerald-800' : 'text-slate-600'}`}>{k + 1}. {t}</span>
          </div>
        ))}
      </div>
      <ThanhBuocDuyet cacBuoc={cacBuoc} />

      {buoc && (
        <KhungDuyet2Buoc
          khoa={`${dn.id}|${dn.status}`}
          tieuDe={`Bước ${buoc === 'qlda' ? '2/3 · Trưởng BP dự án duyệt' : '3/3 · CEO duyệt'}`}
          nguoiDuyet={buoc === 'qlda' ? 'Trưởng bộ phận dự án' : 'CEO'}
          duocDuyet={duocDuyet} lyDoKhongDuoc={lyDoKhongDuoc} dangGhi={dangGhi}
          canKiemTra={buoc === 'qlda' ? [
            'Đầu mục và số lượng so với khối lượng WBS',
            `Loại đề nghị: ${TEN_LOAI_DN[dn.loaiDN as keyof typeof TEN_LOAI_DN] || '—'} có phù hợp`,
            tuMua ? `NCC và đơn giá từng dòng · tổng ${tienVN(dn.tongTien || 0)} đ` : 'Thông tin đủ để Mua hàng lấy báo giá',
            'Ghi chú, bản vẽ / spec kèm theo',
            ...(dsTach.length ? [`${dsTach.length} mã kho xưởng còn tồn khả dụng (ngoài phần giữ cho dự án) — nên tạo phiếu đề nghị Kế hoạch cấp từ kho trước khi duyệt`] : []),
          ] : [
            `Ý kiến của Trưởng BP dự án${dn.qldaBoi ? ` (${dn.qldaBoi})` : ''}`,
            tuMua ? `Tổng ${tienVN(dn.tongTien || 0)} đ · ${ncc.size} NCC: ${[...ncc.keys()].join(', ')}` : `${(dn.items || []).length} dòng chuyển Mua hàng`,
            ...(tuMua ? [...ncc.keys()].map(k => `${k}: ${dn.dieuKhoanNCC?.[k]?.thanhToan ? `${dn.dieuKhoanNCC[k].tamUng ? `tạm ứng ${dn.dieuKhoanNCC[k].tamUng}% · ` : ''}${dn.dieuKhoanNCC[k].thanhToan} · giao trong ${dn.dieuKhoanNCC[k].soNgay || '?'} ngày` : 'chưa ghi điều khoản'}`) : []),
            'Đầu mục WBS và số lượng',
          ]}
          ketQua={buoc === 'qlda' ? 'Chuyển phiếu sang CEO duyệt và báo CEO.'
            : tuMua ? `Phiếu sang "Đã duyệt · chờ thực hiện hợp đồng": QLDA / CHT lập ${ncc.size} hợp đồng theo NCC (số tự tạo), ký và upload bản đã ký; mỗi đơn đề nghị thanh toán (Trưởng BP → CEO → Kế toán) và giao nhận hàng hoá.`
              : 'Phần phải mua báo bộ phận Mua hàng lập Đề nghị mua hàng → báo giá → đặt hàng. Phần có tồn kho do Kế hoạch duyệt cấp, thủ kho xuất theo đề nghị xuất kho của Kế hoạch.'}
          ketQuaTuChoi="Từ chối: phiếu dừng lại, đầu mục WBS mở lại để công trường lập phiếu mới."
          canhBao={dsVuot.length > 0 || vuotNS.length > 0 ? (
            <div className="flex flex-col gap-2">
              <CanhBaoVuotNS vuot={vuotNS} lyDo={dn.lyDoVuotNS} />
              {dsVuot.length > 0 && <div className="flex items-start gap-2 text-[11px] text-rose-700 bg-white border border-rose-200 rounded-lg px-3 py-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>Số lượng vượt khối lượng WBS: {dsVuot.map(([id, x]) => `${(() => { const it = (dn.items || []).find((i: any) => (i.scopeLineId || i.wbsId) === id); return it?.maDong || it?.wbsCode || id; })()} ${x.sl}/${x.kl} ${x.unit || ''}`).join('; ')}</span>
              </div>}
            </div>
          ) : undefined}
          nhanDuyet={buoc === 'qlda' ? 'Duyệt · chuyển CEO' : tuMua ? 'Duyệt · cho thực hiện hợp đồng' : 'Duyệt · chuyển Mua hàng'}
          onDuyet={duyet} onTuChoi={tuChoi}
        />
      )}

      {dn.status === 'approved' && (!tuMua || (dn.soDNTT || []).length > 0) && (
        <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 text-[11px] text-emerald-800">
          <b>Đã duyệt đủ 2 bước.</b>{' '}
          {tuMua ? <>Phiếu duyệt theo quy trình cũ: đã tự lập đề nghị thanh toán {(dn.soDNTT || []).join(', ')} — các đề nghị này được tính vào đơn đặt hàng cùng NCC.</>
            : <>Phần phải mua do bộ phận Mua hàng xử lý (ĐNMH → báo giá → đặt hàng), kho nhận hàng.{(dn.phieuXuatXuong || []).length > 0 && <> Phần kho xưởng: {(dn.phieuXuatXuong || []).join(', ')}.</>}</>}
        </div>
      )}
      {dn.status === 'rejected' && (
        <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-[11px] text-rose-800">
          <b>Bị từ chối</b> ở bước {tc?.buoc === 'ceo' ? 'CEO' : 'Trưởng BP dự án'}{tc?.boi ? ` bởi ${tc.boi}` : ''}{tc?.lyDo ? ` — ${tc.lyDo}` : ''}. Đầu mục WBS đã mở lại để lập phiếu mới.
        </div>
      )}

      {(dsTach.length > 0 || phieuXuong.length > 0) && (
        <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-100 space-y-2" data-kho-xuong>
          <div className="flex flex-wrap items-center gap-2">
            <Warehouse size={15} className="text-indigo-700" />
            <span className="text-[11px] font-black text-indigo-900 uppercase tracking-widest">Đối chiếu tồn kho xưởng</span>
            {dsTach.length > 0 && (
              <span className="text-[11px] text-indigo-800">{`${dsTach.length} mã kho xưởng còn tồn khả dụng (đã trừ phần giữ cho các dự án) — xuất kho trước, chỉ mua phần còn thiếu.`}</span>
            )}
            {dsTach.length > 0 && duocTach && (
              <button onClick={tachKhoXuong} disabled={dangTach} data-tach-kho-xuong
                className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 disabled:opacity-60 cursor-pointer">
                {dangTach ? <Loader2 size={13} className="animate-spin" /> : <Warehouse size={13} />} Tạo phiếu đề nghị Kế hoạch cấp từ kho
              </button>
            )}
            {dsTach.length > 0 && !duocTach && !buoc && (
              <span className="ml-auto text-[10px] text-indigo-700">Phiếu đã qua bước duyệt — không tách được nữa.</span>
            )}
          </div>
          {phieuXuong.map(p => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 text-[11px] bg-white border border-indigo-200 rounded-lg px-3 py-1.5">
              <span className="font-mono font-black text-indigo-700">{p.soPhieu}</span>
              <span className="text-slate-600">{(p.items || []).map((i: any) => `${i.materialCode} ${i.nhuCau} ${i.unit || ''}`).join(' · ')}</span>
              <span className={`ml-auto text-[10px] font-black px-2 py-0.5 rounded-lg ${p.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : p.status === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>
                {p.status === 'approved' ? 'Kho đã xuất' : p.status === 'rejected' ? (p.lyDoTuChoi ? `Từ chối — ${p.lyDoTuChoi}` : 'Kế hoạch từ chối') : p.status === 'cho_xuat_kho' ? 'Kế hoạch đã duyệt · chờ kho xuất' : 'Chờ Kế hoạch duyệt'}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className={`w-full text-left border-collapse ${tuMua ? 'min-w-[1100px]' : 'min-w-[960px]'}`}>
          <thead className="bg-slate-100 border-b border-slate-200">
            <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              <th className="px-3 py-2 w-28">Đầu mục WBS</th>
              <th className="px-3 py-2 w-20">Loại</th>
              <th className="px-3 py-2">Vật tư / sản phẩm</th>
              <th className="px-3 py-2 w-24 text-right">Số lượng</th>
              {klWbs && <th className="px-3 py-2 w-24 text-right">KL WBS</th>}
              <th className="px-3 py-2 w-32 text-right" title="Tồn kho tại thời điểm xem — đã trừ phần kho xuất cho phiếu này">Tồn kho hiện tại</th>
              <th className="px-3 py-2 w-40">NCC</th>
              <th className="px-3 py-2 w-32 text-right">Cấp từ kho</th>
              {tuMua ? <>
                <th className="px-3 py-2 w-20 text-right">SL mua</th>
                <th className="px-3 py-2 w-24 text-right">Đơn giá</th>
                <th className="px-3 py-2 w-28 text-right">Thành tiền</th>
              </> : <>
                <th className="px-3 py-2 w-20 text-right">Phải mua</th>
              </>}
            </tr>
          </thead>
          <tbody>
            {(dn.items || []).map((i: any, k: number) => {
              const w = klWbs?.get(i.scopeLineId || i.wbsId);
              const vuotDong = !!dsVuot.find(([id]) => id === (i.scopeLineId || i.wbsId));
              return (
                <tr key={k} className="border-b border-slate-200 last:border-0 align-top">
                  <td className="px-3 py-2 text-[11px] font-mono text-indigo-700">{i.wbsCode || '—'}<div className="text-[10px] font-sans text-slate-400">{i.congViec || ''}</div></td>
                  <td className="px-3 py-2"><span className={`whitespace-nowrap text-[10px] font-black px-2 py-0.5 rounded-lg ${i.laCungUng ? 'bg-amber-100 text-amber-700' : 'bg-indigo-100 text-indigo-700'}`}>{i.laCungUng ? 'Cung ứng' : 'Vật tư'}</span></td>
                  <td className="px-3 py-2 text-xs">
                    <div className="font-bold text-slate-700">{i.materialName}</div>
                    <div className="text-[10px] text-slate-400">{i.laCungUng ? 'Không thuộc danh mục' : i.materialCode}{i.quyCach ? ` · ${i.quyCach}` : ''}</div>
                    {!i.laCungUng && (i.maThuongHieu || i.brand) && <div className="text-[10px] font-black text-violet-700">Thương hiệu: {nhanThuongHieu(i.maThuongHieu, i.brand)}</div>}
                    {i.ghiChu && <div className="text-[11px] text-slate-600 mt-0.5">Ghi chú: {i.ghiChu}</div>}
                    {(i.tep || []).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(i.tep as Array<{ id: string; name: string; fileId: string }>).map(t => (
                          <button key={t.id} onClick={() => moTepHoSoDuAn({ name: t.name, fileId: t.fileId }).catch(e => showError(e.message))}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer max-w-[220px] truncate">
                            <Link2 size={10} /> {t.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className={`px-3 py-2 text-xs text-right font-bold ${vuotDong ? 'text-rose-700' : 'text-slate-700'}`}>{nhuCauGocCua(i)} {i.unit}</td>
                  {klWbs && <td className="px-3 py-2 text-xs text-right text-slate-500">{w ? `${w.kl} ${w.unit || ''}` : '—'}</td>}
                  <td className="px-3 py-2 text-xs text-right" data-ton-xuong>
                    {i.laCungUng || !i.materialCode ? <span className="text-slate-400">—</span> : <>
                      {(() => { const pb = tinhPhanBo(danhMuc, i, dn.projectCode); return <>
                        <div className={`font-bold ${pb.ton > 0 ? 'text-slate-800' : 'text-slate-400'}`}>{danhMuc.length ? pb.ton : '—'}</div>
                        {(capKhoDong.get(k)?.daXuat || 0) > 0 && <div className="text-[10px] font-semibold text-slate-500" data-ton-truoc-xuat>{`đã xuất ${capKhoDong.get(k)!.daXuat} cho phiếu này · trước xuất ${Math.round((pb.ton + capKhoDong.get(k)!.daXuat) * 100) / 100}`}</div>}
                        {pb.cuaDuAn > 0 && <div className="text-[10px] font-black text-emerald-700">{`Của ${dn.projectCode} ${pb.cuaDuAn}`}</div>}
                        {pb.tongGiuKhac > 0 && <div className="text-[10px] font-black text-violet-700" title={moTaGiu(pb, 20, true)}>{`Giữ cho dự án khác ${pb.tongGiuKhac}: ${moTaGiu(pb, 2, true)}`}</div>}
                        {pb.tongChoCap > 0 && <div className="text-[10px] font-black text-indigo-700" title={pb.choCap.map(c => `${c.soPhieu}: ${c.sl}`).join(', ')}>{`Chờ Kế hoạch cấp ${pb.tongChoCap}`}</div>}
                        {pb.ton > 0 && <div className={`text-[10px] font-black ${pb.khaDung > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{`Khả dụng ${pb.khaDung}`}</div>}
                      </>; })()}
                      {doiChieu[k]?.khacThuongHieu && <div className="text-[10px] font-black text-amber-700" title="Kho có mã này nhưng khác thương hiệu — không tính tồn">Kho: {doiChieu[k].khoCo} · khác TH</div>}
                      {!doiChieu[k]?.khacThuongHieu && doiChieu[k]?.maKho && doiChieu[k].maKho !== doiChieu[k].ma && <div className="text-[10px] font-mono text-slate-500">mã kho {doiChieu[k].maKho}</div>}
                      {bom && bom.has(String(i.materialCode || '').toUpperCase()) && <div className="text-[10px] font-black text-violet-700">Có trong BOM dự án này</div>}
                    </>}
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-600">{i.nccTen || '—'}{i.nccSDT && <div className="text-[10px] text-slate-400">{i.nccSDT}</div>}</td>
                  <td className="px-3 py-2 text-xs text-right font-bold" data-cap-tu-kho>
                    {(() => {
                      const c = capKhoDong.get(k);
                      if (Number(i.xuatXuong) > 0 && c) {
                        const nhan = c.trangThai === 'approved' ? { t: 'Kho đã xuất', cls: 'text-emerald-700' } : c.trangThai === 'cho_xuat_kho' ? { t: 'Chờ kho xuất', cls: 'text-teal-700' } : { t: 'Chờ Kế hoạch duyệt', cls: 'text-indigo-700' };
                        return <><div className={nhan.cls}>{i.xuatXuong}</div><div className={`text-[10px] font-black ${nhan.cls}`}>{nhan.t}</div>{c.maPX && <div className="text-[10px] font-mono text-slate-400">{c.maPX}</div>}</>;
                      }
                      if (Number(i.xuatXuong) > 0) return <span className="text-emerald-700">{i.xuatXuong}</span>;
                      if (!tuMua && i.capTuKho) return <span className="text-emerald-700">{i.capTuKho}</span>;
                      return doiChieu[k]?.sl ? <span className="text-[10px] font-black text-indigo-700">có thể {doiChieu[k].sl}</span> : '—';
                    })()}
                  </td>
                  {tuMua ? <>
                    <td className="px-3 py-2 text-xs text-right font-bold text-amber-700">{i.nhuCau || '—'}</td>
                    <td className="px-3 py-2 text-xs text-right text-slate-600">{tienVN(i.donGia || 0)}</td>
                    <td className="px-3 py-2 text-xs text-right font-black text-slate-800">{tienVN(i.thanhTien || 0)}</td>
                  </> : <>
                    <td className="px-3 py-2 text-xs text-right font-bold text-amber-700">{i.phaiMua || '—'}</td>
                  </>}
                </tr>
              );
            })}
          </tbody>
          {tuMua && (
            <tfoot>
              <tr className="bg-slate-100 border-t border-slate-200">
                <td colSpan={klWbs ? 10 : 9} className="px-3 py-2 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">Tổng cộng</td>
                <td className="px-3 py-2 text-sm text-right font-black text-slate-900 whitespace-nowrap">{tienVN(dn.tongTien || 0)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {tuMua && (() => {
        // So sánh báo giá NCC (lập phiếu công trường tự mua — như quy trình mua hàng)
        const dsNCC: string[] = (dn.baoGiaNCC || []).map((n: any) => n.ten);
        const items = (dn.items || []) as any[];
        if (!dsNCC.length || !items.some(i => (i.baoGia || []).length)) return null;
        return (
          <div>
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">So sánh báo giá NCC ({dsNCC.length})</div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse" style={{ minWidth: 360 + dsNCC.length * 140 }}>
                <thead className="bg-slate-100">
                  <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                    <th className="px-3 py-2">Vật tư / sản phẩm</th><th className="px-3 py-2 text-right w-20">SL</th>
                    {dsNCC.map(n => <th key={n} className="px-3 py-2 text-right w-36 normal-case tracking-normal text-[11px] text-slate-700">{n}</th>)}
                    <th className="px-3 py-2 w-36">NCC chọn</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i, k) => {
                    const gia = (i.baoGia || []).filter((b: any) => b.donGia > 0);
                    const thap = gia.length ? Math.min(...gia.map((b: any) => b.donGia)) : 0;
                    const khongThap = gia.length > 1 && Number(i.donGia) > thap;
                    return (
                      <tr key={k} className="border-t border-slate-200 text-xs">
                        <td className="px-3 py-2 text-slate-700">{i.materialName || i.materialCode}</td>
                        <td className="px-3 py-2 text-right">{i.nhuCau} {i.unit}</td>
                        {dsNCC.map(n => {
                          const g = gia.find((b: any) => b.nccTen === n)?.donGia || 0;
                          return <td key={n} className={`px-3 py-2 text-right ${i.nccTen === n ? 'bg-emerald-100 font-black text-emerald-800' : 'text-slate-600'}`}>{g ? tienVN(g) : '—'}{g && g === thap && gia.length > 1 ? ' ↓' : ''}</td>;
                        })}
                        <td className={`px-3 py-2 font-bold ${khongThap ? 'text-amber-700' : 'text-slate-800'}`}>{i.nccTen || '—'}{khongThap ? ' (không thấp nhất)' : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
      {tuMua && (daDuyet || dn.dieuKhoanNCC) && <DonHangCongTruong dn={dn} />}
    </div>
  );
};
