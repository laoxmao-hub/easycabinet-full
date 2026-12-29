import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, User } from 'firebase/auth';
import { doc, onSnapshot, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import { maViTriHienHanh, moRongVaiTro } from './vaiTro';
import { laEmailAdmin } from './adminEmail';

interface AuthContextType {
  user: User | null;
  role: string | null;
  roles: string[];
  userProfile: any | null;
  loading: boolean;
  isGuest: boolean;
  guestProjectCodes: string[];
  /** Mã dự án hiển thị trong danh sách dự án — đúng bằng các dự án bộ đếm đang đếm */
  guestProjectListCodes: string[];
  guestProjectCount: number;
  customerLoginError: string;
  onAnonymousReady: () => void;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  hasRole: (r: string) => boolean;
  /** Vai trò thật của tài khoản, không bị ảnh hưởng khi đang xem thử */
  rolesThat: string[];
  /** Admin/CEO xem thử giao diện theo vai trò khác — chỉ đổi phía giao diện */
  xemThu: string[] | null;
  batXemThu: (vaiTro: string[]) => void;
  thoatXemThu: () => void;
  /** Bản demo: admin xem như một người dùng cụ thể (đổi cả uid) để thử luồng duyệt theo người */
  xemNhu: { uid: string; ten: string } | null;
  batXemNhu: (profile: any) => void;
  coXemNhu: boolean;
}

/** Chỉ bật ở bản demo — bản chạy thật không có chức năng nhập vai người khác */
export const LA_BAN_DEMO = (import.meta as any).env?.VITE_BAN_DEMO === '1';

/**
 * Đọc mã dự án của một tài khoản khách.
 * codes: mã dùng cho phạm vi xem (đóng gói, lên hàng) — gồm mã gốc và mã con.
 * soDuAn: bộ đếm giữ nguyên như bản cũ — đếm mã con của tài khoản.
 * maBoDem: các mã mà bộ đếm đếm, dùng cho danh sách dự án để danh sách khớp bộ đếm.
 */
function docMaKhach(customerData: any) {
  const duyNhat = (arr: any[]) => Array.from(new Set(
    arr.map((c) => String(c || '').trim()).filter(Boolean)
  ));
  if (customerData?.projects && Array.isArray(customerData.projects)) {
    const ds = customerData.projects as any[];
    return {
      codes: duyNhat(ds.flatMap((p) => [p.code, ...(p.subCodes || [])])),
      soDuAn: ds.reduce((s, p) => s + ((p.subCodes?.length) || 0), 0),
      maBoDem: duyNhat(ds.flatMap((p) => p.subCodes || [])),
    };
  }
  const codes = duyNhat(customerData?.projectCodes || []);
  return { codes, soDuAn: codes.length, maBoDem: codes };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [userProfile, setUserProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [isGuest, setIsGuest] = useState(false);
  const [guestProjectCodes, setGuestProjectCodes] = useState<string[]>([]);
  const [guestProjectListCodes, setGuestProjectListCodes] = useState<string[]>([]);
  const [guestProjectCount, setGuestProjectCount] = useState(0);
  const [customerLoginError, setCustomerLoginError] = useState('');
  const anonymousReadyRef = React.useRef<(() => void) | null>(null);

  const [xemThu, setXemThu] = useState<string[] | null>(null);
  const [xemNhuProfile, setXemNhuProfile] = useState<any | null>(null);

  // Khi xem thử: thay vai trò và bỏ quyền được chia sẻ để thấy đúng như người đó.
  // Rules của Firestore vẫn áp theo tài khoản thật, nên đây chỉ là xem giao diện.
  const coXemNhu = LA_BAN_DEMO && roles.includes('admin');
  const xn = coXemNhu ? xemNhuProfile : null;
  // Đổi mã vị trí đã gộp (VD Nhân viên kho → Thủ kho) để tài khoản cũ vẫn đúng quyền
  const rolesHieuLuc = (xn ? (xn.roles?.length ? xn.roles : [xn.role || 'pending']) : xemThu ? moRongVaiTro(xemThu).roles : roles)
    .map(maViTriHienHanh);
  const roleHieuLuc = xn ? xn.role : xemThu ? moRongVaiTro(xemThu).role : role;
  const profileHieuLuc = xn ? xn : xemThu && userProfile ? { ...userProfile, quyenThem: [] } : userProfile;
  const userHieuLuc = xn && user ? ({ ...user, uid: xn.uid, displayName: xn.ten_that || xn.displayName, email: xn.email } as User) : user;
  const duocXemThu = roles.includes('admin');

  const hasRole = (r: string) => rolesHieuLuc.includes(r);
  const batXemThu = (vaiTro: string[]) => { if (duocXemThu) { setXemNhuProfile(null); setXemThu(vaiTro); } };
  const batXemNhu = (p: any) => { if (coXemNhu) { setXemThu(null); setXemNhuProfile(p); } };
  const thoatXemThu = () => { setXemThu(null); setXemNhuProfile(null); };

  useEffect(() => {
    let unsubscribeRole: (() => void) | undefined;

    // Xử lý redirect result từ signInWithRedirect
    getRedirectResult(auth).catch((err) => {
      console.warn('Redirect result error:', err);
    });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      // Cleanup previous onSnapshot listener
      if (unsubscribeRole) {
        unsubscribeRole();
        unsubscribeRole = undefined;
      }
      setUser(user);
      if (user) {
        // Customer login via ID/PASS — skip users collection entirely
        if (user.isAnonymous) {
          // Retrieve stored credentials — check window first, then localStorage (F5)
          let creds = (window as any).__customerLogin as { loginId: string; loginPass: string; customerCode: string } | undefined;
          if (!creds) {
            const saved = localStorage.getItem('customerLogin');
            if (saved) {
              creds = JSON.parse(saved);
              (window as any).__customerLogin = creds;
            }
          }
          const customerCode = creds?.customerCode;

          if (!customerCode) {
            // LoginScreen is querying — register callback for when customerCode is ready
            anonymousReadyRef.current = async () => {
              const creds = (window as any).__customerLogin as { loginId: string; loginPass: string; customerCode: string } | undefined;
              const cc = creds?.customerCode;
              if (!cc) return;

              try {
                const customerDoc = await getDoc(doc(db, 'customers', cc));
                if (!customerDoc.exists()) {
                  delete (window as any).__customerLogin;
                  localStorage.removeItem('customerLogin');
                  await signOut(auth);
                  setLoading(false);
                  return;
                }
                const customerData = customerDoc.data();
                delete (window as any).__customerLogin;
                if (customerData.loginId !== creds.loginId || customerData.loginPass !== creds.loginPass) {
                  setCustomerLoginError('ID hoặc mật khẩu không đúng.');
                  localStorage.removeItem('customerLogin');
                  await signOut(auth);
                  setLoading(false);
                  return;
                }
                setCustomerLoginError('');
                setIsGuest(true);
                setRole('guest');
                setRoles(['guest']);
                const khach = docMaKhach(customerData);
                setGuestProjectCodes(khach.codes);
                setGuestProjectListCodes(khach.maBoDem);
                // Bộ đếm giữ nguyên như bản cũ: đếm mã con (dự án con) của tài khoản khách
                setGuestProjectCount(khach.soDuAn);
                setUserProfile({ ...customerData, uid: user.uid });
              } catch (err) {
                console.error('Error loading customer:', err);
                delete (window as any).__customerLogin;
                localStorage.removeItem('customerLogin');
              }
              setLoading(false);
            };
            return;
          }

          try {
            const customerDoc = await getDoc(doc(db, 'customers', customerCode));
            if (!customerDoc.exists()) {
              // Customer not found — sign out
              delete (window as any).__customerLogin;
              localStorage.removeItem('customerLogin');
              await signOut(auth);
              setLoading(false);
              return;
            }

            const customerData = customerDoc.data();

            // Verify loginId/loginPass if credentials were provided
            if (creds) {
              delete (window as any).__customerLogin;
              if (customerData.loginId !== creds.loginId || customerData.loginPass !== creds.loginPass) {
                // Wrong credentials — sign out and show error
                setCustomerLoginError('ID hoặc mật khẩu không đúng.');
                delete (window as any).__customerLogin;
                localStorage.removeItem('customerLogin');
                await signOut(auth);
                setLoading(false);
                return;
              }
            }

            // Credentials verified
            setCustomerLoginError('');
            setIsGuest(true);
            setRole('guest');
            setRoles(['guest']);

            const khach = docMaKhach(customerData);
            setGuestProjectCodes(khach.codes);
            setGuestProjectListCodes(khach.maBoDem);
            // Bộ đếm giữ nguyên như bản cũ: đếm mã con (dự án con) của tài khoản khách
            setGuestProjectCount(khach.soDuAn);
            setUserProfile({ ...customerData, uid: user.uid });
          } catch (err) {
            console.error('Error loading customer:', err);
            delete (window as any).__customerLogin;
          }

          setLoading(false);
          return;
        }

        const userRef = doc(db, 'users', user.uid);

        try {
          const userDoc = await getDoc(userRef);
          const data = userDoc.data();
          const needsSync = !userDoc.exists() ||
            !data?.role ||
            !Array.isArray(data?.roles) ||
            data?.roles.length === 0;

          if (needsSync) {
            const existingRole = data?.role;
            const existingRoles = data?.roles;
            const resolvedRoles = Array.isArray(existingRoles) && existingRoles.length > 0
              ? existingRoles
              : existingRole
                ? [existingRole]
                : [laEmailAdmin(user.email) ? 'admin' : 'pending'];
            try {
              await setDoc(userRef, {
                uid: user.uid,
                displayName: user.displayName || 'User',
                email: user.email,
                photoURL: user.photoURL,
                ten_that: data?.ten_that || '',
                chuc_danh: data?.chuc_danh || 'Nhân viên',
                role: existingRole || resolvedRoles[0],
                roles: resolvedRoles,
                createdAt: data?.createdAt || serverTimestamp()
              }, { merge: true });
            } catch (syncErr) {
              console.warn("Could not sync user profile:", syncErr);
            }
          }
        } catch (error) {
          console.error("Error syncing user profile:", error);
        }

        // Check users first — có hồ sơ users là tài khoản nhân viên, kể cả đang "pending"
        // (chờ phân quyền). Trước đây tài khoản pending bị coi là khách → hồ sơ hiện
        // "Guest" và App treo ở "Đang đồng bộ dữ liệu" vì chờ guestProjectCodes.
        let isNormalUser = false;
        try {
          const userDocCheck = await getDoc(userRef);
          const userDataCheck = userDocCheck.data();
          if (userDocCheck.exists() && (userDataCheck?.role || (Array.isArray(userDataCheck?.roles) && userDataCheck.roles.length > 0))) {
            isNormalUser = true;
          }
        } catch {}

        if (isNormalUser) {
          // User thường — dùng onSnapshot listener
          setIsGuest(false);
          setGuestProjectCodes([]);
          setGuestProjectListCodes([]);

          unsubscribeRole = onSnapshot(userRef, (doc) => {
            const userData = doc.data();
            if (doc.exists() && (userData?.role || (Array.isArray(userData?.roles) && userData.roles.length > 0))) {
              setUserProfile(userData);
              setRole(userData.role);
              const resolvedRoles = Array.isArray(userData.roles) && userData.roles.length > 0
                ? userData.roles
                : [userData.role];
              setRoles(resolvedRoles);
            } else {
              setRole(null);
              setRoles([]);
            }
            setLoading(false);
          }, (error) => {
            console.error("Error fetching role:", error);
            setRole(null);
            setRoles([]);
            setLoading(false);
          });
        } else {
          // Chưa có trong users hoặc role pending — là guest
          setIsGuest(true);
          setRole('guest');
          setRoles(['guest']);

          // Lấy projectCodes từ customer theo customerCode
          let khach = { codes: [] as string[], soDuAn: 0, maBoDem: [] as string[] };
          const savedCustomerCode = (window as any).__customerLogin?.customerCode;
          if (savedCustomerCode) {
            try {
              const customerDoc = await getDoc(doc(db, 'customers', savedCustomerCode));
              if (customerDoc.exists()) {
                const customerData = customerDoc.data();
                khach = docMaKhach(customerData);
                setUserProfile({ ...customerData, uid: user.uid });
              }
            } catch (err) {
              // Không tìm thấy customer — guest không có project restriction
            }
          }

          setGuestProjectCodes(khach.codes);
          setGuestProjectListCodes(khach.maBoDem);
          // Bộ đếm giữ nguyên như bản cũ: đếm mã con (dự án con) của tài khoản khách
          setGuestProjectCount(khach.soDuAn);
          setLoading(false);
        }
      } else {
        setRole(null);
        setRoles([]);
        setIsGuest(false);
        setGuestProjectCodes([]);
        setGuestProjectListCodes([]);
        setLoading(false);
      }
    });

    return () => {
      unsubscribe();
      if (unsubscribeRole) unsubscribeRole();
    };
  }, []);

  const onAnonymousReady = () => {
    if (anonymousReadyRef.current) {
      anonymousReadyRef.current();
      anonymousReadyRef.current = null;
    }
  };

  const login = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      console.warn('Popup login failed:', error?.code);
      // Popup bị block hoặc đóng → fallback sang redirect
      if (
        error?.code === 'auth/popup-blocked' ||
        error?.code === 'auth/popup-closed-by-user' ||
        error?.code === 'auth/cancelled-popup-request' ||
        error?.code === 'auth/popup-closed-by-user'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
        } catch (redirectError) {
          console.error('Login redirect failed:', redirectError);
        }
      } else {
        console.error('Login failed:', error);
      }
    }
  };

  const logout = async () => {
    try {
      setUserProfile(null);
      setRoles([]);
      setXemThu(null);
      setXemNhuProfile(null);
      setIsGuest(false);
      setGuestProjectCodes([]);
      setGuestProjectListCodes([]);
      setGuestProjectCount(0);
      localStorage.removeItem('customerLogin');
      delete (window as any).__customerLogin;
      await signOut(auth);
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  return (
    <AuthContext.Provider value={{
      user: userHieuLuc, role: roleHieuLuc, roles: rolesHieuLuc, userProfile: profileHieuLuc, loading, isGuest,
      guestProjectCodes, guestProjectListCodes, guestProjectCount, customerLoginError, onAnonymousReady, login, logout, hasRole,
      rolesThat: roles, xemThu, batXemThu, thoatXemThu,
      xemNhu: xn ? { uid: xn.uid, ten: xn.ten_that || xn.displayName || '' } : null, batXemNhu, coXemNhu,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
