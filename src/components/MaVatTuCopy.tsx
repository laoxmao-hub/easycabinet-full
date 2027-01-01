import React, { useEffect, useRef, useState } from 'react';
import { Check, ClipboardCheck, Copy, History, Loader2, X } from 'lucide-react';
import { kiemTraMaTrongPhieu, type NoiLuuMa } from '../lib/kiemTraMaTrongPhieu';

/**
 * MÃ VẬT TƯ + NÚT COPY NHANH
 * - Nút copy chỉ hiện khi hover vào mã vật tư.
 * - Bấm copy thì biểu tượng chuyển thành dấu check (khoảng 1,5 giây rồi trở lại).
 * - Chuột phải vào mã vật tư: menu "Lịch sử biến động" (nếu có) và
 *   "Check đã dùng trong dự án" — dò mã trong các chứng từ dự án, hiện kết quả dần
 *   theo thanh tiến độ khi từng nguồn quét xong.
 * Dùng chung mọi nơi hiển thị mã vật tư.
 */
export default function MaVatTuCopy({
  ma,
  className = '',
  iconSize = 12,
  textClassName = '',
  children,
  onLichSu,
}: {
  /** Mã vật tư sẽ được chép */
  ma?: string | null;
  /** Class cho khung bọc (cỡ chữ / màu chữ) */
  className?: string;
  /** Cỡ icon copy / check */
  iconSize?: number;
  /** Class cho phần chữ mã (nếu muốn tách khỏi nút) */
  textClassName?: string;
  /** Nội dung hiển thị thay cho mã (mặc định là ma) */
  children?: React.ReactNode;
  /** Nếu có: menu chuột phải hiện thêm mục "Lịch sử biến động" */
  onLichSu?: () => void;
}) {
  const [daChep, setDaChep] = useState(false);
  const henGio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [moKetQua, setMoKetQua] = useState(false);
  const [dangCheck, setDangCheck] = useState(false);
  const [ketQua, setKetQua] = useState<boolean | null>(null); // true = đã quét xong
  const [loiCheck, setLoiCheck] = useState('');
  const [tienDo, setTienDo] = useState<{ xong: number; tong: number }>({ xong: 0, tong: 0 });
  const [dsNguon, setDsNguon] = useState<NoiLuuMa[]>([]);
  const [loiDoc, setLoiDoc] = useState<string[]>([]);
  const [thoiGianMs, setThoiGianMs] = useState(0);

  useEffect(() => () => { if (henGio.current) clearTimeout(henGio.current); }, []);

  // Đóng menu chuột phải khi bấm ra ngoài / nhấn Esc / cuộn
  useEffect(() => {
    if (!menu) return;
    const dong = () => setMenu(null);
    const phim = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setMenu(null); } };
    document.addEventListener('mousedown', dong);
    document.addEventListener('scroll', dong, true);
    document.addEventListener('keydown', phim);
    return () => {
      document.removeEventListener('mousedown', dong);
      document.removeEventListener('scroll', dong, true);
      document.removeEventListener('keydown', phim);
    };
  }, [menu]);

  const chep = (e: React.MouseEvent) => {
    e.stopPropagation();
    const txt = String(ma ?? '').trim();
    if (!txt) return;
    const xong = () => {
      setDaChep(true);
      if (henGio.current) clearTimeout(henGio.current);
      henGio.current = setTimeout(() => setDaChep(false), 1500);
    };
    const kieuCu = () => {
      try {
        const o = document.createElement('textarea');
        o.value = txt;
        o.style.position = 'fixed';
        o.style.opacity = '0';
        document.body.appendChild(o);
        o.select();
        document.execCommand('copy');
        document.body.removeChild(o);
        xong();
      } catch { /* không chép được */ }
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(txt).then(xong).catch(kieuCu);
    } else kieuCu();
  };

  const moMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY });
  };

  const checkTrongPhieu = async () => {
    setMenu(null);
    setMoKetQua(true);
    setDangCheck(true);
    setKetQua(null);
    setLoiCheck('');
    setTienDo({ xong: 0, tong: 0 });
    setDsNguon([]);
    setLoiDoc([]);
    setThoiGianMs(0);
    try {
      const kq = await kiemTraMaTrongPhieu(String(ma ?? ''), [], (t) => {
        setTienDo({ xong: t.xong, tong: t.tong });
        if (t.loi) setLoiDoc((ds) => (ds.includes(t.loi!) ? ds : [...ds, t.loi!]));
        if (t.nguon) setDsNguon((ds) => [...ds, t.nguon!]);
      });
      // Xếp lại đúng thứ tự nguồn sau khi quét xong
      setDsNguon(kq.theoNguon);
      setLoiDoc(kq.loiDoc);
      setThoiGianMs(kq.thoiGianMs);
      setKetQua(true);
    } catch (err: any) {
      console.error('Lỗi kiểm tra mã trong dự án:', err);
      setLoiCheck(err?.message || String(err));
    } finally {
      setDangCheck(false);
    }
  };

  const tongDoc = dsNguon.reduce((s, n) => s + n.so, 0);
  const phanTram = tienDo.tong > 0 ? Math.round((tienDo.xong / tienDo.tong) * 100) : 0;

  return (
    <>
      <span
        className={`group/ma inline-flex items-center gap-1 ${className}`}
        onContextMenu={moMenu}
        title="Chuột phải để kiểm tra mã trong dự án"
      >
        <span className={textClassName}>{children ?? ma}</span>
        <button
          type="button"
          onClick={chep}
          title={daChep ? 'Đã sao chép mã vật tư' : 'Sao chép mã vật tư'}
          aria-label={daChep ? 'Đã sao chép mã vật tư' : 'Sao chép mã vật tư'}
          className={`p-0.5 rounded-lg shrink-0 cursor-pointer transition-all ${daChep
            ? 'opacity-100 text-emerald-600'
            : 'opacity-0 group-hover/ma:opacity-100 focus:opacity-100 text-slate-400 hover:text-indigo-600 hover:bg-indigo-100'}`}
        >
          {daChep ? <Check size={iconSize} /> : <Copy size={iconSize} />}
        </button>
      </span>

      {menu && (
        <div
          className="fixed z-[300] min-w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-1 normal-case"
          style={{ left: Math.min(menu.x, window.innerWidth - 240), top: Math.min(menu.y, window.innerHeight - 120) }}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {onLichSu && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setMenu(null); onLichSu(); }}
              className="w-full text-left px-3 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-100 hover:text-indigo-800 flex items-center gap-2 cursor-pointer"
            >
              <History size={14} className="text-indigo-600" />
              Lịch sử biến động
            </button>
          )}
          <button
            type="button"
            onClick={checkTrongPhieu}
            className="w-full text-left px-3 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-100 hover:text-indigo-800 flex items-center gap-2 cursor-pointer"
          >
            <ClipboardCheck size={14} className="text-indigo-600" />
            Check đã dùng trong dự án
          </button>
        </div>
      )}

      {moKetQua && (
        <div
          className="fixed inset-0 z-[310] flex items-center justify-center p-4 bg-slate-900/50 normal-case"
          onClick={() => setMoKetQua(false)}
        >
          <div
            className="bg-white rounded-lg w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col border border-slate-200 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
                  <ClipboardCheck size={16} className="text-indigo-600" />
                  Check mã vật tư đã dùng trong dự án
                </h3>
                <p className="text-[11px] font-bold text-indigo-700 font-mono mt-0.5">{ma}</p>
              </div>
              <button
                type="button"
                onClick={() => setMoKetQua(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Đóng"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 text-xs">
              {loiCheck ? (
                <div className="p-3 rounded-lg bg-rose-100 border border-rose-200 text-rose-700 font-bold">
                  Không kiểm tra được: {loiCheck}
                </div>
              ) : (
                <>
                  {/* Thanh tiến độ */}
                  <div className="mb-4">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-bold text-slate-600 flex items-center gap-1.5">
                        {dangCheck && <Loader2 size={13} className="animate-spin text-indigo-600" />}
                        {dangCheck ? 'Đang quét…' : 'Đã quét xong'}
                      </span>
                      <span className="font-black text-indigo-700">
                        {tienDo.xong}/{tienDo.tong || '…'} nguồn ({phanTram}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-lg bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full rounded-lg transition-all duration-300 ${dangCheck ? 'bg-indigo-600' : 'bg-emerald-600'}`}
                        style={{ width: `${phanTram}%` }}
                      />
                    </div>
                  </div>

                  {/* Kết quả hiện dần: nguồn nào quét xong có mã là hiện ngay */}
                  {dsNguon.length > 0 ? (
                    <div className="space-y-3">
                      <p className="text-slate-600 font-bold">
                        Đã tìm thấy <span className="font-black text-indigo-700">{dsNguon.length}</span> nguồn, tổng <span className="font-black text-indigo-700">{tongDoc}</span> bản ghi{ketQua ? '.' : ' (đang quét tiếp…)'}
                      </p>
                      {dsNguon.map((n) => (
                        <div key={n.collection} className="border border-slate-200 rounded-lg overflow-hidden">
                          <div className="px-3 py-2 bg-slate-100 flex items-center justify-between gap-2">
                            <span className="font-black text-slate-700">{n.nhan}</span>
                            <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-700 font-black">{n.so} bản ghi</span>
                          </div>
                          <ul className="divide-y divide-slate-100">
                            {n.viDu.map((p, i) => (
                              <li key={i} className="px-3 py-1.5 flex items-center justify-between gap-2">
                                <span className="font-bold text-slate-800 truncate">{p.doc}</span>
                                <span className="font-mono text-[10px] text-slate-500 truncate max-w-[55%]" title={p.truong.join(', ')}>{p.truong.join(', ')}</span>
                              </li>
                            ))}
                            {n.so > n.viDu.length && (
                              <li className="px-3 py-1.5 text-slate-500 font-bold">… và {n.so - n.viDu.length} bản ghi khác</li>
                            )}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : ketQua ? (
                    <div className="p-3 rounded-lg bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold">
                      Mã này chưa được dùng trong dự án / BOM / phiếu / đơn mua nào.
                    </div>
                  ) : (
                    <p className="text-slate-500 font-bold">Chưa tìm thấy mã ở nguồn nào đã quét xong.</p>
                  )}

                  {ketQua && (
                    <p className="mt-3 text-[11px] text-slate-500 font-bold">
                      Thời gian chạy: {thoiGianMs < 1000 ? `${thoiGianMs} ms` : `${(thoiGianMs / 1000).toFixed(2)} giây`}.
                    </p>
                  )}
                  {loiDoc.length > 0 && (
                    <p className="mt-1 text-[11px] text-amber-700 font-bold">
                      Không đọc được: {loiDoc.join(', ')} (thiếu quyền hoặc lỗi mạng).
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setMoKetQua(false)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
