/**
 * TẠO TÀI KHOẢN ĐĂNG NHẬP BẰNG EMAIL + MẬT KHẨU (cho admin / trưởng bộ phận tạo hộ nhân viên)
 *
 * Firebase Auth trên trình duyệt tạo tài khoản xong là đăng nhập luôn vào tài khoản đó. Để người tạo
 * không bị đăng xuất, tài khoản mới được tạo trên một bản Firebase App phụ (tên riêng), ghi hồ sơ
 * users/{uid} ở trạng thái "chờ phân quyền" bằng chính tài khoản mới (đúng rule: chủ tài khoản tự tạo),
 * rồi đăng xuất và huỷ App phụ. Vai trò, quản lý trực tiếp, liên kết hồ sơ do người tạo ghi tiếp.
 */
import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, signOut, updateProfile } from 'firebase/auth';
import { doc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import firebaseConfig from '@/firebase-applet-config.json';

export const DO_DAI_MAT_KHAU = 8;

/** Mật khẩu tối thiểu 8 ký tự, có chữ và số */
export function kiemTraMatKhau(mk: string): string {
  if ((mk || '').length < DO_DAI_MAT_KHAU) return `Mật khẩu tối thiểu ${DO_DAI_MAT_KHAU} ký tự.`;
  if (!/[a-zA-Z]/.test(mk) || !/\d/.test(mk)) return 'Mật khẩu phải có cả chữ và số.';
  return '';
}

/** Sinh mật khẩu ngẫu nhiên dễ đọc (bỏ ký tự dễ nhầm O/0, l/1) */
export function sinhMatKhau(doDai = 10): string {
  const chu = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
  const so = '23456789';
  const tatCa = chu + so;
  const ngauNhien = (n: number) => {
    const a = new Uint32Array(1);
    (globalThis.crypto || (window as any).crypto).getRandomValues(a);
    return a[0] % n;
  };
  const ra = [chu[ngauNhien(chu.length)], so[ngauNhien(so.length)]];
  while (ra.length < doDai) ra.push(tatCa[ngauNhien(tatCa.length)]);
  for (let i = ra.length - 1; i > 0; i--) { const j = ngauNhien(i + 1); [ra[i], ra[j]] = [ra[j], ra[i]]; }
  return ra.join('');
}

const LOI: Record<string, string> = {
  'auth/email-already-in-use': 'Email này đã có tài khoản đăng nhập. Người đó đăng nhập bằng mật khẩu cũ hoặc Google, hoặc dùng "Quên mật khẩu".',
  'auth/invalid-email': 'Email không hợp lệ.',
  'auth/weak-password': 'Mật khẩu quá yếu.',
  'auth/operation-not-allowed': 'Firebase chưa bật đăng nhập Email/Mật khẩu. Vào Firebase Console → Authentication → Sign-in method → bật Email/Password.',
  'auth/network-request-failed': 'Mất kết nối mạng. Thử lại.',
};

/** Tạo tài khoản email + mật khẩu, trả về uid. Hồ sơ users/{uid} được tạo ở trạng thái chờ phân quyền. */
export async function taoTaiKhoanMatKhau(email: string, matKhau: string, ten: string, chucDanh: string): Promise<string> {
  const appPhu = initializeApp(firebaseConfig as any, `tao-tai-khoan-${Date.now()}`);
  try {
    const authPhu = getAuth(appPhu);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(authPhu, email, matKhau);
    } catch (err: any) {
      const loi: any = new Error(LOI[err?.code] || err?.message || 'Không tạo được tài khoản.');
      loi.code = err?.code; // để nơi gọi xử lý riêng email đã có tài khoản đăng nhập cũ
      throw loi;
    }
    const uid = cred.user.uid;
    try { await updateProfile(cred.user, { displayName: ten }); } catch { /* không bắt buộc */ }
    const dbId = (firebaseConfig as any).firestoreDatabaseId;
    const dbPhu = dbId && dbId !== '(default)' ? getFirestore(appPhu, dbId) : getFirestore(appPhu);
    await setDoc(doc(dbPhu, 'users', uid), {
      uid, email, displayName: ten || email, photoURL: '', ten_that: ten || '', chuc_danh: chucDanh || 'Nhân viên',
      role: 'pending', roles: ['pending'], createdAt: serverTimestamp(),
    });
    await signOut(authPhu).catch(() => {});
    return uid;
  } finally {
    await deleteApp(appPhu).catch(() => {});
  }
}
