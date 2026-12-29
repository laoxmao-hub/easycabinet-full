import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// Cấu hình riêng cho chế độ preview: thay lớp Firebase bằng bản giả lập in-memory.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // VITE_BAN_DEMO bật các công cụ chỉ dành cho bản demo (ví dụ xem như một người dùng cụ thể)
  define: { 'process.env.GEMINI_API_KEY': JSON.stringify(''), 'import.meta.env.VITE_BAN_DEMO': JSON.stringify('1') },
  resolve: {
    alias: [
      { find: /^firebase\/firestore$/, replacement: path.resolve(__dirname, 'src/preview/mockFirestore.ts') },
      { find: /^firebase\/auth$/, replacement: path.resolve(__dirname, 'src/preview/mockAuth.ts') },
      { find: /^firebase\/app$/, replacement: path.resolve(__dirname, 'src/preview/mockApp.ts') },
      // Ảnh hướng dẫn quy trình nhúng vào file demo (mở riêng vẫn có ảnh)
      { find: /^\.\/anhQuyTrinhNhung$/, replacement: path.resolve(__dirname, 'src/preview/anhQuyTrinh.ts') },
      { find: '@', replacement: path.resolve(__dirname, '.') },
    ],
  },
  base: './',
  build: {
    outDir: 'dist-preview',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    // Gói thành script thường (iife) thay vì ES module: trình duyệt nhúng trong
    // Zalo, Messenger hay bản xem nhanh của iOS thường chặn <script type="module">.
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
    // Hạ mục tiêu cú pháp để máy và trình duyệt đời cũ vẫn chạy được
    target: ['es2017', 'safari13'],
  },
  server: { hmr: true },
});
