/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where,
} from 'firebase/firestore';
import {
  Download, FileText, Info, Loader2, Paperclip, PenTool, Plus, Search, ShieldCheck, Trash2, Upload, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { BO_PHAN, doLonFile, timBoPhan } from '../lib/projectCodes';
import { docFileKyThuat, luuFileKyThuat } from '../lib/engineeringStorage';
import { moTepHoSoDuAn } from '../lib/engineeringData';

import { xemTep } from '../lib/xemTep';
/** Giới hạn mỗi file hồ sơ — file lớn được chia mảnh khi lưu nên PDF/DWG vài MB vẫn mở lại được */
const TOI_DA_FILE = 15 * 1024 * 1024;

export type LoaiHoSo = 'design' | 'shop' | 'spec';

interface FileDinhKem {
  name: string;
  size: number;
  /** Tệp gốc ở Hồ Sơ Chất Lượng (shop drawing đã duyệt) — mở xem được */
  qualityFileId?: string;
  /** Nội dung file lưu ở kho file dùng chung (chia mảnh nếu lớn) — Kỹ thuật mở / tải được */
  fileId?: string;
  type?: string;
  uploadedAt?: string;
  uploadedBy?: string;
}

interface HoSo {
  id: string;
  projectCode: string;
  loai: LoaiHoSo;
  code: string;          // mã bản vẽ / mã spec
  name: string;
  phienBan?: string;     // Rev.00, Rev.01
  boPhan?: string;
  maBOQ?: string;        // liên kết đầu mục BOQ
  vatLieu?: string;      // riêng cho spec
  thuongHieu?: string;
  files: FileDinhKem[];
  ghiChu?: string;
  createdByName?: string;
  /** Shop drawing: phiếu trình duyệt đã duyệt bản này */
  nguonDuyet?: { soPhieu: string; lan: number; ketQua: string; ngayDuyet: string; nguoiDuyet: string; yKien?: string };
  capNhatBoi?: string;
}

const CAU_HINH: Record<LoaiHoSo, { ten: string; mota: string; icon: any; tienTo: string; nhan: string }> = {
  design: {
    ten: 'Bản Vẽ Thiết Kế',
    mota: 'Hồ sơ thiết kế được tải lên theo từng dự án, quản lý theo mã và phiên bản',
    icon: FileText, tienTo: 'TK', nhan: 'bản vẽ',
  },
  shop: {
    ten: 'Shop Drawings',
    mota: 'Shop drawing đã được chủ đầu tư / thiết kế duyệt — bản chính thức để kỹ thuật bóc tách và sản xuất',
    icon: PenTool, tienTo: 'SD', nhan: 'shop drawing',
  },
  spec: {
    ten: 'Spec Vật Liệu',
    mota: 'Quy cách vật liệu áp dụng cho dự án: chủng loại, thương hiệu, bề mặt, tài liệu kèm theo',
    icon: Paperclip, tienTo: 'SPEC', nhan: 'spec',
  },
};

const ProjectDocScreen: React.FC<{ loai: LoaiHoSo; duAnCoDinh?: string }> = ({ loai, duAnCoDinh }) => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const cf = CAU_HINH[loai];

  // Hồ sơ dự án chỉ nhập liệu, không có bước phê duyệt.
  // Riêng shop drawing: không nhập tay ở đây — chỉ vào hồ sơ khi đã duyệt ở Hồ Sơ Chất Lượng.
  const canEdit = loai !== 'shop' && roles.some(r => ['admin', 'mod_x1', 'mod_x2'].includes(r));
  const laShop = loai === 'shop';
  /** Xem tệp: cửa sổ xem chung (xem + tải về) */
  const setTepXem = (x: { ten: string; url: string; anh: boolean } | null) => { if (x) xemTep({ ten: x.ten, url: x.url, ...(x.anh ? { type: 'image/jpeg' } : {}) }); };
  const moTep = async (f: FileDinhKem) => {
    if (!f.qualityFileId && !f.fileId) return;
    try {
      let url = '';
      if (f.fileId) url = await docFileKyThuat(f.fileId);
      else {
        const snap = await getDoc(doc(db, 'qualityFiles', f.qualityFileId!));
        url = String((snap.data() as any)?.value || '');
      }
      // Định dạng trình duyệt không xem được (DWG, Excel…): cửa sổ xem chung hiện nút tải về
      if (url && !/^data:(application\/pdf|image\/|text\/)/.test(url)) {
        xemTep({ ten: f.name, url });
        return;
      }
      if (!url) throw new Error('missing');
      const anh = url.startsWith('data:image');
      let xem = url;
      if (!anh) { try { xem = URL.createObjectURL(await (await fetch(url)).blob()); } catch { /* giữ data URL */ } }
      setTepXem({ ten: f.name, url: xem, anh });
    } catch (err) {
      console.error('Lỗi mở tệp:', err);
      showError(`Không mở được "${f.name}".`);
    }
  };

  const [ds, setDs] = useState<HoSo[]>([]);
  const [duAn, setDuAn] = useState<Array<{ code: string; name: string }>>([]);
  const [maDuAn, setMaDuAn] = useState('');
  const [dsBOQ, setDsBOQ] = useState<Array<{ code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [tim, setTim] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    code: '', name: '', phienBan: 'Rev.00', boPhan: '', maBOQ: '',
    vatLieu: '', thuongHieu: '', ghiChu: '',
  });
  const [fileMoi, setFileMoi] = useState<FileDinhKem[]>([]);
  const [dangLuu, setDangLuu] = useState(false);
  const [dangTaiFile, setDangTaiFile] = useState(0);

  /** Lưu nội dung file lên kho dùng chung ngay khi chọn, để hồ sơ mở lại / tải về được */
  const luuNoiDung = async (files: FileList): Promise<FileDinhKem[]> => {
    const ra: FileDinhKem[] = [];
    const ds = Array.from(files);
    setDangTaiFile(n => n + ds.length);
    for (const f of ds) {
      try {
        if (f.size > TOI_DA_FILE) { showError(`"${f.name}" lớn hơn 15MB. Nén hoặc tách file rồi tải lại.`, 'File quá lớn'); continue; }
        const luu = await luuFileKyThuat(f);
        ra.push({
          name: f.name, size: f.size, fileId: luu.id, type: luu.type,
          uploadedAt: new Date().toLocaleDateString('vi-VN'),
          uploadedBy: userProfile?.ten_that || user?.displayName || '',
        });
      } catch (err) {
        console.error('Lỗi tải file lên:', err);
        showError(`Không tải được "${f.name}" lên server.`);
      } finally {
        setDangTaiFile(n => n - 1);
      }
    }
    return ra;
  };

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'projectConfigs'));
        const dsDA = snap.docs.map(d => d.data() as any).filter(d => d.projectCode)
          .map(d => ({ code: d.projectCode, name: d.projectName || '' }));
        setDuAn(dsDA);
        setMaDuAn(prev => duAnCoDinh || prev || dsDA[0]?.code || '');
      } catch (err) {
        console.error('Lỗi tải dự án:', err);
      }
    })();
  }, []);

  useEffect(() => {
    if (!maDuAn) { setDs([]); setLoading(false); return; }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'projectDocs'), where('projectCode', '==', maDuAn), where('loai', '==', loai)),
      snap => { setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); setLoading(false); },
      err => { console.error('Lỗi tải hồ sơ:', err); setLoading(false); }
    );
    return () => unsub();
  }, [maDuAn, loai]);

  /** Đầu mục BOQ của dự án để liên kết bản vẽ với công việc */
  useEffect(() => {
    if (!maDuAn) { setDsBOQ([]); return; }
    const unsub = onSnapshot(
      query(collection(db, 'projectBOQ'), where('projectCode', '==', maDuAn)),
      snap => setDsBOQ(snap.docs.map(d => d.data() as any).map(d => ({ code: d.code, name: d.name }))),
      err => console.error('Lỗi tải BOQ:', err)
    );
    return () => unsub();
  }, [maDuAn]);

  const themFile = async (files: FileList | null) => {
    if (!files?.length) return;
    const moi = await luuNoiDung(files);
    setFileMoi(prev => [...prev, ...moi]);
  };

  const moThem = () => {
    const so = ds.length + 1;
    setForm({
      code: `${cf.tienTo}-${maDuAn}-${String(so).padStart(3, '0')}`,
      name: '', phienBan: 'Rev.00', boPhan: '', maBOQ: '', vatLieu: '', thuongHieu: '', ghiChu: '',
    });
    setFileMoi([]);
    setShowForm(true);
  };

  const luu = async () => {
    if (!form.name.trim()) return showError(`Nhập tên ${cf.nhan}.`, 'Thiếu tên');
    if (ds.some(d => d.code === form.code.trim())) {
      return showError(`Mã ${form.code} đã tồn tại trong dự án này.`, 'Trùng mã');
    }
    setDangLuu(true);
    try {
      await addDoc(collection(db, 'projectDocs'), {
        projectCode: maDuAn,
        loai,
        code: form.code.trim(),
        name: form.name.trim(),
        phienBan: form.phienBan.trim(),
        boPhan: form.boPhan,
        maBOQ: form.maBOQ,
        vatLieu: form.vatLieu.trim(),
        thuongHieu: form.thuongHieu.trim(),
        ghiChu: form.ghiChu.trim(),
        files: fileMoi,
        createdAt: serverTimestamp(),
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess(`Đã thêm ${cf.nhan} ${form.code}.`);
      setShowForm(false);
    } catch (err) {
      console.error('Lỗi lưu hồ sơ:', err);
      showError('Không lưu được. Vui lòng thử lại.');
    } finally {
      setDangLuu(false);
    }
  };

  /** Tải thêm file vào hồ sơ đã có, mỗi lần tải lên tăng một phiên bản */
  const themFileVaoHoSo = async (d: HoSo, files: FileList | null) => {
    if (!files?.length) return;
    const moi = await luuNoiDung(files);
    if (moi.length === 0) return;
    try {
      await updateDoc(doc(db, 'projectDocs', d.id), { files: [...(d.files || []), ...moi] });
      showSuccess(`Đã tải lên ${moi.length} file cho ${d.code}.`);
    } catch (err) {
      console.error('Lỗi tải file:', err);
      showError('Không tải lên được.');
    }
  };

  const xoa = (d: HoSo) => showConfirm({
    title: `Xoá ${cf.nhan}`,
    message: `Xoá ${d.code} — ${d.name}? Các file đính kèm cũng bị gỡ khỏi hồ sơ.`,
    onConfirm: async () => {
      try {
        await deleteDoc(doc(db, 'projectDocs', d.id));
        showSuccess(`Đã xoá ${d.code}.`);
      } catch (err) {
        console.error('Lỗi xoá:', err);
        showError('Không xoá được.');
      }
    },
  });

  const dsLoc = useMemo(() => {
    const tu = tim.trim().toLowerCase();
    return ds.filter(d => !tu || d.code?.toLowerCase().includes(tu) || d.name?.toLowerCase().includes(tu)
      || d.vatLieu?.toLowerCase().includes(tu) || d.thuongHieu?.toLowerCase().includes(tu))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [ds, tim]);

  const thongKe = useMemo(() => ({
    tong: ds.length,
    file: ds.reduce((a, b) => a + (b.files?.length || 0), 0),
    chuaCoFile: ds.filter(d => (d.files?.length || 0) === 0).length,
  }), [ds]);

  const inputCls = 'px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <cf.icon className="text-indigo-600" size={24} /> {cf.ten}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{cf.mota}</p>
        </div>
        {canEdit && maDuAn && (
          <button onClick={moThem}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer shrink-0">
            <Plus size={16} /> Thêm {cf.nhan}
          </button>
        )}
      </div>

      {laShop && (
        <div className="bg-indigo-100 text-indigo-800 rounded-lg px-4 py-3 text-xs flex items-start gap-2">
          <Info size={15} className="shrink-0 mt-0.5" />
          <span>
            Shop drawing không thêm tay ở đây. Kỹ thuật lập và trình ở <b>Quản lý dự án → Hồ Sơ Chất Lượng → Trình duyệt shop drawing</b>;
            bản vẽ được chủ đầu tư / thiết kế duyệt (hoặc duyệt có ý kiến) sẽ tự cập nhật vào đây đúng phiên bản đã duyệt.
            Kỹ thuật và đơn hàng sản xuất chỉ dùng các bản trong danh sách này.
          </span>
        </div>
      )}

      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
        {!duAnCoDinh && (
        <select value={maDuAn} onChange={e => setMaDuAn(e.target.value)} className={`${inputCls} sm:w-80`}>
            <option value="">-- Chọn dự án --</option>
            {duAn.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
          </select>
        )}
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={tim} onChange={e => setTim(e.target.value)}
            placeholder={`Tìm theo mã hoặc tên ${cf.nhan}…`} className={`${inputCls} w-full pl-9`} />
        </div>
      </div>

      {maDuAn && ds.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          {[
            ['Tổng hồ sơ', thongKe.tong, 'text-slate-800'],
            ['File đính kèm', thongKe.file, 'text-indigo-600'],
            ['Chưa có file', thongKe.chuaCoFile, thongKe.chuaCoFile > 0 ? 'text-amber-600' : 'text-slate-400'],
          ].map(([nhan, so, mau], i) => (
            <div key={i} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
              <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
              <div className={`text-xl font-black mt-1 ${mau}`}>{so}</div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : !maDuAn ? (
          <p className="text-xs text-slate-500 py-16 text-center">Chọn dự án để xem hồ sơ.</p>
        ) : dsLoc.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-14 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <cf.icon size={24} />
            </div>
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">
              {ds.length === 0 ? `Chưa có ${cf.nhan} nào` : 'Không tìm thấy'}
            </p>
            {laShop && ds.length === 0 && <p className="text-xs text-slate-500 mt-1">Chưa có bản vẽ nào được duyệt ở Hồ Sơ Chất Lượng.</p>}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dsLoc.map(d => {
              const bp = timBoPhan(d.boPhan);
              return (
                <div key={d.id} className="px-4 py-3 hover:bg-slate-100 transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-slate-800">{d.code}</span>
                        {d.phienBan && (
                          <span className="text-[10px] font-black text-slate-600 bg-slate-100 px-2 py-0.5 rounded">{d.phienBan}</span>
                        )}
                        {bp && (
                          <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg ${bp.cls}`}>{bp.ten}</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-700 mt-1 font-bold">{d.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        {d.maBOQ && <span className="text-indigo-600 font-bold">BOQ {d.maBOQ}</span>}
                        {d.vatLieu && <span>· {d.vatLieu}</span>}
                        {d.thuongHieu && <span>· {d.thuongHieu}</span>}
                        {d.ghiChu && <span className="text-slate-400">· {d.ghiChu}</span>}
                      </div>
                      {laShop && d.nguonDuyet ? (
                        <div className="mt-1.5 inline-flex items-start gap-1.5 text-[11px] text-emerald-800 bg-emerald-100 rounded-lg px-2 py-1">
                          <ShieldCheck size={13} className="shrink-0 mt-px" />
                          <span>
                            {d.nguonDuyet.ketQua === 'duyet_y_kien' ? 'Duyệt có ý kiến' : 'Đã duyệt'} · {d.nguonDuyet.soPhieu} lần {d.nguonDuyet.lan} ·
                            {' '}{d.nguonDuyet.nguoiDuyet} · {String(d.nguonDuyet.ngayDuyet || '').split('-').reverse().join('/')}
                          </span>
                        </div>
                      ) : laShop ? (
                        <div className="mt-1.5 text-[11px] text-amber-700">Nhập trước khi có quy trình trình duyệt — cần lập phiếu trình ở Hồ Sơ Chất Lượng.</div>
                      ) : (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Người lập: {d.createdByName || '—'}
                        </div>
                      )}

                      {(d.files || []).length > 0 && (
                        <div className="mt-2 space-y-1">
                          {d.files.map((f, i) => (
                            <div key={i} className="flex items-center gap-2 text-[11px] text-slate-600">
                              <Paperclip size={11} className="text-slate-400 shrink-0" />
                              {(f.qualityFileId || f.fileId)
                                ? <button type="button" onClick={() => moTep(f)} className="truncate text-indigo-700 hover:underline cursor-pointer">{f.name}</button>
                                : <span className="truncate" title="Bản ghi cũ chỉ lưu tên file — tải lại file để mở được">{f.name}</span>}
                              <span className="text-slate-400 shrink-0">{doLonFile(f.size)}</span>
                              {f.uploadedAt && <span className="text-slate-400 shrink-0">· {f.uploadedAt}</span>}
                              {(f.qualityFileId || f.fileId) ? (
                                <button type="button" title="Tải về" onClick={() => moTepHoSoDuAn(f, true).catch(e => showError(e?.message || 'Không tải được file.'))}
                                  className="p-1 rounded text-slate-400 hover:text-indigo-700 cursor-pointer shrink-0"><Download size={12} /></button>
                              ) : <span className="text-[10px] text-amber-600 shrink-0">chưa có nội dung</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {canEdit && (
                        <label className="flex items-center gap-1.5 px-3 py-2 border border-indigo-600 text-indigo-700 rounded-lg text-[10px] font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer">
                          <Upload size={12} /> Tải file
                          <input type="file" multiple className="hidden"
                            onChange={e => { themFileVaoHoSo(d, e.target.files); e.target.value = ''; }} />
                        </label>
                      )}
                      {canEdit && (
                        <button onClick={() => xoa(d)} title={`Xoá ${cf.nhan}`}
                          className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!laShop && (
        <p className="text-[10px] text-slate-400">
          File đính kèm được lưu cả nội dung (tối đa 15MB mỗi file): bấm tên file để xem, nút tải để lưu về máy.
          Phân hệ Quản lý kỹ thuật mở và tải được cùng file này ở Bước 2 · Dữ liệu dự án.
        </p>
      )}


      {/* Biểu mẫu thêm hồ sơ */}
      {showForm && (
        <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-y-auto cua-so-lon">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <h2 className="text-base font-black text-slate-800 uppercase tracking-tight">Thêm {cf.nhan}</h2>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Mã hồ sơ</label>
                  <input value={form.code} onChange={e => setForm(p => ({ ...p, code: e.target.value }))} className={`${inputCls} w-full font-black`} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                    Tên {cf.nhan} *
                  </label>
                  <input value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                    placeholder={loai === 'spec' ? 'Ván MDF chống ẩm phủ Melamine' : 'Mặt bằng bố trí tủ bếp tầng 1'}
                    className={`${inputCls} w-full`} />
                </div>
              </div>

              {loai === 'spec' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Chủng loại vật liệu</label>
                    <input value={form.vatLieu} onChange={e => setForm(p => ({ ...p, vatLieu: e.target.value }))}
                      placeholder="MDF chống ẩm 18mm" className={`${inputCls} w-full`} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Thương hiệu chỉ định</label>
                    <input value={form.thuongHieu} onChange={e => setForm(p => ({ ...p, thuongHieu: e.target.value }))}
                      placeholder="An Cường" className={`${inputCls} w-full`} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Phiên bản</label>
                  <input value={form.phienBan} onChange={e => setForm(p => ({ ...p, phienBan: e.target.value }))} className={`${inputCls} w-full`} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Đầu mục BOQ liên quan</label>
                  <select value={form.maBOQ} onChange={e => setForm(p => ({ ...p, maBOQ: e.target.value }))} className={`${inputCls} w-full`}>
                    <option value="">-- Không gắn --</option>
                    {dsBOQ.sort((a, b) => a.code.localeCompare(b.code)).map(b => (
                      <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Bộ phận phụ trách</label>
                <div className="flex gap-2 flex-wrap">
                  {BO_PHAN.map(b => (
                    <button key={b.code} onClick={() => setForm(p => ({ ...p, boPhan: p.boPhan === b.code ? '' : b.code }))}
                      className={`px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-tight border cursor-pointer transition-colors ${
                        form.boPhan === b.code ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'}`}>
                      {b.ten}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-black text-slate-600 uppercase tracking-widest">File đính kèm</span>
                  <label className="flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-600 text-indigo-700 text-[10px] font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer">
                    {dangTaiFile > 0 ? <Loader2 size={11} className="animate-spin" /> : <Upload size={11} />} {dangTaiFile > 0 ? 'Đang tải…' : 'Tải lên'}
                    <input type="file" multiple className="hidden"
                      onChange={e => { themFile(e.target.files); e.target.value = ''; }} />
                  </label>
                </div>
                {fileMoi.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Chưa có file. Tải lên bản vẽ PDF, DWG hoặc hình ảnh.</p>
                ) : (
                  <div className="space-y-1">
                    {fileMoi.map((f, i) => (
                      <div key={i} className="flex items-center gap-2 text-[11px] text-slate-600">
                        <Paperclip size={11} className="text-slate-400 shrink-0" />
                        <span className="truncate flex-1">{f.name}</span>
                        <span className="text-slate-400 shrink-0">{doLonFile(f.size)}</span>
                        <button onClick={() => setFileMoi(p => p.filter((_, k) => k !== i))}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"><X size={11} /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">Ghi chú</label>
                <input value={form.ghiChu} onChange={e => setForm(p => ({ ...p, ghiChu: e.target.value }))} className={`${inputCls} w-full`} />
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-200 px-5 py-4 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">Huỷ</button>
              <button onClick={luu} disabled={dangLuu || dangTaiFile > 0}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu hồ sơ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectDocScreen;
