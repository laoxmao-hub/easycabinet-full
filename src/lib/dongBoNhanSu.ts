/**
 * ĐỒNG BỘ TÀI KHOẢN APP (users) ↔ HỒ SƠ NHÂN VIÊN (hrEmployees)
 *
 * Liên kết: hrEmployees.uid = users.uid, và users.nhanVienId = hrEmployees.id.
 * Hồ sơ nhân sự là gốc của thông tin con người: họ tên, chức vụ, phòng ban, SĐT, mã NV.
 * Lưu hồ sơ → ghi sang tài khoản; sửa họ tên / chức danh ở Quản lý người dùng → ghi ngược về hồ sơ.
 * Quản lý trực tiếp (users.quanLyBoi, dùng cho mọi luồng duyệt) sửa được ở cả hai màn.
 * Nhân viên nghỉ việc → thu hồi quyền tài khoản (về "chờ phân quyền").
 */
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { MA_VAI_TRO_MOI, laVaiTroQuanLy, maViTriHienHanh, moRongVaiTro, timVaiTro, vaiTroMoiCua, viTriTheoChucVu } from './vaiTro';
import { db } from './firebase';
import type { NhanVien } from './hcns';

export interface TaiKhoanTom {
  uid: string; ten: string; email: string; roles: string[]; quanLyBoi: string; nhanVienId: string; chucDanh: string;
}

const boDau = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/** Tài khoản khớp với hồ sơ: trùng email; không có email thì trùng họ tên và chỉ một người trùng */
export function timTaiKhoanKhop(nv: Pick<NhanVien, 'email' | 'hoTen'>, dsTK: TaiKhoanTom[], daGan: Set<string>): TaiKhoanTom | null {
  const conTrong = dsTK.filter(t => !daGan.has(t.uid));
  const email = (nv.email || '').trim().toLowerCase();
  if (email) {
    const t = conTrong.find(x => x.email.toLowerCase() === email);
    if (t) return t;
  }
  const ten = boDau(nv.hoTen);
  if (!ten) return null;
  const trung = conTrong.filter(x => boDau(x.ten) === ten);
  return trung.length === 1 ? trung[0] : null;
}

/**
 * Ghi thông tin hồ sơ sang tài khoản đã liên kết; gỡ liên kết ở tài khoản cũ nếu đổi tài khoản.
 * Vị trí hệ thống của hồ sơ (nv.viTri) đi theo tài khoản: thêm mã vị trí mới vào roles,
 * bỏ mã vị trí cũ (viTriCu) — để quyền theo vị trí ở "Sửa vị trí" tới đúng nhân sự.
 */
export async function dongBoTaiKhoanTuHoSo(nv: NhanVien, uidCu?: string, quanLyBoi?: string, viTriCu?: string) {
  if (uidCu && uidCu !== nv.uid) {
    await updateDoc(doc(db, 'users', uidCu), { nhanVienId: '', maNV: '' }).catch(() => {});
  }
  if (!nv.uid) return;
  const email = (nv.email || '').trim().toLowerCase();
  await updateDoc(doc(db, 'users', nv.uid), {
    ten_that: nv.hoTen, displayName: nv.hoTen, chuc_danh: nv.chucVu || '', phongBan: nv.phongBan || '',
    sdt: nv.sdt || '', maNV: nv.maNV, nhanVienId: nv.id,
    // Email tài khoản đi theo hồ sơ: sửa email ở Hồ sơ nhân viên thì Nhân sự cập nhật theo
    ...(email ? { email } : {}),
    ...(quanLyBoi !== undefined ? { quanLyBoi } : {}),
  });
  if (!nv.viTri) return;
  try {
    const snap = await getDoc(doc(db, 'users', nv.uid));
    if (!snap.exists()) return;
    const u: any = snap.data();
    const r: string[] = Array.isArray(u.roles) && u.roles.length ? u.roles : u.role ? [u.role] : [];
    let viTris: string[] = Array.isArray(u.viTriChon) && u.viTriChon.length ? [...u.viTriChon] : vaiTroMoiCua(r);
    if (viTriCu && viTriCu !== nv.viTri) viTris = viTris.filter(x => x !== viTriCu);
    if (!viTris.includes(nv.viTri)) viTris.push(nv.viTri);
    if (viTris.length === (u.viTriChon || []).length && viTris.every(x => (u.viTriChon || []).includes(x))) return;
    // Giữ nguyên vai trò cũ (admin, mod_x1, member…) và các vị trí khác; chỉ đổi mã vị trí
    const cu: string[] = r.filter(x => !MA_VAI_TRO_MOI.has(x) || x === 'admin');
    const moi = moRongVaiTro(viTris);
    const roles = Array.from(new Set([...cu, ...moi.roles]));
    const role = ['admin', 'mod_x1', 'mod_x2', 'mod_qc', 'member'].find(x => roles.includes(x)) || 'member';
    if (roles.length === r.length && roles.every(x => r.includes(x)) && role === u.role) return;
    await updateDoc(doc(db, 'users', nv.uid), { role, roles, viTriChon: viTris });
  } catch (e) {
    console.warn('Không đồng bộ được vị trí sang tài khoản:', e);
  }
}

/** Nghỉ việc: thu hồi vai trò và quyền chia sẻ, giữ tài khoản để tra lịch sử */
export async function thuHoiQuyenNghiViec(uid: string) {
  await updateDoc(doc(db, 'users', uid), { role: 'pending', roles: ['pending'], viTriChon: [], quyenThem: [], nghiViec: true });
}

/** Sửa họ tên / chức danh ở Quản lý người dùng → ghi về hồ sơ nhân viên */
export async function dongBoHoSoTuTaiKhoan(nvId: string, hoTen: string, chucVu: string) {
  await updateDoc(doc(db, 'hrEmployees', nvId), { hoTen, chucVu });
}

/**
 * Chuyển từ Hồ sơ nhân viên sang Hệ thống → Nhân sự để tạo tài khoản cho một hồ sơ:
 * màn Hồ sơ đặt id, màn Nhân sự đọc một lần rồi mở sẵn form "Thêm người dùng" cho hồ sơ đó.
 */
let hoSoChoTaoTK: string | null = null;
export const datHoSoChoTaoTK = (id: string) => { hoSoChoTaoTK = id; };
export const layHoSoChoTaoTK = () => { const x = hoSoChoTaoTK; hoSoChoTaoTK = null; return x; };

/** Hồ sơ còn làm việc, chưa có tài khoản — nguồn để tạo người dùng mới */
export const hoSoChuaCoTK = (ds: NhanVien[]) => ds.filter(n => !n.uid && n.trangThai !== 'nghi_viec');

/** Liên kết hồ sơ với một tài khoản và đẩy thông tin hồ sơ sang tài khoản */
export async function lienKetHoSo(nv: NhanVien, uid: string, dsNV: NhanVien[] = []) {
  await updateDoc(doc(db, 'hrEmployees', nv.id), { uid });
  // Quản lý trực tiếp lấy từ hồ sơ; người này là quản lý của ai thì cập nhật luôn cấp dưới
  const ql = uidQuanLyCua(nv, dsNV);
  await dongBoTaiKhoanTuHoSo({ ...nv, uid }, undefined, ql || undefined);
  await capNhatCapDuoi(nv, uid, dsNV);
}


/* ── Quản lý trực tiếp theo hồ sơ nhân viên ──
 * Gán ở hồ sơ (hrEmployees.quanLyNvId = hồ sơ của người quản lý), không cần tài khoản app.
 * Tài khoản nhân viên lấy users.quanLyBoi = tài khoản của hồ sơ quản lý; người quản lý có tài khoản sau
 * thì các nhân viên cấp dưới đã có tài khoản được cập nhật theo.
 */
const CHUC_VU_QUAN_LY = /(giam doc|ceo|tong giam|truong|quan ly|quan doc|thu kho|pho giam)/;
const CHUC_VU_BGD = /(giam doc|ceo|tong giam|pho giam)/;

/** Hồ sơ làm được quản lý trực tiếp: tài khoản mang vai trò quản lý, hoặc chức vụ là giám đốc / trưởng / quản lý */
/** Vị trí của hồ sơ: trường viTri, hồ sơ cũ thì đối chiếu từ chữ chức vụ */
export const viTriCua = (nv: Pick<NhanVien, 'viTri' | 'chucVu'>) => maViTriHienHanh(nv.viTri || viTriTheoChucVu(nv.chucVu));

export function laHoSoQuanLy(nv: NhanVien, dsTK: TaiKhoanTom[]) {
  const vt = viTriCua(nv);
  if (vt) return laVaiTroQuanLy(vt);
  const tk = nv.uid ? dsTK.find(t => t.uid === nv.uid) : undefined;
  if (tk && tk.roles.some(laVaiTroQuanLy)) return true;
  return CHUC_VU_QUAN_LY.test(boDau(nv.chucVu || ''));
}

/** Danh sách chọn quản lý cho một hồ sơ: cùng phòng ban → CEO / ban giám đốc → trưởng bộ phận khác */
export function nhomQuanLyHoSo(nv: Pick<NhanVien, 'id' | 'phongBan' | 'viTri' | 'chucVu'>, dsNV: NhanVien[], dsTK: TaiKhoanTom[]) {
  const ung = dsNV.filter(x => x.id !== nv.id && x.trangThai !== 'nghi_viec' && laHoSoQuanLy(x, dsTK));
  const laBGD = (x: NhanVien) => {
    const vt = viTriCua(x);
    if (vt) return timVaiTro(vt)?.cap === 'dieu_hanh';
    const tk = x.uid ? dsTK.find(t => t.uid === x.uid) : undefined;
    return (tk && tk.roles.some(m => laVaiTroQuanLy(m) && timVaiTro(m)?.cap === 'dieu_hanh')) || CHUC_VU_BGD.test(boDau(x.chucVu || ''));
  };
  // Trưởng bộ phận phụ trách: đúng vai trò quản lý của vị trí (VD NV kỹ thuật → Trưởng kỹ thuật), hoặc cùng phòng ban
  const thuoc = timVaiTro(viTriCua(nv))?.thuoc;
  const cungPB = ung.filter(x => !laBGD(x) && ((thuoc && viTriCua(x) === thuoc) || (nv.phongBan && x.phongBan === nv.phongBan)));
  const bgd = ung.filter(laBGD);
  const khac = ung.filter(x => !laBGD(x) && !cungPB.includes(x));
  return [
    { ten: 'Trưởng bộ phận phụ trách', ds: cungPB },
    { ten: 'CEO / Ban giám đốc', ds: bgd },
    { ten: 'Trưởng bộ phận khác', ds: khac },
  ].filter(n => n.ds.length > 0);
}

/** Tài khoản của người quản lý trực tiếp ghi trong hồ sơ ('' nếu chưa gán hoặc quản lý chưa có tài khoản) */
export const uidQuanLyCua = (nv: Pick<NhanVien, 'quanLyNvId'> | undefined, dsNV: NhanVien[]) =>
  (nv?.quanLyNvId ? dsNV.find(x => x.id === nv.quanLyNvId)?.uid : '') || '';

/** Hồ sơ quản lý vừa có tài khoản: gán quanLyBoi cho các nhân viên cấp dưới đã có tài khoản */
export async function capNhatCapDuoi(quanLy: Pick<NhanVien, 'id'>, uid: string, dsNV: NhanVien[]) {
  if (!uid) return;
  for (const x of dsNV.filter(n => n.quanLyNvId === quanLy.id && n.uid && n.uid !== uid)) {
    await updateDoc(doc(db, 'users', x.uid!), { quanLyBoi: uid }).catch(() => {});
  }
}
