'use client';

import { Plus, RefreshCw, Lock, MoreVertical, Archive, ArrowRightLeft, CreditCard, ChevronDown, ChevronRight, Landmark } from 'lucide-react';
import { useState } from 'react';
import QuickTransferModal from '@/components/QuickTransferModal';
import ReconciliationModeModal from '@/components/ReconciliationModeModal';
import CreditCardPaymentModal from '@/components/CreditCardPaymentModal';
import TransactionForm from '@/components/TransactionForm';
import { formatCurrency } from '@/lib/utils';
import GoldCoinSpinner from '@/components/GoldCoinSpinner';
import ModalDialog from '@/components/ModalDialog';
import { SectionHeading } from '@/components/ledger';
import { useApi } from '@/lib/useApi';

interface Account {
    id: string;
    name: string;
    type: string;
    balance: number;
    clearedBalance: number;
    onBudget: boolean;
    closed?: boolean;
    lastReconciled?: string;
}

// Wide: Account | Last reconciled | Cleared | Working balance | actions. Last reconciled drops
// out first when space is tight; phones show name + balance.
const ACCOUNT_COLS = 'grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_110px_130px_264px] xl:grid-cols-[minmax(0,1fr)_120px_120px_150px_276px]';

function AccountRow({ account, onReconcile, onClose, onReopen, onDeposit, onTransfer }: {
    account: Account;
    onReconcile: (account: Account) => void;
    onClose: (id: string) => void;
    onReopen: (id: string) => void;
    onDeposit: (account: Account) => void;
    onTransfer: (account: Account) => void;
}) {
    const [showMenu, setShowMenu] = useState(false);
    const uncleared = account.balance - account.clearedBalance;
    const action = 'px-2 py-1 rounded text-sm text-neutral hover:text-gold hover:bg-gold/8 transition-colors';

    return (
        <div className={`lc-table-row ${ACCOUNT_COLS} group ${account.closed ? 'opacity-60' : ''}`}>
            <div className="min-w-0">
                <p className="font-medium text-foreground truncate">{account.name}</p>
                <p className="text-xs text-neutral capitalize">
                    {account.type}
                    {uncleared !== 0 && (
                        <span className="text-warning normal-case"> · {formatCurrency(uncleared)} uncleared</span>
                    )}
                </p>
            </div>
            <div className="hidden xl:block text-sm text-neutral tabular-nums">
                {account.lastReconciled ? (
                    <span className="inline-flex items-center gap-1" title={`Last reconciled ${new Date(account.lastReconciled).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}`}>
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        {new Date(account.lastReconciled).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: '2-digit' })}
                    </span>
                ) : '—'}
            </div>
            <div className="hidden lg:block text-right text-sm text-neutral tabular-nums">{formatCurrency(account.clearedBalance)}</div>
            <div className={`text-right font-semibold tabular-nums ${account.balance < 0 ? 'text-danger' : 'text-foreground'}`}>
                {formatCurrency(account.balance)}
            </div>
            <div className="hidden lg:flex items-center justify-end gap-0.5">
                {!account.closed && (
                    <>
                        <button onClick={() => onDeposit(account)} className={action}>Deposit</button>
                        <button onClick={() => onTransfer(account)} className={action}>Transfer</button>
                        <button onClick={() => onReconcile(account)} className={action}>Reconcile</button>
                    </>
                )}
                <div className="relative">
                    <button
                        onClick={() => setShowMenu(!showMenu)}
                        aria-label={`More actions for ${account.name}`}
                        className="p-1 rounded text-neutral hover:text-foreground hover:bg-background-tertiary"
                    >
                        <MoreVertical className="w-4 h-4" />
                    </button>
                    {showMenu && (
                        <div className="animate-slide-down absolute right-0 top-full z-[60] bg-background-secondary border border-border rounded-lg shadow-lg py-1 min-w-[150px]">
                            <button
                                onClick={() => { if (account.closed) { onReopen(account.id); } else { onClose(account.id); } setShowMenu(false); }}
                                className="w-full px-3 py-2 text-left text-sm hover:bg-background-tertiary flex items-center gap-2"
                            >
                                {account.closed ? <RefreshCw className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                                {account.closed ? 'Reopen account' : 'Close account'}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

/** One ruled table of accounts, totalled at the bottom */
function AccountTable({ title, accounts, total, rowProps }: {
    title: string;
    accounts: Account[];
    total?: number;
    rowProps: Omit<Parameters<typeof AccountRow>[0], 'account'>;
}) {
    return (
        <section className="mb-10">
            <SectionHeading title={title} />
            <div className={`hidden lg:grid ${ACCOUNT_COLS} gap-x-3 px-4 py-2 text-[0.8125rem] text-neutral`}>
                <div>Account</div>
                <div className="hidden xl:block">Reconciled</div>
                <div className="text-right">Cleared</div>
                <div className="text-right">Working balance</div>
                <div />
            </div>
            <div className="card p-0 overflow-visible">
                {accounts.map(account => <AccountRow key={account.id} account={account} {...rowProps} />)}
                {total !== undefined && (
                    <div className={`lc-table-row ${ACCOUNT_COLS} border-b-0 bg-background-tertiary/60`}>
                        <div className="font-semibold text-foreground">Total</div>
                        <div className="hidden xl:block" />
                        <div className="hidden lg:block" />
                        <div className={`text-right font-semibold tabular-nums ${total < 0 ? 'text-danger' : 'text-foreground'}`}>
                            <span className="ledger-total">{formatCurrency(total)}</span>
                        </div>
                        <div className="hidden lg:block" />
                    </div>
                )}
            </div>
        </section>
    );
}

export default function AccountsPage() {
    const { data: accountsData, isLoading: loading, mutate: refreshAccounts } = useApi<{ accounts?: Account[] }>(
        '/api/accounts',
        { onError: err => console.error('Failed to fetch accounts:', err) }
    );
    const accounts = accountsData?.accounts ?? [];
    const [showAddForm, setShowAddForm] = useState(false);
    const [showTransferModal, setShowTransferModal] = useState(false);
    const [transferSourceAccount, setTransferSourceAccount] = useState<string | undefined>(undefined);
    const [showDepositModal, setShowDepositModal] = useState(false);
    const [depositAccountId, setDepositAccountId] = useState<string | undefined>(undefined);
    const [reconcileAccount, setReconcileAccount] = useState<Account | null>(null);
    const [showCreditCard, setShowCreditCard] = useState(false);
    const [showClosedAccounts, setShowClosedAccounts] = useState(false);
    const [newAccount, setNewAccount] = useState({ name: '', type: 'checking', balance: '' });

    function fetchAccounts() {
        void refreshAccounts();
    }

    async function handleAddAccount(e: React.FormEvent) {
        e.preventDefault();
        try {
            const res = await fetch('/api/accounts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newAccount.name,
                    type: newAccount.type,
                    balance: parseFloat(newAccount.balance) || 0,
                }),
            });

            if (res.ok) {
                setNewAccount({ name: '', type: 'checking', balance: '' });
                setShowAddForm(false);
                fetchAccounts();
            }
        } catch (err) {
            console.error('Failed to create account:', err);
        }
    }

    async function handleCloseAccount(id: string) {
        try {
            await fetch('/api/accounts', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, updates: { closed: true } }),
            });
            fetchAccounts();
        } catch (err) {
            console.error('Failed to close account:', err);
        }
    }

    async function handleReopenAccount(id: string) {
        try {
            await fetch('/api/accounts', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, updates: { closed: false } }),
            });
            fetchAccounts();
        } catch (err) {
            console.error('Failed to reopen account:', err);
        }
    }

    const activeAccounts = accounts.filter(a => !a.closed);
    const budgetAccounts = activeAccounts.filter(a => a.onBudget);
    const trackingAccounts = activeAccounts.filter(a => !a.onBudget);
    const closedAccounts = accounts.filter(a => a.closed);
    const totalOnBudget = budgetAccounts.reduce((sum, a) => sum + a.balance, 0);
    const totalTracking = trackingAccounts.reduce((sum, a) => sum + a.balance, 0);

    const totalAssets = activeAccounts
        .filter(a => a.balance > 0)
        .reduce((sum, a) => sum + a.balance, 0);

    const totalLiabilities = activeAccounts
        .filter(a => a.balance < 0)
        .reduce((sum, a) => sum + a.balance, 0);

    const rowProps = {
        onReconcile: setReconcileAccount,
        onClose: handleCloseAccount,
        onReopen: handleReopenAccount,
        onDeposit: (a: Account) => { setDepositAccountId(a.id); setShowDepositModal(true); },
        onTransfer: (a: Account) => { setTransferSourceAccount(a.id); setShowTransferModal(true); },
    };

    return (
        <div className="p-6 lg:p-8 animate-fade-in">
            {/* Header */}
            <div className="relative mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex items-center gap-4">
                    <div>
                        <h1 className="ledger-title text-3xl lg:text-[2.75rem]">Accounts</h1>
                        <p className="mt-2 text-neutral">Balances for every account you track</p>
                    </div>
                </div>

                {/* Phones: a tidy two-by-two grid, with refresh beside the title */}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center lg:flex-nowrap lg:flex-shrink-0">
                    <button onClick={fetchAccounts} className="btn btn-ghost absolute right-0 top-0 sm:static" disabled={loading} aria-label="Refresh accounts">
                        <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                    <button onClick={() => setShowCreditCard(true)} className="btn btn-secondary">
                        <CreditCard className="w-5 h-5" />
                        Credit cards
                    </button>
                    <button onClick={() => { setDepositAccountId(undefined); setShowDepositModal(true); }} className="btn btn-secondary">
                        <Landmark className="w-5 h-5" />
                        Deposit
                    </button>
                    <button onClick={() => { setTransferSourceAccount(undefined); setShowTransferModal(true); }} className="btn btn-secondary">
                        <ArrowRightLeft className="w-5 h-5" />
                        Transfer
                    </button>
                    <button onClick={() => setShowAddForm(true)} className="btn btn-primary">
                        <Plus className="w-5 h-5" />
                        Add account
                    </button>
                </div>
            </div>

            {/* Balance summary: assets less liabilities, ruled off to net worth */}
            <dl className="mb-10 flex flex-wrap items-end gap-x-12 gap-y-3 border-y border-border py-4 text-sm">
                <div>
                    <dt className="text-neutral">Assets</dt>
                    <dd className="font-semibold tabular-nums text-foreground">{formatCurrency(totalAssets)}</dd>
                </div>
                <div>
                    <dt className="text-neutral">Liabilities</dt>
                    <dd className={`font-semibold tabular-nums ${totalLiabilities < 0 ? 'text-danger' : 'text-foreground'}`}>{formatCurrency(totalLiabilities)}</dd>
                </div>
                <div className="ml-auto text-right">
                    <dt className="text-neutral">Net worth of these accounts</dt>
                    <dd className="ledger-title text-3xl tabular-nums">
                        <span className="ledger-total">{formatCurrency(totalAssets + totalLiabilities)}</span>
                    </dd>
                </div>
            </dl>

            {loading ? (
                <div className="text-center py-12">
                    <GoldCoinSpinner size="md" className="mx-auto" />
                    <p className="text-neutral mt-3">Loading accounts…</p>
                </div>
            ) : accounts.length === 0 ? (
                <div className="py-12">
                    <h2 className="text-lg font-semibold text-foreground mb-1">No accounts yet</h2>
                    <p className="text-neutral mb-4">Add your first account, or import everything from YNAB in Settings.</p>
                    <button onClick={() => setShowAddForm(true)} className="btn btn-primary">
                        <Plus className="w-5 h-5" />
                        Add account
                    </button>
                </div>
            ) : (
                <>
                    {budgetAccounts.length > 0 && (
                        <AccountTable title="Budget accounts" accounts={budgetAccounts} total={totalOnBudget} rowProps={rowProps} />
                    )}

                    {trackingAccounts.length > 0 && (
                        <AccountTable title="Tracking accounts" accounts={trackingAccounts} total={totalTracking} rowProps={rowProps} />
                    )}

                    {/* Closed accounts: ones still holding money (or uncleared) stay visible */}
                    {closedAccounts.length > 0 && (() => {
                        const notableClosedAccounts = closedAccounts.filter(
                            a => a.balance !== 0 || a.balance !== a.clearedBalance
                        );
                        const plainClosedAccounts = closedAccounts.filter(
                            a => a.balance === 0 && a.balance === a.clearedBalance
                        );

                        return (
                            <>
                                {notableClosedAccounts.length > 0 && (
                                    <AccountTable title="Closed, but not settled" accounts={notableClosedAccounts} rowProps={rowProps} />
                                )}

                                {plainClosedAccounts.length > 0 && (
                                    <section>
                                        <button
                                            onClick={() => setShowClosedAccounts(!showClosedAccounts)}
                                            aria-expanded={showClosedAccounts}
                                            className="flex items-center gap-2 text-sm text-neutral hover:text-foreground transition-colors"
                                        >
                                            {showClosedAccounts ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                            {plainClosedAccounts.length} closed account{plainClosedAccounts.length !== 1 ? 's' : ''}, all settled
                                        </button>
                                        {showClosedAccounts && (
                                            <div className="mt-4 animate-fade-in">
                                                <AccountTable title="Closed accounts" accounts={plainClosedAccounts} rowProps={rowProps} />
                                            </div>
                                        )}
                                    </section>
                                )}
                            </>
                        );
                    })()}
                </>
            )}

            {/* Add Account Modal */}
            {showAddForm && (
                <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-[70] animate-fade-in">
                    <ModalDialog
                        isOpen={showAddForm}
                        onClose={() => setShowAddForm(false)}
                        aria-label="Add account"
                        className="bg-background-secondary border border-border rounded-xl w-full max-w-md mx-4 p-6"
                    >
                        <h2 className="text-lg font-semibold text-foreground mb-4">Add account</h2>
                        <form onSubmit={handleAddAccount} className="space-y-4">
                            <div>
                                <label className="block text-sm text-neutral mb-1">Account Name</label>
                                <input
                                    type="text"
                                    value={newAccount.name}
                                    onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                                    placeholder="e.g., Main Checking"
                                    className="input"
                                    aria-label="Account name"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-sm text-neutral mb-1">Account Type</label>
                                <select
                                    value={newAccount.type}
                                    onChange={(e) => setNewAccount({ ...newAccount, type: e.target.value })}
                                    className="input"
                                    aria-label="Account type"
                                >
                                    <option value="checking">Checking</option>
                                    <option value="savings">Savings</option>
                                    <option value="credit">Credit Card</option>
                                    <option value="cash">Cash</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm text-neutral mb-1">Starting Balance</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={newAccount.balance}
                                    onChange={(e) => setNewAccount({ ...newAccount, balance: e.target.value })}
                                    placeholder="0.00"
                                    className="input"
                                    aria-label="Starting balance"
                                />
                            </div>
                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowAddForm(false)}
                                    className="btn btn-secondary flex-1"
                                >
                                    Cancel
                                </button>
                                <button type="submit" className="btn btn-primary flex-1">
                                    Add account
                                </button>
                            </div>
                        </form>
                    </ModalDialog>
                </div>
            )}

            {/* Quick Transfer Modal */}
            <QuickTransferModal
                isOpen={showTransferModal}
                onClose={() => { setShowTransferModal(false); setTransferSourceAccount(undefined); }}
                onSuccess={fetchAccounts}
                defaultSourceAccountId={transferSourceAccount}
            />

            {/* Deposit Modal (TransactionForm in Inflow mode) */}
            <TransactionForm
                isOpen={showDepositModal}
                onClose={() => { setShowDepositModal(false); setDepositAccountId(undefined); }}
                onSuccess={fetchAccounts}
                defaultAccountId={depositAccountId}
                defaultIsInflow
            />

            {/* Advanced Reconciliation Modal */}
            {reconcileAccount && (
                <ReconciliationModeModal
                    isOpen={true}
                    onClose={() => setReconcileAccount(null)}
                    onSuccess={fetchAccounts}
                    accountId={reconcileAccount.id}
                    accountName={reconcileAccount.name}
                />
            )}

            {/* Credit Card Payment Modal */}
            <CreditCardPaymentModal
                isOpen={showCreditCard}
                onClose={() => setShowCreditCard(false)}
                onSuccess={fetchAccounts}
            />
        </div>
    );
}
