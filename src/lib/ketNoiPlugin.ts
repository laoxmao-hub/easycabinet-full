/**
 * ĐĂNG NHẬP PLUGIN EASYCABINET (SKETCHUP) BẰNG TÀI KHOẢN ERP ĐANG MỞ
 *
 * Plugin mở trang này với ?ketNoiPlugin=<cổng>&ma=<mã ngẫu nhiên>. Người dùng bấm Cho phép thì trang gửi
 * phiên đăng nhập về cổng 127.0.0.1 trên chính máy đó (POST, không để trong địa chỉ). Địa chỉ nhận luôn là
 * 127.0.0.1, không lấy từ tham số, nên liên kết lạ không lấy được phiên ra ngoài máy.
 * Quyền của plugin là quyền của chính tài khoản, plugin tự đọc users/{uid} và configs/viTriHeThong.
 */
const KHOA = 'ketNoiPlugin';
const HAN = 5 * 60 * 1000;

export interface YeuCauPlugin { cong: number; ma: string; luc: number }

/** Đọc yêu cầu từ địa chỉ, hoặc từ phiên trình duyệt nếu vừa đi qua trang đăng nhập Google */
export function docYeuCauPlugin(): YeuCauPlugin | null {
  try {
    const p = new URLSearchParams(window.location.search);
    if (p.has(KHOA)) {
      const cong = Number(p.get(KHOA));
      const ma = p.get('ma') || '';
      window.history.replaceState({}, '', '/');
      if (Number.isInteger(cong) && cong >= 1024 && cong <= 65535 && /^[0-9a-f]{32}$/.test(ma)) {
        const y = { cong, ma, luc: Date.now() };
        sessionStorage.setItem(KHOA, JSON.stringify(y));
        return y;
      }
    }
    const luu = JSON.parse(sessionStorage.getItem(KHOA) || 'null');
    if (luu && Date.now() - luu.luc < HAN) return luu;
    sessionStorage.removeItem(KHOA);
  } catch { /* trình duyệt chặn sessionStorage thì bỏ qua */ }
  return null;
}

export function xoaYeuCauPlugin() {
  try { sessionStorage.removeItem(KHOA); } catch { /* bỏ qua */ }
}

/** Gửi phiên về plugin bằng cách chuyển trang, trình duyệt không chặn như khi gọi fetch tới 127.0.0.1 */
export function guiPhienChoPlugin(y: YeuCauPlugin, phien: string) {
  xoaYeuCauPlugin();
  const f = document.createElement('form');
  f.method = 'POST';
  f.action = `http://127.0.0.1:${y.cong}/`;
  Object.entries({ ma: y.ma, phien }).forEach(([k, v]) => {
    const i = document.createElement('input');
    i.type = 'hidden'; i.name = k; i.value = v;
    f.appendChild(i);
  });
  document.body.appendChild(f);
  f.submit();
}
