import { useMemo, useState } from 'react';
import { Info, Search } from 'lucide-react';
import { MatchLogEntry } from './ModuleThreeViewer';

interface MatchLogViewProps {
  matchLogs: MatchLogEntry[];
  moduleCode?: string;
}

export function MatchLogView({ matchLogs, moduleCode }: MatchLogViewProps) {
  const [logSearch, setLogSearch] = useState('');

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
        (l.matchedKey && l.matchedKey.toLowerCase().includes(q)) ||
        l.state.toLowerCase().includes(q),
    );
  }, [matchLogs, logSearch]);

  return (
    <div className="flex flex-col">
      {/* Header thống kê */}
      <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Info size={14} className="text-indigo-500 shrink-0" />
          <h4 className="text-[11px] font-black uppercase tracking-widest text-slate-800 truncate">
            Match Log
          </h4>
          {moduleCode && (
            <span className="text-[8px] font-mono font-bold text-slate-400 truncate hidden xl:inline-block">
              {moduleCode}
            </span>
          )}
          <span className="text-[8px] font-bold text-slate-400 shrink-0">({matchLogs.length})</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[8px] font-black text-emerald-600 bg-emerald-100 px-1.5 py-0.5 rounded">
            {clearLogs.length} Clear
          </span>
          <span className="text-[8px] font-black text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded">
            {fadedLogs.length} Faded
          </span>
          <span className="text-[8px] font-black text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
            {hiddenLogs.length} Hidden
          </span>
        </div>
      </div>

      {/* Tìm kiếm */}
      <div className="px-4 py-2.5 border-b border-slate-200 shrink-0">
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Tìm object..."
            className="w-full pl-8 pr-2 py-1.5 text-[10px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
          />
        </div>
      </div>

      {/* Danh sách */}
      <div className="overflow-y-auto p-3 space-y-0.5 max-h-[420px] custom-scrollbar">
        {filteredLogs.length === 0 ? (
          <div className="text-center py-10 text-slate-300">
            <Info size={22} className="mx-auto mb-1.5 text-slate-300" />
            <p className="text-[9px] font-bold uppercase">
              {matchLogs.length === 0
                ? 'Chưa có dữ liệu match log'
                : 'Không tìm thấy kết quả'}
            </p>
          </div>
        ) : (
          filteredLogs.map((log, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 py-1.5 px-2 rounded hover:bg-slate-100"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${log.state === 'clear' ? 'bg-emerald-500' : log.state === 'faded' ? 'bg-amber-400' : 'bg-slate-300'}`}
              />
              <span
                className={`text-[9px] font-mono flex-1 truncate ${log.state === 'hidden' ? 'text-slate-400' : 'text-slate-700'}`}
                title={log.name}
              >
                {log.name}
              </span>
              {log.matchedKey && (
                <span
                  className="text-[8px] font-mono text-indigo-600 bg-indigo-100 px-1 rounded shrink-0 border border-indigo-100"
                  title={log.matchedKey}
                >
                  {log.matchedKey}
                </span>
              )}
              <span
                className={`text-[7px] font-black uppercase px-1 rounded shrink-0 ${log.state === 'clear' ? 'bg-emerald-100 text-emerald-700' : log.state === 'faded' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}
              >
                {log.state}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
