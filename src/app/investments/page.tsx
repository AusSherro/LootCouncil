'use client';

import { useState, useCallback } from 'react';
import { TrendingUp, RefreshCw, Plus, DollarSign, PieChart, Target, Wallet, X, AlertCircle } from 'lucide-react';
import GoldCoinSpinner from '@/components/GoldCoinSpinner';
import { useSettings } from '@/components/SettingsProvider';
import { useToast } from '@/components/Toast';
import { useApi } from '@/lib/useApi';
import OverviewTab from './_components/OverviewTab';
import PortfolioView from './_components/PortfolioView';
import AllocationView from './_components/AllocationView';
import CapitalGainsView from './_components/CapitalGainsView';
import AddAssetModal from './_components/AddAssetModal';
import AddLotModal from './_components/AddLotModal';
import UpdateManualAssetModal from './_components/UpdateManualAssetModal';
import { formatCurrencyShort, formatPercent, getAssetClassLabel, type Asset, type InvestmentData, type AllocationData, type NetWorthData } from './_components/shared';

export default function InvestmentsPage() {
    const { settings } = useSettings();
    const { showToast } = useToast();
    const currency = settings?.currency || 'AUD';
    const fmt = useCallback((cents: number) => formatCurrencyShort(cents, currency), [currency]);
    const [refreshing, setRefreshing] = useState(false);
    const [showAddModal, setShowAddModal] = useState(false);
    const [editingManualAsset, setEditingManualAsset] = useState<Asset | null>(null);
    const [addingLotAsset, setAddingLotAsset] = useState<Asset | null>(null);
    const [showAllocationSettings, setShowAllocationSettings] = useState(false);
    const [expandedAsset, setExpandedAsset] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<'overview' | 'portfolio' | 'allocation' | 'cgt'>('overview');
    const [syncingBinance, setSyncingBinance] = useState(false);
    const [hideZeroBalances, setHideZeroBalances] = useState(true);
    const [excludeSuperFromNetWorth, setExcludeSuperFromNetWorth] = useState(false);

    const onLoadError = useCallback((err: Error) => {
        console.error('Failed to fetch investments:', err);
        showToast('Could not load investment data', 'error');
    }, [showToast]);
    const investQuery = useApi<InvestmentData>('/api/investments', { onError: onLoadError });
    const allocQuery = useApi<AllocationData>('/api/investments/allocations', { onError: onLoadError });
    // Keep showing the previous chart while the super toggle refetches
    const netWorthQuery = useApi<NetWorthData>(
        `/api/networth?months=12${excludeSuperFromNetWorth ? '&excludeAssetClass=super' : ''}`,
        { onError: onLoadError, keepPreviousData: true }
    );
    const data = investQuery.data ?? null;
    const allocations = allocQuery.data ?? null;
    const netWorthData = netWorthQuery.data ?? null;
    const loading = investQuery.isLoading || allocQuery.isLoading || (netWorthQuery.isLoading && !netWorthQuery.data);
    const { mutate: mutateInvest } = investQuery;
    const { mutate: mutateAlloc } = allocQuery;
    const { mutate: mutateNetWorth } = netWorthQuery;
    const fetchData = useCallback(async () => {
        await Promise.all([mutateInvest(), mutateAlloc(), mutateNetWorth()]);
    }, [mutateInvest, mutateAlloc, mutateNetWorth]);

    // Check if Binance is connected
    const { data: integrationsData } = useApi<{ integrations?: Array<{ provider: string; enabled: boolean }> }>('/api/integrations');
    const binanceConnected = !!integrationsData?.integrations?.some(i => i.provider === 'binance' && i.enabled);
    const [dismissedSuperReminder, setDismissedSuperReminder] = useState(false);

    // PERF-2b: Capture `now` once at mount so render-time derivations stay pure.
    // Stable per session; "30+ days old" doesn't need millisecond precision.
    const [nowMs] = useState(() => Date.now());

    async function refreshPrices() {
        setRefreshing(true);
        try {
            await fetch('/api/investments/prices', { method: 'POST' });
            await fetchData();
        } catch (err) {
            console.error('Failed to refresh prices:', err);
        } finally {
            setRefreshing(false);
        }
    }

    async function handleSyncBinance() {
        setSyncingBinance(true);
        try {
            const res = await fetch('/api/binance', { method: 'POST' });
            if (res.ok) {
                await fetchData();
            }
        } catch (err) {
            console.error('Failed to sync Binance:', err);
        } finally {
            setSyncingBinance(false);
        }
    }

    if (loading) {
        return (
            <div className="p-6 flex items-center justify-center min-h-screen">
                <GoldCoinSpinner size="lg" />
            </div>
        );
    }

    const summary = data?.summary || { totalValue: 0, totalCostBasis: 0, totalReturn: 0, totalReturnPct: 0, totalDividends: 0 };
    const chartData = netWorthData?.history || [];
    const currentNetWorth = netWorthData?.currentNetWorth || 0;

    // Calculate Super value separately (from investment data, which always includes everything)
    const superValue = data?.assets
        .filter(a => a.assetClass === 'super')
        .reduce((sum, a) => sum + (a.currentValueAUD ?? a.currentValue ?? 0), 0) || 0;
    
    // When super is excluded via API, assetValue already excludes it — no double subtraction
    const investmentsExSuper = excludeSuperFromNetWorth
        ? (netWorthData?.assetValue || 0)
        : (netWorthData?.assetValue || 0) - superValue;

    // Calculate tradeable return (exclude manual assets and Binance-synced crypto)
    const tradeableAssets = data?.assets.filter(a => !a.isManual && !a.symbol.endsWith('-BINANCE')) || [];
    const tradeableReturn = tradeableAssets.reduce((sum, a) => sum + (a.totalReturnAUD ?? a.totalReturn ?? 0), 0);
    const tradeableCost = tradeableAssets.reduce((sum, a) => sum + (a.totalCostBasisAUD ?? a.totalCostBasis ?? 0), 0);
    const tradeableReturnPct = tradeableCost > 0 ? tradeableReturn / tradeableCost : 0;
    const isPositive = tradeableReturn >= 0;

    // Check for super assets that need updating (30+ days old)
    const superAssetsNeedingUpdate = data?.assets.filter(a => {
        if (a.assetClass !== 'super') return false;
        if (!a.lastUpdated) return true;
        const lastUpdated = new Date(a.lastUpdated);
        const daysSinceUpdate = Math.floor((nowMs - lastUpdated.getTime()) / (1000 * 60 * 60 * 24));
        return daysSinceUpdate >= 30;
    }) || [];

    return (
        <div className="p-6 lg:p-8 animate-fade-in">
            {/* Header */}
            <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex items-center gap-4">
                    <div>
                        <h1 className="ledger-title text-3xl lg:text-[2.75rem]">Investments</h1>
                        <p className="mt-2 text-neutral">Holdings, returns and net worth over time</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {binanceConnected && (
                        <button
                            onClick={handleSyncBinance}
                            disabled={syncingBinance}
                            className="btn btn-ghost"
                        >
                            <Wallet className={`w-4 h-4 ${syncingBinance ? 'animate-pulse' : ''}`} />
                            {syncingBinance ? 'Syncing...' : 'Binance'}
                        </button>
                    )}
                    <button
                        onClick={() => setHideZeroBalances(!hideZeroBalances)}
                        className={`btn btn-ghost ${hideZeroBalances ? 'text-gold' : ''}`}
                        title={hideZeroBalances ? 'Showing non-zero balances only' : 'Showing all balances'}
                    >
                        {hideZeroBalances ? 'Show All' : 'Hide $0'}
                    </button>
                    <button
                        onClick={() => setExcludeSuperFromNetWorth(!excludeSuperFromNetWorth)}
                        className={`btn btn-ghost ${excludeSuperFromNetWorth ? 'text-gold' : ''}`}
                        title={excludeSuperFromNetWorth ? 'Super excluded from net worth' : 'Super included in net worth'}
                    >
                        {excludeSuperFromNetWorth ? 'Include Super' : 'Exclude Super'}
                    </button>
                    <button
                        onClick={refreshPrices}
                        disabled={refreshing}
                        className="btn btn-ghost"
                    >
                        <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                        {refreshing ? 'Updating...' : 'Refresh'}
                    </button>
                    <button
                        onClick={() => setShowAddModal(true)}
                        className="btn btn-primary"
                    >
                        <Plus className="w-4 h-4" />
                        Add asset
                    </button>
                </div>
            </div>

            {/* Super Update Reminder */}
            {superAssetsNeedingUpdate.length > 0 && !dismissedSuperReminder && (
                <div className="mb-4 p-4 rounded-lg bg-warning/10 border border-warning/30 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <AlertCircle className="w-5 h-5 text-warning" />
                        <div>
                            <p className="font-medium text-foreground">Time to update your Super balance!</p>
                            <p className="text-sm text-neutral">
                                {superAssetsNeedingUpdate.map(a => a.name).join(', ')} {superAssetsNeedingUpdate.length === 1 ? 'hasn\'t' : 'haven\'t'} been updated in over 30 days
                            </p>
                        </div>
                    </div>
                    <button 
                        onClick={() => setDismissedSuperReminder(true)}
                        className="btn btn-ghost btn-sm"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Summary strip: the parts, then net worth ruled off as the total */}
            <dl className="mb-8 grid grid-cols-2 lg:grid-cols-[repeat(3,auto)_1fr] items-end gap-x-12 gap-y-4 border-y border-border py-4 text-sm">
                <div>
                    <dt className="text-neutral">Investments</dt>
                    <dd className="font-semibold tabular-nums text-foreground">{fmt(netWorthData?.assetValue || 0)}</dd>
                    <dd className="text-xs text-neutral">cost {fmt(summary.totalCostBasis)}</dd>
                </div>
                <div>
                    <dt className="text-neutral">Market return</dt>
                    <dd className={`font-semibold tabular-nums ${isPositive ? 'text-success' : 'text-danger'}`}>
                        {isPositive ? '+' : ''}{fmt(tradeableReturn)}
                        <span className="ml-1.5 font-normal">({isPositive ? '+' : ''}{formatPercent(tradeableReturnPct)})</span>
                    </dd>
                    {/* Narrower than the Investments figure beside it, so say what's in it */}
                    <dd className="text-xs text-neutral">
                        {tradeableAssets.length === 1
                            ? `${tradeableAssets[0].symbol} only`
                            : `${tradeableAssets.length} market-priced holdings`}; excludes super, manual and Binance
                    </dd>
                </div>
                <div>
                    <dt className="text-neutral">Dividends a year</dt>
                    <dd className="font-semibold tabular-nums text-foreground">{fmt(summary.totalDividends)}</dd>
                    <dd className="text-xs text-neutral">{fmt(summary.totalDividends / 12)} a month</dd>
                </div>
                <div className="col-span-2 lg:col-span-1 lg:text-right">
                    <dt className="text-neutral">Net worth{excludeSuperFromNetWorth && ', excluding super'}</dt>
                    <dd className="ledger-title text-4xl tabular-nums">
                        <span className="ledger-total">{fmt(currentNetWorth)}</span>
                    </dd>
                    {netWorthData && (
                        <dd className="mt-2.5 text-xs text-neutral">
                            Cash {fmt(netWorthData.accountBalance)} + investments {fmt(investmentsExSuper)}
                            {superValue > 0 && !excludeSuperFromNetWorth && <> + super {fmt(superValue)}</>}
                            {superValue > 0 && excludeSuperFromNetWorth && <> (super {fmt(superValue)} left out)</>}
                        </dd>
                    )}
                </div>
            </dl>

            {/* Invest Next Recommendation */}
            {allocations?.investNext && (
                <div className="card mb-6">
                    <div className="flex items-center gap-3">
                        <Target className="w-6 h-6 text-neutral" />
                        <div>
                            <p className="text-sm text-neutral">Next Investment Recommendation</p>
                            <p className="text-lg font-semibold text-foreground">
                                Invest <span className="tabular-nums">{fmt(allocations.investNextAmount)}</span> in{' '}
                                {getAssetClassLabel(allocations.investNext)} to reach target allocation
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* Tabs */}
            <div className="ledger-tabs mb-6" role="tablist">
                {[
                    { id: 'overview', label: 'Overview', icon: TrendingUp },
                    { id: 'portfolio', label: 'Holdings', icon: Wallet },
                    { id: 'allocation', label: 'Allocation', icon: PieChart },
                    { id: 'cgt', label: 'Capital gains', icon: DollarSign },
                ].map(tab => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id as typeof activeTab)}
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        className="ledger-tab"
                    >
                        <tab.icon className="w-4 h-4" />
                        {tab.label}
                    </button>
                ))}
            </div>

            {/* Overview Tab - Net Worth Chart */}
            {activeTab === 'overview' && (
                <OverviewTab
                    chartData={chartData}
                    allocations={allocations}
                    currency={currency}
                    excludeSuperFromNetWorth={excludeSuperFromNetWorth}
                    formatMoney={fmt}
                />
            )}

            {/* Portfolio Tab */}
            {activeTab === 'portfolio' && (
                <PortfolioView
                    data={data}
                    expandedAsset={expandedAsset}
                    setExpandedAsset={setExpandedAsset}
                    onRefresh={fetchData}
                    setShowAddModal={setShowAddModal}
                    hideZeroBalances={hideZeroBalances}
                    onUpdateManualAsset={setEditingManualAsset}
                    onAddLot={setAddingLotAsset}
                    formatMoney={fmt}
                />
            )}

            {/* Allocation Tab */}
            {activeTab === 'allocation' && allocations && (
                <AllocationView
                    allocations={allocations}
                    onUpdate={fetchData}
                    showSettings={showAllocationSettings}
                    setShowSettings={setShowAllocationSettings}
                    formatMoney={fmt}
                />
            )}

            {/* CGT Tab */}
            {activeTab === 'cgt' && <CapitalGainsView assets={data?.assets || []} formatMoney={fmt} />}

            {/* Add Asset Modal */}
            {showAddModal && (
                <AddAssetModal
                    onClose={() => setShowAddModal(false)}
                    onAdded={fetchData}
                />
            )}

            {/* Add Lot Modal */}
            {addingLotAsset && (
                <AddLotModal
                    asset={addingLotAsset}
                    onClose={() => setAddingLotAsset(null)}
                    onAdded={fetchData}
                />
            )}

            {/* Update Manual Asset Modal */}
            {editingManualAsset && (
                <UpdateManualAssetModal
                    asset={editingManualAsset}
                    onClose={() => setEditingManualAsset(null)}
                    onUpdated={fetchData}
                />
            )}
        </div>
    );
}
