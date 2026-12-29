/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * KIỂM TRA GIAO NHẬN (chỉ Admin) — trang độc lập trong khu Giao Nhận Chuyển Bước.
 *
 *  1. Chọn dự án → bấm TRA CỨU: đọc toàn bộ module của dự án (fresh từ Firestore)
 *     và mọi phiếu giao liên quan, ghép từng dòng phiếu giao với module theo MÃ GỐC.
 *  2. Hiển thị danh sách PHIẾU GIAO và danh sách MODULE, mỗi module có số nhận
 *     trước → số nhận theo phiếu giao (tính lại TỪ ĐẦU, không cộng dồn số cũ).
 *  3. Bấm CẬP NHẬT GIAO NHẬN: ghi kết quả tra được xuống dự án tương ứng
 *     (receivedQuantity + instances delivered + status), module không có trong
 *     danh sách giao thì không đụng tới, dòng không ghép được module thì báo lỗi.
 */

import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardCheck, Loader2, RefreshCw, Search, Truck } from 'lucide-react';
import { addDoc, collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useAuth } from '../lib/AuthContext';
import { useAlert } from '../lib/AlertContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { findProjectConfigId, updateProjectModule } from '../lib/dualWrite';
import { getOrderProjectScope } from '../lib/deliveryScanResolve';
import { resolveShipLineModule } from '../lib/receiveFromShipOrder';
import { lineReceivedQty, planProjectReconcile, type ProjectReconcilePlan, type ReconcileLine } from '../lib/deliveryReconcile';
import { isShipOrderFullyReceived } from '../lib/deliveryOrderStats';
import { displayOrderItemCode } from '../lib/instanceLabel';
import { formatProjectCode, formatProjectName } from '../lib/formatters';
import { getModuleInstances, ProjectEntry, ShippingOrder } from '../types';

interface DeliveryCheckScreenProps {
  projectEntries: ProjectEntry[];
  onBack: () => void;
}

/** Bản ghi một dòng phiếu giao sau khi ghép module */

export function DeliveryCheckScreen({ projectEntries, onBack }: DeliveryCheckScreenProps) {
  const { user, userProfile, hasRole } = useAuth();
  const { showSuccess, showError, showWarning } = useAlert();

  const [projectCode, setProjectCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [modules, setModules] = useState<ProjectEntry[]>([]);
  const [orders, setOrders] = useState<ShippingOrder[]>([]);
  const [plan, setPlan] = useState<ProjectReconcilePlan | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const isAdmin = hasRole('admin');

  /** Danh sách dự án đang mở (chưa hoàn tất) để chọn tra cứu */
  const projects = useMemo(() => {
    const map = new Map<string, string>();
    projectEntries.forEach(e => {
      if (e.projectCode && !e.isCompleted && !map.has(e.projectCode)) {
        map.set(e.projectCode, e.projectName || e.projectCode);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [projectEntries]);

  /** Tra cứu: module dự án (fresh) + phiếu giao → lập kế hoạch đồng bộ */
  const handleSearch = async () => {
    if (!projectCode) {
      showWarning('Hãy chọn dự án cần tra cứu trước!');
      return;
    }
    setSearching(true);
    setDone(null);
    try {
      // 1) Module của dự án — đọc fresh từ Firestore (không dùng cache)
      const cfgId =
        projectEntries.find(e => e.projectCode === projectCode && e.configId)?.configId ||
        (await findProjectConfigId(projectCode));
      let mods: ProjectEntry[] = [];
      if (cfgId) {
        const snap = await getDocs(collection(db, 'projectConfigs', cfgId, 'modules'));
        mods = snap.docs.map(d => ({ id: d.id, ...d.data(), configId: cfgId } as ProjectEntry));
      }
      if (mods.length === 0) {
        mods = projectEntries.filter(e => e.projectCode === projectCode);
      }

      // 2) Mọi phiếu giao — giữ phiếu của dự án này, hoặc phiếu chưa rõ dự án nhưng dòng ghép được
      const snapOrders = await getDocs(query(collection(db, 'shipping_orders'), where('type', '==', 'ship')));
      const allOrders = snapOrders.docs.map(d => ({ id: d.id, ...d.data() } as ShippingOrder));
      const keptOrders = allOrders.filter(o => {
        if (o.projectCode === projectCode) return true;
        const scope = getOrderProjectScope(o);
        if (scope) return scope === projectCode;
        return (o.items || []).some(it => !!resolveShipLineModule({ item: it, entries: mods }).entry);
      });

      // 3) Gộp dòng phiếu giao kèm thông tin của phiếu chứa nó
      const lines: ReconcileLine[] = [];
      keptOrders.forEach(o =>
        (o.items || []).forEach(it => {
          if (!(it.moduleCode || it.name)) return;
          lines.push({
            ...it,
            sequenceNumber: o.sequenceNumber,
            orderCompleted: o.status === 'completed' || !!o.isChecked,
          });
        }),
      );

      const displayLabel = userProfile?.ten_that || user?.displayName || 'Unknown';
      const result = planProjectReconcile({
        entries: mods,
        lines,
        log: {
          type: 'receive',
          date: new Date(),
          by: displayLabel,
          notes: 'Kiểm tra giao nhận — tính lại theo phiếu giao',
        },
      });

      setModules(mods);
      setOrders(keptOrders);
      setPlan(result);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'projectConfigs');
    } finally {
      setSearching(false);
    }
  };

  /** GHI kết quả tra xuống dự án: chỉ module có dòng phiếu giao và có thay đổi */
  const handleUpdate = async () => {
    if (!isAdmin || !projectCode) return;
    const toApply = (plan?.plans || []).filter(p => p.changed);
    if (toApply.length === 0) {
      showWarning('Không có module nào cần cập nhật — dữ liệu đang khớp với phiếu giao.');
      return;
    }
    setUpdating(true);
    try {
      const failed: string[] = [];
      let ok = 0;
      for (const p of toApply) {
        try {
          await updateProjectModule(p.entry.id, p.data, projectCode);
          ok++;
        } catch (e) {
          console.error('Lỗi cập nhật giao nhận:', e);
          failed.push(p.entry.moduleCode || p.entry.id);
        }
      }

      try {
        await addDoc(collection(db, 'activities'), {
          userId: user?.uid,
          userName: userProfile?.ten_that || user?.displayName || 'Unknown',
          userEmail: user?.email || '',
          action: 'Kiểm tra giao nhận',
          details: `Cập nhật giao nhận dự án ${projectCode}: ${ok}/${toApply.length} module theo ${orders.length} phiếu giao`,
          projectCode,
          timestamp: serverTimestamp(),
        });
      } catch {
        /* log phụ — không chặn kết quả */
      }

      // Phiếu giao đã nhận đủ toàn bộ kiện → tự chuyển HOÀN TẤT, không cần thao tác tay
      let autoCompleted = 0;
      for (const o of orders) {
        if (o.status === 'completed' || o.isChecked) continue;
        if (!isShipOrderFullyReceived(o.items)) continue;
        try {
          await updateDoc(doc(db, 'shipping_orders', o.id), {
            status: 'completed',
            isChecked: true,
            completedAt: new Date(),
            completedByName: userProfile?.ten_that || user?.displayName || 'Unknown',
          });
          autoCompleted++;
        } catch (e) {
          console.error('Lỗi tự hoàn tất phiếu giao:', e);
        }
      }

      const summary = `Đã cập nhật giao nhận ${ok}/${toApply.length} module của dự án ${projectCode} theo ${orders.length} phiếu giao.`
        + (autoCompleted > 0 ? ` Tự hoàn tất ${autoCompleted} phiếu giao đã nhận đủ.` : '');
      const failures = failed.length > 0 ? ` Thất bại: ${failed.join(', ')}. Kiểm tra quyền ghi dữ liệu.` : '';
      if (failures) showError(summary + failures);
      else showSuccess(summary);

      await handleSearch(); // tra lại để thấy số liệu mới
      setDone(summary + failures);
    } finally {
      setUpdating(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
        <div className="p-4 bg-orange-100 text-orange-600 rounded-full">
          <AlertTriangle size={48} />
        </div>
        <h2 className="text-lg font-black text-gray-800 uppercase tracking-widest">Quyền Truy Cập Bị Từ Chối</h2>
        <p className="text-sm text-gray-600 max-w-md font-bold">
          Chức năng Kiểm tra giao nhận chỉ dành cho Admin.
        </p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-indigo-600 text-white text-xs font-black uppercase rounded-lg hover:bg-indigo-700 transition-all"
        >
          Quay lại
        </button>
      </div>
    );
  }

  const planByEntryId = new Map((plan?.plans || []).map(p => [p.entry.id, p]));
  const changedPlans = (plan?.plans || []).filter(p => p.changed);
  const unmatchedLines = plan?.unmatchedLines || [];
  const projectName = projects.find(([c]) => c === projectCode)?.[1] || projectCode;

  return (
    <div className="space-y-6 pb-24">
      {/* Tiêu đề */}
      <div className="flex border-b border-gray-200 pb-2">
        <div className="flex items-center gap-3 w-full">
          <button
            onClick={onBack}
            title="Quay lại danh sách phiếu"
            className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-100 rounded-lg transition-all"
          >
            <ArrowLeft size={18} />
          </button>
          <ClipboardCheck className="text-indigo-600" size={24} />
          <h2 className="text-xl font-black text-gray-800 uppercase tracking-tight">Kiểm Tra Giao Nhận</h2>
        </div>
      </div>

      {/* Chọn dự án + Tra cứu */}
      <div className="bg-white border border-gray-100 rounded-lg p-4">
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-black uppercase text-slate-500 mb-1">Dự án cần tra cứu</label>
            <select
              value={projectCode}
              onChange={e => { setProjectCode(e.target.value); setPlan(null); setModules([]); setOrders([]); setDone(null); }}
              className="w-full px-3 py-2 text-sm font-bold border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
            >
              <option value="">— Chọn dự án —</option>
              {projects.map(([code, name]) => (
                <option key={code} value={code}>{formatProjectCode(code)} — {name}</option>
              ))}
            </select>
          </div>
          <button
            onClick={handleSearch}
            disabled={searching || !projectCode}
            className="px-5 py-2 bg-indigo-600 text-white text-xs font-black uppercase rounded-lg shadow-md hover:bg-indigo-700 transition-all flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
          >
            {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            <span>Tra cứu</span>
          </button>
        </div>
        <p className="text-xs text-slate-500 font-bold mt-3">
          Kết quả tính lại TỪ ĐẦU theo số đã kiểm trên phiếu giao — không cộng dồn số đã nhận cũ.
          Module không có trong danh sách giao thì không bị thay đổi.
        </p>
      </div>

      {done && (
        <div className="bg-emerald-100 border border-emerald-200 text-emerald-800 text-sm font-bold rounded-lg p-4 flex items-start gap-2">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <span>{done}</span>
        </div>
      )}

      {plan && (
        <>
          {/* Tóm tắt */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white border border-gray-100 rounded-lg p-4">
              <p className="text-xs font-black uppercase text-slate-500">Phiếu giao</p>
              <p className="text-2xl font-black text-indigo-700">{orders.length}</p>
            </div>
            <div className="bg-white border border-gray-100 rounded-lg p-4">
              <p className="text-xs font-black uppercase text-slate-500">Module trong danh sách giao</p>
              <p className="text-2xl font-black text-indigo-700">{plan.plans.length}/{modules.length}</p>
            </div>
            <div className="bg-white border border-gray-100 rounded-lg p-4">
              <p className="text-xs font-black uppercase text-slate-500">Cần cập nhật</p>
              <p className={`text-2xl font-black ${changedPlans.length > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                {changedPlans.length}
              </p>
            </div>
            <div className="bg-white border border-gray-100 rounded-lg p-4">
              <p className="text-xs font-black uppercase text-slate-500">Dòng chưa ghép module</p>
              <p className={`text-2xl font-black ${unmatchedLines.length > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {unmatchedLines.length}
              </p>
            </div>
          </div>

          {/* Danh sách phiếu giao */}
          <div className="bg-white border border-gray-100 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <Truck size={18} className="text-indigo-600" />
              <h3 className="text-sm font-black uppercase text-gray-800 tracking-widest">Danh sách phiếu giao</h3>
            </div>
            {orders.length === 0 ? (
              <p className="text-sm text-slate-500 italic font-bold">Không có phiếu giao nào cho dự án này.</p>
            ) : (
              <div className="space-y-4">
                {orders.map(o => {
                  const isDone = o.status === 'completed' || !!o.isChecked;
                  const orderQty = (o.items || []).reduce((s, it) => s + lineReceivedQty({ ...it }), 0);
                  return (
                    <div key={o.id} className="border border-gray-100 rounded-lg p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-slate-500">#{o.sequenceNumber || '—'}</span>
                          <span className="text-sm font-bold text-gray-800">{o.title || 'Phiếu giao'}</span>
                          <span className="text-xs text-slate-400 font-bold">
                            {o.createdAt && typeof (o.createdAt as any)?.toDate === 'function'
                              ? (o.createdAt as any).toDate().toLocaleDateString('vi-VN')
                              : ''}
                          </span>
                        </div>
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-lg ${isDone ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                          {isDone ? 'Đã kiểm đủ' : 'Chờ kiểm'}
                        </span>
                      </div>
                      <ul className="space-y-1">
                        {(o.items || []).map((it, idx) => {
                          const resolved = resolveShipLineModule({ item: it, entries: modules });
                          return (
                            <li key={idx} className="flex flex-wrap items-center justify-between gap-2 text-sm bg-slate-100 border border-gray-100 rounded-lg px-3 py-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-black text-gray-800 font-mono text-xs">{displayOrderItemCode(it, modules)}</span>
                                <span className="text-xs text-slate-500 font-bold">{it.projectCode || projectCode}</span>
                                {!resolved.entry && (
                                  <span className="text-[10px] font-black uppercase bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded-lg">
                                    Không khớp module
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 text-xs font-black">
                                <span className={((it.checkedQty || 0) >= (it.quantity || 1)) ? 'text-emerald-700' : 'text-amber-700'}>
                                  {(it.checkedQty || 0)}/{it.quantity || 0} đã kiểm
                                </span>
                                <span className="text-indigo-700">Tính nhận: {lineReceivedQty({ ...it })}</span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="text-xs font-black text-slate-500 mt-2 text-right">Tổp nhận theo phiếu: {orderQty}</p>
                    </div>
                  );
                })}
              </div>
            )}
            {unmatchedLines.length > 0 && (
              <div className="bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold rounded-lg p-3 mt-3">
                <b className="uppercase">Dòng chưa ghép được module của dự án:</b>{' '}
                {unmatchedLines.map(l => l.label + (l.sequenceNumber ? ` (phiếu #${l.sequenceNumber})` : '')).join(', ')}
              </div>
            )}
          </div>

          {/* Danh sách module của dự án */}
          <div className="bg-white border border-gray-100 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <ClipboardCheck size={18} className="text-indigo-600" />
                <h3 className="text-sm font-black uppercase text-gray-800 tracking-widest">
                  Module của dự án {formatProjectCode(projectCode)} — {projectName}
                </h3>
              </div>
              <button
                onClick={handleUpdate}
                disabled={updating || changedPlans.length === 0}
                className="px-5 py-2 bg-emerald-600 text-white text-xs font-black uppercase rounded-lg shadow-md hover:bg-emerald-700 transition-all flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none"
                title={changedPlans.length === 0 ? 'Không có gì phải cập nhật' : 'Ghi số nhận theo phiếu giao vào dự án'}
              >
                {updating ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                <span>Cập nhật giao nhận ({changedPlans.length})</span>
              </button>
            </div>

            <div className="hidden md:grid grid-cols-12 gap-2 text-[11px] font-black uppercase text-slate-400 border-b border-gray-100 pb-2">
              <span className="col-span-4">Mã module</span>
              <span className="col-span-1 text-center">SL</span>
              <span className="col-span-2 text-center">Đã nhận (trước)</span>
              <span className="col-span-2 text-center">Theo phiếu giao</span>
              <span className="col-span-2 text-center">Cá thể delivered</span>
              <span className="col-span-1 text-center">Δ</span>
            </div>

            <div className="divide-y divide-gray-100">
              {modules.length === 0 && (
                <p className="text-sm text-slate-500 italic font-bold py-3">Chưa có module nào — bấm Tra cứu.</p>
              )}
              {modules.map(m => {
                const p = planByEntryId.get(m.id);
                const deliveredNow = getModuleInstances(m).filter(i => i.delivered).length;
                const totalInst = getModuleInstances(m).length || m.quantity || 0;
                const receivedBefore = Number(m.receivedQuantity) || 0;
                if (!p) {
                  return (
                    <div key={m.id} className="grid grid-cols-2 md:grid-cols-12 gap-2 py-2 text-sm items-center">
                      <span className="md:col-span-4 font-mono font-black text-gray-700">{m.moduleCode}</span>
                      <span className="md:col-span-1 text-center font-bold text-slate-600">{m.quantity}</span>
                      <span className="md:col-span-2 text-center font-bold text-slate-600">{receivedBefore}/{m.quantity}</span>
                      <span className="md:col-span-2 text-center text-slate-400 font-bold text-xs">Không trong phiếu giao</span>
                      <span className="md:col-span-2 text-center font-bold text-slate-600">{deliveredNow}/{totalInst}</span>
                      <span className="md:col-span-1 text-center text-slate-400 font-black">—</span>
                    </div>
                  );
                }
                const delta = p.receivedAfter - p.receivedBefore;
                return (
                  <div key={m.id} className={`grid grid-cols-2 md:grid-cols-12 gap-2 py-2 text-sm items-center ${p.changed ? 'bg-amber-100/40 -mx-2 px-2 rounded-lg' : ''}`}>
                    <span className="md:col-span-4 font-mono font-black text-gray-800">{m.moduleCode}</span>
                    <span className="md:col-span-1 text-center font-bold text-slate-600">{m.quantity}</span>
                    <span className="md:col-span-2 text-center font-bold text-slate-600">{receivedBefore}/{m.quantity}</span>
                    <span className={`md:col-span-2 text-center font-black ${p.changed ? 'text-emerald-700' : 'text-slate-700'}`}>
                      {p.receivedAfter}/{m.quantity}
                      <span className="block text-[10px] font-bold text-slate-400">{p.statusAfter}</span>
                    </span>
                    <span className="md:col-span-2 text-center font-bold text-slate-600">
                      {p.deliveredAfter}/{totalInst}
                      <span className="block text-[10px] font-bold text-slate-400">trước: {p.deliveredBefore}</span>
                    </span>
                    <span className="md:col-span-1 text-center font-black text-xs">
                      {delta > 0 ? <span className="text-emerald-600">+{delta}</span>
                        : delta < 0 ? <span className="text-rose-600">{delta}</span>
                          : <span className="text-slate-400">=</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}