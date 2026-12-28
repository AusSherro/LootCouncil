/**
 * Chart colours, shared by every theme.
 *
 * SERIES is a fixed-order categorical palette, validated on the sheet colour (#fbfcf8)
 * for lightness band, chroma, colour-blind separation and contrast. Assign in order;
 * never cycle. An 8th+ series folds into "Other" (OTHER_COLOR).
 * Ledger red is deliberately absent: red means overspent in this app.
 */
export const SERIES = [
    '#2b5cb8', // pen blue
    '#d0642a', // burnt orange
    '#16a072', // aqua
    '#d29a10', // ochre
    '#d06892', // rose
    '#2f7d1f', // green
    '#5f4cc4', // violet
] as const;

/** Muted ink for the "Other" bucket */
export const OTHER_COLOR = '#8a9198';

/** Net-worth style charts: the total is drawn in ink, its parts in series colours */
export const NET_WORTH_COLORS = {
    netWorth: '#1b2230',
    accounts: SERIES[0],
    assets: SERIES[2],
} as const;
