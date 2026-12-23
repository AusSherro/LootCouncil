import { describe, expect, it } from 'vitest';
import { decideMatches, findPairs, samePayee, type MatchableTransaction } from './upMatching';

function row(id: string, day: string, amount: number, payee: string | null): MatchableTransaction {
    return { id, date: new Date(`${day}T00:00:00.000Z`), amount, payee };
}

describe('decideMatches', () => {
    it('imports a transaction nothing resembles', () => {
        const decisions = decideMatches(
            [row('up', '2026-12-10', -5000, 'Woolworths')],
            [row('amount', '2026-12-10', -5001, 'Woolworths'), row('date', '2026-12-01', -5000, 'Woolworths')],
        );
        expect(decisions.get('up')).toEqual({ kind: 'new' });
    });

    it('links a single entry a day off whatever it was called', () => {
        const decisions = decideMatches(
            [row('up', '2026-12-10', -5000, 'Woolworths')],
            [row('typed', '2026-12-11', -5000, 'Groceries')],
        );
        expect(decisions.get('up')).toEqual({ kind: 'match', transactionId: 'typed' });
    });

    it('needs the payee to agree when the days are further apart', () => {
        const up = [row('up', '2026-12-10', -5000, 'Woolworths Metro')];
        expect(decideMatches(up, [row('typed', '2026-12-13', -5000, 'Woolworths')]).get('up')?.kind).toBe('match');
        expect(decideMatches(up, [row('typed', '2026-12-13', -5000, 'Petrol')]).get('up')?.kind).toBe('review');
    });

    it('asks when one entry could be either of two transactions', () => {
        const decisions = decideMatches(
            [row('a', '2026-12-10', -450, 'Cafe One'), row('b', '2026-12-11', -450, 'Cafe Two')],
            [row('typed', '2026-12-10', -450, 'Coffee')],
        );
        expect([...decisions.values()].map(decision => decision.kind)).toEqual(['review', 'review']);
    });

    it('sorts out a daily purchase at the same price by day', () => {
        const decisions = decideMatches(
            [row('mon', '2026-12-07', -450, 'Corner Cafe'), row('tue', '2026-12-08', -450, 'Corner Cafe')],
            [row('t-mon', '2026-12-07', -450, 'corner cafe'), row('t-tue', '2026-12-08', -450, 'Corner Cafe')],
        );
        expect(decisions.get('mon')).toEqual({ kind: 'match', transactionId: 't-mon' });
        expect(decisions.get('tue')).toEqual({ kind: 'match', transactionId: 't-tue' });
    });

    it('never links one entry twice', () => {
        const decisions = decideMatches(
            [row('a', '2026-12-10', -450, 'Cafe'), row('b', '2026-12-10', -450, 'Cafe')],
            [row('typed', '2026-12-10', -450, 'Cafe')],
        );
        expect([...decisions.values()].filter(decision => decision.kind === 'match')).toHaveLength(0);
    });
});

describe('findPairs', () => {
    const transfer = row('up', '2026-12-10', 190000, 'Transfer');

    it('finds two entries that add up, and nothing looser', () => {
        const rent = row('rent', '2026-12-10', 150000, 'Rent');
        const food = row('food', '2026-12-11', 40000, 'Food');
        expect(findPairs(transfer, [rent, food])).toEqual([[rent, food]]);
        expect(findPairs(transfer, [rent, { ...food, amount: 40001 }])).toEqual([]);
        expect(findPairs(transfer, [rent, { ...food, date: new Date('2026-12-14') }])).toEqual([]);
        // Money out never makes up part of money in.
        expect(findPairs(transfer, [row('in', '2026-12-10', 200000, 'A'), row('out', '2026-12-10', -10000, 'B')])).toEqual([]);
    });
});

describe('samePayee', () => {
    it('ignores case and punctuation, and does not match blanks or fragments', () => {
        expect(samePayee("McDonald's", 'MCDONALDS NEWTOWN')).toBe(true);
        expect(samePayee(null, 'Aldi')).toBe(false);
        expect(samePayee('BP', 'BPAY Water')).toBe(false);
    });
});
