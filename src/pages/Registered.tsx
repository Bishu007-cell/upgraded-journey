import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, isValid, parseISO } from 'date-fns';
import { Search, Download, Trash2, Eye, Edit2, RefreshCw, ChevronLeft, ChevronRight, Filter, Users, GraduationCap, Layout, Briefcase, ArrowUpDown, ChevronDown, ChevronUp, Calendar, SlidersHorizontal, Plus, X, Layers, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import ViewModal from '@/components/ViewModal';
import EditModal from '@/components/EditModal';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import ModernSelect from '@/components/ModernSelect';
import { DatePicker } from '@/components/DatePicker';
import { registeredApi } from '@/features/registered/api';
import { getInitialRegisteredState, usePersistRegisteredState } from '@/features/registered/state';
import type { FormField, FormTemplate, Registration, TemplateGroup, Woreda } from '@/features/registered/types';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import {
    HoldToConfirmButton,
    OriginAwareMenu,
    SearchExpand,
    SkeletonHandoff,
    SkeletonTableRows,
    VelocityTilt,
} from '@/components/motion';

// Helper to convert snake_case to camelCase
const snakeToCamel = (str: string): string => {
    return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
};

const formatTableCell = (value: unknown, maxWords = 8): string => {
    if (value === undefined || value === null) return '-';

    const text = String(value).trim();
    if (!text) return '-';

    const words = text.split(/\s+/);
    if (words.length <= maxWords) return text;

    return `${words.slice(0, maxWords).join(' ')}...`;
};

const dateInputClassName =
    'form-input w-full border-border focus:border-slate-500 focus:ring-2 focus:ring-slate-200 transition-all';

const sanitizeTemplateFieldLabel = (label: string): string => {
    return label.replace(/\s0$/, '').trim();
};

const getNumberSuffix = (field: FormField): string => {
    const raw = field.number_config;
    if (!raw) return '';
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return typeof parsed?.suffix === 'string' ? parsed.suffix.trim() : '';
        } catch (_err) {
            return '';
        }
    }
    return typeof raw?.suffix === 'string' ? raw.suffix.trim() : '';
};

const withNumberSuffix = (field: FormField, value: unknown): unknown => {
    if (field.field_type !== 'number') return value;
    if (value === undefined || value === null || value === '') return value;
    const suffix = getNumberSuffix(field);
    if (!suffix) return value;
    return `${value} ${suffix}`;
};

const getFieldDisplayLabel = (field: FormField): string => {
    const baseLabel = sanitizeTemplateFieldLabel(field.field_label);
    if (field.field_type !== 'number') return baseLabel;
    const suffix = getNumberSuffix(field);
    return suffix ? `${baseLabel} (${suffix})` : baseLabel;
};

const getNumberGroupMeta = (field: FormField): { parentLabel: string; childLabel: string } | null => {
    if (field.field_type !== 'number' || !field.field_label.includes(' - ')) return null;
    const [parentRaw, ...childParts] = field.field_label.split(' - ');
    const parentLabel = parentRaw?.trim();
    const childLabel = childParts.join(' - ').trim();
    if (!parentLabel || !childLabel) return null;
    return { parentLabel, childLabel };
};

type RegisteredTableField =
    { id: string; field: FormField; label: string; parentLabel?: string; childLabel?: string };

interface RegisteredHeaderGroup {
    id: string;
    label: string;
    isGrouped: boolean;
    columns: RegisteredTableField[];
}

const getChildDisplayLabel = (field: FormField, childLabel: string): string => {
    const suffix = getNumberSuffix(field);
    return suffix ? `${childLabel} (${suffix})` : childLabel;
};

const Registered = () => {
    const { t } = useTranslation();
    const MAX_TABLE_COLUMNS = 12;
    const BASE_FIXED_TABLE_COLUMNS = 3; // Select + No. + Actions
    const initialState = getInitialRegisteredState();
    const staticTableRows = 10;
    const navigate = useNavigate();
    const [registrations, setRegistrations] = useState<Registration[]>([]);
    const [templates, setTemplates] = useState<FormTemplate[]>([]);
    const [templateFields, setTemplateFields] = useState<FormField[]>([]);
    const [detectedFields, setDetectedFields] = useState<FormField[]>([]); // Fields detected from actual data
    const [loading, setLoading] = useState(true);
    const [fieldsLoading, setFieldsLoading] = useState(false);
    const [search, setSearch] = useState(initialState?.search || '');
    const [dynamicFilters, setDynamicFilters] = useState<Record<string, string>>(initialState?.dynamicFilters || {});
    const [templateFilter, setTemplateFilter] = useState(initialState?.templateFilter || '');
    const [groupFilter, setGroupFilter] = useState(initialState?.groupFilter || '');
    const [auditStatusFilter, setAuditStatusFilter] = useState(initialState?.auditStatusFilter || '');
    const [woredaFilter, setWoredaFilter] = useState(initialState?.woredaFilter || '');
    const [startDate, setStartDate] = useState(initialState?.startDate || '');
    const [endDate, setEndDate] = useState(initialState?.endDate || '');
    const [sortBy, setSortBy] = useState(initialState?.sortBy || 'date_desc'); // date_desc, date_asc, name_asc, name_desc
    const [page, setPage] = useState<number>(Number(initialState?.page) > 0 ? Number(initialState.page) : 1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);
    const [limit, setLimit] = useState<number>([10, 25, 50, 100].includes(Number(initialState?.limit)) ? Number(initialState.limit) : 10);
    const [users, setUsers] = useState<any[]>([]);
    const [templateGroups, setTemplateGroups] = useState<TemplateGroup[]>([]);
    const [woredas, setWoredas] = useState<Woreda[]>([]);
    const [userFilter, setUserFilter] = useState(initialState?.userFilter || '');
    const { user } = useAuth();
    const isSuperAdmin = user?.role === 'superadmin';
    const isWoredaAdmin = user?.role === 'woreda_admin';
    const currentZoneId = Number((user as any)?.zone_id ?? (user as any)?.zoneId ?? 0);
    const currentWoredaId = Number((user as any)?.woreda_id ?? (user as any)?.woredaId ?? 0);
    const currentDepartmentId = Number((user as any)?.department_id ?? (user as any)?.departmentId ?? 0);
    const [viewModalOpen, setViewModalOpen] = useState(false);
    const [editModalOpen, setEditModalOpen] = useState(false);
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [selectedRegistration, setSelectedRegistration] = useState<Registration | null>(null);
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [dynamicSort, setDynamicSort] = useState<{ fieldName: string; direction: 'asc' | 'desc' } | null>(null);
    const [dynamicColumnPage, setDynamicColumnPage] = useState(0);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [filtersExpanded, setFiltersExpanded] = useState(false);
    const { handleError, handleSuccess } = useApiErrorHandler();

    const parseDateValue = (value: string): Date | undefined => {
        if (!value) return undefined;
        const parsed = parseISO(value);
        return isValid(parsed) ? parsed : undefined;
    };

    const formatDateValue = (date: Date | undefined): string => {
        return date && isValid(date) ? format(date, 'yyyy-MM-dd') : '';
    };
    const isAdmin = user?.role === 'admin';
    const isZoneAdmin = user?.role === 'zone_admin';
    const showStatusColumn = isAdmin || isSuperAdmin;
    const showWoredaColumn = isSuperAdmin || isAdmin || isZoneAdmin;
    const fixedTableColumns = BASE_FIXED_TABLE_COLUMNS + (showWoredaColumn ? 1 : 0);
    const dynamicColumnsPerView = Math.max(1, MAX_TABLE_COLUMNS - fixedTableColumns);
    const woredaNameById = useMemo(
        () => new Map(woredas.map((w) => [Number(w.id), w.name])),
        [woredas]
    );
    const userWoredaIdByUserId = useMemo(
        () => new Map(users.map((u) => [Number(u.id), Number(u.woreda_id ?? u.woredaId ?? 0)])),
        [users]
    );
    const getWoredaName = (reg: Registration): string => {
        const directName = (reg as any).woredaName
            ?? (reg as any).woreda_name
            ?? (reg as any).woreda?.name
            ?? (reg as any).woreda?.woreda_name;
        if (directName) return String(directName);

        let woredaId = Number((reg as any).woredaId ?? (reg as any).woreda_id ?? 0);
        if (!woredaId) {
            const creatorId = Number((reg as any).createdBy ?? (reg as any).created_by ?? 0);
            if (creatorId) {
                woredaId = Number(userWoredaIdByUserId.get(creatorId) ?? 0);
            }
        }
        if (!woredaId) return '-';
        return woredaNameById.get(woredaId) || '-';
    };
    const canMutateRegistration = (reg: Registration) => {
        const creatorId = Number((reg as any).createdBy ?? (reg as any).created_by ?? 0);
        if (isAdmin) return false;
        if (isZoneAdmin) return creatorId === Number(user?.id);
        return true;
    };
    const canEditRegistration = (reg: Registration) => {
        if (!canMutateRegistration(reg)) return false;
        if (!isWoredaAdmin) return true;
        return String((reg as any).auditStatus || '').toUpperCase() === 'PENDING';
    };
    const canDeleteRegistration = (reg: Registration) => {
        if (!canMutateRegistration(reg)) return false;
        if (!isWoredaAdmin) return true;
        return String((reg as any).auditStatus || '').toUpperCase() === 'PENDING';
    };
    const mobileTemplateFields = useMemo(() => templateFields.slice(0, 2), [templateFields]);
    const scopedGroups = useMemo(() => {
        if (!isWoredaAdmin) return templateGroups;
        return templateGroups.filter((g: any) => {
            const gZoneId = Number(g.zone_id || 0);
            const gWoredaId = Number(g.woreda_id || 0);
            const gDeptId = Number(g.department_id || 0);
            if (currentZoneId > 0 && gZoneId > 0 && gZoneId !== currentZoneId) return false;
            if (currentWoredaId > 0 && gWoredaId > 0 && gWoredaId !== currentWoredaId) return false;
            if (currentDepartmentId > 0 && gDeptId > 0 && gDeptId !== currentDepartmentId) return false;
            return true;
        });
    }, [templateGroups, isWoredaAdmin, currentZoneId, currentWoredaId, currentDepartmentId]);
    const scopedTemplates = useMemo(() => {
        if (!isWoredaAdmin) return templates;
        return templates.filter((t: any) => {
            const tZoneId = Number(t.zone_id || 0);
            const tWoredaId = Number(t.woreda_id || 0);
            const tDeptId = Number(t.department_id || 0);
            if (currentZoneId > 0 && tZoneId > 0 && tZoneId !== currentZoneId) return false;
            if (currentDepartmentId > 0 && tDeptId > 0 && tDeptId !== currentDepartmentId) return false;
            if (currentWoredaId > 0 && tWoredaId > 0 && tWoredaId !== currentWoredaId) return false;
            return true;
        });
    }, [templates, isWoredaAdmin, currentZoneId, currentWoredaId, currentDepartmentId]);
    const filteredTemplates = useMemo(
        () => groupFilter
            ? scopedTemplates.filter((t) => Number(t.group_id || 0) === Number(groupFilter))
            : [],
        [scopedTemplates, groupFilter]
    );
    const availableGroups = useMemo(() => {
        return scopedGroups
            .map((g) => ({ id: String(g.id), label: g.group_name }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [scopedGroups]);
    const templateOptions = useMemo(
        () => filteredTemplates.map((t) => ({
            id: t.id,
            label: t.template_name || `Template #${t.id}`,
        })),
        [filteredTemplates]
    );
    const groupLabelById = useMemo(() => {
        const m = new Map<string, string>();
        availableGroups.forEach((g) => m.set(String(g.id), g.label));
        return m;
    }, [availableGroups]);
    const templateLabelById = useMemo(() => {
        const m = new Map<string, string>();
        scopedTemplates.forEach((t) => m.set(String(t.id), t.template_name || `Template #${t.id}`));
        return m;
    }, [scopedTemplates]);
    const registeredHeaderGroups = useMemo<RegisteredHeaderGroup[]>(() => {
        const groups: RegisteredHeaderGroup[] = [];
        const groupedIndex = new Map<string, number>();

        templateFields.forEach((field) => {
            const groupMeta = getNumberGroupMeta(field);
            if (!groupMeta) {
                groups.push({
                    id: `single-${field.id}`,
                    label: getFieldDisplayLabel(field),
                    isGrouped: false,
                    columns: [{ id: `single-col-${field.id}`, field, label: getFieldDisplayLabel(field) }],
                });
                return;
            }

            const existingIndex = groupedIndex.get(groupMeta.parentLabel);
            if (existingIndex !== undefined) {
                groups[existingIndex].columns.push({
                    id: `group-col-${field.id}`,
                    field,
                    label: getChildDisplayLabel(field, groupMeta.childLabel),
                    parentLabel: groupMeta.parentLabel,
                    childLabel: groupMeta.childLabel,
                });
                return;
            }

            groups.push({
                id: `group-${groupMeta.parentLabel}`,
                label: groupMeta.parentLabel,
                isGrouped: true,
                columns: [{
                    id: `group-col-${field.id}`,
                    field,
                    label: getChildDisplayLabel(field, groupMeta.childLabel),
                    parentLabel: groupMeta.parentLabel,
                    childLabel: groupMeta.childLabel,
                }],
            });
            groupedIndex.set(groupMeta.parentLabel, groups.length - 1);
        });

        return groups;
    }, [templateFields]);

    const registeredTableFields = useMemo(
        () => registeredHeaderGroups.flatMap((g) => g.columns),
        [registeredHeaderGroups]
    );
    const dynamicFieldPages = useMemo(() => {
        if (!templateFilter || registeredTableFields.length === 0) return [] as RegisteredTableField[][];
        const pages: RegisteredTableField[][] = [];
        for (let i = 0; i < registeredTableFields.length; i += dynamicColumnsPerView) {
            pages.push(registeredTableFields.slice(i, i + dynamicColumnsPerView));
        }
        return pages;
    }, [templateFilter, registeredTableFields, dynamicColumnsPerView]);
    const dynamicViewCount = dynamicFieldPages.length;
    const activeDynamicColumnPage = Math.min(dynamicColumnPage, Math.max(0, dynamicViewCount - 1));
    const visibleDynamicFields = useMemo(
        () => dynamicFieldPages[activeDynamicColumnPage] || [],
        [dynamicFieldPages, activeDynamicColumnPage]
    );
    const visibleDynamicFieldIds = useMemo(
        () => new Set(visibleDynamicFields.map((field) => field.id)),
        [visibleDynamicFields]
    );
    const visibleHeaderGroups = useMemo(
        () => registeredHeaderGroups
            .map((group) => ({
                ...group,
                columns: group.columns.filter((column) => visibleDynamicFieldIds.has(column.id)),
            }))
            .filter((group) => group.columns.length > 0),
        [registeredHeaderGroups, visibleDynamicFieldIds]
    );
    const hasNestedDynamicHeaders = useMemo(
        () => visibleHeaderGroups.some((g) => g.isGrouped),
        [visibleHeaderGroups]
    );
    const dynamicColSpan = templateFilter && visibleDynamicFields.length > 0
        ? visibleDynamicFields.length + fixedTableColumns + (showStatusColumn ? 1 : 0)
        : 9 + (showWoredaColumn ? 1 : 0) + (showStatusColumn ? 1 : 0);
    const getStatusBadgeClass = (status: string) => {
        const normalized = String(status || '').toUpperCase();
        if (normalized === 'APPROVED') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (normalized === 'PENDING') return 'bg-amber-50 text-amber-700 border-amber-200';
        if (normalized === 'PARTIALLY_APPROVED') return 'bg-blue-50 text-blue-700 border-blue-200';
        if (normalized === 'REJECTED') return 'bg-rose-50 text-rose-700 border-rose-200';
        if (normalized === 'DRAFT') return 'bg-muted text-muted-foreground border-border';
        return 'bg-muted text-muted-foreground border-border';
    };
    const displayedRegistrations = useMemo(() => {
        if (!dynamicSort) return registrations;

        const directionFactor = dynamicSort.direction === 'asc' ? 1 : -1;
        const fieldMeta = templateFields.find((f) => f.field_name === dynamicSort.fieldName);

        const normalize = (value: unknown): string | number => {
            if (value === undefined || value === null || value === '') return '';
            if (fieldMeta?.field_type === 'number') {
                const n = Number(value);
                return Number.isFinite(n) ? n : '';
            }
            return String(value).toLowerCase();
        };

        return [...registrations].sort((a, b) => {
            const aVal = normalize((a as any)[snakeToCamel(dynamicSort.fieldName)]);
            const bVal = normalize((b as any)[snakeToCamel(dynamicSort.fieldName)]);
            if (aVal === bVal) return 0;
            if (aVal === '') return 1;
            if (bVal === '') return -1;
            return aVal > bVal ? directionFactor : -directionFactor;
        });
    }, [registrations, dynamicSort, templateFields]);

    const persistedState = useMemo(
        () => ({
            search,
            dynamicFilters,
            templateFilter,
            groupFilter,
            auditStatusFilter,
            woredaFilter,
            startDate,
            endDate,
            sortBy,
            page,
            limit,
            userFilter,
        }),
        [search, dynamicFilters, templateFilter, groupFilter, auditStatusFilter, woredaFilter, startDate, endDate, sortBy, page, limit, userFilter]
    );
    usePersistRegisteredState(persistedState);

    const filterableTemplateFields = useMemo(
        () => templateFields.filter((f) => f.is_filterable),
        [templateFields]
    );
    const filterableTemplateFieldByName = useMemo(() => {
        const m = new Map<string, FormField>();
        filterableTemplateFields.forEach((f) => m.set(f.field_name, f));
        return m;
    }, [filterableTemplateFields]);
    const filterableTemplateFieldOptions = useMemo(() => {
        const out = new Map<number, Array<{ id: string; label: string }>>();
        filterableTemplateFields.forEach((field) => {
            if (field.field_type !== 'dropdown') return;
            out.set(field.id, [
                { id: 'all', label: `All ${getFieldDisplayLabel(field)}` },
                ...((field.options || []).map((opt) => ({
                    id: opt.option_value,
                    label: opt.option_value,
                }))),
            ]);
        });
        return out;
    }, [filterableTemplateFields]);
    const hasAnyFiltersActive = useMemo(() => (
        Boolean(
            search
            || templateFilter
            || groupFilter
            || auditStatusFilter
            || woredaFilter
            || userFilter
            || startDate
            || endDate
            || Object.values(dynamicFilters).some((v) => v)
        )
    ), [search, templateFilter, groupFilter, auditStatusFilter, woredaFilter, userFilter, startDate, endDate, dynamicFilters]);

    // Extract all unique fields from registration data
    const extractFieldsFromData = (regs: Registration[]): FormField[] => {
        if (regs.length === 0) return [];

        const fieldSet = new Set<string>();
        const fieldLabels: Record<string, string> = {
            'fullName': 'Full Name',
            'email': 'Email',
            'phoneNumber': 'Phone Number',
            'sex': 'Sex',
            'educationLevel': 'Education Level',
            'educationPlace': 'Education Place',
            'sector': 'Sector',
            'age': 'Age',
            'yearOfService': 'Years of Service',
            'martialStatus': 'Martial Status',
            'familyMemberNumber': 'Family Member Number',
        };

        // Collect all field names from all registrations
        regs.forEach(reg => {
            Object.keys(reg).forEach(key => {
                // Skip metadata fields
                if (!['id', 'createdAt', 'updatedAt', 'createdBy', 'templateId', 'templateName'].includes(key)) {
                    fieldSet.add(key);
                }
            });
        });

        // Convert to FormField array
        return Array.from(fieldSet).map((fieldName, index) => {
            // Convert camelCase to snake_case for field_name
            const snake_case = fieldName.replace(/([A-Z])/g, '_$1').toLowerCase();
            return {
                id: index,
                field_name: snake_case,
                field_label: fieldLabels[fieldName] || fieldName.replace(/([A-Z])/g, ' $1').trim(),
                field_type: 'text',
                is_active: true,
            };
        });
    };

    useEffect(() => {
        fetchTemplateGroups();
        fetchTemplates();
        if (isSuperAdmin) {
            fetchUsers();
        }
        if (isSuperAdmin || isAdmin || isZoneAdmin) {
            fetchWoredas(isZoneAdmin ? user?.zoneId : undefined);
        }
    }, [userFilter, isSuperAdmin, isAdmin, isZoneAdmin]);

    useEffect(() => {
        // Prevent hidden stale "Filter by User" state from affecting non-superadmin views.
        if (!isSuperAdmin && userFilter) {
            setUserFilter('');
            setPage(1);
        }
    }, [isSuperAdmin, userFilter]);

    useEffect(() => {
        // If persisted template filter doesn't exist in current scoped options, reset it.
        if (!templateFilter) return;
        const exists = templateOptions.some((t) => String(t.id) === String(templateFilter));
        if (!exists) {
            setTemplateFilter('');
            setDynamicFilters({});
            setPage(1);
        }
    }, [templateFilter, templateOptions]);

    useEffect(() => {
        if (!groupFilter) return;
        const exists = availableGroups.some((g) => String(g.id) === String(groupFilter));
        if (!exists) {
            setGroupFilter('');
            setTemplateFilter('');
            setDynamicFilters({});
            setPage(1);
        }
    }, [groupFilter, availableGroups]);

    const fetchWoredas = async (zoneId?: number) => {
        try {
            const woredaData = await registeredApi.fetchWoredas(zoneId);
            setWoredas(woredaData);
        } catch (error) {
            console.error('Failed to load woredas:', error);
            setWoredas([]);
        }
    };

    const fetchUsers = async () => {
        try {
            const usersData = await registeredApi.fetchUsers();
            setUsers(usersData);
        } catch (error) {
            console.error('Failed to load users:', error);
        }
    };

    useEffect(() => {
        fetchRegistrations();
    }, [page, limit, search, dynamicFilters, templateFilter, groupFilter, auditStatusFilter, woredaFilter, startDate, endDate, sortBy, userFilter]);

    useEffect(() => {
        fetchTemplateFields(templateFilter);
        setDynamicSort(null);
        setDynamicColumnPage(0);
    }, [templateFilter]);

    useEffect(() => {
        if (dynamicColumnPage !== activeDynamicColumnPage) {
            setDynamicColumnPage(activeDynamicColumnPage);
        }
    }, [dynamicColumnPage, activeDynamicColumnPage]);

    const fetchTemplates = async () => {
        try {
            const templatesData = await registeredApi.fetchTemplates(userFilter);
            setTemplates(templatesData);
        } catch (error: any) {
            console.error('Failed to load templates:', error);
        }
    };

    const fetchTemplateGroups = async () => {
        try {
            const groupsData = await registeredApi.fetchTemplateGroups(userFilter);
            setTemplateGroups(groupsData);
        } catch (error: any) {
            console.error('Failed to load template groups:', error);
            setTemplateGroups([]);
        }
    };

    const fetchTemplateFields = async (templateId: string) => {
        if (!templateId) {
            setTemplateFields([]);
            setDynamicFilters({}); // Clear dynamic filters when template changes to none
            return;
        }

        try {
            setFieldsLoading(true);
            const fieldsWithOpts = await registeredApi.fetchTemplateFields(templateId);
            setTemplateFields(fieldsWithOpts);
        } catch (error: any) {
            console.error('Failed to load template fields:', error);
            setTemplateFields([]);
        } finally {
            setFieldsLoading(false);
        }
    };

    const fetchRegistrations = async () => {
        if (!templateFilter || !groupFilter) {
            setRegistrations([]);
            setTotal(0);
            setTotalPages(1);
            setDetectedFields([]);
            setSelectedIds([]);
            setLoading(false);
            return;
        }

        try {
            setLoading(true);

            const params = new URLSearchParams({
                page: page.toString(),
                limit: limit.toString(),
                search: search,
            });

            // Dynamic filters are template-scoped and only valid with a specific template.
            if (templateFilter) {
                Object.entries(dynamicFilters).forEach(([key, value]) => {
                    if (value) params.append(key, value);
                });
            }

            if (groupFilter) params.append('groupId', groupFilter);
            if (templateFilter) params.append('templateId', templateFilter);
            if (auditStatusFilter) params.append('auditStatus', auditStatusFilter);
            if (woredaFilter) params.append('woredaId', woredaFilter);
            if (userFilter) params.append('createdBy', userFilter);
            if (startDate) params.append('startDate', startDate);
            if (endDate) params.append('endDate', endDate);
            if (sortBy) params.append('sortBy', sortBy);

            const data = await registeredApi.fetchRegistrations(params);
            if (data.success) {
                setRegistrations(data.data);
                setTotalPages(data.pagination.totalPages);
                setTotal(data.pagination.total);

                // Extract fields from actual data when template filter is active
                if (templateFilter && data.data.length > 0) {
                    const fields = extractFieldsFromData(data.data);
                    setDetectedFields(fields);
                }
            }
        } catch (error: any) {
            handleError(error, 'Failed to load registrations');
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async () => {
        setDeleteLoading(true);
        try {
            if (selectedIds.length > 0 && !selectedRegistration) {
                const data = await registeredApi.bulkDeleteRegistrations(selectedIds);
                if (data.success) {
                    handleSuccess(`${data.count} registrations deleted successfully`);
                    setDeleteModalOpen(false);
                    setSelectedIds([]);
                    fetchRegistrations();
                }
            } else if (selectedRegistration) {
                const data = await registeredApi.deleteRegistration(selectedRegistration.id);
                if (data.success) {
                    handleSuccess(`Registration for ${selectedRegistration.fullName} deleted successfully`);
                    setDeleteModalOpen(false);
                    setSelectedRegistration(null);
                    fetchRegistrations();
                }
            }
        } catch (error: any) {
            handleError(error, 'Failed to delete registration');
        } finally {
            setDeleteLoading(false);
        }
    };

    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.checked) {
            const ids = registrations.filter((r) => canDeleteRegistration(r)).map((r) => r.id);
            setSelectedIds(ids);
        } else {
            setSelectedIds([]);
        }
    };

    const handleSelectOne = (id: number) => {
        const row = registrations.find((r) => r.id === id);
        if (row && !canDeleteRegistration(row)) return;
        if (selectedIds.includes(id)) {
            setSelectedIds(selectedIds.filter(selectedId => selectedId !== id));
        } else {
            setSelectedIds([...selectedIds, id]);
        }
    };

    const handleExport = async () => {
        try {
            // Build query params with all active filters
            const params = new URLSearchParams({
                search: search,
            });

            // Dynamic filters are template-scoped and only valid with a specific template.
            if (templateFilter) {
                Object.entries(dynamicFilters).forEach(([key, value]) => {
                    if (value) params.append(key, value);
                });
            }

            if (groupFilter) params.append('groupId', groupFilter);
            if (templateFilter) params.append('templateId', templateFilter);
            if (auditStatusFilter) params.append('auditStatus', auditStatusFilter);
            if (woredaFilter) params.append('woredaId', woredaFilter);
            if (userFilter) params.append('createdBy', userFilter);
            if (startDate) params.append('startDate', startDate);
            if (endDate) params.append('endDate', endDate);
            if (sortBy) params.append('sortBy', sortBy);
            if (groupFilter) {
                const selectedGroup = availableGroups.find((g) => String(g.id) === groupFilter);
                if (selectedGroup?.label) params.append('groupName', selectedGroup.label);
            }
            if (templateFilter) {
                const selectedTemplate = scopedTemplates.find((t) => String(t.id) === templateFilter);
                if (selectedTemplate?.template_name) params.append('templateName', selectedTemplate.template_name);
            }
            if (woredaFilter) {
                const selectedWoreda = woredas.find((w) => String(w.id) === woredaFilter);
                if (selectedWoreda?.name) params.append('woredaName', selectedWoreda.name);
            }

            const blob = await registeredApi.exportExcel(params);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `registrations_${Date.now()}.xlsx`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);

            handleSuccess('Data exported to Excel successfully');
        } catch (error: any) {
            handleError(error, 'Failed to export Excel data');
        }
    };

    const handleExportPdf = async () => {
        try {
            // Build query params with all active filters
            const params = new URLSearchParams({
                search: search,
            });

            // Dynamic filters are template-scoped and only valid with a specific template.
            if (templateFilter) {
                Object.entries(dynamicFilters).forEach(([key, value]) => {
                    if (value) params.append(key, value);
                });
            }

            if (groupFilter) params.append('groupId', groupFilter);
            if (templateFilter) params.append('templateId', templateFilter);
            if (auditStatusFilter) params.append('auditStatus', auditStatusFilter);
            if (woredaFilter) params.append('woredaId', woredaFilter);
            if (userFilter) params.append('createdBy', userFilter);
            if (startDate) params.append('startDate', startDate);
            if (endDate) params.append('endDate', endDate);
            if (sortBy) params.append('sortBy', sortBy);
            if (groupFilter) {
                const selectedGroup = availableGroups.find((g) => String(g.id) === groupFilter);
                if (selectedGroup?.label) params.append('groupName', selectedGroup.label);
            }
            if (templateFilter) {
                const selectedTemplate = scopedTemplates.find((t) => String(t.id) === templateFilter);
                if (selectedTemplate?.template_name) params.append('templateName', selectedTemplate.template_name);
            }
            if (woredaFilter) {
                const selectedWoreda = woredas.find((w) => String(w.id) === woredaFilter);
                if (selectedWoreda?.name) params.append('woredaName', selectedWoreda.name);
            }

            const blob = await registeredApi.exportPdf(params);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `registrations_report_${new Date().toISOString().split('T')[0]}.pdf`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);

            handleSuccess('PDF Report generated successfully');
        } catch (error: any) {
            handleError(error, 'Failed to generate PDF report');
        }
    };

    const clearAllFilters = () => {
        setSearch('');
        setDynamicFilters({});
        setTemplateFilter('');
        setGroupFilter('');
        setAuditStatusFilter('');
        setWoredaFilter('');
        setStartDate('');
        setEndDate('');
        setUserFilter('');
        setPage(1);
    };

    const advancedFilterCount =
        (startDate ? 1 : 0) +
        (endDate ? 1 : 0) +
        (woredaFilter ? 1 : 0) +
        (auditStatusFilter ? 1 : 0) +
        (isSuperAdmin && userFilter ? 1 : 0) +
        Object.values(dynamicFilters).filter(Boolean).length;

    const selectedScopeLabel = templateFilter
        ? scopedTemplates.find((tmpl) => tmpl.id.toString() === templateFilter)?.template_name || '-'
        : groupFilter
        ? t('pages.registered.selectedGroupPrefix', {
              groupName: availableGroups.find((g) => String(g.id) === groupFilter)?.label || '-',
          })
        : t('pages.registered.selectedNone');

    return (
        <div className="w-full min-h-[calc(100svh-4rem)] flex flex-col gap-4 overflow-x-hidden">
            {/* Records Workspace Header & KPI Strip */}
            <div className="surface-panel px-5 py-4 sm:px-6 sm:py-5 space-y-4">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
                                <Layers className="h-3.5 w-3.5" />
                                {t('pages.registered.badge')}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
                                {total} total records
                            </span>
                        </div>
                        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                            {t('pages.registered.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            {t('pages.registered.subtitle')}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <SearchExpand
                            value={search}
                            onChange={(val) => {
                                setSearch(val);
                                setPage(1);
                            }}
                            placeholder="Quick search..."
                            expandedWidthClass="w-48 sm:w-60"
                        />
                        <Button variant="outline" size="sm" onClick={fetchRegistrations}>
                            <RefreshCw className="w-4 h-4" />
                            <span className="hidden sm:inline">{t('common.refresh')}</span>
                        </Button>
                        {selectedIds.length > 0 && !isAdmin && (
                            <HoldToConfirmButton
                                size="sm"
                                variant="destructive"
                                onConfirm={() => setDeleteModalOpen(true)}
                                holdDurationMs={700}
                                holdLabel="Keep holding..."
                            >
                                <Trash2 className="w-4 h-4" />
                                Delete ({selectedIds.length})
                            </HoldToConfirmButton>
                        )}
                        <OriginAwareMenu
                            align="right"
                            trigger={
                                <Button variant="outline" size="sm">
                                    <Download className="w-4 h-4" />
                                    Export
                                    <ChevronDown className="w-3.5 h-3.5 opacity-75" />
                                </Button>
                            }
                            items={[
                                { id: 'excel', label: t('common.excel'), icon: <Download className="w-4 h-4" />, onClick: handleExport },
                                { id: 'pdf', label: t('pages.registered.pdfReport'), icon: <Layout className="w-4 h-4" />, onClick: handleExportPdf },
                            ]}
                        />
                        <Button size="sm" onClick={() => navigate('/register')}>
                            <Plus className="w-4 h-4" />
                            New Entry
                        </Button>
                    </div>
                </div>

                {/* Compact 4-Stat Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 border-t border-border/70 pt-4">
                    <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            {t('pages.registered.summaryTotal')}
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">{total}</p>
                    </div>
                    <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            {t('pages.registered.summaryShowing')}
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">{registrations.length}</p>
                    </div>
                    <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            {t('pages.registered.summarySelectedTemplate')}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-foreground truncate" title={selectedScopeLabel}>
                            {selectedScopeLabel}
                        </p>
                    </div>
                    <div className="rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Selected Rows
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-primary tabular-nums">{selectedIds.length}</p>
                    </div>
                </div>
            </div>

            {/* Streamlined Filter Studio */}
            <div className="surface-panel p-4 sm:p-5 space-y-4">
                {/* Primary Quick-Filter Row */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                            {t('pages.registered.filters.searchLabel')}
                        </label>
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                            <input
                                type="text"
                                placeholder={t('pages.registered.filters.searchPlaceholder')}
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                className="form-input pl-9 w-full"
                            />
                        </div>
                    </div>

                    <div className="md:col-span-3">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                            {t('common.group')}
                        </label>
                        <ModernSelect
                            value={groupFilter}
                            onChange={(val) => {
                                setGroupFilter(val);
                                if (!val) {
                                    setTemplateFilter('');
                                    setDynamicFilters({});
                                } else if (templateFilter) {
                                    const selectedTemplate = scopedTemplates.find((t) => String(t.id) === String(templateFilter));
                                    if (selectedTemplate && Number(selectedTemplate.group_id || 0) !== Number(val)) {
                                        setTemplateFilter('');
                                        setDynamicFilters({});
                                    }
                                }
                                setPage(1);
                            }}
                            options={availableGroups.map((g) => ({ id: g.id, label: g.label }))}
                            placeholder="Select a group"
                        />
                    </div>

                    <div className="md:col-span-3">
                        <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">
                            {t('common.template')}
                        </label>
                        {groupFilter ? (
                            <ModernSelect
                                value={templateFilter}
                                onChange={(val) => {
                                    setTemplateFilter(val);
                                    setDynamicFilters({});
                                    setPage(1);
                                }}
                                options={templateOptions}
                                placeholder="Select a template"
                            />
                        ) : (
                            <div className="h-10 rounded-xl border border-border bg-muted/40 px-3 text-xs sm:text-sm text-muted-foreground flex items-center truncate">
                                {t('pages.registered.filters.selectGroupFirst')}
                            </div>
                        )}
                    </div>

                    <div className="md:col-span-2 flex items-center gap-2">
                        <Button
                            type="button"
                            variant={filtersExpanded || advancedFilterCount > 0 ? 'default' : 'outline'}
                            size="sm"
                            className="h-10 flex-1 rounded-xl"
                            onClick={() => {
                                setFiltersExpanded((prev) => !prev);
                                setMobileFiltersOpen((prev) => !prev);
                            }}
                        >
                            <SlidersHorizontal className="w-4 h-4" />
                            <span>{t('pages.registered.filters.filters')}</span>
                            {advancedFilterCount > 0 && (
                                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-background/20 px-1.5 text-[11px] font-bold tabular-nums">
                                    {advancedFilterCount}
                                </span>
                            )}
                        </Button>
                        {hasAnyFiltersActive && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-10 px-2.5 text-muted-foreground hover:text-foreground"
                                onClick={clearAllFilters}
                                title={t('pages.registered.filters.clearAll')}
                            >
                                <X className="w-4 h-4" />
                            </Button>
                        )}
                    </div>
                </div>

                {/* Active Filter Chips */}
                {hasAnyFiltersActive && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        {search && (
                            <button
                                type="button"
                                onClick={() => { setSearch(''); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                <Search className="w-3 h-3" />
                                Search: {search}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {(startDate || endDate) && (
                            <button
                                type="button"
                                onClick={() => { setStartDate(''); setEndDate(''); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                <Calendar className="w-3 h-3" />
                                {startDate || '…'} → {endDate || '…'}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {groupFilter && (
                            <button
                                type="button"
                                onClick={() => { setGroupFilter(''); setTemplateFilter(''); setDynamicFilters({}); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                Group: {groupLabelById.get(String(groupFilter)) || groupFilter}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {templateFilter && (
                            <button
                                type="button"
                                onClick={() => { setTemplateFilter(''); setDynamicFilters({}); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                Template: {templateLabelById.get(String(templateFilter)) || templateFilter}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {woredaFilter && (
                            <button
                                type="button"
                                onClick={() => { setWoredaFilter(''); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                Woreda: {woredas.find((w) => String(w.id) === String(woredaFilter))?.name || woredaFilter}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {auditStatusFilter && (
                            <button
                                type="button"
                                onClick={() => { setAuditStatusFilter(''); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                Status: {auditStatusFilter}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {isSuperAdmin && userFilter && (
                            <button
                                type="button"
                                onClick={() => { setUserFilter(''); setPage(1); }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                            >
                                User: {users.find((u) => String(u.id) === String(userFilter))?.name || users.find((u) => String(u.id) === String(userFilter))?.email || userFilter}
                                <X className="w-3 h-3" />
                            </button>
                        )}
                        {Object.entries(dynamicFilters).flatMap(([key, value]) => {
                            if (!value) return [];
                            const field = filterableTemplateFieldByName.get(key);
                            const label = field ? getFieldDisplayLabel(field) : key;
                            return (
                                <button
                                    key={`chip-${key}`}
                                    type="button"
                                    onClick={() => {
                                        setDynamicFilters((prev) => ({ ...prev, [key]: '' }));
                                        setPage(1);
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/15 transition-colors"
                                >
                                    {label}: {value}
                                    <X className="w-3 h-3" />
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={clearAllFilters}
                            className="text-xs font-semibold text-muted-foreground hover:text-foreground underline-offset-4 hover:underline ml-1"
                        >
                            {t('pages.registered.filters.clearAll')}
                        </button>
                    </div>
                )}

                {/* Expandable Advanced Filters Drawer */}
                {(filtersExpanded || mobileFiltersOpen) && (
                    <div className="border-t border-border/70 pt-4 space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <DatePicker
                                label={t('pages.registered.filters.from')}
                                date={parseDateValue(startDate)}
                                onChange={(date) => {
                                    const next = formatDateValue(date);
                                    setStartDate(next);
                                    if (endDate && next && next > endDate) setEndDate('');
                                    setPage(1);
                                }}
                                placeholder="From date"
                            />
                            <DatePicker
                                label={t('pages.registered.filters.to')}
                                date={parseDateValue(endDate)}
                                onChange={(date) => {
                                    const next = formatDateValue(date);
                                    if (startDate && next && next < startDate) {
                                        setStartDate(next);
                                    }
                                    setEndDate(next);
                                    setPage(1);
                                }}
                                placeholder="To date"
                            />

                            <div>
                                <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                                    {t('pages.registered.filters.sortBy')}
                                </label>
                                <ModernSelect
                                    value={sortBy}
                                    onChange={(val) => {
                                        setSortBy(val);
                                        setPage(1);
                                    }}
                                    options={[
                                        { id: 'date_desc', label: t('pages.registered.filters.sortDateDesc') },
                                        { id: 'date_asc', label: t('pages.registered.filters.sortDateAsc') },
                                        { id: 'name_asc', label: t('pages.registered.filters.sortNameAsc') },
                                        { id: 'name_desc', label: t('pages.registered.filters.sortNameDesc') },
                                    ]}
                                    placeholder={t('pages.registered.filters.sortPlaceholder')}
                                    icon={<ArrowUpDown className="w-4 h-4 text-muted-foreground" />}
                                />
                            </div>

                            {isSuperAdmin && (
                                <div>
                                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                                        {t('pages.registered.filters.userLabel')}
                                    </label>
                                    <ModernSelect
                                        value={userFilter || 'all'}
                                        onChange={(val) => {
                                            setUserFilter(val === 'all' ? '' : val);
                                            setTemplateFilter('');
                                            setDynamicFilters({});
                                            setPage(1);
                                        }}
                                        options={[
                                            { id: 'all', label: t('pages.registered.filters.allUsers'), icon: <Users className="w-4 h-4 text-primary" /> },
                                            ...users.map(u => ({ id: u.id, label: u.name || u.email }))
                                        ]}
                                        placeholder={t('pages.registered.filters.allUsers')}
                                    />
                                </div>
                            )}

                            {(isSuperAdmin || isAdmin || isZoneAdmin) && (
                                <div>
                                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                                        {t('pages.registered.filters.woredaLabel')}
                                    </label>
                                    <ModernSelect
                                        value={woredaFilter || 'all'}
                                        onChange={(val) => {
                                            setWoredaFilter(val === 'all' ? '' : val);
                                            setPage(1);
                                        }}
                                        options={[
                                            { id: 'all', label: t('pages.registered.filters.woredaAll') },
                                            ...woredas.map((w) => ({ id: w.id, label: w.name })),
                                        ]}
                                        placeholder={t('pages.registered.filters.woredaAll')}
                                    />
                                </div>
                            )}

                            {showStatusColumn && (
                                <div>
                                    <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                                        {t('pages.registered.filters.statusLabel')}
                                    </label>
                                    <ModernSelect
                                        value={auditStatusFilter || 'all'}
                                        onChange={(val) => {
                                            setAuditStatusFilter(val === 'all' ? '' : val);
                                            setPage(1);
                                        }}
                                        options={[
                                            { id: 'all', label: t('pages.registered.filters.statusAll') },
                                            { id: 'PENDING', label: t('pages.registered.filters.statusPending') },
                                            { id: 'PARTIALLY_APPROVED', label: t('pages.registered.filters.statusPartiallyApproved') },
                                            { id: 'APPROVED', label: t('pages.registered.filters.statusApproved') },
                                            { id: 'REJECTED', label: t('pages.registered.filters.statusRejected') },
                                            { id: 'DRAFT', label: t('pages.registered.filters.statusDraft') },
                                        ]}
                                        placeholder={t('pages.registered.filters.statusAll')}
                                    />
                                </div>
                            )}
                        </div>

                        {filterableTemplateFields.length > 0 && (
                            <div className="border-t border-border/70 pt-4">
                                <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">
                                    {t('pages.registered.filters.customFields')}
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                    {filterableTemplateFields.map((field) => (
                                        <div key={field.id}>
                                            <label className="block text-xs font-medium mb-1.5 text-muted-foreground">
                                                {getFieldDisplayLabel(field)}
                                            </label>
                                            {field.field_type === 'dropdown' ? (
                                                <ModernSelect
                                                    value={dynamicFilters[field.field_name] || 'all'}
                                                    onChange={(val) => {
                                                        setDynamicFilters(prev => ({
                                                            ...prev,
                                                            [field.field_name]: val === 'all' ? '' : val
                                                        }));
                                                        setPage(1);
                                                    }}
                                                    options={filterableTemplateFieldOptions.get(field.id) || [{ id: 'all', label: `All ${getFieldDisplayLabel(field)}` }]}
                                                    placeholder={`All ${getFieldDisplayLabel(field)}`}
                                                    icon={
                                                        field.field_name === 'sex' ? <Users className="w-4 h-4 text-primary" /> :
                                                            field.field_name === 'education_level' ? <GraduationCap className="w-4 h-4 text-primary" /> :
                                                                field.field_name === 'sector' ? <Briefcase className="w-4 h-4 text-primary" /> :
                                                                    <Filter className="w-4 h-4 text-muted-foreground" />
                                                    }
                                                />
                                            ) : (
                                                <input
                                                    type={field.field_type === 'number' ? 'number' : 'text'}
                                                    value={dynamicFilters[field.field_name] || ''}
                                                    onChange={(e) => {
                                                        setDynamicFilters(prev => ({
                                                            ...prev,
                                                            [field.field_name]: e.target.value
                                                        }));
                                                        setPage(1);
                                                    }}
                                                    className="form-input w-full"
                                                    placeholder={`Filter by ${getFieldDisplayLabel(field).toLowerCase()}...`}
                                                />
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Data Table Studio */}
            <div className="surface-panel flex-1 flex flex-col justify-between overflow-hidden">
                {templateFilter && dynamicViewCount > 1 && (
                    <div className="hidden md:flex items-center justify-between px-4 py-3 border-b border-border bg-muted/50">
                        <p className="text-xs font-medium text-muted-foreground">
                            Column view {activeDynamicColumnPage + 1} of {dynamicViewCount}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setDynamicColumnPage((prev) => Math.max(0, prev - 1))}
                                disabled={activeDynamicColumnPage === 0}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-border bg-card text-card-foreground text-muted-foreground text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted transition-colors"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" />
                                &lt;&lt;
                            </button>
                            <button
                                type="button"
                                onClick={() => setDynamicColumnPage((prev) => Math.min(dynamicViewCount - 1, prev + 1))}
                                disabled={activeDynamicColumnPage >= dynamicViewCount - 1}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-border bg-card text-card-foreground text-muted-foreground text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted transition-colors"
                            >
                                &gt;&gt;
                                <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                )}
                <div className="md:hidden p-3 space-y-2.5">
                    {!groupFilter || !templateFilter ? (
                        <div className="rounded-xl border border-dashed border-border bg-muted/25 px-4 py-10 text-center">
                            <p className="text-sm font-semibold text-foreground">Select Group &amp; Template</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Choose a Group and Template above to load dynamic columns and records.
                            </p>
                        </div>
                    ) : (
                    <SkeletonHandoff
                        loading={loading}
                        skeleton={<SkeletonTableRows rows={4} cols={2} />}
                    >
                        {registrations.length === 0 ? (
                            <div className="text-center py-8 text-muted-foreground">No registrations found</div>
                        ) : (
                            displayedRegistrations.map((reg) => {
                            const canMutate = canMutateRegistration(reg);
                            const canEdit = canEditRegistration(reg);
                            const canDelete = canDeleteRegistration(reg);
                            return (
                                <div key={reg.id} className="rounded-xl border border-border p-3 bg-card text-card-foreground shadow-sm">
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            {templateFilter && mobileTemplateFields.length > 0 ? (
                                                mobileTemplateFields.map((field, idx) => {
                                                    const fieldValue = (reg as any)[snakeToCamel(field.field_name)];
                                                    return (
                                                        <p key={`mobile-field-${reg.id}-${field.id}`} className={`${idx === 0 ? 'text-sm font-semibold text-foreground' : 'text-xs text-muted-foreground mt-0.5'}`}>
                                                            {idx === 0 ? '' : `${getFieldDisplayLabel(field)}: `}
                                                            {formatTableCell(withNumberSuffix(field, fieldValue))}
                                                        </p>
                                                    );
                                                })
                                            ) : (
                                                <>
                                                    <p className="text-sm font-semibold text-foreground">{reg.fullName || '-'}</p>
                                                    <p className="text-xs text-muted-foreground mt-0.5">{reg.email || '-'}</p>
                                                    <p className="text-xs text-muted-foreground">{reg.phoneNumber || '-'}</p>
                                                </>
                                            )}
                                        </div>
                                        <input
                                            type="checkbox"
                                            className="rounded border-border text-blue-600 focus:ring-blue-500"
                                            checked={selectedIds.includes(reg.id)}
                                            onChange={() => handleSelectOne(reg.id)}
                                            disabled={!canDelete}
                                        />
                                    </div>
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                            #{reg.id}
                                        </span>
                                        {showStatusColumn && (
                                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass((reg as any).auditStatus)}`}>
                                                {String((reg as any).auditStatus || 'UNKNOWN').replace(/_/g, ' ')}
                                            </span>
                                        )}
                                        <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                            {new Date((reg as any).createdAt || (reg as any).created_at || Date.now()).toLocaleDateString()}
                                        </span>
                                    </div>
                                    <div className="mt-2.5 flex items-center gap-2">
                                        <button
                                            onClick={() => navigate(`/registered/${reg.id}`)}
                                            className="flex-1 px-2.5 py-2 rounded-lg border text-blue-700 bg-blue-50 border-blue-200 text-xs font-semibold"
                                        >
                                            View
                                        </button>
                                        {canEdit && (
                                            <button
                                                onClick={() => {
                                                    setSelectedRegistration(reg);
                                                    setEditModalOpen(true);
                                                }}
                                                className="flex-1 px-2.5 py-2 rounded-lg border text-green-700 bg-green-50 border-green-200 text-xs font-semibold"
                                            >
                                                Edit
                                            </button>
                                        )}
                                        {canDelete && (
                                            <button
                                                onClick={() => {
                                                    setSelectedRegistration(reg);
                                                    setDeleteModalOpen(true);
                                                }}
                                                className="flex-1 px-2.5 py-2 rounded-lg border text-red-700 bg-red-50 border-red-200 text-xs font-semibold"
                                            >
                                                Delete
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })
                    )}
                    </SkeletonHandoff>
                    )}
                </div>

                <div className="hidden md:block overflow-hidden">
                    {!groupFilter || !templateFilter ? (
                        <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
                            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Layers className="h-6 w-6" />
                            </div>
                            <p className="text-base font-semibold text-foreground">Select a Group and Template</p>
                            <p className="mt-1 max-w-md text-xs sm:text-sm text-muted-foreground">
                                Columns and records load dynamically once both Group and Template filters are selected.
                            </p>
                        </div>
                    ) : (
                    <>
                    <table className="w-full table-fixed">
                        <thead className="bg-muted/50 border-b border-border">
                            {visibleDynamicFields.length > 0 && (
                                <>
                                    <tr>
                                        <th rowSpan={hasNestedDynamicHeaders ? 2 : 1} className="w-10 px-2 py-2 text-left border-r border-border align-middle">
                                            <input
                                                type="checkbox"
                                                className="rounded border-border text-blue-600 focus:ring-blue-500"
                                                checked={displayedRegistrations.length > 0 && selectedIds.length === displayedRegistrations.length}
                                                onChange={handleSelectAll}
                                            />
                                        </th>
                                        <th rowSpan={hasNestedDynamicHeaders ? 2 : 1} className="w-12 px-2 py-2 text-left text-[11px] font-medium text-muted-foreground uppercase tracking-wider border-r border-border align-middle">
                                            No.
                                        </th>
                                        {showWoredaColumn && (
                                            <th rowSpan={hasNestedDynamicHeaders ? 2 : 1} className="w-32 px-2 py-2 text-left text-[10px] font-medium text-muted-foreground uppercase tracking-wider border-r border-border align-middle">
                                                Woreda
                                            </th>
                                        )}
                                        {visibleHeaderGroups.map((group) => (
                                            group.isGrouped ? (
                                                <th
                                                    key={group.id}
                                                    colSpan={group.columns.length}
                                                    className="px-2 py-2 text-center text-[10px] font-semibold text-muted-foreground uppercase tracking-wider border-r border-border"
                                                >
                                                    {group.label}
                                                </th>
                                            ) : (
                                                <th
                                                    key={group.id}
                                                    rowSpan={hasNestedDynamicHeaders ? 2 : 1}
                                                    className="px-2 py-2 text-left text-[10px] font-medium text-muted-foreground uppercase tracking-wider border-r border-border align-middle"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const fieldName = group.columns[0].field.field_name;
                                                            setDynamicSort((prev) => prev?.fieldName === fieldName
                                                                ? { fieldName, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
                                                                : { fieldName, direction: 'asc' });
                                                        }}
                                                        className="inline-flex items-center gap-1 hover:text-foreground"
                                                    >
                                                        {group.label}
                                                        <ArrowUpDown className="w-3.5 h-3.5" />
                                                    </button>
                                                </th>
                                            )
                                        ))}
                                        {showStatusColumn && (
                                            <th rowSpan={hasNestedDynamicHeaders ? 2 : 1} className="w-28 px-2 py-2 text-center text-[10px] font-medium text-muted-foreground uppercase tracking-wider border-r border-border align-middle">Status</th>
                                        )}
                                        <th rowSpan={hasNestedDynamicHeaders ? 2 : 1} className="w-36 px-2 py-2 text-center text-[10px] font-medium text-muted-foreground uppercase tracking-wider align-middle">Actions</th>
                                    </tr>
                                    {hasNestedDynamicHeaders && (
                                        <tr>
                                            {visibleHeaderGroups.filter((g) => g.isGrouped).flatMap((group) =>
                                                group.columns.map((column) => (
                                                    <th key={column.id} className="px-2 py-2 text-left text-[10px] font-medium text-muted-foreground border-r border-border">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const fieldName = column.field.field_name;
                                                                setDynamicSort((prev) => prev?.fieldName === fieldName
                                                                    ? { fieldName, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
                                                                    : { fieldName, direction: 'asc' });
                                                            }}
                                                            className="inline-flex items-center gap-1 hover:text-foreground"
                                                        >
                                                            {column.label}
                                                            <ArrowUpDown className="w-3.5 h-3.5" />
                                                        </button>
                                                    </th>
                                                ))
                                            )}
                                        </tr>
                                    )}
                                </>
                            )}
                        </thead>
                        <tbody className="divide-y divide-border">
                            {loading ? (
                                <tr>
                                    <td colSpan={dynamicColSpan} className="p-0">
                                        <SkeletonTableRows rows={6} cols={Math.min(dynamicColSpan, 6)} />
                                    </td>
                                </tr>
                            ) : registrations.length === 0 ? null : (
                                <>
                                    {displayedRegistrations.map((reg, index) => {
                                        const canMutate = canMutateRegistration(reg);
                                        const canEdit = canEditRegistration(reg);
                                        const canDelete = canDeleteRegistration(reg);
                                        return (
                                            <tr
                                                key={reg.id}
                                                className={`transition-all duration-200 hover:shadow-md hover:scale-[1.01] ${index % 2 === 0 ? 'bg-card text-card-foreground' : 'bg-muted/30'
                                                    } hover:bg-muted/50`}
                                            >
                                                {templateFilter && visibleDynamicFields.length > 0 ? (
                                                    // Dynamic cells based on template fields
                                                    <>
                                                        <td className="px-2 py-2 border-r border-border align-top">
                                                            <input
                                                                type="checkbox"
                                                                className="rounded border-border text-blue-600 focus:ring-blue-500"
                                                                checked={selectedIds.includes(reg.id)}
                                                                onChange={() => handleSelectOne(reg.id)}
                                                                disabled={!canDelete}
                                                            />
                                                        </td>
                                                        <td className="px-2 py-2 text-xs text-muted-foreground font-medium border-r border-border align-top">
                                                            {(page - 1) * limit + index + 1}
                                                        </td>
                                                        {showWoredaColumn && (
                                                            <td className="px-2 py-2 text-xs text-muted-foreground border-r border-border align-top" title={getWoredaName(reg)}>
                                                                <span className="block truncate">{formatTableCell(getWoredaName(reg))}</span>
                                                            </td>
                                                        )}
                                                        {visibleDynamicFields.map((tableField) => {
                                                            const field = tableField.field;
                                                            const fieldValue = (reg as any)[snakeToCamel(field.field_name)];

                                                            if (field.field_name === 'sex' && fieldValue) {
                                                                const displayValue = fieldValue.charAt(0).toUpperCase() + fieldValue.slice(1);
                                                                return (
                                                                    <td key={tableField.id} className="px-2 py-2 border-r border-border align-top">
                                                                        <div className={`inline-flex items-center justify-center min-w-[70px] px-2 h-7 rounded-lg font-semibold text-[11px] shadow-sm border transition-all hover:shadow-md ${fieldValue === 'male'
                                                                            ? 'bg-blue-50 border-blue-200 text-blue-700'
                                                                            : 'bg-blue-100 border-blue-300 text-blue-800'
                                                                            }`}>
                                                                            <svg className="w-3.5 h-3.5 mr-1.5" fill="currentColor" viewBox="0 0 20 20">
                                                                                <path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" />
                                                                            </svg>
                                                                            {displayValue}
                                                                        </div>
                                                                    </td>
                                                                );
                                                            }

                                                            const displayValue = field.field_name === 'sex' && fieldValue
                                                                ? fieldValue.charAt(0).toUpperCase() + fieldValue.slice(1)
                                                                : withNumberSuffix(field, fieldValue);
                                                            const normalizedDisplayValue = displayValue === 0 || displayValue === '0' ? '' : displayValue;
                                                            return (
                                                                <td
                                                                    key={tableField.id}
                                                                    className="px-2 py-2 text-xs border-r border-border align-top"
                                                                    title={normalizedDisplayValue !== undefined && normalizedDisplayValue !== null && String(normalizedDisplayValue).trim() !== ''
                                                                        ? String(normalizedDisplayValue)
                                                                        : undefined}
                                                                >
                                                                    <span className="block truncate">{formatTableCell(normalizedDisplayValue)}</span>
                                                                </td>
                                                            );
                                                        })}
                                                    </>
                                                ) : (
                                                    // Default cells when no template selected
                                                    <>
                                                        <td className="px-2 py-2 border-r border-border align-top">
                                                            <input
                                                                type="checkbox"
                                                                className="rounded border-border text-blue-600 focus:ring-blue-500"
                                                                checked={selectedIds.includes(reg.id)}
                                                                onChange={() => handleSelectOne(reg.id)}
                                                                disabled={!canDelete}
                                                            />
                                                        </td>
                                                        <td className="px-2 py-2 text-xs text-muted-foreground font-medium border-r border-border align-top">
                                                            {(page - 1) * limit + index + 1}
                                                        </td>
                                                        {showWoredaColumn && (
                                                            <td className="px-2 py-2 text-xs text-muted-foreground border-r border-border align-top" title={getWoredaName(reg)}>
                                                                <span className="block truncate">{formatTableCell(getWoredaName(reg))}</span>
                                                            </td>
                                                        )}
                                                        <td className="px-2 py-2 text-xs font-medium text-foreground border-r border-border align-top" title={reg.fullName}><span className="block truncate">{formatTableCell(reg.fullName)}</span></td>
                                                        <td className="px-2 py-2 text-xs text-muted-foreground border-r border-border align-top" title={reg.email}><span className="block truncate">{formatTableCell(reg.email)}</span></td>
                                                        <td className="px-2 py-2 text-xs text-muted-foreground border-r border-border align-top" title={reg.phoneNumber}><span className="block truncate">{formatTableCell(reg.phoneNumber)}</span></td>
                                                        <td className="px-2 py-2 border-r border-border align-top">
                                                            <div className={`inline-flex items-center justify-center min-w-[70px] px-2 h-7 rounded-lg font-semibold text-[11px] shadow-sm border transition-all hover:shadow-md ${reg.sex === 'male'
                                                                ? 'bg-blue-50 border-blue-200 text-blue-700'
                                                                : 'bg-blue-100 border-blue-300 text-blue-800'
                                                                }`}>
                                                                {reg.sex === 'male' ? (
                                                                    <svg className="w-3.5 h-3.5 mr-1.5" fill="currentColor" viewBox="0 0 20 20">
                                                                        <path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" />
                                                                    </svg>
                                                                ) : (
                                                                    <svg className="w-3.5 h-3.5 mr-1.5" fill="currentColor" viewBox="0 0 20 20">
                                                                        <path d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" />
                                                                    </svg>
                                                                )}
                                                                {reg.sex ? reg.sex.charAt(0).toUpperCase() + reg.sex.slice(1) : '-'}
                                                            </div>
                                                        </td>
                                                        <td className="px-2 py-2 text-xs text-muted-foreground border-r border-border align-top" title={reg.educationLevel}><span className="block truncate">{formatTableCell(reg.educationLevel)}</span></td>
                                                        <td className="px-2 py-2 text-xs text-muted-foreground border-r border-border align-top"><span className="block truncate">{formatTableCell(reg.age)}</span></td>
                                                    </>
                                                )}
                                                {showStatusColumn && (
                                                    <td className="px-2 py-2 text-center border-r border-border align-top">
                                                        <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClass((reg as any).auditStatus)}`}>
                                                            {String((reg as any).auditStatus || 'UNKNOWN').replace(/_/g, ' ')}
                                                        </span>
                                                    </td>
                                                )}
                                                <td className="px-2 py-2 text-center text-sm font-medium align-top">
                                                    <div className="flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap">
                                                        <button
                                                            onClick={() => navigate(`/registered/${reg.id}`)}
                                                            className="p-2 text-blue-600 hover:bg-blue-100 rounded-lg transition-all duration-200 hover:scale-110"
                                                            title="View Details"
                                                        >
                                                            <Eye className="w-4 h-4" />
                                                        </button>
                                                        {canEdit && (
                                                            <button
                                                                onClick={() => {
                                                                    setSelectedRegistration(reg);
                                                                    setEditModalOpen(true);
                                                                }}
                                                                className="p-2 text-green-600 hover:bg-green-100 rounded-lg transition-all duration-200 hover:scale-110"
                                                                title="Edit"
                                                            >
                                                                <Edit2 className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                        {canDelete && (
                                                            <button
                                                                onClick={() => {
                                                                    setSelectedRegistration(reg);
                                                                    setDeleteModalOpen(true);
                                                                }}
                                                                className="p-2 text-red-600 hover:bg-red-100 rounded-lg transition-all duration-200 hover:scale-110"
                                                                title="Delete"
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </>
                            )}
                        </tbody>
                    </table>
                    {!loading && registrations.length === 0 && (
                        <div className="border-t border-border bg-muted/30 px-6 py-12 text-center">
                            <p className="text-sm font-semibold text-foreground">No registrations found</p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                Adjust your filters or select a different template.
                            </p>
                        </div>
                    )}
                    </>
                    )}
                </div>

                {/* Pagination */}
                <div className="px-4 sm:px-6 py-3.5 bg-muted/30 border-t border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                    <div className="flex items-center justify-between sm:justify-start gap-3">
                        <span className="text-xs sm:text-sm font-medium text-muted-foreground tabular-nums">
                            Showing <span className="font-semibold text-foreground">{registrations.length}</span> of <span className="font-semibold text-foreground">{total}</span>
                        </span>
                        <ModernSelect
                            value={String(limit)}
                            onChange={(val) => {
                                setLimit(Number(val));
                                setPage(1);
                            }}
                            hideIcon
                            size="sm"
                            className="w-32"
                            options={[
                                { id: '10', label: '10 per page' },
                                { id: '25', label: '25 per page' },
                                { id: '50', label: '50 per page' },
                                { id: '100', label: '100 per page' },
                            ]}
                        />
                    </div>

                    <div className="grid grid-cols-3 items-center gap-2">
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={page === 1}
                            className="h-9 px-2.5 sm:px-3 bg-card text-foreground border border-border rounded-lg inline-flex items-center justify-center gap-1.5 hover:bg-muted transition-colors disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-medium"
                        >
                            <ChevronLeft className="w-4 h-4" />
                            <span className="hidden sm:inline">Previous</span>
                        </button>
                        <span className="h-9 px-3 bg-primary text-primary-foreground rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center tabular-nums">
                            <span className="sm:hidden">{page}/{totalPages}</span>
                            <span className="hidden sm:inline">Page {page} of {totalPages}</span>
                        </span>
                        <button
                            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            disabled={page === totalPages}
                            className="h-9 px-2.5 sm:px-3 bg-card text-foreground border border-border rounded-lg inline-flex items-center justify-center gap-1.5 hover:bg-muted transition-colors disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-medium"
                        >
                            <span className="hidden sm:inline">Next</span>
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Modals */}
            {viewModalOpen && (
                <ViewModal
                    registration={selectedRegistration}
                    templateFields={templateFields}
                    onClose={() => {
                        setViewModalOpen(false);
                        setSelectedRegistration(null);
                    }}
                />
            )}

            {editModalOpen && (
                <EditModal
                    registration={selectedRegistration}
                    templateFields={templateFields}
                    onClose={() => {
                        setEditModalOpen(false);
                        setSelectedRegistration(null);
                    }}
                    onSuccess={fetchRegistrations}
                />
            )}

            <DeleteConfirmModal
                isOpen={deleteModalOpen}
                onClose={() => {
                    setDeleteModalOpen(false);
                    setSelectedRegistration(null);
                }}
                onConfirm={handleDelete}
                itemName={selectedIds.length > 0 && !selectedRegistration ? `${selectedIds.length} selected items` : (selectedRegistration?.fullName || '')}
                loading={deleteLoading}
            />
        </div>
    );
};

export default Registered;
