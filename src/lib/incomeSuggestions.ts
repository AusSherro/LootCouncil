/**
 * Suggests a category, or a split, for money coming in. One sender often pays
 * for different things, so these are only ever offered to the user, never
 * applied. Pure functions, no database access.
 */

/** Only this many of the latest similar payments count, so a changed habit wins. */
const RECENT_PAYMENTS = 10;
/** Share of those payments that must have been filed the same way. */
const REQUIRED_AGREEMENT = 0.8;

export interface IncomePart {
    categoryId: string;
    /** Cents. */
    amount: number;
}

export interface IncomePayment {
    payee: string | null;
    memo: string | null;
    /** Cents. */
    amount: number;
}

export interface PastIncome extends IncomePayment {
    /** One part, or several when the payment was split. */
    parts: IncomePart[];
}

export interface IncomeSuggestion {
    parts: IncomePart[];
    reason: string;
}

function words(text: string | null): string {
    return (text ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** How a payment was filed. Splits must agree on the amounts as well. */
function filing(parts: readonly IncomePart[]): string {
    if (parts.length === 1) return parts[0].categoryId;
    return parts.map(part => `${part.categoryId}:${part.amount}`).sort().join('|');
}

/** The way most of these payments were filed, if it can be used for `amount`. */
function agreedParts(payments: readonly PastIncome[], amount: number): IncomePart[] | null {
    const recent = payments.slice(0, RECENT_PAYMENTS);
    const counts = new Map<string, number>();
    for (const { parts } of recent) counts.set(filing(parts), (counts.get(filing(parts)) ?? 0) + 1);
    const agreed = recent.find(({ parts }) => counts.get(filing(parts))! / recent.length >= REQUIRED_AGREEMENT);
    if (!agreed) return null;
    if (agreed.parts.length === 1) return [{ categoryId: agreed.parts[0].categoryId, amount }];
    // A split only carries over to a payment of the same size.
    return agreed.amount === amount ? agreed.parts : null;
}

/** The only category whose whole name is in the note ("Dec bills") or that has the whole note in its name ("food" in "Food & Groceries"). */
function categoryInNote(note: string, categories: ReadonlyArray<{ id: string; name: string }>): string | null {
    if (note.length < 3) return null;
    const contains = (text: string, part: string) => part !== '' && ` ${text} `.includes(` ${part} `);
    const named = categories.filter(category => contains(note, words(category.name)));
    const matches = named.length > 0 ? named : categories.filter(category => contains(words(category.name), note));
    return matches.length === 1 ? matches[0].id : null;
}

/**
 * Strongest evidence first: the same sender's earlier payments with the same
 * note, then a category named in the note, then the same sender and amount,
 * then everything from that sender. `history` must be ordered newest first.
 */
export function suggestIncome(
    payment: IncomePayment,
    history: readonly PastIncome[],
    categories: ReadonlyArray<{ id: string; name: string }>,
): IncomeSuggestion | null {
    const payee = words(payment.payee);
    const note = words(payment.memo);
    const sameSender = payee ? history.filter(past => words(past.payee) === payee) : [];
    const sameNote = note ? sameSender.filter(past => words(past.memo) === note) : [];
    const sameAmount = (past: PastIncome) => past.amount === payment.amount;

    const fromHistory = (payments: readonly PastIncome[], reason: string): IncomeSuggestion | null => {
        const parts = agreedParts(payments, payment.amount);
        return parts && { parts, reason };
    };

    const byNote = fromHistory(sameNote.filter(sameAmount), 'Same note and amount as before')
        ?? fromHistory(sameNote, 'Same note as before');
    if (byNote) return byNote;

    const named = categoryInNote(note, categories);
    if (named) return { parts: [{ categoryId: named, amount: payment.amount }], reason: 'Named in the note' };

    return fromHistory(sameSender.filter(sameAmount), 'Same sender and amount as before')
        // One earlier payment of a different size says little about this one.
        ?? (sameSender.length >= 2 ? fromHistory(sameSender, 'What this sender usually pays for') : null);
}
