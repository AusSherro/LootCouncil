'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import { LedgerLine, SectionHeading } from '@/components/ledger';
import { useApi } from '@/lib/useApi';
import { formatCurrency } from '@/lib/utils';

interface Attention {
    month: string;
    overspent: Array<{ id: string; name: string; available: number; since: string }>;
    needsCategory: number;
    upReviews: number;
    upOverdueSince: string | null;
}

const MAX_CATEGORIES = 5;

const monthNumber = (month: string) => {
    const [year, index] = month.split('-').map(Number);
    return year * 12 + index;
};

/** "since October" for anything carried over, so a gap that keeps rolling on stands out. */
function describeSince(since: string, month: string): string {
    const months = monthNumber(month) - monthNumber(since);
    if (months === 0) return 'this month';
    // The API looks back a year at most.
    if (months >= 11) return 'for a year or more';
    const name = new Date(`${since}-01T00:00:00.000Z`).toLocaleDateString('en-AU', { month: 'long', timeZone: 'UTC' });
    return `since ${name}`;
}

/** What the budget is waiting on. */
export default function AttentionPanel({ currency }: { currency: string }) {
    const { data, error } = useApi<Attention>('/api/attention', {
        onError: err => console.error('Failed to check what needs attention:', err),
    });

    const link = (href: string, text: ReactNode) => (
        <Link href={href} className="hover:text-gold hover:underline underline-offset-4">{text}</Link>
    );
    const hidden = data ? data.overspent.length - MAX_CATEGORIES : 0;
    const allClear = data && data.overspent.length === 0 && data.needsCategory === 0 && data.upReviews === 0 && !data.upOverdueSince;

    return (
        <section aria-labelledby="attention-heading">
            <SectionHeading id="attention-heading" title="Needs attention" />
            {error && !data && <p className="py-4 text-sm text-neutral">Couldn&apos;t check just now.</p>}
            {allClear && (
                <p className="flex items-center gap-2 py-4 text-sm text-neutral">
                    <CircleCheck className="w-4 h-4 text-success" />
                    Nothing overspent and everything has a category.
                </p>
            )}
            {data?.upOverdueSince && (
                <LedgerLine
                    label={link('/settings', 'Up Bank last synced')}
                    figure={new Date(data.upOverdueSince).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}
                    figureClassName="font-semibold text-danger"
                />
            )}
            {data?.overspent.slice(0, MAX_CATEGORIES).map(category => (
                <LedgerLine
                    key={category.id}
                    label={<>
                        {link('/budget', category.name)}{' '}
                        <span className="text-neutral">(overspent {describeSince(category.since, data.month)})</span>
                    </>}
                    figure={`−${formatCurrency(category.available, currency, { useAbsolute: true })}`}
                    figureClassName="font-semibold text-danger"
                />
            ))}
            {hidden > 0 && (
                <p className="py-2.5 text-sm text-neutral">
                    {link('/budget', `And ${hidden} more overspent ${hidden === 1 ? 'category' : 'categories'}`)}
                </p>
            )}
            {!!data?.needsCategory && (
                <LedgerLine label={link('/transactions?tab=needs-category', 'Transactions needing a category')} figure={data.needsCategory} />
            )}
            {!!data?.upReviews && (
                <LedgerLine label={link('/transactions', 'Up transactions to review')} figure={data.upReviews} />
            )}
        </section>
    );
}
