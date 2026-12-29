/**
 * TRỢ LÝ QUY TRÌNH — nút nổi ở mọi màn, mở khung hỏi đáp.
 *
 *  - Hỏi đáp quy trình: Gemini phía máy chủ (/api/tro-ly) trả lời dựa trên hướng dẫn quy trình + ma trận phê duyệt +
 *    quy tắc nghiệp vụ; trích dẫn bước [[buoc:bom.8]] và màn [[man:payment]] → hiện ảnh minh hoạ và nút mở màn.
 *  - Dữ liệu thật: mô hình yêu cầu công cụ (tìm chứng từ, việc của tôi, tổng quan dự án), trình duyệt chạy bằng
 *    quyền của người hỏi (lib/troLy/congCu.ts) rồi gửi kết quả lên. Trợ lý chỉ đọc, không thao tác thay người dùng.
 *  - Bản demo / máy chủ chưa có GEMINI_API_KEY / lỗi mạng: chế độ không AI (lib/troLy/cucBo.ts).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ExternalLink, Loader2, RotateCcw, Search, Send, X } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { useLanguage } from '../lib/LanguageContext';
import { moManLienKet } from '../lib/lienKet';
import { TRO_LY, timBuoc, type Ngu } from '../lib/troLy/kienThuc';
import { chayCongCu, type NguCanhCongCu, type ViecTroLy } from '../lib/troLy/congCu';
import { traLoiCucBo } from '../lib/troLy/cucBo';
import MyTasksScreen from '../screens/MyTasksScreen';
import { urlAnhQuyTrinh } from '../lib/anhQuyTrinh';

interface TinNhan { vai: 'nguoi' | 'tro_ly'; text: string; daTra?: string[]; cucBo?: boolean; loi?: boolean }
type Phan = { text?: string; functionCall?: { name: string; args?: any; id?: string }; functionResponse?: any; thoughtSignature?: string };
type NoiDung = { role: 'user' | 'model'; parts: Phan[] };

/** Bản demo không có máy chủ AI → chế độ không AI. (Kiểm thử vòng gọi công cụ trên demo: localStorage troLyThuAI = '1') */
const BAN_DEMO = (import.meta as any).env?.VITE_BAN_DEMO === '1' && (() => { try { return localStorage.getItem('troLyThuAI') !== '1'; } catch { return true; } })();
const VONG_TOI_DA = 5;

export default function TroLyQuyTrinh({ tabDuoc, tenTab, manHienTai }: { tabDuoc: string[]; tenTab: Record<string, string>; manHienTai: string }) {
  const { user, userProfile, roles } = useAuth();
  const { lang } = useLanguage();
  const ngu: Ngu = lang === 'en' ? 'en' : 'vi';
  const U = (k: string, thay: Record<string, string> = {}) => (TRO_LY.ui[k]?.[ngu === 'en' ? 1 : 0] || k).replace(/\{(\w+)\}/g, (_, x) => thay[x] ?? '');
  const [mo, setMo] = useState(false);
  const [tin, setTin] = useState<TinNhan[]>([]);
  const [o, setO] = useState('');
  const [dang, setDang] = useState(false);
  const [aiTat, setAiTat] = useState(BAN_DEMO);
  const lichSu = useRef<NoiDung[]>([]);
  const cuon = useRef<HTMLDivElement>(null);
  const tabSet = useRef(new Set<string>());
  tabSet.current = new Set(tabDuoc);

  /* Việc của tôi: dựng màn Công việc ở chế độ ẩn khi cần, chờ danh sách đầu tiên */
  const [canViec, setCanViec] = useState(false);
  const viec = useRef<ViecTroLy[] | null>(null);
  const choViec = useRef<Array<(v: ViecTroLy[]) => void>>([]);
  const nhanViec = useCallback((ds: ViecTroLy[]) => { viec.current = ds; choViec.current.splice(0).forEach(f => f(ds)); }, []);
  const layViec = useCallback(() => new Promise<ViecTroLy[]>(ok => {
    if (viec.current) return ok(viec.current);
    choViec.current.push(ok);
    setCanViec(true);
    setTimeout(() => ok(viec.current || []), 12000);
  }), []);

  const ctx = (): NguCanhCongCu => ({ uid: user?.uid, tabDuoc: tabSet.current, ngu, layViec });
  const ten = userProfile?.ten_that || user?.displayName || '';

  useEffect(() => { cuon.current?.scrollTo({ top: cuon.current.scrollHeight, behavior: 'smooth' }); }, [tin, dang]);

  const goiAI = async (contents: NoiDung[]): Promise<NoiDung | 'tat'> => {
    const r = await fetch('/api/tro-ly', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents, nguCanh: { ten, vaiTro: roles, ngu, manHienTai, tabDuoc } }),
    });
    if (r.status === 501 || r.status === 404) return 'tat';
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.ok) throw new Error(j?.error || `HTTP ${r.status}`);
    return j.content as NoiDung;
  };

  const hoi = async (cau: string) => {
    const c = cau.trim();
    if (!c || dang) return;
    setO('');
    setTin(x => [...x, { vai: 'nguoi', text: c }]);
    setDang(true);
    const cucBo = async () => {
      const kq = await traLoiCucBo(c, ctx());
      setTin(x => [...x, { vai: 'tro_ly', text: kq.text, daTra: kq.daTra, cucBo: true }]);
    };
    try {
      if (aiTat) { await cucBo(); return; }
      const ls = [...lichSu.current, { role: 'user' as const, parts: [{ text: c }] }];
      const daTra: string[] = [];
      for (let v = 0; v < VONG_TOI_DA; v++) {
        const kq = await goiAI(ls);
        if (kq === 'tat') { setAiTat(true); await cucBo(); return; }
        ls.push(kq);
        const goi = kq.parts.filter(p => p.functionCall);
        if (!goi.length) {
          lichSu.current = ls.slice(-24);
          setTin(x => [...x, { vai: 'tro_ly', text: kq.parts.map(p => p.text || '').join('').trim() || U('loi'), daTra }]);
          return;
        }
        const tra: Phan[] = [];
        for (const g of goi) {
          const f = g.functionCall!;
          daTra.push(f.name);
          const ketQua = await chayCongCu(f.name, f.args || {}, ctx()).catch(e => ({ loi: String(e?.message || e) }));
          tra.push({ functionResponse: { name: f.name, ...(f.id ? { id: f.id } : {}), response: { ketQua } } });
        }
        ls.push({ role: 'user', parts: tra });
      }
      setTin(x => [...x, { vai: 'tro_ly', text: U('loi'), loi: true }]);
    } catch (e) {
      console.warn('[tro-ly]', e);
      // Lỗi mạng / máy chủ: vẫn trả lời bằng chế độ không AI
      try { await cucBo(); } catch { setTin(x => [...x, { vai: 'tro_ly', text: U('loi'), loi: true }]); }
    } finally {
      setDang(false);
    }
  };

  const moTab = (tab: string) => {
    moManLienKet(tab);
    if (window.innerWidth < 1024) setMo(false);
  };

  /* Hiển thị câu trả lời: **đậm**, gạch đầu dòng, [[man:x]] → nút, [[buoc:a.b]] → thẻ ảnh hướng dẫn */
  const NutMan = ({ tab }: { tab: string }) => {
    const duoc = tabSet.current.has(tab) || tab === 'my-tasks' || tab === 'process-guide';
    const nhan = tenTab[tab] || TRO_LY.tenMan[tab] || tab;
    return duoc ? (
      <button type="button" onClick={() => moTab(tab)} data-tro-ly-man={tab}
        className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-px rounded-lg border border-indigo-200 bg-white text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 cursor-pointer align-baseline">
        <ExternalLink size={10} />{nhan}
      </button>
    ) : <span className="mx-0.5 px-1.5 py-px rounded-lg bg-slate-200 text-[11px] font-bold text-slate-500">{nhan}</span>;
  };
  const dongChu = (s: string, k: number) => {
    const phan = s.split(/(\*\*[^*]+\*\*|\[\[man:[\w-]+\]\]|\[\[buoc:[\w-]+\.\d+\]\])/g);
    return phan.map((p, i) => {
      if (/^\*\*.+\*\*$/.test(p)) return <b key={`${k}-${i}`}>{p.slice(2, -2)}</b>;
      const m = p.match(/^\[\[man:([\w-]+)\]\]$/);
      if (m) return <NutMan key={`${k}-${i}`} tab={m[1]} />;
      const b = p.match(/^\[\[buoc:([\w-]+\.\d+)\]\]$/);
      if (b) return null; // bước được trích dẫn hiện thành thẻ ảnh bên dưới câu trả lời
      return <React.Fragment key={`${k}-${i}`}>{p}</React.Fragment>;
    });
  };
  const TheBuoc = ({ ma }: { ma: string }) => {
    const t = timBuoc(ma);
    if (!t) return null;
    const { qt, buoc, so } = t;
    return (
      <div className="flex gap-2 rounded-lg border border-slate-200 bg-white p-2" data-tro-ly-buoc={ma}>
        <button type="button" onClick={() => moTab(`process-guide?qt=${qt.id}&buoc=${so}`)} className="w-24 shrink-0 cursor-zoom-in">
          <img src={urlAnhQuyTrinh(buoc.anh[0])} alt="" loading="lazy" className="w-full h-16 object-cover object-top rounded-lg border border-slate-200 bg-slate-100" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold text-slate-400 truncate">{`${ngu === 'en' ? qt.en : qt.vi} · ${so}/${qt.steps.length}`}</div>
          <div className="text-[12px] font-black text-slate-800 leading-snug">{ngu === 'en' ? buoc.en : buoc.vi}</div>
          <div className="text-[10.5px] text-slate-500 leading-snug">{ngu === 'en' ? buoc.o_en : buoc.o_vi}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {buoc.tab && <NutMan tab={buoc.tab} />}
            <button type="button" onClick={() => moTab(`process-guide?qt=${qt.id}&buoc=${so}`)}
              className="inline-flex items-center gap-1 px-1.5 py-px rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">{U('xemHuongDan')}</button>
          </div>
        </div>
      </div>
    );
  };
  const TraLoi = ({ t }: { t: TinNhan }) => {
    const dong = t.text.split('\n');
    const buoc = [...new Set([...t.text.matchAll(/\[\[buoc:([\w-]+\.\d+)\]\]/g)].map(m => m[1]))].filter(m => timBuoc(m)).slice(0, 4);
    return (
      <div className="space-y-1.5">
        {!!t.daTra?.length && (
          <div className="flex items-center gap-1 text-[10px] text-slate-400"><Search size={10} />{`${U('daTra')}: ${[...new Set(t.daTra)].map(x => U('tool_' + x)).join(', ')}`}</div>
        )}
        <div className="text-[13px] text-slate-700 leading-relaxed space-y-1">
          {dong.map((d, i) => {
            const x = d.trim();
            if (!x) return null;
            if (/^\[\[buoc:[\w-]+\.\d+\]\]$/.test(x)) return null; // chỉ có thẻ, đã hiện bên dưới
            const gach = x.match(/^[-*•]\s+(.*)$/);
            const so = x.match(/^(\d+)[.)]\s+(.*)$/);
            if (gach) return <div key={i} className="flex gap-1.5 pl-1"><span className="text-slate-400">•</span><span>{dongChu(gach[1], i)}</span></div>;
            if (so) return <div key={i} className="flex gap-1.5 pl-1"><span className="font-bold text-slate-500">{so[1]}.</span><span>{dongChu(so[2], i)}</span></div>;
            return <p key={i}>{dongChu(x, i)}</p>;
          })}
        </div>
        {buoc.length > 0 && <div className="space-y-1.5 pt-1">{buoc.map(m => <TheBuoc key={m} ma={m} />)}</div>}
        {t.cucBo && <div className="text-[10px] text-slate-400 pt-0.5">{U('cheDoDemo')}</div>}
      </div>
    );
  };

  if (!user) return null;
  return (
    <>
      {canViec && <MyTasksScreen chiLayViec={nhanViec} />}
      {!mo && (
        <button type="button" onClick={() => setMo(true)} title={U('ten')} data-nut-tro-ly
          className="fixed z-[90] right-4 bottom-24 lg:bottom-14 flex items-center gap-2 pl-3 pr-4 h-11 rounded-full bg-indigo-600 text-white shadow-lg hover:bg-indigo-700 cursor-pointer">
          <Bot size={20} /><span className="text-sm font-bold hidden sm:inline">{U('ten')}</span>
        </button>
      )}
      {mo && (
        <div className="fixed z-[110] inset-x-2 bottom-2 top-16 sm:inset-auto sm:right-4 sm:bottom-12 sm:w-[430px] sm:h-[min(680px,calc(100vh-110px))] flex flex-col rounded-lg border border-slate-200 bg-white shadow-2xl" data-khung-tro-ly>
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-200">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0"><Bot size={17} /></div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-slate-800">{U('ten')}</div>
              <div className="text-[10.5px] text-slate-500 truncate">{U('moTa')}</div>
            </div>
            <button type="button" onClick={() => { setTin([]); lichSu.current = []; }} title={U('xoa')} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><RotateCcw size={15} /></button>
            <button type="button" onClick={() => setMo(false)} title={U('dong')} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={17} /></button>
          </div>
          <div ref={cuon} className="flex-1 overflow-y-auto px-3 py-3 space-y-3 bg-slate-100" data-no-translate>
            <div className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-[13px] text-slate-700">{U('chao', { ten: ten || '' })}</div>
            {!tin.length && (
              <div className="flex flex-wrap gap-1.5">
                {['cg1', 'cg2', 'cg3', 'cg4'].map(k => (
                  <button key={k} type="button" onClick={() => hoi(U(k))} data-goi-y-tro-ly={k}
                    className="text-left px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-[12px] text-indigo-700 hover:bg-indigo-100 cursor-pointer">{U(k)}</button>
                ))}
              </div>
            )}
            {tin.map((t, i) => t.vai === 'nguoi' ? (
              <div key={i} className="flex justify-end"><div className="max-w-[85%] rounded-lg bg-indigo-600 text-white px-3 py-2 text-[13px] whitespace-pre-wrap">{t.text}</div></div>
            ) : (
              <div key={i} className={`rounded-lg border px-3 py-2 ${t.loi ? 'bg-rose-100 border-rose-200' : 'bg-white border-slate-200'}`} data-tra-loi-tro-ly>
                <TraLoi t={t} />
              </div>
            ))}
            {dang && <div className="flex items-center gap-2 text-[12px] text-slate-500"><Loader2 size={14} className="animate-spin" />{U('dangNghi')}</div>}
          </div>
          <form className="flex items-end gap-2 p-2 border-t border-slate-200" onSubmit={e => { e.preventDefault(); hoi(o); }}>
            <textarea value={o} onChange={e => setO(e.target.value)} rows={1} placeholder={U('goiY')} data-o-tro-ly
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); hoi(o); } }}
              className="flex-1 resize-none max-h-28 px-3 py-2 rounded-lg border border-slate-200 text-[13px] outline-none focus:border-indigo-600" />
            <button type="submit" disabled={!o.trim() || dang} title={U('gui')} data-gui-tro-ly
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"><Send size={15} /></button>
          </form>
        </div>
      )}
    </>
  );
}
