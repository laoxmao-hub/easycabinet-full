/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query, serverTimestamp, setDoc,
} from 'firebase/firestore';
import {
  Camera, CheckSquare, ChevronLeft, CloudSun, Download, FileText, ImagePlus, Loader2,
  NotebookPen, Plus, Printer, Square, Trash2, Users, X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAlert } from '../lib/AlertContext';
import { useAuth } from '../lib/AuthContext';
import { db } from '../lib/firebase';
import { ChupAnhModal } from '../components/ChupAnhModal';
import NutHienDuAnCu from '../components/NutHienDuAnCu';
import { useAnDuAnCu, sapXepDuAnTheoNgayTao } from '../lib/duAnCu';

import { xemTep } from '../lib/xemTep';
/**
 * NHẬT KÝ THI CÔNG
 *
 * Mỗi ngày một phiếu cho một dự án: thời tiết, nhân lực, việc đã làm, vướng mắc,
 * an toàn và hình ảnh hiện trường. Hình lưu riêng ở collection constructionPhotos
 * để phiếu không phình quá giới hạn một document của Firestore.
 */

interface Anh { id: string; name: string; size: number }

/** Cá nhân liên quan tới công tác thi công của một dự án */
interface NhanSu {
  id: string;
  projectCode: string;
  ten: string;
  chucDanh: string;
  donVi?: string;
  dienThoai?: string;
}

const CHUC_DANH = [
  'Chỉ huy trưởng',
  'Giám sát chủ đầu tư',
  'Giám sát thi công',
  'Cán bộ an toàn',
  'Tổ trưởng thi công',
  'Kỹ thuật hiện trường',
  'Khác',
];

interface NhatKy {
  id: string;
  projectCode: string;
  projectName?: string;
  ngay: string;            // yyyy-mm-dd
  thoiTiet: string;
  nhanLuc: number;
  thauPhu?: string;
  congViec: string;
  vatTu?: string;
  vuongMac?: string;
  anToan?: string;
  yKien?: string;
  /** Cá nhân liên quan có mặt, chốt từ danh sách nhân sự đã khai báo */
  nhanSu?: Array<{ ten: string; chucDanh: string }>;
  anh: Anh[];
  createdByName?: string;
  createdAt?: any;
}

const THOI_TIET = ['Nắng', 'Nắng gián đoạn', 'Mưa rào', 'Mưa cả ngày', 'Âm u'];
const MAX_ANH = 1600;     // cạnh dài tối đa sau khi nén
const MAX_BYTE = 900000;  // ngưỡng dung lượng một ảnh sau khi nén

/** Nén ảnh về JPEG vừa phải để lưu được trong Firestore */
async function nenAnh(file: File): Promise<string> {
  const doc1 = await new Promise<HTMLImageElement>((ok, loi) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = loi;
      img.src = String(r.result);
    };
    r.onerror = loi;
    r.readAsDataURL(file);
  });
  const ty = Math.min(1, MAX_ANH / Math.max(doc1.width, doc1.height));
  const c = document.createElement('canvas');
  c.width = Math.round(doc1.width * ty);
  c.height = Math.round(doc1.height * ty);
  c.getContext('2d')?.drawImage(doc1, 0, 0, c.width, c.height);
  let chatLuong = 0.82;
  let ra = c.toDataURL('image/jpeg', chatLuong);
  while (ra.length > MAX_BYTE && chatLuong > 0.4) {
    chatLuong -= 0.12;
    ra = c.toDataURL('image/jpeg', chatLuong);
  }
  return ra;
}

const ConstructionLogScreen: React.FC = () => {
  const { user, roles, userProfile } = useAuth();
  const { showSuccess, showError, showConfirm } = useAlert();
  const quyenGhi = roles.some(r => ['admin', 'mod_x1', 'mod_x2'].includes(r));
  const quyenXoa = roles.includes('admin');

  const [duAn, setDuAn] = useState<Array<{ code: string; name: string; createdAt?: any }>>([]);
  // Ẩn dự án tạo trước 25/10/2026 — xem nút "Hiện dự án cũ"
  const { hienDuAnCu, setHienDuAnCu, soDuAnCu, dsHienThi: duAnHienThi } = useAnDuAnCu(duAn);
  const [ds, setDs] = useState<NhatKy[]>([]);
  const [loading, setLoading] = useState(true);
  const [locDuAn, setLocDuAn] = useState('');
  const [nhanSu, setNhanSu] = useState<NhanSu[]>([]);
  const [showNhanSu, setShowNhanSu] = useState(false);
  const [duAnNhanSu, setDuAnNhanSu] = useState('');
  const [nsMoi, setNsMoi] = useState({ ten: '', chucDanh: CHUC_DANH[0], donVi: '', dienThoai: '' });

  const [showForm, setShowForm] = useState(false);
  const [dangLuu, setDangLuu] = useState(false);
  /** Xem ảnh: cửa sổ xem chung (xem + tải về) */
  const setAnhXem = (x: { ten: string; url: string } | null) => { if (x) xemTep({ ten: x.ten, url: x.url }); };
  /** Phiếu đang xem dạng bản in A4 */
  const [phieuIn, setPhieuIn] = useState<{ ten: string; html: string } | null>(null);
  const [dangDungPhieu, setDangDungPhieu] = useState('');
  const khungInRef = useRef<HTMLIFrameElement>(null);
  /** Đang dựng bản PDF (id phiếu, hoặc 'tat_ca' khi in cả sổ) */
  const [dangInPDF, setDangInPDF] = useState('');
  const [moCamera, setMoCamera] = useState(false);
  const homNay = new Date().toISOString().slice(0, 10);
  const formRong = {
    projectCode: '', ngay: homNay, thoiTiet: 'Nắng', nhanLuc: 0,
    thauPhu: '', congViec: '', vatTu: '', vuongMac: '', anToan: '', yKien: '',
  };
  const [nsChon, setNsChon] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState(formRong);
  const [anhMoi, setAnhMoi] = useState<Array<{ name: string; size: number; data: string }>>([]);

  useEffect(() => {
    const u1 = onSnapshot(collection(db, 'projectConfigs'), snap => {
      setDuAn(sapXepDuAnTheoNgayTao(snap.docs
        .map(d => d.data() as any)
        .filter(d => d.projectCode)
        .map(d => ({ code: d.projectCode, name: d.projectName || d.projectCode, createdAt: d.createdAt }))));
    }, err => console.error('Lỗi tải dự án:', err));

    const u2 = onSnapshot(query(collection(db, 'constructionLogs'), orderBy('ngay', 'desc')), snap => {
      setDs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
      setLoading(false);
    }, err => { console.error('Lỗi tải nhật ký:', err); setLoading(false); });

    const u3 = onSnapshot(collection(db, 'constructionTeam'), snap => {
      setNhanSu(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    }, err => console.error('Lỗi tải nhân sự thi công:', err));

    return () => { u1(); u2(); u3(); };
  }, []);

  /** Nhân sự đã khai báo của một dự án */
  const nhanSuCua = (ma: string) => nhanSu.filter(n => n.projectCode === ma);

  /** Dự án mặc định khi chưa lọc: ưu tiên dự án đã có nhân sự */
  const duAnMacDinh = () => locDuAn
    || duAn.find(p => nhanSu.some(n => n.projectCode === p.code))?.code
    || duAn[0]?.code
    || '';

  const dsLoc = useMemo(
    () => ds.filter(d => !locDuAn || d.projectCode === locDuAn),
    [ds, locDuAn]
  );

  /** Nhật ký trình bày theo từng dự án, dự án mới ghi gần nhất xếp trước */
  const theoDuAn = useMemo(() => {
    const m = new Map<string, NhatKy[]>();
    dsLoc.forEach(d => m.set(d.projectCode, [...(m.get(d.projectCode) || []), d]));
    return [...m.entries()]
      .map(([ma, phieu]) => ({
        ma,
        ten: duAn.find(p => p.code === ma)?.name || phieu[0]?.projectName || ma,
        phieu: [...phieu].sort((a, b) => (b.ngay || '').localeCompare(a.ngay || '')),
        soNhanSu: nhanSuCua(ma).length,
      }))
      .sort((a, b) => (b.phieu[0]?.ngay || '').localeCompare(a.phieu[0]?.ngay || ''));
  }, [dsLoc, duAn, nhanSu]);

  const thongKe = useMemo(() => ({
    phieu: dsLoc.length,
    anh: dsLoc.reduce((a, b) => a + (b.anh?.length || 0), 0),
    nhanLuc: dsLoc.reduce((a, b) => a + (Number(b.nhanLuc) || 0), 0),
  }), [dsLoc]);

  /** Chỉ mở được phiếu khi dự án đã khai báo cá nhân liên quan */
  const moFormGhi = () => {
    const ma = duAnMacDinh();
    if (!ma) return showError('Chưa có dự án nào.', 'Thiếu dự án');
    if (nhanSuCua(ma).length === 0) {
      setDuAnNhanSu(ma);
      setShowNhanSu(true);
      return showError(
        `Dự án ${ma} chưa khai báo cá nhân liên quan. Khai báo nhân sự thi công trước rồi mới ghi nhật ký.`,
        'Chưa có nhân sự'
      );
    }
    setForm({ ...formRong, projectCode: ma });
    setNsChon({});
    setAnhMoi([]);
    setShowForm(true);
  };

  const themNhanSu = async () => {
    if (!duAnNhanSu) return showError('Chọn dự án.', 'Thiếu dự án');
    if (!nsMoi.ten.trim()) return showError('Nhập họ tên.', 'Thiếu họ tên');
    try {
      await addDoc(collection(db, 'constructionTeam'), {
        projectCode: duAnNhanSu,
        ten: nsMoi.ten.trim(),
        chucDanh: nsMoi.chucDanh,
        donVi: nsMoi.donVi.trim(),
        dienThoai: nsMoi.dienThoai.trim(),
        createdAt: serverTimestamp(),
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      setNsMoi({ ten: '', chucDanh: CHUC_DANH[0], donVi: '', dienThoai: '' });
      showSuccess('Đã thêm nhân sự.');
    } catch (err) {
      console.error('Lỗi thêm nhân sự:', err);
      showError('Không thêm được nhân sự.');
    }
  };

  const xoaNhanSu = async (n: NhanSu) => {
    try {
      await deleteDoc(doc(db, 'constructionTeam', n.id));
      showSuccess(`Đã xoá ${n.ten}.`);
    } catch (err) {
      console.error('Lỗi xoá nhân sự:', err);
      showError('Không xoá được.');
    }
  };

  const chonAnh = async (fs: FileList | File[] | null) => {
    if (!fs || fs.length === 0) return;
    try {
      const them: Array<{ name: string; size: number; data: string }> = [];
      for (const f of Array.from(fs)) {
        if (!f.type.startsWith('image/')) {
          showError(`"${f.name}" không phải file ảnh.`);
          continue;
        }
        const data = await nenAnh(f);
        them.push({ name: f.name, size: Math.round(data.length * 0.75), data });
      }
      setAnhMoi(p => [...p, ...them]);
    } catch (err) {
      console.error('Lỗi đọc ảnh:', err);
      showError('Không đọc được ảnh. Thử ảnh khác hoặc chụp lại.');
    }
  };

  const luu = async () => {
    if (!form.projectCode) return showError('Chọn dự án.', 'Thiếu thông tin');
    if (!form.congViec.trim()) return showError('Ghi phần công việc đã thực hiện trong ngày.', 'Thiếu nội dung');
    const dsNS = nhanSuCua(form.projectCode).filter(n => nsChon[n.id]);
    if (nhanSuCua(form.projectCode).length === 0) {
      return showError(`Dự án ${form.projectCode} chưa khai báo cá nhân liên quan.`, 'Chưa có nhân sự');
    }
    if (dsNS.length === 0) return showError('Chọn ít nhất một cá nhân liên quan có mặt.', 'Chưa chọn nhân sự');
    setDangLuu(true);
    try {
      const anh: Anh[] = [];
      for (const a of anhMoi) {
        const id = `ca_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await setDoc(doc(db, 'constructionPhotos', id), { value: a.data, name: a.name, createdAt: serverTimestamp() });
        anh.push({ id, name: a.name, size: a.size });
      }
      await addDoc(collection(db, 'constructionLogs'), {
        projectCode: form.projectCode,
        projectName: duAn.find(p => p.code === form.projectCode)?.name || form.projectCode,
        ngay: form.ngay,
        thoiTiet: form.thoiTiet,
        nhanLuc: Number(form.nhanLuc) || 0,
        thauPhu: form.thauPhu.trim(),
        congViec: form.congViec.trim(),
        vatTu: form.vatTu.trim(),
        vuongMac: form.vuongMac.trim(),
        anToan: form.anToan.trim(),
        yKien: form.yKien.trim(),
        nhanSu: dsNS.map(n => ({ ten: n.ten, chucDanh: n.chucDanh })),
        anh,
        createdAt: serverTimestamp(),
        createdBy: user?.uid || '',
        createdByName: userProfile?.ten_that || user?.displayName || '',
      });
      showSuccess(`Đã ghi nhật ký ngày ${form.ngay}.`);
      setShowForm(false);
      setForm(formRong);
      setAnhMoi([]);
    } catch (err) {
      console.error('Lỗi lưu nhật ký:', err);
      showError('Không lưu được nhật ký. Ảnh quá lớn hoặc mạng gián đoạn.');
    } finally {
      setDangLuu(false);
    }
  };

  const xoa = (d: NhatKy) => showConfirm({
    title: 'Xoá nhật ký',
    message: `Xoá nhật ký ngày ${d.ngay} của ${d.projectCode}? Ảnh kèm theo cũng bị xoá.`,
    onConfirm: async () => {
      try {
        for (const a of d.anh || []) {
          await deleteDoc(doc(db, 'constructionPhotos', a.id)).catch(() => {});
        }
        await deleteDoc(doc(db, 'constructionLogs', d.id));
        showSuccess('Đã xoá nhật ký.');
      } catch (err) {
        console.error('Lỗi xoá nhật ký:', err);
        showError('Không xoá được.');
      }
    },
  });

  const moAnh = async (a: Anh) => {
    try {
      const snap = await getDoc(doc(db, 'constructionPhotos', a.id));
      const data = (snap.data() as any)?.value;
      if (!data) throw new Error('missing');
      setAnhXem({ ten: a.name, url: data });
    } catch (err) {
      console.error('Lỗi mở ảnh:', err);
      showError(`Không mở được ảnh "${a.name}".`);
    }
  };

  /** Thoát ký tự để nhúng an toàn vào bản in */
  const esc = (t: any) => String(t ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  /** Lấy tên người theo chức danh để điền sẵn vào ô ký */
  const tenTheoChuc = (d: NhatKy, chuc: string) =>
    (d.nhanSu || []).find(n => n.chucDanh === chuc)?.ten || '';

  /** Dựng bản in A4 của một phiếu nhật ký, ảnh nhúng sẵn để in ra là có hình */
  const dungPhieuIn = (d: NhatKy, anhData: Array<{ ten: string; url: string }>) => {
    const dong = (nhan: string, giaTri: string) => giaTri
      ? `<tr><th>${esc(nhan)}</th><td>${esc(giaTri).replace(/\n/g, '<br/>')}</td></tr>`
      : '';
    const ngayVN = (() => {
      const [n, t, g] = (d.ngay || '').split('-');
      return n && t && g ? `${g}/${t}/${n}` : d.ngay;
    })();
    return `<!doctype html><html lang="vi"><head><meta charset="utf-8"/>
<title>Nhat ky ${esc(d.projectCode)} ${esc(d.ngay)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Be Vietnam Pro', 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .trang { padding: 6mm 0; }
  .dau { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
  .dau .cty { font-size: 15px; font-weight: 800; letter-spacing: .5px; }
  .dau .phu { font-size: 11px; color: #64748b; margin-top: 2px; }
  h1 { font-size: 19px; text-align: center; margin: 16px 0 2px; letter-spacing: 1px; text-transform: uppercase; }
  .ngay { text-align: center; font-size: 12px; color: #475569; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; text-align: left; }
  th { width: 150px; background: #f1f5f9; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: .3px; color: #334155; }
  .luoi { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-bottom: 14px; }
  .luoi figure { margin: 0; border: 1px solid #cbd5e1; padding: 4px; }
  .luoi img { width: 100%; height: 62mm; object-fit: cover; display: block; }
  .luoi figcaption { font-size: 10px; color: #64748b; margin-top: 3px; }
  .muc { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; color: #334155; margin: 14px 0 6px; }
  .ghitay { border: 1px solid #cbd5e1; padding: 8px 10px 2px; }
  .ghitay .ke { border-bottom: 1px dashed #94a3b8; height: 22px; }
  .ghitay .ke:last-child { border-bottom: none; }
  .ky { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 26px; text-align: center; font-size: 11px; }
  .ky div { padding-top: 4px; }
  .ky .chuc { font-weight: 700; text-transform: uppercase; }
  .ky .cho { height: 60px; }
  .chan { margin-top: 18px; font-size: 10px; color: #94a3b8; text-align: center; }
  @media print { .trang { padding: 0; } }
</style></head>
<body><div class="trang">
  <div class="dau">
    <div>
      <div class="cty">EASYSYSTEM</div>
      <div class="phu">Hệ thống quản lý sản xuất và thi công nội thất</div>
    </div>
    <div style="text-align:right">
      <div class="phu">Số phiếu</div>
      <div style="font-weight:800">NKTC-${esc(d.projectCode)}-${esc((d.ngay || '').replace(/-/g, ''))}</div>
    </div>
  </div>

  <h1>Nhật ký thi công</h1>
  <div class="ngay">Ngày ${esc(ngayVN)}</div>

  <table>
    ${dong('Dự án', `${d.projectCode} — ${d.projectName || ''}`)}
    ${dong('Thời tiết', d.thoiTiet)}
    ${dong('Nhân lực', `${d.nhanLuc || 0} người${d.thauPhu ? ` · Thầu phụ: ${d.thauPhu}` : ''}`)}
  </table>

  <div class="muc">Công việc thực hiện trong ngày</div>
  <table><tr><td>${esc(d.congViec).replace(/\n/g, '<br/>')}</td></tr></table>

  <table>
    ${dong('Vật tư sử dụng', d.vatTu || '')}
    ${dong('Vướng mắc', d.vuongMac || '')}
    ${dong('An toàn lao động', d.anToan || '')}
  </table>

  ${(d.nhanSu || []).length > 0 ? `<div class="muc">Cá nhân liên quan</div>
  <table>
    <tr><th style="width:auto">Họ và tên</th><th style="width:auto">Chức danh</th></tr>
    ${(d.nhanSu || []).map(n => `<tr><td>${esc(n.ten)}</td><td>${esc(n.chucDanh)}</td></tr>`).join('')}
  </table>` : ''}

  <div class="muc">Ý kiến khác</div>
  ${d.yKien
    ? `<table><tr><td>${esc(d.yKien).replace(/\n/g, '<br/>')}</td></tr></table>`
    : '<div class="ghitay"><div class="ke"></div><div class="ke"></div><div class="ke"></div></div>'}

  ${anhData.length > 0 ? `<div class="muc">Hình ảnh hiện trường (${anhData.length})</div>
  <div class="luoi">${anhData.map(a => `<figure><img src="${a.url}" alt="${esc(a.ten)}"/><figcaption>${esc(a.ten)}</figcaption></figure>`).join('')}</div>` : ''}

  <div class="ky">
    <div><div class="chuc">Người ghi nhật ký</div><div class="cho"></div><div>${esc(d.createdByName || '')}</div></div>
    <div><div class="chuc">Chỉ huy trưởng</div><div class="cho"></div><div>${esc(tenTheoChuc(d, 'Chỉ huy trưởng')) || '&nbsp;'}</div></div>
    <div><div class="chuc">Giám sát chủ đầu tư</div><div class="cho"></div><div>${esc(tenTheoChuc(d, 'Giám sát chủ đầu tư')) || '&nbsp;'}</div></div>
  </div>

  <div class="chan">In từ EASYSYSTEM ngày ${new Date().toLocaleDateString('vi-VN')}</div>
</div></body></html>`;
  };

  /** Ảnh của một phiếu (dữ liệu nhúng thẳng vào bản in) */
  const taiAnhPhieu = async (d: NhatKy) => {
    const anhData: Array<{ ten: string; url: string }> = [];
    for (const a of d.anh || []) {
      const snap = await getDoc(doc(db, 'constructionPhotos', a.id));
      const url = (snap.data() as any)?.value;
      if (url) anhData.push({ ten: a.name, url });
    }
    return anhData;
  };

  /** Gộp nhiều phiếu thành một tài liệu, mỗi phiếu bắt đầu trang mới */
  const gopPhieuIn = (dsHtml: string[], tieuDe: string) => {
    const dau = dsHtml[0].slice(0, dsHtml[0].indexOf('<body>'))
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(tieuDe)}</title>`)
      .replace('</style>', '  .trang + .trang { break-before: page; page-break-before: always; }\n</style>');
    const than = dsHtml.map(h => h.slice(h.indexOf('<body>') + 6, h.lastIndexOf('</body>'))).join('\n');
    return `${dau}<body>${than}</body></html>`;
  };

  /**
   * In PDF: mở hộp thoại in của trình duyệt với bản A4 dựng sẵn (ảnh nhúng sẵn). Chọn "Lưu dưới dạng PDF" /
   * "Save as PDF" để ra file PDF — tên file gợi ý theo dự án và ngày.
   */
  const inPDF = (html: string) => new Promise<void>((xong, loi) => {
    const khung = document.createElement('iframe');
    khung.setAttribute('aria-hidden', 'true');
    khung.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(khung);
    const w = khung.contentWindow; const dc = khung.contentDocument;
    if (!w || !dc) { khung.remove(); return loi(new Error('Không mở được khung in')); }
    dc.open(); dc.write(html); dc.close();
    const cho = () => Promise.all([...dc.images].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))));
    cho().then(() => setTimeout(() => {
      try { w.focus(); w.print(); xong(); } catch (e) { loi(e); }
      // Gỡ khung sau khi hộp thoại in đóng (print chặn luồng ở hầu hết trình duyệt)
      setTimeout(() => khung.remove(), 1500);
    }, 150));
  });

  /** In PDF một phiếu */
  const inPDFPhieu = async (d: NhatKy) => {
    setDangInPDF(d.id);
    try { await inPDF(dungPhieuIn(d, await taiAnhPhieu(d))); }
    catch (err) { console.error('Lỗi in PDF:', err); showError('Không mở được bản in PDF của phiếu này.'); }
    finally { setDangInPDF(''); }
  };

  /** In PDF cả sổ nhật ký của dự án đang xem (theo thứ tự ngày) */
  const inPDFCaSo = async () => {
    if (!dsLoc.length) return;
    setDangInPDF('tat_ca');
    try {
      const ds = [...dsLoc].sort((a, b) => String(a.ngay).localeCompare(String(b.ngay)));
      const html: string[] = [];
      for (const d of ds) html.push(dungPhieuIn(d, await taiAnhPhieu(d)));
      await inPDF(gopPhieuIn(html, `Nhat ky thi cong ${locDuAn} ${ds[0].ngay} - ${ds[ds.length - 1].ngay}`));
    } catch (err) { console.error('Lỗi in PDF sổ nhật ký:', err); showError('Không dựng được bản in PDF của sổ nhật ký.'); }
    finally { setDangInPDF(''); }
  };

  /** Mở bản in của một phiếu: tải ảnh kèm theo rồi dựng trang A4 */
  const moPhieuIn = async (d: NhatKy) => {
    setDangDungPhieu(d.id);
    try {
      const anhData = await taiAnhPhieu(d);
      setPhieuIn({ ten: `Nhật ký ${d.projectCode} · ${d.ngay}`, html: dungPhieuIn(d, anhData) });
    } catch (err) {
      console.error('Lỗi dựng phiếu in:', err);
      showError('Không dựng được bản in của phiếu này.');
    } finally {
      setDangDungPhieu('');
    }
  };

  const inPhieu = () => {
    const khung = khungInRef.current;
    if (!khung?.contentWindow) return showError('Chưa tải xong bản in, thử lại sau giây lát.');
    khung.contentWindow.focus();
    khung.contentWindow.print();
  };

  const xuatExcel = () => {
    const rows: any[][] = [
      ['NHẬT KÝ THI CÔNG'],
      ['Dự án', locDuAn ? `${locDuAn} — ${duAn.find(p => p.code === locDuAn)?.name || ''}` : 'Tất cả dự án'],
      ['Ngày xuất', new Date().toLocaleDateString('vi-VN')],
      [],
      ['Ngày', 'Dự án', 'Thời tiết', 'Nhân lực', 'Thầu phụ', 'Công việc thực hiện', 'Vật tư sử dụng', 'Vướng mắc', 'An toàn', 'Ý kiến khác', 'Số ảnh', 'Người ghi'],
      ...dsLoc.map(d => [
        d.ngay, d.projectCode, d.thoiTiet, d.nhanLuc, d.thauPhu || '',
        d.congViec, d.vatTu || '', d.vuongMac || '', d.anToan || '', d.yKien || '',
        (d.anh || []).length, d.createdByName || '',
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 18 }, { wch: 46 }, { wch: 28 }, { wch: 28 }, { wch: 22 }, { wch: 30 }, { wch: 8 }, { wch: 18 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Nhat ky');
    XLSX.writeFile(wb, `Nhat-ky-thi-cong-${locDuAn || 'tat-ca'}.xlsx`);
  };

  const inputCls = 'w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700 outline-none focus:border-indigo-600';
  const nhanCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5';

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight flex items-center gap-2">
            <NotebookPen className="text-amber-600" size={24} /> Nhật Ký Thi Công
          </h1>
          <p className="text-xs text-slate-500 mt-1">Ghi theo ngày cho từng dự án: thời tiết, nhân lực, việc đã làm, vướng mắc và hình hiện trường</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <NutHienDuAnCu
              soDuAnCu={soDuAnCu}
              dangHien={hienDuAnCu}
              onToggle={() => setHienDuAnCu(v => !v)}
            />
          </div>
        </div>
        {locDuAn && (
          <div className="flex items-center gap-2">
            <button onClick={xuatExcel} disabled={dsLoc.length === 0}
              className="flex items-center gap-1.5 px-3 py-2.5 border border-emerald-600 text-emerald-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-emerald-100 cursor-pointer disabled:opacity-40">
              <Download size={14} /> Xuất Excel
            </button>
            <button onClick={inPDFCaSo} disabled={dsLoc.length === 0 || !!dangInPDF} data-in-pdf-ca-so
              title="In / lưu PDF toàn bộ nhật ký của dự án, mỗi ngày một trang"
              className="flex items-center gap-1.5 px-3 py-2.5 border border-indigo-600 text-indigo-700 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-indigo-100 cursor-pointer disabled:opacity-40">
              {dangInPDF === 'tat_ca' ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />} In PDF sổ nhật ký
            </button>
            {quyenGhi && (
              <button onClick={() => { setDuAnNhanSu(locDuAn); setShowNhanSu(true); }}
                className="flex items-center gap-1.5 px-3 py-2.5 border border-slate-200 text-slate-600 rounded-lg text-[11px] font-black uppercase tracking-tight hover:bg-slate-100 cursor-pointer">
                <Users size={14} /> Nhân sự thi công
              </button>
            )}
            {quyenGhi && (
              <button onClick={moFormGhi}
                className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                <Plus size={14} /> Ghi nhật ký
              </button>
            )}
          </div>
        )}
      </div>

      {/* Chưa chọn dự án thì chỉ hiện danh sách dự án, không bày phiếu ra ngoài */}
      {!locDuAn ? (
        loading ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
          </div>
        ) : duAnHienThi.length === 0 ? (
          <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
            <NotebookPen size={40} className="mx-auto mb-3 text-slate-200" />
            <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có dự án</p>
            <p className="text-xs text-slate-500 mt-1">Khai báo dự án ở Quản lý dự án trước khi ghi nhật ký.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {duAnHienThi.map(p => {
              const phieu = ds.filter(x => x.projectCode === p.code);
              const soNS = nhanSuCua(p.code).length;
              const ganNhat = phieu.map(x => x.ngay).sort().pop() || '';
              return (
                <button key={p.code} type="button" onClick={() => setLocDuAn(p.code)}
                  className="bg-white rounded-lg border border-gray-100 shadow-sm px-4 py-3 text-left hover:border-indigo-200 hover:bg-slate-100 transition-colors cursor-pointer">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-sm font-black text-indigo-700">{p.code}</span>
                      <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">{p.name}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {phieu.length > 0 ? `${phieu.length} phiếu · gần nhất ${ganNhat}` : 'Chưa có nhật ký nào'}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-widest ${
                        soNS > 0 ? 'text-emerald-700 bg-emerald-100' : 'text-amber-700 bg-amber-100'}`}>
                        <Users size={11} /> {soNS > 0 ? `${soNS} nhân sự` : 'Chưa khai báo'}
                      </span>
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Mở nhật ký →</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : (
      <>
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex items-center justify-between gap-3">
        <button onClick={() => setLocDuAn('')}
          className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-slate-500 hover:text-indigo-600 cursor-pointer">
          <ChevronLeft size={15} /> Danh sách dự án
        </button>
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-right min-w-0">
            <span className="text-sm font-black text-indigo-700">{locDuAn}</span>
            <span className="text-xs font-bold text-slate-700 ml-2 truncate">
              {duAn.find(p => p.code === locDuAn)?.name || ''}
            </span>
          </div>
          <button onClick={() => { setDuAnNhanSu(locDuAn); setShowNhanSu(true); }}
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-widest cursor-pointer shrink-0 ${
              nhanSuCua(locDuAn).length > 0 ? 'text-emerald-700 bg-emerald-100 hover:bg-emerald-200'
                : 'text-amber-700 bg-amber-100 hover:bg-amber-200'}`}>
            <Users size={11} /> {nhanSuCua(locDuAn).length > 0 ? `${nhanSuCua(locDuAn).length} nhân sự` : 'Chưa khai báo nhân sự'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[
          ['Số phiếu', thongKe.phieu, 'text-slate-800'],
          ['Hình hiện trường', thongKe.anh, 'text-indigo-600'],
          ['Lượt nhân công', thongKe.nhanLuc, 'text-amber-600'],
        ].map(([nhan, so, mau], i) => (
          <div key={i} className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
            <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{nhan}</div>
            <div className={`text-xl font-black mt-1 ${mau}`}>{so}</div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="animate-spin mr-2" size={18} /> Đang tải…
        </div>
      ) : dsLoc.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-100 shadow-sm py-16 text-center px-4">
          <NotebookPen size={40} className="mx-auto mb-3 text-slate-200" />
          <p className="text-sm font-black text-slate-700 uppercase tracking-tight">Chưa có nhật ký</p>
          <p className="text-xs text-slate-500 mt-1">Bấm "Ghi nhật ký" để ghi phiếu đầu tiên cho ngày hôm nay.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {theoDuAn.map(nhom => (
            <div key={nhom.ma} className="space-y-3">
          {nhom.phieu.map(d => (
            <div key={d.id}
              onClick={() => moPhieuIn(d)}
              className="bg-white rounded-lg border border-gray-100 shadow-sm px-4 py-3 cursor-pointer hover:border-indigo-200 hover:bg-slate-100 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-slate-800">{d.ngay}</span>
                    <span className="text-[10px] font-black text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-lg">{d.projectCode}</span>
                    <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg uppercase tracking-widest flex items-center gap-1">
                      <CloudSun size={11} /> {d.thoiTiet}
                    </span>
                    <span className="text-[10px] font-black text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg uppercase tracking-widest flex items-center gap-1">
                      <Users size={11} /> {d.nhanLuc} người
                    </span>
                    {d.thauPhu && <span className="text-[10px] text-slate-500">· {d.thauPhu}</span>}
                  </div>
                  <p className="text-xs text-slate-700 mt-1.5 whitespace-pre-line">{d.congViec}</p>
                  {d.vatTu && <p className="text-[11px] text-slate-500 mt-1">Vật tư: {d.vatTu}</p>}
                  {d.vuongMac && <p className="text-[11px] text-rose-600 mt-1">Vướng mắc: {d.vuongMac}</p>}
                  {d.anToan && <p className="text-[11px] text-emerald-700 mt-1">An toàn: {d.anToan}</p>}
                  {d.yKien && <p className="text-[11px] text-slate-600 mt-1">Ý kiến khác: {d.yKien}</p>}
                  {(d.nhanSu || []).length > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Cá nhân liên quan: {(d.nhanSu || []).map(n => `${n.ten} (${n.chucDanh})`).join(' · ')}
                    </p>
                  )}
                  <p className="text-[10px] text-slate-400 mt-1">Người ghi: {d.createdByName || '—'}</p>
                  {(d.anh || []).length > 0 && (
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      {d.anh.map(a => (
                        <button key={a.id} onClick={e => { e.stopPropagation(); moAnh(a); }}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-tight hover:bg-slate-200 cursor-pointer">
                          <Camera size={11} /> {a.name.length > 22 ? `${a.name.slice(0, 20)}…` : a.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="hidden sm:flex items-center gap-1 text-[10px] font-black text-indigo-600 uppercase tracking-widest">
                    {dangDungPhieu === d.id ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />} Xem bản in
                  </span>
                  <button onClick={e => { e.stopPropagation(); inPDFPhieu(d); }} disabled={!!dangInPDF} title="In / lưu PDF phiếu này" data-in-pdf
                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer disabled:opacity-40">
                    {dangInPDF === d.id ? <Loader2 size={12} className="animate-spin" /> : <Printer size={12} />} In PDF
                  </button>
                  {quyenXoa && (
                    <button onClick={e => { e.stopPropagation(); xoa(d); }} title="Xoá nhật ký"
                      className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
            </div>
          ))}
        </div>
      )}
      </>
      )}

      {showForm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowForm(false)} />
          <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Nhật ký thi công</h3>
              <button onClick={() => setShowForm(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={nhanCls}>Dự án *</label>
                  <select value={form.projectCode} onChange={e => setForm(p => ({ ...p, projectCode: e.target.value }))} className={inputCls}>
                    <option value="">— Chọn dự án —</option>
                    {duAnHienThi.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className={nhanCls}>Ngày *</label>
                  <input type="date" value={form.ngay} onChange={e => setForm(p => ({ ...p, ngay: e.target.value }))} className={inputCls} />
                </div>
                <div>
                  <label className={nhanCls}>Thời tiết</label>
                  <select value={form.thoiTiet} onChange={e => setForm(p => ({ ...p, thoiTiet: e.target.value }))} className={inputCls}>
                    {THOI_TIET.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={nhanCls}>Nhân lực</label>
                    <input type="number" min={0} value={form.nhanLuc || ''}
                      onChange={e => setForm(p => ({ ...p, nhanLuc: Number(e.target.value) }))}
                      className={`${inputCls} text-right font-black`} />
                  </div>
                  <div>
                    <label className={nhanCls}>Thầu phụ</label>
                    <input value={form.thauPhu} onChange={e => setForm(p => ({ ...p, thauPhu: e.target.value }))}
                      placeholder="Tổ nhôm kính" className={inputCls} />
                  </div>
                </div>
              </div>

              <div>
                <label className={nhanCls}>Cá nhân liên quan có mặt *</label>
                {nhanSuCua(form.projectCode).length === 0 ? (
                  <div className="px-3 py-2 rounded-lg bg-amber-100 border border-amber-200 text-[11px] text-amber-800">
                    Dự án này chưa khai báo nhân sự. Đóng form, bấm "Nhân sự thi công" để khai báo trước.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {nhanSuCua(form.projectCode).map(n => (
                      <button key={n.id} type="button"
                        onClick={() => setNsChon(p => ({ ...p, [n.id]: !p[n.id] }))}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                          nsChon[n.id] ? 'border-indigo-600 bg-indigo-100' : 'border-slate-200 hover:bg-slate-100'}`}>
                        {nsChon[n.id] ? <CheckSquare size={15} className="text-indigo-600 shrink-0" /> : <Square size={15} className="text-slate-400 shrink-0" />}
                        <span className="min-w-0">
                          <span className="block text-xs font-black text-slate-800 truncate">{n.ten}</span>
                          <span className="block text-[10px] text-slate-500 truncate">
                            {n.chucDanh}{n.donVi ? ` · ${n.donVi}` : ''}{n.dienThoai ? ` · ${n.dienThoai}` : ''}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className={nhanCls}>Công việc thực hiện trong ngày *</label>
                <textarea rows={4} value={form.congViec} onChange={e => setForm(p => ({ ...p, congViec: e.target.value }))}
                  placeholder="Lắp đặt tủ bếp dưới trục A, hoàn thiện 6/12 bộ…" className={inputCls} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={nhanCls}>Vật tư sử dụng</label>
                  <textarea rows={2} value={form.vatTu} onChange={e => setForm(p => ({ ...p, vatTu: e.target.value }))}
                    placeholder="Vít 4x40: 2 hộp, keo silicon: 6 tuýp" className={inputCls} />
                </div>
                <div>
                  <label className={nhanCls}>Vướng mắc</label>
                  <textarea rows={2} value={form.vuongMac} onChange={e => setForm(p => ({ ...p, vuongMac: e.target.value }))}
                    placeholder="Mặt bằng chưa bàn giao khu bếp" className={inputCls} />
                </div>
              </div>
              <div>
                <label className={nhanCls}>An toàn lao động</label>
                <input value={form.anToan} onChange={e => setForm(p => ({ ...p, anToan: e.target.value }))}
                  placeholder="Đủ bảo hộ, không sự cố" className={inputCls} />
              </div>
              <div>
                <label className={nhanCls}>Ý kiến khác</label>
                <textarea rows={3} value={form.yKien} onChange={e => setForm(p => ({ ...p, yKien: e.target.value }))}
                  placeholder="Để trống nếu muốn ghi tay trên bản in" className={inputCls} />
                <p className="text-[10px] text-slate-400 mt-1.5">
                  Bỏ trống thì bản in chừa sẵn dòng kẻ để ghi tay tại hiện trường.
                </p>
              </div>

              <div>
                <label className={nhanCls}>Hình ảnh hiện trường</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setMoCamera(true)} data-chup-anh-truc-tiep
                    className="flex items-center justify-center gap-2 px-4 py-6 border border-dashed border-indigo-300 rounded-lg text-indigo-700 text-xs font-black uppercase tracking-widest hover:bg-indigo-100 cursor-pointer">
                    <Camera size={16} /> Chụp ảnh trực tiếp
                  </button>
                  <label className="flex items-center justify-center gap-2 px-4 py-6 border border-dashed border-slate-300 rounded-lg text-slate-500 text-xs font-black uppercase tracking-widest hover:bg-slate-100 cursor-pointer">
                    <ImagePlus size={16} /> Chọn ảnh có sẵn
                    <input type="file" accept="image/*" multiple className="hidden"
                      onChange={e => { chonAnh(e.target.files); e.target.value = ''; }} />
                  </label>
                </div>
                {moCamera && <ChupAnhModal onClose={() => setMoCamera(false)} onXong={fs => { setMoCamera(false); chonAnh(fs); }} />}
                {anhMoi.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-3">
                    {anhMoi.map((a, i) => (
                      <div key={i} className="relative group">
                        <img src={a.data} alt={a.name} className="w-full h-20 object-cover rounded-lg border border-slate-200" />
                        <button onClick={() => setAnhMoi(p => p.filter((_, k) => k !== i))}
                          className="absolute top-1 right-1 p-1 rounded-lg bg-white/90 text-slate-500 hover:text-rose-600 cursor-pointer">
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[10px] text-slate-400 mt-1.5">Ảnh được nén về cạnh dài tối đa 1600px trước khi lưu.</p>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-end gap-2">
              <button onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
                Huỷ
              </button>
              <button onClick={luu} disabled={dangLuu}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-black uppercase tracking-tight hover:bg-indigo-700 cursor-pointer disabled:bg-slate-300 flex items-center gap-2">
                {dangLuu && <Loader2 size={14} className="animate-spin" />} Lưu nhật ký
              </button>
            </div>
          </div>
        </div>
      )}

      {phieuIn && (
        <div className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-md flex items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full h-full sm:rounded-lg shadow-2xl flex flex-col overflow-hidden sm:max-h-[calc(100dvh-2rem)] cua-so-lon">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 flex items-center justify-center shrink-0">
                  <FileText size={16} className="text-indigo-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Bản in A4</p>
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight truncate">{phieuIn.ten}</h3>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button type="button" onClick={inPhieu}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                  <Printer size={13} /> In / Lưu PDF
                </button>
                <button type="button" onClick={() => setPhieuIn(null)}
                  className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-100 rounded-lg cursor-pointer">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 bg-slate-200 p-0 sm:p-4 overflow-auto">
              <iframe ref={khungInRef} srcDoc={phieuIn.html} title={phieuIn.ten}
                className="w-full h-full min-h-[70vh] bg-white border-0 sm:rounded-lg sm:shadow-lg" />
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 text-[10px] text-slate-400 shrink-0">
              Bấm In / Lưu PDF: chọn máy in để in ra giấy, hoặc chọn "Lưu dưới dạng PDF" (Save as PDF) để lưu thành file PDF.
            </div>
          </div>
        </div>
      )}

      {showNhanSu && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setShowNhanSu(false)} />
          <div className="relative bg-white w-full rounded-lg border border-slate-200 shadow-2xl flex flex-col max-h-[calc(100dvh-2rem)] cua-so-lon">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Khai báo trước khi ghi nhật ký</p>
                <h3 className="text-lg font-black text-slate-900 uppercase tracking-tight">Nhân sự thi công</h3>
              </div>
              <button onClick={() => setShowNhanSu(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              <div>
                <label className={nhanCls}>Dự án</label>
                <select value={duAnNhanSu} onChange={e => setDuAnNhanSu(e.target.value)} className={inputCls}>
                  <option value="">— Chọn dự án —</option>
                  {duAnHienThi.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                </select>
              </div>

              {duAnNhanSu && (
                <>
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {nhanSuCua(duAnNhanSu).length === 0 ? (
                      <p className="px-3 py-4 text-[11px] text-slate-400 text-center">
                        Chưa có cá nhân nào. Thêm chỉ huy trưởng, giám sát, cán bộ an toàn, tổ trưởng… của dự án này.
                      </p>
                    ) : nhanSuCua(duAnNhanSu).map(n => (
                      <div key={n.id} className="px-3 py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-black text-slate-800">{n.ten}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {n.chucDanh}{n.donVi ? ` · ${n.donVi}` : ''}{n.dienThoai ? ` · ${n.dienThoai}` : ''}
                          </p>
                        </div>
                        {quyenGhi && (
                          <button onClick={() => xoaNhanSu(n)} title="Xoá nhân sự"
                            className="p-2 rounded-lg text-slate-400 hover:bg-rose-100 hover:text-rose-600 cursor-pointer shrink-0">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {quyenGhi && (
                    <div className="border border-slate-200 rounded-lg p-3 space-y-3">
                      <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Thêm cá nhân</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input value={nsMoi.ten} onChange={e => setNsMoi(p => ({ ...p, ten: e.target.value }))}
                          placeholder="Họ và tên *" className={inputCls} />
                        <select value={nsMoi.chucDanh} onChange={e => setNsMoi(p => ({ ...p, chucDanh: e.target.value }))} className={inputCls}>
                          {CHUC_DANH.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <input value={nsMoi.donVi} onChange={e => setNsMoi(p => ({ ...p, donVi: e.target.value }))}
                          placeholder="Đơn vị / nhà thầu" className={inputCls} />
                        <input value={nsMoi.dienThoai} onChange={e => setNsMoi(p => ({ ...p, dienThoai: e.target.value }))}
                          placeholder="Điện thoại" className={inputCls} />
                      </div>
                      <button onClick={themNhanSu}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-[10px] font-black uppercase tracking-widest hover:bg-indigo-700 cursor-pointer">
                        <Plus size={13} /> Thêm vào dự án
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">Phải có ít nhất một cá nhân thì mới ghi được nhật ký.</span>
              <button onClick={() => setShowNhanSu(false)}
                className="px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-black uppercase tracking-tight text-slate-600 hover:bg-slate-100 cursor-pointer">
                Xong
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default ConstructionLogScreen;
