/**
 * NĂM TÀI CHÍNH trong module — tạo năm mới và nhập tay số dư đầu kỳ (dạng ô Excel).
 * Lưu chung configs/namTaiChinh với màn Báo cáo tài chính (lib/namTaiChinh), GTGT đầu năm ở configs/thueTNDN_<năm>.
 * Cột "Cuối năm trước" chỉ để đối chiếu, không tự ghi vào ô nhập.
 */
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { CalendarPlus, Landmark, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { TAI_KHOAN_TIEN } from '../lib/financeCodes';
import { THONG_SO_MAC_DINH } from '../lib/kqkd';
import { kyNam, namMoi, soDuCuoiNam, thuanTheoTK, type NamTaiChinh } from '../lib/namTaiChinh';
import type { useDuLieuTC } from './duLieu';
import { NUT_CHINH, NUT_PHU, OExcel, So } from './ui';

type DuLieu = ReturnType<typeof useDuLieuTC>;
const so = (x: any) => Number(x) || 0;
export const daNhapSoDu = (c?: NamTaiChinh) => !!c?.capNhatLuc;

export default function NamTaiChinhTC({ du, nam, dsNam, setNam, dong }: {
  du: DuLieu; nam: number; dsNam: number[]; setNam: (n: number) => void; dong: () => void;
}) {
  const { showError, showSuccess } = useAlert();
  const { user, userProfile } = useAuth();
  const nguoi = userProfile?.ten_that || user?.displayName || '';
  const [dangTao, setDangTao] = useState(false);
  const [gtgt, setGtgt] = useState(0);
  const cfg = du.namTC[String(nam)];
  const namRef = useRef(du.namTC);
  useEffect(() => { namRef.current = du.namTC; }, [du.namTC]);
  useEffect(() => onSnapshot(doc(db, 'configs', `thueTNDN_${nam}`), s => setGtgt(so((s.data() as any)?.gtgtDauKy)), () => setGtgt(0)), [nam]);

  const coNamTruoc = !!du.namTC[String(nam - 1)] || du.gd.some(g => (g.ngay || '').startsWith(`${nam - 1}-`));
  const cuoiTruoc = useMemo(() => soDuCuoiNam(du.gd as any, du.namTC, nam - 1), [du.gd, du.namTC, nam]);
  const thuan = useMemo(() => { const k = kyNam(nam); return thuanTheoTK(du.gd as any, k.tuNgay, k.denNgay); }, [du.gd, nam]);
  const namTiep = Math.max(...dsNam, new Date().getFullYear()) + 1;

  const ghiNam = async (ban: NamTaiChinh) => {
    const ds = { ...namRef.current, [String(ban.nam)]: ban };
    namRef.current = ds;
    await setDoc(doc(db, 'configs', 'namTaiChinh'), { ds }, { merge: true });
  };

  const taoNam = async () => {
    const truoc = namTiep - 1;
    setDangTao(true);
    try {
      const tsCu = await getDoc(doc(db, 'configs', `thueTNDN_${truoc}`)).then(s => (s.exists() ? (s.data() as any) : {})).catch(() => ({}));
      const daCo = await getDoc(doc(db, 'configs', `thueTNDN_${namTiep}`)).then(s => s.exists()).catch(() => false);
      await ghiNam(namMoi(namTiep, truoc, nguoi));
      if (!daCo) await setDoc(doc(db, 'configs', `thueTNDN_${namTiep}`), {
        ...THONG_SO_MAC_DINH, thueSuat: tsCu.thueSuat ?? null, tyLeKHCN: tsCu.tyLeKHCN ?? THONG_SO_MAC_DINH.tyLeKHCN,
        capNhatBoi: nguoi, capNhatLuc: new Date().toLocaleString('vi-VN'),
      });
      setNam(namTiep);
      showSuccess(`Đã tạo năm tài chính ${namTiep} tiếp nối năm ${truoc}. Nhập số dư đầu kỳ vào các ô vàng.`);
    } catch (e) {
      console.error(e);
      showError('Không tạo được năm tài chính (cần quyền quản trị / kế toán trưởng).');
    } finally { setDangTao(false); }
  };

  /** Sửa một ô số dư: lưu ngay, ghi người và giờ cập nhật */
  const luuSoDu = async (tk: string, v: number) => {
    try {
      const goc = namRef.current[String(nam)] || namMoi(nam, null, nguoi);
      const soDuDau: Record<string, number> = {};
      TAI_KHOAN_TIEN.forEach(t => { soDuDau[t.code] = so(goc.soDuDau?.[t.code]); });
      soDuDau[tk] = v;
      await ghiNam({ ...goc, soDuDau, capNhatBoi: nguoi, capNhatLuc: new Date().toLocaleString('vi-VN') });
    } catch (e) { console.error(e); showError('Không lưu được số dư đầu kỳ (cần quyền quản trị / kế toán trưởng).'); }
  };
  const luuGTGT = async (v: number) => {
    try { await setDoc(doc(db, 'configs', `thueTNDN_${nam}`), { gtgtDauKy: v }, { merge: true }); }
    catch (e) { console.error(e); showError('Không lưu được thuế GTGT đầu năm.'); }
  };

  const tongDau = TAI_KHOAN_TIEN.reduce((a, t) => a + so(cfg?.soDuDau?.[t.code]), 0);
  const tongTruoc = TAI_KHOAN_TIEN.reduce((a, t) => a + so(cuoiTruoc[t.code]), 0);
  const tongThuan = TAI_KHOAN_TIEN.reduce((a, t) => a + so(thuan[t.code]), 0);

  return (
    <div className="bg-white rounded-lg border border-slate-200 shadow-sm" data-nam-tc-panel>
      <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 flex-wrap">
        <Landmark size={16} className="text-indigo-600" />
        <span className="text-[11px] font-black text-slate-700 uppercase tracking-widest">Năm tài chính · số dư đầu kỳ</span>
        <div className="flex gap-1.5 flex-wrap ml-2" data-ds-nam-module>
          {dsNam.map(n => {
            const c = du.namTC[String(n)];
            return (
              <button key={n} onClick={() => setNam(n)} data-chon-nam={n}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border cursor-pointer ${n === nam ? 'border-indigo-600 text-indigo-700 bg-indigo-100' : 'border-slate-200 text-slate-700 bg-white hover:bg-slate-100'}`}>
                {n}<span className={`ml-1 text-[9px] font-bold ${daNhapSoDu(c) ? 'text-emerald-700' : 'text-amber-700'}`}>{daNhapSoDu(c) ? '· đã nhập' : '· chưa nhập'}</span>
              </button>
            );
          })}
        </div>
        <button onClick={taoNam} disabled={dangTao} className={`${NUT_CHINH} ml-auto`} data-tao-nam-moi>
          <CalendarPlus size={14} /> Tạo năm tài chính {namTiep}
        </button>
        <button onClick={dong} className={NUT_PHU} title="Đóng"><X size={14} /></button>
      </div>
      <div className="px-4 py-2 text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
        <span>Năm <b>{nam}</b>: 01/01/{nam} – 31/12/{nam}</span>
        {cfg?.tiepNoi ? <span>Tiếp nối năm <b>{cfg.tiepNoi}</b></span> : null}
        {daNhapSoDu(cfg) ? <span>Cập nhật số dư: {cfg!.capNhatBoi} · {cfg!.capNhatLuc}</span>
          : <span className="text-amber-700 font-bold">Chưa nhập số dư đầu kỳ — dòng tiền đang tạm tính bằng số dư cuối năm {nam - 1}</span>}
      </div>
      <div className="overflow-x-auto px-4 pb-3">
        <table className="bang-excel w-full text-left min-w-[880px]" data-bang-so-du>
          <thead>
            <tr>
              <th>Tài khoản tiền</th>
              <th className="text-right w-48">Số dư đầu kỳ (nhập tay)</th>
              <th className="text-right w-44">Cuối năm {nam - 1} · đối chiếu</th>
              <th className="text-right w-40">Phát sinh thuần {nam}</th>
              <th className="text-right w-44">Số dư cuối kỳ (tạm tính)</th>
            </tr>
          </thead>
          <tbody>
            {TAI_KHOAN_TIEN.map((t, r) => {
              const v = so(cfg?.soDuDau?.[t.code]);
              const lech = daNhapSoDu(cfg) && coNamTruoc && Math.abs(v - so(cuoiTruoc[t.code])) >= 1;
              return (
                <tr key={t.code} data-so-du={t.code}>
                  <td><b>{t.code}</b> <span className="text-slate-600">— {t.name}</span></td>
                  <OExcel luoi="sodu" r={r} c={0} choSua giaTri={v} onLuu={x => luuSoDu(t.code, x)} className="text-right"
                    title={lech ? `Lệch ${Math.round(v - so(cuoiTruoc[t.code])).toLocaleString('vi-VN')} so với cuối năm ${nam - 1}` : 'Ô nhập số dư đầu kỳ'}>
                    <So v={v} dam mau={lech ? 'text-amber-700' : undefined} />
                  </OExcel>
                  <td className="text-right text-slate-500">{coNamTruoc ? <So v={so(cuoiTruoc[t.code])} /> : '—'}</td>
                  <td className="text-right"><So v={so(thuan[t.code])} /></td>
                  <td className="text-right font-bold"><So v={v + so(thuan[t.code])} dam /></td>
                </tr>
              );
            })}
            <tr className="bg-slate-100 font-black">
              <td>Cộng tiền</td>
              <td className="text-right" data-tong-so-du><So v={tongDau} dam /></td>
              <td className="text-right">{coNamTruoc ? <So v={tongTruoc} dam /> : '—'}</td>
              <td className="text-right"><So v={tongThuan} dam /></td>
              <td className="text-right text-indigo-700"><So v={tongDau + tongThuan} dam /></td>
            </tr>
            <tr data-gtgt-dau-nam>
              <td>Thuế GTGT còn được khấu trừ đầu năm <span className="text-[10px] text-slate-500">· chỉ tiêu [22] Quý 1</span></td>
              <OExcel luoi="sodu" r={TAI_KHOAN_TIEN.length} c={0} choSua giaTri={gtgt} onLuu={luuGTGT} className="text-right"><So v={gtgt} /></OExcel>
              <td colSpan={3} className="text-[11px] text-slate-500">Dùng chung với ô [22] ở Báo cáo tài chính → Khai thuế hàng quý</td>
            </tr>
          </tbody>
        </table>
        <p className="text-[11px] text-slate-500 mt-2">
          Ô vàng nhập tay theo sổ phụ ngân hàng / biên bản kiểm quỹ ngày 01/01/{nam} (Enter xuống ô dưới). Cột cuối năm {nam - 1} chỉ để đối chiếu, hệ thống không tự điền.
        </p>
      </div>
    </div>
  );
}
