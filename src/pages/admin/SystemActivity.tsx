import { useState, useEffect } from 'react';
import { Activity, Calendar, User, X, Layout, ListFilter, FileCode, LogIn, LogOut, Trash2, Edit, Settings, Download, RefreshCw, ChevronLeft, ChevronRight, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import ModernSelect from '@/components/ModernSelect';
import { API_BASE_URL } from '@/services/api';
import { Button } from '@/components/ui/button';
import { MagneticButton, SearchExpand, SkeletonHandoff, SkeletonTableRows, TapPillGlide } from '@/components/motion';

interface ActivityLog {
    id: number;
    user_id: number;
    user_name: string;
    user_email: string;
    action: string;
    resource_type: string | null;
    resource_id: number | null;
    resource_name: string | null;
    details: any | null;
    ip_address: string | null;
    created_at: string;
}

const SystemActivity = () => {
    const { t } = useTranslation();
    const { token, user } = useAuth();
    const canFilterByUser = ['superadmin', 'admin'].includes(user?.role || '');
    const [logs, setLogs] = useState<ActivityLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [users, setUsers] = useState<any[]>([]);
    const [userFilter, setUserFilter] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [actionFilter, setActionFilter] = useState('');

    useEffect(() => {
        if (canFilterByUser) {
            fetchUsers();
        }
    }, []);

    useEffect(() => {
        fetchLogs();
    }, [page, actionFilter, userFilter, searchTerm]);

    useEffect(() => {
        setPage(1);
    }, [actionFilter, userFilter, searchTerm]);

    const fetchUsers = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/admin/users`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            if (data.success) setUsers(data.data);
        } catch (error) {
            console.error('Error fetching users:', error);
        }
    };

    const fetchLogs = async () => {
        try {
            setLoading(true);
            const params = new URLSearchParams({
                page: page.toString(),
                limit: '10',
                ...(actionFilter && { action: actionFilter }),
                ...(userFilter && { userId: userFilter }),
                ...(searchTerm && { search: searchTerm }),
            });

            const response = await fetch(`${API_BASE_URL}/activity?${params}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();

            if (data.success) {
                setLogs(data.data);
                setTotalPages(data.pagination.totalPages);
            }
        } catch (error) {
            console.error('Error fetching activity logs:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleExportPdf = async () => {
        try {
            const params = new URLSearchParams({
                ...(actionFilter && { action: actionFilter }),
                ...(userFilter && { userId: userFilter }),
                ...(searchTerm && { search: searchTerm }),
            });

            const response = await fetch(`${API_BASE_URL}/activity/export/pdf?${params}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `activity_report_${new Date().toISOString().split('T')[0]}.pdf`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
        } catch (error) {
            console.error('Error exporting PDF:', error);
        }
    };

    const getActionBadgeColor = (action: string) => {
        const a = action.toUpperCase();
        if (a.includes('CREATE') || a.includes('REGISTER')) return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20';
        if (a.includes('UPDATE') || a.includes('SET_DEFAULT')) return 'bg-primary/10 text-primary border-primary/20';
        if (a.includes('DELETE')) return 'bg-destructive/10 text-destructive border-destructive/20';
        if (a.includes('LOGIN')) return 'bg-primary/10 text-primary border-primary/20';
        return 'bg-muted text-muted-foreground border-border';
    };

    const getActionIcon = (action: string) => {
        const a = action.toUpperCase();
        if (a.includes('LOGIN')) return <LogIn className="w-4 h-4 text-primary" />;
        if (a.includes('LOGOUT')) return <LogOut className="w-4 h-4 text-muted-foreground" />;
        if (a.includes('TEMPLATE')) return <Layout className="w-4 h-4 text-primary" />;
        if (a.includes('FIELD')) return <FileCode className="w-4 h-4 text-primary" />;
        if (a.includes('REGISTRATION')) return <Activity className="w-4 h-4 text-emerald-600" />;
        if (a.includes('DELETE')) return <Trash2 className="w-4 h-4 text-destructive" />;
        if (a.includes('UPDATE')) return <Edit className="w-4 h-4 text-primary" />;
        return <Settings className="w-4 h-4 text-muted-foreground" />;
    };

    const formatAction = (action: string) => {
        return action.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
    };

    const renderDetails = (details: any) => {
        if (!details) return null;

        // If it's a string, try to parse it
        let data = details;
        if (typeof details === 'string') {
            try {
                data = JSON.parse(details);
            } catch (e) {
                return <span className="text-muted-foreground italic">{details}</span>;
            }
        }

        if (Object.keys(data).length === 0) return null;

        const formatValue = (field: string, val: any) => {
            if (field.toLowerCase() === 'isactive') {
                return (val === 1 || val === true || String(val) === '1' || String(val) === 'true') ? 'Active' : 'Inactive';
            }
            return String(val);
        };

        return (
            <div className="mt-2.5 space-y-1.5 rounded-xl border border-border/70 bg-muted/25 p-3">
                {Object.entries(data).map(([field, change]: [string, any]) => (
                    <div key={field} className="text-xs flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-muted-foreground min-w-[88px]">{field.charAt(0).toUpperCase() + field.slice(1)}:</span>
                        {change && typeof change === 'object' && 'from' in change ? (
                            <div className="flex items-center gap-1.5 overflow-hidden">
                                <span className="px-2 py-0.5 bg-destructive/10 text-destructive rounded-md line-through truncate max-w-[140px]" title={formatValue(field, change.from)}>
                                    {formatValue(field, change.from)}
                                </span>
                                <span className="text-muted-foreground">→</span>
                                <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 rounded-md font-medium truncate max-w-[140px]" title={formatValue(field, change.to)}>
                                    {formatValue(field, change.to)}
                                </span>
                            </div>
                        ) : (
                            <span className="text-foreground font-medium">
                                {typeof change === 'string' ? change : formatValue(field, change)}
                            </span>
                        )}
                    </div>
                ))}
            </div>
        );
    };

    const activeFilterCount = (searchTerm ? 1 : 0) + (actionFilter ? 1 : 0) + (userFilter ? 1 : 0);

    return (
        <div className="w-full min-h-[calc(100svh-6.5rem)] flex flex-col gap-5 overflow-x-hidden">
            {/* Audit Studio Header */}
            <div className="surface-panel px-5 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
                            <Shield className="h-3.5 w-3.5" />
                            Audit &amp; Activity
                        </span>
                        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                            {t('pages.systemActivity.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            {t('pages.systemActivity.subtitle')}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loading}>
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                            <span className="hidden sm:inline">{t('common.refresh')}</span>
                        </Button>
                        <MagneticButton onClick={handleExportPdf}>
                            <Download className="w-4 h-4" />
                            {t('pages.systemActivity.exportPdfAudit')}
                        </MagneticButton>
                    </div>
                </div>

                {/* Quick Action Category Pills + Compact Stats */}
                <div className="flex flex-col gap-3 border-t border-border/70 pt-4 lg:flex-row lg:items-center lg:justify-between">
                    <TapPillGlide<string>
                        size="sm"
                        value={actionFilter || 'all'}
                        onChange={(val) => setActionFilter(val === 'all' ? '' : val)}
                        items={[
                            { value: 'all', label: 'All Events' },
                            { value: 'LOGIN', label: 'Logins' },
                            { value: 'TEMPLATE', label: 'Templates' },
                            { value: 'REGISTRATION', label: 'Registrations' },
                        ]}
                    />

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground tabular-nums">
                        <span className="rounded-lg border border-border/70 bg-muted/25 px-3 py-1.5">
                            Showing <strong className="text-foreground">{logs.length}</strong> events
                        </span>
                        <span className="rounded-lg border border-border/70 bg-muted/25 px-3 py-1.5">
                            Page <strong className="text-foreground">{page}</strong> / {totalPages}
                        </span>
                        {activeFilterCount > 0 && (
                            <span className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-1.5 font-semibold text-primary">
                                {activeFilterCount} active filters
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="surface-panel p-4 sm:p-5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-end">
                    <div className={canFilterByUser ? 'md:col-span-5' : 'md:col-span-7'}>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                            {t('pages.systemActivity.searchLabel')}
                        </label>
                        <SearchExpand
                            value={searchTerm}
                            onChange={setSearchTerm}
                            placeholder={t('pages.systemActivity.searchPlaceholder')}
                            alwaysOpen
                            expandedWidthClass="w-full"
                        />
                    </div>

                    {canFilterByUser && (
                        <div className="md:col-span-3">
                            <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                Filter by User
                            </label>
                            <ModernSelect
                                value={userFilter || 'all'}
                                onChange={(val) => setUserFilter(val === 'all' ? '' : val)}
                                options={[
                                    { id: 'all', label: 'All Users', icon: <User className="w-4 h-4 text-primary" /> },
                                    ...users.map(u => ({ id: u.id.toString(), label: u.name || u.email, icon: <User className="w-4 h-4 text-muted-foreground" /> }))
                                ]}
                                placeholder="All Users"
                            />
                        </div>
                    )}

                    <div className={canFilterByUser ? 'md:col-span-3' : 'md:col-span-4'}>
                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                            Action Type
                        </label>
                        <ModernSelect
                            value={actionFilter || 'all'}
                            onChange={(val) => setActionFilter(val === 'all' ? '' : val)}
                            options={[
                                { id: 'all', label: 'All Actions', icon: <ListFilter className="w-4 h-4 text-primary" /> },
                                { id: 'LOGIN', label: 'Login', icon: <LogIn className="w-4 h-4 text-primary" /> },
                                { id: 'LOGOUT', label: 'Logout', icon: <LogOut className="w-4 h-4 text-muted-foreground" /> },
                                { id: 'TEMPLATE', label: 'Template Actions', icon: <Layout className="w-4 h-4 text-primary" /> },
                                { id: 'FIELD', label: 'Field Actions', icon: <FileCode className="w-4 h-4 text-primary" /> },
                                { id: 'REGISTRATION', label: 'Registration Actions', icon: <Activity className="w-4 h-4 text-emerald-600" /> }
                            ]}
                            placeholder="All Actions"
                        />
                    </div>

                    <div className="md:col-span-1 flex items-center justify-end">
                        {(searchTerm || actionFilter || userFilter) && (
                            <Button
                                type="button"
                                variant="outline"
                                className="w-full h-10"
                                onClick={() => {
                                    setSearchTerm('');
                                    setActionFilter('');
                                    setUserFilter('');
                                }}
                                title="Clear Filters"
                            >
                                <X className="w-4 h-4" />
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Activity Timeline */}
            <div className="surface-panel flex-1 flex flex-col justify-between overflow-hidden">
                <div className="p-4 sm:p-6">
                    <div className="flex items-center justify-between mb-5">
                        <h2 className="text-base sm:text-lg font-semibold text-foreground flex items-center gap-2">
                            <Activity className="w-4 h-4 text-primary" />
                            Recent Activity
                        </h2>
                        <span className="text-xs text-muted-foreground">Live chronological audit trail</span>
                    </div>

                    <SkeletonHandoff
                        loading={loading}
                        skeleton={<SkeletonTableRows rows={6} cols={3} />}
                    >
                        {logs.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-border bg-muted/20 px-6 py-14 text-center">
                                <p className="text-sm font-semibold text-foreground">No activity logs found</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Try clearing your search or selecting a different action category.
                                </p>
                            </div>
                        ) : (
                            <div className="relative space-y-3 before:absolute before:left-5 before:top-4 before:bottom-4 before:w-px before:bg-border/80">
                                {logs.map((log) => (
                                    <div
                                        key={log.id}
                                        className="relative flex gap-3.5 sm:gap-4 rounded-xl border border-border/80 bg-card/80 p-3.5 sm:p-4 transition-colors hover:border-primary/30 hover:bg-muted/20"
                                    >
                                        <div className="relative z-10 flex-shrink-0">
                                            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background shadow-sm">
                                                {getActionIcon(log.action)}
                                            </div>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-semibold text-foreground text-sm">{log.user_name}</span>
                                                    <span className={`inline-flex px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${getActionBadgeColor(log.action)}`}>
                                                        {formatAction(log.action)}
                                                    </span>
                                                </div>
                                                <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                    <Calendar className="w-3.5 h-3.5" />
                                                    {new Date(log.created_at).toLocaleString()}
                                                </span>
                                            </div>

                                            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
                                                {log.user_email}
                                                {log.resource_type && (
                                                    <span className="text-foreground/80 font-medium">
                                                        {' '} · {log.resource_type.charAt(0).toUpperCase() + log.resource_type.slice(1)}: {log.resource_name || `#${log.resource_id}`}
                                                    </span>
                                                )}
                                            </p>

                                            {renderDetails(log.details)}

                                            {log.ip_address && (
                                                <div className="mt-2.5 flex items-center gap-2">
                                                    <span className="inline-flex items-center rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                                                        IP: {log.ip_address}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </SkeletonHandoff>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="px-4 sm:px-6 py-3.5 border-t border-border/70 bg-muted/25 flex items-center justify-between gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1}
                        >
                            <ChevronLeft className="w-4 h-4" />
                            Previous
                        </Button>
                        <span className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground tabular-nums">
                            Page {page} of {totalPages}
                        </span>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page === totalPages}
                        >
                            Next
                            <ChevronRight className="w-4 h-4" />
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default SystemActivity;
