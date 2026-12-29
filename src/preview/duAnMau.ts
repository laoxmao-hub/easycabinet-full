/**
 * DỰ ÁN MẪU CHUẨN — KCI_BTDK · Biệt thự Đảo Kim Cương
 *
 * Một dự án duy nhất đi đủ các bước của quy trình Draco ERP, số liệu khớp nhau
 * giữa các phân hệ (mã dự án, mã WBS, mã vật tư, số lượng, ngày tháng):
 *
 *  1. Kinh doanh     Khách hàng KCI → hợp đồng 1,25 tỷ
 *  2. Dự án          Khai báo dự án → BOQ 12 dòng theo WBS → chốt WBS 18/09
 *                    Hồ sơ thiết kế, shop drawing, spec · timeline 8 mốc
 *  3. Kỹ thuật       Bóc tách 10 cấu kiện, BOM, hồ sơ SX chính thức
 *                    (9 cấu kiện đã phát hành, quầy bar phát sinh còn chờ sửa)
 *  4. Sản xuất       Đơn hàng SX 21/09 → bắt đầu SX 03/10
 *  5. Cung ứng       ĐNCC 001 (duyệt) → ĐNMH (CEO duyệt) → RFQ → 3 PO → nhận hàng
 *                    → xuất kho cho dự án · ĐNCC 002 phát sinh đang chờ duyệt
 *  6. Kho            Tồn đầu kỳ · nhập theo PO · xuất dự án · xuất xưởng (vật tư chung)
 *                    cấp phát và thu hồi CCDC · đề nghị xuất · kiểm kê
 *  7. Xưởng & QC     Đợt 1 tủ bếp: 4 khâu QC đạt → đóng gói → lên hàng → đã giao
 *                    Đợt 2 tủ áo: đang ở khâu hoàn thiện (có 1 lỗi sơn đã sửa)
 *                    Vách tivi: còn 1 tấm lỗi sơn chưa khắc phục
 *  8. Thi công       Nhân sự, nhật ký 5 ngày, tiến độ lắp đặt theo WBS
 *  9. Tài chính      Ngân sách · 4 ĐNTT ở các trạng thái · thu chi · KPI chất lượng
 *
 * Nạp SAU khối dọn dữ liệu nên luôn có mặt, kể cả khi tắt dữ liệu mẫu cũ.
 */
import { seedDoc, store, ts } from './store';
import { PREVIEW_UID } from './mockAuth';
import { vietTatCongViec } from '../lib/projectCodes';

type FileKT = (ten: string, tieuDe: string[], co?: number) => any;
type File3D = (ten: string, nhan: string) => any;

/* ── Hằng số ── */
const MA = 'KCI_BTDK';
const TEN = 'Biệt thự Đảo Kim Cương';
const CFG = 'cfg_kci_btdk';
const KH = { ma: 'KCI', ten: 'Công ty TNHH Đầu tư Kim Cương' };

const NGUOI = {
  ceo: 'Trần Minh Quân', gdsx: 'Lê Hoàng Phúc', sale: 'Phạm Thu Hà', pm: 'Vũ Đức Thắng',
  kh: 'Bùi Thị Lan', kt: 'Ngô Quang Vinh', kt1: 'Hoàng Văn Nam', qd: 'Phạm Văn Dũng',
  qcm: 'Nguyễn Thanh Tùng', qc: 'Lê Quang Huy', sx: 'Trần Văn Bình', mh: 'Trần Thị Bích',
  mh1: 'Mai Văn Toàn', ketoan: 'Nguyễn Thị Hương', kho: 'Đặng Văn Tài', admin: 'Nguyễn Văn An',
};

/** Mốc thời gian theo giờ Việt Nam */
const luc = (ngay: string, gio = '09:00') => new Date(`${ngay}T${gio}:00+07:00`);
const T = (ngay: string, gio?: string) => ts(luc(ngay, gio));
const ISO = (ngay: string, gio?: string) => luc(ngay, gio).toISOString();
const VN = (ngay: string) => ngay.split('-').reverse().join('/');

/* ── Vật tư dùng trong dự án (mã có thật trong Danh Mục Vật Tư) ── */
const VT = {
  mdf: { materialCode: 'VCN-MDF-MR-18-MEL-1M', materialName: 'VCN MDF chống ẩm 18mm – phủ Melamine 1 mặt', unit: 'Tấm' },
  banLe: { materialCode: 'PK-BLGC-T-NIK', materialName: 'PK Bản lề bật giảm chấn | Thẳng – cánh trùm ngoài | Mạ niken bóng', unit: 'Cái' },
  rayBi: { materialCode: 'PK-RTB3-450-KEM', materialName: 'PK Ray bi 3 tầng | 450 mm | Mạ kẽm / không phủ', unit: 'Bộ' },
  chiCanh: { materialCode: 'VTP-CHPV-05x22-PVCE', materialName: 'VTP Chỉ cạnh nhựa PVC | Dày 0,5 mm × Bản 22 mm – ván 17–18 mm | Nhựa PVC', unit: 'Mét' },
  sonLot: { materialCode: 'VTP-SOLO-5L-TR', materialName: 'VTP Sơn lót PU | 5 L | Trong / không màu', unit: 'Lít' },
  keo: { materialCode: 'VTP-KEEV-TR-NA', materialName: 'VTP Keo dán cạnh EVA | Trong | Không áp dụng', unit: 'Kg' },
  mayCua: { materialCode: 'CCDC-MCDT-165-D220', materialName: 'CCDC Máy cưa đĩa cầm tay | Lưỡi Ø165 | Điện 220V – 1 pha', unit: 'Cái' },
  mayKhoan: { materialCode: 'CCDC-MKPI-18-PIN', materialName: 'CCDC Máy khoan pin | 18V | Dùng pin sạc', unit: 'Cái' },
};
type MaVT = keyof typeof VT;
const NHOM_KT: Record<MaVT, string> = {
  mdf: 'VÁN_CÔNG_NGHIỆP', banLe: 'PHỤ_KIỆN', rayBi: 'PHỤ_KIỆN', chiCanh: 'VẬT_TƯ_PHỤ',
  sonLot: 'VẬT_TƯ_PHỤ', keo: 'VẬT_TƯ_PHỤ', mayCua: 'CÔNG_CỤ_DỤNG_CỤ', mayKhoan: 'CÔNG_CỤ_DỤNG_CỤ',
};

/* ── Cấu kiện sản xuất (đầu mục BOQ của bộ phận Nhà máy) ──
 * dot: 1 = tủ bếp (đã giao), 2 = tủ áo (đang hoàn thiện), 3 = vách tivi (lỗi sơn tồn)
 */
const CAU_KIEN = [
  { ma: 'KB-T01', ten: 'Thùng tủ bếp dưới 900', cum: 'Bếp', loai: 'Thùng', sl: 3, w: 900, d: 560, h: 720, wbs: '01.01', dot: 1,
    dm: { mdf: 1.6, banLe: 4, chiCanh: 6 } },
  { ma: 'KB-T02', ten: 'Thùng tủ bếp dưới 600 ngăn kéo', cum: 'Bếp', loai: 'Thùng', sl: 3, w: 600, d: 560, h: 720, wbs: '01.01', dot: 1,
    dm: { mdf: 1.2, rayBi: 3, chiCanh: 5 } },
  { ma: 'KB-C01', ten: 'Cánh tủ bếp dưới sơn mờ', cum: 'Bếp', loai: 'Cánh', sl: 9, w: 447, d: 18, h: 715, wbs: '01.01', dot: 1,
    dm: { mdf: 0.3, sonLot: 0.2, chiCanh: 2.4 } },
  { ma: 'KB-T03', ten: 'Thùng tủ bếp trên', cum: 'Bếp', loai: 'Thùng', sl: 5, w: 800, d: 350, h: 700, wbs: '01.02', dot: 1,
    dm: { mdf: 0.9, banLe: 2, chiCanh: 4 } },
  { ma: 'KB-C02', ten: 'Cánh tủ bếp trên sơn mờ', cum: 'Bếp', loai: 'Cánh', sl: 10, w: 397, d: 18, h: 695, wbs: '01.02', dot: 1,
    dm: { mdf: 0.25, sonLot: 0.15 } },
  { ma: 'KB-CTHT01', ten: 'Tấm hoàn thiện hông và len chân bếp', cum: 'Chi tiết hỗ trợ', loai: 'CTHT', sl: 4, w: 2400, d: 18, h: 600, wbs: '01.02', dot: 1,
    dm: { mdf: 0.5, chiCanh: 5 } },
  { ma: 'TA-T01', ten: 'Thùng tủ áo master', cum: 'Phòng ngủ master', loai: 'Thùng', sl: 2, w: 1000, d: 600, h: 2400, wbs: '02.01', dot: 2,
    dm: { mdf: 3.2, rayBi: 2, chiCanh: 12 } },
  { ma: 'TA-C01', ten: 'Cánh tủ áo master sơn mờ', cum: 'Phòng ngủ master', loai: 'Cánh', sl: 4, w: 497, d: 18, h: 2380, wbs: '02.01', dot: 2,
    dm: { mdf: 0.9, banLe: 3, sonLot: 0.4 } },
  { ma: 'VT-V01', ten: 'Tấm ốp vách tivi phòng khách', cum: 'Phòng khách', loai: 'CTHT', sl: 4, w: 1200, d: 18, h: 2400, wbs: '03.01', dot: 3,
    dm: { mdf: 1.1, sonLot: 0.35 } },
] as const;

const lam1 = (n: number) => Math.round(n * 10) / 10;

/** Nhu cầu vật tư theo BOM = định mức × số lượng cấu kiện */
const nhuCauBOM = (() => {
  const m: Partial<Record<MaVT, number>> = {};
  CAU_KIEN.forEach(c => Object.entries(c.dm).forEach(([k, v]) => {
    m[k as MaVT] = lam1((m[k as MaVT] || 0) + (v as number) * c.sl);
  }));
  return m as Record<'mdf' | 'banLe' | 'rayBi' | 'chiCanh' | 'sonLot', number>;
})();
// mdf 34.5 · banLe 34 · rayBi 13 · chiCanh 118.6 · sonLot 6.3

/* ── Tiêu chí lỗi dùng cho ghi chú QC và KPI ── */
const LOI = {
  white: 'Ngoại quan: Trầy xước',
  paint: 'Sơn phủ: không chảy sơn, da cam, vết chà nhám',
  paint2: 'Sơn phủ: Cần đúng màu với mẫu yêu cầu',
};

export function napDuAnMau(cong: { fileKT: FileKT; file3D: File3D; pdf: (dong: string[]) => string }) {
  const { fileKT, file3D, pdf } = cong;

  /* ================================================================
     1. KINH DOANH — khách hàng, tài khoản cổng khách hàng
     ================================================================ */
  seedDoc('customerProfiles', 'cp_kci', {
    customerCode: KH.ma, name: KH.ten, taxCode: '0316889012',
    contactPerson: 'Ông Nguyễn Hữu Phước', phone: '0903 668 979',
    email: 'phuoc.nguyen@kimcuong.vn', address: 'Đảo Kim Cương, P. Bình Trưng Tây, TP. Thủ Đức, TP.HCM',
    note: 'Chủ đầu tư biệt thự Đảo Kim Cương — hợp đồng nội thất trọn gói',
    status: 'active', createdAt: T('2026-08-05'), createdByName: NGUOI.sale,
  });
  seedDoc('customers', 'cus_kci', {
    name: 'Chủ đầu tư Đảo Kim Cương', loginId: 'kimcuong', loginPass: 'demo1234', type: 'customer',
    projects: [{ code: MA, subCodes: [] }], createdAt: T('2026-08-16'),
  });

  /* ================================================================
     2. QUẢN LÝ DỰ ÁN — khai báo, BOQ/WBS, hồ sơ, timeline
     ================================================================ */
  seedDoc('projectConfigs', CFG, {
    projectName: TEN, projectCode: MA, projectOrder: 1, customerCode: KH.ma,
    isCompleted: false, completedAt: null,
    diaDiem: 'Đảo Kim Cương, P. Bình Trưng Tây, TP. Thủ Đức, TP.HCM',
    giaTriHopDong: 1250000000, soHopDongKH: '01/2026/HĐKT/DRACO-KCI_BTDK', giaTriTuHopDong: true,
    ngayBatDau: '2026-08-15', ngayKetThuc: '2026-12-15',
    createdAt: T('2026-08-15'), createdBy: PREVIEW_UID, createdByName: NGUOI.pm,
    wbsChotBoi: NGUOI.pm, wbsChotLuc: '18/09/2026',
    donHangSXLuc: '21/09/2026', donHangSXBoi: NGUOI.kh, donHangSXNguon: 'wbs',
    sanXuatBatDauLuc: '03/10/2026', sanXuatBatDauBoi: NGUOI.kh,
    _lastModuleUpdate: T('2026-10-21'),
  });

  // BOQ: [mã WBS, tên, ĐVT, khối lượng, đơn giá, bộ phận]
  const BOQ: Array<[string, string, string, number, number, string]> = [
    ['01', 'Hệ tủ bếp', '', 0, 0, ''],
    ['01.01', 'Sản xuất tủ bếp dưới (thùng + cánh)', 'Bộ', 6, 62000000, 'nha_may'],
    ['01.02', 'Sản xuất tủ bếp trên và chi tiết hoàn thiện', 'Bộ', 5, 44000000, 'nha_may'],
    ['01.03', 'Phụ kiện bếp nhập khẩu (ray, bản lề, tay nâng)', 'Bộ', 11, 4500000, 'cong_truong'],
    ['01.04', 'Đá mặt bếp nhân tạo gốc thạch anh', 'Mét', 4.8, 9500000, 'cong_truong'],
    ['01.05', 'Lắp đặt tủ bếp tại công trình', 'Bộ', 11, 2400000, 'cong_truong'],
    ['02', 'Tủ áo phòng ngủ master', '', 0, 0, ''],
    ['02.01', 'Sản xuất tủ áo master', 'Bộ', 1, 300250000, 'nha_may'],
    ['02.02', 'Lắp đặt tủ áo master', 'Bộ', 1, 12000000, 'cong_truong'],
    ['03', 'Vách ốp tivi phòng khách', '', 0, 0, ''],
    ['03.01', 'Sản xuất tấm ốp vách tivi', 'Mét vuông', 11.5, 18500000, 'nha_may'],
    ['03.02', 'Lắp đặt vách ốp tivi', 'Mét vuông', 11.5, 1000000, 'cong_truong'],
  ];
  BOQ.forEach(([code, name, unit, quantity, unitPrice, boPhan], i) => {
    seedDoc('projectBOQ', `boq_${MA}_${i}`, {
      projectCode: MA, code, name, unit, quantity, unitPrice, boPhan,
      tat: vietTatCongViec(name), createdAt: T('2026-09-0' + (2 + Math.floor(i / 4))), createdByName: NGUOI.pm,
    });
  });

  const fileTL = (ten: string, ngay: string, nguoi: string, co = 2458000) => [{ name: ten, size: co, uploadedAt: VN(ngay), uploadedBy: nguoi }];
  ([
    ['design', 'TK-KCI_BTDK-001', 'Mặt bằng bố trí nội thất tầng 1', 'Rev.02', 'cong_truong', '01', '2026-08-28'],
    ['design', 'TK-KCI_BTDK-002', 'Mặt đứng khu bếp và đảo bếp', 'Rev.02', 'cong_truong', '01', '2026-08-28'],
    ['design', 'TK-KCI_BTDK-003', 'Mặt đứng tủ áo master và vách tivi', 'Rev.01', 'cong_truong', '02', '2026-09-02'],
    ['shop', 'SD-KCI_BTDK-001', 'Triển khai tủ bếp dưới và tủ bếp trên', 'Rev.03', 'nha_may', '01.01', '2026-09-12'],
    ['shop', 'SD-KCI_BTDK-002', 'Triển khai tủ áo master', 'Rev.01', 'nha_may', '02.01', '2026-09-20'],
    ['shop', 'SD-KCI_BTDK-003', 'Triển khai vách ốp tivi', 'Rev.01', 'nha_may', '03.01', '2026-09-24'],
  ] as const).forEach(([loai, code, name, phienBan, boPhan, maBOQ, ngay], i) => {
    seedDoc('projectDocs', `pdoc_kci_${i}`, {
      projectCode: MA, loai, code, name, phienBan, boPhan, maBOQ,
      files: fileTL(`${code}.pdf`, ngay, 'Ngô Quang Vinh'), createdAt: T(ngay), createdByName: NGUOI.kt,
    });
  });
  ([
    ['SPEC-KCI_BTDK-001', 'Cốt gỗ thùng tủ và cánh', 'MDF chống ẩm 18mm phủ Melamine', 'An Cường', '01.01'],
    ['SPEC-KCI_BTDK-002', 'Sơn hoàn thiện cánh', 'Sơn lót PU + sơn phủ bóng mờ 30%', 'AK', '01.01'],
    ['SPEC-KCI_BTDK-003', 'Phụ kiện bản lề và ray', 'Bản lề giảm chấn, ray bi 3 tầng 450mm', 'Blum', '01.03'],
    ['SPEC-KCI_BTDK-004', 'Đá mặt bếp', 'Đá thạch anh nhân tạo dày 20mm, màu trắng vân mây', 'Vicostone', '01.04'],
  ] as const).forEach(([code, name, vatLieu, thuongHieu, maBOQ], i) => {
    seedDoc('projectDocs', `pspec_kci_${i}`, {
      projectCode: MA, loai: 'spec', code, name, vatLieu, thuongHieu, maBOQ, phienBan: 'Rev.00', boPhan: 'cong_truong',
      files: fileTL(`${code}-catalogue.pdf`, '2026-09-05', NGUOI.pm, 1180000), createdAt: T('2026-09-05'), createdByName: NGUOI.pm,
    });
  });
  ([
    ['Thiết kế và duyệt bản vẽ', '01', 'cong_truong', '2026-08-15', '2026-09-05', 100],
    ['Lập BOQ và chốt WBS', '01', 'cong_truong', '2026-09-01', '2026-09-18', 100],
    ['Triển khai shop drawing và hồ sơ sản xuất', '01.01', 'nha_may', '2026-09-08', '2026-10-05', 100],
    ['Mua vật tư và phụ kiện', '01.03', 'cong_truong', '2026-09-23', '2026-10-05', 100],
    ['Sản xuất đợt 1 — tủ bếp', '01.01', 'nha_may', '2026-10-03', '2026-10-14', 100],
    ['Sản xuất đợt 2 — tủ áo và vách tivi', '02.01', 'nha_may', '2026-10-12', '2026-10-31', 60],
    ['Lắp đặt tủ bếp tại công trình', '01.05', 'cong_truong', '2026-10-16', '2026-10-30', 70],
    ['Lắp đặt tủ áo, vách tivi và bàn giao', '02.02', 'cong_truong', '2026-11-03', '2026-12-15', 0],
  ] as const).forEach(([name, maBOQ, boPhan, batDau, ketThuc, tienDo], i) => {
    seedDoc('projectTimeline', `ptl_kci_${i}`, {
      projectCode: MA, name, maBOQ, boPhan, batDau, ketThuc, tienDo, createdAt: T('2026-09-01'), createdByName: NGUOI.pm,
    });
  });

  /* ================================================================
     3. QUẢN LÝ KỸ THUẬT — bóc tách, BOM, hồ sơ SX chính thức
     ================================================================ */
  const binhLuan = (tg: string, nd: string, ngay: string, kind = 'comment') => ({ author: tg, text: nd, date: ngay, kind });
  const phan = (status: string, nguoi: string, files: any[] = [], items: any[] = [], comments: any[] = []) =>
    ({ assignee: nguoi, files, items, status, comments });
  const ngayPhatHanh: Record<number, string> = { 1: '2026-09-20', 2: '2026-10-01', 3: '2026-10-05' };
  const components: any[] = CAU_KIEN.map((c, i) => {
    const ph = ngayPhatHanh[c.dot];
    const tenKD = c.ten.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd');
    return {
      id: `cmp_kci_${i}`, code: c.ma, name: c.ten, zone: c.cum,
      materialGroup: NHOM_KT.mdf, materialCode: VT.mdf.materialCode, note: `WBS ${c.wbs} · ${c.sl} cái`,
      length: c.w, width: c.d, height: c.h, createdAt: '2026-09-10',
      drawing: phan('approved', NGUOI.kt1, [], [], [
        binhLuan(NGUOI.kt1, 'Đã dựng hình theo shop drawing, gửi trưởng kỹ thuật duyệt.', '2026-09-14'),
        binhLuan(NGUOI.kt, 'Duyệt bản vẽ, kích thước khớp BOQ.', '2026-09-15', 'approve'),
      ]),
      dossier: {
        bom: phan('approved', NGUOI.kt1, [fileKT(`BOM-${c.ma}.pdf`, [`BANG KE VAT TU - ${c.ma}`, tenKD, 'Du an KCI_BTDK'])],
          Object.entries(c.dm).map(([k, v], j) => ({ id: `bi_kci_${i}_${j}`, groupCode: NHOM_KT[k as MaVT], materialCode: VT[k as MaVT].materialCode, quantity: v, note: 'Định mức / 1 cái' })),
          [binhLuan(NGUOI.kt, 'BOM khớp bản vẽ, duyệt.', ph, 'approve')]),
        checklist: phan('approved', NGUOI.kt1, [fileKT(`CHECKLIST-${c.ma}.pdf`, [`CHECKLIST CAU KIEN - ${c.ma}`, tenKD])]),
        assembly: phan('approved', NGUOI.kt1, [fileKT(`LAPRAP-${c.ma}.pdf`, [`BAN VE LAP RAP - ${c.ma}`, tenKD])]),
        cnc: phan('approved', NGUOI.kt1, [fileKT(`CNC-${c.ma}.pdf`, [`FILE CNC NESTING - ${c.ma}`, tenKD])]),
      },
      released: { at: ph, by: NGUOI.kt },
    };
  });
  // Cấu kiện phát sinh chưa phát hành: quầy bar — để thấy bước kỹ thuật đang chờ sửa
  components.push({
    id: 'cmp_kci_qb', code: 'QB-01', name: 'Quầy bar đảo bếp (phát sinh)', zone: 'Bếp',
    materialGroup: NHOM_KT.mdf, materialCode: VT.mdf.materialCode, note: 'Phát sinh theo yêu cầu CĐT ngày 18/10',
    length: 1800, width: 600, height: 900, createdAt: '2026-10-18',
    drawing: phan('approved', NGUOI.kt1, [], [], [binhLuan(NGUOI.kt, 'Duyệt phương án quầy bar.', '2026-10-20', 'approve')]),
    dossier: {
      bom: phan('approved', NGUOI.kt1, [fileKT('BOM-QB-01.pdf', ['BANG KE VAT TU - QB-01', 'Quay bar dao bep'])],
        [{ id: 'bi_kci_qb_1', groupCode: NHOM_KT.mdf, materialCode: VT.mdf.materialCode, quantity: 2.4, note: '' }]),
      checklist: phan('in_progress', NGUOI.kt1, [], [], [binhLuan(NGUOI.kt1, 'Đã lập checklist, chờ duyệt.', '2026-10-21')]),
      assembly: phan('not_started', NGUOI.kt1),
      cnc: phan('changes_requested', NGUOI.kt1, [], [], [
        binhLuan(NGUOI.kt1, 'Nộp file nesting v1.', '2026-10-21'),
        binhLuan(NGUOI.kt, 'Chưa tính chiều vân gỗ mặt quầy, làm lại nesting.', '2026-10-22', 'reject'),
      ]),
    },
    released: { at: null, by: '' },
  });

  const kyThuat = {
    boq: { files: [{ id: 'f_kci_boq', name: 'BOQ_KCI_BTDK_rev3.xlsx', size: 92400, type: 'xlsx', uploadedAt: '2026-09-18' }], uploadedBy: NGUOI.pm, uploadedAt: '2026-09-18' },
    shopDrawings: { files: [fileKT('SHOP-KCI_BTDK.pdf', ['SHOP DRAWINGS - KCI_BTDK', 'Biet thu Dao Kim Cuong', 'Ban trien khai da duyet Rev.03'])], uploadedBy: NGUOI.kt, uploadedAt: '2026-09-12' },
    bomTam: {
      files: [{ id: 'f_kci_bomtam', name: 'BOM_tam_KCI_BTDK.xlsx', size: 48100, type: 'xlsx', uploadedAt: '2026-09-13' }],
      uploadedBy: NGUOI.kt1, uploadedAt: '2026-09-13',
      note: 'BOM tạm để mua hàng đặt trước ván MDF và ray bi.',
      items: [
        { id: 'bt_kci_1', groupCode: NHOM_KT.mdf, materialCode: VT.mdf.materialCode, quantity: 35, note: 'Cả dự án' },
        { id: 'bt_kci_2', groupCode: NHOM_KT.rayBi, materialCode: VT.rayBi.materialCode, quantity: 13, note: '' },
      ],
    },
    banVeSanXuat: {
      files: [file3D('3D-KCI_BTDK.glb', 'Tu_bep_KCI_BTDK')], uploadedBy: NGUOI.kt1, uploadedAt: '2026-09-16',
      checklist: {}, ghiChuKiem: 'Đạt — khớp shop drawing Rev.03', approvedAt: '2026-09-17', approvedBy: NGUOI.kt,
    },
    components,
  };
  // Ghép vào khoá hồ sơ dùng chung của phân hệ Kỹ thuật (giữ dự án khác nếu có)
  const kho = store.get('engineeringStore');
  const cu = kho?.get('draco-project-extras-v1');
  let tatCa: Record<string, any> = {};
  try { tatCa = cu?.value ? JSON.parse(cu.value) : {}; } catch { tatCa = {}; }
  tatCa[MA] = kyThuat;
  seedDoc('engineeringStore', 'draco-project-extras-v1', {
    key: 'draco-project-extras-v1', shared: true, updatedAt: Date.now(), value: JSON.stringify(tatCa),
  });

  // BOM vật tư (định mức theo sản phẩm) — Đề nghị vật tư và Kho đọc bảng này
  let iBom = 0;
  CAU_KIEN.forEach(c => Object.entries(c.dm).forEach(([k, v]) => {
    const vt = VT[k as MaVT];
    seedDoc('materialBOM', `bom_kci_${iBom++}`, {
      customerCode: KH.ma, projectCode: MA, productGroupCode: c.ma.split('-')[0], productCode: c.ma,
      materialCode: vt.materialCode, materialName: vt.materialName, unit: vt.unit, norm: v,
      createdAt: T(ngayPhatHanh[c.dot]),
    });
  }));

  /* ================================================================
     4 + 7. ĐƠN HÀNG SẢN XUẤT — cấu kiện, QC theo từng instance, giao nhận
     ================================================================ */
  const qc = (status: 'pass' | 'fail' | 'pending', ngay: string, notes = '', by = NGUOI.qc) =>
    ({ status, by, date: T(ngay, '10:30'), notes, photos: [] });

  CAU_KIEN.forEach((c, i) => {
    const id = `${CFG}_${c.ma}`;
    const instances = Array.from({ length: c.sl }).map((_, k) => {
      const n = k + 1;
      const inst: any = {
        id: `${c.ma}_${n}`, instanceId: `${c.ma}|${n}`, instanceIndex: n, tempLabelIndex: n, stt: n,
        cncid: `${c.ma}-${String(n).padStart(2, '0')}`, qcLogs: [], packStatus: 'none', delivered: false, qcDone: false,
      };
      if (c.dot === 1) {
        // Đợt 1: đủ 4 khâu đạt, đã đóng gói, đã giao công trình
        inst.qcWhite = qc('pass', '2026-10-06');
        inst.qcPaint = qc('pass', '2026-10-09');
        inst.qcFinish = qc('pass', '2026-10-12', '', NGUOI.qcm);
        inst.qcPack = qc('pass', '2026-10-14');
        inst.qcDone = true; inst.packStatus = 'done'; inst.delivered = true;
        inst.deliveryLogs = [{ type: 'receive', date: luc('2026-10-08', '15:00'), by: NGUOI.qd, notes: 'Nhận từ phiếu nhận #1' }];
      } else if (c.dot === 2) {
        // Đợt 2: hàng trắng + sơn đạt; cánh #2 lỗi sơn đã sửa và kiểm lại đạt; chờ kiểm hoàn thiện
        inst.qcWhite = qc('pass', '2026-10-15');
        inst.qcPaint = (c.ma === 'TA-C01' && n === 2)
          ? qc('pass', '2026-10-21', 'Kiểm lại sau khi chà và sơn lại vết chảy sơn — đạt')
          : qc('pass', '2026-10-18');
        inst.qcFinish = qc('pending', '2026-10-22');
      } else {
        // Vách tivi: tấm #3 lỗi sơn sai màu, chưa khắc phục
        inst.qcWhite = qc('pass', '2026-10-16');
        inst.qcPaint = n === 3
          ? qc('fail', '2026-10-20', 'Sai tông màu so với mẫu duyệt, cần sơn lại toàn tấm')
          : qc('pass', '2026-10-20');
      }
      return inst;
    });
    seedDoc(`projectConfigs/${CFG}/modules`, id, {
      id, configId: CFG, stt: i + 1, sortIndex: i + 1,
      projectName: TEN, projectCode: MA, cluster: c.cum, moduleCode: c.ma, displayName: c.ten,
      quantity: c.sl, width: c.w, depth: c.d, height: c.h,
      material: c.loai === 'Cánh' ? 'MDF chống ẩm sơn PU bóng mờ' : 'MDF chống ẩm phủ Melamine',
      classification: c.loai, unit: 'Cái', area: c.cum, maWBS: c.wbs,
      status: c.dot === 1 ? 'Giao Nhận - Đã nhận' : 'active',
      statusHistory: c.dot === 1 ? [`Giao Nhận - Đã nhận|${luc('2026-10-08', '15:00').getTime()}`] : [],
      ownerId: PREVIEW_UID, createdAt: T('2026-09-21'), moduleType: 'normal',
      receivedQuantity: c.dot === 1 ? c.sl : 0, shippedQuantity: c.dot === 1 ? c.sl : 0,
      accessories: [], instances,
    });
  });

  const dongGiaoNhan = (c: typeof CAU_KIEN[number]) => ({
    id: `${CFG}_${c.ma}`, moduleCode: c.ma, name: c.ten, quantity: c.sl, totalQty: c.sl, cluster: c.cum,
    projectCode: MA, projectName: TEN, width: c.w, depth: c.d, height: c.h, unit: 'Cái',
    subType: c.loai === 'CTHT' ? 'kienCTHT' : 'kienModule',
  });
  // Giao nhận chuyển bước: xưởng 2 nhận toàn bộ cấu kiện đợt 1 sau khâu hàng trắng
  seedDoc('shipping_orders', 'so_kci_1', {
    type: 'receive', sequenceNumber: 1, projectCode: MA, projectName: TEN, status: 'completed',
    createdAt: T('2026-10-08', '08:00'), completedAt: T('2026-10-08', '15:00'),
    createdBy: PREVIEW_UID, createdByName: NGUOI.qd,
    items: CAU_KIEN.filter(c => c.dot === 1).map(dongGiaoNhan),
  });
  // Phiếu chuyển đợt 2 sang xưởng hoàn thiện đang mở
  seedDoc('shipping_orders', 'so_kci_2', {
    type: 'ship', sequenceNumber: 2, projectCode: MA, projectName: TEN, status: 'pending',
    createdAt: T('2026-10-22', '08:30'), createdBy: PREVIEW_UID, createdByName: NGUOI.qd,
    items: CAU_KIEN.filter(c => c.dot === 2).map(c => ({ ...dongGiaoNhan(c), checkedQty: 0 })),
  });

  // Phiếu QC đang chờ: hoàn thiện tủ áo master (từng cái một).
  // App tự đóng phiếu chờ kiểm khi qua ngày, nên phiếu mẫu lấy ngày mở bản demo.
  const homNay = new Date(); homNay.setHours(8, 30, 0, 0);
  seedDoc('qc_tickets', 'qct_kci_1', {
    name: `QC Hoàn thiện — ${MA} — tủ áo master`, stage: 'finish', status: 'pending',
    createdAt: ts(homNay), createdBy: NGUOI.qd, projectCode: MA,
    modules: CAU_KIEN.filter(c => c.dot === 2).flatMap(c => Array.from({ length: c.sl }, (_, k) => ({
      id: `${CFG}_${c.ma}_${k + 1}`, moduleId: `${CFG}_${c.ma}`, moduleCode: c.ma, name: `${c.ten} #${k + 1}/${c.sl}`,
      instanceIndex: k + 1, quantity: 1, projectCode: MA, cluster: c.cum, status: 'pending',
    }))),
  });

  /* ── Đóng gói & lên hàng đợt 1 ── */
  const kien: any[] = [];
  CAU_KIEN.filter(c => c.dot === 1).forEach(c => {
    for (let n = 1; n <= c.sl; n++) {
      kien.push({
        id: `${CFG}_${c.ma}_${n - 1}`, name: c.sl > 1 ? `${c.ma} #${n}/${c.sl}` : c.ma,
        rawQR: c.sl > 1 ? `${c.ma}|${n}` : c.ma, projectName: TEN, cluster: c.cum,
        subType: c.loai === 'CTHT' ? 'kienCTHT' : 'kienModule', quantity: 1,
        packed: true, packedQty: 1, packStatus: 'done', packedAt: T('2026-10-13', '16:00'), packedBy: NGUOI.sx,
        loaded: true, loadedPklCode: 'PKL-KCI-01', loadedPklId: 'pkl_kci_01', loadedBy: NGUOI.qd,
        w: String(c.w), d: String(c.d), h: String(c.h), instanceIndex: n, totalInstances: c.sl,
        weight: Math.round((c.w * c.h * c.d) / 1e7 * 0.75 * 10) / 10 || 6,
        accessories: [],
      });
    }
  });
  kien.push({
    id: 'pk_kci_phukien', name: 'Kiện phụ kiện bếp — bản lề, ray, tay nâng', projectName: TEN, cluster: 'Phụ kiện',
    subType: 'kienPhuKien', quantity: 1, packed: true, packedQty: 1, packStatus: 'done',
    packedAt: T('2026-10-14', '09:00'), packedBy: NGUOI.sx, loaded: true, loadedPklCode: 'PKL-KCI-01', loadedPklId: 'pkl_kci_01',
    weight: 14, accessories: [
      { name: 'Bản lề giảm chấn Blum', quantity: 22, checked: true },
      { name: 'Ray bi 3 tầng 450', quantity: 9, checked: true },
    ],
  });
  seedDoc('packing', 'pk_kci_01', {
    title: 'Đợt 1 — Tủ bếp Đảo Kim Cương', projectCode: MA, isCompleted: true, ownerId: PREVIEW_UID,
    createdAt: T('2026-10-13', '08:00'), formTemplate: 'mau1',
    labelProjectName: TEN, labelProjectCode: MA, labelSupplierName: 'Draco Design & Build', items: kien,
  });
  seedDoc('loading', 'pkl_kci_01', {
    pklCode: 'PKL-KCI-01', projectId: CFG, projectCodes: [MA], projectName: TEN,
    vehicleInfo: '51D-482.36', driverName: 'Nguyễn Văn Hậu', note: 'Giao tại công trình trước 8h, có xe nâng hỗ trợ',
    status: 'closed', createdBy: NGUOI.qd, createdByEmail: 'dung.pham@easycabinet.vn',
    createdAt: T('2026-10-15', '06:30'), packageIds: kien.map(k => k.id), overallImages: [],
    scanQRItems: kien.map(k => ({
      id: k.id, name: k.name, cluster: k.cluster, subType: k.subType, rawQR: k.rawQR || k.name,
      projectCode: MA, projectName: TEN,
    })),
  });
  kien.forEach((k, i) => seedDoc('loading_histories', `lh_kci_${i}`, {
    packageId: k.id, packageName: k.name, pklId: 'pkl_kci_01', pklCode: 'PKL-KCI-01',
    loadedBy: NGUOI.qd, loadedAt: T('2026-10-15', '07:00'), verificationImages: [],
    projectCode: MA, projectName: TEN, rawQrData: k.rawQR || k.name,
  }));

  /* ================================================================
     5. CHUỖI CUNG ỨNG — ĐNCC → ĐNMH → RFQ → PO → nhận hàng
     ================================================================ */
  // Tồn kho lúc lập ĐNCC (sau phiếu tồn đầu kỳ 01/09)
  const TON_DAU = { mdf: 6, banLe: 40, rayBi: 0, chiCanh: 150, sonLot: 2, keo: 25, mayCua: 4, mayKhoan: 3 };
  const dongDNCC = (k: 'mdf' | 'banLe' | 'rayBi' | 'chiCanh' | 'sonLot') => {
    const nc = nhuCauBOM[k];
    const cap = Math.min(nc, TON_DAU[k]);
    return { ...VT[k], brand: k === 'mdf' ? 'An Cường' : k === 'sonLot' ? 'AK' : k === 'chiCanh' ? '' : 'Blum',
      slBom: nc, nhuCau: nc, tonKho: TON_DAU[k], capTuKho: lam1(cap), phaiMua: lam1(nc - cap) };
  };
  const dncc1 = (['mdf', 'banLe', 'rayBi', 'chiCanh', 'sonLot'] as const).map(dongDNCC);
  seedDoc('supplyRequests', 'sr_kci_1', {
    soPhieu: 'DNCC-KCI_BTDK-001', projectCode: MA, projectName: TEN,
    status: 'approved', duyetBoi: NGUOI.gdsx, duyetLuc: T('2026-09-24', '10:00'),
    approvedAt: T('2026-09-24', '10:00'), approvedByName: NGUOI.gdsx,
    createdAt: T('2026-09-23', '14:00'), createdByName: NGUOI.kh, items: dncc1,
  });
  // Phát sinh: thay tấm vách lỗi sơn + quầy bar — đang chờ GĐ sản xuất duyệt
  seedDoc('supplyRequests', 'sr_kci_2', {
    soPhieu: 'DNCC-KCI_BTDK-002', projectCode: MA, projectName: TEN, status: 'pending',
    createdAt: T('2026-10-22', '16:00'), createdByName: NGUOI.kh,
    ghiChu: 'Phát sinh: làm lại tấm vách VT-V01 #3 và quầy bar QB-01',
    items: [
      { ...VT.mdf, brand: 'An Cường', slBom: 3.5, nhuCau: 3.5, tonKho: 0.5, capTuKho: 0.5, phaiMua: 3 },
      { ...VT.sonLot, brand: 'AK', slBom: 0.6, nhuCau: 0.6, tonKho: 0.7, capTuKho: 0.6, phaiMua: 0 },
    ],
  });

  const NCC = {
    van: { supplierCode: 'NCC-VANHP', supplierName: 'Công ty Ván Hoàng Phát' },
    blum: { supplierCode: 'NCC-BLUM', supplierName: 'Đại lý Blum Việt Nam' },
    son: { supplierCode: 'NCC-SONAK', supplierName: 'Sơn AK Miền Nam' },
  };
  // ĐNMH: mua phần còn thiếu, làm tròn theo quy cách bán (tấm / bộ / thùng 5 lít)
  const MUA = [
    { k: 'mdf' as const, sl: 29, ncc: NCC.van, gia: 452000, bg: [[NCC.van, 452000], [NCC.son, 0]] },
    { k: 'rayBi' as const, sl: 13, ncc: NCC.blum, gia: 185000, bg: [[NCC.blum, 185000], [NCC.van, 196000]] },
    { k: 'sonLot' as const, sl: 5, ncc: NCC.son, gia: 92000, bg: [[NCC.son, 92000]] },
  ];
  seedDoc('purchaseRequests', 'pr_kci_1', {
    soPhieu: 'DNMH-KCI_BTDK-001', projectCode: MA, projectName: TEN, status: 'received',
    soPO: ['PO-KCI_BTDK-NCC-VANHP-01', 'PO-KCI_BTDK-NCC-BLUM-02', 'PO-KCI_BTDK-NCC-SONAK-03'],
    soDonHang: 'PO-KCI_BTDK-NCC-VANHP-01, PO-KCI_BTDK-NCC-BLUM-02, PO-KCI_BTDK-NCC-SONAK-03',
    ngayGiaoDuKien: '2026-10-02', ngayGiaoNCC: { 'NCC-VANHP': '2026-10-01', 'NCC-BLUM': '2026-10-02', 'NCC-SONAK': '2026-10-02' },
    ngayPhatHanh: T('2026-09-27', '10:00'), phatHanhBoi: NGUOI.mh,
    duyetBoi: NGUOI.ceo, duyetLuc: T('2026-09-28', '09:00'),
    ngayVeKho: T('2026-10-02', '16:00'),
    createdAt: T('2026-09-25', '09:00'), createdByName: NGUOI.mh1,
    items: MUA.map(m => ({
      ...VT[m.k], brand: m.k === 'mdf' ? 'An Cường' : m.k === 'rayBi' ? 'Blum' : 'AK',
      quantity: m.sl, daNhan: m.sl, soPhieuDN: 'DNCC-KCI_BTDK-001', chonNCC: m.ncc.supplierCode, donGia: m.gia,
      ghiChu: m.k === 'sonLot' ? 'Mua tròn 1 thùng 5 lít' : m.k === 'mdf' ? 'Làm tròn lên 29 tấm' : '',
      baoGia: m.bg.filter(([, g]) => (g as number) > 0).map(([n, g]) => ({ ...(n as any), donGia: g })),
    })),
  });
  seedDoc('rfqRequests', 'rfq_kci_1', {
    soPhieu: 'RFQ-KCI_BTDK-001', projectCode: MA, hanBaoGia: '2026-09-27', status: 'sent',
    suppliers: [NCC.van, NCC.blum, NCC.son].map(n => ({ ...n, guiLuc: T('2026-09-25', '11:00') })),
    items: MUA.map(m => ({ ...VT[m.k], projectCode: MA, soPhieuDN: 'DNCC-KCI_BTDK-001', quantity: m.sl })),
    createdAt: T('2026-09-25', '11:00'), createdByName: NGUOI.mh1,
  });
  const PO = MUA.map((m, i) => {
    const soPO = `PO-KCI_BTDK-${m.ncc.supplierCode}-0${i + 1}`;
    const ngayNhan = i === 0 ? '2026-10-01' : '2026-10-02';
    const items = [{ ...VT[m.k], brand: m.k === 'mdf' ? 'An Cường' : m.k === 'rayBi' ? 'Blum' : 'AK', quantity: m.sl, donGia: m.gia, thanhTien: m.sl * m.gia, soPhieuDN: 'DNCC-KCI_BTDK-001' }];
    seedDoc('purchaseOrders', `po_kci_${i + 1}`, {
      soPO, projectCode: MA, projectName: TEN, ...m.ncc,
      supplierEmail: `${m.ncc.supplierCode.toLowerCase()}@example.vn`, supplierPhone: '028 3888 000',
      items, tongTien: m.sl * m.gia, ngayGiaoDuKien: ngayNhan, nguonDNMH: 'DNMH-KCI_BTDK-001',
      dnmhDuyetBoi: NGUOI.ceo, status: 'received', ngayNhan,
      guiLuc: T('2026-09-28', '10:00'), xacNhanLuc: T('2026-09-29', '09:00'),
      createdAt: T('2026-09-27', '10:00'), createdByName: NGUOI.mh,
    });
    seedDoc('goodsReceipts', `gr_kci_${i + 1}`, {
      soPhieu: `GNHH-KCI_BTDK-0${i + 1}`, projectCode: MA, projectName: TEN, donHang: soPO, soPO,
      items: items.map(x => ({ materialCode: x.materialCode, materialName: x.materialName, unit: x.unit, quantity: x.quantity, supplierCode: m.ncc.supplierCode })),
      status: 'completed', createdAt: T(ngayNhan, '15:30'), createdByName: NGUOI.kho,
    });
    return { soPO, tong: m.sl * m.gia, ncc: m.ncc, ngayNhan, m };
  });

  /* ================================================================
     6. KHO — sổ cái, phiếu nhập/xuất, CCDC, đề nghị xuất, kiểm kê
     ================================================================ */
  const vatTuDoc: Record<string, { id: string; data: any }> = {};
  store.get('materials')?.forEach((data, id) => { if (data.code) vatTuDoc[String(data.code).toUpperCase()] = { id, data }; });
  const idVT = (k: MaVT) => vatTuDoc[VT[k].materialCode.toUpperCase()]?.id || '';
  const ton: Record<MaVT, number> = { mdf: 0, banLe: 0, rayBi: 0, chiCanh: 0, sonLot: 0, keo: 0, mayCua: 0, mayKhoan: 0 };
  let soTx = 0;
  const phieuNhap: Record<string, any> = {};
  const phieuXuat: Record<string, any> = {};
  const loaiKhoCua = (k: MaVT) => (k === 'mayCua' || k === 'mayKhoan' ? 'ccdc' : k === 'keo' ? 'chung' : 'bom');

  /** Ghi một dòng sổ kho và cộng/trừ tồn chạy */
  const ghi = (o: {
    k: MaVT; sl: number; loai: 'IMPORT' | 'IMPORT_INITIAL' | 'EXPORT' | 'EXPORT_REQUEST' | 'STOCK_TAKE';
    ma: string; ngay: string; gio?: string; nguoi: string; duAn?: string; ghiChu?: string; nhan?: { uid: string; ten: string };
    ncc?: string; thuHoi?: boolean; ref?: { type: string; code: string };
  }) => {
    const truoc = lam1(ton[o.k]);
    const tang = o.loai === 'IMPORT' || o.loai === 'IMPORT_INITIAL' || (o.loai === 'STOCK_TAKE' && o.sl > 0);
    const sau = lam1(o.loai === 'STOCK_TAKE' ? truoc + o.sl : tang ? truoc + o.sl : truoc - o.sl);
    ton[o.k] = sau;
    const vt = VT[o.k];
    seedDoc('stockTransactions', `stx_kci_${++soTx}`, {
      materialId: idVT(o.k), materialCode: vt.materialCode, materialName: vt.materialName, unit: vt.unit,
      type: o.loai, loaiKho: loaiKhoCua(o.k), ticketCode: o.ma, ticketNote: o.ghiChu || '',
      quantity: o.loai === 'STOCK_TAKE' ? o.sl : lam1(o.sl), stockBefore: truoc, stockAfter: sau,
      note: o.loai === 'STOCK_TAKE' ? (o.ghiChu || '') : '',
      ...(o.duAn ? { projectId: o.duAn, projectIds: [o.duAn], projectCode: o.duAn, projectName: o.duAn === MA ? TEN : 'Xưởng (chung)' } : {}),
      ...(o.nhan ? { issuedToUserId: o.nhan.uid, issuedToName: o.nhan.ten } : {}),
      ...(o.thuHoi ? { thuHoi: true } : {}),
      ...(o.ref ? { refType: o.ref.type, refCode: o.ref.code } : {}),
      ...(o.ncc ? { supplierCode: o.ncc } : {}),
      createdBy: o.nguoi, createdByEmail: '', createdAt: ISO(o.ngay, o.gio),
    });
    const dong = { materialId: idVT(o.k), materialCode: vt.materialCode, materialName: vt.materialName, quantity: lam1(Math.abs(o.sl)), unit: vt.unit };
    if (tang && o.loai !== 'STOCK_TAKE') {
      phieuNhap[o.ma] = phieuNhap[o.ma] || { receiptCode: o.ma, supplier: o.ncc || '', items: [], createdBy: o.nguoi, createdAt: ISO(o.ngay, o.gio), ...(o.thuHoi ? { thuHoi: true } : {}), ...(o.ref ? { refType: o.ref.type, refCode: o.ref.code } : {}) };
      phieuNhap[o.ma].items.push(dong);
    } else if (o.loai === 'EXPORT' || o.loai === 'EXPORT_REQUEST') {
      phieuXuat[o.ma] = phieuXuat[o.ma] || { issueCode: o.ma, projectId: o.duAn || '', projectCodes: o.duAn ? [o.duAn] : [], items: [], issuedToUserId: o.nhan?.uid || null, issuedToName: o.nhan?.ten || null, createdBy: o.nguoi, createdAt: ISO(o.ngay, o.gio), ...(o.ref ? { refType: o.ref.type, refCode: o.ref.code } : {}) };
      phieuXuat[o.ma].items.push(dong);
    }
  };

  // 01/09 — Tồn đầu kỳ
  (Object.keys(TON_DAU) as MaVT[]).forEach(k => ghi({ k, sl: TON_DAU[k], loai: 'IMPORT_INITIAL', ma: 'PN-20260901-080000', ngay: '2026-09-01', gio: '08:00', nguoi: NGUOI.kho, ncc: 'Tồn đầu kỳ', ghiChu: 'Tồn đầu kỳ tháng 9' }));
  // 24/09 — Duyệt ĐNCC-001: xuất ngay phần có sẵn trong kho cho dự án
  dncc1.filter(d => d.capTuKho > 0).forEach(d => {
    const k = (Object.keys(VT) as MaVT[]).find(x => VT[x].materialCode === d.materialCode)!;
    ghi({ k, sl: d.capTuKho, loai: 'EXPORT', ma: 'PX-20260924-100000', ngay: '2026-09-24', gio: '10:00', nguoi: NGUOI.kho, duAn: MA, ghiChu: 'Cấp theo đề nghị vật tư DNCC-KCI_BTDK-001', nhan: { uid: 'u_prod1', ten: NGUOI.sx }, ref: { type: 'supplyRequest', code: 'DNCC-KCI_BTDK-001' } });
  });
  // 28/09 — Cấp phát CCDC cho tổ lắp ráp
  ghi({ k: 'mayCua', sl: 2, loai: 'EXPORT', ma: 'PX-20260928-140000', ngay: '2026-09-28', gio: '14:00', nguoi: NGUOI.kho, duAn: 'GENERAL_XUONG', nhan: { uid: 'u_prod1', ten: NGUOI.sx }, ghiChu: 'Cấp máy cưa cho tổ lắp ráp' });
  ghi({ k: 'mayKhoan', sl: 1, loai: 'EXPORT', ma: 'PX-20260928-140000', ngay: '2026-09-28', gio: '14:00', nguoi: NGUOI.kho, duAn: 'GENERAL_XUONG', nhan: { uid: 'u_prod1', ten: NGUOI.sx } });
  // 01–02/10 — Hàng về theo 3 PO
  PO.forEach((p, i) => ghi({ k: p.m.k, sl: p.m.sl, loai: 'IMPORT', ma: `PN-202610${p.ngayNhan.slice(-2)}-15${i}000`, ngay: p.ngayNhan, gio: `15:${i}0`, nguoi: NGUOI.kho, ncc: p.ncc.supplierName, duAn: MA, ghiChu: `Hàng về theo đơn ${p.soPO}`, ref: { type: 'purchaseRequest', code: p.soPO } }));
  // 03/10 — Xuất phần đã mua cho dự án, bắt đầu sản xuất
  dncc1.filter(d => d.phaiMua > 0).forEach(d => {
    const k = (Object.keys(VT) as MaVT[]).find(x => VT[x].materialCode === d.materialCode)!;
    ghi({ k, sl: d.phaiMua, loai: 'EXPORT', ma: 'PX-20261003-073000', ngay: '2026-10-03', gio: '07:30', nguoi: NGUOI.kho, duAn: MA, nhan: { uid: 'u_prod1', ten: NGUOI.sx }, ghiChu: 'Xuất vật tư mua về cho sản xuất đợt 1–2' });
  });
  // 06/10 — Vật tư sản xuất chung: keo dán cạnh xuất về xưởng
  ghi({ k: 'keo', sl: 6, loai: 'EXPORT', ma: 'PX-20261006-080000', ngay: '2026-10-06', gio: '08:00', nguoi: NGUOI.kho, duAn: 'GENERAL_XUONG', nhan: { uid: 'u_prod1', ten: NGUOI.sx }, ghiChu: 'Keo dán cạnh dùng chung máy dán cạnh' });
  // 15/10 — Duyệt đề nghị xuất từ xưởng: thêm bản lề thay hàng lỗi
  ghi({ k: 'banLe', sl: 4, loai: 'EXPORT_REQUEST', ma: 'PX-20261015-110000', ngay: '2026-10-15', gio: '11:00', nguoi: NGUOI.kho, duAn: MA, nhan: { uid: 'u_prod1', ten: NGUOI.sx }, ghiChu: 'Duyệt xuất theo yêu cầu lắp ráp dự án KCI_BTDK' });
  // 20/10 — Thu hồi 1 máy cưa về kho
  ghi({ k: 'mayCua', sl: 1, loai: 'IMPORT', ma: 'PN-20261020-170000', ngay: '2026-10-20', gio: '17:00', nguoi: NGUOI.kho, nhan: { uid: 'u_prod1', ten: NGUOI.sx }, thuHoi: true, ncc: `Thu hồi CCDC từ ${NGUOI.sx}`, ghiChu: `Thu hồi từ ${NGUOI.sx}` });
  // 22/10 — Kiểm kê: chỉ cạnh thực tế thiếu 1,4 m so với máy tính
  ghi({ k: 'chiCanh', sl: -1.4, loai: 'STOCK_TAKE', ma: 'KK-20261022', ngay: '2026-10-22', gio: '16:30', nguoi: NGUOI.kho, ghiChu: 'Kiểm kê tháng 10: hao hụt đầu cuộn chỉ cạnh' });

  Object.entries(phieuNhap).forEach(([ma, p], i) => seedDoc('stockReceipts', `sr_kho_kci_${i}`, { ...p, receiptCode: ma }));
  Object.entries(phieuXuat).forEach(([ma, p], i) => seedDoc('stockIssues', `si_kho_kci_${i}`, { ...p, issueCode: ma }));

  // Cập nhật số tồn, mức tối thiểu và người đang giữ CCDC trên Danh Mục Vật Tư
  const MIN: Partial<Record<MaVT, number>> = { mdf: 5, banLe: 20, rayBi: 6, chiCanh: 50, sonLot: 2, keo: 10, mayCua: 1, mayKhoan: 1 };
  (Object.keys(VT) as MaVT[]).forEach(k => {
    const d = vatTuDoc[VT[k].materialCode.toUpperCase()];
    if (!d) return;
    const capNhat: any = { ...d.data, currentStock: lam1(ton[k]), minStock: MIN[k] || 0, loaiKho: loaiKhoCua(k) };
    if (k === 'mayCua') capNhat.dangCapPhat = { u_prod1: { ten: NGUOI.sx, uid: 'u_prod1', soLuong: 1, lanCuoi: ISO('2026-10-20', '17:00'), maPhieu: 'PN-20261020-170000' } };
    if (k === 'mayKhoan') capNhat.dangCapPhat = { u_prod1: { ten: NGUOI.sx, uid: 'u_prod1', soLuong: 1, lanCuoi: ISO('2026-09-28', '14:00'), maPhieu: 'PX-20260928-140000' } };
    seedDoc('materials', d.id, capNhat);
  });

  // Đề nghị xuất kho từ xưởng: 1 đã duyệt (khớp phiếu PX-20261015), 1 đang chờ thủ kho
  seedDoc('export_proposals', 'ep_kci_1', {
    projectCode: MA, projectName: TEN, projectCodes: [MA],
    items: [{ name: VT.banLe.materialName, materialName: VT.banLe.materialName, materialCode: VT.banLe.materialCode, unit: VT.banLe.unit, quantity: 4, projectCode: MA, note: 'Thay 4 bản lề lỗi lò xo khi lắp thử' }],
    status: 'approved', approvedBy: NGUOI.kho, approvedAt: ISO('2026-10-15', '11:00'),
    exportLabel: 'Tổ lắp ráp', notes: 'Thay bản lề lỗi', issuedToUserId: 'u_prod1', issuedToName: NGUOI.sx,
    createdByName: NGUOI.sx, createdByEmail: 'prod1@easycabinet.vn', requestedBy: NGUOI.sx, createdAt: T('2026-10-15', '08:30'),
  });
  seedDoc('export_proposals', 'ep_kci_2', {
    projectCode: MA, projectName: TEN, projectCodes: [MA],
    items: [{ name: VT.chiCanh.materialName, materialName: VT.chiCanh.materialName, materialCode: VT.chiCanh.materialCode, unit: VT.chiCanh.unit, quantity: 10, projectCode: MA, note: 'Dán cạnh lại tấm vách VT-V01 #3' }],
    status: 'pending', exportLabel: 'Tổ sơn', notes: 'Chờ thủ kho duyệt',
    issuedToUserId: 'u_prod1', issuedToName: NGUOI.sx, createdByName: NGUOI.sx, createdByEmail: 'prod1@easycabinet.vn',
    requestedBy: NGUOI.sx, createdAt: T('2026-10-23', '10:00'),
  });

  /* ================================================================
     8. THI CÔNG — nhân sự, nhật ký, ảnh, tiến độ
     ================================================================ */
  ([
    ['cte_kci_1', NGUOI.qd, 'Chỉ huy trưởng', 'Draco', '0908 221 334'],
    ['cte_kci_2', NGUOI.qc, 'Cán bộ an toàn', 'Draco', '0912 556 778'],
    ['cte_kci_3', 'Trần Văn Lợi', 'Tổ trưởng lắp đặt', 'Tổ lắp đặt Minh Tân', '0933 445 667'],
    ['cte_kci_4', 'Nguyễn Hữu Phước', 'Đại diện chủ đầu tư', KH.ten, '0903 668 979'],
  ] as const).forEach(([id, ten, chucDanh, donVi, dienThoai]) => seedDoc('constructionTeam', id, {
    projectCode: MA, ten, chucDanh, donVi, dienThoai, createdAt: T('2026-10-10'), createdByName: NGUOI.pm,
  }));
  const anh = (nhan: string, mau: string) => `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${mau}"/>`
    + `<text x="400" y="300" font-family="sans-serif" font-size="34" fill="#fff" text-anchor="middle">${nhan}</text>`
    + `<text x="400" y="350" font-family="sans-serif" font-size="20" fill="#fff" opacity="0.8" text-anchor="middle">KCI_BTDK - anh hien truong</text></svg>`)}`;
  ([['ca_kci_1', 'Nhan hang dot 1', '#1d4ed8'], ['ca_kci_2', 'Lap tu bep duoi', '#047857'], ['ca_kci_3', 'Lap tu bep tren', '#b45309'], ['ca_kci_4', 'Lap da mat bep', '#7c3aed']] as const)
    .forEach(([id, nhan, mau]) => seedDoc('constructionPhotos', id, { value: anh(nhan, mau), name: `${id}.jpg`, createdAt: T('2026-10-20') }));
  const nhanSu = [{ ten: NGUOI.qd, chucDanh: 'Chỉ huy trưởng' }, { ten: NGUOI.qc, chucDanh: 'Cán bộ an toàn' }, { ten: 'Trần Văn Lợi', chucDanh: 'Tổ trưởng lắp đặt' }];
  ([
    ['2026-10-15', 'Nắng', 6, 'Nhận 35 kiện hàng đợt 1 theo PKL-KCI-01, kiểm đếm đủ, tập kết khu bếp tầng 1.', '', '', [['ca_kci_1', 'nhan-hang-dot-1.jpg']]],
    ['2026-10-16', 'Nắng', 7, 'Lắp đặt thùng tủ bếp dưới KB-T01, KB-T02 (6/6 bộ), cân chỉnh mặt bằng.', 'Vít 4x40: 2 hộp · tắc kê: 1 hộp', '', [['ca_kci_2', 'lap-tu-bep-duoi.jpg']]],
    ['2026-10-18', 'Mưa rào chiều', 5, 'Treo tủ bếp trên KB-T03 (2/5 bộ). Dừng lúc 14h do mưa, che chắn vật tư.', 'Keo silicon: 4 tuýp', 'Mưa ảnh hưởng tiến độ nửa ngày', []],
    ['2026-10-21', 'Nắng', 7, 'Hoàn thiện treo tủ bếp trên (5/5). Lắp cánh tủ dưới, chỉnh bản lề. Thay 4 bản lề lỗi.', 'Bản lề thay thế: 4 cái', '', [['ca_kci_3', 'lap-tu-bep-tren.jpg']]],
    ['2026-10-23', 'Nắng', 6, 'Lắp đá mặt bếp 4,8 m dài, chống thấm khe chậu rửa. Bàn giao khu bếp cho CĐT kiểm tra sơ bộ.', 'Keo dán đá: 2 hộp', 'CĐT đề nghị thêm quầy bar đảo bếp — đã chuyển kỹ thuật', [['ca_kci_4', 'lap-da-mat-bep.jpg']]],
  ] as const).forEach(([ngay, thoiTiet, nhanLuc, congViec, vatTu, vuongMac, ds], i) => seedDoc('constructionLogs', `ctl_kci_${i}`, {
    projectCode: MA, projectName: TEN, ngay, thoiTiet, nhanLuc, thauPhu: 'Tổ lắp đặt Minh Tân',
    congViec, vatTu, vuongMac, anToan: 'Đủ bảo hộ, không sự cố', yKien: '',
    nhanSu, anh: ds.map(([id, name]) => ({ id, name, size: 230000 })),
    createdAt: T(ngay, '17:30'), createdByName: NGUOI.qd,
  }));
  ([
    { wbs: '01.03', hopDong: 11, daLam: 11, ghiChu: 'Phụ kiện bếp đã về và lắp đủ' },
    { wbs: '01.04', hopDong: 4.8, daLam: 4.8, ghiChu: 'Đã lắp đá mặt bếp ngày 23/10' },
    { wbs: '01.05', hopDong: 11, daLam: 8, ghiChu: 'Đã lắp 6 tủ dưới + 2 tủ trên đủ cánh; còn chỉnh cánh 3 tủ trên' },
    { wbs: '02.02', hopDong: 1, daLam: 0, ghiChu: 'Chờ hàng đợt 2' },
    { wbs: '03.02', hopDong: 11.5, daLam: 0, ghiChu: 'Chờ hàng đợt 3' },
  ]).forEach(t => {
    const pt = (kl: number) => (t.hopDong > 0 ? Math.round((kl / t.hopDong) * 100) : 0);
    const kl1 = lam1(t.daLam * 0.4), kl2 = lam1(t.daLam * 0.75);
    seedDoc('constructionProgress', `${MA}__${t.wbs}`, {
      projectCode: MA, maWBS: t.wbs, khoiLuong: t.daLam, tienDo: pt(t.daLam), ghiChu: t.ghiChu,
      capNhatNgay: '2026-10-23', nguoiCapNhat: NGUOI.qd,
      lichSu: [
        { ngay: '2026-10-16', khoiLuong: kl1, tienDo: pt(kl1), nguoi: NGUOI.qd },
        { ngay: '2026-10-21', khoiLuong: kl2, tienDo: pt(kl2), nguoi: NGUOI.qd },
        { ngay: '2026-10-23', khoiLuong: t.daLam, tienDo: pt(t.daLam), nguoi: NGUOI.qd },
      ],
      capNhatLuc: T('2026-10-23', '17:30'),
    });
  });

  /* ================================================================
     9. TÀI CHÍNH — ngân sách, đề nghị thanh toán, thu chi
     ================================================================ */
  seedDoc('budgets', 'bud_kci', {
    projectCode: MA, projectName: TEN, doanhThuKeHoach: 1250000000,
    dong: [
      { khoanMuc: 'CPNVLNC', soTien: 675000000 }, { khoanMuc: 'CSVC1', soTien: 30000000 },
      { khoanMuc: 'PCT', soTien: 55000000 },
    ],
    createdAt: T('2026-09-18'), createdByName: NGUOI.ketoan,
  });
  const hs = (ten: string, ngay: string, nguoi = NGUOI.mh) => [{ name: ten, size: 1240000, uploadedAt: VN(ngay), uploadedBy: nguoi }];
  const [poVan, poBlum, poSon] = PO;
  const tamUng = Math.round(poVan.tong * 0.3);
  ([
    { id: 'pay_kci_1', so: 'DNTT-KCI_BTDK-001', po: poVan, i: 1, loai: 'tam_ung', tien: tamUng, status: 'paid', ngay: '2026-09-28', chi: '2026-09-29', ghiChu: 'Tạm ứng 30% đơn ván MDF' },
    { id: 'pay_kci_2', so: 'DNTT-KCI_BTDK-002', po: poVan, i: 1, loai: 'con_lai', tien: poVan.tong - tamUng, status: 'ceo_ok', ngay: '2026-10-03', ghiChu: 'Thanh toán 70% còn lại sau khi kho nhận đủ hàng' },
    { id: 'pay_kci_3', so: 'DNTT-KCI_BTDK-003', po: poBlum, i: 2, loai: 'toan_bo', tien: poBlum.tong, status: 'paid', ngay: '2026-10-03', chi: '2026-10-08', ghiChu: 'Thanh toán 100% đơn phụ kiện Blum' },
    { id: 'pay_kci_4', so: 'DNTT-KCI_BTDK-004', po: poSon, i: 3, loai: 'toan_bo', tien: poSon.tong, status: 'draft', ngay: '2026-10-22', ghiChu: 'Thanh toán đơn sơn lót' },
  ] as const).forEach(p => seedDoc('paymentRequests', p.id, {
    soPhieu: p.so, poId: `po_kci_${p.i}`, soPO: p.po.soPO, projectCode: MA, projectName: TEN,
    supplierCode: p.po.ncc.supplierCode, supplierName: p.po.ncc.supplierName,
    loaiTT: p.loai, soTien: p.tien, tongPO: p.po.tong,
    hoSo: {
      hopDong: hs(`HD-${p.po.ncc.supplierCode}-2026.pdf`, '2026-09-27'),
      dntt: hs(`${p.so}.pdf`, p.ngay), hoaDon: hs(`HDGTGT-${p.so.slice(-3)}.pdf`, p.ngay),
      ...(p.loai !== 'tam_ung' ? { phieuGiaoHang: hs(`PGH-${p.po.soPO}.pdf`, p.po.ngayNhan, NGUOI.kho), hinhNhanHang: hs(`nhan-hang-${p.po.ncc.supplierCode}.jpg`, p.po.ngayNhan, NGUOI.kho) } : {}),
    },
    status: p.status,
    ...(p.status !== 'draft' ? { nsBoi: NGUOI.ketoan } : {}),
    ...(p.status === 'ceo_ok' || p.status === 'paid' ? { ceoBoi: NGUOI.ceo } : {}),
    ...(p.status === 'paid' ? { ngayKeHoach: (p as any).chi, ngayThanhToan: VN((p as any).chi), hinhThuc: 'Chuyển khoản', ketToanBoi: NGUOI.ketoan, khoanMuc: 'CPNVLNC', daHachToan: true } : {}),
    ghiChu: p.ghiChu, createdAt: T(p.ngay, '10:00'), createdByName: NGUOI.mh,
  }));
  ([
    { id: 'ft_kci_1', so: 'PT-2608-001', ngay: '2026-08-20', loai: 'thu', km: 'DTTN', tk: 'TCB', tien: 375000000, doiTac: KH.ten, dg: 'Thu tạm ứng 30% hợp đồng nội thất', ck: 'CHU DAU TU BIET THU DAO KIM CUONG TAM UNG HD NOI THAT' },
    { id: 'ft_kci_2', so: 'PT-2610-001', ngay: '2026-10-17', loai: 'thu', km: 'DTTN', tk: 'TCB', tien: 437500000, doiTac: KH.ten, dg: 'Thu đợt 2 (35%) sau giao hàng đợt 1', ck: 'TT DOT 2 HOP DONG NOI THAT BIET THU' },
    { id: 'ft_kci_3', so: 'PC-2609-001', ngay: '2026-09-29', loai: 'chi', km: 'CPNVLNC', tk: 'TCB', tien: tamUng, doiTac: NCC.van.supplierName, ncc: 'NCC-VANHP', dg: `Tạm ứng 30% theo ${poVan.soPO}`, ct: poVan.soPO, nguon: 'DNTT-KCI_BTDK-001', ck: `KCI-BTDK - VANHP - CPNVLNC TU 30PT ${poVan.soPO}` },
    { id: 'ft_kci_4', so: 'PC-2610-001', ngay: '2026-10-08', loai: 'chi', km: 'CPNVLNC', tk: 'TCB', tien: poBlum.tong, doiTac: NCC.blum.supplierName, ncc: 'NCC-BLUM', dg: `Thanh toán ${poBlum.soPO}`, ct: poBlum.soPO, nguon: 'DNTT-KCI_BTDK-003', ck: `KCI-BTDK - BLUM - CPNVLNC TT ${poBlum.soPO}` },
    { id: 'ft_kci_5', so: 'PC-2610-002', ngay: '2026-10-10', loai: 'chi', km: 'CPNVLNC', tk: 'SCB', tien: 45600000, doiTac: 'Công ty CP Vicostone Sài Gòn', ncc: 'NCC-VICOSTONE', dg: 'Thanh toán đá mặt bếp thạch anh 4,8 m dài', ck: 'KCI-BTDK - VICO - CPNVLNC TT TH DA MAT BEP' },
    { id: 'ft_kci_6', so: 'PC-2610-003', ngay: '2026-10-05', loai: 'chi', km: 'CPNVLNC', tk: 'TM', tien: 62000000, doiTac: 'Tổ sản xuất', dg: 'Nhân công sản xuất tháng 9 phân bổ dự án' },
    { id: 'ft_kci_7', so: 'PC-2610-004', ngay: '2026-10-12', loai: 'chi', km: 'CPNVLNC', tk: 'TCB', tien: 18500000, doiTac: 'Xưởng sơn Minh Phát', ncc: 'NCC-MINHPHAT', dg: 'Thanh toán gia công sơn PU cánh tủ đợt 1', ck: 'KCI-BTDK - MINHPHAT - CPNVLNC TT GC SON D1' },
    { id: 'ft_kci_8', so: 'PC-2610-005', ngay: '2026-10-15', loai: 'chi', km: 'CSVC1', tk: 'TCB', tien: 6500000, doiTac: 'Công ty TNHH Vận tải Đông Nam', ncc: 'NCC-DONGNAM', dg: 'Vận chuyển đợt 1 — PKL-KCI-01', ck: 'KCI-BTDK - DONGNAM - CSVC1 VC D1' },
    { id: 'ft_kci_9', so: 'PC-2610-006', ngay: '2026-10-16', loai: 'chi', km: 'PCT', tk: 'TM', tien: 4200000, doiTac: 'Đội lắp đặt', dg: 'Tạm ứng phí công trình đợt lắp 1' },
    // Chi phí chung — trung tâm XƯỞNG / VP / công ty, để báo cáo KQKD có đủ các nhóm
    { id: 'ft_cty_1', so: 'PT-2609-001', ngay: '2026-09-01', loai: 'thu', km: 'GV00', tk: 'TCB', tien: 500000000, doiTac: 'Chủ sở hữu', dg: 'Góp vốn chủ sở hữu', duAn: 'CTY', ck: 'GOP VON CHU SO HUU' },
    { id: 'ft_cty_2', so: 'PC-2609-002', ngay: '2026-09-05', loai: 'chi', km: 'CPVH6', tk: 'TCB', tien: 32000000, doiTac: 'Chủ nhà xưởng Bình Chánh', dg: 'Tiền thuê xưởng tháng 9', duAn: 'XUONG', ck: 'XUONG - CPVH6 THUE XUONG T9' },
    { id: 'ft_cty_3', so: 'PC-2609-003', ngay: '2026-09-10', loai: 'chi', km: 'CSVC2', tk: 'TCB', tien: 15000000, doiTac: 'Toà nhà văn phòng', dg: 'Tiền thuê văn phòng tháng 9', duAn: 'VP', ck: 'VP - CSVC2 THUE VP T9' },
    { id: 'ft_cty_4', so: 'PC-2610-007', ngay: '2026-10-05', loai: 'chi', km: 'CPVH7', tk: 'TCB', tien: 118000000, doiTac: 'Công nhân xưởng', dg: 'Lương công nhân tháng 9', duAn: 'XUONG', ck: 'XUONG - CPVH7 LUONG CN T9' },
    { id: 'ft_cty_5', so: 'PC-2610-008', ngay: '2026-10-05', loai: 'chi', km: 'CPL1', tk: 'TCB', tien: 86000000, doiTac: 'Nhân viên văn phòng', dg: 'Lương nhân viên tháng 9', duAn: 'VP', ck: 'VP - CPL1 LUONG NV T9' },
    { id: 'ft_cty_6', so: 'PC-2610-009', ngay: '2026-10-09', loai: 'chi', km: 'CPVH4', tk: 'TCB', tien: 21400000, doiTac: 'EVN HCMC', dg: 'Tiền điện xưởng tháng 9', duAn: 'XUONG', ck: 'XUONG - CPVH4 TIEN DIEN T9' },
    { id: 'ft_cty_7', so: 'PC-2610-010', ngay: '2026-10-20', loai: 'chi', km: 'CPLV', tk: 'SCB', tien: 7350000, doiTac: 'Ngân hàng SCB', dg: 'Lãi vay và phí tài khoản tháng 10', duAn: 'CTY' },
    { id: 'ft_cty_8', so: 'PC-2610-011', ngay: '2026-10-21', loai: 'chi', km: 'CKNB', tk: 'TCB', tien: 30000000, doiTac: '', dg: 'Rút tiền nhập quỹ tiền mặt', duAn: 'CTY', ck: 'CHUYEN TIEN NOI BO' },
    { id: 'ft_cty_9', so: 'PC-2610-011-N', ngay: '2026-10-21', loai: 'thu', km: 'NKNB', tk: 'TM', tien: 30000000, doiTac: '', dg: 'Nhận từ Techcombank · Rút tiền nhập quỹ tiền mặt', duAn: 'CTY' },
  ]).forEach(t => seedDoc('financeTransactions', t.id, {
    soPhieu: t.so, ngay: t.ngay, loai: t.loai, khoanMuc: t.km, taiKhoan: (t as any).tk,
    projectCode: (t as any).duAn || MA,
    projectName: ({ CTY: 'Công ty (chung)', XUONG: 'Xưởng sản xuất', VP: 'Văn phòng' } as Record<string, string>)[(t as any).duAn] || TEN,
    soTien: t.tien, doiTac: t.doiTac, dienGiai: t.dg, cachNhap: 'thu_cong',
    ...((t as any).ncc ? { nccCode: (t as any).ncc } : {}), ...((t as any).ck ? { noiDungCK: (t as any).ck } : {}),
    ...((t as any).so.endsWith('-N') ? { phieuGoc: (t as any).so.slice(0, -2) } : {}), ...((t as any).km === 'CKNB' ? { phieuGoc: (t as any).so } : {}),
    ...((t as any).ct ? { chungTu: (t as any).ct } : {}), ...((t as any).nguon ? { nguon: (t as any).nguon } : {}),
    createdAt: T(t.ngay, '16:00'), createdByName: NGUOI.ketoan,
  }));

  /* ── Hợp đồng khách hàng và nhà cung cấp — tiền đã thu / chi lấy từ các phiếu ở trên ── */
  const tepHD = (id: string, soHD: string, ten: string, dong: string[]) => {
    seedDoc('contractFiles', id, { dataUrl: pdf(dong), ten, type: 'application/pdf', nhom: 'hop_dong', soHD, createdAt: T('2026-08-15') });
    return { id, ten, type: 'application/pdf', nhom: 'hop_dong' };
  };
  const dot = (id: string, ten: string, tyLe: number, soTien: number, dieuKien: string, han: string) => ({ id, ten, tyLe, soTien, dieuKien, han });
  const SO_HD_KH = '01/2026/HĐKT/DRACO-KCI_BTDK';
  seedDoc('contracts', 'hd_kci_kh', {
    loai: 'khach', soHD: SO_HD_KH, tenHD: 'Thiết kế, sản xuất và lắp đặt nội thất biệt thự Đảo Kim Cương',
    ngayKy: '2026-08-15', ngayHetHan: '2026-12-15', doiTacCode: KH.ma, doiTacTen: KH.ten, projectCode: MA, projectName: TEN,
    giaTriTruocThue: 1157407407, vat: 8, giaTri: 1250000000, phuLuc: [],
    dotTT: [
      dot('d1', 'Tạm ứng khi ký HĐ', 30, 375000000, 'Ký hợp đồng', '2026-08-20'),
      dot('d2', 'Đợt 2 — giao hàng đợt 1', 35, 437500000, 'Giao hàng đợt 1 tại công trình', '2026-10-20'),
      dot('d3', 'Đợt 3 — hoàn thành lắp đặt', 30, 375000000, 'Nghiệm thu bàn giao', '2026-11-05'),
      dot('d4', 'Giữ lại bảo hành', 5, 62500000, 'Hết thời hạn bảo hành 12 tháng', '2027-12-15'),
    ],
    baoHanhThang: 12, giuLaiBH: 5,
    baoLanh: [
      { id: 'bl1', loai: 'tam_ung', so: 'BL-TU-0826-118', nganHang: 'SCB', soTien: 375000000, hetHan: '2026-11-30' },
      { id: 'bl2', loai: 'thuc_hien', so: 'BL-TH-0826-119', nganHang: 'SCB', soTien: 125000000, hetHan: '2027-01-15' },
    ],
    trangThai: 'hieu_luc', nguoiPhuTrach: NGUOI.sale,
    tep: [tepHD('cf_kci_kh', SO_HD_KH, 'HD-KCI_BTDK-da-ky.pdf', ['HỢP ĐỒNG KINH TẾ', `Số: ${SO_HD_KH}`, `Bên A: ${KH.ten}`, 'Bên B: CÔNG TY TNHH DRACO DESIGN & BUILD', 'Giá trị: 1.250.000.000 đ (gồm VAT 8%)', 'Thanh toán 4 đợt: 30% - 35% - 30% - 5%'])],
    ghiChu: 'Đợt 3 thanh toán khi nghiệm thu bàn giao toàn bộ.', createdAt: T('2026-08-15'), createdByName: NGUOI.sale,
  });
  ([
    { id: 'hd_ncc_van', so: '03/2026/HĐMB/VANHP', ten: 'Hợp đồng nguyên tắc cung cấp ván MDF, ván phủ Melamine năm 2026', ncc: 'NCC-VANHP', tenNcc: 'Công ty Ván Hoàng Phát',
      phamVi: 'nguyen_tac', ky: '2026-01-05', het: '2026-12-31', gt: 500000000, dots: [dot('d1', 'Thanh toán theo từng PO', 100, 500000000, 'Công nợ 30 ngày sau mỗi lần giao hàng', '2026-12-31')] },
    { id: 'hd_ncc_blum', so: '11/2026/HĐMB/BLUM', ten: 'Cung cấp phụ kiện Blum dự án Đảo Kim Cương', ncc: 'NCC-BLUM', tenNcc: 'Đại lý Blum Việt Nam',
      phamVi: 'du_an', ky: '2026-09-27', het: '2026-10-31', gt: poBlum.tong, dots: [dot('d1', 'Thanh toán toàn bộ', 100, poBlum.tong, 'Giao đủ hàng, có hoá đơn', '2026-10-08')] },
    { id: 'hd_ncc_vico', so: '12/2026/HĐMB/VICO', ten: 'Cung cấp và gia công đá mặt bếp thạch anh', ncc: 'NCC-VICOSTONE', tenNcc: 'Công ty CP Vicostone Sài Gòn',
      phamVi: 'du_an', ky: '2026-10-01', het: '2026-11-30', gt: 57000000, dots: [dot('d1', 'Đợt 1 — giao đá', 80, 45600000, 'Giao đá tại xưởng', '2026-10-10'), dot('d2', 'Đợt 2 — sau lắp đặt', 20, 11400000, 'Lắp đặt xong, nghiệm thu', '2026-11-12')] },
    { id: 'hd_ncc_minhphat', so: '13/2026/HĐGC/MINHPHAT', ten: 'Gia công sơn PU cánh tủ dự án Đảo Kim Cương', ncc: 'NCC-MINHPHAT', tenNcc: 'Xưởng sơn Minh Phát',
      phamVi: 'du_an', ky: '2026-10-02', het: '2026-11-30', gt: 37000000, dots: [dot('d1', 'Đợt 1 — sơn xong đợt 1', 50, 18500000, 'Bàn giao cánh sơn đợt 1', '2026-10-12'), dot('d2', 'Đợt 2 — sơn xong đợt 2', 50, 18500000, 'Bàn giao cánh sơn đợt 2', '2026-11-25')] },
  ] as const).forEach(h => seedDoc('contracts', h.id, {
    loai: 'ncc', soHD: h.so, tenHD: h.ten, ngayKy: h.ky, ngayHetHan: h.het, doiTacCode: h.ncc, doiTacTen: h.tenNcc,
    phamVi: h.phamVi, projectCode: h.phamVi === 'du_an' ? MA : '', projectName: h.phamVi === 'du_an' ? TEN : '',
    giaTriTruocThue: Math.round(h.gt / 1.08), vat: 8, giaTri: h.gt, phuLuc: [], dotTT: h.dots,
    baoHanhThang: h.ncc === 'NCC-BLUM' ? 24 : 0, giuLaiBH: 0, baoLanh: [], trangThai: h.ncc === 'NCC-BLUM' ? 'thanh_ly' : 'hieu_luc', nguoiPhuTrach: NGUOI.mh,
    tep: [tepHD(`cf_${h.id}`, h.so, `${h.so.replace(/\//g, '-')}.pdf`, ['HỢP ĐỒNG MUA BÁN', `Số: ${h.so}`, `Bên bán: ${h.tenNcc}`, 'Bên mua: CÔNG TY TNHH DRACO DESIGN & BUILD', h.ten])],
    createdAt: T(h.ky), createdByName: NGUOI.mh,
  }));

  /* ================================================================
     KPI CHẤT LƯỢNG — nhật ký kiểm định khớp với QC từng cấu kiện
     ================================================================ */
  let soEv = 0;
  const ev = (c: typeof CAU_KIEN[number], stage: string, ngay: string, soKiem: number, soLoi: number, lanDau: boolean, loi: string[], nguoi = NGUOI.qc) =>
    seedDoc('qcEvents', `qcev_kci_${++soEv}`, {
      projectCode: MA, moduleId: `${CFG}_${c.ma}`, moduleCode: c.ma, loai: c.loai, stage,
      soKiem, soDat: soKiem - soLoi, soLoi, soKiemLanDau: lanDau ? soKiem : 0, soDatLanDau: lanDau ? soKiem - soLoi : 0,
      instanceIds: Array.from({ length: soKiem }, (_, k) => `${c.ma}|${k + 1}`), loiTieuChi: loi, nguoiKiem: nguoi,
      ngay, luc: ISO(ngay, '10:30'),
    });
  CAU_KIEN.forEach(c => {
    if (c.dot === 1) {
      // Đợt 1: thùng KB-T02 có 1 lỗi trầy ở hàng trắng, chà lại và kiểm lại đạt
      if (c.ma === 'KB-T02') { ev(c, 'white', '2026-10-06', c.sl, 1, true, [LOI.white]); ev(c, 'white', '2026-10-07', 1, 0, false, []); }
      else ev(c, 'white', '2026-10-06', c.sl, 0, true, []);
      ev(c, 'paint', '2026-10-09', c.sl, 0, true, []);
      ev(c, 'finish', '2026-10-12', c.sl, 0, true, [], NGUOI.qcm);
      ev(c, 'pack', '2026-10-14', c.sl, 0, true, []);
    } else if (c.dot === 2) {
      ev(c, 'white', '2026-10-15', c.sl, 0, true, []);
      if (c.ma === 'TA-C01') { ev(c, 'paint', '2026-10-18', c.sl, 1, true, [LOI.paint]); ev(c, 'paint', '2026-10-21', 1, 0, false, []); }
      else ev(c, 'paint', '2026-10-18', c.sl, 0, true, []);
    } else {
      ev(c, 'white', '2026-10-16', c.sl, 0, true, []);
      ev(c, 'paint', '2026-10-20', c.sl, 1, true, [LOI.paint2]);
    }
  });

  /* ================================================================
     ĐIỀU HÀNH — nhật ký hoạt động, thông báo, kế hoạch, việc cá nhân
     ================================================================ */
  ([
    [NGUOI.pm, 'Chốt WBS', 'Khoá 12 đầu mục BOQ làm mốc gốc dự án', '2026-09-18'],
    [NGUOI.kh, 'Tạo đơn hàng sản xuất', '9 cấu kiện từ đầu mục Nhà máy', '2026-09-21'],
    [NGUOI.gdsx, 'Duyệt đề nghị cung ứng', 'DNCC-KCI_BTDK-001 — 5 mã vật tư', '2026-09-24'],
    [NGUOI.ceo, 'Duyệt đề nghị mua hàng', 'DNMH-KCI_BTDK-001 — 3 PO', '2026-09-28'],
    [NGUOI.kh, 'Bắt đầu sản xuất', 'Đủ hồ sơ kỹ thuật và vật tư', '2026-10-03'],
    [NGUOI.qc, 'Kiểm QC đạt', 'Đợt 1 — khâu Đóng gói', '2026-10-14'],
    [NGUOI.qd, 'Lên hàng', 'PKL-KCI-01 — 51D-482.36 — 35 kiện', '2026-10-15'],
    [NGUOI.qc, 'Ghi nhận lỗi QC', 'VT-V01 #3 sai tông màu sơn', '2026-10-20'],
    [NGUOI.kho, 'Kiểm kê kho', 'Điều chỉnh chỉ cạnh -1,4 m', '2026-10-22'],
  ] as const).forEach(([userName, action, details, ngay], i) => seedDoc('activities', `act_kci_${i}`, {
    userName, action, details, projectCode: MA, moduleCode: '', timestamp: T(ngay, '16:00'),
  }));
  seedDoc('notifications', 'nt_kci_1', {
    title: 'VT-V01 #3 lỗi sơn', content: 'Tấm ốp vách tivi #3 sai tông màu so với mẫu duyệt, cần sơn lại trước 26/10.',
    type: 'warning', targetRoles: ['admin', 'qc_manager', 'production_manager'], targetUsers: [], readBy: [], createdAt: T('2026-10-20', '11:00'), linkTo: 'qc',
  });
  seedDoc('notifications', 'nt_kci_2', {
    title: 'Yêu cầu xuất kho mới', content: `${NGUOI.sx} yêu cầu xuất 10 m chỉ cạnh cho dự án ${MA}. Nhấn để duyệt.`,
    type: 'export_request', targetRoles: ['admin', 'ceo', 'warehouse_manager', 'mod_x2'], targetUsers: [], readBy: [], createdAt: T('2026-10-23', '10:00'), linkTo: 'inventory?tab=requests',
  });
  ([
    ['tk_kci_1', 'Kiểm hoàn thiện tủ áo master TA-T01, TA-C01', 'Lắp Ráp', 'high', '2026-10-25'],
    ['tk_kci_2', 'Sơn lại tấm vách VT-V01 #3 đúng mẫu màu', 'Sơn', 'high', '2026-10-26'],
    ['tk_kci_3', 'Đóng gói đợt 2: tủ áo và vách tivi', 'Đóng Gói', 'medium', '2026-10-29'],
  ] as const).forEach(([id, title, department, priority, dueDate]) => seedDoc('tasks', id, {
    title, department, priority, dueDate, notes: [], isCompleted: false, createdAt: T('2026-10-22'), createdBy: NGUOI.kh, createdByEmail: '',
  }));
  seedDoc('calendar_notes', 'cn_kci_1', { date: '2026-10-29', note: 'Giao hàng đợt 2 — KCI_BTDK (tủ áo + vách tivi)', createdBy: NGUOI.kh, createdByEmail: '', createdAt: T('2026-10-22') });
  seedDoc('calendar_notes', 'cn_kci_2', { date: '2026-11-03', note: 'Bắt đầu lắp tủ áo master tại công trình KCI_BTDK', createdBy: NGUOI.pm, createdByEmail: '', createdAt: T('2026-10-22') });
  ([
    ['pt_kci_1', 'Chốt màu sơn vách tivi với chủ đầu tư', 'Mang 3 mẫu màu lên công trình, CĐT ký duyệt trước khi sơn lại tấm #3.', 'u_pm', NGUOI.pm, PREVIEW_UID, NGUOI.admin, '2026-10-25', 'cao', 'dang_lam'],
    ['pt_kci_2', 'Báo giá phát sinh quầy bar đảo bếp', 'Lập báo giá phát sinh QB-01 gửi CĐT trước khi sản xuất.', 'u_sale', NGUOI.sale, PREVIEW_UID, NGUOI.admin, '2026-10-27', 'vua', 'moi'],
    ['pt_kci_3', 'Biên bản nghiệm thu khu bếp', 'Lập biên bản nghiệm thu khối lượng tủ bếp và đá mặt bếp đợt 1.', PREVIEW_UID, NGUOI.admin, 'u_pm', NGUOI.pm, '2026-10-28', 'vua', 'moi'],
  ] as const).forEach(([id, tieuDe, mota, nhanUid, nhanTen, giaoUid, giaoTen, hanChot, mucDo, trangThai]) => seedDoc('personalTasks', id, {
    tieuDe, mota, nguoiNhanUid: nhanUid, nguoiNhanTen: nhanTen, nguoiGiaoUid: giaoUid, nguoiGiaoTen: giaoTen,
    duAn: MA, hanChot, mucDo, trangThai, createdAt: T('2026-10-22'),
  }));

  /* ================================================================
     HỒ SƠ CHẤT LƯỢNG — trình duyệt shop drawing và mẫu, vật liệu đầu vào, nghiệm thu, NCR, bàn giao
     (QC xưởng không cần dữ liệu riêng: màn đọc thẳng từ kết quả kiểm hàng)
     ================================================================ */
  let soTepCL = 0;
  const tepCL = (ten: string, nhom: string, ngay: string, nguoi: string, noiDung: string[] | { anh: string }) => {
    const id = `qf_kci_${++soTepCL}`;
    const laAnh = !Array.isArray(noiDung);
    const value = laAnh ? (noiDung as { anh: string }).anh : pdf(noiDung as string[]);
    seedDoc('qualityFiles', id, { value, name: ten, type: laAnh ? 'image/svg+xml' : 'application/pdf', createdAt: T(ngay) });
    return { id, name: ten, size: laAnh ? 64000 : 182000, type: laAnh ? 'image/svg+xml' : 'application/pdf', nhom, uploadedAt: ngay, uploadedBy: nguoi };
  };
  const khongDau = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

  // A. Trình duyệt shop drawing — mỗi bản vẽ ở Dự Án một phiếu, lịch sử theo từng lần trình
  type LanSD = [string, string, string, string, string, string]; // phiên bản, ngày trình, kết quả, ngày phản hồi, người duyệt, ý kiến
  ([
    { so: '001', ma: 'SD-KCI_BTDK-001', ten: 'Triển khai tủ bếp dưới và tủ bếp trên', wbs: '01.01', han: '2026-09-14',
      lan: [['Rev.01', '2026-09-02', 'khong_duyet', '2026-09-04', 'KTS. Lê Minh Châu (Thiết kế)', 'Bổ sung chi tiết len chân, khe hở cánh 3 mm và vị trí ổ điện máy hút mùi'],
            ['Rev.02', '2026-09-07', 'khong_duyet', '2026-09-09', 'Nguyễn Hữu Phước (CĐT)', 'Cao độ tủ trên chưa khớp trần thạch cao 2.700, hạ tủ trên còn 2.350'],
            ['Rev.03', '2026-09-12', 'duyet', '2026-09-14', 'Nguyễn Hữu Phước (CĐT)', '']] as LanSD[] },
    { so: '002', ma: 'SD-KCI_BTDK-002', ten: 'Triển khai tủ áo master', wbs: '02.01', han: '2026-09-23',
      lan: [['Rev.01', '2026-09-20', 'duyet_y_kien', '2026-09-22', 'KTS. Lê Minh Châu (Thiết kế)', 'Đồng ý; bổ sung chi tiết đèn LED thanh treo và ổ cắm trong tủ']] as LanSD[] },
    { so: '003', ma: 'SD-KCI_BTDK-003', ten: 'Triển khai vách ốp tivi', wbs: '03.01', han: '2026-09-27',
      lan: [['Rev.01', '2026-09-24', 'duyet', '2026-09-26', 'Nguyễn Hữu Phước (CĐT)', '']] as LanSD[] },
    { so: '004', ma: 'SD-KCI_BTDK-004', ten: 'Triển khai quầy bar đảo bếp (phát sinh)', wbs: '', han: '2026-10-26',
      lan: [['Rev.00', '2026-10-22', '', '', '', '']] as LanSD[] },
  ] as const).forEach(sd => {
    const lichSu = sd.lan.map(([phienBan, ngayTrinh, ketQua, ngayPhanHoi, nguoiDuyet, yKien], k) => ({
      lan: k + 1, phienBan, ngayTrinh, nguoiTrinh: NGUOI.kt,
      files: [tepCL(`${sd.ma}-${phienBan}.pdf`, 'mau', ngayTrinh, NGUOI.kt, ['SHOP DRAWING', `${sd.ma} ${phienBan}`, khongDau(sd.ten), `Du an ${MA}`])],
      ...(ketQua ? {
        ketQua, ngayPhanHoi, nguoiDuyet, yKien,
        filesPhanHoi: [tepCL(`${sd.ma}-${phienBan}-y-kien.pdf`, 'phieu_duyet', ngayPhanHoi, NGUOI.pm, ['PHIEU TRINH DUYET SHOP DRAWING - DA KY', `${sd.ma} ${phienBan}`, `Ket qua: ${ketQua}`])],
      } : {}),
    }));
    const cuoi = lichSu[lichSu.length - 1] as any;
    // Được duyệt thì bản vẽ mới có trong Dự Án → Shop drawings, đúng phiên bản và file đã duyệt
    if (cuoi.ketQua === 'duyet' || cuoi.ketQua === 'duyet_y_kien') {
      let idHoSo = '';
      store.get('projectDocs')?.forEach((d, id) => { if (d.projectCode === MA && d.loai === 'shop' && d.code === sd.ma) idHoSo = id; });
      const cu = idHoSo ? store.get('projectDocs')!.get(idHoSo)! : {};
      seedDoc('projectDocs', idHoSo || `${MA}__sd__${sd.ma}`, {
        ...cu, projectCode: MA, loai: 'shop', code: sd.ma, name: sd.ten, phienBan: cuoi.phienBan, boPhan: 'nha_may', maBOQ: sd.wbs,
        files: cuoi.files.map((f: any) => ({ name: f.name, size: f.size, uploadedAt: VN(cuoi.ngayTrinh), uploadedBy: NGUOI.kt, qualityFileId: f.id })),
        ghiChu: cuoi.yKien ? `Ý kiến duyệt: ${cuoi.yKien}` : '',
        nguonDuyet: { soPhieu: `TSD-${MA}-${sd.so}`, lan: cuoi.lan, ketQua: cuoi.ketQua, ngayDuyet: cuoi.ngayPhanHoi, nguoiDuyet: cuoi.nguoiDuyet, yKien: cuoi.yKien },
        capNhatBoi: NGUOI.pm, createdAt: T(cuoi.ngayPhanHoi, '16:00'), createdByName: NGUOI.pm,
      });
    }
    seedDoc('qualityRecords', `${MA}__sd__${sd.ma}`, {
      loai: 'shop', maBanVe: sd.ma, phienBanTrinh: cuoi.phienBan, projectCode: MA, soPhieu: `TSD-${MA}-${sd.so}`, tenMau: sd.ten, loaiMau: 'khac',
      maWBS: sd.wbs, maVatTu: '', thuongHieu: '', maMau: sd.ma, viTri: '', benDuyet: 'Chủ đầu tư và tư vấn thiết kế',
      hanPhanHoi: sd.han, luuMau: '', trangThai: cuoi.ketQua || 'da_trinh', lan: lichSu.length, lichSu, filesNhap: [],
      createdAt: T(sd.lan[0][1], '09:00'), createdByName: NGUOI.kt,
    });
  });

  // B. Trình duyệt mẫu — đủ các trạng thái, có mẫu phải trình lại nhiều lần
  type LanMau = [string, string, string, string, string, string]; // ngày trình, người trình, kết quả, ngày phản hồi, người duyệt, ý kiến
  const CDT = 'Nguyễn Hữu Phước (CĐT)';
  const TK = 'KTS. Lê Minh Châu (Thiết kế)';
  ([
    { so: '001', ten: 'Màu sơn cánh tủ bếp', loai: 'mau_son', maMau: 'AK-W2041 trắng ngà, bóng mờ 30%', th: 'Sơn AK', wbs: '01.01', viTri: 'Toàn bộ cánh tủ bếp dưới và trên', vt: VT.sonLot.materialCode,
      ben: 'Chủ đầu tư và tư vấn thiết kế', han: '2026-09-15', luu: 'Tủ mẫu xưởng 2, kệ A1', mau: '#efe7d6',
      lan: [['2026-09-05', NGUOI.kt, 'khong_duyet', '2026-09-08', CDT, 'Trắng quá lạnh so với phối cảnh, đổi sang tông ngà ấm'],
            ['2026-09-10', NGUOI.kt, 'duyet', '2026-09-12', CDT, '']] as LanMau[] },
    { so: '002', ten: 'Bề mặt thùng tủ — Melamine vân sồi', loai: 'be_mat', maMau: 'MS 388T sồi tự nhiên', th: 'An Cường', wbs: '01.01', viTri: 'Thùng tủ bếp, mặt trong tủ áo', vt: VT.mdf.materialCode,
      ben: 'Tư vấn thiết kế', han: '2026-09-12', luu: 'Tủ mẫu xưởng 2, kệ A2', mau: '#c8a165',
      lan: [['2026-09-08', NGUOI.kt, 'duyet', '2026-09-11', TK, '']] as LanMau[] },
    { so: '003', ten: 'Bản lề giảm chấn và ray bi 3 tầng', loai: 'phu_kien', maMau: 'Clip top Blumotion / ray 450 mm', th: 'Blum', wbs: '01.03', viTri: 'Toàn bộ tủ bếp và tủ áo', vt: VT.banLe.materialCode,
      ben: 'Chủ đầu tư', han: '2026-09-12', luu: 'Phòng mẫu văn phòng', mau: '#64748b',
      lan: [['2026-09-08', NGUOI.mh, 'duyet', '2026-09-10', CDT, '']] as LanMau[] },
    { so: '004', ten: 'Đá mặt bếp thạch anh', loai: 'da_kinh', maMau: 'BQ8440 trắng vân mây, dày 20 mm', th: 'Vicostone', wbs: '01.04', viTri: 'Mặt bếp chữ L', vt: '',
      ben: 'Chủ đầu tư và tư vấn thiết kế', han: '2026-09-22', luu: 'Phòng mẫu văn phòng', mau: '#e5e7eb',
      lan: [['2026-09-17', NGUOI.mh, 'duyet_y_kien', '2026-09-20', TK, 'Đồng ý mẫu; cắt ghép vân liền tại góc L, mài cạnh bo R3']] as LanMau[] },
    { so: '005', ten: 'Màu sơn tấm ốp vách tivi', loai: 'mau_son', maMau: 'AK-G1730 xám be, mờ 10%', th: 'Sơn AK', wbs: '03.01', viTri: 'Vách tivi phòng khách', vt: VT.sonLot.materialCode,
      ben: 'Chủ đầu tư và tư vấn thiết kế', han: '2026-10-01', luu: 'Tủ mẫu xưởng 2, kệ A3', mau: '#b8ad9e',
      lan: [['2026-09-23', NGUOI.kt, 'khong_duyet', '2026-09-25', TK, 'Đậm hơn phối cảnh, giảm độ xám khoảng 10%'],
            ['2026-09-29', NGUOI.kt, 'duyet', '2026-10-01', CDT, '']] as LanMau[] },
    { so: '006', ten: 'Mẫu thành phẩm cánh tủ áo master', loai: 'thanh_pham', maMau: '1 cánh 497×2380, sơn AK-W2041', th: 'Draco', wbs: '02.01', viTri: 'Tủ áo phòng ngủ master', vt: '',
      ben: 'Chủ đầu tư', han: '2026-10-23', luu: 'Đang để tại công trình', mau: '#e9dfcb',
      lan: [['2026-10-20', NGUOI.pm, '', '', '', '']] as LanMau[] },
    { so: '007', ten: 'Mặt gỗ quầy bar đảo bếp (phát sinh)', loai: 'be_mat', maMau: 'Veneer óc chó dày 0,6 mm', th: 'An Cường', wbs: '', viTri: 'Quầy bar QB-01', vt: '',
      ben: 'Chủ đầu tư', han: '2026-10-25', luu: 'Phòng mẫu văn phòng', mau: '#5b3a24',
      lan: [['2026-10-21', NGUOI.kt, 'khong_duyet', '2026-10-23', CDT, 'Vân óc chó quá đậm so với tủ bếp, đề nghị chọn tông sồi sáng']] as LanMau[] },
    { so: '008', ten: 'Tay nắm âm tủ áo', loai: 'phu_kien', maMau: 'Tay nắm nhôm âm 2400 mm, màu champagne', th: 'Hafele', wbs: '02.01', viTri: 'Cánh tủ áo master', vt: '',
      ben: 'Tư vấn thiết kế', han: '2026-10-30', luu: 'Phòng mẫu văn phòng', mau: '#d6c08f', lan: [] as LanMau[] },
  ] as const).forEach((m, i) => {
    const lichSu = m.lan.map(([ngayTrinh, nguoiTrinh, ketQua, ngayPhanHoi, nguoiDuyet, yKien], k) => ({
      lan: k + 1, ngayTrinh, nguoiTrinh,
      files: [
        tepCL(`TDM-${m.so}-Rev${k + 1}-mau.jpg`, 'mau', ngayTrinh, nguoiTrinh, { anh: anh(`${khongDau(m.ten)} - Rev.0${k + 1}`, m.mau) }),
        tepCL(`TDM-${m.so}-Rev${k + 1}-phieu-trinh.pdf`, 'mau', ngayTrinh, nguoiTrinh, ['PHIEU TRINH DUYET MAU', `TDM-${MA}-${m.so} Rev.0${k + 1}`, khongDau(m.ten), khongDau(m.maMau)]),
      ],
      ...(ketQua ? {
        ketQua, ngayPhanHoi, nguoiDuyet, yKien,
        filesPhanHoi: [tepCL(`TDM-${m.so}-Rev${k + 1}-da-ky.pdf`, 'phieu_duyet', ngayPhanHoi, NGUOI.pm, ['PHIEU TRINH DUYET MAU - DA KY', `TDM-${MA}-${m.so} Rev.0${k + 1}`, `Ket qua: ${ketQua}`, khongDau(nguoiDuyet)])],
      } : {}),
    }));
    const cuoi = lichSu[lichSu.length - 1] as any;
    const trangThai = !cuoi ? 'chuan_bi' : cuoi.ketQua || 'da_trinh';
    seedDoc('qualityRecords', `mau_kci_${i + 1}`, {
      loai: 'mau', projectCode: MA, soPhieu: `TDM-${MA}-${m.so}`, tenMau: m.ten, loaiMau: m.loai, maWBS: m.wbs, maVatTu: m.vt,
      thuongHieu: m.th, maMau: m.maMau, viTri: m.viTri, benDuyet: m.ben, hanPhanHoi: m.han, luuMau: m.luu,
      trangThai, lan: Math.max(1, lichSu.length), lichSu,
      filesNhap: lichSu.length === 0 ? [tepCL(`TDM-${m.so}-catalogue.pdf`, 'mau', '2026-10-22', NGUOI.mh, ['CATALOGUE', khongDau(m.ten), khongDau(m.maMau)])] : [],
      createdAt: T(m.lan[0]?.[0] || '2026-10-22', '09:00'), createdByName: m.lan[0]?.[1] || NGUOI.mh,
    });
  });

  // C. Vật liệu đầu vào — chỉ cạnh chưa có hồ sơ để thấy mục còn thiếu
  ([
    { k: 'mdf', ngay: '2026-10-01', kq: 'dat', co: 'An Cuong', cq: true, ghiChu: 'Lô AC-2609-18 · 29 tấm nguyên đai, không cong vênh, độ ẩm 8%' },
    { k: 'rayBi', ngay: '2026-10-02', kq: 'dat', co: 'Blum Austria', cq: true, ghiChu: '13 bộ nguyên hộp, đúng mã 450 mm' },
    { k: 'sonLot', ngay: '2026-10-02', kq: 'dat_dk', co: '', cq: true, ghiChu: 'Có CQ, NCC hẹn bổ sung CO trước 30/10' },
    { k: 'banLe', ngay: '2026-09-24', kq: 'dat', co: 'Blum Austria', cq: false, ghiChu: 'Xuất từ tồn kho lô tháng 9' },
  ] as const).forEach(v => {
    const vt = VT[v.k];
    const files: any[] = [];
    if (v.co) files.push(tepCL(`CO-${vt.materialCode}.pdf`, 'co', v.ngay, NGUOI.mh, ['CERTIFICATE OF ORIGIN', khongDau(vt.materialName).slice(0, 60), `Xuat xu: ${v.co}`, `Du an ${MA}`]));
    if (v.cq) files.push(tepCL(`CQ-${vt.materialCode}.pdf`, 'cq', v.ngay, NGUOI.mh, ['CERTIFICATE OF QUALITY', khongDau(vt.materialName).slice(0, 60), 'Dat tieu chuan nha san xuat', `Du an ${MA}`]));
    files.push(tepCL(`BBNT-VL-${vt.materialCode}.pdf`, 'bien_ban', v.ngay, NGUOI.kho, ['BIEN BAN NGHIEM THU VAT LIEU', vt.materialCode, `Ngay ${VN(v.ngay)} - Ket qua: ${v.kq === 'dat' ? 'Dat' : 'Dat co dieu kien'}`]));
    seedDoc('qualityRecords', `${MA}__vl__${vt.materialCode}`, {
      loai: 'vat_lieu', projectCode: MA, materialCode: vt.materialCode, materialName: vt.materialName, unit: vt.unit,
      ketQua: v.kq, ngayNghiemThu: v.ngay, nguoiNghiemThu: NGUOI.kho, ghiChu: v.ghiChu, files,
      updatedAt: T(v.ngay, '16:00'), updatedByName: NGUOI.kho,
    });
  });

  // E. Nghiệm thu công việc tại công trường
  const thanhPhanNT = [
    { ten: NGUOI.qd, chucDanh: 'Chỉ huy trưởng', donVi: 'Draco' },
    { ten: NGUOI.qc, chucDanh: 'Cán bộ QC', donVi: 'Draco' },
    { ten: 'Nguyễn Hữu Phước', chucDanh: 'Đại diện chủ đầu tư', donVi: KH.ten },
  ];
  ([
    { so: '001', wbs: '01.03', ten: 'Phụ kiện bếp nhập khẩu (ray, bản lề, tay nâng)', dv: 'Bộ', kl: 11, viTri: 'Bếp tầng 1 — toàn bộ tủ', yc: '2026-10-20', nt: '2026-10-21', kq: 'dat', tonTai: '' },
    { so: '002', wbs: '01.05', ten: 'Lắp đặt tủ bếp tại công trình', dv: 'Bộ', kl: 6, viTri: 'Bếp tầng 1 — 6 tủ dưới', yc: '2026-10-20', nt: '2026-10-21', kq: 'dat', tonTai: '' },
    { so: '003', wbs: '01.04', ten: 'Đá mặt bếp nhân tạo gốc thạch anh', dv: 'Mét', kl: 4.8, viTri: 'Mặt bếp chữ L', yc: '2026-10-23', nt: '2026-10-23', kq: 'dat_dk', tonTai: 'Vệ sinh vết keo silicon khe chậu rửa; bổ sung keo chống thấm góc tường trước 27/10.' },
    { so: '004', wbs: '01.05', ten: 'Lắp đặt tủ bếp tại công trình', dv: 'Bộ', kl: 2, viTri: 'Bếp tầng 1 — 2 tủ trên đã đủ cánh', yc: '2026-10-23', nt: '2026-10-24', kq: '', tonTai: '' },
  ]).forEach((p, i) => seedDoc('qualityRecords', `nt_kci_${i + 1}`, {
    loai: 'nghiem_thu', projectCode: MA, soPhieu: `NT-${MA}-${p.so}`, maWBS: p.wbs, tenCongViec: p.ten, donVi: p.dv,
    viTri: p.viTri, khoiLuong: p.kl, ngayYeuCau: p.yc, ngayNghiemThu: p.nt, thanhPhan: thanhPhanNT,
    trangThai: p.kq ? 'da_nghiem_thu' : 'cho_nghiem_thu', ketQua: p.kq || null, tonTai: p.tonTai,
    files: p.kq ? [tepCL(`BBNT-${MA}-${p.so}-da-ky.pdf`, 'bien_ban', p.nt, NGUOI.qd, ['BIEN BAN NGHIEM THU CONG VIEC', `NT-${MA}-${p.so} - WBS ${p.wbs}`, khongDau(p.ten), `Khoi luong ${p.kl} ${khongDau(p.dv)} - Da ky 3 ben`])] : [],
    ...(p.kq ? { nghiemThuBoi: NGUOI.qd } : {}),
    createdAt: T(p.yc, '15:00'), createdByName: NGUOI.qd,
  }));

  // F. Phiếu không phù hợp — đủ 4 trạng thái
  ([
    { so: '001', ngay: '2026-10-06', nguon: 'qc_xuong', dt: 'KB-T02 #2/3 · Hàng trắng', lk: '', moTa: 'Trầy xước mặt hông thùng khi bốc xếp sau CNC', md: 'nhe',
      nn: 'Không lót xốp giữa các tấm khi xếp chồng', bp: 'Chà nhám, dặm lại bề mặt; lót xốp khi xếp chồng tấm sau CNC', pt: ['u_prod1', NGUOI.sx], han: '2026-10-07',
      tt: 'da_dong', kqkp: 'Đã chà nhám và dặm lại, QC kiểm lại đạt ngày 07/10', dong: [NGUOI.qcm, '2026-10-07'] },
    { so: '002', ngay: '2026-10-18', nguon: 'qc_xuong', dt: 'TA-C01 #2/4 · Hàng sơn', lk: `${CFG}_TA-C01|2|paint`, moTa: 'Chảy sơn mép dưới cánh tủ áo', md: 'nhe',
      nn: 'Phun lớp phủ quá dày ở mép', bp: 'Chà bỏ vết chảy, sơn lại lớp phủ', pt: ['u_asm', NGUOI.qd], han: '2026-10-21',
      tt: 'da_dong', kqkp: 'Đã sơn lại, QC kiểm lại đạt ngày 21/10', dong: [NGUOI.qcm, '2026-10-21'] },
    { so: '003', ngay: '2026-10-20', nguon: 'qc_xuong', dt: 'VT-V01 #3/4 · Hàng sơn', lk: `${CFG}_VT-V01|3|paint`, moTa: 'Sai tông màu so với mẫu duyệt TDM-KCI_BTDK-005 Rev.02', md: 'nang',
      nn: 'Pha màu theo Rev.01 đã bị loại, chưa đối chiếu mẫu duyệt TDM-KCI_BTDK-005 Rev.02', bp: 'Chà bỏ lớp phủ, pha lại màu AK-G1730 theo mẫu duyệt Rev.02, sơn lại toàn tấm; QC kiểm lại trước khi đóng gói', pt: ['u_asm', NGUOI.qd], han: '2026-10-26',
      tt: 'dang_xu_ly', kqkp: '', dong: null },
    { so: '004', ngay: '2026-10-23', nguon: 'chu_dau_tu', dt: '01.05 · Tủ bếp trên KB-T03 #4', lk: '', moTa: 'Cánh tủ trên lệch 2 mm so với cánh bên cạnh', md: 'nhe',
      nn: '', bp: '', pt: ['', ''], han: '2026-10-27', tt: 'mo', kqkp: '', dong: null },
    { so: '005', ngay: '2026-10-15', nguon: 'vat_lieu', dt: 'PK-BLGC-T-NIK · Bản lề giảm chấn', lk: '', moTa: '4 bản lề lỗi lò xo, không giảm chấn khi lắp thử', md: 'nhe',
      nn: 'Lỗi sản xuất của lô hàng', bp: 'Xuất 4 bản lề thay thế, gửi trả NCC 4 cái lỗi', pt: ['u_kho', NGUOI.kho], han: '2026-10-16',
      tt: 'cho_xac_nhan', kqkp: 'Đã xuất thay theo PX-20261015-110000, lắp lại đạt; đã gửi trả NCC 4 cái lỗi', dong: null },
  ] as const).forEach((n, i) => seedDoc('qualityRecords', `ncr_kci_${i + 1}`, {
    loai: 'ncr', projectCode: MA, soPhieu: `NCR-${MA}-${n.so}`, ngayPhatHien: n.ngay, nguon: n.nguon, doiTuong: n.dt, lienKetQC: n.lk,
    moTa: n.moTa, mucDo: n.md, nguyenNhan: n.nn, bienPhap: n.bp, phuTrachUid: n.pt[0], phuTrachTen: n.pt[1], hanXuLy: n.han,
    trangThai: n.tt, ketQuaKhacPhuc: n.kqkp, dongBoi: n.dong ? n.dong[0] : '', dongLuc: n.dong ? n.dong[1] : '',
    files: n.so === '003' ? [tepCL('VT-V01-3-sai-mau.jpg', 'anh', n.ngay, NGUOI.qc, { anh: anh('VT-V01 #3 - sai tong mau', '#9f1239') })]
      : n.so === '004' ? [tepCL('KB-T03-4-lech-canh.jpg', 'anh', n.ngay, NGUOI.qd, { anh: anh('KB-T03 #4 - lech canh 2mm', '#b45309') })] : [],
    createdAt: T(n.ngay, '11:00'), createdByName: n.nguon === 'chu_dau_tu' ? NGUOI.pm : n.nguon === 'vat_lieu' ? NGUOI.kho : NGUOI.qc,
  }));

  // G. Tài liệu bàn giao: mới có hướng dẫn sử dụng
  seedDoc('qualityRecords', `${MA}__bg__huong_dan_su_dung`, {
    loai: 'ban_giao', projectCode: MA, maTaiLieu: 'huong_dan_su_dung', ghiChu: 'Bản nháp khu bếp, bổ sung tủ áo và vách tivi khi bàn giao đợt 2',
    files: [tepCL('HDSD-KCI_BTDK-bep.pdf', 'tai_lieu', '2026-10-22', NGUOI.pm, ['HUONG DAN SU DUNG VA BAO QUAN', 'He tu bep - Biet thu Dao Kim Cuong', 'Ve sinh be mat, chinh ban le, tai trong ngan keo'])],
    updatedAt: T('2026-10-22', '17:00'), updatedByName: NGUOI.pm,
  });
  seedDoc('notifications', 'nt_kci_3', {
    title: 'NCR-KCI_BTDK-005 chờ xác nhận đóng', content: `${NGUOI.kho} đã báo khắc phục xong 4 bản lề lỗi. Trưởng QC hoặc Quản lý dự án xác nhận đóng.`,
    type: 'info', targetRoles: ['admin', 'qc_manager', 'project_manager'], targetUsers: [], readBy: [], createdAt: T('2026-10-16', '09:00'), linkTo: 'quality-dossier',
  });
}
