/**
 * BẢN DEMO — hộp thoại alert / confirm / prompt khi trình duyệt chặn.
 * Bản demo chạy trong khung nhúng (artifact, Zalo, Messenger…) thường bị chặn hộp thoại gốc:
 * alert không hiện, confirm luôn trả false, prompt trả null → nút bấm "không phản hồi".
 * Nhận biết bị chặn: hộp thoại thật luôn giữ luồng chạy cho tới khi người dùng bấm, còn bị chặn thì trả về ngay.
 *  - alert   → hiện thông báo trong trang
 *  - confirm → coi như đồng ý (người dùng vừa chủ động bấm nút) và hiện thông báo đã xác nhận
 *  - prompt  → trả chuỗi rỗng (giá trị mặc định) thay vì null
 * Chỉ nạp ở bản demo (qua mockApp) — bản chạy thật dùng hộp thoại gốc.
 */
const NGUONG_MS = 25;

function thongBao(noiDung: string, mau: 'xanh' | 'vang' = 'xanh') {
  if (typeof document === 'undefined' || !document.body) return;
  let khung = document.getElementById('hop-thoai-demo');
  if (!khung) {
    khung = document.createElement('div');
    khung.id = 'hop-thoai-demo';
    khung.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;flex-direction:column;gap:8px;max-width:min(560px,92vw);pointer-events:none';
    document.body.appendChild(khung);
  }
  const o = document.createElement('div');
  o.setAttribute('data-hop-thoai-demo', '');
  o.style.cssText = `pointer-events:auto;white-space:pre-line;padding:12px 16px;border-radius:8px;font:600 13px/1.45 system-ui,sans-serif;box-shadow:0 10px 30px rgba(15,23,42,.25);cursor:pointer;${mau === 'vang' ? 'background:#fef3c7;color:#78350f;border:1px solid #fcd34d' : 'background:#0f172a;color:#f8fafc;border:1px solid #1e293b'}`;
  o.textContent = noiDung;
  o.onclick = () => o.remove();
  khung.appendChild(o);
  setTimeout(() => o.remove(), Math.min(12000, 4000 + noiDung.length * 40));
}

export function caiHopThoaiDemo() {
  if (typeof window === 'undefined' || (window as any).__hopThoaiDemo) return;
  (window as any).__hopThoaiDemo = true;
  const aGoc = window.alert?.bind(window);
  const cGoc = window.confirm?.bind(window);
  const pGoc = window.prompt?.bind(window);
  let biChan = false;
  window.alert = (m?: any) => {
    const s = String(m ?? '');
    if (biChan || !aGoc) { thongBao(s); return; }
    const t = performance.now();
    try { aGoc(s); } catch { biChan = true; }
    if (performance.now() - t < NGUONG_MS) { biChan = true; thongBao(s); }
  };
  window.confirm = (m?: string) => {
    const s = String(m ?? '');
    if (!biChan && cGoc) {
      const t = performance.now();
      let r = false;
      try { r = cGoc(s); } catch { biChan = true; }
      if (r || performance.now() - t >= NGUONG_MS) return r;
      biChan = true;
    }
    thongBao(`✓ Đã xác nhận: ${s}`, 'vang');
    return true;
  };
  window.prompt = (m?: string, macDinh?: string) => {
    if (!biChan && pGoc) {
      const t = performance.now();
      let r: string | null = null;
      try { r = pGoc(m, macDinh); } catch { biChan = true; }
      if (r !== null || performance.now() - t >= NGUONG_MS) return r;
      biChan = true;
    }
    return macDinh ?? '';
  };
}

caiHopThoaiDemo();
