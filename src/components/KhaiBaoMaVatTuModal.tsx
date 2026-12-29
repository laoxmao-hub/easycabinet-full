/**
 * KHAI BÁO MÃ VẬT TƯ THỦ CÔNG — dùng chung cho Danh Mục Vật Tư và Vật tư trung tâm (màn Kho).
 * Mã tự sinh theo form mã vật tư mới: <MÃ NHÓM>-<viết tắt tên / quy cách>, sửa tay được.
 * Lưu vào collection materials, kèm tồn ban sơ (sinh giao dịch IMPORT_INITIAL) và mức tối thiểu.
 */
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import { Loader2, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { FORM_VAT_TU_RONG, goiYMaVatTu, loiVatTuMoi, nhomCua, themVatTu, type VatTuDM } from '../lib/danhMucVatTu';
import { db } from '../lib/firebase';
import { LOAI_KHO } from '../lib/loaiKho';
import { KHO_TAO_MOI } from '../lib/materialSources';

const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

const KhaiBaoMaVatTuModal: React.FC<{
  ds: VatTuDM[];
  onClose: () => void;
  onXong?: (v: VatTuDM) => void;
}> = ({ ds, onClose, onXong }) => {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();

  const nhomDM = useMemo(() => nhomCua(ds), [ds]);
  const donViDM = useMemo(() => [...new Set(ds.map(v => v.unit).filter(Boolean))].sort(), [ds]);
  const thuongHieuDM = useMemo(() => [...new Set(ds.map(v => v.brand).filter(Boolean))].sort(), [ds]);

  const [kb, setKb] = useState({ ...FORM_VAT_TU_RONG, initialStock: 0, minStock: 5 });
  const [nhomMoi, setNhomMoi] = useState(false);
  const [suaMa, setSuaMa] = useState(false);
  const [dangLuu, setDangLuu] = useState(false);

  const datKb = (p: Partial<typeof kb>) => setKb(x => {
    const y = { ...x, ...p };
    if (!suaMa && (p.name !== undefined || p.quyCach !== undefined || p.maNhom !== undefined || p.category !== undefined)) {
      y.code = y.name ? goiYMaVatTu(y.maNhom, y.name, y.quyCach, ds) : '';
    }
    return y;
  });

  const luu = async () => {
    const loi = loiVatTuMoi(kb, ds);
    if (loi.length) return showError(loi.join('\n'), 'Chưa đúng cấu trúc danh mục');

    setDangLuu(true);
    try {
      const nguoiTao = userProfile?.ten_that || user?.displayName || '';
      const v = await themVatTu(kb, nguoiTao, 'khac');
      const ton = Math.max(0, Number(kb.initialStock) || 0);
      const mucToiThieu = Math.max(0, Number(kb.minStock) || 0);
      // Ghi tồn ban sơ + mức tối thiểu; mã do quản trị danh mục khai báo nên không cần rà soát
      await updateDoc(doc(db, KHO_TAO_MOI, v.id), { currentStock: ton, minStock: mucToiThieu, canRaSoat: false });

      // Tồn ban sơ → sinh giao dịch IMPORT_INITIAL để sổ kho và tồn khớp nhau
      if (ton > 0) {
        await addDoc(collection(db, 'stockTransactions'), {
          materialId: v.id,
          materialName: v.name,
          materialCode: v.code,
          unit: v.unit,
          type: 'IMPORT_INITIAL',
          quantity: ton,
          stockBefore: 0,
          stockAfter: ton,
          createdBy: nguoiTao || 'Thủ kho',
          createdByEmail: userProfile?.email || user?.email || '',
          createdAt: new Date().toISOString(),
        });
      }

      showSuccess(`Đã tạo mã ${v.code} — ${v.name}.`);
      onXong?.({ ...v, currentStock: ton });
      onClose();
    } catch (err) {
      console.error('Lỗi khai báo mã vật tư thủ công:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative bg-white rounded-lg w-full sm:max-w-2xl max-h-full overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between z-10">
          <div>
            <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Khai Báo Mã Vật Tư Mới</h2>
            <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
              Mã tự sinh theo mã nhóm + tên / quy cách — thêm vào Danh Mục Vật Tư dùng chung.
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={nhanCls}>Nhóm vật tư *</label>
              {nhomMoi ? (
                <div className="flex gap-2">
                  <input value={kb.category} onChange={e => datKb({ category: e.target.value })}
                    placeholder="Tên nhóm mới" className={inputCls} />
                  <button type="button" onClick={() => { setNhomMoi(false); datKb({ category: '', maNhom: '', phanNhom: '' }); }}
                    className="shrink-0 px-3 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Chọn có sẵn</button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <select value={kb.category}
                    onChange={e => { const x = nhomDM.find(n => n.ten === e.target.value); datKb({ category: e.target.value, maNhom: x?.maNhom || '', phanNhom: '' }); }}
                    className={inputCls}>
                    <option value="">— Chọn nhóm —</option>
                    {nhomDM.map(n => <option key={n.ten} value={n.ten}>{n.maNhom ? `${n.maNhom} · ` : ''}{n.ten}</option>)}
                  </select>
                  <button type="button" onClick={() => { setNhomMoi(true); datKb({ category: '', maNhom: '', phanNhom: '' }); }}
                    className="shrink-0 px-3 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">Nhóm mới</button>
                </div>
              )}
            </div>
            <div>
              <label className={nhanCls}>Mã nhóm</label>
              <input value={kb.maNhom}
                disabled={!nhomMoi && !!nhomDM.find(n => n.ten === kb.category)?.maNhom}
                onChange={e => datKb({ maNhom: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                placeholder="VD: VCN, PK" className={`${inputCls} font-mono disabled:bg-slate-100`} />
            </div>
            <div>
              <label className={nhanCls}>Phân nhóm</label>
              <input list="kb-ds-phan-nhom" value={kb.phanNhom} onChange={e => datKb({ phanNhom: e.target.value })}
                placeholder="Chọn hoặc nhập" className={inputCls} />
              <datalist id="kb-ds-phan-nhom">
                {(nhomDM.find(n => n.ten === kb.category)?.phanNhom || []).map(p => <option key={p} value={p} />)}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label className={nhanCls}>Tên vật tư *</label>
              <input value={kb.name} onChange={e => datKb({ name: e.target.value })}
                placeholder="VD: Ván dăm 18mm phủ Laminate 2 mặt" className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Quy cách</label>
              <input value={kb.quyCach} onChange={e => datKb({ quyCach: e.target.value })}
                placeholder="VD: 1220×2440×18" className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Bề mặt / vật liệu</label>
              <input value={kb.beMat} onChange={e => datKb({ beMat: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Khổ / kích thước</label>
              <input value={kb.khoKichThuoc} onChange={e => datKb({ khoKichThuoc: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Đơn vị tính *</label>
              <input list="kb-ds-dvt" value={kb.unit} onChange={e => datKb({ unit: e.target.value })}
                placeholder="Tấm, m², Cái…" className={inputCls} />
              <datalist id="kb-ds-dvt">{donViDM.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className={nhanCls}>Tên thương hiệu</label>
              <input list="kb-ds-thuong-hieu" value={kb.brand} onChange={e => datKb({ brand: e.target.value })}
                placeholder="Mộc Phát, An Cường…" className={inputCls} />
              <datalist id="kb-ds-thuong-hieu">{thuongHieuDM.map(p => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className={nhanCls}>Mã thương hiệu</label>
              <input value={kb.maThuongHieu} onChange={e => datKb({ maThuongHieu: e.target.value })}
                placeholder="Mã màu / mã hàng, VD 250SH" className={inputCls} />
            </div>
            <div>
              <label className={nhanCls}>Mã vật tư *</label>
              <input value={kb.code} onChange={e => { setSuaMa(true); setKb(x => ({ ...x, code: e.target.value.toUpperCase().replace(/\s/g, '') })); }}
                className={`${inputCls} font-mono font-black`} />
              <p className="text-[10px] text-slate-400 mt-1">Tự sinh theo mã nhóm + tên / quy cách; sửa được.</p>
            </div>
          </div>

          <div>
            <label className={nhanCls}>Loại kho</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {LOAI_KHO.map(l => (
                <button key={l.ma} type="button" onClick={() => setKb(p => ({ ...p, loaiKho: l.ma }))}
                  className={`text-left p-2.5 rounded-lg border-2 cursor-pointer ${kb.loaiKho === l.ma ? 'border-indigo-500 bg-indigo-100' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
                  <span className={`inline-block px-1.5 py-0.5 rounded-lg border text-[10px] font-black ${l.nhan}`}>{l.tenNgan}</span>
                  <span className="block text-[10px] text-slate-500 mt-1 leading-snug">{l.quyTacXuat}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={nhanCls}>Nhập tồn ban sơ</label>
              <input type="text" inputMode="numeric" placeholder="0"
                value={kb.initialStock ? String(kb.initialStock) : ''}
                onChange={e => setKb(p => ({ ...p, initialStock: Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0) }))}
                className={`${inputCls} font-mono font-black`} />
            </div>
            <div>
              <label className={nhanCls}>Mức tối thiểu (cảnh báo)</label>
              <input type="number" min="0" value={kb.minStock}
                onChange={e => setKb(p => ({ ...p, minStock: Math.max(0, Number(e.target.value) || 0) }))}
                className={`${inputCls} font-mono font-black`} />
            </div>
          </div>

          <div>
            <label className={nhanCls}>Mô tả thêm / Định biên kĩ thuật</label>
            <textarea rows={2} value={kb.note} onChange={e => setKb(p => ({ ...p, note: e.target.value }))}
              placeholder="Ghi nhận thông số định biên hoặc chỉ số NCC mẫu…" className={inputCls} />
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
          <button onClick={onClose}
            className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Bỏ qua</button>
          <button onClick={luu} disabled={dangLuu}
            className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
            {dangLuu && <Loader2 size={14} className="animate-spin" />} Cam kết lưu trữ
          </button>
        </div>
      </div>
    </div>
  );
};

export default KhaiBaoMaVatTuModal;
