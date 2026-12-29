/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { Check, Download, Lock, Printer, RotateCcw, Send, Settings2, Wallet } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { ngayCongTacCua, useCongTac } from '../lib/congTac';
import {
  CAU_HINH_MAC_DINH, CSS_IN, boUndefined, cacNgayTrongThang, inHTML, ngayCongChuan, ngayISO, thuCua, tien,
  tinhBaoHiem, tinhThueTNCN, tongHopCong, useCauHinhHCNS, useNhanVien, useXemLuong,
  type CauHinhHCNS, type DonNghi, type NgayCong, type NhanVien, type ThongSoLuong,
} from '../lib/hcns';
import { useQuyen } from '../lib/phanQuyen';

/**
 * BẢNG LƯƠNG
 *
 * Mỗi tháng một bảng: nháp → gửi duyệt → đã duyệt (chốt số liệu). Khi đã duyệt,
 * bảng lưu lại toàn bộ dòng đã tính, sau này sửa hồ sơ hay chấm công cũng không
 * làm đổi bảng lương đã chốt.
 *
 * Cách tính (mỗi nhân viên):
 *  - Lương ngày = lương cơ bản ÷ công chuẩn tháng; lương giờ = lương ngày ÷ 8.
 *  - Theo thời gian: lương ngày × (công đi làm + ngày lễ hưởng lương).
 *    Theo sản phẩm: tiền sản phẩm nhập tay + lương ngày × ngày lễ.
 *  - Phép có lương: lương ngày × số ngày phép, việc riêng có lương.
 *  - Tăng ca: lương giờ × giờ × hệ số (thường / nghỉ tuần / lễ). Phần trả cao hơn
 *    giờ thường được miễn thuế TNCN.
 *  - Phụ cấp cố định tính theo tỷ lệ ngày hưởng lương trên công chuẩn.
 *  - BH người lao động theo mức đóng (có trần); thử việc hoặc nghỉ không hưởng
 *    lương từ 14 ngày trở lên trong tháng thì không đóng.
 *  - Thuế TNCN lũy tiến trên thu nhập tính thuế sau giảm trừ gia cảnh và BH.
 */

const THANG_NAY = ngayISO(new Date()).slice(0, 7);

interface NhapTay { sanPham?: number; thuong?: number; tamUng?: number; khauTru?: number; ghiChu?: string }

export interface DongLuong {
  nvId: string; maNV: string; hoTen: string; phongBan: string; chucVu: string; loaiLuong: string;
  luongCoBan: number; congChuan: number; cong: number; phep: number; le: number; nghiKL: number;
  luongChinh: number; luongPhep: number; gioTC: number; tienTC: number; mienThueTC: number;
  phuCap: number; thuong: number; tongThuNhap: number; bhNLD: number; bhDN: number;
  giamTru: number; thuNhapTinhThue: number; thue: number; tamUng: number; khauTru: number; thucLinh: number;
  nganHang: string; soTaiKhoan: string; ghiChu: string;
}

interface BangLuong {
  thang: string;
  trangThai: 'nhap' | 'cho_duyet' | 'da_duyet';
  dong: Record<string, NhapTay>;
  chot?: DongLuong[];
  lapBoi?: string; guiLuc?: string; duyetBoi?: string; duyetLuc?: string; traLaiLyDo?: string;
}

/** Ngày lễ rơi vào ngày đi làm bình thường — được nghỉ hưởng nguyên lương */
const soNgayLe = (thang: string, ch: CauHinhHCNS) =>
  cacNgayTrongThang(thang).filter(d => ch.ngayLe.includes(d) && thuCua(d) !== 0 && !(thuCua(d) === 6 && ch.ca.thuBay === 'nghi')).length;

export function tinhDongLuong(nv: NhanVien, thang: string, cham: Record<string, NgayCong> | undefined, dsNghi: DonNghi[], ch: CauHinhHCNS, nhap: NhapTay = {}, ngayCongTac?: Set<string>): DongLuong {
  const ts = ch.luong;
  const c = tongHopCong(thang, nv.id, cham, dsNghi, ch, ngayCongTac);
  const congChuan = ngayCongChuan(thang, ch.ca);
  const le = soNgayLe(thang, ch);
  const luongNgay = congChuan ? nv.luongCoBan / congChuan : 0;
  const luongGio = luongNgay / 8;

  const luongChinh = nv.loaiLuong === 'san_pham' ? (nhap.sanPham || 0) + luongNgay * le : luongNgay * (c.cong + le);
  const luongPhep = luongNgay * c.phepCoLuong;
  const gioTC = c.tcThuong + c.tcNghiTuan + c.tcLe;
  const tienTC = luongGio * (c.tcThuong * ts.heSoTangCa.thuong + c.tcNghiTuan * ts.heSoTangCa.nghiTuan + c.tcLe * ts.heSoTangCa.le);
  const mienThueTC = luongGio * (c.tcThuong * (ts.heSoTangCa.thuong - 1) + c.tcNghiTuan * (ts.heSoTangCa.nghiTuan - 1) + c.tcLe * (ts.heSoTangCa.le - 1));
  const ngayHuong = Math.min(congChuan, c.cong + c.phepCoLuong + le);
  const phuCap = congChuan ? nv.phuCap * (ngayHuong / congChuan) : 0;
  const thuong = nhap.thuong || 0;
  const tongThuNhap = Math.round(luongChinh + luongPhep + tienTC + phuCap + thuong);

  const khongDongBH = nv.trangThai === 'thu_viec' || c.nghiKhongLuong + c.nghiBHXH >= 14 || tongThuNhap === 0;
  const bh = khongDongBH ? { nld: 0, dn: 0 } : tinhBaoHiem(nv.mucDongBH || nv.luongCoBan, ts);
  const giamTru = ts.giamTruBanThan + (nv.nguoiPhuThuoc || 0) * ts.giamTruPhuThuoc;
  const thuNhapTinhThue = Math.max(0, Math.round(tongThuNhap - mienThueTC - bh.nld - giamTru));
  const thue = tinhThueTNCN(thuNhapTinhThue, ts.bacThue);
  const tamUng = nhap.tamUng || 0, khauTru = nhap.khauTru || 0;

  return {
    nvId: nv.id, maNV: nv.maNV, hoTen: nv.hoTen, phongBan: nv.phongBan, chucVu: nv.chucVu, loaiLuong: nv.loaiLuong,
    luongCoBan: nv.luongCoBan, congChuan, cong: c.cong, phep: c.phepCoLuong, le, nghiKL: c.nghiKhongLuong,
    luongChinh: Math.round(luongChinh), luongPhep: Math.round(luongPhep), gioTC, tienTC: Math.round(tienTC), mienThueTC: Math.round(mienThueTC),
    phuCap: Math.round(phuCap), thuong, tongThuNhap, bhNLD: bh.nld, bhDN: bh.dn,
    giamTru, thuNhapTinhThue, thue, tamUng, khauTru,
    thucLinh: tongThuNhap - bh.nld - thue - tamUng - khauTru,
    nganHang: nv.nganHang || '', soTaiKhoan: nv.soTaiKhoan || '', ghiChu: nhap.ghiChu || '',
  };
}

const phieuLuongHTML = (dsDong: DongLuong[], thang: string) => {
  const t = `${thang.slice(5)}/${thang.slice(0, 4)}`;
  const mot = (d: DongLuong) => `
    <div style="page-break-after:always">
      <h1>Phiếu lương tháng ${t}</h1>
      <div class="phu">${d.hoTen} · ${d.maNV} · ${d.phongBan}${d.chucVu ? ` · ${d.chucVu}` : ''}</div>
      <table>
        <tr><th colspan="2">Ngày công</th></tr>
        <tr><td>Công chuẩn tháng</td><td class="so">${d.congChuan}</td></tr>
        <tr><td>Công đi làm</td><td class="so">${d.cong}</td></tr>
        <tr><td>Nghỉ phép / việc riêng có lương</td><td class="so">${d.phep}</td></tr>
        <tr><td>Ngày lễ hưởng lương</td><td class="so">${d.le}</td></tr>
        <tr><td>Giờ tăng ca</td><td class="so">${d.gioTC}</td></tr>
        <tr><th colspan="2">Thu nhập</th></tr>
        <tr><td>Lương ${d.loaiLuong === 'san_pham' ? 'sản phẩm' : 'thời gian'} (lương cơ bản ${tien(d.luongCoBan)})</td><td class="so">${tien(d.luongChinh)}</td></tr>
        <tr><td>Lương ngày phép</td><td class="so">${tien(d.luongPhep)}</td></tr>
        <tr><td>Tiền tăng ca</td><td class="so">${tien(d.tienTC)}</td></tr>
        <tr><td>Phụ cấp</td><td class="so">${tien(d.phuCap)}</td></tr>
        <tr><td>Thưởng</td><td class="so">${tien(d.thuong)}</td></tr>
        <tr class="dam"><td>Tổng thu nhập</td><td class="so">${tien(d.tongThuNhap)}</td></tr>
        <tr><th colspan="2">Khấu trừ</th></tr>
        <tr><td>BHXH, BHYT, BHTN (người lao động)</td><td class="so">${tien(d.bhNLD)}</td></tr>
        <tr><td>Thuế TNCN (thu nhập tính thuế ${tien(d.thuNhapTinhThue)})</td><td class="so">${tien(d.thue)}</td></tr>
        <tr><td>Tạm ứng</td><td class="so">${tien(d.tamUng)}</td></tr>
        <tr><td>Khấu trừ khác</td><td class="so">${tien(d.khauTru)}</td></tr>
        <tr class="dam"><td>THỰC LĨNH</td><td class="so">${tien(d.thucLinh)} đ</td></tr>
      </table>
      ${d.soTaiKhoan ? `<p>Chuyển khoản: ${d.nganHang} · ${d.soTaiKhoan}</p>` : ''}
      ${d.ghiChu ? `<p>Ghi chú: ${d.ghiChu}</p>` : ''}
      <div class="ky"><div><b>Người lập</b></div><div><b>Người nhận</b>${d.hoTen}</div></div>
    </div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS_IN}</style></head><body>${dsDong.map(mot).join('')}</body></html>`;
};

const HrPayrollScreen: React.FC = () => {
  const xemLuong = useXemLuong();
  const [tab, setTab] = useState<'bang' | 'thong_so'>('bang');
  if (!xemLuong) {
    return (
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
        <Lock size={36} className="mx-auto mb-3 text-slate-300" />
        <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Bảng lương là thông tin bảo mật</p>
        <p className="text-xs text-slate-500 mt-1">Chỉ HR Manager, Kế toán, CEO và Admin xem được.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2"><Wallet className="text-indigo-600" size={24} /> Bảng Lương</h1>
        <p className="text-xs text-slate-500 mt-1">Tính từ hồ sơ, bảng công và đơn nghỉ phép · gửi duyệt → duyệt là chốt số liệu · in phiếu lương, xuất Excel</p>
      </div>
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-1.5 flex items-center gap-1 w-fit">
        {([['bang', 'Bảng lương tháng', Wallet], ['thong_so', 'Thông số lương, thuế, BH', Settings2]] as const).map(([k, n, I]) => (
          <button key={k} onClick={() => setTab(k)} className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest cursor-pointer ${tab === k ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}>
            <I size={13} /> {n}
          </button>
        ))}
      </div>
      {tab === 'bang' ? <BangLuongThang /> : <ThongSo />}
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   BẢNG LƯƠNG THÁNG
   ══════════════════════════════════════════════════════════════════ */

const BangLuongThang: React.FC = () => {
  const { userProfile, user } = useAuth();
  const quyen = useQuyen();
  const { showSuccess, showError, showConfirm } = useAlert();
  const ch = useCauHinhHCNS();
  const { ds: dsNV } = useNhanVien();
  const [thang, setThang] = useState(THANG_NAY);
  const [bl, setBl] = useState<BangLuong | null>(null);
  const [cham, setCham] = useState<Record<string, Record<string, NgayCong>>>({});
  const [dsNghi, setDsNghi] = useState<DonNghi[]>([]);
  const [nhap, setNhap] = useState<Record<string, NhapTay>>({});
  const ten = userProfile?.ten_that || user?.displayName || '';
  const ref = doc(db, 'hrPayroll', thang);

  useEffect(() => onSnapshot(ref, s => { const d = s.exists() ? (s.data() as BangLuong) : null; setBl(d); setNhap(d?.dong || {}); }), [thang]);
  useEffect(() => onSnapshot(query(collection(db, 'hrAttendance'), where('thang', '==', thang)), s => {
    const m: Record<string, Record<string, NgayCong>> = {};
    s.docs.forEach(d => { const x = d.data() as any; m[x.nvId] = x.ngay || {}; });
    setCham(m);
  }), [thang]);
  useEffect(() => onSnapshot(collection(db, 'hrLeave'), s => setDsNghi(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })))), []);

  const trangThai = bl?.trangThai || 'nhap';
  const daChot = trangThai === 'da_duyet' && !!bl?.chot;
  const suaDuoc = trangThai === 'nhap';

  // Nhân viên còn làm trong tháng (vào trước cuối tháng, chưa nghỉ trước đầu tháng)
  const dsTinh = dsNV.filter(n => (!n.ngayVaoLam || n.ngayVaoLam <= `${thang}-31`) && (n.trangThai !== 'nghi_viec' || (n.ngayNghiViec || '') >= `${thang}-01`));
  const { ds: dsCongTac } = useCongTac();
  const dong: DongLuong[] = useMemo(() => daChot ? bl!.chot! : dsTinh.map(nv => tinhDongLuong(nv, thang, cham[nv.id], dsNghi, ch, nhap[nv.id], ngayCongTacCua(nv.id, dsCongTac))),
    [daChot, bl, dsTinh, thang, cham, dsNghi, ch, nhap, dsCongTac]);

  const tong = (k: keyof DongLuong) => dong.reduce((t, d) => t + (Number(d[k]) || 0), 0);
  const thieuCham = dsTinh.filter(n => !cham[n.id]).length;

  const ghiNhap = async (nvId: string, k: keyof NhapTay, v: any) => {
    const moi = { ...(nhap[nvId] || {}), [k]: v };
    setNhap(p => ({ ...p, [nvId]: moi }));
    try { await setDoc(ref, { thang, trangThai, dong: { [nvId]: boUndefined(moi) } }, { merge: true }); }
    catch (err) { console.error(err); showError('Không lưu được số liệu nhập.'); }
  };

  const doiTrangThai = async (moi: BangLuong['trangThai'], them: Partial<BangLuong> = {}) => {
    try { await setDoc(ref, boUndefined({ thang, dong: nhap, trangThai: moi, ...them }), { merge: true }); return true; }
    catch (err) { console.error(err); showError('Không cập nhật được bảng lương.'); return false; }
  };
  const guiDuyet = () => {
    if (dong.length === 0) return showError('Chưa có nhân viên nào để tính lương.');
    showConfirm({
      title: 'Gửi duyệt bảng lương', message: `Gửi bảng lương tháng ${thang.slice(5)}/${thang.slice(0, 4)} (${dong.length} người, thực lĩnh ${tien(tong('thucLinh'))} đ) để duyệt?${thieuCham ? `\n${thieuCham} người chưa có dữ liệu chấm công.` : ''}`,
      onConfirm: async () => { if (await doiTrangThai('cho_duyet', { lapBoi: ten, guiLuc: new Date().toLocaleString('vi-VN'), traLaiLyDo: '' })) showSuccess('Đã gửi duyệt.'); },
    });
  };
  const duyet = () => showConfirm({
    title: 'Duyệt bảng lương', message: 'Duyệt xong bảng lương được chốt số liệu, không thay đổi theo chấm công hay hồ sơ nữa.',
    onConfirm: async () => { if (await doiTrangThai('da_duyet', { chot: dong, duyetBoi: ten, duyetLuc: new Date().toLocaleString('vi-VN') })) showSuccess('Đã duyệt và chốt bảng lương.'); },
  });
  const traLai = async () => {
    const lyDo = window.prompt(trangThai === 'da_duyet' ? 'Lý do mở lại bảng lương đã chốt:' : 'Lý do trả lại:') || '';
    if (!lyDo.trim()) return;
    if (await doiTrangThai('nhap', { traLaiLyDo: `${lyDo.trim()} — ${ten}`, chot: [] as any })) showSuccess('Đã trả bảng lương về nháp.');
  };

  const xuatExcel = () => {
    const cot = ['Mã NV', 'Họ tên', 'Phòng ban', 'Hình thức', 'Lương CB', 'Công chuẩn', 'Công', 'Phép', 'Lễ', 'Lương chính', 'Lương phép', 'Giờ TC', 'Tiền TC',
      'Phụ cấp', 'Thưởng', 'Tổng thu nhập', 'BH NLĐ', 'Giảm trừ', 'TN tính thuế', 'Thuế TNCN', 'Tạm ứng', 'Khấu trừ', 'Thực lĩnh', 'BH DN đóng', 'Ngân hàng', 'Số TK', 'Ghi chú'];
    const rows: any[][] = [[`BẢNG LƯƠNG THÁNG ${thang.slice(5)}/${thang.slice(0, 4)}`], [`Trạng thái: ${trangThai === 'da_duyet' ? `Đã duyệt bởi ${bl?.duyetBoi} lúc ${bl?.duyetLuc}` : trangThai === 'cho_duyet' ? 'Chờ duyệt' : 'Nháp'}`], [], cot,
      ...dong.map(d => [d.maNV, d.hoTen, d.phongBan, d.loaiLuong === 'san_pham' ? 'Sản phẩm' : 'Thời gian', d.luongCoBan, d.congChuan, d.cong, d.phep, d.le,
        d.luongChinh, d.luongPhep, d.gioTC, d.tienTC, d.phuCap, d.thuong, d.tongThuNhap, d.bhNLD, d.giamTru, d.thuNhapTinhThue, d.thue, d.tamUng, d.khauTru,
        d.thucLinh, d.bhDN, d.nganHang, d.soTaiKhoan, d.ghiChu]),
      ['', 'TỔNG CỘNG', '', '', '', '', '', '', '', tong('luongChinh'), tong('luongPhep'), tong('gioTC'), tong('tienTC'), tong('phuCap'), tong('thuong'), tong('tongThuNhap'),
        tong('bhNLD'), '', '', tong('thue'), tong('tamUng'), tong('khauTru'), tong('thucLinh'), tong('bhDN')]];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = cot.map((_, i) => ({ wch: i === 1 ? 22 : 12 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Luong ${thang}`);
    XLSX.writeFile(wb, `Bang-luong-${thang}.xlsx`);
  };

  const o = (d: DongLuong, k: keyof NhapTay) => (
    <input inputMode="numeric" disabled={!suaDuoc} defaultValue={nhap[d.nvId]?.[k] ? tien(nhap[d.nvId]![k] as number) : ''} key={`${thang}-${d.nvId}-${k}-${trangThai}`}
      onBlur={e => { const v = Number(e.target.value.replace(/\D/g, '')) || 0; if (v !== (nhap[d.nvId]?.[k] || 0)) ghiNhap(d.nvId, k, v); e.target.value = v ? tien(v) : ''; }}
      className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-right text-xs disabled:bg-transparent disabled:border-transparent" placeholder="0" />
  );
  const nhanTT = { nhap: ['Nháp', 'bg-slate-200 text-slate-700'], cho_duyet: ['Chờ duyệt', 'bg-amber-100 text-amber-700'], da_duyet: ['Đã duyệt · đã chốt', 'bg-emerald-100 text-emerald-700'] }[trangThai];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <input type="month" value={thang} onChange={e => e.target.value && setThang(e.target.value)} className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-bold text-slate-700" />
          <span className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase tracking-widest ${nhanTT[1]}`}>{nhanTT[0]}</span>
          <span className="text-[11px] text-slate-500">
            {bl?.lapBoi && `Lập: ${bl.lapBoi} · ${bl.guiLuc}`}{bl?.duyetBoi && trangThai === 'da_duyet' && ` · Duyệt: ${bl.duyetBoi} · ${bl.duyetLuc}`}
            {trangThai === 'nhap' && bl?.traLaiLyDo && <span className="text-rose-600 font-bold"> · Trả lại: {bl.traLaiLyDo}</span>}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => inHTML(phieuLuongHTML(dong, thang))} disabled={!dong.length} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40"><Printer size={14} /> In phiếu lương</button>
          <button onClick={xuatExcel} disabled={!dong.length} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-[11px] font-black uppercase tracking-widest text-emerald-700 hover:bg-emerald-100 cursor-pointer disabled:opacity-40"><Download size={14} /> Xuất Excel</button>
          {trangThai === 'nhap' && <button onClick={guiDuyet} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><Send size={14} /> Gửi duyệt</button>}
          {trangThai === 'cho_duyet' && quyen.duocDuyet('duyet_bang_luong') && <>
            <button onClick={traLai} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-widest hover:bg-rose-100 cursor-pointer"><RotateCcw size={14} /> Trả lại</button>
            <button onClick={duyet} className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-emerald-700 cursor-pointer"><Check size={14} /> Duyệt & chốt</button>
          </>}
          {trangThai === 'da_duyet' && quyen.duocDuyet('duyet_bang_luong') && <button onClick={traLai} className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 text-[11px] font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer"><RotateCcw size={14} /> Mở lại</button>}
        </div>
      </div>
      {trangThai === 'cho_duyet' && !quyen.duocDuyet('duyet_bang_luong') && <p className="text-[11px] text-slate-500">Bảng lương đang chờ người có quyền "Duyệt bảng lương".</p>}
      {thieuCham > 0 && !daChot && <p className="text-[11px] text-amber-700 font-bold">{thieuCham} nhân viên chưa có dữ liệu chấm công tháng này — lương thời gian của họ đang bằng 0.</p>}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[['Nhân viên', String(dong.length)], ['Tổng thu nhập', tien(tong('tongThuNhap'))], ['BH người LĐ', tien(tong('bhNLD'))], ['Thuế TNCN', tien(tong('thue'))],
          ['Thực lĩnh', tien(tong('thucLinh'))], ['Chi phí DN (gồm BH DN)', tien(tong('tongThuNhap') + tong('bhDN'))]].map(([n, v], i) => (
          <div key={n} className="bg-white p-3 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{n}</div>
            <div className={`text-lg font-black mt-1 ${i === 4 ? 'text-emerald-700' : 'text-slate-800'}`}>{v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[1400px] whitespace-nowrap">
            <thead>
              <tr className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest text-right">
                <th className="px-3 py-2.5 text-left sticky left-0 bg-slate-100 min-w-[220px]">Nhân viên</th>
                <th className="px-3 py-2.5">Công / chuẩn</th><th className="px-3 py-2.5">Lương chính</th><th className="px-3 py-2.5">Phép</th>
                <th className="px-3 py-2.5">Tăng ca</th><th className="px-3 py-2.5">Phụ cấp</th><th className="px-3 py-2.5">Thưởng</th>
                <th className="px-3 py-2.5">Tổng TN</th><th className="px-3 py-2.5">BH</th><th className="px-3 py-2.5">Thuế</th>
                <th className="px-3 py-2.5">Tạm ứng</th><th className="px-3 py-2.5">Khấu trừ</th><th className="px-3 py-2.5">Thực lĩnh</th><th className="px-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dong.map(d => (
                <tr key={d.nvId} className="text-right hover:bg-slate-100/60">
                  <td className="px-3 py-2 text-left sticky left-0 bg-white min-w-[220px]">
                    <div className="font-black text-slate-800 whitespace-nowrap">{d.hoTen}</div>
                    <div className="text-[10px] text-slate-400">{d.maNV} · {d.phongBan} · {d.loaiLuong === 'san_pham' ? 'sản phẩm' : `CB ${tien(d.luongCoBan)}`}</div>
                  </td>
                  <td className="px-3 py-2">{d.cong}{d.le ? `+${d.le}L` : ''} / {d.congChuan}</td>
                  <td className="px-3 py-2">{d.loaiLuong === 'san_pham' && !daChot
                    ? <div className="flex flex-col items-end gap-0.5">{o(d, 'sanPham')}<span className="text-[10px] text-slate-400">tiền sản phẩm</span></div>
                    : tien(d.luongChinh)}</td>
                  <td className="px-3 py-2">{d.luongPhep ? <>{tien(d.luongPhep)}<div className="text-[10px] text-slate-400">{d.phep} ngày</div></> : ''}</td>
                  <td className="px-3 py-2">{d.tienTC ? <>{tien(d.tienTC)}<div className="text-[10px] text-slate-400">{d.gioTC} giờ</div></> : ''}</td>
                  <td className="px-3 py-2">{d.phuCap ? tien(d.phuCap) : ''}</td>
                  <td className="px-3 py-2">{daChot ? (d.thuong ? tien(d.thuong) : '') : o(d, 'thuong')}</td>
                  <td className="px-3 py-2 font-black text-slate-800">{tien(d.tongThuNhap)}</td>
                  <td className="px-3 py-2 text-slate-600">{d.bhNLD ? tien(d.bhNLD) : '—'}</td>
                  <td className="px-3 py-2 text-slate-600">{d.thue ? tien(d.thue) : ''}</td>
                  <td className="px-3 py-2">{daChot ? (d.tamUng ? tien(d.tamUng) : '') : o(d, 'tamUng')}</td>
                  <td className="px-3 py-2">{daChot ? (d.khauTru ? tien(d.khauTru) : '') : o(d, 'khauTru')}</td>
                  <td className="px-3 py-2 font-black text-emerald-700">{tien(d.thucLinh)}</td>
                  <td className="px-2"><button onClick={() => inHTML(phieuLuongHTML([d], thang))} title="In phiếu lương" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"><Printer size={14} /></button></td>
                </tr>
              ))}
            </tbody>
            {dong.length > 0 && (
              <tfoot><tr className="bg-slate-100 font-black text-right text-slate-800 border-t-2 border-slate-200">
                <td className="px-3 py-2.5 text-left sticky left-0 bg-slate-100 text-[10px] uppercase tracking-widest">Tổng cộng</td><td></td>
                <td className="px-3">{tien(tong('luongChinh'))}</td><td className="px-3">{tien(tong('luongPhep'))}</td><td className="px-3">{tien(tong('tienTC'))}</td>
                <td className="px-3">{tien(tong('phuCap'))}</td><td className="px-3">{tien(tong('thuong'))}</td><td className="px-3">{tien(tong('tongThuNhap'))}</td>
                <td className="px-3">{tien(tong('bhNLD'))}</td><td className="px-3">{tien(tong('thue'))}</td><td className="px-3">{tien(tong('tamUng'))}</td>
                <td className="px-3">{tien(tong('khauTru'))}</td><td className="px-3 text-emerald-700">{tien(tong('thucLinh'))}</td><td></td>
              </tr></tfoot>
            )}
          </table>
        </div>
        {dong.length === 0 && <p className="py-12 text-center text-sm text-slate-500">Chưa có nhân viên nào trong tháng này.</p>}
      </div>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════
   THÔNG SỐ LƯƠNG, THUẾ, BẢO HIỂM
   ══════════════════════════════════════════════════════════════════ */

const ThongSo: React.FC = () => {
  const ch = useCauHinhHCNS();
  const { showSuccess, showError, showConfirm } = useAlert();
  const [ts, setTs] = useState<ThongSoLuong>(ch.luong);
  useEffect(() => setTs(ch.luong), [ch]);

  const luu = async (gt: ThongSoLuong) => {
    try {
      // Firestore không lưu Infinity: bậc cuối ghi den = 0
      await setDoc(doc(db, 'hrSettings', 'chung'), { luong: { ...gt, bacThue: gt.bacThue.map(b => ({ ...b, den: isFinite(b.den) ? b.den : 0 })) } }, { merge: true });
      showSuccess('Đã lưu thông số lương.');
    } catch (err) { console.error(err); showError('Không lưu được.'); }
  };
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-right text-slate-700 outline-none focus:border-indigo-600';
  const nhan = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
  const so = (label: string, v: number, dat: (n: number) => void) => (
    <div><label className={nhan}>{label}</label>
      <input inputMode="numeric" value={v ? tien(v) : ''} onChange={e => dat(Number(e.target.value.replace(/\D/g, '')) || 0)} className={inputCls} /></div>
  );
  const pt = (label: string, v: number, dat: (n: number) => void) => (
    <div><label className={nhan}>{label} (%)</label>
      <input type="number" step="0.1" value={Math.round(v * 1000) / 10} onChange={e => dat((Number(e.target.value) || 0) / 100)} className={inputCls} /></div>
  );
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Thuế TNCN</h3>
          <div className="grid grid-cols-2 gap-3">
            {so('Giảm trừ bản thân / tháng', ts.giamTruBanThan, n => setTs({ ...ts, giamTruBanThan: n }))}
            {so('Giảm trừ mỗi người phụ thuộc', ts.giamTruPhuThuoc, n => setTs({ ...ts, giamTruPhuThuoc: n }))}
          </div>
          <table className="w-full text-sm">
            <thead><tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest"><th className="text-left py-1">Bậc</th><th className="text-right">TN tính thuế/tháng đến</th><th className="text-right w-24">Thuế suất %</th></tr></thead>
            <tbody>{ts.bacThue.map((b, i) => (
              <tr key={i}><td className="py-1 font-bold">{i + 1}</td>
                <td className="py-1 pl-2">{isFinite(b.den) ? <input inputMode="numeric" value={tien(b.den)} onChange={e => setTs({ ...ts, bacThue: ts.bacThue.map((x, j) => j === i ? { ...x, den: Number(e.target.value.replace(/\D/g, '')) || 0 } : x) })} className={inputCls} /> : <div className="text-right text-slate-500 pr-3">Trên mức bậc trước</div>}</td>
                <td className="py-1 pl-2"><input type="number" value={Math.round(b.ts * 100)} onChange={e => setTs({ ...ts, bacThue: ts.bacThue.map((x, j) => j === i ? { ...x, ts: (Number(e.target.value) || 0) / 100 } : x) })} className={inputCls} /></td></tr>
            ))}</tbody>
          </table>
        </div>
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 space-y-3">
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">Bảo hiểm bắt buộc</h3>
          <div className="grid grid-cols-3 gap-3">
            {pt('NLĐ · BHXH', ts.bhNLD.bhxh, n => setTs({ ...ts, bhNLD: { ...ts.bhNLD, bhxh: n } }))}
            {pt('NLĐ · BHYT', ts.bhNLD.bhyt, n => setTs({ ...ts, bhNLD: { ...ts.bhNLD, bhyt: n } }))}
            {pt('NLĐ · BHTN', ts.bhNLD.bhtn, n => setTs({ ...ts, bhNLD: { ...ts.bhNLD, bhtn: n } }))}
            {pt('DN · BHXH (gồm TNLĐ)', ts.bhDN.bhxh, n => setTs({ ...ts, bhDN: { ...ts.bhDN, bhxh: n } }))}
            {pt('DN · BHYT', ts.bhDN.bhyt, n => setTs({ ...ts, bhDN: { ...ts.bhDN, bhyt: n } }))}
            {pt('DN · BHTN', ts.bhDN.bhtn, n => setTs({ ...ts, bhDN: { ...ts.bhDN, bhtn: n } }))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {so('Trần BHXH, BHYT (20 × lương cơ sở)', ts.tranBHXH, n => setTs({ ...ts, tranBHXH: n }))}
            {so('Trần BHTN (20 × lương tối thiểu vùng)', ts.tranBHTN, n => setTs({ ...ts, tranBHTN: n }))}
          </div>
          <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight pt-2">Tăng ca & phép</h3>
          <div className="grid grid-cols-4 gap-3">
            {pt('TC ngày thường', ts.heSoTangCa.thuong, n => setTs({ ...ts, heSoTangCa: { ...ts.heSoTangCa, thuong: n } }))}
            {pt('TC nghỉ tuần', ts.heSoTangCa.nghiTuan, n => setTs({ ...ts, heSoTangCa: { ...ts.heSoTangCa, nghiTuan: n } }))}
            {pt('TC lễ', ts.heSoTangCa.le, n => setTs({ ...ts, heSoTangCa: { ...ts.heSoTangCa, le: n } }))}
            <div><label className={nhan}>Phép năm cơ bản</label><input type="number" value={ts.phepNamCoBan} onChange={e => setTs({ ...ts, phepNamCoBan: Number(e.target.value) || 0 })} className={inputCls} /></div>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-[11px] text-slate-500 max-w-3xl">
          Mặc định theo quy định năm 2026: giảm trừ 15,5 triệu / 6,2 triệu và biểu thuế 5 bậc (Luật Thuế TNCN 109/2025/QH15, NQ 110/2025/UBTVQH15);
          trần BHXH 50,6 triệu = 20 × lương cơ sở 2,53 triệu từ 1/7/2026; trần BHTN theo lương tối thiểu vùng I 5,31 triệu (NĐ 293/2025).
          Kế toán đối chiếu lại khi có văn bản mới.
        </p>
        <div className="flex gap-2">
          <button onClick={() => showConfirm({ title: 'Khôi phục mặc định', message: 'Đưa thông số về mặc định năm 2026?', onConfirm: () => luu(CAU_HINH_MAC_DINH.luong) })}
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-[11px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-100 cursor-pointer"><RotateCcw size={14} /> Mặc định 2026</button>
          <button onClick={() => luu(ts)} className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer"><Check size={14} /> Lưu thông số</button>
        </div>
      </div>
    </div>
  );
};

export default HrPayrollScreen;
