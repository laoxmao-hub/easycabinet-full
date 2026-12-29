/**
 * DỊCH TOÀN GIAO DIỆN SANG TIẾNG ANH
 *
 * Phần lớn màn hình viết chữ tiếng Việt trực tiếp trong JSX, nên thay vì bọc từng chuỗi bằng t(), khi người dùng chọn
 * English lớp này theo dõi DOM (MutationObserver) và đổi chữ hiển thị sang tiếng Anh theo từ điển sinh từ mã nguồn:
 *   - Văn bản (text node), thuộc tính placeholder / title / aria-label / alt, tiêu đề trang, hộp thoại alert/confirm.
 *   - Khớp nguyên câu → khớp mẫu câu có phần động (`Đã thêm {} vào {}`) → tách theo dấu phân cách (·, —, |, :, ngoặc) rồi dịch từng đoạn.
 *   - Giữ kiểu chữ: VIẾT HOA → VIẾT HOA, Viết Hoa Đầu Từ → Title Case.
 * Không đụng giá trị ô nhập (dữ liệu người dùng), textarea, vùng contenteditable và phần tử gắn data-no-translate.
 * Chỉ đổi phần hiển thị — dữ liệu lưu Firestore, mã trạng thái… giữ nguyên. Chọn lại Tiếng Việt thì trả về chữ gốc.
 */
import { DICT, TPL } from './i18n/enDict';
import { translations } from './translate';
import { dichNgam, layBanDich, onBanDichThayDoi, theoDoiBanDich } from './tuDongDich';
import { THUAT_NGU } from './banDichDuLieu';

const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const BO_QUA = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT', 'CODE', 'PRE']);

/* ---------------- Từ điển ---------------- */
const tuDien = new Map<string, string>();
const chuan = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
Object.entries(translations).forEach(([k, v]) => { if (v?.en) tuDien.set(chuan(k), v.en); });
Object.entries(DICT).forEach(([k, v]) => { if (v) tuDien.set(chuan(k), v); });
// Thuật ngữ ngành (nhóm vật tư, chủng loại…) — chỉ bổ sung khi từ điển giao diện chưa có
THUAT_NGU.forEach(([k, v]) => { if (!tuDien.has(chuan(k))) tuDien.set(chuan(k), v); });

interface MauCau { re: RegExp; en: string; loc: string; do: number }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TPL_DU: Array<[string, string]> = [...TPL];
// Mẫu bắt đầu bằng "· " còn dùng được khi đoạn đã bị tách khỏi dấu "·"
TPL.forEach(([k, en]) => { if (/^·\s/.test(k) && /^·\s/.test(en)) TPL_DU.push([k.replace(/^·\s+/, ''), en.replace(/^·\s+/, '')]); });
const mauCau: MauCau[] = TPL_DU.filter(([k, en]) => k && en).map(([k0, en0]) => {
  // Hai chỗ trống liền nhau ("{}{}") không tách được → gộp thành một (khi bản dịch cũng liền nhau)
  let k = k0, en = en0;
  while (k.includes('{}{}') && en.includes('{}{}')) { k = k.replace('{}{}', '{}'); en = en.replace('{}{}', '{}'); }
  const parts = k.split('{}').map(p => p.replace(/\s+/g, ' '));
  const loc = parts.reduce((a, b) => (b.trim().length > a.length ? b.trim() : a), '').toLowerCase();
  const n = parts.length - 1;
  return {
    // chỗ trống ở cuối được phép rỗng ("Đơn nghỉ phép{}" khớp "Đơn nghỉ phép")
    re: new RegExp('^' + parts.map((p, i) => esc(i === 0 ? p.trimStart() : i === parts.length - 1 ? p.trimEnd() : p))
      .reduce((a, p, i) => (i === 0 ? p : a + (i === n && !parts[n].trim() ? '([\\s\\S]*?)' : '([\\s\\S]+?)') + p), '') + '$', 'i'),
    en, loc, do: parts.join('').trim().length,
  };
}).filter(m => m.loc.length >= 2 || m.do >= 3).sort((a, b) => b.do - a.do);

/* ---------------- Kiểu chữ ---------------- */
function kieuChu(goc: string, en: string): string {
  const chu = goc.replace(/[^\p{L}]/gu, '');
  if (chu.length > 1 && chu === chu.toUpperCase() && en !== en.toUpperCase()) return en.toUpperCase();
  const tu = goc.split(/\s+/).filter(w => /\p{L}/u.test(w));
  if (tu.length >= 2 && tu.every(w => /^\P{L}*\p{Lu}/u.test(w)) && /\p{Lu}/u.test(goc[0] || '')) {
    return en.replace(/(^|[\s(/-])(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
  }
  const dau = goc.match(/\p{L}/u)?.[0];
  if (dau && dau === dau.toUpperCase()) return en.replace(/\p{L}/u, c => c.toUpperCase());
  if (dau && dau === dau.toLowerCase()) {
    const tu1 = en.match(/\p{L}[\p{L}\d]*/u)?.[0] || '';
    if (tu1.length > 1 && tu1 === tu1.toUpperCase()) return en; // mở đầu bằng chữ viết tắt (BOM, PO…)
    return en.replace(/\p{L}/u, c => c.toLowerCase());
  }
  return en;
}

/* ---------------- Dịch một chuỗi ---------------- */
const boNho = new Map<string, string | null>();
const TACH = /(\s[·—–|•→›]\s|\s\/\s|:\s|\s-\s|[()[\]]|,\s|;\s|\.\s|\?\s|!\s|\n)/;

function dichLoi(loi: string, sau = 0): string | null {
  if (!VI.test(loi)) return null;
  // Số tiền "1.250.000 đ" → "1.250.000 VND"
  const tien = loi.match(/^([+\-−]?[\d.,\s]*\d[\d.,]*)\s*đ$/);
  if (tien) return `${tien[1]} VND`;
  if (loi === 'đ') return 'VND';
  const k = loi.replace(/\s+/g, ' ').toLowerCase();
  const co = tuDien.get(k);
  if (co !== undefined) return kieuChu(loi, co);
  // bỏ dấu câu cuối (".", ":", "!", "?", "…") rồi tra lại
  const m0 = loi.match(/^(.*?)([.:!?…*]+)$/s);
  if (m0 && m0[1].trim()) { const c = tuDien.get(m0[1].replace(/\s+/g, ' ').trim().toLowerCase()); if (c !== undefined) return kieuChu(m0[1], c) + m0[2]; }
  // Dữ liệu người dùng nhập đã có bản dịch trong kho chung (AI dịch / Admin-CEO sửa)
  const dl = layBanDich(loi);
  if (dl !== undefined) { const chu = loi.replace(/[^\p{L}]/gu, ''); return chu.length > 1 && chu === chu.toUpperCase() ? dl.toUpperCase() : dl; }
  if (sau > 3) return null;
  for (const mc of mauCau) {
    if (!k.includes(mc.loc)) continue;
    const m = mc.re.exec(loi);
    if (!m) continue;
    let hong = false;
    const nhom = m.slice(1).map(g => { const x = dichChuoi(g, sau + 1); if (x === null && VI.test(g)) { hong = true; baoThieu(g); } return x ?? g; });
    // Mẫu quá ngắn ("Cấp {}") mà phần thay là chữ Việt không dịch được → nhiều khả năng là dữ liệu, bỏ qua
    if (hong && mc.do < 8) continue;
    let i = 0;
    let en = mc.en.replace(/\{(\d+)\}/g, (_, n) => nhom[Number(n) - 1] ?? '');
    en = en.replace(/\{\}/g, () => nhom[i++] ?? '');
    return kieuChu(loi, en);
  }
  return null;
}

function dichChuoi(s: string, sau = 0): string | null {
  const dau = s.match(/^\s*/)![0], cuoi = s.match(/\s*$/)![0];
  const loi = s.trim();
  if (!loi || !VI.test(loi)) return null;
  const kq = dichLoi(loi, sau);
  if (kq !== null) return dau + kq + cuoi;
  if (sau > 3) return null;
  // Tiền tố "· ", "— ": dịch phần sau
  const tt = loi.match(/^([·•—–]\s+)([\s\S]+)$/);
  if (tt) { const x = dichChuoi(tt[2], sau + 1); if (x !== null) return `${dau}${tt[1]}${x}${cuoi}`; }
  // Nội dung trong ngoặc: "(theo BOQ, trước VAT)"
  const ng = loi.match(/^\(([\s\S]+)\)$/);
  if (ng) { const x = dichChuoi(ng[1], sau + 1); if (x !== null) return `${dau}(${x})${cuoi}`; }
  // Tách theo dấu phân cách, dịch từng đoạn
  const doan = loi.split(TACH);
  if (doan.length > 1) {
    // Chỉ nhận khi MỌI đoạn tiếng Việt đều dịch được — tránh lai nửa Anh nửa Việt với dữ liệu người dùng
    let du = true;
    const ra = doan.map(d => {
      if (!d || (TACH.test(d) && d.length <= 3) || !VI.test(d)) return d;
      const x = dichChuoi(d, sau + 1);
      if (x === null) du = false;
      return x ?? d;
    });
    if (du) return dau + ra.join('') + cuoi;
  }
  return null;
}

/** Chữ tiếng Việt chưa có bản dịch đang hiện trên màn hình English → đưa vào hàng đợi dịch ngầm bằng AI */
function baoThieu(s: string) {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length >= 2 && /\p{L}{2}/u.test(t)) dichNgam([{ vi: t, loai: 'khac', noi: 'giao_dien' }]);
}

export function dich(s: string): string {
  if (!s || !VI.test(s)) return s;
  let r = boNho.get(s);
  if (r === undefined) { r = dichChuoi(s); boNho.set(s, r); }
  return r ?? s;
}

/* ---------------- DOM ---------------- */
const vanBan = new WeakMap<Text, { goc: string; hien: string }>();
const thuocTinh = new WeakMap<Element, Record<string, { goc: string; hien: string }>>();

function boQua(el: Element | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (BO_QUA.has(e.tagName) || (e as HTMLElement).isContentEditable || e.hasAttribute?.('data-no-translate')) return true;
    if (e === document.body) break;
  }
  return false;
}

function xuLyText(n: Text) {
  const cur = n.nodeValue || '';
  const r = vanBan.get(n);
  if (r && cur === r.hien) return;
  if (!VI.test(cur) || boQua(n.parentElement)) return;
  const en = dich(cur);
  if (en !== cur) { vanBan.set(n, { goc: cur, hien: en }); n.nodeValue = en; }
  else baoThieu(cur);
}

/** Kho bản dịch vừa đổi → dịch lại toàn màn hình từ chữ gốc */
let henLamMoi: ReturnType<typeof setTimeout> | null = null;
function lamMoi() {
  if (henLamMoi) return;
  henLamMoi = setTimeout(() => {
    henLamMoi = null;
    if (!quanSat) return;
    boNho.clear();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
      const r = vanBan.get(n);
      const goc = r && n.nodeValue === r.hien ? r.goc : (n.nodeValue || '');
      if (!VI.test(goc) || boQua(n.parentElement)) continue;
      const en = dich(goc);
      if (en !== goc) { vanBan.set(n, { goc, hien: en }); if (n.nodeValue !== en) n.nodeValue = en; }
    }
  }, 400);
}

function xuLyThuocTinh(el: Element) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const rec = thuocTinh.get(el) || {};
    if (rec[a] && rec[a].hien === v) continue;
    if (!VI.test(v)) continue;
    const en = dich(v);
    if (en !== v) { rec[a] = { goc: v, hien: en }; thuocTinh.set(el, rec); el.setAttribute(a, en); }
  }
  if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test((el as HTMLInputElement).type)) {
    const i = el as HTMLInputElement; const en = dich(i.value); if (en !== i.value) i.value = en;
  }
}

function duyet(goc: Node) {
  if (goc.nodeType === 3) { xuLyText(goc as Text); return; }
  if (goc.nodeType !== 1 && goc.nodeType !== 11) return;
  const el = goc as Element;
  if (goc.nodeType === 1) { if (boQua(el)) return; xuLyThuocTinh(el); }
  const w = document.createTreeWalker(goc, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => (n.nodeType === 1 && (BO_QUA.has((n as Element).tagName) || (n as Element).hasAttribute('data-no-translate') || (n as HTMLElement).isContentEditable)
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) xuLyText(n as Text); else xuLyThuocTinh(n as Element);
  }
}

let quanSat: MutationObserver | null = null;
let huyKho: (() => void) | null = null;
let huyBao: (() => void) | null = null;
let tieuDeGoc = '';
let alertGoc: typeof window.alert | null = null;
let confirmGoc: typeof window.confirm | null = null;

/** Bật dịch toàn giao diện; trả về hàm tắt (khôi phục chữ tiếng Việt) */
export function batDichGiaoDien(): () => void {
  if (quanSat) return tatDichGiaoDien;
  huyKho = theoDoiBanDich();
  huyBao = onBanDichThayDoi(() => lamMoi());
  duyet(document.body);
  tieuDeGoc = document.title; document.title = dich(document.title);
  quanSat = new MutationObserver(ds => {
    for (const m of ds) {
      if (m.type === 'characterData') xuLyText(m.target as Text);
      else if (m.type === 'attributes') xuLyThuocTinh(m.target as Element);
      else m.addedNodes.forEach(n => duyet(n));
    }
  });
  quanSat.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  alertGoc = window.alert; confirmGoc = window.confirm;
  window.alert = (m?: any) => alertGoc!.call(window, typeof m === 'string' ? dich(m) : m);
  window.confirm = (m?: string) => confirmGoc!.call(window, typeof m === 'string' ? dich(m) : m);
  return tatDichGiaoDien;
}

export function tatDichGiaoDien() {
  if (!quanSat) return;
  quanSat.disconnect(); quanSat = null;
  huyBao?.(); huyBao = null; huyKho?.(); huyKho = null;
  boNho.clear();
  if (alertGoc) window.alert = alertGoc;
  if (confirmGoc) window.confirm = confirmGoc;
  if (tieuDeGoc) document.title = tieuDeGoc;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) {
      const r = vanBan.get(n as Text);
      if (r && n.nodeValue === r.hien) n.nodeValue = r.goc;
      vanBan.delete(n as Text);
    } else {
      const rec = thuocTinh.get(n as Element);
      if (rec) { for (const [a, x] of Object.entries(rec)) if ((n as Element).getAttribute(a) === x.hien) (n as Element).setAttribute(a, x.goc); thuocTinh.delete(n as Element); }
    }
  }
}
