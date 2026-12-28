import { describe, expect, it } from 'vitest';
import { summariseContributions, type ContributorShare, type Payment } from './contributions';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const pay = (date: string, amount: number, payee: string | null = 'Sam', memo: string | null = null): Payment =>
    ({ date: day(date), amount, payee, memo });
const sam = (extra: Partial<ContributorShare> = {}): ContributorShare => ({
    id: 'sam', name: 'Sam', matchText: 'sam', shareAmount: 1000, sharePeriod: 'monthly', startMonth: '2026-10', ...extra,
});

describe('summariseContributions', () => {
    it('compares each month with a monthly share, and the balance carries over', () => {
        const [summary] = summariseContributions(
            [sam()], [pay('2026-09-30', 9999), pay('2026-10-05', 1000), pay('2026-11-05', 400)], day('2026-12-20'));
        expect(summary.months).toEqual([
            { month: '2026-12', paid: 0, due: 0 },
            { month: '2026-11', paid: 400, due: 1000 },
            { month: '2026-10', paid: 1000, due: 1000 },
        ]);
        expect(summary.balance).toBe(-600);
    });

    it('counts a late payment towards what was missed', () => {
        const [summary] = summariseContributions([sam({ startMonth: '2026-11' })], [pay('2026-12-02', 1000)], day('2026-12-20'));
        expect(summary.balance).toBe(0);
    });

    it('never calls a regular weekly payer behind, whichever day they pay', () => {
        for (let offset = 0; offset < 7; offset++) {
            const payments: Payment[] = [];
            for (let at = day('2026-10-01').getTime() + offset * 86_400_000; at < day('2027-01-01').getTime(); at += 7 * 86_400_000) {
                payments.push({ date: new Date(at), amount: 100, payee: 'Sam', memo: null });
            }
            for (let today = day('2026-10-01'); today < day('2027-01-01'); today = new Date(today.getTime() + 86_400_000)) {
                const soFar = payments.filter(payment => payment.date <= today);
                const [summary] = summariseContributions([sam({ shareAmount: 100, sharePeriod: 'weekly' })], soFar, today);
                expect(summary.balance).toBeGreaterThanOrEqual(0);
            }
        }
    });

    it('shows a missed fortnight once the grace period is over', () => {
        const person = sam({ shareAmount: 500, sharePeriod: 'fortnightly' });
        const payments = [pay('2026-10-02', 500)];
        expect(summariseContributions([person], payments, day('2026-10-31'))[0].balance).toBe(0);
        expect(summariseContributions([person], payments, day('2026-11-01'))[0].balance).toBe(-500);
    });

    it('matches any of several names in the payee or memo, and counts a payment once', () => {
        const people = [sam({ matchText: 'S Smith, from sam' }), sam({ id: 'alex', matchText: 'smith' })];
        const [first, second] = summariseContributions(people, [
            pay('2026-10-01', 100, 'S SMITH'), pay('2026-10-02', 200, null, 'Rent from Sam'), pay('2026-10-03', 400, 'A Smith'),
        ], day('2026-10-20'));
        expect(first.months[0].paid).toBe(300);
        expect(second.months[0].paid).toBe(400);
    });
});
