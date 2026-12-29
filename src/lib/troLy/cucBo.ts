/**
 * TRỢ LÝ QUY TRÌNH — CHẾ ĐỘ KHÔNG AI (bản demo, hoặc máy chủ chưa cấu hình GEMINI_API_KEY / lỗi mạng)
 *
 * Không hiểu câu như mô hình, nhưng vẫn trả lời có căn cứ:
 *  - có số chứng từ → tìm chứng từ, nêu trạng thái và bước hướng dẫn liên quan
 *  - hỏi việc của tôi → liệt kê việc đang chờ
 *  - hỏi tình hình dự án <mã> → tổng quan dự án
 *  - còn lại → tìm bước hướng dẫn / quy tắc khớp từ khoá nhất (bỏ dấu)
 * Câu trả lời dùng cùng dạng ký hiệu [[buoc:…]] / [[man:…]] với chế độ AI để giao diện hiển thị như nhau.
 */
import { DS_QUY_TRINH, TRO_LY, type Ngu } from './kienThuc';
import { chayCongCu, type NguCanhCongCu } from './congCu';

const boDau = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const tachTu = (s: string) => boDau(s).split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !TU_BO.has(w));
const TU_BO = new Set('la cua va cho cac co khong nao gi o the thi duoc toi ban anh chi em nhu the nao lam sao the nao bao the of the to a an is in on how do does what who which when where for and or my me i'.split(' '));
const U = (k: string, ngu: Ngu, thay: Record<string, string | number> = {}) =>
  (TRO_LY.ui[k]?.[ngu === 'en' ? 1 : 0] || k).replace(/\{(\w+)\}/g, (_, x) => String(thay[x] ?? ''));

/** Chỉ mục từ khoá cho từng bước và quy tắc */
let chiMuc: Array<{ ma: string; tu: Set<string>; tieuDe: Set<string> }> | null = null;
function layChiMuc() {
  if (chiMuc) return chiMuc;
  chiMuc = [];
  DS_QUY_TRINH.forEach(p => p.steps.forEach((s, i) => {
    const toan = [p.vi, p.en, s.vi, s.en, s.o_vi, s.kq_vi, ...s.b_vi, ...s.b_en].join(' ');
    chiMuc!.push({ ma: `${p.id}.${i + 1}`, tu: new Set(tachTu(toan)), tieuDe: new Set(tachTu(`${s.vi} ${s.en}`)) });
  }));
  return chiMuc;
}

function timBuocKhop(cau: string, toiDa = 3): string[] {
  const tu = tachTu(cau);
  if (!tu.length) return [];
  const diem = layChiMuc().map(m => ({ ma: m.ma, d: tu.reduce((a, w) => a + (m.tieuDe.has(w) ? 3 : m.tu.has(w) ? 1 : 0), 0) }));
  const max = Math.max(...diem.map(x => x.d));
  if (max < 2) return [];
  return diem.filter(x => x.d >= Math.max(2, max * 0.6)).sort((a, b) => b.d - a.d).slice(0, toiDa).map(x => x.ma);
}

function timQuyTac(cau: string): string | null {
  const tu = tachTu(cau);
  let tot: { q: string; d: number } | null = null;
  TRO_LY.quyTac.vi.forEach(q => {
    const t = new Set(tachTu(q));
    const d = tu.filter(w => t.has(w)).length;
    if (d >= 2 && (!tot || d > tot.d)) tot = { q, d };
  });
  return tot ? (tot as { q: string }).q : null;
}

const MA_CHUNG_TU = /\b([A-ZĐ]{2,6}(?:-[A-Z0-9ĐƯ.]+){1,6}|\d{2,3}\/\d{4}\/[A-ZĐ0-9/-]+)\b/i;
const HOI_VIEC = /(viec (cua )?(toi|minh|em|anh)|can (xu ly|lam|duyet)|dang cho (toi|minh)|ton dong|my tasks?|waiting for me|to ?do)/;
const HOI_DU_AN = /(du an|project)\s+([a-z0-9][a-z0-9-]{2,})/i;

/** Chứng từ ở trạng thái nào thì bước hướng dẫn kế tiếp là bước nào (bộ sưu tập:trạng thái → mã bước) */
const BUOC_THEO_TT: Record<string, string> = {
  'supplyRequests:pending': 'bom.3', 'supplyRequests:approved': 'bom.4', 'supplyRequests:cho_xuat_kho': 'xk.3', 'supplyRequests:*': 'bom.2',
  'purchaseRequests:pending': 'bom.5', 'purchaseRequests:*': 'bom.4',
  'purchaseOrders:issued': 'bom.6', 'purchaseOrders:sent': 'bom.6', 'purchaseOrders:confirmed': 'bom.8', 'purchaseOrders:received': 'bom.8', 'purchaseOrders:*': 'bom.6',
  'paymentRequests:pending': 'bom.9', 'paymentRequests:ns_ok': 'bom.10', 'paymentRequests:ceo_ok': 'bom.11', 'paymentRequests:scheduled': 'bom.12', 'paymentRequests:*': 'bom.8',
  'subcontractRequests:cho_bao_gia': 'ct.4', 'subcontractRequests:cho_qlda': 'ct.5', 'subcontractRequests:cho_ceo': 'ct.6', 'subcontractRequests:*': 'ct.7',
  'siteDeliveries:*': 'tcl.5', 'personalRequests:*': 'cn.5', 'hrBusinessTrips:*': 'cn.8', 'contracts:*': 'bom.7',
};

export interface KetQuaCucBo { text: string; daTra: string[] }

export async function traLoiCucBo(cau: string, ctx: NguCanhCongCu): Promise<KetQuaCucBo> {
  const ngu = ctx.ngu;
  const k = boDau(cau);
  const daTra: string[] = [];
  const dong: string[] = [];

  const ma = cau.match(MA_CHUNG_TU)?.[1];
  const da = k.match(HOI_DU_AN)?.[2]?.toUpperCase();
  if (HOI_VIEC.test(k)) {
    daTra.push('viec_cua_toi');
    const r = await chayCongCu('viec_cua_toi', {}, ctx);
    if (!r.so_viec) dong.push(U('l_khongViec', ngu));
    else {
      dong.push(U('l_viec', ngu, { n: r.so_viec }));
      r.viec.slice(0, 12).forEach((v: any) => dong.push(`- **${v.tieuDe}**${v.mota ? ` — ${v.mota}` : ''}${v.tab ? ` [[man:${v.tab}]]` : ''}`));
    }
  } else if (ma && !(da && !/\d{3}$/.test(ma) && ma.toUpperCase() === da)) {
    daTra.push('tim_chung_tu');
    const r = await chayCongCu('tim_chung_tu', { ma }, ctx);
    if (!r.tim_thay) dong.push(U('l_khongCoChungTu', ngu, { ma }));
    r.chung_tu?.forEach((c: any) => {
      dong.push(U('l_chungTu', ngu, { ma: c.soPhieu || c.soPO || c.soHD || ma }));
      dong.push(`- ${c.loai}${c.projectCode ? ` · ${c.projectCode}` : ''}${c.trang_thai_nghia ? ` · **${c.trang_thai_nghia}**` : ''}`);
      const tien = c.tongTien ?? c.soTien ?? c.giaTri;
      if (tien) dong.push(`- ${Number(tien).toLocaleString('vi-VN')} đ`);
      if (c.createdByName) dong.push(`- ${c.createdByName}${c.createdAt ? ` · ${c.createdAt.slice(0, 10)}` : ''}`);
      if (c.so_dong) dong.push(`- ${c.dong_dau.join('; ')}${c.so_dong > c.dong_dau.length ? '…' : ''}`);
      dong.push(`[[man:${c.man}]]`);
      const buoc = BUOC_THEO_TT[`${c.nguon_ct}:${c.status || c.trangThai || ''}`] || BUOC_THEO_TT[`${c.nguon_ct}:*`] || timBuocKhop(`${c.loai} ${c.trang_thai_nghia || ''}`, 1)[0];
      if (buoc) dong.push(`[[buoc:${buoc}]]`);
    });
  } else if (da) {
    daTra.push('tong_quan_du_an');
    const r = await chayCongCu('tong_quan_du_an', { ma_du_an: da }, ctx);
    if (r.tim_thay === false) dong.push(U('l_khongDuAn', ngu, { ma: da }));
    else {
      dong.push(U('l_duAn', ngu, { ma: r.ma }) + (r.du_an?.projectName ? ` **${r.du_an.projectName}**` : ''));
      r.chung_tu?.forEach((c: any) => dong.push(`- ${c.loai}: ${c.tong} — ${Object.entries(c.theo_trang_thai).map(([s, n]) => `${s} ${n}`).join(', ')} [[man:${c.man}]]`));
    }
  } else {
    const q = timQuyTac(cau);
    const bs = timBuocKhop(cau);
    if (q && ngu === 'vi') dong.push(q);
    if (bs.length) { dong.push(U('l_theoHuongDan', ngu)); bs.forEach(b => dong.push(`[[buoc:${b}]]`)); }
    if (!q && !bs.length) dong.push(U('l_khongThay', ngu));
  }
  return { text: dong.join('\n'), daTra };
}
