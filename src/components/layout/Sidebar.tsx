import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BarChart3,
  FileText,
  Database,
  Settings,
  LogOut,
  X,
  ShieldCheck,
  SendHorizontal,
  Wallet,
  Users,
  Activity,
  LineChart,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { SearchExpand } from '@/components/motion';
import { cn } from '@/lib/utils';

export interface SidebarProps {
  open: boolean;
  onClose: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onLogout: () => void;
}

interface NavItem {
  path: string;
  icon: typeof BarChart3;
  label: string;
}

export const Sidebar = ({
  open,
  onClose,
  collapsed,
  onToggleCollapse,
  onLogout,
}: SidebarProps) => {
  const { t } = useTranslation();
  const [navQuery, setNavQuery] = useState('');
  const location = useLocation();
  const { user } = useAuth();

  const role = user?.role || '';

  const mainItems = useMemo<NavItem[]>(() => {
    const base: NavItem[] = [
      { path: '/statistics', icon: BarChart3, label: t('nav.statistics') },
      { path: '/register', icon: FileText, label: t('nav.register') },
      { path: '/registered', icon: Database, label: t('nav.registered') },
      { path: '/budgeting', icon: Wallet, label: t('nav.budgeting') },
    ];
    const withoutRegister = role === 'admin' ? base.filter((i) => i.path !== '/register') : base;
    const withBudget = ['superadmin', 'admin', 'zone_admin', 'woreda_admin'].includes(role)
      ? withoutRegister
      : withoutRegister.filter((i) => i.path !== '/budgeting');

    return [
      ...withBudget,
      { path: '/templates', icon: FileText, label: t('nav.formTemplates') },
      { path: '/settings', icon: Settings, label: t('nav.settings') },
    ];
  }, [role, t]);

  const adminItems = useMemo<NavItem[]>(() => {
    if (!['superadmin', 'admin', 'zone_admin', 'woreda_admin'].includes(role)) return [];
    const items: NavItem[] = [];
    if (['superadmin', 'admin'].includes(role)) {
      items.push({ path: '/admin/users', icon: Users, label: t('nav.userManagement') });
    }
    items.push({ path: '/admin/activity', icon: Activity, label: t('nav.activityLogs') });
    items.push({ path: '/admin/analytics', icon: LineChart, label: t('nav.analytics') });
    if (['zone_admin', 'superadmin'].includes(role)) {
      items.push({ path: '/zone/audit', icon: ShieldCheck, label: t('nav.zoneAudit') });
    }
    if (['woreda_admin', 'superadmin'].includes(role)) {
      items.push({ path: '/woreda/submissions', icon: SendHorizontal, label: t('nav.mySubmissions') });
    }
    return items;
  }, [role, t]);

  const matchesQuery = (label: string) => {
    const q = navQuery.trim().toLowerCase();
    return !q || label.toLowerCase().includes(q);
  };

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActive(item.path);

    return (
      <Link
        key={item.path}
        to={item.path}
        onClick={onClose}
        title={collapsed ? item.label : undefined}
        className={cn(
          'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
          collapsed && 'lg:justify-center lg:px-2',
          active
            ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 font-semibold'
            : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
        )}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-blue-600"
          />
        )}
        <Icon
          className={cn(
            'h-4.5 w-4.5 shrink-0 transition-colors',
            active ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground group-hover:text-foreground',
          )}
        />
        {!collapsed && <span className="truncate">{item.label}</span>}
      </Link>
    );
  };

  return (
    <>
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-card transition-all duration-200 lg:static',
          collapsed ? 'lg:w-[76px]' : 'w-68 lg:w-64',
          open ? 'translate-x-0 w-72' : '-translate-x-full lg:translate-x-0',
        )}
      >
        {/* Brand Header */}
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-4">
          <Link
            to="/statistics"
            onClick={onClose}
            className={cn('flex items-center gap-2.5 min-w-0', collapsed && 'lg:justify-center lg:w-full')}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Database className="h-4.5 w-4.5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-base font-bold tracking-tight text-foreground leading-tight">
                  {t('app.name')}
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* User Profile Card (like reference sidebar) */}
        {user && !collapsed && (
          <div className="mx-3 mt-3 rounded-xl bg-accent/60 dark:bg-muted/40 px-3 py-2.5 flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary text-xs font-bold text-primary-foreground">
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
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground leading-tight">{user.name}</p>
              <p className="truncate text-[11px] font-medium text-muted-foreground leading-tight mt-0.5">
                {user.departmentName || user.role.replace('_', ' ')}
              </p>
            </div>
          </div>
        )}

        {/* Filter bar (when expanded) */}
        {!collapsed && (
          <div className="px-3 pt-3 pb-1">
            <SearchExpand
              value={navQuery}
              onChange={setNavQuery}
              placeholder="Filter menu..."
              alwaysOpen
              expandedWidthClass="w-full"
              className="h-9 rounded-xl bg-muted/40"
            />
          </div>
        )}

        {/* Navigation Links */}
        <nav className="custom-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div className="space-y-1">
            {!collapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t('nav.mainMenu')}
              </p>
            )}
            {mainItems.filter((i) => matchesQuery(i.label)).map(renderNavLink)}
          </div>

          {adminItems.length > 0 && (
            <div className="space-y-1 border-t border-border/70 pt-4">
              {!collapsed && (
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('nav.administration')}
                </p>
              )}
              {adminItems.filter((i) => matchesQuery(i.label)).map(renderNavLink)}
            </div>
          )}
        </nav>

        {/* Footer Controls */}
        <div className="shrink-0 border-t border-border p-3 space-y-1.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              'hidden lg:flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors',
              collapsed && 'justify-center px-2',
            )}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onLogout}
            title={collapsed ? t('common.logout') : undefined}
            className={cn(
              'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors',
              collapsed && 'lg:justify-center lg:px-2',
            )}
          >
            <LogOut className="h-4.5 w-4.5 shrink-0" />
            {!collapsed && <span>{t('common.logout')}</span>}
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
