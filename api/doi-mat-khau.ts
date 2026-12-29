/**
 * POST /api/doi-mat-khau  { uid, matKhau }  →  { ok }
 * Admin đặt mật khẩu mới cho một tài khoản đăng nhập app (Firebase Auth).
 *
 * Trình duyệt không tự đổi mật khẩu của người khác được, nên việc này chạy ở máy chủ.
 * Hàm chỉ dùng API HTTPS của Google + crypto có sẵn của Node (không dùng firebase-admin)
 * để tránh lỗi gói ESM khi chạy trên Vercel.
 *
 * Cần biến môi trường FIREBASE_SERVICE_ACCOUNT = nội dung file JSON khoá service account
 * (Firebase Console → Project settings → Service accounts → Generate new private key).
 * Người gọi phải đăng nhập và có vai trò admin trong users/{uid}.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createSign } from 'node:crypto';

const PROJECT_ID = 'draco-dab';
const DATABASE_ID = 'ai-studio-dracox2-61823641-8434-4f34-9e7e-d01cab47f8c1';
/** Khoá web công khai (đã có trong firebase-applet-config.json) — chỉ dùng tra ID token */
const API_KEY = 'AIzaSyBrtT6MyQgCvvlitiIgbFDEsTIH51vAxP4';

const b64url = (v: string | Buffer) =>
  Buffer.from(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Đổi khoá service account lấy access token của Google (JWT RS256) */
async function layAccessToken(): Promise<string | null> {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const sa = JSON.parse(raw);
  const privateKey = String(sa.private_key || '').replace(/\\n/g, '\n');
  if (!sa.client_email || !privateKey) throw new Error('FIREBASE_SERVICE_ACCOUNT thiếu client_email/private_key.');

  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const assertion = `${header}.${claim}.${b64url(signer.sign(privateKey))}`;

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw new Error(`Không lấy được access token (${r.status}): ${(await r.text()).slice(0, 200)}`);
  const j: any = await r.json();
  if (!j?.access_token) throw new Error('Google không trả access token.');
  return j.access_token as string;
}

/** Tra uid của người gọi từ ID token (Firebase Web API, dùng khoá công khai) */
async function uidTuIdToken(idToken: string): Promise<string | null> {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const j: any = await r.json();
  return j?.users?.[0]?.localId || null;
}

/** Đọc vai trò trong users/{uid} bằng quyền service account (bỏ qua firestore.rules) */
async function laAdmin(uid: string, accessToken: string): Promise<boolean> {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/users/${uid}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!r.ok) return false;
  const j: any = await r.json();
  const fields = j?.fields || {};
  const roles: string[] = (fields.roles?.arrayValue?.values || [])
    .map((v: any) => String(v?.stringValue || ''))
    .filter(Boolean);
  if (!roles.length && fields.role?.stringValue) roles.push(String(fields.role.stringValue));
  return roles.includes('admin');
}

/** Mật khẩu tối thiểu 8 ký tự, có chữ và số (giống src/lib/taoTaiKhoan.ts) */
function kiemTraMatKhau(mk: string) {
  if (!mk || mk.length < 8) return 'Mật khẩu tối thiểu 8 ký tự.';
  if (!/[a-zA-Z]/.test(mk) || !/\d/.test(mk)) return 'Mật khẩu phải có cả chữ và số.';
  return '';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Chỉ nhận POST' });
  const uid = String(req.body?.uid || '').trim();
  const matKhau = String(req.body?.matKhau || '');
  if (!uid) return res.status(400).json({ ok: false, error: 'Thiếu uid tài khoản cần đổi.' });
  const loiMK = kiemTraMatKhau(matKhau);
  if (loiMK) return res.status(400).json({ ok: false, error: loiMK });

  try {
    const accessToken = await layAccessToken();
    if (!accessToken) return res.status(501).json({
      ok: false,
      error: 'Máy chủ chưa cấu hình FIREBASE_SERVICE_ACCOUNT. Thêm khoá service account vào biến môi trường của Vercel rồi thử lại.',
    });

    const dau = String(req.headers.authorization || '');
    const idToken = dau.startsWith('Bearer ') ? dau.slice(7).trim() : '';
    if (!idToken) return res.status(401).json({ ok: false, error: 'Thiếu phiên đăng nhập. Đăng nhập lại.' });

    const nguoiGoi = await uidTuIdToken(idToken);
    if (!nguoiGoi) return res.status(401).json({ ok: false, error: 'Phiên đăng nhập không hợp lệ. Đăng nhập lại.' });
    if (!(await laAdmin(nguoiGoi, accessToken))) return res.status(403).json({ ok: false, error: 'Chỉ admin được đổi mật khẩu.' });

    // Identity Toolkit Admin API: đặt mật khẩu mới
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ localId: uid, password: matKhau }),
    });
    if (!r.ok) {
      const txt = await r.text();
      const loi = /USER_NOT_FOUND/i.test(txt) ? 'Không tìm thấy tài khoản đăng nhập của nhân viên này.'
        : /WEAK_PASSWORD/i.test(txt) ? 'Mật khẩu quá yếu.'
        : `Không đổi được mật khẩu (${r.status}).`;
      console.error('[doi-mat-khau]', r.status, txt.slice(0, 300));
      return res.status(500).json({ ok: false, error: loi });
    }
    res.json({ ok: true });
  } catch (e: any) {
    console.error('[doi-mat-khau]', e);
    res.status(500).json({ ok: false, error: e?.message || 'Không đổi được mật khẩu.' });
  }
}
