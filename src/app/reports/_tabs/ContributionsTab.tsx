'use client';

import { useState, type FormEvent } from 'react';
import { HandCoins, Pencil, Plus, Trash2 } from 'lucide-react';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/components/Toast';
import type { ContributionSummary, ContributorShare, SharePeriod } from '@/lib/contributions';
import { useApi } from '@/lib/useApi';
import { formatCurrency, toLocalMonthString } from '@/lib/utils';

type Contributor = ContributorShare & ContributionSummary;

const PERIOD_LABELS: Record<SharePeriod, string> = { weekly: 'a week', fortnightly: 'a fortnight', monthly: 'a month' };

function formatMonth(month: string): string {
    return new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString('en-AU', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function ContributorForm({ contributor, senders, onDone }: {
    contributor: Contributor | null;
    senders: string[];
    onDone: (saved: boolean) => void;
}) {
    const { showToast } = useToast();
    const [name, setName] = useState(contributor?.name ?? '');
    const [matchText, setMatchText] = useState(contributor?.matchText ?? '');
    const [amount, setAmount] = useState(contributor ? (contributor.shareAmount / 100).toFixed(2) : '');
    const [sharePeriod, setSharePeriod] = useState<SharePeriod>(contributor?.sharePeriod ?? 'monthly');
    const [startMonth, setStartMonth] = useState(contributor?.startMonth ?? toLocalMonthString());
    const [saving, setSaving] = useState(false);

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        setSaving(true);
        try {
            const res = await fetch('/api/contributions', {
                method: contributor ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...(contributor && { id: contributor.id }),
                    name, matchText, shareAmount: Number(amount), sharePeriod, startMonth,
                }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                showToast(body.error || 'Could not save that. Please try again.', 'error');
                return;
            }
            onDone(true);
        } catch (err) {
            console.error('Failed to save contributor:', err);
            showToast('Could not save that. Please try again.', 'error');
        } finally {
            setSaving(false);
        }
    }

    const listed = matchText.split(',').map(part => part.trim().toLowerCase());
    const unused = senders.filter(sender => !listed.includes(sender.toLowerCase()));

    return (
        <form onSubmit={handleSubmit} className="card space-y-4 animate-slide-down">
            <h3 className="font-semibold text-foreground">{contributor ? `Edit ${contributor.name}` : 'Add a person'}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-sm text-neutral">
                    Name
                    <input required maxLength={100} value={name} onChange={e => setName(e.target.value)} className="input mt-1" />
                </label>
                <label className="block text-sm text-neutral">
                    Count from
                    <input required type="month" value={startMonth} onChange={e => setStartMonth(e.target.value)} className="input mt-1" />
                </label>
                <label className="block text-sm text-neutral">
                    Agreed share
                    <input required type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} className="input mt-1" />
                </label>
                <label className="block text-sm text-neutral">
                    How often
                    <select value={sharePeriod} onChange={e => setSharePeriod(e.target.value as SharePeriod)} className="input mt-1">
                        <option value="weekly">Every week</option>
                        <option value="fortnightly">Every fortnight</option>
                        <option value="monthly">Every month</option>
                    </select>
                </label>
            </div>
            <div>
                <label className="block text-sm text-neutral">
                    Their payments show up as
                    <input
                        required
                        maxLength={300}
                        value={matchText}
                        onChange={e => setMatchText(e.target.value)}
                        placeholder="Text in the payee or memo; separate several with commas"
                        className="input mt-1"
                    />
                </label>
                {unused.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-xs text-neutral">Recent money in:</span>
                        {unused.map(sender => (
                            <button
                                key={sender}
                                type="button"
                                onClick={() => setMatchText(matchText.trim() ? `${matchText.trim().replace(/,$/, '')}, ${sender}` : sender)}
                                className="px-3 py-1 text-xs rounded-md bg-background-tertiary/50 hover:bg-background-tertiary border border-border text-foreground transition-colors"
                            >
                                {sender}
                            </button>
                        ))}
                    </div>
                )}
            </div>
            <div className="flex justify-end gap-2">
                <button type="button" onClick={() => onDone(false)} className="btn btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : 'Save'}</button>
            </div>
        </form>
    );
}

/** Who has paid in, month by month, against the share they agreed to. */
export default function ContributionsTab({ currency }: { currency: string }) {
    const { showToast } = useToast();
    const { confirm, Dialog: ConfirmDialogModal } = useConfirmDialog();
    const { data, error, mutate } = useApi<{ contributors: Contributor[]; senders: string[] }>('/api/contributions', {
        onError: err => console.error('Failed to load contributions:', err),
    });
    // The contributor being edited, 'new', or null when the form is closed
    const [editing, setEditing] = useState<Contributor | 'new' | null>(null);
    const people = data?.contributors ?? [];
    const months = [...new Set(people.flatMap(person => person.months.map(row => row.month)))].sort().reverse();
    const money = (cents: number) => formatCurrency(cents, currency);

    function handleRemove(person: Contributor) {
        confirm({
            title: `Stop tracking ${person.name}`,
            message: 'This removes their agreed share. Their transactions are not touched.',
            variant: 'danger',
            confirmText: 'Remove',
            onConfirm: async () => {
                try {
                    const res = await fetch(`/api/contributions?id=${encodeURIComponent(person.id)}`, { method: 'DELETE' });
                    if (!res.ok) throw new Error('Server returned an error');
                    await mutate();
                } catch (err) {
                    console.error('Failed to remove contributor:', err);
                    showToast('Could not remove them. Please try again.', 'error');
                }
            },
        });
    }

    if (error && !data) return <p className="card text-neutral">Could not load contributions. Please try again.</p>;
    if (!data) return <div className="card h-48 skeleton-shimmer" aria-label="Loading contributions" />;

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <HandCoins className="w-5 h-5 text-neutral" />
                    <h2 className="text-lg font-semibold text-foreground">Who has paid in</h2>
                </div>
                {editing === null && people.length > 0 && (
                    <button onClick={() => setEditing('new')} className="btn btn-secondary">
                        <Plus className="w-4 h-4" />
                        Add a person
                    </button>
                )}
            </div>

            {editing !== null && (
                <ContributorForm
                    key={editing === 'new' ? 'new' : editing.id}
                    contributor={editing === 'new' ? null : editing}
                    senders={data.senders}
                    onDone={saved => { setEditing(null); if (saved) void mutate(); }}
                />
            )}

            {people.length === 0 && editing === null && (
                <div className="card text-center py-12">
                    <HandCoins className="w-12 h-12 text-neutral mx-auto mb-4 opacity-60" />
                    <h3 className="text-lg font-semibold text-foreground mb-2">See who has paid in</h3>
                    <p className="text-neutral mb-4">Add each person and the share they agreed to. Their payments are matched by payee or memo.</p>
                    <button onClick={() => setEditing('new')} className="btn btn-primary">
                        <Plus className="w-5 h-5" />
                        Add a person
                    </button>
                </div>
            )}

            {people.length > 0 && (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {people.map(person => (
                            <div key={person.id} className="card">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="font-medium text-foreground truncate">{person.name}</p>
                                        <p className="text-sm text-neutral">
                                            {money(person.shareAmount)} {PERIOD_LABELS[person.sharePeriod]} since {formatMonth(person.startMonth)}
                                        </p>
                                    </div>
                                    <div className="flex flex-shrink-0">
                                        <button onClick={() => setEditing(person)} aria-label={`Edit ${person.name}`} className="p-2 text-neutral hover:text-foreground">
                                            <Pencil className="w-4 h-4" />
                                        </button>
                                        <button onClick={() => handleRemove(person)} aria-label={`Remove ${person.name}`} className="p-2 text-neutral hover:text-negative">
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                                <p className={`mt-3 text-2xl font-semibold tabular-nums ${person.balance < 0 ? 'text-danger' : 'text-success'}`}>
                                    {person.balance < 0 ? `${money(-person.balance)} behind` : 'Up to date'}
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="card">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <caption className="sr-only">Paid in and due, by month</caption>
                                <thead>
                                    <tr className="border-b border-border text-neutral">
                                        <th scope="col" className="text-left py-2 pr-3 font-medium">Month</th>
                                        {people.map(person => (
                                            <th key={person.id} scope="col" className="text-right py-2 pl-3 font-medium">{person.name}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {months.map(month => (
                                        <tr key={month} className="border-b border-border">
                                            <th scope="row" className="text-left py-2.5 pr-3 font-normal text-foreground whitespace-nowrap">
                                                {formatMonth(month)}
                                                {month === toLocalMonthString() && <span className="block text-xs text-neutral">so far</span>}
                                            </th>
                                            {people.map(person => {
                                                const row = person.months.find(candidate => candidate.month === month);
                                                return (
                                                    <td key={person.id} className="text-right py-2.5 pl-3 tabular-nums whitespace-nowrap">
                                                        {row ? (
                                                            <>
                                                                <span className={row.paid < row.due ? 'text-danger font-medium' : 'text-foreground font-medium'}>{money(row.paid)}</span>
                                                                <span className="block text-xs text-neutral">{row.due > 0 ? `of ${money(row.due)} due` : 'nothing due yet'}</span>
                                                            </>
                                                        ) : <span className="text-neutral">—</span>}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="mt-3 text-xs text-neutral">
                            A share falls due at the end of its week, fortnight or month. Someone counts as behind three days after that.
                        </p>
                    </div>
                </>
            )}
            <ConfirmDialogModal />
        </div>
    );
}
