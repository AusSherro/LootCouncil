'use client';

import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { revalidateApi, useApi } from '@/lib/useApi';
import { formatCurrency } from '@/lib/utils';

interface Entry {
    id: string;
    date: string;
    amount: number;
    payee: string | null;
    memo: string | null;
}

interface Candidate extends Entry {
    category: { name: string } | null;
}

interface Review extends Entry {
    /** Each is one entry, or two that add up to the transaction. */
    candidates: Candidate[][];
}

function describe(entry: Candidate): string {
    const name = entry.payee || entry.memo || 'entry with no payee';
    return `${name}, ${formatDay(entry.date)}${entry.category ? ` (${entry.category.name})` : ''}`;
}

function formatDay(date: string): string {
    return new Date(date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Up transactions that might already have been typed in. Hidden when there are none. */
export default function UpReviewPanel({ currency }: { currency: string }) {
    const { showToast } = useToast();
    const { data } = useApi<{ reviews: Review[] }>('/api/up/review', {
        onError: err => console.error('Failed to load Up matches:', err),
    });
    const [savingId, setSavingId] = useState<string | null>(null);
    const reviews = data?.reviews ?? [];
    if (reviews.length === 0) return null;

    async function resolve(id: string, transactionIds: string[]) {
        setSavingId(id);
        try {
            const res = await fetch('/api/up/review', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, transactionIds }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                showToast(body.error || 'Could not save that. Please try again.', 'error');
            }
            await revalidateApi();
        } catch (err) {
            console.error('Failed to resolve Up match:', err);
            showToast('Could not save that. Please try again.', 'error');
        } finally {
            setSavingId(null);
        }
    }

    return (
        <section className="card mb-6 p-4" aria-labelledby="up-review-heading">
            <h2 id="up-review-heading" className="font-semibold text-foreground">
                Already entered? ({reviews.length})
            </h2>
            <p className="text-sm text-neutral mt-1">
                These came from Up and look like something you typed in. They aren&apos;t in your balance until you choose.
            </p>
            <ul className="mt-3 divide-y divide-border">
                {reviews.map(review => (
                    <li key={review.id} className="py-3">
                        <div className="flex items-center justify-between gap-3">
                            <span className="min-w-0 truncate font-medium text-foreground">
                                {review.payee}
                                <span className="ml-2 text-sm font-normal text-neutral">{formatDay(review.date)}</span>
                            </span>
                            <span className="flex-shrink-0 font-medium tabular-nums text-foreground">
                                {formatCurrency(review.amount, currency)}
                            </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {review.candidates.map(entries => (
                                <button
                                    key={entries.map(entry => entry.id).join()}
                                    onClick={() => resolve(review.id, entries.map(entry => entry.id))}
                                    disabled={savingId !== null}
                                    className="btn btn-secondary text-sm text-left"
                                >
                                    Same as {entries.map(entry => entries.length > 1
                                        ? `${describe(entry)} ${formatCurrency(entry.amount, currency)}`
                                        : describe(entry)).join(' + ')}
                                </button>
                            ))}
                            <button
                                onClick={() => resolve(review.id, [])}
                                disabled={savingId !== null}
                                className="btn btn-ghost text-sm"
                            >
                                Add as new
                            </button>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}
