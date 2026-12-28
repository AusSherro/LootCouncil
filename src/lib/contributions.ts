/**
 * Compares what each person has paid into the budget with the share they
 * agreed to. Pure functions, no database access.
 */
import { getMonthOffset } from '@/lib/budgetUtils';

const DAY_MS = 86_400_000;
/** Transfers can take a couple of days to arrive, so nobody is "behind" the day a share falls due. */
const GRACE_DAYS = 3;

export const SHARE_PERIODS = ['weekly', 'fortnightly', 'monthly'] as const;
export type SharePeriod = (typeof SHARE_PERIODS)[number];

export interface ContributorShare {
    id: string;
    name: string;
    /** Comma-separated text to look for in a payment's payee or memo. */
    matchText: string;
    /** Cents per period. */
    shareAmount: number;
    sharePeriod: SharePeriod;
    /** "YYYY-MM". */
    startMonth: string;
}

export interface Payment {
    date: Date;
    /** Cents. */
    amount: number;
    payee: string | null;
    memo: string | null;
}

export interface ContributionSummary {
    id: string;
    /** Total paid less total due so far, in cents. Negative means behind. */
    balance: number;
    /** Newest first. The current month's `due` covers only the days gone by. */
    months: Array<{ month: string; paid: number; due: number }>;
}

const monthStart = (month: string) => Date.parse(`${month}-01T00:00:00.000Z`);

/**
 * Total due from the start month up to (not including) `end`. A share is due
 * once its week, fortnight or month has fully passed, so someone paying on any
 * regular day is never counted as late.
 */
function dueBefore(person: ContributorShare, end: number): number {
    const start = monthStart(person.startMonth);
    if (end <= start) return 0;
    if (person.sharePeriod === 'monthly') {
        const [startYear, startMonth] = person.startMonth.split('-').map(Number);
        const endDate = new Date(end);
        const months = (endDate.getUTCFullYear() - startYear) * 12 + endDate.getUTCMonth() + 1 - startMonth;
        return months * person.shareAmount;
    }
    const days = Math.floor((end - start) / DAY_MS);
    return Math.floor(days / (person.sharePeriod === 'weekly' ? 7 : 14)) * person.shareAmount;
}

function isFrom(person: ContributorShare, payment: Payment): boolean {
    const text = `${payment.payee ?? ''}\n${payment.memo ?? ''}`.toLowerCase();
    return person.matchText.split(',').some(part => {
        const wanted = part.trim().toLowerCase();
        return wanted !== '' && text.includes(wanted);
    });
}

/**
 * One summary per person. A payment that matches two people counts for the
 * first, so money is never counted twice.
 *
 * @param today UTC midnight of the user's current day.
 */
export function summariseContributions(
    people: readonly ContributorShare[],
    payments: readonly Payment[],
    today: Date,
): ContributionSummary[] {
    const currentMonth = today.toISOString().slice(0, 7);
    const paid = new Map(people.map(person => [person.id, new Map<string, number>()]));
    for (const payment of payments) {
        const person = people.find(candidate => isFrom(candidate, payment));
        const month = payment.date.toISOString().slice(0, 7);
        if (!person || month < person.startMonth || month > currentMonth) continue;
        const months = paid.get(person.id)!;
        months.set(month, (months.get(month) ?? 0) + payment.amount);
    }

    return people.map(person => {
        const paidByMonth = paid.get(person.id)!;
        const months: ContributionSummary['months'] = [];
        for (let month = currentMonth; month >= person.startMonth; month = getMonthOffset(month, -1)) {
            const end = Math.min(monthStart(getMonthOffset(month, 1)), today.getTime());
            months.push({
                month,
                paid: paidByMonth.get(month) ?? 0,
                due: dueBefore(person, end) - dueBefore(person, monthStart(month)),
            });
        }
        const totalPaid = months.reduce((sum, row) => sum + row.paid, 0);
        return {
            id: person.id,
            balance: totalPaid - dueBefore(person, today.getTime() - GRACE_DAYS * DAY_MS),
            months,
        };
    });
}
