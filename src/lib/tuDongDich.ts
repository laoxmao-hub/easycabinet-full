/**
 * TỰ ĐỘNG DỊCH DỮ LIỆU SANG TIẾNG ANH (phía trình duyệt)
 *
 *  - Kho chung `banDich`: theo dõi trực tiếp khi đang xem English hoặc mở trang rà soát.
 *  - dichNgam(...): gom chuỗi tiếng Việt mới (khi lưu vật tư, cấu kiện, BOQ, dự án, nhân sự… hoặc khi màn hình English
 *    gặp chữ chưa có bản dịch) → gửi AI dịch theo lô → lưu vào kho. Mỗi chuỗi chỉ dịch một lần.
 *  - Bản Admin / CEO đã sửa tay (nguon = 'tay') không bao giờ bị AI ghi đè.
 *  - Bản demo không gọi AI thật: dịch mô phỏng theo từ điển + thuật ngữ, đánh dấu "mo_phong" để rà soát.
 */
import { collection, doc, getDoc, getDocs, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import {
  canDich, chuanKhoa, idBanDich, THUAT_NGU, VI_RE, type BanDich, type LoaiDuLieu, type NguonBanDich,
} from './banDichDuLieu';

/* ---------------- Kho bản dịch (bộ nhớ) ---------------- */
const kho = new Map<string, BanDich>(); // khoá chuẩn hoá → bản dịch
let daNap = false;
let huyNghe: (() => void) | null = null;
let soNguoiNghe = 0;
const nguoiNghe = new Set<() => void>();

const baoThayDoi = () => nguoiNghe.forEach(f => { try { f(); } catch { /* bỏ qua */ } });

/** Theo dõi kho `banDich` (đếm tham chiếu); trả về hàm huỷ */
export function theoDoiBanDich(): () => void {
  soNguoiNghe++;
  if (!huyNghe) {
    huyNghe = onSnapshot(collection(db, 'banDich'), snap => {
      kho.clear();
      snap.docs.forEach(d => { const b = { id: d.id, ...(d.data() as any) } as BanDich; if (b.vi && b.en) kho.set(chuanKhoa(b.vi), b); });
      daNap = true;
      baoThayDoi();
    }, err => { console.warn('Không tải được kho bản dịch:', err?.message); daNap = true; });
  }
  return () => {
    soNguoiNghe = Math.max(0, soNguoiNghe - 1);
    if (!soNguoiNghe && huyNghe) { huyNghe(); huyNghe = null; daNap = false; }
  };
}

/** Đăng ký nhận báo khi kho bản dịch thay đổi */
export function onBanDichThayDoi(f: () => void): () => void { nguoiNghe.add(f); return () => nguoiNghe.delete(f); }

/** Tra bản dịch của một chuỗi dữ liệu (undefined nếu chưa có) */
export function layBanDich(vi: string): string | undefined {
  const b = kho.get(chuanKhoa(vi));
  return b && b.en !== undefined ? b.en : undefined;
}

export const dsBanDich = () => [...kho.values()];

/* ---------------- Gọi AI ---------------- */
const laBanDemo = () => (import.meta as any).env?.VITE_BAN_DEMO === '1';

/**
 * Chỉ gọi Gemini ở máy chủ phát triển (server.ts, localhost). Bản deploy Vercel KHÔNG chạy dịch Gemini:
 * không gửi request /api/dich-du-lieu, không phát sinh lỗi 501 và không log cảnh báo lặp lại.
 * Muốn bật lại trên bản deploy: đổi điều kiện dưới đây (hoặc cấu hình GEMINI_API_KEY rồi bỏ chặn).
 */
const choPhepGoiAI = (() => {
  try { return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(window.location.hostname); } catch { return false; }
})();

export const dichAiDangBat = () => choPhepGoiAI;

async function quaMayChu(ds: Array<{ vi: string; loai: LoaiDuLieu }>): Promise<string[] | null> {
  if (!choPhepGoiAI) return null;
  const ctl = new AbortController();
  const hen = setTimeout(() => ctl.abort(), 40000);
  try {
    const r = await fetch('/api/dich-du-lieu', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ds }), signal: ctl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.ok && Array.isArray(j.en) ? j.en : null;
  } catch { return null; } finally { clearTimeout(hen); }
}

/* Dịch mô phỏng cho bản demo: từ điển giao diện + bảng thuật ngữ, ghép cụm dài nhất trước */
let cumTu: Map<string, string> | null = null;
let doDaiCum = 1;
async function napCumTu() {
  if (cumTu) return cumTu;
  const { DICT } = await import('./i18n/enDict');
  const m = new Map<string, string>();
  Object.entries(DICT).forEach(([v, e]) => { const k = chuanKhoa(v); if (k.split(' ').length <= 5 && !/[{}:?!.]/.test(k)) m.set(k, e); });
  THUAT_NGU.forEach(([v, e]) => m.set(chuanKhoa(v), e)); // thuật ngữ ưu tiên
  m.forEach((_, k) => { doDaiCum = Math.max(doDaiCum, k.split(' ').length); });
  cumTu = m;
  return m;
}
async function moPhong(ds: Array<{ vi: string }>): Promise<string[]> {
  const m = await napCumTu();
  return ds.map(({ vi }) => {
    const exact = m.get(chuanKhoa(vi));
    if (exact) return exact;
    const tu = vi.split(/(\s+|[|·–—,;()/])/);
    const ra: string[] = [];
    for (let i = 0; i < tu.length;) {
      if (!tu[i] || /^(\s+|[|·–—,;()/])$/.test(tu[i])) { ra.push(tu[i]); i++; continue; }
      let khop = '';
      let buoc = 0;
      // thử cụm 1..doDaiCum từ (bỏ qua khoảng trắng giữa các từ)
      const tuThat: number[] = [];
      for (let j = i; j < tu.length && tuThat.length < doDaiCum; j++) { if (tu[j] && !/^\s+$/.test(tu[j])) { if (/^[|·–—,;()/]$/.test(tu[j])) break; tuThat.push(j); } }
      for (let n = tuThat.length; n >= 1; n--) {
        const cum = tuThat.slice(0, n).map(j => tu[j]).join(' ');
        const e = m.get(chuanKhoa(cum));
        if (e) { khop = e; buoc = tuThat[n - 1] - i + 1; break; }
      }
      if (khop) { ra.push(ra.length && /\S$/.test(ra[ra.length - 1]) ? ' ' + khop : khop); i += buoc; }
      else { ra.push(tu[i]); i++; }
    }
    const kq = ra.join('').replace(/\s{2,}/g, ' ').trim();
    // Mô phỏng chỉ nhận khi dịch trọn câu; còn chữ Việt thì giữ nguyên để Admin / CEO dịch tay ở trang rà soát
    if (VI_RE.test(kq)) return vi;
    return kq.charAt(0).toUpperCase() + kq.slice(1);
  });
}

/** Dịch một lô chuỗi; trả về null nếu không gọi được dịch vụ */
export async function goiDich(ds: Array<{ vi: string; loai: LoaiDuLieu }>): Promise<{ en: string[]; nguon: NguonBanDich } | null> {
  if (!ds.length) return { en: [], nguon: 'ai' };
  if (laBanDemo()) return { en: await moPhong(ds), nguon: 'mo_phong' };
  const en = await quaMayChu(ds);
  return en ? { en, nguon: 'ai' } : null;
}

/* ---------------- Hàng đợi dịch ngầm ---------------- */
interface MucCho { vi: string; loai: LoaiDuLieu; noi?: string }
const hangDoi = new Map<string, MucCho>();
const daGui = new Set<string>();
let hen: ReturnType<typeof setTimeout> | null = null;
let dangChay = false;
const LO = 40;

/** Đưa chuỗi vào hàng đợi dịch ngầm (bỏ qua chuỗi đã có bản dịch / đã gửi trong phiên) */
export function dichNgam(ds: MucCho[]) {
  let them = false;
  ds.forEach(d => {
    if (!canDich(d.vi)) return;
    const vi = d.vi.replace(/\s+/g, ' ').trim();
    const id = idBanDich(vi);
    if (daGui.has(id) || hangDoi.has(id) || (daNap && kho.has(chuanKhoa(vi)))) return;
    hangDoi.set(id, { ...d, vi });
    them = true;
  });
  if (them && !hen) hen = setTimeout(() => { hen = null; chayHangDoi(); }, 1500);
}

async function luuBanDich(id: string, d: MucCho, en: string, nguon: NguonBanDich) {
  const daCo = kho.get(chuanKhoa(d.vi));
  if (daCo?.nguon === 'tay') return;
  await setDoc(doc(db, 'banDich', id), {
    vi: d.vi, en: en || d.vi, nguon, trangThai: 'cho_duyet', loai: d.loai, noiPhatSinh: d.noi || '',
    taoLuc: new Date().toISOString(),
  });
}

async function chayHangDoi() {
  if (dangChay) return;
  dangChay = true;
  try {
    while (hangDoi.size) {
      const lo = [...hangDoi.entries()].slice(0, LO);
      lo.forEach(([id]) => { hangDoi.delete(id); daGui.add(id); });
      // Khi chưa nạp kho: kiểm tra từng doc để không dịch lại / không ghi đè bản sửa tay
      const canLam: Array<[string, MucCho]> = [];
      for (const [id, d] of lo) {
        if (daNap) { if (!kho.has(chuanKhoa(d.vi))) canLam.push([id, d]); continue; }
        try { const s = await getDoc(doc(db, 'banDich', id)); if (!s.exists()) canLam.push([id, d]); } catch { canLam.push([id, d]); }
      }
      if (!canLam.length) continue;
      const kq = await goiDich(canLam.map(([, d]) => ({ vi: d.vi, loai: d.loai })));
      if (!kq) { if (choPhepGoiAI) console.warn('Dịch vụ dịch chưa sẵn sàng — sẽ thử lại ở phiên sau.'); break; }
      await Promise.all(canLam.map(([id, d], i) => luuBanDich(id, d, kq.en[i], kq.nguon).catch(e => console.warn('Không lưu được bản dịch:', e?.message))));
    }
  } finally { dangChay = false; }
}

/* ---------------- Trường dữ liệu cần dịch ---------------- */
export const TRUONG_DICH: Record<string, { loai: LoaiDuLieu; truong: string[] }> = {
  materials: { loai: 'vat_tu', truong: ['name', 'category', 'phanNhom', 'tenLoai', 'quyCach', 'beMat', 'khoKichThuoc', 'unit', 'specification'] },
  projectBOQ: { loai: 'boq', truong: ['nhom', 'boMon', 'name', 'unit'] },
  projectConfigs: { loai: 'du_an', truong: ['projectName', 'name', 'diaDiem', 'location'] },
  modules: { loai: 'cau_kien', truong: ['cluster', 'type', 'category', 'material', 'materialName', 'paintName', 'accessories.name'] },
  hrEmployees: { loai: 'nhan_su', truong: ['chucVu', 'viTri', 'phongBan', 'to', 'toNhom'] },
  salesProjects: { loai: 'du_an', truong: ['tenDuAn', 'diaDiem'] },
};

function giaTri(data: any, truong: string): string[] {
  const [a, b] = truong.split('.');
  const v = data?.[a];
  if (b) return Array.isArray(v) ? v.map(x => x?.[b]).filter(canDich) : [];
  if (Array.isArray(v)) return v.filter(canDich);
  return canDich(v) ? [v] : [];
}

/** Chuỗi cần dịch của một bản ghi theo cấu hình loại dữ liệu */
export function chuoiCuaDoc(loaiDoc: keyof typeof TRUONG_DICH, data: any): MucCho[] {
  const c = TRUONG_DICH[loaiDoc];
  if (!c) return [];
  return c.truong.flatMap(t => giaTri(data, t).map(vi => ({ vi, loai: c.loai, noi: `${loaiDoc}.${t}` })));
}

/** Gọi sau khi lưu một bản ghi: dịch ngầm các trường chữ mới (không chặn thao tác lưu) */
export function dichNgamDoc(loaiDoc: keyof typeof TRUONG_DICH, data: any) {
  try { dichNgam(chuoiCuaDoc(loaiDoc, data)); } catch { /* không ảnh hưởng thao tác chính */ }
}

/* ---------------- Dịch toàn bộ dữ liệu hiện có (trang rà soát) ---------------- */
export async function quetDuLieuHienCo(): Promise<MucCho[]> {
  const gap = new Map<string, MucCho>();
  const them = (ds: MucCho[]) => ds.forEach(d => { const k = chuanKhoa(d.vi); if (!kho.has(k) && !gap.has(k)) gap.set(k, d); });
  for (const col of ['materials', 'projectBOQ', 'hrEmployees', 'salesProjects'] as const) {
    try { (await getDocs(collection(db, col))).docs.forEach(d => them(chuoiCuaDoc(col, d.data()))); } catch (e: any) { console.warn(col, e?.message); }
  }
  try {
    const cfg = await getDocs(collection(db, 'projectConfigs'));
    for (const d of cfg.docs) {
      them(chuoiCuaDoc('projectConfigs', d.data()));
      try { (await getDocs(collection(db, 'projectConfigs', d.id, 'modules'))).docs.forEach(m => them(chuoiCuaDoc('modules', m.data()))); } catch { /* bỏ qua */ }
    }
  } catch (e: any) { console.warn('projectConfigs', e?.message); }
  return [...gap.values()];
}

/** Dịch danh sách theo lô, báo tiến độ; trả về số chuỗi đã dịch, hoặc ném lỗi nếu dịch vụ không sẵn sàng */
export async function dichDanhSach(ds: MucCho[], tienDo?: (xong: number, tong: number) => void): Promise<number> {
  let xong = 0;
  for (let i = 0; i < ds.length; i += LO) {
    const lo = ds.slice(i, i + LO);
    const kq = await goiDich(lo.map(d => ({ vi: d.vi, loai: d.loai })));
    if (!kq) throw new Error('Dịch vụ dịch chưa sẵn sàng (máy chủ chưa cấu hình GEMINI_API_KEY hoặc mất kết nối).');
    await Promise.all(lo.map((d, j) => luuBanDich(idBanDich(d.vi), d, kq.en[j], kq.nguon)));
    xong += lo.length;
    tienDo?.(xong, ds.length);
  }
  return xong;
}

/** Dịch lại một chuỗi bằng AI (trang rà soát) */
export async function dichLai(b: BanDich): Promise<string> {
  const kq = await goiDich([{ vi: b.vi, loai: b.loai }]);
  if (!kq) throw new Error('Dịch vụ dịch chưa sẵn sàng.');
  return kq.en[0] || b.vi;
}
