/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, getDocs } from 'firebase/firestore';
import { Boxes, Building2, ClipboardList, Database, Layers, Loader2, LucideIcon, Package } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { db } from '../lib/firebase';
import { useLanguage } from '../lib/LanguageContext';

/**
 * Khung màn hình cho các module đang xây dựng.
 * Không phải trang trống: hiển thị luôn dữ liệu nền dùng chung mà module sẽ khai thác,
 * để người dùng thấy được module này sẽ đọc/ghi vào đâu.
 */

export interface ModuleScaffoldProps {
  moduleId: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  /** Các nghiệp vụ dự kiến của module */
  features: string[];
  /** Bảng dữ liệu nền mà module này dùng chung với phần còn lại của hệ thống */
  sharedData: Array<'projects' | 'boq' | 'bom' | 'materialTypes' | 'materials' | 'suppliers'>;
}

const SHARED_DATA_META: Record<
  string,
  { label: string; collectionPath: string; icon: LucideIcon; note: string }
> = {
  projects: {
    label: 'Mã Dự Án',
    collectionPath: 'projectConfigs',
    icon: Layers,
    note: 'Khoá liên kết chính giữa mọi phân hệ',
  },
  boq: {
    label: 'BOQ',
    collectionPath: 'projectBOQ',
    icon: ClipboardList,
    note: 'Khối lượng theo dự án',
  },
  bom: {
    label: 'BOM',
    collectionPath: 'materialBOM',
    icon: Package,
    note: 'Định mức vật tư theo cấu kiện',
  },
  materialTypes: {
    label: 'Chủng Loại Vật Tư',
    collectionPath: 'materialCategories',
    icon: Database,
    note: 'Phân nhóm dùng chung toàn hệ thống',
  },
  materials: {
    label: 'Vật Tư',
    collectionPath: 'materials',
    icon: Boxes,
    note: 'Danh mục vật tư trung tâm',
  },
  suppliers: {
    label: 'Nhà Cung Cấp',
    collectionPath: 'suppliers',
    icon: Building2,
    note: 'Đối tác cung ứng',
  },
};

const ModuleScaffoldScreen: React.FC<ModuleScaffoldProps> = ({
  title,
  subtitle,
  icon: Icon,
  features,
  sharedData,
}) => {
  const { t } = useLanguage();
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(true);

  // Đếm số bản ghi thực tế của từng bảng nền, để biết dữ liệu đã có hay chưa
  useEffect(() => {
    let alive = true;
    (async () => {
      const result: Record<string, number | null> = {};
      for (const key of sharedData) {
        const meta = SHARED_DATA_META[key];
        if (!meta) continue;
        try {
          const snap = await getDocs(collection(db, meta.collectionPath));
          result[key] = snap.size;
        } catch {
          result[key] = null;
        }
      }
      if (alive) {
        setCounts(result);
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [sharedData]);

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Tiêu đề module */}
      <div className="bg-white p-4 rounded-lg border border-gray-100 shadow-sm flex items-start gap-4">
        <div className="w-12 h-12 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
          <Icon size={24} />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-black text-slate-800 uppercase tracking-tight">{t(title)}</h1>
          <p className="text-xs text-slate-500 mt-1">{subtitle}</p>
        </div>
        <span className="ml-auto shrink-0 text-[10px] font-black uppercase tracking-widest bg-amber-100 text-amber-700 px-2.5 py-1.5 rounded-lg">
          Đang xây dựng
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Nghiệp vụ dự kiến */}
        <div className="lg:col-span-2 bg-white p-5 rounded-lg border border-gray-100 shadow-sm">
          <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center mb-4">
            <span className="w-2 h-2 bg-indigo-600 mr-2 rounded-full" />
            Nghiệp vụ của phân hệ
          </h3>
          <div className="space-y-2">
            {features.map((f, i) => (
              <div
                key={i}
                className="flex items-center gap-3 bg-slate-100 border border-slate-200 rounded-lg px-3 py-2.5"
              >
                <span className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-500 text-[10px] font-black flex items-center justify-center shrink-0">
                  {i + 1}
                </span>
                <span className="text-sm text-slate-700">{f}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Dữ liệu nền dùng chung */}
        <div className="bg-white p-5 rounded-lg border border-gray-100 shadow-sm">
          <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest flex items-center mb-4">
            <span className="w-2 h-2 bg-emerald-600 mr-2 rounded-full" />
            Dữ liệu nền dùng chung
          </h3>

          <div className="space-y-2">
            {sharedData.map((key) => {
              const meta = SHARED_DATA_META[key];
              if (!meta) return null;
              const MetaIcon = meta.icon;
              const count = counts[key];
              return (
                <div
                  key={key}
                  className="flex items-center gap-3 border border-slate-200 rounded-lg px-3 py-2.5"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <MetaIcon size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-slate-700 uppercase tracking-tight truncate">
                      {meta.label}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{meta.note}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    {loading ? (
                      <Loader2 size={14} className="animate-spin text-slate-300" />
                    ) : count === null ? (
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        Chưa có
                      </span>
                    ) : (
                      <span className="text-sm font-black text-slate-800">{count}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[10px] text-slate-400 mt-4 leading-relaxed">
            Các phân hệ đọc và ghi trên cùng một bộ dữ liệu nền, liên kết qua Mã Dự Án. Không tạo
            bảng riêng để tránh lệch số liệu giữa các bộ phận.
          </p>
        </div>
      </div>
    </div>
  );
};

export default ModuleScaffoldScreen;
