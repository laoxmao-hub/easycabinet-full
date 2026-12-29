import { useState } from 'react';
import { Search, FileText, SlidersHorizontal, Database } from 'lucide-react';
import { ProjectEntry, UserProfile } from '../types';
import { useAuth } from '../lib/AuthContext';
import { ExcelImportScreen } from './ExcelImportScreen';
import { ModuleFilterScreen } from './ModuleFilterScreen';


interface ExtensionsScreenProps {
 projectEntries: ProjectEntry[];
 allUsers: UserProfile[];
 role: string | null;
 onNavigateToTab?: (tab: any) => void;
 /** Dự án đang mở ở phân hệ gọi tới: công cụ nạp dữ liệu không hỏi lại dự án */
 duAnCoDinh?: string;
}






function RawDataLookupPanel({ projectEntries }: { projectEntries: ProjectEntry[] }) {
 const [searchTerm, setSearchTerm] = useState('');
 const [selectedEntry, setSelectedEntry] = useState<ProjectEntry | null>(null);

 const filtered = searchTerm.trim()
   ? projectEntries.filter(e =>
       e.moduleCode?.toLowerCase().includes(searchTerm.toLowerCase()) ||
       e.cluster?.toLowerCase().includes(searchTerm.toLowerCase()) ||
       e.projectCode?.toLowerCase().includes(searchTerm.toLowerCase())
     )
   : projectEntries.slice(0, 20);

 return (
   <div className="bg-white border border-slate-200 rounded-lg p-4">
     <h4 className="text-sm font-black text-slate-800 uppercase mb-3">Tra Cứu Dữ Liệu Thô</h4>
     <div className="flex items-center gap-2 mb-4">
       <div className="relative flex-1">
         <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
         <input
           type="text"
           value={searchTerm}
           onChange={(e) => { setSearchTerm(e.target.value); setSelectedEntry(null); }}
           placeholder="Tìm theo mã module, cụm, dự án..."
           className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-indigo-400"
         />
       </div>
       <span className="text-[10px] text-slate-400 font-bold">{filtered.length} kết quả</span>
     </div>

     <div className="max-h-[500px] overflow-y-auto space-y-1">
       {filtered.map((entry) => (
         <div
           key={entry.id}
           onClick={() => setSelectedEntry(selectedEntry?.id === entry.id ? null : entry)}
           className={`p-2.5 rounded-lg border cursor-pointer transition-all ${
             selectedEntry?.id === entry.id
               ? 'border-indigo-300 bg-indigo-100'
               : 'border-slate-100 hover:border-slate-200 hover:bg-slate-100'
           }`}
         >
           <div className="flex items-center justify-between">
             <span className="text-xs font-black text-slate-700">{entry.moduleCode}</span>
             <span className="text-[9px] text-slate-400">{entry.cluster}</span>
           </div>
           {selectedEntry?.id === entry.id && (
             <pre className="mt-2 p-2 bg-slate-900 text-emerald-400 text-[9px] rounded overflow-x-auto max-h-60">
               {JSON.stringify(entry, null, 2)}
             </pre>
           )}
         </div>
       ))}
     </div>
   </div>
 );
}

export function ExtensionsScreen({ projectEntries, allUsers, role, onNavigateToTab, duAnCoDinh }: ExtensionsScreenProps) {
 const { roles, hasRole } = useAuth();

 // Sub Tab states
 type SubTab = 'import_excel' | 'module_filter' | 'raw_lookup';

 const subTabs = [
 {
 id: 'import_excel' as const,
 label: 'Nạp Dữ Liệu Dự Án',
 icon: FileText,
 roles: ['admin'],
 },
 {
 id: 'raw_lookup' as const,
 label: 'Tra Cứu Dữ Liệu Thô',
 icon: Database,
 roles: ['admin'],
 },
 {
 id: 'module_filter' as const,
 label: 'Lọc Hàng',
 icon: SlidersHorizontal,
 roles: ['admin', 'member', 'mod_x1', 'mod_x2', 'mod_qc'],
 }
 ];

 const allowedTabs = subTabs.filter(tab => tab.roles.some(r => roles.includes(r)));

 const [activeSubTab, setActiveSubTab] = useState<SubTab>(() => {
 const params = new URLSearchParams(window.location.search);
 const page = params.get('page');
 
 if (page === 'excel' && hasRole('admin')) {
 return 'import_excel';
 }
 if (page === 'filter') {
 return 'module_filter';
 }

 // Fallback to first allowed tab
 const firstAllowed = subTabs.find(tab => tab.roles.some(r => roles.includes(r)));
 return firstAllowed ? firstAllowed.id : 'module_filter';
 });

 const renderSubTabContent = () => {
   switch (activeSubTab) {
     case 'import_excel':
       return <ExcelImportScreen onComplete={() => {}} duAnCoDinh={duAnCoDinh} />;
     case 'module_filter':
       return <ModuleFilterScreen projectEntries={projectEntries} />;
     case 'raw_lookup':
       return <RawDataLookupPanel projectEntries={projectEntries} />;
     default:
       return <ModuleFilterScreen projectEntries={projectEntries} />;
   }
 };

 return (
   <div className="p-4 md:p-6 space-y-4">
     {/* Sub Tabs Navigation */}
     <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 overflow-x-auto">
       {allowedTabs.map((tab) => {
         const Icon = tab.icon;
         return (
           <button
             key={tab.id}
             onClick={() => setActiveSubTab(tab.id)}
             className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider whitespace-nowrap transition-all ${
               activeSubTab === tab.id
                 ? 'bg-white text-indigo-600 shadow-sm'
                 : 'text-slate-500 hover:text-slate-700'
             }`}
           >
             <Icon size={14} />
             {tab.label}
           </button>
         );
       })}
     </div>

     {/* Sub Tab Content */}
     <div>{renderSubTabContent()}</div>
   </div>
 );
}
