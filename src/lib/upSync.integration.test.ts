/**
 * Integration tests for the Up Bank sync, run through the route handlers with
 * Up's API replaced by an in-memory fake.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import prisma from './prisma';
import { DELETE as disconnect, GET as getStatus, POST as saveToken, PUT as saveLink } from '@/app/api/up/route';
import { POST as syncRoute } from '@/app/api/up/sync/route';
import { GET as getReviews, POST as resolve } from '@/app/api/up/review/route';
import { GET as getTransactions } from '@/app/api/transactions/route';
import { PATCH as patchTransaction } from '@/app/api/transactions/[id]/route';
import { POST as autoCategorize } from '@/app/api/transactions/auto-categorize/route';

const API = 'https://api.up.com.au/api/v1';
const TOKEN = 'up:test:token';

interface FakeTransaction { id: string; day: string; cents: number; payee: string; held?: boolean }

let bank: FakeTransaction[] = [];
let bankBalance = 0;
let nextLink: string | null = null;
let failOnPage = 0;
let requests: URL[] = [];

/** Serves two transactions per page, newest first, honouring filter[since]. */
async function fakeUp(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    const url = new URL(String(input));
    requests.push(url);
    if (new Headers(init?.headers).get('Authorization') !== `Bearer ${TOKEN}`) {
        return Response.json({ errors: [] }, { status: 401 });
    }
    if (url.pathname.endsWith('/accounts')) {
        const account = (id: string, displayName: string, ownershipType: string) => ({
            id, attributes: {
                displayName, ownershipType, accountType: 'TRANSACTIONAL', balance: { valueInBaseUnits: bankBalance },
            },
        });
        return Response.json({
            data: [account('up-solo', 'Spending', 'INDIVIDUAL'), account('up-joint', '2Up Spending', 'JOINT')],
            links: { next: null },
        });
    }
    expect(url.pathname).toBe('/api/v1/accounts/up-joint/transactions');
    const since = new Date(url.searchParams.get('filter[since]')!);
    const page = Number(url.searchParams.get('page') ?? 1);
    if (failOnPage === page) return Response.json({}, { status: 500 });
    const rows = bank
        .filter(row => new Date(`${row.day}T08:00:00+11:00`) >= since)
        .sort((a, b) => b.day.localeCompare(a.day));
    url.searchParams.set('page', String(page + 1));
    return Response.json({
        data: rows.slice((page - 1) * 2, page * 2).map(row => ({
            id: row.id,
            attributes: {
                status: row.held ? 'HELD' : 'SETTLED',
                description: row.payee,
                message: null,
                amount: { valueInBaseUnits: row.cents },
                // 8 am in Sydney is still the previous day in UTC.
                createdAt: `${row.day}T08:00:00+11:00`,
            },
        })),
        links: { next: nextLink ?? (rows.length > page * 2 ? url.toString() : null) },
    });
}

let profileId: string;
let accountId: string;

function request(path: string, method = 'GET', body?: unknown) {
    const url = new URL(path, 'http://localhost');
    url.searchParams.set('profileId', profileId);
    return new NextRequest(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

const sync = async (body: object = { force: true }) => {
    const res = await syncRoute(request('/api/up/sync', 'POST', body));
    return { status: res.status, ...(await res.json()) };
};

const connect = async (syncFrom = '2026-12-01') => {
    expect((await saveToken(request('/api/up', 'POST', { token: TOKEN }))).status).toBe(200);
    expect((await saveLink(request('/api/up', 'PUT', { upAccountId: 'up-joint', accountId, syncFrom }))).status).toBe(200);
};

/** An entry typed in by hand, with the balance it adds. */
const type = async (day: string, amount: number, payee: string, extra: { categoryId?: string } = {}) => {
    await prisma.account.update({ where: { id: accountId }, data: { balance: { increment: amount } } });
    return prisma.transaction.create({
        data: { date: new Date(`${day}T00:00:00.000Z`), amount, payee, accountId, ...extra },
    });
};

const answer = (id: string, ...transactionIds: string[]) =>
    resolve(request('/api/up/review', 'POST', { id, transactionIds }));

const candidateIds = (review: { candidates: { id: string }[][] }) =>
    review.candidates.map(entries => entries.map(entry => entry.id));

const ledger = () => prisma.transaction.findMany({ where: { accountId }, orderBy: { date: 'asc' } });

async function expectBalances(balance: number, clearedBalance: number) {
    const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
    expect({ balance: account.balance, clearedBalance: account.clearedBalance }).toEqual({ balance, clearedBalance });
}

beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn(fakeUp));
    bank = [];
    bankBalance = 0;
    nextLink = null;
    failOnPage = 0;
    requests = [];
    profileId = (await prisma.profile.create({ data: { name: 'Up Profile' } })).id;
    accountId = (await prisma.account.create({ data: { name: 'Joint', type: 'checking', profileId } })).id;
});

afterEach(() => vi.unstubAllGlobals());
afterAll(() => prisma.$disconnect());

describe('Up sync', () => {
    it('imports every page once, on the local purchase day', async () => {
        bank = [1, 2, 3, 4, 5].map(n => ({ id: `t${n}`, day: `2026-12-0${n}`, cents: -100 * n, payee: `Shop ${n}` }));
        await connect();
        expect(await sync()).toMatchObject({ status: 200, imported: 5, matched: 0, needsReview: 0 });
        expect((await ledger()).map(t => t.date.toISOString().slice(0, 10))).toEqual(bank.map(row => row.day));
        await expectBalances(-1500, -1500);

        expect(await sync()).toMatchObject({ imported: 0 });
        await expectBalances(-1500, -1500);
    });

    it('imports nothing from before the chosen start date', async () => {
        bank = [
            { id: 'before', day: '2026-12-09', cents: -100, payee: 'Before' },
            { id: 'first', day: '2026-12-10', cents: -200, payee: 'First day' },
        ];
        await connect('2026-12-10');
        await sync();
        expect((await ledger()).map(t => t.payee)).toEqual(['First day']);
    });

    it('keeps the history when the start date is moved', async () => {
        bank = [
            { id: 'old', day: '2026-11-01', cents: -100, payee: 'Old' },
            { id: 'new', day: '2026-12-10', cents: -200, payee: 'New' },
        ];
        await connect('2026-12-10');
        await sync();
        await connect('2026-11-01');
        expect(await sync()).toMatchObject({ imported: 1 });
        expect((await ledger()).map(t => t.payee)).toEqual(['Old', 'New']);
    });

    it('waits for pending purchases to settle, and reports a comparable balance', async () => {
        bank = [
            { id: 'done', day: '2026-12-02', cents: -1000, payee: 'Done' },
            { id: 'pending', day: '2026-12-03', cents: -500, payee: 'Fuel', held: true },
        ];
        bankBalance = -1500;
        await connect();
        await sync();
        await expectBalances(-1000, -1000);
        const { link } = await (await getStatus(request('/api/up'))).json();
        expect(link.upBalance).toBe(-1000);

        // It settles for a different amount than was held.
        bank[1] = { ...bank[1], held: false, cents: -650 };
        expect(await sync()).toMatchObject({ imported: 1 });
        await expectBalances(-1650, -1650);
    });

    it('links a typed entry instead of adding it again, keeping its details', async () => {
        const group = await prisma.categoryGroup.create({ data: { name: 'Living', profileId } });
        const category = await prisma.category.create({ data: { name: 'Food', groupId: group.id } });
        const typed = await type('2026-12-02', -5420, 'Woolies', { categoryId: category.id });
        bank = [{ id: 'w', day: '2026-12-02', cents: -5420, payee: 'Woolworths' }];
        await connect();
        expect(await sync()).toMatchObject({ imported: 0, matched: 1 });
        expect(await ledger()).toMatchObject([
            { id: typed.id, payee: 'Woolies', categoryId: category.id, cleared: true },
        ]);
        await expectBalances(-5420, -5420);
    });

    it('holds unclear transactions back until answered', async () => {
        const typed = await type('2026-12-02', -450, 'Coffee');
        bank = [
            { id: 'a', day: '2026-12-02', cents: -450, payee: 'Cafe One' },
            { id: 'b', day: '2026-12-03', cents: -450, payee: 'Cafe Two' },
        ];
        await connect();
        expect(await sync()).toMatchObject({ imported: 0, matched: 0, needsReview: 2 });
        await expectBalances(-450, 0);

        const { reviews } = await (await getReviews(request('/api/up/review'))).json();
        const [two, one] = reviews;
        expect(candidateIds(one)).toEqual([[typed.id]]);

        
        expect((await answer(one.id, typed.id)).status).toBe(200);
        expect((await answer(two.id, typed.id)).status).toBe(409);
        expect((await answer(two.id)).status).toBe(200);
        expect((await answer(two.id)).status).toBe(409);
        expect((await ledger()).map(t => t.payee)).toEqual(['Coffee', 'Cafe Two']);
        await expectBalances(-900, -900);
        expect(await sync()).toMatchObject({ imported: 0, needsReview: 0 });
    });

    it('can link one transfer to the two entries it was typed in as', async () => {
        const rent = await type('2026-12-02', 150000, 'Flatmate rent');
        const food = await type('2026-12-02', 40000, 'Flatmate food');
        bank = [{ id: 't', day: '2026-12-03', cents: 190000, payee: 'Transfer from flatmate' }];
        await connect();
        expect(await sync()).toMatchObject({ imported: 0, matched: 0, needsReview: 1 });

        const { reviews: [review] } = await (await getReviews(request('/api/up/review'))).json();
        expect(candidateIds(review)).toHaveLength(1);
        expect(candidateIds(review)[0].sort()).toEqual([rent.id, food.id].sort());
        expect((await answer(review.id, rent.id)).status).toBe(409);
        expect((await answer(review.id, food.id, rent.id)).status).toBe(200);
        expect(await ledger()).toMatchObject([{ cleared: true }, { cleared: true }]);
        await expectBalances(190000, 190000);

        // Both entries are spoken for, so an identical transfer is a new one.
        bank.push({ id: 'u', day: '2026-12-04', cents: 190000, payee: 'Transfer from flatmate' });
        expect(await sync()).toMatchObject({ imported: 1, needsReview: 0 });
    });

    it('does not bring back an import the user deleted', async () => {
        bank = [{ id: 'x', day: '2026-12-02', cents: -100, payee: 'Unwanted' }];
        await connect();
        await sync();
        await prisma.transaction.deleteMany({ where: { accountId } });
        expect(await sync()).toMatchObject({ imported: 0 });
        expect(await ledger()).toHaveLength(0);
    });

    it('applies rules, and lists the rest as needing a category', async () => {
        const group = await prisma.categoryGroup.create({ data: { name: 'Bills', profileId } });
        const category = await prisma.category.create({ data: { name: 'Power', groupId: group.id } });
        await prisma.transactionRule.create({
            data: {
                name: 'Power', matchField: 'payee', matchType: 'contains', matchValue: 'agl',
                categoryId: category.id, profileId,
            },
        });
        bank = [
            { id: 'p', day: '2026-12-02', cents: -9000, payee: 'AGL Energy' },
            { id: 'q', day: '2026-12-03', cents: -700, payee: 'Mystery' },
        ];
        await connect();
        expect(await sync()).toMatchObject({ imported: 2, categorized: 1 });
        const budget = await prisma.monthlyBudget.findFirstOrThrow({ where: { categoryId: category.id } });
        expect(budget).toMatchObject({ month: '2026-12', available: -9000 });

        // An entry with no payee must be listed too.
        await prisma.transaction.create({ data: { date: new Date('2026-12-04'), amount: -100, accountId } });
        const path = '/api/transactions?needsCategory=true&hideReconciliationAdjustments=true';
        const list = await (await getTransactions(request(path))).json();
        expect(list.transactions.map((t: { payee: string | null }) => t.payee)).toEqual([null, 'Mystery']);
    });

    it('learns categories from past purchases, for new imports and existing ones', async () => {
        const group = await prisma.categoryGroup.create({ data: { name: 'Home', profileId } });
        const [food, rent] = await Promise.all(['Food', 'Rent'].map(name =>
            prisma.category.create({ data: { name, groupId: group.id } })));
        await type('2026-10-01', -1000, 'Harris Farm', { categoryId: food.id });
        await type('2026-10-08', -1100, 'Harris Farm', { categoryId: food.id });
        await type('2026-10-09', 5000, 'Flatmate', { categoryId: rent.id });
        bank = [
            { id: 'h', day: '2026-12-02', cents: -2000, payee: 'Harris Farm Markets' },
            { id: 'l1', day: '2026-12-03', cents: -60000, payee: 'Landlord Group' },
            { id: 'l2', day: '2026-12-10', cents: -60000, payee: 'Landlord Group' },
            { id: 'in', day: '2026-12-11', cents: 5000, payee: 'Flatmate' },
        ];
        await connect();
        expect(await sync()).toMatchObject({ imported: 4, categorized: 1 });

        const autoCategorise = async () =>
            (await (await autoCategorize(request('/api/transactions/auto-categorize', 'POST'))).json()).applied;
        expect(await autoCategorise()).toBe(0);

        // Sorting one by hand teaches the rest.
        const [first] = await prisma.transaction.findMany({ where: { accountId, payee: 'Landlord Group' }, orderBy: { date: 'asc' } });
        await patchTransaction(request(`/api/transactions/${first.id}`, 'PATCH', { categoryId: rent.id }), {
            params: Promise.resolve({ id: first.id }),
        });
        expect(await autoCategorise()).toBe(1);
        const december = (await ledger()).filter(t => t.date >= new Date('2026-12-01'));
        expect(december.map(t => t.categoryId)).toEqual([food.id, rent.id, rent.id, null]);
        const budget = await prisma.monthlyBudget.findUniqueOrThrow({
            where: { month_categoryId: { month: '2026-12', categoryId: rent.id } },
        });
        expect(budget.available).toBe(-120000);
    });

    it('saves nothing when a page fails, then catches up', async () => {
        bank = [1, 2, 3].map(n => ({ id: `t${n}`, day: `2026-12-0${n}`, cents: -100, payee: `Shop ${n}` }));
        await connect();
        failOnPage = 2;
        expect((await sync()).status).toBe(502);
        expect(await ledger()).toHaveLength(0);
        failOnPage = 0;
        expect(await sync()).toMatchObject({ imported: 3 });
    });

    it('never sends the token to another host', async () => {
        bank = [{ id: 'x', day: '2026-12-02', cents: -100, payee: 'Shop' }];
        await connect();
        nextLink = 'https://evil.example/api/v1/transactions';
        expect((await sync()).status).toBe(502);
        expect(requests.every(url => url.origin === new URL(API).origin)).toBe(true);
    });

    it('shares one run between simultaneous syncs and spaces out automatic ones', async () => {
        bank = [{ id: 'x', day: '2026-12-02', cents: -100, payee: 'Shop' }];
        await connect();
        await Promise.all([sync({}), sync({})]);
        await expectBalances(-100, -100);
        expect(await sync({})).toMatchObject({ skipped: true });
    });

    it('rejects a bad token without saving it, and forgets it on disconnect', async () => {
        const bad = await saveToken(request('/api/up', 'POST', { token: 'wrong' }));
        expect(bad.status).toBe(401);
        expect(await prisma.apiIntegration.count({ where: { profileId } })).toBe(0);

        bank = [{ id: 'x', day: '2026-12-02', cents: -100, payee: 'Shop' }];
        await connect();
        await sync();
        const status = await (await getStatus(request('/api/up'))).text();
        expect(status).not.toContain(TOKEN);

        await disconnect(request('/api/up', 'DELETE'));
        expect((await sync()).status).toBe(400);
        await connect();
        expect(await sync()).toMatchObject({ imported: 0 });
    });
});
