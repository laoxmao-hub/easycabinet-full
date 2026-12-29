/**
 * HỒ SƠ KỸ THUẬT GỬI XƯỞNG ĐỐI TÁC — như "Hồ sơ kỹ thuật theo phần" của Lệnh sản xuất xưởng mình.
 * Mỗi đơn xưởng đối tác có các phần: Bản vẽ 3D, Shop drawings, Bản vẽ lắp ráp, Checklist, BOM, File CNC, Tài liệu khác.
 * Bên mình (người lập đơn / kỹ thuật / admin) tải lên, gỡ; tài khoản xưởng chỉ xem, tải về. Tệp lưu ở kho tệp kỹ thuật.
 */
import { useRef, useState } from 'react';
import { Cuboid, FileSearch, FolderOpen, Loader2, Upload, X } from 'lucide-react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { useQuyen } from '../lib/phanQuyen';
import { luuFileKyThuat } from '../lib/engineeringStorage';
import { laMoHinh3D } from '../lib/engineeringData';
import { capNhatHoSoKT, PHAN_HS_XDT, useDonXuong, useLaDoiTac, useXuongDoiTac, type DonXuong, type TepHS } from '../lib/xuongDoiTac';

interface Props {
  projectCode: string;
  /** id các đơn có cấu kiện trong dự án (lấy từ thẻ xuongDoiTac của cấu kiện) */
  donIds: string[];
  /** Mở tệp: 3D mở trình xem trong app, loại khác xem / tải */
  onMo: (f: { id: string; name: string }, nhan: string, la3D: boolean) => void;
}

function PhanHoSo({ d, phan, sua, onMo }: { d: DonXuong; phan: typeof PHAN_HS_XDT[number]; sua: boolean; onMo: Props['onMo'] }) {
  const { user, userProfile } = useAuth();
  const { showError, showSuccess } = useAlert();
  const xuong = useXuongDoiTac().find(x => x.id === d.xuongId);
  const ref = useRef<HTMLInputElement>(null);
  const [dang, setDang] = useState(false);
  const ds = d.hoSoKT?.[phan.key] || [];
  const ten = userProfile?.ten_that || user?.displayName || '';
  const tai = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setDang(true);
    const moi: TepHS[] = [];
    for (const f of Array.from(fs)) {
      try { const r = await luuFileKyThuat(f); moi.push({ id: r.id, name: r.name, fileId: r.id, size: r.size, boi: ten, luc: new Date().toISOString() }); }
      catch { showError(`Không tải lên được ${f.name}.`); }
    }
    try {
      if (moi.length) { await capNhatHoSoKT(d, phan.key, [...ds, ...moi], ten, xuong); showSuccess(`Đã tải lên ${moi.length} tệp ${phan.ten} — đã báo xưởng.`); }
    } catch (e) { console.error(e); showError('Không lưu được hồ sơ.'); }
    setDang(false);
  };
  const go = async (t: TepHS) => {
    try { await capNhatHoSoKT(d, phan.key, ds.filter(x => x.id !== t.id), ten, xuong); } catch (e) { console.error(e); showError('Không gỡ được tệp.'); }
  };
  return (
    <div className={`rounded-lg border p-2.5 flex flex-col gap-1.5 ${ds.length ? 'border-emerald-200 bg-white' : 'border-slate-200 bg-slate-100'}`} data-phan-hs={phan.key}>
      <div className="flex items-center gap-1.5">
        {phan.key === 'mo_hinh_3d' ? <Cuboid size={13} className="text-violet-600" /> : <FileSearch size={13} className="text-slate-500" />}
        <span className="text-[11px] font-black text-slate-700">{phan.ten}</span>
        <span className={`ml-auto text-[10px] font-black ${ds.length ? 'text-emerald-700' : 'text-slate-400'}`}>{ds.length}</span>
        {sua && (
          <button type="button" onClick={() => ref.current?.click()} disabled={dang} title={`Tải lên ${phan.ten}`} data-tai-hs={phan.key}
            className="p-1 rounded-lg text-indigo-600 hover:bg-indigo-100 cursor-pointer disabled:opacity-50">
            {dang ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
          </button>
        )}
        <input ref={ref} type="file" multiple className="hidden" accept={phan.key === 'mo_hinh_3d' ? '.glb,.gltf,.pdf,image/*' : undefined}
          onChange={e => { tai(e.target.files); e.target.value = ''; }} data-input-hs={phan.key} />
      </div>
      {!ds.length && <span className="text-[10px] text-slate-400">{phan.goiY}</span>}
      {ds.map(t => (
        <span key={t.id} className="inline-flex items-center gap-1 text-[11px] text-slate-700" title={`${t.boi} · ${new Date(t.luc).toLocaleString('vi-VN')}`}>
          <button type="button" onClick={() => onMo({ id: t.fileId, name: t.name }, `${phan.ten} · ${d.soDon}`, laMoHinh3D({ name: t.name } as any))}
            className="truncate max-w-[200px] text-left hover:text-indigo-700 hover:underline cursor-pointer">{t.name}</button>
          {sua && <button type="button" onClick={() => go(t)} title="Gỡ tệp" className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"><X size={10} /></button>}
        </span>
      ))}
    </div>
  );
}

export default function HoSoKyThuatXDT({ projectCode, donIds, onMo }: Props) {
  const quyen = useQuyen();
  const { laDoiTac } = useLaDoiTac();
  const { ds } = useDonXuong();
  const dsDon = ds.filter(d => d.projectCode === projectCode && (donIds.includes(d.id)) && d.trangThai !== 'huy');
  // Bên mình: người lập đơn xưởng đối tác, kỹ thuật, admin tải lên; xưởng chỉ xem
  const sua = !laDoiTac && (quyen.laAdmin || quyen.duocDuyet('lap_don_xdt') || quyen.duocVaoTab('engineering'));
  if (!dsDon.length) return null;
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-3 flex flex-col gap-3" data-ho-so-kt-xdt>
      {dsDon.map(d => {
        const so = PHAN_HS_XDT.reduce((a, p) => a + (d.hoSoKT?.[p.key]?.length ? 1 : 0), 0);
        return (
          <div key={d.id} className="flex flex-col gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <FolderOpen size={14} className="text-lime-700" />
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Hồ sơ kỹ thuật theo phần</span>
              <span className="text-xs font-black text-slate-800">{`${d.soDon} · ${d.xuongTen}`}</span>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg ${so ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{`${so}/${PHAN_HS_XDT.length} phần có tệp`}</span>
              {!sua && !laDoiTac && <span className="text-[10px] text-slate-400">Chỉ người lập đơn xưởng đối tác / kỹ thuật tải lên được</span>}
              {laDoiTac && <span className="text-[10px] text-slate-500">Bấm tên tệp để xem / tải về</span>}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2">
              {PHAN_HS_XDT.map(p => <PhanHoSo key={p.key} d={d} phan={p} sua={sua} onMo={onMo} />)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
