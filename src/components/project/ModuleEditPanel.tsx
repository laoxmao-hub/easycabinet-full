import React, { useState, useMemo } from 'react';
import { X, Save, Loader2, Tag, Boxes, Layers, RotateCw, Ban, Pencil, Hash, Info, Search } from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useAuth } from '../../lib/AuthContext';
import { useLanguage } from '../../lib/LanguageContext';
import { ProjectEntry } from '../../types';
import { updateProjectModule } from '../../lib/dualWrite';
import { MatchLogEntry } from './ModuleThreeViewer';

interface ModuleEditPanelProps {
 entry: ProjectEntry;
 onClose: () => void;
 onSaved?: () => void;
 matchLogs?: MatchLogEntry[];
}

export function ModuleEditPanel({ entry, onClose, onSaved, matchLogs = [] }: ModuleEditPanelProps) {
 const { user } = useAuth();
 const { t } = useLanguage();
 const [displayName, setDisplayName] = useState(entry.displayName || '');
 const [objectName, setObjectName] = useState(entry.objectName || '');
 const [objectClusterName, setObjectClusterName] = useState(entry.objectClusterName || '');
 const [clearKeyExcludes, setClearKeyExcludes] = useState(entry.clearKeyExcludes || '');
 const [fadedKeyExcludes, setFadedKeyExcludes] = useState(entry.fadedKeyExcludes || '');
 const [cameraAngle, setCameraAngle] = useState<string>(
  entry.cameraAngle != null ? String(entry.cameraAngle) : '',
 );
 const [saving, setSaving] = useState(false);
 const [activeTab, setActiveTab] = useState<'edit' | 'matchLog'>('edit');
 const [logSearch, setLogSearch] = useState('');
 const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
 const [applying, setApplying] = useState(false);

 // Match log stats
 const visibleLogs = matchLogs.filter((l) => l.state !== 'hidden');
 const clearLogs = visibleLogs.filter((l) => l.state === 'clear');
 const fadedLogs = visibleLogs.filter((l) => l.state === 'faded');
 const hiddenLogs = matchLogs.filter((l) => l.state === 'hidden');

 const filteredLogs = useMemo(() => {
  if (!logSearch.trim()) return matchLogs;
  const q = logSearch.toLowerCase();
  return matchLogs.filter(
   (l) =>
    l.name.toLowerCase().includes(q) ||
    (l.displayName && l.displayName.toLowerCase().includes(q)) ||
    (l.matchedKey && l.matchedKey.toLowerCase().includes(q)) ||
    l.state.toLowerCase().includes(q),
  );
 }, [matchLogs, logSearch]);

 // Trạng thái gán tay theo tên object
 const overrides = entry.objectStateOverrides || null;
 const hasOverrides = !!overrides && Object.keys(overrides).length > 0;
 const forcedCount = overrides
  ? filteredLogs.filter((l) => overrides[l.name]).length
  : 0;

 const allFilteredSelected =
  filteredLogs.length > 0 && filteredLogs.every((l) => selectedNames.has(l.name));

 const toggleSelect = (name: string) => {
  setSelectedNames((prev) => {
   const next = new Set(prev);
   if (next.has(name)) next.delete(name);
   else next.add(name);
   return next;
  });
 };

 const toggleSelectAll = () => {
  setSelectedNames(allFilteredSelected ? new Set() : new Set(filteredLogs.map((l) => l.name)));
 };

 // Gán trạng thái cho các object đang chọn, lưu thẳng vào module
 const applyState = async (state: 'clear' | 'faded' | 'hidden') => {
  if (!user || selectedNames.size === 0) return;
  setApplying(true);
  try {
   const next: Record<string, 'clear' | 'faded' | 'hidden'> = { ...(overrides || {}) };
   selectedNames.forEach((n) => {
    next[n] = state;
   });
   await updateProjectModule(
    entry.id,
    { objectStateOverrides: Object.keys(next).length > 0 ? next : null },
    entry.projectCode,
   );
  } catch (error) {
   console.error('Lỗi gán trạng thái object:', error);
   handleFirestoreError(error, OperationType.UPDATE, 'projects');
  } finally {
   setApplying(false);
  }
 };

 const handleSave = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!user) return;
  setSaving(true);
  try {
   const updateData: Record<string, any> = {
    displayName: displayName.trim(),
    objectName: objectName.trim(),
    objectClusterName: objectClusterName.trim(),
    clearKeyExcludes: clearKeyExcludes.trim(),
    fadedKeyExcludes: fadedKeyExcludes.trim(),
   };
   (['displayName', 'objectName', 'objectClusterName', 'clearKeyExcludes', 'fadedKeyExcludes'] as const).forEach(
    (key) => {
     if (!updateData[key]) {
      updateData[key] = null;
     }
    },
   );
   const angleParsed = parseFloat(cameraAngle);
   updateData.cameraAngle =
    cameraAngle.trim() === '' || isNaN(angleParsed)
     ? null
     : Math.min(360, Math.max(0, angleParsed));

   // Lưu ở tab Chỉnh sửa → bỏ trạng thái gán tay, quay về hiển thị theo tên
   updateData.objectStateOverrides = null;
   setSelectedNames(new Set());

   await updateProjectModule(entry.id, updateData, entry.projectCode);

   await addDoc(collection(db, 'activities'), {
    userId: user.uid,
    userName: user.displayName || 'Anonymous',
    userEmail: user.email,
    action: 'Chỉnh tên hiển thị / Object 3D',
    details: `Cập nhật tên hiển thị, tên object, key cụm cho module ${entry.moduleCode} (${entry.projectCode})`,
    projectCode: entry.projectCode,
    moduleCode: entry.moduleCode,
    timestamp: serverTimestamp(),
   });

   onSaved?.();
  } catch (error) {
   console.error('Lỗi lưu tên module:', error);
   handleFirestoreError(error, OperationType.UPDATE, 'projects');
  } finally {
   setSaving(false);
  }
 };

 const inputCls =
  'w-full px-3 py-2 text-[12px] font-bold text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all placeholder:text-slate-300';

 // Parse tên module để hiển thị faded key & clear key
 const parsedKeys = useMemo(() => {
  const name = entry.moduleCode || '';
  const firstUnderscore = name.indexOf('_');
  const rightPart = firstUnderscore !== -1 ? name.substring(firstUnderscore + 1) : name;
  const rightSegments = rightPart.split('_');
  const lastSeg = rightSegments[rightSegments.length - 1] || '';
  const lastDotIdx = lastSeg.indexOf('.');

  let fadedKey = '';
  let clearKey = '';

  if (lastDotIdx !== -1) {
    const segPrefix = lastSeg.substring(0, lastDotIdx);
    const segSuffix = lastSeg.substring(lastDotIdx + 1);
    if (rightSegments.length <= 1) {
      // 1 underscore + dot: JINB1_KIT.T1 → faded=KIT, clear=KITT1
      fadedKey = segPrefix;
      clearKey = segPrefix + segSuffix;
    } else {
      // Nhiều underscore + dot: NBT026_Cánh phải_FB19.T1 → faded=FB19T1, clear=Cánh_phải_FB19T1
      fadedKey = segPrefix + segSuffix;
      const prefixSegments = rightSegments.slice(0, -1).join('_');
      clearKey = prefixSegments ? prefixSegments + '_' + segPrefix + segSuffix : segPrefix + segSuffix;
    }
  } else {
    fadedKey = lastSeg;
    // Module không có dot: faded = lastSeg, clear = ghép đủ phần
    if (rightSegments.length > 1) {
      const prefixSegments = rightSegments.slice(0, -1).join('_');
      clearKey = prefixSegments ? prefixSegments + '_' + lastSeg : lastSeg;
    } else {
      clearKey = lastSeg;
    }
  }

  return { fadedKey: fadedKey.replace(/\s+/g, '_'), clearKey: clearKey.replace(/\s+/g, '_') };
 }, [entry.moduleCode]);

 const tabCls = (active: boolean) =>
  `flex items-center gap-1.5 px-3 py-2 text-[9px] font-black uppercase tracking-widest rounded-t-lg transition-all cursor-pointer border border-b-0 ${
   active
    ? 'bg-white text-indigo-600 border-slate-200'
    : 'bg-slate-100 text-slate-500 border-transparent hover:text-slate-700 hover:bg-slate-200'
  }`;

 return (
  <div className="bg-white rounded-lg shadow-none border border-slate-200 h-fit lg:h-full lg:min-h-0 flex flex-col overflow-hidden max-h-[75vh] lg:max-h-[calc(100vh-8rem)]">
   {/* Header */}
   <div className="px-4 py-3 bg-indigo-600 text-white flex items-center justify-between rounded-t-lg shrink-0">
    <div className="flex items-center gap-2 min-w-0">
     <Pencil size={14} />
     <h3 className="text-[10px] font-black uppercase tracking-widest truncate">
      {t('Chỉnh sửa module')}
     </h3>
    </div>
    <button
     type="button"
     onClick={onClose}
     className="p-1 hover:bg-white/20 rounded-lg transition-colors shrink-0 cursor-pointer"
    >
     <X size={14} />
    </button>
   </div>

   {/* Tabs: Chỉnh sửa | Match Log */}
   <div className="flex items-end gap-1 px-2 pt-2 bg-slate-100 border-b border-slate-200 shrink-0">
    <button type="button" onClick={() => setActiveTab('edit')} className={tabCls(activeTab === 'edit')}>
     <Pencil size={11} />
     {t('Chỉnh sửa')}
    </button>
    <button type="button" onClick={() => setActiveTab('matchLog')} className={tabCls(activeTab === 'matchLog')}>
     <Info size={11} />
     {t('Match Log')}
     <span className="text-[8px] font-bold text-slate-400">({matchLogs.length})</span>
     {matchLogs.length > 0 && (
      <span className="flex items-center gap-1">
       <span className="text-[8px] font-black text-emerald-600">{clearLogs.length}C</span>
       <span className="text-[8px] font-black text-amber-600">{fadedLogs.length}F</span>
       <span className="text-[8px] font-black text-slate-500">{hiddenLogs.length}H</span>
      </span>
     )}
    </button>
   </div>

   {activeTab === 'matchLog' ? (
    /* Tab Match Log */
    <div className="flex flex-col flex-1 min-h-0">
     <div className="px-4 py-3 border-b border-slate-200 space-y-2 shrink-0">
      {/* Key đang áp dụng */}
      {(parsedKeys.fadedKey || parsedKeys.clearKey) && (
       <div className="bg-gradient-to-r from-amber-100 to-emerald-100 border border-slate-200 rounded-lg p-2.5">
        <p className="text-[8px] font-black text-slate-500 uppercase tracking-wider mb-1.5">
         <Hash size={8} className="inline" /> {t('Key đang áp dụng')}
        </p>
        <div className="grid grid-cols-2 gap-2">
         <div className="bg-white rounded-lg px-2 py-1.5 border border-amber-200">
          <p className="text-[7px] font-black text-amber-500 uppercase tracking-wider mb-0.5">Faded Key</p>
          <p className="text-[10px] font-mono font-bold text-amber-700 break-all">
           {parsedKeys.fadedKey || '(không có)'}
          </p>
         </div>
         <div className="bg-white rounded-lg px-2 py-1.5 border border-emerald-200">
          <p className="text-[7px] font-black text-emerald-500 uppercase tracking-wider mb-0.5">Clear Key</p>
          <p className="text-[10px] font-mono font-bold text-emerald-700 break-all">
           {parsedKeys.clearKey || '(không có)'}
          </p>
         </div>
        </div>
       </div>
      )}

      {/* Search */}
      <div className="relative">
       <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
       <input
        type="text"
        value={logSearch}
        onChange={(e) => setLogSearch(e.target.value)}
        placeholder={t('Tìm theo tên object, key, hoặc state...')}
        className="w-full pl-8 pr-3 py-1.5 text-[10px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
       />
      </div>

      {/* Chọn tất cả (chỉ các object đang hiển thị theo bộ lọc) */}
      <div className="flex items-center justify-between gap-2">
       <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-500 cursor-pointer">
        <input
         type="checkbox"
         checked={allFilteredSelected}
         onChange={toggleSelectAll}
         className="w-3.5 h-3.5 accent-indigo-600 cursor-pointer"
        />
        {t('Chọn tất cả')}
       </label>
       <span className="text-[9px] font-bold text-slate-400">
        {selectedNames.size}/{filteredLogs.length} {t('đã chọn')}
       </span>
      </div>

      {hasOverrides && (
       <p className="text-[8px] font-bold text-indigo-700 bg-indigo-100 border border-indigo-100 rounded-lg px-2 py-1.5">
        {t('Đang hiển thị theo trạng thái gán tay')}: {forcedCount}/{filteredLogs.length}.{' '}
        {t('Lưu ở tab Chỉnh sửa để quay lại hiển thị theo tên.')}
       </p>
      )}
     </div>

     {/* Danh sách log */}
     <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5 custom-scrollbar">
      {filteredLogs.length === 0 ? (
       <div className="text-center py-8">
        <Info size={22} className="mx-auto mb-1.5 text-slate-300" />
        <p className="text-[9px] font-bold uppercase text-slate-400">
         {matchLogs.length === 0
          ? t('Chưa có dữ liệu match log')
          : t('Không tìm thấy kết quả')}
        </p>
       </div>
      ) : (
       filteredLogs.map((log, i) => (
        <div key={i} className="flex items-center gap-1.5 py-1.5 px-2 rounded-lg hover:bg-slate-100">
         <input
          type="checkbox"
          checked={selectedNames.has(log.name)}
          onChange={() => toggleSelect(log.name)}
          className="w-3.5 h-3.5 accent-indigo-600 shrink-0 cursor-pointer"
         />
         <span
          className={`w-2 h-2 rounded-lg shrink-0 ${
           log.state === 'clear' ? 'bg-emerald-500' : log.state === 'faded' ? 'bg-amber-400' : 'bg-slate-300'
          }`}
         />
         <span
          className={`text-[10px] font-mono flex-1 truncate ${
           log.state === 'hidden' ? 'text-slate-400' : 'text-slate-700'
          }`}
          title={log.name}
         >
          {log.displayName || log.name}
         </span>
         {log.matchedKey && (
          <span
           className="text-[9px] font-mono text-indigo-600 bg-indigo-100 px-1.5 py-0.5 rounded-lg shrink-0 border border-indigo-100"
           title={log.matchedKey}
          >
           {log.matchedKey}
          </span>
         )}
         <span
          className={`text-[8px] font-black uppercase px-1.5 py-0.5 rounded-lg shrink-0 ${
           log.state === 'clear'
            ? 'bg-emerald-100 text-emerald-700'
            : log.state === 'faded'
              ? 'bg-amber-100 text-amber-700'
              : 'bg-slate-100 text-slate-500'
          }`}
         >
          {log.state}
         </span>
        </div>
       ))
      )}
     </div>

     {/* Gán trạng thái cho các object đang chọn */}
     <div className="px-3 py-2 border-t border-slate-200 bg-slate-100 space-y-1.5 rounded-b-lg shrink-0">
      <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">
       {selectedNames.size > 0
        ? `${selectedNames.size} ${t('object đã chọn')}`
        : t('Chọn object để gán trạng thái')}
      </p>
      <div className="grid grid-cols-3 gap-1.5">
       <button
        type="button"
        disabled={selectedNames.size === 0 || applying}
        onClick={() => applyState('clear')}
        className="px-2 py-1.5 text-[9px] font-black uppercase tracking-widest text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 rounded-lg transition-all cursor-pointer"
       >
        {t('Clear')}
       </button>
       <button
        type="button"
        disabled={selectedNames.size === 0 || applying}
        onClick={() => applyState('faded')}
        className="px-2 py-1.5 text-[9px] font-black uppercase tracking-widest text-white bg-amber-500 hover:bg-amber-600 disabled:opacity-40 rounded-lg transition-all cursor-pointer"
       >
        {t('Fade')}
       </button>
       <button
        type="button"
        disabled={selectedNames.size === 0 || applying}
        onClick={() => applyState('hidden')}
        className="px-2 py-1.5 text-[9px] font-black uppercase tracking-widest text-white bg-slate-600 hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-all cursor-pointer"
       >
        {t('Hide')}
       </button>
      </div>
     </div>
    </div>
   ) : (
    /* Tab Chỉnh sửa */
    <form onSubmit={handleSave} className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
     {/* Tên module (readonly) */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <Tag size={10} />
       {t('Tên module')}
      </label>
      <div className="w-full px-3 py-1.5 text-[11px] font-bold text-slate-400 bg-slate-100 border border-slate-200 rounded-lg font-mono truncate">
       {entry.moduleCode}
      </div>
     </div>

     {/* Parsed Key Info */}
     {(parsedKeys.fadedKey || parsedKeys.clearKey) && (
      <div className="bg-gradient-to-r from-amber-100 to-emerald-100 border border-slate-200 rounded-lg p-3 space-y-2">
       <p className="text-[8px] font-black text-slate-500 uppercase tracking-wider">
        <Hash size={8} className="inline" /> {t('Key đang áp dụng')}
       </p>
       <div className="grid grid-cols-2 gap-2">
        <div className="bg-white rounded-lg px-2 py-1.5 border border-amber-200">
         <p className="text-[7px] font-black text-amber-500 uppercase tracking-wider mb-0.5">Faded Key</p>
         <p className="text-[10px] font-mono font-bold text-amber-700 break-all">{parsedKeys.fadedKey || '(không có)'}</p>
        </div>
        <div className="bg-white rounded-lg px-2 py-1.5 border border-emerald-200">
         <p className="text-[7px] font-black text-emerald-500 uppercase tracking-wider mb-0.5">Clear Key</p>
         <p className="text-[10px] font-mono font-bold text-emerald-700 break-all">{parsedKeys.clearKey || '(không có)'}</p>
        </div>
       </div>
       <p className="text-[7px] text-slate-400">
        Clear = Faded + Clear. Ví dụ: <span className="font-bold text-amber-600">{parsedKeys.fadedKey}</span> + <span className="font-bold text-emerald-600">{parsedKeys.clearKey}</span>
       </p>
      </div>
     )}

     {/* Tên hiển thị */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <Tag size={10} className="text-indigo-500" />
       {t('Tên hiển thị')}
      </label>
      <input
       value={displayName}
       onChange={(e) => setDisplayName(e.target.value)}
       placeholder={entry.moduleCode}
       className={inputCls}
      />
     </div>

     {/* Clear Key */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <Boxes size={10} className="text-emerald-500" />
       {t('Clear Key (Tên object)')}
      </label>
      <textarea
       value={objectName}
       onChange={(e) => setObjectName(e.target.value)}
       placeholder={entry.moduleCode}
       className={inputCls + ' min-h-[48px] resize-y'}
       rows={2}
      />
     </div>

     {/* Loại trừ */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <Ban size={10} className="text-rose-500" />
       {t('Loại trừ Clear Key')}
      </label>
      <textarea
       value={clearKeyExcludes}
       onChange={(e) => setClearKeyExcludes(e.target.value)}
       placeholder="T10, T11, T12"
       className={inputCls + ' min-h-[32px] resize-y'}
       rows={1}
      />
      <p className="text-[8px] text-slate-400 mt-0.5">
       {t('Clear key + loại trừ = KHÔNG clear, KHÔNG faded')}
      </p>
     </div>

     {/* Loại trừ Faded Key */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <Ban size={10} className="text-rose-500" />
       {t('Loại trừ Faded Key')}
      </label>
      <textarea
       value={fadedKeyExcludes}
       onChange={(e) => setFadedKeyExcludes(e.target.value)}
       placeholder="BẾP10, BẾP11, BẾP12"
       className={inputCls + ' min-h-[32px] resize-y'}
       rows={1}
      />
      <p className="text-[8px] text-slate-400 mt-0.5">
       {t('Nhiều key phân cách bằng dấu phẩy hoặc xuống dòng. Object khớp faded key + loại trừ = bị ẩn hẳn (hidden)')}
      </p>
     </div>

     {/* Faded Key */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <Layers size={10} className="text-amber-500" />
       {t('Faded Key (Key cụm)')}
      </label>
      <textarea
       value={objectClusterName}
       onChange={(e) => setObjectClusterName(e.target.value)}
       placeholder={entry.cluster || ''}
       className={inputCls + ' min-h-[48px] resize-y'}
       rows={2}
      />
     </div>

     {/* Góc camera */}
     <div>
      <label className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-slate-400 mb-1">
       <RotateCw size={10} className="text-indigo-500" />
       {t('Góc camera')}
      </label>
      <div className="flex items-center gap-2">
       <input
        type="number"
        min={0}
        max={360}
        step={5}
        value={cameraAngle}
        onChange={(e) => setCameraAngle(e.target.value)}
        placeholder="0"
        className={inputCls}
       />
       <span className="text-[10px] font-black text-slate-400 shrink-0">°</span>
      </div>
     </div>

     {/* Save button */}
     <button
      type="submit"
      disabled={saving}
      className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 text-white text-[11px] font-black uppercase tracking-widest rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-all cursor-pointer"
     >
      {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
      {saving ? t('Đang lưu...') : t('Lưu')}
     </button>

    </form>
   )}

  </div>
 );
}
