import { Fragment, useEffect, useMemo, useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import {
  CalendarDays,
  DollarSign,
  Plus,
  Wand2,
  RotateCcw,
  Lock,
  Loader2,
  Trash2,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  CheckCircle2,
  Sliders,
} from 'lucide-react';
import { API_BASE_URL } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { StatusBadge } from '@/components/StatusBadge';
import { BudgetProgress } from '@/components/BudgetProgress';
import { WeightTracker } from '@/components/WeightTracker';
import ModernSelect from '@/components/ModernSelect';
import { DatePicker } from '@/components/DatePicker';
import { ProgressButton } from '@/components/motion';

interface FiscalYear {
  id: number;
  name: string;
  is_active: boolean;
  start_date: string;
  end_date: string;
}
interface ZonalBudget {
  id: number;
  total_amount: number;
  status: string;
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
interface TemplateOption {
  id: number;
  template_name: string;
}
interface TemplateFieldOption {
  field_name: string;
  field_label?: string;
  is_active?: boolean;
}
interface ScoringRuleInput {
  fieldName: string;
  fieldLabel: string;
  parentLabel: string;
  childLabel?: string | null;
  sourceType: 'CUSTOM_FIELD';
  calculationType: 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED';
  weightPercent: number;
  targetValue?: number;
  isEnabled: boolean;
  templateId?: number;
}

const cleanFieldLabel = (label?: string, fallback?: string) => {
  const base = String(label || fallback || '').trim();
  return base.replace(/\s*\([^)]*\)\s*/g, '').trim();
};

const splitParentChildLabel = (label: string): { parentLabel: string; childLabel: string | null } => {
  if (!label.includes(' - ')) return { parentLabel: label, childLabel: null };
  const [parentRaw, ...childParts] = label.split(' - ');
  const parentLabel = cleanFieldLabel(parentRaw);
  const childLabel = cleanFieldLabel(childParts.join(' - '));
  if (!parentLabel || !childLabel) return { parentLabel: label, childLabel: null };
  return { parentLabel, childLabel };
};

const round1 = (value: number) => Math.round(Number(value || 0) * 10) / 10;

export default function BudgetSetup() {
  const { token } = useAuth();
  const { handleError, handleSuccess } = useApiErrorHandler();

  const [expandedStep, setExpandedStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [savingModel, setSavingModel] = useState(false);

  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupBudgets, setGroupBudgets] = useState<GroupBudget[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const [templateFieldsByTemplate, setTemplateFieldsByTemplate] = useState<Record<number, TemplateFieldOption[]>>({});
  const [zonalBudget, setZonalBudget] = useState<ZonalBudget | null>(null);

  const [selectedFiscalYear, setSelectedFiscalYear] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('');
  const [selectedScoringGroup, setSelectedScoringGroup] = useState('');
  const [selectedScoringTemplates, setSelectedScoringTemplates] = useState<number[]>([]);

  const [fyName, setFyName] = useState('');
  const [fyStart, setFyStart] = useState('');
  const [fyEnd, setFyEnd] = useState('');
  const [zonalBudgetAmount, setZonalBudgetAmount] = useState('');
  const [groupBudgetAmount, setGroupBudgetAmount] = useState('');
  const [modelName, setModelName] = useState('Default Model');
  const [scoringRules, setScoringRules] = useState<ScoringRuleInput[]>([]);
  const [scoringActivated, setScoringActivated] = useState(false);
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
    [token]
  );

  const selectedFiscalYearMeta = useMemo(
    () => fiscalYears.find((fy) => String(fy.id) === selectedFiscalYear) || null,
    [fiscalYears, selectedFiscalYear]
  );

  const step1Complete = Boolean(selectedFiscalYearMeta?.is_active);
  const step2Complete = Boolean(zonalBudget && Number(zonalBudget.total_amount || 0) > 0);
  const step3Complete = groupBudgets.length > 0;
  const step4Complete = scoringActivated;

  const totalAllocated = useMemo(
    () => groupBudgets.reduce((sum, gb) => sum + Number(gb.allocated_amount || 0), 0),
    [groupBudgets]
  );
  const zonalTotal = Number(zonalBudget?.total_amount || 0);
  const activeWeight = useMemo(
    () => scoringRules.filter((r) => r.isEnabled).reduce((sum, r) => sum + Number(r.weightPercent || 0), 0),
    [scoringRules]
  );
  const selectedScoringGroupName = useMemo(
    () => groups.find((g) => String(g.id) === selectedScoringGroup)?.group_name || '-',
    [groups, selectedScoringGroup]
  );
  const selectedTemplateFieldCount = useMemo(
    () => selectedScoringTemplates.reduce((sum, tid) => sum + (templateFieldsByTemplate[tid]?.length || 0), 0),
    [selectedScoringTemplates, templateFieldsByTemplate]
  );

  const parentRuleGroups = useMemo(() => {
    const grouped = new Map<
      string,
      {
        key: string;
        templateId: number;
        parentLabel: string;
        rules: Array<ScoringRuleInput & { index: number }>;
      }
    >();

    scoringRules.forEach((rule, index) => {
      const templateId = Number(rule.templateId || 0);
      const parentLabel = rule.parentLabel || rule.fieldLabel || rule.fieldName;
      const key = `${templateId}:${parentLabel}`;
      const row = grouped.get(key) || { key, templateId, parentLabel, rules: [] };
      row.rules.push({ ...rule, index });
      grouped.set(key, row);
    });

    return Array.from(grouped.values());
  }, [scoringRules]);

  const fetchFiscalYears = async () => {
    const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years`, { headers: authHeaders });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch fiscal years');
    setFiscalYears(data.data || []);
  };

  const fetchGroups = async () => {
    const res = await fetch(`${API_BASE_URL}/form-templates/groups`, { headers: authHeaders });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch groups');
    setGroups(data.data || []);
  };

  const fetchGroupBudgets = async () => {
    if (!selectedFiscalYear) return;
    const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets?fiscalYearId=${selectedFiscalYear}`, {
      headers: authHeaders,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch group budgets');
    setGroupBudgets((data.data || []).filter((gb: GroupBudget) => Number(gb.allocated_amount || 0) > 0));
  };

  const fetchZonalBudget = async () => {
    if (!selectedFiscalYear) return setZonalBudget(null);
    const res = await fetch(`${API_BASE_URL}/budgeting/zonal-budgets?fiscalYearId=${selectedFiscalYear}`, {
      headers: authHeaders,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch zonal budget');
    setZonalBudget(data.data || null);
  };

  const fetchTemplatesForGroup = async (groupId: string) => {
    if (!groupId) {
      setTemplates([]);
      return [] as TemplateOption[];
    }
    const res = await fetch(`${API_BASE_URL}/form-templates/active?groupId=${groupId}`, { headers: authHeaders });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch templates');
    setTemplates(data.data || []);
    return data.data || [];
  };

  const fetchFieldsForTemplate = async (templateId: number) => {
    if (templateFieldsByTemplate[templateId]) return templateFieldsByTemplate[templateId];
    const res = await fetch(`${API_BASE_URL}/form-templates/${templateId}/fields`, { headers: authHeaders });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch template fields');
    const fields = (data.data || []).filter((f: TemplateFieldOption) => f.is_active !== false);
    setTemplateFieldsByTemplate((prev) => ({ ...prev, [templateId]: fields }));
    return fields;
  };

  const buildRulesFromTemplates = async (templateIds: number[]) => {
    const groupsWithFields = await Promise.all(
      templateIds.map(async (templateId) => ({
        templateId,
        fields: (await fetchFieldsForTemplate(templateId)).filter((f) => f.field_name),
      }))
    );

    const generated: ScoringRuleInput[] = [];

    for (const entry of groupsWithFields) {
      if (!entry.fields.length) continue;

      const parentMap = new Map<string, TemplateFieldOption[]>();
      entry.fields.forEach((field) => {
        const cleaned = cleanFieldLabel(field.field_label, field.field_name);
        const { parentLabel } = splitParentChildLabel(cleaned);
        const list = parentMap.get(parentLabel) || [];
        list.push(field);
        parentMap.set(parentLabel, list);
      });

      const parentGroups = Array.from(parentMap.entries());
      const parentShare = parentGroups.length > 0 ? 100 / parentGroups.length : 0;

      parentGroups.forEach(([parentLabel, fields]) => {
        const childShare = fields.length > 0 ? parentShare / fields.length : 0;
        fields.forEach((field) => {
          const cleaned = cleanFieldLabel(field.field_label, field.field_name);
          const { childLabel } = splitParentChildLabel(cleaned);
          generated.push({
            fieldName: field.field_name,
            fieldLabel: cleaned,
            parentLabel,
            childLabel,
            sourceType: 'CUSTOM_FIELD',
            calculationType: 'MAX_NORMALIZED',
            weightPercent: round1(childShare),
            isEnabled: true,
            templateId: entry.templateId,
          });
        });
      });
    }

    setScoringRules(generated);
    setExpandedParents({});
  };

  useEffect(() => {
    if (!token) return;
    Promise.all([fetchFiscalYears(), fetchGroups()]).catch((e) => handleError(e));
  }, [token]);

  useEffect(() => {
    Promise.all([fetchGroupBudgets(), fetchZonalBudget()]).catch((e) => handleError(e));
  }, [selectedFiscalYear]);

  useEffect(() => {
    const loadScoringGroupTemplates = async () => {
      setSelectedScoringTemplates([]);
      setScoringRules([]);
      setScoringActivated(false);
      if (!selectedScoringGroup) return;

      const groupTemplates = await fetchTemplatesForGroup(selectedScoringGroup);
      const templateIds = groupTemplates.map((t) => Number(t.id)).filter((id) => id > 0);
      setSelectedScoringTemplates(templateIds);
      await buildRulesFromTemplates(templateIds);
    };

    loadScoringGroupTemplates().catch((e) => handleError(e));
  }, [selectedScoringGroup]);

  useEffect(() => {
    if (!selectedScoringGroup && groupBudgets.length > 0) {
      setSelectedScoringGroup(String(groupBudgets[0].group_id));
    }
  }, [groupBudgets, selectedScoringGroup]);

  const createFiscalYear = async () => {
    try {
      setSaving(true);
      const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ name: fyName, startDate: fyStart, endDate: fyEnd }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to create fiscal year');
      handleSuccess('Fiscal year created');
      await fetchFiscalYears();
    } catch (e) {
      handleError(e);
    } finally {
      setSaving(false);
    }
  };

  const activateFiscalYear = async () => {
    try {
      setSaving(true);
      const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years/${selectedFiscalYear}/activate`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to activate fiscal year');
      handleSuccess('Fiscal year activated');
      await fetchFiscalYears();
      setExpandedStep(2);
    } catch (e) {
      handleError(e);
    } finally {
      setSaving(false);
    }
  };

  const saveZonalBudget = async () => {
    try {
      setSaving(true);
      const res = await fetch(`${API_BASE_URL}/budgeting/zonal-budgets`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          fiscalYearId: Number(selectedFiscalYear),
          totalAmount: Number(zonalBudgetAmount),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to save zonal budget');
      handleSuccess('Zonal budget saved');
      await fetchZonalBudget();
      setExpandedStep(3);
    } catch (e) {
      handleError(e);
    } finally {
      setSaving(false);
    }
  };

  const addGroupAllocation = async () => {
    try {
      setSaving(true);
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
      handleSuccess('Group allocation saved');
      await fetchGroupBudgets();
      setGroupBudgetAmount('');
      setExpandedStep(4);
    } catch (e) {
      handleError(e);
    } finally {
      setSaving(false);
    }
  };

  const removeGroupAllocation = async (groupId: number) => {
    try {
      setSaving(true);
      const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          fiscalYearId: Number(selectedFiscalYear),
          groupId,
          allocatedAmount: 0,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to remove group allocation');
      handleSuccess('Group allocation removed');
      await fetchGroupBudgets();
    } catch (e) {
      handleError(e);
    } finally {
      setSaving(false);
    }
  };

  const autoGenerateRules = async () => {
    try {
      await buildRulesFromTemplates(selectedScoringTemplates);
      setScoringActivated(false);
      handleSuccess('Auto weights distributed by parent groups');
    } catch (e) {
      handleError(e);
    }
  };

  const saveScoringModel = async (activate: boolean) => {
    try {
      setSavingModel(true);
      const rules = scoringRules
        .filter((r) => r.isEnabled)
        .map((r) => ({
          fieldName: r.fieldName,
          sourceType: r.sourceType,
          calculationType: r.calculationType,
          weightPercent: Number(r.weightPercent),
          targetValue: r.targetValue,
          isEnabled: true,
          templateId: r.templateId,
        }));

      const res = await fetch(`${API_BASE_URL}/budgeting/scoring-models?async=1`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          fiscalYearId: Number(selectedFiscalYear),
          groupId: Number(selectedScoringGroup),
          name: modelName,
          rules,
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
      setScoringActivated(activate);
      handleSuccess(activate ? 'Scoring model saved and activated' : 'Scoring model saved');
    } catch (e) {
      handleError(e);
    } finally {
      setSavingModel(false);
    }
  };

  const applyParentWeight = (groupKey: string, newParentWeight: number) => {
    const parent = parentRuleGroups.find((g) => g.key === groupKey);
    if (!parent) return;
    const childShare = parent.rules.length > 0 ? Number(newParentWeight || 0) / parent.rules.length : 0;
    setScoringRules((prev) =>
      prev.map((rule, index) =>
        parent.rules.some((r) => r.index === index)
          ? { ...rule, weightPercent: round1(childShare) }
          : rule
      )
    );
  };

  const toggleParentInclude = (groupKey: string, enabled: boolean) => {
    const parent = parentRuleGroups.find((g) => g.key === groupKey);
    if (!parent) return;
    setScoringRules((prev) =>
      prev.map((rule, index) =>
        parent.rules.some((r) => r.index === index)
          ? { ...rule, isEnabled: enabled }
          : rule
      )
    );
  };

  const toggleChildInclude = (groupKey: string, childIndex: number, enabled: boolean) => {
    const parent = parentRuleGroups.find((g) => g.key === groupKey);
    if (!parent) return;
    const parentTotalWeight = parent.rules.reduce((sum, r) => sum + Number(r.weightPercent || 0), 0);
    const updatedChildren = parent.rules.map((r) => ({
      ...r,
      isEnabled: r.index === childIndex ? enabled : r.isEnabled,
    }));
    const enabledChildren = updatedChildren.filter((r) => r.isEnabled);
    const childShare = enabledChildren.length > 0 ? parentTotalWeight / enabledChildren.length : 0;

    setScoringRules((prev) =>
      prev.map((rule, index) => {
        const child = updatedChildren.find((c) => c.index === index);
        if (!child) return rule;
        return {
          ...rule,
          isEnabled: child.isEnabled,
          weightPercent: child.isEnabled ? round1(childShare) : 0,
        };
      })
    );
  };

  const setParentType = (groupKey: string, type: 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED') => {
    const parent = parentRuleGroups.find((g) => g.key === groupKey);
    if (!parent) return;
    setScoringRules((prev) =>
      prev.map((rule, index) =>
        parent.rules.some((r) => r.index === index)
          ? { ...rule, calculationType: type }
          : rule
      )
    );
  };

  const templateCountForGroup = new Set(
    scoringRules.filter((r) => r.isEnabled && r.templateId).map((r) => Number(r.templateId))
  ).size;
  const effectiveTemplateCount = Math.max(1, templateCountForGroup);
  const normalizedActiveWeightRaw = activeWeight / effectiveTemplateCount;
  const normalizedActiveWeight = Math.min(100, round1(normalizedActiveWeightRaw));
  const targetWeightTotal = 100;

  const activeStep = expandedStep >= 1 && expandedStep <= 4 ? expandedStep : 1;

  const parseDateValue = (value: string): Date | undefined => {
    if (!value) return undefined;
    const parsed = parseISO(value);
    return isValid(parsed) ? parsed : undefined;
  };

  const formatDateValue = (date: Date | undefined): string => {
    return date && isValid(date) ? format(date, 'yyyy-MM-dd') : '';
  };

  const setupSteps = [
    {
      num: 1,
      title: 'Fiscal Year',
      subtitle: 'Create & activate period',
      isComplete: step1Complete,
      isDisabled: false,
    },
    {
      num: 2,
      title: 'Zonal Budget',
      subtitle: 'Set total zone cap',
      isComplete: step2Complete,
      isDisabled: !step1Complete,
    },
    {
      num: 3,
      title: 'Group Allocations',
      subtitle: 'Distribute across groups',
      isComplete: step3Complete,
      isDisabled: !step2Complete,
    },
    {
      num: 4,
      title: 'Scoring Model',
      subtitle: 'Configure weights & rules',
      isComplete: step4Complete,
      isDisabled: !step3Complete,
    },
  ];

  const calcTypeOptions = [
    { id: 'MAX_NORMALIZED', label: 'Max' },
    { id: 'MIN_NORMALIZED', label: 'Min' },
    { id: 'TARGET_BASED', label: 'Target' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Rail: Step Navigator & Snapshot */}
      <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-6">
        <div className="surface-panel p-4 space-y-2.5">
          <div className="flex items-center justify-between px-1 pb-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Setup Workflow
            </span>
            <span className="text-xs font-bold text-primary tabular-nums">
              {[step1Complete, step2Complete, step3Complete, step4Complete].filter(Boolean).length} / 4
            </span>
          </div>

          {setupSteps.map((step) => {
            const isSelected = activeStep === step.num;
            return (
              <button
                key={step.num}
                type="button"
                disabled={step.isDisabled}
                onClick={() => setExpandedStep(step.num)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  step.isDisabled
                    ? 'border-border/60 bg-muted/30 opacity-55 cursor-not-allowed'
                    : isSelected
                    ? 'border-primary bg-primary/10 shadow-sm'
                    : 'border-border/80 bg-background/70 hover:bg-muted/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                      step.isComplete
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : isSelected
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {step.isComplete ? <CheckCircle2 className="h-4 w-4" /> : step.num}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{step.title}</p>
                    <p className="text-xs text-muted-foreground truncate">{step.subtitle}</p>
                  </div>
                </div>
                {step.isDisabled ? (
                  <Lock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                ) : (
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 transition-transform ${
                      isSelected ? 'text-primary translate-x-0.5' : 'text-muted-foreground'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Live Budget Snapshot */}
        <div className="surface-panel p-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Budget Snapshot
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-border/70 bg-muted/25 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Fiscal Year</p>
              <p className="mt-1 text-sm font-semibold text-foreground truncate">
                {selectedFiscalYearMeta?.name || 'Not selected'}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/25 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Zonal Total</p>
              <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
                ${zonalTotal.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/25 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Allocated</p>
              <p className="mt-1 text-sm font-bold text-primary tabular-nums">
                ${totalAllocated.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/25 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Model Weight</p>
              <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
                {normalizedActiveWeight}%
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Active Step Canvas */}
      <section className="lg:col-span-8 surface-panel p-5 sm:p-7 space-y-6">
        {activeStep === 1 && (
          <div className="space-y-6">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">Step 1 of 4</span>
                <h2 className="text-lg font-bold text-foreground sm:text-xl">Fiscal Year Selection</h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Create and activate a fiscal year to begin budgeting.
                </p>
              </div>
              {selectedFiscalYearMeta ? (
                <StatusBadge variant={step1Complete ? 'active' : 'draft'}>
                  {step1Complete ? 'Active' : 'Draft'}
                </StatusBadge>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Name</Label>
                <Input
                  className="form-input"
                  value={fyName}
                  onChange={(e) => setFyName(e.target.value)}
                  placeholder="FY 2025-2026"
                />
              </div>
              <DatePicker
                label="Start Date"
                date={parseDateValue(fyStart)}
                onChange={(d) => setFyStart(formatDateValue(d))}
                placeholder="Select start date"
              />
              <DatePicker
                label="End Date"
                date={parseDateValue(fyEnd)}
                onChange={(d) => setFyEnd(formatDateValue(d))}
                placeholder="Select end date"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end border-t border-border/70 pt-5">
              <div className="sm:col-span-6 space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Existing Fiscal Years
                </Label>
                <ModernSelect
                  value={selectedFiscalYear}
                  onChange={setSelectedFiscalYear}
                  placeholder="Select existing fiscal year"
                  icon={<CalendarDays className="w-4 h-4" />}
                  options={fiscalYears.map((fy) => ({ id: String(fy.id), label: fy.name }))}
                />
              </div>
              <div className="sm:col-span-6 flex flex-wrap items-center justify-end gap-2">
                {selectedFiscalYear && !step1Complete && (
                  <Button variant="outline" onClick={activateFiscalYear} disabled={saving}>
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Activate
                  </Button>
                )}
                <ProgressButton
                  onClick={createFiscalYear}
                  loading={saving}
                  loadingLabel="Creating..."
                  disabled={saving || !fyName || !fyStart || !fyEnd}
                >
                  <CalendarDays className="h-4 w-4" />
                  Create Fiscal Year
                </ProgressButton>
                {step1Complete && (
                  <Button variant="outline" onClick={() => setExpandedStep(2)}>
                    Next
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {activeStep === 2 && (
          <div className="space-y-6">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">Step 2 of 4</span>
                <h2 className="text-lg font-bold text-foreground sm:text-xl">Zonal Budget Setup</h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Define the total budget ceiling for this zone.
                </p>
              </div>
              {step2Complete ? (
                <StatusBadge variant="active">Saved</StatusBadge>
              ) : (
                <StatusBadge variant="warning">Not Configured</StatusBadge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-4 items-end">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">
                  Total Zonal Budget
                </Label>
                <Input
                  type="number"
                  className="form-input tabular-nums"
                  value={zonalBudgetAmount}
                  onChange={(e) => setZonalBudgetAmount(e.target.value)}
                  placeholder="10000000"
                />
              </div>
              <ProgressButton
                onClick={saveZonalBudget}
                loading={saving}
                loadingLabel="Saving..."
                disabled={!step1Complete || saving || !zonalBudgetAmount}
              >
                <DollarSign className="h-4 w-4" />
                Save Budget
              </ProgressButton>
            </div>

            {step2Complete && (
              <div className="flex justify-end border-t border-border/70 pt-4">
                <Button variant="outline" onClick={() => setExpandedStep(3)}>
                  Continue to Group Allocations
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        )}

        {activeStep === 3 && (
          <div className="space-y-6">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">Step 3 of 4</span>
                <h2 className="text-lg font-bold text-foreground sm:text-xl">Allocate to Groups</h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Distribute the zonal budget across department groups.
                </p>
              </div>
              {step3Complete ? (
                <StatusBadge variant="active">{groupBudgets.length} Group</StatusBadge>
              ) : (
                <StatusBadge variant="warning">No Allocations</StatusBadge>
              )}
            </div>

            <BudgetProgress allocated={totalAllocated} total={zonalTotal} />

            {groupBudgets.length > 0 ? (
              <div className="space-y-2">
                {groupBudgets.map((gb) => (
                  <div
                    key={gb.id}
                    className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/25 px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-sm font-semibold text-foreground truncate">{gb.group_name}</span>
                      <span className="rounded-lg bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary tabular-nums">
                        ${Number(gb.allocated_amount || 0).toLocaleString()}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => removeGroupAllocation(gb.group_id)}
                      disabled={saving}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3 items-end border-t border-border/70 pt-5">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Group</Label>
                <ModernSelect
                  value={selectedGroup}
                  onChange={setSelectedGroup}
                  placeholder="Select group"
                  options={groups.map((g) => ({ id: String(g.id), label: g.group_name }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Amount</Label>
                <Input
                  type="number"
                  className="form-input tabular-nums"
                  value={groupBudgetAmount}
                  onChange={(e) => setGroupBudgetAmount(e.target.value)}
                  placeholder="Amount"
                />
              </div>
              <ProgressButton
                onClick={addGroupAllocation}
                loading={saving}
                loadingLabel="Adding..."
                disabled={saving || !selectedGroup || !groupBudgetAmount}
              >
                <Plus className="h-4 w-4" />
                Add
              </ProgressButton>
            </div>

            <div className="flex justify-end border-t border-border/70 pt-4">
              <Button variant="outline" onClick={() => setExpandedStep(4)} disabled={!groupBudgets.length}>
                Continue to Scoring Model
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {activeStep === 4 && (
          <div className="space-y-5">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-primary">Step 4 of 4</span>
                <h2 className="text-lg font-bold text-foreground sm:text-xl">Configure Scoring Model</h2>
                <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                  Define scoring rules and weights for performance evaluation.
                </p>
              </div>
              {step4Complete ? (
                <StatusBadge variant="active">Active</StatusBadge>
              ) : (
                <StatusBadge variant="danger">Weights Incomplete</StatusBadge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Model Name</Label>
                <Input
                  className="form-input"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Select Group</Label>
                <ModernSelect
                  value={selectedScoringGroup}
                  onChange={setSelectedScoringGroup}
                  placeholder="Select group"
                  icon={<Sliders className="w-4 h-4" />}
                  options={groupBudgets.map((gb) => ({ id: String(gb.group_id), label: gb.group_name }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-border/80 bg-muted/25 p-3 text-center min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Group</p>
                <p className="mt-1 text-xs sm:text-sm font-semibold text-foreground truncate">{selectedScoringGroupName}</p>
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/25 p-3 text-center min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Templates</p>
                <p className="mt-1 text-xs sm:text-sm font-bold text-foreground tabular-nums">{selectedScoringTemplates.length}</p>
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/25 p-3 text-center min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Active Fields</p>
                <p className="mt-1 text-xs sm:text-sm font-bold text-foreground tabular-nums">{selectedTemplateFieldCount}</p>
              </div>
            </div>

            <WeightTracker current={normalizedActiveWeight} target={targetWeightTotal} />

            <div className="rounded-xl border border-border/80 bg-card text-card-foreground shadow-sm overflow-hidden">
              <div className="hidden md:block">
                <table className="w-full text-sm">
                  <colgroup>
                    <col />
                    <col style={{ width: '84px' }} />
                    <col style={{ width: '108px' }} />
                    <col style={{ width: '132px' }} />
                  </colgroup>
                  <thead className="bg-muted/60">
                    <tr>
                      <th className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">Field Name</th>
                      <th className="text-center px-2 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">Include</th>
                      <th className="text-center px-2 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">Weight (%)</th>
                      <th className="text-center px-2 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">Type</th>
                    </tr>
                  </thead>
                </table>
                <div className="max-h-[340px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <colgroup>
                      <col />
                      <col style={{ width: '84px' }} />
                      <col style={{ width: '108px' }} />
                      <col style={{ width: '132px' }} />
                    </colgroup>
                    <tbody>
                      {parentRuleGroups.map((parent) => {
                        const parentWeight = parent.rules.reduce((sum, r) => sum + Number(r.weightPercent || 0), 0);
                        const parentEnabled = parent.rules.some((r) => r.isEnabled);
                        const parentType = parent.rules[0]?.calculationType || 'MAX_NORMALIZED';
                        const isExpanded = Boolean(expandedParents[parent.key]);
                        const hasChildren = parent.rules.length > 1;

                        return (
                          <Fragment key={parent.key}>
                            <tr className="border-t border-border bg-muted/20 hover:bg-muted/40 transition-colors">
                              <td className="px-3 py-2.5">
                                <div className="flex items-center gap-2">
                                  {hasChildren ? (
                                    <button
                                      type="button"
                                      className="text-muted-foreground hover:text-foreground"
                                      onClick={() => setExpandedParents((prev) => ({ ...prev, [parent.key]: !isExpanded }))}
                                    >
                                      {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                    </button>
                                  ) : (
                                    <span className="w-4" />
                                  )}
                                  <span className="font-medium">{parent.parentLabel}</span>
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-md border border-primary/20 bg-primary/10 text-primary font-semibold">
                                    {hasChildren ? 'PARENT' : 'SINGLE'}
                                  </span>
                                </div>
                              </td>
                              <td className="px-2 py-2.5 text-center">
                                <Checkbox
                                  className="h-4 w-4 border-primary/50 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                                  checked={parentEnabled}
                                  onCheckedChange={(checked) => toggleParentInclude(parent.key, Boolean(checked))}
                                />
                              </td>
                              <td className="px-2 py-2.5">
                                <Input
                                  className="h-8 text-sm px-2 text-center border-border bg-card text-card-foreground shadow-none tabular-nums"
                                  type="number"
                                  step="0.1"
                                  value={round1(parentWeight)}
                                  onChange={(e) => applyParentWeight(parent.key, round1(Number(e.target.value || 0)))}
                                />
                              </td>
                              <td className="px-2 py-2.5">
                                <ModernSelect
                                  size="sm"
                                  hideIcon
                                  value={parentType}
                                  onChange={(v) => setParentType(parent.key, v as 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED')}
                                  options={calcTypeOptions}
                                />
                              </td>
                            </tr>

                            {isExpanded && hasChildren
                              ? parent.rules.map((child, childIdx) => {
                                  const isLastChild = childIdx === parent.rules.length - 1;
                                  return (
                                    <tr key={`${parent.key}-${child.fieldName}`} className="border-t border-border hover:bg-muted/30 transition-colors">
                                      <td className="px-3 py-2 text-muted-foreground">
                                        <div className="relative w-full min-h-[20px]">
                                          <span
                                            className={`absolute left-3 border-l border-border ${
                                              isLastChild ? 'top-[-24px] h-[calc(50%+24px)]' : 'top-[-24px] h-[calc(100%+48px)]'
                                            }`}
                                          />
                                          <span
                                            className="absolute left-3 top-1/2 -translate-y-1/2 h-3 border-l border-b border-border rounded-bl-md"
                                            style={{ width: '72px' }}
                                          />
                                          <span className="block w-40 ml-[84px] text-center truncate px-2 py-0.5 rounded-md border border-border bg-card text-card-foreground">
                                            {child.childLabel || child.fieldLabel || child.fieldName}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="px-2 py-2 text-center">
                                        <Checkbox
                                          className="h-4 w-4 border-primary/50 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                                          checked={child.isEnabled}
                                          onCheckedChange={(checked) => toggleChildInclude(parent.key, child.index, Boolean(checked))}
                                        />
                                      </td>
                                      <td className="px-2 py-2">
                                        <Input
                                          className="h-8 text-sm px-2 text-center border-border bg-card text-card-foreground shadow-none tabular-nums"
                                          type="number"
                                          value={child.weightPercent}
                                          onChange={(e) => {
                                            const value = round1(Number(e.target.value || 0));
                                            setScoringRules((prev) => prev.map((r, i) => (i === child.index ? { ...r, weightPercent: value } : r)));
                                          }}
                                        />
                                      </td>
                                      <td className="px-2 py-2">
                                        <ModernSelect
                                          size="sm"
                                          hideIcon
                                          value={child.calculationType}
                                          onChange={(v) => {
                                            const nextType = v as 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED';
                                            setScoringRules((prev) => prev.map((r, i) => (i === child.index ? { ...r, calculationType: nextType } : r)));
                                          }}
                                          options={calcTypeOptions}
                                        />
                                      </td>
                                    </tr>
                                  );
                                })
                              : null}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="md:hidden max-h-[380px] overflow-y-auto bg-muted/20 p-2.5 space-y-2.5">
                {parentRuleGroups.map((parent) => {
                  const parentWeight = parent.rules.reduce((sum, r) => sum + Number(r.weightPercent || 0), 0);
                  const parentEnabled = parent.rules.some((r) => r.isEnabled);
                  const parentType = parent.rules[0]?.calculationType || 'MAX_NORMALIZED';
                  const isExpanded = Boolean(expandedParents[parent.key]);
                  const hasChildren = parent.rules.length > 1;

                  return (
                    <div key={parent.key} className="rounded-xl border border-border bg-card text-card-foreground p-3 space-y-2.5">
                      <div className="grid grid-cols-[1fr_auto] items-center gap-2 border-b border-border pb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {hasChildren ? (
                            <button
                              type="button"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={() => setExpandedParents((prev) => ({ ...prev, [parent.key]: !isExpanded }))}
                            >
                              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </button>
                          ) : null}
                          <div className="truncate font-medium">{parent.parentLabel}</div>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md border border-primary/20 bg-primary/10 text-primary font-semibold">
                            {hasChildren ? 'PARENT' : 'SINGLE'}
                          </span>
                        </div>
                        <Checkbox
                          className="h-4 w-4 border-primary/50 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                          checked={parentEnabled}
                          onCheckedChange={(checked) => toggleParentInclude(parent.key, Boolean(checked))}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          className="w-full text-center h-8 text-xs px-2 border-border bg-card text-card-foreground shadow-none tabular-nums"
                          type="number"
                          step="0.1"
                          value={round1(parentWeight)}
                          onChange={(e) => applyParentWeight(parent.key, round1(Number(e.target.value || 0)))}
                        />
                        <ModernSelect
                          size="sm"
                          hideIcon
                          value={parentType}
                          onChange={(v) => setParentType(parent.key, v as 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED')}
                          options={calcTypeOptions}
                        />
                      </div>

                      {isExpanded && hasChildren
                        ? parent.rules.map((child, childIdx) => {
                            const isLastChild = childIdx === parent.rules.length - 1;
                            return (
                              <div key={`${parent.key}-${child.fieldName}`} className="border border-border rounded-lg p-2.5 space-y-2 bg-muted/20">
                                <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                                  <div className="relative text-sm text-muted-foreground text-left min-h-[24px]">
                                    <span
                                      className={`absolute left-1 border-l border-border ${
                                        isLastChild ? 'top-[-14px] h-[calc(50%+14px)]' : 'top-[-14px] h-[calc(100%+28px)]'
                                      }`}
                                    />
                                    <span
                                      className="absolute left-1 top-1/2 -translate-y-1/2 h-3 border-l border-b border-border rounded-bl-md"
                                      style={{ width: '28px' }}
                                    />
                                    <span className="block ml-9 mr-2 truncate px-2 py-0.5 rounded-md border border-border bg-card text-card-foreground">
                                      {child.childLabel || child.fieldLabel || child.fieldName}
                                    </span>
                                  </div>
                                  <Checkbox
                                    className="h-4 w-4 border-primary/50 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                                    checked={child.isEnabled}
                                    onCheckedChange={(checked) => toggleChildInclude(parent.key, child.index, Boolean(checked))}
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <Input
                                    className="w-full text-center h-8 text-xs px-2 border-border bg-card text-card-foreground shadow-none tabular-nums"
                                    type="number"
                                    value={child.weightPercent}
                                    onChange={(e) => {
                                      const value = round1(Number(e.target.value || 0));
                                      setScoringRules((prev) => prev.map((r, i) => (i === child.index ? { ...r, weightPercent: value } : r)));
                                    }}
                                  />
                                  <ModernSelect
                                    size="sm"
                                    hideIcon
                                    value={child.calculationType}
                                    onChange={(v) => {
                                      const nextType = v as 'MAX_NORMALIZED' | 'MIN_NORMALIZED' | 'TARGET_BASED';
                                      setScoringRules((prev) => prev.map((r, i) => (i === child.index ? { ...r, calculationType: nextType } : r)));
                                    }}
                                    options={calcTypeOptions}
                                  />
                                </div>
                              </div>
                            );
                          })
                        : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/70">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={autoGenerateRules}>
                  <Wand2 className="h-4 w-4" />
                  Generate Auto Weights
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setScoringRules([]);
                    setScoringActivated(false);
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Weights
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() => saveScoringModel(false)}
                  disabled={savingModel || !scoringRules.length || !selectedScoringGroup}
                >
                  Save Draft
                </Button>
                <ProgressButton
                  onClick={() => saveScoringModel(true)}
                  loading={savingModel}
                  loadingLabel="Activating..."
                  disabled={savingModel || !scoringRules.length || !selectedScoringGroup || Math.abs(normalizedActiveWeight - targetWeightTotal) > 0.01}
                >
                  <Lock className="h-4 w-4" />
                  Activate Model
                </ProgressButton>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
