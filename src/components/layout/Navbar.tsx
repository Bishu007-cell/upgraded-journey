import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Menu,
  Settings,
  FileText,
  LogOut,
  ChevronDown,
  Shield,
  BriefcaseBusiness,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import ThemeToggle from '@/components/theme-toggle';
import LanguageToggle from '@/components/language-toggle';
import { LiquidHeart, OriginAwareMenu, SearchExpand } from '@/components/motion';

export interface NavbarProps {
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}

export const Navbar = ({ onOpenMobileMenu, onLogout }: NavbarProps) => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [quickSearch, setQuickSearch] = useState('');
  const [likedApp, setLikedApp] = useState(false);

  const pageTitle = useMemo(() => {
    const p = location.pathname;
    if (p.startsWith('/statistics')) return t('nav.statistics');
    if (p.startsWith('/register') && !p.startsWith('/registered')) return t('nav.register');
    if (p.startsWith('/registered')) return t('nav.registered');
    if (p.startsWith('/budgeting')) return t('nav.budgeting');
    if (p.startsWith('/templates')) return t('nav.formTemplates');
    if (p.startsWith('/settings')) return t('nav.settings');
    if (p.startsWith('/admin/users')) return t('nav.userManagement');
    if (p.startsWith('/admin/activity')) return t('nav.activityLogs');
    if (p.startsWith('/admin/analytics')) return t('nav.analytics');
    if (p.startsWith('/zone/audit')) return t('nav.zoneAudit');
    if (p.startsWith('/woreda/submissions')) return t('nav.mySubmissions');
    return t('app.name');
  }, [location.pathname, t]);

  const roleLabel = (role?: string) => {
    switch (role) {
      case 'superadmin':
        return t('roles.superadmin');
      case 'admin':
        return t('roles.admin');
      case 'zone_admin':
        return t('roles.zone_admin');
      case 'woreda_admin':
        return t('roles.woreda_admin');
      default:
        return t('roles.user');
    }
  };

  const roleBadgeClass = (role?: string) => {
    switch (role) {
      case 'superadmin':
        return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800';
      case 'admin':
        return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800';
      case 'zone_admin':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      case 'woreda_admin':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
      default:
        return 'bg-muted text-muted-foreground border-border';
    }
  };

  const locationContext = useMemo(() => {
    if (!user) return null;
    const role = user.role;
    const loc =
      role === 'woreda_admin' && user.woredaName
        ? user.woredaName
        : role === 'zone_admin' && user.zoneName
          ? user.zoneName
          : role === 'superadmin' || role === 'admin'
            ? null
            : user.woredaName || user.zoneName || null;
    const dept = user.departmentName?.trim() || '';
    return [dept, loc].filter(Boolean).join(' — ') || null;
  }, [user]);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur-sm lg:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex items-center gap-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold tracking-tight text-foreground sm:text-lg">
              {pageTitle}
            </h2>
            {locationContext && (
              <p className="hidden sm:flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                <BriefcaseBusiness className="h-3 w-3 shrink-0" />
                <span className="truncate">{locationContext}</span>
              </p>
            )}
          </div>
          <div className="hidden md:block">
            <SearchExpand
              value={quickSearch}
              onChange={(val) => {
                setQuickSearch(val);
              }}
              placeholder="Search..."
              alwaysOpen
              expandedWidthClass="w-56 lg:w-64"
              className="h-9 rounded-xl bg-accent/50 dark:bg-muted/40 border-transparent"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <LanguageToggle />
        <LiquidHeart
          size="sm"
          liked={likedApp}
          onToggle={setLikedApp}
          aria-label="Favorite workspace"
        />
        <ThemeToggle />
        <button
          type="button"
          onClick={() => navigate('/settings')}
          aria-label="Settings"
          className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <Settings className="h-4 w-4" />
        </button>

        {user && (
          <OriginAwareMenu
            align="right"
            side="bottom"
            trigger={
              <button
                type="button"
                className="flex items-center gap-2.5 rounded-xl border border-border bg-background px-2.5 py-1.5 text-left transition-colors hover:bg-muted/60"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-blue-600 text-xs font-bold text-white">
                  {user.departmentLogoUrl ? (
                    <img
                      src={user.departmentLogoUrl}
                      alt={user.departmentName || 'Department logo'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    user.name.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="hidden md:block min-w-0 max-w-[140px]">
                  <p className="truncate text-xs font-semibold text-foreground leading-tight">
                    {user.name}
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground leading-tight">
                    {roleLabel(user.role)}
                  </p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground hidden sm:block" />
              </button>
            }
            menuClassName="w-60 p-2"
          >
            <div className="mb-1.5 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
              <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              <span
                className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${roleBadgeClass(
                  user.role,
                )}`}
              >
                <Shield className="h-3 w-3" />
                {roleLabel(user.role)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/70 transition-colors"
            >
              <FileText className="h-4 w-4 text-muted-foreground" />
              {t('nav.formTemplates')}
            </button>

            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/70 transition-colors"
            >
              <Settings className="h-4 w-4 text-muted-foreground" />
              {t('nav.settings')}
            </button>

            <div className="my-1 border-t border-border" />

            <button
              type="button"
              onClick={onLogout}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors"
            >
              <LogOut className="h-4 w-4" />
              {t('common.logout')}
            </button>
          </OriginAwareMenu>
        )}
      </div>
    </header>
  );
};

export default Navbar;
