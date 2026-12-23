'use client';

import CGTReformCalculator from './CGTReformCalculator';
import { type Asset } from './shared';

export default function CapitalGainsView({ assets, formatMoney }: { assets: Asset[]; formatMoney: (cents: number) => string }) {
    const allLots = assets.flatMap(a => 
        a.lots.map(lot => ({
            ...lot,
            symbol: a.symbol,
            name: a.name,
            assetClass: a.assetClass,
            currentPrice: a.currentPrice,
        }))
    );

    // Sort by holding days (closest to 12 months first for tax planning)
    const sortedLots = [...allLots].sort((a, b) => {
        // Prioritize lots close to 1-year mark
        const aToDiscount = 365 - a.holdingDays;
        const bToDiscount = 365 - b.holdingDays;
        if (aToDiscount > 0 && aToDiscount < 30) return -1;
        if (bToDiscount > 0 && bToDiscount < 30) return 1;
        return b.holdingDays - a.holdingDays;
    });

    const totalUnrealizedGain = allLots.reduce((sum, l) => sum + l.unrealizedGain, 0);
    const eligibleGains = allLots
        .filter(l => l.isEligibleForDiscount && l.unrealizedGain > 0)
        .reduce((sum, l) => sum + l.unrealizedGain, 0);
    const taxableAtHalf = eligibleGains / 2; // 50% CGT discount

    return (
        <div className="space-y-6">
            {/* CGT Summary */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="card">
                    <p className="text-sm text-neutral mb-1">Total Unrealized Gains</p>
                    <p className={`text-2xl font-bold ${totalUnrealizedGain >= 0 ? 'text-positive' : 'text-danger'}`}>
                        {totalUnrealizedGain >= 0 ? '+' : ''}{formatMoney(totalUnrealizedGain)}
                    </p>
                </div>
                <div className="card">
                    <p className="text-sm text-neutral mb-1">Eligible for 50% Discount</p>
                    <p className="text-2xl font-bold text-positive">{formatMoney(eligibleGains)}</p>
                    <p className="text-xs text-neutral">Held &gt; 12 months</p>
                </div>
                <div className="card">
                    <p className="text-sm text-neutral mb-1">Taxable (After Discount)</p>
                    <p className="text-2xl font-bold text-warning">{formatMoney(totalUnrealizedGain - taxableAtHalf)}</p>
                </div>
            </div>

            {/* Lots Table */}
            <div className="card">
                <h3 className="text-lg font-semibold text-foreground mb-4">All holdings</h3>
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b border-border">
                                <th className="text-left py-2 px-3 text-neutral font-medium">Asset</th>
                                <th className="text-left py-2 px-3 text-neutral font-medium">Purchase Date</th>
                                <th className="text-right py-2 px-3 text-neutral font-medium">Days Held</th>
                                <th className="text-right py-2 px-3 text-neutral font-medium">Units</th>
                                <th className="text-right py-2 px-3 text-neutral font-medium">Cost</th>
                                <th className="text-right py-2 px-3 text-neutral font-medium">Value</th>
                                <th className="text-right py-2 px-3 text-neutral font-medium">Gain</th>
                                <th className="text-right py-2 px-3 text-neutral font-medium">CGT Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedLots.map(lot => (
                                <tr key={lot.id} className="border-b border-border hover:bg-background-tertiary">
                                    <td className="py-2 px-3">
                                        <span className="font-medium text-foreground">{lot.symbol}</span>
                                    </td>
                                    <td className="py-2 px-3 text-foreground">
                                        {new Date(lot.purchaseDate).toLocaleDateString('en-AU')}
                                    </td>
                                    <td className="py-2 px-3 text-right text-foreground">{lot.holdingDays}</td>
                                    <td className="py-2 px-3 text-right text-foreground">{lot.remainingUnits.toFixed(4)}</td>
                                    <td className="py-2 px-3 text-right text-foreground">{formatMoney(lot.totalCost)}</td>
                                    <td className="py-2 px-3 text-right text-foreground">{formatMoney(lot.currentValue)}</td>
                                    <td className={`py-2 px-3 text-right font-medium ${lot.unrealizedGain >= 0 ? 'text-positive' : 'text-danger'}`}>
                                        {lot.unrealizedGain >= 0 ? '+' : ''}{formatMoney(lot.unrealizedGain)}
                                    </td>
                                    <td className="py-2 px-3 text-right">
                                        {lot.isEligibleForDiscount ? (
                                            <span className="text-positive text-sm bg-positive/10 px-2 py-0.5 rounded">
                                                50% discount
                                            </span>
                                        ) : lot.holdingDays >= 335 ? (
                                            <span className="text-warning text-sm bg-warning/10 px-2 py-0.5 rounded">
                                                {365 - lot.holdingDays}d to discount
                                            </span>
                                        ) : (
                                            <span className="text-neutral text-sm">{lot.holdingDays}d</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {sortedLots.length === 0 && (
                    <div className="text-center py-8 text-neutral">
                        No purchase lots recorded. Add purchases to track capital gains.
                    </div>
                )}
            </div>

            {/* 2026-27 Budget CGT reform calculator */}
            <CGTReformCalculator assets={assets} formatMoney={formatMoney} />
        </div>
    );
}
