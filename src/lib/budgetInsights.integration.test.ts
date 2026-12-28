/** Reports, suggestions, contributions and the attention panel, run through their route handlers. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import prisma from './prisma';
import { GET as getReport } from '@/app/api/reports/advanced/route';
import { GET as getSuggestions } from '@/app/api/transactions/suggestions/route';
import { GET as getAttention } from '@/app/api/attention/route';
import { DELETE as removePerson, GET as getContributions, POST as addPerson, PUT as changePerson } from '@/app/api/contributions/route';
import { GET as getRules } from '@/app/api/rules/route';
import { GET as exportBackup } from '@/app/api/export/route';
import { POST as importBackup } from '@/app/api/import/backup/route';
import { DELETE as deleteProfile } from '@/app/api/profiles/route';
import { getMonthOffset } from './budgetUtils';
import { toLocalMonthString } from './utils';

const month = toLocalMonthString();
const lastMonth = getMonthOffset(month, -1);
let profileId: string;
let otherProfileId: string;
let accountId: string;
let linkId: string;
const category: Record<string, string> = {};

function request(path: string, method = 'GET', body?: unknown, profile = profileId) {
    const url = new URL(path, 'http://localhost');
    url.searchParams.set('profileId', profile);
    return new NextRequest(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

function add(day: string, amount: number, payee: string | null, extra: { memo?: string; categoryId?: string; isSplit?: boolean } = {}) {
    return prisma.transaction.create({ data: { date: new Date(`${day}T00:00:00.000Z`), amount, payee, accountId, ...extra } });
}

const claim = (upId: string, transactionId: string, amount: number) => prisma.upTransaction.create({
    data: { linkId, upId, status: 'matched', date: new Date(), amount, payee: 'S SMITH', transactionId },
});

beforeAll(async () => {
    profileId = (await prisma.profile.create({ data: { name: `Insights ${Date.now()}` } })).id;
    otherProfileId = (await prisma.profile.create({ data: { name: `Insights other ${Date.now()}` } })).id;
    accountId = (await prisma.account.create({ data: { profileId, name: 'Everyday', type: 'checking' } })).id;
    linkId = (await prisma.upLink.create({
        data: { accountId, upAccountId: 'up', upAccountName: 'Joint', syncFrom: new Date(0) },
    })).id;
    const group = await prisma.categoryGroup.create({
        data: { profileId, name: 'Home', categories: { create: ['Rent', 'Food', 'Bills'].map(name => ({ name })) } },
        include: { categories: true },
    });
    for (const { id, name } of group.categories) category[name] = id;
});

afterAll(async () => {
    for (const id of [profileId, otherProfileId]) {
        await deleteProfile(new NextRequest(`http://localhost/api/profiles?id=${id}`, { method: 'DELETE' }));
    }
});

describe('budget insights', () => {
    it('counts spending with no payee in reports, but not reconciliation adjustments', async () => {
        await add(`${lastMonth}-03`, -1000, null, { categoryId: category.Food });
        await add(`${lastMonth}-04`, -2000, 'Grocer', { categoryId: category.Food });
        await add(`${lastMonth}-05`, -9999, 'Reconciliation Adjustment', { categoryId: category.Food });
        const parent = await add(`${lastMonth}-06`, -500, null, { isSplit: true });
        await prisma.subTransaction.create({ data: { transactionId: parent.id, categoryId: category.Food, amount: -500 } });

        const payees = await (await getReport(request('/api/reports/advanced?type=spending-by-payee&months=3'))).json();
        expect(payees.data).toEqual([
            { payee: 'Grocer', total: 20, count: 1 },
            { payee: 'Unknown', total: 15, count: 2 },
        ]);
        const totals = await (await getReport(request('/api/reports/advanced?type=income-expense&months=3'))).json();
        expect(totals.data.reduce((sum: number, row: { expense: number }) => sum + row.expense, 0)).toBe(3500);

        const pace = await (await getReport(request('/api/reports/advanced?type=spending-pace'))).json();
        expect(pace.previous.slice(1, 6)).toEqual([0, 1000, 3000, 3000, 3500]);
        expect(pace.previous.at(-1)).toBe(3500);
    });

    it('lists overspent categories and since when', async () => {
        await prisma.monthlyBudget.create({ data: { categoryId: category.Food, month, assigned: 1000 } });
        await add(`${month}-01`, -700, 'Power', { categoryId: category.Bills });
        const attention = await (await getAttention(request('/api/attention'))).json();
        // Food also carries the adjustment above: that did change what is available
        expect(attention.overspent).toEqual([
            { id: category.Food, name: 'Food', available: -12499, since: lastMonth },
            { id: category.Bills, name: 'Bills', available: -700, since: month },
        ]);
        expect(attention).toMatchObject({ needsCategory: 0, upReviews: 0, upOverdueSince: null });
    });

    it('says when Up has stopped syncing', async () => {
        const overdue = async (hoursAgo: number) => {
            const lastSyncedAt = new Date(Date.now() - hoursAgo * 3_600_000);
            await prisma.upLink.update({ where: { id: linkId }, data: { lastSyncedAt } });
            const { upOverdueSince } = await (await getAttention(request('/api/attention'))).json();
            return upOverdueSince === lastSyncedAt.toISOString();
        };
        expect(await overdue(23)).toBe(false);
        expect(await overdue(72)).toBe(true);
    });

    it('offers the split a transfer had when it was typed in as two entries', async () => {
        const rent = await add(`${lastMonth}-10`, 1100, 'Sam rent', { categoryId: category.Rent });
        const food = await add(`${lastMonth}-10`, 400, 'Sam food', { categoryId: category.Food });
        await claim('up-1', rent.id, 1500);
        await claim('up-1#2', food.id, 400);
        const waiting = await add(`${month}-01`, 1500, 'S Smith');
        const noted = await add(`${month}-01`, 250, 'Someone', { memo: 'Bills' });
        await add(`${month}-01`, 77, 'Someone else');

        const { suggestions } = await (await getSuggestions(request('/api/transactions/suggestions'))).json();
        const byId = new Map(suggestions.map((row: { id: string; parts: Array<{ categoryName: string; amount: number }> }) => [row.id, row.parts]));
        expect(byId.size).toBe(2);
        expect(byId.get(waiting.id)).toEqual(expect.arrayContaining([
            expect.objectContaining({ categoryName: 'Rent', amount: 1100 }),
            expect.objectContaining({ categoryName: 'Food', amount: 400 }),
        ]));
        expect(byId.get(noted.id)).toEqual([expect.objectContaining({ categoryName: 'Bills', amount: 250 })]);
    });

    it('tracks a contributor within one profile, and keeps them through a backup', async () => {
        const fields = { name: 'Sam', matchText: 'sam, s smith', shareAmount: 15, sharePeriod: 'monthly', startMonth: lastMonth };
        expect((await addPerson(request('/api/contributions', 'POST', { ...fields, matchText: ' , ' }))).status).toBe(400);
        const { contributor } = await (await addPerson(request('/api/contributions', 'POST', fields))).json();
        const read = async (profile = profileId) => (await getContributions(request('/api/contributions', 'GET', undefined, profile))).json();

        const [person] = (await read()).contributors;
        expect(person.months).toEqual([
            { month, paid: 1500, due: 0 },
            { month: lastMonth, paid: 1500, due: 1500 },
        ]);
        expect(person).toMatchObject({ shareAmount: 1500 });
        expect((await read()).senders).toContain('S Smith');

        expect((await read(otherProfileId)).contributors).toEqual([]);
        expect((await changePerson(request('/api/contributions', 'PUT', { id: contributor.id, ...fields }, otherProfileId))).status).toBe(404);
        expect((await removePerson(request(`/api/contributions?id=${contributor.id}`, 'DELETE', undefined, otherProfileId))).status).toBe(404);

        const backup = await (await exportBackup(request('/api/export'))).json();
        expect((await importBackup(request('/api/import/backup', 'POST', backup, otherProfileId))).status).toBe(200);
        expect((await read(otherProfileId)).contributors).toEqual([
            expect.objectContaining({ name: 'Sam', matchText: 'sam, s smith', shareAmount: 1500 }),
        ]);

        expect((await removePerson(request(`/api/contributions?id=${contributor.id}`, 'DELETE'))).status).toBe(200);
        expect((await read()).contributors).toEqual([]);
    });

    it('returns the category each rule assigns', async () => {
        await prisma.transactionRule.create({
            data: { profileId, name: 'Rent', matchField: 'payee', matchType: 'contains', matchValue: 'x', categoryId: category.Rent },
        });
        const { rules } = await (await getRules(request('/api/rules'))).json();
        expect(rules[0].category).toEqual({ id: category.Rent, name: 'Rent' });
    });
});
