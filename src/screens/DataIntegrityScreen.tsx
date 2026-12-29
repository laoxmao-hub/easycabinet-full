/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AlertTriangle, CheckCircle2, Database, Loader2, RefreshCw } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { kiemTraDongBo, NGUON_MA, THAM_CHIEU, type KetQuaKiemTra } from '../lib/masterData';

const DataIntegrityScreen: React.FC = () => {
  const [ketQua, setKetQua] = useState<KetQuaKiemTra | null>(null);
  const [dangQuet, setDangQuet] = useState(false);

  const quet = async () => {
    setDangQuet(true);
    try {
      setKetQua(await kiemTraDongBo());
    } catch (err) {
      console.error('Lỗi khi quét đồng bộ:', err);
    } finally {
      setDangQuet(false);
    }
  };

  useEffect(() => {
    quet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const soLoi = ketQua?.loi.length ?? 0;
  const tongBanGhiLoi = ketQua?.loi.reduce((a, b) => a + b.soBanGhi, 0) ?? 0;

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Tiêu đề */}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <Database className="text-indigo-600" size={24} /> Kiểm Tra Đồng Bộ Dữ Liệu
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Dò các mã đang được tham chiếu nhưng không còn tồn tại ở nơi sinh mã
          </p>
        </div>
        <button
          onClick={quet}
          disabled={dangQuet}
          className="flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-sm font-black uppercase tracking-tight hover:bg-indigo-700 transition-colors cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed shrink-0"
        >
          {dangQuet ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
          {dangQuet ? 'Đang quét…' : 'Quét lại'}
        </button>
      </div>

      {/* Tổng quan bộ mã */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Object.entries(ketQua?.tongMa || {}).map(([ten, so]) => (
          <div key={ten} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{ten}</div>
            <div className="text-2xl font-black text-slate-800 mt-1">{so}</div>
            <div className="text-[10px] text-slate-400 mt-0.5">mã đang dùng</div>
          </div>
        ))}
      </div>

      {/* Kết quả */}
      {dangQuet && !ketQua ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang quét toàn hệ thống…
        </div>
      ) : soLoi === 0 ? (
        <div className="bg-white rounded-lg border border-emerald-200 shadow-sm p-8 flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600 mb-4">
            <CheckCircle2 size={26} />
          </div>
          <p className="text-base font-black text-slate-800 uppercase tracking-tight">Dữ liệu đồng bộ</p>
          <p className="text-sm text-slate-500 mt-1">
            Đã quét {ketQua?.soBanGhiDaQuet ?? 0} bản ghi trên {THAM_CHIEU.length} điểm tham chiếu, không có mã mồ côi.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-rose-100 border-b border-rose-200 flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-600 shrink-0" />
            <span className="text-xs font-black text-rose-700 uppercase tracking-widest">
              {soLoi} mã mồ côi · {tongBanGhiLoi} bản ghi bị ảnh hưởng
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead className="bg-slate-100 border-b border-slate-200">
                <tr className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  <th className="px-4 py-3 w-40">Loại mã</th>
                  <th className="px-4 py-3 w-36">Mã không tồn tại</th>
                  <th className="px-4 py-3">Đang bị tham chiếu ở</th>
                  <th className="px-4 py-3 w-24 text-center">Bản ghi</th>
                  <th className="px-4 py-3">Khai báo mã tại</th>
                </tr>
              </thead>
              <tbody>
                {ketQua?.loi.map((l, i) => (
                  <tr key={i} className="border-b border-slate-200 last:border-0 hover:bg-slate-100 transition-colors">
                    <td className="px-4 py-3 text-xs font-bold text-slate-700">{l.tenLoaiMa}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-black text-rose-700 bg-rose-100 px-2 py-1 rounded-lg">{l.maSai}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm text-slate-700">{l.moTa}</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">{l.collection}</div>
                    </td>
                    <td className="px-4 py-3 text-center text-sm font-black text-slate-800">{l.soBanGhi}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{l.nguonMa}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sơ đồ nguồn mã */}
      <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm">
        <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center mb-4">
          <span className="w-2 h-2 bg-indigo-600 mr-2 rounded-full" />
          Nơi khai báo từng loại mã
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Object.entries(NGUON_MA).map(([key, n]) => (
            <div key={key} className="border border-slate-200 rounded-lg px-3 py-2.5">
              <div className="text-xs font-black text-slate-700 uppercase tracking-tight">{n.ten}</div>
              <div className="text-[11px] text-slate-500 mt-1">{n.manHinh}</div>
              <div className="text-[10px] text-slate-400 font-mono mt-1">
                {n.collection}.{n.field}
              </div>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-slate-400 mt-4 leading-relaxed">
          Mỗi loại mã chỉ được tạo ở đúng một màn hình. Các phân hệ khác chỉ chọn từ danh sách có sẵn,
          không tự gõ mã mới — đó là cách giữ số liệu khớp nhau giữa các bộ phận.
        </p>
      </div>
    </div>
  );
};

export default DataIntegrityScreen;
