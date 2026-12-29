/**
 * Tìm file 3D (.glb) chứa cấu kiện.
 *
 * Dự án có thể có nhiều file GLB (glbUrl + glbUrls). Khi mở một cấu kiện,
 * ta đọc danh sách tên object trong từng file rồi chọn file có tên khớp với
 * mã / tên cấu kiện. Không khớp file nào thì dùng file đầu tiên.
 */

import { normalizeGlbUrl } from './glbUrl';

/** Danh sách tên object node/mesh trong một file GLB (đã chuẩn hoá chữ thường) */
const cacheTen = new Map<string, Promise<string[]>>();

const chuanHoa = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();

async function docTenTrongGlb(link: string): Promise<string[]> {
  const url = normalizeGlbUrl(link);
  try {
    // Bước 1: 20 byte đầu để biết độ dài chunk JSON
    const headRes = await fetch(url, { headers: { Range: 'bytes=0-19' } });
    if (!headRes.ok && headRes.status !== 206) return [];
    const head = await headRes.arrayBuffer();
    if (head.byteLength < 20) return [];
    const headDv = new DataView(head);
    // Magic 'glTF' = 0x46546C67
    if (headDv.getUint32(0, true) !== 0x46546c67) return [];
    const jsonLen = headDv.getUint32(12, true);
    if (!jsonLen) return [];

    // Bước 2: tải đúng đoạn chứa chunk JSON (header 12 + chunk header 8 + data)
    let buf = head;
    if (headRes.status === 206) {
      const res = await fetch(url, { headers: { Range: `bytes=0-${19 + jsonLen}` } });
      if (!res.ok && res.status !== 206) return [];
      buf = await res.arrayBuffer();
    }

    const dv = new DataView(buf);
    let offset = 12;
    while (offset + 8 <= buf.byteLength) {
      const len = dv.getUint32(offset, true);
      const type = dv.getUint32(offset + 4, true);
      offset += 8;
      if (offset + len > buf.byteLength) break;
      if (type === 0x4e4f534a) {
        // Chunk JSON
        const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, offset, len)));
        const ten: string[] = [];
        (json.nodes || []).forEach((n: any) => n?.name && ten.push(chuanHoa(String(n.name))));
        (json.meshes || []).forEach((m: any) => m?.name && ten.push(chuanHoa(String(m.name))));
        return ten;
      }
      offset += len;
    }
    return [];
  } catch {
    return [];
  }
}

function layTen(url: string): Promise<string[]> {
  if (!cacheTen.has(url)) cacheTen.set(url, docTenTrongGlb(url));
  return cacheTen.get(url)!;
}

/** Danh sách link 3D của dự án (bỏ trùng, bỏ rỗng) */
export function dsFile3D(nguon: { glbUrl?: string; glbUrls?: string[] } | null | undefined): string[] {
  if (!nguon) return [];
  const ds = [nguon.glbUrl || '', ...(Array.isArray(nguon.glbUrls) ? nguon.glbUrls : [])]
    .map((u) => String(u || '').trim())
    .filter(Boolean);
  return Array.from(new Set(ds));
}

const boDau = (s: string) => chuanHoa(s).replace(/[^a-z0-9]/g, '');

/**
 * Khoá cấu kiện giống cách ThreeModelViewer so tên mesh:
 * lấy đoạn cuối sau "_", bỏ phần đuôi ".T4"…
 * Ví dụ "CRM026_TUTV.T4" → "tutv".
 */
export function khoaCauKien(ten: string): string {
  const s = String(ten || '').trim();
  if (!s) return '';
  const phan = s.split('_');
  const cuoi = phan[phan.length - 1] || s;
  return boDau(cuoi.replace(/\.[^.]*$/, ''));
}

/**
 * Khoá dò object trong GLB, tách tên cấu kiện giống ModuleThreeViewer:
 * Bỏ phần mã dự án trước "_", tách đoạn cuối theo dấu chấm.
 * "CRM026_WC3.T1"            → "wc3t1", "wc3"
 * "NBT026_Cánh phải_FB19.T1"  → "canhphaifb19t1", "fb19t1"
 * "CRM026_Filler_BLV3"        → "fillerblv3", "blv3"
 * Tên mesh thật trong GLB thường có thêm nhóm: "_G-CRM026_Cánh trái_WC3.T1 (Loose Mesh)".
 */
export function khoaSoKhopGlb(ten: string): string[] {
  const s = String(ten || '').trim();
  if (!s) return [];
  const ds: string[] = [boDau(s)];

  const dauGach = s.indexOf('_');
  const phanSau = dauGach !== -1 ? s.slice(dauGach + 1) : s;
  const doan = phanSau.split('_');
  const cuoi = doan[doan.length - 1] || '';
  const cham = cuoi.lastIndexOf('.');

  if (cham !== -1) {
    const truoc = cuoi.slice(0, cham);
    const sau = cuoi.slice(cham + 1);
    if (doan.length > 1) {
      ds.push(boDau(doan.slice(0, -1).join('_') + '_' + truoc + sau));
      ds.push(boDau(truoc + sau));
    } else {
      ds.push(boDau(truoc + sau));
      ds.push(boDau(truoc));
    }
  } else {
    ds.push(boDau(phanSau));
    ds.push(boDau(cuoi));
  }

  return Array.from(new Set(ds.filter((k) => k.length >= 3)));
}

/** Số cấu kiện tìm thấy trong danh sách tên object (tên đã bỏ dấu, giữ dấu phân cách) */
function demKhop(tenObject: string[], tenCanTim: string[]): number {
  const boTen = tenObject.map(boDau);
  return tenCanTim.reduce((n, t, i) => {
    const khoa = khoaSoKhopGlb(t);
    if (!khoa.length) return n;
    // Khoá dài (đầy đủ hơn) là tín hiệu mạnh hơn khoá ngắn
    const dai = khoa.reduce((max, k) => (boTen.some((o) => o.includes(k)) ? Math.max(max, k.length) : max), 0);
    if (!dai) return n;
    // Tên đầu tiên là mã cấu kiện: tín hiệu mạnh nhất
    return n + (i === 0 ? 3 : 1) + Math.min(3, Math.floor(dai / 5));
  }, 0);
}

/** Tập tên dùng để dò file 3D cho một cấu kiện (mã, tên object, tên hiển thị, cụm) */
export function tenTimCauKien(e: any): string[] {
  if (!e) return [];
  const ds = [
    e.moduleCode,
    e.objectName,
    e.objectClusterName,
    e.moduleName,
    e.displayName,
    e.name,
    e.cluster,
  ];
  return Array.from(
    new Set(ds.map((x) => String(x || '').trim()).filter(Boolean)),
  ) as string[];
}

/**
 * Chọn file 3D để hiển thị cho cấu kiện.
 * @param urls danh sách link 3D của dự án
 * @param tenCanTim mã cấu kiện và các tên hiển thị / tên object
 */
export interface KetQuaTimFile3D {
  /** File chứa cấu kiện. null = đã đọc được tên object nhưng không file nào khớp. */
  url: string | null;
  /** Tổng số file 3D của dự án */
  soFile: number;
  /** Đã đọc được danh sách object trong ít nhất một file (kiểm tra được thật) */
  daKiemTra: boolean;
}

/**
 * Tìm file 3D chứa cấu kiện và báo rõ khi không file nào khớp.
 * Khác `chonFile3DChuaCauKien`: không khớp thì trả `url: null` (không rơi về file đầu).
 * Không đọc được tên object (CORS, định dạng lạ) thì vẫn trả file đầu — viewer tự báo tiếp.
 */
export async function timFile3DChuaCauKien(
  urls: string[],
  tenCanTim: string[],
): Promise<KetQuaTimFile3D> {
  const ds = urls.filter(Boolean);
  if (!ds.length) return { url: null, soFile: 0, daKiemTra: false };

  const dich = Array.from(new Set(tenCanTim.map((s) => chuanHoa(String(s || ''))).filter((s) => s.length >= 3)));

  let chon = ds[0];
  let diemCaoNhat = 0;
  let daKiemTra = false;
  for (const url of ds.slice(0, 8)) {
    const tenObject = await layTen(url);
    if (!tenObject.length) continue;
    daKiemTra = true;
    const diem = demKhop(tenObject, dich);
    if (diem > diemCaoNhat) {
      diemCaoNhat = diem;
      chon = url;
    }
  }

  if (diemCaoNhat > 0) return { url: chon, soFile: ds.length, daKiemTra };
  if (!daKiemTra) return { url: ds[0], soFile: ds.length, daKiemTra };
  return { url: null, soFile: ds.length, daKiemTra };
}

export async function chonFile3DChuaCauKien(
  urls: string[],
  tenCanTim: string[],
): Promise<string> {
  const ds = urls.filter(Boolean);
  if (ds.length <= 1) return ds[0] || '';

  const dich = Array.from(new Set(tenCanTim.map((s) => chuanHoa(String(s || ''))).filter((s) => s.length >= 3)));

  // Chọn file khớp nhiều cấu kiện nhất (hoà thì lấy file đứng trước)
  let chon = ds[0];
  let diemCaoNhat = 0;
  for (const url of ds.slice(0, 8)) {
    const tenObject = await layTen(url);
    if (!tenObject.length) continue;
    const diem = demKhop(tenObject, dich);
    if (diem > diemCaoNhat) {
      diemCaoNhat = diem;
      chon = url;
    }
  }
  return chon;
}
