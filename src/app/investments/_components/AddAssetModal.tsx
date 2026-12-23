'use client';

import { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import ModalDialog from '@/components/ModalDialog';
import { toLocalDateString } from '@/lib/utils';
import { ASSET_CLASSES } from './shared';

export default function AddAssetModal({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
    const [symbol, setSymbol] = useState('');
    const [name, setName] = useState('');
    const [assetClass, setAssetClass] = useState('stock');
    const [isManual, setIsManual] = useState(false);
    const [currentPrice, setCurrentPrice] = useState('');
    const [saving, setSaving] = useState(false);
    const [looking, setLooking] = useState(false);
    const [lookupError, setLookupError] = useState('');
    const [step, setStep] = useState<'asset' | 'purchase'>('asset');
    const [createdAssetId, setCreatedAssetId] = useState<string | null>(null);
    const [fetchedPrice, setFetchedPrice] = useState<number | null>(null);
    const [fetchedCurrency, setFetchedCurrency] = useState<string>('AUD');

    // Purchase form
    const [purchaseDate, setPurchaseDate] = useState(() => toLocalDateString());
    const [units, setUnits] = useState('');
    const [unitPrice, setUnitPrice] = useState('');
    const [brokerage, setBrokerage] = useState('');

    async function handleLookup() {
        if (!symbol.trim()) return;
        setLooking(true);
        setLookupError('');
        try {
            const type = assetClass === 'crypto' ? 'crypto' : 'stock';
            const res = await fetch(`/api/investments/prices?symbol=${encodeURIComponent(symbol.trim())}&type=${type}&lookup=true`);
            if (!res.ok) {
                setLookupError('Symbol not found');
                return;
            }
            const data = await res.json();
            if (data.name) setName(data.name);
            if (data.currency) setFetchedCurrency(data.currency);
            if (data.price) {
                setFetchedPrice(data.price);
                setUnitPrice(data.price.toFixed(2));
            }
        } catch (err) {
            setLookupError('Lookup failed');
            console.error('Lookup error:', err);
        } finally {
            setLooking(false);
        }
    }

    async function handleCreateAsset() {
        if (!symbol.trim() || !name.trim()) return;
        setSaving(true);
        try {
            const res = await fetch('/api/investments', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    symbol: symbol.trim(),
                    name: name.trim(),
                    assetClass,
                    currency: fetchedCurrency,
                    isManual,
                    currentPrice: isManual ? Math.round(parseFloat(currentPrice || '0') * 100) : (fetchedPrice ? Math.round(fetchedPrice * 100) : 0),
                }),
            });
            const asset = await res.json();
            setCreatedAssetId(asset.id);
            
            // Refresh price for non-manual assets
            if (!isManual) {
                await fetch('/api/investments/prices', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ symbols: [symbol.trim()] }),
                });
            }
            
            setStep('purchase');
        } catch (err) {
            console.error('Failed to create asset:', err);
        } finally {
            setSaving(false);
        }
    }

    async function handleAddPurchase() {
        if (!createdAssetId || !units || !unitPrice) return;
        setSaving(true);
        try {
            await fetch('/api/investments/lots', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    assetId: createdAssetId,
                    purchaseDate,
                    units: parseFloat(units),
                    unitPrice: parseFloat(unitPrice) * 100, // Convert to cents
                    brokerage: parseFloat(brokerage || '0') * 100,
                }),
            });
            onAdded();
            onClose();
        } catch (err) {
            console.error('Failed to add purchase:', err);
        } finally {
            setSaving(false);
        }
    }

    function skipPurchase() {
        onAdded();
        onClose();
    }

    return (
        <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <ModalDialog
                isOpen={true}
                onClose={onClose}
                aria-label={step === 'asset' ? 'Add asset' : 'Add purchase'}
                className="bg-background-secondary rounded-xl p-6 w-full max-w-md mx-4 animate-scale-in"
            >
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-semibold text-foreground">
                        {step === 'asset' ? 'Add asset' : 'Add purchase'}
                    </h2>
                    <button onClick={onClose} aria-label="Close" className="text-neutral hover:text-foreground transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {step === 'asset' ? (
                    <div className="space-y-4">
                        {/* Manual checkbox first - changes the form behavior */}
                        <label className="flex items-center gap-2 p-2 bg-background-tertiary/50 rounded-lg border border-border">
                            <input
                                type="checkbox"
                                checked={isManual}
                                onChange={(e) => {
                                    setIsManual(e.target.checked);
                                    if (e.target.checked) {
                                        // Auto-fill symbol from name for manual entries
                                        if (!symbol && name) {
                                            setSymbol(name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10));
                                        }
                                        // Default to "super" asset class for manual entries
                                        if (assetClass === 'etf') {
                                            setAssetClass('super');
                                        }
                                    }
                                }}
                                className="w-4 h-4"
                            />
                            <span className="text-sm text-foreground">Manual asset (Super, property, etc.)</span>
                        </label>

                        {isManual ? (
                            /* Manual entry flow - Name first, symbol auto-generated */
                            <>
                                <div>
                                    <label className="block text-sm font-medium text-neutral mb-1">Name</label>
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={(e) => {
                                            setName(e.target.value);
                                            // Auto-generate symbol from name
                                            setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10));
                                        }}
                                        placeholder="e.g. Australian Super, Partner's Super"
                                        className="input w-full"
                                        data-autofocus
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-neutral mb-1">Current Value ($)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={currentPrice}
                                        onChange={(e) => setCurrentPrice(e.target.value)}
                                        placeholder="10000.00"
                                        className="input w-full"
                                    />
                                </div>
                            </>
                        ) : (
                            /* Stock/ETF lookup flow */
                            <>
                                <div>
                                    <label className="block text-sm font-medium text-neutral mb-1">Symbol/Ticker</label>
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={symbol}
                                            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                                            onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
                                            placeholder="MSFT, VGS.AX, BTC..."
                                            className="input flex-1"
                                        />
                                        <button
                                            onClick={handleLookup}
                                            disabled={looking || !symbol.trim()}
                                            className="btn btn-ghost"
                                        >
                                            {looking ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Lookup'}
                                        </button>
                                    </div>
                                    {lookupError && <p className="text-danger text-xs mt-1">{lookupError}</p>}
                                    {fetchedPrice && <p className="text-positive text-xs mt-1">Found: {fetchedCurrency === 'USD' ? 'US' : ''}${fetchedPrice.toFixed(2)} {fetchedCurrency}</p>}
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-neutral mb-1">Name</label>
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder="Auto-filled from lookup..."
                                        className="input w-full"
                                    />
                                </div>
                            </>
                        )}

                        <div>
                            <label className="block text-sm font-medium text-neutral mb-1">Asset Class</label>
                            <select
                                value={assetClass}
                                onChange={(e) => setAssetClass(e.target.value)}
                                className="input w-full"
                            >
                                {ASSET_CLASSES.map(c => (
                                    <option key={c.value} value={c.value}>{c.label}</option>
                                ))}
                            </select>
                        </div>

                        <button
                            onClick={handleCreateAsset}
                            disabled={saving || !symbol.trim() || !name.trim()}
                            className="btn btn-primary w-full"
                        >
                            {saving ? 'Creating...' : 'Create Asset'}
                        </button>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <p className="text-sm text-neutral">
                            Asset <span className="text-gold font-medium">{symbol}</span> created. Add your purchase details:
                        </p>

                        <div>
                            <label className="block text-sm font-medium text-neutral mb-1">Purchase Date</label>
                            <input
                                type="date"
                                value={purchaseDate}
                                onChange={(e) => setPurchaseDate(e.target.value)}
                                className="input w-full"
                            />
                            <p className="text-xs text-neutral mt-1">When did you buy this? (affects CGT discount eligibility)</p>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-sm font-medium text-neutral mb-1">Units</label>
                                <input
                                    type="number"
                                    step="0.0001"
                                    value={units}
                                    onChange={(e) => setUnits(e.target.value)}
                                    placeholder="10"
                                    className="input w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-neutral mb-1">Price/Unit ($)</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={unitPrice}
                                    onChange={(e) => setUnitPrice(e.target.value)}
                                    placeholder="100.00"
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
                                placeholder="9.50"
                                className="input w-full"
                            />
                        </div>

                        <div className="flex gap-3">
                            <button onClick={skipPurchase} className="btn btn-ghost flex-1">
                                Skip
                            </button>
                            <button
                                onClick={handleAddPurchase}
                                disabled={saving || !units || !unitPrice}
                                className="btn btn-primary flex-1"
                            >
                                {saving ? 'Adding...' : 'Add purchase'}
                            </button>
                        </div>
                    </div>
                )}
            </ModalDialog>
        </div>
    );
}
