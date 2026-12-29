/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle, CheckCircle2, DraftingCompass, ChevronLeft, ClipboardCheck, Eye, Factory, FileCheck2, FileText,
  FolderCheck, HardHat, Loader2, Lock, Palette, Paperclip, Plus, Printer, RotateCcw, Send, ShieldCheck, Trash2, Unlock, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import {
  NHAN_KET_QUA, NHAN_LOAI_MAU, NHAN_MUC_DO_NCR, NHAN_NGUON_NCR, NHAN_TT_MAU, NHAN_TT_NCR, TAI_LIEU_BAN_GIAO,
  idShop, mauDaDuyet, mauQuaHan, revMau,
  type KetQuaMau, type LanTrinh, type LoaiMau, type MauTrinhDuyet, type TrangThaiMau,
  idBanGiao, idChot, idVatLieu, ncrQuaHan, soPhieuTiep, tyLeChung, tyLeMuc,
  type BanGhiChatLuong, type ChotHoSo, type HoSoVatLieu, type KetQua, type MucDoNCR, type MucHoSo,
  type NguonNCR, type PhieuNCR, type PhieuNghiemThu, type TaiLieuBanGiao, type TepHoSo, type TrangThaiNCR,
} from '../lib/hoSoChatLuong';
import { KHAU } from '../lib/kpiQC';
import { useQuyen } from '../lib/phanQuyen';
import { getModuleInstances, type ProjectEntry } from '../types';
import { chuanBoPhan } from '../lib/projectCodes';
import { maVatTuHienThi } from '../lib/maVatTuHienThi';
import MaVatTuCopy from '../components/MaVatTuCopy';
import NutHienDuAnCu from '../components/NutHienDuAnCu';
import { useAnDuAnCu, sapXepDuAnTheoNgayTao } from '../lib/duAnCu';
import { useUrlState } from '../lib/deepLink';

import { xemTep } from '../lib/xemTep';
/**
 * HỒ SƠ CHẤT LƯỢNG
 *
 * Một màn cho mỗi dự án, gom 5 nhóm hồ sơ (xem src/lib/hoSoChatLuong.ts):
 * vật liệu đầu vào, QC xưởng, nghiệm thu công trường, phiếu không phù hợp, bàn giao.
 * QC xưởng đọc thẳng từ dữ liệu kiểm hàng của từng cấu kiện — không nhập lại.
 * Đủ 100% thì người có quyền chốt bộ hồ sơ để bàn giao; đã chốt thì khoá chỉnh sửa.
 */

type Tab = 'tong_hop' | 'shop' | 'mau' | 'vat_lieu' | 'qc_xuong' | 'nghiem_thu' | 'ncr' | 'ban_giao';
const TABS: Array<{ ma: Tab; ten: string; icon: React.ReactNode }> = [
  { ma: 'tong_hop', ten: 'Tổng hợp', icon: <FolderCheck size={14} /> },
  { ma: 'shop', ten: 'Trình duyệt shop drawing', icon: <DraftingCompass size={14} /> },
  { ma: 'mau', ten: 'Trình duyệt mẫu', icon: <Palette size={14} /> },
  { ma: 'vat_lieu', ten: 'Vật liệu đầu vào', icon: <FileCheck2 size={14} /> },
  { ma: 'qc_xuong', ten: 'QC xưởng', icon: <Factory size={14} /> },
  { ma: 'nghiem_thu', ten: 'Nghiệm thu công trường', icon: <HardHat size={14} /> },
  { ma: 'ncr', ten: 'Không phù hợp (NCR)', icon: <AlertTriangle size={14} /> },
  { ma: 'ban_giao', ten: 'Bàn giao', icon: <ClipboardCheck size={14} /> },
];

/** Tệp chọn trong form, chưa lưu */
interface TepMoi { tam: string; name: string; size: number; type: string; nhom: string; data: string }

const MAX_ANH = 1600;
const MAX_BYTE = 900000;

/** Nén ảnh về JPEG vừa phải để lưu được trong một document */
async function nenAnh(file: File): Promise<string> {
  const img = await new Promise<HTMLImageElement>((ok, loi) => {
    const r = new FileReader();
    r.onload = () => { const i = new Image(); i.onload = () => ok(i); i.onerror = loi; i.src = String(r.result); };
    r.onerror = loi;
    r.readAsDataURL(file);
  });
  const ty = Math.min(1, MAX_ANH / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * ty);
  c.height = Math.round(img.height * ty);
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  let q = 0.82;
  let ra = c.toDataURL('image/jpeg', q);
  while (ra.length > MAX_BYTE && q > 0.4) { q -= 0.12; ra = c.toDataURL('image/jpeg', q); }
  return ra;
}

const docDataUrl = (f: File) => new Promise<string>((ok, loi) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = loi;
  r.readAsDataURL(f);
});

const homNayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ngayVN = (s?: string) => {
  if (!s) return '';
  const [n, t, g] = s.slice(0, 10).split('-');
  return n && t && g ? `${g}/${t}/${n}` : s;
};
const ngayCua = (v: any): Date | null => {
  if (!v) return null;
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};
const fmtSL = (n: number) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('vi-VN');
const pct = (r: number) => `${Math.round(r * 100)}%`;
const esc = (t: any) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Khung trang in A4 dùng chung cho mọi biểu mẫu của màn này */
const khungIn = (tieuDe: string, soPhieu: string, than: string) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"/>
<title>${esc(soPhieu || tieuDe)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Roboto, Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .dau { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
  .cty { font-size: 15px; font-weight: 800; letter-spacing: .5px; }
  .phu { font-size: 11px; color: #64748b; margin-top: 2px; }
  h1 { font-size: 18px; text-align: center; margin: 16px 0 2px; letter-spacing: 1px; text-transform: uppercase; }
  .ngay { text-align: center; font-size: 12px; color: #475569; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; text-align: left; }
  th { background: #f1f5f9; font-weight: 700; font-size: 11px; color: #334155; }
  table.kv th { width: 170px; }
  .muc { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .4px; color: #0f172a; margin: 14px 0 6px; }
  .dat { color: #047857; font-weight: 700; } .loi { color: #b91c1c; font-weight: 700; } .cho { color: #b45309; font-weight: 700; }
  .ky { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 26px; text-align: center; font-size: 11px; }
  .ky .chuc { font-weight: 700; text-transform: uppercase; }
  .ky .o { height: 62px; }
  .ghitay .ke { border-bottom: 1px dashed #94a3b8; height: 22px; }
  .chan { margin-top: 18px; font-size: 10px; color: #94a3b8; text-align: center; }
  .r { text-align: right; } .c { text-align: center; }
</style></head><body>
  <div class="dau">
    <div><div class="cty">EASYSYSTEM</div><div class="phu">Hồ sơ quản lý chất lượng dự án</div></div>
    <div style="text-align:right"><div class="phu">Số</div><div style="font-weight:800">${esc(soPhieu)}</div></div>
  </div>
  <h1>${esc(tieuDe)}</h1>
  ${than}
  <div class="chan">In từ EASYSYSTEM ngày ${new Date().toLocaleDateString('vi-VN')}</div>
</body></html>`;

const QualityDossierScreen: React.FC<{ projectEntries: ProjectEntry[] }> = ({ projectEntries }) => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const quyen = useQuyen();
  const tenToi = userProfile?.ten_that || user?.displayName || '';

  const coVaiTro = (...ds: string[]) => quyen.vaiTro.some(v => ds.includes(v));
  const quyenGhi = quyen.toanBo
    || coVaiTro('project_manager', 'project_lead', 'qc_manager', 'qc_staff', 'production_director')
    || (!quyen.heMoi && roles.some(r => ['admin', 'mod_x1', 'mod_x2', 'mod_qc'].includes(r)));
  /** Mua hàng và thủ kho được bổ sung CO/CQ cho vật liệu đầu vào */
  const quyenVatLieu = quyenGhi || coVaiTro('purchasing_manager', 'purchasing_staff', 'warehouse_manager');
  const quyenDongNCR = quyen.duocDuyet('dong_ncr');
  const quyenChot = quyen.duocDuyet('chot_ho_so_cl');

  /* ── Dữ liệu ── */
  const [duAn, setDuAn] = useState<any[]>([]);
  const [boq, setBoq] = useState<any[]>([]);
  const [taiLieuDA, setTaiLieuDA] = useState<any[]>([]);
  const [po, setPo] = useState<any[]>([]);
  const [bom, setBom] = useState<any[]>([]);
  const [recs, setRecs] = useState<BanGhiChatLuong[]>([]);
  const [nguoiDung, setNguoiDung] = useState<any[]>([]);
  const [nhanSuCT, setNhanSuCT] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loi = (ten: string) => (e: any) => console.error(`Lỗi tải ${ten}:`, e);
    const nghe = (c: string, dat: (v: any[]) => void, xong?: () => void) =>
      onSnapshot(collection(db, c), s => { dat(s.docs.map(d => ({ id: d.id, ...(d.data() as any) }))); xong?.(); }, loi(c));
    const us = [
      nghe('projectConfigs', setDuAn, () => setLoading(false)),
      nghe('projectBOQ', setBoq),
      nghe('projectDocs', setTaiLieuDA),
      nghe('purchaseOrders', setPo),
      nghe('materialBOM', setBom),
      nghe('qualityRecords', v => setRecs(v as BanGhiChatLuong[])),
      nghe('users', setNguoiDung),
      nghe('constructionTeam', setNhanSuCT),
    ];
    return () => us.forEach(u => u());
  }, []);

  const [ma, setMa] = useState('');
  const [tab, setTab] = useState<Tab>('tong_hop');
  // Đường dẫn cứng: /quality-dossier?project=<mã dự án>&tab=<nhóm hồ sơ>
  useUrlState('project', ma || null, next => setMa(next || ''));
  useUrlState('tab', tab, next => setTab((next && TABS.some(t => t.ma === next) ? next : 'tong_hop') as Tab));
  const homNay = homNayISO();

  // Ẩn dự án tạo trước 25/10/2026 — xem nút "Hiện dự án cũ"
  const { hienDuAnCu, setHienDuAnCu, soDuAnCu, dsHienThi: duAnHienThi } = useAnDuAnCu(duAn);

  const dsDuAn = useMemo(() => sapXepDuAnTheoNgayTao(duAnHienThi
    .filter(d => d.projectCode)
    .map(d => ({ code: d.projectCode as string, name: (d.projectName || d.projectCode) as string, isCompleted: !!d.isCompleted, createdAt: d.createdAt }))), [duAnHienThi]);

  /* ------------------------------------------------------------------
     TÍNH TOÁN THEO DỰ ÁN
     ------------------------------------------------------------------ */
  const tinh = (maDA: string) => {
    const ghi = recs.filter(r => r.projectCode === maDA);
    const vatLieuGhi = ghi.filter(r => r.loai === 'vat_lieu') as HoSoVatLieu[];
    const phieuNT = (ghi.filter(r => r.loai === 'nghiem_thu') as PhieuNghiemThu[])
      .sort((a, b) => (b.soPhieu || '').localeCompare(a.soPhieu || ''));
    const ncr = (ghi.filter(r => r.loai === 'ncr') as PhieuNCR[])
      .sort((a, b) => (b.soPhieu || '').localeCompare(a.soPhieu || ''));
    const banGiao = ghi.filter(r => r.loai === 'ban_giao') as TaiLieuBanGiao[];
    // Shop drawing: lập và trình ở đây; được duyệt thì mới cập nhật sang Dự Án → Shop drawings.
    // Bản vẽ đã có ở Dự Án mà chưa có phiếu (nhập tay trước khi có quy trình) vẫn hiện để lập phiếu bổ sung.
    const phieuShop = ghi.filter(r => r.loai === 'shop') as MauTrinhDuyet[];
    const hoSoShop = taiLieuDA.filter(d => d.projectCode === maDA && d.loai === 'shop' && d.code);
    const shop = [
      ...phieuShop.map(r => {
        const d = hoSoShop.find(x => x.code === r.maBanVe);
        return { code: r.maBanVe || r.soPhieu, name: r.tenMau, maBOQ: r.maWBS || '', rec: r as MauTrinhDuyet | undefined,
          pbHoSo: d ? String(d.phienBan || '') : '', trongHoSo: !!d };
      }),
      ...hoSoShop.filter(d => !phieuShop.some(r => r.maBanVe === d.code)).map(d => ({
        code: String(d.code), name: String(d.name || ''), maBOQ: String(d.maBOQ || ''), rec: undefined as MauTrinhDuyet | undefined,
        pbHoSo: String(d.phienBan || ''), trongHoSo: true,
      })),
    ].sort((a, b) => a.code.localeCompare(b.code));
    const mau = (ghi.filter(r => r.loai === 'mau') as MauTrinhDuyet[])
      .sort((a, b) => (a.soPhieu || '').localeCompare(b.soPhieu || ''));
    const chot = ghi.find(r => r.loai === 'chot') as ChotHoSo | undefined;

    // A. Vật liệu: mã trong BOM của dự án và mã đã đặt mua cho dự án
    const theoMa = new Map<string, { code: string; name: string; unit: string; poList: any[]; trongBOM: boolean }>();
    bom.filter(b => b.projectCode === maDA && b.materialCode).forEach(b => {
      const k = String(b.materialCode);
      if (!theoMa.has(k)) theoMa.set(k, { code: k, name: b.materialName || '', unit: b.unit || '', poList: [], trongBOM: true });
    });
    po.filter(p => p.projectCode === maDA).forEach(p => (p.items || []).forEach((i: any) => {
      const k = String(i.materialCode || '');
      if (!k) return;
      const cu = theoMa.get(k) || { code: k, name: i.materialName || '', unit: i.unit || '', poList: [], trongBOM: false };
      cu.poList.push({ soPO: p.soPO, ncc: p.supplierName, sl: i.quantity, status: p.status, ngayNhan: p.ngayNhan });
      theoMa.set(k, cu);
    }));
    const vatLieu = [...theoMa.values()].sort((a, b) => a.code.localeCompare(b.code)).map(v => {
      const r = vatLieuGhi.find(x => x.materialCode === v.code);
      const coCOCQ = (r?.files || []).some(f => f.nhom === 'co' || f.nhom === 'cq');
      const daNT = r?.ketQua === 'dat' || r?.ketQua === 'dat_dk';
      return { ...v, rec: r, coCOCQ, daNT, xong: coCOCQ && daNT };
    });

    // B. QC xưởng: từng cấu kiện, từng khâu
    const entries = projectEntries.filter(e => e.projectCode === maDA && (e as any).moduleType !== 'bo' && !String(e.id || '').startsWith('completed-'));
    const loiQC: Array<{ key: string; nhan: string; khau: string; notes: string; by: string; date: any; moduleCode: string }> = [];
    const qcRows = entries
      .slice()
      .sort((a: any, b: any) => (a.sortIndex ?? a.stt ?? 0) - (b.sortIndex ?? b.stt ?? 0))
      .map(e => {
        const inst = getModuleInstances(e);
        const sl = inst.length || e.quantity || 1;
        const khau = KHAU.map(k => {
          let dat = 0, loi = 0;
          inst.forEach(i => {
            const f = (i as any)[k.truong];
            if (f?.status === 'pass') dat++;
            else if (f?.status === 'fail') {
              loi++;
              loiQC.push({
                key: `${e.id}|${i.instanceIndex}|${k.ma}`, nhan: `${e.moduleCode} #${i.instanceIndex}/${sl}`,
                khau: k.ten, notes: f.notes || '', by: f.by || '', date: f.date, moduleCode: e.moduleCode || '',
              });
            }
          });
          return { ...k, dat, loi };
        });
        const datDu = inst.filter(i => KHAU.every(k => (i as any)[k.truong]?.status === 'pass')).length;
        return { e, inst, sl, khau, datDu, xong: datDu === sl };
      });
    const tongInst = qcRows.reduce((a, r) => a + r.sl, 0);
    const datInst = qcRows.reduce((a, r) => a + r.datDu, 0);

    // C. Nghiệm thu: đầu mục lắp đặt tại công trường và hàng mua lắp tại công trình
    const wbsNT = boq
      .filter(b => b.projectCode === maDA && chuanBoPhan(b.boPhan) === 'cong_truong' && Number(b.quantity) > 0)
      .sort((a, b) => String(a.code).localeCompare(String(b.code)))
      .map(b => {
        const phieu = phieuNT.filter(p => p.maWBS === b.code);
        const klDat = phieu.filter(p => p.trangThai === 'da_nghiem_thu' && p.ketQua !== 'khong_dat')
          .reduce((a, p) => a + (Number(p.khoiLuong) || 0), 0);
        return { b, phieu, klDat, xong: klDat >= Number(b.quantity) - 1e-9 };
      });

    // E. Bàn giao
    const tlBatBuoc = TAI_LIEU_BAN_GIAO.filter(t => t.batBuoc).map(t => {
      const r = banGiao.find(x => x.maTaiLieu === t.ma);
      return { ...t, rec: r, xong: (r?.files || []).length > 0 };
    });

    const muc: MucHoSo[] = [
      {
        ma: 'A', ten: 'Trình duyệt shop drawing', moTa: 'Bản vẽ triển khai được chủ đầu tư hoặc thiết kế duyệt trước khi bóc tách và sản xuất',
        xong: shop.filter(x => x.rec && mauDaDuyet(x.rec)).length, tong: shop.length,
        thieu: shop.filter(x => !x.rec || !mauDaDuyet(x.rec)).map(x => `${x.code} ${x.name}: ${x.rec ? `${NHAN_TT_MAU[x.rec.trangThai]?.text} (lần ${x.rec.lan})${mauQuaHan(x.rec, homNayISO()) ? ' · quá hạn phản hồi' : ''}` : 'có ở hồ sơ dự án nhưng chưa có phiếu trình duyệt'}`),
      },
      {
        ma: 'B', ten: 'Trình duyệt mẫu', moTa: 'Mẫu màu, bề mặt, phụ kiện, thành phẩm được chủ đầu tư hoặc thiết kế duyệt',
        xong: mau.filter(mauDaDuyet).length, tong: mau.length,
        thieu: mau.filter(m => !mauDaDuyet(m)).map(m => `${m.soPhieu} ${m.tenMau}: ${NHAN_TT_MAU[m.trangThai]?.text || m.trangThai}${m.lan > 1 || m.trangThai === 'khong_duyet' ? ` (${revMau(m.lan)})` : ''}${mauQuaHan(m, homNayISO()) ? ' · quá hạn phản hồi' : ''}`),
      },
      {
        ma: 'C', ten: 'Vật liệu đầu vào', moTa: 'CO/CQ và biên bản nghiệm thu từng mã vật tư',
        xong: vatLieu.filter(v => v.xong).length, tong: vatLieu.length,
        thieu: vatLieu.filter(v => !v.xong).map(v => `${v.code}: ${!v.coCOCQ ? 'thiếu CO/CQ' : ''}${!v.coCOCQ && !v.daNT ? ', ' : ''}${!v.daNT ? (v.rec?.ketQua === 'khong_dat' ? 'nghiệm thu không đạt' : 'chưa nghiệm thu') : ''}`),
      },
      {
        ma: 'D', ten: 'QC tại xưởng', moTa: 'Cấu kiện đạt đủ 4 khâu: hàng trắng, sơn, hoàn thiện, đóng gói',
        xong: datInst, tong: tongInst,
        thieu: qcRows.filter(r => !r.xong).map(r => `${r.e.moduleCode}: ${r.datDu}/${r.sl} cái đạt đủ 4 khâu${r.khau.some(k => k.loi) ? ` · ${r.khau.filter(k => k.loi).map(k => `${k.loi} lỗi ${k.ten.toLowerCase()}`).join(', ')}` : ''}`),
      },
      {
        ma: 'E', ten: 'Nghiệm thu công trường', moTa: 'Khối lượng nghiệm thu đạt so với khối lượng hợp đồng theo WBS',
        xong: wbsNT.filter(w => w.xong).length, tong: wbsNT.length,
        thieu: wbsNT.filter(w => !w.xong).map(w => `${w.b.code} ${w.b.name}: ${fmtSL(w.klDat)}/${fmtSL(w.b.quantity)} ${w.b.unit || ''}`),
      },
      {
        ma: 'F', ten: 'Sự không phù hợp (NCR)', moTa: 'Mọi phiếu NCR phải được khắc phục và xác nhận đóng',
        xong: ncr.filter(n => n.trangThai === 'da_dong').length, tong: ncr.length,
        thieu: ncr.filter(n => n.trangThai !== 'da_dong').map(n => `${n.soPhieu} · ${n.doiTuong} · ${NHAN_TT_NCR[n.trangThai]?.text || n.trangThai}`),
      },
      {
        ma: 'G', ten: 'Tài liệu bàn giao', moTa: 'Biên bản bàn giao, hoàn công, hướng dẫn sử dụng, bảo hành',
        xong: tlBatBuoc.filter(t => t.xong).length, tong: tlBatBuoc.length,
        thieu: tlBatBuoc.filter(t => !t.xong).map(t => t.ten),
      },
    ];
    // Lỗi QC chưa có NCR nào theo dõi
    const loiChuaNCR = loiQC.filter(l => !ncr.some(n => n.lienKetQC === l.key));
    return {
      ghi, shop, mau, vatLieu, qcRows, tongInst, datInst, loiQC, loiChuaNCR, wbsNT, phieuNT, ncr, banGiao, tlBatBuoc, chot, muc,
      tyLe: tyLeChung(muc),
    };
  };

  const kq = useMemo(() => (ma ? tinh(ma) : null), [ma, recs, boq, po, bom, projectEntries, taiLieuDA]);
  const daChot = !!kq?.chot;

  /* ------------------------------------------------------------------
     TỆP ĐÍNH KÈM
     ------------------------------------------------------------------ */
  /** Xem tệp hồ sơ: cửa sổ xem chung (xem + tải về) */
  const setTepXem = (x: { ten: string; url: string; type: string } | null) => { if (x) xemTep({ ten: x.ten, url: x.url, type: x.type }); };

  const chonTep = async (fs: FileList | null, nhom: string): Promise<TepMoi[]> => {
    const ra: TepMoi[] = [];
    if (!fs) return ra;
    for (const f of Array.from(fs)) {
      try {
        if (f.type.startsWith('image/')) {
          const data = await nenAnh(f);
          ra.push({ tam: `${Date.now()}_${Math.random()}`, name: f.name.replace(/\.\w+$/, '.jpg'), size: Math.round(data.length * 0.75), type: 'image/jpeg', nhom, data });
        } else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          const data = await docDataUrl(f);
          if (data.length > 950000) { showError(`"${f.name}" lớn hơn 700KB. Scan lại ở độ phân giải thấp hơn hoặc chụp ảnh từng trang.`, 'File quá lớn'); continue; }
          ra.push({ tam: `${Date.now()}_${Math.random()}`, name: f.name, size: f.size, type: 'application/pdf', nhom, data });
        } else {
          showError(`"${f.name}" không phải PDF hoặc ảnh.`, 'Sai định dạng');
        }
      } catch (err) {
        console.error('Lỗi đọc tệp:', err);
        showError(`Không đọc được "${f.name}".`);
      }
    }
    return ra;
  };

  /** Ghi tệp mới vào qualityFiles, xoá tệp đã bỏ, trả về danh sách tệp của bản ghi */
  const luuTep = async (cu: TepHoSo[], moi: TepMoi[], bo: string[]): Promise<TepHoSo[]> => {
    for (const id of bo) await deleteDoc(doc(db, 'qualityFiles', id)).catch(() => {});
    const them: TepHoSo[] = [];
    for (const t of moi) {
      const id = `qf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'qualityFiles', id), { value: t.data, name: t.name, type: t.type, createdAt: serverTimestamp() });
      them.push({ id, name: t.name, size: t.size, type: t.type, nhom: t.nhom, uploadedAt: homNay, uploadedBy: tenToi });
    }
    return [...cu.filter(f => !bo.includes(f.id)), ...them];
  };

  const moTep = async (t: TepHoSo) => {
    try {
      const snap = await getDoc(doc(db, 'qualityFiles', t.id));
      const url = (snap.data() as any)?.value;
      if (!url) throw new Error('missing');
      const type = t.type || (String(url).startsWith('data:image') ? 'image/jpeg' : 'application/pdf');
      let xem = String(url);
      // PDF mở qua blob URL: trình xem PDF của trình duyệt chặn data URL trong một số khung nhúng
      if (!type.startsWith('image/')) {
        try { xem = URL.createObjectURL(await (await fetch(xem)).blob()); } catch { /* giữ data URL */ }
      }
      setTepXem({ ten: t.name, url: xem, type });
    } catch (err) {
      console.error('Lỗi mở tệp:', err);
      showError(`Không mở được "${t.name}".`);
    }
  };

  /* ------------------------------------------------------------------
     BẢN IN
     ------------------------------------------------------------------ */
  const [banIn, setBanIn] = useState<{ ten: string; html: string } | null>(null);
  const khungRef = useRef<HTMLIFrameElement>(null);
  const tenDuAn = (m: string) => dsDuAn.find(d => d.code === m)?.name || m;

  const inMucLuc = () => {
    if (!kq) return;
    const than = `
      <div class="ngay">Dự án ${esc(ma)} — ${esc(tenDuAn(ma))}</div>
      <table class="kv">
        <tr><th>Mức độ đầy đủ</th><td><b>${pct(kq.tyLe)}</b></td></tr>
        <tr><th>Trạng thái</th><td>${kq.chot ? `Đã chốt bởi ${esc(kq.chot.chotBoi)} ngày ${esc(ngayVN(kq.chot.chotLuc))}` : 'Chưa chốt'}</td></tr>
      </table>
      <table>
        <tr><th style="width:36px">Mục</th><th>Nhóm hồ sơ</th><th class="r" style="width:90px">Đã có</th><th class="c" style="width:80px">Tỷ lệ</th><th>Còn thiếu</th></tr>
        ${kq.muc.map(m => `<tr><td class="c"><b>${m.ma}</b></td><td><b>${esc(m.ten)}</b><div class="phu">${esc(m.moTa)}</div></td>
          <td class="r">${m.xong}/${m.tong}</td><td class="c ${tyLeMuc(m) >= 1 ? 'dat' : 'cho'}">${m.tong ? pct(tyLeMuc(m)) : '—'}</td>
          <td>${m.thieu.length ? m.thieu.slice(0, 12).map(esc).join('<br/>') + (m.thieu.length > 12 ? `<br/>… và ${m.thieu.length - 12} mục khác` : '') : '<span class="dat">Đủ</span>'}</td></tr>`).join('')}
      </table>
      <div class="muc">A. Trình duyệt shop drawing</div>
      <table><tr><th>Mã bản vẽ</th><th>Tên bản vẽ</th><th>WBS</th><th class="c">Phiên bản trình</th><th class="c">Lần trình</th><th>Kết quả</th><th>Ngày</th></tr>
        ${kq.shop.length ? kq.shop.map(x => { const l = x.rec?.lichSu[x.rec.lichSu.length - 1]; return `<tr><td>${esc(x.code)}</td><td>${esc(x.name)}</td><td>${esc(x.maBOQ)}</td><td class="c">${esc(l?.phienBan || x.pbHoSo)}</td>
          <td class="c">${x.rec ? x.rec.lan : '—'}</td><td class="${x.rec && mauDaDuyet(x.rec) ? 'dat' : x.rec?.trangThai === 'khong_duyet' ? 'loi' : 'cho'}">${x.rec ? esc(NHAN_TT_MAU[x.rec.trangThai]?.text) : 'Chưa trình'}</td><td>${esc(ngayVN(l?.ngayPhanHoi || l?.ngayTrinh))}</td></tr>`; }).join('') : '<tr><td colspan="7" class="c">Dự án chưa khai báo shop drawing</td></tr>'}
      </table>
      <div class="muc">B. Trình duyệt mẫu</div>
      <table><tr><th>Số phiếu</th><th>Mẫu</th><th>Áp dụng</th><th>Bên duyệt</th><th class="c">Lần trình</th><th>Kết quả</th><th>Ngày</th></tr>
        ${kq.mau.length ? kq.mau.map(m => { const l = m.lichSu[m.lichSu.length - 1]; return `<tr><td>${esc(m.soPhieu)}</td><td>${esc(m.tenMau)}<div class="phu">${esc(NHAN_LOAI_MAU[m.loaiMau])}${m.maMau ? ` · ${esc(m.maMau)}` : ''}</div></td>
          <td>${esc(m.maWBS || '')} ${esc(m.viTri || '')}</td><td>${esc(m.benDuyet)}</td><td class="c">${esc(revMau(m.lan))}</td>
          <td class="${mauDaDuyet(m) ? 'dat' : m.trangThai === 'khong_duyet' ? 'loi' : 'cho'}">${esc(NHAN_TT_MAU[m.trangThai]?.text)}</td><td>${esc(ngayVN(l?.ngayPhanHoi || l?.ngayTrinh))}</td></tr>`; }).join('') : '<tr><td colspan="7" class="c">Chưa có mẫu</td></tr>'}
      </table>
      <div class="muc">C. Vật liệu đầu vào</div>
      <table><tr><th>Mã vật tư</th><th>Tên vật tư</th><th>Đơn hàng</th><th class="c">CO/CQ</th><th class="c">Nghiệm thu</th><th>Ngày</th></tr>
        ${kq.vatLieu.map(v => `<tr><td>${esc(v.code)}</td><td>${esc(v.name)}</td><td>${esc(v.poList.map(p => p.soPO).join(', ') || 'Xuất từ tồn kho')}</td>
          <td class="c ${v.coCOCQ ? 'dat' : 'loi'}">${v.coCOCQ ? 'Có' : 'Thiếu'}</td>
          <td class="c">${v.rec?.ketQua ? esc(NHAN_KET_QUA[v.rec.ketQua].text) : '<span class="cho">Chưa</span>'}</td><td>${esc(ngayVN(v.rec?.ngayNghiemThu))}</td></tr>`).join('')}
      </table>
      <div class="muc">E. Biên bản nghiệm thu công trường</div>
      <table><tr><th>Số phiếu</th><th>WBS</th><th>Công việc</th><th class="r">Khối lượng</th><th>Ngày</th><th>Kết quả</th></tr>
        ${kq.phieuNT.length ? kq.phieuNT.map(p => `<tr><td>${esc(p.soPhieu)}</td><td>${esc(p.maWBS)}</td><td>${esc(p.tenCongViec)}</td><td class="r">${fmtSL(p.khoiLuong)} ${esc(p.donVi)}</td>
          <td>${esc(ngayVN(p.ngayNghiemThu))}</td><td>${p.trangThai === 'da_nghiem_thu' && p.ketQua ? esc(NHAN_KET_QUA[p.ketQua].text) : '<span class="cho">Chờ nghiệm thu</span>'}</td></tr>`).join('') : '<tr><td colspan="6" class="c">Chưa có phiếu</td></tr>'}
      </table>
      <div class="muc">F. Phiếu không phù hợp</div>
      <table><tr><th>Số NCR</th><th>Ngày</th><th>Nguồn</th><th>Đối tượng</th><th>Mô tả</th><th>Trạng thái</th></tr>
        ${kq.ncr.length ? kq.ncr.map(n => `<tr><td>${esc(n.soPhieu)}</td><td>${esc(ngayVN(n.ngayPhatHien))}</td><td>${esc(NHAN_NGUON_NCR[n.nguon])}</td><td>${esc(n.doiTuong)}</td><td>${esc(n.moTa)}</td>
          <td class="${n.trangThai === 'da_dong' ? 'dat' : 'cho'}">${esc(NHAN_TT_NCR[n.trangThai]?.text)}</td></tr>`).join('') : '<tr><td colspan="6" class="c">Không có</td></tr>'}
      </table>
      <div class="ky">
        <div><div class="chuc">Người lập</div><div class="o"></div><div>${esc(tenToi)}</div></div>
        <div><div class="chuc">Trưởng phòng QC</div><div class="o"></div></div>
        <div><div class="chuc">Quản lý dự án</div><div class="o"></div></div>
      </div>`;
    setBanIn({ ten: `Mục lục hồ sơ chất lượng ${ma}`, html: khungIn('Mục lục hồ sơ chất lượng', `HSCL-${ma}`, than) });
  };

  const inQCXuong = () => {
    if (!kq) return;
    const o = (f: any) => !f?.status ? '<td class="c">—</td>'
      : `<td class="c ${f.status === 'pass' ? 'dat' : f.status === 'fail' ? 'loi' : 'cho'}">${f.status === 'pass' ? 'Đạt' : f.status === 'fail' ? 'Lỗi' : 'Chờ'}<div class="phu">${esc(f.by || '')}${ngayCua(f.date) ? ` · ${ngayCua(f.date)!.toLocaleDateString('vi-VN')}` : ''}</div></td>`;
    const than = `
      <div class="ngay">Dự án ${esc(ma)} — ${esc(tenDuAn(ma))} · ${kq.datInst}/${kq.tongInst} cấu kiện đạt đủ 4 khâu</div>
      <table>
        <tr><th>Cấu kiện</th><th>Tên</th>${KHAU.map(k => `<th class="c">${esc(k.ten)}</th>`).join('')}</tr>
        ${kq.qcRows.map(r => r.inst.map(i => `<tr><td><b>${esc(r.e.moduleCode)}</b> #${i.instanceIndex}/${r.sl}</td><td>${esc((r.e as any).displayName || r.e.moduleCode)}</td>
          ${KHAU.map(k => o((i as any)[k.truong])).join('')}</tr>`).join('')).join('')}
      </table>
      <div class="ky">
        <div><div class="chuc">Nhân viên QC</div><div class="o"></div></div>
        <div><div class="chuc">Trưởng phòng QC</div><div class="o"></div></div>
        <div><div class="chuc">Quản đốc sản xuất</div><div class="o"></div></div>
      </div>`;
    setBanIn({ ten: `Biên bản QC xưởng ${ma}`, html: khungIn('Biên bản kiểm tra chất lượng tại xưởng', `QCX-${ma}`, than) });
  };

  const inNghiemThu = (p: PhieuNghiemThu) => {
    const tp = p.thanhPhan || [];
    const than = `
      <div class="ngay">Dự án ${esc(p.projectCode)} — ${esc(tenDuAn(p.projectCode))}</div>
      <table class="kv">
        <tr><th>Đối tượng nghiệm thu</th><td>${esc(p.maWBS)} — ${esc(p.tenCongViec)}</td></tr>
        <tr><th>Vị trí</th><td>${esc(p.viTri || '')}</td></tr>
        <tr><th>Khối lượng</th><td>${fmtSL(p.khoiLuong)} ${esc(p.donVi || '')}</td></tr>
        <tr><th>Ngày yêu cầu</th><td>${esc(ngayVN(p.ngayYeuCau))}</td></tr>
        <tr><th>Thời gian nghiệm thu</th><td>${esc(ngayVN(p.ngayNghiemThu))}</td></tr>
      </table>
      <div class="muc">Thành phần tham gia</div>
      <table><tr><th>Họ và tên</th><th>Chức danh</th><th>Đơn vị</th></tr>
        ${tp.length ? tp.map(t => `<tr><td>${esc(t.ten)}</td><td>${esc(t.chucDanh)}</td><td>${esc(t.donVi)}</td></tr>`).join('') : '<tr><td colspan="3">&nbsp;</td></tr>'}
      </table>
      <div class="muc">Căn cứ nghiệm thu</div>
      <table><tr><td>Hợp đồng và BOQ dự án ${esc(p.projectCode)}; shop drawing đã duyệt; spec vật liệu đã duyệt; biên bản nghiệm thu vật liệu đầu vào; nhật ký thi công.</td></tr></table>
      <div class="muc">Kết luận</div>
      ${p.trangThai === 'da_nghiem_thu' && p.ketQua
        ? `<table class="kv"><tr><th>Kết quả</th><td class="${p.ketQua === 'khong_dat' ? 'loi' : 'dat'}">${esc(NHAN_KET_QUA[p.ketQua].text)}</td></tr>
           ${p.tonTai ? `<tr><th>Tồn tại phải khắc phục</th><td>${esc(p.tonTai).replace(/\n/g, '<br/>')}</td></tr>` : ''}</table>`
        : '<div class="ghitay"><div class="ke"></div><div class="ke"></div><div class="ke"></div></div><p>☐ Đồng ý nghiệm thu &nbsp;&nbsp; ☐ Đạt có điều kiện &nbsp;&nbsp; ☐ Không đồng ý nghiệm thu</p>'}
      <div class="ky">
        <div><div class="chuc">Đại diện nhà thầu</div><div class="o"></div><div>${esc(tp.find(t => /draco/i.test(t.donVi))?.ten || '')}</div></div>
        <div><div class="chuc">Giám sát</div><div class="o"></div><div>${esc(tp.find(t => /giám sát/i.test(t.chucDanh))?.ten || '')}</div></div>
        <div><div class="chuc">Đại diện chủ đầu tư</div><div class="o"></div><div>${esc(tp.find(t => /chủ đầu tư/i.test(t.chucDanh))?.ten || '')}</div></div>
      </div>`;
    setBanIn({ ten: p.soPhieu, html: khungIn('Biên bản nghiệm thu công việc', p.soPhieu, than) });
  };

  const inNCR = (n: PhieuNCR) => {
    const than = `
      <div class="ngay">Dự án ${esc(n.projectCode)} — ${esc(tenDuAn(n.projectCode))}</div>
      <table class="kv">
        <tr><th>Ngày phát hiện</th><td>${esc(ngayVN(n.ngayPhatHien))}</td></tr>
        <tr><th>Nguồn phát hiện</th><td>${esc(NHAN_NGUON_NCR[n.nguon])}</td></tr>
        <tr><th>Đối tượng</th><td>${esc(n.doiTuong)}</td></tr>
        <tr><th>Mức độ</th><td>${esc(NHAN_MUC_DO_NCR[n.mucDo]?.text)}</td></tr>
        <tr><th>Mô tả sự không phù hợp</th><td>${esc(n.moTa).replace(/\n/g, '<br/>')}</td></tr>
        <tr><th>Nguyên nhân</th><td>${esc(n.nguyenNhan || '').replace(/\n/g, '<br/>')}</td></tr>
        <tr><th>Biện pháp khắc phục</th><td>${esc(n.bienPhap || '').replace(/\n/g, '<br/>')}</td></tr>
        <tr><th>Người phụ trách</th><td>${esc(n.phuTrachTen || '')}${n.hanXuLy ? ` · hạn ${esc(ngayVN(n.hanXuLy))}` : ''}</td></tr>
        <tr><th>Kết quả khắc phục</th><td>${esc(n.ketQuaKhacPhuc || '').replace(/\n/g, '<br/>')}</td></tr>
        <tr><th>Trạng thái</th><td>${esc(NHAN_TT_NCR[n.trangThai]?.text)}${n.dongBoi ? ` · đóng bởi ${esc(n.dongBoi)} ngày ${esc(ngayVN(n.dongLuc))}` : ''}</td></tr>
      </table>
      <div class="ky">
        <div><div class="chuc">Người lập phiếu</div><div class="o"></div><div>${esc(n.createdByName || '')}</div></div>
        <div><div class="chuc">Người khắc phục</div><div class="o"></div><div>${esc(n.phuTrachTen || '')}</div></div>
        <div><div class="chuc">Xác nhận đóng</div><div class="o"></div><div>${esc(n.dongBoi || '')}</div></div>
      </div>`;
    setBanIn({ ten: n.soPhieu, html: khungIn('Phiếu báo cáo sự không phù hợp', n.soPhieu, than) });
  };

  /* ------------------------------------------------------------------
     TRÌNH DUYỆT MẪU
     ------------------------------------------------------------------ */
  type FormMau = {
    kieu: 'mau' | 'shop'; maBanVe: string; phienBan: string;
    id?: string; soPhieu: string; tenMau: string; loaiMau: LoaiMau; maWBS: string; maVatTu: string; thuongHieu: string;
    maMau: string; viTri: string; benDuyet: string; hanPhanHoi: string; luuMau: string; trangThai: TrangThaiMau;
    lan: number; lichSu: LanTrinh[]; filesNhap: TepHoSo[]; moi: TepMoi[]; bo: string[];
    ketQua: KetQuaMau | ''; ngayPhanHoi: string; nguoiDuyet: string; yKien: string; phMoi: TepMoi[];
  };
  const [fMau, setFMau] = useState<FormMau | null>(null);
  const quyenMau = quyenVatLieu;
  const BEN_DUYET = ['Chủ đầu tư', 'Tư vấn thiết kế', 'Tư vấn giám sát', 'Chủ đầu tư và tư vấn thiết kế'];
  const hanSau = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  const moMau = (m?: MauTrinhDuyet) => {
    if (!kq) return;
    const kieu: 'mau' | 'shop' = m?.loai === 'shop' ? 'shop' : 'mau';
    const pbShop = kieu === 'shop' && m ? String((m as any).phienBanTrinh || m.lichSu?.[m.lichSu.length - 1]?.phienBan || 'Rev.00') : '';
    setFMau(m ? {
      kieu, maBanVe: m.maBanVe || '', phienBan: pbShop,
      id: m.id, soPhieu: m.soPhieu, tenMau: m.tenMau, loaiMau: m.loaiMau, maWBS: m.maWBS || '', maVatTu: m.maVatTu || '',
      thuongHieu: m.thuongHieu || '', maMau: m.maMau || '', viTri: m.viTri || '', benDuyet: m.benDuyet || BEN_DUYET[0],
      hanPhanHoi: m.hanPhanHoi || '', luuMau: m.luuMau || '', trangThai: m.trangThai, lan: m.lan || 1, lichSu: m.lichSu || [],
      filesNhap: m.filesNhap || [], moi: [], bo: [], ketQua: '', ngayPhanHoi: homNay, nguoiDuyet: '', yKien: '', phMoi: [],
    } : {
      kieu: 'mau', maBanVe: '', phienBan: '',
      soPhieu: soPhieuTiep('TDM', ma, kq.mau.map(x => x.soPhieu)), tenMau: '', loaiMau: 'mau_son', maWBS: '', maVatTu: '',
      thuongHieu: '', maMau: '', viTri: '', benDuyet: BEN_DUYET[0], hanPhanHoi: hanSau(5), luuMau: '', trangThai: 'chuan_bi',
      lan: 1, lichSu: [], filesNhap: [], moi: [], bo: [], ketQua: '', ngayPhanHoi: homNay, nguoiDuyet: '', yKien: '', phMoi: [],
    });
  };

  /** Nâng phiên bản bản vẽ: Rev.02 → Rev.03 */
  const tangRev = (pb: string) => {
    const m = /^(.*?)(\d+)$/.exec(pb || '');
    return m ? `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}` : 'Rev.01';
  };

  /**
   * Lập phiếu trình shop drawing. Không truyền gì = bản vẽ mới (mã tự sinh);
   * truyền bản vẽ đã có ở Dự Án mà chưa có phiếu = lập phiếu bổ sung cho bản vẽ đó.
   */
  const moShop = (x?: { code: string; name: string; pbHoSo: string; maBOQ: string; rec?: MauTrinhDuyet }) => {
    if (!kq) return;
    if (x?.rec) return moMau(x.rec);
    const maMoi = x?.code || soPhieuTiep('SD', ma, kq.shop.map(s => s.code));
    setFMau({
      kieu: 'shop', maBanVe: maMoi, phienBan: x?.pbHoSo || 'Rev.00',
      soPhieu: soPhieuTiep('TSD', ma, kq.shop.map(s => s.rec?.soPhieu || '')), tenMau: x?.name || '', loaiMau: 'khac', maWBS: x?.maBOQ || '',
      maVatTu: '', thuongHieu: '', maMau: maMoi, viTri: '', benDuyet: BEN_DUYET[3], hanPhanHoi: hanSau(5), luuMau: '',
      trangThai: 'chuan_bi', lan: 1, lichSu: [], filesNhap: [], moi: [], bo: [], ketQua: '', ngayPhanHoi: homNay, nguoiDuyet: '', yKien: '', phMoi: [],
    });
  };

  /**
   * Đưa shop drawing đã duyệt vào hồ sơ dự án: tạo mới hoặc thay bằng phiên bản vừa duyệt.
   * Dự Án, Kỹ thuật và Đơn hàng sản xuất chỉ đọc shop drawing từ hồ sơ này.
   */
  const capNhatHoSoDuAn = async (r: any, lanDuyet: LanTrinh) => {
    const daCo = taiLieuDA.find(d => d.projectCode === ma && d.loai === 'shop' && d.code === r.maBanVe);
    const hoSo: any = {
      projectCode: ma, loai: 'shop', code: r.maBanVe, name: r.tenMau, phienBan: lanDuyet.phienBan || r.phienBanTrinh || '',
      boPhan: daCo?.boPhan || 'nha_may', maBOQ: r.maWBS || '',
      files: (lanDuyet.files || []).map(f => ({ name: f.name, size: f.size, uploadedAt: ngayVN(lanDuyet.ngayTrinh), uploadedBy: lanDuyet.nguoiTrinh, qualityFileId: f.id })),
      ghiChu: lanDuyet.yKien ? `Ý kiến duyệt: ${lanDuyet.yKien}` : '',
      nguonDuyet: {
        soPhieu: r.soPhieu, lan: lanDuyet.lan, ketQua: lanDuyet.ketQua, ngayDuyet: lanDuyet.ngayPhanHoi || homNay,
        nguoiDuyet: lanDuyet.nguoiDuyet || '', yKien: lanDuyet.yKien || '',
      },
      capNhatLuc: serverTimestamp(), capNhatBoi: tenToi,
    };
    if (daCo?.id) await updateDoc(doc(db, 'projectDocs', daCo.id), hoSo);
    else await setDoc(doc(db, 'projectDocs', idShop(ma, r.maBanVe)), { ...hoSo, createdAt: serverTimestamp(), createdByName: tenToi });
    return `${r.maBanVe} ${hoSo.phienBan}`.trim();
  };

  const luuMauTD = async (viec: 'luu' | 'trinh' | 'phan_hoi' | 'trinh_lai', boQuaPhienBan = false) => {
    if (!fMau) return;
    const laShop = fMau.kieu === 'shop';
    if (!fMau.tenMau.trim()) return showError(laShop ? 'Nhập tên bản vẽ.' : 'Nhập tên mẫu.', 'Thiếu thông tin');
    if (laShop && !fMau.id) {
      if (!fMau.maBanVe.trim()) return showError('Nhập mã bản vẽ.', 'Thiếu thông tin');
      if (kq?.shop.some(x => x.rec && x.code === fMau.maBanVe.trim())) return showError(`Mã ${fMau.maBanVe} đã có phiếu trình.`, 'Trùng mã');
    }
    if (laShop && viec === 'trinh' && !fMau.phienBan.trim()) return showError('Ghi phiên bản bản vẽ trình (ví dụ Rev.00).', 'Thiếu thông tin');
    if (viec === 'trinh') {
      const soTep = fMau.filesNhap.filter(f => !fMau.bo.includes(f.id)).length + fMau.moi.length;
      if (soTep === 0) return showError(laShop ? 'Đính kèm file bản vẽ (PDF) trước khi trình.' : 'Đính kèm ít nhất một ảnh mẫu hoặc catalogue trước khi trình.', laShop ? 'Thiếu bản vẽ' : 'Thiếu mẫu');
      if (!fMau.hanPhanHoi) return showError('Chọn hạn phản hồi của bên duyệt.', 'Thiếu thông tin');
      const pbTruoc = fMau.lichSu[fMau.lichSu.length - 1]?.phienBan;
      if (laShop && !boQuaPhienBan && pbTruoc && pbTruoc === fMau.phienBan) {
        return showConfirm({
          title: 'Phiên bản chưa nâng',
          message: `Lần trình trước đã dùng ${pbTruoc}. Bản vẽ đã sửa nên nâng phiên bản (ví dụ ${tangRev(pbTruoc)}). Vẫn trình với ${pbTruoc}?`,
          onConfirm: () => { luuMauTD('trinh', true); },
        });
      }
    }
    if (viec === 'phan_hoi') {
      if (!fMau.ketQua) return showError('Chọn kết quả duyệt.', 'Thiếu thông tin');
      if (!fMau.nguoiDuyet.trim()) return showError('Ghi người duyệt của bên chủ đầu tư hoặc thiết kế.', 'Thiếu thông tin');
      if (fMau.ketQua !== 'duyet' && !fMau.yKien.trim()) return showError('Ghi ý kiến của bên duyệt.', 'Thiếu thông tin');
    }
    setDangLuu(true);
    try {
      let filesNhap = await luuTep(fMau.filesNhap, fMau.moi, fMau.bo);
      let lichSu = [...fMau.lichSu];
      let trangThai = fMau.trangThai;
      let lan = fMau.lan;
      if (viec === 'trinh') {
        lichSu = [...lichSu.filter(l => l.lan !== lan), { lan, ngayTrinh: homNay, nguoiTrinh: tenToi, files: filesNhap, ...(laShop ? { phienBan: fMau.phienBan } : {}) }];
        filesNhap = [];
        trangThai = 'da_trinh';
      } else if (viec === 'phan_hoi') {
        const filesPhanHoi = await luuTep([], fMau.phMoi, []);
        lichSu = lichSu.map((l, i) => i === lichSu.length - 1 ? {
          ...l, ketQua: fMau.ketQua as KetQuaMau, ngayPhanHoi: fMau.ngayPhanHoi, nguoiDuyet: fMau.nguoiDuyet.trim(),
          yKien: fMau.yKien.trim(), filesPhanHoi,
        } : l);
        trangThai = fMau.ketQua as KetQuaMau;
      } else if (viec === 'trinh_lai') {
        lan += 1;
        trangThai = 'chuan_bi';
      }
      const pbTrinh = laShop ? (viec === 'trinh_lai' ? tangRev(fMau.phienBan) : fMau.phienBan.trim()) : '';
      const data: any = {
        loai: fMau.kieu, ...(laShop ? { maBanVe: fMau.maBanVe.trim(), phienBanTrinh: pbTrinh } : {}), projectCode: ma, soPhieu: fMau.soPhieu, tenMau: fMau.tenMau.trim(), loaiMau: fMau.loaiMau,
        maWBS: fMau.maWBS, maVatTu: fMau.maVatTu.trim(), thuongHieu: fMau.thuongHieu.trim(), maMau: fMau.maMau.trim(),
        viTri: fMau.viTri.trim(), benDuyet: fMau.benDuyet, hanPhanHoi: viec === 'trinh_lai' ? hanSau(5) : fMau.hanPhanHoi,
        luuMau: fMau.luuMau.trim(), trangThai, lan, lichSu, filesNhap,
      };
      let id = fMau.id;
      if (id) await updateDoc(doc(db, 'qualityRecords', id), data);
      else if (laShop) {
        // Mỗi bản vẽ một phiếu, id cố định theo mã bản vẽ
        id = idShop(ma, fMau.maBanVe.trim());
        await setDoc(doc(db, 'qualityRecords', id), { ...data, createdAt: serverTimestamp(), createdByName: tenToi });
      } else id = (await addDoc(collection(db, 'qualityRecords'), { ...data, createdAt: serverTimestamp(), createdByName: tenToi })).id;
      // Shop drawing được duyệt → cập nhật vào hồ sơ dự án (Dự Án → Shop drawings)
      let daCapNhatHoSo = '';
      if (laShop && viec === 'phan_hoi' && (trangThai === 'duyet' || trangThai === 'duyet_y_kien')) {
        daCapNhatHoSo = await capNhatHoSoDuAn({ ...data, soPhieu: fMau.soPhieu }, lichSu[lichSu.length - 1]);
      }
      if (viec === 'trinh_lai') {
        // Giữ form mở để đính kèm mẫu mới cho lần trình sau
        setFMau({ ...fMau, id, lan, trangThai, lichSu, filesNhap, moi: [], bo: [], hanPhanHoi: data.hanPhanHoi, ketQua: '', yKien: '', phMoi: [], phienBan: pbTrinh || fMau.phienBan });
        showSuccess(laShop ? `Đã mở lần trình ${lan} với ${pbTrinh} — đính kèm bản vẽ đã sửa rồi bấm Trình duyệt.` : `Đã mở ${revMau(lan)} — đính kèm mẫu đã chỉnh rồi bấm Trình duyệt.`);
      } else {
        const loiNhan = { luu: `Đã lưu ${fMau.soPhieu}.`, trinh: laShop ? `Đã trình ${fMau.maBanVe} ${pbTrinh} (lần ${lan}).` : `Đã trình ${fMau.soPhieu} ${revMau(lan)}.`,
          phan_hoi: daCapNhatHoSo ? `Đã ghi kết quả duyệt ${fMau.soPhieu} và cập nhật ${daCapNhatHoSo} vào hồ sơ dự án.` : `Đã ghi kết quả duyệt ${fMau.soPhieu}.` };
        showSuccess(loiNhan[viec]);
        setFMau(null);
      }
    } catch (err) {
      console.error('Lỗi lưu trình duyệt mẫu:', err);
      showError('Không lưu được phiếu trình duyệt mẫu.');
    } finally { setDangLuu(false); }
  };

  const xoaMau = (m: MauTrinhDuyet) => showConfirm({
    title: 'Xoá phiếu trình duyệt mẫu',
    message: `Xoá ${m.soPhieu}? Tệp đính kèm cũng bị xoá.`,
    onConfirm: async () => {
      try {
        for (const f of [...(m.filesNhap || []), ...(m.lichSu || []).flatMap(l => [...(l.files || []), ...(l.filesPhanHoi || [])])]) {
          await deleteDoc(doc(db, 'qualityFiles', f.id)).catch(() => {});
        }
        await deleteDoc(doc(db, 'qualityRecords', m.id));
        showSuccess(`Đã xoá ${m.soPhieu}.`);
      } catch (err) { console.error(err); showError('Không xoá được.'); }
    },
  });

  const inMau = (m: MauTrinhDuyet) => {
    const choDuyet = m.trangThai === 'da_trinh' || m.trangThai === 'chuan_bi';
    if (m.loai === 'shop') {
      const d = taiLieuDA.find(x => x.projectCode === m.projectCode && x.loai === 'shop' && x.code === m.maBanVe);
      const thanSD = `
      <div class="ngay">Dự án ${esc(m.projectCode)} — ${esc(tenDuAn(m.projectCode))} · Lần trình ${m.lan}</div>
      <table class="kv">
        <tr><th>Mã bản vẽ</th><td><b>${esc(m.maBanVe)}</b></td></tr>
        <tr><th>Tên bản vẽ</th><td>${esc(m.tenMau)}</td></tr>
        <tr><th>Phiên bản trình</th><td>${esc(m.lichSu[m.lichSu.length - 1]?.phienBan || d?.phienBan || '')}</td></tr>
        <tr><th>Hạng mục (WBS)</th><td>${esc(m.maWBS || '')} ${esc(boq.find(b => b.projectCode === m.projectCode && b.code === m.maWBS)?.name || '')}</td></tr>
        <tr><th>Bên duyệt</th><td>${esc(m.benDuyet)}${m.hanPhanHoi ? ` · hạn phản hồi ${esc(ngayVN(m.hanPhanHoi))}` : ''}</td></tr>
        <tr><th>Căn cứ</th><td>Bản vẽ thiết kế đã duyệt, BOQ và spec vật liệu của dự án; hiện trạng đo đạc tại công trình.</td></tr>
      </table>
      <div class="muc">Lịch sử trình duyệt</div>
      <table><tr><th class="c">Lần</th><th>Phiên bản</th><th>Ngày trình</th><th>Người trình</th><th>Kết quả</th><th>Người duyệt</th><th>Ý kiến</th></tr>
        ${(m.lichSu || []).length ? m.lichSu.map(l => `<tr><td class="c">${l.lan}</td><td>${esc(l.phienBan || '')}</td><td>${esc(ngayVN(l.ngayTrinh))}</td><td>${esc(l.nguoiTrinh)}</td>
          <td class="${l.ketQua === 'khong_duyet' ? 'loi' : l.ketQua ? 'dat' : 'cho'}">${l.ketQua ? esc(NHAN_TT_MAU[l.ketQua].text) : 'Chờ phản hồi'}${l.ngayPhanHoi ? `<div class="phu">${esc(ngayVN(l.ngayPhanHoi))}</div>` : ''}</td>
          <td>${esc(l.nguoiDuyet || '')}</td><td>${esc(l.yKien || '')}</td></tr>`).join('') : '<tr><td colspan="7" class="c">Chưa trình</td></tr>'}
      </table>
      ${choDuyet ? `<div class="muc">Ý kiến bên duyệt — lần ${m.lan}</div>
      <div class="ghitay"><div class="ke"></div><div class="ke"></div><div class="ke"></div></div>
      <p>☐ Duyệt, triển khai sản xuất &nbsp;&nbsp; ☐ Duyệt có ý kiến, sửa theo ý kiến &nbsp;&nbsp; ☐ Không duyệt, trình lại</p>` : ''}
      <div class="ky">
        <div><div class="chuc">Nhà thầu trình</div><div class="o"></div><div>${esc(m.lichSu[m.lichSu.length - 1]?.nguoiTrinh || tenToi)}</div></div>
        <div><div class="chuc">Tư vấn thiết kế</div><div class="o"></div></div>
        <div><div class="chuc">Chủ đầu tư</div><div class="o"></div></div>
      </div>`;
      setBanIn({ ten: `${m.soPhieu} · ${m.maBanVe}`, html: khungIn('Phiếu trình duyệt shop drawing', `${m.soPhieu} · lần ${m.lan}`, thanSD) });
      return;
    }
    const than = `
      <div class="ngay">Dự án ${esc(m.projectCode)} — ${esc(tenDuAn(m.projectCode))} · Lần trình ${esc(revMau(m.lan))}</div>
      <table class="kv">
        <tr><th>Tên mẫu</th><td><b>${esc(m.tenMau)}</b></td></tr>
        <tr><th>Loại mẫu</th><td>${esc(NHAN_LOAI_MAU[m.loaiMau])}</td></tr>
        <tr><th>Mã màu / mã sản phẩm</th><td>${esc(m.maMau || '')}</td></tr>
        <tr><th>Thương hiệu / nhà cung cấp</th><td>${esc(m.thuongHieu || '')}</td></tr>
        <tr><th>Hạng mục áp dụng</th><td>${esc(m.maWBS || '')} ${esc(boq.find(b => b.projectCode === m.projectCode && b.code === m.maWBS)?.name || '')}${m.viTri ? ` · ${esc(m.viTri)}` : ''}</td></tr>
        <tr><th>Mã vật tư</th><td>${esc(m.maVatTu || '')}</td></tr>
        <tr><th>Bên duyệt</th><td>${esc(m.benDuyet)}${m.hanPhanHoi ? ` · hạn phản hồi ${esc(ngayVN(m.hanPhanHoi))}` : ''}</td></tr>
        <tr><th>Mẫu đối chứng lưu tại</th><td>${esc(m.luuMau || '')}</td></tr>
      </table>
      <div class="muc">Lịch sử trình duyệt</div>
      <table><tr><th>Lần</th><th>Ngày trình</th><th>Người trình</th><th>Kết quả</th><th>Người duyệt</th><th>Ý kiến</th></tr>
        ${(m.lichSu || []).length ? m.lichSu.map(l => `<tr><td>${esc(revMau(l.lan))}</td><td>${esc(ngayVN(l.ngayTrinh))}</td><td>${esc(l.nguoiTrinh)}</td>
          <td class="${l.ketQua === 'khong_duyet' ? 'loi' : l.ketQua ? 'dat' : 'cho'}">${l.ketQua ? esc(NHAN_TT_MAU[l.ketQua].text) : 'Chờ phản hồi'}${l.ngayPhanHoi ? `<div class="phu">${esc(ngayVN(l.ngayPhanHoi))}</div>` : ''}</td>
          <td>${esc(l.nguoiDuyet || '')}</td><td>${esc(l.yKien || '')}</td></tr>`).join('') : '<tr><td colspan="6" class="c">Chưa trình</td></tr>'}
      </table>
      ${choDuyet ? `<div class="muc">Ý kiến bên duyệt — ${esc(revMau(m.lan))}</div>
      <div class="ghitay"><div class="ke"></div><div class="ke"></div><div class="ke"></div></div>
      <p>☐ Duyệt &nbsp;&nbsp; ☐ Duyệt có ý kiến &nbsp;&nbsp; ☐ Không duyệt, trình lại</p>` : ''}
      <div class="ky">
        <div><div class="chuc">Nhà thầu trình</div><div class="o"></div><div>${esc(m.lichSu[m.lichSu.length - 1]?.nguoiTrinh || tenToi)}</div></div>
        <div><div class="chuc">Tư vấn thiết kế</div><div class="o"></div></div>
        <div><div class="chuc">Chủ đầu tư</div><div class="o"></div></div>
      </div>`;
    setBanIn({ ten: `${m.soPhieu} ${revMau(m.lan)}`, html: khungIn('Phiếu trình duyệt mẫu', `${m.soPhieu} ${revMau(m.lan)}`, than) });
  };

  /* ------------------------------------------------------------------
     FORM VẬT LIỆU
     ------------------------------------------------------------------ */
  const [fVL, setFVL] = useState<null | { code: string; name: string; unit: string; ketQua: KetQua | ''; ngay: string; nguoi: string; ghiChu: string; files: TepHoSo[]; moi: TepMoi[]; bo: string[] }>(null);
  const [dangLuu, setDangLuu] = useState(false);

  const moVatLieu = (v: { code: string; name: string; unit: string; rec?: HoSoVatLieu }) => setFVL({
    code: v.code, name: v.name, unit: v.unit, ketQua: v.rec?.ketQua || '', ngay: v.rec?.ngayNghiemThu || homNay,
    nguoi: v.rec?.nguoiNghiemThu || tenToi, ghiChu: v.rec?.ghiChu || '', files: v.rec?.files || [], moi: [], bo: [],
  });

  const luuVatLieu = async () => {
    if (!fVL || !ma) return;
    setDangLuu(true);
    try {
      const files = await luuTep(fVL.files, fVL.moi, fVL.bo);
      await setDoc(doc(db, 'qualityRecords', idVatLieu(ma, fVL.code)), {
        loai: 'vat_lieu', projectCode: ma, materialCode: fVL.code, materialName: fVL.name, unit: fVL.unit,
        ketQua: fVL.ketQua || null, ngayNghiemThu: fVL.ketQua ? fVL.ngay : '', nguoiNghiemThu: fVL.ketQua ? fVL.nguoi : '',
        ghiChu: fVL.ghiChu.trim(), files, updatedAt: serverTimestamp(), updatedByName: tenToi,
      }, { merge: true });
      showSuccess(`Đã lưu hồ sơ vật liệu ${fVL.code}.`);
      setFVL(null);
    } catch (err) {
      console.error('Lỗi lưu hồ sơ vật liệu:', err);
      showError('Không lưu được hồ sơ vật liệu.');
    } finally { setDangLuu(false); }
  };

  /* ------------------------------------------------------------------
     FORM NGHIỆM THU
     ------------------------------------------------------------------ */
  type FormNT = {
    id?: string; soPhieu: string; maWBS: string; viTri: string; khoiLuong: number; ngayYeuCau: string; ngayNghiemThu: string;
    thanhPhan: Array<{ ten: string; chucDanh: string; donVi: string }>; ketQua: KetQua | ''; tonTai: string;
    files: TepHoSo[]; moi: TepMoi[]; bo: string[];
  };
  const [fNT, setFNT] = useState<FormNT | null>(null);
  const [tpMoi, setTpMoi] = useState({ ten: '', chucDanh: '', donVi: '' });

  const moNghiemThu = (p?: PhieuNghiemThu, maWBS?: string) => {
    if (!kq) return;
    const nsDuAn = nhanSuCT.filter(n => n.projectCode === ma).map(n => ({ ten: n.ten, chucDanh: n.chucDanh, donVi: n.donVi || '' }));
    const wbs = maWBS || kq.wbsNT.find(w => !w.xong)?.b.code || kq.wbsNT[0]?.b.code || '';
    const w = kq.wbsNT.find(x => x.b.code === wbs);
    setFNT(p ? {
      id: p.id, soPhieu: p.soPhieu, maWBS: p.maWBS, viTri: p.viTri || '', khoiLuong: Number(p.khoiLuong) || 0,
      ngayYeuCau: p.ngayYeuCau, ngayNghiemThu: p.ngayNghiemThu, thanhPhan: p.thanhPhan || [], ketQua: p.ketQua || '',
      tonTai: p.tonTai || '', files: p.files || [], moi: [], bo: [],
    } : {
      soPhieu: soPhieuTiep('NT', ma, kq.phieuNT.map(x => x.soPhieu)), maWBS: wbs, viTri: '',
      khoiLuong: w ? Math.max(0, Number(w.b.quantity) - w.klDat) : 0, ngayYeuCau: homNay, ngayNghiemThu: homNay,
      thanhPhan: nsDuAn, ketQua: '', tonTai: '', files: [], moi: [], bo: [],
    });
  };

  const luuNghiemThu = async () => {
    if (!fNT || !kq) return;
    const w = kq.wbsNT.find(x => x.b.code === fNT.maWBS);
    if (!w) return showError('Chọn đầu mục WBS cần nghiệm thu.', 'Thiếu thông tin');
    if (!(Number(fNT.khoiLuong) > 0)) return showError('Nhập khối lượng nghiệm thu.', 'Thiếu thông tin');
    if (fNT.thanhPhan.length === 0) return showError('Thêm ít nhất một người trong thành phần nghiệm thu.', 'Thiếu thành phần');
    if (fNT.ketQua === 'dat_dk' && !fNT.tonTai.trim()) return showError('Ghi các tồn tại phải khắc phục khi đạt có điều kiện.', 'Thiếu thông tin');
    setDangLuu(true);
    try {
      const files = await luuTep(fNT.files, fNT.moi, fNT.bo);
      const data: any = {
        loai: 'nghiem_thu', projectCode: ma, soPhieu: fNT.soPhieu, maWBS: fNT.maWBS, tenCongViec: w.b.name, donVi: w.b.unit || '',
        viTri: fNT.viTri.trim(), khoiLuong: Number(fNT.khoiLuong), ngayYeuCau: fNT.ngayYeuCau, ngayNghiemThu: fNT.ngayNghiemThu,
        thanhPhan: fNT.thanhPhan, trangThai: fNT.ketQua ? 'da_nghiem_thu' : 'cho_nghiem_thu', ketQua: fNT.ketQua || null,
        tonTai: fNT.tonTai.trim(), files, ...(fNT.ketQua ? { nghiemThuBoi: tenToi } : {}),
      };
      if (fNT.id) await updateDoc(doc(db, 'qualityRecords', fNT.id), data);
      else await addDoc(collection(db, 'qualityRecords'), { ...data, createdAt: serverTimestamp(), createdByName: tenToi });
      showSuccess(fNT.ketQua ? `Đã ghi kết quả ${fNT.soPhieu}.` : `Đã lập phiếu yêu cầu ${fNT.soPhieu}.`);
      setFNT(null);
    } catch (err) {
      console.error('Lỗi lưu phiếu nghiệm thu:', err);
      showError('Không lưu được phiếu nghiệm thu.');
    } finally { setDangLuu(false); }
  };

  /* ------------------------------------------------------------------
     FORM NCR
     ------------------------------------------------------------------ */
  type FormNCR = {
    id?: string; soPhieu: string; ngayPhatHien: string; nguon: NguonNCR; doiTuong: string; lienKetQC: string; moTa: string;
    mucDo: MucDoNCR; nguyenNhan: string; bienPhap: string; phuTrachUid: string; hanXuLy: string; trangThai: TrangThaiNCR;
    ketQuaKhacPhuc: string; files: TepHoSo[]; moi: TepMoi[]; bo: string[]; dongBoi?: string; dongLuc?: string; createdByName?: string;
  };
  const [fNCR, setFNCR] = useState<FormNCR | null>(null);
  const dsNguoi = useMemo(() => nguoiDung
    .filter(u => u.uid || u.id)
    .map(u => ({ uid: (u.uid || u.id) as string, ten: (u.ten_that || u.displayName || u.email || u.uid) as string, chuc: (u.chuc_danh || '') as string }))
    .sort((a, b) => a.ten.localeCompare(b.ten)), [nguoiDung]);

  const moNCR = (n?: PhieuNCR, goiY?: { key: string; nhan: string; khau: string; notes: string }) => {
    if (!kq) return;
    const han = new Date(); han.setDate(han.getDate() + 3);
    const hanISO = `${han.getFullYear()}-${String(han.getMonth() + 1).padStart(2, '0')}-${String(han.getDate()).padStart(2, '0')}`;
    setFNCR(n ? {
      id: n.id, soPhieu: n.soPhieu, ngayPhatHien: n.ngayPhatHien, nguon: n.nguon, doiTuong: n.doiTuong, lienKetQC: n.lienKetQC || '',
      moTa: n.moTa, mucDo: n.mucDo, nguyenNhan: n.nguyenNhan || '', bienPhap: n.bienPhap || '', phuTrachUid: n.phuTrachUid || '',
      hanXuLy: n.hanXuLy || '', trangThai: n.trangThai, ketQuaKhacPhuc: n.ketQuaKhacPhuc || '', files: n.files || [], moi: [], bo: [],
      dongBoi: n.dongBoi, dongLuc: n.dongLuc, createdByName: n.createdByName,
    } : {
      soPhieu: soPhieuTiep('NCR', ma, kq.ncr.map(x => x.soPhieu)), ngayPhatHien: homNay,
      nguon: goiY ? 'qc_xuong' : 'cong_truong', doiTuong: goiY ? `${goiY.nhan} · ${goiY.khau}` : '', lienKetQC: goiY?.key || '',
      moTa: goiY?.notes || '', mucDo: 'nhe', nguyenNhan: '', bienPhap: '', phuTrachUid: '', hanXuLy: hanISO,
      trangThai: 'mo', ketQuaKhacPhuc: '', files: [], moi: [], bo: [],
    });
  };

  const luuNCR = async (trangThaiMoi?: TrangThaiNCR) => {
    if (!fNCR) return;
    if (!fNCR.doiTuong.trim()) return showError('Ghi đối tượng không phù hợp (mã cấu kiện, WBS hoặc vật tư).', 'Thiếu thông tin');
    if (!fNCR.moTa.trim()) return showError('Mô tả sự không phù hợp.', 'Thiếu thông tin');
    const tt = trangThaiMoi || fNCR.trangThai;
    if ((tt === 'dang_xu_ly' || tt === 'cho_xac_nhan') && !fNCR.phuTrachUid) return showError('Chọn người phụ trách khắc phục.', 'Thiếu thông tin');
    if (tt === 'cho_xac_nhan' && !fNCR.ketQuaKhacPhuc.trim()) return showError('Ghi kết quả khắc phục trước khi báo xong.', 'Thiếu thông tin');
    setDangLuu(true);
    try {
      const files = await luuTep(fNCR.files, fNCR.moi, fNCR.bo);
      const pt = dsNguoi.find(u => u.uid === fNCR.phuTrachUid);
      const data: any = {
        loai: 'ncr', projectCode: ma, soPhieu: fNCR.soPhieu, ngayPhatHien: fNCR.ngayPhatHien, nguon: fNCR.nguon,
        doiTuong: fNCR.doiTuong.trim(), lienKetQC: fNCR.lienKetQC || '', moTa: fNCR.moTa.trim(), mucDo: fNCR.mucDo,
        nguyenNhan: fNCR.nguyenNhan.trim(), bienPhap: fNCR.bienPhap.trim(), phuTrachUid: fNCR.phuTrachUid, phuTrachTen: pt?.ten || '',
        hanXuLy: fNCR.hanXuLy, trangThai: tt, ketQuaKhacPhuc: fNCR.ketQuaKhacPhuc.trim(), files,
        ...(tt === 'da_dong' ? { dongBoi: tenToi, dongLuc: homNay } : { dongBoi: '', dongLuc: '' }),
      };
      if (fNCR.id) await updateDoc(doc(db, 'qualityRecords', fNCR.id), data);
      else await addDoc(collection(db, 'qualityRecords'), { ...data, createdAt: serverTimestamp(), createdByName: tenToi });
      const loiNhan: Record<TrangThaiNCR, string> = {
        mo: `Đã lưu ${fNCR.soPhieu}.`, dang_xu_ly: `${fNCR.soPhieu} đang khắc phục.`,
        cho_xac_nhan: `${fNCR.soPhieu} đã báo khắc phục xong, chờ xác nhận đóng.`, da_dong: `Đã đóng ${fNCR.soPhieu}.`,
      };
      showSuccess(loiNhan[tt]);
      setFNCR(null);
    } catch (err) {
      console.error('Lỗi lưu NCR:', err);
      showError('Không lưu được phiếu NCR.');
    } finally { setDangLuu(false); }
  };

  /* ------------------------------------------------------------------
     FORM BÀN GIAO
     ------------------------------------------------------------------ */
  const [fBG, setFBG] = useState<null | { maTL: string; ten: string; ghiChu: string; files: TepHoSo[]; moi: TepMoi[]; bo: string[] }>(null);
  const luuBanGiao = async () => {
    if (!fBG) return;
    setDangLuu(true);
    try {
      const files = await luuTep(fBG.files, fBG.moi, fBG.bo);
      await setDoc(doc(db, 'qualityRecords', idBanGiao(ma, fBG.maTL)), {
        loai: 'ban_giao', projectCode: ma, maTaiLieu: fBG.maTL, ghiChu: fBG.ghiChu.trim(), files,
        updatedAt: serverTimestamp(), updatedByName: tenToi,
      }, { merge: true });
      showSuccess(`Đã lưu ${fBG.ten.toLowerCase()}.`);
      setFBG(null);
    } catch (err) {
      console.error('Lỗi lưu tài liệu bàn giao:', err);
      showError('Không lưu được tài liệu.');
    } finally { setDangLuu(false); }
  };

  /* ── Xoá phiếu ── */
  const xoaPhieu = (r: PhieuNghiemThu | PhieuNCR) => showConfirm({
    title: 'Xoá phiếu',
    message: `Xoá ${r.soPhieu}? Tệp đính kèm cũng bị xoá.`,
    onConfirm: async () => {
      try {
        for (const f of r.files || []) await deleteDoc(doc(db, 'qualityFiles', f.id)).catch(() => {});
        await deleteDoc(doc(db, 'qualityRecords', r.id));
        showSuccess(`Đã xoá ${r.soPhieu}.`);
      } catch (err) {
        console.error('Lỗi xoá phiếu:', err);
        showError('Không xoá được.');
      }
    },
  });

  /* ── Chốt bộ hồ sơ ── */
  const chotHoSo = () => {
    if (!kq) return;
    if (kq.tyLe < 1) return showError('Bộ hồ sơ chưa đủ 100%. Xem các mục còn thiếu ở tab Tổng hợp.', 'Chưa đủ hồ sơ');
    showConfirm({
      title: 'Chốt hồ sơ chất lượng',
      message: `Chốt bộ hồ sơ chất lượng dự án ${ma}? Sau khi chốt, hồ sơ bị khoá chỉnh sửa để bàn giao cho chủ đầu tư.`,
      onConfirm: async () => {
        try {
          await setDoc(doc(db, 'qualityRecords', idChot(ma)), { loai: 'chot', projectCode: ma, chotBoi: tenToi, chotLuc: homNay, tyLe: 1, createdAt: serverTimestamp() });
          showSuccess(`Đã chốt hồ sơ chất lượng ${ma}.`);
        } catch (err) { console.error(err); showError('Không chốt được.'); }
      },
    });
  };
  const moKhoa = () => showConfirm({
    title: 'Mở khoá hồ sơ',
    message: `Mở khoá hồ sơ chất lượng ${ma} để chỉnh sửa? Cần chốt lại trước khi bàn giao.`,
    onConfirm: async () => {
      try { await deleteDoc(doc(db, 'qualityRecords', idChot(ma))); showSuccess('Đã mở khoá.'); }
      catch (err) { console.error(err); showError('Không mở khoá được.'); }
    },
  });

  /* ------------------------------------------------------------------
     GIAO DIỆN
     ------------------------------------------------------------------ */
  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhanCls = 'block text-[11px] font-semibold text-slate-500 mb-1';
  const thCls = 'px-3 py-2 text-left text-xs font-semibold text-slate-600 whitespace-nowrap';
  const tdCls = 'px-3 py-2 align-top';
  const nutPhu = 'inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 text-slate-600 rounded-lg text-xs font-semibold hover:bg-slate-100 cursor-pointer disabled:opacity-40';
  const nutChinh = 'inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold hover:bg-indigo-700 cursor-pointer disabled:opacity-50';
  const khoaGhi = daChot;

  const Badge: React.FC<{ cls: string; children: React.ReactNode }> = ({ cls, children }) => (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold whitespace-nowrap ${cls}`}>{children}</span>
  );

  const ThanhTien: React.FC<{ r: number }> = ({ r }) => (
    <div className="h-1.5 w-full bg-slate-200 rounded-lg overflow-hidden">
      <div className={`h-full rounded-lg ${r >= 1 ? 'bg-emerald-600' : r >= 0.6 ? 'bg-indigo-600' : 'bg-amber-500'}`} style={{ width: `${Math.round(Math.min(1, r) * 100)}%` }} />
    </div>
  );

  /** Danh sách tệp của một bản ghi, bấm để xem */
  const DsTep: React.FC<{ files: TepHoSo[]; nhom?: string }> = ({ files, nhom }) => {
    const ds = nhom ? files.filter(f => f.nhom === nhom) : files;
    if (ds.length === 0) return <span className="text-xs text-slate-400">—</span>;
    return (
      <div className="flex flex-wrap gap-1">
        {ds.map(f => (
          <button key={f.id} type="button" onClick={() => moTep(f)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-[11px] text-slate-700 hover:bg-indigo-100 hover:text-indigo-700 cursor-pointer max-w-[180px]">
            <Paperclip size={11} className="shrink-0" /> <span className="truncate">{f.name}</span>
          </button>
        ))}
      </div>
    );
  };

  /** Ô chọn tệp trong form: tệp cũ (bỏ được) và tệp mới */
  const OTep: React.FC<{
    nhan: string; nhom: string; files: TepHoSo[]; moi: TepMoi[]; bo: string[];
    onDoi: (p: { moi?: TepMoi[]; bo?: string[] }) => void;
  }> = ({ nhan, nhom, files, moi, bo, onDoi }) => (
    <div>
      <label className={nhanCls}>{nhan}</label>
      <div className="border border-dashed border-slate-300 rounded-lg p-2 space-y-1.5">
        {files.filter(f => f.nhom === nhom && !bo.includes(f.id)).map(f => (
          <div key={f.id} className="flex items-center justify-between gap-2 text-xs">
            <button type="button" onClick={() => moTep(f)} className="flex items-center gap-1 text-indigo-700 hover:underline cursor-pointer truncate">
              <Paperclip size={12} /> {f.name}
            </button>
            <button type="button" onClick={() => onDoi({ bo: [...bo, f.id] })} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={14} /></button>
          </div>
        ))}
        {moi.filter(t => t.nhom === nhom).map(t => (
          <div key={t.tam} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1 text-emerald-700 truncate"><Plus size={12} /> {t.name} <span className="text-slate-400">· mới</span></span>
            <button type="button" onClick={() => onDoi({ moi: moi.filter(x => x.tam !== t.tam) })} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={14} /></button>
          </div>
        ))}
        <label className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-indigo-700 cursor-pointer">
          <Paperclip size={13} /> Chọn PDF hoặc ảnh
          <input type="file" accept="application/pdf,image/*" multiple className="hidden"
            onChange={async e => { const t = await chonTep(e.target.files, nhom); e.target.value = ''; if (t.length) onDoi({ moi: [...moi, ...t] }); }} />
        </label>
      </div>
    </div>
  );

  /** Gọi như hàm (không dùng như component) để ô nhập trong form không mất focus khi gõ */
  const khungModal = ({ tieuDe, phu, onDong, chan, children, rong }: { tieuDe: string; phu?: string; onDong: () => void; chan: React.ReactNode; children: React.ReactNode; rong?: boolean }) => (
      <div className="fixed inset-0 z-[105] bg-black/60 flex items-center justify-center p-0 sm:p-4">
        <div className={`bg-white w-full h-full sm:h-auto ${rong ? 'sm:max-w-3xl' : 'sm:max-w-xl'} sm:max-h-[92vh] sm:rounded-lg shadow-2xl flex flex-col overflow-hidden`}>
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              {phu && <p className="text-[11px] text-slate-500">{phu}</p>}
              <h3 className="text-base font-semibold text-slate-900 truncate">{tieuDe}</h3>
            </div>
            <button type="button" onClick={onDong} className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-100 rounded-lg cursor-pointer"><X size={18} /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">{children}</div>
          <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">{chan}</div>
        </div>
      </div>
    );

  /* ── Danh sách dự án ── */
  if (!ma) {
    return (
      <div className="space-y-6 pb-24 lg:pb-8">
        <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
              <ShieldCheck className="text-indigo-600" size={24} /> Hồ Sơ Chất Lượng
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Bộ hồ sơ chất lượng từng dự án: vật liệu đầu vào, QC xưởng, nghiệm thu công trường, phiếu không phù hợp và tài liệu bàn giao
            </p>
          </div>
          <NutHienDuAnCu
            soDuAnCu={soDuAnCu}
            dangHien={hienDuAnCu}
            onToggle={() => setHienDuAnCu(v => !v)}
          />
        </div>
        {loading ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : dsDuAn.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
            <ShieldCheck size={40} className="mx-auto mb-3 text-slate-200" />
            <p className="text-sm font-semibold text-slate-700">Chưa có dự án</p>
            <p className="text-xs text-slate-500 mt-1">Khai báo dự án ở mục Dự Án trước.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {dsDuAn.map(p => {
              const k = tinh(p.code);
              const mo = k.ncr.filter(n => n.trangThai !== 'da_dong').length;
              const quaHan = k.ncr.filter(n => ncrQuaHan(n, homNay)).length;
              const choNT = k.phieuNT.filter(x => x.trangThai === 'cho_nghiem_thu').length;
              return (
                <button key={p.code} type="button" onClick={() => { setMa(p.code); setTab('tong_hop'); }}
                  className="bg-white rounded-lg border border-gray-100 shadow-sm px-4 py-3 text-left hover:border-indigo-200 hover:bg-slate-100 transition-colors cursor-pointer">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-indigo-700">{p.code}</span>
                      <p className="text-sm text-slate-700 mt-0.5 truncate">{p.name}</p>
                    </div>
                    {k.chot
                      ? <Badge cls="bg-emerald-100 text-emerald-700"><Lock size={11} className="mr-1" /> Đã chốt</Badge>
                      : <span className="text-lg font-bold text-slate-800">{pct(k.tyLe)}</span>}
                  </div>
                  <div className="mt-2"><ThanhTien r={k.tyLe} /></div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {k.muc.map(m => (
                      <span key={m.ma} title={m.ten} className={`text-[11px] px-1.5 py-0.5 rounded-lg ${m.tong === 0 ? 'bg-slate-100 text-slate-400' : tyLeMuc(m) >= 1 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {m.ma} {m.tong ? `${m.xong}/${m.tong}` : '—'}
                      </span>
                    ))}
                    {mo > 0 && <Badge cls={quaHan ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}>{mo} NCR mở{quaHan ? ` · ${quaHan} quá hạn` : ''}</Badge>}
                    {choNT > 0 && <Badge cls="bg-indigo-100 text-indigo-700">{choNT} chờ nghiệm thu</Badge>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!kq) return null;

  /* ── Chi tiết dự án ── */
  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <button onClick={() => setMa('')} className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-indigo-600 cursor-pointer mb-1">
              <ChevronLeft size={14} /> Hồ sơ chất lượng
            </button>
            <h1 className="text-lg font-bold text-slate-800 flex items-center gap-2 flex-wrap">
              <ShieldCheck className="text-indigo-600" size={20} /> {ma} <span className="font-normal text-slate-600">· {tenDuAn(ma)}</span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 pr-2">
              <div className="w-28"><ThanhTien r={kq.tyLe} /></div>
              <span className="text-sm font-bold text-slate-800">{pct(kq.tyLe)}</span>
            </div>
            <button onClick={inMucLuc} className={nutPhu}><Printer size={14} /> In mục lục hồ sơ</button>
            {kq.chot ? (
              <>
                <Badge cls="bg-emerald-100 text-emerald-700"><Lock size={11} className="mr-1" /> Đã chốt · {kq.chot.chotBoi} · {ngayVN(kq.chot.chotLuc)}</Badge>
                {quyenChot && <button onClick={moKhoa} className={nutPhu}><Unlock size={14} /> Mở khoá</button>}
              </>
            ) : quyenChot && (
              <button onClick={chotHoSo} disabled={kq.tyLe < 1} title={kq.tyLe < 1 ? 'Đủ 100% mới chốt được' : ''} className={nutChinh}>
                <Lock size={14} /> Chốt hồ sơ
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-1 mt-3 border-t border-slate-100 pt-3">
          {TABS.map(t => {
            const dem = t.ma === 'ncr' ? kq.ncr.filter(n => n.trangThai !== 'da_dong').length
              : t.ma === 'mau' ? kq.mau.filter(m => m.trangThai === 'da_trinh' || m.trangThai === 'khong_duyet').length
              : t.ma === 'shop' ? kq.shop.filter(x => x.rec && (x.rec.trangThai === 'da_trinh' || x.rec.trangThai === 'khong_duyet')).length
              : t.ma === 'nghiem_thu' ? kq.phieuNT.filter(p => p.trangThai === 'cho_nghiem_thu').length : 0;
            return (
              <button key={t.ma} type="button" onClick={() => setTab(t.ma)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${tab === t.ma ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                {t.icon} {t.ten}
                {dem > 0 && <span className={`ml-0.5 px-1.5 rounded-lg text-[10px] ${tab === t.ma ? 'bg-white/20' : 'bg-rose-100 text-rose-700'}`}>{dem}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {daChot && tab !== 'tong_hop' && (
        <div className="bg-emerald-100 text-emerald-800 text-xs rounded-lg px-3 py-2 flex items-center gap-2">
          <Lock size={13} /> Hồ sơ đã chốt để bàn giao — chỉ xem và in. Người có quyền chốt có thể mở khoá để sửa.
        </div>
      )}

      {/* ── TỔNG HỢP ── */}
      {tab === 'tong_hop' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {kq.muc.map(m => {
            const dich: Record<string, Tab> = { A: 'shop', B: 'mau', C: 'vat_lieu', D: 'qc_xuong', E: 'nghiem_thu', F: 'ncr', G: 'ban_giao' };
            const r = tyLeMuc(m);
            return (
              <div key={m.ma} className="bg-white rounded-lg border border-gray-100 shadow-sm p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold shrink-0 ${m.tong && r >= 1 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{m.ma}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{m.ten}</p>
                      <p className="text-xs text-slate-500">{m.moTa}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold text-slate-800">{m.tong ? pct(r) : '—'}</p>
                    <p className="text-[11px] text-slate-500">{m.xong}/{m.tong}</p>
                  </div>
                </div>
                <div className="mt-3"><ThanhTien r={m.tong ? r : 0} /></div>
                {m.tong === 0 ? (
                  <p className="text-xs text-slate-400 mt-3">Chưa phát sinh hồ sơ ở nhóm này.</p>
                ) : m.thieu.length === 0 ? (
                  <p className="text-xs text-emerald-700 mt-3 flex items-center gap-1"><CheckCircle2 size={13} /> Đủ hồ sơ</p>
                ) : (
                  <ul className="mt-3 space-y-1">
                    {m.thieu.slice(0, 5).map((t, i) => <li key={i} className="text-xs text-slate-600 flex gap-1.5"><span className="text-amber-600">•</span>{t}</li>)}
                    {m.thieu.length > 5 && <li className="text-xs text-slate-400">… và {m.thieu.length - 5} mục khác</li>}
                  </ul>
                )}
                <button onClick={() => setTab(dich[m.ma])} className="mt-3 text-xs font-semibold text-indigo-700 hover:underline cursor-pointer">Xem chi tiết →</button>
              </div>
            );
          })}
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4">
            <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Lock size={15} className="text-slate-500" /> Chốt bộ hồ sơ</p>
            <p className="text-xs text-slate-500 mt-1">
              Đủ 100% cả 7 nhóm thì Quản lý dự án chốt bộ hồ sơ để bàn giao. Đã chốt thì hồ sơ bị khoá, chỉ xem và in.
            </p>
            <p className="text-xs mt-3">
              {kq.chot
                ? <span className="text-emerald-700">Đã chốt bởi {kq.chot.chotBoi} ngày {ngayVN(kq.chot.chotLuc)}.</span>
                : <span className="text-slate-600">Hiện đạt {pct(kq.tyLe)} — {kq.muc.filter(m => m.tong > 0 && tyLeMuc(m) < 1).length} nhóm còn thiếu.</span>}
            </p>
          </div>
        </div>
      )}

      {/* ── TRÌNH DUYỆT SHOP DRAWING ── */}
      {tab === 'shop' && (
        <div className="space-y-3">
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm p-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                {['Kỹ thuật lập shop drawing', 'Trình CĐT / thiết kế duyệt', 'Không duyệt → sửa, nâng Rev, trình lại', 'Được duyệt → tự cập nhật vào Dự Án → Shop drawings', 'Kỹ thuật bóc tách, sản xuất theo bản trong hồ sơ dự án'].map((b, i, ds) => (
                  <li key={i} className="flex items-center gap-2">
                    <span className={`w-5 h-5 rounded-lg flex items-center justify-center text-[11px] font-bold ${i === 3 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>
                    <span className={i === 3 ? 'font-semibold text-emerald-700' : ''}>{b}</span>
                    {i < ds.length - 1 && <span className="text-slate-300">→</span>}
                  </li>
                ))}
              </ol>
              {quyenMau && !khoaGhi && <button onClick={() => moShop()} className={`${nutChinh} shrink-0`}><Plus size={14} /> Lập phiếu trình shop drawing</button>}
            </div>
          </div>
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-100">
                <th className={thCls}>Mã bản vẽ</th><th className={thCls}>Tên bản vẽ</th><th className={thCls}>WBS</th><th className={`${thCls} text-center`}>Đang trình</th>
                <th className={`${thCls} text-center`}>Lần</th><th className={thCls}>Trình · hạn phản hồi</th><th className={thCls}>Kết quả</th>
                <th className={thCls}>Trong hồ sơ dự án</th><th className={thCls}>Bản vẽ trình</th><th className={thCls}></th>
              </tr></thead>
              <tbody>
                {kq.shop.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-slate-400 text-sm">Chưa có shop drawing nào. Bấm "Lập phiếu trình shop drawing" để bắt đầu.</td></tr>}
                {kq.shop.map(x => {
                  const r = x.rec;
                  const l = r?.lichSu[r.lichSu.length - 1];
                  const qh = r ? mauQuaHan(r, homNay) : false;
                  const tep = r ? (r.trangThai === 'chuan_bi' ? r.filesNhap || [] : l?.files || []) : [];
                  const pbDangTrinh = r ? String((r as any).phienBanTrinh || l?.phienBan || '') : '';
                  const daDuyet = !!r && mauDaDuyet(r);
                  return (
                    <tr key={x.code} className="border-t border-slate-100">
                      <td className={`${tdCls} font-semibold whitespace-nowrap`}><MaVatTuCopy ma={maVatTuHienThi(x.code)} iconSize={11} />{r && <div className="text-[11px] font-normal text-slate-400">{r.soPhieu}</div>}</td>
                      <td className={`${tdCls} min-w-[200px]`}>{x.name}</td>
                      <td className={`${tdCls} text-xs whitespace-nowrap`}>{x.maBOQ || '—'}</td>
                      <td className={`${tdCls} text-center text-xs font-semibold whitespace-nowrap`}>{pbDangTrinh || '—'}</td>
                      <td className={`${tdCls} text-center text-xs font-semibold`}>{r ? r.lan : '—'}</td>
                      <td className={`${tdCls} text-xs whitespace-nowrap`}>
                        {l && r?.trangThai !== 'chuan_bi' ? <div className="text-slate-700">{ngayVN(l.ngayTrinh)}</div> : <div className="text-slate-400">Chưa trình</div>}
                        {r?.trangThai === 'da_trinh' && r.hanPhanHoi && <div className={qh ? 'text-rose-700 font-semibold' : 'text-slate-500'}>hạn {ngayVN(r.hanPhanHoi)}{qh ? ' · quá hạn' : ''}</div>}
                      </td>
                      <td className={`${tdCls} min-w-[180px] max-w-[240px]`}>
                        {r ? <Badge cls={NHAN_TT_MAU[r.trangThai]?.cls || ''}>{NHAN_TT_MAU[r.trangThai]?.text}</Badge> : <Badge cls="bg-amber-100 text-amber-700">Chưa có phiếu trình</Badge>}
                        {l?.ketQua && r?.trangThai !== 'chuan_bi' && <div className="text-[11px] text-slate-500 mt-0.5">{l.nguoiDuyet} · {ngayVN(l.ngayPhanHoi)}</div>}
                        {l?.yKien && r?.trangThai !== 'chuan_bi' && <div className="text-[11px] text-amber-700">{l.yKien}</div>}
                      </td>
                      <td className={`${tdCls} text-xs min-w-[130px]`}>
                        {x.trongHoSo
                          ? <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 size={13} /> {x.pbHoSo || 'Có'}</span>
                          : <span className="text-slate-400">Chưa — chờ duyệt</span>}
                        {x.trongHoSo && r && !daDuyet && <div className="text-[11px] text-amber-700">đang trình bản sửa đổi</div>}
                        {x.trongHoSo && !r && <div className="text-[11px] text-amber-700">nhập trước quy trình, cần lập phiếu</div>}
                      </td>
                      <td className={tdCls}><DsTep files={tep} /></td>
                      <td className={`${tdCls} text-right whitespace-nowrap`}>
                        <div className="inline-flex gap-1">
                          {r && <button onClick={() => inMau(r)} title="In phiếu trình" className={nutPhu}><Printer size={13} /></button>}
                          {!r ? (quyenMau && !khoaGhi && <button onClick={() => moShop(x)} className={nutPhu}><Send size={13} /> Lập phiếu</button>)
                            : <button onClick={() => moShop(x)} className={nutPhu}>
                                {quyenMau && !khoaGhi && r.trangThai === 'da_trinh' ? 'Ghi kết quả' : quyenMau && !khoaGhi && r.trangThai === 'khong_duyet' ? 'Trình lại' : <><Eye size={13} /> Mở</>}
                              </button>}
                          {r && quyenMau && !khoaGhi && r.trangThai === 'chuan_bi' && r.lichSu.length === 0 && (
                            <button onClick={() => xoaMau(r)} title="Xoá" className={`${nutPhu} hover:text-rose-600`}><Trash2 size={13} /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TRÌNH DUYỆT MẪU ── */}
      {tab === 'mau' && (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Mẫu phải được duyệt trước khi mua vật tư và sản xuất · không duyệt thì chỉnh và trình lại bản Rev mới, lịch sử các lần trình được giữ lại
            </p>
            {quyenMau && !khoaGhi && <button onClick={() => moMau()} className={nutChinh}><Plus size={14} /> Lập phiếu trình mẫu</button>}
          </div>
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-100">
              <th className={thCls}>Số phiếu</th><th className={thCls}>Mẫu</th><th className={thCls}>Áp dụng</th><th className={thCls}>Bên duyệt</th>
              <th className={`${thCls} text-center`}>Lần</th><th className={thCls}>Trình · hạn phản hồi</th><th className={thCls}>Kết quả</th><th className={thCls}>Mẫu</th><th className={thCls}></th>
            </tr></thead>
            <tbody>
              {kq.mau.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-slate-400 text-sm">Chưa có phiếu trình duyệt mẫu.</td></tr>}
              {kq.mau.map(m => {
                const l = m.lichSu[m.lichSu.length - 1];
                const qh = mauQuaHan(m, homNay);
                const tepMau = m.trangThai === 'chuan_bi' ? m.filesNhap || [] : l?.files || [];
                const wbs = boq.find(b => b.projectCode === ma && b.code === m.maWBS);
                return (
                  <tr key={m.id} className="border-t border-slate-100">
                    <td className={`${tdCls} font-semibold whitespace-nowrap`}>{m.soPhieu}</td>
                    <td className={`${tdCls} min-w-[220px]`}>
                      <div className="font-semibold text-slate-800">{m.tenMau}</div>
                      <div className="text-[11px] text-slate-500">{NHAN_LOAI_MAU[m.loaiMau]}{m.maMau ? ` · ${m.maMau}` : ''}{m.thuongHieu ? ` · ${m.thuongHieu}` : ''}</div>
                    </td>
                    <td className={`${tdCls} text-xs text-slate-600 min-w-[150px] max-w-[200px]`} title={wbs?.name || ''}>
                      {m.maWBS ? <span className="font-semibold text-slate-700">WBS {m.maWBS}</span> : <span className="text-slate-400">Phát sinh</span>}
                      {m.viTri && <div className="text-[11px] text-slate-500">{m.viTri}</div>}
                    </td>
                    <td className={`${tdCls} text-xs text-slate-600 min-w-[110px]`}>{m.benDuyet}</td>
                    <td className={`${tdCls} text-center text-xs font-semibold whitespace-nowrap`}>{revMau(m.lan)}</td>
                    <td className={`${tdCls} text-xs whitespace-nowrap`}>
                      {l && m.trangThai !== 'chuan_bi' ? <div className="text-slate-700">{ngayVN(l.ngayTrinh)}</div> : <div className="text-slate-400">Chưa trình</div>}
                      {m.trangThai === 'da_trinh' && m.hanPhanHoi && <div className={qh ? 'text-rose-700 font-semibold' : 'text-slate-500'}>hạn {ngayVN(m.hanPhanHoi)}{qh ? ' · quá hạn' : ''}</div>}
                    </td>
                    <td className={`${tdCls} min-w-[190px] max-w-[240px]`}>
                      <Badge cls={NHAN_TT_MAU[m.trangThai]?.cls || ''}>{NHAN_TT_MAU[m.trangThai]?.text}</Badge>
                      {l?.ketQua && m.trangThai !== 'chuan_bi' && <div className="text-[11px] text-slate-500 mt-0.5">{l.nguoiDuyet} · {ngayVN(l.ngayPhanHoi)}</div>}
                      {l?.yKien && m.trangThai !== 'chuan_bi' && <div className="text-[11px] text-amber-700">{l.yKien}</div>}
                    </td>
                    <td className={tdCls}><DsTep files={tepMau} /></td>
                    <td className={`${tdCls} text-right whitespace-nowrap`}>
                      <div className="inline-flex gap-1">
                        <button onClick={() => inMau(m)} title="In phiếu trình" className={nutPhu}><Printer size={13} /></button>
                        <button onClick={() => moMau(m)} className={nutPhu}>
                          {quyenMau && !khoaGhi && m.trangThai === 'da_trinh' ? 'Ghi kết quả' : quyenMau && !khoaGhi && m.trangThai === 'khong_duyet' ? 'Trình lại' : <><Eye size={13} /> Mở</>}
                        </button>
                        {quyenMau && !khoaGhi && m.trangThai === 'chuan_bi' && m.lichSu.length === 0 && (
                          <button onClick={() => xoaMau(m)} title="Xoá" className={`${nutPhu} hover:text-rose-600`}><Trash2 size={13} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── VẬT LIỆU ĐẦU VÀO ── */}
      {tab === 'vat_lieu' && (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100 text-xs text-slate-500">
            Danh sách lấy từ BOM vật tư và đơn đặt hàng của dự án. Mỗi mã cần CO hoặc CQ của nhà cung cấp và biên bản nghiệm thu vật liệu khi hàng về.
          </div>
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-100">
              <th className={thCls}>Mã vật tư</th><th className={thCls}>Tên vật tư</th><th className={thCls}>Đơn hàng / NCC</th>
              <th className={thCls}>CO</th><th className={thCls}>CQ</th><th className={thCls}>Nghiệm thu</th><th className={thCls}>Biên bản</th><th className={thCls}></th>
            </tr></thead>
            <tbody>
              {kq.vatLieu.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-slate-400 text-sm">Dự án chưa có BOM vật tư hoặc đơn đặt hàng.</td></tr>}
              {kq.vatLieu.map(v => (
                <tr key={v.code} className="border-t border-slate-100">
                  <td className={`${tdCls} font-semibold text-slate-800 whitespace-nowrap`}><MaVatTuCopy ma={maVatTuHienThi(v.code)} iconSize={11} /></td>
                  <td className={`${tdCls} text-slate-700 min-w-[220px]`}>{v.name}<div className="text-[11px] text-slate-400">{v.unit}</div></td>
                  <td className={`${tdCls} text-xs text-slate-600 min-w-[180px]`}>
                    {v.poList.length ? v.poList.map((p, i) => <div key={i}>{p.soPO}<span className="text-slate-400"> · {p.ncc} · {fmtSL(p.sl)}{p.ngayNhan ? ` · về ${ngayVN(p.ngayNhan)}` : ''}</span></div>)
                      : <span className="text-slate-400">Xuất từ tồn kho</span>}
                  </td>
                  <td className={tdCls}><DsTep files={v.rec?.files || []} nhom="co" /></td>
                  <td className={tdCls}><DsTep files={v.rec?.files || []} nhom="cq" /></td>
                  <td className={`${tdCls} whitespace-nowrap`}>
                    {v.rec?.ketQua
                      ? <><Badge cls={NHAN_KET_QUA[v.rec.ketQua].cls}>{NHAN_KET_QUA[v.rec.ketQua].text}</Badge><div className="text-[11px] text-slate-400 mt-0.5">{v.rec.nguoiNghiemThu} · {ngayVN(v.rec.ngayNghiemThu)}</div></>
                      : <Badge cls="bg-slate-200 text-slate-600">Chưa nghiệm thu</Badge>}
                  </td>
                  <td className={tdCls}><DsTep files={v.rec?.files || []} nhom="bien_ban" /></td>
                  <td className={`${tdCls} text-right`}>
                    {quyenVatLieu && !khoaGhi && <button onClick={() => moVatLieu(v)} className={nutPhu}>{v.rec ? 'Cập nhật' : 'Nghiệm thu'}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── QC XƯỞNG ── */}
      {tab === 'qc_xuong' && (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Đọc trực tiếp từ kết quả kiểm hàng của từng cấu kiện · {kq.datInst}/{kq.tongInst} cái đạt đủ 4 khâu
              {kq.loiQC.length > 0 && <> · <span className="text-rose-700">{kq.loiQC.length} lỗi đang tồn</span></>}
            </p>
            <button onClick={inQCXuong} disabled={kq.qcRows.length === 0} className={nutPhu}><Printer size={14} /> In biên bản QC xưởng</button>
          </div>
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-100">
              <th className={thCls}>Cấu kiện</th><th className={thCls}>Cụm</th><th className={`${thCls} text-right`}>SL</th>
              {KHAU.map(k => <th key={k.ma} className={`${thCls} text-center`}>{k.ten}</th>)}
              <th className={thCls}>Hồ sơ</th>
            </tr></thead>
            <tbody>
              {kq.qcRows.length === 0 && <tr><td colSpan={8} className="px-3 py-10 text-center text-slate-400 text-sm">Dự án chưa có đơn hàng sản xuất.</td></tr>}
              {kq.qcRows.map(r => (
                <tr key={r.e.id} className="border-t border-slate-100">
                  <td className={`${tdCls} whitespace-nowrap`}>
                    <div className="font-semibold text-slate-800">{r.e.moduleCode}</div>
                    <div className="text-[11px] text-slate-500 max-w-[220px] truncate">{(r.e as any).displayName || ''}</div>
                  </td>
                  <td className={`${tdCls} text-xs text-slate-600 whitespace-nowrap`}>{r.e.cluster || ''}</td>
                  <td className={`${tdCls} text-right`}>{r.sl}</td>
                  {r.khau.map(k => (
                    <td key={k.ma} className={`${tdCls} text-center whitespace-nowrap`}>
                      <span className={`text-xs font-semibold ${k.dat === r.sl ? 'text-emerald-700' : k.loi ? 'text-rose-700' : 'text-slate-500'}`}>{k.dat}/{r.sl}</span>
                      {k.loi > 0 && <div className="text-[11px] text-rose-700">{k.loi} lỗi</div>}
                    </td>
                  ))}
                  <td className={tdCls}>{r.xong ? <Badge cls="bg-emerald-100 text-emerald-700">Đủ</Badge> : <Badge cls="bg-slate-200 text-slate-600">Đang SX</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── NGHIỆM THU CÔNG TRƯỜNG ── */}
      {tab === 'nghiem_thu' && (
        <div className="space-y-4">
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">Đầu mục lắp đặt và hàng mua lắp tại công trình theo BOQ · khối lượng nghiệm thu đạt luỹ kế</p>
              {quyenGhi && !khoaGhi && kq.wbsNT.length > 0 && <button onClick={() => moNghiemThu()} className={nutChinh}><Plus size={14} /> Lập phiếu yêu cầu nghiệm thu</button>}
            </div>
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-100">
                <th className={thCls}>WBS</th><th className={thCls}>Đầu mục</th><th className={thCls}>Bộ phận</th>
                <th className={`${thCls} text-right`}>KL hợp đồng</th><th className={`${thCls} text-right`}>Đã nghiệm thu</th><th className={thCls}>Tiến độ</th><th className={thCls}></th>
              </tr></thead>
              <tbody>
                {kq.wbsNT.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-slate-400 text-sm">BOQ chưa có đầu mục Công trường.</td></tr>}
                {kq.wbsNT.map(w => (
                  <tr key={w.b.code} className="border-t border-slate-100">
                    <td className={`${tdCls} font-semibold whitespace-nowrap`}>{w.b.code}</td>
                    <td className={`${tdCls} text-slate-700 min-w-[220px]`}>{w.b.name}</td>
                    <td className={`${tdCls} text-xs text-slate-600 whitespace-nowrap`}>Công trường</td>
                    <td className={`${tdCls} text-right whitespace-nowrap`}>{fmtSL(w.b.quantity)} {w.b.unit}</td>
                    <td className={`${tdCls} text-right whitespace-nowrap font-semibold`}>{fmtSL(w.klDat)}</td>
                    <td className={`${tdCls} w-36`}><ThanhTien r={Number(w.b.quantity) ? w.klDat / Number(w.b.quantity) : 0} /></td>
                    <td className={`${tdCls} text-right`}>
                      {quyenGhi && !khoaGhi && !w.xong && <button onClick={() => moNghiemThu(undefined, w.b.code)} className={nutPhu}><Plus size={13} /> Yêu cầu</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 text-sm font-semibold text-slate-800">Phiếu nghiệm thu ({kq.phieuNT.length})</div>
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-100">
                <th className={thCls}>Số phiếu</th><th className={thCls}>WBS · công việc</th><th className={`${thCls} text-right`}>Khối lượng</th>
                <th className={thCls}>Ngày nghiệm thu</th><th className={thCls}>Kết quả</th><th className={thCls}>Biên bản ký</th><th className={thCls}></th>
              </tr></thead>
              <tbody>
                {kq.phieuNT.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400 text-sm">Chưa có phiếu nghiệm thu.</td></tr>}
                {kq.phieuNT.map(p => {
                  const tre = p.trangThai === 'cho_nghiem_thu' && p.ngayNghiemThu < homNay;
                  return (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className={`${tdCls} font-semibold whitespace-nowrap`}>{p.soPhieu}</td>
                      <td className={`${tdCls} min-w-[220px]`}><span className="font-semibold">{p.maWBS}</span> · {p.tenCongViec}{p.viTri && <div className="text-[11px] text-slate-500">{p.viTri}</div>}</td>
                      <td className={`${tdCls} text-right whitespace-nowrap`}>{fmtSL(p.khoiLuong)} {p.donVi}</td>
                      <td className={`${tdCls} whitespace-nowrap ${tre ? 'text-rose-700' : ''}`}>{ngayVN(p.ngayNghiemThu)}{tre && <div className="text-[11px]">quá ngày hẹn</div>}</td>
                      <td className={`${tdCls} whitespace-nowrap`}>
                        {p.trangThai === 'da_nghiem_thu' && p.ketQua
                          ? <Badge cls={NHAN_KET_QUA[p.ketQua].cls}>{NHAN_KET_QUA[p.ketQua].text}</Badge>
                          : <Badge cls="bg-indigo-100 text-indigo-700">Chờ nghiệm thu</Badge>}
                        {p.tonTai && <div className="text-[11px] text-amber-700 max-w-[220px] mt-0.5">{p.tonTai}</div>}
                      </td>
                      <td className={tdCls}><DsTep files={p.files || []} /></td>
                      <td className={`${tdCls} text-right whitespace-nowrap`}>
                        <div className="inline-flex gap-1">
                          <button onClick={() => inNghiemThu(p)} title="In biên bản" className={nutPhu}><Printer size={13} /></button>
                          {quyenGhi && !khoaGhi && <button onClick={() => moNghiemThu(p)} className={nutPhu}>{p.trangThai === 'cho_nghiem_thu' ? 'Ghi kết quả' : 'Sửa'}</button>}
                          {quyenGhi && !khoaGhi && <button onClick={() => xoaPhieu(p)} title="Xoá" className={`${nutPhu} hover:text-rose-600`}><Trash2 size={13} /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── NCR ── */}
      {tab === 'ncr' && (
        <div className="space-y-4">
          {quyenGhi && !khoaGhi && kq.loiChuaNCR.length > 0 && (
            <div className="bg-white rounded-lg border border-rose-200 shadow-sm">
              <div className="px-4 py-3 border-b border-rose-100 text-sm font-semibold text-rose-700 flex items-center gap-2">
                <AlertTriangle size={15} /> Lỗi QC xưởng chưa có NCR theo dõi ({kq.loiChuaNCR.length})
              </div>
              <div className="divide-y divide-slate-100">
                {kq.loiChuaNCR.map(l => (
                  <div key={l.key} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{l.nhan} <span className="font-normal text-slate-500">· {l.khau}</span></p>
                      <p className="text-xs text-slate-600">{l.notes || 'Không có mô tả'} {l.by && <span className="text-slate-400">· {l.by}</span>}</p>
                    </div>
                    <button onClick={() => moNCR(undefined, l)} className={nutPhu}><Plus size={13} /> Tạo NCR</button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">Phát hiện → người phụ trách khắc phục → báo xong → Trưởng QC hoặc Quản lý dự án xác nhận đóng</p>
              {quyenGhi && !khoaGhi && <button onClick={() => moNCR()} className={nutChinh}><Plus size={14} /> Tạo phiếu NCR</button>}
            </div>
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-100">
                <th className={thCls}>Số NCR</th><th className={thCls}>Nguồn</th><th className={thCls}>Đối tượng · mô tả</th><th className={thCls}>Mức độ</th>
                <th className={thCls}>Phụ trách · hạn</th><th className={thCls}>Trạng thái</th><th className={thCls}></th>
              </tr></thead>
              <tbody>
                {kq.ncr.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-400 text-sm">Chưa có phiếu NCR.</td></tr>}
                {kq.ncr.map(n => {
                  const qh = ncrQuaHan(n, homNay);
                  const qcLai = n.lienKetQC ? (() => {
                    const [mid, idx, st] = n.lienKetQC!.split('|');
                    const e = projectEntries.find(x => x.id === mid);
                    const inst = e ? getModuleInstances(e).find(i => String(i.instanceIndex) === idx) : undefined;
                    const truong = KHAU.find(k => k.ma === st)?.truong;
                    return truong ? (inst as any)?.[truong]?.status : undefined;
                  })() : undefined;
                  return (
                    <tr key={n.id} className="border-t border-slate-100">
                      <td className={`${tdCls} whitespace-nowrap`}><div className="font-semibold">{n.soPhieu}</div><div className="text-[11px] text-slate-500">{ngayVN(n.ngayPhatHien)}</div></td>
                      <td className={`${tdCls} text-xs text-slate-600 whitespace-nowrap`}>{NHAN_NGUON_NCR[n.nguon]}</td>
                      <td className={`${tdCls} min-w-[240px]`}>
                        <div className="font-semibold text-slate-800">{n.doiTuong}</div>
                        <div className="text-xs text-slate-600">{n.moTa}</div>
                        {qcLai === 'pass' && n.trangThai !== 'da_dong' && <div className="text-[11px] text-emerald-700 mt-0.5">QC đã kiểm lại đạt</div>}
                      </td>
                      <td className={tdCls}><Badge cls={NHAN_MUC_DO_NCR[n.mucDo]?.cls || ''}>{NHAN_MUC_DO_NCR[n.mucDo]?.text}</Badge></td>
                      <td className={`${tdCls} text-xs whitespace-nowrap`}>
                        <div className="text-slate-700">{n.phuTrachTen || <span className="text-slate-400">Chưa giao</span>}</div>
                        {n.hanXuLy && <div className={qh ? 'text-rose-700 font-semibold' : 'text-slate-500'}>hạn {ngayVN(n.hanXuLy)}{qh ? ' · quá hạn' : ''}</div>}
                      </td>
                      <td className={`${tdCls} whitespace-nowrap`}>
                        <Badge cls={NHAN_TT_NCR[n.trangThai]?.cls || ''}>{NHAN_TT_NCR[n.trangThai]?.text}</Badge>
                        {n.dongBoi && <div className="text-[11px] text-slate-400 mt-0.5">{n.dongBoi} · {ngayVN(n.dongLuc)}</div>}
                      </td>
                      <td className={`${tdCls} text-right whitespace-nowrap`}>
                        <div className="inline-flex gap-1">
                          <button onClick={() => inNCR(n)} title="In phiếu" className={nutPhu}><Printer size={13} /></button>
                          <button onClick={() => moNCR(n)} className={nutPhu}><Eye size={13} /> Mở</button>
                          {quyenGhi && !khoaGhi && n.trangThai === 'mo' && <button onClick={() => xoaPhieu(n)} title="Xoá" className={`${nutPhu} hover:text-rose-600`}><Trash2 size={13} /></button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── BÀN GIAO ── */}
      {tab === 'ban_giao' && (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm divide-y divide-slate-100">
          {TAI_LIEU_BAN_GIAO.map(t => {
            const r = kq.banGiao.find(x => x.maTaiLieu === t.ma);
            const co = (r?.files || []).length > 0;
            return (
              <div key={t.ma} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-3 min-w-0">
                  <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${co ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                    {co ? <CheckCircle2 size={16} /> : <FileText size={16} />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{t.ten} {t.batBuoc ? <span className="text-rose-600">*</span> : <span className="text-[11px] font-normal text-slate-400">(không bắt buộc)</span>}</p>
                    <p className="text-xs text-slate-500">{t.moTa}</p>
                    {r?.ghiChu && <p className="text-xs text-slate-600 mt-0.5">{r.ghiChu}</p>}
                    <div className="mt-1"><DsTep files={r?.files || []} /></div>
                  </div>
                </div>
                {quyenGhi && !khoaGhi && (
                  <button onClick={() => setFBG({ maTL: t.ma, ten: t.ten, ghiChu: r?.ghiChu || '', files: r?.files || [], moi: [], bo: [] })} className={nutPhu}>
                    <Paperclip size={13} /> {co ? 'Cập nhật' : 'Tải lên'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── MODAL TRÌNH DUYỆT MẪU ── */}
      {fMau && (() => {
        const suaTT = quyenMau && !khoaGhi && (fMau.trangThai === 'chuan_bi' || fMau.trangThai === 'khong_duyet');
        const nut: React.ReactNode[] = [<button key="d" onClick={() => setFMau(null)} className={nutPhu}>Đóng</button>];
        const laShop = fMau.kieu === 'shop';
        const nhanLan = (n: number) => laShop ? `lần ${n}` : revMau(n);
        if (fMau.id) nut.push(<button key="in" onClick={() => { const m = [...kq.mau, ...kq.shop.map(x => x.rec).filter(Boolean) as MauTrinhDuyet[]].find(x => x.id === fMau.id); if (m) inMau(m); }} className={nutPhu}><Printer size={13} /> In phiếu</button>);
        if (quyenMau && !khoaGhi) {
          if (fMau.trangThai === 'chuan_bi') {
            nut.push(<button key="l" onClick={() => luuMauTD('luu')} disabled={dangLuu} className={nutPhu}>Lưu nháp</button>);
            nut.push(<button key="t" onClick={() => luuMauTD('trinh')} disabled={dangLuu} className={nutChinh}><Send size={13} /> Trình duyệt {laShop ? `${fMau.phienBan || ''} (lần ${fMau.lan})` : revMau(fMau.lan)}</button>);
          } else if (fMau.trangThai === 'da_trinh') {
            nut.push(<button key="p" onClick={() => luuMauTD('phan_hoi')} disabled={dangLuu || !fMau.ketQua} className={nutChinh}>Lưu kết quả duyệt</button>);
          } else if (laShop && (fMau.trangThai === 'duyet' || fMau.trangThai === 'duyet_y_kien')) {
            nut.push(<button key="sd" onClick={() => luuMauTD('trinh_lai')} disabled={dangLuu} className={nutPhu}><RotateCcw size={13} /> Trình phiên bản sửa đổi {tangRev(fMau.phienBan)}</button>);
          } else if (fMau.trangThai === 'khong_duyet') {
            nut.push(<button key="r" onClick={() => luuMauTD('trinh_lai')} disabled={dangLuu} className={nutChinh}><RotateCcw size={13} /> {laShop ? `Sửa bản vẽ, trình lại lần ${fMau.lan + 1}` : `Chỉnh mẫu, trình lại ${revMau(fMau.lan + 1)}`}</button>);
          }
        }
        const dsWBS = boq.filter(b => b.projectCode === ma && Number(b.quantity) > 0).sort((a, b) => String(a.code).localeCompare(String(b.code)));
        return khungModal({
          rong: true, tieuDe: laShop ? `${fMau.soPhieu} · ${fMau.maBanVe}` : `${fMau.soPhieu} · ${revMau(fMau.lan)}`,
          phu: `${laShop ? 'Phiếu trình duyệt shop drawing' : 'Phiếu trình duyệt mẫu'} · ${NHAN_TT_MAU[fMau.trangThai].text}`,
          onDong: () => setFMau(null), chan: <>{nut}</>, children: (<>
            {laShop ? (
            <fieldset disabled={!suaTT} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className={nhanCls}>Mã bản vẽ</label>
                  <input value={fMau.maBanVe} disabled={!!fMau.id || kq.shop.some(x => x.code === fMau.maBanVe && x.trongHoSo)} onChange={e => setFMau({ ...fMau, maBanVe: e.target.value, maMau: e.target.value })} className={inputCls} /></div>
                <div className="sm:col-span-2"><label className={nhanCls}>Tên bản vẽ</label><input value={fMau.tenMau} onChange={e => setFMau({ ...fMau, tenMau: e.target.value })} placeholder="Ví dụ: Triển khai tủ bếp dưới và tủ bếp trên" className={inputCls} /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={nhanCls}>Hạng mục (WBS)</label>
                  <select value={fMau.maWBS} onChange={e => setFMau({ ...fMau, maWBS: e.target.value })} className={inputCls}>
                    <option value="">— Không gắn WBS —</option>
                    {dsWBS.map(b => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}
                  </select></div>
                <div><label className={nhanCls}>Trong hồ sơ dự án</label>
                  <input disabled className={inputCls} value={(() => { const h = kq.shop.find(x => x.code === fMau.maBanVe); return h?.trongHoSo ? `Đang dùng ${h.pbHoSo || ''} — thay khi bản mới được duyệt` : 'Chưa có — tự thêm khi được duyệt'; })()} /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className={nhanCls}>Phiên bản trình</label><input value={fMau.phienBan} onChange={e => setFMau({ ...fMau, phienBan: e.target.value })} placeholder="Rev.00" className={inputCls} /></div>
                <div><label className={nhanCls}>Bên duyệt</label>
                  <select value={fMau.benDuyet} onChange={e => setFMau({ ...fMau, benDuyet: e.target.value })} className={inputCls}>
                    {BEN_DUYET.map(b => <option key={b} value={b}>{b}</option>)}
                  </select></div>
                <div><label className={nhanCls}>Hạn phản hồi</label><input type="date" value={fMau.hanPhanHoi} onChange={e => setFMau({ ...fMau, hanPhanHoi: e.target.value })} className={inputCls} /></div>
              </div>
              <p className="text-[11px] text-slate-500">Shop drawing chỉ vào hồ sơ dự án (Dự Án → Shop drawings) khi được duyệt hoặc duyệt có ý kiến, đúng phiên bản đã duyệt.</p>
            </fieldset>
            ) : (
            <fieldset disabled={!suaTT} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2"><label className={nhanCls}>Tên mẫu</label>
                  <input value={fMau.tenMau} onChange={e => setFMau({ ...fMau, tenMau: e.target.value })} placeholder="Ví dụ: Màu sơn cánh tủ bếp" className={inputCls} /></div>
                <div><label className={nhanCls}>Loại mẫu</label>
                  <select value={fMau.loaiMau} onChange={e => setFMau({ ...fMau, loaiMau: e.target.value as LoaiMau })} className={inputCls}>
                    {(Object.keys(NHAN_LOAI_MAU) as LoaiMau[]).map(k => <option key={k} value={k}>{NHAN_LOAI_MAU[k]}</option>)}
                  </select></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className={nhanCls}>Mã màu / mã sản phẩm</label><input value={fMau.maMau} onChange={e => setFMau({ ...fMau, maMau: e.target.value })} className={inputCls} /></div>
                <div><label className={nhanCls}>Thương hiệu / NCC</label><input value={fMau.thuongHieu} onChange={e => setFMau({ ...fMau, thuongHieu: e.target.value })} className={inputCls} /></div>
                <div><label className={nhanCls}>Mã vật tư (nếu có)</label><input value={fMau.maVatTu} onChange={e => setFMau({ ...fMau, maVatTu: e.target.value })} className={inputCls} /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={nhanCls}>Hạng mục áp dụng (WBS)</label>
                  <select value={fMau.maWBS} onChange={e => setFMau({ ...fMau, maWBS: e.target.value })} className={inputCls}>
                    <option value="">— Không gắn WBS —</option>
                    {dsWBS.map(b => <option key={b.code} value={b.code}>{b.code} · {b.name}</option>)}
                  </select></div>
                <div><label className={nhanCls}>Vị trí áp dụng</label><input value={fMau.viTri} onChange={e => setFMau({ ...fMau, viTri: e.target.value })} placeholder="Ví dụ: Toàn bộ cánh tủ bếp" className={inputCls} /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className={nhanCls}>Bên duyệt</label>
                  <select value={fMau.benDuyet} onChange={e => setFMau({ ...fMau, benDuyet: e.target.value })} className={inputCls}>
                    {BEN_DUYET.map(b => <option key={b} value={b}>{b}</option>)}
                  </select></div>
                <div><label className={nhanCls}>Hạn phản hồi</label><input type="date" value={fMau.hanPhanHoi} onChange={e => setFMau({ ...fMau, hanPhanHoi: e.target.value })} className={inputCls} /></div>
                <div><label className={nhanCls}>Mẫu đối chứng lưu tại</label><input value={fMau.luuMau} onChange={e => setFMau({ ...fMau, luuMau: e.target.value })} placeholder="Ví dụ: Tủ mẫu xưởng, kệ A1" className={inputCls} /></div>
              </div>
            </fieldset>
            )}

            {fMau.lichSu.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-slate-800 mb-2">Lịch sử trình duyệt</p>
                <div className="space-y-2">
                  {[...fMau.lichSu].reverse().map(l => (
                    <div key={l.lan} className="border border-slate-200 rounded-lg p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-800">{laShop ? `Lần ${l.lan}${l.phienBan ? ` · ${l.phienBan}` : ''}` : revMau(l.lan)} <span className="font-normal text-xs text-slate-500">· trình {ngayVN(l.ngayTrinh)} · {l.nguoiTrinh}</span></p>
                        {l.ketQua ? <Badge cls={NHAN_TT_MAU[l.ketQua].cls}>{NHAN_TT_MAU[l.ketQua].text}</Badge> : <Badge cls="bg-indigo-100 text-indigo-700">Chờ phản hồi</Badge>}
                      </div>
                      <div className="mt-1.5"><DsTep files={l.files || []} /></div>
                      {l.ketQua && (
                        <div className="mt-2 text-xs text-slate-600 border-t border-slate-100 pt-2">
                          <span className="font-semibold">{l.nguoiDuyet}</span> · {ngayVN(l.ngayPhanHoi)}{l.yKien ? <> — {l.yKien}</> : ''}
                          {(l.filesPhanHoi || []).length > 0 && <div className="mt-1"><DsTep files={l.filesPhanHoi || []} /></div>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {fMau.trangThai === 'chuan_bi' && quyenMau && !khoaGhi && (
              <OTep nhan={laShop ? `File bản vẽ trình (PDF) — ${fMau.phienBan || ''} lần ${fMau.lan}` : `Ảnh mẫu, catalogue cho lần trình ${revMau(fMau.lan)}`} nhom="mau" files={fMau.filesNhap.map(f => ({ ...f, nhom: f.nhom || 'mau' }))}
                moi={fMau.moi} bo={fMau.bo} onDoi={p => setFMau({ ...fMau, ...p })} />
            )}

            {fMau.trangThai === 'da_trinh' && quyenMau && !khoaGhi && (
              <div className="border-t border-slate-200 pt-3 space-y-3">
                <p className="text-sm font-semibold text-slate-800">Kết quả duyệt {nhanLan(fMau.lan)}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(['duyet', 'duyet_y_kien', 'khong_duyet'] as KetQuaMau[]).map(k => (
                    <button key={k} type="button" onClick={() => setFMau({ ...fMau, ketQua: fMau.ketQua === k ? '' : k })}
                      className={`px-3 py-2 rounded-lg border text-sm font-semibold cursor-pointer ${fMau.ketQua === k ? `${NHAN_TT_MAU[k].cls} border-transparent` : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
                      {NHAN_TT_MAU[k].text}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className={nhanCls}>Người duyệt</label><input value={fMau.nguoiDuyet} onChange={e => setFMau({ ...fMau, nguoiDuyet: e.target.value })} placeholder={fMau.benDuyet} className={inputCls} /></div>
                  <div><label className={nhanCls}>Ngày phản hồi</label><input type="date" value={fMau.ngayPhanHoi} onChange={e => setFMau({ ...fMau, ngayPhanHoi: e.target.value })} className={inputCls} /></div>
                </div>
                <div><label className={nhanCls}>Ý kiến bên duyệt{fMau.ketQua && fMau.ketQua !== 'duyet' ? ' (bắt buộc)' : ''}</label>
                  <textarea rows={2} value={fMau.yKien} onChange={e => setFMau({ ...fMau, yKien: e.target.value })} className={inputCls} /></div>
                <OTep nhan="Phiếu trình duyệt có chữ ký bên duyệt" nhom="phieu_duyet" files={[]} moi={fMau.phMoi} bo={[]}
                  onDoi={p => setFMau({ ...fMau, ...(p.moi ? { phMoi: p.moi } : {}) })} />
              </div>
            )}

            {fMau.trangThai === 'khong_duyet' && (
              <p className="text-xs text-rose-700 bg-rose-100 rounded-lg px-3 py-2">
                {laShop ? `Lần ${fMau.lan} không được duyệt. Sửa bản vẽ theo ý kiến bên duyệt rồi bấm "Trình lại" để mở lần ${fMau.lan + 1}.`
                  : `${revMau(fMau.lan)} không được duyệt. Chỉnh mẫu theo ý kiến bên duyệt, sửa thông tin nếu cần, rồi bấm "Trình lại" để mở ${revMau(fMau.lan + 1)}.`}
              </p>
            )}
            {mauDaDuyet({ trangThai: fMau.trangThai } as MauTrinhDuyet) && (
              <p className="text-xs text-emerald-700 bg-emerald-100 rounded-lg px-3 py-2">
                {laShop ? `Bản vẽ đã duyệt ở lần ${fMau.lan}${fMau.lichSu[fMau.lichSu.length - 1]?.phienBan ? ` (${fMau.lichSu[fMau.lichSu.length - 1]?.phienBan})` : ''} và đã cập nhật vào Dự Án → Shop drawings — kỹ thuật bóc tách, sản xuất theo phiên bản này. Thay đổi thiết kế thì bấm "Trình phiên bản sửa đổi"; hồ sơ dự án giữ bản cũ cho đến khi bản mới được duyệt.`
                  : `Mẫu đã duyệt ở ${revMau(fMau.lan)} — dùng làm chuẩn đối chứng khi nghiệm thu vật liệu, kiểm QC xưởng và nghiệm thu công trường.`}
              </p>
            )}
          </>),
        });
      })()}

      {/* ── MODAL VẬT LIỆU ── */}
      {fVL && (
        khungModal({ tieuDe: `Nghiệm thu vật liệu ${fVL.code}`, phu: fVL.name, onDong: () => setFVL(null),
          chan: <><button onClick={() => setFVL(null)} className={nutPhu}>Huỷ</button>
            <button onClick={luuVatLieu} disabled={dangLuu} className={nutChinh}>{dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu</button></>, children: (<>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <OTep nhan="CO — chứng nhận xuất xứ" nhom="co" files={fVL.files} moi={fVL.moi} bo={fVL.bo} onDoi={p => setFVL({ ...fVL, ...p })} />
            <OTep nhan="CQ — chứng nhận chất lượng" nhom="cq" files={fVL.files} moi={fVL.moi} bo={fVL.bo} onDoi={p => setFVL({ ...fVL, ...p })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={nhanCls}>Kết quả nghiệm thu</label>
              <select value={fVL.ketQua} onChange={e => setFVL({ ...fVL, ketQua: e.target.value as KetQua | '' })} className={inputCls}>
                <option value="">Chưa nghiệm thu</option>
                {(Object.keys(NHAN_KET_QUA) as KetQua[]).map(k => <option key={k} value={k}>{NHAN_KET_QUA[k].text}</option>)}
              </select>
            </div>
            <div><label className={nhanCls}>Ngày nghiệm thu</label><input type="date" value={fVL.ngay} onChange={e => setFVL({ ...fVL, ngay: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Người nghiệm thu</label><input value={fVL.nguoi} onChange={e => setFVL({ ...fVL, nguoi: e.target.value })} className={inputCls} /></div>
          </div>
          <div><label className={nhanCls}>Ghi chú (quy cách, số lô, tình trạng bao bì…)</label>
            <textarea rows={2} value={fVL.ghiChu} onChange={e => setFVL({ ...fVL, ghiChu: e.target.value })} className={inputCls} /></div>
          <OTep nhan="Biên bản nghiệm thu vật liệu đã ký" nhom="bien_ban" files={fVL.files} moi={fVL.moi} bo={fVL.bo} onDoi={p => setFVL({ ...fVL, ...p })} />
        </>) })
      )}

      {/* ── MODAL NGHIỆM THU ── */}
      {fNT && (
        khungModal({ rong: true, tieuDe: fNT.soPhieu, phu: fNT.id ? 'Phiếu nghiệm thu công việc' : 'Lập phiếu yêu cầu nghiệm thu', onDong: () => setFNT(null),
          chan: <>
            <button onClick={() => setFNT(null)} className={nutPhu}>Huỷ</button>
            <button onClick={luuNghiemThu} disabled={dangLuu} className={nutChinh}>{dangLuu && <Loader2 size={14} className="animate-spin" />}
              {fNT.ketQua ? 'Lưu kết quả nghiệm thu' : 'Lưu phiếu yêu cầu'}</button>
          </>, children: (<>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className={nhanCls}>Đầu mục WBS</label>
              <select value={fNT.maWBS} onChange={e => setFNT({ ...fNT, maWBS: e.target.value })} className={inputCls}>
                {kq.wbsNT.map(w => <option key={w.b.code} value={w.b.code}>{w.b.code} · {w.b.name} — đã NT {fmtSL(w.klDat)}/{fmtSL(w.b.quantity)} {w.b.unit}</option>)}
              </select>
            </div>
            <div><label className={nhanCls}>Vị trí / phạm vi</label><input value={fNT.viTri} onChange={e => setFNT({ ...fNT, viTri: e.target.value })} placeholder="Ví dụ: Bếp tầng 1, tủ dưới" className={inputCls} /></div>
            <div><label className={nhanCls}>Khối lượng nghiệm thu ({kq.wbsNT.find(w => w.b.code === fNT.maWBS)?.b.unit || ''})</label>
              <input type="number" min={0} step="any" value={fNT.khoiLuong} onChange={e => setFNT({ ...fNT, khoiLuong: Number(e.target.value) })} className={inputCls} /></div>
            <div><label className={nhanCls}>Ngày yêu cầu</label><input type="date" value={fNT.ngayYeuCau} onChange={e => setFNT({ ...fNT, ngayYeuCau: e.target.value })} className={inputCls} /></div>
            <div><label className={nhanCls}>Ngày nghiệm thu (hẹn hoặc thực tế)</label><input type="date" value={fNT.ngayNghiemThu} onChange={e => setFNT({ ...fNT, ngayNghiemThu: e.target.value })} className={inputCls} /></div>
          </div>
          <div>
            <label className={nhanCls}>Thành phần nghiệm thu</label>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {fNT.thanhPhan.map((t, i) => (
                <div key={i} className="px-3 py-1.5 flex items-center justify-between gap-2 text-sm">
                  <span>{t.ten} <span className="text-xs text-slate-500">· {t.chucDanh}{t.donVi ? ` · ${t.donVi}` : ''}</span></span>
                  <button onClick={() => setFNT({ ...fNT, thanhPhan: fNT.thanhPhan.filter((_, k) => k !== i) })} className="text-slate-400 hover:text-rose-600 cursor-pointer"><X size={14} /></button>
                </div>
              ))}
              <div className="p-2 grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input value={tpMoi.ten} onChange={e => setTpMoi({ ...tpMoi, ten: e.target.value })} placeholder="Họ tên" className={inputCls} />
                <input value={tpMoi.chucDanh} onChange={e => setTpMoi({ ...tpMoi, chucDanh: e.target.value })} placeholder="Chức danh" className={inputCls} />
                <input value={tpMoi.donVi} onChange={e => setTpMoi({ ...tpMoi, donVi: e.target.value })} placeholder="Đơn vị" className={inputCls} />
                <button type="button" onClick={() => { if (!tpMoi.ten.trim()) return; setFNT({ ...fNT, thanhPhan: [...fNT.thanhPhan, { ten: tpMoi.ten.trim(), chucDanh: tpMoi.chucDanh.trim(), donVi: tpMoi.donVi.trim() }] }); setTpMoi({ ten: '', chucDanh: '', donVi: '' }); }}
                  className={nutPhu}><Plus size={13} /> Thêm</button>
              </div>
            </div>
          </div>
          <div className="border-t border-slate-200 pt-3">
            <p className="text-sm font-semibold text-slate-800 mb-2">Kết quả nghiệm thu <span className="text-xs font-normal text-slate-500">— để trống nếu mới lập phiếu yêu cầu</span></p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(Object.keys(NHAN_KET_QUA) as KetQua[]).map(k => (
                <button key={k} type="button" onClick={() => setFNT({ ...fNT, ketQua: fNT.ketQua === k ? '' : k })}
                  className={`px-3 py-2 rounded-lg border text-sm font-semibold cursor-pointer ${fNT.ketQua === k ? `${NHAN_KET_QUA[k].cls} border-transparent` : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
                  {NHAN_KET_QUA[k].text}
                </button>
              ))}
            </div>
            {fNT.ketQua && (
              <div className="mt-3 space-y-3">
                <div><label className={nhanCls}>Tồn tại phải khắc phục{fNT.ketQua === 'dat_dk' ? ' (bắt buộc)' : ''}</label>
                  <textarea rows={2} value={fNT.tonTai} onChange={e => setFNT({ ...fNT, tonTai: e.target.value })} className={inputCls} /></div>
                <OTep nhan="Biên bản nghiệm thu đã ký (scan)" nhom="bien_ban" files={fNT.files} moi={fNT.moi} bo={fNT.bo} onDoi={p => setFNT({ ...fNT, ...p })} />
              </div>
            )}
          </div>
        </>) })
      )}

      {/* ── MODAL NCR ── */}
      {fNCR && (() => {
        const laPhuTrach = !!user?.uid && fNCR.phuTrachUid === user.uid;
        const suaDuoc = !khoaGhi && fNCR.trangThai !== 'da_dong' && (quyenGhi || laPhuTrach);
        const nut: React.ReactNode[] = [<button key="h" onClick={() => setFNCR(null)} className={nutPhu}>Đóng</button>];
        if (suaDuoc) {
          nut.push(<button key="l" onClick={() => luuNCR()} disabled={dangLuu} className={nutPhu}>Lưu</button>);
          if (fNCR.trangThai === 'mo') nut.push(<button key="b" onClick={() => luuNCR('dang_xu_ly')} disabled={dangLuu} className={nutChinh}>Giao khắc phục</button>);
          if (fNCR.trangThai === 'dang_xu_ly') nut.push(<button key="x" onClick={() => luuNCR('cho_xac_nhan')} disabled={dangLuu} className={nutChinh}>Báo đã khắc phục</button>);
          if (fNCR.trangThai === 'cho_xac_nhan' && quyenDongNCR) {
            nut.push(<button key="m" onClick={() => luuNCR('dang_xu_ly')} disabled={dangLuu} className={nutPhu}>Chưa đạt, mở lại</button>);
            nut.push(<button key="d" onClick={() => luuNCR('da_dong')} disabled={dangLuu} className={nutChinh}><CheckCircle2 size={14} /> Xác nhận đóng</button>);
          }
        }
        return (
          khungModal({ rong: true, tieuDe: fNCR.soPhieu, phu: `Phiếu không phù hợp · ${NHAN_TT_NCR[fNCR.trangThai].text}`, onDong: () => setFNCR(null), chan: <>{nut}</>, children: (<>
            <fieldset disabled={!suaDuoc} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div><label className={nhanCls}>Ngày phát hiện</label><input type="date" value={fNCR.ngayPhatHien} onChange={e => setFNCR({ ...fNCR, ngayPhatHien: e.target.value })} className={inputCls} /></div>
                <div><label className={nhanCls}>Nguồn phát hiện</label>
                  <select value={fNCR.nguon} onChange={e => setFNCR({ ...fNCR, nguon: e.target.value as NguonNCR })} className={inputCls}>
                    {(Object.keys(NHAN_NGUON_NCR) as NguonNCR[]).map(k => <option key={k} value={k}>{NHAN_NGUON_NCR[k]}</option>)}
                  </select></div>
                <div><label className={nhanCls}>Mức độ</label>
                  <select value={fNCR.mucDo} onChange={e => setFNCR({ ...fNCR, mucDo: e.target.value as MucDoNCR })} className={inputCls}>
                    {(Object.keys(NHAN_MUC_DO_NCR) as MucDoNCR[]).map(k => <option key={k} value={k}>{NHAN_MUC_DO_NCR[k].text}</option>)}
                  </select></div>
              </div>
              <div><label className={nhanCls}>Đối tượng không phù hợp</label>
                <input value={fNCR.doiTuong} onChange={e => setFNCR({ ...fNCR, doiTuong: e.target.value })} placeholder="Mã cấu kiện #số, mã WBS hoặc mã vật tư" className={inputCls} /></div>
              <div><label className={nhanCls}>Mô tả</label><textarea rows={2} value={fNCR.moTa} onChange={e => setFNCR({ ...fNCR, moTa: e.target.value })} className={inputCls} /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={nhanCls}>Nguyên nhân</label><textarea rows={2} value={fNCR.nguyenNhan} onChange={e => setFNCR({ ...fNCR, nguyenNhan: e.target.value })} className={inputCls} /></div>
                <div><label className={nhanCls}>Biện pháp khắc phục</label><textarea rows={2} value={fNCR.bienPhap} onChange={e => setFNCR({ ...fNCR, bienPhap: e.target.value })} className={inputCls} /></div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className={nhanCls}>Người phụ trách khắc phục</label>
                  <select value={fNCR.phuTrachUid} onChange={e => setFNCR({ ...fNCR, phuTrachUid: e.target.value })} className={inputCls}>
                    <option value="">— Chọn —</option>
                    {dsNguoi.map(u => <option key={u.uid} value={u.uid}>{u.ten}{u.chuc ? ` · ${u.chuc}` : ''}</option>)}
                  </select></div>
                <div><label className={nhanCls}>Hạn xử lý</label><input type="date" value={fNCR.hanXuLy} onChange={e => setFNCR({ ...fNCR, hanXuLy: e.target.value })} className={inputCls} /></div>
              </div>
              {fNCR.trangThai !== 'mo' && (
                <div><label className={nhanCls}>Kết quả khắc phục</label><textarea rows={2} value={fNCR.ketQuaKhacPhuc} onChange={e => setFNCR({ ...fNCR, ketQuaKhacPhuc: e.target.value })} className={inputCls} /></div>
              )}
              <OTep nhan="Ảnh / tài liệu" nhom="anh" files={fNCR.files} moi={fNCR.moi} bo={fNCR.bo} onDoi={p => setFNCR({ ...fNCR, ...p })} />
            </fieldset>
            {fNCR.dongBoi && <p className="text-xs text-emerald-700">Đã xác nhận đóng bởi {fNCR.dongBoi} ngày {ngayVN(fNCR.dongLuc)}.</p>}
            {fNCR.trangThai === 'cho_xac_nhan' && !quyenDongNCR && <p className="text-xs text-slate-500">Chờ Trưởng phòng QC hoặc Quản lý dự án xác nhận đóng.</p>}
          </>) })
        );
      })()}

      {/* ── MODAL BÀN GIAO ── */}
      {fBG && (
        khungModal({ tieuDe: fBG.ten, phu: 'Tài liệu bàn giao', onDong: () => setFBG(null),
          chan: <><button onClick={() => setFBG(null)} className={nutPhu}>Huỷ</button>
            <button onClick={luuBanGiao} disabled={dangLuu} className={nutChinh}>{dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu</button></>, children: (<>
          <OTep nhan="Tệp tài liệu" nhom="tai_lieu" files={fBG.files.map(f => ({ ...f, nhom: f.nhom || 'tai_lieu' }))} moi={fBG.moi} bo={fBG.bo} onDoi={p => setFBG({ ...fBG, ...p })} />
          <div><label className={nhanCls}>Ghi chú</label><textarea rows={2} value={fBG.ghiChu} onChange={e => setFBG({ ...fBG, ghiChu: e.target.value })} className={inputCls} /></div>
        </>) })
      )}

      {/* ── XEM TỆP ── */}

      {/* ── BẢN IN ── */}
      {banIn && (
        <div className="fixed inset-0 z-[105] bg-black/80 flex items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full h-full sm:rounded-lg shadow-2xl flex flex-col overflow-hidden sm:max-h-[calc(100dvh-2rem)] cua-so-lon">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Bản in A4</p>
                <h3 className="text-sm font-semibold text-slate-900 truncate">{banIn.ten}</h3>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button type="button" onClick={() => { const w = khungRef.current?.contentWindow; if (!w) return; w.focus(); w.print(); }} className={nutChinh}>
                  <Printer size={13} /> In bản cứng
                </button>
                <button type="button" onClick={() => setBanIn(null)} className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-100 rounded-lg cursor-pointer"><X size={20} /></button>
              </div>
            </div>
            <div className="flex-1 min-h-0 bg-slate-200 p-0 sm:p-4 overflow-auto">
              <iframe ref={khungRef} srcDoc={banIn.html} title={banIn.ten} className="w-full h-full min-h-[70vh] bg-white border-0 sm:rounded-lg sm:shadow-lg" />
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 text-[11px] text-slate-400 shrink-0">
              Bấm In bản cứng để in ra giấy, hoặc chọn "Save as PDF" trong hộp thoại in để lưu thành file PDF.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QualityDossierScreen;
