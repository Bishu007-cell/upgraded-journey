import { useEffect, useMemo, useState } from 'react';
import { Play, Lock, Loader2, BarChart3, Unlock, XCircle, CalendarDays, Layers, DollarSign, Award, Building2 } from 'lucide-react';
import { API_BASE_URL } from '@/services/api';
import { useAuth } from '@/contexts/AuthContext';
import { useApiErrorHandler } from '@/hooks/useApiErrorHandler';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import ModernSelect from '@/components/ModernSelect';
import { StatusBadge } from '@/components/StatusBadge';
import { ProgressButton, HoldToConfirmButton } from '@/components/motion';

interface FiscalYear {
  id: number;
  name: string;
}
interface GroupBudget {
  id: number;
  group_id: number;
  group_name: string;
  allocated_amount: number;
  status: string;
}
interface AllocationRow {
  id: number;
  woreda_id?: number;
  woreda_name: string;
  calculated_amount: number;
  approved_amount: number | null;
  score?: number;
  status: string;
}

export default function RunReview() {
  const { token, user } = useAuth();
  const { handleError, handleSuccess } = useApiErrorHandler();

  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [groupBudgets, setGroupBudgets] = useState<GroupBudget[]>([]);
  const [allocations, setAllocations] = useState<AllocationRow[]>([]);

  const [selectedFiscalYear, setSelectedFiscalYear] = useState('');
  const [selectedGroupBudget, setSelectedGroupBudget] = useState('');

  const [running, setRunning] = useState(false);
  const [locking, setLocking] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }),
    [token]
  );

  const selectedBudget = useMemo(
    () => groupBudgets.find((gb) => String(gb.id) === selectedGroupBudget) || null,
    [groupBudgets, selectedGroupBudget]
  );
  const totalBudget = Number(selectedBudget?.allocated_amount || 0);

  const visibleAllocations = useMemo(() => {
    if (user?.role !== 'woreda_admin') return allocations;
    if (!user?.woreda_id) return allocations;
    return allocations.filter((a) => Number(a.woreda_id) === Number(user.woreda_id));
  }, [allocations, user?.role, user?.woreda_id]);

  const sortedByScore = useMemo(
    () => [...visibleAllocations].sort((a, b) => Number(b.score || 0) - Number(a.score || 0)),
    [visibleAllocations]
  );

  const avgScore = useMemo(() => {
    if (!visibleAllocations.length) return 0;
    const sum = visibleAllocations.reduce((s, a) => s + Number(a.score || 0), 0);
    return sum / visibleAllocations.length;
  }, [visibleAllocations]);

  const canOperateReview = ['admin', 'superadmin'].includes(user?.role || '');

  const fetchFiscalYears = async () => {
    const res = await fetch(`${API_BASE_URL}/budgeting/fiscal-years`, { headers: authHeaders });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch fiscal years');
    setFiscalYears(data.data || []);
  };

  const fetchGroupBudgets = async () => {
    if (!selectedFiscalYear) return setGroupBudgets([]);
    const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets?fiscalYearId=${selectedFiscalYear}`, {
      headers: authHeaders,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch group budgets');
    setGroupBudgets(data.data || []);
  };

  const fetchAllocations = async () => {
    if (!selectedGroupBudget) return setAllocations([]);
    const res = await fetch(`${API_BASE_URL}/budgeting/allocations?groupBudgetId=${selectedGroupBudget}`, {
      headers: authHeaders,
    });
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to fetch allocations');
    setAllocations(data.data || []);
  };

  useEffect(() => {
    if (!token) return;
    fetchFiscalYears().catch((e) => handleError(e));
  }, [token]);

  useEffect(() => {
    fetchGroupBudgets().catch((e) => handleError(e));
  }, [selectedFiscalYear]);

  useEffect(() => {
    fetchAllocations().catch((e) => handleError(e));
  }, [selectedGroupBudget]);

  const runCalculation = async () => {
    try {
      setRunning(true);
      const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets/${selectedGroupBudget}/calculate`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to calculate allocation');
      handleSuccess('Calculation completed');
      await fetchAllocations();
    } catch (e) {
      handleError(e);
    } finally {
      setRunning(false);
    }
  };

  const approveAndLock = async () => {
    if (!selectedGroupBudget) return;
    try {
      setLocking(true);
      for (const row of visibleAllocations) {
        const approveRes = await fetch(`${API_BASE_URL}/budgeting/allocations/${row.id}/approve`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ approvedAmount: Number(row.approved_amount ?? row.calculated_amount) }),
        });
        const approveData = await approveRes.json();
        if (!approveRes.ok || !approveData.success) {
          throw new Error(approveData?.error?.message || 'Failed to approve allocation row');
        }
      }
      const lockRes = await fetch(`${API_BASE_URL}/budgeting/group-budgets/${selectedGroupBudget}/lock`, {
        method: 'POST',
        headers: authHeaders,
      });
      const lockData = await lockRes.json();
      if (!lockRes.ok || !lockData.success) throw new Error(lockData?.error?.message || 'Failed to lock allocation');
      handleSuccess('Allocation approved and locked');
      await fetchGroupBudgets();
      await fetchAllocations();
    } catch (e) {
      handleError(e);
    } finally {
      setLocking(false);
    }
  };

  const unlockBudget = async () => {
    if (!selectedGroupBudget) return;
    try {
      setUnlocking(true);
      const res = await fetch(`${API_BASE_URL}/budgeting/group-budgets/${selectedGroupBudget}/unlock`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data?.error?.message || 'Failed to unlock allocation');
      handleSuccess('Allocation unlocked');
      await fetchGroupBudgets();
      await fetchAllocations();
    } catch (e) {
      handleError(e);
    } finally {
      setUnlocking(false);
    }
  };

  const rejectAllocations = async () => {
    if (!selectedGroupBudget) return;
    try {
      setRejecting(true);
      for (const row of visibleAllocations) {
        const rejectRes = await fetch(`${API_BASE_URL}/budgeting/allocations/${row.id}/reject`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ reason: 'Rejected for recalculation' }),
        });
        const rejectData = await rejectRes.json();
        if (!rejectRes.ok || !rejectData.success) {
          throw new Error(rejectData?.error?.message || 'Failed to reject allocation row');
        }
      }
      handleSuccess('Allocations set to pending for recalculation');
      await fetchAllocations();
    } catch (e) {
      handleError(e);
    } finally {
      setRejecting(false);
    }
  };

  const isLocked = String(selectedBudget?.status || '').toUpperCase() === 'LOCKED';
  const getAllocationStatusView = (row: AllocationRow): { label: 'Approved' | 'Pending' | 'Rejected'; className: string } => {
    const s = String(row.status || '').toUpperCase();
    if (s === 'REJECTED') return { label: 'Rejected', className: 'text-red-700' };
    if (s === 'APPROVED' || s === 'LOCKED' || row.approved_amount != null) return { label: 'Approved', className: 'text-emerald-700' };
    return { label: 'Pending', className: 'text-amber-700' };
  };

  return (
    <div className="w-full space-y-5">
      {/* Control Bar */}
      <div className="surface-panel p-5 grid grid-cols-1 md:grid-cols-12 items-end gap-4">
        <div className="md:col-span-4 space-y-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wider">Fiscal Year</Label>
          <ModernSelect
            value={selectedFiscalYear}
            onChange={(v) => {
              setSelectedFiscalYear(v);
              setSelectedGroupBudget('');
            }}
            placeholder="Select fiscal year"
            icon={<CalendarDays className="w-4 h-4" />}
            options={fiscalYears.map((fy) => ({ id: String(fy.id), label: fy.name }))}
          />
        </div>

        <div className="md:col-span-4 space-y-1.5">
          <Label className="text-xs text-muted-foreground uppercase tracking-wider">Group</Label>
          <ModernSelect
            value={selectedGroupBudget}
            onChange={setSelectedGroupBudget}
            placeholder="Select group"
            icon={<Layers className="w-4 h-4" />}
            options={groupBudgets.map((gb) => ({ id: String(gb.id), label: gb.group_name }))}
          />
        </div>

        <div className="md:col-span-4 flex flex-wrap items-center justify-start md:justify-end gap-2">
          {isLocked ? <StatusBadge variant="locked">Locked</StatusBadge> : null}
          {canOperateReview && isLocked ? (
            <Button variant="outline" onClick={unlockBudget} disabled={unlocking}>
              {unlocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
              {unlocking ? 'Unlocking...' : 'Unlock'}
            </Button>
          ) : null}
          {canOperateReview ? (
            <ProgressButton
              onClick={runCalculation}
              loading={running}
              loadingLabel="Calculating..."
              disabled={!selectedGroupBudget || running || isLocked}
            >
              <Play className="h-4 w-4" />
              Run Calculation
            </ProgressButton>
          ) : null}
        </div>
      </div>

      {/* 3-Stat KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total Budget</p>
            <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">${totalBudget.toLocaleString()}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <DollarSign className="h-5 w-5" />
          </div>
        </div>
        <div className="surface-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Average Score</p>
            <p className="mt-1 text-2xl font-bold text-primary tabular-nums">{(avgScore * 100).toFixed(1)}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Award className="h-5 w-5" />
          </div>
        </div>
        <div className="surface-panel p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Entities</p>
            <p className="mt-1 text-2xl font-bold text-foreground tabular-nums">{visibleAllocations.length}</p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Building2 className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Scores & Allocation Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-panel overflow-hidden flex flex-col">
          <div className="flex items-center justify-between p-4 border-b border-border/70 bg-muted/25">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <h3 className="font-semibold text-sm text-foreground">Performance Scores</h3>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">{sortedByScore.length} ranked</span>
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 border-b border-border/70">
                  <th className="text-left p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Entity</th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Score</th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Rank</th>
                </tr>
              </thead>
              <tbody>
                {sortedByScore.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="p-8 text-center text-xs text-muted-foreground">
                      Select a fiscal year and group, then run calculation to view scores.
                    </td>
                  </tr>
                ) : (
                  sortedByScore.map((row, i) => {
                    const pct = Math.min(100, Math.max(0, Number(row.score || 0) * 100));
                    return (
                      <tr key={row.id} className="border-t border-border/70 hover:bg-muted/25 transition-colors">
                        <td className="p-3 font-medium text-foreground">{row.woreda_name}</td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-20 h-1.5 rounded-full bg-muted overflow-hidden">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="font-mono-num tabular-nums font-semibold">{pct.toFixed(1)}</span>
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary tabular-nums">
                            #{i + 1}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-border/70">
            {sortedByScore.map((row, i) => (
              <div key={row.id} className="p-3.5">
                <div className="font-semibold text-sm text-foreground">{row.woreda_name}</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                  <span>Score</span>
                  <span className="text-right font-mono-num tabular-nums text-foreground font-semibold">{(Number(row.score || 0) * 100).toFixed(1)}</span>
                  <span>Rank</span>
                  <span className="text-right font-mono-num tabular-nums text-primary font-bold">#{i + 1}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="surface-panel overflow-hidden flex flex-col">
          <div className="flex items-center justify-between p-4 border-b border-border/70 bg-muted/25">
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-primary" />
              <h3 className="font-semibold text-sm text-foreground">Budget Allocation Preview</h3>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">${totalBudget.toLocaleString()}</span>
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 border-b border-border/70">
                  <th className="text-left p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Entity</th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Allocation</th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Share</th>
                  <th className="text-right p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-xs text-muted-foreground">
                      No allocations calculated yet.
                    </td>
                  </tr>
                ) : (
                  visibleAllocations.map((row) => {
                    const amount = Number(row.approved_amount ?? row.calculated_amount ?? 0);
                    const share = totalBudget > 0 ? (amount / totalBudget) * 100 : 0;
                    const statusView = getAllocationStatusView(row);
                    return (
                      <tr key={row.id} className="border-t border-border/70 hover:bg-muted/25 transition-colors">
                        <td className="p-3 font-medium text-foreground">{row.woreda_name}</td>
                        <td className="p-3 text-right font-mono-num tabular-nums font-semibold">${amount.toLocaleString()}</td>
                        <td className="p-3 text-right text-muted-foreground tabular-nums">{share.toFixed(1)}%</td>
                        <td className="p-3 text-right">
                          <span className={`font-semibold text-xs ${statusView.className}`}>
                            {statusView.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-border/70">
            {visibleAllocations.map((row) => {
              const amount = Number(row.approved_amount ?? row.calculated_amount ?? 0);
              const share = totalBudget > 0 ? (amount / totalBudget) * 100 : 0;
              const statusView = getAllocationStatusView(row);
              return (
                <div key={row.id} className="p-3.5">
                  <div className="font-semibold text-sm text-foreground">{row.woreda_name}</div>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                    <span>Allocation</span>
                    <span className="text-right font-mono-num tabular-nums text-foreground font-semibold">${amount.toLocaleString()}</span>
                    <span>Share</span>
                    <span className="text-right font-mono-num tabular-nums">{share.toFixed(1)}%</span>
                    <span>Status</span>
                    <span className={`text-right font-medium ${statusView.className}`}>{statusView.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {canOperateReview ? (
        <div className="surface-panel p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Review calculated allocations above before approving and locking the budget.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <HoldToConfirmButton
              variant="reject"
              onConfirm={rejectAllocations}
              disabled={!selectedGroupBudget || !visibleAllocations.length || rejecting || isLocked}
              holdDurationMs={700}
              holdLabel="Keep holding..."
            >
              <XCircle className="h-4 w-4" />
              {rejecting ? 'Rejecting...' : 'Reject Allocations'}
            </HoldToConfirmButton>
            <ProgressButton
              onClick={approveAndLock}
              loading={locking}
              loadingLabel="Locking..."
              disabled={!selectedGroupBudget || !visibleAllocations.length || locking || isLocked}
              variant="approve"
            >
              <Lock className="h-4 w-4" />
              {isLocked ? 'Allocation Locked' : 'Approve & Lock Allocation'}
            </ProgressButton>
          </div>
        </div>
      ) : null}
    </div>
  );
}
