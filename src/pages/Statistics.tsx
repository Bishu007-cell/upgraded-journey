import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChart3, Users, TrendingUp, X, Calendar, Activity, Layout, Download, ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DatePicker } from '@/components/DatePicker';
import { format, parseISO } from 'date-fns';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, Label } from 'recharts';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { useAuth } from '@/contexts/AuthContext';
import ModernSelect from '@/components/ModernSelect';
import { API_BASE_URL } from '@/services/api';
import { Button } from '@/components/ui/button';
import {
    LiquidHeart,
    MagneticButton,
    ProgressButton,
    SkeletonCardGrid,
    SkeletonHandoff,
    TapPillGlide,
    VelocityTilt,
} from '@/components/motion';

// Color systems
const COLORS = [
    '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#ef4444',
    '#6366f1', '#14b8a6', '#f97316', '#06b6d4', '#84cc16', '#d946ef'
];

const GENDER_COLORS: Record<string, string> = {
    'male': '#3b82f6',
    'female': '#ec4899',
};

const EDUCATION_COLORS: Record<string, string> = {
    'degree': '#8b5cf6',
    'phd': '#f59e0b',
    'diploma': '#10b981',
    'masters': '#6366f1',
    'certificate': '#14b8a6',
    'high school': '#f97316',
};

interface Template {
    id: number;
    template_name: string;
    is_active?: boolean;
    group_id?: number | null;
    group_name?: string | null;
    department_id?: number | null;
    zone_id?: number | null;
    woreda_id?: number | null;
    created_by?: number | null;
}

interface TemplateGroup {
    id: number;
    group_name: string;
    zone_id?: number | null;
    woreda_id?: number | null;
    department_id?: number | null;
    created_by?: number | null;
}

interface UserOption {
    id: number;
    name?: string;
    email?: string;
    role?: string;
    zone_id?: number | null;
    woreda_id?: number | null;
    department_id?: number | null;
}

interface DepartmentOption {
    id: number;
    name: string;
    zone_id?: number;
}

interface WoredaOption {
    id: number;
    name: string;
    zone_id?: number;
}

interface ChartPoint {
    name: string;
    value: number;
    total?: number;
    avg?: number;
    totalLabel?: string;
    suffix?: string;
}

interface ProgressPoint {
    name: string;
    count: number;
    suffix?: string;
}

interface UserActivityItem {
    id: number;
    user_name?: string;
    user_email?: string;
    action: string;
    resource_type?: string | null;
    resource_name?: string | null;
    created_at: string;
}

interface DynamicChart {
    id: string;
    templateId?: number;
    templateName?: string;
    title: string;
    type: 'pie' | 'bar' | 'progress';
    data: ChartPoint[] | ProgressPoint[];
    average?: number;
    total?: number;
    showTotalUnderBar?: boolean;
    valueSuffix?: string;
}

interface StatisticsData {
    total: number;
    averages: {
        age: number;
        yearsOfService: number;
    };
    summaryCards?: Array<{
        id: string;
        title: string;
        value: string | number;
        type?: string;
        field?: string;
    }>;
    timeline: Array<{
        date: string;
        count: number;
    }>;
    dynamicCharts: DynamicChart[];
    genderDistribution?: ChartPoint[];
    educationLevels?: ChartPoint[];
    ageDistribution?: Array<{ range: string; count: number }>;
    yearsDistribution?: Array<{ range: string; count: number }>;
    topInstitutions?: Array<{ name: string; count?: number; value?: number }>;
}

type QuickFilter = 'last30' | 'thisMonth' | 'thisYear' | 'allTime';

interface StatCardProps {
    icon: ComponentType<{ className?: string }>;
    title: string;
    value: string | number;
    contributionPercent?: number | null;
}

type ChartContribution = Record<string, number>;
type AllWoredaChartContribution = Record<string, Array<{
    woredaId: number;
    woredaName: string;
    percent: number;
    childTotals: Array<{ childName: string; total: number }>;
}>>;
type AllWoredaChartSeries = Record<string, Array<{
    woredaId: number;
    woredaName: string;
    value: number;
}>>;

const parseApiErrorResponse = async (response: Response, fallbackMessage: string) => {
    try {
        const data = await response.json();
        return data || { error: { message: fallbackMessage } };
    } catch (_error) {
        return { error: { message: fallbackMessage } };
    }
};

const getChartScopedKey = (chart: DynamicChart) => {
    const templatePart = Number(chart.templateId || 0);
    const titlePart = String(chart.templateName || chart.title || '').trim().toLowerCase();
    return `${templatePart}::${chart.id}::${titlePart}`;
};

const isStandaloneNumericAggregateChart = (chart: DynamicChart) => {
    if (String(chart.id || '').startsWith('group_')) return false;
    if (!['bar', 'pie', 'progress'].includes(chart.type)) return false;
    if (!Array.isArray(chart.data)) return false;
    if ((chart.data as Array<any>).some((item) => item && typeof item === 'object' && 'totalLabel' in item)) return false;

    if (typeof chart.total === 'number' || typeof chart.average === 'number') return true;

    const names = (chart.data as Array<any>)
        .map((item) => String(item?.name || '').trim().toLowerCase())
        .filter(Boolean);
    if (names.length === 0 || names.length > 2) return false;

    const allowed = new Set(['average', 'total', String(chart.title || '').trim().toLowerCase()]);
    return names.every((n) => allowed.has(n));
};

const SUMMARY_CARD_STYLES: Array<{
    icon: ComponentType<{ className?: string }>;
}> = [
        { icon: Users },
        { icon: Activity },
        { icon: TrendingUp },
        { icon: Calendar },
    ];

const Statistics = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [activeQuickFilter, setActiveQuickFilter] = useState<QuickFilter>('allTime');
    const CACHE_TTL_MS = 60_000;
    const [stats, setStats] = useState<StatisticsData | null>(null);
    const [recentActivity, setRecentActivity] = useState<UserActivityItem[]>([]);
    const [activityLoading, setActivityLoading] = useState(false);
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [templates, setTemplates] = useState<Template[]>([]);
    const [groups, setGroups] = useState<TemplateGroup[]>([]);
    const [selectedGroup, setSelectedGroup] = useState('');
    const [selectedTemplate, setSelectedTemplate] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [users, setUsers] = useState<UserOption[]>([]);
    const [selectedUser, setSelectedUser] = useState('');
    const [woredas, setWoredas] = useState<WoredaOption[]>([]);
    const [selectedWoreda, setSelectedWoreda] = useState('');
    const [chartsPage, setChartsPage] = useState(1);
    const [rateLimitedUntil, setRateLimitedUntil] = useState<number | null>(null);
    const [woredaContributionByCard, setWoredaContributionByCard] = useState<Record<string, number>>({});
    const [woredaContributionByChart, setWoredaContributionByChart] = useState<ChartContribution>({});
    const [allWoredaChartContributions, setAllWoredaChartContributions] = useState<AllWoredaChartContribution>({});
    const [allWoredaChartSeries, setAllWoredaChartSeries] = useState<AllWoredaChartSeries>({});
    const [expandedContributionCharts, setExpandedContributionCharts] = useState<Record<string, boolean>>({});
    const [forceExpandContributionForExport, setForceExpandContributionForExport] = useState(false);
    const [exportingChartsPdf, setExportingChartsPdf] = useState(false);
    const hasLoadedStatsRef = useRef(false);
    const lastRateLimitToastRef = useRef(0);
    const chartsExportRef = useRef<HTMLDivElement | null>(null);
    const templatesCacheRef = useRef<Map<string, { timestamp: number; data: Template[] }>>(new Map());
    const groupsCacheRef = useRef<Map<string, { timestamp: number; data: TemplateGroup[] }>>(new Map());
    const woredaDerivedCacheRef = useRef<Map<string, {
        timestamp: number;
        contributions: AllWoredaChartContribution;
        series: AllWoredaChartSeries;
    }>>(new Map());
    const templatesAbortRef = useRef<AbortController | null>(null);
    const groupsAbortRef = useRef<AbortController | null>(null);
    const { user, token } = useAuth();
    const { handleError } = useApiErrorHandler();

    const isSuperAdmin = user?.role === 'superadmin';
    const isWoredaAdmin = user?.role === 'woreda_admin';
    const canSeeWoredaContribution = ['admin', 'zone_admin', 'superadmin'].includes(user?.role || '');
    const canFilterByWoreda = ['zone_admin', 'admin', 'superadmin'].includes(user?.role || '');
    const currentZoneId = Number((user as any)?.zone_id ?? (user as any)?.zoneId ?? 0);
    const currentWoredaId = Number((user as any)?.woreda_id ?? (user as any)?.woredaId ?? 0);
    const cooldownMs = 30000;
    const selectedUserEntity = useMemo(
        () => users.find((u) => String(u.id) === selectedUser) || null,
        [users, selectedUser]
    );
    const currentUserDepartmentId = Number(user?.department_id || 0);
    const effectiveDepartmentId = useMemo(() => {
        if (isSuperAdmin && selectedUserEntity) {
            return Number(selectedUserEntity.department_id || 0);
        }
        return currentUserDepartmentId;
    }, [isSuperAdmin, selectedUserEntity, currentUserDepartmentId]);

    const effectiveZoneId = useMemo(() => {
        if (isSuperAdmin && selectedUserEntity) {
            return Number(selectedUserEntity.zone_id || 0);
        }
        return currentZoneId;
    }, [isSuperAdmin, selectedUserEntity, currentZoneId]);

    const woredasInDepartmentCount = useMemo(() => {
        if (!Array.isArray(woredas) || woredas.length === 0) return 0;
        if (effectiveZoneId > 0) return woredas.filter((w) => Number(w.zone_id || 0) === effectiveZoneId).length;
        return woredas.length;
    }, [woredas, effectiveZoneId]);

    const triggerRateLimitCooldown = useCallback((apiError: unknown, title = 'Too many requests') => {
        setRateLimitedUntil(Date.now() + cooldownMs);
        const now = Date.now();
        if (now - lastRateLimitToastRef.current > cooldownMs) {
            lastRateLimitToastRef.current = now;
            handleError(
                apiError || { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests' } },
                title
            );
        }
    }, [handleError]);

    const toNumericValue = useCallback((value: string | number | undefined): number => {
        if (typeof value === 'number') {
            return Number.isFinite(value) ? value : 0;
        }
        if (!value) return 0;
        const parsed = Number(String(value).replace(/[^0-9.-]/g, ''));
        return Number.isFinite(parsed) ? parsed : 0;
    }, [t]);

    const formatWithSuffix = useCallback((value: string | number, suffix?: string) => {
        const cleanSuffix = String(suffix || '').trim();
        return cleanSuffix ? `${value} ${cleanSuffix}` : String(value);
    }, []);

    const localizeSummaryCardTitle = useCallback((id: string, fallbackTitle?: string) => {
        const normalized = String(id || '').toLowerCase();
        const map: Record<string, string> = {
            total_registrations: 'pages.statistics.summary.totalRegistrations',
            total_records: 'pages.statistics.summary.totalRecords',
            avg_age: 'pages.statistics.summary.averageAge',
            avg_year_of_service: 'pages.statistics.summary.averageYearsOfService',
            records_active: 'pages.statistics.summary.recordsActive',
            woredas_in_department: 'pages.statistics.summary.woredasDepartment',
        };
        const key = map[normalized];
        return key ? t(key) : (fallbackTitle || id);
    }, [t]);

    const getSummaryCards = useCallback((source: StatisticsData) => {
        return (source.summaryCards && source.summaryCards.length > 0
            ? source.summaryCards.map((c) => ({ ...c, title: localizeSummaryCardTitle(c.id, c.title) }))
            : [
                { id: 'total_registrations', title: localizeSummaryCardTitle('total_registrations'), value: source.total },
                ...(source.averages.age > 0 ? [{ id: 'avg_age', title: localizeSummaryCardTitle('avg_age'), value: source.averages.age }] : []),
                ...(source.averages.yearsOfService > 0
                    ? [{ id: 'avg_year_of_service', title: localizeSummaryCardTitle('avg_year_of_service'), value: source.averages.yearsOfService }]
                    : []),
                { id: 'records_active', title: localizeSummaryCardTitle('records_active'), value: source.timeline.reduce((acc, curr) => acc + curr.count, 0) },
            ]);
    }, [localizeSummaryCardTitle]);

    const calculateWoredaContributionByCard = useCallback((woredaStats: StatisticsData, overallStats: StatisticsData) => {
        const woredaCards = getSummaryCards(woredaStats);
        const overallCards = getSummaryCards(overallStats);
        const overallById = new Map(overallCards.map((card) => [card.id, toNumericValue(card.value)]));

        const contributions: Record<string, number> = {};
        woredaCards.forEach((card) => {
            const numerator = toNumericValue(card.value);
            const denominator = overallById.get(card.id) || 0;
            const percent = denominator > 0 ? (numerator / denominator) * 100 : 0;
            contributions[card.id] = Math.max(0, Number(percent.toFixed(2)));
        });

        return contributions;
    }, [getSummaryCards, toNumericValue]);

    const getDynamicCharts = useCallback((source: StatisticsData): DynamicChart[] => {
        return source.dynamicCharts || [];
    }, []);

    const getChartTotal = useCallback((chart: DynamicChart) => {
        if (chart.type === 'progress') {
            return (chart.data as ProgressPoint[]).reduce((acc, item) => acc + (Number(item.count) || 0), 0);
        }
        return (chart.data as ChartPoint[]).reduce((acc, item) => acc + (Number(item.value) || 0), 0);
    }, []);

    const calculateWoredaContributionByChart = useCallback((woredaStats: StatisticsData, overallStats: StatisticsData) => {
        const woredaCharts = getDynamicCharts(woredaStats);
        const overallCharts = getDynamicCharts(overallStats);
        const overallById = new Map(overallCharts.map((chart) => [getChartScopedKey(chart), getChartTotal(chart)]));
        const contributions: ChartContribution = {};

        woredaCharts.forEach((chart) => {
            const scopedKey = getChartScopedKey(chart);
            const numerator = getChartTotal(chart);
            const denominator = overallById.get(scopedKey) || 0;
            const percent = denominator > 0 ? (numerator / denominator) * 100 : 0;
            contributions[scopedKey] = Math.max(0, Number(percent.toFixed(2)));
        });

        return contributions;
    }, [getDynamicCharts, getChartTotal]);

    const fetchUsers = useCallback(async () => {
        try {
            if (!token) return;
            if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;
            const response = await fetch(`${API_BASE_URL}/admin/users`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (!response.ok) {
                const apiError = await parseApiErrorResponse(response, 'Failed to fetch users');
                if (response.status === 429) {
                    triggerRateLimitCooldown(apiError);
                    return;
                }
                handleError(apiError, 'Failed to fetch users');
                return;
            }
            const data = await response.json();
            if (data.success) {
                setUsers(data.data);
            }
        } catch (error) {
            handleError(error, 'Failed to fetch users');
        }
    }, [token, handleError, rateLimitedUntil, triggerRateLimitCooldown]);

    const fetchOrgUnits = useCallback(async () => {
        try {
            if (!token) return;
            if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;
            const response = await fetch(`${API_BASE_URL}/organization/units`, {
                headers: { 'Authorization': `Bearer ${token}` },
            });
            if (!response.ok) {
                const apiError = await parseApiErrorResponse(response, 'Failed to fetch organization units');
                if (response.status === 429) {
                    triggerRateLimitCooldown(apiError);
                    return;
                }
                handleError(apiError, 'Failed to fetch organization units');
                return;
            }
            const data = await response.json();
            if (data.success) {
                setWoredas(data.data.woredas || []);
            }
        } catch (error) {
            handleError(error, 'Failed to fetch organization units');
        }
    }, [token, handleError, rateLimitedUntil, triggerRateLimitCooldown]);

    const fetchTemplates = useCallback(async () => {
        try {
            if (!token) return;
            if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;

            const params = new URLSearchParams();
            if (selectedGroup) {
                params.append('groupId', selectedGroup);
            }
            if (effectiveDepartmentId > 0) {
                params.append('departmentId', String(effectiveDepartmentId));
            }
            if (isSuperAdmin && selectedUser) {
                params.append('createdBy', selectedUser);
            }
            const cacheKey = `templates:${params.toString()}`;
            const cached = templatesCacheRef.current.get(cacheKey);
            const now = Date.now();
            if (cached && now - cached.timestamp < CACHE_TTL_MS) {
                setTemplates(cached.data);
                return;
            }

            templatesAbortRef.current?.abort();
            const controller = new AbortController();
            templatesAbortRef.current = controller;
            const query = params.toString() ? `?${params.toString()}` : '';
            const response = await fetch(`${API_BASE_URL}/form-templates${query}`, {
                headers: { 'Authorization': `Bearer ${token}` },
                signal: controller.signal,
            });
            if (!response.ok) {
                const apiError = await parseApiErrorResponse(response, 'Failed to fetch templates');
                if (response.status === 429) {
                    triggerRateLimitCooldown(apiError);
                    return;
                }
                handleError(apiError, 'Failed to fetch templates');
                return;
            }

            const data = await response.json();
            if (data.success) {
                setTemplates(data.data);
                templatesCacheRef.current.set(cacheKey, { timestamp: now, data: data.data || [] });
            }
        } catch (error: unknown) {
            if (error instanceof DOMException && error.name === 'AbortError') return;
            handleError(error, 'Failed to fetch templates');
        }
    }, [token, handleError, rateLimitedUntil, triggerRateLimitCooldown, selectedGroup, isSuperAdmin, selectedUser, effectiveDepartmentId]);

    const fetchTemplateGroups = useCallback(async () => {
        try {
            if (!token) return;
            if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;

            const params = new URLSearchParams();
            if (effectiveDepartmentId > 0) {
                params.append('departmentId', String(effectiveDepartmentId));
            }
            if (isSuperAdmin && selectedUser) {
                params.append('createdBy', selectedUser);
            }
            const cacheKey = `groups:${params.toString()}`;
            const cached = groupsCacheRef.current.get(cacheKey);
            const now = Date.now();
            if (cached && now - cached.timestamp < CACHE_TTL_MS) {
                setGroups(cached.data);
                return;
            }

            groupsAbortRef.current?.abort();
            const controller = new AbortController();
            groupsAbortRef.current = controller;
            const query = params.toString() ? `?${params.toString()}` : '';
            const response = await fetch(`${API_BASE_URL}/form-templates/groups${query}`, {
                headers: { 'Authorization': `Bearer ${token}` },
                signal: controller.signal,
            });
            if (!response.ok) {
                const apiError = await parseApiErrorResponse(response, 'Failed to fetch template groups');
                if (response.status === 429) {
                    triggerRateLimitCooldown(apiError);
                    return;
                }
                handleError(apiError, 'Failed to fetch template groups');
                return;
            }

            const data = await response.json();
            if (data.success) {
                setGroups(data.data || []);
                groupsCacheRef.current.set(cacheKey, { timestamp: now, data: data.data || [] });
            }
        } catch (error: unknown) {
            if (error instanceof DOMException && error.name === 'AbortError') return;
            handleError(error, 'Failed to fetch template groups');
        }
    }, [token, rateLimitedUntil, isSuperAdmin, selectedUser, triggerRateLimitCooldown, handleError, effectiveDepartmentId]);

    const fetchStatistics = useCallback(async (signal: AbortSignal) => {
        try {
            if (rateLimitedUntil && Date.now() < rateLimitedUntil) {
                setLoading(false);
                return;
            }
            setIsRefreshing(true);
            setLoading(!hasLoadedStatsRef.current);
            if (!token) return;

            const queryParams = new URLSearchParams();
            if (selectedTemplate) queryParams.append('templateId', selectedTemplate);
            if (!selectedTemplate && selectedGroup) queryParams.append('groupId', selectedGroup);
            if (!selectedTemplate && selectedUser) queryParams.append('createdBy', selectedUser);
            if (effectiveDepartmentId > 0) queryParams.append('departmentId', String(effectiveDepartmentId));
            if (selectedWoreda) queryParams.append('woredaId', selectedWoreda);
            if (startDate) queryParams.append('startDate', startDate);
            if (endDate) queryParams.append('endDate', endDate);

            const params = queryParams.toString() ? `?${queryParams.toString()}` : '';
            const response = await fetch(`${API_BASE_URL}/registrations/statistics${params}`, {
                headers: { 'Authorization': `Bearer ${token}` },
                signal,
            });
            if (!response.ok) {
                const parsedError = await parseApiErrorResponse(response, 'Failed to fetch statistics');

                if (response.status === 429) {
                    triggerRateLimitCooldown(parsedError);
                    setLoading(false);
                    return;
                }

                handleError(parsedError, 'Failed to fetch statistics');
                return;
            }

            const data = await response.json();
            if (data.success) {
                hasLoadedStatsRef.current = true;
                setRateLimitedUntil(null);
                let nextWoredaContributionByCard: Record<string, number> = {};
                let nextWoredaContributionByChart: ChartContribution = {};
                let nextAllWoredaChartContributions: AllWoredaChartContribution = {};
                let nextAllWoredaChartSeries: AllWoredaChartSeries = {};

                if (canSeeWoredaContribution && selectedWoreda) {
                    const baseParams = new URLSearchParams();
                    if (selectedTemplate) baseParams.append('templateId', selectedTemplate);
                    if (!selectedTemplate && selectedGroup) baseParams.append('groupId', selectedGroup);
                    if (!selectedTemplate && selectedUser) baseParams.append('createdBy', selectedUser);
                    if (effectiveDepartmentId > 0) baseParams.append('departmentId', String(effectiveDepartmentId));
                    if (startDate) baseParams.append('startDate', startDate);
                    if (endDate) baseParams.append('endDate', endDate);

                    const baseQuery = baseParams.toString() ? `?${baseParams.toString()}` : '';
                    const baseResponse = await fetch(`${API_BASE_URL}/registrations/statistics${baseQuery}`, {
                        headers: { 'Authorization': `Bearer ${token}` },
                        signal,
                    });

                    if (baseResponse.ok) {
                        const baseData = await baseResponse.json();
                        if (baseData.success) {
                            nextWoredaContributionByCard = calculateWoredaContributionByCard(data.data, baseData.data);
                            nextWoredaContributionByChart = calculateWoredaContributionByChart(data.data, baseData.data);
                        }
                    }
                } else if (canSeeWoredaContribution && !selectedWoreda && woredas.length > 0) {
                    const baseParams = new URLSearchParams();
                    if (selectedTemplate) baseParams.append('templateId', selectedTemplate);
                    if (!selectedTemplate && selectedGroup) baseParams.append('groupId', selectedGroup);
                    if (!selectedTemplate && selectedUser) baseParams.append('createdBy', selectedUser);
                    if (effectiveDepartmentId > 0) baseParams.append('departmentId', String(effectiveDepartmentId));
                    if (startDate) baseParams.append('startDate', startDate);
                    if (endDate) baseParams.append('endDate', endDate);
                    const woredasInScope = (() => {
                        if (!isSuperAdmin || !selectedUserEntity) return woredas;
                        const woredaId = Number(selectedUserEntity.woreda_id || 0);
                        const zoneId = Number(selectedUserEntity.zone_id || 0);
                        if (woredaId > 0) return woredas.filter((w) => Number(w.id) === woredaId);
                        if (zoneId > 0) return woredas.filter((w) => Number(w.zone_id) === zoneId);
                        return woredas;
                    })();
                    const derivedCacheKey = `derived:${baseParams.toString()}:woredas:${woredasInScope.map((w) => w.id).join(',')}`;
                    const cachedDerived = woredaDerivedCacheRef.current.get(derivedCacheKey);
                    const now = Date.now();
                    if (cachedDerived && now - cachedDerived.timestamp < CACHE_TTL_MS) {
                        nextAllWoredaChartContributions = cachedDerived.contributions;
                        nextAllWoredaChartSeries = cachedDerived.series;
                    }

                    // Refresh all-woreda aggregates in background via single backend aggregate endpoint.
                    void (async () => {
                        try {
                            const contributionParams = new URLSearchParams(baseParams);
                            contributionParams.append('woredaIds', woredasInScope.map((w) => String(w.id)).join(','));
                            const contributionQuery = contributionParams.toString() ? `?${contributionParams.toString()}` : '';
                            const contributionResponse = await fetch(`${API_BASE_URL}/registrations/statistics/woreda-contributions${contributionQuery}`, {
                                headers: { 'Authorization': `Bearer ${token}` },
                                signal,
                            });
                            if (!contributionResponse.ok) return;
                            const contributionData = await contributionResponse.json();
                            if (!contributionData?.success) return;
                            const refreshedContrib: AllWoredaChartContribution = contributionData.data?.allWoredaChartContributions || {};
                            const refreshedSeries: AllWoredaChartSeries = contributionData.data?.allWoredaChartSeries || {};
                            woredaDerivedCacheRef.current.set(derivedCacheKey, {
                                timestamp: Date.now(),
                                contributions: refreshedContrib,
                                series: refreshedSeries,
                            });
                            if (!signal.aborted) {
                                setAllWoredaChartContributions(refreshedContrib);
                                setAllWoredaChartSeries(refreshedSeries);
                            }
                        } catch (_error) {
                            // keep existing/cached values if background refresh fails
                        }
                    })();
                }

                // Commit all UI data together so charts + contributions appear at once.
                setStats(data.data);
                setWoredaContributionByCard(nextWoredaContributionByCard);
                setWoredaContributionByChart(nextWoredaContributionByChart);
                setAllWoredaChartContributions(nextAllWoredaChartContributions);
                setAllWoredaChartSeries(nextAllWoredaChartSeries);
            }
        } catch (error: unknown) {
            if (error instanceof DOMException && error.name === 'AbortError') return;
            handleError(error, 'Failed to load statistics');
        } finally {
            if (!signal.aborted) {
                setLoading(false);
                setIsRefreshing(false);
            }
        }
    }, [
        token,
        selectedGroup,
        selectedTemplate,
        selectedUser,
        effectiveDepartmentId,
        selectedWoreda,
        startDate,
        endDate,
        handleError,
        rateLimitedUntil,
        canSeeWoredaContribution,
        woredas,
        calculateWoredaContributionByCard,
        calculateWoredaContributionByChart,
        triggerRateLimitCooldown,
    ]);

    const canViewActivity = ['superadmin', 'admin', 'zone_admin', 'woreda_admin'].includes(user?.role || '');

    useEffect(() => {
        if (!canViewActivity) return;
        let cancelled = false;
        const loadActivity = async () => {
            setActivityLoading(true);
            try {
                const authToken = localStorage.getItem('auth_token');
                const res = await fetch(`${API_BASE_URL}/activity?page=1&limit=6`, {
                    headers: { 'Authorization': `Bearer ${authToken}` },
                });
                if (!res.ok) return;
                const data = await res.json();
                if (!cancelled && data.success && Array.isArray(data.data)) {
                    setRecentActivity(data.data);
                }
            } catch {
                // Keep empty state gracefully
            } finally {
                if (!cancelled) setActivityLoading(false);
            }
        };
        loadActivity();
        return () => { cancelled = true; };
    }, [canViewActivity]);

    useEffect(() => {
        if (!token) return;
        if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;
        if (isSuperAdmin) {
            fetchUsers();
        }
        if (canFilterByWoreda) {
            fetchOrgUnits();
        }
    }, [token, isSuperAdmin, canFilterByWoreda, fetchUsers, fetchOrgUnits, rateLimitedUntil]);

    useEffect(() => {
        if (!token) return;
        if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;
        const timeoutId = window.setTimeout(() => {
            fetchTemplateGroups();
        }, 180);
        return () => window.clearTimeout(timeoutId);
    }, [token, selectedUser, fetchTemplateGroups, rateLimitedUntil]);

    useEffect(() => {
        if (!token) return;
        if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;
        const timeoutId = window.setTimeout(() => {
            fetchTemplates();
        }, 180);
        return () => window.clearTimeout(timeoutId);
    }, [token, fetchTemplates, rateLimitedUntil]);

    useEffect(() => {
        if (!token) return;
        if (rateLimitedUntil && Date.now() < rateLimitedUntil) return;

        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => {
            fetchStatistics(controller.signal);
        }, 250);

        return () => {
            window.clearTimeout(timeoutId);
            controller.abort();
        };
    }, [token, selectedGroup, selectedTemplate, selectedUser, selectedWoreda, startDate, endDate, fetchStatistics, rateLimitedUntil]);

    useEffect(() => {
        if (!rateLimitedUntil) return;
        const remaining = rateLimitedUntil - Date.now();
        if (remaining <= 0) return;

        const retryTimer = window.setTimeout(() => {
            setRateLimitedUntil(null);
        }, remaining);

        return () => window.clearTimeout(retryTimer);
    }, [rateLimitedUntil]);

    const getSelectedTemplateName = () => {
        const template = scopedTemplates.find(t => t.id.toString() === selectedTemplate) || templates.find(t => t.id.toString() === selectedTemplate);
        return template?.template_name || '';
    };
    const getSelectedUserName = () => {
        const selected = users.find((u) => String(u.id) === selectedUser);
        return selected?.name || selected?.email || '';
    };

    const getSelectedWoredaName = () => {
        const selected = woredas.find((w) => String(w.id) === selectedWoreda);
        return selected?.name || '';
    };

    const formatTimelineDate = (value: string) => {
        try {
            return format(parseISO(value), 'MMM d');
        } catch (_error) {
            return value;
        }
    };

    const scopedWoredas = useMemo(() => {
        if (!isSuperAdmin || !selectedUserEntity) return woredas;
        const woredaId = Number(selectedUserEntity.woreda_id || 0);
        const zoneId = Number(selectedUserEntity.zone_id || 0);
        if (woredaId > 0) {
            return woredas.filter((w) => Number(w.id) === woredaId);
        }
        if (zoneId > 0) {
            return woredas.filter((w) => Number(w.zone_id) === zoneId);
        }
        return woredas;
    }, [isSuperAdmin, selectedUserEntity, woredas]);

    const scopedGroups = useMemo(() => {
        return groups.filter((group) => {
            const groupZone = Number(group.zone_id || 0);
            const groupWoreda = Number(group.woreda_id || 0);
            const groupDept = Number(group.department_id || 0);
            if (isWoredaAdmin && currentZoneId > 0 && groupZone > 0 && groupZone !== currentZoneId) {
                return false;
            }
            if (isWoredaAdmin && currentWoredaId > 0 && groupWoreda > 0 && groupWoreda !== currentWoredaId) {
                return false;
            }
            if (effectiveDepartmentId > 0 && groupDept > 0 && groupDept !== effectiveDepartmentId) {
                return false;
            }
            return true;
        });
    }, [groups, effectiveDepartmentId, isWoredaAdmin, currentZoneId, currentWoredaId]);

    const effectiveGroups = useMemo(() => {
        return [...scopedGroups].sort((a, b) => String(a.group_name || '').localeCompare(String(b.group_name || '')));
    }, [scopedGroups]);

    const scopedTemplates = useMemo(() => {
        if (!selectedGroup) return [];
        return templates.filter((template) => {
            const templateGroupId = Number(template.group_id || 0);
            const templateZoneId = Number(template.zone_id || 0);
            const templateWoredaId = Number(template.woreda_id || 0);
            const templateDept = Number(template.department_id || 0);
            if (selectedGroup && templateGroupId !== Number(selectedGroup)) {
                return false;
            }
            if (isWoredaAdmin && currentZoneId > 0 && templateZoneId > 0 && templateZoneId !== currentZoneId) {
                return false;
            }
            if (isWoredaAdmin && currentWoredaId > 0 && templateWoredaId > 0 && templateWoredaId !== currentWoredaId) {
                return false;
            }
            if (effectiveDepartmentId > 0 && templateDept > 0 && templateDept !== effectiveDepartmentId) {
                return false;
            }
            return true;
        });
    }, [templates, selectedGroup, effectiveDepartmentId, isWoredaAdmin, currentZoneId, currentWoredaId]);

    const getSelectedGroupName = () => {
        const group = effectiveGroups.find((g) => String(g.id) === selectedGroup) || groups.find((g) => String(g.id) === selectedGroup);
        return group?.group_name || '';
    };
    const chartsPerPage = 4;
    const isGroupAllTemplatesMode = !!selectedGroup && !selectedTemplate;
    const canRenderCharts = !!selectedGroup;
    const allDynamicCharts = useMemo(() => getDynamicCharts(stats || {
        total: 0,
        averages: { age: 0, yearsOfService: 0 },
        timeline: [],
        dynamicCharts: [],
    }), [stats, getDynamicCharts]);
    const groupedTemplateChartBuckets = useMemo(() => {
        if (!isGroupAllTemplatesMode) return [] as Array<{ templateId: number; templateName: string; charts: DynamicChart[] }>;
        const buckets = new Map<number, { templateId: number; templateName: string; charts: DynamicChart[] }>();
        allDynamicCharts.forEach((chart) => {
            const templateId = Number(chart.templateId || 0);
            const templateName = String(chart.templateName || '').trim();
            if (!templateId || !templateName) return;
            if (!buckets.has(templateId)) {
                buckets.set(templateId, { templateId, templateName, charts: [] });
            }
            buckets.get(templateId)!.charts.push(chart);
        });
        return Array.from(buckets.values()).sort((a, b) => a.templateName.localeCompare(b.templateName));
    }, [allDynamicCharts, isGroupAllTemplatesMode]);
    const totalChartPages = isGroupAllTemplatesMode
        ? Math.max(1, groupedTemplateChartBuckets.length)
        : Math.max(1, Math.ceil(allDynamicCharts.length / chartsPerPage));
    const activeTemplateChartBucket = useMemo(() => {
        if (!isGroupAllTemplatesMode) return null;
        return groupedTemplateChartBuckets[Math.max(0, chartsPage - 1)] || null;
    }, [groupedTemplateChartBuckets, chartsPage, isGroupAllTemplatesMode]);
    const paginatedDynamicCharts = useMemo(() => {
        if (isGroupAllTemplatesMode) {
            return (activeTemplateChartBucket?.charts || []).slice(0, chartsPerPage);
        }
        const start = (chartsPage - 1) * chartsPerPage;
        return allDynamicCharts.slice(start, start + chartsPerPage);
    }, [allDynamicCharts, chartsPage, isGroupAllTemplatesMode, activeTemplateChartBucket]);
    const chartBoardKey = useMemo(() => {
        const templatePart = isGroupAllTemplatesMode
            ? `group-template-${activeTemplateChartBucket?.templateId || 'none'}`
            : `template-${selectedTemplate || 'all'}`;
        return `${templatePart}-page-${chartsPage}-count-${paginatedDynamicCharts.length}`;
    }, [isGroupAllTemplatesMode, activeTemplateChartBucket, selectedTemplate, chartsPage, paginatedDynamicCharts.length]);

    useEffect(() => {
        if (!selectedTemplate) return;
        const existsInScope = scopedTemplates.some((t) => String(t.id) === selectedTemplate);
        if (!existsInScope) {
            setSelectedTemplate('');
        }
    }, [selectedTemplate, scopedTemplates]);

    useEffect(() => {
        if (!selectedGroup) return;
        const exists = effectiveGroups.some((g) => String(g.id) === selectedGroup);
        if (!exists) {
            setSelectedGroup('');
            setSelectedTemplate('');
        }
    }, [selectedGroup, effectiveGroups]);

    useEffect(() => {
        if (!selectedWoreda) return;
        const existsInScope = scopedWoredas.some((w) => String(w.id) === selectedWoreda);
        if (!existsInScope) {
            setSelectedWoreda('');
        }
    }, [selectedWoreda, scopedWoredas]);
    useEffect(() => {
        setChartsPage(1);
    }, [selectedGroup, selectedTemplate, selectedUser, selectedWoreda, startDate, endDate]);
    useEffect(() => {
        if (chartsPage > totalChartPages) {
            setChartsPage(totalChartPages);
        }
    }, [chartsPage, totalChartPages]);
    useEffect(() => {
        setExpandedContributionCharts({});
        setForceExpandContributionForExport(false);
    }, [chartsPage, selectedGroup, selectedTemplate]);

    const handleExportChartsPdf = async () => {
        const previousExpandedState = expandedContributionCharts;
        try {
            if (!stats) return;
            setExportingChartsPdf(true);
            setForceExpandContributionForExport(true);
            const expandedForExport: Record<string, boolean> = {};
            Object.keys(allWoredaChartContributions).forEach((chartId) => {
                expandedForExport[chartId] = true;
            });
            setExpandedContributionCharts((prev) => ({ ...prev, ...expandedForExport }));
            await new Promise((resolve) => window.setTimeout(resolve, 120));

            if (!chartsExportRef.current) {
                throw new Error('Charts are not ready for export');
            }
            const chartBlocks = Array.from(chartsExportRef.current.querySelectorAll('.statistics-chart-export-item'));
            if (chartBlocks.length === 0) {
                throw new Error('No charts available to export');
            }

            const popup = window.open('', '_blank', 'width=1300,height=900');
            if (!popup) {
                throw new Error('Please allow popups to export the chart PDF');
            }

            const filterPills = [
                selectedGroup ? `Group: ${getSelectedGroupName()}` : 'Group: All',
                selectedTemplate ? `Template: ${getSelectedTemplateName()}` : 'Template: All',
                selectedUser ? `User: ${getSelectedUserName()}` : 'User: All',
                selectedWoreda ? `Woreda: ${getSelectedWoredaName()}` : 'Woreda: All',
                startDate || endDate ? `Date: ${startDate || 'Start'} to ${endDate || 'Today'}` : 'Date: All time',
            ];

            const chartsHtml = chartBlocks.map((node) => node.outerHTML).join('');
            popup.document.write(`
                <!doctype html>
                <html>
                <head>
                  <meta charset="utf-8" />
                  <title>Statistics Charts Export</title>
                  <style>
                    @page {
                      size: Letter landscape;
                      margin: 10mm;
                    }
                    * { box-sizing: border-box; }
                    body { font-family: 'Inter', Arial, sans-serif; margin: 16px; color: #0f172a; background: #ffffff; }
                    .header {
                      border: 1px solid #cbd5e1;
                      border-top: 4px solid #2563eb;
                      border-radius: 12px;
                      background: linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%);
                      padding: 14px 18px;
                      margin-bottom: 16px;
                    }
                    .header-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
                    .title { font-size: 20px; font-weight: 800; color: #0f172a; }
                    .badge { background: #2563eb; color: #ffffff; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
                    .subtitle { font-size: 11px; color: #475569; margin-bottom: 10px; }
                    .pill-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
                    .pill { border: 1px solid #bfdbfe; border-radius: 999px; font-size: 10.5px; font-weight: 600; padding: 3px 10px; background: #ffffff; color: #1e3a8a; }
                    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
                    .statistics-chart-export-item {
                        border: 1px solid #cbd5e1 !important;
                        border-top: 3px solid #2563eb !important;
                        border-radius: 12px !important;
                        padding: 12px !important;
                        background: #ffffff !important;
                        break-inside: avoid;
                        page-break-inside: avoid;
                    }
                    .statistics-chart-export-item h3 { margin: 0 0 10px 0 !important; font-size: 14px !important; color: #0f172a !important; }
                    .statistics-chart-export-item svg { max-width: 100% !important; height: auto !important; }
                    @media print {
                      html, body { width: 100%; }
                      body { margin: 0; zoom: 0.92; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                      .header { margin-bottom: 10px; padding: 12px 14px; }
                      .title { font-size: 18px; }
                      .grid { gap: 10px; align-items: start; }
                      .statistics-chart-export-item { padding: 10px !important; border-radius: 10px !important; }
                    }
                  </style>
                </head>
                <body>
                  <div class="header">
                    <div class="header-top">
                      <div class="title">Statistics &amp; Analytics Report</div>
                      <span class="badge">${chartBlocks.length} Visuals</span>
                    </div>
                    <div class="subtitle">Generated: ${new Date().toLocaleString()}</div>
                    <div class="pill-wrap">
                      ${filterPills.map((p) => `<span class="pill">${p}</span>`).join('')}
                    </div>
                  </div>
                  <div class="grid">${chartsHtml}</div>
                </body>
                </html>
            `);
            popup.document.close();
            window.setTimeout(() => {
                popup.focus();
                popup.print();
                popup.close();
            }, 700);
        } catch (error) {
            handleError(error, 'Failed to export chart PDF');
        } finally {
            setForceExpandContributionForExport(false);
            setExpandedContributionCharts(previousExpandedState);
            setExportingChartsPdf(false);
        }
    };

    const setQuickFilter = (filter: QuickFilter) => {
        const now = new Date();
        const today = now.toISOString().split('T')[0];

        switch (filter) {
            case 'last30': {
                const last30 = new Date(now.setDate(now.getDate() - 30));
                setStartDate(last30.toISOString().split('T')[0]);
                setEndDate(today);
                break;
            }
            case 'thisMonth': {
                const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
                setStartDate(firstDay.toISOString().split('T')[0]);
                setEndDate(today);
                break;
            }
            case 'thisYear': {
                const yearStart = new Date(now.getFullYear(), 0, 1);
                setStartDate(yearStart.toISOString().split('T')[0]);
                setEndDate(today);
                break;
            }
            case 'allTime':
                setStartDate('');
                setEndDate('');
                break;
        }
    };

    const [pinnedCards, setPinnedCards] = useState<Record<string, boolean>>({});

    if (loading) {
        return (
            <div className="space-y-6">
                <div className="surface-panel p-6 space-y-3">
                    <div className="h-6 w-48 rounded-lg bg-muted animate-pulse" />
                    <div className="h-4 w-72 rounded-lg bg-muted animate-pulse" />
                </div>
                <SkeletonCardGrid count={4} />
            </div>
        );
    }

    if (!stats) {
        return (
            <div className="text-center py-10 text-muted-foreground">
                No statistics available for the selected filters.
            </div>
        );
    }

    const SPARKLINE_PATHS = [
        { d: 'M 0 42 C 25 8, 45 8, 70 30 C 90 48, 110 42, 130 22 C 155 2, 175 12, 200 34', cx: 100, cy: 39 },
        { d: 'M 0 38 C 30 34, 50 12, 85 18 C 115 24, 135 44, 165 20 C 180 10, 190 14, 200 10', cx: 115, cy: 25 },
        { d: 'M 0 46 C 35 40, 55 18, 95 26 C 125 32, 145 8, 175 14 C 188 18, 195 22, 200 20', cx: 95, cy: 26 },
        { d: 'M 0 30 C 28 12, 52 40, 88 22 C 118 8, 142 36, 172 18 C 186 10, 194 16, 200 12', cx: 142, cy: 28 },
    ];

    const StatCard = ({
        icon: Icon,
        title,
        value,
        contributionPercent,
        cardId,
        badgeLabel = 'Live',
        cardIndex = 0,
    }: StatCardProps & { cardId?: string; badgeLabel?: string; cardIndex?: number }) => {
        const key = cardId || title;
        const liked = Boolean(pinnedCards[key]);
        const gradId = `spark-${key.replace(/[^a-zA-Z0-9]/g, '')}`;
        const spark = SPARKLINE_PATHS[cardIndex % SPARKLINE_PATHS.length];
        return (
            <VelocityTilt
                maxTilt={4}
                className="surface-panel w-full sm:w-[calc(50%-0.625rem)] xl:w-[calc(25%-0.9375rem)] p-4 sm:p-5 hover:shadow-md transition-all duration-200 flex flex-col justify-between gap-3"
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-primary">
                        <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="rounded-md bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                            {badgeLabel}
                        </span>
                        <LiquidHeart
                            size="sm"
                            liked={liked}
                            onToggle={(next) => setPinnedCards((prev) => ({ ...prev, [key]: next }))}
                            aria-label={`Favorite ${title}`}
                        />
                    </div>
                </div>

                {/* Distinct curved sparkline per card */}
                <div className="h-14 w-full overflow-hidden">
                    <svg viewBox="0 0 200 56" className="h-full w-full" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="hsl(221 83% 53%)" stopOpacity="0.22" />
                                <stop offset="100%" stopColor="hsl(221 83% 53%)" stopOpacity="0" />
                            </linearGradient>
                        </defs>
                        <path d={`${spark.d} L 200 56 L 0 56 Z`} fill={`url(#${gradId})`} />
                        <path
                            d={spark.d}
                            fill="none"
                            stroke="hsl(221 83% 53%)"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                        />
                        <circle cx={spark.cx} cy={spark.cy} r="3.5" fill="white" stroke="hsl(221 83% 53%)" strokeWidth="2" />
                    </svg>
                </div>

                <div className="text-center">
                    <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
                    <p className="text-xs font-medium text-muted-foreground mt-0.5 truncate">{title}</p>
                    {canSeeWoredaContribution && !!selectedWoreda && typeof contributionPercent === 'number' && (
                        <p className="text-[11px] font-semibold mt-1 text-primary tabular-nums">
                            {t('pages.statistics.woredaContribution.value', { percent: contributionPercent.toFixed(2) })}
                        </p>
                    )}
                </div>
            </VelocityTilt>
        );
    };

    const renderChart = (chart: DynamicChart) => {
        const chartScopedKey = getChartScopedKey(chart);
        const chartAllWoredaContributions = allWoredaChartContributions[chartScopedKey] || [];
        const isStandaloneChart = isStandaloneNumericAggregateChart(chart);
        const allWoredaSeriesData = (!selectedWoreda && canSeeWoredaContribution && allWoredaChartSeries[chartScopedKey])
            ? allWoredaChartSeries[chartScopedKey]
            : null;
        const renderChartContributionFooter = () => {
            if (!canSeeWoredaContribution) return null;

            if (selectedWoreda) {
                const childTotalBadges = chart.type === 'bar'
                    ? (chart.data as ChartPoint[])
                        .filter((point) => typeof point.total === 'number' && (point.total || 0) > 0)
                        .map((point) => (
                            <span key={`${chart.id}-total-${point.name}`} className="text-xs font-medium bg-emerald-50 text-emerald-700 px-2 py-1 rounded-full">
                                {point.name} Total: {point.total}
                            </span>
                        ))
                    : [];
                return (
                    <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap gap-2 items-center">
                        <span className="text-xs font-medium bg-blue-50 text-blue-700 px-2 py-1 rounded-full">
                            {t('pages.statistics.woredaContribution.value', { percent: (woredaContributionByChart[chartScopedKey] ?? 0).toFixed(2) })}
                        </span>
                        {childTotalBadges}
                    </div>
                );
            }

            if (chartAllWoredaContributions.length > 0) {
                const isExpanded = !!expandedContributionCharts[chartScopedKey];
                const shouldExpand = forceExpandContributionForExport || isExpanded;
                const visibleItems = shouldExpand ? chartAllWoredaContributions : chartAllWoredaContributions.slice(0, 3);
                const hiddenCount = Math.max(0, chartAllWoredaContributions.length - visibleItems.length);
                return (
                    <div className="mt-4 pt-4 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-2 mb-2">
                            <p className="text-xs font-semibold text-muted-foreground">{t('pages.statistics.allWoredasContribution')}</p>
                            {chartAllWoredaContributions.length > 3 && !forceExpandContributionForExport && (
                                <button
                                    type="button"
                                    onClick={() => setExpandedContributionCharts((prev) => ({ ...prev, [chartScopedKey]: !isExpanded }))}
                                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                                >
                                    {isExpanded ? 'Show less' : `Show all (${chartAllWoredaContributions.length})`}
                                </button>
                            )}
                        </div>
                        <div className={`space-y-2 ${shouldExpand && !forceExpandContributionForExport ? 'max-h-52 overflow-y-auto pr-1' : ''}`}>
                            {visibleItems.map((item) => (
                                <div key={`${chartScopedKey}-${item.woredaId}`} className="text-[11px] font-medium bg-muted text-muted-foreground px-2 py-2 rounded-lg">
                                    <span className="font-semibold">{item.woredaName}: {item.percent.toFixed(2)}%</span>
                                    {item.childTotals.length > 0 && (
                                        <div className="mt-1 flex flex-wrap gap-1.5">
                                            {item.childTotals.map((child) => (
                                                <span key={`${chartScopedKey}-${item.woredaId}-${child.childName}`} className="bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                                                    {child.childName} Total: {child.total}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                        {!shouldExpand && hiddenCount > 0 && (
                            <p className="mt-2 text-[11px] text-muted-foreground">+{hiddenCount} more woredas</p>
                        )}
                    </div>
                );
            }

            return null;
        };

        if (chart.type === 'pie') {
            const pieData = (!selectedWoreda && isStandaloneChart && chartAllWoredaContributions.length > 0)
                ? chartAllWoredaContributions.map((item) => ({
                    name: item.woredaName,
                    // Use contribution percentage so every woreda appears as a slice.
                    value: Number(item.percent || 0),
                })).filter((item) => item.value > 0)
                : (allWoredaSeriesData && allWoredaSeriesData.length > 0)
                    ? allWoredaSeriesData.map((item) => ({ name: item.woredaName, value: item.value }))
                    : (chart.data as ChartPoint[]);
            const chartData = pieData as ChartPoint[];
            const pieTotal = chartData.reduce((acc, item) => acc + (Number(item.value) || 0), 0);
            const chartSuffix = chart.valueSuffix || chartData.find((d) => d.suffix)?.suffix;
            return (
                <div key={chart.id} className="statistics-chart-export-item bg-card text-foreground rounded-2xl shadow-sm p-4 sm:p-6 border border-border hover:shadow-md transition-all duration-200 min-h-[360px] sm:min-h-[460px]">
                    <h3 className="text-lg font-bold mb-6 flex items-center gap-3 text-foreground flex-wrap">
                        <div className="w-1.5 h-7 bg-primary rounded-full shadow-sm"></div>
                        {chart.title}
                        {allWoredaSeriesData && allWoredaSeriesData.length > 0 && (
                            <span className="text-xs font-normal bg-muted text-muted-foreground px-2 py-1 rounded-full ml-auto">By Woreda</span>
                        )}
                    </h3>
                    <ResponsiveContainer width="100%" height={320}>
                        <PieChart>
                            <Pie
                                data={chartData}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius={70}
                                outerRadius={110}
                                paddingAngle={3}
                                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            >
                                <Label
                                    position="center"
                                    content={({ viewBox }) => {
                                        const cx = viewBox && 'cx' in viewBox ? Number(viewBox.cx) : 0;
                                        const cy = viewBox && 'cy' in viewBox ? Number(viewBox.cy) : 0;
                                        return (
                                            <g>
                                                <text x={cx} y={cy - 4} textAnchor="middle" className="fill-muted-foreground text-[11px] font-medium">
                                                    {!selectedWoreda && isStandaloneChart && chartAllWoredaContributions.length > 0 ? 'Share' : 'Total'}
                                                </text>
                                                <text x={cx} y={cy + 16} textAnchor="middle" className="fill-foreground text-base font-bold">
                                                    {!selectedWoreda && isStandaloneChart && chartAllWoredaContributions.length > 0 ? `${pieTotal.toFixed(0)}%` : pieTotal}
                                                </text>
                                            </g>
                                        );
                                    }}
                                />
                                {chartData.map((entry, index) => (
                                    <Cell
                                        key={`cell-${index}`}
                                        fill={chart.id === 'sex' ? (GENDER_COLORS[entry.name.toLowerCase()] || COLORS[index % COLORS.length]) : COLORS[index % COLORS.length]}
                                    />
                                ))}
                            </Pie>
                            <Tooltip
                                formatter={(value: number) => formatWithSuffix(value, chartSuffix)}
                                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)' }}
                            />
                        </PieChart>
                    </ResponsiveContainer>
                    {renderChartContributionFooter()}
                </div>
            );
        }

        if (chart.type === 'bar') {
            const chartData = chart.data as ChartPoint[];
            const allWoredaBarData = (!selectedWoreda && canSeeWoredaContribution && allWoredaChartSeries[chartScopedKey])
                ? allWoredaChartSeries[chartScopedKey].map((item) => ({ name: item.woredaName, value: item.value }))
                : null;
            const effectiveBarData = (allWoredaBarData && allWoredaBarData.length > 0) ? allWoredaBarData : chartData;
            const chartSuffix = chart.valueSuffix || chartData.find((d) => d.suffix)?.suffix;
            const renderXAxisTick = (props: { x: number; y: number; payload?: { value?: string } }) => {
                const { x, y, payload } = props;
                if (!chart.showTotalUnderBar || (allWoredaBarData && allWoredaBarData.length > 0)) {
                    return (
                        <text x={x} y={y + 12} textAnchor="middle" fill="#64748b" fontSize={12}>
                            {payload?.value}
                        </text>
                    );
                }

                const point = chartData.find((d) => d.name === payload?.value);
                return (
                    <g transform={`translate(${x},${y})`}>
                        <text textAnchor="middle" fill="#64748b" fontSize={12}>
                            <tspan x="0" dy="12">{payload?.value}</tspan>
                            {!!point?.totalLabel && <tspan x="0" dy="14" fill="#047857">{point.totalLabel}</tspan>}
                        </text>
                    </g>
                );
            };

            return (
                <div key={chart.id} className="statistics-chart-export-item bg-card text-foreground rounded-2xl shadow-sm p-4 sm:p-6 border border-border hover:shadow-md transition-all duration-200 min-h-[360px] sm:min-h-[460px]">
                    <h3 className="text-lg font-bold mb-6 flex items-center gap-3 text-foreground flex-wrap">
                        <div className="w-1.5 h-7 bg-primary/80 rounded-full shadow-sm"></div>
                        {chart.title}
                        {!!chart.average && chart.average > 0 && <span className="text-xs font-normal bg-blue-50 text-blue-600 px-2 py-1 rounded-full ml-auto">Avg: {formatWithSuffix(chart.average, chartSuffix)}</span>}
                        {!!chart.total && chart.total > 0 && <span className="text-xs font-normal bg-emerald-50 text-emerald-700 px-2 py-1 rounded-full">Total: {formatWithSuffix(chart.total, chartSuffix)}</span>}
                    </h3>
                    <ResponsiveContainer width="100%" height={320}>
                        <BarChart data={effectiveBarData} margin={{ top: 8, right: 8, left: 8, bottom: chart.showTotalUnderBar && (!allWoredaBarData || allWoredaBarData.length === 0) ? 28 : 8 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={renderXAxisTick} interval={0} height={chart.showTotalUnderBar && (!allWoredaBarData || allWoredaBarData.length === 0) ? 52 : 30} />
                            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                            <Tooltip
                                formatter={(value: number) => formatWithSuffix(value, chartSuffix)}
                                cursor={{ fill: '#f8fafc' }}
                                contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)' }}
                            />
                            <Bar
                                dataKey="value"
                                radius={[8, 8, 0, 0]}
                                barSize={effectiveBarData.length > 5 ? 30 : 50}
                            >
                                {effectiveBarData.map((entry, index) => (
                                    <Cell
                                        key={`cell-${index}`}
                                        fill={chart.id === 'education_level' ? (EDUCATION_COLORS[entry.name.toLowerCase()] || COLORS[index % COLORS.length]) : COLORS[index % COLORS.length]}
                                    />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                    {renderChartContributionFooter()}
                </div>
            );
        }

        if (chart.type === 'progress') {
            const progressData = (allWoredaSeriesData && allWoredaSeriesData.length > 0)
                ? allWoredaSeriesData.map((item) => ({ name: item.woredaName, count: item.value }))
                : (chart.data as ProgressPoint[]);
            const chartData = progressData as ProgressPoint[];
            const max = Math.max(...chartData.map((i) => i.count), 1);
            const chartSuffix = chart.valueSuffix || chartData.find((d) => d.suffix)?.suffix;
            return (
                <div key={chart.id} className="statistics-chart-export-item bg-card text-foreground rounded-2xl shadow-sm p-4 sm:p-6 border border-border hover:shadow-md transition-all duration-200 min-h-[360px] sm:min-h-[460px]">
                    <h3 className="text-lg font-bold mb-6 flex items-center gap-3 text-foreground flex-wrap">
                        <div className="w-1.5 h-7 bg-emerald-500 rounded-full shadow-sm"></div>
                        {chart.title}
                        {allWoredaSeriesData && allWoredaSeriesData.length > 0 && (
                            <span className="text-xs font-normal bg-muted text-muted-foreground px-2 py-1 rounded-full ml-auto">By Woreda</span>
                        )}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                        {chartData.map((item, index) => {
                            const percentage = (item.count / max) * 100;
                            return (
                                <div key={index} className="space-y-2">
                                    <div className="flex justify-between items-center text-sm font-medium">
                                        <span className="truncate pr-4 text-muted-foreground">{item.name}</span>
                                        <span className="text-emerald-600 shrink-0">{formatWithSuffix(item.count, item.suffix || chartSuffix)}</span>
                                    </div>
                                    <div
                                        className="h-2.5 bg-muted rounded-full overflow-hidden"
                                    >
                                        <div
                                            className="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 rounded-full transition-all duration-1000"
                                            style={{
                                                width: `${percentage}%`,
                                                height: '100%',
                                                background: 'linear-gradient(90deg, #34d399 0%, #059669 100%)',
                                                borderRadius: '9999px',
                                            }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    {renderChartContributionFooter()}
                </div>
            );
        }

        return null;
    };

    const timelineActiveSum = stats.timeline.reduce((acc, curr) => acc + curr.count, 0);
    const activeTemplatesCount = (selectedGroup ? scopedTemplates : templates).filter(
        (tmpl) => tmpl.is_active !== false,
    ).length;
    const overviewPercentage = stats.total > 0
        ? Math.min(100, Math.round((timelineActiveSum / stats.total) * 1000) / 10)
        : 0;

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* Redesigned Compact Filter Toolbar */}
            <div className="surface-panel p-4 space-y-3">
                {/* Row 1: Scope Filters + Export */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5 flex-1">
                        {isSuperAdmin && (
                            <div className="w-full lg:w-44">
                                <ModernSelect
                                    value={selectedUser || 'all'}
                                    onChange={(val) => {
                                        setSelectedUser(val === 'all' ? '' : val);
                                        setSelectedGroup('');
                                        setSelectedTemplate('');
                                    }}
                                    options={[
                                        { id: 'all', label: t('pages.registered.filters.allUsers'), icon: <Users className="w-3.5 h-3.5 text-primary" /> },
                                        ...users.map(u => ({ id: u.id, label: u.name || u.email }))
                                    ]}
                                    placeholder={t('pages.statistics.filters.selectUser')}
                                    size="sm"
                                />
                            </div>
                        )}
                        <div className="w-full lg:w-44">
                            <ModernSelect
                                value={selectedGroup || 'all'}
                                onChange={(val) => {
                                    const nextGroup = val === 'all' ? '' : val;
                                    setSelectedGroup(nextGroup);
                                    setSelectedTemplate('');
                                }}
                                options={[
                                    { id: 'all', label: t('pages.statistics.filters.allGroups'), icon: <Layout className="w-3.5 h-3.5 text-primary" /> },
                                    ...effectiveGroups.map((g) => ({ id: String(g.id), label: g.group_name }))
                                ]}
                                placeholder={t('pages.statistics.filters.allGroups')}
                                size="sm"
                            />
                        </div>
                        <div className="w-full lg:w-48">
                            <ModernSelect
                                value={selectedTemplate || 'all'}
                                onChange={(val) => setSelectedTemplate(val === 'all' ? '' : val)}
                                options={[
                                    { id: 'all', label: t('pages.statistics.filters.allTemplates'), icon: <BarChart3 className="w-3.5 h-3.5 text-primary" /> },
                                    ...scopedTemplates.map(t => ({ id: String(t.id), label: t.template_name }))
                                ]}
                                placeholder={t('pages.statistics.filters.allTemplates')}
                                size="sm"
                            />
                        </div>
                        {canFilterByWoreda && (
                            <div className="w-full lg:w-44">
                                <ModernSelect
                                    value={selectedWoreda || 'all'}
                                    onChange={(val) => setSelectedWoreda(val === 'all' ? '' : val)}
                                    options={[
                                        { id: 'all', label: t('pages.statistics.filters.allWoredas'), icon: <Layout className="w-3.5 h-3.5 text-primary" /> },
                                        ...scopedWoredas.map(w => ({ id: String(w.id), label: w.name }))
                                    ]}
                                    placeholder={t('pages.statistics.filters.allWoredas')}
                                    size="sm"
                                />
                            </div>
                        )}
                        {(selectedGroup || selectedTemplate || selectedUser || selectedWoreda || startDate || endDate) && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                    setSelectedGroup('');
                                    setSelectedTemplate('');
                                    setSelectedUser('');
                                    setSelectedWoreda('');
                                    setStartDate('');
                                    setEndDate('');
                                    setActiveQuickFilter('allTime');
                                }}
                            >
                                <X className="w-3.5 h-3.5" />
                                {t('common.clear')}
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center justify-end shrink-0">
                        <ProgressButton
                            size="sm"
                            onClick={handleExportChartsPdf}
                            loading={exportingChartsPdf}
                            loadingLabel={t('common.preparingPdf')}
                            disabled={loading}
                        >
                            <Download className="w-3.5 h-3.5" />
                            {t('pages.statistics.exportChartsPdf')}
                        </ProgressButton>
                    </div>
                </div>

                {/* Row 2: Quick Range Pills + Compact Date Range */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2.5 border-t border-border/60">
                    <TapPillGlide
                        size="sm"
                        value={activeQuickFilter}
                        onChange={(next) => {
                            const f = next as QuickFilter;
                            setActiveQuickFilter(f);
                            setQuickFilter(f);
                        }}
                        items={(['last30', 'thisMonth', 'thisYear', 'allTime'] as QuickFilter[]).map((f) => ({
                            value: f,
                            label: t(`pages.statistics.quickFilters.${f}`),
                        }))}
                    />

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <DatePicker
                            size="sm"
                            placeholder={t('common.fromDate')}
                            date={startDate ? parseISO(startDate) : undefined}
                            onChange={(date) => setStartDate(date ? format(date, 'yyyy-MM-dd') : '')}
                            className="w-full sm:w-44"
                        />
                        <span className="hidden sm:inline text-xs text-muted-foreground">→</span>
                        <DatePicker
                            size="sm"
                            placeholder={t('common.toDate')}
                            date={endDate ? parseISO(endDate) : undefined}
                            onChange={(date) => setEndDate(date ? format(date, 'yyyy-MM-dd') : '')}
                            className="w-full sm:w-44"
                        />
                    </div>
                </div>
            </div>

            {/* 4 Centered Sparkline KPI Cards (Distinct non-repetitive metrics) */}
            <div className="flex flex-wrap justify-center gap-4 sm:gap-5">
                {(() => {
                    const apiCards = (stats.summaryCards || [])
                        .filter((c) => !['total_records', 'records_active'].includes(c.id))
                        .map((c) => ({
                            id: c.id,
                            title: localizeSummaryCardTitle(c.id, c.title),
                            value: c.value,
                            badge: 'Metric',
                        }));

                    const distinctCards: Array<{ id: string; title: string; value: string | number; badge: string }> = [
                        {
                            id: 'total_registrations',
                            title: localizeSummaryCardTitle('total_registrations'),
                            value: stats.total,
                            badge: 'Total',
                        },
                        ...apiCards.filter((c) => c.id !== 'total_registrations').slice(0, 2),
                        {
                            id: 'active_templates',
                            title: 'Active Templates',
                            value: activeTemplatesCount,
                            badge: 'Forms',
                        },
                        {
                            id: 'template_groups',
                            title: 'Template Groups',
                            value: effectiveGroups.length,
                            badge: 'Groups',
                        },
                        ...(woredasInDepartmentCount > 0
                            ? [{
                                id: 'woredas_in_department',
                                title: localizeSummaryCardTitle('woredas_in_department'),
                                value: woredasInDepartmentCount,
                                badge: 'Woredas',
                            }]
                            : [{
                                id: 'period_share',
                                title: 'Period Activity',
                                value: `${overviewPercentage}%`,
                                badge: 'Rate',
                            }]),
                    ].slice(0, 4);

                    return distinctCards.map((card, index) => {
                        const style = SUMMARY_CARD_STYLES[index % SUMMARY_CARD_STYLES.length];
                        return (
                            <StatCard
                                key={card.id}
                                cardId={card.id}
                                cardIndex={index}
                                badgeLabel={card.badge}
                                icon={style.icon}
                                title={card.title}
                                value={card.value}
                                contributionPercent={canSeeWoredaContribution ? (woredaContributionByCard[card.id] ?? 0) : null}
                            />
                        );
                    });
                })()}
            </div>

            {/* Middle Analytics Row: Overview Donut + Submission Activity Bar Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Overview Card (like Invoice Overview in reference) */}
                <div className="lg:col-span-5 surface-panel p-5 sm:p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2 mb-4">
                        <h3 className="text-base font-semibold text-foreground">Registration Overview</h3>
                        <span className="text-xs font-medium text-muted-foreground">
                            {selectedTemplate ? getSelectedTemplateName() : 'All Templates'}
                        </span>
                    </div>

                    <div className="flex flex-col sm:flex-row items-center gap-6 my-auto py-2">
                        {/* Segmented / Radial Donut Ring */}
                        <div className="relative h-44 w-44 shrink-0 flex items-center justify-center">
                            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                                <circle
                                    cx="60"
                                    cy="60"
                                    r="48"
                                    fill="none"
                                    stroke="hsl(var(--muted))"
                                    strokeWidth="12"
                                />
                                <circle
                                    cx="60"
                                    cy="60"
                                    r="48"
                                    fill="none"
                                    stroke="hsl(221 83% 53%)"
                                    strokeWidth="12"
                                    strokeLinecap="round"
                                    strokeDasharray={`${(overviewPercentage / 100) * 301.6} 301.6`}
                                />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                                <span className="text-2xl font-bold text-foreground tabular-nums">
                                    {overviewPercentage}%
                                </span>
                                <span className="text-[11px] font-medium text-muted-foreground">Period Share</span>
                            </div>
                        </div>

                        <div className="flex-1 w-full space-y-4">
                            <div>
                                <p className="text-xs font-medium text-muted-foreground">Total Registrations</p>
                                <p className="text-2xl font-bold text-foreground tabular-nums mt-0.5">
                                    {stats.total.toLocaleString()}
                                </p>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <p className="text-xs text-muted-foreground">Active Period</p>
                                    <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
                                        {timelineActiveSum.toLocaleString()}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Templates</p>
                                    <p className="text-sm font-bold text-foreground tabular-nums mt-0.5">
                                        {activeTemplatesCount}
                                    </p>
                                </div>
                            </div>
                            <MagneticButton size="sm" onClick={() => navigate('/registered')} className="w-full sm:w-auto">
                                View more
                                <ArrowUpRight className="w-3.5 h-3.5" />
                            </MagneticButton>
                        </div>
                    </div>
                </div>

                {/* Submission Activity Bar Chart (like Revenue in reference) */}
                <div className="lg:col-span-7 surface-panel p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div>
                            <h3 className="text-base font-semibold text-foreground">{t('pages.statistics.timelineTitle')}</h3>
                            <p className="text-xs text-muted-foreground mt-0.5">Registrations over selected period</p>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                                Submissions
                            </span>
                        </div>
                    </div>

                    {stats.timeline.length > 0 ? (
                        <ResponsiveContainer width="100%" height={240}>
                            <BarChart data={stats.timeline} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                                <XAxis
                                    dataKey="date"
                                    axisLine={false}
                                    tickLine={false}
                                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                                    tickFormatter={formatTimelineDate}
                                />
                                <YAxis
                                    axisLine={false}
                                    tickLine={false}
                                    tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                                    allowDecimals={false}
                                />
                                <Tooltip
                                    labelFormatter={(label) => formatTimelineDate(String(label))}
                                    contentStyle={{ borderRadius: '12px', border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}
                                />
                                <Bar dataKey="count" fill="hsl(221 83% 53%)" radius={[6, 6, 0, 0]} maxBarSize={32} />
                            </BarChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">
                            No timeline activity in selected range.
                        </div>
                    )}
                </div>
            </div>

            {/* Charts Grid */}
            {canRenderCharts ? (
                <div ref={chartsExportRef} className="space-y-3 sm:space-y-4">
                    {isGroupAllTemplatesMode && activeTemplateChartBucket && (
                        <div className="bg-card rounded-xl border border-border px-3 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm text-muted-foreground">
                            <span className="block sm:inline">{t('pages.statistics.charts.showingChartsForTemplate')}</span>{' '}
                            <span className="font-semibold text-foreground break-words">{activeTemplateChartBucket.templateName}</span>
                        </div>
                    )}
                    <SkeletonHandoff
                        loading={isRefreshing}
                        skeleton={
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                                {Array.from({ length: Math.max(2, Math.min(4, paginatedDynamicCharts.length || 4)) }).map((_, idx) => (
                                    <div key={`chart-skeleton-${idx}`} className="surface-panel p-4 sm:p-6 min-h-[360px] sm:min-h-[460px]">
                                        <div className="flex items-center gap-3 mb-6">
                                            <div className="w-1.5 h-7 bg-border rounded-full animate-pulse" />
                                            <div className="h-5 w-40 bg-border rounded animate-pulse" />
                                        </div>
                                        <div className="space-y-3">
                                            <div className="h-4 w-3/4 bg-border rounded animate-pulse" />
                                            <div className="h-44 sm:h-52 w-full bg-muted rounded-xl animate-pulse" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        }
                    >
                        <div key={chartBoardKey} className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                            {paginatedDynamicCharts.map((chart) => renderChart(chart))}
                        </div>
                    </SkeletonHandoff>
                </div>
            ) : (
                <div className="bg-card rounded-2xl shadow-sm p-4 sm:p-6 border border-border text-sm text-muted-foreground">
                    {t('pages.statistics.charts.selectGroupToView')}
                </div>
            )}

            {isGroupAllTemplatesMode && groupedTemplateChartBuckets.length > 1 && (
                <div className="bg-card rounded-xl border border-border p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                    <p className="text-[11px] sm:text-xs text-muted-foreground text-center sm:text-left">
                        {t('pages.statistics.charts.templatesInGroup', { count: groupedTemplateChartBuckets.length })}
                    </p>
                    <div className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setChartsPage((prev) => Math.max(1, prev - 1))}
                            disabled={chartsPage <= 1}
                            className="rounded-lg border border-border px-2.5 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-medium text-foreground disabled:opacity-40"
                        >
                            {t('pages.statistics.charts.previous')}
                        </button>
                        <span className="text-[11px] sm:text-xs font-medium text-muted-foreground text-center">
                            {t('pages.statistics.charts.page', { current: chartsPage, total: totalChartPages })}
                        </span>
                        <button
                            type="button"
                            onClick={() => setChartsPage((prev) => Math.min(totalChartPages, prev + 1))}
                            disabled={chartsPage >= totalChartPages}
                            className="rounded-lg border border-border px-2.5 sm:px-3 py-2 sm:py-1.5 text-[11px] sm:text-xs font-medium text-foreground disabled:opacity-40"
                        >
                            {t('pages.statistics.charts.next')}
                        </button>
                    </div>
                </div>
            )}

            {/* Bottom Row: User Activity Table + Current Statistic Concentric Rings */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 table-shell flex flex-col">
                    <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
                        <div>
                            <h3 className="text-base font-semibold text-foreground">User Activity</h3>
                            <p className="text-xs text-muted-foreground mt-0.5">Recent actions across templates, registrations, and accounts</p>
                        </div>
                        {canViewActivity && (
                            <Button variant="ghost" size="sm" onClick={() => navigate('/admin/activity')}>
                                View all
                                <ArrowUpRight className="w-3.5 h-3.5" />
                            </Button>
                        )}
                    </div>

                    {!canViewActivity ? (
                        <div className="flex-1 flex items-center justify-center p-8 text-sm text-muted-foreground">
                            User activity logs are available for administrative roles.
                        </div>
                    ) : activityLoading ? (
                        <div className="p-5 space-y-2.5">
                            {Array.from({ length: 4 }).map((_, idx) => (
                                <div key={idx} className="h-10 rounded-xl bg-muted animate-pulse" />
                            ))}
                        </div>
                    ) : recentActivity.length === 0 ? (
                        <div className="flex-1 flex items-center justify-center p-8 text-sm text-muted-foreground">
                            No recent user activity recorded.
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/40 border-b border-border/70">
                                    <tr>
                                        <th className="h-10 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">User</th>
                                        <th className="h-10 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action</th>
                                        <th className="h-10 px-4 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Target</th>
                                        <th className="h-10 px-4 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Time</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {recentActivity.map((item) => {
                                        const name = item.user_name || item.user_email || 'System';
                                        const actionUpper = (item.action || '').toUpperCase();
                                        const badgeClass = actionUpper.includes('DELETE')
                                            ? 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                                            : actionUpper.includes('CREATE') || actionUpper.includes('REGISTER')
                                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                                : actionUpper.includes('UPDATE')
                                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                                                    : 'bg-muted text-muted-foreground';
                                        return (
                                            <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold text-primary">
                                                            {name.charAt(0).toUpperCase()}
                                                        </span>
                                                        <span className="truncate font-medium text-foreground max-w-[150px]">{name}</span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                                                        {item.action.replace(/_/g, ' ')}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-xs text-muted-foreground truncate max-w-[180px]">
                                                    {item.resource_name || item.resource_type || '—'}
                                                </td>
                                                <td className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                                                    {new Date(item.created_at).toLocaleString([], {
                                                        month: 'short',
                                                        day: 'numeric',
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                    })}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Current Statistic Concentric Rings Card */}
                <div className="lg:col-span-4 surface-panel p-5 sm:p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="text-base font-semibold text-foreground">Current Statistic</h3>
                        <span className="text-xs font-medium text-muted-foreground">Live</span>
                    </div>

                    <div className="relative mx-auto my-2 h-48 w-48 flex items-center justify-center">
                        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                            <circle cx="80" cy="80" r="66" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
                            <circle cx="80" cy="80" r="66" fill="none" stroke="hsl(221 83% 53%)" strokeWidth="8" strokeLinecap="round" strokeDasharray="320 415" />

                            <circle cx="80" cy="80" r="52" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
                            <circle cx="80" cy="80" r="52" fill="none" stroke="hsl(152 69% 40%)" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${Math.max(40, (overviewPercentage / 100) * 326)} 326`} />

                            <circle cx="80" cy="80" r="38" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
                            <circle cx="80" cy="80" r="38" fill="none" stroke="hsl(38 92% 50%)" strokeWidth="8" strokeLinecap="round" strokeDasharray="175 239" />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="text-lg font-bold text-foreground tabular-nums">100%</span>
                            <span className="text-[11px] font-medium text-muted-foreground">Tracked</span>
                        </div>
                    </div>

                    <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground pt-2">
                        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-primary" />Total</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-success" />Active</span>
                        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-500" />Templates</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Statistics;
