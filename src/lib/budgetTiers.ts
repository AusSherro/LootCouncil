/**
 * Loot tiers for the Rarity theme: the bigger a group's share of the month's
 * money, the rarer its colour. The colours are the --tier-* variables in globals.css.
 */
export const TIERS = ['artifact', 'legendary', 'epic', 'rare', 'uncommon', 'common'] as const;
export type Tier = (typeof TIERS)[number];

export const tierColor = (tier: Tier) => `var(--tier-${tier})`;

export interface TierSlice {
    /** Stable key: the group's id, or "other" for the groups folded together */
    id: string;
    name: string;
    tier: Tier;
    assigned: number;
    /** Share of the whole bar, 0 to 100 */
    percent: number;
}

interface GroupLike {
    id: string;
    name: string;
    isInflow?: boolean;
    categories: Array<{ assigned: number }>;
}

/**
 * Rank a month's groups by money assigned. Equal groups keep their budget order.
 * Groups with nothing assigned are common and take no space in the bar.
 *
 * `unassigned` (cents) is money without a job yet. It counts towards the whole,
 * so the bar has a gap at the end until every dollar is assigned.
 */
export function rankGroups(groups: GroupLike[], unassigned = 0): { tiers: Map<string, Tier>; slices: TierSlice[] } {
    const tiers = new Map<string, Tier>();
    const funded: Array<{ id: string; name: string; assigned: number }> = [];

    for (const group of groups) {
        if (group.isInflow) continue;
        tiers.set(group.id, 'common');
        const assigned = group.categories.reduce((sum, category) => sum + category.assigned, 0);
        if (assigned > 0) funded.push({ id: group.id, name: group.name, assigned });
    }
    funded.sort((a, b) => b.assigned - a.assigned);

    const whole = funded.reduce((sum, group) => sum + group.assigned, 0) + Math.max(0, unassigned);
    const percent = (assigned: number) => (assigned / whole) * 100;

    // Everything past the named tiers shares the common one, as a single slice
    const lastTier = TIERS.length - 1;
    const named = funded.length > TIERS.length ? funded.slice(0, lastTier) : funded;
    const rest = funded.slice(named.length);

    const slices: TierSlice[] = named.map((group, index) => {
        tiers.set(group.id, TIERS[index]);
        return { ...group, tier: TIERS[index], percent: percent(group.assigned) };
    });
    if (rest.length > 0) {
        const assigned = rest.reduce((sum, group) => sum + group.assigned, 0);
        slices.push({ id: 'other', name: `${rest.length} other groups`, tier: 'common', assigned, percent: percent(assigned) });
    }

    return { tiers, slices };
}
