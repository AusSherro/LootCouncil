'use client';

import { Plus, Wallet, ChevronDown, ChevronRight, Trash2, Edit } from 'lucide-react';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import { formatCurrency } from '@/lib/utils';
import { ASSET_CLASSES, formatPercent, type Asset, type AssetLot, type InvestmentData } from './shared';

export default function PortfolioView({
    data,
    expandedAsset,
    setExpandedAsset,
    onRefresh,
    setShowAddModal,
    hideZeroBalances,
    onUpdateManualAsset,
    onAddLot,
    formatMoney,
}: {
    data: InvestmentData | null;
    expandedAsset: string | null;
    setExpandedAsset: (id: string | null) => void;
    onRefresh: () => void;
    setShowAddModal: (v: boolean) => void;
    hideZeroBalances: boolean;
    onUpdateManualAsset: (asset: Asset) => void;
    onAddLot: (asset: Asset) => void;
    formatMoney: (cents: number) => string;
}) {
    const { confirm, Dialog: ConfirmDialogModal } = useConfirmDialog();

    async function handleDelete(assetId: string, symbol: string) {
        confirm({
            title: `Delete ${symbol}`,
            message: `Permanently remove ${symbol} from your portfolio? Lots and price history for this asset will be deleted.`,
            variant: 'danger',
            confirmText: 'Delete asset',
            onConfirm: async () => {
                try {
                    await fetch(`/api/investments/${assetId}`, { method: 'DELETE' });
                    onRefresh();
                } catch (err) {
                    console.error('Failed to delete asset:', err);
                }
            },
        });
    }

    return (
        <div className="space-y-4">
            {ASSET_CLASSES.map(assetClass => {
                let classAssets = data?.assets.filter(a => a.assetClass === assetClass.value) || [];
                
                // Hide zero balance assets if toggled on
                if (hideZeroBalances) {
                    classAssets = classAssets.filter(a => a.currentValue > 0 || a.totalUnits > 0);
                }
                
                if (classAssets.length === 0) return null;

                const classTotal = classAssets.reduce((sum, a) => sum + (a.currentValueAUD ?? a.currentValue ?? 0), 0);
                const classReturn = classAssets.reduce((sum, a) => sum + (a.totalReturnAUD ?? a.totalReturn ?? 0), 0);
                const classCost = classAssets.reduce((sum, a) => sum + (a.totalCostBasisAUD ?? a.totalCostBasis ?? 0), 0);
                const classReturnPct = classCost > 0 ? classReturn / classCost : 0;

                return (
                    <div key={assetClass.value} className="card">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-3">
                                <div
                                    className="w-3 h-3 rounded-full"
                                    style={{ backgroundColor: assetClass.color }}
                                />
                                <h3 className="text-lg font-semibold text-foreground">{assetClass.label}</h3>
                                <span className="text-sm text-neutral">({classAssets.length} assets)</span>
                            </div>
                            <div className="text-right">
                                <p className="text-lg font-bold text-foreground">{formatMoney(classTotal)}</p>
                                <p className={`text-sm ${classReturn >= 0 ? 'text-positive' : 'text-danger'}`}>
                                    {classReturn >= 0 ? '+' : ''}{formatMoney(classReturn)} ({formatPercent(classReturnPct)})
                                </p>
                            </div>
                        </div>

                        <div className="space-y-2">
                            {classAssets.map(asset => (
                                <div key={asset.id}>
                                    <div
                                        className="flex items-center justify-between p-3 bg-background-tertiary rounded-lg cursor-pointer hover:bg-background-tertiary/80 group"
                                        onClick={() => setExpandedAsset(expandedAsset === asset.id ? null : asset.id)}
                                    >
                                        <div className="flex items-center gap-3">
                                            {expandedAsset === asset.id ? (
                                                <ChevronDown className="w-4 h-4 text-neutral" />
                                            ) : (
                                                <ChevronRight className="w-4 h-4 text-neutral" />
                                            )}
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <p className="font-medium text-foreground">{asset.symbol}</p>
                                                    {asset.isManual && (
                                                        <span className="text-xs bg-neutral/20 text-neutral px-1.5 py-0.5 rounded">
                                                            Manual
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-sm text-neutral">{asset.name}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-6">
                                            {/* Hide units for manual assets */}
                                            {!asset.isManual && (
                                                <div className="text-right hidden sm:block">
                                                    <p className="text-sm text-neutral">Units</p>
                                                    <p className="font-medium text-foreground">{(asset.totalUnits ?? 0).toFixed(4)}</p>
                                                </div>
                                            )}
                                            {/* Show Value instead of Price for manual assets */}
                                            {asset.isManual ? (
                                                <div className="text-right">
                                                    <p className="text-sm text-neutral">Value ({asset.currency})</p>
                                                    <p className="font-medium text-foreground">{formatCurrency(asset.currentValue ?? 0, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="text-right hidden md:block">
                                                        <p className="text-sm text-neutral">Price ({asset.currency})</p>
                                                        <p className="font-medium text-foreground">{formatCurrency(asset.currentPrice ?? 0, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-sm text-neutral">Value ({asset.currency})</p>
                                                        <p className="font-medium text-foreground">{formatCurrency(asset.currentValue ?? 0, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                                                    </div>
                                                </>
                                            )}
                                            {/* Only show return for tradeable assets with purchase lots, not manual or Binance-synced */}
                                            {!asset.isManual && !asset.symbol.endsWith('-BINANCE') && (
                                                <div className="text-right w-24">
                                                    <p className="text-sm text-neutral">Return</p>
                                                    <p className={`font-medium ${(asset.totalReturn ?? 0) >= 0 ? 'text-positive' : 'text-danger'}`}>
                                                        {(asset.totalReturn ?? 0) >= 0 ? '+' : ''}{formatPercent(asset.totalReturnPct ?? 0)}
                                                    </p>
                                                </div>
                                            )}
                                            {/* Update Value button for manual assets */}
                                            {asset.isManual && (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onUpdateManualAsset(asset);
                                                    }}
                                                    className="p-1.5 hover:bg-gold/20 rounded text-neutral hover:text-gold transition-colors opacity-0 group-hover:opacity-100"
                                                    title="Update Value"
                                                >
                                                    <Edit className="w-4 h-4" />
                                                </button>
                                            )}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleDelete(asset.id, asset.symbol);
                                                }}
                                                className="p-1.5 hover:bg-danger/20 rounded text-neutral hover:text-danger transition-colors opacity-0 group-hover:opacity-100"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Expanded Lot Details */}
                                    {expandedAsset === asset.id && !asset.isManual && (
                                        <div className="ml-8 mt-2 space-y-1">
                                            {asset.lots.length > 0 && (
                                                <>
                                                    <div className="text-xs text-neutral font-medium py-1 grid grid-cols-7 gap-2">
                                                        <span>Date</span>
                                                        <span className="text-right">Units</span>
                                                        <span className="text-right">Cost/Unit</span>
                                                        <span className="text-right">Total Cost</span>
                                                        <span className="text-right">Current</span>
                                                        <span className="text-right">Gain</span>
                                                        <span className="text-right">CGT</span>
                                                    </div>
                                                    {asset.lots.map((lot: AssetLot) => (
                                                        <div
                                                            key={lot.id}
                                                            className="text-sm grid grid-cols-7 gap-2 py-2 border-t border-border/50"
                                                        >
                                                            <span className="text-foreground">
                                                                {new Date(lot.purchaseDate).toLocaleDateString('en-AU')}
                                                            </span>
                                                            <span className="text-right text-foreground">
                                                                {(lot.remainingUnits ?? 0).toFixed(4)}
                                                            </span>
                                                            <span className="text-right text-foreground">
                                                                {formatCurrency(lot.unitPrice, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                                            </span>
                                                            <span className="text-right text-foreground">
                                                                {formatCurrency(lot.totalCost, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                                            </span>
                                                            <span className="text-right text-foreground">
                                                                {formatCurrency(lot.currentValue, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                                                            </span>
                                                            <span className={`text-right ${lot.unrealizedGain >= 0 ? 'text-positive' : 'text-danger'}`}>
                                                                {lot.unrealizedGain >= 0 ? '+' : '-'}{formatCurrency(lot.unrealizedGain, asset.currency, { minimumFractionDigits: 0, maximumFractionDigits: 0, useAbsolute: true })}
                                                            </span>
                                                            <span className="text-right">
                                                                {lot.isEligibleForDiscount ? (
                                                                    <span className="text-positive text-xs">50% discount</span>
                                                                ) : (
                                                                    <span className="text-neutral text-xs">{lot.holdingDays}d</span>
                                                                )}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </>
                                            )}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onAddLot(asset);
                                                }}
                                                className="flex items-center gap-1 text-xs text-gold hover:text-gold/80 mt-2 py-1 transition-colors"
                                            >
                                                <Plus className="w-3 h-3" />
                                                Add Purchase Lot
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                );
            })}

            {(!data?.assets || data.assets.length === 0) && (
                <div className="card text-center py-12">
                    <Wallet className="w-12 h-12 text-neutral mx-auto mb-4" />
                    <h3 className="text-lg font-semibold text-foreground mb-2">No investments yet</h3>
                    <p className="text-neutral mb-4">Add your first asset to start tracking your portfolio</p>
                    <button onClick={() => setShowAddModal(true)} className="btn btn-primary">
                        <Plus className="w-4 h-4" />
                        Add asset
                    </button>
                </div>
            )}
            <ConfirmDialogModal />
        </div>
    );
}
