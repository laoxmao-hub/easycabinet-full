/**
 * TỔNG HỢP TÌNH TRẠNG CÁC BỘ PHẬN LIÊN QUAN SẢN XUẤT — hiện ở đầu màn Kế hoạch.
 *
 * Mỗi dự án đang chạy một dòng, mỗi bộ phận một cột, số liệu đọc trực tiếp từ dữ liệu của bộ phận đó:
 *  Dự án (WBS) · Kỹ thuật (BOM, bản vẽ SX, hồ sơ cấu kiện) · Đề nghị vật tư · Mua hàng (ĐNMH 2 bước, PO)
 *  · Kho (nhận hàng theo PO) · Lệnh sản xuất · Giao nhận công trường.
 * Cột "Đang chờ" chỉ ra khâu đầu tiên còn vướng để Kế hoạch đôn đốc đúng bộ phận.
 */
import { collection, onSnapshot } from 'firebase/firestore';
import { Activity, ChevronDown, ChevronRight, Search } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { canLenhSX, demMucNhaMay, khongCanLenh } from '../lib/canLenhSX';
import { db } from '../lib/firebase';
import { useDuLieuSanXuat } from '../lib/engineeringData';
import { laChoBaoGia, laChoDuyetBG } from '../lib/trangThaiMuaHang';

type O = { text: string; cls: string; phu?: string; xong?: boolean; vuong?: string };

const XANH = 'bg-emerald-100 text-emerald-700';
const VANG = 'bg-amber-100 text-amber-700';
const CAM = 'bg-orange-100 text-orange-700';
const XAM = 'bg-slate-200 text-slate-600';
const TIM = 'bg-indigo-100 text-indigo-700';

const NHAN_BAN_VE: Record<string, [string, string]> = {
  chua_co: ['Chưa dựng', XAM], dang_dung: ['Đang dựng', TIM], cho_kiem: ['Chờ quản lý kiểm', VANG],
  can_sua: ['Cần sửa', 'bg-rose-100 text-rose-700'], da_duyet: ['Đã duyệt', XANH],
};

const useBang = (ten: string) => {
  const [ds, setDs] = useState<any[]>([]);
  useEffect(() => onSnapshot(collection(db, ten), s => setDs(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))), () => setDs([])), [ten]);
  return ds;
};

const TongHopBoPhan: React.FC = () => {
  const duAn = useBang('projectConfigs');
  const dnvt = useBang('supplyRequests');
  const dnmh = useBang('purchaseRequests');
  const po = useBang('purchaseOrders');
  const bom = useBang('materialBOM');
  const gnct = useBang('siteDeliveries');
  const boqAll = useBang('projectBOQ');
  const mucNhaMayDA = useMemo(() => demMucNhaMay(boqAll), [boqAll]);
  const { cuaDuAn } = useDuLieuSanXuat();
  const [mo, setMo] = useState(true);
  const [tim, setTim] = useState('');
  const [chiVuong, setChiVuong] = useState(false);

  const hang = useMemo(() => duAn.filter(d => d.projectCode && !d.isCompleted).map(d => {
    const ma = d.projectCode as string;
    const o: Record<string, O> = {};

    // Dự án
    o.duAn = d.wbsChotBoi ? { text: 'WBS đã chốt', cls: XANH, xong: true } : { text: 'Chưa chốt WBS', cls: VANG, vuong: 'Dự án chốt WBS' };

    // Kỹ thuật
    const bomDA = bom.filter(b => b.projectCode === ma && (b.bomLoai === 'tam' || b.bomLoai === 'chinh'));
    const coChinh = bomDA.some(b => b.bomLoai === 'chinh');
    const sx = cuaDuAn(ma);
    const [bvTen] = NHAN_BAN_VE[sx.banVe?.trangThai] || NHAN_BAN_VE.chua_co;
    o.kyThuat = {
      text: coChinh ? 'BOM chính' : bomDA.length ? 'BOM tạm' : 'Chưa có BOM',
      cls: coChinh ? XANH : bomDA.length ? TIM : XAM,
      phu: `Bản vẽ SX: ${bvTen}${sx.tong ? ` · hồ sơ ${sx.daPhatHanh}/${sx.tong}` : ''}`,
      xong: coChinh && sx.banVe?.trangThai === 'da_duyet',
      vuong: !bomDA.length ? 'Kỹ thuật phát hành BOM' : sx.banVe?.trangThai !== 'da_duyet' ? `Kỹ thuật: bản vẽ SX ${bvTen.toLowerCase()}` : undefined,
    };

    // Đề nghị vật tư
    const vt = dnvt.filter(x => x.projectCode === ma);
    const vtCho = vt.filter(x => x.status === 'pending').length;
    o.dnvt = !vt.length
      ? { text: bomDA.length ? 'Chưa lập' : '—', cls: bomDA.length ? VANG : XAM, vuong: bomDA.length ? 'Kế hoạch lập ĐNVT' : undefined }
      : vtCho ? { text: `${vtCho} chờ duyệt`, cls: VANG, phu: `${vt.length} phiếu`, vuong: 'Duyệt ĐNVT' }
      : { text: `${vt.filter(x => x.status === 'approved').length} đã duyệt`, cls: XANH, phu: `${vt.length} phiếu`, xong: true };

    // Mua hàng
    const mh = dnmh.filter(x => x.projectCode === ma && !x.biTuChoi && x.status !== 'rejected');
    const bg = mh.filter(laChoBaoGia).length, dbg = mh.filter(laChoDuyetBG).length;
    const poDA = po.filter(x => x.projectCode === ma);
    const poChoGui = poDA.filter(x => x.status === 'issued').length;
    o.muaHang = !mh.length
      ? { text: vt.some(x => x.status === 'approved') ? 'Chưa lập ĐNMH' : '—', cls: vt.some(x => x.status === 'approved') ? VANG : XAM, vuong: vt.some(x => x.status === 'approved') ? 'Mua hàng lập ĐNMH' : undefined }
      : bg ? { text: `${bg} chờ báo giá`, cls: VANG, phu: dbg ? `${dbg} chờ duyệt báo giá` : `${poDA.length} PO`, vuong: 'Mua hàng: chờ báo giá' }
      : dbg ? { text: `${dbg} chờ duyệt báo giá`, cls: CAM, phu: `${poDA.length} PO`, vuong: 'Duyệt báo giá ĐNMH' }
      : poChoGui ? { text: `${poChoGui} PO chờ gửi NCC`, cls: TIM, phu: `${poDA.length} PO`, vuong: 'Mua hàng gửi PO cho NCC' }
      : { text: poDA.length ? `${poDA.length} PO đã đặt` : `${mh.length} ĐNMH`, cls: poDA.length ? XANH : TIM, phu: `${poDA.filter(x => x.status === 'confirmed' || x.status === 'received').length}/${poDA.length} NCC xác nhận`, xong: poDA.length > 0 };

    // Kho
    const daNhan = poDA.filter(x => x.status === 'received');
    const choNhan = poDA.filter(x => x.status === 'confirmed').length;
    o.kho = !poDA.length ? { text: '—', cls: XAM }
      : daNhan.length === poDA.length ? { text: daNhan.some(x => x.nhanThieu) ? 'Nhận đủ PO · có thiếu' : 'Đã nhận đủ', cls: daNhan.some(x => x.nhanThieu) ? VANG : XANH, xong: true }
      : { text: `Nhận ${daNhan.length}/${poDA.length} PO`, cls: choNhan ? VANG : TIM, phu: choNhan ? `${choNhan} PO chờ kho nhận` : 'chờ NCC giao', vuong: choNhan ? 'Kho nhận hàng' : undefined };

    // Lệnh sản xuất
    o.lenhSX = d.sanXuatBatDauLuc ? { text: 'Đã duyệt · đang SX', cls: XANH, phu: d.sanXuatBatDauLuc, xong: true }
      : d.donHangSXLuc ? { text: 'Chờ duyệt lệnh', cls: VANG, phu: `lập ${d.donHangSXLuc}`, vuong: 'Duyệt lệnh sản xuất' }
      : khongCanLenh(d, mucNhaMayDA) ? { text: 'Không cần lệnh', cls: XAM, phu: 'không có đầu mục Nhà máy' }
      : canLenhSX(d, mucNhaMayDA) ? { text: 'Đã báo Kế hoạch', cls: VANG, phu: d.thongBaoLenhSX?.luc, vuong: 'Kế hoạch lập lệnh SX' }
      : { text: 'Chưa lập lệnh', cls: XAM };

    // Giao nhận công trường
    const gn = gnct.filter(x => x.projectCode === ma);
    const gnCho = gn.filter(x => x.trangThai === 'cho_qlda' || x.trangThai === 'cho_ceo').length;
    o.congTruong = !gn.length ? { text: '—', cls: XAM }
      : { text: `${gn.length} phiếu giao nhận`, cls: gnCho ? VANG : XANH, phu: gnCho ? `${gnCho} chờ duyệt ngoài WBS` : 'đã ghi nhận' };

    const thuTu = ['duAn', 'kyThuat', 'dnvt', 'muaHang', 'kho', 'lenhSX'];
    const vuong = thuTu.map(k => o[k].vuong).find(Boolean) || '';
    return { ma, ten: d.projectName || '', o, vuong };
  }).sort((a, b) => Number(!a.vuong) - Number(!b.vuong) || a.ma.localeCompare(b.ma)), [duAn, dnvt, dnmh, po, bom, gnct, cuaDuAn, mucNhaMayDA]);

  const dsLoc = hang.filter(h => (!chiVuong || h.vuong) && (!tim || `${h.ma} ${h.ten}`.toLowerCase().includes(tim.toLowerCase())));
  const COT: Array<[string, string]> = [['duAn', 'Dự án'], ['kyThuat', 'Kỹ thuật'], ['dnvt', 'Đề nghị vật tư'], ['muaHang', 'Mua hàng'], ['kho', 'Kho'], ['lenhSX', 'Lệnh sản xuất'], ['congTruong', 'Công trường']];

  const o = (x: O, extra?: string) => (
    <div className="space-y-0.5">
      <span className={`inline-block text-[10px] font-black px-2 py-0.5 rounded-lg whitespace-nowrap ${x.cls}`}>{x.text}</span>
      {x.phu && <div className={`text-[10px] leading-snug ${extra || 'text-slate-500'}`}>{x.phu}</div>}
    </div>
  );

  return (
    <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden" id="tong-hop-bo-phan">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center gap-3">
        <button onClick={() => setMo(!mo)} className="flex items-center gap-2 text-left cursor-pointer">
          {mo ? <ChevronDown size={16} className="text-slate-500" /> : <ChevronRight size={16} className="text-slate-500" />}
          <Activity size={18} className="text-indigo-600" />
          <span>
            <span className="block text-sm font-black text-slate-800 uppercase tracking-tight">Tình trạng các bộ phận liên quan sản xuất</span>
            <span className="block text-[11px] text-slate-500">{hang.length} dự án đang chạy · {hang.filter(h => h.vuong).length} dự án đang chờ một khâu</span>
          </span>
        </button>
        {mo && (
          <div className="lg:ml-auto flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
              <input type="checkbox" checked={chiVuong} onChange={e => setChiVuong(e.target.checked)} className="w-3.5 h-3.5 accent-indigo-600" /> Chỉ dự án đang vướng
            </label>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm dự án…"
                className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 outline-none focus:border-indigo-600 w-44" />
            </div>
          </div>
        )}
      </div>
      {mo && (dsLoc.length === 0 ? (
        <p className="text-xs text-slate-500 text-center py-8">{hang.length ? 'Không có dự án phù hợp.' : 'Chưa có dự án đang chạy.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1100px]">
            <thead className="bg-slate-100">
              <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                <th className="px-3 py-2 w-40">Dự án</th>
                {COT.map(([k, t]) => <th key={k} className="px-3 py-2">{t === 'Dự án' ? 'WBS' : t}</th>)}
                <th className="px-3 py-2 w-44">Đang chờ</th>
              </tr>
            </thead>
            <tbody>
              {dsLoc.map(h => (
                <tr key={h.ma} className="border-t border-slate-200 align-top">
                  <td className="px-3 py-2.5">
                    <div className="text-xs font-black text-indigo-700">{h.ma}</div>
                    <div className="text-[11px] text-slate-600 truncate max-w-[150px]" title={h.ten}>{h.ten}</div>
                  </td>
                  {COT.map(([k]) => <td key={k} className="px-3 py-2.5">{o(h.o[k])}</td>)}
                  <td className="px-3 py-2.5">
                    {h.vuong
                      ? <span className="text-[11px] font-bold text-rose-700">{h.vuong}</span>
                      : <span className="text-[11px] font-bold text-emerald-700">Không vướng</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
};

export default TongHopBoPhan;
