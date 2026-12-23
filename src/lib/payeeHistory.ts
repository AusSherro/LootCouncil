/**
 * Suggests a category for a purchase from how the same payee was categorised
 * before. Pure functions, no database access.
 */

/** Only this many of a payee's latest entries count, so a changed habit wins. */
const RECENT_ENTRIES = 10;
/** Share of those entries that must agree. Payees used for several things get no suggestion. */
const REQUIRED_AGREEMENT = 0.8;
/** Shorter names ("Red", "BP") are too vague to match part of a longer one. */
const MIN_PARTIAL_LENGTH = 4;

export interface CategorisedEntry {
    payee: string | null;
    categoryId: string | null;
}

function words(payee: string | null): string {
    return (payee ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** "harris farm" and "harris farm markets": one name is the start of the other, in whole words. */
function isPartialMatch(a: string, b: string): boolean {
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    return short.length >= MIN_PARTIAL_LENGTH && long.startsWith(`${short} `);
}

function agreedCategory(categoryIds: string[]): string | null {
    const recent = categoryIds.slice(0, RECENT_ENTRIES);
    const counts = new Map<string, number>();
    for (const id of recent) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, count] of counts) {
        if (count / recent.length >= REQUIRED_AGREEMENT) return id;
    }
    return null;
}

/**
 * Build a lookup from past entries, which must be ordered newest first.
 * One earlier entry is enough when the name is the same. A partial name match
 * is weaker evidence and needs at least two.
 */
export function buildPayeeHistory(entries: readonly CategorisedEntry[]): (payee: string | null) => string | null {
    const history: Array<{ name: string; categoryId: string }> = [];
    for (const { payee, categoryId } of entries) {
        const name = words(payee);
        if (name && categoryId) history.push({ name, categoryId });
    }
    const cache = new Map<string, string | null>();

    return payee => {
        const name = words(payee);
        if (!name) return null;
        if (!cache.has(name)) {
            const categoriesOf = (matches: (other: string) => boolean) =>
                history.filter(entry => matches(entry.name)).map(entry => entry.categoryId);
            const same = categoriesOf(other => other === name);
            const partial = same.length > 0 ? [] : categoriesOf(other => isPartialMatch(name, other));
            cache.set(name, agreedCategory(same.length > 0 ? same : partial.length >= 2 ? partial : []));
        }
        return cache.get(name)!;
    };
}
