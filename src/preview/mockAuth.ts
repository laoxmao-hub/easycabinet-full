/**
 * Giả lập firebase/auth cho chế độ preview — đăng nhập sẵn bằng tài khoản mẫu.
 */
export const PREVIEW_UID = 'preview-user';

const previewUser = {
  uid: PREVIEW_UID,
  displayName: 'Nguyễn Văn An',
  email: 'admin@easycabinet.com.vn',
  photoURL: null,
  isAnonymous: false,
  emailVerified: true,
  providerId: 'password',
  metadata: {},
  getIdToken: async () => 'preview-token',
  reload: async () => {},
};

let current: any = previewUser;
const watchers: Array<(u: any) => void> = [];

/** Tài khoản email + mật khẩu tạo trong phiên demo (chỉ nằm trong bộ nhớ) */
const taiKhoanMatKhau = new Map<string, { uid: string; pass: string; displayName: string }>();
const PHU = Symbol('authPhu');

export function getAuth(app?: any) {
  // App phụ (tạo tài khoản hộ) có phiên đăng nhập riêng, không đụng tới người đang dùng
  if (app && app.name && app.name !== '[PREVIEW]') return { [PHU]: true, currentUser: null as any };
  return {
    get currentUser() {
      return current;
    },
  };
}

export async function createUserWithEmailAndPassword(auth: any, email: string, pass: string) {
  const e = String(email || '').trim().toLowerCase();
  if (taiKhoanMatKhau.has(e)) { const err: any = new Error('email-already-in-use'); err.code = 'auth/email-already-in-use'; throw err; }
  const uid = 'u_mk_' + Math.random().toString(36).slice(2, 10);
  taiKhoanMatKhau.set(e, { uid, pass, displayName: '' });
  const user = { ...previewUser, uid, email: e, displayName: '', providerId: 'password' };
  if (auth && auth[PHU]) auth.currentUser = user;
  return { user };
}

export async function updateProfile(user: any, p: { displayName?: string }) {
  const tk = taiKhoanMatKhau.get(String(user?.email || '').toLowerCase());
  if (tk && p.displayName) tk.displayName = p.displayName;
}

export async function signInWithEmailAndPassword(_auth: any, email: string, pass: string) {
  const e = String(email || '').trim().toLowerCase();
  const tk = taiKhoanMatKhau.get(e);
  if (e === previewUser.email) { current = previewUser; emit(); return { user: previewUser }; }
  if (!tk || tk.pass !== pass) { const err: any = new Error('invalid-credential'); err.code = 'auth/invalid-credential'; throw err; }
  current = { ...previewUser, uid: tk.uid, email: e, displayName: tk.displayName };
  emit();
  return { user: current };
}

export async function sendPasswordResetEmail() {}

export function onAuthStateChanged(_auth: any, cb: any) {
  watchers.push(cb);
  setTimeout(() => cb(current), 0);
  return () => {
    const i = watchers.indexOf(cb);
    if (i >= 0) watchers.splice(i, 1);
  };
}

function emit() {
  watchers.forEach((w) => w(current));
}

export async function signInWithPopup() {
  current = previewUser;
  emit();
  return { user: previewUser };
}

export const signInWithRedirect = signInWithPopup;

export async function getRedirectResult() {
  return null;
}

export async function signInAnonymously() {
  current = { ...previewUser, uid: 'preview-guest', isAnonymous: true, displayName: null, email: null };
  emit();
  return { user: current };
}

export async function signOut(auth?: any) {
  if (auth && auth[PHU]) { auth.currentUser = null; return; }
  current = null;
  emit();
}

export class GoogleAuthProvider {
  setCustomParameters() {}
  static credentialFromResult() {
    return null;
  }
}

export type User = typeof previewUser;

/** Đổi mật khẩu trong phiên demo: xác thực lại luôn thành công, đổi mật khẩu chỉ ghi vào bộ nhớ */
export class EmailAuthProvider {
  static credential(email: string, password: string) {
    return { providerId: 'password', email, password };
  }
}

export async function reauthenticateWithCredential(user: any, _cred: any) {
  return { user };
}

export async function updatePassword(user: any, newPass: string) {
  const tk = taiKhoanMatKhau.get(String(user?.email || '').toLowerCase());
  if (tk) tk.pass = newPass;
}
