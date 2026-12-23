/**
 * Decides whether transactions arriving from Up are already in the ledger
 * because someone typed them in. Pure functions, no database access.
 */
const DAY_MS = 86_400_000;

/** How far apart the typed date and the bank's date may be. */
export const MATCH_WINDOW_DAYS = 4;

export interface MatchableTransaction {
    id: string;
    date: Date;
    amount: number;
    payee: string | null;
}

export type MatchDecision =
    | { kind: 'new' }
    | { kind: 'match'; transactionId: string }
    | { kind: 'review' };

function daysApart(a: Date, b: Date): number {
    // Entries may carry a time of day; only the calendar day matters.
    return Math.abs(Math.floor(a.getTime() / DAY_MS) - Math.floor(b.getTime() / DAY_MS));
}

/** Same amount, and close enough in time to be the same purchase. */
export function couldBeSame(a: MatchableTransaction, b: MatchableTransaction): boolean {
    return a.amount === b.amount && daysApart(a.date, b.date) <= MATCH_WINDOW_DAYS;
}

/**
 * Two entries that together make up one bank transaction, such as a transfer
 * covering rent and food that was typed in as one entry for each.
 */
export function findPairs<T extends MatchableTransaction>(row: MatchableTransaction, entries: readonly T[]): [T, T][] {
    const parts = entries.filter(entry =>
        Math.sign(entry.amount) === Math.sign(row.amount)
        && Math.abs(entry.amount) < Math.abs(row.amount)
        && daysApart(row.date, entry.date) <= MATCH_WINDOW_DAYS);
    return parts.flatMap((first, index) => parts
        .slice(index + 1)
        .filter(second => first.amount + second.amount === row.amount && daysApart(first.date, second.date) <= 1)
        .map((second): [T, T] => [first, second]));
}

function normalisePayee(payee: string | null): string {
    return (payee ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function samePayee(a: string | null, b: string | null): boolean {
    const [short, long] = [normalisePayee(a), normalisePayee(b)].sort((x, y) => x.length - y.length);
    return short.length > 0 && (short === long || (short.length >= 4 && long.includes(short)));
}

/** Strong enough to link without asking: the payee agrees, or the day is at most one off. */
function isConfident(a: MatchableTransaction, b: MatchableTransaction): boolean {
    return samePayee(a.payee, b.payee) || daysApart(a.date, b.date) <= 1;
}

/**
 * One decision per incoming transaction. A link is made only when it is
 * confident and neither side has another possible partner. Anything else that
 * resembles an existing entry is left for the user.
 */
export function decideMatches(
    incoming: readonly MatchableTransaction[],
    existing: readonly MatchableTransaction[],
): Map<string, MatchDecision> {
    const decisions = new Map<string, MatchDecision>();
    let openIncoming = [...incoming];
    let openExisting = [...existing];

    const linkPairs = (isPartner: (a: MatchableTransaction, b: MatchableTransaction) => boolean) => {
        const pairs = openIncoming.flatMap(row => {
            const partners = openExisting.filter(entry => couldBeSame(row, entry) && isPartner(row, entry));
            if (partners.length !== 1) return [];
            const rivals = openIncoming.filter(other => couldBeSame(other, partners[0]) && isPartner(other, partners[0]));
            return rivals.length === 1 ? [[row.id, partners[0].id] as const] : [];
        });
        for (const [rowId, entryId] of pairs) decisions.set(rowId, { kind: 'match', transactionId: entryId });
        const linkedEntries = new Set(pairs.map(([, entryId]) => entryId));
        openIncoming = openIncoming.filter(row => !decisions.has(row.id));
        openExisting = openExisting.filter(entry => !linkedEntries.has(entry.id));
    };

    // Exact pairs first, so a daily coffee at the same price sorts itself out.
    linkPairs((a, b) => samePayee(a.payee, b.payee) && daysApart(a.date, b.date) === 0);
    // Then pairs where nothing else on either side is even possible.
    const undecided = openIncoming;
    const available = openExisting;
    linkPairs((a, b) =>
        isConfident(a, b)
        && available.filter(entry => couldBeSame(a, entry)).length === 1
        && undecided.filter(row => couldBeSame(row, b)).length === 1);

    for (const row of openIncoming) {
        // Two amounts can add up by chance, so a pair is always left for the user.
        const resembles = openExisting.some(entry => couldBeSame(row, entry))
            || findPairs(row, openExisting).length > 0;
        decisions.set(row.id, { kind: resembles ? 'review' : 'new' });
    }
    return decisions;
}
