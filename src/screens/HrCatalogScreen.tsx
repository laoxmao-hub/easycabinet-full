/**
 * QUẢN LÝ HCNS → DANH MỤC TỔ CHỨC
 * Cây cơ cấu tổ chức: bộ phận lồng nhau (Khối → Phòng → …), mỗi bộ phận chứa chức vụ; chức vụ gắn vị trí hệ thống (quyền).
 * Hồ sơ nhân viên chọn bộ phận, chức vụ từ cây này. Xem src/components/CoCauToChuc.tsx.
 */
import { FolderTree } from 'lucide-react';
import React from 'react';
import { CoCauToChuc } from '../components/CoCauToChuc';

const HrCatalogScreen: React.FC = () => (
  <div className="space-y-4 pb-24 lg:pb-8">
    <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm">
      <h2 className="text-lg font-black text-slate-800 flex items-center gap-2"><FolderTree size={20} className="text-indigo-600" /> Danh mục tổ chức</h2>
      <p className="text-xs text-slate-500 mt-0.5">Cơ cấu bộ phận, chức vụ để gán khi tạo hồ sơ nhân viên. Mỗi chức vụ gắn một vị trí hệ thống — vị trí quyết định quyền truy cập và bước duyệt.</p>
    </div>
    <CoCauToChuc cheDo="hcns" />
  </div>
);

export default HrCatalogScreen;
