/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  X,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Package,
  FolderOpen,
} from 'lucide-react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, cleanUndefinedFields } from '../../lib/firebase';
import { useAuth } from '../../lib/AuthContext';
import { useAlert } from '../../lib/AlertContext';
import { useLanguage } from '../../lib/LanguageContext';
import {
  CLOUDINARY_MAX_FILE_BYTES,
  hasCloudinaryConfig,
  projectCloudinaryFolder,
  uploadFileToCloudinary,
} from '../../lib/cloudinary';
import { useHopThoaiLinkDrive } from '../HopThoaiLinkDrive';
import {
  parsePackingExcelFile,
  PKL_UPLOADS_COLLECTION,
  type ParsedPklUpload,
  type PklUpload,
} from '../../lib/pklUpload';

interface PKLUploadModalProps {
  onClose: () => void;
  onUploaded?: (upload: PklUpload) => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function PKLUploadModal({ onClose, onUploaded }: PKLUploadModalProps) {
  const { user, userProfile } = useAuth();
  const { showSuccess, showError } = useAlert();
  const { t } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedPklUpload | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const { xinLink, modal: modalLinkDrive } = useHopThoaiLinkDrive();
  // Thiếu cấu hình Cloudinary vẫn up được danh sách kiện (chỉ bỏ file gốc)
  const cloudinaryReady = hasCloudinaryConfig();

  const handleFile = async (files: FileList | null) => {
    const file = files && files[0];
    if (!file) return;
    setError('');
    setParsed(null);
    setSelectedFile(null);
    setDriveUrl('');

    setParsing(true);
    try {
      const result = await parsePackingExcelFile(file);
      setSelectedFile(file);
      setParsed(result);
      if (cloudinaryReady && file.size > CLOUDINARY_MAX_FILE_BYTES) {
        const link = await xinLink(file);
        if (link) setDriveUrl(link);
      }
    } catch (err: any) {
      setError(err?.message || 'Không đọc được file Excel.');
    } finally {
      setParsing(false);
    }
  };

  const handleSave = async () => {
    if (!user || !selectedFile || !parsed) return;
    setSaving(true);
    try {
      const displayLabel = userProfile?.ten_that
        ? `${userProfile.ten_that} (${userProfile.chuc_danh || 'NV'})`
        : user.displayName || 'Anonymous';

      const folder = projectCloudinaryFolder(parsed.projectCodes[0] || '');
      const fileLonHon = cloudinaryReady && selectedFile.size > CLOUDINARY_MAX_FILE_BYTES;
      let driveLink = driveUrl;
      if (fileLonHon && !driveLink) {
        const link = await xinLink(selectedFile);
        if (!link) { setSaving(false); return; }
        driveLink = link;
        setDriveUrl(link);
      }
      // Chưa cấu hình Cloudinary thì bỏ qua bước tải file gốc, vẫn lưu danh sách kiện
      const uploaded = cloudinaryReady && !fileLonHon ? await uploadFileToCloudinary(selectedFile, folder) : null;

      const payload: PklUpload = {
        fileName: parsed.fileName,
        fileUrl: fileLonHon ? driveLink : (uploaded?.url || ''),
        filePublicId: uploaded?.publicId || '',
        projectCodes: parsed.projectCodes,
        projectNames: parsed.projectNames,
        totalItems: parsed.totalItems,
        items: parsed.items,
        uploadedBy: displayLabel,
        uploadedByEmail: user.email || '',
        uploadedAt: serverTimestamp(),
      };

      const docRef = await addDoc(
        collection(db, PKL_UPLOADS_COLLECTION),
        cleanUndefinedFields(payload),
      );

      await addDoc(collection(db, 'activities'), {
        userId: user.uid,
        userName: displayLabel,
        userEmail: user.email || '',
        action: 'Up phiếu PKL',
        details: `Up phiếu PKL "${parsed.fileName}": ${parsed.totalItems} kiện, dự án ${
          parsed.projectCodes.join(', ') || 'N/A'
        }`,
        projectCode: parsed.projectCodes[0] || '',
        timestamp: serverTimestamp(),
      });

      showSuccess(
        `Đã lưu phiếu PKL "${parsed.fileName}" với ${parsed.totalItems} kiện.`
        + (uploaded || fileLonHon ? '' : ' Chưa cấu hình Cloudinary nên không lưu file Excel gốc.')
      );
      onUploaded?.({ ...payload, id: docRef.id });
      onClose();
    } catch (err: any) {
      console.error('[UPLOAD-PKL] Lỗi up phiếu PKL:', err);
      const biChanQuyen = String(err?.code || '').includes('permission-denied');
      showError(
        biChanQuyen
          ? 'Firestore chưa cấp quyền cho collection pkl_uploads. Nhờ quản trị bổ sung rules cho collection này rồi tải lại.'
          : err?.message || 'Không tải được phiếu PKL lên kho lưu trữ.',
      );
    } finally {
      setSaving(false);
    }
  };

  const previewItems = parsed ? parsed.items.slice(0, 50) : [];

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-100 rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col font-sans">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-100 text-indigo-600 rounded-lg">
              <UploadCloud size={20} />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight">
                {t('Up phiếu PKL (Excel đóng gói)')}
              </h3>
              <p className="text-[11px] font-bold text-slate-400">
                {t('Danh sách kiện trong file sẽ là căn cứ kiểm tra khi quét QR lên xe')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-rose-500 cursor-pointer"
            aria-label={t('Đóng')}
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">

          {!cloudinaryReady && (
            <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-amber-100 border border-amber-200">
              <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs font-bold text-amber-700 space-y-1">
                <p>{t('Chưa cấu hình Cloudinary (VITE_CLOUDINARY_CLOUD_NAME, VITE_CLOUDINARY_UPLOAD_PRESET).')}</p>
                <p className="font-medium">
                  {t('Vẫn lưu được danh sách kiện để đối chiếu khi lên xe; file Excel gốc sẽ không được tải lên. Thêm 2 biến này vào file .env rồi khởi động lại để lưu cả file.')}
                </p>
              </div>
            </div>
          )}
          <button
            onClick={() => inputRef.current?.click()}
            disabled={parsing || saving}
            className="w-full flex flex-col items-center justify-center gap-2 px-4 py-8 rounded-xl border border-dashed border-slate-300 bg-slate-100 hover:bg-indigo-100 hover:border-indigo-300 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {parsing ? (
              <Loader2 size={26} className="animate-spin text-indigo-600" />
            ) : (
              <FileSpreadsheet size={26} className="text-indigo-600" />
            )}
            <span className="text-sm font-black text-slate-700 uppercase tracking-wider">
              {parsing ? t('Đang đọc file…') : t('Chọn file Excel phiếu đóng gói (.xlsx)')}
            </span>
            <span className="text-[11px] font-bold text-slate-400">
              {t('Tối đa')} {formatBytes(CLOUDINARY_MAX_FILE_BYTES)}/{t('file')} · {t('Cột bắt buộc: TÊN KIỆN')}
            </span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files);
              e.target.value = '';
            }}
          />

          {error && (
            <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-rose-100 border border-rose-200">
              <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
              <p className="text-xs font-bold text-rose-700">{error}</p>
            </div>
          )}

          {parsed && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-700 text-[11px] font-black uppercase tracking-wider">
                  <CheckCircle2 size={12} /> {parsed.totalItems} {t('kiện')}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-700 text-[11px] font-black uppercase tracking-wider">
                  <Package size={12} /> {parsed.fileName}
                </span>
                {parsed.projectCodes.map((code) => (
                  <span
                    key={code}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-black uppercase tracking-wider"
                  >
                    {code}
                  </span>
                ))}
              </div>

              {parsed.projectCodes.length === 0 && (
                <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-amber-100 border border-amber-200">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-xs font-bold text-amber-700">
                    {t('File không có cột MÃ DỰ ÁN — phiếu lên hàng vẫn dùng được nhưng không tự lọc được theo dự án.')}
                  </p>
                </div>
              )}

              <div className="border border-slate-100 rounded-lg overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                    {t('Xem trước')} ({Math.min(previewItems.length, parsed.totalItems)}/{parsed.totalItems})
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500">
                    <FolderOpen size={12} />
                    {projectCloudinaryFolder(parsed.projectCodes[0] || '')}
                  </span>
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                        <th className="px-3 py-2 w-10">{t('STT')}</th>
                        <th className="px-3 py-2">{t('Dự án')}</th>
                        <th className="px-3 py-2">{t('Cụm')}</th>
                        <th className="px-3 py-2">{t('Tên kiện')}</th>
                        <th className="px-3 py-2 text-center">{t('D×W×H')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewItems.map((item, idx) => (
                        <tr key={`${item.key}-${idx}`} className="text-xs">
                          <td className="px-3 py-2 font-mono text-[10px] text-slate-400">{idx + 1}</td>
                          <td className="px-3 py-2 font-bold text-slate-600">{item.projectCode || '—'}</td>
                          <td className="px-3 py-2 font-bold text-slate-600">{item.cluster || '—'}</td>
                          <td className="px-3 py-2 font-bold text-slate-800 truncate max-w-[240px]">
                            {item.name}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-500">
                            {[item.d, item.w, item.h].filter(Boolean).join('×') || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-100 border-t border-slate-100 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {t('HỦY')}
          </button>
          {parsed && cloudinaryReady && selectedFile && selectedFile.size > CLOUDINARY_MAX_FILE_BYTES && (
            <span className={`text-[11px] font-bold ${driveUrl ? 'text-emerald-700' : 'text-amber-700'}`}>
              {driveUrl ? 'Đã có link Google Drive' : 'File lớn hơn 10 MB — bấm lưu để dán link Google Drive'}
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={saving || parsing || !parsed}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase tracking-wider text-xs rounded-lg shadow transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
            {cloudinaryReady ? t('Tải lên & lưu') : t('Lưu danh sách kiện')}
          </button>
        </div>
      </div>
      {modalLinkDrive}
    </div>
  );
}
