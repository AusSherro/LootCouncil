'use client';

import { useState } from 'react';
import { Key, Landmark, Loader2, RefreshCw } from 'lucide-react';
import { useConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/components/Toast';
import { revalidateApi, useApi } from '@/lib/useApi';
import { formatCurrency, toLocalDateString } from '@/lib/utils';

interface UpAccount {
    id: string;
    name: string;
    type: string;
    joint: boolean;
}

interface UpStatus {
    hasToken: boolean;
    link: {
        accountId: string;
        upAccountId: string;
        upAccountName: string;
        syncFrom: string;
        lastSyncedAt: string | null;
        upBalance: number | null;
    } | null;
    needsReview: number;
}

interface LedgerAccount {
    id: string;
    name: string;
    clearedBalance: number;
    closed: boolean;
}

interface SetupForm {
    upAccounts: UpAccount[];
    upAccountId: string;
    accountId: string;
    /** Empty until the user picks a day; the suggestion is shown meanwhile. */
    syncFrom: string;
}

async function send(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Something went wrong');
    return data;
}

function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export default function UpBankSettings() {
    const { showToast } = useToast();
    const { confirm, Dialog } = useConfirmDialog();
    const { data: status, mutate } = useApi<UpStatus>('/api/up');
    const { data: accountsData } = useApi<{ accounts?: LedgerAccount[] }>('/api/accounts');
    const accounts = (accountsData?.accounts ?? []).filter(account => !account.closed);

    const [token, setToken] = useState('');
    const [setup, setSetup] = useState<SetupForm | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

    // Suggest starting on the day of the last entry in the chosen account.
    const { data: latest } = useApi<{ transactions?: Array<{ date: string }> }>(
        setup?.accountId
            ? `/api/transactions?accountId=${setup.accountId}&limit=1&endDate=${toLocalDateString()}`
            : null
    );
    const lastEntryDay = latest?.transactions?.[0]?.date.slice(0, 10);
    const syncFrom = setup?.syncFrom || lastEntryDay || toLocalDateString();

    async function run(task: () => Promise<void>) {
        setBusy(true);
        setMessage(null);
        try {
            await task();
        } catch (err) {
            setMessage({ text: err instanceof Error ? err.message : 'Something went wrong', isError: true });
        } finally {
            setBusy(false);
        }
    }

    function openSetup(upAccounts: UpAccount[]) {
        const joint = upAccounts.find(account => account.joint && account.type === 'TRANSACTIONAL');
        setSetup({
            upAccounts,
            upAccountId: status?.link?.upAccountId ?? joint?.id ?? '',
            accountId: status?.link?.accountId ?? '',
            syncFrom: status?.link?.syncFrom.slice(0, 10) ?? '',
        });
    }

    const connect = () => run(async () => {
        const { upAccounts } = await send('/api/up', 'POST', { token });
        setToken('');
        await mutate();
        // A new token for an account that is already set up needs nothing more.
        if (!status?.link) openSetup(upAccounts);
    });

    const chooseAccounts = () => run(async () => {
        openSetup((await send('/api/up?accounts=true', 'GET')).upAccounts);
    });

    async function sync() {
        const result = await send('/api/up/sync', 'POST', { force: true });
        const parts = [`${plural(result.imported, 'transaction')} imported`];
        if (result.matched > 0) parts.push(`${result.matched} matched to your entries`);
        if (result.needsReview > 0) parts.push(`${result.needsReview} to check on the Transactions page`);
        setMessage({ text: `${parts.join(', ')}.`, isError: false });
        await revalidateApi();
    }

    const saveSetup = () => run(async () => {
        if (!setup) return;
        await send('/api/up', 'PUT', { upAccountId: setup.upAccountId, accountId: setup.accountId, syncFrom });
        setSetup(null);
        await mutate();
        await sync();
    });

    function disconnect() {
        confirm({
            title: 'Disconnect Up',
            message: 'The access token is removed from this computer and syncing stops. Transactions already imported stay.',
            variant: 'warning',
            confirmText: 'Disconnect',
            onConfirm: async () => {
                try {
                    await send('/api/up', 'DELETE');
                    setSetup(null);
                    setMessage(null);
                    await mutate();
                    showToast('Up disconnected', 'success');
                } catch {
                    showToast('Failed to disconnect Up', 'error');
                }
            },
        });
    }

    const link = status?.link ?? null;
    const linkedAccount = accounts.find(account => account.id === link?.accountId);

    return (
        <section className="settings-section mb-6">
            <div className="settings-section-header">
                <div className="settings-icon"><Landmark className="w-5 h-5" /></div>
                <div>
                    <h2 className="text-base font-semibold text-foreground">Up Bank</h2>
                    <p className="text-xs text-neutral">Import transactions each time Loot Council opens</p>
                </div>
            </div>
            <div className="settings-section-body space-y-4">
                {status && !status.hasToken && (
                    <form
                        className="space-y-3"
                        onSubmit={e => { e.preventDefault(); void connect(); }}
                    >
                        <p className="text-sm text-neutral">
                            In the Up app, open Data sharing, then Personal Access Token, and generate a token. It is
                            saved in your budget database on this computer and sent only to Up. Don&apos;t share it with anyone.
                        </p>
                        <label htmlFor="up-token" className="block text-sm text-neutral">Access token</label>
                        <input
                            id="up-token"
                            type="password"
                            autoComplete="off"
                            value={token}
                            onChange={e => setToken(e.target.value)}
                            className="input w-full"
                        />
                        <button type="submit" disabled={busy || !token.trim()} className="btn btn-primary">
                            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
                            Connect Up
                        </button>
                    </form>
                )}

                {status?.hasToken && !setup && (
                    <>
                        {link ? (
                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                                <div>
                                    <dt className="text-neutral">Up account</dt>
                                    <dd className="text-foreground">{link.upAccountName}, into {linkedAccount?.name ?? 'a closed account'}</dd>
                                </div>
                                <div>
                                    <dt className="text-neutral">Importing from</dt>
                                    <dd className="text-foreground">
                                        {new Date(link.syncFrom).toLocaleDateString('en-AU', { dateStyle: 'medium', timeZone: 'UTC' })}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-neutral">Last synced</dt>
                                    <dd className="text-foreground">
                                        {link.lastSyncedAt ? new Date(link.lastSyncedAt).toLocaleString('en-AU') : 'Not yet'}
                                    </dd>
                                </div>
                                {link.upBalance !== null && linkedAccount && (
                                    <div>
                                        <dt className="text-neutral">Balance, without pending purchases</dt>
                                        <dd className="text-foreground tabular-nums">
                                            {formatCurrency(link.upBalance)} in Up, {formatCurrency(linkedAccount.clearedBalance)} cleared here
                                        </dd>
                                    </div>
                                )}
                            </dl>
                        ) : (
                            <p className="text-sm text-neutral">Up is connected. Choose which account to import.</p>
                        )}
                        <div className="flex flex-wrap gap-2">
                            {link && (
                                <button onClick={() => run(sync)} disabled={busy} className="btn btn-primary">
                                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                    Sync now
                                </button>
                            )}
                            <button onClick={chooseAccounts} disabled={busy} className={`btn ${link ? 'btn-secondary' : 'btn-primary'}`}>
                                {link ? 'Change account or start date' : 'Choose account'}
                            </button>
                            <button onClick={disconnect} disabled={busy} className="btn btn-secondary text-danger">
                                Disconnect
                            </button>
                        </div>
                    </>
                )}

                {status?.hasToken && setup && (
                    <form
                        className="space-y-4"
                        onSubmit={e => { e.preventDefault(); void saveSetup(); }}
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label htmlFor="up-account" className="block text-sm text-neutral mb-1">Up account</label>
                                <select
                                    id="up-account"
                                    required
                                    value={setup.upAccountId}
                                    onChange={e => setSetup({ ...setup, upAccountId: e.target.value })}
                                    className="input"
                                >
                                    <option value="">Choose an account</option>
                                    {setup.upAccounts.map(account => (
                                        <option key={account.id} value={account.id}>
                                            {account.name}{account.joint ? ' (2Up)' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="up-ledger-account" className="block text-sm text-neutral mb-1">Loot Council account</label>
                                <select
                                    id="up-ledger-account"
                                    required
                                    value={setup.accountId}
                                    onChange={e => setSetup({ ...setup, accountId: e.target.value })}
                                    className="input"
                                >
                                    <option value="">Choose an account</option>
                                    {accounts.map(account => (
                                        <option key={account.id} value={account.id}>{account.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div>
                            <label htmlFor="up-sync-from" className="block text-sm text-neutral mb-1">Import from</label>
                            <input
                                id="up-sync-from"
                                type="date"
                                required
                                max={toLocalDateString()}
                                value={syncFrom}
                                onChange={e => setSetup({ ...setup, syncFrom: e.target.value })}
                                className="input sm:max-w-56"
                                aria-describedby="up-sync-from-hint"
                            />
                            <p id="up-sync-from-hint" className="text-xs text-neutral mt-1">
                                Nothing before this day is imported.
                                {setup.accountId && lastEntryDay && ' The last entry in this account is from '
                                    + new Date(lastEntryDay).toLocaleDateString('en-AU', { dateStyle: 'medium', timeZone: 'UTC' }) + '.'}
                            </p>
                        </div>
                        <div className="flex gap-2">
                            <button type="submit" disabled={busy} className="btn btn-primary">
                                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                                Save and sync
                            </button>
                            <button type="button" onClick={() => setSetup(null)} disabled={busy} className="btn btn-secondary">
                                Cancel
                            </button>
                        </div>
                    </form>
                )}

                {message && (
                    <p role="status" className={`text-sm ${message.isError ? 'text-danger' : 'text-positive'}`}>
                        {message.text}
                    </p>
                )}
            </div>
            <Dialog />
        </section>
    );
}
