/**
 * Thẻ thông tin tấm chi tiết sau khi quét tem — chỉ để tra cứu, không ghi gì vào dữ liệu.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Cuboid, Loader2, QrCode, RefreshCw, X } from 'lucide-react';
import { TamChiTiet, traTamChiTiet } from '../lib/tamChiTiet';
import { MoHinhCauKien3D } from './project/MoHinhCauKien3D';

interface TheTamChiTietProps {
  maDuAn: string;
  maTam: string;
  so?: number;
  onQuetTiep: () => void;
  onDong: () => void;
}

type TrangThai = { kieu: 'dangTra' } | { kieu: 'khongCo' } | { kieu: 'loi' } | { kieu: 'co'; tam: TamChiTiet };

const so1 = (v: number) => v.toLocaleString('vi-VN', { maximumFractionDigits: 1 });

function O({ nhan, children }: { nhan: string; children: React.ReactNode }) {
  return (
    <div className="bg-slate-100 border border-slate-200 rounded-lg p-3">
      <p className="text-[10px] font-bold text-slate-500">{nhan}</p>
      <p className="text-sm font-bold text-slate-900 mt-0.5 break-words" data-no-translate>{children}</p>
    </div>
  );
}

export function TheTamChiTiet({ maDuAn, maTam, so, onQuetTiep, onDong }: TheTamChiTietProps) {
  const [tt, setTt] = useState<TrangThai>({ kieu: 'dangTra' });
  const [lan, setLan] = useState(0);
  const traLai = useCallback(() => setLan((n) => n + 1), []);

  useEffect(() => {
    let huy = false;
    setTt({ kieu: 'dangTra' });
    traTamChiTiet(maDuAn, maTam)
      .then((tam) => { if (!huy) setTt(tam ? { kieu: 'co', tam } : { kieu: 'khongCo' }); })
      .catch((e) => { console.warn('[Tấm chi tiết]', e); if (!huy) setTt({ kieu: 'loi' }); });
    return () => { huy = true; };
  }, [maDuAn, maTam, lan]);

  return (
    <div className="absolute inset-0 z-40 bg-slate-900/80 flex items-end sm:items-center justify-center sm:p-4">
      <div role="dialog" aria-label="Tấm chi tiết" className="bg-white w-full sm:max-w-lg max-h-[calc(100dvh-1rem)] rounded-t-lg sm:rounded-lg border border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-indigo-600">Tấm chi tiết</p>
            <h3 className="text-base font-black text-slate-900 break-words" data-no-translate>{maTam}</h3>
          </div>
          <button type="button" onClick={onDong} aria-label="Đóng" className="p-2 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          {tt.kieu === 'dangTra' && (
            <p className="flex items-center gap-2 text-sm text-slate-600 py-6 justify-center">
              <Loader2 size={16} className="animate-spin text-indigo-600" /> <span>Đang tra dự án…</span>
            </p>
          )}

          {(tt.kieu === 'khongCo' || tt.kieu === 'loi') && (
            <div className="bg-amber-100 border border-amber-300 rounded-lg p-3 flex gap-2 text-sm text-amber-900">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>
                  {tt.kieu === 'khongCo'
                    ? 'Dự án chưa có tấm này. Mở bản vẽ trong SketchUp, bấm Gửi lên ERP rồi quét lại.'
                    : 'Không đọc được dữ liệu dự án. Kiểm tra mạng rồi thử lại.'}
                </p>
                <button type="button" onClick={traLai} className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-bold cursor-pointer">
                  <RefreshCw size={13} /> <span>Thử lại</span>
                </button>
              </div>
            </div>
          )}

          {tt.kieu === 'co' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2">
                  <O nhan="Dài x rộng x dày, mm">
                    <span className="text-lg font-black">{[tt.tam.dai, tt.tam.rong, tt.tam.day].map(so1).join(' x ')}</span>
                  </O>
                </div>
                <div className="col-span-2"><O nhan="Vật liệu">{tt.tam.vatLieu || '—'}</O></div>
                <O nhan="Thuộc tủ">{tt.tam.maThung || '—'}</O>
                <O nhan="Cụm">{tt.tam.cum || '—'}</O>
                <O nhan="Số lượng trong tủ">{so && tt.tam.soLuong > 1 ? `${so1(tt.tam.soLuong)} (tem ${so})` : so1(tt.tam.soLuong)}</O>
                <O nhan="Dự án">{tt.tam.tenDuAn || tt.tam.maDuAn}</O>
              </div>
              {tt.tam.file3D.length > 0 && (
                <div className="space-y-2">
                  <p className="flex items-center gap-2 text-xs font-bold text-slate-700">
                    <Cuboid size={14} className="text-indigo-600" /> <span>Vị trí trong tủ</span>
                  </p>
                  <MoHinhCauKien3D urls={tt.tam.file3D} tenTim={[tt.tam.ma]} tenHienThi={tt.tam.ma} moduleName={tt.tam.ma} />
                </div>
              )}
              <p className="text-xs text-slate-600">Tấm nằm trong thùng, không QC, đóng gói hay giao nhận riêng. Cần thao tác thì quét tem của tủ.</p>
            </>
          )}
        </div>

        <div className="p-4 border-t border-slate-200">
          <button type="button" onClick={onQuetTiep} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-lg text-sm font-bold flex items-center justify-center gap-2 cursor-pointer">
            <QrCode size={16} /> <span>Quét tiếp</span>
          </button>
        </div>
      </div>
    </div>
  );
}
