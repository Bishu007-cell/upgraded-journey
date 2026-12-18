import { useState, useEffect, FormEvent } from 'react';
import { User, Lock, Save, Check, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { ProgressButton, TapPillGlide } from '@/components/motion';
import Templates from './Templates';

interface SettingsProps {
  initialTab?: 'profile' | 'password' | 'templates';
  templatesOnly?: boolean;
}

const Settings = ({ initialTab = 'profile', templatesOnly = false }: SettingsProps) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { handleError, handleSuccess } = useApiErrorHandler();

  const resolveTab = (tabParam: string | null): 'profile' | 'password' | 'templates' => {
    if (templatesOnly || tabParam === 'templates') return 'templates';
    if (tabParam === 'password') return 'password';
    return initialTab === 'password' ? 'password' : 'profile';
  };

  const [activeTab, setActiveTab] = useState<'profile' | 'password' | 'templates'>(() =>
    resolveTab(searchParams.get('tab')),
  );

  useEffect(() => {
    setActiveTab(resolveTab(searchParams.get('tab')));
  }, [searchParams, templatesOnly]);

  const handleTabChange = (tab: 'profile' | 'password') => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === 'profile') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const [profileData, setProfileData] = useState({
    name: user?.name || '',
    email: user?.email || '',
  });
  const [profileLoading, setProfileLoading] = useState(false);

  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordLoading, setPasswordLoading] = useState(false);

  if (templatesOnly || activeTab === 'templates') {
    return <Templates />;
  }

  const handleProfileUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setProfileLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 600));
      handleSuccess('Profile updated successfully');
    } catch (error: unknown) {
      handleError(error, 'Failed to update profile');
    } finally {
      setProfileLoading(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      handleError({ message: 'Passwords do not match' }, 'Validation Error');
      return;
    }
    if (passwordData.newPassword.length < 6) {
      handleError({ message: 'Password must be at least 6 characters' }, 'Validation Error');
      return;
    }
    setPasswordLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 600));
      handleSuccess('Password changed successfully');
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error: unknown) {
      handleError(error, 'Failed to change password');
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">{t('pages.settings.subtitle')}</p>
        <TapPillGlide
          value={activeTab === 'password' ? 'password' : 'profile'}
          onChange={(tab) => handleTabChange(tab as 'profile' | 'password')}
          items={[
            { value: 'profile', label: t('pages.settings.tabs.profile'), icon: <User className="w-4 h-4" /> },
            { value: 'password', label: t('pages.settings.tabs.security'), icon: <Lock className="w-4 h-4" /> },
          ]}
        />
      </div>

      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 surface-panel overflow-hidden">
            <div className="border-b border-border bg-muted/40 px-6 py-4">
              <h2 className="text-lg font-semibold text-foreground">{t('pages.settings.profile.title')}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('pages.settings.profile.subtitle')}</p>
            </div>
            <div className="p-6">
              <form onSubmit={handleProfileUpdate} className="space-y-5 max-w-xl">
                <div>
                  <label className="form-label">{t('pages.settings.profile.fullName')}</label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      value={profileData.name}
                      onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                      className="form-input pl-10"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="form-label">{t('pages.settings.profile.email')}</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="email"
                      value={profileData.email}
                      onChange={(e) => setProfileData({ ...profileData, email: e.target.value })}
                      className="form-input pl-10"
                      required
                    />
                  </div>
                  <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="w-3 h-3" />
                    {t('pages.settings.profile.emailHint')}
                  </p>
                </div>
                <div className="pt-2">
                  <ProgressButton type="submit" loading={profileLoading} loadingLabel={t('pages.settings.profile.saving')}>
                    <Save className="w-4 h-4" />
                    {t('pages.settings.profile.save')}
                  </ProgressButton>
                </div>
              </form>
            </div>
          </div>

          <div className="surface-panel p-6 h-fit">
            <h3 className="mb-3 font-semibold text-foreground">Profile Tips</h3>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>Use a professional name as it appears on official documents.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>Keep your email updated to receive important notifications.</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {activeTab === 'password' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 surface-panel overflow-hidden">
            <div className="border-b border-border bg-muted/40 px-6 py-4">
              <h2 className="text-lg font-semibold text-foreground">{t('pages.settings.security.changePasswordTitle')}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('pages.settings.security.changePasswordSubtitle')}</p>
            </div>
            <div className="p-6">
              <form onSubmit={handlePasswordChange} className="space-y-5 max-w-xl">
                <div>
                  <label className="form-label">{t('pages.settings.security.currentPassword')}</label>
                  <input
                    type="password"
                    value={passwordData.currentPassword}
                    onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                    className="form-input"
                    required
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="form-label">{t('pages.settings.security.newPassword')}</label>
                    <input
                      type="password"
                      value={passwordData.newPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                      className="form-input"
                      required
                      minLength={6}
                    />
                    <p className="text-xs text-muted-foreground mt-1.5">{t('pages.settings.security.minChars')}</p>
                  </div>
                  <div>
                    <label className="form-label">{t('pages.settings.security.confirmPassword')}</label>
                    <input
                      type="password"
                      value={passwordData.confirmPassword}
                      onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                      className="form-input"
                      required
                      minLength={6}
                    />
                  </div>
                </div>
                <div className="pt-2">
                  <ProgressButton type="submit" loading={passwordLoading} loadingLabel={t('pages.settings.security.updating')}>
                    <Lock className="w-4 h-4" />
                    {t('pages.settings.security.updatePassword')}
                  </ProgressButton>
                </div>
              </form>
            </div>
          </div>

          <div className="surface-panel p-6 h-fit">
            <h3 className="mb-4 flex items-center gap-2 font-semibold text-foreground">
              <span className="rounded-lg bg-primary/10 p-1.5 text-primary">
                <Lock className="w-4 h-4" />
              </span>
              {t('pages.settings.security.recommendationsTitle')}
            </h3>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li>{t('pages.settings.security.recommendation1')}</li>
              <li>{t('pages.settings.security.recommendation2')}</li>
              <li>{t('pages.settings.security.recommendation3')}</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;
