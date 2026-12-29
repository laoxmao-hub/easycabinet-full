/**
 * BÁO CÁO TÀI CHÍNH (trước là "Danh mục") — 2 tab:
 *  - Báo cáo tài chính: KQKD mã 01–60, thuế TNDN, khai thuế quý, theo dự án, lưu chuyển, số dư đầu kỳ (FinancialReportScreen)
 *  - Khoản mục quản trị: cây khoản mục theo sheet "Danh mục" của file 2027, mỗi dòng con là một mã DT/CP
 */
import { BarChart3, ListTree, Search } from 'lucide-react';
import FinancialReportScreen from '../screens/FinancialReportScreen';
import React, { useMemo, useState } from 'react';
import { timKhoanMuc } from '../lib/financeCodes';
import { CAY_QT, type NutQT } from './khoanMucQT';
import { laTienThat, type useDuLieuTC } from './duLieu';
import { O_NHAP, So, TieuDe } from './ui';

const TAB_BC = [['bao_cao', 'Báo cáo tài chính'], ['khoan_muc', 'Khoản mục quản trị']] as const;

type DuLieu = ReturnType<typeof useDuLieuTC>;
const PHAN_BO: Record<string, string> = { du_an: 'Dự án', xuong: 'Xưởng', vp: 'Văn phòng', cty: 'Công ty', tu_do: 'Tự chọn' };

export default function ManDanhMuc({ du, nam }: { du: DuLieu; nam: number }) {
  const [tab, setTab] = useState<'bao_cao' | 'khoan_muc'>('bao_cao');
  const [tim, setTim] = useState('');
  const theoMa = useMemo(() => {
    const m = new Map<string, { so: number; n: number }>();
    du.gd.forEach(g => {
      if (!laTienThat(g) || !(g.ngay || '').startsWith(`${nam}-`)) return;
      const x = m.get(g.khoanMuc) || { so: 0, n: 0 };
      x.so += Number(g.soTien) || 0; x.n += 1;
      m.set(g.khoanMuc, x);
    });
    return m;
  }, [du.gd, nam]);
  const t = tim.trim().toLowerCase();
  const khop = (n: NutQT): boolean => !t || `${n.id} ${n.ten}`.toLowerCase().includes(t)
    || (n.ma || []).some(m => `${m} ${timKhoanMuc(m)?.name || ''}`.toLowerCase().includes(t)) || (n.con || []).some(khop);
  const tongNut = (n: NutQT): number => (n.con ? n.con.reduce((a, c) => a + tongNut(c), 0) : (n.ma || []).reduce((a, m) => a + (theoMa.get(m)?.so || 0), 0));

  const hang = (n: NutQT): React.ReactNode[] => {
    if (!khop(n)) return [];
    const kq: React.ReactNode[] = [(
      <tr key={n.id} className={`border-b border-slate-200 ${n.con ? 'bg-slate-100' : ''}`} data-nut-qt={n.id}>
        <td className="px-3 py-1.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">{/^T\d/.test(n.id) ? '' : n.id}</td>
        <td className={`px-3 py-1.5 ${n.con ? 'font-black text-slate-800' : 'font-bold text-slate-700'}`} style={{ paddingLeft: 12 + n.cap * 16 }}>{n.ten}</td>
        <td /><td /><td />
        <td className="px-3 py-1.5 text-right"><So v={tongNut(n)} dam={!!n.con} /></td>
      </tr>
    )];
    (n.ma || []).forEach(m => {
      const k = timKhoanMuc(m);
      kq.push(
        <tr key={`${n.id}-${m}`} className="border-b border-slate-200 text-slate-600" data-ma-qt={m}>
          <td />
          <td className="px-3 py-1" style={{ paddingLeft: 28 + n.cap * 16 }}>
            <span className="font-mono font-bold text-indigo-700 mr-2">{m}</span>{k?.name || '(mã không có trong danh mục)'}
          </td>
          <td className="px-3 py-1 text-[11px]">{k?.maSo ? `KQKD ${k.dong || k.maSo}` : k ? 'Ngoài KQKD' : ''}</td>
          <td className="px-3 py-1 text-[11px]">{k ? PHAN_BO[k.phanBo] : ''}</td>
          <td className="px-3 py-1 text-[11px] text-right">{theoMa.get(m)?.n || ''}</td>
          <td className="px-3 py-1 text-right text-[11px]"><So v={theoMa.get(m)?.so || 0} /></td>
        </tr>,
      );
    });
    (n.con || []).forEach(c => kq.push(...hang(c)));
    return kq;
  };

  const chonTab = (
    <div className="flex rounded-lg border border-slate-200 overflow-hidden bg-white w-fit" data-tab-bao-cao>
      {TAB_BC.map(([k, t]) => (
        <button key={k} onClick={() => setTab(k)} data-tab-bc={k}
          className={`flex items-center gap-1.5 px-4 py-2 text-[11px] font-black uppercase cursor-pointer ${tab === k ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          {k === 'bao_cao' ? <BarChart3 size={14} /> : <ListTree size={14} />} {t}
        </button>
      ))}
    </div>
  );
  if (tab === 'bao_cao') return <div className="space-y-4">{chonTab}<FinancialReportScreen namMacDinh={nam} /></div>;

  return (
    <div className="space-y-4">
      {chonTab}
      <TieuDe icon={<ListTree className="text-indigo-600" size={22} />} ten="Khoản mục quản trị"
        mota="Cây khoản mục theo file 2027 (3 khoản thu · I TSCĐ · II Vận hành · III NVL · IV Trả nợ gốc). Phiếu vẫn ghi theo mã DT/CP — mỗi chi phí một mã, báo cáo thuế KQKD giữ nguyên."
        phai={<div className="relative"><Search size={14} className="absolute left-2.5 top-2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm mã, tên khoản mục…" className={`${O_NHAP} pl-8 w-64`} /></div>} />
      <div className="bg-white overflow-x-auto">
        <table className="bang-excel w-full text-left" data-bang-danh-muc>
          <thead className="text-[10px] font-black text-slate-500 uppercase border-b border-slate-200">
            <tr>
              <th className="px-3 py-2 w-20">STT</th><th className="px-3 py-2">Khoản mục / mã DT-CP</th>
              <th className="px-3 py-2 w-40">Chỉ tiêu thuế</th><th className="px-3 py-2 w-28">Phân bổ</th>
              <th className="px-3 py-2 w-20 text-right">Số phiếu</th><th className="px-3 py-2 w-36 text-right">Thực tế {nam}</th>
            </tr>
          </thead>
          <tbody>{CAY_QT.flatMap(hang)}</tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">Không vào dòng tiền: bút toán không dùng tiền (khấu hao, dự phòng, trích quỹ — tài khoản BT) và chuyển tiền nội bộ giữa tài khoản (CKNB / NKNB).</p>
    </div>
  );
}
