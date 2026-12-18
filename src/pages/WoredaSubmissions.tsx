import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Eye, Edit3, Send, ChevronDown, ChevronRight, SendHorizontal } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { API_BASE_URL } from '@/services/api';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { MagneticButton, SearchExpand, TapPillGlide, VelocityTilt } from '@/components/motion';
import ModernSelect from '@/components/ModernSelect';

type SubmissionStatus = 'DRAFT' | 'PENDING' | 'PARTIALLY_APPROVED' | 'APPROVED' | 'REJECTED';

interface TemplateOption {
    id: number;
    template_name: string;
}

interface TemplateField {
    id: number;
    field_name: string;
    field_label: string;
    field_type: string;
    is_active?: boolean;
    is_required?: boolean;
    options?: Array<{ id: number; option_value: string }>;
}

interface SubmissionItem {
    id: number;
    templateId?: number;
    templateName?: string;
    title?: string;
    auditStatus: SubmissionStatus;
    createdAt: string;
    auditedAt?: string | null;
    auditedByName?: string | null;
    auditReason?: string | null;
    customFields?: Record<string, unknown>;
    [key: string]: unknown;
}

interface SubmissionGroup {
    key: string;
    templateId: number | null;
    templateName: string;
    status: SubmissionStatus;
    cycle: string;
    rows: SubmissionItem[];
}

interface Pagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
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

const STATUS_STYLES: Record<SubmissionStatus, string> = {
    DRAFT: 'bg-muted text-muted-foreground border-border',
    PENDING: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    PARTIALLY_APPROVED: 'bg-blue-100 text-blue-800 border-blue-200',
    APPROVED: 'bg-green-100 text-green-800 border-green-200',
    REJECTED: 'bg-red-100 text-red-800 border-red-200',
};

const parseApiErrorResponse = async (response: Response, fallbackMessage: string) => {
    try {
        const data = await response.json();
        return data || { error: { message: fallbackMessage } };
    } catch (_error) {
        return { error: { message: fallbackMessage } };
    }
};

const snakeToCamel = (value: string) => value.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

const WoredaSubmissions = () => {
    const { user, token } = useAuth();
    const { handleError, handleSuccess } = useApiErrorHandler();
    const isSuperAdmin = user?.role === 'superadmin';

    const [templates, setTemplates] = useState<TemplateOption[]>([]);
    const [templateFields, setTemplateFields] = useState<TemplateField[]>([]);
    const [showForm, setShowForm] = useState(false);
    const [editingSubmission, setEditingSubmission] = useState<SubmissionItem | null>(null);

    const [formTemplateId, setFormTemplateId] = useState('');
    const [formTitle, setFormTitle] = useState('');
    const [formValues, setFormValues] = useState<Record<string, string>>({});
    const [formAttachments, setFormAttachments] = useState<string[]>([]);

    const [statusTab, setStatusTab] = useState<'ALL' | SubmissionStatus>('ALL');
    const [search, setSearch] = useState('');
    const [zones, setZones] = useState<ZoneOption[]>([]);
    const [woredas, setWoredas] = useState<WoredaOption[]>([]);
    const [zoneFilterId, setZoneFilterId] = useState('');
    const [woredaFilterId, setWoredaFilterId] = useState('');
    const [rows, setRows] = useState<SubmissionItem[]>([]);
    const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: 10, total: 0, totalPages: 0 });
    const [loading, setLoading] = useState(true);
    const [viewItem, setViewItem] = useState<SubmissionItem | null>(null);
    const [actingId, setActingId] = useState<number | null>(null);
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

    const isReadonlyEditing = useMemo(
        () => editingSubmission?.auditStatus === 'APPROVED'
            || editingSubmission?.auditStatus === 'PENDING'
            || editingSubmission?.auditStatus === 'PARTIALLY_APPROVED',
        [editingSubmission]
    );

    const resetForm = () => {
        setEditingSubmission(null);
        setFormTemplateId('');
        setFormTitle('');
        setFormValues({});
        setFormAttachments([]);
        setTemplateFields([]);
    };

    const fetchTemplates = useCallback(async () => {
        try {
            if (!token) return;
            const response = await fetch(`${API_BASE_URL}/form-templates/active`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) return;
            const data = await response.json();
            if (data.success) setTemplates(data.data || []);
        } catch (_error) {
            // Non-blocking
        }
    }, [token]);

    const fetchTemplateFields = useCallback(async (templateId: string) => {
        if (!token || !templateId) {
            setTemplateFields([]);
            return;
        }
        try {
            const response = await fetch(`${API_BASE_URL}/form-templates/${templateId}/fields`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!response.ok) {
                setTemplateFields([]);
                return;
            }
            const data = await response.json();
            if (data.success) {
                const activeFields = (data.data || []).filter((f: TemplateField) => f.is_active !== false);
                setTemplateFields(activeFields);
            }
        } catch (_error) {
            setTemplateFields([]);
        }
    }, [token]);

    const fetchRows = useCallback(async (page = pagination.page) => {
        try {
            if (!token) return;
            setLoading(true);

            const params = new URLSearchParams();
            params.append('page', String(page));
            params.append('limit', String(pagination.limit));
            if (statusTab !== 'ALL') params.append('status', statusTab);
            if (search.trim()) params.append('search', search.trim());
            if (isSuperAdmin && zoneFilterId) params.append('zoneId', zoneFilterId);
            if (isSuperAdmin && woredaFilterId) params.append('woredaId', woredaFilterId);

            const response = await fetch(`${API_BASE_URL}/woreda/submissions?${params.toString()}`, {
                headers: { Authorization: `Bearer ${token}` },
            });

            if (!response.ok) {
                const err = await parseApiErrorResponse(response, 'Failed to load submissions');
                handleError(err, 'Failed to load submissions');
                return;
            }

            const data = await response.json();
            if (data.success) {
                setRows(data.data || []);
                setPagination(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 0 });
            }
        } catch (error) {
            handleError(error, 'Failed to load submissions');
        } finally {
            setLoading(false);
        }
    }, [token, pagination.page, pagination.limit, statusTab, search, isSuperAdmin, zoneFilterId, woredaFilterId, handleError]);

    const fetchUnits = useCallback(async () => {
        if (!token || !isSuperAdmin) return;
        try {
            const response = await fetch(`${API_BASE_URL}/organization/units`, {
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
    }, [token, isSuperAdmin]);

    useEffect(() => {
        if (!token) return;
        fetchTemplates();
    }, [token, fetchTemplates]);

    useEffect(() => {
        setPagination((prev) => ({ ...prev, page: 1 }));
    }, [statusTab, search, zoneFilterId, woredaFilterId]);

    useEffect(() => {
        fetchRows(pagination.page);
    }, [fetchRows, pagination.page]);

    useEffect(() => {
        fetchTemplateFields(formTemplateId);
    }, [formTemplateId, fetchTemplateFields]);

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

    const openCreate = () => {
        resetForm();
        setShowForm(true);
    };

    const mapSubmissionToForm = async (item: SubmissionItem) => {
        setEditingSubmission(item);
        setFormTemplateId(String(item.templateId || ''));
        setFormTitle(String(item.title || ''));
        const nextValues: Record<string, string> = {};

        if (item.templateId) {
            await fetchTemplateFields(String(item.templateId));
            const fieldsResponse = await fetch(`${API_BASE_URL}/form-templates/${item.templateId}/fields`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            const fieldsData = await fieldsResponse.json();
            const fields: TemplateField[] = fieldsData.success ? (fieldsData.data || []) : [];

            fields.forEach((field) => {
                const snake = field.field_name;
                const camel = snakeToCamel(snake);
                const custom = item.customFields || {};
                const value = item[camel] ?? item[snake] ?? custom[camel] ?? custom[snake] ?? '';
                nextValues[snake] = value === null || value === undefined ? '' : String(value);
            });
        }

        setFormValues(nextValues);
        setFormAttachments(Array.isArray(item.attachments) ? item.attachments.map(String) : []);
        setShowForm(true);
    };

    const collectSubmissionPayload = () => {
        const data: Record<string, unknown> = {};
        templateFields.forEach((field) => {
            const v = formValues[field.field_name];
            if (v !== undefined) data[field.field_name] = v;
        });
        return {
            templateId: Number(formTemplateId),
            title: formTitle,
            data,
            attachments: formAttachments,
        };
    };

    const saveDraft = async () => {
        try {
            if (!token) return;
            if (!formTemplateId) {
                handleError({ error: { message: 'Template is required' } }, 'Validation error');
                return;
            }
            setActingId(editingSubmission?.id || -1);
            const payload = collectSubmissionPayload();

            const response = editingSubmission
                ? await fetch(`${API_BASE_URL}/woreda/submission/${editingSubmission.id}`, {
                    method: 'PUT',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                })
                : await fetch(`${API_BASE_URL}/woreda/submission`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...payload, saveAsDraft: true }),
                });

            if (!response.ok) {
                const err = await parseApiErrorResponse(response, 'Failed to save draft');
                handleError(err, 'Failed to save draft');
                return;
            }

            handleSuccess('Draft saved successfully');
            setShowForm(false);
            resetForm();
            fetchRows(1);
        } catch (error) {
            handleError(error, 'Failed to save draft');
        } finally {
            setActingId(null);
        }
    };

    const submitForAudit = async () => {
        try {
            if (!token) return;
            if (!formTemplateId) {
                handleError({ error: { message: 'Template is required' } }, 'Validation error');
                return;
            }
            setActingId(editingSubmission?.id || -2);
            const payload = collectSubmissionPayload();

            let response: Response;
            if (editingSubmission?.auditStatus === 'REJECTED') {
                response = await fetch(`${API_BASE_URL}/woreda/resubmit/${editingSubmission.id}`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
            } else if (editingSubmission) {
                response = await fetch(`${API_BASE_URL}/woreda/submission/${editingSubmission.id}`, {
                    method: 'PUT',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
            } else {
                response = await fetch(`${API_BASE_URL}/woreda/submission`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...payload, saveAsDraft: false }),
                });
            }

            if (!response.ok) {
                const err = await parseApiErrorResponse(response, 'Failed to submit for audit');
                handleError(err, 'Failed to submit for audit');
                return;
            }

            handleSuccess(editingSubmission?.auditStatus === 'REJECTED' ? 'Submission resubmitted for audit' : 'Submission sent for audit');
            setShowForm(false);
            resetForm();
            fetchRows(1);
        } catch (error) {
            handleError(error, 'Failed to submit for audit');
        } finally {
            setActingId(null);
        }
    };

    const stats = useMemo(() => {
        const result = { total: rows.length, draft: 0, pending: 0, partiallyApproved: 0, approved: 0, rejected: 0 };
        rows.forEach((r) => {
            if (r.auditStatus === 'DRAFT') result.draft += 1;
            if (r.auditStatus === 'PENDING') result.pending += 1;
            if (r.auditStatus === 'PARTIALLY_APPROVED') result.partiallyApproved += 1;
            if (r.auditStatus === 'APPROVED') result.approved += 1;
            if (r.auditStatus === 'REJECTED') result.rejected += 1;
        });
        return result;
    }, [rows]);

    const groupedRows = useMemo<SubmissionGroup[]>(() => {
        const map = new Map<string, SubmissionGroup>();
        for (const row of rows) {
            const templateId = row.templateId ? Number(row.templateId) : null;
            const templateName = String(row.templateName || 'Unknown Template');
            const cycle = String(row.approvalCycleMonth || '-');
            const status = row.auditStatus;
            const key = `${status}::${templateId || 'none'}::${cycle}`;
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    templateId,
                    templateName,
                    status,
                    cycle,
                    rows: [],
                });
            }
            map.get(key)!.rows.push(row);
        }
        return Array.from(map.values()).sort((a, b) => b.rows.length - a.rows.length);
    }, [rows]);

    if (!['woreda_admin', 'superadmin'].includes(user?.role || '')) {
        return <div className="text-center py-10 text-muted-foreground">This page is only available for Woreda Admin and Super Admin.</div>;
    }

    return (
        <div className="space-y-5 sm:space-y-6">
            <PageHeader
                title="Woreda Submission Dashboard"
                subtitle="Submit data, track audit outcomes, and resubmit rejected records."
                icon={<SendHorizontal className="w-5 h-5" />}
                actions={
                    !isSuperAdmin ? (
                        <MagneticButton onClick={openCreate}>
                            <Plus className="w-4 h-4" />
                            Create New Submission
                        </MagneticButton>
                    ) : null
                }
            />

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                <VelocityTilt maxTilt={5} className="surface-panel p-3.5"><p className="text-xs text-muted-foreground">Total</p><p className="text-xl font-bold mt-0.5">{stats.total}</p></VelocityTilt>
                <VelocityTilt maxTilt={5} className="surface-panel p-3.5"><p className="text-xs text-muted-foreground">Draft</p><p className="text-xl font-bold mt-0.5">{stats.draft}</p></VelocityTilt>
                <VelocityTilt maxTilt={5} className="surface-panel p-3.5"><p className="text-xs text-muted-foreground">Pending</p><p className="text-xl font-bold mt-0.5">{stats.pending}</p></VelocityTilt>
                <VelocityTilt maxTilt={5} className="surface-panel p-3.5"><p className="text-xs text-muted-foreground">Partially Approved</p><p className="text-xl font-bold text-primary mt-0.5">{stats.partiallyApproved}</p></VelocityTilt>
                <VelocityTilt maxTilt={5} className="surface-panel p-3.5"><p className="text-xs text-muted-foreground">Approved</p><p className="text-xl font-bold text-success mt-0.5">{stats.approved}</p></VelocityTilt>
                <VelocityTilt maxTilt={5} className="surface-panel p-3.5"><p className="text-xs text-muted-foreground">Rejected</p><p className="text-xl font-bold text-destructive mt-0.5">{stats.rejected}</p></VelocityTilt>
            </div>

            <div className="surface-panel p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <TapPillGlide
                        size="sm"
                        value={statusTab}
                        onChange={(next) => setStatusTab(next as SubmissionStatus | 'ALL')}
                        items={(['ALL', 'DRAFT', 'PENDING', 'PARTIALLY_APPROVED', 'APPROVED', 'REJECTED'] as const).map((tab) => ({
                            value: tab,
                            label: tab.replace('_', ' '),
                        }))}
                    />
                    <SearchExpand
                        value={search}
                        onChange={setSearch}
                        placeholder="Search by ID, title, template"
                        expandedWidthClass="w-full sm:w-64"
                    />
                </div>
                {isSuperAdmin && (
                    <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-medium text-muted-foreground">Zone</label>
                            <ModernSelect
                                value={zoneFilterId}
                                onChange={setZoneFilterId}
                                hideIcon
                                className="mt-1"
                                placeholder="All Zones"
                                options={[
                                    { id: '', label: 'All Zones' },
                                    ...zones.map((zone) => ({ id: String(zone.id), label: zone.name })),
                                ]}
                            />
                        </div>
                        <div>
                            <label className="text-xs font-medium text-muted-foreground">Woreda</label>
                            <ModernSelect
                                value={woredaFilterId}
                                onChange={setWoredaFilterId}
                                hideIcon
                                className="mt-1"
                                placeholder="All Woredas"
                                options={[
                                    { id: '', label: 'All Woredas' },
                                    ...woredas
                                        .filter((w) => !zoneFilterId || Number(w.zone_id) === Number(zoneFilterId))
                                        .map((woreda) => ({ id: String(woreda.id), label: woreda.name })),
                                ]}
                            />
                        </div>
                    </div>
                )}

                <div className="mt-4 border rounded-lg overflow-hidden">
                    {loading ? (
                        <div className="p-10 text-center text-muted-foreground">Loading submissions...</div>
                    ) : rows.length === 0 ? (
                        <div className="p-10 text-center text-muted-foreground">No submissions found.</div>
                    ) : (
                        <>
                        <div className="md:hidden p-3 space-y-3">
                            {rows.map((item) => (
                                <div key={`mobile-${item.id}`} className="rounded-xl border border-border p-3 bg-card text-card-foreground shadow-sm">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-semibold text-foreground">#{item.id} {item.title || '-'}</p>
                                            <p className="text-xs text-muted-foreground mt-0.5">{item.templateName || '-'}</p>
                                            <p className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</p>
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${STATUS_STYLES[item.auditStatus]}`}>{item.auditStatus}</span>
                                    </div>
                                    <div className="mt-2 text-xs text-muted-foreground">
                                        v{item.versionNo || 1}
                                        {(Number(item.versionNo || 1) > 1 || !!item.parentSubmissionId) && (
                                            <span className="ml-2 px-1.5 py-0.5 rounded-full border text-[10px] font-semibold bg-indigo-100 text-indigo-800 border-indigo-200">Resubmitted</span>
                                        )}
                                    </div>
                                    {item.auditStatus === 'REJECTED' && (
                                        <div className="mt-2 border border-red-200 bg-red-50 text-red-700 rounded p-2 whitespace-pre-line text-xs">
                                            {item.auditReason || 'Rejected'}
                                        </div>
                                    )}
                                    {item.auditStatus === 'PARTIALLY_APPROVED' && (
                                        <div className="mt-2 text-xs text-blue-700">Partially approved ({item.approvalProgress || 0}/{item.requiredApprovalsPerPeriod || 1})</div>
                                    )}
                                    <div className="mt-3 flex gap-2">
                                        <button onClick={() => setViewItem(item)} className="flex-1 px-2.5 py-1.5 rounded border text-muted-foreground bg-card text-card-foreground hover:bg-muted/50 text-xs font-medium">View</button>
                                        {!isSuperAdmin && (item.auditStatus === 'DRAFT' || item.auditStatus === 'REJECTED') && (
                                            <button onClick={() => mapSubmissionToForm(item)} className="flex-1 px-2.5 py-1.5 rounded border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 text-xs font-medium">
                                                {item.auditStatus === 'REJECTED' ? 'Edit & Resubmit' : 'Edit Draft'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="hidden md:block overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead className="bg-muted/50 text-muted-foreground">
                                    <tr>
                                        <th className="px-4 py-3 text-left"></th>
                                        <th className="px-4 py-3 text-left">Template</th>
                                        <th className="px-4 py-3 text-left">Status</th>
                                        <th className="px-4 py-3 text-left">Cycle</th>
                                        <th className="px-4 py-3 text-left">Records</th>
                                        <th className="px-4 py-3 text-left">Latest Submission</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {groupedRows.flatMap((group) => {
                                        const isOpen = !!expandedGroups[group.key];
                                        const latest = group.rows.reduce((acc, cur) => (new Date(cur.createdAt).getTime() > new Date(acc.createdAt).getTime() ? cur : acc), group.rows[0]);
                                        return [
                                            <tr key={`g-${group.key}`} className="border-t bg-muted/50/70">
                                                <td className="px-4 py-3">
                                                    <button onClick={() => setExpandedGroups((prev) => ({ ...prev, [group.key]: !isOpen }))} className="rounded border bg-card text-card-foreground p-1">
                                                        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                                    </button>
                                                </td>
                                                <td className="px-4 py-3 font-semibold text-foreground">{group.templateName}</td>
                                                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${STATUS_STYLES[group.status]}`}>{group.status}</span></td>
                                                <td className="px-4 py-3">{group.cycle}</td>
                                                <td className="px-4 py-3">{group.rows.length}</td>
                                                <td className="px-4 py-3">{new Date(latest.createdAt).toLocaleString()}</td>
                                            </tr>,
                                            ...(isOpen ? group.rows.map((item) => (
                                                <tr key={item.id} className="border-t">
                                                    <td className="px-4 py-3"></td>
                                                    <td className="px-4 py-3">
                                                        <div className="font-medium text-foreground">#{item.id} {item.title || '-'}</div>
                                                        <div className="text-xs text-muted-foreground mt-0.5">v{item.versionNo || 1}</div>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${STATUS_STYLES[item.auditStatus]}`}>{item.auditStatus}</span>
                                                            {(Number(item.versionNo || 1) > 1 || !!item.parentSubmissionId) && (
                                                                <span className="px-2 py-0.5 rounded-full border text-xs font-semibold bg-indigo-100 text-indigo-800 border-indigo-200">Resubmitted</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3">{item.approvalCycleMonth || '-'}</td>
                                                    <td className="px-4 py-3">
                                                        {item.auditStatus === 'PARTIALLY_APPROVED' ? (
                                                            <span className="text-blue-700">({item.approvalProgress || 0}/{item.requiredApprovalsPerPeriod || 1})</span>
                                                        ) : '-'}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex flex-wrap gap-2">
                                                            <button onClick={() => setViewItem(item)} className="px-2.5 py-1.5 rounded border text-muted-foreground bg-card text-card-foreground hover:bg-muted/50 flex items-center gap-1"><Eye className="w-3.5 h-3.5" />View</button>
                                                            {!isSuperAdmin && (item.auditStatus === 'DRAFT' || item.auditStatus === 'REJECTED') && (
                                                                <button onClick={() => mapSubmissionToForm(item)} className="px-2.5 py-1.5 rounded border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 flex items-center gap-1"><Edit3 className="w-3.5 h-3.5" />{item.auditStatus === 'REJECTED' ? 'Edit & Resubmit' : 'Edit Draft'}</button>
                                                            )}
                                                        </div>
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

                    <div className="border-t p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <p className="text-xs text-muted-foreground">Page {pagination.page} of {Math.max(1, pagination.totalPages)} ({pagination.total} records)</p>
                        <div className="flex items-center gap-2">
                            <button onClick={() => setPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))} disabled={pagination.page <= 1 || loading} className="px-3 py-1.5 text-sm rounded border disabled:opacity-50">Previous</button>
                            <button onClick={() => setPagination((prev) => ({ ...prev, page: Math.min(Math.max(1, prev.totalPages), prev.page + 1) }))} disabled={pagination.page >= Math.max(1, pagination.totalPages) || loading} className="px-3 py-1.5 text-sm rounded border disabled:opacity-50">Next</button>
                        </div>
                    </div>
                </div>
            </div>

            {showForm && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-2 sm:p-4">
                    <div className="bg-card text-card-foreground rounded-xl shadow-xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col">
                        <div className="p-4 sm:p-5 border-b border-border">
                            <h3 className="text-base sm:text-lg font-semibold">{editingSubmission ? (editingSubmission.auditStatus === 'REJECTED' ? 'Edit & Resubmit' : 'Edit Draft') : 'Create New Submission'}</h3>
                            <p className="text-xs sm:text-sm text-muted-foreground mt-1">Pending, partially approved, and approved submissions are read-only.</p>
                        </div>
                        <div className="p-4 sm:p-5 overflow-y-auto">

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-medium text-muted-foreground">Template</label>
                                <ModernSelect
                                    value={formTemplateId}
                                    onChange={setFormTemplateId}
                                    disabled={!!editingSubmission}
                                    hideIcon
                                    className="mt-1"
                                    placeholder="Select template"
                                    options={[
                                        { id: '', label: 'Select template' },
                                        ...templates.map((t) => ({ id: String(t.id), label: t.template_name })),
                                    ]}
                                />
                            </div>
                            <div>
                                <label className="text-xs font-medium text-muted-foreground">Title (optional)</label>
                                <input
                                    value={formTitle}
                                    onChange={(e) => setFormTitle(e.target.value)}
                                    disabled={isReadonlyEditing}
                                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm disabled:bg-muted"
                                />
                            </div>
                        </div>

                        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                            {templateFields.map((field) => {
                                const val = formValues[field.field_name] || '';
                                const disabled = isReadonlyEditing;
                                const onValue = (v: string) => setFormValues((prev) => ({ ...prev, [field.field_name]: v }));

                                return (
                                    <div key={field.id}>
                                        <label className="text-xs font-medium text-muted-foreground">{field.field_label}{field.is_required ? ' *' : ''}</label>
                                        {field.field_type === 'dropdown' ? (
                                            <ModernSelect
                                                value={val}
                                                onChange={onValue}
                                                disabled={disabled}
                                                hideIcon
                                                className="mt-1"
                                                placeholder="Select..."
                                                options={[
                                                    { id: '', label: 'Select...' },
                                                    ...(field.options || []).map((o) => ({ id: o.option_value, label: o.option_value })),
                                                ]}
                                            />
                                        ) : (
                                            <input
                                                type={field.field_type === 'number' ? 'number' : 'text'}
                                                value={val}
                                                onChange={(e) => onValue(e.target.value)}
                                                disabled={disabled}
                                                className="mt-1 w-full border rounded-lg px-3 py-2 text-sm disabled:bg-muted"
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="mt-4">
                            <label className="text-xs font-medium text-muted-foreground">Attachments (optional, filenames only)</label>
                            <input
                                type="file"
                                multiple
                                disabled={isReadonlyEditing}
                                onChange={(e) => {
                                    const names = Array.from(e.target.files || []).map((f) => f.name);
                                    setFormAttachments(names);
                                }}
                                className="mt-1 w-full border rounded-lg px-3 py-2 text-sm disabled:bg-muted"
                            />
                            {formAttachments.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{formAttachments.join(', ')}</p>}
                        </div>

                        </div>
                        <div className="mt-auto p-4 sm:p-5 border-t border-border flex flex-col sm:flex-row justify-end gap-2">
                            <Button onClick={() => { setShowForm(false); resetForm(); }} variant="outline" className="w-full sm:w-auto">Cancel</Button>
                            {!isReadonlyEditing && (
                                <>
                                    <Button onClick={saveDraft} disabled={actingId !== null} variant="secondary" className="w-full sm:w-auto">Save Draft</Button>
                                    <Button onClick={submitForAudit} disabled={actingId !== null} className="w-full sm:w-auto"><Send className="w-4 h-4" />Submit for Audit</Button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {viewItem && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-2 sm:p-4">
                    <div className="bg-card text-card-foreground rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col">
                        <div className="p-4 sm:p-5 border-b border-border">
                            <h3 className="text-base sm:text-lg font-semibold">Submission #{viewItem.id}</h3>
                        </div>
                        <div className="p-4 sm:p-5 overflow-y-auto">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                            <div className="border rounded-lg p-3"><span className="text-muted-foreground">Title:</span> <span className="font-medium">{viewItem.title || '-'}</span></div>
                            <div className="border rounded-lg p-3"><span className="text-muted-foreground">Template:</span> <span className="font-medium">{viewItem.templateName || '-'}</span></div>
                            <div className="border rounded-lg p-3"><span className="text-muted-foreground">Status:</span> <span className="font-medium">{viewItem.auditStatus}</span></div>
                            <div className="border rounded-lg p-3"><span className="text-muted-foreground">Created:</span> <span className="font-medium">{new Date(viewItem.createdAt).toLocaleString()}</span></div>
                        </div>
                        {viewItem.auditStatus === 'REJECTED' && (
                            <div className="mt-4 border border-red-200 bg-red-50 text-red-700 rounded p-3 whitespace-pre-line">{viewItem.auditReason || 'Rejected'}</div>
                        )}
                        </div>
                        <div className="p-4 sm:p-5 border-t border-border flex justify-end">
                            <Button onClick={() => setViewItem(null)} className="w-full sm:w-auto">Close</Button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default WoredaSubmissions;
