import { useEffect, useMemo, useState } from 'react';
import { Wallet, Play, Lock, CheckCircle2, PlusCircle, Loader2, Check, ChevronDown, ChevronUp } from 'lucide-react';
import { API_BASE_URL } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import ModernSelect from '@/components/ModernSelect';
import { WorkflowStep } from '@/components/WorkflowStep';
import { StatusBadge } from '@/components/StatusBadge';
import { BudgetProgress } from '@/components/BudgetProgress';
import { WeightTracker } from '@/components/WeightTracker';

interface FiscalYear {
    id: number;
    name: string;
    is_active: boolean;
    start_date: string;
    end_date: string;
}

interface Group {
    id: number;
    group_name: string;
}

interface GroupBudget {
    id: number;
    group_id: number;
    group_name: string;
    allocated_amount: number;
    status: string;
}
interface ZonalBudget {
    id: number;
    total_amount: number;
    status: string;
}

interface TemplateOption {
    id: number;
    template_name: string;
}

interface TemplateFieldOption {
    id?: number;
    field_name: string;
    field_label?: string;
    is_active?: boolean;
}

interface AllocationRow {
    id: number;
    woreda_id: number;
    woreda_name: string;
    calculated_amount: number;
    approved_amount: number | null;
    score?: number;
    status: string;
}

interface ScoringRuleInput {
    fieldName: string;
    sourceType: 'CUSTOM_FIELD';
    calculationType: 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED';
    weightPercent: number;
    targetValue?: number;
    isEnabled: boolean;
    templateId?: number;
}

const BudgetWorkspace = ({ initialSection = 'setup' }: { initialSection?: 'setup' | 'review' }) => {
    const { token, user } = useAuth();
    const { handleError, handleSuccess } = useApiErrorHandler();
    const [loading, setLoading] = useState(false);
    const [savingModel, setSavingModel] = useState(false);
    const [savingDraftModel, setSavingDraftModel] = useState(false);
    const [calculating, setCalculating] = useState(false);
    const [locking, setLocking] = useState(false);
    const [unlocking, setUnlocking] = useState(false);
    const [activatingFiscalYear, setActivatingFiscalYear] = useState(false);
    const [activeSection, setActiveSection] = useState<'setup' | 'review'>(initialSection);
    const [expandedStep, setExpandedStep] = useState<number>(1);
    const [scoringActivated, setScoringActivated] = useState(false);

    useEffect(() => {
        setActiveSection(initialSection);
    }, [initialSection]);
    const [reviewGroupId, setReviewGroupId] = useState('');

    const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
    const [groups, setGroups] = useState<Group[]>([]);
    const [templates, setTemplates] = useState<TemplateOption[]>([]);
    const [templateFieldsByTemplate, setTemplateFieldsByTemplate] = useState<Record<number, TemplateFieldOption[]>>({});
    const [groupBudgets, setGroupBudgets] = useState<GroupBudget[]>([]);
    const [zonalBudget, setZonalBudget] = useState<ZonalBudget | null>(null);
    const [allocations, setAllocations] = useState<AllocationRow[]>([]);

    const [selectedFiscalYear, setSelectedFiscalYear] = useState('');
    const [selectedGroup, setSelectedGroup] = useState('');
    const [selectedGroupBudget, setSelectedGroupBudget] = useState('');
    const [selectedScoringTemplates, setSelectedScoringTemplates] = useState<number[]>([]);

    const [fyName, setFyName] = useState('');
    const [fyStart, setFyStart] = useState('');
    const [fyEnd, setFyEnd] = useState('');
    const [zonalBudgetAmount, setZonalBudgetAmount] = useState('');
    const [groupBudgetAmount, setGroupBudgetAmount] = useState('');
    const [modelName, setModelName] = useState('Default Model');
    const [scoringRules, setScoringRules] = useState<ScoringRuleInput[]>([]);

    const canAdmin = ['admin', 'superadmin'].includes(user?.role || '');
    const canApprove = ['zone_admin', 'admin', 'superadmin'].includes(user?.role || '');
    const isWoredaOnly = (user?.role || '') === 'woreda_admin';

    const authHeaders = useMemo(
        () => ({
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        }),
        [token]
    );
    const activeWeightTotal = useMemo(
        () => scoringRules.filter((r) => r.isEnabled).reduce((sum, r) => sum + Number(r.weightPercent || 0), 0),
        [scoringRules]
    );
    const selectedGroupBudgetMeta = useMemo(
        () => groupBudgets.find((gb) => String(gb.id) === String(selectedGroupBudget)) || null,
        [groupBudgets, selectedGroupBudget]
    );
    const selectedFiscalYearMeta = useMemo(
        () => fiscalYears.find((fy) => String(fy.id) === String(selectedFiscalYear)) || null,
        [fiscalYears, selectedFiscalYear]
    );
    const totalAllocatedToGroups = useMemo(
        () => groupBudgets.reduce((sum, gb) => sum + Number(gb.allocated_amount || 0), 0),
        [groupBudgets]
    );
    const zonalTotal = Number(zonalBudget?.total_amount || 0);
    const allocationPercent = zonalTotal > 0 ? Math.min(100, (totalAllocatedToGroups / zonalTotal) * 100) : 0;
    const step1Complete = Boolean(selectedFiscalYearMeta?.is_active);
    const step2Complete = Boolean(zonalBudget && zonalTotal > 0);
    const step3Complete = groupBudgets.length > 0;
    const step4Complete = scoringActivated;
    const canSaveScoringModel = useMemo(() => {
        if (!selectedFiscalYear || !selectedGroup) return false;
        if (!scoringRules.length) return false;
        const enabledRules = scoringRules.filter((r) => r.isEnabled);
        if (!enabledRules.length) return false;
        const hasInvalidRule = enabledRules.some((r) => {
            if (!r.templateId) return true;
            if (!String(r.fieldName || '').trim()) return true;
            if (!Number.isFinite(Number(r.weightPercent)) || Number(r.weightPercent) < 0) return true;
            if (
                r.calculationType === 'TARGET_BASED' &&
                (!Number.isFinite(Number(r.targetValue)) || Number(r.targetValue) <= 0)
            ) {
                return true;
            }
            return false;
        });
        if (hasInvalidRule) return false;
        const distinctTemplateCount = new Set(enabledRules.map((r) => Number(r.templateId || 0)).filter((id) => id > 0)).size;
        const expectedTotal = Math.max(1, distinctTemplateCount) * 100;
        return Math.abs(activeWeightTotal - expectedTotal) <= 0.01;
    }, [selectedFiscalYear, selectedGroup, scoringRules, activeWeightTotal]);
    const templateNameMap = useMemo(
        () => new Map(templates.map((t) => [t.id, t.template_name])),
        [templates]
    );
    const selectedGroupName = useMemo(
        () => groups.find((g) => String(g.id) === String(selectedGroup))?.group_name || '-',
        [groups, selectedGroup]
    );
    const selectedTemplateFieldCount = useMemo(
        () => selectedScoringTemplates.reduce((sum, tid) => sum + (templateFieldsByTemplate[tid]?.length || 0), 0),
        [selectedScoringTemplates, templateFieldsByTemplate]
    );
    const totalCalculatedAllocation = useMemo(
        () => allocations.reduce((sum, row) => sum + Number(row.calculated_amount || 0), 0),
        [allocations]
    );
    const sortedScores = useMemo(
        () => [...allocations].sort((a, b) => Number(b.score || 0) - Number(a.score || 0)),
        [allocations]
    );
    const resolveFieldLabel = (templateId?: number, fieldName?: string) => {
        if (!templateId || !fieldName) return fieldName || '-';
        const fields = templateFieldsByTemplate[templateId] || [];
        const match = fields.find((f) => f.field_name === fieldName);
        if (!match) return fieldName;
        return match.field_label ? match.field_label : fieldName;
    };

    const fetchFiscalYears = async () => {
        if (!token) return;
        const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch fiscal years');
        setFiscalYears(data.data || []);
    };

    const fetchGroups = async () => {
        if (!token) return;
        const res = await fetch(`${API_BASE_URL}/form-templates/groups`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch groups');
        setGroups(data.data || []);
    };

    const fetchGroupBudgets = async () => {
        if (!token || !selectedFiscalYear) return;
        const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets?fiscalYearId=${selectedFiscalYear}`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch group budgets');
        setGroupBudgets(data.data || []);
    };
    const fetchZonalBudget = async () => {
        if (!token || !selectedFiscalYear) {
            setZonalBudget(null);
            return;
        }
        const res = await fetch(`${API_BASE_URL}/budgeting/zonal-budgets?fiscalYearId=${selectedFiscalYear}`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch zonal budget');
        setZonalBudget(data.data || null);
    };

    const fetchTemplatesForGroup = async (groupId: string) => {
        if (!token || !groupId) {
            setTemplates([]);
            return;
        }
        const res = await fetch(`${API_BASE_URL}/form-templates/active?groupId=${groupId}`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch templates');
        setTemplates(data.data || []);
    };

    const fetchFieldsForTemplate = async (templateId: number) => {
        if (!token || !templateId) return [] as TemplateFieldOption[];
        if (templateFieldsByTemplate[templateId]) return templateFieldsByTemplate[templateId];
        const res = await fetch(`${API_BASE_URL}/form-templates/${templateId}/fields`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch template fields');
        const fields = (data.data || []).filter((f: TemplateFieldOption) => f.is_active !== false);
        setTemplateFieldsByTemplate((prev) => ({ ...prev, [templateId]: fields }));
        return fields;
    };

    const fetchAllocations = async () => {
        if (!token || !selectedGroupBudget) return;
        const res = await fetch(`${API_BASE_URL}/budgeting/allocations?groupBudgetId=${selectedGroupBudget}`, { headers: authHeaders });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch allocations');
        setAllocations(data.data || []);
    };

    useEffect(() => {
        (async () => {
            try {
                setLoading(true);
                await Promise.all([fetchFiscalYears(), fetchGroups()]);
            } catch (error) {
                handleError(error, 'Failed to load budgeting setup');
            } finally {
                setLoading(false);
            }
        })();
    }, [token]);

    useEffect(() => {
        (async () => {
            try {
                await Promise.all([fetchGroupBudgets(), fetchZonalBudget()]);
            } catch (error) {
                handleError(error, 'Failed to load budget setup');
            }
        })();
    }, [selectedFiscalYear]);

    useEffect(() => {
        (async () => {
            try {
                await fetchTemplatesForGroup(selectedGroup);
                setSelectedScoringTemplates([]);
                setScoringRules([]);
            } catch (error) {
                handleError(error, 'Failed to load templates for selected group');
            }
        })();
    }, [selectedGroup]);

    useEffect(() => {
        (async () => {
            try {
                await fetchAllocations();
            } catch (error) {
                handleError(error, 'Failed to load allocations');
            }
        })();
    }, [selectedGroupBudget]);

    useEffect(() => {
        if (!groupBudgets.length) {
            setReviewGroupId('');
            return;
        }
        if (selectedGroupBudget) {
            const current = groupBudgets.find((gb) => String(gb.id) === String(selectedGroupBudget));
            if (current) setReviewGroupId(String(current.group_id));
            return;
        }
        setReviewGroupId(String(groupBudgets[0].group_id));
    }, [groupBudgets, selectedGroupBudget]);

    const createFiscalYear = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({ name: fyName, startDate: fyStart, endDate: fyEnd }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to create fiscal year');
            handleSuccess('Fiscal year created');
            await fetchFiscalYears();
        } catch (error) {
            handleError(error, 'Failed to create fiscal year');
        }
    };

    const activateFiscalYear = async (id: number) => {
        setActivatingFiscalYear(true);
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years/${id}/activate`, {
                method: 'POST',
                headers: authHeaders,
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to activate fiscal year');
            handleSuccess('Fiscal year activated');
            await fetchFiscalYears();
            setExpandedStep(2);
        } catch (error) {
            handleError(error, 'Failed to activate fiscal year');
        } finally {
            setActivatingFiscalYear(false);
        }
    };

    const saveZonalBudget = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/zonal-budgets`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({ fiscalYearId: Number(selectedFiscalYear), totalAmount: Number(zonalBudgetAmount) }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to save zonal budget');
            handleSuccess('Zonal budget saved');
            await fetchZonalBudget();
            setExpandedStep(3);
        } catch (error) {
            handleError(error, 'Failed to save zonal budget');
        }
    };

    const saveGroupBudget = async () => {
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({
                    fiscalYearId: Number(selectedFiscalYear),
                    groupId: Number(selectedGroup),
                    allocatedAmount: Number(groupBudgetAmount),
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to save group budget');
            handleSuccess('Group budget saved');
            await fetchGroupBudgets();
            setExpandedStep(4);
        } catch (error) {
            handleError(error, 'Failed to save group budget');
        }
    };

    const saveScoringModel = async (activate = true) => {
        if (activate) setSavingModel(true);
        else setSavingDraftModel(true);
        try {
            const cleanedRules = scoringRules
                .map((rule) => ({
                    fieldName: String(rule.fieldName || '').trim(),
                    sourceType: rule.sourceType,
                    calculationType: rule.calculationType,
                    weightPercent: Number(rule.weightPercent || 0),
                    targetValue: rule.calculationType === 'TARGET_BASED' ? Number(rule.targetValue) : undefined,
                    isEnabled: Boolean(rule.isEnabled),
                    templateId: rule.templateId,
                }))
                .filter((rule) => rule.fieldName.length > 0);

            if (!cleanedRules.some((rule) => rule.isEnabled)) {
                throw new Error('Enable at least one scoring rule');
            }
            if (cleanedRules.some((rule) => rule.weightPercent < 0 || Number.isNaN(rule.weightPercent))) {
                throw new Error('All weights must be valid numbers');
            }
            if (cleanedRules.some((rule) => !rule.templateId)) {
                throw new Error('Each custom field rule must select a template');
            }
            if (cleanedRules.some((rule) => rule.calculationType === 'TARGET_BASED' && (!Number.isFinite(rule.targetValue) || Number(rule.targetValue) <= 0))) {
                throw new Error('Target-based rules require a target value greater than 0');
            }

            const res = await fetch(`${API_BASE_URL}/budgeting/scoring-models?async=1`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({
                    fiscalYearId: Number(selectedFiscalYear),
                    groupId: Number(selectedGroup),
                    name: modelName,
                    rules: cleanedRules,
                    activate,
                    async: true,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to save scoring model');
            const jobId = data?.data?.jobId;
            if (!jobId) throw new Error('Scoring model job not started');
            for (let i = 0; i < 120; i += 1) {
                await new Promise((resolve) => setTimeout(resolve, 500));
                const jr = await fetch(`${API_BASE_URL}/budgeting/scoring-model-jobs/${jobId}`, { headers: authHeaders });
                const jd = await jr.json();
                if (!jr.ok || !jd.success) throw new Error(jd?.error?.message || 'Failed to check scoring job status');
                const status = String(jd?.data?.status || '');
                if (status === 'DONE') break;
                if (status === 'FAILED') throw new Error(jd?.data?.error || 'Scoring model job failed');
                if (i >= 119) throw new Error('Scoring model save timed out');
            }
            handleSuccess(activate ? 'Scoring model saved and activated' : 'Scoring model saved as draft');
            if (activate) setScoringActivated(true);
        } catch (error) {
            handleError(error, 'Failed to save scoring model');
        } finally {
            setSavingModel(false);
            setSavingDraftModel(false);
        }
    };

    const updateScoringRule = (index: number, patch: Partial<ScoringRuleInput>) => {
        setScoringActivated(false);
        setScoringRules((prev) => prev.map((rule, idx) => (idx === index ? { ...rule, ...patch } : rule)));
    };

    const removeScoringRule = (index: number) => {
        setScoringActivated(false);
        setScoringRules((prev) => prev.filter((_, idx) => idx !== index));
    };

    const regenerateRulesFromTemplates = async (templateIds: number[]) => {
        if (!templateIds.length) {
            setScoringRules([]);
            return;
        }

        try {
            const fieldGroups = (await Promise.all(
                templateIds.map(async (templateId) => ({
                    templateId,
                    fields: (await fetchFieldsForTemplate(templateId)).filter((f) => f.field_name),
                }))
            ))
                .filter((entry) => entry.fields.length > 0);

            if (!fieldGroups.length) {
                setScoringRules([]);
                return;
            }

            const generated: ScoringRuleInput[] = [];
            fieldGroups.forEach((entry) => {
                const getNumberGroupMeta = (field: TemplateFieldOption): { parentLabel: string; childLabel: string } | null => {
                    const raw = String(field.field_label || '').trim();
                    if (!raw) return null;
                    const parts = raw.split(' - ').map((p) => p.trim()).filter(Boolean);
                    if (parts.length < 2) return null;
                    const parentLabel = String(parts[0] || '').trim();
                    const childLabel = String(parts.slice(1).join(' - ') || '').trim();
                    if (!parentLabel || !childLabel) return null;
                    return { parentLabel, childLabel };
                };

                const parentGroups = new Map<string, TemplateFieldOption[]>();
                const standalone: TemplateFieldOption[] = [];

                entry.fields.forEach((field) => {
                    const meta = getNumberGroupMeta(field);
                    if (!meta) {
                        standalone.push(field);
                        return;
                    }
                    const siblings = entry.fields.filter((f) => getNumberGroupMeta(f)?.parentLabel === meta.parentLabel);
                    if (siblings.length < 2) {
                        standalone.push(field);
                        return;
                    }
                    if (!parentGroups.has(meta.parentLabel)) {
                        parentGroups.set(meta.parentLabel, []);
                    }
                    parentGroups.get(meta.parentLabel)?.push(field);
                });

                const topLevelUnits = standalone.length + parentGroups.size;
                if (topLevelUnits <= 0) return;
                const unitShare = 100 / topLevelUnits;

                standalone.forEach((f) => {
                    generated.push({
                        fieldName: f.field_name,
                        sourceType: 'CUSTOM_FIELD',
                        calculationType: 'MAX_NORMALIZED',
                        weightPercent: Number(unitShare.toFixed(6)),
                        isEnabled: true,
                        templateId: entry.templateId,
                    });
                });

                parentGroups.forEach((children) => {
                    const childShare = unitShare / children.length;
                    children.forEach((f) => {
                        generated.push({
                            fieldName: f.field_name,
                            sourceType: 'CUSTOM_FIELD',
                            calculationType: 'MAX_NORMALIZED',
                            weightPercent: Number(childShare.toFixed(6)),
                            isEnabled: true,
                            templateId: entry.templateId,
                        });
                    });
                });
            });
            setScoringRules(generated);
            setScoringActivated(false);
        } catch (error) {
            handleError(error, 'Failed to generate rules from templates');
        }
    };

    const calculate = async () => {
        setCalculating(true);
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets/${selectedGroupBudget}/calculate`, {
                method: 'POST',
                headers: authHeaders,
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to calculate allocations');
            handleSuccess('Calculation complete');
            await fetchAllocations();
        } catch (error) {
            handleError(error, 'Failed to calculate allocations');
        } finally {
            setCalculating(false);
        }
    };

    const approveAllocation = async (row: AllocationRow) => {
        try {
            const amount = row.approved_amount ?? row.calculated_amount;
            const res = await fetch(`${API_BASE_URL}/budgeting/allocations/${row.id}/approve`, {
                method: 'POST',
                headers: authHeaders,
                body: JSON.stringify({ approvedAmount: Number(amount), reason: 'Approved via budgeting screen' }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to approve allocation');
            handleSuccess('Allocation approved');
            await fetchAllocations();
        } catch (error) {
            handleError(error, 'Failed to approve allocation');
        }
    };

    const lockBudget = async () => {
        setLocking(true);
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets/${selectedGroupBudget}/lock`, {
                method: 'POST',
                headers: authHeaders,
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to lock budget');
            handleSuccess('Group budget locked');
            await fetchGroupBudgets();
            await fetchAllocations();
        } catch (error) {
            handleError(error, 'Failed to lock budget');
        } finally {
            setLocking(false);
        }
    };

    const unlockBudget = async () => {
        setUnlocking(true);
        try {
            const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets/${selectedGroupBudget}/unlock`, {
                method: 'POST',
                headers: authHeaders,
            });
            const data = await res.json();
            if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to unlock budget');
            handleSuccess('Group budget unlocked');
            await fetchGroupBudgets();
            await fetchAllocations();
        } catch (error) {
            handleError(error, 'Failed to unlock budget');
        } finally {
            setUnlocking(false);
        }
    };

    const getAllocationStatusView = (row: AllocationRow): { label: 'Approved' | 'Pending' | 'Rejected'; className: string } => {
        const s = String(row.status || '').toUpperCase();
        if (s === 'REJECTED') return { label: 'Rejected', className: 'text-red-700 border-red-200 bg-red-50' };
        if (s === 'APPROVED' || s === 'LOCKED' || row.approved_amount != null) {
            return { label: 'Approved', className: 'text-emerald-700 border-emerald-200 bg-emerald-50' };
        }
        return { label: 'Pending', className: 'text-amber-700 border-amber-200 bg-amber-50' };
    };

    return (
        <div className="space-y-5">
            <div className="bg-card text-card-foreground rounded-2xl border border-border p-5 shadow-sm">
                <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-muted border border-border flex items-center justify-center">
                        <Wallet className="w-5 h-5 text-muted-foreground" />
                    </div>
                    <div>
                        <h1 className="text-xl font-semibold text-foreground">Performance Budgeting</h1>
                        <p className="text-sm text-muted-foreground">Group-based allocation from approved template data</p>
                    </div>
                </div>
            </div>

            <div className="bg-card text-card-foreground rounded-2xl border border-border p-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <h3 className="font-semibold text-foreground">Step 1: Fiscal Year Selection</h3>
                    <span className="text-xs text-muted-foreground">Required for all budgeting actions</span>
                </div>
                <div className="mt-3">
                    <ModernSelect
                        value={selectedFiscalYear || 'none'}
                        onChange={(v) => setSelectedFiscalYear(v === 'none' ? '' : v)}
                        options={[
                            { id: 'none', label: 'Select Fiscal Year' },
                            ...fiscalYears.map((fy) => ({ id: String(fy.id), label: `${fy.name}${fy.is_active ? ' (Active)' : ''}` })),
                        ]}
                        placeholder="Select Fiscal Year"
                    />
                </div>
                <div className="mt-2">
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border ${step1Complete ? 'border-emerald-300 text-emerald-700' : 'border-amber-300 text-amber-700'}`}>
                        {step1Complete ? 'Active' : 'Not Active'}
                    </span>
                </div>
            </div>


            {canAdmin && activeSection === 'setup' && (
                <div className="w-full">
                    <WorkflowStep
                        stepNumber={1}
                        title="Fiscal Year Selection"
                        description="Create and activate a fiscal year to begin budgeting"
                        isComplete={step1Complete}
                        isActive={expandedStep === 1 || step1Complete}
                        isDisabled={false}
                        isExpanded={expandedStep === 1}
                        onToggle={() => setExpandedStep(expandedStep === 1 ? 0 : 1)}
                        badge={selectedFiscalYearMeta ? (
                            <StatusBadge variant={step1Complete ? 'active' : 'draft'}>
                                {step1Complete ? 'ACTIVE' : 'DRAFT'}
                            </StatusBadge>
                        ) : null}
                    >
                        <div className="space-y-2 mb-3">
                            <input className="w-full rounded-lg border border-border px-3 py-2 text-sm" placeholder="FY Name" value={fyName} onChange={(e) => setFyName(e.target.value)} />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input className="w-full rounded-lg border border-border px-3 py-2 text-sm" type="date" value={fyStart} onChange={(e) => setFyStart(e.target.value)} />
                                <input className="w-full rounded-lg border border-border px-3 py-2 text-sm" type="date" value={fyEnd} onChange={(e) => setFyEnd(e.target.value)} />
                            </div>
                            <button onClick={createFiscalYear} className="rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-medium inline-flex items-center gap-2">
                                <PlusCircle className="w-4 h-4" /> Create Fiscal Year
                            </button>
                        </div>
                        {selectedFiscalYear && (
                            <button
                                onClick={() => activateFiscalYear(Number(selectedFiscalYear))}
                                disabled={activatingFiscalYear || selectedFiscalYearMeta?.is_active}
                                className="rounded-lg border border-emerald-400 bg-card text-card-foreground px-3 py-2 text-sm font-medium text-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
                            >
                                {activatingFiscalYear ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                {selectedFiscalYearMeta?.is_active ? 'Selected FY Is Active' : activatingFiscalYear ? 'Activating...' : 'Activate'}
                            </button>
                        )}
                    </WorkflowStep>

                    <WorkflowStep
                        stepNumber={2}
                        title="Zonal Budget Setup"
                        description="Define the total budget for this zone"
                        isComplete={step2Complete}
                        isActive={step1Complete}
                        isDisabled={!step1Complete}
                        isExpanded={expandedStep === 2}
                        onToggle={() => step1Complete && setExpandedStep(expandedStep === 2 ? 0 : 2)}
                        badge={<StatusBadge variant={step2Complete ? 'active' : 'warning'}>{step2Complete ? 'SAVED' : 'NOT CONFIGURED'}</StatusBadge>}
                    >
                        <div className="space-y-2">
                            <input className="w-full rounded-lg border border-border px-3 py-2 text-sm" placeholder="Zonal Budget Amount" value={zonalBudgetAmount} onChange={(e) => setZonalBudgetAmount(e.target.value)} />
                            <button onClick={saveZonalBudget} disabled={!selectedFiscalYear || !step1Complete} className="rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-medium disabled:opacity-50">Save Budget</button>
                        </div>
                    </WorkflowStep>

                    <WorkflowStep
                        stepNumber={3}
                        title="Allocate to Groups"
                        description="Distribute the zonal budget across department groups"
                        isComplete={step3Complete}
                        isActive={step2Complete}
                        isDisabled={!step2Complete}
                        isExpanded={expandedStep === 3}
                        onToggle={() => step2Complete && setExpandedStep(expandedStep === 3 ? 0 : 3)}
                        badge={<StatusBadge variant={step3Complete ? 'active' : 'warning'}>{step3Complete ? `${groupBudgets.length} GROUP` : 'NO ALLOCATIONS'}</StatusBadge>}
                    >
                        <BudgetProgress allocated={totalAllocatedToGroups} total={zonalTotal} label="Total Allocated" />
                        <div className="mt-3 space-y-2">
                            <ModernSelect
                                value={selectedGroup || 'none'}
                                onChange={(v) => setSelectedGroup(v === 'none' ? '' : v)}
                                options={[{ id: 'none', label: 'Select Group' }, ...groups.map((g) => ({ id: String(g.id), label: g.group_name }))]}
                                placeholder="Select Group"
                            />
                            <input className="w-full rounded-lg border border-border px-3 py-2 text-sm" placeholder="Amount" value={groupBudgetAmount} onChange={(e) => setGroupBudgetAmount(e.target.value)} />
                            <button onClick={saveGroupBudget} disabled={!selectedFiscalYear || !selectedGroup || !step2Complete} className="rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-medium disabled:opacity-50">Add</button>
                        </div>
                    </WorkflowStep>

                    <WorkflowStep
                        stepNumber={4}
                        title="Configure Scoring Model"
                        description="Define scoring rules and weights for performance evaluation"
                        isComplete={step4Complete}
                        isActive={step3Complete}
                        isDisabled={!step3Complete}
                        isExpanded={expandedStep === 4}
                        onToggle={() => step3Complete && setExpandedStep(expandedStep === 4 ? 0 : 4)}
                        badge={<StatusBadge variant={step4Complete ? 'active' : 'incomplete'}>{step4Complete ? 'ACTIVE' : 'WEIGHTS INCOMPLETE'}</StatusBadge>}
                        isLast
                    >
                        <div className="space-y-2">
                            <input className="w-full rounded-lg border border-border px-3 py-2 text-sm" placeholder="Model Name" value={modelName} onChange={(e) => setModelName(e.target.value)} />
                            <ModernSelect
                                value={selectedGroup || 'none'}
                                onChange={(v) => setSelectedGroup(v === 'none' ? '' : v)}
                                options={[{ id: 'none', label: 'Select Group First' }, ...groups.map((g) => ({ id: String(g.id), label: g.group_name }))]}
                                placeholder="Select Group"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="rounded-lg border border-border bg-muted/50 p-2">
                                    <p className="text-[11px] text-muted-foreground">Group</p>
                                    <p className="text-xs font-medium text-foreground">{selectedGroupName}</p>
                                </div>
                                <div className="rounded-lg border border-border bg-muted/50 p-2">
                                    <p className="text-[11px] text-muted-foreground">Templates Found</p>
                                    <p className="text-xs font-medium text-foreground">{templates.length}</p>
                                </div>
                                <div className="rounded-lg border border-border bg-muted/50 p-2">
                                    <p className="text-[11px] text-muted-foreground">Total Fields</p>
                                    <p className="text-xs font-medium text-foreground">{selectedTemplateFieldCount}</p>
                                </div>
                            </div>
                            <WeightTracker currentWeight={Number(activeWeightTotal.toFixed(0))} maxWeight={100} />
                            <div className="rounded-lg border border-border p-2">
                                <p className="text-xs font-medium text-muted-foreground mb-2">Templates in selected group</p>
                                {!selectedGroup && <p className="text-xs text-muted-foreground">Select group to load templates.</p>}
                                {!!selectedGroup && !templates.length && <p className="text-xs text-muted-foreground">No templates found in this group.</p>}
                                <div className="max-h-40 overflow-auto space-y-1">
                                    {templates.map((t) => {
                                        const checked = selectedScoringTemplates.includes(t.id);
                                        return (
                                            <label key={t.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={(e) => {
                                                        const next = e.target.checked
                                                            ? [...selectedScoringTemplates, t.id]
                                                            : selectedScoringTemplates.filter((id) => id !== t.id);
                                                        setSelectedScoringTemplates(next);
                                                    }}
                                                />
                                                <span>{t.template_name}</span>
                                            </label>
                                        );
                                    })}
                                </div>
                                <button
                                    onClick={() => regenerateRulesFromTemplates(selectedScoringTemplates)}
                                    disabled={!selectedScoringTemplates.length || !step3Complete}
                                    className="mt-2 w-full rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted-foreground disabled:opacity-50"
                                >
                                    Generate Field Rules (Auto Weight)
                                </button>
                            </div>
                            <div className="rounded-lg border border-border p-2 space-y-2 max-h-[360px] overflow-auto">
                                {scoringRules.map((rule, idx) => (
                                    <div key={`${idx}-${rule.fieldName}`} className="rounded-md border border-border p-2 bg-muted/50/50 space-y-2">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                            <div className="rounded-lg border border-border bg-card text-card-foreground px-3 py-2 text-muted-foreground">
                                                Template: {rule.templateId ? (templateNameMap.get(rule.templateId) || `Template ${rule.templateId}`) : '-'}
                                            </div>
                                            <div className="rounded-lg border border-border bg-card text-card-foreground px-3 py-2 text-muted-foreground">
                                                Field: {resolveFieldLabel(rule.templateId, rule.fieldName)}
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                            <ModernSelect
                                                value={rule.calculationType}
                                                onChange={(v) => updateScoringRule(idx, { calculationType: v as ScoringRuleInput['calculationType'] })}
                                                options={[
                                                    { id: 'MAX_NORMALIZED', label: 'Max Normalized' },
                                                    { id: 'MIN_NORMALIZED', label: 'Min Normalized' },
                                                    { id: 'TARGET_BASED', label: 'Target Based' },
                                                ]}
                                                placeholder="Calculation"
                                            />
                                            <input
                                                className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                placeholder="Weight %"
                                                value={rule.weightPercent}
                                                onChange={(e) => updateScoringRule(idx, { weightPercent: Number(e.target.value) })}
                                            />
                                            {rule.calculationType === 'TARGET_BASED' ? (
                                                <input
                                                    className="w-full rounded-lg border border-border px-3 py-2 text-sm"
                                                    type="number"
                                                    min={0}
                                                    step="0.01"
                                                    placeholder="Target Value"
                                                    value={rule.targetValue ?? ''}
                                                    onChange={(e) => updateScoringRule(idx, { targetValue: Number(e.target.value) })}
                                                />
                                            ) : (
                                                <div className="rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground flex items-center">
                                                    No target needed
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                                                <input
                                                    type="checkbox"
                                                    checked={rule.isEnabled}
                                                    onChange={(e) => updateScoringRule(idx, { isEnabled: e.target.checked })}
                                                />
                                                Enabled
                                            </label>
                                            <button
                                                onClick={() => removeScoringRule(idx)}
                                                className="text-xs rounded-md border border-border px-2 py-1 text-muted-foreground"
                                                disabled={scoringRules.length <= 1}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>Active weight total: {activeWeightTotal.toFixed(2)}%</span>
                                <span>Each template auto-balances to 100</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <button
                                    onClick={() => setScoringRules([])}
                                    disabled={!scoringRules.length}
                                    className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground disabled:opacity-50"
                                >
                                    Reset Weights
                                </button>
                                <button onClick={() => saveScoringModel(false)} disabled={!canSaveScoringModel || savingDraftModel || !step3Complete} className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground disabled:opacity-50 inline-flex items-center justify-center gap-2">
                                    {savingDraftModel ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                    {savingDraftModel ? 'Saving Draft...' : 'Save Draft'}
                                </button>
                                <button onClick={() => saveScoringModel(true)} disabled={!canSaveScoringModel || savingModel || !step3Complete} className="rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-medium disabled:opacity-50 inline-flex items-center justify-center gap-2">
                                    {savingModel ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                    {savingModel ? 'Activating...' : 'Activate Model'}
                                </button>
                            </div>
                            {!canSaveScoringModel && (
                                <p className="text-xs text-muted-foreground">
                                    Complete rule generation. Enabled weight total must be 100 per template.
                                </p>
                            )}
                        </div>
                    </WorkflowStep>
                </div>
            )}

            {!canAdmin && (
                <div className="bg-card text-card-foreground rounded-2xl border border-border p-4 shadow-sm">
                    <p className="text-sm text-muted-foreground">
                        {isWoredaOnly
                            ? 'Woreda Admin can review final allocations only.'
                            : 'Zone Admin can approve and lock allocations after calculation.'}
                    </p>
                </div>
            )}

            {activeSection === 'review' && (
                <div className="bg-card text-card-foreground rounded-2xl border border-border p-4 shadow-sm space-y-3">
                    <h3 className="font-semibold text-foreground">Run & Review</h3>
                    {!step1Complete && (
                        <p className="text-xs text-amber-700">Fiscal year must be active before running calculations.</p>
                    )}
                    <div className="rounded-xl border border-border p-3 grid grid-cols-1 md:grid-cols-3 gap-2">
                        <ModernSelect
                            value={selectedFiscalYear || 'none'}
                            onChange={(v) => setSelectedFiscalYear(v === 'none' ? '' : v)}
                            options={[
                                { id: 'none', label: 'Select Fiscal Year' },
                                ...fiscalYears.map((fy) => ({ id: String(fy.id), label: fy.name })),
                            ]}
                            placeholder="Fiscal Year"
                        />
                        <ModernSelect
                            value={reviewGroupId || 'none'}
                            onChange={(v) => {
                                const gid = v === 'none' ? '' : v;
                                setReviewGroupId(gid);
                                const first = groupBudgets.find((gb) => String(gb.group_id) === gid);
                                setSelectedGroupBudget(first ? String(first.id) : '');
                            }}
                            options={[
                                { id: 'none', label: 'Select Group' },
                                ...Array.from(new Map(groupBudgets.map((gb) => [gb.group_id, gb])).values())
                                    .map((gb) => ({ id: String(gb.group_id), label: gb.group_name })),
                            ]}
                            placeholder="Group"
                        />
                        {canAdmin && (
                            <button
                                onClick={calculate}
                                disabled={!selectedGroupBudget || selectedGroupBudgetMeta?.status === 'LOCKED' || calculating || !step1Complete}
                                className="rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50"
                            >
                                {calculating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                                {calculating ? 'Running...' : 'Run Calculation'}
                            </button>
                        )}
                    </div>
                    {selectedGroupBudgetMeta?.status === 'LOCKED' && (
                        <p className="text-xs text-amber-700">This group budget is locked. Unlock it to run recalculation.</p>
                    )}
                    {(calculating || savingModel || locking || unlocking) && (
                        <div className="rounded-lg border border-blue-200 bg-blue-50 p-2">
                            <div className="flex items-center gap-2 text-xs text-blue-700">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Working... please wait.
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-blue-100">
                                <div className="h-full w-1/3 animate-[pulse_1.2s_ease-in-out_infinite] bg-blue-500" />
                            </div>
                        </div>
                    )}

                    <div className="hidden md:grid md:grid-cols-2 gap-3">
                    <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-muted-foreground">
                            <tr>
                                <th className="text-left px-3 py-2">Entity</th>
                                <th className="text-left px-3 py-2">Score</th>
                                <th className="text-left px-3 py-2">Rank</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedScores.map((row, idx) => (
                                <tr key={row.id} className="border-t border-slate-100">
                                    <td className="px-3 py-2">{row.woreda_name}</td>
                                    <td className="px-3 py-2">{(Number(row.score || 0) * 100).toFixed(1)}</td>
                                    <td className="px-3 py-2">#{idx + 1}</td>
                                </tr>
                            ))}
                            {!allocations.length && (
                                <tr>
                                    <td colSpan={3} className="px-3 py-4 text-center text-muted-foreground">
                                        {loading ? 'Loading...' : 'No allocations found'}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                    </div>
                    <div className="rounded-xl border border-border p-3 bg-muted/50/40">
                        <h4 className="text-sm font-semibold text-foreground mb-3">Budget Allocation Preview</h4>
                        <div className="space-y-2 max-h-[330px] overflow-auto">
                            {[...allocations]
                                .sort((a, b) => Number(b.calculated_amount || 0) - Number(a.calculated_amount || 0))
                                .map((row) => (
                                    <div key={`preview-${row.id}`} className="rounded-lg border border-border bg-card text-card-foreground p-2">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-medium text-foreground">{row.woreda_name}</span>
                                            <span className="text-muted-foreground">{(Number(row.score || 0) * 100).toFixed(2)}%</span>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground">Allocation</span>
                                            <span className="font-medium text-foreground">{Number(row.calculated_amount || 0).toFixed(2)}</span>
                                        </div>
                                        <div className="mt-1 flex items-center justify-between text-xs">
                                            <span className="text-muted-foreground">Status</span>
                                            {(() => {
                                                const statusView = getAllocationStatusView(row);
                                                return (
                                                    <span className={`px-1.5 py-0.5 rounded-full border ${statusView.className}`}>
                                                        {statusView.label}
                                                    </span>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                ))}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                            <div className="rounded-md border border-border bg-card text-card-foreground p-2">
                                <p className="text-muted-foreground">Total Score</p>
                                <p className="font-semibold text-foreground">{allocations.reduce((sum, r) => sum + Number(r.score || 0), 0).toFixed(4)}</p>
                            </div>
                            <div className="rounded-md border border-border bg-card text-card-foreground p-2">
                                <p className="text-muted-foreground">Total Budget</p>
                                <p className="font-semibold text-foreground">{totalCalculatedAllocation.toFixed(2)}</p>
                            </div>
                        </div>
                    </div>
                    </div>
                    <div className="md:hidden space-y-2">
                    {allocations.map((row) => (
                        <div key={row.id} className="rounded-xl border border-border p-3 bg-muted/50/50">
                            <div className="flex items-center justify-between">
                                <p className="font-medium text-foreground text-sm">{row.woreda_name}</p>
                                {(() => {
                                    const statusView = getAllocationStatusView(row);
                                    return (
                                        <span className={`text-xs px-2 py-0.5 rounded-full border ${statusView.className}`}>
                                            {statusView.label}
                                        </span>
                                    );
                                })()}
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                                <div className="rounded-md bg-card text-card-foreground border border-border p-2">
                                    <p className="text-muted-foreground">Score</p>
                                    <p className="font-semibold text-foreground">{(Number(row.score || 0) * 100).toFixed(2)}%</p>
                                </div>
                                <div className="rounded-md bg-card text-card-foreground border border-border p-2">
                                    <p className="text-muted-foreground">Calculated</p>
                                    <p className="font-semibold text-foreground">{row.calculated_amount}</p>
                                </div>
                                <div className="rounded-md bg-card text-card-foreground border border-border p-2">
                                    <p className="text-muted-foreground">Approved</p>
                                    <p className="font-semibold text-foreground">{row.approved_amount ?? '-'}</p>
                                </div>
                            </div>
                            <div className="mt-2">
                                {canApprove && row.status !== 'LOCKED' ? (
                                    <button onClick={() => approveAllocation(row)} className="w-full rounded-md border border-border px-2 py-1.5 text-xs inline-flex items-center justify-center gap-1">
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                                    </button>
                                ) : (
                                    <div className="text-center text-xs text-slate-400 py-1">No action</div>
                                )}
                            </div>
                        </div>
                    ))}
                    {!allocations.length && (
                        <div className="rounded-xl border border-border p-4 text-center text-sm text-muted-foreground">
                            {loading ? 'Loading...' : 'No allocations found'}
                        </div>
                    )}
                    </div>
                    <div className="flex justify-end gap-2">
                        {canApprove && selectedGroupBudgetMeta?.status === 'LOCKED' && (
                            <button
                                onClick={unlockBudget}
                                disabled={!selectedGroupBudget || unlocking}
                                className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground inline-flex items-center gap-2 disabled:opacity-50"
                            >
                                {unlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                {unlocking ? 'Unlocking...' : 'Unlock'}
                            </button>
                        )}
                        {canApprove && (
                            <button
                                onClick={lockBudget}
                                disabled={!selectedGroupBudget || !allocations.length || selectedGroupBudgetMeta?.status === 'LOCKED' || locking}
                                className="rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium inline-flex items-center gap-2 disabled:opacity-50"
                            >
                                {locking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                                {locking ? 'Locking...' : 'Approve & Lock Allocation'}
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default BudgetWorkspace;
