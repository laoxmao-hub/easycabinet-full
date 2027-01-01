/**
 * HƯỚNG DẪN QUY TRÌNH (Quản trị hệ thống)
 *
 * Mỗi quy trình là một lưới: dòng = bước, cột = bộ phận thực hiện. Ô của bộ phận làm bước đó có ảnh chụp màn hình
 * thật (đánh số đúng chỗ thao tác) và các ý tương ứng với số trên ảnh. Bấm ảnh để phóng to, chuyển bước trước / sau.
 *
 * Nội dung (song ngữ) và ảnh sinh từ kịch bản chụp màn demo: src/data/quyTrinh.json + public/quy-trinh/*.jpg.
 * Màn tự chọn tiếng Việt / tiếng Anh theo ngôn ngữ đang dùng, không qua lớp dịch DOM (data-no-translate).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, Workflow, X } from 'lucide-react';
import { moManLienKet, useLienKet } from '../lib/lienKet';
import { useLanguage } from '../lib/LanguageContext';
import DATA from '../data/quyTrinh.json';
import { urlAnhQuyTrinh as urlAnh } from '../lib/anhQuyTrinh';

type Ngu = 'vi' | 'en';
interface Cot { id: string; vi: string; en: string; mau: string }
interface Buoc { tab?: string; col: string; vi: string; en: string; o_vi: string; o_en: string; anh: string[]; b_vi: string[]; b_en: string[]; kq_vi: string; kq_en: string }
interface QuyTrinh { id: string; nhom: string; vi: string; en: string; mota_vi: string; mota_en: string; cols: Cot[]; steps: Buoc[] }
interface DuLieu { ui: Record<string, [string, string]>; nhom: Array<{ id: string; vi: string; en: string }>; procs: QuyTrinh[]; kich: Record<string, [number, number]> }

const D = DATA as unknown as DuLieu;

/** Ý gạch đầu dòng: "3|nội dung" = số 3 trên ảnh; không ghi số thì theo thứ tự */
const tachY = (ds: string[]) => ds.map((s, i) => {
  const m = s.match(/^(\d+)\|(.*)$/);
  return m ? { so: Number(m[1]), chu: m[2] } : { so: i + 1, chu: s };
});

function AnhBuoc({ ten, ngu, onMo, nho }: { ten: string; ngu: Ngu; onMo?: () => void; nho?: boolean }) {
  const [loi, setLoi] = useState(false);
  const k = D.kich[ten];
  if (loi) return (
    <div className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-100 text-[11px] text-slate-500 py-6">
      <ImageOff size={14} /> {D.ui.anhLoi[ngu === 'en' ? 1 : 0]}
    </div>
  );
  return (
    <img src={urlAnh(ten)} alt="" loading="lazy" onError={() => setLoi(true)} onClick={onMo} data-anh-quy-trinh={ten}
      width={k?.[0]} height={k?.[1]}
      className={`block w-full h-auto rounded-lg border border-slate-200 bg-white ${onMo ? 'cursor-zoom-in hover:border-slate-400' : ''} ${nho ? '' : 'shadow-sm'}`} />
  );
}

const ProcessGuideScreen: React.FC = () => {
  const { lang } = useLanguage();
  const ngu: Ngu = lang === 'en' ? 'en' : 'vi';
  const L = (k: string) => D.ui[k]?.[ngu === 'en' ? 1 : 0] ?? k;
  const [chon, setChon] = useState(D.procs[0]?.id || '');
  const [mo, setMo] = useState<{ buoc: number; anh: number } | null>(null);
  const qt = useMemo(() => D.procs.find(p => p.id === chon) || D.procs[0], [chon]);
  // Liên kết từ trợ lý quy trình: process-guide?qt=bom&buoc=3 → mở đúng quy trình, phóng to bước đó
  useLienKet('process-guide', ts => {
    const p = D.procs.find(x => x.id === ts.qt);
    if (!p) return;
    setChon(p.id);
    const n = Number(ts.buoc);
    setMo(n >= 1 && n <= p.steps.length ? { buoc: n - 1, anh: 0 } : null);
  });
  const mauCot = useMemo(() => new Map(qt.cols.map(c => [c.id, c.mau])), [qt]);

  // Phím ← → chuyển bước, Esc đóng ảnh
  useEffect(() => {
    if (!mo) return;
    const nghe = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setMo(null); }
      if (e.key === 'ArrowRight') setMo(m => m && m.buoc < qt.steps.length - 1 ? { buoc: m.buoc + 1, anh: 0 } : m);
      if (e.key === 'ArrowLeft') setMo(m => m && m.buoc > 0 ? { buoc: m.buoc - 1, anh: 0 } : m);
    };
    window.addEventListener('keydown', nghe);
    return () => window.removeEventListener('keydown', nghe);
  }, [mo, qt]);

  const tenCot = (c: Cot) => (ngu === 'en' ? c.en : c.vi);
  const buocMo = mo ? qt.steps[mo.buoc] : null;

  return (
    <div className="w-full space-y-4" data-no-translate data-man-quy-trinh>
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0"><Workflow size={20} /></div>
          <div>
            <h1 className="text-lg font-black text-slate-800">{L('tieuDe')}</h1>
            <p className="text-xs text-slate-500 mt-0.5">{L('moTa')}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-3">
          {D.nhom.filter(n => D.procs.some(p => p.nhom === n.id)).map(n => (
            <div key={n.id} className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">{ngu === 'en' ? n.en : n.vi}</div>
              <div className="flex flex-wrap gap-1.5">
                {D.procs.filter(p => p.nhom === n.id).map(p => (
                  <button key={p.id} type="button" onClick={() => { setChon(p.id); setMo(null); }} data-tab-quy-trinh={p.id}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${p.id === qt.id ? 'bg-slate-800 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'}`}>
                    {ngu === 'en' ? p.en : p.vi}
                    <span className={`ml-1.5 text-[10px] font-semibold ${p.id === qt.id ? 'text-slate-300' : 'text-slate-400'}`}>{p.steps.length}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-black text-slate-800">{ngu === 'en' ? qt.en : qt.vi}</h2>
            <p className="text-xs text-slate-500 mt-0.5 max-w-4xl">{ngu === 'en' ? qt.mota_en : qt.mota_vi}</p>
          </div>
          <span className="text-[11px] text-slate-400">{`${qt.steps.length} ${L('cacBuoc')} · ${L('phongTo')}`}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {qt.cols.map(c => (
            <span key={c.id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              <i className="w-2.5 h-2.5 rounded-lg" style={{ background: c.mau }} />{tenCot(c)}
            </span>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-auto max-h-[calc(100vh-150px)]" data-luoi-quy-trinh={qt.id}>
        <div className="grid" style={{ gridTemplateColumns: `240px repeat(${qt.cols.length}, minmax(${qt.cols.length > 4 ? 210 : 260}px, 1fr))`, minWidth: 240 + qt.cols.length * (qt.cols.length > 4 ? 210 : 260) }}>
          <div className="sticky top-0 left-0 z-30 bg-white border-b-2 border-slate-200 px-3 py-3 text-[10px] font-black uppercase tracking-widest text-slate-400">{L('buoc')}</div>
          {qt.cols.map(c => (
            <div key={c.id} className="sticky top-0 z-20 bg-white border-b-2 border-slate-200 px-3 py-3 text-xs font-black text-slate-700 flex items-center gap-2">
              <i className="w-2.5 h-2.5 rounded-lg shrink-0" style={{ background: c.mau }} />{tenCot(c)}
            </div>
          ))}
          {qt.steps.map((b, i) => {
            const mau = mauCot.get(b.col) || '#475569';
            const viTri = qt.cols.findIndex(c => c.id === b.col);
            const y = tachY(ngu === 'en' ? b.b_en : b.b_vi);
            return (
              <React.Fragment key={i}>
                <div className="sticky left-0 z-10 bg-white border-b border-r border-slate-200 px-3 py-3 flex gap-2.5" data-buoc-quy-trinh={i + 1}>
                  <span className="w-7 h-7 rounded-lg text-white text-xs font-black flex items-center justify-center shrink-0" style={{ background: mau }}>{i + 1}</span>
                  <div className="min-w-0">
                    <b className="block text-[13px] text-slate-800 leading-snug">{ngu === 'en' ? b.en : b.vi}</b>
                    <small className="block text-[11px] text-slate-500 mt-0.5 leading-snug">{ngu === 'en' ? b.o_en : b.o_vi}</small>
                    <div className="mt-1.5 text-[11px] text-slate-400 leading-snug"><span className="font-bold">{L('ketQua')}:</span> {ngu === 'en' ? b.kq_en : b.kq_vi}</div>
                  </div>
                </div>
                {qt.cols.map((c, k) => (
                  <div key={c.id} className="relative border-b border-slate-200 p-2.5" style={k === viTri ? { background: `${mau}0d` } : undefined}>
                    {/* đường nối từ cột bước tới ô bộ phận thực hiện */}
                    {k < viTri && <div className="absolute left-0 right-0 top-[38px] border-t-2 border-dashed opacity-40" style={{ borderColor: mau }} />}
                    {k === viTri && (
                      <div className="relative rounded-lg border-2 bg-white p-2 space-y-2" style={{ borderColor: mau }}>
                        <div className="space-y-1.5">
                          {b.anh.map((a, j) => <AnhBuoc key={a} ten={a} ngu={ngu} nho onMo={() => setMo({ buoc: i, anh: j })} />)}
                        </div>
                        <ul className="space-y-1">
                          {y.map(x => (
                            <li key={x.so + x.chu} className="flex gap-1.5 text-[11.5px] text-slate-700 leading-snug">
                              <span className="w-4 h-4 rounded-lg bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shrink-0 mt-px">{x.so}</span>
                              <span>{x.chu}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {buocMo && mo && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6" data-xem-anh-quy-trinh>
          <div className="absolute inset-0 bg-slate-900/80" onClick={() => setMo(null)} />
          <div className="relative bg-white rounded-lg w-full max-h-full overflow-auto flex flex-col lg:flex-row cua-so-lon">
            <div className="flex-1 min-w-0 p-3 space-y-2 bg-slate-100">
              <AnhBuoc ten={buocMo.anh[mo.anh]} ngu={ngu} />
              {buocMo.anh.length > 1 && (
                <div className="flex gap-2">
                  {buocMo.anh.map((a, j) => (
                    <button key={a} type="button" onClick={() => setMo({ ...mo, anh: j })}
                      className={`w-28 rounded-lg border-2 overflow-hidden cursor-pointer ${j === mo.anh ? 'border-slate-800' : 'border-transparent'}`}><AnhBuoc ten={a} ngu={ngu} nho /></button>
                  ))}
                </div>
              )}
            </div>
            <div className="lg:w-80 shrink-0 p-4 flex flex-col gap-3 border-t lg:border-t-0 lg:border-l border-slate-200">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest" style={{ color: mauCot.get(buocMo.col) }}>
                    {`${L('buoc')} ${mo.buoc + 1}/${qt.steps.length} · ${tenCot(qt.cols.find(c => c.id === buocMo.col)!)}`}
                  </div>
                  <h3 className="text-base font-black text-slate-800 leading-snug mt-0.5">{ngu === 'en' ? buocMo.en : buocMo.vi}</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{ngu === 'en' ? buocMo.o_en : buocMo.o_vi}</p>
                </div>
                <button type="button" onClick={() => setMo(null)} title={L('dong')} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={18} /></button>
              </div>
              <ul className="space-y-1.5">
                {tachY(ngu === 'en' ? buocMo.b_en : buocMo.b_vi).map(x => (
                  <li key={x.so + x.chu} className="flex gap-2 text-[13px] text-slate-700 leading-snug">
                    <span className="w-5 h-5 rounded-lg bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-px">{x.so}</span>
                    <span>{x.chu}</span>
                  </li>
                ))}
              </ul>
              <div className="text-[12px] text-slate-500 rounded-lg bg-slate-100 px-3 py-2"><b>{L('ketQua')}:</b> {ngu === 'en' ? buocMo.kq_en : buocMo.kq_vi}</div>
              {buocMo.tab && (
                <button type="button" onClick={() => { setMo(null); moManLienKet(buocMo.tab!); }} data-mo-man-buoc
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 text-xs font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer"><ExternalLink size={13} /> {L('moMan')}</button>
              )}
              <div className="mt-auto flex gap-2 pt-2">
                <button type="button" disabled={mo.buoc === 0} onClick={() => setMo({ buoc: mo.buoc - 1, anh: 0 })}
                  className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"><ChevronLeft size={14} /> {L('truoc')}</button>
                <button type="button" disabled={mo.buoc === qt.steps.length - 1} onClick={() => setMo({ buoc: mo.buoc + 1, anh: 0 })} data-buoc-sau
                  className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold hover:bg-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">{L('sau')} <ChevronRight size={14} /></button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProcessGuideScreen;
