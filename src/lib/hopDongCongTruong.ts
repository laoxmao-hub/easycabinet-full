/**
 * THỰC HIỆN HỢP ĐỒNG CHO ĐỀ NGHỊ CUNG ỨNG CÔNG TRƯỜNG (Scope thi công)
 *
 * Thay bước "Giao thầu" (đề nghị nhân công / giao khoán — subcontractRequests) và "Đặt hàng"
 * (ĐNVT / gia công công trường tự mua — supplyRequests): mỗi đơn vị / NCC được chọn có một hợp đồng
 *  - số hợp đồng tự tạo theo hệ thống quản lý hợp đồng: <stt>/<năm>/<loại>/DRACO-<mã dự án>
 *    (HĐGK giao khoán thầu phụ · HĐNC nhân công đội nhóm / công nhật · HĐMB mua bán vật tư · HĐGC gia công),
 *    stt tăng theo năm + loại trên toàn bộ collection contracts (không trùng số);
 *  - ghi vào collection contracts (loai 'ncc', trangThai 'nhap') để hiện ở Quản lý Hợp đồng và gắn phiếu chi;
 *  - tải mẫu hợp đồng chuẩn (.docx) điền sẵn hai bên, khối lượng, đơn giá, giá trị, thời gian, điều khoản thanh toán;
 *  - upload bản đã ký (scan / ảnh) → hợp đồng "Đang hiệu lực" → mới được đề nghị tạm ứng / thanh toán.
 */
import { addDoc, collection, doc, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AlignmentType, Document, Packer, Paragraph, Table, TableCell, TableRow, WidthType } from 'docx';
import { db } from './firebase';
import { CONG_TY, docTienBangChu, doan, KHONG_VIEN, o, run, slg, so, VIEN } from './bienBanNghiemThu';

export interface TepHDCT { id: string; name: string; size: number; fileId: string }
/** Hợp đồng gắn với một phiếu giao khoán / đơn đặt hàng */
export interface HopDongDon {
  so: string;
  contractId?: string;
  ten?: string;
  hieuLuc?: boolean;
  tep?: TepHDCT[];
  ngayKy?: string;
  kyBoi?: string;
  kyLuc?: string;
}

export type LoaiHDCT = 'HĐGK' | 'HĐNC' | 'HĐMB' | 'HĐGC';
export const TEN_HD_CT: Record<LoaiHDCT, string> = {
  'HĐGK': 'HỢP ĐỒNG GIAO KHOÁN', 'HĐNC': 'HỢP ĐỒNG THUÊ KHOÁN NHÂN CÔNG', 'HĐMB': 'HỢP ĐỒNG MUA BÁN', 'HĐGC': 'HỢP ĐỒNG GIA CÔNG',
};
/** Loại hợp đồng theo loại phiếu: thầu phụ → giao khoán · đội nhóm / công nhật → nhân công · cung ứng / vật tư → mua bán · gia công */
export const loaiHDCT = (loai?: string, nhomCU?: string): LoaiHDCT =>
  nhomCU === 'gia_cong' ? 'HĐGC' : loai === 'thau_phu' ? 'HĐGK' : loai === 'doi_nhom' || loai === 'cong_nhat' ? 'HĐNC' : 'HĐMB';

/** Số hợp đồng tiếp theo theo năm + loại (đọc toàn bộ contracts; daDung: số vừa cấp trong cùng lần lập) */
export async function soHDTiep(ma: LoaiHDCT, projectCode: string, daDung: string[] = [], ngay = new Date()): Promise<string> {
  const nam = String(ngay.getFullYear());
  const snap = await getDocs(collection(db, 'contracts')).catch(() => null);
  const ds = [...(snap ? snap.docs.map(d => String((d.data() as any).soHD || '')) : []), ...daDung];
  const re = new RegExp(`^(\\d+)/${nam}/${ma}/`);
  const max = ds.reduce((m, x) => { const k = x.match(re); return k ? Math.max(m, parseInt(k[1], 10)) : m; }, 0);
  return `${String(max + 1).padStart(3, '0')}/${nam}/${ma}/DRACO-${projectCode}`;
}

export interface YeuCauLapHD {
  ma: LoaiHDCT;
  projectCode: string; projectName: string;
  doiTacTen: string; doiTacCode?: string;
  giaTri: number;
  ref: { collection: 'subcontractRequests' | 'supplyRequests'; id: string; soPhieu: string; soDon: string };
  nguoi: string;
}

/** Cấp số và ghi hợp đồng (trạng thái "Đang soạn" — chờ ký) cho từng đơn vị / NCC */
export async function lapHopDong(ds: YeuCauLapHD[]): Promise<HopDongDon[]> {
  const kq: HopDongDon[] = [];
  const daDung: string[] = [];
  for (const y of ds) {
    const soHD = await soHDTiep(y.ma, y.projectCode, daDung);
    daDung.push(soHD);
    const ten = `${TEN_HD_CT[y.ma].charAt(0)}${TEN_HD_CT[y.ma].slice(1).toLowerCase()} — ${y.doiTacTen}`;
    let contractId = '';
    try {
      const r = await addDoc(collection(db, 'contracts'), {
        loai: 'ncc', soHD, tenHD: ten, ngayKy: '', doiTacCode: y.doiTacCode || '', doiTacTen: y.doiTacTen,
        projectCode: y.projectCode, projectName: y.projectName, phamVi: 'du_an',
        giaTriTruocThue: y.giaTri, vat: 0, giaTri: y.giaTri, dotTT: [], phuLuc: [], baoLanh: [], tep: [],
        trangThai: 'nhap', loaiHDCT: y.ma, nguonScope: y.ref,
        createdAt: serverTimestamp(), createdByName: y.nguoi,
      });
      contractId = r.id;
    } catch (e) { console.warn('[hợp đồng] không ghi được contracts', e); }
    kq.push({ so: soHD, ten, ...(contractId ? { contractId } : {}), hieuLuc: false, tep: [] });
  }
  return kq;
}

/** Upload bản đã ký → hợp đồng có hiệu lực */
export async function ghiHieuLuc(hd: HopDongDon, tep: TepHDCT[], ngayKy: string, nguoi: string): Promise<HopDongDon> {
  const moi: HopDongDon = { ...hd, tep, hieuLuc: true, ngayKy, kyBoi: nguoi, kyLuc: new Date().toLocaleString('vi-VN') };
  if (hd.contractId) await updateDoc(doc(db, 'contracts', hd.contractId), { trangThai: 'hieu_luc', ngayKy, tepScope: tep, kyBoi: nguoi }).catch(() => {});
  return moi;
}

/* ── Mẫu hợp đồng chuẩn (.docx) ── */
export interface DuLieuHopDong {
  ma: LoaiHDCT;
  soHD: string;
  soPhieu: string; soDon: string;
  projectCode: string; projectName: string;
  benB: string;
  benBThongTin?: { diaChi?: string; mst?: string; dienThoai?: string; taiKhoan?: string; nganHang?: string; daiDien?: string };
  dong: Array<{ maBOQ?: string; name: string; unit: string; quantity: number; donGia: number; ghiChu?: string }>;
  dieuKhoan?: { tamUng: number; thanhToan: string; soNgay: number; batDau: string; ketThuc: string };
}

const ngayVN = (d?: string) => (d ? d.split('-').reverse().join('/') : '');

export async function taoHopDongDocx(d: DuLieuHopDong): Promise<Blob> {
  const muaBan = d.ma === 'HĐMB' || d.ma === 'HĐGC';
  const tong = d.dong.reduce((a, x) => a + Math.round(x.quantity * x.donGia), 0);
  const dk = d.dieuKhoan;
  const tu = dk?.tamUng ? Math.round(tong * dk.tamUng / 100) : 0;
  const dots = '....................................................';
  const B = d.benBThongTin || {};
  const W = [6, 18, 30, 8, 10, 13, 15];
  const tieuDe = TEN_HD_CT[d.ma];
  const benA = muaBan ? 'BÊN MUA (BÊN A)' : 'BÊN GIAO KHOÁN (BÊN A)';
  const benBNhan = muaBan ? (d.ma === 'HĐGC' ? 'BÊN NHẬN GIA CÔNG (BÊN B)' : 'BÊN BÁN (BÊN B)') : 'BÊN NHẬN KHOÁN (BÊN B)';

  const dauTrang = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ children: [
      o(`${CONG_TY}\n-------------\nSố: ${d.soHD}`, 45, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
      o('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM\nĐộc lập - Tự do - Hạnh phúc\n-------------', 55, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }),
    ] })],
  });
  const bang = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: ['STT', 'Mã hạng mục', muaBan ? 'Tên hàng hoá / quy cách' : 'Nội dung công việc', 'ĐVT', 'Khối lượng', 'Đơn giá (đ)', 'Thành tiền (đ)'].map((t, i) => o(t, W[i], { bold: true, align: AlignmentType.CENTER })) }),
      ...d.dong.map((x, i) => new TableRow({ children: [
        o(String(i + 1), W[0], { align: AlignmentType.CENTER }), o(x.maBOQ || '', W[1]), o(x.ghiChu ? `${x.name}\n${x.ghiChu}` : x.name, W[2]), o(x.unit, W[3], { align: AlignmentType.CENTER }),
        o(slg(x.quantity), W[4], { align: AlignmentType.RIGHT }), o(so(x.donGia), W[5], { align: AlignmentType.RIGHT }), o(so(Math.round(x.quantity * x.donGia)), W[6], { align: AlignmentType.RIGHT }),
      ] })),
      new TableRow({ children: [
        new TableCell({ columnSpan: 6, borders: { top: VIEN, bottom: VIEN, left: VIEN, right: VIEN }, margins: { top: 40, bottom: 40, left: 60, right: 60 },
          children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run('TỔNG GIÁ TRỊ HỢP ĐỒNG', { bold: true, size: 20 })] })] }),
        o(so(tong), W[6], { align: AlignmentType.RIGHT, bold: true }),
      ] }),
    ],
  });
  const ky = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ children: [o('ĐẠI DIỆN BÊN A\n(Ký, ghi rõ họ tên, đóng dấu)', 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 }), o('ĐẠI DIỆN BÊN B\n(Ký, ghi rõ họ tên, đóng dấu nếu có)', 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 })] }),
      new TableRow({ children: [o('\n\n\n\n\n', 50, { vien: false }), o('\n\n\n\n\n', 50, { vien: false })] }),
      new TableRow({ children: [o('', 50, { vien: false }), o(B.daiDien || '', 50, { bold: true, align: AlignmentType.CENTER, vien: false, size: 22 })] }),
    ],
  });
  void KHONG_VIEN;
  const dieu = (so: number, ten: string) => doan([run(`ĐIỀU ${so}. ${ten}`, { bold: true })], { before: 160, after: 60 });
  const g = (t: string) => doan(`- ${t}`, { after: 40 });

  const doc = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 900 } } },
      children: [
        dauTrang,
        doan(tieuDe, { align: AlignmentType.CENTER, bold: true, size: 32, before: 240, after: 40 }),
        doan(`Số: ${d.soHD}`, { align: AlignmentType.CENTER, bold: true, after: 40 }),
        doan(`(Theo đề nghị ${d.soPhieu} đã được Trưởng BP dự án và CEO phê duyệt — mã đơn ${d.soDon})`, { align: AlignmentType.CENTER, italics: true, after: 160 }),
        doan('- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015;', { italics: true, after: 20 }),
        doan(muaBan ? '- Căn cứ Luật Thương mại số 36/2005/QH11;' : '- Căn cứ Luật Xây dựng số 50/2014/QH13 và các văn bản sửa đổi, bổ sung;', { italics: true, after: 20 }),
        doan(`- Căn cứ nhu cầu thi công công trình ${d.projectCode} — ${d.projectName} và khả năng của hai bên.`, { italics: true, after: 120 }),
        doan(`Hôm nay, ngày ..... tháng ..... năm 20....., tại ${dots}, chúng tôi gồm:`, { after: 120 }),
        doan([run(`${benA}: `, { bold: true }), run(CONG_TY, { bold: true })]),
        doan(`   Địa chỉ: ${dots}${dots}`), doan(`   Mã số thuế: ${dots}      Điện thoại: ${dots}`),
        doan(`   Đại diện: ${dots}      Chức vụ: Giám đốc`, { after: 120 }),
        doan([run(`${benBNhan}: `, { bold: true }), run(d.benB, { bold: true })]),
        doan(`   Địa chỉ: ${B.diaChi || dots + dots}`), doan(`   Mã số thuế / CCCD: ${B.mst || dots}      Điện thoại: ${B.dienThoai || dots}`),
        doan(`   Tài khoản: ${B.taiKhoan || dots}      tại ngân hàng: ${B.nganHang || dots}`),
        doan(`   Đại diện: ${B.daiDien || dots}      Chức vụ: ${dots}`, { after: 120 }),
        doan('Hai bên thống nhất ký kết hợp đồng với các điều khoản sau:', { after: 60 }),

        dieu(1, muaBan ? 'HÀNG HOÁ, SỐ LƯỢNG, ĐƠN GIÁ' : 'NỘI DUNG, KHỐI LƯỢNG CÔNG VIỆC, ĐƠN GIÁ'),
        doan(muaBan ? `Bên A đồng ý mua, Bên B đồng ý bán hàng hoá cho công trình ${d.projectCode} — ${d.projectName} như sau:` : `Bên A giao, Bên B nhận thực hiện các công việc tại công trình ${d.projectCode} — ${d.projectName} như sau:`, { after: 80 }),
        bang,
        dieu(2, 'GIÁ TRỊ HỢP ĐỒNG'),
        g(`Tổng giá trị hợp đồng (tạm tính theo khối lượng): ${so(tong)} đồng.`),
        g(`Bằng chữ: ${docTienBangChu(tong)}.`),
        g(muaBan ? 'Giá trên đã bao gồm chi phí vận chuyển, bốc xếp đến chân công trình (trừ khi có thoả thuận khác).' : 'Giá trị thanh toán thực tế theo khối lượng nghiệm thu hoàn thành nhân đơn giá hợp đồng; phát sinh (nếu có) được hai bên xác nhận bằng văn bản.'),
        dieu(3, muaBan ? 'THỜI GIAN, ĐỊA ĐIỂM GIAO HÀNG' : 'THỜI GIAN THỰC HIỆN'),
        g(dk?.soNgay ? `${muaBan ? 'Giao hàng trong' : 'Thời gian thực hiện'}: ${dk.soNgay} ngày${dk.batDau ? `, từ ngày ${ngayVN(dk.batDau)}` : ''}${(dk.ketThuc) ? ` đến ngày ${ngayVN(dk.ketThuc)}` : ''}.` : `${muaBan ? 'Thời gian giao hàng' : 'Thời gian thực hiện'}: ${dots}`),
        g(`Địa điểm: công trình ${d.projectName || d.projectCode}.`),
        dieu(4, 'TẠM ỨNG VÀ THANH TOÁN'),
        g(dk?.tamUng ? `Tạm ứng ${dk.tamUng}% giá trị hợp đồng = ${so(tu)} đồng sau khi hợp đồng được ký kết.` : 'Tạm ứng: không / theo thoả thuận.'),
        g(`Điều khoản thanh toán: ${dk?.thanhToan || dots}.`),
        g(muaBan ? 'Hồ sơ thanh toán: đề nghị thanh toán, biên bản giao nhận hàng hoá có ký xác nhận, hoá đơn (nếu có).' : 'Hồ sơ thanh toán: đề nghị thanh toán, biên bản nghiệm thu khối lượng có ký xác nhận của CHT / Giám sát.'),
        g('Hình thức thanh toán: chuyển khoản vào tài khoản của Bên B nêu trên.'),
        dieu(5, muaBan ? 'GIAO NHẬN, CHẤT LƯỢNG HÀNG HOÁ' : 'NGHIỆM THU, CHẤT LƯỢNG'),
        g(muaBan ? 'Hàng hoá đúng chủng loại, quy cách, mới 100%; hai bên kiểm đếm và lập biên bản giao nhận tại công trình.' : 'Bên B thi công đúng bản vẽ, tiêu chuẩn kỹ thuật và chỉ dẫn của Bên A; nghiệm thu theo từng phần / toàn bộ bằng biên bản có ký xác nhận.'),
        g(muaBan ? 'Hàng không đạt yêu cầu Bên B phải đổi trả trong vòng 03 ngày kể từ khi nhận thông báo.' : 'Hạng mục không đạt yêu cầu Bên B phải sửa chữa, làm lại bằng chi phí của mình.'),
        dieu(6, 'TRÁCH NHIỆM CỦA CÁC BÊN'),
        g(muaBan ? 'Bên A: nhận hàng, thanh toán đúng hạn theo Điều 4.' : 'Bên A: bàn giao mặt bằng, cung cấp bản vẽ, nghiệm thu và thanh toán đúng hạn theo Điều 4.'),
        g(muaBan ? 'Bên B: giao hàng đúng số lượng, chất lượng, thời gian; cung cấp chứng từ, hoá đơn hợp lệ.' : 'Bên B: tự chịu trách nhiệm về nhân lực, an toàn lao động, vệ sinh môi trường; tuân thủ nội quy công trường; bảo đảm tiến độ.'),
        g('Bên vi phạm thời gian / chất lượng chịu phạt theo thoả thuận của hai bên (tối đa 8% giá trị phần vi phạm).'),
        dieu(7, 'ĐIỀU KHOẢN CHUNG'),
        g('Hai bên cam kết thực hiện đúng các điều khoản đã thoả thuận; tranh chấp được giải quyết bằng thương lượng, không thành thì đưa ra Toà án có thẩm quyền.'),
        g('Hợp đồng có hiệu lực kể từ ngày ký. Hợp đồng được lập thành 02 bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.'),
        doan('', { after: 200 }),
        ky,
      ],
    }],
  });
  return Packer.toBlob(doc);
}

export async function taiMauHopDong(d: DuLieuHopDong) {
  const blob = await taoHopDongDocx(d);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `HD-${d.soHD.replace(/Đ/g, 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-')}.docx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

/** Thông tin NCC trong Danh mục (để điền phần Bên B) */
export async function thongTinBenB(ten: string): Promise<{ code: string; info: DuLieuHopDong['benBThongTin'] }> {
  try {
    const s = await getDocs(collection(db, 'suppliers'));
    const t = s.docs.map(d => d.data() as any).find(x => String(x.name || '').trim().toLowerCase() === ten.trim().toLowerCase());
    if (!t) return { code: '', info: {} };
    return { code: t.supplierCode || t.code || '', info: { diaChi: t.address || t.diaChi || '', mst: t.taxCode || t.mst || '', dienThoai: t.phone || t.dienThoai || '', taiKhoan: t.soTaiKhoan || '', nganHang: t.nganHang || '', daiDien: t.contactPerson || t.daiDien || '' } };
  } catch { return { code: '', info: {} }; }
}
