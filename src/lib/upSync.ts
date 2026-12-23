import type { Prisma, UpLink } from '@prisma/client';
import prisma from '@/lib/prisma';
import { loadHistoryPicker, loadRuleMatcher } from '@/lib/categorise';
import { createImportedTransaction } from '@/lib/importTransaction';
import { fetchUpAccounts, fetchUpTransactions, UpApiError, type UpBankTransaction } from '@/lib/upApi';
import { couldBeSame, decideMatches, findPairs, MATCH_WINDOW_DAYS, type MatchableTransaction } from '@/lib/upMatching';

/**
 * Pulls settled transactions from Up into the linked account.
 *
 * Pending purchases are left alone until they settle, because their amount can
 * still change and some never go through. Each sync therefore looks back
 * SETTLE_LOOKBACK_DAYS past the previous one to pick up late settlers. Up's
 * transaction ids stop anything being handled twice.
 */
export const UP_PROVIDER = 'up';
const DAY_MS = 86_400_000;
const SETTLE_LOOKBACK_DAYS = 30;
/** Automatic syncs closer together than this are skipped. */
const AUTO_SYNC_INTERVAL_MS = 15 * 60_000;

export interface UpSyncResult {
    skipped: boolean;
    imported: number;
    matched: number;
    categorized: number;
    /** Transactions waiting for the user to say whether they are already entered. */
    needsReview: number;
}

export async function getUpToken(profileId: string): Promise<string | null> {
    const integration = await prisma.apiIntegration.findFirst({
        where: { provider: UP_PROVIDER, profileId, enabled: true },
        select: { apiKey: true },
    });
    return integration?.apiKey || null;
}

export function findUpLink(profileId: string): Promise<UpLink | null> {
    return prisma.upLink.findFirst({ where: { account: { profileId } } });
}

export function countReviews(linkId: string): Promise<number> {
    return prisma.upTransaction.count({ where: { linkId, status: 'review' } });
}

// Two open tabs, or React's double effects in development, share one run.
const running = new Map<string, Promise<UpSyncResult>>();

export function syncUp(profileId: string, { force = false } = {}): Promise<UpSyncResult> {
    const current = running.get(profileId);
    if (current) return current;
    const run = runSync(profileId, force).finally(() => running.delete(profileId));
    running.set(profileId, run);
    return run;
}

async function runSync(profileId: string, force: boolean): Promise<UpSyncResult> {
    const [token, link] = await Promise.all([getUpToken(profileId), findUpLink(profileId)]);
    if (!token || !link) throw new UpApiError('Up is not connected.', 400);

    const startedAt = new Date();
    if (!force && link.lastSyncedAt && startedAt.getTime() - link.lastSyncedAt.getTime() < AUTO_SYNC_INTERVAL_MS) {
        return { skipped: true, imported: 0, matched: 0, categorized: 0, needsReview: await countReviews(link.id) };
    }

    // syncFrom is a calendar day. Ask Up from a day earlier so no time zone
    // loses the morning, then filter on the day itself.
    const earliest = link.syncFrom.getTime() - DAY_MS;
    const lookback = link.lastSyncedAt ? link.lastSyncedAt.getTime() - SETTLE_LOOKBACK_DAYS * DAY_MS : earliest;
    const [upAccounts, fetched] = await Promise.all([
        fetchUpAccounts(token),
        fetchUpTransactions(token, link.upAccountId, new Date(Math.max(earliest, lookback))),
    ]);
    const upAccount = upAccounts.find(account => account.id === link.upAccountId);
    if (!upAccount) throw new UpApiError('Up no longer lists the linked account. Reconnect it in Settings.', 404);

    // Up's balance already has pending purchases taken off; put them back so it
    // can be compared with a ledger that holds settled transactions only.
    const pendingTotal = fetched.filter(row => !row.settled).reduce((sum, row) => sum + row.amount, 0);
    const settled = fetched.filter(row => row.settled && row.amount !== 0 && row.date >= link.syncFrom);

    const counts = await prisma.$transaction(async tx => {
        const result = await saveSettled(tx, profileId, link, settled);
        await tx.upLink.update({
            where: { id: link.id },
            data: { lastSyncedAt: startedAt, upBalance: upAccount.balance - pendingTotal },
        });
        return result;
    }, { timeout: 60_000 });

    return { skipped: false, ...counts, needsReview: await countReviews(link.id) };
}

async function saveSettled(tx: Prisma.TransactionClient, profileId: string, link: UpLink, settled: UpBankTransaction[]) {
    const counts = { imported: 0, matched: 0, categorized: 0 };
    const handled = new Set((await tx.upTransaction.findMany({
        where: { linkId: link.id },
        select: { upId: true },
    })).map(row => row.upId));
    const incoming = settled.filter(row => !handled.has(row.id));
    if (incoming.length === 0) return counts;

    const decisions = decideMatches(incoming, await findUnlinkedEntries(tx, link.accountId, incoming));
    const prepare = await loadImporter(tx, profileId);

    // Oldest first, so entries created in the same instant still list in order.
    for (const row of incoming.sort((a, b) => a.date.getTime() - b.date.getTime())) {
        const decision = decisions.get(row.id)!;
        const record = {
            linkId: link.id, upId: row.id, date: row.date, amount: row.amount, payee: row.payee, memo: row.memo,
        };
        if (decision.kind === 'review') {
            await tx.upTransaction.create({ data: { ...record, status: 'review' } });
        } else if (decision.kind === 'match') {
            await clearEntry(tx, decision.transactionId);
            await tx.upTransaction.create({
                data: { ...record, status: 'matched', transactionId: decision.transactionId },
            });
            counts.matched++;
        } else {
            const values = prepare(row);
            const created = await createImportedTransaction(tx, { accountId: link.accountId, ...values });
            await tx.upTransaction.create({ data: { ...record, status: 'imported', transactionId: created.id } });
            counts.imported++;
            if (values.categoryId) counts.categorized++;
        }
    }
    return counts;
}

/** Ledger entries near the given rows that no Up transaction has claimed yet. */
function findUnlinkedEntries(
    db: Prisma.TransactionClient,
    accountId: string,
    rows: ReadonlyArray<{ date: Date; amount: number }>,
) {
    const times = rows.map(row => row.date.getTime());
    return db.transaction.findMany({
        where: {
            accountId,
            upTransaction: { is: null },
            date: {
                gte: new Date(Math.min(...times) - MATCH_WINDOW_DAYS * DAY_MS),
                lt: new Date(Math.max(...times) + (MATCH_WINDOW_DAYS + 1) * DAY_MS),
            },
        },
        select: {
            id: true, date: true, amount: true, payee: true, memo: true,
            category: { select: { name: true } },
        },
        orderBy: { date: 'asc' },
    });
}

/**
 * Returns a function that prepares a bank transaction for the ledger: rules
 * first, as in the CSV import, then the category this payee usually gets.
 */
async function loadImporter(tx: Prisma.TransactionClient, profileId: string) {
    const matchRule = await loadRuleMatcher(tx, profileId);
    const pickFromHistory = await loadHistoryPicker(tx, profileId);
    return ({ date, amount, payee, memo }: Pick<UpBankTransaction, 'date' | 'amount' | 'payee' | 'memo'>) => {
        const rule = matchRule({ payee, memo, amount });
        return {
            date,
            amount,
            payee: rule?.payeeRename || payee,
            memo: rule?.memoTemplate || memo,
            categoryId: rule?.categoryId ?? pickFromHistory({ payee, memo, amount }),
        };
    };
}

/** The bank has confirmed an entry someone typed in: mark it cleared, change nothing else. */
async function clearEntry(tx: Prisma.TransactionClient, transactionId: string) {
    const { count } = await tx.transaction.updateMany({
        where: { id: transactionId, cleared: false },
        data: { cleared: true },
    });
    if (count === 0) return;
    const entry = await tx.transaction.findUniqueOrThrow({
        where: { id: transactionId },
        select: { amount: true, accountId: true },
    });
    await tx.account.update({
        where: { id: entry.accountId },
        data: { clearedBalance: { increment: entry.amount } },
    });
}

/** Held-back transactions, each with the entries it might be. */
export async function listReviews(linkId: string) {
    const reviews = await prisma.upTransaction.findMany({
        where: { linkId, status: 'review' },
        orderBy: { date: 'desc' },
        include: { link: { select: { accountId: true } } },
    });
    if (reviews.length === 0) return [];
    const entries = await findUnlinkedEntries(prisma, reviews[0].link.accountId, reviews);
    return reviews.map(({ id, date, amount, payee, memo }) => ({
        id, date, amount, payee, memo, candidates: findCandidates({ id, date, amount, payee }, entries),
    }));
}

/** Each candidate is the entry, or the two entries, a bank transaction might be. */
function findCandidates<T extends MatchableTransaction>(row: MatchableTransaction, entries: T[]): T[][] {
    return [...entries.filter(entry => couldBeSame(row, entry)).map(entry => [entry]), ...findPairs(row, entries)];
}

/**
 * Settle one held-back transaction: link it to the given entries, or import it
 * as new when there are none. Returns an error message when it cannot be done.
 */
export async function resolveReview(profileId: string, reviewId: string, transactionIds: string[]): Promise<string | null> {
    return prisma.$transaction(async tx => {
        const review = await tx.upTransaction.findFirst({
            where: { id: reviewId, status: 'review', link: { account: { profileId } } },
            include: { link: { select: { accountId: true } } },
        });
        if (!review) return 'That transaction has already been dealt with.';

        if (transactionIds.length > 0) {
            const wanted = new Set(transactionIds);
            const entries = await findUnlinkedEntries(tx, review.link.accountId, [review]);
            const candidate = findCandidates(review, entries).find(group =>
                group.length === wanted.size && group.every(entry => wanted.has(entry.id)));
            if (!candidate) return 'That entry no longer matches this transaction.';

            const [first, second] = candidate;
            for (const entry of candidate) await clearEntry(tx, entry.id);
            await tx.upTransaction.update({
                where: { id: review.id },
                data: { status: 'matched', transactionId: first.id },
            });
            if (second) {
                // A row claims one entry, so the second part gets a row of its own.
                await tx.upTransaction.create({
                    data: {
                        linkId: review.linkId, upId: `${review.upId}#2`, status: 'matched', transactionId: second.id,
                        date: review.date, amount: second.amount, payee: review.payee, memo: review.memo,
                    },
                });
            }
            return null;
        }

        const prepare = await loadImporter(tx, profileId);
        const created = await createImportedTransaction(tx, { accountId: review.link.accountId, ...prepare(review) });
        await tx.upTransaction.update({
            where: { id: review.id },
            data: { status: 'imported', transactionId: created.id },
        });
        return null;
    });
}
