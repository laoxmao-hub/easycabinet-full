/**
 * CƠ CẤU TỔ CHỨC & PHÂN QUYỀN MẶC ĐỊNH CỦA APP
 *
 * Dùng khi hệ thống chưa lưu cơ cấu riêng (chưa có hrSettings/danhMuc, configs/viTriHeThong, configs/phanQuyenDuyet).
 * Sửa trên cây Cơ cấu tổ chức → lưu thành cơ cấu của công ty (ghi đè mặc định); "Khôi phục cơ cấu mặc định" để quay về bản này.
 * Lấy từ dữ liệu đã dựng trên bản demo ngày 17/11/2026 (19 bộ phận, 30 chức vụ).
 * File chỉ chứa dữ liệu — không import module khác (tránh vòng import với vaiTro.ts).
 */

/** Bộ phận (chaId: bộ phận cha) */
export const PHONG_BAN_MAC_DINH: Array<{ id: string; ten: string; thuTu: number; chaId?: string; ma?: string; moTa?: string }> = [
  {
    "id": "pb_mwks3vnyiy91",
    "ten": "Ban Giám đốc",
    "thuTu": 0
  },
  {
    "id": "pb_mwks455okmj1",
    "ten": "Phòng Kinh doanh",
    "thuTu": 1
  },
  {
    "id": "pb_mwks478rfnta",
    "ten": "Phòng Dự án",
    "thuTu": 2
  },
  {
    "id": "pb_mwks8sh9izfj",
    "ten": "Phòng Kỹ thuật Dự án",
    "thuTu": 3
  },
  {
    "id": "pb_mwks8v7xni8s",
    "ten": "Phòng Thiết kế",
    "thuTu": 4
  },
  {
    "id": "pb_mwks94tpdw34",
    "ten": "Phòng QS",
    "thuTu": 5
  },
  {
    "id": "pb_mwks98by9i7q",
    "ten": "Phòng Mua hàng",
    "thuTu": 6
  },
  {
    "id": "pb_mwks9cdxak5r",
    "ten": "Phòng Kế toán",
    "thuTu": 7
  },
  {
    "id": "pb_mwkt1a45roqh",
    "ten": "Phòng Marketing",
    "thuTu": 8
  },
  {
    "id": "pb_mwkt7ddokzbu",
    "ten": "Phòng HCNS",
    "thuTu": 9
  },
  {
    "id": "pb_mwksbw45jgb8",
    "ten": "Phòng Kỹ thuật sản xuất",
    "thuTu": 9,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwks9y4voj2w",
    "ten": "Nhà máy sản xuất",
    "thuTu": 10
  },
  {
    "id": "pb_mwksbz05jf2y",
    "ten": "Phòng Kế hoạch",
    "thuTu": 10,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwkscatl2h4m",
    "ten": "Xưởng gia công",
    "thuTu": 11,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwkscwjk8rlo",
    "ten": "Bộ phận sơn PU",
    "thuTu": 12,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwkse0z3uq09",
    "ten": "Bộ phận lắp ráp hoàn thiện",
    "thuTu": 13,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwksebtulhae",
    "ten": "Bộ phận đóng gói",
    "thuTu": 14,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwksh54l7c16",
    "ten": "Quản lý kho - mua hàng",
    "thuTu": 15,
    "chaId": "pb_mwks9y4voj2w"
  },
  {
    "id": "pb_mwkth4n8afuu",
    "ten": "Phòng QAQC",
    "thuTu": 18,
    "chaId": "pb_mwks9y4voj2w"
  }
];

/** Chức vụ — mỗi chức vụ là một vị trí hệ thống (viTri) */
export const CHUC_VU_MAC_DINH: Array<{ id: string; ten: string; phongBanId: string; viTri: string; thuTu: number; moTa?: string }> = [
  {
    "id": "cv_mwksido2b1u6",
    "ten": "Tổng giám đốc",
    "phongBanId": "pb_mwks3vnyiy91",
    "viTri": "ceo",
    "thuTu": 0
  },
  {
    "id": "cv_mwksje183x5u",
    "ten": "Trưởng phòng kinh doanh",
    "phongBanId": "pb_mwks455okmj1",
    "viTri": "vt_truong_phong_kinh_doanh",
    "thuTu": 1
  },
  {
    "id": "cv_mwksmptbptcy",
    "ten": "Nhân viên kinh doanh",
    "phongBanId": "pb_mwks455okmj1",
    "viTri": "sale_staff",
    "thuTu": 2
  },
  {
    "id": "cv_mwksolfgbftj",
    "ten": "Quản lý dự án",
    "phongBanId": "pb_mwks478rfnta",
    "viTri": "project_lead",
    "thuTu": 3
  },
  {
    "id": "cv_mwksopxfyp6i",
    "ten": "Chỉ huy trưởng",
    "phongBanId": "pb_mwks478rfnta",
    "viTri": "site_commander",
    "thuTu": 4
  },
  {
    "id": "cv_mwksot1swpt4",
    "ten": "Giám sát thi công",
    "phongBanId": "pb_mwks478rfnta",
    "viTri": "vt_giam_sat_thi_cong",
    "thuTu": 5
  },
  {
    "id": "cv_mwksqddfi4qd",
    "ten": "Trưởng phòng Kỹ thuật dự án",
    "phongBanId": "pb_mwks8sh9izfj",
    "viTri": "vt_truong_phong_ky_thuat_du",
    "thuTu": 6
  },
  {
    "id": "cv_mwksy22q4jok",
    "ten": "Nhân viên kỹ thuật dự án",
    "phongBanId": "pb_mwks8sh9izfj",
    "viTri": "vt_nhan_vien_ky_thuat_du_an",
    "thuTu": 7
  },
  {
    "id": "cv_mwksyu1yuty0",
    "ten": "Trưởng phòng thiết kế",
    "phongBanId": "pb_mwks8v7xni8s",
    "viTri": "vt_truong_phong_thiet_ke",
    "thuTu": 8
  },
  {
    "id": "cv_mwksywx9jo3f",
    "ten": "Nhân viên thiết kế",
    "phongBanId": "pb_mwks8v7xni8s",
    "viTri": "vt_nhan_vien_thiet_ke",
    "thuTu": 9
  },
  {
    "id": "cv_mwkszsyf4cgp",
    "ten": "Trưởng phòng QS",
    "phongBanId": "pb_mwks94tpdw34",
    "viTri": "vt_truong_phong_qs",
    "thuTu": 10
  },
  {
    "id": "cv_mwkszx176etv",
    "ten": "Nhân viên QS",
    "phongBanId": "pb_mwks94tpdw34",
    "viTri": "vt_nhan_vien_qs",
    "thuTu": 11
  },
  {
    "id": "cv_mwkt25a8x3h1",
    "ten": "Trưởng phòng mua hàng",
    "phongBanId": "pb_mwks98by9i7q",
    "viTri": "vt_truong_phong_mua_hang",
    "thuTu": 12
  },
  {
    "id": "cv_mwkt27h6zpak",
    "ten": "Nhân viên mua hàng",
    "phongBanId": "pb_mwks98by9i7q",
    "viTri": "purchasing_staff",
    "thuTu": 13
  },
  {
    "id": "cv_mwkt70n8oxkb",
    "ten": "Kế toán trưởng",
    "phongBanId": "pb_mwks9cdxak5r",
    "viTri": "accountant",
    "thuTu": 14
  },
  {
    "id": "cv_mwkt8xko7v4l",
    "ten": "Trưởng phòng Marketing",
    "phongBanId": "pb_mwkt1a45roqh",
    "viTri": "vt_truong_phong_marketing",
    "thuTu": 15
  },
  {
    "id": "cv_mwkt96h3paeu",
    "ten": "Trưởng phòng HCNS",
    "phongBanId": "pb_mwkt7ddokzbu",
    "viTri": "vt_truong_phong_hcns",
    "thuTu": 16
  },
  {
    "id": "cv_mwkt9s7fnmv3",
    "ten": "Trưởng phòng kỹ thuật sản xuất",
    "phongBanId": "pb_mwksbw45jgb8",
    "viTri": "vt_truong_phong_ky_thuat",
    "thuTu": 17
  },
  {
    "id": "cv_mwkta7zxm4qa",
    "ten": "Nhân viên kỹ thuật sản xuất",
    "phongBanId": "pb_mwksbw45jgb8",
    "viTri": "vt_nhan_vien_ky_thuat_san_x",
    "thuTu": 18
  },
  {
    "id": "cv_mwktaf2qwwcl",
    "ten": "Trưởng phòng kế hoạch",
    "phongBanId": "pb_mwksbz05jf2y",
    "viTri": "vt_truong_phong_ke_hoach",
    "thuTu": 19
  },
  {
    "id": "cv_mwktarshgja7",
    "ten": "Nhân viên kế hoạch",
    "phongBanId": "pb_mwksbz05jf2y",
    "viTri": "vt_nhan_vien_ke_hoach",
    "thuTu": 20
  },
  {
    "id": "cv_mwktdx0za2oz",
    "ten": "Quản đốc",
    "phongBanId": "pb_mwkscatl2h4m",
    "viTri": "vt_quan_doc",
    "thuTu": 21
  },
  {
    "id": "cv_mwkte2v0op5o",
    "ten": "Tổ trưởng sản xuất",
    "phongBanId": "pb_mwkscatl2h4m",
    "viTri": "vt_to_truong_san_xuat",
    "thuTu": 22
  },
  {
    "id": "cv_mwkthuxoqzop",
    "ten": "Tổ trưởng CNC",
    "phongBanId": "pb_mwkscatl2h4m",
    "viTri": "vt_to_truong_cnc",
    "thuTu": 23
  },
  {
    "id": "cv_mwktu550a2mb",
    "ten": "Tổ trưởng PU",
    "phongBanId": "pb_mwkscwjk8rlo",
    "viTri": "vt_to_truong_pu",
    "thuTu": 24
  },
  {
    "id": "cv_mwktvdlm15uf",
    "ten": "Tổ trưởng lắp ráp hoàn thiện",
    "phongBanId": "pb_mwkse0z3uq09",
    "viTri": "vt_to_truong_lap_rap_hoan_t",
    "thuTu": 25
  },
  {
    "id": "cv_mwktz0zka7ta",
    "ten": "Tổ trưởng đóng gói",
    "phongBanId": "pb_mwksebtulhae",
    "viTri": "vt_to_truong_dong_goi",
    "thuTu": 26
  },
  {
    "id": "cv_mwktz80cimyk",
    "ten": "Tổ phó đóng gói",
    "phongBanId": "pb_mwksebtulhae",
    "viTri": "vt_to_pho_dong_goi",
    "thuTu": 27
  },
  {
    "id": "cv_mwkuj4z5s6ib",
    "ten": "Nhân viên kho",
    "phongBanId": "pb_mwksh54l7c16",
    "viTri": "vt_nhan_vien_kho",
    "thuTu": 28
  },
  {
    "id": "cv_mwkuk5rwmsy1",
    "ten": "Nhân viên QAQC",
    "phongBanId": "pb_mwkth4n8afuu",
    "viTri": "vt_nhan_vien_qaqc",
    "thuTu": 29
  }
];

/** Vị trí hệ thống: tạo thêm (them) + chỉnh vị trí có sẵn (sua) + vị trí có sẵn đã xoá (xoa) — cùng dạng configs/viTriHeThong */
export const VI_TRI_MAC_DINH: { them: any[]; sua: Record<string, any>; xoa: string[] } = {
  them: [
  {
    "ten": "SALE MANAGER",
    "tenViet": "Trưởng phòng kinh doanh",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "sales",
      "crm-customers",
      "customers",
      "contracts-customer",
      "hr-catalog",
      "project-registry",
      "production-orders",
      "scanner"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_kinh_doanh",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ],
    "quanLy": [
      "sale_staff"
    ]
  },
  {
    "ten": "GIÁM SÁT THI CÔNG",
    "tenViet": "Giám sát thi công",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "project-registry",
      "construction-scope",
      "construction-log",
      "construction-progress",
      "quality-dossier",
      "supply-request",
      "site-receipt",
      "crm-customers",
      "customers",
      "hr-catalog",
      "scanner",
      "production-orders"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "project_lead",
    "ma": "vt_giam_sat_thi_cong",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ],
    "giaoQuyen": false
  },
  {
    "ten": "TRƯỞNG PHÒNG KỸ THUẬT DỰ ÁN",
    "tenViet": "Trưởng phòng Kỹ thuật dự án",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "project-registry",
      "production-orders",
      "scanner"
    ],
    "mau": "bg-emerald-100 text-emerald-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_ky_thuat_du",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "NHÂN VIÊN KỸ THUẬT DỰ ÁN",
    "tenViet": "Nhân viên kỹ thuật dự án",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "production-orders",
      "scanner"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "vt_truong_phong_ky_thuat_du",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_ky_thuat_du_an",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG THIẾT KẾ",
    "tenViet": "Trưởng phòng thiết kế",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "crm-customers",
      "customers",
      "hr-catalog"
    ],
    "mau": "bg-blue-100 text-blue-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_thiet_ke",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "NHÂN VIÊN THIẾT KẾ",
    "tenViet": "Nhân viên thiết kế",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "vt_truong_phong_thiet_ke",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_thiet_ke",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG QS",
    "tenViet": "Trưởng phòng QS",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "crm-customers",
      "customers",
      "contracts-customer",
      "hr-catalog"
    ],
    "mau": "bg-violet-100 text-violet-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_qs",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "NHÂN VIÊN QS",
    "tenViet": "Nhân viên QS",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "crm-customers",
      "customers",
      "contracts-customer",
      "hr-catalog"
    ],
    "mau": "bg-violet-100 text-violet-700",
    "thuoc": "vt_truong_phong_qs",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_qs",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG MUA HÀNG",
    "tenViet": "Trưởng phòng mua hàng",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "supply-request",
      "purchase-request",
      "supplier-orders",
      "contracts-supplier",
      "goods-receipt",
      "inventory",
      "suppliers",
      "materials-catalog",
      "supply-export"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_mua_hang",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG MARKETING",
    "tenViet": "Trưởng phòng Marketing",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_marketing",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG HCNS",
    "tenViet": "Trưởng phòng HCNS",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "hr-business-trip",
      "hr-payroll",
      "hr-office",
      "hr-attendance",
      "hr-catalog",
      "hr-employees",
      "personal-requests"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_hcns",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG KỸ THUẬT SẢN XUẤT",
    "tenViet": "Trưởng phòng kỹ thuật sản xuất",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "project-registry"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_ky_thuat",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "NHÂN VIÊN KỸ THUẬT SẢN XUẤT",
    "tenViet": "Nhân viên kỹ thuật sản xuất",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "vt_truong_phong_ky_thuat",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_ky_thuat_san_x",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TRƯỞNG PHÒNG KẾ HOẠCH",
    "tenViet": "Trưởng phòng kế hoạch",
    "moTa": "",
    "cap": "quan_ly",
    "tabs": [
      "project-registry",
      "construction-scope",
      "construction-log",
      "construction-progress",
      "site-receipt",
      "quality-dossier",
      "engineering",
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station",
      "supply-request",
      "purchase-request",
      "supplier-orders",
      "contracts-supplier",
      "goods-receipt",
      "inventory",
      "suppliers",
      "materials-catalog",
      "supply-export",
      "outsourcing",
      "outsourcing-contracts"
    ],
    "mau": "bg-pink-100 text-pink-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_truong_phong_ke_hoach",
    "tuyChinh": true,
    "vaiTroCu": [
      "mod_x1"
    ]
  },
  {
    "ten": "NHÂN VIÊN KẾ HOẠCH",
    "tenViet": "Nhân viên kế hoạch",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "production-orders",
      "stats",
      "planning",
      "engineering",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station",
      "supply-request",
      "purchase-request",
      "supplier-orders",
      "contracts-supplier",
      "goods-receipt",
      "inventory",
      "materials-catalog",
      "suppliers",
      "supply-export",
      "outsourcing",
      "outsourcing-contracts"
    ],
    "mau": "bg-orange-100 text-orange-700",
    "thuoc": "vt_truong_phong_ke_hoach",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_ke_hoach",
    "tuyChinh": true,
    "vaiTroCu": [
      "mod_x1"
    ]
  },
  {
    "ten": "QUẢN ĐỐC",
    "tenViet": "Quản đốc",
    "moTa": "",
    "cap": "quan_ly_cap_trung",
    "tabs": [
      "engineering",
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station",
      "goods-receipt",
      "inventory",
      "suppliers",
      "materials-catalog",
      "outsourcing",
      "outsourcing-contracts"
    ],
    "mau": "bg-violet-100 text-violet-700",
    "thuoc": "production_director",
    "giaoQuyen": false,
    "ma": "vt_quan_doc",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TỔ TRƯỞNG SẢN XUẤT",
    "tenViet": "Tổ trưởng sản xuất",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station"
    ],
    "mau": "bg-violet-100 text-violet-700",
    "thuoc": "production_manager",
    "giaoQuyen": false,
    "ma": "vt_to_truong_san_xuat",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TỔ TRƯỞNG CNC",
    "tenViet": "Tổ trưởng CNC",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station",
      "inventory",
      "goods-receipt",
      "materials-catalog",
      "suppliers"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "production_manager",
    "giaoQuyen": false,
    "ma": "vt_to_truong_cnc",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TỔ TRƯỞNG PU",
    "tenViet": "Tổ trưởng PU",
    "moTa": "",
    "cap": "quan_ly_cap_trung",
    "tabs": [
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_to_truong_pu",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TỔ TRƯỞNG LẮP RÁP HOÀN THIỆN",
    "tenViet": "Tổ trưởng lắp ráp hoàn thiện",
    "moTa": "",
    "cap": "quan_ly_cap_trung",
    "tabs": [
      "engineering",
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_to_truong_lap_rap_hoan_t",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TỔ TRƯỞNG ĐÓNG GÓI",
    "tenViet": "Tổ trưởng đóng gói",
    "moTa": "",
    "cap": "quan_ly_cap_trung",
    "tabs": [
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_to_truong_dong_goi",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "TỔ PHÓ ĐÓNG GÓI",
    "tenViet": "Tổ phó đóng gói",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "stats",
      "production-orders",
      "delivery",
      "planning",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_to_pho_dong_goi",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "NHÂN VIÊN KHO",
    "tenViet": "Nhân viên kho",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "supplier-orders",
      "goods-receipt",
      "inventory",
      "suppliers",
      "materials-catalog",
      "scanner",
      "qc-kpi",
      "production-orders",
      "outsourcing",
      "outsourcing-contracts"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_kho",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  },
  {
    "ten": "NHÂN VIÊN QAQC",
    "tenViet": "Nhân viên QAQC",
    "moTa": "",
    "cap": "nhan_vien",
    "tabs": [
      "engineering",
      "production-orders",
      "stats",
      "planning",
      "delivery",
      "qc",
      "qc-kpi",
      "scanner",
      "packing",
      "loading",
      "printer-station"
    ],
    "mau": "bg-slate-200 text-slate-700",
    "thuoc": "",
    "giaoQuyen": false,
    "ma": "vt_nhan_vien_qaqc",
    "tuyChinh": true,
    "vaiTroCu": [
      "member"
    ]
  }
],
  sua: {
  "sale_staff": {
    "tabs": [
      "crm-customers",
      "contracts-customer",
      "customers",
      "hr-catalog",
      "production-orders",
      "scanner"
    ],
    "mau": "bg-amber-100 text-amber-700"
  },
  "project_lead": {
    "tabs": [
      "project-registry",
      "construction-scope",
      "construction-log",
      "construction-progress",
      "quality-dossier",
      "site-receipt",
      "crm-customers",
      "customers",
      "contracts-customer",
      "hr-catalog",
      "production-orders",
      "scanner",
      "supply-request"
    ]
  },
  "site_commander": {
    "tabs": [
      "project-registry",
      "construction-scope",
      "construction-log",
      "construction-progress",
      "quality-dossier",
      "site-receipt",
      "crm-customers",
      "customers",
      "hr-catalog",
      "supply-request",
      "scanner",
      "production-orders"
    ]
  },
  "purchasing_staff": {
    "cap": "quan_ly",
    "tabs": [
      "supply-request",
      "purchase-request",
      "supplier-orders",
      "contracts-supplier",
      "goods-receipt",
      "inventory",
      "suppliers",
      "materials-catalog",
      "supply-export"
    ],
    "thuoc": ""
  },
  "accountant": {
    "tabs": [
      "payment",
      "finance-transactions",
      "cash-flow",
      "finance-receipts",
      "finance-payments",
      "finance-loans",
      "budget",
      "financial-report",
      "finance-export",
      "supply-export",
      "contracts-customer",
      "contracts-supplier",
      "hr-payroll",
      "hr-business-trip",
      "personal-requests",
      "inventory",
      "sales",
      "crm-customers",
      "customers",
      "hr-employees",
      "hr-catalog",
      "hr-attendance",
      "hr-office",
      "supply-request",
      "supplier-orders",
      "purchase-request",
      "goods-receipt",
      "suppliers",
      "materials-catalog"
    ]
  }
},
  xoa: [],
};

/** Vị trí được duyệt ở từng bước phê duyệt */
export const BUOC_DUYET_MAC_DINH: Record<string, string[]> = {
  "lap_dnvt_du_an": [
    "planning_manager",
    "project_manager",
    "project_lead",
    "vt_truong_phong_ke_hoach",
    "vt_nhan_vien_ke_hoach"
  ],
  "lap_dnvt_cong_truong": [
    "project_manager",
    "project_lead",
    "site_commander",
    "site_supervisor",
    "vt_giam_sat_thi_cong"
  ],
  "lap_dnvt_xuong": [
    "warehouse_manager",
    "vt_nhan_vien_kho"
  ],
  "lap_dnmh_xuong": [
    "purchasing_manager",
    "purchasing_staff",
    "vt_truong_phong_mua_hang"
  ],
  "lap_dnvt_van_phong": [
    "office_admin",
    "hr_manager",
    "hr_staff",
    "vt_truong_phong_hcns"
  ],
  "gcn_ke_hoach_kiem": [
    "planning_manager",
    "vt_truong_phong_ke_hoach",
    "vt_nhan_vien_ke_hoach"
  ],
  "gcn_ceo_duyet": [
    "ceo"
  ],
  "chot_wbs": [
    "project_manager",
    "project_lead",
    "ceo"
  ],
  "gnct_ngoai_wbs_qlda": [
    "project_lead",
    "project_manager"
  ],
  "gnct_ngoai_wbs_ceo": [
    "ceo"
  ],
  "dnvt_ct_qlda": [
    "project_manager"
  ],
  "dnvt_ct_ceo": [
    "ceo"
  ],
  "dntp_qlda": [
    "project_manager"
  ],
  "dntp_ceo": [
    "ceo"
  ],
  "tttp_tbp": [
    "project_manager"
  ],
  "tttp_ceo": [
    "ceo"
  ],
  "tao_don_hang_sx": [
    "planning_manager",
    "vt_truong_phong_ke_hoach"
  ],
  "tao_phieu_len_hang": [
    "ceo",
    "production_director",
    "planning_manager",
    "vt_truong_phong_ke_hoach",
    "vt_nhan_vien_ke_hoach",
    "production_manager",
    "production_staff"
  ],
  "up_anh_phieu_len_hang": [
    "ceo",
    "production_director",
    "planning_manager",
    "vt_truong_phong_ke_hoach",
    "vt_nhan_vien_ke_hoach",
    "production_manager",
    "production_staff"
  ],
  "bat_dau_sx": [
    "production_director",
    "vt_truong_phong_ke_hoach"
  ],
  "bat_dau_sx_thieu_ho_so": [
    "production_director",
    "ceo",
    "vt_truong_phong_ke_hoach"
  ],
  "tao_phieu_qc": [
    "ceo",
    "production_director",
    "planning_manager",
    "production_manager",
    "production_staff",
    "qc_manager",
    "qc_staff"
  ],
  "nghiem_thu_qc": [
    "qc_manager",
    "qc_staff",
    "production_director",
    "vt_nhan_vien_qaqc"
  ],
  "dong_ncr": [
    "qc_manager",
    "project_manager",
    "project_lead"
  ],
  "chot_ho_so_cl": [
    "project_manager",
    "ceo",
    "project_lead"
  ],
  "duyet_dncc": [
    "production_director"
  ],
  "duyet_dnmh": [
    "ceo"
  ],
  "kho_nhan_hang": [
    "warehouse_manager",
    "vt_nhan_vien_kho"
  ],
  "lap_dntt": [
    "purchasing_manager",
    "purchasing_staff",
    "vt_truong_phong_mua_hang"
  ],
  "dntt_ngan_sach": [
    "accountant"
  ],
  "dntt_ceo": [
    "ceo"
  ],
  "dntt_ke_hoach": [
    "accountant"
  ],
  "dntt_chi_tien": [
    "accountant"
  ],
  "ceo_duyet_ca_nhan": [
    "ceo"
  ],
  "cap_thiet_bi": [
    "office_admin",
    "hr_manager",
    "hr_staff"
  ],
  "chi_tam_ung_cong_tac": [
    "accountant",
    "accountant_staff"
  ],
  "duyet_bang_luong": [
    "ceo"
  ]
};
