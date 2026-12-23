import { z } from 'zod';

/**
 * Minimal client for the Up Bank API (https://developer.up.com.au/).
 * It only ever sends GET requests: nothing in Up is changed by this app.
 */
const UP_API_BASE = process.env.UP_API_BASE || 'https://api.up.com.au/api/v1';
const PAGE_SIZE = 100;
const MAX_PAGES = 200;
const TIMEOUT_MS = 20_000;

/** A failed call to Up, with a message that can be shown to the user. */
export class UpApiError extends Error {
    constructor(message: string, readonly status: number) {
        super(message);
        this.name = 'UpApiError';
    }
}

const money = z.object({ valueInBaseUnits: z.number().int() });

const accountResource = z.object({
    id: z.string().min(1),
    attributes: z.object({
        displayName: z.string(),
        accountType: z.string(),
        ownershipType: z.string(),
        balance: money,
    }),
});

const transactionResource = z.object({
    id: z.string().min(1),
    attributes: z.object({
        status: z.string(),
        description: z.string(),
        message: z.string().nullish(),
        amount: money,
        createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T/),
    }),
});

const listPage = z.object({
    data: z.array(z.unknown()),
    links: z.object({ next: z.string().nullish() }),
});

export interface UpAccount {
    id: string;
    name: string;
    type: string;
    joint: boolean;
    /** Available balance in cents: pending purchases are already taken off. */
    balance: number;
}

export interface UpBankTransaction {
    id: string;
    settled: boolean;
    /** The purchase day as shown in Up, at UTC midnight like every date in this app. */
    date: Date;
    /** Cents; negative for money out. */
    amount: number;
    payee: string;
    memo: string | null;
}

async function upGet(url: string, token: string): Promise<unknown> {
    let res: Response;
    try {
        res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch {
        throw new UpApiError('Could not reach Up. Check your internet connection.', 502);
    }
    if (res.status === 401) {
        throw new UpApiError('Up did not accept the access token. It may have expired or been replaced.', 401);
    }
    if (res.status === 429) {
        throw new UpApiError('Up is limiting requests right now. Try again in a few minutes.', 429);
    }
    if (!res.ok) throw new UpApiError(`Up returned an error (${res.status}).`, 502);
    try {
        return await res.json();
    } catch {
        throw new UpApiError('Up sent a response this app could not read.', 502);
    }
}

async function upList<S extends z.ZodType>(path: string, params: Record<string, string>, token: string, item: S) {
    const query = new URLSearchParams({ 'page[size]': String(PAGE_SIZE), ...params });
    let url: string | null = `${UP_API_BASE}${path}?${query}`;
    const items: z.output<S>[] = [];

    for (let page = 0; url; page++) {
        // Stopping early would look like a complete sync, so treat it as a failure.
        if (page >= MAX_PAGES) throw new UpApiError('Up returned too many transactions. Choose a later start date.', 502);
        const parsed = listPage.safeParse(await upGet(url, token));
        const rows = parsed.success ? z.array(item).safeParse(parsed.data.data) : null;
        if (!parsed.success || !rows?.success) {
            throw new UpApiError('Up sent a response this app could not read.', 502);
        }
        items.push(...rows.data);

        const next: string | null = parsed.data.links.next ?? null;
        // The token goes with every request, so never follow a link to another host.
        if (next && !next.startsWith(`${UP_API_BASE}/`)) {
            throw new UpApiError('Up sent an unexpected page link.', 502);
        }
        url = next;
    }
    return items;
}

export async function fetchUpAccounts(token: string): Promise<UpAccount[]> {
    const accounts = await upList('/accounts', {}, token, accountResource);
    return accounts.map(({ id, attributes }) => ({
        id,
        name: attributes.displayName,
        type: attributes.accountType,
        joint: attributes.ownershipType === 'JOINT',
        balance: attributes.balance.valueInBaseUnits,
    }));
}

export async function fetchUpTransactions(token: string, upAccountId: string, since: Date): Promise<UpBankTransaction[]> {
    const rows = await upList(
        `/accounts/${encodeURIComponent(upAccountId)}/transactions`,
        { 'filter[since]': since.toISOString() },
        token,
        transactionResource,
    );
    return rows.map(({ id, attributes }) => ({
        id,
        settled: attributes.status === 'SETTLED',
        // createdAt carries the local offset, so its first ten characters are the local day.
        date: new Date(`${attributes.createdAt.slice(0, 10)}T00:00:00.000Z`),
        amount: attributes.amount.valueInBaseUnits,
        payee: attributes.description.trim().slice(0, 200),
        memo: attributes.message?.trim().slice(0, 500) || null,
    }));
}
