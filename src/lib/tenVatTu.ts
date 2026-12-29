/**
 * Rút gọn tên / bề mặt vật tư: bỏ chữ "phủ" (VD "MDF 18mm – phủ Melamine 1 mặt" → "MDF 18mm – Melamine 1 mặt";
 * "Phủ phim phenolic" → "Phim phenolic"; "để mộc, không phủ" / "Mạ kẽm / không phủ" → "để mộc" / "Mạ kẽm").
 * Tên nhóm / phân nhóm (VD "Foil & tấm phủ bề mặt") giữ nguyên — chỉ áp dụng cho tên vật tư và bề mặt.
 */
export function boChuPhu(ten: string): string {
  const goc = String(ten ?? '');
  if (!/phủ/i.test(goc)) return goc;
  let s = goc.replace(/\s*[,–\-/]\s*không phủ(?=$|[\s,.;)])/gi, '');
  // Lặp vì có tên lặp chữ ("– phủ Phủ phim phenolic")
  for (let i = 0; i < 3 && /(^|[\s–\-(])phủ\s+/i.test(s); i++) s = s.replace(/(^|[\s–\-(])phủ\s+/gi, '$1');
  s = s.replace(/\s{2,}/g, ' ').trim();
  if (/^phủ/i.test(goc) && s) s = s.charAt(0).toUpperCase() + s.slice(1);
  return s;
}

/** Vật tư cần rút gọn: trả về các trường đổi (name, beMat) hoặc null */
export function rutGonVatTu(m: { name?: string; beMat?: string }): { name?: string; beMat?: string } | null {
  const doi: { name?: string; beMat?: string } = {};
  const ten = boChuPhu(m.name || '');
  if (m.name && ten !== m.name) doi.name = ten;
  const bm = boChuPhu(m.beMat || '');
  if (m.beMat && bm !== m.beMat) doi.beMat = bm;
  return Object.keys(doi).length ? doi : null;
}

/* ------------------------------------------------------------------ *
 * TÊN VẬT TƯ TRA THEO MÃ (port từ 1116)
 *
 * Bản ghi chỉ giữ MÃ; tên hiển thị tra từ danh mục đã nạp, để sửa tên một
 * lần là mọi màn hình đổi theo. `fallback` chỉ dùng khi danh mục chưa có mã
 * (vật tư tùy chỉnh / đã xoá khỏi danh mục).
 * ------------------------------------------------------------------ */

interface BanGhiDanhMucTen {
  code?: string;
  materialCode?: string;
  name?: string;
  materialName?: string;
  maMoi?: string;
  maCu?: string;
}

let tenTheoMa = new Map<string, string>();

const chuanMaTen = (v?: string | null) => String(v || "").trim().toUpperCase();

/** Nạp lại toàn bộ danh mục tên vật tư. `ds` phải xếp theo độ ưu tiên (cao trước). */
export function datDanhMucTenVatTu(ds: BanGhiDanhMucTen[]) {
  const moi = new Map<string, string>();
  for (const m of ds) {
    const tenVt = String(m.name || m.materialName || "").trim();
    if (!tenVt) continue;
    const maCu = Array.isArray(m.maCu) ? m.maCu : String(m.maCu || '').split(/[,;\n]+/);
    for (const ma of [m.code, m.materialCode, m.maMoi, ...maCu]) {
      const khoa = chuanMaTen(ma);
      if (khoa && !moi.has(khoa)) moi.set(khoa, tenVt);
    }
  }
  tenTheoMa = moi;
}

/** Tên vật tư theo mã; `fallback` là tên đã lưu trên bản ghi cũ. */
export function tenVatTu(code?: string | null, fallback?: string | null): string {
  const ma = chuanMaTen(code);
  const duPhong = String(fallback || "").trim();
  if (!ma) return duPhong;
  return tenTheoMa.get(ma) || duPhong;
}

/** Chỉ tra danh mục, không dùng tên lưu trên bản ghi. */
export function tenVatTuTrongDanhMuc(code?: string | null): string {
  return tenTheoMa.get(chuanMaTen(code)) || "";
}

/**
 * Tên hiển thị của MỘT dòng sổ kho (nhập / xuất / kiểm kê): tra danh mục theo mã gốc
 * rồi đến mã trên chứng từ; không tra được thì dùng tên đã lưu trên chứng từ.
 * Nhờ vậy sổ kho hiện tên chuẩn (có "|") chứ không phải tên cũ.
 */
export function tenDongSoKho(tx?: { materialCode?: string; materialCodeGoc?: string; materialName?: string } | null): string {
  const theoMaGoc = tenVatTuTrongDanhMuc(tx?.materialCodeGoc);
  if (theoMaGoc) return tenVatTuCoPipe({ name: theoMaGoc });
  const theoMa = tenVatTuTrongDanhMuc(tx?.materialCode);
  return tenVatTuCoPipe({ name: theoMa || tx?.materialName });
}

/**
 * Tên vật tư theo form chuẩn của danh mục: "Tên | Quy cách | Bề mặt".
 * Tên cũ chưa có "|" thì ghép thêm quy cách / bề mặt để mọi màn hiển thị giống nhau.
 */
export function tenVatTuCoPipe(m?: { name?: string; quyCach?: string; beMat?: string } | null): string {
  // Gộp khoảng trắng thừa / xuống dòng về một dấu cách — đúng như trình duyệt hiển thị trên app
  // để tên ở bảng và file Excel xuất ra luôn giống nhau.
  const gon = (s: any) => String(s || '').replace(/\s+/g, ' ').trim();
  const ten = gon(m?.name);
  if (!ten || ten.includes('|')) return ten;
  const phan = [gon(m?.quyCach), gon(m?.beMat)].filter(p => p && !ten.includes(p));
  if (phan.length) return `${ten} | ${phan.join(' | ')}`;
  return tachTenCuThanhPipe(ten);
}

/**
 * Tên cũ chưa có "|" (VD "VCN MDF 18mm – phủ Melamine 1 mặt (màu 0742)") → tách thành
 * "VCN MDF 18mm | phủ Melamine 1 mặt | Màu 0742" để cùng form với danh mục chuẩn.
 * Chỉ đổi cách hiển thị, không ghi lại tên trong dữ liệu.
 */
function tachTenCuThanhPipe(ten: string): string {
  let conLai = ten;
  const duoi: string[] = [];
  // Phần trong ngoặc ở cuối tên → một vế riêng
  const ngoac = /\s*\(([^()]+)\)\s*$/.exec(conLai);
  if (ngoac && ngoac.index > 0) {
    duoi.unshift(chuanHoaVe(ngoac[1]));
    conLai = conLai.slice(0, ngoac.index).trim();
  }
  const ve = conLai.split(/\s*[–—-]\s*/).map(s => s.trim()).filter(Boolean);
  const tatCa = [...ve, ...duoi].filter(Boolean);
  return tatCa.length > 1 ? tatCa.map(chuanHoaVe).join(' | ') : ten;
}

/** Viết hoa chữ đầu và chuẩn hoá "màu xxx" → "Màu xxx" */
function chuanHoaVe(v: string): string {
  const s = String(v || '').trim().replace(/^màu\b/i, 'Màu').replace(/^phủ\s+/i, 'Phủ ');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Bỏ chữ "phủ" cho gọn — bản có tên cũ của 1116. */
export function rutGonChuPhu(v?: string | null): string {
  return boChuPhu(String(v ?? ""));
}
