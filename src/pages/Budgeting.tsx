import { useEffect, useState } from 'react';
import { Settings, BarChart3, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import BudgetSetup from '@/components/BudgetSetup';
import RunReview from '@/components/RunReview';
import { useAuth } from '@/contexts/AuthContext';
import { TapPillGlide, type TapPillItem } from '@/components/motion';

const Budgeting = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const role = user?.role || '';
  const canSetup = ['admin', 'superadmin'].includes(role);
  const canReview = ['admin', 'superadmin', 'zone_admin', 'woreda_admin'].includes(role);
  const [tab, setTab] = useState<'setup' | 'review'>('setup');

  useEffect(() => {
    if (!canSetup && canReview && tab === 'setup') setTab('review');
  }, [canSetup, canReview, tab]);

  const tabItems: TapPillItem<'setup' | 'review'>[] = [
    ...(canSetup
      ? [{ value: 'setup' as const, label: t('pages.budgeting.setup'), icon: <Settings className="h-4 w-4" /> }]
      : []),
    ...(canReview
      ? [{ value: 'review' as const, label: t('pages.budgeting.runReview'), icon: <BarChart3 className="h-4 w-4" /> }]
      : []),
  ];

  return (
    <div className="w-full min-h-[calc(100svh-6.5rem)] flex flex-col gap-5 overflow-x-hidden">
      <div className="surface-panel px-5 py-4 sm:px-6 sm:py-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
            <Wallet className="h-3.5 w-3.5" />
            Budgeting Studio
          </span>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {t('nav.budgeting')}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {tab === 'setup'
              ? 'Configure fiscal years, zonal caps, group allocations, and scoring weights.'
              : 'Run allocation calculations, review entity scores, and approve final budgets.'}
          </p>
        </div>

        {tabItems.length > 0 ? (
          <div className="flex items-center justify-start lg:justify-end">
            <TapPillGlide items={tabItems} value={tab} onChange={setTab} />
          </div>
        ) : null}
      </div>

      <div className="flex-1">
        {tab === 'setup' && canSetup ? <BudgetSetup /> : null}
        {tab === 'review' && canReview ? <RunReview /> : null}
      </div>
    </div>
  );
};

export default Budgeting;
