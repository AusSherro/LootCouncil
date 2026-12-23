import { describe, expect, it } from 'vitest';
import { buildPayeeHistory } from './payeeHistory';

const entry = (payee: string, categoryId: string) => ({ payee, categoryId });
const repeat = (count: number, payee: string, categoryId: string) =>
    Array.from({ length: count }, () => entry(payee, categoryId));

describe('buildPayeeHistory', () => {
    it('follows a single earlier entry with the same name', () => {
        const suggest = buildPayeeHistory([entry("McDonald's", 'eating-out')]);
        expect(suggest('MCDONALDS')).toBe('eating-out');
        expect(suggest('Hungry Jacks')).toBeNull();
        expect(suggest(null)).toBeNull();
    });

    it('needs two entries when only part of the name matches', () => {
        expect(buildPayeeHistory(repeat(1, 'Harris Farm', 'food'))('Harris Farm Markets')).toBeNull();
        expect(buildPayeeHistory(repeat(2, 'Harris Farm', 'food'))('Harris Farm Markets')).toBe('food');
    });

    it('matches whole words from the start, and not very short names', () => {
        expect(buildPayeeHistory(repeat(3, 'Shell', 'fuel'))('Shellharbour Club')).toBeNull();
        expect(buildPayeeHistory(repeat(3, 'Red', 'fun'))('Red Energy')).toBeNull();
    });

    it('stays silent when a payee is used for different things', () => {
        const suggest = buildPayeeHistory([...repeat(3, 'Kmart', 'home'), ...repeat(3, 'Kmart', 'gifts')]);
        expect(suggest('Kmart')).toBeNull();
    });

    it('follows recent entries over old ones', () => {
        const suggest = buildPayeeHistory([...repeat(8, 'Aldi', 'groceries'), ...repeat(50, 'Aldi', 'food')]);
        expect(suggest('Aldi')).toBe('groceries');
    });
});
