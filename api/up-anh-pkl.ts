/**
 * POST /api/up-anh-pkl  { pklId, images: string[] }  →  { ok }
 * Lưu ảnh phương tiện (overallImages) cho phiếu lên hàng (PKL) bằng quyền service account.
 *
 * Vì sao cần máy chủ: Firestore rules hiện chỉ cho admin / mod / đóng gói ghi collection `loading`.
 * Nhân viên Phòng Kế hoạch được phân quyền "Up ảnh phiếu lên hàng (PKL)" trong app nhưng bị rules chặn.
 * Hàm kiểm tra quyền của người gọi (theo users/{uid} + ma trận phê duyệt configs/phanQuyenDuyet)
 * rồi chỉ ghi đúng trường overallImages.
 *
 * Cần biến môi trường FIREBASE_SERVICE_ACCOUNT (giống /api/doi-mat-khau).
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createSign } from 'node:crypto';

const PROJECT_ID = 'draco-dab';
const DATABASE_ID = 'ai-studio-dracox2-61823641-8434-4f34-9e7e-d01cab47f8c1';
const API_KEY = 'AIzaSyBrtT6MyQgCvvlitiIgbFDEsTIH51vAxP4';
const BUOC = 'up_anh_phieu_len_hang';
const VAI_TRO_DUOC = [
  'admin', 'mod', 'mod_x1', 'mod_x2', 'mod_qc', 'ceo', 'production_director',
  'planning_manager', 'vt_truong_phong_ke_hoach', 'vt_nhan_vien_ke_hoach',
  'production_manager', 'production_staff',
];

const b64url = (v: string | Buffer) =>
  Buffer.from(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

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

async function uidTuIdToken(idToken: string): Promise<{ uid: string; email: string } | null> {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const j: any = await r.json();
  const u = j?.users?.[0];
  return u?.localId ? { uid: String(u.localId), email: String(u.email || '') } : null;
}

function docUrl(coll: string, id: string) {
  return `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${coll}/${encodeURIComponent(id)}`;
}

const strArr = (v: any): string[] =>
  (v?.arrayValue?.values || []).map((x: any) => String(x?.stringValue || '')).filter(Boolean);

/** Người gọi có quyền "Up ảnh phiếu lên hàng (PKL)" không */
async function coQuyenUpAnh(uid: string, email: string, accessToken: string): Promise<boolean> {
  if (email === 'nguyenkimqza@gmail.com') return true;
  const h = { Authorization: `Bearer ${accessToken}` };
  const r = await fetch(docUrl('users', uid), { headers: h });
  if (!r.ok) return false;
  const f: any = (await r.json())?.fields || {};
  const roles = strArr(f.roles);
  const role = String(f.role?.stringValue || '');
  const tatCa = role ? [...new Set([role, ...roles])] : roles;
  const quyenThem = strArr(f.quyenThem);
  if (quyenThem.includes(`duyet:${BUOC}`)) return true;
  if (tatCa.some((x) => VAI_TRO_DUOC.includes(x))) return true;

  // Ma trận phê duyệt (admin có thể giao bước cho vị trí / người khác)
  try {
    const rm = await fetch(docUrl('configs', 'phanQuyenDuyet'), { headers: h });
    if (!rm.ok) return false;
    const mf: any = (await rm.json())?.fields || {};
    const buoc = mf?.mapValue?.fields?.buoc?.mapValue?.fields?.[BUOC]?.mapValue?.fields;
    if (!buoc) return false;
    const vaiTro = strArr(buoc.vaiTro);
    const nguoi = strArr(buoc.nguoi);
    return nguoi.includes(uid) || tatCa.some((x) => vaiTro.includes(x));
  } catch {
    return false;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Chỉ nhận POST' });
  const pklId = String(req.body?.pklId || '').trim();
  const imagesRaw = req.body?.images;
  if (!pklId) return res.status(400).json({ ok: false, error: 'Thiếu mã phiếu lên hàng.' });
  if (!Array.isArray(imagesRaw)) return res.status(400).json({ ok: false, error: 'Danh sách ảnh không hợp lệ.' });
  const images = imagesRaw.map((x: any) => String(x || '')).filter(Boolean).slice(0, 100);
  if (images.some((u) => u.length > 2000)) return res.status(400).json({ ok: false, error: 'Đường dẫn ảnh quá dài.' });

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

    if (!(await coQuyenUpAnh(nguoiGoi.uid, nguoiGoi.email, accessToken))) {
      return res.status(403).json({ ok: false, error: 'Bạn không có quyền up ảnh cho phiếu lên hàng. Cần quyền "Up ảnh phiếu lên hàng (PKL)".' });
    }

    const url = `${docUrl('loading', pklId)}?updateMask.fieldPaths=overallImages`;
    const body = {
      fields: {
        overallImages: images.length ? { arrayValue: { values: images.map((u) => ({ stringValue: u })) } } : { arrayValue: {} },
      },
    };
    const r = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const txt = await r.text();
      console.error('[up-anh-pkl]', r.status, txt.slice(0, 300));
      return res.status(500).json({ ok: false, error: `Không lưu được ảnh phương tiện (${r.status}).` });
    }
    res.json({ ok: true });
  } catch (e: any) {
    console.error('[up-anh-pkl]', e);
    res.status(500).json({ ok: false, error: e?.message || 'Không lưu được ảnh phương tiện.' });
  }
}
