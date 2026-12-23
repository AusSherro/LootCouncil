import type { Prisma } from '@prisma/client';
import { applyCategoryActivityDelta } from '@/lib/budgetHelpers';
import { STARTING_BALANCE_PAYEE } from '@/lib/budgetUtils';
import { buildPayeeHistory } from '@/lib/payeeHistory';
import { findMatchingRule } from '@/lib/ruleEngine';

interface Categorisable {
    payee: string | null;
    memo: string | null;
    /** Cents. */
    amount: number;
}

type CategoryPicker = (transaction: Categorisable) => string | null;

/**
 * Budget spending or income still waiting for a category. Transfers and splits
 * have no category of their own, and tracking accounts need none.
 */
export function needsCategoryWhere(profileId: string): Prisma.TransactionWhereInput {
    return {
        categoryId: null,
        isSplit: false,
        transferId: null,
        account: { profileId, onBudget: true },
        // SQL leaves a NULL payee out of "not equal", so ask for those by name.
        OR: [{ payee: null }, { payee: { not: STARTING_BALANCE_PAYEE } }],
    };
}

/** The first active rule that matches a transaction, ignoring categories of other profiles. */
export async function loadRuleMatcher(tx: Prisma.TransactionClient, profileId: string) {
    const [rules, categories] = await Promise.all([
        tx.transactionRule.findMany({ where: { isActive: true, profileId }, orderBy: { priority: 'desc' } }),
        tx.category.findMany({ where: { group: { profileId } }, select: { id: true } }),
    ]);
    const owned = new Set(categories.map(category => category.id));
    return (transaction: Categorisable) => {
        // Rule amounts are in dollars; stored amounts are in cents
        const rule = findMatchingRule(rules, { ...transaction, amount: transaction.amount / 100 });
        if (!rule) return null;
        return { ...rule, categoryId: rule.categoryId && owned.has(rule.categoryId) ? rule.categoryId : null };
    };
}

/**
 * Picks a category from past purchases at the same payee. Money in is never
 * guessed: one sender often pays for different things.
 */
export async function loadHistoryPicker(tx: Prisma.TransactionClient, profileId: string): Promise<CategoryPicker> {
    const entries = await tx.transaction.findMany({
        where: {
            account: { profileId },
            amount: { lt: 0 },
            isSplit: false,
            transferId: null,
            payee: { not: null },
            category: { is: { isHidden: false, group: { profileId, isHidden: false } } },
        },
        select: { payee: true, categoryId: true },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });
    const suggest = buildPayeeHistory(entries);
    return ({ payee, amount }) => (amount < 0 ? suggest(payee) : null);
}

/**
 * Fill in the category of every transaction in `where` that `pick` has an
 * answer for, keeping the budget in step. Returns how many were filled.
 */
export async function fillCategories(
    tx: Prisma.TransactionClient,
    where: Prisma.TransactionWhereInput,
    pick: CategoryPicker,
): Promise<number> {
    const transactions = await tx.transaction.findMany({
        where,
        select: { id: true, payee: true, memo: true, amount: true, date: true },
    });

    // Group first, so the budget is updated once per category and month
    const idsByCategory = new Map<string, string[]>();
    const activity = new Map<string, { categoryId: string; month: string; delta: number }>();
    for (const t of transactions) {
        const categoryId = pick(t);
        if (!categoryId) continue;

        idsByCategory.set(categoryId, [...(idsByCategory.get(categoryId) ?? []), t.id]);
        const month = t.date.toISOString().slice(0, 7);
        const key = `${categoryId}:${month}`;
        const entry = activity.get(key) ?? { categoryId, month, delta: 0 };
        entry.delta += t.amount;
        activity.set(key, entry);
    }

    let count = 0;
    for (const [categoryId, ids] of idsByCategory) {
        // Batched to stay under SQLite's limit on query parameters
        for (let i = 0; i < ids.length; i += 500) {
            const updated = await tx.transaction.updateMany({
                where: { id: { in: ids.slice(i, i + 500) } },
                data: { categoryId },
            });
            count += updated.count;
        }
    }
    for (const { categoryId, month, delta } of activity.values()) {
        await applyCategoryActivityDelta(tx, categoryId, month, delta);
    }
    return count;
}
