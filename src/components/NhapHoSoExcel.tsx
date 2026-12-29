/**
 * Nhập hàng loạt hồ sơ nhân viên từ file Excel (theo mẫu lib/nhapHoSoNhanVien):
 * chọn / kéo thả file → xem trước, kiểm tra lỗi từng dòng → nhập các dòng hợp lệ (lô 400 dòng).
 */
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { NHAN_TRANG_THAI_NV, ngayISO, type NhanVien } from '../lib/hcns';
import { docFileExcel, ghiHoSo, taiMauExcel, type DongNhap } from '../lib/nhapHoSoNhanVien';
import type { DanhMucHCNS } from '../lib/danhMucHCNS';

const HIEN_TOI_DA = 300;

export const NhapHoSoExcel: React.FC<{ ds: NhanVien[]; phongBan: string[]; dm?: DanhMucHCNS; onClose: () => void }> = ({ ds, phongBan, dm, onClose }) => {
  const { showError, showSuccess, showConfirm } = useAlert();
  const [tenFile, setTenFile] = useState('');
  const [dong, setDong] = useState<DongNhap[] | null>(null);
  const [dangDoc, setDangDoc] = useState(false);
  const [dangGhi, setDangGhi] = useState<number | null>(null);
  const [loc, setLoc] = useState<'tat_ca' | 'loi' | 'canh_bao' | 'moi' | 'cap_nhat'>('tat_ca');
  const [keo, setKeo] = useState(false);

  const doc = async (f?: File | null) => {
    if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) return showError('Chỉ nhận file Excel (.xlsx, .xls) hoặc .csv.');
    setDangDoc(true); setTenFile(f.name); setDong(null); setLoc('tat_ca');
    try {
      const r = await docFileExcel(f, ds, phongBan, dm);
      if (r.loiFile) { showError(r.loiFile, 'File không đúng mẫu'); setTenFile(''); return; }
      if (!r.dong.length) { showError('File không có dòng dữ liệu nào.'); setTenFile(''); return; }
      setDong(r.dong);
    } catch (e) { console.error(e); showError('Không đọc được file.'); setTenFile(''); }
    finally { setDangDoc(false); }
  };

  const dem = useMemo(() => {
    const d = dong || [];
    return {
      tong: d.length, loi: d.filter(x => x.loi.length).length, canhBao: d.filter(x => !x.loi.length && x.canhBao.length).length,
      moi: d.filter(x => !x.loi.length && !x.idCu).length, capNhat: d.filter(x => !x.loi.length && x.idCu).length,
    };
  }, [dong]);
  const dsLoc = (dong || []).filter(x => loc === 'tat_ca' || (loc === 'loi' ? x.loi.length > 0 : loc === 'canh_bao' ? !x.loi.length && x.canhBao.length > 0 : loc === 'moi' ? !x.loi.length && !x.idCu : !x.loi.length && !!x.idCu));

  const xuatLoi = () => {
    const rows = [['Dòng', 'Mã NV', 'Họ tên', 'Lỗi', 'Cảnh báo'], ...(dong || []).filter(x => x.loi.length || x.canhBao.length).map(x => [x.dong, x.dl.maNV, x.dl.hoTen, x.loi.join('; '), x.canhBao.join('; ')])];
    const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 6 }, { wch: 10 }, { wch: 24 }, { wch: 60 }, { wch: 50 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Loi');
    XLSX.writeFile(wb, `Loi-nhap-ho-so-${ngayISO(new Date())}.xlsx`);
  };

  const nhap = () => {
    if (!dong) return;
    const so = dem.moi + dem.capNhat;
    if (!so) return showError('Không có dòng hợp lệ để nhập. Sửa lỗi trong file rồi chọn lại.');
    showConfirm({
      title: 'Nhập hồ sơ nhân viên',
      message: `Nhập ${so} hồ sơ: ${dem.moi} hồ sơ mới, ${dem.capNhat} hồ sơ cập nhật theo Mã NV${dem.loi ? ` (bỏ qua ${dem.loi} dòng lỗi)` : ''}?`,
      onConfirm: async () => {
        setDangGhi(0);
        try {
          const r = await ghiHoSo(dong, n => setDangGhi(n));
          showSuccess(`Đã nhập ${r.moi} hồ sơ mới, cập nhật ${r.capNhat} hồ sơ. Dùng "Đồng bộ tài khoản" để liên kết tài khoản app theo email.`);
          onClose();
        } catch (e) { console.error(e); showError('Không ghi được hồ sơ. Kiểm tra quyền ghi hồ sơ nhân viên.'); }
        finally { setDangGhi(null); }
      },
    });
  };

  const the = (k: typeof loc, nhan: string, so: number, cls: string) => (
    <button key={k} onClick={() => setLoc(k)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black border cursor-pointer ${loc === k ? 'border-indigo-600 bg-indigo-600 text-white' : `border-slate-200 ${cls} hover:bg-slate-100`}`}>
      {nhan} {so}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4" onClick={() => dangGhi === null && onClose()}>
      <div className="bg-white rounded-lg shadow-xl w-full flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-black text-slate-800 flex items-center gap-2"><FileSpreadsheet size={18} className="text-emerald-600" /> Nhập hồ sơ nhân viên từ Excel</h3>
          <button onClick={onClose} disabled={dangGhi !== null} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="md:w-72 rounded-lg border border-slate-200 p-3 space-y-2">
              <div className="text-[11px] font-black text-slate-700 uppercase tracking-widest">1. Tải file mẫu</div>
              <p className="text-[11px] text-slate-500">Mẫu gồm sheet điền dữ liệu, hướng dẫn từng cột và danh mục phòng ban, chức vụ, trạng thái, loại hợp đồng.</p>
              <button onClick={() => taiMauExcel(phongBan, dm)} className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600 text-emerald-700 text-[11px] font-black uppercase tracking-widest hover:bg-emerald-100 cursor-pointer">
                <Download size={14} /> Tải mẫu Excel
              </button>
            </div>
            <label onDragOver={e => { e.preventDefault(); setKeo(true); }} onDragLeave={() => setKeo(false)}
              onDrop={e => { e.preventDefault(); setKeo(false); doc(e.dataTransfer.files?.[0]); }}
              className={`flex-1 rounded-lg border-2 border-dashed p-4 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer ${keo ? 'border-indigo-600 bg-indigo-100' : 'border-slate-300 hover:bg-slate-100'}`}>
              <div className="text-[11px] font-black text-slate-700 uppercase tracking-widest">2. Chọn file đã điền</div>
              {dangDoc ? <Loader2 size={22} className="animate-spin text-indigo-600" /> : <Upload size={22} className="text-indigo-600" />}
              <span className="text-sm text-slate-700">{tenFile || 'Kéo thả hoặc bấm để chọn file .xlsx / .xls / .csv'}</span>
              <span className="text-[11px] text-slate-400">Không giới hạn số dòng · trùng Mã NV sẽ cập nhật hồ sơ có sẵn (ô trống không xoá dữ liệu cũ)</span>
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => { doc(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>

          {dong && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest mr-1">3. Kiểm tra · {dem.tong} dòng</span>
                {the('tat_ca', 'Tất cả', dem.tong, 'text-slate-600')}
                {the('moi', 'Mới', dem.moi, 'text-emerald-700')}
                {the('cap_nhat', 'Cập nhật', dem.capNhat, 'text-indigo-700')}
                {the('canh_bao', 'Cảnh báo', dem.canhBao, 'text-amber-700')}
                {the('loi', 'Lỗi', dem.loi, 'text-rose-700')}
                {(dem.loi + dem.canhBao) > 0 && (
                  <button onClick={xuatLoi} className="ml-auto flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-black text-slate-600 hover:bg-slate-100 cursor-pointer"><Download size={12} /> Xuất danh sách lỗi</button>
                )}
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse min-w-[980px]">
                  <thead className="bg-slate-100 text-[10px] font-black text-slate-500 uppercase tracking-widest">
                    <tr>
                      <th className="px-3 py-2 w-14">Dòng</th><th className="px-3 py-2 w-24">Kết quả</th><th className="px-3 py-2 w-20">Mã NV</th>
                      <th className="px-3 py-2">Họ tên</th><th className="px-3 py-2">Phòng ban · chức vụ</th><th className="px-3 py-2 w-24">Trạng thái</th>
                      <th className="px-3 py-2 w-28">Vào làm</th><th className="px-3 py-2">Lỗi / cảnh báo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dsLoc.slice(0, HIEN_TOI_DA).map(x => (
                      <tr key={x.dong} className={x.loi.length ? 'bg-rose-100' : ''}>
                        <td className="px-3 py-1.5 text-xs text-slate-500">{x.dong}</td>
                        <td className="px-3 py-1.5">
                          {x.loi.length ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-200 text-rose-800">Lỗi</span>
                            : x.idCu ? <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700">Cập nhật</span>
                              : <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-700">Mới</span>}
                        </td>
                        <td className="px-3 py-1.5 text-xs font-mono text-slate-700">{x.dl.maNV}</td>
                        <td className="px-3 py-1.5 text-xs font-bold text-slate-800">{x.dl.hoTen || '—'}{x.hopDongMoi && <span className="ml-1 text-[10px] font-normal text-slate-400">+ HĐ</span>}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-600">{x.dl.phongBan || '—'} · {x.dl.chucVu || '—'}</td>
                        <td className="px-3 py-1.5 text-xs">{NHAN_TRANG_THAI_NV[x.dl.trangThai]?.text}</td>
                        <td className="px-3 py-1.5 text-xs text-slate-600">{x.dl.ngayVaoLam.split('-').reverse().join('/')}</td>
                        <td className="px-3 py-1.5 text-[11px]">
                          {x.loi.map(l => <div key={l} className="text-rose-700 flex items-start gap-1"><AlertTriangle size={11} className="mt-0.5 shrink-0" />{l}</div>)}
                          {x.canhBao.map(l => <div key={l} className="text-amber-700">{l}</div>)}
                          {!x.loi.length && !x.canhBao.length && <span className="text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 size={11} /> Hợp lệ</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {dsLoc.length > HIEN_TOI_DA && <p className="text-[11px] text-slate-500">Hiển thị {HIEN_TOI_DA}/{dsLoc.length} dòng — vẫn nhập đủ toàn bộ dòng hợp lệ. Lọc "Lỗi" để xem riêng dòng cần sửa.</p>}
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-slate-500">
            {dangGhi !== null ? `Đang ghi ${dangGhi}/${dem.moi + dem.capNhat} hồ sơ…` : dong ? `${dem.moi + dem.capNhat} dòng hợp lệ sẽ được nhập${dem.loi ? ` · ${dem.loi} dòng lỗi bỏ qua` : ''}` : 'Chưa chọn file'}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} disabled={dangGhi !== null} className="px-4 py-2 rounded-lg border border-slate-200 text-[11px] font-black uppercase text-slate-600 hover:bg-slate-100 cursor-pointer">Đóng</button>
            <button onClick={nhap} disabled={!dong || dangGhi !== null || !(dem.moi + dem.capNhat)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300">
              {dangGhi !== null ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Nhập {dem.moi + dem.capNhat} hồ sơ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
