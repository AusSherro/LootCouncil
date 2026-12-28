'use client';

import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import ChartTooltip from '@/components/ChartTooltip';
import { NET_WORTH_COLORS } from '@/lib/chartColors';
import { formatAxisDollars } from '@/lib/utils';
import { formatPercent, getAssetClassColor, getAssetClassLabel, type AllocationData, type NetWorthData } from './shared';

/** Net worth chart and a summary of the current allocation */
export default function OverviewTab({ chartData, allocations, currency, excludeSuperFromNetWorth, formatMoney }: {
    chartData: NetWorthData['history'];
    allocations: AllocationData | null;
    currency: string;
    excludeSuperFromNetWorth: boolean;
    formatMoney: (cents: number) => string;
}) {
    return (
        <div className="space-y-6">
            <div className="card">
                <h3 className="text-lg font-semibold text-foreground mb-4">Net Worth Over Time{excludeSuperFromNetWorth && ' (ex. Super)'}</h3>
                {chartData.length === 0 ? (
                    <div className="h-64 flex items-center justify-center border border-dashed border-border rounded-lg">
                        <p className="text-neutral">Add transactions or holdings to see your net worth chart</p>
                    </div>
                ) : (
                    <div className="h-64">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
                            <AreaChart data={chartData}>
                                <defs>
                                    <linearGradient id="goldGradient" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={NET_WORTH_COLORS.netWorth} stopOpacity={0.3} />
                                        <stop offset="95%" stopColor={NET_WORTH_COLORS.netWorth} stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="accountGradientInv" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={NET_WORTH_COLORS.accounts} stopOpacity={0.15} />
                                        <stop offset="95%" stopColor={NET_WORTH_COLORS.accounts} stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="assetGradientInv" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={NET_WORTH_COLORS.assets} stopOpacity={0.15} />
                                        <stop offset="95%" stopColor={NET_WORTH_COLORS.assets} stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.5} />
                                <XAxis dataKey="month" stroke="var(--neutral)" fontSize={11} tickLine={false} />
                                <YAxis
                                    stroke="var(--neutral)"
                                    fontSize={11}
                                    tickLine={false}
                                    axisLine={false}
                                    tickFormatter={(value) => formatAxisDollars(value, currency)}
                                />
                                <Tooltip
                                    content={
                                        <ChartTooltip
                                            currency={currency}
                                            formatValue={(value) => formatMoney(value * 100)}
                                        />
                                    }
                                    cursor={{ stroke: 'var(--gold)', strokeOpacity: 0.3, strokeDasharray: '4 3' }}
                                />
                                <Legend />
                                <Area
                                    type="monotone"
                                    dataKey="accountBalance"
                                    name="Accounts"
                                    stroke={NET_WORTH_COLORS.accounts}
                                    strokeWidth={1.5}
                                    fill="url(#accountGradientInv)"
                                    strokeDasharray="4 2"
                                    animationDuration={750}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="assetValue"
                                    name="Assets"
                                    stroke={NET_WORTH_COLORS.assets}
                                    strokeWidth={1.5}
                                    fill="url(#assetGradientInv)"
                                    strokeDasharray="4 2"
                                    animationDuration={750}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="netWorth"
                                    name="Net Worth"
                                    stroke={NET_WORTH_COLORS.netWorth}
                                    strokeWidth={2.5}
                                    fill="url(#goldGradient)"
                                    animationDuration={750}
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </div>

            {/* Quick Allocation Summary */}
            {allocations && allocations.allocations.length > 0 && (
                <div className="card">
                    <h3 className="text-lg font-semibold text-foreground mb-4">Asset allocation</h3>
                    <div className="flex flex-wrap items-center gap-4 mb-4">
                        {allocations.allocations.map(alloc => (
                            <div key={alloc.assetClass} className="flex items-center gap-2">
                                <div
                                    className="w-3 h-3 rounded-full"
                                    style={{ backgroundColor: getAssetClassColor(alloc.assetClass) }}
                                />
                                <span className="text-sm text-foreground">{getAssetClassLabel(alloc.assetClass)}</span>
                                <span className="text-sm text-neutral">{formatPercent(alloc.currentPct)}</span>
                            </div>
                        ))}
                    </div>
                    <div className="h-4 rounded-full overflow-hidden bg-background-tertiary flex">
                        {allocations.allocations.map(alloc => (
                            <div
                                key={alloc.assetClass}
                                style={{
                                    width: `${alloc.currentPct * 100}%`,
                                    backgroundColor: getAssetClassColor(alloc.assetClass),
                                }}
                                className="h-full transition-all"
                            />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
