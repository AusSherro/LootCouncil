'use client';

import { CheckSquare, Square, X, Lock, AlertCircle, Check } from 'lucide-react';
import { useState } from 'react';
import { formatCurrency } from '@/lib/utils';
import { useApi } from '@/lib/useApi';
import ModalDialog from './ModalDialog';

interface Transaction {
    id: string;
    date: string;
    payee: string | null;
    memo: string | null;
    amount: number;
    cleared: boolean;
    isReconciled?: boolean;
}

interface ReconcileStatus {
    clearedBalance: number;
    reconciledBalance: number;
    unclearedCount: number;
    lastReconciled: string | null;
    accountBalance: number;
}

interface ReconcileResponse {
    calculatedClearedBalance?: number;
    calculatedReconciledBalance?: number;
    unreconciledCleared?: unknown[];
    account?: {
        clearedBalance?: number;
        lastReconciled?: string | null;
        balance?: number;
    };
}

interface Props {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    accountId: string;
    accountName: string;
}

function formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-AU', { day: '2-digit', month: 'short' });
}

export default function ReconciliationModeModal({ isOpen, onClose, onSuccess, accountId, accountName }: Props) {
    const { data: statusData, mutate: refreshStatus } = useApi<ReconcileResponse>(
        isOpen ? `/api/reconcile?accountId=${encodeURIComponent(accountId)}` : null
    );
    const { data: transactionsData, isLoading: loading, mutate: refreshTransactions } = useApi<{ transactions?: Transaction[] }>(
        isOpen ? `/api/transactions?accountId=${encodeURIComponent(accountId)}&limit=500` : null
    );

    const status: ReconcileStatus | null = statusData
        ? {
            clearedBalance: statusData.calculatedClearedBalance ?? statusData.account?.clearedBalance ?? 0,
            reconciledBalance: statusData.calculatedReconciledBalance ?? 0,
            unclearedCount: statusData.unreconciledCleared?.length ?? 0,
            lastReconciled: statusData.account?.lastReconciled ?? null,
            accountBalance: statusData.account?.balance ?? 0,
        }
        : null;
    // Only show cleared but not yet reconciled transactions
    const transactions = (transactionsData?.transactions ?? []).filter(t => t.cleared && !t.isReconciled);

    // `null` means "everything loaded" — all transactions are selected by default.
    const [selection, setSelectedIds] = useState<Set<string> | null>(null);
    const selectedIds = selection ?? new Set(transactions.map(t => t.id));
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [statementBalance, setStatementBalance] = useState('');
    const [step, setStep] = useState<'select' | 'confirm'>('select');

    // Reset the wizard each time the modal opens (adjusting state during
    // render rather than in an effect).
    const resetKey = `${isOpen}|${accountId}`;
    const [prevResetKey, setPrevResetKey] = useState(resetKey);
    if (resetKey !== prevResetKey) {
        setPrevResetKey(resetKey);
        if (isOpen) {
            setSelectedIds(null);
            setStatementBalance('');
            setStep('select');
        }
    }

    function toggleTransaction(id: string) {
        const newSet = new Set(selectedIds);
        if (newSet.has(id)) {
            newSet.delete(id);
        } else {
            newSet.add(id);
        }
        setSelectedIds(newSet);
    }

    function selectAll() {
        setSelectedIds(new Set(transactions.map(t => t.id)));
    }

    function deselectAll() {
        setSelectedIds(new Set());
    }

    const selectedTotal = transactions
        .filter(t => selectedIds.has(t.id))
        .reduce((sum, t) => sum + t.amount, 0);

    const expectedBalance = (status?.reconciledBalance || 0) + selectedTotal;
    const parsedStatementBalance = Number.parseFloat(statementBalance);
    const hasValidStatementBalance = statementBalance.trim() !== '' && Number.isFinite(parsedStatementBalance);
    const statementDifference = hasValidStatementBalance
        ? Math.round(parsedStatementBalance * 100) - (status?.clearedBalance || 0)
        : 0;

    async function handleMark() {
        setSubmitting(true);
        setError(null);

        try {
            // If there are selected transactions, mark them as reconciled
            if (selectedIds.size > 0) {
                const res = await fetch('/api/reconcile', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        accountId,
                        action: 'reconcile',
                        transactionIds: Array.from(selectedIds),
                    }),
                });

                if (!res.ok) {
                    throw new Error('Failed to mark transactions as reconciled');
                }

                await Promise.all([refreshStatus(), refreshTransactions()]);
                // Select all remaining transactions again
                setSelectedIds(null);
            }

            setStep('confirm');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An error occurred');
        } finally {
            setSubmitting(false);
        }
    }

    async function handleFinalize() {
        setSubmitting(true);
        setError(null);

        try {
            const res = await fetch('/api/reconcile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    accountId,
                    action: 'complete',
                    statementBalance: Math.round(parsedStatementBalance * 100),
                }),
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to finalize reconciliation');
            }

            onSuccess();
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An error occurred');
        } finally {
            setSubmitting(false);
        }
    }

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4">
            <ModalDialog
                isOpen={isOpen}
                onClose={onClose}
                aria-label={`Reconcile ${accountName}`}
                className="bg-background-secondary rounded-xl w-full max-w-4xl shadow-2xl animate-scale-in max-h-[90vh] flex flex-col"
            >
                <div className="flex items-center justify-between p-6 border-b border-border">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-success/20 flex items-center justify-center">
                            <Lock className="w-6 h-6 text-success" />
                        </div>
                        <div>
                            <h2 className="text-lg font-semibold text-foreground">Reconcile {accountName}</h2>
                            <p className="text-sm text-neutral">
                                {status?.lastReconciled 
                                    ? `Last reconciled: ${new Date(status.lastReconciled).toLocaleDateString('en-AU')}`
                                    : 'Never reconciled'}
                            </p>
                        </div>
                    </div>
                    <button onClick={onClose} className="text-neutral hover:text-foreground transition-colors" aria-label="Close">
                        <X className="w-6 h-6" />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto flex-1">
                    {error && (
                        <div className="flex items-center gap-2 p-3 mb-4 bg-negative/20 border border-negative/30 rounded-lg text-negative">
                            <AlertCircle className="w-5 h-5" />
                            <span className="text-sm">{error}</span>
                        </div>
                    )}

                    {step === 'select' && (
                        <>
                            {/* Summary */}
                            <div className="grid grid-cols-3 gap-4 mb-6">
                                <div className="p-4 bg-background-tertiary rounded-lg">
                                    <p className="text-sm text-neutral">Reconciled Balance</p>
                                    <p className="text-lg font-bold text-foreground">{formatCurrency(status?.reconciledBalance || 0)}</p>
                                </div>
                                <div className="p-4 bg-background-tertiary rounded-lg">
                                    <p className="text-sm text-neutral">Selected ({selectedIds.size})</p>
                                    <p className={`text-lg font-bold ${selectedTotal >= 0 ? 'text-positive' : 'text-negative'}`}>
                                        {selectedTotal >= 0 ? '+' : ''}{formatCurrency(selectedTotal)}
                                    </p>
                                </div>
                                <div className="p-4 bg-background-tertiary rounded-lg">
                                    <p className="text-sm text-neutral">After Selection</p>
                                    <p className={`text-lg font-bold ${expectedBalance >= 0 ? 'text-foreground' : 'text-negative'}`}>
                                        {formatCurrency(expectedBalance)}
                                    </p>
                                </div>
                            </div>

                            {/* Controls */}
                            <div className="flex items-center justify-between mb-4">
                                <p className="text-neutral">
                                    {transactions.length} cleared transactions to reconcile
                                </p>
                                <div className="flex gap-2">
                                    <button onClick={selectAll} className="btn btn-ghost text-sm">Select all</button>
                                    <button onClick={deselectAll} className="btn btn-ghost text-sm">Deselect all</button>
                                </div>
                            </div>

                            {/* Transaction List */}
                            {loading ? (
                                <div className="text-center py-8 text-neutral">Loading transactions...</div>
                            ) : transactions.length === 0 ? (
                                <div className="text-center py-8">
                                    <Check className="w-10 h-10 text-success mx-auto mb-2" />
                                    <p className="text-neutral">All cleared transactions are reconciled</p>
                                    <p className="text-sm text-neutral/70 mb-4">No new transactions to reconcile</p>
                                    <p className="text-sm text-neutral/70">You can still finalize to update the reconciled date and verify your statement balance.</p>
                                </div>
                            ) : (
                                <div className="space-y-1 max-h-[40vh] overflow-y-auto">
                                    {transactions.map((tx) => (
                                        <button
                                            type="button"
                                            key={tx.id}
                                            onClick={() => toggleTransaction(tx.id)}
                                            className={`flex w-full items-center gap-3 p-3 rounded-lg cursor-pointer text-left transition-colors ${
                                                selectedIds.has(tx.id)
                                                    ? 'bg-success/10 border border-success/30'
                                                    : 'bg-background border border-border hover:bg-background-tertiary'
                                            }`}
                                        >
                                            {selectedIds.has(tx.id) ? (
                                                <CheckSquare className="w-5 h-5 text-success flex-shrink-0" />
                                            ) : (
                                                <Square className="w-5 h-5 text-neutral flex-shrink-0" />
                                            )}
                                            <span className="text-sm text-neutral w-20 flex-shrink-0">{formatDate(tx.date)}</span>
                                            <span className="font-medium text-foreground flex-1 truncate">{tx.payee || '\u2014'}</span>
                                            <span className={`font-medium ${tx.amount >= 0 ? 'text-positive' : 'text-foreground'}`}>
                                                {tx.amount >= 0 ? '+' : ''}{formatCurrency(tx.amount)}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}

                    {step === 'confirm' && (
                        <div className="text-center py-8">
                            <Check className="w-16 h-16 text-success mx-auto mb-4" />
                            <h3 className="text-xl font-bold text-foreground mb-2">
                                {selectedIds.size > 0 ? 'Transactions marked' : 'Ready to finalize'}
                            </h3>
                            <p className="text-neutral mb-6">
                                {selectedIds.size > 0
                                    ? `${selectedIds.size} transactions marked as reconciled.`
                                    : 'No new transactions to reconcile. Enter your statement balance to verify.'}
                            </p>

                            <div className="max-w-sm mx-auto">
                                <div className="p-3 bg-background-tertiary rounded-lg mb-4">
                                    <p className="text-sm text-neutral">Cleared Balance</p>
                                    <p className="text-lg font-bold text-foreground">{formatCurrency(status?.clearedBalance || 0)}</p>
                                </div>

                                <label className="block text-sm text-neutral mb-2">
                                    Statement Balance
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral">$</span>
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={statementBalance}
                                        onChange={(e) => setStatementBalance(e.target.value)}
                                        placeholder="Enter bank statement balance"
                                        className="input pl-7 w-full"
                                    />
                                </div>

                                {hasValidStatementBalance && (() => {
                                    const isMatch = statementDifference === 0;
                                    return (
                                        <div className={`mt-3 p-3 rounded-lg border ${
                                            isMatch
                                                ? 'bg-success/10 border-success/30'
                                                : 'bg-warning/10 border-warning/30'
                                        }`}>
                                            {isMatch ? (
                                                <p className="text-sm font-medium text-success flex items-center justify-center gap-1.5">
                                                    <Check className="w-4 h-4" />
                                                    Balances match perfectly
                                                </p>
                                            ) : (
                                                <>
                                                    <p className="text-sm text-neutral mb-1">Difference from cleared balance</p>
                                                    <p className={`text-lg font-bold ${statementDifference > 0 ? 'text-positive' : 'text-negative'}`}>
                                                        {statementDifference > 0 ? '+' : ''}{formatCurrency(statementDifference)}
                                                    </p>
                                                    <p className="text-xs text-neutral mt-1">
                                                        An adjustment transaction will be created to match your statement.
                                                    </p>
                                                </>
                                            )}
                                        </div>
                                    );
                                })()}

                                {!hasValidStatementBalance && (
                                    <p className="text-xs text-neutral mt-2">
                                        Enter the cleared balance shown by your bank.
                                    </p>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="flex justify-end gap-3 p-6 border-t border-border">
                    <button onClick={onClose} className="btn btn-secondary">
                        {step === 'confirm' ? 'Close' : 'Cancel'}
                    </button>
                    {step === 'select' && (
                        <button
                            onClick={handleMark}
                            disabled={submitting}
                            className="btn btn-primary"
                        >
                            {submitting ? 'Processing...' : transactions.length === 0 || selectedIds.size === 0
                                ? 'Continue to Finalize'
                                : `Reconcile ${selectedIds.size} Transactions`}
                        </button>
                    )}
                    {step === 'confirm' && (
                        <button
                            onClick={handleFinalize}
                            disabled={submitting || !hasValidStatementBalance}
                            className="btn btn-primary"
                        >
                            {submitting
                                ? 'Finalizing...'
                                : statementDifference !== 0
                                    ? `Create ${formatCurrency(Math.abs(statementDifference))} Adjustment`
                                    : 'Finalize Reconciliation'}
                        </button>
                    )}
                </div>
            </ModalDialog>
        </div>
    );
}
