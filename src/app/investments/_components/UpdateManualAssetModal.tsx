'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import ModalDialog from '@/components/ModalDialog';
import { formatCurrency } from '@/lib/utils';
import { type Asset } from './shared';

export default function UpdateManualAssetModal({ 
    asset, 
    onClose, 
    onUpdated 
}: { 
    asset: Asset; 
    onClose: () => void; 
    onUpdated: () => void; 
}) {
    const [value, setValue] = useState((asset.currentPrice / 100).toString());
    const [saving, setSaving] = useState(false);

    async function handleUpdate() {
        setSaving(true);
        try {
            // Value is in dollars, convert to cents for API
            const valueInCents = Math.round(parseFloat(value) * 100);
            
            await fetch(`/api/investments/${asset.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPrice: valueInCents }),
            });
            
            onUpdated();
            onClose();
        } catch (err) {
            console.error('Failed to update asset:', err);
        } finally {
            setSaving(false);
        }
    }

    const previousValue = asset.currentPrice / 100;
    const newValue = parseFloat(value) || 0;
    const change = newValue - previousValue;
    const changePct = previousValue > 0 ? (change / previousValue) * 100 : 0;

    return (
        <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4 animate-fade-in" onClick={onClose}>
            <ModalDialog
                isOpen={true}
                onClose={onClose}
                aria-label={`Update ${asset.name}`}
                className="bg-background-secondary rounded-xl border border-border p-6 w-full max-w-md animate-scale-in"
            >
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-bold text-foreground">Update {asset.name}</h2>
                    <button onClick={onClose} aria-label="Close" className="p-1 hover:bg-background-tertiary rounded">
                        <X className="w-5 h-5 text-neutral" />
                    </button>
                </div>

                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-neutral mb-1">
                            Current Value ($)
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            className="input w-full text-lg"
                            data-autofocus
                        />
                    </div>

                    {change !== 0 && (
                        <div className={`p-3 rounded-lg ${change >= 0 ? 'bg-positive/10' : 'bg-danger/10'}`}>
                            <p className="text-sm text-neutral">Change from previous update:</p>
                            <p className={`text-lg font-semibold ${change >= 0 ? 'text-positive' : 'text-danger'}`}>
                                {change >= 0 ? '+' : ''}{formatCurrency(change * 100, asset.currency || 'AUD')} ({changePct >= 0 ? '+' : ''}{changePct.toFixed(1)}%)
                            </p>
                        </div>
                    )}

                    <p className="text-xs text-neutral">
                        Previous value: {formatCurrency(previousValue * 100, asset.currency || 'AUD')} (as of {new Date(asset.lastUpdated).toLocaleDateString('en-AU')})
                    </p>

                    <button
                        onClick={handleUpdate}
                        disabled={saving || !value}
                        className="btn btn-primary w-full"
                    >
                        {saving ? 'Saving...' : 'Update Value'}
                    </button>
                </div>
            </ModalDialog>
        </div>
    );
}
