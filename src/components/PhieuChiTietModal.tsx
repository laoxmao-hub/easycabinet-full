/**
 * XEM PHIẾU CHỈ ĐỌC — mở từ "Công việc của tôi" khi bấm vào một việc hệ thống.
 *
 * Mỗi loại phiếu hiển thị đúng nội dung phiếu thật (đầu phiếu, các dòng, tổng tiền,
 * người lập / người duyệt, trạng thái) nhưng KHÔNG có ô nhập, không lưu, không xoá.
 */
import { doc, onSnapshot } from 'firebase/firestore';
import { CalendarClock, FileText, Loader2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { db } from '../lib/firebase';
import MaVatTuCopy from './MaVatTuCopy';
import { LOAI_NGHI, NHAN_DNTB } from '../lib/hcns';
import { NHAN_TT_CT } from '../lib/congTac';
import { nhanTrangThaiDN, TEN_LOAI_DN as TEN_LOAI_DN_CN } from '../lib/deNghiCaNhan';
import { GIAO_TU, NHAN_GNCT } from '../lib/giaoNhanCongTruong';
import { TEN_LOAI_DN as TEN_LOAI_DN_CT } from './FormDNVTTheoWBS';
import { chuTP, TEN_LOAI_TP, trangThaiTP } from './DeNghiThauPhu';
import { NHAN_BAO_LANH } from '../lib/hopDong';
import { ngayVN } from '../lib/ngayCanGiao';

export interface PhieuRef {
  collection:
    | 'supplyRequests' | 'purchaseRequests' | 'purchaseOrders' | 'paymentRequests'
    | 'subcontractRequests' | 'siteDeliveries' | 'export_proposals'
    | 'hrLeave' | 'hrEquipmentRequests' | 'hrBusinessTrips' | 'personalRequests' | 'hrPayroll'
    | 'qualityRecords' | 'contracts' | 'salesProjects';
  id: string;
}

const tien = (n: any) => (Number(n) || 0).toLocaleString('vi-VN');
const so = (n: any) => { const v = Number(n) || 0; return Math.round(v * 1000) / 1000; };
const ngay = (d: any): string => {
  if (!d) return '—';
  if (typeof d === 'string') {
    if (/^\d{4}-\d{2}-\d{2}/.test(d)) return ngayVN(d.slice(0, 10));
    return d;
  }
  if (typeof d?.toDate === 'function') {
    const t = d.toDate(); return `${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')}/${t.getFullYear()}`;
  }
  return String(d);
};
const luc = (d: any): string => {
  if (!d) return '';
  if (typeof d === 'string') return d;
  if (typeof d?.toDate === 'function') return d.toDate().toLocaleString('vi-VN');
  return String(d);
};

type Nhan = [string, string];
const TT_DNCC: Record<string, Nhan> = {
  pending: ['Chờ duyệt', 'bg-amber-100 text-amber-700'],
  cho_qlda: ['Chờ Trưởng BP duyệt', 'bg-amber-100 text-amber-700'],
  cho_ceo: ['Chờ CEO duyệt', 'bg-orange-100 text-orange-700'],
  cho_xuat_kho: ['Chờ kho xuất', 'bg-teal-100 text-teal-700'],
  approved: ['Đã duyệt', 'bg-emerald-100 text-emerald-700'],
  rejected: ['Từ chối', 'bg-rose-100 text-rose-700'],
};
const TT_DNMH: Record<string, Nhan> = {
  pending: ['Chờ báo giá / duyệt', 'bg-amber-100 text-amber-700'],
  approved: ['Đã duyệt', 'bg-emerald-100 text-emerald-700'],
  ordered: ['Đã phát hành đơn', 'bg-indigo-100 text-indigo-700'],
  received: ['Đã về kho', 'bg-emerald-100 text-emerald-700'],
  rejected: ['Từ chối', 'bg-rose-100 text-rose-700'],
};
const TT_PO: Record<string, Nhan> = {
  issued: ['Đã phát hành', 'bg-slate-200 text-slate-700'],
  sent: ['Đã gửi NCC', 'bg-indigo-100 text-indigo-700'],
  confirmed: ['NCC đã xác nhận', 'bg-amber-100 text-amber-700'],
  received: ['Kho đã nhận hàng', 'bg-emerald-100 text-emerald-700'],
};
const TT_DNTT: Record<string, Nhan> = {
  draft: ['Chờ kiểm soát ngân sách', 'bg-slate-200 text-slate-700'],
  ns_ok: ['Chờ CEO duyệt', 'bg-amber-100 text-amber-700'],
  cho_qlda: ['Chờ Trưởng BP duyệt', 'bg-amber-100 text-amber-700'],
  cho_ceo: ['Chờ CEO duyệt', 'bg-orange-100 text-orange-700'],
  ceo_ok: ['Chờ lên kế hoạch chi', 'bg-indigo-100 text-indigo-700'],
  scheduled: ['Đã lên kế hoạch chi', 'bg-sky-100 text-sky-700'],
  paid: ['Đã thanh toán', 'bg-emerald-100 text-emerald-700'],
  rejected: ['Bị từ chối', 'bg-rose-100 text-rose-700'],
};
const LOAI_TT: Record<string, string> = { tam_ung: 'Tạm ứng', con_lai: 'Thanh toán phần còn lại', toan_bo: 'Thanh toán toàn bộ', dot: 'Thanh toán đợt' };
const TT_HD: Record<string, Nhan> = {
  nhap: ['Bản nháp', 'bg-slate-200 text-slate-700'],
  hieu_luc: ['Hiệu lực', 'bg-emerald-100 text-emerald-700'],
  thanh_ly: ['Đã thanh lý', 'bg-slate-200 text-slate-600'],
  huy: ['Đã huỷ', 'bg-rose-100 text-rose-700'],
};

const Khoi: React.FC<{ nhan: string; children: React.ReactNode; className?: string }> = ({ nhan, children, className = '' }) => (
  <div>
    <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">{nhan}</div>
    <div className={`text-sm text-slate-800 font-bold break-words whitespace-pre-wrap ${className}`}>{children}</div>
  </div>
);

const Bang: React.FC<{ dau: React.ReactNode; children: React.ReactNode; rong?: string }> = ({ dau, children, rong }) => (
  <div className="overflow-x-auto border border-slate-200 rounded-lg">
    <table className="w-full text-left border-collapse min-w-[640px]">
      <thead className="bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-500 uppercase tracking-widest">
        <tr>{dau}</tr>
      </thead>
      <tbody className="text-xs">{children}</tbody>
    </table>
    {rong && <div className="px-3 py-4 text-center text-xs text-slate-500">{rong}</div>}
  </div>
);

const Nhan_ = ({ n }: { n?: Nhan }) => n ? (
  <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${n[1]}`}>{n[0]}</span>
) : null;

/** Đầu phiếu: số phiếu, loại phiếu, trạng thái */
function dauPhieu(c: string, d: any): { so: string; loai: string; tt?: Nhan } {
  switch (c) {
    case 'supplyRequests':
      return { so: d.soPhieu || '—', loai: d.loaiDN ? (TEN_LOAI_DN_CT[d.loaiDN as keyof typeof TEN_LOAI_DN_CT] || 'ĐNVT công trường') : 'Đề nghị cung ứng vật tư', tt: TT_DNCC[d.status] };
    case 'purchaseRequests':
      return {
        so: d.soPhieu || '—',
        loai: d.phamVi === 'xuong_gcn' ? (d.loaiPhieu === 'vat_tu' ? 'Đề nghị vật tư xưởng' : 'Phiếu gia công ngoài') : 'Đề nghị mua hàng',
        tt: d.duyetBoi && ['ordered', 'received'].includes(d.status) ? ['Đã duyệt', 'bg-emerald-100 text-emerald-700'] : TT_DNMH[d.status],
      };
    case 'purchaseOrders': return { so: d.soPO || '—', loai: d.phamVi === 'xuong_gcn' ? 'Đơn gia công ngoài' : 'Đơn đặt hàng NCC', tt: TT_PO[d.status] };
    case 'paymentRequests': return { so: d.soPhieu || '—', loai: `Đề nghị thanh toán${d.loaiTT ? ` · ${LOAI_TT[d.loaiTT] || d.loaiTT}` : ''}`, tt: TT_DNTT[d.status] };
    case 'subcontractRequests': return { so: d.soPhieu || '—', loai: chuTP(d.loai).tieuDe, tt: (() => { const t = trangThaiTP({ ...d, items: d.items || [], nhaThau: d.nhaThau || [] } as any); return [t.text, t.cls] as Nhan; })() };
    case 'siteDeliveries': return { so: d.soPhieu || '—', loai: 'Phiếu giao nhận hàng công trường', tt: NHAN_GNCT[d.trangThai as keyof typeof NHAN_GNCT] };
    case 'export_proposals': return { so: d.soPhieu || d.issueCode || '—', loai: 'Phiếu yêu cầu xuất kho', tt: d.status === 'pending' ? ['Chờ duyệt', 'bg-amber-100 text-amber-700'] : d.status === 'cho_xuat' ? ['Chờ kho xuất', 'bg-indigo-100 text-indigo-700'] : d.status === 'done' || d.status === 'approved' ? ['Đã xuất kho', 'bg-emerald-100 text-emerald-700'] : [String(d.status || '—'), 'bg-slate-200 text-slate-700'] };
    case 'hrLeave': return { so: 'Đơn xin nghỉ phép', loai: LOAI_NGHI[d.loai as keyof typeof LOAI_NGHI]?.text || 'Nghỉ phép', tt: d.trangThai === 'da_duyet' ? ['Đã duyệt', 'bg-emerald-100 text-emerald-700'] : d.trangThai === 'tu_choi' ? ['Từ chối', 'bg-rose-100 text-rose-700'] : ['Chờ duyệt', 'bg-amber-100 text-amber-700'] };
    case 'hrEquipmentRequests': return { so: d.so || 'Đề nghị cấp thiết bị', loai: 'Đề nghị cấp thiết bị', tt: NHAN_DNTB[d.trangThai as keyof typeof NHAN_DNTB] };
    case 'hrBusinessTrips': return { so: d.soPhieu || '—', loai: 'Phiếu đề nghị công tác', tt: NHAN_TT_CT[d.trangThai as keyof typeof NHAN_TT_CT] };
    case 'personalRequests': return { so: d.soPhieu || '—', loai: TEN_LOAI_DN_CN[d.loai as keyof typeof TEN_LOAI_DN_CN] || 'Đề nghị cá nhân', tt: nhanTrangThaiDN(d as any) };
    case 'hrPayroll': return { so: `Bảng lương tháng ${String(d.thang || '').slice(5)}/${String(d.thang || '').slice(0, 4)}`, loai: 'Bảng lương', tt: d.trangThai === 'cho_duyet' ? ['Chờ duyệt', 'bg-amber-100 text-amber-700'] : d.trangThai === 'da_duyet' ? ['Đã duyệt', 'bg-emerald-100 text-emerald-700'] : [String(d.trangThai || '—'), 'bg-slate-200 text-slate-700'] };
    case 'qualityRecords': {
      const nhanLoai: Record<string, string> = { ncr: 'Phiếu NCR · khắc phục', mau: 'Hồ sơ chất lượng · mẫu', shop: 'Hồ sơ chất lượng · shop drawing', nghiem_thu: 'Phiếu nghiệm thu' };
      return { so: d.soPhieu || '—', loai: nhanLoai[d.loai] || 'Hồ sơ chất lượng', tt: undefined };
    }
    case 'contracts': return { so: d.soHD || '—', loai: d.loai === 'khach' ? 'Hợp đồng khách hàng' : 'Hợp đồng nhà cung cấp', tt: TT_HD[d.trangThai] };
    case 'salesProjects': return { so: d.maKD || '—', loai: 'Dự án kinh doanh', tt: d.trangThai === 'cho_qlda' ? ['Chờ QLDA tạo dự án', 'bg-amber-100 text-amber-700'] : ['Đã tạo dự án', 'bg-emerald-100 text-emerald-700'] };
    default: return { so: '—', loai: 'Phiếu' };
  }
}

function ThanPhiếu({ c, d }: { c: PhieuRef['collection']; d: any }) {
  const items: any[] = d.items || [];
  switch (c) {
    case 'supplyRequests': {
      const coGia = items.some((i: any) => Number(i.donGia) > 0 || i.nccTen);
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Người lập">{d.createdByName || '—'}</Khoi>
            <Khoi nhan="Ngày cần giao">{d.ngayCanGiao ? ngay(d.ngayCanGiao) : '—'}</Khoi>
            <Khoi nhan="Người duyệt">{d.approvedByName || d.ceoBoi || d.qldaBoi || '—'}</Khoi>
          </div>
          {d.loaiDN && <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Trưởng BP dự án duyệt">{d.qldaBoi || '—'}</Khoi>
            <Khoi nhan="CEO duyệt">{d.ceoBoi || '—'}</Khoi>
            {d.tongTien ? <Khoi nhan="Tổng tiền">{tien(d.tongTien)} đ</Khoi> : null}
            {(d.soDNTT || []).length > 0 ? <Khoi nhan="ĐNTT">{d.soDNTT.join(', ')}</Khoi> : null}
          </div>}
          {items.length === 0 ? (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-500 text-center">Phiếu không có dòng vật tư.</div>
          ) : (
            <Bang dau={<>
              <th className="px-3 py-2">Mã vật tư</th>
              <th className="px-3 py-2">Tên vật tư</th>
              <th className="px-3 py-2 w-20">ĐVT</th>
              <th className="px-3 py-2 text-right w-24">Số lượng</th>
              <th className="px-3 py-2 text-right w-24">Cấp từ kho</th>
              <th className="px-3 py-2 text-right w-24">Phải mua</th>
              {coGia && <th className="px-3 py-2 w-40">NCC</th>}
              {coGia && <th className="px-3 py-2 text-right w-28">Đơn giá</th>}
              {coGia && <th className="px-3 py-2 text-right w-32">Thành tiền</th>}
            </>}>
              {items.map((i, k) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 font-black text-slate-700">{i.materialCode || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">
                    {i.materialName}
                    {i.brand && <span className="ml-1 text-[10px] font-bold text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-lg">{i.brand}</span>}
                    {i.quyCach && <div className="text-[11px] text-slate-500">{i.quyCach}</div>}
                    {i.ghiChu && <div className="text-[11px] text-slate-500">{i.ghiChu}</div>}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{i.unit || '—'}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{so(i.nhuCau ?? i.quantity ?? i.slDat) || '—'}</td>
                  <td className="px-3 py-2 text-right text-emerald-700 font-bold">{so(i.capTuKho) || '—'}</td>
                  <td className="px-3 py-2 text-right text-amber-700 font-bold">{so(i.phaiMua) || '—'}</td>
                  {coGia && <td className="px-3 py-2 text-slate-600">{i.nccTen || '—'}</td>}
                  {coGia && <td className="px-3 py-2 text-right text-slate-700">{Number(i.donGia) > 0 ? tien(i.donGia) : '—'}</td>}
                  {coGia && <td className="px-3 py-2 text-right font-black text-slate-800">{Number(i.thanhTien) > 0 ? `${tien(i.thanhTien)} đ` : '—'}</td>}
                </tr>
              ))}
            </Bang>
          )}
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'purchaseRequests': {
      const tong = items.reduce((a, i: any) => {
        const gia = i.donGia || (i.baoGia || []).find((b: any) => b.maNCC === i.chonNCC || b.supplierCode === i.chonNCC)?.donGia || 0;
        return a + (Number(i.thanhTien) || Number(i.quantity || 0) * Number(gia) || 0);
      }, 0);
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Người lập">{d.createdByName || '—'}</Khoi>
            <Khoi nhan="Ngày giao dự kiến">{d.ngayGiaoDuKien ? ngay(d.ngayGiaoDuKien) : '—'}</Khoi>
            <Khoi nhan="Người duyệt">{d.duyetBoi || '—'}</Khoi>
          </div>
          {d.nguonPhieu && <Khoi nhan="Gom từ phiếu">{d.nguonPhieu}</Khoi>}
          {items.length === 0 ? (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-500 text-center">Phiếu không có dòng vật tư.</div>
          ) : (
            <Bang dau={<>
              <th className="px-3 py-2">Mã vật tư</th>
              <th className="px-3 py-2">Tên vật tư</th>
              <th className="px-3 py-2 w-20">ĐVT</th>
              <th className="px-3 py-2 text-right w-20">SL</th>
              <th className="px-3 py-2 text-right w-28">Đơn giá</th>
              <th className="px-3 py-2 text-right w-32">Thành tiền</th>
              <th className="px-3 py-2 w-36">NCC chọn</th>
              <th className="px-3 py-2 w-28">Mã ĐNVT</th>
            </>}>
              {items.map((i, k) => {
                const gia = Number(i.donGia) || Number((i.baoGia || []).find((b: any) => b.maNCC === i.chonNCC || b.supplierCode === i.chonNCC)?.donGia) || 0;
                const tt = Number(i.thanhTien) || Number(i.quantity || 0) * gia;
                return (
                  <tr key={k} className="border-b border-slate-200 last:border-0">
                    <td className="px-3 py-2 font-black text-slate-700">{i.materialCode || '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{i.materialName}
                      {i.brand && <span className="ml-1 text-[10px] font-bold text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-lg">{i.brand}</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{i.unit || '—'}</td>
                    <td className="px-3 py-2 text-right font-bold text-slate-800">{so(i.quantity) || '—'}</td>
                    <td className="px-3 py-2 text-right text-slate-700">{gia > 0 ? tien(gia) : '—'}</td>
                    <td className="px-3 py-2 text-right font-black text-slate-800">{tt > 0 ? `${tien(tt)} đ` : '—'}</td>
                    <td className="px-3 py-2 text-slate-600">{i.chonNCC || '—'}</td>
                    <td className="px-3 py-2 text-slate-500">{i.soPhieuDN || '—'}</td>
                  </tr>
                );
              })}
            </Bang>
          )}
          {tong > 0 && <div className="flex justify-end text-sm font-black text-slate-900">Tổng: {tien(tong)} đ</div>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'purchaseOrders': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Nhà cung cấp">{d.supplierName || d.supplierCode || '—'}</Khoi>
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Người lập">{d.createdByName || '—'}</Khoi>
            <Khoi nhan="Ngày giao dự kiến">{d.ngayGiaoDuKien ? ngay(d.ngayGiaoDuKien) : (d.ngayCanGiao ? ngay(d.ngayCanGiao) : '—')}</Khoi>
          </div>
          {d.nguonDNMH && <Khoi nhan="Theo ĐNMH">{d.nguonDNMH}</Khoi>}
          {items.length === 0 ? (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-500 text-center">Đơn không có dòng hàng.</div>
          ) : (
            <Bang dau={<>
              <th className="px-3 py-2">Mã vật tư</th>
              <th className="px-3 py-2">Tên vật tư</th>
              <th className="px-3 py-2 w-20">ĐVT</th>
              <th className="px-3 py-2 text-right w-24">Số lượng</th>
              <th className="px-3 py-2 text-right w-28">Đơn giá</th>
              <th className="px-3 py-2 text-right w-32">Thành tiền</th>
            </>}>
              {items.map((i, k) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 font-black text-slate-700">{i.materialCode || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{i.materialName}
                    {i.brand && <span className="ml-1 text-[10px] font-bold text-violet-700 bg-violet-100 px-1.5 py-0.5 rounded-lg">{i.brand}</span>}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{i.unit || '—'}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{so(i.quantity)}</td>
                  <td className="px-3 py-2 text-right text-slate-700">{tien(i.donGia)}</td>
                  <td className="px-3 py-2 text-right font-black text-slate-800">{tien(i.thanhTien || Number(i.quantity || 0) * Number(i.donGia || 0))} đ</td>
                </tr>
              ))}
            </Bang>
          )}
          <div className="flex justify-end text-sm font-black text-slate-900">Tổng tiền: {tien(d.tongTien || items.reduce((a, i: any) => a + (Number(i.thanhTien) || Number(i.quantity || 0) * Number(i.donGia || 0)), 0))} đ</div>
        </>
      );
    }
    case 'paymentRequests': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Số tiền đề nghị">{tien(d.soTien)} đ</Khoi>
            <Khoi nhan="Đơn vị thụ hưởng">{d.supplierName || '—'}</Khoi>
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Người lập">{d.createdByName || '—'}</Khoi>
            {d.soPO && <Khoi nhan="Đơn đặt hàng">{d.soPO}</Khoi>}
            {Number(d.tongPO) > 0 && <Khoi nhan="Giá trị đơn">{tien(d.tongPO)} đ</Khoi>}
            {d.soGK && <Khoi nhan="Phiếu giao khoán">{d.soGK}</Khoi>}
            {d.soDNVT && <Khoi nhan="ĐNVT">{d.soDNVT}</Khoi>}
            <Khoi nhan="Trưởng BP duyệt">{d.nsBoi && d.status !== 'draft' && !d.poId ? (d.nsBoi || '—') : (d.qldaBoi || '—')}</Khoi>
            <Khoi nhan="CEO duyệt">{d.ceoBoi || '—'}</Khoi>
            <Khoi nhan="Kế hoạch chi">{d.ngayKeHoach ? ngay(d.ngayKeHoach) : '—'}</Khoi>
            <Khoi nhan="Ngày thanh toán">{d.ngayThanhToan ? ngay(d.ngayThanhToan) : '—'}</Khoi>
          </div>
          {d.hanThanhToan && <Khoi nhan="Hạn thanh toán">{ngay(d.hanThanhToan)}</Khoi>}
          {(d.dong || []).length > 0 && (
            <Bang dau={<>
              <th className="px-3 py-2">Tên vật tư</th>
              <th className="px-3 py-2 text-right w-24">SL</th>
              <th className="px-3 py-2 text-right w-28">Đơn giá</th>
              <th className="px-3 py-2 text-right w-32">Thành tiền</th>
            </>}>
              {(d.dong || []).map((r: any, k: number) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 text-slate-700"><b>{r.materialName}</b><div className="text-[11px] text-slate-500"><MaVatTuCopy ma={r.materialCode} iconSize={10} />{r.quyCach ? ` · ${r.quyCach}` : ''}</div></td>
                  <td className="px-3 py-2 text-right text-slate-600">{so(r.soLuong)} {r.unit}</td>
                  <td className="px-3 py-2 text-right text-slate-600">{tien(r.donGia)}</td>
                  <td className="px-3 py-2 text-right font-black text-slate-800">{tien(r.thanhTien)} đ</td>
                </tr>
              ))}
            </Bang>
          )}
          {d.nhanTien?.stk && <div className="p-3 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-700">Nhận tiền: <b>{d.nhanTien.stk}</b>{d.nhanTien.nganHang ? ` · ${d.nhanTien.nganHang}` : ''}{d.nhanTien.chuTK ? ` · ${d.nhanTien.chuTK}` : ''}</div>}
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'subcontractRequests': {
      const tong = items.reduce((a, i: any) => a + (Number(i.donGia) || 0) * (Number(i.quantity) || 0), 0);
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Người lập">{d.createdByName || '—'}</Khoi>
            <Khoi nhan="Hạn cần">{d.hanCan ? ngay(d.hanCan) : '—'}</Khoi>
            <Khoi nhan="Loại">{TEN_LOAI_TP[d.loai as keyof typeof TEN_LOAI_TP] || '—'}</Khoi>
          </div>
          {d.yeuCau && <Khoi nhan="Yêu cầu">{d.yeuCau}</Khoi>}
          {items.length === 0 ? (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-500 text-center">Phiếu không có đầu mục.</div>
          ) : (
            <Bang dau={<>
              <th className="px-3 py-2 w-28">Mã BOQ</th>
              <th className="px-3 py-2">Hạng mục</th>
              <th className="px-3 py-2 w-20">ĐVT</th>
              <th className="px-3 py-2 text-right w-24">Khối lượng</th>
              <th className="px-3 py-2 text-right w-28">Đơn giá</th>
              <th className="px-3 py-2 text-right w-32">Thành tiền</th>
              <th className="px-3 py-2 w-40">Đơn vị chọn</th>
            </>}>
              {items.map((i, k) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 font-black text-slate-700">{i.maBOQ || i.wbsCode || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{i.name || i.congViec || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{i.unit || '—'}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{so(i.quantity)}</td>
                  <td className="px-3 py-2 text-right text-slate-700">{Number(i.donGia) > 0 ? tien(i.donGia) : '—'}</td>
                  <td className="px-3 py-2 text-right font-black text-slate-800">{Number(i.donGia) > 0 ? `${tien(Number(i.donGia) * Number(i.quantity))} đ` : '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{i.chonNT || '—'}</td>
                </tr>
              ))}
            </Bang>
          )}
          {tong > 0 && <div className="flex justify-end text-sm font-black text-slate-900">Tổng: {tien(tong)} đ</div>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'siteDeliveries': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Ngày nhận">{ngay(d.ngay)}</Khoi>
            <Khoi nhan="Giao từ">{GIAO_TU[d.giaoTu as keyof typeof GIAO_TU] || '—'}</Khoi>
            <Khoi nhan="Người lập">{d.taoBoi || '—'}</Khoi>
            {d.nguoiGiao && <Khoi nhan="Người giao">{d.nguoiGiao}</Khoi>}
            {d.bienSo && <Khoi nhan="Biển số">{d.bienSo}</Khoi>}
          </div>
          <Bang dau={<>
            <th className="px-3 py-2">Hạng mục</th>
            <th className="px-3 py-2 text-right w-24">KL WBS</th>
            <th className="px-3 py-2 text-right w-24">Trước đó</th>
            <th className="px-3 py-2 text-right w-24">Nhận</th>
            <th className="px-3 py-2 w-28">Tình trạng</th>
          </>}>
            {(d.dong || []).map((x: any, k: number) => (
              <tr key={k} className={`border-b border-slate-200 last:border-0 ${x.ngoaiWbs ? 'bg-amber-100' : ''}`}>
                <td className="px-3 py-2 text-slate-700">
                  {x.ngoaiWbs ? <span className="text-[10px] font-black text-amber-700 uppercase mr-1">Ngoài WBS</span> : <span className="font-mono text-slate-500 mr-1">{x.wbsCode}</span>}
                  {x.name} <span className="text-slate-500">({x.unit})</span>
                  {x.lyDo && <div className="text-[11px] text-amber-800">Lý do: {x.lyDo}</div>}
                  {x.ghiChu && <div className="text-[11px] text-slate-500">{x.ghiChu}</div>}
                </td>
                <td className="px-3 py-2 text-right text-slate-600">{x.ngoaiWbs ? '—' : so(x.slWbs)}</td>
                <td className="px-3 py-2 text-right text-slate-600">{x.ngoaiWbs ? '—' : so(x.slTruoc)}</td>
                <td className={`px-3 py-2 text-right font-bold ${!x.ngoaiWbs && x.slTruoc + x.slNhan > x.slWbs ? 'text-rose-600' : 'text-slate-800'}`}>{so(x.slNhan)}</td>
                <td className="px-3 py-2">{x.tinhTrang === 'loi' ? <span className="text-rose-600 font-bold">Lỗi / hỏng</span> : <span className="text-emerald-700">Đạt</span>}</td>
              </tr>
            ))}
          </Bang>
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
          {(d.canDuyet || []).length > 0 && <div className="p-3 rounded-lg border border-amber-200 bg-amber-100 text-xs text-amber-800 font-bold">Cần duyệt vì: {(d.canDuyet || []).join('; ')}</div>}
          {d.duyetQLDA && <div className="text-xs text-emerald-700 font-bold">QLDA duyệt: {d.duyetQLDA.boi} · {d.duyetQLDA.luc}</div>}
          {d.duyetCEO && <div className="text-xs text-emerald-700 font-bold">CEO duyệt: {d.duyetCEO.boi} · {d.duyetCEO.luc}</div>}
          {d.tuChoi && <div className="text-xs text-rose-700 font-bold">Từ chối ({d.tuChoi.buoc === 'qlda' ? 'QLDA' : 'CEO'}): {d.tuChoi.boi} · {d.tuChoi.lyDo}</div>}
        </>
      );
    }
    case 'export_proposals': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Dự án">{d.projectCode || (d.projectCodes || []).join(', ') || '—'}</Khoi>
            <Khoi nhan="Người lập">{d.createdByName || d.requestedBy || '—'}</Khoi>
            <Khoi nhan="Bộ phận lập">{d.boPhanLapTen || '—'}</Khoi>
            <Khoi nhan="Giám đốc nhà máy duyệt">{d.gdDuyetBoi || '—'}</Khoi>
          </div>
          {items.length > 0 && (
            <Bang dau={<>
              <th className="px-3 py-2">Mã vật tư</th>
              <th className="px-3 py-2">Tên vật tư</th>
              <th className="px-3 py-2 w-20">ĐVT</th>
              <th className="px-3 py-2 text-right w-24">Số lượng</th>
            </>}>
              {items.map((i: any, k: number) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 font-black text-slate-700">{i.materialCode || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{i.materialName || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{i.unit || '—'}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{so(i.quantity ?? i.soLuong ?? i.nhuCau)}</td>
                </tr>
              ))}
            </Bang>
          )}
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
        </>
      );
    }
    case 'hrLeave': {
      const ln = LOAI_NGHI[d.loai as keyof typeof LOAI_NGHI];
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Người làm đơn">{d.hoTen || '—'}</Khoi>
            <Khoi nhan="Mã nhân viên">{d.maNV || '—'}</Khoi>
            <Khoi nhan="Phòng ban">{d.phongBan || '—'}</Khoi>
            <Khoi nhan="Loại nghỉ">{ln?.text || d.loai || '—'}</Khoi>
            <Khoi nhan="Từ ngày">{ngay(d.tuNgay)}</Khoi>
            <Khoi nhan="Đến ngày">{ngay(d.denNgay)}</Khoi>
            <Khoi nhan="Số ngày">{d.soNgay}{d.nuaNgay ? ' (nửa ngày)' : ''}</Khoi>
            <Khoi nhan="Người duyệt">{d.duyetBoi || d.quanLyTen || '—'}</Khoi>
          </div>
          <Khoi nhan="Lý do">{d.lyDo || '—'}</Khoi>
          {d.duyetBoi && <div className="text-xs text-emerald-700 font-bold">Duyệt bởi {d.duyetBoi} · {d.duyetLuc || ''}</div>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'hrEquipmentRequests': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Người đề nghị">{d.hoTen || '—'}</Khoi>
            <Khoi nhan="Phòng ban">{d.phongBan || '—'}</Khoi>
            <Khoi nhan="Loại thiết bị">{d.loai || '—'}</Khoi>
            <Khoi nhan="Tên thiết bị">{d.tenThietBi || '—'}</Khoi>
            <Khoi nhan="Số lượng">{d.soLuong || 1}</Khoi>
            <Khoi nhan="Cần trước">{d.canTruoc ? ngay(d.canTruoc) : '—'}</Khoi>
            <Khoi nhan="Người duyệt">{d.duyetBoi || '—'}</Khoi>
            <Khoi nhan="Ngày tạo">{luc(d.taoLuc) || '—'}</Khoi>
          </div>
          <Khoi nhan="Lý do">{d.lyDo || '—'}</Khoi>
          {(d.taiSan || []).length > 0 && <Khoi nhan="Tài sản đã cấp">{(d.taiSan || []).join(', ')}</Khoi>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'hrBusinessTrips': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Người đi">{d.hoTen || '—'}</Khoi>
            <Khoi nhan="Phòng ban">{d.phongBan || '—'}</Khoi>
            <Khoi nhan="Nơi đến">{d.noiDen || '—'}</Khoi>
            <Khoi nhan="Dự án">{d.projectCode || '—'}</Khoi>
            <Khoi nhan="Từ ngày">{ngay(d.tuNgay)}</Khoi>
            <Khoi nhan="Đến ngày">{ngay(d.denNgay)}</Khoi>
            <Khoi nhan="Số ngày">{d.soNgay}</Khoi>
            <Khoi nhan="Phương tiện">{d.phuongTien || '—'}</Khoi>
          </div>
          <Khoi nhan="Mục đích">{d.mucDich || '—'}</Khoi>
          {(d.duToan || []).length > 0 && (
            <Bang dau={<>
              <th className="px-3 py-2">Loại chi</th>
              <th className="px-3 py-2">Diễn giải</th>
              <th className="px-3 py-2 text-right w-32">Số tiền</th>
            </>}>
              {(d.duToan || []).map((x: any, k: number) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 text-slate-600">{x.loai}</td>
                  <td className="px-3 py-2 text-slate-700">{x.dienGiai}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{tien(x.soTien)} đ</td>
                </tr>
              ))}
            </Bang>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-100 border border-slate-200">
            <Khoi nhan="Tổng dự toán">{tien(d.tongDuToan)} đ</Khoi>
            <Khoi nhan="Tạm ứng">{tien(d.tamUng)} đ</Khoi>
            <Khoi nhan="Người duyệt">{d.duyetBoi || '—'}</Khoi>
          </div>
          {d.quyetToan && (
            <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-100 space-y-1 text-xs text-slate-700">
              <div className="font-black uppercase tracking-widest text-[10px] text-indigo-800">Quyết toán</div>
              {(d.quyetToan.thucChi || []).map((x: any, k: number) => (
                <div key={k} className="flex justify-between gap-3"><span>{x.loai}: {x.dienGiai}</span><b>{tien(x.soTien)} đ</b></div>
              ))}
              <div className="flex justify-between gap-3 border-t border-indigo-200 pt-1"><span>Tổng thực chi</span><b>{tien(d.quyetToan.tongThucChi)} đ</b></div>
              {d.quyetToan.ketQua && <div>Kết quả: {d.quyetToan.ketQua}</div>}
            </div>
          )}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">Lý do từ chối: {d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'personalRequests': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Người đề nghị">{d.nguoiTen || '—'}</Khoi>
            <Khoi nhan="Phòng ban">{d.phongBan || '—'}</Khoi>
            <Khoi nhan="Số tiền">{tien(d.soTien)} đ</Khoi>
            <Khoi nhan="Dự án">{d.projectCode || '—'}</Khoi>
            <Khoi nhan="Ngày cần">{d.ngayCan ? ngay(d.ngayCan) : '—'}</Khoi>
            <Khoi nhan="Hình thức nhận">{d.hinhThucNhan === 'TM' ? 'Tiền mặt' : d.hinhThucNhan === 'CK' ? 'Chuyển khoản' : '—'}</Khoi>
            <Khoi nhan="Người duyệt">{d.duyetBoi || '—'}</Khoi>
            {d.soTamUng && <Khoi nhan="Tạm ứng gốc">{d.soTamUng} · đã ứng {tien(d.daUng)} đ</Khoi>}
          </div>
          <Khoi nhan="Lý do">{d.lyDo || '—'}</Khoi>
          {(d.dong || []).length > 0 && (
            <Bang dau={<>
              <th className="px-3 py-2">Nội dung</th>
              <th className="px-3 py-2 w-32">Khoản mục</th>
              <th className="px-3 py-2 w-28">Dự án</th>
              <th className="px-3 py-2 text-right w-32">Số tiền</th>
            </>}>
              {(d.dong || []).map((x: any, k: number) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 text-slate-700">{x.noiDung}</td>
                  <td className="px-3 py-2 text-slate-600">{x.khoanMuc || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{x.projectCode || '—'}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{tien(x.soTien)} đ</td>
                </tr>
              ))}
            </Bang>
          )}
          {d.thuHuong && (d.thuHuong.soTaiKhoan || d.thuHuong.nganHang) && (
            <Khoi nhan="Thụ hưởng">{d.thuHuong.ten || d.nguoiTen} · {d.thuHuong.soTaiKhoan} · {d.thuHuong.nganHang}</Khoi>
          )}
          {d.duyetBoi && <div className="text-xs text-emerald-700 font-bold">Duyệt bởi {d.duyetBoi} · {d.duyetLuc || ''}</div>}
          {d.chi && <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-100 text-xs text-emerald-800">Phiếu chi <b>{d.chi.soPhieu}</b> · {ngay(d.chi.ngay)} · {d.chi.taiKhoan} · {d.chi.boi}</div>}
          {d.lyDoTuChoi && <div className="p-3 rounded-lg border border-rose-200 bg-rose-100 text-xs text-rose-800 font-bold">{d.lyDoTuChoi}</div>}
        </>
      );
    }
    case 'hrPayroll': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Tháng">{String(d.thang || '').slice(5)}/{String(d.thang || '').slice(0, 4)}</Khoi>
            <Khoi nhan="Người lập">{d.lapBoi || '—'}</Khoi>
            <Khoi nhan="Gửi lúc">{d.guiLuc || '—'}</Khoi>
            <Khoi nhan="Người duyệt">{d.duyetBoi || '—'}</Khoi>
          </div>
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-600">
            Bảng lương chi tiết từng nhân viên xem ở màn Nhân sự › Bảng lương.
          </div>
        </>
      );
    }
    case 'qualityRecords': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Dự án">{d.projectCode || '—'}</Khoi>
            <Khoi nhan="Loại hồ sơ">{d.loai === 'ncr' ? 'NCR' : d.loai === 'mau' ? 'Mẫu' : d.loai === 'shop' ? 'Shop drawing' : d.loai === 'nghiem_thu' ? 'Nghiệm thu' : (d.loai || '—')}</Khoi>
            {d.tenMau && <Khoi nhan="Tên mẫu">{d.tenMau}</Khoi>}
            {d.doiTuong && <Khoi nhan="Đối tượng">{d.doiTuong}</Khoi>}
            {d.maBanVe && <Khoi nhan="Mã bản vẽ">{d.maBanVe}</Khoi>}
            {d.lan && <Khoi nhan="Lần nộp">{d.lan}</Khoi>}
            {d.benDuyet && <Khoi nhan="Bên duyệt">{d.benDuyet}</Khoi>}
            {d.phuTrachTen && <Khoi nhan="Phụ trách khắc phục">{d.phuTrachTen}</Khoi>}
            {d.maWBS && <Khoi nhan="Hạng mục">{d.maWBS} {d.tenCongViec || ''}</Khoi>}
            {d.ngayNghiemThu && <Khoi nhan="Ngày nghiệm thu">{ngay(d.ngayNghiemThu)}</Khoi>}
            {d.hanPhanHoi && <Khoi nhan="Hạn phản hồi">{ngay(d.hanPhanHoi)}</Khoi>}
            {d.hanXuLy && <Khoi nhan="Hạn xử lý">{ngay(d.hanXuLy)}</Khoi>}
            <Khoi nhan="Trạng thái">{String(d.trangThai || '—')}</Khoi>
          </div>
          {d.moTa && <Khoi nhan="Mô tả">{d.moTa}</Khoi>}
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
        </>
      );
    }
    case 'contracts': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Tên hợp đồng">{d.tenHD || '—'}</Khoi>
            <Khoi nhan="Đối tác">{d.doiTacTen || d.doiTacCode || '—'}</Khoi>
            <Khoi nhan="Dự án">{d.projectCode || '—'}{d.projectName ? ` · ${d.projectName}` : ''}</Khoi>
            <Khoi nhan="Ngày ký">{d.ngayKy ? ngay(d.ngayKy) : '—'}</Khoi>
            <Khoi nhan="Ngày hết hạn">{d.ngayHetHan ? ngay(d.ngayHetHan) : '—'}</Khoi>
            <Khoi nhan="Giá trị (gồm VAT)">{tien(d.giaTri)} đ</Khoi>
            <Khoi nhan="VAT">{d.vat != null ? `${d.vat}%` : '—'}</Khoi>
            <Khoi nhan="Người phụ trách">{d.nguoiPhuTrach || '—'}</Khoi>
          </div>
          {(d.dotTT || []).length > 0 && (
            <Bang dau={<>
              <th className="px-3 py-2">Đợt thanh toán</th>
              <th className="px-3 py-2 text-right w-24">Tỷ lệ</th>
              <th className="px-3 py-2 text-right w-32">Số tiền</th>
              <th className="px-3 py-2 w-28">Hạn</th>
              <th className="px-3 py-2">Điều kiện</th>
            </>}>
              {(d.dotTT || []).map((x: any, k: number) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 text-slate-700">{x.ten}</td>
                  <td className="px-3 py-2 text-right text-slate-600">{x.tyLe}%</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{tien(x.soTien)} đ</td>
                  <td className="px-3 py-2 text-slate-600">{x.han ? ngay(x.han) : '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{x.dieuKien || '—'}</td>
                </tr>
              ))}
            </Bang>
          )}
          {(d.baoLanh || []).length > 0 && (
            <Bang dau={<>
              <th className="px-3 py-2">Bảo lãnh</th>
              <th className="px-3 py-2">Số</th>
              <th className="px-3 py-2">Ngân hàng</th>
              <th className="px-3 py-2 text-right w-32">Số tiền</th>
              <th className="px-3 py-2 w-28">Hết hạn</th>
            </>}>
              {(d.baoLanh || []).map((x: any, k: number) => (
                <tr key={k} className="border-b border-slate-200 last:border-0">
                  <td className="px-3 py-2 text-slate-700">{NHAN_BAO_LANH[x.loai] || x.loai}</td>
                  <td className="px-3 py-2 text-slate-600">{x.so || '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{x.nganHang || '—'}</td>
                  <td className="px-3 py-2 text-right font-bold text-slate-800">{tien(x.soTien)} đ</td>
                  <td className="px-3 py-2 text-slate-600">{x.hetHan ? ngay(x.hetHan) : '—'}</td>
                </tr>
              ))}
            </Bang>
          )}
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
        </>
      );
    }
    case 'salesProjects': {
      return (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Khoi nhan="Tên dự án">{d.tenDuAn || '—'}</Khoi>
            <Khoi nhan="Khách hàng">{d.customerCode || '—'}{d.customerName ? ` · ${d.customerName}` : ''}</Khoi>
            <Khoi nhan="Địa điểm">{d.diaDiem || '—'}</Khoi>
            <Khoi nhan="Người gửi">{d.taoBoi || '—'}</Khoi>
            <Khoi nhan="BOQ tham khảo">{(d.boq || []).length} file</Khoi>
            <Khoi nhan="Bản vẽ">{(d.banVe || []).length} file</Khoi>
            {d.giaTriBOQ ? <Khoi nhan="Giá trị BOQ">{tien(d.giaTriBOQ)} đ</Khoi> : null}
            <Khoi nhan="Thời điểm gửi">{luc(d.taoLuc) || '—'}</Khoi>
          </div>
          {d.ghiChu && <Khoi nhan="Ghi chú">{d.ghiChu}</Khoi>}
          {(d.boq || []).length > 0 && <Khoi nhan="File BOQ">{(d.boq || []).map((f: any) => f.ten || f.name).filter(Boolean).join(', ')}</Khoi>}
          {(d.banVe || []).length > 0 && <Khoi nhan="File bản vẽ">{(d.banVe || []).map((f: any) => f.ten || f.name).filter(Boolean).join(', ')}</Khoi>}
        </>
      );
    }
    default:
      return <Khoi nhan="Nội dung">{d.moTa || '—'}</Khoi>;
  }
}

const PhieuChiTietModal: React.FC<{ phieu: PhieuRef; onClose: () => void; hanhDong?: React.ReactNode }> = ({ phieu, onClose, hanhDong }) => {
  const [d, setD] = useState<any | null>(null);
  const [dangTai, setDangTai] = useState(true);
  const [loi, setLoi] = useState('');

  useEffect(() => {
    setDangTai(true); setLoi(''); setD(null);
    const un = onSnapshot(doc(db, phieu.collection, phieu.id),
      s => { setD(s.exists() ? { id: s.id, ...(s.data() as any) } : null); setDangTai(false); },
      e => { console.error('Lỗi tải phiếu:', e); setLoi('Không tải được phiếu.'); setDangTai(false); });
    return () => un();
  }, [phieu.collection, phieu.id]);

  const dau = d ? dauPhieu(phieu.collection, d) : null;
  const tep: any[] = d ? [...(d.tep || []), ...(d.fileBaoGia || [])] : [];

  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white rounded-lg w-full sm:max-w-5xl max-h-full overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3 z-10">
          <div className="min-w-0">
            <h2 className="text-base font-black text-slate-800 uppercase tracking-tight flex items-center gap-2 flex-wrap">
              <span className="truncate">{dau?.so || 'Phiếu'}</span>
              {dau?.loai && <span className="text-[10px] font-black normal-case tracking-normal text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{dau.loai}</span>}
              <Nhan_ n={dau?.tt} />
            </h2>
            <p className="text-[10px] text-slate-500 mt-0.5 font-bold">Chỉ xem — không chỉnh sửa nội dung phiếu</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4">
          {dangTai ? (
            <div className="py-12 flex items-center justify-center text-slate-400 text-sm"><Loader2 className="animate-spin mr-2" size={18} /> Đang tải phiếu…</div>
          ) : loi ? (
            <div className="p-4 rounded-lg border border-rose-200 bg-rose-100 text-sm text-rose-800 font-bold">{loi}</div>
          ) : !d ? (
            <div className="p-4 rounded-lg border border-slate-200 bg-slate-100 text-sm text-slate-600">Không tìm thấy phiếu này. Có thể phiếu đã bị xoá.</div>
          ) : (
            <>
              <ThanPhiếu c={phieu.collection} d={d} />
              {tep.length > 0 && (
                <div>
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Hồ sơ đính kèm</div>
                  <div className="flex flex-wrap gap-1.5">
                    {tep.map((t: any, k: number) => (
                      <span key={t.id || k} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700">
                        <FileText size={11} className="text-slate-400" /> {t.name || t.ten || 'Tệp'}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {d.createdAt && (
                <p className="text-[11px] text-slate-500 flex items-center gap-1"><CalendarClock size={11} /> Lập lúc {luc(d.createdAt)}</p>
              )}
            </>
          )}
        </div>

        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex items-center justify-end gap-2 flex-wrap">
          {hanhDong}
          <button onClick={onClose}
            className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default PhieuChiTietModal;
