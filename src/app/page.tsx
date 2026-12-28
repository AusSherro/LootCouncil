'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useSettings } from '@/components/SettingsProvider';
import { AlertCircle, RefreshCw } from 'lucide-react';
import ScheduledTransactions from '@/components/ScheduledTransactions';
import { SkeletonDashboard } from '@/components/Skeleton';
import { formatCurrency } from '@/lib/utils';
import { useApi } from '@/lib/useApi';
import AnimatedNumber from '@/components/AnimatedNumber';
import { PageHeader, SectionHeading, LedgerLine } from '@/components/ledger';
import { useProfile } from '@/components/ProfileProvider';
import AttentionPanel from '@/components/AttentionPanel';
import type { SpendingPace } from '@/components/SpendingPaceChart';

// Loaded on demand so the dashboard does not wait for recharts.
const SpendingPaceChart = dynamic(() => import('@/components/SpendingPaceChart'), {
    loading: () => <div className="h-64 mt-3 rounded-lg skeleton-shimmer" />,
    ssr: false,
});

interface DashboardData {
    netWorth: number;
    netWorthChange: number;
    netWorthChangeAmount: number;
    readyToAssign: number;
    accountsTotal: number;
    assetsTotal: number;
    transactionsThisMonth: number;
    ageOfMoney: number;
    recentTransactions: Array<{
        id: string;
        payee: string;
        amount: number;
        date: string;
    }>;
}

interface NetWorthResponse {
    accountBalance?: number;
    assetValue?: number;
    currentNetWorth?: number;
    history?: Array<{ month: string; netWorth: number; accountBalance: number; assetValue: number }>;
}

interface BudgetResponse {
    totals?: {
        readyToAssign?: number;
    };
}

interface TransactionsResponse {
    total?: number;
    transactions?: DashboardData['recentTransactions'];
}

interface AgeOfMoneyResponse {
    ageOfMoney?: number;
}

function formatDashboardCurrency(cents: number, currencyCode: string): string {
    return formatCurrency(cents, currencyCode, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    });
}

function logDashboardError(err: unknown) {
    console.error('Failed to fetch dashboard:', err);
}

function getGreeting(): string {
    const hour = new Date().getHours();
    if (hour < 6) return 'Burning the midnight oil';
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    if (hour < 21) return 'Good evening';
    return 'Winding down';
}

export default function HomePage() {
    const router = useRouter();
    const { settings } = useSettings();
    const currency = settings?.currency || 'AUD';
    const [greeting] = useState(getGreeting);
    const [today] = useState(() => new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }));
    const { activeProfile } = useProfile();

    const networthQuery = useApi<NetWorthResponse>('/api/networth?months=2', { onError: logDashboardError });
    const budgetQuery = useApi<BudgetResponse>('/api/budget', { onError: logDashboardError });
    const transactionsQuery = useApi<TransactionsResponse>('/api/transactions?limit=5', { onError: logDashboardError });
    // Count only this month's transactions (the query above has no date filter, so its total is all-time).
    // Month boundaries use UTC midnight to match how the budget API buckets months.
    const [monthStart] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01T00:00:00.000Z`;
    });
    const monthCountQuery = useApi<TransactionsResponse>(`/api/transactions?limit=1&startDate=${encodeURIComponent(monthStart)}`, { onError: logDashboardError });
    const aomQuery = useApi<AgeOfMoneyResponse>('/api/age-of-money', { onError: logDashboardError });
    const { data: pace, error: paceError } = useApi<SpendingPace>('/api/reports/advanced?type=spending-pace', { onError: logDashboardError });
    const queries = [networthQuery, budgetQuery, transactionsQuery, monthCountQuery, aomQuery];

    const loading = queries.some(q => q.isLoading);
    // Individual sources fall back to zeros; only fail if every source failed.
    const error = queries.every(q => q.error) ? 'All dashboard data sources failed to load' : null;
    const data = useMemo<DashboardData | null>(() => {
        const networth = networthQuery.data ?? { accountBalance: 0, assetValue: 0, currentNetWorth: 0 };
        const budget = budgetQuery.data ?? { totals: { readyToAssign: 0 } };
        const transactions = transactionsQuery.data ?? { total: 0, transactions: [] };
        const aom = aomQuery.data ?? { ageOfMoney: 0 };

        const accountsTotal = networth.accountBalance || 0;
        const assetsTotal = networth.assetValue || 0;
        const currentNetWorth = networth.currentNetWorth || 0;

        // Net-worth delta vs end of last month.
        // history[].netWorth is in dollars; currentNetWorth is in cents.
        const history = networth.history || [];
        const priorEntry = history.length >= 2 ? history[history.length - 2] : null;
        const priorNetWorthCents = priorEntry ? Math.round(priorEntry.netWorth * 100) : 0;
        const netWorthChangeAmount = priorEntry ? currentNetWorth - priorNetWorthCents : 0;
        const netWorthChange = priorEntry && priorNetWorthCents !== 0
            ? Math.round((netWorthChangeAmount / Math.abs(priorNetWorthCents)) * 1000) / 10
            : 0;

        return {
            netWorth: currentNetWorth,
            netWorthChange,
            netWorthChangeAmount,
            readyToAssign: budget.totals?.readyToAssign || 0,
            accountsTotal,
            assetsTotal,
            transactionsThisMonth: monthCountQuery.data?.total || 0,
            ageOfMoney: aom.ageOfMoney || 0,
            recentTransactions: (transactions.transactions || []).slice(0, 5),
        };
    }, [networthQuery.data, budgetQuery.data, transactionsQuery.data, monthCountQuery.data, aomQuery.data]);

    // Retry handler
    function handleRetry() {
        for (const q of queries) void q.mutate();
    }

    if (loading) {
        return <SkeletonDashboard />;
    }

    if (error) {
        return (
            <div className="min-h-screen p-4 lg:p-8 flex items-center justify-center">
                <div className="card max-w-md w-full text-center p-8 animate-scale-in">
                    <div className="w-16 h-16 rounded-full bg-danger/20 flex items-center justify-center mx-auto mb-4">
                        <AlertCircle className="w-8 h-8 text-danger" />
                    </div>
                    <h2 className="text-xl font-semibold text-foreground mb-2">Dashboard Unavailable</h2>
                    <p className="text-neutral text-sm mb-6">{error}</p>
                    <button
                        onClick={handleRetry}
                        className="btn btn-primary inline-flex items-center gap-2"
                    >
                        <RefreshCw className="w-4 h-4" />
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    const money = (cents: number) => formatDashboardCurrency(Math.round(cents), currency);
    const changeUp = (data?.netWorthChangeAmount || 0) >= 0;
    const aom = data?.ageOfMoney || 0;
    const aomNote = aom >= 90 ? 'three months ahead'
        : aom >= 60 ? 'two months ahead'
        : aom >= 30 ? 'a month ahead'
        : aom >= 14 ? 'getting there'
        : 'keep budgeting';

    return (
        <div className="min-h-screen p-4 lg:p-8 animate-fade-in">
            <PageHeader
                title={<><span className="sr-only">Overview for </span>{today}</>}
                subtitle={`${greeting}${activeProfile?.name ? `, ${activeProfile.name}` : ''}.`}
            />

            <div className="ledger-panels animate-stagger grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-x-12 gap-y-10">
                {/* Balance sheet: what you have, ruled off to a net worth total */}
                <section aria-labelledby="balance-heading">
                    <SectionHeading id="balance-heading" title="Balance sheet" />
                    <LedgerLine label="Cash and accounts" figure={<AnimatedNumber value={data?.accountsTotal || 0} formatFn={money} />} />
                    <LedgerLine
                        label={<Link href="/investments" className="hover:text-gold hover:underline underline-offset-4">Investments</Link>}
                        figure={<AnimatedNumber value={data?.assetsTotal || 0} formatFn={money} />}
                    />
                    <div className="flex items-end justify-between gap-4 pt-4">
                        <div>
                            <p className="font-semibold text-foreground">Net worth</p>
                            {data && data.netWorthChangeAmount !== 0 && (
                                <p className={`text-sm ${changeUp ? 'text-success' : 'text-danger'}`}>
                                    {changeUp ? '+' : '−'}{money(Math.abs(data.netWorthChangeAmount))}
                                    {' '}({Math.abs(data.netWorthChange).toFixed(1)}%) since last month
                                </p>
                            )}
                        </div>
                        <p className="ledger-title text-4xl lg:text-5xl tabular-nums">
                            <span className="ledger-total">
                                <AnimatedNumber value={data?.netWorth || 0} formatFn={money} />
                            </span>
                        </p>
                    </div>
                </section>

                {/* This month at a glance */}
                <section aria-labelledby="month-heading">
                    <SectionHeading
                        id="month-heading"
                        title="This month"
                        action={<Link href="/budget" className="text-gold hover:underline underline-offset-4">Open budget</Link>}
                    />
                    <LedgerLine
                        label="Ready to assign"
                        figure={<AnimatedNumber value={data?.readyToAssign || 0} formatFn={money} />}
                        figureClassName={`font-semibold ${(data?.readyToAssign || 0) > 0 ? 'text-success' : (data?.readyToAssign || 0) < 0 ? 'text-danger' : 'text-foreground'}`}
                    />
                    <LedgerLine
                        label={<>Age of money <span className="text-neutral">({aomNote})</span></>}
                        figure={`${aom} days`}
                    />
                    <LedgerLine
                        label={<Link href="/transactions" className="hover:text-gold hover:underline underline-offset-4">Transactions recorded</Link>}
                        figure={data?.transactionsThisMonth || 0}
                    />
                </section>

                {/* Spending so far against last month */}
                <section aria-labelledby="pace-heading">
                    <SectionHeading
                        id="pace-heading"
                        title="Spending this month"
                        action={<Link href="/reports" className="text-gold hover:underline underline-offset-4">Open reports</Link>}
                    />
                    {pace
                        ? <SpendingPaceChart pace={pace} currency={currency} />
                        : paceError
                            ? <p className="py-4 text-sm text-neutral">Couldn&apos;t load spending just now.</p>
                            : <div className="h-64 mt-3 rounded-lg skeleton-shimmer" />}
                </section>

                <AttentionPanel currency={currency} />

                {/* Recent entries, as ledger rows */}
                <section aria-labelledby="recent-heading">
                    <SectionHeading
                        id="recent-heading"
                        title="Recent entries"
                        action={<Link href="/transactions" className="text-gold hover:underline underline-offset-4">All transactions</Link>}
                    />
                    {data?.recentTransactions && data.recentTransactions.length > 0 ? (
                        <table className="w-full text-sm">
                            <caption className="sr-only">Five most recent transactions</caption>
                            <tbody>
                                {data.recentTransactions.map((t) => (
                                    <tr key={t.id} className="border-b border-border">
                                        <td className="py-2.5 pr-4 w-20 text-neutral tabular-nums whitespace-nowrap">
                                            {new Date(t.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}
                                        </td>
                                        <td className="py-2.5 pr-4 text-foreground truncate max-w-0 w-full">{t.payee || '—'}</td>
                                        <td className={`py-2.5 text-right tabular-nums whitespace-nowrap ${t.amount >= 0 ? 'text-success' : 'text-foreground'}`}>
                                            {t.amount >= 0 ? '+' : '−'}{formatCurrency(t.amount, currency, { useAbsolute: true, minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <div className="py-8">
                            <p className="text-foreground font-medium mb-1">No entries yet</p>
                            <p className="text-neutral text-sm mb-3">Import from YNAB or add a transaction to start the ledger.</p>
                            <Link href="/settings" className="btn btn-primary btn-sm">Import from YNAB</Link>
                        </div>
                    )}
                </section>

                {/* Bills due */}
                <section aria-labelledby="bills-heading">
                    <SectionHeading id="bills-heading" title="Bills due" />
                    <div className="pt-3">
                        <ScheduledTransactions
                            compact={true}
                            limit={3}
                            onViewAll={() => router.push('/transactions?tab=scheduled')}
                        />
                    </div>
                </section>
            </div>
        </div>
    );
}
