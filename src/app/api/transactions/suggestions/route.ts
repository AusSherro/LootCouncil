import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withErrorHandler } from '@/lib/apiHandler';
import { needsCategoryWhere } from '@/lib/categorise';
import { suggestIncome, type IncomePart, type PastIncome } from '@/lib/incomeSuggestions';
import { getProfileId } from '@/lib/profile';

/** Bank text is steadier than an entry's own payee, which may have been typed in or renamed. */
const source = {
    payee: true,
    memo: true,
    upTransaction: { select: { upId: true, linkId: true, payee: true, memo: true } },
} as const;

interface Sourced {
    payee: string | null;
    memo: string | null;
    upTransaction: { payee: string; memo: string | null } | null;
}

const bankText = ({ payee, memo, upTransaction }: Sourced) => ({
    payee: upTransaction?.payee ?? payee,
    memo: upTransaction?.memo ?? memo,
});

// GET - Suggested categories and splits for money in that has no category yet
export const GET = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const waiting = await prisma.transaction.findMany({
        where: { AND: [needsCategoryWhere(profileId), { amount: { gt: 0 } }] },
        select: { id: true, date: true, amount: true, ...source },
        orderBy: { date: 'desc' },
        take: 50,
    });
    if (waiting.length === 0) return NextResponse.json({ suggestions: [] });

    const [categories, past] = await Promise.all([
        prisma.category.findMany({
            where: { isHidden: false, group: { profileId, isHidden: false } },
            select: { id: true, name: true },
        }),
        prisma.transaction.findMany({
            where: {
                account: { profileId },
                amount: { gt: 0 },
                transferId: null,
                OR: [{ categoryId: { not: null } }, { isSplit: true }],
            },
            select: {
                amount: true, categoryId: true, ...source,
                subTransactions: { select: { categoryId: true, amount: true } },
            },
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
            take: 2000,
        }),
    ]);
    const nameOf = new Map(categories.map(category => [category.id, category.name]));

    // One transfer typed in as two entries has a second row, "<id>#2" (see
    // resolveReview in src/lib/upSync.ts). Join them back into the one payment.
    const history = new Map<string, PastIncome>();
    past.forEach((entry, index) => {
        const lines = entry.subTransactions.length > 0 ? entry.subTransactions : [entry];
        const parts = lines.map(({ categoryId, amount }) => ({ categoryId, amount }));
        // Filed under a category that is now hidden or missing: nothing to suggest.
        if (!parts.every((part): part is IncomePart => part.categoryId !== null && nameOf.has(part.categoryId))) return;
        const up = entry.upTransaction;
        const key = up ? `${up.linkId}:${up.upId.replace(/#2$/, '')}` : `entry:${index}`;
        const other = history.get(key);
        if (other) {
            other.amount += entry.amount;
            other.parts.push(...parts);
        } else {
            history.set(key, { ...bankText(entry), amount: entry.amount, parts });
        }
    });

    const payments = [...history.values()];
    const suggestions = waiting.flatMap(entry => {
        const text = bankText(entry);
        const suggestion = suggestIncome({ ...text, amount: entry.amount }, payments, categories);
        return suggestion ? [{
            id: entry.id,
            date: entry.date,
            amount: entry.amount,
            payee: entry.payee ?? text.payee,
            memo: text.memo,
            reason: suggestion.reason,
            parts: suggestion.parts.map(part => ({ ...part, categoryName: nameOf.get(part.categoryId)! })),
        }] : [];
    });
    return NextResponse.json({ suggestions });
}, 'Suggest categories');
