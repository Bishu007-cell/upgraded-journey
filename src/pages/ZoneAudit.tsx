import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, XCircle, Eye, ChevronDown, ChevronRight, ChevronLeft, Loader2, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { API_BASE_URL } from '@/services/api';
import { DatePicker } from '@/components/DatePicker';
import { format, parseISO } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { HoldToConfirmButton, SearchExpand, SkeletonTableRows, TapPillGlide } from '@/components/motion';
import ModernSelect from '@/components/ModernSelect';

type AuditStatus = 'PENDING' | 'PARTIALLY_APPROVED' | 'APPROVED' | 'REJECTED';

interface AuditSubmission {
    id: number;
    templateName?: string | null;
    woredaName?: string;
    submittedBy?: { id: number; name?: string; email?: string } | null;
    auditedByUser?: { id: number; name?: string } | null;
    createdAt: string;
    auditedAt?: string | null;
    auditStatus?: AuditStatus;
    auditReason?: string | null;
    templateId?: number | null;
    customFields?: Record<string, unknown>;
    approvalProgress?: number;
    requiredApprovalsPerPeriod?: number;
    approvalCycleMonth?: string | null;
    [key: string]: unknown;
}

interface PendingGroup {
    key: string;
    templateId: number | null;
    templateName: string;
    woredaName: string;
    cycle: string;
    status: 'PENDING' | 'PARTIALLY_APPROVED';
    approvalsDone: number;
    approvalsRequired: number;
    rows: AuditSubmission[];
}

interface AuditedGroup {
    key: string;
    templateId: number | null;
    templateName: string;
    woredaName: string;
    cycle: string;
    status: 'APPROVED' | 'REJECTED';
    rows: AuditSubmission[];
}

interface TemplateField {
    field_name: string;
    field_label: string;
    is_active?: boolean;
}

interface Pagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

interface ReliabilityRow {
    woredaId: number;
    woredaName: string;
    totalAudited: number;
    approved: number;
    rejected: number;
    reliabilityScore: number;
    finalScore?: number;
    complianceFactor?: number;
    expectedCycles?: number;
    completedCycles?: number;
    lowReliabilityAlert?: boolean;
}

interface CycleRow {
    id: number | string;
    woredaId?: number;
    woredaName: string;
    groupId?: number;
    groupName?: string | null;
    cycleMonth: string;
    approvalCount: number;
    requiredApprovals: number;
    status: 'IN_PROGRESS' | 'COMPLETED';
}

interface ZoneOption {
    id: number;
    name: string;
}

interface WoredaOption {
    id: number;
    zone_id: number;
    name: string;
}

const parseApiErrorResponse = async (response: Response, fallbackMessage: string) => {
    try {
        const data = await response.json();
        return data || { error: { message: fallbackMessage } };
    } catch (_error) {
        return { error: { message: fallbackMessage } };
    }
};

const snakeToCamel = (value: string) => value.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

const ZoneAudit = () => {
    const GROUPS_PER_PAGE = 10;
    const { t } = useTranslation();
    const { user, token } = useAuth();
    const { handleError, handleSuccess } = useApiErrorHandler();
    const isSuperAdmin = user?.role === 'superadmin';
    const canModerate = user?.role === 'zone_admin';
    const canSeeUnits = isSuperAdmin || canModerate;

    const [zoneTab, setZoneTab] = useState<'audit' | 'performance'>('audit');
    const [mainTab, setMainTab] = useState<'unaudited' | 'audited'>('unaudited');
    const [auditedTab, setAuditedTab] = useState<'approved' | 'rejected'>('approved');
    const [pendingTab, setPendingTab] = useState<'all' | 'pending' | 'partially_approved'>('all');

    const [rows, setRows] = useState<AuditSubmission[]>([]);
    const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 10, total: 0, totalPages: 0 });
    const [loading, setLoading] = useState(true);

    const [searchWoreda, setSearchWoreda] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [zones, setZones] = useState<ZoneOption[]>([]);
    const [woredas, setWoredas] = useState<WoredaOption[]>([]);
    const [zoneFilterId, setZoneFilterId] = useState('');
    const [woredaFilterId, setWoredaFilterId] = useState('');

    const [performanceRows, setPerformanceRows] = useState<ReliabilityRow[]>([]);
    const [cycleRows, setCycleRows] = useState<CycleRow[]>([]);
    const [loadingPerformance, setLoadingPerformance] = useState(false);
    const [cyclePage, setCyclePage] = useState(1);
    const CYCLE_WOREDAS_PER_PAGE = 5;

    const filteredPerformanceRows = useMemo(() => {
        if (!woredaFilterId) return performanceRows;
        const woredaId = Number(woredaFilterId);
        if (!Number.isFinite(woredaId) || woredaId <= 0) return performanceRows;
        return performanceRows.filter((row) => Number(row.woredaId) === woredaId);
    }, [performanceRows, woredaFilterId]);

    const filteredCycleRows = useMemo(() => {
        if (!woredaFilterId) return cycleRows;
        const woredaId = Number(woredaFilterId);
        if (!Number.isFinite(woredaId) || woredaId <= 0) return cycleRows;
        return cycleRows.filter((row) => Number(row.woredaId) === woredaId);
    }, [cycleRows, woredaFilterId]);

    const [templateFieldsCache, setTemplateFieldsCache] = useState<Record<number, TemplateField[]>>({});
    const templateFieldsCacheRef = useRef<Record<number, TemplateField[]>>({});
    const [viewItem, setViewItem] = useState<AuditSubmission | null>(null);
    const [rejectTarget, setRejectTarget] = useState<AuditSubmission | null>(null);
    const [rejectSelectedColumns, setRejectSelectedColumns] = useState<string[]>([]);
    const [rejectReason, setRejectReason] = useState('');
    const [actingId, setActingId] = useState<number | null>(null);
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    const [bulkProgress, setBulkProgress] = useState<{
        mode: 'approve' | 'reject';
        total: number;
        completed: number;
        failed: number;
        startedAt: number;
    } | null>(null);

    const currentStatus: AuditStatus | 'PENDING_GROUP' = useMemo(() => {
        if (mainTab === 'unaudited') return 'PENDING_GROUP';
        return auditedTab === 'approved' ? 'APPROVED' : 'REJECTED';
    }, [mainTab, auditedTab]);

    const filteredRows = useMemo(() => {
        if (currentStatus !== 'PENDING_GROUP') return rows;
        if (pendingTab === 'pending') return rows.filter((row) => row.auditStatus === 'PENDING');
        if (pendingTab === 'partially_approved') return rows.filter((row) => row.auditStatus === 'PARTIALLY_APPROVED');
        return rows;
    }, [rows, currentStatus, pendingTab]);

    const pendingGroups = useMemo<PendingGroup[]>(() => {
        if (currentStatus !== 'PENDING_GROUP') return [];
        const map = new Map<string, PendingGroup>();
        for (const row of filteredRows) {
            const templateName = String(row.templateName || 'Unknown Template');
            const woredaName = String(row.woredaName || '-');
            const cycle = String(row.approvalCycleMonth || '-');
            const templateId = row.templateId ? Number(row.templateId) : null;
            const key = `${templateId || 'none'}::${woredaName}::${cycle}`;
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    templateId,
                    templateName,
                    woredaName,
                    cycle,
                    status: row.auditStatus === 'PARTIALLY_APPROVED' ? 'PARTIALLY_APPROVED' : 'PENDING',
                    approvalsDone: Number(row.approvalProgress || 0),
                    approvalsRequired: Math.max(1, Number(row.requiredApprovalsPerPeriod || 1)),
                    rows: [],
                });
            }
            const group = map.get(key)!;
            group.rows.push(row);
            if (row.auditStatus === 'PARTIALLY_APPROVED') group.status = 'PARTIALLY_APPROVED';
            group.approvalsDone = Math.max(group.approvalsDone, Number(row.approvalProgress || 0));
            group.approvalsRequired = Math.max(group.approvalsRequired, Math.max(1, Number(row.requiredApprovalsPerPeriod || 1)));
        }
        return Array.from(map.values()).sort((a, b) => b.rows.length - a.rows.length);
    }, [currentStatus, filteredRows]);

    const auditedGroups = useMemo<AuditedGroup[]>(() => {
        if (currentStatus === 'PENDING_GROUP') return [];
        const map = new Map<string, AuditedGroup>();
        const status = currentStatus === 'APPROVED' ? 'APPROVED' : 'REJECTED';
        for (const row of filteredRows) {
            const templateName = String(row.templateName || 'Unknown Template');
            const woredaName = String(row.woredaName || '-');
            const cycle = String(row.approvalCycleMonth || '-');
            const templateId = row.templateId ? Number(row.templateId) : null;
            const key = `audited::${status}::${templateId || 'none'}::${woredaName}::${cycle}`;
            if (!map.has(key)) {
                map.set(key, { key, templateId, templateName, woredaName, cycle, status, rows: [] });
            }
            map.get(key)!.rows.push(row);
        }
        return Array.from(map.values()).sort((a, b) => b.rows.length - a.rows.length);
    }, [currentStatus, filteredRows]);

    const paginatedPendingGroups = useMemo(() => {
        const start = (pagination.page - 1) * GROUPS_PER_PAGE;
        return pendingGroups.slice(start, start + GROUPS_PER_PAGE);
    }, [pendingGroups, pagination.page]);

    const paginatedAuditedGroups = useMemo(() => {
        const start = (pagination.page - 1) * GROUPS_PER_PAGE;
        return auditedGroups.slice(start, start + GROUPS_PER_PAGE);
    }, [auditedGroups, pagination.page]);

    const cycleWoredaGroups = useMemo(() => {
        const map = new Map<number, { woredaId: number; woredaName: string }>();
        for (const row of filteredCycleRows) {
            const woredaId = Number(row.woredaId);
            if (!Number.isFinite(woredaId) || woredaId <= 0) continue;
            if (!map.has(woredaId)) map.set(woredaId, { woredaId, woredaName: String(row.woredaName || '-') });
        }
        return Array.from(map.values()).sort((a, b) => a.woredaName.localeCompare(b.woredaName));
    }, [filteredCycleRows]);

    const currentCycleWoredas = useMemo(() => {
        if (woredaFilterId) {
            const id = Number(woredaFilterId);
            const match = cycleWoredaGroups.find((g) => g.woredaId === id);
            return match ? [match] : [];
        }
        const start = (cyclePage - 1) * CYCLE_WOREDAS_PER_PAGE;
        return cycleWoredaGroups.slice(start, start + CYCLE_WOREDAS_PER_PAGE);
    }, [cyclePage, cycleWoredaGroups, woredaFilterId, CYCLE_WOREDAS_PER_PAGE]);

    const paginatedCycleRows = useMemo(() => {
        if (currentCycleWoredas.length === 0) return [] as CycleRow[];
        const ids = new Set(currentCycleWoredas.map((w) => Number(w.woredaId)));
        return filteredCycleRows.filter((row) => ids.has(Number(row.woredaId)));
    }, [filteredCycleRows, currentCycleWoredas]);

    const cycleTotalPages = useMemo(() => {
        if (woredaFilterId) return 1;
        return Math.max(1, Math.ceil(cycleWoredaGroups.length / CYCLE_WOREDAS_PER_PAGE));
    }, [cycleWoredaGroups.length, woredaFilterId, CYCLE_WOREDAS_PER_PAGE]);

    const endpointByStatus = (status: AuditStatus | 'PENDING_GROUP') => {
        if (status === 'PENDING_GROUP') return 'pending';
        if (status === 'APPROVED') return 'approved';
        return 'rejected';
    };

    const loadTemplateFields = useCallback(async (templateId: number) => {
        if (!token || templateFieldsCacheRef.current[templateId]) return;
        try {
            const response = await fetch(`${API_BASE_URL}/form-templates/${templateId}/fields`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) return;
            const data = await response.json();
            if (data.success && Array.isArray(data.data)) {
                setTemplateFieldsCache((prev) => {
                    if (prev[templateId]) return prev;
                    const next = { ...prev, [templateId]: data.data };
                    templateFieldsCacheRef.current = next;
                    return next;
                });
            }
        } catch (_error) {
            // ignore template field fetch errors
        }
    }, [token]);

    const fetchRows = useCallback(async (options?: { silent?: boolean }) => {
        try {
            if (!token) return;
            const silent = Boolean(options?.silent);
            if (!silent) setLoading(true);
            const params = new URLSearchParams();
            // Fetch enough rows, then paginate by grouped rows on the client.
            params.append('page', '1');
            params.append('limit', '250');
            if (isSuperAdmin && zoneFilterId) params.append('zoneId', zoneFilterId);
            if (woredaFilterId) params.append('woredaId', woredaFilterId);
            if (searchWoreda.trim()) params.append('woreda', searchWoreda.trim());
            if (startDate) params.append('startDate', startDate);
            if (endDate) params.append('endDate', endDate);

            const endpoint = endpointByStatus(currentStatus);
            const response = await fetch(`${API_BASE_URL}/zone/audit/${endpoint}?${params.toString()}`, {
                headers: { Authorization: `Bearer ${token}` },
            });

            if (!response.ok) {
                const err = await parseApiErrorResponse(response, 'Failed to load audit submissions');
                handleError(err, 'Failed to load audit submissions');
                return;
            }

            const data = await response.json();
            if (data.success) {
                const list = data.data || [];
                setRows(list);
                const ids = Array.from(new Set(list.map((i: AuditSubmission) => Number(i.templateId)).filter((n: number) => Number.isFinite(n) && n > 0)));
                await Promise.all(ids.map((id: number) => loadTemplateFields(id)));
            }
        } catch (error) {
            handleError(error, 'Failed to load audit submissions');
        } finally {
            if (!options?.silent) setLoading(false);
        }
    }, [token, isSuperAdmin, zoneFilterId, woredaFilterId, searchWoreda, startDate, endDate, currentStatus, handleError, loadTemplateFields]);

    const fetchPerformance = useCallback(async () => {
        try {
            if (!token) return;
            setLoadingPerformance(true);
            if (isSuperAdmin && !zoneFilterId) {
                setPerformanceRows([]);
                setCycleRows([]);
                return;
            }
            const zoneParam = isSuperAdmin && zoneFilterId ? `?zoneId=${zoneFilterId}` : '';

            const [reliabilityResponse, cyclesResponse] = await Promise.all([
                fetch(`${API_BASE_URL}/zone/reliability${zoneParam}`, { headers: { Authorization: `Bearer ${token}` } }),
                fetch(`${API_BASE_URL}/zone/reliability/cycles/monitoring${zoneParam}`, { headers: { Authorization: `Bearer ${token}` } }),
            ]);

            if (!reliabilityResponse.ok) {
                const err = await parseApiErrorResponse(reliabilityResponse, 'Failed to load woreda performance');
                handleError(err, 'Failed to load woreda performance');
                return;
            }

            const reliabilityData = await reliabilityResponse.json();
            if (reliabilityData.success) setPerformanceRows(reliabilityData.data || []);

            if (cyclesResponse.ok) {
                const cycleData = await cyclesResponse.json();
                if (cycleData.success) setCycleRows(cycleData.data || []);
            }
        } catch (error) {
            handleError(error, 'Failed to load woreda performance');
        } finally {
            setLoadingPerformance(false);
        }
    }, [token, handleError, isSuperAdmin, zoneFilterId]);

    const fetchUnits = useCallback(async () => {
        if (!token || !canSeeUnits) return;
        try {
            const qs = isSuperAdmin && zoneFilterId ? `?zoneId=${encodeURIComponent(zoneFilterId)}` : '';
            const response = await fetch(`${API_BASE_URL}/organization/units${qs}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) return;
            const data = await response.json();
            if (data.success) {
                setZones(data.data?.zones || []);
                setWoredas(data.data?.woredas || []);
            }
        } catch (_error) {
            // ignore
        }
    }, [token, canSeeUnits, isSuperAdmin, zoneFilterId]);

    useEffect(() => {
        setPagination((prev) => ({ ...prev, page: 1 }));
    }, [mainTab, auditedTab, searchWoreda, startDate, endDate, zoneFilterId, woredaFilterId]);

    useEffect(() => {
        setCyclePage(1);
    }, [zoneFilterId, woredaFilterId]);

    useEffect(() => {
        if (mainTab !== 'unaudited') return;
        setPendingTab('all');
    }, [mainTab]);

    useEffect(() => {
        if (zoneTab === 'audit') fetchRows();
    }, [fetchRows, zoneTab]);

    useEffect(() => {
        const groupTotal = currentStatus === 'PENDING_GROUP' ? pendingGroups.length : auditedGroups.length;
        const totalPages = Math.max(1, Math.ceil(groupTotal / GROUPS_PER_PAGE));
        setPagination((prev) => ({
            ...prev,
            total: groupTotal,
            totalPages,
            page: Math.min(prev.page, totalPages),
            limit: GROUPS_PER_PAGE,
        }));
    }, [currentStatus, pendingGroups.length, auditedGroups.length]);

    useEffect(() => {
        setSelectedIds((prev) => prev.filter((id) => filteredRows.some((r) => r.id === id)));
    }, [filteredRows]);

    useEffect(() => {
        if (zoneTab === 'performance') fetchPerformance();
    }, [zoneTab, fetchPerformance]);

    useEffect(() => {
        setCyclePage((prev) => Math.min(Math.max(1, prev), cycleTotalPages));
    }, [cycleTotalPages]);

    useEffect(() => {
        fetchUnits();
    }, [fetchUnits]);

    useEffect(() => {
        if (!isSuperAdmin) return;
        if (!zoneFilterId) {
            setWoredaFilterId('');
            return;
        }
        if (!woredaFilterId) return;
        const selectedZone = Number(zoneFilterId);
        const exists = woredas.some((w) => Number(w.id) === Number(woredaFilterId) && Number(w.zone_id) === selectedZone);
        if (!exists) setWoredaFilterId('');
    }, [isSuperAdmin, zoneFilterId, woredaFilterId, woredas]);

    const getTemplateVisibleFields = useCallback((item: AuditSubmission | null) => {
        if (!item || !item.templateId) return [] as Array<{ key: string; label: string; value: unknown }>;
        const fields = templateFieldsCache[Number(item.templateId)] || [];
        return fields
            .filter((f) => f.is_active !== false)
            .map((f) => {
                const snake = f.field_name;
                const camel = snakeToCamel(snake);
                let value: unknown = item[camel];
                if (value === undefined || value === null || value === '') value = item[snake];
                if ((value === undefined || value === null || value === '') && item.customFields) {
                    value = item.customFields[camel] ?? item.customFields[snake];
                }
                return { key: snake, label: f.field_label || snake, value: value ?? '-' };
            })
            .filter((x) => x.value !== '-' && x.value !== '' && x.value !== null && x.value !== undefined);
    }, [templateFieldsCache]);

    const handleApprove = async (item: AuditSubmission) => {
        try {
            if (!token) return;
            setActingId(item.id);
            const response = await fetch(`${API_BASE_URL}/zone/audit/approve/${item.id}`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) {
                const err = await parseApiErrorResponse(response, 'Failed to approve submission');
                handleError(err, 'Failed to approve submission');
                return;
            }
            handleSuccess('Submission approved successfully');
            setRows((prev) => prev.filter((r) => r.id !== item.id));
            fetchRows({ silent: true });
        } catch (error) {
            handleError(error, 'Failed to approve submission');
        } finally {
            setActingId(null);
        }
    };

    const submitReject = async () => {
        if (!rejectTarget) return;
        if (rejectSelectedColumns.length === 0) {
            handleError({ error: { message: 'Select at least one defective column' } }, 'Validation error');
            return;
        }
        if (!rejectReason.trim()) {
            handleError({ error: { message: 'Rejection reason is required' } }, 'Validation error');
            return;
        }

        try {
            if (!token) return;
            setActingId(rejectTarget.id);
            const selectedLabel = rejectSelectedColumns.join(', ');
            const response = await fetch(`${API_BASE_URL}/zone/audit/reject/${rejectTarget.id}`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ reason: `Defective Columns: ${selectedLabel}\nReason: ${rejectReason.trim()}` }),
            });

            if (!response.ok) {
                const err = await parseApiErrorResponse(response, 'Failed to reject submission');
                handleError(err, 'Failed to reject submission');
                return;
            }

            handleSuccess('Submission rejected successfully');
            setRejectTarget(null);
            setRejectSelectedColumns([]);
            setRejectReason('');
            setRows((prev) => prev.filter((r) => r.id !== rejectTarget.id));
            fetchRows({ silent: true });
        } catch (error) {
            handleError(error, 'Failed to reject submission');
        } finally {
            setActingId(null);
        }
    };

    const handleBulkApprove = async () => {
        try {
            if (!token || selectedIds.length === 0) return;
            setActingId(-1);
            const ids = [...selectedIds];
            setBulkProgress({ mode: 'approve', total: ids.length, completed: 0, failed: 0, startedAt: Date.now() });
            const batchSize = 8;
            let completed = 0;
            let failed = 0;

            for (let i = 0; i < ids.length; i += batchSize) {
                const chunk = ids.slice(i, i + batchSize);
                const settled = await Promise.allSettled(
                    chunk.map(async (id) => {
                        const response = await fetch(`${API_BASE_URL}/zone/audit/approve/${id}`, {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${token}` },
                        });
                        if (!response.ok) {
                            const err = await parseApiErrorResponse(response, 'Failed to approve submission');
                            throw new Error(err?.error?.message || 'Failed to approve submission');
                        }
                    })
                );
                settled.forEach((r) => {
                    completed += 1;
                    if (r.status === 'rejected') failed += 1;
                });
                setBulkProgress((prev) => (prev ? { ...prev, completed, failed } : prev));
            }

            const successCount = ids.length - failed;
            handleSuccess(`Approved ${successCount} submission(s)` + (failed ? `, ${failed} failed` : ''));
            setRows((prev) => prev.filter((r) => !ids.includes(r.id)));
            setSelectedIds([]);
            fetchRows({ silent: true });
        } catch (error) {
            handleError(error, 'Failed to bulk approve submissions');
        } finally {
            setActingId(null);
            setTimeout(() => setBulkProgress(null), 700);
        }
    };

    const handleBulkReject = async () => {
        const reason = window.prompt(t('pages.zoneAudit.reject.promptBulkReason'));
        if (!reason || !reason.trim()) return;
        try {
            if (!token || selectedIds.length === 0) return;
            setActingId(-1);
            const ids = [...selectedIds];
            setBulkProgress({ mode: 'reject', total: ids.length, completed: 0, failed: 0, startedAt: Date.now() });
            const batchSize = 8;
            let completed = 0;
            let failed = 0;

            for (let i = 0; i < ids.length; i += batchSize) {
                const chunk = ids.slice(i, i + batchSize);
                const settled = await Promise.allSettled(
                    chunk.map(async (id) => {
                        const response = await fetch(`${API_BASE_URL}/zone/audit/reject/${id}`, {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({ reason: reason.trim() }),
                        });
                        if (!response.ok) {
                            const err = await parseApiErrorResponse(response, 'Failed to reject submission');
                            throw new Error(err?.error?.message || 'Failed to reject submission');
                        }
                    })
                );
                settled.forEach((r) => {
                    completed += 1;
                    if (r.status === 'rejected') failed += 1;
                });
                setBulkProgress((prev) => (prev ? { ...prev, completed, failed } : prev));
            }

            const successCount = ids.length - failed;
            handleSuccess(`Rejected ${successCount} submission(s)` + (failed ? `, ${failed} failed` : ''));
            setRows((prev) => prev.filter((r) => !ids.includes(r.id)));
            setSelectedIds([]);
            fetchRows({ silent: true });
        } catch (error) {
            handleError(error, 'Failed to bulk reject submissions');
        } finally {
            setActingId(null);
            setTimeout(() => setBulkProgress(null), 700);
        }
    };

    if (!['zone_admin', 'superadmin'].includes(user?.role || '')) {
        return <div className="text-center py-10 text-muted-foreground">{t('pages.zoneAudit.accessDenied')}</div>;
    }

    const rejectColumns = getTemplateVisibleFields(rejectTarget);
    const viewColumns = getTemplateVisibleFields(viewItem);
    const progressPercent = bulkProgress
        ? Math.min(100, Math.round((bulkProgress.completed / Math.max(1, bulkProgress.total)) * 100))
        : 0;
    const etaSeconds = bulkProgress && bulkProgress.completed > 0
        ? Math.max(
            0,
            Math.round(
                ((Date.now() - bulkProgress.startedAt) / bulkProgress.completed) *
                    (bulkProgress.total - bulkProgress.completed) /
                    1000
            )
        )
        : null;

    return (
        <div className="w-full min-h-[calc(100svh-6.5rem)] flex flex-col gap-5 overflow-x-hidden">
            {/* Zone Audit Studio Header */}
            <div className="surface-panel px-5 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Zone Audit Studio
                        </span>
                        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                            {t('pages.zoneAudit.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            {t('pages.zoneAudit.subtitle')}
                        </p>
                    </div>

                    <TapPillGlide<'audit' | 'performance'>
                        value={zoneTab}
                        onChange={setZoneTab}
                        items={[
                            { value: 'audit', label: t('pages.zoneAudit.tabs.auditQueue') },
                            { value: 'performance', label: t('pages.zoneAudit.tabs.woredaPerformance') },
                        ]}
                    />
                </div>

                {zoneTab === 'audit' && (
                    <div className="flex flex-col gap-3 border-t border-border/70 pt-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-wrap items-center gap-3">
                            <TapPillGlide<'unaudited' | 'audited'>
                                size="sm"
                                value={mainTab}
                                onChange={setMainTab}
                                items={[
                                    { value: 'unaudited', label: t('pages.zoneAudit.tabs.unaudited') },
                                    { value: 'audited', label: t('pages.zoneAudit.tabs.audited') },
                                ]}
                            />
                            {mainTab === 'audited' ? (
                                <TapPillGlide<'approved' | 'rejected'>
                                    size="sm"
                                    value={auditedTab}
                                    onChange={setAuditedTab}
                                    items={[
                                        { value: 'approved', label: t('pages.zoneAudit.tabs.approved') },
                                        { value: 'rejected', label: t('pages.zoneAudit.tabs.rejected') },
                                    ]}
                                />
                            ) : (
                                <TapPillGlide<'all' | 'pending' | 'partially_approved'>
                                    size="sm"
                                    value={pendingTab}
                                    onChange={setPendingTab}
                                    items={[
                                        { value: 'all', label: t('pages.zoneAudit.pending.allPendingGroup') },
                                        { value: 'pending', label: t('pages.zoneAudit.pending.pending') },
                                        { value: 'partially_approved', label: t('pages.zoneAudit.pending.partiallyApproved') },
                                    ]}
                                />
                            )}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                            <span className="rounded-lg border border-border/70 bg-muted/25 px-3 py-1.5">
                                <strong className="text-foreground">{pagination.total}</strong> groups
                            </span>
                            {selectedIds.length > 0 && (
                                <span className="rounded-lg border border-primary/20 bg-primary/10 px-3 py-1.5 font-semibold text-primary">
                                    {selectedIds.length} selected
                                </span>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {(zoneTab === 'audit' || zoneTab === 'performance') && (
                <>
                    {/* Streamlined Filter Toolbar */}
                    <div className="surface-panel p-4 sm:p-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 items-end">
                            {canSeeUnits && isSuperAdmin && (
                                <div className="lg:col-span-2">
                                    <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">Zone</label>
                                    <ModernSelect
                                        value={zoneFilterId}
                                        onChange={setZoneFilterId}
                                        hideIcon
                                        placeholder="All Zones"
                                        options={[
                                            { id: '', label: 'All Zones' },
                                            ...zones.map((zone) => ({ id: String(zone.id), label: zone.name })),
                                        ]}
                                    />
                                </div>
                            )}

                            {canSeeUnits && (
                                <div className={isSuperAdmin ? 'lg:col-span-2' : 'lg:col-span-3'}>
                                    <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">{t('pages.zoneAudit.filters.woreda')}</label>
                                    <ModernSelect
                                        value={woredaFilterId}
                                        onChange={setWoredaFilterId}
                                        hideIcon
                                        placeholder={t('pages.zoneAudit.filters.allWoredas')}
                                        options={[
                                            { id: '', label: t('pages.zoneAudit.filters.allWoredas') },
                                            ...woredas
                                                .filter((w) => !zoneFilterId || Number(w.zone_id) === Number(zoneFilterId))
                                                .map((woreda) => ({ id: String(woreda.id), label: woreda.name })),
                                        ]}
                                    />
                                </div>
                            )}

                            {zoneTab === 'audit' && (
                                <>
                                    <div className={canSeeUnits ? (isSuperAdmin ? 'lg:col-span-4' : 'lg:col-span-5') : 'lg:col-span-6'}>
                                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                                            {t('pages.zoneAudit.filters.searchByWoreda')}
                                        </label>
                                        <SearchExpand
                                            value={searchWoreda}
                                            onChange={setSearchWoreda}
                                            placeholder={t('pages.zoneAudit.filters.typeWoredaName')}
                                            alwaysOpen
                                            expandedWidthClass="w-full"
                                        />
                                    </div>
                                    <div className="lg:col-span-2">
                                        <DatePicker
                                            label={t('common.fromDate')}
                                            date={startDate ? parseISO(startDate) : undefined}
                                            onChange={(d) => setStartDate(d ? format(d, 'yyyy-MM-dd') : '')}
                                        />
                                    </div>
                                    <div className="lg:col-span-2">
                                        <DatePicker
                                            label={t('common.toDate')}
                                            date={endDate ? parseISO(endDate) : undefined}
                                            onChange={(d) => setEndDate(d ? format(d, 'yyyy-MM-dd') : '')}
                                        />
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {currentStatus === 'PENDING_GROUP' && canModerate && (
                        <div className="surface-panel p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                            <p className="text-sm text-muted-foreground">
                                {t('pages.zoneAudit.bulk.selected')}:{' '}
                                <span className="font-bold text-primary tabular-nums">{selectedIds.length}</span>
                            </p>
                            <div className="flex items-center gap-2.5 w-full sm:w-auto">
                                <Button
                                    onClick={handleBulkApprove}
                                    disabled={selectedIds.length === 0 || actingId === -1}
                                    variant="approve"
                                    className={`w-full sm:w-auto ${actingId === -1 ? 'animate-pulse shadow-sm' : ''}`}
                                >
                                    {actingId === -1 ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                                    {actingId === -1 ? t('pages.zoneAudit.bulk.approving') : t('pages.zoneAudit.bulk.approveSelected')}
                                </Button>
                                <Button
                                    onClick={handleBulkReject}
                                    disabled={selectedIds.length === 0 || actingId === -1}
                                    variant="reject"
                                    className={`w-full sm:w-auto ${actingId === -1 ? 'animate-pulse shadow-sm' : ''}`}
                                >
                                    {actingId === -1 ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                                    {actingId === -1 ? t('pages.zoneAudit.bulk.rejecting') : t('pages.zoneAudit.bulk.rejectSelected')}
                                </Button>
                            </div>
                        </div>
                    )}

                    {actingId !== null && (
                        <div className="rounded-xl border border-primary/25 bg-primary/10 p-3 flex items-center gap-2 text-xs font-medium text-primary animate-pulse">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            {t('pages.zoneAudit.bulk.processing')}
                        </div>
                    )}

                    <div className="surface-panel flex-1 flex flex-col justify-between overflow-hidden">
                        {bulkProgress && (
                            <div className="border-b border-border/70 bg-muted/30 px-4 py-3 sm:px-5">
                                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                                    <p className="text-xs sm:text-sm font-semibold text-foreground">
                                        {bulkProgress.mode === 'approve' ? t('pages.zoneAudit.bulk.approvingSubmissions') : t('pages.zoneAudit.bulk.rejectingSubmissions')}
                                    </p>
                                    <p className="text-[11px] sm:text-xs text-muted-foreground tabular-nums">
                                        {bulkProgress.completed}/{bulkProgress.total} ({progressPercent}%)
                                        {etaSeconds !== null ? ` • ETA ~${etaSeconds}s` : ''}
                                    </p>
                                </div>
                                <div className="mt-2 h-2.5 rounded-full bg-muted overflow-hidden">
                                    <div
                                        className={`h-full transition-all duration-300 ${bulkProgress.mode === 'approve' ? 'bg-emerald-500' : 'bg-destructive'}`}
                                        style={{ width: `${Math.max(4, progressPercent)}%` }}
                                    />
                                </div>
                                {bulkProgress.failed > 0 ? (
                                    <p className="mt-1 text-[11px] text-destructive tabular-nums">{bulkProgress.failed} failed so far</p>
                                ) : null}
                            </div>
                        )}
                        {loading ? (
                            <div className="p-5">
                                <SkeletonTableRows rows={6} cols={5} />
                            </div>
                        ) : filteredRows.length === 0 ? (
                            <div className="p-14 text-center text-sm text-muted-foreground">No records found for this section.</div>
                        ) : (
                            <>
                            <div className="md:hidden p-3 space-y-3">
                                {currentStatus === 'PENDING_GROUP' ? paginatedPendingGroups.map((group) => {
                                    const isOpen = !!expandedGroups[group.key];
                                    const groupIds = group.rows.map((r) => r.id);
                                    const allSelected = groupIds.length > 0 && groupIds.every((id) => selectedIds.includes(id));
                                    return (
                                        <div key={`m-${group.key}`} className="rounded-xl border border-border p-3 bg-card text-card-foreground">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-foreground truncate">{group.templateName}</p>
                                                    <p className="text-xs text-muted-foreground mt-0.5">{group.woredaName} • {group.cycle}</p>
                                                    <p className="text-xs text-blue-700 mt-1">{group.approvalsDone}/{group.approvalsRequired} approvals</p>
                                                </div>
                                                <button onClick={() => setExpandedGroups((prev) => ({ ...prev, [group.key]: !isOpen }))} className="rounded border bg-card text-card-foreground p-1 shrink-0">
                                                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                            </div>
                                            <div className="mt-2 flex items-center justify-between">
                                                <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${group.status === 'PARTIALLY_APPROVED' ? 'bg-blue-100 text-blue-800 border-blue-200' : 'bg-yellow-100 text-yellow-800 border-yellow-200'}`}>
                                                    {group.status}
                                                </span>
                                                <label className="text-xs flex items-center gap-1 text-muted-foreground">
                                                    <input
                                                        type="checkbox"
                                                        checked={allSelected}
                                                        onChange={(e) => {
                                                            if (e.target.checked) {
                                                                setSelectedIds((prev) => Array.from(new Set([...prev, ...groupIds])));
                                                            } else {
                                                                setSelectedIds((prev) => prev.filter((id) => !groupIds.includes(id)));
                                                            }
                                                        }}
                                                    />
                                                    Select Group
                                                </label>
                                            </div>
                                            {isOpen && (
                                                <div className="mt-3 space-y-2">
                                                    {group.rows.map((item) => (
                                                        <div key={item.id} className="rounded-lg border border-border p-2.5">
                                                            <p className="text-xs text-muted-foreground">{item.submittedBy?.name || item.submittedBy?.email || '-'}</p>
                                                            <p className="text-xs text-muted-foreground mt-0.5">{new Date(item.createdAt).toLocaleString()}</p>
                                                            <div className="mt-2 flex items-center justify-between">
                                                                <button onClick={async () => {
                                                                    if (item.templateId) await loadTemplateFields(Number(item.templateId));
                                                                    setViewItem(item);
                                                                }} className="px-2.5 py-1 rounded border text-muted-foreground bg-card text-card-foreground text-xs">View</button>
                                                                <label className="text-xs flex items-center gap-1 text-muted-foreground">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={selectedIds.includes(item.id)}
                                                                        onChange={(e) => setSelectedIds((prev) => e.target.checked ? Array.from(new Set([...prev, item.id])) : prev.filter((id) => id !== item.id))}
                                                                    />
                                                                    Select
                                                                </label>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                }) : paginatedAuditedGroups.map((group) => {
                                    const isOpen = !!expandedGroups[group.key];
                                    return (
                                        <div key={`am-${group.key}`} className="rounded-xl border border-border p-3 bg-card text-card-foreground">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="font-semibold text-foreground truncate">{group.templateName}</p>
                                                    <p className="text-xs text-muted-foreground mt-0.5">{group.woredaName} • {group.cycle}</p>
                                                </div>
                                                <button onClick={() => setExpandedGroups((prev) => ({ ...prev, [group.key]: !isOpen }))} className="rounded border bg-card text-card-foreground p-1 shrink-0">
                                                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                </button>
                                            </div>
                                            <div className="mt-2 flex items-center justify-between">
                                                <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${group.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-red-100 text-red-800 border-red-200'}`}>
                                                    {group.status}
                                                </span>
                                                <span className="text-xs text-muted-foreground">{group.rows.length} records</span>
                                            </div>
                                            {isOpen && (
                                                <div className="mt-3 space-y-2">
                                                    {group.rows.map((item) => (
                                                        <div key={item.id} className="rounded-lg border border-border p-2.5">
                                                            <p className="text-xs text-muted-foreground">{item.submittedBy?.name || item.submittedBy?.email || '-'}</p>
                                                            <p className="text-xs text-muted-foreground mt-0.5">{item.auditedAt ? new Date(item.auditedAt).toLocaleString() : '-'}</p>
                                                            <div className="mt-2">
                                                                <button onClick={async () => {
                                                                    if (item.templateId) await loadTemplateFields(Number(item.templateId));
                                                                    setViewItem(item);
                                                                }} className="px-2.5 py-1 rounded border text-muted-foreground bg-card text-card-foreground text-xs">View</button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="hidden md:block -mx-4 sm:mx-0 overflow-x-auto">
                                <table className="min-w-[980px] w-full text-xs sm:text-sm">
                                    <thead className="bg-muted/50 text-muted-foreground">
                                        {currentStatus === 'PENDING_GROUP' ? (
                                            <tr>
                                                <th className="px-4 py-3 text-left"></th>
                                                <th className="px-4 py-3 text-left">Template</th>
                                                <th className="px-4 py-3 text-left">Woreda</th>
                                                <th className="px-4 py-3 text-left">Cycle</th>
                                                <th className="px-4 py-3 text-left">Status</th>
                                                <th className="px-4 py-3 text-left">Progress</th>
                                                <th className="px-4 py-3 text-left">Total Records</th>
                                                <th className="px-4 py-3 text-left">Select</th>
                                            </tr>
                                        ) : (
                                            <tr>
                                                <th className="px-4 py-3 text-left"></th>
                                                <th className="px-4 py-3 text-left">Template</th>
                                                <th className="px-4 py-3 text-left">Woreda</th>
                                                <th className="px-4 py-3 text-left">Status</th>
                                                <th className="px-4 py-3 text-left">Cycle</th>
                                                <th className="px-4 py-3 text-left">Total Records</th>
                                            </tr>
                                        )}
                                    </thead>
                                    <tbody>
                                        {currentStatus === 'PENDING_GROUP' ? paginatedPendingGroups.flatMap((group) => {
                                            const isOpen = !!expandedGroups[group.key];
                                            const groupIds = group.rows.map((r) => r.id);
                                            const allSelected = groupIds.length > 0 && groupIds.every((id) => selectedIds.includes(id));
                                            return [
                                                <tr key={`g-${group.key}`} className="border-t border-slate-100 bg-muted/50/70">
                                                    <td className="px-4 py-3">
                                                        <button onClick={() => setExpandedGroups((prev) => ({ ...prev, [group.key]: !isOpen }))} className="rounded border bg-card text-card-foreground p-1">
                                                            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-3 font-semibold text-foreground">{group.templateName}</td>
                                                    <td className="px-4 py-3">{group.woredaName}</td>
                                                    <td className="px-4 py-3">{group.cycle}</td>
                                                    <td className="px-4 py-3">
                                                        <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${group.status === 'PARTIALLY_APPROVED' ? 'bg-blue-100 text-blue-800 border-blue-200' : 'bg-yellow-100 text-yellow-800 border-yellow-200'}`}>
                                                            {group.status}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3 font-medium text-blue-700">{group.approvalsDone}/{group.approvalsRequired}</td>
                                                    <td className="px-4 py-3">{group.rows.length}</td>
                                                    <td className="px-4 py-3">
                                                        <input
                                                            type="checkbox"
                                                            checked={allSelected}
                                                            onChange={(e) => {
                                                                if (e.target.checked) {
                                                                    setSelectedIds((prev) => Array.from(new Set([...prev, ...groupIds])));
                                                                } else {
                                                                    setSelectedIds((prev) => prev.filter((id) => !groupIds.includes(id)));
                                                                }
                                                            }}
                                                        />
                                                    </td>
                                                </tr>,
                                                ...(isOpen ? group.rows.map((item) => (
                                                    <tr key={item.id} className="border-t border-slate-100">
                                                        <td className="px-4 py-3"></td>
                                                        <td className="px-4 py-3 text-muted-foreground">{item.templateName || '-'}</td>
                                                        <td className="px-4 py-3">{item.woredaName || '-'}</td>
                                                        <td className="px-4 py-3">{item.approvalCycleMonth || '-'}</td>
                                                        <td className="px-4 py-3">{item.submittedBy?.name || item.submittedBy?.email || '-'}</td>
                                                        <td className="px-4 py-3">{new Date(item.createdAt).toLocaleString()}</td>
                                                        <td className="px-4 py-3">
                                                            <button onClick={async () => {
                                                                if (item.templateId) await loadTemplateFields(Number(item.templateId));
                                                                setViewItem(item);
                                                            }} className="px-2.5 py-1.5 rounded border text-muted-foreground bg-card text-card-foreground hover:bg-muted/50 flex items-center gap-1"><Eye className="w-3.5 h-3.5" />View</button>
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            <input
                                                                type="checkbox"
                                                                checked={selectedIds.includes(item.id)}
                                                                onChange={(e) => setSelectedIds((prev) => e.target.checked ? Array.from(new Set([...prev, item.id])) : prev.filter((id) => id !== item.id))}
                                                            />
                                                        </td>
                                                    </tr>
                                                )) : []),
                                            ];
                                        }) : paginatedAuditedGroups.flatMap((group) => {
                                            const isOpen = !!expandedGroups[group.key];
                                            return [
                                                <tr key={`ag-${group.key}`} className="border-t border-slate-100 bg-muted/50/70">
                                                    <td className="px-4 py-3">
                                                        <button onClick={() => setExpandedGroups((prev) => ({ ...prev, [group.key]: !isOpen }))} className="rounded border bg-card text-card-foreground p-1">
                                                            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-3 font-semibold text-foreground">{group.templateName}</td>
                                                    <td className="px-4 py-3">{group.woredaName}</td>
                                                    <td className="px-4 py-3">
                                                        <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${group.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-red-100 text-red-800 border-red-200'}`}>
                                                            {group.status}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3">{group.cycle}</td>
                                                    <td className="px-4 py-3">{group.rows.length}</td>
                                                </tr>,
                                                ...(isOpen ? group.rows.map((item) => (
                                                    <tr key={item.id} className="border-t border-slate-100">
                                                        <td className="px-4 py-3"></td>
                                                        <td className="px-4 py-3 text-muted-foreground">{item.templateName || '-'}</td>
                                                        <td className="px-4 py-3">{item.woredaName || '-'}</td>
                                                        <td className="px-4 py-3">{item.submittedBy?.name || item.submittedBy?.email || '-'}</td>
                                                        <td className="px-4 py-3">{item.auditedAt ? new Date(item.auditedAt).toLocaleString() : '-'}</td>
                                                        <td className="px-4 py-3">
                                                            <button onClick={async () => {
                                                                if (item.templateId) await loadTemplateFields(Number(item.templateId));
                                                                setViewItem(item);
                                                            }} className="px-2.5 py-1.5 rounded border text-muted-foreground bg-card text-card-foreground hover:bg-muted/50 flex items-center gap-1"><Eye className="w-3.5 h-3.5" />View</button>
                                                        </td>
                                                    </tr>
                                                )) : []),
                                            ];
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            </>
                        )}

                        <div className="border-t border-border/70 bg-muted/25 px-4 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2">
                            <p className="text-xs text-muted-foreground tabular-nums">
                                Page <strong className="text-foreground">{pagination.page}</strong> of <strong className="text-foreground">{Math.max(1, pagination.totalPages)}</strong> ({pagination.total} groups)
                            </p>
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
                                    disabled={pagination.page <= 1 || loading}
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                    Previous
                                </Button>
                                <span className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground tabular-nums">
                                    {pagination.page} / {Math.max(1, pagination.totalPages)}
                                </span>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPagination((prev) => ({ ...prev, page: Math.min(Math.max(1, prev.totalPages), prev.page + 1) }))}
                                    disabled={pagination.page >= Math.max(1, pagination.totalPages) || loading}
                                >
                                    Next
                                    <ChevronRight className="w-4 h-4" />
                                </Button>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {zoneTab === 'performance' && (
                <div className="space-y-4">
                    <div className="surface-panel overflow-hidden">
                        {loadingPerformance ? (
                            <div className="p-5">
                                <SkeletonTableRows rows={6} cols={5} />
                            </div>
                        ) : filteredPerformanceRows.length === 0 ? (
                            <div className="p-10 text-center text-muted-foreground">No performance records found.</div>
                        ) : (
                            <>
                                <div className="md:hidden p-3 space-y-3 bg-muted/50/60">
                                    {filteredPerformanceRows.map((row) => {
                                        const score = Number(row.finalScore ?? row.reliabilityScore ?? 0);
                                        const badgeClass = score >= 90 ? 'bg-green-100 text-green-800 border-green-200' : score >= 70 ? 'bg-yellow-100 text-yellow-800 border-yellow-200' : score >= 50 ? 'bg-orange-100 text-orange-800 border-orange-200' : 'bg-red-100 text-red-800 border-red-200';
                                        const badgeLabel = score >= 90 ? 'High Trust' : score >= 70 ? 'Moderate' : score >= 50 ? 'Risk' : 'Critical';
                                        return (
                                            <div key={`perf-mobile-${row.woredaId}`} className="rounded-xl border border-border bg-card text-card-foreground p-3 shadow-sm">
                                                <div className="flex items-start justify-between gap-2">
                                                    <p className="font-semibold text-foreground text-sm leading-5">{row.woredaName}</p>
                                                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badgeClass}`}>{badgeLabel}</span>
                                                </div>
                                                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                                                    <div className="rounded-lg border border-border p-2">
                                                        <p className="text-muted-foreground">{t('pages.zoneAudit.performance.auditedLabel')}</p>
                                                        <p className="mt-0.5 font-semibold text-foreground">{row.totalAudited}</p>
                                                    </div>
                                                    <div className="rounded-lg border border-border p-2">
                                                        <p className="text-muted-foreground">Approved</p>
                                                        <p className="mt-0.5 font-semibold text-emerald-700">{row.approved}</p>
                                                    </div>
                                                    <div className="rounded-lg border border-border p-2">
                                                        <p className="text-muted-foreground">Rejected</p>
                                                        <p className="mt-0.5 font-semibold text-rose-700">{row.rejected}</p>
                                                    </div>
                                                    <div className="rounded-lg border border-border p-2">
                                                        <p className="text-muted-foreground">Final Score</p>
                                                        <p className="mt-0.5 font-semibold text-foreground">{score.toFixed(2)}%</p>
                                                    </div>
                                                </div>
                                                <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                                                    <span>Base: {Number(row.reliabilityScore || 0).toFixed(2)}%</span>
                                                    <span>Compliance: {(Number(row.complianceFactor ?? 1) * 100).toFixed(0)}%</span>
                                                </div>
                                                {row.lowReliabilityAlert && (
                                                    <p className="mt-2 text-[11px] font-medium text-rose-700">Low reliability alert</p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="hidden md:block overflow-x-auto">
                                    <table className="min-w-full text-sm">
                                    <thead className="bg-muted/50 text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3 text-left">Woreda Name</th>
                                            <th className="px-4 py-3 text-left">{t('pages.zoneAudit.performance.totalAudited')}</th>
                                            <th className="px-4 py-3 text-left">Approved</th>
                                            <th className="px-4 py-3 text-left">Rejected</th>
                                            <th className="px-4 py-3 text-left">Base Score</th>
                                            <th className="px-4 py-3 text-left">Compliance</th>
                                            <th className="px-4 py-3 text-left">Final Score</th>
                                            <th className="px-4 py-3 text-left">Confidence Badge</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredPerformanceRows.map((row) => {
                                            const score = Number(row.finalScore ?? row.reliabilityScore ?? 0);
                                            const badgeClass = score >= 90 ? 'bg-green-100 text-green-800 border-green-200' : score >= 70 ? 'bg-yellow-100 text-yellow-800 border-yellow-200' : score >= 50 ? 'bg-orange-100 text-orange-800 border-orange-200' : 'bg-red-100 text-red-800 border-red-200';
                                            const badgeLabel = score >= 90 ? 'High Trust' : score >= 70 ? 'Moderate' : score >= 50 ? 'Risk' : 'Critical';
                                            return (
                                                <tr key={row.woredaId} className="border-t">
                                                    <td className="px-4 py-3 font-medium text-foreground">{row.woredaName}</td>
                                                    <td className="px-4 py-3">{row.totalAudited}</td>
                                                    <td className="px-4 py-3 text-green-700">{row.approved}</td>
                                                    <td className="px-4 py-3 text-red-700">{row.rejected}</td>
                                                    <td className="px-4 py-3">{Number(row.reliabilityScore || 0).toFixed(2)}%</td>
                                                    <td className="px-4 py-3">{(Number(row.complianceFactor ?? 1) * 100).toFixed(0)}%</td>
                                                    <td className="px-4 py-3"><span className="font-semibold">{score.toFixed(2)}%</span>{row.lowReliabilityAlert && <span className="ml-2 text-xs text-red-600 font-medium">Low reliability</span>}</td>
                                                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${badgeClass}`}>{badgeLabel}</span></td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="bg-card text-card-foreground border border-border rounded-xl overflow-hidden">
                        <div className="px-4 py-3 border-b bg-muted/50">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h3 className="font-semibold text-foreground">{t('pages.zoneAudit.performance.approvalCycleMonitoring')}</h3>
                                    {currentCycleWoredas.length > 0 ? (
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            Woreda{currentCycleWoredas.length === 1 ? '' : 's'}:{' '}
                                            <span className="font-medium text-muted-foreground">
                                                {currentCycleWoredas.map((w) => w.woredaName).join(', ')}
                                            </span>
                                        </p>
                                    ) : null}
                                </div>
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <button
                                        className="px-2 py-1 rounded border bg-card text-card-foreground disabled:opacity-50"
                                        onClick={() => setCyclePage((p) => Math.max(1, p - 1))}
                                        disabled={cyclePage <= 1}
                                    >
                                        Prev
                                    </button>
                                    <span>
                                        Page <span className="font-semibold text-foreground">{cyclePage}</span> / {cycleTotalPages}
                                    </span>
                                    <button
                                        className="px-2 py-1 rounded border bg-card text-card-foreground disabled:opacity-50"
                                        onClick={() => setCyclePage((p) => Math.min(cycleTotalPages, p + 1))}
                                        disabled={cyclePage >= cycleTotalPages}
                                    >
                                        Next
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-muted/50 text-muted-foreground">
                                    <tr>
                                        <th className="px-4 py-3 text-left">Woreda</th>
                                        <th className="px-4 py-3 text-left">Template Group</th>
                                        <th className="px-4 py-3 text-left">Cycle Month</th>
                                        <th className="px-4 py-3 text-left">Progress</th>
                                        <th className="px-4 py-3 text-left">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredCycleRows.length === 0 ? (
                                        <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">No cycle records found.</td></tr>
                                    ) : paginatedCycleRows.length === 0 ? (
                                        <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">No cycle records found for this page.</td></tr>
                                    ) : paginatedCycleRows.map((cycle, idx) => {
                                        const prev = idx > 0 ? paginatedCycleRows[idx - 1] : null;
                                        const isNewWoreda = !prev || Number(prev.woredaId) !== Number(cycle.woredaId);
                                        const isNewGroup = isNewWoreda || !prev || Number(prev.groupId) !== Number(cycle.groupId);
                                        const isNewCycle = isNewGroup || !prev || String(prev.cycleMonth) !== String(cycle.cycleMonth);
                                        const progress = Math.min(100, Math.round((cycle.approvalCount / Math.max(1, cycle.requiredApprovals)) * 100));
                                        const rowClass = isNewGroup
                                            ? 'border-t-2 border-border bg-muted/50/40'
                                            : 'border-t';
                                        const groupLabel = String(cycle.groupName || '-');
                                        return (
                                            <tr key={cycle.id} className={rowClass}>
                                                <td className="px-4 py-3">{isNewWoreda ? cycle.woredaName : '\u00A0'}</td>
                                                <td className="px-4 py-3">{isNewGroup ? groupLabel : '\u00A0'}</td>
                                                <td className="px-4 py-3">{isNewCycle ? cycle.cycleMonth : '\u00A0'}</td>
                                                <td className="px-4 py-3">
                                                    <div className="w-40">
                                                        <div className="text-xs text-muted-foreground mb-1">{cycle.approvalCount}/{cycle.requiredApprovals}</div>
                                                        <div className="h-2 bg-muted rounded-full overflow-hidden"><div className="h-full bg-blue-500" style={{ width: `${progress}%` }} /></div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${cycle.status === 'COMPLETED' ? 'bg-green-100 text-green-800 border-green-200' : 'bg-blue-100 text-blue-800 border-blue-200'}`}>{cycle.status}</span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {rejectTarget && (
                <div className="fixed inset-0 bg-background/70 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
                    <div className="surface-panel w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl">
                        <div className="px-5 py-4 border-b border-border/70 bg-muted/30 flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-foreground">{t('pages.zoneAudit.reject.title', { id: rejectTarget.id })}</h3>
                                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">Select defective template columns (multi-select) and provide reason.</p>
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => { setRejectTarget(null); setRejectSelectedColumns([]); setRejectReason(''); }}
                            >
                                <X className="w-4 h-4" />
                            </Button>
                        </div>
                        <div className="p-5 overflow-y-auto">
                            <div className="border border-border rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                                <table className="min-w-full text-sm">
                                    <thead className="bg-muted/40 text-muted-foreground"><tr><th className="px-3 py-2 text-left text-xs font-semibold uppercase">Template Column</th><th className="px-3 py-2 text-left text-xs font-semibold uppercase">Current Value</th></tr></thead>
                                    <tbody>
                                        {rejectColumns.length === 0 ? (
                                            <tr><td colSpan={2} className="px-3 py-6 text-center text-muted-foreground">No template columns found for selection.</td></tr>
                                        ) : rejectColumns.map((col) => {
                                            const selected = rejectSelectedColumns.includes(col.label);
                                            return (
                                                <tr key={col.key} onClick={() => setRejectSelectedColumns((prev) => selected ? prev.filter((v) => v !== col.label) : [...prev, col.label])} className={`border-t border-border/70 cursor-pointer transition-colors ${selected ? 'bg-destructive/10' : 'hover:bg-muted/30'}`}>
                                                    <td className="px-3 py-2 font-medium text-foreground">{col.label}</td>
                                                    <td className="px-3 py-2 text-muted-foreground">{String(col.value ?? '-')}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <p className="mt-2.5 text-xs text-muted-foreground">Selected: <span className="font-semibold text-foreground">{rejectSelectedColumns.length > 0 ? rejectSelectedColumns.join(', ') : 'None'}</span></p>
                            <textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} className="mt-3 w-full min-h-28 rounded-xl border border-input bg-background/80 p-3 text-sm outline-none focus:ring-2 focus:ring-ring/30 focus:border-primary" placeholder={t('pages.zoneAudit.reject.enterReason')} />
                        </div>
                        <div className="mt-auto px-5 py-4 border-t border-border/70 bg-muted/25 flex flex-col sm:flex-row justify-end gap-2">
                            <Button
                                onClick={() => { setRejectTarget(null); setRejectSelectedColumns([]); setRejectReason(''); }}
                                variant="outline"
                                className="w-full sm:w-auto"
                            >
                                Cancel
                            </Button>
                            <HoldToConfirmButton
                                onConfirm={submitReject}
                                disabled={rejectSelectedColumns.length === 0 || !rejectReason.trim() || actingId === rejectTarget.id}
                                variant="destructive"
                                holdDurationMs={800}
                                holdLabel="Keep holding..."
                                className="w-full sm:w-auto"
                            >
                                {actingId === rejectTarget.id ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                {actingId === rejectTarget.id ? 'Submitting...' : 'Hold to Reject'}
                            </HoldToConfirmButton>
                        </div>
                    </div>
                </div>
            )}

            {viewItem && (
                <div className="fixed inset-0 z-50 bg-background/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
                    <div className="surface-panel w-full max-w-[96vw] sm:max-w-3xl max-h-[92vh] sm:max-h-[88vh] overflow-hidden flex flex-col shadow-2xl">
                        <div className="px-5 py-4 border-b border-border/70 bg-muted/30 flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-base sm:text-lg font-bold text-foreground">{t('pages.zoneAudit.details.title', { id: viewItem.id })}</h3>
                                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">Only template-defined fields are displayed.</p>
                            </div>
                            <Button type="button" variant="ghost" size="icon" onClick={() => setViewItem(null)}>
                                <X className="w-4 h-4" />
                            </Button>
                        </div>
                        <div className="px-5 py-5 overflow-y-auto">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                                <div className="border border-border/80 rounded-xl p-3 bg-muted/25"><span className="text-muted-foreground">Woreda:</span> <span className="font-semibold break-words">{viewItem.woredaName || '-'}</span></div>
                                <div className="border border-border/80 rounded-xl p-3 bg-muted/25"><span className="text-muted-foreground">Template:</span> <span className="font-semibold break-words">{viewItem.templateName || '-'}</span></div>
                                <div className="border border-border/80 rounded-xl p-3 bg-muted/25"><span className="text-muted-foreground">Submitted By:</span> <span className="font-semibold break-words">{viewItem.submittedBy?.name || viewItem.submittedBy?.email || '-'}</span></div>
                                <div className="border border-border/80 rounded-xl p-3 bg-muted/25"><span className="text-muted-foreground">Submitted At:</span> <span className="font-semibold break-words tabular-nums">{new Date(viewItem.createdAt).toLocaleString()}</span></div>
                                <div className="border border-border/80 rounded-xl p-3 bg-muted/25"><span className="text-muted-foreground">Status:</span> <span className="font-semibold">{String(viewItem.auditStatus || '-')}</span></div>
                                <div className="border border-border/80 rounded-xl p-3 bg-muted/25"><span className="text-muted-foreground">{t('pages.zoneAudit.details.auditReason')}</span> <span className="font-semibold whitespace-pre-line break-words">{viewItem.auditReason || '-'}</span></div>
                            </div>
                            <div className="mt-4 border border-border/80 rounded-xl p-4 bg-muted/15">
                                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Template Fields</p>
                                {viewColumns.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">No template fields available for display.</p>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-sm">
                                        {viewColumns.map((field) => (
                                            <div key={field.key} className="border border-border/80 rounded-xl p-3 bg-card text-card-foreground">
                                                <span className="text-muted-foreground">{field.label}:</span>{' '}
                                                <span className="font-semibold break-words">{String(field.value ?? '-')}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="px-5 py-4 border-t border-border/70 flex justify-end bg-muted/25">
                            <Button variant="outline" onClick={() => setViewItem(null)} className="w-full sm:w-auto">Close</Button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
};

export default ZoneAudit;
