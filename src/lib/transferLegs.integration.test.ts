/**
 * Integration tests for keeping the two legs of a transfer consistent when one
 * of them is edited or deleted, and for opening balances.
 *
 * The YNAB cases matter most: imported transfers store the *other account's*
 * YNAB id in `transferId`, so many unrelated transactions share one value.
 * Treating them as siblings would delete or rewrite the whole set.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import prisma from './prisma';
import { POST as createAccount } from '@/app/api/accounts/route';
import { POST as createTransfer } from '@/app/api/transfers/route';
import { POST as reconcile } from '@/app/api/reconcile/route';
import { PUT as updateTransaction, DELETE as deleteTransaction } from '@/app/api/transactions/route';
import { PATCH as patchTransaction, DELETE as deleteTransactionById } from '@/app/api/transactions/[id]/route';
import { DELETE as bulkDelete } from '@/app/api/transactions/bulk/route';

let profileId: string;
let chequingId: string;
let savingsId: string;

function jsonRequest(path: string, method: string, body?: unknown) {
    const separator = path.includes('?') ? '&' : '?';
    return new NextRequest(`http://localhost${path}${separator}profileId=${profileId}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
}

async function balances(id: string) {
    const account = await prisma.account.findUniqueOrThrow({ where: { id } });
    return { balance: account.balance, clearedBalance: account.clearedBalance };
}

async function makeTransfer(amount: number, date = '2026-09-10') {
    const response = await createTransfer(
        jsonRequest('/api/transfers', 'POST', {
            sourceAccountId: chequingId,
            destinationAccountId: savingsId,
            amount,
            date,
        })
    );
    expect(response.status).toBe(201);
    const { transfer } = await response.json();
    return transfer as { id: string; sourceTransactionId: string; destTransactionId: string };
}

function patch(id: string, body: unknown) {
    return patchTransaction(jsonRequest(`/api/transactions/${id}`, 'PATCH', body), {
        params: Promise.resolve({ id }),
    });
}

/** Three transactions sharing one transferId, the way a YNAB import links transfers. */
async function makeYnabStyleTransfers() {
    const ynabAccountId = `ynab-account-${Math.random().toString(36).slice(2)}`;
    const rows = await Promise.all(
        [-1000, -2000, 1000].map((amount, index) =>
            prisma.transaction.create({
                data: {
                    date: new Date(`2026-08-0${index + 1}T00:00:00.000Z`),
                    amount,
                    payee: 'Transfer : Savings',
                    accountId: chequingId,
                    transferId: ynabAccountId,
                },
            })
        )
    );
    await prisma.account.update({
        where: { id: chequingId },
        data: { balance: { increment: -2000 } },
    });
    return rows;
}

beforeAll(async () => {
    const profile = await prisma.profile.create({ data: { name: 'Transfer Legs Profile' } });
    profileId = profile.id;
    const [chequing, savings] = await Promise.all([
        prisma.account.create({ data: { name: 'Chequing', type: 'checking', profileId } }),
        prisma.account.create({ data: { name: 'Savings', type: 'savings', profileId } }),
    ]);
    chequingId = chequing.id;
    savingsId = savings.id;
});

afterAll(async () => {
    await prisma.$disconnect();
});

describe('opening balance', () => {
    it('is recorded as a cleared transaction so reconciling does not double it', async () => {
        const response = await createAccount(
            jsonRequest('/api/accounts', 'POST', { name: 'Opened With Money', type: 'checking', balance: 1000 })
        );
        expect(response.status).toBe(201);
        const account = await response.json();

        const transactions = await prisma.transaction.findMany({ where: { accountId: account.id } });
        expect(transactions).toHaveLength(1);
        expect(transactions[0]).toMatchObject({ amount: 100000, payee: 'Starting Balance', cleared: true });

        const reconciled = await reconcile(
            jsonRequest('/api/reconcile', 'POST', {
                accountId: account.id,
                action: 'complete',
                statementBalance: 100000,
            })
        );
        expect((await reconciled.json()).adjustment).toBe(0);
        expect(await balances(account.id)).toEqual({ balance: 100000, clearedBalance: 100000 });
    });

    it('writes no transaction for a zero balance', async () => {
        const response = await createAccount(
            jsonRequest('/api/accounts', 'POST', { name: 'Opened Empty', type: 'checking' })
        );
        const account = await response.json();
        await expect(prisma.transaction.count({ where: { accountId: account.id } })).resolves.toBe(0);
    });
});

describe('editing a transfer leg', () => {
    it('mirrors amount and date onto the other leg (PATCH)', async () => {
        const [chequingBefore, savingsBefore] = await Promise.all([balances(chequingId), balances(savingsId)]);
        const transfer = await makeTransfer(100);

        const response = await patch(transfer.sourceTransactionId, { amount: -250, date: '2026-10-02' });
        expect(response.status).toBe(200);

        const dest = await prisma.transaction.findUniqueOrThrow({ where: { id: transfer.destTransactionId } });
        expect(dest.amount).toBe(25000);
        expect(dest.date.toISOString().slice(0, 10)).toBe('2026-10-02');

        const row = await prisma.transfer.findUniqueOrThrow({ where: { id: transfer.id } });
        expect(row.amount).toBe(25000);
        expect(row.date.toISOString().slice(0, 10)).toBe('2026-10-02');

        const [chequingAfter, savingsAfter] = await Promise.all([balances(chequingId), balances(savingsId)]);
        expect(chequingAfter.balance - chequingBefore.balance).toBe(-25000);
        expect(savingsAfter.balance - savingsBefore.balance).toBe(25000);
        expect(savingsAfter.clearedBalance - savingsBefore.clearedBalance).toBe(25000);
    });

    it('mirrors an edit made from the inflow side (PUT)', async () => {
        const [chequingBefore, savingsBefore] = await Promise.all([balances(chequingId), balances(savingsId)]);
        const transfer = await makeTransfer(100);

        const response = await updateTransaction(
            jsonRequest(`/api/transactions?id=${transfer.destTransactionId}`, 'PUT', {
                accountId: savingsId,
                amount: 40,
            })
        );
        expect(response.status).toBe(200);

        const source = await prisma.transaction.findUniqueOrThrow({ where: { id: transfer.sourceTransactionId } });
        expect(source.amount).toBe(-4000);
        const [chequingAfter, savingsAfter] = await Promise.all([balances(chequingId), balances(savingsId)]);
        expect(chequingAfter.balance - chequingBefore.balance).toBe(-4000);
        expect(savingsAfter.balance - savingsBefore.balance).toBe(4000);
    });

    it('rejects reversing the direction or collapsing both legs into one account', async () => {
        const transfer = await makeTransfer(100);
        const before = await Promise.all([balances(chequingId), balances(savingsId)]);

        expect((await patch(transfer.sourceTransactionId, { amount: 100 })).status).toBe(400);
        expect((await patch(transfer.sourceTransactionId, { amount: 0 })).status).toBe(400);
        const moved = await updateTransaction(
            jsonRequest(`/api/transactions?id=${transfer.sourceTransactionId}`, 'PUT', { accountId: savingsId })
        );
        expect(moved.status).toBe(400);

        expect(await Promise.all([balances(chequingId), balances(savingsId)])).toEqual(before);
    });

    it('leaves YNAB-style transactions that merely share a transferId alone', async () => {
        const [first, second, third] = await makeYnabStyleTransfers();

        expect((await patch(first.id, { amount: -15 })).status).toBe(200);

        await expect(prisma.transaction.findUniqueOrThrow({ where: { id: second.id } }))
            .resolves.toMatchObject({ amount: -2000 });
        await expect(prisma.transaction.findUniqueOrThrow({ where: { id: third.id } }))
            .resolves.toMatchObject({ amount: 1000 });
    });
});

describe('deleting a transfer leg', () => {
    it('deletes only the chosen transaction when others merely share a transferId', async () => {
        const [first, second, third] = await makeYnabStyleTransfers();
        const others = { id: { in: [second.id, third.id] } };

        const viaQuery = await deleteTransaction(jsonRequest(`/api/transactions?id=${first.id}`, 'DELETE'));
        expect(viaQuery.status).toBe(200);
        await expect(prisma.transaction.count({ where: others })).resolves.toBe(2);

        const viaPath = await deleteTransactionById(jsonRequest(`/api/transactions/${second.id}`, 'DELETE'), {
            params: Promise.resolve({ id: second.id }),
        });
        expect(viaPath.status).toBe(200);
        await expect(prisma.transaction.count({ where: { id: third.id } })).resolves.toBe(1);
    });

    it('bulk delete removes a real pair whole but not YNAB-style lookalikes', async () => {
        const [first, second, third] = await makeYnabStyleTransfers();
        const transfer = await makeTransfer(75);
        const before = await Promise.all([balances(chequingId), balances(savingsId)]);

        const response = await bulkDelete(
            jsonRequest('/api/transactions/bulk', 'DELETE', {
                transactionIds: [first.id, transfer.sourceTransactionId],
            })
        );
        expect(response.status).toBe(200);
        expect((await response.json()).deleted).toBe(3);

        await expect(prisma.transaction.count({ where: { id: { in: [second.id, third.id] } } })).resolves.toBe(2);
        await expect(prisma.transaction.count({ where: { id: transfer.destTransactionId } })).resolves.toBe(0);
        await expect(prisma.transfer.count({ where: { id: transfer.id } })).resolves.toBe(0);

        const after = await Promise.all([balances(chequingId), balances(savingsId)]);
        // first (-10.00) and the transfer's outflow (-75.00) leave chequing; its inflow leaves savings.
        expect(after[0].balance - before[0].balance).toBe(1000 + 7500);
        expect(after[1].balance - before[1].balance).toBe(-7500);
    });
});
