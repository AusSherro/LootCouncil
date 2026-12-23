'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import ModalDialog from '@/components/ModalDialog';
import { toLocalDateString } from '@/lib/utils';
import { type Asset } from './shared';

export default function AddLotModal({ asset, onClose, onAdded }: { asset: Asset; onClose: () => void; onAdded: () => void }) {
    const [purchaseDate, setPurchaseDate] = useState(() => toLocalDateString());
    const [units, setUnits] = useState('');
    const [unitPrice, setUnitPrice] = useState('');
    const [brokerage, setBrokerage] = useState('');
    const [saving, setSaving] = useState(false);

    async function handleSubmit() {
        if (!units || !unitPrice) return;
        setSaving(true);
        try {
            await fetch('/api/investments/lots', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    assetId: asset.id,
                    purchaseDate,
                    units: parseFloat(units),
                    unitPrice: parseFloat(unitPrice) * 100,
                    brokerage: parseFloat(brokerage || '0') * 100,
                }),
            });
            onAdded();
            onClose();
        } catch (err) {
            console.error('Failed to add lot:', err);
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <ModalDialog
                isOpen={true}
                onClose={onClose}
                aria-label={`Add lot for ${asset.symbol}`}
                className="bg-background-secondary rounded-xl p-6 w-full max-w-md mx-4 animate-scale-in"
            >
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold text-foreground">
                        Add Lot — <span className="text-gold">{asset.symbol}</span>
                    </h2>
                    <button onClick={onClose} aria-label="Close" className="text-neutral hover:text-foreground transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-neutral mb-1">Purchase/Vest Date</label>
                        <input
                            type="date"
                            value={purchaseDate}
                            onChange={(e) => setPurchaseDate(e.target.value)}
                            className="input w-full"
                        />
                        <p className="text-xs text-neutral mt-1">When did you buy/vest? (affects CGT discount eligibility)</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-medium text-neutral mb-1">Units</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={units}
                                onChange={(e) => setUnits(e.target.value)}
                                placeholder="2"
                                className="input w-full"
                                data-autofocus
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-neutral mb-1">Price/Unit ($)</label>
                            <input
                                type="number"
                                step="0.01"
                                value={unitPrice}
                                onChange={(e) => setUnitPrice(e.target.value)}
                                placeholder="400.00"
                                className="input w-full"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-neutral mb-1">Brokerage ($)</label>
                        <input
                            type="number"
                            step="0.01"
                            value={brokerage}
                            onChange={(e) => setBrokerage(e.target.value)}
                            placeholder="0.00"
                            className="input w-full"
                        />
                    </div>

                    <div className="flex gap-3">
                        <button onClick={onClose} className="btn btn-ghost flex-1">
                            Cancel
                        </button>
                        <button
                            onClick={handleSubmit}
                            disabled={saving || !units || !unitPrice}
                            className="btn btn-primary flex-1"
                        >
                            {saving ? 'Adding...' : 'Add Lot'}
                        </button>
                    </div>
                </div>
            </ModalDialog>
        </div>
    );
}
