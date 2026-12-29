/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { haiCotThuongHieu, TdThuongHieu, ThThuongHieu } from '../components/CotThuongHieu';
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc,
} from 'firebase/firestore';
import { Building2, CheckCircle2, Download, FileSignature, Loader2, Paperclip, Search, Send, Trash2, Truck } from 'lucide-react';
import { XemChungTu } from '../components/ChungTuNhapKho';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { useMoPhieu } from '../lib/moPhieuLienKet';
import { hopDongCuaPO, ngayCua, type HopDong } from '../lib/hopDong';
import { daDuyetHaiBen, hdNguyenTacCuaPO, trangThaiPO } from '../lib/trangThaiMuaHang';
import { DuyetHaiBenModal } from '../components/DuyetHaiBenModal';
import { useQuyen } from '../lib/phanQuyen';
import { laPhieuGCN } from '../lib/giaCongNgoai';
import NhanCanGiao from '../components/NhanCanGiao';
import { DsTepXem } from '../components/TepDinhKem';
import { giaTriPO } from '../lib/giaTriDonMua';
import { giaoTreHon, ngayVN } from '../lib/ngayCanGiao';
import { maVatTuHienThi } from '../lib/maVatTuHienThi';

interface DongPO {
  materialCode: string;
  materialName: string;
  brand?: string;
  /** Mã vật liệu theo nhà cung cấp */
  maVatTuNCC?: string;
  unit: string;
  quantity: number;
  donGia: number;
  thanhTien: number;
  soPhieuDN?: string;
  ngayCanGiao?: string;
}

interface DonDatHang {
  id: string;
  soPO: string;
  projectCode: string;
  projectName: string;
  supplierCode: string;
  supplierName: string;
  supplierEmail?: string;
  supplierPhone?: string;
  items: DongPO[];
  tongTien: number;
  ngayGiaoDuKien?: string;
  /** Ngày cần giao theo phiếu Đề Nghị Vật Tư (sớm nhất trong các dòng) */
  ngayCanGiao?: string;
  nguonDNMH?: string;
  dnmhDuyetBoi?: string;   // ĐNMH gốc đã được duyệt bởi ai
  status: 'issued' | 'sent' | 'confirmed' | 'received';
  ngayGuiNCC?: any;
  createdAt?: any;
  createdByName?: string;
}

const NHAN: Record<string, { text: string; cls: string }> = {
  issued: { text: 'Đã phát hành', cls: 'bg-slate-200 text-slate-700' },
  sent: { text: 'Đã gửi NCC', cls: 'bg-indigo-100 text-indigo-700' },
  confirmed: { text: 'NCC đã xác nhận', cls: 'bg-amber-100 text-amber-700' },
  received: { text: 'Kho đã nhận hàng', cls: 'bg-emerald-100 text-emerald-700' },
};

const tien = (n: number) => (n || 0).toLocaleString('vi-VN');

const SupplierOrderScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();

  const canEdit = roles.some(r => ['admin', 'mod_x2'].includes(r));
  const quyen = useQuyen();
  /** NCC có HĐ nguyên tắc: bên mua (CEO / Trưởng BP mua hàng) duyệt PO / báo giá, mua hàng ghi nhận NCC xác nhận */
  const duyetBenMua = roles.includes('admin') || quyen.toanBo || quyen.vaiTro.some(v => ['ceo', 'purchasing_manager'].includes(v));
  const ghiNCC = canEdit || quyen.vaiTro.some(v => ['ceo', 'purchasing_manager', 'purchasing_staff'].includes(v));
  /** Quyền "Gửi NCC" — chia sẻ được cho nhân sự ở Nhân sự & phân quyền */
  const duocGuiNCC = canEdit || quyen.duocDuyet('gui_ncc');
  const [duyet2, setDuyet2] = useState<DonDatHang | null>(null);

  const [ds, setDs] = useState<DonDatHang[]>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');
  const [locNCC, setLocNCC] = useState('');
  const [locTrangThai, setLocTrangThai] = useState('');
  const [moRong, setMoRong] = useState<string | null>(null);
  // Đến từ "Công việc của tôi": mở rộng đúng đơn đặt hàng
  const [moPhieuYC, xongMoPhieuYC] = useMoPhieu('purchaseOrders');
  useEffect(() => {
    if (!moPhieuYC) return;
    if (ds.some(d => d.id === moPhieuYC)) { setMoRong(moPhieuYC); xongMoPhieuYC(); }
  }, [moPhieuYC, ds, xongMoPhieuYC]);
  /** Hợp đồng NCC — để biết PO đã thuộc hợp đồng nào (theo dự án / nguyên tắc) hay còn chờ lập */
  const [hopDongs, setHopDongs] = useState<HopDong[]>([]);
  useEffect(() => onSnapshot(collection(db, 'contracts'),
    s => setHopDongs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter((h: any) => h.loai === 'ncc')), () => {}), []);
  /** ĐNTT: biết PO đã thanh toán chưa (thanh toán xong mới tới kho nhận hàng) */
  const [dntt, setDntt] = useState<any[]>([]);
  useEffect(() => onSnapshot(collection(db, 'paymentRequests'), s => setDntt(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => {}), []);
  const hdCua = (d: DonDatHang) => hopDongs.find(h => (h.poIds || []).includes(d.id))
    || hopDongCuaPO(hopDongs, { ...d, hopDongId: (d as any).hopDongId, ngay: ngayCua(d.createdAt) || new Date().toISOString().slice(0, 10) });

  useEffect(() => {
    const q = query(collection(db, 'purchaseOrders'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      // Đơn đặt gia công của xưởng theo dõi ở Sản xuất › Gia công ngoài
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })).filter(d => !laPhieuGCN(d))); setLoading(false); },
      err => { console.error('Lỗi tải đơn đặt hàng:', err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  const dsNCC = useMemo(
    () => [...new Set(ds.map(d => d.supplierCode).filter(Boolean))].sort(),
    [ds]
  );

  const dsLoc = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return ds.filter(d =>
      (!locNCC || d.supplierCode === locNCC) &&
      (!locTrangThai || d.status === locTrangThai) &&
      (!tu ||
        d.soPO?.toLowerCase().includes(tu) ||
        d.projectCode?.toLowerCase().includes(tu) ||
        d.supplierName?.toLowerCase().includes(tu))
    );
  }, [ds, tim, locNCC, locTrangThai]);

  const thongKe = useMemo(() => ({
    daPhatHanh: ds.filter(d => d.status === 'issued').length,
    daGui: ds.filter(d => d.status === 'sent').length,
    daXacNhan: ds.filter(d => d.status === 'confirmed').length,
    choHD: ds.filter(d => trangThaiPO(d, hopDongs, dntt).buoc === 4).length,
    choTT: ds.filter(d => trangThaiPO(d, hopDongs, dntt).buoc === 5).length,
    choKho: ds.filter(d => trangThaiPO(d, hopDongs, dntt).buoc === 6).length,
    daNhan: ds.filter(d => d.status === 'received').length,
    tongGiaTri: ds.reduce((a, b) => a + (b.tongTien || 0), 0),
  }), [ds, hopDongs, dntt]);

  /** Xuất Excel đơn đặt hàng để gửi nhà cung cấp lên PO chính thức */
  const xuatExcel = (d: DonDatHang) => {
    const rows: any[][] = [
      ['ĐƠN ĐẶT HÀNG'],
      ['Số đơn', d.soPO],
      ['Nhà cung cấp', d.supplierName],
      ['Dự án', `${d.projectCode} — ${d.projectName}`],
      ...(d.ngayCanGiao ? [['Ngày cần giao', ngayVN(d.ngayCanGiao)]] : []),
      ...(d.ngayGiaoDuKien ? [['Ngày giao dự kiến', ngayVN(d.ngayGiaoDuKien)]] : []),
      ...(d.nguonDNMH ? [['Nguồn đề nghị', d.nguonDNMH]] : []),
      ['Ngày lập', new Date().toLocaleDateString('vi-VN')],
      [],
      ['STT', 'Mã dự án', 'Mã vật tư', 'Tên vật tư', 'Mã thương hiệu', 'Tên thương hiệu', 'ĐVT', 'Số lượng', 'Đơn giá', 'Thành tiền', 'Mã ĐNVT'],
    ];
    (d.items || []).forEach((i, k) => {
      rows.push([
        k + 1, d.projectCode, i.materialCode, i.materialName, haiCotThuongHieu(i).ma, haiCotThuongHieu(i).ten, i.unit,
        i.quantity, i.donGia, i.thanhTien, i.soPhieuDN || '',
      ]);
    });
    // Chi phí khác + VAT
    ((d as any).chiPhiKhac || []).forEach((c: any) => rows.push(['', '', '', `Chi phí khác: ${c.noiDung}${c.donViTinh ? ` · ${c.soLuong || 1} ${c.donViTinh}` : ''}`, '', '', '', '', `VAT ${c.vat || 0}%`, Number(c.soTien) || 0, '']));
    const gt = giaTriPO(d);
    rows.push([]);
    rows.push(['', '', '', '', '', '', '', '', 'Tiền hàng', gt.tienHang, '']);
    if (gt.tienChiPhi) rows.push(['', '', '', '', '', '', '', '', 'Chi phí khác', gt.tienChiPhi, '']);
    rows.push(['', '', '', '', '', '', '', '', `Thuế VAT${(d as any).vat != null ? ` ${(d as any).vat}%` : ''}`, gt.tienVAT, '']);
    rows.push(['', '', '', '', '', '', '', '', 'Tổng thanh toán', d.tongTien, '']);
    rows.push([]);
    rows.push(['Bên mua', userProfile?.ten_that || user?.displayName || '', '', '', '', '', '', '', 'Bên bán', '', '']);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 }, { wch: 14 }, { wch: 14 }, { wch: 34 }, { wch: 16 }, { wch: 20 },
      { wch: 8 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 20 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Đơn đặt hàng');
    XLSX.writeFile(wb, `${d.soPO}.xlsx`);
  };

  /** Bước gửi NCC: chỉ xác nhận đã gửi đơn (gửi bằng kênh nào do Mua hàng chủ động — Zalo, email, điện thoại…) */
  const guiNCC = (d: DonDatHang) => {
    if (!d.dnmhDuyetBoi) {
      return showError(
        `ĐNMH ${d.nguonDNMH || ''} chưa được duyệt nên đơn này chưa xử lý được.`,
        'Chưa duyệt ĐNMH'
      );
    }
    showConfirm({
      title: 'Xác nhận đã gửi NCC',
      message: `Đơn ${d.soPO} — ${d.supplierName}, ${tien(d.tongTien)} đ. Xác nhận đã gửi đơn cho nhà cung cấp?`,
      confirmLabel: 'Đã gửi NCC',
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'purchaseOrders', d.id), {
            status: 'sent',
            ngayGuiNCC: serverTimestamp(),
            nguoiGui: userProfile?.ten_that || user?.displayName || '',
          });
          showSuccess(`${d.soPO} đã chuyển sang Đã gửi NCC.`);
        } catch (err) {
          console.error('Lỗi ghi nhận gửi đơn:', err);
          showError('Không cập nhật được. Vui lòng thử lại.');
        }
      },
    });
  };

  /** Xoá đơn đặt hàng. Đơn đã nhận hàng thì chặn vì kho đã ghi nhận. */
  const xoaPO = (d: DonDatHang) => {
    if (d.status === 'received') {
      return showError(
        `${d.soPO} đã nhận hàng nên không xoá được. Tồn kho và phiếu nhập đã ghi nhận — xoá đơn sẽ làm lệch sổ sách.`,
        'Không thể xoá'
      );
    }
    const daGui = d.status === 'sent' || d.status === 'confirmed';
    showConfirm({
      title: 'Xoá đơn đặt hàng',
      message: daGui
        ? `${d.soPO} đã gửi cho ${d.supplierName}. Xoá trong hệ thống không huỷ được đơn đã gửi đi — cần báo lại nhà cung cấp. Vẫn xoá?`
        : `Xoá ${d.soPO} — ${d.supplierName}? Thao tác không hoàn tác được.`,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'purchaseOrders', d.id));
          showSuccess(`Đã xoá ${d.soPO}.`);
        } catch (err) {
          console.error('Lỗi xoá đơn đặt hàng:', err);
          showError('Không xoá được. Vui lòng thử lại.');
        }
      },
    });
  };

  const doiTrangThai = (d: DonDatHang, moi: DonDatHang['status'], nhan: string) => {
    showConfirm({
      title: `Chuyển sang ${nhan}`,
      message: `Đơn ${d.soPO} — ${d.supplierName}. Xác nhận chuyển trạng thái?`,
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'purchaseOrders', d.id), { status: moi, capNhatLuc: serverTimestamp() });
          // Đơn hoàn tất (NCC xác nhận): báo khâu Hợp đồng lập hợp đồng và theo dõi
          if (moi === 'confirmed') {
            const hd = hdCua(d);
            await addDoc(collection(db, 'notifications'), {
              title: hd ? `${d.soPO} hoàn tất · thuộc hợp đồng ${hd.soHD}` : `${d.soPO} hoàn tất · cần lập hợp đồng NCC`,
              content: hd
                ? `${d.supplierName} đã xác nhận đơn ${d.soPO} (${tien(d.tongTien)} đ, dự án ${d.projectCode}). Đơn tự gắn vào hợp đồng ${hd.soHD}${hd.phamVi === 'nguyen_tac' ? ' (nguyên tắc)' : ''} để theo dõi công nợ.`
                : `${d.supplierName} đã xác nhận đơn ${d.soPO} (${tien(d.tongTien)} đ, dự án ${d.projectCode}). Lập hợp đồng ở Hợp Đồng NCC để theo dõi thanh toán.`,
              type: hd ? 'info' : 'warning',
              targetRoles: ['purchasing_manager', 'accountant', 'ceo', 'admin', 'mod_x2'], targetUsers: [], readBy: [],
              linkTo: 'contracts-supplier', createdAt: serverTimestamp(),
            }).catch(() => {});
          }
          showSuccess(`${d.soPO} đã chuyển sang ${nhan}.${moi === 'confirmed' ? ' Đã báo khâu Hợp đồng.' : ''}`);
        } catch (err) {
          console.error('Lỗi đổi trạng thái:', err);
          showError('Không cập nhật được. Vui lòng thử lại.');
        }
      },
    });
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {duyet2 && (
        <DuyetHaiBenModal po={duyet2} hd={hdNguyenTacCuaPO(duyet2, hopDongs)} nguoi={userProfile?.ten_that || user?.displayName || ''}
          duyetBenMua={duyetBenMua} ghiNCC={ghiNCC} onClose={() => setDuyet2(null)} />
      )}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
          <Truck className="text-indigo-600" size={24} /> Đơn Đặt Hàng Nhà Cung Cấp
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Đơn tách theo từng NCC từ ĐNMH đã duyệt · gửi NCC → NCC xác nhận → hợp đồng (trừ HĐ nguyên tắc) → thanh toán → kho nhận hàng
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {[
          { nhan: 'Đã phát hành', so: String(thongKe.daPhatHanh), mau: 'text-slate-700' },
          { nhan: 'Đã gửi NCC', so: String(thongKe.daGui), mau: 'text-indigo-600' },
          { nhan: 'Chờ hợp đồng · chờ thanh toán', so: `${thongKe.choHD} · ${thongKe.choTT}`, mau: 'text-amber-600' },
          { nhan: 'Chờ kho nhận hàng', so: String(thongKe.choKho), mau: 'text-violet-600' },
          { nhan: 'Đã nhận hàng', so: String(thongKe.daNhan), mau: 'text-sky-600' },
          { nhan: 'Tổng giá trị', so: `${tien(thongKe.tongGiaTri)} đ`, mau: 'text-emerald-600' },
        ].map(x => (
          <div key={x.nhan} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{x.nhan}</div>
            <div className={`text-xl font-black mt-1 ${x.mau}`}>{x.so}</div>
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder="Tìm theo số đơn, dự án hoặc nhà cung cấp…" className={`${inputCls} pl-9`} />
        </div>
        <select value={locNCC} onChange={e => setLocNCC(e.target.value)} className={`${inputCls} sm:w-52`}>
          <option value="">Tất cả nhà cung cấp</option>
          {dsNCC.map(m => <option key={m} value={m}>{ds.find(x => x.supplierCode === m)?.supplierName || m}</option>)}
        </select>
        <select value={locTrangThai} onChange={e => setLocTrangThai(e.target.value)} className={`${inputCls} sm:w-44`}>
          <option value="">Tất cả trạng thái</option>
          {Object.entries(NHAN).map(([k, v]) => <option key={k} value={k}>{v.text}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : dsLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Truck size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {ds.length === 0 ? 'Chưa có đơn đặt hàng nào' : 'Không tìm thấy'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {ds.length === 0
                ? 'Phát hành đơn ở Đề Nghị Mua Hàng để hệ thống tách đơn theo từng nhà cung cấp.'
                : 'Thử đổi từ khoá hoặc bỏ bộ lọc.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dsLoc.map(d => {
              const n = trangThaiPO(d, hopDongs, dntt);
              const mo = moRong === d.id;
              return (
                <div key={d.id} className="p-4">
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <button onClick={() => setMoRong(mo ? null : d.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-slate-800">{d.soPO}</span>
                        <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{d.projectCode}</span>
                        <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${n.cls}`}>{n.text}</span>
                        {n.phu && <span className="text-[10px] text-slate-500">{n.phu}</span>}
                      </div>
                      <div className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
                        <Building2 size={12} className="text-slate-400" />
                        <span className="font-bold">{d.supplierName}</span>
                        <span className="text-slate-400">·</span>
                        <span>{(d.items || []).length} mã</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-black text-slate-800">{tien(d.tongTien)} đ</span>
                        {d.ngayGiaoDuKien && <><span className="text-slate-400">·</span><span className={giaoTreHon(d.ngayGiaoDuKien, d.ngayCanGiao) ? 'text-rose-600 font-bold' : ''}>giao dự kiến {ngayVN(d.ngayGiaoDuKien)}</span></>}
                      </div>
                      {d.ngayCanGiao && d.status !== 'received' && (
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <NhanCanGiao ngay={d.ngayCanGiao} />
                          {giaoTreHon(d.ngayGiaoDuKien, d.ngayCanGiao) && <span className="text-[10px] font-bold text-rose-600">NCC hẹn giao trễ hơn ngày cần</span>}
                        </div>
                      )}
                      <div className="text-[10px] mt-0.5 flex items-center gap-1.5 flex-wrap">
                        {d.nguonDNMH && <span className="text-slate-400">Từ {d.nguonDNMH}</span>}
                        <span className={`font-black uppercase tracking-widest px-1.5 py-0.5 rounded-lg ${d.dnmhDuyetBoi
                          ? 'text-emerald-700 bg-emerald-100' : 'text-amber-700 bg-amber-100'}`}>
                          {d.dnmhDuyetBoi ? 'ĐNMH đã duyệt' : 'ĐNMH chưa duyệt'}
                        </span>
                        {(d.status === 'confirmed' || d.status === 'received') && hdCua(d) && (
                          <span className="font-black px-1.5 py-0.5 rounded-lg inline-flex items-center gap-1 text-indigo-700 bg-indigo-100">
                            <FileSignature size={10} /> HĐ {hdCua(d)!.soHD}{hdCua(d)!.phamVi === 'nguyen_tac' ? ' (nguyên tắc)' : ''}
                          </span>
                        )}
                        {hdNguyenTacCuaPO(d, hopDongs) && (
                          <span className={`font-black px-1.5 py-0.5 rounded-lg ${daDuyetHaiBen(d) ? 'text-emerald-700 bg-emerald-100' : 'text-rose-700 bg-rose-100'}`}>
                            {daDuyetHaiBen(d) ? `✓ ${(d as any).duyet2Ben?.loai === 'bao_gia' ? 'Báo giá' : 'PO'} đã duyệt 2 bên` : 'Chờ duyệt PO/báo giá 2 bên'}
                          </span>
                        )}
                        {(d as any).khoNhanBoi && (
                          <span className={`font-black px-1.5 py-0.5 rounded-lg ${(d as any).nhanThieu ? 'text-amber-700 bg-amber-100' : 'text-emerald-700 bg-emerald-100'}`}>
                            Kho nhận: {(d as any).khoNhanBoi} · {(d as any).khoNhanLuc}{(d as any).nhanThieu ? ' · nhận thiếu' : ''}
                            {(d as any).phieuNhapKho ? ` · ${(d as any).phieuNhapKho}` : ''}
                            {((d as any).chungTuNhan?.length || 0) > 0 && <span className="ml-1 inline-flex items-center gap-0.5"><Paperclip size={10} />{(d as any).chungTuNhan.length}</span>}
                          </span>
                        )}
                      </div>
                    </button>

                    {(canEdit || ghiNCC || duyetBenMua || duocGuiNCC) && (
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button onClick={() => xuatExcel(d)}
                          className="flex items-center gap-1.5 px-3 py-2 border border-emerald-600 text-emerald-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-100 cursor-pointer">
                          <Download size={14} /> Excel
                        </button>
                        {duocGuiNCC && d.status === 'issued' && <button onClick={() => guiNCC(d)} disabled={!d.dnmhDuyetBoi} data-xac-nhan-gui={d.soPO}
                          title={d.dnmhDuyetBoi ? 'Xác nhận đã gửi đơn cho nhà cung cấp' : 'ĐNMH chưa được duyệt'}
                          className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed">
                          <Send size={14} /> Xác nhận đã gửi NCC
                        </button>}
                        {(duyetBenMua || ghiNCC) && ['sent', 'confirmed', 'received'].includes(d.status) && hdNguyenTacCuaPO(d, hopDongs) && (
                          <button onClick={() => setDuyet2(d)}
                            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight cursor-pointer ${daDuyetHaiBen(d) ? 'border border-emerald-600 text-emerald-700 hover:bg-emerald-100' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}>
                            <FileSignature size={14} /> {daDuyetHaiBen(d) ? 'Xem duyệt 2 bên' : 'Duyệt 2 bên'}
                          </button>
                        )}
                        {canEdit && d.status === 'sent' && !hdNguyenTacCuaPO(d, hopDongs) && (
                          <button onClick={() => doiTrangThai(d, 'confirmed', 'NCC đã xác nhận')}
                            className="flex items-center gap-1.5 px-3 py-2 border border-amber-500 text-amber-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-amber-100 cursor-pointer">
                            <CheckCircle2 size={14} /> Xác nhận
                          </button>
                        )}
                        {roles.includes('admin') && d.status !== 'received' && (
                          <button onClick={() => xoaPO(d)} title="Xoá đơn đặt hàng"
                            className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition-colors cursor-pointer">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {mo && (
                    <div className="mt-3 overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse min-w-[820px]">
                        <thead className="bg-slate-100 border-b border-slate-200">
                          <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                            <th className="px-3 py-2 w-24">Mã vật tư</th>
                            <th className="px-3 py-2">Tên vật tư</th>
                            <ThThuongHieu className="px-3 py-2 w-28" />
                            <th className="px-3 py-2 w-14 text-center">ĐVT</th>
                            <th className="px-3 py-2 w-20 text-right">Số lượng</th>
                            <th className="px-3 py-2 w-28 text-right">Đơn giá</th>
                            <th className="px-3 py-2 w-28 text-right">Thành tiền</th>
                            <th className="px-3 py-2 w-36">Mã ĐNVT</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(d.items || []).map(i => (
                            <tr key={i.materialCode} className="border-b border-slate-200 last:border-0">
                              <td className="px-3 py-2 text-[11px] font-black text-slate-700">{maVatTuHienThi(i.materialCode)}</td>
                              <td className="px-3 py-2 text-xs text-slate-600">{i.materialName}
                                {(i as any).moTaYC && <div className="text-[10px] text-slate-500 mt-0.5 whitespace-pre-line">{(i as any).moTaYC}</div>}
                                <DsTepXem ds={(i as any).tepDinhKem} nho className="mt-1" />
                              </td>
                              <TdThuongHieu dong={i} className="px-3 py-2 text-[11px] text-slate-600" />
                              <td className="px-3 py-2 text-[11px] text-center text-slate-500">{i.unit}</td>
                              <td className="px-3 py-2 text-xs text-right font-bold text-slate-700">{i.quantity}</td>
                              <td className="px-3 py-2 text-xs text-right text-slate-700">{tien(i.donGia)} đ</td>
                              <td className="px-3 py-2 text-xs text-right font-bold text-slate-800">{tien(i.thanhTien)} đ</td>
                              <td className="px-3 py-2 text-[11px] text-indigo-700 font-bold">{i.soPhieuDN || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          {((d as any).chiPhiKhac || []).map((c: any) => (
                            <tr key={c.id} className="border-t border-slate-200">
                              <td colSpan={7} className="px-3 py-1.5 text-[11px] text-slate-600 text-right">{`Chi phí khác: ${c.noiDung}${c.donViTinh ? ` · ${c.soLuong || 1} ${c.donViTinh}` : ''} · VAT ${c.vat || 0}%`}</td>
                              <td className="px-3 py-1.5 text-xs text-right font-bold text-slate-700">{tien(c.soTien)} đ</td>
                              <td />
                            </tr>
                          ))}
                          {(() => {
                            const gt = giaTriPO(d);
                            return (
                              <>
                                <tr className="bg-slate-100 border-t border-slate-200">
                                  <td colSpan={7} className="px-3 py-1.5 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                                    {`Tiền hàng · chi phí khác · VAT${(d as any).vat != null ? ` ${(d as any).vat}%` : ''}`}
                                  </td>
                                  <td className="px-3 py-1.5 text-xs text-right font-bold text-slate-700 whitespace-nowrap">{tien(gt.tienHang)} · {tien(gt.tienChiPhi)} · {tien(gt.tienVAT)}</td>
                                  <td />
                                </tr>
                                <tr className="bg-indigo-100 border-t border-indigo-200">
                                  <td colSpan={7} className="px-3 py-2 text-[10px] font-black text-indigo-800 uppercase tracking-widest text-right">
                                    Tổng thanh toán (gồm VAT)
                                  </td>
                                  <td className="px-3 py-2 text-sm text-right font-black text-indigo-800">{tien(d.tongTien)} đ</td>
                                  <td />
                                </tr>
                              </>
                            );
                          })()}
                        </tfoot>
                      </table>
                    </div>
                  )}
                  {mo && ((d as any).fileBaoGia || []).length > 0 && (
                    <div className="mt-3 flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">File báo giá</span>
                      <DsTepXem ds={(d as any).fileBaoGia} />
                    </div>
                  )}
                  {mo && (d as any).phieuNhapKho && ((d as any).chungTuNhan?.length || 0) > 0 && (
                    <XemChungTu maPhieu={(d as any).phieuNhapKho} className="mt-3 p-3 rounded-lg border border-slate-200 bg-slate-100" />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default SupplierOrderScreen;
