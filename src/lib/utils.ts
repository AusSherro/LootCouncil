// Currency and number formatting utilities for Loot Council

interface FormatCurrencyOptions {
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
    useAbsolute?: boolean;
    showSign?: boolean;
}

// Module-level default currency for `formatCurrency` when no explicit currency is
// passed. Driven by SettingsProvider via `setDefaultCurrency()` so the whole app
// follows the user's home-currency setting without each call site needing the hook.
// Per-asset/foreign-currency call sites (e.g. MSFT in USD) still pass `asset.currency`
// explicitly and are unaffected.
let _defaultCurrency = 'AUD';

export function setDefaultCurrency(currency: string) {
    if (currency && typeof currency === 'string') {
        _defaultCurrency = currency;
    }
}

/**
 * Format cents to display currency (e.g., 12345 -> "$123.45").
 * Falls back to the user's home-currency setting (via `setDefaultCurrency`).
 */
export function formatCurrency(
    cents: number,
    currency: string = _defaultCurrency,
    options: FormatCurrencyOptions = {}
): string {
    const {
        minimumFractionDigits = 2,
        maximumFractionDigits = 2,
        useAbsolute = false,
        showSign = false,
    } = options;
    const amount = (useAbsolute ? Math.abs(cents) : cents) / 100;
    const formatted = new Intl.NumberFormat('en-AU', {
        style: 'currency',
        currency,
        minimumFractionDigits,
        maximumFractionDigits,
    }).format(amount);

    if (showSign) {
        if (cents > 0) return `+${formatted}`;
        if (cents < 0 && useAbsolute) return `-${formatted}`;
    }

    return formatted;
}

/** Format an amount already in dollars, as the reports APIs return. `whole` drops the cents. */
export function formatDollars(
    dollars: number,
    currency: string = _defaultCurrency,
    { whole = false, showSign = false }: { whole?: boolean; showSign?: boolean } = {}
): string {
    // `+ 0` turns -0 into 0, so a tiny negative never shows as "-$0"
    const cents = whole ? Math.round(dollars) * 100 + 0 : Math.round(dollars * 100) + 0;
    const digits = whole ? 0 : 2;
    return formatCurrency(cents, currency, { minimumFractionDigits: digits, maximumFractionDigits: digits, showSign });
}

/** Short dollar labels for chart axes: "$500", "$1.5K", "$40K". */
export function formatAxisDollars(dollars: number, currency: string = _defaultCurrency): string {
    return new Intl.NumberFormat('en-AU', {
        style: 'currency',
        currency,
        notation: 'compact',
        minimumFractionDigits: 0,
        maximumFractionDigits: 1,
    }).format(dollars);
}

/**
 * A date as `YYYY-MM-DD` in the machine's local time zone.
 *
 * Use this for "today" (form defaults, filenames, filter presets). Do not use
 * `new Date().toISOString().slice(0, 10)` for that: it is the UTC date, which in
 * Australia is still yesterday until 10–11am.
 */
export function toLocalDateString(date: Date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** The current (or given) month as `YYYY-MM` in the machine's local time zone. */
export function toLocalMonthString(date: Date = new Date()): string {
    return toLocalDateString(date).slice(0, 7);
}
