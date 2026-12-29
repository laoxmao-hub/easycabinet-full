/**
 * TẠO TEM ĐÁ — modal thêm một tem đá (tên + kích thước) vào dự án đang mở.
 *
 * Lưu thành MỘT module phân loại "Đá" trong `projectConfigs/{configId}/modules`:
 *  - hiện ngay ở tab "Đá" của trang chi tiết dự án (lọc theo classification === 'Đá'),
 *  - hiện ở tab "Đá" của modal In Tem Tạm (hệ Đá) để in — kích thước lấy width (dài),
 *    depth (rộng), height (dày) đúng như tem của cấu kiện khác.
 */
import { Loader2, Plus, X } from 'lucide-react';
import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../../lib/AuthContext';
import { addProjectModule, findProjectConfigId } from '../../lib/dualWrite';
import { db } from '../../lib/firebase';

const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';
const inputCls =
  'w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-lg text-sm font-bold text-slate-800 outline-none focus:border-indigo-600';

export const TaoTemDaModal: React.FC<{
  projectCode: string;
  projectName?: string;
  onClose: () => void;
  onSaved?: () => void;
}> = ({ projectCode, projectName, onClose, onSaved }) => {
  const { user, userProfile } = useAuth();
  const [ten, setTen] = useState('');
  const [dai, setDai] = useState('');
  const [rong, setRong] = useState('');
  const [day, setDay] = useState('');
  const [loi, setLoi] = useState('');
  const [dangLuu, setDangLuu] = useState(false);

  const luu = async () => {
    const tenTem = ten.trim();
    if (!tenTem) {
      setLoi('Nhập tên tem đá.');
      return;
    }
    setLoi('');
    setDangLuu(true);
    try {
      const configId = (await findProjectConfigId(projectCode)) || projectCode;
      const d = Number(dai) || 0;
      const r = Number(rong) || 0;
      const c = Number(day) || 0;
      const nguoi = userProfile?.ten_that || user?.displayName || '';
      const instanceId = `${tenTem}|1`;

      await addProjectModule(configId, {
        projectCode,
        projectName: projectName || '',
        cluster: 'Đá',
        moduleCode: tenTem,
        name: tenTem,
        moduleType: 'normal',
        quantity: 1,
        classification: 'Đá',
        width: d,
        depth: r,
        height: c,
        kichThuoc: `${d} x ${r} x ${c}`,
        instances: [
          {
            id: instanceId,
            instanceId,
            instanceIndex: 1,
            tempLabelIndex: 1,
            qcDone: false,
            delivered: false,
          },
        ],
        accessories: [],
        status: '',
        sortIndex: Date.now(),
        createdAt: new Date().toISOString(),
        createdBy: nguoi,
      });

      await addDoc(collection(db, 'activities'), {
        userId: user?.uid || 'system',
        userName: nguoi || 'Người dùng',
        userEmail: user?.email || '',
        action: 'Tạo tem đá',
        details: `Đã tạo tem đá "${tenTem}" (${d} x ${r} x ${c} mm) cho dự án ${projectCode}`,
        projectCode,
        timestamp: serverTimestamp(),
      }).catch(() => {});

      onSaved?.();
      onClose();
    } catch (err: any) {
      console.error('[Tạo tem đá]', err);
      setLoi('Không lưu được tem đá: ' + (err?.message || 'vui lòng thử lại.'));
    } finally {
      setDangLuu(false);
    }
  };

  return (
    <div className="fixed inset-0 z-100 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
      <div className="bg-white w-full max-w-md rounded-lg overflow-hidden border border-slate-200 shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-100 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-800 uppercase tracking-wide">Tạo tem đá</h3>
            <p className="text-[10px] font-bold text-slate-500 mt-0.5 normal-case">
              Tem lưu vào dự án {projectCode} · in ở tab Đá trong mục In tem tạm
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className={nhanCls}>Tên tem đá *</label>
            <input
              autoFocus
              value={ten}
              onChange={(e) => setTen(e.target.value)}
              placeholder="VD: Mặt bếp chữ L — bàn đảo"
              className={inputCls}
            />
          </div>

          <div>
            <label className={nhanCls}>Kích thước (mm) — không bắt buộc</label>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <input
                  type="number"
                  min="0"
                  value={dai}
                  onChange={(e) => setDai(e.target.value)}
                  placeholder="Dài"
                  className={`${inputCls} font-mono`}
                />
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1 text-center">Dài</p>
              </div>
              <div>
                <input
                  type="number"
                  min="0"
                  value={rong}
                  onChange={(e) => setRong(e.target.value)}
                  placeholder="Rộng"
                  className={`${inputCls} font-mono`}
                />
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1 text-center">Rộng</p>
              </div>
              <div>
                <input
                  type="number"
                  min="0"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                  placeholder="Dày"
                  className={`${inputCls} font-mono`}
                />
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1 text-center">Dày</p>
              </div>
            </div>
          </div>

          {loi && (
            <div className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-100 text-[11px] font-bold text-rose-700 normal-case">
              {loi}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={dangLuu}
            className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
          >
            Bỏ qua
          </button>
          <button
            type="button"
            onClick={luu}
            disabled={dangLuu}
            className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2"
          >
            {dangLuu ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
            Lưu tem đá
          </button>
        </div>
      </div>
    </div>
  );
};
