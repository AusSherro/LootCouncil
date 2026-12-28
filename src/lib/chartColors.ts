/**
 * Chart colours, shared by every theme.
 *
 * SERIES is a fixed-order categorical palette, validated on the sheet colour (#fbfcf8)
 * for lightness band, chroma, colour-blind separation and contrast. Assign in order;
 * never cycle. An 8th+ series folds into "Other" (OTHER_COLOR).
 * The dark themes set --series-1 to --series-7 in globals.css: the same hues,
 * stepped and validated for dark cards.
 * Ledger red is deliberately absent: red means overspent in this app.
 */
export const SERIES = [
    'var(--series-1, #2b5cb8)', // pen blue
    'var(--series-2, #d0642a)', // burnt orange
    'var(--series-3, #16a072)', // aqua
    'var(--series-4, #d29a10)', // ochre
    'var(--series-5, #d06892)', // rose
    'var(--series-6, #2f7d1f)', // green
    'var(--series-7, #5f4cc4)', // violet
] as const;

/** Muted ink for the "Other" bucket */
export const OTHER_COLOR = '#8a9198';

/** Net-worth style charts: the total is drawn in ink, its parts in series colours */
export const NET_WORTH_COLORS = {
    netWorth: 'var(--foreground)',
    accounts: SERIES[0],
    assets: SERIES[2],
} as const;
