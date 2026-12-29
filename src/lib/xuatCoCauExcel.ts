/**
 * XUẤT EXCEL CƠ CẤU TỔ CHỨC & PHÂN QUYỀN
 *
 * 4 sheet:
 *  - CoCau       : STT · Bộ phận · Chức vụ · cấp · báo cáo cho · nhóm quyền dữ liệu · số nhân viên / tài khoản · mô tả
 *  - ManHinh     : mỗi chức vụ một dòng, mỗi màn hình một cột (x = được vào) + thêm/bớt nhân viên, chia sẻ quyền
 *  - BuocDuyet   : mỗi bước phê duyệt một dòng: chức vụ được duyệt, người chỉ định
 *  - MaTranDuyet : bước × chức vụ (x)
 */
import * as XLSX from 'xlsx';
import { pbCon, sttPB, type ChucVuDM, type DanhMucHCNS, type PhongBanDM } from './danhMucHCNS';
import { BUOC_DUYET, NHAN_CAP, NHOM_DU_LIEU, TEN_TAB, timVaiTro, type MaTranDuyet, type VaiTro } from './vaiTro';

/** Màn hình không phân quyền theo vị trí (luôn có / gộp) */
const BO_QUA_TAB = new Set(['my-tasks', 'management', 'hr']);

export function xuatCoCauExcel(opt: {
  dm: DanhMucHCNS;
  maTran: MaTranDuyet;
  soNV: (c: ChucVuDM) => number;
  soTK: (maViTri: string) => number;
  tenNguoi: (uid: string) => string;
}) {
  const { dm, maTran, soNV, soTK, tenNguoi } = opt;
  const stt = sttPB(dm);
  const coPB = new Set(dm.phongBan.map(p => p.id));
  const cvCua = (id: string) => dm.chucVu
    .filter(c => (id ? c.phongBanId === id : !c.phongBanId || !coPB.has(c.phongBanId)))
    .sort((a, b) => (a.thuTu ?? 0) - (b.thuTu ?? 0));
  /** Tên hiển thị của một vị trí: chức vụ đang dùng vị trí đó, không có thì tên vị trí */
  const tenViTri = (ma: string) => dm.chucVu.filter(c => c.viTri === ma).map(c => c.ten).join(', ')
    || `${timVaiTro(ma)?.tenViet || ma} (chưa có trong cơ cấu)`;
  const tenNhom = (r: string) => (r === 'admin' ? 'Toàn quyền' : NHOM_DU_LIEU.find(n => n.ma === r)?.ten || r);

  // Chức vụ theo thứ tự cây (kèm bộ phận + độ sâu)
  const dsCV: Array<{ c: ChucVuDM; pb: string }> = [];
  const dongCoCau: any[][] = [];
  const di = (chaId: string, sau: number, da: Set<string>) => pbCon(dm, chaId).forEach((p: PhongBanDM) => {
    if (da.has(p.id)) return;
    dongCoCau.push([p.ma || stt.get(p.id) || '', `${'    '.repeat(sau)}${p.ten}`, '', '', '', '', '', '', '', p.moTa || '']);
    cvCua(p.id).forEach(c => { dsCV.push({ c, pb: p.ten }); dongCoCau.push(dongCV(c)); });
    di(p.id, sau + 1, new Set([...da, p.id]));
  });
  const dongCV = (c: ChucVuDM) => {
    const v = timVaiTro(c.viTri);
    return [
      '', '', c.ten, v ? NHAN_CAP[v.cap] : '(chưa có phân quyền)',
      v?.thuoc ? tenViTri(v.thuoc) : '',
      (v?.vaiTroCu || []).map(tenNhom).join(', '),
      soNV(c) || '', soTK(c.viTri) || '', c.viTri, c.moTa || v?.moTa || '',
    ];
  };
  di('', 0, new Set());
  const chung = cvCua('');
  if (chung.length) {
    dongCoCau.push(['', 'Chức vụ dùng chung', '', '', '', '', '', '', '', '']);
    chung.forEach(c => { dsCV.push({ c, pb: 'Chức vụ dùng chung' }); dongCoCau.push(dongCV(c)); });
  }

  const wb = XLSX.utils.book_new();
  const ngay = new Date();

  // 1. Cơ cấu
  const ws1 = XLSX.utils.aoa_to_sheet([
    [`CƠ CẤU TỔ CHỨC & PHÂN QUYỀN — xuất ngày ${ngay.toLocaleDateString('vi-VN')}`],
    [],
    ['STT', 'Bộ phận', 'Chức vụ', 'Cấp', 'Báo cáo cho', 'Nhóm quyền dữ liệu', 'Nhân viên', 'Tài khoản', 'Mã vị trí', 'Mô tả'],
    ...dongCoCau,
  ]);
  ws1['!cols'] = [{ wch: 8 }, { wch: 34 }, { wch: 32 }, { wch: 18 }, { wch: 28 }, { wch: 28 }, { wch: 10 }, { wch: 10 }, { wch: 28 }, { wch: 40 }];
  ws1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];
  XLSX.utils.book_append_sheet(wb, ws1, 'CoCau');

  // 2. Màn hình được vào
  const tabs = Object.keys(TEN_TAB).filter(t => !BO_QUA_TAB.has(t));
  const duocVao = (v: VaiTro | undefined, t: string) => {
    if (!v) return '';
    if (v.tabs === '*') return 'x';
    if (t === 'users') return v.quanLy ? 'x' : '';
    return v.tabs.includes(t) ? 'x' : '';
  };
  const ws2 = XLSX.utils.aoa_to_sheet([
    ['Bộ phận', 'Chức vụ', 'Thêm/bớt nhân viên có chức vụ', 'Chia sẻ quyền cho cấp dưới', ...tabs.map(t => TEN_TAB[t] || t)],
    ...dsCV.map(({ c, pb }) => {
      const v = timVaiTro(c.viTri);
      const ql = !v?.quanLy ? '' : v.quanLy === '*' ? 'Tất cả' : v.quanLy.map(tenViTri).join(', ');
      return [pb, c.ten, ql, v?.giaoQuyen ? 'x' : '', ...tabs.map(t => duocVao(v, t))];
    }),
  ]);
  ws2['!cols'] = [{ wch: 26 }, { wch: 30 }, { wch: 34 }, { wch: 12 }, ...tabs.map(() => ({ wch: 14 }))];
  XLSX.utils.book_append_sheet(wb, ws2, 'ManHinh');

  // 3. Bước phê duyệt
  const ws3 = XLSX.utils.aoa_to_sheet([
    ['Phân hệ', 'Bước phê duyệt', 'Mô tả', 'Chức vụ được duyệt', 'Người được chỉ định thêm'],
    ...BUOC_DUYET.map(b => {
      const cau = maTran.buoc[b.ma] || { vaiTro: b.macDinh, nguoi: [] };
      return [b.phanHe, b.ten, b.moTa || '', cau.vaiTro.map(tenViTri).join(', '), (cau.nguoi || []).map(tenNguoi).join(', ')];
    }),
    [],
    ['', 'CEO luôn được phê duyệt mọi bước.', maTran.adminDuocDuyet ? 'Admin đang được duyệt thay.' : 'Admin không được duyệt thay.'],
  ]);
  ws3['!cols'] = [{ wch: 18 }, { wch: 40 }, { wch: 50 }, { wch: 50 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, ws3, 'BuocDuyet');

  // 4. Ma trận bước × chức vụ
  const ws4 = XLSX.utils.aoa_to_sheet([
    ['Phân hệ', 'Bước phê duyệt', ...dsCV.map(({ c }) => c.ten)],
    ['', '(bộ phận)', ...dsCV.map(({ pb }) => pb)],
    ...BUOC_DUYET.map(b => {
      const vt = new Set((maTran.buoc[b.ma] || { vaiTro: b.macDinh }).vaiTro);
      return [b.phanHe, b.ten, ...dsCV.map(({ c }) => (c.viTri === 'ceo' || vt.has(c.viTri) ? 'x' : ''))];
    }),
  ]);
  ws4['!cols'] = [{ wch: 18 }, { wch: 40 }, ...dsCV.map(() => ({ wch: 16 }))];
  XLSX.utils.book_append_sheet(wb, ws4, 'MaTranDuyet');

  const p2 = (n: number) => String(n).padStart(2, '0');
  XLSX.writeFile(wb, `Co-cau-phan-quyen-${ngay.getFullYear()}${p2(ngay.getMonth() + 1)}${p2(ngay.getDate())}.xlsx`);
}
