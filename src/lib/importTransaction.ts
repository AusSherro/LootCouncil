import type { Prisma } from '@prisma/client';
import { applyCategoryActivityDelta } from '@/lib/budgetHelpers';

export interface ImportedTransaction {
    accountId: string;
    date: Date;
    /** Cents. */
    amount: number;
    payee: string | null;
    memo: string | null;
    categoryId: string | null;
}

/**
 * Add a bank transaction to the ledger: cleared, marked unapproved, with the
 * account balances and category activity kept in step.
 */
export async function createImportedTransaction(tx: Prisma.TransactionClient, row: ImportedTransaction) {
    const created = await tx.transaction.create({
        data: { ...row, cleared: true, approved: false },
    });
    await tx.account.update({
        where: { id: row.accountId },
        data: {
            balance: { increment: row.amount },
            clearedBalance: { increment: row.amount },
        },
    });
    if (row.categoryId) {
        await applyCategoryActivityDelta(tx, row.categoryId, row.date.toISOString().slice(0, 7), row.amount);
    }
    return created;
}
