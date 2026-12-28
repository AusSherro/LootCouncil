'use client';

import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { revalidateApi, useApi } from '@/lib/useApi';
import { formatCurrency } from '@/lib/utils';

interface Suggestion {
    id: string;
    date: string;
    amount: number;
    payee: string | null;
    memo: string | null;
    reason: string;
    /** One category, or several when the money should be split. */
    parts: Array<{ categoryId: string; categoryName: string; amount: number }>;
}

/** Money in with a likely category or split. Each one is applied only when picked. */
export default function IncomeSuggestions({ currency }: { currency: string }) {
    const { showToast } = useToast();
    const { data } = useApi<{ suggestions: Suggestion[] }>('/api/transactions/suggestions', {
        onError: err => console.error('Failed to load category suggestions:', err),
    });
    const [savingId, setSavingId] = useState<string | null>(null);
    const suggestions = data?.suggestions ?? [];
    if (suggestions.length === 0) return null;

    async function apply({ id, parts }: Suggestion) {
        setSavingId(id);
        try {
            const res = parts.length === 1
                ? await fetch(`/api/transactions/${id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ categoryId: parts[0].categoryId }),
                })
                : await fetch('/api/splits', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        transactionId: id,
                        splits: parts.map(({ categoryId, amount }) => ({ categoryId, amount })),
                    }),
                });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                showToast(body.error || 'Could not save that. Please try again.', 'error');
            }
            await revalidateApi();
        } catch (err) {
            console.error('Failed to apply suggestion:', err);
            showToast('Could not save that. Please try again.', 'error');
        } finally {
            setSavingId(null);
        }
    }

    return (
        <section className="card mb-6 p-4" aria-labelledby="income-suggestions-heading">
            <h2 id="income-suggestions-heading" className="font-semibold text-foreground">
                Suggestions for money in ({suggestions.length})
            </h2>
            <p className="text-sm text-neutral mt-1">
                Based on the note and what the same sender paid for before. Pick a different category in the list below if one is wrong.
            </p>
            <ul className="mt-3 divide-y divide-border">
                {suggestions.map(suggestion => (
                    <li key={suggestion.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="font-medium text-foreground truncate">
                                {suggestion.payee || 'No payee'}
                                <span className="ml-2 tabular-nums text-positive">+{formatCurrency(suggestion.amount, currency)}</span>
                            </p>
                            <p className="text-sm text-neutral">
                                {new Date(suggestion.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' })}
                                {suggestion.memo && ` · “${suggestion.memo}”`}
                                {` · ${suggestion.reason}`}
                            </p>
                        </div>
                        <button
                            onClick={() => apply(suggestion)}
                            disabled={savingId !== null}
                            className="btn btn-secondary text-sm text-left sm:flex-shrink-0"
                        >
                            {suggestion.parts.length === 1
                                ? `Use ${suggestion.parts[0].categoryName}`
                                : `Split: ${suggestion.parts.map(part => `${part.categoryName} ${formatCurrency(part.amount, currency)}`).join(' + ')}`}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
