/**
 * CHỌN VẬT TƯ THEO CẤU TRÚC DANH MỤC — Nhóm → Phân nhóm → Vật tư, có ô tìm và nút "Thêm vật tư mới".
 * FormThemVatTu: thêm vật tư mới vào Danh mục vật tư đúng cấu trúc (nhóm, mã nhóm, phân nhóm, quy cách, ĐVT…).
 * Dùng ở: đề nghị vật tư công trường (Scope thi công), BOM tạm / BOM của kỹ thuật.
 */
import { Loader2, Plus, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import {
  FORM_VAT_TU_RONG, goiYMaVatTu, loiVatTuMoi, nhomCua, themVatTu, type FormVatTuMoi, type VatTuDM,
} from '../lib/danhMucVatTu';
import { LOAI_KHO } from '../lib/loaiKho';
import { OTimVatTu } from './OTimVatTu';
import { ThanhLocVatTu, useBoLocVatTu } from './ThanhLocVatTu';
import { maVatTuHienThi } from '../lib/maVatTuHienThi';
import MaVatTuCopy from './MaVatTuCopy';

const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

/* ------------------------------------------------------------------ */
export const ChonVatTu: React.FC<{
  ds: VatTuDM[];
  value: string;
  onChange: (v: VatTuDM | null) => void;
  /** Mở form thêm vật tư mới (đã chọn sẵn nhóm / phân nhóm / chữ đang tìm) */
  onThemMoi?: (goiY: Partial<FormVatTuMoi>) => void;
  disabled?: boolean;
}> = ({ ds, value, onChange, onThemMoi, disabled }) => {
  const chon = ds.find(v => v.code === value);
  // Cùng bộ lọc với Danh Mục Vật Tư trung tâm: Nhóm · Phân nhóm · Loại kho · Thương hiệu
  const { boLoc, setBoLoc, dsLoc } = useBoLocVatTu(ds);
  const nhom = boLoc.nhom;

  return (
    <div className="flex flex-col gap-1.5 flex-1 min-w-0">
      <ThanhLocVatTu ds={ds} boLoc={boLoc} onChange={setBoLoc} />
      <OTimVatTu ds={dsLoc} dsToanBo={ds} anBoLoc value={value} onChange={v => onChange(v ? (ds.find(x => x.code === v.code) || null) : null)} disabled={disabled}
        tenLa={chon?.name}
        placeholder={nhom || boLoc.hang || boLoc.loai ? `Gõ mã, tên, quy cách… (${dsLoc.length} mã)` : `Gõ mã, tên, quy cách… (${ds.length} mã)`} />
      {chon && (
        <div className="text-[11px] text-slate-600 px-1">
          <MaVatTuCopy ma={maVatTuHienThi(chon.code)} className="font-mono text-slate-800 font-bold" iconSize={11} /> — {chon.name}{chon.quyCach ? ` · ${chon.quyCach}` : ''}{chon.brand || chon.maThuongHieu ? ` · ${[chon.maThuongHieu, chon.brand].filter(Boolean).join(' ')}` : ''} · {chon.unit || '—'}
          <span className="text-slate-400"> · {chon.category}{chon.phanNhom ? ` › ${chon.phanNhom}` : ''}</span>
        </div>
      )}
      {onThemMoi && !disabled && (
        <button type="button" onClick={() => onThemMoi({ category: boLoc.nhom, maNhom: nhomCua(ds).find(x => x.ten === boLoc.nhom)?.maNhom || '', phanNhom: chon ? '' : boLoc.phanNhom })}
          className="self-start flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer">
          <Plus size={12} /> Chưa có trong danh mục? Thêm vật tư mới{nhom ? ` vào nhóm ${nhom}` : ''}
        </button>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
export const FormThemVatTu: React.FC<{
  ds: VatTuDM[];
  goiY?: Partial<FormVatTuMoi>;
  taoTu: 'cong_truong' | 'ky_thuat' | 'khac';
  /** Dự án đang làm (khi kỹ thuật thêm vật tư từ BOM dự án) — lưu kèm mã để thủ kho biết khi duyệt */
  duAnTao?: { code: string; name?: string };
  onClose: () => void;
  onXong: (v: VatTuDM) => void;
}> = ({ ds, goiY, taoTu, duAnTao, onClose, onXong }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const dsNhom = useMemo(() => nhomCua(ds), [ds]);
  const [f, setF] = useState<FormVatTuMoi>({ ...FORM_VAT_TU_RONG, ...goiY });
  const [nhomMoi, setNhomMoi] = useState(!!goiY?.category && !dsNhom.some(g => g.ten === goiY.category));
  const [maTuSua, setMaTuSua] = useState(!!goiY?.code);
  const [dangLuu, setDangLuu] = useState(false);
  const g = dsNhom.find(x => x.ten === f.category);
  const donVi = useMemo(() => [...new Set(ds.map(v => v.unit).filter(Boolean))].sort(), [ds]);
  const thuongHieu = useMemo(() => [...new Set(ds.map(v => v.brand).filter(Boolean))].sort(), [ds]);
  const quyCach = useMemo(() => [...new Set(ds.filter(v => v.category === f.category).map(v => v.quyCach).filter(Boolean))].sort(), [ds, f.category]);
  const dat = (p: Partial<FormVatTuMoi>) => setF(x => {
    const y = { ...x, ...p };
    if (!maTuSua && (p.name !== undefined || p.quyCach !== undefined || p.maNhom !== undefined || p.category !== undefined)) y.code = y.name ? goiYMaVatTu(y.maNhom, y.name, y.quyCach, ds) : '';
    return y;
  });
  useEffect(() => { if (!maTuSua && f.name) setF(x => ({ ...x, code: goiYMaVatTu(x.maNhom, x.name, x.quyCach, ds) })); }, []);
  // Mẫu vật tư cùng nhóm — để người thêm đặt tên, quy cách theo đúng lối của nhóm
  const mau = ds.filter(v => v.category === f.category).slice(0, 3);
  // Kỹ thuật thêm vật tư mới từ BOM: bắt buộc có link sản phẩm để kho và mua hàng kiểm tra
  const batBuocLink = taoTu === 'ky_thuat';
  const loi = loiVatTuMoi(f, ds, { batBuocLink });

  const luu = async () => {
    if (loi.length) return showError(loi.join('\n'), 'Chưa đúng cấu trúc danh mục');
    setDangLuu(true);
    try {
      const v = await themVatTu({ ...f, ...(duAnTao?.code ? { duAnTao } : {}) }, userProfile?.ten_that || user?.displayName || '', taoTu);
      showSuccess(`Đã thêm ${v.code} — ${v.name} vào Danh mục vật tư (nhóm ${v.category}).`);
      onXong(v);
    } catch (e) { console.error(e); showError('Không thêm được vật tư.'); }
    finally { setDangLuu(false); }
  };

  return (
    <div className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-slate-900/60" onClick={onClose} />
      <div className="relative bg-white w-full max-h-full overflow-y-auto rounded-lg border border-slate-200 shadow-2xl cua-so-lon">
        <div className="sticky top-0 bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between z-10">
          <div>
            <h3 className="text-base font-black text-slate-900 uppercase tracking-tight">Thêm vật tư vào danh mục</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">Theo cấu trúc Danh mục vật tư: Nhóm → Phân nhóm → Vật tư · kho / mua hàng sẽ rà soát mã mới</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={nhanCls}>Nhóm vật tư *</label>
              {nhomMoi ? (
                <div className="flex gap-2">
                  <input value={f.category} onChange={e => dat({ category: e.target.value })} placeholder="Tên nhóm mới" className={inputCls} />
                  <button onClick={() => { setNhomMoi(false); dat({ category: '', maNhom: '', phanNhom: '' }); }} className="shrink-0 px-3 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Chọn có sẵn</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <select value={f.category} onChange={e => { const x = dsNhom.find(n => n.ten === e.target.value); dat({ category: e.target.value, maNhom: x?.maNhom || '', phanNhom: '' }); }} className={inputCls}>
                    <option value="">— Chọn nhóm —</option>
                    {dsNhom.map(n => <option key={n.ten} value={n.ten}>{n.maNhom ? `${n.maNhom} · ` : ''}{n.ten}</option>)}
                  </select>
                  <button onClick={() => { setNhomMoi(true); dat({ category: '', maNhom: '', phanNhom: '' }); }} className="shrink-0 px-3 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Nhóm mới</button>
                </div>
              )}
            </div>
            <div>
              <label className={nhanCls}>Mã nhóm</label>
              <input value={f.maNhom} disabled={!nhomMoi && !!g?.maNhom} onChange={e => dat({ maNhom: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                placeholder="VD: VCN, PK" className={`${inputCls} font-mono disabled:bg-slate-100`} />
            </div>
            <div>
              <label className={nhanCls}>Phân nhóm</label>
              <input list="dl_phan_nhom" value={f.phanNhom} onChange={e => dat({ phanNhom: e.target.value })} placeholder={g?.phanNhom.length ? 'Chọn hoặc nhập' : 'Tuỳ chọn'} className={inputCls} />
              <datalist id="dl_phan_nhom">{(g?.phanNhom || []).map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div className="sm:col-span-2">
              <label className={nhanCls}>Tên vật tư *</label>
              <input value={f.name} onChange={e => dat({ name: e.target.value })} placeholder="VD: Ván dăm 18mm phủ Laminate 2 mặt" className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Quy cách</label>
              <input list="dl_quy_cach" value={f.quyCach} onChange={e => dat({ quyCach: e.target.value })} placeholder="VD: 1220×2440×18" className={inputCls} />
              <datalist id="dl_quy_cach">{quyCach.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className={nhanCls}>Bề mặt / vật liệu</label>
              <input value={f.beMat} onChange={e => dat({ beMat: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Khổ / kích thước</label>
              <input value={f.khoKichThuoc} onChange={e => dat({ khoKichThuoc: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Đơn vị tính *</label>
              <input list="dl_dvt" value={f.unit} onChange={e => dat({ unit: e.target.value })} placeholder="Tấm, m², Cái…" className={inputCls} />
              <datalist id="dl_dvt">{donVi.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className={nhanCls}>Tên thương hiệu</label>
              <input list="dl_th" value={f.brand} onChange={e => dat({ brand: e.target.value })} placeholder="Mộc Phát, An Cường…" className={inputCls} />
              <datalist id="dl_th">{thuongHieu.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className={nhanCls}>Mã thương hiệu</label>
              <input value={f.maThuongHieu || ''} onChange={e => dat({ maThuongHieu: e.target.value })} placeholder="Mã màu / mã hàng của hãng, VD 250SH" className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Loại kho</label>
              <select value={f.loaiKho} onChange={e => dat({ loaiKho: e.target.value })} className={inputCls}>
                {LOAI_KHO.map(l => <option key={l.ma} value={l.ma}>{l.tenNgan}</option>)}
              </select>
            </div>
            <div>
              <label className={nhanCls}>Mã vật tư *</label>
              <input value={f.code} onChange={e => { setMaTuSua(true); setF(x => ({ ...x, code: e.target.value.toUpperCase().replace(/\s/g, '') })); }} className={`${inputCls} font-mono font-black`} />
              <p className="text-[10px] text-slate-400 mt-1">Gợi ý theo mã nhóm + tên / quy cách, sửa được.</p>
            </div>
            <div className="sm:col-span-3">
              <label className={nhanCls}>Link sản phẩm {batBuocLink ? '*' : ''}</label>
              <input value={f.linkSanPham || ''} onChange={e => dat({ linkSanPham: e.target.value })}
                placeholder="Dán link sản phẩm (website nhà cung cấp, Shopee, Tiki…)" className={inputCls} data-link-san-pham-vat-tu />
              {batBuocLink && <p className="text-[10px] text-slate-400 mt-1">Bắt buộc khi Kỹ thuật thêm vật tư mới từ BOM — kho và mua hàng dùng link này để kiểm tra vật tư.</p>}
            </div>
          </div>
          {mau.length > 0 && (
            <div className="rounded-lg border border-slate-200 px-3 py-2">
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Mẫu trong nhóm {f.category}</div>
              {mau.map(v => <div key={maVatTuHienThi(v.code)} className="text-[11px] text-slate-600"><MaVatTuCopy ma={maVatTuHienThi(v.code)} className="font-mono text-slate-800 font-bold" iconSize={11} /> — {v.name}{v.phanNhom ? ` · ${v.phanNhom}` : ''}{v.quyCach ? ` · ${v.quyCach}` : ''} · {v.unit}{v.brand ? ` · ${v.brand}` : ''}</div>)}
            </div>
          )}
          {loi.length > 0 && f.name && (
            <ul className="text-[11px] text-rose-600 list-disc pl-5">{loi.map(x => <li key={x}>{x}</li>)}</ul>
          )}
        </div>
        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
          <button onClick={luu} disabled={dangLuu} className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
            {dangLuu && <Loader2 size={14} className="animate-spin" />} Thêm vào danh mục
          </button>
        </div>
      </div>
    </div>
  );
};
