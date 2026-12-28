'use client';

import React, { useState, useMemo } from 'react';
import { Target, AlertCircle } from 'lucide-react';
import { formatPercent, getAssetClassColor, getAssetClassLabel, type AllocationData } from './shared';

export default function AllocationView({
    allocations,
    onUpdate,
    showSettings,
    setShowSettings,
    formatMoney,
}: {
    allocations: AllocationData;
    onUpdate: () => void;
    showSettings: boolean;
    setShowSettings: (v: boolean) => void;
    formatMoney: (cents: number) => string;
}) {
    // Unsaved edits; `null` shows the saved targets.
    const [draftTargets, setTargets] = useState<Record<string, number> | null>(null);
    const [saving, setSaving] = useState(false);

    // Discard edits when fresh allocations arrive (adjusting state during
    // render rather than in an effect).
    const [prevAllocations, setPrevAllocations] = useState(allocations);
    if (allocations !== prevAllocations) {
        setPrevAllocations(allocations);
        setTargets(null);
    }
    const savedTargets = useMemo(() => {
        const initial: Record<string, number> = {};
        allocations.allocations.forEach(a => {
            initial[a.assetClass] = a.targetPct * 100;
        });
        return initial;
    }, [allocations]);
    const targets = draftTargets ?? savedTargets;

    async function saveTargets() {
        setSaving(true);
        try {
            await fetch('/api/investments/allocations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targets: Object.entries(targets).map(([assetClass, pct]) => ({
                        assetClass,
                        targetPct: pct / 100,
                    })),
                }),
            });
            setShowSettings(false);
            onUpdate();
        } catch (err) {
            console.error('Failed to save targets:', err);
        } finally {
            setSaving(false);
        }
    }

    const totalTarget = Object.values(targets).reduce((sum, v) => sum + v, 0);

    return (
        <div className="space-y-6">
            {/* Pie Chart Visualization */}
            <div className="card">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-foreground">Asset allocation</h3>
                    <button
                        onClick={() => setShowSettings(!showSettings)}
                        className="btn btn-ghost text-sm"
                    >
                        <Target className="w-4 h-4" />
                        {showSettings ? 'Cancel' : 'Set Targets'}
                    </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Visual Pie */}
                    <div className="relative h-64 flex items-center justify-center">
                        <div className="relative w-48 h-48">
                            {/* SVG Pie Chart */}
                            <svg viewBox="0 0 100 100" className="transform -rotate-90">
                                {allocations.allocations.reduce((acc, alloc) => {
                                    const offset = acc.offset;
                                    const percentage = alloc.currentPct * 100;
                                    const color = getAssetClassColor(alloc.assetClass);
                                    
                                    acc.elements.push(
                                        <circle
                                            key={alloc.assetClass}
                                            cx="50"
                                            cy="50"
                                            r="40"
                                            fill="transparent"
                                            stroke={color}
                                            strokeWidth="20"
                                            strokeDasharray={`${percentage * 2.51} 251`}
                                            strokeDashoffset={-offset * 2.51}
                                        />
                                    );
                                    
                                    return { offset: offset + percentage, elements: acc.elements };
                                }, { offset: 0, elements: [] as React.ReactNode[] }).elements}
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                                <div className="text-center">
                                    <p className="text-2xl font-bold text-foreground">
                                        {formatMoney(allocations.totalValue)}
                                    </p>
                                    <p className="text-xs text-neutral">Total</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Allocation Table */}
                    <div className="space-y-2">
                        {allocations.allocations.map(alloc => (
                            <div key={alloc.assetClass} className="flex items-center gap-3">
                                <div
                                    className="w-3 h-3 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: getAssetClassColor(alloc.assetClass) }}
                                />
                                <span className="flex-1 text-foreground">{getAssetClassLabel(alloc.assetClass)}</span>
                                
                                {showSettings ? (
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            value={targets[alloc.assetClass] || 0}
                                            onChange={(e) => setTargets({
                                                ...targets,
                                                [alloc.assetClass]: parseFloat(e.target.value) || 0,
                                            })}
                                            className="input w-20 text-right text-sm"
                                        />
                                        <span className="text-neutral">%</span>
                                    </div>
                                ) : (
                                    <>
                                        <span className="text-foreground font-medium w-24 text-right">
                                            {formatPercent(alloc.currentPct)}
                                        </span>
                                        {alloc.targetPct > 0 && (
                                            <span className={`w-20 text-right text-sm ${
                                                alloc.deltaPct < -0.01 ? 'text-danger' :
                                                alloc.deltaPct > 0.01 ? 'text-positive' :
                                                'text-neutral'
                                            }`}>
                                                {alloc.deltaPct > 0 ? '+' : ''}{formatPercent(alloc.deltaPct)}
                                            </span>
                                        )}
                                        <span className="text-neutral w-24 text-right">
                                            Target: {formatPercent(alloc.targetPct)}
                                        </span>
                                    </>
                                )}
                            </div>
                        ))}

                        {showSettings && (
                            <div className="pt-4 border-t border-border mt-4 space-y-4">
                                {/* Preset Allocation Buttons */}
                                <div>
                                    <p className="text-sm text-neutral mb-2">Common allocation strategies:</p>
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            onClick={() => setTargets({ etf: 70, stock: 20, crypto: 10 })}
                                            className="btn btn-ghost btn-sm text-xs"
                                        >
                                            Growth (70/20/10)
                                        </button>
                                        <button
                                            onClick={() => setTargets({ etf: 60, stock: 25, crypto: 10, cash: 5 })}
                                            className="btn btn-ghost btn-sm text-xs"
                                        >
                                            Balanced (60/25/10/5)
                                        </button>
                                        <button
                                            onClick={() => setTargets({ etf: 80, stock: 15, crypto: 5 })}
                                            className="btn btn-ghost btn-sm text-xs"
                                        >
                                            Conservative (80/15/5)
                                        </button>
                                        <button
                                            onClick={() => setTargets({ etf: 50, stock: 30, crypto: 20 })}
                                            className="btn btn-ghost btn-sm text-xs"
                                        >
                                            High Risk (50/30/20)
                                        </button>
                                    </div>
                                    <p className="text-xs text-neutral mt-2">ETFs / Stocks / Crypto / Cash</p>
                                </div>

                                <div className="flex items-center justify-between">
                                    <span className="text-foreground font-medium">Total</span>
                                    <span className={`font-bold ${
                                        Math.abs(totalTarget - 100) < 0.1 ? 'text-positive' : 'text-danger'
                                    }`}>
                                        {totalTarget.toFixed(1)}%
                                    </span>
                                </div>
                                {Math.abs(totalTarget - 100) > 0.1 && (
                                    <p className="text-danger text-sm">
                                        <AlertCircle className="w-4 h-4 inline mr-1" />
                                        Targets should sum to 100%
                                    </p>
                                )}
                                <button
                                    onClick={saveTargets}
                                    disabled={saving || Math.abs(totalTarget - 100) > 0.1}
                                    className="btn btn-primary w-full"
                                >
                                    {saving ? 'Saving...' : 'Save Targets'}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
