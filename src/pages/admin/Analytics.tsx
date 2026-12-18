import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Calendar, Download, FileText, Layers, RefreshCw, TrendingUp, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, XAxis, Tooltip } from 'recharts';
import { API_BASE_URL } from '@/services/api';
import { Button } from '@/components/ui/button';
import { ProgressButton, SkeletonCardGrid, SkeletonHandoff } from '@/components/motion';

interface SystemStats {
    totalUsers: number;
    activeUsers: number;
    totalTemplates: number;
    activeTemplates: number;
    totalGroups: number;
    totalRegistrations: number;
    totalCustomFields: number;
}

interface TrendPoint {
    label: string;
    records: number;
    active: number;
}

const Analytics = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { token, user } = useAuth();
    const canSeeUserStats = ['superadmin', 'admin'].includes(user?.role || '');
    const [stats, setStats] = useState<SystemStats | null>(null);
    const [trendData, setTrendData] = useState<TrendPoint[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
    const [exporting, setExporting] = useState(false);
    const [mixMode, setMixMode] = useState<'count' | 'percent'>('count');

    const fetchAnalytics = useCallback(async () => {
        try {
            setLoading(true);
            setError('');

            let userStatsData = { success: true, data: { total_users: 0, active_users: 0 } };
            if (canSeeUserStats) {
                const userStatsResponse = await fetch(`${API_BASE_URL}/admin/users/stats`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!userStatsResponse.ok) throw new Error('Failed to load user statistics');
                userStatsData = await userStatsResponse.json();
            }

            const [templatesResponse, registrationsResponse, fieldsResponse, groupsResponse] = await Promise.all([
                fetch(`${API_BASE_URL}/form-templates`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`${API_BASE_URL}/registrations?limit=100`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`${API_BASE_URL}/form-fields`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                }),
                fetch(`${API_BASE_URL}/template-groups`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                })
            ]);

            if (!templatesResponse.ok) throw new Error('Failed to load templates');
            if (!registrationsResponse.ok) throw new Error('Failed to load registrations');
            if (!fieldsResponse.ok) throw new Error('Failed to load fields');

            const [templatesData, registrationsData, fieldsData, groupsData] = await Promise.all([
                templatesResponse.json(),
                registrationsResponse.json(),
                fieldsResponse.json(),
                groupsResponse.ok ? groupsResponse.json() : Promise.resolve({ data: [] }),
            ]);

            if (!userStatsData.success) throw new Error('Failed to parse user statistics');

            const templatesList = Array.isArray(templatesData.data) ? templatesData.data : [];
            const activeTemplatesCount = templatesList.filter((tmpl: any) => tmpl.is_active !== false).length;
            const regsList = Array.isArray(registrationsData.data) ? registrationsData.data : [];

            const byDate = new Map<string, { records: number; active: number }>();
            regsList.forEach((reg: any) => {
                const rawDate = reg.created_at || reg.createdAt;
                const d = rawDate ? new Date(rawDate) : new Date();
                const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const entry = byDate.get(key) || { records: 0, active: 0 };
                entry.records += 1;
                if (String(reg.audit_status || reg.auditStatus || '').toUpperCase() === 'APPROVED') {
                    entry.active += 1;
                }
                byDate.set(key, entry);
            });

            const points: TrendPoint[] = Array.from(byDate.entries())
                .slice(-6)
                .map(([label, counts]) => ({ label, records: counts.records, active: counts.active }));

            setTrendData(
                points.length > 0
                    ? points
                    : [
                          { label: 'Day 1', records: 0, active: 0 },
                          { label: 'Day 2', records: 0, active: 0 },
                          { label: 'Day 3', records: 0, active: 0 },
                      ]
            );

            setStats({
                totalUsers: Number(userStatsData.data.total_users || 0),
                activeUsers: Number(userStatsData.data.active_users || 0),
                totalTemplates: templatesList.length,
                activeTemplates: activeTemplatesCount,
                totalGroups: Array.isArray(groupsData.data) ? groupsData.data.length : 0,
                totalRegistrations: Number(registrationsData.pagination?.total || regsList.length || 0),
                totalCustomFields: Number(fieldsData.data?.filter((f: any) => !f.is_system_field).length || 0)
            });
            setLastUpdated(new Date());
        } catch (err: any) {
            setError(err?.message || 'Error fetching analytics');
            setStats(null);
        } finally {
            setLoading(false);
        }
    }, [canSeeUserStats, token]);

    useEffect(() => {
        fetchAnalytics();
    }, [fetchAnalytics]);

    const activeRate = useMemo(() => {
        if (!stats || stats.totalUsers <= 0) return 0;
        return Math.round((stats.activeUsers / stats.totalUsers) * 100);
    }, [stats]);

    const activeTemplatesRate = useMemo(() => {
        if (!stats || stats.totalTemplates <= 0) return 0;
        return Math.round((stats.activeTemplates / stats.totalTemplates) * 100);
    }, [stats]);

    const customFieldShare = useMemo(() => {
        if (!stats) return 0;
        const total = Math.max(1, stats.totalTemplates + stats.totalCustomFields);
        return Math.round((stats.totalCustomFields / total) * 100);
    }, [stats]);

    const summaryRows = useMemo(() => {
        if (!stats) return [];
        return [
            { metric: 'Total Users', value: stats.totalUsers },
            { metric: 'Active Users', value: stats.activeUsers },
            { metric: 'Inactive Users', value: Math.max(0, stats.totalUsers - stats.activeUsers) },
            { metric: 'Form Templates', value: stats.totalTemplates },
            { metric: 'Active Templates', value: stats.activeTemplates },
            { metric: 'Template Groups', value: stats.totalGroups },
            { metric: 'Total Registrations', value: stats.totalRegistrations },
            { metric: 'Custom Fields', value: stats.totalCustomFields },
            { metric: 'User Activation Rate (%)', value: activeRate },
        ];
    }, [stats, activeRate]);

    const exportSnapshotCsv = () => {
        if (!stats) return;
        setExporting(true);
        const csvContent = [
            ['Metric', 'Value'],
            ...summaryRows.map((row) => [row.metric, String(row.value)]),
            ['Generated At', new Date().toISOString()],
        ]
            .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            .join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `analytics_snapshot_${Date.now()}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        setExporting(false);
    };

    const pillarItems = useMemo(() => {
        if (!stats) return [];
        const maxVal = Math.max(1, stats.totalRegistrations, stats.totalTemplates, stats.totalCustomFields);
        return [
            {
                label: 'Records',
                value: stats.totalRegistrations,
                heightPct: Math.max(38, Math.round((stats.totalRegistrations / maxVal) * 100)),
                bg: 'bg-pink-500',
                stripe: 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.2) 0px, rgba(255,255,255,0.2) 2px, transparent 2px, transparent 8px)',
            },
            {
                label: 'Fields',
                value: stats.totalCustomFields,
                heightPct: Math.max(34, Math.round((stats.totalCustomFields / maxVal) * 100)),
                bg: 'bg-primary',
                stripe: 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.2) 0px, rgba(255,255,255,0.2) 2px, transparent 2px, transparent 8px)',
            },
            {
                label: 'Templates',
                value: stats.totalTemplates,
                heightPct: Math.max(30, Math.round((stats.totalTemplates / maxVal) * 100)),
                bg: 'bg-emerald-500',
                stripe: 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.2) 0px, rgba(255,255,255,0.2) 2px, transparent 2px, transparent 8px)',
            },
        ];
    }, [stats]);

    const mixRows = useMemo(() => {
        if (!stats) return [];
        const total = Math.max(1, stats.totalTemplates + stats.totalCustomFields + stats.activeUsers);
        return [
            {
                label: 'Active Templates',
                value: stats.activeTemplates,
                total: Math.max(1, stats.totalTemplates),
                pct: Math.round((stats.activeTemplates / total) * 100),
                barColor: 'bg-emerald-500',
            },
            {
                label: 'Custom Fields',
                value: stats.totalCustomFields,
                total: Math.max(1, total),
                pct: Math.round((stats.totalCustomFields / total) * 100),
                barColor: 'bg-pink-500',
            },
            {
                label: 'Active Users',
                value: stats.activeUsers,
                total: Math.max(1, stats.totalUsers || total),
                pct: Math.round((stats.activeUsers / total) * 100),
                barColor: 'bg-primary',
            },
        ];
    }, [stats]);

    return (
        <div className="w-full min-h-[calc(100svh-6.5rem)] flex flex-col gap-5 overflow-x-hidden">
            {/* Compact Studio Action Bar */}
            <div className="surface-panel px-5 py-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                        {t('pages.analytics.title')}
                    </h1>
                    {lastUpdated && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs text-muted-foreground tabular-nums">
                            <Calendar className="h-3 w-3" />
                            {lastUpdated.toLocaleTimeString()}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={fetchAnalytics} disabled={loading}>
                        <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        {t('common.refresh')}
                    </Button>
                    <ProgressButton
                        size="sm"
                        onClick={exportSnapshotCsv}
                        loading={exporting}
                        loadingLabel={t('common.exporting')}
                        disabled={!stats}
                    >
                        <Download className="w-4 h-4" />
                        {t('common.exportCsv')}
                    </ProgressButton>
                </div>
            </div>

            <SkeletonHandoff
                loading={loading}
                skeleton={<SkeletonCardGrid count={6} />}
            >
            {error ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>
            ) : stats ? (
                <>
                    {/* Top Row: 3 Hero KPI Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
                        {/* Card 1: Templates in Scope */}
                        <div className="surface-panel p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm">
                                        <Layers className="w-5 h-5" />
                                    </div>
                                    <span className="text-sm font-semibold text-foreground truncate">Templates in Scope</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigate('/templates')}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                                    title="View templates"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="flex items-baseline gap-2.5">
                                <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
                                    {stats.totalTemplates}
                                </span>
                                <span className="text-xs font-semibold text-emerald-600 tabular-nums">
                                    {stats.totalGroups} groups
                                </span>
                            </div>

                            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                                <span>Dynamic of changes</span>
                                <span className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 font-medium text-foreground">
                                    All Groups
                                </span>
                            </div>
                        </div>

                        {/* Card 2: Records Processed */}
                        <div className="surface-panel p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                                        <FileText className="w-5 h-5" />
                                    </div>
                                    <span className="text-sm font-semibold text-foreground truncate">Records Processed</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigate('/registered')}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                                    title="View records"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="flex items-baseline gap-2.5">
                                <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
                                    {stats.totalRegistrations}
                                </span>
                                <span className="text-xs font-semibold text-emerald-600 tabular-nums">
                                    ↑ {activeTemplatesRate}% active
                                </span>
                            </div>

                            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                                <span>Dynamic of changes</span>
                                <span className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 font-medium text-foreground">
                                    Live
                                </span>
                            </div>
                        </div>

                        {/* Card 3: Total Personnel */}
                        <div className="surface-panel p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pink-500 text-white shadow-sm">
                                        <Users className="w-5 h-5" />
                                    </div>
                                    <span className="text-sm font-semibold text-foreground truncate">Total Personnel</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigate('/admin/users')}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                                    title="Manage users"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>

                            <div className="flex items-baseline gap-2.5">
                                <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
                                    {stats.totalUsers}
                                </span>
                                <span className="text-xs font-semibold text-primary tabular-nums">
                                    {stats.activeUsers} active
                                </span>
                            </div>

                            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
                                <span className="tabular-nums">{stats.totalCustomFields} custom fields</span>
                                <div className="flex items-center -space-x-1.5">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground ring-2 ring-card">SU</span>
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-white ring-2 ring-card">AD</span>
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white ring-2 ring-card">US</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Bottom Row: 3 Visual Analytics Cards */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
                        {/* Card 1: System Coverage / Fidelity with Striped Pillars */}
                        <div className="surface-panel p-5 flex flex-col justify-between gap-5">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-sm font-semibold text-foreground">System Coverage</p>
                                    <p className="mt-2 text-3xl font-bold tracking-tight text-foreground tabular-nums">
                                        {activeRate}%
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        Users, active templates &amp; fields
                                    </p>
                                </div>

                                <div className="space-y-2 text-xs">
                                    <div className="flex items-center gap-2">
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 text-white text-[10px] font-bold">U</span>
                                        <div>
                                            <p className="text-[10px] text-muted-foreground leading-none">Active Users</p>
                                            <p className="font-bold text-foreground tabular-nums">{activeRate}%</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold">T</span>
                                        <div>
                                            <p className="text-[10px] text-muted-foreground leading-none">Active Forms</p>
                                            <p className="font-bold text-foreground tabular-nums">{activeTemplatesRate}%</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white text-[10px] font-bold">F</span>
                                        <div>
                                            <p className="text-[10px] text-muted-foreground leading-none">Custom Fields</p>
                                            <p className="font-bold text-foreground tabular-nums">{customFieldShare}%</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* 3 Vertical Diagonal-Striped Pillars */}
                            <div className="grid grid-cols-3 gap-2.5 items-end h-44 pt-2">
                                {pillarItems.map((pillar) => (
                                    <div
                                        key={pillar.label}
                                        className={`relative rounded-2xl ${pillar.bg} p-2.5 flex flex-col justify-between transition-all duration-300`}
                                        style={{
                                            height: `${pillar.heightPct}%`,
                                            backgroundImage: pillar.stripe,
                                        }}
                                    >
                                        <span className="inline-flex self-start rounded-lg bg-white/25 backdrop-blur-sm px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                                            {pillar.value}
                                        </span>
                                        <span className="text-[10px] font-semibold text-white/90 truncate">
                                            {pillar.label}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Card 2: System Mix Donut + Striped Progress Bars */}
                        <div className="surface-panel p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between">
                                <p className="text-sm font-semibold text-foreground">Platform Mix</p>
                                <div className="inline-flex items-center rounded-full border border-border bg-muted/40 p-0.5 text-xs font-semibold">
                                    <button
                                        type="button"
                                        onClick={() => setMixMode('count')}
                                        className={`rounded-full px-2.5 py-0.5 transition-colors ${
                                            mixMode === 'count' ? 'bg-foreground text-background' : 'text-muted-foreground'
                                        }`}
                                    >
                                        Σ
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setMixMode('percent')}
                                        className={`rounded-full px-2.5 py-0.5 transition-colors ${
                                            mixMode === 'percent' ? 'bg-foreground text-background' : 'text-muted-foreground'
                                        }`}
                                    >
                                        %
                                    </button>
                                </div>
                            </div>

                            <div className="relative h-40 w-full flex items-center justify-center">
                                <ResponsiveContainer width="100%" height={160}>
                                    <PieChart>
                                        <Pie
                                            data={[
                                                { name: 'Active Templates', value: Math.max(1, stats.activeTemplates) },
                                                { name: 'Custom Fields', value: Math.max(1, stats.totalCustomFields) },
                                                { name: 'Active Users', value: Math.max(1, stats.activeUsers) },
                                            ]}
                                            innerRadius={52}
                                            outerRadius={68}
                                            paddingAngle={3}
                                            dataKey="value"
                                        >
                                            <Cell fill="#10b981" />
                                            <Cell fill="#ec4899" />
                                            <Cell fill="hsl(221, 83%, 53%)" />
                                        </Pie>
                                        <Tooltip />
                                    </PieChart>
                                </ResponsiveContainer>
                                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                                    <span className="text-2xl font-bold text-foreground tabular-nums">
                                        {stats.totalRegistrations}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground">records</span>
                                </div>
                            </div>

                            <div className="space-y-3">
                                {mixRows.map((row) => (
                                    <div key={row.label} className="space-y-1">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground font-medium">{row.label}</span>
                                            <span className="font-semibold text-foreground tabular-nums">
                                                {mixMode === 'count' ? `${row.value}/${row.total}` : `${row.pct}%`}
                                            </span>
                                        </div>
                                        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${row.barColor}`}
                                                style={{
                                                    width: `${Math.min(100, Math.max(6, row.pct))}%`,
                                                    backgroundImage:
                                                        'repeating-linear-gradient(-45deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 2px, transparent 2px, transparent 6px)',
                                                }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Card 3: Throughput Trend */}
                        <div className="surface-panel p-5 flex flex-col justify-between gap-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <TrendingUp className="w-4 h-4 text-primary" />
                                    <p className="text-sm font-semibold text-foreground">Throughput Trend</p>
                                </div>
                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                    <Calendar className="w-3 h-3" />
                                    Recent
                                </span>
                            </div>

                            <div className="rounded-2xl border border-border/80 bg-muted/15 p-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground text-background px-2.5 py-0.5 tabular-nums">
                                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                        {stats.totalRegistrations} Records
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card text-foreground px-2.5 py-0.5 tabular-nums">
                                        <span className="h-1.5 w-1.5 rounded-full bg-pink-500" />
                                        {stats.activeTemplates} Active Forms
                                    </span>
                                </div>

                                <div className="h-36 w-full">
                                    <ResponsiveContainer width="100%" height={144}>
                                        <LineChart data={trendData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                                            <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                                            <Tooltip />
                                            <Line
                                                type="monotone"
                                                dataKey="records"
                                                stroke="hsl(221, 83%, 53%)"
                                                strokeWidth={2.5}
                                                dot={{ r: 3 }}
                                            />
                                            <Line
                                                type="monotone"
                                                dataKey="active"
                                                stroke="#ec4899"
                                                strokeWidth={2}
                                                dot={{ r: 2.5 }}
                                            />
                                        </LineChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <div>
                                    <p className="text-[11px] text-muted-foreground">Total Processed</p>
                                    <p className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                                        {stats.totalRegistrations}{' '}
                                        <span className="text-xs font-semibold text-emerald-600">↑ {activeRate}%</span>
                                    </p>
                                </div>
                                <div>
                                    <p className="text-[11px] text-muted-foreground">Active Templates</p>
                                    <p className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                                        {stats.activeTemplates}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </>
            ) : (
                <div className="surface-panel text-center py-12 text-muted-foreground">No analytics data available</div>
            )}
            </SkeletonHandoff>
        </div>
    );
};

export default Analytics;
