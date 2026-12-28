import { describe, expect, it } from 'vitest';
import { rankGroups } from './budgetTiers';

const group = (id: string, ...assigned: number[]) => ({
    id,
    name: id.toUpperCase(),
    categories: assigned.map(cents => ({ assigned: cents })),
});

describe('rankGroups', () => {
    it('gives the rarest tier to the group with the most money', () => {
        const { tiers, slices } = rankGroups([group('a', 1000), group('b', 2000, 4000), group('c', 3000)]);
        expect(slices.map(s => [s.id, s.tier, s.percent])).toEqual([
            ['b', 'artifact', 60],
            ['c', 'legendary', 30],
            ['a', 'epic', 10],
        ]);
        expect(tiers.get('b')).toBe('artifact');
    });

    it('counts unassigned money in the whole, but not over-assigned money', () => {
        expect(rankGroups([group('a', 7500)], 2500).slices[0].percent).toBe(75);
        expect(rankGroups([group('a', 7500)], -2500).slices[0].percent).toBe(100);
    });

    it('leaves out inflow groups and groups with nothing assigned', () => {
        const { tiers, slices } = rankGroups([{ ...group('in', 9000), isInflow: true }, group('empty', 0), group('minus', -500), group('a', 100)]);
        expect(slices.map(s => s.id)).toEqual(['a']);
        expect(tiers.has('in')).toBe(false);
        expect(tiers.get('empty')).toBe('common');
        expect(tiers.get('minus')).toBe('common');
    });

    it('names all six groups, and folds the smallest together past six', () => {
        const six = [6, 5, 4, 3, 2, 1].map(n => group(`g${n}`, n * 100));
        expect(rankGroups(six).slices.map(s => s.id)).toEqual(['g6', 'g5', 'g4', 'g3', 'g2', 'g1']);

        const { tiers, slices } = rankGroups([...six, group('g0', 50)]);
        expect(slices).toHaveLength(6);
        expect(slices[5]).toMatchObject({ id: 'other', name: '2 other groups', tier: 'common', assigned: 150 });
        expect(tiers.get('g1')).toBe('common');
        expect(slices.reduce((sum, s) => sum + s.percent, 0)).toBeCloseTo(100);
    });

    it('handles a month with nothing assigned', () => {
        expect(rankGroups([group('a', 0)], 5000).slices).toEqual([]);
        expect(rankGroups([]).slices).toEqual([]);
    });
});
