/** Integration tests for the Settings actions on transaction rules. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import prisma from './prisma';
import { DELETE as deleteRule, POST as createRule, PUT as applyRules } from '@/app/api/rules/route';

let profileId: string;
let accountId: string;
let groceriesId: string;
let otherId: string;

function request(method: string, query = '', body?: unknown) {
    return new NextRequest(`http://localhost/api/rules?profileId=${profileId}${query}`, {
        method,
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
}

function add(payee: string, amount: number, extra: { categoryId?: string; isSplit?: boolean; transferId?: string } = {}) {
    return prisma.transaction.create({
        data: { payee, amount, accountId, date: new Date('2026-09-10T00:00:00.000Z'), ...extra },
    });
}

const categoryOf = async (id: string) => (await prisma.transaction.findUniqueOrThrow({ where: { id } })).categoryId;

beforeAll(async () => {
    profileId = (await prisma.profile.create({ data: { name: `Rules ${Date.now()}` } })).id;
    accountId = (await prisma.account.create({ data: { profileId, name: 'Everyday', type: 'checking' } })).id;
    const group = await prisma.categoryGroup.create({
        data: { profileId, name: 'Food', categories: { create: [{ name: 'Groceries' }, { name: 'Other' }] } },
        include: { categories: true },
    });
    groceriesId = group.categories.find(c => c.name === 'Groceries')!.id;
    otherId = group.categories.find(c => c.name === 'Other')!.id;
});

afterAll(async () => {
    await prisma.transaction.deleteMany({ where: { accountId } });
    await prisma.transactionRule.deleteMany({ where: { profileId } });
    await prisma.profile.delete({ where: { id: profileId } });
});

describe('transaction rules', () => {
    it('categorises only transactions that are missing a category, and updates the budget', async () => {
        await createRule(request('POST', '', { name: 'Aldi', matchField: 'payee', matchType: 'contains', matchValue: 'aldi', categoryId: groceriesId }));
        const [match, second, categorised, split, transfer, noMatch] = await Promise.all([
            add('ALDI 123', -2500),
            add('Aldi', -1500),
            add('Aldi', -900, { categoryId: otherId }),
            add('Aldi', -800, { isSplit: true }),
            add('Aldi', -700, { transferId: 'some-transfer' }),
            add('Bakery', -600),
        ]);

        const response = await applyRules(request('PUT'));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ applied: 2 });

        expect(await categoryOf(match.id)).toBe(groceriesId);
        expect(await categoryOf(second.id)).toBe(groceriesId);
        expect(await categoryOf(categorised.id)).toBe(otherId);
        for (const untouched of [split, transfer, noMatch]) expect(await categoryOf(untouched.id)).toBeNull();

        const budget = await prisma.monthlyBudget.findUniqueOrThrow({
            where: { month_categoryId: { month: '2026-09', categoryId: groceriesId } },
        });
        expect(budget.available).toBe(-4000);

        // Running it again must not count anything twice
        expect(await (await applyRules(request('PUT'))).json()).toEqual({ applied: 0 });
    });

    it('ignores rules that were created switched off', async () => {
        await createRule(request('POST', '', { name: 'Off', matchField: 'payee', matchType: 'contains', matchValue: 'bakery', categoryId: otherId, isActive: false }));
        expect(await (await applyRules(request('PUT'))).json()).toEqual({ applied: 0 });
    });

    it('deletes a rule by id', async () => {
        const rule = await prisma.transactionRule.findFirstOrThrow({ where: { profileId } });
        expect((await deleteRule(request('DELETE', `&id=${rule.id}`))).status).toBe(200);
        expect(await prisma.transactionRule.findUnique({ where: { id: rule.id } })).toBeNull();
    });
});
