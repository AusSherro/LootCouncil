import type { Prisma, Transaction } from '@prisma/client';
import prisma from '@/lib/prisma';
import { applyCategoryActivityDelta } from '@/lib/budgetHelpers';

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Find the opposite leg(s) of the transfers that `legs` belong to.
 *
 * `Transaction.transferId` cannot be trusted as a pair key on its own. Local
 * transfers store the `Transfer` row id there, but YNAB imports store the
 * *other account's* YNAB id, which is shared by every transfer to that account
 * (hundreds of rows). Treating "same transferId" as "the sibling leg" would
 * delete or rewrite all of them. So a sibling is only:
 *
 *  - the other transaction named by a `Transfer` row whose id is the
 *    transferId, or
 *  - when no such row exists, the single other transaction with the same
 *    transferId and exactly the opposite amount (pairs made by transfer
 *    matching).
 *
 * Legs already in `legs` are never returned.
 */
export async function findTransferSiblings(
    db: Db,
    profileId: string,
    legs: ReadonlyArray<Pick<Transaction, 'id' | 'transferId'>>,
): Promise<Transaction[]> {
    const selectedIds = new Set(legs.map(leg => leg.id));
    const transferIds = [...new Set(legs.map(leg => leg.transferId).filter((id): id is string => Boolean(id)))];
    if (transferIds.length === 0) return [];

    const transfers = await db.transfer.findMany({
        where: { id: { in: transferIds }, profileId },
        select: { id: true, sourceTransactionId: true, destTransactionId: true },
    });
    const siblingIds = new Set<string>();
    for (const transfer of transfers) {
        const legIds = [transfer.sourceTransactionId, transfer.destTransactionId];
        // Only follow the row if one of the given legs is really part of it.
        if (!legIds.some(id => id && selectedIds.has(id))) continue;
        for (const id of legIds) {
            if (id && !selectedIds.has(id)) siblingIds.add(id);
        }
    }

    const knownTransferIds = new Set(transfers.map(transfer => transfer.id));
    const unknownTransferIds = transferIds.filter(id => !knownTransferIds.has(id));
    if (unknownTransferIds.length > 0) {
        const candidates = await db.transaction.findMany({
            where: { transferId: { in: unknownTransferIds }, account: { profileId } },
            select: { id: true, transferId: true, amount: true },
        });
        const groups = new Map<string, typeof candidates>();
        for (const candidate of candidates) {
            const group = groups.get(candidate.transferId!) ?? [];
            group.push(candidate);
            groups.set(candidate.transferId!, group);
        }
        for (const group of groups.values()) {
            if (group.length !== 2 || group[0].amount + group[1].amount !== 0) continue;
            for (const candidate of group) {
                if (!selectedIds.has(candidate.id)) siblingIds.add(candidate.id);
            }
        }
    }

    if (siblingIds.size === 0) return [];
    return db.transaction.findMany({
        where: { id: { in: [...siblingIds] }, account: { profileId } },
    });
}

/** Remove a transfer leg's category activity (own or split lines) before it is deleted. */
export async function reverseDeletedLegActivity(tx: Prisma.TransactionClient, leg: Transaction): Promise<void> {
    const month = leg.date.toISOString().slice(0, 7);
    if (leg.categoryId) {
        await applyCategoryActivityDelta(tx, leg.categoryId, month, -leg.amount);
    }
    if (leg.isSplit) {
        const splits = await tx.subTransaction.findMany({
            where: { transactionId: leg.id },
            select: { categoryId: true, amount: true },
        });
        for (const split of splits) {
            if (split.categoryId) await applyCategoryActivityDelta(tx, split.categoryId, month, -split.amount);
        }
    }
}

/**
 * Why an edit to one transfer leg cannot be mirrored onto its sibling, or
 * null when it can.
 */
export function transferEditError(
    existing: Pick<Transaction, 'amount' | 'accountId'>,
    sibling: Pick<Transaction, 'accountId' | 'isSplit'>,
    next: { amount: number; accountId: string },
): string | null {
    if (next.amount === 0 || Math.sign(next.amount) !== Math.sign(existing.amount)) {
        return 'A transfer must keep its direction. Delete the transfer and create a new one instead.';
    }
    if (next.accountId === sibling.accountId) {
        return 'A transfer cannot have the same account on both sides.';
    }
    if (sibling.isSplit && next.amount !== existing.amount) {
        return 'The other side of this transfer is split. Remove the split before changing the amount.';
    }
    return null;
}

/**
 * After one leg of a transfer has been edited, carry its amount and date over
 * to the other leg so the two accounts still agree, and keep the `Transfer`
 * row describing the pair accurate.
 */
export async function syncTransferSibling(
    tx: Prisma.TransactionClient,
    sibling: Transaction,
    updated: Pick<Transaction, 'id' | 'amount' | 'date' | 'accountId'>,
): Promise<void> {
    const siblingAmount = -updated.amount;
    const amountDelta = siblingAmount - sibling.amount;
    const dateChanged = sibling.date.getTime() !== updated.date.getTime();

    if (amountDelta !== 0 || dateChanged) {
        await tx.transaction.update({
            where: { id: sibling.id },
            data: { amount: siblingAmount, date: updated.date },
        });

        if (sibling.categoryId) {
            await applyCategoryActivityDelta(
                tx, sibling.categoryId, sibling.date.toISOString().slice(0, 7), -sibling.amount,
            );
            await applyCategoryActivityDelta(
                tx, sibling.categoryId, updated.date.toISOString().slice(0, 7), siblingAmount,
            );
        } else if (sibling.isSplit && dateChanged) {
            // Amount is unchanged here (see transferEditError); move the split lines' month.
            const splits = await tx.subTransaction.findMany({
                where: { transactionId: sibling.id },
                select: { categoryId: true, amount: true },
            });
            for (const split of splits) {
                if (!split.categoryId) continue;
                await applyCategoryActivityDelta(
                    tx, split.categoryId, sibling.date.toISOString().slice(0, 7), -split.amount,
                );
                await applyCategoryActivityDelta(
                    tx, split.categoryId, updated.date.toISOString().slice(0, 7), split.amount,
                );
            }
        }
    }

    if (amountDelta !== 0) {
        await tx.account.update({
            where: { id: sibling.accountId },
            data: {
                balance: { increment: amountDelta },
                clearedBalance: sibling.cleared ? { increment: amountDelta } : undefined,
            },
        });
    }

    const transferData = { amount: Math.abs(updated.amount), date: updated.date };
    await tx.transfer.updateMany({
        where: { sourceTransactionId: updated.id, destTransactionId: sibling.id },
        data: { ...transferData, sourceAccountId: updated.accountId },
    });
    await tx.transfer.updateMany({
        where: { sourceTransactionId: sibling.id, destTransactionId: updated.id },
        data: { ...transferData, destinationAccountId: updated.accountId },
    });
}
