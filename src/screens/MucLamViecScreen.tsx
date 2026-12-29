/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArrowLeft, CheckCircle2, Circle, ListChecks, Loader2, Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import {
  doiXongViec, themViecVaoMuc, xoaMucLamViec, xoaViecTrongMuc, type MucLamViec,
} from '../lib/mucLamViec';

/**
 * TRANG RIÊNG CỦA MỘT MỤC LÀM VIỆC
 *
 * Mở từ mục "Mục làm việc" ở trang Công việc của tôi. Checklist các việc cần làm
 * để khỏi quên, gắn với dự án — cụm — tủ. Chỉ người tạo mở được mục của mình.
 */
const MucLamViecScreen: React.FC<{ muc: MucLamViec; onBack: () => void }> = ({ muc, onBack }) => {
  const { showSuccess, showError, showConfirm } = useAlert();
  const [moi, setMoi] = useState('');
  const [dangLuu, setDangLuu] = useState(false);

  const items = muc.items || [];
  const soXong = items.filter(i => i.xong).length;
  const phanTram = items.length ? Math.round((soXong / items.length) * 100) : 0;

  const themViec = async () => {
    if (!moi.trim()) return;
    setDangLuu(true);
    try {
      await themViecVaoMuc(muc, moi);
      setMoi('');
    } catch (err) {
      console.error('Lỗi thêm việc vào mục:', err);
      showError('Không thêm được việc.');
    } finally {
      setDangLuu(false);
    }
  };

  const tick = (itemId: string, noiDung: string, dangXong: boolean) => {
    if (dangXong) {
      showConfirm({
        title: 'Đánh dấu hoàn thành',
        message: `Xác nhận đã làm xong việc "${noiDung}"?`,
        confirmLabel: 'Đã hoàn thành',
        onConfirm: async () => {
          try {
            await doiXongViec(muc, itemId, true);
            showSuccess('Đã đánh dấu hoàn thành.');
          } catch (err) {
            console.error('Lỗi cập nhật việc:', err);
            showError('Không cập nhật được.');
          }
        },
      });
      return;
    }
    doiXongViec(muc, itemId, false).catch(err => {
      console.error('Lỗi bỏ đánh dấu hoàn thành:', err);
      showError('Không cập nhật được.');
    });
  };

  const xoaViec = (itemId: string, noiDung: string) => showConfirm({
    title: 'Xoá việc',
    message: `Xoá việc "${noiDung}" khỏi mục này?`,
    confirmLabel: 'Xoá',
    onConfirm: async () => {
      try {
        await xoaViecTrongMuc(muc, itemId);
      } catch (err) {
        console.error('Lỗi xoá việc:', err);
        showError('Không xoá được.');
      }
    },
  });

  const xoaMuc = () => showConfirm({
    title: 'Xoá mục làm việc',
    message: `Xoá cả mục "${muc.tieuDe}" và toàn bộ việc bên trong?`,
    confirmLabel: 'Xoá mục',
    onConfirm: async () => {
      try {
        await xoaMucLamViec(muc.id);
        showSuccess('Đã xoá mục làm việc.');
        onBack();
      } catch (err) {
        console.error('Lỗi xoá mục làm việc:', err);
        showError('Không xoá được mục làm việc.');
      }
    },
  });

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <button onClick={onBack}
          className="flex items-center gap-1.5 text-[11px] font-black text-slate-500 uppercase tracking-widest hover:text-indigo-700 cursor-pointer">
          <ArrowLeft size={14} /> Công việc của tôi
        </button>
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 mt-3">
          <div className="min-w-0">
            <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
              <ListChecks className="text-indigo-600" size={24} /> {muc.tieuDe}
            </h1>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
              {muc.projectCode && <span className="font-bold text-indigo-600">{muc.projectCode}{muc.projectName ? ` — ${muc.projectName}` : ''}</span>}
              <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
                Cụm: {muc.cluster || '—'}
              </span>
              <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
                {muc.moduleCode ? `Tủ: ${muc.moduleName || muc.moduleCode}` : 'Cả cụm'}
              </span>
            </p>
          </div>
          <button onClick={xoaMuc}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-500 hover:bg-rose-100 hover:text-rose-600 hover:border-rose-200 cursor-pointer w-fit">
            <Trash2 size={13} /> Xoá mục
          </button>
        </div>
        <div className="mt-4">
          <div className="flex items-center justify-between text-[11px] font-black text-slate-500 uppercase tracking-widest">
            <span>Đã xong {soXong}/{items.length}</span>
            <span className={phanTram === 100 && items.length > 0 ? 'text-emerald-700' : 'text-slate-400'}>{phanTram}%</span>
          </div>
          <div className="h-1.5 bg-slate-200 rounded-lg mt-1.5 overflow-hidden">
            <div className="h-full bg-indigo-600 rounded-lg transition-all" style={{ width: `${phanTram}%` }} />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4 space-y-3">
        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest">Thêm việc cần làm</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={moi} onChange={e => setMoi(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') themViec(); }}
            placeholder="VD: Kiểm tra lại kích thước tủ trước khi chốt" className={inputCls} />
          <button onClick={themViec} disabled={dangLuu || !moi.trim()}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 shrink-0">
            {dangLuu ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Thêm
          </button>
        </div>

        {items.length === 0 ? (
          <div className="py-10 text-center">
            <ListChecks size={36} className="mx-auto mb-2 text-slate-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có việc nào</p>
            <p className="text-xs text-slate-500 mt-1">Thêm việc cần làm để không quên.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map(i => (
              <div key={i.id} className="py-2.5 flex items-start gap-3">
                <button onClick={() => tick(i.id, i.noiDung, !i.xong)} title={i.xong ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}
                  className="mt-0.5 shrink-0 text-slate-300 hover:text-emerald-600 cursor-pointer">
                  {i.xong ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Circle size={18} />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm ${i.xong ? 'text-slate-400 line-through' : 'text-slate-800 font-medium'}`}>{i.noiDung}</p>
                  {i.xong && i.xongLuc && (
                    <p className="text-[10px] font-black text-emerald-700 uppercase tracking-widest mt-0.5">Xong {i.xongLuc}</p>
                  )}
                </div>
                <button onClick={() => xoaViec(i.id, i.noiDung)} title="Xoá việc"
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer shrink-0">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {items.length > 0 && soXong === items.length && (
          <div className="flex items-center gap-2 p-3 rounded-lg border border-emerald-200 bg-emerald-100 text-emerald-800">
            <CheckCircle2 size={16} />
            <span className="text-xs font-black uppercase tracking-widest">Đã hoàn thành tất cả việc trong mục này</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default MucLamViecScreen;
