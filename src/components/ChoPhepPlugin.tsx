import React, { useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';
import { auth } from '../lib/firebase';
import { useLanguage } from '../lib/LanguageContext';
import { guiPhienChoPlugin, type YeuCauPlugin } from '../lib/ketNoiPlugin';

/** Hỏi người dùng có cho plugin EasyCabinet trong SketchUp dùng tài khoản ERP đang mở không */
const ChoPhepPlugin: React.FC<{ yeuCau: YeuCauPlugin; onDong: () => void }> = ({ yeuCau, onDong }) => {
  const { userProfile, logout } = useAuth();
  const { t } = useLanguage();
  const [dangGui, setDangGui] = useState(false);
  const u = auth.currentUser;
  const choPhep = () => {
    if (!u?.refreshToken) return;
    setDangGui(true);
    guiPhienChoPlugin(yeuCau, u.refreshToken);
  };
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-100 text-indigo-600 p-2.5 rounded-lg"><MonitorSmartphone size={22} /></div>
          <h1 className="text-lg font-bold text-slate-900">{t('Đăng nhập EasyCabinet trong SketchUp')}</h1>
        </div>
        <div className="border border-slate-200 rounded-lg p-4">
          <p className="text-base font-bold text-slate-900">{userProfile?.ten_that || u?.displayName || u?.email}</p>
          <p className="text-sm text-slate-600 break-all">{u?.email}</p>
        </div>
        <p className="text-sm text-slate-700">
          {t('Plugin trên máy này sẽ dùng tài khoản và quyền của bạn trên ERP. Chỉ cho phép nếu bạn vừa bấm đăng nhập trong SketchUp.')}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={choPhep} disabled={dangGui} className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold disabled:opacity-60">
            {dangGui ? t('Đang gửi…') : t('Cho phép')}
          </button>
          <button type="button" onClick={onDong} className="px-4 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-sm font-semibold text-slate-700">{t('Không cho phép')}</button>
          <button type="button" onClick={logout} className="px-4 py-2.5 rounded-lg text-sm font-semibold text-indigo-600 hover:bg-indigo-100">{t('Dùng tài khoản khác')}</button>
        </div>
      </div>
    </div>
  );
};

export default ChoPhepPlugin;
