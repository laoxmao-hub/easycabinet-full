/**
 * KIẾN THỨC CHO TRỢ LÝ QUY TRÌNH — gom từ dữ liệu có sẵn, không viết tay lại:
 *  - Hướng dẫn quy trình (src/data/quyTrinh.json): quy trình, bộ phận, bước, màn hình, thao tác, kết quả
 *  - Ma trận phê duyệt (BUOC_DUYET) và tên các màn (TEN_TAB) trong lib/vaiTro.ts
 *  - Quy tắc nghiệp vụ và nhãn trạng thái chứng từ (src/data/troLy.json)
 * Dùng ở máy chủ (prompt cho Gemini) và ở trình duyệt (chế độ không AI). Không import gì đụng DOM / Firebase.
 */
import QT from '../../data/quyTrinh.json';
import TL from '../../data/troLy.json';
import { BUOC_DUYET, TEN_TAB } from '../vaiTro';

export type Ngu = 'vi' | 'en';

export interface BuocQT {
  col: string; vi: string; en: string; o_vi: string; o_en: string; anh: string[];
  b_vi: string[]; b_en: string[]; kq_vi: string; kq_en: string; tab: string;
}
export interface QuyTrinhQT {
  id: string; nhom: string; vi: string; en: string; mota_vi: string; mota_en: string;
  cols: Array<{ id: string; vi: string; en: string; mau: string }>; steps: BuocQT[];
}

export const DS_QUY_TRINH = (QT as any).procs as QuyTrinhQT[];
export const TRO_LY = TL as unknown as {
  ui: Record<string, [string, string]>;
  trangThai: Record<string, [string, string]>;
  quyTac: { vi: string[] };
  tenMan: Record<string, string>;
  loaiChungTu: Record<string, [string, string]>;
};

/** Bỏ ký hiệu "3|" đánh số theo ảnh */
const boSo = (s: string) => s.replace(/^\d+\|/, '');

/** Tìm bước theo mã "bom.2" (số bước tính từ 1) */
export function timBuoc(ma: string): { qt: QuyTrinhQT; buoc: BuocQT; so: number } | null {
  const [id, n] = ma.split('.');
  const qt = DS_QUY_TRINH.find(p => p.id === id);
  const so = Number(n);
  if (!qt || !so || !qt.steps[so - 1]) return null;
  return { qt, buoc: qt.steps[so - 1], so };
}

/** Văn bản kiến thức (nội dung tiếng Việt, tiêu đề tiếng Anh — mô hình trả lời theo ngôn ngữ người hỏi) */
export function vanBanKienThuc(): string {
  const dong: string[] = [];
  dong.push('# PROCESSES (step citation id: <process id>.<step number>)');
  DS_QUY_TRINH.forEach(p => {
    const boPhan = new Map(p.cols.map(c => [c.id, c.vi]));
    dong.push(`\n## ${p.id} — ${p.vi}\n${p.mota_vi}`);
    p.steps.forEach((s, i) => {
      dong.push(`${p.id}.${i + 1} [${boPhan.get(s.col)}] ${s.vi} — where: ${s.o_vi} (screen ${s.tab}) — actions: ${s.b_vi.map(boSo).join('; ')} — result: ${s.kq_vi}`);
    });
  });
  dong.push('\n# APPROVAL STEPS / PERMISSIONS (approval matrix, edited in System › Staff › Approval permissions)');
  BUOC_DUYET.forEach(b => dong.push(`- ${b.ten} (${b.phanHe}): ${b.moTa} Default roles: ${b.macDinh.join(', ')}.`));
  dong.push('\n# BUSINESS RULES');
  TRO_LY.quyTac.vi.forEach(q => dong.push(`- ${q}`));
  dong.push('\n# DOCUMENT STATUS CODES (code: meaning)');
  dong.push(Object.entries(TRO_LY.trangThai).map(([k, v]) => `${k}: ${v[0]}`).join('; '));
  dong.push('\n# SCREENS (screen id: menu name)');
  dong.push(Object.entries({ ...TRO_LY.tenMan, ...TEN_TAB }).map(([k, v]) => `${k}: ${v}`).join('; '));
  return dong.join('\n');
}
