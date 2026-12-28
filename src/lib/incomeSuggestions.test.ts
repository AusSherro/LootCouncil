import { describe, expect, it } from 'vitest';
import { suggestIncome, type PastIncome } from './incomeSuggestions';

const categories = [{ id: 'food', name: 'Food' }, { id: 'bills', name: 'Bills & Utilities' }, { id: 'rent', name: 'Rent' }];
const past = (amount: number, categoryId: string, memo: string | null = null, payee = 'Sam'): PastIncome =>
    ({ payee, memo, amount, parts: [{ categoryId, amount }] });
const split: PastIncome = {
    payee: 'Sam', memo: null, amount: 1500, parts: [{ categoryId: 'rent', amount: 1100 }, { categoryId: 'food', amount: 400 }],
};
const suggest = (amount: number, memo: string | null, history: PastIncome[] = [], payee: string | null = 'Sam') =>
    suggestIncome({ payee, memo, amount }, history, categories)?.parts ?? null;

describe('suggestIncome', () => {
    it('reads a category from the note', () => {
        expect(suggest(400, 'Food')).toEqual([{ categoryId: 'food', amount: 400 }]);
        expect(suggest(400, 'december food', [], null)).toEqual([{ categoryId: 'food', amount: 400 }]);
        expect(suggest(400, 'bills')).toEqual([{ categoryId: 'bills', amount: 400 }]);
    });

    it('does not guess when the note names two categories or none', () => {
        expect(suggest(400, 'rent and food')).toBeNull();
        expect(suggest(400, 'thanks!')).toBeNull();
        expect(suggest(400, null)).toBeNull();
    });

    it('prefers how the same note was filed before over its wording', () => {
        expect(suggest(500, 'food', [past(400, 'bills', 'Food')])).toEqual([{ categoryId: 'bills', amount: 500 }]);
    });

    it('repeats a split only for the same amount', () => {
        expect(suggest(1500, null, [split])).toEqual(split.parts);
        expect(suggest(1600, null, [split, split])).toBeNull();
    });

    it('tells payments from one sender apart by amount', () => {
        const history = [past(400, 'food'), past(250, 'bills'), past(400, 'food'), past(250, 'bills')];
        expect(suggest(250, null, history)).toEqual([{ categoryId: 'bills', amount: 250 }]);
        expect(suggest(999, null, history)).toBeNull();
    });

    it('needs two earlier payments when only the sender matches', () => {
        expect(suggest(999, null, [past(400, 'food')])).toBeNull();
        expect(suggest(999, null, [past(400, 'food'), past(300, 'food')])).toEqual([{ categoryId: 'food', amount: 999 }]);
        expect(suggest(999, null, [past(400, 'food'), past(300, 'food')], 'Alex')).toBeNull();
    });
});
