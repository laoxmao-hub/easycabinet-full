/**
 * THU THEO HỢP ĐỒNG / CHI THEO HỢP ĐỒNG — sheet "Thu" và "Chi" của file 2027.
 * Mỗi hợp đồng một dòng: giá trị, các lần thanh toán (tự lấy từ sổ thu chi), đã thu/chi, còn lại,
 * 48 tuần của năm: thực tế (xanh) / dự trù (vàng nghiêng, bấm để sửa) / quá hạn dồn vào tuần này (đỏ).
 * Dự trù mặc định lấy từ đợt thanh toán đã khai trong hợp đồng; gõ tay một ô thì hợp đồng chuyển sang dự trù tay.
 */
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { ArrowDownLeft, ArrowUpRight, RotateCcw, Search } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { db } from '../lib/firebase';
import { DS_LA, DONG_MAC_DINH_HD_NCC, timNut } from './khoanMucQT';
import { keHoachTheoLoai, ngayVN, poChuaCoHD, tien, type KeHoachHD, type useDuLieuTC } from './duLieu';
import { dsTuanNam, tuanHienTai } from './tuan';
import { O_NHAP, OExcel, So, THE, TheSo, TieuDe } from './ui';

type DuLieu = ReturnType<typeof useDuLieuTC>;
const THANG = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
const DONG_CHI = DS_LA.filter(n => n.loai === 'chi');

export default function ManHopDong({ du, nam, loai }: { du: DuLieu; nam: number; loai: 'khach' | 'ncc' }) {
  const { showError } = useAlert();
  const [tim, setTim] = useState('');
  const [locDA, setLocDA] = useState('');
  const laThu = loai === 'khach';
  const tatCa = useMemo(() => keHoachTheoLoai(du.hd, du.gd, loai, du.po), [du.hd, du.gd, du.po, loai]);
  const dsDA = useMemo(() => [...new Set(tatCa.map(k => k.hd.projectCode).filter(Boolean))].sort() as string[], [tatCa]);
  const ds = useMemo(() => {
    const t = tim.trim().toLowerCase();
    return tatCa.filter(k => (!locDA || k.hd.projectCode === locDA) &&
      (!t || `${k.hd.soHD} ${k.hd.doiTacTen} ${k.hd.projectCode} ${k.hd.tenHD}`.toLowerCase().includes(t)))
      .sort((a, b) => (a.hd.projectCode || '').localeCompare(b.hd.projectCode || '') || a.hd.soHD.localeCompare(b.hd.soHD));
  }, [tatCa, tim, locDA]);
  const tuan = useMemo(() => dsTuanNam(nam), [nam]);
  const tuanNay = tuanHienTai();
  /** Số nhóm cột "Thanh toán lần …" = số lần nhiều nhất (như macro DongBoCotThanhToan) */
  const soLan = Math.max(1, ...ds.map(k => k.lanTT.length));
  const poRoi = useMemo(() => (laThu ? [] : poChuaCoHD(du.hd, du.po)), [du.hd, du.po, laThu]);
  const tong = ds.reduce((a, k) => ({
    gt: a.gt + k.giaTri, da: a.da + k.daTT, con: a.con + k.conLai,
    duTru: a.duTru + [...k.tuan.entries()].filter(([t]) => t.startsWith(`${nam}-`)).reduce((x, [, o]) => x + o.duTru, 0),
  }), { gt: 0, da: 0, con: 0, duTru: 0 });

  /** Dự trù vừa ghi theo hợp đồng (chưa kịp về): Tab gõ liền nhiều ô cùng dòng không đè nhau */
  const choGhi = useRef<Record<string, Record<string, number>>>({});
  useEffect(() => { choGhi.current = {}; }, [du.hd]);
  const luuO = async (k: KeHoachHD, khoaTuan: string, v: number) => {
    const dangCho = choGhi.current[k.hd.id];
    const cu = dangCho ? dangCho[khoaTuan] || 0 : k.tuan.get(khoaTuan)?.duTru || 0;
    if (cu === v) return;
    // Lần đầu gõ tay: chép lịch dự trù đang hiện (theo đợt) làm điểm xuất phát
    const m: Record<string, number> = dangCho ? { ...dangCho } : k.nguon === 'tay' ? { ...(k.hd.duTruTuan || {}) } : {};
    if (!dangCho && k.nguon !== 'tay') k.tuan.forEach((o, t) => { if (o.duTru > 0) m[t] = o.duTru; });
    if (k.nguon === 'tay' && khoaTuan === tuanNay) {
      // Ô tuần này có thể gồm phần quá hạn dồn lại: ghi đúng số người dùng gõ
      Object.keys(m).filter(t => t < tuanNay).forEach(t => delete m[t]);
    }
    if (v) m[khoaTuan] = v; else delete m[khoaTuan];
    choGhi.current[k.hd.id] = m;
    try {
      await updateDoc(doc(db, 'contracts', k.hd.id), { duTruTuan: m, duTruMoc: k.daTT });
    } catch (e) { console.error(e); showError('Không lưu được dự trù (cần quyền sửa hợp đồng).'); }
  };
  const theoDot = async (k: KeHoachHD) => {
    try { await updateDoc(doc(db, 'contracts', k.hd.id), { duTruTuan: deleteField(), duTruMoc: deleteField() }); }
    catch (e) { console.error(e); showError('Không lưu được.'); }
  };
  const luuQuyetToan = async (k: KeHoachHD, v: number) => {
    try { await updateDoc(doc(db, 'contracts', k.hd.id), v ? { giaTriQuyetToan: v } : { giaTriQuyetToan: deleteField() }); }
    catch (e) { console.error(e); showError('Không lưu được giá trị quyết toán.'); }
  };
  const doiKhoanMuc = async (k: KeHoachHD, v: string) => {
    try { await updateDoc(doc(db, 'contracts', k.hd.id), { khoanMucTC: v }); }
    catch (e) { console.error(e); showError('Không lưu được khoản mục.'); }
  };

  const nhom = (ten: string) => <th colSpan={4} className="px-2 py-1 text-center border-l border-slate-200 bg-slate-100">{ten}</th>;

  return (
    <div className="space-y-4">
      <TieuDe icon={laThu ? <ArrowDownLeft className="text-emerald-600" size={22} /> : <ArrowUpRight className="text-rose-600" size={22} />}
        ten={laThu ? 'Thu theo hợp đồng' : 'Chi theo hợp đồng'}
        mota={`Các lần ${laThu ? 'thu' : 'chi'} tự lấy từ sổ thu chi theo hợp đồng · dự trù 48 tuần năm ${nam} lấy theo đợt thanh toán trong hợp đồng · ô nền vàng sửa trực tiếp như Excel`}
        phai={
          <>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
              <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Số HĐ, đối tác, dự án…" className={`${O_NHAP} pl-8 w-56`} />
            </div>
            <select value={locDA} onChange={e => setLocDA(e.target.value)} className={O_NHAP}>
              <option value="">Tất cả dự án</option>
              {dsDA.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </>
        } />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <TheSo nhan={`Giá trị ${ds.length} hợp đồng`} so={tong.gt} />
        <TheSo nhan={laThu ? 'Đã thu' : 'Đã chi'} so={tong.da} mau={laThu ? 'text-emerald-700' : 'text-rose-600'} />
        <TheSo nhan="Còn lại" so={tong.con} mau="text-amber-700" />
        <TheSo nhan={`Dự trù ${laThu ? 'thu' : 'chi'} năm ${nam}`} so={tong.duTru} mau="text-indigo-700" />
      </div>

      <div className="bg-white overflow-auto max-h-[calc(100vh-280px)]">
        <table className="bang-excel text-left" data-bang-hd={loai}>
          <thead className="sticky top-0 z-20 bg-white text-[10px] font-black text-slate-500 uppercase">
            <tr>
              <th colSpan={laThu ? 4 : 5} className="sticky left-0 bg-white z-30" />
              <th colSpan={2} />
              {Array.from({ length: soLan }, (_, i) => <React.Fragment key={i}>{nhom(`Thanh toán lần ${i + 1}`)}</React.Fragment>)}
              <th colSpan={2} className="border-l border-slate-200" />
              {THANG.map((t, i) => <th key={t} colSpan={4} className="px-2 py-1 text-center border-l border-slate-200">{t}/{nam}</th>)}
            </tr>
            <tr className="border-b border-slate-200">
              {!laThu && <th className="px-2 py-2 sticky left-0 bg-white z-30 min-w-[150px]">Khoản mục</th>}
              <th className={`px-2 py-2 bg-white z-30 ${laThu ? 'sticky left-0' : ''}`}>Dự án</th>
              <th className="px-2 py-2 min-w-[180px]">Số hợp đồng</th>
              <th className="px-2 py-2 min-w-[160px]">{laThu ? 'Khách hàng' : 'Nhà cung cấp'}</th>
              <th className="px-2 py-2 min-w-[160px]">Diễn giải</th>
              <th className="px-2 py-2 text-right whitespace-nowrap">Giá trị HĐ</th>
              <th className="px-2 py-2 text-right whitespace-nowrap">Quyết toán</th>
              {Array.from({ length: soLan }, (_, i) => (
                <React.Fragment key={i}>
                  <th className="px-2 py-2 border-l border-slate-200">Ngày</th>
                  <th className="px-2 py-2 text-right">Số tiền</th>
                  <th className="px-2 py-2 whitespace-nowrap">Số HĐơn</th>
                  <th className="px-2 py-2 whitespace-nowrap">Số CT</th>
                </React.Fragment>
              ))}
              <th className="px-2 py-2 text-right border-l border-slate-200 whitespace-nowrap">{laThu ? 'Đã thu' : 'Đã chi'}</th>
              <th className="px-2 py-2 text-right whitespace-nowrap">Còn lại</th>
              {tuan.map(t => (
                <th key={t.khoa} className={`px-2 py-2 text-right ${t.w === 1 ? 'border-l border-slate-200' : ''} ${t.khoa === tuanNay ? 'bg-indigo-100 text-indigo-700' : ''}`}>{t.nhan}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ds.map((k, r) => (
              <tr key={k.hd.id} className="border-b border-slate-200 hover:bg-slate-100" data-hd-tc={k.hd.soHD}>
                {!laThu && (
                  <td className="px-2 py-1 sticky left-0 bg-white z-10">
                    <select value={k.hd.khoanMucTC || DONG_MAC_DINH_HD_NCC} onChange={e => doiKhoanMuc(k, e.target.value)} className={`${O_NHAP} w-full min-w-[210px] py-1`} data-km-hd>
                      {DONG_CHI.map(n => <option key={n.id} value={n.id}>{n.id} {n.ten}</option>)}
                    </select>
                  </td>
                )}
                <td className={`px-2 py-1 font-bold text-indigo-700 whitespace-nowrap ${laThu ? 'sticky left-0 bg-white z-10' : ''}`}>{k.hd.projectCode || '—'}</td>
                <td className="px-2 py-1">
                  <div className="font-bold text-slate-800">{k.hd.soHD}</div>
                  <div className="text-[10px] text-slate-500">
                    {k.nguon === 'tay' ? (
                      <button onClick={() => theoDot(k)} className="inline-flex items-center gap-1 text-amber-700 hover:underline cursor-pointer" title="Bỏ dự trù gõ tay, lấy lại theo đợt thanh toán">
                        <RotateCcw size={10} /> dự trù gõ tay · lấy lại theo đợt
                      </button>
                    ) : k.nguon === 'dot' ? `dự trù theo ${k.hd.dotTT?.length} đợt TT` : 'chưa có đợt TT'}
                    {k.chuaHan > 0 && <span className="text-rose-600"> · {tien(k.chuaHan)} chưa có hạn</span>}
                  </div>
                </td>
                <td className="px-2 py-1 text-slate-700">{k.hd.doiTacTen}</td>
                <td className="px-2 py-1 text-slate-500 max-w-[220px] truncate" title={k.hd.tenHD}>{k.hd.tenHD}</td>
                <td className="px-2 py-1 text-right whitespace-nowrap"><So v={k.giaTri} dam /></td>
                <OExcel luoi={`hd-${loai}`} r={r} c={0} choSua giaTri={Number(k.hd.giaTriQuyetToan) || 0} onLuu={v => luuQuyetToan(k, v)}
                  title="Ô nhập giá trị quyết toán — có số thì Còn lại tính theo quyết toán" className="text-right whitespace-nowrap" >
                  <So v={Number(k.hd.giaTriQuyetToan) || 0} />
                </OExcel>
                {Array.from({ length: soLan }, (_, i) => {
                  const l = k.lanTT[i];
                  return (
                    <React.Fragment key={i}>
                      <td className="px-2 py-1 border-l border-slate-200 whitespace-nowrap text-slate-600">{l ? ngayVN(l.ngay) : ''}</td>
                      <td className="px-2 py-1 text-right whitespace-nowrap">{l ? <So v={l.soTien} /> : ''}</td>
                      <td className="px-2 py-1 whitespace-nowrap text-slate-600">{l?.soHoaDon || ''}</td>
                      <td className="px-2 py-1 whitespace-nowrap text-slate-500" title={l?.soPhieu}>{l ? (l.chungTu || l.soPhieu) : ''}</td>
                    </React.Fragment>
                  );
                })}
                <td className="px-2 py-1 text-right border-l border-slate-200 whitespace-nowrap"><So v={k.daTT} mau={laThu ? 'text-emerald-700' : 'text-rose-600'} /></td>
                <td className="px-2 py-1 text-right whitespace-nowrap"><So v={k.conLai} dam mau="text-amber-700" /></td>
                {tuan.map((t, i) => {
                  const o = k.tuan.get(t.khoa);
                  const choSua = t.khoa >= tuanNay;
                  return (
                    <OExcel key={t.khoa} luoi={`hd-${loai}`} r={r} c={i + 1} choSua={choSua} khoa={choSua && !!o?.thucTe} giaTri={o?.duTru || 0} onLuu={v => luuO(k, t.khoa, v)}
                      title={o?.thucTe ? `Đã ${laThu ? 'thu' : 'chi'} thực tế theo sổ thu chi — không sửa được` : o?.quaHan ? 'Gồm dự trù quá hạn chưa thu/chi' : choSua ? 'Ô nhập dự trù' : undefined}
                      className={`text-right whitespace-nowrap min-w-[84px] ${t.khoa === tuanNay && !choSua ? 'bg-indigo-100' : ''}`}>
                      {!!o?.thucTe && <div className="text-emerald-700 font-bold">{tien(o.thucTe)}</div>}
                      {!!o?.duTru && <div className={`italic ${o.quaHan ? 'text-rose-600' : 'text-amber-700'}`}>{tien(o.duTru)}</div>}
                    </OExcel>
                  );
                })}
              </tr>
            ))}
            {!ds.length && <tr><td colSpan={60} className="px-4 py-8 text-center text-slate-500">Chưa có hợp đồng {laThu ? 'khách hàng' : 'nhà cung cấp'} đang hiệu lực.</td></tr>}
          </tbody>
          {ds.length > 0 && (
            <tfoot className="bg-slate-100 font-black">
              <tr>
                <td colSpan={laThu ? 4 : 5} className={`px-2 py-2 text-[11px] uppercase ${'sticky left-0 bg-slate-100'}`}>Tổng cộng</td>
                <td className="px-2 py-2 text-right"><So v={tong.gt} dam /></td>
                <td />
                {Array.from({ length: soLan }, (_, i) => (
                  <React.Fragment key={i}>
                    <td className="border-l border-slate-200" />
                    <td className="px-2 py-2 text-right"><So v={ds.reduce((a, k) => a + (k.lanTT[i]?.soTien || 0), 0)} /></td>
                    <td /><td />
                  </React.Fragment>
                ))}
                <td className="px-2 py-2 text-right border-l border-slate-200"><So v={tong.da} dam /></td>
                <td className="px-2 py-2 text-right"><So v={tong.con} dam /></td>
                {tuan.map(t => {
                  const v = ds.reduce((a, k) => { const o = k.tuan.get(t.khoa); return a + (o ? o.thucTe + o.duTru : 0); }, 0);
                  return <td key={t.khoa} className={`px-2 py-2 text-right ${t.khoa === tuanNay ? 'bg-indigo-100' : ''}`}><So v={v} dam /></td>;
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
        <span><span className="px-1.5 rounded-lg" style={{ background: '#fef9c3' }}>ô vàng</span> ô nhập (quyết toán, dự trù tuần tới) · Enter xuống dòng · Tab sang phải</span>
        <span><span className="px-1.5 rounded-lg" style={{ background: '#d1fae5' }}>ô xanh nhạt</span> đã {laThu ? 'thu' : 'chi'} thực tế — khoá, không gõ đè</span>
        <span><b className="text-emerald-700">1.234</b> thực tế</span>
        <span><i className="text-amber-700 font-bold">1.234</i> dự trù</span>
        <span><i className="text-rose-600 font-bold">1.234</i> quá hạn chưa {laThu ? 'thu' : 'chi'}, dồn vào tuần này</span>
        <span>Có tiền thật trong tuần thì thay số dự trù của tuần đó; khác tuần thì trừ vào ô dự trù sớm nhất</span>
      </div>

      {!laThu && poRoi.length > 0 && (
        <div className={THE} data-po-chua-hd>
          <div className="px-4 py-3 border-b border-slate-200 text-[11px] font-black text-slate-700 uppercase tracking-widest">
            Đơn hàng NCC chưa có hợp đồng ({poRoi.length}) — lập hợp đồng để theo dõi lần thanh toán và dự trù
          </div>
          <table className="w-full text-xs">
            <tbody>
              {poRoi.map(p => (
                <tr key={p.id} className="border-b border-slate-200">
                  <td className="px-4 py-1.5 font-bold text-slate-800">{p.soPO || p.soDonHang || p.soPhieu || p.id}</td>
                  <td className="px-4 py-1.5 text-indigo-700 font-bold">{p.projectCode}</td>
                  <td className="px-4 py-1.5">{p.supplierName || p.nccTen || p.tenNCC || p.supplierCode || ''}</td>
                  <td className="px-4 py-1.5 text-right"><So v={Number(p.tongTien) || 0} dam /></td>
                  <td className="px-4 py-1.5 text-slate-500">{p.status === 'received' ? 'Đã nhận hàng' : 'Đã xác nhận'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!laThu && <p className="text-[11px] text-slate-500">Khoản mục của hợp đồng NCC quyết định dự trù chi rơi vào dòng nào ở Dòng tiền tuần (mặc định {timNut(DONG_MAC_DINH_HD_NCC)?.id} {timNut(DONG_MAC_DINH_HD_NCC)?.ten}).</p>}
    </div>
  );
}
