/**
 * Gộp bản build thành một file HTML chạy được offline.
 *
 * Lưu ý quan trọng: khi nhúng JS thẳng vào <script>, trình duyệt vẫn dò các
 * chuỗi <!-- và </script trong nội dung. Bundle có chứa chuỗi HTML mẫu nên
 * phải thoát chúng, nếu không trình duyệt cắt nhầm và báo lỗi cú pháp.
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'dist-preview', 'assets');
const jsFiles = fs.readdirSync(dir).filter(f => f.endsWith('.js'));
const cssFile = fs.readdirSync(dir).find(f => f.endsWith('.css'));

if (jsFiles.length !== 1) {
  console.warn(`Có ${jsFiles.length} gói JS — gộp tuần tự, kiểm tra kỹ nếu là module tách rời.`);
}

/** Thoát chuỗi khiến bộ đọc HTML kết thúc thẻ sớm */
const thoatJS = (s) => s
  .replace(/<!--/g, '<\\!--')
  .replace(/<\/script/gi, '<\\/script');

const thoatCSS = (s) => s.replace(/<\/style/gi, '<\\/style');

const js = jsFiles.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
const css = fs.readFileSync(path.join(dir, cssFile), 'utf8');

/**
 * Lớp chẩn đoán cho máy yếu hoặc trình duyệt cũ: hiện màn chờ ngay khi mở file,
 * bắt mọi lỗi và in ra màn hình thay vì để trang trắng không biết vì sao.
 */
const lopChanDoan = `
<div id="demo-cho" style="position:fixed;inset:0;z-index:2147483647;background:#f8fafc;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif">
  <div style="max-width:560px;width:100%;text-align:center">
    <div style="width:52px;height:52px;margin:0 auto 16px;border-radius:14px;background:#4f46e5;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:22px">D</div>
    <div style="font-weight:800;font-size:15px;letter-spacing:.5px;color:#0f172a;text-transform:uppercase">EASYSYSTEM — bản demo</div>
    <div id="demo-trangthai" style="font-size:13px;color:#64748b;margin-top:8px">Đang mở… nếu dòng này không đổi sau vài giây thì trình duyệt đang chặn JavaScript.</div>
    <div id="demo-loi" style="display:none;margin-top:16px;text-align:left;background:#fff;border:1px solid #fecaca;border-radius:12px;padding:14px">
      <div style="font-weight:800;font-size:12px;color:#b91c1c;text-transform:uppercase;letter-spacing:.5px">Không khởi động được</div>
      <pre id="demo-loi-noidung" style="white-space:pre-wrap;word-break:break-word;font-size:12px;color:#334155;margin:8px 0 0"></pre>
      <div id="demo-may" style="font-size:11px;color:#94a3b8;margin-top:10px"></div>
      <div style="font-size:11px;color:#64748b;margin-top:10px">Chụp màn hình phần này gửi lại để xử lý đúng lỗi.</div>
    </div>
  </div>
</div>
<script>
(function () {
  var cho = document.getElementById('demo-cho');
  var tt0 = document.getElementById('demo-trangthai');
  // Đổi chữ ngay khi script chạy: còn thấy dòng cũ nghĩa là JS bị chặn
  if (tt0) tt0.textContent = 'Đang nạp dữ liệu, máy chậm có thể mất 10–30 giây…';
  var hienLoi = function (loi) {
    var o = document.getElementById('demo-loi');
    var n = document.getElementById('demo-loi-noidung');
    var m = document.getElementById('demo-may');
    if (!o || !n || !cho) return;
    cho.style.display = 'flex';
    o.style.display = 'block';
    n.textContent = String(loi || 'Không rõ nguyên nhân');
    m.textContent = navigator.userAgent;
    var tt = document.getElementById('demo-trangthai');
    if (tt) tt.textContent = 'Trình duyệt báo lỗi khi chạy bản demo.';
  };
  window.addEventListener('error', function (e) {
    hienLoi((e && e.message ? e.message : 'Lỗi tải mã') + (e && e.filename ? ' @ ' + e.filename + ':' + e.lineno : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    hienLoi('Promise lỗi: ' + (e && e.reason ? e.reason : ''));
  });
  var xong = function () {
    var g = document.getElementById('root');
    if (g && g.children.length > 0 && cho) { cho.parentNode && cho.parentNode.removeChild(cho); return true; }
    return false;
  };
  var dem = 0;
  var hen = setInterval(function () {
    dem += 1;
    if (xong()) { clearInterval(hen); return; }
    if (dem === 20) {
      var tt = document.getElementById('demo-trangthai');
      if (tt) tt.textContent = 'Vẫn đang nạp dữ liệu… máy cấu hình thấp có thể lâu hơn.';
    }
    if (dem === 40) {
      var t2 = document.getElementById('demo-trangthai');
      if (t2) t2.textContent = 'Lâu bất thường. Thử mở file bằng Safari hoặc Chrome thay vì trình duyệt trong Zalo/Messenger.';
    }
    if (dem >= 60) {
      clearInterval(hen);
      hienLoi('Quá 60 giây chưa hiển thị được giao diện. Bản demo khá nặng, thử mở bằng Chrome hoặc Safari trực tiếp thay vì trình duyệt trong Zalo/Messenger.');
    }
  }, 1000);
})();
<\/script>
`;

const gioVN = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).formatToParts(new Date()).reduce((a, p) => (a[p.type] = p.value, a), {});
const dongGoiLuc = `${gioVN.day}/${gioVN.month} ${gioVN.hour}:${gioVN.minute}`;

/**
 * Nhãn phiên bản: mở file cũ còn lưu trong máy hay bản mới tải về đều thấy ngay
 * thời điểm đóng gói, khỏi nhầm bản. Bấm vào mở bảng Dữ liệu demo (lưu trên máy, xuất / nhập file).
 */
const nhanPhienBan = `
<style>@media(min-width:1024px){#demo-phienban{left:auto!important;right:12px;bottom:12px!important}}</style>
<div id="demo-phienban" style="position:fixed;left:8px;bottom:78px;z-index:2147483646;opacity:.85;background:rgba(15,23,42,.82);color:#fff;font:600 10px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;letter-spacing:.4px;padding:5px 9px;border-radius:8px;pointer-events:auto;cursor:pointer" title="Dữ liệu demo: lưu trên máy, xuất / nhập file" onclick="window.__moMenuDemo ? window.__moMenuDemo() : this.remove()">BẢN ${dongGoiLuc} · DỮ LIỆU TRỐNG</div>
`;

let html = fs.readFileSync(path.join(__dirname, 'dist-preview', 'index.html'), 'utf8');
// Dùng hàm thay thế, không dùng chuỗi: chuỗi có $$ sẽ bị hiểu là ký hiệu đặc biệt
// và làm hỏng mã (ví dụ $$typeof của React biến thành $typeof).
html = html
  .replace(/<link[^>]*rel="(modulepreload|manifest|stylesheet)"[^>]*>/g, '')
  .replace(/<script type="module"[^>]*><\/script>/g, '')
  .replace('</head>', () => `<style>${thoatCSS(css)}</style></head>`)
  // Script thường, không phải module: bản xem nhanh của iOS và trình duyệt
  // nhúng trong Zalo/Messenger hay chặn <script type="module">.
  .replace('</body>', () => `${lopChanDoan}<script>${thoatJS(js)}</script>${nhanPhienBan}</body>`);

html = html.replace(/<title>[^<]*<\/title>/i, () => `<title>EASYSYSTEM — bản ${dongGoiLuc}</title>`);

const out = '/mnt/user-data/outputs/easycabinet-demo.html';
fs.writeFileSync(out, html);

console.log(`Gói JS: ${jsFiles.length} | demo MB: ${(fs.statSync(out).size / 1048576).toFixed(2)}`);
console.log(`Đã thoát <!--: ${js.includes('<!--')} -> ${thoatJS(js).includes('<!--')}`);
